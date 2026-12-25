/**
 * Zero-dependency RFC 6455 WebSocket server over node:http + node:crypto.
 * - Binary frames only (text frames close immediately with 4006).
 * - perMessageDeflate disabled.
 * - Ping/pong keepalive (default 20 s ping / 45 s dead timeout).
 * - Strict Origin check, max payload cap, per-IP NAT cap (300) & rate limit (20/s).
 * - Raw client IPs are hashed in memory with a rotating daily salt (zero IP storage/logs).
 */
import http from "node:http";
import crypto from "node:crypto";
import { CLOSE } from "./proto.js";

const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const MAX_CONTROL_BYTES = 125;

function encodeWsFrame(opcode, payloadBuf) {
  const payload = payloadBuf ? Buffer.from(payloadBuf) : Buffer.alloc(0);
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = len;
  } else if (len <= 0xffff) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function makeClosePayload(code, reason = "") {
  const reasonBuf = reason ? Buffer.from(reason, "utf8").subarray(0, 123) : Buffer.alloc(0);
  const out = Buffer.allocUnsafe(2 + reasonBuf.length);
  out.writeUInt16BE(code & 0xffff, 0);
  if (reasonBuf.length) reasonBuf.copy(out, 2);
  return out;
}

class WsConn {
  constructor(socket, ipKey, server, maxPayload) {
    this.socket = socket;
    this.ipKey = ipKey;
    this.server = server;
    this.maxPayload = maxPayload;
    this.open = true;
    this.closing = false;
    this.closed = false;
    this.closeCode = 0;
    this.lastActivityAt = Date.now();
    this.lastPingAt = 0;
    this.awaitingPong = false;
    this.rxBuf = Buffer.alloc(0);
    this.fragParts = null;
    this.fragLen = 0;
    this.closeTimer = null;

    socket.setNoDelay(true);
    socket.on("data", (chunk) => this._onData(chunk));
    socket.on("end", () => this._finalize(this.closeCode || 1006));
    socket.on("error", () => this._finalize(this.closeCode || 1006));
    socket.on("close", () => this._finalize(this.closeCode || 1006));
  }

  send(buf) {
    if (!this.open || this.closing || this.closed || this.socket.destroyed) return false;
    this.socket.write(encodeWsFrame(0x02, buf));
    return true;
  }

  ping() {
    if (!this.open || this.closing || this.closed || this.socket.destroyed) return false;
    this.awaitingPong = true;
    this.lastPingAt = Date.now();
    this.socket.write(encodeWsFrame(0x09, Buffer.alloc(0)));
    return true;
  }

  close(code = 1000, reason = "") {
    if (this.closed) return;
    if (!this.closeCode) this.closeCode = code;
    if (!this.closing) {
      this.closing = true;
      this.open = false;
      if (!this.socket.destroyed) {
        try {
          this.socket.write(encodeWsFrame(0x08, makeClosePayload(code, reason)));
          this.socket.end();
        } catch {
          // ignore write errors during close
        }
      }
      this.closeTimer = setTimeout(() => {
        if (!this.socket.destroyed) this.socket.destroy();
        this._finalize(this.closeCode || code);
      }, 250);
      this.closeTimer.unref();
    }
  }

  terminate(code = 1006) {
    if (this.closed) return;
    if (!this.closeCode) this.closeCode = code;
    this.open = false;
    this.closing = true;
    if (!this.socket.destroyed) this.socket.destroy();
    this._finalize(this.closeCode || code);
  }

  _finalize(code) {
    if (this.closed) return;
    const finalCode = this.closeCode || code;
    this.closed = true;
    this.open = false;
    this.closing = true;
    if (this.closeTimer) {
      clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
    this.rxBuf = Buffer.alloc(0);
    this.fragParts = null;
    this.server._removeConn(this, finalCode);
  }

  _onData(chunk) {
    if (this.closed || this.closing) return;
    this.lastActivityAt = Date.now();
    if (this.rxBuf.length === 0) {
      this.rxBuf = chunk;
    } else {
      this.rxBuf = Buffer.concat([this.rxBuf, chunk]);
    }
    if (this.rxBuf.length > this.maxPayload * 4 + 64) {
      this.close(CLOSE.PROTO_ERR, "rx_overflow");
      return;
    }
    this._drain();
  }

  _drain() {
    while (!this.closed && !this.closing && this.rxBuf.length >= 2) {
      const b0 = this.rxBuf[0];
      const b1 = this.rxBuf[1];
      const fin = (b0 & 0x80) !== 0;
      const rsv = b0 & 0x70;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let off = 2;

      if (rsv !== 0) {
        this.close(CLOSE.PROTO_ERR, "rsv_bits");
        return;
      }
      if (!masked) {
        // RFC 6455 §5.1: client-to-server frames must be masked.
        this.close(CLOSE.PROTO_ERR, "unmasked");
        return;
      }

      if (len === 126) {
        if (this.rxBuf.length < 4) return;
        len = this.rxBuf.readUInt16BE(2);
        off = 4;
      } else if (len === 127) {
        if (this.rxBuf.length < 10) return;
        const bigLen = this.rxBuf.readBigUInt64BE(2);
        if (bigLen > BigInt(this.maxPayload)) {
          this.close(CLOSE.PROTO_ERR, "payload_cap");
          return;
        }
        len = Number(bigLen);
        off = 10;
      }

      const isControl = (opcode & 0x08) !== 0;
      if (isControl && (!fin || len > MAX_CONTROL_BYTES)) {
        this.close(CLOSE.PROTO_ERR, "bad_control");
        return;
      }
      if (!isControl && len > this.maxPayload) {
        this.close(CLOSE.PROTO_ERR, "payload_cap");
        return;
      }
      if (this.rxBuf.length < off + 4 + len) return;

      const mask = this.rxBuf.subarray(off, off + 4);
      const maskedPayload = this.rxBuf.subarray(off + 4, off + 4 + len);
      const payload = Buffer.allocUnsafe(len);
      for (let i = 0; i < len; i++) {
        payload[i] = maskedPayload[i] ^ mask[i & 3];
      }
      this.rxBuf = this.rxBuf.subarray(off + 4 + len);

      this._handleFrame(fin, opcode, payload);
    }
  }

  _handleFrame(fin, opcode, payload) {
    if (opcode === 0x08) {
      // Close frame
      const code = payload.length >= 2 ? payload.readUInt16BE(0) : 1000;
      if (!this.closeCode) this.closeCode = code;
      this.closing = true;
      this.open = false;
      if (!this.socket.destroyed) {
        try {
          this.socket.write(encodeWsFrame(0x08, makeClosePayload(code)));
          this.socket.end();
        } catch {
          // ignore
        }
      }
      this._finalize(this.closeCode || code);
      return;
    }
    if (opcode === 0x09) {
      // Ping -> Pong
      if (this.open && !this.socket.destroyed) {
        this.socket.write(encodeWsFrame(0x0a, payload));
      }
      return;
    }
    if (opcode === 0x0a) {
      // Pong
      this.awaitingPong = false;
      this.lastActivityAt = Date.now();
      return;
    }
    if (opcode === 0x01) {
      // Strictly reject ALL text frames per spec §2.
      this.close(CLOSE.PROTO_ERR, "text_forbidden");
      return;
    }
    if (opcode === 0x02) {
      if (this.fragParts !== null) {
        this.close(CLOSE.PROTO_ERR, "unexpected_data");
        return;
      }
      if (fin) {
        this.server._dispatchMessage(this, payload);
      } else {
        this.fragParts = [payload];
        this.fragLen = payload.length;
      }
      return;
    }
    if (opcode === 0x00) {
      if (this.fragParts === null) {
        this.close(CLOSE.PROTO_ERR, "unexpected_cont");
        return;
      }
      this.fragLen += payload.length;
      if (this.fragLen > this.maxPayload) {
        this.fragParts = null;
        this.close(CLOSE.PROTO_ERR, "payload_cap");
        return;
      }
      this.fragParts.push(payload);
      if (fin) {
        const joined = Buffer.concat(this.fragParts, this.fragLen);
        this.fragParts = null;
        this.fragLen = 0;
        this.server._dispatchMessage(this, joined);
      }
      return;
    }
    this.close(CLOSE.PROTO_ERR, "bad_opcode");
  }
}

function isLoopbackAddress(addr) {
  const s = String(addr || "").trim().toLowerCase();
  if (s === "::1" || s === "127.0.0.1" || s === "::ffff:127.0.0.1") return true;
  if (/^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(s)) return true;
  if (/^::ffff:127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(s)) return true;
  return false;
}

export function resolveClientIp(req) {
  const remote = String(req?.socket?.remoteAddress || "").trim();
  if (isLoopbackAddress(remote)) {
    const xff = req?.headers && req.headers["x-forwarded-for"];
    if (typeof xff === "string" && xff.trim()) {
      // Take the rightmost entry appended by our trusted loopback proxy (Caddy), not spoofable leftmost entries.
      const parts = xff.split(",").map((p) => p.trim()).filter(Boolean);
      const last = parts[parts.length - 1];
      if (last && last.length <= 64) return last;
    }
  }
  return remote;
}

export function createWsHttpServer({
  maxPayload = 512,
  pingIntervalMs = 20_000,
  pongTimeoutMs = 45_000,
  perIpMax = 300,
  newConnPerSecPerIp = 20,
  maxTotal = 2000,
  allowedOrigins = [],
  allowNoOrigin = false,
  devAnyOrigin = false,
  hashIp = (ip) => crypto.createHash("sha256").update(ip || "").digest("hex").slice(0, 12),
  onHttp = () => {},
  onConnection = () => {},
  onMessage = () => {},
  onClose = () => {},
} = {}) {
  const originSet = new Set(allowedOrigins.map((o) => o.trim().replace(/\/+$/, "")).filter(Boolean));
  const conns = new Set();
  const rawSockets = new Set();
  const perIpCount = new Map();
  const perIpRate = new Map(); // ipKey -> { count, windowMs }

  function isOriginAllowed(origin) {
    // Fail closed when RT_ALLOWED_ORIGINS is empty unless explicit dev/test opt-in is enabled.
    if (originSet.size === 0 && !devAnyOrigin) return false;
    if (!origin) return allowNoOrigin;
    if (originSet.size === 0) return Boolean(devAnyOrigin);
    return originSet.has(origin.trim().replace(/\/+$/, ""));
  }

  function checkIpRate(ipKey) {
    const now = Date.now();
    let rec = perIpRate.get(ipKey);
    if (!rec || now - rec.windowMs >= 1000) {
      rec = { count: 0, windowMs: now };
      perIpRate.set(ipKey, rec);
      if (perIpRate.size > 10_000) {
        for (const [k, v] of perIpRate) {
          if (now - v.windowMs >= 5000) perIpRate.delete(k);
        }
      }
    }
    rec.count += 1;
    return rec.count <= newConnPerSecPerIp;
  }

  function rejectUpgrade(socket, statusCode, text) {
    try {
      socket.write(
        `HTTP/1.1 ${statusCode} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`
      );
    } catch {
      // ignore
    }
    socket.destroy();
  }

  const httpServer = http.createServer((req, res) => onHttp(req, res));
  httpServer.on("connection", (sock) => {
    rawSockets.add(sock);
    sock.on("close", () => rawSockets.delete(sock));
  });

  const api = {
    httpServer,
    conns,
    isOriginAllowed,
    _dispatchMessage(ws, buf) {
      onMessage(ws, buf);
    },
    _removeConn(ws, code) {
      if (!conns.delete(ws)) return;
      const n = (perIpCount.get(ws.ipKey) || 1) - 1;
      if (n <= 0) perIpCount.delete(ws.ipKey);
      else perIpCount.set(ws.ipKey, n);
      onClose(ws, code);
    },
    stats() {
      return { totalConns: conns.size, uniqueIpBuckets: perIpCount.size };
    },
    closeAll(code = CLOSE.RESTART, reason = "restart") {
      for (const ws of conns) {
        ws.close(code, reason);
      }
    },
    stop() {
      clearInterval(pingTimer);
      for (const ws of conns) ws.terminate(CLOSE.RESTART);
      if (typeof httpServer.closeAllConnections === "function") {
        httpServer.closeAllConnections();
      } else if (typeof httpServer.closeIdleConnections === "function") {
        httpServer.closeIdleConnections();
      }
      for (const sock of rawSockets) {
        if (!sock.destroyed) sock.destroy();
      }
      rawSockets.clear();
      return new Promise((resolve) => {
        if (!httpServer.listening) return resolve();
        httpServer.close(() => resolve());
      });
    },
  };

  httpServer.on("upgrade", (req, socket) => {
    socket.on("error", () => {});
    const upgradeHdr = String(req.headers.upgrade || "").toLowerCase();
    const connHdr = String(req.headers.connection || "").toLowerCase();
    const verHdr = String(req.headers["sec-websocket-version"] || "");
    const keyHdr = req.headers["sec-websocket-key"];

    if (
      req.method !== "GET" ||
      upgradeHdr !== "websocket" ||
      !connHdr.includes("upgrade") ||
      verHdr !== "13" ||
      typeof keyHdr !== "string" ||
      keyHdr.length < 16
    ) {
      return rejectUpgrade(socket, 400, "Bad Request");
    }

    if (!isOriginAllowed(req.headers.origin)) {
      return rejectUpgrade(socket, 403, "Forbidden");
    }

    const ipKey = hashIp(resolveClientIp(req));
    if (conns.size >= maxTotal) {
      return rejectUpgrade(socket, 503, "Service Unavailable");
    }
    if ((perIpCount.get(ipKey) || 0) >= perIpMax || !checkIpRate(ipKey)) {
      return rejectUpgrade(socket, 429, "Too Many Requests");
    }

    const accept = crypto.createHash("sha1").update(keyHdr + WS_GUID).digest("base64");
    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\n" +
        "Upgrade: websocket\r\n" +
        "Connection: Upgrade\r\n" +
        `Sec-WebSocket-Accept: ${accept}\r\n` +
        "\r\n"
    );

    const ws = new WsConn(socket, ipKey, api, maxPayload);
    conns.add(ws);
    perIpCount.set(ipKey, (perIpCount.get(ipKey) || 0) + 1);
    onConnection(ws, req);
  });

  const pingCheckMs = Math.max(50, Math.min(pingIntervalMs, 5000));
  const pingTimer = setInterval(() => {
    const now = Date.now();
    for (const ws of conns) {
      if (!ws.open) continue;
      if (now - ws.lastActivityAt >= pongTimeoutMs) {
        ws.terminate(1006);
        continue;
      }
      if (now - ws.lastPingAt >= pingIntervalMs) {
        ws.ping();
      }
    }
  }, pingCheckMs);
  pingTimer.unref();

  return api;
}

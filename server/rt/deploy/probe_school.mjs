#!/usr/bin/env node
/**
 * M-02 school-network probe for Snow Day realtime relay (zero external deps).
 * Verifies:
 *   1. HTTPS GET /healthz reachability (TLS 443).
 *   2. WSS port 443 RFC 6455 upgrade (101 + Sec-WebSocket-Accept) & Ping/Pong RTT p50/p95.
 *   3. HTTPS POST /poll binary fallback framing (application/octet-stream, X-SD-Session).
 *   4. 60 s idle hold stability (optional --ticket-file for authenticated 0x00 HELLO hold;
 *      without a ticket, distinguishes clean relay BYE 4001 hello-timeout from network drops).
 *
 * Usage:
 *   node server/rt/deploy/probe_school.mjs [--url https://rt.school.example]
 *     [--origin https://play.school.example] [--samples 10] [--hold-ms 60000]
 *     [--timeout-ms 10000] [--ticket-file /path/to/ticket] [--json]
 */
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import { performance } from "node:perf_hooks";

const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const DEFAULT_URL = "https://rt.school.example";

function parseArgs(argv) {
  const opts = {
    url: DEFAULT_URL,
    origin: "",
    samples: 10,
    holdMs: 60_000,
    timeoutMs: 10_000,
    ticketFile: "",
    json: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--url" && argv[i + 1]) opts.url = argv[++i];
    else if (a === "--origin" && argv[i + 1]) opts.origin = argv[++i];
    else if (a === "--samples" && argv[i + 1]) opts.samples = Math.max(1, Number(argv[++i]) || 10);
    else if (a === "--hold-ms" && argv[i + 1]) opts.holdMs = Math.max(0, Number(argv[++i]) || 0);
    else if (a === "--timeout-ms" && argv[i + 1]) opts.timeoutMs = Math.max(500, Number(argv[++i]) || 10_000);
    else if (a === "--ticket-file" && argv[i + 1]) opts.ticketFile = argv[++i];
    else if (a === "--json") opts.json = true;
    else if (a === "-h" || a === "--help") {
      console.log(
        "Usage: node probe_school.mjs [--url https://rt.school.example] [--origin https://play.school.example] " +
          "[--samples 10] [--hold-ms 60000] [--timeout-ms 10000] [--ticket-file PATH] [--json]"
      );
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }
  return opts;
}

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
}

function stats(values) {
  if (!values.length) return { count: 0, minMs: 0, p50Ms: 0, p95Ms: 0, maxMs: 0 };
  const sorted = values.slice().sort((a, b) => a - b);
  return {
    count: sorted.length,
    minMs: Number(sorted[0].toFixed(2)),
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    maxMs: Number(sorted[sorted.length - 1].toFixed(2)),
  };
}

function httpRequest(baseUrl, method, pathname, { headers = {}, body = null, timeoutMs = 10_000 } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(pathname, baseUrl);
    const lib = u.protocol === "https:" ? https : http;
    const t0 = performance.now();
    const req = lib.request(
      {
        hostname: u.hostname,
        port: u.port || (u.protocol === "https:" ? 443 : 80),
        path: u.pathname + u.search,
        method,
        headers: body ? { "Content-Length": String(body.length), ...headers } : headers,
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          resolve({
            status: res.statusCode || 0,
            headers: res.headers,
            body: Buffer.concat(chunks),
            rttMs: performance.now() - t0,
          });
        });
      }
    );
    req.on("timeout", () => req.destroy(new Error("request_timeout")));
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

function encodeWsFrame(opcode, payload = Buffer.alloc(0)) {
  const len = payload.length;
  const mask = crypto.randomBytes(4);
  let header;
  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 0x80 | len;
  } else if (len <= 0xffff) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 0x80 | 126;
    header.writeUInt16BE(len, 2);
  } else {
    throw new Error("probe frame too large");
  }
  const masked = Buffer.allocUnsafe(len);
  for (let i = 0; i < len; i++) masked[i] = payload[i] ^ mask[i & 3];
  return Buffer.concat([header, mask, masked]);
}

function buildHelloFrame(ticketBytes) {
  const total = 22 + ticketBytes.length;
  const buf = Buffer.alloc(total, 0);
  buf.writeUInt8(0x00, 0); // HELLO
  buf.writeUInt8(1, 1); // proto version
  buf.writeUInt8(1, 2); // sub
  buf.writeUInt8(0, 3); // vis
  buf.writeUInt16LE(ticketBytes.length, 20);
  ticketBytes.copy(buf, 22);
  return buf;
}

function encodeBatch(frames) {
  let total = 0;
  for (const f of frames) total += 2 + f.length;
  const out = Buffer.allocUnsafe(total);
  let off = 0;
  for (const f of frames) {
    out.writeUInt16LE(f.length, off);
    off += 2;
    f.copy(out, off);
    off += f.length;
  }
  return out;
}

function decodeBatch(buf) {
  const frames = [];
  let off = 0;
  while (off < buf.length) {
    if (off + 2 > buf.length) return { ok: false, frames };
    const len = buf.readUInt16LE(off);
    off += 2;
    if (len === 0 || off + len > buf.length) return { ok: false, frames };
    frames.push(buf.subarray(off, off + len));
    off += len;
  }
  return { ok: true, frames };
}

function openWs(baseUrl, { origin = "", timeoutMs = 10_000 } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL("/ws", baseUrl);
    const isTls = u.protocol === "https:" || u.protocol === "wss:";
    const lib = isTls ? https : http;
    const key = crypto.randomBytes(16).toString("base64");
    const expectedAccept = crypto.createHash("sha1").update(key + WS_GUID).digest("base64");
    const headers = {
      Upgrade: "websocket",
      Connection: "Upgrade",
      "Sec-WebSocket-Version": "13",
      "Sec-WebSocket-Key": key,
    };
    if (origin) headers.Origin = origin;

    const t0 = performance.now();
    let settled = false;
    const req = lib.request({
      hostname: u.hostname,
      port: u.port || (isTls ? 443 : 80),
      path: u.pathname,
      method: "GET",
      headers,
      timeout: timeoutMs,
    });

    const fail = (err) => {
      if (settled) return;
      settled = true;
      req.destroy();
      reject(err);
    };

    req.on("timeout", () => fail(new Error("ws_upgrade_timeout")));
    req.on("error", fail);
    req.on("response", (res) => {
      fail(new Error(`ws_upgrade_http_${res.statusCode || 0}`));
    });
    req.on("upgrade", (res, socket, head) => {
      const upgradeMs = performance.now() - t0;
      if (res.headers["sec-websocket-accept"] !== expectedAccept) {
        socket.destroy();
        return fail(new Error("ws_bad_accept"));
      }
      settled = true;
      const listeners = new Set();
      let rx = head && head.length ? Buffer.from(head) : Buffer.alloc(0);
      let closed = false;
      let closeCode = 0;

      const emit = (ev) => {
        for (const fn of listeners) fn(ev);
      };

      const drain = () => {
        while (rx.length >= 2) {
          const b0 = rx[0];
          const b1 = rx[1];
          const opcode = b0 & 0x0f;
          let len = b1 & 0x7f;
          let off = 2;
          if (len === 126) {
            if (rx.length < 4) return;
            len = rx.readUInt16BE(2);
            off = 4;
          } else if (len === 127) {
            if (rx.length < 10) return;
            len = Number(rx.readBigUInt64BE(2));
            off = 10;
          }
          if (rx.length < off + len) return;
          const payload = rx.subarray(off, off + len);
          rx = rx.subarray(off + len);
          if (opcode === 0x08) {
            closeCode = payload.length >= 2 ? payload.readUInt16BE(0) : 1000;
            closed = true;
            emit({ type: "close", code: closeCode });
            socket.end();
            return;
          }
          if (opcode === 0x09) {
            if (!socket.destroyed) socket.write(encodeWsFrame(0x0a, payload));
            continue;
          }
          if (opcode === 0x0a) emit({ type: "pong", payload });
          else if (opcode === 0x02) emit({ type: "binary", payload });
        }
      };

      socket.on("data", (chunk) => {
        rx = rx.length ? Buffer.concat([rx, chunk]) : Buffer.from(chunk);
        drain();
      });
      socket.on("error", (err) => {
        if (!closed) {
          closed = true;
          emit({ type: "error", error: err.message });
        }
      });
      socket.on("close", () => {
        if (!closed) {
          closed = true;
          emit({ type: "close", code: closeCode || 1006 });
        }
      });
      if (rx.length) drain();

      resolve({
        upgradeMs,
        sendBinary: (buf) => !closed && socket.write(encodeWsFrame(0x02, buf)),
        sendPing: (buf) => !closed && socket.write(encodeWsFrame(0x09, buf)),
        onEvent: (fn) => {
          listeners.add(fn);
          return () => listeners.delete(fn);
        },
        close: () => {
          if (closed) return;
          closed = true;
          try {
            socket.write(encodeWsFrame(0x08, Buffer.from([0x03, 0xe8])));
          } catch {
            // ignore
          }
          socket.destroy();
        },
        isClosed: () => closed,
      });
    });
    req.end();
  });
}

async function probeHealth(opts) {
  const res = await httpRequest(opts.url, "GET", "/healthz", { timeoutMs: opts.timeoutMs });
  let parsed = null;
  try {
    parsed = JSON.parse(res.body.toString("utf8"));
  } catch {
    parsed = null;
  }
  const ok = res.status === 200 && Boolean(parsed && parsed.ok === true);
  return { ok, status: res.status, protoVersion: parsed ? parsed.v : null, rttMs: Number(res.rttMs.toFixed(2)) };
}

async function probePoll(opts) {
  const headers = { "Content-Type": "application/octet-stream" };
  if (opts.origin) headers.Origin = opts.origin;
  const rtts = [];
  let lastStatus = 0;
  let lastContentType = "";
  let gotSession = false;
  let gotBinaryBye = false;

  // Send a compact binary PING pre-HELLO so the relay responds immediately with
  // binary 0x8D BYE (4006) — proves POST /poll HTTPS binary round-trip without hanging.
  const payload = encodeBatch([Buffer.from([0x04, 0x00, 0x00])]);
  for (let i = 0; i < opts.samples; i++) {
    const res = await httpRequest(opts.url, "POST", "/poll", {
      headers,
      body: payload,
      timeoutMs: opts.timeoutMs,
    });
    lastStatus = res.status;
    lastContentType = String(res.headers["content-type"] || "");
    if (res.status !== 200) break;
    rtts.push(res.rttMs);
    if (res.headers["x-sd-session"]) gotSession = true;
    const dec = decodeBatch(res.body);
    if (dec.ok && dec.frames.some((f) => f.length >= 1 && f[0] === 0x8d)) gotBinaryBye = true;
  }
  const ok =
    lastStatus === 200 &&
    lastContentType.includes("application/octet-stream") &&
    gotSession &&
    gotBinaryBye &&
    rtts.length === opts.samples;
  return { ok, status: lastStatus, contentType: lastContentType, gotSession, gotBinaryBye, latency: stats(rtts) };
}

async function probeWsAndHold(opts) {
  const ticketBytes = opts.ticketFile ? Buffer.from(fs.readFileSync(opts.ticketFile, "utf8").trim(), "ascii") : null;
  let ws;
  try {
    ws = await openWs(opts.url, { origin: opts.origin, timeoutMs: opts.timeoutMs });
  } catch (err) {
    return { ok: false, error: err.message, upgradeMs: 0, latency: stats([]), idleHold: { ok: false, reason: err.message } };
  }

  try {
    if (ticketBytes) {
      ws.sendBinary(buildHelloFrame(ticketBytes));
    }
    const rtts = [];
    for (let i = 0; i < opts.samples; i++) {
      if (ws.isClosed()) break;
      const token = Buffer.allocUnsafe(4);
      token.writeUInt32LE(i + 1, 0);
      const t0 = performance.now();
      const gotPong = await new Promise((resolve) => {
        const timer = setTimeout(() => {
          off();
          resolve(false);
        }, opts.timeoutMs);
        const off = ws.onEvent((ev) => {
          if (ev.type === "pong" && ev.payload.equals(token)) {
            clearTimeout(timer);
            off();
            resolve(true);
          } else if (ev.type === "close" || ev.type === "error") {
            clearTimeout(timer);
            off();
            resolve(false);
          }
        });
        ws.sendPing(token);
      });
      if (!gotPong) break;
      rtts.push(performance.now() - t0);
    }

    // Idle hold test (default 60 s). Keepalive RFC 6455 ping every 20 s.
    let idleHold = { ok: true, targetMs: opts.holdMs, heldMs: 0, status: "skipped" };
    if (opts.holdMs > 0) {
      const holdStart = performance.now();
      idleHold = await new Promise((resolve) => {
        let done = false;
        let lastCode = 0;
        const finish = (ok, status, code = 0) => {
          if (done) return;
          done = true;
          clearTimeout(endTimer);
          clearInterval(kaTimer);
          off();
          resolve({
            ok,
            targetMs: opts.holdMs,
            heldMs: Math.round(performance.now() - holdStart),
            status,
            closeCode: code || undefined,
          });
        };
        const off = ws.onEvent((ev) => {
          if (ev.type === "close") {
            lastCode = ev.code;
            // Without a ticket, relay closes unauthenticated sockets at helloTimeoutMs with 4001.
            if (!ticketBytes && ev.code === 4001) {
              finish(true, "relay_hello_timeout_4001", ev.code);
            } else {
              finish(false, `closed_${ev.code}`, ev.code);
            }
          } else if (ev.type === "error") {
            finish(false, `error_${ev.error}`, lastCode);
          }
        });
        const kaTimer = setInterval(() => {
          if (!ws.isClosed()) ws.sendPing(Buffer.alloc(0));
        }, Math.min(20_000, Math.max(1_000, Math.floor(opts.holdMs / 3))));
        const endTimer = setTimeout(() => finish(true, "held_full"), opts.holdMs);
      });
    }

    const ok = rtts.length === opts.samples && idleHold.ok;
    return {
      ok,
      upgradeMs: Number(ws.upgradeMs.toFixed(2)),
      latency: stats(rtts),
      idleHold,
    };
  } finally {
    ws.close();
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const result = {
    url: opts.url,
    timestamp: new Date().toISOString(),
    healthz: null,
    wss: null,
    poll: null,
    ok: false,
  };

  try {
    result.healthz = await probeHealth(opts);
  } catch (err) {
    result.healthz = { ok: false, error: err.message };
  }
  result.wss = await probeWsAndHold(opts);
  try {
    result.poll = await probePoll(opts);
  } catch (err) {
    result.poll = { ok: false, error: err.message };
  }
  result.ok = Boolean(result.healthz.ok && result.wss.ok && result.poll.ok);

  if (opts.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(`Snow Day M-02 Probe — ${opts.url}`);
    console.log(`  healthz : ${result.healthz.ok ? "PASS" : "FAIL"} (${result.healthz.status || result.healthz.error}, ${result.healthz.rttMs ?? 0} ms)`);
    console.log(
      `  wss 443 : ${result.wss.ok ? "PASS" : "FAIL"} (upgrade ${result.wss.upgradeMs ?? 0} ms, ` +
        `p50 ${result.wss.latency.p50Ms} ms, p95 ${result.wss.latency.p95Ms} ms, ` +
        `hold ${result.wss.idleHold.status} ${result.wss.idleHold.heldMs ?? 0} ms)`
    );
    console.log(
      `  /poll   : ${result.poll.ok ? "PASS" : "FAIL"} (${result.poll.status || result.poll.error}, ` +
        `p50 ${result.poll.latency?.p50Ms ?? 0} ms, p95 ${result.poll.latency?.p95Ms ?? 0} ms)`
    );
    console.log(`Overall: ${result.ok ? "PASS" : "FAIL"}`);
  }

  process.exit(result.ok ? 0 : 1);
}

main().catch((err) => {
  console.error(`probe_school error: ${err.message}`);
  process.exit(2);
});

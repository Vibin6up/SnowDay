/**
 * Configurable load-test bot runner for Snow Day realtime relay (50 / 200 / 1000 bots).
 * Zero external dependencies — built-in node:http + node:crypto RFC 6455 binary client.
 *
 * Example:
 *   node tools/swarm.js --bots 50 --rooms 5 --duration 5 --url ws://127.0.0.1:8080/ws
 *   SWARM_PRIVKEY_PEM=... node tools/swarm.js --bots 200 --rooms 20 --duration 15
 */
import http from "node:http";
import https from "node:https";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";
import {
  BOUNDS_X_CM,
  BOUNDS_Z_CM,
  MOVE_FLAGS,
  OP_C2S,
  OP_S2C,
  PROTO_VERSION,
  decodeServerFrame,
  encodeClientFrame,
} from "../proto.js";
import { signTicket } from "../ticket.js";
import { decodeBatch, encodeBatch } from "../poll.js";

function encodeClientWsFrame(opcode, payloadBuf) {
  const payload = payloadBuf ? Buffer.from(payloadBuf) : Buffer.alloc(0);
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
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 0x80 | 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  const masked = Buffer.allocUnsafe(len);
  for (let i = 0; i < len; i++) masked[i] = payload[i] ^ mask[i & 3];
  return Buffer.concat([header, mask, masked]);
}

export function connectWsClient(wsUrl, { origin } = {}) {
  const u = new URL(wsUrl);
  const isTls = u.protocol === "wss:";
  const mod = isTls ? https : http;
  const key = crypto.randomBytes(16).toString("base64");
  const headers = {
    Connection: "Upgrade",
    Upgrade: "websocket",
    "Sec-WebSocket-Version": "13",
    "Sec-WebSocket-Key": key,
  };
  if (origin) headers.Origin = origin;

  return new Promise((resolve, reject) => {
    const req = mod.request({
      hostname: u.hostname,
      port: u.port || (isTls ? 443 : 80),
      path: `${u.pathname}${u.search}`,
      headers,
    });

    req.once("response", (res) => {
      reject(new Error(`WS upgrade rejected: HTTP ${res.statusCode}`));
    });
    req.once("error", reject);
    req.once("upgrade", (_res, socket, head) => {
      let rx = head && head.length ? Buffer.from(head) : Buffer.alloc(0);
      let closed = false;
      const listeners = { message: [], close: [] };

      const emitClose = (code) => {
        if (closed) return;
        closed = true;
        for (const fn of listeners.close) fn(code);
      };

      const drain = () => {
        while (!closed && rx.length >= 2) {
          const opcode = rx[0] & 0x0f;
          let len = rx[1] & 0x7f;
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
          const payload = Buffer.from(rx.subarray(off, off + len));
          rx = rx.subarray(off + len);
          if (opcode === 0x08) {
            const code = payload.length >= 2 ? payload.readUInt16BE(0) : 1000;
            socket.end();
            emitClose(code);
            return;
          }
          if (opcode === 0x09) {
            if (!socket.destroyed) socket.write(encodeClientWsFrame(0x0a, payload));
            continue;
          }
          if (opcode === 0x02) {
            for (const fn of listeners.message) fn(payload);
          }
        }
      };

      socket.setNoDelay(true);
      socket.on("data", (chunk) => {
        rx = rx.length ? Buffer.concat([rx, chunk]) : chunk;
        drain();
      });
      socket.on("end", () => emitClose(1006));
      socket.on("close", () => emitClose(1006));
      socket.on("error", () => emitClose(1006));

      resolve({
        sendBinary(buf) {
          if (!closed && !socket.destroyed) socket.write(encodeClientWsFrame(0x02, buf));
        },
        sendText(str) {
          if (!closed && !socket.destroyed) {
            socket.write(encodeClientWsFrame(0x01, Buffer.from(str, "utf8")));
          }
        },
        sendRawFrame(opcode, buf) {
          if (!closed && !socket.destroyed) socket.write(encodeClientWsFrame(opcode, buf));
        },
        onMessage(fn) {
          listeners.message.push(fn);
        },
        onClose(fn) {
          listeners.close.push(fn);
        },
        close(code = 1000) {
          if (closed || socket.destroyed) return;
          const payload = Buffer.allocUnsafe(2);
          payload.writeUInt16BE(code, 0);
          socket.write(encodeClientWsFrame(0x08, payload));
          socket.end();
        },
        isClosed() {
          return closed;
        },
      });

      if (rx.length) drain();
    });

    req.end();
  });
}

function makeBotClaims(index, roomCount, nowSec) {
  const nid = 1 + (index % Math.max(1, roomCount));
  const cid = `cls${1 + Math.floor(nid / 4)}`;
  return {
    jti: `bot-${index}-${crypto.randomBytes(6).toString("hex")}`,
    iat: nowSec,
    exp: nowSec + 55,
    uid: `b${String(index).padStart(6, "0")}`,
    cid,
    nid,
    home_lot: index % 10,
    cap: 15,
    role: "student",
    vis: 0,
    social: "on",
    watch: false,
    resident: true,
  };
}

function pct(arr, p) {
  if (!arr.length) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  return Number(s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(2));
}

export async function runSwarm({
  url = "ws://127.0.0.1:8080/ws",
  bots = 50,
  rooms = 5,
  durationSec = 3,
  privateKey,
  kid = "k1",
  origin = "",
  rampBatch = 25,
  rampGapMs = 15,
  moveIntervalMs = 100,
  pollMode = false,
} = {}) {
  const privKey =
    privateKey || crypto.generateKeyPairSync("ed25519").privateKey;

  const rssStart = process.memoryUsage().rss;
  let connected = 0;
  let welcomed = 0;
  let sentFrames = 0;
  let recvFrames = 0;
  let snapsRecv = 0;
  let errors = 0;
  const closeCodes = [];
  const pingRtts = [];
  const clients = [];

  if (pollMode) {
    const httpUrl = url.replace(/^ws/, "http").replace(/\/ws$/, "/poll");
    const tasks = [];
    for (let i = 0; i < bots; i++) {
      tasks.push(
        (async () => {
          try {
            const ticket = signTicket(makeBotClaims(i, rooms, Math.floor(Date.now() / 1000)), privKey, kid);
            const hello = encodeClientFrame(OP_C2S.HELLO, { v: PROTO_VERSION, sub: 1, vis: 0, ticket });
            const res = await fetch(httpUrl, {
              method: "POST",
              headers: {
                "Content-Type": "application/octet-stream",
                ...(origin ? { Origin: origin } : {}),
              },
              body: encodeBatch([hello]),
            });
            if (!res.ok) {
              errors += 1;
              return;
            }
            connected += 1;
            const sid = res.headers.get("x-sd-session") || "";
            const batch = decodeBatch(Buffer.from(await res.arrayBuffer()));
            if (batch.ok) {
              for (const f of batch.frames) {
                recvFrames += 1;
                if (f[0] === OP_S2C.WELCOME) welcomed += 1;
                if (f[0] === OP_S2C.SNAP) snapsRecv += 1;
              }
            }
            if (sid) {
              const mv = encodeClientFrame(OP_C2S.MOVE, {
                x: (i * 100) % 4000,
                z: 0,
                yaw: i & 255,
                flags: MOVE_FLAGS.MOVE,
                speed: 50,
              });
              const r2 = await fetch(httpUrl, {
                method: "POST",
                headers: {
                  "Content-Type": "application/octet-stream",
                  "X-SD-Session": sid,
                  ...(origin ? { Origin: origin } : {}),
                },
                body: encodeBatch([mv]),
              });
              sentFrames += 1;
              if (r2.ok) {
                const b2 = decodeBatch(Buffer.from(await r2.arrayBuffer()));
                if (b2.ok) recvFrames += b2.frames.length;
              }
            }
          } catch {
            errors += 1;
          }
        })()
      );
    }
    await Promise.all(tasks);
    return {
      bots,
      rooms,
      connected,
      welcomed,
      sentFrames,
      recvFrames,
      snapsRecv,
      errors,
      closeCodes,
      pingP50Ms: 0,
      pingP99Ms: 0,
      rssDeltaBytes: process.memoryUsage().rss - rssStart,
    };
  }

  for (let i = 0; i < bots; i += rampBatch) {
    const batch = [];
    const end = Math.min(bots, i + rampBatch);
    for (let j = i; j < end; j++) {
      batch.push(
        (async (idx) => {
          try {
            const ws = await connectWsClient(url, { origin });
            connected += 1;
            const bot = {
              ws,
              idx,
              x: ((idx * 173) % 8000) - 4000,
              z: ((idx * 131) % 4000) - 2000,
              dir: idx % 2 === 0 ? 1 : -1,
              pingSentAt: 0,
              timer: null,
            };
            ws.onMessage((buf) => {
              recvFrames += 1;
              try {
                const msg = decodeServerFrame(buf);
                if (msg.op === OP_S2C.WELCOME) welcomed += 1;
                else if (msg.op === OP_S2C.SNAP) snapsRecv += 1;
                else if (msg.op === OP_S2C.PONG && bot.pingSentAt > 0) {
                  pingRtts.push(Date.now() - bot.pingSentAt);
                  bot.pingSentAt = 0;
                }
              } catch {
                errors += 1;
              }
            });
            ws.onClose((code) => {
              if (bot.timer) clearInterval(bot.timer);
              if (code !== 1000 && code !== 4008) closeCodes.push(code);
            });
            const nowSec = Math.floor(Date.now() / 1000);
            const ticket = signTicket(makeBotClaims(idx, rooms, nowSec), privKey, kid);
            ws.sendBinary(encodeClientFrame(OP_C2S.HELLO, { v: PROTO_VERSION, sub: 1, vis: 0, ticket }));
            sentFrames += 1;

            let step = 0;
            bot.timer = setInterval(() => {
              if (ws.isClosed()) return;
              step += 1;
              // Move smoothly at ~5 u/s (50 cm per 100 ms tick) inside map bounds.
              bot.x += bot.dir * 50;
              if (bot.x > BOUNDS_X_CM - 500 || bot.x < -BOUNDS_X_CM + 500) bot.dir *= -1;
              ws.sendBinary(
                encodeClientFrame(OP_C2S.MOVE, {
                  x: bot.x,
                  z: bot.z,
                  yaw: bot.dir > 0 ? 64 : 192,
                  flags: MOVE_FLAGS.MOVE,
                  speed: 50,
                })
              );
              sentFrames += 1;
              if (step % 15 === 0) {
                bot.pingSentAt = Date.now();
                ws.sendBinary(encodeClientFrame(OP_C2S.PING, { tClient: Date.now() & 0xffff }));
                sentFrames += 1;
              }
            }, moveIntervalMs);
            bot.timer.unref();
            clients.push(bot);
          } catch {
            errors += 1;
          }
        })(j)
      );
    }
    await Promise.all(batch);
    if (rampGapMs > 0 && end < bots) {
      await new Promise((r) => setTimeout(r, rampGapMs));
    }
  }

  await new Promise((r) => setTimeout(r, durationSec * 1000));

  for (const bot of clients) {
    if (bot.timer) clearInterval(bot.timer);
    bot.ws.close(1000);
  }
  await new Promise((r) => setTimeout(r, 150));

  return {
    bots,
    rooms,
    connected,
    welcomed,
    sentFrames,
    recvFrames,
    snapsRecv,
    errors,
    closeCodes,
    pingP50Ms: pct(pingRtts, 0.5),
    pingP99Ms: pct(pingRtts, 0.99),
    rssDeltaBytes: process.memoryUsage().rss - rssStart,
  };
}

function parseArgs(argv) {
  const out = { bots: 50, rooms: 5, durationSec: 5, url: "ws://127.0.0.1:8080/ws", kid: "k1", pollMode: false, origin: "" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--bots") out.bots = Number(argv[++i]);
    else if (a === "--rooms") out.rooms = Number(argv[++i]);
    else if (a === "--duration") out.durationSec = Number(argv[++i]);
    else if (a === "--url") out.url = argv[++i];
    else if (a === "--kid") out.kid = argv[++i];
    else if (a === "--origin") out.origin = argv[++i];
    else if (a === "--poll") out.pollMode = true;
  }
  return out;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  const pem = process.env.SWARM_PRIVKEY_PEM;
  const privateKey = pem ? crypto.createPrivateKey(pem) : undefined;
  if (!privateKey) {
    process.stderr.write("Note: SWARM_PRIVKEY_PEM not set; using ephemeral key (target server must trust matching pubkey).\n");
  }
  const report = await runSwarm({ ...args, privateKey });
  process.stdout.write(JSON.stringify(report, null, 2) + "\n");
  process.exit(report.errors === 0 && report.welcomed === report.bots ? 0 : 1);
}

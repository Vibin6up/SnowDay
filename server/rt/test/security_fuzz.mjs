/**
 * Snow Day RT relay security & protocol fuzz suite (Wave 4 #18).
 * Runs entirely on loopback (127.0.0.1:0) with runtime-generated Ed25519 keys.
 *
 * Covers:
 *   1. 1,200+ deterministic seeded fuzzed binary frames (bad opcodes, truncated
 *      lengths, trailing bytes, oversized payloads, out-of-range enums, raw
 *      RFC 6455 violations, text frames, duplicate HELLO) -> zero uncaught
 *      exceptions/crashes and clean 4006 / drop behavior.
 *   2. Forged, unknown-kid, tampered, malformed, expired, future-iat,
 *      ttl-exceeded, replayed, wrong-origin/missing-origin, and PII-bearing
 *      Ed25519 tickets rejected (4001 / HTTP 403 for Origin).
 *   3. Speed-hack bursts (>27 u/s, out-of-bounds) & emote floods throttled,
 *      dropped, and strike-quieted without crashing or stalling the room.
 *   4. Invisible staff (vis=1) emits zero JOIN/LEAVE/SNAP/activity leaks to
 *      students; non-staff vis=1 and staff ticket-vis=0/hello-vis=1 are forced
 *      to vis=0; visible<->invisible swaps behave strictly per spec.
 *
 * Usage:
 *   node server/rt/test/security_fuzz.mjs
 */
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { existsSync } from "node:fs";
import http from "node:http";
import { fileURLToPath } from "node:url";

const LOCAL_RT_DIR = new URL("../", import.meta.url);
const SIBLING_RT_DIR = new URL("../../../../wt-mp-relay/server/rt/", import.meta.url);
const RT_DIR = existsSync(fileURLToPath(new URL("index.js", LOCAL_RT_DIR)))
  ? LOCAL_RT_DIR
  : SIBLING_RT_DIR;

const { createRelayServer } = await import(new URL("index.js", RT_DIR).href);
const {
  C2S_SCHEMA,
  CLOSE,
  EMPTY_SLOT,
  KEY_LEN,
  MAX_AUTH_FRAME_BYTES,
  MAX_GAME_FRAME_BYTES,
  MOVE_FLAGS,
  OP_C2S,
  OP_S2C,
  PROTO_VERSION,
  ROLE,
  WELCOME_FLAGS,
  assertNoTextSchema,
  decodeServerFrame,
  encodeClientFrame,
} = await import(new URL("proto.js", RT_DIR).href);
const { signTicket } = await import(new URL("ticket.js", RT_DIR).href);

const GOOD_ORIGIN = "https://play.snowday.example";
const BAD_ORIGIN = "https://evil.example";
const SEED = 0x5d4f7a13;

function createRng(seed) {
  let state = seed >>> 0;
  return {
    nextU32() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return (t ^ (t >>> 14)) >>> 0;
    },
    int(min, max) {
      return min + (this.nextU32() % (max - min + 1));
    },
    bytes(len) {
      const out = Buffer.allocUnsafe(len);
      for (let i = 0; i < len; i++) out[i] = this.nextU32() & 0xff;
      return out;
    },
  };
}

function makeKeyPair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  return {
    publicKey,
    privateKey,
    pubPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
  };
}

function makeClaims(overrides = {}) {
  const nowSec = Math.floor(Date.now() / 1000);
  return {
    jti: `jti-${crypto.randomBytes(8).toString("hex")}`,
    iat: nowSec,
    exp: nowSec + 55,
    uid: `u${crypto.randomBytes(4).toString("hex")}`,
    cid: "cls1",
    nid: 1,
    home_lot: 1,
    cap: 10,
    role: "student",
    vis: 0,
    social: "on",
    watch: false,
    resident: false,
    calm: false,
    ...overrides,
  };
}

function buildWsFrame({
  fin = 1,
  rsv = 0,
  opcode = 0x02,
  payload = Buffer.alloc(0),
  masked = true,
  lenOverride = null,
} = {}) {
  const body = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  const len = lenOverride !== null ? lenOverride : body.length;
  const maskBit = masked ? 0x80 : 0x00;
  let header;
  if (len <= 125) {
    header = Buffer.allocUnsafe(2);
    header[0] = ((fin ? 0x80 : 0) | ((rsv & 0x07) << 4) | (opcode & 0x0f)) & 0xff;
    header[1] = maskBit | len;
  } else if (len <= 0xffff) {
    header = Buffer.allocUnsafe(4);
    header[0] = ((fin ? 0x80 : 0) | ((rsv & 0x07) << 4) | (opcode & 0x0f)) & 0xff;
    header[1] = maskBit | 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = ((fin ? 0x80 : 0) | ((rsv & 0x07) << 4) | (opcode & 0x0f)) & 0xff;
    header[1] = maskBit | 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  if (!masked) return Buffer.concat([header, body]);
  const mask = crypto.randomBytes(4);
  const maskedBody = Buffer.allocUnsafe(body.length);
  for (let i = 0; i < body.length; i++) maskedBody[i] = body[i] ^ mask[i & 3];
  return Buffer.concat([header, mask, maskedBody]);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function connectWs(wsUrl, { origin = GOOD_ORIGIN, includeOrigin = true, openSockets } = {}) {
  const u = new URL(wsUrl);
  const headers = {
    Connection: "Upgrade",
    Upgrade: "websocket",
    "Sec-WebSocket-Version": "13",
    "Sec-WebSocket-Key": crypto.randomBytes(16).toString("base64"),
  };
  if (includeOrigin && origin !== null) headers.Origin = origin;

  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: u.hostname,
      port: u.port,
      path: `${u.pathname}${u.search}`,
      headers,
      agent: false,
    });

    req.once("response", (res) => {
      res.resume();
      const err = new Error(`WS upgrade rejected: HTTP ${res.statusCode}`);
      err.statusCode = res.statusCode;
      reject(err);
    });
    req.once("error", reject);
    req.once("upgrade", (_res, socket, head) => {
      if (openSockets) openSockets.add(socket);
      let rx = head && head.length ? Buffer.from(head) : Buffer.alloc(0);
      let closed = false;
      let closeCode = null;
      const msgs = [];
      const rawMsgs = [];
      const msgWaiters = [];
      const closeWaiters = [];

      const emitClose = (code) => {
        if (closed) return;
        closed = true;
        closeCode = code;
        while (closeWaiters.length) {
          const w = closeWaiters.shift();
          clearTimeout(w.timer);
          w.resolve(code);
        }
      };

      const dispatchMsg = (buf) => {
        rawMsgs.push(buf);
        let decoded = null;
        try {
          decoded = decodeServerFrame(buf);
        } catch {
          return;
        }
        msgs.push(decoded);
        for (let i = msgWaiters.length - 1; i >= 0; i--) {
          if (msgWaiters[i].pred(decoded)) {
            const w = msgWaiters.splice(i, 1)[0];
            clearTimeout(w.timer);
            w.resolve(decoded);
          }
        }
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
            emitClose(code);
            if (!socket.destroyed) socket.destroy();
            return;
          }
          if (opcode === 0x09) {
            if (!socket.destroyed) socket.write(buildWsFrame({ opcode: 0x0a, payload }));
            continue;
          }
          if (opcode === 0x02) {
            dispatchMsg(payload);
          }
        }
      };

      socket.setNoDelay(true);
      socket.on("data", (chunk) => {
        rx = rx.length ? Buffer.concat([rx, chunk]) : chunk;
        drain();
      });
      socket.on("end", () => emitClose(closeCode ?? 1006));
      socket.on("close", () => {
        if (openSockets) openSockets.delete(socket);
        emitClose(closeCode ?? 1006);
      });
      socket.on("error", () => emitClose(closeCode ?? 1006));

      const client = {
        msgs,
        rawMsgs,
        sendBinary(buf) {
          if (!closed && !socket.destroyed) {
            socket.write(buildWsFrame({ opcode: 0x02, payload: buf }));
          }
        },
        sendText(str) {
          if (!closed && !socket.destroyed) {
            socket.write(buildWsFrame({ opcode: 0x01, payload: Buffer.from(str, "utf8") }));
          }
        },
        sendRawFrame(opts) {
          if (!closed && !socket.destroyed) {
            socket.write(buildWsFrame(opts));
          }
        },
        waitMsg(pred, timeoutMs = 2000, label = "S2C message") {
          const hit = msgs.find(pred);
          if (hit) return Promise.resolve(hit);
          return new Promise((resolve2, reject2) => {
            const timer = setTimeout(
              () => reject2(new Error(`Timed out waiting for ${label}`)),
              timeoutMs
            );
            msgWaiters.push({ pred, resolve: resolve2, timer });
          });
        },
        waitClose(timeoutMs = 2000) {
          if (closed) return Promise.resolve(closeCode);
          return new Promise((resolve2, reject2) => {
            const timer = setTimeout(
              () => reject2(new Error("Timed out waiting for WS close")),
              timeoutMs
            );
            closeWaiters.push({ resolve: resolve2, timer });
          });
        },
        close(code = 1000) {
          if (closed || socket.destroyed) return;
          const p = Buffer.allocUnsafe(2);
          p.writeUInt16BE(code, 0);
          socket.write(buildWsFrame({ opcode: 0x08, payload: p }));
          socket.end();
        },
        destroy() {
          if (!socket.destroyed) socket.destroy();
          emitClose(closeCode ?? 1006);
        },
        isClosed() {
          return closed;
        },
      };

      resolve(client);
      if (rx.length) drain();
    });
    req.end();
  });
}

async function joinWithTicket(server, keys, claimOverrides = {}, helloOverrides = {}, openSockets) {
  const claims = makeClaims(claimOverrides);
  const ticket = signTicket(claims, keys.privateKey, "k1");
  const ws = await connectWs(server.url, { openSockets });
  ws.sendBinary(
    encodeClientFrame(OP_C2S.HELLO, {
      v: PROTO_VERSION,
      sub: 1,
      vis: claims.vis,
      ticket,
      ...helloOverrides,
    })
  );
  const welcome = await ws.waitMsg((m) => m.op === OP_S2C.WELCOME, 2000, `WELCOME(${claims.uid}, nid=${claims.nid})`);
  return { ws, claims, ticket, welcome };
}

function buildFuzzCorpus(rng, validTicket) {
  const cases = [];
  const validOps = new Set(Object.keys(C2S_SCHEMA).map(Number));
  const invalidOps = [];
  for (let op = 0; op <= 0xff; op++) {
    if (!validOps.has(op)) invalidOps.push(op);
  }
  const gameOps = Object.entries(C2S_SCHEMA)
    .filter(([, def]) => !def.auth)
    .map(([op, def]) => ({ op: Number(op), def }));

  // 1. Bad opcodes (all invalid ops, both pre- and post-HELLO)
  for (let i = 0; i < invalidOps.length; i++) {
    const op = invalidOps[i];
    const buf = Buffer.allocUnsafe(rng.int(1, 16));
    buf[0] = op;
    rng.bytes(buf.length - 1).copy(buf, 1);
    cases.push({ kind: "bad_op", phase: i % 2 === 0 ? "pre" : "post", buf, expected: CLOSE.PROTO_ERR });
  }

  // 2. Empty binary frames (pre and post)
  for (let i = 0; i < 20; i++) {
    cases.push({ kind: "empty_bin", phase: i % 2 === 0 ? "pre" : "post", buf: Buffer.alloc(0), expected: CLOSE.PROTO_ERR });
  }

  // 3. Truncated lengths for every gameplay op and both auth ops
  for (let i = 0; i < 260; i++) {
    if (i % 5 === 0) {
      const isHello = i % 10 === 0;
      const op = isHello ? OP_C2S.HELLO : OP_C2S.TICKET;
      const maxTrunc = isHello ? 24 : 6;
      const len = rng.int(1, maxTrunc);
      const buf = rng.bytes(len);
      buf[0] = op;
      if (op === OP_C2S.HELLO && len >= 4) {
        buf[1] = PROTO_VERSION;
        buf[2] = 1;
        buf[3] = 0;
      }
      if (op === OP_C2S.TICKET && len >= 2) buf[1] = 0;
      cases.push({ kind: "trunc_auth", phase: isHello ? "pre" : "post", buf, expected: CLOSE.PROTO_ERR });
    } else {
      const { op, def } = gameOps[rng.int(0, gameOps.length - 1)];
      const len = rng.int(1, def.bytes - 1);
      const buf = rng.bytes(len);
      buf[0] = op;
      cases.push({ kind: "trunc_game", phase: "post", buf, expected: CLOSE.PROTO_ERR });
    }
  }

  // 4. Trailing bytes & mismatched auth opaque_u16 lengths
  for (let i = 0; i < 160; i++) {
    if (i % 4 === 0) {
      const base = encodeClientFrame(OP_C2S.HELLO, { v: PROTO_VERSION, sub: 1, vis: 0, ticket: validTicket });
      const mutated = Buffer.concat([base, rng.bytes(rng.int(1, 16))]);
      if (mutated.length <= MAX_AUTH_FRAME_BYTES) {
        cases.push({ kind: "trail_auth", phase: "pre", buf: mutated, expected: CLOSE.PROTO_ERR });
      }
    } else {
      const { op, def } = gameOps[rng.int(0, gameOps.length - 1)];
      const extra = rng.int(1, Math.max(1, MAX_GAME_FRAME_BYTES - def.bytes));
      const buf = rng.bytes(def.bytes + extra);
      buf[0] = op;
      cases.push({ kind: "trail_game", phase: "post", buf, expected: CLOSE.PROTO_ERR });
    }
  }

  // 5. Out-of-range enum fields for every constrained C2S op
  const enumCases = [
    () => Buffer.from([OP_C2S.MOVE, 0, 0, 0, 0, 0, rng.int(0x20, 0xff), 0]),
    () => Buffer.from([OP_C2S.EMOTE, rng.int(13, 255)]),
    () => Buffer.from([OP_C2S.STATE, rng.int(8, 255), 0]),
    () => Buffer.from([OP_C2S.ACT, rng.int(0, 1) === 0 ? 0 : rng.int(10, 255), 0, 0]),
    () => Buffer.from([OP_C2S.CHANGED, rng.int(0, 1) === 0 ? 0 : rng.int(6, 255), 0, 0]),
    () => Buffer.from([OP_C2S.SUB, rng.int(2, 255)]),
    () => Buffer.from([OP_C2S.LOBBY, rng.int(0, 1) === 0 ? 0 : rng.int(6, 255)]),
    () => Buffer.from([OP_C2S.M_STATE, 0, rng.int(4, 255)]),
    () => Buffer.from([OP_C2S.M_HIT, 0, 0, rng.int(11, 255), 0]),
    () => Buffer.from([OP_C2S.M_HIT, 0, 0, 0, rng.int(11, 255)]),
    () => Buffer.from([OP_C2S.M_BLOCK, 0, 0, rng.int(4, 255)]),
    () => Buffer.from([OP_C2S.M_BOT, 0, rng.int(16, 255), 0]),
    () => Buffer.from([OP_C2S.M_READY, rng.int(2, 255), 0, 0]),
    () => Buffer.from([OP_C2S.M_READY, 0, rng.int(2, 255), 0]),
    () => Buffer.from([OP_C2S.M_READY, 0, 0, rng.int(2, 255)]),
    () => Buffer.from([OP_C2S.M_QPROG, rng.int(2, 255), 0]),
    () => Buffer.from([OP_C2S.M_QPROG, 0, rng.int(51, 255)]),
  ];
  for (let i = 0; i < 255; i++) {
    cases.push({ kind: "bad_enum", phase: "post", buf: enumCases[i % enumCases.length](), expected: CLOSE.PROTO_ERR });
  }
  for (let i = 0; i < 40; i++) {
    const buf = encodeClientFrame(OP_C2S.HELLO, {
      v: PROTO_VERSION,
      sub: i % 2 === 0 ? rng.int(2, 255) : 1,
      vis: i % 2 === 1 ? rng.int(2, 255) : 0,
      ticket: validTicket,
    });
    cases.push({ kind: "bad_hello_enum", phase: "pre", buf, expected: CLOSE.PROTO_ERR });
  }

  // 6. Oversized binary payloads (gameplay >64 B, auth >512 B, WS >512 B)
  for (let i = 0; i < 120; i++) {
    if (i % 3 === 0) {
      const { op } = gameOps[rng.int(0, gameOps.length - 1)];
      const buf = rng.bytes(rng.int(MAX_GAME_FRAME_BYTES + 1, MAX_AUTH_FRAME_BYTES));
      buf[0] = op;
      cases.push({ kind: "oversized_game", phase: "post", buf, expected: CLOSE.PROTO_ERR });
    } else {
      const buf = rng.bytes(rng.int(MAX_AUTH_FRAME_BYTES + 1, 1024));
      buf[0] = i % 2 === 0 ? OP_C2S.HELLO : OP_C2S.MOVE;
      cases.push({ kind: "oversized_ws", phase: i % 2 === 0 ? "pre" : "post", buf, expected: CLOSE.PROTO_ERR });
    }
  }

  // 7. Arbitrary deterministic binary fuzz blobs (pre-HELLO with non-HELLO op byte)
  for (let i = 0; i < 180; i++) {
    const buf = rng.bytes(rng.int(1, 200));
    if (buf[0] === OP_C2S.HELLO) buf[0] = 0xfe;
    cases.push({ kind: "rand_pre", phase: "pre", buf, expected: CLOSE.PROTO_ERR });
  }

  // 8. Text WS frames (pre-HELLO and post-HELLO)
  const textSamples = [
    "",
    "hello world",
    '{"op":"chat","msg":"test"}',
    "MOVE 0 0",
    "a".repeat(200),
    "\u2603\u2744",
  ];
  for (let i = 0; i < 24; i++) {
    cases.push({
      kind: "text_ws",
      phase: i % 2 === 0 ? "pre" : "post",
      text: textSamples[i % textSamples.length],
      expected: CLOSE.PROTO_ERR,
    });
  }

  // 9. Duplicate HELLO after auth + wrong protocol version on HELLO
  cases.push({
    kind: "dup_hello",
    phase: "post",
    buf: encodeClientFrame(OP_C2S.HELLO, { v: PROTO_VERSION, sub: 1, vis: 0, ticket: validTicket }),
    expected: CLOSE.PROTO_ERR,
  });
  cases.push({
    kind: "old_proto",
    phase: "pre",
    buf: encodeClientFrame(OP_C2S.HELLO, { v: PROTO_VERSION + 1, sub: 1, vis: 0, ticket: validTicket }),
    expected: CLOSE.OLD_PROTO,
  });

  // 10. Raw RFC 6455 wire violations (unmasked, RSV bits, bad opcodes, oversized control, fake 10 MB len, bad cont)
  const rawCases = [
    { kind: "raw_unmasked", raw: { opcode: 0x02, payload: Buffer.from([0x04, 1, 2]), masked: false } },
    { kind: "raw_rsv1", raw: { opcode: 0x02, rsv: 0x04, payload: Buffer.from([0x04, 1, 2]) } },
    { kind: "raw_rsv2", raw: { opcode: 0x02, rsv: 0x02, payload: Buffer.from([0x04, 1, 2]) } },
    { kind: "raw_bad_op3", raw: { opcode: 0x03, payload: Buffer.from([1, 2]) } },
    { kind: "raw_bad_op11", raw: { opcode: 0x0b, payload: Buffer.alloc(0) } },
    { kind: "raw_ctrl_big", raw: { opcode: 0x09, payload: rng.bytes(126) } },
    { kind: "raw_ctrl_frag", raw: { fin: 0, opcode: 0x09, payload: Buffer.from([1]) } },
    { kind: "raw_big_len", raw: { opcode: 0x02, payload: Buffer.alloc(0), lenOverride: 10_000_000 } },
    { kind: "raw_unexp_cont", raw: { opcode: 0x00, payload: Buffer.from([1, 2, 3]) } },
    {
      kind: "raw_frag_overflow",
      multiRaw: [
        { fin: 0, opcode: 0x02, payload: rng.bytes(300) },
        { fin: 1, opcode: 0x00, payload: rng.bytes(300) },
      ],
    },
  ];
  for (const rc of rawCases) {
    cases.push({ ...rc, phase: "pre", expected: CLOSE.PROTO_ERR });
  }

  // Shuffle deterministically
  for (let i = cases.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const tmp = cases[i];
    cases[i] = cases[j];
    cases[j] = tmp;
  }

  return cases;
}

async function runPool(items, concurrency, fn) {
  let idx = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (idx < items.length) {
      const i = idx++;
      await fn(items[i], i);
    }
  });
  await Promise.all(workers);
}

async function testFuzzFrames(server, keys, rng, openSockets) {
  const validTicket = signTicket(makeClaims({ nid: 10 }), keys.privateKey, "k1");
  const corpus = buildFuzzCorpus(rng, validTicket);
  assert.ok(corpus.length >= 1000, `Expected >= 1000 fuzz frames, got ${corpus.length}`);

  let protoErrCloses = 0;
  let oldProtoCloses = 0;

  // Test pre-HELLO fuzz cases directly on fresh sockets.
  const preCases = corpus.filter((c) => c.phase === "pre");
  await runPool(preCases, 24, async (tc) => {
    const ws = await connectWs(server.url, { openSockets });
    if (tc.multiRaw) {
      for (const part of tc.multiRaw) ws.sendRawFrame(part);
    } else if (tc.raw) {
      ws.sendRawFrame(tc.raw);
    } else if (tc.text !== undefined) {
      ws.sendText(tc.text);
    } else {
      ws.sendBinary(tc.buf);
    }
    const code = await ws.waitClose(2500);
    assert.equal(code, tc.expected, `Pre-HELLO fuzz ${tc.kind} closed with ${code}, expected ${tc.expected}`);
    if (code === CLOSE.PROTO_ERR) protoErrCloses += 1;
    if (code === CLOSE.OLD_PROTO) oldProtoCloses += 1;
  });

  // Test post-HELLO fuzz cases on authenticated sockets (distinct room ids avoid hold-slot saturation).
  const postCases = corpus.filter((c) => c.phase === "post");
  await runPool(postCases, 20, async (tc, i) => {
    const { ws } = await joinWithTicket(
      server,
      keys,
      { nid: 1000 + i, cap: 10, uid: `fz${String(i).padStart(4, "0")}` },
      {},
      openSockets
    );
    if (tc.text !== undefined) ws.sendText(tc.text);
    else ws.sendBinary(tc.buf);
    const code = await ws.waitClose(2500);
    assert.equal(code, tc.expected, `Post-HELLO fuzz ${tc.kind} closed with ${code}, expected ${tc.expected}`);
    if (code === CLOSE.PROTO_ERR) protoErrCloses += 1;
  });

  // Boundary chaos with structurally valid frames: int16 min/max & invalid targets must not crash room.
  const boundary = await joinWithTicket(server, keys, { nid: 12, uid: "bnd1" }, {}, openSockets);
  boundary.ws.sendBinary(encodeClientFrame(OP_C2S.MOVE, { x: -32768, z: 32767, yaw: 255, flags: 0x1f, speed: 255 }));
  boundary.ws.sendBinary(encodeClientFrame(OP_C2S.THROW, { x: 32767, z: -32768 }));
  boundary.ws.sendBinary(encodeClientFrame(OP_C2S.ACT, { action: 9, target: 39, arg: 255 }));
  boundary.ws.sendBinary(encodeClientFrame(OP_C2S.ACT, { action: 1, target: boundary.welcome.you, arg: 1 }));
  boundary.ws.sendBinary(encodeClientFrame(OP_C2S.PING, { tClient: 1234 }));
  const pong = await boundary.ws.waitMsg((m) => m.op === OP_S2C.PONG && m.tClient === 1234, 1500);
  assert.equal(pong.tClient, 1234);
  boundary.ws.close(1000);
  await boundary.ws.waitClose(1000);

  // Confirm server health remains green after fuzzing.
  const health = await fetch(`${server.httpUrl}/healthz`).then((r) => r.json());
  assert.equal(health.ok, true, "Relay /healthz must stay ok after fuzz suite");

  return { totalFuzzed: corpus.length, protoErrCloses, oldProtoCloses };
}

async function expectTicketRejected(server, ticketBuf, vis = 0, label = "ticket", openSockets) {
  const ws = await connectWs(server.url, { openSockets });
  ws.sendBinary(
    encodeClientFrame(OP_C2S.HELLO, {
      v: PROTO_VERSION,
      sub: 1,
      vis,
      ticket: ticketBuf,
    })
  );
  const code = await ws.waitClose(2000);
  assert.equal(code, CLOSE.BAD_TICKET, `${label} should close 4001, got ${code}`);
}

async function testTicketsAndOrigin(server, keys, rogueKeys, openSockets) {
  const nowSec = Math.floor(Date.now() / 1000);
  let rejected = 0;

  // Wrong Origin & missing Origin on WS upgrade (HTTP 403)
  await assert.rejects(
    () => connectWs(server.url, { origin: BAD_ORIGIN, openSockets }),
    (err) => err.statusCode === 403
  );
  rejected += 1;
  await assert.rejects(
    () => connectWs(server.url, { includeOrigin: false, openSockets }),
    (err) => err.statusCode === 403
  );
  rejected += 1;

  // Wrong Origin on /poll (HTTP 403)
  const pollRes = await fetch(`${server.httpUrl}/poll`, {
    method: "POST",
    headers: { Origin: BAD_ORIGIN },
    body: Buffer.alloc(0),
  });
  assert.equal(pollRes.status, 403, "Wrong Origin on /poll must return HTTP 403");
  rejected += 1;

  // Forged / tampered / malformed tickets -> 4001
  const validBuf = signTicket(makeClaims({ nid: 20 }), keys.privateKey, "k1");
  const [payB64, sigB64] = validBuf.toString("ascii").split(".");
  const tamperedPay = Buffer.from(
    JSON.stringify({ ...makeClaims({ nid: 20, role: "staff", vis: 1 }), kid: "k1" }),
    "utf8"
  ).toString("base64url");
  const sigBytes = Buffer.from(sigB64, "base64url");
  sigBytes[0] ^= 0xff;
  const badSigBuf = Buffer.from(`${payB64}.${sigBytes.toString("base64url")}`, "ascii");

  const forgedCases = [
    ["wrong_key", signTicket(makeClaims({ nid: 20 }), rogueKeys.privateKey, "k1")],
    ["unknown_kid", signTicket(makeClaims({ nid: 20 }), keys.privateKey, "k999")],
    ["tampered_payload", Buffer.from(`${tamperedPay}.${sigB64}`, "ascii")],
    ["flipped_sig_bit", badSigBuf],
    ["missing_dot", Buffer.from("notaticket".repeat(6), "ascii")],
    ["too_short", Buffer.from("a.b", "ascii")],
    ["bad_json", Buffer.from(`${Buffer.from("{bad", "utf8").toString("base64url")}.${sigB64}`, "ascii")],
    ["array_json", Buffer.from(`${Buffer.from("[1,2,3]", "utf8").toString("base64url")}.${sigB64}`, "ascii")],
    ["expired", signTicket(makeClaims({ nid: 20, iat: nowSec - 50, exp: nowSec - 1 }), keys.privateKey, "k1")],
    ["future_iat", signTicket(makeClaims({ nid: 20, iat: nowSec + 60, exp: nowSec + 110 }), keys.privateKey, "k1")],
    ["ttl_exceeded", signTicket(makeClaims({ nid: 20, iat: nowSec, exp: nowSec + 120 }), keys.privateKey, "k1")],
    ["exp_le_iat", signTicket(makeClaims({ nid: 20, iat: nowSec, exp: nowSec }), keys.privateKey, "k1")],
  ];

  for (const [label, buf] of forgedCases) {
    await expectTicketRejected(server, buf, 0, label, openSockets);
    rejected += 1;
  }

  // PII-bearing tickets (all forbidden claim keys, validly signed by k1) -> 4001
  const piiSamples = {
    display_name: "Student Example",
    displayName: "Student Example",
    name: "Example",
    first_name: "Example",
    last_name: "Student",
    email: "student@example.com",
    ip: "192.0.2.1",
    db_id: 42,
    user_id: 99,
    question_level: 5,
    grade_level: 4,
  };
  for (const [k, v] of Object.entries(piiSamples)) {
    const piiTicket = signTicket(makeClaims({ nid: 20, [k]: v }), keys.privateKey, "k1");
    await expectTicketRejected(server, piiTicket, 0, `pii_${k}`, openSockets);
    rejected += 1;
  }

  // Replay protection: exact same ticket and duplicate jti -> 4001
  const sharedJti = `jti-replay-${crypto.randomBytes(6).toString("hex")}`;
  const firstClaims = makeClaims({ nid: 21, uid: "rp1", jti: sharedJti });
  const firstTicket = signTicket(firstClaims, keys.privateKey, "k1");
  const ws1 = await connectWs(server.url, { openSockets });
  ws1.sendBinary(encodeClientFrame(OP_C2S.HELLO, { v: PROTO_VERSION, sub: 1, vis: 0, ticket: firstTicket }));
  await ws1.waitMsg((m) => m.op === OP_S2C.WELCOME, 1500);

  await expectTicketRejected(server, firstTicket, 0, "exact_replay", openSockets);
  rejected += 1;
  const sameJtiTicket = signTicket(makeClaims({ nid: 21, uid: "rp2", jti: sharedJti }), keys.privateKey, "k1");
  await expectTicketRejected(server, sameJtiTicket, 0, "same_jti_replay", openSockets);
  rejected += 1;

  // Post-HELLO TICKET refresh with forged ticket -> 4001
  const badRefresh = signTicket(makeClaims({ nid: 21, uid: "rp1" }), rogueKeys.privateKey, "k1");
  ws1.sendBinary(encodeClientFrame(OP_C2S.TICKET, { vis: 0, ticket: badRefresh }));
  assert.equal(await ws1.waitClose(1500), CLOSE.BAD_TICKET);
  rejected += 1;

  return { rejected };
}

async function testSpeedHackAndEmoteFlood(server, keys, openSockets) {
  const obs = await joinWithTicket(server, keys, { nid: 30, uid: "obsA", cap: 10 }, {}, openSockets);
  const attacker = await joinWithTicket(server, keys, { nid: 30, uid: "spdB", cap: 10 }, {}, openSockets);
  const clean = await joinWithTicket(server, keys, { nid: 30, uid: "clnC", cap: 10 }, {}, openSockets);
  await obs.ws.waitMsg((m) => m.op === OP_S2C.JOIN && m.person.uid === "spdB", 1500);
  await obs.ws.waitMsg((m) => m.op === OP_S2C.JOIN && m.person.uid === "clnC", 1500);

  // Establish attacker position at (0, 0)
  attacker.ws.sendBinary(encodeClientFrame(OP_C2S.MOVE, { x: 0, z: 0, yaw: 0, flags: 0, speed: 0 }));
  await sleep(120);

  // Speed-hack burst (>27 u/s jumps + out-of-bounds) -> 30 frames in <20 ms -> strikes trigger silent quiet
  const obsSnapStart = obs.ws.msgs.length;
  for (let i = 1; i <= 30; i++) {
    const x = i % 3 === 0 ? 20000 : i * 1000;
    const z = i % 3 === 0 ? 20000 : 0;
    attacker.ws.sendBinary(
      encodeClientFrame(OP_C2S.MOVE, { x, z, yaw: 64, flags: MOVE_FLAGS.MOVE, speed: 255 })
    );
  }
  await sleep(200);

  for (const m of obs.ws.msgs.slice(obsSnapStart)) {
    if (m.op !== OP_S2C.SNAP) continue;
    for (const e of m.ents) {
      if (e.slot === attacker.welcome.you) {
        assert.equal(e.x, 0, `Speed-hacked x leaked into SNAP: ${e.x}`);
        assert.equal(e.z, 0, `Speed-hacked z leaked into SNAP: ${e.z}`);
      }
    }
  }

  // After 20+ strikes, attacker should be silently quieted: emote must be dropped.
  const quietCheckStart = obs.ws.msgs.length;
  attacker.ws.sendBinary(encodeClientFrame(OP_C2S.EMOTE, { emote: 1 }));
  await sleep(150);
  const leakedAfterQuiet = obs.ws.msgs
    .slice(quietCheckStart)
    .filter((m) => m.op === OP_S2C.EMOTE && m.slot === attacker.welcome.you);
  assert.equal(leakedAfterQuiet.length, 0, "Strikes should silently quiet attacker emotes");

  // Emote flood on a fresh student: 25 rapid emotes -> at most bucket cap (2) relayed + strike-quieted.
  const flooder = await joinWithTicket(server, keys, { nid: 30, uid: "fldD", cap: 10 }, {}, openSockets);
  await obs.ws.waitMsg((m) => m.op === OP_S2C.JOIN && m.person.uid === "fldD", 1500);
  const emoteStart = obs.ws.msgs.length;
  for (let i = 0; i < 25; i++) {
    flooder.ws.sendBinary(encodeClientFrame(OP_C2S.EMOTE, { emote: (i % 12) + 1 }));
  }
  await sleep(200);
  const relayedBurst = obs.ws.msgs
    .slice(emoteStart)
    .filter((m) => m.op === OP_S2C.EMOTE && m.slot === flooder.welcome.you);
  assert.ok(relayedBurst.length <= 2, `Emote flood should be capped <=2, got ${relayedBurst.length}`);

  // Wait >1.5s for emote bucket refill: still dropped because flood triggered 20+ strikes -> quiet.
  const refillStart = obs.ws.msgs.length;
  await sleep(1650);
  flooder.ws.sendBinary(encodeClientFrame(OP_C2S.EMOTE, { emote: 5 }));
  await sleep(150);
  const afterRefill = obs.ws.msgs
    .slice(refillStart)
    .filter((m) => m.op === OP_S2C.EMOTE && m.slot === flooder.welcome.you);
  assert.equal(afterRefill.length, 0, "Flood-quieted student emote must stay dropped after bucket refill");

  // Room must remain completely healthy for clean peer movement & emote.
  clean.ws.sendBinary(encodeClientFrame(OP_C2S.MOVE, { x: 100, z: 50, yaw: 32, flags: MOVE_FLAGS.MOVE, speed: 50 }));
  clean.ws.sendBinary(encodeClientFrame(OP_C2S.EMOTE, { emote: 3 }));
  await obs.ws.waitMsg((m) => m.op === OP_S2C.EMOTE && m.slot === clean.welcome.you && m.emote === 3, 1500);
  await obs.ws.waitMsg(
    (m) => m.op === OP_S2C.SNAP && m.ents.some((e) => e.slot === clean.welcome.you && e.x === 100 && e.z === 50),
    1500
  );

  obs.ws.close(1000);
  attacker.ws.close(1000);
  clean.ws.close(1000);
  flooder.ws.close(1000);
  await Promise.all([obs.ws.waitClose(1000), attacker.ws.waitClose(1000), clean.ws.waitClose(1000), flooder.ws.waitClose(1000)]);

  return { floodRelayed: relayedBurst.length };
}

async function testVisibilityInvariants(server, keys, openSockets) {
  const s1 = await joinWithTicket(server, keys, { nid: 50, uid: "stu1", cap: 10 }, {}, openSockets);

  // Invisible staff (role=staff, claim vis=1, HELLO vis=1)
  const teacher = await joinWithTicket(
    server,
    keys,
    { nid: 50, uid: "tch1", role: "staff", vis: 1, watch: true, cap: 10 },
    { vis: 1 },
    openSockets
  );
  assert.equal(teacher.welcome.you, EMPTY_SLOT, "Invisible staff must get EMPTY_SLOT");
  assert.ok((teacher.welcome.flags & WELCOME_FLAGS.VIS_GHOST) !== 0, "VIS_GHOST flag required");
  assert.ok(teacher.welcome.people.some((p) => p.uid === "stu1"), "Invisible staff must see student");

  // Teacher attempts mutating ops (must all be ignored) while PING still works
  teacher.ws.sendBinary(encodeClientFrame(OP_C2S.MOVE, { x: 200, z: 200, yaw: 10, flags: 1, speed: 50 }));
  teacher.ws.sendBinary(encodeClientFrame(OP_C2S.EMOTE, { emote: 2 }));
  teacher.ws.sendBinary(encodeClientFrame(OP_C2S.STATE, { state: 1, detail: 1 }));
  teacher.ws.sendBinary(encodeClientFrame(OP_C2S.THROW, { x: 50, z: 50 }));
  teacher.ws.sendBinary(encodeClientFrame(OP_C2S.PING, { tClient: 42 }));
  await teacher.ws.waitMsg((m) => m.op === OP_S2C.PONG && m.tClient === 42, 1500);

  // Second student joins while invisible teacher is present
  const s2 = await joinWithTicket(server, keys, { nid: 50, uid: "stu2", cap: 10 }, {}, openSockets);
  assert.ok(!s2.welcome.people.some((p) => p.uid === "tch1" || p.role === ROLE.STAFF));
  await sleep(250);

  // Room stats confirm 2 visible, 1 invisible observer
  const room50 = server.rooms.get(50);
  assert.ok(room50, "Room 50 must exist");
  assert.equal(room50.stats().visible, 2);
  assert.equal(room50.stats().observers, 1);

  // Teacher disconnects cleanly -> zero LEAVE leak
  teacher.ws.close(1000);
  await teacher.ws.waitClose(1000);
  await sleep(200);
  assert.equal(room50.stats().observers, 0);

  // Assert zero JOIN/LEAVE/SNAP/activity leak to either student
  for (const [name, stu] of [["stu1", s1], ["stu2", s2]]) {
    for (const m of stu.ws.msgs) {
      if (m.op === OP_S2C.JOIN) {
        assert.notEqual(m.person.uid, "tch1", `${name} saw invisible teacher JOIN`);
        assert.notEqual(m.person.role, ROLE.STAFF, `${name} saw staff JOIN`);
      } else if (m.op === OP_S2C.LEAVE) {
        assert.notEqual(m.slot, EMPTY_SLOT, `${name} saw EMPTY_SLOT LEAVE`);
      } else if (m.op === OP_S2C.SNAP) {
        for (const e of m.ents) {
          assert.notEqual(e.slot, EMPTY_SLOT, `${name} saw EMPTY_SLOT in SNAP`);
          assert.ok(e.slot === s1.welcome.you || e.slot === s2.welcome.you, `${name} saw unknown slot ${e.slot}`);
        }
      } else if (m.op === OP_S2C.EMOTE || m.op === OP_S2C.STATE || m.op === OP_S2C.THROW) {
        assert.notEqual(m.slot, EMPTY_SLOT, `${name} saw invisible teacher activity op ${m.op}`);
      }
    }
  }

  // Non-staff student attempting vis=1 (both in ticket and HELLO) is forced to vis=0
  const forcedCheck = server.verifier.verify(
    signTicket(makeClaims({ nid: 50, uid: "chk1", role: "student", vis: 1 }), keys.privateKey, "k1"),
    1
  );
  assert.equal(forcedCheck.ok, true);
  assert.equal(forcedCheck.visForced, true);
  assert.equal(forcedCheck.claims.vis, 0);

  const sneakyStudent = await joinWithTicket(
    server,
    keys,
    { nid: 50, uid: "stu3", role: "student", vis: 1, cap: 10 },
    { vis: 1 },
    openSockets
  );
  assert.notEqual(sneakyStudent.welcome.you, EMPTY_SLOT, "Student vis=1 must be forced visible");
  assert.equal(sneakyStudent.welcome.flags & WELCOME_FLAGS.VIS_GHOST, 0);
  await s1.ws.waitMsg(
    (m) => m.op === OP_S2C.JOIN && m.person.uid === "stu3" && m.person.role === ROLE.STUDENT,
    1500
  );

  // Staff with ticket vis=0 requesting HELLO vis=1 must also be forced visible
  const staffForced = await joinWithTicket(
    server,
    keys,
    { nid: 50, uid: "tch2", role: "staff", vis: 0, cap: 10 },
    { vis: 1 },
    openSockets
  );
  assert.notEqual(staffForced.welcome.you, EMPTY_SLOT, "Staff ticket vis=0 must stay visible");
  assert.equal(staffForced.welcome.flags & WELCOME_FLAGS.VIS_GHOST, 0);
  await s1.ws.waitMsg((m) => m.op === OP_S2C.JOIN && m.person.uid === "tch2", 1500);

  // Swap tch2 visible -> invisible via 0x09 TICKET: emits LEAVE, then stays hidden
  const invTicket = signTicket(
    makeClaims({ nid: 50, uid: "tch2", role: "staff", vis: 1, watch: true }),
    keys.privateKey,
    "k1"
  );
  staffForced.ws.sendBinary(encodeClientFrame(OP_C2S.TICKET, { vis: 1, ticket: invTicket }));
  await s1.ws.waitMsg((m) => m.op === OP_S2C.LEAVE && m.slot === staffForced.welcome.you, 1500);
  await staffForced.ws.waitMsg(
    (m) => m.op === OP_S2C.WELCOME && m.you === EMPTY_SLOT && (m.flags & WELCOME_FLAGS.VIS_GHOST) !== 0,
    1500
  );

  s1.ws.close(1000);
  s2.ws.close(1000);
  sneakyStudent.ws.close(1000);
  staffForced.ws.close(1000);
  await Promise.all([
    s1.ws.waitClose(1000),
    s2.ws.waitClose(1000),
    sneakyStudent.ws.waitClose(1000),
    staffForced.ws.waitClose(1000),
  ]);

  return { obsLeaks: 0, studentVisForced: true };
}

async function main() {
  assertNoTextSchema();
  const rng = createRng(SEED);
  const keys = makeKeyPair();
  const rogueKeys = makeKeyPair();
  const openSockets = new Set();
  let uncaughtErrors = 0;

  const onUncaught = () => {
    uncaughtErrors += 1;
  };
  const onUnhandled = () => {
    uncaughtErrors += 1;
  };
  process.on("uncaughtException", onUncaught);
  process.on("unhandledRejection", onUnhandled);

  const server = createRelayServer({
    host: "127.0.0.1",
    port: 0,
    publicKeys: { k1: keys.pubPem },
    hmacSecret: crypto.randomBytes(24).toString("hex"),
    allowedOrigins: [GOOD_ORIGIN],
    allowNoOrigin: false,
    perIpMax: 2000,
    newConnPerSecPerIp: 5000,
    maxTotal: 2500,
    tickMs: 50,
    helloTimeoutMs: 2000,
    resumeHoldMs: 200,
    quietLogs: true,
  });

  const t0 = Date.now();
  try {
    await server.start();
    const fuzz = await testFuzzFrames(server, keys, rng, openSockets);
    const tickets = await testTicketsAndOrigin(server, keys, rogueKeys, openSockets);
    const throttle = await testSpeedHackAndEmoteFlood(server, keys, openSockets);
    const vis = await testVisibilityInvariants(server, keys, openSockets);

    assert.equal(uncaughtErrors, 0, `Expected 0 uncaught exceptions/rejections, got ${uncaughtErrors}`);
    const elapsedMs = Date.now() - t0;
    console.log(
      JSON.stringify({
        ok: true,
        suite: "security_fuzz",
        seed: `0x${SEED.toString(16)}`,
        elapsedMs,
        fuzzFrames: fuzz.totalFuzzed,
        protoErr4006: fuzz.protoErrCloses,
        oldProto4009: fuzz.oldProtoCloses,
        ticketsAndOriginRejected: tickets.rejected,
        emoteFloodRelayed: throttle.floodRelayed,
        obsLeaks: vis.obsLeaks,
        studentVisForced: vis.studentVisForced,
        uncaughtErrors,
      })
    );
  } finally {
    for (const sock of openSockets) {
      if (!sock.destroyed) sock.destroy();
    }
    openSockets.clear();
    await server.shutdown();
    process.off("uncaughtException", onUncaught);
    process.off("unhandledRejection", onUnhandled);
  }
}

await main();

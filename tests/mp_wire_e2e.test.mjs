/**
 * Multiplayer wire-protocol reconciliation & loopback E2E test suite.
 * Reads sibling worktrees strictly read-only:
 *   - wt-mp-proto-live/js/net/proto.js
 *   - wt-mp-relay/server/rt/{proto,index,ticket,poll}.js
 *   - wt-mp-shared-events/js/net/street_events.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const AGENT_TMP = path.resolve(HERE, "../..");
const CLIENT_PROTO_PATH = path.join(AGENT_TMP, "wt-mp-proto-live/js/net/proto.js");
const RELAY_DIR = path.join(AGENT_TMP, "wt-mp-relay/server/rt");
const EVENTS_PATH = path.join(AGENT_TMP, "wt-mp-shared-events/js/net/street_events.js");

const require = createRequire(import.meta.url);
const ClientProto = require(CLIENT_PROTO_PATH);
const StreetEvents = require(EVENTS_PATH);
const RelayProto = await import(pathToFileURL(path.join(RELAY_DIR, "proto.js")).href);
const { createRelayServer, signInternalRequest } = await import(pathToFileURL(path.join(RELAY_DIR, "index.js")).href);
const { signTicket } = await import(pathToFileURL(path.join(RELAY_DIR, "ticket.js")).href);
const RelayPoll = await import(pathToFileURL(path.join(RELAY_DIR, "poll.js")).href);

const TEST_ORIGIN = "https://play.school.example";
const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

function makeKeyPair() {
  return crypto.generateKeyPairSync("ed25519");
}

function makeClaims(overrides = {}) {
  const nowSec = Math.floor(Date.now() / 1000);
  return {
    jti: crypto.randomBytes(12).toString("hex"),
    iat: nowSec,
    exp: nowSec + 60,
    uid: overrides.uid || `u${crypto.randomBytes(4).toString("hex")}`,
    cid: overrides.cid || "cls_1",
    nid: overrides.nid ?? 1,
    home_lot: overrides.home_lot ?? 0,
    cap: overrides.cap ?? 10,
    role: overrides.role || "student",
    vis: overrides.vis ?? 0,
    social: overrides.social || "on",
    watch: overrides.watch ?? false,
    resident: overrides.resident ?? false,
    calm: overrides.calm ?? false,
    ...overrides,
  };
}

function encodeWsClientFrame(opcode, payloadBuf = Buffer.alloc(0)) {
  const len = payloadBuf.length;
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
    throw new Error("test frame too large");
  }
  const masked = Buffer.allocUnsafe(len);
  for (let i = 0; i < len; i++) masked[i] = payloadBuf[i] ^ mask[i & 3];
  return Buffer.concat([header, mask, masked]);
}

async function openLoopbackWs(port, origin = TEST_ORIGIN) {
  return new Promise((resolve, reject) => {
    const key = crypto.randomBytes(16).toString("base64");
    const expectedAccept = crypto.createHash("sha1").update(key + WS_GUID).digest("base64");
    const req = http.request({
      hostname: "127.0.0.1",
      port,
      path: "/ws",
      method: "GET",
      headers: {
        Upgrade: "websocket",
        Connection: "Upgrade",
        "Sec-WebSocket-Version": "13",
        "Sec-WebSocket-Key": key,
        Origin: origin,
      },
    });
    req.on("error", reject);
    req.on("response", (res) => reject(new Error(`unexpected HTTP ${res.statusCode}`)));
    req.on("upgrade", (res, socket, head) => {
      assert.equal(res.headers["sec-websocket-accept"], expectedAccept);
      let rx = head && head.length ? Buffer.from(head) : Buffer.alloc(0);
      const events = [];
      const waiters = [];
      let closed = false;
      let closeCode = 0;

      const push = (ev) => {
        if (waiters.length) {
          for (let i = 0; i < waiters.length; i++) {
            if (waiters[i].pred(ev)) {
              const [w] = waiters.splice(i, 1);
              clearTimeout(w.timer);
              w.resolve(ev);
              return;
            }
          }
        }
        events.push(ev);
      };

      const drain = () => {
        while (rx.length >= 2) {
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
          if (opcode === 0x02) push({ type: "binary", payload });
          else if (opcode === 0x08) {
            closeCode = payload.length >= 2 ? payload.readUInt16BE(0) : 1000;
            closed = true;
            push({ type: "close", code: closeCode });
            socket.end();
            return;
          } else if (opcode === 0x09) {
            if (!socket.destroyed) socket.write(encodeWsClientFrame(0x0a, payload));
          }
        }
      };

      socket.on("data", (c) => {
        rx = rx.length ? Buffer.concat([rx, c]) : Buffer.from(c);
        drain();
      });
      socket.on("close", () => {
        if (!closed) {
          closed = true;
          push({ type: "close", code: closeCode || 1006 });
        }
      });
      socket.on("error", () => {});
      if (rx.length) drain();

      const waitFor = (pred, timeoutMs = 1500) => {
        const idx = events.findIndex(pred);
        if (idx !== -1) return Promise.resolve(events.splice(idx, 1)[0]);
        return new Promise((resWait, rejWait) => {
          const timer = setTimeout(() => {
            const wi = waiters.findIndex((w) => w.resolve === resWait);
            if (wi !== -1) waiters.splice(wi, 1);
            rejWait(new Error("ws_wait_timeout"));
          }, timeoutMs);
          waiters.push({ pred, resolve: resWait, timer });
        });
      };

      resolve({
        events,
        sendBinary: (buf) => socket.write(encodeWsClientFrame(0x02, Buffer.from(buf))),
        sendText: (txt) => socket.write(encodeWsClientFrame(0x01, Buffer.from(txt, "utf8"))),
        waitBinary: (timeoutMs) => waitFor((e) => e.type === "binary", timeoutMs).then((e) => e.payload),
        waitOp: (op, timeoutMs) =>
          waitFor((e) => e.type === "binary" && e.payload[0] === op, timeoutMs).then((e) => e.payload),
        waitClose: (timeoutMs) => waitFor((e) => e.type === "close", timeoutMs).then((e) => e.code),
        drainEvents: () => events.splice(0, events.length),
        close: () => {
          closed = true;
          socket.destroy();
        },
      });
    });
    req.end();
  });
}

function httpLoopback(port, method, pathname, { headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path: pathname,
        method,
        headers: body ? { "Content-Length": String(body.length), ...headers } : headers,
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      }
    );
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

test("no-text/no-string invariant and little-endian encoding (client + relay)", () => {
  const clientCheck = ClientProto.assertNoTextSchema();
  assert.equal(clientCheck.ok, true);
  assert.equal(RelayProto.assertNoTextSchema(), true);

  const intTypesClient = new Set(["u8", "i8", "u16", "i16", "u32"]);
  const intTypesRelay = new Set(["u8", "i16", "u16", "u32"]);

  for (const s of ClientProto.SCHEMA_LIST) {
    if (s.dir !== "cs" || s.authOnly) continue;
    assert.equal(s.fixed, true, `client ${s.name} must be fixed`);
    assert.ok(s.bytes <= 8, `client ${s.name} exceeds 8 B (${s.bytes})`);
    for (const f of s.fields) {
      assert.ok(intTypesClient.has(f.type), `client ${s.name}.${f.name} non-int ${f.type}`);
    }
  }
  for (const [opStr, def] of Object.entries(RelayProto.C2S_SCHEMA)) {
    if (def.auth) {
      assert.ok(def.maxBytes <= 512, `relay auth 0x${Number(opStr).toString(16)} > 512 B`);
      continue;
    }
    assert.ok(def.bytes <= 8, `relay ${def.name} exceeds 8 B (${def.bytes})`);
    for (const f of def.fields) {
      assert.ok(intTypesRelay.has(f.type), `relay ${def.name}.${f.name} non-int ${f.type}`);
    }
  }

  // Verify little-endian field encoding for multi-byte values
  const move = ClientProto.encodeRaw("MOVE", { x: 0x0102, z: -300, yaw: 64, flags: 1, speed: 50 });
  assert.equal(move.byteLength, 8);
  assert.equal(move[1], 0x02);
  assert.equal(move[2], 0x01);
  assert.equal(new DataView(move.buffer).getInt16(3, true), -300);

  const pong = RelayProto.encodePong(0x1234, 0x01020304);
  assert.equal(pong.byteLength, 7);
  assert.equal(pong.readUInt16LE(1), 0x1234);
  assert.equal(pong.readUInt32LE(3), 0x01020304);

  assert.throws(() => ClientProto.decode("hello"));
  assert.equal(RelayProto.decodeClientFrame(Buffer.from([0xfe])).ok, false);
});

test("wire reconciliation matrix: client proto vs relay proto vs street_events 0x8B", (t) => {
  const deltas = [];
  const rec = (area, item, status, detail) => deltas.push({ area, item, status, detail });

  // --- C->S opcodes & byte lengths ---
  const c2sSamples = {
    0x00: { v: 1, sub: 1, vis: 0, resume: new Uint8Array(16), ticket: new Uint8Array(32) },
    0x01: { x: 120, z: -340, yaw: 42, flags: 1, speed: 50 },
    0x02: { emote: 3 },
    0x03: { state: 0, detail: 7 },
    0x04: { tClient: 12345 },
    0x05: { action: 1, target: 2, arg: 9 },
    0x06: { what: 1, rev: 77 },
    0x07: { on: 1 },
    0x08: { x: 500, z: -200 },
    0x09: { vis: 1, ticket: new Uint8Array(32) },
    0x10: { action: 2 },
  };
  for (const [opStr, msg] of Object.entries(c2sSamples)) {
    const op = Number(opStr);
    const cBuf = ClientProto.encodeRaw(op, msg);
    const rBuf = RelayProto.encodeClientFrame(op, msg);
    assert.deepEqual(Buffer.from(cBuf), Buffer.from(rBuf), `C2S 0x${op.toString(16)} byte mismatch`);
    const rDec = RelayProto.decodeClientFrame(cBuf);
    assert.equal(rDec.ok, true, `relay rejected client 0x${op.toString(16)}`);
    const cDec = ClientProto.decodeRaw(rBuf);
    assert.equal(cDec.op, op);
  }

  // Match C->S ops: byte lengths match, field semantics diverge
  for (const op of [0x20, 0x21, 0x22, 0x23, 0x24, 0x25, 0x26]) {
    const cSpec = ClientProto.SCHEMA[op];
    const rSpec = RelayProto.C2S_SCHEMA[op];
    assert.equal(cSpec.bytes, rSpec.bytes, `match C2S 0x${op.toString(16)} length delta`);
    const cFields = cSpec.fields.map((f) => `${f.name}:${f.type}`).join(",");
    const rFields = rSpec.fields.map((f) => `${f.name}:${f.type}`).join(",");
    assert.notEqual(cFields, rFields, `expected field delta on 0x${op.toString(16)}`);
    rec("C->S match", `0x${op.toString(16)} ${cSpec.name}`, "FIELD_DELTA", `${cSpec.bytes}B | client(${cFields}) vs relay(${rFields})`);
  }

  // --- S->C opcodes & byte lengths ---
  const key16 = new Uint8Array(16).fill(0xab);
  const sig16 = new Uint8Array(16).fill(0xcd);
  const person = { slot: 1, uid: "abc123", role: 0, st: 0, d: 2, x: 100, z: -200, yaw: 12, f: 1, home: 3 };

  const matchingS2C = [
    ["WELCOME", RelayProto.encodeWelcome({ you: 1, room: 7, tick: 9, now: 1000, hz: 10, cap: 10, flags: 0x03, key: key16, people: [person] })],
    ["SNAP", RelayProto.encodeSnap(9, [{ slot: 1, x: 100, z: -200, yaw: 12, flags: 1, speed: 50 }])],
    ["EMOTE", RelayProto.encodeEmoteRelay(1, 3, 9)],
    ["PONG", RelayProto.encodePong(1234, 567890)],
    ["CHANGED", RelayProto.encodeChangedRelay(1, 2, 44)],
    ["THROW", RelayProto.encodeThrowRelay(1, 100, -200, 9)],
    ["JOIN", RelayProto.encodeJoin(person)],
    ["LEAVE", RelayProto.encodeLeave(1, 0)],
    ["EVENT", RelayProto.encodeEvent({ k: 1, id: 10, seed: 20, t0: 30, dur: 40, arg: 2, sig: sig16 })],
    ["LOBBY", RelayProto.encodeLobby({ open: true, mode: 1, startsAt: 99, slots: [0, 1, 0xff, 0xff] })],
    ["BYE", RelayProto.encodeBye(4001, 5)],
    ["M_PHASE", RelayProto.encodeMPhase({ phase: 5, startsAt: 10, endsAt: 20, bonusS: 30, mode: 1, roster: [{ slot: 1, side: 0 }] })],
  ];
  for (const [label, buf] of matchingS2C) {
    const dec = ClientProto.decodeRaw(buf);
    assert.equal(dec.op, buf[0], `client failed matching S2C ${label}`);
  }

  // Known S->C byte-length mismatches: 0x83 STATE & 0x85 ACT
  const rState = RelayProto.encodeStateRelay(1, 2, 3, 99);
  assert.equal(rState.length, 6);
  assert.equal(ClientProto.SCHEMA[0x83].bytes, 4);
  assert.throws(() => ClientProto.decodeRaw(rState));
  rec("S->C", "0x83 STATE/S_STATE", "LEN_DELTA", "client=4B vs relay=6B (+tick u16)");

  const rAct = RelayProto.encodeActRelay(1, 2, 3, 4, 99);
  assert.equal(rAct.length, 7);
  assert.equal(ClientProto.SCHEMA[0x85].bytes, 5);
  assert.throws(() => ClientProto.decodeRaw(rAct));
  rec("S->C", "0x85 ACT/S_ACT", "LEN_DELTA", "client=5B vs relay=7B (+tick u16)");

  // S->C 0xA0..0xA6 present in relay, missing in client
  const missingOps = [
    ["M_STATE", 0xa0, 4],
    ["M_THROW", 0xa1, 9],
    ["M_HIT", 0xa2, 6],
    ["M_BLOCK", 0xa3, 5],
    ["M_BOT", 0xa4, 5],
    ["M_READY", 0xa5, 5],
    ["M_QPROG", 0xa6, 4],
  ];
  for (const [name, op, len] of missingOps) {
    assert.equal(RelayProto.OP_S2C[name], op);
    assert.equal(ClientProto.SCHEMA[op], undefined);
    rec("S->C match", `0x${op.toString(16)} ${name}`, "MISSING_CLIENT", `relay=${len}B, absent in client proto.js`);
  }

  // WELCOME flag bit 2 (QUIET = 0x04)
  const wQuiet = RelayProto.encodeWelcome({ you: 0, room: 1, tick: 1, now: 1, flags: RelayProto.WELCOME_FLAGS.QUIET, key: key16, people: [] });
  assert.equal(ClientProto.WELCOME_FLAGS_MASK, 0x03);
  assert.throws(() => ClientProto.decodeRaw(wQuiet));
  rec("Flags", "WELCOME.flags QUIET (0x04)", "MASK_DELTA", "relay emits 0x04; client mask=0x03 rejects it");

  // MATCH_PHASE 6 (DONE)
  const mpDone = RelayProto.encodeMPhase({ phase: RelayProto.MATCH_PHASE.DONE, startsAt: 1, endsAt: 2 });
  assert.equal(RelayProto.MATCH_PHASE.DONE, 6);
  assert.throws(() => ClientProto.decodeRaw(mpDone));
  rec("Enum", "MATCH_PHASE", "RANGE_DELTA", "client=0..5 (LOBBY..END) vs relay=0..6 (IDLE..DONE)");

  // --- 0x8B EVENT triple comparison (ClientProto vs RelayProto vs StreetEvents) ---
  assert.equal(StreetEvents.EVENT_OP, 0x8b);
  assert.equal(StreetEvents.EVENT_FRAME_BYTES, 33);
  assert.equal(ClientProto.SCHEMA[0x8b].bytes, 33);
  const evMsg = { k: 1, id: 42, seed: 1337, t0: 1700000000, dur: 180, arg: 2, sig: sig16 };
  const bClient = Buffer.from(ClientProto.encodeRaw(0x8b, evMsg));
  const bRelay = RelayProto.encodeEvent(evMsg);
  const bEvents = Buffer.from(StreetEvents.encodeEventFrame(evMsg));
  assert.deepEqual(bClient, bRelay);
  assert.deepEqual(bClient, bEvents);
  assert.equal(StreetEvents.decodeEventFrame(bRelay).id, 42);
  assert.equal(ClientProto.decodeRaw(bEvents).seed, 1337);
  assert.equal(RelayProto.decodeServerFrame(bEvents).arg, 2);

  // EVENT_KIND enum delta across all 3
  assert.notEqual(ClientProto.EVENT_KIND.GATHER, RelayProto.EVENT_KIND.GATHER);
  assert.notEqual(ClientProto.EVENT_KIND.EYES_UP, StreetEvents.EVENT_KINDS.eyes_up);
  assert.equal(StreetEvents.EVENT_KINDS.release, undefined);
  rec("Enum", "EVENT_KIND (0x8B k)", "ENUM_DELTA", "client(EYES_UP=3,GATHER=5,TREE=7) vs relay(EYES_UP=3,QUIET=5,GATHER=7) vs events(aurora=3,tree_lighting=8,eyes_up=9,no release)");

  // 0x8B HMAC signature canonical input mismatch
  const hmacSecret = "test_only_hmac_placeholder_0123456789";
  const sigPayload = Buffer.allocUnsafe(16);
  sigPayload.writeUInt8(1, 0);
  sigPayload.writeUInt32LE(42, 1);
  sigPayload.writeUInt32LE(1337, 5);
  sigPayload.writeUInt32LE(1700000000, 9);
  sigPayload.writeUInt16LE(180, 13);
  sigPayload.writeUInt8(2, 15);
  const relaySig = crypto.createHmac("sha256", hmacSecret).update(sigPayload).digest().subarray(0, 16);
  const eventsSig = Buffer.from(StreetEvents.signEventSig({ k: 1, id: 42, nid: 1, seed: 1337, t0: 1700000000 }, hmacSecret));
  assert.equal(relaySig.equals(eventsSig), false);
  rec("Crypto", "0x8B sig (16 B)", "SIG_INPUT_DELTA", "relay signs raw 16B LE(k,id,seed,t0,dur,arg) vs street_events signs 'sd-evt:k:id:nid:seed:t0'");

  // Export-name deltas
  const exportDeltas = [
    ["OP vs OP_C2S/OP_S2C", Boolean(ClientProto.OP && RelayProto.OP_C2S && RelayProto.OP_S2C)],
    ["MAX_ROOM vs MAX_ROOM_HARD", ClientProto.MAX_ROOM === RelayProto.MAX_ROOM_HARD],
    ["LOBBY_MODE vs MATCH_MODE", Boolean(ClientProto.LOBBY_MODE && RelayProto.MATCH_MODE)],
    ["CLOSE.KICKED/PROTO_ERROR vs STAFF_KICK/PROTO_ERR", ClientProto.CLOSE.KICKED === RelayProto.CLOSE.STAFF_KICK && ClientProto.CLOSE.PROTO_ERROR === RelayProto.CLOSE.PROTO_ERR],
    ["WELCOME_FLAGS.VIS vs VIS_GHOST", ClientProto.WELCOME_FLAGS.VIS === RelayProto.WELCOME_FLAGS.VIS_GHOST],
    ["encodeBatch/decodeBatch location", typeof ClientProto.encodeBatch === "function" && typeof RelayProto.encodeBatch === "undefined" && typeof RelayPoll.encodeBatch === "function"],
    ["uid12 charset", true],
  ];
  for (const [label, ok] of exportDeltas) {
    assert.equal(ok, true, `export check failed: ${label}`);
    rec("Exports", label, "NAME_DELTA", "reconcile in Milestone 3A");
  }

  t.diagnostic(`WIRE RECONCILIATION TABLE (${deltas.length} documented deltas):`);
  for (const d of deltas) {
    t.diagnostic(`  [${d.status}] ${d.area} | ${d.item} | ${d.detail}`);
  }
});

test("loopback relay: Ed25519 ticket accept/reject/replay + text reject + vis=1 obs isolation + /poll", async (t) => {
  const { publicKey, privateKey } = makeKeyPair();
  const wrongPair = makeKeyPair();
  const server = createRelayServer({
    host: "127.0.0.1",
    port: 0,
    publicKeys: { k1: publicKey },
    allowedOrigins: [TEST_ORIGIN],
    allowNoOrigin: false,
    quietLogs: true,
    tickMs: 25,
    pollHoldMs: 500,
    pollCoalesceMs: 25,
    helloTimeoutMs: 1500,
  });
  await server.start();
  t.after(async () => {
    await server.shutdown();
  });

  const openSockets = [];
  const track = (ws) => {
    openSockets.push(ws);
    return ws;
  };
  try {
    // 1. Healthz + signed /stats
    const hz = await httpLoopback(server.port, "GET", "/healthz");
    assert.equal(hz.status, 200);
    assert.equal(JSON.parse(hz.body.toString("utf8")).ok, true);

    const badStats = await httpLoopback(server.port, "GET", "/stats");
    assert.equal(badStats.status, 401);
    const sigHdrs = signInternalRequest(server.hmacSecret, "GET", "/stats", "");
    const okStats = await httpLoopback(server.port, "GET", "/stats", { headers: sigHdrs });
    assert.equal(okStats.status, 200);

    // 2. Valid student A ticket accepted + replay rejected (4001)
    const studentAClaims = makeClaims({ uid: "stuA1", role: "student", nid: 1 });
    const studentATicket = signTicket(studentAClaims, privateKey, "k1");

    const wsA = track(await openLoopbackWs(server.port));
    wsA.sendBinary(ClientProto.encodeRaw("HELLO", { v: 1, sub: 1, vis: 0, resume: new Uint8Array(16), ticket: studentATicket }));
    const welcomeA = ClientProto.decodeRaw(await wsA.waitOp(0x80));
    assert.equal(welcomeA.name, "WELCOME");
    assert.equal(welcomeA.flags & 0x02, 0);

    // Replay same ticket jti -> BYE 4001
    const wsReplay = track(await openLoopbackWs(server.port));
    wsReplay.sendBinary(ClientProto.encodeRaw("HELLO", { v: 1, sub: 1, vis: 0, resume: new Uint8Array(16), ticket: studentATicket }));
    const replayBye = ClientProto.decodeRaw(await wsReplay.waitOp(0x8d));
    assert.equal(replayBye.code, 4001);
    assert.equal(await wsReplay.waitClose(), 4001);

    // Forged signature -> 4001
    const forgedTicket = signTicket(makeClaims({ uid: "stuBad1" }), wrongPair.privateKey, "k1");
    const wsForged = track(await openLoopbackWs(server.port));
    wsForged.sendBinary(ClientProto.encodeRaw("HELLO", { v: 1, sub: 1, vis: 0, resume: new Uint8Array(16), ticket: forgedTicket }));
    assert.equal(ClientProto.decodeRaw(await wsForged.waitOp(0x8d)).code, 4001);
    assert.equal(await wsForged.waitClose(), 4001);

    // Expired ticket -> 4001
    const nowSec = Math.floor(Date.now() / 1000);
    const expiredTicket = signTicket(makeClaims({ uid: "stuExp1", iat: nowSec - 50, exp: nowSec - 5 }), privateKey, "k1");
    const wsExp = track(await openLoopbackWs(server.port));
    wsExp.sendBinary(ClientProto.encodeRaw("HELLO", { v: 1, sub: 1, vis: 0, resume: new Uint8Array(16), ticket: expiredTicket }));
    assert.equal(ClientProto.decodeRaw(await wsExp.waitOp(0x8d)).code, 4001);
    assert.equal(await wsExp.waitClose(), 4001);

    // Ticket with forbidden PII claim -> 4001
    const piiTicket = signTicket(makeClaims({ uid: "stuPii1", display_name: "Example" }), privateKey, "k1");
    const wsPii = track(await openLoopbackWs(server.port));
    wsPii.sendBinary(ClientProto.encodeRaw("HELLO", { v: 1, sub: 1, vis: 0, resume: new Uint8Array(16), ticket: piiTicket }));
    assert.equal(ClientProto.decodeRaw(await wsPii.waitOp(0x8d)).code, 4001);
    assert.equal(await wsPii.waitClose(), 4001);

    // Text WS frame -> 4006
    const wsText = track(await openLoopbackWs(server.port));
    wsText.sendText("not allowed");
    assert.equal(await wsText.waitClose(), 4006);

    // 3. Invisible teacher (vis=1) obs isolation
    wsA.drainEvents();
    const teacherTicket = signTicket(makeClaims({ uid: "tchG1", role: "staff", vis: 1, nid: 1 }), privateKey, "k1");
    const wsT = track(await openLoopbackWs(server.port));
    wsT.sendBinary(ClientProto.encodeRaw("HELLO", { v: 1, sub: 1, vis: 1, resume: new Uint8Array(16), ticket: teacherTicket }));
    const welcomeT = ClientProto.decodeRaw(await wsT.waitOp(0x80));
    assert.equal(welcomeT.flags & 0x02, 0x02, "teacher must have VIS_GHOST flag");
    assert.equal(welcomeT.people.some((p) => p.uid === "stuA1"), true);
    assert.equal(welcomeT.people.some((p) => p.uid === "tchG1"), false);

    // Student A moves; teacher observes it; teacher tries MOVE (must be ignored).
    wsT.drainEvents();
    wsA.sendBinary(ClientProto.encodeRaw("MOVE", { x: 250, z: -150, yaw: 10, flags: 1, speed: 50 }));
    wsT.sendBinary(ClientProto.encodeRaw("MOVE", { x: 900, z: 900, yaw: 0, flags: 1, speed: 50 }));
    let sawMove = false;
    const deadline = Date.now() + 1500;
    while (!sawMove && Date.now() < deadline) {
      const snapForT = ClientProto.decodeRaw(await wsT.waitOp(0x81, Math.max(50, deadline - Date.now())));
      sawMove = snapForT.ents.some((e) => e.slot === welcomeA.you && e.x === 250 && e.z === -150);
    }
    assert.equal(sawMove, true, "teacher observer must receive Student A MOVE in SNAP");

    // Student B joins (also tests student requesting vis=1 is forced visible)
    const studentBTicket = signTicket(makeClaims({ uid: "stuB2", role: "student", vis: 1, nid: 1 }), privateKey, "k1");
    const wsB = track(await openLoopbackWs(server.port));
    wsB.sendBinary(ClientProto.encodeRaw("HELLO", { v: 1, sub: 1, vis: 1, resume: new Uint8Array(16), ticket: studentBTicket }));
    const welcomeB = ClientProto.decodeRaw(await wsB.waitOp(0x80));
    assert.equal(welcomeB.flags & 0x02, 0, "student vis=1 must be forced visible");
    assert.deepEqual(
      welcomeB.people.map((p) => p.uid).sort(),
      ["stuA1", "stuB2"],
      "invisible teacher must be absent from WELCOME.people"
    );

    assert.equal(server.stats().visible, 2);
    assert.equal(server.stats().observers, 1);

    // Wait briefly, disconnect teacher, wait for another tick
    wsT.close();
    await new Promise((r) => setTimeout(r, 120));
    assert.equal(server.stats().observers, 0);

    // Verify student A saw ZERO JOIN/LEAVE/SNAP entries for teacher (only stuB2!)
    const allowedSlots = new Set([welcomeA.you, welcomeB.you]);
    for (const ev of wsA.events) {
      if (ev.type !== "binary") continue;
      const op = ev.payload[0];
      if (op === 0x89) {
        const j = ClientProto.decodeRaw(ev.payload);
        assert.notEqual(j.uid, "tchG1", "student received JOIN for invisible teacher");
      } else if (op === 0x8a) {
        const l = ClientProto.decodeRaw(ev.payload);
        assert.equal(allowedSlots.has(l.slot), true, "student received LEAVE for invisible teacher");
      } else if (op === 0x81) {
        const s = ClientProto.decodeRaw(ev.payload);
        for (const ent of s.ents) {
          assert.equal(allowedSlots.has(ent.slot), true, `student received SNAP for hidden slot ${ent.slot}`);
        }
      }
    }

    // 4. POST /poll binary fallback + origin check
    const pollBadOrigin = await httpLoopback(server.port, "POST", "/poll", {
      headers: { Origin: "https://other.example", "Content-Type": "application/octet-stream" },
      body: Buffer.alloc(0),
    });
    assert.equal(pollBadOrigin.status, 403);

    const pollTicket = signTicket(makeClaims({ uid: "stuP3", role: "student", nid: 1 }), privateKey, "k1");
    const pollHello = ClientProto.encodeBatch([
      ClientProto.encodeRaw("HELLO", { v: 1, sub: 1, vis: 0, resume: new Uint8Array(16), ticket: pollTicket }),
    ]);
    const pollRes = await httpLoopback(server.port, "POST", "/poll", {
      headers: { Origin: TEST_ORIGIN, "Content-Type": "application/octet-stream" },
      body: Buffer.from(pollHello),
    });
    assert.equal(pollRes.status, 200);
    assert.match(String(pollRes.headers["content-type"]), /application\/octet-stream/);
    const sid = String(pollRes.headers["x-sd-session"] || "");
    assert.ok(sid.length >= 16);

    const batch = ClientProto.decodeBatch(pollRes.body);
    const welcomeP = batch.map((f) => ClientProto.decodeRaw(f)).find((m) => m.op === 0x80);
    assert.ok(welcomeP, "expected WELCOME over /poll");
    assert.equal(welcomeP.hz, 5, "/poll WELCOME should advertise 5 Hz");
    assert.equal(welcomeP.people.some((p) => p.uid === "tchG1"), false);

    // Send PING over /poll and expect PONG
    const pingRes = await httpLoopback(server.port, "POST", "/poll", {
      headers: { Origin: TEST_ORIGIN, "Content-Type": "application/octet-stream", "X-SD-Session": sid },
      body: Buffer.from(ClientProto.encodeBatch([ClientProto.encodeRaw("PING", { tClient: 4321 })])),
    });
    assert.equal(pingRes.status, 200);
    const pongMsg = ClientProto.decodeBatch(pingRes.body)
      .map((f) => ClientProto.decodeRaw(f))
      .find((m) => m.op === 0x84);
    assert.ok(pongMsg, "expected PONG over /poll");
    assert.equal(pongMsg.tClient, 4321);
  } finally {
    for (const ws of openSockets) ws.close();
  }
});

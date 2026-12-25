/**
 * Multiplayer canonical wire-protocol reconciliation & loopback E2E test suite.
 * Imports strictly from this unified worktree (zero sibling worktree references):
 *   - js/net/proto.js
 *   - js/net/street_events.js
 *   - js/net/teacher_mod.js
 *   - js/net/session.js
 *   - server/rt/{proto,index,ticket,poll,ws_server}.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "..");
const CLIENT_PROTO_PATH = path.join(REPO_ROOT, "js/net/proto.js");
const EVENTS_PATH = path.join(REPO_ROOT, "js/net/street_events.js");
const TEACHER_MOD_PATH = path.join(REPO_ROOT, "js/net/teacher_mod.js");
const SESSION_PATH = path.join(REPO_ROOT, "js/net/session.js");
const RELAY_DIR = path.join(REPO_ROOT, "server/rt");
const TICKET_SIGNER_PHP = path.join(REPO_ROOT, "server/src/Rt/TicketSigner.php");

const require = createRequire(import.meta.url);
const ClientProto = require(CLIENT_PROTO_PATH);
const StreetEvents = require(EVENTS_PATH);
const Session = require(SESSION_PATH);
const RelayProto = await import(pathToFileURL(path.join(RELAY_DIR, "proto.js")).href);
const { createRelayServer, signInternalRequest } = await import(pathToFileURL(path.join(RELAY_DIR, "index.js")).href);
const { makeEventSignature, signTicket } = await import(pathToFileURL(path.join(RELAY_DIR, "ticket.js")).href);
const RelayPoll = await import(pathToFileURL(path.join(RELAY_DIR, "poll.js")).href);
const { resolveClientIp } = await import(pathToFileURL(path.join(RELAY_DIR, "ws_server.js")).href);

// Load classic IIFE teacher_mod.js into a sandboxed window.SD global for verification.
import fs from "node:fs";
import vm from "node:vm";
const teacherModWin = { SD: {} };
vm.runInNewContext(fs.readFileSync(TEACHER_MOD_PATH, "utf8"), {
  window: teacherModWin,
  Uint8Array,
  DataView,
  ArrayBuffer,
  Set,
  Map,
  Date,
  Object,
  Number,
  String,
  Boolean,
  Math,
  Error,
  TypeError,
  RangeError,
  JSON,
});
const TeacherMod = teacherModWin.SD.TeacherMod;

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
  const intTypesRelay = new Set(["u8", "i8", "i16", "u16", "u32"]);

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

test("canonical wire unification: 0 wire deltas across client, relay, street_events, teacher_mod, session, and PHP", (t) => {
  const deltas = [];

  // --- C->S opcodes & byte lengths (0x00..0x26, zero field deltas) ---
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
    0x20: { x: -17, flags: 5 },
    0x21: { id: 9, t: 1234, fromX: -12, toX: 15, toY: 42, toZFlags: 0xdf },
    0x22: { throwId: 9, thrower: 2, what: 0, cell: 12 },
    0x23: { col: 3, row: 1, hp: 2 },
    0x24: { buddy: 1, x: 44, flags: 3 },
    0x25: { phase: 6, a: 1, b: 1 },
    0x26: { answered: 4, of: 5 },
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
    if (op >= 0x20 && op <= 0x26) {
      const cSpec = ClientProto.SCHEMA[op];
      const rSpec = RelayProto.C2S_SCHEMA[op];
      const cFields = cSpec.fields.map((f) => `${f.name}:${f.type}`).join(",");
      const rFields = rSpec.fields.map((f) => `${f.name}:${f.type}`).join(",");
      assert.equal(cFields, rFields, `match C2S 0x${op.toString(16)} field layout mismatch`);
    }
  }

  // --- S->C opcodes & byte lengths (0x80..0x8E and 0xA0..0xA6) ---
  const key16 = new Uint8Array(16).fill(0xab);
  const sig16 = new Uint8Array(16).fill(0xcd);
  const person = { slot: 1, uid: "abc123", role: 0, st: 0, d: 2, x: 100, z: -200, yaw: 12, f: 1, home: 3 };

  const allS2C = [
    ["WELCOME", RelayProto.encodeWelcome({ you: 1, room: 7, tick: 9, now: 1000, hz: 10, cap: 10, flags: 0x07, key: key16, people: [person] })],
    ["SNAP", RelayProto.encodeSnap(9, [{ slot: 1, x: 100, z: -200, yaw: 12, flags: 1, speed: 50 }])],
    ["EMOTE", RelayProto.encodeEmoteRelay(1, 3, 9)],
    ["STATE", RelayProto.encodeStateRelay(1, 2, 3, 99)],
    ["PONG", RelayProto.encodePong(1234, 567890)],
    ["ACT", RelayProto.encodeActRelay(1, 2, 3, 4, 99)],
    ["CHANGED", RelayProto.encodeChangedRelay(1, 2, 44)],
    ["THROW", RelayProto.encodeThrowRelay(1, 100, -200, 9)],
    ["JOIN", RelayProto.encodeJoin(person)],
    ["LEAVE", RelayProto.encodeLeave(1, 0)],
    ["EVENT", RelayProto.encodeEvent({ k: 3, id: 10, seed: 20, t0: 30, dur: 40, arg: 2, sig: sig16 })],
    ["LOBBY", RelayProto.encodeLobby({ open: true, mode: 1, startsAt: 99, slots: [0, 1, 0xff, 0xff] })],
    ["BYE", RelayProto.encodeBye(4001, 5)],
    ["M_PHASE", RelayProto.encodeMPhase({ phase: RelayProto.MATCH_PHASE.DONE, startsAt: 10, endsAt: 20, bonusS: 30, mode: 1, roster: [{ slot: 1, side: 0 }] })],
    ["S_M_STATE", RelayProto.encodeMatchRelay({ op: 0x20, x: -17, flags: 5 }, 2)],
    ["S_M_THROW", RelayProto.encodeMatchRelay({ op: 0x21, id: 9, t: 1234, fromX: -12, toX: 15, toY: 42, toZFlags: 0xdf }, 2)],
    ["S_M_HIT", RelayProto.encodeMatchRelay({ op: 0x22, throwId: 9, thrower: 1, what: 0, cell: 12 }, 2)],
    ["S_M_BLOCK", RelayProto.encodeMatchRelay({ op: 0x23, col: 3, row: 1, hp: 2 }, 2)],
    ["S_M_BOT", RelayProto.encodeMatchRelay({ op: 0x24, buddy: 1, x: 44, flags: 3 }, 2)],
    ["S_M_READY", RelayProto.encodeMatchRelay({ op: 0x25, phase: 6, a: 1, b: 1 }, 2)],
    ["S_M_QPROG", RelayProto.encodeMatchRelay({ op: 0x26, answered: 4, of: 5 }, 2)],
  ];
  for (const [label, buf] of allS2C) {
    const cDec = ClientProto.decodeRaw(buf);
    const rDec = RelayProto.decodeServerFrame(buf);
    assert.equal(cDec.op, buf[0], `client failed S2C ${label}`);
    assert.equal(rDec.op, buf[0], `relay failed S2C ${label}`);
    if (buf[0] >= 0xa0 && buf[0] <= 0xa6) {
      assert.deepEqual(Buffer.from(ClientProto.encodeRaw(buf[0], cDec)), Buffer.from(buf), `client S2C ${label} round-trip mismatch`);
    }
  }
  assert.equal(ClientProto.SCHEMA[0x83].bytes, 6);
  assert.equal(ClientProto.SCHEMA[0x85].bytes, 7);

  // WELCOME_FLAGS includes QUIET (0x04) and mask is 0x07 on both sides
  assert.equal(ClientProto.WELCOME_FLAGS.QUIET, 1 << 2);
  assert.equal(ClientProto.WELCOME_FLAGS.QUIET, RelayProto.WELCOME_FLAGS.QUIET);
  assert.equal(ClientProto.WELCOME_FLAGS.VIS, RelayProto.WELCOME_FLAGS.VIS);
  assert.equal(ClientProto.WELCOME_FLAGS.VIS_GHOST, RelayProto.WELCOME_FLAGS.VIS_GHOST);
  assert.equal(ClientProto.WELCOME_FLAGS_MASK, 0x07);
  assert.equal(RelayProto.WELCOME_FLAGS_MASK, 0x07);

  // MATCH_PHASE aligned 0..6 across ClientProto, RelayProto, and Session
  assert.equal(ClientProto.MATCH_PHASE.DONE, 6);
  assert.equal(RelayProto.MATCH_PHASE.DONE, 6);
  assert.equal(Session.MATCH_PHASE.DONE, 6);
  assert.equal(ClientProto.MATCH_PHASE.LOBBY, RelayProto.MATCH_PHASE.IDLE);
  assert.equal(ClientProto.MATCH_PHASE.BREAK, RelayProto.MATCH_PHASE.QBREAK);
  assert.equal(ClientProto.MATCH_PHASE.END, RelayProto.MATCH_PHASE.TOGETHER);
  assert.equal(Session.MATCH_PHASE.BREAK, RelayProto.MATCH_PHASE.QBREAK);

  // Session handles S->C 0xA0..0xA6 match relay opcodes
  for (const op of [0xa0, 0xa1, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6]) {
    assert.equal(Session.OP[Object.keys(Session.OP).find((k) => Session.OP[k] === op)], op);
  }
  const sHitBuf = RelayProto.encodeMatchRelay({ op: 0x22, throwId: 7, thrower: 1, what: 0, cell: 3 }, 4);
  const sHitDec = Session.codec.decode(sHitBuf);
  assert.equal(sHitDec.op, 0xa2);
  assert.equal(sHitDec.slot, 4);
  assert.equal(sHitDec.throwId, 7);
  assert.equal(sHitDec.thrower, 1);

  // Canonical EVENT_KIND table (1..14) shared identically across all 4 JS modules
  const canonicalKinds = {
    SANTA: 1,
    SQUALL: 2,
    EYES_UP: 3,
    RELEASE: 4,
    GATHER: 5,
    GO_HOME: 6,
    TREE: 7,
    QUIET: 8,
    UNQUIET: 9,
    AURORA: 10,
    LANTERN_WALK: 11,
    GROUP_SNOWMAN: 12,
    GAME_ARROW: 13,
    GOAL_FIREWORKS: 14,
  };
  for (const [name, code] of Object.entries(canonicalKinds)) {
    assert.equal(ClientProto.EVENT_KIND[name], code, `ClientProto.EVENT_KIND.${name}`);
    assert.equal(RelayProto.EVENT_KIND[name], code, `RelayProto.EVENT_KIND.${name}`);
    assert.equal(StreetEvents.EVENT_KIND[name], code, `StreetEvents.EVENT_KIND.${name}`);
    assert.equal(TeacherMod.EVENT_KIND[name], code, `TeacherMod.EVENT_KIND.${name}`);
  }
  assert.equal(TeacherMod.EVENT_KIND.SEND_HOME, 6);
  assert.equal(TeacherMod.EVENT_KIND.KICK, 15);
  assert.equal(ClientProto.EVENT_KIND.KICK, 15);
  assert.equal(RelayProto.EVENT_KIND.KICK, 15);
  assert.equal(StreetEvents.EVENT_KINDS.release, 4);
  assert.equal(StreetEvents.EVENT_KINDS.quiet, 8);
  assert.equal(StreetEvents.EVENT_KINDS.unquiet, 9);
  assert.equal(StreetEvents.EVENT_KINDS.eyes_up, 3);
  assert.equal(StreetEvents.EVENT_KINDS.gather, 5);
  assert.equal(StreetEvents.EVENT_KINDS.go_home, 6);
  assert.equal(StreetEvents.EVENT_KINDS.tree_lighting, 7);

  // 0x8B EVENT byte equality across ClientProto, RelayProto, StreetEvents, TeacherMod
  const evMsg = { nid: 7, k: 3, id: 42, seed: 1337, t0: 1700000000, dur: 180, arg: 2, sig: sig16 };
  const bClient = Buffer.from(ClientProto.encodeRaw(0x8b, evMsg));
  const bRelay = RelayProto.encodeEvent(evMsg);
  const bEvents = Buffer.from(StreetEvents.encodeEventFrame(evMsg));
  const bTeacher = Buffer.from(TeacherMod.encodeEventFrame(evMsg));
  assert.deepEqual(bClient, bRelay);
  assert.deepEqual(bClient, bEvents);
  assert.deepEqual(bClient, bTeacher);

  // Canonical 0x8B HMAC-SHA256 27-byte payload matches across ClientProto, RelayProto, StreetEvents, TeacherMod, and PHP
  const hmacSecret = "test_only_hmac_placeholder_0123456789";
  const pClient = Buffer.from(ClientProto.buildEventSigPayload(evMsg));
  const pRelay = RelayProto.buildEventSigPayload(evMsg);
  const pEvents = Buffer.from(StreetEvents.buildEventSigPayload(evMsg));
  const pTeacher = Buffer.from(TeacherMod.buildEventSigPayload(evMsg));
  assert.equal(pClient.length, 27);
  assert.deepEqual(pClient, pRelay);
  assert.deepEqual(pClient, pEvents);
  assert.deepEqual(pClient, pTeacher);

  const relaySig = makeEventSignature(hmacSecret, evMsg);
  const eventsSig = Buffer.from(StreetEvents.signEventSig(evMsg, hmacSecret));
  const phpSigHex = execFileSync(
    "php",
    [
      "-r",
      `require ${JSON.stringify(TICKET_SIGNER_PHP)}; echo bin2hex(SnowDay\\Rt\\TicketSigner::signEventSig(${JSON.stringify(hmacSecret)}, 7, 3, 42, 1337, 1700000000, 180, 2));`,
    ],
    { encoding: "utf8" }
  ).trim();
  assert.deepEqual(relaySig, eventsSig);
  assert.equal(relaySig.toString("hex"), phpSigHex);

  // uid12 charset restricted to [A-Za-z0-9_-] on both client and relay
  assert.deepEqual(Buffer.from(ClientProto.encodeUid12("ab_12-CD")), RelayProto.encodeUid12("ab_12-CD"));
  for (const badUid of ["", "bad space", "bang!1", "toolonguid123", "a/b"]) {
    assert.throws(() => ClientProto.encodeUid12(badUid), `client accepted bad uid ${badUid}`);
    assert.throws(() => RelayProto.encodeUid12(badUid), `relay accepted bad uid ${badUid}`);
  }
  const embeddedNul = Buffer.from([97, 0, 98, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.throws(() => RelayProto.decodeUid12(embeddedNul), "relay must reject embedded NUL in uid12");

  // encodeBatch/decodeBatch & export aliases present identically
  assert.equal(ClientProto.MAX_ROOM, RelayProto.MAX_ROOM);
  assert.equal(ClientProto.MAX_ROOM_HARD, RelayProto.MAX_ROOM_HARD);
  assert.equal(ClientProto.CLOSE.KICKED, RelayProto.CLOSE.KICKED);
  assert.equal(ClientProto.CLOSE.STAFF_KICK, RelayProto.CLOSE.STAFF_KICK);
  assert.equal(ClientProto.CLOSE.PROTO_ERROR, RelayProto.CLOSE.PROTO_ERROR);
  assert.equal(ClientProto.CLOSE.PROTO_ERR, RelayProto.CLOSE.PROTO_ERR);
  assert.equal(ClientProto.LOBBY_MODE.COOP, RelayProto.LOBBY_MODE.COOP);
  assert.equal(ClientProto.MATCH_MODE.TOSS, RelayProto.MATCH_MODE.TOSS);
  assert.equal(ClientProto.MOVE_FLAGS_MASK, RelayProto.MOVE_FLAGS_MASK);
  assert.equal(ClientProto.OP.S_M_HIT, RelayProto.OP.S_M_HIT);
  assert.equal(ClientProto.OP_S2C.M_HIT, RelayProto.OP_S2C.M_HIT);

  const sampleFrames = [bClient, bRelay];
  const cb = Buffer.from(ClientProto.encodeBatch(sampleFrames));
  const rb = RelayProto.encodeBatch(sampleFrames);
  assert.deepEqual(cb, rb);
  assert.deepEqual(ClientProto.decodeBatch(cb).map((f) => Buffer.from(f)), RelayProto.decodeBatch(rb));
  assert.equal(RelayPoll.decodeBatch(rb).ok, true);

  assert.equal(deltas.length, 0);
  t.diagnostic("WIRE RECONCILIATION COMPLETE: 0 wire deltas across ClientProto, RelayProto, StreetEvents, TeacherMod, Session, and PHP TicketSigner.");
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

    // 5. Verify 4006 (PROTO_ERR) close code is preserved and NOT held as a reconnect slot
    const protoErrClaims = makeClaims({ uid: "stuErr1", role: "student", nid: 9 });
    const protoErrTicket = signTicket(protoErrClaims, privateKey, "k1");
    const wsProtoErr = track(await openLoopbackWs(server.port));
    wsProtoErr.sendBinary(ClientProto.encodeRaw("HELLO", { v: 1, sub: 1, vis: 0, resume: new Uint8Array(16), ticket: protoErrTicket }));
    const wErr = ClientProto.decodeRaw(await wsProtoErr.waitOp(0x80));
    assert.equal(wErr.name, "WELCOME");
    wsProtoErr.sendText("trigger_4006");
    assert.equal(await wsProtoErr.waitClose(), 4006);
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(server.rooms.has(9), false, "PROTO_ERR 4006 socket must NOT be held as a reconnect slot");
  } finally {
    for (const ws of openSockets) ws.close();
  }
});

test("ws_server polish: X-Forwarded-For loopback-only trust and non-hanging shutdown", async () => {
  // Loopback trusts rightmost X-Forwarded-For entry (proxy-appended); non-loopback ignores spoofed X-Forwarded-For.
  assert.equal(resolveClientIp({ socket: { remoteAddress: "127.0.0.1" }, headers: { "x-forwarded-for": "203.0.113.10, 10.0.0.1" } }), "10.0.0.1");
  assert.equal(resolveClientIp({ socket: { remoteAddress: "::1" }, headers: { "x-forwarded-for": "198.51.100.7" } }), "198.51.100.7");
  assert.equal(resolveClientIp({ socket: { remoteAddress: "::ffff:127.0.0.1" }, headers: { "x-forwarded-for": "192.0.2.5" } }), "192.0.2.5");
  assert.equal(resolveClientIp({ socket: { remoteAddress: "203.0.113.99" }, headers: { "x-forwarded-for": "198.51.100.1" } }), "203.0.113.99");

  // Shutdown completes promptly even with an active keep-alive HTTP socket + open WS connection.
  const { publicKey } = makeKeyPair();
  const server = createRelayServer({
    host: "127.0.0.1",
    port: 0,
    publicKeys: { k1: publicKey },
    allowedOrigins: [TEST_ORIGIN],
    allowNoOrigin: false,
    quietLogs: true,
    helloTimeoutMs: 5000,
  });
  await server.start();
  const ws = await openLoopbackWs(server.port);
  const agent = new http.Agent({ keepAlive: true });
  await new Promise((resolve, reject) => {
    const req = http.request({ hostname: "127.0.0.1", port: server.port, path: "/healthz", agent }, (res) => {
      res.resume();
      res.on("end", resolve);
    });
    req.on("error", reject);
    req.end();
  });

  const t0 = Date.now();
  await server.shutdown();
  const elapsedMs = Date.now() - t0;
  agent.destroy();
  ws.close();
  assert.ok(elapsedMs < 1500, `shutdown took too long: ${elapsedMs}ms`);
});

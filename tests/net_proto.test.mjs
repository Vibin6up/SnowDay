/* Unit tests for js/net/proto.js: every opcode round-trip, no-text schema invariant,
   max byte sizes, bounds/enum guards, malformed lengths, and browser/Node dual export. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const P = require("../js/net/proto.js");

const key16 = new Uint8Array(Array.from({ length: 16 }, (_, i) => i + 1));
const sig16 = new Uint8Array(Array.from({ length: 16 }, (_, i) => 0xa0 + i));
const ticketBytes = new Uint8Array(Array.from({ length: 96 }, (_, i) => (i * 7 + 3) & 0xff));

test("dual export: attaches window.SD.NetProto in classic browser script context", () => {
  const code = fs.readFileSync(new URL("../js/net/proto.js", import.meta.url), "utf8");
  const win = { SD: {} };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(code, ctx, { filename: "js/net/proto.js" });
  assert.ok(win.SD.NetProto);
  assert.equal(win.SD.NetProto.PROTO_VERSION, P.PROTO_VERSION);
  assert.equal(win.SD.NetProto.selfCheckSchema().ok, true);
});

test("schema self-check enforces zero text/chat fields and <=8B gameplay C->S", () => {
  const check = P.selfCheckSchema();
  assert.equal(check.ok, true, check.errors.join("; "));
  assert.ok(check.count >= 30);

  for (const s of P.SCHEMA_LIST) {
    if (s.dir === "cs" && !s.authOnly) {
      assert.equal(s.fixed, true, `${s.name} must be fixed`);
      assert.ok(s.bytes <= 8, `${s.name} must be <= 8 B`);
      for (const fld of s.fields) {
        assert.ok(["u8", "i8", "u16", "i16", "u32"].includes(fld.type), `${s.name}.${fld.name} must be int`);
      }
    }
    assert.ok(!/string|text|utf|json|char|chat/i.test(JSON.stringify(s.fields)), `${s.name} leaks text type`);
  }
  assert.doesNotThrow(() => P.assertNoTextSchema());
});

test("round-trip every C->S opcode (0x00..0x26) with exact lengths", () => {
  const hello = P.encode("HELLO", { v: 1, sub: 1, vis: 1, resume: key16, ticket: ticketBytes });
  assert.equal(hello.byteLength, 22 + ticketBytes.byteLength);
  const dHello = P.decode(hello);
  assert.equal(dHello.op, 0x00);
  assert.equal(dHello.v, 1);
  assert.equal(dHello.sub, 1);
  assert.equal(dHello.vis, 1);
  assert.deepEqual(dHello.resume, key16);
  assert.deepEqual(dHello.ticket, ticketBytes);

  const ticket = P.encode("TICKET", { vis: 0, ticket: ticketBytes });
  assert.equal(ticket.byteLength, 4 + ticketBytes.byteLength);
  const dTicket = P.decode(ticket);
  assert.equal(dTicket.op, 0x09);
  assert.equal(dTicket.vis, 0);
  assert.deepEqual(dTicket.ticket, ticketBytes);

  const move = P.encode("MOVE", {
    x: -112.0, z: 78.0, yaw: Math.PI * 1.25,
    flags: P.MOVE_FLAGS.MOVE | P.MOVE_FLAGS.RIDE, speed: 21.5
  });
  assert.equal(move.byteLength, 8);
  const dMove = P.decode(move);
  assert.equal(dMove.op, 0x01);
  assert.equal(dMove.x, -112);
  assert.equal(dMove.z, 78);
  assert.ok(Math.abs(dMove.yaw - Math.PI * 1.25) < 0.03);
  assert.equal(dMove.flags, P.MOVE_FLAGS.MOVE | P.MOVE_FLAGS.RIDE);
  assert.equal(dMove.speed, 21.5);

  const moveRaw = P.encodeRaw("MOVE", { x: 1234, z: -5678, yaw: 64, flags: P.MOVE_FLAGS.AIR | P.MOVE_FLAGS.HOP, speed: 50 });
  assert.deepEqual(P.decodeRaw(moveRaw), { op: 0x01, name: "MOVE", dir: "cs", x: 1234, z: -5678, yaw: 64, flags: 6, speed: 50 });

  const cases = [
    ["EMOTE", 2, { emote: 12 }, { emote: 12 }],
    ["STATE", 3, { state: P.STATE.MATCH, detail: 9 }, { state: 6, detail: 9 }],
    ["PING", 3, { tClient: 54321 }, { tClient: 54321 }],
    ["ACT", 4, { action: P.ACT.RAISE_HAND, target: 7, arg: 3 }, { action: 9, target: 7, arg: 3 }],
    ["CHANGED", 4, { what: P.CHANGED.PORCH, rev: 1024 }, { what: 2, rev: 1024 }],
    ["SUB", 2, { on: 1 }, { on: 1 }],
    ["THROW", 5, { x: -48.25, z: 36.75 }, { x: -48.25, z: 36.75 }],
    ["LOBBY", 2, { action: P.LOBBY_ACT.COOP }, { action: 5 }],
    ["M_STATE", 3, { x: -17, flags: 0x5b }, { x: -17, flags: 0x5b }],
    ["M_THROW", 8, { id: 9, t: 32000, fromX: -12, toX: 15, toY: 42, toZ: -33, mega: 1 }, { id: 9, t: 32000, fromX: -12, toX: 15, toY: 42, toZ: -33, mega: 1 }],
    ["M_HIT", 5, { throwId: 9, thrower: 2, what: P.MATCH_HIT_WHAT.BUDDY, cell: 0x24 }, { throwId: 9, thrower: 2, what: 3, cell: 0x24 }],
    ["M_BLOCK", 4, { col: 3, row: 1, hp: 2 }, { col: 3, row: 1, hp: 2 }],
    ["M_BOT", 4, { buddy: 1, x: 44, flags: 3 }, { buddy: 1, x: 44, flags: 3 }],
    ["M_READY", 4, { phase: P.MATCH_PHASE.BREAK, a: 7, b: 10 }, { phase: 3, a: 7, b: 10 }],
    ["M_QPROG", 3, { answered: 4, of: 10 }, { answered: 4, of: 10 }]
  ];

  for (const [name, len, input, expected] of cases) {
    const buf = P.encode(name, input);
    assert.equal(buf.byteLength, len, `${name} byteLength`);
    const dec = P.decode(buf);
    for (const [k, v] of Object.entries(expected)) {
      assert.equal(dec[k], v, `${name}.${k}`);
    }
  }
});

test("round-trip every S->C opcode (0x80..0x8E) with exact lengths", () => {
  const people = [
    { slot: 1, uid: "kid_alpha01", role: P.ROLE.STUDENT, st: P.STATE.TOWN, d: 0, x: 10.5, z: -20.25, yaw: 0, f: P.MOVE_FLAGS.MOVE, home: 3 },
    { slot: 2, uid: "staff01", role: P.ROLE.STAFF, st: P.STATE.LODGE, d: 2, x: -24.6, z: 0.4, yaw: Math.PI, f: 0, home: P.HOME_NONE }
  ];
  const welcome = P.encode("WELCOME", {
    v: 1, you: 0, room: 123456, tick: 40000, now: 987654321,
    hz: 10, cap: 10, flags: P.WELCOME_FLAGS.FROZEN | P.WELCOME_FLAGS.VIS, key: key16, people
  });
  assert.equal(welcome.byteLength, 33 + 23 * people.length);
  const dW = P.decode(welcome);
  assert.equal(dW.op, 0x80);
  assert.equal(dW.room, 123456);
  assert.equal(dW.tick, 40000);
  assert.equal(dW.now, 987654321);
  assert.equal(dW.flags, 3);
  assert.deepEqual(dW.key, key16);
  assert.equal(dW.people.length, 2);
  assert.equal(dW.people[0].uid, "kid_alpha01");
  assert.equal(dW.people[0].x, 10.5);
  assert.equal(dW.people[1].home, P.HOME_NONE);

  const snap = P.encode("SNAP", {
    tick: 555,
    ents: [
      { slot: 1, x: 5.5, z: -12.25, yaw: 0.5, flags: P.MOVE_FLAGS.MOVE, speed: 5.0 },
      { slot: 2, x: 40.0, z: 22.0, yaw: Math.PI / 2, flags: P.MOVE_FLAGS.RIDE, speed: 21.5 }
    ]
  });
  assert.equal(snap.byteLength, 4 + 8 * 2);
  const dS = P.decode(snap);
  assert.equal(dS.tick, 555);
  assert.equal(dS.ents.length, 2);
  assert.equal(dS.ents[1].speed, 21.5);

  const sEmote = P.encode("S_EMOTE", { slot: 3, emote: 5, tick: 77 });
  assert.equal(sEmote.byteLength, 5);
  assert.deepEqual(P.decode(sEmote), { op: 0x82, name: "S_EMOTE", dir: "sc", slot: 3, emote: 5, tick: 77 });

  const sState = P.encode("S_STATE", { slot: 4, state: 2, detail: 11, tick: 321 });
  assert.equal(sState.byteLength, 6);
  assert.deepEqual(P.decode(sState), { op: 0x83, name: "S_STATE", dir: "sc", slot: 4, state: 2, detail: 11, tick: 321 });

  const pong = P.encode("PONG", { tClient: 1234, serverMs: 222222 });
  assert.equal(pong.byteLength, 7);
  assert.deepEqual(P.decode(pong), { op: 0x84, name: "PONG", dir: "sc", tClient: 1234, serverMs: 222222 });

  const sAct = P.encode("S_ACT", { from: 1, action: 2, target: 3, arg: 4, tick: 654 });
  assert.equal(sAct.byteLength, 7);
  assert.deepEqual(P.decode(sAct), { op: 0x85, name: "S_ACT", dir: "sc", from: 1, action: 2, target: 3, arg: 4, tick: 654 });

  const sChg = P.encode("S_CHANGED", { slot: 2, what: 5, rev: 900 });
  assert.equal(sChg.byteLength, 5);
  assert.deepEqual(P.decode(sChg), { op: 0x86, name: "S_CHANGED", dir: "sc", slot: 2, what: 5, rev: 900 });

  const sThrow = P.encode("S_THROW", { slot: 6, x: 1.5, z: -2.5, tick: 88 });
  assert.equal(sThrow.byteLength, 8);
  assert.deepEqual(P.decode(sThrow), { op: 0x88, name: "S_THROW", dir: "sc", slot: 6, x: 1.5, z: -2.5, tick: 88 });

  const join = P.encode("JOIN", people[0]);
  assert.equal(join.byteLength, 24);
  assert.equal(P.decode(join).uid, "kid_alpha01");

  const leave = P.encode("LEAVE", { slot: 2, why: P.LEAVE_WHY.TIMEOUT });
  assert.equal(leave.byteLength, 3);
  assert.deepEqual(P.decode(leave), { op: 0x8a, name: "LEAVE", dir: "sc", slot: 2, why: 1 });

  const ev = P.encode("EVENT", { k: P.EVENT_KIND.SANTA, id: 101, seed: 202, t0: 303, dur: 45, arg: 2, sig: sig16 });
  assert.equal(ev.byteLength, 33);
  const dEv = P.decode(ev);
  assert.equal(dEv.k, P.EVENT_KIND.SANTA);
  assert.equal(dEv.id, 101);
  assert.deepEqual(dEv.sig, sig16);

  const lobby = P.encode("S_LOBBY", { open: 1, mode: P.LOBBY_MODE.COOP, startsAt: 55555, slots: [1, 2, 0xff, 0xff] });
  assert.equal(lobby.byteLength, 11);
  assert.deepEqual(P.decode(lobby).slots, [1, 2, 0xff, 0xff]);

  const bye = P.encode("FULL", { code: P.CLOSE.ROOM_FULL, retryIn: 12 });
  assert.equal(bye.byteLength, 5);
  assert.deepEqual(P.decode(bye), { op: 0x8d, name: "BYE", dir: "sc", code: 4002, retryIn: 12 });

  const phase = P.encode("M_PHASE", {
    phase: P.MATCH_PHASE.BONUS, startsAt: 1000, endsAt: 61000, bonusS: 75, mode: 0,
    roster: [{ slot: 1, side: 1 }, { slot: 2, side: 2 }, { slot: 3, side: 1 }, { slot: 4, side: 2 }, { slot: 63, side: 0 }, { slot: 63, side: 0 }]
  });
  assert.equal(phase.byteLength, 19);
  const dPh = P.decode(phase);
  assert.equal(dPh.bonusS, 75);
  assert.deepEqual(dPh.roster[1], { slot: 2, side: 2 });
  assert.deepEqual(dPh.roster[4], { slot: 63, side: 0 });

  // S->C match relay frames (0xA0..0xA6) and QUIET / DONE
  const wQuiet = P.encode("WELCOME", {
    v: 1, you: 0, room: 1, tick: 1, now: 1, hz: 10, cap: 10,
    flags: P.WELCOME_FLAGS.QUIET, key: key16, people: []
  });
  assert.equal(P.decode(wQuiet).flags, P.WELCOME_FLAGS.QUIET);

  const phDone = P.encode("M_PHASE", {
    phase: P.MATCH_PHASE.DONE, startsAt: 1, endsAt: 2, bonusS: 0, mode: 0,
    roster: [63, 63, 63, 63, 63, 63]
  });
  assert.equal(P.decode(phDone).phase, 6);

  const matchS2C = [
    ["S_M_STATE", 4, { slot: 2, x: -17, flags: 0x05 }, { op: 0xa0, slot: 2, x: -17, flags: 0x05 }],
    ["S_M_THROW", 9, { slot: 2, id: 9, t: 32000, fromX: -12, toX: 15, toY: 42, toZ: -33, mega: 1 }, { op: 0xa1, slot: 2, id: 9, t: 32000, fromX: -12, toX: 15, toY: 42, toZ: -33, mega: 1 }],
    ["S_M_HIT", 6, { slot: 2, throwId: 9, thrower: 1, what: 3, cell: 0x24 }, { op: 0xa2, slot: 2, throwId: 9, thrower: 1, what: 3, cell: 0x24 }],
    ["S_M_BLOCK", 5, { slot: 2, col: 3, row: 1, hp: 2 }, { op: 0xa3, slot: 2, col: 3, row: 1, hp: 2 }],
    ["S_M_BOT", 5, { slot: 2, buddy: 1, x: 44, flags: 3 }, { op: 0xa4, slot: 2, buddy: 1, x: 44, flags: 3 }],
    ["S_M_READY", 5, { slot: 2, phase: P.MATCH_PHASE.DONE, a: 1, b: 1 }, { op: 0xa5, slot: 2, phase: 6, a: 1, b: 1 }],
    ["S_M_QPROG", 4, { slot: 2, answered: 4, of: 10 }, { op: 0xa6, slot: 2, answered: 4, of: 10 }]
  ];
  for (const [name, len, input, exp] of matchS2C) {
    const buf = P.encode(name, input);
    assert.equal(buf.byteLength, len, `${name} byteLength`);
    const dec = P.decode(buf);
    for (const [k, v] of Object.entries(exp)) assert.equal(dec[k], v, `${name}.${k}`);
  }
});

test("rejects text frames, unknown opcodes (incl 0x87), bad lengths, and out-of-range enums", () => {
  assert.throws(() => P.decode("hello"), P.ProtoError);
  assert.throws(() => P.decode(new Uint8Array(0)), P.ProtoError);
  assert.throws(() => P.decode(new Uint8Array([0x87, 0, 0, 0])), P.ProtoError);
  assert.throws(() => P.decode(new Uint8Array([0x7f])), P.ProtoError);
  assert.throws(() => P.decode(new Uint8Array([0x01, 0, 0])), P.ProtoError); // short MOVE
  assert.throws(() => P.decode(new Uint8Array([0x02, 0, 0])), P.ProtoError); // trailing byte EMOTE

  // Out-of-bounds values on encode
  assert.throws(() => P.encode("MOVE", { x: 112.1, z: 0, yaw: 0, flags: 0, speed: 0 }), P.ProtoError);
  assert.throws(() => P.encode("MOVE", { x: 0, z: -78.1, yaw: 0, flags: 0, speed: 0 }), P.ProtoError);
  assert.throws(() => P.encode("MOVE", { x: 0, z: 0, yaw: 0, flags: 0x20, speed: 0 }), P.ProtoError);
  assert.throws(() => P.encode("MOVE", { x: 0, z: 0, yaw: 0, flags: 0, speed: 21.6 }), P.ProtoError);
  assert.throws(() => P.encode("EMOTE", { emote: 13 }), P.ProtoError);
  assert.throws(() => P.encode("STATE", { state: 8, detail: 0 }), P.ProtoError);
  assert.throws(() => P.encode("ACT", { action: 0, target: 0, arg: 0 }), P.ProtoError);
  assert.throws(() => P.encode("ACT", { action: 10, target: 0, arg: 0 }), P.ProtoError);
  assert.throws(() => P.encode("CHANGED", { what: 6, rev: 0 }), P.ProtoError);
  assert.throws(() => P.encode("SUB", { on: 2 }), P.ProtoError);
  assert.throws(() => P.encode("LOBBY", { action: 6 }), P.ProtoError);
  assert.throws(() => P.encode("M_HIT", { throwId: 0, thrower: 0, what: 4, cell: 0 }), P.ProtoError);
  assert.throws(() => P.encode("M_READY", { phase: 7, a: 0, b: 0 }), P.ProtoError);
  assert.throws(() => P.encode("HELLO", { v: 1, sub: 1, vis: 0, resume: key16, ticket: "not-binary" }), P.ProtoError);
  assert.throws(() => P.encode("HELLO", { v: 1, sub: 1, vis: 0, resume: key16, ticket: new Uint8Array(491) }), P.ProtoError);
  assert.throws(() => P.encode("TICKET", { vis: 0, ticket: new Uint8Array(509) }), P.ProtoError);
  assert.throws(() => P.encode("JOIN", { slot: 1, uid: "bad space!", role: 0, st: 0, d: 0, x: 0, z: 0, yaw: 0, f: 0, home: 1 }), P.ProtoError);
  assert.throws(() => P.encode("JOIN", { slot: 1, uid: "toolonguid123", role: 0, st: 0, d: 0, x: 0, z: 0, yaw: 0, f: 0, home: 1 }), P.ProtoError);
  assert.throws(() => P.encode("JOIN", { slot: 1, uid: "ok_id", role: 0, st: 0, d: 0, x: 0, z: 0, yaw: 0, f: 0, home: 40 }), P.ProtoError);

  // Crafted raw binary out-of-range fields rejected on decode
  const badMove = P.encode("MOVE", { x: 0, z: 0, yaw: 0, flags: 0, speed: 1 });
  badMove[7] = 216; // 21.6 u/s
  assert.equal(P.safeDecode(badMove).ok, false);
  const badMoveX = P.encode("MOVE", { x: 0, z: 0, yaw: 0, flags: 0, speed: 1 });
  new DataView(badMoveX.buffer).setInt16(1, 11300, true);
  assert.equal(P.safeDecode(badMoveX).code, P.CLOSE.PROTO_ERROR);

  // Embedded NUL in uid12 rejected
  const badJoin = P.encode("JOIN", { slot: 1, uid: "abc", role: 0, st: 0, d: 0, x: 0, z: 0, yaw: 0, f: 0, home: 1 });
  badJoin[6] = 65; // 'A' after trailing NUL
  assert.equal(P.safeDecode(badJoin).ok, false);
});

test("long-poll binary batch encode/decode round-trips and rejects corruption", () => {
  const f1 = P.encode("MOVE", { x: 1, z: 2, yaw: 0, flags: 1, speed: 5 });
  const f2 = P.encode("EMOTE", { emote: 4 });
  const batch = P.encodeBatch([f1, f2]);
  const out = P.decodeBatch(batch);
  assert.equal(out.length, 2);
  assert.deepEqual(P.decode(out[0]), P.decode(f1));
  assert.deepEqual(P.decode(out[1]), P.decode(f2));
  assert.throws(() => P.decodeBatch("not-binary"), P.ProtoError);
  assert.throws(() => P.decodeBatch(batch.subarray(0, batch.length - 1)), P.ProtoError);
});

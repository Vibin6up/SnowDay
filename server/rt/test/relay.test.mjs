import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  CLOSE,
  EMPTY_SLOT,
  EVENT_KIND,
  LEAVE_WHY,
  LOBBY_ACT,
  MATCH_MODE,
  MATCH_PHASE,
  MOVE_FLAGS,
  OP_C2S,
  OP_S2C,
  PROTO_VERSION,
  WELCOME_FLAGS,
  assertNoTextSchema,
  decodeClientFrame,
  decodeServerFrame,
  encodeClientFrame,
  encodeEvent,
} from "../proto.js";
import { makeEventSignature, signTicket } from "../ticket.js";
import { createRoom } from "../room.js";
import { averageTimedShares, calculateBonusSeconds, createMatchController } from "../match.js";
import { decodeBatch, encodeBatch } from "../poll.js";
import { createDailyHasher, createInternalReplayCache, createRelayServer, signInternalRequest, verifyInternalRequest } from "../index.js";
import { resolveClientIp } from "../ws_server.js";
import { connectWsClient, runSwarm } from "../tools/swarm.js";

function makeKeyPair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  const pubPem = publicKey.export({ type: "spki", format: "pem" }).toString();
  return { publicKey, privateKey, pubPem };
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

function attachCollector(ws) {
  const msgs = [];
  const waiters = [];
  let closedCode = null;
  const closeWaiters = [];

  ws.onMessage((buf) => {
    const decoded = decodeServerFrame(buf);
    msgs.push(decoded);
    for (let i = waiters.length - 1; i >= 0; i--) {
      if (waiters[i].pred(decoded)) {
        const w = waiters.splice(i, 1)[0];
        clearTimeout(w.timer);
        w.resolve(decoded);
      }
    }
  });
  ws.onClose((code) => {
    closedCode = code;
    while (closeWaiters.length) {
      const w = closeWaiters.shift();
      clearTimeout(w.timer);
      w.resolve(code);
    }
  });

  return {
    msgs,
    getClosedCode: () => closedCode,
    waitMsg(pred, timeoutMs = 2000) {
      const hit = msgs.find(pred);
      if (hit) return Promise.resolve(hit);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Timed out waiting for message")), timeoutMs);
        waiters.push({ pred, resolve, timer });
      });
    },
    waitClose(timeoutMs = 2000) {
      if (closedCode !== null) return Promise.resolve(closedCode);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Timed out waiting for close")), timeoutMs);
        closeWaiters.push({ resolve, timer });
      });
    },
  };
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function signedFetch(server, method, path, bodyObj = null) {
  const bodyStr = bodyObj ? JSON.stringify(bodyObj) : "";
  const sigHeaders = signInternalRequest(server.hmacSecret, method, path, bodyStr);
  const res = await fetch(`${server.httpUrl}${path}`, {
    method,
    headers: {
      ...sigHeaders,
      ...(bodyStr ? { "Content-Type": "application/json" } : {}),
    },
    body: bodyStr || undefined,
  });
  return { status: res.status, json: await res.json() };
}

describe("Snow Day RT relay", () => {
  let keys;
  let otherKeys;
  let server;
  let testHmac;

  beforeEach(async () => {
    keys = makeKeyPair();
    otherKeys = makeKeyPair();
    testHmac = crypto.randomBytes(24).toString("hex");
    server = createRelayServer({
      host: "127.0.0.1",
      port: 0,
      publicKeys: { k1: keys.pubPem },
      hmacSecret: testHmac,
      allowNoOrigin: true,
      allowedOrigins: ["https://play.snowday.example"],
      newConnPerSecPerIp: 200,
      tickMs: 50,
      resumeHoldMs: 250,
      pollHoldMs: 400,
      pollCoalesceMs: 30,
      quietLogs: true,
    });
    await server.start();
  });

  afterEach(async () => {
    if (server) await server.shutdown();
  });

  it("enforces strictly binary zero-text C2S schema and round-trips key frames", () => {
    assert.equal(assertNoTextSchema(), true);
    const mv = encodeClientFrame(OP_C2S.MOVE, { x: -1200, z: 3400, yaw: 128, flags: MOVE_FLAGS.MOVE | MOVE_FLAGS.RIDE, speed: 215 });
    assert.equal(mv.length, 8);
    const dec = decodeClientFrame(mv);
    assert.equal(dec.ok, true);
    assert.equal(dec.frame.x, -1200);
    assert.equal(dec.frame.z, 3400);
    assert.equal(dec.frame.speed, 215);
    assert.equal(decodeClientFrame(Buffer.from([OP_C2S.EMOTE, 13])).ok, false);
    assert.equal(decodeClientFrame(Buffer.from([0x7f, 0x00])).ok, false);
    assert.equal(decodeClientFrame(Buffer.alloc(65, OP_C2S.MOVE)).ok, false);
    const ev = encodeEvent({ k: EVENT_KIND.SANTA, id: 7, seed: 99, t0: 1000, dur: 60, arg: 2, sig: makeEventSignature(testHmac, Buffer.from("x")) });
    assert.equal(decodeServerFrame(ev).k, EVENT_KIND.SANTA);
  });

  it("rejects forged, expired, PII-bearing, wrong-kid, and replayed Ed25519 tickets with 4001", async () => {
    const cases = [
      // forged signature (signed with wrong key)
      signTicket(makeClaims(), otherKeys.privateKey, "k1"),
      // unknown kid
      signTicket(makeClaims(), keys.privateKey, "k9"),
      // expired ticket
      signTicket(makeClaims({ iat: Math.floor(Date.now() / 1000) - 120, exp: Math.floor(Date.now() / 1000) - 70 }), keys.privateKey, "k1"),
      // TTL > 60 s
      signTicket(makeClaims({ iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 120 }), keys.privateKey, "k1"),
      // PII forbidden
      signTicket(makeClaims({ display_name: "FakeName" }), keys.privateKey, "k1"),
    ];
    for (const badTicket of cases) {
      const ws = await connectWsClient(server.url);
      const c = attachCollector(ws);
      ws.sendBinary(encodeClientFrame(OP_C2S.HELLO, { v: PROTO_VERSION, sub: 1, vis: 0, ticket: badTicket }));
      const bye = await c.waitMsg((m) => m.op === OP_S2C.BYE);
      assert.equal(bye.code, CLOSE.BAD_TICKET);
      assert.equal(await c.waitClose(), CLOSE.BAD_TICKET);
    }

    // Replayed single-use jti
    const goodTicket = signTicket(makeClaims({ jti: "replay-check-123456" }), keys.privateKey, "k1");
    const ws1 = await connectWsClient(server.url);
    const c1 = attachCollector(ws1);
    ws1.sendBinary(encodeClientFrame(OP_C2S.HELLO, { v: PROTO_VERSION, sub: 1, vis: 0, ticket: goodTicket }));
    const w1 = await c1.waitMsg((m) => m.op === OP_S2C.WELCOME);
    assert.equal(w1.op, OP_S2C.WELCOME);

    const ws2 = await connectWsClient(server.url);
    const c2 = attachCollector(ws2);
    ws2.sendBinary(encodeClientFrame(OP_C2S.HELLO, { v: PROTO_VERSION, sub: 1, vis: 0, ticket: goodTicket }));
    const bye2 = await c2.waitMsg((m) => m.op === OP_S2C.BYE);
    assert.equal(bye2.code, CLOSE.BAD_TICKET);
    assert.equal(await c2.waitClose(), CLOSE.BAD_TICKET);
    ws1.close(1000);
  });

  it("closes with 4009 on old protocol version and 4006 on text frames, bad ops, or bad lengths", async () => {
    // Old protocol version
    const wsOld = await connectWsClient(server.url);
    const cOld = attachCollector(wsOld);
    const tOld = signTicket(makeClaims(), keys.privateKey, "k1");
    wsOld.sendBinary(encodeClientFrame(OP_C2S.HELLO, { v: 0, sub: 1, vis: 0, ticket: tOld }));
    assert.equal(await cOld.waitClose(), CLOSE.OLD_PROTO);

    // Text frame rejected -> 4006
    const wsTxt = await connectWsClient(server.url);
    const cTxt = attachCollector(wsTxt);
    wsTxt.sendText("hello world");
    assert.equal(await cTxt.waitClose(), CLOSE.PROTO_ERR);

    // Bad opcode -> 4006
    const wsBadOp = await connectWsClient(server.url);
    const cBadOp = attachCollector(wsBadOp);
    wsBadOp.sendBinary(Buffer.from([0x7e, 0x01]));
    assert.equal(await cBadOp.waitClose(), CLOSE.PROTO_ERR);

    // Wrong length gameplay frame after auth -> 4006
    const wsLen = await connectWsClient(server.url);
    const cLen = attachCollector(wsLen);
    wsLen.sendBinary(encodeClientFrame(OP_C2S.HELLO, { v: PROTO_VERSION, sub: 1, vis: 0, ticket: signTicket(makeClaims(), keys.privateKey, "k1") }));
    await cLen.waitMsg((m) => m.op === OP_S2C.WELCOME);
    wsLen.sendBinary(Buffer.from([OP_C2S.MOVE, 0, 0])); // truncated MOVE
    assert.equal(await cLen.waitClose(), CLOSE.PROTO_ERR);
  });

  it("keeps invisible staff out of JOIN/roster/cap, relays full SNAP, triggers Eyes Up <2 s, and forces student vis=0", async () => {
    // Room cap = 1 student
    const s1 = await connectWsClient(server.url);
    const c1 = attachCollector(s1);
    s1.sendBinary(encodeClientFrame(OP_C2S.HELLO, { v: PROTO_VERSION, sub: 1, vis: 0, ticket: signTicket(makeClaims({ uid: "kid1", cap: 1 }), keys.privateKey, "k1") }));
    await c1.waitMsg((m) => m.op === OP_S2C.WELCOME);

    // Invisible staff joins full room -> succeeds, ZERO JOIN to kid1, excluded from cap
    const staff = await connectWsClient(server.url);
    const cs = attachCollector(staff);
    staff.sendBinary(encodeClientFrame(OP_C2S.HELLO, {
      v: PROTO_VERSION,
      sub: 1,
      vis: 1,
      ticket: signTicket(makeClaims({ uid: "teach1", role: "staff", vis: 1, cap: 1, watch: true }), keys.privateKey, "k1"),
    }));
    const wsStaff = await cs.waitMsg((m) => m.op === OP_S2C.WELCOME);
    assert.equal(wsStaff.you, EMPTY_SLOT);
    assert.equal((wsStaff.flags & WELCOME_FLAGS.VIS_GHOST) !== 0, true);
    assert.equal(wsStaff.people.length, 1);

    // kid1 moves -> invisible staff receives SNAP
    s1.sendBinary(encodeClientFrame(OP_C2S.MOVE, { x: 200, z: 300, yaw: 40, flags: MOVE_FLAGS.MOVE, speed: 50 }));
    const snap = await cs.waitMsg((m) => m.op === OP_S2C.SNAP && m.ents.some((e) => e.x === 200 && e.z === 300));
    assert.equal(snap.ents.length, 1);

    // Confirm kid1 NEVER got a JOIN for staff
    assert.equal(c1.msgs.some((m) => m.op === OP_S2C.JOIN), false);

    // Trigger Eyes Up via HMAC /internal/mod and verify < 2 s arrival
    const t0 = Date.now();
    const modRes = await signedFetch(server, "POST", "/internal/mod", { cid: "cls1", nid: 1, target: "all", act: "eyes_up", ttl: 30 });
    assert.equal(modRes.status, 200);
    const evt = await c1.waitMsg((m) => m.op === OP_S2C.EVENT && m.k === EVENT_KIND.EYES_UP);
    assert.ok(Date.now() - t0 < 2000);
    assert.equal(evt.dur, 30);

    // Student attempting vis=1 in a room with space is forced to visible (vis=0) and emits JOIN
    const s2 = await connectWsClient(server.url);
    const c2 = attachCollector(s2);
    s2.sendBinary(encodeClientFrame(OP_C2S.HELLO, {
      v: PROTO_VERSION,
      sub: 1,
      vis: 1,
      ticket: signTicket(makeClaims({ uid: "kid2", role: "student", vis: 1, resident: true }), keys.privateKey, "k1"),
    }));
    const w2 = await c2.waitMsg((m) => m.op === OP_S2C.WELCOME);
    assert.notEqual(w2.you, EMPTY_SLOT);
    assert.equal(w2.flags & WELCOME_FLAGS.VIS_GHOST, 0);
    const joinSeen = await c1.waitMsg((m) => m.op === OP_S2C.JOIN && m.person.uid === "kid2");
    assert.equal(joinSeen.person.uid, "kid2");

    // Invisible staff disconnects -> ZERO LEAVE sent to kid1
    staff.close(1000);
    await sleep(80);
    assert.equal(c1.msgs.some((m) => m.op === OP_S2C.LEAVE), false);

    // Non-resident student rejected with 4002 when cap=1 is full
    const s3 = await connectWsClient(server.url);
    const c3 = attachCollector(s3);
    s3.sendBinary(encodeClientFrame(OP_C2S.HELLO, { v: PROTO_VERSION, sub: 1, vis: 0, ticket: signTicket(makeClaims({ uid: "kid3", cap: 1 }), keys.privateKey, "k1") }));
    const bye3 = await c3.waitMsg((m) => m.op === OP_S2C.BYE);
    assert.equal(bye3.code, CLOSE.ROOM_FULL);

    s1.close(1000);
    s2.close(1000);
  });

  it("drops speed hacks, out-of-bounds moves, enforces hop cooldown, and triggers silent quiet on rate abuse", () => {
    let fakeNow = 100_000;
    const room = createRoom({ nid: 5, cid: "cls1", cap: 10, hmacSecret: testHmac, nowFn: () => fakeNow });
    const sentA = [];
    const sentB = [];
    const ja = room.join({ claims: makeClaims({ uid: "a" }), transport: { send: (b) => sentA.push(decodeServerFrame(b)), close: () => {} } });
    room.join({ claims: makeClaims({ uid: "b" }), transport: { send: (b) => sentB.push(decodeServerFrame(b)), close: () => {} } });

    // Initial legal position
    room.handleFrame(ja.session, { op: OP_C2S.MOVE, x: 0, z: 0, yaw: 0, flags: MOVE_FLAGS.MOVE, speed: 50 }, fakeNow);
    // Speed hack: jump 10 u in 100 ms (= 100 u/s > 27 u/s) -> dropped
    fakeNow += 100;
    room.handleFrame(ja.session, { op: OP_C2S.MOVE, x: 1000, z: 0, yaw: 0, flags: MOVE_FLAGS.MOVE, speed: 200 }, fakeNow);
    assert.equal(ja.session.x, 0);

    // Out-of-bounds move -> dropped
    fakeNow += 5000;
    room.handleFrame(ja.session, { op: OP_C2S.MOVE, x: 12000, z: 0, yaw: 0, flags: MOVE_FLAGS.MOVE, speed: 50 }, fakeNow);
    assert.equal(ja.session.x, 0);

    // Hop exception allows teleport once per 3 s
    room.handleFrame(ja.session, { op: OP_C2S.MOVE, x: 4000, z: 0, yaw: 0, flags: MOVE_FLAGS.HOP, speed: 0 }, fakeNow);
    assert.equal(ja.session.x, 4000);
    // Immediate second hop within 3 s -> dropped
    fakeNow += 500;
    room.handleFrame(ja.session, { op: OP_C2S.MOVE, x: 8000, z: 0, yaw: 0, flags: MOVE_FLAGS.HOP, speed: 0 }, fakeNow);
    assert.equal(ja.session.x, 4000);

    // Accumulate 20+ strikes via invalid rate/speed abuse -> triggers 5 min silent quiet
    for (let i = 0; i < 22; i++) {
      fakeNow += 50;
      room.handleFrame(ja.session, { op: OP_C2S.MOVE, x: 15000, z: 0, yaw: 0, flags: 0, speed: 0 }, fakeNow);
    }
    assert.ok(ja.session.quietUntil >= fakeNow + 4 * 60 * 1000);

    // Silent quiet: sender receives NO error/BYE, peer receives NO relayed emote
    const beforeA = sentA.length;
    const beforeB = sentB.length;
    room.handleFrame(ja.session, { op: OP_C2S.EMOTE, emote: 2 }, fakeNow + 100);
    assert.equal(sentA.length, beforeA);
    assert.equal(sentB.slice(beforeB).some((m) => m.op === OP_S2C.EMOTE), false);
    room.destroy();
  });

  it("holds resume slot for 30 s with zero LEAVE/JOIN churn and emits LEAVE timeout after expiry", async () => {
    const s1 = await connectWsClient(server.url);
    const c1 = attachCollector(s1);
    s1.sendBinary(encodeClientFrame(OP_C2S.HELLO, { v: PROTO_VERSION, sub: 1, vis: 0, ticket: signTicket(makeClaims({ uid: "watch1" }), keys.privateKey, "k1") }));
    await c1.waitMsg((m) => m.op === OP_S2C.WELCOME);

    const s2 = await connectWsClient(server.url);
    const c2 = attachCollector(s2);
    s2.sendBinary(encodeClientFrame(OP_C2S.HELLO, { v: PROTO_VERSION, sub: 1, vis: 0, ticket: signTicket(makeClaims({ uid: "res1" }), keys.privateKey, "k1") }));
    const w2 = await c2.waitMsg((m) => m.op === OP_S2C.WELCOME);
    await c1.waitMsg((m) => m.op === OP_S2C.JOIN && m.person.uid === "res1");
    c1.msgs.length = 0;

    // Disconnect and reconnect quickly with matching 16 B resume key
    s2.close(1000);
    await c2.waitClose();
    const s2b = await connectWsClient(server.url);
    const c2b = attachCollector(s2b);
    s2b.sendBinary(encodeClientFrame(OP_C2S.HELLO, {
      v: PROTO_VERSION,
      sub: 1,
      vis: 0,
      resume: w2.key,
      ticket: signTicket(makeClaims({ uid: "res1" }), keys.privateKey, "k1"),
    }));
    const w2b = await c2b.waitMsg((m) => m.op === OP_S2C.WELCOME);
    assert.equal(w2b.you, w2.you);
    assert.equal(c1.msgs.some((m) => m.op === OP_S2C.LEAVE || m.op === OP_S2C.JOIN), false);

    // Drop again and wait past hold expiry (250 ms in test config) -> LEAVE timeout
    s2b.close(1000);
    const leave = await c1.waitMsg((m) => m.op === OP_S2C.LEAVE && m.slot === w2.you, 1500);
    assert.equal(leave.why, LEAVE_WHY.TIMEOUT);
    s1.close(1000);
  });

  it("supports HTTPS POST /poll fallback transport with coalesced 5 Hz SNAP", async () => {
    const ticket = signTicket(makeClaims({ uid: "poll1" }), keys.privateKey, "k1");
    const hello = encodeClientFrame(OP_C2S.HELLO, { v: PROTO_VERSION, sub: 1, vis: 0, ticket });
    const res1 = await fetch(`${server.httpUrl}/poll`, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: encodeBatch([hello]),
    });
    assert.equal(res1.status, 200);
    const sid = res1.headers.get("x-sd-session");
    assert.ok(sid && sid.length === 32);
    const batch1 = decodeBatch(Buffer.from(await res1.arrayBuffer()));
    assert.equal(batch1.ok, true);
    const welcome = batch1.frames.map(decodeServerFrame).find((m) => m.op === OP_S2C.WELCOME);
    assert.ok(welcome);
    assert.equal(welcome.hz, 5);

    const mv = encodeClientFrame(OP_C2S.MOVE, { x: 150, z: -250, yaw: 12, flags: MOVE_FLAGS.MOVE, speed: 50 });
    let snap = null;
    const deadline = Date.now() + 1500;
    let first = true;
    while (Date.now() < deadline) {
      const res2 = await fetch(`${server.httpUrl}/poll`, {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream", "X-SD-Session": sid },
        body: encodeBatch(first ? [mv] : []),
      });
      first = false;
      assert.equal(res2.status, 200);
      const batch2 = decodeBatch(Buffer.from(await res2.arrayBuffer()));
      assert.equal(batch2.ok, true);
      const snaps = batch2.frames.map(decodeServerFrame).filter((m) => m.op === OP_S2C.SNAP);
      assert.ok(snaps.length <= 1, "expected /poll SNAP frames to coalesce to at most 1 per batch");
      const candidate = snaps[0];
      if (candidate && candidate.ents.length > 0 && candidate.ents[0].x === 150 && candidate.ents[0].z === -250) {
        snap = candidate;
        break;
      }
      if (candidate && candidate.ents.length > 0) {
        // Under parallel-suite CPU jitter a pre-MOVE keyframe (0, 0) may flush before the next 5 Hz tick.
        assert.equal(candidate.ents[0].x, 0);
        assert.equal(candidate.ents[0].z, 0);
      }
    }
    assert.ok(snap, "expected coalesced 5 Hz /poll SNAP carrying MOVE(150, -250)");
    assert.equal(snap.ents[0].x, 150);
    assert.equal(snap.ents[0].z, -250);
  });

  it("runs Snowball Arena lobby modes, neutral Calm auto-steer, phase clock, bonus calc, and defender-owns-hit shield", () => {
    // Bonus calculation: max(20, round(avg_share * 120)) rounded to nearest 5 s
    assert.equal(calculateBonusSeconds(0), 20);
    assert.equal(calculateBonusSeconds(0.1), 20);
    assert.equal(calculateBonusSeconds(0.31), 35);
    assert.equal(calculateBonusSeconds(0.32), 40);
    assert.equal(calculateBonusSeconds(0.5), 60);
    assert.equal(calculateBonusSeconds(1.0), 120);
    assert.equal(
      averageTimedShares([
        { share: 1.0, untimed: false },
        { share: 0.0, untimed: true }, // omitted
        { share: 0.5, untimed: false },
      ]),
      0.75
    );

    const events = [];
    let nowMs = 1_000_000;
    const match = createMatchController({
      roomBroadcast: (buf) => events.push(decodeServerFrame(buf)),
      rng: () => 0.2,
      nowFn: () => nowMs,
      durations: { buildMs: 20_000, round1Ms: 60_000, qbreakPerPlayerMs: 30_000, togetherMs: 10_000, lobbyCountdownMs: 0 },
    });

    const p1 = { slot: 0, invisible: false, isPoll: false, claims: makeClaims({ uid: "p1", calm: false }) };
    const p2 = { slot: 1, invisible: false, isPoll: false, claims: makeClaims({ uid: "p2", calm: true }) };

    // First joins Toss; second is Calm Mode -> neutrally steers lobby to Co-op
    match.handleLobbyAction(p1, LOBBY_ACT.JOIN, nowMs);
    assert.equal(match.getState().mode, MATCH_MODE.TOSS);
    match.handleLobbyAction(p2, LOBBY_ACT.JOIN, nowMs);
    assert.equal(match.getState().mode, MATCH_MODE.COOP);
    match.handleLobbyAction(p1, LOBBY_ACT.READY, nowMs);
    match.handleLobbyAction(p2, LOBBY_ACT.READY, nowMs);
    assert.equal(match.getState().phase, MATCH_PHASE.BUILD);
    assert.equal(match.getState().roster.every((r) => r.side === 2), true);

    // Advance through ROUND1 and test defender-owns-hit 3 hits / 6 s -> 4 s shield
    nowMs += 20_000;
    match.advance(nowMs);
    assert.equal(match.getState().phase, MATCH_PHASE.ROUND1);
    events.length = 0;
    assert.equal(match.handleMatchFrame(p1, { op: OP_C2S.M_HIT, throwId: 1, thrower: p2.slot, what: 0, cell: 0 }, nowMs), true);
    assert.equal(match.handleMatchFrame(p1, { op: OP_C2S.M_HIT, throwId: 2, thrower: p2.slot, what: 0, cell: 0 }, nowMs + 1000), true);
    assert.equal(match.handleMatchFrame(p1, { op: OP_C2S.M_HIT, throwId: 3, thrower: p2.slot, what: 0, cell: 0 }, nowMs + 2000), true);
    const hits = events.filter((e) => e.op === OP_S2C.M_HIT);
    assert.equal(hits.length, 3);
    assert.equal(hits[2].thrower, p2.slot);
    assert.equal(hits[2].what, 0);
    // 4th hit while shielded (4 s after 3rd hit) is dropped
    assert.equal(match.handleMatchFrame(p1, { op: OP_C2S.M_HIT, throwId: 4, thrower: p2.slot, what: 0, cell: 0 }, nowMs + 3000), false);

    // Advance through QBREAK -> BONUS -> TOGETHER -> IDLE
    nowMs += 60_000;
    match.advance(nowMs);
    assert.equal(match.getState().phase, MATCH_PHASE.QBREAK);
    match.recordQuestionShare("p1", 0.5, false);
    match.recordQuestionShare("p2", 0.0, true); // untimed omitted
    match.handleMatchFrame(p1, { op: OP_C2S.M_QPROG, answered: 3, of: 3 }, nowMs);
    match.handleMatchFrame(p2, { op: OP_C2S.M_QPROG, answered: 3, of: 3 }, nowMs);
    assert.equal(match.getState().phase, MATCH_PHASE.BONUS);
    assert.equal(match.getState().bonusS, 60);

    // Verify Friendly Fort Toss splits 2 players across opposing sides 0 and 1
    nowMs += 60_000;
    match.advance(nowMs);
    assert.equal(match.getState().phase, MATCH_PHASE.TOGETHER);
    nowMs += 10_000;
    match.advance(nowMs);
    assert.equal(match.getState().phase, MATCH_PHASE.IDLE);

    const p3 = { slot: 2, invisible: false, isPoll: false, claims: makeClaims({ uid: "p3", calm: false }) };
    const p4 = { slot: 3, invisible: false, isPoll: false, claims: makeClaims({ uid: "p4", calm: false }) };
    match.handleLobbyAction(p3, LOBBY_ACT.JOIN, nowMs);
    match.handleLobbyAction(p4, LOBBY_ACT.JOIN, nowMs);
    match.handleLobbyAction(p3, LOBBY_ACT.READY, nowMs);
    match.handleLobbyAction(p4, LOBBY_ACT.READY, nowMs);
    assert.equal(match.getState().mode, MATCH_MODE.TOSS);
    const sides = match.getState().roster.map((r) => r.side).sort();
    assert.deepEqual(sides, [0, 1]);
  });

  it("enforces HMAC auth on /stats & /internal/* and rotates daily-salted hashes", async () => {
    const h = await fetch(`${server.httpUrl}/healthz`);
    assert.equal(h.status, 200);
    assert.equal((await h.json()).ok, true);

    const unauth = await fetch(`${server.httpUrl}/stats`);
    assert.equal(unauth.status, 401);

    const authed = await signedFetch(server, "GET", "/stats");
    assert.equal(authed.status, 200);
    assert.equal(authed.json.ok, true);

    const hasher = createDailyHasher();
    const d1 = hasher("kid-raw-id", new Date("2026-12-24T12:00:00Z"));
    const d1Again = hasher("kid-raw-id", new Date("2026-12-24T23:59:59Z"));
    const d2 = hasher("kid-raw-id", new Date("2026-12-25T00:00:01Z"));
    assert.equal(d1, d1Again);
    assert.notEqual(d1, d2);
    assert.equal(d1.includes("kid-raw-id"), false);
  });

  it("completes a fast 50-bot local swarm soak cleanly", async () => {
    const report = await runSwarm({
      url: server.url,
      bots: 50,
      rooms: 5,
      durationSec: 1.2,
      privateKey: keys.privateKey,
      kid: "k1",
      rampBatch: 25,
      rampGapMs: 10,
      moveIntervalMs: 100,
    });
    assert.equal(report.connected, 50);
    assert.equal(report.welcomed, 50);
    assert.equal(report.errors, 0);
    assert.ok(report.snapsRecv >= 50);
    const st = server.stats();
    assert.ok(st.tickP99Ms < 50);
  });

  it("fails closed when allowedOrigins is empty unless devAnyOrigin is explicitly enabled", async () => {
    const closedSrv = createRelayServer({
      host: "127.0.0.1",
      port: 0,
      publicKeys: { k1: keys.pubPem },
      hmacSecret: testHmac,
      allowedOrigins: [],
      allowNoOrigin: true,
      quietLogs: true,
    });
    await closedSrv.start();
    try {
      const pNoOrigin = await fetch(`${closedSrv.httpUrl}/poll`, { method: "POST", body: Buffer.alloc(0) });
      assert.equal(pNoOrigin.status, 403);
      const pWithOrigin = await fetch(`${closedSrv.httpUrl}/poll`, {
        method: "POST",
        headers: { Origin: "https://evil.example" },
        body: Buffer.alloc(0),
      });
      assert.equal(pWithOrigin.status, 403);
      await assert.rejects(() => connectWsClient(closedSrv.url));
    } finally {
      await closedSrv.shutdown();
    }

    const devSrv = createRelayServer({
      host: "127.0.0.1",
      port: 0,
      publicKeys: { k1: keys.pubPem },
      hmacSecret: testHmac,
      allowedOrigins: [],
      allowNoOrigin: false,
      devAnyOrigin: true,
      quietLogs: true,
    });
    await devSrv.start();
    try {
      const ws = await connectWsClient(devSrv.url, { origin: "https://dev-local.example" });
      ws.close(1000);
      await assert.rejects(() => connectWsClient(devSrv.url)); // still respects allowNoOrigin: false
    } finally {
      await devSrv.shutdown();
    }
  });

  it("excludes visible staff from applyMod target='all' (eyes_up, quiet, kick)", () => {
    let nowMs = 50_000;
    const room = createRoom({ nid: 9, cid: "cls1", cap: 10, hmacSecret: testHmac, nowFn: () => nowMs });
    let staffClosed = false;
    let studentClosed = false;
    const staffMsgs = [];
    const stuMsgs = [];
    const jStaff = room.join({
      claims: makeClaims({ uid: "teach_vis", role: "staff", vis: 0 }),
      transport: { send: (b) => staffMsgs.push(decodeServerFrame(b)), close: () => { staffClosed = true; } },
    });
    const jStu = room.join({
      claims: makeClaims({ uid: "kid_vis", role: "student", vis: 0 }),
      transport: { send: (b) => stuMsgs.push(decodeServerFrame(b)), close: () => { studentClosed = true; } },
    });

    const eyesRes = room.applyMod({ target: "all", act: "eyes_up", ttl: 30, nowMs });
    assert.equal(eyesRes.ok, true);
    assert.equal(eyesRes.count, 1);
    assert.equal(jStu.session.frozen, true);
    assert.equal(jStaff.session.frozen, false);

    // Staff can still move while room-wide eyes_up is active; student is frozen
    room.handleFrame(jStaff.session, { op: OP_C2S.MOVE, x: 100, z: 0, yaw: 0, flags: MOVE_FLAGS.MOVE, speed: 50 }, nowMs + 1000);
    room.handleFrame(jStu.session, { op: OP_C2S.MOVE, x: 100, z: 0, yaw: 0, flags: MOVE_FLAGS.MOVE, speed: 50 }, nowMs + 1000);
    assert.equal(jStaff.session.x, 100);
    assert.equal(jStu.session.x, 0);

    const quietRes = room.applyMod({ target: "all", act: "quiet", ttl: 30, nowMs });
    assert.equal(quietRes.count, 1);
    assert.ok(jStu.session.quietUntil > nowMs);
    assert.equal(jStaff.session.quietUntil, 0);

    const kickRes = room.applyMod({ target: "all", act: "kick", nowMs });
    assert.equal(kickRes.count, 1);
    assert.equal(studentClosed, true);
    assert.equal(staffClosed, false);
    room.destroy();
  });

  it("rejects replayed internal HMAC requests within the skew window and bounds cache size", async () => {
    const body = JSON.stringify({ cid: "cls1", nid: 1, uid: "kid-replay" });
    const hdrs = signInternalRequest(testHmac, "POST", "/internal/kick", body);

    const r1 = await fetch(`${server.httpUrl}/internal/kick`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...hdrs },
      body,
    });
    assert.equal(r1.status, 200);

    // Exact replay inside ±60 s window must be rejected
    const r2 = await fetch(`${server.httpUrl}/internal/kick`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...hdrs },
      body,
    });
    assert.equal(r2.status, 401);

    // Unit check bounded replay cache eviction and expiry
    const cache = createInternalReplayCache({ maxEntries: 2 });
    const nowSec = 10_000;
    const h1 = signInternalRequest(testHmac, "POST", "/internal/kick", '{"a":1}', nowSec);
    const h2 = signInternalRequest(testHmac, "POST", "/internal/kick", '{"a":2}', nowSec);
    const h3 = signInternalRequest(testHmac, "POST", "/internal/kick", '{"a":3}', nowSec);
    assert.equal(verifyInternalRequest(testHmac, { method: "POST", headers: { "x-sd-timestamp": h1["X-SD-Timestamp"], "x-sd-signature": h1["X-SD-Signature"] } }, "/internal/kick", '{"a":1}', nowSec, cache), true);
    assert.equal(verifyInternalRequest(testHmac, { method: "POST", headers: { "x-sd-timestamp": h1["X-SD-Timestamp"], "x-sd-signature": h1["X-SD-Signature"] } }, "/internal/kick", '{"a":1}', nowSec + 30, cache), false);
    assert.equal(verifyInternalRequest(testHmac, { method: "POST", headers: { "x-sd-timestamp": h2["X-SD-Timestamp"], "x-sd-signature": h2["X-SD-Signature"] } }, "/internal/kick", '{"a":2}', nowSec, cache), true);
    assert.equal(verifyInternalRequest(testHmac, { method: "POST", headers: { "x-sd-timestamp": h3["X-SD-Timestamp"], "x-sd-signature": h3["X-SD-Signature"] } }, "/internal/kick", '{"a":3}', nowSec, cache), true);
    assert.equal(cache.size(), 2);
  });

  it("hashes nid in relay logs (zero raw DB ints) and takes rightmost XFF on loopback", async () => {
    assert.equal(
      resolveClientIp({
        socket: { remoteAddress: "127.0.0.1" },
        headers: { "x-forwarded-for": "203.0.113.9, 198.51.100.42" },
      }),
      "198.51.100.42"
    );
    assert.equal(
      resolveClientIp({
        socket: { remoteAddress: "192.0.2.5" },
        headers: { "x-forwarded-for": "203.0.113.9" },
      }),
      "192.0.2.5"
    );

    const lines = [];
    const origWrite = process.stdout.write;
    process.stdout.write = (chunk) => {
      lines.push(String(chunk));
      return true;
    };
    const loggedSrv = createRelayServer({
      host: "127.0.0.1",
      port: 0,
      publicKeys: { k1: keys.pubPem },
      hmacSecret: testHmac,
      allowedOrigins: ["https://play.snowday.example"],
      allowNoOrigin: true,
      quietLogs: false,
    });
    try {
      await loggedSrv.start();
      const ws = await connectWsClient(loggedSrv.url);
      const c = attachCollector(ws);
      ws.sendBinary(encodeClientFrame(OP_C2S.HELLO, { v: PROTO_VERSION, sub: 1, vis: 0, ticket: signTicket(makeClaims({ nid: 987654, uid: "logkid1" }), keys.privateKey, "k1") }));
      await c.waitMsg((m) => m.op === OP_S2C.WELCOME);
      ws.close(1000);
      await c.waitClose();
    } finally {
      await loggedSrv.shutdown();
      process.stdout.write = origWrite;
    }
    const joined = lines.join("");
    assert.equal(joined.includes("987654"), false, "raw nid must not appear in logs");
    assert.equal(joined.includes("logkid1"), false, "raw uid must not appear in logs");
  });

  it("returns 400 bad_json on malformed or non-object internal bodies without crashing", async () => {
    const srv = createRelayServer({
      host: "127.0.0.1",
      port: 0,
      publicKeys: { k1: keys.pubPem },
      hmacSecret: testHmac,
      allowedOrigins: ["https://play.snowday.example"],
      allowNoOrigin: true,
      quietLogs: true,
    });
    try {
      await srv.start();
      for (const [path, body] of [
        ["/internal/kick", "{not-json"],
        ["/internal/mod", "[]"],
        ["/internal/event", "null"],
      ]) {
        const res = await fetch(`${srv.httpUrl}${path}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
        });
        assert.equal(res.status, 400, `${path} should return 400 for ${body}`);
        const json = await res.json();
        assert.equal(json.ok, false);
        assert.equal(json.error, "bad_json");
      }
      const health = await fetch(`${srv.httpUrl}/healthz`).then((r) => r.json());
      assert.equal(health.ok, true);
    } finally {
      await srv.shutdown();
    }
  });

  it("enforces 10-player room cap cleanly with CLOSE.ROOM_FULL", async () => {
    const srv = createRelayServer({
      host: "127.0.0.1",
      port: 0,
      publicKeys: { k1: keys.pubPem },
      hmacSecret: testHmac,
      allowedOrigins: ["https://play.snowday.example"],
      allowNoOrigin: true,
      quietLogs: true,
    });
    const nid = 777;
    const clients = [];
    try {
      await srv.start();
      for (let i = 0; i < 10; i++) {
        const ws = await connectWsClient(srv.url);
        const c = attachCollector(ws);
        ws.sendBinary(
          encodeClientFrame(OP_C2S.HELLO, {
            v: PROTO_VERSION,
            sub: 1,
            vis: 0,
            ticket: signTicket(makeClaims({ nid, uid: `cap${i}`, cap: 10 }), keys.privateKey, "k1"),
          })
        );
        await c.waitMsg((m) => m.op === OP_S2C.WELCOME);
        clients.push({ ws, c });
      }
      const extraWs = await connectWsClient(srv.url);
      const extraC = attachCollector(extraWs);
      extraWs.sendBinary(
        encodeClientFrame(OP_C2S.HELLO, {
          v: PROTO_VERSION,
          sub: 1,
          vis: 0,
          ticket: signTicket(makeClaims({ nid, uid: "cap10", cap: 10 }), keys.privateKey, "k1"),
        })
      );
      const closeCode = await extraC.waitClose();
      assert.equal(closeCode, CLOSE.ROOM_FULL);
      assert.equal(srv.rooms.get(nid).stats().visible, 10);
    } finally {
      for (const { ws, c } of clients) {
        ws.close(1000);
        await c.waitClose();
      }
      await srv.shutdown();
    }
  });
});

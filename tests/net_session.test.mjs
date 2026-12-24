import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const Session = require(path.join(ROOT, "js/net/session.js"));
const ArenaDoors = require(path.join(ROOT, "js/net/arena_doors.js"));

function createFakeTransport(opts = {}) {
  const listeners = new Map();
  const sentFrames = [];
  const sentLobby = [];
  let transport = opts.transport || "ws";
  let mode = opts.mode || "ws";
  let selfSlot = opts.selfSlot ?? 2;
  let clockOffsetMs = opts.clockOffsetMs ?? 0;

  return {
    sentFrames,
    sentLobby,
    getTransport: () => transport,
    setTransport: (t) => { transport = t; },
    getMode: () => mode,
    setMode: (m) => { mode = m; },
    getSelfSlot: () => selfSlot,
    getClockOffsetMs: () => clockOffsetMs,
    setClockOffsetMs: (v) => { clockOffsetMs = v; },
    sendLobby: (action) => { sentLobby.push(action); return true; },
    sendFrame: (buf) => { sentFrames.push(new Uint8Array(buf)); return true; },
    on: (ev, fn) => {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    off: (ev, fn) => {
      const list = listeners.get(ev);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    emit: (ev, ...args) => {
      const list = listeners.get(ev) || [];
      for (const fn of list.slice()) fn(...args);
    },
    listenerCount: (ev) => (listeners.get(ev) || []).length
  };
}

function createFakeClock(startMs = 10000) {
  let now = startMs;
  return {
    now: () => now,
    set: (v) => { now = v; },
    advance: (dt) => { now += dt; return now; }
  };
}

function createFakeWaitGame() {
  const calls = [];
  return {
    calls,
    mount(container, opts) {
      let stopped = false;
      const rec = { container, opts, stopped: false, scoreVal: 7 };
      calls.push({ type: "mount", rec });
      return {
        stop() {
          if (stopped) return;
          stopped = true;
          rec.stopped = true;
          calls.push({ type: "stop", rec });
        },
        score() { return rec.scoreVal; }
      };
    }
  };
}

function createFakeElement(tag = "div") {
  const attrs = new Map();
  const listeners = new Map();
  const children = [];
  const el = {
    tagName: tag.toUpperCase(),
    type: "",
    textContent: "",
    style: { cssText: "", display: "", opacity: "" },
    parentNode: null,
    focused: false,
    children,
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    removeAttribute(k) { attrs.delete(k); },
    appendChild(child) {
      child.parentNode = el;
      children.push(child);
      return child;
    },
    removeChild(child) {
      const idx = children.indexOf(child);
      if (idx >= 0) {
        children.splice(idx, 1);
        child.parentNode = null;
      }
      return child;
    },
    addEventListener(ev, fn) {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    removeEventListener(ev, fn) {
      const list = listeners.get(ev);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    dispatchEvent(ev) {
      const event = typeof ev === "string" ? { type: ev, preventDefault() {} } : ev;
      if (!event.preventDefault) event.preventDefault = () => {};
      const list = (listeners.get(event.type) || []).slice();
      for (const fn of list) fn(event);
    },
    focus() { el.focused = true; },
    listenerCount(ev) { return (listeners.get(ev) || []).length; }
  };
  return el;
}

function createFakeDom() {
  const winListeners = new Map();
  return {
    document: { createElement: (tag) => createFakeElement(tag) },
    window: {
      addEventListener(ev, fn) {
        if (!winListeners.has(ev)) winListeners.set(ev, []);
        winListeners.get(ev).push(fn);
      },
      removeEventListener(ev, fn) {
        const list = winListeners.get(ev);
        if (!list) return;
        const idx = list.indexOf(fn);
        if (idx >= 0) list.splice(idx, 1);
      },
      dispatchKey(key) {
        let prevented = false;
        const ev = { type: "keydown", key, preventDefault() { prevented = true; } };
        for (const fn of (winListeners.get("keydown") || []).slice()) fn(ev);
        return prevented;
      },
      keyListenerCount: () => (winListeners.get("keydown") || []).length
    }
  };
}

function collectTextAndAria(el, out = []) {
  if (!el) return out;
  if (el.textContent) out.push(el.textContent);
  for (const attr of ["aria-label", "title", "data-reason"]) {
    const v = el.getAttribute && el.getAttribute(attr);
    if (v) out.push(v);
  }
  for (const ch of el.children || []) collectTextAndAria(ch, out);
  return out;
}

test("binary codec round-trips all arena opcodes within <=8B C->S limits and rejects text", () => {
  const { codec, OP } = Session;
  const cases = [
    ["LOBBY", { action: 5 }, 2],
    ["M_STATE", { x: -34, flags: 0x05 }, 3],
    ["M_THROW", { id: 9, t: 1234, fromX: -20, toX: 15, toY: 32, toZ: -49, mega: 1 }, 8],
    ["M_HIT", { throwId: 9, thrower: 3, what: 0, cell: 12 }, 5],
    ["M_BLOCK", { col: 4, row: 2, hp: 3 }, 4],
    ["M_BOT", { buddy: 1, x: 11, flags: 0x20 }, 4],
    ["M_READY", { phase: 1, a: 2, b: 3 }, 4],
    ["M_QPROG", { answered: 4, of: 5 }, 3],
    ["S_LOBBY", { open: 1, mode: 1, startsAt: 55000, slots: [1, 2, 0xff, 0xff] }, 11],
    ["M_PHASE", {
      phase: 2,
      startsAt: 10000,
      endsAt: 70000,
      bonusS: 80,
      mode: 0,
      roster: [
        { slot: 1, side: 0 }, { slot: 2, side: 1 }, { slot: 3, side: 0 },
        { slot: 0x3f, side: 0 }, { slot: 0x3f, side: 0 }, { slot: 0x3f, side: 0 }
      ]
    }, 19]
  ];

  for (const [name, msg, expectedLen] of cases) {
    const bytes = codec.encode(name, msg);
    assert.equal(bytes.byteLength, expectedLen, `${name} byteLength`);
    if (OP[name] < 0x80) {
      assert.ok(bytes.byteLength <= 8, `${name} must be <= 8B`);
    }
    const decoded = codec.decode(bytes);
    assert.equal(decoded.op, OP[name]);
    assert.equal(decoded.name, name);
  }

  const throwDecoded = codec.decode(codec.encode("M_THROW", {
    id: 7, t: 512, fromX: -12, toX: 24, toY: 40, toZ: -49, mega: 1
  }));
  assert.equal(throwDecoded.toZ, -49);
  assert.equal(throwDecoded.mega, 1);

  assert.equal(codec.decode("text frame"), null);
  assert.equal(codec.decode(new Uint8Array([0x21, 1, 2])), null);
  assert.equal(codec.decode(new Uint8Array([0xff, 0])), null);
});

test("server clock skew sync computes phaseEndsAtMs = serverEndMs + localSkewMs with median smoothing", () => {
  const clock = createFakeClock(20000);
  const live = createFakeTransport({ clockOffsetMs: 0 });
  const session = Session.create({ live, now: clock.now });

  // 5 samples where server is ~5000 ms ahead of local clock, plus one huge outlier spike.
  // sample skew = (sent + rtt/2) - serverMs
  session.recordClockSample(25000, 19980, 20020); // 20000 - 25000 = -5000
  session.recordClockSample(25100, 20090, 20130); // 20110 - 25100 = -4990
  session.recordClockSample(30200, 20100, 20300); // 20200 - 30200 = -10000 (outlier spike!)
  session.recordClockSample(25300, 20280, 20320); // 20300 - 25300 = -5000
  session.recordClockSample(25400, 20390, 20430); // 20410 - 25400 = -4990

  // Sorted: [-10000, -5000, -5000, -4990, -4990] -> median = -5000
  assert.equal(session.getState().localSkewMs, -5000);

  // Incoming M_PHASE says endsAt = 85000 (60 s from server 25000).
  session.handlePhase({
    phase: Session.MATCH_PHASE.ROUND1,
    startsAt: 25000,
    endsAt: 85000,
    bonusS: 0,
    mode: 1,
    roster: [{ slot: 2, side: 0 }, { slot: 3, side: 0 }, 0x3f, 0x3f, 0x3f, 0x3f]
  });

  assert.equal(session.getState().phaseStartsAtMs, 20000);
  assert.equal(session.getState().phaseEndsAtMs, 80000);
  assert.equal(session.remainingSec(20000), 60);

  // Verify transport clock offset seeding (SD.Live stores serverMs - localMs).
  const live2 = createFakeTransport({ clockOffsetMs: 1200 });
  const session2 = Session.create({ live: live2, now: clock.now });
  assert.equal(session2.getState().localSkewMs, -1200);
  session2.handlePhase({
    phase: Session.MATCH_PHASE.BUILD,
    startsAt: 21200,
    endsAt: 41200,
    bonusS: 0,
    mode: 1,
    roster: [0x3f, 0x3f, 0x3f, 0x3f, 0x3f, 0x3f]
  });
  assert.equal(session2.getState().phaseEndsAtMs, 40000);

  // Verify PONG event recomputes phaseEndsAtMs cleanly.
  session.registerPing(42, 20500);
  clock.set(20540);
  live.emit("pong", { tClient: 42, serverMs: 25520 }); // skew = 20520 - 25520 = -5000
  assert.equal(session.getState().localSkewMs, -5000);
  assert.equal(session.getState().phaseEndsAtMs, 80000);

  session.destroy();
  session2.destroy();
});

test("thrower owns arc (g=14) and defender owns hit with 3 hits in 6s -> 4s shield", () => {
  const clock = createFakeClock(1000);
  const live = createFakeTransport({ selfSlot: 2 });
  const shieldEvents = [];
  const session = Session.create({ live, now: clock.now });
  session.on("shield", (ev) => shieldEvents.push(ev));

  // Outbound throw creates local arc owned by self and transmits 8B M_THROW.
  const arc = session.sendThrow({
    id: 11, x0: -1.5, y0: 1.5, z0: 4.6, tx: 0.5, ty: 1.6, tz: -4.8, flightT: 0.5, mega: false
  });
  assert.equal(arc.owner, 2);
  assert.equal(live.sentFrames.length, 1);
  assert.equal(live.sentFrames[0][0], Session.OP.M_THROW);
  assert.equal(live.sentFrames[0].byteLength, 8);
  const endSample = session.sampleArc(arc, 1500);
  assert.ok(Math.abs(endSample.x - 0.5) < 1e-6);
  assert.ok(Math.abs(endSample.y - 1.6) < 1e-6);
  assert.ok(Math.abs(endSample.z - (-4.8)) < 1e-6);

  // Mid-flight check uses g=14 parabola: at t=0.25, y = y0 + vy*0.25 - 0.5*14*0.0625.
  const midSample = session.sampleArc(arc, 1250);
  const expectedMidY = 1.5 + arc.vy * 0.25 - 0.5 * 14 * 0.25 * 0.25;
  assert.ok(Math.abs(midSample.y - expectedMidY) < 1e-6);

  // Incoming peer M_THROW stores remote arc without hitting self.
  const peerThrowFrame = Session.codec.encode("M_THROW", {
    id: 5, t: 1000, fromX: 0, toX: 0, toY: 30, toZ: 48, mega: 0
  });
  session.handleFrame(peerThrowFrame, 3);
  assert.ok(session.getArc(3, 5));
  assert.equal(session.getState().recentHits, 0);

  // Peer-sent M_HIT claiming defender was hit does NOT increment self hits or send M_HIT.
  live.sentFrames.length = 0;
  const peerHitClaim = Session.codec.encode("M_HIT", { throwId: 5, thrower: 2, what: 0, cell: 0 });
  session.handleFrame(peerHitClaim, 3);
  assert.equal(session.getState().recentHits, 0);
  assert.equal(live.sentFrames.length, 0);

  // Hits outside 6s window must NOT trigger shield: t=1000, 5000, 8000 (span 7s > 6s).
  let r1 = session.registerSelfHit({ throwId: 1, thrower: 3, nowMs: 1000 });
  let r2 = session.registerSelfHit({ throwId: 2, thrower: 3, nowMs: 5000 });
  let r3 = session.registerSelfHit({ throwId: 3, thrower: 3, nowMs: 8000 });
  assert.equal(r1.accepted, true);
  assert.equal(r2.accepted, true);
  assert.equal(r3.accepted, true);
  assert.equal(r3.shieldActivated, false);
  assert.equal(session.isShielded(8000), false);

  // Duplicate throwId from same thrower is ignored.
  const dup = session.registerSelfHit({ throwId: 3, thrower: 3, nowMs: 8200 });
  assert.equal(dup.accepted, false);
  assert.equal(dup.duplicate, true);

  // 3rd hit within 6s window: hits at 5000, 8000, 10000 (span 5s <= 6s) -> 4s shield!
  const r4 = session.registerSelfHit({ throwId: 4, thrower: 3, nowMs: 10000 });
  assert.equal(r4.accepted, true);
  assert.equal(r4.shieldActivated, true);
  assert.equal(r4.shieldUntilMs, 14000);
  assert.equal(session.isShielded(10000), true);
  assert.equal(session.isShielded(13999), true);
  assert.equal(shieldEvents.length, 1);
  assert.equal(shieldEvents[0].active, true);

  // Hits during active 4s shield are blocked and do not emit M_HIT.
  const hitsBefore = live.sentFrames.filter((f) => f[0] === Session.OP.M_HIT).length;
  const blocked = session.registerSelfHit({ throwId: 5, thrower: 3, nowMs: 12000 });
  assert.equal(blocked.accepted, false);
  assert.equal(blocked.shielded, true);
  assert.equal(live.sentFrames.filter((f) => f[0] === Session.OP.M_HIT).length, hitsBefore);

  // After 4s shield expires, tick clears shield and new hits register again.
  clock.set(14000);
  session.tick(14000);
  assert.equal(session.isShielded(14000), false);
  assert.equal(shieldEvents.at(-1).active, false);
  const after = session.registerSelfHit({ throwId: 6, thrower: 3, nowMs: 14100 });
  assert.equal(after.accepted, true);
  assert.equal(after.shielded, false);

  session.destroy();
});

test("silent lifecycle: 1.5s duck grace, 5s snow-buddy fill, 60s seat hold, and relay drop fallback", () => {
  const clock = createFakeClock(0);
  const live = createFakeTransport({ selfSlot: 1 });
  const seatUpdates = [];
  const fallbacks = [];
  const session = Session.create({ live, now: clock.now });
  session.on("seatUpdate", (e) => seatUpdates.push(e));
  session.on("fallback", (e) => fallbacks.push(e));

  session.handlePhase({
    phase: Session.MATCH_PHASE.ROUND1,
    startsAt: 0,
    endsAt: 60000,
    bonusS: 0,
    mode: 1,
    roster: [{ slot: 1, side: 0 }, { slot: 2, side: 0 }, { slot: 3, side: 0 }, 0x3f, 0x3f, 0x3f]
  });

  // Peer slot 2 leaves at t=1000 -> silent 1.5s duck grace starts.
  clock.set(1000);
  live.emit("leave", { slot: 2, why: 1 });
  let s2 = session.getState().seats.find((s) => s.slot === 2);
  assert.equal(s2.duckGraceActive, true);
  assert.equal(s2.ducking, true);
  assert.equal(s2.buddyActive, false);
  assert.equal(s2.heldUntilMs, 61000);

  // At t=2500 (1.5s elapsed): grace finishes, seat stays quietly ducked, no buddy yet.
  clock.set(2500);
  session.tick(2500);
  s2 = session.getState().seats.find((s) => s.slot === 2);
  assert.equal(s2.duckGraceActive, false);
  assert.equal(s2.ducking, true);
  assert.equal(s2.buddyActive, false);

  // At t=6000 (5.0s elapsed): snow buddy silently fills seat and sends M_BOT (self is lowest active slot).
  clock.set(6000);
  session.tick(6000);
  s2 = session.getState().seats.find((s) => s.slot === 2);
  assert.equal(s2.buddyActive, true);
  assert.equal(s2.status, "buddy");
  assert.ok(live.sentFrames.some((f) => f[0] === Session.OP.M_BOT));

  // Reconnect at t=45000 (within 60s hold) seamlessly restores seat 2.
  clock.set(45000);
  live.emit("join", { slot: 2 });
  s2 = session.getState().seats.find((s) => s.slot === 2);
  assert.equal(s2.present, true);
  assert.equal(s2.buddyActive, false);
  assert.equal(s2.status, "active");

  // Peer slot 3 leaves at t=10000 and stays away past 60s hold (t=70000).
  clock.set(10000);
  live.emit("leave", { slot: 3, why: 1 });
  clock.set(70000);
  session.tick(70000);
  const s3 = session.getState().seats.find((s) => s.slot === 3);
  assert.equal(s3.buddyActive, true);
  assert.equal(s3.seatHeld, false);
  assert.equal(s3.status, "buddy_open");

  // Relay drop triggers seamless solo fallback with snow buddies and zero scary copy.
  live.emit("close");
  assert.equal(fallbacks.length, 1);
  assert.equal(session.getState().soloFallback, true);
  const notice = session.getState().fallbackNotice.toLowerCase();
  for (const banned of ["error", "fail", "disconnect", "crash", "lost", "timeout", "win", "lose"]) {
    assert.ok(!notice.includes(banned), `fallback notice must not contain "${banned}"`);
  }
  assert.ok(seatUpdates.some((e) => e.status === "rejoined" && e.slot === 2));

  session.destroy();
});

test("WaitGame mounts on lobby and early break finish, and closes <=100 ms on M_PHASE transition", () => {
  const clock = createFakeClock(5000);
  const live = createFakeTransport({ selfSlot: 1 });
  const waitGame = createFakeWaitGame();
  const waitContainer = createFakeElement("div");

  const session = Session.create({
    live,
    now: clock.now,
    waitGame,
    waitContainer,
    seed: 999
  });

  // S_LOBBY open mounts WaitGame.
  session.handleLobby({ open: 1, mode: 1, startsAt: 15000, slots: [1, 2, 0xff, 0xff] });
  assert.equal(session.isWaitGameMounted(), true);
  assert.equal(waitGame.calls.filter((c) => c.type === "mount").length, 1);

  // Transition to BUILD closes WaitGame immediately (<=100 ms).
  session.handlePhase({
    phase: Session.MATCH_PHASE.BUILD,
    startsAt: 15000,
    endsAt: 35000,
    bonusS: 0,
    mode: 1,
    roster: [{ slot: 1, side: 0 }, { slot: 2, side: 0 }, 0x3f, 0x3f, 0x3f, 0x3f]
  });
  assert.equal(session.isWaitGameMounted(), false);
  assert.ok(session.getLastWaitCloseMs() <= 100);
  assert.equal(waitGame.calls.filter((c) => c.type === "stop").length, 1);

  // Question BREAK starts without WaitGame; finishing early sends M_QPROG and mounts WaitGame.
  session.handlePhase({
    phase: Session.MATCH_PHASE.BREAK,
    startsAt: 95000,
    endsAt: 185000,
    bonusS: 0,
    mode: 1,
    roster: [{ slot: 1, side: 0 }, { slot: 2, side: 0 }, 0x3f, 0x3f, 0x3f, 0x3f]
  });
  assert.equal(session.isWaitGameMounted(), false);

  session.markQuestionBreakDone(4, 5);
  assert.equal(session.isWaitGameMounted(), true);
  const qprog = live.sentFrames.find((f) => f[0] === Session.OP.M_QPROG);
  assert.ok(qprog);
  const qDecoded = Session.codec.decode(qprog);
  assert.equal(qDecoded.answered, 4);
  assert.equal(qDecoded.of, 5);

  // BONUS M_PHASE closes WaitGame synchronously (<=100 ms).
  session.handlePhase({
    phase: Session.MATCH_PHASE.BONUS,
    startsAt: 185000,
    endsAt: 281000,
    bonusS: 96,
    mode: 1,
    roster: [{ slot: 1, side: 0 }, { slot: 2, side: 0 }, 0x3f, 0x3f, 0x3f, 0x3f]
  });
  assert.equal(session.isWaitGameMounted(), false);
  assert.ok(session.getLastWaitCloseMs() <= 100);
  assert.equal(waitGame.calls.filter((c) => c.type === "stop").length, 2);

  session.destroy();
  assert.equal(live.listenerCount("matchPhase"), 0);
  assert.equal(live.listenerCount("lobby"), 0);
});

test("ArenaDoors renders side-by-side doors, silently auto-steers Calm Mode without naming who/why, and supports keyboard/ARIA/reduceMotion", () => {
  const dom = createFakeDom();
  const container = createFakeElement("div");
  const selections = [];
  let closedCount = 0;

  // Player B has calmMode: true — nobody should ever see "calm" or "Pal B" in UI copy/ARIA.
  const view = ArenaDoors.mount(container, {
    document: dom.document,
    window: dom.window,
    flag: "on",
    transport: "ws",
    reduceMotion: true,
    calmMode: false,
    players: [
      { id: "p1", name: "Pal A", calmMode: false },
      { id: "p2", name: "Pal B", calmMode: true }
    ],
    onSelect: (mode, info) => selections.push({ mode, info }),
    onClose: () => { closedCount++; }
  });

  assert.equal(view.getState().selectedMode, "coop");
  assert.equal(view.getState().autoSteered, true);
  assert.equal(view.getState().solo, false);
  assert.equal(view.getState().notice, "Snow Pals Co-op is starting!");
  assert.equal(view.getState().reduceMotion, true);
  assert.ok(view.coopButton.style.cssText.includes("transition:none;"));
  assert.ok(view.coopButton.style.cssText.includes("min-width:44px"));
  assert.ok(view.closeButton.style.cssText.includes("min-width:48px"));

  // Check exact copy + zero leak of calm mode / player name / win-lose words.
  const allText = collectTextAndAria(view.el).join(" | ");
  assert.ok(allText.includes("Snow Pals Co-op"));
  assert.ok(allText.includes("Friendly Fort Toss"));
  assert.ok(allText.includes("Snow Pals Co-op is starting!"));
  const low = allText.toLowerCase();
  for (const forbidden of ["calm", "pal a", "pal b", "auto-steer", "because", "win", "won", "lose", "lost", "loser", "winner", "victory", "defeat"]) {
    const rx = new RegExp(`\\b${forbidden}\\b`, "i");
    assert.ok(!rx.test(low), `ArenaDoors UI must not reveal/contain "${forbidden}"`);
  }

  // Attempting to select "versus" still silently resolves to "coop".
  view.versusButton.dispatchEvent("click");
  assert.equal(selections.length, 1);
  assert.equal(selections[0].mode, "coop");
  assert.equal(selections[0].info.autoSteered, true);

  // Keyboard navigation + Escape close.
  dom.window.dispatchKey("ArrowRight");
  assert.equal(view.versusButton.focused, true);
  dom.window.dispatchKey("ArrowLeft");
  assert.equal(view.coopButton.focused, true);
  const prevented = dom.window.dispatchKey("Escape");
  assert.equal(prevented, true);
  assert.equal(closedCount, 1);
  assert.equal(container.children.length, 0);
  assert.equal(dom.window.keyListenerCount(), 0);
});

test("ArenaDoors falls back to solo with Snow Buddies when mp_snowball is off or on long-poll/ghost", () => {
  const flagOff = ArenaDoors.resolveAvailability({ flag: "off", transport: "ws" });
  assert.equal(flagOff.multiplayer, false);
  assert.equal(flagOff.soloOnly, true);

  const poll = ArenaDoors.resolveAvailability({ flag: "on", transport: "poll" });
  assert.equal(poll.multiplayer, false);
  assert.equal(poll.soloOnly, true);

  const ghost = ArenaDoors.resolveAvailability({ flag: "on", transport: "ghost" });
  assert.equal(ghost.multiplayer, false);
  assert.equal(ghost.soloOnly, true);

  const saved = ArenaDoors.resolveAvailability({ flag: "on", transport: "ws", liveMode: "saved" });
  assert.equal(saved.multiplayer, false);
  assert.equal(saved.soloOnly, true);

  const wsOk = ArenaDoors.resolveAvailability({ flag: "on", transport: "ws", liveMode: "ws" });
  assert.equal(wsOk.multiplayer, true);
  assert.equal(wsOk.soloOnly, false);

  const loopOk = ArenaDoors.resolveAvailability({ flag: "on", transport: "loop", liveMode: "loop" });
  assert.equal(loopOk.multiplayer, true);
  assert.equal(loopOk.soloOnly, false);

  // Headless mount with flag off selects solo mode with buddies.
  const dom = createFakeDom();
  const container = createFakeElement("div");
  const picked = [];
  const view = ArenaDoors.mount(container, {
    document: dom.document,
    window: dom.window,
    flag: "off",
    transport: "ws",
    onSelect: (mode, info) => picked.push({ mode, info })
  });
  assert.equal(view.getState().solo, true);
  assert.equal(view.getState().notice, "Playing with Snow Buddies!");
  view.versusButton.dispatchEvent("click");
  assert.equal(picked[0].mode, "versus");
  assert.equal(picked[0].info.solo, true);
  view.close();
});

test("session.js and arena_doors.js award zero coins and contain zero win/lose strings", () => {
  const sessionSrc = fs.readFileSync(path.join(ROOT, "js/net/session.js"), "utf8");
  const doorsSrc = fs.readFileSync(path.join(ROOT, "js/net/arena_doors.js"), "utf8");

  for (const [label, src] of [["session.js", sessionSrc], ["arena_doors.js", doorsSrc]]) {
    assert.ok(!/wallet|grantCoins|awardCoins|addCoins/i.test(src), `${label} must never award coins`);
  }

  for (const v of Object.values(ArenaDoors.COPY)) {
    assert.ok(!/\b(win|won|lose|lost|winner|loser|victory|defeat|error|fail|failed)\b/i.test(v),
      `COPY must not contain win/lose/error words: ${v}`);
  }
});

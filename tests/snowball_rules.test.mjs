/* Unit tests for SD.SnowRules, SD.WaitGame pure simulation, and vm syntax checks
   for all 4 split classic scripts (snowball_rules.js, snowball_view.js, snowball_input.js, wait_flakes.js). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const JS_GAMES = path.join(ROOT, "js", "games");

const SnowRules = require(path.join(JS_GAMES, "snowball_rules.js"));
const WaitGame = require(path.join(JS_GAMES, "wait_flakes.js"));

function makeFakeClock(startMs = 1000) {
  let now = startMs;
  return {
    now: () => now,
    advance: (ms) => { now += ms; return now; },
    set: (ms) => { now = ms; return now; }
  };
}

function advanceFrames(state, clock, totalSec, dtFn) {
  const events = [];
  let elapsed = 0;
  let stepIdx = 0;
  while (elapsed < totalSec - 1e-9) {
    const dt = Math.min(totalSec - elapsed, dtFn(stepIdx++));
    clock.advance(dt * 1000);
    events.push(...SnowRules.step(state, dt, {}));
    elapsed += dt;
  }
  return events;
}

test("all 4 classic scripts parse cleanly in node:vm and register on window.SD", () => {
  const files = [
    "snowball_rules.js",
    "snowball_view.js",
    "snowball_input.js",
    "wait_flakes.js"
  ];
  for (const file of files) {
    const src = fs.readFileSync(path.join(JS_GAMES, file), "utf8");
    assert.doesNotThrow(() => new vm.Script(src, { filename: file }), `syntax failed for ${file}`);
  }

  const sandbox = { window: { SD: {} }, console, Math, Object, Array, Float32Array, Int8Array, Uint8Array, Date, performance: { now: () => 0 } };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  for (const file of ["snowball_rules.js", "snowball_view.js", "snowball_input.js", "wait_flakes.js"]) {
    const src = fs.readFileSync(path.join(JS_GAMES, file), "utf8");
    vm.runInContext(src, sandbox, { filename: file });
  }
  assert.ok(sandbox.window.SD.SnowRules, "SD.SnowRules attached");
  assert.ok(sandbox.window.SD.SnowView, "SD.SnowView attached");
  assert.ok(sandbox.window.SD.SnowInput, "SD.SnowInput attached");
  assert.ok(sandbox.window.SD.WaitGame, "SD.WaitGame attached");
});

test("RULES, CONST, and bonusSeconds match snowball.js exactly", () => {
  const src = fs.readFileSync(path.join(JS_GAMES, "snowball.js"), "utf8");
  const { RULES, CONST, bonusSeconds } = SnowRules;

  assert.equal(CONST.COLS, 7);
  assert.equal(CONST.MAXH, 3);
  assert.equal(CONST.BUILD_BLOCKS, 14);
  assert.equal(CONST.GRAV, 14);
  assert.equal(CONST.SPOT, 1.12);
  assert.equal(CONST.WALL_Z, 3.55);
  assert.equal(CONST.FW_Z, -3.7);
  assert.equal(CONST.KID_Z, 4.9);
  assert.equal(CONST.FOE_Z, -4.85);
  assert.equal(CONST.AMMO_MAX, 6);
  assert.equal(CONST.PACK_S, 0.6);
  assert.equal(CONST.COOL, 0.5);
  assert.equal(CONST.SHARP_HITS, 10);
  assert.equal(CONST.BUILD_S, 30);
  assert.deepEqual([...CONST.FOE_X], [-2.6, 0, 2.6]);
  assert.deepEqual([...CONST.FOE_BASE], [2, 3, 2, 2, 2, 3, 2]);

  assert.equal(RULES.round1, 60);
  assert.equal(RULES.bonusFull, 120);
  assert.equal(RULES.bonusLeast, 20);
  assert.equal(RULES.autoCool, 0.9);
  assert.equal(RULES.blocksPerMega, 5);
  assert.equal(RULES.shakeOff, 0.8);

  // Sanity cross-check that snowball.js delegates to SD.SnowRules / SnowView / SnowInput
  assert.ok(src.includes("SD.SnowRules"));
  assert.ok(src.includes("SD.SnowView"));
  assert.ok(src.includes("SD.SnowInput"));
  assert.ok(src.includes("C.SHARP_HITS"));

  assert.equal(bonusSeconds(0), 20);
  assert.equal(bonusSeconds(-1), 20);
  assert.equal(bonusSeconds(0.1), 20);
  assert.equal(bonusSeconds(0.2), 24);
  assert.equal(bonusSeconds(0.5), 60);
  assert.equal(bonusSeconds(0.6), 72);
  assert.equal(bonusSeconds(1), 120);
  assert.equal(bonusSeconds(1.5), 120);
});

test("wall-clock countdown (phaseEndsAtMs) is unaffected by variable frame dt or background throttling", () => {
  const clockA = makeFakeClock(10000);
  const stA = SnowRules.createMatch({ mode: "coop", round1Sec: 60, seed: 77, clock: clockA });
  SnowRules.finishBuild(stA);
  SnowRules.startFight(stA, 60, false);
  assert.equal(stA.phaseEndsAtMs, 70000);

  // Slow throttled frames: only 0.016 dt passed while 60 s wall-clock passes
  clockA.advance(30000);
  SnowRules.step(stA, 0.016, {});
  assert.equal(Math.round(stA.timeLeft), 30);
  assert.equal(stA.phase, "fight");

  clockA.advance(30000);
  const endEvs = SnowRules.step(stA, 0.016, {});
  assert.equal(stA.timeLeft, 0);
  assert.equal(stA.phase, "over");
  assert.ok(endEvs.some((e) => e.t === "phaseEnd" && e.phase === "fight"));

  // Variable frame sizes summing to 45 s still leave 15 s
  const clockB = makeFakeClock(5000);
  const stB = SnowRules.createMatch({ mode: "coop", round1Sec: 60, seed: 77, clock: clockB });
  SnowRules.finishBuild(stB);
  SnowRules.startFight(stB, 60, false);
  const dts = [0.008, 0.016, 0.25, 1.5, 0.033, 0.1];
  advanceFrames(stB, clockB, 45, (i) => dts[i % dts.length]);
  assert.ok(Math.abs(stB.timeLeft - 15) < 0.05, `expected ~15s left, got ${stB.timeLeft}`);
  assert.equal(stB.phase, "fight");

  // Test hook timeScale accelerates wall-clock deadline cleanly
  const clockC = makeFakeClock(0);
  const stC = SnowRules.createMatch({ mode: "coop", round1Sec: 60, timeScale: 4, seed: 77, clock: clockC });
  SnowRules.finishBuild(stC);
  SnowRules.startFight(stC, 60, false);
  clockC.advance(15000);
  const evC = SnowRules.step(stC, 0.016, {});
  assert.equal(stC.timeLeft, 0);
  assert.equal(stC.phase, "over");
  assert.ok(evC.some((e) => e.t === "phaseEnd"));
});

test("paused/held frames (dt <= 0) freeze phaseEndsAtMs without losing time or emitting clock events", () => {
  // Build phase pause
  const clockB = makeFakeClock(2000);
  const stB = SnowRules.createMatch({ mode: "coop", round1Sec: 60, seed: 88, clock: clockB });
  const buildBefore = stB.buildLeft;
  clockB.advance(4000);
  const buildEv = SnowRules.step(stB, 0, {});
  assert.equal(stB.buildLeft, buildBefore);
  assert.ok(!buildEv.some((e) => e.t === "clock"));
  clockB.advance(1000);
  SnowRules.step(stB, 1.0, {});
  assert.ok(Math.abs(stB.buildLeft - (buildBefore - 1)) < 0.05, `expected buildLeft ~${buildBefore - 1}, got ${stB.buildLeft}`);

  // Fight phase pause (e.g. phone turn card E.held calls step with dt = 0)
  const clockF = makeFakeClock(10000);
  const stF = SnowRules.createMatch({ mode: "coop", round1Sec: 60, seed: 89, clock: clockF });
  SnowRules.finishBuild(stF);
  SnowRules.startFight(stF, 60, false);
  advanceFrames(stF, clockF, 3, () => 0.1);
  const beforePause = stF.timeLeft;
  for (let i = 0; i < 4; i++) {
    clockF.advance(1000);
    const ev = SnowRules.step(stF, 0, {});
    assert.equal(stF.timeLeft, beforePause);
    assert.ok(!ev.some((e) => e.t === "clock"));
  }
  clockF.advance(1000);
  SnowRules.step(stF, 1.0, {});
  assert.ok(Math.abs(stF.timeLeft - (beforePause - 1)) < 0.05, `expected timeLeft ~${beforePause - 1}, got ${stF.timeLeft}`);
});

test("mulberry32 and match simulation are deterministically reproducible by seed", () => {
  const r1 = SnowRules.mulberry32(424242);
  const r2 = SnowRules.mulberry32(424242);
  const r3 = SnowRules.mulberry32(999);
  const seq1 = Array.from({ length: 10 }, () => r1());
  const seq2 = Array.from({ length: 10 }, () => r2());
  const seq3 = Array.from({ length: 10 }, () => r3());
  assert.deepEqual(seq1, seq2);
  assert.notDeepEqual(seq1, seq3);

  const runSim = (seed) => {
    const clock = makeFakeClock(0);
    const st = SnowRules.createMatch({
      mode: "versus",
      seats: [
        { id: "a", name: "Pal A" },
        { id: "b", name: "Pal B" },
        { id: "c", name: "Pal C" },
        { id: "d", name: "Pal D" }
      ],
      seed,
      clock
    });
    SnowRules.finishBuild(st);
    SnowRules.startFight(st, 60, false);
    const all = [];
    for (let i = 0; i < 60; i++) {
      clock.advance(100);
      all.push(...SnowRules.step(st, 0.1, {}));
    }
    return {
      sides: st.sideMap,
      jx: st.mine.jx.slice(0, 6),
      foes: st.foes.map((f) => ({ x: f.x, y: f.y, st: f.st, t: f.t })),
      eventCount: all.length
    };
  };

  assert.deepEqual(runSim(12345), runSim(12345));
});

test("Co-op vs Versus random shuffle uses friendly wording with zero win/lose text", () => {
  const seats = [
    { id: "p1", name: "Kid 1" },
    { id: "p2", name: "Kid 2" },
    { id: "p3", name: "Kid 3" },
    { id: "p4", name: "Kid 4" }
  ];

  // Co-op puts all players on side A
  const coop = SnowRules.createMatch({ mode: "coop", seats, seed: 101, clock: makeFakeClock() });
  assert.equal(coop.mode, "coop");
  assert.equal(coop.autoSteered, false);
  for (const s of seats) assert.equal(coop.sideOf(s.id), "A");

  // Versus splits 4 players 2v2, 3 players 2v1, 2 players 1v1
  const v4 = SnowRules.createMatch({ mode: "versus", seats, seed: 202, clock: makeFakeClock() });
  assert.equal(v4.mode, "versus");
  const countSide = (st, side) => st.seats.filter((s) => st.sideOf(s) === side).length;
  assert.equal(countSide(v4, "A"), 2);
  assert.equal(countSide(v4, "B"), 2);

  const v3 = SnowRules.createMatch({ mode: "versus", seats: seats.slice(0, 3), seed: 202, clock: makeFakeClock() });
  assert.equal(countSide(v3, "A"), 2);
  assert.equal(countSide(v3, "B"), 1);

  const v2 = SnowRules.createMatch({ mode: "versus", seats: seats.slice(0, 2), seed: 202, clock: makeFakeClock() });
  assert.equal(countSide(v2, "A"), 1);
  assert.equal(countSide(v2, "B"), 1);

  // Confirm multiple seeds actually shuffle teams
  const assignments = new Set();
  for (let seed = 1; seed <= 20; seed++) {
    const st = SnowRules.createMatch({ mode: "versus", seats, seed, clock: makeFakeClock() });
    assignments.add(JSON.stringify(st.sideMap));
  }
  assert.ok(assignments.size > 1, "expected seeded Fisher-Yates to vary team assignments");

  // Friendly labels only: no win/lose/enemy copy
  const textBlob = JSON.stringify([v4.sides, coop.sides, v4.modeNotice, coop.modeNotice]).toLowerCase();
  for (const banned of ["win", "lose", "loser", "defeat", "enemy", "victory"]) {
    assert.ok(!textBlob.includes(banned), `unexpected competitive word "${banned}" in ${textBlob}`);
  }
});

test("Calm Mode on any seat auto-steers Versus to Snow Pals Co-op neutrally", () => {
  const clock = makeFakeClock();
  const st = SnowRules.createMatch({
    mode: "versus",
    seats: [
      { id: "p1", name: "Kid 1", calmMode: false },
      { id: "p2", name: "Kid 2", calmMode: true }
    ],
    seed: 55,
    clock
  });
  assert.equal(st.mode, "coop");
  assert.equal(st.calm, true);
  assert.equal(st.autoSteered, true);
  assert.equal(st.modeNotice, "Snow Pals Co-op is starting!");
  assert.ok(!/calm|who|p2|kid 2|because/i.test(st.modeNotice), "notice must stay neutral");
  assert.equal(st.sideOf("p1"), "A");
  assert.equal(st.sideOf("p2"), "A");

  // Verify Calm foes never throw back and player hits don't reset streak
  SnowRules.finishBuild(st);
  SnowRules.startFight(st, 60, false);
  let foeThrows = 0;
  for (let i = 0; i < 200; i++) {
    clock.advance(100);
    const evs = SnowRules.step(st, 0.1, {});
    for (const ev of evs) if (ev.t === "throw" && ev.own === 1) foeThrows++;
  }
  assert.equal(foeThrows, 0, "calm mode buddies must never throw");

  st.streak = 2;
  const hitEvs = [];
  SnowRules.playerHit(st, st.px, 1.8, SnowRules.CONST.KID_Z, hitEvs);
  assert.equal(st.streak, 2, "calm mode keeps streak intact on player hit");
  assert.equal(st.snowyT, 0, "calm mode skips shakeOff timer");
});

test("build, pack, fortify, throw, block, hit, streak, mega, decoy, and bonus round parity", () => {
  const clock = makeFakeClock(0);
  const st = SnowRules.createMatch({ mode: "coop", round1Sec: 60, seed: 888, clock });

  // Build: pack all 14 blocks -> finishBuild upgrades 1 block to Ice
  const buildEvs = [];
  for (let i = 0; i < 14; i++) {
    assert.equal(SnowRules.packAt(st, SnowRules.CONST.BUILD_ORDER[i % 7], false, buildEvs), true);
  }
  assert.equal(st.blocksLeft, 0);
  assert.ok(buildEvs.some((e) => e.t === "buildAllPacked"));
  const extra = SnowRules.finishBuild(st, buildEvs);
  assert.equal(extra, 0);
  assert.equal(SnowRules.countIceBlocks(st), 1);

  // Start fight
  SnowRules.startFight(st, 60, false);
  st.ammo = 0;
  st.px = st.pxT = SnowRules.spotX(3);

  // Duck & pack ammo (0.6s per ball) until full (stop once ammo hits AMMO_MAX)
  let packEvents = 0;
  for (let i = 0; i < 120 && st.ammo < SnowRules.CONST.AMMO_MAX; i++) {
    clock.advance(50);
    const evs = SnowRules.step(st, 0.05, { duck: true });
    for (const e of evs) if (e.t === "pack" && e.kind === "ammo") packEvents++;
  }
  assert.equal(st.ammo, SnowRules.CONST.AMMO_MAX);
  assert.equal(packEvents, 6);

  // Continuing to duck at full ammo fortifies column after 1.15 s
  let fortified = false;
  for (let i = 0; i < 30; i++) {
    clock.advance(50);
    const evs = SnowRules.step(st, 0.05, { duck: true });
    if (evs.some((e) => e.t === "fortify" || e.t === "iceUpgrade")) fortified = true;
  }
  assert.equal(fortified, true);

  // Release duck and let duckAmt settle, then throw at an active foe
  for (let i = 0; i < 15; i++) { clock.advance(30); SnowRules.step(st, 0.03, { duck: false }); }
  const f0 = st.foes[0];
  f0.st = "up"; f0.y = SnowRules.CONST.UP_Y; f0.thrown = true; f0.wind = -1;
  clock.advance(50);
  const thrEvs = SnowRules.step(st, 0.05, {
    throwReq: true,
    aimWorld: { x: f0.x, y: 1.5, z: SnowRules.CONST.FOE_Z, foe: 0 }
  });
  assert.ok(thrEvs.some((e) => e.t === "throwStart"));
  assert.equal(st.ammo, SnowRules.CONST.AMMO_MAX - 1);
  assert.ok(Math.abs(st.cd - (SnowRules.CONST.COOL - 0.05)) < 1e-9, `expected cd 0.45, got ${st.cd}`);

  // Wait past throwQ (0.2s) so ball spawns
  let spawned = false;
  for (let i = 0; i < 10; i++) {
    clock.advance(40);
    const evs = SnowRules.step(st, 0.04, {});
    if (evs.some((e) => e.t === "throw" && e.own === 0)) spawned = true;
  }
  assert.equal(spawned, true);

  // 3-hit streak grants Mega Snowball
  const sEvs = [];
  SnowRules.onPlayerHitSuccess(st, false, 0, 1.5, SnowRules.CONST.FOE_Z, null, null, "hitFoe", sEvs);
  SnowRules.onPlayerHitSuccess(st, false, 0, 1.5, SnowRules.CONST.FOE_Z, null, null, "hitFoe", sEvs);
  assert.equal(st.megaReady, false);
  SnowRules.onPlayerHitSuccess(st, false, 0, 1.5, SnowRules.CONST.FOE_Z, null, null, "hitFoe", sEvs);
  assert.equal(st.megaReady, true);
  assert.ok(sEvs.some((e) => e.t === "megaReady" && e.reason === "streak"));

  // Block 5 snowballs grants Mega Snowball when guard reaches blocksPerMega
  const prevBlocked = st.blocked;
  st.megaReady = false;
  st.guard = 4;
  st.duckAmt = 1;
  st.ducking = true;
  // Clear existing balls so only our test ball triggers the block deterministically
  for (const ball of st.balls) ball.on = false;
  const b = st.balls[0];
  b.on = true; b.own = 1; b.mega = false;
  b.x0 = st.px; b.y0 = 1.0; b.z0 = SnowRules.CONST.WALL_Z - 0.8;
  b.vx = 0; b.vy = 0; b.vz = 10; b.t = 0;
  b.x = b.x0; b.y = b.y0; b.z = b.z0;
  clock.advance(100);
  const blkEvs = SnowRules.step(st, 0.1, { duck: true });
  assert.ok(blkEvs.some((e) => e.t === "block"));
  assert.ok(blkEvs.some((e) => e.t === "megaReady" && e.reason === "guard"));
  assert.equal(st.blocked, prevBlocked + 1);
  assert.equal(st.megaReady, true);

  // Decoy hit grants +2 bonus points
  const prevBonus = st.bonusPts;
  const dEvs = [];
  SnowRules.hitDecoy(st, st.decoy.x, 1.5, SnowRules.CONST.FOE_Z + 0.2, dEvs);
  assert.equal(st.bonusPts, prevBonus + 2);
  assert.equal(st.targetsHit, 1);
  assert.ok(dEvs.some((e) => e.t === "hitDecoy"));

  // Self-aim throw uses autoCool (0.9 s)
  st.cd = 0; st.throwQ = -1; st.snowyT = 0; st.ducking = false; st.duckAmt = 0; st.ammo = 3;
  SnowRules.requestThrow(st, true, null, []);
  assert.equal(st.cd, SnowRules.RULES.autoCool);

  // Bonus round parity via endQuiz
  const bSecs = SnowRules.endQuiz(st, 3, 5);
  assert.equal(bSecs, 72);
  assert.equal(st.bonusSecs, 72);
  assert.equal(st.ammo, SnowRules.CONST.AMMO_MAX);
  assert.equal(st.bonus, true);
  assert.ok(SnowRules.countIceBlocks(st) >= 3);
});

test("WaitGame pure simulation: single-input flip, catch, goofy puff bounce (no game over), dodge, reduceMotion", () => {
  const { createSim, stepSim, flipDirection, scoreOf } = WaitGame._sim;

  const sim = createSim({ seed: 46, mode: "catch", reduceMotion: false });
  assert.equal(sim.dir, 1);
  assert.equal(flipDirection(sim), -1);
  assert.equal(flipDirection(sim), 1);

  const startX = sim.playerX;
  stepSim(sim, 0.1, { flip: true });
  assert.equal(sim.dir, -1);
  assert.ok(sim.playerX < startX, "flip should immediately drift left");

  // Place a golden flake directly on catcher -> catches and increments score
  sim.items.push({ kind: "flake", x: sim.playerX, y: 0.84, vy: 0, r: 0.04, spin: 0, rot: 0, sway: 0, phase: 0, alive: true });
  const cEvs = stepSim(sim, 0.016, {});
  assert.ok(cEvs.some((e) => e.t === "catch"));
  assert.equal(scoreOf(sim), 1);

  // Place a goofy tumbling snow-puff on catcher -> comedic wobble bounce, NO game over, NO score loss
  sim.items.push({ kind: "puff", x: sim.playerX, y: 0.84, vy: 0, r: 0.05, spin: 0, rot: 0, sway: 0, phase: 0, alive: true });
  const pEvs = stepSim(sim, 0.016, {});
  assert.ok(pEvs.some((e) => e.t === "poof"));
  assert.ok(sim.wobbleT > 0, "should trigger wobble");
  assert.equal(scoreOf(sim), 1, "score must never drop on puff bounce");

  // Dodge mode counts puffs passing bottom
  const dodgeSim = createSim({ seed: 46, mode: "dodge", reduceMotion: false });
  dodgeSim.items.push({ kind: "puff", x: 0.1, y: 1.09, vy: 0.5, r: 0.05, spin: 0, rot: 0, sway: 0, phase: 0, alive: true });
  const dEvs = stepSim(dodgeSim, 0.05, {});
  assert.ok(dEvs.some((e) => e.t === "dodge"));
  assert.equal(scoreOf(dodgeSim), 1);

  // reduceMotion slows speed
  const rmSim = createSim({ seed: 46, mode: "catch", reduceMotion: true });
  assert.ok(rmSim.speed < sim.speed, "reduceMotion should drift slower");
  assert.equal(rmSim.reduceMotion, true);
});

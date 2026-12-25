/* Unit tests for SD.PetLife (js/core/pet_life.js): zero-DOM, zero-Three.js, zero-alloc state machine. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const FILE = new URL("../js/core/pet_life.js", import.meta.url);
const SOURCE = fs.readFileSync(FILE, "utf8");

const POSE_KEYS = [
  "state",
  "bounceY",
  "tiltZ",
  "headYaw",
  "headPitch",
  "spinY",
  "wagAmp",
  "scaleY",
  "emoteHint",
  "emitPuff",
  "quirkName",
  "quirkPhase",
  "bodyPitch",
  "wingFlap",
  "earPerk",
  "pawLift",
  "tailSweep",
  "scaleX"
];

function loadPetLife(extraSD) {
  const window = { SD: extraSD ? { ...extraSD } : {} };
  vm.runInNewContext(SOURCE, { window });
  return { PetLife: window.SD.PetLife, window };
}

function stepFrames(ctrl, count, dt, ctx) {
  let maxBounce = -Infinity;
  let minBounce = Infinity;
  let maxSpin = 0;
  let maxWag = 0;
  let maxAbsTilt = 0;
  let maxAbsYaw = 0;
  let puffCount = 0;
  let lastPose = ctrl.getPose();
  for (let i = 0; i < count; i++) {
    const p = ctrl.update(dt, typeof ctx === "function" ? ctx(i, (i + 1) * dt) : ctx);
    lastPose = p;
    if (p.bounceY > maxBounce) maxBounce = p.bounceY;
    if (p.bounceY < minBounce) minBounce = p.bounceY;
    if (Math.abs(p.spinY) > maxSpin) maxSpin = Math.abs(p.spinY);
    if (p.wagAmp > maxWag) maxWag = p.wagAmp;
    if (Math.abs(p.tiltZ) > maxAbsTilt) maxAbsTilt = Math.abs(p.tiltZ);
    if (Math.abs(p.headYaw) > maxAbsYaw) maxAbsYaw = Math.abs(p.headYaw);
    if (p.emitPuff) puffCount++;
  }
  return { maxBounce, minBounce, maxSpin, maxWag, maxAbsTilt, maxAbsYaw, puffCount, lastPose };
}

test("loads on window.SD with zero DOM/Three.js and exposes expected API", () => {
  const { PetLife } = loadPetLife();
  assert.ok(PetLife);
  assert.deepEqual(
    Object.values(PetLife.STATES).sort(),
    ["celebrate", "curious", "follow", "greet_peer", "peek", "quirk", "rest"]
  );
  assert.equal(PetLife.CONFIG.CURIOUS_RADIUS, 6.0);
  assert.equal(PetLife.CONFIG.PEER_RADIUS, 4.0);
  assert.equal(PetLife.CONFIG.REST_IDLE_SEC, 10.0);

  const ctrl = PetLife.create({ species: "husky" });
  const pose = ctrl.update(0.016, {});
  assert.deepEqual(Object.keys(pose).sort(), [...POSE_KEYS].sort());
});

test("zero-alloc contract: exact same pose object reference across 1000 updates and reset()", () => {
  const { PetLife } = loadPetLife();
  const ctrl = PetLife.create({ species: "fox" });
  const ref = ctrl.getPose();
  const ctx = { ownerX: 0, ownerZ: 0, ownerFacing: 0, ownerSpeed: 0, ownerMoving: false };

  for (let i = 0; i < 1000; i++) {
    if (i === 100) ctx.celebrate = "streak";
    else ctx.celebrate = false;
    ctx.ownerX = i * 0.05;
    ctx.ownerMoving = i < 400;
    ctx.ownerSpeed = i < 400 ? 3.5 : 0;
    const p = ctrl.update(0.016, ctx);
    assert.strictEqual(p, ref);
  }

  ctrl.reset();
  assert.strictEqual(ctrl.getPose(), ref);
  assert.strictEqual(ctrl.update(0.016, ctx), ref);
});

test("follow state: soft spring lag and speed-matched bounce without puff spam", () => {
  const { PetLife } = loadPetLife();
  const slow = PetLife.create({ species: "dog", seed: 0 });
  const fast = PetLife.create({ species: "dog", seed: 0 });

  // Snap both at origin.
  slow.update(0.016, { ownerX: 0, ownerZ: 0, ownerFacing: 0, ownerSpeed: 0, ownerMoving: false });
  fast.update(0.016, { ownerX: 0, ownerZ: 0, ownerFacing: 0, ownerSpeed: 0, ownerMoving: false });

  // Move owner forward: fast owner moves 5.2 u/s, slow owner moves 1.5 u/s.
  const slowStats = stepFrames(slow, 45, 0.04, (i, t) => ({
    ownerX: 0,
    ownerZ: t * 1.5,
    ownerFacing: 0,
    ownerSpeed: 1.5,
    ownerMoving: true
  }));
  const fastStats = stepFrames(fast, 45, 0.04, (i, t) => ({
    ownerX: 0,
    ownerZ: t * 5.2,
    ownerFacing: 0,
    ownerSpeed: 5.2,
    ownerMoving: true
  }));

  assert.equal(slowStats.lastPose.state, "follow");
  assert.equal(fastStats.lastPose.state, "follow");
  // Spring lags behind the moving owner target (ownerZ - backOff).
  const fastTargetZ = 45 * 0.04 * 5.2 - PetLife.CONFIG.SPRING_BACK_OFF;
  assert.ok(fast.springZ < fastTargetZ, "spring should lag behind fast moving owner");
  assert.ok(fast.springZ > 0, "spring should trail forward toward owner");
  assert.ok(fastStats.maxBounce > slowStats.maxBounce, "faster speed should yield higher bounce");
  assert.equal(slowStats.puffCount, 0);
  assert.equal(fastStats.puffCount, 0);
});

test("curious state: triggers within 6u (not beyond 6u), tilts head toward prop, and sniffs", () => {
  const { PetLife } = loadPetLife();
  const far = PetLife.create({ species: "cat", seed: 0 });
  far.update(0.05, { ownerX: 0, ownerZ: 0, petX: 0, petZ: 0, interestX: 6.2, interestZ: 0 });
  assert.equal(far.getState(), "follow");

  const near = PetLife.create({ species: "cat", seed: 0 });
  const stats = stepFrames(near, 30, 0.05, {
    ownerX: 0,
    ownerZ: 0,
    ownerFacing: 0,
    ownerMoving: false,
    petX: 0,
    petZ: 0,
    interests: [
      { x: 9.0, z: 0, kind: "porch" },
      { x: 4.5, z: 2.0, kind: "snowman" }
    ]
  });

  assert.equal(stats.lastPose.state, "curious");
  assert.equal(stats.lastPose.emoteHint, "tilt");
  assert.ok(stats.maxAbsTilt > 0.15, "curious should tilt head");
  assert.ok(stats.maxAbsYaw > 0.2, "curious should turn head toward prop");
  assert.ok(stats.lastPose.headPitch < 0, "curious should pitch downward to sniff");
  assert.equal(stats.puffCount, 1, "curious should emit one sniff puff");
});

test("greet_peer state: triggers within 4u (not beyond 4u) with happy hop and wag", () => {
  const { PetLife } = loadPetLife();
  const far = PetLife.create({ species: "bunny", seed: 0 });
  far.update(0.05, { ownerX: 0, ownerZ: 0, petX: 0, petZ: 0, peerX: 4.2, peerZ: 0 });
  assert.equal(far.getState(), "follow");

  const near = PetLife.create({ species: "bunny", seed: 0 });
  const stats = stepFrames(near, 16, 0.05, {
    ownerX: 0,
    ownerZ: 0,
    ownerFacing: 0,
    ownerMoving: false,
    petX: 0,
    petZ: 0,
    peers: [
      { x: 7.0, z: 0 },
      { x: -2.8, z: 1.5 }
    ]
  });

  assert.equal(stats.lastPose.state, "greet_peer");
  assert.equal(stats.lastPose.emoteHint, "wave");
  assert.ok(stats.maxBounce > 0.12, "greet_peer should hop");
  assert.ok(stats.maxWag > 0.55, "greet_peer should wag enthusiastically");
  assert.ok(stats.lastPose.headYaw < -0.2, "greet_peer should look toward peer on -X side");
  assert.equal(stats.puffCount, 1, "greet_peer should emit a single puff pulse");
});

test("celebrate state: spin, hop, heart hint, and puff burst for right_answer, streak, and gift", () => {
  const { PetLife } = loadPetLife();
  for (const kind of ["right_answer", "streak", "gift"]) {
    const ctrl = PetLife.create({ species: "penguin", seed: 0 });
    assert.equal(ctrl.celebrate(kind), true);
    const stats = stepFrames(ctrl, 24, 0.05, { ownerX: 0, ownerZ: 0, ownerMoving: false });
    assert.equal(stats.lastPose.state, "celebrate");
    assert.equal(stats.lastPose.emoteHint, "heart");
    assert.ok(stats.maxSpin > Math.PI, `${kind} should spin`);
    assert.ok(stats.maxBounce > 0.2, `${kind} should hop`);
    assert.equal(stats.puffCount, 1, `${kind} should emit one burst puff`);
  }

  // Also test ctx.celebrate trigger path.
  const viaCtx = PetLife.create({ species: "reindeer", seed: 0 });
  const p = viaCtx.update(0.05, { ownerX: 0, ownerZ: 0, celebrate: true });
  assert.equal(p.state, "celebrate");
  assert.equal(p.emoteHint, "heart");
  assert.equal(p.emitPuff, true);
  assert.equal(viaCtx.update(0.05, { ownerX: 0, ownerZ: 0 }).emitPuff, false, "puff must be one-shot");
});

test("rest state: waits until >10s owner idle, curls & breathes, wakes gently on move", () => {
  const { PetLife } = loadPetLife();
  const ctrl = PetLife.create({ species: "husky", seed: 0 });

  // At exactly 10.0s idle, must not rest yet.
  const atTen = ctrl.update(0.05, { ownerX: 0, ownerZ: 0, ownerMoving: false, ownerIdleSec: 10.0 });
  assert.notEqual(atTen.state, "rest");

  // Accumulated idle time > 10s triggers rest naturally (use exact binary dt=0.0625 so 160*0.0625 === 10.0).
  const acc = PetLife.create({ species: "husky", seed: 0 });
  stepFrames(acc, 160, 0.0625, { ownerX: 0, ownerZ: 0, ownerMoving: false }); // exactly 10.0s
  assert.notEqual(acc.getState(), "rest");
  stepFrames(acc, 8, 0.0625, { ownerX: 0, ownerZ: 0, ownerMoving: false }); // 10.5s
  assert.equal(acc.getState(), "rest");

  const restStats = stepFrames(acc, 80, 0.05, { ownerX: 0, ownerZ: 0, ownerMoving: false });
  assert.equal(restStats.lastPose.state, "rest");
  assert.equal(restStats.lastPose.emoteHint, "rest");
  assert.ok(restStats.minBounce < -0.02, "ground pet should settle gently downward in rest");
  const curScale = restStats.lastPose.scaleY;
  const moreRest = stepFrames(acc, 40, 0.05, { ownerX: 0, ownerZ: 0, ownerMoving: false });
  assert.notEqual(moreRest.lastPose.scaleY, curScale, "rest should breathe slowly");

  // Waking gently on move: transitions to follow without instantly popping bounceY to full walk height.
  const wakeFirst = acc.update(0.04, { ownerX: 0, ownerZ: 0.2, ownerSpeed: 4.0, ownerMoving: true });
  assert.equal(wakeFirst.state, "follow");
  assert.ok(wakeFirst.bounceY < 0.02, "wake should ease smoothly instead of snapping upward");

  // Flying species rests more softly than ground species.
  const owl = PetLife.create({ species: "owl", seed: 0 });
  const owlRest = stepFrames(owl, 20, 0.05, { ownerX: 0, ownerZ: 0, ownerMoving: false, ownerIdleSec: 15 });
  assert.equal(owlRest.lastPose.state, "rest");
  assert.ok(owlRest.minBounce > restStats.minBounce, "flying pet should hover-rest above ground curl");
});

test("peek state: looks curiously at owner camera while idle and exits on move", () => {
  const { PetLife } = loadPetLife();
  const ctrl = PetLife.create({ species: "bear", seed: 0 });
  // Trigger peek via ownerIdleSec between PEEK_IDLE_SEC and REST_IDLE_SEC.
  const stats = stepFrames(ctrl, 12, 0.05, {
    ownerX: 0,
    ownerZ: 0,
    ownerFacing: 0,
    ownerMoving: false,
    ownerIdleSec: 4.0,
    petX: 0,
    petZ: 0,
    cameraX: 2.0,
    cameraY: 2.4,
    cameraZ: 4.0
  });

  assert.equal(stats.lastPose.state, "peek");
  assert.equal(stats.lastPose.emoteHint, "peek");
  assert.ok(stats.lastPose.headYaw > 0.15, "peek should turn head yaw toward camera");
  assert.ok(stats.lastPose.headPitch > 0.1, "peek should pitch head up toward elevated camera");

  const wake = ctrl.update(0.05, { ownerX: 0, ownerZ: 0.3, ownerSpeed: 3.0, ownerMoving: true });
  assert.equal(wake.state, "follow");
});

test("cooldowns prevent jitter and reaction spam", () => {
  const { PetLife } = loadPetLife();

  // Celebrate spam blocked while active and during cooldown.
  const c = PetLife.create({ species: "yeti", seed: 0 });
  assert.equal(c.celebrate("right_answer"), true);
  c.update(0.05, { ownerX: 0, ownerZ: 0 });
  assert.equal(c.getState(), "celebrate");
  assert.equal(c.celebrate("gift"), false, "ignored while already celebrating");

  // Finish celebrate (~1.4s).
  stepFrames(c, 32, 0.05, { ownerX: 0, ownerZ: 0 });
  assert.equal(c.getState(), "follow");
  assert.equal(c.celebrate("streak"), false, "ignored during celebrate cooldown");

  // Wait out cooldown (1.8s) and verify celebrate works again.
  stepFrames(c, 40, 0.05, { ownerX: 0, ownerZ: 0 });
  assert.equal(c.celebrate("streak"), true);

  // Peer standing continuously within 4u only greets once until greet cooldown expires.
  const p = PetLife.create({ species: "dog", seed: 0 });
  const peerCtx = { ownerX: 0, ownerZ: 0, petX: 0, petZ: 0, peerX: 2.0, peerZ: 0 };
  let greetEntries = 0;
  let prevState = p.getState();
  for (let i = 0; i < 120; i++) { // 6.0s total (1.25s greet + 4.75s cooldown)
    const pose = p.update(0.05, peerCtx);
    if (pose.state === "greet_peer" && prevState !== "greet_peer") greetEntries++;
    prevState = pose.state;
  }
  assert.equal(greetEntries, 1, "peer standing nearby should not spam greet_peer");
});

test("setReduceMotion and setCalm strictly suppress hops, spins, and bursts", () => {
  const { PetLife } = loadPetLife();

  for (const mode of ["reduceMotion", "calm"]) {
    const ctrl = PetLife.create({ species: "fox", seed: 0 });
    if (mode === "reduceMotion") ctrl.setReduceMotion(true);
    else ctrl.setCalm(true);

    ctrl.celebrate("gift");
    const stats = stepFrames(ctrl, 30, 0.05, {
      ownerX: 0,
      ownerZ: 0,
      ownerMoving: false,
      peerX: 1.5,
      peerZ: 0
    });
    assert.equal(stats.maxBounce, 0, `${mode} must flatten bounceY`);
    assert.equal(stats.minBounce, 0, `${mode} must flatten negative bounceY`);
    assert.equal(stats.maxSpin, 0, `${mode} must suppress spinY`);
    assert.equal(stats.puffCount, 0, `${mode} must suppress emitPuff`);
    assert.equal(stats.lastPose.emoteHint, "", `${mode} must suppress burst emoteHint`);
    assert.ok(stats.maxWag <= 0.120001, `${mode} must keep wag calm`);
    assert.ok(stats.lastPose.scaleY >= 0.9849 && stats.lastPose.scaleY <= 1.0151, `${mode} must flatten scaleY`);

    // Turning off the single flag restores lively celebrate motion.
    if (mode === "reduceMotion") ctrl.setReduceMotion(false);
    else ctrl.setCalm(false);
    stepFrames(ctrl, 50, 0.05, { ownerX: 0, ownerZ: 0 });
    ctrl.celebrate("right_answer");
    const live = stepFrames(ctrl, 20, 0.05, { ownerX: 0, ownerZ: 0 });
    assert.ok(live.maxSpin > 1.0 && live.maxBounce > 0.1 && live.puffCount === 1);
  }

  // Module-level override affects pets without per-pet override, and one flag stays active when the other clears.
  const mod = PetLife.create({ species: "cat", seed: 0 });
  PetLife.setReduceMotion(true);
  PetLife.setCalm(true);
  mod.celebrate("streak");
  let s = stepFrames(mod, 12, 0.05, { ownerX: 0, ownerZ: 0 });
  assert.equal(s.maxSpin, 0);
  assert.equal(s.puffCount, 0);

  PetLife.setReduceMotion(false); // calm is still true
  s = stepFrames(mod, 12, 0.05, { ownerX: 0, ownerZ: 0 });
  assert.equal(s.maxSpin, 0);
  assert.equal(s.puffCount, 0);

  PetLife.setCalm(false);
});

test("multi-pet independence: separate states, cooldowns, suppression, and seeds", () => {
  const { PetLife } = loadPetLife();
  const a = PetLife.create({ species: "penguin" });
  const b = PetLife.create({ species: "owl" });
  assert.notEqual(a.seed, b.seed);

  a.setReduceMotion(true);
  a.celebrate("right_answer");
  b.celebrate("gift");

  const sa = stepFrames(a, 14, 0.05, { ownerX: 0, ownerZ: 0 });
  const sb = stepFrames(b, 14, 0.05, { ownerX: 50, ownerZ: 50 });

  assert.equal(sa.maxSpin, 0);
  assert.equal(sa.puffCount, 0);
  assert.ok(sb.maxSpin > 1.0, "pet B must not be affected by pet A reduceMotion");
  assert.equal(sb.puffCount, 1);
  assert.notEqual(a.getPose(), b.getPose());
  assert.ok(b.springX > 40 && a.springX < 5, "pets track independent spring positions");
});

test("reset() clears state, cooldowns, and spring lag while preserving pose ref & accessibility", () => {
  const { PetLife } = loadPetLife();
  const ctrl = PetLife.create({ species: "husky", seed: 0 });
  const ref = ctrl.getPose();
  ctrl.setCalm(true);
  ctrl.celebrate("gift");
  stepFrames(ctrl, 35, 0.05, { ownerX: 10, ownerZ: 20, ownerMoving: true, ownerSpeed: 4.5 });
  assert.equal(ctrl.getState(), "follow");
  assert.equal(ctrl.celebrate("streak"), false, "on cooldown before reset");

  ctrl.reset();
  assert.strictEqual(ctrl.getPose(), ref);
  assert.equal(ctrl.getState(), "follow");
  assert.equal(ctrl.springX, 0);
  assert.equal(ctrl.springZ, 0);
  assert.equal(ctrl.getPose().bounceY, 0);
  assert.equal(ctrl.getPose().spinY, 0);
  assert.equal(ctrl.getPose().scaleY, 1);
  assert.equal(ctrl.getPose().emitPuff, false);
  assert.equal(ctrl.celebrate("streak"), true, "cooldown cleared by reset()");

  const calmStats = stepFrames(ctrl, 12, 0.05, { ownerX: 0, ownerZ: 0 });
  assert.equal(calmStats.maxSpin, 0, "calm preference must survive reset()");
  assert.equal(calmStats.puffCount, 0, "calm preference must survive reset()");
});

test("teleport only happens off-screen at TELEPORT_DIST (wider leash on-screen) and emits snow puff (P2-3)", () => {
  const { PetLife } = loadPetLife();
  assert.equal(PetLife.CONFIG.TELEPORT_DIST, 12.0);
  assert.ok(PetLife.CONFIG.ON_SCREEN_TELEPORT_DIST > PetLife.CONFIG.TELEPORT_DIST);

  // Initial placement must NOT emit a teleport puff.
  const ctrl = PetLife.create({ species: "husky", seed: 0 });
  const initPose = ctrl.update(0.05, { ownerX: 0, ownerZ: 0, ownerFacing: 0, petOnScreen: false });
  assert.equal(initPose.emitPuff, false);

  // On-screen jump of 20u (> 12u but <= ON_SCREEN_TELEPORT_DIST) must NOT teleport or emit puff.
  const onScreenPose = ctrl.update(0.05, { ownerX: 20, ownerZ: 0, ownerFacing: 0, petOnScreen: true });
  assert.equal(onScreenPose.emitPuff, false);
  const expectedGoalX = 20 + PetLife.CONFIG.SPRING_SIDE_OFF;
  assert.ok(ctrl.springX < expectedGoalX - 1.0, "on-screen pet should not hard-teleport at 20u");

  // Off-screen jump > 12u snaps behind owner AND emits a snow puff.
  const offScreenPose = ctrl.update(0.05, { ownerX: 40, ownerZ: 0, ownerFacing: 0, petOnScreen: false });
  assert.equal(offScreenPose.emitPuff, true);
  assert.ok(Math.abs(ctrl.springX - (40 + PetLife.CONFIG.SPRING_SIDE_OFF)) < 1e-6);

  // One-shot puff clears on next frame.
  assert.equal(ctrl.update(0.05, { ownerX: 40, ownerZ: 0, ownerFacing: 0, petOnScreen: true }).emitPuff, false);

  // Even on-screen, an extreme map warp (> ON_SCREEN_TELEPORT_DIST) teleports with a puff.
  const warpPose = ctrl.update(0.05, { ownerX: 120, ownerZ: 0, ownerFacing: 0, petOnScreen: true });
  assert.equal(warpPose.emitPuff, true);
  assert.ok(Math.abs(ctrl.springX - (120 + PetLife.CONFIG.SPRING_SIDE_OFF)) < 1e-6);

  // Suppressed (calm) mode never emits a teleport puff.
  ctrl.setCalm(true);
  const calmWarp = ctrl.update(0.05, { ownerX: 160, ownerZ: 0, ownerFacing: 0, petOnScreen: false });
  assert.equal(calmWarp.emitPuff, false);
});

test("edge cases: species none, zero/negative/NaN/huge dt, missing ctx, and zero distance", () => {
  const { PetLife } = loadPetLife();
  const none = PetLife.create({ species: "none" });
  none.celebrate("gift");
  const np = none.update(0.05, { ownerX: 5, ownerZ: 5, peerDist: 1, interestDist: 1 });
  assert.equal(np.state, "follow");
  assert.equal(np.emitPuff, false);

  const ctrl = PetLife.create({ species: "cardinal", seed: 0 });
  assert.equal(Number.isNaN(ctrl.update(0, undefined).bounceY), false);
  assert.equal(Number.isNaN(ctrl.update(-1, null).bounceY), false);
  assert.equal(Number.isNaN(ctrl.update(NaN, {}).bounceY), false);
  assert.equal(Number.isNaN(ctrl.update(99, { ownerX: 0, ownerZ: 0, petX: 0, petZ: 0, peerX: 0, peerZ: 0 }).headYaw), false);
});

const EXPECTED_SPECIES_QUIRKS = {
  fox: ["snow_pounce", "tail_wrap", "ear_radar"],
  husky: ["mini_howl", "play_bow", "snow_shake"],
  owl: ["head_swivel", "feather_puff", "wing_stretch"],
  penguin: ["belly_slide_hop", "flipper_applause", "sky_peep"],
  cat: ["paw_groom", "big_stretch", "tail_swish_pounce"],
  dog: ["tail_chase", "scratch_ear", "happy_pant_hop"],
  bunny: ["binky_hop", "nose_twitch_stand", "ear_flop"],
  bear: ["standing_wave", "honey_sniff", "cozy_lumber_stretch"],
  reindeer: ["antler_prance", "snow_paw", "bell_jingle_nod"],
  yeti: ["gentle_chest_drum", "snowball_juggle_hop", "big_shy_peek"],
  cardinal: ["song_trill", "twig_hop_spin", "wing_flutter_hover"],
  snowman: ["hat_tip", "jiggle_shimmy", "carrot_peek"]
};

const NUMERIC_POSE_KEYS = [
  "bounceY", "tiltZ", "headYaw", "headPitch", "spinY", "wagAmp", "scaleY",
  "quirkPhase", "bodyPitch", "wingFlap", "earPerk", "pawLift", "tailSweep", "scaleX"
];

function assertFinitePose(pose, label) {
  for (const k of NUMERIC_POSE_KEYS) {
    assert.equal(Number.isFinite(pose[k]), true, `${label}: ${k} must be finite (got ${pose[k]})`);
  }
}

test("SPECIES_QUIRKS exposes all 12 species with 3 exact distinct quirks each (36 total)", () => {
  const { PetLife } = loadPetLife();
  assert.ok(PetLife.SPECIES_QUIRKS, "SPECIES_QUIRKS must be exposed");
  const species = Object.keys(PetLife.SPECIES_QUIRKS).sort();
  assert.deepEqual(species, Object.keys(EXPECTED_SPECIES_QUIRKS).sort());

  const allQuirks = new Set();
  for (const [sp, expected] of Object.entries(EXPECTED_SPECIES_QUIRKS)) {
    assert.deepEqual([...PetLife.SPECIES_QUIRKS[sp]], expected, `${sp} quirks must match exact list`);
    assert.equal(new Set(PetLife.SPECIES_QUIRKS[sp]).size, 3, `${sp} must have 3 distinct quirks`);
    for (const q of expected) allQuirks.add(q);
  }
  assert.equal(allQuirks.size, 36, "all 36 quirk names across 12 species must be unique");
});

test("idle quirks trigger deterministically via per-pet PRNG without back-to-back repeats across all 12 species", () => {
  const { PetLife } = loadPetLife();
  const ctx = { ownerX: 0, ownerZ: 0, ownerFacing: 0, ownerMoving: false, ownerSpeed: 0 };

  for (const [sp, expected] of Object.entries(EXPECTED_SPECIES_QUIRKS)) {
    const a = PetLife.create({ species: sp, seed: 1.2345 });
    const b = PetLife.create({ species: sp, seed: 1.2345 });
    const refA = a.getPose();
    const seqA = [];
    const seqB = [];
    let prevStateA = a.getState();
    let prevStateB = b.getState();

    // Simulate 180 seconds of idle at 20 Hz (3600 frames) with zero allocations.
    for (let i = 0; i < 3600; i++) {
      const pa = a.update(0.05, ctx);
      const pb = b.update(0.05, ctx);
      assert.strictEqual(pa, refA, `${sp}: pose object must be reused with zero allocations`);
      assertFinitePose(pa, `${sp}@${i}`);
      if (pa.state === "quirk" && prevStateA !== "quirk") seqA.push(pa.quirkName);
      if (pb.state === "quirk" && prevStateB !== "quirk") seqB.push(pb.quirkName);
      prevStateA = pa.state;
      prevStateB = pb.state;
    }

    assert.ok(seqA.length >= 6, `${sp}: expected multiple idle quirks over 180s (got ${seqA.length})`);
    assert.deepEqual(seqA, seqB, `${sp}: same seed must produce identical deterministic quirk sequence`);
    for (let i = 0; i < seqA.length; i++) {
      assert.ok(expected.includes(seqA[i]), `${sp}: unexpected quirk ${seqA[i]}`);
      if (i > 0) assert.notEqual(seqA[i], seqA[i - 1], `${sp}: must never repeat the same quirk back-to-back`);
    }
    assert.equal(new Set(seqA).size, 3, `${sp}: all 3 quirks should surface over idle session`);
  }
});

test("every single one of the 36 quirks animates cleanly, emits zero NaN/Infinity, and resets channels when inactive", () => {
  const { PetLife } = loadPetLife();
  const idleCtx = { ownerX: 0, ownerZ: 0, ownerFacing: 0, ownerMoving: false, ownerSpeed: 0 };
  const moveCtx = { ownerX: 0, ownerZ: 0, ownerFacing: 0, ownerMoving: true, ownerSpeed: 3.6 };

  for (const [sp, quirks] of Object.entries(EXPECTED_SPECIES_QUIRKS)) {
    for (const qName of quirks) {
      const ctrl = PetLife.create({ species: sp, seed: 0.5 });
      const ref = ctrl.getPose();
      assert.equal(ctrl.triggerQuirk(qName), true, `${sp}.${qName} should trigger`);

      let sawQuirk = false;
      let maxMotion = 0;
      let maxPhase = 0;
      for (let i = 0; i < 60; i++) {
        const p = ctrl.update(0.05, idleCtx);
        assert.strictEqual(p, ref);
        assertFinitePose(p, `${sp}.${qName}@${i}`);
        if (p.state === "quirk") {
          sawQuirk = true;
          assert.equal(p.quirkName, qName);
          if (p.quirkPhase > maxPhase) maxPhase = p.quirkPhase;
          const m = Math.abs(p.bounceY) + Math.abs(p.bodyPitch) + Math.abs(p.wingFlap) +
            Math.abs(p.earPerk) + Math.abs(p.pawLift) + Math.abs(p.tailSweep) +
            Math.abs(p.headYaw) + Math.abs(p.headPitch) + Math.abs(p.tiltZ) +
            Math.abs(p.spinY) + Math.abs(p.scaleX - 1) + Math.abs(p.scaleY - 1);
          if (m > maxMotion) maxMotion = m;
        }
      }
      assert.equal(sawQuirk, true, `${sp}.${qName} must enter quirk state`);
      assert.ok(maxPhase > 0.7, `${sp}.${qName} must advance quirkPhase`);
      assert.ok(maxMotion > 0.25, `${sp}.${qName} must produce clear visible motion (got ${maxMotion})`);

      // Move owner to verify quirk channels cleanly settle back to 0 / scaleX=1 when inactive.
      let settled = ctrl.getPose();
      for (let i = 0; i < 30; i++) {
        moveCtx.ownerZ = i * 0.18;
        settled = ctrl.update(0.05, moveCtx);
        assertFinitePose(settled, `${sp}.${qName}:move@${i}`);
      }
      assert.equal(settled.state, "follow");
      assert.equal(settled.quirkName, "");
      assert.equal(settled.quirkPhase, 0);
      assert.ok(Math.abs(settled.bodyPitch) < 0.01);
      assert.ok(Math.abs(settled.wingFlap) < 0.01);
      assert.ok(Math.abs(settled.earPerk) < 0.01);
      assert.ok(Math.abs(settled.pawLift) < 0.01);
      assert.ok(Math.abs(settled.tailSweep) < 0.01);
      assert.ok(Math.abs(settled.scaleX - 1) < 0.01);
    }
  }
});

test("quirks obey reduceMotion and calm modes (muted/suppressed and never fire)", () => {
  const { PetLife } = loadPetLife();
  const idleCtx = { ownerX: 0, ownerZ: 0, ownerFacing: 0, ownerMoving: false, ownerSpeed: 0 };

  for (const mode of ["reduceMotion", "calm"]) {
    const ctrl = PetLife.create({ species: "fox", seed: 0.42 });
    if (mode === "reduceMotion") ctrl.setReduceMotion(true);
    else ctrl.setCalm(true);

    assert.equal(ctrl.triggerQuirk("snow_pounce"), false, `${mode} must reject manual quirk trigger`);
    for (let i = 0; i < 400; i++) {
      const p = ctrl.update(0.05, idleCtx);
      assert.notEqual(p.state, "quirk", `${mode} must suppress idle quirks`);
      assert.equal(p.quirkName, "");
      assert.equal(p.quirkPhase, 0);
      assert.equal(p.bodyPitch, 0);
      assert.equal(p.wingFlap, 0);
      assert.equal(p.earPerk, 0);
      assert.equal(p.pawLift, 0);
      assert.equal(p.tailSweep, 0);
      assert.equal(p.scaleX, 1);
    }

    // Enabling mode mid-quirk immediately flattens and cancels the quirk.
    const live = PetLife.create({ species: "bunny", seed: 0.42 });
    live.triggerQuirk("binky_hop");
    live.update(0.05, idleCtx);
    live.update(0.05, idleCtx);
    assert.equal(live.getState(), "quirk");
    if (mode === "reduceMotion") live.setReduceMotion(true);
    else live.setCalm(true);
    assert.notEqual(live.getState(), "quirk");
    assert.equal(live.getPose().quirkName, "");
    assert.equal(live.getPose().scaleX, 1);
    assert.equal(live.getPose().pawLift, 0);
  }
});

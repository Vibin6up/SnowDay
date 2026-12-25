/* Unit tests for js/core/snow_physics.js (SD.SnowPhysics):
   ring-buffer wrap/fade/zero-alloc, distance gating, slope banking math,
   carve momentum across all 4 surfaces, packRadius curve, low/lite quality cap, and reset(). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = fs.readFileSync(path.join(ROOT, "js/core/snow_physics.js"), "utf8");

function loadSnowPhysics() {
  const win = { SD: {} };
  win.window = win;
  vm.createContext(win);
  vm.runInContext(SRC, win);
  return win.SD.SnowPhysics;
}

const approx = (actual, expected, eps = 1e-6, msg) => {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `${msg ? msg + ": " : ""}expected ${expected}, got ${actual} (diff ${Math.abs(actual - expected)})`
  );
};

test("exposes SD.SnowPhysics with zero DOM or Three.js dependencies", () => {
  const SP = loadSnowPhysics();
  assert.equal(typeof SP, "object");
  assert.equal(SP.DEFAULT_MAX_MARKS, 160);
  assert.equal(SP.getMaxMarks(), 160);
  assert.equal(SP.getCapacity(), 160);
  assert.equal(SP.getCount(), 0);
  assert.equal(SP.getActiveCount(), 0);
});

test("ring buffer gates idle stamping, supports 3 kinds, wraps at 160, and allocates zero new slots", () => {
  const SP = loadSnowPhysics();

  // Capture preallocated slot object references before any stamping.
  const refs = [];
  for (let i = 0; i < 160; i++) refs.push(SP.getSlot(i));

  // Idle standing at the same spot never spams.
  assert.equal(SP.stamp(10, 20, 0, 0, "footprint"), true);
  assert.equal(SP.stamp(10, 20, 0, 0, "footprint"), false);
  assert.equal(SP.stamp(10.2, 20.1, 0, 0, "footprint"), false); // < default 0.55m
  assert.equal(SP.getCount(), 1);
  assert.equal(SP.getMark(0).side, -1);

  // Moving past minDist alternates left/right footprints.
  assert.equal(SP.stamp(11, 20, 0, 0, "footprint"), true);
  assert.equal(SP.getMark(1).side, 1);

  // Sled and snowball trails gate independently from footprints.
  assert.equal(SP.stamp(11, 20, 0, 0.3, "sled"), true);
  assert.equal(SP.stamp(11, 20, 0, 0.3, "sled"), false);
  assert.equal(SP.stamp(11, 20, 0, 0.1, "snowball"), true);
  assert.equal(SP.stamp(11, 20, 0, 0.1, "snowball"), false);
  assert.equal(SP.getCount(), 4);

  // Stamp well past capacity (220 distinct footprint stamps total) and verify wrap order.
  SP.reset();
  for (let i = 0; i < 220; i++) {
    assert.equal(SP.stamp(i, 0, i * 0.01, 0, "footprint"), true);
  }
  assert.equal(SP.getCount(), 160);
  assert.equal(SP.getActiveCount(), 160);
  assert.equal(SP.getMark(0).x, 60, "oldest surviving mark should be #60 after 220 stamps");
  assert.equal(SP.getMark(159).x, 219, "newest mark should be #219");
  assert.equal(SP.getMark(160), null);
  assert.equal(SP.getMark(-1), null);

  // Zero-alloc check: every pool slot identity is unchanged across wrap and update ticks.
  for (let t = 0; t < 200; t++) SP.update(0.016);
  for (let i = 0; i < 160; i++) {
    assert.equal(SP.getSlot(i), refs[i], `slot ${i} identity must remain preallocated`);
  }
});

test("linear age fade progresses smoothly and expires cleanly", () => {
  const SP = loadSnowPhysics();
  assert.equal(SP.stamp(0, 0, 0, 0, "sled", 0.8, 0.9, 10, "snow"), true);
  approx(SP.getMark(0).alpha, 1);

  SP.update(2.5);
  approx(SP.getMark(0).age, 2.5);
  approx(SP.getMark(0).alpha, 0.75);
  assert.equal(SP.getActiveCount(), 1);

  SP.update(2.5);
  approx(SP.getMark(0).alpha, 0.5);

  // Non-positive or NaN dt is safely ignored.
  SP.update(0);
  SP.update(-5);
  SP.update(Number.NaN);
  approx(SP.getMark(0).alpha, 0.5);

  SP.update(5);
  assert.equal(SP.getActiveCount(), 0);
  assert.equal(SP.getCount(), 0);
});

test("slopeBank returns reusable { pitch, roll, normalY } with exact Three.js right-handed math", () => {
  const SP = loadSnowPhysics();

  const flat = SP.slopeBank(2, 2, 2, 2, 1);
  approx(flat.pitch, 0);
  approx(flat.roll, 0);
  approx(flat.normalY, 1);

  // Same object reference reused across calls (zero GC).
  const hillZ = SP.slopeBank(0, 0, 0, 2, 1); // dhdz = (2 - 0) / (2 * 1) = 1 (45 deg uphill toward +Z)
  assert.equal(hillZ, flat, "slopeBank must reuse its output object by default");
  approx(hillZ.pitch, -Math.PI / 4, 1e-6, "rising +Z tilts nose up (negative pitch)");
  approx(hillZ.roll, 0);
  approx(hillZ.normalY, Math.SQRT1_2, 1e-6);

  const hillX = SP.slopeBank(0, 2, 0, 0, 1); // dhdx = 1 (45 deg uphill toward +X)
  approx(hillX.pitch, 0);
  approx(hillX.roll, Math.PI / 4, 1e-6, "rising +X tilts right side up (positive roll)");
  approx(hillX.normalY, Math.SQRT1_2, 1e-6);

  // Extreme cliff clamps pitch and roll safely, normalY stays in (0, 1].
  const cliff = SP.slopeBank(0, 1000, 1000, 0, 0.5);
  assert.ok(cliff.pitch > 0 && cliff.pitch <= 0.9);
  assert.ok(cliff.roll > 0 && cliff.roll <= 0.9);
  assert.ok(cliff.normalY > 0 && cliff.normalY < 1);
  assert.ok(Number.isFinite(cliff.pitch) && Number.isFinite(cliff.roll) && Number.isFinite(cliff.normalY));
});

test("carveStep differentiates snow, ice, wood, and stone with clamp stability", () => {
  const SP = loadSnowPhysics();
  const surfaces = ["snow", "ice", "wood", "stone"];

  // 1) Coasting deceleration from speed=12 to targetSpeed=0 over 0.5s.
  const coast = {};
  for (const s of surfaces) {
    const st = { speed: 12, turnRate: 0, heading: 0, drift: 0, lean: 0, vx: 0, vz: 0 };
    for (let i = 0; i < 30; i++) SP.carveStep(st, 0, 0, 1 / 60, s);
    coast[s] = st.speed;
  }
  assert.ok(coast.ice > coast.snow, `ice (${coast.ice}) should glide longer than snow (${coast.snow})`);
  assert.ok(coast.snow > coast.wood, `snow (${coast.snow}) should coast longer than wood (${coast.wood})`);
  assert.ok(coast.wood > coast.stone, `wood (${coast.wood}) should coast longer than stone (${coast.stone})`);

  // 2) Turn crispness and drift across all 4 surfaces during a carve.
  const turn = {};
  for (const s of surfaces) {
    const st = { speed: 10, turnRate: 0, heading: 0, drift: 0, lean: 0, vx: 0, vz: 0 };
    for (let i = 0; i < 15; i++) SP.carveStep(st, 1, 10, 1 / 60, s);
    turn[s] = { ...st };
  }
  assert.ok(turn.ice.drift > turn.snow.drift, "ice should drift wider than snow");
  assert.ok(turn.snow.drift > turn.wood.drift, "snow should drift more than wood");
  assert.ok(turn.wood.drift > turn.stone.drift, "wood should drift slightly more than stone");
  assert.ok(turn.stone.turnRate > turn.wood.turnRate, "stone should turn crispest");
  assert.ok(turn.wood.turnRate > turn.snow.turnRate, "wood should turn crisper than snow");
  assert.ok(turn.snow.turnRate > turn.ice.turnRate, "snow should grip more than ice");

  // 3) Same state object returned (zero allocation) & extreme inputs stay finite and clamped.
  const wild = { speed: Number.NaN, turnRate: 999, heading: 0, drift: -999, lean: 99, vx: 0, vz: 0 };
  const ret = SP.carveStep(wild, 50, 9999, 10, "ice");
  assert.equal(ret, wild, "carveStep must mutate and return state in place");
  assert.ok(Number.isFinite(wild.speed) && Math.abs(wild.speed) <= SP.SURFACES.ice.maxSpeed);
  assert.ok(Number.isFinite(wild.turnRate) && Math.abs(wild.turnRate) <= SP.SURFACES.ice.maxTurn);
  assert.ok(Number.isFinite(wild.drift) && Math.abs(wild.drift) <= SP.SURFACES.ice.maxDrift);
  assert.ok(Number.isFinite(wild.lean) && Math.abs(wild.lean) <= 0.55);
  assert.ok(Number.isFinite(wild.vx) && Number.isFinite(wild.vz));
});

test("packRadius grows fastest on snow, slows on non-snow surfaces, and caps cleanly", () => {
  const SP = loadSnowPhysics();

  approx(SP.packRadius(0.3, 0, "snow"), 0.3);
  approx(SP.packRadius(0.3, -5, "snow"), 0.3);
  approx(SP.packRadius(0, 20, "snow"), 0);

  const rSnow = SP.packRadius(0.3, 10, "snow");
  const rIce = SP.packRadius(0.3, 10, "ice");
  const rWood = SP.packRadius(0.3, 10, "wood");
  const rStone = SP.packRadius(0.3, 10, "stone");
  assert.ok(rSnow > rIce && rIce > rWood && rWood > rStone && rStone > 0.3);

  // Monotonic growth and clean asymptotic cap.
  const r5 = SP.packRadius(0.3, 5, "snow");
  const r20 = SP.packRadius(0.3, 20, "snow");
  const rFar = SP.packRadius(0.3, 10000, "snow");
  const rFarther = SP.packRadius(0.3, 1000000, "snow");
  assert.ok(r5 < rSnow && rSnow < r20 && r20 <= rFar);
  approx(rFar, rFarther, 1e-9);
  assert.ok(rFar <= 0.3 + 1.1 + 1e-9);
});

test("setQuality caps ring buffer size on low and lite, preserving newest marks, and reset clears state", () => {
  const SP = loadSnowPhysics();

  for (let i = 0; i < 120; i++) SP.stamp(i, 0, 0, 0, "footprint");
  assert.equal(SP.getCount(), 120);

  const lowCap = SP.setQuality("low");
  assert.equal(lowCap, SP.LOW_MAX_MARKS);
  assert.equal(SP.getCapacity(), 64);
  assert.equal(SP.getCount(), 64);
  assert.equal(SP.getActiveCount(), 64);
  assert.equal(SP.getMark(0).x, 56, "shrinking to low keeps the newest 64 marks");
  assert.equal(SP.getMark(63).x, 119);

  // Further stamps stay capped at 64.
  for (let i = 120; i < 200; i++) SP.stamp(i, 0, 0, 0, "footprint");
  assert.equal(SP.getCount(), 64);
  assert.equal(SP.getActiveCount(), 64);
  assert.equal(SP.getMark(0).x, 136);
  assert.equal(SP.getMark(63).x, 199);

  // `lite` alias also caps cleanly to 64; `high` restores full 160 capacity.
  assert.equal(SP.setQuality("lite"), 64);
  assert.equal(SP.getCapacity(), 64);
  assert.equal(SP.setQuality("high"), 160);
  assert.equal(SP.getCapacity(), 160);
  assert.equal(SP.getCount(), 64, "restoring capacity never resurrects dropped marks");

  // Reset clears all marks, gates, and reusable bank state without losing capacity.
  SP.slopeBank(0, 2, 0, 2, 1);
  SP.reset();
  assert.equal(SP.getCount(), 0);
  assert.equal(SP.getActiveCount(), 0);
  assert.equal(SP.getCapacity(), 160);
  assert.equal(SP.stamp(199, 0, 0, 0, "footprint"), true, "reset clears distance gates");
  assert.equal(SP.getMark(0).side, -1, "reset restores alternating foot side");
});

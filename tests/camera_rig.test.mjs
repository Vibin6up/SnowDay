/* Tests for js/core/camera_rig.js: critically damped spring convergence, velocity look-ahead clamping,
   clipCheck pull-in & monotonic recovery, all 6 framing presets, calm/reduceMotion, kicks, and zero-alloc reuse. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const file = new URL("../js/core/camera_rig.js", import.meta.url);
const src = fs.readFileSync(file, "utf8");

function loadRig() {
  const window = { SD: {} };
  vm.runInNewContext(src, { window });
  return window.SD.CameraRig;
}

function isAllFinite(out) {
  return (
    Number.isFinite(out.posX) &&
    Number.isFinite(out.posY) &&
    Number.isFinite(out.posZ) &&
    Number.isFinite(out.lookX) &&
    Number.isFinite(out.lookY) &&
    Number.isFinite(out.lookZ) &&
    Number.isFinite(out.fov)
  );
}

test("loads standalone without DOM or Three.js and exposes expected constants", () => {
  const Rig = loadRig();
  assert.ok(Rig && typeof Rig.create === "function");
  assert.equal(Rig.WALK_SPEED, 5.0);
  assert.equal(Rig.REINDEER_SPEED, 21.5);
  assert.deepEqual([...Rig.PRESET_NAMES], ["town", "ride", "doorway", "portrait", "lodge", "sled"]);
  for (const name of Rig.PRESET_NAMES) {
    assert.ok(Rig.PRESETS[name], `missing preset ${name}`);
    assert.ok(Object.isFrozen(Rig.PRESETS[name]), `preset ${name} should be frozen`);
  }
});

test("critically damped spring converges smoothly with zero overshoot and handles huge dt without NaN", () => {
  const Rig = loadRig();
  const rig = Rig.create({ preset: "town", reduceMotion: true, initial: { x: 0, y: 0, z: 0, yaw: 0 } });
  const target = { x: 40, y: 5, z: -25, yaw: 0 };
  const goalPosX = 40;
  const goalPosY = 5 + Rig.PRESETS.town.height;
  const goalPosZ = -25 - Rig.PRESETS.town.distance;

  let prevX = rig.snap({ x: 0, y: 0, z: 0, yaw: 0 }).posX;
  let out;
  for (let i = 0; i < 240; i++) {
    out = rig.update(1 / 60, target);
    assert.ok(isAllFinite(out));
    assert.ok(out.posX >= prevX - 1e-9, `posX regressed at step ${i}: ${prevX} -> ${out.posX}`);
    assert.ok(out.posX <= goalPosX + 1e-4, `posX overshot goal at step ${i}: ${out.posX} > ${goalPosX}`);
    prevX = out.posX;
  }
  assert.ok(Math.abs(out.posX - goalPosX) < 0.02, `posX did not converge: ${out.posX}`);
  assert.ok(Math.abs(out.posY - goalPosY) < 0.02, `posY did not converge: ${out.posY}`);
  assert.ok(Math.abs(out.posZ - goalPosZ) < 0.02, `posZ did not converge: ${out.posZ}`);

  // Huge, zero, negative, NaN, and Infinity dt values must never explode or overshoot.
  for (const badDt of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, 0.5, 5, 100, 1e9]) {
    const res = rig.update(badDt, { x: 100, y: 2, z: 80, yaw: 0 });
    assert.ok(isAllFinite(res), `non-finite output for dt=${badDt}`);
    assert.ok(res.posX <= 100 + 1e-4, `overshoot for dt=${badDt}: ${res.posX}`);
  }
  const settled = rig.update(100, { x: 100, y: 2, z: 80, yaw: 0 });
  assert.ok(Math.abs(settled.posX - 100) < 1e-6);
  assert.ok(Math.abs(settled.posZ - (80 - Rig.PRESETS.town.distance)) < 1e-6);
});

test("velocity look-ahead scales from 5 u/s walk to 21.5 u/s reindeer and clamps safely at extreme speed", () => {
  const Rig = loadRig();
  const sampleLookAheadX = (preset, vx) => {
    const rig = Rig.create({ preset, initial: { x: 0, y: 0, z: 0, yaw: 0 } });
    const baseLookX = rig.snap({ x: 0, y: 0, z: 0, yaw: 0 }).lookX;
    let out;
    for (let i = 0; i < 180; i++) {
      out = rig.update(1 / 60, { x: 0, y: 0, z: 0, yaw: 0, vx, vz: 0 });
    }
    return { dx: out.lookX - baseLookX, fov: out.fov, out };
  };

  const townIdle = sampleLookAheadX("town", 0);
  const townWalk = sampleLookAheadX("town", 5.0);
  const townMid = sampleLookAheadX("town", 13.0);
  const townReindeer = sampleLookAheadX("town", 21.5);
  const townExtreme = sampleLookAheadX("town", 250.0);

  assert.ok(Math.abs(townIdle.dx) < 1e-3);
  assert.ok(townWalk.dx > 0.4, `expected noticeable walk look-ahead, got ${townWalk.dx}`);
  assert.ok(townMid.dx > townWalk.dx, "look-ahead should increase past walk speed");
  assert.ok(townReindeer.dx > townMid.dx, "look-ahead should reach peak at reindeer speed");
  assert.ok(Math.abs(townExtreme.dx - townReindeer.dx) < 0.05, `extreme speed must clamp: ${townExtreme.dx} vs ${townReindeer.dx}`);

  const townSafeLimit = Math.min(Rig.PRESETS.town.maxLookAhead, Rig.PRESETS.town.distance * Rig.PRESETS.town.maxLookAheadFrac);
  assert.ok(townExtreme.dx <= townSafeLimit + 1e-3, `look-ahead ${townExtreme.dx} exceeded safe limit ${townSafeLimit}`);

  // Ride preset scales higher than town but still stays clamped inside safe framing.
  const rideReindeer = sampleLookAheadX("ride", 21.5);
  const rideExtreme = sampleLookAheadX("ride", 120.0);
  const rideSafeLimit = Math.min(Rig.PRESETS.ride.maxLookAhead, Rig.PRESETS.ride.distance * Rig.PRESETS.ride.maxLookAheadFrac);
  assert.ok(rideReindeer.dx > townReindeer.dx);
  assert.ok(rideExtreme.dx <= rideSafeLimit + 1e-3);
  assert.ok(rideReindeer.fov > Rig.PRESETS.ride.fov + 5, "ride FOV should widen softly at reindeer speed");

  // Portrait preset suppresses velocity look-ahead completely.
  const portraitFast = sampleLookAheadX("portrait", 21.5);
  assert.ok(Math.abs(portraitFast.dx) < 1e-4);
});

test("clipCheck pulls in softly to avoid clipping and recovers monotonically without rubber-banding", () => {
  const Rig = loadRig();
  let frac = 1.0;
  let calls = 0;
  const rig = Rig.create({
    preset: "town",
    reduceMotion: true,
    initial: { x: 0, y: 0, z: 0, yaw: 0 },
    clipCheck: (ox, oy, oz, tx, ty, tz) => {
      calls++;
      assert.ok(Number.isFinite(ox + oy + oz + tx + ty + tz));
      return frac;
    }
  });

  const open = rig.update(1 / 60, { x: 0, y: 0, z: 0, yaw: 0 });
  const openDist = Math.hypot(open.posX, open.posY - Rig.PRESETS.town.lookHeight, open.posZ);
  assert.ok(calls >= 1);
  assert.equal(rig.getClipFrac(), 1.0);

  // Wall suddenly blocks at 35% of the ray.
  frac = 0.35;
  const firstHit = rig.update(1 / 60, { x: 0, y: 0, z: 0, yaw: 0 });
  const firstClip = rig.getClipFrac();
  assert.ok(firstClip < 0.9, `expected fast soft pull-in on first hit, got ${firstClip}`);
  assert.ok(firstClip > 0.35, "pull-in should be soft on first frame rather than teleporting");

  let pulled = firstHit;
  for (let i = 0; i < 20; i++) pulled = rig.update(1 / 60, { x: 0, y: 0, z: 0, yaw: 0 });
  const pulledDist = Math.hypot(pulled.posX, pulled.posY - Rig.PRESETS.town.lookHeight, pulled.posZ);
  assert.ok(pulledDist < openDist * 0.4, `camera should pull in close: ${pulledDist} vs ${openDist}`);
  assert.ok(pulledDist >= Rig.PRESETS.town.clipMinDist - 0.05);

  // Wall clears: recovery must be strictly slower than pull-in and monotonic (no rubber-band overshoot).
  frac = 1.0;
  const firstOut = rig.update(1 / 60, { x: 0, y: 0, z: 0, yaw: 0 });
  const firstOutClip = rig.getClipFrac();
  const pullDelta = 1.0 - firstClip;
  const outDelta = firstOutClip - pulledDist / openDist;
  assert.ok(outDelta < pullDelta, "recovery should ease out slower than pull-in");
  assert.ok(firstOut.posZ < pulled.posZ + 1e-6);

  let prevClip = firstOutClip;
  for (let i = 0; i < 240; i++) {
    rig.update(1 / 60, { x: 0, y: 0, z: 0, yaw: 0 });
    const c = rig.getClipFrac();
    assert.ok(c >= prevClip - 1e-9, `rubber-band regression: ${prevClip} -> ${c}`);
    assert.ok(c <= 1.0 + 1e-9, `clipFrac overshot 1.0: ${c}`);
    prevClip = c;
  }
  assert.ok(rig.getClipFrac() > 0.99, `expected smooth full recovery, got ${rig.getClipFrac()}`);

  // Extremely close occlusion clamps at clipMinDist so camera never enters the character's head.
  frac = 0.0;
  for (let i = 0; i < 30; i++) rig.update(1 / 60, { x: 0, y: 0, z: 0, yaw: 0 });
  assert.ok(rig.getClipFrac() * openDist >= Rig.PRESETS.town.clipMinDist - 0.05);
});

test("all 6 framing presets converge cleanly and reject unknown preset names", () => {
  const Rig = loadRig();
  const rig = Rig.create({ preset: "town", reduceMotion: true, initial: { x: 10, y: 1, z: 20, yaw: 0 } });
  assert.equal(rig.getPreset(), "town");
  assert.equal(rig.setPreset("nonexistent"), false);
  assert.equal(rig.getPreset(), "town");

  const target = { x: 10, y: 1, z: 20, yaw: 0 };
  const fovs = {};
  const dists = {};
  for (const name of Rig.PRESET_NAMES) {
    assert.equal(rig.setPreset(name), true);
    assert.equal(rig.getPreset(), name);
    let out;
    for (let i = 0; i < 240; i++) out = rig.update(1 / 60, target);
    const p = Rig.PRESETS[name];
    const dz = target.z - out.posZ;
    const dx = out.posX - target.x;
    assert.ok(Math.abs(dz - p.distance) < 0.08, `${name} distance mismatch: ${dz} vs ${p.distance}`);
    assert.ok(Math.abs(dx - p.side) < 0.05, `${name} side mismatch: ${dx} vs ${p.side}`);
    assert.ok(Math.abs(out.posY - (target.y + p.height)) < 0.05, `${name} height mismatch`);
    assert.ok(Math.abs(out.lookY - (target.y + p.lookHeight)) < 0.05, `${name} lookHeight mismatch`);
    assert.ok(Math.abs(out.fov - p.fov) < 0.1, `${name} fov mismatch: ${out.fov} vs ${p.fov}`);
    fovs[name] = out.fov;
    dists[name] = dz;
  }

  assert.ok(fovs.portrait < fovs.doorway && fovs.doorway < fovs.town && fovs.town < fovs.ride && fovs.ride < fovs.sled);
  assert.ok(dists.portrait < dists.doorway && dists.doorway < dists.lodge && dists.lodge < dists.town && dists.town < dists.ride && dists.ride < dists.sled);
});

test("micro-kick channel works normally and is disabled by reduceMotion and calm (which also soften sway/look-ahead)", () => {
  const Rig = loadRig();
  const normal = Rig.create({ preset: "town", initial: { x: 0, y: 0, z: 0, yaw: 0 } });
  const reduced = Rig.create({ preset: "town", reduceMotion: true, initial: { x: 0, y: 0, z: 0, yaw: 0 } });
  const calmed = Rig.create({ preset: "town", calm: true, initial: { x: 0, y: 0, z: 0, yaw: 0 } });

  assert.equal(normal.isKickEnabled(), true);
  assert.equal(reduced.isKickEnabled(), false);
  assert.equal(calmed.isKickEnabled(), false);

  const baseY = normal.snap({ x: 0, y: 0, z: 0, yaw: 0 }).posY;
  assert.equal(normal.addKick(0, 0.4, 0, 3.0), true);
  const kicked = normal.update(1 / 60, { x: 0, y: 0, z: 0, yaw: 0 });
  assert.ok(kicked.posY > baseY + 0.3, `expected upward kick, got ${kicked.posY - baseY}`);
  assert.ok(kicked.fov > Rig.PRESETS.town.fov + 2.0, `expected FOV kick, got ${kicked.fov}`);

  // Kick decays smoothly back to rest.
  let settled = kicked;
  for (let i = 0; i < 90; i++) settled = normal.update(1 / 60, { x: 0, y: 0, z: 0, yaw: 0 });
  assert.ok(Math.abs(settled.fov - Rig.PRESETS.town.fov) < 0.05);

  // Turning on calm or reduceMotion immediately clears any active kick and ignores future addKick calls.
  assert.equal(normal.addKick(0.5, 0.5, 0.5, 4.0), true);
  normal.setCalm(true);
  assert.equal(normal.isKickEnabled(), false);
  assert.equal(normal.addKick(0.5, 0.5, 0.5, 4.0), false);
  const afterCalm = normal.update(1 / 60, { x: 0, y: 0, z: 0, yaw: 0 });
  assert.ok(Math.abs(afterCalm.fov - Rig.PRESETS.town.fov) < 0.05);

  assert.equal(reduced.addKick(0.5, 0.5, 0.5, 4.0), false);

  // Look-ahead is noticeably reduced and slower under calm and reduceMotion.
  const nLA = Rig.create({ preset: "ride", initial: { x: 0, y: 0, z: 0, yaw: 0 } });
  const cLA = Rig.create({ preset: "ride", calm: true, initial: { x: 0, y: 0, z: 0, yaw: 0 } });
  const rLA = Rig.create({ preset: "ride", reduceMotion: true, initial: { x: 0, y: 0, z: 0, yaw: 0 } });
  let on, oc, or;
  for (let i = 0; i < 120; i++) {
    const t = { x: 0, y: 0, z: 0, yaw: 0, vx: 21.5, vz: 0 };
    on = nLA.update(1 / 60, t);
    oc = cLA.update(1 / 60, t);
    or = rLA.update(1 / 60, t);
  }
  assert.ok(on.lookX > oc.lookX && oc.lookX > or.lookX);
  assert.ok(on.fov > oc.fov && oc.fov > or.fov);

  // Sway stays completely flat under reduceMotion when stationary.
  const baseR = rLA.snap({ x: 0, y: 0, z: 0, yaw: 0 });
  const bx = baseR.posX, by = baseR.posY, bz = baseR.posZ;
  for (let i = 0; i < 180; i++) {
    const cur = rLA.update(1 / 60, { x: 0, y: 0, z: 0, yaw: 0 });
    assert.equal(cur.posX, bx);
    assert.equal(cur.posY, by);
    assert.equal(cur.posZ, bz);
  }

  // Re-enabling motion restores kick channel.
  normal.setCalm(false);
  assert.equal(normal.isKickEnabled(), true);
  assert.equal(normal.addKick(0, 0.25, 0, 1.5), true);
});

test("idle sway is speed-scaled: exactly 0 while standing still, eases in with movement (P2-1)", () => {
  const Rig = loadRig();
  for (const preset of ["town", "sled"]) {
    const rig = Rig.create({ preset, initial: { x: 0, y: 0, z: 0, yaw: 0 } });
    const base = rig.snap({ x: 0, y: 0, z: 0, yaw: 0 });
    const bx = base.posX, by = base.posY, bz = base.posZ;
    assert.equal(rig.getSwaySpeedMul(), 0);
    // Standing still for 5 s (several sway periods): camera must not drift at all.
    for (let i = 0; i < 300; i++) {
      const cur = rig.update(1 / 60, { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0 });
      assert.equal(cur.posX, bx, `${preset} idle sway X at frame ${i}`);
      assert.equal(cur.posY, by, `${preset} idle sway Y at frame ${i}`);
      assert.equal(cur.posZ, bz, `${preset} idle sway Z at frame ${i}`);
    }
    // Walking: sway gain eases (no pop) up to full at walk speed.
    const first = rig.update(1 / 60, { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 5 });
    assert.ok(first && rig.getSwaySpeedMul() > 0 && rig.getSwaySpeedMul() < 0.2, `sway should ease in, got ${rig.getSwaySpeedMul()}`);
    for (let i = 0; i < 120; i++) rig.update(1 / 60, { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 5 });
    assert.ok(rig.getSwaySpeedMul() > 0.98);
    // Half walk speed caps at ~0.5.
    for (let i = 0; i < 120; i++) rig.update(1 / 60, { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 2.5 });
    assert.ok(Math.abs(rig.getSwaySpeedMul() - 0.5) < 0.02);
    // Stopping fades sway back to exactly 0.
    for (let i = 0; i < 240; i++) rig.update(1 / 60, { x: 0, y: 0, z: 0, yaw: 0 });
    assert.equal(rig.getSwaySpeedMul(), 0);
  }
});

test("live setReduceMotion/setCalm toggles exist and report state (P1-6 wiring)", () => {
  const Rig = loadRig();
  const rig = Rig.create({ preset: "town", initial: { x: 0, y: 0, z: 0, yaw: 0 } });
  assert.equal(rig.isReduceMotion(), false);
  assert.equal(rig.isCalm(), false);
  assert.equal(rig.setReduceMotion(true), true);
  assert.equal(rig.isReduceMotion(), true);
  assert.equal(rig.isKickEnabled(), false);
  assert.equal(rig.setReduceMotion(false), false);
  assert.equal(rig.setCalm(true), true);
  assert.equal(rig.isCalm(), true);
  assert.equal(rig.isKickEnabled(), false);
  assert.equal(rig.setCalm(false), false);
  assert.equal(rig.isKickEnabled(), true);
});

test("update() and snap() always return the exact same reusable output object with fixed keys", () => {
  const Rig = loadRig();
  const rig = Rig.create({ preset: "town", initial: { x: 0, y: 0, z: 0, yaw: 0 } });
  const first = rig.update(1 / 60, { x: 1, y: 0, z: 2, yaw: 0.3, vx: 5, vz: 1 });
  const expectedKeys = ["posX", "posY", "posZ", "lookX", "lookY", "lookZ", "fov"];
  assert.deepEqual(Object.keys(first), expectedKeys);

  for (let i = 0; i < 300; i++) {
    const next = rig.update(1 / 60, { x: i * 0.1, y: 0, z: Math.sin(i * 0.05), yaw: i * 0.01, vx: 5, vz: 0 });
    assert.equal(next, first, `update allocated a new object at frame ${i}`);
    assert.deepEqual(Object.keys(next), expectedKeys);
  }
  const snapped = rig.snap({ x: 5, y: 2, z: -3, yaw: 0 });
  assert.equal(snapped, first, "snap allocated a new object");
});

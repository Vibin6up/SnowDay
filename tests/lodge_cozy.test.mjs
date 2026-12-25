/* Unit tests for js/core/lodge_cozy.js (classic IIFE on window.SD -> SD.LodgeCozy). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { ROOT } from "./lib/game.mjs";

const SRC = fs.readFileSync(path.join(ROOT, "js/core/lodge_cozy.js"), "utf8");

function loadLodgeCozy() {
  const win = { SD: {} };
  win.window = win;
  vm.createContext(win);
  vm.runInContext(SRC, win);
  return win.SD.LodgeCozy;
}

function makeMockThree() {
  const stats = {
    geoCreated: 0,
    geoDisposed: 0,
    matCreated: 0,
    matDisposed: 0,
    instancedCreated: 0
  };

  class SphereGeometry {
    constructor(radius, widthSegments, heightSegments) {
      this.radius = radius;
      this.widthSegments = widthSegments;
      this.heightSegments = heightSegments;
      this.disposed = false;
      stats.geoCreated++;
    }
    dispose() {
      this.disposed = true;
      stats.geoDisposed++;
    }
  }

  class MeshBasicMaterial {
    constructor(params) {
      this.params = params;
      this.disposed = false;
      stats.matCreated++;
    }
    dispose() {
      this.disposed = true;
      stats.matDisposed++;
    }
  }

  class Vector3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  }

  class Quaternion {
    constructor(x = 0, y = 0, z = 0, w = 1) { this.x = x; this.y = y; this.z = z; this.w = w; }
  }

  class Matrix4 {
    constructor() { this.elements = new Float32Array(16); }
    compose(pos, quat, scl) {
      const e = this.elements;
      e.fill(0);
      e[0] = scl.x;
      e[5] = scl.y;
      e[10] = scl.z;
      e[12] = pos.x;
      e[13] = pos.y;
      e[14] = pos.z;
      e[15] = 1;
      return this;
    }
  }

  class InstancedMesh {
    constructor(geometry, material, count) {
      this.geometry = geometry;
      this.material = material;
      this.capacity = count;
      this.count = count;
      this.parent = null;
      this.matrices = Array.from({ length: count }, () => new Float32Array(16));
      this.instanceMatrix = {
        needsUpdate: false,
        usage: null,
        setUsage(u) { this.usage = u; }
      };
      this.setMatrixCalls = 0;
      stats.instancedCreated++;
    }
    setMatrixAt(i, mat) {
      this.matrices[i].set(mat.elements);
      this.setMatrixCalls++;
    }
  }

  const scene = {
    children: [],
    add(obj) {
      if (obj.parent && obj.parent.remove) obj.parent.remove(obj);
      obj.parent = scene;
      scene.children.push(obj);
    },
    remove(obj) {
      const idx = scene.children.indexOf(obj);
      if (idx >= 0) scene.children.splice(idx, 1);
      if (obj.parent === scene) obj.parent = null;
    }
  };

  const THREE = {
    SphereGeometry,
    MeshBasicMaterial,
    Vector3,
    Quaternion,
    Matrix4,
    InstancedMesh,
    DynamicDrawUsage: 35048
  };

  return { THREE, scene, stats };
}

test("fire curve is bounded, warm, organic, and strictly reuses a single object", () => {
  const LC = loadLodgeCozy();
  const cozy = LC.create();

  const first = cozy.sampleFire(0);
  const intensities = [];
  for (let i = 0; i <= 200; i++) {
    const t = i * 0.1;
    const s = cozy.sampleFire(t);
    assert.equal(s, first, "sampleFire must reuse the exact same output object");
    assert.ok(Number.isFinite(s.intensity) && s.intensity >= 2.5 && s.intensity <= 3.7);
    assert.ok(Number.isFinite(s.hueShift) && s.hueShift >= -0.045 && s.hueShift <= 0.045);
    assert.ok(Number.isFinite(s.warmth) && s.warmth >= 0.72 && s.warmth <= 0.98);
    assert.ok(Number.isFinite(s.emberPulse) && s.emberPulse >= 0 && s.emberPulse <= 1);
    intensities.push(s.intensity);
  }

  // Confirm genuine organic flicker variation (not stuck flat in normal mode).
  const span = Math.max(...intensities) - Math.min(...intensities);
  assert.ok(span > 0.25 && span < 1.2, `expected gentle flicker span, got ${span}`);

  // Non-finite time falls back safely without NaN.
  const bad = cozy.sampleFire(NaN);
  assert.equal(bad, first);
  assert.ok(Number.isFinite(bad.intensity) && Number.isFinite(bad.emberPulse));

  // Verify default singleton API also exposes sampleFire and reuses its object.
  const d0 = LC.sampleFire(0.5);
  const d1 = LC.sampleFire(1.7);
  assert.equal(d0, d1);
});

test("steam puff ring buffer wraps cleanly, fades smoothly, and reuses stats/pool objects", () => {
  const LC = loadLodgeCozy();
  const cozy = LC.create({ capacity: 4, emitInterval: 10 });
  const puffs = cozy.getSteamPuffs();
  assert.equal(puffs.length, 4);

  const stats0 = cozy.getSteamStats();
  assert.equal(stats0.head, 0);
  assert.equal(stats0.wrapCount, 0);

  // Fill ring buffer and trigger wrap past capacity.
  for (let i = 0; i < 6; i++) {
    assert.equal(cozy.emitSteam(i), true);
  }
  const stats1 = cozy.getSteamStats();
  assert.equal(stats1, stats0, "getSteamStats must reuse the exact same object");
  assert.equal(stats1.capacity, 4);
  assert.equal(stats1.head, 2);
  assert.equal(stats1.emittedCount, 6);
  assert.equal(stats1.wrapCount, 2);
  assert.equal(stats1.activeCount, 4);
  assert.equal(cozy.getSteamPuffs(), puffs, "getSteamPuffs must reuse the pool array");

  // Track a single puff rising, fading in, peaking, fading out, and expiring cleanly.
  cozy.reset();
  cozy.emitSteam(0);
  const p = cozy.getSteamPuffs()[0];
  const startY = p.baseY;
  assert.equal(p.active, true);
  assert.equal(p.alpha, 0);

  cozy.step(p.life * 0.2);
  const peakAlpha = p.alpha;
  assert.ok(peakAlpha > 0.2, "steam puff should fade in to visible peak alpha");
  assert.ok(p.y > startY, "steam puff must rise upward");

  cozy.step(p.life * 0.45);
  assert.ok(p.alpha < peakAlpha && p.alpha > 0, "steam puff should fade smoothly after peak");

  cozy.step(p.life * 0.5);
  assert.equal(p.active, false);
  assert.equal(p.alpha, 0);
  assert.equal(p.scale, 0);
  assert.equal(cozy.getSteamStats().activeCount, 0);
});

test("InstancedMesh mount stays at <=1 draw call and avoids duplicate leaks", () => {
  const LC = loadLodgeCozy();
  const { THREE, scene, stats } = makeMockThree();
  const cozy = LC.create({ capacity: 6, emitInterval: 10 });

  assert.equal(cozy.getDrawCallCount(), 0);
  assert.equal(cozy.mount(null, THREE), null);
  assert.equal(cozy.mount(scene, {}), null);

  const mesh1 = cozy.mount(scene, THREE);
  assert.ok(mesh1);
  assert.equal(scene.children.length, 1);
  assert.equal(cozy.getDrawCallCount(), 1);
  assert.equal(mesh1.count, 6);
  assert.equal(mesh1.userData.drawCalls, 1);
  assert.equal(mesh1.instanceMatrix.usage, THREE.DynamicDrawUsage);

  // Active puff writes positive matrix scale; inactive slots write zero scale.
  cozy.emitSteam(0);
  cozy.step(0.4);
  assert.ok(mesh1.matrices[0][0] > 0, "active puff instance must have positive scale");
  assert.equal(mesh1.matrices[1][0], 0, "inactive puff instance must have zero scale");
  assert.equal(mesh1.instanceMatrix.needsUpdate, true);

  // Re-mounting replaces cleanly without adding a second mesh or leaking geo/mat.
  const mesh2 = cozy.mount(scene, THREE);
  assert.notEqual(mesh2, mesh1);
  assert.equal(scene.children.length, 1);
  assert.equal(cozy.getDrawCallCount(), 1);
  assert.equal(stats.geoDisposed, 1);
  assert.equal(stats.matDisposed, 1);

  cozy.dispose();
  assert.equal(scene.children.length, 0);
  assert.equal(cozy.getDrawCallCount(), 0);
  assert.equal(stats.geoDisposed, 2);
  assert.equal(stats.matDisposed, 2);

  // Double dispose is idempotent and mount after dispose returns null.
  cozy.dispose();
  assert.equal(stats.geoDisposed, 2);
  assert.equal(stats.matDisposed, 2);
  assert.equal(cozy.mount(scene, THREE), null);
});

test("lodge keeper greeting scheduler enforces cooldowns and proximity hysteresis", () => {
  const LC = loadLodgeCozy();
  const cozy = LC.create({
    keeperPos: { x: 0, z: 0 },
    proximityRadius: 4,
    proximityExitRadius: 6,
    entryCooldown: 45,
    proximityCooldown: 24,
    globalCooldown: 8,
    waveDuration: 2
  });

  // Entry greeting fires once and waves smoothly.
  const g0 = cozy.updateKeeper(10, 12, 0, true);
  assert.equal(g0.triggered, true);
  assert.equal(g0.kind, "entry");
  assert.equal(g0.waveActive, true);
  assert.equal(g0.animateWave, true);
  assert.equal(g0.line, LC.GREETINGS[0]);

  // Mid-wave weight is positive; immediate re-entry is blocked by global & entry cooldown.
  const gMid = cozy.updateKeeper(11, 12, 0, true);
  assert.equal(gMid, g0, "updateKeeper must reuse the exact same output object");
  assert.equal(gMid.triggered, false);
  assert.equal(gMid.waveActive, true);
  assert.ok(gMid.waveWeight > 0.9);
  assert.ok(gMid.cooldownRemaining > 0);

  // Proximity right after entry is blocked by globalCooldown (8s).
  assert.equal(cozy.updateKeeper(14, 1, 0, false).triggered, false);

  // After global cooldown passes, first proximity greeting fires.
  const gProx = cozy.updateKeeper(19, 1, 0, false);
  assert.equal(gProx.triggered, true);
  assert.equal(gProx.kind, "proximity");
  assert.equal(gProx.line, LC.GREETINGS[1]);

  // Lingering beside keeper does NOT spam even after proximityCooldown elapses.
  assert.equal(cozy.updateKeeper(60, 1, 0, false).triggered, false);

  // Stepping past exit radius re-arms proximity; returning fires next line.
  assert.equal(cozy.updateKeeper(61, 7, 0, false).triggered, false);
  const gRearm = cozy.updateKeeper(62, 1, 0, false);
  assert.equal(gRearm.triggered, true);
  assert.equal(gRearm.kind, "proximity");
  assert.equal(gRearm.line, LC.GREETINGS[2]);

  // Entry still blocked until 45s after t=10 (t=55), now allowed at t=71 (after global 8s).
  assert.equal(cozy.updateKeeper(65, 12, 0, true).triggered, false);
  const gEntry2 = cozy.updateKeeper(71, 12, 0, true);
  assert.equal(gEntry2.triggered, true);
  assert.equal(gEntry2.kind, "entry");
});

test("setReduceMotion and setCalm flatten flicker, embers, steam bursts, and waves while keeping warm steady light", () => {
  const LC = loadLodgeCozy();
  const { THREE, scene } = makeMockThree();
  const cozy = LC.create({ capacity: 6, emitInterval: 0.1, keeperPos: { x: 0, z: 0 } });
  const mesh = cozy.mount(scene, THREE);

  // Seed active steam before toggling reduceMotion.
  assert.equal(cozy.emitSteam(0), true);
  cozy.step(0.25);
  assert.ok(cozy.getSteamStats().activeCount > 0);

  for (const mode of ["reduceMotion", "calm"]) {
    cozy.setReduceMotion(mode === "reduceMotion");
    cozy.setCalm(mode === "calm");
    assert.equal(cozy.isSteady(), true);

    // Fire curve is perfectly flat & warm across time.
    const a = cozy.sampleFire(0);
    const aInt = a.intensity;
    const aHue = a.hueShift;
    const aWarm = a.warmth;
    const aEmb = a.emberPulse;
    assert.equal(aInt, LC.DEFAULT_BASE_INTENSITY);
    assert.equal(aHue, 0);
    assert.ok(aWarm >= 0.8 && aEmb > 0, "steady warm lighting remains on");

    for (let t = 0.25; t <= 12; t += 0.37) {
      const b = cozy.sampleFire(t);
      assert.equal(b.intensity, aInt, `${mode}: intensity must be flat`);
      assert.equal(b.hueShift, 0, `${mode}: hueShift must be flat`);
      assert.equal(b.warmth, aWarm, `${mode}: warmth must be flat`);
      assert.equal(b.emberPulse, aEmb, `${mode}: emberPulse must be flat`);
    }

    // Steam bursts are suppressed immediately and mounted instances are hidden (scale 0).
    assert.equal(cozy.emitSteam(1), false);
    const st = cozy.step(1.5);
    assert.equal(st.activeCount, 0);
    assert.equal(st.suppressed, true);
    for (let i = 0; i < mesh.count; i++) {
      assert.equal(mesh.matrices[i][0], 0);
    }

    // Keeper greeting still respects cooldowns but suppresses waving motion.
    cozy.reset();
    const g = cozy.updateKeeper(20, 10, 0, true);
    assert.equal(g.triggered, true);
    assert.equal(g.waveActive, false);
    assert.equal(g.animateWave, false);
    assert.equal(g.waveWeight, 0);
  }

  // Disabling both flags restores normal flicker and steam.
  cozy.setReduceMotion(false);
  cozy.setCalm(false);
  assert.equal(cozy.isSteady(), false);
  assert.equal(cozy.emitSteam(0), true);
  assert.ok(cozy.step(0.2).activeCount >= 1);

  cozy.dispose();
});

test("enriched hearth glow channels & applyHearth stay bounded, zero-alloc, and steady in reduceMotion/calm", () => {
  const LC = loadLodgeCozy();
  const cozy = LC.create();

  const s0 = cozy.sampleFire(0);
  const glowVals = [];
  const emberVals = [];
  for (let i = 0; i <= 120; i++) {
    const s = cozy.sampleFire(i * 0.15);
    assert.equal(s, s0, "sampleFire must keep reusing the same object");
    assert.ok(Number.isFinite(s.hearthGlow) && s.hearthGlow >= 0.28 && s.hearthGlow <= 0.46);
    assert.ok(Number.isFinite(s.emberGlow) && s.emberGlow >= 0.36 && s.emberGlow <= 0.58);
    assert.ok(Number.isFinite(s.sparkEnergy) && s.sparkEnergy >= 0 && s.sparkEnergy <= 1);
    glowVals.push(s.hearthGlow);
    emberVals.push(s.emberGlow);
  }
  assert.ok(Math.max(...glowVals) - Math.min(...glowVals) > 0.04, "hearthGlow should breathe gently");
  assert.ok(Math.max(...emberVals) - Math.min(...emberVals) > 0.06, "emberGlow should breathe gently");

  // applyHearth updates light intensity, warm amber RGB, and halo opacities without allocations.
  let rgb = null;
  const targets = {
    fireLight: { intensity: 0, color: { setRGB(r, g, b) { rgb = [r, g, b]; } } },
    hearthHalo: { material: { opacity: 0 } },
    flickerHalos: { material: { opacity: 0 } }
  };
  const s = cozy.sampleFire(2.2);
  assert.equal(cozy.applyHearth(targets, s), true);
  assert.equal(targets.fireLight.intensity, s.intensity);
  assert.equal(targets.hearthHalo.material.opacity, s.hearthGlow);
  assert.equal(targets.flickerHalos.material.opacity, s.emberGlow);
  assert.ok(rgb && rgb[0] === 1.0 && rgb[1] >= 0.44 && rgb[1] <= 0.66 && rgb[2] >= 0.14 && rgb[2] <= 0.30);

  // Under reduceMotion and calm, hearthGlow/emberGlow hold steady and sparkEnergy flattens to 0.
  for (const mode of ["reduceMotion", "calm"]) {
    cozy.setReduceMotion(mode === "reduceMotion");
    cozy.setCalm(mode === "calm");
    const st0 = cozy.sampleFire(0);
    const hg0 = st0.hearthGlow;
    const eg0 = st0.emberGlow;
    assert.equal(st0.sparkEnergy, 0);
    for (let t = 0.5; t <= 8; t += 0.75) {
      const stN = cozy.sampleFire(t);
      assert.equal(stN.hearthGlow, hg0);
      assert.equal(stN.emberGlow, eg0);
      assert.equal(stN.sparkEnergy, 0);
    }
  }
});

test("rising fireplace spark ring buffer wraps cleanly, reuses pool/stats, and respects reduceMotion/calm", () => {
  const LC = loadLodgeCozy();
  const cozy = LC.create({ sparkCapacity: 5, sparkEmitInterval: 10 });
  const sparks = cozy.getSparks();
  assert.equal(sparks.length, 5);

  const st0 = cozy.getSparkStats();
  assert.equal(st0.capacity, 5);
  assert.equal(st0.head, 0);
  assert.equal(st0.wrapCount, 0);

  for (let i = 0; i < 7; i++) {
    assert.equal(cozy.emitSpark(), true);
  }
  const st1 = cozy.getSparkStats();
  assert.equal(st1, st0, "getSparkStats must reuse the exact same object");
  assert.equal(cozy.getSparks(), sparks, "getSparks must reuse the pool array");
  assert.equal(st1.emittedCount, 7);
  assert.equal(st1.wrapCount, 2);
  assert.equal(st1.activeCount, 5);

  // Track a single spark rising, glowing, and fading cleanly.
  cozy.reset();
  assert.equal(cozy.emitSpark(), true);
  const sp = cozy.getSparks()[0];
  const y0 = sp.baseY;
  cozy.step(sp.life * 0.25);
  assert.ok(sp.y > y0, "spark must rise upward");
  assert.ok(sp.alpha > 0.4, "spark should glow brightly early in life");
  assert.ok(sp.heat > 0.5 && sp.heat <= 1);

  cozy.step(sp.life * 0.85);
  assert.equal(sp.active, false);
  assert.equal(sp.alpha, 0);

  // Suppressed immediately in reduceMotion & calm.
  cozy.emitSpark();
  cozy.step(0.1);
  assert.equal(cozy.getSparkStats().activeCount, 1);

  cozy.setReduceMotion(true);
  assert.equal(cozy.getSparkStats().activeCount, 0);
  assert.equal(cozy.getSparkStats().suppressed, true);
  assert.equal(cozy.emitSpark(), false);

  cozy.setReduceMotion(false);
  cozy.setCalm(true);
  assert.equal(cozy.getSparkStats().suppressed, true);
  assert.equal(cozy.emitSpark(), false);

  cozy.setCalm(false);
  assert.equal(cozy.emitSpark(), true);
  cozy.dispose();
});

test("lodge.js wires all 12 parlor pets to staggered SD.PetLife controllers and gates Pixar rides behind ?kit=1", () => {
  const lodgeSrc = fs.readFileSync(path.join(ROOT, "js/core/lodge.js"), "utf8");
  assert.match(lodgeSrc, /SD\.PetLife\.create\(\{\s*species:\s*slot\.id,\s*seed:\s*seed\s*\}\)/);
  assert.match(lodgeSrc, /SD\.KitWorld\.applyPetPose/);
  assert.match(lodgeSrc, /SD\.Kit\s*&&\s*SD\.Kit\.enabled\s*&&\s*SD\.KitLandmarks\s*&&\s*typeof\s+SD\.KitLandmarks\.buildRide\s*===\s*"function"/);
  assert.match(lodgeSrc, /SD\.KitLandmarks\.buildRide\(kind,\s*opts\)/);
  assert.match(lodgeSrc, /SD\.KitLandmarks\.releaseObject\(holder\)/);
  assert.match(lodgeSrc, /SD\.LodgeCozy\.applyHearth/);

  // Verify 12 Pet Parlor spots and independent staggered seeds across all 12 species.
  const petLifeSrc = fs.readFileSync(path.join(ROOT, "js/core/pet_life.js"), "utf8");
  const win = { SD: {} };
  win.window = win;
  vm.createContext(win);
  vm.runInContext(petLifeSrc, win);
  const PL = win.SD.PetLife;
  const species = Object.keys(PL.SPECIES_QUIRKS);
  assert.equal(species.length, 12);

  const ctrls = species.map((sp, idx) => PL.create({ species: sp, seed: (idx + 1) * 2.399963229728653 }));
  const seenQuirks = new Set();
  const ctx = { ownerX: 14, ownerZ: 0, ownerFacing: 0, ownerSpeed: 0, ownerMoving: false, petX: 14, petZ: 0 };
  for (let step = 0; step < 360; step++) {
    for (let i = 0; i < ctrls.length; i++) {
      const p = ctrls[i].update(0.05, ctx);
      if (p.state === PL.STATES.QUIRK && p.quirkName) seenQuirks.add(species[i] + ":" + p.quirkName);
    }
  }
  assert.ok(seenQuirks.size >= 12, `expected all 12 species to perform quirks, got ${seenQuirks.size}`);
});

/* Unit & static WebGL1 shader tests for js/core/vfx_winter.js (SD.WinterVFX). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { ROOT } from "./lib/game.mjs";

const SRC = fs.readFileSync(path.join(ROOT, "js/core/vfx_winter.js"), "utf8");

/** Static WebGL1 / GLSL ES 1.00 linter matching Snow Day shader rules. */
function lintWebGL1Shader(code, stage = "fragment") {
  const issues = [];
  if (/\bdFdx\s*\(/.test(code)) issues.push("forbidden dFdx()");
  if (/\bdFdy\s*\(/.test(code)) issues.push("forbidden dFdy()");
  if (/\bfwidth\s*\(/.test(code)) issues.push("forbidden fwidth()");
  if (/\bround\s*\(/.test(code)) issues.push("forbidden round()");
  if (/\btexture\s*\(/.test(code)) issues.push("WebGL2 texture() instead of texture2D()");
  if (/\b(tanh|sinh|cosh|trunc|isnan|isinf)\s*\(/.test(code)) issues.push("WebGL2 math builtin");
  if (stage === "fragment") {
    /* Reject any dynamic (non-literal-integer) array/vector indexing in fragment shaders. */
    for (const m of code.matchAll(/\[\s*([^\]]+)\s*\]/g)) {
      if (!/^\d+$/.test(m[1].trim())) issues.push(`dynamic fragment indexing [${m[1].trim()}]`);
    }
  }
  /* Guard every pow(...) and sqrt(...) first argument with max(..., 0.0). */
  for (const fn of ["pow", "sqrt"]) {
    const re = new RegExp(`\\b${fn}\\s*\\(`, "g");
    let m;
    while ((m = re.exec(code))) {
      let depth = 1;
      let i = m.index + m[0].length;
      while (i < code.length && depth > 0) {
        const ch = code[i];
        if (ch === "(") depth++;
        else if (ch === ")") depth--;
        else if (ch === "," && depth === 1) break;
        i++;
      }
      const end = depth === 0 ? i - 1 : i;
      const firstArg = code.slice(m.index + m[0].length, end).trim();
      if (!/^max\s*\(.+,\s*0(\.0+)?\s*\)$/.test(firstArg)) {
        issues.push(`unguarded ${fn}(${firstArg})`);
      }
    }
  }
  return issues;
}

/** Minimal Three.js r128 mock tracking resources and allocations. */
function makeMockEnv() {
  const tracker = {
    geos: [],
    mats: [],
    texs: [],
    instancedMeshes: [],
    vecAllocs: 0,
    mat4Allocs: 0,
    quatAllocs: 0,
    colorAllocs: 0
  };

  class BufferAttribute {
    constructor(array, itemSize) {
      this.array = array;
      this.itemSize = itemSize;
      this.needsUpdate = false;
      this.usage = null;
    }
    setUsage(u) { this.usage = u; return this; }
  }

  class InstancedBufferAttribute extends BufferAttribute {}

  class BufferGeometry {
    constructor() {
      this.attributes = {};
      this.index = null;
      this.boundingSphere = null;
      this.disposeCalls = 0;
      this.disposed = false;
      tracker.geos.push(this);
    }
    setAttribute(name, attr) { this.attributes[name] = attr; return this; }
    setIndex(idx) { this.index = idx; return this; }
    computeBoundingSphere() { this.boundingSphere = { radius: 1 }; }
    dispose() { this.disposeCalls++; this.disposed = true; }
  }

  class PlaneGeometry extends BufferGeometry {
    constructor(w = 1, h = 1) {
      super();
      this.width = w;
      this.height = h;
    }
  }

  class ShaderMaterial {
    constructor(params = {}) {
      Object.assign(this, params);
      this.disposeCalls = 0;
      this.disposed = false;
      tracker.mats.push(this);
    }
    dispose() { this.disposeCalls++; this.disposed = true; }
  }

  class Group {
    constructor() {
      this.name = "";
      this.children = [];
      this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    }
    add(o) { if (!this.children.includes(o)) { this.children.push(o); o.parent = this; } }
    remove(o) {
      const i = this.children.indexOf(o);
      if (i >= 0) { this.children.splice(i, 1); o.parent = null; }
    }
  }

  class Scene extends Group {}

  class Mesh {
    constructor(geometry, material) {
      this.geometry = geometry;
      this.material = material;
      this.name = "";
      this.visible = true;
      this.renderOrder = 0;
      this.frustumCulled = true;
      this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    }
  }

  class InstancedMesh extends Mesh {
    constructor(geometry, material, count) {
      super(geometry, material);
      this.isInstancedMesh = true;
      this.count = count;
      this.maxCount = count;
      this.instanceMatrix = new BufferAttribute(new Float32Array(count * 16), 16);
      this.disposeCalls = 0;
      this.disposed = false;
      tracker.instancedMeshes.push(this);
    }
    dispose() { this.disposeCalls++; this.disposed = true; }
  }

  const THREE = {
    NormalBlending: 1,
    AdditiveBlending: 2,
    DoubleSide: 2,
    DynamicDrawUsage: 35048,
    BufferAttribute,
    InstancedBufferAttribute,
    BufferGeometry,
    PlaneGeometry,
    ShaderMaterial,
    Group,
    Scene,
    Mesh,
    InstancedMesh,
    Vector3: function Vector3() { tracker.vecAllocs++; this.x = 0; this.y = 0; this.z = 0; },
    Matrix4: function Matrix4() { tracker.mat4Allocs++; this.elements = new Float32Array(16); },
    Quaternion: function Quaternion() { tracker.quatAllocs++; },
    Color: function Color() { tracker.colorAllocs++; }
  };

  const win = { THREE, SD: { E: { lite: false, quality: "auto", reduceMotion: false, camera: { position: { x: 0, y: 5, z: 12 } } } } };
  win.window = win;
  win.globalThis = win;
  const ctx = vm.createContext(win);
  vm.runInContext(SRC, ctx, { filename: "js/core/vfx_winter.js" });

  return { win, THREE, SD: win.SD, VFX: win.SD.WinterVFX, tracker, scene: new Scene() };
}

function countVisibleRenderables(scene) {
  let n = 0;
  const walk = (o) => {
    if (!o) return;
    if (o.isInstancedMesh || o.geometry) {
      if (o.visible && (!o.isInstancedMesh || o.count > 0)) n++;
    }
    if (o.children) for (const c of o.children) walk(c);
  };
  walk(scene);
  return n;
}

test("WebGL1 static linter rejects forbidden GLSL constructs", () => {
  assert.ok(lintWebGL1Shader("float a = dFdx(vUv.x);", "fragment").length > 0);
  assert.ok(lintWebGL1Shader("float a = dFdy(vUv.y);", "fragment").length > 0);
  assert.ok(lintWebGL1Shader("float a = fwidth(vUv.x);", "fragment").length > 0);
  assert.ok(lintWebGL1Shader("float a = round(x);", "fragment").length > 0);
  assert.ok(lintWebGL1Shader("float a = arr[i];", "fragment").length > 0);
  assert.ok(lintWebGL1Shader("float a = pow(x, 2.0);", "fragment").length > 0);
  assert.ok(lintWebGL1Shader("float a = pow(0.5 + 0.5 * sin(u), 2.0);", "fragment").length > 0);
  assert.ok(lintWebGL1Shader("float a = sqrt(x);", "fragment").length > 0);
  assert.deepEqual(lintWebGL1Shader("float a = pow(max(x, 0.0), 2.0); float b = sqrt(max(y, 0.0));", "fragment"), []);
});

test("all WinterVFX shaders pass strict WebGL1 GLSL lint", () => {
  const { VFX, scene, tracker } = makeMockEnv();
  const s = VFX.SHADERS;
  assert.ok(s.auroraVert && s.auroraFrag && s.particleVert && s.particleFrag);
  assert.deepEqual(lintWebGL1Shader(s.auroraVert, "vertex"), []);
  assert.deepEqual(lintWebGL1Shader(s.auroraFrag, "fragment"), []);
  assert.deepEqual(lintWebGL1Shader(s.particleVert, "vertex"), []);
  assert.deepEqual(lintWebGL1Shader(s.particleFrag, "fragment"), []);

  VFX.mount(scene, { mood: "aurora" });
  assert.equal(tracker.mats.length, 2);
  for (const m of tracker.mats) {
    assert.deepEqual(lintWebGL1Shader(m.vertexShader, "vertex"), []);
    assert.deepEqual(lintWebGL1Shader(m.fragmentShader, "fragment"), []);
  }
  VFX.dispose();
});

test("mount creates <=2 draw calls with proper WebGL1 blending & depthWrite off", () => {
  const { VFX, THREE, scene, tracker } = makeMockEnv();
  VFX.mount(scene, { mood: "aurora", instantMood: true, quality: "high" });
  assert.equal(scene.children.length, 1);
  const group = scene.children[0];
  assert.equal(group.children.length, 2);

  const [aurora, particles] = group.children;
  assert.equal(aurora.material.blending, THREE.AdditiveBlending);
  assert.equal(aurora.material.depthWrite, false);
  assert.equal(aurora.material.transparent, true);
  assert.equal(particles.isInstancedMesh, true);
  assert.equal(particles.material.premultipliedAlpha, true);
  assert.equal(particles.material.depthWrite, false);
  assert.equal(particles.material.transparent, true);
  assert.equal(tracker.geos.length, 2);
  assert.equal(tracker.mats.length, 2);
  assert.equal(tracker.instancedMeshes.length, 1);

  VFX.addGlowAnchor(1, 2, 3, 2.2, 0xffb454);
  VFX.addChimney(0, 4, -2);
  VFX.burstStars(0, 2, 0, 20);
  VFX.burstPowder(1, 0, 1, 1, 0, 18);
  VFX.update(0.05, 1.0);

  const st = VFX.stats();
  assert.ok(st.drawCalls <= 2);
  assert.equal(st.maxDrawCalls, 2);
  assert.equal(st.drawCalls, countVisibleRenderables(scene));
  assert.equal(st.activeGlow + st.activeSmoke + st.activeStars + st.activePowder, st.activeParticles);
  assert.ok(st.activeGlow === 1 && st.activeStars > 0 && st.activePowder > 0);
  VFX.dispose();
});

test("anchors, chimneys, bursts, pool recycling & zero per-frame allocations", () => {
  const { VFX, scene, tracker } = makeMockEnv();
  VFX.mount(scene, { mood: "twilight", instantMood: true, quality: "auto", poolSize: 64, seed: 42 });
  assert.equal(VFX.addGlowAnchor(0, 1, 0, 2.0, "#ffaa33"), 0);
  assert.equal(VFX.addGlowAnchor(2, 1, 0, 1.5, "#fa3"), 1);
  assert.equal(VFX.addGlowAnchor(4, 1, 0, 1.5, { r: 1, g: 0.7, b: 0.3 }), 2);
  assert.equal(VFX.addGlowAnchor(NaN, 0, 0, 1, 0xffffff), -1);
  assert.equal(VFX.addChimney(-3, 5, -1, 3.0), 0);
  assert.equal(VFX.addChimney(Infinity, 5, -1), -1);

  const pMesh = scene.children[0].children[1];
  const vecBefore = tracker.vecAllocs;
  const matBefore = tracker.mat4Allocs;
  const quatBefore = tracker.quatAllocs;
  const colBefore = tracker.colorAllocs;

  /* Flood pool beyond capacity to verify ring-buffer recycling preserves glow anchors. */
  const s1 = VFX.burstStars(0, 2, 0, 40);
  const s2 = VFX.burstPowder(2, 0.2, 0, 1, -1, 50);
  assert.equal(s1, 40);
  assert.equal(s2, 50);

  for (let i = 0; i < 60; i++) VFX.update(0.05, i * 0.05);

  assert.equal(tracker.vecAllocs, vecBefore);
  assert.equal(tracker.mat4Allocs, matBefore);
  assert.equal(tracker.quatAllocs, quatBefore);
  assert.equal(tracker.colorAllocs, colBefore);

  const stMid = VFX.stats();
  assert.ok(stMid.recycled > 0, "expected transient pool recycling");
  assert.equal(stMid.activeGlow, 3, "glow anchors must not be evicted by bursts");
  assert.ok(stMid.activeParticles <= stMid.poolCap);
  assert.ok(pMesh.count <= stMid.poolCap);
  assert.ok(stMid.drawCalls <= 2);

  /* Advance past max burst lifetime (with no chimney emission via dt=0? Instead test pure burst expiry). */
  VFX.dispose();
  VFX.mount(scene, { mood: "midday", instantMood: true, poolSize: 64 });
  assert.equal(VFX.burstStars(0, 1, 0, 12), 12);
  VFX.update(0.016, 0.016);
  assert.equal(VFX.stats().activeStars, 12);
  for (let i = 0; i < 40; i++) VFX.update(0.05, 0.05 * (i + 1));
  const stEnd = VFX.stats();
  assert.equal(stEnd.activeParticles, 0);
  assert.equal(stEnd.drawCalls, 0);
  VFX.dispose();
});

test("mood fade curve: zero impact in midday, smooth fade-in for twilight/aurora, smooth fade-out", () => {
  const { VFX, scene } = makeMockEnv();
  VFX.mount(scene, { mood: "midday", instantMood: true });
  VFX.addGlowAnchor(0, 1, 0, 2, 0xffcc66);
  VFX.update(0.05, 0.05);
  let st = VFX.stats();
  assert.equal(st.auroraTarget, 0);
  assert.equal(st.auroraAlpha, 0);
  assert.equal(st.auroraVisible, false);
  assert.equal(st.glowStrength, 0);
  assert.equal(st.drawCalls, 0);

  for (const m of ["morning", "day", "afternoon"]) {
    VFX.setMood(m, { instant: true });
    VFX.update(0.016, 0.1);
    assert.equal(VFX.stats().auroraVisible, false, `${m} should hide aurora`);
  }

  /* Smooth fade into twilight */
  VFX.setMood("twilight");
  const samples = [];
  for (let i = 0; i < 20; i++) {
    VFX.update(0.1, i * 0.1);
    samples.push(VFX.stats().auroraAlpha);
  }
  assert.ok(samples[0] > 0 && samples[0] < 0.85, "first tick should fade partially");
  for (let i = 1; i < samples.length; i++) assert.ok(samples[i] >= samples[i - 1], "fade-in must be monotonic");
  assert.ok(samples[samples.length - 1] > 0.78);
  assert.equal(VFX.stats().auroraVisible, true);
  assert.ok(VFX.stats().glowStrength > 0.85);

  /* Reach full aurora */
  VFX.setMood("aurora");
  for (let i = 0; i < 50; i++) VFX.update(0.1, 2 + i * 0.1);
  assert.equal(VFX.stats().auroraAlpha, 1);

  /* Smooth fade back out to midday */
  VFX.setMood("midday");
  VFX.update(0.1, 10);
  const midFade = VFX.stats().auroraAlpha;
  assert.ok(midFade > 0 && midFade < 1);
  for (let i = 0; i < 80; i++) VFX.update(0.1, 10.1 + i * 0.1);
  st = VFX.stats();
  assert.equal(st.auroraAlpha, 0);
  assert.equal(st.auroraVisible, false);
  assert.equal(st.drawCalls, 0);

  /* Unknown mood safely falls back to day */
  VFX.setMood("unknown-mood");
  assert.equal(VFX.stats().mood, "day");
  VFX.dispose();
});

test("lite / low quality scales down pool & hides aurora; reduceMotion freezes curl/shimmer & suppresses bursts", () => {
  const { VFX, SD, scene } = makeMockEnv();
  VFX.mount(scene, { mood: "aurora", instantMood: true, quality: "high" });
  const highCap = VFX.stats().poolCap;
  assert.equal(VFX.stats().auroraVisible, true);

  VFX.setQuality("low");
  VFX.update(0.05, 1.0);
  let st = VFX.stats();
  assert.equal(st.lite, true);
  assert.ok(st.poolCap < highCap && st.poolCap === 64);
  assert.equal(st.auroraVisible, false);
  assert.equal(st.auroraAlpha, 0);
  assert.ok(st.drawCalls <= 1);
  const liteSpawn = VFX.burstStars(0, 1, 0, 20);
  assert.ok(liteSpawn > 0 && liteSpawn < 20);

  /* Dynamic SD.E.lite flag respected even when quality is high */
  VFX.setQuality("high");
  VFX.update(0.05, 1.1);
  assert.equal(VFX.stats().lite, false);
  VFX.setQuality("auto");
  SD.E.lite = true;
  VFX.update(0.05, 1.2);
  assert.equal(VFX.stats().lite, true);
  assert.equal(VFX.stats().auroraVisible, false);
  SD.E.lite = false;
  VFX.dispose();

  /* reduceMotion freezes aurora shimmer/time, suppresses bursts, and halts chimney curl */
  VFX.mount(scene, { mood: "aurora", instantMood: true, quality: "high", reduceMotion: true });
  const aurora = scene.children[0].children[0];
  VFX.addChimney(0, 3, 0, 10.0);
  assert.equal(VFX.burstStars(0, 1, 0, 16), 0);
  assert.equal(VFX.burstPowder(0, 0, 0, 1, 0, 16), 0);
  VFX.update(0.1, 5.0);
  const t0 = aurora.material.uniforms.uTime.value;
  assert.equal(aurora.material.uniforms.uShimmer.value, 0);
  VFX.update(0.1, 12.0);
  assert.equal(aurora.material.uniforms.uTime.value, t0, "aurora motionTime must freeze under reduceMotion");

  VFX.setReduceMotion(false);
  assert.equal(aurora.material.uniforms.uShimmer.value, 1);
  assert.equal(VFX.burstStars(0, 1, 0, 10), 10);
  VFX.setReduceMotion(true);
  VFX.update(0.016, 12.1);
  assert.equal(VFX.stats().activeStars, 0, "toggling reduceMotion on clears active burst particles");
  VFX.dispose();
});

test("dispose releases every created geometry, material, texture & instancedMesh cleanly and idempotently", () => {
  const { VFX, scene, tracker } = makeMockEnv();
  VFX.mount(scene, { mood: "aurora", instantMood: true });
  VFX.addGlowAnchor(0, 1, 0, 2, 0xffaa44);
  VFX.burstStars(0, 2, 0, 12);
  VFX.update(0.016, 0.5);
  assert.equal(scene.children.length, 1);

  VFX.dispose();
  assert.equal(scene.children.length, 0);
  for (const g of tracker.geos) assert.equal(g.disposeCalls, 1);
  for (const m of tracker.mats) assert.equal(m.disposeCalls, 1);
  for (const t of tracker.texs) assert.equal(t.disposeCalls, 1);
  for (const im of tracker.instancedMeshes) assert.equal(im.disposeCalls, 1);

  let st = VFX.stats();
  assert.equal(st.mounted, false);
  assert.equal(st.disposed, true);
  assert.equal(st.drawCalls, 0);
  assert.deepEqual({ ...st.resources }, { geometries: 0, materials: 0, textures: 0 });

  /* Second dispose is safe & does not double-dispose */
  VFX.dispose();
  for (const g of tracker.geos) assert.equal(g.disposeCalls, 1);
  for (const m of tracker.mats) assert.equal(m.disposeCalls, 1);
  for (const im of tracker.instancedMeshes) assert.equal(im.disposeCalls, 1);

  /* Post-dispose API calls are safe no-ops */
  assert.equal(VFX.addGlowAnchor(0, 0, 0, 1, 0xffffff), -1);
  assert.equal(VFX.addChimney(0, 0, 0), -1);
  assert.equal(VFX.burstStars(0, 0, 0, 10), 0);
  assert.equal(VFX.burstPowder(0, 0, 0, 1, 0, 10), 0);
  VFX.update(0.1, 1.0);
});

test("P1-3: live SD.E.reduceMotion and SD.Access sensoryCalm re-read in update(), setCalm(bool|null), aurora x0.5, no glow flicker", () => {
  const { VFX, SD, scene, tracker } = makeMockEnv();
  let accessCalm = false;
  SD.Access = { is: (flag) => flag === "sensoryCalm" && accessCalm };

  VFX.mount(scene, { mood: "aurora", instantMood: true, quality: "high" });
  VFX.addGlowAnchor(0, 1, 0, 2.0, 0xffb454);
  const aurora = scene.children[0].children[0];
  const pMesh = scene.children[0].children[1];

  // Normal state: full aurora, bursts allowed, glow flickers across elapsed time
  VFX.update(0.05, 0.5);
  assert.equal(VFX.stats().reduceMotion, false);
  assert.equal(VFX.stats().calm, false);
  assert.equal(VFX.stats().auroraTarget, 1.0);
  assert.equal(aurora.material.uniforms.uAlpha.value, 1.0);
  assert.equal(VFX.burstStars(0, 2, 0, 8), 8);
  const glowA = pMesh.instanceMatrix.array[0];
  VFX.update(0.05, 2.1);
  const glowB = pMesh.instanceMatrix.array[0];
  assert.notEqual(glowA, glowB, "glow should flicker subtly when not calm / not reduceMotion");

  // Flip SD.Access sensoryCalm on dynamically (without calling setCalm)
  const vecBefore = tracker.vecAllocs;
  accessCalm = true;
  VFX.update(0.05, 2.2);
  assert.equal(VFX.stats().calm, true);
  assert.equal(VFX.stats().reduceMotion, true);
  assert.equal(VFX.stats().activeStars, 0, "turning calm on mid-burst clears active burst particles");
  assert.equal(VFX.burstStars(0, 2, 0, 10), 0, "burstStars must no-op when calm");
  assert.equal(VFX.burstPowder(0, 0, 0, 1, 0, 10), 0, "burstPowder must no-op when calm");
  assert.equal(VFX.stats().auroraTarget, 0.5, "aurora target must scale x0.5 in calm");
  for (let i = 0; i < 60; i++) VFX.update(0.1, 2.3 + i * 0.1);
  assert.ok(Math.abs(aurora.material.uniforms.uAlpha.value - 0.5) < 0.005, "aurora alpha settles at x0.5");

  // Glow anchor must have zero flicker under calm
  const calmGlow0 = pMesh.instanceMatrix.array[0];
  VFX.update(0.05, 11.7);
  const calmGlow1 = pMesh.instanceMatrix.array[0];
  assert.equal(calmGlow0, calmGlow1, "glow scale must stay constant (no flicker) in calm");
  assert.equal(tracker.vecAllocs, vecBefore, "zero per-frame Vector3 allocations");

  // setCalm(false) overrides SD.Access; setCalm(null) resumes following SD.Access
  VFX.setCalm(false);
  assert.equal(VFX.isCalm(), false);
  VFX.update(0.05, 12.0);
  assert.equal(VFX.stats().calm, false);
  assert.equal(VFX.stats().auroraTarget, 1.0);
  assert.equal(VFX.burstStars(0, 2, 0, 6), 6);

  VFX.setCalm(null);
  assert.equal(VFX.isCalm(), true);
  VFX.update(0.05, 12.1);
  assert.equal(VFX.stats().calm, true);
  assert.equal(VFX.burstStars(0, 2, 0, 6), 0);

  // Live SD.E.reduceMotion re-read every frame (even when calm is off)
  accessCalm = false;
  VFX.update(0.05, 12.2);
  assert.equal(VFX.stats().reduceMotion, false);
  assert.equal(VFX.burstStars(0, 2, 0, 5), 5);
  SD.E.reduceMotion = true;
  VFX.update(0.05, 12.3);
  assert.equal(VFX.stats().reduceMotion, true);
  assert.equal(VFX.stats().activeStars, 0);
  assert.equal(VFX.burstPowder(0, 0, 0, 1, 0, 5), 0);
  SD.E.reduceMotion = false;
  VFX.update(0.05, 12.4);
  assert.equal(VFX.stats().reduceMotion, false);
  assert.equal(VFX.burstPowder(0, 0, 0, 1, 0, 5), 5);

  // setReduceMotion(true) override stays active even when SD.E.reduceMotion is false
  VFX.setReduceMotion(true);
  VFX.update(0.05, 12.5);
  assert.equal(VFX.stats().reduceMotion, true);
  VFX.setReduceMotion(false);
  VFX.update(0.05, 12.6);
  assert.equal(VFX.stats().reduceMotion, false);

  VFX.dispose();
});

test("M7: twilight snow-sparkles share the single InstancedMesh (<=2 draw calls), respect calm/reduceMotion/lite, and expose getStats()", () => {
  const { VFX, SD, scene, tracker } = makeMockEnv();
  let accessCalm = false;
  SD.Access = { is: (flag) => flag === "sensoryCalm" && accessCalm };

  VFX.mount(scene, { mood: "aurora", instantMood: true, quality: "high", seed: 7 });
  assert.equal(VFX.KIND_SPARKLE, 4);
  assert.deepEqual(VFX.getStats(), VFX.stats());
  assert.equal(VFX.getStats().mounted, true);

  const vecBefore = tracker.vecAllocs;
  const matBefore = tracker.mat4Allocs;

  // Advance ~2.0s in aurora so twilight diamond-dust sparkles emit & drift
  for (let i = 0; i < 40; i++) VFX.update(0.05, i * 0.05);
  let st = VFX.stats();
  assert.ok(st.activeSparkles > 0, `expected twilight sparkles, got ${st.activeSparkles}`);
  assert.ok(st.drawCalls <= 2, "sparkles must NOT add any draw call beyond 2");
  assert.equal(st.activeGlow + st.activeSmoke + st.activeStars + st.activePowder + st.activeSparkles, st.activeParticles);
  assert.equal(tracker.vecAllocs, vecBefore);
  assert.equal(tracker.mat4Allocs, matBefore);

  // Calm clears sparkles immediately and stops spawning new ones
  accessCalm = true;
  VFX.update(0.05, 2.5);
  st = VFX.stats();
  assert.equal(st.activeSparkles, 0);
  for (let i = 0; i < 20; i++) VFX.update(0.05, 2.55 + i * 0.05);
  assert.equal(VFX.stats().activeSparkles, 0);

  // Midday emits zero sparkles even when calm is off
  accessCalm = false;
  VFX.setMood("midday", { instant: true });
  for (let i = 0; i < 20; i++) VFX.update(0.05, 4.0 + i * 0.05);
  assert.equal(VFX.stats().activeSparkles, 0);
  assert.equal(VFX.stats().drawCalls, 0);

  // Lite quality emits zero sparkles in aurora
  VFX.setMood("aurora", { instant: true });
  VFX.setQuality("low");
  for (let i = 0; i < 20; i++) VFX.update(0.05, 6.0 + i * 0.05);
  assert.equal(VFX.stats().activeSparkles, 0);

  VFX.dispose();
});

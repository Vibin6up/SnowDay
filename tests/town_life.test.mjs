/* Unit tests for js/core/town_life.js (SD.TownLife — Wave 4 #12).
   Uses a minimal mock Three.js r128 surface in Node: no browser, no GPU. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const SRC = fs.readFileSync(new URL("../js/core/town_life.js", import.meta.url), "utf8");

function makeMockEnv() {
  const counts = {
    Group: 0,
    BufferGeometry: 0,
    BufferAttribute: 0,
    MeshLambertMaterial: 0,
    MeshBasicMaterial: 0,
    InstancedMesh: 0,
    Matrix4: 0,
    Color: 0,
    Vector3: 0,
    Quaternion: 0,
    Euler: 0,
    geoDisposed: 0,
    matDisposed: 0
  };
  const createdGeos = [];
  const createdMats = [];
  const matrixRefs = new Set();
  const colorRefs = new Set();
  let trackRefs = false;

  class BufferAttribute {
    constructor(array, itemSize) {
      counts.BufferAttribute++;
      this.array = array;
      this.itemSize = itemSize;
      this.count = array.length / itemSize;
      this.needsUpdate = false;
    }
  }

  class BufferGeometry {
    constructor() {
      counts.BufferGeometry++;
      this.attributes = {};
      this.boundingSphere = null;
      this.disposed = false;
      createdGeos.push(this);
    }
    setAttribute(name, attr) {
      this.attributes[name] = attr;
    }
    computeBoundingSphere() {
      this.boundingSphere = { radius: 1 };
    }
    dispose() {
      this.disposed = true;
      counts.geoDisposed++;
    }
  }

  class BaseMaterial {
    constructor(params) {
      this.params = params || {};
      this.disposed = false;
      createdMats.push(this);
    }
    dispose() {
      this.disposed = true;
      counts.matDisposed++;
    }
  }

  class MeshLambertMaterial extends BaseMaterial {
    constructor(params) {
      super(params);
      counts.MeshLambertMaterial++;
    }
  }

  class MeshBasicMaterial extends BaseMaterial {
    constructor(params) {
      super(params);
      counts.MeshBasicMaterial++;
    }
  }

  class Matrix4 {
    constructor() {
      counts.Matrix4++;
      this.elements = new Float32Array(16);
      this.elements[0] = this.elements[5] = this.elements[10] = this.elements[15] = 1;
    }
  }

  class Color {
    constructor(hex) {
      counts.Color++;
      this.r = 1;
      this.g = 1;
      this.b = 1;
      if (hex != null) this.setHex(hex);
    }
    setHex(hex) {
      this.r = ((hex >> 16) & 255) / 255;
      this.g = ((hex >> 8) & 255) / 255;
      this.b = (hex & 255) / 255;
      return this;
    }
    setRGB(r, g, b) {
      this.r = r;
      this.g = g;
      this.b = b;
      return this;
    }
  }

  class Vector3 {
    constructor(x = 0, y = 0, z = 0) {
      counts.Vector3++;
      this.x = x; this.y = y; this.z = z;
    }
  }

  class Quaternion {
    constructor() { counts.Quaternion++; }
  }

  class Euler {
    constructor() { counts.Euler++; }
  }

  class Group {
    constructor() {
      counts.Group++;
      this.name = "";
      this.children = [];
    }
    add(obj) {
      this.children.push(obj);
    }
    remove(obj) {
      const i = this.children.indexOf(obj);
      if (i >= 0) this.children.splice(i, 1);
    }
  }

  class InstancedMesh {
    constructor(geo, mat, maxCount) {
      counts.InstancedMesh++;
      this.isInstancedMesh = true;
      this.geometry = geo;
      this.material = mat;
      this.maxCount = maxCount;
      this.count = maxCount;
      this.frustumCulled = true;
      this.instanceMatrix = {
        array: new Float32Array(maxCount * 16),
        needsUpdate: false
      };
      this.instanceColor = null;
    }
    setMatrixAt(idx, mat) {
      if (trackRefs) matrixRefs.add(mat);
      const off = idx * 16;
      for (let i = 0; i < 16; i++) this.instanceMatrix.array[off + i] = mat.elements[i];
    }
    setColorAt(idx, col) {
      if (trackRefs) colorRefs.add(col);
      if (!this.instanceColor) {
        this.instanceColor = {
          array: new Float32Array(this.maxCount * 3),
          needsUpdate: false
        };
      }
      const off = idx * 3;
      this.instanceColor.array[off] = col.r;
      this.instanceColor.array[off + 1] = col.g;
      this.instanceColor.array[off + 2] = col.b;
    }
    getPos(idx) {
      const off = idx * 16;
      return [
        this.instanceMatrix.array[off + 12],
        this.instanceMatrix.array[off + 13],
        this.instanceMatrix.array[off + 14]
      ];
    }
    getCol(idx) {
      const off = idx * 3;
      return [
        this.instanceColor.array[off],
        this.instanceColor.array[off + 1],
        this.instanceColor.array[off + 2]
      ];
    }
  }

  const THREE = {
    BufferAttribute,
    Float32BufferAttribute: BufferAttribute,
    BufferGeometry,
    MeshLambertMaterial,
    MeshBasicMaterial,
    Matrix4,
    Color,
    Vector3,
    Quaternion,
    Euler,
    Group,
    InstancedMesh
  };

  const scene = new Group();
  const window = { SD: {}, THREE };
  vm.runInNewContext(SRC, { window, THREE, Math, Float32Array, Uint8Array, Number, String, Array, globalThis: window });

  return {
    window,
    SD: window.SD,
    TL: window.SD.TownLife,
    THREE,
    scene,
    counts,
    createdGeos,
    createdMats,
    matrixRefs,
    colorRefs,
    setTrackRefs(v) { trackRefs = v; },
    snapshotCounts() { return { ...counts }; }
  };
}

function dist3(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

test("mounts with strictly <= 2 draw calls and WebGL1-safe geometry", () => {
  const env = makeMockEnv();
  const ok = env.TL.mount(env.scene, { quality: "high" });
  assert.equal(ok, true);

  const st = env.TL.stats();
  assert.equal(st.mounted, true);
  assert.ok(st.drawCalls >= 1 && st.drawCalls <= 2, `drawCalls=${st.drawCalls}`);
  assert.equal(env.scene.children.length, 1);
  assert.equal(env.scene.children[0].children.length, st.drawCalls);
  assert.equal(st.drawCalls, 2);

  const birdMesh = env.scene.children[0].children[0];
  assert.equal(birdMesh.isInstancedMesh, true);
  assert.ok(birdMesh.geometry.attributes.position.count > 100);
  assert.ok(birdMesh.geometry.attributes.normal.count === birdMesh.geometry.attributes.position.count);
  assert.ok(birdMesh.geometry.attributes.color.count === birdMesh.geometry.attributes.position.count);
  assert.equal(birdMesh.material.params.vertexColors, true);
  assert.ok(st.birds === 24 && st.bulbs === 48);

  // Also test birds-only mount (1 draw call)
  env.TL.dispose();
  assert.equal(env.TL.mount(env.scene, { festoons: false }), true);
  assert.equal(env.TL.stats().drawCalls, 1);
  env.TL.dispose();
});

test("snowbirds scatter in a soft arc within 5u and glide back after cooldown", () => {
  const env = makeMockEnv();
  env.TL.mount(env.scene, {
    perches: [[0, 3, 0]],
    festoons: false,
    quality: "low",
    maxBirds: 1,
    reduceMotion: false,
    calm: false
  });
  const birdMesh = env.scene.children[0].children[0];

  // Player far away: bird stays perched near [0, 3, 0]
  for (let i = 0; i < 5; i++) env.TL.update(0.1, 20, 3, 20);
  assert.equal(env.TL.stats().perched, 1);
  const startPos = birdMesh.getPos(0);
  assert.ok(dist3(startPos, [0, 3, 0]) < 0.35, `startPos=${startPos}`);

  // Player enters within 5u -> triggers soft upward scatter arc
  env.TL.update(0.05, 1.5, 3, 0);
  assert.equal(env.TL.stats().flying, 1);

  let maxY = startPos[1];
  let maxDist = 0;
  for (let i = 0; i < 16; i++) {
    env.TL.update(0.1, 1.5, 3, 0);
    const p = birdMesh.getPos(0);
    if (p[1] > maxY) maxY = p[1];
    const d = dist3(p, [0, 3, 0]);
    if (d > maxDist) maxDist = d;
  }
  assert.ok(maxY > 6.0, `expected soft upward arc apex > 6, got ${maxY}`);
  assert.ok(maxDist > 7.0, `expected scatter distance > 7u, got ${maxDist}`);
  assert.equal(env.TL.stats().roosting, 1);

  // Player lingers right on perch: bird stays patiently roosted past cooldown
  for (let i = 0; i < 50; i++) env.TL.update(0.1, 1.5, 3, 0);
  assert.equal(env.TL.stats().roosting, 1);

  // Player steps well away: bird finishes cooldown, glides back, and perches again
  let sawReturning = false;
  for (let i = 0; i < 40; i++) {
    env.TL.update(0.1, 25, 3, 25);
    if (env.TL.stats().flying === 1) sawReturning = true;
  }
  assert.equal(sawReturning, true, "bird should glide back in flight");
  assert.equal(env.TL.stats().perched, 1);
  const endPos = birdMesh.getPos(0);
  assert.ok(dist3(endPos, [0, 3, 0]) < 0.2, `expected return to perch, got ${endPos}`);
  env.TL.dispose();
});

test("dusk lamppost cascade warms lamps one-by-one smoothly and updates festoon glow", () => {
  const env = makeMockEnv();
  const N = 17; // matches LAMPS.length in js/core/town.js

  // Off in daytime, all on at full dusk
  for (let i = 0; i < N; i++) {
    assert.equal(env.TL.lampWarmth(i, N, 0), 0);
    assert.equal(env.TL.lampWarmth(i, N, 0.05), 0);
    assert.equal(env.TL.lampWarmth(i, N, 1), 1);
  }

  // Monotonic in dusk01 for each lamp, and monotonic staggered across lampIdx
  for (const d of [0.15, 0.3, 0.5, 0.7, 0.85, 0.95]) {
    for (let i = 0; i < N - 1; i++) {
      const a = env.TL.lampWarmth(i, N, d);
      const b = env.TL.lampWarmth(i + 1, N, d);
      assert.ok(a >= 0 && a <= 1 && b >= 0 && b <= 1);
      assert.ok(a >= b - 1e-9, `lamp ${i} (${a}) < lamp ${i + 1} (${b}) at dusk=${d}`);
    }
  }
  // At mid-early dusk, first lamp is already warm while last lamp is still dark
  assert.ok(env.TL.lampWarmth(0, N, 0.25) > 0.7);
  assert.equal(env.TL.lampWarmth(N - 1, N, 0.25), 0);
  // At late dusk, middle lamp is fully lit while last lamp is mid-warmup
  assert.equal(env.TL.lampWarmth(8, N, 0.82), 1);
  const lastMid = env.TL.lampWarmth(N - 1, N, 0.82);
  assert.ok(lastMid > 0 && lastMid < 1, `lastMid=${lastMid}`);
  // Edge cases
  const singleMid = env.TL.lampWarmth(0, 1, 0.2);
  assert.ok(singleMid > 0 && singleMid < 1, `singleMid=${singleMid}`);
  assert.equal(env.TL.lampWarmth(0, 0, 0.5), 0);

  // Festoon bulbs visibly shift warm when dusk rises
  env.TL.mount(env.scene, { dusk: 0, quality: "high" });
  const bulbMesh = env.scene.children[0].children[1];
  const dayCol = bulbMesh.getCol(0);
  env.TL.setDusk(1.0);
  const nightCol = bulbMesh.getCol(0);
  assert.ok(nightCol[0] > dayCol[0], "red channel warms at dusk");
  assert.ok(nightCol[2] < dayCol[2], "blue channel lowers into warm amber at dusk");
  env.TL.dispose();
});

test("respects setQuality (including E.lite), setReduceMotion, and setCalm", () => {
  const env = makeMockEnv();
  env.TL.mount(env.scene, { quality: "high" });
  assert.equal(env.TL.stats().birds, 24);
  assert.equal(env.TL.stats().bulbs, 48);

  env.TL.setQuality("med");
  assert.equal(env.TL.stats().birds, 16);
  assert.equal(env.TL.stats().bulbs, 32);

  env.TL.setQuality("low");
  assert.equal(env.TL.stats().birds, 6);
  assert.equal(env.TL.stats().bulbs, 16);

  // auto respects SD.E.lite
  env.SD.E = { lite: true, quality: "auto" };
  env.TL.setQuality("auto");
  assert.equal(env.TL.stats().quality, "low");
  assert.equal(env.TL.stats().birds, 6);
  env.SD.E.lite = false;
  env.TL.setQuality("auto");
  assert.equal(env.TL.stats().quality, "med");
  assert.equal(env.TL.stats().birds, 16);

  // Non-frozen sway moves and pins endpoints at u=0 / u=1
  assert.equal(env.TL.festoonSway(1.2, 0, 0.3, 0.2), 0);
  assert.equal(env.TL.festoonSway(1.2, 1, 0.3, 0.2), 0);
  assert.notEqual(env.TL.festoonSway(1.2, 0.5, 0.3, 0.2), 0);
  assert.notEqual(env.TL.flagSway(1.2, 0.3, 0.15), 0);

  // addPerch expands registered perches cleanly
  const beforePerches = env.TL.stats().perches;
  env.TL.addPerch(10, 4, 10);
  assert.equal(env.TL.stats().perches, beforePerches + 1);

  // Scatter one bird then engage reduceMotion -> calmly settles & freezes sway
  env.TL.update(0.1, -10.5, 3.85, -6.8);
  assert.ok(env.TL.stats().flying >= 1);

  env.TL.setReduceMotion(true);
  assert.equal(env.TL.stats().motionFrozen, true);
  assert.equal(env.TL.stats().flying, 0);
  assert.equal(env.TL.stats().perched, env.TL.stats().birds);
  assert.equal(env.TL.festoonSway(2.5, 0.5, 0.3, 0.2), 0);
  assert.equal(env.TL.flagSway(2.5, 0.3, 0.15), 0);

  const birdMesh = env.scene.children[0].children[0];
  const bulbMesh = env.scene.children[0].children[1];
  const frozenBird = birdMesh.getPos(0);
  const frozenBulb = bulbMesh.getPos(5);
  for (let i = 0; i < 10; i++) env.TL.update(0.1, -10.5, 3.85, -6.8);
  assert.deepEqual(birdMesh.getPos(0), frozenBird);
  assert.deepEqual(bulbMesh.getPos(5), frozenBulb);
  assert.equal(env.TL.stats().flying, 0);

  // Calm mode produces the same freeze independently of reduceMotion
  env.TL.setReduceMotion(false);
  env.TL.setCalm(true);
  assert.equal(env.TL.stats().motionFrozen, true);
  assert.equal(env.TL.festoonSway(3.1, 0.5, 0.3, 0.2), 0);
  assert.equal(env.TL.flagSway(3.1, 0.3, 0.15), 0);
  for (let i = 0; i < 10; i++) env.TL.update(0.1, -10.5, 3.85, -6.8);
  assert.equal(env.TL.stats().flying, 0);
  env.TL.dispose();
});

test("zero per-frame allocations during active update loop", () => {
  const env = makeMockEnv();
  env.TL.mount(env.scene, { quality: "high", dusk: 0.4 });

  // Warmup tick
  env.TL.update(0.016, 100, 0, 100);
  const before = env.snapshotCounts();
  env.setTrackRefs(true);

  // Run 200 frames spanning scatter, roost, return, hopping, and dusk transitions
  for (let f = 0; f < 200; f++) {
    const px = f < 30 ? -10.5 : 40;
    const pz = f < 30 ? -6.8 : 40;
    if (f === 60) env.TL.setDusk(0.75);
    env.TL.update(0.05, px, 3.85, pz);
  }
  const after = env.snapshotCounts();

  for (const key of Object.keys(before)) {
    assert.equal(after[key], before[key], `allocated ${key} during update loop`);
  }
  assert.equal(env.matrixRefs.size, 1, `expected 1 reused Matrix4 ref, got ${env.matrixRefs.size}`);
  assert.ok(env.colorRefs.size <= 1, `expected <= 1 reused Color ref, got ${env.colorRefs.size}`);
  env.TL.dispose();
});

test("dispose removes group and disposes every geometry and material", () => {
  const env = makeMockEnv();
  env.TL.mount(env.scene, { quality: "high" });
  assert.equal(env.createdGeos.length, 2);
  assert.equal(env.createdMats.length, 2);
  assert.equal(env.scene.children.length, 1);

  env.TL.dispose();
  assert.equal(env.scene.children.length, 0);
  assert.equal(env.counts.geoDisposed, 2);
  assert.equal(env.counts.matDisposed, 2);
  assert.ok(env.createdGeos.every((g) => g.disposed));
  assert.ok(env.createdMats.every((m) => m.disposed));

  const st = env.TL.stats();
  assert.equal(st.mounted, false);
  assert.equal(st.disposed, true);
  assert.equal(st.drawCalls, 0);
  assert.equal(st.geometries, 0);
  assert.equal(st.materials, 0);

  // Idempotent double dispose & safe post-dispose update
  env.TL.dispose();
  env.TL.update(0.1, 0, 0, 0);
  assert.equal(env.counts.geoDisposed, 2);
  assert.equal(env.counts.matDisposed, 2);
});

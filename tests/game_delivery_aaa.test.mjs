/* Focused verification for Snowmobile Rally (js/games/delivery.js) AAA polish:
   - Preserved SD.Games.register, window.SD_DELIVERY_TEST, HUD chips (3 only), payout & askCard flow
   - Twin ski-track roostertails, headlight beam, drift banking, jump landing squash-stretch spring
   - Sparkling parcel-toss arc + warm arrival glow, cabin window warmth & curling chimney wisps
   - E.reduceMotion / calmMode / E.lite guards
   - WebGL1 / Three.js r128 shader safety
   - Clean disposal & zero 5-play geometry/material/texture leak */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC_PATH = path.join(ROOT, "js/games/delivery.js");
const BUDGET_PATH = path.join(ROOT, "tests/perf/games-budget.json");
const SRC = fs.readFileSync(SRC_PATH, "utf8");

function makeCanvas2D() {
  const grad = { addColorStop() {} };
  return {
    fillStyle: "", strokeStyle: "", lineWidth: 1, lineCap: "", lineJoin: "",
    font: "", textAlign: "", textBaseline: "",
    clearRect() {}, fillRect() {}, strokeRect() {}, beginPath() {}, closePath() {},
    moveTo() {}, lineTo() {}, arc() {}, arcTo() {}, ellipse() {}, fill() {}, stroke() {},
    save() {}, restore() {}, translate() {}, scale() {},
    fillText() {}, strokeText() {},
    measureText(s) { return { width: String(s).length * 24 }; },
    createLinearGradient() { return grad; },
    createRadialGradient() { return grad; },
    createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h }; },
    putImageData() {}
  };
}

function makeFakeCanvas() {
  const g = makeCanvas2D();
  return { width: 0, height: 0, getContext() { return g; } };
}

function createMockThree(tracker) {
  const track = (kind, obj) => {
    tracker[kind].add(obj);
    return obj;
  };

  class Color {
    constructor(hex) { this.r = 1; this.g = 1; this.b = 1; if (hex != null) this.setHex(hex); }
    setHex(h) {
      this.r = ((h >> 16) & 255) / 255;
      this.g = ((h >> 8) & 255) / 255;
      this.b = (h & 255) / 255;
      return this;
    }
    set(v) { return v && typeof v === "object" ? this.copy(v) : this.setHex(v || 0); }
    copy(c) { this.r = c.r; this.g = c.g; this.b = c.b; return this; }
    clone() { return new Color().copy(this); }
    lerp(c, t) { this.r += (c.r - this.r) * t; this.g += (c.g - this.g) * t; this.b += (c.b - this.b) * t; return this; }
    getHex() { return ((Math.round(this.r * 255) & 255) << 16) | ((Math.round(this.g * 255) & 255) << 8) | (Math.round(this.b * 255) & 255); }
  }

  class Vector3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    setScalar(s) { this.x = this.y = this.z = s; return this; }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
    addScaledVector(v, s) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; }
    toArray(a = []) { a[0] = this.x; a[1] = this.y; a[2] = this.z; return a; }
    clone() { return new Vector3(this.x, this.y, this.z); }
  }

  class Euler {
    constructor(x = 0, y = 0, z = 0, order = "XYZ") { this.x = x; this.y = y; this.z = z; this.order = order; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  }

  class Quaternion {
    constructor() { this.x = 0; this.y = 0; this.z = 0; this.w = 1; }
    copy(q) { this.x = q.x; this.y = q.y; this.z = q.z; this.w = q.w; return this; }
    setFromEuler() { return this; }
  }

  class Matrix4 {
    constructor() { this.elements = new Float32Array(16); this.identity(); }
    identity() { this.elements.fill(0); this.elements[0] = this.elements[5] = this.elements[10] = this.elements[15] = 1; return this; }
    copy(m) { this.elements.set(m.elements); return this; }
    compose() { return this; }
    makeTranslation(x, y, z) { this.identity(); this.elements[12] = x; this.elements[13] = y; this.elements[14] = z; return this; }
  }

  class BufferAttribute {
    constructor(array, itemSize) {
      this.array = array;
      this.itemSize = itemSize;
      this.count = Math.floor(array.length / itemSize);
      this.needsUpdate = false;
    }
    getX(i) { return this.array[i * this.itemSize]; }
    getY(i) { return this.array[i * this.itemSize + 1]; }
    getZ(i) { return this.array[i * this.itemSize + 2]; }
    setX(i, x) { this.array[i * this.itemSize] = x; }
    setY(i, y) { this.array[i * this.itemSize + 1] = y; }
    setZ(i, z) { this.array[i * this.itemSize + 2] = z; }
    setXYZ(i, x, y, z) {
      const j = i * this.itemSize;
      this.array[j] = x; this.array[j + 1] = y; this.array[j + 2] = z;
    }
  }
  class Float32BufferAttribute extends BufferAttribute {
    constructor(arr, itemSize) {
      super(arr instanceof Float32Array ? arr : new Float32Array(arr), itemSize);
    }
  }

  class BufferGeometry {
    constructor() {
      this.attributes = {};
      this.index = null;
      this.userData = {};
      this.disposed = false;
      this.disposeCalls = 0;
      track("geos", this);
    }
    setAttribute(name, attr) { this.attributes[name] = attr; return this; }
    setIndex(idx) { this.index = Array.isArray(idx) ? { array: idx, count: idx.length } : idx; return this; }
    toNonIndexed() { return this.clone(); }
    clone() {
      const g = new BufferGeometry();
      for (const [k, a] of Object.entries(this.attributes)) {
        g.attributes[k] = new BufferAttribute(new Float32Array(a.array), a.itemSize);
      }
      if (this.index) g.index = { array: this.index.array.slice(), count: this.index.count };
      return g;
    }
    applyMatrix4() { return this; }
    rotateX() { return this; }
    translate() { return this; }
    computeVertexNormals() {
      if (!this.attributes.normal && this.attributes.position) {
        this.attributes.normal = new Float32BufferAttribute(new Float32Array(this.attributes.position.count * 3), 3);
      }
      return this;
    }
    computeBoundingSphere() { this.boundingSphere = { radius: 1 }; return this; }
    dispose() { this.disposed = true; this.disposeCalls++; tracker.disposedGeos.add(this); }
  }

  function initTriGeo(g, vertCount, triCount) {
    g.setAttribute("position", new Float32BufferAttribute(new Float32Array(vertCount * 3), 3));
    g.setAttribute("normal", new Float32BufferAttribute(new Float32Array(vertCount * 3), 3));
    g.setIndex(new Array(triCount * 3).fill(0));
    return g;
  }

  class Shape {
    moveTo() {} lineTo() {} closePath() {}
  }

  class PlaneGeometry extends BufferGeometry {
    constructor(w = 1, h = 1, ws = 1, hs = 1) {
      super();
      const verts = (ws + 1) * (hs + 1);
      const tris = ws * hs * 2;
      this.setAttribute("position", new Float32BufferAttribute(new Float32Array(verts * 3), 3));
      this.setAttribute("normal", new Float32BufferAttribute(new Float32Array(verts * 3), 3));
      this.setAttribute("uv", new Float32BufferAttribute(new Float32Array(verts * 2), 2));
      this.setIndex(new Array(tris * 3).fill(0));
    }
  }
  class BoxGeometry extends BufferGeometry { constructor() { super(); initTriGeo(this, 24, 12); } }
  class CylinderGeometry extends BufferGeometry { constructor(_a, _b, _h, n = 8) { super(); initTriGeo(this, n * 2, n * 4); } }
  class ConeGeometry extends BufferGeometry { constructor(_r, _h, n = 8) { super(); initTriGeo(this, n + 2, n * 2); } }
  class SphereGeometry extends BufferGeometry { constructor(_r, a = 8, b = 6) { super(); initTriGeo(this, (a + 1) * (b + 1), a * b * 2); } }
  class TorusGeometry extends BufferGeometry { constructor() { super(); initTriGeo(this, 40, 40); } }
  class OctahedronGeometry extends BufferGeometry { constructor() { super(); initTriGeo(this, 24, 8); } }
  class ShapeGeometry extends BufferGeometry { constructor() { super(); initTriGeo(this, 12, 6); } }
  class ExtrudeGeometry extends BufferGeometry { constructor() { super(); initTriGeo(this, 18, 8); } }

  class Material {
    constructor(opts = {}) {
      Object.assign(this, opts);
      this.userData = this.userData || {};
      this.color = new Color(opts.color != null ? opts.color : 0xffffff);
      this.disposed = false;
      this.disposeCalls = 0;
      track("mats", this);
    }
    dispose() { this.disposed = true; this.disposeCalls++; tracker.disposedMats.add(this); }
  }
  class MeshBasicMaterial extends Material {}
  class MeshLambertMaterial extends Material {}
  class PointsMaterial extends Material {}
  class ShaderMaterial extends Material {
    constructor(opts = {}) {
      super(opts);
      tracker.shaders.push(this);
    }
  }

  class CanvasTexture {
    constructor(cv) {
      this.isTexture = true;
      this.image = cv;
      this.sdCanvas = cv;
      this.offset = { x: 0, y: 0 };
      this.repeat = { set() {} };
      this.userData = {};
      this.listeners = {};
      this.disposed = false;
      this.disposeCalls = 0;
      track("texs", this);
    }
    addEventListener(k, fn) { (this.listeners[k] = this.listeners[k] || []).push(fn); }
    dispose() {
      this.disposed = true; this.disposeCalls++; tracker.disposedTexs.add(this);
      (this.listeners.dispose || []).forEach((fn) => fn());
    }
  }

  class Object3D {
    constructor() {
      this.children = [];
      this.parent = null;
      this.position = new Vector3();
      this.rotation = new Euler();
      this.quaternion = new Quaternion();
      this.scale = new Vector3(1, 1, 1);
      this.matrix = new Matrix4();
      this.visible = true;
      this.userData = {};
    }
    add(o) {
      if (o.parent) o.parent.remove(o);
      o.parent = this;
      this.children.push(o);
      return o;
    }
    remove(o) {
      const i = this.children.indexOf(o);
      if (i >= 0) this.children.splice(i, 1);
      if (o.parent === this) o.parent = null;
    }
    traverse(fn) {
      fn(this);
      for (const c of this.children.slice()) c.traverse(fn);
    }
    clone() {
      const o = new Object3D();
      o.geometry = this.geometry;
      o.material = this.material;
      return o;
    }
  }

  class Group extends Object3D {}
  class Mesh extends Object3D {
    constructor(geometry, material) { super(); this.geometry = geometry; this.material = material; this.isMesh = true; }
  }
  class Points extends Object3D {
    constructor(geometry, material) { super(); this.geometry = geometry; this.material = material; this.isPoints = true; }
  }
  class InstancedMesh extends Mesh {
    constructor(geometry, material, count) {
      super(geometry, material);
      this.isInstancedMesh = true;
      this.count = count;
      this.instanceMatrix = { needsUpdate: false };
      this.matrices = new Array(count);
    }
    setMatrixAt(i, m) { this.matrices[i] = m.elements ? Float32Array.from(m.elements) : m; }
    dispose() { this.instanceDisposed = true; }
  }

  return {
    Color, Vector3, Euler, Quaternion, Matrix4, BufferAttribute, Float32BufferAttribute,
    BufferGeometry, Shape, PlaneGeometry, BoxGeometry, CylinderGeometry, ConeGeometry,
    SphereGeometry, TorusGeometry, OctahedronGeometry, ShapeGeometry, ExtrudeGeometry,
    MeshBasicMaterial, MeshLambertMaterial, PointsMaterial, ShaderMaterial,
    CanvasTexture, Group, Mesh, Points, InstancedMesh,
    RepeatWrapping: 1000, AdditiveBlending: 2, DoubleSide: 2
  };
}

function createHarness(opts = {}) {
  const tracker = {
    geos: new Set(), mats: new Set(), texs: new Set(),
    disposedGeos: new Set(), disposedMats: new Set(), disposedTexs: new Set(),
    shaders: []
  };
  const THREE = createMockThree(tracker);
  const sceneTex = new Set();
  const keyListeners = {};
  let registered = null;
  let updateFn = null;
  let pointerFn = null;
  let lastChips = null;
  let lastBanner = null;
  let finishInfo = null;
  const recorded = [];
  const pickups = [];
  const sfxCalls = [];
  let askCardCalled = 0;
  let earnedCoins = 0;
  const hook = opts.hook || null;

  const E = {
    lite: !!opts.lite,
    reduceMotion: !!opts.reduceMotion,
    paused: false,
    renderer: { capabilities: { getMaxAnisotropy: () => 4 } },
    camera: { fov: 60, aspect: 16 / 9, position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), up: new THREE.Vector3(0, 1, 0), getWorldDirection(v) { return v.set(0, 0, -1); }, updateProjectionMatrix() {} },
    scene: new THREE.Group(),
    world: new THREE.Group(),
    snow: new THREE.Group(),
    snowScroll: { value: { x: 0, y: 0 } },
    uPointScale: { value: 1000 },
    env() { return { fog: 0xdcebf9 }; },
    vmat() { return new THREE.MeshBasicMaterial({ vertexColors: true }); },
    soft(m) { return m; },
    canvasTex(w, h, draw) {
      const cv = makeFakeCanvas(); cv.width = w; cv.height = h;
      draw(cv.getContext("2d"), w, h);
      const t = new THREE.CanvasTexture(cv);
      sceneTex.add(t);
      t.addEventListener("dispose", () => sceneTex.delete(t));
      return t;
    },
    setCamera(p, _l) { E.camera.position.set(p[0], p[1], p[2]); },
    snowAt() {},
    disposeMat(m) {
      if (!m || (m.userData && m.userData.shared)) return;
      for (const k in m) {
        const v = m[k];
        if (v && v.isTexture && !(v.userData && v.userData.shared)) v.dispose();
      }
      if (m.uniforms) {
        for (const k in m.uniforms) {
          const v = m.uniforms[k] && m.uniforms[k].value;
          if (v && v.isTexture && !(v.userData && v.userData.shared)) v.dispose();
        }
      }
      m.dispose();
    },
    dispose(obj) {
      obj.traverse((o) => {
        if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
        if (o.material) {
          if (Array.isArray(o.material)) o.material.forEach((m) => E.disposeMat(m));
          else E.disposeMat(o.material);
        }
        if (o.isInstancedMesh && o.dispose) o.dispose();
      });
      if (obj.parent) obj.parent.remove(obj);
    },
    clearWorld() {
      E.dispose(E.world);
      E.world = new THREE.Group();
      sceneTex.forEach((t) => t.dispose());
      sceneTex.clear();
    }
  };
  E.scene.add(E.world);

  const U = {
    rand: (a, b) => a + (b - a) * 0.5,
    randi: (a, b) => Math.floor((a + b) / 2),
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
    lerp: (a, b, t) => a + (b - a) * t,
    shuffle: (arr) => arr.slice()
  };

  const A = {
    sfx: new Proxy({}, { get: (_t, name) => () => sfxCalls.push(String(name)) }),
    say() {}, rideAudio() {}, ambient() {}
  };

  const Scenery = {
    mountains() {
      const g = new THREE.Group();
      const geo = new THREE.BoxGeometry(); geo.userData.shared = true;
      const mat = new THREE.MeshBasicMaterial(); mat.userData.shared = true;
      g.add(new THREE.Mesh(geo, mat));
      return g;
    },
    forest(list) {
      const g = new THREE.Group();
      const geo = new THREE.ConeGeometry(1, 2, 6);
      const mat = new THREE.MeshBasicMaterial();
      for (let i = 0; i < Math.min(2, list.length); i++) g.add(new THREE.Mesh(geo, mat));
      return g;
    },
    smoke() {
      throw new Error("delivery.js should use its calmMode-safe chimneyWisps instead of S.smoke");
    }
  };

  const kid = {
    root: new THREE.Group(),
    body: new THREE.Group(),
    torso: new THREE.Group(),
    head: new THREE.Group(),
    legs: [new THREE.Group(), new THREE.Group()],
    setRide(id) { kid.ride = id; },
    place(x, z, ry) { kid.root.position.set(x, 0, z); if (ry != null) kid.root.rotation.y = ry; },
    react() {},
    update() {}
  };

  const defaultQuestion = () => ({
    title: "2 + 3 = ?",
    speak: "Two plus three?",
    answers: [
      { text: "4", correct: false },
      { text: "5", correct: true },
      { text: "6", correct: false }
    ]
  });

  const ctx = {
    THREE, E, U, A, Scenery, kid,
    alive: true,
    grade: 3,
    timeScale: 1,
    settings: { calmMode: !!opts.calmMode },
    player: { grade: 3, equip: { sledPaint: "gold" } },
    add(o) { E.world.add(o); return o; },
    every(fn) { updateFn = fn; },
    onPointer(fn) { pointerFn = fn; },
    banner(text) { lastBanner = text; },
    actions() {},
    chips(c) { lastChips = c; },
    pickup(k) { pickups.push(k); },
    gain() { return 2; },
    earned() { return earnedCoins; },
    money(n) { return n ? `+${n}` : ""; },
    nextQuestion: opts.nextQuestion || defaultQuestion,
    async askCard() { askCardCalled++; return true; },
    finish(r) { finishInfo = r; },
    Q: {
      record(q, ok, ms, extra) {
        recorded.push({ q, ok, ms, extra });
        if (ok) earnedCoins += 2;
      }
    }
  };

  const SD = {
    Games: { register(def) { registered = def; } },
    Access: { is: () => false, onChange: () => () => {} },
    Whiteboard: null,
    MathTools: null
  };

  const sandbox = {
    window: {
      SD,
      SD_DELIVERY_TEST: hook,
      innerWidth: 1366,
      innerHeight: 768,
      addEventListener(k, fn) { (keyListeners[k] = keyListeners[k] || []).push(fn); },
      removeEventListener(k, fn) {
        const l = keyListeners[k];
        if (l) { const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); }
      }
    },
    document: {
      createElement() { return makeFakeCanvas(); },
      fonts: null
    },
    console,
    Math,
    Float32Array,
    Uint8Array,
    Array,
    Object,
    String,
    Number,
    Infinity
  };
  sandbox.window.window = sandbox.window;
  vm.runInNewContext(SRC, sandbox, { filename: "delivery.js" });

  function step(n, dt = 1 / 60) {
    for (let i = 0; i < n; i++) updateFn(dt, i * dt);
  }
  function key(type, k) {
    for (const fn of (keyListeners[type] || []).slice()) fn({ type, key: k, preventDefault() {} });
  }
  function findNodes(pred) {
    const out = [];
    E.world.traverse((o) => { if (pred(o)) out.push(o); });
    return out;
  }

  return {
    SD, E, THREE, ctx, tracker, keyListeners, sfxCalls, recorded, pickups,
    get def() { return registered; },
    get chips() { return lastChips; },
    get banner() { return lastBanner; },
    get finishInfo() { return finishInfo; },
    get askCardCalled() { return askCardCalled; },
    get pointerFn() { return pointerFn; },
    step, key, findNodes
  };
}

function checkWebGL1Safe(glsl, label) {
  assert.doesNotMatch(glsl, /\bdFdx\b/, `${label}: must not use dFdx`);
  assert.doesNotMatch(glsl, /\bdFdy\b/, `${label}: must not use dFdy`);
  assert.doesNotMatch(glsl, /\bround\s*\(/, `${label}: must not use round()`);
  assert.doesNotMatch(glsl, /\bpow\s*\(/, `${label}: avoid pow() in WebGL1 shaders`);
  assert.doesNotMatch(glsl, /#version\s+300/, `${label}: must not require GLSL 300 es`);
  assert.doesNotMatch(glsl, /\btexture\s*\(/, `${label}: must not use GLSL 300 texture()`);
}

test("preserves SD.Games.register, SD_DELIVERY_TEST hook, and 3-chip HUD layout", () => {
  const hook = { time: 1, steer: "right", autoDeliver: true };
  const h = createHarness({ hook });
  assert.ok(h.def, "registered game definition");
  assert.equal(h.def.id, "delivery");
  assert.equal(h.def.name, "Snowmobile Rally");
  assert.equal(h.def.unlock.ride, "snowmobile");
  assert.equal(typeof h.def.enter, "function");
  assert.equal(typeof h.def.exit, "function");

  h.def.enter(h.ctx);
  assert.deepEqual(Array.from(h.chips, (c) => c.id), ["stops", "parcels", "turbo"], "exact 3 HUD chips preserved");
  assert.equal(h.chips.length, 3, "no extra HUD chips added");

  // Run through intro -> run -> ask -> deliver -> judge
  h.step(260, 1 / 30);
  assert.ok(hook.state, "SD_DELIVERY_TEST.state written");
  assert.equal(hook.state.phase, "run");

  h.step(550, 1 / 30);
  assert.ok(hook.state.stop >= 1, "completed at least 1 stop via SD_DELIVERY_TEST autoDeliver");
  assert.ok(hook.state.right >= 1, "right answer recorded when steering right");
  assert.ok(h.recorded.length >= 1 && h.recorded[0].ok === true, "ctx.Q.record called with right answer");
  assert.ok(hook.state.coins >= 2, "payout coins credited");

  h.def.exit(h.ctx);
  h.E.clearWorld();
});

test("preserves askCard fallback flow when nextQuestion returns card:true", async () => {
  const h = createHarness({
    nextQuestion: () => ({ card: true, q: { title: "Card Q" } })
  });
  h.def.enter(h.ctx);
  h.step(130, 1 / 30); // finish intro
  h.step(290, 1 / 30); // reach stop 1 -> triggers askOnCard
  await new Promise((r) => setImmediate(r));
  assert.equal(h.askCardCalled, 1, "ctx.askCard called cleanly");
  h.def.exit(h.ctx);
  h.E.clearWorld();
});

test("WebGL1 shader safety on all delivery.js ShaderMaterials", () => {
  const h = createHarness({});
  h.def.enter(h.ctx);
  assert.ok(h.tracker.shaders.length >= 1, "chimney wisps ShaderMaterial registered");
  h.tracker.shaders.forEach((sh, idx) => {
    checkWebGL1Safe(sh.vertexShader || "", `shader[${idx}].vertex`);
    checkWebGL1Safe(sh.fragmentShader || "", `shader[${idx}].fragment`);
  });
  h.def.exit(h.ctx);
  h.E.clearWorld();
});

test("AAA polish features active in normal mode: roostertails, headlight, drift bank, squash-stretch, arrival glow, cabin warmth & wisps", () => {
  const hook = { time: 1, steer: "right", autoDeliver: true };
  const h = createHarness({ hook });
  h.def.enter(h.ctx);

  const pointsObjs = h.findNodes((o) => o.isPoints);
  const rooster = pointsObjs.find((o) => o.geometry.attributes.position.count === 168);
  assert.ok(rooster, "twin ski-track roostertail pool exists (168 points)");
  const chimney = pointsObjs.find((o) => o.geometry.attributes.aSeed && o.geometry.attributes.aSeed.count === 14);
  assert.ok(chimney, "chimney wisps pool exists (14 points)");

  // Headlight beam & cabin warmth additive meshes with zero extra textures
  const additiveMeshes = h.findNodes((o) => o.isMesh && o.material && o.material.blending === h.THREE.AdditiveBlending);
  const headlight = additiveMeshes.find((o) => !o.material.map && o.parent && o.parent.children.includes(h.ctx.kid.root));
  const cabinWarmth = additiveMeshes.find((o) => !o.material.map && o.renderOrder === 2);
  const arrivalGlow = additiveMeshes.find((o) => !!o.material.map && o.renderOrder === 5);
  assert.ok(headlight, "headlight beam accent attached to rider rig");
  assert.ok(cabinWarmth, "cabin window warmth halo mesh attached to cabin group");
  assert.ok(arrivalGlow, "warm parcel arrival glow mesh created");
  assert.equal(headlight.material.depthWrite, false);
  assert.equal(cabinWarmth.material.depthWrite, false);
  assert.equal(arrivalGlow.material.depthWrite, false);
  assert.equal(headlight.visible, true);

  // Verify roostertail buffer references stay identical (zero per-frame allocations)
  const posArrRef = rooster.geometry.attributes.position.array;
  const colArrRef = rooster.geometry.attributes.color.array;

  // Enter run, steer hard right to trigger dynamic drift banking + roostertails
  h.step(130, 1 / 30);
  h.key("keydown", "ArrowRight");
  h.step(20, 1 / 60);
  h.key("keyup", "ArrowRight");

  const rig = headlight.parent;
  assert.ok(Math.abs(rig.rotation.z) > 0.05, `dynamic drift roll banking active (${rig.rotation.z.toFixed(3)})`);
  assert.equal(rooster.geometry.attributes.position.array, posArrRef, "roostertail position array reused");
  assert.equal(rooster.geometry.attributes.color.array, colArrRef, "roostertail color array reused");
  let activeRooster = 0;
  for (let i = 0; i < 168; i++) if (posArrRef[i * 3 + 1] > -100) activeRooster++;
  assert.ok(activeRooster >= 2, `paired ski-track roostertail particles emitted (${activeRooster})`);

  // Advance through stop 1 so cabin opens, chimney wisps curl, and parcel toss + arrival glow trigger
  let sawChimneyMove = false;
  let sawArrivalGlow = false;
  const initPhase = chimney.material.uniforms.uPhase.value;
  // Also verify jump landing squash-stretch spring triggers on plowing a snowdrift
  let minScaleY = 1, maxScaleY = 1;
  for (let i = 0; i < 650; i++) {
    h.step(1, 1 / 30);
    if (rig.scale.y < minScaleY) minScaleY = rig.scale.y;
    if (rig.scale.y > maxScaleY) maxScaleY = rig.scale.y;
    if (chimney.material.uniforms.uPhase.value > initPhase + 0.01) sawChimneyMove = true;
    if (arrivalGlow.visible) sawArrivalGlow = true;
    if (sawChimneyMove && sawArrivalGlow && minScaleY < 0.99 && maxScaleY > 1.0) break;
  }
  assert.equal(sawChimneyMove, true, "chimney wisps animate when cabin is visible in normal mode");
  assert.equal(sawArrivalGlow, true, "warm porch arrival glow blooms when parcel lands");
  assert.ok(minScaleY < 0.99, `squash-stretch spring compresses on boost/landing (${minScaleY.toFixed(3)})`);
  assert.ok(maxScaleY > 1.0, `squash-stretch spring rebounds/stretches (${maxScaleY.toFixed(3)})`);

  h.def.exit(h.ctx);
  assert.equal(headlight.visible, false, "headlight beam turns off on dismount/exit");
  assert.equal(rig.scale.x, 1, "rig.scale reset on exit");
  assert.equal(rig.scale.y, 1, "rig.scale reset on exit");
  assert.equal(h.E.camera.up.y, 1, "camera.up restored on exit");
  h.E.clearWorld();
});

test("respects E.reduceMotion, calmMode, and E.lite guards", () => {
  for (const mode of [{ reduceMotion: true }, { calmMode: true }]) {
    const hook = { time: 1, steer: "right", autoDeliver: true };
    const h = createHarness({ ...mode, hook });
    h.def.enter(h.ctx);
    const chimney = h.findNodes((o) => o.isPoints && o.geometry.attributes.aSeed)[0];
    const headlight = h.findNodes((o) => o.isMesh && o.material && o.material.blending === h.THREE.AdditiveBlending && !o.material.map && o.renderOrder === 3)[0];
    const rig = headlight.parent;
    const cabinWarmth = h.findNodes((o) => o.isMesh && o.material && o.renderOrder === 2)[0];

    h.step(130, 1 / 30);
    h.key("keydown", "ArrowRight");
    h.step(20, 1 / 60);
    h.key("keyup", "ArrowRight");
    assert.ok(Math.abs(rig.rotation.z) <= 0.14, "drift bank clamped gently in calm/reduceMotion");

    // Advance past cabin stop 1: chimney phase must stay frozen at 0!
    h.step(340, 1 / 30);
    assert.equal(chimney.material.uniforms.uPhase.value, 0, "chimney wisps strictly frozen under reduceMotion/calmMode");
    assert.ok(cabinWarmth.material.opacity >= 0.29 && cabinWarmth.material.opacity <= 0.42, "cabin warmth steady without flicker");

    h.def.exit(h.ctx);
    h.E.clearWorld();
  }

  // E.lite halves/caps particle pools cleanly
  const hl = createHarness({ lite: true });
  hl.def.enter(hl.ctx);
  const rooster = hl.findNodes((o) => o.isPoints && o.geometry.attributes.position.count === 96)[0];
  const chimney = hl.findNodes((o) => o.isPoints && o.geometry.attributes.aSeed && o.geometry.attributes.aSeed.count === 8)[0];
  assert.ok(rooster, "E.lite uses compact 96-point roostertail pool");
  assert.ok(chimney, "E.lite uses compact 8-point chimney wisp pool");
  hl.def.exit(hl.ctx);
  hl.E.clearWorld();
});

test("zero leak across 5 full play cycles and respects budget headroom", () => {
  const budget = JSON.parse(fs.readFileSync(BUDGET_PATH, "utf8"));
  assert.equal(budget.places.delivery.callsMax, 62);
  assert.equal(budget.places.delivery.trianglesMax, 63064);
  assert.equal(budget.places.delivery.textures, 48);
  assert.equal(budget.places.delivery.geometries, 366);

  const hook = { time: 1, steer: "right", autoDeliver: true };
  let lastLiveGeos = 0, lastLiveTexs = 0, lastLiveMats = 0;

  for (let play = 0; play < 5; play++) {
    const h = createHarness({ hook });
    h.def.enter(h.ctx);
    h.step(400, 1 / 30);

    // Measure added AAA geometry/texture footprint on play 0
    if (play === 0) {
      const headlight = h.findNodes((o) => o.isMesh && o.renderOrder === 3)[0];
      const cabinWarmth = h.findNodes((o) => o.isMesh && o.renderOrder === 2)[0];
      const arrivalGlow = h.findNodes((o) => o.isMesh && o.renderOrder === 5)[0];
      const addedTris = (headlight.geometry.attributes.position.count / 3)
        + (cabinWarmth.geometry.attributes.position.count / 3)
        + (arrivalGlow.geometry.index.count / 3);
      assert.ok(addedTris <= 100, `tiny added triangle footprint (${addedTris} tris)`);
      assert.equal(headlight.material.map, undefined, "headlight adds 0 textures");
      assert.equal(cabinWarmth.material.map, undefined, "cabin warmth adds 0 textures");
    }

    h.def.exit(h.ctx);
    h.E.clearWorld();

    const nonSharedGeos = [...h.tracker.geos].filter((g) => !(g.userData && g.userData.shared));
    const nonSharedMats = [...h.tracker.mats].filter((m) => !(m.userData && m.userData.shared));
    const nonSharedTexs = [...h.tracker.texs].filter((t) => !(t.userData && t.userData.shared));
    lastLiveGeos += nonSharedGeos.filter((g) => !g.disposed).length;
    lastLiveMats += nonSharedMats.filter((m) => !m.disposed).length;
    lastLiveTexs += nonSharedTexs.filter((t) => !t.disposed).length;
  }

  assert.equal(lastLiveGeos, 0, "zero leaked geometries across 5 plays");
  assert.equal(lastLiveMats, 0, "zero leaked materials across 5 plays");
  assert.equal(lastLiveTexs, 0, "zero leaked textures across 5 plays");
});

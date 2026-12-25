/* Tests for AAA Sled Hill polish (js/games/sled.js) without a browser/GPU. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { ROOT } from "./lib/game.mjs";

const SLED_PATH = path.join(ROOT, "js/games/sled.js");
const SLED_SRC = fs.readFileSync(SLED_PATH, "utf8");
const BUDGET = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/perf/games-budget.json"), "utf8"));

/* ---------- Minimal deterministic Three.js r128 + DOM + Engine harness ---------- */
function createHarness(opts = {}) {
  const tracked = { geos: new Set(), mats: new Set(), texs: new Set(), disposedGeos: 0, disposedMats: 0, disposedTexs: 0 };
  const listenerLog = { added: [], removed: [] };

  class Vec2 {
    constructor(x = 0, y = 0) { this.x = x; this.y = y; }
    set(x, y) { this.x = x; this.y = y; return this; }
  }
  class Vec3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
    addScaledVector(v, s) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; }
    toArray(a = []) { a[0] = this.x; a[1] = this.y; a[2] = this.z; return a; }
    setScalar(s) { this.x = this.y = this.z = s; return this; }
    multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
    clone() { return new Vec3(this.x, this.y, this.z); }
  }
  class Quat {
    constructor() { this.x = 0; this.y = 0; this.z = 0; this.w = 1; }
    setFromEuler(e) { this.x = e.x; this.y = e.y; this.z = e.z; this.w = 1; return this; }
    copy(q) { this.x = q.x; this.y = q.y; this.z = q.z; this.w = q.w; return this; }
  }
  class Euler {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; this.order = "XYZ"; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  }
  class Mat4 {
    constructor() { this.elements = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); }
    identity() { this.elements.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); return this; }
    copy(m) { this.elements.set(m.elements); return this; }
    compose(p, q, s) { this.elements[12] = p.x; this.elements[13] = p.y; this.elements[14] = p.z; this.elements[0] = s.x; this.elements[5] = s.y; this.elements[10] = s.z; return this; }
  }
  class Color {
    constructor(h = 0xffffff) { this.r = 1; this.g = 1; this.b = 1; this.setHex(h); }
    setHex(h) { this.r = ((h >> 16) & 255) / 255; this.g = ((h >> 8) & 255) / 255; this.b = (h & 255) / 255; return this; }
    copy(c) { this.r = c.r; this.g = c.g; this.b = c.b; return this; }
    lerp(c, t) { this.r += (c.r - this.r) * t; this.g += (c.g - this.g) * t; this.b += (c.b - this.b) * t; return this; }
    clone() { const o = new Color(); return o.copy(this); }
    multiplyScalar(s) { this.r *= s; this.g *= s; this.b *= s; return this; }
    getHex() { return ((Math.round(this.r * 255) & 255) << 16) | ((Math.round(this.g * 255) & 255) << 8) | (Math.round(this.b * 255) & 255); }
  }
  class BufferAttr {
    constructor(arr, itemSize) { this.array = arr; this.itemSize = itemSize; this.count = arr.length / itemSize; this.needsUpdate = false; }
    getX(i) { return this.array[i * this.itemSize]; }
    getY(i) { return this.array[i * this.itemSize + 1]; }
    getZ(i) { return this.array[i * this.itemSize + 2]; }
    setY(i, y) { this.array[i * this.itemSize + 1] = y; }
    setXYZ(i, x, y, z) { const j = i * this.itemSize; this.array[j] = x; this.array[j + 1] = y; this.array[j + 2] = z; }
  }
  class Geometry {
    constructor(verts = 3) {
      this.attributes = {
        position: new BufferAttr(new Float32Array(verts * 3), 3),
        normal: new BufferAttr(new Float32Array(verts * 3).fill(1), 3)
      };
      this.index = null;
      this.userData = {};
      this.disposed = false;
      tracked.geos.add(this);
    }
    setAttribute(name, attr) { this.attributes[name] = attr; return this; }
    setIndex(idx) { this.index = Array.isArray(idx) ? { array: new Uint16Array(idx) } : idx; return this; }
    applyMatrix4() { return this; }
    rotateX() { return this; }
    translate() { return this; }
    computeVertexNormals() { return this; }
    computeBoundingSphere() { return this; }
    clone() {
      const g = new Geometry(0);
      for (const [k, v] of Object.entries(this.attributes)) g.attributes[k] = new BufferAttr(new Float32Array(v.array), v.itemSize);
      if (this.index) g.index = { array: new Uint16Array(this.index.array) };
      return g;
    }
    toNonIndexed() {
      const src = this.index ? this.index.array.length : this.attributes.position.count;
      const g = new Geometry(src);
      g.attributes.normal = new BufferAttr(new Float32Array(src * 3).fill(1), 3);
      for (const [k, v] of Object.entries(this.attributes)) {
        if (k === "position" || k === "normal") continue;
        g.attributes[k] = new BufferAttr(new Float32Array(src * v.itemSize), v.itemSize);
      }
      return g;
    }
    dispose() {
      if (!this.disposed) { this.disposed = true; tracked.disposedGeos++; }
    }
  }
  class Material {
    constructor(opts = {}) {
      Object.assign(this, opts);
      this.color = opts.color instanceof Color ? opts.color.clone() : new Color(opts.color == null ? 0xffffff : opts.color);
      this.emissive = opts.emissive instanceof Color ? opts.emissive.clone() : opts.emissive != null ? new Color(opts.emissive) : new Color(0);
      this.opacity = opts.opacity == null ? 1 : opts.opacity;
      this.userData = {};
      this.disposed = false;
      tracked.mats.add(this);
    }
    clone() { return new Material({ ...this, color: this.color.clone(), emissive: this.emissive.clone() }); }
    dispose() { if (!this.disposed) { this.disposed = true; tracked.disposedMats++; } }
  }
  class CanvasTexture {
    constructor(cv) {
      this.sdCanvas = cv;
      this.isTexture = true;
      this.wrapS = this.wrapT = 0;
      this.repeat = new Vec2(1, 1);
      this.offset = new Vec2(0, 0);
      this.userData = {};
      this.disposed = false;
      this._listeners = {};
      tracked.texs.add(this);
    }
    addEventListener(n, fn) { (this._listeners[n] ||= []).push(fn); }
    dispose() {
      if (!this.disposed) {
        this.disposed = true;
        tracked.disposedTexs++;
        (this._listeners.dispose || []).forEach((fn) => fn());
      }
    }
  }
  class Obj3D {
    constructor() {
      this.children = [];
      this.parent = null;
      this.position = new Vec3();
      this.rotation = new Euler();
      this.quaternion = new Quat();
      this.scale = new Vec3(1, 1, 1);
      this.matrix = new Mat4();
      this.matrixAutoUpdate = true;
      this.visible = true;
      this.userData = {};
    }
    add(o) {
      if (!o) return o;
      if (o.parent) o.parent.remove(o);
      o.parent = this;
      this.children.push(o);
      return o;
    }
    remove(o) {
      const i = this.children.indexOf(o);
      if (i >= 0) this.children.splice(i, 1);
      if (o) o.parent = null;
      return this;
    }
    updateMatrix() { this.matrix.compose(this.position, this.quaternion, this.scale); }
    traverse(fn) { fn(this); for (const c of this.children.slice()) c.traverse(fn); }
    clone() {
      const o = new Obj3D();
      o.geometry = this.geometry;
      o.material = this.material;
      o.isMesh = this.isMesh;
      o.isInstancedMesh = this.isInstancedMesh;
      for (const c of this.children) o.add(c.clone());
      return o;
    }
  }
  class Mesh extends Obj3D {
    constructor(g, m) { super(); this.geometry = g; this.material = m; this.isMesh = true; }
  }
  class InstancedMesh extends Mesh {
    constructor(g, m, n) { super(g, m); this.count = n; this.isInstancedMesh = true; this.instanceMatrix = { needsUpdate: false }; }
    setMatrixAt() {}
    dispose() {}
  }
  class Points extends Obj3D {
    constructor(g, m) { super(); this.geometry = g; this.material = m; this.isPoints = true; }
  }
  class Shape { moveTo() {} lineTo() {} closePath() {} }

  const THREE = {
    Vector2: Vec2, Vector3: Vec3, Quaternion: Quat, Euler, Matrix4: Mat4, Color,
    BufferAttribute: BufferAttr, Float32BufferAttribute: BufferAttr, BufferGeometry: Geometry,
    PlaneGeometry: class extends Geometry { constructor() { super(4); } },
    BoxGeometry: class extends Geometry { constructor() { super(8); } },
    CylinderGeometry: class extends Geometry { constructor() { super(8); } },
    ConeGeometry: class extends Geometry { constructor() { super(6); } },
    SphereGeometry: class extends Geometry { constructor() { super(8); } },
    CircleGeometry: class extends Geometry { constructor() { super(6); } },
    TorusGeometry: class extends Geometry { constructor() { super(8); } },
    DodecahedronGeometry: class extends Geometry { constructor() { super(8); } },
    OctahedronGeometry: class extends Geometry { constructor() { super(6); } },
    ShapeGeometry: class extends Geometry { constructor() { super(6); } },
    Shape,
    Group: Obj3D, Object3D: Obj3D, Mesh, InstancedMesh, Points,
    MeshLambertMaterial: Material, MeshBasicMaterial: Material, PointsMaterial: Material,
    CanvasTexture,
    RepeatWrapping: 1000, LinearFilter: 1006, DoubleSide: 2
  };

  const gradientCalls = [];
  function makeCanvas() {
    const ops = [];
    const ctx2d = {
      ops,
      clearRect() {}, fillRect() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, arcTo() {}, ellipse() {},
      fill() {}, stroke() {}, save() {}, restore() {}, translate() {}, rotate() {}, scale() {},
      fillText() {}, strokeText() {}, measureText: (t) => ({ width: String(t).length * 42 }),
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData() {},
      createLinearGradient: (...a) => {
        const stops = [];
        const g = { addColorStop: (o, c) => stops.push([o, c]), stops, args: a };
        gradientCalls.push({ kind: "linear", stops });
        return g;
      },
      createRadialGradient: (...a) => {
        const stops = [];
        const g = { addColorStop: (o, c) => stops.push([o, c]), stops, args: a };
        gradientCalls.push({ kind: "radial", stops });
        return g;
      }
    };
    return { width: 0, height: 0, getContext: () => ctx2d };
  }

  const matCache = {};
  const sceneTex = new Set();
  const prevCloudTex = new CanvasTexture(makeCanvas());
  prevCloudTex.userData.shared = true;
  const skyCloudUniform = { value: prevCloudTex };
  const blobMat = new Material({ color: 0x607090 });
  blobMat.userData.shared = true;
  const scene = new Obj3D();
  const sharedGeo = new Geometry(6);
  sharedGeo.userData.shared = true;

  const E = {
    reduceMotion: !!opts.reduceMotion,
    lite: !!opts.lite,
    paused: false,
    world: new Obj3D(),
    scene,
    sky: { material: { uniforms: { clouds: skyCloudUniform } } },
    snow: new Obj3D(),
    snowScroll: { value: new Vec2() },
    renderer: { capabilities: { getMaxAnisotropy: () => 4 } },
    camera: {
      fov: opts.baseFov || 54,
      aspect: 16 / 9,
      position: new Vec3(0, 5, 12),
      up: new Vec3(0, 1, 0),
      quaternion: new Quat(),
      projUpdates: 0,
      getWorldDirection(v) { return v.set(0, -0.3, -1); },
      updateProjectionMatrix() { this.projUpdates++; }
    },
    setCamera(pos, look) { this.camera.position.set(pos[0], pos[1], pos[2]); this._lastLook = look; },
    toScreen() { return { x: 640, y: 260 }; },
    snowAt() {},
    canvasTex(w, h, draw) {
      const cv = makeCanvas(); cv.width = w; cv.height = h; draw(cv.getContext("2d"), w, h);
      const t = new CanvasTexture(cv); sceneTex.add(t);
      t.addEventListener("dispose", () => sceneTex.delete(t));
      return t;
    },
    mat(color, o) {
      const k = "l" + color + JSON.stringify(o || {});
      if (!matCache[k]) { matCache[k] = new Material({ color, ...(o || {}) }); matCache[k].userData.shared = true; }
      return matCache[k];
    },
    soft(m) { return m; },
    env() { return { fog: 0xcbe2fa }; },
    blobMat() { return blobMat; },
    blobShadow() { return new Mesh(sharedGeo, blobMat); },
    ultraHide(m) { return m; },
    disposeMat(m) {
      if (!m || m.userData.shared) return;
      for (const k in m) { const v = m[k]; if (v && v.isTexture && !(v.userData && v.userData.shared)) v.dispose(); }
      m.dispose();
    },
    dispose(obj) {
      obj.traverse((o) => {
        if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
        if (o.material) E.disposeMat(o.material);
      });
      if (obj.parent) obj.parent.remove(obj);
    },
    clearWorld() {
      this.dispose(this.world);
      this.world = new Obj3D();
      scene.add(this.world);
      sceneTex.forEach((t) => { if (!(t.userData && t.userData.shared)) t.dispose(); });
      sceneTex.clear();
      this.snowScroll.value.set(0, 0);
    },
    animate() {}
  };
  scene.add(E.world);

  const sfxLog = [];
  const makeSfx = () => {
    if (opts.noSfx) return undefined;
    if (opts.partialSfx) return { tap: () => sfxLog.push("tap") };
    const bank = {};
    for (const n of ["tap", "right", "wrong", "boost", "whoosh", "sparkle", "combo", "jump", "land", "crunch", "splat", "pop", "jingle", "tick", "cheer", "win"]) {
      bank[n] = (...a) => sfxLog.push([n, ...a]);
    }
    return bank;
  };
  const A = {
    sfx: makeSfx(),
    say() {},
    isSpeaking: () => false,
    rideAudio() {},
    ambient() {}
  };
  const U = {
    rand: (a, b) => a + (b - a) * 0.42,
    randi: (a, b) => Math.floor((a + b) / 2),
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
    shuffle: (arr) => arr.slice()
  };
  const kid = {
    root: new Obj3D(),
    torso: new Obj3D(),
    body: new Obj3D(),
    head: new Obj3D(),
    legs: [new Obj3D(), new Obj3D()],
    arms: [new Obj3D(), new Obj3D()],
    anchors: { neck: new Obj3D() },
    shadow: new Obj3D(),
    look: opts.kidHasScarf ? { scarf: "red" } : {},
    crouch: 0,
    act: null,
    poseHook: null,
    place(x, z) { this.root.position.x = x; this.root.position.z = z; },
    react(name) { this.lastReact = name; },
    setRide(r) { this.lastRide = r; },
    update() { if (this.poseHook) this.poseHook(this); }
  };

  let registered = null;
  let updateFn = null;
  let pointerFn = null;
  let lastChips = null;
  let lastFinish = null;
  let recorded = [];
  let pickups = [];
  let askCardCalls = 0;

  const win = {
    innerWidth: 1280,
    innerHeight: 720,
    SD_SLED_TEST: opts.hook || null,
    addEventListener(type, fn) { listenerLog.added.push([type, fn]); },
    removeEventListener(type, fn) { listenerLog.removed.push([type, fn]); }
  };
  const actionsEl = { classList: { add() {}, remove() {} } };
  const doc = {
    fonts: null,
    head: { appendChild() {} },
    body: { appendChild() {} },
    getElementById: (id) => (id === "actions" ? actionsEl : id === "sledPickCss" ? {} : null),
    querySelectorAll: () => [],
    createElement: () => ({ id: "", innerHTML: "", textContent: "", style: {}, classList: { toggle() {}, add() {}, remove() {} }, setAttribute() {}, appendChild() {}, remove() {} })
  };

  const SD = {
    Games: { register(def) { registered = def; } },
    Access: { is: () => false, onChange: () => () => {}, stopScan() {} },
    A,
    save: { settings: {}, ownsRide: () => true }
  };
  win.SD = SD;

  const context = vm.createContext({
    window: win, document: doc, SD, THREE, console, Math, Set, Map, Float32Array, Uint8Array, Uint16Array, Date, JSON, Promise, Object, Array, Number, String, Boolean, Error,
    localStorage: { getItem: () => null, setItem() {} }
  });
  vm.runInContext(SLED_SRC, context, { filename: SLED_PATH });

  const makeCtx = (ctxOpts = {}) => {
    updateFn = null; pointerFn = null; lastChips = null; lastFinish = null; recorded = []; pickups = []; askCardCalls = 0;
    let qCount = 0;
    const ctx = {
      E, THREE, U, A, kid, alive: true,
      grade: 3, timeScale: 1,
      player: { id: "p1", grade: 3 },
      settings: { calmMode: !!(ctxOpts.calmMode ?? opts.calmMode), unlockAllGames: true },
      Scenery: {
        forest() {
          const g = new Obj3D();
          g.add(new Mesh(new Geometry(6), E.mat(0xffffff, { vertexColors: true, sparkle: false })));
          return g;
        },
        mountains() {
          return new Mesh(new Geometry(6), E.mat(0x88aadd));
        }
      },
      Q: {
        minReadMs: () => 0,
        rushWait: () => 0,
        record(q, ok, ms, extra) { recorded.push({ q, ok, ms, extra }); return ok ? 2 : 0; }
      },
      add(o) { E.world.add(o); return o; },
      every(fn) { updateFn = fn; },
      onPointer(fn) { pointerFn = fn; },
      banner() {},
      actions() {},
      chips(c) { lastChips = c; },
      settle: () => 0,
      gain: () => 2,
      earned: () => recorded.filter((r) => r.ok).length * 2,
      money: (n) => "+" + n,
      pickup(k) { pickups.push(k); },
      nextQuestion() {
        qCount++;
        if (ctxOpts.useCard) return { card: true, q: { title: "Card Q", answers: [{ text: "4", correct: true }] } };
        return {
          title: `2 + ${qCount} = ?`,
          answers: [
            { text: String(2 + qCount), correct: true },
            { text: String(1 + qCount), correct: false },
            { text: String(3 + qCount), correct: false },
            { text: String(4 + qCount), correct: false }
          ]
        };
      },
      async askCard() { askCardCalls++; return true; },
      finish(r) { lastFinish = r; }
    };
    return ctx;
  };

  return {
    SD, win, E, tracked, matCache, sceneTex, skyCloudUniform, prevCloudTex, listenerLog, sfxLog, gradientCalls, kid,
    get registered() { return registered; },
    get updateFn() { return updateFn; },
    get pointerFn() { return pointerFn; },
    get lastChips() { return lastChips; },
    get lastFinish() { return lastFinish; },
    get recorded() { return recorded; },
    get pickups() { return pickups; },
    get askCardCalls() { return askCardCalls; },
    makeCtx,
    stepFrames(n, dt = 1 / 60) {
      for (let i = 0; i < n; i++) if (updateFn) updateFn(dt);
    }
  };
}

/* ---------- 1. Registration, contract, hooks, chip layout ---------- */
test("preserves SD.Games.register, SD_SLED_TEST hook, payout, and exact 3 HUD chips", () => {
  const H = createHarness({ hook: { time: 2, steer: "right", think: 0.2, tier: "peak", pauseOn: "ask" } });
  assert.ok(H.registered);
  assert.equal(H.registered.id, "sled");
  assert.equal(H.registered.status, "ready");
  assert.equal(typeof H.registered.enter, "function");
  assert.equal(typeof H.registered.exit, "function");

  const ctx = H.makeCtx();
  H.registered.enter(ctx);
  assert.deepEqual(Array.from(H.lastChips, (c) => c.id), ["tier", "gates", "flakes"], "must keep exact 3 HUD chips");
  assert.equal(typeof H.win.SD_SLED_TEST.spawnRamp, "function");
  assert.equal(H.win.SD_SLED_TEST.state.tier, "peak");
  assert.equal(H.win.SD_SLED_TEST.state.phase, "intro");

  // advance until ask triggers pauseOn
  H.stepFrames(300, 1 / 30);
  assert.equal(H.win.SD_SLED_TEST.state.phase, "run");
  assert.equal(H.E.paused, true, "pauseOn='ask' should pause engine");
  H.E.paused = false;

  // finish through a gate round and verify payout recording + preserved chip IDs
  H.stepFrames(240, 1 / 30);
  assert.ok(H.recorded.length >= 1, "should record right gate answer");
  assert.equal(H.recorded[0].ok, true);
  assert.deepEqual(Array.from(H.lastChips, (c) => c.id), ["tier", "gates", "flakes"]);

  // clean exit
  H.registered.exit(ctx);
  assert.equal(H.win.SD_SLED_TEST.spawnRamp, undefined);
});

test("preserves ctx.askCard fallback flow", async () => {
  const H = createHarness({ hook: { time: 2, steer: "right", think: 0.1, tier: "bunny" } });
  const ctx = H.makeCtx({ useCard: true });
  H.registered.enter(ctx);
  H.stepFrames(320, 1 / 30);
  await Promise.resolve();
  assert.ok(H.askCardCalls >= 1, "should route card questions to ctx.askCard");
  H.registered.exit(ctx);
});

/* ---------- 2. WebGL1 safety + zero per-frame allocations ---------- */
test("classic IIFE script is WebGL1 / Three.js r128 safe with zero ES module syntax", () => {
  assert.match(SLED_SRC, /"use strict"/);
  assert.doesNotMatch(SLED_SRC, /^\s*(import|export)\s/m);
  assert.doesNotMatch(SLED_SRC, /\b(dFdx|dFdy|gl_FragDepth)\b/);
  assert.doesNotMatch(SLED_SRC, /(?<!Math\.)\bround\s*\(/);
  assert.doesNotMatch(SLED_SRC, /ShaderMaterial|onBeforeCompile/);
  assert.match(SLED_SRC, /\}\)\(window\.SD\);/);
  // ensure no Math.pow inside GLSL (none exists) and no wk.find closure allocation
  assert.doesNotMatch(SLED_SRC, /wk\.find\s*\(/);
});

/* ---------- 3. Alpine glow warmth & budget guard ---------- */
test("uses shared warm gateMat and gradient alpine glow on gates/banners without extra draw calls", () => {
  const H = createHarness({ hook: { time: 2, steer: "right", think: 0.2, tier: "pine" } });
  const ctx = H.makeCtx();
  H.registered.enter(ctx);

  const warmGateMats = Object.values(H.matCache).filter((m) => m.emissive && m.emissive.getHex() === 0xffc978);
  assert.equal(warmGateMats.length, 1, "one shared cached gateMat for gates + finish arch");
  assert.ok(H.gradientCalls.length > 0, "drawGate/drawFinish paint warm alpine gradients");

  // count visible meshes/points during run (pooled hidden obstacles don't draw)
  H.stepFrames(120, 1 / 30);
  let visCount = 0;
  const countVis = (o) => {
    if (!o.visible) return;
    if (o.isMesh || o.isPoints) visCount++;
    for (const c of o.children) countVis(c);
  };
  countVis(H.E.world);
  assert.ok(visCount <= BUDGET.places.sled.callsMax, `visible mesh count ${visCount} must stay <= callsMax ${BUDGET.places.sled.callsMax}`);

  H.registered.exit(ctx);
});

/* ---------- 4. Boost-gate ribbons, whoosh SFX, safely guarded audio ---------- */
test("fires whoosh/boost/right/sparkle SFX and emits particles on boost-gate pass", () => {
  const H = createHarness({ hook: { time: 2, steer: "right", think: 0.1, tier: "bunny" } });
  const ctx = H.makeCtx();
  H.registered.enter(ctx);
  H.stepFrames(520, 1 / 30);

  const names = H.sfxLog.map((x) => (Array.isArray(x) ? x[0] : x));
  assert.ok(names.includes("whoosh"), "whoosh accent should fire on boost-gate launch/pass");
  assert.ok(names.includes("right"), "right SFX should fire");
  assert.ok(names.includes("boost"), "boost SFX should fire");
  assert.ok(names.includes("sparkle"), "sparkle SFX should fire");

  const pts = [];
  H.E.world.traverse((o) => { if (o.isPoints) pts.push(o); });
  const liveCount = (p) => {
    const a = p.geometry.attributes.position.array;
    let n = 0;
    for (let i = 1; i < a.length; i += 3) if (a[i] > -5000) n++;
    return n;
  };
  assert.ok(pts.some((p) => liveCount(p) > 0), "particle pools should actively emit snow/ribbons");
  H.registered.exit(ctx);
});

test("safely guards missing or partial SD.A.sfx without throwing", () => {
  for (const mode of [{ noSfx: true }, { partialSfx: true }]) {
    const H = createHarness({ ...mode, hook: { time: 2, steer: "right", think: 0.1, tier: "peak" } });
    const ctx = H.makeCtx();
    assert.doesNotThrow(() => {
      H.registered.enter(ctx);
      H.stepFrames(450, 1 / 30);
      H.win.SD_SLED_TEST.spawnRamp(2, 0);
      H.stepFrames(120, 1 / 30);
      H.registered.exit(ctx);
    });
  }
});

/* ---------- 5. Jump landing squash-stretch spring + powder puff burst ---------- */
test("applies volume-preserving squash-stretch spring on jump launch & landing and resets cleanly", () => {
  const H = createHarness({ hook: { time: 2, steer: "right", think: 0.1, tier: "peak" } });
  const ctx = H.makeCtx();
  H.registered.enter(ctx);
  H.stepFrames(120, 1 / 30); // enter run phase

  // find rig (parent of kid.root)
  const rig = H.kid.root.parent;
  assert.ok(rig, "kid should be mounted on rig");

  H.win.SD_SLED_TEST.spawnRamp(2, rig.position.x);
  let minY = 1, maxY = 1;
  for (let i = 0; i < 160; i++) {
    H.stepFrames(1, 1 / 60);
    const sy = rig.scale.y, sx = rig.scale.x, sz = rig.scale.z;
    if (sy < minY) minY = sy;
    if (sy > maxY) maxY = sy;
    // volume preservation sx * sy * sz ≈ 1
    assert.ok(Math.abs(sx * sy * sz - 1) < 0.05, `squash-stretch must preserve volume, got ${sx},${sy},${sz}`);
  }
  assert.ok(maxY > 1.05, `expected launch stretch > 1.05, got ${maxY}`);
  assert.ok(minY < 0.94, `expected landing squash < 0.94, got ${minY}`);
  assert.ok(Math.abs(rig.scale.y - 1) < 0.05, `spring should settle near 1, got ${rig.scale.y}`);

  H.registered.exit(ctx);
  assert.equal(rig.scale.x, 1);
  assert.equal(rig.scale.y, 1);
  assert.equal(rig.scale.z, 1);
});

/* ---------- 6. Smooth banked camera lean + gentle speed FOV + exit restore ---------- */
test("banks camera smoothly, lifts FOV gently during run, and restores FOV/up cleanly on exit", () => {
  const baseFov = 54;
  const H = createHarness({ baseFov, hook: { time: 2, steer: "right", think: 0.1, tier: "peak" } });
  const ctx = H.makeCtx();
  H.registered.enter(ctx);
  H.stepFrames(110, 1 / 30); // get into run phase

  // steer right then left to induce smooth banking
  let sawBank = false, maxFov = baseFov;
  H.pointerFn({ type: "down", x: 100, y: 300 });
  for (let i = 0; i < 180; i++) {
    if (i === 5) H.pointerFn({ type: "move", x: 900, y: 300 });
    if (i === 70) H.pointerFn({ type: "move", x: 200, y: 300 });
    H.stepFrames(1, 1 / 60);
    if (Math.abs(H.E.camera.up.x) > 0.01) sawBank = true;
    if (H.E.camera.fov > maxFov) maxFov = H.E.camera.fov;
    assert.ok(H.E.camera.fov <= 76.01, `FOV ${H.E.camera.fov} must stay gentle <= 76`);
  }
  assert.ok(sawBank, "camera should bank smoothly into carving turns");
  assert.ok(maxFov > baseFov + 5, `expected gentle FOV excitement above ${baseFov}, got ${maxFov}`);

  H.registered.exit(ctx);
  assert.equal(H.E.camera.fov, baseFov, "camera FOV must be restored on exit");
  assert.equal(H.E.camera.up.x, 0);
  assert.equal(H.E.camera.up.y, 1);
  assert.equal(H.E.camera.up.z, 0);
});

/* ---------- 7. reduceMotion, calmMode, and E.lite guards ---------- */
test("disables camera bank, FOV kick, and squash-stretch under reduceMotion and calmMode", () => {
  for (const cfg of [{ reduceMotion: true }, { calmMode: true }]) {
    const baseFov = 54;
    const H = createHarness({ ...cfg, baseFov, hook: { time: 2, steer: "right", think: 0.1, tier: "peak" } });
    const ctx = H.makeCtx();
    H.registered.enter(ctx);
    const rig = H.kid.root.parent;
    H.stepFrames(120, 1 / 30);
    H.win.SD_SLED_TEST.spawnRamp(2, rig.position.x);
    H.pointerFn({ type: "down", x: 100, y: 300 });
    H.pointerFn({ type: "move", x: 950, y: 300 });
    for (let i = 0; i < 160; i++) {
      H.stepFrames(1, 1 / 60);
      assert.equal(H.E.camera.up.x, 0, "camera bank disabled in calm/reduceMotion");
      assert.equal(H.E.camera.up.y, 1);
      assert.equal(H.E.camera.fov, baseFov, "FOV excitement disabled in calm/reduceMotion");
      assert.equal(rig.scale.y, 1, "squash-stretch disabled in calm/reduceMotion");
    }
    H.registered.exit(ctx);
  }
});

test("runs cleanly under E.lite with reduced particle activity", () => {
  const measure = (lite) => {
    const H = createHarness({ lite, hook: { time: 1.5, steer: "right", think: 0.2, tier: "peak" } });
    const ctx = H.makeCtx();
    H.registered.enter(ctx);
    H.stepFrames(140, 1 / 30);
    let live = 0;
    H.E.world.traverse((o) => {
      if (!o.isPoints) return;
      const a = o.geometry.attributes.position.array;
      for (let i = 1; i < a.length; i += 3) if (a[i] > -5000) live++;
    });
    H.registered.exit(ctx);
    return live;
  };
  const fullLive = measure(false);
  const liteLive = measure(true);
  assert.ok(liteLive > 0, "E.lite should still show snow spray");
  assert.ok(liteLive <= fullLive, `E.lite particles (${liteLive}) should not exceed full (${fullLive})`);
});

/* ---------- 8. Zero 5-play disposal leak + listener/sky restoration ---------- */
test("cleanly disposes all non-shared geometries, materials, textures, and listeners across 5 plays", () => {
  const H = createHarness({ hook: { time: 2, steer: "right", think: 0.1, tier: "bunny" } });
  const prevListeners = H.listenerLog.added.length;
  for (let play = 0; play < 5; play++) {
    const ctx = H.makeCtx();
    H.registered.enter(ctx);
    H.stepFrames(180, 1 / 30);
    H.registered.exit(ctx);
    H.E.clearWorld();

    assert.equal(H.skyCloudUniform.value, H.prevCloudTex, `play ${play + 1}: sky clouds texture must be restored`);
    const leakedGeos = [...H.tracked.geos].filter((g) => !g.userData.shared && !g.disposed).length;
    const leakedMats = [...H.tracked.mats].filter((m) => !m.userData.shared && !m.disposed).length;
    const leakedTexs = [...H.tracked.texs].filter((t) => !t.userData.shared && !t.disposed).length;
    assert.equal(leakedGeos, 0, `play ${play + 1}: leaked ${leakedGeos} geometries`);
    assert.equal(leakedMats, 0, `play ${play + 1}: leaked ${leakedMats} materials`);
    assert.equal(leakedTexs, 0, `play ${play + 1}: leaked ${leakedTexs} textures`);
    assert.equal(H.kid.anchors.neck.children.length, 0, `play ${play + 1}: scarf must be detached`);
  }
  assert.equal(H.listenerLog.added.length - prevListeners, H.listenerLog.removed.length, "window listeners must balance");
});

/* AAA Snowman Workshop Polish verification:
   - SD.Games.register & SD_SNOWMAN_TEST hook preservation, ctx.ask / payout pickups / HUD chip layout
   - WebGL1 / Three.js r128 shader safety (no dFdx/dFdy/fwidth/round/pow/GLSL3; ordered smoothstep)
   - E.reduceMotion, E.lite, and calmMode guards (static + dynamic runtime)
   - Safe SD.A.sfx fallback when ctx.A.sfx is absent
   - 5-play disposal hygiene (every created geometry/material/texture/InstancedMesh disposed; shared mats untouched)
   - Zero per-frame Three.js object allocations across roll, decorate, and photo/done frames */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const FILE = path.resolve("js/games/snowman.js");
const src = fs.readFileSync(FILE, "utf8");

function makeMockEnv({ reduceMotion = false, lite = false, calmMode = false, useOnlySdSfx = false, noSfx = false, testHook = null } = {}) {
  const stats = {
    geos: [], mats: [], texs: [], instanced: [],
    frameAllocs: 0, countingAllocs: false,
    disposedShared: 0,
    sfxCalls: [], chipsCalls: [], pickups: [], askCalls: 0, finishCalls: 0
  };
  const tickAlloc = () => { if (stats.countingAllocs) stats.frameAllocs++; };

  class Vec3 {
    constructor(x = 0, y = 0, z = 0) { tickAlloc(); this.x = x; this.y = y; this.z = z; this.isVector3 = true; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    setScalar(s) { this.x = this.y = this.z = s; return this; }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
    addScaledVector(v, s) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; }
    crossVectors(a, b) {
      const x = a.y * b.z - a.z * b.y, y = a.z * b.x - a.x * b.z, z = a.x * b.y - a.y * b.x;
      return this.set(x, y, z);
    }
    normalize() { const l = Math.hypot(this.x, this.y, this.z) || 1; return this.set(this.x / l, this.y / l, this.z / l); }
    project() { return this.set(0, 0, 0); }
    applyMatrix4(m) {
      const e = m.elements, x = this.x, y = this.y, z = this.z;
      this.x = e[0] * x + e[4] * y + e[8] * z + e[12];
      this.y = e[1] * x + e[5] * y + e[9] * z + e[13];
      this.z = e[2] * x + e[6] * y + e[10] * z + e[14];
      return this;
    }
  }
  class Quat {
    constructor(x = 0, y = 0, z = 0, w = 1) { tickAlloc(); this.x = x; this.y = y; this.z = z; this.w = w; }
    setFromAxisAngle(ax, a) { const s = Math.sin(a / 2); this.x = ax.x * s; this.y = ax.y * s; this.z = ax.z * s; this.w = Math.cos(a / 2); return this; }
    premultiply() { return this; }
  }
  class Mat4 {
    constructor() { tickAlloc(); this.elements = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); }
    identity() { this.elements.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); return this; }
    makeTranslation(x, y, z) { this.identity(); this.elements[12] = x; this.elements[13] = y; this.elements[14] = z; return this; }
    makeRotationX(a) { this.identity(); const c = Math.cos(a), s = Math.sin(a); this.elements[5] = c; this.elements[6] = s; this.elements[9] = -s; this.elements[10] = c; return this; }
    makeRotationY(a) { this.identity(); const c = Math.cos(a), s = Math.sin(a); this.elements[0] = c; this.elements[2] = -s; this.elements[8] = s; this.elements[10] = c; return this; }
    scale(v) { const e = this.elements; e[0] *= v.x; e[1] *= v.x; e[2] *= v.x; e[4] *= v.y; e[5] *= v.y; e[6] *= v.y; e[8] *= v.z; e[9] *= v.z; e[10] *= v.z; return this; }
    setPosition(x, y, z) { this.elements[12] = x; this.elements[13] = y; this.elements[14] = z; return this; }
    multiply() { return this; }
    compose(p, q, s) { this.identity(); this.elements[0] = s.x; this.elements[5] = s.y; this.elements[10] = s.z; this.elements[12] = p.x; this.elements[13] = p.y; this.elements[14] = p.z; return this; }
  }
  class Color {
    constructor(c = 0xffffff) { tickAlloc(); this.r = 1; this.g = 1; this.b = 1; this.set(c); }
    set(c) { if (typeof c === "number") this.setHex(c); return this; }
    setHex(h) { this.r = ((h >> 16) & 255) / 255; this.g = ((h >> 8) & 255) / 255; this.b = (h & 255) / 255; return this; }
    setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; return this; }
    copy(c) { this.r = c.r; this.g = c.g; this.b = c.b; return this; }
    lerp() { return this; }
    multiplyScalar() { return this; }
  }
  class Attr {
    constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; this.needsUpdate = false; this.usage = 0; }
    setUsage(u) { this.usage = u; return this; }
  }
  class Geo {
    constructor(kind = "BufferGeometry") {
      tickAlloc();
      this.kind = kind;
      this.attributes = { position: new Attr(new Float32Array(24), 3) };
      this.userData = {};
      this.disposed = false;
      this.disposeCount = 0;
      stats.geos.push(this);
    }
    setAttribute(k, v) { this.attributes[k] = v; return this; }
    setIndex(idx) { this.index = idx; return this; }
    computeVertexNormals() { return this; }
    dispose() { this.disposed = true; this.disposeCount++; }
  }
  class Mat {
    constructor(kind = "Material", opts = {}) {
      tickAlloc();
      this.kind = kind;
      Object.assign(this, opts);
      this.color = opts.color instanceof Color ? opts.color : new Color(opts.color || 0xffffff);
      this.userData = {};
      this.disposed = false;
      this.disposeCount = 0;
      stats.mats.push(this);
    }
    dispose() {
      if (this.userData.shared) stats.disposedShared++;
      this.disposed = true;
      this.disposeCount++;
    }
  }
  class Tex {
    constructor() {
      tickAlloc();
      this.isTexture = true;
      this.userData = {};
      this.needsUpdate = false;
      this.disposed = false;
      this.disposeCount = 0;
      stats.texs.push(this);
    }
    dispose() { this.disposed = true; this.disposeCount++; }
  }
  class Obj3D {
    constructor() {
      this.children = [];
      this.parent = null;
      this.position = new Vec3();
      this.rotation = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
      this.scale = new Vec3(1, 1, 1);
      this.quaternion = new Quat();
      this.visible = true;
      this.renderOrder = 0;
      this.frustumCulled = true;
    }
    add(c) { if (!c) return this; if (c.parent) c.parent.remove(c); c.parent = this; this.children.push(c); return this; }
    remove(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parent = null; return this; }
    traverse(fn) { fn(this); for (const c of this.children.slice()) c.traverse(fn); }
    lookAt() {}
  }
  class Mesh extends Obj3D {
    constructor(g, m) { super(); this.isMesh = true; this.geometry = g; this.material = m; }
  }
  class InstancedMesh extends Mesh {
    constructor(g, m, n) {
      tickAlloc();
      super(g, m);
      this.isInstancedMesh = true;
      this.capacity = n;
      this.count = n;
      this.instanceMatrix = { needsUpdate: false };
      this.disposed = false;
      this.disposeCount = 0;
      stats.instanced.push(this);
    }
    setMatrixAt() {}
    dispose() { this.disposed = true; this.disposeCount++; }
  }

  const THREE = {
    Group: Obj3D, Mesh, InstancedMesh,
    Points: class Points extends Mesh { constructor(g, m) { super(g, m); this.isPoints = true; } },
    Sprite: class Sprite extends Obj3D { constructor(m) { super(); this.isSprite = true; this.material = m; } },
    Vector3: Vec3, Quaternion: Quat, Matrix4: Mat4, Color,
    BufferGeometry: Geo,
    BufferAttribute: Attr,
    InstancedBufferAttribute: Attr,
    PlaneGeometry: class extends Geo { constructor() { super("PlaneGeometry"); } },
    SphereGeometry: class extends Geo { constructor() { super("SphereGeometry"); } },
    CylinderGeometry: class extends Geo { constructor() { super("CylinderGeometry"); } },
    ConeGeometry: class extends Geo { constructor() { super("ConeGeometry"); } },
    BoxGeometry: class extends Geo { constructor() { super("BoxGeometry"); } },
    TorusGeometry: class extends Geo { constructor() { super("TorusGeometry"); } },
    RingGeometry: class extends Geo { constructor() { super("RingGeometry"); } },
    ExtrudeGeometry: class extends Geo { constructor() { super("ExtrudeGeometry"); } },
    Shape: class { moveTo() {} lineTo() {} },
    ShaderMaterial: class extends Mat { constructor(o) { super("ShaderMaterial", o); } },
    MeshBasicMaterial: class extends Mat { constructor(o) { super("MeshBasicMaterial", o); } },
    SpriteMaterial: class extends Mat { constructor(o) { super("SpriteMaterial", o); } },
    CanvasTexture: Tex,
    DynamicDrawUsage: 35048,
    DoubleSide: 2,
    AdditiveBlending: 2,
    LinearFilter: 1006
  };

  const makeEl = (tag = "div") => {
    const classes = new Set();
    const listeners = {};
    const children = [];
    const subs = new Map();
    const el = {
      tagName: tag.toUpperCase(),
      id: "",
      textContent: "",
      innerHTML: "",
      offsetWidth: 360, offsetHeight: 40, offsetLeft: 16,
      style: {},
      dataset: {},
      width: 256, height: 256,
      onclick: null,
      _children: children,
      classList: {
        add(c) { classes.add(c); },
        remove(c) { classes.delete(c); },
        toggle(c, on) { if (on == null) { if (classes.has(c)) classes.delete(c); else classes.add(c); } else if (on) classes.add(c); else classes.delete(c); },
        contains(c) { return classes.has(c); }
      },
      appendChild(ch) { children.push(ch); if (ch.id === "smLayer") doc._lastLayer = ch; return ch; },
      remove() {},
      addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
      dispatch(type, ev) { for (const fn of (listeners[type] || [])) fn(ev); },
      querySelector(sel) {
        if (!subs.has(sel)) subs.set(sel, makeEl(sel === "button" ? "button" : "div"));
        return subs.get(sel);
      },
      querySelectorAll() { return []; },
      getBoundingClientRect() { return { top: 420 }; },
      getContext() {
        return {
          globalCompositeOperation: "source-over", filter: "none", strokeStyle: "", fillStyle: "", lineWidth: 1, lineCap: "round",
          save() {}, restore() {}, translate() {}, rotate() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fill() {}, ellipse() {}, arc() {}, setLineDash() {}, drawImage() {},
          createRadialGradient() { return { addColorStop() {} }; }
        };
      },
      toDataURL() { return "data:image/jpeg;base64,AA=="; }
    };
    return el;
  };

  const doc = {
    head: makeEl("head"),
    body: makeEl("body"),
    getElementById(id) {
      if (id === "smCss") return doc._css || null;
      if (id === "qCard") return null;
      return null;
    },
    createElement(tag) {
      const e = makeEl(tag);
      if (tag === "style") doc._css = e;
      return e;
    }
  };

  const sharedGeoCache = new Map();
  const sharedMat = new Mat("SharedVMat");
  sharedMat.userData.shared = true;
  const disposeTree = (obj) => {
    obj.traverse((o) => {
      if (o.geometry && !o.geometry.userData.shared && o.geometry.dispose) o.geometry.dispose();
      if (o.material && !o.material.userData?.shared && o.material.dispose) o.material.dispose();
      if (o.isInstancedMesh && o.dispose) o.dispose();
    });
    if (obj.parent) obj.parent.remove(obj);
  };

  const E = {
    reduceMotion, lite, quality: "low", camSpeed: 3,
    uPointScale: { value: 180 },
    camera: { fov: 42, position: new Vec3(0, 7, 12) },
    scene: new Obj3D(),
    world: new Obj3D(),
    renderer: { info: { render: { calls: 30, triangles: 50000 } }, render() {}, domElement: { width: 800, height: 600 } },
    geo(key, fn) { if (!sharedGeoCache.has(key)) { const g = fn(); g.userData.shared = true; sharedGeoCache.set(key, g); } return sharedGeoCache.get(key); },
    merge(parts) {
      if (Array.isArray(parts)) for (const p of parts) if (p && p.g && !p.g.userData.shared && p.g.dispose) p.g.dispose();
      return new Geo("MergedGeometry");
    },
    clearWorld() { disposeTree(E.world); E.world = new Obj3D(); E.scene.add(E.world); },
    vmat() { return sharedMat; },
    mat() { return sharedMat; },
    mesh(g, m, x = 0, y = 0, z = 0) { const mm = new Mesh(g, m); mm.position.set(x, y, z); return mm; },
    blobShadow() { return new Mesh(sharedGeoCache.get("sh") || (() => { const g = new Geo("Shadow"); g.userData.shared = true; sharedGeoCache.set("sh", g); return g; })(), sharedMat); },
    dispose: disposeTree,
    disposeMat(m) { if (m && !m.userData?.shared && m.dispose) m.dispose(); },
    toScreen() { return { x: 100, y: 100 }; }
  };

  const sfxObj = {};
  for (const k of ["tap", "pop", "snowPack", "bump", "chime", "sparkle", "combo", "whoosh", "crunch", "ding", "cheer", "jingle", "wrong"]) {
    sfxObj[k] = (...args) => stats.sfxCalls.push([k, ...args]);
  }
  const SD = {
    save: { settings: { calmMode } },
    A: noSfx ? undefined : { sfx: sfxObj, say() {} },
    Q: { breakCount: (n) => n },
    Games: { registered: null, register(def) { this.registered = def; } }
  };
  const win = { SD, SD_SNOWMAN_TEST: testHook, innerWidth: 1280, innerHeight: 720 };

  const sandbox = {
    window: win, document: doc, performance: { now: () => 0 },
    console, Math, Float32Array, Uint16Array, Uint32Array, Promise, Set, Map, Object, Array, Number, String, Boolean,
    setTimeout: (fn) => { return { fn }; }, clearTimeout() {},
    setInterval: () => 1, clearInterval() {}
  };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: FILE });

  const makeCtx = () => {
    const everyFns = [];
    const ptrFns = [];
    let actions = [];
    const ctx = {
      E, THREE, alive: true,
      U: {
        clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
        rand: (a, b) => a + (b - a) * 0.5,
        pick: (arr) => arr[0],
        esc: (s) => String(s)
      },
      A: (useOnlySdSfx || noSfx) ? {} : { sfx: sfxObj, say() {} },
      Scenery: {
        ground: () => new Obj3D(), mountains: () => new Obj3D(), forest: () => new Obj3D(),
        drifts: () => new Obj3D(), fence: () => new Obj3D(), lamp: () => new Obj3D(),
        signpost: () => new Obj3D(), bush: () => new Obj3D(), rock: () => new Obj3D(),
        sled: () => new Obj3D(), birds: () => new Obj3D(), shadows: () => new Obj3D()
      },
      kid: {
        speed: 4, root: new Obj3D(), head: new Obj3D(), arms: [new Obj3D(), new Obj3D()], t: 0, act: null, goal: null, poseHook: null,
        place(x, z) { this.root.position.set(x, 0, z); },
        faceTo() {}, react() {}, pose() {},
        walkTo() { return Promise.resolve(); }
      },
      player: { name: "TestKid" },
      add(o) { E.world.add(o); },
      camera(p) { E.camera.position.set(p[0], p[1], p[2]); },
      chips(c) { stats.chipsCalls.push(c); },
      banner() {},
      pickup(id) { stats.pickups.push(id); },
      actions(list) { actions = list || []; },
      getActions() { return actions; },
      onPointer(fn) { ptrFns.push(fn); },
      firePointer(ev) { for (const fn of ptrFns) fn(ev); },
      every(fn) { everyFns.push(fn); },
      step(dt, n = 1) { for (let i = 0; i < n; i++) for (const fn of everyFns) fn(dt); },
      wait() { return Promise.resolve(); },
      ask() { stats.askCalls++; return Promise.resolve({ correct: 4, total: 4 }); },
      finish() { stats.finishCalls++; return Promise.resolve(); }
    };
    return ctx;
  };

  return { SD, win, doc, E, stats, makeCtx, sharedGeoCache, sharedMat };
}

test("registers snowman game cleanly and preserves SD_SNOWMAN_TEST, ctx.ask, payouts, and HUD chips", () => {
  const { SD } = makeMockEnv();
  const def = SD.Games.registered;
  assert.ok(def, "SD.Games.register must be called");
  assert.equal(def.id, "snowman");
  assert.equal(def.name, "Snowman Workshop");
  assert.equal(def.status, "ready");
  assert.equal(typeof def.snowman, "function");
  assert.equal(typeof def.enter, "function");
  assert.equal(typeof def.exit, "function");

  assert.match(src, /ctx\.ask\(\{\s*count:\s*SD\.Q\.breakCount\(QCOUNT\)\s*\}\)/);
  assert.match(src, /ctx\.pickup\("theme"\)/);
  assert.match(src, /ctx\.pickup\("allPicks"\)/);
  assert.match(src, /ctx\.finish\(/);
  // Only the original "balls" chip may be passed to ctx.chips
  const chipCalls = src.match(/ctx\.chips\([^)]*\)/g) || [];
  assert.ok(chipCalls.length >= 2);
  for (const call of chipCalls) {
    assert.ok(call === "ctx.chips(null)" || /id:\s*"balls"/.test(call), `unexpected chip call: ${call}`);
  }
});

test("all shaders are WebGL1 / Three.js r128 safe", () => {
  const shaders = [...src.matchAll(/(vertexShader|fragmentShader)\s*:\s*"((?:\\.|[^"\\])*)"/g)].map((m) => m[2]);
  assert.ok(shaders.length >= 8, `expected vertex/fragment shaders, found ${shaders.length}`);
  for (const sh of shaders) {
    assert.doesNotMatch(sh, /\bdFdx\b|\bdFdy\b|\bfwidth\b|\bround\s*\(|\bpow\s*\(/, `unsafe GLSL op in shader: ${sh}`);
    assert.doesNotMatch(sh, /\btexture\s*\(|\bfragColor\b|\bin\s+\w+\s*;|\bout\s+\w+\s*;/, `GLSL3 keyword in shader: ${sh}`);
  }
  // Every smoothstep inside the 3 new shaders (puffRings, glitterHalo, livingFace cheeks) must have edge0 < edge1
  for (const fnName of ["makePuffRings", "makeGlitterHalo", "makeLivingFace"]) {
    const start = src.indexOf(`function ${fnName}`);
    assert.ok(start > 0, `${fnName} missing`);
    const slice = src.slice(start, start + 3500);
    for (const m of slice.matchAll(/smoothstep\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,/g)) {
      assert.ok(Number(m[1]) < Number(m[2]), `${fnName} smoothstep edge order inverted: ${m[0]}`);
    }
  }
});

test("respects E.reduceMotion, E.lite, calmMode, and safe SD.A.sfx reuse", () => {
  assert.match(src, /E\.reduceMotion/);
  assert.match(src, /E\.lite/);
  assert.match(src, /calmMode/);
  assert.match(src, /SD\.A\s*&&\s*SD\.A\.sfx/);
  assert.match(src, /@media \(prefers-reduced-motion:\s*reduce\)[\s\S]*\.sm-opt\.pop[\s\S]*animation:none/);
});

const flush = () => new Promise((r) => setImmediate(r));

async function driveFullRound(env, opts = {}) {
  const { SD, stats, makeCtx, win, E } = env;
  const ctx = makeCtx();
  const def = SD.Games.registered;
  const runPromise = def.enter(ctx);
  await flush();

  // Wait for spawn tween and roll phase
  ctx.step(0.05, 12);
  await flush();
  assert.equal(win.SD_SNOWMAN_TEST.phase, "roll");

  // Simulate dragging across snow (tests puff rings & E.lite guard)
  ctx.firePointer({ type: "down", ground: () => ({ x: 0, z: 1.5 }) });
  for (let i = 0; i < 8; i++) {
    ctx.firePointer({ type: "move", ground: () => ({ x: i * 0.4, z: 1.5 }) });
    ctx.step(0.05, 2);
  }
  ctx.firePointer({ type: "up", ground: () => ({ x: 3.0, z: 1.5 }) });

  // Grow & stack 2 balls
  for (let b = 0; b < 2; b++) {
    ctx.step(0.05, 12);
    await flush();
    win.SD_SNOWMAN_TEST.grow(b === 0 ? 0.95 : 0.72);
    const stackBtn = ctx.getActions().find((a) => /Stack it/.test(a.label));
    assert.ok(stackBtn, `Stack button should exist for ball ${b}`);
    stackBtn.onClick();
    ctx.step(0.05, 25);
    await flush();
  }
  assert.equal(win.SD_SNOWMAN_TEST.info().balls.length, 2);
  ctx.step(0.05, 12);
  await flush();

  // Ready to decorate -> question break -> decorate
  const readyBtn = ctx.getActions().find((a) => /Ready to decorate/.test(a.label));
  assert.ok(readyBtn, "Ready to decorate button missing");
  readyBtn.onClick();
  ctx.step(0.05, 8);
  await flush();
  await flush();
  assert.equal(win.SD_SNOWMAN_TEST.phase, "decorate");

  // Decorate: place eyes + crown (royal theme match) to exercise livingFace blink, cheeks, spring snap-in & halo pulse
  const trayEl = env.doc._lastLayer.querySelector(".sm-tray");
  for (const [k, s] of [["eyes", "coal"], ["hat", "crown"]]) {
    const fakeBtn = {
      dataset: { k, s },
      offsetWidth: 40,
      classList: { add() {}, remove() {}, toggle() {} },
      closest: (sel) => (sel === ".sm-opt" ? fakeBtn : null)
    };
    trayEl.dispatch("click", { target: fakeBtn });
    ctx.step(0.05, 12);
    await flush();
  }
  // Advance time so blinking & cheeks & spring bounce all execute
  ctx.step(0.05, 80);
  await flush();

  // Check zero per-frame allocs during active decorate frames
  if (opts.checkZeroAllocs) {
    stats.frameAllocs = 0;
    stats.countingAllocs = true;
    ctx.step(1 / 60, 60);
    stats.countingAllocs = false;
    assert.equal(stats.frameAllocs, 0, `expected 0 per-frame allocs in decorate, got ${stats.frameAllocs}`);
  }

  // Trigger photo -> done celebration flow
  const photoBtn = ctx.getActions().find((a) => /Take a photo/.test(a.label));
  assert.ok(photoBtn, "Take a photo button missing");
  photoBtn.onClick();
  await flush();
  ctx.step(0.05, 90);
  await flush();
  await flush();
  assert.equal(win.SD_SNOWMAN_TEST.phase, "photo");
  if (opts.checkZeroAllocs) {
    stats.frameAllocs = 0;
    stats.countingAllocs = true;
    ctx.step(1 / 60, 30);
    stats.countingAllocs = false;
    assert.equal(stats.frameAllocs, 0, `expected 0 per-frame allocs in photo celebration, got ${stats.frameAllocs}`);
  }
  const photoEl = env.doc._lastLayer._children.find((ch) => /sm-photo/.test(ch.className || ""));
  assert.ok(photoEl && typeof photoEl.querySelector("button").onclick === "function", "polaroid Yay button should exist");
  photoEl.querySelector("button").onclick();
  await flush();
  assert.equal(win.SD_SNOWMAN_TEST.phase, "done");
  assert.ok(stats.pickups.includes("theme"), "royal theme pickup must be preserved");
  assert.ok(stats.askCalls >= 1, "ctx.ask must be preserved");
  assert.ok(stats.finishCalls >= 1, "ctx.finish must be preserved");

  // Finish round cleanly via exit, verify AAA extras already disposed before clearWorld, then clearWorld like games.js
  def.exit(ctx);
  ctx.alive = false;
  const undisposedMats = stats.mats.filter((m) => !m.userData.shared && !m.disposed);
  const undisposedInst = stats.instanced.filter((im) => !im.disposed);
  const undisposedTexs = stats.texs.filter((t) => !t.userData.shared && !t.disposed);
  assert.equal(undisposedMats.length, 0, "cleanup() must dispose every owned material before clearWorld()");
  assert.equal(undisposedInst.length, 0, "cleanup() must dispose every InstancedMesh before clearWorld()");
  assert.equal(undisposedTexs.length, 0, "cleanup() must dispose every CanvasTexture before clearWorld()");
  E.clearWorld();
  await Promise.race([runPromise.catch(() => {}), flush()]);
  return ctx;
}

test("5-play runtime loop has zero leaks (every created geo/mat/tex/InstancedMesh disposed; shared mats safe)", async () => {
  const hook = { theme: "royal" };
  const env = makeMockEnv({ testHook: hook });
  for (let i = 0; i < 5; i++) {
    await driveFullRound(env, { checkZeroAllocs: i === 0 });
  }
  const leakedGeos = env.stats.geos.filter((g) => !g.userData.shared && !g.disposed);
  const leakedMats = env.stats.mats.filter((m) => !m.userData.shared && !m.disposed);
  const leakedTexs = env.stats.texs.filter((t) => !t.userData.shared && !t.disposed);
  const leakedInst = env.stats.instanced.filter((im) => !im.disposed);

  assert.equal(leakedGeos.length, 0, `leaked geometries after 5 plays: ${leakedGeos.map((g) => g.kind).join(", ")}`);
  assert.equal(leakedMats.length, 0, `leaked materials after 5 plays: ${leakedMats.map((m) => m.kind).join(", ")}`);
  assert.equal(leakedTexs.length, 0, `leaked textures after 5 plays: ${leakedTexs.length}`);
  assert.equal(leakedInst.length, 0, `leaked InstancedMeshes after 5 plays: ${leakedInst.length}`);
  assert.equal(env.stats.disposedShared, 0, "shared materials must never be disposed");
  assert.ok(env.stats.instanced.length === 5, `expected 1 pooled puff-ring InstancedMesh per play, got ${env.stats.instanced.length}`);
});

test("runtime guards: reduceMotion, calmMode, E.lite, SD.A.sfx fallback, and zero-alloc rolling frames", async () => {
  // SD.A.sfx fallback when ctx.A.sfx is omitted
  const sdOnly = makeMockEnv({ useOnlySdSfx: true, testHook: { theme: "royal" } });
  const c1 = sdOnly.makeCtx();
  sdOnly.SD.Games.registered.enter(c1);
  await flush();
  c1.step(0.05, 5);
  assert.ok(sdOnly.stats.sfxCalls.length > 0, "should fall back cleanly to SD.A.sfx");
  sdOnly.SD.Games.registered.exit(c1);
  c1.alive = false;

  // Completely missing sfx must never throw
  const noSfxEnv = makeMockEnv({ noSfx: true, testHook: { theme: "royal" } });
  const c2 = noSfxEnv.makeCtx();
  noSfxEnv.SD.Games.registered.enter(c2);
  await flush();
  c2.step(0.05, 5);
  noSfxEnv.SD.Games.registered.exit(c2);
  c2.alive = false;

  // Zero-alloc frames in rolling phase with E.lite = true
  const liteEnv = makeMockEnv({ lite: true, testHook: { theme: "royal" } });
  const c3 = liteEnv.makeCtx();
  liteEnv.SD.Games.registered.enter(c3);
  await flush();
  c3.step(0.05, 10);
  c3.firePointer({ type: "down", ground: () => ({ x: 0.5, z: 1.5 }) });
  liteEnv.stats.frameAllocs = 0;
  liteEnv.stats.countingAllocs = true;
  c3.step(1 / 60, 120);
  liteEnv.stats.countingAllocs = false;
  assert.equal(liteEnv.stats.frameAllocs, 0, `expected 0 per-frame allocs while rolling, got ${liteEnv.stats.frameAllocs}`);
  // In E.lite, rolling puff rings stay skipped after initial spawn ring expires
  const puffInst = liteEnv.stats.instanced[0];
  assert.equal(puffInst.visible, false, "puff ring pool should hide once spawn ring finishes in E.lite roll");
  liteEnv.SD.Games.registered.exit(c3);
  c3.alive = false;

  // reduceMotion & calmMode cap additive halo alpha & disable motion
  const calmEnv = makeMockEnv({ reduceMotion: true, calmMode: true, testHook: { theme: "royal" } });
  const c4 = calmEnv.makeCtx();
  calmEnv.SD.Games.registered.enter(c4);
  await flush();
  c4.step(0.05, 20);
  const haloMat = calmEnv.stats.mats.find((m) => m.blending === 2 && m.uniforms && "uMotion" in m.uniforms);
  assert.ok(haloMat, "additive golden glitter halo ShaderMaterial must exist");
  // Stack 2 balls so halo.update runs
  for (let b = 0; b < 2; b++) {
    c4.step(0.05, 12);
    await flush();
    calmEnv.win.SD_SNOWMAN_TEST.grow(b === 0 ? 0.95 : 0.72);
    c4.getActions().find((a) => /Stack it/.test(a.label)).onClick();
    c4.step(0.05, 25);
    await flush();
  }
  assert.equal(haloMat.uniforms.uMotion.value, 0, "halo motion must freeze under reduceMotion/calmMode");
  assert.ok(haloMat.uniforms.uAlpha.value <= 0.44, "halo alpha must stay gently capped under reduceMotion/calmMode");
  calmEnv.SD.Games.registered.exit(c4);
  c4.alive = false;
});

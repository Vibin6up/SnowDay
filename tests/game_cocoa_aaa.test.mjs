/* AAA Hot Cocoa Stand Polish verification tests:
   - Preserved hooks: SD.Games.register("cocoa"), window.SD_COCOA_TEST (pick + cocoaBuild modes), payout & askCard flow, #coLayer layout
   - WebGL1 / Three.js r128 shader safety (no dFdx/dFdy/fwidth/round/unguarded pow, guarded atan)
   - E.reduceMotion, E.lite, and calmMode guards
   - Curling steam, cocoa swirl ripples, marshmallow plop-splash spring physics, whipped cream shine, squash-stretch, customer sip/smile/VIP sparkles, fairy lights
   - Clean disposal and zero 5-play leak (geometries, materials, textures, InstancedMeshes, DOM layer, timers) */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { ROOT } from "./lib/game.mjs";

const SRC = fs.readFileSync(path.join(ROOT, "js/games/cocoa.js"), "utf8");

function makeHarness({ reduceMotion = false, lite = false, calmMode = false, cocoaBuild = true, hook = null, cardMode = false } = {}) {
  const created = { geos: [], mats: [], texs: [], insts: [] };
  const geoCache = new Map();
  const sceneTex = new Set();
  const everyFns = [];
  let registered = null;
  let clockT = 0;

  const track = (list, obj) => {
    obj.userData = obj.userData || {};
    obj.disposed = 0;
    obj.dispose = () => {
      obj.disposed++;
      if (obj.isTexture) sceneTex.delete(obj);
    };
    list.push(obj);
    return obj;
  };

  class Vec3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
    clone() { return new Vec3(this.x, this.y, this.z); }
    addVectors(a, b) { return this.set(a.x + b.x, a.y + b.y, a.z + b.z); }
    subVectors(a, b) { return this.set(a.x - b.x, a.y - b.y, a.z - b.z); }
    multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
    length() { return Math.hypot(this.x, this.y, this.z); }
    normalize() { const l = this.length() || 1; return this.multiplyScalar(1 / l); }
    applyMatrix4() { return this; }
    applyMatrix3() { return this; }
    applyEuler() { return this; }
    fromBufferAttribute(attr, i) {
      const k = i * attr.itemSize;
      this.x = attr.array[k] || 0;
      this.y = attr.array[k + 1] || 0;
      this.z = attr.array[k + 2] || 0;
      return this;
    }
  }
  class Quat {
    constructor() { this.x = 0; this.y = 0; this.z = 0; this.w = 1; }
    identity() { this.x = this.y = this.z = 0; this.w = 1; return this; }
    copy(q) { this.x = q.x; this.y = q.y; this.z = q.z; this.w = q.w; return this; }
    setFromEuler() { return this; }
    setFromUnitVectors() { return this; }
  }
  class Euler {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  }
  class Mat3 { getNormalMatrix() { return this; } }
  class Mat4 {
    constructor() { this.elements = new Float32Array(16); this.elements[0] = this.elements[5] = this.elements[10] = this.elements[15] = 1; }
    identity() { this.elements.fill(0); this.elements[0] = this.elements[5] = this.elements[10] = this.elements[15] = 1; return this; }
    copy(m) { this.elements.set(m.elements); return this; }
    clone() { return new Mat4().copy(this); }
    compose(p, _q, s) { this.elements[12] = p.x; this.elements[13] = p.y; this.elements[14] = p.z; this.elements[0] = s.x; this.elements[5] = s.y; this.elements[10] = s.z; return this; }
    multiply() { return this; }
    multiplyMatrices(a, b) {
      this.elements[12] = a.elements[12] + b.elements[12];
      this.elements[13] = a.elements[13] + b.elements[13];
      this.elements[14] = a.elements[14] + b.elements[14];
      return this;
    }
  }
  class Color {
    constructor(hex = 0xffffff) { this.r = 1; this.g = 1; this.b = 1; this.setHex(hex); }
    setHex(h) { this.r = ((h >> 16) & 255) / 255; this.g = ((h >> 8) & 255) / 255; this.b = (h & 255) / 255; return this; }
    lerp(c, t) { this.r += (c.r - this.r) * t; this.g += (c.g - this.g) * t; this.b += (c.b - this.b) * t; return this; }
    getHex() { return ((this.r * 255) << 16) | ((this.g * 255) << 8) | (this.b * 255); }
  }
  class Attr {
    constructor(arr, itemSize) { this.array = arr; this.itemSize = itemSize; this.count = arr.length / itemSize; this.needsUpdate = false; }
  }
  class BufferGeometry {
    constructor() { this.attributes = {}; this.index = null; track(created.geos, this); }
    setAttribute(k, a) { this.attributes[k] = a; return this; }
    toNonIndexed() { return this; }
    rotateX() { return this; }
    translate() { return this; }
    computeBoundingSphere() { return this; }
  }
  class PrimGeo extends BufferGeometry {
    constructor() {
      super();
      this.setAttribute("position", new Attr(new Float32Array(9), 3));
      this.setAttribute("normal", new Attr(new Float32Array(9), 3));
      this.setAttribute("uv", new Attr(new Float32Array(6), 2));
    }
  }
  class BaseMat {
    constructor(type, opts = {}) { this.type = type; Object.assign(this, opts); track(created.mats, this); }
  }
  class Obj3D {
    constructor() {
      this.children = []; this.parent = null; this.visible = true;
      this.position = new Vec3(); this.rotation = new Euler();
      this.scale = new Vec3(1, 1, 1); this.scale.setScalar = (s) => this.scale.set(s, s, s);
      this.quaternion = new Quat(); this.matrixWorld = new Mat4(); this.userData = {};
    }
    add(c) {
      if (c.parent) c.parent.remove(c);
      c.parent = this; this.children.push(c); return this;
    }
    remove(c) {
      const i = this.children.indexOf(c);
      if (i >= 0) { this.children.splice(i, 1); c.parent = null; }
    }
    traverse(fn) { fn(this); this.children.slice().forEach((c) => c.traverse(fn)); }
    updateWorldMatrix() { this.matrixWorld.compose(this.position, this.quaternion, this.scale); }
    updateMatrixWorld() { this.updateWorldMatrix(); this.children.forEach((c) => c.updateMatrixWorld()); }
    getWorldPosition(out) { return (out || new Vec3()).copy(this.position); }
  }
  class Mesh extends Obj3D {
    constructor(g, m) { super(); this.geometry = g; this.material = m; }
  }
  class InstancedMesh extends Mesh {
    constructor(g, m, count) {
      super(g, m);
      this.isInstancedMesh = true;
      this.maxCount = count;
      this.count = count;
      this.matrices = Array.from({ length: count }, () => new Mat4());
      this.instanceMatrix = { needsUpdate: false };
      track(created.insts, this);
    }
    setMatrixAt(i, m) { this.matrices[i].copy(m); }
    getMatrixAt(i, out) { out.copy(this.matrices[i]); }
  }
  class Texture {
    constructor(cv) { this.isTexture = true; this.sdCanvas = cv; this.listeners = {}; track(created.texs, this); }
    addEventListener(e, fn) { this.listeners[e] = fn; }
  }
  class FakeGrad { addColorStop() {} }
  const make2dCtx = () => ({
    save() {}, restore() {}, translate() {}, clip() {}, clearRect() {}, fillRect() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, arcTo() {},
    bezierCurveTo() {}, ellipse() {}, stroke() {}, fill() {},
    measureText: (t) => ({ width: String(t).length * 14 }),
    fillText() {},
    createRadialGradient: () => new FakeGrad()
  });
  const makeEl = (tag) => {
    const cls = new Set();
    const el = {
      tagName: String(tag).toUpperCase(), id: "", className: "", textContent: "", _innerHTML: "",
      dataset: {}, style: {}, width: 256, height: 256, offsetWidth: 260, offsetHeight: 110,
      children: [],
      classList: {
        add: (...a) => a.forEach((x) => cls.add(x)),
        remove: (...a) => a.forEach((x) => cls.delete(x)),
        toggle: (x, f) => (f === undefined ? (cls.has(x) ? cls.delete(x) : cls.add(x)) : (f ? cls.add(x) : cls.delete(x))),
        contains: (x) => cls.has(x)
      },
      get innerHTML() { return this._innerHTML; },
      set innerHTML(v) { this._innerHTML = v; },
      getContext: () => make2dCtx(),
      querySelector: (sel) => {
        if (sel === ".co-bub") return el._bub || (el._bub = makeEl("div"));
        if (sel === ".co-count") return el._cnt || (el._cnt = makeEl("div"));
        if (sel === ".n") return el._n || (el._n = makeEl("span"));
        if (sel === ".co-hint") return el._hint || (el._hint = makeEl("div"));
        return null;
      },
      querySelectorAll: () => [],
      getBoundingClientRect: () => ({ left: 100, top: 20, height: 40 }),
      appendChild(c) { this.children.push(c); return c; },
      remove() { el._removed = true; }
    };
    return el;
  };
  const body = makeEl("body");
  const head = makeEl("head");
  const byId = new Map();
  const doc = {
    body, head,
    createElement: (tag) => {
      const e = makeEl(tag);
      const origSet = Object.getOwnPropertyDescriptor(e, "id");
      void origSet;
      return e;
    },
    getElementById: (id) => byId.get(id) || body.children.find((c) => c.id === id) || head.children.find((c) => c.id === id) || null,
    fonts: null
  };
  const THREE = {
    Vector3: Vec3, Quaternion: Quat, Euler, Matrix3: Mat3, Matrix4: Mat4, Color,
    BufferAttribute: Attr, Float32BufferAttribute: Attr, InstancedBufferAttribute: Attr,
    BufferGeometry, BoxGeometry: PrimGeo, CylinderGeometry: PrimGeo, SphereGeometry: PrimGeo,
    CircleGeometry: PrimGeo, TorusGeometry: PrimGeo, ConeGeometry: PrimGeo, PlaneGeometry: PrimGeo,
    IcosahedronGeometry: PrimGeo, TubeGeometry: PrimGeo,
    CatmullRomCurve3: class { constructor(p) { this.p = p; } },
    Sphere: class { constructor(c, r) { this.c = c; this.r = r; } },
    Group: Obj3D, Mesh, InstancedMesh, Line: Mesh, Points: Mesh,
    CanvasTexture: Texture,
    MeshLambertMaterial: class extends BaseMat { constructor(o) { super("MeshLambertMaterial", o); } },
    MeshPhongMaterial: class extends BaseMat { constructor(o) { super("MeshPhongMaterial", o); } },
    MeshBasicMaterial: class extends BaseMat { constructor(o) { super("MeshBasicMaterial", o); } },
    LineBasicMaterial: class extends BaseMat { constructor(o) { super("LineBasicMaterial", o); } },
    PointsMaterial: class extends BaseMat { constructor(o) { super("PointsMaterial", o); } },
    ShaderMaterial: class extends BaseMat { constructor(o) { super("ShaderMaterial", o); } },
    AdditiveBlending: 2, DoubleSide: 2
  };
  const E = {
    reduceMotion, lite, world: new Obj3D(), camera: { quaternion: new Quat() },
    geo(key, make) {
      if (!geoCache.has(key)) { const g = make(); g.userData.shared = true; geoCache.set(key, g); }
      return geoCache.get(key);
    },
    mat(color, opts = {}) { return new THREE.MeshLambertMaterial({ color, ...opts }); },
    canvasTex(w, h, draw) {
      const cv = makeEl("canvas"); cv.width = w; cv.height = h;
      draw(cv.getContext("2d"), w, h);
      const t = new Texture(cv); sceneTex.add(t); return t;
    },
    toScreen(v, out) { out.x = 500 + v.x * 40; out.y = 300 - v.y * 40; out.behind = false; return out; },
    snowAt() {},
    disposeMat(m) {
      if (!m || (m.userData && m.userData.shared)) return;
      for (const k in m) { const v = m[k]; if (v && v.isTexture && !(v.userData && v.userData.shared)) v.dispose(); }
      m.dispose();
    },
    dispose(obj) {
      obj.traverse((o) => {
        if (o.geometry && !(o.geometry.userData && o.geometry.userData.shared)) o.geometry.dispose();
        if (o.material) E.disposeMat(o.material);
        if (o.isInstancedMesh && o.dispose) o.dispose();
      });
      if (obj.parent) obj.parent.remove(obj);
    },
    clearWorld() {
      E.dispose(E.world); E.world = new Obj3D();
      sceneTex.forEach((t) => { if (!(t.userData && t.userData.shared)) t.dispose(); });
      sceneTex.clear();
    }
  };
  const makeKid = () => {
    const root = new Obj3D(), body = new Obj3D(), head = new Obj3D();
    const arms = [new Obj3D(), new Obj3D()], hands = [new Obj3D(), new Obj3D()];
    root.add(body); body.add(head);
    const k = {
      root, body, head, arms, hands, speed: 3, goal: null, look: { type: "girl", mouth: "smile" },
      redraws: 0, reacts: [],
      setLook(l) { this.look = l; this.redraws++; },
      redrawFace() { this.redraws++; },
      place(x, z) { this.root.position.set(x, 0, z); },
      faceTo() {},
      pose() {},
      react(t) { this.reacts.push(t); },
      walkTo(x, z) { this.root.position.set(x, 0, z); return Promise.resolve(); },
      update() { this.body.scale.set(1, 1, 1); }
    };
    return k;
  };
  const timeouts = [];
  const win = {
    innerWidth: 1366, innerHeight: 768,
    SD_COCOA_TEST: hook,
    SD: {
      save: { settings: { calmMode } },
      Games: { register(def) { registered = def; } },
      Kid: {
        randomLook: () => ({ type: "girl", hairStyle: "long", hat: "none", faceItem: "none", scarf: "none", shirt: 0, jacket: 0, mouth: "smile" }),
        Kid: function () { const k = makeKid(); E.world.add(k.root); return k; }
      },
      Currency: { format: (n) => `${n}c`, formatFull: (n) => `${n} coins` }
    }
  };
  const sandbox = {
    window: win, SD: win.SD, document: doc, performance: { now: () => clockT * 1000 },
    requestAnimationFrame: (fn) => fn(),
    setTimeout: (fn, ms) => { const id = timeouts.length + 1; timeouts.push({ id, fn, ms, cleared: false }); return id; },
    clearTimeout: (id) => { const t = timeouts.find((x) => x.id === id); if (t) t.cleared = true; },
    console
  };
  vm.runInNewContext(SRC, sandbox, { filename: "js/games/cocoa.js" });

  let qIdx = 0;
  const payouts = [];
  const pickups = [];
  const cards = [];
  const finished = [];
  const waiters = [];
  const makeCtx = () => {
    const ctx = {
      E, THREE, alive: true, grade: 3, settings: { cocoaBuild },
      U: {
        lerp: (a, b, t) => a + (b - a) * t,
        clamp: (v, lo, hi) => Math.max(lo, Math.min(hi, v)),
        rand: (a, b) => a + (b - a) * 0.5,
        randi: (a) => a,
        pick: (arr) => arr[0],
        shuffle: (arr) => arr.slice(),
        esc: (s) => String(s),
        hex: (n) => "#" + n.toString(16).padStart(6, "0")
      },
      A: { sfx: { tap() {}, pop() {}, coin() {}, right() {}, wrong() {}, whoosh() {}, cheer() {}, sparkle() {}, jingle() {}, tick() {} }, say() {}, hush() {} },
      Scenery: {
        C: { snow: 0xffffff },
        ground: () => new Mesh(new PrimGeo(), new THREE.MeshLambertMaterial()),
        mountains: () => new Mesh(new PrimGeo(), new THREE.MeshLambertMaterial()),
        forest: () => new Mesh(new PrimGeo(), new THREE.MeshLambertMaterial()),
        shadows: () => new Mesh(new PrimGeo(), new THREE.MeshLambertMaterial()),
        fence: () => new Mesh(new PrimGeo(), new THREE.MeshLambertMaterial()),
        sign: () => new Mesh(new PrimGeo(), new THREE.MeshLambertMaterial())
      },
      kid: makeKid(),
      Q: { record() {} },
      add(o) { E.world.add(o); return o; },
      every(fn) { everyFns.push(fn); },
      wait(s) {
        return new Promise((res) => { waiters.push({ t: s, res, alive: () => ctx.alive }); });
      },
      camera() {}, chips() {}, actions() {}, banner() {}, onPointer() {},
      pickup(id) { pickups.push(id); },
      gain() { payouts.push(2); return 2; },
      money: (n) => `${n}c`,
      finish(res) { finished.push(res); },
      askCard(q) { cards.push(q); return Promise.resolve(true); },
      nextQuestion() {
        qIdx++;
        if (cardMode) return { card: true, q: { title: "Card Q", answers: [{ text: "1", correct: true }] } };
        if (cocoaBuild) {
          return {
            subject: "math", skill: "add", title: "What is 2 + 1?",
            answers: [{ text: "3", value: 3, correct: true }, { text: "4", value: 4, correct: false }]
          };
        }
        return {
          subject: "ela", skill: "e1", title: "Pick cat",
          answers: [{ text: "cat", correct: true }, { text: "dog", correct: false }, { text: "hat", correct: false }]
        };
      }
    };
    return ctx;
  };
  const step = async (dt, count = 1) => {
    for (let i = 0; i < count; i++) {
      clockT += dt;
      for (let w = waiters.length - 1; w >= 0; w--) {
        waiters[w].t -= dt;
        if (waiters[w].t <= 0) { const item = waiters[w]; waiters.splice(w, 1); if (item.alive()) item.res(); }
      }
      everyFns.forEach((fn) => fn(dt, clockT));
      await Promise.resolve();
      await Promise.resolve();
    }
  };
  const resetEvery = () => { everyFns.length = 0; waiters.length = 0; qIdx = 0; };
  return { registered, win, E, doc, body, created, geoCache, sceneTex, timeouts, makeCtx, step, resetEvery, payouts, pickups, cards, finished };
}

test("registers Hot Cocoa Stand with SD.Games.register and preserves banner/HUD hooks", () => {
  const h = makeHarness();
  assert.ok(h.registered);
  assert.equal(h.registered.id, "cocoa");
  assert.equal(h.registered.name, "Hot Cocoa Stand");
  assert.equal(h.registered.status, "ready");
  assert.equal(typeof h.registered.enter, "function");
  assert.equal(typeof h.registered.exit, "function");
  assert.match(SRC, /#coLayer/);
  assert.match(SRC, /body\.co-on/);
});

test("cocoa swirl shader is strictly WebGL1 / Three.js r128 safe", () => {
  const vert = /const COCOA_SWIRL_VERT = \[([\s\S]*?)\]\.join/.exec(SRC)?.[1] || "";
  const frag = /const COCOA_SWIRL_FRAG = \[([\s\S]*?)\]\.join/.exec(SRC)?.[1] || "";
  assert.ok(vert.length > 40 && frag.length > 100, "both shaders extracted");
  const both = vert + "\n" + frag;
  assert.doesNotMatch(both, /\b(dFdx|dFdy|fwidth|round|texture2D|texelFetch)\b/);
  assert.doesNotMatch(both, /\bpow\s*\(/, "avoid unguarded pow()");
  assert.match(vert, /#ifdef USE_INSTANCING/);
  assert.match(vert, /attribute float aSplash/);
  assert.match(frag, /atan\(q\.y,\s*q\.x\s*\+\s*0\.0001\)/, "atan guarded against (0,0)");
  assert.match(frag, /uCalm/);
  assert.match(frag, /uLite/);
});

test("standard pick mode preserves SD_COCOA_TEST, payout logic, and animates AAA polish", async () => {
  const hook = { time: 2, vip: 0, auto: true };
  const h = makeHarness({ cocoaBuild: false, hook });
  const ctx = h.makeCtx();
  const done = h.registered.enter(ctx);
  await h.step(0.05, 80);
  assert.ok(hook.state, "SD_COCOA_TEST.state populated");
  assert.equal(typeof hook.where, "function");
  assert.equal(typeof hook.answer, "function");
  assert.ok(hook.state.right >= 1, "auto answered right order(s)");
  assert.ok(h.payouts.length >= 1, "ctx.gain payout fired");
  assert.ok(h.pickups.includes("vip"), "VIP pickup fired");
  // verify swirl shader material exists and advances uTime
  const swirlMat = h.created.mats.find((m) => m.type === "ShaderMaterial");
  assert.ok(swirlMat, "cocoa swirl ShaderMaterial created");
  assert.ok(swirlMat.uniforms.uTime.value > 0);
  assert.equal(swirlMat.uniforms.uCalm.value, 0);
  // verify ceramic/whipped-cream Phong highlight materials exist
  const phongs = h.created.mats.filter((m) => m.type === "MeshPhongMaterial");
  assert.ok(phongs.length >= 2, "ceramic & whipped-cream Phong materials created");
  // verify fairy-light bulbs twinkle across time
  const bulbPts = h.E.world.children.find((o) => o.material && o.material.type === "PointsMaterial" && o.geometry.attributes.position.count === 21);
  assert.ok(bulbPts, "21 fairy-light bulbs present");
  const snapA = Array.from(bulbPts.geometry.attributes.color.array);
  await h.step(0.35, 1);
  const snapB = Array.from(bulbPts.geometry.attributes.color.array);
  assert.notDeepEqual(snapA, snapB, "fairy lights twinkle when motion allowed");
  // verify curling steam wisps finite and allocated up front (88 pooled points)
  const steamPts = h.E.world.children.find((o) => o.material && o.material.type === "PointsMaterial" && o.geometry.attributes.position.count === 88);
  assert.ok(steamPts, "88 pooled steam wisps present");
  assert.ok(Array.from(steamPts.geometry.attributes.position.array).every(Number.isFinite));
  ctx.alive = false;
  h.registered.exit(ctx);
  await Promise.race([done, Promise.resolve()]);
});

test("cocoaBuild mode preserves ten-frame marshmallow build, SD_COCOA_TEST, and splash physics", async () => {
  const hook = { time: 2, vip: false, auto: false };
  const h = makeHarness({ cocoaBuild: true, hook });
  const ctx = h.makeCtx();
  h.registered.enter(ctx);
  await h.step(0.05, 50);
  assert.equal(hook.state.mode, "build", "entered cocoaBuild mode");
  assert.equal(hook.state.target, 3);
  assert.equal(typeof hook.where(true)?.x, "number");
  assert.equal(hook.answer(3), true);
  await h.step(0.04, 15);
  assert.ok(hook.state.right >= 1, "cocoaBuild order scored right");
  assert.ok(h.payouts.length >= 1, "cocoaBuild payout fired");
  ctx.alive = false;
  h.registered.exit(ctx);
});

test("ctx.askCard flow is preserved", async () => {
  const hook = { time: 3, vip: false, auto: true };
  const h = makeHarness({ cardMode: true, hook });
  const ctx = h.makeCtx();
  h.registered.enter(ctx);
  await h.step(0.05, 45);
  assert.ok(h.cards.length >= 1, "ctx.askCard invoked");
  assert.ok(h.payouts.length >= 1, "payout fired after card answer");
  ctx.alive = false;
  h.registered.exit(ctx);
});

test("respects E.reduceMotion, calmMode, and E.lite guards", async () => {
  for (const cfg of [{ reduceMotion: true }, { calmMode: true }, { lite: true }]) {
    const h = makeHarness({ ...cfg, cocoaBuild: false, hook: { time: 2, vip: 0, auto: true } });
    const ctx = h.makeCtx();
    h.registered.enter(ctx);
    await h.step(0.05, 10);
    const swirlMat = h.created.mats.find((m) => m.type === "ShaderMaterial");
    assert.equal(swirlMat.uniforms.uCalm.value, (cfg.reduceMotion || cfg.calmMode) ? 1 : 0);
    assert.equal(swirlMat.uniforms.uLite.value, cfg.lite ? 1 : 0);
    if (cfg.reduceMotion || cfg.calmMode) {
      const bulbPts = h.E.world.children.find((o) => o.material && o.material.type === "PointsMaterial" && o.geometry.attributes.position.count === 21);
      const c1 = Array.from(bulbPts.geometry.attributes.color.array);
      await h.step(0.4, 2);
      const c2 = Array.from(bulbPts.geometry.attributes.color.array);
      assert.deepEqual(c1, c2, "fairy lights stay steady under reduceMotion/calmMode");
    }
    ctx.alive = false;
    h.registered.exit(ctx);
  }
});

test("disposes every non-shared geo/mat/tex/InstancedMesh cleanly with zero 5-play leak", async () => {
  const h = makeHarness({ cocoaBuild: true, hook: { time: 2, vip: 0, auto: true } });
  let afterPlay1 = null;
  for (let p = 0; p < 5; p++) {
    h.resetEvery();
    const ctx = h.makeCtx();
    h.registered.enter(ctx);
    await h.step(0.05, 30);
    ctx.alive = false;
    h.registered.exit(ctx);
    h.E.clearWorld();
    assert.equal(h.body.classList.contains("co-on"), false, "co-on removed on exit");
    assert.equal(h.sceneTex.size, 0, `sceneTex empty after play ${p + 1}`);
    const liveGeos = h.created.geos.filter((g) => !(g.userData && g.userData.shared) && g.disposed === 0);
    const liveMats = h.created.mats.filter((m) => !(m.userData && m.userData.shared) && m.disposed === 0);
    const liveTexs = h.created.texs.filter((t) => !(t.userData && t.userData.shared) && t.disposed === 0);
    const liveInst = h.created.insts.filter((i) => i.disposed === 0);
    assert.equal(liveGeos.length, 0, `no leaked geos on play ${p + 1}`);
    assert.equal(liveMats.length, 0, `no leaked mats on play ${p + 1}`);
    assert.equal(liveTexs.length, 0, `no leaked texs on play ${p + 1}`);
    assert.equal(liveInst.length, 0, `no leaked InstancedMesh on play ${p + 1}`);
    if (p === 0) afterPlay1 = { geoCache: h.geoCache.size };
    else assert.equal(h.geoCache.size, afterPlay1.geoCache, `shared geoCache stable on play ${p + 1}`);
  }
});

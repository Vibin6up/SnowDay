import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = path.resolve(import.meta.dirname, "..");
const BAKERY_PATH = path.join(ROOT, "js/games/bakery.js");
const BUDGET_PATH = path.join(ROOT, "tests/perf/games-budget.json");
const SRC = fs.readFileSync(BAKERY_PATH, "utf8");
const BUDGET = JSON.parse(fs.readFileSync(BUDGET_PATH, "utf8"));

/* ---------- Minimal DOM + Three.js r128 Mock Harness ---------- */
function makeClassList(el) {
  const set = new Set();
  const sync = () => { el.className = Array.from(set).join(" "); };
  return {
    add(...names) { names.forEach((n) => n && set.add(n)); sync(); },
    remove(...names) { names.forEach((n) => set.delete(n)); sync(); },
    contains(n) { return set.has(n); },
    toggle(n, force) {
      const on = force === undefined ? !set.has(n) : !!force;
      if (on) set.add(n); else set.delete(n);
      sync();
      return on;
    },
    toArray() { return Array.from(set); },
    _syncFromString(s) {
      set.clear();
      String(s || "").split(/\s+/).filter(Boolean).forEach((t) => set.add(t));
    }
  };
}

function makeEl(tag, ownerDoc) {
  const el = {
    tagName: String(tag || "DIV").toUpperCase(),
    id: "",
    className: "",
    textContent: "",
    _innerHTML: "",
    style: { setProperty() {} },
    dataset: {},
    attributes: {},
    children: [],
    parentNode: null,
    scrollTop: 0,
    offsetHeight: 240,
    onclick: null,
    classList: null,
    appendChild(child) {
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = el;
      el.children.push(child);
      if (child.id) ownerDoc._byId.set(child.id, child);
      return child;
    },
    removeChild(child) {
      const i = el.children.indexOf(child);
      if (i >= 0) el.children.splice(i, 1);
      child.parentNode = null;
      if (child.id && ownerDoc._byId.get(child.id) === child) ownerDoc._byId.delete(child.id);
      return child;
    },
    remove() {
      if (el.parentNode) el.parentNode.removeChild(el);
    },
    querySelector(sel) {
      return el.querySelectorAll(sel)[0] || null;
    },
    querySelectorAll(sel) {
      const out = [];
      const match = (node) => {
        if (sel.startsWith(".")) return node.classList.contains(sel.slice(1));
        if (sel.startsWith("[data-act=\"")) {
          const v = sel.slice(11, -2);
          return node.dataset.act === v;
        }
        if (sel === "[data-shape]") return node.dataset.shape != null;
        if (sel === "[data-frost]") return node.dataset.frost != null;
        if (sel === "[data-top]") return node.dataset.top != null;
        return false;
      };
      const walk = (node) => {
        for (const ch of node.children) {
          if (match(ch)) out.push(ch);
          walk(ch);
        }
      };
      walk(el);
      return out;
    },
    getBoundingClientRect() { return { left: 100, top: 20, width: 80, height: 40 }; }
  };
  el.classList = makeClassList(el);
  Object.defineProperty(el, "innerHTML", {
    get() { return el._innerHTML; },
    set(html) {
      el._innerHTML = String(html || "");
      el.children.length = 0;
      // Parse minimal buttons & key bakery layer containers
      const re = /<(div|button|span)\b([^>]*)>/gi;
      let m;
      while ((m = re.exec(el._innerHTML))) {
        const tag2 = m[1];
        const attrs = m[2];
        const ch = makeEl(tag2, ownerDoc);
        const cm = /class="([^"]*)"/.exec(attrs);
        if (cm) { ch.className = cm[1]; ch.classList._syncFromString(cm[1]); }
        const dm = /data-(shape|frost|top|act)="([^"]*)"/.exec(attrs);
        if (dm) ch.dataset[dm[1]] = dm[2];
        const am = /aria-pressed="([^"]*)"/.exec(attrs);
        if (am) ch.attributes["aria-pressed"] = am[1];
        ch.parentNode = el;
        el.children.push(ch);
      }
    }
  });
  return el;
}

function createHarness(opts = {}) {
  const stats = {
    geosCreated: [],
    geosDisposed: [],
    matsCreated: [],
    matsDisposed: [],
    texsCreated: [],
    texsDisposed: [],
    shaderMats: [],
    canvasTexCalls: 0,
    topLevelAdds: []
  };

  const doc = {
    _byId: new Map(),
    head: null,
    body: null,
    createElement(tag) { return makeEl(tag, doc); },
    getElementById(id) { return doc._byId.get(id) || null; }
  };
  doc.head = makeEl("head", doc);
  doc.body = makeEl("body", doc);

  const listeners = new Map();
  const win = {
    innerWidth: opts.width || 1280,
    innerHeight: opts.height || 720,
    devicePixelRatio: 1,
    document: doc,
    addEventListener(name, fn) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(fn);
    },
    removeEventListener(name, fn) {
      if (listeners.has(name)) listeners.get(name).delete(fn);
    },
    _listenerCount(name) {
      return listeners.has(name) ? listeners.get(name).size : 0;
    },
    requestAnimationFrame(fn) { return setTimeout(() => fn(0), 0); },
    setTimeout,
    clearTimeout,
    Math
  };

  class Color {
    constructor(hex = 0xffffff) { this.r = 1; this.g = 1; this.b = 1; this.setHex(hex); }
    setHex(h) {
      const n = Number(h) || 0;
      this.r = ((n >> 16) & 255) / 255;
      this.g = ((n >> 8) & 255) / 255;
      this.b = (n & 255) / 255;
      return this;
    }
    set(v) { return this.setHex(v); }
    lerp(other, t) {
      this.r += (other.r - this.r) * t;
      this.g += (other.g - this.g) * t;
      this.b += (other.b - this.b) * t;
      return this;
    }
    multiplyScalar(s) { this.r *= s; this.g *= s; this.b *= s; return this; }
    copy(c) { this.r = c.r; this.g = c.g; this.b = c.b; return this; }
  }
  class Vector3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
    setScalar(s) { this.x = s; this.y = s; this.z = s; return this; }
  }
  class Quaternion {
    constructor() { this.x = 0; this.y = 0; this.z = 0; this.w = 1; }
    setFromEuler() { return this; }
    copy(q) { this.x = q.x; this.y = q.y; this.z = q.z; this.w = q.w; return this; }
  }
  class Euler { set() { return this; } }
  class Matrix4 {
    compose() { return this; }
    makeTranslation() { return this; }
  }
  class Shape {
    moveTo() {}
    lineTo() {}
    closePath() {}
  }
  class CatmullRomCurve3 { constructor(vecs) { this.vecs = vecs; } }
  class BufferAttribute {
    constructor(arr, itemSize) { this.array = arr; this.itemSize = itemSize; this.count = arr.length / itemSize; this.needsUpdate = false; }
  }
  class BufferGeometry {
    constructor(vc = 24) {
      this.userData = {};
      this.attributes = { position: new BufferAttribute(new Float32Array(vc * 3), 3) };
      this._disposed = false;
      stats.geosCreated.push(this);
    }
    setAttribute(k, a) { this.attributes[k] = a; return this; }
    rotateX() { return this; }
    rotateZ() { return this; }
    translate() { return this; }
    dispose() {
      if (!this._disposed) {
        this._disposed = true;
        stats.geosDisposed.push(this);
      }
    }
  }
  class BaseMat {
    constructor(p = {}) {
      this.userData = {};
      this.color = new Color(p.color == null ? 0xffffff : p.color);
      this.uniforms = p.uniforms || {};
      this.vertexShader = p.vertexShader || "";
      this.fragmentShader = p.fragmentShader || "";
      this._disposed = false;
      stats.matsCreated.push(this);
    }
    dispose() {
      if (!this._disposed) {
        this._disposed = true;
        stats.matsDisposed.push(this);
      }
    }
  }
  class ShaderMaterial extends BaseMat {
    constructor(p = {}) {
      super(p);
      stats.shaderMats.push(this);
    }
  }
  class Obj3D {
    constructor() {
      this.children = [];
      this.parent = null;
      this.position = new Vector3();
      this.rotation = new Vector3();
      this.quaternion = new Quaternion();
      this.scale = new Vector3(1, 1, 1);
      this.visible = true;
      this.userData = {};
      this.renderOrder = 0;
      this.frustumCulled = true;
    }
    add(ch) { if (ch.parent) ch.parent.remove(ch); ch.parent = this; this.children.push(ch); return this; }
    remove(ch) { const i = this.children.indexOf(ch); if (i >= 0) this.children.splice(i, 1); ch.parent = null; return this; }
    updateMatrixWorld() {}
    getWorldPosition(out) { return out.copy(this.position); }
    getWorldQuaternion(out) { return out.copy(this.quaternion); }
    worldToLocal(v) { return v; }
  }
  class Group extends Obj3D {}
  class Mesh extends Obj3D {
    constructor(g, m) { super(); this.geometry = g; this.material = m; }
  }
  class InstancedMesh extends Mesh {
    constructor(g, m, n) {
      super(g, m);
      this.count = n;
      this.instanceMatrix = { needsUpdate: false };
      this.instanceColor = { needsUpdate: false };
    }
    setMatrixAt() {}
    setColorAt() {}
  }
  class Points extends Obj3D {
    constructor(g, m) { super(); this.geometry = g; this.material = m; }
  }

  const THREE = {
    Color, Vector3, Quaternion, Euler, Matrix4, Shape, CatmullRomCurve3,
    BufferAttribute, BufferGeometry,
    BoxGeometry: class extends BufferGeometry { constructor() { super(24); } },
    CylinderGeometry: class extends BufferGeometry { constructor() { super(28); } },
    SphereGeometry: class extends BufferGeometry { constructor() { super(30); } },
    ConeGeometry: class extends BufferGeometry { constructor() { super(18); } },
    TorusGeometry: class extends BufferGeometry { constructor() { super(32); } },
    ExtrudeGeometry: class extends BufferGeometry { constructor() { super(36); } },
    TubeGeometry: class extends BufferGeometry { constructor() { super(32); } },
    OctahedronGeometry: class extends BufferGeometry { constructor() { super(24); } },
    IcosahedronGeometry: class extends BufferGeometry { constructor() { super(20); } },
    PlaneGeometry: class extends BufferGeometry { constructor() { super(4); } },
    CircleGeometry: class extends BufferGeometry { constructor() { super(18); } },
    MeshBasicMaterial: BaseMat,
    MeshLambertMaterial: BaseMat,
    PointsMaterial: BaseMat,
    ShaderMaterial,
    AdditiveBlending: 2,
    Group, Mesh, InstancedMesh, Points
  };

  const geoCache = new Map();
  const sharedVmat = new BaseMat();
  sharedVmat.userData.shared = true;

  const E = {
    reduceMotion: !!opts.reduceMotion,
    lite: !!opts.lite,
    uPointScale: { value: 420 },
    world: new Group(),
    renderer: { info: { render: { calls: 24 } } },
    snowAt() {},
    env() {},
    geo(key, fn) {
      if (!geoCache.has(key)) {
        const g = fn();
        g.userData.shared = true;
        geoCache.set(key, g);
      }
      return geoCache.get(key);
    },
    merge(parts) {
      let vc = 0;
      for (const p of parts) {
        vc += p.g && p.g.attributes && p.g.attributes.position ? p.g.attributes.position.count : 0;
        if (p.g && !p.g.userData.shared) p.g.dispose();
      }
      return new BufferGeometry(vc);
    },
    mesh(g, m, x = 0, y = 0, z = 0) {
      const o = new Mesh(g, m);
      o.position.set(x, y, z);
      return o;
    },
    vmat() { return sharedVmat; },
    soft(m) { return m; },
    basic(c) { const m = new BaseMat({ color: c }); m.userData.shared = true; return m; },
    canvasTex() {
      stats.canvasTexCalls++;
      const t = { isTexture: true, userData: {}, dispose() { stats.texsDisposed.push(this); } };
      stats.texsCreated.push(t);
      return t;
    },
    toScreen(v, out) { out.x = 400 + v.x * 50; out.y = 260 - v.y * 40; out.behind = false; }
  };

  const Scenery = {
    ground() { return new Mesh(new BufferGeometry(4), sharedVmat); },
    mountains() { return new Mesh(new BufferGeometry(12), sharedVmat); },
    forest() { return new Mesh(new BufferGeometry(16), sharedVmat); },
    sign() { return new Mesh(new BufferGeometry(4), sharedVmat); }
  };

  const registered = {};
  const SD = {
    save: { settings: { calmMode: !!opts.calmMode } },
    Kid: { gradeProfile: () => ({ shY: 0.9 }) },
    Currency: { format: (n) => String(n), formatDelta: (n) => (n >= 0 ? "+" + n : String(n)) },
    Games: { register(def) { registered[def.id] = def; } },
    A: { ambient() {}, hush() {}, sfx: {} },
    E
  };
  win.SD = SD;
  win.THREE = THREE;
  if (opts.hook) win.SD_BAKERY_TEST = opts.hook;

  const sandbox = vm.createContext({
    window: win,
    document: doc,
    THREE,
    Math,
    Date,
    Number,
    String,
    Array,
    Object,
    Set,
    Map,
    JSON,
    Promise,
    console,
    setTimeout,
    clearTimeout,
    requestAnimationFrame: win.requestAnimationFrame
  });
  vm.runInContext(SRC, sandbox, { filename: BAKERY_PATH });

  function makeCtx() {
    let coins = 0;
    const pickups = [];
    const finishes = [];
    const banners = [];
    const chipsHistory = [];
    let everyFn = null;
    let askCount = 0;
    const ctx = {
      alive: true,
      grade: 3,
      player: { name: "TestBaker" },
      THREE, E, Scenery,
      U: {
        esc: (s) => String(s || ""),
        clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
        lerp: (a, b, t) => a + (b - a) * t,
        pick: (arr) => arr[0],
        shuffle: (arr) => arr.slice()
      },
      A: {
        ambient() {}, hush() {}, say() {},
        sfx: new Proxy({}, { get: () => () => {} })
      },
      UI: { toast() {} },
      Q: { next: () => ({ id: "q1" }), record() {} },
      kid: {
        speed: 4,
        _shY: 0.72,
        t: 0,
        act: null,
        root: { position: new Vector3() },
        torso: { rotation: new Vector3() },
        head: { rotation: new Vector3() },
        place() {},
        react() {},
        pose() {}
      },
      add(obj) { stats.topLevelAdds.push(obj); E.world.add(obj); },
      wait() { return Promise.resolve(); },
      camera() {},
      banner(msg) { banners.push(msg); },
      chips(c) { chipsHistory.push(c); },
      earned() { return coins; },
      gain() { coins += 2; return 2; },
      pickup(k) { pickups.push(k); },
      ask() { askCount++; return Promise.resolve({ correct: 1 }); },
      every(fn) { everyFn = fn; },
      onPointer() {},
      finish(res) { finishes.push(res); },
      _tick(dt, t) { ctx.kid.t = t; if (everyFn) everyFn(dt, t); if (ctx.kid.poseHook) ctx.kid.poseHook(ctx.kid, dt); },
      _getStats() { return { coins, pickups, finishes, banners, chipsHistory, askCount }; }
    };
    return ctx;
  }

  return { win, doc, E, SD, THREE, stats, game: registered.bakery, makeCtx };
}

/* ---------- Helper: GLSL WebGL1 Safety Validator ---------- */
function assertWebGL1Safe(glsl, label) {
  assert.ok(!/\bdFd[xy]\s*\(/.test(glsl), `${label}: must not use dFdx/dFdy`);
  assert.ok(!/\bround\s*\(/.test(glsl), `${label}: must not use round()`);
  assert.ok(!/\btexture2DGrad\s*\(/.test(glsl), `${label}: must not use texture2DGrad`);
  assert.ok(!/^\s*(in|out|uint)\s+/m.test(glsl), `${label}: must not use GLSL ES 3.00 in/out/uint`);
  // Every pow(arg, exp) call must guard arg with max(
  const re = /\bpow\s*\(([^,]+),/g;
  let m;
  while ((m = re.exec(glsl))) {
    assert.ok(/\bmax\s*\(/.test(m[1]), `${label}: unguarded pow(${m[1].trim()}, ...)`);
  }
}

/* ---------- Tests ---------- */
test("SD.Games.register preserves Cookie Bakery contract and budget", () => {
  const h = createHarness();
  assert.ok(h.game, "bakery game must be registered");
  assert.equal(h.game.id, "bakery");
  assert.equal(h.game.name, "Cookie Bakery");
  assert.equal(h.game.status, "ready");
  assert.equal(typeof h.game.enter, "function");
  assert.equal(typeof h.game.exit, "function");
  assert.ok(h.game.unlock && h.game.unlock.price === 55);
  assert.equal(BUDGET.places.bakery.callsMax, 26);
  assert.equal(BUDGET.fivePlays.geometries, 12);
  assert.equal(BUDGET.fivePlays.textures, 4);
});

test("SD_BAKERY_TEST hook API and full 5-order ctx.ask/payout loop work", async () => {
  const hook = { time: 100, skipQuestions: true, auto: false };
  const h = createHarness({ hook });
  const ctx = h.makeCtx();
  const runPromise = h.game.enter(ctx);

  // Flush microtasks until order 1 reaches decorate phase
  for (let i = 0; i < 8 && hook.state.phase !== "decorate"; i++) {
    ctx._tick(0.05, i * 0.05);
    await Promise.resolve();
  }
  assert.equal(hook.state.phase, "decorate");
  assert.equal(hook.state.order, 1);
  assert.equal(hook.state.totalOrders, 5);
  assert.ok(hook.api && typeof hook.api.setFrosting === "function");
  assert.ok(hook.api.setShape("star"));
  assert.ok(hook.api.setFrosting("pink"));
  assert.ok(hook.api.addTopping("sprinkles", 0.05, 0.02));
  assert.ok(hook.state.toppings.sprinkles > 0);
  assert.ok(hook.api.undo());
  assert.equal(hook.state.toppings.sprinkles, 0);
  assert.ok(hook.api.surprise());
  assert.ok(hook.state.frosting);

  // Walk through all 5 orders via hook API
  for (let order = 1; order <= 5; order++) {
    for (let i = 0; i < 40 && hook.state.phase !== "decorate"; i++) {
      ctx._tick(0.05, order + i * 0.05);
      await Promise.resolve();
    }
    assert.equal(hook.state.phase, "decorate");
    assert.equal(hook.state.order, order);
    hook.api.setFrosting("blue");
    hook.api.addTopping("stars");
    assert.ok(hook.api.boxCookie());
    for (let i = 0; i < 8 && hook.state.phase === "decorate"; i++) await Promise.resolve();
    for (let i = 0; i < 60 && hook.state.phase === "box"; i++) {
      ctx._tick(0.1, order * 2 + i * 0.1);
      await Promise.resolve();
    }
  }

  for (let i = 0; i < 40 && hook.state.phase !== "showcase"; i++) {
    ctx._tick(0.1, 20 + i * 0.1);
    await Promise.resolve();
  }
  assert.equal(hook.state.phase, "showcase");
  assert.equal(hook.state.boxedCount, 5);
  // Advance past periodic showcase golden sparkle interval and confirm no NaN particle coords
  ctx._tick(1.5, 25);
  const ptsObj = h.stats.topLevelAdds.find((o) => o.geometry && o.geometry.attributes && o.geometry.attributes.aKind);
  const posArr = ptsObj.geometry.attributes.position.array;
  for (let i = 0; i < posArr.length; i++) {
    assert.ok(Number.isFinite(posArr[i]), "particle positions must remain finite");
  }
  assert.ok(hook.api.finishShowcase());
  await runPromise;

  assert.equal(hook.state.phase, "done");
  const s = ctx._getStats();
  assert.equal(s.finishes.length, 1);
  assert.equal(s.finishes[0].right, 5);
  assert.equal(s.finishes[0].total, 5);
  assert.equal(s.pickups.length, 5);

  h.game.exit(ctx);
  assert.equal(hook.state.phase, "exited");
  assert.equal(h.doc.getElementById("sdBakeryLayer"), null);
});

test("ctx.ask flow runs when SD_BAKERY_TEST.skipQuestions is unset", async () => {
  const hook = { time: 100 };
  const h = createHarness({ hook });
  const ctx = h.makeCtx();
  const runPromise = h.game.enter(ctx);
  for (let i = 0; i < 12 && hook.state.phase !== "decorate"; i++) {
    ctx._tick(0.05, i * 0.05);
    await Promise.resolve();
  }
  assert.equal(ctx._getStats().askCount, 1);
  assert.equal(hook.state.phase, "decorate");
  ctx.alive = false;
  hook.api.boxCookie();
  await runPromise;
  h.game.exit(ctx);
});

test("All bakery ShaderMaterials are WebGL1 / Three.js r128 safe and use zero canvas textures", () => {
  const h = createHarness();
  const ctx = h.makeCtx();
  h.game.enter(ctx);
  assert.ok(h.stats.shaderMats.length >= 4, "expected glow, halo, ovenGlow, and particle ShaderMaterials");
  assert.equal(h.stats.canvasTexCalls, 0, "bakery must not allocate starTex canvas texture");
  h.stats.shaderMats.forEach((m, idx) => {
    assertWebGL1Safe(m.vertexShader, `ShaderMaterial[${idx}].vertexShader`);
    assertWebGL1Safe(m.fragmentShader, `ShaderMaterial[${idx}].fragmentShader`);
  });
  ctx.alive = false;
  h.game.exit(ctx);
});

test("reduceMotion, lite, and calmMode guards update classes, uniforms, and baker bounce", async () => {
  // 1) reduceMotion
  const rHook = { time: 100, skipQuestions: true };
  const hR = createHarness({ reduceMotion: true, hook: rHook });
  const ctxR = hR.makeCtx();
  const pR = hR.game.enter(ctxR);
  for (let i = 0; i < 8 && rHook.state.phase !== "decorate"; i++) {
    ctxR._tick(0.05, i * 0.05);
    await Promise.resolve();
  }
  const layerR = hR.doc.getElementById("sdBakeryLayer");
  assert.ok(layerR.classList.contains("sd-reduce"));
  const y0 = ctxR.kid.root.position.y;
  rHook.api.setFrosting("vanilla");
  rHook.api.addTopping("sprinkles");
  for (let i = 0; i < 6; i++) ctxR._tick(0.05, 1 + i * 0.05);
  assert.equal(ctxR.kid.root.position.y, y0, "baker must not bounce in reduceMotion");
  const ptsMatR = hR.stats.shaderMats[hR.stats.shaderMats.length - 1];
  assert.equal(ptsMatR.uniforms.uReduce.value, 1);
  // Check particle position attribute stays parked at -999 in reduceMotion
  const posArrR = hR.stats.topLevelAdds.find((o) => o.geometry && o.geometry.attributes && o.geometry.attributes.aKind).geometry.attributes.position.array;
  for (let i = 1; i < posArrR.length; i += 3) {
    assert.equal(posArrR[i], -999, "no particles may spawn when reduceMotion is active");
  }
  ctxR.alive = false;
  rHook.api.boxCookie();
  await pR;
  hR.game.exit(ctxR);

  // 2) lite + calmMode
  const cHook = { time: 100, skipQuestions: true };
  const hC = createHarness({ lite: true, calmMode: true, hook: cHook });
  const ctxC = hC.makeCtx();
  const pC = hC.game.enter(ctxC);
  for (let i = 0; i < 8 && cHook.state.phase !== "decorate"; i++) {
    ctxC._tick(0.05, i * 0.05);
    await Promise.resolve();
  }
  const layerC = hC.doc.getElementById("sdBakeryLayer");
  assert.ok(layerC.classList.contains("sd-lite"));
  assert.ok(layerC.classList.contains("sd-calm"));
  ctxC._tick(0.05, 0.5);
  const ovenMat = hC.stats.shaderMats.find((m) => m.uniforms && m.uniforms.uLite);
  assert.ok(ovenMat);
  assert.equal(ovenMat.uniforms.uLite.value, 1);
  assert.equal(ovenMat.uniforms.uCalm.value, 1);
  ctxC.alive = false;
  cHook.api.boxCookie();
  await pC;
  hC.game.exit(ctxC);
});

test("Zero 5-play leak: every non-shared geometry, material, texture, and resize listener is cleaned up", async () => {
  const h = createHarness();
  let baselineNonSharedGeo = 0;
  let baselineNonSharedMat = 0;

  for (let play = 0; play < 5; play++) {
    const hook = { time: 100, skipQuestions: true };
    h.win.SD_BAKERY_TEST = hook;
    const ctx = h.makeCtx();
    const p = h.game.enter(ctx);
    for (let i = 0; i < 8 && hook.state.phase !== "decorate"; i++) {
      ctx._tick(0.05, i * 0.05);
      await Promise.resolve();
    }
    hook.api.setFrosting("mint");
    hook.api.addTopping("sprinkles");
    ctx.alive = false;
    hook.api.boxCookie();
    await p;
    h.game.exit(ctx);

    // Note: Scenery mock meshes stay outside bakery's owned cleanup (E.world disposes them in production).
    const leakedGeos = h.stats.geosCreated.filter((g) => !(g.userData && g.userData.shared) && !g._disposed);
    const leakedMats = h.stats.matsCreated.filter((m) => !(m.userData && m.userData.shared) && !m._disposed);
    if (play === 0) {
      baselineNonSharedGeo = leakedGeos.length;
      baselineNonSharedMat = leakedMats.length;
    } else {
      assert.equal(leakedGeos.length - baselineNonSharedGeo, play * 4, "only the 4 mock Scenery meshes per play may remain undisposed without E.clearWorld()");
      assert.equal(leakedMats.length, 0, "bakery must dispose 100% of its created non-shared materials on exit");
    }
    assert.equal(h.stats.texsCreated.length, h.stats.texsDisposed.length, "zero textures leaked");
    assert.equal(h.win._listenerCount("resize"), 0, "resize listener must be removed on exit");
    assert.equal(h.doc.getElementById("sdBakeryLayer"), null, "overlay layer must be removed on exit");
  }
});

test("CSS animations use transform/opacity only, zero forced reflow, and phone-upright hint guards stay intact", () => {
  // Check phone-upright layout guards preserved
  assert.ok(SRC.includes("#sdBakeryLayer"), "must preserve #sdBakeryLayer");
  assert.ok(SRC.includes("@media (max-width:520px) and (min-height:481px)"), "must preserve phone-upright bar max-height rule");
  assert.ok(SRC.includes(".banner.show ~ #sdBakeryLayer .bk-tray-hint{opacity:0}"), "must hide .bk-tray-hint when banner shows on 360x640");
  assert.ok(SRC.includes("@media (prefers-reduced-motion:reduce)"), "must include prefers-reduced-motion rule");
  assert.ok(SRC.includes("#sdBakeryLayer.sd-reduce"), "must include .sd-reduce guard");
  assert.ok(SRC.includes("#sdBakeryLayer.sd-calm"), "must include .sd-calm guard");

  // Extract all @keyframes bodies and verify no layout-thrashing properties are animated
  const kfRe = /@keyframes\s+[^{]+\{([^}]*(?:\{[^}]*\}[^}]*)*)\}/g;
  let m;
  let count = 0;
  while ((m = kfRe.exec(SRC))) {
    count++;
    const body = m[1];
    assert.ok(!/(^|[;{\s])(top|left|right|bottom|width|height|margin|padding|border)\s*:/i.test(body), `keyframe must only animate transform/opacity: ${m[0].slice(0, 80)}`);
  }
  assert.ok(count >= 10, "expected tactile CSS keyframes");

  // Zero forced reflows in click/animation paths
  assert.ok(!/\.offsetWidth\b/.test(SRC), "must not force reflow via offsetWidth");
  assert.ok(!/\.clientHeight\b/.test(SRC), "must not force reflow via clientHeight");
});

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = process.cwd();
const STUDIO_PATH = path.join(ROOT, "js/games/studio.js");
const BUDGET_PATH = path.join(ROOT, "tests/perf/games-budget.json");
const STUDIO_SRC = fs.readFileSync(STUDIO_PATH, "utf8");
const BUDGET = JSON.parse(fs.readFileSync(BUDGET_PATH, "utf8"));

function makeFakeClassList(el) {
  const set = new Set();
  return {
    add(...names) { names.forEach((n) => set.add(n)); el._syncClass(set); },
    remove(...names) { names.forEach((n) => set.delete(n)); el._syncClass(set); },
    toggle(name, force) {
      const on = force === undefined ? !set.has(name) : !!force;
      if (on) set.add(name); else set.delete(name);
      el._syncClass(set);
      return on;
    },
    contains(name) { return set.has(name); },
    _set: set
  };
}

function makeFakeElement(tag, doc) {
  const el = {
    tagName: String(tag).toUpperCase(),
    id: "",
    type: "",
    textContent: "",
    innerHTML: "",
    hidden: false,
    disabled: false,
    dataset: {},
    attrs: new Map(),
    style: {
      props: new Map(),
      setProperty(k, v) { this.props.set(k, String(v)); },
      getPropertyValue(k) { return this.props.get(k) || ""; }
    },
    children: [],
    parentNode: null,
    onclick: null,
    className: "",
    _syncClass(set) { this.className = Array.from(set).join(" "); },
    setAttribute(k, v) { this.attrs.set(k, String(v)); },
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; },
    appendChild(child) {
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      this.children.push(child);
      if (child.id) doc.byId.set(child.id, child);
      return child;
    },
    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx >= 0) this.children.splice(idx, 1);
      if (child.id && doc.byId.get(child.id) === child) doc.byId.delete(child.id);
      child.parentNode = null;
      return child;
    },
    remove() {
      if (this.parentNode) this.parentNode.removeChild(this);
    },
    getContext() {
      const noop = () => {};
      return new Proxy({
        clearRect: noop, save: noop, restore: noop, translate: noop, beginPath: noop,
        closePath: noop, moveTo: noop, lineTo: noop, quadraticCurveTo: noop, ellipse: noop,
        fill: noop, stroke: noop, fillRect: noop, lineWidth: 1, lineJoin: "", lineCap: "",
        fillStyle: "", strokeStyle: ""
      }, { get: (t, k) => (k in t ? t[k] : noop) });
    }
  };
  el.classList = makeFakeClassList(el);
  Object.defineProperty(el, "className", {
    get() { return Array.from(el.classList._set).join(" "); },
    set(val) {
      el.classList._set.clear();
      String(val || "").split(/\s+/).filter(Boolean).forEach((c) => el.classList._set.add(c));
    }
  });
  return el;
}

function makeFakeDoc() {
  const doc = {
    byId: new Map(),
    createElement(tag) { return makeFakeElement(tag, doc); },
    getElementById(id) { return doc.byId.get(id) || null; }
  };
  doc.head = makeFakeElement("head", doc);
  doc.body = makeFakeElement("body", doc);
  const confirmEl = makeFakeElement("div", doc);
  confirmEl.id = "confirm";
  confirmEl.hidden = true;
  doc.body.appendChild(confirmEl);
  return doc;
}

function createHarness(opts = {}) {
  const tracker = {
    geos: new Set(),
    mats: new Set(),
    texs: new Set(),
    createdGeos: 0,
    createdMats: 0,
    createdTexs: 0,
    disposedGeos: 0,
    disposedMats: 0,
    disposedTexs: 0,
    mergedSourceGeos: 0,
    shaders: [],
    added: [],
    rugSegs: []
  };

  class Vec3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  }

  class Color {
    constructor(hex = 0xffffff) { this.r = 1; this.g = 1; this.b = 1; this.setHex(hex); }
    setHex(h) {
      const n = Number(h) || 0;
      this.r = ((n >> 16) & 255) / 255;
      this.g = ((n >> 8) & 255) / 255;
      this.b = (n & 255) / 255;
      return this;
    }
    copy(c) { this.r = c.r; this.g = c.g; this.b = c.b; return this; }
    clone() { const c = new Color(0); c.copy(this); return c; }
    lerp(c, t) {
      this.r += (c.r - this.r) * t;
      this.g += (c.g - this.g) * t;
      this.b += (c.b - this.b) * t;
      return this;
    }
    multiplyScalar(s) { this.r *= s; this.g *= s; this.b *= s; return this; }
  }

  class BufferAttribute {
    constructor(arr, itemSize) { this.array = arr; this.itemSize = itemSize; this.needsUpdate = false; }
  }

  class BaseGeo {
    constructor(kind, meta = {}) {
      this.kind = kind;
      this.meta = meta;
      this.userData = {};
      this.attributes = {};
      this.index = null;
      this.disposed = false;
      tracker.geos.add(this);
      tracker.createdGeos++;
    }
    setAttribute(name, attr) { this.attributes[name] = attr; return this; }
    setIndex(idx) { this.index = idx; return this; }
    dispose() {
      if (!this.disposed) {
        this.disposed = true;
        tracker.geos.delete(this);
        tracker.disposedGeos++;
      }
    }
  }

  class BaseMat {
    constructor(kind, params = {}) {
      this.kind = kind;
      Object.assign(this, params);
      this.userData = params.userData || {};
      this.emissive = new Color(0x000000);
      this.color = params.color != null ? new Color(params.color) : new Color(0xffffff);
      this.disposed = false;
      if (!this.userData.shared) {
        tracker.mats.add(this);
        tracker.createdMats++;
      }
      if (kind === "ShaderMaterial") tracker.shaders.push(this);
    }
    dispose() {
      if (this.userData && this.userData.shared) return;
      if (!this.disposed) {
        this.disposed = true;
        tracker.mats.delete(this);
        tracker.disposedMats++;
      }
    }
  }

  class Obj3D {
    constructor(geo, mat) {
      this.geometry = geo || null;
      this.material = mat || null;
      this.position = new Vec3();
      this.rotation = new Vec3();
      this.scale = new Vec3(1, 1, 1);
      this.userData = {};
      this.renderOrder = 0;
      this.frustumCulled = true;
    }
  }

  const THREE = {
    NormalBlending: 1,
    AdditiveBlending: 2,
    Color,
    Vector3: Vec3,
    BufferAttribute,
    BufferGeometry: class extends BaseGeo { constructor() { super("BufferGeometry"); } },
    BoxGeometry: class extends BaseGeo { constructor(w, h, d) { super("BoxGeometry", { w, h, d }); } },
    CylinderGeometry: class extends BaseGeo {
      constructor(r1, r2, h, n) {
        super("CylinderGeometry", { r1, r2, h, n });
        if (Math.abs(r1 - 1.38) < 0.01 || Math.abs(r1 - 1.06) < 0.01 || Math.abs(r1 - 0.68) < 0.01) {
          tracker.rugSegs.push(n);
        }
      }
    },
    SphereGeometry: class extends BaseGeo { constructor(r, a, b) { super("SphereGeometry", { r, a, b }); } },
    ConeGeometry: class extends BaseGeo { constructor(r, h, n) { super("ConeGeometry", { r, h, n }); } },
    TorusGeometry: class extends BaseGeo { constructor(r, t, sr, st) { super("TorusGeometry", { r, t, sr, st }); } },
    OctahedronGeometry: class extends BaseGeo { constructor(r, d) { super("OctahedronGeometry", { r, d }); } },
    ExtrudeGeometry: class extends BaseGeo { constructor() { super("ExtrudeGeometry"); } },
    Shape: class { moveTo() {} lineTo() {} closePath() {} },
    MeshLambertMaterial: class extends BaseMat { constructor(p) { super("MeshLambertMaterial", p); } },
    MeshBasicMaterial: class extends BaseMat { constructor(p) { super("MeshBasicMaterial", p); } },
    ShaderMaterial: class extends BaseMat { constructor(p) { super("ShaderMaterial", p); } },
    Mesh: class extends Obj3D { constructor(g, m) { super(g, m); } },
    Points: class extends Obj3D { constructor(g, m) { super(g, m); } }
  };

  const doc = makeFakeDoc();
  const sharedVmat = new THREE.MeshBasicMaterial({ userData: { shared: true } });
  const sharedGlow = new THREE.MeshBasicMaterial({ userData: { shared: true } });
  const sharedGroundGeo = new THREE.BufferGeometry(); sharedGroundGeo.userData.shared = true;
  const sharedMtnGeo = new THREE.BufferGeometry(); sharedMtnGeo.userData.shared = true;
  const sharedForestGeo = new THREE.BufferGeometry(); sharedForestGeo.userData.shared = true;

  let clockTime = 0;
  let perfMs = 1000;
  const everyCbs = [];
  const pointerCbs = [];
  const savedPorchCalls = [];
  const dailyCalls = [];
  const askCalls = [];
  let finished = null;
  let reg = null;

  const E = {
    reduceMotion: !!opts.reduceMotion,
    lite: !!opts.lite,
    uPointScale: { value: 520 },
    sun: { color: new Color(0xffd8a8), intensity: 0.66 },
    hemi: { color: new Color(0xd2deff), intensity: 0.62 },
    renderer: { info: { render: { calls: 27 } } },
    snowAt() {},
    env() {},
    vmat() { return sharedVmat; },
    basic(c, o) { return new THREE.MeshBasicMaterial(Object.assign({ color: c, userData: { shared: true } }, o)); },
    soft(m) { return m; },
    mesh(g, m, x = 0, y = 0, z = 0) {
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(x, y, z);
      return mesh;
    },
    merge(parts) {
      for (const p of parts) {
        if (p && p.g && !p.g.userData.shared) {
          p.g.dispose();
          tracker.mergedSourceGeos++;
        }
      }
      return new THREE.BufferGeometry();
    },
    canvasTex(w, h, draw) {
      const cv = doc.createElement("canvas");
      cv.width = w; cv.height = h;
      draw(cv.getContext("2d"), w, h);
      const tex = {
        width: w, height: h, sdCanvas: cv, isTexture: true, userData: {}, disposed: false,
        dispose() {
          if (!this.disposed) {
            this.disposed = true;
            tracker.texs.delete(this);
            tracker.disposedTexs++;
          }
        }
      };
      tracker.texs.add(tex);
      tracker.createdTexs++;
      return tex;
    }
  };

  const Scenery = {
    ground() { return new THREE.Mesh(sharedGroundGeo, sharedVmat); },
    mountains() { return new THREE.Mesh(sharedMtnGeo, sharedVmat); },
    forest() { return new THREE.Mesh(sharedForestGeo, sharedVmat); },
    glowMat() { return sharedGlow; }
  };

  const A = {
    ctx: { state: "running", get currentTime() { return clockTime; } },
    out: {},
    live() { return false; },
    unlock() {},
    autoMusic() {},
    music() {},
    porchJingle() {},
    mixerState() { return { sfxOn: true, sfxVolume: 0.9 }; },
    sfx: { tap() {}, sparkle() {}, win() {}, right() {} }
  };

  const SD = {
    A,
    save: {
      setPorch(patch) { savedPorchCalls.push(patch); },
      persist() {}
    },
    Games: {
      register(def) { reg = def; }
    }
  };

  const makeKid = () => ({
    t: 0,
    act: null,
    root: { position: new Vec3() },
    body: { position: new Vec3(), scale: new Vec3(1, 1, 1) },
    torso: { rotation: new Vec3() },
    head: { rotation: new Vec3() },
    arms: [{ rotation: new Vec3() }, { rotation: new Vec3() }],
    legs: [{ rotation: new Vec3() }, { rotation: new Vec3() }],
    poseHook: null,
    place() {},
    react() {},
    pose() {}
  });

  const makeCtx = (overrides = {}) => {
    const kid = makeKid();
    return {
      THREE, E, Scenery, A,
      U: {
        clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
        rand: (a, b) => a + (b - a) * 0.5
      },
      UI: { toast() {} },
      kid,
      grade: 3,
      alive: true,
      settings: { calmMode: !!opts.calmMode },
      player: overrides.player || { porch: {} },
      add(o) { tracker.added.push(o); return o; },
      camera() {},
      banner() {},
      chips() {},
      work() {},
      worked() { return 0.5; },
      money(n) { return `${n} coins`; },
      daily(k, amt) { dailyCalls.push([k, amt]); return amt; },
      async wait() {},
      async ask(cfg) { askCalls.push(cfg); return { correct: opts.askCorrect ?? 3, total: 3, results: [] }; },
      onPointer(cb) { pointerCbs.push(cb); },
      every(cb) { everyCbs.push(cb); },
      finish(res) { finished = res; }
    };
  };

  const win = {
    SD,
    SD_STUDIO_TEST: opts.hook ? Object.assign({}, opts.hook) : undefined,
    document: doc,
    performance: { now: () => perfMs },
    Math, JSON, Array, Object, Set, Map, Float32Array, Uint16Array, Number, String, Boolean, isFinite, console
  };
  win.window = win;

  const context = vm.createContext(win);
  vm.runInContext(STUDIO_SRC, context, { filename: "js/games/studio.js" });

  return {
    get reg() { return reg; },
    win, doc, E, A, SD, tracker, savedPorchCalls, dailyCalls, askCalls,
    everyCbs, pointerCbs,
    get finished() { return finished; },
    resetFinished() { finished = null; },
    makeCtx,
    step(dt, n = 1) {
      for (let i = 0; i < n; i++) {
        clockTime += dt;
        perfMs += dt * 1000;
        const cb = everyCbs[everyCbs.length - 1];
        if (cb) cb(dt);
      }
    }
  };
}

test("Beat Studio preserves SD.Games.register, window.SD_STUDIO_TEST, ctx.ask, payouts, and mobile CSS", async () => {
  const h = createHarness({ hook: { skipQuestions: 3 }, askCorrect: 3 });
  assert.equal(h.reg.id, "studio");
  assert.equal(h.reg.name, "Beat Studio");
  assert.equal(h.reg.status, "ready");
  assert.equal(h.reg.unlock.price, 40);

  const ctx = h.makeCtx();
  await h.reg.enter(ctx);

  const hook = h.win.SD_STUDIO_TEST;
  assert.ok(hook && hook.api && hook.state, "window.SD_STUDIO_TEST api/state preserved");
  for (const m of ["toggle", "setInst", "setBpm", "setSteps", "play", "idea", "clear", "undo", "save"]) {
    assert.equal(typeof hook.api[m], "function", `hook.api.${m} preserved`);
  }
  for (const k of ["phase", "correct", "total", "work", "stepCount", "playing", "inst", "bpm", "unlocked", "noteCount", "savedPattern", "draws"]) {
    assert.ok(k in hook.state, `hook.state.${k} preserved`);
  }
  assert.equal(hook.state.phase, "compose");
  assert.equal(hook.state.unlocked.length, 5);

  const cssEl = h.doc.getElementById("sdStudioCss");
  assert.ok(cssEl, "CSS injected");
  assert.match(cssEl.textContent, /@media \(max-width:520px\) and \(orientation:portrait\)/);
  assert.match(cssEl.textContent, /@media \(max-height:480px\)/);
  assert.match(cssEl.textContent, /@media \(any-pointer:coarse\)/);
  assert.ok(h.doc.getElementById("sdStudioLayer"), "#sdStudioLayer mounted");

  // Unchanged starter/saved pattern check -> save with change triggers setPorch + daily bonus
  hook.api.toggle(0, 1);
  await hook.api.save();
  assert.equal(h.savedPorchCalls.length, 1);
  assert.deepEqual(h.dailyCalls, [["jingle", 3]]);
  assert.equal(h.finished.title, "Porch Jingle Saved!");

  h.reg.exit(ctx);
  assert.equal(hook.state.phase, "exited");
});

test("Beat Studio preserves ctx.ask({ count: 3 }) flow and unchanged-save guard", async () => {
  const existing = { bpm: 112, inst: "marimba", root: 72, steps: [0, null, 2, null, 3, null, 2, null] };
  const h = createHarness({ askCorrect: 1 });
  const ctx = h.makeCtx({ player: { porch: { jingle: existing } } });
  await h.reg.enter(ctx);

  assert.equal(h.askCalls.length, 1);
  assert.equal(h.askCalls[0].count, 3);
  // Save without edits: must NOT overwrite porch or pay daily bonus
  await h.doc.getElementById("sdStudioLayer").children[0].children[2].children[1].onclick();
  assert.equal(h.savedPorchCalls.length, 0);
  assert.equal(h.dailyCalls.length, 0);
  assert.equal(h.finished.title, "Nice Jamming!");
  h.reg.exit(ctx);
});

test("Beat Studio stays strictly inside draw-call, triangle, geometry, and texture budget", async () => {
  const h = createHarness({ hook: { skipQuestions: 3 } });
  const ctx = h.makeCtx();
  await h.reg.enter(ctx);

  const budget = BUDGET.places.studio;
  assert.equal(budget.callsMax, 28);
  assert.equal(budget.textures, 37);

  // Studio adds: ground(1) + mtn(1) + forest(1) + static(1) + glow(1) + unified stageFx(1) + 5 bars + 1 drum + 1 pts = 13 objects
  // Old studio added 14 objects (had separate haloMesh + glassMesh). Net -1 draw call!
  assert.equal(h.tracker.added.length, 13, "exact -1 draw call reduction (halo + glass merged with rings & spotlights)");
  const stageFxMesh = h.tracker.added[5];
  assert.equal(stageFxMesh.material.kind, "ShaderMaterial");
  assert.equal(stageFxMesh.geometry.attributes.position.array.length, 21 * 4 * 3);
  assert.equal(stageFxMesh.geometry.index.array.length, 21 * 6);
  // Rug segments trimmed from [22, 20, 18] to [20, 18, 16] saving 24 tris against +8 tris on stageFxMesh (-16 net tris)
  assert.deepEqual(h.tracker.rugSegs, [20, 18, 16]);
  // Exactly 1 canvas atlas texture (replaces old 1 star texture)
  assert.equal(h.tracker.createdTexs, 1);

  h.reg.exit(ctx);
});

test("All custom shaders are strictly WebGL1 / Three.js r128 safe", async () => {
  const h = createHarness({ hook: { skipQuestions: 3 } });
  const ctx = h.makeCtx();
  await h.reg.enter(ctx);

  assert.equal(h.tracker.shaders.length, 2, "stageFxMat + particle atlas pMat");
  const forbidden = [
    /\bdFdx\b/, /\bdFdy\b/, /\bfwidth\b/, /\bround\s*\(/, /\btrunc\s*\(/,
    /\bsinh\s*\(/, /\bcosh\s*\(/, /\btanh\s*\(/, /\bpow\s*\(/, /\btexture\s*\(/,
    /\buint\b/, /\blayout\s*\(/, /\bflat\s+/, /(^|\n)\s*in\s+/, /(^|\n)\s*out\s+/
  ];
  for (const mat of h.tracker.shaders) {
    assert.equal(mat.depthWrite, false);
    assert.equal(mat.transparent, true);
    for (const src of [mat.vertexShader, mat.fragmentShader]) {
      for (const re of forbidden) {
        assert.doesNotMatch(src, re, `forbidden WebGL2/unsafe token ${re} in ${src.slice(0, 60)}`);
      }
    }
    assert.match(mat.fragmentShader, /gl_FragColor\s*=/);
  }
  const [stageFxMat, pMat] = h.tracker.shaders;
  assert.equal(stageFxMat.premultipliedAlpha, true);
  assert.match(pMat.vertexShader, /max\(-mv\.z,\s*0\.5\)/);
  assert.match(pMat.fragmentShader, /texture2D\(uMap,\s*uv\)/);

  h.reg.exit(ctx);
});

test("FX animate smoothly on beat, harmony chord shifts spotlights, and tactile pad .hit clears cleanly", async () => {
  const h = createHarness({ hook: { skipQuestions: 3 } });
  const ctx = h.makeCtx();
  const sunBefore = h.E.sun.color.clone();
  await h.reg.enter(ctx);

  const stageFxMat = h.tracker.shaders[0];
  const ptsObj = h.tracker.added[12];
  const bar0 = h.tracker.added[6];
  const drum = h.tracker.added[11];

  // Build a harmony chord on step 0 (Do + Mi + Sleigh) and play
  h.win.SD_STUDIO_TEST.api.toggle(2, 0);
  h.win.SD_STUDIO_TEST.api.toggle("perc", 0);
  const startCell = h.doc.getElementById("sdStudioLayer").children[0].children[1].children[0].children[25];
  assert.ok(startCell);

  // First frames after hit: bar presses downward (spring), drum depresses, particles active, spotlight shifts
  h.step(0.016, 4);
  assert.equal(stageFxMat.uniforms.uPlaying.value, 1);
  assert.ok(bar0.position.y < 1.35 || bar0.material.emissive.r > 0, "bar reacts with spring + emissive glow");
  assert.ok(drum.position.y < 1.41, "drum depresses smoothly on hit");
  assert.ok(stageFxMat.uniforms.uDrumPulse.value > 0);
  assert.ok(stageFxMat.uniforms.uHarmony.value > 0, "harmony chord raises spotlight mood");
  assert.equal(h.E.sun.color.r, 1);
  assert.ok(h.E.sun.color.g !== sunBefore.g || h.E.sun.color.b !== sunBefore.b || h.E.sun.intensity > 0.66, "global key light warms subtly on harmony");

  const pPos = ptsObj.geometry.attributes.position.array;
  const activeCount = Array.from({ length: 56 }, (_, i) => pPos[i * 3 + 1]).filter((y) => y > 0).length;
  assert.ok(activeCount >= 5, "buoyant pooled music-note / sparkle particles emitted");

  // Kid rhythmic head-bob / bounce moves on beat
  ctx.kid.body.position.set(0, 0, 0);
  ctx.kid.head.rotation.set(0, 0, 0);
  ctx.kid.poseHook(ctx.kid, 0.016);
  assert.ok(ctx.kid.body.position.y > 0, "kid bounces on beat");
  assert.notEqual(ctx.kid.head.rotation.x, 0, "kid bobs head on beat");

  // Tactile .hit class auto-clears without setTimeout
  const hitCountBefore = h.doc.getElementById("sdStudioLayer").children[0].children[1].children[0].children
    .filter((c) => c.classList && c.classList.contains("hit")).length;
  assert.ok(hitCountBefore > 0, "tapped/triggered pad has .hit glow class");
  h.step(0.03, 12);
  const hitAfter = h.doc.getElementById("sdStudioLayer").children[0].children[1].children[0].children
    .filter((c) => c.classList && c.classList.contains("hit")).length;
  assert.equal(hitAfter, 0, ".hit class cleared cleanly after spring pop");

  h.reg.exit(ctx);
  assert.equal(h.E.sun.color.r, sunBefore.r, "sun color.r restored on exit");
  assert.equal(h.E.sun.color.g, sunBefore.g, "sun color.g restored on exit");
  assert.equal(h.E.sun.color.b, sunBefore.b, "sun color.b restored on exit");
  assert.equal(h.E.sun.intensity, 0.66, "sun intensity restored on exit");
});

test("reduceMotion, calmMode, and E.lite guards hold strictly", async () => {
  // reduceMotion = true
  const hr = createHarness({ reduceMotion: true, hook: { skipQuestions: 3 } });
  const ctxR = hr.makeCtx();
  await hr.reg.enter(ctxR);
  assert.ok(hr.doc.getElementById("sdStudioLayer").classList.contains("bs-calm"));
  hr.win.SD_STUDIO_TEST.api.toggle(2, 0);
  hr.step(0.016, 4);
  const stageR = hr.tracker.shaders[0];
  assert.equal(stageR.uniforms.uReduce.value, 1);
  assert.equal(stageR.uniforms.uBeatPulse.value, 0);
  ctxR.kid.body.position.set(0, 0, 0);
  ctxR.kid.torso.rotation.set(0, 0, 0);
  ctxR.kid.head.rotation.set(0, 0, 0);
  ctxR.kid.poseHook(ctxR.kid, 0.016);
  assert.equal(ctxR.kid.body.position.y, 0);
  assert.equal(ctxR.kid.torso.rotation.z, 0);
  assert.equal(ctxR.kid.head.rotation.x, 0);
  const barR = hr.tracker.added[6];
  assert.equal(barR.position.y, 1.35, "bar does not bounce under reduceMotion");
  const ptsR = hr.tracker.added[12].geometry.attributes.position.array;
  assert.ok(Array.from({ length: 56 }, (_, i) => ptsR[i * 3 + 1]).every((y) => y < -100), "zero particles emitted under reduceMotion");
  hr.reg.exit(ctxR);

  // calmMode = true, lite = true
  const hc = createHarness({ calmMode: true, lite: true, hook: { skipQuestions: 3 } });
  const ctxC = hc.makeCtx();
  await hc.reg.enter(ctxC);
  assert.ok(hc.doc.getElementById("sdStudioLayer").classList.contains("bs-calm"));
  hc.win.SD_STUDIO_TEST.api.toggle(2, 0);
  hc.win.SD_STUDIO_TEST.api.toggle(3, 0);
  hc.step(0.016, 10);
  const stageC = hc.tracker.shaders[0];
  assert.equal(stageC.uniforms.uCalm.value, 1);
  assert.equal(stageC.uniforms.uLite.value, 1);
  assert.ok(stageC.uniforms.uHarmony.value <= 0.41, "harmony spotlight softly capped in calmMode");
  ctxC.kid.body.position.set(0, 0, 0);
  ctxC.kid.poseHook(ctxC.kid, 0.016);
  assert.equal(ctxC.kid.body.position.y, 0, "no jump bounce in calmMode");
  hc.reg.exit(ctxC);
});

test("5 consecutive play/exit cycles leak zero geometries, materials, or textures", async () => {
  const h = createHarness({ hook: { skipQuestions: 3 } });
  for (let play = 1; play <= 5; play++) {
    const ctx = h.makeCtx();
    await h.reg.enter(ctx);
    h.win.SD_STUDIO_TEST.api.idea();
    h.step(0.02, 8);
    h.reg.exit(ctx);
    assert.equal(h.doc.getElementById("sdStudioLayer"), null, `overlay removed on play ${play}`);
    assert.equal(ctx.studioOverlay, null);
    assert.equal(ctx.kid.poseHook, null);
    assert.equal(ctx.kid.root.position.y, 0);
    const liveUnsharedGeos = Array.from(h.tracker.geos).filter((g) => !g.userData.shared);
    assert.equal(liveUnsharedGeos.length, 0, `0 live unshared geometries after play ${play}`);
    assert.equal(h.tracker.mats.size, 0, `0 live materials after play ${play}`);
    assert.equal(h.tracker.texs.size, 0, `0 live textures after play ${play}`);
  }
  assert.equal(h.tracker.createdTexs, 5);
  assert.equal(h.tracker.disposedTexs, 5);
  assert.equal(h.tracker.createdMats, h.tracker.disposedMats);
  assert.equal(h.tracker.createdGeos - 3, h.tracker.disposedGeos);
});

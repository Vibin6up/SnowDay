/* AAA Ice Fishing Polish unit & WebGL1/disposal verification suite (CLI-only, no browser/GPU). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { ROOT, pageScripts } from "./lib/game.mjs";

const FISH_PATH = path.join(ROOT, "js/games/fishing.js");
const BUDGET_PATH = path.join(ROOT, "tests/perf/games-budget.json");
const fishSrc = fs.readFileSync(FISH_PATH, "utf8");
const budget = JSON.parse(fs.readFileSync(BUDGET_PATH, "utf8"));

/** Extract the real Three.js script path from index.html. */
function findThreeScript() {
  const s = pageScripts().find((f) => /\/three(\.min)?\.js$/.test(f));
  return path.join(ROOT, s || "lib/three.min.js");
}

/** Minimal 2D canvas context stub that records draw calls safely. */
function makeCanvas2d() {
  const grad = () => ({ addColorStop() {} });
  return {
    fillStyle: "", strokeStyle: "", lineWidth: 1, lineCap: "", lineJoin: "", font: "",
    textAlign: "", textBaseline: "", globalCompositeOperation: "", shadowColor: "", shadowBlur: 0,
    lineDashOffset: 0,
    clearRect() {}, fillRect() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {},
    arc() {}, arcTo() {}, ellipse() {}, quadraticCurveTo() {}, fill() {}, stroke() {},
    fillText() {}, strokeText() {}, save() {}, restore() {}, setLineDash() {},
    measureText: (t) => ({ width: String(t).length * 30 }),
    createRadialGradient: grad,
    createLinearGradient: grad
  };
}

/** Create an isolated VM with real THREE.js and a tracked mock engine/context to exercise fishing.js. */
function createFishingHarness(opts = {}) {
  const createdGeos = new Set();
  const createdMats = new Set();
  const createdTex = new Set();
  const disposedGeos = new Set();
  const disposedMats = new Set();
  const disposedTex = new Set();
  const listeners = new Map();
  const bodyClasses = new Set();

  const makeEl = (tag) => {
    const el = {
      tag, id: "", width: 512, height: 256, textContent: "", innerHTML: "", offsetHeight: 60, offsetTop: 12,
      disabled: false, hidden: true, style: {}, parentNode: null,
      classList: {
        add: (c) => bodyClasses.add(c),
        remove: (c) => bodyClasses.delete(c),
        contains: (c) => bodyClasses.has(c)
      },
      getContext: () => makeCanvas2d(),
      getBoundingClientRect: () => ({ bottom: 80 }),
      appendChild() {}, removeChild() {}, focus() {}, blur() {}
    };
    return el;
  };

  const doc = {
    body: {
      classList: {
        add: (c) => bodyClasses.add(c),
        remove: (c) => bodyClasses.delete(c),
        contains: (c) => bodyClasses.has(c)
      }
    },
    head: { appendChild() {} },
    getElementById: (id) => (id === "banner" ? makeEl("div") : null),
    querySelector: () => null,
    createElement: (t) => makeEl(t)
  };

  const fishTest = opts.fishTest === false ? null : Object.assign({}, opts.fishTest || {});
  const registered = [];
  const win = {
    console, Math, Date, Float32Array, Uint8Array, Promise, Set, Map, Array, Object, Number, String, Boolean, RegExp, JSON,
    innerWidth: 1366, innerHeight: 768,
    document: doc,
    DOMParser: class { parseFromString(s) { return { body: { textContent: String(s).replace(/<[^>]*>/g, "") } }; } },
    matchMedia: () => ({ matches: false }),
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn); },
    removeEventListener(type, fn) { if (listeners.has(type)) listeners.get(type).delete(fn); },
    SD_FISH_TEST: fishTest,
    SD: {
      Games: { register: (def) => registered.push(def) },
      Q: { isOpen: () => false, speechParts: null },
      Whiteboard: null,
      MathTools: null,
      A: { sfx: {} }
    }
  };
  win.window = win.self = win.globalThis = win;
  const vmCtx = vm.createContext(win);
  vm.runInContext(fs.readFileSync(findThreeScript(), "utf8"), vmCtx, { filename: "three.min.js" });

  // Wrap THREE constructors/prototypes so every allocated geo/mat/tex is tracked.
  const THREE = win.THREE;
  function trackGeo(g) {
    if (!g || createdGeos.has(g)) return g;
    createdGeos.add(g);
    const orig = g.dispose.bind(g);
    g.dispose = () => { disposedGeos.add(g); return orig(); };
    return g;
  }
  function trackMat(m) {
    if (!m || createdMats.has(m)) return m;
    createdMats.add(m);
    const orig = m.dispose.bind(m);
    m.dispose = () => { disposedMats.add(m); return orig(); };
    return m;
  }
  function trackTex(t) {
    if (!t || createdTex.has(t)) return t;
    createdTex.add(t);
    const orig = t.dispose.bind(t);
    t.dispose = () => { disposedTex.add(t); return orig(); };
    return t;
  }
  const origGeoDispose = THREE.BufferGeometry.prototype.dispose;
  THREE.BufferGeometry.prototype.dispose = function () { disposedGeos.add(this); return origGeoDispose.apply(this, arguments); };
  const origMatDispose = THREE.Material.prototype.dispose;
  THREE.Material.prototype.dispose = function () { disposedMats.add(this); return origMatDispose.apply(this, arguments); };
  const origTexDispose = THREE.Texture.prototype.dispose;
  THREE.Texture.prototype.dispose = function () { disposedTex.add(this); return origTexDispose.apply(this, arguments); };

  const OrigCanvasTex = THREE.CanvasTexture;
  THREE.CanvasTexture = function (...args) { return trackTex(new OrigCanvasTex(...args)); };
  THREE.CanvasTexture.prototype = OrigCanvasTex.prototype;

  vm.runInContext(fishSrc, vmCtx, { filename: "js/games/fishing.js" });
  assert.equal(registered.length, 1, "fishing.js must call SD.Games.register once");
  const def = registered[0];

  // Shared mock engine caches mirroring js/core/engine.js.
  const geoCache = Object.create(null);
  const basicCache = Object.create(null);
  const sharedVmat = trackMat(new THREE.MeshLambertMaterial({ vertexColors: true }));
  sharedVmat.userData.shared = true;
  const sceneTex = new Set();
  const capturedShaders = [];

  const E = {
    reduceMotion: !!opts.reduceMotion,
    lite: !!opts.lite,
    paused: false,
    time: 0,
    camSpeed: 3,
    uPointScale: { value: 600 },
    camera: new THREE.PerspectiveCamera(45, 1366 / 768, 0.1, 200),
    canvasTex(w, h, draw) {
      const cv = makeEl("canvas"); cv.width = w; cv.height = h;
      draw(makeCanvas2d(), w, h);
      const t = new THREE.CanvasTexture(cv);
      sceneTex.add(t);
      t.addEventListener("dispose", () => sceneTex.delete(t));
      return t;
    },
    geo(key, make) {
      if (!geoCache[key]) {
        const g = trackGeo(make());
        g.userData.shared = true;
        geoCache[key] = g;
      }
      return geoCache[key];
    },
    mesh(geo, mat, x, y, z) {
      trackGeo(geo); trackMat(mat);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x || 0, y || 0, z || 0);
      return m;
    },
    merge(parts) {
      for (const p of parts) { if (p.g && p.g.dispose && !(p.g.userData && p.g.userData.shared)) p.g.dispose(); }
      return trackGeo(new THREE.BoxGeometry(1, 1, 1));
    },
    vmat() { return sharedVmat; },
    basic(color) {
      const k = "b" + color;
      if (!basicCache[k]) {
        const m = trackMat(new THREE.MeshBasicMaterial({ color }));
        m.userData.shared = true;
        basicCache[k] = m;
      }
      return basicCache[k];
    },
    soft(mat) {
      trackMat(mat);
      return mat;
    },
    toScreen(v, out) {
      out.x = 683 + v.x * 50; out.y = 384 + v.z * 35; out.behind = false;
      return out;
    },
    freeTex(t) { if (t && t.isTexture && !(t.userData && t.userData.shared)) t.dispose(); },
    disposeMat(m) {
      if (!m || (m.userData && m.userData.shared)) return;
      for (const k in m) E.freeTex(m[k]);
      if (m.uniforms) for (const k in m.uniforms) { const v = m.uniforms[k] && m.uniforms[k].value; if (v) E.freeTex(v); }
      m.dispose();
    },
    dispose(obj) {
      if (!obj) return;
      obj.traverse((o) => {
        if (o.geometry && !(o.geometry.userData && o.geometry.userData.shared)) o.geometry.dispose();
        if (o.material) { if (Array.isArray(o.material)) o.material.forEach(E.disposeMat); else E.disposeMat(o.material); }
      });
      if (obj.parent) obj.parent.remove(obj);
    }
  };
  E.camera.position.set(0, 10.4, 15.6);
  E.camera.lookAt(0, -0.4, -0.3);
  E.camera.updateMatrixWorld();

  function makeCtx() {
    const world = new THREE.Group();
    const everyFns = [];
    const chipsHistory = [];
    const actionsHistory = [];
    const pointerFns = [];
    let live = true;
    const waitResolvers = [];
    const kid = {
      root: new THREE.Group(),
      legs: [{ rotation: { x: 0 } }, { rotation: { x: 0 } }],
      arms: [{ rotation: { set() {} } }, { rotation: { set() {} } }],
      hands: null,
      act: null,
      poseHook: null,
      place(x, z) { this.root.position.x = x; this.root.position.z = z; },
      react() {},
      emote() {}
    };
    const ctx = {
      alive: true,
      grade: opts.grade || 3,
      settings: { calmMode: !!opts.calmMode, readChoices: false },
      E, THREE, kid,
      U: {
        clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
        rand: (a, b) => a + (b - a) * 0.5,
        pick: (arr) => arr[0],
        shuffle: (arr) => arr
      },
      A: { sfx: {}, say() {} },
      Q: { record() {} },
      Scenery: {
        C: { woodD: 0x553311, trim: 0xffffff },
        ground: () => new THREE.Group(),
        mountains: () => new THREE.Group(),
        forest: () => new THREE.Group(),
        drifts: () => new THREE.Group(),
        smoke: () => new THREE.Group(),
        sled: () => new THREE.Group(),
        shadows: () => new THREE.Group()
      },
      UI: { toast() {} },
      add(o) {
        o.traverse((n) => {
          if (n.geometry) trackGeo(n.geometry);
          if (n.material) {
            const ms = Array.isArray(n.material) ? n.material : [n.material];
            for (const m of ms) {
              trackMat(m);
              if (m.map) trackTex(m.map);
              if (m.isShaderMaterial) capturedShaders.push({ name: "ShaderMaterial", vert: m.vertexShader, frag: m.fragmentShader, mat: m });
              if (typeof m.onBeforeCompile === "function" && m.customProgramCacheKey && m.customProgramCacheKey().includes("_fish")) {
                const sh = {
                  uniforms: {},
                  vertexShader: "#include <project_vertex>\n",
                  fragmentShader: "gl_FragColor = vec4( outgoingLight, diffuseColor.a );"
                };
                m.onBeforeCompile(sh, null);
                capturedShaders.push({ name: "fishMat.onBeforeCompile", vert: sh.vertexShader, frag: sh.fragmentShader, mat: m, uniforms: sh.uniforms });
              }
            }
          }
        });
        world.add(o);
        return o;
      },
      every(fn) { everyFns.push(fn); },
      camera() {},
      chips(c) { chipsHistory.push(c); },
      actions(a) { actionsHistory.push(a); },
      banner() {},
      wait() { return new Promise((r) => { waitResolvers.push(r); if (!live) r(); }); },
      money: (n) => `$${n}`,
      gain: () => 5,
      pickup() {},
      wrongSecs: () => 0.1,
      nextQuestion: () => ({
        title: "2 + 2 = ?",
        answers: [
          { text: "3", correct: false },
          { text: "4", correct: true },
          { text: "5", correct: false }
        ],
        explain: "2 and 2 make 4."
      }),
      askCard: async () => true,
      onPointer(fn) { pointerFns.push(fn); },
      finish() {},
      _world: world,
      _everyFns: everyFns,
      _chipsHistory: chipsHistory,
      _actionsHistory: actionsHistory,
      _pointerFns: pointerFns,
      _stop() { live = false; ctx.alive = false; waitResolvers.splice(0).forEach((r) => r()); }
    };
    return ctx;
  }

  function clearWorld(ctx) {
    E.dispose(ctx._world);
    sceneTex.forEach((t) => E.freeTex(t));
    sceneTex.clear();
  }

  function liveLeaks() {
    const g = [...createdGeos].filter((x) => !(x.userData && x.userData.shared) && !disposedGeos.has(x));
    const m = [...createdMats].filter((x) => !(x.userData && x.userData.shared) && !disposedMats.has(x));
    const t = [...createdTex].filter((x) => !(x.userData && x.userData.shared) && !disposedTex.has(x));
    return { g, m, t };
  }

  return {
    def, E, win, bodyClasses, listeners, fishTest, capturedShaders, sceneTex,
    createdGeos, createdMats, createdTex, disposedGeos, disposedMats, disposedTex,
    geoCache, makeCtx, clearWorld, liveLeaks
  };
}

/** Validate a GLSL ES 1.00 (WebGL1 / Three.js r128) shader string for forbidden constructs. */
function assertWebGL1Safe(src, label) {
  assert.ok(!/\b(dFdx|dFdy|fwidth)\s*\(/.test(src), `${label}: must not use derivatives (dFdx/dFdy/fwidth)`);
  assert.ok(!/\bround\s*\(/.test(src), `${label}: must not use GLSL ES 3.00 round()`);
  assert.ok(!/\btexture\s*\(/.test(src), `${label}: must not use GLSL ES 3.00 texture()`);
  assert.ok(!/\blayout\s*\(/.test(src), `${label}: must not use layout()`);
  assert.ok(!/\buint\b/.test(src), `${label}: must not use uint`);
  // Every pow(arg1, ...) must guard arg1 with max(
  const powMatches = [...src.matchAll(/\bpow\s*\(([^,]+),/g)];
  for (const m of powMatches) {
    assert.ok(/\bmax\s*\(/.test(m[1]), `${label}: unguarded pow(${m[1].trim()}, ...)`);
  }
  // No inverted numeric literal smoothstep(a, b, x) where a >= b
  const ssMatches = [...src.matchAll(/\bsmoothstep\s*\(\s*(-?\d*\.?\d+)\s*,\s*(-?\d*\.?\d+)\s*,/g)];
  for (const m of ssMatches) {
    assert.ok(parseFloat(m[1]) < parseFloat(m[2]), `${label}: inverted smoothstep(${m[1]}, ${m[2]}, ...)`);
  }
  // Balanced parens and braces
  let p = 0, b = 0;
  for (const ch of src) {
    if (ch === "(") p++; else if (ch === ")") p--;
    if (ch === "{") b++; else if (ch === "}") b--;
    assert.ok(p >= 0 && b >= 0, `${label}: unmatched delimiter`);
  }
  assert.equal(p, 0, `${label}: unbalanced parens`);
  assert.equal(b, 0, `${label}: unbalanced braces`);
}

test("fishing.js is a classic IIFE script registering on window.SD and keeps HUD chips / payout / test hooks intact", () => {
  assert.match(fishSrc, /\(function\s*\(SD\)\s*\{\s*"use strict";/);
  assert.ok(!/^\s*(import|export)\s/m.test(fishSrc), "must not use ES module syntax");

  const h = createFishingHarness({ fishTest: { gold: true } });
  assert.equal(h.def.id, "fishing");
  assert.equal(h.def.status, "ready");
  assert.equal(typeof h.def.enter, "function");
  assert.equal(typeof h.def.exit, "function");

  const ctx = h.makeCtx();
  h.def.enter(ctx);

  // SD_FISH_TEST hooks preserved
  assert.ok(h.fishTest.state, "SD_FISH_TEST.state must be set");
  assert.ok("phase" in h.fishTest.state && "round" in h.fishTest.state && "caught" in h.fishTest.state && "coins" in h.fishTest.state);
  assert.equal(typeof h.fishTest.where, "function");
  assert.equal(typeof h.fishTest.tags, "function");

  // Exactly 3 HUD chips (fish, bucket, streak) — no extra chips added
  assert.ok(ctx._chipsHistory.length >= 1);
  const chipIds = Array.from(ctx._chipsHistory[0], (c) => c.id);
  assert.deepEqual(chipIds, ["fish", "bucket", "streak"]);

  // Budget row check + structural invariants
  const fBudget = budget.places.fishing;
  assert.equal(fBudget.callsMax, 52);
  assert.equal(fBudget.trianglesMax, 41855);
  assert.equal(fBudget.textures, 47);
  assert.equal(fBudget.geometries, 319);
  assert.ok(!fishSrc.includes("drawHoleWater"), "drawHoleWater canvas texture should be replaced by unified holeWater shader");
  assert.ok(fishSrc.includes('E.geo("fi.holeWater"'), "holeWater geometry must be shared via E.geo");
  assert.ok(fishSrc.includes('E.geo("fi.lanternPool"'), "lanternPool geometry must be shared via E.geo");
  assert.ok(fishSrc.includes("ctx.askCard("), "ctx.askCard flow must be preserved");
  assert.ok(fishSrc.includes("ctx.gain("), "payout gain flow must be preserved");
  assert.ok(fishSrc.includes("ctx.pickup("), "bonus pickup flow must be preserved");
  assert.ok(fishSrc.includes("ctx.finish("), "finish flow must be preserved");

  ctx._stop();
  h.def.exit(ctx);
  assert.equal(h.fishTest.where, null, "exit must clear SD_FISH_TEST.where");
  assert.equal(h.bodyClasses.has("sd-fishing"), false, "exit must remove sd-fishing body class");
  assert.equal(ctx.kid.poseHook, null, "exit must clear kid.poseHook");
  assert.equal(ctx.kid.root.position.y, 0, "exit must reset kid.root.position.y");
  assert.equal(ctx.kid.root.scale.x, 1);
  assert.equal(ctx.kid.root.scale.y, 1);
  assert.equal(ctx.kid.root.scale.z, 1);
  assert.equal(h.listeners.get("keydown")?.size || 0, 0, "exit must remove keydown listener");
  h.clearWorld(ctx);
});

test("all shaders in fishing.js are WebGL1 / Three.js r128 safe (zero dFdx/dFdy/round/unguarded pow/inverted smoothstep)", () => {
  const h = createFishingHarness();
  const ctx = h.makeCtx();
  h.def.enter(ctx);

  assert.ok(h.capturedShaders.length >= 3, "expected holeWater, pts, and fishMat shaders to be captured");
  for (const s of h.capturedShaders) {
    assertWebGL1Safe(s.vert, `${s.name}.vert`);
    assertWebGL1Safe(s.frag, `${s.name}.frag`);
  }

  // Verify specific AAA shader features are wired
  const holeShader = h.capturedShaders.find((s) => s.mat && s.mat.uniforms && "uPulseT" in s.mat.uniforms && "uTension" in s.mat.uniforms);
  assert.ok(holeShader, "unified holeWater ShaderMaterial must expose uPulseT and uTension uniforms");
  const ptsShader = h.capturedShaders.find((s) => s.mat && s.mat.uniforms && "uScale" in s.mat.uniforms);
  assert.ok(ptsShader, "pts ShaderMaterial must exist");
  assert.ok(ptsShader.vert.includes("attribute float pstyle"), "pts shader must support pstyle droplets/sparkles/aurora motes");
  const fishShader = h.capturedShaders.find((s) => s.name === "fishMat.onBeforeCompile");
  assert.ok(fishShader && fishShader.frag.includes("uFishGold") && fishShader.frag.includes("uFishIri"), "fish shader must support iridescence & golden aurora gleam");

  ctx._stop();
  h.def.exit(ctx);
  h.clearWorld(ctx);
});

test("runtime loop respects E.reduceMotion, E.lite, and calmMode without throwing", () => {
  function sampleMode(opts) {
    const h = createFishingHarness(opts);
    const ctx = h.makeCtx();
    h.def.enter(ctx);
    const holeShader = h.capturedShaders.find((s) => s.mat && s.mat.uniforms && "uMotion" in s.mat.uniforms);
    const fishShader = h.capturedShaders.find((s) => s.name === "fishMat.onBeforeCompile");
    const lanternGlow = ctx._world.children.find((o) => o.isSprite && o.renderOrder === 6);
    const lanternPool = ctx._world.children.find((o) => o.isMesh && o.geometry === h.geoCache["fi.lanternPool"]);
    assert.ok(lanternGlow, "lanternGlow sprite must exist");
    assert.ok(lanternPool, "lanternPool ground glow mesh must exist");
    assert.equal(lanternPool.material.map, lanternGlow.material.map, "lanternPool must reuse haloTex (0 extra textures)");

    const opacities = [];
    for (let i = 0; i < 40; i++) {
      h.E.time = i * 0.1;
      ctx._everyFns.forEach((fn) => fn(0.05, h.E.time));
      if (ctx.kid.poseHook) ctx.kid.poseHook(ctx.kid, 0.05);
      opacities.push(lanternGlow.material.opacity);
    }
    const span = Math.max(...opacities) - Math.min(...opacities);
    const out = {
      uMotion: holeShader.mat.uniforms.uMotion.value,
      uFishIri: fishShader.uniforms.uFishIri.value,
      lanternSpan: span,
      ptsCount: ctx._world.children.find((o) => o.isPoints).geometry.attributes.position.count
    };
    ctx._stop();
    h.def.exit(ctx);
    h.clearWorld(ctx);
    return out;
  }

  const normal = sampleMode({ reduceMotion: false, calmMode: false, lite: false });
  const calm = sampleMode({ reduceMotion: false, calmMode: true, lite: false });
  const reduced = sampleMode({ reduceMotion: true, calmMode: false, lite: false });
  const lite = sampleMode({ reduceMotion: false, calmMode: false, lite: true });

  assert.equal(normal.uMotion, 1);
  assert.equal(normal.uFishIri, 1);
  assert.equal(normal.ptsCount, 160);
  assert.ok(calm.uMotion < normal.uMotion, "calmMode must reduce hole water motion");
  assert.ok(calm.uFishIri < normal.uFishIri, "calmMode must soften iridescence");
  assert.ok(reduced.uMotion < calm.uMotion, "reduceMotion must further dampen hole water motion");
  assert.ok(reduced.uFishIri < calm.uFishIri, "reduceMotion must soften iridescence");
  assert.equal(reduced.lanternSpan, 0, "reduceMotion must eliminate lantern flicker");
  assert.ok(calm.lanternSpan < normal.lanternSpan, "calmMode must soften lantern flicker");
  assert.equal(lite.ptsCount, 160, "lite keeps single pooled Points buffer");
  assert.ok(lite.uFishIri < normal.uFishIri, "lite mode softens iridescence intensity");
});

test("5-play enter/exit/clearWorld cycle leaves zero leaked non-shared geometries, materials, or textures", () => {
  const h = createFishingHarness({ fishTest: { gold: true } });
  let afterFirstSharedGeo = 0;

  for (let play = 1; play <= 5; play++) {
    const ctx = h.makeCtx();
    h.def.enter(ctx);
    for (let i = 0; i < 20; i++) {
      h.E.time = i * 0.05;
      ctx._everyFns.forEach((fn) => fn(0.05, h.E.time));
      if (ctx.kid.poseHook) ctx.kid.poseHook(ctx.kid, 0.05);
    }
    ctx._stop();
    h.def.exit(ctx);

    // Transient FX should already be disposed on exit(ctx), before clearWorld()
    assert.equal(ctx._world.children.some((o) => o.isPoints), false, "pts must be removed & disposed on exit");
    assert.equal(ctx._world.children.some((o) => o.isLine), false, "line must be removed & disposed on exit");

    h.clearWorld(ctx);
    const leaks = h.liveLeaks();
    assert.equal(leaks.g.length, 0, `play ${play}: leaked geometries: ${leaks.g.length}`);
    assert.equal(leaks.m.length, 0, `play ${play}: leaked materials: ${leaks.m.length}`);
    assert.equal(leaks.t.length, 0, `play ${play}: leaked textures: ${leaks.t.length}`);

    const sharedGeoCount = Object.keys(h.geoCache).length;
    if (play === 1) afterFirstSharedGeo = sharedGeoCount;
    else assert.equal(sharedGeoCount, afterFirstSharedGeo, `play ${play}: shared geo cache must not grow across plays`);
  }
});

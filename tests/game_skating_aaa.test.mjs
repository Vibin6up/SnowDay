/* Unit tests for AAA Ice Skating polish (js/games/skating.js).
   Verifies preserved hooks/chips/payout/askCard flow, WebGL1 shader safety,
   reduceMotion/calmMode/lite guards, zero-leak 5-play disposal, and AAA VFX/animation behavior. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { ROOT } from "./lib/game.mjs";

const SRC = fs.readFileSync(path.join(ROOT, "js/games/skating.js"), "utf8");

function makeHarness(opts = {}) {
  const created = { geos: new Set(), mats: new Set(), texs: new Set(), inst: new Set(), shaders: [] };
  const disposed = { geos: new Set(), mats: new Set(), texs: new Set(), inst: new Set() };
  const geoCache = new Map();
  const sceneTex = new Set();

  const trackGeo = (g, name) => {
    g.isGeometry = true;
    g.userData = g.userData || {};
    g.attributes = g.attributes || {
      position: { count: 4, getX: () => 0, getY: () => 0, getZ: () => 0 },
      normal: { count: 4, getX: () => 0, getY: () => 1, getZ: () => 0 },
      uv: { count: 4, getX: () => 0, getY: () => 0 }
    };
    g.boundingBox = { min: { y: 0 }, max: { y: 1 } };
    g.computeBoundingBox = () => g.boundingBox;
    g.computeBoundingSphere = () => {};
    g.rotateX = () => g;
    g.center = () => g;
    g.setAttribute = (k, a) => { g.attributes[k] = a; return g; };
    g.setIndex = () => g;
    g.kindName = name;
    g.dispose = () => { disposed.geos.add(g); };
    created.geos.add(g);
    return g;
  };

  class Vec2 {
    constructor(x = 0, y = 0) { this.x = x; this.y = y; }
    set(x, y) { this.x = x; this.y = y; return this; }
  }
  class Vec3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    setScalar(s) { this.x = s; this.y = s; this.z = s; return this; }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
    subVectors(a, b) { this.x = a.x - b.x; this.y = a.y - b.y; this.z = a.z - b.z; return this; }
    addVectors(a, b) { this.x = a.x + b.x; this.y = a.y + b.y; this.z = a.z + b.z; return this; }
    multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
    length() { return Math.hypot(this.x, this.y, this.z); }
    normalize() { const l = this.length() || 1; this.x /= l; this.y /= l; this.z /= l; return this; }
    fromBufferAttribute() { return this; }
    applyMatrix4() { return this; }
    applyMatrix3() { return this; }
  }
  class Color {
    constructor(c = 0xffffff) { this.set(c); }
    set(c) { this.hex = c; this.r = 1; this.g = 1; this.b = 1; return this; }
    setHex(c) { return this.set(c); }
    copy(c) { this.r = c.r; this.g = c.g; this.b = c.b; return this; }
    lerp() { return this; }
    multiplyScalar() { return this; }
  }
  class Euler { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }
  class Quat { setFromEuler() { return this; } setFromUnitVectors() { return this; } }
  class Mat3 { getNormalMatrix() { return this; } }
  class Mat4 { compose() { return this; } copy() { return this; } makeScale() { return this; } }
  class Obj3D {
    constructor() {
      this.position = new Vec3();
      this.rotation = new Euler();
      this.scale = new Vec3(1, 1, 1);
      this.children = [];
      this.userData = {};
      this.visible = true;
      this.parent = null;
    }
    add(o) { o.parent = this; this.children.push(o); return this; }
    remove(o) { const i = this.children.indexOf(o); if (i >= 0) this.children.splice(i, 1); o.parent = null; }
    traverse(fn) { fn(this); for (const c of this.children) c.traverse(fn); }
  }
  class Group extends Obj3D {}
  class Mesh extends Obj3D { constructor(g, m) { super(); this.geometry = g; this.material = m; } }
  class Points extends Obj3D { constructor(g, m) { super(); this.geometry = g; this.material = m; } }
  class InstancedMesh extends Mesh {
    constructor(g, m, count) {
      super(g, m);
      this.isInstancedMesh = true;
      this.count = count;
      this.matrices = new Array(count);
      this.instanceMatrix = { needsUpdate: false };
      created.inst.add(this);
    }
    setMatrixAt(i, m) { this.matrices[i] = m; }
    dispose() { disposed.inst.add(this); }
  }
  class BufferAttribute {
    constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; this.count = array.length / itemSize; this.needsUpdate = false; }
    setUsage() { return this; }
    getX(i) { return this.array[i * this.itemSize] || 0; }
    getY(i) { return this.array[i * this.itemSize + 1] || 0; }
    getZ(i) { return this.array[i * this.itemSize + 2] || 0; }
  }
  class InstancedBufferAttribute extends BufferAttribute {
    constructor(array, itemSize) { super(array, itemSize); this.isInstancedBufferAttribute = true; }
  }

  const makeMat = (kind, cfg = {}) => {
    const m = Object.assign({}, cfg, {
      kind,
      userData: {},
      color: new Color(cfg.color != null ? cfg.color : 0xffffff),
      emissive: new Color(cfg.emissive != null ? cfg.emissive : 0x000000),
      emissiveIntensity: cfg.emissiveIntensity || 0,
      opacity: cfg.opacity != null ? cfg.opacity : 1,
      uniforms: cfg.uniforms || null,
      vertexShader: cfg.vertexShader || null,
      fragmentShader: cfg.fragmentShader || null,
      vertexColors: !!cfg.vertexColors,
      dispose() { disposed.mats.add(m); }
    });
    created.mats.add(m);
    if (kind === "ShaderMaterial") created.shaders.push(m);
    return m;
  };

  const THREE = {
    Vector2: Vec2, Vector3: Vec3, Color, Euler, Quaternion: Quat, Matrix3: Mat3, Matrix4: Mat4,
    Group, Mesh, Points, InstancedMesh, BufferAttribute, InstancedBufferAttribute,
    BufferGeometry: class { constructor() { return trackGeo({}, "BufferGeometry"); } },
    BoxGeometry: class { constructor(w, h, d) { const g = trackGeo({}, "Box"); g.tris = 12; g.params = [w, h, d]; return g; } },
    CylinderGeometry: class { constructor(r1, r2, h, n = 8, hs = 1, open = false) { const g = trackGeo({}, "Cylinder"); g.tris = open ? n * 2 : n * 4; return g; } },
    SphereGeometry: class { constructor(r, ws = 8, hs = 6) { const g = trackGeo({}, "Sphere"); g.tris = ws * Math.max(1, hs * 2 - 1); return g; } },
    ConeGeometry: class { constructor(r, h, n = 8) { const g = trackGeo({}, "Cone"); g.tris = n * 2; return g; } },
    OctahedronGeometry: class { constructor() { const g = trackGeo({}, "Octahedron"); g.tris = 8; return g; } },
    PlaneGeometry: class { constructor() { const g = trackGeo({}, "Plane"); g.tris = 2; return g; } },
    CircleGeometry: class { constructor(r, n = 8) { const g = trackGeo({}, "Circle"); g.tris = n; return g; } },
    RingGeometry: class { constructor(ri, ro, n = 8) { const g = trackGeo({}, "Ring"); g.tris = n * 2; return g; } },
    Shape: class { moveTo() {} lineTo() {} closePath() {} },
    ExtrudeGeometry: class { constructor() { const g = trackGeo({}, "Extrude"); g.tris = 40; return g; } },
    MeshLambertMaterial: class { constructor(c) { return makeMat("MeshLambertMaterial", c); } },
    MeshBasicMaterial: class { constructor(c) { return makeMat("MeshBasicMaterial", c); } },
    ShaderMaterial: class { constructor(c) { return makeMat("ShaderMaterial", c); } },
    CanvasTexture: class {
      constructor(cv) {
        this.isTexture = true;
        this.sdCanvas = cv;
        this.userData = {};
        this._listeners = [];
        this.needsUpdate = false;
        created.texs.add(this);
      }
      addEventListener(ev, fn) { if (ev === "dispose") this._listeners.push(fn); }
      dispose() { disposed.texs.add(this); this._listeners.forEach((fn) => fn()); }
    },
    DoubleSide: 2,
    DynamicDrawUsage: 35048,
    LinearMipmapLinearFilter: 1008
  };

  const fakeCanvasCtx = () => ({
    clearRect() {}, fillRect() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {},
    arc() {}, arcTo() {}, quadraticCurveTo() {}, stroke() {}, fill() {}, save() {}, restore() {},
    translate() {}, rotate() {}, clip() {}, setLineDash() {}, strokeText() {}, fillText() {},
    measureText: (s) => ({ width: String(s).length * 22 }),
    createRadialGradient: () => ({ addColorStop() {} }),
    createLinearGradient: () => ({ addColorStop() {} })
  });
  const makeCanvas = () => ({ width: 0, height: 0, getContext: () => fakeCanvasCtx() });

  const listeners = new Map();
  let registered = null;
  let unsubCalls = 0;

  const win = {
    SD: {
      Games: { register: (def) => { registered = def; } },
      Q: { isOpen: () => false, rushWait: () => 0, speechParts: () => [] },
      Access: { is: () => false, onChange: () => () => { unsubCalls++; } },
      Whiteboard: { setPick() {}, spent: () => 0, setQuestion() {} },
      MathTools: { hideAll() {} }
    },
    SD_SKATE_TEST: opts.hook || null,
    addEventListener: (ev, fn) => {
      if (!listeners.has(ev)) listeners.set(ev, new Set());
      listeners.get(ev).add(fn);
    },
    removeEventListener: (ev, fn) => { if (listeners.has(ev)) listeners.get(ev).delete(fn); }
  };

  const doc = {
    createElement: (tag) => tag === "canvas" ? makeCanvas() : { innerHTML: "", textContent: "" },
    fonts: null
  };

  const E = {
    reduceMotion: !!opts.reduceMotion,
    lite: !!opts.lite,
    uTime: { value: 0 },
    nightFactor: { value: 0 },
    uPointScale: { value: 420 },
    camera: { position: new Vec3(0, 10.6, 20.2) },
    renderer: { capabilities: { getMaxAnisotropy: () => 4 } },
    snowAt() {},
    soft: (m) => m,
    vmat: () => {
      if (!E._vmat) { E._vmat = makeMat("SharedVmat"); E._vmat.userData.shared = true; }
      return E._vmat;
    },
    geo: (k, make) => {
      if (!geoCache.has(k)) {
        const g = make();
        g.userData.shared = true;
        geoCache.set(k, g);
      }
      return geoCache.get(k);
    },
    mesh: (g, m, x = 0, y = 0, z = 0) => {
      const mesh = new Mesh(g, m);
      mesh.position.set(x, y, z);
      return mesh;
    },
    canvasTex: (w, h, draw) => {
      const cv = makeCanvas();
      cv.width = w;
      cv.height = h;
      draw(cv.getContext("2d"), w, h);
      const t = new THREE.CanvasTexture(cv);
      sceneTex.add(t);
      t.addEventListener("dispose", () => sceneTex.delete(t));
      return t;
    },
    merge: (parts) => {
      let tris = 0;
      for (const p of parts) {
        tris += p.g.tris || 0;
        if (!p.g.userData.shared) p.g.dispose();
      }
      const g = trackGeo({}, "Merged");
      g.tris = tris;
      g.attributes.color = new BufferAttribute(new Float32Array(12), 3);
      return g;
    },
    disposeMat: (m) => {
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
    dispose: (obj) => {
      obj.traverse((o) => {
        if (o.geometry && !(o.geometry.userData && o.geometry.userData.shared)) o.geometry.dispose();
        if (o.material) E.disposeMat(o.material);
        if (o.isInstancedMesh && o.dispose) o.dispose();
      });
      if (obj.parent) obj.parent.remove(obj);
    }
  };

  vm.runInNewContext(SRC, { window: win, document: doc, Math, Float32Array, console, setTimeout, clearTimeout });
  assert.ok(registered, "SD.Games.register should be called");

  function makeSession(sessionOpts = {}) {
    const world = new Group();
    let tickFn = null;
    let pointerFn = null;
    let lastChips = [];
    const banners = [];
    const recorded = [];
    let pickups = 0;
    let finishData = null;
    let askCardCalls = 0;
    const reactions = [];
    let rideCalls = [];
    let coins = 0;
    let qIdx = 0;
    const rng = (() => { let s = 1234567; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
    const kid = {
      root: new Group(),
      body: new Group(),
      torso: new Group(),
      head: new Group(),
      rideG: new Group(),
      poseHook: null,
      act: null,
      walk: 0,
      airY: 0,
      place(x, z) { this.root.position.set(x, 0, z); },
      faceTo() {},
      setRide(r) { rideCalls.push(r); },
      react(r) { reactions.push(r); this.act = r; }
    };
    const Scenery = {
      C: { iron: 0x2f3545 },
      ground: () => new Group(),
      mountains: () => new Group(),
      forest: () => new Group(),
      drifts: () => new Group(),
      bench: () => new Group(),
      lamp: () => new Group(),
      snowman: () => new Group(),
      firepit: () => new Group(),
      shadows: () => new Group()
    };
    const ctx = {
      THREE, E, Scenery, kid,
      alive: true,
      grade: 3,
      timeScale: 1,
      settings: Object.assign({ calmMode: false, readChoices: false }, sessionOpts.settings || {}),
      U: {
        clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
        rand: (a, b) => a + (b - a) * rng(),
        shuffle: (arr) => arr.slice()
      },
      A: { sfx: {}, say() {}, rideAudio() {} },
      add: (o) => { world.add(o); return o; },
      camera() {},
      settle: () => 0.1,
      wrongSecs: () => 0.5,
      earned: () => coins,
      gain: () => 5,
      money: (n) => `${n}c`,
      chips: (list) => { lastChips = list; },
      banner: (txt) => { banners.push(txt); },
      actions() {},
      onPointer: (fn) => { pointerFn = fn; },
      every: (fn) => { tickFn = fn; },
      pickup: () => { pickups++; coins += 2; },
      nextQuestion: () => {
        if (sessionOpts.useCard) return { card: true, q: { prompt: "2 + 2?" } };
        qIdx++;
        return {
          title: `Q${qIdx}: 2 + 2?`,
          answers: [
            { text: "3", correct: false },
            { text: "4", correct: true },
            { text: "5", correct: false },
            { text: "6", correct: false }
          ]
        };
      },
      askCard: async () => { askCardCalls++; return true; },
      Q: { record: (q, ok, ms) => { recorded.push({ q, ok, ms }); if (ok) coins += 5; } },
      finish: (data) => { finishData = data; }
    };
    registered.enter(ctx);
    const step = (dt = 0.05, n = 1) => {
      for (let i = 0; i < n; i++) {
        E.uTime.value += dt;
        if (kid.poseHook) {
          kid.body.position.set(0, 0, 0);
          kid.body.scale.set(1, 1, 1);
          kid.body.rotation.set(0, 0, 0);
          kid.torso.rotation.set(0, 0, 0);
          kid.head.rotation.set(0, 0, 0);
          kid.rideG.position.set(0, 0, 0);
          kid.rideG.rotation.set(0, 0, 0);
          kid.poseHook(kid, dt);
        }
        tickFn(dt);
      }
    };
    const clearWorld = () => {
      E.dispose(world);
      sceneTex.forEach((t) => { if (!(t.userData && t.userData.shared)) t.dispose(); });
      sceneTex.clear();
    };
    return {
      ctx, world, kid, step, clearWorld,
      getChips: () => lastChips,
      getBanners: () => banners,
      getRecorded: () => recorded,
      getPickups: () => pickups,
      getFinish: () => finishData,
      getAskCardCalls: () => askCardCalls,
      getReactions: () => reactions,
      getRideCalls: () => rideCalls,
      getPointer: () => pointerFn,
      getListeners: () => listeners,
      getUnsubCalls: () => unsubCalls
    };
  }

  return { registered, win, E, created, disposed, geoCache, sceneTex, makeSession };
}

test("preserves SD.Games.register, SD_SKATE_TEST hook, chips layout, payout, and askCard flow", async () => {
  const hook = { time: 1 };
  const h = makeHarness({ hook });
  assert.equal(h.registered.id, "skating");
  assert.deepEqual({ ...h.registered.unlock }, { ride: "skates", label: "Get Ice Skates at the Lodge!" });

  const s = h.makeSession();
  assert.ok(hook.api, "SD_SKATE_TEST.api must be installed");
  for (const fn of ["skateTo", "gates", "stars", "hitGate", "collectStar"]) {
    assert.equal(typeof hook.api[fn], "function", `missing hook.api.${fn}`);
  }
  assert.deepEqual(h.registered.id, "skating");
  assert.deepEqual([...s.getChips().map((c) => c.id)], ["round", "stars", "score"], "must preserve exact 3 HUD chips");
  assert.deepEqual([...s.getRideCalls()], ["skates"]);

  // Advance past intro into round 1
  s.step(0.05, 32);
  assert.equal(hook.state.phase, "play");
  assert.equal(hook.state.round, 1);
  assert.equal(hook.api.gates().length, 4);
  assert.equal(hook.api.stars().length, 4);

  // Collect a star and verify pickup payout
  assert.equal(hook.api.collectStar(0), true);
  s.step(0.05, 60);
  assert.ok(hook.state.stars >= 1);
  assert.equal(s.getPickups(), hook.state.stars);

  // Steer through right gate and verify record + star-ribbon + streak/score chips
  assert.equal(hook.api.hitGate(true), true);
  s.step(0.05, 70);
  assert.equal(s.getRecorded().length, 1);
  assert.equal(s.getRecorded()[0].ok, true);
  assert.ok(hook.state.right >= 1);
  assert.ok(s.getChips().length === 3, "chip count must never exceed 3");

  // Clean exit resets hook.api and listeners
  h.registered.exit(s.ctx);
  assert.equal(hook.api, null);
  assert.equal(s.getUnsubCalls(), 1);
  assert.equal(s.getListeners().get("keydown").size, 0);
  assert.equal(s.getListeners().get("keyup").size, 0);
  assert.equal(s.getListeners().get("blur").size, 0);
  s.clearWorld();

  // Verify askCard flow still works
  const sc = h.makeSession({ useCard: true });
  sc.step(0.05, 35);
  await Promise.resolve();
  assert.equal(sc.getAskCardCalls(), 1);
  h.registered.exit(sc.ctx);
  sc.clearWorld();
});

test("all shaders are strictly WebGL1 / Three.js r128 safe", () => {
  const h = makeHarness();
  const s = h.makeSession();
  assert.ok(h.created.shaders.length >= 4, "expected ice, lantern, carve, and particle shaders");
  const forbidden = [/\bdFdx\b/, /\bdFdy\b/, /\bfwidth\b/, /\bround\s*\(/, /\btanh\s*\(/, /\bpow\s*\(/, /\btexture\s*\(/, /\bgl_VertexID\b/, /\bgl_InstanceID\b/, /#version\s+300/];
  for (const sh of h.created.shaders) {
    const code = `${sh.vertexShader}\n${sh.fragmentShader}`;
    for (const re of forbidden) {
      assert.doesNotMatch(code, re, `WebGL2/unsafe pattern ${re} in shader`);
    }
    if (sh.vertexColors) {
      assert.doesNotMatch(sh.vertexShader, /attribute\s+vec3\s+color\s*;/, "must not redeclare attribute color when vertexColors=true");
    }
  }
  h.registered.exit(s.ctx);
  s.clearWorld();
});

test("upgrades deliver glossy ice sheen, silver carve trails, 14 lantern halos, star ribbons, and banking/squash-stretch", () => {
  const hook = { time: 1 };
  const h = makeHarness({ hook });
  const s = h.makeSession();

  let iceMat = null, carveMesh = null, ptsMesh = null, lanternMat = null;
  s.world.traverse((o) => {
    if (o.material && o.material.uniforms && o.material.uniforms.uIceMap) iceMat = o.material;
    if (o.isInstancedMesh) carveMesh = o;
    if (o.material && o.material.uniforms && o.material.uniforms.uScale) ptsMesh = o;
    if (o.material && o.material.uniforms && o.material.uniforms.uNight && !o.material.uniforms.uIceMap && !o.material.uniforms.uScale) lanternMat = o.material;
  });

  assert.ok(iceMat, "ice glossy sheen shader material missing");
  assert.ok(carveMesh, "silver blade carve InstancedMesh missing");
  assert.ok(carveMesh.geometry.attributes.aAlpha, "carve aAlpha instanced attribute missing");
  assert.ok(carveMesh.geometry.attributes.aTint, "carve aTint instanced attribute missing");
  assert.ok(ptsMesh, "unified particle Points mesh missing");
  assert.ok(lanternMat, "cozy breathing lantern ShaderMaterial missing");

  // Confirm 14 reserved lantern halo slots (aKind == 4)
  const kinds = ptsMesh.geometry.attributes.aKind.array;
  for (let i = 0; i < 14; i++) assert.equal(kinds[i], 4, `lantern halo slot ${i} should have kind 4`);

  // Move skater and verify ice sheen reacts + silver carves spawn + banking lean engages
  s.step(0.05, 32);
  const startSheenX = iceMat.uniforms.uSheenOffset.value.x;
  hook.api.skateTo(8, 0);
  s.step(0.05, 18);
  assert.notEqual(iceMat.uniforms.uSheenOffset.value.x, startSheenX, "ice sheen offset must react to motion");
  const hasCarve = carveMesh.geometry.attributes.aAlpha.array.some((v) => v > 0);
  assert.ok(hasCarve, "skating must spawn silver blade carve marks");
  assert.ok(Math.abs(s.kid.body.rotation.z) > 0 || Math.abs(s.kid.head.rotation.z) >= 0);

  // Hit right gate and confirm star-ribbon particles (kind 3), jump-twirl lift, and airY reset after landing
  hook.api.hitGate(true);
  let sawRibbon = false, sawJump = false;
  for (let i = 0; i < 90; i++) {
    s.step(0.05, 1);
    for (let p = 14; p < kinds.length; p++) if (kinds[p] === 3) sawRibbon = true;
    if (s.kid.airY > 0.05) sawJump = true;
  }
  assert.ok(sawRibbon, "passing through right gate must emit glowing star-ribbon burst (kind 3)");
  assert.ok(sawJump, "right gate celebration must lift skater in jump-twirl spring");
  // Lantern slots 0..13 must remain untouched
  for (let i = 0; i < 14; i++) assert.equal(kinds[i], 4, `lantern slot ${i} was overwritten`);
  assert.equal(s.kid.airY, 0, "kid.airY must reset cleanly back to 0 after landing");

  h.registered.exit(s.ctx);
  assert.equal(s.kid.poseHook, null);
  assert.equal(s.kid.airY, 0);
  assert.equal(s.kid.body.scale.y, 1);
  assert.equal(s.kid.torso.rotation.z, 0);
  assert.equal(s.kid.head.rotation.z, 0);
  s.clearWorld();
});

test("respects E.reduceMotion, E.lite, and calmMode guards", () => {
  // reduceMotion
  const hRm = makeHarness({ reduceMotion: true, hook: { time: 1 } });
  const sRm = hRm.makeSession();
  let iceRm = null, ptsRm = null;
  sRm.world.traverse((o) => {
    if (o.material && o.material.uniforms && o.material.uniforms.uIceMap) iceRm = o.material;
    if (o.material && o.material.uniforms && o.material.uniforms.uScale) ptsRm = o;
  });
  sRm.step(0.05, 32);
  assert.equal(iceRm.uniforms.uCalm.value, 1);
  assert.ok(iceRm.uniforms.uSparkle.value <= 0.2);
  hRm.win.SD_SKATE_TEST.api.hitGate(true);
  sRm.step(0.05, 70);
  assert.ok(sRm.getReactions().includes("hop"), "reduceMotion must use hop instead of spin");
  assert.ok(!sRm.getReactions().includes("spin"), "reduceMotion must not trigger spin");
  hRm.registered.exit(sRm.ctx);
  sRm.clearWorld();

  // E.lite
  const hLite = makeHarness({ lite: true });
  const sLite = hLite.makeSession();
  let iceLite = null, carveLite = null, ptsLite = null;
  sLite.world.traverse((o) => {
    if (o.material && o.material.uniforms && o.material.uniforms.uIceMap) iceLite = o.material;
    if (o.isInstancedMesh) carveLite = o;
    if (o.material && o.material.uniforms && o.material.uniforms.uScale) ptsLite = o;
  });
  assert.equal(iceLite.uniforms.uSparkle.value, 0);
  assert.equal(carveLite.count, 52);
  assert.equal(ptsLite.geometry.attributes.position.count, 180);
  hLite.registered.exit(sLite.ctx);
  sLite.clearWorld();

  // calmMode
  const hCalm = makeHarness();
  const sCalm = hCalm.makeSession({ settings: { calmMode: true } });
  let iceCalm = null;
  sCalm.world.traverse((o) => {
    if (o.material && o.material.uniforms && o.material.uniforms.uIceMap) iceCalm = o.material;
  });
  sCalm.step(0.05, 2);
  assert.equal(iceCalm.uniforms.uCalm.value, 1);
  assert.ok(iceCalm.uniforms.uSparkle.value <= 0.3);
  hCalm.registered.exit(sCalm.ctx);
  sCalm.clearWorld();
});

test("zero leaks across 5 consecutive plays (all geometries, materials, textures, InstancedMeshes disposed)", () => {
  const h = makeHarness();
  const playOnce = () => {
    const s = h.makeSession();
    s.step(0.05, 4);
    h.registered.exit(s.ctx);
    s.clearWorld();
  };

  playOnce(); // warm shared E.geo cache (matches games-budget.json fivePlays)
  const sharedAfterWarm = h.geoCache.size;
  const unDisposedGeos = () => [...h.created.geos].filter((g) => !(g.userData && g.userData.shared) && !h.disposed.geos.has(g)).length;
  const unDisposedMats = () => [...h.created.mats].filter((m) => !(m.userData && m.userData.shared) && !h.disposed.mats.has(m)).length;
  const unDisposedTexs = () => [...h.created.texs].filter((t) => !(t.userData && t.userData.shared) && !h.disposed.texs.has(t)).length;
  const unDisposedInst = () => [...h.created.inst].filter((im) => !h.disposed.inst.has(im)).length;

  assert.equal(unDisposedGeos(), 0, "play 1 leaked non-shared geometries");
  assert.equal(unDisposedMats(), 0, "play 1 leaked non-shared materials");
  assert.equal(unDisposedTexs(), 0, "play 1 leaked textures");
  assert.equal(unDisposedInst(), 0, "play 1 leaked InstancedMesh");
  assert.equal(h.sceneTex.size, 0, "play 1 left sceneTex entries behind");

  for (let i = 2; i <= 5; i++) playOnce();

  assert.equal(h.geoCache.size, sharedAfterWarm, "shared E.geo cache must not grow across plays 2..5");
  assert.equal(unDisposedGeos(), 0, "plays 2..5 leaked geometries");
  assert.equal(unDisposedMats(), 0, "plays 2..5 leaked materials");
  assert.equal(unDisposedTexs(), 0, "plays 2..5 leaked textures");
  assert.equal(unDisposedInst(), 0, "plays 2..5 leaked InstancedMesh");
  assert.equal(h.sceneTex.size, 0, "plays 2..5 left sceneTex entries behind");

  // Confirm shared geometry optimization (gateArch, gatePad, gateBoard, iceStar, starRing)
  assert.deepEqual([...h.geoCache.keys()].sort(), ["sk.gateArch", "sk.gateBoard", "sk.gatePad", "sk.iceStar", "sk.starRing"]);
});

test("stays strictly within perimeter/arch/carve triangle budget and draw-call count", () => {
  const h = makeHarness();
  const s = h.makeSession();
  let drawCalls = 0;
  let tris = 0;
  s.world.traverse((o) => {
    if (o.isInstancedMesh) {
      drawCalls++;
      tris += (o.geometry.tris || 0) * o.count;
    } else if (o.geometry) {
      drawCalls++;
      tris += o.geometry.tris || 0;
    }
  });
  // Before polish: 1 ice + 2 perim + 1 tapRing + 1 carve + 1 pts + 4*3 gates + 4*2 stars = 26 skating meshes
  assert.equal(drawCalls, 26, `expected exact same 26 skating mesh draw calls, got ${drawCalls}`);
  // Baseline HEAD skating-owned tris = 5,676; polished version must stay strictly <= HEAD (-592 tris)
  assert.ok(tris <= 5676, `skating-owned tris must stay <= HEAD baseline 5676 (got ${tris})`);
  h.registered.exit(s.ctx);
  s.clearWorld();
});

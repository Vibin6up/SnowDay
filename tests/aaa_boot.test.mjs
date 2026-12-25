import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = path.resolve(import.meta.dirname, "..");

const AAA_MODULES = [
  "feel.js",
  "soundscape.js",
  "vfx_winter.js",
  "game_juice.js",
  "pet_life.js",
  "town_life.js",
  "closet_stage.js",
  "postcard.js",
  "celebrate.js",
  "snow_physics.js",
  "weather_director.js",
  "a11y_director.js",
  "perf_governor.js",
  "lodge_cozy.js",
  "emote_wheel.js",
  "quest_journal.js",
  "camera_rig.js",
  "visual_cues.js"
];

const EXPECTED_KEYS = [
  "Feel",
  "Soundscape",
  "WinterVFX",
  "Juice",
  "PetLife",
  "TownLife",
  "ClosetStage",
  "Postcard",
  "Celebrate",
  "SnowPhysics",
  "WeatherDirector",
  "A11yDirector",
  "PerfGov",
  "LodgeCozy",
  "EmoteWheel",
  "QuestJournal",
  "CameraRig",
  "VisualCues",
  "AAA"
];

function makeFakeAudioParam(initVal = 0) {
  return {
    value: initVal,
    setValueAtTime(v) { this.value = v; },
    linearRampToValueAtTime(v) { this.value = v; },
    exponentialRampToValueAtTime(v) { this.value = v; },
    setTargetAtTime(v) { this.value = v; },
    cancelScheduledValues() {}
  };
}

function makeFakeAudioCtx() {
  const nodes = [];
  const makeNode = (extra = {}) => {
    const n = {
      connected: [],
      connect(dst) { this.connected.push(dst); return dst; },
      disconnect() { this.connected.length = 0; },
      ...extra
    };
    nodes.push(n);
    return n;
  };
  return {
    currentTime: 0,
    sampleRate: 44100,
    state: "running",
    destination: { isDestination: true },
    nodes,
    createGain: () => makeNode({ gain: makeFakeAudioParam(1) }),
    createBiquadFilter: () => makeNode({ type: "lowpass", frequency: makeFakeAudioParam(1000), Q: makeFakeAudioParam(1) }),
    createOscillator: () => makeNode({ type: "sine", frequency: makeFakeAudioParam(440), start() {}, stop() {} }),
    createBufferSource: () => makeNode({ buffer: null, loop: false, playbackRate: makeFakeAudioParam(1), start() {}, stop() {} }),
    createStereoPanner: () => makeNode({ pan: makeFakeAudioParam(0) }),
    createBuffer: (ch, len) => ({
      numberOfChannels: ch,
      length: len,
      getChannelData: () => new Float32Array(len)
    })
  };
}

function makeFakeThree() {
  class Group {
    constructor() { this.children = []; this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }; this.rotation = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }; this.scale = { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; }, setScalar(s) { this.x = this.y = this.z = s; } }; this.visible = true; this.parent = null; }
    add(o) { if (o) { o.parent = this; this.children.push(o); } return this; }
    remove(o) { const i = this.children.indexOf(o); if (i >= 0) { this.children.splice(i, 1); o.parent = null; } }
  }
  class Color {
    constructor(v = 0xffffff) { this.r = 1; this.g = 1; this.b = 1; this.set(v); }
    set(v) { if (typeof v === "number") { this.r = ((v >> 16) & 255) / 255; this.g = ((v >> 8) & 255) / 255; this.b = (v & 255) / 255; } return this; }
    setHex(v) { return this.set(v); }
    copy(c) { this.r = c.r; this.g = c.g; this.b = c.b; return this; }
    clone() { const c = new Color(); return c.copy(this); }
    multiplyScalar(s) { this.r *= s; this.g *= s; this.b *= s; return this; }
    lerp(c, t) { this.r += (c.r - this.r) * t; this.g += (c.g - this.g) * t; this.b += (c.b - this.b) * t; return this; }
  }
  class Matrix4 {
    constructor() { this.elements = new Float32Array(16); this.identity(); }
    identity() { const e = this.elements; e.fill(0); e[0] = e[5] = e[10] = e[15] = 1; return this; }
    compose() { return this; }
    makeTranslation(x, y, z) { this.identity(); this.elements[12] = x; this.elements[13] = y; this.elements[14] = z; return this; }
    makeScale(x, y, z) { this.identity(); this.elements[0] = x; this.elements[5] = y; this.elements[10] = z; return this; }
    makeRotationY() { return this.identity(); }
    multiply() { return this; }
    copy(m) { this.elements.set(m.elements); return this; }
  }
  class BufferAttribute {
    constructor(arr, itemSize) { this.array = arr; this.itemSize = itemSize; this.count = arr.length / itemSize; this.needsUpdate = false; }
  }
  class BufferGeometry {
    constructor() { this.attributes = {}; this.index = null; this.disposed = false; }
    setAttribute(name, attr) { this.attributes[name] = attr; return this; }
    getAttribute(name) { return this.attributes[name]; }
    setIndex(idx) { this.index = idx; return this; }
    computeVertexNormals() {}
    computeBoundingSphere() {}
    translate() { return this; }
    rotateX() { return this; }
    rotateY() { return this; }
    rotateZ() { return this; }
    scale() { return this; }
    toNonIndexed() { return new BufferGeometry(); }
    clone() { return new BufferGeometry(); }
    dispose() { this.disposed = true; }
  }
  class InstancedBufferAttribute extends BufferAttribute {}
  class Material { constructor(opts = {}) { Object.assign(this, opts); this.disposed = false; } dispose() { this.disposed = true; } }
  class Mesh extends Group { constructor(geo, mat) { super(); this.geometry = geo; this.material = mat; this.frustumCulled = true; this.renderOrder = 0; } }
  class InstancedMesh extends Mesh {
    constructor(geo, mat, count) {
      super(geo, mat);
      this.count = count;
      this.instanceMatrix = { array: new Float32Array(count * 16), needsUpdate: false };
      this.instanceColor = { array: new Float32Array(count * 3), needsUpdate: false };
    }
    setMatrixAt(i, m) { if (m && m.elements) this.instanceMatrix.array.set(m.elements, i * 16); }
    setColorAt(i, c) { if (c) { const o = i * 3; this.instanceColor.array[o] = c.r; this.instanceColor.array[o + 1] = c.g; this.instanceColor.array[o + 2] = c.b; } }
  }
  return {
    Group,
    Scene: Group,
    Color,
    Matrix4,
    Vector3: class { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; } },
    Quaternion: class { constructor() { this.x = 0; this.y = 0; this.z = 0; this.w = 1; } setFromEuler() { return this; } },
    Euler: class { constructor() { this.x = 0; this.y = 0; this.z = 0; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } },
    BufferAttribute,
    InstancedBufferAttribute,
    BufferGeometry,
    PlaneGeometry: BufferGeometry,
    BoxGeometry: BufferGeometry,
    SphereGeometry: BufferGeometry,
    CylinderGeometry: BufferGeometry,
    ConeGeometry: BufferGeometry,
    ShaderMaterial: Material,
    MeshBasicMaterial: Material,
    MeshStandardMaterial: Material,
    MeshLambertMaterial: Material,
    Mesh,
    InstancedMesh,
    AdditiveBlending: 2,
    NormalBlending: 1,
    DoubleSide: 2,
    FrontSide: 0,
    DynamicDrawUsage: 35048
  };
}

function makeSandbox() {
  const windowObj = {
    SD: {},
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    addEventListener() {},
    removeEventListener() {},
    THREE: makeFakeThree()
  };
  windowObj.window = windowObj;
  windowObj.globalThis = windowObj;
  windowObj.setTimeout = setTimeout;
  windowObj.clearTimeout = clearTimeout;
  windowObj.setInterval = () => 1;
  windowObj.clearInterval = () => {};
  windowObj.performance = { now: () => 100 };
  windowObj.console = console;
  const ctx = vm.createContext(windowObj);
  return { ctx, windowObj, SD: windowObj.SD };
}

test("all 18 AAA modules + aaa_boot.js load cleanly on window.SD with zero collisions and zero global leaks", () => {
  const { ctx, windowObj, SD } = makeSandbox();
  const baseGlobals = new Set(Object.getOwnPropertyNames(windowObj));

  for (const file of AAA_MODULES) {
    const code = fs.readFileSync(path.join(ROOT, "js/core", file), "utf8");
    const before = new Set(Object.keys(SD));
    vm.runInContext(code, ctx, { filename: `js/core/${file}` });
    const added = Object.keys(SD).filter((k) => !before.has(k));
    assert.equal(added.length, 1, `${file} must add exactly 1 key on SD (got: ${added.join(",")})`);
  }

  const bootCode = fs.readFileSync(path.join(ROOT, "js/core/aaa_boot.js"), "utf8");
  vm.runInContext(bootCode, ctx, { filename: "js/core/aaa_boot.js" });

  for (const key of EXPECTED_KEYS) {
    assert.ok(SD[key] && typeof SD[key] === "object", `SD.${key} must exist`);
  }

  const leaked = Object.getOwnPropertyNames(windowObj).filter((k) => !baseGlobals.has(k));
  assert.deepEqual(leaked, [], `unexpected globals leaked: ${leaked.join(", ")}`);
  SD.AAA.dispose();
});

test("aaa_boot.js no-ops gracefully when all optional modules are absent", () => {
  const { ctx, SD } = makeSandbox();
  const bootCode = fs.readFileSync(path.join(ROOT, "js/core/aaa_boot.js"), "utf8");
  vm.runInContext(bootCode, ctx, { filename: "js/core/aaa_boot.js" });

  assert.equal(SD.AAA.isInitialized(), true);
  assert.equal(SD.AAA.syncAudio(), false);
  assert.equal(SD.AAA.lodgeEnter({ add() {}, remove() {} }), null);
  assert.equal(SD.AAA.mountWorld({ add() {}, remove() {} }), false);
  assert.equal(SD.AAA.celebrate({ title: "Hi" }), false);
  assert.equal(SD.AAA.journalEvent({}, "ev"), null);
  assert.equal(SD.AAA.visualCue("tap"), "");
  assert.equal(SD.AAA.announce("Hello"), false);
  assert.doesNotThrow(() => SD.AAA.tick(0.016, 1));
  assert.doesNotThrow(() => SD.AAA.disposeWorld());
  assert.doesNotThrow(() => SD.AAA.dispose());
});

test("runtime SD.Access sensoryCalm flip propagates live to CameraRig, WinterVFX, Juice, Soundscape, and other modules", () => {
  const { ctx, windowObj, SD } = makeSandbox();
  let sensoryCalm = false;
  const updaters = [];

  SD.Access = { is: (flag) => flag === "sensoryCalm" && sensoryCalm };
  SD.save = { settings: { calmMode: false, quietStart: false, timeOfDay: "cycle", musicVolume: 0.3, sfxVolume: 0.9 } };
  SD.E = {
    reduceMotion: false,
    lite: false,
    quality: "high",
    paused: false,
    nightFactor: { value: 0.9 },
    onUpdate: (fn) => { updaters.push(fn); return fn; },
    offUpdate: (fn) => { const i = updaters.indexOf(fn); if (i >= 0) updaters.splice(i, 1); }
  };
  const audioCtx = makeFakeAudioCtx();
  const ambIn = audioCtx.createGain();
  const sfxOut = audioCtx.createGain();
  SD.A = {
    on: true,
    ctx: audioCtx,
    out: sfxOut,
    ambIn,
    live: () => true,
    isSpeaking: () => false,
    musicVolume: () => 0.3,
    sfxVolume: () => 0.9,
    quiet: () => false
  };

  for (const file of AAA_MODULES) {
    const code = fs.readFileSync(path.join(ROOT, "js/core", file), "utf8");
    vm.runInContext(code, ctx, { filename: `js/core/${file}` });
  }
  vm.runInContext(fs.readFileSync(path.join(ROOT, "js/core/aaa_boot.js"), "utf8"), ctx, { filename: "js/core/aaa_boot.js" });

  // Register live instances & mount world & init audio.
  const scene = new windowObj.THREE.Scene();
  const rig = SD.CameraRig.create({ preset: "town" });
  const pet = SD.PetLife.create({ species: "fox" });
  SD.AAA.registerRig(rig);
  SD.AAA.registerPet(pet);
  assert.equal(SD.AAA.mountWorld(scene, { THREE: windowObj.THREE, mood: "aurora" }), true);
  assert.equal(SD.AAA.syncAudio(), true);
  assert.equal(SD.Soundscape.isInitialized(), true);

  // Baseline: sensoryCalm OFF.
  assert.equal(SD.AAA.getFlags().calm, false);
  assert.equal(SD.Soundscape.isCalm(), false);
  assert.equal(SD.Juice.isSuppressed(), false);
  assert.equal(SD.TownLife.stats().calm, false);
  assert.equal(SD.WeatherDirector.isCalm(), false);
  assert.equal(SD.Celebrate.getState().calm, false);
  assert.equal(SD.VisualCues.isCalm(), false);
  assert.equal(SD.WinterVFX.burstStars(0, 1, 0, 4) > 0, true);

  // Flip sensoryCalm ON at runtime (no re-init).
  sensoryCalm = true;
  SD.AAA.tick(0.016, 1.0);

  assert.equal(SD.AAA.getFlags().calm, true);
  assert.equal(SD.Soundscape.isCalm(), true);
  assert.equal(SD.Juice.isSuppressed(), true);
  assert.equal(SD.TownLife.stats().calm, true);
  assert.equal(SD.WeatherDirector.isCalm(), true);
  assert.equal(SD.Celebrate.getState().calm, true);
  assert.equal(SD.VisualCues.isCalm(), true);
  assert.equal(SD.WinterVFX.burstStars(0, 1, 0, 4), 0, "WinterVFX must suppress burstStars under runtime sensoryCalm");
  if (typeof rig.isCalm === "function") {
    assert.equal(rig.isCalm(), true, "CameraRig must receive live setCalm(true)");
  }

  // Verify Soundscape routed ambBus through SD.A.ambIn (master/compressor/limiter).
  const ambBusConnectedToMaster = audioCtx.nodes.some((n) => n.connected && n.connected.includes(ambIn));
  assert.equal(ambBusConnectedToMaster, true, "Soundscape ambBus must connect to SD.A.ambIn");

  // E.lite forces low VFX tier.
  SD.E.lite = true;
  SD.AAA.tick(0.016, 1.1);
  assert.equal(SD.AAA.getFlags().lite, true);
  assert.equal(SD.WinterVFX.stats().lite, true);

  // anticipation & gaze helpers respect reduceMotion.
  const fakeKid = { antic: 0, gazeX: 0, gazeY: 0 };
  sensoryCalm = false;
  SD.E.reduceMotion = false;
  assert.equal(SD.AAA.antic(fakeKid, 0.8), true);
  assert.equal(fakeKid.antic, 0.8);
  assert.equal(SD.AAA.gaze(fakeKid, 2.0, -2.0), true);
  assert.ok(fakeKid.gazeY <= 0.42 && fakeKid.gazeX >= -0.28);

  SD.E.reduceMotion = true;
  SD.AAA.tick(0.016, 1.2);
  assert.equal(SD.AAA.antic(fakeKid, 0.8), false);
  assert.equal(fakeKid.antic, 0);
  assert.equal(SD.AAA.gaze(fakeKid, 0.2, 0.2), false);
  assert.equal(fakeKid.gazeY, 0);

  // LodgeCozy mount & clean dispose.
  const lodgeHandle = SD.AAA.lodgeEnter(scene);
  assert.ok(lodgeHandle);
  const fireI = lodgeHandle.frame(0.016, 2.0, 0, 0);
  assert.equal(typeof fireI, "number");
  assert.equal(fireI, 3.1, "steady fire intensity under reduceMotion");
  lodgeHandle.dispose();
  assert.equal(lodgeHandle.controller.isDisposed(), true);

  // Dispose cleans up updater & world.
  SD.AAA.dispose();
  assert.equal(updaters.length, 0);
  assert.equal(SD.TownLife.stats().mounted, false);
});

test("quietStart keeps Soundscape hushed and uninitialized until allowed", () => {
  const { ctx, SD } = makeSandbox();
  SD.save = { settings: { quietStart: true, calmMode: false, timeOfDay: "midday" } };
  SD.E = { reduceMotion: false, lite: false, quality: "auto", nightFactor: { value: 0 }, onUpdate: (f) => f, offUpdate() {} };
  SD.A = { on: true, ctx: makeFakeAudioCtx(), live: () => true, quiet: () => true };

  vm.runInContext(fs.readFileSync(path.join(ROOT, "js/core/soundscape.js"), "utf8"), ctx, { filename: "soundscape.js" });
  vm.runInContext(fs.readFileSync(path.join(ROOT, "js/core/aaa_boot.js"), "utf8"), ctx, { filename: "aaa_boot.js" });

  assert.equal(SD.AAA.getFlags().quiet, true);
  assert.equal(SD.AAA.syncAudio(), false);
  assert.equal(SD.Soundscape.isInitialized(), false);
  SD.AAA.dispose();
});

test("WebGL1 / GLSL ES 1.00 shader lint passes across all AAA 3D modules", () => {
  const files = ["vfx_winter.js", "town_life.js", "lodge_cozy.js", "closet_stage.js"];
  for (const f of files) {
    const src = fs.readFileSync(path.join(ROOT, "js/core", f), "utf8");
    for (const bad of ["dFdx(", "dFdy(", "fwidth("]) {
      assert.equal(src.includes(bad), false, `${f} contains forbidden WebGL1 call ${bad}`);
    }
    const ssRe = /smoothstep\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,/g;
    let m;
    while ((m = ssRe.exec(src))) {
      const e0 = Number(m[1]);
      const e1 = Number(m[2]);
      assert.ok(e0 < e1, `${f} has reversed smoothstep(${m[1]}, ${m[2]}, ...)`);
    }
  }
});

test("index.html wires all 18 AAA modules + aaa_boot.js before main.js and core hooks exist", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const mainIdx = html.indexOf('src="js/main.js"');
  assert.ok(mainIdx > 0, "main.js script tag missing");
  for (const f of [...AAA_MODULES, "aaa_boot.js"]) {
    const i = html.indexOf(`src="js/core/${f}"`);
    assert.ok(i > 0 && i < mainIdx, `index.html missing js/core/${f} before main.js`);
  }

  const audio = fs.readFileSync(path.join(ROOT, "js/core/audio.js"), "utf8");
  assert.ok(audio.includes('Object.defineProperty(A, "ambIn"'), "audio.js must expose A.ambIn");
  assert.ok(audio.includes("step(surface, alt01, speed01)"), "audio.js SFX.step must accept optional speed01");

  const kid = fs.readFileSync(path.join(ROOT, "js/core/kid.js"), "utf8");
  assert.ok(kid.includes("this.antic"), "kid.js must support anticipation dip");
  assert.ok(kid.includes("this.gazeY"), "kid.js must support head gaze bias");

  const lodge = fs.readFileSync(path.join(ROOT, "js/core/lodge.js"), "utf8");
  assert.ok(lodge.includes("SD.AAA.lodgeEnter"), "lodge.js must hook SD.AAA.lodgeEnter");
});

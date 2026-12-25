/* Unit tests for js/core/kit_loader.js and js/core/kit_kid.js (F-23 / A-17). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LOADER_SRC = fs.readFileSync(path.join(ROOT, "js/core/kit_loader.js"), "utf8");
const KID_SRC = fs.readFileSync(path.join(ROOT, "js/core/kit_kid.js"), "utf8");
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, "assets/kit/manifest.json"), "utf8"));
const PALETTE = JSON.parse(fs.readFileSync(path.join(ROOT, "assets/kit/palette.json"), "utf8"));

/* ---------- Minimal Three.js r128 stub for VM execution ---------- */
function makeMockThree() {
  class Vec2 {
    constructor(x = 0, y = 0) { this.x = x; this.y = y; }
    set(x, y) { this.x = x; this.y = y; return this; }
  }
  class Vec3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
    clone() { return new Vec3(this.x, this.y, this.z); }
    normalize() {
      const l = Math.hypot(this.x, this.y, this.z) || 1;
      this.x /= l; this.y /= l; this.z /= l;
      return this;
    }
  }
  class Vec4 {
    constructor(x = 0, y = 0, z = 0, w = 0) { this.x = x; this.y = y; this.z = z; this.w = w; }
  }
  class Quat {
    constructor(x = 0, y = 0, z = 0, w = 1) { this.x = x; this.y = y; this.z = z; this.w = w; }
    set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; return this; }
    copy(q) { this.x = q.x; this.y = q.y; this.z = q.z; this.w = q.w; return this; }
    clone() { return new Quat(this.x, this.y, this.z, this.w); }
  }
  class Euler {
    constructor() { this.x = 0; this.y = 0; this.z = 0; this.order = "XYZ"; }
    set(x, y, z, o = "XYZ") { this.x = x; this.y = y; this.z = z; this.order = o; return this; }
  }
  class Color {
    constructor(h = "#ffffff") {
      const s = String(h).replace("#", "");
      this.r = parseInt(s.slice(0, 2), 16) / 255 || 0;
      this.g = parseInt(s.slice(2, 4), 16) / 255 || 0;
      this.b = parseInt(s.slice(4, 6), 16) / 255 || 0;
    }
  }
  class Matrix4 {
    constructor() {
      this.elements = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    }
    makeTranslation(x, y, z) {
      this.elements[12] = x; this.elements[13] = y; this.elements[14] = z;
      return this;
    }
  }
  class Object3D {
    constructor() {
      this.name = "";
      this.position = new Vec3();
      this.quaternion = new Quat();
      this.rotation = new Euler();
      this.scale = new Vec3(1, 1, 1);
      this.children = [];
      this.userData = {};
      this.matrixAutoUpdate = true;
      this.matrixWorld = new Matrix4();
      this.matrixUpdates = 0;
    }
    add(c) { this.children.push(c); return this; }
    updateMatrix() { this.matrixUpdates++; }
  }
  class Group extends Object3D {}
  class Bone extends Object3D {}
  class BufferAttribute {
    constructor(array, itemSize, normalized = false) {
      this.array = array;
      this.itemSize = itemSize;
      this.normalized = normalized;
      this.count = Math.floor(array.length / itemSize);
    }
    getX(i) { return this.array[i * this.itemSize]; }
    getY(i) { return this.array[i * this.itemSize + 1]; }
    getZ(i) { return this.array[i * this.itemSize + 2]; }
    getW(i) { return this.array[i * this.itemSize + 3]; }
  }
  class BufferGeometry {
    constructor() {
      this.attributes = {};
      this.morphAttributes = {};
      this.index = null;
      this.userData = {};
      this.disposed = 0;
      this.boundingSphere = null;
    }
    setAttribute(name, attr) { this.attributes[name] = attr; return this; }
    deleteAttribute(name) { delete this.attributes[name]; }
    setIndex(attr) { this.index = attr; return this; }
    computeBoundingSphere() { this.boundingSphere = { radius: 1 }; }
    dispose() { this.disposed++; }
  }
  class DataTexture {
    constructor(data, w, h, fmt) {
      this.data = data; this.w = w; this.h = h; this.format = fmt;
      this.userData = {};
    }
  }
  class ShaderMaterial {
    constructor(opts) {
      this.uniforms = opts.uniforms;
      this.vertexShader = opts.vertexShader;
      this.fragmentShader = opts.fragmentShader;
      this.morphTargets = !!opts.morphTargets;
      this.skinning = !!opts.skinning;
      this.defines = opts.defines || {};
      this.needsUpdate = false;
      this.disposed = 0;
    }
    dispose() { this.disposed++; }
  }
  class Mesh extends Object3D {
    constructor(geometry, material) { super(); this.isMesh = true; this.geometry = geometry; this.material = material; }
  }
  class SkinnedMesh extends Mesh {
    constructor(geometry, material) { super(geometry, material); this.isSkinnedMesh = true; }
    bind(sk, mat) { this.skeleton = sk; this.bindMatrix = mat; }
  }
  class Skeleton {
    constructor(bones, boneInverses) {
      this.bones = bones;
      this.boneInverses = boneInverses;
      this.updates = 0;
    }
    update() { this.updates++; }
  }
  class GLTFLoader {
    load(url, onLoad, _onProg, onErr) {
      if (GLTFLoader._handler) return GLTFLoader._handler(url, onLoad, onErr);
      if (onErr) onErr(new Error("unhandled GLTFLoader " + url));
    }
  }
  return {
    Vector2: Vec2, Vector3: Vec3, Vector4: Vec4, Quaternion: Quat, Euler, Color, Matrix4,
    Object3D, Group, Bone, BufferAttribute, BufferGeometry, DataTexture, ShaderMaterial,
    Mesh, SkinnedMesh, Skeleton, GLTFLoader,
    LuminanceFormat: 1024, RepeatWrapping: 1000, LinearFilter: 1006, LinearMipmapLinearFilter: 1008
  };
}

function loadKitContext({ search = "", storage = null, three = makeMockThree(), fetchImpl = null, sdExtras = {} } = {}) {
  const warnings = [];
  const win = {
    SD: Object.assign({}, sdExtras),
    THREE: three,
    location: { search },
    localStorage: storage,
    URLSearchParams,
    TextDecoder,
    console: { warn: (...a) => warnings.push(a) },
    fetch: fetchImpl || (() => Promise.reject(new Error("fetch not mocked")))
  };
  win.window = win;
  const ctx = vm.createContext(win);
  new vm.Script(LOADER_SRC, { filename: "js/core/kit_loader.js" }).runInContext(ctx);
  new vm.Script(KID_SRC, { filename: "js/core/kit_kid.js" }).runInContext(ctx);
  return { win, Kit: win.SD.Kit, THREE: three, warnings };
}

function makeFakePart(id, opts = {}) {
  const THREE = opts.THREE;
  const boneIdx = opts.boneIdx || 0;
  const geo = new THREE.BufferGeometry();
  const n = 3;
  const pos = new Int16Array([0, 0, 0, 1000, 0, 0, 0, 1000, 0]);
  const nor = new Int8Array([0, 0, 127, 0, 0, 127, 0, 0, 127]);
  const col = new Uint8Array([255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255]);
  const sd = new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3, true));
  geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3, true));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 4, true));
  geo.setAttribute("_sd", new THREE.BufferAttribute(sd, 4, false));
  if (opts.skinned !== false) {
    geo.setAttribute("skinIndex", new THREE.BufferAttribute(new Uint8Array([boneIdx, 0, 0, 0, boneIdx, 0, 0, 0, boneIdx, 0, 0, 0]), 4, false));
    geo.setAttribute("skinWeight", new THREE.BufferAttribute(new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0]), 4, true));
  }
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array([0, 1, 2]), 1));
  const shapes = opts.shapes || [];
  let morphTargetDictionary = null;
  if (shapes.length) {
    morphTargetDictionary = {};
    geo.morphAttributes.position = shapes.map((s, i) => {
      morphTargetDictionary[s] = i;
      const arr = new Int16Array([i === 0 ? 500 : 100, 0, 0, 0, 0, 0, 0, 0, 0]);
      return new THREE.BufferAttribute(arr, 3, true);
    });
  }
  const makeNode = (name, withMorph) => {
    const gClone = withMorph ? geo : (() => {
      const g2 = new THREE.BufferGeometry();
      Object.assign(g2.attributes, geo.attributes);
      g2.index = geo.index;
      return g2;
    })();
    const m = new THREE.Mesh(gClone, {});
    m.name = name;
    m.position.set(0, 0, 0);
    m.scale.set(1, 1, 1);
    if (withMorph && morphTargetDictionary) m.morphTargetDictionary = morphTargetDictionary;
    return m;
  };
  const root = new THREE.Group();
  // Intentionally scrambled order to exercise r128 sortLodNodes workaround
  root.children = [makeNode(id + "_lod2", false), makeNode(id + "_lod0", true), makeNode(id + "_lod1", true)];
  if (opts.socket) {
    const s = new THREE.Object3D();
    s.name = "sock_" + opts.socket;
    s.position.set(0, 1, 0);
    root.children.push(s);
  }
  return { scene: { children: [root] } };
}

function balanceCheck(src) {
  let brace = 0, paren = 0;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === "{") brace++;
    else if (ch === "}") brace--;
    else if (ch === "(") paren++;
    else if (ch === ")") paren--;
    assert.ok(brace >= 0, "unmatched '}' near: " + src.slice(Math.max(0, i - 25), i + 10));
    assert.ok(paren >= 0, "unmatched ')' near: " + src.slice(Math.max(0, i - 25), i + 10));
  }
  assert.equal(brace, 0, "unbalanced braces");
  assert.equal(paren, 0, "unbalanced parens");
}

function preprocessGlsl(src, defines) {
  const out = [];
  const stack = [true];
  for (const line of src.split("\n")) {
    const t = line.trim();
    const mDef = t.match(/^#ifdef\s+(\w+)/);
    const mNdef = t.match(/^#ifndef\s+(\w+)/);
    if (mDef) { stack.push(stack[stack.length - 1] && !!defines[mDef[1]]); continue; }
    if (mNdef) { stack.push(stack[stack.length - 1] && !defines[mNdef[1]]); continue; }
    if (t === "#else") {
      const parent = stack.length > 1 ? stack[stack.length - 2] : true;
      stack[stack.length - 1] = parent && !stack[stack.length - 1];
      continue;
    }
    if (t === "#endif") { stack.pop(); continue; }
    if (stack[stack.length - 1]) out.push(line);
  }
  return out.join("\n");
}

/* ---------- Syntax, IIFE & Feature Gating ---------- */
test("classic scripts load cleanly in node:vm without ES modules or THREE", () => {
  assert.doesNotMatch(LOADER_SRC, /^\s*(import|export)\s/m);
  assert.doesNotMatch(KID_SRC, /^\s*(import|export)\s/m);
  assert.doesNotMatch(LOADER_SRC, /LinearMipMapLinearFilter/, "clay.js filter typo must stay fixed");
  const { Kit } = loadKitContext({ three: null });
  assert.equal(typeof Kit.resolveEnabled, "function");
  assert.equal(typeof Kit.chooseLod, "function");
  assert.equal(Kit.enabled, false);
});

test("enabled defaults OFF and honors ?kit=1, ?kit=0, and localStorage", () => {
  const { Kit } = loadKitContext();
  const mkStore = (v) => ({ getItem: (k) => (k === "snowDay.kit" ? v : null) });
  const badStore = { getItem: () => { throw new Error("blocked"); } };

  assert.equal(Kit.resolveEnabled("", null), false);
  assert.equal(Kit.resolveEnabled("?foo=bar", mkStore(null)), false);
  assert.equal(Kit.resolveEnabled("?kit=1", mkStore(null)), true);
  assert.equal(Kit.resolveEnabled("?kit=0", mkStore("1")), false);
  assert.equal(Kit.resolveEnabled("?kit=true", mkStore(null)), false);
  assert.equal(Kit.resolveEnabled("", mkStore("1")), true);
  assert.equal(Kit.resolveEnabled("", mkStore("0")), false);
  assert.equal(Kit.resolveEnabled("", badStore), false);
  assert.equal(Kit.resolveEnabled("?kit=1", badStore), true);

  assert.equal(loadKitContext({ search: "?kit=1" }).Kit.enabled, true);
  assert.equal(loadKitContext({ storage: mkStore("1") }).Kit.enabled, true);
  assert.equal(loadKitContext({ search: "?kit=0", storage: mkStore("1") }).Kit.enabled, false);
});

/* ---------- Contract, URL, Attribute & Grain Helpers ---------- */
test("checkContractVersion enforces major 1.x compatibility", () => {
  const { Kit } = loadKitContext();
  assert.equal(Kit.checkContractVersion("1.0.0"), true);
  assert.equal(Kit.checkContractVersion("1.4.0"), true);
  assert.equal(Kit.checkContractVersion("1.12.3-rc1", "1.4.0"), true);
  assert.equal(Kit.checkContractVersion("2.0.0"), false);
  assert.equal(Kit.checkContractVersion("0.9.9"), false);
  assert.equal(Kit.checkContractVersion(null), false);
  assert.equal(Kit.checkContractVersion(undefined), false);
  assert.equal(Kit.checkContractVersion(""), false);
  assert.equal(Kit.checkContractVersion("v1.4"), false);
});

test("assetUrl appends ?v=<sha256[:10]> and handles existing query or missing hash", () => {
  const { Kit } = loadKitContext();
  const sha = "49617237e7ecf418a0ba4768e7de6c15d7b37fdd620327276955bc68d889f27f";
  assert.equal(Kit.assetUrl("assets/kit", { file: "kid_head.glb", sha256: sha }), "assets/kit/kid_head.glb?v=49617237e7");
  assert.equal(Kit.assetUrl("assets/kit/", { file: "kid_head.glb?foo=1", sha256: sha }), "assets/kit/kid_head.glb?foo=1&v=49617237e7");
  assert.equal(Kit.assetUrl("assets/kit/", { file: "kid_head.glb" }), "assets/kit/kid_head.glb");
});

test("sortLodNodes sorts scrambled r128 child nodes without mutating input", () => {
  const { Kit } = loadKitContext();
  const orig = [{ name: "head_lod2" }, { name: "head_lod0" }, { name: "head_lod1" }];
  const sorted = Kit.sortLodNodes(orig);
  assert.deepEqual(sorted.map((n) => n.name), ["head_lod0", "head_lod1", "head_lod2"]);
  assert.deepEqual(orig.map((n) => n.name), ["head_lod2", "head_lod0", "head_lod1"]);
});

test("remapAttributes renames color->sdc and _sd->sds safely", () => {
  const { Kit, THREE } = loadKitContext();
  const g = new THREE.BufferGeometry();
  const cAttr = new THREE.BufferAttribute(new Uint8Array(12), 4, true);
  const sAttr = new THREE.BufferAttribute(new Uint8Array(12), 4, false);
  g.setAttribute("color", cAttr);
  g.setAttribute("_sd", sAttr);
  Kit.remapAttributes(g);
  assert.equal(g.attributes.sdc, cAttr);
  assert.equal(g.attributes.sds, sAttr);
  assert.equal(g.attributes.color, undefined);
  assert.equal(g.attributes._sd, undefined);
  assert.doesNotThrow(() => Kit.remapAttributes(new THREE.BufferGeometry()));
});

test("buildGrainData produces deterministic smoothed 64x64 byte noise", () => {
  const { Kit } = loadKitContext();
  const a = Kit.buildGrainData(64);
  const b = Kit.buildGrainData(64);
  assert.equal(a.length, 4096);
  assert.deepEqual(a, b);
  let min = 255, max = 0;
  for (let i = 0; i < a.length; i++) { if (a[i] < min) min = a[i]; if (a[i] > max) max = a[i]; }
  assert.ok(min < 110 && max > 145, "grain should carry visible clay variation");
});

/* ---------- GLSL WebGL1 / r128 Safety Checks ---------- */
test("sd_clay GLSL is WebGL1/r128 safe, balanced, and guards pow/sqrt", () => {
  const { Kit } = loadKitContext();
  const { UNI, LIGHT, VS, FS } = Kit.shaders;
  const all = [UNI, LIGHT, VS, FS].join("\n");

  for (const forbidden of [/\bdFdx\s*\(/, /\bdFdy\s*\(/, /\bfwidth\s*\(/, /\bround\s*\(/, /\btrunc\s*\(/, /\btexelFetch\s*\(/, /\btexture\s*\(/]) {
    assert.doesNotMatch(all, forbidden, "forbidden WebGL2/extension call: " + forbidden);
  }

  for (const req of ["vAux", "sparkleK", "isEye", "isSkin", "isHair", "isSnow", "lidAO", "sssMask", "sdSafeNorm", "SD_LOW"]) {
    assert.ok(all.includes(req), "missing expected shader symbol: " + req);
  }

  // Raw and preprocessed brace/paren balance for both tiers
  balanceCheck(LIGHT);
  balanceCheck(VS);
  balanceCheck(FS);
  balanceCheck(preprocessGlsl(VS, {}));
  balanceCheck(preprocessGlsl(FS, {}));
  balanceCheck(preprocessGlsl(VS, { SD_LOW: 1 }));
  balanceCheck(preprocessGlsl(FS, { SD_LOW: 1 }));

  // Every pow(...) and sqrt(...) must be guarded with max(...)
  for (const m of all.matchAll(/\bpow\s*\(/g)) {
    const arg = all.slice(m.index + m[0].length, m.index + m[0].length + 24);
    assert.match(arg, /^\s*max\s*\(/, "unguarded pow() argument: " + arg);
  }
  for (const m of all.matchAll(/\bsqrt\s*\(/g)) {
    const arg = all.slice(m.index + m[0].length, m.index + m[0].length + 24);
    assert.match(arg, /^\s*max\s*\(/, "unguarded sqrt() argument: " + arg);
  }

  // Ensure SD_LOW excludes sparkle and dual catchlights from fragment stage
  const fsLow = preprocessGlsl(FS, { SD_LOW: 1 });
  assert.doesNotMatch(fsLow, /texture2D|sdLight/);
  const lightLow = preprocessGlsl(LIGHT, { SD_LOW: 1 });
  assert.doesNotMatch(lightLow, /spDist|g1\s*=|g2\s*=/);

  // Fragment shader (high + SD_LOW) must never reference vertex-only built-ins
  const fsHigh = preprocessGlsl(FS, {});
  for (const vOnly of [/\bviewMatrix\b/, /\bmodelMatrix\b/, /\bprojectionMatrix\b/, /\bnormalMatrix\b/]) {
    assert.doesNotMatch(fsHigh, vOnly, "vertex-only built-in in high FS: " + vOnly);
    assert.doesNotMatch(fsLow, vOnly, "vertex-only built-in in SD_LOW FS: " + vOnly);
    assert.doesNotMatch(LIGHT, vOnly, "vertex-only built-in in LIGHT: " + vOnly);
  }
  // No reversed smoothstep edges (GLSL ES 1.00 UB)
  for (const m of all.matchAll(/smoothstep\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,/g)) {
    assert.ok(parseFloat(m[1]) < parseFloat(m[2]), "reversed smoothstep: " + m[0]);
  }
});

/* ---------- Loader, Shared Uniforms, Quality & Presets ---------- */
test("load uses cache: no-cache, checks contract 1.x, sets grain shared & eye grain=0, switches quality", async () => {
  const fetchCalls = [];
  const fetchImpl = (url, opts) => {
    fetchCalls.push({ url, opts });
    const data = url.endsWith("manifest.json") ? MANIFEST : PALETTE;
    return Promise.resolve({ ok: true, json: () => Promise.resolve(data) });
  };
  const { Kit, THREE } = loadKitContext({ fetchImpl });
  await Kit.load("assets/kit");
  assert.equal(fetchCalls.length, 2);
  assert.equal(fetchCalls[0].opts.cache, "no-cache");
  assert.equal(fetchCalls[1].opts.cache, "no-cache");
  assert.equal(Kit.shared.grain.value.userData.shared, true);
  assert.equal(Kit.shared.grain.value.minFilter, THREE.LinearMipmapLinearFilter);
  assert.equal(Kit.shared.famG.value[10], 0, "eye family grain forced to 0");

  const mat = Kit.material({ skin: "#FDE3CF", hair: "#2A1E17" }, true, true);
  assert.equal(mat.uniforms.sparkleK, Kit.shared.sparkleK);
  assert.equal(Kit.quality, "high");
  assert.equal(Kit.shared.sparkleK.value, 1);

  Kit.setQuality("low");
  assert.equal(Kit.shared.grainK.value, 0);
  assert.equal(Kit.shared.sparkleK.value, 0);
  assert.equal(mat.defines.SD_LOW, 1);
  assert.equal(mat.needsUpdate, true);

  Kit.setQuality("high");
  assert.equal(Kit.shared.grainK.value, 1);
  assert.equal(Kit.shared.sparkleK.value, 1);
  assert.equal(mat.defines.SD_LOW, undefined);

  Kit.setPreset("aurora", [[1, 2, 3], [4, 5, 6], [7, 8, 9], [10, 11, 12]]);
  assert.equal(Kit.shared.night.value, 1);
  assert.equal(Kit.shared.lampP.value[2].x, 7);
  assert.equal(Kit.shared.lampP.value.length, 3);
});

test("load rejects incompatible contract version and marks failed", async () => {
  const badManifest = Object.assign({}, MANIFEST, { contract: Object.assign({}, MANIFEST.contract, { version: "2.0.0" }) });
  const fetchImpl = (url) => Promise.resolve({
    ok: true,
    json: () => Promise.resolve(url.endsWith("manifest.json") ? badManifest : PALETTE)
  });
  const { Kit } = loadKitContext({ fetchImpl });
  await assert.rejects(() => Kit.load("assets/kit/"), /contract/i);
  assert.equal(Kit.failed, true);
  assert.ok(Kit.lastError);
});

/* ---------- LOD Hysteresis & E.lite Capping ---------- */
test("chooseLod applies ±8px hysteresis and E.lite capping", () => {
  const { Kit } = loadKitContext();
  // Initial (no prevLod)
  assert.equal(Kit.chooseLod(90, null, false), 0);
  assert.equal(Kit.chooseLod(89, null, false), 1);
  assert.equal(Kit.chooseLod(45, null, false), 1);
  assert.equal(Kit.chooseLod(44, null, false), 2);

  // Hysteresis around 90 (±8 => 82 / 98)
  assert.equal(Kit.chooseLod(85, 0, false), 0);
  assert.equal(Kit.chooseLod(82, 0, false), 0);
  assert.equal(Kit.chooseLod(81, 0, false), 1);
  assert.equal(Kit.chooseLod(94, 1, false), 1);
  assert.equal(Kit.chooseLod(97, 1, false), 1);
  assert.equal(Kit.chooseLod(98, 1, false), 0);

  // Hysteresis around 45 (±8 => 37 / 53)
  assert.equal(Kit.chooseLod(40, 1, false), 1);
  assert.equal(Kit.chooseLod(37, 1, false), 1);
  assert.equal(Kit.chooseLod(36, 1, false), 2);
  assert.equal(Kit.chooseLod(50, 2, false), 2);
  assert.equal(Kit.chooseLod(52, 2, false), 2);
  assert.equal(Kit.chooseLod(53, 2, false), 1);

  // Direct jumps
  assert.equal(Kit.chooseLod(30, 0, false), 2);
  assert.equal(Kit.chooseLod(100, 2, false), 0);

  // E.lite capping: never lod 0
  assert.equal(Kit.chooseLod(140, null, true), 1);
  assert.equal(Kit.chooseLod(140, 1, true), 1);
  assert.equal(Kit.chooseLod(140, 0, true), 1);
  assert.equal(Kit.chooseLod(36, 1, true), 2);

  // Animation throttle intervals
  assert.equal(Kit.animEveryForLod(0, false), 1);
  assert.equal(Kit.animEveryForLod(1, false), 1);
  assert.equal(Kit.animEveryForLod(1, true), 2);
  assert.equal(Kit.animEveryForLod(2, false), 3);
  assert.equal(Kit.animEveryForLod(2, true), 3);
});

/* ---------- Wear Resolution, Covers & Shape Filtering ---------- */
test("resolveWearIds resolves hat_needs_hair and .cap ear variant against manifest", () => {
  const { Kit } = loadKitContext();
  const C = MANIFEST.contract;
  const A = Object.assign({}, MANIFEST.assets, {
    hat_band_test: { fit: "band" },
    hat_perch_test: { fit: "perch" }
  });

  // Cap hat + braids + headphones -> hair.cap + ear_phones.cap
  const cap = Kit.resolveWearIds({ hair: "hair_braids", head_top: "hat_wool", ears: "ear_phones" }, A, C);
  assert.equal(cap.hairId, "hair_braids.cap");
  assert.equal(cap.earId, "ear_phones.cap");
  assert.ok(cap.headIds.includes("kid_head"));
  assert.ok(cap.headIds.includes("hair_braids.cap"));
  assert.ok(cap.headIds.includes("ear_phones.cap"));

  // Band hat -> hair.band, ear hidden (hat_needs_ear.band === null)
  const band = Kit.resolveWearIds({ hair: "hair_braids", head_top: "hat_band_test", ears: "ear_phones" }, A, C);
  assert.equal(band.hairId, "hair_braids.band");
  assert.equal(band.earId, null);

  // Perch hat -> hair.perch, ear band worn
  const perch = Kit.resolveWearIds({ hair: "hair_braids", head_top: "hat_perch_test", ears: "ear_phones" }, A, C);
  assert.equal(perch.hairId, "hair_braids.perch");
  assert.equal(perch.earId, "ear_phones");

  // No hat, headphones only -> hair.band, ear_phones
  const earsOnly = Kit.resolveWearIds({ hair: "hair_puffs", ears: "ear_phones" }, A, C);
  assert.equal(earsOnly.hairId, "hair_puffs.band");
  assert.equal(earsOnly.earId, "ear_phones");

  // Bare head, explicit null head option
  const noHead = Kit.resolveWearIds({ hair: "hair_crop" }, A, C, null);
  assert.equal(noHead.hairId, "hair_crop.open");
  assert.equal(noHead.headIds.includes("kid_head"), false);
});

test("covers triangle dropping and v_ bake shape filtering", () => {
  const { Kit } = loadKitContext();
  const names = MANIFEST.contract.kid_bones.map((b) => b[0]);
  const drop = Kit.collectCoveredBones(["kid_body", "coat_puffer"], MANIFEST.assets, names);
  const chest = names.indexOf("chest"), head = names.indexOf("head");
  assert.equal(drop[chest], 1);
  assert.equal(drop[head], undefined);

  const ji = new Uint8Array([chest, 0, 0, 0, chest, 0, 0, 0, chest, 0, 0, 0, head, 0, 0, 0]);
  assert.equal(Kit.shouldDropTri(drop, ji, 0, 1, 2), true);
  assert.equal(Kit.shouldDropTri(drop, ji, 0, 1, 3), false);

  const bake = Kit.filterBakeShapes({ x_smile: 1, h_gripL: 1, v_cheekFull: 0.7, v_zero: 0 }, "v_bandK1");
  assert.deepEqual(Object.assign({}, bake), { v_bandK1: 1, v_cheekFull: 0.7 });
  assert.deepEqual(Object.keys(bake), ["v_bandK1", "v_cheekFull"]);
});

/* ---------- 48-Slot LRU Cache With Safe Disposal ---------- */
test("LRU cache caps at 48 slots, promotes on get, and defers disposal while referenced", () => {
  const { Kit } = loadKitContext();
  const evicted = [];
  const cache = Kit.createLruCache(48, (k, v) => { evicted.push(k); v.disposed = true; });

  for (let i = 0; i < 48; i++) cache.set("k" + i, { id: i });
  assert.equal(cache.size(), 48);
  assert.equal(evicted.length, 0);

  // Acquire ref on k1, then touch k0 and k2..k47 so k1 is least-recently-used while still referenced
  cache.acquire("k1");
  assert.equal(cache.get("k0").id, 0);
  for (let i = 2; i < 48; i++) assert.equal(cache.get("k" + i).id, i);

  // 49th insert evicts k1 from map, but defers disposal until release
  cache.set("k48", { id: 48 });
  assert.equal(cache.size(), 48);
  assert.equal(cache.has("k0"), true);
  assert.equal(cache.has("k1"), false);
  assert.equal(evicted.length, 0);
  assert.equal(cache.pendingCount(), 1);

  // Releasing k1 now disposes it cleanly
  cache.release("k1");
  assert.deepEqual(evicted, ["k1"]);
  assert.equal(cache.pendingCount(), 0);

  // 50th insert immediately disposes unreferenced k0 (oldest after k1)
  cache.set("k49", { id: 49 });
  assert.deepEqual(evicted, ["k1", "k0"]);
  assert.equal(cache.size(), 48);
});

/* ---------- Full Kid Assembly, Skeleton Freeze & Fallback ---------- */
test("Kit.kid builds 2-draw near/mid and 1-draw far SkinnedMesh with frozen bones, sdDirty guard, and SD.Kid fallback", async () => {
  let legacyCalls = 0;
  function LegacyKid() {
    legacyCalls++;
    this.root = { name: "legacy_kid", userData: {} };
  }
  const fetchImpl = (url) => Promise.resolve({
    ok: true,
    json: () => Promise.resolve(url.endsWith("manifest.json") ? MANIFEST : PALETTE)
  });
  const { Kit, THREE } = loadKitContext({ fetchImpl, sdExtras: { Kid: { Kid: LegacyKid } } });
  const loadedUrls = [];
  THREE.GLTFLoader._handler = (url, onLoad) => {
    loadedUrls.push(url);
    const id = path.basename(url.split("?")[0], ".glb");
    const isHead = id === "kid_head";
    onLoad(makeFakePart(id, {
      THREE,
      skinned: !isHead,
      shapes: isHead ? ["v_bandK1", "x_smile"] : (id === "kid_body" ? ["h_gripL"] : []),
      socket: id === "kid_body" ? "handR" : null
    }));
  };

  // Before load(): graceful fallback to SD.Kid
  const fb0 = await Kit.kid({ band: "g23" });
  assert.equal(fb0.userData.kitFallback, true);
  assert.equal(legacyCalls, 1);

  await Kit.load("assets/kit/");
  const near = await Kit.kid({ band: "k1", lod: 0, wear: { hair: "hair_braids", head_top: "hat_wool", ears: "ear_phones" } });
  assert.equal(near.userData.meshes.length, 2, "near kid must be 2 draw calls");
  assert.ok(loadedUrls.some((u) => u.includes("kid_head.glb?v=" + MANIFEST.assets.kid_head.sha256.slice(0, 10))));
  assert.equal(Object.keys(near.userData.bones).length, 27);
  assert.equal(near.userData.bones.head.matrixAutoUpdate, false);

  // Verify v_ baked (excluded from live morphs) while x_ and h_ stay live
  const shapes0 = Array.from(near.userData.meshes[0].geometry.userData.shapes);
  const shapes1 = Array.from(near.userData.meshes[1].geometry.userData.shapes);
  assert.deepEqual(shapes0, ["h_gripL"]);
  assert.deepEqual(shapes1, ["x_smile"]);

  // sdDirty guard skips redundant skeleton.update calls
  const sk = near.userData.skeleton;
  sk.update();
  const afterFirst = sk.updates;
  sk.update();
  assert.equal(sk.updates, afterFirst);
  Kit.setGaze(near, 99, -99);
  assert.equal(sk.sdDirty, true);
  sk.update();
  assert.equal(sk.updates, afterFirst + 1);
  assert.ok(Math.abs(near.userData.bones.eyeL.rotation.y - (MANIFEST.contract.eye_ball.yaw_max * Math.PI / 180)) < 1e-6);

  // poseKid sets h_ morphs and dirties skeleton
  Kit.poseKid(near, { hips: [0, 0.1, 0], shapes: { h_gripL: 0.8 } });
  assert.equal(sk.sdDirty, true);
  sk.update();
  assert.equal(sk.updates, afterFirst + 2);

  // Far kid: 1 draw call, morphs stripped
  const far = await Kit.kid({ band: "k1", lod: 2, wear: { hair: "hair_braids", head_top: "hat_wool", ears: "ear_phones" } });
  assert.equal(far.userData.meshes.length, 1, "far kid must be 1 draw call");
  assert.deepEqual(Array.from(far.userData.meshes[0].geometry.userData.shapes), []);

  // Release disposes materials cleanly
  const m0 = near.userData.meshes[0].material;
  Kit.releaseKid(near);
  assert.equal(m0.disposed, 1);

  // Missing asset falls back gracefully to SD.Kid
  const fb1 = await Kit.kid({ wear: { torso: "nonexistent_coat" } });
  assert.equal(fb1.userData.kitFallback, true);
  assert.equal(legacyCalls, 2);
});

/* ---------- M5 Wardrobe: Packs, Glasses & KitBridge Closet Style Mapping ---------- */
test("resolveWearIds and Kit.kid assemble chest-frame pack_rucksack and head-frame dev_glasses in 2 draw calls", async () => {
  const fetchImpl = (url) => Promise.resolve({
    ok: true,
    json: () => Promise.resolve(url.endsWith("manifest.json") ? MANIFEST : PALETTE)
  });
  const { Kit, THREE } = loadKitContext({ fetchImpl });
  THREE.GLTFLoader._handler = (url, onLoad) => {
    const id = path.basename(url.split("?")[0], ".glb");
    const entry = MANIFEST.assets[id] || {};
    const isSkinned = id === "kid_body" || entry.class === "coat" || entry.class === "legwear";
    onLoad(makeFakePart(id, {
      THREE,
      skinned: isSkinned,
      shapes: id === "kid_head" ? ["v_bandK1", "x_smile"] : [],
      socket: id === "kid_body" ? "back" : null
    }));
  };

  await Kit.load("assets/kit/");
  const res = Kit.resolveWearIds(
    { hair: "hair_waves", torso: "coat_parka", head_top: "hat_trapper", ears: "ear_phones", back: "pack_rucksack", eyes: "dev_glasses" },
    MANIFEST.assets,
    MANIFEST.contract
  );
  assert.equal(res.hairId, "hair_waves.band");
  assert.equal(res.earId, null, "trapper hat (fit=band) hides headphones");
  assert.ok(res.bodyIds.includes("coat_parka"));
  assert.ok(res.bodyIds.includes("pack_rucksack"));
  assert.ok(res.headIds.includes("hat_trapper"));
  assert.ok(res.headIds.includes("dev_glasses"));

  const kidNear = await Kit.kid({
    band: "g23",
    lod: 0,
    wear: { hair: "hair_waves", torso: "coat_parka", head_top: "hat_crown", back: "pack_rucksack", eyes: "dev_glasses" }
  });
  assert.equal(kidNear.userData.meshes.length, 2, "full wardrobe stays 2 draw calls at LOD0");

  const kidFar = await Kit.kid({
    band: "g45",
    lod: 2,
    wear: { hair: "hair_waves", torso: "coat_varsity", head_top: "hat_santa", back: "pack_rucksack", eyes: "dev_glasses" }
  });
  assert.equal(kidFar.userData.meshes.length, 1, "full wardrobe merges to 1 draw call at LOD2");
  Kit.releaseKid(kidNear);
  Kit.releaseKid(kidFar);
});

test("KitBridge.mapLook and lookKey map Closet jacketStyle, hat, backpack, and faceItem to M5 wearables", () => {
  const BRIDGE_SRC = fs.readFileSync(path.join(ROOT, "js/core/kit_bridge.js"), "utf8");
  assert.doesNotMatch(BRIDGE_SRC, /^\s*(import|export)\s/m);
  const { win, Kit } = loadKitContext({ search: "?kit=0" });
  Kit.manifest = MANIFEST;
  Kit.palette = PALETTE;
  const ctx = vm.createContext(win);
  new vm.Script(BRIDGE_SRC, { filename: "js/core/kit_bridge.js" }).runInContext(ctx);
  const Bridge = win.SD.KitBridge;

  const parkaSpec = Bridge.mapLook({ jacketStyle: "parka", hat: "ushanka", backpack: "classic", faceItem: "glasses" }, 0);
  assert.equal(parkaSpec.wear.torso, "coat_parka");
  assert.equal(parkaSpec.wear.head_top, "hat_trapper");
  assert.equal(parkaSpec.wear.back, "pack_rucksack");
  assert.equal(parkaSpec.wear.eyes, "dev_glasses");

  const varsitySpec = Bridge.mapLook({ jacketStyle: "sporty", hat: "crown", backpack: "none", faceItem: "none" }, 0);
  assert.equal(varsitySpec.wear.torso, "coat_varsity");
  assert.equal(varsitySpec.wear.head_top, "hat_crown");
  assert.equal(varsitySpec.wear.back, undefined);
  assert.equal(varsitySpec.wear.eyes, undefined);

  const beanieMuffs = Bridge.mapLook({ jacketStyle: "puffer", hat: "beanie_muffs" }, 0);
  assert.equal(beanieMuffs.wear.head_top, "hat_beanie");
  assert.equal(beanieMuffs.wear.ears, "ear_muffs");

  const santaSpec = Bridge.mapLook({ jacketStyle: "santa_coat", hat: "santa", faceItem: "starglasses" }, 0);
  assert.equal(santaSpec.wear.torso, "coat_santa");
  assert.equal(santaSpec.wear.head_top, "hat_santa");
  assert.equal(santaSpec.wear.eyes, "dev_starglasses");

  // lookKey must react to jacketStyle, hat, backpack, and faceItem changes
  const k0 = Bridge.lookKey({ jacketStyle: "puffer", hat: "none", backpack: "none", faceItem: "none" }, 0);
  const k1 = Bridge.lookKey({ jacketStyle: "parka", hat: "none", backpack: "none", faceItem: "none" }, 0);
  const k2 = Bridge.lookKey({ jacketStyle: "puffer", hat: "beanie", backpack: "none", faceItem: "none" }, 0);
  const k3 = Bridge.lookKey({ jacketStyle: "puffer", hat: "none", backpack: "classic", faceItem: "none" }, 0);
  const k4 = Bridge.lookKey({ jacketStyle: "puffer", hat: "none", backpack: "none", faceItem: "glasses" }, 0);
  assert.equal(new Set([k0, k1, k2, k3, k4]).size, 5);
});

/* ---------- M6 Track 4: Animal Onesie Suits & Always-Free Inclusivity Set ---------- */
test("manifest ships all 8 animal hoods, 6 onesie suits, dev_wheelchair, and dev_hearing_aid", () => {
  const expected = [
    "hood_cat", "hood_dog", "hood_penguin", "hood_fox", "hood_owl", "hood_bear", "hood_bunny", "hood_snowman",
    "suit_cat", "suit_dog", "suit_fox", "suit_bird", "suit_bunny", "suit_snowman",
    "dev_hearing_aid", "dev_wheelchair"
  ];
  for (const id of expected) {
    assert.ok(MANIFEST.assets[id], "missing asset in manifest: " + id);
    assert.equal(MANIFEST.assets[id].tris.length, 3, id + " must carry 3 LODs");
  }
  assert.equal(MANIFEST.assets.dev_hearing_aid.slot, "ear_device");
  assert.equal(MANIFEST.assets.dev_hearing_aid.class, "device");
  assert.equal(MANIFEST.assets.dev_wheelchair.class, "ride");
  assert.ok(MANIFEST.assets.dev_wheelchair.sockets.includes("seat"));
  assert.ok(MANIFEST.assets.dev_wheelchair.sockets.includes("gripL"));
  assert.ok(MANIFEST.assets.dev_wheelchair.sockets.includes("footL"));
});

test("Kit.kid assembles animal onesie + wheelchair + hearing aids with <= 3 draws near/mid and 1 draw far", async () => {
  const fetchImpl = (url) => Promise.resolve({
    ok: true,
    json: () => Promise.resolve(url.endsWith("manifest.json") ? MANIFEST : PALETTE)
  });
  const { Kit, THREE } = loadKitContext({ fetchImpl });
  THREE.GLTFLoader._handler = (url, onLoad) => {
    const id = path.basename(url.split("?")[0], ".glb");
    const entry = MANIFEST.assets[id] || {};
    const isSkinned = id === "kid_body" || entry.class === "coat" || entry.class === "legwear";
    onLoad(makeFakePart(id, {
      THREE,
      skinned: isSkinned,
      shapes: id === "kid_head" ? ["v_bandK1", "x_smile"] : [],
      socket: id === "kid_body" ? "seat" : null
    }));
  };

  await Kit.load("assets/kit/");
  const wear = {
    hair: "hair_puffs",
    torso: "suit_fox",
    head_top: "hood_fox",
    ear_device: "dev_hearing_aid",
    mobility: "dev_wheelchair"
  };
  const resolved = Kit.resolveWearIds(wear, MANIFEST.assets, MANIFEST.contract);
  assert.equal(resolved.mobilityId, "dev_wheelchair");
  assert.ok(resolved.bodyIds.includes("suit_fox"));
  assert.ok(resolved.bodyIds.includes("dev_wheelchair"));
  assert.ok(resolved.headIds.includes("hood_fox"));
  assert.ok(resolved.headIds.includes("dev_hearing_aid"));

  const near = await Kit.kid({ band: "g23", lod: 0, wear });
  const mid = await Kit.kid({ band: "k1", lod: 1, wear });
  const far = await Kit.kid({ band: "g45", lod: 2, wear });
  assert.ok(near.userData.meshes.length <= 3, "near draw calls must be <= 3 (got " + near.userData.meshes.length + ")");
  assert.ok(mid.userData.meshes.length <= 3, "mid draw calls must be <= 3 (got " + mid.userData.meshes.length + ")");
  assert.equal(far.userData.meshes.length, 1, "far draw calls must be 1");
  Kit.releaseKid(near);
  Kit.releaseKid(mid);
  Kit.releaseKid(far);
});

test("KitBridge.mapLook and lookKey wire all animal suits, wheelchair, and hearing aids", () => {
  const BRIDGE_SRC = fs.readFileSync(path.join(ROOT, "js/core/kit_bridge.js"), "utf8");
  const { win, Kit } = loadKitContext({ search: "?kit=0" });
  Kit.manifest = MANIFEST;
  Kit.palette = PALETTE;
  const ctx = vm.createContext(win);
  new vm.Script(BRIDGE_SRC, { filename: "js/core/kit_bridge.js" }).runInContext(ctx);
  const Bridge = win.SD.KitBridge;

  const suits = [
    ["cat", "hood_cat", "suit_cat"],
    ["dog", "hood_dog", "suit_dog"],
    ["penguin", "hood_penguin", "suit_penguin"],
    ["fox", "hood_fox", "suit_fox"],
    ["owl", "hood_owl", "suit_owl"],
    ["bear", "hood_bear", "suit_bear"],
    ["bunny", "hood_bunny", "suit_bunny"],
    ["snowman", "hood_snowman", "suit_snowman"]
  ];
  for (const [id, hood, body] of suits) {
    const spec = Bridge.mapLook({ suit: id, hat: "beanie" }, 0);
    assert.equal(spec.wear.head_top, hood, id + " hood mismatch");
    assert.equal(spec.wear.torso, body, id + " body mismatch");
  }

  const inclSpec = Bridge.mapLook({ suit: "fox", wheelchair: true, hearingAid: true }, 0);
  assert.equal(inclSpec.wear.head_top, "hood_fox");
  assert.equal(inclSpec.wear.torso, "suit_fox");
  assert.equal(inclSpec.wear.mobility, "dev_wheelchair");
  assert.equal(inclSpec.wear.ear_device, "dev_hearing_aid");

  // lookKey reacts to suit, suitVariant, wheelchair, and hearingAid changes
  const keys = [
    Bridge.lookKey({ suit: "none" }, 0),
    Bridge.lookKey({ suit: "cat", suitVariant: "default" }, 0),
    Bridge.lookKey({ suit: "cat", suitVariant: "calico" }, 0),
    Bridge.lookKey({ suit: "cat", suitVariant: "calico", wheelchair: true }, 0),
    Bridge.lookKey({ suit: "cat", suitVariant: "calico", wheelchair: true, hearingAid: true }, 0)
  ];
  assert.equal(new Set(keys).size, 5);
});

/* ---------- M9 Track 1: Complete 12-Piece Pixar Wardrobe (A-18, A-22..A-25) ---------- */
test("manifest ships all 12 M9 wardrobe GLBs (12/12 animal hoods, 4 iconic hats, 2 coats, 2 eyewear)", () => {
  const expectedM9 = [
    "hood_husky", "hood_cardinal", "hood_yeti", "hood_reindeer",
    "hat_tophat", "hat_elf", "hat_antlers", "hat_founder",
    "coat_cape", "coat_sweater",
    "dev_goggles", "dev_shades"
  ];
  for (const id of expectedM9) {
    assert.ok(MANIFEST.assets[id], "missing M9 asset in manifest: " + id);
    assert.equal(MANIFEST.assets[id].tris.length, 3, id + " must carry 3 LODs");
  }
  assert.equal(MANIFEST.assets.hat_founder.slot, "head_top");
  assert.equal(MANIFEST.assets.hat_founder.fit, "cap");
  assert.equal(MANIFEST.assets.hat_tophat.fit, "perch");
  assert.equal(MANIFEST.assets.hat_antlers.fit, "band");
  assert.equal(MANIFEST.assets.hat_elf.fit, "cap");
  assert.equal(MANIFEST.assets.coat_cape.class, "coat");
  assert.equal(MANIFEST.assets.coat_sweater.class, "coat");
  assert.equal(MANIFEST.assets.dev_goggles.slot, "eyes");
  assert.equal(MANIFEST.assets.dev_shades.slot, "eyes");
});

test("KitBridge wires all 12 M9 wearables with zero proxy fallbacks and Kit.kid keeps <= 3 draws near/mid and 1 far", async () => {
  const BRIDGE_SRC = fs.readFileSync(path.join(ROOT, "js/core/kit_bridge.js"), "utf8");
  const fetchImpl = (url) => Promise.resolve({
    ok: true,
    json: () => Promise.resolve(url.endsWith("manifest.json") ? MANIFEST : PALETTE)
  });
  const { win, Kit, THREE } = loadKitContext({ search: "?kit=1", fetchImpl });
  THREE.GLTFLoader._handler = (url, onLoad) => {
    const id = path.basename(url.split("?")[0], ".glb");
    const entry = MANIFEST.assets[id] || {};
    const isSkinned = id === "kid_body" || entry.class === "coat" || entry.class === "legwear";
    onLoad(makeFakePart(id, {
      THREE,
      skinned: isSkinned,
      shapes: id === "kid_head" ? ["v_bandK1", "x_smile"] : []
    }));
  };
  await Kit.load("assets/kit/");
  const ctx = vm.createContext(win);
  new vm.Script(BRIDGE_SRC, { filename: "js/core/kit_bridge.js" }).runInContext(ctx);
  const Bridge = win.SD.KitBridge;

  // All 12/12 animal suits map to their own true sculpted hood!
  for (const suit of ["cat", "dog", "penguin", "fox", "owl", "bear", "bunny", "snowman", "husky", "cardinal", "yeti", "reindeer"]) {
    const spec = Bridge.mapLook({ suit }, 0);
    assert.equal(spec.wear.head_top, "hood_" + suit, suit + " must map to hood_" + suit);
  }

  // Iconic coats, hats, and eyewear
  const founderCombo = Bridge.mapLook({ jacketStyle: "aurora_cape", hat: "founder", faceItem: "goggles" }, 0);
  assert.equal(founderCombo.wear.torso, "coat_aurora_cape");
  assert.equal(founderCombo.wear.head_top, "hat_founder");
  assert.equal(founderCombo.wear.eyes, "dev_goggles");

  const holidayCombo = Bridge.mapLook({ jacketStyle: "snowflake_sweater", hat: "elf", faceItem: "shades" }, 0);
  assert.equal(holidayCombo.wear.torso, "coat_sweater");
  assert.equal(holidayCombo.wear.head_top, "hat_elf");
  assert.equal(holidayCombo.wear.eyes, "dev_shades");

  assert.equal(Bridge.mapLook({ jacketStyle: "cape", hat: "tophat" }, 0).wear.torso, "coat_cape");
  assert.equal(Bridge.mapLook({ jacketStyle: "cape", hat: "tophat" }, 0).wear.head_top, "hat_tophat");
  assert.equal(Bridge.mapLook({ jacketStyle: "sweater", hat: "antlers" }, 0).wear.torso, "coat_sweater");
  assert.equal(Bridge.mapLook({ jacketStyle: "sweater", hat: "antlers" }, 0).wear.head_top, "hat_antlers");

  // Assemble the full Founder + Cape + Goggles showcase combo across LOD0/1/2
  const near = await Kit.kid({ band: "g23", lod: 0, wear: founderCombo.wear });
  const mid = await Kit.kid({ band: "k1", lod: 1, wear: founderCombo.wear });
  const far = await Kit.kid({ band: "g45", lod: 2, wear: founderCombo.wear });
  assert.ok(near.userData.meshes.length <= 3, "near draw calls must be <= 3");
  assert.ok(mid.userData.meshes.length <= 3, "mid draw calls must be <= 3");
  assert.equal(far.userData.meshes.length, 1, "far draw calls must be 1");
  Kit.releaseKid(near);
  Kit.releaseKid(mid);
  Kit.releaseKid(far);
});

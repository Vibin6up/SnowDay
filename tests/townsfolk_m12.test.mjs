/* Unit tests for M12 Pixar Teacher Avatar & 4 Storybook Clay Village Props (A-42). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LANDMARKS_SRC = fs.readFileSync(path.join(ROOT, "js/core/kit_landmarks.js"), "utf8");
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, "assets/kit/manifest.json"), "utf8"));

const NEW_ASSETS = {
  npc_teacher: "prop_small",
  prop_firepit: "prop_small",
  prop_lamp_post: "prop_small",
  prop_snow_arch: "building",
  prop_mailbox_yard: "prop_small"
};

function makeMockThree() {
  class Vec3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    setScalar(s) { this.x = s; this.y = s; this.z = s; return this; }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
    clone() { return new Vec3(this.x, this.y, this.z); }
  }
  class Quat {
    constructor(x = 0, y = 0, z = 0, w = 1) { this.x = x; this.y = y; this.z = z; this.w = w; }
  }
  class Euler {
    constructor() { this.x = 0; this.y = 0; this.z = 0; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  }
  class Object3D {
    constructor() {
      this.name = "";
      this.position = new Vec3();
      this.rotation = new Euler();
      this.quaternion = new Quat();
      this.scale = new Vec3(1, 1, 1);
      this.children = [];
      this.parent = null;
      this.userData = {};
      this.visible = true;
      this.matrixAutoUpdate = true;
    }
    add(c) { c.parent = this; this.children.push(c); return this; }
    remove(c) {
      const idx = this.children.indexOf(c);
      if (idx >= 0) this.children.splice(idx, 1);
      c.parent = null;
      return this;
    }
    updateMatrix() {}
    updateMatrixWorld() {}
  }
  class Group extends Object3D {}
  class BufferGeometry {
    constructor() { this.userData = { shared: true }; this.disposed = 0; }
    dispose() { this.disposed++; }
  }
  class Mesh extends Object3D {
    constructor(geometry, material) { super(); this.geometry = geometry; this.material = material; }
  }
  return { Vector3: Vec3, Quaternion: Quat, Euler, Object3D, Group, BufferGeometry, Mesh };
}

function makeFakeAsset(THREE, id) {
  const geo = new THREE.BufferGeometry();
  return {
    id,
    entry: MANIFEST.assets[id] || { id },
    lods: [
      { geometry: geo, position: new THREE.Vector3(), scale: new THREE.Vector3(1, 1, 1), shapes: [] },
      { geometry: geo, position: new THREE.Vector3(), scale: new THREE.Vector3(1, 1, 1), shapes: [] },
      { geometry: geo, position: new THREE.Vector3(), scale: new THREE.Vector3(1, 1, 1), shapes: [] }
    ],
    sockets: {}
  };
}

function loadKitLandmarks({ enabled = true } = {}) {
  const THREE = makeMockThree();
  const calls = { asset: [], material: [], releasedMats: 0 };
  const assetsById = {};
  const Kit = {
    enabled,
    manifest: MANIFEST,
    palette: { slots: [], presets: {} },
    shared: null,
    load: async () => Kit,
    asset: async (id) => {
      calls.asset.push(id);
      if (!assetsById[id]) assetsById[id] = makeFakeAsset(THREE, id);
      return assetsById[id];
    },
    material: (pal) => {
      const m = { uniforms: { pal: { value: pal } }, disposed: 0, dispose() { this.disposed++; } };
      calls.material.push(pal);
      return m;
    },
    releaseMaterial: (m) => {
      calls.releasedMats++;
      if (m && m.dispose) m.dispose();
    },
    instance: (asset, opt) => {
      const g = new THREE.Group();
      const mesh = new THREE.Mesh(asset.lods[opt.lod || 0].geometry, opt.material);
      g.add(mesh);
      g.userData = { asset, mesh };
      return g;
    }
  };
  const KitBridge = {
    ensureReady: async () => true,
    upgradeTownProps: () => {}
  };
  const win = { SD: { Kit, KitBridge }, THREE };
  win.window = win;
  vm.runInNewContext(LANDMARKS_SRC, win);
  return { Landmarks: win.SD.KitLandmarks, Kit, THREE, calls, assetsById };
}

test("manifest and assets/kit/ ship all 5 M12 Storybook Clay townsfolk & village prop GLBs within contract budgets", () => {
  const classes = MANIFEST.contract.classes;
  for (const [id, expectedClass] of Object.entries(NEW_ASSETS)) {
    const entry = MANIFEST.assets[id];
    assert.ok(entry, `manifest must include ${id}`);
    assert.equal(entry.class, expectedClass, `${id} class should be ${expectedClass}`);

    const glbPath = path.join(ROOT, "assets/kit", entry.file);
    assert.ok(fs.existsSync(glbPath), `missing GLB file on disk: ${glbPath}`);
    const stat = fs.statSync(glbPath);
    assert.equal(stat.size, entry.bytes, `${id} byte size should match manifest`);

    const budget = classes[expectedClass];
    assert.equal(entry.tris.length, 3, `${id} must provide 3 LODs`);
    assert.ok(entry.tris[0] > 0 && entry.tris[0] <= budget.tris[0], `${id} LOD0 tris ${entry.tris[0]} <= ${budget.tris[0]}`);
    assert.ok(entry.tris[1] > 0 && entry.tris[1] <= budget.tris[1], `${id} LOD1 tris ${entry.tris[1]} <= ${budget.tris[1]}`);
    assert.ok(entry.tris[2] > 0 && entry.tris[2] <= budget.tris[2], `${id} LOD2 tris ${entry.tris[2]} <= ${budget.tris[2]}`);
    assert.ok(entry.tris[1] <= entry.tris[0] * 0.62, `${id} LOD1 ratio must be <= 62% of LOD0`);
    assert.ok(entry.tris[2] <= entry.tris[0] * 0.30, `${id} LOD2 ratio must be <= 30% of LOD0`);
    assert.ok(entry.bytes <= budget.kb * 1024, `${id} bytes ${entry.bytes} <= ${budget.kb} KB`);

    // Grounded cleanly at y = 0 and within class size bound
    assert.ok(Math.abs(entry.lo[1]) <= 0.012, `${id} must stand on ground y = 0 (got lo[1]=${entry.lo[1]})`);
    const dims = [entry.hi[0] - entry.lo[0], entry.hi[1] - entry.lo[1], entry.hi[2] - entry.lo[2]];
    const maxDim = Math.max(...dims);
    assert.ok(maxDim <= budget.size, `${id} max dimension ${maxDim.toFixed(3)} <= ${budget.size}`);
  }
});

test("npc_teacher has unmistakable adult height (~2.15-2.25u) taller than students and fits prop_small", () => {
  const teacher = MANIFEST.assets.npc_teacher;
  assert.ok(teacher, "npc_teacher must be present in manifest");
  const height = teacher.hi[1] - teacher.lo[1];
  const g23Height = MANIFEST.contract.bands.g23.height;
  const g45Height = MANIFEST.contract.bands.g45.height;

  assert.ok(height >= 2.15 && height <= 2.25, `npc_teacher height ${height.toFixed(3)}u must be within 2.15-2.25u`);
  assert.ok(height > g45Height, `npc_teacher (${height.toFixed(3)}u) must stand taller than grade 4-5 students (${g45Height}u)`);
  assert.ok(height / g23Height >= 1.15, `npc_teacher height ratio vs grade 2-3 (${(height / g23Height).toFixed(2)}x) must be >= 1.15x`);
  assert.equal(teacher.class, "prop_small");
  assert.ok(teacher.sockets.includes("top"), "npc_teacher should expose top socket");
});

test("kit_landmarks.js exports buildTeacherAvatar & buildVillageProp, strictly ?kit=1 gated with zero pilot side effects", async () => {
  assert.doesNotMatch(LANDMARKS_SRC, /^\s*(import|export)\s/m, "kit_landmarks.js must remain a classic script");

  const off = loadKitLandmarks({ enabled: false });
  assert.equal(typeof off.Landmarks.buildTeacherAvatar, "function");
  assert.equal(typeof off.Landmarks.buildVillageProp, "function");
  assert.equal(await off.Landmarks.buildTeacherAvatar(), null);
  for (const kind of ["firepit", "lamp_post", "snow_arch", "mailbox_yard", "prop_firepit"]) {
    assert.equal(await off.Landmarks.buildVillageProp(kind), null);
  }
  assert.equal(off.calls.asset.length, 0, "pilot mode (?kit=0) must perform zero asset loads");
  assert.equal(off.calls.material.length, 0, "pilot mode (?kit=0) must allocate zero kit materials");
});

test("buildTeacherAvatar & buildVillageProp build instances with custom options and release materials without disposing shared geometry", async () => {
  const { Landmarks, Kit, THREE, calls, assetsById } = loadKitLandmarks({ enabled: true });
  const scene = new THREE.Group();

  const teacher = await Landmarks.buildTeacherAvatar({
    position: [2.5, 0, -1.0],
    rotationY: 0.4,
    scale: 1.05,
    palette: { main: "#8A3E52" }
  });
  assert.ok(teacher, "buildTeacherAvatar must resolve a group when ?kit=1 is active");
  assert.equal(teacher.name, "sd_kit_npc_teacher");
  assert.equal(teacher.userData.kitTeacher, true);
  assert.equal(teacher.userData.assetId, "npc_teacher");
  assert.equal(teacher.position.x, 2.5);
  assert.equal(teacher.rotation.y, 0.4);
  assert.equal(teacher.scale.x, 1.05);
  assert.equal(teacher.userData.material.uniforms.pal.value.main, "#8A3E52");
  scene.add(teacher);

  const propKinds = [
    ["firepit", "prop_firepit"],
    ["lamp_post", "prop_lamp_post"],
    ["prop_snow_arch", "prop_snow_arch"],
    ["mailbox_yard", "prop_mailbox_yard"]
  ];
  const built = [teacher];
  for (const [kind, assetId] of propKinds) {
    const p = await Landmarks.buildVillageProp(kind, { position: [0, 0, 1] });
    assert.ok(p, `buildVillageProp(${kind}) must resolve a group`);
    assert.equal(p.userData.kitVillageProp, true);
    assert.equal(p.userData.assetId, assetId);
    scene.add(p);
    built.push(p);
  }

  // Unknown kind and missing manifest asset fail gracefully to null
  assert.equal(await Landmarks.buildVillageProp("unknown_prop"), null);
  const savedManifest = Kit.manifest;
  Kit.manifest = Object.assign({}, savedManifest, { assets: {} });
  assert.equal(await Landmarks.buildTeacherAvatar(), null);
  assert.equal(await Landmarks.buildVillageProp("firepit"), null);
  Kit.manifest = savedManifest;

  // Release every instance cleanly: per-instance materials disposed, shared geometries untouched
  for (const obj of built) {
    Landmarks.releaseObject(obj);
    assert.equal(obj.parent, null);
  }
  assert.equal(calls.releasedMats, built.length, "each built instance must release its per-instance material");
  for (const id of Object.keys(NEW_ASSETS)) {
    assert.equal(assetsById[id].lods[0].geometry.disposed, 0, `shared geometry for ${id} must NEVER be disposed`);
  }
});

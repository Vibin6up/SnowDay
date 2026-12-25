/* Unit tests for js/core/kit_landmarks.js (M6/M7 — 100% Pixar Town buildings, tree, sleigh & 5/5 rides). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LANDMARKS_SRC = fs.readFileSync(path.join(ROOT, "js/core/kit_landmarks.js"), "utf8");
const INDEX_HTML = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const RIDES_SRC = fs.readFileSync(path.join(ROOT, "js/core/rides.js"), "utf8");
const TOWN_SRC = fs.readFileSync(path.join(ROOT, "js/core/town.js"), "utf8");
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, "assets/kit/manifest.json"), "utf8"));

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

function loadKitLandmarks({ enabled = true, bridgeWrap = true } = {}) {
  const THREE = makeMockThree();
  const calls = { asset: [], material: [], releasedMats: 0, prevProps: 0 };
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
      const mesh = new THREE.Mesh(asset.lods[0].geometry, opt.material);
      g.add(mesh);
      g.userData = { asset, mesh };
      return g;
    }
  };
  const KitBridge = bridgeWrap ? {
    ensureReady: async () => true,
    upgradeTownProps: () => { calls.prevProps++; }
  } : null;
  const Rides = {
    getPaint: (id) => {
      if (id === "teal") return { id: "teal", body: 0x17b8c9, hi: 0x6be8f2, trim: 0xffd23f };
      return { id: "gold", body: 0xa6101e, hi: 0xd92234, trim: 0xffcf40 };
    }
  };

  const win = { SD: { Kit, KitBridge, Rides }, THREE };
  win.window = win;
  vm.runInNewContext(LANDMARKS_SRC, win);
  return { Landmarks: win.SD.KitLandmarks, Kit, KitBridge, THREE, calls, assetsById };
}

test("manifest includes all 17 Pixar landmark, tree, sleigh, Santa, and 5/5 ride GLB assets within budget", () => {
  const expected = {
    lodge_exterior: "building",
    stall_cocoa: "building",
    stall_bakery: "building",
    hut_fishing: "building",
    arch_snowball: "building",
    cabin_studio: "building",
    cabin_workshop: "building",
    cabin_sled: "building",
    prop_gazebo: "building",
    prop_sleigh: "prop_small",
    npc_santa: "prop_small",
    tree_neighborhood: "tree",
    ride_sled: "ride",
    ride_skis: "ride",
    ride_snowboard: "ride",
    ride_snowmobile: "ride",
    ride_reindeer: "ride"
  };
  for (const [id, cls] of Object.entries(expected)) {
    const entry = MANIFEST.assets[id];
    assert.ok(entry, `manifest must contain ${id}`);
    assert.equal(entry.class, cls, `${id} class should be ${cls}`);
    assert.equal(entry.tris.length, 3, `${id} must have 3 LODs`);
    assert.ok(entry.tris[0] > 0 && entry.tris[1] <= entry.tris[0] * 0.62 && entry.tris[2] <= entry.tris[0] * 0.30,
      `${id} LOD ratios must obey contract (${entry.tris})`);
  }
});

test("index.html loads kit_landmarks.js right after kit_world.js, rides.js & town.js hook it gently", () => {
  const iWorld = INDEX_HTML.indexOf('src="js/core/kit_world.js"');
  const iLand = INDEX_HTML.indexOf('src="js/core/kit_landmarks.js"');
  const iRides = INDEX_HTML.indexOf('src="js/core/rides.js"');
  assert.ok(iWorld > 0 && iLand > iWorld && iRides > iLand, "script order must be kit_world -> kit_landmarks -> rides");
  assert.match(RIDES_SRC, /SD\.Kit && SD\.Kit\.enabled && SD\.KitLandmarks && typeof SD\.KitLandmarks\.buildRide === "function"/);
  assert.match(RIDES_SRC, /Rides\.applyReindeerHover\s*=\s*function/);
  assert.match(TOWN_SRC, /SD\.KitLandmarks\.upgradeNeighborhoodTree/);
  assert.match(TOWN_SRC, /SD\.Kit && SD\.Kit\.enabled && SD\.KitLandmarks && typeof SD\.KitLandmarks\.buildSantaSleigh === "function"/);
});

test("KitLandmarks is completely inert when SD.Kit.enabled is false", async () => {
  const { Landmarks, THREE, calls } = loadKitLandmarks({ enabled: false });
  const root = new THREE.Group();
  root.parent = new THREE.Group();
  const procTree = new THREE.Mesh(new THREE.BufferGeometry(), {});
  assert.equal(await Landmarks.upgradeTownLandmarks(root), false);
  assert.equal(await Landmarks.upgradeNeighborhoodTree(root, procTree, []), false);
  assert.equal(procTree.visible, true);
  assert.equal(await Landmarks.buildSleigh(), null);
  assert.equal(await Landmarks.buildSantaSleigh(), null);
  assert.equal(Landmarks.buildRide("sled"), null);
  assert.equal(Landmarks.buildRide("skis"), null);
  assert.equal(Landmarks.buildRide("snowboard"), null);
  assert.equal(Landmarks.buildRide("snowmobile", { paint: "teal" }), null);
  assert.equal(Landmarks.buildRide("reindeer"), null);
  assert.equal(calls.asset.length, 0);
  assert.equal(root.children.length, 0);
});

test("KitLandmarks mounts all 10 Town landmarks in <= 10 draw calls and releases cleanly", async () => {
  const { Landmarks, KitBridge, THREE, calls, assetsById } = loadKitLandmarks({ enabled: true });
  const scene = new THREE.Group();
  const root = new THREE.Group();
  scene.add(root);

  KitBridge.upgradeTownProps(root, { x: 4, z: 4 }, { x: 0, z: -51.5 });
  await new Promise((r) => setTimeout(r, 25));
  assert.equal(calls.prevProps, 1, "previous upgradeTownProps wrapper must still run");
  assert.equal(root.children.length, 10, "10 sculpted landmarks = 10 draw calls total");
  const names = root.children.map((c) => c.name).sort();
  assert.deepEqual(names, [
    "sd_kit_arch_snowball",
    "sd_kit_cabin_sled",
    "sd_kit_cabin_studio",
    "sd_kit_cabin_workshop",
    "sd_kit_hut_fishing",
    "sd_kit_lodge_exterior",
    "sd_kit_prop_gazebo",
    "sd_kit_prop_sleigh",
    "sd_kit_stall_bakery",
    "sd_kit_stall_cocoa"
  ]);

  const lodgeMesh = root.children.find((c) => c.name === "sd_kit_lodge_exterior");
  const sharedGeo = assetsById.lodge_exterior.lods[0].geometry;
  Landmarks.releaseObject(lodgeMesh);
  assert.equal(calls.releasedMats, 1, "per-instance material released");
  assert.equal(sharedGeo.disposed, 0, "shared kit geometry must NEVER be disposed");
});

test("KitLandmarks.upgradeNeighborhoodTree swaps in sculpted spruce and preserves bulbs/star", async () => {
  const { Landmarks, THREE, assetsById } = loadKitLandmarks({ enabled: true });
  const treeGroup = new THREE.Group();
  const procTree = new THREE.Mesh(new THREE.BufferGeometry(), {});
  treeGroup.add(procTree);
  const kitRefs = [];

  const ok = await Landmarks.upgradeNeighborhoodTree(treeGroup, procTree, kitRefs);
  assert.equal(ok, true);
  assert.equal(procTree.visible, false, "procedural tree mesh must be hidden once Pixar spruce mounts");
  assert.equal(kitRefs.length, 1);
  assert.equal(kitRefs[0].name, "sd_kit_tree_neighborhood");
  assert.equal(kitRefs[0].userData.assetId, "tree_neighborhood");
  assert.equal(assetsById.tree_neighborhood.lods[0].geometry.disposed, 0);
});

test("KitLandmarks.buildRide builds all 5/5 sculpted rides including reindeer with paint & hover charm", async () => {
  const { Landmarks, THREE } = loadKitLandmarks({ enabled: true });
  await Landmarks.preloadRides();

  // Unsupported rides fall back cleanly to rides.js
  assert.equal(Landmarks.buildRide("boots"), null);
  assert.equal(Landmarks.buildRide("skates"), null);

  // Supported sculpted rides return synchronous { root, h, shadow, isKit }
  const sled = Landmarks.buildRide("sled");
  assert.ok(sled && sled.isKit && sled.root.length === 1);
  assert.equal(sled.root[0].userData.ready, true);
  assert.equal(sled.root[0].userData.assetId, "ride_sled");

  const poleObj = new THREE.Group();
  const skis = Landmarks.buildRide("skis", { makePoles: () => poleObj });
  assert.ok(skis && skis.isKit && skis.poles === poleObj);
  assert.equal(skis.root[0].userData.assetId, "ride_skis");

  const board = Landmarks.buildRide("snowboard");
  assert.ok(board && board.isKit && board.root[0].userData.assetId === "ride_snowboard");

  const mobile = Landmarks.buildRide("snowmobile", { paint: "teal" });
  assert.ok(mobile && mobile.isKit && mobile.root[0].userData.assetId === "ride_snowmobile");
  assert.equal(mobile.root[0].userData.material.uniforms.pal.value.main, "#17b8c9");
  assert.equal(mobile.root[0].userData.material.uniforms.pal.value.trim, "#ffd23f");

  const reindeer = Landmarks.buildRide("reindeer");
  assert.ok(reindeer && reindeer.isKit && reindeer.root.length === 1);
  assert.equal(reindeer.root[0].userData.ready, true);
  assert.equal(reindeer.root[0].userData.assetId, "ride_reindeer");
  assert.equal(reindeer.h, 0.50);
  assert.deepEqual(Array.from(reindeer.shadow), [2.2, 3.6]);

  // Verify rides.js flying-glide hover charm math
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const win = {
    SD: { U: { clamp }, E: {}, Kid: {}, Kit: { enabled: true }, KitLandmarks: Landmarks },
    THREE
  };
  win.window = win;
  vm.runInNewContext(RIDES_SRC, win);
  const built = win.SD.Rides.build("reindeer");
  assert.ok(built && built.isKit && built.root[0].userData.mesh);
  const idleH = win.SD.Rides.applyReindeerHover(built.root[0], 0.0, 1.0);
  assert.equal(idleH.glide, 0);
  assert.equal(idleH.lift, 0);
  const fastH = win.SD.Rides.applyReindeerHover(built.root[0], 14.0, 0.3);
  assert.equal(fastH.glide, 1);
  assert.ok(fastH.lift > 0.1, `expected flying hover lift > 0.1 when fast, got ${fastH.lift}`);
  assert.ok(fastH.pitch < 0, `expected slight upward/soar tilt when fast, got ${fastH.pitch}`);
});

test("KitLandmarks.buildSantaSleigh combines prop_sleigh + waving npc_santa, falls back safely, and releases leak-free", async () => {
  const { Landmarks, Kit, THREE, calls, assetsById } = loadKitLandmarks({ enabled: true });
  const scene = new THREE.Group();

  const grp = await Landmarks.buildSantaSleigh({ scale: 1.38 });
  assert.ok(grp, "buildSantaSleigh should resolve a combined THREE.Group");
  assert.equal(grp.name, "sd_kit_santa_sleigh");
  assert.equal(grp.scale.x, 1.38);
  assert.equal(grp.userData.kitSantaSleigh, true);
  assert.deepEqual(Array.from(grp.userData.assetIds), ["prop_sleigh", "npc_santa"]);
  assert.equal(grp.children.length, 2, "must contain sleigh hull + Santa holder");
  assert.equal(grp.children[0].name, "sd_kit_santa_sleigh_hull");
  assert.equal(grp.children[1].name, "sd_kit_npc_santa_holder");
  assert.equal(grp.children[1].children[0].name, "sd_kit_npc_santa");
  assert.ok(grp.userData.santa === grp.children[1]);
  assert.equal(grp.userData.materials.length, 2);

  scene.add(grp);
  Landmarks.releaseObject(grp);
  assert.equal(grp.parent, null, "releaseObject must detach from parent");
  assert.equal(calls.releasedMats, 2, "both sleigh and Santa per-instance materials must be released");
  assert.equal(assetsById.prop_sleigh.lods[0].geometry.disposed, 0, "shared prop_sleigh geometry must NEVER be disposed");
  assert.equal(assetsById.npc_santa.lods[0].geometry.disposed, 0, "shared npc_santa geometry must NEVER be disposed");

  // Missing asset fallback safety
  const savedSanta = Kit.manifest.assets.npc_santa;
  const patchedAssets = Object.assign({}, Kit.manifest.assets);
  delete patchedAssets.npc_santa;
  const savedManifest = Kit.manifest;
  Kit.manifest = Object.assign({}, savedManifest, { assets: patchedAssets });
  const missing = await Landmarks.buildSantaSleigh();
  assert.equal(missing, null, "must return null cleanly when npc_santa is absent from manifest");
  Kit.manifest = savedManifest;
  assert.ok(savedSanta);
});

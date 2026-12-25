/* Unit tests for js/core/kit_games.js (M7 Track 2 — Pixar Mini-Games Rollout: A-40, A-41, G-56). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const KIT_GAMES_SRC = fs.readFileSync(path.join(ROOT, "js/core/kit_games.js"), "utf8");
const INDEX_HTML = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, "assets/kit/manifest.json"), "utf8"));

const GAME_FILES = [
  "js/games/sled.js",
  "js/games/delivery.js",
  "js/games/skating.js",
  "js/games/fishing.js",
  "js/games/bakery.js",
  "js/games/studio.js",
  "js/games/snowball_view.js"
];

function makeMockThree() {
  class Vec3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    setScalar(s) { this.x = s; this.y = s; this.z = s; return this; }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  }
  class Quat {
    constructor(x = 0, y = 0, z = 0, w = 1) { this.x = x; this.y = y; this.z = z; this.w = w; }
    setFromEuler(e) { this.x = e.x; this.y = e.y; this.z = e.z; this.w = 1; return this; }
  }
  class Euler {
    constructor() { this.x = 0; this.y = 0; this.z = 0; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  }
  class Matrix4 {
    constructor() { this.elements = new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]); }
    compose(p, q, s) {
      this.elements[0] = s.x; this.elements[5] = s.y; this.elements[10] = s.z;
      this.elements[12] = p.x; this.elements[13] = p.y; this.elements[14] = p.z;
      return this;
    }
    multiply(m) {
      this.elements[12] += m.elements[12];
      this.elements[13] += m.elements[13];
      this.elements[14] += m.elements[14];
      return this;
    }
    clone() {
      const o = new Matrix4();
      o.elements.set(this.elements);
      return o;
    }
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
      this.frustumCulled = true;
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
    constructor(lod = 0) { this.lod = lod; this.userData = { shared: true }; this.disposed = 0; }
    dispose() { this.disposed++; }
  }
  class Mesh extends Object3D {
    constructor(geometry, material) { super(); this.geometry = geometry; this.material = material; }
  }
  class InstancedMesh extends Mesh {
    constructor(geometry, material, count) {
      super(geometry, material);
      this.isInstancedMesh = true;
      this.count = count;
      this.matrices = new Array(count).fill(null);
      this.instanceMatrix = { needsUpdate: false };
      this.instDisposed = 0;
    }
    setMatrixAt(i, m) { this.matrices[i] = m.clone(); }
    dispose() { this.instDisposed++; }
  }
  return { Vector3: Vec3, Quaternion: Quat, Euler, Matrix4, Object3D, Group, BufferGeometry, Mesh, InstancedMesh };
}

function makeFakeAsset(THREE, id) {
  return {
    id,
    entry: MANIFEST.assets[id] || { id },
    lods: [0, 1, 2].map((l) => ({
      geometry: new THREE.BufferGeometry(l),
      position: new THREE.Vector3(0, 0.05 * l, 0),
      scale: new THREE.Vector3(1, 1, 1),
      shapes: []
    })),
    sockets: {}
  };
}

function loadKitGames({ enabled = true, withNativePets = false, equippedPet = "fox", reduceMotion = false } = {}) {
  const THREE = makeMockThree();
  const calls = {
    asset: [],
    material: [],
    releasedMats: 0,
    buildRide: [],
    releasedRides: 0,
    attachPet: 0,
    updatePet: 0,
    detachPet: 0,
    petLifeCreated: 0,
    petLifeCelebrate: []
  };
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
    }
  };
  const KitBridge = { ensureReady: async () => true };
  const KitWorld = {
    PET_ASSETS: { fox: "pet_fox", penguin: "pet_penguin", husky: "pet_husky", owl: "pet_owl" },
    attachPet(pet) {
      calls.attachPet++;
      pet._kitWorld = { grp: new THREE.Group(), shadow: new THREE.Mesh(new THREE.BufferGeometry(), {}), species: pet.species };
    },
    updatePet(pet) { calls.updatePet++; },
    detachPet(pet) { calls.detachPet++; pet._kitWorld = null; }
  };
  const PetLife = {
    create(opts) {
      calls.petLifeCreated++;
      const pose = { state: "quirk", bounceY: 0.04, headYaw: 0.1, scaleX: 1, scaleY: 1 };
      return {
        species: opts.species,
        update() { return pose; },
        celebrate(k) { calls.petLifeCelebrate.push(k); pose.state = "celebrate"; }
      };
    }
  };
  const KitLandmarks = {
    buildRide(kind, opts) {
      calls.buildRide.push({ kind, opts });
      if (kind !== "sled" && kind !== "snowmobile" && kind !== "skis" && kind !== "snowboard") return null;
      const g = new THREE.Group();
      g.name = "sd_kit_ride_" + kind;
      return { root: [g], h: 0.24, shadow: [1.4, 2.2], isKit: true };
    },
    releaseObject(obj) {
      calls.releasedRides++;
      if (obj && obj.parent) obj.parent.remove(obj);
    }
  };
  const Pets = withNativePets ? {
    Pet: class MockPet {
      constructor(species, opts) {
        this.species = species;
        this.variant = opts.variant || "arctic";
        this.gender = opts.gender || "girl";
        this.root = new THREE.Group();
        this.body = new THREE.Group();
        this.root.add(this.body);
        if (opts.parent) opts.parent.add(this.root);
        this.reacts = [];
        this.updates = 0;
        this.disposed = 0;
        KitWorld.attachPet(this);
      }
      place(x, z, ry) { this.root.position.set(x, 0, z); this.root.rotation.y = ry; }
      react(k) { this.reacts.push(k); }
      update(dt) { this.updates++; KitWorld.updatePet(this, dt); }
      dispose() { this.disposed++; KitWorld.detachPet(this); if (this.root.parent) this.root.parent.remove(this.root); }
    }
  } : undefined;

  const save = {
    player: { equip: { pet: equippedPet, petVariants: { fox: "red" }, petGenders: { fox: "boy" } } },
    petVariantOf: (sp) => (sp === "fox" ? "red" : "classic"),
    petGenderOf: (sp) => (sp === "fox" ? "boy" : "girl")
  };
  const E = { reduceMotion };
  const win = { SD: { Kit, KitBridge, KitWorld, PetLife, KitLandmarks, Pets, save, E }, THREE };
  win.window = win;
  vm.runInNewContext(KIT_GAMES_SRC, win);
  return { KitGames: win.SD.KitGames, THREE, calls, assetsById, win };
}

test("index.html loads kit_games.js right after kit_landmarks.js and all 7 games gate behind ?kit=1", () => {
  const iLand = INDEX_HTML.indexOf('src="js/core/kit_landmarks.js"');
  const iGames = INDEX_HTML.indexOf('src="js/core/kit_games.js"');
  const iDeco = INDEX_HTML.indexOf('src="js/core/home_decorate.js"');
  assert.ok(iLand > 0 && iGames > iLand && iDeco > iGames, "script order must be kit_landmarks -> kit_games -> home_decorate");

  for (const rel of GAME_FILES) {
    const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.match(src, /SD\.Kit && SD\.Kit\.enabled && SD\.KitGames/, `${rel} must strictly gate behind SD.Kit.enabled && SD.KitGames`);
    assert.match(src, /SD\.KitGames\.disposeAll/, `${rel} must clean up KitGames handles on exit/destroy`);
  }
});

test("SD.KitGames is completely inert when SD.Kit.enabled is false (pilot / untouched)", async () => {
  const { KitGames, THREE, calls } = loadKitGames({ enabled: false });
  const scene = new THREE.Group();
  assert.equal(KitGames.isEnabled(), false);
  assert.equal(KitGames.mountPineForest(scene, [[-5, -5, 1.2], [5, -5, 1.1]]), null);
  assert.equal(KitGames.mountProp(scene, "hut_fishing", { x: -7, z: -6 }), null);
  assert.equal(KitGames.mountProp(scene, "prop_lantern", [{ x: 1, z: 1 }]), null);
  assert.equal(KitGames.mountCompanionPet(scene, { x: 2, z: 3 }), null);
  assert.equal(KitGames.mountRide("sled"), null);
  assert.equal(KitGames.mountRide("snowmobile"), null);
  assert.equal(scene.children.length, 0);
  assert.equal(calls.asset.length, 0);
  assert.equal(calls.attachPet, 0);
  assert.equal(calls.buildRide.length, 0);
});

test("mountPineForest mounts 1-draw LOD1 InstancedMesh, updates dynamically, and disposes safely", async () => {
  const { KitGames, THREE, calls, assetsById } = loadKitGames({ enabled: true });
  const scene = new THREE.Group();

  const h = KitGames.mountPineForest(scene, [[-10, -8, 1.2], [10, -8, 1.4]], { count: 4, dynamic: true });
  assert.ok(h, "handle returned synchronously");
  // Dynamic setInstance BEFORE async load resolves must persist into buffer
  h.setInstance(2, 5, 1.5, -12, 0.4, 1.1);
  h.setHidden(3);

  const im = await h.ready;
  assert.ok(im && im.isInstancedMesh, "mounted a single InstancedMesh");
  assert.equal(scene.children.length, 1, "1 draw call for the whole pine forest");
  assert.equal(im.geometry.lod, 1, "uses LOD1 tree_pine geometry by default");
  assert.equal(im.count, 4);
  assert.ok(Math.abs(im.matrices[2].elements[12] - 5) < 1e-4, "buffered x applied on mount");
  assert.ok(im.matrices[3].elements[13] < -9000, "hidden slot placed offscreen");

  // Live per-frame update after mount
  h.setInstance(0, -14, 2.0, -20, 1.2, 1.3);
  h.commit();
  assert.equal(im.instanceMatrix.needsUpdate, true);
  assert.ok(Math.abs(im.matrices[0].elements[12] - (-14)) < 1e-4);

  const sharedGeo = assetsById.tree_pine.lods[1].geometry;
  h.dispose();
  assert.equal(scene.children.length, 0, "mesh removed on dispose");
  assert.equal(im.instDisposed, 1, "InstancedMesh instance buffer freed");
  assert.equal(calls.releasedMats, 1, "kit material released");
  assert.equal(sharedGeo.disposed, 0, "shared tree_pine geometry NEVER disposed");
});

test("mountPineForest aborts cleanly when disposed before async asset resolves", async () => {
  const { KitGames, THREE, calls } = loadKitGames({ enabled: true });
  const scene = new THREE.Group();
  const h = KitGames.mountPineForest(scene, [[0, -5, 1]]);
  h.dispose();
  const im = await h.ready;
  assert.equal(im, null);
  assert.equal(scene.children.length, 0);
  assert.equal(calls.material.length, 0);
});

test("mountProp mounts single props (hut_fishing, arch_snowball) and instanced props (prop_lantern, prop_bench, prop_giftbox)", async () => {
  const { KitGames, THREE, calls, assetsById } = loadKitGames({ enabled: true });
  const scene = new THREE.Group();

  const hut = KitGames.mountProp(scene, "hut_fishing", { x: -7, y: 0, z: -6.4, ry: 0.55, scale: 1.18 });
  const arch = KitGames.mountProp(scene, "arch_snowball", { x: 0, y: 0, z: -12, ry: 0, scale: 1.24 });
  const lanterns = KitGames.mountProp(scene, "prop_lantern", {
    instances: [{ x: -4, y: 0.34, z: 1.5 }, { x: 4, y: 0.34, z: 1.5 }]
  });
  const benches = KitGames.mountProp(scene, "prop_bench", {
    instances: [{ x: -14.9, z: -2.5, ry: 1.57 }, { x: 14.9, z: -2.5, ry: -1.57 }]
  });
  const gifts = KitGames.mountProp(scene, "prop_giftbox", { count: 3, dynamic: true });
  gifts.setInstance(0, 1, 1.06, 0.4, 0.2, 0.7);
  gifts.setHidden(2);

  const [hutM, archM, lanM, benM, giftM] = await Promise.all([hut.ready, arch.ready, lanterns.ready, benches.ready, gifts.ready]);
  assert.ok(hutM && archM && lanM && benM && giftM);
  assert.equal(scene.children.length, 5, "5 total draw calls for all mounted props");
  assert.equal(lanM.isInstancedMesh, true);
  assert.equal(lanM.count, 2);
  assert.equal(benM.isInstancedMesh, true);
  assert.equal(benM.count, 2);
  assert.equal(giftM.isInstancedMesh, true);
  assert.equal(giftM.count, 3);

  const sharedGeos = [
    assetsById.hut_fishing.lods[0].geometry,
    assetsById.arch_snowball.lods[0].geometry,
    assetsById.prop_lantern.lods[1].geometry,
    assetsById.prop_bench.lods[1].geometry,
    assetsById.prop_giftbox.lods[0].geometry
  ];
  KitGames.disposeAll([hut, arch, lanterns, benches, gifts]);
  assert.equal(scene.children.length, 0);
  assert.equal(calls.releasedMats, 5);
  for (const g of sharedGeos) assert.equal(g.disposed, 0, "shared prop geometry NEVER disposed");
});

test("mountCompanionPet no-ops gracefully when pet === 'none' and animates/celebrates/bounces when equipped", () => {
  // 1) pet === "none" -> graceful null
  const noneCtx = loadKitGames({ enabled: true, equippedPet: "none" });
  const sceneNone = new noneCtx.THREE.Group();
  assert.equal(noneCtx.KitGames.mountCompanionPet(sceneNone, { x: 2, z: 3 }), null);
  assert.equal(sceneNone.children.length, 0);

  // 2) equipped pet with SD.Pets.Pet + SD.PetLife + beat bounce + celebrate
  const nativeCtx = loadKitGames({ enabled: true, withNativePets: true, equippedPet: "fox" });
  const sceneNative = new nativeCtx.THREE.Group();
  const petH = nativeCtx.KitGames.mountCompanionPet(sceneNative, { x: -0.25, y: 0.34, z: 0.85, ry: 0.14, scale: 1.08 });
  assert.ok(petH);
  assert.equal(petH.species, "fox");
  assert.equal(petH.variant, "red");
  assert.equal(petH.gender, "boy");
  assert.equal(nativeCtx.calls.attachPet, 1);
  assert.equal(nativeCtx.calls.petLifeCreated, 1);

  petH.pulseBeat(1.0);
  petH.update(0.016);
  assert.ok(petH.root.position.y > 0.34, "companion pet bounces above stage height on beat");

  petH.celebrate("right_answer");
  assert.deepEqual(nativeCtx.calls.petLifeCelebrate, ["right_answer"]);
  assert.deepEqual(petH.pet.reacts, ["cheer"]);
  petH.update(0.016);
  assert.equal(petH.pet.updates, 2);

  petH.dispose();
  assert.equal(nativeCtx.calls.detachPet, 1);
  assert.equal(sceneNative.children.length, 0);

  // 3) Fallback lightweight host (without SD.Pets) still wires SD.KitWorld + SD.PetLife cleanly
  const fbCtx = loadKitGames({ enabled: true, withNativePets: false, equippedPet: "penguin" });
  const sceneFb = new fbCtx.THREE.Group();
  const fbPet = fbCtx.KitGames.mountCompanionPet(sceneFb, { x: 2.3, y: 0.03, z: 3.1 });
  assert.ok(fbPet && fbPet.species === "penguin");
  assert.equal(fbCtx.calls.attachPet, 1);
  fbPet.update(0.016);
  assert.equal(fbCtx.calls.updatePet, 1);
  fbPet.dispose();
  assert.equal(fbCtx.calls.detachPet, 1);
  assert.equal(sceneFb.children.length, 0);
});

test("mountRide and releaseRide delegate safely to SD.KitLandmarks", () => {
  const { KitGames, calls } = loadKitGames({ enabled: true });
  const sled = KitGames.mountRide("sled", { lod: 0 });
  assert.ok(sled && sled.isKit);
  const mobile = KitGames.mountRide("snowmobile", { paint: "teal" });
  assert.ok(mobile && mobile.isKit);
  assert.equal(KitGames.mountRide("reindeer"), null);
  assert.equal(calls.buildRide.length, 3);

  KitGames.releaseRide(sled);
  KitGames.releaseRide(mobile);
  assert.equal(calls.releasedRides, 2);
});

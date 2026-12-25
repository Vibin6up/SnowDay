/* Unit tests for js/core/kit_world.js (M5 World — Pixar pets, village props, themed homes). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WORLD_SRC = fs.readFileSync(path.join(ROOT, "js/core/kit_world.js"), "utf8");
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
    setFromEuler() { return this; }
    setFromAxisAngle() { return this; }
  }
  class Euler {
    constructor() { this.x = 0; this.y = 0; this.z = 0; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  }
  class Matrix4 {
    compose() { return this; }
    multiply() { return this; }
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
  class BufferAttribute {
    constructor(array, itemSize, normalized = false) {
      this.array = array; this.itemSize = itemSize; this.normalized = normalized;
    }
  }
  class BufferGeometry {
    constructor() {
      this.attributes = {}; this.index = null; this.userData = {}; this.disposed = 0;
    }
    setAttribute(k, v) { this.attributes[k] = v; return this; }
    setIndex(v) { this.index = v; return this; }
    computeBoundingSphere() {}
    dispose() { this.disposed++; }
  }
  class Mesh extends Object3D {
    constructor(geometry, material) { super(); this.geometry = geometry; this.material = material; }
  }
  class InstancedMesh extends Mesh {
    constructor(geometry, material, count) {
      super(geometry, material);
      this.count = count;
      this.matrices = new Array(count);
      this.instanceMatrix = { needsUpdate: false };
    }
    setMatrixAt(i, m) { this.matrices[i] = m; }
  }
  return { Vector3: Vec3, Quaternion: Quat, Euler, Matrix4, Object3D, Group, BufferAttribute, BufferGeometry, Mesh, InstancedMesh };
}

function makeFakeAsset(THREE, id, entry) {
  const geo = new THREE.BufferGeometry();
  geo.userData.shared = true;
  return {
    id,
    entry: entry || MANIFEST.assets[id] || { id },
    lods: [
      { geometry: geo, position: new THREE.Vector3(), scale: new THREE.Vector3(1, 1, 1), shapes: [] },
      { geometry: geo, position: new THREE.Vector3(), scale: new THREE.Vector3(1, 1, 1), shapes: [] },
      { geometry: geo, position: new THREE.Vector3(), scale: new THREE.Vector3(1, 1, 1), shapes: [] }
    ],
    sockets: { door: { position: new THREE.Vector3(0, 0.3, 2.5) } }
  };
}

function loadKitWorld({ enabled = true, bridgeWrap = true } = {}) {
  const THREE = makeMockThree();
  const calls = { asset: [], material: 0, releasedMats: 0, origProps: 0 };
  const assetsById = {};
  const Kit = {
    enabled,
    manifest: MANIFEST,
    palette: { slots: [], presets: {} },
    shared: null,
    load: async () => Kit,
    asset: async (id) => {
      calls.asset.push(id);
      if (!assetsById[id]) assetsById[id] = makeFakeAsset(THREE, id, MANIFEST.assets[id]);
      return assetsById[id];
    },
    paletteFor: (pal) => ({ _pal: pal }),
    material: (pal) => {
      calls.material++;
      return { uniforms: { pal: { value: { _pal: pal } } }, disposed: 0, dispose() { this.disposed++; } };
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
    },
    decode: (asset) => ({
      n: 3,
      pos: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
      nor: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      col: new Uint8Array(12),
      sds: new Uint8Array(12),
      idx: new Uint16Array([0, 1, 2]),
      ji: asset.entry && asset.entry.motion ? new Uint8Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]) : null,
      jw: asset.entry && asset.entry.motion ? new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0]) : null
    })
  };
  const KitBridge = bridgeWrap ? {
    ensureReady: async () => true,
    upgradeTownProps: () => { calls.origProps++; }
  } : null;

  const win = { SD: { Kit, KitBridge }, THREE };
  win.window = win;
  vm.runInNewContext(WORLD_SRC, win);
  return { World: win.SD.KitWorld, Kit, KitBridge, THREE, calls, assetsById };
}

test("KitWorld is completely inert when SD.Kit.enabled is false", async () => {
  const { World, THREE, calls } = loadKitWorld({ enabled: false });
  const pet = { species: "fox", variant: "red", gender: "girl", body: new THREE.Group(), bodyMesh: { visible: true }, partMesh: { visible: true } };
  World.attachPet(pet);
  assert.equal(pet._kitWorld, undefined);
  assert.equal(calls.asset.length, 0);

  const root = new THREE.Group();
  root.parent = new THREE.Group();
  assert.equal(await World.upgradeSquareProps(root, { x: 4, z: 4 }, { x: 0, z: -51.5 }), false);
  assert.equal(await World.buildThemedHome("cat"), null);
  assert.equal(calls.asset.length, 0);
});

test("KitWorld bridges sculpted pets with variant recoloring, noKit opt-out, and safe dispose", async () => {
  const { World, THREE, calls, assetsById } = loadKitWorld({ enabled: true });

  // Verify manifest contains all 12 sculpted pets and 3 village props
  const ALL_PETS = [
    "pet_fox", "pet_penguin", "pet_husky", "pet_owl",
    "pet_cat", "pet_dog", "pet_bunny", "pet_bear",
    "pet_reindeer", "pet_yeti", "pet_cardinal", "pet_snowman"
  ];
  for (const id of [...ALL_PETS, "prop_bench", "prop_signpost", "prop_giftbox"]) {
    assert.ok(MANIFEST.assets[id], `manifest must include ${id}`);
  }
  assert.equal(Object.keys(World.PET_ASSETS).length, 12, "KitWorld must map all 12 pet species");

  // noKit opt-out (used by Pets.thumb offscreen studio)
  const thumbPet = { _noKit: true, species: "fox", variant: "arctic", gender: "girl", body: new THREE.Group(), bodyMesh: { visible: true }, partMesh: { visible: true } };
  World.attachPet(thumbPet);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(thumbPet._kitWorld, undefined);
  assert.equal(calls.asset.length, 0);

  // Live sculpted pet attach + in-place variant tinting + safe detach
  const pet = { species: "fox", variant: "arctic", gender: "girl", body: new THREE.Group(), bodyMesh: { visible: true }, partMesh: { visible: true }, phase: 0, moveMix: 0, t: 0 };
  World.attachPet(pet);
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(pet._kitWorld && pet._kitWorld.grp, "sculpted fox should attach");
  assert.equal(pet.bodyMesh.visible, false, "procedural body should hide");
  assert.equal(pet.partMesh.visible, false, "procedural part should hide");

  const matCountBefore = calls.material;
  pet.variant = "red";
  pet.gender = "boy";
  World.syncPet(pet);
  assert.equal(calls.material, matCountBefore, "variant/gender change should update uniform in-place");
  assert.equal(pet._kitWorld.mat.uniforms.pal.value._pal.main, "#DF672E");
  assert.equal(pet._kitWorld.mat.uniforms.pal.value._pal.accent, "#2B86E6");

  // Detach before dispose: releases per-instance material, NEVER disposes shared geometry
  const sharedGeo = assetsById.pet_fox.lods[0].geometry;
  World.detachPet(pet);
  assert.equal(pet._kitWorld, null);
  assert.equal(pet.body.children.length, 0);
  assert.equal(calls.releasedMats, 1);
  assert.equal(sharedGeo.disposed, 0, "shared kit geometry must never be disposed");
});

test("KitWorld.upgradeSquareProps mounts instanced benches, signposts, and giftboxes with <= 5 draw calls", async () => {
  const { World, KitBridge, THREE, calls } = loadKitWorld({ enabled: true });
  const scene = new THREE.Group();
  const root = new THREE.Group();
  scene.add(root);

  // Non-invasive wrap of KitBridge.upgradeTownProps triggers upgradeSquareProps cleanly
  KitBridge.upgradeTownProps(root, { x: 4, z: 4 }, { x: 0, z: -51.5 });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(calls.origProps, 1);
  assert.equal(root.children.length, 5, "1 bench batch + 1 signpost batch + 3 giftbox color batches = 5 draw calls");
  const names = root.children.map((c) => c.name).sort();
  assert.deepEqual(names, [
    "sd_kit_benches",
    "sd_kit_gifts_crimson",
    "sd_kit_gifts_plum",
    "sd_kit_gifts_teal",
    "sd_kit_signposts"
  ]);
});

test("KitWorld.buildThemedHome wires theme_* and home_castle.* assets cleanly", async () => {
  const { World } = loadKitWorld({ enabled: true });
  const catHome = await World.buildThemedHome("cat", { lod: 1, fence: true });
  assert.ok(catHome, "theme_cat home should build");
  assert.equal(catHome.userData.themeId, "cat");
  assert.ok(catHome.userData.ids.includes("theme_cat"));
  assert.ok(catHome.userData.ids.includes("home_fence.rail"));
  assert.ok(catHome.userData.draws >= 1 && catHome.userData.draws <= 5);

  const castleHome = await World.buildThemedHome("castle", { twoStorey: true, lod: 1, fence: true });
  assert.ok(castleHome, "castle home should build");
  assert.equal(castleHome.userData.themeId, "castle");
  assert.ok(castleHome.userData.ids.includes("home_castle.s2"));
  assert.ok(castleHome.userData.ids.includes("home_fence.fort"));
  World.releaseHome(castleHome);
  assert.equal(castleHome.userData.still.geometry.disposed, 0, "cached home geometry must stay shared");
});

test("KitWorld mounts, tints, animates quirk channels, and detaches cleanly for all 12 pet species", async () => {
  const { World, THREE, assetsById } = loadKitWorld({ enabled: true });
  const speciesVariants = [
    ["fox", "red"],
    ["penguin", "royal"],
    ["husky", "copper"],
    ["owl", "horned"],
    ["cat", "calico"],
    ["dog", "dalmatian"],
    ["bunny", "spotted"],
    ["bear", "panda"],
    ["reindeer", "default"],
    ["yeti", "mint"],
    ["cardinal", "parrot"],
    ["snowman", "gold"]
  ];

  for (const [sp, variant] of speciesVariants) {
    const palGirl = World.petPalette(sp, variant, "girl");
    const palBoy = World.petPalette(sp, variant, "boy");
    assert.ok(palGirl.main && palBoy.main, `${sp} palette must provide main coat color`);
    if (sp === "penguin") {
      assert.notEqual(palGirl.hat, palBoy.hat, "penguin boy/girl collar trim must differ");
    } else {
      assert.notEqual(palGirl.accent, palBoy.accent, `${sp} boy/girl collar accent must differ`);
    }

    const pet = {
      species: sp,
      variant,
      gender: "girl",
      body: new THREE.Group(),
      bodyMesh: { visible: true },
      partMesh: { visible: true },
      noseMesh: sp === "reindeer" ? { visible: true } : null,
      noseHalo: sp === "reindeer" ? { position: new THREE.Vector3(), visible: true } : null,
      phase: 0.4,
      moveMix: 0,
      t: 1.2,
      lifePose: {
        state: "quirk",
        quirkName: "test_quirk",
        quirkPhase: 0.5,
        bounceY: 0.14,
        tiltZ: 0.22,
        headYaw: 0.35,
        headPitch: 0.18,
        spinY: 0.6,
        wagAmp: 0.5,
        scaleY: 1.12,
        scaleX: 0.92,
        bodyPitch: 0.24,
        wingFlap: 0.65,
        earPerk: 0.8,
        pawLift: 0.7,
        tailSweep: 0.55
      }
    };

    World.attachPet(pet);
    await new Promise((r) => setTimeout(r, 5));
    assert.ok(pet._kitWorld && pet._kitWorld.grp, `${sp}: sculpted pet should attach`);
    assert.equal(pet.bodyMesh.visible, false, `${sp}: procedural body must hide`);
    assert.equal(pet.partMesh.visible, false, `${sp}: procedural part must hide`);
    if (sp === "reindeer") {
      assert.equal(pet.noseMesh.visible, false, "reindeer procedural noseMesh hides when sculpted GLB mounts");
    }

    // Apply quirk pose channels and confirm finite non-zero transforms
    World.updatePet(pet, 0.016);
    const g = pet._kitWorld.grp;
    for (const v of [g.position.y, g.rotation.x, g.rotation.y, g.rotation.z, g.scale.x, g.scale.y, g.scale.z]) {
      assert.equal(Number.isFinite(v), true, `${sp}: grp transform must be finite`);
    }
    assert.ok(Math.abs(g.rotation.x) > 0.05 && Math.abs(g.rotation.y) > 0.1, `${sp}: quirk channels must drive sculpted pet rotation`);
    assert.ok(g.position.y > 0.05, `${sp}: quirk bounce/lift must drive sculpted pet position`);

    // Inactive reset returns to clean base scale
    pet.lifePose = null;
    World.updatePet(pet, 0.016);
    assert.equal(g.position.y, 0);
    assert.equal(g.scale.x, pet._kitWorld.baseScale);

    // Safe detach never disposes shared geometry
    const sharedGeo = assetsById[World.PET_ASSETS[sp]].lods[0].geometry;
    World.detachPet(pet);
    assert.equal(pet._kitWorld, null);
    assert.equal(sharedGeo.disposed, 0, `${sp}: shared geometry must never be disposed`);
  }
});

test("KitWorld dials reindeer scale to 1.00 and mounts shared AO contact shadow discs with bounceY shrink/fade and 0-leak detach", async () => {
  const { World, THREE } = loadKitWorld({ enabled: true });

  assert.equal(World.PET_SCALES.reindeer, 1.00, "reindeer scale should be dialed down ~12% to 1.00");

  const makePet = (sp) => {
    const root = new THREE.Group();
    const body = new THREE.Group();
    const procShadow = { visible: true };
    root.add(body);
    return {
      species: sp,
      variant: "default",
      gender: "girl",
      root,
      body,
      bodyMesh: { visible: true },
      partMesh: { visible: true },
      shadow: procShadow,
      phase: 0,
      moveMix: 0,
      t: 0,
      lifePose: null
    };
  };

  const p1 = makePet("reindeer");
  const p2 = makePet("bunny");
  World.attachPet(p1);
  World.attachPet(p2);
  await new Promise((r) => setTimeout(r, 15));

  assert.ok(p1._kitWorld && p1._kitWorld.shadow, "reindeer should mount AO contact shadow");
  assert.ok(p2._kitWorld && p2._kitWorld.shadow, "bunny should mount AO contact shadow");
  assert.equal(p1._kitWorld.shadow.parent, p1.root, "AO shadow should mount on ground-level pet.root");
  assert.equal(p2._kitWorld.shadow.parent, p2.root, "AO shadow should mount on ground-level pet.root");
  assert.equal(p1.shadow.visible, false, "procedural blob shadow hides while AO shadow is mounted");
  assert.equal(p1._kitWorld.shadow.geometry, p2._kitWorld.shadow.geometry, "AO shadow geometry must be shared across pets");
  assert.equal(p1._kitWorld.shadow.geometry.userData.shared, true, "AO shadow geometry must be tagged shared");
  assert.equal(p1._kitWorld.shadow.material.userData.shared, true, "AO shadow material must be tagged shared");

  // Grounded vs mid-hop shrink + fade with bounceY height
  World.updatePet(p2, 0.016);
  const groundedScaleX = p2._kitWorld.shadow.scale.x;
  const groundedOp = p2._kitWorld.shadow.material.opacity;
  p2.lifePose = { state: "quirk", bounceY: 0.45, scaleX: 1, scaleY: 1 };
  World.updatePet(p2, 0.016);
  assert.ok(p2._kitWorld.shadow.scale.x < groundedScaleX, "AO shadow should shrink as bounceY rises");
  assert.ok(p2._kitWorld.shadow.material.opacity < groundedOp, "AO shadow should fade as bounceY rises");
  assert.equal(p2._kitWorld.shadow.material.userData.shared, true, "faded AO shadow material must stay shared");

  // Detach removes AO shadow cleanly, restores procedural shadow, and never disposes shared AO geometry
  const aoGeo = p1._kitWorld.shadow.geometry;
  World.detachPet(p1);
  World.detachPet(p2);
  assert.equal(p1.root.children.includes(p1.body), true);
  assert.equal(p1.root.children.length, 1, "reindeer AO shadow must be detached from root");
  assert.equal(p2.root.children.length, 1, "bunny AO shadow must be detached from root");
  assert.equal(p1.shadow.visible, true, "procedural shadow restores on detach");
  assert.equal(aoGeo.disposed, 0, "shared AO shadow geometry must never be disposed");
});

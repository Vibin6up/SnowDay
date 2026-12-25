/* Unit tests for M11 big house themes (A-57 / W-41): all 10 sculpted Storybook Clay themes
 * in assets/kit/manifest.json, js/core/kit_world.js, and js/core/home_decorate.js. */
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, "assets/kit/manifest.json"), "utf8"));
const KIT_WORLD_SRC = fs.readFileSync(path.join(ROOT, "js/core/kit_world.js"), "utf8");
const HOME_DECORATE_SRC = fs.readFileSync(path.join(ROOT, "js/core/home_decorate.js"), "utf8");

const ALL_THEMES = [
  "cat", "dog", "snowfort", "icecastle", "workshop", "aquarium",
  "gingerbread", "loglodge", "observatory", "treehouse"
];
const NEW_THEMES = ["gingerbread", "loglodge", "observatory", "treehouse"];
const REQUIRED_SPOTS = [
  "door", "mat", "wreath", "lanternL", "lanternR", "ramp", "landYard", "mailbox",
  "roof", "landRoof",
  "yard_0", "yard_1", "yard_2", "yard_3", "yard_4", "yard_5", "yard_6", "yard_7",
  "fence_0", "fence_1", "fence_2", "fence_3", "fence_4", "fence_5",
  "lights_0", "lights_1", "lights_2", "lights_3", "lights_4", "lights_5", "lights_6", "lights_7", "lights_8"
];

function makeMockThree() {
  class Vector3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    setScalar(s) { this.x = s; this.y = s; this.z = s; return this; }
  }
  class Quaternion {
    constructor() { this.x = 0; this.y = 0; this.z = 0; this.w = 1; }
    setFromAxisAngle() { return this; }
  }
  class Euler { constructor() { this.x = 0; this.y = 0; this.z = 0; } }
  class Object3D {
    constructor() {
      this.name = "";
      this.visible = true;
      this.position = new Vector3();
      this.quaternion = new Quaternion();
      this.rotation = new Euler();
      this.scale = new Vector3(1, 1, 1);
      this.children = [];
      this.userData = {};
      this.parent = null;
    }
    add(c) { c.parent = this; this.children.push(c); return this; }
    remove(c) {
      const i = this.children.indexOf(c);
      if (i >= 0) this.children.splice(i, 1);
      c.parent = null;
      return this;
    }
    updateMatrixWorld() {}
  }
  class Group extends Object3D {}
  class BufferAttribute {
    constructor(array, itemSize, normalized = false) {
      this.array = array; this.itemSize = itemSize; this.normalized = normalized;
    }
  }
  class BufferGeometry {
    constructor() { this.attributes = {}; this.index = null; this.userData = {}; }
    setAttribute(k, v) { this.attributes[k] = v; return this; }
    setIndex(v) { this.index = v; return this; }
    computeBoundingSphere() { this.boundingSphere = { radius: 6 }; }
  }
  class Mesh extends Object3D {
    constructor(g, m) { super(); this.geometry = g; this.material = m; this.frustumCulled = true; }
  }
  return { Vector3, Quaternion, Euler, Object3D, Group, BufferAttribute, BufferGeometry, Mesh };
}

test("manifest.json contains all 10 sculpted big house themes within building budgets & sockets", () => {
  const assets = MANIFEST.assets;
  assert.ok(assets && typeof assets === "object", "manifest.assets exists");

  for (const tid of ALL_THEMES) {
    const id = "theme_" + tid;
    const entry = assets[id];
    assert.ok(entry, `${id} exists in assets/kit/manifest.json`);
    assert.equal(entry.class, "building", `${id} has class building`);
    assert.ok(entry.tris[0] <= 6000, `${id} lod0 tris ${entry.tris[0]} <= 6000`);
    assert.ok(entry.tris[1] <= 2500, `${id} lod1 tris ${entry.tris[1]} <= 2500`);
    assert.ok(entry.tris[2] <= 800, `${id} lod2 tris ${entry.tris[2]} <= 800`);
    assert.ok(entry.bytes <= 260 * 1024, `${id} bytes ${entry.bytes} <= 260 KB`);

    const span = [0, 1, 2].map((k) => entry.hi[k] - entry.lo[k]);
    assert.ok(Math.max(...span) <= 14.0, `${id} max bounding box span ${Math.max(...span).toFixed(2)} <= 14.0`);
    assert.ok(Math.abs(entry.lo[1]) <= 0.012, `${id} grounded at y=0 (lo[1]=${entry.lo[1]})`);

    assert.ok(entry.theme && entry.theme.palette, `${id} declares theme.palette`);
    for (const slot of ["main", "trim", "legs", "accent", "fluff"]) {
      assert.match(entry.theme.palette[slot] || "", /^#[0-9A-Fa-f]{6}$/, `${id} palette.${slot} is hex`);
    }

    for (const sock of REQUIRED_SPOTS) {
      assert.ok(entry.sockets.includes(sock), `${id} exposes required socket ${sock}`);
    }

    const glbPath = path.join(ROOT, "assets/kit", entry.file);
    assert.ok(fs.existsSync(glbPath), `${entry.file} exists on disk`);
    const buf = fs.readFileSync(glbPath);
    assert.equal(buf.length, entry.bytes, `${entry.file} byte size matches manifest`);
    const sha = crypto.createHash("sha256").update(buf).digest("hex");
    assert.equal(sha, entry.sha256, `${entry.file} sha256 matches manifest`);
  }
});

test("M11 new themes declare expected motion metadata (observatory move1 spinning dome/vane)", () => {
  const obs = MANIFEST.assets.theme_observatory;
  assert.ok(obs.motion && obs.motion.move1, "theme_observatory defines move1 motion");
  assert.equal(obs.motion.move1.kind, "spin", "theme_observatory move1 spins dome/vane");
  assert.ok(obs.motion.move1.period > 0, "theme_observatory move1 has positive period");

  for (const tid of NEW_THEMES) {
    const entry = MANIFEST.assets["theme_" + tid];
    assert.ok(entry.motion && entry.motion.move1, `theme_${tid} defines move1 motion`);
  }
});

test("js/core/kit_world.js wires all 10 themes and builds the 4 new themed homes cleanly", async () => {
  const THREE = makeMockThree();
  const win = {
    THREE,
    SD: {
      Kit: {
        enabled: true,
        manifest: MANIFEST,
        palette: { roles: {} },
        asset(id) {
          const entry = MANIFEST.assets[id];
          assert.ok(entry, `requested asset ${id} exists in manifest`);
          const sockets = {};
          for (const s of entry.sockets || []) {
            sockets[s] = { position: new THREE.Vector3(0, 1, 0) };
          }
          return Promise.resolve({ id, entry, sockets });
        },
        decode(a) {
          return {
            n: 6,
            pos: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 5, 0, 1, 5, 0, 0, 6, 0]),
            nor: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
            col: new Uint8Array(6 * 4).fill(255),
            sds: new Uint8Array(6 * 4),
            ji: new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]),
            jw: new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0]),
            idx: new Uint16Array([0, 1, 2, 3, 4, 5])
          };
        },
        material(pal) { return { palette: pal, disposed: false }; },
        releaseMaterial(m) { m.disposed = true; }
      }
    }
  };
  win.window = win;
  const ctx = vm.createContext(win);
  new vm.Script(KIT_WORLD_SRC, { filename: "js/core/kit_world.js" }).runInContext(ctx);

  const World = win.SD.KitWorld;
  assert.ok(Array.isArray(World.THEMES), "SD.KitWorld.THEMES is an array");
  for (const tid of ALL_THEMES) {
    assert.ok(World.THEMES.includes(tid), `SD.KitWorld.THEMES includes ${tid}`);
  }
  assert.equal(World.THEMES.length, 10, "SD.KitWorld.THEMES has exactly 10 sculpted themes");

  for (const tid of NEW_THEMES) {
    const grp = await World.buildThemedHome(tid, { lod: 0, fence: false, dress: [] });
    assert.ok(grp, `buildThemedHome("${tid}") returns THREE.Group`);
    assert.equal(grp.name, "sd_kit_theme_" + tid);
    assert.equal(grp.userData.themeId, tid);
    assert.equal(grp.userData.movers.length, 1, `${tid} has 1 animated mover piece`);
    assert.ok(grp.userData.material.palette.main, `${tid} resolved palette.main`);
    World.tickHome(grp, 1.5);
    World.releaseHome(grp);
  }
});

test("js/core/home_decorate.js lists all 10 themes + classic with zero grade text (D60) and switches live", () => {
  const applied = [];
  const win = {
    SD: {
      Kit: { enabled: true },
      KitWorld: {
        buildThemedHome(themeId) {
          applied.push(themeId);
          return Promise.resolve(null);
        }
      },
      E: { scene: { getObjectByName() { return null; } } },
      save: {
        player: { porch: {}, equip: {} },
        persist() {}
      }
    }
  };
  win.window = win;
  const ctx = vm.createContext(win);
  new vm.Script(HOME_DECORATE_SRC, { filename: "js/core/home_decorate.js" }).runInContext(ctx);

  const HD = win.SD.HomeDecorate;
  const ids = HD.THEME_OPTIONS.map((t) => t.id);
  assert.ok(ids.includes("classic"), "THEME_OPTIONS keeps classic cabin");
  for (const tid of ALL_THEMES) {
    assert.ok(ids.includes(tid), `THEME_OPTIONS includes ${tid}`);
  }
  assert.equal(ids.length, 11, "THEME_OPTIONS has classic + 10 sculpted themes");

  for (const opt of HD.THEME_OPTIONS) {
    assert.ok(opt.name && opt.name.length > 0, `theme ${opt.id} has display name`);
    assert.ok(!/\b(grade|k-1|k1|g23|g45|1st|2nd|3rd|4th|5th)\b/i.test(opt.name), `theme ${opt.id} name obeys D60 (no grade text)`);
  }

  for (const tid of NEW_THEMES) {
    assert.equal(HD.applyOption("theme", tid), true, `applyOption("theme", "${tid}") succeeds`);
    assert.equal(HD.getState().picks.theme, tid, `getState().picks.theme === "${tid}"`);
  }
  assert.deepEqual(applied, NEW_THEMES, "applyOption triggered live KitWorld buildThemedHome for all 4 new themes");
});

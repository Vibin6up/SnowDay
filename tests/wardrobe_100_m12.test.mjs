/* Unit tests for M12 100% Zero-Proxy Pixar Wardrobe & all 10 sculpted HOUSE_THEMES. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LOADER_SRC = fs.readFileSync(path.join(ROOT, "js/core/kit_loader.js"), "utf8");
const KID_SRC = fs.readFileSync(path.join(ROOT, "js/core/kit_kid.js"), "utf8");
const BRIDGE_SRC = fs.readFileSync(path.join(ROOT, "js/core/kit_bridge.js"), "utf8");
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, "assets/kit/manifest.json"), "utf8"));
const PALETTE = JSON.parse(fs.readFileSync(path.join(ROOT, "assets/kit/palette.json"), "utf8"));

function makeBridgeContext() {
  const win = {
    SD: {},
    THREE: null,
    location: { search: "?kit=0" },
    localStorage: null,
    URLSearchParams,
    TextDecoder,
    console: { warn: () => {} },
    fetch: () => Promise.reject(new Error("no fetch"))
  };
  win.window = win;
  const ctx = vm.createContext(win);
  new vm.Script(LOADER_SRC, { filename: "js/core/kit_loader.js" }).runInContext(ctx);
  new vm.Script(KID_SRC, { filename: "js/core/kit_kid.js" }).runInContext(ctx);
  win.SD.Kit.manifest = MANIFEST;
  win.SD.Kit.palette = PALETTE;
  new vm.Script(BRIDGE_SRC, { filename: "js/core/kit_bridge.js" }).runInContext(ctx);
  return { Kit: win.SD.Kit, Bridge: win.SD.KitBridge };
}

test("manifest ships all 9 new M12 sculpted Pixar wardrobe items (plus ear_muffs.cap) within strict budgets", () => {
  const expected = [
    ["coat_vest", "coat", "torso"],
    ["coat_hoodie", "coat", "torso"],
    ["coat_gingerbread", "coat", "torso"],
    ["coat_candy", "coat", "torso"],
    ["coat_star_cloak", "coat", "torso"],
    ["coat_aurora_cape", "coat", "torso"],
    ["dev_starglasses", "device", "eyes"],
    ["dev_monocle", "device", "eyes"],
    ["ear_muffs", "ear_item", "ears"],
    ["ear_muffs.cap", "ear_item", "ears"]
  ];
  for (const [id, cls, slot] of expected) {
    const entry = MANIFEST.assets[id];
    assert.ok(entry, "missing M12 asset in manifest: " + id);
    assert.equal(entry.class, cls, id + " class mismatch");
    assert.equal(entry.slot, slot, id + " slot mismatch");
    assert.equal(entry.tris.length, 3, id + " must carry 3 LODs");
    const glbPath = path.join(ROOT, "assets/kit", entry.file);
    assert.ok(fs.existsSync(glbPath), "missing GLB file: " + entry.file);
    const lim = MANIFEST.contract.classes[cls].tris;
    for (let lod = 0; lod < 3; lod++) {
      assert.ok(entry.tris[lod] <= lim[lod], `${id} lod${lod} tris ${entry.tris[lod]} > ${lim[lod]}`);
    }
  }
  assert.equal(MANIFEST.assets.ear_muffs.fit, "band");
  assert.equal(MANIFEST.assets["ear_muffs.cap"].variant, "cap");
});

test("ZERO remaining coat, eyewear, or earmuff proxies in KitBridge", () => {
  const { Bridge, Kit } = makeBridgeContext();

  // Every distinct coat style maps to its own true sculpted coat GLB (no puffer/parka/cape proxies!)
  const expectedCoats = {
    puffer: "coat_puffer",
    vest: "coat_vest",
    hoodie: "coat_hoodie",
    gingerbread: "coat_gingerbread",
    candy_coat: "coat_candy",
    star_cloak: "coat_star_cloak",
    aurora_cape: "coat_aurora_cape",
    cape: "coat_cape",
    parka: "coat_parka",
    sweater: "coat_sweater",
    santa_coat: "coat_santa",
    elf_tunic: "coat_elf",
    varsity: "coat_varsity"
  };
  for (const [style, want] of Object.entries(expectedCoats)) {
    assert.equal(Bridge.JACKET_MAP[style], want, `JACKET_MAP.${style} must be ${want}`);
    const spec = Bridge.mapLook({ jacketStyle: style }, 0);
    assert.equal(spec.wear.torso, want, `mapLook(${style}).wear.torso must be ${want}`);
    assert.ok(MANIFEST.assets[want], `manifest missing ${want}`);
  }

  // Every eyewear item maps 1:1 to its own sculpted device GLB (zero dev_glasses proxies!)
  const expectedEyes = {
    glasses: "dev_glasses",
    shades: "dev_shades",
    starglasses: "dev_starglasses",
    goggles: "dev_goggles",
    monocle: "dev_monocle"
  };
  assert.equal(new Set(Object.values(Bridge.EYE_ITEMS)).size, Object.keys(Bridge.EYE_ITEMS).length, "EYE_ITEMS must have zero duplicate proxies");
  for (const [item, want] of Object.entries(expectedEyes)) {
    assert.equal(Bridge.EYE_ITEMS[item], want, `EYE_ITEMS.${item} must be ${want}`);
    const spec = Bridge.mapLook({ faceItem: item }, 0);
    assert.equal(spec.wear.eyes, want, `mapLook(${item}).wear.eyes must be ${want}`);
  }

  // Earmuffs & Beanie+Muffs use ear_muffs (distinct from ear_phones!), resolving to ear_muffs.cap under beanie!
  const muffsOnly = Bridge.mapLook({ hat: "earmuffs" }, 0);
  assert.equal(muffsOnly.wear.ears, "ear_muffs");
  const resolvedMuffs = Kit.resolveWearIds(muffsOnly.wear, MANIFEST.assets, MANIFEST.contract);
  assert.equal(resolvedMuffs.earId, "ear_muffs");
  assert.equal(resolvedMuffs.hairId, "hair_crop.band");

  const beanieMuffs = Bridge.mapLook({ hat: "beanie_muffs" }, 0);
  assert.equal(beanieMuffs.wear.head_top, "hat_beanie");
  assert.equal(beanieMuffs.wear.ears, "ear_muffs");
  const resolvedBeanieMuffs = Kit.resolveWearIds(beanieMuffs.wear, MANIFEST.assets, MANIFEST.contract);
  assert.equal(resolvedBeanieMuffs.earId, "ear_muffs.cap");
  assert.ok(resolvedBeanieMuffs.headIds.includes("ear_muffs.cap"), "beanie_muffs must resolve ear_muffs.cap");

  const headphones = Bridge.mapLook({ hat: "headphones" }, 0);
  assert.equal(headphones.wear.ears, "ear_phones");

  // Showcase combo: gingerbread/aurora_cape + starglasses + earmuffs
  const showcase = Bridge.mapLook({ jacketStyle: "aurora_cape", faceItem: "starglasses", hat: "earmuffs" }, 0);
  assert.equal(showcase.wear.torso, "coat_aurora_cape");
  assert.equal(showcase.wear.eyes, "dev_starglasses");
  assert.equal(showcase.wear.ears, "ear_muffs");
  assert.equal(showcase.palette.metal, "#F4BE3D");
});

test("all 10 sculpted HOUSE_THEMES are registered in contract and present in manifest", () => {
  const expectedThemes = [
    "cat", "dog", "snowfort", "icecastle", "workshop", "aquarium",
    "gingerbread", "loglodge", "observatory", "treehouse"
  ];
  assert.deepEqual(MANIFEST.contract.house.themes, expectedThemes);
  for (const theme of expectedThemes) {
    const id = "theme_" + theme;
    assert.ok(MANIFEST.assets[id], "missing themed house asset in manifest: " + id);
    assert.equal(MANIFEST.assets[id].class, "building", id + " must be class building");
    assert.ok(fs.existsSync(path.join(ROOT, "assets/kit", id + ".glb")), "missing GLB: " + id + ".glb");
  }
});

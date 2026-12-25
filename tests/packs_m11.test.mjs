/* M11 Pixar Shop Backpacks (A-24) contract & wiring verification tests. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, "assets/kit/manifest.json"), "utf8"));
const BRIDGE_SRC = fs.readFileSync(path.join(ROOT, "js/core/kit_bridge.js"), "utf8");
const KID_SRC = fs.readFileSync(path.join(ROOT, "js/core/kid.js"), "utf8");

function extractGearShopPackIds() {
  const m = KID_SRC.match(/pack:\s*makeGear\("pack",\s*\[([\s\S]*?)\]\)\.concat\(\[([\s\S]*?)\]\)/);
  assert.ok(m, "GEAR_SHOP.pack definition must exist in js/core/kid.js");
  const ids = [];
  for (const row of m[1].matchAll(/\[\s*"([a-z0-9_]+)"\s*,/g)) {
    ids.push(row[1]);
  }
  for (const extra of m[2].matchAll(/id:\s*"([a-z0-9_]+)"/g)) {
    ids.push(extra[1]);
  }
  return ids;
}

function loadKitBridge() {
  const win = {
    SD: {
      Kit: {
        enabled: true,
        manifest: MANIFEST,
        palette: null,
        load: () => Promise.resolve(),
        loadClips: () => Promise.resolve()
      },
      Kid: {
        LOOK: {
          skins: [0xe9b98e],
          hairColors: [0x3d2717],
          eyeColors: [0x5a3620],
          jackets: [0xd93a48],
          shirts: [0xffffff],
          pants: [0x2c3f8f],
          boots: [0x6b4a32],
          mittens: [0xd93a48]
        }
      }
    }
  };
  win.window = win;
  const ctx = vm.createContext(win);
  new vm.Script(BRIDGE_SRC, { filename: "js/core/kit_bridge.js" }).runInContext(ctx);
  return win.SD.KitBridge;
}

function readGlbJson(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.ok(buf.length >= 20, `${filePath}: truncated GLB`);
  assert.equal(buf.toString("ascii", 0, 4), "glTF", `${filePath}: invalid glTF magic`);
  assert.equal(buf.readUInt32LE(4), 2, `${filePath}: must be GLB v2`);
  const chunkLen = buf.readUInt32LE(12);
  const chunkType = buf.toString("ascii", 16, 20);
  assert.equal(chunkType, "JSON", `${filePath}: first chunk must be JSON`);
  return JSON.parse(buf.toString("utf8", 20, 20 + chunkLen));
}

const EXPECTED_PACK_MAP = {
  classic: "pack_rucksack",
  penguin: "pack_penguin",
  cat: "pack_cat",
  cocoa: "pack_cocoa",
  rocket: "pack_rocket",
  present: "pack_present",
  candycane: "pack_candycane",
  sleighbell: "pack_sleighbell",
  lollipop: "pack_lollipop",
  gingerhouse: "pack_gingerhouse",
  xmastree: "pack_xmastree",
  snowglobe: "pack_snowglobe",
  wings: "pack_wings",
  galaxy_pack: "pack_galaxy"
};

test("GEAR_SHOP.pack has all 14 non-none entries and KitBridge.PACK_MAP maps each to a distinct pack asset", () => {
  const shopIds = extractGearShopPackIds();
  assert.ok(shopIds.includes("none"), 'GEAR_SHOP.pack must include "none"');
  const wearableIds = shopIds.filter((id) => id !== "none");
  assert.equal(wearableIds.length, 14, `expected 14 wearable backpacks in GEAR_SHOP.pack, got ${wearableIds.length}`);

  const Bridge = loadKitBridge();
  assert.ok(Bridge.PACK_MAP, "KitBridge.PACK_MAP must be exported");

  // "none" leaves wear.back unset
  const noneSpec = Bridge.mapLook({ backpack: "none" }, 0);
  assert.equal(noneSpec.wear.back, undefined, 'backpack="none" must not attach a back asset');

  const seenAssets = new Set();
  for (const id of wearableIds) {
    assert.equal(
      Bridge.PACK_MAP[id],
      EXPECTED_PACK_MAP[id],
      `PACK_MAP[${id}] should map to ${EXPECTED_PACK_MAP[id]}`
    );
    const spec = Bridge.mapLook({ backpack: id }, 0);
    assert.equal(spec.wear.back, EXPECTED_PACK_MAP[id], `mapLook({ backpack: "${id}" }).wear.back mismatch`);
    assert.ok(!seenAssets.has(spec.wear.back), `duplicate pack asset mapping for "${id}": ${spec.wear.back}`);
    seenAssets.add(spec.wear.back);
  }
  assert.equal(seenAssets.size, 14, "all 14 wearable backpacks must map to 14 distinct GLBs");
});

test("all 14 pack GLBs exist in manifest.json and on disk and satisfy pack contract bounds", () => {
  const packRule = MANIFEST.contract.classes.pack;
  assert.ok(packRule, "manifest.contract.classes.pack must exist");
  const [maxLod0, maxLod1, maxLod2] = packRule.tris;
  const maxBytes = packRule.kb * 1024;
  const maxSize = packRule.size;

  for (const [shopId, assetId] of Object.entries(EXPECTED_PACK_MAP)) {
    const entry = MANIFEST.assets[assetId];
    assert.ok(entry, `manifest.json missing asset "${assetId}" (for GEAR_SHOP.pack "${shopId}")`);
    assert.equal(entry.class, "pack", `${assetId}: class must be "pack"`);
    assert.equal(entry.slot, "back", `${assetId}: slot must be "back"`);

    // Triangle budgets & LOD reduction step ratios (<= 0.62 and <= 0.30)
    assert.equal(entry.tris.length, 3, `${assetId}: must have 3 LODs`);
    const [t0, t1, t2] = entry.tris;
    assert.ok(t0 > 0 && t0 <= maxLod0, `${assetId}: lod0 tris ${t0} outside (0, ${maxLod0}]`);
    assert.ok(t1 > 0 && t1 <= maxLod1, `${assetId}: lod1 tris ${t1} outside (0, ${maxLod1}]`);
    assert.ok(t2 > 0 && t2 <= maxLod2, `${assetId}: lod2 tris ${t2} outside (0, ${maxLod2}]`);
    assert.ok(t1 <= t0 * 0.62, `${assetId}: lod1 ratio ${(t1 / t0).toFixed(3)} exceeds 0.62 (${t1}/${t0})`);
    assert.ok(t2 <= t0 * 0.30, `${assetId}: lod2 ratio ${(t2 / t0).toFixed(3)} exceeds 0.30 (${t2}/${t0})`);

    // Byte budget & file existence
    const glbPath = path.join(ROOT, "assets/kit", `${assetId}.glb`);
    assert.ok(fs.existsSync(glbPath), `missing GLB file ${glbPath}`);
    const stat = fs.statSync(glbPath);
    assert.equal(stat.size, entry.bytes, `${assetId}: manifest bytes (${entry.bytes}) != file size (${stat.size})`);
    assert.ok(stat.size <= maxBytes, `${assetId}: ${stat.size} bytes exceeds ${maxBytes} (${packRule.kb} KB)`);

    // Bounding-box size rule
    if (Array.isArray(entry.lo) && Array.isArray(entry.hi)) {
      const span = Math.max(
        entry.hi[0] - entry.lo[0],
        entry.hi[1] - entry.lo[1],
        entry.hi[2] - entry.lo[2]
      );
      assert.ok(span <= maxSize, `${assetId}: max bounding span ${span.toFixed(3)} exceeds ${maxSize}`);
    }

    // Source script exists & GLB carries 0 textures/images and sd_clay material
    const srcPath = path.join(ROOT, "art/packs", `${assetId}.py`);
    assert.ok(fs.existsSync(srcPath), `missing source script ${srcPath}`);

    const gltf = readGlbJson(glbPath);
    assert.equal((gltf.textures || []).length, 0, `${assetId}: must have 0 textures`);
    assert.equal((gltf.images || []).length, 0, `${assetId}: must have 0 images`);
    assert.equal((gltf.materials || []).length, 1, `${assetId}: must have exactly 1 material`);
    assert.equal(gltf.materials[0].name, "sd_clay", `${assetId}: material must be sd_clay`);
  }
});

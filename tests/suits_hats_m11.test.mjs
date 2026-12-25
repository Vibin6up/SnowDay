/* M11 Track: Complete 12/12 Pixar Animal Onesies + 4 Signature Hats + 2 Festive Coats (A-22, A-23, A-25). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LOADER_SRC = fs.readFileSync(path.join(ROOT, "js/core/kit_loader.js"), "utf8");
const KID_KIT_SRC = fs.readFileSync(path.join(ROOT, "js/core/kit_kid.js"), "utf8");
const BRIDGE_SRC = fs.readFileSync(path.join(ROOT, "js/core/kit_bridge.js"), "utf8");
const KID_JS_SRC = fs.readFileSync(path.join(ROOT, "js/core/kid.js"), "utf8");
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, "assets/kit/manifest.json"), "utf8"));
const PALETTE = JSON.parse(fs.readFileSync(path.join(ROOT, "assets/kit/palette.json"), "utf8"));

function parseSuitIdsFromKidJs() {
  const m = KID_JS_SRC.match(/const\s+SUITS\s*=\s*\[([\s\S]*?)\];/);
  assert.ok(m, "SUITS array not found in js/core/kid.js");
  const ids = [];
  for (const hit of m[1].matchAll(/\{\s*id:\s*"([a-z0-9_]+)"/g)) {
    if (hit[1] !== "none") ids.push(hit[1]);
  }
  return ids;
}

function loadBridgeContext() {
  const win = {
    SD: {},
    THREE: null,
    location: { search: "?kit=0" },
    localStorage: null,
    URLSearchParams,
    TextDecoder,
    console: { warn() {} },
    fetch: () => Promise.reject(new Error("fetch not mocked"))
  };
  win.window = win;
  const ctx = vm.createContext(win);
  new vm.Script(LOADER_SRC, { filename: "js/core/kit_loader.js" }).runInContext(ctx);
  new vm.Script(KID_KIT_SRC, { filename: "js/core/kit_kid.js" }).runInContext(ctx);
  win.SD.Kit.manifest = MANIFEST;
  win.SD.Kit.palette = PALETTE;
  new vm.Script(BRIDGE_SRC, { filename: "js/core/kit_bridge.js" }).runInContext(ctx);
  return { Kit: win.SD.Kit, Bridge: win.SD.KitBridge };
}

test("manifest ships all 12 new M11 wearables within contract tri/KB/LOD budgets", () => {
  const newSuits = ["suit_bear", "suit_husky", "suit_owl", "suit_penguin", "suit_reindeer", "suit_yeti"];
  const newCoats = ["coat_santa", "coat_elf"];
  const newHats = ["hat_wizard", "hat_icecrown", "hat_halo", "hat_aurora_crown"];
  const C = MANIFEST.contract.classes;

  for (const id of [...newSuits, ...newCoats]) {
    const a = MANIFEST.assets[id];
    assert.ok(a, "missing manifest asset: " + id);
    assert.equal(a.class, "coat", id + " must be class coat");
    assert.equal(a.slot, "torso", id + " must be slot torso");
    assert.equal(a.tris.length, 3, id + " must have 3 LODs");
    assert.ok(a.tris[0] <= C.coat.tris[0], `${id} lod0 tris ${a.tris[0]} > ${C.coat.tris[0]}`);
    assert.ok(a.tris[1] <= C.coat.tris[1], `${id} lod1 tris ${a.tris[1]} > ${C.coat.tris[1]}`);
    assert.ok(a.tris[2] <= C.coat.tris[2], `${id} lod2 tris ${a.tris[2]} > ${C.coat.tris[2]}`);
    assert.ok(a.bytes <= C.coat.kb * 1024, `${id} bytes ${a.bytes} > ${C.coat.kb} KB`);
    assert.ok(fs.existsSync(path.join(ROOT, "assets/kit", a.file)), "missing GLB file: " + a.file);
  }

  for (const id of newHats) {
    const a = MANIFEST.assets[id];
    assert.ok(a, "missing manifest asset: " + id);
    assert.equal(a.class, "hat", id + " must be class hat");
    assert.equal(a.slot, "head_top", id + " must be slot head_top");
    assert.equal(a.tris.length, 3, id + " must have 3 LODs");
    assert.ok(a.tris[0] <= C.hat.tris[0], `${id} lod0 tris ${a.tris[0]} > ${C.hat.tris[0]}`);
    assert.ok(a.tris[1] <= C.hat.tris[1], `${id} lod1 tris ${a.tris[1]} > ${C.hat.tris[1]}`);
    assert.ok(a.tris[2] <= C.hat.tris[2], `${id} lod2 tris ${a.tris[2]} > ${C.hat.tris[2]}`);
    assert.ok(a.bytes <= C.hat.kb * 1024, `${id} bytes ${a.bytes} > ${C.hat.kb} KB`);
    assert.ok(fs.existsSync(path.join(ROOT, "assets/kit", a.file)), "missing GLB file: " + a.file);
  }

  assert.equal(MANIFEST.assets.hat_wizard.fit, "cap");
  assert.equal(MANIFEST.assets.hat_icecrown.fit, "perch");
  assert.equal(MANIFEST.assets.hat_halo.fit, "float");
  assert.equal(MANIFEST.assets.hat_aurora_crown.fit, "perch");
});

test("all 12 SUITS in kid.js map to 12 unique suit_* and 12 unique hood_* GLBs in manifest", () => {
  const { Kit, Bridge } = loadBridgeContext();
  const suitIds = parseSuitIdsFromKidJs();
  assert.equal(suitIds.length, 12, "expected 12 animal suits in SUITS");

  const bodies = new Set();
  const hoods = new Set();

  for (const id of suitIds) {
    const spec = Bridge.mapLook({ suit: id }, 0);
    const bodyId = spec.wear.torso;
    const hoodId = spec.wear.head_top;

    assert.match(bodyId, /^suit_[a-z0-9_]+$/, `${id} torso must map to suit_* (got ${bodyId})`);
    assert.match(hoodId, /^hood_[a-z0-9_]+$/, `${id} head_top must map to hood_* (got ${hoodId})`);
    assert.ok(MANIFEST.assets[bodyId], `${bodyId} missing from manifest`);
    assert.ok(MANIFEST.assets[hoodId], `${hoodId} missing from manifest`);

    bodies.add(bodyId);
    hoods.add(hoodId);

    const resolved = Kit.resolveWearIds(spec.wear, MANIFEST.assets, MANIFEST.contract);
    assert.ok(resolved.bodyIds.includes(bodyId), `resolveWearIds must include ${bodyId}`);
    assert.ok(resolved.headIds.includes(hoodId), `resolveWearIds must include ${hoodId}`);
  }

  assert.equal(bodies.size, 12, `all 12 SUITS must map to 12 unique suit_* GLBs (got ${bodies.size})`);
  assert.equal(hoods.size, 12, `all 12 SUITS must map to 12 unique hood_* GLBs (got ${hoods.size})`);
});

test("4 signature hats and 2 festive coats resolve cleanly with proper hair variants", () => {
  const { Kit, Bridge } = loadBridgeContext();

  const hatCases = [
    ["wizard", "hat_wizard", "hair_waves.cap"],
    ["icecrown", "hat_icecrown", "hair_waves.perch"],
    ["halo", "hat_halo", "hair_waves.open"],
    ["aurora_crown", "hat_aurora_crown", "hair_waves.perch"]
  ];
  for (const [hatKey, assetId, expectedHair] of hatCases) {
    const spec = Bridge.mapLook({ hairStyle: "wavy", hat: hatKey }, 0);
    assert.equal(spec.wear.head_top, assetId, `${hatKey} must map to ${assetId}`);
    const resolved = Kit.resolveWearIds(spec.wear, MANIFEST.assets, MANIFEST.contract);
    assert.ok(resolved.headIds.includes(assetId), `headIds missing ${assetId}`);
    assert.equal(resolved.hairId, expectedHair, `${hatKey} hair variant mismatch`);
  }

  const coatCases = [
    ["santa_coat", "coat_santa"],
    ["elf_tunic", "coat_elf"]
  ];
  for (const [jacketStyle, assetId] of coatCases) {
    const spec = Bridge.mapLook({ jacketStyle }, 0);
    assert.equal(spec.wear.torso, assetId, `${jacketStyle} must map to ${assetId}`);
    const resolved = Kit.resolveWearIds(spec.wear, MANIFEST.assets, MANIFEST.contract);
    assert.ok(resolved.bodyIds.includes(assetId), `bodyIds missing ${assetId}`);
  }
});

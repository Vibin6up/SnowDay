import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function makeHarness() {
  const manifest = JSON.parse(readFileSync(path.join(ROOT, "assets/kit/manifest.json"), "utf8"));
  const palette = JSON.parse(readFileSync(path.join(ROOT, "assets/kit/palette.json"), "utf8"));
  const win = {
    location: { search: "?kit=1", href: "http://example.invalid/?kit=1" },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    SD: {
      Kid: {
        LOOK: {
          skins: [0xf6d4b6, 0xe9b98e, 0xc98a5f],
          hairColors: [0x221b18, 0x3d2717, 0x8a5a3a],
          eyeColors: [0x5a3620, 0x3f8fe0],
          shirts: [0xffffff, 0xd93a48],
          jackets: [0xd93a48, 0x3f8fe0],
          pants: [0x2c3f8f],
          boots: [0x6b4a32],
          mittens: [0xd93a48],
          chins: [["round", "Round"], ["pointed", "Soft V"], ["square", "Square"], ["wide", "Full"]],
          eyeStyles: [["round", "Round"], ["sparkle", "Sparkly"], ["happy", "Happy"], ["sleepy", "Sleepy"], ["bean", "Bean"], ["almond", "Almond"], ["bright", "Starry"], ["wide", "Wide"], ["wink", "Wink"]],
          brows: [["soft", "Soft"], ["bold", "Bold"], ["raised", "Raised"], ["ready", "Ready"], ["thin", "Thin"], ["arched", "Arched"], ["bushy", "Fluffy"], ["gentle", "Gentle"], ["curved", "Curved"]],
          mouths: [["smile", "Smile"], ["grin", "Big grin"], ["open", "Open"], ["smirk", "Smirk"], ["teeth", "Toothy"], ["small", "Small"], ["flat", "Flat"], ["cat", "Cat smile"], ["tongue", "Silly"], ["buck", "Buck teeth"], ["whistle", "Oh!"]],
          noses: [["button", "Button"], ["dot", "Dot"], ["round", "Round"], ["freckles", "Freckles"], ["cute", "Upturned"], ["bridge", "Classic"]],
          faceItems: [["none", "None"], ["glasses", "Round glasses"], ["shades", "Cool shades"], ["starglasses", "Star glasses"], ["googly", "Googly eyes"], ["goggles", "Ski goggles"], ["monocle", "Monocle"], ["mustache", "Mustache"], ["beard", "Snow beard"], ["bandage", "Nose bandage"], ["clown", "Red nose"], ["stickers", "Cheek stars"]],
        },
        getSuitSpec: () => null,
      },
      Kit: {
        enabled: true,
        ready: true,
        shared: {},
        manifest,
        palette,
        load: () => Promise.resolve(),
        loadClips: () => Promise.resolve(null),
        expression: (name) => {
          const table = {
            smile: { x_smile: 0.72, x_cheek: 0.35 },
            open: { x_open: 0.9, x_smile: 0.3 },
            surprised: { x_ooh: 0.9, x_wide: 0.6 },
            sad: { x_frown: 0.85, x_browSad: 0.8 },
          };
          return table[name] || {};
        },
      },
    },
  };
  win.window = win;
  win.globalThis = win;
  const ctx = vm.createContext(win);
  vm.runInContext(readFileSync(path.join(ROOT, "js/core/kit_kid.js"), "utf8"), ctx, { filename: "kit_kid.js" });
  vm.runInContext(readFileSync(path.join(ROOT, "js/core/kit_bridge.js"), "utf8"), ctx, { filename: "kit_bridge.js" });
  return { SD: win.SD, manifest };
}

test("lookKey changes for every chin, eyeStyle, brows, mouth, nose, and faceItem", () => {
  const { SD } = makeHarness();
  const base = { skin: 1, hair: 1, eyes: 0, hairStyle: "short", chin: "round", eyeStyle: "round", brows: "soft", mouth: "smile", nose: "button", faceItem: "none", shirt: 0, jacket: 0, pants: 0, boots: 0, mittens: 0, jacketStyle: "puffer", hat: "none", scarf: "none", backpack: "none", suit: "none", grade: 3 };
  const baseKey = SD.KitBridge.lookKey(base, 0);

  for (const [id] of SD.Kid.LOOK.chins) {
    const k = SD.KitBridge.lookKey({ ...base, chin: id }, 0);
    if (id === "round") assert.equal(k, baseKey);
    else assert.notEqual(k, baseKey, `chin=${id} must alter lookKey`);
  }
  for (const [id] of SD.Kid.LOOK.eyeStyles) {
    const k = SD.KitBridge.lookKey({ ...base, eyeStyle: id }, 0);
    if (id === "round") assert.equal(k, baseKey);
    else assert.notEqual(k, baseKey, `eyeStyle=${id} must alter lookKey`);
  }
  for (const [id] of SD.Kid.LOOK.brows) {
    const k = SD.KitBridge.lookKey({ ...base, brows: id }, 0);
    if (id === "soft") assert.equal(k, baseKey);
    else assert.notEqual(k, baseKey, `brows=${id} must alter lookKey`);
  }
  for (const [id] of SD.Kid.LOOK.mouths) {
    const k = SD.KitBridge.lookKey({ ...base, mouth: id }, 0);
    if (id === "smile") assert.equal(k, baseKey);
    else assert.notEqual(k, baseKey, `mouth=${id} must alter lookKey`);
  }
  for (const [id] of SD.Kid.LOOK.noses) {
    const k = SD.KitBridge.lookKey({ ...base, nose: id }, 0);
    if (id === "button") assert.equal(k, baseKey);
    else assert.notEqual(k, baseKey, `nose=${id} must alter lookKey`);
  }
  for (const [id] of SD.Kid.LOOK.faceItems) {
    const k = SD.KitBridge.lookKey({ ...base, faceItem: id }, 0);
    if (id === "none") assert.equal(k, baseKey);
    else assert.notEqual(k, baseKey, `faceItem=${id} must alter lookKey`);
  }
});

test("mapLook wires all 7 new dev_* face accessory GLBs and faceTraits", () => {
  const { SD, manifest } = makeHarness();
  const base = { skin: 1, hair: 1, eyes: 0, hairStyle: "short", chin: "wide", eyeStyle: "wink", brows: "bushy", mouth: "whistle", nose: "round", faceItem: "none", shirt: 0, jacket: 0, pants: 0, boots: 0, mittens: 0, jacketStyle: "puffer", hat: "none", scarf: "none", backpack: "none", suit: "none", grade: 3 };

  const spec = SD.KitBridge.mapLook(base, 0);
  assert.deepEqual({ ...spec.faceTraits }, { chin: "wide", eyeStyle: "wink", brows: "bushy", mouth: "whistle", nose: "round" });

  const checks = [
    ["mustache", "lower_face", "dev_mustache"],
    ["beard", "lower_face", "dev_beard"],
    ["bandage", "face_fun", "dev_bandage"],
    ["clown", "face_fun", "dev_clown"],
    ["stickers", "face_fun", "dev_stickers"],
    ["googly", "eyes", "dev_googly"],
  ];
  for (const [faceItem, slot, expectedAsset] of checks) {
    assert.ok(manifest.assets[expectedAsset], `${expectedAsset} must exist in manifest.json`);
    const s = SD.KitBridge.mapLook({ ...base, faceItem }, 0);
    assert.equal(s.wear[slot], expectedAsset, `faceItem=${faceItem} should equip ${expectedAsset} in ${slot}`);
  }
  assert.ok(manifest.assets.dev_freckles, "dev_freckles must exist in manifest.json");
  const frSpec = SD.KitBridge.mapLook({ ...base, nose: "freckles", faceItem: "none" }, 0);
  assert.equal(frSpec.wear.face_fun, "dev_freckles");
});

test("applyFaceTraits produces distinct finite deltas for every sculpted facial option", () => {
  const { SD } = makeHarness();
  const out = [0, 0, 0];
  const def = SD.Kit.normFaceTraits({});

  // Default stays exact
  SD.Kit.applyFaceTraits(out, 0.0, 0.033, 0.245, 1, def, 3);
  assert.deepEqual(out, [0, 0.033, 0.245]);

  const samples = [
    { cat: "nose", vals: ["dot", "round", "cute", "bridge"], pt: [0.008, 0.035, 0.245], slot: 1 },
    { cat: "chin", vals: ["pointed", "square", "wide"], pt: [0.095, -0.055, 0.115], slot: 1 },
    { cat: "brows", vals: ["bold", "thin", "bushy", "arched", "curved", "raised", "ready", "gentle"], pt: [0.095, 0.175, 0.205], slot: 3 },
    { cat: "eyeStyle", vals: ["almond", "bean", "wide", "sparkle", "bright"], pt: [0.125, 0.105, 0.180], slot: 1 },
    { cat: "mouth", vals: ["grin", "small", "flat", "smirk", "cat"], pt: [0.045, -0.020, 0.212], slot: 1 },
  ];

  for (const { cat, vals, pt, slot } of samples) {
    const seen = new Set();
    for (const v of vals) {
      const traits = { ...def, [cat]: v };
      SD.Kit.applyFaceTraits(out, pt[0], pt[1], pt[2], slot, traits, 3);
      assert.ok(out.every(Number.isFinite), `${cat}=${v} produced non-finite output`);
      const dist = Math.hypot(out[0] - pt[0], out[1] - pt[1], out[2] - pt[2]);
      assert.ok(dist > 0.0005, `${cat}=${v} produced no meaningful vertex change (dist=${dist})`);
      seen.add(out.map((n) => n.toFixed(5)).join(","));
    }
    assert.equal(seen.size, vals.length, `${cat} options should produce distinct vertex positions`);
  }
});

test("faceWeightsFor produces distinct expression baselines and preserves live overrides", () => {
  const { SD } = makeHarness();
  const baseLook = { eyeStyle: "round", brows: "soft", mouth: "smile" };

  assert.equal(SD.KitBridge.faceWeightsFor({ look: { ...baseLook, mouth: "whistle" } }).x_ooh, 0.95);
  assert.equal(SD.KitBridge.faceWeightsFor({ look: { ...baseLook, mouth: "grin" } }).x_smile, 1.0);
  assert.equal(SD.KitBridge.faceWeightsFor({ look: { ...baseLook, mouth: "open" } }).x_open, 0.72);
  assert.equal(SD.KitBridge.faceWeightsFor({ look: { ...baseLook, mouth: "flat" } }).x_smile, 0.0);
  assert.equal(SD.KitBridge.faceWeightsFor({ look: { ...baseLook, eyeStyle: "wink" } }).x_blinkR, 0.96);
  assert.equal(SD.KitBridge.faceWeightsFor({ look: { ...baseLook, eyeStyle: "sleepy" } }).x_squint, 0.60);
  assert.equal(SD.KitBridge.faceWeightsFor({ look: { ...baseLook, brows: "raised" } }).x_browUp, 0.78);
  assert.equal(SD.KitBridge.faceWeightsFor({ look: { ...baseLook, brows: "ready" } }).x_browDown, 0.72);

  // Live blink and expr override cleanly
  const blinking = SD.KitBridge.faceWeightsFor({ look: baseLook, blink: true });
  assert.equal(blinking.x_blinkL, 1);
  assert.equal(blinking.x_blinkR, 1);

  const sad = SD.KitBridge.faceWeightsFor({ look: { ...baseLook, mouth: "grin" }, expr: "frown" });
  assert.equal(sad.x_frown, 0.85);
  assert.equal(sad.x_smile, 0);
});

test("dev_cochlear_single and dev_cochlear_double ship in manifest within device budgets", () => {
  const manifest = JSON.parse(readFileSync(path.join(ROOT, "assets/kit/manifest.json"), "utf8"));
  for (const [id, fit] of [["dev_cochlear_single", "left"], ["dev_cochlear_double", "both"]]) {
    const a = manifest.assets[id];
    assert.ok(a, `${id} must be present in manifest.json`);
    assert.equal(a.class, "device");
    assert.equal(a.slot, "ear_device");
    assert.equal(a.fit, fit);
    assert.ok(a.tris[0] <= 400 && a.tris[1] <= 200 && a.tris[2] <= 60, `${id} tris within device budget: ${a.tris}`);
    assert.ok(a.bytes <= 16384, `${id} bytes <= 16KB: ${a.bytes}`);
  }
});

test("KitBridge wires always-free cochlearSingle and cochlearDouble with mutual exclusion and wheelchair coexistence", () => {
  const { SD } = makeHarness();
  let persisted = 0;
  SD.save = {
    player: { equip: {} },
    persist: () => { persisted++; },
  };
  SD.App = {
    kid: {
      look: { skin: 1, hair: 1, eyes: 0, hairStyle: "short", grade: 3 },
      body: { add() {} },
    },
  };

  const base = { skin: 1, hair: 1, eyes: 0, hairStyle: "short", grade: 3 };
  const kNone = SD.KitBridge.lookKey(base, 0);
  const kHa = SD.KitBridge.lookKey({ ...base, earDevice: "hearing_aid" }, 0);
  const kCs = SD.KitBridge.lookKey({ ...base, earDevice: "cochlear_single" }, 0);
  const kCd = SD.KitBridge.lookKey({ ...base, earDevice: "cochlear_double" }, 0);
  assert.equal(new Set([kNone, kHa, kCs, kCd]).size, 4, "all ear device states must produce distinct lookKeys");

  assert.equal(SD.KitBridge.mapLook({ ...base, earDevice: "cochlear_single" }, 0).wear.ear_device, "dev_cochlear_single");
  assert.equal(SD.KitBridge.mapLook({ ...base, earDevice: "cochlear_double" }, 0).wear.ear_device, "dev_cochlear_double");
  assert.equal(SD.KitBridge.mapLook({ ...base, earDevice: "hearing_aid" }, 0).wear.ear_device, "dev_hearing_aid");

  // Equip wheelchair + single cochlear implant
  let st = SD.KitBridge.setInclusivity({ wheelchair: true, cochlearSingle: true });
  assert.equal(st.wheelchair, true);
  assert.equal(st.cochlearSingle, true);
  assert.equal(st.cochlearDouble, false);
  assert.equal(st.hearingAid, false);
  assert.equal(st.earDevice, "cochlear_single");
  assert.equal(SD.save.player.equip.earDevice, "cochlear_single");
  assert.equal(SD.save.player.equip.hearingAid, undefined);
  assert.equal(SD.save.player.equip.wheelchair, "wheelchair");
  assert.ok(persisted >= 1);

  // Switching to double cochlear implant clears single while keeping wheelchair
  st = SD.KitBridge.setInclusivity({ cochlearDouble: true });
  assert.equal(st.wheelchair, true);
  assert.equal(st.cochlearSingle, false);
  assert.equal(st.cochlearDouble, true);
  assert.equal(st.hearingAid, false);
  assert.equal(st.earDevice, "cochlear_double");
  assert.equal(SD.KitBridge.mapLook(SD.App.kid.look, 0).wear.ear_device, "dev_cochlear_double");
  assert.equal(SD.KitBridge.mapLook(SD.App.kid.look, 0).wear.mobility, "dev_wheelchair");

  // Switching to hearing aids clears double cochlear implant while keeping wheelchair
  st = SD.KitBridge.setInclusivity({ hearingAid: true });
  assert.equal(st.wheelchair, true);
  assert.equal(st.hearingAid, true);
  assert.equal(st.cochlearSingle, false);
  assert.equal(st.cochlearDouble, false);
  assert.equal(st.earDevice, "hearing_aid");
  assert.equal(SD.save.player.equip.hearingAid, "hearing_aid");

  // Toggling hearing aids off clears ear device cleanly while keeping wheelchair
  st = SD.KitBridge.setInclusivity({ hearingAid: false });
  assert.equal(st.wheelchair, true);
  assert.equal(st.earDevice, "none");
  assert.equal(SD.save.player.equip.earDevice, undefined);
  assert.equal(SD.save.player.equip.hearingAid, undefined);
});

test("Kit.kid assembles single and double cochlear implants in 2 SkinnedMesh draws (lod0) and 2 with wheelchair", async () => {
  const manifest = JSON.parse(readFileSync(path.join(ROOT, "assets/kit/manifest.json"), "utf8"));
  const palette = JSON.parse(readFileSync(path.join(ROOT, "assets/kit/palette.json"), "utf8"));
  function FakeObj() {
    this.children = [];
    this.position = { set(x, y, z) { this.x = x; this.y = y; this.z = z; }, clone() { return { x: this.x, y: this.y, z: this.z }; }, x: 0, y: 0, z: 0 };
    this.quaternion = { x: 0, y: 0, z: 0, w: 1, copy(q) { Object.assign(this, q); }, set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; } };
    this.scale = { setScalar() {} };
    this.userData = {};
    this.add = (c) => { this.children.push(c); };
    this.updateMatrix = () => {};
    this.matrixAutoUpdate = true;
  }
  function FakeAttr(arr, itemSize) { this.array = arr; this.itemSize = itemSize; this.count = arr.length / itemSize; }
  function FakeGeo() {
    this.attributes = {};
    this.morphAttributes = {};
    this.index = null;
    this.userData = {};
    this.setAttribute = (k, v) => { this.attributes[k] = v; };
    this.setIndex = (v) => { this.index = v; };
    this.computeBoundingSphere = () => { this.boundingSphere = { radius: 1 }; };
    this.dispose = () => {};
  }
  const THREE = {
    Group: FakeObj,
    Object3D: FakeObj,
    Bone: FakeObj,
    Matrix4: function () { this.elements = new Float32Array(16); this.makeTranslation = () => this; this.copy = () => this; this.multiplyMatrices = () => this; },
    Skeleton: function (bones) { this.bones = bones; this.update = () => {}; },
    BufferAttribute: FakeAttr,
    BufferGeometry: FakeGeo,
    SkinnedMesh: function (geo, mat) { FakeObj.call(this); this.geometry = geo; this.material = mat; this.bind = () => {}; },
  };
  const makeDecoded = (id) => ({
    n: 3,
    pos: new Float32Array([0, 0, 0, 0.1, 0, 0, 0, 0.1, 0]),
    nor: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
    col: new Uint8Array([255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255]),
    sds: new Uint8Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]),
    idx: new Uint16Array([0, 1, 2]),
    ji: new Uint8Array(12),
    jw: new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0]),
    morph: id === "kid_head"
      ? { v_bandK1: new Float32Array(9), x_smile: new Float32Array(9), x_blinkR: new Float32Array(9), x_ooh: new Float32Array(9) }
      : {},
  });
  const win = {
    THREE,
    SD: {
      Kit: {
        enabled: true,
        ready: true,
        shared: {},
        manifest,
        palette,
        asset: (id) => Promise.resolve({ id, entry: manifest.assets[id], sockets: {} }),
        decode: (a) => makeDecoded(a.id),
        material: (_p, hasShapes) => ({ uniforms: { pal: { value: null } }, hasShapes, dispose() {} }),
        paletteFor: () => ({}),
        releaseMaterial: () => {},
      },
    },
  };
  win.window = win;
  win.globalThis = win;
  const ctx = vm.createContext(win);
  vm.runInContext(readFileSync(path.join(ROOT, "js/core/kit_kid.js"), "utf8"), ctx, { filename: "kit_kid.js" });

  for (const wear of [
    { hair: "hair_crop", ear_device: "dev_cochlear_single" },
    { hair: "hair_crop", ear_device: "dev_cochlear_double" },
    { hair: "hair_crop", ear_device: "dev_cochlear_double", mobility: "dev_wheelchair" },
  ]) {
    const grp = await win.SD.Kit.kid({ band: "g23", lod: 0, wear, noFallback: true });
    assert.ok(grp && grp.userData && grp.userData.kid, `Kit.kid should assemble ${JSON.stringify(wear)}`);
    assert.ok(grp.userData.meshes.length === 2, `Expected 2 SkinnedMesh draws, got ${grp.userData.meshes.length}`);
    win.SD.Kit.releaseKid(grp);
  }
});

test("KitBridge.updateKid re-applies faceWeightsFor after anim.update wipes x_* morphs", () => {
  const { SD } = makeHarness();
  SD.Kit.clips = { idle: {} };
  const applied = [];
  let morphState = { x_blinkR: 0, x_ooh: 0, x_smile: 0 };
  SD.Kit.setFace = (_grp, w) => {
    morphState = { ...w };
    applied.push({ ...w });
  };
  const kid = {
    lod: 0,
    look: { skin: 1, hair: 1, eyes: 0, hairStyle: "short", chin: "wide", eyeStyle: "wink", brows: "bushy", mouth: "whistle", nose: "round", faceItem: "none", shirt: 0, jacket: 0, pants: 0, boots: 0, mittens: 0, jacketStyle: "puffer", hat: "none", scarf: "none", backpack: "none", suit: "none", grade: 3 },
    body: { add() {}, children: [] },
    expr: null,
    joy: false,
    blink: false,
    _kit: {
      grp: { scale: { setScalar() {} }, userData: { meshes: [] } },
      anim: {
        cur: { rate: 1 },
        play() {},
        update() {
          // Simulate kit_loader Anim.prototype.update zeroing x_* morphs every frame
          morphState = { x_blinkR: 0, x_ooh: 0, x_smile: 0 };
        },
      },
      key: "",
      clip: "idle",
      scale: 1.55,
      band: "g23",
      wheelchair: false,
      lastBlink: false,
      lastExpr: null,
      lastJoy: false,
      lastFaceKey: "wink|bushy|whistle",
    },
  };
  kid._kit.key = SD.KitBridge.lookKey(kid.look, 0);
  kid._kitWantKey = kid._kit.key;

  // Frame 1 & Frame 2: even when faceKey did not change, anim.update wipe must be overridden by faceWeightsFor
  SD.KitBridge.updateKid(kid, 0.016);
  assert.equal(morphState.x_blinkR, 0.96, "wink morph must survive anim.update");
  assert.equal(morphState.x_ooh, 0.95, "whistle morph must survive anim.update");

  SD.KitBridge.updateKid(kid, 0.016);
  assert.equal(morphState.x_blinkR, 0.96, "wink morph must persist on subsequent frames");
  assert.equal(morphState.x_ooh, 0.95, "whistle morph must persist on subsequent frames");
  assert.equal(applied.length, 2);
});

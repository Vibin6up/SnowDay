/* Milestone 10 Track 2 unit & integration tests:
   - hat: "founder" (Founder Crown) in js/core/kid.js (GEAR_SHOP.hat, LOOK.hats, normLook, PERCH_HATS, perch, ACC.hat.founder)
   - Live Sound Caption triggers (Q-28) across lodge_cozy.js ("fireplace"), weather_director.js ("flurry"),
     and social_town.js ("doorbell" on doorbell ring & neighbor sticker events), including throttling & safe no-ops. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { ROOT, loadGame } from "./lib/game.mjs";

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

function makeFakeDoc() {
  const docListeners = {};
  function mkEl(tag) {
    const el = {
      tagName: String(tag || "DIV").toUpperCase(),
      id: "",
      className: "",
      textContent: "",
      _innerHTML: "",
      hidden: false,
      disabled: false,
      type: "",
      style: {},
      dataset: {},
      attrs: {},
      children: [],
      parentNode: null,
      listeners: {},
      classList: {
        _set: new Set(),
        toggle(cls, on) {
          if (on === undefined) {
            if (this._set.has(cls)) { this._set.delete(cls); return false; }
            this._set.add(cls); return true;
          }
          if (on) this._set.add(cls); else this._set.delete(cls);
          return !!on;
        },
        contains(cls) { return this._set.has(cls); }
      },
      get innerHTML() { return this._innerHTML; },
      set innerHTML(v) {
        this._innerHTML = String(v);
        if (v === "") {
          for (const ch of this.children) ch.parentNode = null;
          this.children.length = 0;
        }
      },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return this.attrs[k] !== undefined ? this.attrs[k] : null; },
      removeAttribute(k) { delete this.attrs[k]; },
      appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
      removeChild(c) {
        const idx = this.children.indexOf(c);
        if (idx >= 0) this.children.splice(idx, 1);
        c.parentNode = null;
        return c;
      },
      contains(target) {
        if (target === this) return true;
        for (const ch of this.children) {
          if (ch === target || (typeof ch.contains === "function" && ch.contains(target))) return true;
        }
        return false;
      },
      addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
      removeEventListener(t, fn) {
        const list = this.listeners[t];
        if (!list) return;
        const i = list.indexOf(fn);
        if (i >= 0) list.splice(i, 1);
      },
      click() {
        const list = this.listeners.click || [];
        list.forEach((fn) => fn({ target: this, preventDefault() {}, stopPropagation() {} }));
      },
      queryAll(pred, acc = []) {
        if (pred(this)) acc.push(this);
        for (const ch of this.children) ch.queryAll(pred, acc);
        return acc;
      }
    };
    return el;
  }
  const head = mkEl("head");
  const body = mkEl("body");
  return {
    head,
    body,
    documentElement: body,
    createElement: (tag) => mkEl(tag),
    getElementById(id) {
      const find = (node) => {
        if (node.id === id) return node;
        for (const ch of node.children || []) {
          const hit = find(ch);
          if (hit) return hit;
        }
        return null;
      };
      return find(head) || find(body);
    },
    addEventListener(t, fn) { (docListeners[t] = docListeners[t] || []).push(fn); },
    removeEventListener(t, fn) {
      const list = docListeners[t];
      if (!list) return;
      const i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    },
    dispatch(t, ev) { (docListeners[t] || []).slice().forEach((fn) => fn(ev)); }
  };
}

function loadClassic(files, extraCtx) {
  const win = { SD: {} };
  const ctx = Object.assign({
    window: win,
    console,
    Date,
    Math,
    JSON,
    URLSearchParams,
    Uint8Array,
    Uint32Array,
    Float32Array,
    Float64Array,
    ArrayBuffer,
    DataView,
    Map,
    Set,
    Promise,
    RangeError,
    setTimeout,
    clearTimeout,
    performance: { now: () => Date.now() }
  }, extraCtx || {});
  ctx.globalThis = ctx;
  ctx.SD = ctx.window.SD;
  vm.createContext(ctx);
  for (const f of files) {
    vm.runInContext(read(f), ctx, { filename: f });
  }
  return ctx;
}

function makeMockThreeForLodge() {
  class SphereGeometry { dispose() {} }
  class MeshBasicMaterial { dispose() {} }
  class Vector3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  }
  class Quaternion { constructor() {} }
  class Matrix4 {
    constructor() { this.elements = new Float32Array(16); }
    compose() { return this; }
  }
  class InstancedMesh {
    constructor(g, m, count) {
      this.geometry = g; this.material = m; this.count = count; this.parent = null;
      this.instanceMatrix = { needsUpdate: false, setUsage() {} };
    }
    setMatrixAt() {}
  }
  const scene = {
    children: [],
    add(o) { o.parent = scene; this.children.push(o); },
    remove(o) { const i = this.children.indexOf(o); if (i >= 0) this.children.splice(i, 1); o.parent = null; }
  };
  return {
    THREE: { SphereGeometry, MeshBasicMaterial, Vector3, Quaternion, Matrix4, InstancedMesh, DynamicDrawUsage: 35048 },
    scene
  };
}

/* =========================================================================
   1. hat: "founder" (Founder Crown) in js/core/kid.js
   ========================================================================= */

test("hat: 'founder' is registered in GEAR_SHOP.hat, LOOK.hats, and normLook without altering starter or paid counts", () => {
  const { SD } = loadGame();
  const hats = SD.Kid.GEAR_SHOP.hat;
  const founder = hats.find((h) => h.id === "founder");
  assert.ok(founder, "GEAR_SHOP.hat must include founder");
  assert.equal(founder.name, "Founder Crown");
  assert.equal(founder.icon, "❄️");
  assert.equal(founder.price, 0);
  assert.equal(founder.secretReward, true);
  assert.equal(founder.key, "hat:founder");
  assert.equal(founder.blurb, "Golden snowflake crown for Founding Snow Friends!");

  // Starter free hats (price === 0 && !secretReward) and paid shop hats stay untouched.
  const starterIds = [...hats].filter((h) => h.price === 0 && !h.secretReward).map((h) => h.id);
  assert.deepEqual(starterIds, ["none", "beanie", "earmuffs", "beanie_muffs"]);
  const paidHats = [...hats].filter((h) => h.price > 0);
  assert.equal(paidHats.length, 11, "paid hat shop count stays unchanged");
  const secretHats = [...hats].filter((h) => h.secretReward).map((h) => h.id);
  assert.deepEqual(secretHats, ["aurora_crown", "founder"]);

  // LOOK.hats includes ["founder", "Founder Crown"] and normLook preserves hat: "founder".
  const lookPair = [...SD.Kid.LOOK.hats].find(([id]) => id === "founder");
  assert.deepEqual([...lookPair], ["founder", "Founder Crown"]);
  const normed = SD.Kid.normLook({ hat: "founder" });
  assert.equal(normed.hat, "founder");

  // Save normalization also preserves hat: "founder".
  const savedPlayer = SD.save.normPlayer({ name: "Ada", look: { hat: "founder" } });
  assert.equal(savedPlayer.look.hat, "founder");

  // Kit bridge maps normalized hat: "founder" to hat_founder asset cleanly.
  if (SD.KitBridge && typeof SD.KitBridge.mapLook === "function") {
    const mapped = SD.KitBridge.mapLook(normed, 0);
    assert.equal(mapped.wear.head_top, "hat_founder");
  }
});

test("ACC.hat.founder() builds valid golden-snowflake circlet parts and Kid renders with PERCH_HATS cleanly", () => {
  const { SD } = loadGame();
  assert.equal(typeof SD.Kid.ACC.hat.founder, "function", "ACC.hat.founder must exist");
  const parts = SD.Kid.ACC.hat.founder();
  assert.ok(Array.isArray(parts) && parts.length >= 10, `expected >=10 geometry parts, got ${parts && parts.length}`);
  for (const pt of parts) {
    assert.ok(pt && pt.g && pt.g.attributes && pt.g.attributes.position, "each part must have a valid BufferGeometry");
    assert.ok(pt.g.attributes.position.count > 0, "each part must have vertices");
    assert.ok(Array.isArray(pt.p) && pt.p.length === 3, "each part must have a 3D position");
    assert.equal(typeof pt.c, "number", "each part must have a numeric base color");
  }

  // Verify PERCH_HATS & perch() include founder in source and building Kids across hair styles never throws.
  const kidSrc = read("js/core/kid.js");
  assert.match(kidSrc, /PERCH_HATS\s*=\s*\{[^}]*\bfounder\s*:\s*1/);
  assert.match(kidSrc, /function\s+perch\([^)]*\)\s*\{[^}]*hat\s*===\s*"founder"/);

  for (const hairStyle of ["bob", "afro", "spiky", "buns", "ponytail"]) {
    const look = SD.Kid.normLook({ hat: "founder", hairStyle });
    assert.equal(look.hat, "founder");
    assert.doesNotThrow(() => {
      const k = new SD.Kid.Kid(look);
      assert.ok(k && k.root, `Kid built cleanly with founder hat and ${hairStyle} hair`);
    });
  }
});

/* =========================================================================
   2. Live Sound Caption trigger: js/core/lodge_cozy.js ("fireplace")
   ========================================================================= */

test("lodge_cozy.js triggers SD.Captions.show('fireplace') once per hearth activation, never per frame, and safe no-op when absent/disabled", () => {
  const calls = [];
  const win = {
    SD: {
      Captions: {
        show(cueId, text, opts) {
          calls.push({ cueId, text, opts });
          return { shown: true, cueId };
        }
      }
    }
  };
  win.window = win;
  vm.createContext(win);
  vm.runInContext(read("js/core/lodge_cozy.js"), win, { filename: "js/core/lodge_cozy.js" });
  const LC = win.SD.LodgeCozy;
  const { THREE, scene } = makeMockThreeForLodge();

  // 1) Mount fires once; re-mount, 120 step/sampleFire frames, and static applyHearth do NOT re-fire.
  const cozy = LC.create();
  assert.equal(calls.length, 0, "create() alone does not fire before hearth activation");
  cozy.mount(scene, THREE);
  assert.deepEqual(calls.map((c) => c.cueId), ["fireplace"]);

  cozy.mount(scene, THREE); // re-mount must not duplicate
  const targets = {
    fireLight: { intensity: 0, color: { setRGB() {} } },
    hearthHalo: { material: { opacity: 0 } },
    flickerHalos: { material: { opacity: 0 } }
  };
  for (let i = 0; i < 120; i++) {
    cozy.step(1 / 60);
    const s = cozy.sampleFire(i * 0.016);
    cozy.applyHearth(targets, s);
    LC.applyHearth(targets, s);
  }
  assert.equal(calls.length, 1, "fireplace caption must fire strictly once per Lodge activation, never per frame");

  // 2) After dispose(), entering Lodge again with a fresh controller fires once more.
  cozy.dispose();
  const cozy2 = LC.create();
  cozy2.applyHearth(targets, cozy2.sampleFire(0.5));
  cozy2.applyHearth(targets, cozy2.sampleFire(1.0));
  assert.equal(calls.length, 2, "new Lodge activation via applyHearth fires once");
  cozy2.dispose();

  // 3) Static SD.LodgeCozy.applyHearth fires once when no mounted controller is active, then throttles.
  LC.applyHearth(targets, LC.sampleFire(0.2));
  LC.applyHearth(targets, LC.sampleFire(0.4));
  LC.applyHearth(targets, LC.sampleFire(0.6));
  assert.equal(calls.length, 3, "static applyHearth fires once per activation");

  // 4) Safe no-op when SD.Captions is absent or disabled.
  win.SD.Captions = undefined;
  const cozyNoCap = LC.create();
  assert.doesNotThrow(() => {
    cozyNoCap.mount(scene, THREE);
    cozyNoCap.applyHearth(targets, cozyNoCap.sampleFire(1));
    cozyNoCap.updateKeeper(10, 0, 0, true);
    cozyNoCap.dispose();
  });
});

/* =========================================================================
   3. Live Sound Caption trigger: js/core/weather_director.js ("flurry")
   ========================================================================= */

test("weather_director.js triggers SD.Captions.show('flurry') only on transition into cozy_flurry, never per frame or on sampleAtServerMs", () => {
  const calls = [];
  const win = {
    SD: {
      Captions: {
        show(cueId, text, opts) {
          calls.push({ cueId, text, opts });
          return { shown: true, cueId };
        }
      }
    }
  };
  win.window = win;
  vm.createContext(win);
  vm.runInContext(read("js/core/weather_director.js"), win, { filename: "js/core/weather_director.js" });
  const WD = win.SD.WeatherDirector;

  // Boot state is crisp_sunny -> zero captions on load.
  assert.equal(calls.length, 0);

  // sampleAtServerMs into flurry window is read-only -> never triggers captions.
  WD.sampleAtServerMs(360 * 1000, 0);
  assert.equal(calls.length, 0, "sampleAtServerMs must not trigger captions");

  // Advance frame-by-frame across full 840s cycle: must fire strictly ONCE upon entering cozy_flurry.
  const s0 = WD.getState();
  for (let sec = 0; sec < 840; sec++) {
    const s = WD.update(1);
    assert.equal(s, s0, "zero-alloc state identity preserved");
  }
  assert.deepEqual(calls.map((c) => c.cueId), ["flurry"]);

  // Cycling a second full 840s loop triggers strictly ONCE more when re-entering cozy_flurry.
  for (let sec = 0; sec < 840; sec++) {
    WD.update(1);
  }
  assert.equal(calls.length, 2, "fires once per transition into cozy_flurry across cycles");

  // setMood("cozy_flurry") from non-flurry fires once; repeated calls while in flurry do NOT fire.
  WD.setMood("crisp_sunny", 0);
  WD.setMood("cozy_flurry", 0.1);
  WD.setMood("cozy_flurry", 0.5);
  for (let i = 0; i < 60; i++) WD.update(1 / 60);
  assert.equal(calls.length, 3, "setMood into cozy_flurry fires once and never per frame");

  // Locked timeOfDay prevents flurry transition -> no caption fires.
  WD.setTimeOfDay("morning");
  WD.setMood("cozy_flurry", 0.2);
  WD.update(10);
  assert.equal(calls.length, 3, "locked timeOfDay must not fire flurry caption");

  // Safe no-op when SD.Captions is absent.
  win.SD.Captions = null;
  WD.setTimeOfDay("cycle");
  assert.doesNotThrow(() => {
    WD.setMood("crisp_sunny", 0);
    WD.setMood("cozy_flurry", 0.1);
    WD.update(5);
  });
});

/* =========================================================================
   4. Live Sound Caption trigger: js/net/social_town.js ("doorbell")
   ========================================================================= */

test("social_town.js triggers SD.Captions.show('doorbell') on neighbor doorbell ring and sticker events, with real SD.Captions on/off & cooldowns", async () => {
  const doc = makeFakeDoc();
  let tNow = 10000;
  const ctx = loadClassic([
    "js/core/comfort_captions.js",
    "js/net/proto.js",
    "js/net/layouts.js",
    "js/net/porch_audio.js",
    "js/net/stickers.js",
    "js/net/houses.js",
    "js/net/social_town.js",
    "js/net/neighborhood_ui.js"
  ], { document: doc });
  const SD = ctx.window.SD;

  // Track every SD.Captions.show call while preserving real Captions behavior (enabled vs disabled).
  const shown = [];
  const origShow = SD.Captions.show;
  SD.Captions.show = function (cueId, text, opts) {
    const res = origShow.call(SD.Captions, cueId, text, opts);
    shown.push({ cueId, shown: !!res, text: res ? res.text : "" });
    return res;
  };

  const mockApi = SD.NeighborhoodUI.createLoopMock();
  SD.Stickers.configure({ api: mockApi, now: () => tNow });
  const street = await mockApi.send("GET", "/neighborhoods/101/houses");
  const neighborLot = street.lots.find((l) => l.occupied && l.house && !l.house.is_mine);
  const myLot = street.lots.find((l) => l.occupied && l.house && l.house.is_mine);
  const geom = SD.TownLayouts.getLot(street.layout_idx, neighborLot.lot);

  const listeners = {};
  const live = {
    getRemotes: () => [],
    getTransport: () => "ws",
    sendAct: () => true,
    sendEmote: () => true,
    on(k, fn) { (listeners[k] = listeners[k] || []).push(fn); },
    off(k, fn) { listeners[k] = (listeners[k] || []).filter((f) => f !== fn); },
    emit(k, a) { (listeners[k] || []).slice().forEach((fn) => fn(a)); }
  };

  const ctrl = SD.SocialTown.mount({
    document: doc,
    live,
    audio: { porchJingle() {}, sfx: { chime() {}, sparkle() {} } },
    ui: { toast() {} },
    street,
    now: () => tNow
  });

  // Step onto neighbor porch
  ctrl.update(0.05, { x: geom.door[0], z: geom.door[1], yaw: 0 });

  // A) With Sound Captions disabled, ringDoorbell safely invokes SD.Captions.show("doorbell") -> pill remains hidden.
  assert.equal(SD.Captions.isEnabled(), false);
  assert.equal(ctrl.ringDoorbell().ok, true);
  assert.equal(shown.length, 1);
  assert.equal(shown[0].cueId, "doorbell");
  assert.equal(shown[0].shown, false, "disabled captions must not display pill");
  assert.equal(SD.Captions.isVisible(), false);

  // Cooldown throttled ring must NOT call SD.Captions.show at all.
  assert.equal(ctrl.ringDoorbell().reason, "cooldown");
  assert.equal(shown.length, 1, "rate-limited doorbell ring must not spam captions");

  // B) Enable Sound Captions via ComfortPanel/Access -> doorbell ring shows live pill!
  SD.Access = { is: (f) => f === "captions" };
  assert.equal(SD.Captions.isEnabled(), true);
  tNow += 4500;
  assert.equal(ctrl.ringDoorbell().ok, true);
  assert.equal(shown.length, 2);
  assert.equal(shown[1].cueId, "doorbell");
  assert.equal(shown[1].shown, true);
  assert.equal(shown[1].text, "🔔 Neighbor rang your doorbell!");
  assert.equal(SD.Captions.isVisible(), true);

  // C) Neighbor sticker sent via porch tray triggers SD.Captions.show("doorbell").
  assert.equal(ctrl.openStickerTray(), true);
  const stickerBtns = doc.body.queryAll((el) => el.className.includes("sd-sticker-tray-btn"));
  assert.equal(stickerBtns.length, 8);
  stickerBtns[0].click();
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(shown.length, 3);
  assert.equal(shown[2].cueId, "doorbell");
  assert.equal(shown[2].shown, true);

  // D) Incoming neighbor doorbell & incoming neighbor sticker on our own lot trigger SD.Captions.show("doorbell").
  live.emit("act", { slot: 2, action: SD.SocialTown.ACT.RING_BELL, target: myLot.lot, arg: 0 });
  assert.equal(shown.length, 4);
  assert.equal(shown[3].cueId, "doorbell");

  live.emit("act", { slot: 2, action: SD.SocialTown.ACT.STICKER, target: myLot.lot, arg: 0 });
  assert.equal(shown.length, 5);
  assert.equal(shown[4].cueId, "doorbell");

  // Incoming doorbell/sticker for a DIFFERENT lot does NOT trigger our caption.
  live.emit("act", { slot: 2, action: SD.SocialTown.ACT.RING_BELL, target: neighborLot.lot, arg: 0 });
  live.emit("act", { slot: 2, action: SD.SocialTown.ACT.STICKER, target: neighborLot.lot, arg: 0 });
  assert.equal(shown.length, 5, "events targeting other lots must not trigger local doorbell caption");

  // E) Safe no-op when SD.Captions is absent.
  SD.Captions.clear();
  SD.Captions = undefined;
  tNow += 4500;
  assert.doesNotThrow(() => {
    assert.equal(ctrl.ringDoorbell().ok, true);
    live.emit("act", { slot: 2, action: SD.SocialTown.ACT.RING_BELL, target: myLot.lot, arg: 0 });
    live.emit("act", { slot: 2, action: SD.SocialTown.ACT.STICKER, target: myLot.lot, arg: 0 });
  });

  ctrl.unmount();
});

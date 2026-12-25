/* Unit tests for js/core/winter_places.js (M8 Track 4: Weather Station, Snow Post Office & Interactive Winter Mailbox). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WINTER_PLACES_SRC = fs.readFileSync(path.join(ROOT, "js/core/winter_places.js"), "utf8");
const WEATHER_DIR_SRC = fs.readFileSync(path.join(ROOT, "js/core/weather_director.js"), "utf8");
const QUEST_JOURNAL_SRC = fs.readFileSync(path.join(ROOT, "js/core/quest_journal.js"), "utf8");
const STICKERS_SRC = fs.readFileSync(path.join(ROOT, "js/net/stickers.js"), "utf8");
const INDEX_HTML = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, "assets/kit/manifest.json"), "utf8"));

function makeMockThree() {
  class Vec3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    setScalar(s) { this.x = s; this.y = s; this.z = s; return this; }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  }
  class Euler {
    constructor() { this.x = 0; this.y = 0; this.z = 0; }
  }
  class Object3D {
    constructor() {
      this.name = "";
      this.position = new Vec3();
      this.rotation = new Euler();
      this.scale = new Vec3(1, 1, 1);
      this.children = [];
      this.parent = null;
      this.userData = {};
      this.visible = true;
      this.matrixAutoUpdate = true;
    }
    add(c) { c.parent = this; this.children.push(c); return this; }
    remove(c) {
      const i = this.children.indexOf(c);
      if (i >= 0) this.children.splice(i, 1);
      c.parent = null;
      return this;
    }
    updateMatrix() {}
    updateMatrixWorld() {}
  }
  class Group extends Object3D {}
  class BufferGeometry {
    constructor() { this.userData = { shared: true }; }
  }
  class Mesh extends Object3D {
    constructor(geometry, material) { super(); this.geometry = geometry; this.material = material; }
  }
  return { Vector3: Vec3, Euler, Object3D, Group, BufferGeometry, Mesh };
}

function makeFakeDom() {
  const byId = new Map();
  const listeners = new Map();

  class FakeEl {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase();
      this.id = "";
      this.className = "";
      this.hidden = false;
      this.children = [];
      this.parentNode = null;
      this.attrs = {};
      this._innerHTML = "";
      this._textContent = "";
      this.focused = 0;
      this.onclick = null;
      this._listeners = {};
    }
    setAttribute(k, v) { this.attrs[k] = String(v); if (k === "id") { this.id = String(v); byId.set(this.id, this); } }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    appendChild(child) {
      child.parentNode = this;
      this.children.push(child);
      if (child.id) byId.set(child.id, child);
      return child;
    }
    addEventListener(type, fn) { (this._listeners[type] = this._listeners[type] || []).push(fn); }
    dispatch(type, evt) {
      (this._listeners[type] || []).forEach((fn) => fn.call(this, evt));
      if (type === "click" && typeof this.onclick === "function") this.onclick(evt);
    }
    focus() { this.focused++; doc.activeElement = this; }
    set textContent(v) { this._textContent = String(v == null ? "" : v); }
    get textContent() { return this._textContent; }
    set innerHTML(v) {
      this._innerHTML = String(v == null ? "" : v);
      // Extract id="..." nodes so getElementById works cleanly on rendered modal markup
      const re = /id="([^"]+)"/g;
      let m;
      while ((m = re.exec(this._innerHTML)) !== null) {
        if (!byId.has(m[1])) {
          const stub = new FakeEl("div");
          stub.id = m[1];
          byId.set(m[1], stub);
        }
      }
    }
    get innerHTML() { return this._innerHTML; }
    querySelectorAll(sel) {
      if (sel === ".wp-slot-btn") {
        const out = [];
        const re = /data-slot="([^"]+)"/g;
        let m;
        while ((m = re.exec(this._innerHTML)) !== null) {
          const b = new FakeEl("button");
          b.setAttribute("data-slot", m[1]);
          out.push(b);
        }
        return out;
      }
      return [];
    }
  }

  const head = new FakeEl("head");
  const body = new FakeEl("body");
  const doc = {
    readyState: "complete",
    head,
    body,
    documentElement: body,
    activeElement: null,
    createElement(tag) { return new FakeEl(tag); },
    getElementById(id) { return byId.get(id) || null; },
    addEventListener(type, fn) { (listeners.get(type) || listeners.set(type, []).get(type)).push(fn); }
  };
  return { doc, head, body, FakeEl };
}

function makeFakeAsset(THREE, id) {
  const geo = new THREE.BufferGeometry();
  return {
    id,
    entry: MANIFEST.assets[id] || { id },
    lods: [
      { geometry: geo, position: new THREE.Vector3(), scale: new THREE.Vector3(1, 1, 1) },
      { geometry: geo, position: new THREE.Vector3(), scale: new THREE.Vector3(1, 1, 1) },
      { geometry: geo, position: new THREE.Vector3(), scale: new THREE.Vector3(1, 1, 1) }
    ],
    sockets: {}
  };
}

function createHarness({ enabled = true, withDom = true, withSync = true } = {}) {
  const THREE = makeMockThree();
  const dom = withDom ? makeFakeDom() : null;
  const calls = { asset: [], releasedMats: 0, prevProps: 0, interactives: [], townExits: 0, townEnters: 0 };
  const winListeners = {};
  const syncHandlers = {};

  const Kit = {
    enabled,
    manifest: MANIFEST,
    palette: { slots: [], presets: {} },
    shared: null,
    load: async () => Kit,
    asset: async (id) => {
      calls.asset.push(id);
      return makeFakeAsset(THREE, id);
    },
    material: (pal) => ({ uniforms: { pal: { value: pal } }, disposed: 0, dispose() { this.disposed++; } }),
    releaseMaterial: (m) => { calls.releasedMats++; if (m && m.dispose) m.dispose(); }
  };

  const KitBridge = {
    ensureReady: async () => true,
    upgradeTownProps: () => { calls.prevProps++; }
  };

  const Town = {
    addInteractive: (it) => { calls.interactives.push(it); return it; },
    enter: () => { calls.townEnters++; },
    exit: () => { calls.townExits++; }
  };

  const Sync = withSync ? {
    on: (ev, fn) => { (syncHandlers[ev] = syncHandlers[ev] || []).push(fn); return () => {}; }
  } : null;

  const win = {
    SD: {
      Kit,
      KitBridge,
      Town,
      Sync,
      save: {
        settings: { calmMode: false, timeOfDay: "cycle" },
        player: {
          name: "TestKid",
          coins: 50,
          questJournal: null,
          stickers: { total: 3, counts: { snowflake: 2, star: 1 } }
        }
      },
      E: { reduceMotion: false, scene: { fog: null } }
    },
    THREE,
    document: dom ? dom.doc : undefined,
    addEventListener: (type, fn) => { (winListeners[type] = winListeners[type] || []).push(fn); },
    removeEventListener: (type, fn) => {
      if (!winListeners[type]) return;
      winListeners[type] = winListeners[type].filter((f) => f !== fn);
    }
  };
  win.window = win;
  win.globalThis = win;

  vm.runInNewContext(WEATHER_DIR_SRC, win);
  vm.runInNewContext(QUEST_JOURNAL_SRC, win);
  vm.runInNewContext(STICKERS_SRC, win);
  vm.runInNewContext(WINTER_PLACES_SRC, win);

  return {
    win,
    SD: win.SD,
    WP: win.SD.WinterPlaces,
    Kit,
    KitBridge,
    Town,
    THREE,
    dom,
    calls,
    emitKey(key) {
      let prevented = false;
      (winListeners.keydown || []).slice().forEach((fn) => fn({ key, preventDefault() { prevented = true; } }));
      return prevented;
    },
    emitSyncGift(gift) {
      (syncHandlers.gift || []).forEach((fn) => fn(gift));
    }
  };
}

test("manifest includes sculpted prop_weather_station & prop_post_office GLBs grounded at y=0 and within budget", () => {
  for (const id of ["prop_weather_station", "prop_post_office"]) {
    const entry = MANIFEST.assets[id];
    assert.ok(entry, `manifest must include ${id}`);
    assert.equal(entry.class, "building");
    assert.equal(entry.tris.length, 3);
    assert.ok(entry.tris[0] > 0 && entry.tris[0] <= 6000, `${id} lod0 tris within building budget`);
    assert.ok(entry.tris[1] <= entry.tris[0] * 0.62, `${id} lod1 ratio <= 62%`);
    assert.ok(entry.tris[2] <= entry.tris[0] * 0.30, `${id} lod2 ratio <= 30%`);
    assert.ok(entry.bytes <= 260 * 1024, `${id} bytes within 260 KB budget`);
    assert.ok(Math.abs(entry.lo[1]) <= 0.012, `${id} must stand on y=0 (lo.y=${entry.lo[1]})`);
  }
});

test("index.html loads winter_places.js right after kit_games.js and before home_decorate.js", () => {
  const iGames = INDEX_HTML.indexOf('<script src="js/core/kit_games.js"></script>');
  const iPlaces = INDEX_HTML.indexOf('<script src="js/core/winter_places.js"></script>');
  const iHome = INDEX_HTML.indexOf('<script src="js/core/home_decorate.js"></script>');
  assert.ok(iGames > 0 && iPlaces > iGames && iHome > iPlaces, "script order must be kit_games -> winter_places -> home_decorate");
  const between = INDEX_HTML.slice(iGames + '<script src="js/core/kit_games.js"></script>'.length, iPlaces).trim();
  assert.equal(between, "", "winter_places.js must appear right after kit_games.js");
});

test("pilot mode (SD.Kit.enabled === false) is 100% inert: zero fetches, zero mounts, zero DOM mutations", async () => {
  const h = createHarness({ enabled: false });
  const scene = new h.THREE.Group();
  const root = new h.THREE.Group();
  scene.add(root);

  assert.equal(h.WP.isEnabled(), false);
  assert.equal(h.KitBridge.upgradeTownProps._winterPlacesWrapped, undefined, "must not wrap upgradeTownProps on pilot");
  h.KitBridge.upgradeTownProps(root, { x: 4, z: 4 }, { x: 0, z: -51.5 });
  assert.equal(await h.WP.mountInTown(root), false);
  assert.equal(h.calls.asset.length, 0);
  assert.equal(h.calls.interactives.length, 0);
  assert.equal(root.children.length, 0);
  assert.equal(h.dom.body.children.length, 0);
  assert.equal(h.dom.head.children.length, 0);
});

test("?kit=1 mounts both kiosks in open Village Square fringe spots (strictly 2 draw calls) with clean teardown and re-entry", async () => {
  const h = createHarness({ enabled: true });
  const scene = new h.THREE.Group();
  const root = new h.THREE.Group();
  scene.add(root);

  // Check zero overlap with key Village Square objects (Holiday Tree, Neighborhood Tree, Firepit, Benches, Lamps, Snowman, Lanterns, Sleigh)
  const avoid = [
    [4, 4, 3.2, "HolidayTree"],
    [10, -15, 3.6, "NeighborhoodTree"],
    [16.5, 6.5, 2.0, "Firepit"],
    [16.5, 3.6, 1.4, "Bench1"],
    [19.4, 7.0, 1.4, "Bench2"],
    [14.0, 8.9, 1.4, "Bench3"],
    [-6.5, 10.5, 1.4, "Bench4"],
    [11.5, 15.5, 1.4, "Bench5"],
    [-3.8, 9.8, 1.3, "KitSnowman"],
    [10.4, 10.8, 1.1, "KitLantern1"],
    [-2.4, -2.8, 1.1, "KitLantern2"],
    [-17.4, 3.2, 3.0, "Sleigh"]
  ];
  for (const spec of h.WP.PLACE_SPECS) {
    for (const [ox, oz, rad, label] of avoid) {
      const clearance = Math.hypot(spec.x - ox, spec.z - oz) - rad;
      assert.ok(clearance >= 3.5, `${spec.id} must clear ${label} by >= 3.5u (got ${clearance.toFixed(2)}u)`);
    }
  }
  assert.ok(
    Math.hypot(h.WP.PLACE_SPECS[0].x - h.WP.PLACE_SPECS[1].x, h.WP.PLACE_SPECS[0].z - h.WP.PLACE_SPECS[1].z) >= 8.0,
    "the two kiosks must not overlap each other"
  );

  // Mount via KitBridge.upgradeTownProps wrap
  h.KitBridge.upgradeTownProps(root, { x: 4, z: 4 }, { x: 0, z: -51.5 });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(h.calls.prevProps, 1, "previous upgradeTownProps wrapper must still run");
  assert.equal(root.children.length, 2, "strictly 2 draw calls total (1 mesh per kiosk)");
  assert.deepEqual(
    root.children.map((c) => c.name).sort(),
    ["sd_kit_prop_post_office", "sd_kit_prop_weather_station"]
  );
  assert.equal(h.calls.interactives.length, 2, "both kiosks register Town interactive points");

  // Open modal, then exit Town -> clean teardown removes both meshes, releases both materials, closes modal
  h.WP.openMailbox();
  assert.equal(h.WP.isOpen(), true);
  h.Town.exit();
  assert.equal(h.calls.townExits, 1);
  assert.equal(root.children.length, 0, "teardown removes both mounted meshes");
  assert.equal(h.calls.releasedMats, 2, "teardown releases both kit materials");
  assert.equal(h.WP.isOpen(), false, "teardown closes open modal");

  // Re-entering Town cleanly re-mounts strictly 2 meshes (no duplicates)
  h.Town.enter();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(h.calls.townEnters, 1);
  assert.equal(root.children.length, 2, "re-entry cleanly restores strictly 2 draw calls");
});

test("Winter Mailbox & Weather Forecast modals pull live gifts, stickers, postcards & weather with zero free text and zero grades", () => {
  const h = createHarness({ enabled: true });

  // Inject a teacher coin gift with an arbitrary/untrusted free-text reason AND one closed-set reason
  h.emitSyncGift({ id: "g-1", coins: 15, reason: "great_effort" });
  h.WP.recordTeacherGift({ id: "g-2", coins: 10, reason: "Hey Bob meet me at 3pm Grade 4 secret!" });

  // Stamp one daily postcard in QuestJournal
  const today = h.SD.QuestJournal.todayCards("2026-12-25");
  const rec = h.SD.QuestJournal.recordEvent(null, today[0].event, { day: "2026-12-25" });
  h.SD.save.player.questJournal = rec.state;

  // Trigger openMailbox with a focusable trigger button
  const trigger = h.dom.doc.createElement("button");
  trigger.focus();
  assert.equal(h.WP.openMailbox({ trigger, day: "2026-12-25" }), true);
  assert.equal(h.WP.isOpen(), true);
  assert.equal(h.WP.activeTab(), "mailbox");

  const bodyHtml = h.dom.doc.getElementById("wpBody").innerHTML;
  const styleText = h.dom.doc.getElementById("sdWinterPlacesStyle").textContent;
  assert.ok(bodyHtml.includes("Great Effort!"), "closed-set teacher gift reason shown");
  assert.ok(bodyHtml.includes("Teacher Star Gift!"), "unknown free-text reason falls back to safe closed-set label");
  assert.ok(!bodyHtml.includes("Hey Bob"), "arbitrary free text must NEVER appear in mailbox");
  assert.ok(bodyHtml.includes("+15 coins"), "teacher gift coin count shown");
  assert.ok(bodyHtml.includes("Snowflake ×2"), "private neighbor sticker count shown");
  assert.ok(bodyHtml.includes("★ Stamped"), "stamped keepsake postcard shown");
  assert.ok(!/<input\b|<textarea\b|contenteditable/i.test(bodyHtml), "zero free-text inputs in mailbox");
  assert.ok(!/\b(grade|kindergarten|k-?1|g[1-5])\b/i.test(bodyHtml), "zero visible grade levels (D60) in mailbox");
  assert.ok(styleText.includes("min-height:44px") && styleText.includes("min-width:44px"), "touch targets >= 44px");

  // Switch to Weather Forecast and verify all 4 alpine forecast states from live SD.WeatherDirector
  h.SD.WeatherDirector.setMood("cozy_flurry", 0.2);
  assert.equal(h.WP.openWeather({ trigger }), true);
  assert.equal(h.WP.activeTab(), "weather");
  let wx = h.WP.getWeatherForecast();
  assert.equal(wx.currentSlotId, "flurry");
  assert.equal(wx.slots.length, 4);
  assert.deepEqual(Array.from(wx.slots, (s) => s.label), ["Morning", "Flurry", "Golden Dusk", "Aurora Night"]);

  h.SD.WeatherDirector.setMood("golden_hour", 0.1);
  assert.equal(h.WP.getWeatherForecast().currentSlotId, "golden_dusk");
  h.SD.WeatherDirector.setMood("aurora_twilight", 0.1);
  assert.equal(h.WP.getWeatherForecast().currentSlotId, "aurora_night");
  h.SD.WeatherDirector.setMood("crisp_sunny", 0.1);
  assert.equal(h.WP.getWeatherForecast().currentSlotId, "morning");

  const wxHtml = h.dom.doc.getElementById("wpBody").innerHTML;
  assert.ok(!/<input\b|<textarea\b|contenteditable/i.test(wxHtml), "zero free-text inputs in weather modal");
  assert.ok(!/\b(grade|kindergarten|k-?1|g[1-5])\b/i.test(wxHtml), "zero visible grade levels (D60) in weather modal");

  // Escape closes modal cleanly and restores focus to trigger
  const prevented = h.emitKey("Escape");
  assert.equal(prevented, true);
  assert.equal(h.WP.isOpen(), false);
  assert.equal(h.dom.doc.getElementById("winterPlacesModal").hidden, true);
  assert.equal(h.dom.doc.activeElement, trigger, "Escape restores focus to trigger element");
});

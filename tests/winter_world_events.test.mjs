/* Unit tests for M11 World Events:
 *   - SD.SnowballMeadow (M-35)
 *   - SD.LittleFinds (W-27, D74)
 *   - SD.EventsCalendar (W-31)
 *   - SD.WinterWorldEvents Hub Modal & Journal Hub Wiring
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const INDEX_HTML = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const WORLD_EVENTS_SRC = fs.readFileSync(path.join(ROOT, "js/core/winter_world_events.js"), "utf8");
const COMFORT_SRC = fs.readFileSync(path.join(ROOT, "js/core/comfort_captions.js"), "utf8");
const QUEST_JOURNAL_SRC = fs.readFileSync(path.join(ROOT, "js/core/quest_journal.js"), "utf8");
const AAA_UI_MOUNT_SRC = fs.readFileSync(path.join(ROOT, "js/core/aaa_ui_mount.js"), "utf8");

function makeDom() {
  const byId = new Map();
  const winListeners = {};

  class FakeClassList {
    constructor() { this._set = new Set(); }
    add(...cls) { cls.forEach((c) => this._set.add(c)); }
    remove(...cls) { cls.forEach((c) => this._set.delete(c)); }
    contains(c) { return this._set.has(c); }
    toggle(c, force) {
      const on = force === undefined ? !this._set.has(c) : !!force;
      if (on) this._set.add(c); else this._set.delete(c);
      return on;
    }
  }

  class FakeEl {
    constructor(tag) {
      this.tagName = String(tag || "div").toUpperCase();
      this._id = "";
      this.className = "";
      this.type = "";
      this.hidden = false;
      this.disabled = false;
      this.isConnected = true;
      this.style = {};
      this.children = [];
      this.parentNode = null;
      this.attrs = {};
      this.classList = new FakeClassList();
      this._innerHTML = "";
      this._textContent = "";
      this.onclick = null;
      this._listeners = {};
      this.focusCount = 0;
    }
    get id() { return this._id; }
    set id(v) {
      const s = String(v || "");
      if (this._id && byId.get(this._id) === this) byId.delete(this._id);
      this._id = s;
      if (s) byId.set(s, this);
    }
    setAttribute(k, v) {
      this.attrs[k] = String(v);
      if (k === "id") this.id = String(v);
      if (k === "class") {
        this.className = String(v);
        this.className.split(/\s+/).filter(Boolean).forEach((c) => this.classList.add(c));
      }
    }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    removeAttribute(k) { delete this.attrs[k]; }
    appendChild(child) {
      if (!child) return child;
      if (child.parentNode && child.parentNode !== this) child.parentNode.removeChild(child);
      child.parentNode = this;
      if (!this.children.includes(child)) this.children.push(child);
      if (child.id) byId.set(child.id, child);
      return child;
    }
    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx >= 0) this.children.splice(idx, 1);
      child.parentNode = null;
      if (child.id && byId.get(child.id) === child) byId.delete(child.id);
      return child;
    }
    addEventListener(type, fn) {
      (this._listeners[type] = this._listeners[type] || []).push(fn);
    }
    focus() {
      this.focusCount++;
      doc.activeElement = this;
    }
    click() {
      if (typeof this.onclick === "function") this.onclick({ target: this });
      (this._listeners.click || []).forEach((fn) => fn.call(this, { target: this }));
    }
    get textContent() { return this._textContent; }
    set textContent(v) { this._textContent = String(v == null ? "" : v); }
    get innerHTML() { return this._innerHTML; }
    set innerHTML(v) {
      this._innerHTML = String(v == null ? "" : v);
      this.children.length = 0;
      const re = /\b(button|div|section)\b[^>]*\bid="([^"]+)"/gi;
      const idRe = /\bid="([^"]+)"/g;
      const seenIds = new Set();
      let m;
      while ((m = re.exec(this._innerHTML)) !== null) {
        const stub = new FakeEl(m[1]);
        stub.id = m[2];
        stub.parentNode = this;
        this.children.push(stub);
        seenIds.add(m[2]);
      }
      while ((m = idRe.exec(this._innerHTML)) !== null) {
        if (seenIds.has(m[1])) continue;
        const stub = new FakeEl("div");
        stub.id = m[1];
        stub.parentNode = this;
        this.children.push(stub);
        seenIds.add(m[1]);
      }
      // Also surface .wwe-find-btn buttons inside rendered body for click testing
      const findRe = /class="([^"]*wwe-find-btn[^"]*)"[^>]*data-find-id="([^"]+)"/g;
      while ((m = findRe.exec(this._innerHTML)) !== null) {
        const btn = new FakeEl("button");
        btn.setAttribute("class", m[1]);
        btn.setAttribute("data-find-id", m[2]);
        btn.parentNode = this;
        this.children.push(btn);
      }
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    querySelectorAll(sel) {
      const out = [];
      const walk = (node) => {
        for (const ch of node.children || []) {
          const cls = (ch.className || "").split(/\s+/);
          const match =
            (sel === "button" && ch.tagName === "BUTTON") ||
            (sel.startsWith(".") && cls.includes(sel.slice(1))) ||
            (sel.startsWith("#") && ch.id === sel.slice(1));
          if (match) out.push(ch);
          walk(ch);
        }
      };
      walk(this);
      return out;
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
    addEventListener() {}
  };

  return { doc, head, body, byId, winListeners };
}

function makeStorage() {
  const map = new Map();
  return {
    _map: map,
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); }
  };
}

function makeMockThree() {
  const counts = { geos: 0, geosDisposed: 0, mats: 0, matsDisposed: 0, meshes: 0 };
  class Vec3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  }
  class Obj3D {
    constructor() {
      this.position = new Vec3();
      this.rotation = new Vec3();
      this.scale = new Vec3(1, 1, 1);
      this.children = [];
      this.parent = null;
      this.userData = {};
    }
    add(c) { c.parent = this; this.children.push(c); }
    remove(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parent = null; }
  }
  class Group extends Obj3D {}
  class BufferGeometry {
    constructor() { this.attrs = {}; this.disposed = false; counts.geos++; }
    setAttribute(k, v) { this.attrs[k] = v; }
    rotateX() {}
    dispose() { if (!this.disposed) { this.disposed = true; counts.geosDisposed++; } }
  }
  class PlaneGeometry extends BufferGeometry {
    constructor(w, h) { super(); this.w = w; this.h = h; }
  }
  class Float32BufferAttribute {
    constructor(arr, size) { this.array = arr; this.itemSize = size; }
  }
  class Mat {
    constructor(opts) { this.opts = opts || {}; this.disposed = false; counts.mats++; }
    dispose() { if (!this.disposed) { this.disposed = true; counts.matsDisposed++; } }
  }
  class Mesh extends Obj3D {
    constructor(geo, mat) { super(); this.geometry = geo; this.material = mat; counts.meshes++; }
  }
  return {
    THREE: {
      Group,
      BufferGeometry,
      PlaneGeometry,
      Float32BufferAttribute,
      MeshLambertMaterial: Mat,
      MeshBasicMaterial: Mat,
      Mesh
    },
    counts
  };
}

function bootEnv({
  kitEnabled = false,
  withJournal = false,
  withCaptions = true,
  settings = {},
  player = null
} = {}) {
  const dom = makeDom();
  const storage = makeStorage();
  const mock3 = makeMockThree();

  const dock = dom.doc.createElement("nav");
  dock.id = "dock";
  const journalBtn = dom.doc.createElement("button");
  journalBtn.id = "journalBtn";
  dock.appendChild(journalBtn);
  dom.body.appendChild(dock);

  const hud = dom.doc.createElement("header");
  hud.id = "hud";
  dom.body.appendChild(hud);

  let persistCalls = 0;
  const activePlayer = player || {
    id: "kid-alpha",
    name: "Snowy",
    coins: 25,
    access: { captions: true }
  };

  let townExitCalls = 0;
  const captionCalls = [];

  const win = {
    console, Math, Date, JSON, Object, Array, Number, String, Boolean, RegExp, Set, Map, Promise,
    document: dom.doc,
    localStorage: storage,
    THREE: mock3.THREE,
    setTimeout() { return 1; },
    clearTimeout() {},
    matchMedia: () => ({ matches: false }),
    addEventListener(type, fn) {
      (dom.winListeners[type] = dom.winListeners[type] || []).push(fn);
    },
    removeEventListener(type, fn) {
      if (!dom.winListeners[type]) return;
      dom.winListeners[type] = dom.winListeners[type].filter((f) => f !== fn);
    },
    SD: {
      Kit: { enabled: kitEnabled },
      KitBridge: { upgradeTownProps() { return true; } },
      Town: {
        enter() { return true; },
        exit() { townExitCalls++; return true; }
      },
      E: { reduceMotion: false },
      save: {
        player: activePlayer,
        settings: Object.assign({ calmMode: false, reduceMotion: false, santaVisits: true }, settings),
        persist() { persistCalls++; },
        dayKey: () => "2026-12-20",
        updateAccess(p, patch) { p.access = Object.assign({}, p.access || {}, patch); }
      },
      Access: {
        is(flag) { return !!(activePlayer.access && activePlayer.access[flag]); },
        current() { return activePlayer.access || {}; },
        announce() {},
        stopScan() {},
        onChange() { return () => {}; }
      },
      A: {
        sfx: { tap() {}, pop() {}, chime() {}, cheer() {} }
      },
      UI: { hideAll() {}, toast() {} }
    }
  };
  win.window = win.self = win.globalThis = win;

  const ctx = vm.createContext(win);
  if (withCaptions) {
    vm.runInContext(COMFORT_SRC, ctx, { filename: "js/core/comfort_captions.js" });
    const origShow = win.SD.Captions.show;
    win.SD.Captions.show = (cueId, text, opts) => {
      captionCalls.push({ cueId, text });
      return origShow(cueId, text, opts);
    };
  }
  vm.runInContext(WORLD_EVENTS_SRC, ctx, { filename: "js/core/winter_world_events.js" });
  if (withJournal) {
    vm.runInContext(QUEST_JOURNAL_SRC, ctx, { filename: "js/core/quest_journal.js" });
    vm.runInContext(AAA_UI_MOUNT_SRC, ctx, { filename: "js/core/aaa_ui_mount.js" });
  }

  return {
    SD: win.SD,
    dom,
    dock,
    hud,
    journalBtn,
    storage,
    mock3,
    captionCalls,
    activePlayer,
    getPersistCalls: () => persistCalls,
    getTownExitCalls: () => townExitCalls,
    pressEscape() {
      const fns = (dom.winListeners.keydown || []).slice();
      fns.forEach((fn) => fn({ key: "Escape", preventDefault() {}, stopPropagation() {} }));
    }
  };
}

function addDays(dayKey, delta) {
  const [y, m, d] = dayKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

/* =========================================================================
 * 1) Script wiring & pilot inertness
 * ========================================================================= */
test("index.html loads winter_world_events.js right after comfort_captions.js", () => {
  const cIdx = INDEX_HTML.indexOf('<script src="js/core/comfort_captions.js"></script>');
  const wIdx = INDEX_HTML.indexOf('<script src="js/core/winter_world_events.js"></script>');
  assert.ok(cIdx > 0, "comfort_captions.js script tag present");
  assert.ok(wIdx > cIdx, "winter_world_events.js must appear after comfort_captions.js");
  const between = INDEX_HTML.slice(cIdx + '<script src="js/core/comfort_captions.js"></script>'.length, wIdx).trim();
  assert.equal(between, "", "winter_world_events.js must be immediately after comfort_captions.js");
});

test("Strictly inert on pilot '/': zero DOM/HUD mutations and zero 3D meshes until ?kit=1 or opened", () => {
  const env = bootEnv({ kitEnabled: false });
  assert.equal(env.dock.children.length, 1, "Town #dock unchanged");
  assert.equal(env.hud.children.length, 0, "Town #hud unchanged");
  assert.equal(env.dom.doc.getElementById("winterWorldEventsModal"), null, "modal not mounted until opened");
  assert.equal(env.dom.doc.getElementById("sdWinterWorldEventsStyle"), null, "styles not injected until opened");

  const sceneGroup = new env.mock3.THREE.Group();
  assert.equal(env.SD.SnowballMeadow.mountInTown(sceneGroup), false, "mountInTown no-ops when ?kit=1 is off");
  assert.equal(sceneGroup.children.length, 0);
});

/* =========================================================================
 * 2) SD.LittleFinds (W-27, D74)
 * ========================================================================= */
test("LittleFinds: 20 wheelchair-accessible spots across all 3 layouts with distinct per-layout coords", () => {
  const env = bootEnv();
  const LF = env.SD.LittleFinds;
  assert.equal(LF.TOTAL_SPOTS, 20);
  assert.equal(LF.SPOTS.length, 20);

  const l0 = LF.getAllSpots(0);
  const l1 = LF.getAllSpots(1);
  const l2 = LF.getAllSpots(2);
  assert.equal(l0.length, 20);
  assert.equal(l1.length, 20);
  assert.equal(l2.length, 20);

  // Same 20 canonical IDs across layouts 0, 1, 2
  assert.deepEqual(l0.map((s) => s.id), l1.map((s) => s.id));
  assert.deepEqual(l0.map((s) => s.id), l2.map((s) => s.id));
  assert.equal(new Set(l0.map((s) => s.id)).size, 20, "all 20 spot IDs unique");

  for (let i = 0; i < 20; i++) {
    const a = l0[i], b = l1[i], c = l2[i];
    assert.equal(a.wheelchairAccessible, true);
    assert.equal(a.y, 0);
    assert.equal(b.y, 0);
    assert.equal(c.y, 0);
    // Distinct coordinates across the 3 layouts for every spot
    const keys = new Set([`${a.x},${a.z}`, `${b.x},${b.z}`, `${c.x},${c.z}`]);
    assert.equal(keys.size, 3, `spot ${a.id} must have distinct coordinates across layouts 0, 1, 2`);
    // Strictly inside village bounds
    for (const s of [a, b, c]) {
      assert.ok(s.x >= -100 && s.x <= 100 && s.z >= -70 && s.z <= 70, `spot ${s.id} in bounds`);
    }
  }
});

test("LittleFinds: 30-day deterministic distribution covers all 20 spots across all 3 layouts", () => {
  const env = bootEnv();
  const LF = env.SD.LittleFinds;

  for (const startDay of ["2026-12-01", "2027-01-15", "2027-02-10"]) {
    const seen = new Set();
    for (let d = 0; d < 30; d++) {
      const dayKey = addDays(startDay, d);
      const dayFinds = LF.getDailyFinds(dayKey, d % 3);
      assert.equal(dayFinds.length, 3, `${dayKey} must yield 3 finds`);
      assert.equal(new Set(dayFinds.map((f) => f.id)).size, 3, `${dayKey} finds must be distinct`);
      // Determinism: calling again yields identical IDs
      const repeat = LF.getDailyFinds(dayKey, d % 3);
      assert.deepEqual(dayFinds.map((f) => f.id), repeat.map((f) => f.id));
      dayFinds.forEach((f) => seen.add(f.id));
    }
    assert.equal(seen.size, 20, `30-day window starting ${startDay} must cover all 20 spots`);
  }
});

test("LittleFinds: proximity (<20u), idempotent localStorage collect (never mutates save.js), caption, and 3/3 stamp", () => {
  const env = bootEnv();
  const LF = env.SD.LittleFinds;
  const dayKey = "2026-12-20";
  const today = LF.getDailyFinds(dayKey, 1, env.activePlayer);
  assert.equal(today.length, 3);

  const playerBefore = JSON.stringify(env.activePlayer);

  // Proximity < 20u detects active spot; >= 20u returns null
  const near = LF.nearestActive(today[0].x + 12, today[0].z + 5, 1, dayKey);
  assert.ok(near && near.id === today[0].id && near.dist < 20);
  const far = LF.nearestActive(today[0].x + 999, today[0].z + 999, 1, dayKey);
  assert.equal(far, null);

  // Inactive spot rejected cleanly
  const inactive = LF.SPOTS.find((s) => !today.some((t) => t.id === s.id));
  const badRes = LF.collect(inactive.id, dayKey, env.activePlayer);
  assert.equal(badRes.ok, false);
  assert.equal(badRes.reason, "not_active_today");

  // Collect #1
  const r1 = LF.collect(today[0].id, dayKey, env.activePlayer);
  assert.equal(r1.ok, true);
  assert.equal(r1.collected, true);
  assert.equal(r1.count, 1);
  assert.equal(r1.stampEarned, false);
  assert.equal(env.captionCalls.length, 1);
  assert.equal(env.captionCalls[0].cueId, "goldenFlake");

  // Idempotent duplicate collect -> never double-collects or re-fires caption
  const r1Dup = LF.collect(today[0].id, dayKey, env.activePlayer);
  assert.equal(r1Dup.ok, true);
  assert.equal(r1Dup.collected, false);
  assert.equal(r1Dup.alreadyCollected, true);
  assert.equal(r1Dup.count, 1);
  assert.equal(env.captionCalls.length, 1);

  // Collect #2 and #3 -> 3/3 earns keepsake explorer stamp + cheer
  const r2 = LF.collect(today[1].id, dayKey, env.activePlayer);
  assert.equal(r2.count, 2);
  assert.equal(r2.stampEarned, false);

  const r3 = LF.collect(today[2].id, dayKey, env.activePlayer);
  assert.equal(r3.ok, true);
  assert.equal(r3.count, 3);
  assert.equal(r3.allFound, true);
  assert.equal(r3.stampEarned, true);
  assert.equal(r3.totalStamps, 1);
  assert.ok(r3.cheer.includes("Explorer Stamp"));
  assert.equal(env.captionCalls.length, 3);
  assert.equal(env.captionCalls[2].cueId, "goldenFlake");

  // Duplicate 3rd collect does not increment stamps
  const r3Dup = LF.collect(today[2].id, dayKey, env.activePlayer);
  assert.equal(r3Dup.alreadyCollected, true);
  assert.equal(r3Dup.stampEarned, false);
  assert.equal(r3Dup.totalStamps, 1);

  // Strictly persisted in localStorage, NEVER mutated save.js or called save.persist
  assert.equal(JSON.stringify(env.activePlayer), playerBefore, "SD.save.player must NEVER be mutated");
  assert.equal(env.getPersistCalls(), 0, "SD.save.persist must NEVER be called by LittleFinds");
  assert.ok(env.storage.getItem("snowDay.littleFinds.v1:kid-alpha"), "persisted in localStorage per player");

  // Independent per-player persistence
  const otherProg = LF.getProgress(dayKey, { id: "kid-beta" });
  assert.equal(otherProg.count, 0);
  assert.equal(otherProg.totalStamps, 0);
});

/* =========================================================================
 * 3) SD.SnowballMeadow (M-35)
 * ========================================================================= */
test("SnowballMeadow: rope bounds, join/leave, 1.2s cooldown, 3s snow-hat, 3-hit 10s shield, outside no-op, mute/freeze/switch", () => {
  const env = bootEnv();
  const SM = env.SD.SnowballMeadow;
  const inside = { x: SM.BOUNDS.cx, z: SM.BOUNDS.cz };
  const outside = { x: 4, z: 4 }; // Village Square center

  assert.equal(SM.isInside(inside), true);
  assert.equal(SM.isInside(outside), false);

  // Walking in joins; walking out leaves
  const j = SM.updatePosition("p1", inside);
  assert.equal(j.joined, true);
  assert.equal(j.inMeadow, true);
  assert.equal(SM.isParticipant("p1"), true);
  const l = SM.updatePosition("p1", outside);
  assert.equal(l.left, true);
  assert.equal(l.inMeadow, false);
  assert.equal(SM.isParticipant("p1"), false);

  // canThrow true ONLY inside rope
  assert.equal(SM.canThrow(outside, { playerId: "p1", now: 1000 }), false);
  assert.equal(SM.canThrow(inside, { playerId: "p1", now: 1000 }), true);

  // Outside throw or target outside rope = zero effect
  assert.equal(SM.throwSnowball("p1", outside, inside, { now: 1000 }).ok, false);
  assert.equal(SM.throwSnowball("p1", inside, outside, { now: 1000 }).reason, "target_outside_rope");
  assert.equal(SM.applyHit("p2", outside, { now: 1000 }).ok, false);

  // 1.2s cooldown enforcement + zero coins/scores/knockback
  const t1 = SM.throwSnowball("p1", inside, inside, { now: 2000 });
  assert.equal(t1.ok, true);
  assert.equal(t1.coins, 0);
  assert.equal(t1.score, 0);
  assert.equal(t1.knockback, 0);
  assert.equal(SM.canThrow(inside, { playerId: "p1", now: 3100 }), false);
  const tEarly = SM.throwSnowball("p1", inside, inside, { now: 3100 });
  assert.equal(tEarly.ok, false);
  assert.equal(tEarly.reason, "cooldown");
  assert.equal(tEarly.remainingMs, 100);
  assert.equal(SM.canThrow(inside, { playerId: "p1", now: 3200 }), true);
  assert.equal(SM.throwSnowball("p1", inside, inside, { now: 3200 }).ok, true);

  // Hit -> soft snow-puff + giggle + 3s snow-hat; 3 hits in 10s -> 10s sparkle shield
  const h1 = SM.applyHit("p2", inside, { now: 5000 });
  assert.equal(h1.ok, true);
  assert.equal(h1.effect, "snow_puff");
  assert.equal(h1.sound, "giggle");
  assert.equal(h1.snowHat, true);
  assert.equal(h1.snowHatDurationMs, 3000);
  assert.equal(h1.shieldGranted, false);
  assert.equal(h1.coins, 0);
  assert.equal(h1.score, 0);
  assert.equal(h1.knockback, 0);

  assert.equal(SM.getPlayerState("p2", 7500).hasSnowHat, true);
  assert.equal(SM.getPlayerState("p2", 8001).hasSnowHat, false);

  const h2 = SM.applyHit("p2", inside, { now: 8500 });
  assert.equal(h2.ok, true);
  assert.equal(h2.shieldGranted, false);

  const h3 = SM.applyHit("p2", inside, { now: 12000 }); // 3 hits within 10s (5000..12000 = 7s)
  assert.equal(h3.ok, true);
  assert.equal(h3.shieldGranted, true);
  assert.equal(h3.shieldDurationMs, 10000);
  assert.equal(SM.getPlayerState("p2", 15000).hasSparkleShield, true);

  // Hit blocked while Sparkle Shield is active
  const hBlocked = SM.applyHit("p2", inside, { now: 16000 });
  assert.equal(hBlocked.ok, false);
  assert.equal(hBlocked.blocked, true);
  assert.equal(hBlocked.reason, "sparkle_shield");

  // After 10s shield expires (at 22000), hits work again
  assert.equal(SM.getPlayerState("p2", 22001).hasSparkleShield, false);
  assert.equal(SM.applyHit("p2", inside, { now: 22100 }).ok, true);

  // Respects mute, freeze, and class switch (snowballMeadowEnabled: false)
  assert.equal(SM.canThrow(inside, { playerId: "p3", now: 30000, muted: true }), false);
  assert.equal(SM.canThrow(inside, { playerId: "p3", now: 30000, frozen: true }), false);
  assert.equal(SM.canThrow(inside, { playerId: "p3", now: 30000, snowballMeadowEnabled: false }), false);
  assert.equal(SM.throwSnowball("p3", inside, inside, { now: 30000, muted: true }).reason, "muted");
  assert.equal(SM.throwSnowball("p3", inside, inside, { now: 30000, frozen: true }).reason, "frozen");
  assert.equal(SM.throwSnowball("p3", inside, inside, { now: 30000, snowballMeadowEnabled: false }).reason, "disabled");
});

test("SnowballMeadow (?kit=1): <= 2 draw calls mounted and cleanly torn down on Town.exit", () => {
  const env = bootEnv({ kitEnabled: true });
  const root = new env.mock3.THREE.Group();
  root.parent = new env.mock3.THREE.Group();

  // KitBridge.upgradeTownProps mounts Snowball Meadow (<= 2 draw calls)
  env.SD.KitBridge.upgradeTownProps(root);
  assert.ok(env.SD.SnowballMeadow._stats.drawCalls > 0 && env.SD.SnowballMeadow._stats.drawCalls <= 2);
  assert.equal(root.children.length, env.SD.SnowballMeadow._stats.drawCalls);

  // Town.exit tears down meshes and disposes GPU resources cleanly
  env.SD.Town.exit();
  assert.equal(env.getTownExitCalls(), 1);
  assert.equal(root.children.length, 0);
  assert.equal(env.SD.SnowballMeadow._stats.mounted, 0);
  assert.equal(env.mock3.counts.geosDisposed, env.mock3.counts.geos);
  assert.equal(env.mock3.counts.matsDisposed, env.mock3.counts.mats);
});

/* =========================================================================
 * 4) SD.EventsCalendar (W-31)
 * ========================================================================= */
test("EventsCalendar: 5 winter events, deterministic date windows, zero countdowns, santaVisits=false, teacher overrides", () => {
  const env = bootEnv();
  const EC = env.SD.EventsCalendar;

  assert.equal(EC.EVENTS.length, 5);
  assert.deepEqual(
    Array.from(EC.EVENTS.map((e) => e.id)).sort(),
    ["heart_lights", "hundredth_day", "kindness_week", "snow_festival", "winter_lights"]
  );

  // Date windows (including cross-year winter_lights)
  const cases = [
    ["2026-12-15", "snow_festival"],
    ["2026-12-29", "winter_lights"],
    ["2027-01-10", "winter_lights"],
    ["2027-01-25", "hundredth_day"],
    ["2027-02-14", "heart_lights"],
    ["2027-03-01", "kindness_week"],
    ["2027-07-04", null]
  ];
  for (const [dt, expectedId] of cases) {
    EC.setTestDate(dt);
    assert.equal(EC.getTestDate(), dt);
    const active = EC.getActiveEvent();
    if (expectedId === null) {
      assert.equal(active, null, `${dt} should be off-season`);
    } else {
      assert.ok(active, `${dt} should activate ${expectedId}`);
      assert.equal(active.id, expectedId);
      assert.equal(active.showCountdown, false, "zero countdown clocks");
      assert.equal(active.countdown, null, "zero countdown clocks");
      const text = [active.title, active.seasonLabel, active.summary, ...active.activities].join(" ");
      assert.ok(!/\b(countdown|days?\s+left|hours?\s+left|ends?\s+in|hurry|last\s+chance)\b/i.test(text), `zero countdown/FOMO text in ${expectedId}`);
    }
  }

  // santaVisits === false removes ALL Santa text from snow_festival
  EC.setTestDate("2026-12-20");
  const withSanta = EC.getActiveEvent({ santaVisits: true });
  assert.equal(withSanta.santaActive, true);
  assert.ok(/santa/i.test([withSanta.summary, ...withSanta.activities].join(" ")));

  const noSanta = EC.getActiveEvent({ santaVisits: false });
  assert.equal(noSanta.id, "snow_festival");
  assert.equal(noSanta.santaActive, false);
  assert.equal(noSanta.holidaySafe, true);
  const noSantaText = [noSanta.title, noSanta.seasonLabel, noSanta.summary, ...noSanta.activities].join(" ");
  assert.ok(!/santa/i.test(noSantaText), "santaVisits=false must eliminate all Santa copy");

  // Teacher manual-start override activates chosen event even off-season
  EC.setTestDate("2027-07-04");
  EC.setTeacherOverride({ enabled: true, activeEventId: "heart_lights" });
  const manual = EC.getActiveEvent();
  assert.ok(manual && manual.id === "heart_lights" && manual.manualStart === true);

  // Teacher toggle off disables seasonal events
  EC.setTeacherOverride({ enabled: false });
  assert.equal(EC.getActiveEvent(), null);
  assert.equal(EC.getState().disabledByTeacher, true);

  EC.clearTeacherOverride();
  EC.setTestDate("2027-02-14");
  assert.equal(EC.getActiveEvent().id, "heart_lights");
});

/* =========================================================================
 * 5) SD.WinterWorldEvents Hub Modal & Journal Hub Wiring
 * ========================================================================= */
test("WinterWorldEvents modal a11y, focus restore, zero D60 grade text, zero free text, santaVisits=false, and Journal hub pill", () => {
  const env = bootEnv({ withJournal: true, settings: { santaVisits: false } });
  env.SD.EventsCalendar.setTestDate("2026-12-20");

  // Journal hub bar shows Events & Finds pill
  env.journalBtn.focus();
  assert.equal(env.SD.AAAUI.openJournal(env.journalBtn), true);
  const bar = env.dom.doc.getElementById("qjHubBar");
  const pill = bar.querySelectorAll(".qj-hub-pill").find((b) => b.getAttribute("data-hub") === "world_events");
  assert.ok(pill, "Events & Finds pill must render in #journalModal .qj-hub-bar");
  assert.ok(pill.innerHTML.replace(/&amp;/g, "&").includes("Events & Finds"));

  // Clicking pill closes Journal and opens WinterWorldEvents modal
  pill.click();
  assert.equal(env.SD.AAAUI.isJournalOpen(), false);
  assert.equal(env.SD.WinterWorldEvents.isOpen(), true);

  const modal = env.dom.doc.getElementById("winterWorldEventsModal");
  assert.ok(modal && modal.hidden === false);
  assert.equal(modal.getAttribute("role"), "dialog");
  assert.equal(modal.getAttribute("aria-modal"), "true");
  assert.equal(modal.getAttribute("aria-labelledby"), "wweTitle");

  const bodyHtml = env.dom.doc.getElementById("wweBody").innerHTML;
  const fullHtml = modal.innerHTML + " " + bodyHtml;
  assert.ok(bodyHtml.includes("Snow Festival"), "renders Active Seasonal Event card");
  assert.ok(bodyHtml.includes("Today's Little Finds"), "renders Today's 3 Little Finds card");
  assert.ok(bodyHtml.includes("0/3"), "shows 0/3 progress");
  assert.ok(bodyHtml.includes("Snowball Meadow"), "renders Snowball Meadow guide card");
  assert.ok(!/santa/i.test(fullHtml), "modal respects santaVisits=false");
  assert.ok(!/<(?:input|textarea)\b/i.test(fullHtml), "zero free-text inputs");
  assert.ok(!/\b(grade\s*\d?|kindergarten|k[\s\u2013-]1|level\s*\d+|g[1-5])\b/i.test(fullHtml), "zero D60 visible grade/level labels");
  assert.ok(!/\b(countdown|days?\s+left|hours?\s+left|ends?\s+in)\b/i.test(fullHtml), "zero countdown clocks");

  // CSS enforces >=44px hit targets and reduceMotion/calmMode safety
  const style = env.dom.doc.getElementById("sdWinterWorldEventsStyle").textContent;
  assert.ok(style.includes("min-width:44px;min-height:44px"));
  assert.ok(style.includes(".wwe-find-btn{min-height:46px;min-width:44px;"));
  assert.ok(style.includes(".wwe-done-btn{min-height:44px;"));
  assert.ok(style.includes("prefers-reduced-motion:reduce"));
  assert.ok(style.includes("body.a11y-calm"));

  // Escape closes modal and restores focus to #journalBtn
  env.pressEscape();
  assert.equal(env.SD.WinterWorldEvents.isOpen(), false);
  assert.equal(modal.hidden, true);
  assert.equal(env.dom.doc.activeElement, env.journalBtn);

  // Mutual exclusion: openJournal closes WinterWorldEvents
  env.SD.WinterWorldEvents.openHub({ trigger: env.journalBtn });
  assert.equal(env.SD.WinterWorldEvents.isOpen(), true);
  env.SD.AAAUI.openJournal(env.journalBtn);
  assert.equal(env.SD.AAAUI.isJournalOpen(), true);
  assert.equal(env.SD.WinterWorldEvents.isOpen(), false, "openJournal must close SD.WinterWorldEvents");
});

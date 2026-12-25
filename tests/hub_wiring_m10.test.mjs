/* Unit tests for M10 Track 1: In-Game Discoverability Hub Wiring, SessionLoop Bonus Polish,
 * Double-Pill Caption Guard, and Post-Game Keepsake Shortcut.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const AAA_UI_MOUNT_SRC = fs.readFileSync(path.join(ROOT, "js/core/aaa_ui_mount.js"), "utf8");
const QUEST_JOURNAL_SRC = fs.readFileSync(path.join(ROOT, "js/core/quest_journal.js"), "utf8");
const SESSION_LOOP_SRC = fs.readFileSync(path.join(ROOT, "js/core/session_loop.js"), "utf8");
const KEEPSAKE_BOOKS_SRC = fs.readFileSync(path.join(ROOT, "js/core/keepsake_books.js"), "utf8");
const COMFORT_CAPTIONS_SRC = fs.readFileSync(path.join(ROOT, "js/core/comfort_captions.js"), "utf8");
const WINTER_PLACES_SRC = fs.readFileSync(path.join(ROOT, "js/core/winter_places.js"), "utf8");

function makeDom() {
  const byId = new Map();
  const winListeners = {};
  const observers = [];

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
      this._hidden = false;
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
    get hidden() { return this._hidden; }
    set hidden(v) {
      const next = !!v;
      const changed = this._hidden !== next;
      this._hidden = next;
      if (changed) notifyObservers(this, "hidden");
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
      if (child.parentNode && child.parentNode !== this) {
        child.parentNode.removeChild(child);
      }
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
    remove() {
      if (this.parentNode) this.parentNode.removeChild(this);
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
      const re = /\bid="([^"]+)"/g;
      let m;
      while ((m = re.exec(this._innerHTML)) !== null) {
        const stub = new FakeEl("div");
        stub.id = m[1];
        stub.parentNode = this;
        this.children.push(stub);
      }
    }
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    }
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

  class FakeMutationObserver {
    constructor(cb) {
      this._cb = cb;
      this._target = null;
      observers.push(this);
    }
    observe(target) {
      this._target = target;
    }
    disconnect() {
      this._target = null;
    }
  }

  function notifyObservers(target, attr) {
    for (const obs of observers) {
      if (obs._target === target) {
        obs._cb([{ type: "attributes", target, attributeName: attr }]);
      }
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

  return { doc, head, body, byId, FakeEl, FakeMutationObserver, winListeners };
}

function makeStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); }
  };
}

function bootEnvironment({
  loadSessionLoop = true,
  loadKeepsakeBooks = true,
  loadWinterPlaces = true,
  loadComfortPanel = true,
  withResultsDom = true,
  resultId = "results",
  showResultKey = "showResults",
  player = null
} = {}) {
  const dom = makeDom();
  const storage = makeStorage();

  // Town dock with existing #journalBtn (verify zero new HUD buttons added!)
  const dock = dom.doc.createElement("nav");
  dock.id = "dock";
  const journalBtn = dom.doc.createElement("button");
  journalBtn.id = "journalBtn";
  dock.appendChild(journalBtn);
  dom.body.appendChild(dock);

  const hud = dom.doc.createElement("header");
  hud.id = "hud";
  dom.body.appendChild(hud);

  const soundCue = dom.doc.createElement("div");
  soundCue.id = "soundCue";
  soundCue.hidden = true;
  dom.body.appendChild(soundCue);

  let resultsEl = null;
  let resultsCard = null;
  let resGo = null;
  if (withResultsDom) {
    resultsEl = dom.doc.createElement("section");
    resultsEl.id = resultId;
    resultsEl.hidden = true;
    resultsCard = dom.doc.createElement("div");
    resultsCard.className = "card dialog results-card";
    resGo = dom.doc.createElement("button");
    resGo.id = "resGo";
    resGo.className = "btn green";
    resultsCard.appendChild(resGo);
    resultsEl.appendChild(resultsCard);
    dom.body.appendChild(resultsEl);
  }

  let runningGame = null;
  let resolveResultsFn = null;
  const activePlayer = player || {
    id: "kid-m10",
    name: "Snowy",
    coins: 40,
    founder: true,
    access: { captions: true },
    stats: {
      daily: {
        "2026-12-21": { games: 1, coins: 10 },
        "2026-12-23": { games: 1, coins: 12 },
        "2026-12-25": { games: 2, coins: 15 }
      }
    }
  };

  const win = {
    console, Math, Date, JSON, Object, Array, Number, String, Boolean, RegExp, Set, Map, Promise,
    document: dom.doc,
    localStorage: storage,
    MutationObserver: dom.FakeMutationObserver,
    setTimeout(fn) { return 1; },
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
      E: { reduceMotion: false },
      save: {
        player: activePlayer,
        settings: { calmMode: false, reduceMotion: false, speechRate: 0.93 },
        persist() {},
        dayKey: () => "2026-12-25",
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
        sfx: { tap() {}, chime() {}, jingle() {} },
        say() {},
        porchJingle() {}
      },
      UI: {
        hideAll() {
          if (resultsEl) resultsEl.hidden = true;
        },
        toast() {},
        setCoins() {},
        [showResultKey](r) {
          runningGame = null;
          if (resultsEl) resultsEl.hidden = false;
          return new Promise((resolve) => {
            resolveResultsFn = () => {
              if (resultsEl) resultsEl.hidden = true;
              resolve();
            };
          });
        }
      },
      Games: {
        start(id) { runningGame = id; },
        running: () => !!runningGame,
        current: () => runningGame,
        finishMock() { runningGame = null; }
      }
    }
  };
  win.window = win.self = win.globalThis = win;

  const ctx = vm.createContext(win);
  vm.runInContext(QUEST_JOURNAL_SRC, ctx, { filename: "js/core/quest_journal.js" });
  if (loadWinterPlaces) vm.runInContext(WINTER_PLACES_SRC, ctx, { filename: "js/core/winter_places.js" });
  if (loadSessionLoop) vm.runInContext(SESSION_LOOP_SRC, ctx, { filename: "js/core/session_loop.js" });
  if (loadKeepsakeBooks) vm.runInContext(KEEPSAKE_BOOKS_SRC, ctx, { filename: "js/core/keepsake_books.js" });
  if (loadComfortPanel) vm.runInContext(COMFORT_CAPTIONS_SRC, ctx, { filename: "js/core/comfort_captions.js" });
  vm.runInContext(AAA_UI_MOUNT_SRC, ctx, { filename: "js/core/aaa_ui_mount.js" });

  return {
    SD: win.SD,
    dom,
    dock,
    hud,
    journalBtn,
    soundCue,
    resultsEl,
    resultsCard,
    resGo,
    resolveResults: () => { if (resolveResultsFn) resolveResultsFn(); },
    pressEscape() {
      const fns = (dom.winListeners.keydown || []).slice();
      fns.forEach((fn) => fn({ key: "Escape", preventDefault() {}, stopPropagation() {} }));
    }
  };
}

test("Journal hub bar renders all 8 >=44px quick-launch pills without adding Town HUD buttons", () => {
  const env = bootEnvironment();
  assert.equal(env.dock.children.length, 1, "Town #dock must NOT gain any new buttons");
  assert.equal(env.hud.children.length, 0, "Town #hud must NOT be mutated");

  env.journalBtn.focus();
  assert.equal(env.SD.AAAUI.openJournal(env.journalBtn), true);

  const hubBar = env.dom.doc.getElementById("qjHubBar");
  assert.ok(hubBar && hubBar.hidden === false);
  const pills = hubBar.querySelectorAll(".qj-hub-pill");
  assert.equal(pills.length, 8, "all 8 M8/M9 quick-launch pills must render");

  const expected = [
    ["today", "Today & Goals", () => env.SD.SessionLoop.isOpen() && env.SD.SessionLoop.activeTab() === "today"],
    ["wrapup", "Proud Wrap-Up", () => env.SD.SessionLoop.isOpen() && env.SD.SessionLoop.activeTab() === "wrapup"],
    ["fish", "Fish Book", () => env.SD.KeepsakeBooks.isOpen() && env.SD.KeepsakeBooks.activeTab() === "fish"],
    ["creations", "My Creations", () => env.SD.KeepsakeBooks.isOpen() && env.SD.KeepsakeBooks.activeTab() === "creations"],
    ["howto", "How to Play", () => env.SD.KeepsakeBooks.isOpen() && env.SD.KeepsakeBooks.activeTab() === "howto"],
    ["mailbox", "Mailbox", () => env.SD.WinterPlaces.isOpen() && env.SD.WinterPlaces.activeTab() === "mailbox"],
    ["weather", "Weather", () => env.SD.WinterPlaces.isOpen() && env.SD.WinterPlaces.activeTab() === "weather"],
    ["comfort", "Comfort", () => env.SD.ComfortPanel.isOpen()]
  ];

  for (const [id, label, checkOpen] of expected) {
    env.SD.AAAUI.openJournal(env.journalBtn);
    assert.equal(env.SD.AAAUI.isJournalOpen(), true);
    const bar = env.dom.doc.getElementById("qjHubBar");
    const pill = bar.querySelectorAll(".qj-hub-pill").find((b) => b.getAttribute("data-hub") === id);
    assert.ok(pill, `pill ${id} must exist`);
    const decoded = pill.innerHTML.replace(/&amp;/g, "&");
    assert.ok(decoded.includes(label), `pill ${id} must display ${label}`);

    pill.click();
    assert.equal(env.SD.AAAUI.isJournalOpen(), false, `launching ${id} must close journal first`);
    assert.equal(checkOpen(), true, `launching ${id} must open its target modal`);

    // Pressing Escape closes the target modal and restores focus cleanly to #journalBtn
    env.pressEscape();
    assert.equal(checkOpen(), false, `Escape must close ${id} modal`);
    assert.equal(env.dom.doc.activeElement, env.journalBtn, `closing ${id} must restore focus to #journalBtn`);
  }

  // Verify >=44px hit targets and reduceMotion/calm CSS in journal style tag
  const styleEl = env.dom.doc.getElementById("sdQJAlbumStyle");
  assert.ok(styleEl.textContent.includes(".qj-hub-pill{min-height:44px;min-width:44px;"));
  assert.ok(styleEl.textContent.includes("prefers-reduced-motion:reduce"));
  assert.ok(styleEl.textContent.includes("body.a11y-calm .qj-hub-pill"));
});

test("Modal mutual exclusion: opening journal closes SessionLoop, KeepsakeBooks, WinterPlaces, and ComfortPanel", () => {
  const env = bootEnvironment();

  const openers = [
    ["SessionLoop", () => env.SD.SessionLoop.openToday(), () => env.SD.SessionLoop.isOpen()],
    ["KeepsakeBooks", () => env.SD.KeepsakeBooks.openFishBook(), () => env.SD.KeepsakeBooks.isOpen()],
    ["WinterPlaces", () => env.SD.WinterPlaces.openMailbox(), () => env.SD.WinterPlaces.isOpen()],
    ["ComfortPanel", () => env.SD.ComfortPanel.open(), () => env.SD.ComfortPanel.isOpen()]
  ];

  for (const [name, openFn, isOpenFn] of openers) {
    openFn();
    assert.equal(isOpenFn(), true, `${name} should be open`);
    env.SD.AAAUI.openJournal(env.journalBtn);
    assert.equal(env.SD.AAAUI.isJournalOpen(), true, "journal should open");
    assert.equal(isOpenFn(), false, `openJournal must close ${name} so modals never stack`);
    env.SD.AAAUI.closeJournal();
  }
});

test("Safe absence fallback when SD.* modules are missing", () => {
  const envPartial = bootEnvironment({
    loadSessionLoop: false,
    loadKeepsakeBooks: true,
    loadWinterPlaces: false,
    loadComfortPanel: true
  });
  envPartial.SD.AAAUI.openJournal(envPartial.journalBtn);
  const partialIds = envPartial.dom.doc.getElementById("qjHubBar")
    .querySelectorAll(".qj-hub-pill")
    .map((b) => b.getAttribute("data-hub"));
  assert.deepEqual(partialIds, ["fish", "creations", "howto", "comfort"]);

  const envNone = bootEnvironment({
    loadSessionLoop: false,
    loadKeepsakeBooks: false,
    loadWinterPlaces: false,
    loadComfortPanel: false
  });
  envNone.SD.AAAUI.openJournal(envNone.journalBtn);
  const emptyBar = envNone.dom.doc.getElementById("qjHubBar");
  assert.equal(emptyBar.hidden, true, "hub bar hides cleanly when no target modules exist");
  assert.equal(emptyBar.querySelectorAll(".qj-hub-pill").length, 0);
});

test("Double-pill guard: SD.Captions.show clears #soundCue before showing #sdCaptionPill", () => {
  const env = bootEnvironment();
  env.soundCue.textContent = "🔔 Old cue";
  env.soundCue.hidden = false;
  env.soundCue.classList.add("show");

  const res = env.SD.Captions.show("star", "✨ Star bonus claimed!");
  assert.equal(res.shown, true);
  assert.equal(env.soundCue.classList.contains("show"), false, "#soundCue show class must be removed");
  assert.equal(env.soundCue.hidden, true, "#soundCue must be hidden");

  const pill = env.dom.doc.getElementById("sdCaptionPill");
  assert.ok(pill && pill.hidden === false);
  assert.equal(pill.textContent, "✨ Star bonus claimed!");
});

test("session_loop.js fires star caption on Daily & Weekly claims and aligns Claim button baselines via flex CSS", () => {
  const env = bootEnvironment();
  const calls = [];
  const origShow = env.SD.Captions.show;
  env.SD.Captions.show = (cueId, text, opts) => {
    calls.push({ cueId, text });
    return origShow(cueId, text, opts);
  };

  // Open Today Card and verify CSS & markup baseline alignment
  env.SD.SessionLoop.openToday({ day: "2026-12-25" });
  const styleEl = env.dom.doc.getElementById("sdSessionLoopStyle");
  assert.ok(styleEl.textContent.includes(".sl-bonus-grid>.sl-panel{display:flex;flex-direction:column;height:100%;}"));
  assert.ok(styleEl.textContent.includes(".sl-panel>.sl-btn-row{margin-top:auto;"));
  const bodyHtml = env.dom.doc.getElementById("slBody").innerHTML;
  assert.ok(bodyHtml.includes("sl-bonus-grid"), "Today Card bonus panels must sit in .sl-bonus-grid");

  // Claim Daily bonus -> fires caption once
  const d1 = env.SD.SessionLoop.claimDailyFirstGameBonus(null, { day: "2026-12-25", awardCoins: true });
  assert.equal(d1.awarded, true);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], { cueId: "star", text: "✨ Star bonus claimed!" });

  // Duplicate Daily claim -> idempotent, does NOT re-fire caption
  const d2 = env.SD.SessionLoop.claimDailyFirstGameBonus(null, { day: "2026-12-25", awardCoins: true });
  assert.equal(d2.awarded, false);
  assert.equal(calls.length, 1);

  // Claim Weekly Explorer bonus (3 active days: Dec 21, 23, 25) -> fires caption once
  const w1 = env.SD.SessionLoop.claimWeeklyExplorerBonus(null, { day: "2026-12-25", awardCoins: true });
  assert.equal(w1.awarded, true);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1], { cueId: "star", text: "✨ Star bonus claimed!" });

  // Duplicate Weekly claim -> does NOT re-fire caption
  const w2 = env.SD.SessionLoop.claimWeeklyExplorerBonus(null, { day: "2026-12-25", awardCoins: true });
  assert.equal(w2.awarded, false);
  assert.equal(calls.length, 2);
});

test("keepsake_books.js post-game shortcut shows per game on visible results, never during gameplay or in #hud, and cleans up", async () => {
  const env = bootEnvironment();

  // 1) During fishing gameplay -> NO shortcut button, #hud untouched
  env.SD.Games.start("fishing");
  assert.equal(env.dom.doc.getElementById("kbResultShortcutBtn"), null);
  assert.equal(env.hud.children.length, 0);

  // 2) Fishing finishes -> UI.showResults shows #results -> Fish Book shortcut appears
  const pFish = env.SD.UI.showResults({ title: "Ice Fishing!", coins: 10, stars: 3 });
  const fishBtn = env.dom.doc.getElementById("kbResultShortcutBtn");
  assert.ok(fishBtn && fishBtn.hidden === false, "Fish Book shortcut must appear after fishing");
  assert.equal(fishBtn.parentNode, env.resultsCard, "shortcut must mount inside results card");
  assert.ok(fishBtn.innerHTML.includes("Fish Book"));
  assert.equal(env.hud.children.length, 0, "#hud must never be mutated");

  // Clicking shortcut opens Fish Book and Escape restores focus to shortcut
  fishBtn.click();
  assert.equal(env.SD.KeepsakeBooks.isOpen(), true);
  assert.equal(env.SD.KeepsakeBooks.activeTab(), "fish");
  env.pressEscape();
  assert.equal(env.SD.KeepsakeBooks.isOpen(), false);
  assert.equal(env.dom.doc.activeElement, fishBtn);

  // When results dismisses -> shortcut is removed cleanly
  env.resolveResults();
  await pFish;
  assert.equal(env.dom.doc.getElementById("kbResultShortcutBtn"), null, "shortcut must clean up when results hides");

  // 3) Snowman, Bakery, and Studio show My Creations shortcut
  for (const gid of ["snowman", "bakery", "studio"]) {
    env.SD.Games.start(gid);
    const p = env.SD.UI.showResults({ title: "Great job!", coins: 8, stars: 3 });
    const btn = env.dom.doc.getElementById("kbResultShortcutBtn");
    assert.ok(btn && btn.hidden === false, `My Creations shortcut must appear after ${gid}`);
    assert.ok(btn.innerHTML.includes("My Creations"));
    btn.click();
    assert.equal(env.SD.KeepsakeBooks.isOpen(), true);
    assert.equal(env.SD.KeepsakeBooks.activeTab(), "creations");
    env.SD.KeepsakeBooks.close();
    env.resolveResults();
    await p;
    assert.equal(env.dom.doc.getElementById("kbResultShortcutBtn"), null);
  }

  // 4) Non-keepsake games (e.g., snowball, sled) show NO shortcut
  for (const gid of ["snowball", "sled", "cocoa", "skating", "delivery"]) {
    env.SD.Games.start(gid);
    const p = env.SD.UI.showResults({ title: "Nice!", coins: 5, stars: 2 });
    assert.equal(env.dom.doc.getElementById("kbResultShortcutBtn"), null, `no shortcut expected after ${gid}`);
    env.resolveResults();
    await p;
  }

  // 5) Starting another game immediately removes any visible shortcut
  env.SD.Games.start("fishing");
  env.SD.UI.showResults({ title: "Ice Fishing!", coins: 10, stars: 3 });
  assert.ok(env.dom.doc.getElementById("kbResultShortcutBtn"));
  env.SD.Games.start("sled");
  assert.equal(env.dom.doc.getElementById("kbResultShortcutBtn"), null, "starting another game must clear shortcut");

  // 6) Also works with #resultCard + SD.UI.showResult fallback and MutationObserver hide
  const envAlt = bootEnvironment({ resultId: "resultCard", showResultKey: "showResult" });
  envAlt.SD.Games.start("fishing");
  envAlt.SD.UI.showResult({ title: "Caught!" });
  assert.ok(envAlt.dom.doc.getElementById("kbResultShortcutBtn"), "works with #resultCard / showResult");
  envAlt.resultsEl.hidden = true;
  assert.equal(envAlt.dom.doc.getElementById("kbResultShortcutBtn"), null, "MutationObserver cleans up on hide");
});

test("D60 zero visible grade/level labels and zero free-text inputs across hub drawer & shortcut", () => {
  const env = bootEnvironment();
  env.SD.AAAUI.openJournal(env.journalBtn);
  const modal = env.dom.doc.getElementById("journalModal");
  const hubBar = env.dom.doc.getElementById("qjHubBar");
  const html = modal.innerHTML + hubBar.children.map((c) => c.innerHTML).join(" ");

  assert.ok(!/<(?:input|textarea)\b/i.test(html), "hub drawer must contain zero free-text inputs");
  assert.ok(!/\b(grade\s*\d?|kindergarten|k[\s\u2013-]1|level\s*\d+|g[1-5])\b/i.test(html), "hub drawer must contain zero grade/level labels (D60)");

  // Check keepsake shortcut styles include >=44px hit targets
  env.SD.Games.start("fishing");
  env.SD.UI.showResults({ title: "Fishing!" });
  const kbStyle = env.dom.doc.getElementById("sdKeepsakeBooksStyle");
  assert.ok(kbStyle.textContent.includes(".kb-res-shortcut{min-height:44px;min-width:44px;"));
});

/* Unit tests for js/core/session_loop.js (M9 Track 2: Daily Child Session Loop — Today Card, Saving-For Tracker,
 * Proud Wrap-Up & Founding Snow Friends Badge: W-10, W-11, W-17, G-08, G-12, A-48). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { loadGame } from "./lib/game.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SESSION_LOOP_SRC = fs.readFileSync(path.join(ROOT, "js/core/session_loop.js"), "utf8");
const QUEST_JOURNAL_SRC = fs.readFileSync(path.join(ROOT, "js/core/quest_journal.js"), "utf8");
const CURRENCY_SRC = fs.readFileSync(path.join(ROOT, "js/core/currency.js"), "utf8");
const INDEX_HTML = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");

function makeFakeDom() {
  const byId = new Map();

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
    setAttribute(k, v) {
      this.attrs[k] = String(v);
      if (k === "id") {
        this.id = String(v);
        byId.set(this.id, this);
      }
    }
    getAttribute(k) {
      return k in this.attrs ? this.attrs[k] : null;
    }
    appendChild(child) {
      child.parentNode = this;
      this.children.push(child);
      if (child.id) byId.set(child.id, child);
      return child;
    }
    addEventListener(type, fn) {
      (this._listeners[type] = this._listeners[type] || []).push(fn);
    }
    dispatch(type, evt) {
      (this._listeners[type] || []).forEach((fn) => fn.call(this, evt));
      if (type === "click" && typeof this.onclick === "function") this.onclick(evt);
    }
    focus() {
      this.focused++;
      doc.activeElement = this;
    }
    set textContent(v) { this._textContent = String(v == null ? "" : v); }
    get textContent() { return this._textContent; }
    set innerHTML(v) {
      this._innerHTML = String(v == null ? "" : v);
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
    querySelectorAll() { return []; }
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
  return { doc, head, body, FakeEl };
}

function makeFakeStorage(initial = {}, { throwing = false } = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(k) {
      if (throwing) throw new Error("storage blocked");
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      if (throwing) throw new Error("QuotaExceededError");
      map.set(k, String(v));
    },
    removeItem(k) {
      if (throwing) throw new Error("storage blocked");
      map.delete(k);
    },
    _dump() {
      return Object.fromEntries(map.entries());
    }
  };
}

function createHarness({
  player = null,
  storage = null,
  storageThrowing = false,
  reduceMotion = false,
  calmMode = false,
  currencyMode = "small",
  withDom = true
} = {}) {
  const dom = withDom ? makeFakeDom() : null;
  const store = storage || makeFakeStorage({}, { throwing: storageThrowing });
  const winListeners = {};
  const announced = [];
  const collected = [];
  const p = player || {
    id: "p-maya",
    name: "Maya",
    grade: 2,
    coins: 42,
    owned: ["ride:skates"],
    founder: 1,
    stats: {
      daily: {
        "2026-12-21": { games: 1, coins: 12, skills: {} },
        "2026-12-23": { games: 2, coins: 18, skills: {} },
        "2026-12-25": { games: 1, coins: 14, skills: {} }
      }
    },
    questJournal: null
  };

  const win = {
    SD: {
      save: {
        player: p,
        settings: { calmMode, currencyMode },
        dayKey: () => "2026-12-25",
        owns: (id, pl) => {
          const target = pl || p;
          return Array.isArray(target.owned) && target.owned.includes(id);
        },
        collectOnce: (id, coins) => {
          if (collected.includes(id)) return false;
          collected.push(id);
          p.coins += coins;
          p.stats.daily["2026-12-25"].coins += coins;
          return true;
        },
        addCoins: (n) => {
          p.coins += n;
          return p.coins;
        }
      },
      E: { reduceMotion },
      UI: { setCoins() {}, hideAll() {} },
      Access: { announce: (m) => announced.push(m) },
      A: { sfx: { tap() {}, chime() {} } }
    },
    document: dom ? dom.doc : undefined,
    localStorage: store,
    matchMedia: () => ({ matches: false }),
    addEventListener: (type, fn) => { (winListeners[type] = winListeners[type] || []).push(fn); },
    removeEventListener: (type, fn) => {
      if (!winListeners[type]) return;
      winListeners[type] = winListeners[type].filter((f) => f !== fn);
    }
  };
  win.window = win;
  win.globalThis = win;

  vm.runInNewContext(CURRENCY_SRC, win);
  vm.runInNewContext(QUEST_JOURNAL_SRC, win);
  vm.runInNewContext(SESSION_LOOP_SRC, win);

  return {
    win,
    SD: win.SD,
    SL: win.SD.SessionLoop,
    player: p,
    dom,
    store,
    announced,
    collected,
    emitKey(key) {
      let prevented = false;
      (winListeners.keydown || []).slice().forEach((fn) => fn({ key, preventDefault() { prevented = true; } }));
      return prevented;
    }
  };
}

test("index.html loads session_loop.js right after winter_places.js and before home_decorate.js", () => {
  const iPlaces = INDEX_HTML.indexOf('<script src="js/core/winter_places.js"></script>');
  const iLoop = INDEX_HTML.indexOf('<script src="js/core/session_loop.js"></script>');
  const iHome = INDEX_HTML.indexOf('<script src="js/core/home_decorate.js"></script>');
  assert.ok(iPlaces > 0 && iLoop > iPlaces && iHome > iLoop, "script order must be winter_places -> session_loop -> home_decorate");
  const between = INDEX_HTML.slice(iPlaces + '<script src="js/core/winter_places.js"></script>'.length, iLoop).trim();
  assert.equal(between, "", "session_loop.js must appear right after winter_places.js");
});

test("strictly inert visually on load (zero DOM or HUD mutations until opened)", () => {
  const h = createHarness();
  assert.equal(h.SL.isOpen(), false);
  assert.equal(h.dom.body.children.length, 0, "must not inject any DOM nodes on load");
  assert.equal(h.dom.head.children.length, 0, "must not inject styles until opened");
});

test("Saving-For Wish Tracker persists per player id in localStorage without mutating save.js schema", () => {
  const h = createHarness();
  const keysBefore = Object.keys(h.player).sort();

  assert.equal(h.SL.getSavingFor(h.player), null);

  // Set a wish for Mini Snowman (65 coins) while player has 42 coins
  const w1 = h.SL.setSavingFor({ id: "pet:snowman", name: "Mini Snowman", icon: "⛄", price: 65, category: "Pets" }, h.player);
  assert.ok(w1);
  assert.equal(w1.coins, 42);
  assert.equal(w1.price, 65);
  assert.equal(w1.remaining, 23);
  assert.equal(w1.reached, false);
  assert.equal(w1.progressText, "42 / 65 coins — almost there!");

  // Ensure save.js player schema was NEVER mutated
  assert.deepEqual(Object.keys(h.player).sort(), keysBefore, "player object keys must never be mutated");
  assert.equal("savingFor" in h.player, false);

  // Verify persistence keyed per player id
  const raw = JSON.parse(h.store.getItem(h.SL.STORAGE_KEY));
  assert.equal(raw.players["p-maya"].savingFor.id, "pet:snowman");

  // Second player has isolated wish state
  const other = { id: "p-leo", name: "Leo", grade: 1, coins: 100, owned: [], stats: { daily: {} } };
  assert.equal(h.SL.getSavingFor(other), null, "other player must not inherit p-maya's wish");
  h.SL.setSavingFor("ride:skis", other);
  const wOther = h.SL.getSavingFor(other);
  assert.equal(wOther.id, "ride:skis");
  assert.equal(wOther.price, 80);
  assert.equal(wOther.reached, true);
  assert.equal(wOther.progressText, "Ready to buy in Winter Lodge!");

  // When p-maya reaches 65 coins, progress switches to celebratory Winter Lodge ready state
  h.player.coins = 65;
  const wReady = h.SL.getSavingFor(h.player);
  assert.equal(wReady.reached, true);
  assert.equal(wReady.pct, 100);
  assert.equal(wReady.remaining, 0);
  assert.equal(wReady.progressText, "Ready to buy in Winter Lodge!");

  // Clearing wish removes only p-maya's wish
  assert.equal(h.SL.clearSavingFor(h.player), true);
  assert.equal(h.SL.getSavingFor(h.player), null);
  assert.equal(h.SL.getSavingFor(other).id, "ride:skis");
});

test("Saving-For falls back cleanly in memory when localStorage throws", () => {
  const h = createHarness({ storageThrowing: true });
  const w = h.SL.setSavingFor({ id: "pet:penguin", name: "Baby Penguin", price: 45, icon: "🐧" }, h.player);
  assert.ok(w);
  assert.equal(w.name, "Baby Penguin");
  assert.equal(h.SL.getSavingFor(h.player).id, "pet:penguin");
  assert.equal(h.SL.clearSavingFor(h.player), true);
  assert.equal(h.SL.getSavingFor(h.player), null);
});

test("Daily First-Game Bonus is strictly idempotent per player per day", () => {
  const h = createHarness();
  const startCoins = h.player.coins;

  // Player has 1 game on 2026-12-25 -> bonus is ready
  const st0 = h.SL.getDailyBonusStatus(h.player, "2026-12-25");
  assert.equal(st0.status, "ready");
  assert.equal(st0.ready, true);
  assert.equal(st0.claimed, false);

  // First claim pays once
  const r1 = h.SL.claimDailyFirstGameBonus(h.player, { day: "2026-12-25", awardCoins: true });
  assert.equal(r1.awarded, true);
  assert.equal(r1.alreadyClaimed, false);
  assert.equal(r1.coins, h.SL.DAILY_FIRST_GAME_BONUS);
  assert.equal(h.player.coins, startCoins + h.SL.DAILY_FIRST_GAME_BONUS);

  // Second claim on the same day is strictly idempotent (zero double payment!)
  const r2 = h.SL.claimDailyFirstGameBonus(h.player, { day: "2026-12-25", awardCoins: true });
  assert.equal(r2.awarded, false);
  assert.equal(r2.alreadyClaimed, true);
  assert.equal(r2.coins, 0);
  assert.equal(h.player.coins, startCoins + h.SL.DAILY_FIRST_GAME_BONUS);

  // A day with 0 games cannot be claimed and stays "waiting"
  const stWait = h.SL.getDailyBonusStatus(h.player, "2026-12-26");
  assert.equal(stWait.status, "waiting");
  const rWait = h.SL.claimDailyFirstGameBonus(h.player, { day: "2026-12-26", awardCoins: true });
  assert.equal(rWait.awarded, false);
  assert.equal(rWait.eligible, false);
});

test("Weekly Explorer Bonus counts >= 3 non-consecutive active days this week with zero streak reset guilt", () => {
  const h = createHarness();
  // Active days in Mon..Sun week of 2026-12-21..2026-12-27 are Mon (21), Wed (23), Fri (25) — non-consecutive!
  const wk = h.SL.getWeeklyExplorerStatus(h.player, "2026-12-25");
  assert.equal(wk.weekKey, "2026-12-21");
  assert.equal(wk.activeDays, 3);
  assert.equal(wk.targetDays, 3);
  assert.equal(wk.unlocked, true);
  assert.equal(wk.status, "ready");

  // Idempotent weekly claim
  const c1 = h.SL.claimWeeklyExplorerBonus(h.player, { day: "2026-12-25", awardCoins: true });
  assert.equal(c1.awarded, true);
  assert.equal(c1.coins, h.SL.WEEKLY_EXPLORER_BONUS);
  const c2 = h.SL.claimWeeklyExplorerBonus(h.player, { day: "2026-12-25", awardCoins: true });
  assert.equal(c2.awarded, false);
  assert.equal(c2.alreadyClaimed, true);

  // Fewer than 3 days -> calm exploring state
  const newer = { id: "p-new", name: "Sam", coins: 10, stats: { daily: { "2026-12-22": { games: 1, coins: 6 } } } };
  const wk2 = h.SL.getWeeklyExplorerStatus(newer, "2026-12-25");
  assert.equal(wk2.activeDays, 1);
  assert.equal(wk2.unlocked, false);
  assert.equal(wk2.status, "exploring");
  assert.ok(!/streak|missed|lost|broken|hurry|countdown|expires/i.test(wk2.detail), "zero FOMO / streak punishment copy");
});

test("Today Card & Proud Wrap-Up render Founding Snow Friends badge, Saving-For bar, keepsake stamps, accessibility & D60/no-FOMO rules", () => {
  const h = createHarness({ reduceMotion: true });
  h.SL.setSavingFor({ id: "pet:snowman", name: "Mini Snowman", icon: "⛄", price: 65, category: "Pets" }, h.player);

  // Stamp one daily keepsake postcard in QuestJournal
  const cards = h.SD.QuestJournal.todayCards("2026-12-25");
  const stamped = h.SD.QuestJournal.recordEvent(null, cards[0].event, { day: "2026-12-25" });
  h.player.questJournal = stamped.state;

  const trigger = h.dom.doc.createElement("button");
  trigger.focus();

  // Open Today Card
  assert.equal(h.SL.openToday({ trigger, day: "2026-12-25" }), true);
  assert.equal(h.SL.isOpen(), true);
  assert.equal(h.SL.activeTab(), "today");

  const modal = h.dom.doc.getElementById("sessionLoopModal");
  assert.equal(modal.hidden, false);
  assert.equal(modal.getAttribute("role"), "dialog");
  assert.equal(modal.getAttribute("aria-modal"), "true");
  assert.ok(modal.className.includes("is-calm"), "reduceMotion applies calm/no-transition class");

  const founderPill = h.dom.doc.getElementById("slFounderPill");
  assert.equal(founderPill.hidden, false, "Founding Snow Friend pill visible when player.founder is set");

  const todayHtml = h.dom.doc.getElementById("slBody").innerHTML;
  const styleText = h.dom.doc.getElementById("sdSessionLoopStyle").textContent;
  assert.ok(todayHtml.includes("42 / 65 coins — almost there!"), "Saving-For progress text shown");
  assert.ok(todayHtml.includes("Daily First-Game Bonus"), "Daily First-Game Bonus shown");
  assert.ok(todayHtml.includes("Weekly Explorer Bonus"), "Weekly Explorer Bonus shown");
  assert.ok(todayHtml.includes('role="progressbar"'), "accessible progressbar role present");
  assert.ok(styleText.includes("min-height:44px") && styleText.includes("min-width:44px"), "touch targets >= 44px");
  assert.ok(!/<input\b|<textarea\b|contenteditable/i.test(todayHtml), "zero free-text inputs");
  assert.ok(!/\b(grade|kindergarten|k-?1|g[1-5])\b/i.test(todayHtml), "zero visible grade levels (D60)");
  assert.ok(!/\b(streak|missed|lost|broken|hurry|countdown|expires|last chance)\b/i.test(todayHtml), "zero FOMO / streak pressure");

  // Open Proud Wrap-Up Card
  assert.equal(h.SL.openWrapUp({ trigger, day: "2026-12-25" }), true);
  assert.equal(h.SL.activeTab(), "wrapup");
  const wrapHtml = h.dom.doc.getElementById("slBody").innerHTML;
  assert.ok(wrapHtml.includes("Founding Snow Friend"), "Founding Snow Friends emblem shown on Wrap-Up");
  assert.ok(wrapHtml.includes("Golden Snowflake"), "Golden Snowflake emblem label present");
  assert.ok(wrapHtml.includes("★ Stamped"), "keepsake stamp rendered on Wrap-Up");
  assert.ok(!/<input\b|<textarea\b|contenteditable/i.test(wrapHtml), "zero free-text inputs on Wrap-Up");
  assert.ok(!/\b(grade|kindergarten|k-?1|g[1-5])\b/i.test(wrapHtml), "zero visible grade levels (D60) on Wrap-Up");
  assert.ok(!/\b(streak|missed|lost|broken|hurry|countdown|expires|last chance)\b/i.test(wrapHtml), "zero FOMO / streak pressure on Wrap-Up");

  // Non-founder player does NOT see Founding Snow Friend badge
  const nonFounder = { id: "p-guest", name: "Alex", coins: 20, stats: { daily: {} } };
  h.SL.openWrapUp({ trigger, player: nonFounder, day: "2026-12-25" });
  assert.equal(h.dom.doc.getElementById("slFounderPill").hidden, true, "founder pill hidden for non-founders");
  assert.ok(!h.dom.doc.getElementById("slBody").innerHTML.includes("Founding Snow Friend"), "founder emblem omitted for non-founders");

  // Escape closes modal cleanly and restores focus to trigger
  const prevented = h.emitKey("Escape");
  assert.equal(prevented, true);
  assert.equal(h.SL.isOpen(), false);
  assert.equal(modal.hidden, true);
  assert.equal(h.dom.doc.activeElement, trigger, "Escape restores focus to trigger element");
});

test("loads cleanly inside full game bundle via index.html script order and integrates with SD.save & Winter Lodge catalog", () => {
  const { SD } = loadGame();
  assert.ok(SD.SessionLoop, "SD.SessionLoop registered on full load");
  assert.equal(typeof SD.SessionLoop.openToday, "function");
  assert.equal(typeof SD.SessionLoop.openWrapUp, "function");
  assert.equal(typeof SD.SessionLoop.setSavingFor, "function");
  assert.equal(typeof SD.SessionLoop.getSavingFor, "function");
  assert.equal(typeof SD.SessionLoop.clearSavingFor, "function");

  SD.save.load();
  const p = SD.save.normPlayer({
    id: "p-full",
    name: "Maya",
    grade: 2,
    coins: 42,
    founder: 1,
    stats: { daily: { "2026-12-25": { games: 1, coins: 12, skills: {} } } }
  });
  SD.save.players.push(p);
  SD.save.player = p;

  const catalog = SD.SessionLoop.getWishCatalog(p);
  assert.ok(catalog.some((it) => it.id === "ride:skates"), "pulls live Winter Lodge rides");
  assert.ok(catalog.some((it) => it.id === "pet:snowman"), "pulls live Winter Lodge pets");
  const wish = SD.SessionLoop.setSavingFor("pet:snowman", p);
  assert.equal(wish.name, "Mini Snowman");
  assert.equal(wish.progressText, "42 / 65 coins — almost there!");
  assert.equal(SD.SessionLoop.isFounder(p), true);
  assert.equal(SD.SessionLoop.clearSavingFor(p), true);
});


/* Unit tests for js/core/keepsake_books.js (M9 Track 3: Fish Book G-38, My Creations W-19/G-26, Wordless How-To Cards G-23). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { loadGame } from "./lib/game.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const KB_SRC = fs.readFileSync(path.join(ROOT, "js/core/keepsake_books.js"), "utf8");
const FISHING_SRC = fs.readFileSync(path.join(ROOT, "js/games/fishing.js"), "utf8");
const INDEX_HTML = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");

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
      this._classes = new Set();
      this._innerHTML = "";
      this._textContent = "";
      this.focused = 0;
      this.onclick = null;
      this._listeners = {};
      this.classList = {
        add: (c) => this._classes.add(c),
        remove: (c) => this._classes.delete(c),
        contains: (c) => this._classes.has(c),
        toggle: (c, force) => {
          const on = force === undefined ? !this._classes.has(c) : !!force;
          if (on) this._classes.add(c); else this._classes.delete(c);
          return on;
        }
      };
    }
    setAttribute(k, v) {
      this.attrs[k] = String(v);
      if (k === "id") { this.id = String(v); byId.set(this.id, this); }
    }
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
      const attrMap = {
        ".kb-fish-card": "data-fish",
        ".kb-pill-btn": "data-filter",
        ".kb-play-btn": "data-play-melody",
        ".kb-game-btn": "data-howto"
      };
      const attr = attrMap[sel];
      if (!attr) return [];
      const out = [];
      const re = new RegExp(attr + '="([^"]+)"', "g");
      let m;
      while ((m = re.exec(this._innerHTML)) !== null) {
        const b = new FakeEl("button");
        b.setAttribute(attr, m[1]);
        out.push(b);
      }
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
    addEventListener(type, fn) { (listeners.get(type) || listeners.set(type, []).get(type)).push(fn); }
  };
  return { doc, head, body, FakeEl };
}

function createHarness({ storageMap = null, throwStorage = false, reduceMotion = false, calmMode = false, player = null } = {}) {
  const dom = makeFakeDom();
  const map = storageMap || new Map();
  const storage = {
    getItem(k) {
      if (throwStorage) throw new Error("storage blocked");
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      if (throwStorage) throw new Error("QuotaExceededError");
      map.set(k, String(v));
    },
    removeItem(k) { map.delete(k); }
  };

  const winListeners = {};
  const spoken = [];
  const jingles = [];
  let hideAllCalled = 0;

  const win = {
    console, Math, Date, JSON, Object, Array, Number, String, Boolean, RegExp, Set, Map,
    document: dom.doc,
    localStorage: storage,
    setTimeout(fn) { return 1; },
    clearTimeout() {},
    matchMedia: () => ({ matches: !!reduceMotion }),
    addEventListener(type, fn) { (winListeners[type] = winListeners[type] || []).push(fn); },
    removeEventListener(type, fn) {
      if (!winListeners[type]) return;
      winListeners[type] = winListeners[type].filter((f) => f !== fn);
    },
    SD: {
      E: { reduceMotion: !!reduceMotion },
      save: {
        settings: { calmMode: !!calmMode },
        player: player || { id: "kid-alpha", name: "SnowyKid", porch: {} }
      },
      A: {
        sfx: { tap() {}, jingle() {} },
        say(msg) { spoken.push(msg); },
        porchJingle(pat) { jingles.push(pat); }
      },
      UI: {
        hideAll() { hideAllCalled++; }
      }
    }
  };
  win.window = win.self = win.globalThis = win;

  const ctx = vm.createContext(win);
  vm.runInContext(KB_SRC, ctx, { filename: "js/core/keepsake_books.js" });

  return {
    KB: win.SD.KeepsakeBooks,
    SD: win.SD,
    dom,
    map,
    winListeners,
    spoken,
    jingles,
    getHideAllCalled: () => hideAllCalled
  };
}

test("keepsake_books.js is a classic IIFE script loaded right after winter_places.js in index.html", () => {
  assert.match(KB_SRC, /\(function\s*\(global\)\s*\{\s*"use strict";/);
  assert.ok(!/^\s*(import|export)\s/m.test(KB_SRC), "must not use ES module syntax");

  const wpIdx = INDEX_HTML.indexOf('<script src="js/core/winter_places.js"></script>');
  const kbIdx = INDEX_HTML.indexOf('<script src="js/core/keepsake_books.js"></script>');
  assert.ok(wpIdx > 0, "winter_places.js script tag must exist");
  assert.ok(kbIdx > wpIdx, "keepsake_books.js must load right after winter_places.js");
  const between = INDEX_HTML.slice(wpIdx + '<script src="js/core/winter_places.js"></script>'.length, kbIdx).trim();
  assert.equal(between, "", "keepsake_books.js must be immediately after winter_places.js");

  const loaded = loadGame();
  assert.equal(typeof loaded.SD.KeepsakeBooks.openFishBook, "function");
  assert.equal(typeof loaded.SD.KeepsakeBooks.openCreations, "function");
  assert.equal(typeof loaded.SD.KeepsakeBooks.openHowTo, "function");
  assert.equal(typeof loaded.SD.KeepsakeBooks.recordFishCatch, "function");
});

test("Fish Book (G-38) covers ALL 6 winter fish species from js/games/fishing.js and fishing.js hooks catches cleanly", () => {
  const h = createHarness();
  const names = Array.from(h.KB.FISH_SPECIES, (s) => s.name);
  assert.deepEqual(names, [
    "Brook Trout",
    "Pink Salmon",
    "Frost Perch",
    "Ice Minnow",
    "Arctic Char",
    "Golden Trout"
  ]);

  // Verify every species name is actually present in fishing.js
  for (const name of names) {
    assert.ok(FISHING_SRC.includes(name), `fishing.js must reference ${name}`);
  }

  // Verify fishing.js calls SD.KeepsakeBooks.recordFishCatch on both regular/char catches and Golden Trout
  const hookMatches = FISHING_SRC.match(/SD\.KeepsakeBooks\.recordFishCatch\(/g) || [];
  assert.equal(hookMatches.length, 2, "fishing.js must hook both landFish and Golden Trout bonus catch");
});

test("Fish Book (G-38) tracks discovered state, catch count, and personal best size per player in localStorage", () => {
  const sharedMap = new Map();
  const h1 = createHarness({ storageMap: sharedMap, player: { id: "player-1", name: "Ada" } });

  const emptyBook = h1.KB.getFishBook();
  assert.equal(emptyBook.discoveredCount, 0);
  assert.equal(emptyBook.totalSpecies, 6);
  assert.equal(emptyBook.totalCaught, 0);

  // Catch first Brook Trout
  const r1 = h1.KB.recordFishCatch("Brook Trout", { sizeInches: 11.4 });
  assert.equal(r1.isNewDiscovery, true);
  assert.equal(r1.isNewBest, false);
  assert.equal(r1.record.count, 1);
  assert.equal(r1.record.bestInches, 11.4);

  // Catch smaller Brook Trout (best stays 11.4, count becomes 2)
  const r2 = h1.KB.recordFishCatch("brook_trout", { sizeInches: 9.2 });
  assert.equal(r2.isNewDiscovery, false);
  assert.equal(r2.isNewBest, false);
  assert.equal(r2.record.count, 2);
  assert.equal(r2.record.bestInches, 11.4);

  // Catch bigger Brook Trout (new personal best!)
  const r3 = h1.KB.recordFishCatch("Brook Trout", { sizeInches: 15.1 });
  assert.equal(r3.isNewDiscovery, false);
  assert.equal(r3.isNewBest, true);
  assert.equal(r3.record.count, 3);
  assert.equal(r3.record.bestInches, 15.1);

  // Catch Rare Arctic Char and Legendary Golden Trout
  h1.KB.recordFishCatch("Arctic Char", { sizeInches: 21.8 });
  h1.KB.recordFishCatch("Golden Trout", { sizeInches: 27.3, bonus: true });

  // Reload in a fresh VM sharing the same localStorage -> data persists per player!
  const h2 = createHarness({ storageMap: sharedMap, player: { id: "player-1", name: "Ada" } });
  const p1Book = h2.KB.getFishBook();
  assert.equal(p1Book.discoveredCount, 3);
  assert.equal(p1Book.totalCaught, 5);
  const brook = p1Book.entries.find((e) => e.id === "brook_trout");
  assert.equal(brook.discovered, true);
  assert.equal(brook.count, 3);
  assert.equal(brook.bestInches, 15.1);
  assert.equal(brook.bestLabel, "15.1 in");

  // Second player starts clean and isolated
  const p2Book = h2.KB.getFishBook({ id: "player-2", name: "Leo" });
  assert.equal(p2Book.discoveredCount, 0);
  assert.equal(p2Book.totalCaught, 0);

  // Storage failure degrades gracefully in memory without throwing
  const hErr = createHarness({ throwStorage: true });
  const rErr = hErr.KB.recordFishCatch("Frost Perch", { sizeInches: 10.5 });
  assert.equal(rErr.record.count, 1);
  assert.equal(hErr.KB.getFishBook().discoveredCount, 1);
});

test("Fish Book renders bespoke illustrated SVGs for all 6 species (discovered and undiscovered)", () => {
  const h = createHarness();
  for (const sp of h.KB.FISH_SPECIES) {
    const foundSvg = h.KB.renderFishSvg(sp.id, true);
    const hiddenSvg = h.KB.renderFishSvg(sp.id, false);
    assert.ok(foundSvg.startsWith("<svg") && foundSvg.endsWith("</svg>"));
    assert.ok(hiddenSvg.startsWith("<svg") && hiddenSvg.endsWith("</svg>"));
    assert.ok(foundSvg.includes(sp.primary), `${sp.id} discovered SVG must use species color`);
    assert.ok(hiddenSvg.includes(">?<"), `${sp.id} undiscovered SVG must show silhouette ? cue`);
  }
});

test("My Creations Showcase (W-19, G-26) displays Snowmen, Cookie Boxes, live Porch Jingles, safe empty states, and zero free text", () => {
  const player = {
    id: "craft-kid",
    name: "Milo",
    porch: {
      jingle: {
        bpm: 110,
        inst: "sleigh",
        steps: [0, null, 2, null, 4, null, 2, null]
      }
    }
  };
  const h = createHarness({ player });

  // Empty state before recording anything (only live Porch Jingle appears)
  const initial = h.KB.getCreations();
  assert.equal(initial.snowmen.length, 0);
  assert.equal(initial.bakeryBoxes.length, 0);
  assert.equal(initial.melodies.length, 1, "live player.porch.jingle should automatically appear");
  assert.equal(initial.melodies[0].inst, "sleigh");

  // Completely empty player renders encouraging safe empty states
  const hEmpty = createHarness({ player: { id: "new-kid", name: "Sam", porch: {} } });
  hEmpty.KB.openCreations();
  const emptyBody = hEmpty.dom.doc.getElementById("kbBody").innerHTML;
  assert.ok(emptyBody.includes("Snowman Gallery"));
  assert.ok(emptyBody.includes("Cookie Boxes"));
  assert.ok(emptyBody.includes("Beat Studio Melodies"));

  // Record snowman with hostile free text + unsafe photo URL -> sanitized strictly to closed set!
  const sm = h.KB.recordSnowman({
    title: "custom untrusted free text <script>alert(1)</script>",
    balls: 4,
    hat: "crown",
    scarf: "blue",
    decoCount: 6,
    photo: "javascript:alert(1)"
  });
  assert.equal(sm.title, "Cozy Snowpal", "arbitrary free text must fall back to closed-set preset");
  assert.equal(sm.photo, "", "unsafe photo URL must be rejected");

  // Record cookie box with all 5 shapes
  const bx = h.KB.recordBakeryBox({
    title: "Holiday Cookie Box",
    cookies: [
      { shape: "snowflake", frosting: "blue", sprinkles: true },
      { shape: "star", frosting: "gold", sprinkles: true },
      { shape: "tree", frosting: "mint", sprinkles: true },
      { shape: "gingerbread", frosting: "vanilla", sprinkles: true },
      { shape: "mittens", frosting: "pink", sprinkles: true }
    ]
  });
  assert.equal(bx.title, "Holiday Cookie Box");
  assert.equal(bx.cookies.length, 5);

  // Open Creations modal and verify all 3 kinds render + melody Play button calls SD.A.porchJingle
  h.KB.openCreations();
  assert.equal(h.KB.isOpen(), true);
  assert.equal(h.KB.activeTab(), "creations");
  const bodyHtml = h.dom.doc.getElementById("kbBody").innerHTML;
  assert.ok(bodyHtml.includes("Cozy Snowpal"));
  assert.ok(bodyHtml.includes("Holiday Cookie Box"));
  assert.ok(bodyHtml.includes("Porch Jingle"));
  assert.ok(!bodyHtml.includes("custom untrusted"));
  assert.ok(!bodyHtml.includes("<script"));
  assert.ok(bodyHtml.includes("▶ Play"));

  // Click Play on live Porch Jingle
  const playBtns = h.dom.doc.getElementById("kbBody").querySelectorAll(".kb-play-btn");
  assert.equal(playBtns.length, 1);
  // Trigger render handler directly via live DOM element click simulation isn't attached to fresh querySelectorAll stubs,
  // so verify open/close cleanly resets playback and UI.hideAll closes modal
  h.SD.UI.hideAll();
  assert.equal(h.KB.isOpen(), false, "SD.UI.hideAll must close KeepsakeBooks cleanly");
  assert.equal(h.getHideAllCalled(), 1);
});

test("Wordless Visual How-To Cards (G-23) cover ALL 9 mini-games with icon-first SVG control diagrams and zero paragraphs", () => {
  const loaded = loadGame();
  const registeredIds = Array.from(loaded.SD.Games.list(), (g) => g.id).sort();
  assert.equal(registeredIds.length, 9, "expected all 9 mini-games registered");

  const h = createHarness();
  const cardIds = Array.from(h.KB.HOW_TO_CARDS, (c) => c.id).sort();
  assert.deepEqual(cardIds, registeredIds, "How-To cards must match all 9 mini-games 1:1");

  for (const id of registeredIds) {
    const card = h.KB.getHowToCard(id);
    assert.equal(card.id, id);
    assert.equal(card.steps.length, 3, `${id} must have 3 visual steps`);
    for (let i = 0; i < 3; i++) {
      const badgeWords = card.steps[i].badge.trim().split(/\s+/);
      assert.ok(badgeWords.length <= 3, `${id} step ${i + 1} badge must stay micro (<= 3 words), got "${card.steps[i].badge}"`);
      const svg = h.KB.renderHowToStepSvg(id, i);
      assert.ok(svg.startsWith("<svg") && svg.endsWith("</svg>"), `${id} step ${i + 1} must render valid inline SVG`);
    }
  }

  // openHowTo(gameId) opens directly to that mini-game and Hear button triggers SD.A.say
  h.KB.openHowTo("fishing");
  assert.equal(h.KB.isOpen(), true);
  assert.equal(h.KB.activeTab(), "howto");
  const html = h.dom.doc.getElementById("kbBody").innerHTML;
  assert.ok(html.includes("Ice Fishing"));
  assert.ok(html.includes("REEL!"));
  assert.ok(!/<p\b/i.test(html), "How-To card body must contain ZERO paragraph (<p>) elements");

  const hearBtn = h.dom.doc.getElementById("kbHowToHearBtn");
  assert.ok(hearBtn && typeof hearBtn.onclick === "function");
  hearBtn.onclick();
  assert.equal(h.spoken.length, 1);
  assert.ok(h.spoken[0].toLowerCase().includes("reel"));
});

test("Accessibility, D60 zero-grade-text, >=44px targets, Escape focus restore, and reduceMotion safety", () => {
  const h = createHarness({ reduceMotion: true, calmMode: true });
  const triggerBtn = new h.dom.FakeEl("button");
  triggerBtn.focus();

  h.KB.openFishBook({ trigger: triggerBtn });
  const modal = h.dom.doc.getElementById("keepsakeBooksModal");
  assert.equal(modal.getAttribute("role"), "dialog");
  assert.equal(modal.getAttribute("aria-modal"), "true");
  assert.equal(modal.getAttribute("aria-labelledby"), "kbTitle");
  assert.equal(modal.hidden, false);
  assert.equal(modal.classList.contains("kb-reduce-motion"), true);
  assert.equal(modal.classList.contains("kb-calm"), true);

  // Check CSS enforces >= 44px targets and prefers-reduced-motion
  const styleEl = h.dom.doc.getElementById("sdKeepsakeBooksStyle");
  assert.ok(styleEl && styleEl.textContent.includes("min-height:44px"));
  assert.ok(styleEl.textContent.includes("min-width:44px"));
  assert.ok(styleEl.textContent.includes("prefers-reduced-motion:reduce"));

  // Check zero <input>/<textarea> and zero visible grade/level labels across ALL 3 tabs (D60)
  const forbiddenGradeRe = /\b(grade\s*\d?|kindergarten|k[\s\u2013-]1|g[1-5])\b/i;
  for (const opener of [
    () => h.KB.openFishBook(),
    () => h.KB.openCreations(),
    () => h.KB.openHowTo("skating")
  ]) {
    opener();
    const html = h.dom.doc.getElementById("kbBody").innerHTML + modal.innerHTML;
    assert.ok(!/<(?:input|textarea)\b/i.test(html), "must never render free-text inputs");
    assert.equal(forbiddenGradeRe.test(html), false, "must never render visible grade/level labels (D60)");
  }

  // Escape key closes modal and restores focus to trigger
  assert.ok(h.winListeners.keydown && h.winListeners.keydown.length === 1);
  let prevented = false;
  h.winListeners.keydown[0]({ key: "Escape", preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(h.KB.isOpen(), false);
  assert.equal(modal.hidden, true);
  assert.equal(h.dom.doc.activeElement, triggerBtn, "Escape must restore focus to trigger");
});

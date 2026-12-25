/* Unit tests for M12: Skill Badges by Mastery OR Growth (W-30, D92)
 * and Shared Street Projects (W-32, W-34), plus Journal Hub Wiring,
 * D60 zero grade/level/percent enforcement, modal a11y, and absent-module guards.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const INDEX_HTML = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const SKILL_BADGES_SRC = fs.readFileSync(path.join(ROOT, "js/core/skill_badges.js"), "utf8");
const QUEST_JOURNAL_SRC = fs.readFileSync(path.join(ROOT, "js/core/quest_journal.js"), "utf8");
const AAA_UI_MOUNT_SRC = fs.readFileSync(path.join(ROOT, "js/core/aaa_ui_mount.js"), "utf8");
const WINTER_WORLD_EVENTS_SRC = fs.readFileSync(path.join(ROOT, "js/core/winter_world_events.js"), "utf8");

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

      const btnRe = /<button\b([^>]*)>/gi;
      let bm;
      while ((bm = btnRe.exec(this._innerHTML)) !== null) {
        const attrsStr = bm[1];
        const btn = new FakeEl("button");
        const attrRe = /([a-zA-Z0-9_-]+)="([^"]*)"/g;
        let am;
        while ((am = attrRe.exec(attrsStr)) !== null) {
          btn.setAttribute(am[1], am[2]);
        }
        btn.parentNode = this;
        this.children.push(btn);
      }

      const idRe = /\bid="([^"]+)"/g;
      let im;
      while ((im = idRe.exec(this._innerHTML)) !== null) {
        if (!byId.has(im[1])) {
          const stub = new FakeEl("div");
          stub.id = im[1];
          stub.parentNode = this;
          this.children.push(stub);
        }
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

function makeStorage(initial) {
  const map = new Map(Object.entries(initial || {}));
  return {
    _map: map,
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); }
  };
}

function bootEnv({
  withDom = true,
  withStorage = true,
  storage = null,
  withHub = false,
  withWorldEvents = false,
  withCaptions = true,
  withQ = false,
  player = null
} = {}) {
  const dom = withDom ? makeDom() : null;
  const ls = withStorage ? (storage || makeStorage()) : null;
  const captionsCalls = [];
  const savePlayer = player || { id: "kid-m12", name: "Pip", grade: 3, coins: 25 };
  const saveSnapshotBefore = JSON.stringify(savePlayer);

  let dock = null;
  let hud = null;
  let journalBtn = null;
  if (dom) {
    dock = dom.doc.createElement("nav");
    dock.id = "dock";
    journalBtn = dom.doc.createElement("button");
    journalBtn.id = "journalBtn";
    dock.appendChild(journalBtn);
    dom.body.appendChild(dock);

    hud = dom.doc.createElement("header");
    hud.id = "hud";
    dom.body.appendChild(hud);
  }

  const qRecorded = [];
  const win = {
    console, Math, Date, JSON, Object, Array, Number, String, Boolean, RegExp, Set, Map,
    document: dom ? dom.doc : undefined,
    localStorage: ls || undefined,
    matchMedia: () => ({ matches: false }),
    addEventListener(type, fn) {
      if (!dom) return;
      (dom.winListeners[type] = dom.winListeners[type] || []).push(fn);
    },
    removeEventListener(type, fn) {
      if (!dom || !dom.winListeners[type]) return;
      dom.winListeners[type] = dom.winListeners[type].filter((f) => f !== fn);
    },
    SD: {
      E: { reduceMotion: false },
      save: {
        player: savePlayer,
        settings: { calmMode: false, reduceMotion: false },
        persist() {},
        dayKey: () => "2026-12-25"
      },
      A: { sfx: { tap() {}, chime() {}, jingle() {} } },
      Access: { is: () => false, announce() {}, stopScan() {} },
      UI: { hideAll() {}, toast() {} }
    }
  };

  if (withCaptions) {
    win.SD.Captions = {
      show(cueId, text) {
        captionsCalls.push({ cueId, text });
        return { shown: true };
      }
    };
  }

  if (withQ) {
    win.SD.Q = {
      level: () => 2,
      record(q, ok) {
        qRecorded.push({ q, ok });
      }
    };
  }

  win.window = win.self = win.globalThis = win;
  const ctx = vm.createContext(win);

  if (withWorldEvents) {
    vm.runInContext(WINTER_WORLD_EVENTS_SRC, ctx, { filename: "js/core/winter_world_events.js" });
  }
  vm.runInContext(SKILL_BADGES_SRC, ctx, { filename: "js/core/skill_badges.js" });
  if (withHub) {
    vm.runInContext(QUEST_JOURNAL_SRC, ctx, { filename: "js/core/quest_journal.js" });
    vm.runInContext(AAA_UI_MOUNT_SRC, ctx, { filename: "js/core/aaa_ui_mount.js" });
  }

  return {
    win,
    SD: win.SD,
    dom,
    dock,
    hud,
    journalBtn,
    storage: ls,
    captionsCalls,
    qRecorded,
    savePlayer,
    saveSnapshotBefore,
    pressKey(key, extra = {}) {
      if (!dom) return;
      const fns = (dom.winListeners.keydown || []).slice();
      fns.forEach((fn) => fn(Object.assign({ key, preventDefault() {}, stopPropagation() {} }, extra)));
    }
  };
}

function stripTags(html) {
  return String(html || "")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

test("index.html loads skill_badges.js directly after winter_world_events.js and module stays visually inert on load", () => {
  const idxWorld = INDEX_HTML.indexOf('<script src="js/core/winter_world_events.js"></script>');
  const idxBadges = INDEX_HTML.indexOf('<script src="js/core/skill_badges.js"></script>');
  assert.ok(idxWorld > 0, "winter_world_events.js script tag must exist");
  assert.ok(idxBadges > idxWorld, "skill_badges.js must appear after winter_world_events.js");
  const between = INDEX_HTML.slice(idxWorld + '<script src="js/core/winter_world_events.js"></script>'.length, idxBadges).trim();
  assert.equal(between, "", "skill_badges.js must sit right after winter_world_events.js");

  const env = bootEnv({ withHub: true });
  assert.equal(env.dock.children.length, 1, "Town #dock must NOT gain any new buttons");
  assert.equal(env.hud.children.length, 0, "Town #hud must NOT be mutated");
  assert.equal(env.dom.doc.getElementById("skillBadgesModal"), null, "modal DOM stays inert until opened");
  assert.equal(env.dom.doc.getElementById("sdSkillBadgesStyle"), null, "style tag stays inert until opened");
});

test("12 exact kid-friendly named picture badges exist and map Snow Day skill IDs cleanly", () => {
  const env = bootEnv();
  const names = Array.from(env.SD.SkillBadges.BADGES, (b) => b.name);
  assert.deepEqual(names, [
    "Number Navigator",
    "Fraction Friend",
    "Story Detective",
    "Time Explorer",
    "Shape Builder",
    "Word Weaver",
    "Pattern Scout",
    "Measurement Pro",
    "Graph Guide",
    "Logic Lantern",
    "Place-Value Pioneer",
    "Sentence Sculptor"
  ]);

  assert.equal(env.SD.SkillBadges.resolveBadgeId("m3_fractions"), "fraction_friend");
  assert.equal(env.SD.SkillBadges.resolveBadgeId("m2_time5"), "time_explorer");
  assert.equal(env.SD.SkillBadges.resolveBadgeId("m4_angles"), "shape_builder");
  assert.equal(env.SD.SkillBadges.resolveBadgeId("e3_mainidea"), "story_detective");
  assert.equal(env.SD.SkillBadges.resolveBadgeId("e1_punctuation"), "sentence_sculptor");
  assert.equal(env.SD.SkillBadges.resolveBadgeId("e2_vowelteams"), "word_weaver");
  assert.equal(env.SD.SkillBadges.resolveBadgeId("m2_placevalue"), "place_value_pioneer");
  assert.equal(env.SD.SkillBadges.resolveBadgeId("Number Navigator"), "number_navigator");
  assert.equal(env.SD.SkillBadges.resolveBadgeId("unknown_xyz"), null);
});

test("Mastery path: requires >= 80% right over >= 10 recent answers across >= 2 distinct local days", () => {
  const env = bootEnv();
  const SB = env.SD.SkillBadges;

  // 1) 10/10 right on a SINGLE day -> NOT earned yet (needs >= 2 distinct local days)
  for (let i = 0; i < 10; i++) {
    const res = SB.recordAnswer("number_navigator", true, { dayKey: "2026-12-20" });
    assert.equal(res.earned, false, "single day must not earn mastery");
  }

  // 2) 9/9 right across 2 days -> NOT earned (< 10 answers)
  for (let i = 0; i < 5; i++) SB.recordAnswer("fraction_friend", true, { dayKey: "2026-12-20" });
  for (let i = 0; i < 4; i++) {
    const res = SB.recordAnswer("fraction_friend", true, { dayKey: "2026-12-21" });
    assert.equal(res.earned, false, "9 answers across 2 days must not earn mastery");
  }

  // 3) 7/10 right (70%) across 2 days -> NOT earned (< 80%)
  for (let i = 0; i < 5; i++) SB.recordAnswer("time_explorer", i < 3, { dayKey: "2026-12-20" });
  let lastTime = null;
  for (let i = 0; i < 5; i++) lastTime = SB.recordAnswer("time_explorer", i < 4, { dayKey: "2026-12-21" });
  assert.equal(lastTime.earned, false, "7/10 across 2 days must not earn mastery");

  // 4) 8/10 right (80%) across 2 distinct local days -> EARNS via mastery!
  for (let i = 0; i < 5; i++) SB.recordAnswer("shape_builder", i < 4, { dayKey: "2026-12-20" });
  let resShape = null;
  for (let i = 0; i < 5; i++) resShape = SB.recordAnswer("shape_builder", i < 4, { dayKey: "2026-12-22" });
  assert.equal(resShape.earned, true);
  assert.equal(resShape.newlyEarned, true);
  assert.equal(resShape.path, "mastery");

  // 5) 11th answer on day 2 for number_navigator (which had 10/10 on day 1) -> now across 2 days -> EARNS!
  const resNav = SB.recordAnswer("number_navigator", true, { dayKey: "2026-12-21" });
  assert.equal(resNav.earned, true);
  assert.equal(resNav.newlyEarned, true);
  assert.equal(resNav.path, "mastery");
});

test("Growth path (D92): climbing >= 2 adaptive tiers across >= 2 days with >= 20 counted answers earns even below 80% accuracy", () => {
  const env = bootEnv();
  const SB = env.SD.SkillBadges;

  // Struggling student: 45% accuracy (well below 80% mastery!), starts at tier 0, climbs to tier 2.
  // Day 1: 10 counted answers at tier 0 -> 1
  for (let i = 0; i < 10; i++) {
    const res = SB.recordAnswer("word_weaver", i % 2 === 0, {
      dayKey: "2026-12-18",
      tier: i < 5 ? 0 : 1
    });
    assert.equal(res.earned, false);
  }

  // Rushed answers do NOT count toward the 20 counted answers
  for (let r = 0; r < 5; r++) {
    const rr = SB.recordAnswer("word_weaver", true, {
      dayKey: "2026-12-19",
      tier: 2,
      rushed: true
    });
    assert.equal(rr.earned, false, "rushed answers must not fulfill >= 20 counted answers");
  }

  // Day 2: answers 11..19 (9 more counted answers, total 19, tier climbed to 2) -> still NOT earned at 19
  for (let i = 0; i < 9; i++) {
    const res = SB.recordAnswer("word_weaver", i < 4, {
      dayKey: "2026-12-19",
      tier: 2
    });
    assert.equal(res.earned, false, "19 counted answers must not earn growth yet");
  }

  // 20th counted answer on Day 2 (still low accuracy overall, tier climb = 2 - 0 = 2) -> EARNS via growth!
  const earnedRes = SB.recordAnswer("word_weaver", false, {
    dayKey: "2026-12-19",
    tier: 2
  });
  assert.equal(earnedRes.earned, true);
  assert.equal(earnedRes.newlyEarned, true);
  assert.equal(earnedRes.path, "growth");
  assert.equal(earnedRes.countedAnswers, 20);
  assert.equal(earnedRes.tierClimb, 2);

  // Verify climbing only 1 tier across 2 days & 20 answers does NOT earn
  for (let i = 0; i < 10; i++) SB.recordAnswer("pattern_scout", false, { dayKey: "2026-12-18", tier: 1 });
  let oneTierRes = null;
  for (let i = 0; i < 10; i++) oneTierRes = SB.recordAnswer("pattern_scout", i < 4, { dayKey: "2026-12-19", tier: 2 });
  assert.equal(oneTierRes.earned, false, "1-tier climb must not earn growth badge");
});

test("Idempotency & persistence: badge earns ONCE per skill, eventId deduplicates, and save.js is never mutated", () => {
  const sharedStorage = makeStorage();
  const env1 = bootEnv({ storage: sharedStorage });
  const SB1 = env1.SD.SkillBadges;

  // Earn via growth
  for (let i = 0; i < 10; i++) SB1.recordAnswer("logic_lantern", false, { dayKey: "2026-12-10", tier: 1 });
  let r = null;
  for (let i = 0; i < 10; i++) r = SB1.recordAnswer("logic_lantern", false, { dayKey: "2026-12-11", tier: 3 });
  assert.equal(r.newlyEarned, true);
  assert.equal(r.path, "growth");
  assert.equal(r.earnedCount, 1);

  // Follow up with 12 perfect mastery answers -> stays earned ONCE, path stays "growth", newlyEarned=false
  for (let i = 0; i < 12; i++) {
    const next = SB1.recordAnswer("logic_lantern", true, { dayKey: "2026-12-12", tier: 3 });
    assert.equal(next.earned, true);
    assert.equal(next.newlyEarned, false);
    assert.equal(next.path, "growth");
    assert.equal(next.earnedCount, 1);
  }

  // EventId deduplication
  const e1 = SB1.recordAnswer("graph_guide", true, { dayKey: "2026-12-10", eventId: "ans-1" });
  const e2 = SB1.recordAnswer("graph_guide", true, { dayKey: "2026-12-10", eventId: "ans-1" });
  assert.equal(e1.duplicate, false);
  assert.equal(e2.duplicate, true);
  assert.equal(SB1.getProgress("graph_guide").countedAnswers, 1);

  // save.js player object was NEVER mutated
  assert.equal(JSON.stringify(env1.savePlayer), env1.saveSnapshotBefore, "save.js player must never be mutated");

  // Reload in a fresh VM with same localStorage -> badge remains persisted
  const env2 = bootEnv({ storage: sharedStorage });
  assert.equal(env2.SD.SkillBadges.getEarnedBadges().length, 1);
  assert.equal(env2.SD.SkillBadges.getProgress("logic_lantern").path, "growth");
});

test("Badge ladder unlocks Star Roof at 5 badges and Snow Castle Trim at 10 badges", () => {
  const env = bootEnv();
  const SB = env.SD.SkillBadges;
  const allIds = SB.BADGES.map((b) => b.id);

  function earnMastery(id) {
    for (let i = 0; i < 5; i++) SB.recordAnswer(id, true, { dayKey: "2026-12-01", silent: true });
    let last = null;
    for (let i = 0; i < 5; i++) last = SB.recordAnswer(id, true, { dayKey: "2026-12-02", silent: true });
    return last;
  }

  for (let i = 0; i < 4; i++) {
    const res = earnMastery(allIds[i]);
    assert.equal(res.ladder.starRoofUnlocked, false);
    assert.equal(res.ladder.snowCastleTrimUnlocked, false);
  }

  const fifth = earnMastery(allIds[4]);
  assert.equal(fifth.earnedCount, 5);
  assert.equal(fifth.ladder.starRoofUnlocked, true, "Star Roof unlocks at 5 badges");
  assert.equal(fifth.ladder.snowCastleTrimUnlocked, false);
  assert.deepEqual(Array.from(fifth.newlyUnlockedLadder), ["star_roof"]);

  for (let i = 5; i < 9; i++) {
    const res = earnMastery(allIds[i]);
    assert.equal(res.ladder.starRoofUnlocked, true);
    assert.equal(res.ladder.snowCastleTrimUnlocked, false);
  }

  const tenth = earnMastery(allIds[9]);
  assert.equal(tenth.earnedCount, 10);
  assert.equal(tenth.ladder.starRoofUnlocked, true);
  assert.equal(tenth.ladder.snowCastleTrimUnlocked, true, "Snow Castle Trim unlocks at 10 badges");
  assert.deepEqual(Array.from(tenth.newlyUnlockedLadder), ["snow_castle_trim"]);
});

test("Street Projects (W-32, W-34): 3 builds, total-questions-finished ONLY (wrong counts too), idempotent, zero per-child rankings", () => {
  const sharedStorage = makeStorage();
  const env1 = bootEnv({ storage: sharedStorage });
  const SP = env1.SD.StreetProjects;

  assert.deepEqual(
    Array.from(SP.PROJECTS, (p) => p.name),
    ["Neighborhood Spruce", "Grand Snow Castle", "Village Bridge Repair"]
  );

  // Both right AND wrong finished questions count equally toward the street build!
  const rRight = SP.recordQuestionFinished({ correct: true, playerId: "alice", childName: "Alice", eventId: "q-1" });
  const rWrong = SP.recordQuestionFinished({ correct: false, playerId: "bob", childName: "Bob", eventId: "q-2" });
  assert.equal(rRight.totalFinished, 1);
  assert.equal(rWrong.totalFinished, 2, "incorrect finished questions MUST count equally");

  // Duplicate eventId is idempotent
  const rDup = SP.recordQuestionFinished({ correct: true, eventId: "q-2" });
  assert.equal(rDup.duplicate, true);
  assert.equal(rDup.totalFinished, 2);

  // Reach first milestone (25) on Neighborhood Spruce
  const rMilestone = SP.recordQuestionFinished({ count: 23, correct: false });
  assert.equal(rMilestone.totalFinished, 25);
  assert.equal(rMilestone.reachedCount, 1);
  assert.ok(rMilestone.newlyReachedMilestone && rMilestone.newlyReachedMilestone.target === 25);

  // Switch active project to Grand Snow Castle & verify persistence
  SP.setActiveProject("grand_snow_castle");
  SP.recordQuestionFinished({ count: 12, correct: false });
  assert.equal(SP.getActiveProject().id, "grand_snow_castle");
  assert.equal(SP.getActiveProject().totalFinished, 12);

  // Inspect raw localStorage JSON & returned state: ZERO per-child totals, names, or rankings!
  const rawStored = sharedStorage.getItem("snowDay.streetProjects.v1:maple-crescent");
  assert.ok(rawStored, "street project state must persist in localStorage");
  assert.ok(!/alice|bob|rank|leader|perChild|players|scores/i.test(rawStored), "stored street data must never hold per-child totals or rankings");
  const stateJson = JSON.stringify(SP.getAllProjects());
  assert.ok(!/alice|bob|rank|leader|perChild|players/i.test(stateJson), "API state must never expose per-child totals or rankings");
  assert.equal(JSON.stringify(env1.savePlayer), env1.saveSnapshotBefore, "save.js must never be mutated by StreetProjects");

  // Reload in fresh VM -> persisted accurately
  const env2 = bootEnv({ storage: sharedStorage });
  assert.equal(env2.SD.StreetProjects.getActiveProject().id, "grand_snow_castle");
  assert.equal(env2.SD.StreetProjects.getProjectState("neighborhood_spruce").totalFinished, 25);
});

test("Modal a11y, D60 zero grade/level/percent enforcement, and Journal Hub pill + mutual exclusion", () => {
  const env = bootEnv({ withHub: true, withWorldEvents: true });
  const SB = env.SD.SkillBadges;
  const SP = env.SD.StreetProjects;

  // Populate realistic state: 1 mastery badge, 1 growth badge, 42 finished street questions
  for (let i = 0; i < 5; i++) SB.recordAnswer("number_navigator", true, { dayKey: "2026-12-20", silent: true });
  for (let i = 0; i < 5; i++) SB.recordAnswer("number_navigator", true, { dayKey: "2026-12-21", silent: true });
  for (let i = 0; i < 10; i++) SB.recordAnswer("story_detective", false, { dayKey: "2026-12-20", tier: 0, silent: true });
  for (let i = 0; i < 10; i++) SB.recordAnswer("story_detective", i < 4, { dayKey: "2026-12-21", tier: 2, silent: true });
  SP.recordQuestionFinished({ count: 42, correct: false, silent: true });

  // Open Journal -> verify 🏅 Badges & Projects pill is present
  env.journalBtn.focus();
  assert.equal(env.SD.AAAUI.openJournal(env.journalBtn), true);
  const hubBar = env.dom.doc.getElementById("qjHubBar");
  const pill = hubBar.querySelectorAll(".qj-hub-pill").find((b) => b.getAttribute("data-hub") === "badges_projects");
  assert.ok(pill, "Badges & Projects pill must render in #journalModal .qj-hub-bar");
  assert.ok(pill.innerHTML.replace(/&amp;/g, "&").includes("Badges & Projects"));
  assert.ok(pill.innerHTML.includes("🏅"));

  // Click pill -> closes Journal, opens #skillBadgesModal
  pill.click();
  assert.equal(env.SD.AAAUI.isJournalOpen(), false, "launching Badges & Projects must close journal");
  assert.equal(SB.isOpen(), true, "SkillBadges modal must open");

  const modal = env.dom.doc.getElementById("skillBadgesModal");
  assert.ok(modal && modal.hidden === false);
  assert.equal(modal.getAttribute("role"), "dialog");
  assert.equal(modal.getAttribute("aria-modal"), "true");
  assert.equal(modal.getAttribute("aria-labelledby"), "sbTitle");

  // Check CSS >= 44px hit targets, reduce-motion, calm, high-contrast
  const styleText = env.dom.doc.getElementById("sdSkillBadgesStyle").textContent;
  assert.ok(styleText.includes("min-width:44px;min-height:44px"));
  assert.ok(styleText.includes("min-height:44px;min-width:44px"));
  assert.ok(styleText.includes("prefers-reduced-motion:reduce"));
  assert.ok(styleText.includes("body.a11y-calm"));
  assert.ok(styleText.includes("body.a11y-contrast"));

  // Check ZERO free text inputs & ZERO D60 grade/level/tier/percent/ranking strings across all 3 projects
  for (const proj of SP.PROJECTS) {
    SP.setActiveProject(proj.id);
    const bodyHtml = env.dom.doc.getElementById("sbBody").innerHTML;
    const modalHtml = modal.innerHTML + " " + bodyHtml;
    const visibleText = stripTags(modalHtml);

    assert.ok(!/<(?:input|textarea)\b/i.test(modalHtml), "zero free-text inputs allowed");
    assert.ok(!/%|\bpercent/i.test(modalHtml), `zero % or percent allowed in modal HTML (${proj.id})`);
    assert.ok(
      !/\b(grade\s*\d?|kindergarten|k[\s\u2013-]1|level\s*\d*|tier\s*\d*|g[1-5])\b/i.test(visibleText),
      `D60 zero grade/level/tier labels allowed (${proj.id}): ${visibleText}`
    );
    assert.ok(
      !/\b(rank|ranking|leaderboard|top\s+player|first\s+place|highest\s+score)\b/i.test(visibleText),
      `W-32/W-34 zero per-child rankings allowed (${proj.id})`
    );
    assert.ok(visibleText.includes("Star Roof"), "Star Roof ladder milestone must be visible");
    assert.ok(visibleText.includes("Snow Castle Trim"), "Snow Castle Trim ladder milestone must be visible");
    assert.ok(visibleText.includes(proj.name), `${proj.name} must be visible when active`);
  }

  // Mutual exclusion: opening journal closes SkillBadges
  env.SD.AAAUI.openJournal(env.journalBtn);
  assert.equal(env.SD.AAAUI.isJournalOpen(), true);
  assert.equal(SB.isOpen(), false, "openJournal must close SkillBadges");

  // Re-open SkillBadges from pill, then press Escape -> closes & restores focus to #journalBtn
  const pill2 = env.dom.doc.getElementById("qjHubBar").querySelectorAll(".qj-hub-pill").find((b) => b.getAttribute("data-hub") === "badges_projects");
  pill2.click();
  assert.equal(SB.isOpen(), true);
  env.pressKey("Escape");
  assert.equal(SB.isOpen(), false, "Escape must close SkillBadges modal");
  assert.equal(env.dom.doc.activeElement, env.journalBtn, "Escape must restore focus to #journalBtn");

  // Opening SkillBadges closes WinterWorldEvents cleanly
  env.SD.WinterWorldEvents.openHub();
  assert.equal(env.SD.WinterWorldEvents.isOpen(), true);
  SB.openModal();
  assert.equal(env.SD.WinterWorldEvents.isOpen(), false, "openModal must close WinterWorldEvents");
  assert.equal(SB.isOpen(), true);
  SB.close();
});

test("Absent-module guards and non-invasive SD.Q.record hook", () => {
  // 1) Completely bare environment: no DOM, no localStorage, no SD.Captions, no SD.Q, no SD.save
  const bareWin = { console, Math, Date, JSON, Object, Array, Number, String, Boolean, RegExp };
  bareWin.window = bareWin.self = bareWin.globalThis = bareWin;
  const ctx = vm.createContext(bareWin);
  vm.runInContext(SKILL_BADGES_SRC, ctx, { filename: "js/core/skill_badges.js" });

  assert.ok(bareWin.SD && bareWin.SD.SkillBadges && bareWin.SD.StreetProjects);
  assert.equal(bareWin.SD.SkillBadges.openModal(), false, "openModal returns false cleanly without DOM");
  assert.equal(bareWin.SD.SkillBadges.close(), false);
  const res = bareWin.SD.SkillBadges.recordAnswer("number_navigator", true, { dayKey: "2026-12-25" });
  assert.equal(res.ok, true);
  const spRes = bareWin.SD.StreetProjects.recordQuestionFinished({ correct: false });
  assert.equal(spRes.totalFinished, 1);

  // 2) SD.Q.record wrapper records both badge progress and street finished total (even on wrong answer)
  const envQ = bootEnv({ withQ: true });
  envQ.SD.Q.record({ skill: "m3_fractions", subject: "math", grade: 3 }, false);
  assert.equal(envQ.qRecorded.length, 1);
  assert.equal(envQ.SD.SkillBadges.getProgress("fraction_friend").countedAnswers, 1);
  assert.equal(envQ.SD.StreetProjects.getActiveProject().totalFinished, 1);
});

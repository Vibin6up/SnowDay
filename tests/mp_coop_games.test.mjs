/* M8 Track 3 unit & integration tests: Live Co-Op Shared Moments (M-36, M-37, M-38).
   Covers:
     - Strict offline & pilot / inertness (zero DOM, zero styles, zero timers, zero wire calls)
     - All 3 activities: Skate Together (skating), Co-op Cocoa (cocoa), Jam Session (studio)
     - Shared-only invariants (D60 / D73): zero rankings, zero free text, zero grade labels, ghost exclusion
     - Calm / reduceMotion safety (zero sparkle bursts / motion when calm or reduceMotion active)
     - Clean mount / re-mount / unmount / disconnect teardown & Neighborhood Tree light tick */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

function makeFakeDoc() {
  function mkEl(tag) {
    const styleProps = {};
    const style = new Proxy(styleProps, {
      get(target, prop) {
        if (prop === "setProperty") return (k, v) => { target[k] = String(v); };
        return target[prop];
      },
      set(target, prop, val) {
        target[prop] = val;
        return true;
      }
    });
    const el = {
      tagName: String(tag || "DIV").toUpperCase(),
      id: "",
      className: "",
      textContent: "",
      _innerHTML: "",
      style,
      attrs: {},
      children: [],
      parentNode: null,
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
      appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
      removeChild(c) {
        const idx = this.children.indexOf(c);
        if (idx >= 0) this.children.splice(idx, 1);
        c.parentNode = null;
        return c;
      },
      allText() {
        let out = this.textContent || "";
        for (const ch of this.children) out += " " + ch.allText();
        return out.replace(/\s+/g, " ").trim();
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
    }
  };
}

function makeFakeLive(opts = {}) {
  let state = opts.state !== undefined ? opts.state : "live";
  let liveFlag = opts.isLive !== undefined ? opts.isLive : null;
  const remotes = opts.remotes ? opts.remotes.slice() : [
    { slot: 1, uid: "kid1", name: "Maple", grade: 3, vis: 0 },
    { slot: 2, uid: "kid2", name: "Pine", grade: 5, vis: 0 },
    { slot: 3, uid: "kid3", name: "Birch", grade: 2, vis: 0 },
    { slot: 4, uid: "staff1", name: "MsGhost", role: 1, vis: 1, invisible: true }
  ];
  const listeners = {};
  const statesSent = [];
  const actsSent = [];
  const changedSent = [];

  const live = {
    remotes,
    statesSent,
    actsSent,
    changedSent,
    listeners,
    getState: () => state,
    setState(next) {
      const prev = state;
      state = next;
      if (liveFlag !== null) liveFlag = next === "live";
      live.emit("state", next, prev);
    },
    getRemotes: () => remotes,
    sendState(st, detail) { statesSent.push({ st, detail }); return true; },
    sendAct(action, target, arg) { actsSent.push({ action, target, arg }); return true; },
    sendChanged(what, rev) { changedSent.push({ what, rev }); return true; },
    on(k, fn) { (listeners[k] = listeners[k] || []).push(fn); return live; },
    off(k, fn) {
      const list = listeners[k];
      if (!list) return live;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
      return live;
    },
    emit(k, a, b) { (listeners[k] || []).slice().forEach((fn) => fn(a, b)); },
    listenerCount() {
      return Object.values(listeners).reduce((sum, list) => sum + list.length, 0);
    }
  };
  if (liveFlag !== null) {
    live.isLive = () => !!liveFlag;
  }
  return live;
}

function loadCoopEnv(extra = {}) {
  const doc = extra.document || makeFakeDoc();
  let timerId = 0;
  const timers = new Map();
  const ctx = Object.assign({
    window: { SD: {} },
    document: doc,
    console,
    Date,
    Math,
    Number,
    Object,
    Array,
    String,
    Boolean,
    setTimeout(fn, ms) {
      const id = ++timerId;
      timers.set(id, { fn, ms });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    }
  }, extra);
  ctx.globalThis = ctx;
  ctx.SD = ctx.window.SD;
  vm.createContext(ctx);
  vm.runInContext(read("js/net/proto.js"), ctx, { filename: "js/net/proto.js" });
  vm.runInContext(read("js/net/coop_games.js"), ctx, { filename: "js/net/coop_games.js" });
  return {
    ctx,
    SD: ctx.window.SD,
    doc,
    timers,
    flushTimers() {
      const list = Array.from(timers.entries());
      timers.clear();
      for (const [, t] of list) t.fn();
    }
  };
}

test("strictly inert offline, on pilot /, and when SD.Live is not live (zero DOM, zero styles, zero wire calls)", () => {
  const { SD, doc } = loadCoopEnv();

  // Case 1: SD.Live absent (pilot / offline)
  assert.equal(SD.CoopGames.isLive(), false);
  assert.equal(SD.CoopGames.mount("skating"), null);
  assert.equal(SD.CoopGames.tick(1), null);
  assert.equal(doc.head.children.length, 0, "no style injected offline");
  assert.equal(doc.body.children.length, 0, "no pill injected offline");
  assert.equal(SD.CoopGames.getState().inert, true);
  assert.equal(SD.CoopGames.getState().sharedOnly, true);

  // Case 2: SD.Live with isLive() === false
  const liveFalse = makeFakeLive({ isLive: false, state: "live" });
  SD.Live = liveFalse;
  assert.equal(SD.CoopGames.isLive(), false);
  assert.equal(SD.CoopGames.mount("cocoa"), null);
  assert.equal(doc.head.children.length, 0);
  assert.equal(doc.body.children.length, 0);
  assert.equal(liveFalse.statesSent.length, 0);
  assert.equal(liveFalse.listenerCount(), 0);

  // Case 3: Real SD.Live state machine in off / saved / connecting
  for (const st of ["off", "saved", "ticket", "connecting", "waiting"]) {
    const notLive = makeFakeLive({ state: st });
    SD.Live = notLive;
    assert.equal(SD.CoopGames.mount("studio"), null, `must stay inert in state ${st}`);
    assert.equal(doc.body.children.length, 0);
    assert.equal(notLive.statesSent.length, 0);
  }
});

test("supports all 3 shared class moments (M-36 skating, M-37 cocoa, M-38 studio) with presence, meter, and tree tick", () => {
  const { SD, doc, flushTimers } = loadCoopEnv();
  const live = makeFakeLive({ isLive: true, state: "live" });
  SD.Live = live;

  const treeTicks = [];
  let nowMs = 10000;
  const cases = [
    { id: "skating", code: "M-36", title: "Skate Together", detail: 1, placement: "bottom-left", goal: 3 },
    { id: "cocoa", code: "M-37", title: "Co-op Cocoa", detail: 2, placement: "bottom-left", goal: 3 },
    { id: "studio", code: "M-38", title: "Jam Session", detail: 3, placement: "top-right", goal: 3 }
  ];

  for (const c of cases) {
    live.statesSent.length = 0;
    live.actsSent.length = 0;
    live.changedSent.length = 0;

    const st0 = SD.CoopGames.mount(c.id, {
      goal: c.goal,
      now: () => nowMs,
      onTreeTick: (ev) => treeTicks.push(ev)
    });
    assert.ok(st0 && st0.mounted, `${c.id} mounts when live`);
    assert.equal(st0.code, c.code);
    assert.equal(st0.title, c.title);
    assert.equal(st0.placement, c.placement);
    assert.equal(st0.sharedOnly, true);
    assert.equal(st0.classmates, 3, "counts 3 visible classmates, excludes invisible ghost staff");

    // Presence emitted as STATE.GAME with safe numeric detail (never paused/question)
    assert.deepEqual(live.statesSent[0], { st: SD.NetProto.STATE.GAME, detail: c.detail });

    const pill = doc.getElementById(SD.CoopGames.PILL_ID);
    assert.ok(pill, `${c.id} renders pill`);
    assert.equal(pill.getAttribute("data-coop-game"), c.id);
    assert.equal(pill.getAttribute("data-placement"), c.placement);
    assert.equal(pill.getAttribute("data-shared-only"), "1");
    assert.ok(pill.allText().includes(c.title));
    assert.ok(pill.allText().includes("Class 0/3"));

    // Tick 1 locally
    nowMs += 2000;
    const s1 = SD.CoopGames.tick(1);
    assert.equal(s1.progress, 1);
    assert.equal(live.actsSent.length, 1);
    assert.deepEqual(live.actsSent[0], { action: SD.NetProto.ACT.JOIN_EVENT, target: 0, arg: c.detail });

    // Tick 2 via remote classmate shared act for matching activity
    live.emit("act", { slot: 1, action: SD.NetProto.ACT.JOIN_EVENT, target: 0, arg: c.detail });
    assert.equal(SD.CoopGames.getState().progress, 2);
    // Unrelated act detail must be ignored
    live.emit("act", { slot: 2, action: SD.NetProto.ACT.JOIN_EVENT, target: 0, arg: 99 });
    assert.equal(SD.CoopGames.getState().progress, 2);

    // Tick 3 hits goal -> celebrates + sparkles + tree light tick
    nowMs += 2000;
    const s3 = SD.CoopGames.tick(1);
    assert.equal(s3.progress, 3);
    assert.equal(s3.celebrating, true);
    assert.equal(s3.sparkleActive, true);
    assert.equal(s3.treeTicked, true);
    assert.equal(s3.milestones, 1);
    assert.deepEqual(live.changedSent[0], { what: SD.NetProto.CHANGED.TREE, rev: 1 });
    assert.ok(pill.allText().includes("Class Goal!"));

    // Extra ticks after goal do not double-tick the Neighborhood Tree in the same game
    SD.CoopGames.tick(1);
    assert.equal(live.changedSent.length, 1);

    flushTimers();
    assert.equal(SD.CoopGames.getState().sparkleActive, false);

    // Clean unmount restores STATE.TOWN and removes pill + listeners
    assert.equal(SD.CoopGames.unmount(c.id), true);
    assert.equal(doc.getElementById(SD.CoopGames.PILL_ID), null);
    assert.equal(live.listenerCount(), 0);
    assert.deepEqual(live.statesSent[live.statesSent.length - 1], { st: SD.NetProto.STATE.TOWN, detail: 0 });
  }

  assert.equal(treeTicks.length, 3);
  assert.equal(SD.CoopGames.getPendingTreeTicks(), 3);
  assert.equal(SD.CoopGames.consumePendingTreeTicks(), 3);
  assert.equal(SD.CoopGames.getPendingTreeTicks(), 0);
});

test("D60 / D73 privacy & shared-only invariants: zero chat, zero inputs, zero rankings, zero names, zero grades", () => {
  const { SD, doc } = loadCoopEnv();
  const live = makeFakeLive({
    isLive: true,
    state: "live",
    remotes: [
      { slot: 1, uid: "a1", name: "AlexScore99", grade: 4, vis: 0 },
      { slot: 2, uid: "b2", name: "BellaTop1", grade: 1, vis: 0 },
      { slot: 3, uid: "t1", name: "GhostTeacher", grade: 5, vis: 1, invisible: true }
    ]
  });
  SD.Live = live;

  for (const id of ["skating", "cocoa", "studio"]) {
    SD.CoopGames.mount(id, { goal: 2 });
    const pill = doc.getElementById(SD.CoopGames.PILL_ID);
    const badTags = pill.queryAll((el) => ["INPUT", "TEXTAREA", "SELECT", "FORM"].includes(el.tagName));
    assert.equal(badTags.length, 0, `${id} has zero free-text inputs`);

    // Check text before and after hitting goal
    for (const step of [0, 1, 2]) {
      if (step > 0) SD.CoopGames.tick(1);
      const txt = pill.allText();
      assert.doesNotMatch(txt, /AlexScore99|BellaTop1|GhostTeacher/i, "no child/staff names rendered");
      assert.doesNotMatch(txt, /\b(grade|G[1-5]|1st|2nd|3rd|rank|leaderboard|winner|#1)\b/i, "no grades or rankings");
    }
    SD.CoopGames.unmount(id);
  }
});

test("calm & reduceMotion safety: zero sparkle particles or motion animations when calm/reduceMotion active", () => {
  const { SD, doc } = loadCoopEnv();
  const live = makeFakeLive({ isLive: true, state: "live" });
  SD.Live = live;
  SD.save = { settings: { calmMode: true } };

  let celebrated = null;
  SD.CoopGames.mount("skating", {
    goal: 1,
    onCelebrate: (ev) => { celebrated = ev; }
  });
  const pill = doc.getElementById(SD.CoopGames.PILL_ID);
  assert.equal(pill.getAttribute("data-calm"), "1");
  assert.equal(pill.getAttribute("data-reduce-motion"), "1");

  const st = SD.CoopGames.tick(1);
  assert.equal(st.celebrating, true);
  assert.equal(st.sparkleActive, false, "calmMode suppresses sparkle particle burst");
  assert.equal(celebrated.sparkleActive, false);
  const sparks = pill.queryAll((el) => el.className === "sd-coop-spark");
  assert.equal(sparks.length, 0, "zero sparkle DOM nodes created in calm mode");
  SD.CoopGames.unmount();

  // Also test E.reduceMotion independently of calmMode
  SD.save.settings.calmMode = false;
  SD.E = { reduceMotion: true };
  SD.CoopGames.mount("cocoa", { goal: 1 });
  const pill2 = doc.getElementById(SD.CoopGames.PILL_ID);
  assert.equal(pill2.getAttribute("data-reduce-motion"), "1");
  const st2 = SD.CoopGames.tick(1);
  assert.equal(st2.sparkleActive, false, "E.reduceMotion suppresses sparkle burst");
  SD.CoopGames.unmount();
});

test("clean re-mount, mismatched unmount guard, NeighborhoodUI live tree tick, and disconnect teardown", () => {
  const { SD, doc, timers } = loadCoopEnv();
  const live = makeFakeLive({ isLive: true, state: "live" });
  SD.Live = live;

  let nbhdTreeDelta = 0;
  SD.NeighborhoodUI = {
    getState: () => ({ mounted: true }),
    advanceTreeProgress: (d) => { nbhdTreeDelta += d; }
  };

  SD.CoopGames.mount("skating", { goal: 2 });
  // Mismatched unmount must not tear down active skating pill
  assert.equal(SD.CoopGames.unmount("cocoa"), false);
  assert.equal(SD.CoopGames.getState().mounted, true);

  // Re-mounting directly to studio replaces pill cleanly without leaking listeners
  SD.CoopGames.mount("studio", { goal: 1 });
  const pills = doc.body.queryAll((el) => el.id === SD.CoopGames.PILL_ID);
  assert.equal(pills.length, 1);
  assert.equal(SD.CoopGames.getState().gameId, "studio");
  assert.equal(live.listenerCount(), 4, "exactly 1 set of listeners (join, leave, act, state)");

  // Hitting goal while NeighborhoodUI is mounted ticks tree directly without queueing duplicate pending tick
  SD.CoopGames.tick(1);
  assert.equal(nbhdTreeDelta, 1);
  assert.equal(SD.CoopGames.getPendingTreeTicks(), 0);
  assert.equal(timers.size, 1, "sparkle cleanup timer active");

  // Live disconnect tears down cleanly and clears timers & listeners
  live.setState("off");
  assert.equal(SD.CoopGames.getState().mounted, false);
  assert.equal(doc.getElementById(SD.CoopGames.PILL_ID), null);
  assert.equal(timers.size, 0, "sparkle timer cleared on disconnect");
  assert.equal(live.listenerCount(), 0, "all live listeners removed on disconnect");
});

test("integration seams: lazy-loaded ONLY via NET_SCRIPTS, index.html clean, light guarded hooks in skating/cocoa/studio", () => {
  const html = read("index.html");
  const main = read("js/main.js");
  assert.doesNotMatch(html, /coop_games\.js/, "index.html must NEVER load coop_games.js (zero pilot payload)");
  assert.match(main, /"js\/net\/coop_games\.js"/, "js/main.js lazy-loads coop_games.js via NET_SCRIPTS");

  for (const [file, id] of [
    ["js/games/skating.js", "skating"],
    ["js/games/cocoa.js", "cocoa"],
    ["js/games/studio.js", "studio"]
  ]) {
    const src = read(file);
    assert.ok(src.includes(`SD.CoopGames.mount("${id}"`), `${file} mounts SD.CoopGames for ${id}`);
    assert.ok(src.includes("SD.CoopGames.tick("), `${file} ticks SD.CoopGames on progress`);
    assert.ok(src.includes(`SD.CoopGames.unmount("${id}")`), `${file} unmounts SD.CoopGames on exit`);
  }
});

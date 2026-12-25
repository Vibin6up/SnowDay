/* Comprehensive Accessibility Matrix tests for SD.A11yDirector (M-15, Q-25, Q-26).
 * Covers reduceMotion, sensoryCalm, highContrast, dyslexia, colorBlind,
 * switch-scan occlusion across full modal hierarchy, and SR coalescing/emoji stripping.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const SRC = fs.readFileSync(new URL("../js/core/a11y_director.js", import.meta.url), "utf8");

function makeClassList() {
  const set = new Set();
  return {
    add: (...cls) => cls.forEach((c) => set.add(c)),
    remove: (...cls) => cls.forEach((c) => set.delete(c)),
    contains: (c) => set.has(c)
  };
}

function makeItem(name, extra = {}) {
  let clicks = 0;
  return Object.assign({
    name,
    disabled: false,
    hidden: false,
    isConnected: true,
    nodeType: 1,
    classList: makeClassList(),
    click() { clicks += 1; },
    clicks: () => clicks
  }, extra);
}

function loadDirector({ withDom = false, startTime = 1000, matchMedia, accessFlags = null, engine = null, computedStyle = null } = {}) {
  let now = startTime;
  const FakeDate = class extends Date {
    static now() { return now; }
  };
  const timers = [];
  let timerId = 1;

  const liveEls = new Map();
  if (withDom) {
    for (const id of ["srLive", "srLiveAssertive"]) {
      const attrs = new Map();
      liveEls.set(id, {
        id,
        textContent: "",
        setAttribute: (k, v) => attrs.set(k, v),
        getAttribute: (k) => attrs.get(k)
      });
    }
  }

  const SD = {};
  if (accessFlags) {
    SD.Access = {
      is: (flag) => !!accessFlags[flag],
      current: () => Object.assign({}, accessFlags)
    };
  }
  if (engine) {
    SD.E = engine;
  }

  const window = { SD };
  if (matchMedia) window.matchMedia = matchMedia;

  const ctx = {
    window,
    globalThis: window,
    Date: FakeDate,
    setTimeout: (fn, ms) => {
      const id = timerId++;
      timers.push({ id, fn, ms, cleared: false });
      return id;
    },
    clearTimeout: (id) => {
      const t = timers.find((x) => x.id === id);
      if (t) t.cleared = true;
    }
  };
  if (withDom) {
    ctx.document = {
      getElementById: (id) => liveEls.get(id) || null
    };
  }
  if (computedStyle) {
    ctx.getComputedStyle = computedStyle;
  }

  vm.runInNewContext(SRC, ctx);
  return {
    D: window.SD.A11yDirector,
    SD: window.SD,
    liveEls,
    timers,
    advance: (ms) => { now += ms; }
  };
}

test("reduceMotion and sensoryCalm matrix honors precedence and both spellings", () => {
  const { D } = loadDirector({
    matchMedia: (q) => ({ matches: q.includes("prefers-reduced-motion: reduce") })
  });
  // matchMedia fallback
  assert.equal(D.reducedMotion(), true);
  // Explicit false overrides matchMedia for both reducedMotion and reduceMotion
  assert.equal(D.reducedMotion({ reducedMotion: false }), false);
  assert.equal(D.reducedMotion({ reduceMotion: false }), false);
  // Explicit true enables for both spellings and sensoryCalm
  assert.equal(D.reducedMotion({ reducedMotion: true }), true);
  assert.equal(D.reducedMotion({ reduceMotion: true }), true);
  assert.equal(D.reducedMotion({ sensoryCalm: true }), true);

  // SD.Access.is("sensoryCalm") enables reducedMotion
  const withCalm = loadDirector({ accessFlags: { sensoryCalm: true } });
  assert.equal(withCalm.D.reducedMotion(), true);
  assert.equal(withCalm.D.reducedMotion({ reducedMotion: false }), false);

  // SD.E.reduceMotion enables reducedMotion
  const withEngine = loadDirector({ engine: { reduceMotion: true } });
  assert.equal(withEngine.D.reducedMotion(), true);

  // Default headless with no flags
  const plain = loadDirector();
  assert.equal(plain.D.reducedMotion(), false);
});

test("highContrast focus ring switches via explicit opts and SD.Access profile", () => {
  const stdCtx = loadDirector({ accessFlags: { highContrast: false } });
  const std = stdCtx.D.focusRing();
  assert.equal(std.highContrast, false);
  assert.equal(std.doubleRing, false);
  assert.match(std.color, /^#[0-9A-F]{6}$/i);

  const hcOpt = stdCtx.D.focusRing({ highContrast: true });
  assert.equal(hcOpt.highContrast, true);
  assert.equal(hcOpt.doubleRing, true);
  assert.ok(hcOpt.widthPx >= std.widthPx);
  assert.ok(hcOpt.offsetPx >= std.offsetPx);
  assert.match(hcOpt.color, /^#[0-9A-F]{6}$/i);
  assert.match(hcOpt.outlineColor, /^#[0-9A-F]{6}$/i);
  assert.equal(Object.isFrozen(hcOpt), true);
  assert.equal(Object.isFrozen(std), true);

  const hcAccess = loadDirector({ accessFlags: { highContrast: true } });
  assert.equal(hcAccess.D.focusRing().highContrast, true);
  assert.equal(hcAccess.D.focusRing({ highContrast: false }).highContrast, false);
});

test("dyslexia and largePrint scale matrix clamps strictly to [1, 1.5] and reads SD.Access", () => {
  const { D } = loadDirector({ accessFlags: { largePrint: "large", dyslexia: true } });
  // Pulls from SD.Access.current() when prefs omitted
  const fromAccess = D.textScale();
  assert.equal(fromAccess.largePrint, "large");
  assert.equal(fromAccess.dyslexia, true);
  assert.equal(fromAccess.scale, 1.25);
  assert.equal(fromAccess.lineHeight, 1.65);
  assert.equal(fromAccess.letterSpacingEm, 0.06);
  assert.equal(fromAccess.wordSpacingEm, 0.12);
  assert.equal(Object.isFrozen(fromAccess), true);

  // Explicit prefs matrix
  assert.equal(D.textScale({ largePrint: true, dyslexia: false }).largePrint, "large");
  assert.equal(D.textScale({ largePrint: true, dyslexia: false }).scale, 1.2);
  assert.equal(D.textScale({ largePrint: "unknown", dyslexia: false }).largePrint, "normal");
  assert.equal(D.textScale({ largePrint: "unknown", dyslexia: false }).lineHeight, 1.4);
  assert.equal(D.textScale({ largePrint: "xlarge", dyslexia: false }).lineHeight, 1.5);
  assert.equal(D.textScale({ largePrint: "xlarge", dyslexia: true }).scale, 1.45);

  // Invalid / out-of-range numeric scale clamps cleanly
  assert.equal(D.textScale({ scale: 0.2 }).scale, 1);
  assert.equal(D.textScale({ scale: 5.0 }).scale, 1.5);
  assert.equal(D.textScale({ scale: NaN }).scale, 1);
  assert.equal(D.textScale({ scale: Infinity }).scale, 1);
  assert.equal(D.textScale({ scale: -2 }).scale, 1);
  assert.equal(D.textScale({ scale: 1.337 }).scale, 1.34);
});

test("colorBlind token matrix exposes 8 distinct shape+pattern+label entries and rejects invalid names", () => {
  const { D } = loadDirector();
  const names = ["red", "green", "blue", "yellow", "purple", "orange", "pink", "teal"];
  const seen = { hex: new Set(), shape: new Set(), pattern: new Set(), label: new Set() };
  for (const name of names) {
    const tok = D.colorToken("  " + name.toUpperCase() + "  ");
    assert.ok(tok, "missing token for " + name);
    assert.match(tok.hex, /^#[0-9A-F]{6}$/i);
    assert.ok(tok.shape && tok.pattern && tok.label);
    seen.hex.add(tok.hex.toLowerCase());
    seen.shape.add(tok.shape);
    seen.pattern.add(tok.pattern);
    seen.label.add(tok.label);
  }
  assert.equal(seen.hex.size, 8);
  assert.equal(seen.shape.size, 8);
  assert.equal(seen.pattern.size, 8);
  assert.equal(seen.label.size, 8);

  for (const bad of [null, undefined, "", "black", "constructor", "__proto__", "toString"]) {
    assert.equal(D.colorToken(bad), null, String(bad));
  }
});

test("switch-scan occlusion honors full DEFAULT_PRIORITIES ordering and live DOM visibility", () => {
  const { D } = loadDirector({
    computedStyle: (el) => el._style || { display: "block", visibility: "visible" }
  });
  const P = D.DEFAULT_PRIORITIES;
  assert.ok(P.hud < P.townCard);
  assert.ok(P.townCard < P.qCard);
  assert.ok(P.qCard < P.mathBoard);
  assert.ok(P.mathBoard < P.settings);
  assert.ok(P.settings < P.accessModal);
  assert.ok(P.accessModal < P.petNames);
  assert.ok(P.petNames < P.acctScreen);
  assert.ok(P.acctScreen < P.pinPad);
  assert.ok(P.pinPad < P.confirm);
  assert.ok(P.confirm < P.eyesUp);

  // Register every default layer and open from lowest to highest
  const ids = Object.keys(P).sort((a, b) => P[a] - P[b]);
  const itemsById = {};
  for (const id of ids) {
    itemsById[id] = [makeItem(id + "_0")];
    D.registerLayer(id, P[id], () => itemsById[id]);
    D.setLayerOpen(id, true);
    assert.equal(D.topLayer().id, id);
  }

  // Closing from top down reveals exact next-highest open layer
  for (let i = ids.length - 1; i >= 0; i--) {
    const id = ids[i];
    assert.equal(D.topLayer().id, id);
    assert.equal(D.closeTop(), id);
  }
  assert.equal(D.topLayer(), null);

  // Filter out disconnected, ancestor-[hidden], display:none, visibility:hidden
  const live = makeItem("live");
  const disc = makeItem("disc", { isConnected: false });
  const ancHidden = makeItem("ancHidden", { closest: (sel) => (sel === "[hidden]" ? {} : null) });
  const dispNone = makeItem("dispNone", { _style: { display: "none", visibility: "visible" } });
  const visHidden = makeItem("visHidden", { _style: { display: "block", visibility: "hidden" } });
  D.registerLayer("qCard", P.qCard, () => [disc, ancHidden, dispNone, visHidden, live]);
  D.setLayerOpen("qCard", true);
  const step = D.stepScan();
  assert.equal(step.total, 1);
  assert.equal(step.item.name, "live");

  // Re-registering an open layer keeps it open and resets scan index safely
  D.registerLayer("qCard", P.qCard, () => [makeItem("fresh")]);
  assert.equal(D.topLayer().id, "qCard");
  assert.equal(D.stepScan().item.name, "fresh");
});

test("screen-reader coalescing boundary (400ms), live re-trigger timer, and emoji stripping", () => {
  const { D, liveEls, timers, advance } = loadDirector({ withDom: true, startTime: 5000 });

  // First announcement goes to srLive
  const a1 = D.announce("🎉 Level complete! 3*4 = 12 #2", "polite");
  assert.equal(a1.sent, true);
  assert.equal(a1.text, "Level complete! 3*4 = 12 #2");
  assert.equal(liveEls.get("srLive").textContent, "Level complete! 3*4 = 12 #2");

  // Exact boundary: 399ms still deduped, 400ms allowed
  advance(399);
  assert.equal(D.announce("level   complete! 3*4 = 12 #2", "polite").sent, false);
  advance(1);
  const a2 = D.announce("Level complete! 3*4 = 12 #2", "polite");
  assert.equal(a2.sent, true);
  // Same text triggers clear-and-reapply timer (25ms)
  assert.equal(timers.length, 1);
  assert.equal(liveEls.get("srLive").textContent, "");
  timers[0].fn();
  assert.equal(liveEls.get("srLive").textContent, "Level complete! 3*4 = 12 #2");

  // Assertive suppresses polite within 400ms, then polite resumes after 400ms
  advance(50);
  const a3 = D.announce("Eyes up please", "assertive");
  assert.equal(a3.sent, true);
  assert.equal(liveEls.get("srLiveAssertive").textContent, "Eyes up please");
  advance(200);
  assert.equal(D.announce("Wind picked up", "polite").reason, "suppressed_by_assertive");
  advance(200);
  assert.equal(D.announce("Wind picked up", "polite").sent, true);

  // Complex emoji sequences: ZWJ family, skin tones, flags, variation selectors, keycaps
  assert.equal(D.stripEmoji("👨‍👩‍👧‍👦 Family 🇨🇦 👋🏿 1️⃣ done!"), "Family 1 done!");
  assert.equal(D.stripEmoji("❄️⛄✨"), "");
  assert.equal(D.stripEmoji(null), "");
  assert.equal(D.stripEmoji(undefined), "");
  assert.equal(D.announce("   ❄️☃️   ", "assertive").reason, "empty");
});

test("combined full-accessibility profile activates all modes harmoniously", () => {
  const { D } = loadDirector({
    withDom: true,
    accessFlags: {
      sensoryCalm: true,
      highContrast: true,
      dyslexia: true,
      largePrint: "xlarge",
      colorblind: true,
      switchScan: 2500
    }
  });
  assert.equal(D.reducedMotion(), true);
  assert.equal(D.focusRing().highContrast, true);
  assert.equal(D.focusRing().doubleRing, true);
  const scale = D.textScale();
  assert.equal(scale.scale, 1.45);
  assert.equal(scale.lineHeight, 1.65);
  assert.equal(D.colorToken("blue").shape, "square");
  assert.equal(D.colorToken("red").shape, "triangle");
  assert.equal(D.announce("Ready to play ⭐", "polite").text, "Ready to play");
});

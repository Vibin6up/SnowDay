/* Tests for js/core/a11y_director.js: modal/overlay switch-scan occlusion,
 * scan cycling & activation, SR coalescing/dedup/priority, emoji stripping,
 * colorblind token uniqueness, focus ring/scale helpers, and reset().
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
    contains: (c) => set.has(c),
    toArray: () => Array.from(set)
  };
}

function makeItem(name, extra = {}) {
  let clicks = 0;
  return Object.assign({
    name,
    disabled: false,
    hidden: false,
    classList: makeClassList(),
    click() { clicks += 1; },
    clicks: () => clicks
  }, extra);
}

function loadDirector({ withDom = false, startTime = 1000, matchMedia } = {}) {
  let now = startTime;
  const FakeDate = class extends Date {
    static now() { return now; }
  };
  const timers = [];
  const nextTimerId = (() => { let n = 1; return () => n++; })();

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

  const window = { SD: {} };
  if (matchMedia) window.matchMedia = matchMedia;

  const ctx = {
    window,
    globalThis: window,
    Date: FakeDate,
    setTimeout: (fn, ms) => {
      const id = nextTimerId();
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

  vm.runInNewContext(SRC, ctx);
  return {
    D: window.SD.A11yDirector,
    SD: window.SD,
    liveEls,
    timers,
    advance: (ms) => { now += ms; },
    setTime: (ms) => { now = ms; }
  };
}

test("loads cleanly headless with zero DOM globals", () => {
  const { D } = loadDirector({ withDom: false });
  assert.ok(D);
  assert.equal(D.topLayer(), null);
  assert.equal(D.stepScan(), null);
  assert.equal(D.activateScan(), null);
  const res = D.announce("Ready!", "polite");
  assert.equal(res.sent, true);
  assert.equal(res.text, "Ready!");
  assert.equal(D.reducedMotion(), false);
  assert.equal(D.focusRing().highContrast, false);
  assert.equal(D.textScale().scale, 1);
});

test("layer priority occlusion keeps scan strictly on topmost open layer", () => {
  const { D } = loadDirector();
  const qItems = [makeItem("q1"), makeItem("q2")];
  const mathItems = [makeItem("m1"), makeItem("m2")];
  const confirmItems = [makeItem("yes"), makeItem("no")];
  const eyesItems = [makeItem("ack")];

  D.registerLayer("#qCard", 60, () => qItems);
  D.registerLayer("mathBoard", 70, () => mathItems);
  D.registerLayer("confirm", 95, () => confirmItems);
  D.registerLayer("eyesUp", 100, () => eyesItems);

  D.setLayerOpen("qCard", true);
  assert.equal(D.topLayer().id, "qCard");
  assert.equal(D.stepScan().item.name, "q1");

  // Higher-priority modal opens: lower layer focus clears immediately and cannot be scanned
  D.setLayerOpen("mathBoard", true);
  assert.equal(D.topLayer().id, "mathBoard");
  assert.equal(qItems[0].classList.contains("scan-focus"), false);
  assert.equal(D.activateScan(), null);
  assert.equal(qItems[0].clicks(), 0);
  assert.equal(D.stepScan().item.name, "m1");

  // Confirm & eyesUp stack on top
  D.setLayerOpen("confirm", true);
  D.setLayerOpen("eyesUp", true);
  assert.equal(D.topLayer().id, "eyesUp");
  assert.equal(D.stepScan().item.name, "ack");
  assert.equal(mathItems[0].classList.contains("scan-focus"), false);

  // Closing eyesUp drops focus back down to confirm, not mathBoard or qCard
  D.setLayerOpen("eyesUp", false);
  assert.equal(D.topLayer().id, "confirm");
  assert.equal(D.stepScan().item.name, "yes");

  // Equal priority tie-breaker favors most-recently-opened layer
  D.registerLayer("petNames", 80, () => [makeItem("p1")]);
  D.registerLayer("acctScreen", 80, () => [makeItem("a1")]);
  D.setLayerOpen("confirm", false);
  D.setLayerOpen("petNames", true);
  D.setLayerOpen("acctScreen", true);
  assert.equal(D.topLayer().id, "acctScreen");
  D.setLayerOpen("petNames", true);
  assert.equal(D.topLayer().id, "petNames");
});

test("scan cycling skips disabled/hidden items, wraps cleanly, and activates current target", () => {
  const { D } = loadDirector();
  const a = makeItem("a");
  const b = makeItem("b", { disabled: true });
  const c = makeItem("c", { hidden: true });
  const d = makeItem("d", { getAttribute: (k) => (k === "aria-hidden" ? "true" : null) });
  const e = makeItem("e");
  let customFired = 0;
  const f = { name: "f", onActivate: () => { customFired += 1; } };

  D.registerLayer("qCard", 60, () => [a, b, c, d, e, f]);
  D.setLayerOpen("qCard", true);

  // Activating before first step does nothing
  assert.equal(D.activateScan(), null);

  const s1 = D.stepScan();
  assert.equal(s1.item.name, "a");
  assert.equal(s1.total, 3);
  assert.equal(a.classList.contains("scan-focus"), true);

  const s2 = D.stepScan();
  assert.equal(s2.item.name, "e");
  assert.equal(a.classList.contains("scan-focus"), false);
  assert.equal(e.classList.contains("scan-focus"), true);

  const act = D.activateScan();
  assert.equal(act.activated, true);
  assert.equal(e.clicks(), 1);

  const s3 = D.stepScan();
  assert.equal(s3.item.name, "f");
  const actF = D.activateScan();
  assert.equal(actF.activated, true);
  assert.equal(customFired, 1);

  // Wraps around to a
  assert.equal(D.stepScan().item.name, "a");
  // Backward step wraps to f
  assert.equal(D.stepScan(-1).item.name, "f");

  // If currently focused item becomes disabled before activateScan, refuse to activate
  a.disabled = false;
  D.stepScan(); // lands on a
  a.disabled = true;
  assert.equal(D.activateScan(), null);
  assert.equal(a.clicks(), 0);
});

test("closeTop invokes onClose and reveals underlying layer", () => {
  const { D } = loadDirector();
  const closed = [];
  D.registerLayer("qCard", 60, () => [makeItem("q")], (id) => closed.push(id));
  D.registerLayer("confirm", 95, () => [makeItem("ok")], (id) => closed.push(id));
  D.setLayerOpen("qCard", true);
  D.setLayerOpen("confirm", true);

  assert.equal(D.closeTop(), "confirm");
  assert.deepEqual(closed, ["confirm"]);
  assert.equal(D.topLayer().id, "qCard");

  assert.equal(D.closeTop(), "qCard");
  assert.deepEqual(closed, ["confirm", "qCard"]);
  assert.equal(D.topLayer(), null);
  assert.equal(D.closeTop(), null);
});

test("SR coalescer dedupes within 400ms and respects assertive over polite priority", () => {
  const { D, liveEls, advance } = loadDirector({ withDom: true, startTime: 1000 });

  const r1 = D.announce("Answer saved", "polite");
  assert.equal(r1.sent, true);
  assert.equal(r1.priority, "polite");
  assert.equal(liveEls.get("srLive").textContent, "Answer saved");

  // Duplicate polite message within 400ms is dropped
  advance(200);
  const r2 = D.announce("  answer   saved ", "polite");
  assert.equal(r2.sent, false);
  assert.equal(r2.reason, "duplicate");

  // Same text escalates from polite -> assertive within 400ms
  advance(50);
  const r3 = D.announce("Answer saved", "assertive");
  assert.equal(r3.sent, true);
  assert.equal(r3.priority, "assertive");
  assert.equal(liveEls.get("srLiveAssertive").textContent, "Answer saved");
  assert.equal(liveEls.get("srLiveAssertive").getAttribute("aria-live"), "assertive");

  // Different polite message does not clobber active assertive message within 400ms
  advance(100);
  const r4 = D.announce("Snow falling", "polite");
  assert.equal(r4.sent, false);
  assert.equal(r4.reason, "suppressed_by_assertive");

  // Different assertive message IS allowed within 400ms
  advance(50);
  const r5 = D.announce("Time is up", "assertive");
  assert.equal(r5.sent, true);
  assert.equal(liveEls.get("srLiveAssertive").textContent, "Time is up");

  // Once 400ms elapses, polite message is allowed again
  advance(400);
  const r6 = D.announce("Snow falling", "polite");
  assert.equal(r6.sent, true);
  assert.equal(liveEls.get("srLive").textContent, "Snow falling");
  assert.equal(liveEls.get("srLive").getAttribute("aria-live"), "polite");
});

test("emoji stripping cleans pictographs while preserving readable ASCII text and numbers", () => {
  const { D } = loadDirector();
  assert.equal(D.stripEmoji("🎉 Great job! ⭐ +10 coins #1 2*3"), "Great job! +10 coins #1 2*3");
  assert.equal(D.stripEmoji("👩‍🏫 Reading time ❄️☃️"), "Reading time");
  assert.equal(D.stripEmoji("🇺🇸 Flag test 👍🏽"), "Flag test");
  assert.equal(D.stripEmoji("🎉✨"), "");

  // Announcement containing only emoji is suppressed cleanly
  const onlyEmoji = D.announce("🎉🔥", "polite");
  assert.equal(onlyEmoji.sent, false);
  assert.equal(onlyEmoji.reason, "empty");
});

test("colorblind token map covers all 8 colors with unique hex, shape, pattern, and label", () => {
  const { D } = loadDirector();
  const required = ["red", "green", "blue", "yellow", "purple", "orange", "pink", "teal"];
  assert.deepEqual(Object.keys(D.COLORS).sort(), [...required].sort());

  const hexes = new Set();
  const shapes = new Set();
  const patterns = new Set();
  const labels = new Set();

  for (const name of required) {
    const tok = D.colorToken(name);
    assert.ok(tok, name);
    assert.match(tok.hex, /^#[0-9A-F]{6}$/i);
    assert.ok(tok.shape.length > 0);
    assert.ok(tok.pattern.length > 0);
    assert.ok(tok.label.length > 0);
    hexes.add(tok.hex.toLowerCase());
    shapes.add(tok.shape);
    patterns.add(tok.pattern);
    labels.add(tok.label);
  }

  assert.equal(hexes.size, 8);
  assert.equal(shapes.size, 8);
  assert.equal(patterns.size, 8);
  assert.equal(labels.size, 8);
  assert.equal(D.colorToken("TEAL").shape, D.COLORS.teal.shape);
  assert.equal(D.colorToken("unknown"), null);
  assert.equal(Object.isFrozen(D.COLORS), true);
  assert.equal(Object.isFrozen(D.COLORS.red), true);
});

test("focus ring, reducedMotion, and textScale clamp helpers work cleanly", () => {
  const { D } = loadDirector({
    matchMedia: (q) => ({ matches: q.includes("prefers-reduced-motion: reduce") })
  });

  const std = D.focusRing({ highContrast: false });
  const hc = D.focusRing({ highContrast: true });
  assert.equal(hc.highContrast, true);
  assert.ok(hc.widthPx >= std.widthPx);
  assert.equal(hc.doubleRing, true);

  assert.equal(D.reducedMotion(), true);
  assert.equal(D.reducedMotion({ reducedMotion: false }), false);
  assert.equal(D.reducedMotion({ sensoryCalm: true }), true);

  assert.equal(D.textScale({ largePrint: "normal", dyslexia: false }).scale, 1);
  assert.equal(D.textScale({ largePrint: "large", dyslexia: false }).scale, 1.2);
  assert.equal(D.textScale({ largePrint: "xlarge", dyslexia: true }).scale, 1.45);
  assert.equal(D.textScale({ scale: 0.4 }).scale, 1);
  assert.equal(D.textScale({ scale: 3.5 }).scale, 1.5);
  const dys = D.textScale({ largePrint: "normal", dyslexia: true });
  assert.ok(dys.lineHeight >= 1.6);
  assert.ok(dys.letterSpacingEm > 0);
  assert.ok(dys.wordSpacingEm > 0);
});

test("reset clears layers, scan focus, pending live-region timer, and dedup history", () => {
  const { D, timers, advance } = loadDirector({ withDom: true, startTime: 500 });
  const item = makeItem("btn");
  D.registerLayer("confirm", 95, () => [item]);
  D.setLayerOpen("confirm", true);
  D.stepScan();
  assert.equal(item.classList.contains("scan-focus"), true);

  // Trigger a duplicate text on srLive so announceTimer is scheduled
  D.announce("Ping", "polite");
  advance(500);
  D.announce("Ping", "polite");
  assert.equal(timers.length, 1);
  assert.equal(timers[0].cleared, false);

  D.reset();
  assert.equal(item.classList.contains("scan-focus"), false);
  assert.equal(D.topLayer(), null);
  assert.equal(D.stepScan(), null);
  assert.equal(D.activateScan(), null);
  assert.equal(timers[0].cleared, true);

  // Dedup history is cleared so identical message immediately re-sends
  const after = D.announce("Ping", "polite");
  assert.equal(after.sent, true);
});

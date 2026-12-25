/* Tests for js/core/emote_wheel.js: closed 13-emote list, anti-spam limits, zero free text, a11y/keyboard/switch/Escape, and reduceMotion. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const src = fs.readFileSync(new URL("../js/core/emote_wheel.js", import.meta.url), "utf8");
const kidSrc = fs.readFileSync(new URL("../js/core/kid.js", import.meta.url), "utf8");

function loadWheel(extras) {
  const window = Object.assign({ SD: {} }, extras || {});
  vm.runInNewContext(src, { window, Date, setTimeout, clearTimeout });
  return { window, EW: window.SD.EmoteWheel };
}

function makeFakeDOM() {
  const docListeners = new Set();
  const makeEl = (tag) => {
    const attrs = new Map();
    const styles = new Map();
    const listeners = new Map();
    const children = [];
    const el = {
      tagName: tag.toUpperCase(),
      className: "",
      id: "",
      type: "",
      textContent: "",
      hidden: false,
      children,
      parentNode: null,
      ownerDocument: null,
      isConnected: true,
      focused: false,
      style: {
        setProperty(k, v) { styles.set(k, v); },
        getPropertyValue(k) { return styles.get(k) || ""; }
      },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      appendChild(child) {
        child.parentNode = el;
        children.push(child);
        return child;
      },
      removeChild(child) {
        const idx = children.indexOf(child);
        if (idx >= 0) children.splice(idx, 1);
        child.parentNode = null;
      },
      remove() {
        if (el.parentNode) el.parentNode.removeChild(el);
        el.isConnected = false;
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      removeEventListener(type, fn) {
        const arr = listeners.get(type);
        if (!arr) return;
        const idx = arr.indexOf(fn);
        if (idx >= 0) arr.splice(idx, 1);
      },
      dispatch(type, ev) {
        const arr = listeners.get(type) || [];
        const e = Object.assign({
          type,
          target: el,
          preventDefault() { this.defaultPrevented = true; },
          stopPropagation() { this.propagationStopped = true; },
          defaultPrevented: false,
          propagationStopped: false
        }, ev || {});
        for (const fn of arr) fn(e);
        return e;
      },
      click() {
        return el.dispatch("click");
      },
      focus() {
        el.focused = true;
        doc.activeElement = el;
        el.dispatch("focus");
      },
      queryAll(pred, out = []) {
        if (pred(el)) out.push(el);
        for (const c of children) c.queryAll(pred, out);
        return out;
      },
      listenerCount(type) {
        return (listeners.get(type) || []).length;
      }
    };
    return el;
  };

  const head = makeEl("head");
  const body = makeEl("body");
  const doc = {
    head,
    body,
    activeElement: null,
    createElement(tag) {
      const el = makeEl(tag);
      el.ownerDocument = doc;
      return el;
    },
    getElementById(id) {
      return head.queryAll((x) => x.id === id)[0] || body.queryAll((x) => x.id === id)[0] || null;
    },
    listeners: docListeners
  };
  head.ownerDocument = doc;
  body.ownerDocument = doc;
  return { doc, head, body };
}

test("closed 13-emote list matches wire protocol 0..12 and SD.Kid.EMOTE_LIST order", () => {
  const { EW } = loadWheel();
  assert.equal(EW.EMOTES.length, 13);
  assert.equal(Object.isFrozen(EW), true);
  assert.equal(Object.isFrozen(EW.EMOTES), true);

  const expectedIds = [
    "wave", "cheer", "clap", "dance", "thumbsup", "hop", "snowangel",
    "backflip", "juggle", "waddle", "robot", "spin", "frostcomet"
  ];
  assert.deepEqual(Array.from(EW.EMOTES, (e) => e.index), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.deepEqual(Array.from(EW.EMOTES, (e) => e.id), expectedIds);

  // Confirm each emote matches the exact id order in js/core/kid.js EMOTE_LIST
  const match = kidSrc.match(/const EMOTE_LIST = \[([\s\S]*?)\];/);
  assert.ok(match, "EMOTE_LIST exists in js/core/kid.js");
  const kidIds = Array.from(match[1].matchAll(/id:\s*"([^"]+)"/g)).map((m) => m[1]);
  assert.deepEqual(Array.from(EW.EMOTES, (e) => e.id), kidIds);

  for (const e of EW.EMOTES) {
    assert.equal(Object.isFrozen(e), true);
    assert.ok(e.label.length > 0 && e.icon.length > 0 && e.ariaLabel.length > 0);
  }
});

test("rejects banned/negative/out-of-range emotes and has zero shaming copy", () => {
  const { EW } = loadWheel();
  const banned = [
    "oops", "sad", "cry", "angry", "laugh_at", "laughat", "mean", "tease",
    "mock", "boo", "mad", "shame", "loser", "hate", "throw", "disgust", "eyeroll",
    "__proto__", "toString", ""
  ];
  const ids = new Set(EW.EMOTES.map((e) => e.id.toLowerCase()));
  const labels = EW.EMOTES.map((e) => e.label.toLowerCase()).join(" ");
  for (const word of banned) {
    assert.equal(ids.has(word), false, `banned emote id present: ${word}`);
    if (word.length >= 3 && /^[a-z]+$/.test(word)) {
      assert.equal(labels.includes(word), false, `banned word in label: ${word}`);
    }
    assert.equal(EW.canSend(word, 0), false);
    assert.equal(EW.recordSend(word, 0), false);
  }
  for (const bad of [-1, 13, 1.5, NaN, Infinity, null, undefined, {}]) {
    assert.equal(EW.canSend(bad, 0), false);
    assert.equal(EW.recordSend(bad, 0), false);
  }

  // Verify notices contain zero shaming words
  EW.resetCooldown();
  EW.recordSend(0, 0);
  const globalNotice = EW.checkSend(1, 500).notice;
  EW.recordSend(0, 1500);
  EW.recordSend(0, 3000);
  const restNotice = EW.checkSend(0, 3100).notice;
  assert.equal(globalNotice, "Ready soon!");
  assert.equal(restNotice, "Ready soon!");
  assert.equal(/local preview|cozy breather/i.test(globalNotice + " " + restNotice), false);
  const shamingWords = ["spam", "ban", "blocked", "cheat", "bad", "stop", "naughty", "punish", "violation", "fault"];
  for (const w of shamingWords) {
    assert.equal(globalNotice.toLowerCase().includes(w), false, `shaming word in global notice: ${w}`);
    assert.equal(restNotice.toLowerCase().includes(w), false, `shaming word in rest notice: ${w}`);
  }
});

test("enforces 1 per 1.5s global rate limit", () => {
  const { EW } = loadWheel();
  assert.equal(EW.RATE_LIMIT_MS, 1500);
  assert.equal(EW.canSend(0, 1000), true);
  assert.equal(EW.recordSend(0, 1000), true);

  assert.equal(EW.canSend(0, 1000), false);
  assert.equal(EW.canSend(1, 2499), false);
  assert.equal(EW.recordSend(1, 2499), false); // blocked attempt must not push back cooldown

  const wait = EW.checkSend(1, 2000);
  assert.equal(wait.allowed, false);
  assert.equal(wait.reason, "rate_limit");
  assert.equal(wait.globalWaitMs, 500);
  assert.equal(wait.localPreview, true);

  assert.equal(EW.canSend(1, 2500), true);
  assert.equal(EW.canSend("cheer", 2500), true);
  assert.equal(EW.recordSend("cheer", 2500), true);
});

test("3x same emote in a row triggers 5s quiet rest on that emote only", () => {
  const { EW } = loadWheel();
  assert.equal(EW.REPEAT_LIMIT, 3);
  assert.equal(EW.REPEAT_REST_MS, 5000);

  assert.equal(EW.recordSend("wave", 0), true);
  assert.equal(EW.recordSend("wave", 1500), true);
  assert.equal(EW.recordSend("wave", 3000), true);

  // Wave is now on 5s quiet rest (until 8000ms), while other emotes remain usable after 1.5s
  const resting = EW.checkSend("wave", 4500);
  assert.equal(resting.allowed, false);
  assert.equal(resting.reason, "repeat_rest");
  assert.equal(resting.restUntilMs, 8000);
  assert.equal(resting.emoteWaitMs, 3500);
  assert.equal(resting.localPreview, true);
  assert.equal(EW.canSend(0, 7999), false);

  assert.equal(EW.canSend("cheer", 4500), true);
  assert.equal(EW.recordSend("cheer", 4500), true);
  // Sending cheer does not clear wave's ongoing quiet rest
  assert.equal(EW.canSend("wave", 6000), false);

  // At 8000ms wave is ready again with a fresh streak
  assert.equal(EW.canSend("wave", 8000), true);
  assert.equal(EW.recordSend("wave", 8000), true);
  assert.equal(EW.canSend("wave", 9500), true);
  assert.equal(EW.recordSend("wave", 9500), true);
  assert.equal(EW.canSend("wave", 11000), true);

  // Breaking a 2-streak with a different emote prevents rest
  EW.resetCooldown();
  assert.equal(EW.recordSend(2, 0), true);
  assert.equal(EW.recordSend(2, 1500), true);
  assert.equal(EW.recordSend(3, 3000), true);
  assert.equal(EW.recordSend(2, 4500), true);
  assert.equal(EW.canSend(2, 6000), true);
});

test("zero free text inputs or chat APIs exist", () => {
  const { EW } = loadWheel();
  const { doc, body } = makeFakeDOM();
  const mounted = EW.mount(body);

  assert.equal(mounted.el.queryAll((x) => x.tagName === "INPUT" || x.tagName === "TEXTAREA" || x.tagName === "SELECT").length, 0);
  assert.equal(mounted.el.queryAll((x) => x.getAttribute("contenteditable") !== null).length, 0);
  assert.equal(/<input|<textarea|contenteditable|sendChat|freeText/i.test(src), false);

  // Typing arbitrary text keys does not get handled or stored
  mounted.open();
  const textKey = mounted.state.handleKey({ key: "h" });
  assert.equal(textKey.handled, false);
  assert.equal(mounted.state.getState().lastNotice, "");
  mounted.destroy();
  assert.equal(body.children.length, 0);
  assert.ok(doc.getElementById("sd-emote-wheel-style"));
});

test("keyboard, switch scan, Enter/Space select, and Escape focus restore", () => {
  const { EW } = loadWheel();
  let t = 0;
  const sent = [];
  const previews = [];
  let closedReason = null;
  const trigger = { id: "emote-btn", isConnected: true };

  const ui = EW.createUIState({
    now: () => t,
    layout: "radial",
    onSend: (idx) => sent.push(idx),
    onPreview: (idx, _e, info) => previews.push({ idx, sent: info.sent }),
    onClose: (reason) => { closedReason = reason; }
  });

  ui.open(trigger);
  assert.equal(ui.isOpen(), true);
  assert.equal(ui.getState().activeIndex, 0);

  // Wrap backward from 0 to 12
  assert.equal(ui.handleKey("ArrowLeft").activeIndex, 12);
  // Wrap forward from 12 to 0
  assert.equal(ui.handleKey("ArrowRight").activeIndex, 0);
  // Tab / Shift+Tab focus cycling
  assert.equal(ui.handleKey("Tab").activeIndex, 1);
  assert.equal(ui.handleKey({ key: "Tab", shiftKey: true }).activeIndex, 0);
  // Switch scan step wraps around all 13 items
  for (let i = 0; i < 13; i++) ui.stepScan();
  assert.equal(ui.getState().activeIndex, 0);
  // Home / End
  assert.equal(ui.handleKey("End").activeIndex, 12);
  assert.equal(ui.handleKey("Home").activeIndex, 0);

  // Grid arrow movement uses rows of 4
  const grid = EW.createUIState({ layout: "grid", cols: 4, now: () => t });
  grid.open(trigger);
  assert.equal(grid.handleKey("ArrowDown").activeIndex, 4);
  assert.equal(grid.handleKey("ArrowDown").activeIndex, 8);
  assert.equal(grid.handleKey("ArrowDown").activeIndex, 12);
  assert.equal(grid.handleKey("ArrowDown").activeIndex, 12);
  assert.equal(grid.handleKey("ArrowUp").activeIndex, 8);

  // Enter sends emote 0; Space during cooldown still gives polite local preview without sending
  const r1 = ui.handleKey("Enter");
  assert.equal(r1.sent, true);
  assert.equal(sent.length, 1);
  t = 500;
  const r2 = ui.handleKey(" ");
  assert.equal(r2.sent, false);
  assert.equal(r2.localPreview, true);
  assert.equal(r2.reason, "rate_limit");
  assert.equal(sent.length, 1);
  assert.equal(previews.length, 2);

  // Escape closes and returns trigger for focus restoration
  const esc = ui.handleKey("Escape");
  assert.equal(esc.handled, true);
  assert.equal(esc.action, "close");
  assert.equal(esc.restoreFocusTo, trigger);
  assert.equal(ui.isOpen(), false);
  assert.equal(closedReason, "escape");
  assert.equal(ui.handleKey("ArrowRight").handled, false);
});

test("mount renders accessible >=44px targets, ARIA labels, Escape restores focus, and switchScan hook", () => {
  const scans = { started: 0, stopped: 0, targets: [] };
  const { EW } = loadWheel({
    SD: {
      Access: {
        is: (flag) => flag === "switchScan",
        startScan: (els) => { scans.started += 1; scans.targets = els; },
        stopScan: () => { scans.stopped += 1; }
      }
    }
  });
  const { doc, head, body } = makeFakeDOM();
  const trigger = doc.createElement("button");
  trigger.setAttribute("aria-label", "Open emotes");
  body.appendChild(trigger);
  trigger.focus();

  const styleTarget = EW.MIN_TARGET_PX;
  assert.ok(styleTarget >= 44);

  let nowMs = 0;
  const wheel = EW.mount(body, { now: () => nowMs });
  const items = wheel.el.queryAll((x) => x.className === "sd-ew-item");
  assert.equal(items.length, 13);
  for (let i = 0; i < items.length; i++) {
    assert.equal(items[i].getAttribute("data-emote-index"), String(i));
    assert.ok(items[i].getAttribute("aria-label"));
  }
  const styleText = head.queryAll((x) => x.id === "sd-emote-wheel-style")[0].textContent;
  assert.match(styleText, /min-width:\s*44px/);
  assert.match(styleText, /min-height:\s*44px/);
  assert.match(styleText, /min-width:\s*52px/);
  assert.match(styleText, /min-height:\s*52px/);
  assert.match(styleText, /\.sd-ew-center-label\{font:700 16px/);
  assert.match(styleText, /conic-gradient\(var\(--ew-sun\) var\(--ew-refill/);

  wheel.open(trigger);
  assert.equal(wheel.el.hidden, false);
  assert.equal(wheel.el.getAttribute("data-layout"), "grid", "switchScan must switch to grid layout");
  assert.ok(wheel.state.getState().cols <= 5, "switchScan grid rows must be <= 5 items");
  assert.equal(scans.started, 1);
  assert.equal(scans.targets.length, 14); // 13 emotes + close button

  // Trigger 3x same emote rest and verify refill ring + kid-friendly copy without shaming or jargon
  items[0].click(); nowMs = 1500;
  items[0].click(); nowMs = 3000;
  items[0].click(); nowMs = 4250; // 25% of 5000ms rest elapsed
  wheel.refresh();
  assert.equal(items[0].getAttribute("data-resting"), "true");
  assert.equal(items[0].getAttribute("data-refill"), "25");
  assert.equal(items[0].style.getPropertyValue("--ew-refill"), "25%");
  assert.match(items[0].getAttribute("aria-label"), /ready in/i);
  assert.equal(/local preview|cozy breather/i.test(items[0].getAttribute("aria-label")), false);
  const statusEl = wheel.el.queryAll((x) => x.className === "sd-ew-status")[0];
  assert.match(statusEl.textContent, /Ready soon!/);
  assert.equal(/local preview|cozy breather/i.test(statusEl.textContent), false);

  // Enter on the close button lets native button activation handle it (does not select an emote)
  const dialog = wheel.el.queryAll((x) => x.className === "sd-ew-dialog")[0];
  const closeBtn = wheel.el.queryAll((x) => x.className === "sd-ew-close")[0];
  const closeEnter = dialog.dispatch("keydown", { key: "Enter", target: closeBtn });
  assert.equal(closeEnter.defaultPrevented, false);

  // Escape closes and restores focus to trigger
  dialog.dispatch("keydown", { key: "Escape" });
  assert.equal(wheel.el.hidden, true);
  assert.equal(scans.stopped, 1);
  assert.equal(doc.activeElement, trigger);

  wheel.destroy();
});

test("reduceMotion disables spring motion via explicit option, matchMedia, and sensoryCalm", () => {
  // matchMedia prefers-reduced-motion
  const { EW: ewMedia } = loadWheel({
    matchMedia: (q) => ({ matches: q.includes("prefers-reduced-motion") })
  });
  const uiMedia = ewMedia.createUIState();
  assert.equal(uiMedia.getState().reduceMotion, true);
  assert.deepEqual({ ...uiMedia.getMotionProfile() }, {
    reduceMotion: true,
    durationMs: 0,
    easing: "linear",
    bounceScale: 1,
    useTransformAnim: false
  });

  // SD.Access sensoryCalm
  const { EW: ewCalm } = loadWheel({
    SD: { Access: { is: (f) => f === "sensoryCalm" } }
  });
  assert.equal(ewCalm.createUIState().getState().reduceMotion, true);

  // Explicit toggle on mounted element
  const { EW } = loadWheel({
    matchMedia: () => ({ matches: false })
  });
  const { body } = makeFakeDOM();
  const wheel = EW.mount(body, { reduceMotion: false });
  assert.equal(wheel.el.getAttribute("data-reduce-motion"), "false");
  assert.equal(wheel.state.getMotionProfile().useTransformAnim, true);
  assert.ok(wheel.state.getMotionProfile().durationMs > 0);

  const reduced = wheel.setReduceMotion(true);
  assert.equal(reduced.reduceMotion, true);
  assert.equal(reduced.durationMs, 0);
  assert.equal(wheel.el.getAttribute("data-reduce-motion"), "true");

  // Live setCalm toggle works independently of setReduceMotion
  wheel.setReduceMotion(false);
  assert.equal(wheel.el.getAttribute("data-reduce-motion"), "false");
  assert.equal(wheel.el.getAttribute("data-calm"), "false");
  const calmed = wheel.setCalm(true);
  assert.equal(calmed.reduceMotion, true);
  assert.equal(wheel.el.getAttribute("data-calm"), "true");
  assert.equal(wheel.el.getAttribute("data-reduce-motion"), "true");
  wheel.setCalm(false);
  assert.equal(wheel.el.getAttribute("data-calm"), "false");
  assert.equal(wheel.el.getAttribute("data-reduce-motion"), "false");
  wheel.destroy();
});

test("switchScan clamps configured grid cols to <= 5 items per row (P2-2)", () => {
  const { EW } = loadWheel({
    SD: { Access: { is: (f) => f === "switchScan" } }
  });
  const ui = EW.createUIState({ layout: "radial", cols: 8 });
  const st = ui.getState();
  assert.equal(st.layout, "grid");
  assert.equal(st.cols, 5);
  ui.open();
  assert.equal(ui.handleKey("ArrowDown").activeIndex, 5);
});

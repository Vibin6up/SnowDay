import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const FILE_URL = new URL("../js/core/celebrate.js", import.meta.url);
const SOURCE = fs.readFileSync(FILE_URL, "utf8");

function makeClassList(initial = []) {
  const set = new Set(initial);
  return {
    add: (...names) => names.forEach((n) => set.add(n)),
    remove: (...names) => names.forEach((n) => set.delete(n)),
    contains: (n) => set.has(n),
    toggle: (n, force) => {
      if (force === undefined) {
        if (set.has(n)) { set.delete(n); return false; }
        set.add(n); return true;
      }
      if (force) set.add(n);
      else set.delete(n);
      return !!force;
    },
    toArray: () => Array.from(set)
  };
}

function createHarness(opts = {}) {
  const elementsById = new Map();
  const winListeners = new Map();
  const observers = [];
  const timeouts = new Map();
  const intervals = new Map();
  let nextTimerId = 1;
  let activeElement = null;
  let scanStarted = null;
  let scanStoppedCount = 0;
  const spoken = [];
  const accessListeners = new Set();

  function makeElement(tagName, id = "") {
    const attrs = new Map();
    const styleProps = new Map();
    const children = [];
    const el = {
      tagName: String(tagName || "div").toUpperCase(),
      id,
      className: "",
      classList: makeClassList(),
      textContent: "",
      hidden: false,
      disabled: false,
      isConnected: true,
      parentNode: null,
      children,
      onclick: null,
      style: {
        minWidth: "",
        minHeight: "",
        setProperty: (k, v) => styleProps.set(k, v),
        getPropertyValue: (k) => styleProps.get(k) || ""
      },
      setAttribute: (k, v) => attrs.set(String(k), String(v)),
      getAttribute: (k) => (attrs.has(String(k)) ? attrs.get(String(k)) : null),
      appendChild: (child) => {
        child.parentNode = el;
        children.push(child);
        if (child.id) elementsById.set(child.id, child);
        return child;
      },
      contains: (node) => {
        let cur = node;
        while (cur) {
          if (cur === el) return true;
          cur = cur.parentNode;
        }
        return false;
      },
      closest: () => null,
      focus: () => { activeElement = el; },
      click: () => {
        if (typeof el.onclick === "function") {
          el.onclick({ stopPropagation() {}, preventDefault() {} });
        }
      },
      querySelectorAllByClass: (cls) => {
        const out = [];
        const walk = (node) => {
          for (const ch of node.children) {
            if ((ch.className || "").split(/\s+/).includes(cls)) out.push(ch);
            walk(ch);
          }
        };
        walk(el);
        return out;
      }
    };
    if (id) elementsById.set(id, el);
    return el;
  }

  const head = makeElement("head");
  const body = makeElement("body");
  if (opts.bodyCalm) body.classList.add("a11y-calm");

  const qCard = makeElement("section", "qCard");
  if (opts.questionOpen) qCard.classList.add("open");

  const triggerBtn = makeElement("button", "triggerBtn");
  body.appendChild(qCard);
  body.appendChild(triggerBtn);
  activeElement = triggerBtn;

  const document = {
    head,
    body,
    documentElement: head,
    createElement: (tag) => makeElement(tag),
    getElementById: (id) => elementsById.get(id) || null,
    get activeElement() { return activeElement; },
    set activeElement(v) { activeElement = v; }
  };

  class FakeMutationObserver {
    constructor(cb) {
      this.cb = cb;
      this.disconnected = false;
      this.target = null;
      observers.push(this);
    }
    observe(target) {
      this.target = target;
      this.disconnected = false;
    }
    disconnect() {
      this.disconnected = true;
    }
    trigger() {
      if (!this.disconnected) this.cb([]);
    }
  }

  const window = {
    SD: {
      E: { reduceMotion: !!opts.engineReduceMotion },
      save: { settings: { readAloud: opts.readAloud !== false } },
      A: {
        on: opts.audioOn !== false,
        say: (msg, force) => spoken.push({ msg, force })
      },
      Access: {
        is: (flag) => {
          if (flag === "sensoryCalm") return !!opts.sensoryCalm;
          if (flag === "switchScan") return !!opts.switchScan;
          return false;
        },
        onChange: (fn) => {
          accessListeners.add(fn);
          return () => accessListeners.delete(fn);
        },
        startScan: (els, onPick) => {
          scanStarted = { els, onPick };
          return () => { scanStoppedCount++; };
        }
      }
    },
    matchMedia: (q) => ({
      matches: q.includes("prefers-reduced-motion") && !!opts.mediaReduceMotion
    }),
    addEventListener: (type, fn, capture) => {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push({ fn, capture });
    },
    removeEventListener: (type, fn) => {
      const list = winListeners.get(type);
      if (!list) return;
      const idx = list.findIndex((item) => item.fn === fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    dispatchKey: (key, extra = {}) => {
      const event = {
        key,
        code: extra.code || (key === " " ? "Space" : key),
        target: extra.target || activeElement,
        ctrlKey: !!extra.ctrlKey,
        metaKey: !!extra.metaKey,
        altKey: !!extra.altKey,
        prevented: false,
        stopped: false,
        preventDefault() { this.prevented = true; },
        stopPropagation() { this.stopped = true; }
      };
      const list = (winListeners.get("keydown") || []).slice();
      for (const item of list) item.fn(event);
      return event;
    }
  };

  const sandbox = {
    window,
    document,
    MutationObserver: FakeMutationObserver,
    setTimeout: (fn, ms) => {
      const id = nextTimerId++;
      timeouts.set(id, { fn, ms });
      return id;
    },
    clearTimeout: (id) => { timeouts.delete(id); },
    setInterval: (fn, ms) => {
      const id = nextTimerId++;
      intervals.set(id, { fn, ms });
      return id;
    },
    clearInterval: (id) => { intervals.delete(id); }
  };

  vm.runInNewContext(SOURCE, sandbox, { filename: "js/core/celebrate.js" });

  return {
    SD: window.SD,
    C: window.SD.Celebrate,
    window,
    document,
    qCard,
    triggerBtn,
    head,
    body,
    observers,
    timeouts,
    intervals,
    winListeners,
    spoken,
    accessListeners,
    getScanStarted: () => scanStarted,
    getScanStoppedCount: () => scanStoppedCount,
    makeElement,
    setActive: (el) => { activeElement = el; },
    getActive: () => activeElement,
    runTimeouts: () => {
      const list = Array.from(timeouts.entries());
      timeouts.clear();
      for (const [, t] of list) t.fn();
    },
    runIntervalsOnce: () => {
      const list = Array.from(intervals.values());
      for (const t of list) t.fn();
    },
    setSensoryCalm: (val) => {
      opts.sensoryCalm = !!val;
      for (const fn of accessListeners) fn();
    }
  };
}

test("classic IIFE contract, no WebGL/canvas/RAF loop, and CSS-transform-only keyframes", () => {
  const h = createHarness();
  for (const name of ["enqueue", "flush", "dismiss", "isOpen", "isQuestionOpen", "setReduceMotion", "setCalm", "getDescriptor", "getQueue", "getState", "setQuestionCheck", "reset"]) {
    assert.equal(typeof h.C[name], "function", `missing ${name}`);
  }
  const codeOnly = SOURCE.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  assert.doesNotMatch(codeOnly, /getContext\s*\(|webgl|WebGL|THREE\.|requestAnimationFrame|<canvas/i);

  h.C.enqueue({ id: "style_check", title: "Way to go!" });
  const styleEl = h.document.getElementById("sdCelebrateStyle");
  assert.ok(styleEl, "style tag injected");

  const keyframes = styleEl.textContent.match(/@keyframes\s+[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g) || [];
  assert.ok(keyframes.length >= 4, "defines medal-flip and radiant-burst keyframes");
  for (const kf of keyframes) {
    const props = Array.from(kf.matchAll(/([a-z-]+)\s*:/gi)).map((m) => m[1].toLowerCase());
    for (const p of props) {
      assert.ok(p === "transform" || p === "opacity", `unexpected animated property "${p}" in ${kf}`);
    }
  }
  assert.match(styleEl.textContent, /min-width:44px;min-height:44px;/);
  h.C.reset();
});

test("queue ordering (FIFO + explicit priority) and deduplication without stacking", () => {
  const h = createHarness();
  assert.equal(h.C.enqueue(null), false);
  assert.equal(h.C.isOpen(), false);

  assert.equal(h.C.enqueue({ id: "g1", kind: "goal", title: "First Goal" }), true);
  assert.equal(h.C.isOpen(), true);
  assert.equal(h.C.getState().current.id, "g1");

  // Duplicate active id rejected
  assert.equal(h.C.enqueue({ id: "g1", kind: "goal", title: "First Goal Duplicate" }), false);

  // FIFO queue
  assert.equal(h.C.enqueue({ id: "g2", kind: "badge", title: "Second Badge" }), true);
  assert.equal(h.C.enqueue({ id: "g3", kind: "milestone", title: "Third Milestone" }), true);
  // Duplicate queued id rejected
  assert.equal(h.C.enqueue({ id: "g2", kind: "badge", title: "Second Duplicate" }), false);
  // Higher explicit priority jumps ahead of default FIFO items
  assert.equal(h.C.enqueue({ id: "r1", kind: "reward", title: "Aurora Crown", priority: 5 }), true);
  // Content signature dedup when id omitted
  assert.equal(h.C.enqueue({ kind: "streak", title: "Hot Streak", subtitle: "5 in a row!" }), true);
  assert.equal(h.C.enqueue({ kind: "streak", title: "Hot Streak", subtitle: "5 in a row!" }), false);

  assert.deepEqual(
    Array.from(h.C.getQueue(), (x) => x.id),
    ["r1", "g2", "g3", "sig:streak|hot streak|5 in a row!"]
  );

  // Single reused overlay element in body
  const overlayMatches = h.body.children.filter((el) => el.id === "sdCelebrate");
  assert.equal(overlayMatches.length, 1);

  assert.equal(h.C.dismiss(), true);
  assert.equal(h.C.getState().current.id, "r1");
  assert.equal(h.C.dismiss(), true);
  assert.equal(h.C.getState().current.id, "g2");
  assert.equal(h.C.dismiss(), true);
  assert.equal(h.C.getState().current.id, "g3");
  assert.equal(h.C.dismiss(), true);
  assert.equal(h.C.getState().current.title, "Hot Streak");
  assert.equal(h.C.dismiss(), true);
  assert.equal(h.C.isOpen(), false);
  assert.equal(h.C.dismiss(), false);

  // Previously dismissed item may celebrate again later
  assert.equal(h.C.enqueue({ id: "g1", kind: "goal", title: "First Goal Again" }), true);
  assert.equal(h.C.isOpen(), true);
  h.C.reset();
});

test("queue caps cleanly to avoid unbounded growth", () => {
  const h = createHarness({ questionOpen: true });
  let accepted = 0;
  for (let i = 0; i < 20; i++) {
    if (h.C.enqueue({ id: `q_${i}`, title: `Goal ${i}` })) accepted++;
  }
  assert.equal(accepted, 12);
  assert.equal(h.C.getQueue().length, 12);
  h.C.reset();
});

test("question-card deferral holds celebrations while #qCard is open and flushes after close", () => {
  const h = createHarness({ questionOpen: true });
  assert.equal(h.C.isQuestionOpen(), true);

  assert.equal(h.C.enqueue({ id: "a", title: "Goal A" }), true);
  assert.equal(h.C.enqueue({ id: "b", title: "Goal B" }), true);
  assert.equal(h.C.isOpen(), false);
  assert.equal(h.C.flush(), false);
  assert.equal(h.C.getQueue().length, 2);

  // Close #qCard and trigger deferral poll
  h.qCard.classList.remove("open");
  assert.equal(h.C.isQuestionOpen(), false);
  h.runIntervalsOnce();
  assert.equal(h.C.isOpen(), true);
  assert.equal(h.C.getState().current.id, "a");

  // Re-opening #qCard mid-celebration parks the active celebration cleanly via observer
  h.qCard.classList.add("open");
  assert.equal(h.C.isQuestionOpen(), true);
  h.observers.forEach((ob) => ob.trigger());
  assert.equal(h.C.isOpen(), false);
  assert.equal(h.document.getElementById("sdCelebrate").hidden, true);
  assert.deepEqual(Array.from(h.C.getQueue(), (x) => x.id), ["a", "b"]);

  // Closing #qCard again flushes parked item first via observer
  h.qCard.classList.remove("open");
  h.observers.forEach((ob) => ob.trigger());
  assert.equal(h.C.isOpen(), true);
  assert.equal(h.C.getState().current.id, "a");
  h.C.reset();
});

test("setQuestionCheck override also defers display", () => {
  const h = createHarness();
  let blocked = true;
  h.C.setQuestionCheck(() => blocked);
  assert.equal(h.C.isQuestionOpen(), true);
  h.C.enqueue({ id: "c1", title: "Star Catcher" });
  assert.equal(h.C.isOpen(), false);
  blocked = false;
  assert.equal(h.C.flush(), true);
  assert.equal(h.C.isOpen(), true);
  h.C.reset();
});

test("reduceMotion and calm modes downgrade flip/burst to calm soft fade while keeping message readable", () => {
  const h = createHarness();
  h.C.enqueue({ id: "m1", kind: "reward", title: "Aurora Crown", subtitle: "Northern lights crystal crown!" });
  const root = h.document.getElementById("sdCelebrate");

  const joyous = h.C.getDescriptor();
  assert.equal(joyous.mode, "joyous");
  assert.equal(joyous.medalFlip, true);
  assert.equal(joyous.radiantBurst, true);
  assert.equal(joyous.softFade, false);
  assert.ok(joyous.rayCount > 0 && joyous.sparkCount > 0);
  assert.deepEqual(Array.from(joyous.animationProperties), ["transform", "opacity"]);
  assert.equal(root.classList.contains("is-calm"), false);

  h.C.setReduceMotion(true);
  const calmRM = h.C.getDescriptor();
  assert.equal(calmRM.mode, "calm");
  assert.equal(calmRM.medalFlip, false);
  assert.equal(calmRM.radiantBurst, false);
  assert.equal(calmRM.softFade, true);
  assert.equal(calmRM.rayCount, 0);
  assert.equal(calmRM.sparkCount, 0);
  assert.deepEqual(Array.from(calmRM.animationProperties), ["opacity"]);
  assert.equal(root.classList.contains("is-calm"), true);
  assert.equal(root.getAttribute("data-medal-flip"), "false");
  assert.equal(root.getAttribute("data-radiant-burst"), "false");
  assert.equal(h.C.getState().current.title, "Aurora Crown");
  assert.equal(h.C.getState().current.subtitle, "Northern lights crystal crown!");

  // Calm remains active while setCalm(true) even after setReduceMotion(false)
  h.C.setCalm(true);
  h.C.setReduceMotion(false);
  assert.equal(h.C.getDescriptor().mode, "calm");
  assert.equal(root.classList.contains("is-calm"), true);

  h.C.setCalm(false);
  assert.equal(h.C.getDescriptor().mode, "joyous");
  assert.equal(root.classList.contains("is-calm"), false);

  // Live SD.Access sensoryCalm change downgrades immediately
  h.setSensoryCalm(true);
  assert.equal(h.C.getDescriptor().mode, "calm");
  assert.equal(root.classList.contains("is-calm"), true);
  h.C.reset();

  // Environment prefers-reduced-motion automatically starts calm
  const h2 = createHarness({ mediaReduceMotion: true });
  h2.C.enqueue({ id: "m2", title: "Calm Star" });
  assert.equal(h2.C.getDescriptor().mode, "calm");
  h2.C.reset();

  // body.a11y-calm automatically starts calm
  const h3 = createHarness({ bodyCalm: true });
  h3.C.enqueue({ id: "m3", title: "Gentle Glow" });
  assert.equal(h3.C.getDescriptor().mode, "calm");
  h3.C.reset();
});

test("accessible semantics, >=44px close button, focus restoration across queued items, keyboard and switch-scan dismissal", () => {
  const h = createHarness({ switchScan: true });
  assert.equal(h.getActive(), h.triggerBtn);

  h.C.enqueue({ id: "k1", title: "Sparkle Star", subtitle: "Nice work!" });
  h.C.enqueue({ id: "k2", title: "Second Star" });

  const root = h.document.getElementById("sdCelebrate");
  assert.equal(root.getAttribute("role"), "status");
  assert.equal(root.getAttribute("aria-live"), "polite");
  assert.equal(root.getAttribute("aria-atomic"), "true");

  const closeBtn = root.querySelectorAllByClass("sd-cel-close")[0];
  assert.ok(closeBtn, "close button exists");
  assert.equal(closeBtn.type, "button");
  assert.ok(parseInt(closeBtn.style.minWidth, 10) >= 44);
  assert.ok(parseInt(closeBtn.style.minHeight, 10) >= 44);
  assert.equal(h.getActive(), closeBtn, "focus moved to close button");
  assert.ok(h.getScanStarted(), "switch-scan registered on close button");

  // Ctrl+Enter ignored
  const modEv = h.window.dispatchKey("Enter", { ctrlKey: true });
  assert.equal(modEv.prevented, false);
  assert.equal(h.C.isOpen(), true);

  // Keypress inside text input ignored
  const inputEl = h.makeElement("input");
  const inpEv = h.window.dispatchKey("Enter", { target: inputEl });
  assert.equal(inpEv.prevented, false);
  assert.equal(h.C.isOpen(), true);

  // Escape dismisses first item and advances to second while keeping focus safe
  const escEv = h.window.dispatchKey("Escape");
  assert.equal(escEv.prevented, true);
  assert.equal(h.C.getState().current.id, "k2");
  assert.equal(h.getActive(), closeBtn);

  // Switch-scan pick dismisses second item, stops scan, and restores original focus
  h.getScanStarted().onPick(closeBtn);
  assert.equal(h.C.isOpen(), false);
  assert.equal(h.getActive(), h.triggerBtn, "focus restored to original trigger after chained queue");
  assert.ok(h.getScanStoppedCount() >= 2);

  // Enter, Space, and close button click all dismiss
  h.C.enqueue({ id: "k3", title: "Enter Win" });
  h.window.dispatchKey("Enter");
  assert.equal(h.C.isOpen(), false);

  h.C.enqueue({ id: "k4", title: "Space Win" });
  h.window.dispatchKey(" ");
  assert.equal(h.C.isOpen(), false);

  h.C.enqueue({ id: "k5", title: "Click Win" });
  closeBtn.click();
  assert.equal(h.C.isOpen(), false);

  // Does not steal focus when user is typing inside an input
  h.setActive(inputEl);
  h.C.enqueue({ id: "k6", title: "Quiet Win" });
  assert.equal(h.getActive(), inputEl);
  h.C.reset();
});

test("gentle read-aloud hook respects SD.A.on, readAloud setting, and item.speak", () => {
  const h = createHarness({ audioOn: true, readAloud: true });
  h.C.enqueue({ id: "s1", title: "Hooray!", subtitle: "Five in a row!" });
  assert.deepEqual(h.spoken, [{ msg: "Hooray! Five in a row!", force: false }]);
  h.C.enqueue({ id: "s2", title: "Silent", speak: false });
  h.C.dismiss();
  assert.equal(h.spoken.length, 1);
  h.C.enqueue({ id: "s3", title: "Custom", speak: "Awesome job!" });
  h.C.dismiss();
  assert.deepEqual(h.spoken[1], { msg: "Awesome job!", force: false });
  h.C.reset();

  const hOff = createHarness({ audioOn: false });
  hOff.C.enqueue({ id: "s4", title: "Muted" });
  assert.equal(hOff.spoken.length, 0);
  hOff.C.reset();

  const hNoRead = createHarness({ readAloud: false });
  hNoRead.C.enqueue({ id: "s5", title: "No Read" });
  assert.equal(hNoRead.spoken.length, 0);
  hNoRead.C.reset();
});

test("auto-dismiss advances queue and sticky items wait for manual dismiss", () => {
  const h = createHarness();
  h.C.enqueue({ id: "t1", title: "Timed", durationMs: 2500 });
  h.C.enqueue({ id: "t2", title: "Sticky", sticky: true });
  assert.equal(h.timeouts.size, 1);
  assert.equal(Array.from(h.timeouts.values())[0].ms, 2500);
  h.runTimeouts();
  assert.equal(h.C.getState().current.id, "t2");
  assert.equal(h.timeouts.size, 0);
  h.C.reset();
});

test("zero negative or shaming words in defaults, labels, speech, or source", () => {
  const NEGATIVE = /\b(wrong|bad|fail|failed|failure|lose|lost|loser|dumb|stupid|ugly|slow|quit|error|shame|sorry|oops|miss|missed|weak|poor|worst|broken|awful|terrible|punish|penalty|cry|hate|sad|mean|naughty|lazy|boring)\b/i;

  assert.equal(NEGATIVE.test(SOURCE), false, `negative word found in celebrate.js: ${SOURCE.match(NEGATIVE)}`);

  const h = createHarness();
  for (const kind of ["goal", "badge", "reward", "streak", "milestone"]) {
    h.C.enqueue({ id: `kind_${kind}`, kind, streak: kind === "streak" ? 5 : undefined });
    const st = h.C.getState().current;
    assert.equal(NEGATIVE.test(`${st.kicker} ${st.title} ${st.subtitle}`), false);
    h.C.dismiss();
  }
  for (const s of h.spoken) assert.equal(NEGATIVE.test(s.msg), false);
  h.C.reset();
});

test("reset() clears queue, timers, observers, listeners, scan handles, overrides, and hides overlay", () => {
  const h = createHarness({ questionOpen: true, switchScan: true });
  h.C.setReduceMotion(true);
  h.C.setCalm(true);
  h.C.enqueue({ id: "x1", title: "Queued One" });
  assert.equal(h.intervals.size, 1);

  h.qCard.classList.remove("open");
  h.C.flush();
  assert.equal(h.C.isOpen(), true);
  assert.equal(h.timeouts.size, 1);
  assert.ok((h.winListeners.get("keydown") || []).length >= 1);

  h.C.reset();
  assert.equal(h.C.isOpen(), false);
  assert.equal(h.C.getQueue().length, 0);
  assert.equal(h.timeouts.size, 0);
  assert.equal(h.intervals.size, 0);
  assert.equal((h.winListeners.get("keydown") || []).length, 0);
  assert.equal(h.observers.every((ob) => ob.disconnected), true);
  assert.ok(h.getScanStoppedCount() >= 1);
  assert.equal(h.accessListeners.size, 0);
  assert.equal(h.C.getState().reduceMotion, false);
  assert.equal(h.C.getState().calm, false);
  assert.equal(h.document.getElementById("sdCelebrate").hidden, true);
});

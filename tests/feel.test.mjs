/* Tactile UI micro-feedback (SD.Feel) runs cleanly in Node VM with WAAPI mocks and respects reduced motion. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FEEL_SRC = fs.readFileSync(path.join(ROOT, "js/core/feel.js"), "utf8");

function loadFeel(opts = {}) {
  const queries = [];
  const win = {
    matchMedia: opts.matchMedia || ((q) => {
      queries.push(q);
      return { matches: !!opts.mediaReduced };
    })
  };
  win.window = win.self = win.globalThis = win;
  if (opts.noMatchMedia) delete win.matchMedia;
  const ctx = vm.createContext(win);
  const script = new vm.Script(FEEL_SRC, { filename: "js/core/feel.js" });
  script.runInContext(ctx);
  if (opts.reduceMotion !== undefined) {
    win.SD.E = { reduceMotion: opts.reduceMotion };
  }
  return { SD: win.SD, Feel: win.SD.Feel, win, queries };
}

function makeEl(overrides = {}) {
  const calls = [];
  const el = {
    disabled: false,
    attrs: {},
    getAttribute(k) { return this.attrs[k] ?? null; },
    animate(keyframes, options) {
      const anim = {
        cancelled: false,
        cancel() { this.cancelled = true; }
      };
      calls.push({ keyframes, options, anim });
      return anim;
    },
    get offsetWidth() { throw new Error("forced reflow: offsetWidth"); },
    get offsetHeight() { throw new Error("forced reflow: offsetHeight"); },
    getBoundingClientRect() { throw new Error("forced reflow: getBoundingClientRect"); },
    ...overrides
  };
  return { el, calls };
}

function makeRoot() {
  const listeners = new Map();
  return {
    contains: () => true,
    addEventListener(type, fn, opts) {
      listeners.set(type, { fn, opts });
    },
    removeEventListener(type, fn) {
      const entry = listeners.get(type);
      if (entry && entry.fn === fn) listeners.delete(type);
    },
    dispatch(type, event) {
      const entry = listeners.get(type);
      if (entry) entry.fn(event);
    },
    listeners
  };
}

test("syntax via node:vm and SD.Feel surface", () => {
  const { Feel } = loadFeel();
  assert.equal(typeof Feel, "object");
  for (const name of ["isReduced", "press", "pulseChip", "tickWarn", "toastBump", "bindPress"]) {
    assert.equal(typeof Feel[name], "function", `missing Feel.${name}`);
  }
});

test("isReduced checks SD.E.reduceMotion and matchMedia", () => {
  const a = loadFeel();
  assert.equal(a.Feel.isReduced(), false);
  assert.deepEqual(a.queries, ["(prefers-reduced-motion: reduce)"]);

  const b = loadFeel({ reduceMotion: true });
  assert.equal(b.Feel.isReduced(), true);

  const c = loadFeel({ mediaReduced: true });
  assert.equal(c.Feel.isReduced(), true);

  const d = loadFeel({ noMatchMedia: true });
  assert.equal(d.Feel.isReduced(), false);
});

test("safe no-op when animate is absent or element is missing", () => {
  const { Feel } = loadFeel();
  assert.equal(Feel.press(null), null);
  assert.equal(Feel.press({}), null);
  assert.equal(Feel.pulseChip(undefined, "pop"), null);
  assert.equal(Feel.pulseChip({ animate: null }, "warn"), null);
  assert.equal(Feel.tickWarn({}, 3), null);
  assert.equal(Feel.toastBump(null), null);

  const unbind = Feel.bindPress(null, ".ans");
  assert.equal(typeof unbind, "function");
  unbind();
});

test("safe no-op when reduceMotion is true via SD.E or matchMedia", () => {
  for (const env of [{ reduceMotion: true }, { mediaReduced: true }]) {
    const { Feel } = loadFeel(env);
    const { el, calls } = makeEl();
    assert.equal(Feel.press(el), null);
    assert.equal(Feel.pulseChip(el, "pop"), null);
    assert.equal(Feel.pulseChip(el, "warn"), null);
    assert.equal(Feel.tickWarn(el, 4), null);
    assert.equal(Feel.toastBump(el), null);

    const root = makeRoot();
    Feel.bindPress(root, ".btn");
    root.dispatch("pointerdown", { button: 0, target: { closest: () => el } });
    assert.equal(calls.length, 0);
  }
});

test("press performs 70 ms 0.95 dip and springs back without forced reflow", () => {
  const { Feel } = loadFeel();
  const { el, calls } = makeEl();
  const anim = Feel.press(el);
  assert.ok(anim);
  assert.equal(calls.length, 1);
  const { keyframes, options } = calls[0];
  assert.equal(options.duration, 200);
  assert.equal(keyframes[0].transform, "scale(1)");
  assert.equal(keyframes[1].transform, "scale(0.95)");
  assert.equal(keyframes[1].offset, 0.35); // 200 * 0.35 = 70 ms dip
  assert.equal(keyframes[keyframes.length - 1].transform, "scale(1)");
});

test("pulseChip animates pop, warn, and bonus kinds and cancels prior anim", () => {
  const { Feel } = loadFeel();
  const { el, calls } = makeEl();

  const a1 = Feel.pulseChip(el);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].keyframes[1].transform, "scale(1.16)");
  assert.equal(calls[0].options.duration, 280);

  const a2 = Feel.pulseChip(el, "warn");
  assert.equal(a1.cancelled, true);
  assert.equal(calls.length, 2);
  assert.match(calls[1].keyframes[1].transform, /translateX\(-2px\)/);
  assert.equal(calls[1].options.duration, 260);

  Feel.pulseChip(el, "bonus");
  assert.equal(a2.cancelled, true);
  assert.equal(calls.length, 3);
  assert.equal(calls[2].keyframes[1].transform, "scale(1.2)");
  assert.equal(calls[2].options.duration, 300);
});

test("tickWarn only bumps when 0 < secsLeft <= 5", () => {
  const { Feel } = loadFeel();
  const { el, calls } = makeEl();

  for (const skip of [0, -1, 5.01, 6, NaN, undefined, null]) {
    assert.equal(Feel.tickWarn(el, skip), null);
  }
  assert.equal(calls.length, 0);

  assert.ok(Feel.tickWarn(el, 5));
  assert.ok(Feel.tickWarn(el, 1));
  assert.ok(Feel.tickWarn(el, 0.25));
  assert.equal(calls.length, 3);
  assert.equal(calls[0].keyframes[1].transform, "scale(1.08)");
  assert.equal(calls[0].options.duration, 180);
});

test("toastBump animates transform and opacity", () => {
  const { Feel } = loadFeel();
  const { el, calls } = makeEl();
  assert.ok(Feel.toastBump(el));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].keyframes[0].opacity, 0.85);
  assert.equal(calls[0].keyframes[2].transform, "translateY(0) scale(1)");
  assert.equal(calls[0].options.duration, 220);
});

test("bindPress delegates pointerdown, skips disabled/secondary clicks, and unbinds cleanly", () => {
  const { Feel } = loadFeel();
  const root = makeRoot();
  const { el: btn, calls } = makeEl();
  const { el: disabledBtn, calls: disabledCalls } = makeEl({ disabled: true });
  const { el: ariaDisabledBtn, calls: ariaCalls } = makeEl({ attrs: { "aria-disabled": "true" } });

  const unbind = Feel.bindPress(root, ".ans");
  assert.equal(root.listeners.has("pointerdown"), true);

  root.dispatch("pointerdown", { button: 0, target: { closest: (sel) => (sel === ".ans" ? btn : null) } });
  assert.equal(calls.length, 1);

  root.dispatch("pointerdown", { button: 2, target: { closest: () => btn } });
  root.dispatch("pointerdown", { button: 0, target: { closest: () => null } });
  root.dispatch("pointerdown", { button: 0, target: { closest: () => disabledBtn } });
  root.dispatch("pointerdown", { button: 0, target: { closest: () => ariaDisabledBtn } });
  assert.equal(calls.length, 1);
  assert.equal(disabledCalls.length, 0);
  assert.equal(ariaCalls.length, 0);

  unbind();
  assert.equal(root.listeners.has("pointerdown"), false);
  root.dispatch("pointerdown", { button: 0, target: { closest: () => btn } });
  assert.equal(calls.length, 1);
});

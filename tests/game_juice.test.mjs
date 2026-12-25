/* Unit tests for js/core/game_juice.js (SD.Juice). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { ROOT } from "./lib/game.mjs";

const SRC = fs.readFileSync(path.join(ROOT, "js/core/game_juice.js"), "utf8");

function makeFakeElement(tag, counters) {
  const children = [];
  const attrs = new Map();
  const styleProps = Object.create(null);
  const style = new Proxy(styleProps, {
    set(target, prop, value) {
      if (prop !== "transform" && prop !== "opacity" && prop !== "cssText") {
        counters.nonCompositorWrites.push(String(prop));
      }
      target[prop] = value;
      return true;
    },
    get(target, prop) {
      return target[prop] ?? "";
    }
  });
  const el = {
    tagName: tag.toUpperCase(),
    className: "",
    textContent: "",
    children,
    parentNode: null,
    style,
    appendChild(child) {
      child.parentNode = el;
      children.push(child);
      return child;
    },
    removeChild(child) {
      const idx = children.indexOf(child);
      if (idx >= 0) {
        children.splice(idx, 1);
        child.parentNode = null;
      }
      return child;
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k) ?? null; },
    animate(kf, opts) {
      counters.anims.push({ kf, opts, cancelled: false });
      const rec = counters.anims[counters.anims.length - 1];
      return { cancel() { rec.cancelled = true; } };
    }
  };
  for (const prop of ["offsetWidth", "offsetHeight", "offsetTop", "offsetLeft", "clientWidth", "clientHeight", "scrollWidth", "scrollHeight"]) {
    Object.defineProperty(el, prop, {
      get() {
        counters.layoutReads++;
        return 0;
      }
    });
  }
  el.getBoundingClientRect = () => {
    counters.layoutReads++;
    return { x: 0, y: 0, width: 0, height: 0, top: 0, left: 0 };
  };
  return el;
}

function makeEnv(opts = {}) {
  const counters = { created: 0, layoutReads: 0, nonCompositorWrites: [], anims: [] };
  const doc = {
    body: makeFakeElement("body", counters),
    createElement(tag) {
      counters.created++;
      return makeFakeElement(tag, counters);
    }
  };
  const win = {
    innerWidth: 1280,
    innerHeight: 720,
    document: doc,
    SD: {},
    matchMedia() {
      return {
        matches: !!opts.osReduce,
        addEventListener() {}
      };
    }
  };
  if (opts.engineReduce != null) {
    win.SD.E = { reduceMotion: !!opts.engineReduce };
  }
  if (opts.sensoryCalm != null) {
    win.SD.Access = { is: (k) => k === "sensoryCalm" && !!opts.sensoryCalm };
  }
  if (opts.withFeel) {
    win.SD.Feel = {
      tickWarn(el, secs) {
        return el.animate([{ transform: "scale(1)" }, { transform: "scale(1.08)" }, { transform: "scale(1)" }], { duration: 180, _fromFeel: true, _secs: secs });
      }
    };
  }
  win.window = win;
  vm.createContext(win);
  vm.runInContext(SRC, win);
  return { win, doc, counters, J: win.SD.Juice };
}

test("hit-stop clamps to <= 45 ms and resumes cleanly with no delta spike", () => {
  const { J } = makeEnv();
  assert.equal(J.MAX_HIT_STOP_MS, 45);
  assert.equal(J.hitStop(200), 45);
  assert.equal(J.isHitStopped(), true);
  assert.equal(J.hitStop(10), 45); // never shrinks below active stop
  assert.equal(J.hitStop(-5), 45);
  assert.equal(J.hitStop(NaN), 45);

  assert.equal(J.stepDt(0.016), 0); // 29 ms left
  assert.equal(J.stepDt(0.016), 0); // 13 ms left
  const resumed = J.stepDt(0.016);
  assert.ok(Math.abs(resumed - 0.003) < 1e-6, `expected ~0.003, got ${resumed}`);
  assert.equal(J.isHitStopped(), false);

  // Subsequent frame runs normally; huge raw tab-switch delta is clamped to 0.05s.
  assert.equal(J.stepDt(0.016), 0.016);
  assert.equal(J.stepDt(2.5), 0.05);

  // Even a huge spike immediately after hitStop never spikes past 0.05s.
  J.hitStop(30);
  const afterSpike = J.stepDt(1.5);
  assert.ok(afterSpike > 0 && afterSpike <= 0.021, `unexpected spike ${afterSpike}`);
});

function assertKickEq(actual, x, y, z) {
  assert.equal(actual.x, x);
  assert.equal(actual.y, y);
  assert.equal(actual.z, z);
}

test("damped spring camera kick converges to zero and reuses output object", () => {
  const { J } = makeEnv();
  const ref0 = J.sampleKick(0.016);
  assertKickEq(ref0, 0, 0, 0);

  J.camKick(2.0, -1.5, 1.0);
  const peak = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < 60; i++) {
    const out = J.sampleKick(1 / 60);
    assert.equal(out, ref0, "sampleKick must reuse the exact same object reference");
    assert.ok(Math.abs(out.x) <= 0.35 && Math.abs(out.y) <= 0.35 && Math.abs(out.z) <= 0.35);
    if (Math.abs(out.x) > peak.x) peak.x = Math.abs(out.x);
    if (Math.abs(out.y) > peak.y) peak.y = Math.abs(out.y);
    if (Math.abs(out.z) > peak.z) peak.z = Math.abs(out.z);
  }
  assert.ok(peak.x > 0.01 && peak.y > 0.01 && peak.z > 0.01, "spring should visibly move");
  assertKickEq(ref0, 0, 0, 0);
  assert.equal(J.stats(), J.stats(), "stats() must reuse its snapshot object");
});

test("callout DOM pool is fixed-size, wraps around cleanly, and avoids layout reflow", () => {
  const { J, doc, counters } = makeEnv();
  const poolSize = J.CALLOUT_POOL_SIZE;
  assert.equal(poolSize, 16);

  const firstIdx = J.callout("+2 \uD83E\uDE99", 400, 300);
  assert.equal(firstIdx, 0);
  const layer = doc.body.children[0];
  assert.equal(layer.getAttribute("aria-hidden"), "true");
  assert.equal(layer.children.length, poolSize);
  const createdAfterInit = counters.created;
  const firstNode = layer.children[0];
  assert.equal(firstNode.textContent, "\u2605 +2 \uD83E\uDE99");
  assert.match(firstNode.style.cssText, /-webkit-text-stroke:\s*2px/);
  assert.match(firstNode.style.cssText, /text-shadow:/);

  for (let i = 1; i < poolSize; i++) {
    assert.equal(J.callout(`\u2728 Nice! ${i}`, 400 + i, 300), i);
  }
  // 17th callout wraps around to slot 0 and reuses the exact same DOM node.
  const wrapIdx = J.callout("3 in a row!", 500, 260);
  assert.equal(wrapIdx, 0);
  assert.equal(layer.children[0], firstNode);
  assert.equal(firstNode.textContent, "\u2605 3 in a row!");
  assert.equal(layer.children.length, poolSize);
  assert.equal(counters.created, createdAfterInit, "no new DOM nodes after pool init");

  // Frame stepping touches only transform + opacity, zero layout reads.
  J.update(0.016);
  J.update(0.2);
  assert.equal(counters.layoutReads, 0);
  assert.deepEqual(counters.nonCompositorWrites, []);
});

test("snowflake confetti uses fixed-size transform+opacity pool without WebGL/Canvas", () => {
  const { J, doc, counters } = makeEnv();
  const spawned = J.confetti(640, 220, 40); // clamped to pool size (32)
  assert.equal(spawned, J.CONFETTI_POOL_SIZE);
  const layer = doc.body.children[0];
  assert.equal(layer.children.length, J.CONFETTI_POOL_SIZE);
  const createdAfterInit = counters.created;

  for (const child of layer.children) {
    assert.equal(child.tagName, "DIV");
    assert.equal(child.style.opacity, "1");
    assert.match(child.style.transform, /translate3d\(/);
  }

  // Advance past max lifetime (1.65s) and verify every flake deactivates.
  for (let i = 0; i < 60; i++) J.update(0.04);
  assert.equal(J.stats().activeConfetti, 0);
  for (const child of layer.children) {
    assert.equal(child.style.opacity, "0");
  }
  assert.equal(counters.created, createdAfterInit);
  assert.equal(counters.layoutReads, 0);
  assert.deepEqual(counters.nonCompositorWrites, []);
});

test("positive-only wording guard blocks negative or shaming callouts", () => {
  const { J } = makeEnv();
  for (const bad of ["Wrong!", "You failed", "Bad job", "Loser", "Too slow!", "Oops", "Nope", "Missed!", "Penalty", "Terrible", "Stupid", "-2 \uD83E\uDE99", ""]) {
    assert.equal(J.isPositiveText(bad), false, `should reject: ${bad}`);
    assert.equal(J.callout(bad, 100, 100), null, `callout must skip: ${bad}`);
  }
  assert.equal(J.stats().activeCallouts, 0);

  for (const good of ["+2 \uD83E\uDE99", "\u2728 Nice!", "3 in a row!", "Snowball hit!", "Bonus!", "No rush!"]) {
    assert.equal(J.isPositiveText(good), true, `should allow: ${good}`);
    assert.notEqual(J.callout(good, 100, 100), null, `callout must show: ${good}`);
  }
});

test("timerPulse only fires in final 5s, dedupes per second, and complements SD.Feel", () => {
  const { J, counters } = makeEnv({ withFeel: true });
  const el = makeFakeElement("div", counters);

  assert.equal(J.timerPulse(6.0, el), null);
  assert.equal(J.timerPulse(0, el), null);
  assert.equal(J.timerPulse(-1, el), null);
  assert.equal(counters.anims.length, 0);

  assert.ok(J.timerPulse(4.9, el));
  assert.equal(counters.anims.length, 1);
  assert.equal(counters.anims[0].opts._fromFeel, true);

  // Same whole second (5) does not re-trigger every frame.
  assert.equal(J.timerPulse(4.2, el), null);
  assert.equal(counters.anims.length, 1);

  // Next whole second (4) triggers once.
  assert.ok(J.timerPulse(3.9, el));
  assert.equal(counters.anims.length, 2);

  // Fallback element without .animate pulses cleanly via transform and decays on update().
  const plainEl = { style: { transform: "" } };
  assert.equal(J.timerPulse(2.9, plainEl), true);
  assert.equal(plainEl.style.transform, "scale(1.07)");
  for (let i = 0; i < 5; i++) J.update(0.05); // 0.25s > 0.22s fallback duration
  assert.equal(plainEl.style.transform, "");
});

test("setCalm, setReduceMotion, engine/OS flags suppress all juice effects", () => {
  const { J, counters } = makeEnv({ withFeel: true });
  const el = makeFakeElement("div", counters);

  // Activate effects first, then enable calm mode to confirm immediate cancellation.
  J.hitStop(40);
  J.camKick(2, 2, 2);
  J.sampleKick(0.016);
  J.callout("\u2728 Nice!", 200, 200);
  J.confetti(300, 200, 12);
  J.timerPulse(3, el);

  J.setCalm(true);
  assert.equal(J.isSuppressed(), true);
  assert.equal(J.isHitStopped(), false);
  assertKickEq(J.sampleKick(0.016), 0, 0, 0);
  assert.equal(J.stats().activeCallouts, 0);
  assert.equal(J.stats().activeConfetti, 0);
  assert.equal(counters.anims[0].cancelled, true);

  // While calm, motion effects stay suppressed, but positive celebrations show static a11y feedback (P1-4).
  assert.equal(J.hitStop(40), 0);
  assert.equal(J.stepDt(0.016), 0.016);
  J.camKick(3, 3, 3);
  assertKickEq(J.sampleKick(0.016), 0, 0, 0);
  assert.equal(J.timerPulse(2, el), null);

  const staticCallIdx = J.callout("+2 \uD83E\uDE99", 200, 200);
  assert.notEqual(staticCallIdx, null, "callout must not return null under calm mode");
  const staticConfCount = J.confetti(200, 200, 10);
  assert.equal(staticConfCount, 1, "confetti must become one static star under calm mode");

  // Turning calm off restores motion effects; setReduceMotion suppresses motion again while keeping static feedback.
  J.setCalm(false);
  assert.equal(J.isSuppressed(), false);
  assert.equal(J.hitStop(25), 25);
  J.setReduceMotion(true);
  assert.equal(J.isSuppressed(), true);
  assert.equal(J.hitStop(25), 0);
  assert.notEqual(J.callout("\u2605 Nice!", 120, 140), null);
  assert.equal(J.confetti(200, 200, 10), 1);

  // Engine / Access / OS reduced motion flags also suppress.
  assert.equal(makeEnv({ engineReduce: true }).J.isSuppressed(), true);
  assert.equal(makeEnv({ sensoryCalm: true }).J.isSuppressed(), true);
  assert.equal(makeEnv({ osReduce: true }).J.isSuppressed(), true);
});

test("static callout and star confetti fade opacity-only over ~0.9s under reduceMotion/calm (P1-4)", () => {
  const { J, doc, counters } = makeEnv({ sensoryCalm: true });
  const cIdx = J.callout("Great job!", 123, 456);
  assert.notEqual(cIdx, null);
  assert.equal(J.confetti(123, 456, 20), 1);

  const layer = doc.body.children[0];
  const calloutNode = layer.children[cIdx];
  const starNodes = layer.children.filter((el) => el.className === "sd-juice-flake" && el.style.opacity === "1");
  assert.equal(calloutNode.textContent, "\u2605 Great job!");
  assert.equal(starNodes.length, 1);
  assert.equal(starNodes[0].textContent, "\u2605");

  // No scale/rotate in static transforms; transforms stay fixed across update().
  const initCallTransform = calloutNode.style.transform;
  const initStarTransform = starNodes[0].style.transform;
  assert.equal(/scale\(|rotate\(/i.test(initCallTransform), false);
  assert.equal(/scale\(|rotate\(/i.test(initStarTransform), false);

  // Update clamps dt to 0.05s per frame, so advance in 0.05s steps.
  for (let i = 0; i < 6; i++) J.update(0.05); // 0.30s -> still held at opacity 1
  assert.equal(calloutNode.style.transform, initCallTransform);
  assert.equal(starNodes[0].style.transform, initStarTransform);
  assert.equal(calloutNode.style.opacity, "1");
  assert.equal(starNodes[0].style.opacity, "1");

  for (let i = 0; i < 8; i++) J.update(0.05); // 0.70s -> mid-fade
  assert.equal(calloutNode.style.transform, initCallTransform);
  assert.equal(starNodes[0].style.transform, initStarTransform);
  assert.ok(Number(calloutNode.style.opacity) > 0 && Number(calloutNode.style.opacity) < 1);
  assert.ok(Number(starNodes[0].style.opacity) > 0 && Number(starNodes[0].style.opacity) < 1);

  for (let i = 0; i < 5; i++) J.update(0.05); // 0.95s -> finished & hidden
  assert.equal(calloutNode.style.opacity, "0");
  assert.equal(starNodes[0].style.opacity, "0");
  assert.equal(J.stats().activeCallouts, 0);
  assert.equal(J.stats().activeConfetti, 0);
  assert.equal(counters.layoutReads, 0);
  assert.deepEqual(counters.nonCompositorWrites, []);

  // Reusing a confetti slot after turning calm off restores a snowflake glyph.
  const { J: J2, doc: doc2, win: win2 } = makeEnv({ sensoryCalm: false });
  win2.SD.Access = { is: (k) => k === "sensoryCalm" && true };
  assert.equal(J2.confetti(300, 300, 12), 1);
  const starEl = doc2.body.children[0].children.find((el) => el.className === "sd-juice-flake" && el.textContent === "\u2605");
  assert.ok(starEl);
  win2.SD.Access = { is: () => false };
  J2.reset();
  assert.equal(J2.confetti(300, 300, 32), 32);
  const anyStarLeft = doc2.body.children[0].children.some((el) => el.className === "sd-juice-flake" && el.textContent === "\u2605");
  assert.equal(anyStarLeft, false);
});

test("turning SD.Access sensoryCalm on mid-burst hides motion slots once while static feedback still fades (P1-5)", () => {
  let calm = false;
  const { J, win, doc } = makeEnv();
  win.SD.Access = { is: (k) => k === "sensoryCalm" && calm };

  J.callout("Awesome!", 300, 260);
  J.confetti(300, 260, 10);
  assert.equal(J.stats().activeCallouts, 1);
  assert.equal(J.stats().activeConfetti, 10);

  // Flip calm on directly via SD.Access (without calling setCalm).
  calm = true;
  J.update(0.016);
  assert.equal(J.stats().activeCallouts, 0, "motion callout must be hidden instead of freezing");
  assert.equal(J.stats().activeConfetti, 0, "motion confetti must be hidden instead of freezing");

  // New static a11y feedback spawned while calm stays active and fades opacity-only.
  const staticIdx = J.callout("Nice!", 300, 260);
  assert.notEqual(staticIdx, null);
  assert.equal(J.confetti(300, 260, 10), 1);
  assert.equal(J.stats().activeCallouts, 1);
  assert.equal(J.stats().activeConfetti, 1);
  for (let i = 0; i < 20; i++) J.update(0.05);
  assert.equal(J.stats().activeCallouts, 0);
  assert.equal(J.stats().activeConfetti, 0);

  const layer = doc.body.children[0];
  for (const child of layer.children) {
    assert.ok(child.style.opacity === "0" || /opacity:\s*0/.test(child.style.cssText));
    assert.notEqual(child.style.opacity, "1");
  }
});

test("reset clears transient state cleanly and preserves suppression preferences", () => {
  const { J, doc, counters } = makeEnv({ withFeel: true });
  const el = makeFakeElement("div", counters);

  J.hitStop(40);
  J.camKick(2.5, 1.0, -1.0);
  J.sampleKick(0.016);
  J.callout("+2 \uD83E\uDE99", 300, 220);
  J.confetti(300, 220, 15);
  J.timerPulse(4.5, el);

  J.reset();
  assert.equal(J.isHitStopped(), false);
  assert.equal(J.stepDt(0.016), 0.016);
  assertKickEq(J.sampleKick(0.016), 0, 0, 0);
  assert.equal(J.stats().activeCallouts, 0);
  assert.equal(J.stats().activeConfetti, 0);
  assert.equal(counters.anims[0].cancelled, true);

  const layer = doc.body.children[0];
  for (const child of layer.children) {
    assert.ok(child.style.opacity === "0" || /opacity:\s*0/.test(child.style.cssText));
    assert.notEqual(child.style.opacity, "1");
  }

  // Same second can pulse again cleanly after reset.
  assert.ok(J.timerPulse(4.5, el));

  // Calm flag survives reset().
  J.setCalm(true);
  J.reset();
  assert.equal(J.isSuppressed(), true);
});

test("M7: streakSpark reuses fixed pool with gentle screen-safe opacity and calm static star", () => {
  const { J, doc, counters } = makeEnv();
  assert.equal(J.streakSpark(0, 400, 300), 0);
  assert.equal(J.streakSpark(-3, 400, 300), 0);
  assert.equal(J.streakSpark(NaN, 400, 300), 0);

  const s1 = J.streakSpark(1, 500, 260);
  assert.equal(s1, 5);
  const layer = doc.body.children[0];
  const createdAfterInit = counters.created;
  const activeLow = layer.children.filter((el) => el.className === "sd-juice-flake" && Number(el.style.opacity) > 0);
  assert.equal(activeLow.length, 5);
  for (const el of activeLow) {
    assert.ok(Number(el.style.opacity) <= 0.86, `gentle spark opacity <= 0.86, got ${el.style.opacity}`);
  }

  // Higher streak scales gently and caps cleanly at 12 sparks
  J.reset();
  const sHigh = J.streakSpark(99, 500, 260);
  assert.equal(sHigh, 12);
  assert.equal(counters.created, createdAfterInit, "zero new DOM nodes for streakSpark");
  assert.equal(counters.layoutReads, 0);
  assert.deepEqual(counters.nonCompositorWrites, []);

  // Calm mode shows 1 static star with gentle opacity-only fade
  J.setCalm(true);
  assert.equal(J.streakSpark(5, 300, 200), 1);
  const starEl = layer.children.find((el) => el.className === "sd-juice-flake" && Number(el.style.opacity) > 0);
  assert.ok(starEl);
  assert.equal(starEl.textContent, "\u2605");
  assert.ok(Number(starEl.style.opacity) <= 0.86);
  const tf0 = starEl.style.transform;
  for (let i = 0; i < 10; i++) J.update(0.05);
  assert.equal(starEl.style.transform, tf0, "calm static spark never moves/scales");
  for (let i = 0; i < 10; i++) J.update(0.05);
  assert.equal(starEl.style.opacity, "0");
});

test("M7: streakAnticipation animates gently with compositor-only transform and respects calm/reduceMotion", () => {
  const { J, counters } = makeEnv();
  const el = makeFakeElement("div", counters);

  assert.equal(J.streakAnticipation(0, el), null);
  assert.equal(J.streakAnticipation(3, null), null);
  const anim = J.streakAnticipation(4, el);
  assert.ok(anim);
  assert.equal(counters.anims.length, 1);
  for (const frame of counters.anims[0].kf) {
    assert.deepEqual(Object.keys(frame).filter((k) => k !== "offset"), ["transform"]);
  }

  // Fallback plain element decays cleanly on update() and clears on reset()
  const plain = { style: { transform: "" } };
  assert.equal(J.streakAnticipation(5, plain), true);
  assert.equal(plain.style.transform, "scale(1.1)");
  for (let i = 0; i < 6; i++) J.update(0.05);
  assert.equal(plain.style.transform, "");

  // Suppressed cleanly under calm mode
  J.setCalm(true);
  assert.equal(J.streakAnticipation(5, el), null);
  assert.equal(counters.anims.length, 1);
});

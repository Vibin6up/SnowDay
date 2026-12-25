/* Unit tests for js/core/adaptive.js (SD.Adaptive). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ADAPTIVE_PATH = path.resolve(__dirname, "../js/core/adaptive.js");

const Adaptive = require(ADAPTIVE_PATH);

const EXPECTED_TAGS = [
  "near_fact",
  "no_regroup",
  "added_before_dividing",
  "off_by_one",
  "place_value",
  "reversed",
  "wrong_operation",
  "guess",
  "extra_number",
  "missed_step",
  "unit_mismatch",
  "remainder_drop",
  "remainder_ignore"
];

function recordMany(state, key, entries) {
  let s = state;
  for (const e of entries) s = Adaptive.record(s, key, e);
  return s;
}

test("loads cleanly as a classic browser script on window.SD.Adaptive", () => {
  const code = fs.readFileSync(ADAPTIVE_PATH, "utf8");
  const ctx = { window: {}, console };
  ctx.window = ctx;
  vm.runInNewContext(code, ctx, { filename: "adaptive.js" });
  assert.equal(typeof ctx.window.SD.Adaptive.record, "function");
  assert.equal(typeof ctx.window.SD.Adaptive.scaffoldFor, "function");
  assert.equal(typeof ctx.window.SD.Adaptive.nextGrade, "function");
  assert.equal(typeof ctx.window.SD.Adaptive.normErrTag, "function");
  assert.equal(typeof ctx.window.SD.Adaptive.skillWeight, "function");
});

test("tokenOf produces opaque 8-hex tokens matching SD.Q.code(id, '*') and never stores raw grade labels", () => {
  // Expected FNV-1a 32-bit hash for "m3_mult:*"
  let h = 0x811c9dc5;
  for (const c of "m3_mult:*") h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  const expected = (h >>> 0).toString(16).padStart(8, "0");

  assert.equal(Adaptive.tokenOf("m3_mult"), expected);
  assert.equal(Adaptive.tokenOf(expected), expected, "already-hashed token is idempotent");
  assert.equal(Adaptive.tokenOf(""), "");
  assert.equal(Adaptive.tokenOf(null), "");

  const state = Adaptive.record({}, "m3_mult", {
    ok: false,
    err: "no_regroup",
    ms: 4200,
    stepMiss: 2,
    rushed: false,
    session: "s1"
  });
  assert.deepEqual(Object.keys(state), [expected]);
  const serialized = JSON.stringify(state);
  assert.doesNotMatch(serialized, /m3_mult|grade|level|kinder/i);
});

test("rolling window is pure and capped at the last 6 tries with all required fields", () => {
  const key = Adaptive.tokenOf("m4_div");
  const s0 = {};
  const s1 = recordMany(s0, key, [
    { ok: true, ms: 3000, rushed: false, session: "s1" },
    { ok: false, err: "remainder_drop", ms: 4100, stepMiss: 0, rushed: false, session: "s1" },
    { ok: false, err: "remainder_ignore", ms: 4200, stepMiss: 1, rushed: false, session: "s1" },
    { ok: true, err: "guess", ms: 500, stepMiss: 2, rushed: true, session: "s1" },
    { ok: false, err: "wrong_operation", ms: 3800, stepMiss: 2, rushed: false, session: "s2" },
    { ok: false, err: "bad_tag", ms: 3900, stepMiss: 3, rushed: false, session: "s2" },
    { ok: true, ms: 3500, rushed: false, session: "s2" }
  ]);

  assert.deepEqual(s0, {}, "input state is never mutated");
  assert.equal(s1[key].tries.length, 6, "window keeps only last 6 tries");
  assert.equal(s1[key].tries[0].err, "remainder_drop", "oldest try beyond 6 is evicted");
  assert.deepEqual(s1[key].tries[2], {
    ok: true,
    err: null,
    ms: 500,
    stepMiss: null,
    rushed: true,
    session: "s1"
  });
  assert.deepEqual(s1[key].tries[4], {
    ok: false,
    err: "other",
    ms: 3900,
    stepMiss: 3,
    rushed: false,
    session: "s2"
  });
  // Rushed try is excluded from stats.n.
  assert.equal(s1[key].stats.n, 6);
  assert.equal(s1[key].stats.ok, 2);
  assert.deepEqual(s1[key].stats.sessions, ["s1", "s2"]);
});

test("normErrTag enforces the closed list and guards against prototype keys", () => {
  assert.deepEqual([...Adaptive.ERR_TAGS], EXPECTED_TAGS);
  for (const tag of EXPECTED_TAGS) {
    assert.equal(Adaptive.normErrTag(tag), tag);
    assert.equal(Adaptive.normErrTag(" " + tag.toUpperCase() + " "), tag);
  }
  for (const bad of ["unknown", "grade_3", "constructor", "__proto__", "prototype", "", null, undefined, 42]) {
    assert.equal(Adaptive.normErrTag(bad), "other", String(bad));
  }
});

test("scaffoldFor escalates cleanly across 1 miss, 2 matching misses, and 3 misses in last 4 tries", () => {
  const key = Adaptive.tokenOf("m3_add");

  // Empty -> stage 0
  assert.deepEqual(Adaptive.scaffoldFor({}, key), {
    stage: 0,
    action: "none",
    err: null,
    stepMiss: null,
    offerTool: false,
    tools: [],
    reduceDistractors: false,
    triggerRefresher: false,
    missesInLast4: 0
  });

  // 1 miss with tagged err -> highlight matching step
  const oneMiss = recordMany({}, key, [
    { ok: false, err: "no_regroup", ms: 4000, stepMiss: 1, session: "s1" }
  ]);
  const r1 = Adaptive.scaffoldFor(oneMiss, key);
  assert.equal(r1.stage, 1);
  assert.equal(r1.action, "highlight_step");
  assert.equal(r1.err, "no_regroup");
  assert.equal(r1.stepMiss, 1);
  assert.equal(r1.offerTool, false);
  assert.equal(r1.reduceDistractors, false);
  assert.equal(r1.triggerRefresher, false);

  // 1 miss followed by ok -> stage 0
  const recovered = recordMany(oneMiss, key, [{ ok: true, ms: 3500, session: "s1" }]);
  assert.equal(Adaptive.scaffoldFor(recovered, key).stage, 0);

  // 1 untagged miss -> stage 0
  const untagged = recordMany({}, key, [{ ok: false, ms: 4000, session: "s1" }]);
  assert.equal(Adaptive.scaffoldFor(untagged, key).stage, 0);

  // 2 misses with DIFFERENT err tags in last 4 -> stays stage 1 on latest err
  const diffTags = recordMany({}, key, [
    { ok: false, err: "no_regroup", ms: 4000, stepMiss: 0, session: "s1" },
    { ok: false, err: "off_by_one", ms: 4200, stepMiss: 2, session: "s1" }
  ]);
  const rd = Adaptive.scaffoldFor(diffTags, key);
  assert.equal(rd.stage, 1);
  assert.equal(rd.action, "highlight_step");
  assert.equal(rd.err, "off_by_one");
  assert.equal(rd.stepMiss, 2);

  // 2 misses with SAME err in last 4 (with ok between) -> offer visual tool + distractor hint
  const twoSame = recordMany({}, key, [
    { ok: false, err: "place_value", ms: 5000, stepMiss: 1, session: "s1" },
    { ok: true, ms: 3200, session: "s1" },
    { ok: false, err: "place_value", ms: 4800, stepMiss: 2, session: "s1" }
  ]);
  const r2 = Adaptive.scaffoldFor(twoSame, key);
  assert.equal(r2.stage, 2);
  assert.equal(r2.action, "offer_tool");
  assert.equal(r2.err, "place_value");
  assert.equal(r2.stepMiss, 2);
  assert.equal(r2.offerTool, true);
  assert.deepEqual(r2.tools, ["SD.MathTools", "SD.Whiteboard"]);
  assert.equal(r2.reduceDistractors, true);
  assert.equal(r2.triggerRefresher, false);

  // 2 "other" misses do NOT escalate to stage 2
  const twoOther = recordMany({}, key, [
    { ok: false, err: "not_in_list", ms: 5000, session: "s1" },
    { ok: false, err: "also_unknown", ms: 5000, session: "s1" }
  ]);
  assert.equal(Adaptive.scaffoldFor(twoOther, key).stage, 0);

  // 3 misses in last 4 tries -> trigger refresher at failed step index (most frequent, tie -> latest)
  const threeMiss = recordMany({}, key, [
    { ok: false, err: "extra_number", ms: 4500, stepMiss: 1, session: "s1" },
    { ok: true, ms: 3000, session: "s1" },
    { ok: false, err: "extra_number", ms: 4600, stepMiss: 1, session: "s1" },
    { ok: false, err: "missed_step", ms: 4700, stepMiss: 2, session: "s1" }
  ]);
  const r3 = Adaptive.scaffoldFor(threeMiss, key);
  assert.equal(r3.stage, 3);
  assert.equal(r3.action, "refresher");
  assert.equal(r3.err, "extra_number");
  assert.equal(r3.stepMiss, 1);
  assert.equal(r3.triggerRefresher, true);
  assert.equal(r3.missesInLast4, 3);
});

test("nextGrade respects levelLock and default-off autoStepEnabled", () => {
  const key = Adaptive.tokenOf("m3_mult");
  const strong = recordMany({}, key, Array.from({ length: 12 }, (_, i) => ({
    ok: true,
    ms: 3000,
    rushed: false,
    session: i < 6 ? "s1" : "s2"
  })));

  assert.deepEqual(
    Adaptive.nextGrade(strong, key, 3, { readFloorMs: 2000 }),
    { grade: 3, changed: false, reason: "disabled" }
  );
  assert.deepEqual(
    Adaptive.nextGrade(strong, key, 3, { autoStepEnabled: false, readFloorMs: 2000 }),
    { grade: 3, changed: false, reason: "disabled" }
  );
  assert.deepEqual(
    Adaptive.nextGrade(strong, key, 3, { autoStepEnabled: true, levelLock: true, readFloorMs: 2000 }),
    { grade: 3, changed: false, reason: "locked" }
  );
});

test("nextGrade enforces >=10 non-rushed tries across >=2 sessions", () => {
  const key = Adaptive.tokenOf("e3_vocab");
  const opts = { autoStepEnabled: true, readFloorMs: 2500 };

  // 10 non-rushed tries in only 1 session
  const oneSession = recordMany({}, key, Array.from({ length: 10 }, () => ({
    ok: true, ms: 2000, rushed: false, session: "s1"
  })));
  assert.deepEqual(Adaptive.nextGrade(oneSession, key, 3, opts), {
    grade: 3, changed: false, reason: "insufficient_data"
  });

  // 9 non-rushed + 5 rushed across 2 sessions -> still insufficient
  const withRushed = recordMany({}, key, [
    ...Array.from({ length: 9 }, (_, i) => ({
      ok: true, ms: 2000, rushed: false, session: i < 5 ? "s1" : "s2"
    })),
    ...Array.from({ length: 5 }, () => ({
      ok: false, ms: 300, rushed: true, session: "s2"
    }))
  ]);
  assert.deepEqual(Adaptive.nextGrade(withRushed, key, 3, opts), {
    grade: 3, changed: false, reason: "insufficient_data"
  });
});

test("nextGrade steps down below 55% and gates K-level behind allowK", () => {
  const key = Adaptive.tokenOf("m1_add20");
  // 5/10 = 50% (< 55%) across 2 sessions
  const struggling = recordMany({}, key, Array.from({ length: 10 }, (_, i) => ({
    ok: i < 5,
    err: i < 5 ? null : "near_fact",
    ms: 4000,
    rushed: false,
    session: i < 5 ? "s1" : "s2"
  })));

  assert.deepEqual(
    Adaptive.nextGrade(struggling, key, 3, { autoStepEnabled: true, readFloorMs: 2000 }),
    { grade: 2, changed: true, reason: "step_down" }
  );
  assert.deepEqual(
    Adaptive.nextGrade(struggling, key, 1, { autoStepEnabled: true, readFloorMs: 2000 }),
    { grade: 1, changed: false, reason: "at_floor" }
  );
  assert.deepEqual(
    Adaptive.nextGrade(struggling, key, 1, { autoStepEnabled: true, allowK: true, readFloorMs: 2000 }),
    { grade: "K", changed: true, reason: "step_down" }
  );
  assert.deepEqual(
    Adaptive.nextGrade(struggling, key, "K", { autoStepEnabled: true, allowK: true, readFloorMs: 2000 }),
    { grade: "K", changed: false, reason: "at_floor" }
  );

  // Boundary: 11/20 = 55% exact stays put
  const boundary55 = recordMany({}, key, Array.from({ length: 20 }, (_, i) => ({
    ok: i < 11,
    ms: 3000,
    rushed: false,
    session: i < 10 ? "s1" : "s2"
  })));
  assert.deepEqual(
    Adaptive.nextGrade(boundary55, key, 3, { autoStepEnabled: true, readFloorMs: 2000 }),
    { grade: 3, changed: false, reason: "hold" }
  );
});

test("nextGrade steps up at >=90% only when median ms <= readFloorMs * 2.5 and caps at 5", () => {
  const key = Adaptive.tokenOf("m4_mult");
  const make90 = (msList) => recordMany({}, key, msList.map((ms, i) => ({
    ok: i !== 0, // 9/10 = 90%
    ms,
    rushed: false,
    session: i < 5 ? "s1" : "s2"
  })));

  // Exact median boundary: readFloorMs 2000 * 2.5 = 5000
  const atBoundary = make90([5000, 5000, 5000, 5000, 5000, 5000, 5000, 5000, 5000, 5000]);
  assert.deepEqual(
    Adaptive.nextGrade(atBoundary, key, 4, { autoStepEnabled: true, readFloorMs: 2000 }),
    { grade: 5, changed: true, reason: "step_up" }
  );
  assert.deepEqual(
    Adaptive.nextGrade(atBoundary, key, 5, { autoStepEnabled: true, readFloorMs: 2000 }),
    { grade: 5, changed: false, reason: "at_ceiling" }
  );

  // Slow median (> 5000) holds even at 90%
  const slow = make90([5000, 5000, 5000, 5000, 5100, 5100, 6000, 6000, 7000, 7000]);
  assert.deepEqual(
    Adaptive.nextGrade(slow, key, 3, { autoStepEnabled: true, readFloorMs: 2000 }),
    { grade: 3, changed: false, reason: "hold" }
  );

  // Missing readFloorMs holds safely
  assert.deepEqual(
    Adaptive.nextGrade(atBoundary, key, 3, { autoStepEnabled: true }),
    { grade: 3, changed: false, reason: "hold" }
  );
  // Stepping up from "K" goes to 1
  assert.deepEqual(
    Adaptive.nextGrade(atBoundary, key, "K", { autoStepEnabled: true, readFloorMs: 2000 }),
    { grade: 1, changed: true, reason: "step_up" }
  );
});

test("skillWeight returns 2 for repeated closed-list misconceptions and 1 otherwise", () => {
  const key = Adaptive.tokenOf("m5_div");
  assert.equal(Adaptive.skillWeight({}, key), 1);

  const single = recordMany({}, key, [
    { ok: false, err: "remainder_drop", ms: 4000, session: "s1" },
    { ok: false, err: "wrong_operation", ms: 4000, session: "s1" },
    { ok: false, err: "unknown_tag", ms: 4000, session: "s1" },
    { ok: false, err: "also_unknown", ms: 4000, session: "s1" }
  ]);
  assert.equal(Adaptive.skillWeight(single, key), 1);

  const repeated = recordMany({}, key, [
    { ok: false, err: "unit_mismatch", ms: 4000, session: "s1" },
    { ok: true, ms: 3000, session: "s1" },
    { ok: true, ms: 3000, session: "s1" },
    { ok: false, err: "unit_mismatch", ms: 4000, session: "s1" }
  ]);
  assert.equal(Adaptive.skillWeight(repeated, key), 2);

  // Once pushed outside the 6-try window, weight returns to 1.
  const agedOut = recordMany(repeated, key, [
    { ok: true, ms: 3000, session: "s2" },
    { ok: true, ms: 3000, session: "s2" },
    { ok: true, ms: 3000, session: "s2" }
  ]);
  assert.equal(Adaptive.skillWeight(agedOut, key), 1);
});

test("zero UI text, badges, or raw grade labels leak from any adaptive output", () => {
  const leakPattern = /\b(grade|level|kindergarten|easier|harder|badge|toast|remedial|behind|ahead)\b/i;
  let state = {};
  for (let i = 0; i < 10; i++) {
    state = Adaptive.record(state, "m2_sub", {
      ok: false,
      err: i % 2 === 0 ? "reversed" : "no_regroup",
      ms: 4200,
      stepMiss: 1,
      rushed: false,
      session: i < 5 ? "s1" : "s2"
    });
  }
  const scaffold = Adaptive.scaffoldFor(state, "m2_sub");
  const step = Adaptive.nextGrade(state, "m2_sub", 2, { autoStepEnabled: true, readFloorMs: 2000 });
  assert.doesNotMatch(JSON.stringify(state), leakPattern);
  assert.doesNotMatch(JSON.stringify(scaffold), leakPattern);
  assert.doesNotMatch(step.reason, leakPattern);
  assert.deepEqual(Object.keys(step).sort(), ["changed", "grade", "reason"]);
});

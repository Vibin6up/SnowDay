/* Hardening tests for js/core/adaptive.js (SD.Adaptive) (L-29, Q-14, D60/D73).
 * Covers opaque 8-hex tokens, zero grade leaks, Branch 5 a.why bridge,
 * scaffolding escalation, misconception weighting, tier-step locks,
 * and malformed/corrupted-input resilience.
 */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const Adaptive = require(path.resolve(__dirname, "../js/core/adaptive.js"));

const HEX8 = /^[0-9a-f]{8}$/;
const GRADE_LEAK = /\b(grade|level|kinder|kindergarten|tier|below|above|behind|ahead|remedial|badge|toast|easier|harder)\b/i;

function recordMany(state, key, entries) {
  let s = state;
  for (const e of entries) s = Adaptive.record(s, key, e);
  return s;
}

test("tokenOf returns deterministic opaque 8-hex tokens for arbitrary and prototype keys", () => {
  for (const key of ["mK_count", "m3_mult", "e5_infer", "__proto__", "constructor", "toString", "grade_3"]) {
    const tok = Adaptive.tokenOf(key);
    assert.match(tok, HEX8, key);
    assert.equal(Adaptive.tokenOf(tok), tok, "idempotent for " + key);
    assert.equal(Adaptive.tokenOf(key), tok, "deterministic for " + key);
  }
  // Uppercase 8-hex is NOT treated as an already-hashed token
  const upper = "ABCDEF01";
  assert.notEqual(Adaptive.tokenOf(upper), upper);
  assert.match(Adaptive.tokenOf(upper), HEX8);

  // Non-strings and empty return ""
  for (const bad of ["", null, undefined, 0, 123, {}, []]) {
    assert.equal(Adaptive.tokenOf(bad), "");
  }
});

test("record strips non-8-hex and array buckets from state and never leaks grade strings", () => {
  const dirty = {
    grade_3: { tries: [{ ok: false }] },
    m3_mult: { tries: [{ ok: true }] },
    "01234567": [1, 2, 3],
    "89abcdef": "not-an-object"
  };
  const next = Adaptive.record(dirty, "grade_4_word_problems", {
    ok: false,
    err: "flipped-digits",
    ms: 4200,
    stepMiss: 1,
    session: "sess-1"
  });
  for (const k of Object.keys(next)) {
    assert.match(k, HEX8, "only 8-hex keys allowed, got " + k);
  }
  assert.equal(Object.keys(next).length, 1);
  assert.doesNotMatch(JSON.stringify(next), GRADE_LEAK);
});

test("every MISTAKE_FROM_WHY bridge entry maps into the closed 13-tag vocabulary with zero grade leaks", () => {
  const allowed = new Set(Adaptive.ERR_TAGS);
  assert.equal(allowed.size, 13);
  const entries = Object.entries(Adaptive.MISTAKE_FROM_WHY);
  assert.ok(entries.length >= 50);
  for (const [why, mapped] of entries) {
    assert.ok(allowed.has(mapped), why + " -> " + mapped + " not in ERR_TAGS");
    assert.equal(Adaptive.normErrTag(why), mapped);
    assert.equal(Adaptive.normErrTag(why.replace(/_/g, "-")), mapped);
    assert.equal(Adaptive.normErrTag(" " + why.toUpperCase() + " "), mapped);
    assert.doesNotMatch(mapped, GRADE_LEAK);
  }
  for (const tag of Adaptive.ERR_TAGS) {
    assert.doesNotMatch(tag, GRADE_LEAK);
  }
});

test("scaffoldFor handles escalation and tie-breaking cleanly across Branch 5 bridged tags", () => {
  const key = "m4_frac";
  // 2 misses with different raw a.why strings that bridge to the SAME closed tag ("place_value") -> stage 2!
  const s2 = recordMany({}, key, [
    { ok: false, err: "lost-zero", ms: 4000, stepMiss: 0, session: "s1" },
    { ok: true, ms: 3000, session: "s1" },
    { ok: false, err: "extra_zero", ms: 4100, stepMiss: 2, session: "s1" }
  ]);
  const r2 = Adaptive.scaffoldFor(s2, key);
  assert.equal(r2.stage, 2);
  assert.equal(r2.action, "offer_tool");
  assert.equal(r2.err, "place_value");
  assert.equal(r2.stepMiss, 2);
  assert.equal(r2.offerTool, true);
  assert.equal(r2.reduceDistractors, true);
  assert.equal(r2.triggerRefresher, false);

  // 4 misses in last 4 tries -> stage 3 refresher with tie broken to most recent
  const s3 = recordMany({}, key, [
    { ok: false, err: "near_fact", ms: 3000, stepMiss: 0, session: "s1" },
    { ok: false, err: "reversed", ms: 3000, stepMiss: 2, session: "s1" },
    { ok: false, err: "near_fact", ms: 3000, stepMiss: 0, session: "s1" },
    { ok: false, err: "reversed", ms: 3000, stepMiss: 2, session: "s1" }
  ]);
  const r3 = Adaptive.scaffoldFor(s3, key);
  assert.equal(r3.stage, 3);
  assert.equal(r3.action, "refresher");
  assert.equal(r3.err, "reversed");
  assert.equal(r3.stepMiss, 2);
  assert.equal(r3.missesInLast4, 4);
  assert.equal(r3.triggerRefresher, true);
  assert.doesNotMatch(JSON.stringify(r3), GRADE_LEAK);
});

test("skillWeight boosts repeated bridged misconceptions to 2 and keeps others at 1", () => {
  const key = "m3_area";
  const repeatedBridged = recordMany({}, key, [
    { ok: false, err: "perimeter-for-area", ms: 4000, session: "s1" },
    { ok: true, ms: 3000, session: "s1" },
    { ok: false, err: "area_for_perimeter", ms: 4200, session: "s1" }
  ]);
  assert.equal(Adaptive.skillWeight(repeatedBridged, key), 2);

  // Repeated unknown tags normalize to "other" and never boost weight
  const unknownOnly = recordMany({}, key, [
    { ok: false, err: "foo_bar", ms: 4000, session: "s1" },
    { ok: false, err: "baz_qux", ms: 4000, session: "s1" }
  ]);
  assert.equal(Adaptive.skillWeight(unknownOnly, key), 1);
});

test("nextGrade strictly guards invalid grades, readFloorMs, levelLock, and autoStepEnabled", () => {
  const key = "m2_sub";
  const strong = recordMany({}, key, Array.from({ length: 12 }, (_, i) => ({
    ok: true,
    ms: 1500,
    rushed: false,
    session: i < 6 ? "s1" : "s2"
  })));

  for (const badGrade of ["3", 0, 6, -1, 2.5, NaN, Infinity, null, undefined, {}]) {
    assert.deepEqual(
      Adaptive.nextGrade(strong, key, badGrade, { autoStepEnabled: true, readFloorMs: 2000 }),
      { grade: badGrade, changed: false, reason: "invalid_input" }
    );
  }
  for (const badFloor of [0, -100, NaN, Infinity, -Infinity, "2000", null, undefined]) {
    assert.deepEqual(
      Adaptive.nextGrade(strong, key, 3, { autoStepEnabled: true, readFloorMs: badFloor }),
      { grade: 3, changed: false, reason: "hold" }
    );
  }
  // levelLock takes precedence even over disabled autoStepEnabled
  assert.deepEqual(
    Adaptive.nextGrade(strong, key, 3, { levelLock: true, autoStepEnabled: false, readFloorMs: 2000 }),
    { grade: 3, changed: false, reason: "locked" }
  );
  // Zero grade strings in reason codes across all outcomes
  for (const res of [
    Adaptive.nextGrade(strong, key, 3, {}),
    Adaptive.nextGrade(strong, key, 3, { levelLock: true }),
    Adaptive.nextGrade(strong, key, 3, { autoStepEnabled: true, readFloorMs: 2000 }),
    Adaptive.nextGrade(strong, key, 5, { autoStepEnabled: true, readFloorMs: 2000 }),
    Adaptive.nextGrade({}, key, 3, { autoStepEnabled: true, readFloorMs: 2000 })
  ]) {
    assert.doesNotMatch(res.reason, GRADE_LEAK);
  }
});

test("corrupted and malformed state inputs never throw or bypass tier-step guards", () => {
  const key = Adaptive.tokenOf("m4_ops");

  // Non-object / null / primitive states
  for (const badState of [null, undefined, 0, 42, "bad", true, []]) {
    assert.equal(Adaptive.scaffoldFor(badState, key).stage, 0);
    assert.equal(Adaptive.skillWeight(badState, key), 1);
    assert.equal(Adaptive.nextGrade(badState, key, 3, { autoStepEnabled: true, readFloorMs: 2000 }).reason, "insufficient_data");
    const rec = Adaptive.record(badState, key, { ok: true, ms: 2000, session: "s1" });
    assert.equal(rec[key].tries.length, 1);
  }

  // Corrupted tries containing null / primitives / arrays must NOT throw
  const corruptTries = {
    [key]: {
      tries: [null, undefined, 42, "oops", [], { ok: false, err: "no_regroup", stepMiss: 1 }],
      stats: {
        // Forged ok > n and duplicate session strings must be clamped/deduplicated!
        n: 10,
        ok: 999,
        ms: [NaN, Infinity, -5, 1e12, 1000],
        sessions: ["s1", "s1", "", null, 123]
      }
    }
  };
  assert.doesNotThrow(() => Adaptive.scaffoldFor(corruptTries, key));
  assert.equal(Adaptive.scaffoldFor(corruptTries, key).stage, 1);
  assert.doesNotThrow(() => Adaptive.skillWeight(corruptTries, key));
  assert.equal(Adaptive.skillWeight(corruptTries, key), 1);
  // Duplicate ["s1", "s1"] deduplicates to 1 unique session -> insufficient_data!
  assert.equal(
    Adaptive.nextGrade(corruptTries, key, 3, { autoStepEnabled: true, readFloorMs: 2000 }).reason,
    "insufficient_data"
  );

  // Recording onto corrupted bucket repairs stats cleanly (ok clamped to n, ms clamped to MAX_MS)
  const repaired = Adaptive.record(corruptTries, key, {
    ok: false,
    err: "no_regroup",
    ms: 999999999,
    stepMiss: -3,
    session: "s".repeat(100)
  });
  assert.equal(repaired[key].stats.n, 11);
  assert.equal(repaired[key].stats.ok, 10);
  assert.ok(repaired[key].stats.ms.every((v) => Number.isFinite(v) && v >= 0 && v <= 600000));
  assert.equal(repaired[key].stats.sessions.length, 2);
  assert.equal(repaired[key].stats.sessions[1].length, 32);
  assert.equal(repaired[key].tries[repaired[key].tries.length - 1].stepMiss, null);

  // Frozen input state and malformed entries never mutate or throw
  const frozen = Object.freeze({
    [key]: Object.freeze({
      tries: Object.freeze([{ ok: false, err: "near_fact", ms: 2000, stepMiss: 0, rushed: false, session: "s1" }]),
      stats: Object.freeze({ n: 1, ok: 0, ms: Object.freeze([2000]), sessions: Object.freeze(["s1"]) })
    })
  });
  const after = Adaptive.record(frozen, key, { ok: true, ms: NaN, stepMiss: 1.5, session: null });
  assert.equal(frozen[key].tries.length, 1);
  assert.equal(after[key].tries.length, 2);
  assert.equal(after[key].tries[1].ms, null);
  assert.equal(after[key].tries[1].stepMiss, null);
  assert.equal(after[key].tries[1].session, null);
});

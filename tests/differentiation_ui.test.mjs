/* Node tests for teach/js/reports/differentiation.js pure helpers:
   bucket filter pills, inline SVG sparkline generation, projector-safe masking, and action payloads. */
import { test } from "node:test";
import assert from "node:assert/strict";

// Minimal browser globals stub so teach/js/state.js / backend.js load cleanly under Node without open handles.
const _origSetInterval = globalThis.setInterval;
globalThis.self ??= {};
globalThis.location ??= {
  hash: "",
  search: "",
  href: "https://school.example/",
  hostname: "school.example",
  protocol: "https:"
};
globalThis.document ??= { hidden: false, addEventListener() {} };
globalThis.addEventListener ??= () => {};
globalThis.setInterval = () => 0;

const {
  BUCKET_FILTERS,
  PROJECTOR_FEW_TEXT,
  actionRationale,
  buildSparklinePath,
  filterBuckets,
  filterStudents,
  formatActionPayload,
  maskForProjector,
  normalizeBucketFilter
} = await import("../teach/js/reports/differentiation.js");
globalThis.setInterval = _origSetInterval;

const SAMPLE_DATA = {
  active_students: 13,
  counts: { reteach: 2, enrichment: 5, rushing: 0, growing: 6 },
  buckets: [
    {
      bucket: "reteach",
      label: "Needs Reteach",
      student_count: 2,
      suppressed: false,
      first_try: 42,
      questions: 12,
      why: "Repeated misconception",
      next_step: "Focus on Add within 100",
      trend: [{ day: "2027-01-10", first_try: 50 }, { day: "2027-01-11", first_try: 35 }],
      actions: [{ type: "focus", label: "Set as Focus", skill: "m2_add100", skill_name: "Add within 100" }],
      students: [
        { id: "s00000000001", name: "Learner 01", level: 2, level_name: "2", why: "Skipped regrouping", top_skill: { standard_code: "2.CA.1" } },
        { id: "s00000000002", name: "Learner 02", level: 2, level_name: "2", why: "Low recent accuracy", top_skill: { standard_code: "2.CA.1" } }
      ]
    },
    {
      bucket: "enrichment",
      label: "Ready for Enrichment",
      student_count: 5,
      suppressed: false,
      first_try: 95,
      questions: 60,
      why: "High accuracy and fluent pace",
      next_step: "Add a stretch skill",
      trend: [{ day: "2027-01-10", first_try: 92 }, { day: "2027-01-11", first_try: 97 }],
      actions: [{ type: "extra", label: "Add Stretch Skill", skill: "m3_mult", skill_name: "Multiplication facts 0-10", target_level: 4 }],
      students: [{ id: "s00000000003", name: "Learner 03", level: 3, level_name: "3" }]
    },
    {
      bucket: "rushing",
      label: "Rushing Check-in",
      student_count: 0,
      suppressed: false,
      first_try: null,
      questions: 0,
      why: "High rushed share",
      next_step: "Check pacing",
      trend: [],
      actions: [],
      students: []
    },
    {
      bucket: "growing",
      label: "Steady Growth",
      student_count: 6,
      suppressed: false,
      first_try: 78,
      questions: 48,
      why: "Steady progress",
      next_step: "Keep going",
      trend: [
        { day: "2027-01-10", first_try: 75, questions: 10, right_first: 8, rushed: 0, suppressed: false },
        { day: "2027-01-11", first_try: null, questions: null, right_first: null, rushed: null, suppressed: true }
      ],
      actions: [{ type: "focus", label: "Keep Focus", skill: "m2_add100", skill_name: "Add within 100" }],
      students: [{ id: "s00000000004", name: "Learner 04", level: 2, level_name: "2" }]
    }
  ],
  trend: [
    { day: "2027-01-10", first_try: 72, questions: 20, right_first: 14, rushed: 0, suppressed: false },
    { day: "2027-01-11", first_try: null, questions: null, right_first: null, rushed: null, suppressed: true }
  ],
  few: false,
  few_why: null,
  withheld: 0
};

test("filter pills and bucket/student helpers", () => {
  assert.deepEqual(
    BUCKET_FILTERS.map((b) => b.label),
    ["All", "Needs Me Today", "Needs Reteach", "Ready for Enrichment", "Rushing Check-in", "Steady Growth"]
  );
  assert.equal(normalizeBucketFilter("reteach"), "reteach");
  assert.equal(normalizeBucketFilter("needs_me"), "needs_me");
  assert.equal(normalizeBucketFilter("unknown_key"), "all");
  assert.equal(filterBuckets(SAMPLE_DATA, "all").length, 4);
  assert.deepEqual(filterBuckets(SAMPLE_DATA, "needs_me").map((b) => b.bucket), ["reteach", "rushing"]);
  assert.deepEqual(filterBuckets(SAMPLE_DATA, "enrichment").map((b) => b.bucket), ["enrichment"]);
  assert.deepEqual(filterBuckets(SAMPLE_DATA, "bogus").length, 4);

  const needsMeStudents = filterStudents(SAMPLE_DATA, "needs_me", false);
  assert.deepEqual(needsMeStudents.map((s) => s.name), ["Learner 01", "Learner 02"]);
  assert.deepEqual(filterStudents(SAMPLE_DATA, "needs_me", true), []);

  assert.match(actionRationale(SAMPLE_DATA.buckets[0], false), /reteach/i);
  assert.equal(actionRationale({ suppressed: true }, true), PROJECTOR_FEW_TEXT);

  const reteachStudents = filterStudents(SAMPLE_DATA, "reteach", false);
  assert.deepEqual(reteachStudents.map((s) => s.name), ["Learner 01", "Learner 02"]);
  assert.equal(reteachStudents[0].bucket_label, "Needs Reteach");

  // safe=true never exposes roster rows
  assert.deepEqual(filterStudents(SAMPLE_DATA, "all", true), []);
  assert.deepEqual(filterStudents({ ...SAMPLE_DATA, few: true }, "all", false), []);
  assert.deepEqual(filterBuckets(null, "reteach"), []);
});

test("buildSparklinePath handles empty, null, NaN, single-point, and gap series with zero NaN", () => {
  for (const input of [undefined, null, [], [null, undefined, NaN, { first_try: null }, { first_try: 80, suppressed: true }]]) {
    const g = buildSparklinePath(input, { width: 120, height: 28 });
    assert.equal(g.linePath, "");
    assert.equal(g.areaPath, "");
    assert.equal(g.validCount, 0);
    assert.equal(g.min, null);
    assert.equal(g.max, null);
    assert.ok(!g.linePath.includes("NaN"));
  }

  const single = buildSparklinePath([{ day: "2027-01-10", first_try: 80 }]);
  assert.equal(single.validCount, 1);
  assert.match(single.linePath, /^M60\.0 \d+\.\d$/);
  assert.equal(single.areaPath, "");
  assert.ok(!single.linePath.includes("NaN"));

  const gapped = buildSparklinePath([
    { day: "2027-01-01", first_try: -10 }, // clamps to 0
    { day: "2027-01-02", first_try: 50 },
    { day: "2027-01-03", first_try: null }, // break
    { day: "2027-01-04", first_try: 90, suppressed: true }, // break
    { day: "2027-01-05", first_try: 120 }, // clamps to 100
    { day: "2027-01-06", first_try: 75 }
  ], { width: 120, height: 30, pad: 2 });

  assert.equal(gapped.validCount, 4);
  assert.equal(gapped.min, 0);
  assert.equal(gapped.max, 100);
  // Two disjoint M-started segments because of the null/suppressed gap.
  assert.equal((gapped.linePath.match(/M/g) || []).length, 2);
  assert.ok(!/NaN|Infinity/.test(gapped.linePath + gapped.areaPath));

  // Invalid dimensions fall back safely.
  const safeDims = buildSparklinePath([20, 80], { width: NaN, height: -5, pad: 999 });
  assert.equal(safeDims.width, 120);
  assert.equal(safeDims.height, 28);
  assert.ok(!/NaN|Infinity/.test(safeDims.linePath + safeDims.areaPath));
});

test("maskForProjector enforces <5 + complement suppression and strips PII/levels/standard codes", () => {
  const masked = maskForProjector(SAMPLE_DATA, 5);
  assert.equal(masked.few, false);
  assert.equal(masked.active_students, null);
  assert.equal(masked.withheld, 2);
  assert.deepEqual(masked.counts, { reteach: null, enrichment: null, rushing: 0, growing: 6 });

  const json = JSON.stringify(masked);
  for (const forbidden of ["Learner 01", "Learner 02", "Learner 03", "Learner 04", "s00000000001", "2.CA.1", "level_name", "standard_code", "m2_add100", "m3_mult"]) {
    assert.ok(!json.includes(forbidden), `forbidden string leaked: ${forbidden}`);
  }
  const reteach = masked.buckets.find((b) => b.bucket === "reteach");
  const enrichment = masked.buckets.find((b) => b.bucket === "enrichment");
  const growing = masked.buckets.find((b) => b.bucket === "growing");
  assert.equal(reteach.suppressed, true);
  assert.equal(reteach.why, PROJECTOR_FEW_TEXT);
  assert.deepEqual(reteach.trend, []);
  assert.equal(enrichment.suppressed, true);
  assert.equal(enrichment.why, PROJECTOR_FEW_TEXT);
  assert.equal(growing.suppressed, false);
  assert.equal(growing.student_count, 6);
  assert.deepEqual(growing.actions, []);
  assert.equal(growing.students, null);

  // All-small class (<5 total) sets few=true and empties trend.
  const tiny = maskForProjector({
    active_students: 4,
    buckets: [{ bucket: "reteach", label: "Needs Reteach", student_count: 4, students: [{ id: "s00000000001", name: "Learner 01" }] }],
    trend: [{ day: "2027-01-10", first_try: 50 }]
  }, 5);
  assert.equal(tiny.few, true);
  assert.equal(tiny.active_students, null);
  assert.deepEqual(tiny.trend, []);
  assert.equal(tiny.buckets[0].why, PROJECTOR_FEW_TEXT);
});

test("formatActionPayload validates focus, review, extra, and level_nudge descriptors", () => {
  const student = { id: "s00000000001", name: "Learner 01" };

  assert.deepEqual(
    formatActionPayload({ type: "focus", label: "Set as Focus", skill: "m2_add100", skill_name: "Add within 100", subject: "math" }, student),
    {
      type: "focus",
      scope: "child",
      studentId: "s00000000001",
      studentIds: ["s00000000001"],
      label: "Focus: Add within 100",
      skill: "m2_add100",
      skillName: "Add within 100",
      subject: "math",
      body: { skills: { m2_add100: "focus" } }
    }
  );

  assert.deepEqual(
    formatActionPayload({ type: "review", skill: "m2_sub100", student_ids: ["s00000000001", "s00000000002"] }),
    {
      type: "review",
      scope: "students",
      studentId: null,
      studentIds: ["s00000000001", "s00000000002"],
      label: "Review: m2_sub100",
      skill: "m2_sub100",
      skillName: "m2_sub100",
      subject: null,
      body: { skills: { m2_sub100: "review" } }
    }
  );

  assert.deepEqual(
    formatActionPayload({ type: "extra", skill: "m3_mult", skill_name: "Multiplication facts 0-10", subject: "math", target_level: 4 }, student),
    {
      type: "extra",
      scope: "child",
      studentId: "s00000000001",
      studentIds: ["s00000000001"],
      label: "Stretch: Multiplication facts 0-10",
      skill: "m3_mult",
      skillName: "Multiplication facts 0-10",
      subject: "math",
      targetLevel: 4,
      body: { extra: { m3_mult: 4 } }
    }
  );

  assert.deepEqual(
    formatActionPayload({ type: "level_nudge", subject: "ela", from_level: 2, target_level: 3 }, student),
    {
      type: "level_nudge",
      scope: "child",
      studentId: "s00000000001",
      studentIds: ["s00000000001"],
      label: "Nudge Level Up",
      subject: "ela",
      settingKey: "q_grade_ela",
      fromLevel: 2,
      targetLevel: 3,
      body: { set: { q_grade_ela: 3 } }
    }
  );

  // Invalid / out-of-range inputs return null safely.
  assert.equal(formatActionPayload(null), null);
  assert.equal(formatActionPayload({ type: "unknown", skill: "m2_add100" }), null);
  assert.equal(formatActionPayload({ type: "focus" }), null);
  assert.equal(formatActionPayload({ type: "extra", skill: "m3_mult", target_level: 0 }), null);
  assert.equal(formatActionPayload({ type: "level_nudge", target_level: 6 }), null);
});

/* Tests for Snow Day Interactive Adaptive Step Coach (js/core/step_coach.js).
   Covers all 6 visual models, 10 misconception tags, XSS escaping, zero grade/level/shaming leaks,
   empty/malformed graceful fallbacks, accessible controls, reduceMotion, and keyboard/step navigation. */
import test from "node:test";
import assert from "node:assert/strict";
import { loadGame } from "./lib/game.mjs";

const GRADE_LEAK_RE = /\b(?:pre[-\s]?k|kindergarten|k\s*[-–—]\s*[0-5]|(?:\d+(?:st|nd|rd|th)|first|second|third|fourth|fifth|k)[-\s]+grade|grade\s*(?:[:#\-–—]\s*)?(?:k|[0-9]+)|(?:reading|math|skill|student|learner|difficulty)?\s*(?:level|tier|band)\s*(?:[:#\-–—]\s*)?(?:k|[0-9]+|[ivx]+)|g[k0-5])\b/i;
const SHAME_RE = /\b(?:wrong|incorrect|mistake|error|fail|failed|failure|bad|stupid|dumb|careless|sloppy|lazy|silly|oops|nope|behind)\b/i;
const DANGEROUS_TAG_RE = /<\s*(?:script|foreignObject|iframe|object|embed)\b/i;
const DANGEROUS_ATTR_RE = /\son[a-z]+\s*=|(?:xlink:)?href\s*=\s*["']?\s*javascript:|javascript:\s*alert/i;

function assertNoDangerousMarkup(markup, label) {
  assert.ok(!DANGEROUS_TAG_RE.test(markup), label + ": forbidden tag found");
  const tags = [...markup.matchAll(/<[^>]+>/g)].map((m) => m[0]);
  for (const tag of tags) {
    assert.ok(!DANGEROUS_ATTR_RE.test(tag), label + ": dangerous attribute found in tag: " + tag);
  }
}

function loadCoach() {
  const g = loadGame({ files: ["js/core/step_coach.js"] });
  assert.ok(g.SD && g.SD.StepCoach, "SD.StepCoach should attach to window.SD");
  return g.SD.StepCoach;
}

function assertCleanSvg(svg, label) {
  assert.equal(typeof svg, "string", label + ": svg must be a string");
  assert.ok(svg.startsWith("<svg ") && svg.endsWith("</svg>"), label + ": wrapped in <svg>...</svg>");
  assert.ok(svg.includes('role="img"'), label + ": role=img required");
  assert.ok(svg.includes("<title>") && svg.includes("aria-label="), label + ": accessible title & aria-label required");
  assert.ok(svg.includes("<defs>") && svg.includes("<pattern "), label + ": colorblind-friendly pattern defs required");
  assert.ok(!/\bNaN\b|\bInfinity\b|\bundefined\b|\[object Object\]/.test(svg), label + ": no corrupt values in svg");
  assertNoDangerousMarkup(svg, label);
  const urls = [...svg.matchAll(/https?:\/\/[^\s"'<>)]+/gi)].map((m) => m[0]);
  for (const u of urls) {
    assert.equal(u, "http://www.w3.org/2000/svg", label + ": no external URLs allowed, saw " + u);
  }
}

function assertNoKidLeaks(text, label) {
  assert.ok(!GRADE_LEAK_RE.test(text), label + ": grade/level leak found in: " + text);
  assert.ok(!SHAME_RE.test(text), label + ": shaming word found in: " + text);
}

test("loads as classic window.SD script with all 6 models and 10 misconception tags", () => {
  const SC = loadCoach();
  assert.deepEqual([...SC.MODELS], [
    "bar_model",
    "number_line",
    "extra_number_crossout",
    "place_value_regroup",
    "equal_groups",
    "generic_steps"
  ]);
  assert.deepEqual([...SC.ERROR_TAGS], [
    "extra_number",
    "missed_step",
    "no_regroup",
    "wrong_operation",
    "off_by_one",
    "place_value",
    "remainder_drop",
    "remainder_ignore",
    "unit_mismatch",
    "near_fact"
  ]);
  assert.equal(SC.MIN_TARGET_PX, 44);
});

test("renders valid accessible colorblind-safe SVGs for all 6 visual models", () => {
  const SC = loadCoach();
  const plans = [
    {
      model: "bar_model",
      errorTag: "wrong_operation",
      title: "Apples in baskets",
      unit: "apples",
      op: "+",
      total: { label: "All apples", value: 20, unit: "apples" },
      bars: [
        { label: "Basket A", value: 12, unit: "apples" },
        { label: "Basket B", value: "?", unknown: true, unit: "apples" },
        { label: "Boxes", value: 4, extra: true, unit: "boxes" }
      ]
    },
    {
      model: "number_line",
      errorTag: "off_by_one",
      min: 0,
      max: 12,
      step: 1,
      start: 3,
      end: 9,
      jumps: [[3, 6, "+3"], [6, 9, "+3"]]
    },
    {
      model: "extra_number_crossout",
      errorTag: "extra_number",
      questionUnit: "stickers",
      expression: "14 - 6",
      items: [
        { value: 14, label: "Had", unit: "stickers", extra: false },
        { value: 6, label: "Gave", unit: "stickers", extra: false },
        { value: 9, label: "Age", unit: "years", extra: true }
      ]
    },
    {
      model: "place_value_regroup",
      errorTag: "no_regroup",
      a: 47,
      b: 36,
      op: "+"
    },
    {
      model: "equal_groups",
      errorTag: "remainder_ignore",
      total: 14,
      groups: 4,
      unit: "marbles",
      groupUnit: "bag"
    },
    {
      model: "generic_steps",
      errorTag: "missed_step",
      equation: "8 + 4 + 3",
      steps: [
        { label: "Read story", text: "Find all three groups." },
        { label: "Add first two", text: "Join 8 and 4.", tag: "missed_step" },
        { label: "Add the last", text: "Join 3 more to finish." }
      ]
    }
  ];

  for (const input of plans) {
    const plan = SC.buildPlan(input);
    assert.equal(plan.model, input.model);
    assert.ok(plan.steps.length >= 3, input.model + ": has default/provided steps");
    assert.equal(plan.saySteps.length, plan.steps.length, input.model + ": saySteps matches steps length");
    const svgFocus = SC.renderSVG(plan, plan.focusIndex);
    assertCleanSvg(svgFocus, input.model);

    if (input.model === "bar_model") {
      assert.ok(svgFocus.includes("All apples") && svgFocus.includes("Basket A") && svgFocus.includes("✕"));
    } else if (input.model === "number_line") {
      assert.ok(svgFocus.includes("+3") && svgFocus.includes("◆"));
    } else if (input.model === "extra_number_crossout") {
      const svgStep0 = SC.renderSVG(plan, 0);
      assert.ok(svgStep0.includes("Question asks") || svgStep0.includes("Question unit:"));
      assert.ok(svgFocus.includes("sc-hatch-") && svgFocus.includes("✕") && svgFocus.includes("Keep: 14 - 6"));
    } else if (input.model === "place_value_regroup") {
      assert.ok(svgFocus.includes("10 → 1 ten") && svgFocus.includes("Tens") && svgFocus.includes("Ones"));
    } else if (input.model === "equal_groups") {
      assert.ok(svgFocus.includes("Leftover") && svgFocus.includes("+1 group?") && svgFocus.includes("▲"));
    } else if (input.model === "generic_steps") {
      const svgEnd = SC.renderSVG(plan, plan.steps.length - 1);
      assert.ok(svgFocus.includes("◆") && svgEnd.includes("✓") && svgFocus.includes("8 + 4 + 3"));
    }
  }
});

test("place_value_regroup handles subtraction borrowing and 3-column single numbers; equal_groups handles exact division", () => {
  const SC = loadCoach();
  const sub = SC.buildPlan({ model: "place_value_regroup", a: 52, b: 18, op: "-", errorTag: "no_regroup" });
  const subSvg = SC.renderSVG(sub, sub.focusIndex);
  assertCleanSvg(subSvg, "place_value_sub");
  assert.ok(subSvg.includes("1 ten → 10"));

  const single = SC.buildPlan({ model: "place_value_regroup", hundreds: 2, tens: 4, ones: 5, errorTag: "place_value" });
  const singleSvg = SC.renderSVG(single, single.focusIndex);
  assertCleanSvg(singleSvg, "place_value_single");
  assert.ok(singleSvg.includes("Hundreds") && singleSvg.includes("2 hundreds, 4 tens, 5 ones"));

  const noRegroup = SC.buildPlan({ model: "place_value_regroup", a: 23, b: 14, op: "+" });
  assert.ok(!SC.renderSVG(noRegroup, 0).includes("10 → 1 ten"));

  const exact = SC.buildPlan({ model: "equal_groups", total: 12, groups: 3, unit: "beads" });
  const exactSvg = SC.renderSVG(exact, 0);
  assertCleanSvg(exactSvg, "equal_groups_exact");
  assert.ok(!exactSvg.includes("Leftover"));

  const large = SC.buildPlan({ model: "equal_groups", total: 100, groups: 9, unit: "stars", errorTag: "remainder_drop" });
  const largeSvg = SC.renderSVG(large, large.focusIndex);
  assertCleanSvg(largeSvg, "equal_groups_large");
  assert.ok(largeSvg.includes("more group") && largeSvg.includes("Leftover"));
});

test("near_fact and negative/inverted number lines render cleanly", () => {
  const SC = loadCoach();
  const near = SC.buildPlan({ errorTag: "near_fact", start: 0, anchor: 10, end: 9, min: 0, max: 12 });
  assert.equal(near.model, "number_line");
  const nearSvg = SC.renderSVG(near, near.focusIndex);
  assertCleanSvg(nearSvg, "near_fact");
  assert.ok(nearSvg.includes("+10") && nearSvg.includes("-1") && nearSvg.includes("anchor"));

  const inv = SC.buildPlan({ model: "number_line", min: 8, max: -2, step: -3, jumps: [[-2, 4, "+6"]] });
  const invSvg = SC.renderSVG(inv, 0);
  assertCleanSvg(invSvg, "inverted_line");
  assert.ok(invSvg.includes("-2") && invSvg.includes("4"));
});

test("targets the exact misconception step for all 10 errorTag values", () => {
  const SC = loadCoach();
  const sharedSteps = [
    { label: "Check labels", text: "Match each label.", tag: "unit_mismatch" },
    { label: "Sort clues", text: "Set aside extra numbers.", tag: "extra_number" },
    { label: "Pick symbol", text: "Choose add or take away.", tag: "wrong_operation" },
    { label: "Line up digits", text: "Keep digits in columns.", tag: "place_value" },
    { label: "Trade ten", text: "Bundle ten ones.", tag: "no_regroup" },
    { label: "Use helper fact", text: "Start from ten.", tag: "near_fact" },
    { label: "Count each hop", text: "Check landing tick.", tag: "off_by_one" },
    { label: "Second move", text: "Do both parts.", tag: "missed_step" }
  ];

  const expectedIdx = {
    unit_mismatch: 0,
    extra_number: 1,
    wrong_operation: 2,
    place_value: 3,
    no_regroup: 4,
    near_fact: 5,
    off_by_one: 6,
    missed_step: 7
  };

  for (const [tag, idx] of Object.entries(expectedIdx)) {
    const plan = SC.buildPlan({ errorTag: tag, stepMiss: 0, steps: sharedSteps });
    assert.equal(plan.focusIndex, idx, tag + " should target step " + idx + " even when stepMiss differs");
    assert.ok(plan.saySteps[idx].length > 10, tag + " should have narration on focused step");
  }

  for (const tag of ["remainder_drop", "remainder_ignore"]) {
    const plan = SC.buildPlan({
      errorTag: tag,
      steps: [
        { label: "Make trays", text: "Share into trays." },
        { label: "Check rest", text: "Look at leftover pieces.", tag }
      ]
    });
    assert.equal(plan.model, "equal_groups");
    assert.equal(plan.focusIndex, 1, tag + " should target step 1");
  }

  // Fallback targeting: explicit highlight flag, valid stepMiss, and semantic keyword match.
  const flagged = SC.buildPlan({
    steps: [
      { label: "One", text: "Read." },
      { label: "Two", text: "Focus here.", isTarget: true },
      { label: "Three", text: "Done." }
    ]
  });
  assert.equal(flagged.focusIndex, 1);

  const byMiss = SC.buildPlan({
    stepMiss: 2,
    steps: [
      { label: "One", text: "Read." },
      { label: "Two", text: "Plan." },
      { label: "Three", text: "Finish." }
    ]
  });
  assert.equal(byMiss.focusIndex, 2);

  const semantic = SC.buildPlan({
    errorTag: "no_regroup",
    steps: [
      { label: "Read", text: "Look at both numbers." },
      { label: "Bundle", text: "Trade 10 ones for 1 ten rod." },
      { label: "Write", text: "Write total." }
    ]
  });
  assert.equal(semantic.focusIndex, 1);
});

test("escapes XSS payloads in SVG, HTML, labels, and numeric fields", () => {
  const SC = loadCoach();
  const xss = '<script>alert("xss")</script><img src=x onerror=alert(1)>';
  const attrBreak = '12" onload="alert(2)" onclick=\'alert(3)\'';
  const mathText = "Check 3 < 5 & 9 > 4";

  for (const model of SC.MODELS) {
    const plan = SC.buildPlan({
      model,
      title: xss,
      problem: mathText + " " + xss,
      unit: '"><svg onload=alert(4)>',
      equation: xss,
      errorTag: xss,
      min: attrBreak,
      max: '20" onmouseover="alert(5)',
      total: { label: xss, value: attrBreak, unit: xss },
      bars: [{ label: xss, value: attrBreak, unit: xss }],
      items: [{ value: attrBreak, label: xss, unit: xss, extra: true }],
      jumps: [{ from: attrBreak, to: 10, label: xss }],
      steps: [{ label: xss, text: mathText + " " + xss, say: xss, equation: xss }]
    });
    const svg = SC.renderSVG(plan, plan.focusIndex);
    const html = SC.renderWidgetHTML(plan, { reduceMotion: true });
    assertCleanSvg(svg, "xss_svg_" + model);
    assertNoDangerousMarkup(html, "xss_html_" + model);
    assert.ok(!plan.saySteps.join(" ").includes("<script"), "xss_say_" + model + ": raw script tag");
    assert.ok(!html.includes('onload="alert(2)"') && !svg.includes('onload="alert(2)"'), "raw attr break escaped: " + model);
    assert.ok(!html.includes("alert(1)") && !svg.includes("alert(1)"), "script/img payload stripped: " + model);
    assert.ok(html.includes("&lt;") && html.includes("&amp;") && html.includes("&gt;"), "legitimate math comparison escaped: " + model);
    assert.equal(plan.errorTag, "other", "malformed errorTag folds to other");
  }
});

test("zero grade/level labels and zero shaming words across all models, tags, and dirty inputs", () => {
  const SC = loadCoach();
  for (const model of SC.MODELS) {
    for (const tag of SC.ERROR_TAGS) {
      const plan = SC.buildPlan({
        model,
        errorTag: tag,
        title: "3rd grade Level 2 Tier 1 coach",
        problem: "Grade 4 kindergarten K-5 G3 skill level 3: Kim has 12 shells and finds 5 more."
      });
      const svg = SC.renderSVG(plan, plan.focusIndex);
      const html = SC.renderWidgetHTML(plan);
      const combined = [
        plan.title,
        plan.problem,
        plan.equation,
        ...plan.steps.flatMap((s) => [s.label, s.text, s.equation, s.unit]),
        ...plan.saySteps,
        svg,
        html
      ].join(" | ");
      assertNoKidLeaks(combined, model + "/" + tag);
      // Internal snake_case errorTag identifiers must never leak into visible kid copy.
      assert.ok(!html.includes(tag) && !svg.includes(tag) && !plan.saySteps.join(" ").includes(tag),
        "raw tag leaked for " + model + "/" + tag);
    }
  }
  assert.equal(SC.scrubKidText("3rd grade: Add 4 + 5"), "Add 4 + 5");
  assert.equal(SC.scrubKidText("First, read the clue. Second, add."), "First, read the clue. Second, add.");
  assert.equal(SC.scrubKidText("Math Level 2 (Grade 3)"), "");
});

test("gracefully handles empty, primitive, circular, and malformed inputs", () => {
  const SC = loadCoach();
  const badInputs = [
    undefined,
    null,
    42,
    "hello",
    true,
    [],
    {},
    { model: "nonexistent", errorTag: "made_up", steps: [] },
    { steps: [null, undefined, "", "   ", 123, {}, { label: "  ", text: "" }] },
    { model: "number_line", min: NaN, max: -Infinity, step: 0, jumps: "bad" },
    { model: "equal_groups", total: -10, groups: 0, remainder: NaN },
    { model: "place_value_regroup", a: "abc", b: null, op: "???" },
    { model: "bar_model", bars: "nope", total: { value: NaN } },
    { model: "extra_number_crossout", items: [null, {}, 7] }
  ];

  for (let i = 0; i < badInputs.length; i++) {
    const plan = SC.buildPlan(badInputs[i]);
    assert.ok(SC.MODELS.includes(plan.model), "case " + i + ": valid fallback model");
    assert.ok(plan.steps.length >= 1, "case " + i + ": at least one step");
    assert.equal(plan.saySteps.length, plan.steps.length, "case " + i + ": saySteps length match");
    assert.ok(plan.focusIndex >= 0 && plan.focusIndex < plan.steps.length, "case " + i + ": focusIndex in bounds");
    assertCleanSvg(SC.renderSVG(plan, plan.focusIndex), "malformed_" + i);
  }
});

test("keyboard navigation, boundaries, repeat, focus jump, and accessible >=44px controls work cleanly", () => {
  const SC = loadCoach();
  const spoken = [];
  const changes = [];
  const session = SC.createSession({
    model: "extra_number_crossout",
    errorTag: "extra_number",
    steps: [
      { label: "Read", text: "Find what the question asks." },
      { label: "Cross out", text: "Set aside the extra number.", tag: "extra_number" },
      { label: "Solve", text: "Combine the kept numbers." }
    ]
  }, {
    reduceMotion: true,
    highContrast: true,
    onSpeak: (t) => spoken.push(t),
    onChange: (st) => changes.push(st.currentStep)
  });

  let st = session.getState();
  assert.equal(st.currentStep, 0);
  assert.equal(st.isFirst, true);
  assert.equal(st.isLast, false);
  assert.equal(st.focusIndex, 1);
  assert.equal(st.reduceMotion, true);
  assert.equal(st.highContrast, true);

  // Previous at start clamps cleanly.
  st = session.prev();
  assert.equal(st.currentStep, 0);
  assert.equal(st.lastAction, "boundary_start");

  // Keyboard navigation.
  let prevented = 0;
  const ev = (key, targetTag) => ({
    key,
    target: targetTag ? { tagName: targetTag } : undefined,
    preventDefault: () => { prevented += 1; }
  });

  // Ignored inside text inputs and for unrelated keys.
  assert.equal(session.handleKey(ev("ArrowRight", "INPUT")).handled, false);
  assert.equal(session.handleKey(ev("Tab")).handled, false);
  assert.equal(session.getState().currentStep, 0);

  // Next via ArrowRight -> hits focus step.
  let res = session.handleKey(ev("ArrowRight"));
  assert.equal(res.handled, true);
  assert.equal(res.state.currentStep, 1);
  assert.equal(res.state.isFocusStep, true);

  // Repeat via 'r' keeps step and increments announceCount.
  const countBefore = res.state.announceCount;
  res = session.handleKey(ev("r"));
  assert.equal(res.handled, true);
  assert.equal(res.state.currentStep, 1);
  assert.equal(res.state.lastAction, "repeat");
  assert.equal(res.state.announceCount, countBefore + 1);

  // End / Next boundary clamp / Home / 'f' jumpToFocus / 'p' prev.
  res = session.handleKey(ev("End"));
  assert.equal(res.state.currentStep, 2);
  assert.equal(res.state.isLast, true);
  assert.equal(session.next().lastAction, "boundary_end");
  assert.equal(session.getState().currentStep, 2);

  res = session.handleKey(ev("Home"));
  assert.equal(res.state.currentStep, 0);
  res = session.handleKey(ev("f"));
  assert.equal(res.state.currentStep, 1);
  res = session.handleKey(ev("p"));
  assert.equal(res.state.currentStep, 0);
  assert.equal(session.goTo(NaN).currentStep, 0);
  assert.equal(session.goTo(99).currentStep, 2);
  assert.equal(session.goTo(-5).currentStep, 0);
  assert.ok(prevented >= 6);
  assert.ok(spoken.length >= 6);
  assert.ok(changes.length >= 6);

  // Accessible widget HTML checks.
  const html = SC.renderWidgetHTML(session.plan, session.getState());
  assert.ok(html.includes('role="region"'));
  assert.ok(html.includes('aria-live="polite"'));
  assert.ok(html.includes("is-reduce-motion") && html.includes("is-high-contrast"));
  assert.ok(html.includes('aria-label="Previous step"') && html.includes('aria-label="Repeat this step"') && html.includes('aria-label="Next step"'));
  assert.ok(html.includes('disabled aria-disabled="true"'), "Previous disabled on step 0");
  assert.ok(html.includes('aria-current="step"'));
  const targetMatches = [...html.matchAll(/min-width:44px;min-height:44px/g)];
  assert.ok(targetMatches.length >= 6, "all 3 controls and all step dots >= 44px");
});

test("startAtFocus option and mount() lifecycle work with a mock DOM container", () => {
  const SC = loadCoach();
  const listeners = new Map();
  const container = {
    innerHTML: "",
    addEventListener: (k, fn) => listeners.set(k, fn),
    removeEventListener: (k) => listeners.delete(k)
  };
  const spoken = [];
  const widget = SC.mount(container, {
    model: "bar_model",
    errorTag: "missed_step",
    steps: [
      { label: "First part", text: "Find first part." },
      { label: "Second part", text: "Find second part.", tag: "missed_step" },
      { label: "Check", text: "Read question." }
    ]
  }, {
    startAtFocus: true,
    reduceMotion: true,
    speak: (t) => spoken.push(t)
  });

  assert.equal(widget.session.getState().currentStep, 1);
  assert.ok(container.innerHTML.includes("Step 2 of 3"));

  // Simulate button click (Next) and keydown (Repeat).
  listeners.get("click")({
    target: {
      closest: () => ({
        disabled: false,
        getAttribute: (n) => (n === "data-sc-action" ? "next" : null)
      })
    }
  });
  assert.ok(container.innerHTML.includes("Step 3 of 3"));
  listeners.get("keydown")({ key: "r", preventDefault() {} });
  assert.equal(spoken.length, 2);

  // Update & destroy.
  widget.update({ model: "generic_steps", title: "New plan" });
  assert.ok(container.innerHTML.includes("New plan"));
  widget.destroy();
  assert.equal(container.innerHTML, "");
  assert.equal(listeners.size, 0);
});

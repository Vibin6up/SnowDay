import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { h } from "../teach/js/vendor/preact.js";
import {
  ALLOWED_CURRENCY_MODES,
  ALLOWED_LAYOUTS,
  ALLOWED_QUESTION_VOICE,
  ALLOWED_ROAM_LIMITS,
  DEFAULT_CALM_SETTINGS,
  FALLBACK_JOIN_ORIGIN,
  PRESETS,
  QuickSetupWizard,
  STEPS,
  buildClassPayload,
  checklistItems,
  createInitialWizardState,
  validateWizardState,
} from "../teach/js/quick_setup.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WIZARD_SRC = fs.readFileSync(path.join(ROOT, "teach/js/quick_setup.js"), "utf8");

const SERVER_SETTING_KEYS = new Set([
  "appearance_grade",
  "q_grade_math",
  "q_grade_ela",
  "questionVoice",
  "readAloud",
  "cocoaBuild",
  "currencyMode",
  "quietStart",
  "calmMode",
  "untimed",
  "secondTry",
  "roamLimit",
]);

test("PRESETS provides all 4 immutable grade and reading profile bundles with valid defaults", () => {
  assert.equal(PRESETS.length, 4);
  assert.deepEqual(
    PRESETS.map((p) => p.id),
    ["k1", "g2", "g3", "g45"],
  );
  assert.equal(Object.isFrozen(PRESETS), true);

  for (const preset of PRESETS) {
    assert.equal(Object.isFrozen(preset), true);
    assert.equal(Object.isFrozen(preset.defaults), true);
    assert.ok(preset.label.length > 0);
    assert.ok(preset.description.length > 0);
    assert.ok(Number.isInteger(preset.defaults.appearance_grade) && preset.defaults.appearance_grade >= 1 && preset.defaults.appearance_grade <= 5);
    assert.ok(Number.isInteger(preset.defaults.q_grade_math) && preset.defaults.q_grade_math >= 0 && preset.defaults.q_grade_math <= 5);
    assert.ok(Number.isInteger(preset.defaults.q_grade_ela) && preset.defaults.q_grade_ela >= 0 && preset.defaults.q_grade_ela <= 5);
    assert.ok(ALLOWED_QUESTION_VOICE.includes(preset.defaults.questionVoice));
    assert.equal(typeof preset.defaults.readAloud, "boolean");
    assert.equal(typeof preset.defaults.cocoaBuild, "boolean");
    assert.ok(ALLOWED_CURRENCY_MODES.includes(preset.defaults.currencyMode));
  }

  const byId = Object.fromEntries(PRESETS.map((p) => [p.id, p.defaults]));
  assert.deepEqual(
    { questionVoice: byId.k1.questionVoice, readAloud: byId.k1.readAloud, cocoaBuild: byId.k1.cocoaBuild, currencyMode: byId.k1.currencyMode, qMath: byId.k1.q_grade_math, qEla: byId.k1.q_grade_ela },
    { questionVoice: "auto", readAloud: true, cocoaBuild: true, currencyMode: "small", qMath: 0, qEla: 0 },
  );
  assert.deepEqual(
    { questionVoice: byId.g2.questionVoice, readAloud: byId.g2.readAloud, cocoaBuild: byId.g2.cocoaBuild, currencyMode: byId.g2.currencyMode },
    { questionVoice: "auto", readAloud: true, cocoaBuild: true, currencyMode: "small" },
  );
  assert.deepEqual(
    { questionVoice: byId.g3.questionVoice, readAloud: byId.g3.readAloud, cocoaBuild: byId.g3.cocoaBuild, currencyMode: byId.g3.currencyMode },
    { questionVoice: "tap", readAloud: true, cocoaBuild: true, currencyMode: "big" },
  );
  assert.deepEqual(
    { questionVoice: byId.g45.questionVoice, readAloud: byId.g45.readAloud, cocoaBuild: byId.g45.cocoaBuild, currencyMode: byId.g45.currencyMode },
    { questionVoice: "tap", readAloud: false, cocoaBuild: false, currencyMode: "dollars" },
  );
});

test("buildClassPayload generates safe server-aligned payloads and leaves neighborhoods flag off", () => {
  for (const preset of PRESETS) {
    const payload = buildClassPayload({ presetId: preset.id });
    assert.equal(payload.presetId, preset.id);
    assert.equal(payload.flags.neighborhoods, "off");
    assert.equal(payload.meta.neighborhoodsTouched, false);
    assert.equal(payload.meta.projectorSafe, true);
    assert.equal(payload.layout.layout_idx, 0);
    assert.equal(payload.layout.rotating, true);

    assert.deepEqual(Object.keys(payload.settings).sort(), [...SERVER_SETTING_KEYS].sort());
    assert.equal("layout_idx" in payload.settings, false);
    assert.equal("neighborhoods" in payload.settings, false);

    assert.equal(payload.settings.quietStart, DEFAULT_CALM_SETTINGS.quietStart);
    assert.equal(payload.settings.calmMode, DEFAULT_CALM_SETTINGS.calmMode);
    assert.equal(payload.settings.untimed, DEFAULT_CALM_SETTINGS.untimed);
    assert.equal(payload.settings.secondTry, DEFAULT_CALM_SETTINGS.secondTry);
    assert.equal(payload.settings.roamLimit, DEFAULT_CALM_SETTINGS.roamLimit);
  }

  const custom = buildClassPayload({
    presetId: "g45",
    grade: 5,
    q_grade_math: 5,
    q_grade_ela: 4,
    questionVoice: "auto",
    readAloud: true,
    cocoaBuild: false,
    currencyMode: "dollars",
    quietStart: true,
    calmMode: true,
    untimed: true,
    secondTry: false,
    roamLimit: 300,
    layout_idx: 2,
    rotating: false,
    neighborhoods: "off",
    skippedSteps: [3, 2, 2, 99, 0],
  });

  assert.equal(custom.grade, 5);
  assert.equal(custom.settings.appearance_grade, 5);
  assert.equal(custom.settings.q_grade_math, 5);
  assert.equal(custom.settings.q_grade_ela, 4);
  assert.equal(custom.settings.quietStart, true);
  assert.equal(custom.settings.calmMode, true);
  assert.equal(custom.settings.untimed, true);
  assert.equal(custom.settings.secondTry, false);
  assert.equal(custom.settings.roamLimit, 300);
  assert.deepEqual(custom.layout, { layout_idx: 2, rotating: false });
  assert.equal(custom.flags.neighborhoods, "off");
  assert.deepEqual(custom.meta.skippedSteps, [2, 3]);
  assert.equal(custom.meta.warnings.length, 2);
});

test("buildClassPayload throws when invalid state or neighborhoods toggle is supplied", () => {
  assert.throws(() => buildClassPayload({}), /preset/i);
  assert.throws(
    () => buildClassPayload({ presetId: "k1", neighborhoods: "live" }),
    (err) => err.errors && typeof err.errors.neighborhoods === "string",
  );
  assert.throws(
    () => buildClassPayload({ presetId: "k1", layout_idx: 3 }),
    (err) => err.errors && typeof err.errors.layout_idx === "string",
  );
  assert.throws(
    () => buildClassPayload({ presetId: "k1", roamLimit: "180" }),
    (err) => err.errors && typeof err.errors.roamLimit === "string",
  );
});

test("checklistItems covers all 4 first-day checks with state tracking and safe fallback link", () => {
  const initial = checklistItems();
  assert.deepEqual(
    initial.map((item) => item.id),
    ["print_cards", "test_chromebook", "projector_safe", "copy_link"],
  );
  assert.ok(initial.every((item) => item.done === false && item.required === true && item.label.length > 0 && item.detail.length > 0));
  const copy = initial.find((item) => item.id === "copy_link");
  assert.equal(copy.url, `${FALLBACK_JOIN_ORIGIN}/`);

  const updated = checklistItems({
    untimed: true,
    classCode: "SNOW42",
    joinOrigin: "https://class.example",
    checklist: { print_cards: true, projector_safe: true },
  });
  assert.equal(updated[0].done, true);
  assert.equal(updated[1].done, false);
  assert.equal(updated[2].done, true);
  assert.match(updated[2].detail, /support setting/i);
  assert.equal(updated[3].url, "https://class.example/?join=SNOW42");
});

test("validateWizardState guards every field strictly and emits non-blocking warnings", () => {
  assert.equal(validateWizardState(createInitialWizardState()).valid, true);
  // Passing only { grade } (as setup.js does) infers the matching preset and preserves grade question levels.
  const g4 = createInitialWizardState({ grade: 4 });
  assert.equal(g4.presetId, "g45");
  assert.equal(g4.grade, 4);
  assert.equal(g4.q_grade_math, 4);
  assert.equal(g4.q_grade_ela, 4);
  assert.match(WIZARD_SRC, /Maple Crescent/);
  assert.match(WIZARD_SRC, /Pine Loop/);
  assert.match(WIZARD_SRC, /Aurora Lane/);
  assert.equal(validateWizardState(null).valid, false);
  assert.equal(validateWizardState([]).valid, false);
  assert.equal(validateWizardState({ presetId: "unknown" }).valid, false);

  const badCases = [
    [{ presetId: "k1", step: 0 }, "step"],
    [{ presetId: "k1", step: 5 }, "step"],
    [{ presetId: "k1", grade: 0 }, "grade"],
    [{ presetId: "k1", grade: 6 }, "grade"],
    [{ presetId: "k1", grade: "2" }, "grade"],
    [{ presetId: "k1", q_grade_math: -1 }, "q_grade_math"],
    [{ presetId: "k1", q_grade_ela: 6 }, "q_grade_ela"],
    [{ presetId: "k1", questionVoice: "shout" }, "questionVoice"],
    [{ presetId: "k1", currencyMode: "gold" }, "currencyMode"],
    [{ presetId: "k1", readAloud: "yes" }, "readAloud"],
    [{ presetId: "k1", cocoaBuild: 1 }, "cocoaBuild"],
    [{ presetId: "k1", quietStart: 0 }, "quietStart"],
    [{ presetId: "k1", calmMode: "on" }, "calmMode"],
    [{ presetId: "k1", untimed: "true" }, "untimed"],
    [{ presetId: "k1", secondTry: null }, "secondTry"],
    [{ presetId: "k1", rotating: "yes" }, "rotating"],
    [{ presetId: "k1", roamLimit: 999 }, "roamLimit"],
    [{ presetId: "k1", roamLimit: "180" }, "roamLimit"],
    [{ presetId: "k1", layout_idx: -1 }, "layout_idx"],
    [{ presetId: "k1", layout_idx: 3 }, "layout_idx"],
    [{ presetId: "k1", layout_idx: 1.5 }, "layout_idx"],
    [{ presetId: "k1", layout_idx: "0" }, "layout_idx"],
    [{ presetId: "k1", neighborhoods: "saved" }, "neighborhoods"],
    [{ presetId: "k1", neighborhoods: "live" }, "neighborhoods"],
    [{ presetId: "k1", neighborhoods: true }, "neighborhoods"],
    [{ presetId: "k1", classCode: "bad code!" }, "classCode"],
    [{ presetId: "k1", joinOrigin: "javascript:alert(1)" }, "joinOrigin"],
    [{ presetId: "k1", joinOrigin: "https://acct" + "@school.example" }, "joinOrigin"],
    [{ presetId: "k1", joinOrigin: "https://school.example/extra/path" }, "joinOrigin"],
  ];

  for (const [input, field] of badCases) {
    const res = validateWizardState(input);
    assert.equal(res.valid, false, `expected invalid for ${field}`);
    assert.ok(typeof res.errors[field] === "string", `expected error message on ${field}`);
  }

  for (const roamLimit of ALLOWED_ROAM_LIMITS) {
    assert.equal(validateWizardState({ presetId: "k1", roamLimit }).valid, true);
  }
  for (const layout_idx of ALLOWED_LAYOUTS) {
    assert.equal(validateWizardState({ presetId: "k1", layout_idx }).valid, true);
  }

  const warned = validateWizardState({ presetId: "k1", untimed: true, quietStart: true, readAloud: true });
  assert.equal(warned.valid, true);
  assert.deepEqual(
    warned.warnings.map((w) => w.field),
    ["untimed", "quietStart"],
  );
});

test("QuickSetupWizard component export and 4-step ARIA structure are valid", () => {
  assert.equal(STEPS.length, 4);
  assert.equal(typeof QuickSetupWizard, "function");
  const vnode = h(QuickSetupWizard, { classCode: "TEST12", joinOrigin: "https://snowday.example" });
  assert.equal(vnode.type, QuickSetupWizard);
  assert.match(WIZARD_SRC, /aria-current=/);
  assert.match(WIZARD_SRC, /role="radiogroup"/);
  assert.match(WIZARD_SRC, /minHeight:\s*"44px"/);
  assert.match(WIZARD_SRC, /Back<\/button>/);
  assert.match(WIZARD_SRC, /Skip<\/button>/);
  assert.match(WIZARD_SRC, /Finish setup/);
});

test("zero PII, zero secret strings, zero real domains, and no browser storage in quick_setup.js", () => {
  assert.doesNotMatch(WIZARD_SRC, /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  assert.doesNotMatch(WIZARD_SRC, /\b(?:sk-[A-Za-z0-9]{16,}|AIza[0-9A-Za-z_-]{20,}|ghp_[0-9A-Za-z]{20,}|AKIA[0-9A-Z]{16})\b/);
  assert.doesNotMatch(WIZARD_SRC, /\bBearer\s+[A-Za-z0-9._-]{10,}/i);
  assert.doesNotMatch(WIZARD_SRC, /\b(?:localStorage|sessionStorage|innerHTML|dangerouslySetInnerHTML)\b/);

  const urls = (WIZARD_SRC.match(/https?:\/\/[^\s"'`)>,;]+/gi) || [])
    .map((u) => u.replace(/\.+$/, ""))
    .filter((u) => !/^https?:\/\/$/i.test(u));
  assert.ok(urls.length >= 1, "expected fallback .example origin URL");
  for (const url of urls) {
    const parsed = new URL(url);
    assert.ok(parsed.hostname.endsWith(".example"), `unexpected non-.example domain: ${parsed.hostname}`);
  }
});

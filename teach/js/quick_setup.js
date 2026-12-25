/* Two-minute First-Day Class Setup Wizard (Wave 6 #28).
   Pure helpers + Preact/htm component matching teach/js/ conventions.
   No browser storage, no PII, no real domains (*.example fallback only),
   and shared neighborhoods stay "off" until enabled at site/pilot level. */
import { h } from "./vendor/preact.js";
import { useState } from "./vendor/hooks.js";
import htm from "./vendor/htm.js";

const html = htm.bind(h);

const freezeDeep = (value) => {
  if (!value || typeof value !== "object") return value;
  for (const key of Object.keys(value)) freezeDeep(value[key]);
  return Object.freeze(value);
};

export const ALLOWED_QUESTION_VOICE = Object.freeze(["auto", "tap"]);
export const ALLOWED_CURRENCY_MODES = Object.freeze(["auto", "small", "big", "dollars"]);
export const ALLOWED_ROAM_LIMITS = Object.freeze([0, 120, 180, 300, 480]);
export const ALLOWED_LAYOUTS = Object.freeze([0, 1, 2]);
export const FALLBACK_JOIN_ORIGIN = "https://snowday.example";

export const STEPS = freezeDeep([
  { id: 1, key: "profile", title: "Grade & Reading Profile", shortLabel: "Grade & Reading" },
  { id: 2, key: "calm", title: "Calm & Accessibility Defaults", shortLabel: "Calm & Access" },
  { id: 3, key: "layout", title: "Neighborhood Layout & Style", shortLabel: "Layout & Style" },
  { id: 4, key: "checklist", title: "First-Day Checklist", shortLabel: "First-Day Check" },
]);

export const LAYOUT_STYLES = freezeDeep([
  {
    idx: 0,
    name: "Maple Crescent",
    description: "Curved village lane with cozy staggered cottages and clear paths.",
  },
  {
    idx: 1,
    name: "Pine Loop",
    description: "Compact loop with porches angled toward the central square.",
  },
  {
    idx: 2,
    name: "Aurora Lane",
    description: "Hillside street layout with wide sightlines between houses.",
  },
]);

export const DEFAULT_CALM_SETTINGS = freezeDeep({
  quietStart: false,
  calmMode: false,
  untimed: false,
  secondTry: true,
  roamLimit: 180,
});

export const PRESETS = freezeDeep([
  {
    id: "k1",
    label: "K–1 Picture Readers",
    shortLabel: "K–1",
    grades: [1],
    description: "Spoken picture questions, hands-on cocoa models, and small coin numbers.",
    defaults: {
      appearance_grade: 1,
      q_grade_math: 0,
      q_grade_ela: 0,
      questionVoice: "auto",
      readAloud: true,
      cocoaBuild: true,
      currencyMode: "small",
    },
  },
  {
    id: "g2",
    label: "Grade 2 Bridge",
    shortLabel: "Grade 2",
    grades: [2],
    description: "Read-aloud support for growing readers, hands-on cocoa models, and small coin numbers.",
    defaults: {
      appearance_grade: 2,
      q_grade_math: 2,
      q_grade_ela: 2,
      questionVoice: "auto",
      readAloud: true,
      cocoaBuild: true,
      currencyMode: "small",
    },
  },
  {
    id: "g3",
    label: "Grade 3 Explorers",
    shortLabel: "Grade 3",
    grades: [3],
    description: "Tap-to-hear audio for shared rooms, visual cocoa models, and larger coin numbers.",
    defaults: {
      appearance_grade: 3,
      q_grade_math: 3,
      q_grade_ela: 3,
      questionVoice: "tap",
      readAloud: true,
      cocoaBuild: true,
      currencyMode: "big",
    },
  },
  {
    id: "g45",
    label: "Grades 4–5 Fluent",
    shortLabel: "Grades 4–5",
    grades: [4, 5],
    description: "Independent reading with tap-to-hear available, quick mug-pick play, and dollar amounts.",
    defaults: {
      appearance_grade: 4,
      q_grade_math: 4,
      q_grade_ela: 4,
      questionVoice: "tap",
      readAloud: false,
      cocoaBuild: false,
      currencyMode: "dollars",
    },
  },
]);

const PRESET_MAP = Object.freeze(Object.fromEntries(PRESETS.map((p) => [p.id, p])));
const CLASS_CODE_RE = /^[A-Z0-9]{4,12}$/i;
const SAFE_ORIGIN_RE = /^https?:\/\/[^/@\s]+$/i;
const TAP_STYLE = Object.freeze({ minHeight: "44px", minWidth: "44px" });
const ROAM_LABELS = Object.freeze({
  0: "Off",
  120: "2 min",
  180: "3 min",
  300: "5 min",
  480: "8 min",
});
const CURRENCY_LABELS = Object.freeze({
  auto: "Automatic",
  small: "Small numbers",
  big: "Big numbers",
  dollars: "Dollars",
});

const getPreset = (presetId) => (typeof presetId === "string" ? PRESET_MAP[presetId] || null : null);
const isIntIn = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

function safeOrigin(origin) {
  if (typeof origin === "string" && SAFE_ORIGIN_RE.test(origin.trim())) {
    try {
      const parsed = new URL(origin.trim());
      if (parsed.protocol === "http:" || parsed.protocol === "https:") return parsed.origin;
    } catch {
      return FALLBACK_JOIN_ORIGIN;
    }
  }
  return FALLBACK_JOIN_ORIGIN;
}

function defaultRuntimeOrigin() {
  if (typeof location !== "undefined" && location && typeof location.origin === "string" && location.origin !== "null") {
    return safeOrigin(location.origin);
  }
  return FALLBACK_JOIN_ORIGIN;
}

function formatJoinUrl(origin, classCode) {
  const base = safeOrigin(origin);
  const code = typeof classCode === "string" ? classCode.trim().toUpperCase() : "";
  return code && CLASS_CODE_RE.test(code) ? `${base}/?join=${encodeURIComponent(code)}` : `${base}/`;
}

function normalizeSkipped(skippedSteps) {
  if (!Array.isArray(skippedSteps)) return [];
  const seen = new Set();
  for (const s of skippedSteps) {
    if (isIntIn(s, 1, STEPS.length)) seen.add(s);
  }
  return [...seen].sort((a, b) => a - b);
}

function presetForGrade(grade) {
  if (!isIntIn(grade, 1, 5)) return PRESETS[0];
  if (grade === 1) return PRESET_MAP.k1;
  if (grade === 2) return PRESET_MAP.g2;
  if (grade === 3) return PRESET_MAP.g3;
  return PRESET_MAP.g45;
}

/** Initial state for the 4-step wizard, safe to pass directly into helpers or QuickSetupWizard. */
export function createInitialWizardState(overrides = {}) {
  const preset = getPreset(overrides.presetId) || presetForGrade(overrides.grade);
  const inferGrade = !overrides.presetId && isIntIn(overrides.grade, 1, 5);
  const base = {
    step: 1,
    presetId: preset.id,
    grade: inferGrade ? overrides.grade : preset.defaults.appearance_grade,
    q_grade_math: inferGrade ? overrides.grade : preset.defaults.q_grade_math,
    q_grade_ela: inferGrade ? overrides.grade : preset.defaults.q_grade_ela,
    questionVoice: preset.defaults.questionVoice,
    readAloud: preset.defaults.readAloud,
    cocoaBuild: preset.defaults.cocoaBuild,
    currencyMode: preset.defaults.currencyMode,
    quietStart: DEFAULT_CALM_SETTINGS.quietStart,
    calmMode: DEFAULT_CALM_SETTINGS.calmMode,
    untimed: DEFAULT_CALM_SETTINGS.untimed,
    secondTry: DEFAULT_CALM_SETTINGS.secondTry,
    roamLimit: DEFAULT_CALM_SETTINGS.roamLimit,
    layout_idx: 0,
    rotating: true,
    neighborhoods: "off",
    checklist: {
      print_cards: false,
      test_chromebook: false,
      projector_safe: false,
      copy_link: false,
    },
    skippedSteps: [],
  };
  return {
    ...base,
    ...overrides,
    presetId: preset.id,
    neighborhoods: overrides.neighborhoods !== undefined ? overrides.neighborhoods : "off",
    checklist: { ...base.checklist, ...(overrides.checklist && typeof overrides.checklist === "object" ? overrides.checklist : {}) },
    skippedSteps: normalizeSkipped(overrides.skippedSteps),
  };
}

/**
 * Validates wizard state strictly against Snow Day's class setting rules.
 * Keeps `neighborhoods` locked to "off" so the wizard cannot enable pilot flags.
 */
export function validateWizardState(state) {
  const errors = {};
  const warnings = [];
  if (!state || typeof state !== "object" || Array.isArray(state)) {
    return { valid: false, errors: { state: "Wizard state must be an object." }, warnings };
  }

  const preset = getPreset(state.presetId);
  if (!preset) {
    errors.presetId = `Choose a reading profile preset (${PRESETS.map((p) => p.id).join(", ")}).`;
  }

  if (state.step !== undefined && !isIntIn(state.step, 1, STEPS.length)) {
    errors.step = `Step must be a whole number from 1 to ${STEPS.length}.`;
  }
  if (state.grade !== undefined && !isIntIn(state.grade, 1, 5)) {
    errors.grade = "Grade must be a whole number from 1 to 5.";
  }
  if (state.q_grade_math !== undefined && !isIntIn(state.q_grade_math, 0, 5)) {
    errors.q_grade_math = "Math question level must be a whole number from 0 (K) to 5.";
  }
  if (state.q_grade_ela !== undefined && !isIntIn(state.q_grade_ela, 0, 5)) {
    errors.q_grade_ela = "Reading question level must be a whole number from 0 (K) to 5.";
  }
  if (state.questionVoice !== undefined && !ALLOWED_QUESTION_VOICE.includes(state.questionVoice)) {
    errors.questionVoice = "Spoken questions must be \"auto\" or \"tap\".";
  }
  if (state.currencyMode !== undefined && !ALLOWED_CURRENCY_MODES.includes(state.currencyMode)) {
    errors.currencyMode = "Coins display must be auto, small, big, or dollars.";
  }
  for (const key of ["readAloud", "cocoaBuild", "quietStart", "calmMode", "untimed", "secondTry", "rotating"]) {
    if (state[key] !== undefined && typeof state[key] !== "boolean") {
      errors[key] = `${key} must be true or false.`;
    }
  }
  if (state.roamLimit !== undefined && !ALLOWED_ROAM_LIMITS.includes(state.roamLimit)) {
    errors.roamLimit = `Brain Boost timer must be one of ${ALLOWED_ROAM_LIMITS.join(", ")} seconds.`;
  }
  if (state.layout_idx !== undefined && !ALLOWED_LAYOUTS.includes(state.layout_idx)) {
    errors.layout_idx = "Layout style must be 0, 1, or 2.";
  }
  if (state.neighborhoods !== undefined && state.neighborhoods !== "off") {
    errors.neighborhoods = "Shared neighborhoods stay \"off\" during quick setup until enabled by the site owner.";
  }
  if (state.classCode !== undefined && state.classCode !== "") {
    if (typeof state.classCode !== "string" || !CLASS_CODE_RE.test(state.classCode.trim())) {
      errors.classCode = "Class code must be 4 to 12 letters or numbers.";
    }
  }
  if (state.joinOrigin !== undefined && state.joinOrigin !== "") {
    if (typeof state.joinOrigin !== "string" || !SAFE_ORIGIN_RE.test(state.joinOrigin.trim())) {
      errors.joinOrigin = "Join origin must be an http:// or https:// host without credentials.";
    } else {
      try {
        const parsed = new URL(state.joinOrigin.trim());
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          errors.joinOrigin = "Join origin must use http or https.";
        }
      } catch {
        errors.joinOrigin = "Join origin must be a valid URL origin.";
      }
    }
  }

  const effectiveUntimed = state.untimed !== undefined ? state.untimed : DEFAULT_CALM_SETTINGS.untimed;
  const effectiveQuiet = state.quietStart !== undefined ? state.quietStart : DEFAULT_CALM_SETTINGS.quietStart;
  const effectiveReadAloud = state.readAloud !== undefined ? state.readAloud : (preset ? preset.defaults.readAloud : true);

  if (effectiveUntimed === true) {
    warnings.push({
      field: "untimed",
      message: "More time is a support setting. Close the supports panel before projecting.",
    });
  }
  if (effectiveReadAloud === true && effectiveQuiet === true) {
    warnings.push({
      field: "quietStart",
      message: "Start quiet is on, so spoken questions wait until a student taps the speaker.",
    });
  }

  return { valid: Object.keys(errors).length === 0, errors, warnings };
}

/**
 * Returns the 4 First-Day Checklist items with completion status derived from state.
 */
export function checklistItems(state = {}) {
  const safeState = state && typeof state === "object" ? state : {};
  const doneMap = safeState.checklist && typeof safeState.checklist === "object" ? safeState.checklist : {};
  const untimedOn = safeState.untimed === true;
  const joinUrl = formatJoinUrl(safeState.joinOrigin, safeState.classCode);

  return [
    {
      id: "print_cards",
      label: "Print login cards",
      detail: "Print picture cards or sign-in slips and place them where students can grab one.",
      actionLabel: "Print cards",
      done: doneMap.print_cards === true,
      required: true,
    },
    {
      id: "test_chromebook",
      label: "Test 1 Chromebook",
      detail: "Open the game on one student device to check loading speed, sign-in, and headphones.",
      actionLabel: "Mark tested",
      done: doneMap.test_chromebook === true,
      required: true,
    },
    {
      id: "projector_safe",
      label: "Projector-safe toggle check",
      detail: untimedOn
        ? "More time is enabled (a support setting). Confirm private question-level and support panels are closed before projecting."
        : "Confirm private question-level and support panels are closed before putting the screen on the projector.",
      actionLabel: "Confirm closed",
      done: doneMap.projector_safe === true,
      required: true,
    },
    {
      id: "copy_link",
      label: "Copy class link",
      detail: `Share ${joinUrl} on your class page or bookmark bar (contains no student info).`,
      actionLabel: "Copy link",
      done: doneMap.copy_link === true,
      required: true,
      url: joinUrl,
    },
  ];
}

/**
 * Builds a validated class-setup payload.
 * `payload.settings` contains only teacher-writable server settings from server/config/settings.php.
 * `payload.layout` stays separate, and `payload.flags.neighborhoods` always remains "off".
 */
export function buildClassPayload(state) {
  const check = validateWizardState(state);
  if (!check.valid) {
    const first = Object.values(check.errors)[0] || "Invalid wizard state.";
    const err = new Error(first);
    err.errors = check.errors;
    throw err;
  }

  const preset = PRESET_MAP[state.presetId];
  const grade = state.grade !== undefined ? state.grade : preset.defaults.appearance_grade;
  const qMath = state.q_grade_math !== undefined ? state.q_grade_math : preset.defaults.q_grade_math;
  const qEla = state.q_grade_ela !== undefined ? state.q_grade_ela : preset.defaults.q_grade_ela;
  const settings = {
    appearance_grade: grade,
    q_grade_math: qMath,
    q_grade_ela: qEla,
    questionVoice: state.questionVoice !== undefined ? state.questionVoice : preset.defaults.questionVoice,
    readAloud: state.readAloud !== undefined ? state.readAloud : preset.defaults.readAloud,
    cocoaBuild: state.cocoaBuild !== undefined ? state.cocoaBuild : preset.defaults.cocoaBuild,
    currencyMode: state.currencyMode !== undefined ? state.currencyMode : preset.defaults.currencyMode,
    quietStart: state.quietStart !== undefined ? state.quietStart : DEFAULT_CALM_SETTINGS.quietStart,
    calmMode: state.calmMode !== undefined ? state.calmMode : DEFAULT_CALM_SETTINGS.calmMode,
    untimed: state.untimed !== undefined ? state.untimed : DEFAULT_CALM_SETTINGS.untimed,
    secondTry: state.secondTry !== undefined ? state.secondTry : DEFAULT_CALM_SETTINGS.secondTry,
    roamLimit: state.roamLimit !== undefined ? state.roamLimit : DEFAULT_CALM_SETTINGS.roamLimit,
  };
  const layoutIdx = state.layout_idx !== undefined ? state.layout_idx : 0;
  const rotating = state.rotating !== undefined ? state.rotating : true;
  const checklist = checklistItems(state);
  const skippedSteps = normalizeSkipped(state.skippedSteps);

  return {
    presetId: preset.id,
    grade,
    settings,
    layout: {
      layout_idx: layoutIdx,
      rotating,
    },
    flags: {
      neighborhoods: "off",
    },
    checklist,
    meta: {
      skippedSteps,
      neighborhoodsTouched: false,
      projectorSafe: true,
      warnings: check.warnings,
    },
  };
}

function StepIcon({ done, num }) {
  if (!done) return html`<b>${num}</b>`;
  return html`<b><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5 10 17.5 19.5 7" /></svg></b>`;
}

function SwitchRow({ id, label, hint, checked, onChange }) {
  return html`<div class="set-row">
    <div class="set-text">
      <label class="set-name" for=${id}>${label}</label>
      <p class="hint" id=${id + "-hint"}>${hint}</p>
    </div>
    <div class="set-do">
      <label class="switch" style=${TAP_STYLE}>
        <input id=${id} type="checkbox" role="switch" checked=${checked} aria-describedby=${id + "-hint"} onChange=${(e) => onChange(e.currentTarget.checked)} />
        <i aria-hidden="true"></i>
        <span aria-hidden="true">${checked ? "On" : "Off"}</span>
      </label>
    </div>
  </div>`;
}

function PickRow({ label, hint, id, options, value, onPick }) {
  return html`<div class="set-row">
    <div class="set-text">
      <p class="set-name" id=${id}>${label}</p>
      <p class="hint" id=${id + "-hint"}>${hint}</p>
    </div>
    <div class="set-do">
      <div class="pick" role="radiogroup" aria-labelledby=${id} aria-describedby=${id + "-hint"}>
        ${options.map(([val, text]) => html`<label key=${String(val)} class=${val === value ? "on" : ""} style=${TAP_STYLE}>
          <input type="radio" name=${id} checked=${val === value} onChange=${() => onPick(val)} />
          <span>${text}</span>
        </label>`)}
      </div>
    </div>
  </div>`;
}

/**
 * Four-step First-Day Class Setup Wizard component (Preact + htm).
 * Reuses existing teach/css/teach.css & panels.css classes with explicit >=44px targets.
 */
export function QuickSetupWizard({ initialState, classCode = "", joinOrigin, onComplete, onSkip, onCopyLink, onPrintCards }) {
  const resolvedOrigin = joinOrigin || (initialState && initialState.joinOrigin) || defaultRuntimeOrigin();
  const [state, setState] = useState(() => createInitialWizardState({
    ...initialState,
    classCode: classCode || (initialState && initialState.classCode) || "",
    joinOrigin: resolvedOrigin,
  }));
  const [copyNote, setCopyNote] = useState("");
  const [errorNote, setErrorNote] = useState("");

  const currentStep = STEPS.find((s) => s.id === state.step) || STEPS[0];
  const preset = PRESET_MAP[state.presetId] || PRESETS[0];
  const check = validateWizardState(state);
  const items = checklistItems({ ...state, classCode: state.classCode || classCode, joinOrigin: resolvedOrigin });

  const patch = (part) => {
    setErrorNote("");
    setState((prev) => ({ ...prev, ...part }));
  };

  const applyPreset = (id) => {
    const next = PRESET_MAP[id];
    if (!next) return;
    patch({
      presetId: next.id,
      grade: next.defaults.appearance_grade,
      q_grade_math: next.defaults.q_grade_math,
      q_grade_ela: next.defaults.q_grade_ela,
      questionVoice: next.defaults.questionVoice,
      readAloud: next.defaults.readAloud,
      cocoaBuild: next.defaults.cocoaBuild,
      currencyMode: next.defaults.currencyMode,
    });
  };

  const toggleCheck = (id, checked) => {
    setState((prev) => ({ ...prev, checklist: { ...prev.checklist, [id]: checked } }));
  };

  const goBack = () => {
    if (state.step <= 1) return;
    patch({ step: state.step - 1 });
  };

  const finish = (nextState = state) => {
    try {
      const payload = buildClassPayload(nextState);
      setErrorNote("");
      if (onComplete) onComplete(payload);
    } catch (err) {
      setErrorNote(err.message || "Check the highlighted choices and try again.");
    }
  };

  const goNext = () => {
    if (!check.valid) {
      setErrorNote(Object.values(check.errors)[0] || "Check the choices before continuing.");
      return;
    }
    if (state.step < STEPS.length) {
      patch({ step: state.step + 1 });
      return;
    }
    finish();
  };

  const skipStep = () => {
    const skippedSteps = normalizeSkipped([...state.skippedSteps, state.step]);
    const nextState = { ...state, skippedSteps };
    if (state.step < STEPS.length) {
      setState({ ...nextState, step: state.step + 1 });
      if (onSkip) onSkip(state.step, nextState);
      return;
    }
    setState(nextState);
    if (onSkip) onSkip(state.step, nextState);
    else finish(nextState);
  };

  const handleCopy = async (url) => {
    try {
      if (onCopyLink) {
        await onCopyLink(url);
      } else if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        setCopyNote("Could not copy automatically. Select the link and copy it by hand.");
        return;
      }
      toggleCheck("copy_link", true);
      setCopyNote("Class link copied.");
    } catch {
      setCopyNote("Could not copy automatically. Select the link and copy it by hand.");
    }
  };

  const handleChecklistAction = (item) => {
    if (item.id === "copy_link") {
      handleCopy(item.url);
      return;
    }
    if (item.id === "print_cards" && onPrintCards) {
      onPrintCards();
    }
    toggleCheck(item.id, true);
  };

  const selectedLayout = LAYOUT_STYLES[state.layout_idx] || LAYOUT_STYLES[0];

  return html`<section class="card roomy quick-setup" aria-label="First-Day Class Setup Wizard">
    <p class="hint" role="status" aria-live="polite">Step ${currentStep.id} of ${STEPS.length}: ${currentStep.title}</p>
    <ol class="steps" aria-label="Setup steps">
      ${STEPS.map((s) => html`<li key=${s.id} class=${s.id < state.step ? "done" : s.id === state.step ? "now" : ""} aria-current=${s.id === state.step ? "step" : null}>
        <${StepIcon} done=${s.id < state.step} num=${s.id} />
        <span>${s.shortLabel}</span>
      </li>`)}
    </ol>

    <h1>${currentStep.title}</h1>

    ${state.step === 1 && html`<div class="qs-step" aria-label="Step 1: Grade and reading profile">
      <p class="hint">Pick a starting bundle. You can fine-tune any setting right below or change it per student later.</p>
      <div class="choices left" role="radiogroup" aria-label="Grade and reading profile presets">
        ${PRESETS.map((p) => html`<label key=${p.id} class=${"choice" + (state.presetId === p.id ? " on" : "")} style=${TAP_STYLE}>
          <input type="radio" name="qs-preset" checked=${state.presetId === p.id} onChange=${() => applyPreset(p.id)} />
          <span><b>${p.label}</b><small>${p.description}</small></span>
        </label>`)}
      </div>
      ${preset.grades.length > 1 && html`<${PickRow} id="qs-grade" label="Class grade" hint="Sets the default village look and question grade for this bundle."
        options=${preset.grades.map((g) => [g, `Grade ${g}`])} value=${state.grade} onPick=${(g) => patch({ grade: g, q_grade_math: g, q_grade_ela: g })} />`}
      <${PickRow} id="qs-voice" label="Spoken questions" hint="Choose Wait for a tap for rooms without headphones."
        options=${ALLOWED_QUESTION_VOICE.map((v) => [v, v === "auto" ? "Play automatically" : "Wait for a tap"])} value=${state.questionVoice} onPick=${(v) => patch({ questionVoice: v })} />
      <${SwitchRow} id="qs-read" label="Read questions aloud" hint="Picture questions are always spoken." checked=${state.readAloud} onChange=${(v) => patch({ readAloud: v })} />
      <${SwitchRow} id="qs-cocoa" label="Build the cocoa" hint="On: build answers with marshmallows. Off: pick the matching mug." checked=${state.cocoaBuild} onChange=${(v) => patch({ cocoaBuild: v })} />
      <${PickRow} id="qs-currency" label="Coins shown as" hint="Small numbers fit early grades; dollars fit upper elementary."
        options=${ALLOWED_CURRENCY_MODES.map((m) => [m, CURRENCY_LABELS[m]])} value=${state.currencyMode} onPick=${(m) => patch({ currencyMode: m })} />
    </div>`}

    ${state.step === 2 && html`<div class="qs-step" aria-label="Step 2: Calm and accessibility defaults">
      <p class="hint">Set gentle, predictable classroom defaults before students sign in.</p>
      <${SwitchRow} id="qs-quiet" label="Start quiet" hint="No sound until a student turns it on, and no voice until they tap a speaker." checked=${state.quietStart} onChange=${(v) => patch({ quietStart: v })} />
      <${SwitchRow} id="qs-calm" label="Calm games" hint="Gentler flurries, flashes, and motion; nobody throws snowballs back." checked=${state.calmMode} onChange=${(v) => patch({ calmMode: v })} />
      <${SwitchRow} id="qs-untimed" label="More time" hint="Gives extra time on timed games. Support setting: close supports before projecting." checked=${state.untimed} onChange=${(v) => patch({ untimed: v })} />
      <${SwitchRow} id="qs-second" label="Second try with a hint" hint="A wrong answer on a question card gets one more try for fewer coins." checked=${state.secondTry} onChange=${(v) => patch({ secondTry: v })} />
      <${PickRow} id="qs-roam" label="Brain Boost timer" hint="Time in town before picking a game with questions."
        options=${ALLOWED_ROAM_LIMITS.map((s) => [s, ROAM_LABELS[s]])} value=${state.roamLimit} onPick=${(v) => patch({ roamLimit: v })} />
      ${check.warnings.length > 0 && html`<div class="note" role="note">${check.warnings.map((w) => html`<p key=${w.field}>${w.message}</p>`)}</div>`}
    </div>`}

    ${state.step === 3 && html`<div class="qs-step" aria-label="Step 3: Neighborhood layout and style">
      <p class="hint">Choose a cozy street layout style for your village.</p>
      <div class="choices left" role="radiogroup" aria-label="Neighborhood layout style">
        ${LAYOUT_STYLES.map((l) => html`<label key=${l.idx} class=${"choice" + (state.layout_idx === l.idx ? " on" : "")} style=${TAP_STYLE}>
          <input type="radio" name="qs-layout" checked=${state.layout_idx === l.idx} onChange=${() => patch({ layout_idx: l.idx })} />
          <span><b>${l.name}</b><small>${l.description}</small></span>
        </label>`)}
      </div>
      <${SwitchRow} id="qs-rotate" label="Rotating layout default" hint="Automatically rotate street styles between classes so each class feels fresh." checked=${state.rotating} onChange=${(v) => patch({ rotating: v })} />
      <p class="note" role="note"><b>Neighborhoods stay off by default.</b> Shared neighborhoods are controlled at the site or pilot level and remain off until enabled.</p>
    </div>`}

    ${state.step === 4 && html`<div class="qs-step" aria-label="Step 4: First-day checklist">
      <p class="hint">Run through these four quick checks before your first session.</p>
      <ul class="choices left" aria-label="First-day launch checklist">
        ${items.map((item) => html`<li key=${item.id} class=${"choice" + (item.done ? " on" : "")} style=${TAP_STYLE}>
          <input id=${"qs-chk-" + item.id} type="checkbox" checked=${item.done} onChange=${(e) => toggleCheck(item.id, e.currentTarget.checked)} style=${{ minWidth: "24px", minHeight: "24px" }} />
          <div class="set-text">
            <label for=${"qs-chk-" + item.id}><b>${item.label}</b><small>${item.detail}</small></label>
          </div>
          <button type="button" class="btn" style=${TAP_STYLE} onClick=${() => handleChecklistAction(item)}>${item.actionLabel}</button>
        </li>`)}
      </ul>
      ${copyNote && html`<p class="hint" role="status" aria-live="polite">${copyNote}</p>`}
      <div class="note" role="note">
        <p><b>Summary:</b> ${preset.label} · Grade ${state.grade} · ${selectedLayout.name} (${state.rotating ? "rotating default" : "fixed"}) · Neighborhoods: off</p>
      </div>
    </div>`}

    ${errorNote && html`<p class="error box" role="alert">${errorNote}</p>`}

    <div class="row end">
      <button type="button" class="btn quiet" style=${TAP_STYLE} disabled=${state.step === 1} aria-label="Back to previous step" onClick=${goBack}>Back</button>
      <button type="button" class="btn quiet" style=${TAP_STYLE} aria-label=${state.step < STEPS.length ? `Skip ${currentStep.title}` : "Skip checklist and finish"} onClick=${skipStep}>Skip</button>
      <button type="button" class="btn main" style=${TAP_STYLE} aria-label=${state.step < STEPS.length ? `Next step: ${STEPS[state.step].title}` : "Finish class setup"} onClick=${goNext}>${state.step < STEPS.length ? "Next" : "Finish setup"}</button>
    </div>
  </section>`;
}

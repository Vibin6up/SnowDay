/* Snow Day core: Interactive Adaptive Step Coach (SD.StepCoach).
   Pure, zero-dependency visual step scaffolding for L-08/L-19 math word problems & multi-step problems.
   Generates escaped, high-contrast, colorblind-friendly inline SVG diagrams, calm read-aloud narration
   arrays (saySteps), a keyboard/switch-safe navigation state machine, and an accessible mounted widget.
   Zero grade/level labels and zero shaming language are ever shown to children (D60/D73). */
(function (root) {
  "use strict";

  const FONT = "Andika, Century Gothic, Trebuchet MS, Verdana, sans-serif";
  const SVG_W = 420;
  const SVG_H = 196;

  // High-contrast, Okabe-Ito-informed palette (>= 4.5:1 text contrast on light surfaces).
  const C = Object.freeze({
    ink: "#10203a",
    muted: "#3b4d68",
    surface: "#ffffff",
    panel: "#f4f8fc",
    border: "#9bb3cc",
    blue: "#00529b",
    blueSoft: "#e1effa",
    orange: "#c2410c",
    orangeSoft: "#fff0e6",
    teal: "#0b6e4f",
    tealSoft: "#e2f5ee",
    purple: "#6b21a8",
    purpleSoft: "#f3e8ff",
    amber: "#92400e",
    amberSoft: "#fef3c7",
    slateSoft: "#edf2f7",
    cross: "#8f1d2c",
    crossSoft: "#fcecef"
  });

  const MODELS = Object.freeze([
    "bar_model",
    "number_line",
    "extra_number_crossout",
    "place_value_regroup",
    "equal_groups",
    "generic_steps"
  ]);
  const MODEL_SET = new Set(MODELS);

  const SUPPORTED_ERRORS = Object.freeze([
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
  const SUPPORTED_ERROR_SET = new Set(SUPPORTED_ERRORS);

  // Extended closed-list tags shared with SD.Adaptive so unknown tags always fold to "other".
  const CLOSED_ERR_SET = new Set(
    SUPPORTED_ERRORS.concat(["added_before_dividing", "reversed", "guess"])
  );

  // Colorblind-friendly shapes & calm, non-shaming, grade-free coaching hints keyed by misconception tag.
  const ERROR_META = Object.freeze({
    extra_number: Object.freeze({
      defaultModel: "extra_number_crossout",
      symbol: "✕",
      hint: "Check which numbers match the question. Set aside any extra clue you do not need.",
      keywords: ["extra", "cross", "set aside", "aside", "unused", "not needed", "keep"]
    }),
    missed_step: Object.freeze({
      defaultModel: "bar_model",
      symbol: "◆",
      hint: "This problem has more than one move. Walk through each part in order.",
      keywords: ["second", "next step", "part two", "both", "then", "finish", "all steps"]
    }),
    no_regroup: Object.freeze({
      defaultModel: "place_value_regroup",
      symbol: "◆",
      hint: "When one column holds 10 or more, trade 10 ones for 1 ten rod.",
      keywords: ["trade", "regroup", "bundle", "carry", "borrow", "ten rod", "10 ones"]
    }),
    wrong_operation: Object.freeze({
      defaultModel: "bar_model",
      symbol: "◆",
      hint: "Match the action words to the symbol: join, take away, equal groups, or share equally.",
      keywords: ["symbol", "operation", "add", "subtract", "multiply", "divide", "action", "join", "share"]
    }),
    off_by_one: Object.freeze({
      defaultModel: "number_line",
      symbol: "●",
      hint: "Count each hop one jump at a time and check the exact landing mark.",
      keywords: ["hop", "jump", "count", "land", "mark", "tick", "one more", "one back"]
    }),
    place_value: Object.freeze({
      defaultModel: "place_value_regroup",
      symbol: "■",
      hint: "Line up hundreds, tens, and ones so every digit stays in its own column.",
      keywords: ["column", "place", "hundred", "ten", "one", "digit", "line up", "value"]
    }),
    remainder_drop: Object.freeze({
      defaultModel: "equal_groups",
      symbol: "▲",
      hint: "Keep any leftover pieces in your count after making equal groups.",
      keywords: ["leftover", "remainder", "left over", "keep", "remaining", "rest"]
    }),
    remainder_ignore: Object.freeze({
      defaultModel: "equal_groups",
      symbol: "▲",
      hint: "Check what the question asks about the leftovers — do they need one more group?",
      keywords: ["one more", "another group", "extra group", "leftover", "remainder", "fit", "bag", "bus", "box"]
    }),
    unit_mismatch: Object.freeze({
      defaultModel: "bar_model",
      symbol: "◆",
      hint: "Check the unit word in the question so every label matches what you are counting.",
      keywords: ["unit", "label", "same kind", "measure", "inch", "cent", "dollar", "hour", "minute"]
    }),
    near_fact: Object.freeze({
      defaultModel: "number_line",
      symbol: "■",
      hint: "Start from a fact you know well, then nudge forward or back by just a little.",
      keywords: ["anchor", "known", "helper", "close", "near", "nudge", "double", "ten"]
    }),
    added_before_dividing: Object.freeze({
      defaultModel: "generic_steps",
      symbol: "◆",
      hint: "Pause and check which part happens first before combining the numbers.",
      keywords: ["first", "order", "divide", "share", "before"]
    }),
    reversed: Object.freeze({
      defaultModel: "number_line",
      symbol: "◆",
      hint: "Check the order of the numbers from start to finish before calculating.",
      keywords: ["order", "start", "direction", "left", "right"]
    }),
    guess: Object.freeze({
      defaultModel: "generic_steps",
      symbol: "◆",
      hint: "Take a calm breath and read one small clue at a time.",
      keywords: ["read", "clue", "check", "slow"]
    }),
    other: Object.freeze({
      defaultModel: "generic_steps",
      symbol: "◆",
      hint: "Read the question once more and trace each clue step by step.",
      keywords: []
    })
  });

  const MODEL_TITLES = Object.freeze({
    bar_model: "Picture the parts together",
    number_line: "Trace the jumps on the line",
    extra_number_crossout: "Sort the clues you need",
    place_value_regroup: "Line up and trade by place",
    equal_groups: "Share into equal groups",
    generic_steps: "Walk through each step"
  });

  /* ---------- Safety, Escaping & Grade/Level Scrubbing ---------- */

  function stripControl(s) {
    return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  }

  function stripTags(s) {
    return String(s)
      .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
      .replace(/<\/?[a-zA-Z!][^>]*>/g, " ");
  }

  // Removes accidental grade/tier/level tags if a caller passes raw metadata in a display string.
  const LEAK_PATTERNS = [
    /\b(?:pre[-\s]?k|kindergarten|k\s*[-–—]\s*[0-5])\b/gi,
    /\b(?:\d+(?:st|nd|rd|th)|first|second|third|fourth|fifth|one|two|three|four|five|k)[-\s]+grade\b/gi,
    /\bgrade\s*(?:[:#\-–—]\s*)?(?:k|[0-9]+)\b/gi,
    /\b(?:reading|math|skill|student|learner|difficulty)?\s*(?:level|tier|band)\s*(?:[:#\-–—]\s*)?(?:k|[0-9]+|[ivx]+)\b/gi,
    /\bG[K0-5]\b/g
  ];

  function scrubKidText(raw, maxLen) {
    if (raw == null || typeof raw === "object" || typeof raw === "function" || typeof raw === "symbol") {
      return "";
    }
    let s = stripControl(stripTags(String(raw)));
    let redacted = false;
    for (let i = 0; i < LEAK_PATTERNS.length; i++) {
      const next = s.replace(LEAK_PATTERNS[i], function () {
        redacted = true;
        return " ";
      });
      s = next;
    }
    if (redacted) {
      s = s
        .replace(/\(\s*[-:;,./\s]*\)/g, " ")
        .replace(/\[\s*[-:;,./\s]*\]/g, " ")
        .replace(/\s+([,.;:!?])/g, "$1")
        .replace(/^\s*[-:;.,–—]+\s*/, "")
        .replace(/\s*[-:;–—]+\s*$/, "");
    }
    s = s.replace(/\s+/g, " ").trim();
    const limit = typeof maxLen === "number" && maxLen > 0 ? maxLen : 260;
    if (s.length > limit) s = s.slice(0, limit - 1).trimEnd() + "…";
    return s;
  }

  function esc(raw) {
    return stripControl(raw == null ? "" : raw)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function escText(raw, maxLen) {
    return esc(scrubKidText(raw, maxLen));
  }

  function finiteNum(val, fallback) {
    const n = typeof val === "number" ? val : (typeof val === "string" && val.trim() !== "" ? Number(val) : NaN);
    return Number.isFinite(n) ? n : fallback;
  }

  function r2(n) {
    return Math.round(finiteNum(n, 0) * 100) / 100;
  }

  function clamp(n, lo, hi) {
    return Math.max(lo, Math.min(hi, finiteNum(n, lo)));
  }

  function fmtNum(n) {
    const v = finiteNum(n, 0);
    if (Math.abs(v - Math.round(v)) < 1e-9) return String(Math.round(v));
    return String(Math.round(v * 100) / 100);
  }

  function normErrTag(tag) {
    if (root && root.SD && root.SD.Adaptive && typeof root.SD.Adaptive.normErrTag === "function") {
      return root.SD.Adaptive.normErrTag(tag);
    }
    if (typeof tag !== "string") return "other";
    const t = tag.trim().toLowerCase();
    return CLOSED_ERR_SET.has(t) ? t : "other";
  }

  function normModel(m) {
    if (typeof m !== "string") return null;
    const t = m.trim().toLowerCase();
    return MODEL_SET.has(t) ? t : null;
  }

  function shortLabel(raw, maxLen) {
    return scrubKidText(raw, maxLen || 28);
  }

  function readAccessFlag(name) {
    try {
      const A = root && root.SD && root.SD.Access;
      if (A && typeof A.is === "function") return !!A.is(name);
    } catch (_) {}
    return false;
  }

  function detectReduceMotion(opts) {
    if (opts && typeof opts.reduceMotion === "boolean") return opts.reduceMotion;
    if (readAccessFlag("sensoryCalm")) return true;
    try {
      if (root && typeof root.matchMedia === "function") {
        const mq = root.matchMedia("(prefers-reduced-motion: reduce)");
        if (mq && mq.matches) return true;
      }
    } catch (_) {}
    return false;
  }

  function detectHighContrast(opts) {
    if (opts && typeof opts.highContrast === "boolean") return opts.highContrast;
    return readAccessFlag("highContrast");
  }

  /* ---------- Model Inference & Default Scaffolding ---------- */

  function asObj(v) {
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  }

  function extractDataSource(input) {
    const src = asObj(input) || {};
    const nested = asObj(src.data) || {};
    return Object.assign({}, src, nested);
  }

  function inferModel(src, errorTag) {
    const explicit = normModel(src.model);
    if (explicit) return explicit;
    if (errorTag && errorTag !== "other" && ERROR_META[errorTag]) {
      // Allow structured data to override only when appropriate for near_fact/missed_step.
      if (errorTag === "near_fact" && Array.isArray(src.bars) && src.bars.length) return "bar_model";
      if (errorTag === "near_fact" && finiteNum(src.groups, 0) > 0 && finiteNum(src.perGroup, 0) > 0) return "equal_groups";
      if (errorTag === "missed_step" && !(Array.isArray(src.bars) && src.bars.length) && !src.total) return "generic_steps";
      return ERROR_META[errorTag].defaultModel;
    }
    if (Array.isArray(src.bars) && src.bars.length) return "bar_model";
    if (Array.isArray(src.items) && src.items.length) return "extra_number_crossout";
    if (Array.isArray(src.numbers) && src.numbers.length) return "extra_number_crossout";
    if (Array.isArray(src.jumps) && src.jumps.length) return "number_line";
    if (finiteNum(src.min, NaN) < finiteNum(src.max, NaN)) return "number_line";
    if (src.regroup != null || (src.a != null && src.b != null && (src.op === "+" || src.op === "-"))) {
      return "place_value_regroup";
    }
    if (finiteNum(src.groups, 0) > 0 || src.remainder != null) return "equal_groups";
    return "generic_steps";
  }

  function buildDefaultSteps(model, errorTag) {
    const meta = ERROR_META[errorTag] || ERROR_META.other;
    switch (model) {
      case "extra_number_crossout":
        return [
          {
            label: "Read the question",
            text: "Notice what the question asks you to find and which unit matters.",
            tag: errorTag === "unit_mismatch" ? "unit_mismatch" : null
          },
          {
            label: "Set aside extra clues",
            text: "Cross out any number that does not match the question.",
            tag: "extra_number"
          },
          {
            label: "Work with kept clues",
            text: "Use only the needed numbers to write your math sentence.",
            tag: errorTag === "wrong_operation" ? "wrong_operation" : null
          }
        ];
      case "bar_model":
        return [
          {
            label: "Label the parts",
            text: "Put each known number and its unit into a bar.",
            tag: errorTag === "unit_mismatch" ? "unit_mismatch" : null
          },
          {
            label: "Choose the action",
            text: ERROR_META.wrong_operation.hint,
            tag: "wrong_operation"
          },
          {
            label: "Find the missing bar",
            text: "Check every part so nothing is skipped before you answer.",
            tag: errorTag === "missed_step" ? "missed_step" : null
          }
        ];
      case "number_line":
        return [
          {
            label: "Mark where to start",
            text: "Find the starting number or a close anchor fact on the line.",
            tag: errorTag === "near_fact" ? "near_fact" : null
          },
          {
            label: "Trace each jump",
            text: errorTag === "near_fact"
              ? ERROR_META.near_fact.hint
              : ERROR_META.off_by_one.hint,
            tag: errorTag === "near_fact" ? "near_fact" : "off_by_one"
          },
          {
            label: "Check the landing spot",
            text: "Point to the final tick mark and read its number carefully.",
            tag: null
          }
        ];
      case "place_value_regroup":
        return [
          {
            label: "Line up columns",
            text: ERROR_META.place_value.hint,
            tag: "place_value"
          },
          {
            label: "Bundle or trade 10",
            text: ERROR_META.no_regroup.hint,
            tag: "no_regroup"
          },
          {
            label: "Read each column total",
            text: "Count hundreds, tens, and ones from right to left to finish.",
            tag: null
          }
        ];
      case "equal_groups":
        return [
          {
            label: "Fill equal groups",
            text: "Place the same number of items inside each group tray.",
            tag: errorTag === "wrong_operation" ? "wrong_operation" : null
          },
          {
            label: "Check the leftovers",
            text: errorTag === "remainder_ignore"
              ? ERROR_META.remainder_ignore.hint
              : ERROR_META.remainder_drop.hint,
            tag: errorTag === "remainder_ignore" ? "remainder_ignore" : "remainder_drop"
          },
          {
            label: "Match the question",
            text: "Say the total groups and any leftover items clearly.",
            tag: errorTag === "unit_mismatch" ? "unit_mismatch" : null
          }
        ];
      default:
        return [
          {
            label: "Find the clue",
            text: "Read slowly and spot the numbers and unit word you need.",
            tag: errorTag === "extra_number" ? "extra_number" : (errorTag === "unit_mismatch" ? "unit_mismatch" : null)
          },
          {
            label: "Take the next move",
            text: meta.hint,
            tag: errorTag !== "other" ? errorTag : null
          },
          {
            label: "Check your answer",
            text: "Re-read the question to be sure every part is answered.",
            tag: errorTag === "missed_step" ? "missed_step" : null
          }
        ];
    }
  }

  function normalizeStep(raw, idx) {
    if (typeof raw === "string") {
      const text = scrubKidText(raw, 220);
      if (!text) return null;
      return {
        index: idx,
        label: "Step " + (idx + 1),
        text,
        say: "",
        equation: "",
        unit: "",
        tags: [],
        explicitFocus: false
      };
    }
    const obj = asObj(raw);
    if (!obj) return null;
    const label = scrubKidText(obj.label != null ? obj.label : obj.title, 72);
    const text = scrubKidText(obj.text != null ? obj.text : (obj.body != null ? obj.body : obj.hint), 240);
    const say = scrubKidText(obj.say != null ? obj.say : obj.narration, 260);
    const equation = scrubKidText(obj.equation != null ? obj.equation : obj.expr, 64);
    const unit = scrubKidText(obj.unit, 28);
    if (!label && !text && !say && !equation) return null;

    const tags = [];
    const rawTags = [];
    if (obj.tag != null) rawTags.push(obj.tag);
    if (obj.errorTag != null) rawTags.push(obj.errorTag);
    if (obj.misconception != null) rawTags.push(obj.misconception);
    if (Array.isArray(obj.tags)) {
      for (let i = 0; i < obj.tags.length; i++) rawTags.push(obj.tags[i]);
    }
    for (let i = 0; i < rawTags.length; i++) {
      const nt = normErrTag(rawTags[i]);
      if (nt !== "other" && !tags.includes(nt)) tags.push(nt);
    }

    return {
      index: idx,
      label: label || ("Step " + (idx + 1)),
      text,
      say,
      equation,
      unit,
      tags,
      explicitFocus: !!(obj.isTarget || obj.highlight || obj.focus)
    };
  }

  function findFocusIndex(steps, errorTag, stepMiss) {
    if (!steps.length) return 0;

    // 1. Exact misconception tag match on a step.
    if (errorTag && errorTag !== "other") {
      for (let i = 0; i < steps.length; i++) {
        if (steps[i].tags.includes(errorTag)) return i;
      }
    }

    // 2. Explicit focus/highlight flag on a step.
    for (let i = 0; i < steps.length; i++) {
      if (steps[i].explicitFocus) return i;
    }

    // 3. Valid stepMiss integer from SD.Adaptive.
    if (typeof stepMiss === "number" && Number.isInteger(stepMiss) && stepMiss >= 0 && stepMiss < steps.length) {
      return stepMiss;
    }

    // 4. Semantic keyword match for untagged custom steps.
    const meta = ERROR_META[errorTag];
    if (meta && meta.keywords.length) {
      for (let i = 0; i < steps.length; i++) {
        const hay = (steps[i].label + " " + steps[i].text).toLowerCase();
        for (let k = 0; k < meta.keywords.length; k++) {
          if (hay.includes(meta.keywords[k])) return i;
        }
      }
    }

    // 5. Calm default.
    if (errorTag === "missed_step" && steps.length >= 2) {
      return Math.min(steps.length - 1, Math.max(1, steps.length - 2));
    }
    return 0;
  }

  /* ---------- Model Data Normalizers ---------- */

  function normBarData(src, unitFallback) {
    const rawBars = Array.isArray(src.bars) ? src.bars : [];
    const bars = [];
    for (let i = 0; i < rawBars.length && bars.length < 6; i++) {
      const b = asObj(rawBars[i]);
      if (!b) continue;
      const unknown = !!b.unknown || b.value === "?" || b.value == null;
      const numVal = unknown ? null : Math.max(0, finiteNum(b.value, 0));
      const valText = unknown ? "?" : (typeof b.value === "number" ? fmtNum(numVal) : scrubKidText(b.value, 18) || "?");
      const extra = !!(b.extra || b.crossed || b.distractor);
      bars.push({
        label: shortLabel(b.label, 20) || (extra ? "Extra" : "Part " + (bars.length + 1)),
        value: numVal,
        valueText: valText,
        unit: shortLabel(b.unit != null ? b.unit : unitFallback, 16),
        unknown,
        extra,
        focus: !!(b.focus || b.highlight)
      });
    }
    if (!bars.length) {
      bars.push(
        { label: "Part 1", value: 1, valueText: "?", unit: unitFallback, unknown: false, extra: false, focus: false },
        { label: "Part 2", value: 1, valueText: "?", unit: unitFallback, unknown: true, extra: false, focus: true }
      );
    }
    const rawTotal = asObj(src.total);
    let total = null;
    if (rawTotal) {
      const tUnknown = !!rawTotal.unknown || rawTotal.value === "?" || rawTotal.value == null;
      const tNum = tUnknown ? null : Math.max(0, finiteNum(rawTotal.value, 0));
      total = {
        label: shortLabel(rawTotal.label, 22) || "Total",
        value: tNum,
        valueText: tUnknown ? "?" : (typeof rawTotal.value === "number" ? fmtNum(tNum) : scrubKidText(rawTotal.value, 18) || "?"),
        unit: shortLabel(rawTotal.unit != null ? rawTotal.unit : unitFallback, 16),
        unknown: tUnknown
      };
    } else if (typeof src.total === "number" && Number.isFinite(src.total)) {
      total = {
        label: "Total",
        value: Math.max(0, src.total),
        valueText: fmtNum(Math.max(0, src.total)),
        unit: unitFallback,
        unknown: false
      };
    }
    const opRaw = scrubKidText(src.op, 4);
    const op = ["+", "-", "−", "×", "x", "*", "÷", "/"].includes(opRaw)
      ? opRaw.replace("-", "−").replace("x", "×").replace("*", "×").replace("/", "÷")
      : "+";
    return { bars, total, op, unit: unitFallback };
  }

  function normNumberLineData(src, errorTag) {
    let min = finiteNum(src.min, NaN);
    let max = finiteNum(src.max, NaN);
    const rawJumps = Array.isArray(src.jumps) ? src.jumps : [];
    const jumps = [];
    for (let i = 0; i < rawJumps.length && jumps.length < 8; i++) {
      const j = rawJumps[i];
      if (Array.isArray(j)) {
        const from = finiteNum(j[0], NaN);
        const to = finiteNum(j[1], NaN);
        if (Number.isFinite(from) && Number.isFinite(to)) {
          jumps.push({
            from,
            to,
            label: scrubKidText(j[2], 14) || ((to >= from ? "+" : "") + fmtNum(to - from)),
            kind: "hop"
          });
        }
      } else {
        const jo = asObj(j);
        if (!jo) continue;
        const from = finiteNum(jo.from, NaN);
        const to = finiteNum(jo.to, NaN);
        if (Number.isFinite(from) && Number.isFinite(to)) {
          jumps.push({
            from,
            to,
            label: scrubKidText(jo.label, 14) || ((to >= from ? "+" : "") + fmtNum(to - from)),
            kind: jo.kind === "anchor" ? "anchor" : (jo.kind === "adjust" ? "adjust" : "hop")
          });
        }
      }
    }

    const start = finiteNum(src.start, jumps.length ? jumps[0].from : (Number.isFinite(min) ? min : 0));
    const end = finiteNum(src.end != null ? src.end : src.target, jumps.length ? jumps[jumps.length - 1].to : NaN);
    const anchor = finiteNum(src.anchor, NaN);

    if (!Number.isFinite(min) || !Number.isFinite(max)) {
      const vals = [start];
      if (Number.isFinite(end)) vals.push(end);
      if (Number.isFinite(anchor)) vals.push(anchor);
      for (let i = 0; i < jumps.length; i++) vals.push(jumps[i].from, jumps[i].to);
      const lo = Math.min.apply(null, vals);
      const hi = Math.max.apply(null, vals);
      const span = Math.max(4, hi - lo);
      min = Number.isFinite(min) ? min : Math.floor(lo - (lo === hi ? 0 : 1));
      max = Number.isFinite(max) ? max : Math.ceil(hi + (span <= 6 ? 1 : 2));
    }
    if (min > max) {
      const tmp = min;
      min = max;
      max = tmp;
    }
    if (min === max) max = min + 10;

    const rawSpan = max - min;
    let step = finiteNum(src.step, NaN);
    if (!Number.isFinite(step) || step <= 0) {
      step = rawSpan <= 12 ? 1 : rawSpan <= 24 ? 2 : rawSpan <= 60 ? 5 : Math.ceil(rawSpan / 10);
    }

    if (!jumps.length && errorTag === "near_fact" && Number.isFinite(anchor) && Number.isFinite(end)) {
      jumps.push(
        { from: start, to: anchor, label: (anchor >= start ? "+" : "") + fmtNum(anchor - start), kind: "anchor" },
        { from: anchor, to: end, label: (end >= anchor ? "+" : "") + fmtNum(end - anchor), kind: "adjust" }
      );
    } else if (!jumps.length && Number.isFinite(end) && end !== start) {
      jumps.push({ from: start, to: end, label: (end >= start ? "+" : "") + fmtNum(end - start), kind: "hop" });
    } else if (!jumps.length) {
      const mid = min + step;
      jumps.push(
        { from: min, to: Math.min(max, mid), label: "+" + fmtNum(Math.min(max, mid) - min), kind: "hop" },
        { from: Math.min(max, mid), to: Math.min(max, mid + step), label: "+" + fmtNum(Math.min(max, mid + step) - Math.min(max, mid)), kind: "hop" }
      );
    }

    return {
      min,
      max,
      step,
      start: clamp(start, min, max),
      end: Number.isFinite(end) ? clamp(end, min, max) : clamp(jumps[jumps.length - 1].to, min, max),
      anchor: Number.isFinite(anchor) ? clamp(anchor, min, max) : null,
      jumps
    };
  }

  function normExtraNumberData(src, unitFallback) {
    const rawItems = Array.isArray(src.items) ? src.items : (Array.isArray(src.numbers) ? src.numbers : []);
    const items = [];
    for (let i = 0; i < rawItems.length && items.length < 8; i++) {
      const raw = rawItems[i];
      if (typeof raw === "number" && Number.isFinite(raw)) {
        items.push({ valueText: fmtNum(raw), label: "Clue", unit: unitFallback, extra: false });
        continue;
      }
      if (typeof raw === "string") {
        const t = shortLabel(raw, 22);
        if (t) items.push({ valueText: t, label: "Clue", unit: unitFallback, extra: false });
        continue;
      }
      const o = asObj(raw);
      if (!o) continue;
      const valRaw = o.value != null ? o.value : (o.num != null ? o.num : o.text);
      const valText = typeof valRaw === "number" && Number.isFinite(valRaw)
        ? fmtNum(valRaw)
        : (shortLabel(valRaw, 18) || "?");
      const extra = !!(o.extra || o.distractor || o.crossed || o.needed === false || o.keep === false);
      items.push({
        valueText: valText,
        label: shortLabel(o.label, 18) || (extra ? "Extra clue" : "Keep"),
        unit: shortLabel(o.unit != null ? o.unit : unitFallback, 16),
        extra
      });
    }
    if (!items.length) {
      items.push(
        { valueText: "Clue 1", label: "Matches", unit: unitFallback, extra: false },
        { valueText: "Clue 2", label: "Matches", unit: unitFallback, extra: false },
        { valueText: "Extra", label: "Not needed", unit: "", extra: true }
      );
    }
    return {
      items,
      questionUnit: shortLabel(src.questionUnit != null ? src.questionUnit : unitFallback, 20),
      expression: scrubKidText(src.expression != null ? src.expression : src.equation, 40)
    };
  }

  function normPlaceValueData(src) {
    const rawOp = scrubKidText(src.op, 4);
    const op = rawOp === "-" || rawOp === "−" ? "−" : "+";
    const hasA = src.a != null && Number.isFinite(finiteNum(src.a, NaN));
    const hasB = src.b != null && Number.isFinite(finiteNum(src.b, NaN));
    const single = !hasA && !hasB && (src.hundreds != null || src.tens != null || src.ones != null);

    if (single) {
      const h = Math.max(0, Math.floor(finiteNum(src.hundreds, 0)));
      const t = Math.max(0, Math.floor(finiteNum(src.tens, 0)));
      const o = Math.max(0, Math.floor(finiteNum(src.ones, 0)));
      return { mode: "single", op: "+", a: h * 100 + t * 10 + o, b: 0, h, t, o, regroup: false, showHundreds: h > 0 };
    }

    const a = hasA ? clamp(Math.round(Math.abs(finiteNum(src.a, 0))), 0, 999) : 27;
    const b = hasB ? clamp(Math.round(Math.abs(finiteNum(src.b, 0))), 0, 999) : 15;
    const hi = op === "−" ? Math.max(a, b) : a;
    const lo = op === "−" ? Math.min(a, b) : b;

    const aH = Math.floor(hi / 100), aT = Math.floor((hi % 100) / 10), aO = hi % 10;
    const bH = Math.floor(lo / 100), bT = Math.floor((lo % 100) / 10), bO = lo % 10;
    const autoRegroup = op === "−" ? (aO < bO || aT < bT) : (aO + bO >= 10 || aT + bT >= 10);
    const regroup = typeof src.regroup === "boolean" ? src.regroup : autoRegroup;
    const showHundreds = hi >= 100 || lo >= 100 || (op === "+" && hi + lo >= 100);

    return {
      mode: "op",
      op,
      a: hi,
      b: lo,
      aH, aT, aO,
      bH, bT, bO,
      onesTotal: op === "−" ? aO : aO + bO,
      tensTotal: op === "−" ? aT : aT + bT,
      regroup,
      showHundreds
    };
  }

  function normEqualGroupsData(src, errorTag, unitFallback) {
    let groups = Math.max(0, Math.floor(finiteNum(src.groups, 0)));
    let perGroup = Math.max(0, Math.floor(finiteNum(src.perGroup, 0)));
    let total = finiteNum(src.total, NaN);
    let remainder = finiteNum(src.remainder, NaN);

    if (groups <= 0) groups = 3;
    if (!Number.isFinite(total)) {
      if (perGroup > 0) {
        total = groups * perGroup + (Number.isFinite(remainder) && remainder > 0 ? Math.floor(remainder) : 0);
      } else {
        total = groups * 3 + (errorTag === "remainder_drop" || errorTag === "remainder_ignore" ? 2 : 0);
      }
    }
    total = Math.max(0, Math.round(total));
    if (perGroup <= 0) perGroup = Math.floor(total / groups);
    if (!Number.isFinite(remainder)) remainder = Math.max(0, total - groups * perGroup);
    remainder = Math.max(0, Math.round(remainder));

    let remainderMode = "keep";
    if (src.remainderMode === "round_up" || src.remainderMode === "share" || src.remainderMode === "keep") {
      remainderMode = src.remainderMode;
    } else if (errorTag === "remainder_ignore") {
      remainderMode = "round_up";
    }

    return {
      total,
      groups,
      perGroup,
      remainder,
      remainderMode,
      unit: shortLabel(src.unit != null ? src.unit : unitFallback, 16) || "items",
      groupUnit: shortLabel(src.groupUnit, 16) || "group"
    };
  }

  /* ---------- Plan Builder ---------- */

  function buildSayPartsForStep(st, i, total, focusIndex, errorTag) {
    if (st.say) return [scrubKidText(st.say, 320)];
    const meta = ERROR_META[errorTag] || ERROR_META.other;
    const parts = [];
    parts.push("Step " + (i + 1) + " of " + total + ".");
    if (st.label) parts.push(scrubKidText(st.label + ".", 220));
    if (st.text) parts.push(scrubKidText(st.text, 220));
    if (i === focusIndex && errorTag !== "other") {
      const lowerText = (st.text || "").toLowerCase();
      const hintLead = meta.hint.toLowerCase().slice(0, 18);
      if (!lowerText.includes(hintLead)) {
        parts.push("Check here.");
        parts.push(meta.hint);
      }
    }
    if (st.equation) parts.push(scrubKidText("Write: " + st.equation + ".", 120));
    return parts.filter(Boolean);
  }

  function buildSaySteps(steps, focusIndex, errorTag) {
    const meta = ERROR_META[errorTag] || ERROR_META.other;
    return steps.map(function (st, i) {
      if (st.say) return st.say;
      const parts = [];
      parts.push("Step " + (i + 1) + " of " + steps.length + ". " + st.label + ".");
      if (st.text) parts.push(st.text);
      if (i === focusIndex && errorTag !== "other") {
        const lowerText = (st.text || "").toLowerCase();
        const hintLead = meta.hint.toLowerCase().slice(0, 18);
        if (!lowerText.includes(hintLead)) {
          parts.push("Check here. " + meta.hint);
        }
      }
      if (st.equation) parts.push("Write: " + st.equation + ".");
      return scrubKidText(parts.join(" "), 320);
    });
  }

  function buildPlan(input, opts) {
    const src = extractDataSource(input);
    const o = asObj(opts) || {};
    const errorTag = normErrTag(src.errorTag != null ? src.errorTag : o.errorTag);
    const model = inferModel(src, errorTag);
    const unit = shortLabel(src.unit, 20);
    const title = scrubKidText(src.title, 72) || MODEL_TITLES[model];
    const problem = scrubKidText(src.problem != null ? src.problem : src.prompt, 220);
    const equation = scrubKidText(src.equation != null ? src.equation : src.expr, 64);

    const rawSteps = Array.isArray(src.steps) ? src.steps : [];
    const steps = [];
    for (let i = 0; i < rawSteps.length && steps.length < 8; i++) {
      const n = normalizeStep(rawSteps[i], steps.length);
      if (n) steps.push(n);
    }
    const finalSteps = steps.length ? steps : buildDefaultSteps(model, errorTag).map(function (s, idx) {
      return normalizeStep(s, idx);
    });

    const stepMissRaw = src.stepMiss != null ? src.stepMiss : o.stepMiss;
    const stepMiss = (typeof stepMissRaw === "number" && Number.isInteger(stepMissRaw)) ? stepMissRaw : null;
    const focusIndex = findFocusIndex(finalSteps, errorTag, stepMiss);
    const saySteps = buildSaySteps(finalSteps, focusIndex, errorTag);

    let modelData;
    if (model === "bar_model") modelData = normBarData(src, unit);
    else if (model === "number_line") modelData = normNumberLineData(src, errorTag);
    else if (model === "extra_number_crossout") modelData = normExtraNumberData(src, unit);
    else if (model === "place_value_regroup") modelData = normPlaceValueData(src);
    else if (model === "equal_groups") modelData = normEqualGroupsData(src, errorTag, unit);
    else modelData = { equation, unit };

    const plan = {
      title,
      problem,
      model,
      errorTag,
      unit,
      equation,
      steps: finalSteps,
      focusIndex,
      saySteps,
      data: modelData
    };
    return plan;
  }

  /* ---------- Pure Inline SVG Helpers & Renderers ---------- */

  function svgDefs(uid) {
    return (
      "<defs>" +
      '<pattern id="sc-hatch-' + uid + '" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">' +
      '<rect width="8" height="8" fill="' + C.crossSoft + '"/>' +
      '<line x1="0" y1="0" x2="0" y2="8" stroke="' + C.cross + '" stroke-width="2.2" stroke-opacity="0.45"/>' +
      "</pattern>" +
      '<pattern id="sc-dots-' + uid + '" width="8" height="8" patternUnits="userSpaceOnUse">' +
      '<rect width="8" height="8" fill="' + C.amberSoft + '"/>' +
      '<circle cx="4" cy="4" r="1.4" fill="' + C.amber + '" fill-opacity="0.55"/>' +
      "</pattern>" +
      '<pattern id="sc-grid-' + uid + '" width="8" height="8" patternUnits="userSpaceOnUse">' +
      '<rect width="8" height="8" fill="' + C.orangeSoft + '"/>' +
      '<path d="M0 8 L8 0" stroke="' + C.orange + '" stroke-width="1.3" stroke-opacity="0.3"/>' +
      "</pattern>" +
      "</defs>"
    );
  }

  function svgText(x, y, text, size, opts) {
    const o = opts || {};
    return (
      '<text x="' + r2(x) + '" y="' + r2(y) + '" font-size="' + r2(size) + '" font-weight="' + (o.weight || 700) +
      '" fill="' + (o.fill || C.ink) + '" text-anchor="' + (o.anchor || "middle") + '" dominant-baseline="central"' +
      (o.strike ? ' text-decoration="line-through"' : "") + ">" + escText(text, o.maxLen || 60) + "</text>"
    );
  }

  function svgBadge(x, y, symbol, fill, stroke) {
    return (
      '<circle cx="' + r2(x) + '" cy="' + r2(y) + '" r="10" fill="' + fill + '" stroke="' + (stroke || C.surface) + '" stroke-width="2"/>' +
      '<text x="' + r2(x) + '" y="' + r2(y + 0.5) + '" font-size="11" font-weight="800" fill="' + C.surface +
      '" text-anchor="middle" dominant-baseline="central">' + esc(symbol) + "</text>"
    );
  }

  function wrapSvg(w, h, inner, label, opts) {
    const o = opts || {};
    const hc = !!o.highContrast;
    const bg = hc ? "#ffffff" : C.panel;
    const frame = hc ? "#000000" : C.border;
    const safeLabel = escText(label || "Step helper picture", 200);
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + r2(w) + " " + r2(h) +
      '" width="100%" height="auto" role="img" preserveAspectRatio="xMidYMid meet"' +
      ' aria-label="' + safeLabel + '" font-family="' + FONT +
      '" class="sd-sc-svg' + (o.reduceMotion ? " is-reduce-motion" : "") + (hc ? " is-high-contrast" : "") + '">' +
      "<title>" + safeLabel + "</title>" +
      '<rect x="1.5" y="1.5" width="' + r2(w - 3) + '" height="' + r2(h - 3) + '" rx="14" fill="' + bg +
      '" stroke="' + frame + '" stroke-width="' + (hc ? 2.5 : 1.5) + '"/>' +
      inner +
      "</svg>"
    );
  }

  function renderBarModelSvg(plan, stepIdx, uid, o) {
    const d = plan.data;
    const bars = d.bars;
    const isFocus = stepIdx === plan.focusIndex;
    const padX = 24;
    const usableW = SVG_W - padX * 2;
    let body = svgDefs(uid);

    // Optional total bar across the top.
    const partsY = d.total ? 84 : 50;
    const barH = 50;
    if (d.total) {
      const highlightTotal = isFocus && (plan.errorTag === "missed_step" || plan.errorTag === "unit_mismatch");
      body += '<rect x="' + padX + '" y="22" width="' + usableW + '" height="40" rx="10" fill="' +
        (highlightTotal ? "url(#sc-grid-" + uid + ")" : C.blueSoft) + '" stroke="' +
        (highlightTotal ? C.orange : C.blue) + '" stroke-width="' + (highlightTotal ? 3 : 2) + '"/>';
      body += svgText(
        padX + usableW / 2,
        42,
        d.total.label + ": " + d.total.valueText + (d.total.unit ? " " + d.total.unit : ""),
        14,
        { fill: C.ink, maxLen: 40 }
      );
      if (highlightTotal) body += svgBadge(padX + usableW - 10, 22, "◆", C.orange);
      // Connector brace lines.
      body += '<path d="M' + padX + " 66 L" + padX + " 74 L" + (padX + usableW) + " 74 L" + (padX + usableW) + ' 66" fill="none" stroke="' + C.muted + '" stroke-width="1.8"/>';
    }

    // Proportional widths with a safe minimum so every bar remains legible.
    const weights = bars.map(function (b) {
      return b.value != null && b.value > 0 ? b.value : 1;
    });
    const gap = 10;
    const totalGap = gap * Math.max(0, bars.length - 1);
    const minW = Math.min(72, (usableW - totalGap) / bars.length);
    const extraW = Math.max(0, usableW - totalGap - minW * bars.length);
    const sumWeights = weights.reduce(function (acc, w) { return acc + w; }, 0) || 1;

    let x = padX;
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i];
      const w = i === bars.length - 1
        ? (padX + usableW - x)
        : (minW + extraW * (weights[i] / sumWeights));
      const highlightPart = isFocus && (
        b.focus ||
        (plan.errorTag === "extra_number" && b.extra) ||
        (plan.errorTag === "missed_step" && b.unknown) ||
        (plan.errorTag === "unit_mismatch" && b.unit)
      );
      const fill = b.extra
        ? "url(#sc-hatch-" + uid + ")"
        : highlightPart
          ? "url(#sc-grid-" + uid + ")"
          : (b.unknown ? C.amberSoft : (i % 2 === 0 ? C.blueSoft : C.tealSoft));
      const stroke = b.extra
        ? C.cross
        : highlightPart
          ? C.orange
          : (b.unknown ? C.amber : (i % 2 === 0 ? C.blue : C.teal));

      body += '<rect x="' + r2(x) + '" y="' + partsY + '" width="' + r2(w) + '" height="' + barH +
        '" rx="10" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + (highlightPart || b.extra ? 3 : 2) + '"' +
        (b.unknown ? ' stroke-dasharray="6 4"' : "") + "/>";
      body += svgText(x + w / 2, partsY + 19, b.label, 11.5, { fill: C.muted, maxLen: 16 });
      body += svgText(x + w / 2, partsY + 38, b.valueText, 16, { fill: C.ink, strike: b.extra, maxLen: 12 });
      if (b.extra) {
        body += '<line x1="' + r2(x + 8) + '" y1="' + (partsY + 8) + '" x2="' + r2(x + w - 8) + '" y2="' + (partsY + barH - 8) + '" stroke="' + C.cross + '" stroke-width="2.5"/>';
        body += '<line x1="' + r2(x + w - 8) + '" y1="' + (partsY + 8) + '" x2="' + r2(x + 8) + '" y2="' + (partsY + barH - 8) + '" stroke="' + C.cross + '" stroke-width="2.5"/>';
        body += svgBadge(x + w - 10, partsY, "✕", C.cross);
      } else if (highlightPart) {
        body += svgBadge(x + w - 10, partsY, "◆", C.orange);
      }
      if (b.unit) {
        const uHighlight = isFocus && plan.errorTag === "unit_mismatch";
        body += '<rect x="' + r2(x + 4) + '" y="' + (partsY + barH + 8) + '" width="' + r2(Math.max(24, w - 8)) +
          '" height="22" rx="11" fill="' + (uHighlight ? C.orangeSoft : C.surface) + '" stroke="' +
          (uHighlight ? C.orange : C.border) + '" stroke-width="' + (uHighlight ? 2 : 1.2) + '"/>';
        body += svgText(x + w / 2, partsY + barH + 19, b.unit, 10.5, { fill: uHighlight ? C.orange : C.muted, maxLen: 14 });
      }
      if (i < bars.length - 1) {
        const midX = x + w + gap / 2;
        const opFocus = isFocus && plan.errorTag === "wrong_operation";
        body += '<circle cx="' + r2(midX) + '" cy="' + (partsY + barH / 2) + '" r="' + (opFocus ? 14 : 11) +
          '" fill="' + (opFocus ? C.orange : C.surface) + '" stroke="' + (opFocus ? C.ink : C.blue) + '" stroke-width="2"/>';
        body += svgText(midX, partsY + barH / 2 + 0.5, d.op, 14, { fill: opFocus ? C.surface : C.blue, maxLen: 2 });
      }
      x += w + gap;
    }

    if (isFocus) {
      const caption = plan.errorTag === "wrong_operation"
        ? "◆ Check the action symbol between parts"
        : plan.errorTag === "unit_mismatch"
          ? "◆ Check the unit word on each bar"
          : plan.errorTag === "missed_step"
            ? "◆ Include every bar to finish"
            : "◆ Look closely at the marked bar";
      body += svgText(SVG_W / 2, SVG_H - 15, caption, 12, { fill: C.orange, maxLen: 52 });
    }
    return wrapSvg(SVG_W, SVG_H, body, plan.title + " bar model", o);
  }

  function renderNumberLineSvg(plan, stepIdx, uid, o) {
    const d = plan.data;
    const isFocus = stepIdx === plan.focusIndex;
    const x0 = 36, x1 = SVG_W - 36, lineY = 124;
    const span = d.max - d.min || 1;
    const toX = function (v) { return x0 + ((clamp(v, d.min, d.max) - d.min) / span) * (x1 - x0); };
    let body = svgDefs(uid);

    // Axis line with arrow ends.
    body += '<line x1="' + (x0 - 12) + '" y1="' + lineY + '" x2="' + (x1 + 12) + '" y2="' + lineY + '" stroke="' + C.ink + '" stroke-width="3" stroke-linecap="round"/>';
    body += '<path d="M' + (x0 - 16) + " " + lineY + " L" + (x0 - 7) + " " + (lineY - 5) + " L" + (x0 - 7) + " " + (lineY + 5) + ' Z" fill="' + C.ink + '"/>';
    body += '<path d="M' + (x1 + 16) + " " + lineY + " L" + (x1 + 7) + " " + (lineY - 5) + " L" + (x1 + 7) + " " + (lineY + 5) + ' Z" fill="' + C.ink + '"/>';

    // Major ticks (capped for clarity).
    const maxTicks = 12;
    let tickStep = d.step;
    if (span / tickStep > maxTicks) tickStep = Math.ceil(span / maxTicks);
    for (let v = d.min; v <= d.max + 1e-6; v += tickStep) {
      const tx = toX(v);
      body += '<line x1="' + r2(tx) + '" y1="' + (lineY - 8) + '" x2="' + r2(tx) + '" y2="' + (lineY + 8) + '" stroke="' + C.ink + '" stroke-width="2"/>';
      body += svgText(tx, lineY + 23, fmtNum(v), 12, { fill: C.ink, maxLen: 8 });
    }
    if (d.max - Math.floor(span / tickStep) * tickStep - d.min > tickStep * 0.25) {
      const mx = toX(d.max);
      body += '<line x1="' + r2(mx) + '" y1="' + (lineY - 8) + '" x2="' + r2(mx) + '" y2="' + (lineY + 8) + '" stroke="' + C.ink + '" stroke-width="2"/>';
      body += svgText(mx, lineY + 23, fmtNum(d.max), 12, { fill: C.ink, maxLen: 8 });
    }

    // Off-by-one minor ticks near the landing mark.
    if (plan.errorTag === "off_by_one" && span <= 30) {
      const lo = Math.max(d.min, Math.floor(d.end) - 2);
      const hi = Math.min(d.max, Math.ceil(d.end) + 2);
      for (let v = lo; v <= hi; v++) {
        const tx = toX(v);
        body += '<line x1="' + r2(tx) + '" y1="' + (lineY - 5) + '" x2="' + r2(tx) + '" y2="' + (lineY + 5) + '" stroke="' + C.orange + '" stroke-width="1.6"/>';
      }
    }

    // Hop arcs.
    const activeJump = d.jumps.length ? Math.min(stepIdx, d.jumps.length - 1) : -1;
    for (let i = 0; i < d.jumps.length; i++) {
      const j = d.jumps[i];
      const fx = toX(j.from), tx = toX(j.to), mid = (fx + tx) / 2;
      const dist = Math.abs(tx - fx);
      const peakY = Math.max(30, lineY - Math.min(72, 26 + dist * 0.28));
      const highlightHop = (isFocus && (j.kind === "adjust" || i === d.jumps.length - 1)) || i === activeJump;
      const color = j.kind === "adjust" || (highlightHop && isFocus) ? C.orange : (j.kind === "anchor" ? C.teal : C.blue);
      const dash = j.kind === "adjust" ? ' stroke-dasharray="5 4"' : "";
      body += '<path d="M' + r2(fx) + " " + (lineY - 4) + " Q" + r2(mid) + " " + r2(peakY) + " " + r2(tx) + " " + (lineY - 4) +
        '" fill="none" stroke="' + color + '" stroke-width="' + (highlightHop ? 3.5 : 2.3) + '"' + dash + "/>";
      // Arrowhead near landing spot.
      const dir = tx >= fx ? 1 : -1;
      body += '<path d="M' + r2(tx) + " " + (lineY - 4) + " L" + r2(tx - dir * 8) + " " + (lineY - 12) + " L" + r2(tx - dir * 3) + " " + (lineY - 14) + '" fill="none" stroke="' + color + '" stroke-width="2.2" stroke-linecap="round"/>';
      const labelY = Math.max(18, (peakY + lineY) / 2 - 14);
      body += '<rect x="' + r2(mid - 20) + '" y="' + r2(labelY - 10) + '" width="40" height="20" rx="10" fill="' +
        (highlightHop && isFocus ? C.orangeSoft : C.surface) + '" stroke="' + color + '" stroke-width="1.6"/>';
      body += svgText(mid, labelY, j.label, 11.5, { fill: color, maxLen: 10 });
    }

    // Start, optional anchor, and landing markers (distinct shapes for colorblind safety).
    const sx = toX(d.start);
    body += '<circle cx="' + r2(sx) + '" cy="' + lineY + '" r="7" fill="' + C.blue + '" stroke="' + C.surface + '" stroke-width="2"/>';
    if (d.anchor != null) {
      const ax = toX(d.anchor);
      body += '<rect x="' + r2(ax - 7) + '" y="' + (lineY - 7) + '" width="14" height="14" rx="2" fill="' + C.teal + '" stroke="' + C.surface + '" stroke-width="2"/>';
    }
    const ex = toX(d.end);
    if (isFocus) {
      body += '<circle cx="' + r2(ex) + '" cy="' + lineY + '" r="13" fill="none" stroke="' + C.orange + '" stroke-width="2.5" stroke-dasharray="4 3"/>';
    }
    body += '<polygon points="' + r2(ex) + "," + (lineY - 9) + " " + r2(ex + 9) + "," + lineY + " " + r2(ex) + "," + (lineY + 9) + " " + r2(ex - 9) + "," + lineY +
      '" fill="' + (isFocus ? C.orange : C.teal) + '" stroke="' + C.surface + '" stroke-width="2"/>';

    const caption = plan.errorTag === "near_fact"
      ? "■ Known anchor first, then small nudge ◆"
      : (isFocus ? "◆ Count each hop to the landing diamond" : "● Start   ◆ Land");
    body += svgText(SVG_W / 2, SVG_H - 16, caption, 12, { fill: isFocus ? C.orange : C.muted, maxLen: 52 });
    return wrapSvg(SVG_W, SVG_H, body, plan.title + " number line", o);
  }

  function renderExtraNumberSvg(plan, stepIdx, uid, o) {
    const d = plan.data;
    const items = d.items;
    const isFocus = stepIdx === plan.focusIndex;
    const showCrossout = stepIdx >= plan.focusIndex;
    const cols = Math.min(4, items.length);
    const rows = Math.ceil(items.length / cols);
    const padX = 22, gapX = 12, gapY = 12;
    const cardW = (SVG_W - padX * 2 - gapX * (cols - 1)) / cols;
    const cardH = rows === 1 ? 82 : 58;
    const startY = rows === 1 ? 42 : 24;
    let body = svgDefs(uid);

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = padX + col * (cardW + gapX);
      const y = startY + row * (cardH + gapY);
      const crossed = it.extra && showCrossout;
      const pendingExtra = it.extra && !showCrossout;

      const fill = crossed
        ? "url(#sc-hatch-" + uid + ")"
        : (pendingExtra ? C.amberSoft : C.blueSoft);
      const stroke = crossed
        ? C.cross
        : (pendingExtra ? C.amber : C.blue);
      body += '<rect x="' + r2(x) + '" y="' + r2(y) + '" width="' + r2(cardW) + '" height="' + r2(cardH) +
        '" rx="12" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + (crossed || isFocus && it.extra ? 3 : 2) + '"' +
        (pendingExtra ? ' stroke-dasharray="5 3"' : "") + "/>";

      body += svgText(x + cardW / 2, y + cardH * 0.34, it.valueText, rows === 1 ? 18 : 15, { fill: C.ink, strike: crossed, maxLen: 14 });
      const subText = it.unit || it.label;
      if (subText) {
        body += svgText(x + cardW / 2, y + cardH * 0.68, subText, 11, { fill: crossed ? C.cross : C.muted, maxLen: 14 });
      }
      if (crossed) {
        body += '<line x1="' + r2(x + 10) + '" y1="' + r2(y + 10) + '" x2="' + r2(x + cardW - 10) + '" y2="' + r2(y + cardH - 10) + '" stroke="' + C.cross + '" stroke-width="3" stroke-linecap="round"/>';
        body += '<line x1="' + r2(x + cardW - 10) + '" y1="' + r2(y + 10) + '" x2="' + r2(x + 10) + '" y2="' + r2(y + cardH - 10) + '" stroke="' + C.cross + '" stroke-width="3" stroke-linecap="round"/>';
        body += svgBadge(x + cardW - 10, y + 2, "✕", C.cross);
      } else {
        body += svgBadge(x + cardW - 10, y + 2, pendingExtra ? "?" : "●", pendingExtra ? C.amber : C.blue);
      }
    }

    // Bottom unit/expression summary pill.
    const pillY = SVG_H - 34;
    const footerText = d.expression
      ? (showCrossout ? "Keep: " + d.expression : "Question unit: " + (d.questionUnit || "check labels"))
      : (d.questionUnit ? "Question asks for: " + d.questionUnit : (showCrossout ? "✕ Crossed clues are set aside" : "Find which clues match the question"));
    body += '<rect x="52" y="' + (pillY - 12) + '" width="' + (SVG_W - 104) + '" height="28" rx="14" fill="' +
      (isFocus ? C.orangeSoft : C.surface) + '" stroke="' + (isFocus ? C.orange : C.border) + '" stroke-width="' + (isFocus ? 2 : 1.4) + '"/>';
    body += svgText(SVG_W / 2, pillY + 2, footerText, 12, { fill: isFocus ? C.orange : C.ink, maxLen: 42 });

    return wrapSvg(SVG_W, SVG_H, body, plan.title + " clue sorting", o);
  }

  function drawBlocks(cx, y, count, kind, color, maxDraw) {
    const n = Math.max(0, Math.floor(count));
    if (n === 0) return "";
    let out = "";
    const drawN = Math.min(n, maxDraw);
    if (kind === "H") {
      const size = 22, perRow = 3, gap = 4;
      for (let i = 0; i < drawN; i++) {
        const col = i % perRow, row = Math.floor(i / perRow);
        const bx = cx - ((Math.min(drawN, perRow) * (size + gap) - gap) / 2) + col * (size + gap);
        const by = y + row * (size + gap);
        out += '<rect x="' + r2(bx) + '" y="' + r2(by) + '" width="' + size + '" height="' + size + '" rx="3" fill="' + C.purpleSoft + '" stroke="' + color + '" stroke-width="1.8"/>';
      }
    } else if (kind === "T") {
      const rw = 8, rh = 30, gap = 4;
      const totalW = drawN * rw + (drawN - 1) * gap;
      for (let i = 0; i < drawN; i++) {
        const bx = cx - totalW / 2 + i * (rw + gap);
        out += '<rect x="' + r2(bx) + '" y="' + r2(y) + '" width="' + rw + '" height="' + rh + '" rx="2" fill="' + C.blueSoft + '" stroke="' + color + '" stroke-width="1.6"/>';
        out += '<line x1="' + r2(bx) + '" y1="' + r2(y + rh / 2) + '" x2="' + r2(bx + rw) + '" y2="' + r2(y + rh / 2) + '" stroke="' + color + '" stroke-width="0.9"/>';
      }
    } else {
      const s = 10, perRow = 5, gap = 3;
      const cols = Math.min(drawN, perRow);
      const startX = cx - (cols * s + (cols - 1) * gap) / 2;
      for (let i = 0; i < drawN; i++) {
        const col = i % perRow, row = Math.floor(i / perRow);
        const bx = startX + col * (s + gap);
        const by = y + row * (s + gap);
        out += '<rect x="' + r2(bx) + '" y="' + r2(by) + '" width="' + s + '" height="' + s + '" rx="2" fill="' + C.tealSoft + '" stroke="' + color + '" stroke-width="1.5"/>';
      }
    }
    if (n > maxDraw) {
      out += svgText(cx, y + 40, "×" + n, 11, { fill: color, maxLen: 8 });
    }
    return out;
  }

  function renderPlaceValueSvg(plan, stepIdx, uid, o) {
    const d = plan.data;
    const isFocus = stepIdx === plan.focusIndex;
    const cols = d.showHundreds
      ? [{ key: "H", label: "■ Hundreds", color: C.purple }, { key: "T", label: "● Tens", color: C.blue }, { key: "O", label: "▲ Ones", color: C.teal }]
      : [{ key: "T", label: "● Tens", color: C.blue }, { key: "O", label: "▲ Ones", color: C.teal }];

    const padX = 28;
    const usableW = SVG_W - padX * 2;
    const colW = usableW / cols.length;
    let body = svgDefs(uid);

    // Draw column frames.
    for (let i = 0; i < cols.length; i++) {
      const col = cols[i];
      const cx = padX + i * colW;
      const isColFocus = isFocus && (
        (plan.errorTag === "place_value") ||
        (plan.errorTag === "no_regroup" && (col.key === "O" || col.key === "T"))
      );
      body += '<rect x="' + r2(cx + 4) + '" y="18" width="' + r2(colW - 8) + '" height="142" rx="12" fill="' +
        (isColFocus && plan.errorTag === "no_regroup" && col.key === "O" ? "url(#sc-dots-" + uid + ")" : C.surface) +
        '" stroke="' + (isColFocus ? C.orange : col.color) + '" stroke-width="' + (isColFocus ? 2.6 : 1.6) + '"/>';
      body += svgText(cx + colW / 2, 34, col.label, 12.5, { fill: isColFocus ? C.orange : col.color, maxLen: 16 });
      body += '<line x1="' + r2(cx + 12) + '" y1="47" x2="' + r2(cx + colW - 12) + '" y2="47" stroke="' + C.border + '" stroke-width="1.2"/>';

      const midX = cx + colW / 2;
      if (d.mode === "single") {
        const cnt = col.key === "H" ? d.h : (col.key === "T" ? d.t : d.o);
        body += drawBlocks(midX, 62, cnt, col.key, col.color, col.key === "H" ? 6 : 9);
        body += svgText(midX, 140, String(cnt), 16, { fill: C.ink, maxLen: 4 });
      } else {
        const topCnt = col.key === "H" ? d.aH : (col.key === "T" ? d.aT : d.aO);
        const botCnt = col.key === "H" ? d.bH : (col.key === "T" ? d.bT : d.bO);
        body += drawBlocks(midX, 56, topCnt, col.key, col.color, col.key === "H" ? 4 : (col.key === "T" ? 6 : 10));
        body += svgText(midX, 102, d.op + " " + botCnt, 12, { fill: C.muted, maxLen: 8 });
        body += drawBlocks(midX, 114, botCnt, col.key, col.color, col.key === "H" ? 3 : (col.key === "T" ? 6 : 10));
      }
    }

    // Curved trade arrow when regrouping applies.
    if (d.regroup && cols.length >= 2) {
      const tensCenter = padX + (cols.length - 2) * colW + colW / 2;
      const onesCenter = padX + (cols.length - 1) * colW + colW / 2;
      const arrowY = 50;
      const fromX = d.op === "−" ? tensCenter + 12 : onesCenter - 12;
      const toX = d.op === "−" ? onesCenter - 12 : tensCenter + 12;
      const midX = (fromX + toX) / 2;
      const label = d.op === "−" ? "1 ten → 10" : "10 → 1 ten";
      body += '<path d="M' + r2(fromX) + " " + (arrowY + 8) + " Q" + r2(midX) + " 4 " + r2(toX) + " " + (arrowY + 8) +
        '" fill="none" stroke="' + C.orange + '" stroke-width="3" stroke-dasharray="5 3"/>';
      body += '<rect x="' + r2(midX - 42) + '" y="10" width="84" height="20" rx="10" fill="' + C.orange + '"/>';
      body += svgText(midX, 20, label, 10.5, { fill: C.surface, maxLen: 14 });
    }

    const eqText = d.mode === "single"
      ? (d.showHundreds ? d.h + " hundreds, " + d.t + " tens, " + d.o + " ones" : d.t + " tens, " + d.o + " ones")
      : (d.a + " " + d.op + " " + d.b + (d.regroup ? "  ◆ trade 10" : ""));
    body += svgText(SVG_W / 2, SVG_H - 16, eqText, 13, { fill: isFocus ? C.orange : C.ink, maxLen: 44 });
    return wrapSvg(SVG_W, SVG_H, body, plan.title + " place value chart", o);
  }

  function renderEqualGroupsSvg(plan, stepIdx, uid, o) {
    const d = plan.data;
    const isFocus = stepIdx === plan.focusIndex;
    const showGroups = Math.min(d.groups, 6);
    const hasLeftover = d.remainder > 0 || plan.errorTag === "remainder_drop" || plan.errorTag === "remainder_ignore";
    const rightSpace = hasLeftover ? 116 : 24;
    const leftX = 20;
    const availW = SVG_W - leftX - rightSpace;
    const cols = Math.min(showGroups, 3);
    const rows = Math.ceil(showGroups / cols);
    const gap = 10;
    const trayW = (availW - gap * (cols - 1)) / cols;
    const trayH = rows === 1 ? 104 : 64;
    const startY = rows === 1 ? 36 : 22;
    let body = svgDefs(uid);

    for (let g = 0; g < showGroups; g++) {
      const col = g % cols, row = Math.floor(g / cols);
      const gx = leftX + col * (trayW + gap);
      const gy = startY + row * (trayH + gap);
      body += '<rect x="' + r2(gx) + '" y="' + r2(gy) + '" width="' + r2(trayW) + '" height="' + r2(trayH) +
        '" rx="12" fill="' + C.blueSoft + '" stroke="' + C.blue + '" stroke-width="2"/>';
      body += svgText(gx + trayW / 2, gy + 14, d.groupUnit + " " + (g + 1), 10.5, { fill: C.blue, maxLen: 14 });

      const drawDots = Math.min(d.perGroup, 10);
      const perDotRow = Math.max(2, Math.min(5, drawDots));
      const dotR = rows === 1 ? 5.5 : 4.2;
      const stepDot = dotR * 2.5;
      const dotStartY = gy + (rows === 1 ? 42 : 31);
      for (let k = 0; k < drawDots; k++) {
        const dc = k % perDotRow, dr = Math.floor(k / perDotRow);
        const rowLen = Math.min(perDotRow, drawDots - dr * perDotRow);
        const dx = gx + trayW / 2 - ((rowLen - 1) * stepDot) / 2 + dc * stepDot;
        const dy = dotStartY + dr * stepDot;
        body += '<circle cx="' + r2(dx) + '" cy="' + r2(dy) + '" r="' + dotR + '" fill="' + C.teal + '" stroke="' + C.surface + '" stroke-width="1"/>';
      }
      if (d.perGroup > 10) {
        body += svgText(gx + trayW / 2, gy + trayH - 13, d.perGroup + " " + d.unit, 10, { fill: C.ink, maxLen: 14 });
      }
    }
    if (d.groups > showGroups) {
      body += svgText(leftX + availW / 2, startY + rows * (trayH + gap) + 2, "+ " + (d.groups - showGroups) + " more " + d.groupUnit + "s", 11, { fill: C.muted, maxLen: 26 });
    }

    // Leftover tray on the right with stippled pattern & triangle symbols (never color alone).
    if (hasLeftover) {
      const rx = SVG_W - rightSpace + 12;
      const rw = rightSpace - 28;
      const highlightRem = isFocus || plan.errorTag === "remainder_drop" || plan.errorTag === "remainder_ignore";
      body += '<rect x="' + r2(rx) + '" y="30" width="' + r2(rw) + '" height="' + (d.remainderMode === "round_up" ? 86 : 114) +
        '" rx="12" fill="url(#sc-dots-' + uid + ')" stroke="' + (highlightRem ? C.orange : C.amber) +
        '" stroke-width="' + (highlightRem ? 3 : 2) + '" stroke-dasharray="6 4"/>';
      body += svgText(rx + rw / 2, 46, "▲ Leftover", 11, { fill: highlightRem ? C.orange : C.amber, maxLen: 14 });

      const drawRem = Math.min(d.remainder, 8);
      if (drawRem > 0) {
        for (let i = 0; i < drawRem; i++) {
          const tc = i % 2, tr = Math.floor(i / 2);
          const tx = rx + rw / 2 + (drawRem === 1 ? 0 : (tc === 0 ? -13 : 13));
          const ty = 64 + tr * 15;
          body += '<polygon points="' + r2(tx) + "," + (ty - 6) + " " + r2(tx + 6.5) + "," + (ty + 5) + " " + r2(tx - 6.5) + "," + (ty + 5) +
            '" fill="' + C.orange + '" stroke="' + C.surface + '" stroke-width="1"/>';
        }
      } else {
        body += svgText(rx + rw / 2, 76, "0 left", 11.5, { fill: C.muted, maxLen: 10 });
      }
      if (d.remainder > 8) {
        body += svgText(rx + rw / 2, 118, d.remainder + " left", 10.5, { fill: C.orange, maxLen: 12 });
      }
      if (highlightRem) body += svgBadge(rx + rw - 8, 30, "◆", C.orange);
      if (d.remainderMode === "round_up" && d.remainder > 0) {
        body += '<rect x="' + r2(rx) + '" y="124" width="' + r2(rw) + '" height="24" rx="8" fill="' + C.orangeSoft + '" stroke="' + C.orange + '" stroke-width="1.8" stroke-dasharray="4 3"/>';
        body += svgText(rx + rw / 2, 136, "+1 group?", 10.5, { fill: C.orange, maxLen: 12 });
      }
    }

    const summary = d.remainder > 0
      ? (d.total + " " + d.unit + " = " + d.groups + " × " + d.perGroup + " + " + d.remainder + " leftover")
      : (d.total + " " + d.unit + " = " + d.groups + " × " + d.perGroup);
    body += svgText(SVG_W / 2, SVG_H - 16, summary, 12.5, { fill: isFocus ? C.orange : C.ink, maxLen: 46 });
    return wrapSvg(SVG_W, SVG_H, body, plan.title + " equal groups", o);
  }

  function renderGenericStepsSvg(plan, stepIdx, uid, o) {
    const steps = plan.steps;
    const count = Math.min(steps.length, 6);
    const cols = count <= 4 ? count : Math.ceil(count / 2);
    const rows = Math.ceil(count / cols);
    const padX = 20, gapX = 16, gapY = 18;
    const cardW = (SVG_W - padX * 2 - gapX * (cols - 1)) / cols;
    const cardH = rows === 1 ? 92 : 60;
    const startY = rows === 1 ? 42 : 22;
    let body = svgDefs(uid);

    for (let i = 0; i < count; i++) {
      const st = steps[i];
      const col = i % cols, row = Math.floor(i / cols);
      const x = padX + col * (cardW + gapX);
      const y = startY + row * (cardH + gapY);
      const isCur = i === stepIdx;
      const isDone = i < stepIdx;
      const isFocus = i === plan.focusIndex;

      const fill = isFocus
        ? (isCur ? "url(#sc-grid-" + uid + ")" : C.orangeSoft)
        : (isCur ? C.blueSoft : (isDone ? C.tealSoft : C.surface));
      const stroke = isFocus ? C.orange : (isCur ? C.blue : (isDone ? C.teal : C.border));
      body += '<rect x="' + r2(x) + '" y="' + r2(y) + '" width="' + r2(cardW) + '" height="' + r2(cardH) +
        '" rx="12" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + (isCur || isFocus ? 3 : 1.8) + '"' +
        (isFocus && !isCur ? ' stroke-dasharray="6 3"' : "") + "/>";

      const badgeFill = isFocus ? C.orange : (isCur ? C.blue : (isDone ? C.teal : C.muted));
      const badgeSym = isFocus ? "◆" : (isDone ? "✓" : String(i + 1));
      body += svgBadge(x + cardW / 2, y + 18, badgeSym, badgeFill);
      body += svgText(x + cardW / 2, y + (rows === 1 ? 52 : 42), st.label, rows === 1 ? 11.5 : 10.2, { fill: C.ink, maxLen: cols >= 4 ? 14 : 20 });
      if (rows === 1 && isFocus) {
        body += svgText(x + cardW / 2, y + 74, "Check here", 10, { fill: C.orange, maxLen: 14 });
      }
      if (col < cols - 1 && i < count - 1) {
        const ax = x + cardW + 2, ay = y + cardH / 2;
        body += '<path d="M' + r2(ax) + " " + r2(ay) + " L" + r2(ax + gapX - 5) + " " + r2(ay) + '" stroke="' + C.muted + '" stroke-width="2.2" stroke-linecap="round"/>';
        body += '<path d="M' + r2(ax + gapX - 9) + " " + r2(ay - 4) + " L" + r2(ax + gapX - 3) + " " + r2(ay) + " L" + r2(ax + gapX - 9) + " " + (r2(ay + 4)) + '" fill="none" stroke="' + C.muted + '" stroke-width="2"/>';
      }
    }

    const footer = plan.equation
      ? ("Equation: " + plan.equation)
      : ("Step " + (stepIdx + 1) + " of " + steps.length + (stepIdx === plan.focusIndex ? "  ◆ Key clue" : ""));
    body += svgText(SVG_W / 2, SVG_H - 16, footer, 12.5, { fill: stepIdx === plan.focusIndex ? C.orange : C.muted, maxLen: 46 });
    return wrapSvg(SVG_W, SVG_H, body, plan.title + " step guide", o);
  }

  let svgUidCounter = 0;

  function renderSVG(inputPlan, stepIndex, opts) {
    const plan = inputPlan && Array.isArray(inputPlan.steps) && inputPlan.data && MODEL_SET.has(inputPlan.model)
      ? inputPlan
      : buildPlan(inputPlan, opts);
    const idx = clamp(Math.floor(finiteNum(stepIndex, plan.focusIndex)), 0, Math.max(0, plan.steps.length - 1));
    const o = {
      reduceMotion: detectReduceMotion(opts),
      highContrast: detectHighContrast(opts)
    };
    svgUidCounter = (svgUidCounter + 1) % 1000000;
    const uid = "u" + svgUidCounter;

    if (plan.model === "bar_model") return renderBarModelSvg(plan, idx, uid, o);
    if (plan.model === "number_line") return renderNumberLineSvg(plan, idx, uid, o);
    if (plan.model === "extra_number_crossout") return renderExtraNumberSvg(plan, idx, uid, o);
    if (plan.model === "place_value_regroup") return renderPlaceValueSvg(plan, idx, uid, o);
    if (plan.model === "equal_groups") return renderEqualGroupsSvg(plan, idx, uid, o);
    return renderGenericStepsSvg(plan, idx, uid, o);
  }

  /* ---------- Keyboard / Switch-Safe State Machine ---------- */

  function createSession(inputPlan, opts) {
    const o = asObj(opts) || {};
    const plan = inputPlan && Array.isArray(inputPlan.steps) && inputPlan.data && MODEL_SET.has(inputPlan.model)
      ? inputPlan
      : buildPlan(inputPlan, o);
    const reduceMotion = detectReduceMotion(o);
    const highContrast = detectHighContrast(o);
    const total = plan.steps.length;
    const startIdx = o.startAtFocus
      ? plan.focusIndex
      : clamp(Math.floor(finiteNum(o.initialStep, 0)), 0, Math.max(0, total - 1));

    let cur = startIdx;
    let announceCount = 0;
    let lastAction = "init";
    let lastSpoken = plan.saySteps[cur] || "";
    const onChange = typeof o.onChange === "function" ? o.onChange : null;
    const onSpeak = typeof o.onSpeak === "function" ? o.onSpeak : null;

    function snapshot() {
      const step = plan.steps[cur];
      return {
        model: plan.model,
        title: plan.title,
        problem: plan.problem,
        errorTag: plan.errorTag,
        currentStep: cur,
        totalSteps: total,
        focusIndex: plan.focusIndex,
        isFirst: cur <= 0,
        isLast: cur >= total - 1,
        isFocusStep: cur === plan.focusIndex,
        reduceMotion,
        highContrast,
        step,
        sayText: plan.saySteps[cur] || "",
        saySteps: plan.saySteps.slice(),
        announceCount,
        lastAction,
        lastSpoken,
        svg: renderSVG(plan, cur, { reduceMotion, highContrast })
      };
    }

    function emit(speak) {
      const st = snapshot();
      if (speak && onSpeak) {
        try { onSpeak(st.sayText, st); } catch (_) {}
      }
      if (onChange) {
        try { onChange(st); } catch (_) {}
      }
      return st;
    }

    function next() {
      if (cur < total - 1) {
        cur += 1;
        announceCount += 1;
        lastAction = "next";
        lastSpoken = plan.saySteps[cur] || "";
        return emit(true);
      }
      lastAction = "boundary_end";
      return emit(false);
    }

    function prev() {
      if (cur > 0) {
        cur -= 1;
        announceCount += 1;
        lastAction = "prev";
        lastSpoken = plan.saySteps[cur] || "";
        return emit(true);
      }
      lastAction = "boundary_start";
      return emit(false);
    }

    function repeat() {
      announceCount += 1;
      lastAction = "repeat";
      lastSpoken = plan.saySteps[cur] || "";
      return emit(true);
    }

    function goTo(index) {
      const n = finiteNum(index, NaN);
      if (!Number.isFinite(n)) return snapshot();
      const target = clamp(Math.floor(n), 0, Math.max(0, total - 1));
      cur = target;
      announceCount += 1;
      lastAction = "goto";
      lastSpoken = plan.saySteps[cur] || "";
      return emit(true);
    }

    function jumpToFocus() {
      cur = plan.focusIndex;
      announceCount += 1;
      lastAction = "focus";
      lastSpoken = plan.saySteps[cur] || "";
      return emit(true);
    }

    function handleKey(evOrKey) {
      const isObj = !!evOrKey && typeof evOrKey === "object";
      const key = isObj ? String(evOrKey.key || "") : String(evOrKey || "");
      const targetTag = isObj && evOrKey.target && evOrKey.target.tagName
        ? String(evOrKey.target.tagName).toUpperCase()
        : "";
      if (targetTag === "INPUT" || targetTag === "TEXTAREA" || targetTag === "SELECT") {
        return { handled: false, state: snapshot() };
      }

      let st = null;
      if (key === "ArrowRight" || key === "ArrowDown" || key === "n" || key === "N") {
        st = next();
      } else if (key === "ArrowLeft" || key === "ArrowUp" || key === "p" || key === "P") {
        st = prev();
      } else if (key === "r" || key === "R") {
        st = repeat();
      } else if (key === "Home") {
        st = goTo(0);
      } else if (key === "End") {
        st = goTo(total - 1);
      } else if (key === "f" || key === "F") {
        st = jumpToFocus();
      } else {
        return { handled: false, state: snapshot() };
      }

      if (isObj && typeof evOrKey.preventDefault === "function") {
        try { evOrKey.preventDefault(); } catch (_) {}
      }
      return { handled: true, state: st };
    }

    return {
      plan,
      getState: snapshot,
      next,
      prev,
      repeat,
      goTo,
      jumpToFocus,
      handleKey
    };
  }

  /* ---------- Accessible HTML Markup & Optional DOM Mount ---------- */

  function renderWidgetHTML(inputPlan, stateOrOpts) {
    const isState = stateOrOpts && typeof stateOrOpts === "object" && typeof stateOrOpts.currentStep === "number";
    const plan = inputPlan && Array.isArray(inputPlan.steps) && inputPlan.data && MODEL_SET.has(inputPlan.model)
      ? inputPlan
      : buildPlan(inputPlan, stateOrOpts);
    const st = isState ? stateOrOpts : createSession(plan, stateOrOpts).getState();

    const classes = ["sd-step-coach"];
    if (st.reduceMotion) classes.push("is-reduce-motion");
    if (st.highContrast) classes.push("is-high-contrast");
    if (st.isFocusStep) classes.push("is-focus-step");

    const dots = plan.steps.map(function (step, i) {
      const cls = ["sd-sc-dot"];
      if (i === st.currentStep) cls.push("is-current");
      if (i === st.focusIndex) cls.push("is-focus");
      if (i < st.currentStep) cls.push("is-done");
      const sym = i === st.focusIndex ? "◆ " : (i < st.currentStep ? "✓ " : "");
      return (
        '<button type="button" class="' + cls.join(" ") + '" data-sc-step="' + i + '"' +
        ' aria-label="Step ' + (i + 1) + (i === st.focusIndex ? ", key clue" : "") + ': ' + escText(step.label, 48) + '"' +
        (i === st.currentStep ? ' aria-current="step"' : "") +
        ' style="min-width:44px;min-height:44px">' + sym + (i + 1) + "</button>"
      );
    }).join("");

    return (
      '<section class="' + classes.join(" ") + '" role="region"' +
      ' aria-label="' + escText(plan.title, 72) + '">' +
      '  <div class="sd-sc-head">' +
      '    <h3 class="sd-sc-title">' + escText(plan.title, 72) + "</h3>" +
      '    <span class="sd-sc-progress">Step ' + (st.currentStep + 1) + " of " + st.totalSteps + "</span>" +
      "  </div>" +
      (plan.problem ? '  <p class="sd-sc-problem">' + escText(plan.problem, 220) + "</p>" : "") +
      '  <div class="sd-sc-stage">' + st.svg + "</div>" +
      '  <div class="sd-sc-card" aria-live="polite" aria-atomic="true">' +
      '    <div class="sd-sc-step-label">' + (st.isFocusStep ? "◆ " : "") + escText(st.step.label, 72) + "</div>" +
      (st.step.text ? '    <p class="sd-sc-step-text">' + escText(st.step.text, 240) + "</p>" : "") +
      (st.step.equation ? '    <div class="sd-sc-eq">' + escText(st.step.equation, 64) + "</div>" : "") +
      "  </div>" +
      '  <nav class="sd-sc-dots" aria-label="Steps">' + dots + "</nav>" +
      '  <div class="sd-sc-controls" role="group" aria-label="Step controls">' +
      '    <button type="button" class="sd-sc-btn" data-sc-action="prev" aria-label="Previous step"' +
      (st.isFirst ? ' disabled aria-disabled="true"' : "") +
      ' style="min-width:44px;min-height:44px">◀ Previous</button>' +
      '    <button type="button" class="sd-sc-btn sd-sc-repeat" data-sc-action="repeat" aria-label="Repeat this step"' +
      ' style="min-width:44px;min-height:44px">↻ Repeat</button>' +
      (st.isLast
        ? '    <button type="button" class="sd-sc-btn sd-sc-next sd-sc-done" data-sc-action="done" aria-label="Back to my question"' +
          ' style="min-width:44px;min-height:44px">Back to my question ✓</button>'
        : '    <button type="button" class="sd-sc-btn sd-sc-next" data-sc-action="next" aria-label="Next step"' +
          ' style="min-width:44px;min-height:44px">Next ▶</button>') +
      "  </div>" +
      "</section>"
    );
  }

  function ensureStyles(doc) {
    if (!doc || !doc.head || typeof doc.getElementById !== "function") return;
    if (doc.getElementById("sd-step-coach-styles")) return;
    const style = doc.createElement("style");
    style.id = "sd-step-coach-styles";
    style.textContent = [
      ".sd-step-coach{font-family:" + FONT + ";background:#ffffff;color:" + C.ink + ";border:2px solid " + C.border + ";border-radius:16px;padding:14px;max-width:460px;box-sizing:border-box}",
      ".sd-step-coach.is-high-contrast{border:3px solid #000000;color:#000000}",
      ".sd-step-coach.is-reduce-motion,.sd-step-coach.is-reduce-motion *{transition:none!important;animation:none!important}",
      "@media (prefers-reduced-motion:reduce){.sd-step-coach,.sd-step-coach *{transition:none!important;animation:none!important}}",
      ".sd-sc-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}",
      ".sd-sc-title{margin:0;font-size:1.15rem;line-height:1.25}",
      ".sd-sc-progress{font-size:0.95rem;font-weight:700;color:" + C.blue + ";white-space:nowrap}",
      ".sd-sc-problem{margin:0 0 8px;font-size:1.1rem;color:" + C.muted + "}",
      ".sd-sc-stage{margin:0 0 10px}",
      ".sd-sc-card{background:" + C.panel + ";border:2px solid " + C.border + ";border-radius:12px;padding:12px 14px;margin-bottom:10px}",
      ".sd-step-coach.is-focus-step .sd-sc-card{border-color:" + C.orange + ";background:" + C.orangeSoft + "}",
      ".sd-sc-step-label{font-weight:800;font-size:1.1rem;margin-bottom:4px}",
      ".sd-sc-step-text{margin:0;font-size:1.1rem;line-height:1.4}",
      ".sd-sc-eq{margin-top:6px;font-weight:800;font-size:1.1rem;color:" + C.blue + "}",
      ".sd-sc-dots{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}",
      ".sd-sc-dot,.sd-sc-btn{min-width:44px;min-height:44px;padding:8px 12px;border-radius:10px;border:2px solid " + C.blue + ";background:#ffffff;color:" + C.ink + ";font:700 1rem " + FONT + ";cursor:pointer;touch-action:manipulation}",
      ".sd-sc-dot.is-focus{border-color:" + C.orange + "}",
      ".sd-sc-dot.is-current{background:" + C.blue + ";color:#ffffff}",
      ".sd-sc-dot.is-focus.is-current{background:" + C.orange + ";border-color:" + C.ink + "}",
      ".sd-sc-btn.sd-sc-done{background:" + C.teal + ";border-color:" + C.teal + ";color:#ffffff}",
      ".sd-sc-btn:disabled{opacity:0.7;border-style:dashed;cursor:not-allowed}",
      ".sd-sc-btn:focus-visible,.sd-sc-dot:focus-visible,.sd-step-coach:focus-visible{outline:3px solid " + C.orange + ";outline-offset:2px}",
      ".sd-sc-controls{display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap}",
      ".sd-sc-controls .sd-sc-btn{flex:1 1 0}"
    ].join("\n");
    try { doc.head.appendChild(style); } catch (_) {}
  }

  function defaultSpeak(text, st) {
    try {
      const A = root && root.SD && root.SD.A;
      if (!A || typeof A.say !== "function" || A.on === false) return;
      if (st && st.step && Number.isInteger(st.currentStep) && Number.isInteger(st.totalSteps)) {
        const parts = buildSayPartsForStep(st.step, st.currentStep, st.totalSteps, st.focusIndex, st.errorTag);
        if (parts.length) { A.say(parts, true); return; }
      }
      A.say(text, true);
    } catch (_) {}
  }

  function mount(container, inputPlan, opts) {
    const o = asObj(opts) || {};
    const speaker = typeof o.speak === "function" ? o.speak : (o.autoSpeak === false ? null : defaultSpeak);
    const session = createSession(inputPlan, Object.assign({}, o, {
      onSpeak: speaker ? function (text, st) { speaker(text, st); } : null
    }));

    const doc = root && root.document;
    if (!container || !doc || typeof container.innerHTML !== "string") {
      return {
        el: null,
        session,
        render: function () { return renderWidgetHTML(session.plan, session.getState()); },
        update: function (nextPlan, nextOpts) { return mount(null, nextPlan, nextOpts); },
        destroy: function () {}
      };
    }

    ensureStyles(doc);
    let activeSession = session;

    function paint() {
      const prevEl = doc.activeElement;
      const inCoach = !!(prevEl && typeof container.contains === "function" && container.contains(prevEl));
      const act = inCoach && prevEl.getAttribute ? prevEl.getAttribute("data-sc-action") : null;
      const step = inCoach && prevEl.getAttribute ? prevEl.getAttribute("data-sc-step") : null;
      const st = activeSession.getState();
      container.innerHTML = renderWidgetHTML(activeSession.plan, st);
      if (!inCoach || typeof container.querySelector !== "function") return;
      const tryFocus = (sel) => {
        const el = container.querySelector(sel);
        if (el && !el.disabled && typeof el.focus === "function") { el.focus(); return true; }
        return false;
      };
      if (act && tryFocus('[data-sc-action="' + act + '"]')) return;
      if (step != null && tryFocus('[data-sc-step="' + step + '"]')) return;
      tryFocus('[data-sc-action="done"]') || tryFocus('[data-sc-action="next"]') || tryFocus('[data-sc-action="prev"]') || tryFocus('[data-sc-action="repeat"]');
    }

    function onClick(ev) {
      const tgt = ev && ev.target;
      const btn = tgt && typeof tgt.closest === "function" ? tgt.closest("button") : null;
      if (!btn || btn.disabled) return;
      const act = btn.getAttribute && btn.getAttribute("data-sc-action");
      const stepAttr = btn.getAttribute && btn.getAttribute("data-sc-step");
      if (act === "prev") { activeSession.prev(); paint(); }
      else if (act === "next") { activeSession.next(); paint(); }
      else if (act === "repeat") { activeSession.repeat(); }
      else if (act === "done") { if (typeof o.onDone === "function") o.onDone(activeSession.getState()); }
      else if (stepAttr != null) { activeSession.goTo(Number(stepAttr)); paint(); }
    }

    function onKeyDown(ev) {
      const res = activeSession.handleKey(ev);
      if (res.handled && res.state.lastAction !== "repeat") paint();
    }

    if (typeof container.addEventListener === "function") {
      container.addEventListener("click", onClick);
      container.addEventListener("keydown", onKeyDown);
    }
    paint();

    return {
      el: container,
      get session() { return activeSession; },
      render: function () { return renderWidgetHTML(activeSession.plan, activeSession.getState()); },
      update: function (nextPlan, nextOpts) {
        activeSession = createSession(nextPlan, Object.assign({}, o, nextOpts || {}, {
          onSpeak: speaker ? function (text, st) { speaker(text, st); } : null
        }));
        paint();
        return activeSession;
      },
      destroy: function () {
        if (typeof container.removeEventListener === "function") {
          container.removeEventListener("click", onClick);
          container.removeEventListener("keydown", onKeyDown);
        }
        container.innerHTML = "";
      }
    };
  }

  const StepCoach = {
    MODELS,
    ERROR_TAGS: SUPPORTED_ERRORS,
    MIN_TARGET_PX: 44,
    normErrTag,
    scrubKidText,
    esc,
    buildPlan,
    renderSVG,
    renderWidgetHTML,
    createSession,
    mount
  };

  if (root) {
    const SD = (root.SD = root.SD || {});
    SD.StepCoach = StepCoach;
  }
  if (typeof module === "object" && module && module.exports) {
    module.exports = StepCoach;
  }
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : null));

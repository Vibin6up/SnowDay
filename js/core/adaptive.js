/* Snow Day core: pure invisible adaptive learning helpers (SD.Adaptive).
   Tracks a per-skill rolling window (last 6 tries) keyed by opaque 8-hex tokens (D60/D73),
   escalates scaffolding after 1/2/3 misses, validates the closed misconception tag list,
   weights repeated misconceptions for bag shuffling, and computes teacher-lockable invisible
   tier steps (D81) with zero UI text, badges, or raw grade labels. */
(function (root) {
  "use strict";

  const WINDOW_SIZE = 6;
  const SCAFFOLD_WINDOW = 4;
  const STEP_MIN_TRIES = 10;
  const STEP_MIN_SESSIONS = 2;
  const STEP_DOWN_RATE = 0.55;
  const STEP_UP_RATE = 0.90;
  const FLUENCY_MULT = 2.5;
  const MAX_MS_SAMPLES = 20;
  const MAX_MS = 600000;
  const MAX_SESSIONS = 8;
  const MAX_SESSION_LEN = 32;

  const GRADES = Object.freeze(["K", 1, 2, 3, 4, 5]);
  const TOOLS = Object.freeze(["SD.MathTools", "SD.Whiteboard"]);
  const HEX8 = /^[0-9a-f]{8}$/;

  // Closed misconception tag list: Catalog::MISTAKES + L-08/L-19 tags.
  const ERR_TAGS = Object.freeze([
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
  ]);
  const ERR_TAG_SET = new Set(ERR_TAGS);

  const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

  /** Validate and normalize a misconception tag against the closed list; unknowns map to "other". */
  function normErrTag(tag) {
    if (typeof tag !== "string") return "other";
    const t = tag.trim().toLowerCase();
    return ERR_TAG_SET.has(t) ? t : "other";
  }

  /** Return an opaque 8-hex skill token matching SD.Q.code(id, "*"). Existing 8-hex tokens stay unchanged. */
  function tokenOf(skillKey) {
    if (typeof skillKey !== "string" || !skillKey) return "";
    if (HEX8.test(skillKey)) return skillKey;
    let h = 0x811c9dc5;
    const s = skillKey + ":*";
    for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
    return (h >>> 0).toString(16).padStart(8, "0");
  }

  function normMs(ms) {
    if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0) return null;
    return Math.min(MAX_MS, Math.round(ms));
  }

  function normStepMiss(stepMiss) {
    if (typeof stepMiss !== "number" || !Number.isInteger(stepMiss) || stepMiss < 0) return null;
    return stepMiss;
  }

  function normSession(session) {
    if (session == null || session === "") return null;
    const s = String(session).trim().slice(0, MAX_SESSION_LEN);
    return s || null;
  }

  function normGrade(g) {
    if (g === "K") return "K";
    if (typeof g === "number" && Number.isInteger(g) && g >= 1 && g <= 5) return g;
    return null;
  }

  function isKnownErr(err) {
    return typeof err === "string" && ERR_TAG_SET.has(err);
  }

  function getBucket(state, skillKey) {
    if (!state || typeof state !== "object" || Array.isArray(state)) return null;
    const key = tokenOf(skillKey);
    if (!key || !hasOwn(state, key)) return null;
    const b = state[key];
    return b && typeof b === "object" && !Array.isArray(b) ? b : null;
  }

  function readTries(bucket) {
    return bucket && Array.isArray(bucket.tries) ? bucket.tries : [];
  }

  function readStats(bucket) {
    const raw = bucket && bucket.stats && typeof bucket.stats === "object" ? bucket.stats : {};
    return {
      n: typeof raw.n === "number" && Number.isFinite(raw.n) && raw.n > 0 ? Math.floor(raw.n) : 0,
      ok: typeof raw.ok === "number" && Number.isFinite(raw.ok) && raw.ok > 0 ? Math.floor(raw.ok) : 0,
      ms: Array.isArray(raw.ms) ? raw.ms.filter((v) => typeof v === "number" && Number.isFinite(v) && v >= 0) : [],
      sessions: Array.isArray(raw.sessions) ? raw.sessions.filter((s) => typeof s === "string" && s.length > 0) : []
    };
  }

  function cloneState(state) {
    const out = {};
    if (state && typeof state === "object" && !Array.isArray(state)) {
      for (const k of Object.keys(state)) {
        if (HEX8.test(k) && state[k] && typeof state[k] === "object") out[k] = state[k];
      }
    }
    return out;
  }

  /**
   * Purely record one try under the skill's opaque token.
   * Returns a new state object with a 6-try rolling window plus non-rushed fluency counters.
   */
  function record(state, skillKey, entry) {
    const key = tokenOf(skillKey);
    const out = cloneState(state);
    if (!key || !entry || typeof entry !== "object") return out;

    const prev = hasOwn(out, key) ? out[key] : null;
    const ok = !!entry.ok;
    const err = ok ? null : (entry.err == null ? null : normErrTag(entry.err));
    const ms = normMs(entry.ms);
    const stepMiss = ok ? null : normStepMiss(entry.stepMiss);
    const rushed = !!entry.rushed;
    const session = normSession(entry.session);

    const nextTries = readTries(prev).slice(-(WINDOW_SIZE - 1));
    nextTries.push({ ok, err, ms, stepMiss, rushed, session });

    const stats = readStats(prev);
    let nextStats = stats;
    if (!rushed) {
      const nextMs = ms === null ? stats.ms.slice() : stats.ms.slice(-(MAX_MS_SAMPLES - 1)).concat(ms);
      const nextSessions = stats.sessions.slice();
      if (session && !nextSessions.includes(session)) {
        if (nextSessions.length >= MAX_SESSIONS) nextSessions.shift();
        nextSessions.push(session);
      }
      nextStats = {
        n: stats.n + 1,
        ok: stats.ok + (ok ? 1 : 0),
        ms: nextMs,
        sessions: nextSessions
      };
    }

    out[key] = { tries: nextTries, stats: nextStats };
    return out;
  }

  function mostFrequent(list) {
    const counts = new Map();
    let bestVal = null;
    let bestCount = 0;
    for (const v of list) {
      const c = (counts.get(v) || 0) + 1;
      counts.set(v, c);
      // >= breaks ties in favor of the most recent occurrence.
      if (c >= bestCount) {
        bestCount = c;
        bestVal = v;
      }
    }
    return { value: bestVal, count: bestCount };
  }

  function noneScaffold(missesInLast4) {
    return {
      stage: 0,
      action: "none",
      err: null,
      stepMiss: null,
      offerTool: false,
      tools: [],
      reduceDistractors: false,
      triggerRefresher: false,
      missesInLast4
    };
  }

  /**
   * Escalation helper over the last 4 tries:
   *  - 3+ misses in last 4 tries -> trigger refresher at failed step index (stepMiss).
   *  - 2+ misses with same closed-list err in last 4 tries -> offer visual tool + distractor reduction hint.
   *  - 1 miss (most recent) with closed-list err -> highlight matching step.
   */
  function scaffoldFor(state, skillKey) {
    const tries = readTries(getBucket(state, skillKey));
    if (!tries.length) return noneScaffold(0);

    const recent4 = tries.slice(-SCAFFOLD_WINDOW);
    const misses4 = recent4.filter((t) => !t.ok);
    const missCount = misses4.length;

    if (missCount >= 3) {
      const knownErrs = misses4.map((t) => t.err).filter(isKnownErr);
      const steps = misses4.map((t) => normStepMiss(t.stepMiss)).filter((v) => v !== null);
      const topErr = knownErrs.length ? mostFrequent(knownErrs).value : (misses4.some((t) => t.err === "other") ? "other" : null);
      const topStep = steps.length ? mostFrequent(steps).value : null;
      return {
        stage: 3,
        action: "refresher",
        err: topErr,
        stepMiss: topStep,
        offerTool: true,
        tools: TOOLS.slice(),
        reduceDistractors: true,
        triggerRefresher: true,
        missesInLast4: missCount
      };
    }

    const knownErrs = misses4.map((t) => t.err).filter(isKnownErr);
    if (knownErrs.length >= 2) {
      const top = mostFrequent(knownErrs);
      if (top.count >= 2) {
        const matchSteps = misses4
          .filter((t) => t.err === top.value)
          .map((t) => normStepMiss(t.stepMiss))
          .filter((v) => v !== null);
        const allSteps = misses4.map((t) => normStepMiss(t.stepMiss)).filter((v) => v !== null);
        const stepMiss = matchSteps.length ? matchSteps[matchSteps.length - 1] : (allSteps.length ? allSteps[allSteps.length - 1] : null);
        return {
          stage: 2,
          action: "offer_tool",
          err: top.value,
          stepMiss,
          offerTool: true,
          tools: TOOLS.slice(),
          reduceDistractors: true,
          triggerRefresher: false,
          missesInLast4: missCount
        };
      }
    }

    const last = tries[tries.length - 1];
    if (last && !last.ok && isKnownErr(last.err)) {
      return {
        stage: 1,
        action: "highlight_step",
        err: last.err,
        stepMiss: normStepMiss(last.stepMiss),
        offerTool: false,
        tools: [],
        reduceDistractors: false,
        triggerRefresher: false,
        missesInLast4: missCount
      };
    }

    return noneScaffold(missCount);
  }

  function median(values) {
    if (!values.length) return null;
    const sorted = values.slice().sort((a, b) => a - b);
    const mid = sorted.length >> 1;
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  /**
   * Invisible tier step (D81). Strictly respects opts.levelLock and default-off opts.autoStepEnabled.
   * Returns { grade, changed, reason } with opaque reason codes and zero UI text or badges.
   */
  function nextGrade(state, skillKey, curGrade, opts) {
    const o = opts && typeof opts === "object" ? opts : {};
    const grade = normGrade(curGrade);
    if (grade === null) return { grade: curGrade, changed: false, reason: "invalid_input" };
    if (o.levelLock) return { grade, changed: false, reason: "locked" };
    if (o.autoStepEnabled !== true) return { grade, changed: false, reason: "disabled" };

    const stats = readStats(getBucket(state, skillKey));
    if (stats.n < STEP_MIN_TRIES || stats.sessions.length < STEP_MIN_SESSIONS) {
      return { grade, changed: false, reason: "insufficient_data" };
    }

    const idx = GRADES.indexOf(grade);
    const rate = stats.ok / stats.n;

    if (rate < STEP_DOWN_RATE) {
      if (idx === 0) return { grade, changed: false, reason: "at_floor" };
      if (idx === 1 && o.allowK !== true) return { grade, changed: false, reason: "at_floor" };
      return { grade: GRADES[idx - 1], changed: true, reason: "step_down" };
    }

    if (rate >= STEP_UP_RATE) {
      if (idx >= GRADES.length - 1) return { grade, changed: false, reason: "at_ceiling" };
      if (typeof o.readFloorMs !== "number" || !Number.isFinite(o.readFloorMs) || o.readFloorMs <= 0) {
        return { grade, changed: false, reason: "hold" };
      }
      const med = median(stats.ms);
      if (med !== null && med <= o.readFloorMs * FLUENCY_MULT) {
        return { grade: GRADES[idx + 1], changed: true, reason: "step_up" };
      }
      return { grade, changed: false, reason: "hold" };
    }

    return { grade, changed: false, reason: "hold" };
  }

  /** Return 2 when a repeated closed-list misconception exists in the rolling window (isTricky), else 1. */
  function skillWeight(state, skillKey) {
    const tries = readTries(getBucket(state, skillKey));
    const seen = new Set();
    for (const t of tries) {
      if (!t.ok && isKnownErr(t.err)) {
        if (seen.has(t.err)) return 2;
        seen.add(t.err);
      }
    }
    return 1;
  }

  const Adaptive = {
    WINDOW_SIZE,
    SCAFFOLD_WINDOW,
    STEP_MIN_TRIES,
    STEP_MIN_SESSIONS,
    GRADES,
    ERR_TAGS,
    tokenOf,
    normErrTag,
    record,
    scaffoldFor,
    nextGrade,
    skillWeight
  };

  if (root) {
    const SD = (root.SD = root.SD || {});
    SD.Adaptive = Adaptive;
  }
  if (typeof module === "object" && module && module.exports) {
    module.exports = Adaptive;
  }
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : null));

/* Snow Day core: AAA Winter Weather Director (Wave 5 #20).
   Pure, zero-DOM, zero-Three.js cinematic winter story-arc state machine with
   zero per-frame allocations, teacher timeOfDay lock, calm/reduceMotion safety
   clamping, and deterministic server-synced sampling for multiplayer streets. */
window.SD = window.SD || {};
(function (SD) {
  "use strict";

  const TWO_PI = Math.PI * 2;
  const CALM_SNOW_MIN = 0.06;
  const CALM_SNOW_MAX = 0.28;
  const CALM_WIND_SCALE = 0.35;
  const CALM_WIND_MAX = 0.14;
  const CALM_FOG_MAX = 0.36;
  const CALM_TIME_SCALE = 0.5;
  const WIND_SWAY_X = 0.07;
  const WIND_SWAY_Z = 0.045;
  const GUST_SNOW_BOOST = 0.10;
  const GUST_WIND_X_BOOST = 0.18;
  const GUST_WIND_Z_BOOST = 0.09;
  const GUST_FOG_BOOST = 0.06;

  const MOODS = Object.freeze([
    "crisp_sunny",
    "golden_hour",
    "cozy_flurry",
    "aurora_twilight",
    "starlight_calm"
  ]);

  const TIME_OF_DAY_MODES = Object.freeze([
    "cycle",
    "morning",
    "midday",
    "afternoon",
    "twilight"
  ]);

  /* Story-arc mood keyframes. skyPreset aligns with SD.E.ENVS in engine.js. */
  const MOOD_PRESETS = Object.freeze({
    crisp_sunny: Object.freeze({
      mood: "crisp_sunny",
      skyPreset: "midday",
      snowRate: 0.22,
      windX: 0.18,
      windZ: 0.06,
      fogDensity: 0.18,
      aurora01: 0.0,
      lampWarmth01: 0.05,
      hearthGlow01: 0.25,
      soundMood: "crisp_day",
      durationSec: 180,
      transitionSec: 36
    }),
    golden_hour: Object.freeze({
      mood: "golden_hour",
      skyPreset: "afternoon",
      snowRate: 0.30,
      windX: 0.22,
      windZ: -0.10,
      fogDensity: 0.26,
      aurora01: 0.0,
      lampWarmth01: 0.42,
      hearthGlow01: 0.50,
      soundMood: "golden_breeze",
      durationSec: 150,
      transitionSec: 36
    }),
    cozy_flurry: Object.freeze({
      mood: "cozy_flurry",
      skyPreset: "afternoon",
      snowRate: 0.78,
      windX: 0.48,
      windZ: 0.26,
      fogDensity: 0.58,
      aurora01: 0.0,
      lampWarmth01: 0.72,
      hearthGlow01: 0.88,
      soundMood: "cozy_flurry",
      durationSec: 150,
      transitionSec: 36
    }),
    aurora_twilight: Object.freeze({
      mood: "aurora_twilight",
      skyPreset: "twilight",
      snowRate: 0.38,
      windX: 0.16,
      windZ: 0.12,
      fogDensity: 0.34,
      aurora01: 0.95,
      lampWarmth01: 0.96,
      hearthGlow01: 0.94,
      soundMood: "aurora_hush",
      durationSec: 180,
      transitionSec: 36
    }),
    starlight_calm: Object.freeze({
      mood: "starlight_calm",
      skyPreset: "twilight",
      snowRate: 0.16,
      windX: 0.06,
      windZ: 0.03,
      fogDensity: 0.20,
      aurora01: 0.42,
      lampWarmth01: 1.0,
      hearthGlow01: 1.0,
      soundMood: "starlight_calm",
      durationSec: 180,
      transitionSec: 36
    })
  });

  /* Teacher timeOfDay locked states: never overridden by the story arc. */
  const LOCKED_PRESETS = Object.freeze({
    morning: Object.freeze({
      mood: "crisp_sunny",
      skyPreset: "morning",
      snowRate: 0.20,
      windX: 0.14,
      windZ: 0.05,
      fogDensity: 0.18,
      aurora01: 0.0,
      lampWarmth01: 0.08,
      hearthGlow01: 0.25,
      soundMood: "crisp_day"
    }),
    midday: Object.freeze({
      mood: "crisp_sunny",
      skyPreset: "midday",
      snowRate: 0.16,
      windX: 0.12,
      windZ: 0.04,
      fogDensity: 0.14,
      aurora01: 0.0,
      lampWarmth01: 0.0,
      hearthGlow01: 0.20,
      soundMood: "crisp_day"
    }),
    afternoon: Object.freeze({
      mood: "golden_hour",
      skyPreset: "afternoon",
      snowRate: 0.28,
      windX: 0.20,
      windZ: -0.08,
      fogDensity: 0.26,
      aurora01: 0.0,
      lampWarmth01: 0.42,
      hearthGlow01: 0.50,
      soundMood: "golden_breeze"
    }),
    twilight: Object.freeze({
      mood: "aurora_twilight",
      skyPreset: "twilight",
      snowRate: 0.30,
      windX: 0.14,
      windZ: 0.10,
      fogDensity: 0.32,
      aurora01: 0.85,
      lampWarmth01: 0.96,
      hearthGlow01: 0.94,
      soundMood: "aurora_hush"
    })
  });

  const MOOD_LIST = new Array(MOODS.length);
  const MOOD_STARTS = new Array(MOODS.length);
  let CYCLE_DURATION_SEC = 0;
  for (let i = 0; i < MOODS.length; i++) {
    const p = MOOD_PRESETS[MOODS[i]];
    MOOD_LIST[i] = p;
    MOOD_STARTS[i] = CYCLE_DURATION_SEC;
    CYCLE_DURATION_SEC += p.durationSec;
  }
  const BASE_OMEGA = TWO_PI / CYCLE_DURATION_SEC;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smootherstep(t) {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  function posMod(x, m) {
    const r = x % m;
    return r < 0 ? r + m : r;
  }

  function hashSeed(seed) {
    let h = (Number(seed) || 0) | 0;
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return (h ^ (h >>> 16)) >>> 0;
  }

  function normalizeTimeOfDay(raw) {
    if (typeof raw !== "string") return "cycle";
    const s = raw.trim().toLowerCase();
    if (s === "morning" || s === "midday" || s === "afternoon" || s === "twilight" || s === "cycle") return s;
    if (s === "day") return "morning";
    if (s === "dusk") return "twilight";
    return "cycle";
  }

  function readSaveTimeOfDay() {
    const sv = SD.save;
    const st = sv && sv.settings;
    if (!st || typeof st.timeOfDay !== "string") return "cycle";
    return normalizeTimeOfDay(st.timeOfDay);
  }

  function readSaveCalm() {
    const sv = SD.save;
    const st = sv && sv.settings;
    if (st && st.calmMode) return true;
    return !!(SD.Access && typeof SD.Access.is === "function" && SD.Access.is("sensoryCalm"));
  }

  function readEngineReduceMotion() {
    return !!(SD.E && SD.E.reduceMotion);
  }

  function createDescriptor() {
    return {
      mood: "crisp_sunny",
      nextMood: "golden_hour",
      blend01: 0,
      skyPreset: "midday",
      snowRate: 0.22,
      windX: 0.18,
      windZ: 0.06,
      fogDensity: 0.18,
      aurora01: 0,
      lampWarmth01: 0.05,
      hearthGlow01: 0.25,
      soundMood: "crisp_day"
    };
  }

  function writeClampedOutput(out, snowRate, windX, windZ, fogDensity, aurora01, lampWarmth01, hearthGlow01, gentle) {
    if (gentle) {
      snowRate = clamp(snowRate, CALM_SNOW_MIN, CALM_SNOW_MAX);
      windX *= CALM_WIND_SCALE;
      windZ *= CALM_WIND_SCALE;
      const mag = Math.sqrt(windX * windX + windZ * windZ);
      if (mag > CALM_WIND_MAX) {
        const s = CALM_WIND_MAX / mag;
        windX *= s;
        windZ *= s;
      }
      fogDensity = clamp(fogDensity, 0, CALM_FOG_MAX);
    } else {
      snowRate = clamp(snowRate, 0, 1);
      fogDensity = clamp(fogDensity, 0, 1);
    }
    out.snowRate = snowRate;
    out.windX = windX;
    out.windZ = windZ;
    out.fogDensity = fogDensity;
    out.aurora01 = clamp(aurora01, 0, 1);
    out.lampWarmth01 = clamp(lampWarmth01, 0, 1);
    out.hearthGlow01 = clamp(hearthGlow01, 0, 1);
  }

  function evaluateLocked(out, locked, cycleSec, seedHash, gentle) {
    const phaseA = ((seedHash >>> 8) & 0xffff) * (TWO_PI / 65536);
    const phaseB = ((seedHash >>> 16) & 0xffff) * (TWO_PI / 65536);
    const u = cycleSec * BASE_OMEGA;
    const swayX = Math.sin(u * 23 + phaseA) * WIND_SWAY_X * (gentle ? 0.35 : 0.65);
    const swayZ = Math.sin(u * 41 + phaseB) * WIND_SWAY_Z * (gentle ? 0.35 : 0.65);

    out.mood = locked.mood;
    out.nextMood = locked.mood;
    out.blend01 = 0;
    out.skyPreset = locked.skyPreset;
    out.soundMood = locked.soundMood;

    writeClampedOutput(
      out,
      locked.snowRate,
      locked.windX + swayX,
      locked.windZ + swayZ,
      locked.fogDensity,
      locked.aurora01,
      locked.lampWarmth01,
      locked.hearthGlow01,
      gentle
    );
    return out;
  }

  function evaluateCycle(out, cycleSec, seedHash, gentle) {
    const count = MOOD_LIST.length;
    let idx = 0;
    for (let i = count - 1; i >= 0; i--) {
      if (cycleSec >= MOOD_STARTS[i]) {
        idx = i;
        break;
      }
    }
    const cur = MOOD_LIST[idx];
    const nextIdx = idx + 1 < count ? idx + 1 : 0;
    const next = MOOD_LIST[nextIdx];
    const tInMood = cycleSec - MOOD_STARTS[idx];
    const holdSec = cur.durationSec - cur.transitionSec;
    const blend01 = tInMood <= holdSec ? 0 : smootherstep((tInMood - holdSec) / cur.transitionSec);

    const u = cycleSec * BASE_OMEGA;
    const phaseA = ((seedHash >>> 8) & 0xffff) * (TWO_PI / 65536);
    const phaseB = ((seedHash >>> 16) & 0xffff) * (TWO_PI / 65536);
    const phaseG = ((seedHash >>> 4) & 0x0fff) * (TWO_PI / 4096);

    const swayX = Math.sin(u * 23 + phaseA) * WIND_SWAY_X + Math.sin(u * 53 + phaseB) * (WIND_SWAY_X * 0.35);
    const swayZ = Math.sin(u * 41 + phaseB) * WIND_SWAY_Z;

    /* Gentle flurry wave only when active and neither calm nor reduceMotion is on. */
    let gust = 0;
    if (!gentle) {
      let flurryWeight = 0;
      if (cur.mood === "cozy_flurry") flurryWeight = 1 - blend01;
      else if (next.mood === "cozy_flurry") flurryWeight = blend01;
      if (flurryWeight > 0) {
        const w = 0.5 + 0.5 * Math.sin(u * 13 + phaseG);
        gust = flurryWeight * w * w * w;
      }
    }

    const useNext = blend01 >= 0.5;
    out.mood = cur.mood;
    out.nextMood = next.mood;
    out.blend01 = blend01;
    out.skyPreset = useNext ? next.skyPreset : cur.skyPreset;
    out.soundMood = useNext ? next.soundMood : cur.soundMood;

    writeClampedOutput(
      out,
      lerp(cur.snowRate, next.snowRate, blend01) + gust * GUST_SNOW_BOOST,
      lerp(cur.windX, next.windX, blend01) + swayX + gust * GUST_WIND_X_BOOST,
      lerp(cur.windZ, next.windZ, blend01) + swayZ + gust * GUST_WIND_Z_BOOST,
      lerp(cur.fogDensity, next.fogDensity, blend01) + gust * GUST_FOG_BOOST,
      lerp(cur.aurora01, next.aurora01, blend01),
      lerp(cur.lampWarmth01, next.lampWarmth01, blend01),
      lerp(cur.hearthGlow01, next.hearthGlow01, blend01),
      gentle
    );
    return out;
  }

  function isFlurryMood(mood) {
    return mood === "cozy_flurry" || mood === "flurry";
  }

  function emitFlurryCaption() {
    if (SD.Captions && typeof SD.Captions.show === "function") {
      try { SD.Captions.show("flurry"); } catch (e) { /* captions optional */ }
    }
  }

  function create(opts) {
    const o = opts || {};
    const _state = createDescriptor();
    const _sampleState = createDescriptor();

    let _elapsed = 0;
    let _seed = Number.isFinite(o.seed) ? o.seed : 0;
    let _seedHash = hashSeed(_seed);
    let _overrideTod = o.timeOfDay != null ? normalizeTimeOfDay(o.timeOfDay) : "cycle";
    let _calm = typeof o.calm === "boolean" ? o.calm : null;
    let _reduceMotion = typeof o.reduceMotion === "boolean" ? o.reduceMotion : null;
    let _wasFlurry = false;

    function syncFlurryCaption(emit) {
      const nowFlurry = isFlurryMood(_state.mood);
      if (emit && nowFlurry && !_wasFlurry) {
        emitFlurryCaption();
      }
      _wasFlurry = nowFlurry;
    }

    function resolveTimeOfDay() {
      const saveTod = readSaveTimeOfDay();
      if (saveTod !== "cycle") return saveTod;
      return _overrideTod;
    }

    function resolveCalm() {
      return _calm === null ? readSaveCalm() : _calm;
    }

    function resolveReduceMotion() {
      return _reduceMotion === null ? readEngineReduceMotion() : _reduceMotion;
    }

    function evalInto(out, cycleSec, tod, gentle) {
      if (tod !== "cycle") {
        const locked = LOCKED_PRESETS[tod];
        if (locked) return evaluateLocked(out, locked, cycleSec, _seedHash, gentle);
      }
      return evaluateCycle(out, cycleSec, _seedHash, gentle);
    }

    function refreshState(emitCaption) {
      const tod = resolveTimeOfDay();
      const gentle = resolveCalm() || resolveReduceMotion();
      evalInto(_state, posMod(_elapsed, CYCLE_DURATION_SEC), tod, gentle);
      syncFlurryCaption(emitCaption !== false);
      return _state;
    }

    function update(dt) {
      const tod = resolveTimeOfDay();
      const gentle = resolveCalm() || resolveReduceMotion();
      const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
      const scale = gentle ? CALM_TIME_SCALE : 1;
      _elapsed = posMod(_elapsed + step * scale, CYCLE_DURATION_SEC);
      evalInto(_state, _elapsed, tod, gentle);
      syncFlurryCaption(true);
      return _state;
    }

    function sampleAtServerMs(serverMs, seed) {
      const ms = Number.isFinite(serverMs) ? serverMs : 0;
      const h = seed === undefined ? _seedHash : hashSeed(seed);
      const offsetSec = (h / 4294967296) * CYCLE_DURATION_SEC;
      const cycleSec = posMod(ms * 0.001 + offsetSec, CYCLE_DURATION_SEC);
      const tod = resolveTimeOfDay();
      const gentle = resolveCalm() || resolveReduceMotion();
      if (tod !== "cycle") {
        const locked = LOCKED_PRESETS[tod];
        if (locked) return evaluateLocked(_sampleState, locked, cycleSec, h, gentle);
      }
      return evaluateCycle(_sampleState, cycleSec, h, gentle);
    }

    function syncToServerMs(serverMs, seed) {
      const ms = Number.isFinite(serverMs) ? serverMs : 0;
      if (seed !== undefined) {
        _seed = Number.isFinite(seed) ? seed : 0;
        _seedHash = hashSeed(_seed);
      }
      const offsetSec = (_seedHash / 4294967296) * CYCLE_DURATION_SEC;
      _elapsed = posMod(ms * 0.001 + offsetSec, CYCLE_DURATION_SEC);
      return refreshState();
    }

    function setTimeOfDay(tod) {
      _overrideTod = tod == null ? "cycle" : normalizeTimeOfDay(tod);
      return refreshState();
    }

    function setCalm(enabled) {
      _calm = enabled === null || enabled === undefined ? null : !!enabled;
      return refreshState();
    }

    function setReduceMotion(enabled) {
      _reduceMotion = !!enabled;
      return refreshState();
    }

    function setSeed(seed) {
      _seed = Number.isFinite(seed) ? seed : 0;
      _seedHash = hashSeed(_seed);
      return refreshState();
    }

    function setMood(moodName, progress01) {
      const idx = MOODS.indexOf(moodName);
      if (idx < 0) return refreshState();
      const frac = Number.isFinite(progress01) ? clamp(progress01, 0, 0.999999) : 0;
      _elapsed = MOOD_STARTS[idx] + MOOD_LIST[idx].durationSec * frac;
      return refreshState();
    }

    function reset(seed) {
      _elapsed = 0;
      if (seed !== undefined) {
        _seed = Number.isFinite(seed) ? seed : 0;
        _seedHash = hashSeed(_seed);
      }
      _overrideTod = "cycle";
      _calm = null;
      _reduceMotion = null;
      return refreshState(false);
    }

    refreshState(false);

    return {
      MOODS,
      TIME_OF_DAY_MODES,
      update,
      getState: () => _state,
      sampleAtServerMs,
      syncToServerMs,
      setTimeOfDay,
      getTimeOfDay: resolveTimeOfDay,
      setCalm,
      isCalm: resolveCalm,
      setReduceMotion,
      isReduceMotion: resolveReduceMotion,
      setSeed,
      setMood,
      reset,
      getMoods: () => MOODS,
      getMoodPreset: (name) => MOOD_PRESETS[name] || null,
      getCycleDuration: () => CYCLE_DURATION_SEC,
      create
    };
  }

  SD.WeatherDirector = create();
})(window.SD);

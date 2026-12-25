/* Snow Day core: AAA Winter Soundscape (pure Web Audio API, zero downloads, zero per-frame allocations).
 *
 * Exposes window.SD.Soundscape:
 *   init(ctx)                  build persistent winter wind + crystalline bell shimmer graph on ctx
 *   setMood(tod)               crossfade for "morning" | "midday" | "afternoon" | "twilight" | "night" | "aurora"
 *   setPaused(bool)            smoothly hush/resume ambient bed and gate foley
 *   setCalm(bool|null)         override sensoryCalm mode (null follows SD.Access.is("sensoryCalm"))
 *   syncDuck() / update(dt)    evaluate ducking/volume immediately (zero allocations; also polled softly)
 *   dispose()                  ramp down, stop all sources, disconnect all nodes, clear timers
 *   stepSurface(surface, spd)  tactile footstep for "snow" | "wood" | "ice" | "stone" mapped by speed01 (0..1)
 *   snowPack()                 soft double snow-compression crunch
 *   snowWhoosh()               gentle panning winter air swoosh
 *   snowSplat()                pillowy snowball puff-impact + powder scatter
 *   porchCreak()               warm flexing cabin porch-board creak
 *   lodgeChime()               wooden latch + warm brass cocoa-lodge door bell
 *   streakChime(step)          joyous major pentatonic ladder capped cleanly at 1..STREAK_MAX
 *   uiTick(kind)               soft warm marimba cue ("hover" | "press" | "confirm" | "back")
 *   playRideFoley(kind, spd)   ride-matched foley ("skates" | "skis" | "snowboard" | "snowmobile" | "reindeer")
 *   playPetQuirk(species)      gentle rate-limited melodic sparkle cue for pet idle quirks
 *   setLodgeWarmth(k)          cozy fireplace/lodge proximity warmth layer (0..1)
 *   getMood(), getLodgeWarmth(), isInitialized(), isPaused(), isCalm(), isDucked(), getState(), streakFreq(step)
 */
(function (SD) {
  "use strict";

  // Through SD.A.ambIn -> g.master (0.45) -> compressor (~+6 dB makeup) -> limiter: effective gain is ~0.90 (-0.9 dB),
  // matching the original direct-to-destination ambient level within ~1 dB without boosting the standalone fallback path.
  const WIND_BASE = 0.068;
  const SHIMMER_BASE = 0.024;
  const HEARTH_BASE = 0.062;
  const CALM_WIND_LP_MAX = 250; // sensoryCalm caps wind lowpass <= 250 Hz and silences shimmer
  const CALM_HEARTH_LP_MAX = 175;
  const HEARTH_CRACKLE_MIN_SEC = 0.9;
  const HEARTH_CRACKLE_MAX_SEC = 2.6;
  const PET_QUIRK_COOLDOWN_SEC = 1.8;
  const SFX_BUS_NORM = 1.65; // matches SD.A.sfxVolume() scale in js/core/audio.js
  const POLL_MS = 120;
  const STREAK_MAX = 12;

  // C5 major pentatonic ladder (2+ octaves), capped cleanly at STREAK_MAX = 12
  const PENT_OFFSETS = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26];
  const STREAK_FREQS = new Float64Array(STREAK_MAX);
  for (let i = 0; i < STREAK_MAX; i++) {
    STREAK_FREQS[i] = 440 * Math.pow(2, (72 + PENT_OFFSETS[i] - 69) / 12);
  }

  const MOOD_LIST = Object.freeze(["morning", "midday", "afternoon", "twilight", "night", "aurora"]);
  const SURFACE_LIST = Object.freeze(["snow", "wood", "ice", "stone"]);
  const RIDE_LIST = Object.freeze(["skates", "skis", "snowboard", "snowmobile", "reindeer"]);

  const RIDE_ALIASES = Object.freeze({
    skate: "skates",
    ice_skates: "skates",
    ski: "skis",
    board: "snowboard",
    snow_board: "snowboard",
    mobile: "snowmobile",
    snow_mobile: "snowmobile",
    sledmobile: "snowmobile",
    deer: "reindeer",
    holiday_reindeer: "reindeer"
  });

  // Gentle species-matched melodic sparkle motifs: [f1, f2, f3 (0=skip), dur, peak, ratio, cut]
  const PET_QUIRKS = Object.freeze({
    fox:      Object.freeze([1318.51, 1567.98, 1975.53, 0.22, 0.024, 2.0, 2600]),
    husky:    Object.freeze([587.33,  880.0,   0,       0.32, 0.026, 2.0, 1500]),
    owl:      Object.freeze([392.0,   293.66,  0,       0.36, 0.028, 1.0, 950]),
    penguin:  Object.freeze([1046.5,  1318.51, 1567.98, 0.18, 0.022, 3.0, 2400]),
    cat:      Object.freeze([880.0,   1318.51, 0,       0.24, 0.022, 2.0, 2200]),
    dog:      Object.freeze([523.25,  783.99,  0,       0.22, 0.026, 4.0, 1800]),
    bunny:    Object.freeze([1567.98, 1760.0,  0,       0.17, 0.019, 2.0, 2800]),
    bear:     Object.freeze([261.63,  392.0,   0,       0.30, 0.028, 4.0, 1100]),
    reindeer: Object.freeze([1760.0,  2637.02, 0,       0.24, 0.020, 1.47, 3200]),
    yeti:     Object.freeze([349.23,  523.25,  0,       0.28, 0.026, 2.0, 1200]),
    cardinal: Object.freeze([1174.66, 1479.98, 1760.0,  0.19, 0.022, 2.0, 2700]),
    snowman:  Object.freeze([783.99,  1046.5,  0,       0.20, 0.024, 4.0, 2000])
  });
  const DEFAULT_PET_QUIRK = Object.freeze([1046.5, 1318.51, 0, 0.22, 0.022, 2.0, 2200]);

  const MOOD_ALIASES = Object.freeze({
    dawn: "morning",
    sunrise: "morning",
    day: "midday",
    noon: "midday",
    golden: "afternoon",
    dusk: "twilight",
    sunset: "twilight",
    evening: "night",
    midnight: "night",
    northern: "aurora",
    lights: "aurora"
  });

  const MOODS = Object.freeze({
    morning: Object.freeze({
      windGain: 0.42, windLp: 310, windBp: 620, windBpQ: 1.8, lfoHz: 0.12, lfoDepth: 110,
      shimmerGain: 0.55, shimmerRate: 0.11, f1: 1046.5, f2: 1318.51, f3: 1567.98
    }),
    midday: Object.freeze({
      windGain: 0.34, windLp: 360, windBp: 740, windBpQ: 1.5, lfoHz: 0.15, lfoDepth: 130,
      shimmerGain: 0.40, shimmerRate: 0.13, f1: 1046.5, f2: 1567.98, f3: 2093.0
    }),
    afternoon: Object.freeze({
      windGain: 0.48, windLp: 340, windBp: 590, windBpQ: 2.0, lfoHz: 0.16, lfoDepth: 145,
      shimmerGain: 0.48, shimmerRate: 0.12, f1: 880.0, f2: 1318.51, f3: 1760.0
    }),
    twilight: Object.freeze({
      windGain: 0.56, windLp: 270, windBp: 470, windBpQ: 2.4, lfoHz: 0.11, lfoDepth: 120,
      shimmerGain: 0.68, shimmerRate: 0.10, f1: 698.46, f2: 1046.5, f3: 1396.91
    }),
    night: Object.freeze({
      windGain: 0.62, windLp: 225, windBp: 390, windBpQ: 2.7, lfoHz: 0.09, lfoDepth: 95,
      shimmerGain: 0.78, shimmerRate: 0.09, f1: 587.33, f2: 880.0, f3: 1318.51
    }),
    aurora: Object.freeze({
      windGain: 0.52, windLp: 250, windBp: 520, windBpQ: 3.1, lfoHz: 0.10, lfoDepth: 165,
      shimmerGain: 1.0, shimmerRate: 0.19, f1: 698.46, f2: 1046.5, f3: 1567.98
    })
  });

  // Pre-allocated surface profiles: cutoff increases, attack tightens, gain increases with speed01 (0..1)
  const SURFACES = Object.freeze({
    snow: Object.freeze({
      bpMin: 760, bpMax: 1950, q: 1.3, attMax: 0.014, attMin: 0.003, gainMin: 0.022, gainMax: 0.095,
      durMax: 0.092, durMin: 0.058, bodyF0: 125, bodyF1: 58, bodyGain: 0.42
    }),
    wood: Object.freeze({
      bpMin: 340, bpMax: 820, q: 3.2, attMax: 0.008, attMin: 0.0018, gainMin: 0.026, gainMax: 0.11,
      durMax: 0.086, durMin: 0.054, bodyF0: 155, bodyF1: 72, bodyGain: 0.56
    }),
    ice: Object.freeze({
      bpMin: 2600, bpMax: 5200, q: 3.8, attMax: 0.006, attMin: 0.0012, gainMin: 0.018, gainMax: 0.085,
      durMax: 0.062, durMin: 0.036, bodyF0: 2050, bodyF1: 1420, bodyGain: 0.30
    }),
    stone: Object.freeze({
      bpMin: 1050, bpMax: 2450, q: 2.4, attMax: 0.007, attMin: 0.0015, gainMin: 0.024, gainMax: 0.105,
      durMax: 0.068, durMin: 0.042, bodyF0: 190, bodyF1: 88, bodyGain: 0.46
    })
  });

  // Persistent runtime state (no per-frame allocations)
  let ctx = null;
  let initialized = false;
  let mood = "midday";
  let paused = false;
  let manualCalm = null; // null = follow SD.Access.is("sensoryCalm")
  let pollTimer = null;
  let ambUsesSharedIn = false;
  let foleyUsesSharedOut = false;

  // Deterministic lightweight jitter state (replaces Math.random churn, reproducible)
  let rngSeed = 0x2f6e2b1;
  let stepParity = 0;
  let rideParity = 0;
  let lodgeWarmth = 0;
  let crackleCooldown = 1.4;
  let lastPetQuirkAt = -999;
  let petQuirkCount = 0;

  // Persistent ambient & bus nodes
  let noiseBuf = null;
  let nodes = [];
  let sources = [];
  let windLp = null;
  let windBp = null;
  let windLpGain = null;
  let windBpGain = null;
  let windGain = null;
  let hearthLp = null;
  let hearthBp = null;
  let hearthGain = null;
  let gustLfo = null;
  let gustFreqGain = null;
  let gustAmpGain = null;
  let shimmerOsc1 = null;
  let shimmerOsc2 = null;
  let shimmerOsc3 = null;
  let shimmerLfo = null;
  let shimmerGain = null;
  let ambDuck = null;
  let ambBus = null;
  let foleyDuck = null;
  let foleyBus = null;

  // Cached targets to avoid redundant AudioParam scheduling
  let lastAmbTarget = -1;
  let lastFoleyTarget = -1;
  let lastDuckState = false;
  let lastSpeak = false;
  let lastCard = false;
  let lastQuiet = false;
  let lastCalm = false;

  // Pre-allocated scratch telemetry (zero per-frame allocations)
  const lastStep = { surface: "snow", speed01: 0, cutoff: 0, attack: 0, gain: 0, dur: 0 };
  const lastRide = { kind: "", speed01: 0, cutoff: 0, gain: 0, dur: 0 };
  const lastPetQuirk = { species: "", time: -999, count: 0 };

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function nextRand() {
    rngSeed = (Math.imul(rngSeed, 1664525) + 1013904223) >>> 0;
    return rngSeed / 4294967296;
  }

  function vary(amt) {
    return 1 + (nextRand() * 2 - 1) * amt;
  }

  function nowTime() {
    return ctx && typeof ctx.currentTime === "number" ? ctx.currentTime : 0;
  }

  function normalizeMood(tod) {
    if (typeof tod !== "string") return "midday";
    const key = tod.trim().toLowerCase();
    if (MOODS[key]) return key;
    if (MOOD_ALIASES[key]) return MOOD_ALIASES[key];
    return "midday";
  }

  function normalizeSurface(surface) {
    if (typeof surface !== "string") return "snow";
    const key = surface.trim().toLowerCase();
    return SURFACES[key] ? key : "snow";
  }

  function normalizeRide(kind) {
    if (typeof kind !== "string") return "";
    const key = kind.trim().toLowerCase();
    if (RIDE_LIST.indexOf(key) !== -1) return key;
    if (RIDE_ALIASES[key]) return RIDE_ALIASES[key];
    return "";
  }

  function disconnectSafe(n) {
    if (n && typeof n.disconnect === "function") {
      try { n.disconnect(); } catch (e) {}
    }
  }

  function bindAutoCleanup(src, n1, n2, n3, n4) {
    if (!src) return;
    src.onended = function () {
      src.onended = null;
      disconnectSafe(src);
      disconnectSafe(n1);
      disconnectSafe(n2);
      disconnectSafe(n3);
      disconnectSafe(n4);
    };
  }

  function safeRamp(param, target, now, tau) {
    if (!param) return;
    if (typeof param.setTargetAtTime === "function") {
      try {
        if (typeof param.cancelScheduledValues === "function") param.cancelScheduledValues(now);
        param.setTargetAtTime(target, now, tau);
        return;
      } catch (e) {}
    }
    if (typeof param.linearRampToValueAtTime === "function") {
      try {
        if (typeof param.setValueAtTime === "function") param.setValueAtTime(param.value, now);
        param.linearRampToValueAtTime(target, now + Math.max(0.01, tau * 3));
        return;
      } catch (e) {}
    }
    param.value = target;
  }

  function safeSet(param, val, now) {
    if (!param) return;
    if (typeof param.setValueAtTime === "function") {
      try { param.setValueAtTime(val, now); return; } catch (e) {}
    }
    param.value = val;
  }

  function safeExp(param, val, t) {
    if (!param) return;
    const v = val < 0.0001 ? 0.0001 : val;
    if (typeof param.exponentialRampToValueAtTime === "function") {
      try { param.exponentialRampToValueAtTime(v, t); return; } catch (e) {}
    }
    if (typeof param.linearRampToValueAtTime === "function") {
      try { param.linearRampToValueAtTime(v, t); return; } catch (e) {}
    }
    param.value = v;
  }

  function track(node) {
    nodes.push(node);
    return node;
  }

  function trackSrc(src) {
    sources.push(src);
    nodes.push(src);
    return src;
  }

  function buildNoiseBuffer(c) {
    const sr = c.sampleRate || 44100;
    const len = Math.max(1, Math.round(sr * 2));
    const buf = c.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let seed = 0x51a7f3c9;
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const white = (seed / 2147483648) - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      const pink = (b0 + b1 + b2 + white * 0.184) * 1.9;
      data[i] = pink < -1 ? -1 : pink > 1 ? 1 : pink;
    }
    return buf;
  }

  function readSpeaking() {
    return !!(SD.A && typeof SD.A.isSpeaking === "function" && SD.A.isSpeaking());
  }

  function readCardOpen() {
    return !!(SD.Q && typeof SD.Q.isOpen === "function" && SD.Q.isOpen());
  }

  function readAccessCalm() {
    return !!(SD.Access && typeof SD.Access.is === "function" && SD.Access.is("sensoryCalm"));
  }

  function readCalm() {
    return manualCalm !== null ? manualCalm : readAccessCalm();
  }

  function readQuietStart() {
    const isBlind = !!(SD.Access && typeof SD.Access.is === "function" && SD.Access.is("blind"));
    const apiQuiet = !!(SD.A && typeof SD.A.quiet === "function" && SD.A.quiet());
    const settingQuiet = !!(SD.save && SD.save.settings && SD.save.settings.quietStart) && !isBlind;
    return apiQuiet || settingQuiet;
  }

  function readHidden() {
    return typeof document !== "undefined" && !!document.hidden;
  }

  function readMusicVol() {
    if (SD.A && SD.A.on === false) return 0;
    const s = SD.save && SD.save.settings;
    if (s && s.music === false) return 0;
    if (SD.A && typeof SD.A.musicVolume === "function") {
      const v = +SD.A.musicVolume();
      return Number.isFinite(v) ? clamp(v, 0, 1) : 0;
    }
    if (s && typeof s.musicVolume === "number") return clamp(s.musicVolume, 0, 1);
    return 0.28;
  }

  function readSfxVol() {
    if (SD.A && SD.A.on === false) return 0;
    const s = SD.save && SD.save.settings;
    if (s && s.sound === false) return 0;
    if (SD.A && typeof SD.A.sfxVolume === "function") {
      const v = +SD.A.sfxVolume();
      return Number.isFinite(v) ? Math.max(0, v) : 0;
    }
    if (s && typeof s.sfxVolume === "number") return clamp(s.sfxVolume, 0, 1) * SFX_BUS_NORM;
    return 0.90 * SFX_BUS_NORM;
  }

  function targetWindLp(m, calm) {
    const warmed = m.windLp * (1 - lodgeWarmth * 0.34);
    return calm ? Math.min(warmed, CALM_WIND_LP_MAX) : warmed;
  }

  function targetWindGain(m) {
    // Stepping inside the cozy lodge gently hushes outside howling wind.
    return WIND_BASE * m.windGain * (1 - lodgeWarmth * 0.42);
  }

  function targetHearthGain(calm) {
    return HEARTH_BASE * lodgeWarmth * (calm ? 0.65 : 1.0);
  }

  function targetHearthLp(calm) {
    return calm ? CALM_HEARTH_LP_MAX : 220 + lodgeWarmth * 45;
  }

  function targetShimmerGain(m, calm) {
    return calm ? 0 : SHIMMER_BASE * m.shimmerGain * (1 - lodgeWarmth * 0.35);
  }

  function applyMoodParams(now, tau) {
    if (!initialized || !ctx) return;
    const m = MOODS[mood];
    const calm = readCalm();
    safeRamp(windLp.frequency, targetWindLp(m, calm), now, tau);
    safeRamp(windBp.frequency, m.windBp, now, tau);
    safeRamp(windBp.Q, m.windBpQ, now, tau);
    safeRamp(gustLfo.frequency, m.lfoHz, now, tau);
    safeRamp(gustFreqGain.gain, m.lfoDepth, now, tau);
    safeRamp(windGain.gain, targetWindGain(m), now, tau);
    if (hearthLp) safeRamp(hearthLp.frequency, targetHearthLp(calm), now, tau);
    if (hearthGain) safeRamp(hearthGain.gain, targetHearthGain(calm), now, tau);
    safeRamp(shimmerOsc1.frequency, m.f1, now, tau);
    safeRamp(shimmerOsc2.frequency, m.f2, now, tau);
    safeRamp(shimmerOsc3.frequency, m.f3, now, tau);
    safeRamp(shimmerLfo.frequency, m.shimmerRate, now, tau);
    safeRamp(shimmerGain.gain, targetShimmerGain(m, calm), now, tau);
  }

  function syncDuck(force) {
    const isSpeaking = readSpeaking();
    const cardOpen = readCardOpen();
    const quietStart = readQuietStart();
    const calm = readCalm();
    const hidden = readHidden();
    const mVol = readMusicVol();
    const sVol = readSfxVol();

    const calmChanged = calm !== lastCalm;
    lastSpeak = isSpeaking;
    lastCard = cardOpen;
    lastQuiet = quietStart;
    lastCalm = calm;
    lastDuckState = !!(paused || hidden || quietStart || isSpeaking || cardOpen || calm);

    let ambTarget = 0;
    if (!paused && !hidden && !quietStart && mVol > 0) {
      let factor = 1.0;
      if (isSpeaking) factor = Math.min(factor, 0.14);
      if (cardOpen) factor = Math.min(factor, 0.22);
      if (calm) factor *= 0.35;
      ambTarget = mVol * factor;
    }

    let foleyTarget = 0;
    if (!paused && !hidden && !quietStart && sVol > 0) {
      let fFactor = 1.0;
      if (isSpeaking) fFactor = Math.min(fFactor, 0.45);
      if (cardOpen) fFactor = Math.min(fFactor, 0.72);
      if (calm) fFactor *= 0.55;
      foleyTarget = foleyUsesSharedOut ? fFactor : clamp(sVol / SFX_BUS_NORM, 0, 1) * fFactor;
    }

    if (!initialized || !ctx) {
      lastAmbTarget = ambTarget;
      lastFoleyTarget = foleyTarget;
      return;
    }

    const now = nowTime();
    if (force || Math.abs(ambTarget - lastAmbTarget) > 0.0005) {
      const ambTau = ambTarget < lastAmbTarget || lastAmbTarget < 0 ? (quietStart ? 0.03 : 0.045) : 0.32;
      safeRamp(ambDuck.gain, ambTarget, now, ambTau);
      lastAmbTarget = ambTarget;
    }
    if (force || Math.abs(foleyTarget - lastFoleyTarget) > 0.0005) {
      const foleyTau = foleyTarget < lastFoleyTarget || lastFoleyTarget < 0 ? 0.035 : 0.18;
      safeRamp(foleyDuck.gain, foleyTarget, now, foleyTau);
      lastFoleyTarget = foleyTarget;
    }
    if (calmChanged) {
      const m = MOODS[mood];
      const filterTau = calm ? 0.18 : 0.45;
      safeRamp(windLp.frequency, targetWindLp(m, calm), now, filterTau);
      if (hearthLp) safeRamp(hearthLp.frequency, targetHearthLp(calm), now, filterTau);
      if (hearthGain) safeRamp(hearthGain.gain, targetHearthGain(calm), now, filterTau);
      safeRamp(shimmerGain.gain, targetShimmerGain(m, calm), now, filterTau);
    }
  }

  function foleyReady() {
    if (!initialized || !ctx || !noiseBuf || !foleyDuck) return false;
    if (paused || readHidden() || readQuietStart()) return false;
    const sVol = readSfxVol();
    if (sVol <= 0) return false;
    syncDuck(false);
    return lastFoleyTarget > 0.0001;
  }

  function playNoise(t, dur, peak, filterType, f0, f1, q, att, out) {
    const src = ctx.createBufferSource();
    const flt = ctx.createBiquadFilter();
    const g = ctx.createGain();
    src.buffer = noiseBuf;
    src.loop = true;
    flt.type = filterType;
    flt.Q.value = q;
    safeSet(flt.frequency, f0, t);
    if (f1 && f1 !== f0) safeExp(flt.frequency, f1, t + dur);
    const a = att > 0 ? Math.min(att, dur * 0.65) : 0.002;
    safeSet(g.gain, 0.0001, t);
    safeExp(g.gain, Math.max(peak, 0.0002), t + a);
    safeExp(g.gain, 0.0001, t + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(out || foleyDuck);
    bindAutoCleanup(src, flt, g);
    const offset = nextRand() * 1.4;
    try { src.start(t, offset); } catch (e) { src.start(t); }
    src.stop(t + dur + 0.04);
    return { src, flt, g };
  }

  function playTone(t, type, f0, f1, dur, peak, att, cut, out) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    let lp = null;
    osc.type = type;
    safeSet(osc.frequency, f0, t);
    if (f1 && f1 !== f0) safeExp(osc.frequency, f1, t + dur);
    const a = att > 0 ? Math.min(att, dur * 0.6) : 0.002;
    safeSet(g.gain, 0.0001, t);
    safeExp(g.gain, Math.max(peak, 0.0002), t + a);
    safeExp(g.gain, 0.0001, t + dur);
    if (cut) {
      lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = cut;
      osc.connect(lp);
      lp.connect(g);
    } else {
      osc.connect(g);
    }
    g.connect(out || foleyDuck);
    bindAutoCleanup(osc, lp, g);
    osc.start(t);
    osc.stop(t + dur + 0.04);
    return { osc, g };
  }

  function playFmBell(t, freq, dur, peak, ratio, idx, out, cut) {
    const car = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const mg = ctx.createGain();
    const g = ctx.createGain();
    let lp = null;
    car.type = "sine";
    mod.type = "sine";
    safeSet(car.frequency, freq, t);
    safeSet(mod.frequency, freq * ratio, t);
    safeSet(mg.gain, freq * idx, t);
    safeExp(mg.gain, Math.max(0.01, freq * idx * 0.04), t + Math.min(dur, 0.55));
    mod.connect(mg);
    mg.connect(car.frequency);
    safeSet(g.gain, 0.0001, t);
    safeExp(g.gain, Math.max(peak, 0.0002), t + 0.004);
    safeExp(g.gain, 0.0001, t + dur);
    if (cut) {
      lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = cut;
      car.connect(lp);
      lp.connect(g);
    } else {
      car.connect(g);
    }
    g.connect(out || foleyDuck);
    bindAutoCleanup(car, mod, mg, lp, g);
    car.start(t);
    mod.start(t);
    car.stop(t + dur + 0.04);
    mod.stop(t + dur + 0.04);
  }

  function makePan(startPan, endPan, t, dur) {
    if (typeof ctx.createStereoPanner !== "function") return foleyDuck;
    const p = ctx.createStereoPanner();
    safeSet(p.pan, startPan, t);
    if (endPan !== startPan && typeof p.pan.linearRampToValueAtTime === "function") {
      p.pan.linearRampToValueAtTime(endPan, t + dur);
    }
    p.connect(foleyDuck);
    return p;
  }

  function startPoll() {
    if (pollTimer) return;
    if (typeof setInterval !== "function") return;
    pollTimer = setInterval(() => {
      if (initialized) syncDuck(false);
    }, POLL_MS);
    if (pollTimer && typeof pollTimer.unref === "function") pollTimer.unref();
  }

  function stopPoll() {
    if (!pollTimer) return;
    try { clearInterval(pollTimer); } catch (e) {}
    pollTimer = null;
  }

  function dispose() {
    stopPoll();
    const now = nowTime();
    if (ambBus && ambBus.gain) safeRamp(ambBus.gain, 0, now, 0.025);
    if (foleyBus && foleyBus.gain) safeRamp(foleyBus.gain, 0, now, 0.025);
    for (let i = 0; i < sources.length; i++) {
      try { sources[i].stop(now); } catch (e) {}
    }
    for (let i = 0; i < nodes.length; i++) {
      try { nodes[i].disconnect(); } catch (e) {}
    }
    nodes.length = 0;
    sources.length = 0;
    noiseBuf = null;
    windLp = windBp = windLpGain = windBpGain = windGain = null;
    hearthLp = hearthBp = hearthGain = null;
    gustLfo = gustFreqGain = gustAmpGain = null;
    shimmerOsc1 = shimmerOsc2 = shimmerOsc3 = shimmerLfo = shimmerGain = null;
    ambDuck = ambBus = foleyDuck = foleyBus = null;
    ctx = null;
    initialized = false;
    ambUsesSharedIn = false;
    foleyUsesSharedOut = false;
    lastAmbTarget = -1;
    lastFoleyTarget = -1;
    lastCalm = false;
    lastPetQuirkAt = -999;
    crackleCooldown = 1.4;
  }

  function init(audioCtx) {
    const candidate = audioCtx || (SD.A && SD.A.ctx) || null;
    if (!candidate || typeof candidate.createGain !== "function" || typeof candidate.createBufferSource !== "function" ||
        typeof candidate.createOscillator !== "function" || typeof candidate.createBiquadFilter !== "function" ||
        typeof candidate.createBuffer !== "function") {
      return false;
    }
    if (initialized && ctx === candidate) {
      syncDuck(false);
      return true;
    }
    if (initialized) dispose();

    try {
      ctx = candidate;
      const now = nowTime();
      noiseBuf = buildNoiseBuffer(ctx);
      const m = MOODS[mood];
      const calmNow = readCalm();
      lastCalm = calmNow;

      // Ambient bus -> SD.A.ambIn (post-volume into master/compressor/limiter) when sharing AudioContext, else ctx.destination
      ambUsesSharedIn = !!(SD.A && SD.A.ctx === ctx && SD.A.ambIn);
      ambBus = track(ctx.createGain());
      ambDuck = track(ctx.createGain());
      ambBus.gain.value = 1;
      ambDuck.gain.value = 0;
      ambDuck.connect(ambBus);
      ambBus.connect(ambUsesSharedIn ? SD.A.ambIn : ctx.destination);

      // Foley bus -> SD.A.out when sharing AudioContext, else ctx.destination
      foleyUsesSharedOut = !!(SD.A && SD.A.ctx === ctx && SD.A.out);
      foleyBus = track(ctx.createGain());
      foleyDuck = track(ctx.createGain());
      foleyBus.gain.value = 1;
      foleyDuck.gain.value = 0;
      foleyDuck.connect(foleyBus);
      foleyBus.connect(foleyUsesSharedOut ? SD.A.out : ctx.destination);

      // Persistent winter wind bed (reused noise buffer + dual filters + organic gust LFO)
      const windSrc = trackSrc(ctx.createBufferSource());
      windSrc.buffer = noiseBuf;
      windSrc.loop = true;

      windLp = track(ctx.createBiquadFilter());
      windLp.type = "lowpass";
      windLp.Q.value = 0.85;
      windLp.frequency.value = targetWindLp(m, calmNow);

      windBp = track(ctx.createBiquadFilter());
      windBp.type = "bandpass";
      windBp.Q.value = m.windBpQ;
      windBp.frequency.value = m.windBp;

      windLpGain = track(ctx.createGain());
      windLpGain.gain.value = 0.56;
      windBpGain = track(ctx.createGain());
      windBpGain.gain.value = 0.44;
      windGain = track(ctx.createGain());
      windGain.gain.value = targetWindGain(m);

      gustLfo = trackSrc(ctx.createOscillator());
      gustLfo.type = "sine";
      gustLfo.frequency.value = m.lfoHz;
      gustFreqGain = track(ctx.createGain());
      gustFreqGain.gain.value = m.lfoDepth;
      gustAmpGain = track(ctx.createGain());
      gustAmpGain.gain.value = 0.16;

      gustLfo.connect(gustFreqGain);
      gustFreqGain.connect(windBp.frequency);
      gustLfo.connect(gustAmpGain);
      gustAmpGain.connect(windBpGain.gain);

      windSrc.connect(windLp);
      windLp.connect(windLpGain);
      windLpGain.connect(windGain);
      windSrc.connect(windBp);
      windBp.connect(windBpGain);
      windBpGain.connect(windGain);
      windGain.connect(ambDuck);

      // Persistent cozy fireplace/lodge warmth branch reusing windSrc (zero extra persistent sources)
      hearthLp = track(ctx.createBiquadFilter());
      hearthLp.type = "lowpass";
      hearthLp.Q.value = 0.7;
      hearthLp.frequency.value = targetHearthLp(calmNow);

      hearthBp = track(ctx.createBiquadFilter());
      hearthBp.type = "bandpass";
      hearthBp.Q.value = 1.1;
      hearthBp.frequency.value = 340;

      const hearthLpGain = track(ctx.createGain());
      hearthLpGain.gain.value = 0.78;
      const hearthBpGain = track(ctx.createGain());
      hearthBpGain.gain.value = 0.22;

      hearthGain = track(ctx.createGain());
      hearthGain.gain.value = targetHearthGain(calmNow);

      windSrc.connect(hearthLp);
      hearthLp.connect(hearthLpGain);
      hearthLpGain.connect(hearthGain);
      windSrc.connect(hearthBp);
      hearthBp.connect(hearthBpGain);
      hearthBpGain.connect(hearthGain);
      hearthGain.connect(ambDuck);

      // Persistent crystalline bell shimmer (3 pure harmonics gently modulated by slow drift LFO)
      shimmerGain = track(ctx.createGain());
      shimmerGain.gain.value = targetShimmerGain(m, calmNow);
      const sg1 = track(ctx.createGain());
      const sg2 = track(ctx.createGain());
      const sg3 = track(ctx.createGain());
      sg1.gain.value = 0.36;
      sg2.gain.value = 0.28;
      sg3.gain.value = 0.20;

      shimmerOsc1 = trackSrc(ctx.createOscillator());
      shimmerOsc2 = trackSrc(ctx.createOscillator());
      shimmerOsc3 = trackSrc(ctx.createOscillator());
      shimmerOsc1.type = "sine";
      shimmerOsc2.type = "sine";
      shimmerOsc3.type = "sine";
      shimmerOsc1.frequency.value = m.f1;
      shimmerOsc2.frequency.value = m.f2;
      shimmerOsc3.frequency.value = m.f3;

      shimmerLfo = trackSrc(ctx.createOscillator());
      shimmerLfo.type = "sine";
      shimmerLfo.frequency.value = m.shimmerRate;
      const sMod2 = track(ctx.createGain());
      const sMod3 = track(ctx.createGain());
      sMod2.gain.value = 0.16;
      sMod3.gain.value = -0.11;

      shimmerLfo.connect(sMod2);
      sMod2.connect(sg2.gain);
      shimmerLfo.connect(sMod3);
      sMod3.connect(sg3.gain);

      shimmerOsc1.connect(sg1);
      shimmerOsc2.connect(sg2);
      shimmerOsc3.connect(sg3);
      sg1.connect(shimmerGain);
      sg2.connect(shimmerGain);
      sg3.connect(shimmerGain);
      shimmerGain.connect(ambDuck);

      windSrc.start(now);
      gustLfo.start(now);
      shimmerOsc1.start(now);
      shimmerOsc2.start(now);
      shimmerOsc3.start(now);
      shimmerLfo.start(now);

      initialized = true;
      syncDuck(true);
      startPoll();
      return true;
    } catch (e) {
      dispose();
      return false;
    }
  }

  function setMood(tod) {
    mood = normalizeMood(tod);
    if (initialized && ctx) applyMoodParams(nowTime(), 0.55);
    return mood;
  }

  function setPaused(flag) {
    paused = !!flag;
    syncDuck(false);
    return paused;
  }

  function setCalm(flag) {
    manualCalm = flag === null || flag === undefined ? null : !!flag;
    syncDuck(false);
    return readCalm();
  }

  function setLodgeWarmth(k) {
    const v = +k;
    lodgeWarmth = Number.isFinite(v) ? clamp(v, 0, 1) : 0;
    if (initialized && ctx) {
      const now = nowTime();
      const calm = readCalm();
      const m = MOODS[mood];
      const tau = 0.35;
      if (hearthLp) safeRamp(hearthLp.frequency, targetHearthLp(calm), now, tau);
      if (hearthGain) safeRamp(hearthGain.gain, targetHearthGain(calm), now, tau);
      safeRamp(windLp.frequency, targetWindLp(m, calm), now, tau);
      safeRamp(windGain.gain, targetWindGain(m), now, tau);
      safeRamp(shimmerGain.gain, targetShimmerGain(m, calm), now, tau);
    }
    return lodgeWarmth;
  }

  function emitHearthCrackle() {
    if (!initialized || !ctx || !noiseBuf || !ambDuck) return;
    if (paused || readHidden() || readQuietStart() || readCalm()) return;
    if (lodgeWarmth < 0.25 || lastAmbTarget <= 0.001) return;
    const t = nowTime();
    const peak = 0.018 * lodgeWarmth * vary(0.25);
    const freq = (1650 + nextRand() * 1450);
    playNoise(t, 0.026, peak, "bandpass", freq, freq * 0.72, 3.2, 0.002, ambDuck);
    if (nextRand() < 0.42) {
      playNoise(t + 0.055 + nextRand() * 0.04, 0.018, peak * 0.65, "bandpass", freq * 1.18, 0, 3.6, 0.002, ambDuck);
    }
  }

  function update(dt) {
    if (!initialized) return;
    syncDuck(false);
    const step = +dt;
    if (lodgeWarmth >= 0.25 && !paused && !lastCalm && Number.isFinite(step) && step > 0) {
      crackleCooldown -= step > 0.1 ? 0.1 : step;
      if (crackleCooldown <= 0) {
        crackleCooldown = HEARTH_CRACKLE_MIN_SEC + (HEARTH_CRACKLE_MAX_SEC - HEARTH_CRACKLE_MIN_SEC) * nextRand();
        emitHearthCrackle();
      }
    }
  }

  function streakFreq(step) {
    const clamped = clamp(Math.floor(+step || 1), 1, STREAK_MAX);
    return STREAK_FREQS[clamped - 1];
  }

  /* ---------- Tactile Procedural Foley Bank ---------- */

  function stepSurface(surface, speed01) {
    if (!foleyReady()) return false;
    const key = normalizeSurface(surface);
    const p = SURFACES[key];
    const spd = speed01 === undefined || speed01 === null ? 0.5 : clamp(+speed01 || 0, 0, 1);
    const alt = stepParity ? 1.04 : 0.96;
    stepParity ^= 1;
    const k = alt * vary(0.035);
    const t = nowTime();

    const cutoff = (p.bpMin + (p.bpMax - p.bpMin) * spd) * k;
    const attack = p.attMax - (p.attMax - p.attMin) * spd;
    const gain = p.gainMin + (p.gainMax - p.gainMin) * spd;
    const dur = p.durMax - (p.durMax - p.durMin) * spd;

    lastStep.surface = key;
    lastStep.speed01 = spd;
    lastStep.cutoff = cutoff;
    lastStep.attack = attack;
    lastStep.gain = gain;
    lastStep.dur = dur;

    playNoise(t, dur, gain, "bandpass", cutoff, cutoff * 0.88, p.q, attack, foleyDuck);
    if (key === "snow") {
      playNoise(t + 0.018, dur * 0.82, gain * 0.72, "bandpass", cutoff * 1.32, 0, 1.4, attack, foleyDuck);
      playNoise(t, dur * 1.05, gain * p.bodyGain, "lowpass", 310 * k, 0, 0.8, attack, foleyDuck);
    } else if (key === "wood") {
      playTone(t, "triangle", p.bodyF0 * k, p.bodyF1 * k, dur, gain * p.bodyGain, attack, 640, foleyDuck);
    } else if (key === "ice") {
      playTone(t, "sine", p.bodyF0 * k, p.bodyF1 * k, dur * 0.78, gain * p.bodyGain, attack, 0, foleyDuck);
      playNoise(t + 0.008, dur * 0.65, gain * 0.32, "highpass", 4900, 0, 0.7, attack, foleyDuck);
    } else {
      playTone(t, "sine", p.bodyF0 * k, p.bodyF1 * k, dur * 0.85, gain * p.bodyGain, attack, 520, foleyDuck);
    }
    return true;
  }

  function snowPack() {
    if (!foleyReady()) return false;
    const t = nowTime();
    const k = vary(0.05);
    playNoise(t, 0.072, 0.082, "bandpass", 880 * k, 1380 * k, 1.35, 0.006, foleyDuck);
    playNoise(t, 0.076, 0.044, "lowpass", 340 * k, 0, 0.8, 0.005, foleyDuck);
    playNoise(t + 0.072, 0.078, 0.092, "bandpass", 1120 * k, 1650 * k, 1.4, 0.005, foleyDuck);
    playNoise(t + 0.05, 0.045, 0.022, "highpass", 3100, 0, 0.7, 0.004, foleyDuck);
    return true;
  }

  function snowWhoosh() {
    if (!foleyReady()) return false;
    const t = nowTime();
    const k = vary(0.07);
    const dir = nextRand() < 0.5 ? -1 : 1;
    const out = makePan(-0.55 * dir, 0.55 * dir, t, 0.42);
    playNoise(t, 0.42, 0.13, "bandpass", 320 * k, 2100 * k, 1.25, 0.09, out);
    playNoise(t + 0.02, 0.30, 0.036, "highpass", 3600, 0, 0.7, 0.07, out);
    return true;
  }

  function snowSplat() {
    if (!foleyReady()) return false;
    const t = nowTime();
    const k = vary(0.05);
    playNoise(t, 0.24, 0.14, "lowpass", 1850 * k, 240, 0.8, 0.004, foleyDuck);
    playTone(t, "sine", 185 * k, 62, 0.15, 0.095, 0.004, 0, foleyDuck);
    for (let i = 0; i < 3; i++) {
      playNoise(t + 0.03 + i * 0.042, 0.05, 0.042, "bandpass", (620 + i * 280) * vary(0.08), 0, 1.9, 0.003, foleyDuck);
    }
    return true;
  }

  function porchCreak() {
    if (!foleyReady()) return false;
    const t = nowTime();
    const k = vary(0.06);
    const osc = ctx.createOscillator();
    const bp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = "sawtooth";
    safeSet(osc.frequency, 145 * k, t);
    safeExp(osc.frequency, 118 * k, t + 0.09);
    safeExp(osc.frequency, 136 * k, t + 0.19);
    safeExp(osc.frequency, 98 * k, t + 0.34);
    bp.type = "bandpass";
    bp.Q.value = 3.6;
    safeSet(bp.frequency, 420 * k, t);
    safeExp(bp.frequency, 310 * k, t + 0.34);
    safeSet(g.gain, 0.0001, t);
    safeExp(g.gain, 0.052, t + 0.03);
    safeExp(g.gain, 0.018, t + 0.13);
    safeExp(g.gain, 0.048, t + 0.21);
    safeExp(g.gain, 0.0001, t + 0.36);
    osc.connect(bp);
    bp.connect(g);
    g.connect(foleyDuck);
    osc.start(t);
    osc.stop(t + 0.40);
    playNoise(t + 0.02, 0.12, 0.024, "bandpass", 520 * k, 380 * k, 3.0, 0.015, foleyDuck);
    playNoise(t + 0.17, 0.14, 0.020, "bandpass", 470 * k, 330 * k, 2.8, 0.018, foleyDuck);
    return true;
  }

  function lodgeChime() {
    if (!foleyReady()) return false;
    const t = nowTime();
    const k = vary(0.015);
    // Warm wooden latch knock + F-major brass bell arpeggio + sleigh shimmer
    playTone(t, "triangle", 175 * k, 90 * k, 0.075, 0.055, 0.003, 660, foleyDuck);
    playNoise(t, 0.048, 0.038, "bandpass", 480 * k, 0, 2.8, 0.003, foleyDuck);
    playFmBell(t + 0.04, 698.46 * k, 0.65, 0.052, 2, 1.05, foleyDuck);
    playFmBell(t + 0.10, 880.0 * k, 0.62, 0.048, 2, 1.05, foleyDuck);
    playFmBell(t + 0.16, 1046.5 * k, 0.72, 0.050, 2, 1.1, foleyDuck);
    playFmBell(t + 0.22, 1396.91 * k, 0.85, 0.046, 2, 1.1, foleyDuck);
    playFmBell(t + 0.08, 2793.83 * k, 0.24, 0.022, 1.47, 2.2, foleyDuck);
    return true;
  }

  function streakChime(step) {
    if (!foleyReady()) return false;
    const clamped = clamp(Math.floor(+step || 1), 1, STREAK_MAX);
    const freq = STREAK_FREQS[clamped - 1] * vary(0.006);
    const t = nowTime();
    // Slight equal-loudness attenuation on highest steps so chimes stay joyous & gentle
    const gainScale = 1 - (clamped - 1) * 0.025;
    playFmBell(t, freq, 0.56, 0.072 * gainScale, 2, 1.08, foleyDuck);
    if (clamped >= 3) {
      playFmBell(t + 0.04, freq * 1.5, 0.42, 0.032 * gainScale, 3.5, 0.9, foleyDuck);
    }
    if (clamped >= 6) {
      playFmBell(t + 0.08, freq * 2.0, 0.46, 0.024 * gainScale, 3.5, 0.95, foleyDuck);
    }
    return true;
  }

  function uiTick(kind) {
    if (!foleyReady()) return false;
    const k = typeof kind === "string" ? kind.trim().toLowerCase() : "press";
    const t = nowTime();
    const v = vary(0.015);
    if (k === "hover") {
      playFmBell(t, 523.25 * v, 0.065, 0.032, 4.0, 0.4, foleyDuck, 1500);
    } else if (k === "confirm" || k === "select") {
      playFmBell(t, 659.25 * v, 0.085, 0.048, 4.0, 0.5, foleyDuck, 1900);
      playFmBell(t + 0.055, 783.99 * v, 0.11, 0.052, 4.0, 0.52, foleyDuck, 2000);
    } else if (k === "back" || k === "cancel") {
      playFmBell(t, 587.33 * v, 0.08, 0.042, 4.0, 0.42, foleyDuck, 1650);
      playFmBell(t + 0.05, 493.88 * v, 0.095, 0.036, 4.0, 0.38, foleyDuck, 1450);
    } else {
      // Soft warm marimba press/tap/click
      playFmBell(t, 659.25 * v, 0.09, 0.055, 4.0, 0.55, foleyDuck, 1900);
    }
    return true;
  }

  function playRideFoley(rideKind, speed01) {
    if (!foleyReady()) return false;
    const kind = normalizeRide(rideKind);
    if (!kind) return false;
    const spd = speed01 === undefined || speed01 === null ? 0.5 : clamp(+speed01 || 0, 0, 1);
    const calm = readCalm();
    const calmScale = calm ? 0.55 : 1.0;
    const dir = rideParity ? 1 : -1;
    rideParity ^= 1;
    const k = vary(0.035);
    const t = nowTime();

    let cutoff = 0;
    let gain = 0;
    let dur = 0.12;

    if (kind === "skates") {
      // Crisp ice-glide shimmer + delicate blade whisper
      cutoff = (2600 + 2800 * spd) * k;
      if (calm && cutoff > 2400) cutoff = 2400;
      gain = (0.018 + 0.048 * spd) * calmScale;
      dur = 0.14 + 0.08 * spd;
      const out = makePan(-0.22 * dir, 0.22 * dir, t, dur);
      playNoise(t, dur, gain, "bandpass", cutoff, cutoff * 1.12, 3.4, 0.018, out);
      if (!calm) {
        playTone(t + 0.01, "sine", (1860 + 620 * spd) * k, (1720 + 520 * spd) * k, dur * 0.72, gain * 0.28, 0.014, 3400, out);
      }
    } else if (kind === "skis") {
      // Silky airy powder-swish with gentle lateral pan
      cutoff = (920 + 1280 * spd) * k;
      if (calm && cutoff > 1650) cutoff = 1650;
      gain = (0.024 + 0.062 * spd) * calmScale;
      dur = 0.18 + 0.11 * spd;
      const out = makePan(-0.3 * dir, 0.3 * dir, t, dur);
      playNoise(t, dur, gain, "bandpass", cutoff * 0.85, cutoff * 1.15, 1.35, 0.032, out);
      playNoise(t + 0.02, dur * 0.76, gain * 0.35, "highpass", calm ? 2200 : 3400, 0, 0.7, 0.028, out);
    } else if (kind === "snowboard") {
      // Deep edged snow carve whoosh sweeping left/right
      cutoff = (440 + 780 * spd) * k;
      if (calm && cutoff > 1050) cutoff = 1050;
      gain = (0.030 + 0.072 * spd) * calmScale;
      dur = 0.20 + 0.12 * spd;
      const out = makePan(-0.42 * dir, 0.42 * dir, t, dur);
      playNoise(t, dur, gain, "bandpass", cutoff * 1.22, cutoff * 0.72, 1.75, 0.026, out);
      playNoise(t, dur * 0.92, gain * 0.56, "lowpass", (190 + 160 * spd) * k, 0, 0.9, 0.02, out);
    } else if (kind === "snowmobile") {
      // Friendly warm low purr (gentle, muffled, never harsh)
      cutoff = (210 + 340 * spd) * k;
      if (calm && cutoff > 320) cutoff = 320;
      gain = (0.022 + 0.044 * spd) * calmScale;
      dur = 0.16 + 0.06 * spd;
      const baseHz = (52 + 56 * spd) * k;
      playTone(t, "triangle", baseHz, baseHz * (1.03 + 0.04 * spd), dur, gain, 0.022, cutoff, foleyDuck);
      playTone(t, "sawtooth", baseHz * 0.5, baseHz * 0.52, dur, gain * 0.36, 0.024, cutoff * 0.85, foleyDuck);
      playNoise(t, dur, gain * 0.32, "lowpass", cutoff * 0.9, 0, 0.85, 0.02, foleyDuck);
    } else {
      // Reindeer: soft hoof-snow thump + sweet sleigh-bell jingle
      cutoff = (2100 + 1100 * spd) * k;
      if (calm && cutoff > 1800) cutoff = 1800;
      gain = (0.020 + 0.038 * spd) * calmScale;
      dur = 0.24 + 0.08 * spd;
      playNoise(t, 0.09, gain * 0.95, "bandpass", (820 + 480 * spd) * k, 0, 1.4, 0.008, foleyDuck);
      playTone(t, "sine", 132 * k, 64 * k, 0.085, gain * 0.72, 0.004, 420, foleyDuck);
      const bellPeak = gain * (calm ? 0.32 : 0.62);
      const bellCut = calm ? 1750 : 0;
      playFmBell(t + 0.015, 2093.0 * k, 0.18 + 0.07 * spd, bellPeak, 1.47, 1.6, foleyDuck, bellCut);
      playFmBell(t + 0.055, 2637.02 * k, 0.16 + 0.06 * spd, bellPeak * 0.78, 1.47, 1.5, foleyDuck, bellCut);
      if (spd > 0.45 && !calm) {
        playFmBell(t + 0.095, 3135.96 * k, 0.15, bellPeak * 0.56, 1.47, 1.4, foleyDuck, bellCut);
      }
    }

    lastRide.kind = kind;
    lastRide.speed01 = spd;
    lastRide.cutoff = cutoff;
    lastRide.gain = gain;
    lastRide.dur = dur;
    return true;
  }

  function playPetQuirk(species) {
    if (!foleyReady()) return false;
    const t = nowTime();
    if (t - lastPetQuirkAt < PET_QUIRK_COOLDOWN_SEC) return false;
    const key = typeof species === "string" ? species.trim().toLowerCase() : "";
    const p = PET_QUIRKS[key] || DEFAULT_PET_QUIRK;
    const calm = readCalm();
    const k = vary(0.015);
    const peak = p[4] * (calm ? 0.45 : 1.0);
    const cut = calm ? Math.min(p[6], 1500) : p[6];
    const noteDur = p[3];

    playFmBell(t, p[0] * k, noteDur, peak, p[5], 0.45, foleyDuck, cut);
    if (p[1] > 0) {
      playFmBell(t + 0.065, p[1] * k, noteDur * 0.95, peak * 0.88, p[5], 0.42, foleyDuck, cut);
    }
    if (p[2] > 0 && !calm) {
      playFmBell(t + 0.125, p[2] * k, noteDur * 1.05, peak * 0.74, p[5], 0.40, foleyDuck, cut);
    }

    lastPetQuirkAt = t;
    petQuirkCount++;
    lastPetQuirk.species = PET_QUIRKS[key] ? key : "default";
    lastPetQuirk.time = t;
    lastPetQuirk.count = petQuirkCount;
    return true;
  }

  const Soundscape = {
    MOODS: MOOD_LIST,
    SURFACES: SURFACE_LIST,
    RIDES: RIDE_LIST,
    STREAK_MAX,
    PET_QUIRK_COOLDOWN_SEC,
    init,
    setMood,
    setPaused,
    setCalm,
    setLodgeWarmth,
    syncDuck,
    update,
    dispose,
    stepSurface,
    snowPack,
    snowWhoosh,
    snowSplat,
    porchCreak,
    lodgeChime,
    streakChime,
    uiTick,
    playRideFoley,
    playPetQuirk,
    streakFreq,
    getMood: () => mood,
    getLodgeWarmth: () => lodgeWarmth,
    isInitialized: () => initialized,
    isPaused: () => paused,
    isCalm: () => readCalm(),
    isDucked: () => lastDuckState,
    getState: () => ({
      initialized,
      mood,
      paused,
      calm: lastCalm,
      ducked: lastDuckState,
      isSpeaking: lastSpeak,
      cardOpen: lastCard,
      quietStart: lastQuiet,
      lodgeWarmth,
      ambTarget: lastAmbTarget,
      foleyTarget: lastFoleyTarget,
      ambUsesSharedIn,
      foleyUsesSharedOut,
      activeNodes: nodes.length,
      activeSources: sources.length,
      lastStep: {
        surface: lastStep.surface,
        speed01: lastStep.speed01,
        cutoff: lastStep.cutoff,
        attack: lastStep.attack,
        gain: lastStep.gain,
        dur: lastStep.dur
      },
      lastRide: {
        kind: lastRide.kind,
        speed01: lastRide.speed01,
        cutoff: lastRide.cutoff,
        gain: lastRide.gain,
        dur: lastRide.dur
      },
      lastPetQuirk: {
        species: lastPetQuirk.species,
        time: lastPetQuirk.time,
        count: lastPetQuirk.count
      }
    })
  };

  SD.Soundscape = Soundscape;
})(typeof window !== "undefined" ? window.SD || (window.SD = {}) : (globalThis.SD = globalThis.SD || {}));

/* Snow Day core: zero-allocation mini-game juice layer (complements SD.Feel).
   Provides micro hit-stop, damped spring camera punch, fixed-size transform+opacity
   DOM pools for positive floating callouts and snowflake confetti bursts, and a
   final-5s gentle timer pulse helper with strict calm/reduced-motion suppression. */
window.SD = window.SD || {};
(function (SD) {
  "use strict";

  const MAX_HIT_STOP_MS = 45;
  const MAX_FRAME_DT = 0.05;
  const SPRING_SUBSTEP = 0.008;
  const SPRING_OMEGA = 24;
  const SPRING_STIFFNESS = SPRING_OMEGA * SPRING_OMEGA; // 576
  const SPRING_ZETA = 0.78;
  const SPRING_DAMPING = 2 * SPRING_ZETA * SPRING_OMEGA; // 37.44
  const MAX_KICK_IMPULSE = 4.0;
  const MAX_KICK_POS = 0.35;
  const CALLOUT_POOL_SIZE = 16;
  const CONFETTI_POOL_SIZE = 32;
  const OFF_TRANSFORM = "translate3d(-9999px,-9999px,0)";
  const REDUCE_QUERY = "(prefers-reduced-motion: reduce)";
  const STATIC_STAR = "\u2605";
  const CALLOUT_PREFIX = "\u2605 ";
  const STATIC_LIFE = 0.9;

  const FLAKES = ["\u2744", "\u2745", "\u2746", "\u2726"];
  const FLAKE_COLORS = ["#ffffff", "#cfe8ff", "#ffe79e", "#b8f0ea"];

  const PULSE_KF = [
    { transform: "scale(1)" },
    { transform: "scale(1.08)", offset: 0.35 },
    { transform: "scale(1)" }
  ];
  const PULSE_OPTS = { duration: 180, easing: "ease-out" };

  // Block negative, punishing, or shaming words in floating callouts.
  const NEGATIVE_RE = /\b(?:wrong|bad|fail\w*|loser|lose|lost|stupid|dumb|idiot|moron|terrible|awful|horrible|pathetic|trash|garbage|sucks?|hate|ugly|worst|useless|hopeless|worthless|penalt\w*|punish\w*|shame\w*|embarrass\w*|careless|lazy|weak|clumsy|nope|oops|boo|yuck|gross|mistake\w*|incorrect|error|miss|missed|too\s+slow|too\s+late|try\s+harder|do\s+better|you\s+lose|game\s+over)\b/i;
  const NEGATIVE_NUM_RE = /^\s*-\s*\d/;

  // Suppression & cached OS media query (never allocates per frame).
  let calmFlag = false;
  let reduceMotionFlag = false;
  let wasSuppressed = false;
  let mql = null;
  let mqlChecked = false;
  let mqlReduced = false;

  // Hit-stop state (seconds).
  let stopLeft = 0;

  // Damped spring camera kick state (scalars + single reusable output object).
  let kx = 0, ky = 0, kz = 0;
  let kvx = 0, kvy = 0, kvz = 0;
  const kickOut = { x: 0, y: 0, z: 0 };

  // Reusable stats snapshot object (zero allocations).
  const statsOut = {
    activeCallouts: 0,
    activeConfetti: 0,
    calloutPoolSize: CALLOUT_POOL_SIZE,
    confettiPoolSize: CONFETTI_POOL_SIZE,
    hitStopMs: 0,
    suppressed: false
  };

  // Fixed-size DOM pools.
  let hostDoc = null;
  let hostEl = null;
  let layerEl = null;
  let calloutPool = null;
  let calloutCursor = 0;
  let confettiPool = null;
  let confettiCursor = 0;
  let randSeed = 0x51a7f3c9;

  // Final-5s timer pulse state.
  let lastPulseSec = -1;
  let lastPulseEl = null;
  let lastPulseAnim = null;
  let fallbackPulseActive = false;
  let fallbackPulseAge = 0;
  const FALLBACK_PULSE_DUR = 0.22;

  function round1(n) { return Math.round(n * 10) / 10; }
  function round2(n) { return Math.round(n * 100) / 100; }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function clampDt(rawDt) {
    const dt = +rawDt;
    if (!(dt > 0) || !Number.isFinite(dt)) return 0;
    return dt > MAX_FRAME_DT ? MAX_FRAME_DT : dt;
  }

  function nextRand() {
    // Fast xorshift32 PRNG (deterministic-safe, zero allocations).
    let x = randSeed | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    randSeed = x | 0;
    return (x >>> 0) / 4294967296;
  }

  function readOsReduced() {
    if (!mqlChecked) {
      mqlChecked = true;
      try {
        const fn = typeof window !== "undefined" && typeof window.matchMedia === "function"
          ? window.matchMedia
          : (typeof matchMedia === "function" ? matchMedia : null);
        if (fn) {
          mql = fn.call(typeof window !== "undefined" ? window : undefined, REDUCE_QUERY);
          if (mql) {
            mqlReduced = !!mql.matches;
            if (typeof mql.addEventListener === "function") {
              mql.addEventListener("change", (ev) => { mqlReduced = !!(ev && ev.matches); });
            }
          }
        }
      } catch (_) {
        mql = null;
        mqlReduced = false;
      }
    }
    return mql ? !!mql.matches : mqlReduced;
  }

  function isSuppressed() {
    if (calmFlag || reduceMotionFlag) return true;
    if (SD.E && SD.E.reduceMotion) return true;
    if (SD.Access && typeof SD.Access.is === "function" && SD.Access.is("sensoryCalm")) return true;
    return readOsReduced();
  }

  function isPositiveText(text) {
    if (typeof text !== "string") return false;
    const trimmed = text.trim();
    if (!trimmed) return false;
    if (NEGATIVE_NUM_RE.test(trimmed)) return false;
    return !NEGATIVE_RE.test(trimmed);
  }

  function getDoc() {
    return hostDoc || (typeof document !== "undefined" ? document : null);
  }

  function getHost(doc) {
    return hostEl || (doc ? (doc.body || doc.documentElement || null) : null);
  }

  function getViewportWidth() {
    if (typeof window !== "undefined" && +window.innerWidth > 0) return +window.innerWidth;
    return 960;
  }

  function getViewportHeight() {
    if (typeof window !== "undefined" && +window.innerHeight > 0) return +window.innerHeight;
    return 540;
  }

  function ensureLayer() {
    if (layerEl) return layerEl;
    const doc = getDoc();
    const host = getHost(doc);
    if (!doc || !host || typeof doc.createElement !== "function" || typeof host.appendChild !== "function") {
      return null;
    }
    const el = doc.createElement("div");
    el.className = "sd-juice-layer";
    if (typeof el.setAttribute === "function") el.setAttribute("aria-hidden", "true");
    if (el.style) {
      el.style.cssText = "position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:45;contain:layout style paint;";
    }
    host.appendChild(el);
    layerEl = el;
    return layerEl;
  }

  function ensureCalloutPool() {
    if (calloutPool) return calloutPool;
    const layer = ensureLayer();
    const doc = getDoc();
    if (!layer || !doc || typeof doc.createElement !== "function") return null;
    const pool = new Array(CALLOUT_POOL_SIZE);
    for (let i = 0; i < CALLOUT_POOL_SIZE; i++) {
      const el = doc.createElement("div");
      el.className = "sd-juice-callout";
      if (el.style) {
        el.style.cssText = "position:fixed;left:0;top:0;pointer-events:none;will-change:transform,opacity;opacity:0;transform:" + OFF_TRANSFORM + ";font:800 22px/1.1 system-ui,-apple-system,sans-serif;color:#fff7d6;-webkit-text-stroke:2px #142240;paint-order:stroke fill;text-shadow:0 2px 0 #142240,0 2px 8px rgba(18,34,64,.75);white-space:nowrap;transform-origin:center center;";
      }
      layer.appendChild(el);
      pool[i] = {
        el,
        active: false,
        staticMode: false,
        text: "",
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        age: 0,
        life: STATIC_LIFE
      };
    }
    calloutPool = pool;
    calloutCursor = 0;
    return calloutPool;
  }

  function ensureConfettiPool() {
    if (confettiPool) return confettiPool;
    const layer = ensureLayer();
    const doc = getDoc();
    if (!layer || !doc || typeof doc.createElement !== "function") return null;
    const pool = new Array(CONFETTI_POOL_SIZE);
    for (let i = 0; i < CONFETTI_POOL_SIZE; i++) {
      const el = doc.createElement("div");
      el.className = "sd-juice-flake";
      const glyph = FLAKES[i % FLAKES.length];
      el.textContent = glyph;
      if (el.style) {
        el.style.cssText = "position:fixed;left:0;top:0;pointer-events:none;will-change:transform,opacity;opacity:0;transform:" + OFF_TRANSFORM + ";font:700 20px/1 system-ui,sans-serif;color:" + FLAKE_COLORS[i % FLAKE_COLORS.length] + ";text-shadow:0 1px 0 #142240,0 1px 4px rgba(18,34,64,.55);transform-origin:center center;";
      }
      layer.appendChild(el);
      pool[i] = {
        el,
        active: false,
        staticMode: false,
        glyph,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        rot: 0,
        vrot: 0,
        phase: 0,
        age: 0,
        life: 1.3
      };
    }
    confettiPool = pool;
    confettiCursor = 0;
    return confettiPool;
  }

  function hideSlot(slot) {
    slot.active = false;
    slot.staticMode = false;
    slot.age = 0;
    if (slot.el && slot.el.style) {
      slot.el.style.opacity = "0";
      slot.el.style.transform = OFF_TRANSFORM;
    }
  }

  function hideMotionSlots() {
    if (calloutPool) {
      for (let i = 0; i < CALLOUT_POOL_SIZE; i++) {
        const slot = calloutPool[i];
        if (slot.active && !slot.staticMode) hideSlot(slot);
      }
    }
    if (confettiPool) {
      for (let i = 0; i < CONFETTI_POOL_SIZE; i++) {
        const slot = confettiPool[i];
        if (slot.active && !slot.staticMode) hideSlot(slot);
      }
    }
  }

  function staticFadeOpacity(p) {
    return p < 0.55 ? 1 : Math.max(0, 1 - (p - 0.55) / 0.45);
  }

  function zeroSpring() {
    kx = ky = kz = 0;
    kvx = kvy = kvz = 0;
    kickOut.x = kickOut.y = kickOut.z = 0;
  }

  function clearPulse() {
    if (lastPulseAnim && typeof lastPulseAnim.cancel === "function") {
      try { lastPulseAnim.cancel(); } catch (_) {}
    }
    if (fallbackPulseActive && lastPulseEl && lastPulseEl.style) {
      lastPulseEl.style.transform = "";
    }
    lastPulseAnim = null;
    lastPulseEl = null;
    lastPulseSec = -1;
    fallbackPulseActive = false;
    fallbackPulseAge = 0;
  }

  /** Reset all transient juice state on game exit (keeps calm/reduceMotion prefs). */
  function reset() {
    stopLeft = 0;
    zeroSpring();
    if (calloutPool) {
      for (let i = 0; i < CALLOUT_POOL_SIZE; i++) hideSlot(calloutPool[i]);
    }
    calloutCursor = 0;
    if (confettiPool) {
      for (let i = 0; i < CONFETTI_POOL_SIZE; i++) hideSlot(confettiPool[i]);
    }
    confettiCursor = 0;
    clearPulse();
  }

  /** Explicitly mount fixed pools into a container/document (useful for tests). */
  function mount(container, doc) {
    if (container === hostEl && (doc || hostDoc) === hostDoc && layerEl) return layerEl;
    reset();
    if (layerEl && layerEl.parentNode && typeof layerEl.parentNode.removeChild === "function") {
      try { layerEl.parentNode.removeChild(layerEl); } catch (_) {}
    }
    layerEl = null;
    calloutPool = null;
    confettiPool = null;
    calloutCursor = 0;
    confettiCursor = 0;
    hostEl = container || null;
    hostDoc = doc || null;
    return ensureLayer();
  }

  /** Suppress or allow juice effects for sensory calm mode. */
  function setCalm(on) {
    calmFlag = !!on;
    if (calmFlag) reset();
    return calmFlag;
  }

  /** Suppress or allow juice effects for reduced motion preference. */
  function setReduceMotion(on) {
    reduceMotionFlag = !!on;
    if (reduceMotionFlag) reset();
    return reduceMotionFlag;
  }

  /** Trigger a micro hit-stop, strictly clamped to <= 45 ms. */
  function hitStop(ms) {
    if (isSuppressed()) {
      stopLeft = 0;
      return 0;
    }
    const n = +ms;
    if (!(n > 0) || !Number.isFinite(n)) return Math.round(stopLeft * 1000);
    const clampedSec = clamp(n, 0, MAX_HIT_STOP_MS) / 1000;
    if (clampedSec > stopLeft) stopLeft = clampedSec;
    return Math.round(stopLeft * 1000);
  }

  /** Advance frame delta through hit-stop; returns 0 while stopped and never spikes. */
  function stepDt(rawDt) {
    const dt = clampDt(rawDt);
    if (isSuppressed()) {
      stopLeft = 0;
      return dt;
    }
    if (stopLeft > 0) {
      if (dt <= stopLeft) {
        stopLeft -= dt;
        if (stopLeft <= 1e-9) stopLeft = 0;
        return 0;
      }
      const rem = dt - stopLeft;
      stopLeft = 0;
      return rem;
    }
    return dt;
  }

  function isHitStopped() {
    return stopLeft > 0 && !isSuppressed();
  }

  /** Apply a clamped velocity impulse to the damped camera punch spring. */
  function camKick(ix, iy, iz) {
    if (isSuppressed()) {
      zeroSpring();
      return;
    }
    const dx = Number.isFinite(+ix) ? +ix : 0;
    const dy = Number.isFinite(+iy) ? +iy : 0;
    const dz = Number.isFinite(+iz) ? +iz : 0;
    kvx = clamp(kvx + dx, -MAX_KICK_IMPULSE, MAX_KICK_IMPULSE);
    kvy = clamp(kvy + dy, -MAX_KICK_IMPULSE, MAX_KICK_IMPULSE);
    kvz = clamp(kvz + dz, -MAX_KICK_IMPULSE, MAX_KICK_IMPULSE);
  }

  /** Step the damped spring and return the reusable {x,y,z} offset object (zero alloc). */
  function sampleKick(rawDt) {
    if (isSuppressed()) {
      zeroSpring();
      return kickOut;
    }
    const dt = clampDt(rawDt);
    if (dt > 0 && (kx !== 0 || ky !== 0 || kz !== 0 || kvx !== 0 || kvy !== 0 || kvz !== 0)) {
      const steps = dt > SPRING_SUBSTEP ? Math.ceil(dt / SPRING_SUBSTEP) : 1;
      const h = dt / steps;
      for (let i = 0; i < steps; i++) {
        const ax = -SPRING_STIFFNESS * kx - SPRING_DAMPING * kvx;
        const ay = -SPRING_STIFFNESS * ky - SPRING_DAMPING * kvy;
        const az = -SPRING_STIFFNESS * kz - SPRING_DAMPING * kvz;
        kvx += ax * h;
        kvy += ay * h;
        kvz += az * h;
        kx = clamp(kx + kvx * h, -MAX_KICK_POS, MAX_KICK_POS);
        ky = clamp(ky + kvy * h, -MAX_KICK_POS, MAX_KICK_POS);
        kz = clamp(kz + kvz * h, -MAX_KICK_POS, MAX_KICK_POS);
      }
      if (
        Math.abs(kx) + Math.abs(ky) + Math.abs(kz) < 1e-4 &&
        Math.abs(kvx) + Math.abs(kvy) + Math.abs(kvz) < 1e-3
      ) {
        zeroSpring();
        return kickOut;
      }
      kickOut.x = kx;
      kickOut.y = ky;
      kickOut.z = kz;
    }
    return kickOut;
  }

  function applyCalloutStyle(slot, scale, opacity) {
    if (!slot.el || !slot.el.style) return;
    slot.el.style.transform = "translate3d(" + round1(slot.x) + "px," + round1(slot.y) + "px,0) translate(-50%,-50%) scale(" + round2(scale) + ")";
    slot.el.style.opacity = String(round2(opacity));
  }

  function applyConfettiStyle(slot, scale, opacity) {
    if (!slot.el || !slot.el.style) return;
    slot.el.style.transform = "translate3d(" + round1(slot.x) + "px," + round1(slot.y) + "px,0) rotate(" + round1(slot.rot) + "deg) scale(" + round2(scale) + ")";
    slot.el.style.opacity = String(round2(opacity));
  }

  /** Spawn a positive-only floating callout into the fixed 16-slot DOM pool.
   *  Under reduceMotion/calm, shows a static fixed-spot callout with opacity-only fade (~0.9s). */
  function callout(text, x, y, opts) {
    if (!isPositiveText(text)) return null;
    const pool = ensureCalloutPool();
    if (!pool) return null;
    const suppressed = isSuppressed();
    const idx = calloutCursor;
    calloutCursor = (calloutCursor + 1) % CALLOUT_POOL_SIZE;
    const slot = pool[idx];
    const clean = text.trim();
    const display = clean.startsWith(STATIC_STAR) ? clean : (CALLOUT_PREFIX + clean);
    if (slot.text !== display) {
      slot.text = display;
      slot.el.textContent = display;
    }
    slot.active = true;
    slot.age = 0;
    if (suppressed) {
      slot.staticMode = true;
      slot.x = Math.round(getViewportWidth() * 0.5);
      slot.y = Math.round(getViewportHeight() * 0.30);
      slot.vx = 0;
      slot.vy = 0;
      slot.life = STATIC_LIFE;
      if (slot.el && slot.el.style) {
        slot.el.style.transform = "translate3d(" + round1(slot.x) + "px," + round1(slot.y) + "px,0) translate(-50%,-50%)";
        slot.el.style.opacity = "1";
      }
      return idx;
    }
    slot.staticMode = false;
    slot.x = Number.isFinite(+x) ? +x : Math.round(getViewportWidth() * 0.5);
    slot.y = Number.isFinite(+y) ? +y : Math.round(getViewportHeight() * 0.36);
    slot.vx = opts && Number.isFinite(+opts.vx) ? +opts.vx : (nextRand() - 0.5) * 20;
    slot.vy = opts && Number.isFinite(+opts.vy) ? +opts.vy : -72;
    slot.life = opts && Number.isFinite(+opts.life) ? clamp(+opts.life, 0.25, 2.5) : STATIC_LIFE;
    applyCalloutStyle(slot, 0.78, 0.95);
    return idx;
  }

  /** Trigger a round-finish snowflake confetti burst using the fixed 32-slot pool.
   *  Under reduceMotion/calm, shows one static ★ with opacity-only fade (~0.9s). */
  function confetti(x, y, count) {
    const pool = ensureConfettiPool();
    if (!pool) return 0;
    if (isSuppressed()) {
      const slot = pool[confettiCursor];
      confettiCursor = (confettiCursor + 1) % CONFETTI_POOL_SIZE;
      if (slot.glyph !== STATIC_STAR) {
        slot.glyph = STATIC_STAR;
        slot.el.textContent = STATIC_STAR;
      }
      slot.active = true;
      slot.staticMode = true;
      slot.age = 0;
      slot.x = Math.round(getViewportWidth() * 0.5);
      slot.y = Math.round(getViewportHeight() * 0.24);
      slot.vx = 0;
      slot.vy = 0;
      slot.rot = 0;
      slot.vrot = 0;
      slot.life = STATIC_LIFE;
      if (slot.el && slot.el.style) {
        slot.el.style.transform = "translate3d(" + round1(slot.x) + "px," + round1(slot.y) + "px,0) translate(-50%,-50%)";
        slot.el.style.opacity = "1";
      }
      return 1;
    }
    const cx = Number.isFinite(+x) ? +x : Math.round(getViewportWidth() * 0.5);
    const cy = Number.isFinite(+y) ? +y : Math.round(getViewportHeight() * 0.32);
    const total = count == null ? 24 : clamp(Math.floor(+count || 0), 0, CONFETTI_POOL_SIZE);
    for (let i = 0; i < total; i++) {
      const idx = confettiCursor;
      const slot = pool[idx];
      confettiCursor = (confettiCursor + 1) % CONFETTI_POOL_SIZE;
      const wantGlyph = FLAKES[idx % FLAKES.length];
      if (slot.glyph !== wantGlyph) {
        slot.glyph = wantGlyph;
        slot.el.textContent = wantGlyph;
      }
      const angle = -Math.PI * 0.85 + (nextRand() * Math.PI * 0.7);
      const speed = 120 + nextRand() * 210;
      slot.active = true;
      slot.staticMode = false;
      slot.age = 0;
      slot.x = cx + (nextRand() - 0.5) * 28;
      slot.y = cy + (nextRand() - 0.5) * 16;
      slot.vx = Math.cos(angle) * speed;
      slot.vy = Math.sin(angle) * speed - 40;
      slot.rot = nextRand() * 360;
      slot.vrot = (nextRand() - 0.5) * 260;
      slot.phase = nextRand() * Math.PI * 2;
      slot.life = 1.1 + nextRand() * 0.55;
      applyConfettiStyle(slot, 1.0, 1.0);
    }
    return total;
  }

  /** Gentle final-5s timer pulse helper (deduped per second, delegates to SD.Feel). */
  function timerPulse(secsLeft, el) {
    const s = Number(secsLeft);
    if (!Number.isFinite(s) || s <= 0 || s > 5) {
      if (lastPulseSec !== -1) clearPulse();
      return null;
    }
    if (isSuppressed() || !el) return null;
    const sec = Math.ceil(s);
    if (sec === lastPulseSec && el === lastPulseEl) return null;
    lastPulseSec = sec;
    lastPulseEl = el;
    if (SD.Feel && typeof SD.Feel.tickWarn === "function" && typeof el.animate === "function") {
      const anim = SD.Feel.tickWarn(el, s);
      lastPulseAnim = anim || null;
      return anim || null;
    }
    if (typeof el.animate === "function") {
      if (lastPulseAnim && typeof lastPulseAnim.cancel === "function") {
        try { lastPulseAnim.cancel(); } catch (_) {}
      }
      try {
        lastPulseAnim = el.animate(PULSE_KF, PULSE_OPTS) || null;
        return lastPulseAnim;
      } catch (_) {
        lastPulseAnim = null;
        return null;
      }
    }
    if (el.style) {
      fallbackPulseActive = true;
      fallbackPulseAge = 0;
      el.style.transform = "scale(1.07)";
      return true;
    }
    return null;
  }

  /** Advance active callouts, confetti snowflakes, and fallback timer pulse (zero alloc).
   *  When suppression activates mid-burst (e.g. via SD.Access sensoryCalm), hides motion slots once
   *  while allowing static a11y callouts/★ feedback to keep fading (opacity-only). */
  function update(rawDt) {
    const suppressed = isSuppressed();
    if (suppressed) {
      if (!wasSuppressed) {
        stopLeft = 0;
        zeroSpring();
        clearPulse();
        hideMotionSlots();
      }
      wasSuppressed = true;
    } else {
      wasSuppressed = false;
    }

    const dt = clampDt(rawDt);
    if (dt <= 0) return;

    if (calloutPool) {
      for (let i = 0; i < CALLOUT_POOL_SIZE; i++) {
        const slot = calloutPool[i];
        if (!slot.active) continue;
        if (slot.staticMode) {
          slot.age += dt;
          if (slot.age >= slot.life) {
            hideSlot(slot);
            continue;
          }
          if (slot.el && slot.el.style) {
            slot.el.style.opacity = String(round2(staticFadeOpacity(slot.age / slot.life)));
          }
          continue;
        }
        if (suppressed) {
          hideSlot(slot);
          continue;
        }
        slot.age += dt;
        if (slot.age >= slot.life) {
          hideSlot(slot);
          continue;
        }
        const p = slot.age / slot.life;
        slot.x += slot.vx * dt;
        slot.y += slot.vy * dt;
        slot.vy *= Math.max(0, 1 - 1.8 * dt);
        let scale = 1;
        if (p < 0.16) {
          const t = p / 0.16;
          scale = 0.72 + 0.42 * (1 - (1 - t) * (1 - t));
        } else if (p < 0.34) {
          scale = 1.14 - 0.14 * ((p - 0.16) / 0.18);
        }
        const opacity = p < 0.1 ? p / 0.1 : (p < 0.65 ? 1 : 1 - (p - 0.65) / 0.35);
        applyCalloutStyle(slot, scale, Math.max(0, opacity));
      }
    }

    if (confettiPool) {
      const drag = Math.max(0, 1 - 1.6 * dt);
      for (let i = 0; i < CONFETTI_POOL_SIZE; i++) {
        const slot = confettiPool[i];
        if (!slot.active) continue;
        if (slot.staticMode) {
          slot.age += dt;
          if (slot.age >= slot.life) {
            hideSlot(slot);
            continue;
          }
          if (slot.el && slot.el.style) {
            slot.el.style.opacity = String(round2(staticFadeOpacity(slot.age / slot.life)));
          }
          continue;
        }
        if (suppressed) {
          hideSlot(slot);
          continue;
        }
        slot.age += dt;
        if (slot.age >= slot.life) {
          hideSlot(slot);
          continue;
        }
        const p = slot.age / slot.life;
        slot.vx *= drag;
        slot.vy = slot.vy * drag + 220 * dt;
        slot.x += (slot.vx + Math.sin(slot.age * 6.5 + slot.phase) * 36) * dt;
        slot.y += slot.vy * dt;
        slot.rot += slot.vrot * dt;
        const opacity = p < 0.72 ? 1 : Math.max(0, 1 - (p - 0.72) / 0.28);
        const scale = 0.85 + 0.25 * (1 - p);
        applyConfettiStyle(slot, scale, opacity);
      }
    }

    if (!suppressed && fallbackPulseActive && lastPulseEl && lastPulseEl.style) {
      fallbackPulseAge += dt;
      if (fallbackPulseAge >= FALLBACK_PULSE_DUR) {
        fallbackPulseActive = false;
        lastPulseEl.style.transform = "";
      } else {
        const p = fallbackPulseAge / FALLBACK_PULSE_DUR;
        const s = 1 + 0.07 * (1 - p);
        lastPulseEl.style.transform = "scale(" + round2(s) + ")";
      }
    }
  }

  /** Return a reusable snapshot of active pool counts and suppression state (zero alloc). */
  function stats() {
    let ac = 0;
    if (calloutPool) {
      for (let i = 0; i < CALLOUT_POOL_SIZE; i++) {
        if (calloutPool[i].active) ac++;
      }
    }
    let af = 0;
    if (confettiPool) {
      for (let i = 0; i < CONFETTI_POOL_SIZE; i++) {
        if (confettiPool[i].active) af++;
      }
    }
    statsOut.activeCallouts = ac;
    statsOut.activeConfetti = af;
    statsOut.hitStopMs = Math.round(stopLeft * 1000);
    statsOut.suppressed = isSuppressed();
    return statsOut;
  }

  SD.Juice = {
    MAX_HIT_STOP_MS,
    CALLOUT_POOL_SIZE,
    CONFETTI_POOL_SIZE,
    hitStop,
    stepDt,
    isHitStopped,
    camKick,
    sampleKick,
    callout,
    confetti,
    timerPulse,
    update,
    mount,
    setCalm,
    setReduceMotion,
    isSuppressed,
    isPositiveText,
    reset,
    stats
  };
})(window.SD);

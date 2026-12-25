/* Snow Day core: cozy lodge atmosphere controller (pure math + optional single InstancedMesh steam pool).
   Zero per-frame allocations on hot paths; Three.js r128 / WebGL1-safe; strict reduceMotion & calm support.
   Attaches SD.LodgeCozy on window.SD. */
window.SD = window.SD || {};
(function (SD) {
  "use strict";

  const DEFAULT_CAPACITY = 24;
  const DEFAULT_SPARK_CAPACITY = 16;
  const DEFAULT_BASE_INTENSITY = 3.1;
  const DEFAULT_INTENSITY_AMP = 0.42;
  const DEFAULT_STEADY_WARMTH = 0.86;
  const DEFAULT_STEADY_EMBER = 0.35;
  const DEFAULT_STEADY_HEARTH_GLOW = 0.36;
  const DEFAULT_STEADY_EMBER_GLOW = 0.45;
  const DEFAULT_EMIT_INTERVAL = 0.28;
  const DEFAULT_SPARK_INTERVAL = 0.24;
  const DEFAULT_MAX_ALPHA = 0.36;
  const DEFAULT_PROX_RADIUS = 4.2;
  const DEFAULT_ENTRY_COOLDOWN = 45;
  const DEFAULT_PROX_COOLDOWN = 24;
  const DEFAULT_GLOBAL_COOLDOWN = 8;
  const DEFAULT_WAVE_DURATION = 2.0;
  const DEFAULT_SEED = 0x5a7f31c9;

  // Default fireplace firebox center aligned with lodge.js stone hearth.
  const DEFAULT_HEARTH = Object.freeze({ x: -5.2, y: 0.72, z: -9.48 });

  // Anchors aligned with lodge.js side-table and mantel cocoa mugs (overridable via opts.mugs).
  const DEFAULT_MUGS = Object.freeze([
    Object.freeze({ x: -9.04, y: 0.85, z: -4.73 }),
    Object.freeze({ x: -8.74, y: 0.85, z: -4.61 }),
    Object.freeze({ x: -4.55, y: 3.20, z: -9.23 }),
    Object.freeze({ x: -4.12, y: 3.20, z: -9.23 })
  ]);

  const GREETINGS = Object.freeze([
    "Welcome in! Warm up by the fire.",
    "Hot cocoa is waiting on the table.",
    "Cozy day to be inside the lodge.",
    "Glad you stopped by!"
  ]);

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function finiteOr(v, fallback) {
    return typeof v === "number" && Number.isFinite(v) ? v : fallback;
  }

  function sanitizeMugs(input) {
    if (!Array.isArray(input) || !input.length) {
      const copy = new Array(DEFAULT_MUGS.length);
      for (let i = 0; i < DEFAULT_MUGS.length; i++) {
        copy[i] = { x: DEFAULT_MUGS[i].x, y: DEFAULT_MUGS[i].y, z: DEFAULT_MUGS[i].z };
      }
      return copy;
    }
    const out = [];
    for (let i = 0; i < input.length; i++) {
      const m = input[i];
      if (!m || typeof m !== "object") continue;
      out.push({
        x: finiteOr(m.x, 0),
        y: finiteOr(m.y, 0.85),
        z: finiteOr(m.z, 0)
      });
    }
    return out.length ? out : sanitizeMugs(null);
  }

  function makePuff(index) {
    return {
      active: false,
      index: index,
      age: 0,
      life: 1,
      x: 0,
      y: 0,
      z: 0,
      baseX: 0,
      baseY: 0,
      baseZ: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      driftPhase: 0,
      driftAmp: 0,
      scale: 0,
      startScale: 0,
      endScale: 0,
      alpha: 0,
      mugIndex: 0
    };
  }

  function makeSpark(index) {
    return {
      active: false,
      index: index,
      age: 0,
      life: 1,
      x: 0,
      y: 0,
      z: 0,
      baseX: 0,
      baseY: 0,
      baseZ: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      swirlPhase: 0,
      swirlAmp: 0,
      size: 0,
      heat: 0,
      alpha: 0
    };
  }

  let activeMountedHearths = 0;
  let staticHearthCaptionSent = false;

  function emitFireplaceCaption() {
    if (SD.Captions && typeof SD.Captions.show === "function") {
      try { SD.Captions.show("fireplace"); } catch (e) { /* captions optional */ }
    }
  }

  function applyHearthSample(targets, sample, fromInstance) {
    if (!targets || typeof targets !== "object" || !sample || typeof sample !== "object") return false;
    const intensity = finiteOr(sample.intensity, DEFAULT_BASE_INTENSITY);
    const hueShift = finiteOr(sample.hueShift, 0);
    const hearthGlow = finiteOr(sample.hearthGlow, DEFAULT_STEADY_HEARTH_GLOW);
    const emberGlow = finiteOr(sample.emberGlow, DEFAULT_STEADY_EMBER_GLOW);

    const light = targets.fireLight;
    if (light) {
      light.intensity = intensity;
      if (light.color && typeof light.color.setRGB === "function") {
        // Warm amber-orange fire tint modulated subtly by hueShift (zero allocations).
        const r = 1.0;
        const g = clamp(0.54 + hueShift * 1.65, 0.44, 0.66);
        const b = clamp(0.21 + hueShift * 0.95, 0.14, 0.30);
        light.color.setRGB(r, g, b);
      }
    }
    if (targets.hearthHalo && targets.hearthHalo.material) {
      targets.hearthHalo.material.opacity = hearthGlow;
    }
    if (targets.flickerHalos && targets.flickerHalos.material) {
      targets.flickerHalos.material.opacity = emberGlow;
    }
    if (!fromInstance && activeMountedHearths === 0 && !staticHearthCaptionSent) {
      staticHearthCaptionSent = true;
      emitFireplaceCaption();
    }
    return true;
  }

  function create(opts) {
    const cfg = opts && typeof opts === "object" ? opts : {};

    const baseIntensity = finiteOr(cfg.baseIntensity, DEFAULT_BASE_INTENSITY);
    const intensityAmp = Math.max(0, finiteOr(cfg.intensityAmp, DEFAULT_INTENSITY_AMP));
    const minIntensity = finiteOr(cfg.minIntensity, Math.max(0.5, baseIntensity - 0.6));
    const maxIntensity = Math.max(minIntensity, finiteOr(cfg.maxIntensity, baseIntensity + 0.6));
    const steadyWarmth = clamp(finiteOr(cfg.steadyWarmth, DEFAULT_STEADY_WARMTH), 0, 1);
    const steadyEmberPulse = clamp(finiteOr(cfg.steadyEmberPulse, DEFAULT_STEADY_EMBER), 0, 1);

    const capacity = clamp(Math.floor(finiteOr(cfg.capacity, DEFAULT_CAPACITY)), 1, 128);
    const sparkCapacity = clamp(Math.floor(finiteOr(cfg.sparkCapacity, DEFAULT_SPARK_CAPACITY)), 1, 64);
    const emitInterval = Math.max(0.05, finiteOr(cfg.emitInterval, DEFAULT_EMIT_INTERVAL));
    const sparkEmitInterval = Math.max(0.05, finiteOr(cfg.sparkEmitInterval, DEFAULT_SPARK_INTERVAL));
    const maxAlpha = clamp(finiteOr(cfg.maxAlpha, DEFAULT_MAX_ALPHA), 0.01, 1);
    const mugs = sanitizeMugs(cfg.mugs);
    const hearthX = finiteOr(cfg.hearthPos && cfg.hearthPos.x, DEFAULT_HEARTH.x);
    const hearthY = finiteOr(cfg.hearthPos && cfg.hearthPos.y, DEFAULT_HEARTH.y);
    const hearthZ = finiteOr(cfg.hearthPos && cfg.hearthPos.z, DEFAULT_HEARTH.z);

    const keeperX = finiteOr(cfg.keeperPos && cfg.keeperPos.x, 0.4);
    const keeperZ = finiteOr(cfg.keeperPos && cfg.keeperPos.z, -3.2);
    const proximityRadius = Math.max(0.1, finiteOr(cfg.proximityRadius, DEFAULT_PROX_RADIUS));
    const proximityExitRadius = Math.max(
      proximityRadius,
      finiteOr(cfg.proximityExitRadius, proximityRadius * 1.4)
    );
    const proximityR2 = proximityRadius * proximityRadius;
    const proximityExitR2 = proximityExitRadius * proximityExitRadius;
    const entryCooldown = Math.max(0, finiteOr(cfg.entryCooldown, DEFAULT_ENTRY_COOLDOWN));
    const proximityCooldown = Math.max(0, finiteOr(cfg.proximityCooldown, DEFAULT_PROX_COOLDOWN));
    const globalCooldown = Math.max(0, finiteOr(cfg.globalCooldown, DEFAULT_GLOBAL_COOLDOWN));
    const waveDuration = Math.max(0.1, finiteOr(cfg.waveDuration, DEFAULT_WAVE_DURATION));
    const initialSeed = (finiteOr(cfg.seed, DEFAULT_SEED) >>> 0) || DEFAULT_SEED;

    // Motion & sensory flags.
    let reduceMotion = !!cfg.reduceMotion;
    let calm = !!cfg.calm;
    let disposed = false;
    let hearthCaptionSent = false;
    let countedMount = false;

    function notifyHearthCaption() {
      if (hearthCaptionSent || disposed) return false;
      hearthCaptionSent = true;
      emitFireplaceCaption();
      return true;
    }

    // Reusable single-object outputs (zero per-frame heap allocations).
    const fireSample = {
      intensity: baseIntensity,
      hueShift: 0,
      warmth: steadyWarmth,
      emberPulse: steadyEmberPulse,
      hearthGlow: DEFAULT_STEADY_HEARTH_GLOW,
      emberGlow: DEFAULT_STEADY_EMBER_GLOW,
      sparkEnergy: 0
    };

    const steamStats = {
      capacity: capacity,
      head: 0,
      activeCount: 0,
      emittedCount: 0,
      wrapCount: 0,
      suppressed: reduceMotion || calm
    };

    const sparkStats = {
      capacity: sparkCapacity,
      head: 0,
      activeCount: 0,
      emittedCount: 0,
      wrapCount: 0,
      suppressed: reduceMotion || calm
    };

    const greetingOut = {
      triggered: false,
      kind: "",
      waveActive: false,
      waveWeight: 0,
      waveDuration: 0,
      animateWave: false,
      lineIndex: -1,
      line: "",
      cooldownRemaining: 0
    };

    // Fixed-capacity ring buffer for cocoa-mug steam puffs.
    const puffs = new Array(capacity);
    for (let i = 0; i < capacity; i++) puffs[i] = makePuff(i);

    // Fixed-capacity ring buffer for rising fireplace hearth sparks.
    const sparks = new Array(sparkCapacity);
    for (let i = 0; i < sparkCapacity; i++) sparks[i] = makeSpark(i);

    let head = 0;
    let activeCount = 0;
    let emittedCount = 0;
    let wrapCount = 0;
    let emitAccum = 0;
    let nextMugIdx = 0;
    let sparkHead = 0;
    let sparkActiveCount = 0;
    let sparkEmittedCount = 0;
    let sparkWrapCount = 0;
    let sparkEmitAccum = 0;
    let rngState = initialSeed;

    // Keeper greeting/wave scheduler state.
    let lastGlobalAt = -Infinity;
    let lastEntryAt = -Infinity;
    let lastProxAt = -Infinity;
    let proxArmed = true;
    let waveEndsAt = -Infinity;
    let lineCursor = 0;
    let activeLineIndex = -1;

    // Optional Three.js r128/WebGL1 single InstancedMesh resources.
    let mesh = null;
    let geometry = null;
    let material = null;
    let scratchMat = null;
    let scratchPos = null;
    let scratchQuat = null;
    let scratchScl = null;

    function nextRand() {
      // Deterministic 32-bit LCG (zero alloc, no global state mutation).
      rngState = (Math.imul(rngState, 1664525) + 1013904223) >>> 0;
      return rngState / 4294967296;
    }

    function isSteady() {
      return reduceMotion || calm;
    }

    function clearPuffs() {
      for (let i = 0; i < capacity; i++) {
        const p = puffs[i];
        p.active = false;
        p.age = 0;
        p.alpha = 0;
        p.scale = 0;
      }
      activeCount = 0;
      emitAccum = 0;
    }

    function clearSparks() {
      for (let i = 0; i < sparkCapacity; i++) {
        const sp = sparks[i];
        sp.active = false;
        sp.age = 0;
        sp.alpha = 0;
        sp.size = 0;
        sp.heat = 0;
      }
      sparkActiveCount = 0;
      sparkEmitAccum = 0;
    }

    function writeMatrix(i, x, y, z, s) {
      if (!mesh || !scratchMat) return;
      if (scratchPos && scratchQuat && scratchScl && typeof scratchMat.compose === "function") {
        scratchPos.set(x, y, z);
        scratchScl.set(s, s, s);
        scratchMat.compose(scratchPos, scratchQuat, scratchScl);
      } else if (scratchMat.elements && scratchMat.elements.length >= 16) {
        const e = scratchMat.elements;
        e[0] = s; e[1] = 0; e[2] = 0; e[3] = 0;
        e[4] = 0; e[5] = s; e[6] = 0; e[7] = 0;
        e[8] = 0; e[9] = 0; e[10] = s; e[11] = 0;
        e[12] = x; e[13] = y; e[14] = z; e[15] = 1;
      }
      if (typeof mesh.setMatrixAt === "function") {
        mesh.setMatrixAt(i, scratchMat);
      }
    }

    function syncMesh() {
      if (!mesh) return;
      const steady = isSteady();
      for (let i = 0; i < capacity; i++) {
        const p = puffs[i];
        if (steady || !p.active || p.alpha <= 0 || p.scale <= 0) {
          writeMatrix(i, 0, -100, 0, 0);
        } else {
          const rs = p.scale * Math.sqrt(clamp(p.alpha / maxAlpha, 0, 1));
          writeMatrix(i, p.x, p.y, p.z, rs);
        }
      }
      if (mesh.instanceMatrix) mesh.instanceMatrix.needsUpdate = true;
    }

    function fillSteamStats() {
      steamStats.capacity = capacity;
      steamStats.head = head;
      steamStats.activeCount = activeCount;
      steamStats.emittedCount = emittedCount;
      steamStats.wrapCount = wrapCount;
      steamStats.suppressed = isSteady();
      return steamStats;
    }

    function fillSparkStats() {
      sparkStats.capacity = sparkCapacity;
      sparkStats.head = sparkHead;
      sparkStats.activeCount = sparkActiveCount;
      sparkStats.emittedCount = sparkEmittedCount;
      sparkStats.wrapCount = sparkWrapCount;
      sparkStats.suppressed = isSteady();
      return sparkStats;
    }

    function sampleFire(t) {
      if (disposed || isSteady()) {
        fireSample.intensity = baseIntensity;
        fireSample.hueShift = 0;
        fireSample.warmth = steadyWarmth;
        fireSample.emberPulse = steadyEmberPulse;
        fireSample.hearthGlow = DEFAULT_STEADY_HEARTH_GLOW;
        fireSample.emberGlow = DEFAULT_STEADY_EMBER_GLOW;
        fireSample.sparkEnergy = 0;
        return fireSample;
      }
      const time = finiteOr(t, 0);
      // Gentle multi-harmonic amber hearth curve (non-strobing, cozy frequencies).
      const breath = Math.sin(time * 0.85 + 0.4);
      const waveA = Math.sin(time * 2.15 + 0.3);
      const waveB = Math.sin(time * 4.85 + 1.4);
      const waveC = Math.cos(time * 7.6 + 0.7);
      const emberWave = 0.5 + 0.5 * Math.sin(time * 1.4 + 0.6 * Math.sin(time * 0.62));
      const combined = 0.48 * waveA + 0.28 * waveB + 0.16 * waveC + 0.08 * breath;

      fireSample.intensity = clamp(baseIntensity + intensityAmp * combined, minIntensity, maxIntensity);
      fireSample.hueShift = clamp(0.032 * (0.55 * waveA + 0.35 * waveC + 0.10 * breath), -0.045, 0.045);
      fireSample.warmth = clamp(0.85 + 0.095 * (0.55 * waveA + 0.30 * waveB + 0.15 * breath), 0.72, 0.98);
      fireSample.emberPulse = clamp(0.28 + 0.58 * emberWave + 0.14 * (0.5 + 0.5 * waveB), 0, 1);
      fireSample.hearthGlow = clamp(0.355 + 0.052 * (0.60 * waveA + 0.25 * waveB + 0.15 * breath) + 0.025 * fireSample.emberPulse, 0.28, 0.46);
      fireSample.emberGlow = clamp(0.43 + 0.075 * fireSample.emberPulse + 0.045 * waveA, 0.36, 0.58);
      fireSample.sparkEnergy = clamp(0.55 + 0.35 * fireSample.emberPulse + 0.10 * (0.5 + 0.5 * waveC), 0, 1);
      return fireSample;
    }

    function emitSpark() {
      if (disposed || isSteady()) return false;
      const slot = sparks[sparkHead];
      const wasActive = slot.active;
      if (sparkEmittedCount >= sparkCapacity) sparkWrapCount++;

      slot.active = true;
      slot.age = 0;
      slot.life = 1.45 + nextRand() * 1.15;
      slot.baseX = hearthX + (nextRand() - 0.5) * 0.68;
      slot.baseY = hearthY + nextRand() * 0.22;
      slot.baseZ = hearthZ + (nextRand() - 0.5) * 0.24;
      slot.x = slot.baseX;
      slot.y = slot.baseY;
      slot.z = slot.baseZ;
      slot.vx = (nextRand() - 0.5) * 0.14;
      slot.vy = 0.75 + nextRand() * 0.55;
      slot.vz = (nextRand() - 0.5) * 0.08;
      slot.swirlPhase = nextRand() * Math.PI * 2;
      slot.swirlAmp = 0.06 + nextRand() * 0.08;
      slot.size = 0.028 + nextRand() * 0.026;
      slot.heat = 0.75 + nextRand() * 0.25;
      slot.alpha = 0;

      if (!wasActive) sparkActiveCount++;
      sparkEmittedCount++;
      sparkHead = (sparkHead + 1) % sparkCapacity;
      return true;
    }

    function emitSteam(mugIndex) {
      if (disposed || isSteady()) return false;
      const count = mugs.length;
      const idx = typeof mugIndex === "number" && Number.isFinite(mugIndex)
        ? ((Math.floor(mugIndex) % count) + count) % count
        : nextMugIdx;
      nextMugIdx = (idx + 1) % count;

      const mug = mugs[idx];
      const slot = puffs[head];
      const wasActive = slot.active;
      if (emittedCount >= capacity) wrapCount++;

      slot.active = true;
      slot.age = 0;
      slot.life = 2.0 + nextRand() * 0.9;
      slot.baseX = mug.x + (nextRand() - 0.5) * 0.048;
      slot.baseY = mug.y + nextRand() * 0.022;
      slot.baseZ = mug.z + (nextRand() - 0.5) * 0.048;
      slot.x = slot.baseX;
      slot.y = slot.baseY;
      slot.z = slot.baseZ;
      slot.vx = (nextRand() - 0.5) * 0.036;
      slot.vy = 0.25 + nextRand() * 0.11;
      slot.vz = (nextRand() - 0.5) * 0.036;
      slot.driftPhase = nextRand() * Math.PI * 2;
      slot.driftAmp = 0.04 + nextRand() * 0.034;
      slot.startScale = 0.034 + nextRand() * 0.015;
      slot.endScale = 0.128 + nextRand() * 0.048;
      slot.scale = slot.startScale;
      slot.alpha = 0;
      slot.mugIndex = idx;

      if (!wasActive) activeCount++;
      emittedCount++;
      head = (head + 1) % capacity;
      return true;
    }

    function step(dt) {
      if (disposed) return fillSteamStats();
      if (isSteady()) {
        if (activeCount > 0 || emitAccum > 0 || sparkActiveCount > 0 || sparkEmitAccum > 0) {
          clearPuffs();
          clearSparks();
          syncMesh();
        }
        return fillSteamStats();
      }

      const delta = clamp(finiteOr(dt, 0), 0, 10);

      // Update active steam puffs in place (zero alloc).
      let alive = 0;
      for (let i = 0; i < capacity; i++) {
        const p = puffs[i];
        if (!p.active) continue;
        p.age += delta;
        if (p.age >= p.life) {
          p.active = false;
          p.alpha = 0;
          p.scale = 0;
          continue;
        }
        const u = p.age / p.life;
        const easeOut = 1 - (1 - u) * (1 - u);
        p.x = p.baseX + p.vx * p.age + Math.sin(u * 4.2 + p.driftPhase) * p.driftAmp * u;
        p.y = p.baseY + p.vy * p.age;
        p.z = p.baseZ + p.vz * p.age + Math.cos(u * 3.5 + p.driftPhase) * p.driftAmp * 0.65 * u;
        p.scale = p.startScale + (p.endScale - p.startScale) * easeOut;

        const fadeIn = u < 0.2 ? u / 0.2 : 1;
        const fadeOut = u > 0.2 ? 1 - (u - 0.2) / 0.8 : 1;
        p.alpha = maxAlpha * fadeIn * fadeOut * fadeOut;
        alive++;
      }
      activeCount = alive;

      // Spawn periodic gentle cocoa steam puffs (capped per step to prevent burst spikes on large dt).
      emitAccum += delta;
      let spawned = 0;
      while (emitAccum >= emitInterval && spawned < capacity) {
        emitAccum -= emitInterval;
        emitSteam();
        spawned++;
      }
      if (emitAccum >= emitInterval) emitAccum = emitAccum % emitInterval;

      // Update rising fireplace sparks in place (zero alloc).
      let sparksAlive = 0;
      for (let i = 0; i < sparkCapacity; i++) {
        const sp = sparks[i];
        if (!sp.active) continue;
        sp.age += delta;
        if (sp.age >= sp.life) {
          sp.active = false;
          sp.alpha = 0;
          sp.size = 0;
          sp.heat = 0;
          continue;
        }
        const u = sp.age / sp.life;
        sp.x = sp.baseX + sp.vx * sp.age + Math.sin(u * 6.8 + sp.swirlPhase) * sp.swirlAmp * (0.35 + u);
        sp.y = sp.baseY + sp.vy * sp.age;
        sp.z = sp.baseZ + sp.vz * sp.age + Math.cos(u * 5.6 + sp.swirlPhase) * sp.swirlAmp * 0.6 * (0.35 + u);
        sp.heat = clamp(1 - u * 0.72, 0.15, 1);
        const fadeIn = u < 0.12 ? u / 0.12 : 1;
        const fadeOut = 1 - u;
        sp.alpha = clamp(fadeIn * fadeOut * 0.88, 0, 1);
        sparksAlive++;
      }
      sparkActiveCount = sparksAlive;

      sparkEmitAccum += delta;
      let sparksSpawned = 0;
      while (sparkEmitAccum >= sparkEmitInterval && sparksSpawned < sparkCapacity) {
        sparkEmitAccum -= sparkEmitInterval;
        emitSpark();
        sparksSpawned++;
      }
      if (sparkEmitAccum >= sparkEmitInterval) sparkEmitAccum = sparkEmitAccum % sparkEmitInterval;

      syncMesh();
      return fillSteamStats();
    }

    function applySteadyChange() {
      if (isSteady()) {
        clearPuffs();
        clearSparks();
        waveEndsAt = -Infinity;
        syncMesh();
      }
    }

    function setReduceMotion(on) {
      reduceMotion = !!on;
      applySteadyChange();
      return reduceMotion;
    }

    function setCalm(on) {
      calm = !!on;
      applySteadyChange();
      return calm;
    }

    function setGreetingResult(now, triggered, kind) {
      const steady = isSteady();
      const waveActive = !steady && now < waveEndsAt;
      const frac = waveActive ? clamp((waveEndsAt - now) / waveDuration, 0, 1) : 0;
      const sinceGlobal = now - lastGlobalAt;
      const remGlobal = Number.isFinite(sinceGlobal) ? Math.max(0, globalCooldown - sinceGlobal) : 0;

      greetingOut.triggered = triggered;
      greetingOut.kind = triggered ? kind : "";
      greetingOut.waveActive = waveActive;
      greetingOut.waveWeight = waveActive ? Math.sin(frac * Math.PI) : 0;
      greetingOut.waveDuration = waveActive ? waveDuration : 0;
      greetingOut.animateWave = waveActive;
      greetingOut.lineIndex = activeLineIndex;
      greetingOut.line = activeLineIndex >= 0 ? GREETINGS[activeLineIndex] : "";
      greetingOut.cooldownRemaining = remGlobal;
      return greetingOut;
    }

    function tryGreet(kind, now) {
      const t = finiteOr(now, NaN);
      if (disposed || !Number.isFinite(t) || (kind !== "entry" && kind !== "proximity")) {
        greetingOut.triggered = false;
        greetingOut.kind = "";
        greetingOut.waveActive = false;
        greetingOut.waveWeight = 0;
        greetingOut.waveDuration = 0;
        greetingOut.animateWave = false;
        greetingOut.lineIndex = activeLineIndex;
        greetingOut.line = activeLineIndex >= 0 ? GREETINGS[activeLineIndex] : "";
        greetingOut.cooldownRemaining = 0;
        return greetingOut;
      }

      if (t - lastGlobalAt < globalCooldown) {
        return setGreetingResult(t, false, "");
      }

      const kindCooldown = kind === "entry" ? entryCooldown : proximityCooldown;
      const lastKindAt = kind === "entry" ? lastEntryAt : lastProxAt;
      if (t - lastKindAt < kindCooldown) {
        return setGreetingResult(t, false, "");
      }

      lastGlobalAt = t;
      if (kind === "entry") {
        lastEntryAt = t;
      } else {
        lastProxAt = t;
        proxArmed = false;
      }

      activeLineIndex = lineCursor;
      lineCursor = (lineCursor + 1) % GREETINGS.length;
      waveEndsAt = isSteady() ? t : t + waveDuration;
      return setGreetingResult(t, true, kind);
    }

    function updateKeeper(now, playerX, playerZ, entered) {
      const t = finiteOr(now, NaN);
      if (disposed || !Number.isFinite(t)) {
        return tryGreet("", NaN);
      }

      const px = finiteOr(playerX, keeperX + proximityExitRadius + 1);
      const pz = finiteOr(playerZ, keeperZ + proximityExitRadius + 1);
      const dx = px - keeperX;
      const dz = pz - keeperZ;
      const dist2 = dx * dx + dz * dz;

      if (dist2 >= proximityExitR2) {
        proxArmed = true;
      }

      if (entered) {
        notifyHearthCaption();
        const res = tryGreet("entry", t);
        if (res.triggered) {
          if (dist2 <= proximityR2) proxArmed = false;
          return res;
        }
      }

      if (proxArmed && dist2 <= proximityR2) {
        return tryGreet("proximity", t);
      }

      return setGreetingResult(t, false, "");
    }

    function releaseMesh() {
      if (mesh && mesh.parent && typeof mesh.parent.remove === "function") {
        mesh.parent.remove(mesh);
      }
      if (geometry && typeof geometry.dispose === "function") geometry.dispose();
      if (material && typeof material.dispose === "function") material.dispose();
      mesh = null;
      geometry = null;
      material = null;
      scratchMat = null;
      scratchPos = null;
      scratchQuat = null;
      scratchScl = null;
    }

    function mount(scene, threeLib) {
      if (disposed) return null;
      const T3 = threeLib || (typeof window !== "undefined" ? window.THREE : null);
      if (!scene || typeof scene.add !== "function" || !T3 || typeof T3.InstancedMesh !== "function") {
        return null;
      }

      // Guard against duplicate mounts leaking geometry/material or adding extra draw calls.
      releaseMesh();

      geometry = new T3.SphereGeometry(1, 6, 5);
      material = new T3.MeshBasicMaterial({
        color: 0xfff6e8,
        transparent: true,
        opacity: maxAlpha,
        depthWrite: false
      });
      mesh = new T3.InstancedMesh(geometry, material, capacity);
      mesh.count = capacity;
      mesh.frustumCulled = false;
      mesh.name = "lodgeCozySteam";
      mesh.userData = { drawCalls: 1 };

      if (mesh.instanceMatrix && typeof mesh.instanceMatrix.setUsage === "function" && T3.DynamicDrawUsage !== undefined) {
        mesh.instanceMatrix.setUsage(T3.DynamicDrawUsage);
      }

      if (typeof T3.Matrix4 === "function") scratchMat = new T3.Matrix4();
      if (typeof T3.Vector3 === "function") {
        scratchPos = new T3.Vector3(0, 0, 0);
        scratchScl = new T3.Vector3(0, 0, 0);
      }
      if (typeof T3.Quaternion === "function") scratchQuat = new T3.Quaternion(0, 0, 0, 1);

      syncMesh();
      scene.add(mesh);
      if (!countedMount) {
        countedMount = true;
        activeMountedHearths++;
      }
      notifyHearthCaption();
      return mesh;
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      if (countedMount) {
        countedMount = false;
        activeMountedHearths = Math.max(0, activeMountedHearths - 1);
      }
      hearthCaptionSent = false;
      if (activeMountedHearths === 0) staticHearthCaptionSent = false;
      releaseMesh();
      clearPuffs();
      clearSparks();
      waveEndsAt = -Infinity;
    }

    function reset() {
      hearthCaptionSent = false;
      staticHearthCaptionSent = false;
      clearPuffs();
      clearSparks();
      head = 0;
      emittedCount = 0;
      wrapCount = 0;
      nextMugIdx = 0;
      sparkHead = 0;
      sparkEmittedCount = 0;
      sparkWrapCount = 0;
      rngState = initialSeed;
      lastGlobalAt = -Infinity;
      lastEntryAt = -Infinity;
      lastProxAt = -Infinity;
      proxArmed = true;
      waveEndsAt = -Infinity;
      lineCursor = 0;
      activeLineIndex = -1;
      syncMesh();
    }

    function applyHearth(targets, sample) {
      const ok = applyHearthSample(targets, sample || fireSample, true);
      if (ok) notifyHearthCaption();
      return ok;
    }

    return {
      sampleFire: sampleFire,
      applyHearth: applyHearth,
      emitSteam: emitSteam,
      emitSpark: emitSpark,
      step: step,
      syncMesh: syncMesh,
      getSteamPuffs: function () { return puffs; },
      getSteamStats: fillSteamStats,
      getSparks: function () { return sparks; },
      getSparkStats: fillSparkStats,
      tryGreet: tryGreet,
      updateKeeper: updateKeeper,
      setReduceMotion: setReduceMotion,
      setCalm: setCalm,
      isReduceMotion: function () { return reduceMotion; },
      isCalm: function () { return calm; },
      isSteady: isSteady,
      mount: mount,
      getMesh: function () { return mesh; },
      getDrawCallCount: function () { return mesh ? 1 : 0; },
      isDisposed: function () { return disposed; },
      reset: reset,
      dispose: dispose
    };
  }

  const defaultCtrl = create();

  SD.LodgeCozy = {
    DEFAULT_CAPACITY: DEFAULT_CAPACITY,
    DEFAULT_SPARK_CAPACITY: DEFAULT_SPARK_CAPACITY,
    DEFAULT_BASE_INTENSITY: DEFAULT_BASE_INTENSITY,
    DEFAULT_MUGS: DEFAULT_MUGS,
    DEFAULT_HEARTH: DEFAULT_HEARTH,
    GREETINGS: GREETINGS,
    create: create,
    sampleFire: defaultCtrl.sampleFire,
    applyHearth: applyHearthSample,
    emitSteam: defaultCtrl.emitSteam,
    emitSpark: defaultCtrl.emitSpark,
    step: defaultCtrl.step,
    syncMesh: defaultCtrl.syncMesh,
    getSteamPuffs: defaultCtrl.getSteamPuffs,
    getSteamStats: defaultCtrl.getSteamStats,
    getSparks: defaultCtrl.getSparks,
    getSparkStats: defaultCtrl.getSparkStats,
    tryGreet: defaultCtrl.tryGreet,
    updateKeeper: defaultCtrl.updateKeeper,
    setReduceMotion: defaultCtrl.setReduceMotion,
    setCalm: defaultCtrl.setCalm,
    isReduceMotion: defaultCtrl.isReduceMotion,
    isCalm: defaultCtrl.isCalm,
    isSteady: defaultCtrl.isSteady,
    mount: defaultCtrl.mount,
    getMesh: defaultCtrl.getMesh,
    getDrawCallCount: defaultCtrl.getDrawCallCount,
    isDisposed: defaultCtrl.isDisposed,
    reset: defaultCtrl.reset,
    dispose: defaultCtrl.dispose
  };
})(window.SD);

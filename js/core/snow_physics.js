/* Snow Day core: AAA snow trails, slope banking, cozy carving momentum, and snowball packing math.
   Pure math classic IIFE on window.SD -> SD.SnowPhysics (zero DOM, zero Three.js, zero per-frame allocations). */
window.SD = window.SD || {};
(function (SD) {
  "use strict";

  const DEFAULT_MAX_MARKS = 160;
  const LOW_MAX_MARKS = 64;
  const MED_MAX_MARKS = 112;
  const MAX_BANK = 0.9;        // radians (~51.6 deg): exact up to 45 deg slopes, clamped against cliffs
  const MAX_DT = 0.1;          // seconds: clamps frame spikes for spring stability
  const MAX_LEAN = 0.55;       // radians (~31.5 deg) visual carve lean limit
  const PACK_RATE = 0.09;      // packing curve rate per meter rolled on snow
  const PACK_MAX_RATIO = 4.5;  // prevents tiny snowballs from growing unboundedly
  const PACK_MAX_ADD = 1.1;    // maximum radius added over baseR

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const finite = (v, fallback) => (Number.isFinite(v) ? v : fallback);

  const KIND_DEFAULTS = {
    footprint: { width: 0.28, length: 0.52, maxAge: 14, minDist: 0.55 },
    sled:      { width: 0.72, length: 0.65, maxAge: 18, minDist: 0.35 },
    snowball:  { width: 0.48, length: 0.50, maxAge: 16, minDist: 0.30 }
  };

  /* Surface physics profiles:
     - snow:  soft grip, smooth cozy drift
     - ice:   low drag/accel, long playful glide, wide drift
     - wood:  crisp turn response, tight grip
     - stone: crispest turn response, tightest grip */
  const SURFACES = Object.freeze({
    snow:  Object.freeze({ accel: 7.5,  drag: 4.0,  turnGain: 2.35, turnSpring: 9.0,  driftGain: 0.42, driftGrip: 4.8,  maxDrift: 0.55, maxSpeed: 28, maxTurn: 3.4, packGain: 1.0  }),
    ice:   Object.freeze({ accel: 3.4,  drag: 1.15, turnGain: 1.65, turnSpring: 3.6,  driftGain: 1.0,  driftGrip: 1.35, maxDrift: 0.95, maxSpeed: 32, maxTurn: 2.8, packGain: 0.28 }),
    wood:  Object.freeze({ accel: 13.5, drag: 7.8,  turnGain: 3.0,  turnSpring: 16.0, driftGain: 0.14, driftGrip: 11.5, maxDrift: 0.22, maxSpeed: 26, maxTurn: 4.2, packGain: 0.15 }),
    stone: Object.freeze({ accel: 15.0, drag: 8.8,  turnGain: 3.15, turnSpring: 18.0, driftGain: 0.10, driftGrip: 13.0, maxDrift: 0.18, maxSpeed: 26, maxTurn: 4.4, packGain: 0.10 })
  });

  function normalizeSurface(surface) {
    if (typeof surface !== "string") return "snow";
    const s = surface.toLowerCase();
    return Object.prototype.hasOwnProperty.call(SURFACES, s) ? s : "snow";
  }

  function normalizeKind(kind) {
    if (typeof kind !== "string") return "footprint";
    const k = kind.toLowerCase();
    return Object.prototype.hasOwnProperty.call(KIND_DEFAULTS, k) ? k : "footprint";
  }

  function qualityCap(tier, maxMarks) {
    if (typeof tier === "boolean") return tier ? Math.min(maxMarks, LOW_MAX_MARKS) : maxMarks;
    const t = typeof tier === "string" ? tier.toLowerCase() : "high";
    if (t === "low" || t === "lite" || t === "fastest") return Math.min(maxMarks, LOW_MAX_MARKS);
    if (t === "medium" || t === "med") return Math.min(maxMarks, MED_MAX_MARKS);
    return maxMarks;
  }

  function normalizeQuality(tier) {
    if (typeof tier === "boolean") return tier ? "low" : "high";
    const t = typeof tier === "string" ? tier.toLowerCase() : "high";
    if (t === "low" || t === "lite" || t === "fastest") return t;
    if (t === "medium" || t === "med") return "medium";
    if (t === "ultra" || t === "auto") return t;
    return "high";
  }

  function makeSlot() {
    return {
      kind: "footprint",
      x: 0,
      y: 0,
      z: 0,
      angle: 0,
      width: 0,
      length: 0,
      age: 0,
      maxAge: 14,
      alpha: 0,
      side: 0,
      surface: "snow",
      active: false
    };
  }

  /**
   * Creates a fixed-capacity ring buffer for footprints, sled carve tracks, and rolling snowball trails.
   * All slots and per-kind distance gates are allocated once up front so steady-state updates create zero garbage.
   */
  function createTrail(maxMarksInput) {
    const maxMarks = Math.max(1, Math.floor(finite(maxMarksInput, DEFAULT_MAX_MARKS)));
    const pool = new Array(maxMarks);
    for (let i = 0; i < maxMarks; i++) pool[i] = makeSlot();

    const gates = {
      footprint: { x: 0, z: 0, hasLast: false },
      sled:      { x: 0, z: 0, hasLast: false },
      snowball:  { x: 0, z: 0, hasLast: false }
    };

    let capacity = maxMarks;
    let quality = "high";
    let head = 0;
    let count = 0;
    let activeCount = 0;
    let footSide = -1;

    function oldestIndex() {
      return (head - count + maxMarks) % maxMarks;
    }

    function reset() {
      for (let i = 0; i < maxMarks; i++) {
        const s = pool[i];
        s.active = false;
        s.age = 0;
        s.alpha = 0;
      }
      gates.footprint.hasLast = false; gates.footprint.x = 0; gates.footprint.z = 0;
      gates.sled.hasLast = false;      gates.sled.x = 0;      gates.sled.z = 0;
      gates.snowball.hasLast = false;  gates.snowball.x = 0;  gates.snowball.z = 0;
      head = 0;
      count = 0;
      activeCount = 0;
      footSide = -1;
    }

    function setQuality(tier) {
      quality = normalizeQuality(tier);
      capacity = qualityCap(tier, maxMarks);
      if (count > capacity) {
        const drop = count - capacity;
        for (let i = 0; i < drop; i++) {
          const idx = (head - count + i + maxMarks) % maxMarks;
          const s = pool[idx];
          if (s.active) {
            s.active = false;
            s.alpha = 0;
            if (activeCount > 0) activeCount--;
          }
        }
        count = capacity;
      }
      return capacity;
    }

    /**
     * Distance-gated stamp into the ring buffer.
     * Idle standing at or below minDist never spams marks.
     */
    function stamp(x, z, y, angle, kind, width, length, maxAge, surface, minDist) {
      if (capacity <= 0 || !Number.isFinite(x) || !Number.isFinite(z)) return false;
      const k = normalizeKind(kind);
      const def = KIND_DEFAULTS[k];
      const gate = gates[k];
      const distReq = Number.isFinite(minDist) && minDist >= 0 ? minDist : def.minDist;

      if (gate.hasLast) {
        const dx = x - gate.x;
        const dz = z - gate.z;
        if (dx * dx + dz * dz < distReq * distReq) return false;
      }

      if (count === capacity) {
        const old = pool[oldestIndex()];
        if (old.active) {
          old.active = false;
          old.alpha = 0;
          if (activeCount > 0) activeCount--;
        }
      } else {
        count++;
      }

      const slot = pool[head];
      slot.kind = k;
      slot.x = x;
      slot.y = finite(y, 0);
      slot.z = z;
      slot.angle = finite(angle, 0);
      slot.width = Number.isFinite(width) && width > 0 ? width : def.width;
      slot.length = Number.isFinite(length) && length > 0 ? length : def.length;
      slot.maxAge = Number.isFinite(maxAge) && maxAge > 0 ? maxAge : def.maxAge;
      slot.age = 0;
      slot.alpha = 1;
      slot.surface = normalizeSurface(surface);
      slot.active = true;
      if (k === "footprint") {
        slot.side = footSide;
        footSide = -footSide;
      } else {
        slot.side = 0;
      }

      head = (head + 1) % maxMarks;
      activeCount++;
      gate.x = x;
      gate.z = z;
      gate.hasLast = true;
      return true;
    }

    /** Linear age fade and expiry trim across active marks. */
    function update(dt) {
      if (!Number.isFinite(dt) || dt <= 0) return activeCount;
      let live = 0;
      for (let i = 0; i < count; i++) {
        const s = pool[(head - count + i + maxMarks) % maxMarks];
        if (!s.active) continue;
        s.age += dt;
        if (s.age >= s.maxAge) {
          s.age = s.maxAge;
          s.alpha = 0;
          s.active = false;
        } else {
          s.alpha = clamp(1 - s.age / s.maxAge, 0, 1);
          live++;
        }
      }
      while (count > 0 && !pool[oldestIndex()].active) count--;
      activeCount = live;
      return activeCount;
    }

    /** Logical index 0 = oldest mark currently in ring, count - 1 = newest mark. */
    function getMark(index) {
      if (!Number.isInteger(index) || index < 0 || index >= count) return null;
      return pool[(head - count + index + maxMarks) % maxMarks];
    }

    function getSlot(rawIndex) {
      if (!Number.isInteger(rawIndex) || rawIndex < 0 || rawIndex >= maxMarks) return null;
      return pool[rawIndex];
    }

    function forEachActive(fn) {
      if (typeof fn !== "function") return;
      for (let i = 0; i < count; i++) {
        const s = pool[(head - count + i + maxMarks) % maxMarks];
        if (s.active) fn(s, i);
      }
    }

    return {
      stamp,
      update,
      reset,
      setQuality,
      getQuality: () => quality,
      getCapacity: () => capacity,
      getMaxMarks: () => maxMarks,
      getCount: () => count,
      getActiveCount: () => activeCount,
      getMark,
      getSlot,
      forEachActive
    };
  }

  const _defaultTrail = createTrail(DEFAULT_MAX_MARKS);
  const _bankOut = { pitch: 0, roll: 0, normalY: 1 };

  /**
   * Computes terrain slope banking in right-handed Y-up (+Z forward, +X right) coordinates.
   * Returns a reusable { pitch, roll, normalY } object (or writes into caller-supplied `out`).
   * - Rising terrain toward +Z (hF > hB) produces negative pitch (nose +Z tilts up).
   * - Rising terrain toward +X (hR > hL) produces positive roll (right side tilts up).
   * - normalY is strictly in (0, 1], equal to 1 on flat ground.
   */
  function slopeBank(hL, hR, hB, hF, spacing, out) {
    const target = out || _bankOut;
    const s = Number.isFinite(spacing) && spacing > 0 ? Math.max(spacing, 1e-4) : 1;
    const span = s * 2;
    const l = finite(hL, 0);
    const r = finite(hR, 0);
    const b = finite(hB, 0);
    const f = finite(hF, 0);
    const dhdx = (r - l) / span;
    const dhdz = (f - b) / span;

    target.pitch = clamp(-Math.atan2(f - b, span), -MAX_BANK, MAX_BANK);
    target.roll = clamp(Math.atan2(r - l, span), -MAX_BANK, MAX_BANK);
    target.normalY = 1 / Math.sqrt(dhdx * dhdx + 1 + dhdz * dhdz);
    return target;
  }

  /**
   * Cozy drift/momentum spring step, mutating and returning `state` in-place (zero allocation).
   * Fields managed on `state`: speed, turnRate, heading, drift, lean, vx, vz.
   */
  function carveStep(state, inputTurn, targetSpeed, dt, surface) {
    const p = SURFACES[normalizeSurface(surface)];
    if (!state || typeof state !== "object") return state;

    let speed = finite(state.speed, 0);
    let turnRate = finite(state.turnRate, 0);
    let heading = finite(state.heading, 0);
    let drift = finite(state.drift, 0);
    let lean = finite(state.lean, 0);

    if (!Number.isFinite(dt) || dt <= 0) {
      const travel0 = heading - drift;
      state.speed = clamp(speed, -p.maxSpeed, p.maxSpeed);
      state.turnRate = clamp(turnRate, -p.maxTurn, p.maxTurn);
      state.heading = heading;
      state.drift = clamp(drift, -p.maxDrift, p.maxDrift);
      state.lean = clamp(lean, -MAX_LEAN, MAX_LEAN);
      state.vx = Math.sin(travel0) * state.speed;
      state.vz = Math.cos(travel0) * state.speed;
      return state;
    }

    const sdt = clamp(dt, 0, MAX_DT);
    const turn = clamp(finite(inputTurn, 0), -1, 1);
    const goalSpeed = clamp(finite(targetSpeed, 0), -p.maxSpeed, p.maxSpeed);

    const sameDirGrow = goalSpeed * speed >= 0 && Math.abs(goalSpeed) > Math.abs(speed);
    const speedRate = sameDirGrow ? p.accel : p.drag;
    const kSpeed = 1 - Math.exp(-speedRate * sdt);
    speed = clamp(speed + (goalSpeed - speed) * kSpeed, -p.maxSpeed, p.maxSpeed);

    const desiredTurn = turn * p.turnGain;
    const kTurn = 1 - Math.exp(-p.turnSpring * sdt);
    turnRate = clamp(turnRate + (desiredTurn - turnRate) * kTurn, -p.maxTurn, p.maxTurn);

    const dHeading = turnRate * sdt;
    heading += dHeading;

    const speedFactor = clamp(Math.abs(speed) / 8, 0, 1);
    const kDrift = 1 - Math.exp(-p.driftGrip * sdt);
    // Turning creates momentum slip; surface grip pulls the travel vector back toward heading.
    drift = clamp((drift + dHeading * p.driftGain * speedFactor) * (1 - kDrift), -p.maxDrift, p.maxDrift);

    const targetLean = clamp(-turnRate * 0.16 * speedFactor, -MAX_LEAN, MAX_LEAN);
    const kLean = 1 - Math.exp(-8.5 * sdt);
    lean = clamp(lean + (targetLean - lean) * kLean, -MAX_LEAN, MAX_LEAN);

    const travel = heading - drift;
    state.speed = speed;
    state.turnRate = turnRate;
    state.heading = heading;
    state.drift = drift;
    state.lean = lean;
    state.vx = Math.sin(travel) * speed;
    state.vz = Math.cos(travel) * speed;
    return state;
  }

  /**
   * Asymptotic snowball packing curve: grows rapidly while fluffy, packs tightly toward a clean cap,
   * and slows substantially on non-snow surfaces.
   */
  function packRadius(baseR, distanceRolled, surface) {
    const r0 = Number.isFinite(baseR) && baseR > 0 ? baseR : 0;
    if (r0 === 0) return 0;
    const d = Number.isFinite(distanceRolled) && distanceRolled > 0 ? distanceRolled : 0;
    if (d === 0) return r0;

    const p = SURFACES[normalizeSurface(surface)];
    const cap = Math.max(r0, Math.min(r0 * PACK_MAX_RATIO, r0 + PACK_MAX_ADD));
    const maxGain = cap - r0;
    if (maxGain <= 0) return r0;

    const growth = maxGain * (1 - Math.exp(-d * PACK_RATE * p.packGain));
    return clamp(r0 + growth, r0, cap);
  }

  function resetAll() {
    _defaultTrail.reset();
    _bankOut.pitch = 0;
    _bankOut.roll = 0;
    _bankOut.normalY = 1;
  }

  SD.SnowPhysics = {
    DEFAULT_MAX_MARKS,
    LOW_MAX_MARKS,
    MED_MAX_MARKS,
    SURFACES,
    clamp,
    createTrail,
    stamp: _defaultTrail.stamp,
    update: _defaultTrail.update,
    reset: resetAll,
    setQuality: _defaultTrail.setQuality,
    getQuality: _defaultTrail.getQuality,
    getCapacity: _defaultTrail.getCapacity,
    getMaxMarks: _defaultTrail.getMaxMarks,
    getCount: _defaultTrail.getCount,
    getActiveCount: _defaultTrail.getActiveCount,
    getMark: _defaultTrail.getMark,
    getSlot: _defaultTrail.getSlot,
    forEachActive: _defaultTrail.forEachActive,
    slopeBank,
    carveStep,
    packRadius
  };
})(window.SD);

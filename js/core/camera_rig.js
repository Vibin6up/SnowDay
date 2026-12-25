/* Snow Day core: AAA critically damped spring camera rig (zero DOM / zero Three.js / zero per-frame allocations).
   Provides velocity look-ahead scaled from walk (5 u/s) to reindeer ride (21.5 u/s), soft wall pull-in via injected
   clipCheck, doorway/portrait framing presets, optional micro-kick channel, and calm / reduce-motion controls. */
window.SD = window.SD || {};
(function (SD) {
  "use strict";

  const WALK_SPEED = 5.0;
  const REINDEER_SPEED = 21.5;
  const DEADZONE_SPEED = 0.05;
  const BASE_FOV = 42.0;
  const FOV_MIN = 20.0;
  const FOV_MAX = 78.0;
  const KICK_POS_MAX = 0.6;
  const KICK_FOV_MAX = 6.0;
  const KICK_SMOOTH = 0.09;
  const PRESET_BLEND_TIME = 0.28;
  const FLAG_BLEND_TIME = 0.25;
  const SWAY_SPEED_BLEND_TIME = 0.3;
  const EXP_CUTOFF = 40.0;
  const TWO_PI = Math.PI * 2;
  const PI = Math.PI;

  const PRESETS = Object.freeze({
    town: Object.freeze({
      distance: 10.5,
      height: 4.8,
      side: 0.0,
      lookHeight: 1.85,
      lookForward: 0.8,
      fov: 42.0,
      fovSpeedBoost: 4.0,
      posSmooth: 0.28,
      lookSmooth: 0.20,
      fovSmooth: 0.35,
      lookAheadScale: 1.0,
      lookAheadSmooth: 0.26,
      maxLookAhead: 2.8,
      maxLookAheadFrac: 0.28,
      swayAmp: 0.045,
      swayFreq: 0.65,
      clipMinDist: 1.8,
      clipInTime: 0.045,
      clipOutTime: 0.45,
      clipPad: 0.35,
      pitchMin: -0.25,
      pitchMax: 0.68
    }),
    ride: Object.freeze({
      distance: 13.0,
      height: 5.4,
      side: 0.0,
      lookHeight: 2.1,
      lookForward: 1.4,
      fov: 46.0,
      fovSpeedBoost: 10.0,
      posSmooth: 0.22,
      lookSmooth: 0.16,
      fovSmooth: 0.30,
      lookAheadScale: 1.25,
      lookAheadSmooth: 0.20,
      maxLookAhead: 4.2,
      maxLookAheadFrac: 0.32,
      swayAmp: 0.06,
      swayFreq: 0.85,
      clipMinDist: 2.2,
      clipInTime: 0.04,
      clipOutTime: 0.50,
      clipPad: 0.40,
      pitchMin: -0.22,
      pitchMax: 0.62
    }),
    doorway: Object.freeze({
      distance: 5.2,
      height: 2.85,
      side: 0.35,
      lookHeight: 1.75,
      lookForward: 0.4,
      fov: 38.0,
      fovSpeedBoost: 0.0,
      posSmooth: 0.30,
      lookSmooth: 0.22,
      fovSmooth: 0.35,
      lookAheadScale: 0.15,
      lookAheadSmooth: 0.32,
      maxLookAhead: 0.55,
      maxLookAheadFrac: 0.12,
      swayAmp: 0.02,
      swayFreq: 0.45,
      clipMinDist: 1.35,
      clipInTime: 0.035,
      clipOutTime: 0.55,
      clipPad: 0.28,
      pitchMin: -0.18,
      pitchMax: 0.52
    }),
    portrait: Object.freeze({
      distance: 3.6,
      height: 1.95,
      side: 0.25,
      lookHeight: 1.62,
      lookForward: 0.0,
      fov: 30.0,
      fovSpeedBoost: 0.0,
      posSmooth: 0.34,
      lookSmooth: 0.24,
      fovSmooth: 0.40,
      lookAheadScale: 0.0,
      lookAheadSmooth: 0.35,
      maxLookAhead: 0.0,
      maxLookAheadFrac: 0.0,
      swayAmp: 0.015,
      swayFreq: 0.40,
      clipMinDist: 1.2,
      clipInTime: 0.04,
      clipOutTime: 0.48,
      clipPad: 0.22,
      pitchMin: -0.15,
      pitchMax: 0.40
    }),
    lodge: Object.freeze({
      distance: 8.2,
      height: 4.2,
      side: 0.0,
      lookHeight: 1.85,
      lookForward: 0.35,
      fov: 40.0,
      fovSpeedBoost: 1.5,
      posSmooth: 0.32,
      lookSmooth: 0.24,
      fovSmooth: 0.38,
      lookAheadScale: 0.45,
      lookAheadSmooth: 0.30,
      maxLookAhead: 1.25,
      maxLookAheadFrac: 0.18,
      swayAmp: 0.025,
      swayFreq: 0.50,
      clipMinDist: 1.6,
      clipInTime: 0.04,
      clipOutTime: 0.50,
      clipPad: 0.32,
      pitchMin: -0.22,
      pitchMax: 0.58
    }),
    sled: Object.freeze({
      distance: 14.5,
      height: 6.0,
      side: 0.0,
      lookHeight: 2.0,
      lookForward: 1.8,
      fov: 48.0,
      fovSpeedBoost: 12.0,
      posSmooth: 0.20,
      lookSmooth: 0.14,
      fovSmooth: 0.28,
      lookAheadScale: 1.35,
      lookAheadSmooth: 0.18,
      maxLookAhead: 4.8,
      maxLookAheadFrac: 0.34,
      swayAmp: 0.075,
      swayFreq: 0.95,
      clipMinDist: 2.4,
      clipInTime: 0.04,
      clipOutTime: 0.55,
      clipPad: 0.42,
      pitchMin: -0.20,
      pitchMax: 0.60
    })
  });

  const PRESET_NAMES = Object.freeze(["town", "ride", "doorway", "portrait", "lodge", "sled"]);

  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }

  function finiteOr(v, fallback) {
    return typeof v === "number" && Number.isFinite(v) ? v : fallback;
  }

  function expEase(cur, goal, timeConst, dt) {
    if (timeConst <= 1e-5) return goal;
    const u = dt / timeConst;
    if (u >= EXP_CUTOFF) return goal;
    return goal + (cur - goal) * Math.exp(-u);
  }

  function resolvePresetName(name) {
    return typeof name === "string" && Object.prototype.hasOwnProperty.call(PRESETS, name)
      ? name
      : "town";
  }

  // Reusable 2-scalar spring output slot to avoid per-call tuple allocations.
  let _spVal = 0;
  let _spVel = 0;

  // Exact analytical critically damped spring (unconditionally stable for any finite dt >= 0).
  function springStep(val, vel, goal, smoothTime, dt) {
    if (smoothTime <= 1e-5) {
      _spVal = goal;
      _spVel = 0;
      return;
    }
    const omega = 2.0 / smoothTime;
    const u = omega * dt;
    if (u >= EXP_CUTOFF) {
      _spVal = goal;
      _spVel = 0;
      return;
    }
    const x = val - goal;
    const e = Math.exp(-u);
    const temp = (vel + omega * x) * dt;
    _spVel = (vel - omega * temp) * e;
    _spVal = goal + (x + temp) * e;
  }

  function create(options) {
    const opts = options || {};
    let presetName = resolvePresetName(opts.preset);
    let presetGoal = PRESETS[presetName];
    let clipCheck = typeof opts.clipCheck === "function" ? opts.clipCheck : null;
    let reduceMotion = !!opts.reduceMotion;
    let calm = !!opts.calm;
    let initialized = false;

    // Blended active preset parameters (flat scalars, zero heap churn).
    let pDistance = presetGoal.distance;
    let pHeight = presetGoal.height;
    let pSide = presetGoal.side;
    let pLookHeight = presetGoal.lookHeight;
    let pLookForward = presetGoal.lookForward;
    let pFov = presetGoal.fov;
    let pFovSpeedBoost = presetGoal.fovSpeedBoost;
    let pPosSmooth = presetGoal.posSmooth;
    let pLookSmooth = presetGoal.lookSmooth;
    let pFovSmooth = presetGoal.fovSmooth;
    let pLookAheadScale = presetGoal.lookAheadScale;
    let pLookAheadSmooth = presetGoal.lookAheadSmooth;
    let pMaxLookAhead = presetGoal.maxLookAhead;
    let pMaxLookAheadFrac = presetGoal.maxLookAheadFrac;
    let pSwayAmp = presetGoal.swayAmp;
    let pSwayFreq = presetGoal.swayFreq;
    let pClipMinDist = presetGoal.clipMinDist;
    let pClipInTime = presetGoal.clipInTime;
    let pClipOutTime = presetGoal.clipOutTime;
    let pClipPad = presetGoal.clipPad;
    let pPitchMin = presetGoal.pitchMin;
    let pPitchMax = presetGoal.pitchMax;

    // Comfort-mode multipliers (blended smoothly; kicks snap off immediately when disabled).
    let swayMul = reduceMotion ? 0.0 : calm ? 0.25 : 1.0;
    let swayFreqMul = reduceMotion ? 0.0 : calm ? 0.5 : 1.0;
    let laScaleMul = reduceMotion ? 0.25 : calm ? 0.45 : 1.0;
    let laSmoothMul = reduceMotion ? 2.5 : calm ? 1.8 : 1.0;
    let fovBoostMul = reduceMotion ? 0.0 : calm ? 0.35 : 1.0;

    // Unclipped follow camera spring state.
    let posX = 0, posY = 0, posZ = 0;
    let posVX = 0, posVY = 0, posVZ = 0;

    // Look-at spring state.
    let lookX = 0, lookY = 0, lookZ = 0;
    let lookVX = 0, lookVY = 0, lookVZ = 0;

    // Velocity look-ahead spring state (XZ world space).
    let laX = 0, laZ = 0;
    let laVX = 0, laVZ = 0;

    // FOV spring state.
    let fov = pFov;
    let fovV = 0;

    // Wall pull-in fraction in [0..1] along ray from target anchor to unclipped camera.
    let clipFrac = 1.0;

    // Gentle breathing sway phase.
    let swayPhase = 0.0;
    // Speed-scaled sway gain in [0..1]: 0 when the player stands still (no idle motion-sickness sway),
    // ramps to full at walk speed. Eased so starting/stopping never pops the camera.
    let swaySpeedMul = 0.0;

    // Additive micro-kick channel state.
    let kickX = 0, kickY = 0, kickZ = 0, kickFov = 0;
    let kickVX = 0, kickVY = 0, kickVZ = 0, kickFovV = 0;

    // Last valid target scalars (used if update() is called without a target).
    let lastTX = 0, lastTY = 0, lastTZ = 0;
    let lastVX = 0, lastVZ = 0;
    let lastYaw = 0, lastPitch = 0;

    // Single reusable output object returned on every update()/snap() call.
    const out = {
      posX: 0,
      posY: 0,
      posZ: 0,
      lookX: 0,
      lookY: 0,
      lookZ: 0,
      fov: BASE_FOV
    };

    function snapPresetParams() {
      const p = presetGoal;
      pDistance = p.distance;
      pHeight = p.height;
      pSide = p.side;
      pLookHeight = p.lookHeight;
      pLookForward = p.lookForward;
      pFov = p.fov;
      pFovSpeedBoost = p.fovSpeedBoost;
      pPosSmooth = p.posSmooth;
      pLookSmooth = p.lookSmooth;
      pFovSmooth = p.fovSmooth;
      pLookAheadScale = p.lookAheadScale;
      pLookAheadSmooth = p.lookAheadSmooth;
      pMaxLookAhead = p.maxLookAhead;
      pMaxLookAheadFrac = p.maxLookAheadFrac;
      pSwayAmp = p.swayAmp;
      pSwayFreq = p.swayFreq;
      pClipMinDist = p.clipMinDist;
      pClipInTime = p.clipInTime;
      pClipOutTime = p.clipOutTime;
      pClipPad = p.clipPad;
      pPitchMin = p.pitchMin;
      pPitchMax = p.pitchMax;
    }

    function snapComfortMultipliers() {
      swayMul = reduceMotion ? 0.0 : calm ? 0.25 : 1.0;
      swayFreqMul = reduceMotion ? 0.0 : calm ? 0.5 : 1.0;
      laScaleMul = reduceMotion ? 0.25 : calm ? 0.45 : 1.0;
      laSmoothMul = reduceMotion ? 2.5 : calm ? 1.8 : 1.0;
      fovBoostMul = reduceMotion ? 0.0 : calm ? 0.35 : 1.0;
    }

    function clearKicks() {
      kickX = 0; kickY = 0; kickZ = 0; kickFov = 0;
      kickVX = 0; kickVY = 0; kickVZ = 0; kickFovV = 0;
    }

    function readTarget(target) {
      if (!target || typeof target !== "object") return;
      lastTX = finiteOr(target.x, lastTX);
      lastTY = finiteOr(target.y, lastTY);
      lastTZ = finiteOr(target.z, lastTZ);
      lastYaw = finiteOr(target.yaw, lastYaw);
      lastPitch = finiteOr(target.pitch, lastPitch);
      const hasVX = typeof target.vx === "number" && Number.isFinite(target.vx);
      const hasVZ = typeof target.vz === "number" && Number.isFinite(target.vz);
      if (hasVX || hasVZ) {
        lastVX = hasVX ? target.vx : 0;
        lastVZ = hasVZ ? target.vz : 0;
      } else if (typeof target.speed === "number" && Number.isFinite(target.speed)) {
        lastVX = Math.sin(lastYaw) * target.speed;
        lastVZ = Math.cos(lastYaw) * target.speed;
      } else {
        lastVX = 0;
        lastVZ = 0;
      }
    }

    function computeGoalLookAhead(maxAllowed) {
      if (maxAllowed <= 0 || pLookAheadScale <= 0 || laScaleMul <= 0) {
        return 0;
      }
      const speedXZ = Math.hypot(lastVX, lastVZ);
      if (speedXZ <= DEADZONE_SPEED) return 0;
      const t = clamp((speedXZ - DEADZONE_SPEED) / (REINDEER_SPEED - DEADZONE_SPEED), 0, 1);
      const raw = t * pMaxLookAhead * pLookAheadScale * laScaleMul;
      return raw < maxAllowed ? raw : maxAllowed;
    }

    function evalClipGoal(ox, oy, oz, tx, ty, tz) {
      if (!clipCheck) return 1.0;
      const rayLen = Math.hypot(tx - ox, ty - oy, tz - oz);
      if (rayLen <= 1e-4) return 1.0;
      const raw = clipCheck(ox, oy, oz, tx, ty, tz);
      const frac = typeof raw === "number" && Number.isFinite(raw) ? clamp(raw, 0, 1) : 1.0;
      if (frac >= 1.0) return 1.0;
      const minFrac = Math.min(1.0, pClipMinDist / rayLen);
      const padFrac = pClipPad / rayLen;
      return clamp(frac - padFrac, minFrac, 1.0);
    }

    function snap(target) {
      if (target) readTarget(target);
      snapPresetParams();
      snapComfortMultipliers();
      clearKicks();

      const fx = Math.sin(lastYaw);
      const fz = Math.cos(lastYaw);
      const rx = fz;
      const rz = -fx;
      const pitch = clamp(lastPitch, pPitchMin, pPitchMax);
      const hDist = pDistance * Math.cos(pitch);
      const goalY = Math.max(lastTY + 0.35, lastTY + pHeight - Math.sin(pitch) * pDistance * 0.5);

      const speedXZ = Math.hypot(lastVX, lastVZ);
      const maxLA = Math.min(pMaxLookAhead, pDistance * pMaxLookAheadFrac);
      const laMag = computeGoalLookAhead(maxLA);
      laX = speedXZ > DEADZONE_SPEED ? (lastVX / speedXZ) * laMag : 0;
      laZ = speedXZ > DEADZONE_SPEED ? (lastVZ / speedXZ) * laMag : 0;
      laVX = 0; laVZ = 0;

      // Anchor look-ahead slightly boosts framing clarity while keeping target in safe bounds.
      posX = lastTX - fx * hDist + rx * pSide + laX * 0.35;
      posY = goalY;
      posZ = lastTZ - fz * hDist + rz * pSide + laZ * 0.35;
      posVX = 0; posVY = 0; posVZ = 0;

      lookX = lastTX + fx * pLookForward + rx * pSide * 0.35 + laX;
      lookY = lastTY + pLookHeight;
      lookZ = lastTZ + fz * pLookForward + rz * pSide * 0.35 + laZ;
      lookVX = 0; lookVY = 0; lookVZ = 0;

      const speedT = clamp((speedXZ - DEADZONE_SPEED) / (REINDEER_SPEED - DEADZONE_SPEED), 0, 1);
      fov = clamp(pFov + pFovSpeedBoost * speedT * fovBoostMul, FOV_MIN, FOV_MAX);
      fovV = 0;
      swaySpeedMul = speedXZ > DEADZONE_SPEED ? clamp(speedXZ / WALK_SPEED, 0, 1) : 0;

      const ancX = lastTX;
      const ancY = lastTY + pLookHeight;
      const ancZ = lastTZ;
      clipFrac = evalClipGoal(ancX, ancY, ancZ, posX, posY, posZ);

      out.posX = ancX + (posX - ancX) * clipFrac;
      out.posY = ancY + (posY - ancY) * clipFrac;
      out.posZ = ancZ + (posZ - ancZ) * clipFrac;
      out.lookX = lookX;
      out.lookY = lookY;
      out.lookZ = lookZ;
      out.fov = fov;
      initialized = true;
      return out;
    }

    function update(dtRaw, target) {
      readTarget(target);
      if (!initialized) {
        return snap();
      }
      const dt = typeof dtRaw === "number" && Number.isFinite(dtRaw) && dtRaw > 0 ? dtRaw : 0;

      if (dt > 0) {
        // 1. Blend active preset parameters smoothly toward presetGoal.
        const g = presetGoal;
        pDistance = expEase(pDistance, g.distance, PRESET_BLEND_TIME, dt);
        pHeight = expEase(pHeight, g.height, PRESET_BLEND_TIME, dt);
        pSide = expEase(pSide, g.side, PRESET_BLEND_TIME, dt);
        pLookHeight = expEase(pLookHeight, g.lookHeight, PRESET_BLEND_TIME, dt);
        pLookForward = expEase(pLookForward, g.lookForward, PRESET_BLEND_TIME, dt);
        pFov = expEase(pFov, g.fov, PRESET_BLEND_TIME, dt);
        pFovSpeedBoost = expEase(pFovSpeedBoost, g.fovSpeedBoost, PRESET_BLEND_TIME, dt);
        pPosSmooth = expEase(pPosSmooth, g.posSmooth, PRESET_BLEND_TIME, dt);
        pLookSmooth = expEase(pLookSmooth, g.lookSmooth, PRESET_BLEND_TIME, dt);
        pFovSmooth = expEase(pFovSmooth, g.fovSmooth, PRESET_BLEND_TIME, dt);
        pLookAheadScale = expEase(pLookAheadScale, g.lookAheadScale, PRESET_BLEND_TIME, dt);
        pLookAheadSmooth = expEase(pLookAheadSmooth, g.lookAheadSmooth, PRESET_BLEND_TIME, dt);
        pMaxLookAhead = expEase(pMaxLookAhead, g.maxLookAhead, PRESET_BLEND_TIME, dt);
        pMaxLookAheadFrac = expEase(pMaxLookAheadFrac, g.maxLookAheadFrac, PRESET_BLEND_TIME, dt);
        pSwayAmp = expEase(pSwayAmp, g.swayAmp, PRESET_BLEND_TIME, dt);
        pSwayFreq = expEase(pSwayFreq, g.swayFreq, PRESET_BLEND_TIME, dt);
        pClipMinDist = expEase(pClipMinDist, g.clipMinDist, PRESET_BLEND_TIME, dt);
        pClipInTime = expEase(pClipInTime, g.clipInTime, PRESET_BLEND_TIME, dt);
        pClipOutTime = expEase(pClipOutTime, g.clipOutTime, PRESET_BLEND_TIME, dt);
        pClipPad = expEase(pClipPad, g.clipPad, PRESET_BLEND_TIME, dt);
        pPitchMin = expEase(pPitchMin, g.pitchMin, PRESET_BLEND_TIME, dt);
        pPitchMax = expEase(pPitchMax, g.pitchMax, PRESET_BLEND_TIME, dt);

        // 2. Smooth comfort-mode multipliers (kicks stay hard-disabled when reduceMotion/calm is active).
        const wantSwayMul = reduceMotion ? 0.0 : calm ? 0.25 : 1.0;
        const wantSwayFreqMul = reduceMotion ? 0.0 : calm ? 0.5 : 1.0;
        const wantLAScaleMul = reduceMotion ? 0.25 : calm ? 0.45 : 1.0;
        const wantLASmoothMul = reduceMotion ? 2.5 : calm ? 1.8 : 1.0;
        const wantFovBoostMul = reduceMotion ? 0.0 : calm ? 0.35 : 1.0;
        swayMul = expEase(swayMul, wantSwayMul, FLAG_BLEND_TIME, dt);
        swayFreqMul = expEase(swayFreqMul, wantSwayFreqMul, FLAG_BLEND_TIME, dt);
        laScaleMul = expEase(laScaleMul, wantLAScaleMul, FLAG_BLEND_TIME, dt);
        laSmoothMul = expEase(laSmoothMul, wantLASmoothMul, FLAG_BLEND_TIME, dt);
        fovBoostMul = expEase(fovBoostMul, wantFovBoostMul, FLAG_BLEND_TIME, dt);
      }

      const fx = Math.sin(lastYaw);
      const fz = Math.cos(lastYaw);
      const rx = fz;
      const rz = -fx;
      const pitch = clamp(lastPitch, pPitchMin, pPitchMax);
      const hDist = pDistance * Math.cos(pitch);
      const goalPosYBase = Math.max(lastTY + 0.35, lastTY + pHeight - Math.sin(pitch) * pDistance * 0.5);

      // 3. Velocity look-ahead scaled from walk (5 u/s) to reindeer ride (21.5 u/s), clamped to safe framing.
      const speedXZ = Math.hypot(lastVX, lastVZ);
      const effDist = pDistance * clipFrac;
      const maxLA = Math.min(pMaxLookAhead, effDist * pMaxLookAheadFrac);
      const laMag = computeGoalLookAhead(maxLA);
      const goalLAX = speedXZ > DEADZONE_SPEED ? (lastVX / speedXZ) * laMag : 0;
      const goalLAZ = speedXZ > DEADZONE_SPEED ? (lastVZ / speedXZ) * laMag : 0;

      if (dt > 0) {
        const laSmooth = pLookAheadSmooth * laSmoothMul;
        springStep(laX, laVX, goalLAX, laSmooth, dt);
        laX = _spVal; laVX = _spVel;
        springStep(laZ, laVZ, goalLAZ, laSmooth, dt);
        laZ = _spVal; laVZ = _spVel;
      }
      // Enforce strict safe-framing magnitude cap after spring filtering too.
      const curLALen = Math.hypot(laX, laZ);
      if (curLALen > maxLA && curLALen > 1e-6) {
        const scale = maxLA / curLALen;
        laX *= scale;
        laZ *= scale;
      }

      // 4. Critically damped spring follow for unclipped camera position & look target.
      const goalPosX = lastTX - fx * hDist + rx * pSide + laX * 0.35;
      const goalPosZ = lastTZ - fz * hDist + rz * pSide + laZ * 0.35;
      const goalLookX = lastTX + fx * pLookForward + rx * pSide * 0.35 + laX;
      const goalLookY = lastTY + pLookHeight;
      const goalLookZ = lastTZ + fz * pLookForward + rz * pSide * 0.35 + laZ;

      const speedT = clamp((speedXZ - DEADZONE_SPEED) / (REINDEER_SPEED - DEADZONE_SPEED), 0, 1);
      const goalFov = clamp(pFov + pFovSpeedBoost * speedT * fovBoostMul, FOV_MIN, FOV_MAX);

      if (dt > 0) {
        springStep(posX, posVX, goalPosX, pPosSmooth, dt);
        posX = _spVal; posVX = _spVel;
        springStep(posY, posVY, goalPosYBase, pPosSmooth, dt);
        posY = _spVal; posVY = _spVel;
        springStep(posZ, posVZ, goalPosZ, pPosSmooth, dt);
        posZ = _spVal; posVZ = _spVel;

        springStep(lookX, lookVX, goalLookX, pLookSmooth, dt);
        lookX = _spVal; lookVX = _spVel;
        springStep(lookY, lookVY, goalLookY, pLookSmooth, dt);
        lookY = _spVal; lookVY = _spVel;
        springStep(lookZ, lookVZ, goalLookZ, pLookSmooth, dt);
        lookZ = _spVal; lookVZ = _spVel;

        springStep(fov, fovV, goalFov, pFovSmooth, dt);
        fov = clamp(_spVal, FOV_MIN, FOV_MAX);
        fovV = _spVel;
      }

      // 5. Asymmetric wall/building pull-in (fast soft snap-in, slower monotonic ease-out with zero rubber-banding).
      const ancX = lastTX;
      const ancY = lastTY + pLookHeight;
      const ancZ = lastTZ;
      const wantClip = evalClipGoal(ancX, ancY, ancZ, posX, posY, posZ);
      if (dt > 0) {
        const clipTime = wantClip < clipFrac ? pClipInTime : pClipOutTime;
        clipFrac = expEase(clipFrac, wantClip, clipTime, dt);
      }

      let finalX = ancX + (posX - ancX) * clipFrac;
      let finalY = ancY + (posY - ancY) * clipFrac;
      let finalZ = ancZ + (posZ - ancZ) * clipFrac;

      // 6. Subtle Pixar breathing sway (scaled by clipFrac so wall contact never nudges into geometry).
      //    Amplitude is scaled by player speed (sway *= clamp(speed / WALK_SPEED, 0, 1)) so it is exactly 0 at rest.
      if (dt > 0) {
        const wantSwaySpeed = speedXZ > DEADZONE_SPEED ? clamp(speedXZ / WALK_SPEED, 0, 1) : 0;
        swaySpeedMul = expEase(swaySpeedMul, wantSwaySpeed, SWAY_SPEED_BLEND_TIME, dt);
        if (swaySpeedMul < 1e-4 && wantSwaySpeed === 0) swaySpeedMul = 0;
      }
      if (dt > 0 && swayFreqMul > 0 && pSwayFreq > 0) {
        swayPhase = (swayPhase + dt * pSwayFreq * swayFreqMul) % TWO_PI;
      }
      const amp = pSwayAmp * swayMul * swaySpeedMul * clipFrac;
      if (amp > 1e-6) {
        const swayRight = Math.sin(swayPhase) * amp;
        const swayUp = Math.sin(swayPhase * 2.0) * amp * 0.45;
        finalX += rx * swayRight;
        finalY += swayUp;
        finalZ += rz * swayRight;
      }

      // 7. Additive micro-kick channel (hard-disabled on reduceMotion / calm).
      if (reduceMotion || calm) {
        clearKicks();
      } else if (dt > 0) {
        springStep(kickX, kickVX, 0.0, KICK_SMOOTH, dt);
        kickX = _spVal; kickVX = _spVel;
        springStep(kickY, kickVY, 0.0, KICK_SMOOTH, dt);
        kickY = _spVal; kickVY = _spVel;
        springStep(kickZ, kickVZ, 0.0, KICK_SMOOTH, dt);
        kickZ = _spVal; kickVZ = _spVel;
        springStep(kickFov, kickFovV, 0.0, KICK_SMOOTH, dt);
        kickFov = _spVal; kickFovV = _spVel;
      }

      out.posX = finalX + kickX;
      out.posY = finalY + kickY;
      out.posZ = finalZ + kickZ;
      out.lookX = lookX;
      out.lookY = lookY;
      out.lookZ = lookZ;
      out.fov = clamp(fov + kickFov, FOV_MIN, FOV_MAX);
      return out;
    }

    function setPreset(name, instant) {
      if (typeof name !== "string" || !Object.prototype.hasOwnProperty.call(PRESETS, name)) {
        return false;
      }
      presetName = name;
      presetGoal = PRESETS[name];
      if (instant) {
        snapPresetParams();
        if (initialized) snap();
      }
      return true;
    }

    function getPreset() {
      return presetName;
    }

    function setClipCheck(fn) {
      clipCheck = typeof fn === "function" ? fn : null;
    }

    // Live comfort toggles (aaa_boot pushes SD.E.reduceMotion / SD.Access sensoryCalm changes at runtime).
    function setReduceMotion(enabled) {
      reduceMotion = !!enabled;
      if (reduceMotion) clearKicks();
      return reduceMotion;
    }

    function setCalm(enabled) {
      calm = !!enabled;
      if (calm) clearKicks();
      return calm;
    }

    function isReduceMotion() {
      return reduceMotion;
    }

    function isCalm() {
      return calm;
    }

    function getSwaySpeedMul() {
      return swaySpeedMul;
    }

    function addKick(x, y, z, fovImpulse) {
      if (reduceMotion || calm) return false;
      kickX = clamp(kickX + finiteOr(x, 0), -KICK_POS_MAX, KICK_POS_MAX);
      kickY = clamp(kickY + finiteOr(y, 0), -KICK_POS_MAX, KICK_POS_MAX);
      kickZ = clamp(kickZ + finiteOr(z, 0), -KICK_POS_MAX, KICK_POS_MAX);
      kickFov = clamp(kickFov + finiteOr(fovImpulse, 0), -KICK_FOV_MAX, KICK_FOV_MAX);
      kickVX = 0; kickVY = 0; kickVZ = 0; kickFovV = 0;
      return true;
    }

    function getClipFrac() {
      return clipFrac;
    }

    function isKickEnabled() {
      return !reduceMotion && !calm;
    }

    if (opts.initial && typeof opts.initial === "object") {
      snap(opts.initial);
    }

    return {
      update,
      snap,
      setPreset,
      getPreset,
      setClipCheck,
      setReduceMotion,
      setCalm,
      isReduceMotion,
      isCalm,
      getSwaySpeedMul,
      addKick,
      getClipFrac,
      isKickEnabled
    };
  }

  SD.CameraRig = {
    PRESETS,
    PRESET_NAMES,
    WALK_SPEED,
    REINDEER_SPEED,
    create
  };
})(window.SD);

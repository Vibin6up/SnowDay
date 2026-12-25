/* Snow Day core: Pixar-style warm rim-lit dressing-room turntable stage controller (SD.ClosetStage). */
(function (SD) {
  "use strict";

  const TWO_PI = Math.PI * 2;
  const PI = Math.PI;
  const EPS = 1e-4;
  const MAX_DT = 0.1;
  const SUBSTEP_DT = 1 / 60;
  const MIN_DRAG_DT = 1 / 240;

  const DEFAULTS = Object.freeze({
    frontYaw: 0,
    dragSensitivity: 0.0085,
    maxDragStep: 0.55,
    maxAngularVelocity: 6.0,
    inertiaDecay: 4.2,
    velocityEpsilon: 0.002,
    keyStep: 0.35,
    keyShiftStep: 0.12,
    snapSpeed: 9.0,
    snapEpsilon: 0.001,
    idleSwayEnabled: true,
    idleDelay: 1.6,
    swayBlendSpeed: 2.2,
    swaySpeed: 0.72,
    swayAmplitude: 0.14,
    minScaleY: 0.78,
    maxScaleY: 1.24,
    maxBounceY: 0.42,
    maxTiltZ: 0.12,
    snowAlbedo: 0.955
  });

  /* Warm 3-point + hemisphere ground-bounce rig tuned so skin, hair, and coats pop
     while snow white (#f4f7fb) stays below clipping on both front and top-facing normals. */
  const LIGHT_RIG = Object.freeze({
    key: Object.freeze({
      id: "key",
      type: "directional",
      role: "warm-key",
      color: "#ffe8c8",
      hex: 0xffe8c8,
      intensity: 0.72,
      maxIntensity: 0.92,
      position: Object.freeze([3.2, 4.4, 3.8]),
      target: Object.freeze([0, 1.0, 0]),
      castShadow: false
    }),
    fill: Object.freeze({
      id: "fill",
      type: "directional",
      role: "cool-fill",
      color: "#cfe0f5",
      hex: 0xcfe0f5,
      intensity: 0.24,
      maxIntensity: 0.42,
      position: Object.freeze([-3.4, 2.2, 2.6]),
      target: Object.freeze([0, 1.0, 0]),
      castShadow: false
    }),
    rim: Object.freeze({
      id: "rim",
      type: "directional",
      role: "warm-rim",
      color: "#ffd6a0",
      hex: 0xffd6a0,
      intensity: 0.48,
      maxIntensity: 0.72,
      position: Object.freeze([-1.8, 3.6, -3.5]),
      target: Object.freeze([0, 1.15, 0]),
      castShadow: false
    }),
    groundBounce: Object.freeze({
      id: "groundBounce",
      type: "hemisphere",
      role: "snow-plinth-bounce",
      color: "#e6eef8",
      hex: 0xe6eef8,
      groundColor: "#d9c2ab",
      groundHex: 0xd9c2ab,
      intensity: 0.18,
      maxIntensity: 0.30,
      position: Object.freeze([0, -2.2, 1.2]),
      castShadow: false
    }),
    exposure: Object.freeze({
      maxFrontWhite: 0.98,
      maxTopWhite: 1.0,
      toneMappingSafe: true,
      webgl1Safe: true
    })
  });

  const TRY_ON_PROFILES = Object.freeze({
    coat: Object.freeze({ bounceVel: 1.35, stretchImpulse: 1.3, tiltImpulse: 0.28, stiffness: 170, damping: 14, reaction: "cheer" }),
    hat: Object.freeze({ bounceVel: 1.05, stretchImpulse: 1.0, tiltImpulse: -0.22, stiffness: 210, damping: 16, reaction: "cheer" }),
    hair: Object.freeze({ bounceVel: 0.95, stretchImpulse: 0.9, tiltImpulse: 0.2, stiffness: 220, damping: 17, reaction: "cheer" }),
    pet: Object.freeze({ bounceVel: 1.75, stretchImpulse: 1.55, tiltImpulse: 0.36, stiffness: 160, damping: 12.5, reaction: "cheer" }),
    ride: Object.freeze({ bounceVel: 1.9, stretchImpulse: 1.65, tiltImpulse: -0.32, stiffness: 145, damping: 12, reaction: "cheer" }),
    default: Object.freeze({ bounceVel: 1.2, stretchImpulse: 1.15, tiltImpulse: 0.24, stiffness: 185, damping: 14.5, reaction: "cheer" })
  });

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function wrapAngle(a) {
    let r = a % TWO_PI;
    if (r > PI) r -= TWO_PI;
    else if (r <= -PI) r += TWO_PI;
    return r;
  }

  function shortestAngleDelta(from, to) {
    return wrapAngle(to - from);
  }

  function hexLuminance(hex) {
    const r = ((hex >> 16) & 255) / 255;
    const g = ((hex >> 8) & 255) / 255;
    const b = (hex & 255) / 255;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function parseHex(color, fallback) {
    if (typeof color === "number" && Number.isFinite(color)) return color & 0xffffff;
    if (typeof color === "string") {
      const m = /^#?([0-9a-fA-F]{6})$/.exec(color.trim());
      if (m) return parseInt(m[1], 16);
    }
    return fallback;
  }

  function hexString(hex) {
    return "#" + (hex & 0xffffff).toString(16).padStart(6, "0");
  }

  function norm3(v) {
    const len = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / len, v[1] / len, v[2] / len];
  }

  function dot3(a, b) {
    const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    return d > 0 ? d : 0;
  }

  function cloneLightSpec(base, ov) {
    const src = ov && typeof ov === "object" ? ov : null;
    const hex = src ? parseHex(src.color !== undefined ? src.color : src.hex, base.hex) : base.hex;
    const groundHex = base.groundHex !== undefined
      ? (src ? parseHex(src.groundColor !== undefined ? src.groundColor : src.groundHex, base.groundHex) : base.groundHex)
      : undefined;
    const pos = src && Array.isArray(src.position) && src.position.length === 3
      ? [Number(src.position[0]) || 0, Number(src.position[1]) || 0, Number(src.position[2]) || 0]
      : [base.position[0], base.position[1], base.position[2]];
    const intensity = clamp(
      src && Number.isFinite(src.intensity) ? src.intensity : base.intensity,
      0,
      base.maxIntensity
    );
    const out = {
      id: base.id,
      type: base.type,
      role: base.role,
      color: hexString(hex),
      hex,
      intensity,
      maxIntensity: base.maxIntensity,
      position: pos,
      castShadow: !!(src && src.castShadow && base.id === "key")
    };
    if (base.target) {
      out.target = src && Array.isArray(src.target) && src.target.length === 3
        ? [Number(src.target[0]) || 0, Number(src.target[1]) || 0, Number(src.target[2]) || 0]
        : [base.target[0], base.target[1], base.target[2]];
    }
    if (groundHex !== undefined) {
      out.groundColor = hexString(groundHex);
      out.groundHex = groundHex;
    }
    return out;
  }

  /** Build a mutable light-rig descriptor clamped within snow-white-safe bounds. */
  function createLightRig(overrides) {
    const ov = overrides && typeof overrides === "object" ? overrides : null;
    return {
      key: cloneLightSpec(LIGHT_RIG.key, ov && ov.key),
      fill: cloneLightSpec(LIGHT_RIG.fill, ov && ov.fill),
      rim: cloneLightSpec(LIGHT_RIG.rim, ov && ov.rim),
      groundBounce: cloneLightSpec(LIGHT_RIG.groundBounce, ov && ov.groundBounce),
      exposure: {
        maxFrontWhite: LIGHT_RIG.exposure.maxFrontWhite,
        maxTopWhite: LIGHT_RIG.exposure.maxTopWhite,
        toneMappingSafe: true,
        webgl1Safe: true
      }
    };
  }

  function sampleNormalIrradiance(rig, normal) {
    const n = norm3(normal);
    const kd = norm3(rig.key.position);
    const fd = norm3(rig.fill.position);
    const rd = norm3(rig.rim.position);
    const key = rig.key.intensity * dot3(n, kd) * hexLuminance(rig.key.hex);
    const fill = rig.fill.intensity * dot3(n, fd) * hexLuminance(rig.fill.hex);
    const rim = rig.rim.intensity * dot3(n, rd) * hexLuminance(rig.rim.hex);
    const skyMix = 0.5 * n[1] + 0.5;
    const bounceLum = skyMix * hexLuminance(rig.groundBounce.hex)
      + (1 - skyMix) * hexLuminance(rig.groundBounce.groundHex);
    const groundBounce = rig.groundBounce.intensity * bounceLum;
    return { key, fill, rim, groundBounce, total: key + fill + rim + groundBounce };
  }

  /** Estimate snow-white luminance on front, top, and back-rim silhouette normals. */
  function computeWhiteBalance(rig, snowAlbedo) {
    const r = rig || LIGHT_RIG;
    const albedo = Number.isFinite(snowAlbedo) ? clamp(snowAlbedo, 0.1, 1.0) : DEFAULTS.snowAlbedo;
    const front = sampleNormalIrradiance(r, [0, 0.35, 0.937]);
    const top = sampleNormalIrradiance(r, [0, 1, 0]);
    const backRim = sampleNormalIrradiance(r, [-0.34, 0.68, -0.66]);
    return {
      frontWhite: front.total * albedo,
      topWhite: top.total * albedo,
      rimBack: backRim.rim,
      keyContribution: front.key,
      fillContribution: front.fill,
      groundContribution: front.groundBounce,
      blowoutRisk: front.total * albedo > LIGHT_RIG.exposure.maxFrontWhite
        || top.total * albedo > LIGHT_RIG.exposure.maxTopWhite
    };
  }

  function isTransformable(obj) {
    return !!(obj && typeof obj === "object" && (obj.rotation || obj.position || obj.scale));
  }

  /* Compatible with SD.Kid, SD.Kit, wrappers exposing root/group/mesh/object/rig, or raw Object3D. */
  function resolveObject3D(subject) {
    if (!subject || typeof subject !== "object") return null;
    if (isTransformable(subject)) return subject;
    if (isTransformable(subject.root)) return subject.root;
    if (isTransformable(subject.group)) return subject.group;
    if (isTransformable(subject.mesh)) return subject.mesh;
    if (isTransformable(subject.object)) return subject.object;
    if (isTransformable(subject.rig)) return subject.rig;
    return null;
  }

  function readInitialCalm() {
    if (SD.Access && typeof SD.Access.get === "function") {
      try { if (SD.Access.get("sensoryCalm")) return true; } catch (_) {}
    }
    return !!(SD.save && SD.save.settings && SD.save.settings.calmMode);
  }

  function extractClientX(evOrX) {
    if (typeof evOrX === "number") return Number.isFinite(evOrX) ? evOrX : 0;
    if (evOrX && typeof evOrX === "object" && Number.isFinite(evOrX.clientX)) return evOrX.clientX;
    return 0;
  }

  function safeDispose(obj) {
    if (obj && typeof obj.dispose === "function") obj.dispose();
  }

  function ClosetStage(opts) {
    const o = opts && typeof opts === "object" ? opts : {};

    this._frontYaw = Number.isFinite(o.frontYaw) ? wrapAngle(o.frontYaw) : DEFAULTS.frontYaw;
    this._dragSensitivity = Number.isFinite(o.dragSensitivity) && o.dragSensitivity > 0 ? o.dragSensitivity : DEFAULTS.dragSensitivity;
    this._maxDragStep = Number.isFinite(o.maxDragStep) && o.maxDragStep > 0 ? o.maxDragStep : DEFAULTS.maxDragStep;
    this._maxAngularVelocity = Number.isFinite(o.maxAngularVelocity) && o.maxAngularVelocity > 0 ? o.maxAngularVelocity : DEFAULTS.maxAngularVelocity;
    this._inertiaDecay = Number.isFinite(o.inertiaDecay) && o.inertiaDecay > 0 ? o.inertiaDecay : DEFAULTS.inertiaDecay;
    this._velocityEpsilon = Number.isFinite(o.velocityEpsilon) && o.velocityEpsilon >= 0 ? o.velocityEpsilon : DEFAULTS.velocityEpsilon;
    this._keyStep = Number.isFinite(o.keyStep) && o.keyStep > 0 ? o.keyStep : DEFAULTS.keyStep;
    this._keyShiftStep = Number.isFinite(o.keyShiftStep) && o.keyShiftStep > 0 ? o.keyShiftStep : DEFAULTS.keyShiftStep;
    this._snapSpeed = Number.isFinite(o.snapSpeed) && o.snapSpeed > 0 ? o.snapSpeed : DEFAULTS.snapSpeed;
    this._idleDelay = Number.isFinite(o.idleDelay) && o.idleDelay >= 0 ? o.idleDelay : DEFAULTS.idleDelay;
    this._swayBlendSpeed = Number.isFinite(o.swayBlendSpeed) && o.swayBlendSpeed > 0 ? o.swayBlendSpeed : DEFAULTS.swayBlendSpeed;
    this._swaySpeed = Number.isFinite(o.swaySpeed) && o.swaySpeed >= 0 ? o.swaySpeed : DEFAULTS.swaySpeed;
    this._swayAmplitude = Number.isFinite(o.swayAmplitude) && o.swayAmplitude >= 0 ? o.swayAmplitude : DEFAULTS.swayAmplitude;
    this._idleSwayEnabled = o.idleSwayEnabled !== undefined ? !!o.idleSwayEnabled : DEFAULTS.idleSwayEnabled;
    this._reduceMotion = !!o.reduceMotion;
    this._calm = o.calm !== undefined ? !!o.calm : readInitialCalm();

    this._yaw = this._frontYaw;
    this._swayOffset = 0;
    this._swayBlend = 0;
    this._idleTime = 0;
    this._idleWait = 0;
    this._angularVelocity = 0;
    this._dragging = false;
    this._lastDragX = 0;
    this._snapping = false;
    this._snapRemaining = 0;

    this._bounceY = 0;
    this._bounceVel = 0;
    this._stretch = 0;
    this._stretchVel = 0;
    this._tiltZ = 0;
    this._tiltVel = 0;
    this._springStiffness = TRY_ON_PROFILES.default.stiffness;
    this._springDamping = TRY_ON_PROFILES.default.damping;
    this._pulseEnergy = 0;

    this._baseY = 0;
    this._baseScaleX = 1;
    this._baseScaleY = 1;
    this._baseScaleZ = 1;
    this._target = null;
    this._targetObj = null;

    this._lightRig = createLightRig(o.lighting);
    this._scene = null;
    this._stageGroup = null;
    this._lights = [];
    this._geometries = [];
    this._materials = [];
    this._ownedNodes = [];
    this._disposed = false;

    this._boundEl = null;
    this._boundSnapBtn = null;
    this._activePointerId = null;
    this._onPointerDown = null;
    this._onPointerMove = null;
    this._onPointerUp = null;
    this._onKeyDown = null;
    this._onSnapClick = null;

    // Single preallocated output state object (zero per-frame allocations).
    this._state = {
      yaw: this._yaw,
      baseYaw: this._yaw,
      swayOffset: 0,
      angularVelocity: 0,
      dragging: false,
      snapping: false,
      bounceY: 0,
      scaleX: 1,
      scaleY: 1,
      scaleZ: 1,
      tiltZ: 0,
      pulseEnergy: 0,
      reduceMotion: this._reduceMotion,
      calm: this._calm,
      idleSwayEnabled: this._idleSwayEnabled
    };

    // Single preallocated payload for purchase/equip sparkle hooks.
    this._sparklePayload = {
      kind: "equip",
      slot: "outfit",
      x: 0,
      y: 1.15,
      z: 0,
      count: 14,
      color: 0xffdfa0,
      secondaryColor: 0xffffff,
      source: "closet_stage"
    };

    // Single preallocated return object for sparkle calls.
    this._sparkleResult = { fired: false, via: null, reason: "unavailable" };

    if (o.target) this.setTarget(o.target);
    this._syncState();
  }

  ClosetStage.prototype._motionBlocked = function () {
    return this._reduceMotion || this._calm;
  };

  ClosetStage.prototype._resetSprings = function () {
    this._bounceY = 0;
    this._bounceVel = 0;
    this._stretch = 0;
    this._stretchVel = 0;
    this._tiltZ = 0;
    this._tiltVel = 0;
    this._pulseEnergy = 0;
  };

  ClosetStage.prototype._resetSway = function () {
    this._swayOffset = 0;
    this._swayBlend = 0;
    this._idleWait = 0;
  };

  ClosetStage.prototype._applyTransform = function () {
    const obj = this._targetObj;
    const st = this._state;
    if (!obj) return;
    if (obj.rotation) {
      obj.rotation.y = st.yaw;
      if (obj.rotation.z !== undefined) obj.rotation.z = st.tiltZ;
    }
    if (obj.position && obj.position.y !== undefined) {
      obj.position.y = this._baseY + st.bounceY;
    }
    if (obj.scale) {
      const sx = this._baseScaleX * st.scaleX;
      const sy = this._baseScaleY * st.scaleY;
      const sz = this._baseScaleZ * st.scaleZ;
      if (typeof obj.scale.set === "function") obj.scale.set(sx, sy, sz);
      else {
        obj.scale.x = sx;
        obj.scale.y = sy;
        obj.scale.z = sz;
      }
    }
  };

  ClosetStage.prototype._syncState = function () {
    const st = this._state;
    const sy = clamp(1 + this._stretch, DEFAULTS.minScaleY, DEFAULTS.maxScaleY);
    const sxz = 1 / Math.sqrt(sy);
    st.yaw = wrapAngle(this._yaw + this._swayOffset);
    st.baseYaw = this._yaw;
    st.swayOffset = this._swayOffset;
    st.angularVelocity = this._angularVelocity;
    st.dragging = this._dragging;
    st.snapping = this._snapping;
    st.bounceY = this._bounceY;
    st.scaleX = sxz;
    st.scaleY = sy;
    st.scaleZ = sxz;
    st.tiltZ = this._tiltZ;
    st.pulseEnergy = this._pulseEnergy;
    st.reduceMotion = this._reduceMotion;
    st.calm = this._calm;
    st.idleSwayEnabled = this._idleSwayEnabled;
    this._applyTransform();
    return st;
  };

  ClosetStage.prototype.setTarget = function (target) {
    if (this._disposed) return this;
    this._target = target || null;
    const obj = resolveObject3D(target);
    this._targetObj = obj;
    if (obj) {
      this._baseY = obj.position && Number.isFinite(obj.position.y) ? obj.position.y : 0;
      this._baseScaleX = obj.scale && Number.isFinite(obj.scale.x) && obj.scale.x !== 0 ? obj.scale.x : 1;
      this._baseScaleY = obj.scale && Number.isFinite(obj.scale.y) && obj.scale.y !== 0 ? obj.scale.y : 1;
      this._baseScaleZ = obj.scale && Number.isFinite(obj.scale.z) && obj.scale.z !== 0 ? obj.scale.z : 1;
    } else {
      this._baseY = 0;
      this._baseScaleX = 1;
      this._baseScaleY = 1;
      this._baseScaleZ = 1;
    }
    this._syncState();
    return this;
  };

  ClosetStage.prototype.setFrontYaw = function (rad) {
    if (this._disposed || !Number.isFinite(rad)) return this;
    this._frontYaw = wrapAngle(rad);
    return this;
  };

  ClosetStage.prototype.setIdleSway = function (enabled) {
    if (this._disposed) return this;
    this._idleSwayEnabled = !!enabled;
    if (!this._idleSwayEnabled) this._resetSway();
    this._syncState();
    return this;
  };

  ClosetStage.prototype.setReduceMotion = function (enabled) {
    if (this._disposed) return this;
    this._reduceMotion = !!enabled;
    if (this._reduceMotion) {
      this._resetSway();
      this._resetSprings();
    }
    this._syncState();
    return this;
  };

  ClosetStage.prototype.setCalm = function (enabled) {
    if (this._disposed) return this;
    this._calm = !!enabled;
    if (this._calm) {
      this._resetSway();
      this._resetSprings();
    }
    this._syncState();
    return this;
  };

  ClosetStage.prototype.beginDrag = function (clientX) {
    if (this._disposed) return this;
    // Fold any active sway into base yaw so starting a drag never jumps visually.
    this._yaw = wrapAngle(this._yaw + this._swayOffset);
    this._swayOffset = 0;
    this._swayBlend = 0;
    this._idleWait = 0;
    this._snapping = false;
    this._snapRemaining = 0;
    this._angularVelocity = 0;
    this._dragging = true;
    this._lastDragX = extractClientX(clientX);
    this._syncState();
    return this;
  };

  ClosetStage.prototype.moveDrag = function (clientX, dt) {
    if (this._disposed || !this._dragging) return this;
    const x = extractClientX(clientX);
    const dx = x - this._lastDragX;
    this._lastDragX = x;
    const rawDelta = dx * this._dragSensitivity;
    const delta = clamp(rawDelta, -this._maxDragStep, this._maxDragStep);
    this._yaw = wrapAngle(this._yaw + delta);
    const stepDt = Number.isFinite(dt) && dt > 0 ? clamp(dt, MIN_DRAG_DT, MAX_DT) : SUBSTEP_DT;
    const instVel = clamp(delta / stepDt, -this._maxAngularVelocity, this._maxAngularVelocity);
    // Smooth instantaneous pointer velocity while preserving crisp drag responsiveness.
    this._angularVelocity = clamp(
      this._angularVelocity * 0.35 + instVel * 0.65,
      -this._maxAngularVelocity,
      this._maxAngularVelocity
    );
    this._idleWait = 0;
    this._syncState();
    return this;
  };

  ClosetStage.prototype.endDrag = function () {
    if (this._disposed || !this._dragging) return this;
    this._dragging = false;
    this._angularVelocity = clamp(this._angularVelocity, -this._maxAngularVelocity, this._maxAngularVelocity);
    if (Math.abs(this._angularVelocity) < this._velocityEpsilon) this._angularVelocity = 0;
    this._idleWait = 0;
    this._syncState();
    return this;
  };

  ClosetStage.prototype.rotateStep = function (dir, step) {
    if (this._disposed) return this;
    const sign = dir < 0 ? -1 : dir > 0 ? 1 : 0;
    if (sign === 0) return this;
    const mag = Number.isFinite(step) && step > 0 ? step : this._keyStep;
    this._yaw = wrapAngle(this._yaw + this._swayOffset + sign * mag);
    this._swayOffset = 0;
    this._swayBlend = 0;
    this._snapping = false;
    this._snapRemaining = 0;
    this._angularVelocity = 0;
    this._idleWait = 0;
    this._syncState();
    return this;
  };

  ClosetStage.prototype.handleKeyDown = function (ev) {
    if (this._disposed || !ev) return false;
    const key = typeof ev === "string" ? ev : ev.key;
    const shift = !!(ev && typeof ev === "object" && ev.shiftKey);
    const step = shift ? this._keyShiftStep : this._keyStep;
    if (key === "ArrowLeft" || key === "Left") {
      if (typeof ev.preventDefault === "function") ev.preventDefault();
      this.rotateStep(-1, step);
      return true;
    }
    if (key === "ArrowRight" || key === "Right") {
      if (typeof ev.preventDefault === "function") ev.preventDefault();
      this.rotateStep(1, step);
      return true;
    }
    return false;
  };

  ClosetStage.prototype.snapToFront = function (opts) {
    if (this._disposed) return this;
    const o = opts && typeof opts === "object" ? opts : null;
    this._dragging = false;
    this._angularVelocity = 0;
    this._yaw = wrapAngle(this._yaw + this._swayOffset);
    this._swayOffset = 0;
    this._swayBlend = 0;
    this._idleWait = 0;
    if (o && o.instant) {
      this._yaw = this._frontYaw;
      this._snapping = false;
      this._snapRemaining = 0;
    } else {
      const rem = shortestAngleDelta(this._yaw, this._frontYaw);
      if (Math.abs(rem) < DEFAULTS.snapEpsilon) {
        this._yaw = this._frontYaw;
        this._snapping = false;
        this._snapRemaining = 0;
      } else {
        this._snapping = true;
        this._snapRemaining = rem;
      }
    }
    this._syncState();
    return this;
  };

  ClosetStage.prototype.triggerTryOn = function (slot, opts) {
    if (this._disposed) return this;
    const o = opts && typeof opts === "object" ? opts : null;
    const key = typeof slot === "string" ? slot.toLowerCase() : "default";
    const profile = TRY_ON_PROFILES[key] || TRY_ON_PROFILES.default;

    if (!this._motionBlocked()) {
      this._springStiffness = profile.stiffness;
      this._springDamping = profile.damping;
      // Add playful upward hop + initial squash-stretch impulse with safe velocity caps.
      this._bounceVel = clamp(this._bounceVel + profile.bounceVel, -3.5, 3.8);
      this._stretchVel = clamp(this._stretchVel + profile.stretchImpulse, -4.0, 4.0);
      this._tiltVel = clamp(this._tiltVel + profile.tiltImpulse, -1.6, 1.6);
      this._pulseEnergy = 1;
      if (this._target && typeof this._target.react === "function" && !(o && o.silent)) {
        const reactName = o && typeof o.reaction === "string" ? o.reaction : profile.reaction;
        try { this._target.react(reactName, o || undefined); } catch (_) {}
      }
    }
    if (o && o.sparkle) {
      this.triggerSparkle(typeof o.sparkle === "string" ? o.sparkle : "equip", o);
    }
    this._syncState();
    return this;
  };

  ClosetStage.prototype.triggerSparkle = function (kind, opts) {
    const res = this._sparkleResult;
    res.fired = false;
    res.via = null;
    if (this._disposed) {
      res.reason = "disposed";
      return res;
    }
    if (this._motionBlocked()) {
      res.reason = "reduced";
      return res;
    }
    const vfx = SD.WinterVFX;
    const juice = SD.Juice;
    const p = this._sparklePayload;
    const isPurchase = kind === "purchase";
    const o = opts && typeof opts === "object" ? opts : null;
    p.kind = isPurchase ? "purchase" : "equip";
    p.slot = o && typeof o.slot === "string" ? o.slot : "outfit";
    p.x = o && Number.isFinite(o.x) ? o.x : 0;
    p.y = o && Number.isFinite(o.y) ? o.y : 1.15;
    p.z = o && Number.isFinite(o.z) ? o.z : 0;
    p.count = isPurchase ? 26 : 14;
    p.color = isPurchase ? 0xffd166 : 0xfff0c8;
    p.secondaryColor = isPurchase ? 0xfff8e7 : 0xcce8ff;

    if (vfx && typeof vfx === "object") {
      const fn = typeof vfx.burst === "function" ? vfx.burst
        : typeof vfx.sparkle === "function" ? vfx.sparkle
        : typeof vfx.spawnSparkles === "function" ? vfx.spawnSparkles
        : typeof vfx.snowBurst === "function" ? vfx.snowBurst : null;
      if (fn) {
        fn.call(vfx, p);
        res.fired = true;
        res.via = "WinterVFX";
        res.reason = "";
        return res;
      }
    }
    if (juice && typeof juice === "object") {
      const fn = typeof juice.sparkle === "function" ? juice.sparkle
        : typeof juice.burst === "function" ? juice.burst
        : typeof juice.celebrate === "function" ? juice.celebrate
        : typeof juice.confetti === "function" ? juice.confetti : null;
      if (fn) {
        fn.call(juice, p);
        res.fired = true;
        res.via = "Juice";
        res.reason = "";
        return res;
      }
    }
    res.reason = "unavailable";
    return res;
  };

  ClosetStage.prototype._stepSpring = function (dt) {
    const k = this._springStiffness;
    const c = this._springDamping;

    // Vertical hop spring (stays at or above plinth level).
    const bAcc = -k * this._bounceY - c * this._bounceVel;
    this._bounceVel += bAcc * dt;
    this._bounceY += this._bounceVel * dt;
    if (this._bounceY < 0) {
      this._bounceY = 0;
      if (this._bounceVel < 0) this._bounceVel = -this._bounceVel * 0.18;
    } else if (this._bounceY > DEFAULTS.maxBounceY) {
      this._bounceY = DEFAULTS.maxBounceY;
      if (this._bounceVel > 0) this._bounceVel = 0;
    }

    // Volume-preserving squash-stretch spring.
    const sAcc = -k * this._stretch - c * this._stretchVel;
    this._stretchVel += sAcc * dt;
    this._stretch = clamp(this._stretch + this._stretchVel * dt, DEFAULTS.minScaleY - 1, DEFAULTS.maxScaleY - 1);

    // Subtle celebratory tilt spring.
    const tAcc = -(k * 0.85) * this._tiltZ - c * this._tiltVel;
    this._tiltVel += tAcc * dt;
    this._tiltZ = clamp(this._tiltZ + this._tiltVel * dt, -DEFAULTS.maxTiltZ, DEFAULTS.maxTiltZ);

    if (Math.abs(this._bounceY) < EPS && Math.abs(this._bounceVel) < EPS) {
      this._bounceY = 0;
      this._bounceVel = 0;
    }
    if (Math.abs(this._stretch) < EPS && Math.abs(this._stretchVel) < EPS) {
      this._stretch = 0;
      this._stretchVel = 0;
    }
    if (Math.abs(this._tiltZ) < EPS && Math.abs(this._tiltVel) < EPS) {
      this._tiltZ = 0;
      this._tiltVel = 0;
    }
  };

  /* Zero per-frame allocations: mutates internal scalars and returns reused state object. */
  ClosetStage.prototype.update = function (dt) {
    if (this._disposed) return this._state;
    if (!Number.isFinite(dt) || dt <= 0) return this._state;
    const h = dt > MAX_DT ? MAX_DT : dt;

    if (this._snapping) {
      const decay = Math.exp(-this._snapSpeed * h);
      const nextRem = this._snapRemaining * decay;
      if (Math.abs(nextRem) < DEFAULTS.snapEpsilon) {
        this._yaw = this._frontYaw;
        this._snapRemaining = 0;
        this._snapping = false;
      } else {
        this._snapRemaining = nextRem;
        this._yaw = wrapAngle(this._frontYaw - nextRem);
      }
    } else if (!this._dragging && this._angularVelocity !== 0) {
      this._yaw = wrapAngle(this._yaw + this._angularVelocity * h);
      this._angularVelocity *= Math.exp(-this._inertiaDecay * h);
      if (Math.abs(this._angularVelocity) < this._velocityEpsilon) {
        this._angularVelocity = 0;
      }
    }

    const activeSpin = this._dragging || this._snapping || this._angularVelocity !== 0;
    if (this._motionBlocked() || !this._idleSwayEnabled || activeSpin) {
      this._idleWait = 0;
      if (this._motionBlocked() || !this._idleSwayEnabled) {
        this._swayBlend = 0;
        this._swayOffset = 0;
      }
    } else {
      this._idleWait += h;
      this._idleTime += h;
      if (this._idleWait >= this._idleDelay) {
        this._swayBlend = Math.min(1, this._swayBlend + this._swayBlendSpeed * h);
        this._swayOffset = Math.sin(this._idleTime * this._swaySpeed) * this._swayAmplitude * this._swayBlend;
      }
    }

    if (this._motionBlocked()) {
      this._resetSprings();
    } else {
      if (
        this._bounceY !== 0 || this._bounceVel !== 0 ||
        this._stretch !== 0 || this._stretchVel !== 0 ||
        this._tiltZ !== 0 || this._tiltVel !== 0
      ) {
        let rem = h;
        while (rem > 0) {
          const step = rem > SUBSTEP_DT ? SUBSTEP_DT : rem;
          this._stepSpring(step);
          rem -= step;
        }
      }
      if (this._pulseEnergy > 0) {
        this._pulseEnergy *= Math.exp(-5.0 * h);
        if (this._pulseEnergy < EPS) this._pulseEnergy = 0;
      }
    }

    return this._syncState();
  };

  /* Build WebGL1/r128-safe lights and optional wooden dressing-room plinth into a Three.js scene. */
  ClosetStage.prototype.attachScene = function (scene, THREE, opts) {
    if (this._disposed || !scene || !THREE) return this;
    this._detachScene();
    const o = opts && typeof opts === "object" ? opts : {};
    const rig = this._lightRig;
    const group = typeof THREE.Group === "function" ? new THREE.Group() : null;
    if (group && group.name !== undefined) group.name = "closetStage";
    this._scene = scene;
    this._stageGroup = group;

    const addLight = (spec) => {
      let light = null;
      if (spec.type === "hemisphere" && typeof THREE.HemisphereLight === "function") {
        light = new THREE.HemisphereLight(spec.hex, spec.groundHex, spec.intensity);
      } else if (typeof THREE.DirectionalLight === "function") {
        light = new THREE.DirectionalLight(spec.hex, spec.intensity);
        if (light.position && typeof light.position.set === "function") {
          light.position.set(spec.position[0], spec.position[1], spec.position[2]);
        }
        if (light.target && light.target.position && spec.target && typeof light.target.position.set === "function") {
          light.target.position.set(spec.target[0], spec.target[1], spec.target[2]);
          if (group && typeof group.add === "function") group.add(light.target);
          else if (typeof scene.add === "function") scene.add(light.target);
          this._ownedNodes.push(light.target);
        }
        light.castShadow = !!(o.shadows && spec.id === "key");
        if (light.castShadow && light.shadow && light.shadow.mapSize && typeof light.shadow.mapSize.set === "function") {
          light.shadow.mapSize.set(512, 512);
        }
      }
      if (light) {
        if (light.name !== undefined) light.name = "closet_" + spec.id;
        this._lights.push(light);
        if (group && typeof group.add === "function") group.add(light);
        else if (typeof scene.add === "function") scene.add(light);
      }
    };

    addLight(rig.key);
    addLight(rig.fill);
    addLight(rig.rim);
    addLight(rig.groundBounce);

    if (o.plinth && typeof THREE.CylinderGeometry === "function" && typeof THREE.MeshLambertMaterial === "function" && typeof THREE.Mesh === "function") {
      const discGeo = new THREE.CylinderGeometry(1.15, 1.24, 0.16, 32);
      const discMat = new THREE.MeshLambertMaterial({ color: 0x9a6d49 });
      const disc = new THREE.Mesh(discGeo, discMat);
      if (disc.position && typeof disc.position.set === "function") disc.position.set(0, -0.08, 0);
      this._geometries.push(discGeo);
      this._materials.push(discMat);
      this._ownedNodes.push(disc);
      if (group && typeof group.add === "function") group.add(disc);
      else if (typeof scene.add === "function") scene.add(disc);

      if (typeof THREE.RingGeometry === "function") {
        const ringGeo = new THREE.RingGeometry(1.1, 1.16, 32);
        const ringMat = new THREE.MeshLambertMaterial({ color: 0xe2bc75 });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        if (ring.rotation) ring.rotation.x = -PI / 2;
        if (ring.position && typeof ring.position.set === "function") ring.position.set(0, 0.002, 0);
        this._geometries.push(ringGeo);
        this._materials.push(ringMat);
        this._ownedNodes.push(ring);
        if (group && typeof group.add === "function") group.add(ring);
        else if (typeof scene.add === "function") scene.add(ring);
      }
    }

    if (group && typeof scene.add === "function") scene.add(group);
    return this;
  };

  ClosetStage.prototype._detachScene = function () {
    const scene = this._scene;
    const group = this._stageGroup;
    let i;
    for (i = 0; i < this._lights.length; i++) {
      const light = this._lights[i];
      if (light.shadow && light.shadow.map) safeDispose(light.shadow.map);
      if (group && typeof group.remove === "function") group.remove(light);
      else if (scene && typeof scene.remove === "function") scene.remove(light);
      safeDispose(light);
    }
    this._lights.length = 0;

    for (i = 0; i < this._ownedNodes.length; i++) {
      const node = this._ownedNodes[i];
      if (group && typeof group.remove === "function") group.remove(node);
      else if (scene && typeof scene.remove === "function") scene.remove(node);
    }
    this._ownedNodes.length = 0;

    for (i = 0; i < this._geometries.length; i++) safeDispose(this._geometries[i]);
    this._geometries.length = 0;

    for (i = 0; i < this._materials.length; i++) safeDispose(this._materials[i]);
    this._materials.length = 0;

    if (group && scene && typeof scene.remove === "function") scene.remove(group);
    this._stageGroup = null;
    this._scene = null;
  };

  ClosetStage.prototype.bindElement = function (el) {
    if (this._disposed || !el || typeof el.addEventListener !== "function") return this;
    this.unbind();
    this._boundEl = el;
    const self = this;

    this._onPointerDown = function (ev) {
      self._activePointerId = ev && ev.pointerId !== undefined ? ev.pointerId : null;
      if (el.setPointerCapture && self._activePointerId !== null) {
        try { el.setPointerCapture(self._activePointerId); } catch (_) {}
      }
      self.beginDrag(ev);
    };
    this._onPointerMove = function (ev) {
      if (!self._dragging) return;
      if (self._activePointerId !== null && ev && ev.pointerId !== undefined && ev.pointerId !== self._activePointerId) return;
      self.moveDrag(ev);
    };
    this._onPointerUp = function (ev) {
      if (self._activePointerId !== null && ev && ev.pointerId !== undefined && ev.pointerId !== self._activePointerId) return;
      if (el.releasePointerCapture && self._activePointerId !== null) {
        try { el.releasePointerCapture(self._activePointerId); } catch (_) {}
      }
      self._activePointerId = null;
      self.endDrag();
    };
    this._onKeyDown = function (ev) {
      self.handleKeyDown(ev);
    };

    el.addEventListener("pointerdown", this._onPointerDown);
    el.addEventListener("pointermove", this._onPointerMove);
    el.addEventListener("pointerup", this._onPointerUp);
    el.addEventListener("pointercancel", this._onPointerUp);
    el.addEventListener("keydown", this._onKeyDown);
    return this;
  };

  ClosetStage.prototype.bindSnapButton = function (btnEl) {
    if (this._disposed || !btnEl || typeof btnEl.addEventListener !== "function") return this;
    if (this._boundSnapBtn && this._onSnapClick && typeof this._boundSnapBtn.removeEventListener === "function") {
      this._boundSnapBtn.removeEventListener("click", this._onSnapClick);
    }
    const self = this;
    this._boundSnapBtn = btnEl;
    this._onSnapClick = function () { self.snapToFront(); };
    btnEl.addEventListener("click", this._onSnapClick);
    return this;
  };

  ClosetStage.prototype.unbind = function () {
    const el = this._boundEl;
    if (el && typeof el.removeEventListener === "function") {
      if (this._onPointerDown) el.removeEventListener("pointerdown", this._onPointerDown);
      if (this._onPointerMove) el.removeEventListener("pointermove", this._onPointerMove);
      if (this._onPointerUp) {
        el.removeEventListener("pointerup", this._onPointerUp);
        el.removeEventListener("pointercancel", this._onPointerUp);
      }
      if (this._onKeyDown) el.removeEventListener("keydown", this._onKeyDown);
    }
    if (this._boundSnapBtn && this._onSnapClick && typeof this._boundSnapBtn.removeEventListener === "function") {
      this._boundSnapBtn.removeEventListener("click", this._onSnapClick);
    }
    this._boundEl = null;
    this._boundSnapBtn = null;
    this._activePointerId = null;
    this._onPointerDown = null;
    this._onPointerMove = null;
    this._onPointerUp = null;
    this._onKeyDown = null;
    this._onSnapClick = null;
    return this;
  };

  ClosetStage.prototype.getLightingRig = function () {
    return this._lightRig;
  };

  ClosetStage.prototype.getState = function () {
    return this._state;
  };

  ClosetStage.prototype.isDisposed = function () {
    return this._disposed;
  };

  ClosetStage.prototype.dispose = function () {
    if (this._disposed) return;
    this.unbind();
    this._detachScene();
    this._resetSway();
    this._resetSprings();
    this._dragging = false;
    this._snapping = false;
    this._angularVelocity = 0;
    this._target = null;
    this._targetObj = null;
    this._disposed = true;
  };

  SD.ClosetStage = {
    ClosetStage,
    DEFAULTS,
    LIGHT_RIG,
    TRY_ON_PROFILES,
    create(opts) { return new ClosetStage(opts); },
    createLightRig,
    computeWhiteBalance
  };
})(window.SD = window.SD || {});

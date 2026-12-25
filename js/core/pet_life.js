/* Snow Day core: living pet state machine & animation intent (SD.PetLife).
   Pure, zero-DOM, zero-Three.js, zero-per-frame-allocation behavior layer that gives
   companion pets Pixar-alive secondary motion and cooldown-gated reactions:
     - follow      Soft critically-damped spring lag behind owner with speed-matched bounce
     - curious     Head-tilt & sniff toward nearby props/snowman/porch/remotes within 6u
     - greet_peer  Happy hop + wag when another classmate's pet comes within 4u
     - celebrate   Spin/hop/heart burst trigger on right answer, streak, or gift
     - rest        Slow curl-up breathe after >10s owner idle; wakes gently on move
     - peek        Tiny curious look at owner camera when idle

   Public API:
     SD.PetLife.STATES                     Frozen enum of the 6 state strings
     SD.PetLife.CONFIG                     Frozen tuning constants (radii, durations, cooldowns)
     SD.PetLife.setReduceMotion(on)        Module-wide reduce-motion override (boolean)
     SD.PetLife.setCalm(on)                Module-wide sensory-calm override (boolean)
     SD.PetLife.create(opts?)              Create an independent per-pet controller instance
     SD.PetLife.Controller                 Constructor class backing create(opts)

   Per-pet instance methods:
     ctrl.update(dt, ctx?)                 Tick state machine and return reused pose struct
     ctrl.celebrate(kind?)                 Queue celebration ("right_answer" | "streak" | "gift")
     ctrl.setReduceMotion(on)              Per-pet reduce-motion override (preserved across reset)
     ctrl.setCalm(on)                      Per-pet sensory-calm override (preserved across reset)
     ctrl.setSpecies(species)              Update species (affects flying hover style & "none")
     ctrl.getPose()                        Return the reused pose struct without ticking
     ctrl.getState()                       Return current state string
     ctrl.reset()                          Reset timers, cooldowns, spring, and pose in place

   Reused pose struct fields (exact same object returned every frame):
     { state, bounceY, tiltZ, headYaw, headPitch, spinY, wagAmp, scaleY, emoteHint, emitPuff } */
(function (SD) {
  "use strict";

  const TAU = Math.PI * 2;
  const PI = Math.PI;

  const STATES = Object.freeze({
    FOLLOW: "follow",
    CURIOUS: "curious",
    GREET_PEER: "greet_peer",
    CELEBRATE: "celebrate",
    REST: "rest",
    PEEK: "peek"
  });

  const CONFIG = Object.freeze({
    CURIOUS_RADIUS: 6.0,
    PEER_RADIUS: 4.0,
    REST_IDLE_SEC: 10.0,
    PEEK_IDLE_SEC: 2.6,
    MOVE_SPEED_THRESHOLD: 0.15,
    CURIOUS_MAX_OWNER_SPEED: 5.0,
    TELEPORT_DIST: 12.0,
    ON_SCREEN_TELEPORT_DIST: 48.0,
    MAX_DT: 0.08,
    MAX_SPRING_LAG: 3.8,
    SPRING_SIDE_OFF: 0.92,
    SPRING_BACK_OFF: 0.72,
    CELEBRATE_DUR: 1.4,
    CELEBRATE_GIFT_DUR: 1.55,
    GREET_DUR: 1.25,
    CURIOUS_DUR: 2.1,
    PEEK_DUR: 1.6,
    WAKE_BLEND_DUR: 0.6,
    CELEBRATE_CD: 1.8,
    GREET_CD: 6.0,
    CURIOUS_CD: 5.0,
    PEEK_CD: 4.5,
    TRANSITION_CD: 0.25,
    PUFF_CD: 0.45,
    MAX_HEAD_YAW: 1.15,
    MAX_HEAD_PITCH: 0.45
  });

  const FLYING_SPECIES = { owl: true, cardinal: true };

  let globalReduceMotion = null;
  let globalCalm = null;
  let nextSeedId = 1;

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function damp(cur, target, rate, dt) {
    return cur + (target - cur) * (1 - Math.exp(-rate * dt));
  }

  function bump(k, a, b) {
    if (k <= a || k >= b) return 0;
    return Math.sin(((k - a) / (b - a)) * PI);
  }

  function wrapAngle(a) {
    return Math.atan2(Math.sin(a), Math.cos(a));
  }

  function finiteOr(v, fallback) {
    return typeof v === "number" && Number.isFinite(v) ? v : fallback;
  }

  function isFlyingSpecies(species) {
    return !!(species && FLYING_SPECIES[species]);
  }

  /** Set module-wide reduce-motion override (null clears back to SD.E.reduceMotion). */
  function setReduceMotion(on) {
    globalReduceMotion = on == null ? null : !!on;
  }

  /** Set module-wide sensory-calm override (null clears back to SD.Access sensoryCalm). */
  function setCalm(on) {
    globalCalm = on == null ? null : !!on;
  }

  class Controller {
    /**
     * @param {{ species?: string, seed?: number, reduceMotion?: boolean, calm?: boolean, isFlying?: boolean, sideOff?: number, backOff?: number }} [opts]
     */
    constructor(opts) {
      opts = opts || {};
      this.species = typeof opts.species === "string" ? opts.species : "penguin";
      this._flyingOverride = typeof opts.isFlying === "boolean" ? opts.isFlying : null;
      this.isFlying = this._flyingOverride !== null ? this._flyingOverride : isFlyingSpecies(this.species);
      this.sideOff = finiteOr(opts.sideOff, CONFIG.SPRING_SIDE_OFF);
      this.backOff = finiteOr(opts.backOff, CONFIG.SPRING_BACK_OFF);
      this.seed = typeof opts.seed === "number" && Number.isFinite(opts.seed)
        ? opts.seed
        : ((nextSeedId++ * 1.61803398875) % 1) * TAU;

      this._reduceMotion = typeof opts.reduceMotion === "boolean" ? opts.reduceMotion : null;
      this._calm = typeof opts.calm === "boolean" ? opts.calm : null;

      // Single reused pose struct returned on every update() and getPose() call.
      this.pose = {
        state: STATES.FOLLOW,
        bounceY: 0,
        tiltZ: 0,
        headYaw: 0,
        headPitch: 0,
        spinY: 0,
        wagAmp: 0,
        scaleY: 1,
        emoteHint: "",
        emitPuff: false
      };

      // Pre-allocated scalar working state (zero per-frame allocations).
      this.springX = 0;
      this.springZ = 0;
      this.springVx = 0;
      this.springVz = 0;
      this.springSpeed = 0;

      this.state = STATES.FOLLOW;
      this._stateT = 0;
      this._stateDur = 0;
      this._t = this.seed;
      this._phase = this.seed;
      this._placed = false;
      this._prevOwnerX = 0;
      this._prevOwnerZ = 0;
      this._hasPrevOwner = false;
      this._ownerFacing = 0;
      this._speedMix = 0;
      this._idleSec = 0;
      this._wakeMix = 0;

      // Cooldown timers (seconds remaining).
      this._transitionCd = 0;
      this._celebrateCd = 0;
      this._greetCd = 0;
      this._curiousCd = 0;
      this._peekCd = 0;
      this._puffCd = 0;

      // One-shot / directional context scalars.
      this._pendingCelebrate = false;
      this._celebrateDur = CONFIG.CELEBRATE_DUR;
      this._pendingPuff = false;
      this._curiousPuffDone = false;
      this._targetYaw = 0;
      this._targetPitch = 0;

      // Smoothed pose internals.
      this._bounceY = 0;
      this._tiltZ = 0;
      this._headYaw = 0;
      this._headPitch = 0;
      this._spinY = 0;
      this._wagAmp = 0;
      this._scaleY = 1;
    }

    /** Switch species (updates flying behavior; "none" returns a neutral pose). */
    setSpecies(species) {
      this.species = typeof species === "string" ? species : "none";
      this.isFlying = this._flyingOverride !== null ? this._flyingOverride : isFlyingSpecies(this.species);
      if (this.species === "none") {
        this._resetPoseFields();
      }
      return this;
    }

    /** Override reduce-motion for this pet instance (preserved across reset()). */
    setReduceMotion(on) {
      this._reduceMotion = on == null ? null : !!on;
      if (this._isSuppressed()) {
        this._flattenSuppressed();
      }
      return this;
    }

    /** Override sensory-calm mode for this pet instance (preserved across reset()). */
    setCalm(on) {
      this._calm = on == null ? null : !!on;
      if (this._isSuppressed()) {
        this._flattenSuppressed();
      }
      return this;
    }

    /** Queue a celebrate reaction ("right_answer" | "streak" | "gift"). Cooldown-gated. */
    celebrate(kind) {
      if (this.species === "none") return false;
      if (this.state === STATES.CELEBRATE || this._celebrateCd > 0) return false;
      this._pendingCelebrate = true;
      this._celebrateDur = (kind === "gift" || kind === "streak")
        ? CONFIG.CELEBRATE_GIFT_DUR
        : CONFIG.CELEBRATE_DUR;
      return true;
    }

    /** Return current state string. */
    getState() {
      return this.state;
    }

    /** Return the reused pose struct without advancing simulation. */
    getPose() {
      return this.pose;
    }

    /** Reset all dynamic state, timers, cooldowns, spring lag, and pose fields in place. */
    reset() {
      this.springX = 0;
      this.springZ = 0;
      this.springVx = 0;
      this.springVz = 0;
      this.springSpeed = 0;

      this.state = STATES.FOLLOW;
      this._stateT = 0;
      this._stateDur = 0;
      this._t = this.seed;
      this._phase = this.seed;
      this._placed = false;
      this._prevOwnerX = 0;
      this._prevOwnerZ = 0;
      this._hasPrevOwner = false;
      this._ownerFacing = 0;
      this._speedMix = 0;
      this._idleSec = 0;
      this._wakeMix = 0;

      this._transitionCd = 0;
      this._celebrateCd = 0;
      this._greetCd = 0;
      this._curiousCd = 0;
      this._peekCd = 0;
      this._puffCd = 0;

      this._pendingCelebrate = false;
      this._celebrateDur = CONFIG.CELEBRATE_DUR;
      this._pendingPuff = false;
      this._curiousPuffDone = false;
      this._targetYaw = 0;
      this._targetPitch = 0;

      this._resetPoseFields();
      return this;
    }

    _resetPoseFields() {
      this._bounceY = 0;
      this._tiltZ = 0;
      this._headYaw = 0;
      this._headPitch = 0;
      this._spinY = 0;
      this._wagAmp = 0;
      this._scaleY = 1;

      const p = this.pose;
      p.state = STATES.FOLLOW;
      p.bounceY = 0;
      p.tiltZ = 0;
      p.headYaw = 0;
      p.headPitch = 0;
      p.spinY = 0;
      p.wagAmp = 0;
      p.scaleY = 1;
      p.emoteHint = "";
      p.emitPuff = false;
    }

    _isReduceMotion() {
      if (this._reduceMotion !== null) return this._reduceMotion;
      if (globalReduceMotion !== null) return globalReduceMotion;
      return !!(SD.E && SD.E.reduceMotion);
    }

    _isCalm() {
      if (this._calm !== null) return this._calm;
      if (globalCalm !== null) return globalCalm;
      return !!(SD.Access && typeof SD.Access.is === "function" && SD.Access.is("sensoryCalm"));
    }

    _isSuppressed() {
      return this._isReduceMotion() || this._isCalm();
    }

    _flattenSuppressed() {
      this._bounceY = 0;
      this._spinY = 0;
      this._tiltZ = clamp(this._tiltZ, -0.05, 0.05);
      this._headYaw = clamp(this._headYaw, -0.25, 0.25);
      this._headPitch = clamp(this._headPitch, -0.08, 0.08);
      this._wagAmp = clamp(this._wagAmp, 0, 0.12);
      this._scaleY = clamp(this._scaleY, 0.985, 1.015);
      this._pendingPuff = false;

      const p = this.pose;
      p.bounceY = 0;
      p.spinY = 0;
      p.tiltZ = this._tiltZ;
      p.headYaw = this._headYaw;
      p.headPitch = this._headPitch;
      p.wagAmp = this._wagAmp;
      p.scaleY = this._scaleY;
      p.emitPuff = false;
      if (p.emoteHint === "heart" || p.emoteHint === "wave") p.emoteHint = "";
    }

    _enterState(nextState, dur, suppressed) {
      const prev = this.state;
      if (prev === nextState) return;

      // Apply exit cooldowns so transitions never jitter or spam.
      if (prev === STATES.CELEBRATE) this._celebrateCd = CONFIG.CELEBRATE_CD;
      else if (prev === STATES.GREET_PEER) this._greetCd = CONFIG.GREET_CD;
      else if (prev === STATES.CURIOUS) this._curiousCd = CONFIG.CURIOUS_CD;
      else if (prev === STATES.PEEK) this._peekCd = CONFIG.PEEK_CD;

      if (prev === STATES.REST && nextState === STATES.FOLLOW) {
        this._wakeMix = 1.0;
      }

      this.state = nextState;
      this._stateT = 0;
      this._stateDur = dur;
      this._transitionCd = CONFIG.TRANSITION_CD;
      this._curiousPuffDone = false;

      if (nextState !== STATES.CELEBRATE) {
        this._spinY = 0;
      }
      if (!suppressed && (nextState === STATES.CELEBRATE || nextState === STATES.GREET_PEER)) {
        this._pendingPuff = true;
      } else {
        this._pendingPuff = false;
      }
    }

    _computeYawTo(refX, refZ, tx, tz, ownerFacing) {
      const dx = tx - refX;
      const dz = tz - refZ;
      if (dx === 0 && dz === 0) return 0;
      return clamp(wrapAngle(Math.atan2(dx, dz) - ownerFacing), -CONFIG.MAX_HEAD_YAW, CONFIG.MAX_HEAD_YAW);
    }

    _updateSpring(ownerX, ownerZ, ownerFacing, isMoving, dt, petOnScreen) {
      const fx = Math.sin(ownerFacing);
      const fz = Math.cos(ownerFacing);
      const sx = Math.cos(ownerFacing);
      const sz = -Math.sin(ownerFacing);
      const gx = ownerX + sx * this.sideOff - fx * this.backOff;
      const gz = ownerZ + sz * this.sideOff - fz * this.backOff;

      const dx = gx - this.springX;
      const dz = gz - this.springZ;
      const dist = Math.hypot(dx, dz);

      // Initial placement snaps silently. Subsequent teleports use the tight TELEPORT_DIST
      // only when off-screen (ctx.petOnScreen === false) and a much wider leash on-screen
      // so riding/sledding pets never visibly pop in front of the player.
      if (!this._placed) {
        this.springX = gx;
        this.springZ = gz;
        this.springVx = 0;
        this.springVz = 0;
        this.springSpeed = 0;
        this._placed = true;
        return false;
      }

      const teleportDist = petOnScreen === false ? CONFIG.TELEPORT_DIST : CONFIG.ON_SCREEN_TELEPORT_DIST;
      if (dist > teleportDist) {
        this.springX = gx;
        this.springZ = gz;
        this.springVx = 0;
        this.springVz = 0;
        this.springSpeed = 0;
        return true;
      }

      if (dt <= 0) return false;

      const omega = isMoving || dist > 0.35 ? 7.2 : 4.6;
      const exp = Math.exp(-omega * dt);
      const jx = -dx;
      const jz = -dz;
      const tx = (this.springVx + omega * jx) * dt;
      const tz = (this.springVz + omega * jz) * dt;

      this.springVx = (this.springVx - omega * tx) * exp;
      this.springVz = (this.springVz - omega * tz) * exp;
      this.springX = gx + (jx + tx) * exp;
      this.springZ = gz + (jz + tz) * exp;

      const ndx = this.springX - gx;
      const ndz = this.springZ - gz;
      const nd = Math.hypot(ndx, ndz);
      if (nd > CONFIG.MAX_SPRING_LAG) {
        const s = CONFIG.MAX_SPRING_LAG / nd;
        this.springX = gx + ndx * s;
        this.springZ = gz + ndz * s;
      }
      this.springSpeed = Math.hypot(this.springVx, this.springVz);
      return false;
    }

    /**
     * Advance state machine and update the reused pose struct in place.
     * Zero object/array allocations per call.
     */
    update(dt, ctx) {
      const p = this.pose;
      if (this.species === "none") {
        p.emitPuff = false;
        return p;
      }

      const rawDt = finiteOr(dt, 0);
      if (rawDt <= 0) {
        p.emitPuff = false;
        return p;
      }
      const step = clamp(rawDt, 0, CONFIG.MAX_DT);
      const suppressed = this._isSuppressed();

      // Advance clocks and cooldown timers.
      this._t += step;
      this._stateT += step;
      if (this._transitionCd > 0) this._transitionCd = Math.max(0, this._transitionCd - step);
      if (this._celebrateCd > 0) this._celebrateCd = Math.max(0, this._celebrateCd - step);
      if (this._greetCd > 0) this._greetCd = Math.max(0, this._greetCd - step);
      if (this._curiousCd > 0) this._curiousCd = Math.max(0, this._curiousCd - step);
      if (this._peekCd > 0) this._peekCd = Math.max(0, this._peekCd - step);
      if (this._puffCd > 0) this._puffCd = Math.max(0, this._puffCd - step);
      if (this._wakeMix > 0) this._wakeMix = Math.max(0, this._wakeMix - step / CONFIG.WAKE_BLEND_DUR);

      // Extract owner scalars (zero allocations).
      const hasCtx = ctx != null;
      const ownerX = hasCtx ? finiteOr(ctx.ownerX, this._hasPrevOwner ? this._prevOwnerX : 0) : (this._hasPrevOwner ? this._prevOwnerX : 0);
      const ownerZ = hasCtx ? finiteOr(ctx.ownerZ, this._hasPrevOwner ? this._prevOwnerZ : 0) : (this._hasPrevOwner ? this._prevOwnerZ : 0);
      const ownerFacing = hasCtx ? finiteOr(ctx.ownerFacing, this._ownerFacing) : this._ownerFacing;
      this._ownerFacing = ownerFacing;

      let ownerSpeed = 0;
      if (hasCtx && typeof ctx.ownerSpeed === "number" && Number.isFinite(ctx.ownerSpeed)) {
        ownerSpeed = Math.max(0, ctx.ownerSpeed);
      } else if (this._hasPrevOwner) {
        const od = Math.hypot(ownerX - this._prevOwnerX, ownerZ - this._prevOwnerZ);
        ownerSpeed = od / step;
      } else if (hasCtx && ctx.ownerMoving === true) {
        ownerSpeed = 4.3;
      }
      this._prevOwnerX = ownerX;
      this._prevOwnerZ = ownerZ;
      this._hasPrevOwner = true;

      const ownerMoving = hasCtx && typeof ctx.ownerMoving === "boolean"
        ? (ctx.ownerMoving || ownerSpeed > CONFIG.MOVE_SPEED_THRESHOLD)
        : ownerSpeed > CONFIG.MOVE_SPEED_THRESHOLD;

      if (ownerMoving) {
        this._idleSec = 0;
      } else {
        this._idleSec += step;
      }
      const idleSec = (hasCtx && typeof ctx.ownerIdleSec === "number" && Number.isFinite(ctx.ownerIdleSec))
        ? Math.max(0, ctx.ownerIdleSec)
        : this._idleSec;

      // Update soft spring lag behind owner.
      const petOnScreen = (hasCtx && typeof ctx.petOnScreen === "boolean") ? ctx.petOnScreen : null;
      const didTeleport = this._updateSpring(ownerX, ownerZ, ownerFacing, ownerMoving, step, petOnScreen);

      const refX = (hasCtx && typeof ctx.petX === "number" && Number.isFinite(ctx.petX)) ? ctx.petX : this.springX;
      const refZ = (hasCtx && typeof ctx.petZ === "number" && Number.isFinite(ctx.petZ)) ? ctx.petZ : this.springZ;

      const activeSpeed = ownerMoving ? Math.max(ownerSpeed, this.springSpeed) : this.springSpeed;
      const wantMove = activeSpeed > CONFIG.MOVE_SPEED_THRESHOLD ? clamp(activeSpeed / 4.3, 0.2, 1.8) : 0;
      this._speedMix = damp(this._speedMix, wantMove, 9.0, step);
      this._phase += step * (4.0 + this._speedMix * 7.5);

      // Context-triggered celebration (one-shot boolean or kind string).
      if (hasCtx && ctx.celebrate) {
        const kind = typeof ctx.celebrate === "string" ? ctx.celebrate : ctx.celebrateKind;
        this.celebrate(kind);
      }

      // Scan nearest classmate pet within 4u (zero allocations).
      let hasPeer = false;
      let peerDist = Infinity;
      let peerX = refX;
      let peerZ = refZ;
      if (hasCtx) {
        if (typeof ctx.peerDist === "number" && Number.isFinite(ctx.peerDist)) {
          peerDist = Math.max(0, ctx.peerDist);
          peerX = finiteOr(ctx.peerX, refX);
          peerZ = finiteOr(ctx.peerZ, refZ);
          hasPeer = peerDist <= CONFIG.PEER_RADIUS;
        } else if (typeof ctx.peerX === "number" && Number.isFinite(ctx.peerX) && typeof ctx.peerZ === "number" && Number.isFinite(ctx.peerZ)) {
          peerX = ctx.peerX;
          peerZ = ctx.peerZ;
          peerDist = Math.hypot(peerX - refX, peerZ - refZ);
          hasPeer = peerDist <= CONFIG.PEER_RADIUS;
        }
        const peers = ctx.peers;
        if (peers && typeof peers.length === "number") {
          for (let i = 0; i < peers.length; i++) {
            const pr = peers[i];
            if (!pr) continue;
            let d = Infinity;
            let px = refX;
            let pz = refZ;
            if (typeof pr.dist === "number" && Number.isFinite(pr.dist)) {
              d = Math.max(0, pr.dist);
              px = finiteOr(pr.x, refX);
              pz = finiteOr(pr.z, refZ);
            } else if (typeof pr.x === "number" && Number.isFinite(pr.x) && typeof pr.z === "number" && Number.isFinite(pr.z)) {
              px = pr.x;
              pz = pr.z;
              d = Math.hypot(px - refX, pz - refZ);
            }
            if (d <= CONFIG.PEER_RADIUS && d < peerDist) {
              peerDist = d;
              peerX = px;
              peerZ = pz;
              hasPeer = true;
            }
          }
        }
      }

      // Scan nearest prop / snowman / porch / remote within 6u (zero allocations).
      let hasInterest = false;
      let interestDist = Infinity;
      let interestX = refX;
      let interestZ = refZ;
      if (hasCtx) {
        if (typeof ctx.interestDist === "number" && Number.isFinite(ctx.interestDist)) {
          interestDist = Math.max(0, ctx.interestDist);
          interestX = finiteOr(ctx.interestX, refX);
          interestZ = finiteOr(ctx.interestZ, refZ);
          hasInterest = interestDist <= CONFIG.CURIOUS_RADIUS;
        } else if (typeof ctx.interestX === "number" && Number.isFinite(ctx.interestX) && typeof ctx.interestZ === "number" && Number.isFinite(ctx.interestZ)) {
          interestX = ctx.interestX;
          interestZ = ctx.interestZ;
          interestDist = Math.hypot(interestX - refX, interestZ - refZ);
          hasInterest = interestDist <= CONFIG.CURIOUS_RADIUS;
        }
        const interests = ctx.interests;
        if (interests && typeof interests.length === "number") {
          for (let i = 0; i < interests.length; i++) {
            const it = interests[i];
            if (!it) continue;
            let d = Infinity;
            let ix = refX;
            let iz = refZ;
            if (typeof it.dist === "number" && Number.isFinite(it.dist)) {
              d = Math.max(0, it.dist);
              ix = finiteOr(it.x, refX);
              iz = finiteOr(it.z, refZ);
            } else if (typeof it.x === "number" && Number.isFinite(it.x) && typeof it.z === "number" && Number.isFinite(it.z)) {
              ix = it.x;
              iz = it.z;
              d = Math.hypot(ix - refX, iz - refZ);
            }
            if (d <= CONFIG.CURIOUS_RADIUS && d < interestDist) {
              interestDist = d;
              interestX = ix;
              interestZ = iz;
              hasInterest = true;
            }
          }
        }
      }

      // Compute camera look angles for peek state (zero allocations).
      let camYaw = 0;
      let camPitch = 0.2;
      if (hasCtx && typeof ctx.cameraX === "number" && Number.isFinite(ctx.cameraX) && typeof ctx.cameraZ === "number" && Number.isFinite(ctx.cameraZ)) {
        camYaw = this._computeYawTo(refX, refZ, ctx.cameraX, ctx.cameraZ, ownerFacing);
        if (typeof ctx.cameraY === "number" && Number.isFinite(ctx.cameraY)) {
          const hd = Math.max(0.5, Math.hypot(ctx.cameraX - refX, ctx.cameraZ - refZ));
          camPitch = clamp(Math.atan2(ctx.cameraY - 0.5, hd), -CONFIG.MAX_HEAD_PITCH, CONFIG.MAX_HEAD_PITCH);
        }
      }

      // State transitions (strictly priority-ordered and cooldown-gated).
      if (this._pendingCelebrate) {
        this._pendingCelebrate = false;
        this._enterState(STATES.CELEBRATE, this._celebrateDur, suppressed);
      } else if (this.state === STATES.CELEBRATE) {
        if (this._stateT >= this._stateDur) {
          this._enterState(STATES.FOLLOW, 0, suppressed);
        }
      } else if (this.state === STATES.REST && ownerMoving) {
        // Gentle wake on owner movement.
        this._enterState(STATES.FOLLOW, 0, suppressed);
      } else if (hasPeer && this._greetCd <= 0 && this._transitionCd <= 0 && this.state !== STATES.GREET_PEER) {
        this._targetYaw = this._computeYawTo(refX, refZ, peerX, peerZ, ownerFacing);
        this._targetPitch = 0.14;
        this._enterState(STATES.GREET_PEER, CONFIG.GREET_DUR, suppressed);
      } else if (this.state === STATES.GREET_PEER) {
        if (hasPeer) this._targetYaw = this._computeYawTo(refX, refZ, peerX, peerZ, ownerFacing);
        if (this._stateT >= this._stateDur) {
          this._enterState(STATES.FOLLOW, 0, suppressed);
        }
      } else if (!ownerMoving && idleSec > CONFIG.REST_IDLE_SEC && this.state !== STATES.REST && this.state !== STATES.CURIOUS && this._transitionCd <= 0) {
        this._enterState(STATES.REST, 0, suppressed);
      } else if (this.state === STATES.CURIOUS) {
        if (hasInterest) this._targetYaw = this._computeYawTo(refX, refZ, interestX, interestZ, ownerFacing);
        if (this._stateT >= this._stateDur || !hasInterest) {
          this._enterState(STATES.FOLLOW, 0, suppressed);
        }
      } else if (this.state === STATES.PEEK) {
        if (ownerMoving || this._stateT >= this._stateDur) {
          this._enterState(STATES.FOLLOW, 0, suppressed);
        }
      } else if (this.state === STATES.FOLLOW && this._transitionCd <= 0) {
        if (hasInterest && this._curiousCd <= 0 && ownerSpeed < CONFIG.CURIOUS_MAX_OWNER_SPEED) {
          this._targetYaw = this._computeYawTo(refX, refZ, interestX, interestZ, ownerFacing);
          this._targetPitch = -0.22;
          this._enterState(STATES.CURIOUS, CONFIG.CURIOUS_DUR, suppressed);
        } else if (!ownerMoving && idleSec >= CONFIG.PEEK_IDLE_SEC && idleSec <= CONFIG.REST_IDLE_SEC && this._peekCd <= 0) {
          this._targetYaw = camYaw;
          this._targetPitch = camPitch;
          this._enterState(STATES.PEEK, CONFIG.PEEK_DUR, suppressed);
        }
      }

      // Keep camera target fresh while peeking.
      if (this.state === STATES.PEEK) {
        this._targetYaw = camYaw;
        this._targetPitch = camPitch;
      }

      // Compute target pose scalars for the active state.
      let tBounceY = 0;
      let tTiltZ = 0;
      let tYaw = 0;
      let tPitch = 0;
      let tSpinY = 0;
      let tWag = 0.14;
      let tScaleY = 1.0;
      let emoteHint = "";
      let emitPuff = false;

      const st = this._stateT;
      const move = this._speedMix;
      const flying = this.isFlying;

      if (this.state === STATES.FOLLOW) {
        const breath = Math.sin(this._t * 2.4);
        const hop = Math.abs(Math.sin(this._phase));
        const wakeScale = this._wakeMix * this._wakeMix;
        const speedBounce = flying
          ? Math.sin(this._t * 3.1) * 0.065 + hop * 0.03 * move
          : hop * clamp(0.055 + move * 0.095, 0, 0.18) * move;
        tBounceY = speedBounce * (1 - wakeScale * 0.85) - (flying ? 0.02 : 0.05) * wakeScale;
        tTiltZ = flying
          ? Math.sin(this._t * 1.6) * 0.05
          : Math.sin(this._phase * 0.5) * 0.06 * move;
        tYaw = Math.sin(this._t * 0.85) * 0.09 * (1 - clamp(move, 0, 1));
        tPitch = flying ? 0.04 * move : -0.04 * move - 0.1 * wakeScale;
        tWag = clamp(0.18 + move * 0.34, 0, 0.65);
        tScaleY = 1 + (hop - 0.42) * 0.1 * move + breath * 0.018 * (1 - clamp(move, 0, 1)) - 0.08 * wakeScale;
        emoteHint = "";
      } else if (this.state === STATES.CURIOUS) {
        const k = clamp(st / CONFIG.CURIOUS_DUR, 0, 1);
        const env = Math.min(1, k / 0.16, (1 - k) / 0.22);
        const sniff = Math.sin(st * 11.5) * 0.085 * env;
        tBounceY = flying ? Math.sin(this._t * 3.4) * 0.04 : Math.max(0, Math.sin(st * 6.0)) * 0.025 * env;
        tTiltZ = 0.28 * env;
        tYaw = this._targetYaw * env;
        tPitch = (-0.24 + sniff) * env;
        tWag = 0.28 + 0.14 * env;
        tScaleY = 1 - 0.05 * env + sniff * 0.22;
        emoteHint = "tilt";
        if (!suppressed && !this._curiousPuffDone && st >= 0.48) {
          this._curiousPuffDone = true;
          this._pendingPuff = true;
        }
      } else if (this.state === STATES.GREET_PEER) {
        const k = clamp(st / CONFIG.GREET_DUR, 0, 1);
        const env = Math.min(1, k / 0.14, (1 - k) / 0.18);
        const j = bump(k, 0.06, 0.46) + bump(k, 0.52, 0.92) * 0.72;
        tBounceY = j * (flying ? 0.2 : 0.26);
        tTiltZ = Math.sin(k * PI * 4) * 0.1 * env;
        tYaw = this._targetYaw * env;
        tPitch = 0.14 * env;
        tWag = 0.45 + 0.45 * Math.abs(Math.sin(k * PI * 6));
        tScaleY = 1 - 0.1 * bump(k, 0, 0.1) + 0.1 * j - 0.08 * bump(k, 0.88, 1);
        emoteHint = "wave";
      } else if (this.state === STATES.CELEBRATE) {
        const k = clamp(st / Math.max(0.1, this._stateDur), 0, 1);
        const smooth = k * k * (3 - 2 * k);
        const j = bump(k, 0.06, 0.48) + bump(k, 0.52, 0.92) * 0.68;
        tBounceY = j * (flying ? 0.24 : 0.34);
        tSpinY = smooth * TAU;
        tTiltZ = Math.sin(k * PI * 4) * 0.12;
        tYaw = 0;
        tPitch = 0.16 * bump(k, 0.05, 0.95);
        tWag = 0.65 + 0.35 * Math.abs(Math.sin(k * PI * 8));
        tScaleY = 1 - 0.14 * bump(k, 0, 0.1) + 0.14 * j - 0.1 * bump(k, 0.88, 1);
        emoteHint = "heart";
      } else if (this.state === STATES.REST) {
        const slowBreath = Math.sin(this._t * 1.15);
        tBounceY = flying ? -0.02 + slowBreath * 0.018 : -0.065;
        tTiltZ = flying ? 0.04 : 0.07;
        tYaw = 0;
        tPitch = -0.18;
        tWag = 0.04 + (slowBreath * 0.5 + 0.5) * 0.03;
        tScaleY = (flying ? 0.96 : 0.88) + slowBreath * 0.032;
        emoteHint = "rest";
      } else {
        // STATES.PEEK
        const k = clamp(st / CONFIG.PEEK_DUR, 0, 1);
        const env = Math.min(1, k / 0.2, (1 - k) / 0.24);
        tBounceY = flying ? Math.sin(this._t * 2.5) * 0.025 : 0.015 * env;
        tTiltZ = -0.18 * env;
        tYaw = this._targetYaw * env;
        tPitch = this._targetPitch * env;
        tWag = 0.2 + 0.12 * env;
        tScaleY = 1 + 0.035 * env;
        emoteHint = "peek";
      }

      // Strict suppression for Reduce Motion / Sensory Calm.
      if (suppressed) {
        tBounceY = 0;
        tSpinY = 0;
        tTiltZ = clamp(tTiltZ * 0.18, -0.05, 0.05);
        tYaw = clamp(tYaw * 0.35, -0.25, 0.25);
        tPitch = clamp(tPitch * 0.35, -0.08, 0.08);
        tWag = clamp(tWag * 0.16, 0, 0.12);
        tScaleY = 1 + clamp((tScaleY - 1) * 0.12, -0.015, 0.015);
        if (emoteHint === "heart" || emoteHint === "wave") emoteHint = "";
        this._pendingPuff = false;
        emitPuff = false;
      } else if (didTeleport) {
        this._pendingPuff = false;
        this._puffCd = CONFIG.PUFF_CD;
        emitPuff = true;
      } else if (this._pendingPuff && this._puffCd <= 0) {
        this._pendingPuff = false;
        this._puffCd = CONFIG.PUFF_CD;
        emitPuff = true;
      } else {
        emitPuff = false;
      }

      // Smoothly damp pose values (spinY tracks curve directly during celebrate).
      const rate = this.state === STATES.REST ? 4.2 : 12.0;
      this._bounceY = suppressed ? 0 : damp(this._bounceY, tBounceY, rate, step);
      this._tiltZ = damp(this._tiltZ, tTiltZ, rate, step);
      this._headYaw = damp(this._headYaw, tYaw, 10.0, step);
      this._headPitch = damp(this._headPitch, tPitch, 10.0, step);
      this._spinY = (suppressed || this.state !== STATES.CELEBRATE) ? 0 : tSpinY;
      this._wagAmp = damp(this._wagAmp, tWag, rate, step);
      this._scaleY = damp(this._scaleY, tScaleY, rate, step);

      p.state = this.state;
      p.bounceY = this._bounceY;
      p.tiltZ = this._tiltZ;
      p.headYaw = this._headYaw;
      p.headPitch = this._headPitch;
      p.spinY = this._spinY;
      p.wagAmp = this._wagAmp;
      p.scaleY = this._scaleY;
      p.emoteHint = emoteHint;
      p.emitPuff = emitPuff;
      return p;
    }
  }

  function create(opts) {
    return new Controller(opts);
  }

  SD.PetLife = {
    STATES,
    CONFIG,
    setReduceMotion,
    setCalm,
    create,
    Controller
  };
})(window.SD = window.SD || {});

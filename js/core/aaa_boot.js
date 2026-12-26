/* Snow Day core: thin AAA polish orchestrator (window.SD.AAA).
 * Connects the optional AAA polish/audio/VFX/feel/a11y/perf modules to
 * SD.A, SD.E, SD.Town, SD.Lodge, SD.ClosetStage, and SD.UI without adding
 * HUD chips, forcing layout reflow, leaking globals, or leaking GPU resources.
 * Every module is strictly optional: missing modules no-op gracefully.
 */
(function (root) {
  "use strict";

  const SD = (root.SD = root.SD || {});

  const DEFAULT_FIRE = 3.1;
  const MAX_GAZE_YAW = 0.42;
  const MAX_GAZE_PITCH = 0.28;

  const state = {
    initialized: false,
    uiAttached: false,
    updaterFn: null,
    unbindPress: null,
    origToast: null,
    origSetCoins: null,
    activeRig: null,
    activePet: null,
    activeWheel: null,
    activeLodge: null,
    worldMounted: false,
    lastMood: "",
    lastPerfTier: "",
    flags: {
      reduceMotion: false,
      calm: false,
      quiet: false,
      lite: false,
      quality: "auto",
      tod: "cycle"
    },
    prevFlagsValid: false
  };

  function safeCall(label, fn) {
    try {
      return fn();
    } catch (e) {
      if (SD.Diag && typeof SD.Diag.caught === "function") {
        SD.Diag.caught("aaa:" + label, e);
      }
      return undefined;
    }
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function readReduceMotion() {
    if (SD.E && SD.E.reduceMotion) return true;
    try {
      if (root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        return true;
      }
    } catch (_) {}
    return false;
  }

  function readCalm() {
    const s = SD.save && SD.save.settings;
    if (s && s.calmMode) return true;
    if (SD.Access && typeof SD.Access.is === "function" && SD.Access.is("sensoryCalm")) {
      return true;
    }
    return false;
  }

  function readQuiet() {
    const isBlind = !!(SD.Access && typeof SD.Access.is === "function" && SD.Access.is("blind"));
    if (isBlind) return false;
    const s = SD.save && SD.save.settings;
    if (s && s.quietStart) return true;
    if (SD.A && typeof SD.A.quiet === "function" && SD.A.quiet()) return true;
    return false;
  }

  function readLite() {
    return !!(SD.E && SD.E.lite);
  }

  function readQuality() {
    return (SD.E && typeof SD.E.quality === "string" && SD.E.quality) ? SD.E.quality : "auto";
  }

  function readTod() {
    const s = SD.save && SD.save.settings;
    return (s && typeof s.timeOfDay === "string" && s.timeOfDay) ? s.timeOfDay : "cycle";
  }

  function vfxTierFor(lite, quality) {
    if (lite || quality === "low" || quality === "lite" || quality === "fastest") return "low";
    if (quality === "mid" || quality === "medium") return "medium";
    if (quality === "high") return "high";
    if (quality === "ultra") return "ultra";
    return "auto";
  }

  function moodForNight(nightFactor, todHint) {
    if (typeof todHint === "string" && todHint && todHint !== "cycle") {
      const k = todHint.toLowerCase();
      if (k === "morning" || k === "midday" || k === "afternoon" || k === "twilight" || k === "night" || k === "aurora") {
        return k;
      }
      if (k === "dusk") return "twilight";
      if (k === "day") return "midday";
    }
    const nf = typeof nightFactor === "number" && Number.isFinite(nightFactor) ? nightFactor : 0;
    if (nf >= 0.85) return "aurora";
    if (nf >= 0.65) return "night";
    if (nf >= 0.35) return "twilight";
    if (nf >= 0.15) return "afternoon";
    return "midday";
  }

  function applyMotionCalm(mod, reduce, calm) {
    if (!mod) return;
    if (typeof mod.setReduceMotion === "function") mod.setReduceMotion(reduce);
    if (typeof mod.setCalm === "function") mod.setCalm(calm);
  }

  function applyQuality(mod, tier) {
    if (!mod || typeof mod.setQuality !== "function") return;
    mod.setQuality(tier);
  }

  function syncFlags(force) {
    const f = state.flags;
    const reduce = readReduceMotion();
    const calm = readCalm();
    const quiet = readQuiet();
    const lite = readLite();
    const quality = readQuality();
    const tod = readTod();

    const changed = !state.prevFlagsValid ||
      reduce !== f.reduceMotion ||
      calm !== f.calm ||
      quiet !== f.quiet ||
      lite !== f.lite ||
      quality !== f.quality ||
      tod !== f.tod;

    f.reduceMotion = reduce;
    f.calm = calm;
    f.quiet = quiet;
    f.lite = lite;
    f.quality = quality;
    f.tod = tod;
    state.prevFlagsValid = true;

    if (!changed && !force) return f;

    const tier = vfxTierFor(lite, quality);
    const paused = !!(SD.E && SD.E.paused);

    // Audio ambience
    if (SD.Soundscape) {
      safeCall("soundscapeFlags", () => {
        if (typeof SD.Soundscape.setCalm === "function") SD.Soundscape.setCalm(calm);
        if (typeof SD.Soundscape.setPaused === "function") SD.Soundscape.setPaused(quiet || paused);
        if (typeof SD.Soundscape.syncDuck === "function") SD.Soundscape.syncDuck();
      });
    }

    // World VFX / Ambience / Weather / Snow / Camera / Pet
    if (SD.WinterVFX) {
      safeCall("vfxFlags", () => {
        applyMotionCalm(SD.WinterVFX, reduce, calm);
        applyQuality(SD.WinterVFX, tier);
      });
    }
    if (SD.TownLife) {
      safeCall("townLifeFlags", () => {
        applyMotionCalm(SD.TownLife, reduce, calm);
        applyQuality(SD.TownLife, tier);
      });
    }
    if (SD.WeatherDirector) {
      safeCall("weatherFlags", () => {
        applyMotionCalm(SD.WeatherDirector, reduce, calm);
        if (typeof SD.WeatherDirector.setTimeOfDay === "function") {
          SD.WeatherDirector.setTimeOfDay(tod);
        }
      });
    }
    if (SD.SnowPhysics && typeof SD.SnowPhysics.setQuality === "function") {
      safeCall("snowQuality", () => SD.SnowPhysics.setQuality(tier === "medium" ? "med" : tier));
    }
    if (SD.PetLife) {
      safeCall("petLifeFlags", () => {
        applyMotionCalm(SD.PetLife, reduce, calm);
        if (state.activePet) applyMotionCalm(state.activePet, reduce, calm);
      });
    }
    if (state.activeRig) {
      safeCall("cameraRigFlags", () => applyMotionCalm(state.activeRig, reduce, calm));
    }
    if (SD.LodgeCozy) {
      safeCall("lodgeCozyFlags", () => {
        applyMotionCalm(SD.LodgeCozy, reduce, calm);
        if (state.activeLodge) applyMotionCalm(state.activeLodge, reduce, calm);
      });
    }

    // UI / Juice / Celebrations / Emotes / Cues
    if (SD.Juice) {
      safeCall("juiceFlags", () => applyMotionCalm(SD.Juice, reduce, calm));
    }
    if (SD.Celebrate) {
      safeCall("celebrateFlags", () => applyMotionCalm(SD.Celebrate, reduce, calm));
    }
    if (SD.VisualCues) {
      safeCall("visualCuesFlags", () => applyMotionCalm(SD.VisualCues, reduce, calm));
    }
    if (state.activeWheel) {
      safeCall("emoteWheelFlags", () => applyMotionCalm(state.activeWheel, reduce, calm));
    }

    return f;
  }

  function syncAudio() {
    if (!SD.Soundscape) return false;
    const f = state.flags;
    return safeCall("syncAudio", () => {
      const hasCtx = !!(SD.A && SD.A.ctx);
      const live = !!(SD.A && typeof SD.A.live === "function" ? SD.A.live() : hasCtx);
      if (hasCtx && live && !f.quiet && typeof SD.Soundscape.isInitialized === "function" && !SD.Soundscape.isInitialized()) {
        SD.Soundscape.init(SD.A.ctx);
      }
      if (typeof SD.Soundscape.isInitialized === "function" && SD.Soundscape.isInitialized()) {
        const nf = SD.E && SD.E.nightFactor ? SD.E.nightFactor.value : 0;
        const mood = moodForNight(nf, f.tod);
        if (mood !== state.lastMood) {
          state.lastMood = mood;
          if (typeof SD.Soundscape.setMood === "function") SD.Soundscape.setMood(mood);
          if (SD.WinterVFX && typeof SD.WinterVFX.setMood === "function") SD.WinterVFX.setMood(mood);
        }
        if (typeof SD.Soundscape.syncDuck === "function") SD.Soundscape.syncDuck();
        return true;
      }
      return false;
    }) || false;
  }

  function tick(dt, t) {
    const safeDt = typeof dt === "number" && Number.isFinite(dt) && dt > 0 ? dt : 0;
    const safeT = typeof t === "number" && Number.isFinite(t) ? t : 0;

    // Live-sync accessibility / calm / quality / quiet flags (cheap scalar check).
    const f = syncFlags(false);

    // Chromebook dynamic quality governor (auto mode only).
    if (safeDt > 0 && SD.PerfGov && typeof SD.PerfGov.sample === "function") {
      safeCall("perfGov", () => {
        SD.PerfGov.sample(safeDt * 1000);
        if (f.quality === "auto" && typeof SD.PerfGov.getTier === "function") {
          const tier = SD.PerfGov.getTier();
          if (tier && tier !== state.lastPerfTier) {
            state.lastPerfTier = tier;
            const mapped = vfxTierFor(f.lite, tier);
            applyQuality(SD.WinterVFX, mapped);
            applyQuality(SD.TownLife, mapped);
          }
        }
      });
    }

    // Weather director & snow physics.
    if (SD.WeatherDirector && typeof SD.WeatherDirector.update === "function") {
      safeCall("weatherTick", () => SD.WeatherDirector.update(safeDt));
    }
    if (SD.SnowPhysics && typeof SD.SnowPhysics.update === "function") {
      safeCall("snowTick", () => SD.SnowPhysics.update(safeDt));
    }

    // Mini-game juice (zero-alloc pool update; handles runtime calm switches).
    if (SD.Juice && typeof SD.Juice.update === "function") {
      safeCall("juiceTick", () => SD.Juice.update(safeDt));
    }

    // Audio ambience mood & ducking.
    if (SD.Soundscape) {
      if (typeof SD.Soundscape.isInitialized === "function" && SD.Soundscape.isInitialized()) {
        safeCall("soundscapeTick", () => {
          const nf = SD.E && SD.E.nightFactor ? SD.E.nightFactor.value : 0;
          const mood = moodForNight(nf, f.tod);
          if (mood !== state.lastMood) {
            state.lastMood = mood;
            if (typeof SD.Soundscape.setMood === "function") SD.Soundscape.setMood(mood);
            if (SD.WinterVFX && typeof SD.WinterVFX.setMood === "function") SD.WinterVFX.setMood(mood);
          }
          if (typeof SD.Soundscape.update === "function") SD.Soundscape.update(safeDt);
        });
      } else if (!f.quiet && SD.A && SD.A.ctx && typeof SD.A.live === "function" && SD.A.live()) {
        syncAudio();
      }
    }

    // Footstep speed mapping for audio.js SFX.step hook.
    if (SD.A) {
      const kid = SD.App && SD.App.kid;
      SD.A.stepSpeed = kid && typeof kid.walk === "number" ? clamp(kid.walk, 0, 1) : null;
    }

    // Update mounted world VFX / TownLife.
    if (state.worldMounted) {
      if (SD.WinterVFX && typeof SD.WinterVFX.update === "function") {
        safeCall("vfxTick", () => SD.WinterVFX.update(safeDt, safeT));
      }
      if (SD.TownLife && typeof SD.TownLife.update === "function") {
        safeCall("townLifeTick", () => {
          const kid = SD.App && SD.App.kid;
          const pos = kid && kid.root && kid.root.position;
          SD.TownLife.update(safeDt, pos ? pos.x : 0, pos ? pos.y : 0, pos ? pos.z : 0);
        });
      }
    }
  }

  function lodgeEnter(sceneRoot) {
    if (!SD.LodgeCozy || typeof SD.LodgeCozy.create !== "function") return null;
    disposeLodge();
    const f = syncFlags(false);
    const ctrl = safeCall("lodgeCreate", () => SD.LodgeCozy.create({
      reduceMotion: f.reduceMotion,
      calm: f.calm
    }));
    if (!ctrl) return null;
    state.activeLodge = ctrl;
    if (sceneRoot && typeof ctrl.mount === "function") {
      safeCall("lodgeMount", () => ctrl.mount(sceneRoot, root.THREE));
    }
    return {
      controller: ctrl,
      frame(dt, t, px, pz) {
        if (typeof ctrl.step === "function") ctrl.step(dt);
        if (typeof ctrl.updateKeeper === "function") ctrl.updateKeeper(t, px, pz, false);
        const fire = typeof ctrl.sampleFire === "function" ? ctrl.sampleFire(t) : null;
        return fire && typeof fire.intensity === "number" ? fire.intensity : DEFAULT_FIRE;
      },
      dispose() {
        if (state.activeLodge === ctrl) state.activeLodge = null;
        if (typeof ctrl.dispose === "function") safeCall("lodgeDispose", () => ctrl.dispose());
      }
    };
  }

  function disposeLodge() {
    if (state.activeLodge) {
      const c = state.activeLodge;
      state.activeLodge = null;
      if (typeof c.dispose === "function") safeCall("lodgeDispose", () => c.dispose());
    }
  }

  function mountWorld(scene, opts) {
    if (!scene) return false;
    const f = syncFlags(false);
    const o = opts || {};
    const tier = vfxTierFor(f.lite, f.quality);
    const mood = moodForNight(SD.E && SD.E.nightFactor ? SD.E.nightFactor.value : 0, o.mood || f.tod);
    let mountedAny = false;

    if (SD.WinterVFX && typeof SD.WinterVFX.mount === "function") {
      safeCall("vfxMount", () => {
        SD.WinterVFX.mount(scene, {
          quality: tier,
          lite: f.lite,
          reduceMotion: f.reduceMotion,
          mood,
          instantMood: true
        });
        if (typeof SD.WinterVFX.setCalm === "function") SD.WinterVFX.setCalm(f.calm);
        mountedAny = true;
      });
    }
    if (SD.TownLife && typeof SD.TownLife.mount === "function") {
      safeCall("townLifeMount", () => {
        SD.TownLife.mount(scene, {
          THREE: o.THREE || root.THREE,
          quality: tier,
          reduceMotion: f.reduceMotion,
          calm: f.calm,
          dusk: SD.E && SD.E.nightFactor ? SD.E.nightFactor.value : 0
        });
        mountedAny = true;
      });
    }
    state.worldMounted = mountedAny;
    return mountedAny;
  }

  function disposeWorld() {
    state.worldMounted = false;
    if (SD.WinterVFX && typeof SD.WinterVFX.dispose === "function") {
      safeCall("vfxDispose", () => SD.WinterVFX.dispose());
    }
    if (SD.TownLife && typeof SD.TownLife.dispose === "function") {
      safeCall("townLifeDispose", () => SD.TownLife.dispose());
    }
    if (SD.SnowPhysics && typeof SD.SnowPhysics.reset === "function") {
      safeCall("snowReset", () => SD.SnowPhysics.reset());
    }
    disposeLodge();
  }

  function antic(kid, amount) {
    if (!kid) return false;
    if (readReduceMotion() || readCalm()) {
      kid.antic = 0;
      return false;
    }
    kid.antic = clamp(amount == null ? 0.7 : +amount || 0, 0, 1);
    return true;
  }

  function gaze(kid, yaw, pitch) {
    if (!kid) return false;
    if (readReduceMotion()) {
      kid.gazeY = 0;
      kid.gazeX = 0;
      return false;
    }
    kid.gazeY = clamp(+(yaw || 0), -MAX_GAZE_YAW, MAX_GAZE_YAW);
    kid.gazeX = clamp(+(pitch || 0), -MAX_GAZE_PITCH, MAX_GAZE_PITCH);
    return true;
  }

  function attachUI() {
    if (state.uiAttached) return true;
    state.uiAttached = true;

    // Tactile WAAPI press + toast bump + coin chip pulse (zero forced reflow, zero extra HUD chips).
    if (SD.Feel && root.document && typeof SD.Feel.bindPress === "function" && !state.unbindPress) {
      safeCall("feelBind", () => {
        state.unbindPress = SD.Feel.bindPress(
          root.document,
          "button:not(.sd-ew-item):not(.sd-ew-center):not(.sd-ew-close), .btn, [role='button']:not(.sd-ew-item):not(.sd-ew-center):not(.sd-ew-close)"
        );
      });
    }

    if (SD.UI && typeof SD.UI.toast === "function" && !state.origToast) {
      state.origToast = SD.UI.toast;
      SD.UI.toast = function (msg) {
        const res = state.origToast.apply(this, arguments);
        if (msg && SD.Feel && typeof SD.Feel.toastBump === "function" && root.document) {
          const el = root.document.getElementById("toast");
          if (el) safeCall("toastBump", () => SD.Feel.toastBump(el));
        }
        return res;
      };
    }

    if (SD.UI && typeof SD.UI.setCoins === "function" && !state.origSetCoins) {
      state.origSetCoins = SD.UI.setCoins;
      SD.UI.setCoins = function (n, pop) {
        const res = state.origSetCoins.apply(this, arguments);
        if (pop && SD.Feel && typeof SD.Feel.pulseChip === "function" && root.document) {
          const chip = root.document.getElementById("coinChip");
          if (chip) safeCall("pulseChip", () => SD.Feel.pulseChip(chip, "pop"));
        }
        return res;
      };
    }

    if (SD.Celebrate && typeof SD.Celebrate.setQuestionCheck === "function") {
      safeCall("celebrateQCheck", () => {
        SD.Celebrate.setQuestionCheck(() => !!(SD.Q && typeof SD.Q.isOpen === "function" && SD.Q.isOpen()));
      });
    }

    return true;
  }

  function detachUI() {
    if (state.unbindPress) {
      safeCall("feelUnbind", () => state.unbindPress());
      state.unbindPress = null;
    }
    if (SD.UI && state.origToast) {
      SD.UI.toast = state.origToast;
      state.origToast = null;
    }
    if (SD.UI && state.origSetCoins) {
      SD.UI.setCoins = state.origSetCoins;
      state.origSetCoins = null;
    }
    state.uiAttached = false;
  }

  function init() {
    syncFlags(true);
    attachUI();
    if (!state.updaterFn && SD.E && typeof SD.E.onUpdate === "function") {
      state.updaterFn = SD.E.onUpdate(tick);
    }
    state.initialized = true;
    return SD.AAA;
  }

  function dispose() {
    if (state.updaterFn && SD.E && typeof SD.E.offUpdate === "function") {
      SD.E.offUpdate(state.updaterFn);
      state.updaterFn = null;
    }
    detachUI();
    disposeWorld();
    if (SD.Soundscape && typeof SD.Soundscape.dispose === "function") {
      safeCall("soundscapeDispose", () => SD.Soundscape.dispose());
    }
    if (state.activeWheel && typeof state.activeWheel.destroy === "function") {
      safeCall("wheelDestroy", () => state.activeWheel.destroy());
    }
    state.activeRig = null;
    state.activePet = null;
    state.activeWheel = null;
    state.lastMood = "";
    state.lastPerfTier = "";
    state.prevFlagsValid = false;
    state.initialized = false;
  }

  function registerRig(rig) {
    state.activeRig = rig || null;
    if (state.activeRig) applyMotionCalm(state.activeRig, state.flags.reduceMotion, state.flags.calm);
    return state.activeRig;
  }

  function registerPet(ctrl) {
    state.activePet = ctrl || null;
    if (state.activePet) applyMotionCalm(state.activePet, state.flags.reduceMotion, state.flags.calm);
    return state.activePet;
  }

  function registerWheel(wheel) {
    state.activeWheel = wheel || null;
    if (state.activeWheel) applyMotionCalm(state.activeWheel, state.flags.reduceMotion, state.flags.calm);
    return state.activeWheel;
  }

  SD.AAA = {
    init,
    dispose,
    tick,
    syncFlags,
    syncAudio,
    attachUI,
    mountWorld,
    disposeWorld,
    lodgeEnter,
    registerRig,
    registerPet,
    registerWheel,
    getRig: () => state.activeRig,
    getPet: () => state.activePet,
    getWheel: () => state.activeWheel,
    getFlags: () => Object.assign({}, state.flags),
    isInitialized: () => state.initialized,
    moodForNight,
    antic,
    gaze,
    announce: (text, priority) => (SD.A11yDirector && typeof SD.A11yDirector.announce === "function" ? SD.A11yDirector.announce(text, priority) : false),
    celebrate: (item) => (SD.Celebrate && typeof SD.Celebrate.enqueue === "function" ? SD.Celebrate.enqueue(item) : false),
    journalEvent: (player, ev, opts) => (SD.QuestJournal && typeof SD.QuestJournal.recordEvent === "function" ? SD.QuestJournal.recordEvent(player, ev, opts) : null),
    visualCue: (action, mode, opts) => (SD.VisualCues && typeof SD.VisualCues.svgFor === "function" ? SD.VisualCues.svgFor(action, mode, opts) : ""),
    openPostcard: (opts) => (SD.Postcard && typeof SD.Postcard.createUI === "function" ? SD.Postcard.createUI(opts) : null),
    closetStage: (opts) => (SD.ClosetStage && typeof SD.ClosetStage.create === "function" ? SD.ClosetStage.create(opts) : null),
    stepSpeed(speed01) {
      if (!SD.A) return;
      SD.A.stepSpeed = speed01 == null ? null : clamp(+speed01 || 0, 0, 1);
    }
  };

  init();
})(typeof window !== "undefined" ? window : globalThis);

/* Snow Day multiplayer: neighborhood porch jingle proximity & marker controller (M-11, D52, D82).
 *
 * Rules:
 *   - Plays ONLY while standing inside a lot's porch rectangle (strictly 1 porch -> max 1 jingle ever plays).
 *   - Zero street-wide playback, zero distance falloff outside the porch, zero stereo panning.
 *   - Smooth 0.35 s fade-out on leaving a porch; fast fade-in (<0.5 s) on entry.
 *   - Immediately silences under question cards, modals, TTS read-aloud, and teacher Eyes Up.
 *   - Honors child mode ("everyone" | "mine" | "off") and class switch (porchJingles / jinglesOff).
 *   - Manages lightweight floating "♪" note markers + "♪ Name's jingle" plates visible from the road
 *     for any lot with a valid jingle, even when sound is off.
 *
 * Classic IIFE script: exposes window.SD.PorchAudio (and module.exports in Node).
 */
(function (root) {
  "use strict";

  const hasWindow = typeof window !== "undefined";
  const getSD = function () {
    return hasWindow ? (window.SD = window.SD || {}) : (root.SD = root.SD || {});
  };
  // Ensure window.SD exists immediately in browser/vm contexts.
  getSD();

  /* Matches Home porch deck in js/core/town.js (6.4 m wide, front door at z = 2.5, deck edge at z = 5.65). */
  const DEFAULT_PORCH_RECT = Object.freeze({ x0: -3.2, x1: 3.2, z0: 2.0, z1: 5.65 });
  const FADE_OUT_S = 0.35;
  const FADE_IN_S = 0.12;
  const ROAD_VIEW_DIST = 60;
  const MARKER_HEIGHT = 4.6;
  const MARKER_LOCAL_Z = 4.1;
  const VOL_EPS = 0.004;
  const MAX_DT = 1.0;
  const MODES = Object.freeze(["everyone", "mine", "off"]);
  const MODE_SET = { everyone: true, mine: true, off: true };

  /* Same modal IDs checked by js/core/town.js hasOpenModal(). */
  const MODAL_IDS = [
    "settings", "accessModal", "roamModal", "townMap", "confirm", "create",
    "audioHub", "mathBoard", "yardSpotModal", "pinPad", "goalsModal",
    "remediationModal", "results"
  ];

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function normStep(st) {
    if (st == null || st === false || st === -1) return null;
    if (typeof st === "number") return isFinite(st) ? Math.round(st) : null;
    if (Array.isArray(st)) {
      const arr = [];
      const n = Math.min(6, st.length);
      for (let i = 0; i < n; i++) {
        const x = normStep(st[i]);
        if (x != null) arr.push(x);
      }
      return arr.length ? arr : null;
    }
    if (typeof st === "object") {
      const o = {};
      if (st.d != null && isFinite(+st.d)) o.d = Math.round(+st.d);
      else if (st.n != null && isFinite(+st.n)) o.d = Math.round(+st.n);
      else if (st.note != null && isFinite(+st.note)) o.d = Math.round(+st.note);
      else return null;
      if (typeof st.inst === "string" && st.inst.trim()) o.inst = st.inst.trim().slice(0, 24);
      if (st.v != null && isFinite(+st.v)) o.v = clamp(+st.v, 0.05, 1);
      return o;
    }
    return null;
  }

  /** Validate & bound a jingle payload using the same schema as js/core/save.js. */
  function normalizeJingle(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    if (!Array.isArray(raw.steps) || !raw.steps.length) return null;
    const len = Math.min(64, raw.steps.length);
    const steps = new Array(len);
    let hasNote = false;
    for (let i = 0; i < len; i++) {
      const st = normStep(raw.steps[i]);
      steps[i] = st;
      if (st != null) hasNote = true;
    }
    if (!hasNote) return null;
    const out = {
      bpm: clamp(Math.round(+raw.bpm || 100), 50, 200),
      inst: typeof raw.inst === "string" && raw.inst.trim() ? raw.inst.trim().slice(0, 24) : "celesta",
      steps
    };
    if (raw.root != null && isFinite(+raw.root)) out.root = clamp(Math.round(+raw.root), 48, 84);
    return out;
  }

  function jingleKey(j) {
    if (!j) return "";
    return j.bpm + "|" + j.inst + "|" + (j.root == null ? "" : j.root) + "|" + JSON.stringify(j.steps);
  }

  function normalizeMode(mode) {
    const m = typeof mode === "string" ? mode.trim().toLowerCase() : "";
    return MODE_SET[m] ? m : "everyone";
  }

  function sanitizeName(raw) {
    if (typeof raw !== "string") return "";
    return raw.replace(/[\x00-\x1f\x7f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 24);
  }

  /** Build the road-visible plate label, e.g. "♪ Ava's jingle". */
  function formatPlate(ownerName, isMine) {
    const clean = sanitizeName(ownerName);
    if (clean) return "\u266a " + clean + "'s jingle";
    return isMine ? "\u266a My jingle" : "\u266a Neighbor's jingle";
  }

  /** Transform lot-local (lx, lz) into world (x, z), matching town.js houseWorld(). */
  function houseWorld(hx, hz, ry, lx, lz) {
    const r = +ry || 0;
    const c = Math.cos(r), s = Math.sin(r);
    return [hx + lx * c + lz * s, hz - lx * s + lz * c];
  }

  function readRect(raw) {
    if (!raw || typeof raw !== "object") return null;
    const x0 = raw.x0 != null ? +raw.x0 : raw.minX != null ? +raw.minX : null;
    const x1 = raw.x1 != null ? +raw.x1 : raw.maxX != null ? +raw.maxX : null;
    const z0 = raw.z0 != null ? +raw.z0 : raw.minZ != null ? +raw.minZ : null;
    const z1 = raw.z1 != null ? +raw.z1 : raw.maxZ != null ? +raw.maxZ : null;
    if (x0 == null || x1 == null || z0 == null || z1 == null) return null;
    if (!isFinite(x0) || !isFinite(x1) || !isFinite(z0) || !isFinite(z1)) return null;
    return { x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1) };
  }

  function worldToLotLocal(x, z, lot) {
    const hx = +lot.x || 0, hz = +lot.z || 0, r = +lot.ry || 0;
    const dx = x - hx, dz = z - hz;
    const c = Math.cos(r), s = Math.sin(r);
    return [dx * c - dz * s, dx * s + dz * c];
  }

  function porchMetrics(x, z, lot) {
    if (!lot) return { inside: false, distSq: Infinity };
    const hasOrigin = lot.x != null && lot.z != null && isFinite(+lot.x) && isFinite(+lot.z);
    const rect = readRect(lot.porchRect) || DEFAULT_PORCH_RECT;
    let px = x, pz = z;
    if (hasOrigin && lot.worldRect !== true) {
      const local = worldToLotLocal(x, z, lot);
      px = local[0]; pz = local[1];
    }
    const inside = px >= rect.x0 && px <= rect.x1 && pz >= rect.z0 && pz <= rect.z1;
    const cx = (rect.x0 + rect.x1) * 0.5;
    const cz = (rect.z0 + rect.z1) * 0.5;
    const dx = px - cx, dz = pz - cz;
    return { inside, distSq: dx * dx + dz * dz };
  }

  /** True iff world point (x, z) lies inside the lot's porch rectangle. */
  function isPointOnPorch(x, z, lot) {
    if (!isFinite(+x) || !isFinite(+z)) return false;
    return porchMetrics(+x, +z, lot).inside;
  }

  /** Return at most one matching lot whose porch contains (x, z); closest porch center wins ties. */
  function findPorchLot(x, z, lots) {
    if (!Array.isArray(lots) || !lots.length || !isFinite(+x) || !isFinite(+z)) return null;
    let best = null, bestDist = Infinity;
    for (let i = 0; i < lots.length; i++) {
      const lot = lots[i];
      if (!lot) continue;
      const m = porchMetrics(+x, +z, lot);
      if (m.inside && m.distSq < bestDist) {
        best = lot;
        bestDist = m.distSq;
      }
    }
    return best;
  }

  function markerAnchor(lot) {
    const rect = readRect(lot.porchRect) || DEFAULT_PORCH_RECT;
    const hasOrigin = lot.x != null && lot.z != null && isFinite(+lot.x) && isFinite(+lot.z);
    if (hasOrigin && lot.worldRect !== true) {
      const lz = lot.porchRect ? (rect.z0 + rect.z1) * 0.5 : MARKER_LOCAL_Z;
      const lx = lot.porchRect ? (rect.x0 + rect.x1) * 0.5 : 0;
      const wp = houseWorld(+lot.x, +lot.z, +lot.ry || 0, lx, lz);
      return { x: wp[0], y: (+lot.y || 0) + MARKER_HEIGHT, z: wp[1] };
    }
    return {
      x: (rect.x0 + rect.x1) * 0.5,
      y: (+lot.y || 0) + MARKER_HEIGHT,
      z: (rect.z0 + rect.z1) * 0.5
    };
  }

  function defaultGetSettings() {
    const sd = getSD();
    return sd && sd.save && sd.save.settings ? sd.save.settings : null;
  }

  function defaultIsQuestionOpen() {
    const sd = getSD();
    try { return !!(sd && sd.E && sd.E.paused === true); } catch (e) { return false; }
  }

  function defaultIsModalOpen() {
    if (typeof document === "undefined" || !document || typeof document.getElementById !== "function") return false;
    for (let i = 0; i < MODAL_IDS.length; i++) {
      const el = document.getElementById(MODAL_IDS[i]);
      if (el && !el.hidden) return true;
    }
    return false;
  }

  function defaultIsTtsSpeaking() {
    const sd = getSD();
    try { if (sd && sd.TTS && typeof sd.TTS.isSpeaking === "function" && sd.TTS.isSpeaking()) return true; } catch (e) {}
    try { if (sd && sd.A && typeof sd.A.isSpeaking === "function" && sd.A.isSpeaking()) return true; } catch (e) {}
    try {
      if (typeof speechSynthesis !== "undefined" && speechSynthesis && speechSynthesis.speaking && !speechSynthesis.paused) {
        return true;
      }
    } catch (e) {}
    return false;
  }

  function defaultIsEyesUp() {
    const sd = getSD();
    try {
      if (sd && sd.Live && typeof sd.Live.isEyesUp === "function" && sd.Live.isEyesUp()) return true;
      if (sd && sd.Live && sd.Live.eyesUp === true) return true;
    } catch (e) {}
    return false;
  }

  function defaultIsHidden() {
    try { return typeof document !== "undefined" && !!document && document.hidden === true; } catch (e) { return false; }
  }

  function defaultAudio() {
    const sd = getSD();
    return sd && sd.A ? sd.A : null;
  }

  function normalizeLot(raw, idx) {
    if (!raw || typeof raw !== "object") return null;
    const id = raw.id != null ? String(raw.id) : (raw.lotNo != null ? "lot-" + raw.lotNo : "lot-" + idx);
    const jingleSrc = raw.jingle !== undefined ? raw.jingle : (raw.porch && raw.porch.jingle);
    const jingle = normalizeJingle(jingleSrc);
    const ownerName = sanitizeName(raw.ownerName || raw.displayName || raw.owner || raw.name || "");
    const ownerId = raw.ownerId != null ? String(raw.ownerId) : (raw.userId != null ? String(raw.userId) : null);
    const isMine = raw.isMine === true;
    const anchor = markerAnchor(raw);
    return {
      id,
      ownerId,
      ownerName,
      isMine,
      x: raw.x != null && isFinite(+raw.x) ? +raw.x : null,
      y: raw.y != null && isFinite(+raw.y) ? +raw.y : 0,
      z: raw.z != null && isFinite(+raw.z) ? +raw.z : null,
      ry: +raw.ry || 0,
      worldRect: raw.worldRect === true,
      porchRect: readRect(raw.porchRect),
      jingle,
      jKey: jingleKey(jingle),
      markerX: anchor.x,
      markerY: anchor.y,
      markerZ: anchor.z,
      phase: (idx * 1.37) % (Math.PI * 2)
    };
  }

  /**
   * Create a porch audio & marker controller.
   * All options are optional so it works in headless Node tests and in the live game town.
   */
  function create(opts) {
    opts = opts || {};
    const fadeOutS = opts.fadeOutS != null && opts.fadeOutS > 0 ? +opts.fadeOutS : FADE_OUT_S;
    const fadeInS = opts.fadeInS != null && opts.fadeInS > 0 ? +opts.fadeInS : FADE_IN_S;
    const roadViewDist = opts.roadViewDist != null && +opts.roadViewDist >= 0 ? +opts.roadViewDist : ROAD_VIEW_DIST;
    const getSettings = typeof opts.getSettings === "function" ? opts.getSettings : defaultGetSettings;
    const isQuestionOpen = typeof opts.isQuestionOpen === "function" ? opts.isQuestionOpen : defaultIsQuestionOpen;
    const isModalOpen = typeof opts.isModalOpen === "function" ? opts.isModalOpen : defaultIsModalOpen;
    const isTtsSpeaking = typeof opts.isTtsSpeaking === "function" ? opts.isTtsSpeaking : defaultIsTtsSpeaking;
    const isEyesUp = typeof opts.isEyesUp === "function" ? opts.isEyesUp : defaultIsEyesUp;
    const isHidden = typeof opts.isHidden === "function" ? opts.isHidden : defaultIsHidden;
    const onMarkers = typeof opts.onMarkers === "function" ? opts.onMarkers : null;
    const onPlay = typeof opts.onPlay === "function" ? opts.onPlay : null;

    let audioRef = opts.audio !== undefined ? opts.audio : undefined;
    let modeOverride = opts.mode !== undefined ? normalizeMode(opts.mode) : null;
    let classOverride = opts.classEnabled !== undefined ? !!opts.classEnabled : null;
    let myLotId = opts.myLotId != null ? String(opts.myLotId) : null;
    let myUserId = opts.myUserId != null ? String(opts.myUserId) : null;
    let reduceMotionOpt = opts.reduceMotion;

    let lots = [];
    let markers = [];
    let markerById = Object.create(null);

    let clock = 0;
    let onPorchLotId = null;
    let activeLot = null;      // lot currently driving audio (playing or fading out)
    let activeKey = "";
    let gain = 0;
    let fading = false;
    let lastSentVol = 0;
    let lastSentKey = "";
    let silencedBy = [];
    let disposed = false;

    function resolveAudio() {
      return audioRef !== undefined ? audioRef : defaultAudio();
    }

    function sendStop() {
      if (lastSentVol > 0 || lastSentKey !== "") {
        lastSentVol = 0;
        lastSentKey = "";
        const a = resolveAudio();
        if (a && typeof a.porchJingle === "function") a.porchJingle(null);
        if (onPlay) onPlay({ lotId: null, pattern: null, volume: 0 });
      }
    }

    function sendPlay(lot, vol) {
      const v = clamp(vol, 0, 1);
      if (v <= VOL_EPS) { sendStop(); return; }
      const changed = lot.jKey !== lastSentKey || Math.abs(v - lastSentVol) >= VOL_EPS || lastSentVol === 0;
      if (!changed) return;
      lastSentVol = v;
      lastSentKey = lot.jKey;
      const a = resolveAudio();
      if (a && typeof a.porchJingle === "function") a.porchJingle(lot.jingle, v);
      if (onPlay) onPlay({ lotId: lot.id, pattern: lot.jingle, volume: v });
    }

    function isOwnLot(lot) {
      if (!lot) return false;
      if (lot.isMine) return true;
      if (myLotId != null && lot.id === myLotId) return true;
      if (myUserId != null && lot.ownerId === myUserId) return true;
      return false;
    }

    function resolveMode(flags) {
      if (flags && flags.mode !== undefined) return normalizeMode(flags.mode);
      if (modeOverride !== null) return modeOverride;
      const s = getSettings();
      if (s && MODE_SET[s.porchJingleMode]) return s.porchJingleMode;
      return "everyone";
    }

    function resolveClassEnabled(flags) {
      if (flags && flags.jinglesOff === true) return false;
      if (flags && typeof flags.classEnabled === "boolean") return flags.classEnabled;
      if (flags && typeof flags.classSwitch === "boolean") return flags.classSwitch;
      if (classOverride !== null) return classOverride;
      const s = getSettings();
      if (s && (s.porchJingles === false || s.jinglesOff === true)) return false;
      return true;
    }

    function resolveReduceMotion(flags) {
      if (flags && typeof flags.reduceMotion === "boolean") return flags.reduceMotion;
      if (typeof reduceMotionOpt === "function") return !!reduceMotionOpt();
      if (typeof reduceMotionOpt === "boolean") return reduceMotionOpt;
      const sd = getSD();
      return !!(sd && sd.E && sd.E.reduceMotion);
    }

    function collectSilencers(flags, mode, classEnabled, candidateLot) {
      const reasons = [];
      const s = getSettings();
      const hidden = flags && typeof flags.hidden === "boolean" ? flags.hidden : isHidden();
      const eyesUp = flags && typeof flags.eyesUp === "boolean" ? flags.eyesUp : isEyesUp();
      const question = flags && typeof flags.questionOpen === "boolean" ? flags.questionOpen : isQuestionOpen();
      const modal = flags && typeof flags.modalOpen === "boolean" ? flags.modalOpen : isModalOpen();
      const tts = flags && typeof flags.ttsSpeaking === "boolean" ? flags.ttsSpeaking : isTtsSpeaking();
      const soundOff = flags && typeof flags.soundOff === "boolean"
        ? flags.soundOff
        : !!(s && (s.sound === false || (typeof s.sfxVolume === "number" && s.sfxVolume <= 0)));

      if (!classEnabled) reasons.push("class_off");
      if (mode === "off") reasons.push("mode_off");
      if (mode === "mine" && candidateLot && !isOwnLot(candidateLot)) reasons.push("mode_mine");
      if (soundOff) reasons.push("sound_off");
      if (hidden) reasons.push("hidden");
      if (eyesUp) reasons.push("eyes_up");
      if (question) reasons.push("question");
      if (modal) reasons.push("modal");
      if (tts) reasons.push("tts");
      return reasons;
    }

    function rebuildMarkers() {
      markers = [];
      markerById = Object.create(null);
      for (let i = 0; i < lots.length; i++) {
        const lot = lots[i];
        if (!lot.jingle) continue;
        const own = isOwnLot(lot);
        const mk = {
          lotId: lot.id,
          x: lot.markerX,
          y: lot.markerY,
          z: lot.markerZ,
          glyph: "\u266a",
          plate: formatPlate(lot.ownerName, own),
          ownerName: lot.ownerName,
          isMine: own,
          visible: true,
          playing: false,
          bobOffset: 0,
          scale: 1,
          phase: lot.phase
        };
        markers.push(mk);
        markerById[lot.id] = mk;
      }
    }

    function updateMarkers(px, pz, hasPos, playingLotId, reduceMotion) {
      const distLimitSq = roadViewDist * roadViewDist;
      for (let i = 0; i < markers.length; i++) {
        const mk = markers[i];
        let vis = true;
        if (hasPos) {
          const dx = px - mk.x, dz = pz - mk.z;
          vis = (dx * dx + dz * dz) <= distLimitSq;
        }
        const isPlay = mk.lotId === playingLotId;
        mk.visible = vis;
        mk.playing = isPlay;
        if (reduceMotion) {
          mk.bobOffset = 0;
          mk.scale = 1;
        } else {
          mk.bobOffset = Math.sin(clock * (isPlay ? 3.2 : 2.1) + mk.phase) * (isPlay ? 0.24 : 0.16);
          mk.scale = isPlay ? 1.08 : 1;
        }
      }
      if (onMarkers) onMarkers(markers);
    }

    function clearActive() {
      activeLot = null;
      activeKey = "";
      gain = 0;
      fading = false;
      sendStop();
    }

    function snapshot() {
      const playing = !!(activeLot && !fading && gain > VOL_EPS);
      return {
        onPorchLotId,
        activeLotId: activeLot ? activeLot.id : null,
        playingLotId: playing ? activeLot.id : null,
        fadingLotId: fading && activeLot ? activeLot.id : null,
        fading,
        gain,
        activeVoiceCount: lastSentVol > VOL_EPS ? 1 : 0,
        pan: 0,
        mode: modeOverride !== null ? modeOverride : resolveMode(null),
        classEnabled: resolveClassEnabled(null),
        silenced: silencedBy.length > 0,
        silencedBy: silencedBy.slice(),
        markers
      };
    }

    function setLots(rawLots) {
      if (disposed) return;
      lots = [];
      if (Array.isArray(rawLots)) {
        for (let i = 0; i < rawLots.length; i++) {
          const nl = normalizeLot(rawLots[i], i);
          if (nl) lots.push(nl);
        }
      }
      if (activeLot) {
        let still = null;
        for (let i = 0; i < lots.length; i++) {
          if (lots[i].id === activeLot.id) { still = lots[i]; break; }
        }
        if (!still || !still.jingle) {
          clearActive();
        } else {
          activeLot = still;
          activeKey = still.jKey;
        }
      }
      rebuildMarkers();
      updateMarkers(0, 0, false, activeLot && !fading && gain > VOL_EPS ? activeLot.id : null, resolveReduceMotion(null));
    }

    function update(x, z, dt, flags) {
      if (disposed) return snapshot();
      const step = isFinite(+dt) && +dt > 0 ? Math.min(+dt, MAX_DT) : 0;
      clock += step;
      const hasPos = isFinite(+x) && isFinite(+z);
      const px = hasPos ? +x : 0;
      const pz = hasPos ? +z : 0;

      const porchLot = hasPos ? findPorchLot(px, pz, lots) : null;
      onPorchLotId = porchLot ? porchLot.id : null;
      const candidate = porchLot && porchLot.jingle ? porchLot : null;

      const mode = resolveMode(flags);
      const classEnabled = resolveClassEnabled(flags);
      const reduceMotion = resolveReduceMotion(flags);
      silencedBy = collectSilencers(flags, mode, classEnabled, candidate || activeLot);

      const hardSilenced = silencedBy.length > 0;
      if (hardSilenced) {
        // Immediate silence so read-aloud, question cards, modals, Eyes Up, and off switches are never talked over.
        clearActive();
      } else if (candidate) {
        if (!activeLot || activeLot.id !== candidate.id) {
          // Strict single-jingle handoff: old lot stops immediately before the new porch starts.
          if (activeLot) sendStop();
          activeLot = candidate;
          activeKey = candidate.jKey;
          gain = 0;
        } else if (activeKey !== candidate.jKey) {
          activeLot = candidate;
          activeKey = candidate.jKey;
        }
        fading = false;
        gain = Math.min(1, gain + (step > 0 ? step / fadeInS : 1 / Math.max(1, fadeInS * 60)));
        sendPlay(activeLot, gain);
      } else if (activeLot) {
        // Left the porch: smooth fade-out over FADE_OUT_S (0.35 s).
        fading = true;
        gain = Math.max(0, gain - step / fadeOutS);
        if (gain <= VOL_EPS) {
          clearActive();
        } else {
          sendPlay(activeLot, gain);
        }
      } else {
        gain = 0;
        fading = false;
        sendStop();
      }

      const playingLotId = activeLot && !fading && gain > VOL_EPS ? activeLot.id : null;
      updateMarkers(px, pz, hasPos, playingLotId, reduceMotion);
      return snapshot();
    }

    function setMode(mode) {
      modeOverride = normalizeMode(mode);
      if (modeOverride === "off") {
        silencedBy = ["mode_off"];
        clearActive();
      } else if (modeOverride === "mine" && activeLot && !isOwnLot(activeLot)) {
        silencedBy = ["mode_mine"];
        clearActive();
      }
    }

    function getMode() {
      return resolveMode(null);
    }

    function setClassEnabled(enabled) {
      classOverride = !!enabled;
      if (!classOverride) {
        silencedBy = ["class_off"];
        clearActive();
      }
    }

    function getClassEnabled() {
      return resolveClassEnabled(null);
    }

    function setMyLot(lotId, userId) {
      if (lotId !== undefined) myLotId = lotId != null ? String(lotId) : null;
      if (userId !== undefined) myUserId = userId != null ? String(userId) : null;
      rebuildMarkers();
      if (resolveMode(null) === "mine" && activeLot && !isOwnLot(activeLot)) {
        silencedBy = ["mode_mine"];
        clearActive();
      }
    }

    function setAudio(audio) {
      if (audio !== audioRef) {
        sendStop();
        audioRef = audio;
      }
    }

    function stop() {
      onPorchLotId = null;
      clearActive();
      updateMarkers(0, 0, false, null, resolveReduceMotion(null));
    }

    function dispose() {
      if (disposed) return;
      stop();
      disposed = true;
      lots = [];
      markers = [];
      markerById = Object.create(null);
      audioRef = null;
    }

    if (opts.lots) setLots(opts.lots);

    return {
      setLots,
      update,
      setMode,
      getMode,
      setClassEnabled,
      getClassEnabled,
      setMyLot,
      setAudio,
      getState: snapshot,
      getMarkers: function () { return markers; },
      getMarker: function (lotId) { return markerById[String(lotId)] || null; },
      stop,
      dispose
    };
  }

  const PorchAudio = {
    DEFAULT_PORCH_RECT,
    FADE_OUT_S,
    FADE_IN_S,
    ROAD_VIEW_DIST,
    MODES,
    normalizeJingle,
    normalizeMode,
    formatPlate,
    houseWorld,
    isPointOnPorch,
    findPorchLot,
    create
  };

  getSD().PorchAudio = PorchAudio;
  if (typeof module === "object" && module && module.exports) {
    module.exports = PorchAudio;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);

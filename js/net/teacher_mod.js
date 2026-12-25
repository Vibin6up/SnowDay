/* Snow Day teacher live moderation controller (Wave 3 #2).
   Classic script attaching SD.TeacherMod on window.SD — zero ES modules, zero free text/chat, zero student levels.
   Handles signed 0x8B EVENT moderation commands, visible teacher drop-in wand actions, and strict Invisible Ghost Mode (vis=1). */
(function (root) {
  "use strict";

  var SD = root.SD = root.SD || {};

  var OP_EVENT = 0x8B;
  var EVENT_FRAME_BYTES = 33; // 1B op + 1B k + 4B id + 4B seed + 4B t0 + 2B dur + 1B arg + 16B sig
  var SIG_BYTES = 16;

  var VIS_VISIBLE = 0;
  var VIS_INVISIBLE = 1;

  var TRANSPARENCY_NOTE = "Your teacher can see who is playing and where";

  var EVENT_SIG_PREFIX = "SD-EVT1";
  var EVENT_SIG_PAYLOAD_BYTES = 27; // "SD-EVT1"(7) + nid(4) + k(1) + id(4) + seed(4) + t0(4) + dur(2) + arg(1) LE

  // Canonical shared EVENT_KIND table (1..14) matching js/net/proto.js, server/rt/proto.js, and street_events.js.
  // SEND_HOME aliases GO_HOME (6); slot 15 (KICK) is reserved within 0x8B's 1..15 range (relay kicks via BYE 4004).
  var EVENT_KIND = Object.freeze({
    SANTA: 1,
    SQUALL: 2,
    EYES_UP: 3,
    RELEASE: 4,
    GATHER: 5,
    GO_HOME: 6,
    SEND_HOME: 6,
    TREE: 7,
    QUIET: 8,
    UNQUIET: 9,
    AURORA: 10,
    LANTERN_WALK: 11,
    GROUP_SNOWMAN: 12,
    GAME_ARROW: 13,
    GOAL_FIREWORKS: 14,
    KICK: 15
  });

  var KIND_TO_ACT = Object.freeze({
    3: "eyes_up",
    4: "release",
    5: "gather",
    6: "send_home",
    8: "quiet",
    9: "unquiet",
    15: "kick"
  });

  var ACT_TO_KIND = Object.freeze({
    eyes_up: 3,
    release: 4,
    gather: 5,
    send_home: 6,
    go_home: 6,
    quiet: 8,
    unquiet: 9,
    kick: 15
  });

  var MOD_ACTS = Object.freeze([
    "eyes_up",
    "release",
    "quiet",
    "unquiet",
    "send_home",
    "gather",
    "kick"
  ]);

  var DEFAULT_TTL = Object.freeze({
    eyes_up: 300,
    release: 0,
    quiet: 300,
    unquiet: 0,
    send_home: 0,
    gather: 60,
    kick: 0
  });

  var MAX_TTL_SEC = 3600;
  var SEEN_LIMIT = 256;
  var STAFF_HEIGHT_SCALE = 1.15;

  var FORBIDDEN_INPUT_KEYS = Object.freeze([
    "text", "message", "note", "reason", "chat", "comment",
    "level", "q_grade", "q_grade_math", "q_grade_ela", "question_grade", "grade", "email"
  ]);

  var SAFE_ID_RE = /^[A-Za-z0-9_-]{1,32}$/;

  function isAllZero(bytes) {
    for (var i = 0; i < bytes.length; i++) {
      if (bytes[i] !== 0) return false;
    }
    return true;
  }

  function toUint8Array(input) {
    if (input instanceof Uint8Array) return input;
    if (typeof ArrayBuffer !== "undefined" && input instanceof ArrayBuffer) return new Uint8Array(input);
    if (typeof ArrayBuffer !== "undefined" && ArrayBuffer.isView && ArrayBuffer.isView(input)) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    return null;
  }

  /** Strictly normalize ticket/mode visibility. Only staff may hold vis=1 (invisible ghost). */
  function normalizeVis(vis, role) {
    if (role !== "staff") return VIS_VISIBLE;
    if (vis === VIS_INVISIBLE || vis === "1" || vis === "invisible" || vis === "ghost" || vis === true) {
      return VIS_INVISIBLE;
    }
    return VIS_VISIBLE;
  }

  /** Canonical 27-byte HMAC-SHA256 input for 0x8B EVENT (shared with proto.js, relay, street_events.js, PHP). */
  function buildEventSigPayload(ev) {
    if (!ev || typeof ev !== "object") throw new TypeError("EVENT object required");
    var k = Number.isInteger(ev.k) ? ev.k : (ACT_TO_KIND[ev.act] || 0);
    if (k < 1 || k > 15) throw new RangeError("EVENT kind out of range");
    var out = new Uint8Array(EVENT_SIG_PAYLOAD_BYTES);
    var dv = new DataView(out.buffer);
    for (var i = 0; i < 7; i++) out[i] = EVENT_SIG_PREFIX.charCodeAt(i);
    dv.setUint32(7, (Number(ev.nid) || 0) >>> 0, true);
    dv.setUint8(11, k & 0xFF);
    dv.setUint32(12, (ev.id >>> 0), true);
    dv.setUint32(16, (ev.seed >>> 0), true);
    dv.setUint32(20, (ev.t0 >>> 0), true);
    dv.setUint16(24, (ev.dur >>> 0) & 0xFFFF, true);
    dv.setUint8(26, (ev.arg >>> 0) & 0xFF);
    return out;
  }

  /** Parse a binary 0x8B EVENT frame (33 bytes little-endian: 1B op + 32B fields/sig). */
  function parseEventFrame(raw) {
    var bytes = toUint8Array(raw);
    if (!bytes || bytes.byteLength !== EVENT_FRAME_BYTES) return null;
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (dv.getUint8(0) !== OP_EVENT) return null;
    var sig = bytes.slice(17, 33);
    if (sig.byteLength !== SIG_BYTES) return null;
    return {
      op: OP_EVENT,
      k: dv.getUint8(1),
      id: dv.getUint32(2, true),
      seed: dv.getUint32(6, true),
      t0: dv.getUint32(10, true),
      dur: dv.getUint16(14, true),
      arg: dv.getUint8(16),
      sig: sig,
      header: bytes.slice(0, 17),
      payload: bytes.slice(1, 17),
      frame: bytes.slice(0, EVENT_FRAME_BYTES)
    };
  }

  /** Encode a 0x8B EVENT frame strictly from integer fields and a 16-byte signature (zero strings). */
  function encodeEventFrame(ev) {
    if (!ev || typeof ev !== "object") throw new TypeError("EVENT object required");
    var k = Number.isInteger(ev.k) ? ev.k : (ACT_TO_KIND[ev.act] || 0);
    if (k < 0 || k > 255) throw new RangeError("EVENT kind out of range");
    var sig = toUint8Array(ev.sig);
    if (!sig || sig.byteLength !== SIG_BYTES) throw new RangeError("EVENT signature must be 16 bytes");
    var out = new Uint8Array(EVENT_FRAME_BYTES);
    var dv = new DataView(out.buffer);
    dv.setUint8(0, OP_EVENT);
    dv.setUint8(1, k & 0xFF);
    dv.setUint32(2, (ev.id >>> 0), true);
    dv.setUint32(6, (ev.seed >>> 0), true);
    dv.setUint32(10, (ev.t0 >>> 0), true);
    dv.setUint16(14, (ev.dur >>> 0) & 0xFFFF, true);
    dv.setUint8(16, (ev.arg >>> 0) & 0xFF);
    out.set(sig, 17);
    return out;
  }

  function normalizeEventInput(input) {
    var bytes = toUint8Array(input);
    if (bytes) return parseEventFrame(bytes);
    if (!input || typeof input !== "object") return null;
    if (input.op !== undefined && input.op !== OP_EVENT) return null;
    var k = Number.isInteger(input.k) ? input.k : (ACT_TO_KIND[input.act] || -1);
    if (!Number.isInteger(k) || k < 0 || k > 255) return null;
    var sig = toUint8Array(input.sig);
    if (!sig || sig.byteLength !== SIG_BYTES) return null;
    var header = toUint8Array(input.header);
    var payload = toUint8Array(input.payload);
    return {
      op: OP_EVENT,
      k: k,
      id: (input.id >>> 0),
      seed: (input.seed >>> 0),
      t0: (input.t0 >>> 0),
      dur: (input.dur >>> 0) & 0xFFFF,
      arg: (input.arg >>> 0) & 0xFF,
      sig: sig,
      header: header,
      payload: payload,
      frame: toUint8Array(input.frame)
    };
  }

  function validateModPayload(input) {
    if (!input || typeof input !== "object") throw new TypeError("Moderation request must be an object");
    for (var i = 0; i < FORBIDDEN_INPUT_KEYS.length; i++) {
      var bad = FORBIDDEN_INPUT_KEYS[i];
      if (Object.prototype.hasOwnProperty.call(input, bad) && input[bad] !== undefined && input[bad] !== null && input[bad] !== "") {
        throw new Error("Disallowed field in moderation request: " + bad);
      }
    }
    var cid = typeof input.cid === "string" ? input.cid.trim() : "";
    if (!SAFE_ID_RE.test(cid)) throw new Error("Valid class id (cid) is required");
    var act = typeof input.act === "string" ? input.act : "";
    if (MOD_ACTS.indexOf(act) === -1) throw new Error("Unsupported moderation action: " + act);

    var ttl = input.ttl === undefined || input.ttl === null ? DEFAULT_TTL[act] : Number(input.ttl);
    if (!Number.isFinite(ttl) || ttl < 0 || ttl > MAX_TTL_SEC) {
      throw new Error("Moderation ttl must be 0.." + MAX_TTL_SEC + " seconds");
    }
    ttl = Math.floor(ttl);

    if (input.all === true || input.target === "all") {
      return { cid: cid, all: true, act: act, ttl: ttl };
    }
    var target = typeof input.target === "string" ? input.target.trim() : "";
    if (!SAFE_ID_RE.test(target)) throw new Error("Valid target id or 'all' is required");
    return { cid: cid, target: target, act: act, ttl: ttl };
  }

  /** Strip student levels, emails, free text, and invisible staff from any view list. */
  function sanitizePeopleList(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (!p || typeof p !== "object") continue;
      var role = p.role === "staff" ? "staff" : "student";
      var vis = normalizeVis(p.vis, role);
      if (role === "staff" && vis === VIS_INVISIBLE) continue; // Strict ghost isolation
      out.push({
        uid: String(p.uid || p.id || ""),
        role: role,
        vis: vis,
        badge: role === "staff" ? "staff_apple" : null,
        hasHouse: role === "staff" ? false : Boolean(p.hasHouse || p.home_lot > 0),
        countsTowardCap: role !== "staff",
        x: typeof p.x === "number" ? p.x : 0,
        z: typeof p.z === "number" ? p.z : 0
      });
    }
    return out;
  }

  /** Map a staff record to an avatar descriptor, or strictly null in Invisible Ghost Mode. */
  function describeTeacherAvatar(rec) {
    if (!rec || rec.role !== "staff") return null;
    if (normalizeVis(rec.vis, "staff") === VIS_INVISIBLE) return null;
    return {
      uid: String(rec.uid || rec.id || ""),
      role: "staff",
      vis: VIS_VISIBLE,
      badge: "staff_apple",
      label: "Teacher",
      heightScale: STAFF_HEIGHT_SCALE,
      hasHouse: false,
      countsTowardCap: false,
      showAvatar: true,
      showTag: true,
      showMapDot: true,
      showPickerEntry: true,
      showFootprints: true
    };
  }

  function detectReduceMotion(opts) {
    if (opts && typeof opts.reduceMotion === "boolean") return opts.reduceMotion;
    if (SD.E && typeof SD.E.reduceMotion === "boolean") return SD.E.reduceMotion;
    try {
      if (root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
    } catch (_) { /* matchMedia unavailable */ }
    return false;
  }

  function defaultPlayChime() {
    try {
      if (SD.A && typeof SD.A.live === "function" && SD.A.live() && typeof SD.A.tone === "function") {
        SD.A.tone("sine", 523.25, 659.25, 0.22, 0.16, 0);
        SD.A.tone("sine", 659.25, 783.99, 0.28, 0.14, 0.14);
        return true;
      }
    } catch (_) { /* audio optional */ }
    return false;
  }

  function defaultSpeak(text) {
    try {
      if (SD.TTS && typeof SD.TTS.speak === "function") {
        SD.TTS.speak(text, { interrupt: false });
        return true;
      }
    } catch (_) { /* speech optional */ }
    return false;
  }

  /** Create a self-contained moderation & teacher visibility controller. */
  function createController(options) {
    var opts = options || {};
    var doc = opts.document !== undefined ? opts.document : (typeof document !== "undefined" ? document : null);
    var now = typeof opts.now === "function" ? opts.now : function () { return Date.now(); };
    var setTimer = typeof opts.setTimeout === "function" ? opts.setTimeout : (typeof setTimeout === "function" ? setTimeout : null);
    var clearTimer = typeof opts.clearTimeout === "function" ? opts.clearTimeout : (typeof clearTimeout === "function" ? clearTimeout : null);
    var fetchFn = opts.fetch || (typeof fetch === "function" ? fetch : null);
    var verifySig = typeof opts.verifySig === "function" ? opts.verifySig : null;
    var requireSig = opts.requireSig !== false;
    var modEndpoint = typeof opts.endpoint === "string" && opts.endpoint ? opts.endpoint : "/internal/mod";
    var modApi = typeof opts.modApi === "function" ? opts.modApi : null;
    var hooks = opts.hooks || {};

    var role = opts.role === "staff" ? "staff" : "student";
    var vis = normalizeVis(opts.vis, role);
    var cid = typeof opts.cid === "string" ? opts.cid : "";
    var currentNid = Number.isInteger(opts.nid) ? opts.nid : 0;
    var voiceCueOpt = opts.voiceCue !== undefined ? Boolean(opts.voiceCue) : false;

    var state = {
      eyesUp: false,
      frozen: false,
      eyesUpUntil: 0,
      quiet: false,
      quietUntil: 0,
      gatherActive: false,
      gatherUntil: 0,
      lastEventId: 0
    };

    var seenOrder = [];
    var seenSet = new Set();
    var timers = { eyesUp: null, quiet: null, gather: null, toast: null };
    var visibleTeachers = new Map(); // uid -> { uid, nid, x, z, badge }
    var ghostTeachers = new Set();   // uids known strictly as invisible observers (never emitted)
    var chimedKeys = new Set();      // `${nid}:${uid}` -> chimed once per street entry

    var overlayEl = null;
    var toastEl = null;
    var prevFocusEl = null;
    var keyListener = null;
    var destroyed = false;
    var inFlight = false;

    function isReduceMotion() {
      return detectReduceMotion(opts);
    }

    function stopTimer(name) {
      if (timers[name] !== null && clearTimer) {
        try { clearTimer(timers[name]); } catch (_) { /* ignore */ }
      }
      timers[name] = null;
    }

    function startTimer(name, ms, fn) {
      stopTimer(name);
      if (ms > 0 && setTimer && !destroyed) {
        timers[name] = setTimer(function () {
          timers[name] = null;
          fn();
        }, ms);
      }
    }

    function rememberEventId(id) {
      if (!id) return true;
      if (seenSet.has(id)) return false;
      seenSet.add(id);
      seenOrder.push(id);
      while (seenOrder.length > SEEN_LIMIT) {
        seenSet.delete(seenOrder.shift());
      }
      return true;
    }

    function verifyEvent(ev) {
      if (!ev || !ev.sig || ev.sig.byteLength !== SIG_BYTES || isAllZero(ev.sig)) {
        return false;
      }
      if (verifySig) {
        try {
          return Boolean(verifySig(ev, ev.header, ev.sig));
        } catch (_) {
          return false;
        }
      }
      return !requireSig;
    }

    function callHook(name, a, b) {
      var fn = hooks[name];
      if (typeof fn === "function") {
        try { fn(a, b); } catch (_) { /* isolate caller hook errors */ }
      }
    }

    function playEntryChime() {
      if (typeof hooks.playChime === "function") {
        try { hooks.playChime("teacher_enter"); } catch (_) { /* ignore */ }
        return;
      }
      defaultPlayChime();
    }

    function speakCue(text) {
      if (state.quiet) return;
      if (typeof hooks.speak === "function") {
        try { hooks.speak(text); } catch (_) { /* ignore */ }
        return;
      }
      defaultSpeak(text);
    }

    function hideToast() {
      stopTimer("toast");
      if (toastEl && toastEl.parentNode) {
        toastEl.parentNode.removeChild(toastEl);
      }
      toastEl = null;
    }

    function emitTeacherHereToast() {
      var text = "Your teacher is here";
      callHook("onToast", text, { kind: "teacher_enter", icon: "apple" });
      if (!doc || !doc.createElement || !doc.body) return;
      hideToast();
      var el = doc.createElement("div");
      el.setAttribute("data-sd-mod", "teacher-toast");
      el.setAttribute("role", "status");
      el.setAttribute("aria-live", "polite");
      if (isReduceMotion()) {
        el.setAttribute("data-reduce-motion", "true");
        if (el.style) { el.style.transition = "none"; el.style.animation = "none"; }
      }
      el.textContent = text;
      doc.body.appendChild(el);
      toastEl = el;
      startTimer("toast", 4500, hideToast);
    }

    function showEyesUpOverlay() {
      if (!doc || !doc.createElement || !doc.body) return;
      if (overlayEl) {
        updateOverlayMotion();
        return;
      }
      prevFocusEl = doc.activeElement || null;

      var wrap = doc.createElement("div");
      wrap.setAttribute("data-sd-mod", "eyes-up");
      wrap.setAttribute("role", "dialog");
      wrap.setAttribute("aria-modal", "true");
      wrap.setAttribute("aria-live", "assertive");
      wrap.setAttribute("aria-labelledby", "sd-eyes-up-title");
      wrap.setAttribute("aria-describedby", "sd-eyes-up-desc");
      wrap.setAttribute("tabindex", "-1");
      if (wrap.style) {
        wrap.style.position = "fixed";
        wrap.style.inset = "0";
        wrap.style.zIndex = "9999";
        wrap.style.display = "flex";
        wrap.style.alignItems = "center";
        wrap.style.justifyContent = "center";
        wrap.style.background = "rgba(18, 32, 52, 0.72)";
      }

      var card = doc.createElement("div");
      card.setAttribute("data-sd-mod", "eyes-up-card");
      card.setAttribute("tabindex", "0");
      var title = doc.createElement("h2");
      title.id = "sd-eyes-up-title";
      title.textContent = "Eyes up, friends";
      var desc = doc.createElement("p");
      desc.id = "sd-eyes-up-desc";
      desc.textContent = "Your teacher would like everyone to pause and look up.";
      var note = doc.createElement("p");
      note.setAttribute("data-sd-mod", "transparency");
      note.textContent = TRANSPARENCY_NOTE;

      card.appendChild(title);
      card.appendChild(desc);
      card.appendChild(note);
      wrap.appendChild(card);

      overlayEl = wrap;
      updateOverlayMotion();

      keyListener = function (e) {
        if (!overlayEl) return;
        if (e.key === "Escape" || e.key === "Tab") {
          if (typeof e.preventDefault === "function") e.preventDefault();
          if (typeof e.stopPropagation === "function") e.stopPropagation();
          if (typeof wrap.focus === "function") wrap.focus();
        }
      };
      if (typeof wrap.addEventListener === "function") {
        wrap.addEventListener("keydown", keyListener);
      }
      doc.body.appendChild(wrap);
      if (typeof wrap.focus === "function") wrap.focus();
    }

    function updateOverlayMotion() {
      if (!overlayEl) return;
      var rm = isReduceMotion();
      overlayEl.setAttribute("data-reduce-motion", rm ? "true" : "false");
      if (overlayEl.style) {
        overlayEl.style.transition = rm ? "none" : "opacity 200ms ease";
        overlayEl.style.animation = "none";
      }
    }

    function hideEyesUpOverlay() {
      if (!overlayEl) return;
      if (keyListener && typeof overlayEl.removeEventListener === "function") {
        overlayEl.removeEventListener("keydown", keyListener);
      }
      keyListener = null;
      if (overlayEl.parentNode) overlayEl.parentNode.removeChild(overlayEl);
      overlayEl = null;
      var back = prevFocusEl;
      prevFocusEl = null;
      if (back && back.isConnected !== false && typeof back.focus === "function") {
        try { back.focus(); } catch (_) { /* element gone */ }
      }
    }

    function applyEyesUp(ev) {
      var durMs = ev.dur > 0 ? ev.dur * 1000 : 0;
      state.eyesUp = true;
      state.frozen = true;
      state.eyesUpUntil = durMs > 0 ? now() + durMs : 0;
      showEyesUpOverlay();
      callHook("onAudioDuck", true);
      callHook("onPause", true);
      callHook("onEyesUp", true, { id: ev.id, dur: ev.dur, arg: ev.arg, reduceMotion: isReduceMotion() });
      var wantVoice = (ev.arg & 1) === 1 ? opts.voiceCue !== false : voiceCueOpt;
      if (wantVoice) {
        speakCue("Eyes up, friends. Please pause and look at your teacher.");
      }
      if (durMs > 0) {
        startTimer("eyesUp", durMs, applyRelease);
      } else {
        stopTimer("eyesUp");
      }
    }

    function applyRelease(ev) {
      stopTimer("eyesUp");
      var was = state.eyesUp;
      state.eyesUp = false;
      state.frozen = false;
      state.eyesUpUntil = 0;
      hideEyesUpOverlay();
      callHook("onAudioDuck", false);
      callHook("onPause", false);
      callHook("onEyesUp", false, { id: ev ? ev.id : 0, wasActive: was });
    }

    function applyQuiet(ev) {
      // Strictly silent mute without shaming: zero toast, zero chime, zero overlay, zero voice cue.
      var durMs = ev.dur > 0 ? ev.dur * 1000 : 0;
      state.quiet = true;
      state.quietUntil = durMs > 0 ? now() + durMs : 0;
      callHook("onQuietChange", true);
      if (durMs > 0) {
        startTimer("quiet", durMs, applyUnquiet);
      } else {
        stopTimer("quiet");
      }
    }

    function applyUnquiet() {
      // Strictly silent unmute: zero toast, zero chime, zero overlay.
      stopTimer("quiet");
      state.quiet = false;
      state.quietUntil = 0;
      callHook("onQuietChange", false);
    }

    function applySendHome(ev) {
      callHook("onSendHome", { target: "home", id: ev.id, seed: ev.seed, arg: ev.arg });
    }

    function applyGather(ev) {
      var durMs = ev.dur > 0 ? ev.dur * 1000 : 0;
      state.gatherActive = true;
      state.gatherUntil = durMs > 0 ? now() + durMs : 0;
      callHook("onGather", { target: "neighborhood_tree", id: ev.id, seed: ev.seed, dur: ev.dur, arg: ev.arg });
      if (durMs > 0) {
        startTimer("gather", durMs, function () {
          state.gatherActive = false;
          state.gatherUntil = 0;
        });
      } else {
        stopTimer("gather");
      }
    }

    function applyKick(ev) {
      callHook("onKick", { id: ev.id, arg: ev.arg });
    }

    /** Process a signed 0x8B EVENT frame or decoded object. Works identically in Ghost Mode. */
    function handleEvent(rawEvent) {
      if (destroyed) return { handled: false, reason: "destroyed" };
      var ev = normalizeEventInput(rawEvent);
      if (!ev) return { handled: false, reason: "malformed" };
      if (!verifyEvent(ev)) return { handled: false, reason: "bad_sig" };
      var act = KIND_TO_ACT[ev.k];
      if (!act) return { handled: false, reason: "non_mod", k: ev.k };
      if (!rememberEventId(ev.id)) return { handled: false, reason: "replay", id: ev.id };
      state.lastEventId = ev.id;

      switch (act) {
        case "eyes_up": applyEyesUp(ev); break;
        case "release": applyRelease(ev); break;
        case "quiet": applyQuiet(ev); break;
        case "unquiet": applyUnquiet(ev); break;
        case "send_home": applySendHome(ev); break;
        case "gather": applyGather(ev); break;
        case "kick": applyKick(ev); break;
      }
      return { handled: true, act: act, id: ev.id, vis: vis };
    }

    /** Track teacher presence with strict Ghost Mode isolation (vis=1 emits zero signals). */
    function onTeacherPresence(info) {
      if (destroyed || !info || typeof info !== "object") return { visible: false, chimed: false, toasted: false };
      var tRole = info.role === "staff" ? "staff" : "student";
      if (tRole !== "staff") return { visible: false, chimed: false, toasted: false };
      var uid = String(info.uid || info.id || "staff");
      var nid = Number.isInteger(info.nid) ? info.nid : currentNid;
      var tVis = normalizeVis(info.vis, "staff");
      var action = info.action || "enter";
      var key = nid + ":" + uid;

      if (tVis === VIS_INVISIBLE) {
        // Strict Invisible Ghost Mode: remove any visible presence, emit zero chime/toast/avatar/map/picker.
        visibleTeachers.delete(uid);
        ghostTeachers.add(uid);
        chimedKeys.delete(key);
        return { visible: false, chimed: false, toasted: false, ghost: true };
      }

      if (action === "leave") {
        visibleTeachers.delete(uid);
        ghostTeachers.delete(uid);
        chimedKeys.delete(key);
        return { visible: false, chimed: false, toasted: false };
      }

      ghostTeachers.delete(uid);
      var avatar = {
        uid: uid,
        nid: nid,
        role: "staff",
        vis: VIS_VISIBLE,
        badge: "staff_apple",
        label: "Teacher",
        heightScale: STAFF_HEIGHT_SCALE,
        hasHouse: false,
        countsTowardCap: false,
        x: typeof info.x === "number" ? info.x : 0,
        z: typeof info.z === "number" ? info.z : 0
      };
      var wasAlreadyChimed = chimedKeys.has(key);
      visibleTeachers.set(uid, avatar);

      if (!wasAlreadyChimed) {
        chimedKeys.add(key);
        playEntryChime();
        emitTeacherHereToast();
        callHook("onTeacherVisibleChange", avatar);
        return { visible: true, chimed: true, toasted: true, badge: "staff_apple" };
      }
      return { visible: true, chimed: false, toasted: false, badge: "staff_apple" };
    }

    /** Switch own teacher mode (visible=0 | invisible=1). Forces 0 for non-staff. */
    function setMode(nextVis, nextNid) {
      var targetNid = Number.isInteger(nextNid) ? nextNid : currentNid;
      if (targetNid !== currentNid) {
        currentNid = targetNid;
        visibleTeachers.clear();
        ghostTeachers.clear();
        chimedKeys.clear();
        hideToast();
      }
      vis = normalizeVis(nextVis, role);
      if (role !== "staff") return { vis: VIS_VISIBLE, chimed: false, toasted: false };
      return onTeacherPresence({
        uid: opts.uid || "self_staff",
        nid: currentNid,
        role: "staff",
        vis: vis,
        action: "enter"
      });
    }

    function enterStreet(nextNid, nextVis) {
      var targetNid = Number.isInteger(nextNid) ? nextNid : currentNid;
      currentNid = targetNid;
      visibleTeachers.clear();
      ghostTeachers.clear();
      chimedKeys.clear();
      hideToast();
      if (nextVis !== undefined) vis = normalizeVis(nextVis, role);
      if (role === "staff") {
        return onTeacherPresence({
          uid: opts.uid || "self_staff",
          nid: currentNid,
          role: "staff",
          vis: vis,
          action: "enter"
        });
      }
      return { visible: false, chimed: false, toasted: false };
    }

    function leaveStreet() {
      visibleTeachers.clear();
      ghostTeachers.clear();
      chimedKeys.clear();
      hideToast();
    }

    /** Audited drop-in wand moderation call (works in both visible and ghost mode for staff). */
    async function invokeMod(req) {
      if (role !== "staff") {
        throw new Error("Only staff may invoke moderation actions");
      }
      var payload = validateModPayload({
        cid: (req && req.cid) || cid,
        act: req && req.act,
        target: req && req.target,
        all: req && req.all,
        ttl: req && req.ttl
      });
      if (inFlight) {
        throw new Error("Moderation action already in progress");
      }
      inFlight = true;
      try {
        var result;
        if (modApi) {
          result = await modApi(payload);
        } else if (fetchFn) {
          var res = await fetchFn(modEndpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify(payload)
          });
          if (!res || (res.status !== undefined && (res.status < 200 || res.status >= 300))) {
            throw new Error("Moderation request failed");
          }
          result = typeof res.json === "function" ? await res.json() : res;
        } else {
          throw new Error("No moderation transport configured");
        }
        callHook("onModSent", payload, { vis: vis, result: result });
        return { ok: true, payload: payload, result: result, vis: vis };
      } finally {
        inFlight = false;
      }
    }

    function getMapDots(extraPeople) {
      var dots = [];
      if (Array.isArray(extraPeople)) {
        var clean = sanitizePeopleList(extraPeople);
        for (var i = 0; i < clean.length; i++) {
          var p = clean[i];
          dots.push({ uid: p.uid, role: p.role, badge: p.badge, x: p.x, z: p.z });
        }
      }
      visibleTeachers.forEach(function (t) {
        if (!dots.some(function (d) { return d.uid === t.uid; })) {
          dots.push({ uid: t.uid, role: "staff", badge: "staff_apple", x: t.x, z: t.z });
        }
      });
      return dots;
    }

    function getPickerEntries(extraPeople) {
      var entries = [];
      if (Array.isArray(extraPeople)) {
        var clean = sanitizePeopleList(extraPeople);
        for (var i = 0; i < clean.length; i++) {
          var p = clean[i];
          entries.push({
            uid: p.uid,
            role: p.role,
            badge: p.badge,
            hasHouse: p.hasHouse,
            countsTowardCap: p.countsTowardCap
          });
        }
      }
      visibleTeachers.forEach(function (t) {
        if (!entries.some(function (e) { return e.uid === t.uid; })) {
          entries.push({
            uid: t.uid,
            role: "staff",
            badge: "staff_apple",
            label: "Teacher",
            hasHouse: false,
            countsTowardCap: false
          });
        }
      });
      return entries;
    }

    function getTeacherAvatar(uid) {
      var key = uid || opts.uid || "self_staff";
      var rec = visibleTeachers.get(key);
      return rec ? describeTeacherAvatar(rec) : null;
    }

    function shouldRenderFootprints(uid) {
      var key = uid || opts.uid || "self_staff";
      return visibleTeachers.has(key);
    }

    function getStatus() {
      return {
        role: role,
        vis: vis,
        isGhost: role === "staff" && vis === VIS_INVISIBLE,
        eyesUp: state.eyesUp,
        frozen: state.frozen,
        quiet: state.quiet,
        gatherActive: state.gatherActive,
        eyesUpUntil: state.eyesUpUntil,
        quietUntil: state.quietUntil,
        gatherUntil: state.gatherUntil,
        lastEventId: state.lastEventId,
        transparencyNote: TRANSPARENCY_NOTE,
        reduceMotion: isReduceMotion()
      };
    }

    var wand = Object.freeze({
      isVisible: function () { return role === "staff" && vis === VIS_VISIBLE; },
      canModerate: function () { return role === "staff"; },
      send: function (act, target, ttl) {
        return invokeMod(target === "all" ? { all: true, act: act, ttl: ttl } : { target: target, act: act, ttl: ttl });
      },
      eyesUp: function (ttl) { return invokeMod({ all: true, act: "eyes_up", ttl: ttl }); },
      release: function () { return invokeMod({ all: true, act: "release", ttl: 0 }); },
      quiet: function (target, ttl) {
        return invokeMod(target === "all" ? { all: true, act: "quiet", ttl: ttl } : { target: target, act: "quiet", ttl: ttl });
      },
      unquiet: function (target) {
        return invokeMod(target === "all" ? { all: true, act: "unquiet", ttl: 0 } : { target: target, act: "unquiet", ttl: 0 });
      },
      sendHome: function (target) {
        return invokeMod(target === "all" ? { all: true, act: "send_home", ttl: 0 } : { target: target, act: "send_home", ttl: 0 });
      },
      gather: function (ttl) { return invokeMod({ all: true, act: "gather", ttl: ttl }); }
    });

    function destroy() {
      destroyed = true;
      stopTimer("eyesUp");
      stopTimer("quiet");
      stopTimer("gather");
      stopTimer("toast");
      hideEyesUpOverlay();
      hideToast();
      visibleTeachers.clear();
      ghostTeachers.clear();
      chimedKeys.clear();
    }

    return Object.freeze({
      handleEvent: handleEvent,
      onTeacherPresence: onTeacherPresence,
      enterStreet: enterStreet,
      leaveStreet: leaveStreet,
      setMode: setMode,
      invokeMod: invokeMod,
      wand: wand,
      getStatus: getStatus,
      getTeacherAvatar: getTeacherAvatar,
      getMapDots: getMapDots,
      getPickerEntries: getPickerEntries,
      shouldRenderFootprints: shouldRenderFootprints,
      shouldRelaySocial: function () { return !state.quiet; },
      shouldShowLocalEmote: function () { return true; },
      isQuiet: function () { return state.quiet; },
      isEyesUp: function () { return state.eyesUp; },
      isGhost: function () { return role === "staff" && vis === VIS_INVISIBLE; },
      countsTowardCap: function (rec) { return !(rec && rec.role === "staff"); },
      destroy: destroy
    });
  }

  SD.TeacherMod = Object.freeze({
    OP_EVENT: OP_EVENT,
    EVENT_FRAME_BYTES: EVENT_FRAME_BYTES,
    EVENT_SIG_PREFIX: EVENT_SIG_PREFIX,
    EVENT_SIG_PAYLOAD_BYTES: EVENT_SIG_PAYLOAD_BYTES,
    SIG_BYTES: SIG_BYTES,
    VIS_VISIBLE: VIS_VISIBLE,
    VIS_INVISIBLE: VIS_INVISIBLE,
    EVENT_KIND: EVENT_KIND,
    KIND_TO_ACT: KIND_TO_ACT,
    MOD_ACTS: MOD_ACTS,
    DEFAULT_TTL: DEFAULT_TTL,
    STAFF_HEIGHT_SCALE: STAFF_HEIGHT_SCALE,
    TRANSPARENCY_NOTE: TRANSPARENCY_NOTE,
    normalizeVis: normalizeVis,
    buildEventSigPayload: buildEventSigPayload,
    parseEventFrame: parseEventFrame,
    encodeEventFrame: encodeEventFrame,
    validateModPayload: validateModPayload,
    sanitizePeopleList: sanitizePeopleList,
    describeTeacherAvatar: describeTeacherAvatar,
    createController: createController
  });
})(typeof window !== "undefined" ? window : globalThis);

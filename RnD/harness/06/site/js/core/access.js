/* Snow Day core: Accessibility engine, presets, body-class syncing, captions, live announcements, and 1-switch auto-scanner. */
(function (SD) {
  "use strict";
  const U = SD.U || {};
  const $ = U.$ || ((id) => (typeof document !== "undefined" ? document.getElementById(id) : null));

  const LARGE_PRINTS = ["normal", "large", "xlarge"];
  const SWITCH_SCANS = [0, 1500, 2500, 4000];
  const OPTIONS = [
    { id: "blind", name: "Audio Village / Blind Assist", desc: "Opens the spoken Audio Village menu with keyboard 1–9, voice, and switch scanning.", icon: "🔊", default: false },
    { id: "voice", name: "Voice Answers", desc: "Speak answers aloud with the microphone during questions and menus.", icon: "🎤", default: false },
    { id: "dyslexia", name: "Dyslexia-Friendly Reading", desc: "Extra spacing, calm reading tint, and clear font support.", icon: "📖", default: false },
    { id: "largePrint", name: "Large Print", desc: "Larger text and buttons across cards and menus.", icon: "🔍", default: "normal" },
    { id: "highContrast", name: "High Contrast", desc: "Stronger outlines and higher text contrast.", icon: "🌓", default: false },
    { id: "colorblind", name: "Colorblind Symbols", desc: "Adds clear symbols alongside color indicators.", icon: "🔷", default: false },
    { id: "switchScan", name: "1-Switch Auto-Scan", desc: "Highlights buttons in turn; press Space or Enter to select.", icon: "🕹️", default: 0 },
    { id: "untimed", name: "Untimed / Extra Time", desc: "Removes or relaxes timers during questions and activities.", icon: "⏱️", default: false },
    { id: "sensoryCalm", name: "Sensory Calm", desc: "Softer sound effects, gentle motion, and calmer visuals.", icon: "🌿", default: false },
    { id: "captions", name: "Visual Sound Cues", desc: "Shows on-screen icons and text captions for key sound effects.", icon: "💬", default: false },
    { id: "hundredsChart", name: "Hundreds Chart (1–100)", desc: "Allow popup 100s number grid during math questions.", icon: "💯", default: false },
    { id: "multTable", name: "Multiplication Table (1–12)", desc: "Allow popup 1–12×12 times table during math questions.", icon: "✖️", default: false }
  ];
  const BODY_CLASSES = [
    "a11y-blind",
    "a11y-dyslexia",
    "a11y-large",
    "a11y-xlarge",
    "a11y-contrast",
    "a11y-colorblind",
    "a11y-calm",
    "a11y-captions"
  ];

  function defaultAccess() {
    const src = SD.save && SD.save.ACCESS_DEFAULT;
    return Object.assign({
      blind: false,
      voice: false,
      dyslexia: false,
      largePrint: "normal",
      highContrast: false,
      colorblind: false,
      switchScan: 0,
      untimed: false,
      sensoryCalm: false,
      captions: false,
      hundredsChart: false,
      multTable: false
    }, src || {});
  }

  function norm(a) {
    const raw = a && typeof a === "object" && !Array.isArray(a) ? a : {};
    if (SD.save && typeof SD.save.normAccess === "function") {
      const base = SD.save.normAccess(raw);
      if (base.hundredsChart === undefined) base.hundredsChart = !!raw.hundredsChart;
      if (base.multTable === undefined) base.multTable = !!raw.multTable;
      return base;
    }
    const sc = +raw.switchScan;
    return {
      blind: !!raw.blind,
      voice: !!raw.voice,
      dyslexia: !!raw.dyslexia,
      largePrint: LARGE_PRINTS.includes(raw.largePrint) ? raw.largePrint : "normal",
      highContrast: !!raw.highContrast,
      colorblind: !!raw.colorblind,
      switchScan: SWITCH_SCANS.includes(sc) ? sc : 0,
      untimed: !!raw.untimed,
      sensoryCalm: !!raw.sensoryCalm,
      captions: !!raw.captions,
      hundredsChart: !!raw.hundredsChart,
      multTable: !!raw.multTable
    };
  }

  const PRESETS = {
    blind: { blind: true, voice: true, highContrast: true, colorblind: true, untimed: true },
    dyslexia: { dyslexia: true, untimed: true },
    lowVision: { largePrint: "large", highContrast: true, colorblind: true },
    motorSwitch: { switchScan: 2500, untimed: true },
    sensoryCalm: { sensoryCalm: true, untimed: true },
    hardOfHearing: { captions: true, colorblind: true },
    reset: defaultAccess()
  };

  let explicitPlayer = null;
  let hasExplicit = false;
  let baseReduceMotion = null;
  let cueTimer = null;
  let announceTimer = null;
  let scan = null;
  const listeners = new Set();

  const Access = { PRESETS, OPTIONS };

  function wrapWeatherOnce() {
    const E = SD.E;
    if (!E || typeof E.setWeather !== "function" || E.setWeather._a11yWrapped) return;
    const orig = E.setWeather;
    E.setWeather = function (mode, strength, instant) {
      if (Access.is("sensoryCalm") && mode === "squall") {
        mode = "normal";
        strength = 0;
      }
      return orig.call(this, mode, strength, instant);
    };
    E.setWeather._a11yWrapped = true;
  }

  /** Active normalized accessibility profile for the current player. */
  Access.current = function () {
    const p = SD.save && SD.save.player;
    if (p && (!hasExplicit || explicitPlayer === p)) return norm(p.access);
    if (explicitPlayer) return norm(explicitPlayer.access);
    return norm(null);
  };

  /** Boolean check for accessibility flags (or non-default largePrint / switchScan). */
  Access.is = function (flag) {
    const cur = Access.current();
    if (flag === "largePrint") return cur.largePrint !== "normal";
    if (flag === "switchScan") return cur.switchScan > 0;
    return !!cur[flag];
  };

  /** Apply player's accessibility flags to document.body, SD.E motion/weather, and notify listeners. */
  Access.apply = function (player) {
    hasExplicit = true;
    explicitPlayer = player || null;
    const cur = player ? norm(player.access) : norm(null);

    if (typeof document !== "undefined" && document.body) {
      const cl = document.body.classList;
      if (!player) {
        BODY_CLASSES.forEach((c) => cl.remove(c));
      } else {
        cl.toggle("a11y-blind", cur.blind);
        cl.toggle("a11y-dyslexia", cur.dyslexia);
        cl.toggle("a11y-large", cur.largePrint === "large");
        cl.toggle("a11y-xlarge", cur.largePrint === "xlarge");
        cl.toggle("a11y-contrast", cur.highContrast);
        cl.toggle("a11y-colorblind", cur.colorblind);
        cl.toggle("a11y-calm", cur.sensoryCalm);
        cl.toggle("a11y-captions", cur.captions);
      }
    }

    if (SD.E) {
      if (baseReduceMotion === null) baseReduceMotion = !!SD.E.reduceMotion;
      SD.E.reduceMotion = !!(baseReduceMotion || (player && cur.sensoryCalm));
      wrapWeatherOnce();
      if (player && cur.sensoryCalm && SD.E.weather && SD.E.weather.mode === "squall") {
        SD.E.setWeather("normal", 0, false);
      }
    }

    if (!cur.captions) {
      clearTimeout(cueTimer);
      const cueEl = $("soundCue");
      if (cueEl) { cueEl.classList.remove("show"); cueEl.hidden = true; }
    }
    if (!player || !cur.blind) {
      const ahEl = $("audioHub");
      if (ahEl) ahEl.hidden = true;
    }
    if (!(cur.switchScan > 0)) Access.stopScan();

    listeners.forEach((fn) => {
      try { fn(cur, player || null); } catch (e) { console.error("Access.onChange", e); }
    });
    return cur;
  };

  /** Subscribe to accessibility profile updates; returns an unsubscribe function. */
  Access.onChange = function (fn) {
    if (typeof fn !== "function") return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  };

  /** Timing multiplier for games: 2.4x when untimed, 1.6x when switch-scanning, else 1x. */
  Access.timeScale = function () {
    const cur = Access.current();
    if (cur.untimed) return 2.4;
    if (cur.switchScan > 0) return 1.6;
    return 1;
  };

  /** Update #srLive politely; toggles blank briefly if identical so screen readers re-announce. */
  Access.announce = function (text) {
    const el = $("srLive");
    if (!el) return;
    const msg = text == null ? "" : String(text).replace(/\s+/g, " ").trim();
    clearTimeout(announceTimer);
    if (!msg) { el.textContent = ""; return; }
    if (el.textContent === msg) {
      el.textContent = "";
      announceTimer = setTimeout(() => { el.textContent = msg; }, 25);
    } else {
      el.textContent = msg;
    }
  };

  /** Display visual sound caption pill (#soundCue) for 2.2 s when captions mode is enabled. */
  Access.cue = function (icon, text) {
    if (!Access.is("captions")) return;
    const el = $("soundCue");
    if (!el) return;
    const msg = [icon, text].filter((x) => x != null && String(x).trim() !== "").join(" ").trim();
    if (!msg) return;
    el.textContent = msg;
    el.hidden = false;
    el.classList.add("show");
    clearTimeout(cueTimer);
    cueTimer = setTimeout(() => {
      el.classList.remove("show");
      el.hidden = true;
    }, 2200);
  };

  /* ---------- 1-Switch Auto-Scanner ---------- */
  function isLiveEl(el) {
    if (!el || el.isConnected === false || el.disabled) return false;
    if (el.hidden || el.getAttribute("aria-hidden") === "true") return false;
    if (el.closest && el.closest("[hidden]")) return false;
    try {
      if (typeof getComputedStyle === "function") {
        const st = getComputedStyle(el);
        if (st && (st.display === "none" || st.visibility === "hidden")) return false;
      }
    } catch (e) {}
    return true;
  }

  function itemLabel(el) {
    if (!el) return "";
    const lbl = el.getAttribute("aria-label") || el.textContent || "";
    return String(lbl).replace(/\s+/g, " ").trim().slice(0, 80);
  }

  function clearFocusClass(list) {
    (list || []).forEach((el) => { if (el && el.classList) el.classList.remove("scan-focus"); });
  }

  /** Stop active 1-switch scanning and clear .scan-focus + listeners. */
  Access.stopScan = function () {
    if (!scan) return;
    const s = scan;
    scan = null;
    clearInterval(s.timer);
    clearTimeout(s.idleTimer);
    if (typeof s.cancelIdle === "function") try { s.cancelIdle(); } catch (e) {}
    if (typeof window !== "undefined") window.removeEventListener("keydown", s.onKey, true);
    if (typeof document !== "undefined") document.removeEventListener("pointerdown", s.onPointer, false);
    clearFocusClass(s.allEls);
  };

  Access.isScanning = () => !!scan;

  /**
   * Cycle .scan-focus across connected, enabled visible `els` every `switchScan` ms.
   * Triggers `onPick(el)` (or `el.click()`) when Space/Enter or a backdrop tap arrives.
   */
  Access.startScan = function (els, onPick) {
    Access.stopScan();
    const rate = Access.current().switchScan;
    if (!(rate > 0)) return () => {};
    const allEls = Array.from(els || []).filter(Boolean);
    const live = allEls.filter(isLiveEl);
    if (!live.length) return () => {};

    const s = {
      allEls,
      idx: 0,
      currentEl: live[0],
      timer: null,
      idleTimer: null,
      cancelIdle: null,
      onKey: null,
      onPointer: null
    };
    scan = s;

    const focusAt = (target, speakNow) => {
      if (scan !== s) return;
      clearFocusClass(s.allEls);
      s.currentEl = target;
      if (target && target.classList) target.classList.add("scan-focus");
      const A = SD.A;
      if (A && A.sfx && A.sfx.scanTick) A.sfx.scanTick();
      if (speakNow && Access.is("blind") && A && A.say) {
        const lbl = itemLabel(target);
        if (lbl) A.say(lbl, true);
      }
    };

    const pickCurrent = () => {
      if (scan !== s) return;
      const target = s.currentEl;
      if (!isLiveEl(target)) return;
      Access.stopScan();
      if (typeof onPick === "function") onPick(target);
      else if (typeof target.click === "function") target.click();
    };

    s.onKey = (e) => {
      if (scan !== s) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key !== " " && e.code !== "Space" && e.key !== "Enter") return;
      const tg = e.target;
      if (tg && ((tg.closest && tg.closest("input,textarea,select")) || tg.isContentEditable)) return;
      const cf = $("confirm"), st = $("settings");
      if (cf && !cf.hidden && !cf.contains(s.currentEl)) return;
      if (st && !st.hidden && !st.contains(s.currentEl)) return;
      e.preventDefault();
      e.stopPropagation();
      pickCurrent();
    };

    s.onPointer = (e) => {
      if (scan !== s) return;
      if (e.button != null && e.button !== 0 && e.pointerType === "mouse") return;
      const tg = e.target;
      if (tg && tg.closest && tg.closest("#mathBoard, button, a, input, select, textarea, [role='button']")) return;
      e.preventDefault();
      pickCurrent();
    };

    if (typeof window !== "undefined") window.addEventListener("keydown", s.onKey, true);
    if (typeof document !== "undefined") document.addEventListener("pointerdown", s.onPointer, false);

    // Highlight first item visually immediately
    clearFocusClass(s.allEls);
    if (s.currentEl && s.currentEl.classList) s.currentEl.classList.add("scan-focus");

    const beginLoop = (announceFirst) => {
      if (scan !== s) return;
      const items = s.allEls.filter(isLiveEl);
      if (!items.length) { Access.stopScan(); return; }
      s.idx = 0;
      focusAt(items[0], announceFirst);
      s.timer = setInterval(() => {
        if (scan !== s) return;
        const curList = s.allEls.filter(isLiveEl);
        if (!curList.length) { Access.stopScan(); return; }
        s.idx = (s.idx + 1) % curList.length;
        focusAt(curList[s.idx], true);
      }, rate);
    };

    const A = SD.A;
    if (Access.is("blind") && A && typeof A.onIdleSpeech === "function" && A.isSpeaking && A.isSpeaking()) {
      let started = false;
      const go = () => {
        if (started || scan !== s) return;
        started = true;
        beginLoop(true);
      };
      s.cancelIdle = A.onIdleSpeech(go);
    } else {
      beginLoop(Access.is("blind"));
    }

    return () => { if (scan === s) Access.stopScan(); };
  };

  SD.Access = Access;
})(window.SD = window.SD || {});

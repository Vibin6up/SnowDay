/* Snow Day core: SD.VisualCues — zero-reading animated SVG control cues for K–2 learners.
   Classic IIFE attaching SD.VisualCues on window.SD. No DOM required; pure XSS-safe SVG output.

   Actions: tap, drag, hold, arrows (plus wasd variant), space, switch_tap
   Modes:   touch, mouse, keyboard, switch

   API:
     SD.VisualCues.ACTIONS                  frozen list of the 6 primary actions
     SD.VisualCues.ALL_ACTIONS              frozen list including "wasd"
     SD.VisualCues.MODES                    frozen list of the 4 input modes
     SD.VisualCues.detectMode(env)          choose best mode from switch/touch/mouse/keyboard signals
     SD.VisualCues.svgFor(action, mode, o)  pure SVG markup generator (defaults mode to detectMode())
     SD.VisualCues.setReduceMotion(bool)    swap loops for static high-contrast SVG cues
     SD.VisualCues.isReduceMotion()
     SD.VisualCues.setCalm(bool)            sensory-calm static high-contrast SVG cues
     SD.VisualCues.isCalm()
     SD.VisualCues.dismissAfterSuccess(a)   remember completed hint for this session (memory + sessionStorage)
     SD.VisualCues.isDismissed(a)
     SD.VisualCues.shouldShow(a)
     SD.VisualCues.getDismissed()
     SD.VisualCues.resetDismissed()
     SD.VisualCues.escapeSvg(str)
*/
window.SD = window.SD || {};
(function (SD) {
  "use strict";

  const ACTIONS = Object.freeze(["tap", "drag", "hold", "arrows", "space", "switch_tap"]);
  const ALL_ACTIONS = Object.freeze(["tap", "drag", "hold", "arrows", "wasd", "space", "switch_tap"]);
  const MODES = Object.freeze(["touch", "mouse", "keyboard", "switch"]);
  const STORE_KEY = "sd.visualCues.dismissed.v1";
  const ACTION_SET = new Set(ALL_ACTIONS);
  const MODE_SET = new Set(MODES);

  const SAFE_HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
  const SAFE_NAMED = new Set([
    "black", "white", "red", "green", "blue", "yellow", "orange", "purple",
    "pink", "navy", "teal", "cyan", "gold", "gray", "grey", "silver", "brown",
    "maroon", "olive", "lime", "aqua", "fuchsia", "indigo", "violet", "coral",
    "crimson", "amber", "currentColor", "transparent", "none"
  ]);
  const SAFE_CLASS_TOKEN = /^[A-Za-z_-][A-Za-z0-9_-]*$/;

  let reduceMotionOverride = null;
  let calmOverride = null;
  let loadedStore = false;
  const dismissed = new Set();

  const win = () => (typeof window !== "undefined" ? window : null);

  function getSessionStorage() {
    const w = win();
    try {
      if (w && w.sessionStorage) return w.sessionStorage;
      if (typeof sessionStorage !== "undefined" && sessionStorage) return sessionStorage;
    } catch (_) {
      return null;
    }
    return null;
  }

  function escapeSvg(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[ch]));
  }

  function safeColor(value, fallback) {
    if (typeof value !== "string") return fallback;
    const trimmed = value.trim();
    if (SAFE_HEX.test(trimmed)) return trimmed;
    if (SAFE_NAMED.has(trimmed)) return trimmed;
    return fallback;
  }

  function safeClasses(extra, base) {
    const out = base.slice();
    if (typeof extra === "string") {
      extra.split(/\s+/).forEach((tok) => {
        if (tok && SAFE_CLASS_TOKEN.test(tok) && !out.includes(tok)) out.push(tok);
      });
    }
    return out.join(" ");
  }

  function safeNum(value, fallback, min, max) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function r2(n) {
    return Math.round(n * 100) / 100;
  }

  function normAction(action) {
    if (typeof action !== "string") return null;
    const key = action.trim().toLowerCase();
    return ACTION_SET.has(key) ? key : null;
  }

  function normMode(mode) {
    if (typeof mode !== "string") return null;
    const key = mode.trim().toLowerCase();
    return MODE_SET.has(key) ? key : null;
  }

  function readReducedMotionPref() {
    if (SD.E && SD.E.reduceMotion) return true;
    const w = win();
    try {
      if (w && typeof w.matchMedia === "function") {
        const mq = w.matchMedia("(prefers-reduced-motion: reduce)");
        if (mq && mq.matches) return true;
      }
    } catch (_) {}
    return false;
  }

  function readCalmPref() {
    try {
      if (SD.Access && typeof SD.Access.is === "function" && SD.Access.is("sensoryCalm")) return true;
    } catch (_) {}
    return false;
  }

  function isReduceMotion() {
    return reduceMotionOverride === null ? readReducedMotionPref() : reduceMotionOverride;
  }

  function isCalm() {
    return calmOverride === null ? readCalmPref() : calmOverride;
  }

  function setReduceMotion(flag) {
    reduceMotionOverride = Boolean(flag);
    return reduceMotionOverride;
  }

  function setCalm(flag) {
    calmOverride = Boolean(flag);
    return calmOverride;
  }

  function detectMode(env) {
    const e = env && typeof env === "object" ? env : null;
    const w = win();

    // 1. Switch scanning always takes priority for motor-access learners.
    const switchExplicit = e
      ? Boolean(
          e.switchScan ||
          (e.access && Number(e.access.switchScan) > 0) ||
          (e.mode && normMode(e.mode) === "switch")
        )
      : false;
    let switchGlobal = false;
    if (!e) {
      try {
        switchGlobal = Boolean(
          (SD.Access && typeof SD.Access.is === "function" && SD.Access.is("switchScan")) ||
          (SD.save && SD.save.player && SD.save.player.access && Number(SD.save.player.access.switchScan) > 0)
        );
      } catch (_) {}
    }
    if (switchExplicit || switchGlobal) return "switch";

    // 2. Explicit last-used input mode or keyboard-only preference.
    if (e) {
      const explicit = normMode(e.lastInput || e.mode);
      if (explicit) return explicit;
      if (e.keyboardOnly) return "keyboard";
    }

    const nav = e && "navigator" in e ? e.navigator : (w && w.navigator) || null;
    const mm = e && typeof e.matchMedia === "function"
      ? e.matchMedia
      : (w && typeof w.matchMedia === "function" ? w.matchMedia.bind(w) : null);

    const mediaMatches = (q) => {
      if (!mm) return false;
      try {
        const res = mm(q);
        return Boolean(res && res.matches);
      } catch (_) {
        return false;
      }
    };

    // 3. Touch detection (coarse pointer, maxTouchPoints, or ontouchstart).
    const hasTouchPoints = Boolean(nav && Number(nav.maxTouchPoints) > 0);
    const hasTouchEvent = e ? Boolean(e.hasTouch || e.ontouchstart) : Boolean(w && "ontouchstart" in w);
    const isCoarse = mediaMatches("(pointer: coarse)") || mediaMatches("(hover: none)");
    if (isCoarse || hasTouchPoints || hasTouchEvent) return "touch";

    // 4. Fine pointer -> mouse; otherwise keyboard if specified.
    if (mediaMatches("(pointer: fine)") || mediaMatches("(any-hover: hover)")) return "mouse";
    if (e && e.pointer === "none") return "keyboard";
    return "mouse";
  }

  /* ---------- Session dismissal helpers ---------- */
  function hydrateDismissed() {
    if (loadedStore) return;
    loadedStore = true;
    const ss = getSessionStorage();
    if (!ss || typeof ss.getItem !== "function") return;
    try {
      const raw = ss.getItem(STORE_KEY);
      if (!raw) return;
      const list = JSON.parse(raw);
      if (Array.isArray(list)) {
        list.forEach((item) => {
          const valid = normAction(item);
          if (valid) dismissed.add(valid);
        });
      }
    } catch (_) {}
  }

  function saveDismissed() {
    const ss = getSessionStorage();
    if (!ss || typeof ss.setItem !== "function") return;
    try {
      ss.setItem(STORE_KEY, JSON.stringify(Array.from(dismissed)));
    } catch (_) {}
  }

  function dismissAfterSuccess(action) {
    hydrateDismissed();
    const valid = normAction(action);
    if (!valid || dismissed.has(valid)) return false;
    dismissed.add(valid);
    saveDismissed();
    return true;
  }

  function isDismissed(action) {
    hydrateDismissed();
    const valid = normAction(action);
    return valid ? dismissed.has(valid) : false;
  }

  function shouldShow(action) {
    return !isDismissed(action);
  }

  function getDismissed() {
    hydrateDismissed();
    return Array.from(dismissed);
  }

  function resetDismissed() {
    dismissed.clear();
    loadedStore = true;
    const ss = getSessionStorage();
    if (ss && typeof ss.removeItem === "function") {
      try {
        ss.removeItem(STORE_KEY);
      } catch (_) {}
    }
  }

  /* ---------- Palette & vector primitives (zero text) ---------- */
  function buildPalette(opts, isStatic) {
    const p = isStatic
      ? {
          ink: "#0b1224",
          bg: "#ffffff",
          surface: "#e6eeff",
          surface2: "#bfd2ff",
          accent: "#0047b3",
          accentSoft: "#7aa7f5",
          highlight: "#ffd43b",
          target: "#006633",
          sw: 4.5,
          swThin: 3.2,
          swBold: 6
        }
      : {
          ink: "#1d2b4f",
          bg: "#f7fbff",
          surface: "#dff1ff",
          surface2: "#bfe0f7",
          accent: "#2d7dd2",
          accentSoft: "#8ecdf5",
          highlight: "#ffcf4a",
          target: "#2f8a57",
          sw: 3.5,
          swThin: 2.5,
          swBold: 5
        };
    if (opts && opts.color) p.accent = safeColor(opts.color, p.accent);
    if (opts && opts.accent) p.highlight = safeColor(opts.accent, p.highlight);
    if (opts && opts.ink) p.ink = safeColor(opts.ink, p.ink);
    return p;
  }

  // Friendly rounded pointing hand with fingertip apex near local (0, 0).
  function handGlyph(x, y, scale, p, animXml, rot) {
    const tf = `translate(${r2(x)} ${r2(y)}) rotate(${r2(rot || -16)}) scale(${r2(scale)})`;
    return `<g transform="${tf}" data-actor="touch">` +
      `<path d="M-4,2 A4,4 0 0 1 4,2 L4,14 L7,14 A3.5,3.5 0 0 1 10.5,17.5 L10.5,19 L12.5,19 A3.5,3.5 0 0 1 16,22.5 L15,31 C14.5,36 10,40 4,40 L-4,40 C-10,40 -14,36 -15,30 L-17,23 A3.5,3.5 0 0 1 -11.5,19.5 L-7,23 L-4,16 Z" ` +
      `fill="${p.bg}" stroke="${p.ink}" stroke-width="${r2(p.sw / Math.max(scale, 0.5))}" stroke-linejoin="round" stroke-linecap="round"/>` +
      `<line x1="-1" y1="22" x2="-1" y2="33" stroke="${p.accentSoft}" stroke-width="2.5" stroke-linecap="round"/>` +
      `<line x1="6" y1="22" x2="6" y2="32" stroke="${p.accentSoft}" stroke-width="2.5" stroke-linecap="round"/>` +
      `${animXml || ""}</g>`;
  }

  // Crisp mouse arrow cursor with tip at local (0, 0).
  function cursorGlyph(x, y, scale, p, animXml) {
    return `<g transform="translate(${r2(x)} ${r2(y)}) scale(${r2(scale)})" data-actor="mouse">` +
      `<path d="M0,0 L0,28 L7,21 L12,32 L17,29 L12,19 L21,19 Z" fill="${p.bg}" stroke="${p.ink}" stroke-width="${r2(p.sw / Math.max(scale, 0.5))}" stroke-linejoin="round"/>` +
      `${animXml || ""}</g>`;
  }

  // Compact mouse silhouette with left-button highlight.
  function mouseBadge(x, y, scale, p, isStatic, dur) {
    const leftFill = isStatic
      ? p.highlight
      : `<animate attributeName="fill" values="${p.highlight};${p.surface};${p.highlight}" dur="${r2(dur)}s" repeatCount="indefinite"/>`;
    const leftEl = isStatic
      ? `<path d="M-10,-2 L0,-2 L0,-14 A10,10 0 0 0 -10,-4 Z" fill="${leftFill}"/>`
      : `<path d="M-10,-2 L0,-2 L0,-14 A10,10 0 0 0 -10,-4 Z" fill="${p.highlight}">${leftFill}</path>`;
    return `<g transform="translate(${r2(x)} ${r2(y)}) scale(${r2(scale)})" data-badge="mouse">` +
      `<rect x="-10" y="-14" width="20" height="28" rx="10" fill="${p.bg}" stroke="${p.ink}" stroke-width="${p.swThin}"/>` +
      leftEl +
      `<line x1="-10" y1="-2" x2="10" y2="-2" stroke="${p.ink}" stroke-width="${p.swThin}"/>` +
      `<line x1="0" y1="-14" x2="0" y2="-2" stroke="${p.ink}" stroke-width="${p.swThin}"/>` +
      `<rect x="-1.8" y="-10" width="3.6" height="5.5" rx="1.8" fill="${p.ink}"/>` +
      `</g>`;
  }

  // Small linked key-cap badge (used when switch_tap is displayed in keyboard mode).
  function keyBadge(x, y, scale, p, isStatic, dur) {
    const anim = isStatic
      ? ""
      : `<animateTransform attributeName="transform" type="translate" values="0,0;0,2.5;0,0" dur="${r2(dur)}s" repeatCount="indefinite"/>`;
    return `<g transform="translate(${r2(x)} ${r2(y)}) scale(${r2(scale)})" data-badge="keyboard">` +
      `<rect x="-13" y="-7" width="26" height="20" rx="5" fill="${p.ink}"/>` +
      `<g><rect x="-13" y="-11" width="26" height="18" rx="5" fill="${isStatic ? p.highlight : p.bg}" stroke="${p.ink}" stroke-width="${p.swThin}"/>` +
      `<line x1="-6" y1="-2" x2="6" y2="-2" stroke="${p.ink}" stroke-width="${p.swThin}" stroke-linecap="round"/>${anim}</g>` +
      `</g>`;
  }

  function chevron(cx, cy, dir, s, color, sw) {
    let d;
    if (dir === "up") d = `M${r2(cx - s)},${r2(cy + s * 0.45)} L${r2(cx)},${r2(cy - s * 0.55)} L${r2(cx + s)},${r2(cy + s * 0.45)}`;
    else if (dir === "down") d = `M${r2(cx - s)},${r2(cy - s * 0.45)} L${r2(cx)},${r2(cy + s * 0.55)} L${r2(cx + s)},${r2(cy - s * 0.45)}`;
    else if (dir === "left") d = `M${r2(cx + s * 0.45)},${r2(cy - s)} L${r2(cx - s * 0.55)},${r2(cy)} L${r2(cx + s * 0.45)},${r2(cy + s)}`;
    else d = `M${r2(cx - s * 0.45)},${r2(cy - s)} L${r2(cx + s * 0.55)},${r2(cy)} L${r2(cx - s * 0.45)},${r2(cy + s)}`;
    return `<path d="${d}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
  }

  // Vector stroke glyphs for W, A, S, D — no <text> nodes required.
  function wasdGlyph(cx, cy, ch, s, color, sw) {
    let d = "";
    if (ch === "W") {
      d = `M${r2(cx - s)},${r2(cy - s * 0.65)} L${r2(cx - s * 0.45)},${r2(cy + s * 0.65)} L${r2(cx)},${r2(cy - s * 0.1)} L${r2(cx + s * 0.45)},${r2(cy + s * 0.65)} L${r2(cx + s)},${r2(cy - s * 0.65)}`;
    } else if (ch === "A") {
      d = `M${r2(cx - s * 0.72)},${r2(cy + s * 0.68)} L${r2(cx)},${r2(cy - s * 0.68)} L${r2(cx + s * 0.72)},${r2(cy + s * 0.68)} M${r2(cx - s * 0.4)},${r2(cy + s * 0.2)} L${r2(cx + s * 0.4)},${r2(cy + s * 0.2)}`;
    } else if (ch === "S") {
      d = `M${r2(cx + s * 0.58)},${r2(cy - s * 0.46)} C${r2(cx + s * 0.58)},${r2(cy - s * 0.8)} ${r2(cx - s * 0.58)},${r2(cy - s * 0.8)} ${r2(cx - s * 0.58)},${r2(cy - s * 0.3)} C${r2(cx - s * 0.58)},${r2(cy + s * 0.1)} ${r2(cx + s * 0.58)},${r2(cy + s * 0.04)} ${r2(cx + s * 0.58)},${r2(cy + s * 0.42)} C${r2(cx + s * 0.58)},${r2(cy + s * 0.8)} ${r2(cx - s * 0.58)},${r2(cy + s * 0.8)} ${r2(cx - s * 0.58)},${r2(cy + s * 0.46)}`;
    } else {
      d = `M${r2(cx - s * 0.52)},${r2(cy - s * 0.66)} L${r2(cx - s * 0.52)},${r2(cy + s * 0.66)} L${r2(cx + s * 0.04)},${r2(cy + s * 0.66)} C${r2(cx + s * 0.78)},${r2(cy + s * 0.66)} ${r2(cx + s * 0.78)},${r2(cy - s * 0.66)} ${r2(cx + s * 0.04)},${r2(cy - s * 0.66)} Z`;
    }
    return `<path d="${d}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
  }

  function domeBase(cx, cy, r, p, pressedOffset) {
    const oy = pressedOffset || 0;
    return `<circle cx="${cx}" cy="${r2(cy + 4)}" r="${r2(r + 8)}" fill="${p.surface2}" stroke="${p.ink}" stroke-width="${p.sw}"/>` +
      `<circle cx="${cx}" cy="${cy}" r="${r2(r + 5)}" fill="${p.bg}" stroke="${p.ink}" stroke-width="${p.swThin}"/>` +
      `<ellipse cx="${cx}" cy="${r2(cy + 5)}" rx="${r2(r)}" ry="${r2(r * 0.88)}" fill="${p.ink}"/>` +
      `<g transform="translate(0 ${r2(oy)})">` +
      `<circle cx="${cx}" cy="${r2(cy - 1)}" r="${r}" fill="${p.accent}" stroke="${p.ink}" stroke-width="${p.sw}"/>` +
      `<path d="M${r2(cx - r * 0.55)},${r2(cy - r * 0.35)} A${r2(r * 0.62)},${r2(r * 0.62)} 0 0 1 ${r2(cx + r * 0.2)},${r2(cy - r * 0.62)}" fill="none" stroke="${p.bg}" stroke-width="3.5" stroke-linecap="round"/>` +
      `</g>`;
  }

  function sparkTicks(cx, cy, rIn, rOut, color, sw) {
    return [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([dx, dy]) =>
      `<line x1="${r2(cx + dx * rIn)}" y1="${r2(cy + dy * rIn)}" x2="${r2(cx + dx * rOut)}" y2="${r2(cy + dy * rOut)}" stroke="${color}" stroke-width="${sw}" stroke-linecap="round"/>`
    ).join("");
  }

  /* ---------- Action cue renderers ---------- */
  function renderTap(mode, p, isStatic, dur) {
    const cx = 60;
    const cy = mode === "keyboard" ? 44 : 56;
    let ripple = "";
    if (isStatic) {
      ripple = `<circle cx="${cx}" cy="${cy}" r="30" fill="none" stroke="${p.accent}" stroke-width="${p.sw}"/>` +
        `<circle cx="${cx}" cy="${cy}" r="42" fill="none" stroke="${p.ink}" stroke-width="${p.swThin}" stroke-dasharray="6 5"/>`;
    } else {
      ripple = `<circle cx="${cx}" cy="${cy}" r="18" fill="none" stroke="${p.accent}" stroke-width="4.5">` +
        `<animate attributeName="r" values="16;48" dur="${r2(dur)}s" repeatCount="indefinite"/>` +
        `<animate attributeName="opacity" values="0.95;0" dur="${r2(dur)}s" repeatCount="indefinite"/></circle>` +
        `<circle cx="${cx}" cy="${cy}" r="18" fill="none" stroke="${p.accentSoft}" stroke-width="3.5">` +
        `<animate attributeName="r" values="16;48" dur="${r2(dur)}s" begin="${r2(dur / 2)}s" repeatCount="indefinite"/>` +
        `<animate attributeName="opacity" values="0.9;0" dur="${r2(dur)}s" begin="${r2(dur / 2)}s" repeatCount="indefinite"/></circle>`;
    }

    const coreBtn = isStatic
      ? `<circle cx="${cx}" cy="${cy}" r="17" fill="${p.highlight}" stroke="${p.ink}" stroke-width="${p.sw}"/>`
      : `<circle cx="${cx}" cy="${cy}" r="17" fill="${p.highlight}" stroke="${p.ink}" stroke-width="${p.sw}">` +
        `<animate attributeName="r" values="17;14;17" dur="${r2(dur)}s" repeatCount="indefinite"/></circle>`;

    if (mode === "touch") {
      const bob = isStatic
        ? ""
        : `<animateTransform attributeName="transform" type="translate" additive="sum" values="0,8;0,-2;0,8" dur="${r2(dur)}s" repeatCount="indefinite"/>`;
      return ripple + coreBtn + (isStatic ? sparkTicks(cx, cy, 22, 27, p.ink, p.swThin) : "") +
        handGlyph(cx + 2, cy + 4, 0.92, p, bob, -14);
    }
    if (mode === "mouse") {
      const bob = isStatic
        ? ""
        : `<animateTransform attributeName="transform" type="translate" additive="sum" values="5,7;0,0;5,7" dur="${r2(dur)}s" repeatCount="indefinite"/>`;
      return ripple + coreBtn + cursorGlyph(cx + 1, cy + 2, 1.0, p, bob) +
        mouseBadge(96, 92, 0.92, p, isStatic, dur);
    }
    if (mode === "keyboard") {
      const keyAnim = isStatic
        ? ""
        : `<animateTransform attributeName="transform" type="translate" values="0,0;0,5;0,0" dur="${r2(dur)}s" repeatCount="indefinite"/>`;
      const ky = isStatic ? 79 : 75;
      return ripple + coreBtn +
        `<rect x="30" y="84" width="60" height="24" rx="8" fill="${p.ink}"/>` +
        `<g><rect x="30" y="${ky}" width="60" height="24" rx="8" fill="${isStatic ? p.highlight : p.bg}" stroke="${p.ink}" stroke-width="${p.sw}"/>` +
        `<circle cx="60" cy="${ky + 12}" r="5" fill="${p.accent}"/>${keyAnim}</g>`;
    }
    // switch
    const sRipple = isStatic
      ? `<circle cx="60" cy="60" r="46" fill="none" stroke="${p.accent}" stroke-width="${p.swBold}"/>` +
        `<circle cx="60" cy="60" r="53" fill="none" stroke="${p.ink}" stroke-width="${p.swThin}" stroke-dasharray="7 5"/>`
      : `<circle cx="60" cy="60" r="34" fill="none" stroke="${p.highlight}" stroke-width="5">` +
        `<animate attributeName="r" values="34;55" dur="${r2(dur)}s" repeatCount="indefinite"/>` +
        `<animate attributeName="opacity" values="0.95;0" dur="${r2(dur)}s" repeatCount="indefinite"/></circle>`;
    const dome = isStatic
      ? domeBase(60, 60, 26, p, 3) + sparkTicks(60, 60, 41, 49, p.ink, p.swThin)
      : `<g>${domeBase(60, 60, 26, p, 0)}<animateTransform attributeName="transform" type="translate" values="0,0;0,3;0,0" dur="${r2(dur)}s" repeatCount="indefinite"/></g>`;
    return sRipple + dome;
  }

  function renderDrag(mode, p, isStatic, dur) {
    const arcPath = "M24,84 Q60,12 96,76";
    const baseArc = `<path d="${arcPath}" fill="none" stroke="${p.accent}" stroke-width="${p.swBold}" stroke-linecap="round" stroke-dasharray="8 7"/>`;
    const startPad = `<circle cx="24" cy="84" r="10" fill="${p.surface}" stroke="${p.ink}" stroke-width="${p.sw}"/>`;
    const endPad = `<circle cx="96" cy="76" r="13" fill="${isStatic ? p.highlight : p.surface}" stroke="${p.target}" stroke-width="${p.sw}"/>`;
    const endArrow = `<path d="M84,64 L96,76 L80,78" fill="none" stroke="${p.ink}" stroke-width="${p.sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
    const midChevron = isStatic
      ? `<g transform="translate(60 47) rotate(6)">${chevron(0, 0, "right", 7, p.ink, p.sw)}</g>`
      : "";

    let mover = "";
    if (isStatic) {
      if (mode === "touch") mover = `<circle cx="60" cy="48" r="7" fill="${p.highlight}" stroke="${p.ink}" stroke-width="${p.swThin}"/>` + handGlyph(84, 70, 0.86, p, "", -14);
      else if (mode === "mouse") mover = `<circle cx="60" cy="48" r="7" fill="${p.highlight}" stroke="${p.ink}" stroke-width="${p.swThin}"/>` + cursorGlyph(84, 66, 0.92, p, "") + mouseBadge(24, 102, 0.72, p, true, dur);
      else if (mode === "keyboard") mover = `<rect x="48" y="36" width="24" height="22" rx="6" fill="${p.highlight}" stroke="${p.ink}" stroke-width="${p.swThin}"/>` + chevron(55, 47, "left", 3.5, p.ink, 2.5) + chevron(65, 47, "right", 3.5, p.ink, 2.5);
      else mover = `<circle cx="60" cy="48" r="9" fill="${p.highlight}" stroke="${p.ink}" stroke-width="${p.sw}"/>` + domeBase(24, 101, 10, p, 0);
    } else {
      const motion = `<animateMotion dur="${r2(dur * 1.15)}s" repeatCount="indefinite" path="${arcPath}"/>`;
      if (mode === "touch") {
        mover = `<g><circle cx="0" cy="0" r="8" fill="${p.highlight}" stroke="${p.ink}" stroke-width="${p.swThin}"/>${handGlyph(0, 3, 0.82, p, "", -14)}${motion}</g>`;
      } else if (mode === "mouse") {
        mover = `<g><circle cx="0" cy="0" r="7" fill="${p.highlight}" stroke="${p.ink}" stroke-width="${p.swThin}"/>${cursorGlyph(0, 2, 0.9, p, "")}${motion}</g>` +
          mouseBadge(24, 102, 0.72, p, false, dur * 1.15);
      } else if (mode === "keyboard") {
        mover = `<g><rect x="-12" y="-11" width="24" height="22" rx="6" fill="${p.highlight}" stroke="${p.ink}" stroke-width="${p.swThin}"/>` +
          chevron(-5, 0, "left", 3.5, p.ink, 2.5) + chevron(5, 0, "right", 3.5, p.ink, 2.5) + `${motion}</g>`;
      } else {
        mover = `<g><circle cx="0" cy="0" r="10" fill="${p.highlight}" stroke="${p.ink}" stroke-width="${p.sw}"/>${motion}</g>` +
          domeBase(24, 101, 10, p, 0);
      }
    }

    return startPad + endPad + baseArc + endArrow + midChevron + mover;
  }

  function renderHold(mode, p, isStatic, dur) {
    const cx = 60, cy = 58, r = 36;
    const circ = 2 * Math.PI * r; // ~226.19
    const track = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${p.surface2}" stroke-width="11"/>`;
    const ring = isStatic
      ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${p.accent}" stroke-width="11" stroke-linecap="round" ` +
        `stroke-dasharray="${r2(circ)}" stroke-dashoffset="${r2(circ * 0.2)}" transform="rotate(-90 ${cx} ${cy})"/>` +
        `<circle cx="${cx}" cy="${r2(cy - r)}" r="4.5" fill="${p.highlight}" stroke="${p.ink}" stroke-width="2"/>`
      : `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${p.accent}" stroke-width="11" stroke-linecap="round" ` +
        `stroke-dasharray="${r2(circ)}" stroke-dashoffset="${r2(circ)}" transform="rotate(-90 ${cx} ${cy})">` +
        `<animate attributeName="stroke-dashoffset" values="${r2(circ)};0;0" keyTimes="0;0.78;1" dur="${r2(dur * 1.45)}s" repeatCount="indefinite"/></circle>`;

    const coreFill = `<circle cx="${cx}" cy="${cy}" r="22" fill="${p.highlight}" stroke="${p.ink}" stroke-width="${p.sw}"/>`;
    if (mode === "touch") {
      const pulse = isStatic
        ? ""
        : `<animateTransform attributeName="transform" type="translate" additive="sum" values="0,0;0,3;0,3;0,0" keyTimes="0;0.15;0.8;1" dur="${r2(dur * 1.45)}s" repeatCount="indefinite"/>`;
      return track + ring + coreFill + handGlyph(cx + 1, cy - 2, 0.85, p, pulse, -14);
    }
    if (mode === "mouse") {
      return track + ring + coreFill + cursorGlyph(cx - 2, cy - 4, 0.9, p, "") +
        mouseBadge(96, 94, 0.86, p, isStatic, dur * 1.45);
    }
    if (mode === "keyboard") {
      const keyAnim = isStatic
        ? ""
        : `<animateTransform attributeName="transform" type="translate" values="0,0;0,4;0,4;0,0" keyTimes="0;0.15;0.8;1" dur="${r2(dur * 1.45)}s" repeatCount="indefinite"/>`;
      const ky = isStatic ? cy - 8 : cy - 11;
      return track + ring +
        `<rect x="${cx - 18}" y="${cy - 6}" width="36" height="22" rx="6" fill="${p.ink}"/>` +
        `<g><rect x="${cx - 18}" y="${ky}" width="36" height="21" rx="6" fill="${isStatic ? p.highlight : p.bg}" stroke="${p.ink}" stroke-width="${p.sw}"/>` +
        `<circle cx="${cx}" cy="${ky + 10.5}" r="4" fill="${p.accent}"/>${keyAnim}</g>`;
    }
    // switch
    return track + ring + domeBase(cx, cy + 1, 18, p, isStatic ? 3 : 0);
  }

  function renderDirectional(action, mode, p, isStatic, dur) {
    const isWasd = action === "wasd";
    const keys = [
      { x: 46, y: 24, dir: "up", ch: "W" },
      { x: 12, y: 58, dir: "left", ch: "A" },
      { x: 46, y: 58, dir: "down", ch: "S" },
      { x: 80, y: 58, dir: "right", ch: "D" }
    ];
    const rx = mode === "touch" ? 11 : 7;
    const w = 28, h = 26, depth = 5;
    const cycle = dur * 1.5;

    const frame = mode === "switch"
      ? `<rect x="6" y="16" width="108" height="78" rx="18" fill="${p.surface}" stroke="${p.accent}" stroke-width="${p.sw}" stroke-dasharray="${isStatic ? "8 5" : "none"}"/>`
      : "";

    const caps = keys.map((k, idx) => {
      const cx = k.x + w / 2;
      const cy = k.y + h / 2;
      const active = isStatic && idx === 0;
      const begin = r2((cycle / 4) * idx);
      const faceFill = active ? p.highlight : p.bg;
      const bounce = isStatic
        ? ""
        : `<animateTransform attributeName="transform" type="translate" values="0,0;0,4;0,0;0,0" keyTimes="0;0.1;0.24;1" dur="${r2(cycle)}s" begin="${begin}s" repeatCount="indefinite"/>`;
      const fillAnim = isStatic
        ? ""
        : `<animate attributeName="fill" values="${p.highlight};${p.highlight};${p.bg};${p.bg}" keyTimes="0;0.22;0.28;1" dur="${r2(cycle)}s" begin="${begin}s" repeatCount="indefinite"/>`;

      const icon = isWasd
        ? wasdGlyph(cx, cy - 1, k.ch, 6.2, p.ink, isStatic ? 3.2 : 2.6)
        : chevron(cx, cy - 1, k.dir, 6.5, p.ink, isStatic ? 3.6 : 3);

      const topY = active ? k.y + 3 : k.y;
      return `<g data-key="${k.dir}">` +
        `<rect x="${k.x}" y="${k.y + depth}" width="${w}" height="${h}" rx="${rx}" fill="${p.ink}"/>` +
        `<g><rect x="${k.x}" y="${topY}" width="${w}" height="${h}" rx="${rx}" fill="${faceFill}" stroke="${p.ink}" stroke-width="${p.swThin}">${fillAnim}</rect>` +
        `<g transform="translate(0 ${active ? 3 : 0})">${icon}</g>${bounce}</g></g>`;
    }).join("");

    let overlay = "";
    if (mode === "touch") overlay = handGlyph(98, 22, 0.72, p, "", 16);
    else if (mode === "mouse") overlay = cursorGlyph(68, 22, 0.85, p, "") + mouseBadge(100, 24, 0.72, p, isStatic, dur);
    else if (mode === "switch" && isStatic) overlay = `<rect x="42" y="20" width="36" height="38" rx="10" fill="none" stroke="${p.ink}" stroke-width="${p.sw}"/>`;

    return frame + caps + overlay;
  }

  function renderSpace(mode, p, isStatic, dur) {
    const x = 14, y = isStatic ? 59 : 55, w = 92, h = 34, depth = 9;
    const rx = mode === "touch" ? 16 : 9;
    const switchFrame = mode === "switch"
      ? `<rect x="6" y="45" width="108" height="58" rx="22" fill="${p.surface}" stroke="${p.accent}" stroke-width="${p.sw}" stroke-dasharray="${isStatic ? "8 5" : "none"}"/>`
      : "";

    const pressAnim = isStatic
      ? ""
      : `<animateTransform attributeName="transform" type="translate" values="0,0;0,7;0,0" dur="${r2(dur)}s" repeatCount="indefinite"/>`;
    const fillAnim = isStatic
      ? ""
      : `<animate attributeName="fill" values="${p.bg};${p.highlight};${p.bg}" dur="${r2(dur)}s" repeatCount="indefinite"/>`;
    const chevAnim = isStatic
      ? ""
      : `<animateTransform attributeName="transform" type="translate" values="0,0;0,7;0,0" dur="${r2(dur)}s" repeatCount="indefinite"/>`;

    const bar = switchFrame +
      `<rect x="${x}" y="${55 + depth}" width="${w}" height="${h}" rx="${rx}" fill="${p.ink}"/>` +
      `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${isStatic ? p.highlight : p.bg}" stroke="${p.ink}" stroke-width="${p.sw}">${fillAnim}</rect>` +
      `<path d="M38,${y + 15} L38,${y + 21} L82,${y + 21} L82,${y + 15}" fill="none" stroke="${p.ink}" stroke-width="${p.sw}" stroke-linecap="round" stroke-linejoin="round"/>` +
      `${pressAnim}</g>`;

    const arrows = isStatic
      ? chevron(60, 25, "down", 9, p.accent, p.sw) + chevron(60, 39, "down", 9, p.ink, p.sw)
      : `<g>${chevron(60, 30, "down", 10, p.accent, p.swBold)}${chevAnim}</g>`;

    let actor = "";
    if (mode === "touch") actor = handGlyph(84, 62, 0.85, p, "", -14);
    else if (mode === "mouse") actor = cursorGlyph(62, 64, 0.88, p, "") + mouseBadge(98, 28, 0.78, p, isStatic, dur);
    else if (mode === "switch" && !isStatic) {
      actor = `<rect x="6" y="45" width="108" height="58" rx="22" fill="none" stroke="${p.highlight}" stroke-width="4">` +
        `<animate attributeName="opacity" values="0.95;0.2;0.95" dur="${r2(dur)}s" repeatCount="indefinite"/></rect>`;
    }
    return bar + arrows + actor;
  }

  function renderSwitchTap(mode, p, isStatic, dur) {
    const cx = 60, cy = 60;
    const outerRing = isStatic
      ? `<circle cx="${cx}" cy="${cy}" r="45" fill="none" stroke="${p.accent}" stroke-width="${p.swBold}"/>` +
        `<circle cx="${cx}" cy="${cy}" r="53" fill="none" stroke="${p.ink}" stroke-width="${p.swThin}" stroke-dasharray="7 5"/>` +
        sparkTicks(cx, cy, 39, 50, p.ink, p.swThin)
      : `<circle cx="${cx}" cy="${cy}" r="36" fill="none" stroke="${p.highlight}" stroke-width="6">` +
        `<animate attributeName="r" values="36;56" dur="${r2(dur)}s" repeatCount="indefinite"/>` +
        `<animate attributeName="opacity" values="0.95;0" dur="${r2(dur)}s" repeatCount="indefinite"/></circle>` +
        `<circle cx="${cx}" cy="${cy}" r="38" fill="none" stroke="${p.accent}" stroke-width="4">` +
        `<animate attributeName="opacity" values="1;0.35;1" dur="${r2(dur)}s" repeatCount="indefinite"/></circle>`;

    const dome = isStatic
      ? domeBase(cx, cy, 27, p, 3)
      : `<g>${domeBase(cx, cy, 27, p, 0)}<animateTransform attributeName="transform" type="translate" values="0,0;0,4;0,0" dur="${r2(dur)}s" repeatCount="indefinite"/></g>`;

    let extra = "";
    if (mode === "touch") extra = handGlyph(cx + 12, cy - 8, 0.85, p, "", -14);
    else if (mode === "mouse") extra = cursorGlyph(cx + 4, cy + 2, 0.92, p, "") + mouseBadge(98, 94, 0.78, p, isStatic, dur);
    else if (mode === "keyboard") extra = keyBadge(94, 94, 0.92, p, isStatic, dur);

    return outerRing + dome + extra;
  }

  /* ---------- Public SVG generator ---------- */
  function svgFor(action, mode, opts) {
    const o = opts && typeof opts === "object" ? opts : {};
    const act = normAction(action) || "tap";
    const m = normMode(mode) || detectMode(o.env);
    const calm = typeof o.calm === "boolean" ? o.calm : isCalm();
    const reduce = typeof o.reduceMotion === "boolean" ? o.reduceMotion : isReduceMotion();
    const isStatic = Boolean(calm || reduce);
    const p = buildPalette(o, isStatic);
    const size = Math.round(safeNum(o.size, 96, 24, 512));
    const dur = safeNum(o.duration, 1.6, 0.4, 10);

    let inner = "";
    if (act === "tap") inner = renderTap(m, p, isStatic, dur);
    else if (act === "drag") inner = renderDrag(m, p, isStatic, dur);
    else if (act === "hold") inner = renderHold(m, p, isStatic, dur);
    else if (act === "arrows" || act === "wasd") inner = renderDirectional(act, m, p, isStatic, dur);
    else if (act === "space") inner = renderSpace(m, p, isStatic, dur);
    else inner = renderSwitchTap(m, p, isStatic, dur);

    const cls = safeClasses(o.className, [
      "sd-cue",
      `sd-cue-${act}`,
      `sd-cue-${m}`,
      isStatic ? "sd-cue-static" : "sd-cue-animated",
      calm ? "sd-cue-calm" : ""
    ].filter(Boolean));

    const label = typeof o.label === "string" && o.label.trim() ? o.label.trim() : "";
    const aria = label ? `role="img" aria-label="${escapeSvg(label)}"` : 'aria-hidden="true"';
    const titleEl = typeof o.title === "string" && o.title.trim() ? `<title>${escapeSvg(o.title.trim())}</title>` : "";

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="${size}" height="${size}" ` +
      `class="${cls}" data-action="${act}" data-mode="${m}" ` +
      `data-motion="${isStatic ? "static" : "animated"}" data-contrast="${isStatic ? "high" : "normal"}" ` +
      `data-calm="${calm ? "true" : "false"}" ${aria}>${titleEl}${inner}</svg>`;
  }

  SD.VisualCues = {
    ACTIONS,
    ALL_ACTIONS,
    MODES,
    detectMode,
    svgFor,
    setReduceMotion,
    isReduceMotion,
    setCalm,
    isCalm,
    dismissAfterSuccess,
    isDismissed,
    shouldShow,
    getDismissed,
    resetDismissed,
    escapeSvg
  };
})(window.SD);

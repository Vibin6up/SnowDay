/* Snow Day core: AAA Accessibility & Switch-Scan Director.
 * Coordinates topmost modal/overlay switch-scan occlusion, screen-reader live-region
 * coalescing & emoji stripping, colorblind-safe shape+pattern tokens, high-contrast
 * focus ring descriptors, and reduced-motion/dyslexia/large-print scale helpers.
 * Safe when loaded headless (no DOM / no window.matchMedia required).
 */
(function (SD) {
  "use strict";

  const DEDUP_MS = 400;
  const SCALE_MIN = 1;
  const SCALE_MAX = 1.5;

  const DEFAULT_PRIORITIES = Object.freeze({
    hud: 10,
    audioHub: 20,
    townCard: 30,
    townMap: 35,
    roamModal: 40,
    goalsModal: 40,
    yardSpotModal: 40,
    remediationModal: 45,
    results: 50,
    waitCard: 50,
    gsPicker: 55,
    qCard: 60,
    mathBoard: 70,
    settings: 75,
    accessModal: 78,
    audioMixer: 78,
    petNames: 80,
    acctScreen: 85,
    pinPad: 90,
    confirm: 95,
    eyesUp: 100
  });

  const COLORS = Object.freeze({
    red: Object.freeze({ hex: "#C62828", shape: "triangle", pattern: "diagonal-up", label: "Red Triangle" }),
    green: Object.freeze({ hex: "#2E7D32", shape: "circle", pattern: "dots", label: "Green Circle" }),
    blue: Object.freeze({ hex: "#1565C0", shape: "square", pattern: "solid", label: "Blue Square" }),
    yellow: Object.freeze({ hex: "#E6AB02", shape: "diamond", pattern: "horizontal", label: "Yellow Diamond" }),
    purple: Object.freeze({ hex: "#6A1B9A", shape: "star", pattern: "crosshatch", label: "Purple Star" }),
    orange: Object.freeze({ hex: "#E65100", shape: "hexagon", pattern: "vertical", label: "Orange Hexagon" }),
    pink: Object.freeze({ hex: "#C2185B", shape: "heart", pattern: "checker", label: "Pink Heart" }),
    teal: Object.freeze({ hex: "#00838F", shape: "pentagon", pattern: "diagonal-down", label: "Teal Pentagon" })
  });

  const LARGE_PRINT_SCALES = Object.freeze({
    normal: 1,
    large: 1.2,
    xlarge: 1.4
  });

  const FOCUS_HIGH_CONTRAST = Object.freeze({
    color: "#FFD400",
    outlineColor: "#000000",
    widthPx: 4,
    offsetPx: 3,
    style: "solid",
    doubleRing: true,
    css: "4px solid #FFD400",
    highContrast: true
  });

  const FOCUS_STANDARD = Object.freeze({
    color: "#1565C0",
    outlineColor: "#FFFFFF",
    widthPx: 3,
    offsetPx: 2,
    style: "solid",
    doubleRing: false,
    css: "3px solid #1565C0",
    highContrast: false
  });

  // Matches pictographic emojis, flags, skin tones, ZWJ/variation selectors, keycap combiner, and tag sequences
  // without touching ASCII digits, '#', or '*'.
  const EMOJI_RE = /(?:[\u{1F1E6}-\u{1F1FF}]{2}|[\u{1F3FB}-\u{1F3FF}]|[\u{E0020}-\u{E007F}]|\p{Extended_Pictographic}|[\u200D\u20E3\uFE0E\uFE0F])+/gu;

  const layers = new Map();
  let openSeq = 0;
  let scanLayerId = null;
  let scanIndex = -1;
  let currentEl = null;
  let lastAnnounce = null;
  let announceTimer = null;

  function normId(id) {
    if (id == null) return "";
    return String(id).trim().replace(/^#/, "");
  }

  function clamp(num, min, max) {
    const n = Number(num);
    if (!Number.isFinite(n)) return min;
    return Math.min(max, Math.max(min, n));
  }

  function getElById(id) {
    if (typeof document === "undefined" || typeof document.getElementById !== "function") return null;
    try {
      return document.getElementById(id);
    } catch (e) {
      return null;
    }
  }

  function clearFocusClass(el) {
    if (el && el.classList && typeof el.classList.remove === "function") {
      try { el.classList.remove("scan-focus"); } catch (e) {}
    }
  }

  function applyFocusClass(el) {
    if (el && el.classList && typeof el.classList.add === "function") {
      try { el.classList.add("scan-focus"); } catch (e) {}
    }
  }

  function isItemLive(item) {
    if (!item || typeof item !== "object") return false;
    if (item.disabled === true || item.hidden === true || item.isConnected === false) return false;
    if (typeof item.getAttribute === "function") {
      try {
        if (item.getAttribute("aria-hidden") === "true") return false;
      } catch (e) {}
    }
    if (typeof item.closest === "function") {
      try {
        if (item.closest("[hidden]")) return false;
      } catch (e) {}
    }
    if (item.nodeType === 1 && typeof getComputedStyle === "function") {
      try {
        const st = getComputedStyle(item);
        if (st && (st.display === "none" || st.visibility === "hidden")) return false;
      } catch (e) {}
    }
    return true;
  }

  function getLiveItems(layer) {
    if (!layer || typeof layer.getItems !== "function") return [];
    let raw;
    try {
      raw = layer.getItems();
    } catch (e) {
      return [];
    }
    if (!raw || typeof raw[Symbol.iterator] !== "function") return [];
    return Array.from(raw).filter(isItemLive);
  }

  function findTopEntry() {
    let best = null;
    for (const entry of layers.values()) {
      if (!entry.open) continue;
      if (
        !best ||
        entry.priority > best.priority ||
        (entry.priority === best.priority && entry.order > best.order)
      ) {
        best = entry;
      }
    }
    return best;
  }

  function syncScanLayer() {
    const top = findTopEntry();
    const nextId = top ? top.id : null;
    if (nextId !== scanLayerId) {
      clearFocusClass(currentEl);
      currentEl = null;
      scanIndex = -1;
      scanLayerId = nextId;
    }
    return top;
  }

  function snapshotLayer(entry) {
    if (!entry) return null;
    return {
      id: entry.id,
      priority: entry.priority,
      open: entry.open,
      onClose: entry.onClose
    };
  }

  function stripEmoji(text) {
    if (text == null) return "";
    return String(text)
      .replace(EMOJI_RE, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function registerLayer(id, priority, getItems, onClose) {
    const key = normId(id);
    if (!key) return null;
    const prio = Number.isFinite(Number(priority))
      ? Number(priority)
      : (Object.prototype.hasOwnProperty.call(DEFAULT_PRIORITIES, key) ? DEFAULT_PRIORITIES[key] : 0);
    const existing = layers.get(key);
    const entry = {
      id: key,
      priority: prio,
      getItems: typeof getItems === "function" ? getItems : () => [],
      onClose: typeof onClose === "function" ? onClose : null,
      open: existing ? existing.open : false,
      order: existing ? existing.order : 0
    };
    layers.set(key, entry);
    syncScanLayer();
    return snapshotLayer(entry);
  }

  function setLayerOpen(id, yes) {
    const key = normId(id);
    const entry = layers.get(key);
    if (!entry) return null;
    const nextOpen = !!yes;
    if (nextOpen) {
      entry.order = ++openSeq;
    }
    entry.open = nextOpen;
    const top = syncScanLayer();
    return snapshotLayer(top);
  }

  function topLayer() {
    return snapshotLayer(findTopEntry());
  }

  function closeTop() {
    const top = findTopEntry();
    if (!top) return null;
    const closedId = top.id;
    top.open = false;
    syncScanLayer();
    if (typeof top.onClose === "function") {
      try { top.onClose(closedId); } catch (e) {}
    }
    return closedId;
  }

  function stepScan(dir) {
    const top = syncScanLayer();
    if (!top) return null;
    const items = getLiveItems(top);
    if (!items.length) {
      clearFocusClass(currentEl);
      currentEl = null;
      scanIndex = -1;
      return null;
    }
    const step = dir < 0 ? -1 : 1;
    let nextIdx;
    if (scanIndex < 0 || scanIndex >= items.length) {
      nextIdx = step < 0 ? items.length - 1 : 0;
    } else {
      nextIdx = (scanIndex + step + items.length) % items.length;
    }
    clearFocusClass(currentEl);
    scanIndex = nextIdx;
    currentEl = items[scanIndex];
    applyFocusClass(currentEl);
    return {
      id: top.id,
      priority: top.priority,
      index: scanIndex,
      item: currentEl,
      total: items.length
    };
  }

  function activateScan() {
    const top = syncScanLayer();
    if (!top || !currentEl || scanIndex < 0) return null;
    const items = getLiveItems(top);
    if (!items.length || !items.includes(currentEl)) {
      clearFocusClass(currentEl);
      currentEl = null;
      scanIndex = -1;
      return null;
    }
    const target = currentEl;
    let activated = false;
    if (typeof target.click === "function") {
      target.click();
      activated = true;
    } else if (typeof target.onActivate === "function") {
      target.onActivate(target);
      activated = true;
    }
    return {
      id: top.id,
      index: scanIndex,
      item: target,
      activated
    };
  }

  function writeLiveRegion(text, prio) {
    const el = prio === "assertive" ? (getElById("srLiveAssertive") || getElById("srLive")) : getElById("srLive");
    if (!el) return;
    if (typeof el.setAttribute === "function") {
      try { el.setAttribute("aria-live", prio); } catch (e) {}
    }
    if (announceTimer !== null) {
      clearTimeout(announceTimer);
      announceTimer = null;
    }
    if (el.textContent === text) {
      el.textContent = "";
      if (typeof setTimeout === "function") {
        announceTimer = setTimeout(() => {
          announceTimer = null;
          el.textContent = text;
        }, 25);
      } else {
        el.textContent = text;
      }
    } else {
      el.textContent = text;
    }
  }

  function announce(text, priority) {
    const prio = String(priority || "").toLowerCase() === "assertive" ? "assertive" : "polite";
    const cleaned = stripEmoji(text);
    if (!cleaned) {
      return { sent: false, reason: "empty", text: "", priority: prio };
    }
    const now = Date.now();
    const key = cleaned.toLowerCase();
    if (lastAnnounce && now - lastAnnounce.at < DEDUP_MS) {
      if (key === lastAnnounce.key) {
        if (!(prio === "assertive" && lastAnnounce.priority === "polite")) {
          return { sent: false, reason: "duplicate", text: cleaned, priority: prio };
        }
      } else if (lastAnnounce.priority === "assertive" && prio === "polite") {
        return { sent: false, reason: "suppressed_by_assertive", text: cleaned, priority: prio };
      }
    }
    lastAnnounce = { text: cleaned, key, priority: prio, at: now };
    writeLiveRegion(cleaned, prio);
    return { sent: true, text: cleaned, priority: prio, at: now };
  }

  function colorToken(name) {
    if (name == null) return null;
    const key = String(name).trim().toLowerCase();
    return Object.prototype.hasOwnProperty.call(COLORS, key) ? COLORS[key] : null;
  }

  function accessProfile() {
    if (SD.Access && typeof SD.Access.current === "function") {
      try {
        const cur = SD.Access.current();
        if (cur && typeof cur === "object") return cur;
      } catch (e) {}
    }
    return {};
  }

  function focusRing(opts) {
    let hc;
    if (opts && typeof opts.highContrast === "boolean") {
      hc = opts.highContrast;
    } else if (SD.Access && typeof SD.Access.is === "function") {
      try { hc = !!SD.Access.is("highContrast"); } catch (e) { hc = false; }
    } else {
      hc = false;
    }
    return hc ? FOCUS_HIGH_CONTRAST : FOCUS_STANDARD;
  }

  function reducedMotion(prefs) {
    if (prefs && typeof prefs.reducedMotion === "boolean") return prefs.reducedMotion;
    if (prefs && typeof prefs.reduceMotion === "boolean") return prefs.reduceMotion;
    if (prefs && typeof prefs.sensoryCalm === "boolean" && prefs.sensoryCalm) return true;
    if (SD.Access && typeof SD.Access.is === "function") {
      try { if (SD.Access.is("sensoryCalm")) return true; } catch (e) {}
    }
    if (SD.E && SD.E.reduceMotion) return true;
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      try {
        const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
        return !!(mq && mq.matches);
      } catch (e) {}
    }
    return false;
  }

  function textScale(prefs) {
    const src = prefs && typeof prefs === "object" ? prefs : accessProfile();
    const rawLp = src.largePrint === true ? "large" : String(src.largePrint || "normal").toLowerCase();
    const largePrint = Object.prototype.hasOwnProperty.call(LARGE_PRINT_SCALES, rawLp) ? rawLp : "normal";
    const dyslexia = !!src.dyslexia;
    const base = src.scale != null && Number.isFinite(Number(src.scale))
      ? Number(src.scale)
      : LARGE_PRINT_SCALES[largePrint];
    const scale = Math.round(clamp(base + (dyslexia && src.scale == null ? 0.05 : 0), SCALE_MIN, SCALE_MAX) * 100) / 100;
    return Object.freeze({
      scale,
      largePrint,
      dyslexia,
      lineHeight: dyslexia ? 1.65 : (largePrint !== "normal" ? 1.5 : 1.4),
      letterSpacingEm: dyslexia ? 0.06 : 0,
      wordSpacingEm: dyslexia ? 0.12 : 0
    });
  }

  function reset() {
    clearFocusClass(currentEl);
    layers.clear();
    openSeq = 0;
    scanLayerId = null;
    scanIndex = -1;
    currentEl = null;
    lastAnnounce = null;
    if (announceTimer !== null) {
      clearTimeout(announceTimer);
      announceTimer = null;
    }
  }

  SD.A11yDirector = {
    DEDUP_MS,
    DEFAULT_PRIORITIES,
    COLORS,
    registerLayer,
    setLayerOpen,
    topLayer,
    closeTop,
    stepScan,
    activateScan,
    announce,
    stripEmoji,
    colorToken,
    focusRing,
    reducedMotion,
    textScale,
    reset
  };
})(typeof window !== "undefined" ? (window.SD = window.SD || {}) : (globalThis.SD = globalThis.SD || {}));

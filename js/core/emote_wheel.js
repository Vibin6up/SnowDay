/* Snow Day core: closed 13-emote radial/grid picker (window.SD.EmoteWheel).
   Matches binary wire protocol emote indices 0..12 (js/net/proto.js) and SD.Kid.EMOTE_LIST.
   Strictly cheerful winter emotes, zero free text, zero bullying/negative emotes.
   Anti-spam limits match MP-80: 1 per 1.5s globally; 3x same emote in a row starts a 5s quiet rest on that emote
   while still allowing a polite local preview with calm, non-shaming copy. */
(function (root) {
  "use strict";

  const SD = root.SD || (root.SD = {});

  const RATE_LIMIT_MS = 1500;
  const REPEAT_LIMIT = 3;
  const REPEAT_REST_MS = 5000;
  const MIN_TARGET_PX = 44;
  const DEFAULT_COLS = 4;
  const MAX_SWITCH_COLS = 5;
  const STYLE_ID = "sd-emote-wheel-style";

  const EMOTE_DEFS = [
    { index: 0, id: "wave", label: "Wave", icon: "\uD83D\uDC4B" },
    { index: 1, id: "cheer", label: "Cheer", icon: "\uD83D\uDE4C" },
    { index: 2, id: "clap", label: "Clap", icon: "\uD83D\uDC4F" },
    { index: 3, id: "dance", label: "Dance", icon: "\uD83D\uDC83" },
    { index: 4, id: "thumbsup", label: "Thumbs up", icon: "\uD83D\uDC4D" },
    { index: 5, id: "hop", label: "Hop", icon: "\uD83D\uDC07" },
    { index: 6, id: "snowangel", label: "Snow angel", icon: "\u2744\uFE0F" },
    { index: 7, id: "backflip", label: "Backflip", icon: "\uD83E\uDD38" },
    { index: 8, id: "juggle", label: "Snowball juggle", icon: "\uD83E\uDD39" },
    { index: 9, id: "waddle", label: "Penguin waddle", icon: "\uD83D\uDC27" },
    { index: 10, id: "robot", label: "Robot", icon: "\uD83E\uDD16" },
    { index: 11, id: "spin", label: "Sparkle spin", icon: "\u2728" },
    { index: 12, id: "frostcomet", label: "Frost Comet", icon: "\u2604\uFE0F" }
  ];

  const EMOTES = Object.freeze(EMOTE_DEFS.map((e) => Object.freeze({
    index: e.index,
    id: e.id,
    name: e.label,
    label: e.label,
    icon: e.icon,
    ariaLabel: e.label
  })));

  const BY_ID = new Map();
  for (let i = 0; i < EMOTES.length; i++) {
    BY_ID.set(EMOTES[i].id, EMOTES[i]);
  }

  const MOTION_SNAPPY = Object.freeze({
    reduceMotion: false,
    durationMs: 220,
    easing: "cubic-bezier(0.22, 1.38, 0.36, 1)",
    bounceScale: 1.08,
    useTransformAnim: true
  });

  const MOTION_REDUCED = Object.freeze({
    reduceMotion: true,
    durationMs: 0,
    easing: "linear",
    bounceScale: 1,
    useTransformAnim: false
  });

  const NOTICE_GLOBAL_WAIT = "Ready soon!";
  const NOTICE_REPEAT_REST = "Ready soon!";

  const CSS = `
.sd-ew{
  position:fixed;inset:0;z-index:60;display:grid;place-items:center;padding:16px;
  background:rgba(20,38,74,.38);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);
  --ew-ink:var(--ink,#1d2b4f);
  --ew-ink-2:var(--ink-2,#4a5b85);
  --ew-snow:var(--snow,#f7fbff);
  --ew-ice:var(--ice,#dff1ff);
  --ew-sun:var(--sun,#ffcf4a);
  --ew-green:var(--green,#2f8a57);
  --ew-display:var(--display,"SDDigits","Fredoka","Andika",sans-serif);
  --ew-hi:var(--hi,inset 0 3px 0 rgba(255,255,255,.75));
  --ew-radius:clamp(118px,26vw,152px);
}
.sd-ew[hidden]{display:none !important;}
.sd-ew-dialog{
  position:relative;display:flex;flex-direction:column;align-items:center;gap:12px;
  width:min(420px,100%);max-height:calc(100vh - 24px);overflow-y:auto;padding:16px;
  border:3px solid var(--ew-ink);border-radius:28px;
  background:linear-gradient(180deg,#ffffff 0%,#eef7ff 65%,#dceeff 100%);
  box-shadow:0 16px 32px rgba(22,40,92,.28),0 6px 0 var(--ew-ink),var(--ew-hi);
  color:var(--ew-ink);font-family:var(--ew-display);
  transform:scale(1);opacity:1;
  transition:transform 220ms cubic-bezier(0.22,1.38,0.36,1),opacity 160ms ease-out;
}
.sd-ew-head{
  width:100%;display:flex;align-items:center;justify-content:space-between;gap:8px;
}
.sd-ew-title{
  margin:0;font:700 clamp(20px,3vw,26px)/1.1 var(--ew-display);color:var(--ew-ink);
}
.sd-ew-close{
  flex:none;min-width:44px;min-height:44px;width:44px;height:44px;padding:0;
  border:3px solid var(--ew-ink);border-radius:999px;
  background:var(--ew-snow);color:var(--ew-ink);
  box-shadow:0 3px 0 var(--ew-ink),var(--ew-hi);
  font:700 22px/1 var(--ew-display);cursor:pointer;
  transition:transform 140ms cubic-bezier(0.22,1.38,0.36,1),background-color 140ms ease;
}
.sd-ew-close:hover{transform:scale(1.06);}
.sd-ew-close:active{transform:translateY(2px) scale(0.95);box-shadow:0 1px 0 var(--ew-ink);}
.sd-ew-close:focus-visible{outline:3px solid #1d2b4f;outline-offset:2px;box-shadow:0 0 0 6px #ffcf4a,0 3px 0 var(--ew-ink);}
.sd-ew-stage{
  position:relative;width:calc(var(--ew-radius) * 2 + 76px);height:calc(var(--ew-radius) * 2 + 76px);
  max-width:100%;display:grid;place-items:center;
}
.sd-ew-ring{
  position:absolute;inset:24px;border-radius:50%;
  border:3px dashed rgba(29,43,79,.16);
  background:radial-gradient(circle,rgba(255,255,255,.9) 0%,rgba(223,241,255,.55) 68%,rgba(191,224,247,.18) 100%);
  pointer-events:none;
}
.sd-ew-center{
  position:relative;z-index:2;width:142px;height:142px;min-height:142px;padding:12px;
  box-sizing:border-box;
  border:3px solid var(--ew-ink);border-radius:50%;
  background:linear-gradient(180deg,#ffffff,#e6f4ff);
  box-shadow:0 5px 0 rgba(29,43,79,.14),var(--ew-hi);
  color:var(--ew-ink);font-family:var(--ew-display);
  display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:3px;
  pointer-events:auto;cursor:pointer;user-select:none;touch-action:manipulation;
  transform:scale(1);
  transition:transform 140ms cubic-bezier(0.22,1.38,0.36,1),background-color 140ms ease,box-shadow 140ms ease;
}
.sd-ew-center:hover{background:linear-gradient(180deg,#fff9dc,#ffe994);transform:scale(1.04);}
.sd-ew-center:active{transform:scale(0.95);box-shadow:0 2px 0 rgba(29,43,79,.18);}
.sd-ew-center:focus-visible{outline:3px solid #1d2b4f;outline-offset:2px;box-shadow:0 0 0 6px #ffcf4a,0 5px 0 rgba(29,43,79,.14);}
.sd-ew-center[data-locked="true"]{
  border-style:dashed;
  background:linear-gradient(180deg,#e4ecf6 0%,#d3e0f0 100%);
  opacity:.86;
  cursor:default;
}
.sd-ew-center[data-locked="true"]:hover{background:linear-gradient(180deg,#e4ecf6 0%,#d3e0f0 100%);transform:scale(1);}
.sd-ew-center-icon{font-size:34px;line-height:1.1;pointer-events:none;}
.sd-ew-center-label{font:700 16px/1.15 var(--ew-display);max-width:100%;color:var(--ew-ink);overflow-wrap:break-word;word-break:normal;pointer-events:none;}
.sd-ew-list{position:absolute;inset:0;z-index:3;pointer-events:none;}
.sd-ew-item{
  position:absolute;
  left:calc(50% + var(--ew-radius) * var(--ew-x, 0));
  top:calc(50% + var(--ew-radius) * var(--ew-y, -1));
  margin:-26px 0 0 -26px;
  z-index:3;box-sizing:border-box;
  min-width:52px;min-height:52px;width:52px;height:52px;padding:4px;
  border:3px solid var(--ew-ink);border-radius:50%;
  background:linear-gradient(180deg,#ffffff 0%,#f0f8ff 70%,#dbeeff 100%);
  box-shadow:0 4px 0 var(--ew-ink),var(--ew-hi);
  color:var(--ew-ink);font:700 24px/1 var(--ew-display);
  display:inline-flex;align-items:center;justify-content:center;flex-direction:column;gap:2px;
  cursor:pointer;user-select:none;touch-action:manipulation;pointer-events:auto;
  transform:scale(1);
  transition:transform 140ms cubic-bezier(0.22,1.38,0.36,1),opacity 160ms ease,box-shadow 140ms ease,background-color 140ms ease;
}
.sd-ew-item-icon,.sd-ew-item-label{pointer-events:none;}
.sd-ew-item-label{display:none;font:700 12px/1.05 var(--ew-display);text-align:center;}
.sd-ew-item:hover,.sd-ew-item[data-active="true"]{
  z-index:4;
  background:linear-gradient(180deg,#fff3b8 0%,#ffdf6b 100%);
  transform:scale(1.1);
}
.sd-ew-item:active{
  transform:scale(0.92);
  box-shadow:0 1px 0 var(--ew-ink);
}
.sd-ew-item:focus-visible{outline:3px solid #1d2b4f;outline-offset:2px;box-shadow:0 0 0 6px #ffcf4a,0 4px 0 var(--ew-ink);z-index:5;}
.sd-ew-item[data-locked="true"]{
  opacity:.95;
  background:linear-gradient(180deg,#cdddf2 0%,#b4cae8 100%);
  border-style:dashed;
}
.sd-ew-item[data-locked="true"] .sd-ew-item-icon{
  filter:drop-shadow(0 1px 2px rgba(29,43,79,.36));
}
.sd-ew-item[data-locked="true"]::before{
  content:"\\1F512";position:absolute;right:-5px;bottom:-5px;
  width:20px;height:20px;border-radius:50%;
  background:var(--ew-snow);border:2px solid var(--ew-ink);
  font-size:10px;line-height:16px;text-align:center;
  pointer-events:none;
}
.sd-ew-item[data-resting="true"],.sd-ew-item[data-cooldown="true"]{
  opacity:.78;
  background:linear-gradient(180deg,#eef5fc 0%,#d7e7f5 100%);
  border-style:dashed;
}
.sd-ew-item[data-resting="true"]::after,.sd-ew-item[data-cooldown="true"]::after{
  content:"";position:absolute;inset:-5px;border-radius:inherit;pointer-events:none;
  background:conic-gradient(var(--ew-sun) var(--ew-refill,0%),rgba(74,91,133,.24) var(--ew-refill,0%) 100%);
  -webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 4px),#000 calc(100% - 3px));
  mask:radial-gradient(farthest-side,transparent calc(100% - 4px),#000 calc(100% - 3px));
}
.sd-ew-status{
  width:100%;min-height:22px;margin:0;padding:4px 10px;
  border-radius:14px;background:rgba(255,255,255,.72);
  color:var(--ew-ink-2);font:600 13px/1.25 var(--ew-display);text-align:center;
}
.sd-ew[data-layout="grid"] .sd-ew-dialog{width:min(520px,100%);}
.sd-ew[data-layout="grid"] .sd-ew-stage{width:100%;height:auto;display:block;}
.sd-ew[data-layout="grid"] .sd-ew-ring,.sd-ew[data-layout="grid"] .sd-ew-center{display:none;}
.sd-ew[data-layout="grid"] .sd-ew-list{
  position:static;display:grid;grid-template-columns:repeat(var(--ew-cols,4),minmax(0,1fr));grid-auto-rows:1fr;gap:10px;width:100%;pointer-events:auto;
}
.sd-ew[data-layout="grid"] .sd-ew-item:nth-child(13):last-child{
  grid-column:2 / span 2;
}
.sd-ew[data-layout="grid"] .sd-ew-item{
  position:relative;left:auto;top:auto;margin:0;width:100%;min-width:48px;min-height:58px;height:auto;padding:8px 4px;
  border-radius:18px;transform:scale(1);
}
.sd-ew[data-layout="grid"] .sd-ew-item[data-locked="true"]::before{
  top:-6px;bottom:auto;right:-6px;
}
.sd-ew[data-layout="grid"] .sd-ew-item-label{display:block;}
.sd-ew[data-layout="grid"] .sd-ew-item:hover,.sd-ew[data-layout="grid"] .sd-ew-item[data-active="true"]{transform:scale(1.04);}
.sd-ew[data-layout="grid"] .sd-ew-item:active{transform:translateY(2px) scale(0.96);}
@media (max-width:460px),(max-height:480px){
  .sd-ew-dialog{width:min(520px,100%);padding:12px;}
  .sd-ew-stage{width:100%;height:auto;display:block;}
  .sd-ew-ring,.sd-ew-center{display:none;}
  .sd-ew-list{position:static;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));grid-auto-rows:1fr;gap:8px;width:100%;pointer-events:auto;}
  .sd-ew-item:nth-child(13):last-child{grid-column:2 / span 2;}
  .sd-ew-item{
    position:relative;left:auto;top:auto;margin:0;width:100%;min-width:44px;min-height:52px;height:auto;padding:6px 2px;
    border-radius:16px;transform:scale(1);
  }
  .sd-ew-item[data-locked="true"]::before{
    top:-6px;bottom:auto;right:-6px;
  }
  .sd-ew-item-label{display:block;font-size:11px;}
  .sd-ew-item:hover,.sd-ew-item[data-active="true"]{transform:scale(1.03);}
  .sd-ew-item:active{transform:translateY(2px) scale(0.97);}
}
.sd-ew[data-reduce-motion="true"] .sd-ew-dialog,
.sd-ew[data-reduce-motion="true"] .sd-ew-close,
.sd-ew[data-reduce-motion="true"] .sd-ew-center,
.sd-ew[data-reduce-motion="true"] .sd-ew-item,
.sd-ew[data-calm="true"] .sd-ew-dialog,
.sd-ew[data-calm="true"] .sd-ew-close,
.sd-ew[data-calm="true"] .sd-ew-center,
.sd-ew[data-calm="true"] .sd-ew-item{
  transition:none !important;animation:none !important;
}
.sd-ew[data-reduce-motion="true"] .sd-ew-item:hover,
.sd-ew[data-reduce-motion="true"] .sd-ew-item[data-active="true"],
.sd-ew[data-reduce-motion="true"] .sd-ew-item:active,
.sd-ew[data-reduce-motion="true"] .sd-ew-center:hover,
.sd-ew[data-reduce-motion="true"] .sd-ew-center:active,
.sd-ew[data-reduce-motion="true"] .sd-ew-close:hover,
.sd-ew[data-reduce-motion="true"] .sd-ew-close:active,
.sd-ew[data-calm="true"] .sd-ew-item:hover,
.sd-ew[data-calm="true"] .sd-ew-item[data-active="true"],
.sd-ew[data-calm="true"] .sd-ew-item:active,
.sd-ew[data-calm="true"] .sd-ew-center:hover,
.sd-ew[data-calm="true"] .sd-ew-center:active,
.sd-ew[data-calm="true"] .sd-ew-close:hover,
.sd-ew[data-calm="true"] .sd-ew-close:active{
  transform:none;
}
@media (prefers-reduced-motion:reduce){
  .sd-ew-dialog,.sd-ew-close,.sd-ew-center,.sd-ew-item{transition:none !important;animation:none !important;}
}
`;

  function resolveEmote(id) {
    if (typeof id === "number") {
      if (Number.isInteger(id) && id >= 0 && id < EMOTES.length) return EMOTES[id];
      return null;
    }
    if (typeof id === "string") {
      return BY_ID.get(id) || null;
    }
    return null;
  }

  function normalizeNow(nowMs) {
    if (nowMs === undefined) return Date.now();
    if (typeof nowMs !== "number" || !Number.isFinite(nowMs)) return null;
    return nowMs;
  }

  function detectCalm() {
    if (SD.save && SD.save.settings && SD.save.settings.calmMode) return true;
    return !!(SD.Access && typeof SD.Access.is === "function" && SD.Access.is("sensoryCalm"));
  }

  function detectSwitchMode() {
    return !!(SD.Access && typeof SD.Access.is === "function" && SD.Access.is("switchScan"));
  }

  function detectReduceMotion() {
    if (SD.E && SD.E.reduceMotion) return true;
    if (detectCalm()) return true;
    if (root && typeof root.matchMedia === "function") {
      try {
        return !!root.matchMedia("(prefers-reduced-motion: reduce)").matches;
      } catch (_err) {
        return false;
      }
    }
    return false;
  }

  function getMotionProfile(reduceMotion) {
    return reduceMotion ? MOTION_REDUCED : MOTION_SNAPPY;
  }

  function clampIndex(idx) {
    if (!Number.isInteger(idx)) return 0;
    if (idx < 0) return 0;
    if (idx >= EMOTES.length) return EMOTES.length - 1;
    return idx;
  }

  function wrapIndex(idx) {
    const n = EMOTES.length;
    return ((idx % n) + n) % n;
  }

  function formatRestLabel(baseLabel, check) {
    if (check.reason === "repeat_rest") {
      const secs = Math.max(1, Math.ceil(check.retryAfterMs / 1000));
      return baseLabel + ", ready in " + secs + (secs === 1 ? " second" : " seconds");
    }
    if (check.reason === "rate_limit") {
      return baseLabel + ", ready soon";
    }
    return baseLabel;
  }

  /** Create an isolated anti-spam cooldown tracker matching MP-80 limits. */
  function createLimiter() {
    let lastSendMs = -Infinity;
    let lastEmoteIndex = -1;
    let repeatCount = 0;
    const restUntil = new Float64Array(EMOTES.length);

    function check(id, nowMs) {
      const emote = resolveEmote(id);
      const t = normalizeNow(nowMs);
      if (!emote || t === null) {
        return {
          allowed: false,
          index: -1,
          id: null,
          reason: emote ? "invalid_time" : "invalid_emote",
          retryAfterMs: 0,
          globalWaitMs: 0,
          emoteWaitMs: 0,
          restUntilMs: 0,
          localPreview: false,
          notice: ""
        };
      }

      const globalWaitMs = lastSendMs === -Infinity ? 0 : Math.max(0, RATE_LIMIT_MS - (t - lastSendMs));
      const emoteRestEnd = restUntil[emote.index];
      const emoteWaitMs = emoteRestEnd > t ? emoteRestEnd - t : 0;

      if (emoteWaitMs > 0) {
        return {
          allowed: false,
          index: emote.index,
          id: emote.id,
          reason: "repeat_rest",
          retryAfterMs: Math.max(emoteWaitMs, globalWaitMs),
          globalWaitMs,
          emoteWaitMs,
          restUntilMs: emoteRestEnd,
          localPreview: true,
          notice: NOTICE_REPEAT_REST
        };
      }

      if (globalWaitMs > 0) {
        return {
          allowed: false,
          index: emote.index,
          id: emote.id,
          reason: "rate_limit",
          retryAfterMs: globalWaitMs,
          globalWaitMs,
          emoteWaitMs: 0,
          restUntilMs: 0,
          localPreview: true,
          notice: NOTICE_GLOBAL_WAIT
        };
      }

      return {
        allowed: true,
        index: emote.index,
        id: emote.id,
        reason: null,
        retryAfterMs: 0,
        globalWaitMs: 0,
        emoteWaitMs: 0,
        restUntilMs: 0,
        localPreview: true,
        notice: ""
      };
    }

    function canSend(id, nowMs) {
      return check(id, nowMs).allowed;
    }

    function recordSend(id, nowMs) {
      const t = normalizeNow(nowMs);
      const status = check(id, t);
      if (!status.allowed) return false;

      lastSendMs = t;
      if (lastEmoteIndex === status.index) {
        repeatCount += 1;
      } else {
        lastEmoteIndex = status.index;
        repeatCount = 1;
      }

      if (repeatCount >= REPEAT_LIMIT) {
        restUntil[status.index] = t + REPEAT_REST_MS;
        repeatCount = 0;
        lastEmoteIndex = -1;
      }
      return true;
    }

    function reset() {
      lastSendMs = -Infinity;
      lastEmoteIndex = -1;
      repeatCount = 0;
      restUntil.fill(0);
    }

    return { canSend, checkSend: check, recordSend, reset };
  }

  const defaultLimiter = createLimiter();

  /** Check whether an emote (index 0..12 or closed id) can be sent now. */
  function canSend(id, nowMs) {
    return defaultLimiter.canSend(id, nowMs);
  }

  /** Record a sent emote if valid and off cooldown; returns true when recorded. */
  function recordSend(id, nowMs) {
    return defaultLimiter.recordSend(id, nowMs);
  }

  /** Detailed cooldown and polite preview state for an emote. */
  function checkSend(id, nowMs) {
    return defaultLimiter.checkSend(id, nowMs);
  }

  /** Reset module-level cooldown state. */
  function resetCooldown() {
    defaultLimiter.reset();
  }

  /** Headless keyboard/switch/touch state machine for the 13-emote wheel. */
  function createUIState(opts) {
    const cfg = opts && typeof opts === "object" ? opts : {};
    const limiter = cfg.limiter && typeof cfg.limiter.checkSend === "function" && typeof cfg.limiter.recordSend === "function"
      ? cfg.limiter
      : createLimiter();
    const clock = typeof cfg.now === "function" ? cfg.now : () => Date.now();
    const baseCols = Number.isInteger(cfg.cols) && cfg.cols > 0 ? cfg.cols : DEFAULT_COLS;
    const baseLayout = cfg.layout === "grid" ? "grid" : "radial";
    const closeOnSelect = !!cfg.closeOnSelect;
    const isLockedFn = typeof cfg.isLocked === "function" ? cfg.isLocked : null;
    const lockedNoticeCfg = cfg.lockedNotice;

    function isEmoteLocked(emote) {
      if (!isLockedFn || !emote) return false;
      try { return !!isLockedFn(emote); } catch (_err) { return false; }
    }

    function getLockedNotice(emote) {
      if (typeof lockedNoticeCfg === "function") {
        try {
          const msg = lockedNoticeCfg(emote);
          if (msg) return String(msg);
        } catch (_err) {}
      } else if (typeof lockedNoticeCfg === "string" && lockedNoticeCfg) {
        return lockedNoticeCfg;
      }
      return "Unlock in Timber Lodge!";
    }

    let isOpen = !!cfg.open;
    let activeIndex = Number.isInteger(cfg.initialIndex) ? clampIndex(cfg.initialIndex) : 0;
    let returnFocus = null;
    let reduceMotionOverride = typeof cfg.reduceMotion === "boolean" ? cfg.reduceMotion : null;
    let calmOverride = typeof cfg.calm === "boolean" ? cfg.calm : null;
    let lastNotice = "";
    let lastSent = null;
    let previewEmote = null;
    let previewAtMs = -1;

    function isCalm() {
      return calmOverride !== null ? calmOverride : detectCalm();
    }

    function isReduceMotion() {
      return reduceMotionOverride !== null ? reduceMotionOverride : detectReduceMotion();
    }

    function isMotionReduced() {
      return !!(isReduceMotion() || isCalm());
    }

    function effectiveLayout() {
      return detectSwitchMode() ? "grid" : baseLayout;
    }

    function effectiveCols() {
      return detectSwitchMode() ? Math.min(baseCols, MAX_SWITCH_COLS) : baseCols;
    }

    function now() {
      return clock();
    }

    function snapshot() {
      const t = now();
      const calm = isCalm();
      const reduced = isMotionReduced();
      const cooldowns = EMOTES.map((e) => {
        const c = limiter.checkSend(e.index, t);
        return Object.freeze({
          index: e.index,
          id: e.id,
          canSend: c.allowed,
          resting: c.reason === "repeat_rest",
          globalCooldown: c.reason === "rate_limit",
          retryAfterMs: c.retryAfterMs,
          restUntilMs: c.restUntilMs
        });
      });
      return Object.freeze({
        open: isOpen,
        layout: effectiveLayout(),
        cols: effectiveCols(),
        activeIndex,
        focusedId: EMOTES[activeIndex].id,
        returnFocus,
        reduceMotion: reduced,
        calm,
        motionProfile: getMotionProfile(reduced),
        lastNotice,
        lastSent,
        previewEmote,
        previewAtMs,
        cooldowns: Object.freeze(cooldowns)
      });
    }

    function open(triggerEl) {
      if (triggerEl !== undefined) {
        returnFocus = triggerEl;
      }
      isOpen = true;
      lastNotice = "";
      if (typeof cfg.onOpen === "function") cfg.onOpen();
      return snapshot();
    }

    function close(reason) {
      const closeReason = typeof reason === "string" && reason ? reason : "api";
      const restoreFocusTo = returnFocus;
      const wasOpen = isOpen;
      isOpen = false;
      returnFocus = null;
      if (wasOpen && typeof cfg.onClose === "function") cfg.onClose(closeReason, restoreFocusTo);
      return {
        closed: wasOpen,
        reason: closeReason,
        restoreFocusTo,
        state: snapshot()
      };
    }

    function toggle(triggerEl) {
      if (isOpen) return close("toggle");
      return { opened: true, state: open(triggerEl) };
    }

    function focusIndex(idx) {
      activeIndex = wrapIndex(idx);
      return activeIndex;
    }

    function moveFocus(delta) {
      if (!Number.isInteger(delta)) return activeIndex;
      activeIndex = wrapIndex(activeIndex + delta);
      return activeIndex;
    }

    function stepScan() {
      activeIndex = wrapIndex(activeIndex + 1);
      return activeIndex;
    }

    function select(idOrIndex, nowMs) {
      const target = idOrIndex === undefined ? activeIndex : idOrIndex;
      const emote = resolveEmote(target);
      const t = normalizeNow(nowMs === undefined ? now() : nowMs);
      if (!emote || t === null) {
        return {
          ok: false,
          sent: false,
          localPreview: false,
          reason: emote ? "invalid_time" : "invalid_emote",
          retryAfterMs: 0,
          restUntilMs: 0,
          notice: ""
        };
      }

      activeIndex = emote.index;
      if (isEmoteLocked(emote)) {
        const lockMsg = getLockedNotice(emote);
        lastNotice = lockMsg;
        const lockedResult = {
          ok: true,
          index: emote.index,
          id: emote.id,
          label: emote.label,
          icon: emote.icon,
          emote,
          allowed: false,
          locked: true,
          sent: false,
          localPreview: false,
          reason: "locked",
          retryAfterMs: 0,
          restUntilMs: 0,
          notice: lockMsg
        };
        if (typeof cfg.onSelect === "function") cfg.onSelect(lockedResult);
        return lockedResult;
      }
      const pre = limiter.checkSend(emote.index, t);
      const sent = pre.allowed ? limiter.recordSend(emote.index, t) : false;
      const post = sent ? limiter.checkSend(emote.index, t) : pre;
      const justRested = sent && post.reason === "repeat_rest";
      const notice = sent
        ? (justRested ? emote.label + "! " + NOTICE_REPEAT_REST : emote.label + "!")
        : pre.notice;

      previewEmote = emote;
      previewAtMs = t;
      lastNotice = notice;
      if (sent) lastSent = { index: emote.index, id: emote.id, atMs: t };

      const result = {
        ok: true,
        index: emote.index,
        id: emote.id,
        label: emote.label,
        icon: emote.icon,
        emote,
        allowed: sent,
        locked: false,
        sent,
        localPreview: true,
        reason: sent ? (justRested ? "repeat_rest_started" : null) : pre.reason,
        retryAfterMs: sent ? (justRested ? post.emoteWaitMs : RATE_LIMIT_MS) : pre.retryAfterMs,
        restUntilMs: post.restUntilMs || pre.restUntilMs || 0,
        notice
      };

      if (sent && typeof cfg.onSend === "function") cfg.onSend(emote.index, emote, result);
      if (typeof cfg.onPreview === "function") cfg.onPreview(emote.index, emote, result);
      if (typeof cfg.onSelect === "function") cfg.onSelect(result);
      if (closeOnSelect && isOpen) close("select");

      return result;
    }

    function handleKey(keyOrEvent, keyOpts) {
      const ev = typeof keyOrEvent === "string"
        ? Object.assign({ key: keyOrEvent }, keyOpts || {})
        : (keyOrEvent || {});
      if (!isOpen || ev.ctrlKey || ev.metaKey || ev.altKey) {
        return { handled: false, action: null, preventDefault: false, activeIndex };
      }

      const key = ev.key;
      const curLayout = (keyOpts && keyOpts.layout) || effectiveLayout();
      const curCols = effectiveCols();
      let handled = false;
      let action = null;
      let extra = null;

      if (key === "Escape") {
        handled = true;
        action = "close";
        extra = close("escape");
      } else if (key === "Tab") {
        handled = true;
        action = "move";
        moveFocus(ev.shiftKey ? -1 : 1);
      } else if (key === "ArrowRight") {
        handled = true;
        action = "move";
        moveFocus(1);
      } else if (key === "ArrowLeft") {
        handled = true;
        action = "move";
        moveFocus(-1);
      } else if (key === "ArrowDown") {
        handled = true;
        action = "move";
        if (curLayout === "grid") {
          activeIndex = clampIndex(activeIndex + curCols);
        } else {
          moveFocus(1);
        }
      } else if (key === "ArrowUp") {
        handled = true;
        action = "move";
        if (curLayout === "grid") {
          activeIndex = clampIndex(activeIndex - curCols);
        } else {
          moveFocus(-1);
        }
      } else if (key === "Home") {
        handled = true;
        action = "move";
        activeIndex = 0;
      } else if (key === "End") {
        handled = true;
        action = "move";
        activeIndex = EMOTES.length - 1;
      } else if (key === "Enter" || key === " " || key === "Spacebar") {
        handled = true;
        action = "select";
        extra = select(activeIndex, ev.nowMs);
      }

      if (handled && typeof ev.preventDefault === "function") ev.preventDefault();
      if (handled && typeof ev.stopPropagation === "function") ev.stopPropagation();

      return Object.assign({
        handled,
        action,
        preventDefault: handled,
        activeIndex,
        focusedId: EMOTES[activeIndex].id
      }, extra || {});
    }

    function setReduceMotion(flag) {
      reduceMotionOverride = !!flag;
      return getMotionProfile(isMotionReduced());
    }

    function setCalm(flag) {
      calmOverride = !!flag;
      return getMotionProfile(isMotionReduced());
    }

    function getEmoteState(id, nowMs) {
      const emote = resolveEmote(id);
      if (!emote) return null;
      const t = normalizeNow(nowMs === undefined ? now() : nowMs);
      const locked = isEmoteLocked(emote);
      if (locked) {
        const lockMsg = getLockedNotice(emote);
        return {
          index: emote.index,
          id: emote.id,
          label: emote.label,
          icon: emote.icon,
          locked: true,
          canSend: false,
          resting: false,
          globalCooldown: false,
          refill: 0,
          retryAfterMs: 0,
          restUntilMs: 0,
          notice: lockMsg,
          ariaLabel: emote.label + ", " + lockMsg.replace(/!+$/, "").toLowerCase()
        };
      }
      const check = limiter.checkSend(emote.index, t);
      const resting = check.reason === "repeat_rest";
      const globalCooldown = check.reason === "rate_limit";
      let refill = 0;
      if (resting) {
        refill = Math.max(0, Math.min(1, 1 - check.retryAfterMs / REPEAT_REST_MS));
      } else if (globalCooldown) {
        refill = Math.max(0, Math.min(1, 1 - check.retryAfterMs / RATE_LIMIT_MS));
      }
      return {
        index: emote.index,
        id: emote.id,
        label: emote.label,
        icon: emote.icon,
        locked: false,
        canSend: check.allowed,
        resting,
        globalCooldown,
        refill,
        retryAfterMs: check.retryAfterMs,
        restUntilMs: check.restUntilMs,
        notice: check.notice,
        ariaLabel: formatRestLabel(emote.label, check)
      };
    }

    return {
      open,
      close,
      toggle,
      focusIndex,
      moveFocus,
      stepScan,
      select,
      handleKey,
      setReduceMotion,
      setCalm,
      getMotionProfile: () => getMotionProfile(isMotionReduced()),
      isCalm,
      getEmoteState,
      getState: snapshot,
      resetCooldown: () => limiter.reset(),
      isOpen: () => isOpen
    };
  }

  function ensureStyle(doc) {
    if (!doc || !doc.head || typeof doc.createElement !== "function") return;
    if (typeof doc.getElementById === "function" && doc.getElementById(STYLE_ID)) return;
    const st = doc.createElement("style");
    st.id = STYLE_ID;
    st.textContent = CSS;
    doc.head.appendChild(st);
  }

  /** Mount the accessible closed 13-emote radial/grid picker into container. */
  function mount(container, opts) {
    if (!container || typeof container.appendChild !== "function") {
      throw new Error("SD.EmoteWheel.mount requires a DOM container");
    }
    const cfg = opts && typeof opts === "object" ? opts : {};
    const doc = container.ownerDocument || root.document;
    ensureStyle(doc);

    const layout = cfg.layout === "grid" ? "grid" : "radial";
    let tickTimer = null;
    let destroyed = false;

    const el = doc.createElement("div");
    el.className = "sd-ew";
    el.setAttribute("data-layout", layout);
    el.hidden = true;

    const dialog = doc.createElement("div");
    dialog.className = "sd-ew-dialog";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-label", "Choose a friendly emote");

    const head = doc.createElement("div");
    head.className = "sd-ew-head";

    const title = doc.createElement("h2");
    title.className = "sd-ew-title";
    title.textContent = "Emotes";

    const closeBtn = doc.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "sd-ew-close";
    closeBtn.setAttribute("aria-label", "Close emotes");
    closeBtn.textContent = "\u00D7";

    head.appendChild(title);
    head.appendChild(closeBtn);

    const stage = doc.createElement("div");
    stage.className = "sd-ew-stage";

    const ring = doc.createElement("div");
    ring.className = "sd-ew-ring";
    ring.setAttribute("aria-hidden", "true");

    const center = doc.createElement("button");
    center.type = "button";
    center.className = "sd-ew-center";
    center.setAttribute("tabindex", "-1");
    center.setAttribute("aria-label", "Play " + EMOTES[0].label);

    const centerIcon = doc.createElement("span");
    centerIcon.className = "sd-ew-center-icon";
    centerIcon.textContent = EMOTES[0].icon;

    const centerLabel = doc.createElement("span");
    centerLabel.className = "sd-ew-center-label";
    centerLabel.textContent = EMOTES[0].label;

    center.appendChild(centerIcon);
    center.appendChild(centerLabel);

    const list = doc.createElement("div");
    list.className = "sd-ew-list";
    list.setAttribute("role", "group");
    list.setAttribute("aria-label", "Cheerful winter emotes");

    const buttons = [];
    for (let i = 0; i < EMOTES.length; i++) {
      const emote = EMOTES[i];
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "sd-ew-item";
      btn.setAttribute("data-emote-index", String(emote.index));
      btn.setAttribute("data-emote-id", emote.id);
      btn.setAttribute("aria-label", emote.ariaLabel);
      btn.setAttribute("tabindex", i === 0 ? "0" : "-1");
      if (btn.style && typeof btn.style.setProperty === "function") {
        const angleDeg = (i * 360) / EMOTES.length;
        const rad = ((angleDeg - 90) * Math.PI) / 180;
        btn.style.setProperty("--ew-angle", angleDeg.toFixed(3) + "deg");
        btn.style.setProperty("--ew-x", Math.cos(rad).toFixed(6));
        btn.style.setProperty("--ew-y", Math.sin(rad).toFixed(6));
      }

      const iconEl = doc.createElement("span");
      iconEl.className = "sd-ew-item-icon";
      iconEl.setAttribute("aria-hidden", "true");
      iconEl.textContent = emote.icon;

      const labelEl = doc.createElement("span");
      labelEl.className = "sd-ew-item-label";
      labelEl.textContent = emote.label;

      btn.appendChild(iconEl);
      btn.appendChild(labelEl);
      list.appendChild(btn);
      buttons.push(btn);
    }

    const status = doc.createElement("p");
    status.className = "sd-ew-status";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    status.setAttribute("aria-atomic", "true");
    status.textContent = "";

    stage.appendChild(ring);
    stage.appendChild(center);
    stage.appendChild(list);

    dialog.appendChild(head);
    dialog.appendChild(stage);
    dialog.appendChild(status);
    el.appendChild(dialog);
    container.appendChild(el);

    const ui = createUIState(Object.assign({}, cfg, {
      layout,
      onOpen() {
        syncMotion();
        el.hidden = false;
        el.setAttribute("data-open", "true");
        refresh();
        focusActive();
        startScan();
        scheduleTick();
        if (typeof cfg.onOpen === "function") cfg.onOpen();
      },
      onClose(reason, restoreFocusTo) {
        stopTick();
        stopScan();
        el.hidden = true;
        el.setAttribute("data-open", "false");
        if (restoreFocusTo && restoreFocusTo.isConnected !== false && typeof restoreFocusTo.focus === "function") {
          restoreFocusTo.focus({ preventScroll: true });
        }
        if (typeof cfg.onClose === "function") cfg.onClose(reason, restoreFocusTo);
      },
      onSelect(result) {
        refresh();
        scheduleTick();
        if (typeof cfg.onSelect === "function") cfg.onSelect(result);
      }
    }));

    function syncMotion() {
      const st = ui.getState();
      el.setAttribute("data-reduce-motion", String(st.reduceMotion));
      el.setAttribute("data-calm", String(st.calm));
      el.setAttribute("data-layout", st.layout);
      if (list.style && typeof list.style.setProperty === "function") {
        list.style.setProperty("--ew-cols", String(st.cols));
      }
    }

    function focusActive() {
      const st = ui.getState();
      const btn = buttons[st.activeIndex];
      if (btn && typeof btn.focus === "function") {
        btn.focus({ preventScroll: true });
      }
    }

    function refresh() {
      const st = ui.getState();
      syncMotion();
      const focused = EMOTES[st.activeIndex];
      const focusedInfo = ui.getEmoteState(st.activeIndex);
      centerIcon.textContent = focused.icon;
      centerLabel.textContent = focused.label + (focusedInfo && focusedInfo.locked ? " \uD83D\uDD12" : "");
      center.setAttribute("aria-label", (focusedInfo && focusedInfo.locked) ? focusedInfo.ariaLabel : ("Play " + focused.label));
      center.setAttribute("data-locked", String(!!(focusedInfo && focusedInfo.locked)));
      const lockedMsg = (focusedInfo && focusedInfo.locked) ? (focusedInfo.notice || st.lastNotice || "") : "";
      status.textContent = lockedMsg || st.lastNotice || "Tap an emote!";

      for (let i = 0; i < buttons.length; i++) {
        const btn = buttons[i];
        const info = ui.getEmoteState(i);
        const active = i === st.activeIndex;
        const refillPct = (!info.locked && (info.resting || info.globalCooldown)) ? Math.round(info.refill * 100) : 0;
        btn.setAttribute("tabindex", active ? "0" : "-1");
        btn.setAttribute("data-active", String(active));
        btn.setAttribute("data-locked", String(!!info.locked));
        btn.setAttribute("data-resting", String(info.resting));
        btn.setAttribute("data-cooldown", String(info.globalCooldown));
        btn.setAttribute("data-refill", String(refillPct));
        btn.setAttribute("aria-label", info.ariaLabel);
        if (btn.style && typeof btn.style.setProperty === "function") {
          btn.style.setProperty("--ew-refill", refillPct + "%");
        }
      }
    }

    function stopTick() {
      if (tickTimer !== null && typeof clearTimeout === "function") {
        clearTimeout(tickTimer);
      }
      tickTimer = null;
    }

    function scheduleTick() {
      stopTick();
      if (destroyed || !ui.isOpen() || typeof setTimeout !== "function") return;
      const st = ui.getState();
      let minWait = 0;
      for (let i = 0; i < st.cooldowns.length; i++) {
        const c = st.cooldowns[i];
        if (c.retryAfterMs > 0 && (minWait === 0 || c.retryAfterMs < minWait)) {
          minWait = c.retryAfterMs;
        }
      }
      if (minWait > 0) {
        tickTimer = setTimeout(() => {
          tickTimer = null;
          if (!destroyed && ui.isOpen()) {
            refresh();
            scheduleTick();
          }
        }, Math.min(250, Math.max(50, minWait)));
      }
    }

    function startScan() {
      const Acc = SD.Access;
      if (!Acc || typeof Acc.is !== "function" || !Acc.is("switchScan") || typeof Acc.startScan !== "function") return;
      Acc.startScan(buttons.concat([closeBtn]), (target) => {
        if (target && typeof target.click === "function") target.click();
      });
    }

    function stopScan() {
      const Acc = SD.Access;
      if (Acc && typeof Acc.stopScan === "function") Acc.stopScan();
    }

    const onCloseClick = () => { ui.close("button"); };
    const onCenterClick = () => {
      ui.select(ui.getState().activeIndex);
      if (ui.isOpen()) focusActive();
    };
    const onBackdropClick = (e) => {
      if (e && e.target === el) ui.close("backdrop");
    };
    const onItemClick = (i) => () => {
      ui.select(i);
      if (ui.isOpen()) focusActive();
    };
    const onItemFocus = (i) => () => {
      ui.focusIndex(i);
      refresh();
    };
    const onItemPointerEnter = (i) => () => {
      if (!ui.isOpen()) return;
      ui.focusIndex(i);
      refresh();
    };
    const onKeyDown = (e) => {
      if (!ui.isOpen() || !e) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target === closeBtn && (e.key === "Enter" || e.key === " " || e.key === "Spacebar")) {
        if (typeof e.stopPropagation === "function") e.stopPropagation();
        return;
      }
      const res = ui.handleKey(e);
      if (res.action === "move") {
        refresh();
        focusActive();
      } else if (res.action === "select") {
        refresh();
        scheduleTick();
      }
      if (typeof e.stopPropagation === "function") e.stopPropagation();
    };

    const itemClicks = [];
    const itemFocuses = [];
    const itemEnters = [];
    closeBtn.addEventListener("click", onCloseClick);
    center.addEventListener("click", onCenterClick);
    el.addEventListener("click", onBackdropClick);
    dialog.addEventListener("keydown", onKeyDown, true);
    for (let i = 0; i < buttons.length; i++) {
      const clickFn = onItemClick(i);
      const focusFn = onItemFocus(i);
      const enterFn = onItemPointerEnter(i);
      itemClicks.push(clickFn);
      itemFocuses.push(focusFn);
      itemEnters.push(enterFn);
      buttons[i].addEventListener("click", clickFn);
      buttons[i].addEventListener("focus", focusFn);
      buttons[i].addEventListener("pointerenter", enterFn);
    }

    syncMotion();
    el.setAttribute("data-open", String(ui.isOpen()));
    if (ui.isOpen()) {
      el.hidden = false;
      refresh();
      scheduleTick();
    }

    function open(triggerEl) {
      const fallback = triggerEl === undefined && doc ? doc.activeElement : triggerEl;
      return ui.open(fallback);
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      stopTick();
      stopScan();
      closeBtn.removeEventListener("click", onCloseClick);
      center.removeEventListener("click", onCenterClick);
      el.removeEventListener("click", onBackdropClick);
      dialog.removeEventListener("keydown", onKeyDown, true);
      for (let i = 0; i < buttons.length; i++) {
        buttons[i].removeEventListener("click", itemClicks[i]);
        buttons[i].removeEventListener("focus", itemFocuses[i]);
        buttons[i].removeEventListener("pointerenter", itemEnters[i]);
      }
      if (typeof el.remove === "function") {
        el.remove();
      } else if (el.parentNode && typeof el.parentNode.removeChild === "function") {
        el.parentNode.removeChild(el);
      }
    }

    return {
      el,
      state: ui,
      open,
      close: (reason) => ui.close(reason),
      toggle: (triggerEl) => ui.toggle(triggerEl === undefined && doc ? doc.activeElement : triggerEl),
      select: (idOrIndex, nowMs) => ui.select(idOrIndex, nowMs),
      refresh,
      setReduceMotion(flag) {
        const p = ui.setReduceMotion(flag);
        syncMotion();
        return p;
      },
      setCalm(flag) {
        const p = ui.setCalm(flag);
        syncMotion();
        return p;
      },
      destroy
    };
  }

  SD.EmoteWheel = Object.freeze({
    EMOTES,
    RATE_LIMIT_MS,
    REPEAT_LIMIT,
    REPEAT_REST_MS,
    MIN_TARGET_PX,
    MAX_SWITCH_COLS,
    canSend,
    recordSend,
    checkSend,
    resetCooldown,
    createLimiter,
    createUIState,
    mount
  });
})(typeof window !== "undefined" ? window : globalThis);

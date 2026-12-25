/* Snow Day core: Joyous Celebration & Medal Overlay (SD.Celebrate).
   - Single reused DOM overlay (no stacking, no WebGL context, zero per-frame JS loops).
   - CSS-transform/opacity-only medal-flip & radiant-burst animations (zero layout reflow).
   - Defers cleanly whenever #qCard (or SD.Q) is open so celebrations sit outside questions.
   - Full accessibility: role="status", aria-live="polite", >=44px close button,
     Escape/Enter/Space/switch-scan dismissal, focus restoration, optional SD.A.say hook.
   - Strict setReduceMotion(bool) / setCalm(bool) downgrade flip/burst to calm soft fade. */
(function (SD) {
  "use strict";

  const OVERLAY_ID = "sdCelebrate";
  const STYLE_ID = "sdCelebrateStyle";
  const MAX_QUEUE = 12;
  const RAY_COUNT = 12;
  const SPARK_COUNT = 8;
  const DEFAULT_MS = 4200;
  const CALM_MS = 4800;
  const MIN_MS = 1200;
  const MAX_MS = 12000;
  const DEFERRAL_POLL_MS = 250;
  const SWITCH_SCAN_MIN_MS = 7000;

  const KIND_DEFAULTS = {
    goal: { title: "Goal Unlocked!", icon: "🏆", tier: "gold" },
    badge: { title: "Badge Earned!", icon: "🏅", tier: "gold" },
    reward: { title: "Secret Reward!", icon: "👑", tier: "aurora" },
    streak: { title: "Hot Streak!", icon: "🔥", tier: "gold" },
    milestone: { title: "Snow Star Moment!", icon: "🌟", tier: "silver" }
  };

  const VALID_TIERS = { gold: true, silver: true, aurora: true, bronze: true };

  /* Pre-allocated animation descriptors (zero allocations on show / mode checks). */
  const DESC_PROPS_JOYOUS = Object.freeze(["transform", "opacity"]);
  const DESC_PROPS_CALM = Object.freeze(["opacity"]);

  function makeDesc(mode, tier) {
    const calm = mode === "calm";
    return Object.freeze({
      mode: calm ? "calm" : "joyous",
      tier,
      medalFlip: !calm,
      radiantBurst: !calm,
      softFade: calm,
      rayCount: calm ? 0 : RAY_COUNT,
      sparkCount: calm ? 0 : SPARK_COUNT,
      flipTurns: calm ? 0 : 1,
      burstScale: calm ? 1 : 1.35,
      durationMs: calm ? 240 : 680,
      animationProperties: calm ? DESC_PROPS_CALM : DESC_PROPS_JOYOUS,
      layoutReflow: false
    });
  }

  const DESCRIPTORS = {
    joyous: {
      gold: makeDesc("joyous", "gold"),
      silver: makeDesc("joyous", "silver"),
      aurora: makeDesc("joyous", "aurora"),
      bronze: makeDesc("joyous", "bronze")
    },
    calm: {
      gold: makeDesc("calm", "gold"),
      silver: makeDesc("calm", "silver"),
      aurora: makeDesc("calm", "aurora"),
      bronze: makeDesc("calm", "bronze")
    }
  };

  /* CSS uses strictly transform and opacity inside @keyframes (zero layout reflow). */
  const STYLE_CSS = [
    ".sd-cel-root{position:fixed;inset:0 0 auto 0;z-index:56;display:flex;justify-content:center;padding:calc(env(safe-area-inset-top,0px) + 14px) 16px 0;pointer-events:none;}",
    ".sd-cel-root[hidden]{display:none !important;}",
    ".sd-cel-card{position:relative;display:flex;align-items:center;gap:14px;min-width:min(280px,calc(100vw - 32px));max-width:min(520px,calc(100vw - 32px));padding:14px 14px 14px 16px;border-radius:26px;border:3px solid #1d2b4f;background:linear-gradient(155deg,#fffdf4 0%,#eef7ff 58%,#e7f1ff 100%);color:#1d2b4f;box-shadow:0 12px 30px rgba(20,34,74,.24),inset 0 2px 0 rgba(255,255,255,.92);pointer-events:auto;will-change:transform,opacity;animation:sdCelIn .46s cubic-bezier(.22,1.25,.38,1) both;}",
    ".sd-cel-card[data-tier='aurora']{background:linear-gradient(145deg,#fffdf8 0%,#e9fbff 52%,#f1ebff 100%);border-color:#264078;}",
    ".sd-cel-card[data-tier='silver']{background:linear-gradient(145deg,#ffffff 0%,#f0f6fc 60%,#e6eef9 100%);}",
    ".sd-cel-card[data-tier='bronze']{background:linear-gradient(145deg,#fffaf2 0%,#fff1de 60%,#f8e6ce 100%);}",
    ".sd-cel-stage{position:relative;flex:none;width:68px;height:68px;display:flex;align-items:center;justify-content:center;perspective:600px;}",
    ".sd-cel-burst{position:absolute;inset:0;pointer-events:none;will-change:transform,opacity;animation:sdCelBurst .9s ease-out both;}",
    ".sd-cel-burst[hidden],.sd-cel-sparks[hidden]{display:none !important;}",
    ".sd-cel-ray{position:absolute;left:50%;top:50%;width:4px;height:18px;margin-left:-2px;margin-top:-9px;border-radius:99px;background:linear-gradient(180deg,#ffd154,#ff9f2e);opacity:0;will-change:transform,opacity;animation:sdCelRay .85s ease-out both;}",
    ".sd-cel-card[data-tier='aurora'] .sd-cel-ray{background:linear-gradient(180deg,#5ce1e6,#8f7bff);}",
    ".sd-cel-card[data-tier='silver'] .sd-cel-ray{background:linear-gradient(180deg,#90c9ff,#ffffff);}",
    ".sd-cel-card[data-tier='bronze'] .sd-cel-ray{background:linear-gradient(180deg,#f5b971,#e08b43);}",
    ".sd-cel-sparks{position:absolute;inset:0;pointer-events:none;}",
    ".sd-cel-spark{position:absolute;left:50%;top:50%;width:7px;height:7px;margin-left:-3.5px;margin-top:-3.5px;border-radius:99px;background:#ffb422;opacity:0;will-change:transform,opacity;animation:sdCelSpark .95s ease-out both;}",
    ".sd-cel-card[data-tier='aurora'] .sd-cel-spark{background:#66d9ff;}",
    ".sd-cel-medal{position:relative;width:56px;height:56px;border-radius:999px;border:3px solid #1d2b4f;display:flex;align-items:center;justify-content:center;font-size:30px;line-height:1;background:radial-gradient(circle at 32% 28%,#fff6c2 0%,#ffd24a 52%,#f0a31a 100%);box-shadow:inset 0 2px 4px rgba(255,255,255,.78),0 4px 10px rgba(29,43,79,.22);transform-style:preserve-3d;will-change:transform,opacity;animation:sdCelFlip .68s cubic-bezier(.22,1.2,.36,1) both;}",
    ".sd-cel-card[data-tier='aurora'] .sd-cel-medal{background:radial-gradient(circle at 30% 26%,#ffffff 0%,#7ce9ff 48%,#8a7dff 100%);}",
    ".sd-cel-card[data-tier='silver'] .sd-cel-medal{background:radial-gradient(circle at 32% 28%,#ffffff 0%,#dcebfa 52%,#9bb8d6 100%);}",
    ".sd-cel-card[data-tier='bronze'] .sd-cel-medal{background:radial-gradient(circle at 32% 28%,#fff0d6 0%,#e5a663 55%,#b87333 100%);}",
    ".sd-cel-copy{flex:1 1 auto;min-width:0;}",
    ".sd-cel-kicker{font:800 12px/1.2 var(--read,system-ui,sans-serif);letter-spacing:.06em;text-transform:uppercase;color:#3d5d99;margin:0 0 2px;}",
    ".sd-cel-title{margin:0;font:900 clamp(18px,2.5vw,23px)/1.18 var(--display,system-ui,sans-serif);color:#1d2b4f;overflow-wrap:break-word;}",
    ".sd-cel-sub{margin:3px 0 0;font:700 clamp(14px,1.9vw,16px)/1.3 var(--read,system-ui,sans-serif);color:#334a78;overflow-wrap:break-word;}",
    ".sd-cel-sub[hidden]{display:none;}",
    ".sd-cel-close{flex:none;display:inline-flex;align-items:center;justify-content:center;min-width:44px;min-height:44px;width:44px;height:44px;padding:0;border-radius:999px;border:2px solid #1d2b4f;background:#ffffff;color:#1d2b4f;font:900 24px/1 system-ui,sans-serif;cursor:pointer;box-shadow:0 3px 0 rgba(29,43,79,.22);transition:transform 120ms ease,opacity 120ms ease;}",
    ".sd-cel-close:hover{transform:scale(1.06);}",
    ".sd-cel-close:active{transform:scale(0.95);}",
    ".sd-cel-close:focus-visible,.sd-cel-close.scan-focus{outline:4px solid #ffb422;outline-offset:3px;}",
    "body.a11y-contrast .sd-cel-card{border-width:4px;background:#ffffff;color:#0e172a;}",
    "body.a11y-contrast .sd-cel-title,body.a11y-contrast .sd-cel-sub,body.a11y-contrast .sd-cel-kicker{color:#0e172a;}",
    ".sd-cel-root.is-calm .sd-cel-card,body.a11y-calm .sd-cel-root .sd-cel-card{will-change:opacity;animation:sdCelFade .24s ease both;}",
    ".sd-cel-root.is-calm .sd-cel-medal,body.a11y-calm .sd-cel-root .sd-cel-medal{animation:none;transform:none;}",
    ".sd-cel-root.is-calm .sd-cel-burst,.sd-cel-root.is-calm .sd-cel-sparks,body.a11y-calm .sd-cel-root .sd-cel-burst,body.a11y-calm .sd-cel-root .sd-cel-sparks{display:none;animation:none;}",
    ".sd-cel-root.is-calm .sd-cel-ray,.sd-cel-root.is-calm .sd-cel-spark{animation:none;opacity:0;}",
    ".sd-cel-root.is-calm .sd-cel-close:hover,.sd-cel-root.is-calm .sd-cel-close:active{transform:none;}",
    "@media (prefers-reduced-motion: reduce){",
    ".sd-cel-root .sd-cel-card{will-change:opacity;animation:sdCelFade .24s ease both;}",
    ".sd-cel-root .sd-cel-medal{animation:none;transform:none;}",
    ".sd-cel-root .sd-cel-burst,.sd-cel-root .sd-cel-sparks{display:none;animation:none;}",
    ".sd-cel-root .sd-cel-close:hover,.sd-cel-root .sd-cel-close:active{transform:none;}",
    "}",
    "@keyframes sdCelIn{0%{opacity:0;transform:translate3d(0,-18px,0) scale(.92);}65%{opacity:1;transform:translate3d(0,3px,0) scale(1.02);}100%{opacity:1;transform:translate3d(0,0,0) scale(1);}}",
    "@keyframes sdCelFade{0%{opacity:0;}100%{opacity:1;}}",
    "@keyframes sdCelFlip{0%{opacity:0;transform:rotateY(-180deg) scale(.72);}55%{opacity:1;transform:rotateY(18deg) scale(1.1);}100%{opacity:1;transform:rotateY(0deg) scale(1);}}",
    "@keyframes sdCelBurst{0%{opacity:0;transform:scale(.6);}35%{opacity:1;transform:scale(1.05);}100%{opacity:0;transform:scale(1.35);}}",
    "@keyframes sdCelRay{0%{opacity:0;transform:rotate(var(--sd-ang,0deg)) translateY(-16px) scaleY(.4);}28%{opacity:.95;transform:rotate(var(--sd-ang,0deg)) translateY(-30px) scaleY(1.15);}100%{opacity:0;transform:rotate(var(--sd-ang,0deg)) translateY(-44px) scaleY(.55);}}",
    "@keyframes sdCelSpark{0%{opacity:0;transform:rotate(var(--sd-ang,0deg)) translateY(-12px) scale(.4);}35%{opacity:1;transform:rotate(var(--sd-ang,0deg)) translateY(-34px) scale(1.05);}100%{opacity:0;transform:rotate(var(--sd-ang,0deg)) translateY(-48px) scale(.2);}}"
  ].join("\n");

  /* ---------- Module state ---------- */
  const queue = [];
  let current = null;
  let seq = 0;
  let explicitReduceMotion = null;
  let explicitCalm = null;
  let customQuestionCheck = null;
  let autoTimer = null;
  let deferTimer = null;
  let qObserver = null;
  let observedQCard = null;
  let keyListening = false;
  let stopScanFn = null;
  let prevFocus = null;
  let unsubAccess = null;
  let lastAccessCalm = null;
  let dom = null;

  /* ---------- Safe environment helpers ---------- */
  function hasDoc() {
    return typeof document !== "undefined" && document !== null && typeof document.createElement === "function";
  }

  function getEl(id) {
    if (typeof document === "undefined" || !document || typeof document.getElementById !== "function") return null;
    try { return document.getElementById(id); } catch (_) { return null; }
  }

  function cleanText(val, fallback) {
    if (val == null) return fallback || "";
    const s = String(val).replace(/\s+/g, " ").trim();
    return s || (fallback || "");
  }

  function clampMs(val, fallback) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    if (n <= 0) return 0;
    return Math.min(MAX_MS, Math.max(MIN_MS, Math.round(n)));
  }

  function isReduceMotionActive() {
    if (explicitReduceMotion !== null) return explicitReduceMotion;
    if (SD.E && SD.E.reduceMotion) return true;
    try {
      if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
        const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
        if (mq && mq.matches) return true;
      }
    } catch (_) {}
    return false;
  }

  function isCalmActive() {
    if (explicitCalm !== null) return explicitCalm;
    try {
      if (SD.Access && typeof SD.Access.is === "function" && SD.Access.is("sensoryCalm")) return true;
    } catch (_) {}
    try {
      if (typeof document !== "undefined" && document.body && document.body.classList && document.body.classList.contains("a11y-calm")) {
        return true;
      }
    } catch (_) {}
    return false;
  }

  function isCalmMode() {
    return !!(isReduceMotionActive() || isCalmActive());
  }

  function descriptorFor(tier) {
    const modeKey = isCalmMode() ? "calm" : "joyous";
    const tierKey = VALID_TIERS[tier] ? tier : "gold";
    return DESCRIPTORS[modeKey][tierKey];
  }

  function isQuestionOpen() {
    if (typeof customQuestionCheck === "function") {
      try { if (customQuestionCheck()) return true; } catch (_) {}
    }
    const qCard = getEl("qCard");
    if (qCard) {
      const hasOpenClass = !!(qCard.classList && typeof qCard.classList.contains === "function" && qCard.classList.contains("open"));
      const isHidden = !!qCard.hidden || (typeof qCard.getAttribute === "function" && qCard.getAttribute("aria-hidden") === "true");
      if (hasOpenClass && !isHidden) return true;
    }
    try {
      if (SD.Q && typeof SD.Q.isOpen === "function" && SD.Q.isOpen()) return true;
    } catch (_) {}
    return false;
  }

  function isTextInput(el) {
    if (!el) return false;
    if (el.isContentEditable) return true;
    const tag = el.tagName ? String(el.tagName).toLowerCase() : "";
    if (tag === "input" || tag === "textarea" || tag === "select") return true;
    try {
      if (typeof el.closest === "function" && el.closest("input,textarea,select")) return true;
    } catch (_) {}
    return false;
  }

  function isInsideOverlay(el) {
    if (!el || !dom || !dom.root) return false;
    if (el === dom.root || el === dom.closeBtn) return true;
    try {
      if (typeof dom.root.contains === "function") return !!dom.root.contains(el);
    } catch (_) {}
    return false;
  }

  /* ---------- Normalization & deduplication ---------- */
  function normalizeItem(raw) {
    if (raw == null) return null;
    const obj = typeof raw === "string" ? { title: raw } : (typeof raw === "object" ? raw : null);
    if (!obj) return null;

    const rawKind = cleanText(obj.kind, "goal").toLowerCase();
    const kind = KIND_DEFAULTS[rawKind] ? rawKind : "goal";
    const def = KIND_DEFAULTS[kind];

    const title = cleanText(obj.title != null ? obj.title : obj.name, def.title);
    const streakNum = Number(obj.streak);
    const hasStreak = Number.isFinite(streakNum) && streakNum > 0;
    const rawSub = obj.subtitle != null ? obj.subtitle : (obj.desc != null ? obj.desc : (obj.text != null ? obj.text : ""));
    const subtitle = cleanText(rawSub, hasStreak ? `${Math.round(streakNum)} in a row!` : "");
    const icon = cleanText(obj.icon, def.icon);
    const rawTier = cleanText(obj.tier, def.tier).toLowerCase();
    const tier = VALID_TIERS[rawTier] ? rawTier : def.tier;
    const kicker = cleanText(obj.kicker, def.title);
    const rawId = obj.id != null ? cleanText(obj.id, "") : "";
    const dedupKey = rawId ? `id:${rawId}` : `sig:${kind}|${title.toLowerCase()}|${subtitle.toLowerCase()}`;
    const priority = Number.isFinite(Number(obj.priority)) ? Number(obj.priority) : 0;
    const sticky = !!obj.sticky;
    const durationMs = sticky ? 0 : (obj.durationMs !== undefined ? clampMs(obj.durationMs, DEFAULT_MS) : null);
    const speak = obj.speak === false ? false : (typeof obj.speak === "string" ? cleanText(obj.speak, "") : true);

    return {
      id: rawId || dedupKey,
      dedupKey,
      kind,
      kicker,
      title,
      subtitle,
      icon,
      tier,
      streak: hasStreak ? Math.round(streakNum) : 0,
      priority,
      sticky,
      durationMs,
      speak,
      seq: ++seq
    };
  }

  function hasDedupKey(key) {
    if (current && current.dedupKey === key) return true;
    for (let i = 0; i < queue.length; i++) {
      if (queue[i].dedupKey === key) return true;
    }
    return false;
  }

  function insertOrdered(entry) {
    let idx = queue.length;
    for (let i = 0; i < queue.length; i++) {
      if (entry.priority > queue[i].priority) {
        idx = i;
        break;
      }
    }
    queue.splice(idx, 0, entry);
  }

  /* ---------- DOM creation (reused single node, zero stacking) ---------- */
  function setStyleProp(el, name, val) {
    if (!el || !el.style) return;
    try {
      if (typeof el.style.setProperty === "function") el.style.setProperty(name, val);
      else el.style[name] = val;
    } catch (_) {}
  }

  function setAttr(el, name, val) {
    if (el && typeof el.setAttribute === "function") {
      try { el.setAttribute(name, val); } catch (_) {}
    }
  }

  function toggleClass(el, cls, on) {
    if (!el || !el.classList) return;
    try {
      if (typeof el.classList.toggle === "function") el.classList.toggle(cls, !!on);
      else if (on && typeof el.classList.add === "function") el.classList.add(cls);
      else if (!on && typeof el.classList.remove === "function") el.classList.remove(cls);
    } catch (_) {}
  }

  function ensureStyle() {
    if (!hasDoc()) return;
    if (getEl(STYLE_ID)) return;
    const head = document.head || document.documentElement || document.body;
    if (!head || typeof head.appendChild !== "function") return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = STYLE_CSS;
    head.appendChild(style);
  }

  function ensureDom() {
    if (dom) return dom;
    if (!hasDoc() || !document.body || typeof document.body.appendChild !== "function") return null;

    ensureStyle();

    const root = document.createElement("div");
    root.id = OVERLAY_ID;
    root.className = "sd-cel-root";
    root.hidden = true;
    setAttr(root, "role", "status");
    setAttr(root, "aria-live", "polite");
    setAttr(root, "aria-atomic", "true");
    setAttr(root, "aria-label", "Celebration");

    const card = document.createElement("div");
    card.className = "sd-cel-card";

    const stage = document.createElement("div");
    stage.className = "sd-cel-stage";
    setAttr(stage, "aria-hidden", "true");

    const burst = document.createElement("div");
    burst.className = "sd-cel-burst";
    for (let i = 0; i < RAY_COUNT; i++) {
      const ray = document.createElement("span");
      ray.className = "sd-cel-ray";
      setStyleProp(ray, "--sd-ang", `${Math.round((360 / RAY_COUNT) * i)}deg`);
      burst.appendChild(ray);
    }

    const sparks = document.createElement("div");
    sparks.className = "sd-cel-sparks";
    for (let i = 0; i < SPARK_COUNT; i++) {
      const sp = document.createElement("span");
      sp.className = "sd-cel-spark";
      setStyleProp(sp, "--sd-ang", `${Math.round((360 / SPARK_COUNT) * i + 22)}deg`);
      sparks.appendChild(sp);
    }

    const medal = document.createElement("div");
    medal.className = "sd-cel-medal";

    stage.appendChild(burst);
    stage.appendChild(sparks);
    stage.appendChild(medal);

    const copy = document.createElement("div");
    copy.className = "sd-cel-copy";

    const kicker = document.createElement("p");
    kicker.className = "sd-cel-kicker";

    const title = document.createElement("p");
    title.className = "sd-cel-title";

    const sub = document.createElement("p");
    sub.className = "sd-cel-sub";
    sub.hidden = true;

    copy.appendChild(kicker);
    copy.appendChild(title);
    copy.appendChild(sub);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "sd-cel-close";
    closeBtn.textContent = "×";
    setAttr(closeBtn, "aria-label", "Close celebration");
    setAttr(closeBtn, "title", "Done");
    setAttr(closeBtn, "data-switch-scan", "true");
    if (closeBtn.style) {
      closeBtn.style.minWidth = "44px";
      closeBtn.style.minHeight = "44px";
    }
    closeBtn.onclick = (e) => {
      if (e && typeof e.stopPropagation === "function") e.stopPropagation();
      dismiss("button");
    };

    card.appendChild(stage);
    card.appendChild(copy);
    card.appendChild(closeBtn);
    root.appendChild(card);
    document.body.appendChild(root);

    dom = { root, card, stage, burst, sparks, medal, copy, kicker, title, sub, closeBtn };
    return dom;
  }

  function applyCalmVisuals(desc) {
    if (!dom) return;
    const calm = desc.mode === "calm";
    toggleClass(dom.root, "is-calm", calm);
    setAttr(dom.root, "data-motion", desc.mode);
    setAttr(dom.root, "data-medal-flip", desc.medalFlip ? "true" : "false");
    setAttr(dom.root, "data-radiant-burst", desc.radiantBurst ? "true" : "false");
    setAttr(dom.card, "data-tier", desc.tier);
    dom.burst.hidden = !desc.radiantBurst;
    dom.sparks.hidden = !desc.radiantBurst;
  }

  function renderItem(item, desc) {
    const d = ensureDom();
    if (!d) return;
    d.medal.textContent = item.icon;
    d.kicker.textContent = item.kicker;
    d.title.textContent = item.title;
    d.sub.textContent = item.subtitle;
    d.sub.hidden = !item.subtitle;
    applyCalmVisuals(desc);
    d.root.hidden = false;
    setAttr(d.root, "aria-hidden", "false");
  }

  function hideDom() {
    if (!dom) return;
    dom.root.hidden = true;
    setAttr(dom.root, "aria-hidden", "true");
    toggleClass(dom.closeBtn, "scan-focus", false);
  }

  /* ---------- Focus, keyboard, switch-scan, speech ---------- */
  function safeFocus(el) {
    if (!el || typeof el.focus !== "function") return;
    try { el.focus({ preventScroll: true }); } catch (_) {
      try { el.focus(); } catch (__) {}
    }
  }

  function captureAndFocusClose() {
    if (!dom || !dom.closeBtn) return;
    const active = (typeof document !== "undefined" && document) ? document.activeElement : null;
    if (active && isTextInput(active)) {
      prevFocus = null;
      return;
    }
    if (active && !isInsideOverlay(active)) {
      prevFocus = active;
    }
    safeFocus(dom.closeBtn);
  }

  function restoreFocus() {
    const target = prevFocus;
    prevFocus = null;
    if (!target || target.isConnected === false || target.disabled) return;
    safeFocus(target);
  }

  function onKeyDown(e) {
    if (!current || !e) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    const isEsc = k === "Escape" || k === "Esc";
    const isConfirm = k === "Enter" || k === " " || e.code === "Space";
    if (!isEsc && !isConfirm) return;
    if (isTextInput(e.target)) return;
    if (isConfirm && e.target && e.target.tagName) {
      const tag = String(e.target.tagName).toLowerCase();
      if ((tag === "button" || tag === "a") && !isInsideOverlay(e.target)) return;
    }
    if (typeof e.preventDefault === "function") e.preventDefault();
    if (typeof e.stopPropagation === "function") e.stopPropagation();
    dismiss(isEsc ? "escape" : "keyboard");
  }

  function attachKeys() {
    if (keyListening) return;
    if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
      window.addEventListener("keydown", onKeyDown, true);
      keyListening = true;
    }
  }

  function detachKeys() {
    if (!keyListening) return;
    if (typeof window !== "undefined" && typeof window.removeEventListener === "function") {
      window.removeEventListener("keydown", onKeyDown, true);
    }
    keyListening = false;
  }

  function stopOverlayScan() {
    if (typeof stopScanFn === "function") {
      const fn = stopScanFn;
      stopScanFn = null;
      try { fn(); } catch (_) {}
    }
  }

  function startOverlayScan() {
    stopOverlayScan();
    if (!dom || !dom.closeBtn) return;
    const Access = SD.Access;
    if (!Access || typeof Access.is !== "function" || !Access.is("switchScan")) return;
    if (typeof Access.startScan !== "function") return;
    try {
      const cancel = Access.startScan([dom.closeBtn], () => dismiss("switch-scan"));
      if (typeof cancel === "function") stopScanFn = cancel;
    } catch (_) {}
  }

  function speakGentle(item) {
    if (!item || item.speak === false) return;
    const A = SD.A;
    if (!A || typeof A.say !== "function" || A.on === false) return;
    if (SD.save && SD.save.settings && SD.save.settings.readAloud === false) return;
    const phrase = typeof item.speak === "string"
      ? item.speak
      : (item.subtitle
        ? (/[!?.]$/.test(item.title) ? `${item.title} ${item.subtitle}` : `${item.title}. ${item.subtitle}`)
        : item.title);
    if (!phrase) return;
    try { A.say(phrase, false); } catch (_) {}
  }

  /* ---------- Timers & question-card deferral watcher ---------- */
  function clearAutoTimer() {
    if (autoTimer !== null) {
      clearTimeout(autoTimer);
      autoTimer = null;
    }
  }

  function clearDeferTimer() {
    if (deferTimer !== null) {
      clearInterval(deferTimer);
      deferTimer = null;
    }
  }

  function disconnectQObserver() {
    if (qObserver && typeof qObserver.disconnect === "function") {
      try { qObserver.disconnect(); } catch (_) {}
    }
    qObserver = null;
    observedQCard = null;
  }

  function onQuestionChanged() {
    if (isQuestionOpen()) {
      if (current) parkCurrentForQuestion();
      return;
    }
    if (!current && queue.length > 0) {
      flush();
    }
  }

  function ensureQObserver() {
    if (typeof MutationObserver !== "function") return;
    const qCard = getEl("qCard");
    if (!qCard || qCard === observedQCard) return;
    disconnectQObserver();
    try {
      qObserver = new MutationObserver(onQuestionChanged);
      qObserver.observe(qCard, { attributes: true, attributeFilter: ["class", "hidden", "aria-hidden"] });
      observedQCard = qCard;
    } catch (_) {
      qObserver = null;
      observedQCard = null;
    }
  }

  function startDeferWatcher() {
    ensureQObserver();
    if (deferTimer !== null) return;
    deferTimer = setInterval(() => {
      if (current || queue.length === 0) {
        clearDeferTimer();
        return;
      }
      if (!isQuestionOpen()) {
        clearDeferTimer();
        flush();
      }
    }, DEFERRAL_POLL_MS);
  }

  function scheduleAutoDismiss(item, desc) {
    clearAutoTimer();
    if (item.sticky || item.durationMs === 0) return;
    let ms = item.durationMs !== null
      ? item.durationMs
      : (desc.mode === "calm" ? CALM_MS : DEFAULT_MS);
    try {
      if (SD.Access && typeof SD.Access.is === "function" && SD.Access.is("switchScan")) {
        ms = Math.max(ms, SWITCH_SCAN_MIN_MS);
      }
    } catch (_) {}
    autoTimer = setTimeout(() => {
      autoTimer = null;
      if (current === item) dismiss("auto");
    }, ms);
  }

  function ensureAccessSubscription() {
    if (unsubAccess || !SD.Access || typeof SD.Access.onChange !== "function") return;
    try {
      lastAccessCalm = typeof SD.Access.is === "function" ? !!SD.Access.is("sensoryCalm") : null;
      unsubAccess = SD.Access.onChange(() => {
        const curAccessCalm = typeof SD.Access.is === "function" ? !!SD.Access.is("sensoryCalm") : null;
        if (curAccessCalm !== lastAccessCalm) {
          lastAccessCalm = curAccessCalm;
          explicitCalm = null;
        }
        if (current) {
          const desc = descriptorFor(current.tier);
          current.descriptor = desc;
          applyCalmVisuals(desc);
        }
      });
    } catch (_) {}
  }

  /* If a question opens mid-celebration, park the item back at front with zero overlap. */
  function parkCurrentForQuestion() {
    if (!current) return;
    const item = current;
    current = null;
    clearAutoTimer();
    stopOverlayScan();
    detachKeys();
    prevFocus = null;
    hideDom();
    queue.unshift(item);
    startDeferWatcher();
  }

  /* ---------- Display & lifecycle ---------- */
  function openItem(item) {
    ensureAccessSubscription();
    ensureQObserver();
    clearDeferTimer();
    const desc = descriptorFor(item.tier);
    item.descriptor = desc;
    current = item;
    renderItem(item, desc);
    attachKeys();
    captureAndFocusClose();
    startOverlayScan();
    speakGentle(item);
    scheduleAutoDismiss(item, desc);
    return true;
  }

  function flush() {
    if (current) {
      if (isQuestionOpen()) {
        parkCurrentForQuestion();
        return false;
      }
      return false;
    }
    if (queue.length === 0) {
      clearDeferTimer();
      return false;
    }
    if (isQuestionOpen()) {
      startDeferWatcher();
      return false;
    }
    const next = queue.shift();
    return openItem(next);
  }

  function enqueue(item) {
    const entry = normalizeItem(item);
    if (!entry) return false;
    if (hasDedupKey(entry.dedupKey)) return false;
    if (queue.length >= MAX_QUEUE) return false;
    insertOrdered(entry);
    if (current) {
      if (isQuestionOpen()) parkCurrentForQuestion();
      return true;
    }
    if (isQuestionOpen()) {
      startDeferWatcher();
      return true;
    }
    flush();
    return true;
  }

  function dismiss() {
    if (!current) return false;
    current = null;
    clearAutoTimer();
    stopOverlayScan();
    detachKeys();
    hideDom();
    if (queue.length > 0) {
      if (isQuestionOpen()) {
        restoreFocus();
        startDeferWatcher();
      } else {
        flush();
      }
    } else {
      clearDeferTimer();
      restoreFocus();
    }
    return true;
  }

  function setReduceMotion(flag) {
    explicitReduceMotion = !!flag;
    if (current) {
      const desc = descriptorFor(current.tier);
      current.descriptor = desc;
      applyCalmVisuals(desc);
    }
    return isReduceMotionActive();
  }

  function setCalm(flag) {
    explicitCalm = !!flag;
    if (current) {
      const desc = descriptorFor(current.tier);
      current.descriptor = desc;
      applyCalmVisuals(desc);
    }
    return isCalmActive();
  }

  function isOpen() {
    return !!current;
  }

  function getDescriptor() {
    return current && current.descriptor ? current.descriptor : descriptorFor("gold");
  }

  function getQueue() {
    return queue.map((item) => ({
      id: item.id,
      kind: item.kind,
      title: item.title,
      subtitle: item.subtitle,
      icon: item.icon,
      tier: item.tier,
      streak: item.streak,
      priority: item.priority
    }));
  }

  function getState() {
    const calmMode = isCalmMode();
    return {
      open: !!current,
      current: current ? {
        id: current.id,
        kind: current.kind,
        kicker: current.kicker,
        title: current.title,
        subtitle: current.subtitle,
        icon: current.icon,
        tier: current.tier,
        streak: current.streak,
        descriptor: current.descriptor
      } : null,
      queued: getQueue(),
      queueLength: queue.length,
      reduceMotion: isReduceMotionActive(),
      calm: isCalmActive(),
      calmMode,
      mode: calmMode ? "calm" : "joyous",
      questionOpen: isQuestionOpen(),
      descriptor: getDescriptor()
    };
  }

  function setQuestionCheck(fn) {
    customQuestionCheck = typeof fn === "function" ? fn : null;
  }

  function reset() {
    queue.length = 0;
    current = null;
    seq = 0;
    explicitReduceMotion = null;
    explicitCalm = null;
    customQuestionCheck = null;
    clearAutoTimer();
    clearDeferTimer();
    stopOverlayScan();
    disconnectQObserver();
    detachKeys();
    prevFocus = null;
    if (typeof unsubAccess === "function") {
      try { unsubAccess(); } catch (_) {}
      unsubAccess = null;
    }
    lastAccessCalm = null;
    hideDom();
  }

  SD.Celebrate = {
    enqueue,
    flush,
    dismiss,
    isOpen,
    isQuestionOpen,
    setReduceMotion,
    setCalm,
    getDescriptor,
    getQueue,
    getState,
    setQuestionCheck,
    reset
  };
})(window.SD = window.SD || {});

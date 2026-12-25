/* Snow Day core: Child Comfort Panel (SD.ComfortPanel) & Live Sound Captions (SD.Captions).
 * - SD.ComfortPanel.open(triggerEl): quick friendly drawer toggling Calm Mode, Reduce Motion,
 *   High Contrast, Dyslexia Font, Sound Captions, and Read Speed. Persists via SD.Access / SD.save.
 * - SD.Captions.show(cueId, text, opts): sleek non-intrusive bottom-center live sound caption pill,
 *   rendered ONLY when Sound Captions are enabled (aria-live="polite", auto-clear timer).
 * Does not alter default HUD layout. iOS 15.4 compliant, >= 44px hit targets, Escape restores focus.
 */
(function (root) {
  "use strict";

  const SD = (root.SD = root.SD || {});
  const doc = typeof document !== "undefined" ? document : null;
  const $ = (id) => (doc ? doc.getElementById(id) : null);

  const RATES = Object.freeze([
    Object.freeze({ value: 0.8, label: "Slow" }),
    Object.freeze({ value: 0.93, label: "Normal" }),
    Object.freeze({ value: 1.05, label: "Brisk" })
  ]);

  const CUES = Object.freeze({
    fireplace: "♪ Fireplace crackling",
    doorbell: "🔔 Neighbor rang your doorbell!",
    star: "✨ Star earned!",
    flurry: "❄️ Snow flurry starting!",
    squall: "🌨️ Snow squall starting!",
    sleigh: "🎅 Santa's sleigh bells!",
    santaFlyover: "🎅 Santa's sleigh bells!",
    gift: "🎁 Gift opened!",
    giftOpen: "🎁 Gift opened!",
    coin: "🪙 Coin chime!",
    buy: "🪙 Item purchased!",
    cheer: "🎉 Cheering!",
    lodgeDoor: "🚪 Lodge door chime",
    splash: "💦 Splash!",
    ding: "🔔 Ding!",
    goldenFlake: "✨ Golden snowflake!",
    pet: "🐾 Pet sound!",
    captionsOn: "💬 Sound captions on!"
  });

  const DEFAULT_CAPTION_MS = 3200;
  const MIN_CAPTION_MS = 800;
  const MAX_CAPTION_MS = 10000;

  const TOGGLES = Object.freeze([
    Object.freeze({ key: "calmMode", icon: "🌿", label: "Calm Mode", desc: "Softer sounds and calmer winter visuals." }),
    Object.freeze({ key: "reduceMotion", icon: "🐢", label: "Reduce Motion", desc: "Pauses extra movement and bouncy effects." }),
    Object.freeze({ key: "highContrast", icon: "🌓", label: "High Contrast", desc: "Stronger outlines and bold focus rings." }),
    Object.freeze({ key: "dyslexia", icon: "📖", label: "Dyslexia Font", desc: "Clear font with extra spacing and warm tint." }),
    Object.freeze({ key: "captions", icon: "💬", label: "Sound Captions", desc: "Shows live text pills for key sounds." })
  ]);

  const localPrefs = {
    calmMode: false,
    reduceMotion: false,
    highContrast: false,
    dyslexia: false,
    captions: false,
    speechRate: 0.93
  };

  let captionTimer = null;
  let captionVisible = false;
  let lastCaption = null;
  let panelEl = null;
  let panelOpen = false;
  let prevFocus = null;
  let keyHandler = null;
  let styleInjected = false;
  let unsubAccess = null;

  function activePlayer() {
    return (SD.save && SD.save.player) || null;
  }

  function settingsObj() {
    if (!SD.save) return null;
    if (!SD.save.settings || typeof SD.save.settings !== "object") SD.save.settings = {};
    return SD.save.settings;
  }

  function persistSave() {
    if (SD.save && typeof SD.save.persist === "function") {
      try { SD.save.persist(); } catch (e) {}
    }
  }

  function syncAAA() {
    if (SD.AAA && typeof SD.AAA.syncFlags === "function") {
      try { SD.AAA.syncFlags(true); } catch (e) {}
    }
  }

  function announcePolite(msg) {
    if (!msg) return;
    if (SD.A11yDirector && typeof SD.A11yDirector.announce === "function") {
      try { SD.A11yDirector.announce(msg, "polite"); return; } catch (e) {}
    }
    if (SD.Access && typeof SD.Access.announce === "function") {
      try { SD.Access.announce(msg); } catch (e) {}
    }
  }

  function playTap() {
    if (SD.A && SD.A.sfx && typeof SD.A.sfx.tap === "function") {
      try { SD.A.sfx.tap(); } catch (e) {}
    }
  }

  function toggleBodyClass(cls, on) {
    if (doc && doc.body && doc.body.classList && typeof doc.body.classList.toggle === "function") {
      doc.body.classList.toggle(cls, !!on);
    }
  }

  function nearestRate(val) {
    const num = Number(val);
    if (!isFinite(num)) return 0.93;
    let best = RATES[1].value;
    let bestDiff = Math.abs(num - best);
    for (let i = 0; i < RATES.length; i++) {
      const d = Math.abs(num - RATES[i].value);
      if (d < bestDiff) {
        best = RATES[i].value;
        bestDiff = d;
      }
    }
    return best;
  }

  function accessFlag(flag) {
    if (SD.Access && typeof SD.Access.current === "function" && activePlayer()) {
      const cur = SD.Access.current();
      return !!(cur && cur[flag]);
    }
    if (SD.Access && typeof SD.Access.is === "function" && activePlayer()) {
      return !!SD.Access.is(flag);
    }
    if (flag === "sensoryCalm") return !!localPrefs.calmMode;
    if (flag === "highContrast") return !!localPrefs.highContrast;
    if (flag === "dyslexia") return !!localPrefs.dyslexia;
    if (flag === "captions") return !!localPrefs.captions;
    return false;
  }

  function updateAccessPatch(patch) {
    const p = activePlayer();
    if (p && SD.save && typeof SD.save.updateAccess === "function") {
      SD.save.updateAccess(p, patch);
    } else if (p) {
      p.access = Object.assign({}, p.access || {}, patch);
      persistSave();
      if (SD.Access && typeof SD.Access.apply === "function") SD.Access.apply(p);
    } else {
      if (patch.sensoryCalm !== undefined) {
        localPrefs.calmMode = !!patch.sensoryCalm;
        toggleBodyClass("a11y-calm", localPrefs.calmMode);
      }
      if (patch.highContrast !== undefined) {
        localPrefs.highContrast = !!patch.highContrast;
        toggleBodyClass("a11y-contrast", localPrefs.highContrast);
      }
      if (patch.dyslexia !== undefined) {
        localPrefs.dyslexia = !!patch.dyslexia;
        toggleBodyClass("a11y-dyslexia", localPrefs.dyslexia);
      }
      if (patch.captions !== undefined) {
        localPrefs.captions = !!patch.captions;
        toggleBodyClass("a11y-captions", localPrefs.captions);
      }
    }
  }

  function getState() {
    const s = settingsObj();
    const calmMode = Boolean((s && s.calmMode) || accessFlag("sensoryCalm") || (!activePlayer() && localPrefs.calmMode));
    const reduceMotion = Boolean(
      (SD.E && SD.E.reduceMotion) ||
      (s && s.reduceMotion) ||
      (!s && localPrefs.reduceMotion)
    );
    const highContrast = accessFlag("highContrast");
    const dyslexia = accessFlag("dyslexia");
    const captions = accessFlag("captions");
    const speechRate = nearestRate(s && typeof s.speechRate === "number" ? s.speechRate : localPrefs.speechRate);
    return { calmMode, reduceMotion, highContrast, dyslexia, captions, speechRate };
  }

  function isCaptionsEnabled() {
    if (activePlayer()) {
      return accessFlag("captions");
    }
    if (localPrefs.captions) return true;
    if (SD.Access && typeof SD.Access.is === "function" && SD.Access.is("captions")) return true;
    return false;
  }

  function ensureStyles() {
    if (styleInjected || !doc) return;
    if (doc.getElementById && doc.getElementById("sdComfortStyle")) {
      styleInjected = true;
      return;
    }
    styleInjected = true;
    if (!doc.createElement) return;
    const st = doc.createElement("style");
    st.id = "sdComfortStyle";
    st.textContent =
      ".sd-caption-pill{" +
      "position:fixed;z-index:88;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 84px);" +
      "transform:translateX(-50%);max-width:min(520px,calc(100vw - 28px));" +
      "display:inline-flex;align-items:center;justify-content:center;gap:8px;" +
      "padding:10px 20px;border-radius:999px;border:2.5px solid rgba(255,255,255,.38);" +
      "background:rgba(16,26,54,.92);color:#fffdf5;" +
      "font-family:var(--read,system-ui,-apple-system,sans-serif);font-weight:700;" +
      "font-size:clamp(15px,1.35vw,19px);line-height:1.25;text-align:center;" +
      "box-shadow:0 8px 24px rgba(10,18,40,.38);pointer-events:none;" +
      "}" +
      ".sd-caption-pill[hidden]{display:none !important;}" +
      "body.sd-comfort-open .sd-caption-pill{bottom:auto;top:calc(env(safe-area-inset-top,0px) + 16px);}" +
      "body.a11y-contrast .sd-caption-pill{background:#0b1224;color:#ffffff;border:3px solid #ffe14d;box-shadow:0 4px 0 #000000;}" +
      "body.a11y-dyslexia .sd-caption-pill{letter-spacing:.04em;word-spacing:.12em;line-height:1.4;}" +
      ".screen.dim.sd-comfort-modal{z-index:86;padding-top:calc(env(safe-area-inset-top,0px) + 72px);padding-bottom:calc(env(safe-area-inset-bottom,0px) + 72px);}" +
      ".sd-comfort-card{" +
      "width:min(620px,calc(100vw - 24px));max-height:calc(100vh - 144px);overflow:auto;" +
      "display:flex;flex-direction:column;gap:6px;" +
      "padding:12px clamp(16px,2.5vw,24px) 14px;" +
      "background:var(--paper,linear-gradient(180deg,#ffffff 0%,#f2f7ff 100%));" +
      "color:var(--ink,#1d2b4f);border:4px solid var(--ink,#1d2b4f);border-radius:28px;" +
      "box-shadow:0 8px 0 var(--ink,#1d2b4f),0 22px 44px rgba(15,24,48,.42);" +
      "}" +
      ".sd-comfort-head{display:flex;align-items:center;justify-content:space-between;gap:12px;}" +
      ".sd-comfort-head h2{margin:0;font-family:var(--display,system-ui,sans-serif);font-weight:700;font-size:clamp(22px,2.2vw,30px);line-height:1.15;color:var(--ink,#1d2b4f);}" +
      ".sd-comfort-sub{margin:0;font-family:var(--read,system-ui,sans-serif);font-size:14.5px;line-height:1.3;color:var(--ink-2,#334873);}" +
      ".sd-comfort-close{min-width:48px;min-height:48px;}" +
      ".sd-comfort-list{display:flex;flex-direction:column;gap:6px;}" +
      ".sd-comfort-row{" +
      "display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;" +
      "min-height:46px;padding:6px 13px;text-align:left;cursor:pointer;" +
      "border:2.5px solid rgba(29,43,79,.22);border-radius:16px;background:#ffffff;color:var(--ink,#1d2b4f);" +
      "box-shadow:0 3px 0 rgba(29,43,79,.12);font-family:var(--read,system-ui,sans-serif);" +
      "}" +
      ".sd-comfort-row[aria-pressed='true']{border-color:var(--ink,#1d2b4f);background:linear-gradient(180deg,#f5fff8 0%,#dff7e8 100%);box-shadow:0 3px 0 var(--ink,#1d2b4f);}" +
      ".sd-comfort-info{display:flex;align-items:center;gap:11px;min-width:0;}" +
      ".sd-comfort-ic{flex:none;font-size:21px;line-height:1;}" +
      ".sd-comfort-txt{display:flex;flex-direction:column;gap:1px;min-width:0;}" +
      ".sd-comfort-name{font-family:var(--display,system-ui,sans-serif);font-weight:700;font-size:16.5px;line-height:1.18;color:var(--ink,#1d2b4f);}" +
      ".sd-comfort-desc{font-size:13px;line-height:1.25;color:var(--ink-2,#334873);}" +
      ".sd-comfort-pill{" +
      "flex:none;display:inline-flex;align-items:center;justify-content:center;min-width:60px;min-height:32px;" +
      "padding:0 12px;border-radius:999px;border:2.5px solid var(--ink,#1d2b4f);background:#eef4fc;color:var(--ink,#1d2b4f);" +
      "font-family:var(--display,system-ui,sans-serif);font-weight:700;font-size:13.5px;line-height:1;" +
      "}" +
      ".sd-comfort-row[aria-pressed='true'] .sd-comfort-pill{background:#1f7a47;color:#ffffff;}" +
      ".sd-comfort-rate{display:flex;flex-direction:column;gap:6px;padding-top:6px;border-top:2.5px dashed rgba(29,43,79,.16);}" +
      ".sd-comfort-rate-lbl{margin:0;font-family:var(--display,system-ui,sans-serif);font-weight:700;font-size:15.5px;color:var(--ink,#1d2b4f);}" +
      ".sd-comfort-rate-row{display:flex;flex-wrap:wrap;gap:8px;}" +
      ".sd-comfort-rate-btn{" +
      "flex:1 1 90px;min-height:46px;min-width:88px;padding:7px 14px;cursor:pointer;" +
      "border-radius:999px;border:2.5px solid rgba(29,43,79,.28);background:#ffffff;color:var(--ink,#1d2b4f);" +
      "font-family:var(--display,system-ui,sans-serif);font-weight:700;font-size:15.5px;line-height:1.1;" +
      "box-shadow:0 3px 0 rgba(29,43,79,.14);" +
      "}" +
      ".sd-comfort-rate-btn[aria-pressed='true']{border-color:var(--ink,#1d2b4f);background:#ffe588;box-shadow:0 3px 0 var(--ink,#1d2b4f);}" +
      ".sd-comfort-foot{display:flex;justify-content:flex-end;padding-top:4px;}" +
      ".sd-comfort-card .btn.sd-comfort-done{min-height:48px;height:48px;min-width:112px;padding:0 24px;font-size:18px;}" +
      ".sd-comfort-card button:focus-visible{outline:4px solid #1565c0;outline-offset:2px;}" +
      "body.a11y-contrast .sd-comfort-card,body.a11y-contrast .sd-comfort-row,body.a11y-contrast .sd-comfort-rate-btn{background:#ffffff;color:#0b1224;border-color:#0b1224;}" +
      "body.a11y-contrast .sd-comfort-row[aria-pressed='true']{background:#c7f7d8;color:#0b1224;}" +
      "body.a11y-contrast .sd-comfort-rate-btn[aria-pressed='true']{background:#ffe14d;color:#0b1224;}" +
      "body.a11y-contrast .sd-comfort-desc,body.a11y-contrast .sd-comfort-sub{color:#0b1224;}" +
      "body.a11y-contrast .sd-comfort-card button:focus-visible{outline:5px solid #ffe14d !important;outline-offset:3px !important;box-shadow:0 0 0 8px #0b1224 !important;}" +
      "body.a11y-calm .sd-comfort-card,body.a11y-calm .sd-comfort-card *,body.a11y-calm .sd-caption-pill,body.sd-reduce-motion .sd-comfort-card,body.sd-reduce-motion .sd-comfort-card *,body.sd-reduce-motion .sd-caption-pill{animation:none !important;transition:none !important;}" +
      "@media (prefers-reduced-motion: reduce){.sd-comfort-card,.sd-comfort-card *,.sd-caption-pill{animation:none !important;transition:none !important;}}";
    const head = doc.head || doc.documentElement || doc.body;
    if (head && typeof head.appendChild === "function") head.appendChild(st);
  }

  /* =====================================================================
   * 1) Live Sound Captions (SD.Captions)
   * ===================================================================== */
  function ensureCaptionEl() {
    if (!doc || !doc.body) return null;
    ensureStyles();
    let el = $("sdCaptionPill");
    if (!el && doc.createElement) {
      el = doc.createElement("div");
      el.id = "sdCaptionPill";
      el.className = "sd-caption-pill";
      el.hidden = true;
      el.setAttribute("role", "status");
      el.setAttribute("aria-live", "polite");
      el.setAttribute("aria-atomic", "true");
      doc.body.appendChild(el);
    }
    return el;
  }

  function clearCaption() {
    if (captionTimer !== null) {
      clearTimeout(captionTimer);
      captionTimer = null;
    }
    captionVisible = false;
    lastCaption = null;
    const el = $("sdCaptionPill");
    if (el) {
      el.textContent = "";
      el.hidden = true;
      if (el.removeAttribute) el.removeAttribute("data-cue");
    }
  }

  function resolveCueText(cueId, text) {
    if (text != null && String(text).trim() !== "") return String(text).replace(/\s+/g, " ").trim();
    if (cueId != null && Object.prototype.hasOwnProperty.call(CUES, String(cueId))) {
      return CUES[String(cueId)];
    }
    if (cueId != null && String(cueId).trim() !== "") return String(cueId).replace(/\s+/g, " ").trim();
    return "";
  }

  function showCaption(cueId, text, opts) {
    if (!isCaptionsEnabled()) {
      clearCaption();
      return false;
    }
    const msg = resolveCueText(cueId, text);
    if (!msg) return false;
    const rawMs = opts && opts.durationMs != null ? Number(opts.durationMs) : DEFAULT_CAPTION_MS;
    const durationMs = isFinite(rawMs)
      ? Math.max(MIN_CAPTION_MS, Math.min(MAX_CAPTION_MS, rawMs))
      : DEFAULT_CAPTION_MS;

    const soundCue = $("soundCue");
    if (soundCue && (!soundCue.hidden || (soundCue.classList && typeof soundCue.classList.contains === "function" && soundCue.classList.contains("show")))) {
      if (soundCue.classList && typeof soundCue.classList.remove === "function") {
        soundCue.classList.remove("show");
      }
      soundCue.hidden = true;
    }

    const el = ensureCaptionEl();
    if (el) {
      if (el.textContent === msg) {
        el.textContent = "";
      }
      el.textContent = msg;
      el.hidden = false;
      if (el.setAttribute) {
        el.setAttribute("aria-live", "polite");
        if (cueId != null) el.setAttribute("data-cue", String(cueId));
      }
    }

    if (captionTimer !== null) clearTimeout(captionTimer);
    captionVisible = true;
    lastCaption = { cueId: cueId != null ? String(cueId) : "", text: msg, durationMs };
    captionTimer = setTimeout(() => {
      captionTimer = null;
      captionVisible = false;
      lastCaption = null;
      const cur = $("sdCaptionPill");
      if (cur) {
        cur.textContent = "";
        cur.hidden = true;
        if (cur.removeAttribute) cur.removeAttribute("data-cue");
      }
    }, durationMs);

    return { shown: true, cueId: lastCaption.cueId, text: msg, durationMs };
  }

  const Captions = {
    CUES,
    DEFAULT_DURATION_MS: DEFAULT_CAPTION_MS,
    isEnabled: isCaptionsEnabled,
    isVisible: () => captionVisible,
    current: () => (lastCaption ? Object.assign({}, lastCaption) : null),
    show: showCaption,
    clear: clearCaption
  };

  /* =====================================================================
   * 2) Child Comfort Panel (SD.ComfortPanel)
   * ===================================================================== */
  function setPref(key, value) {
    const s = settingsObj();
    if (key === "calmMode") {
      const next = !!value;
      localPrefs.calmMode = next;
      if (s) {
        s.calmMode = next;
        persistSave();
      }
      updateAccessPatch({ sensoryCalm: next });
      syncAAA();
      announcePolite(next ? "Calm Mode on" : "Calm Mode off");
    } else if (key === "reduceMotion") {
      const next = !!value;
      localPrefs.reduceMotion = next;
      if (s) {
        s.reduceMotion = next;
        persistSave();
      }
      if (SD.E) SD.E.reduceMotion = next;
      toggleBodyClass("sd-reduce-motion", next);
      syncAAA();
      announcePolite(next ? "Reduce Motion on" : "Reduce Motion off");
    } else if (key === "highContrast") {
      const next = !!value;
      localPrefs.highContrast = next;
      updateAccessPatch({ highContrast: next });
      announcePolite(next ? "High Contrast on" : "High Contrast off");
    } else if (key === "dyslexia") {
      const next = !!value;
      localPrefs.dyslexia = next;
      updateAccessPatch({ dyslexia: next });
      announcePolite(next ? "Dyslexia Font on" : "Dyslexia Font off");
    } else if (key === "captions") {
      const next = !!value;
      localPrefs.captions = next;
      updateAccessPatch({ captions: next });
      if (!next) {
        clearCaption();
      } else {
        showCaption("captionsOn", CUES.captionsOn);
      }
      announcePolite(next ? "Sound Captions on" : "Sound Captions off");
    } else if (key === "speechRate") {
      const rate = nearestRate(value);
      localPrefs.speechRate = rate;
      if (s) {
        s.speechRate = rate;
        persistSave();
      }
      const match = RATES.find((r) => r.value === rate);
      announcePolite("Read speed set to " + (match ? match.label : "Normal"));
    } else {
      return getState();
    }
    if (panelOpen) renderPanel();
    return getState();
  }

  function focusablesIn(el) {
    if (!el || typeof el.querySelectorAll !== "function") return [];
    return Array.prototype.slice.call(el.querySelectorAll("button")).filter((b) => !b.disabled && !b.hidden);
  }

  function ensurePanelDom() {
    if (panelEl || !doc || !doc.body || !doc.createElement) return panelEl;
    ensureStyles();

    const sec = doc.createElement("section");
    sec.id = "comfortModal";
    sec.className = "screen dim sd-comfort-modal";
    sec.hidden = true;
    sec.setAttribute("role", "dialog");
    sec.setAttribute("aria-modal", "true");
    sec.setAttribute("aria-labelledby", "cpTitle");

    sec.innerHTML =
      '<div class="card sd-comfort-card">' +
      '  <div class="sd-comfort-head">' +
      '    <h2 id="cpTitle">Comfort Settings</h2>' +
      '    <button type="button" class="icon-btn sd-comfort-close" id="cpClose" aria-label="Close comfort settings">' +
      '      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>' +
      '    </button>' +
      '  </div>' +
      '  <p class="sd-comfort-sub">Make Snow Day feel cozy and easy for you.</p>' +
      '  <div class="sd-comfort-list" id="cpList"></div>' +
      '  <div class="sd-comfort-rate">' +
      '    <p class="sd-comfort-rate-lbl" id="cpRateLbl">Read Speed</p>' +
      '    <div class="sd-comfort-rate-row" id="cpRates" role="group" aria-labelledby="cpRateLbl"></div>' +
      '  </div>' +
      '  <div class="sd-comfort-foot">' +
      '    <button type="button" class="btn green sd-comfort-done" id="cpDone">Done</button>' +
      '  </div>' +
      '</div>';

    doc.body.appendChild(sec);
    panelEl = sec;

    const closeBtn = $("cpClose");
    const doneBtn = $("cpDone");
    if (closeBtn) closeBtn.onclick = () => { playTap(); closePanel(); };
    if (doneBtn) doneBtn.onclick = () => { playTap(); closePanel(); };
    if (sec.addEventListener) {
      sec.addEventListener("click", (e) => {
        if (e && e.target === sec) closePanel();
      });
    }

    if (SD.A11yDirector && typeof SD.A11yDirector.registerLayer === "function") {
      try {
        SD.A11yDirector.registerLayer(
          "comfortModal",
          77,
          () => focusablesIn(panelEl),
          () => closePanel({ silent: true })
        );
      } catch (e) {}
    }

    renderPanel();
    return panelEl;
  }

  function renderPanel() {
    if (!panelEl || !doc || !doc.createElement) return;
    const st = getState();
    const list = $("cpList");
    if (list) {
      list.innerHTML = "";
      for (let i = 0; i < TOGGLES.length; i++) {
        const item = TOGGLES[i];
        const on = !!st[item.key];
        const btn = doc.createElement("button");
        btn.type = "button";
        btn.className = "sd-comfort-row";
        btn.setAttribute("data-comfort", item.key);
        btn.setAttribute("aria-pressed", String(on));
        btn.innerHTML =
          '<span class="sd-comfort-info">' +
          '  <span class="sd-comfort-ic" aria-hidden="true">' + item.icon + '</span>' +
          '  <span class="sd-comfort-txt">' +
          '    <span class="sd-comfort-name">' + item.label + '</span>' +
          '    <span class="sd-comfort-desc">' + item.desc + '</span>' +
          '  </span>' +
          '</span>' +
          '<span class="sd-comfort-pill">' + (on ? "On" : "Off") + '</span>';
        btn.onclick = () => {
          playTap();
          setPref(item.key, !getState()[item.key]);
        };
        list.appendChild(btn);
      }
    }

    const rateBox = $("cpRates");
    if (rateBox) {
      rateBox.innerHTML = "";
      for (let i = 0; i < RATES.length; i++) {
        const r = RATES[i];
        const active = st.speechRate === r.value;
        const btn = doc.createElement("button");
        btn.type = "button";
        btn.className = "sd-comfort-rate-btn";
        btn.setAttribute("data-rate", String(r.value));
        btn.setAttribute("aria-pressed", String(active));
        btn.textContent = r.label;
        btn.onclick = () => {
          playTap();
          setPref("speechRate", r.value);
        };
        rateBox.appendChild(btn);
      }
    }
  }

  function attachKeyHandler() {
    if (keyHandler || !root.addEventListener) return;
    keyHandler = (e) => {
      if (!panelOpen || !e) return;
      if (e.key === "Escape") {
        if (typeof e.preventDefault === "function") e.preventDefault();
        if (typeof e.stopPropagation === "function") e.stopPropagation();
        closePanel();
        return;
      }
      if (e.key === "Tab" && panelEl) {
        const items = focusablesIn(panelEl);
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        const active = doc && doc.activeElement;
        if (e.shiftKey && active === first) {
          if (typeof e.preventDefault === "function") e.preventDefault();
          if (typeof last.focus === "function") last.focus();
        } else if (!e.shiftKey && active === last) {
          if (typeof e.preventDefault === "function") e.preventDefault();
          if (typeof first.focus === "function") first.focus();
        }
      }
    };
    root.addEventListener("keydown", keyHandler, true);
  }

  function openPanel(triggerEl) {
    const el = ensurePanelDom();
    if (!el) return false;
    if (SD.AAAUI) {
      if (typeof SD.AAAUI.closeEmotes === "function") try { SD.AAAUI.closeEmotes(); } catch (e) {}
      if (typeof SD.AAAUI.closeJournal === "function") try { SD.AAAUI.closeJournal(); } catch (e) {}
      if (typeof SD.AAAUI.closePostcard === "function") try { SD.AAAUI.closePostcard(); } catch (e) {}
    }
    if (SD.SessionLoop && typeof SD.SessionLoop.close === "function") {
      try { SD.SessionLoop.close(); } catch (e) {}
    }
    if (SD.KeepsakeBooks && typeof SD.KeepsakeBooks.close === "function") {
      try { SD.KeepsakeBooks.close(); } catch (e) {}
    }
    if (SD.WinterPlaces && typeof SD.WinterPlaces.close === "function") {
      try { SD.WinterPlaces.close(); } catch (e) {}
    }
    if (!panelOpen) {
      prevFocus = triggerEl || (doc && doc.activeElement) || null;
    }
    panelOpen = true;
    toggleBodyClass("sd-comfort-open", true);
    renderPanel();
    el.hidden = false;
    attachKeyHandler();

    if (SD.A11yDirector && typeof SD.A11yDirector.setLayerOpen === "function") {
      try { SD.A11yDirector.setLayerOpen("comfortModal", true); } catch (e) {}
    }

    const closeBtn = $("cpClose");
    if (closeBtn && typeof closeBtn.focus === "function") {
      try { closeBtn.focus(); } catch (e) {}
    }

    if (SD.Access && typeof SD.Access.is === "function" && SD.Access.is("switchScan") && typeof SD.Access.startScan === "function") {
      try { SD.Access.startScan(focusablesIn(el), (b) => b && b.click && b.click()); } catch (e) {}
    }

    announcePolite("Comfort Settings opened");
    return true;
  }

  function closePanel(opts) {
    if (!panelOpen && (!panelEl || panelEl.hidden)) {
      toggleBodyClass("sd-comfort-open", false);
      return false;
    }
    panelOpen = false;
    toggleBodyClass("sd-comfort-open", false);
    if (panelEl) panelEl.hidden = true;

    if (SD.Access && typeof SD.Access.stopScan === "function") {
      try { SD.Access.stopScan(); } catch (e) {}
    }
    if (SD.A11yDirector && typeof SD.A11yDirector.setLayerOpen === "function") {
      try { SD.A11yDirector.setLayerOpen("comfortModal", false); } catch (e) {}
    }

    const restore = prevFocus;
    prevFocus = null;
    if (restore && restore.isConnected !== false && typeof restore.focus === "function") {
      try { restore.focus(); } catch (e) {}
    }
    if (!(opts && opts.silent)) {
      announcePolite("Comfort Settings closed");
    }
    return true;
  }

  function togglePanel(triggerEl) {
    return panelOpen ? closePanel() : openPanel(triggerEl);
  }

  function subscribeAccess() {
    if (unsubAccess || !SD.Access || typeof SD.Access.onChange !== "function") return;
    unsubAccess = SD.Access.onChange((cur) => {
      if (!cur || !cur.captions) {
        if (activePlayer()) clearCaption();
      }
      if (panelOpen) renderPanel();
    });
  }

  subscribeAccess();

  SD.Captions = Captions;
  SD.ComfortPanel = {
    RATES,
    TOGGLES,
    open: openPanel,
    close: closePanel,
    toggle: togglePanel,
    isOpen: () => panelOpen,
    getState,
    set: setPref,
    render: renderPanel
  };
})(typeof window !== "undefined" ? window : globalThis);

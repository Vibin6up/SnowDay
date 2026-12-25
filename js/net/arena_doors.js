/* Snow Day net: Snowball Arena dual door selector (SD.ArenaDoors).
   Classic script on window.SD (IIFE, "use strict", no bundler/modules); also module.exports for Node.
   Side-by-side doors: "Snow Pals Co-op" vs "Friendly Fort Toss".
   Invariants:
     - If ANY player has calmMode === true, silently auto-steers to "Snow Pals Co-op"
       with neutral copy ("Snow Pals Co-op is starting!") — never names who or why.
     - Solo fallback with Snow Buddies when mp_snowball flag is off or on long-poll/ghost transport.
     - Keyboard/switch/touch friendly (>=44px targets, ARIA labels, Escape closes, reduceMotion safe).
     - Zero win/lose words anywhere. */
(function (root) {
  "use strict";

  var COPY = Object.freeze({
    title: "Snowball Arena",
    closeLabel: "Close Arena Doors",
    coopTitle: "Snow Pals Co-op",
    coopTag: "Build one big fort together with snow pals!",
    versusTitle: "Friendly Fort Toss",
    versusTag: "Two cozy forts tossing fluffy snowballs!",
    calmNotice: "Snow Pals Co-op is starting!",
    soloNotice: "Playing with Snow Buddies!",
    soloBadge: "Snow Buddies ready"
  });

  function readFlag(opts) {
    if (opts && opts.flag !== undefined) return String(opts.flag);
    var sd = (root && root.SD) || (typeof window !== "undefined" && window && window.SD) || null;
    if (sd && sd.Account && sd.Account.config && sd.Account.config.flags && sd.Account.config.flags.mp_snowball != null) {
      return String(sd.Account.config.flags.mp_snowball);
    }
    if (sd && sd.Flags && sd.Flags.mp_snowball != null) {
      return String(sd.Flags.mp_snowball);
    }
    return "off";
  }

  function resolveAvailability(opts) {
    var o = opts || {};
    var flag = readFlag(o).toLowerCase();
    var live = o.live || null;
    var transport = o.transport !== undefined
      ? String(o.transport || "none").toLowerCase()
      : (live && typeof live.getTransport === "function" ? String(live.getTransport() || "none").toLowerCase() : "none");
    var liveMode = o.liveMode !== undefined
      ? String(o.liveMode || "").toLowerCase()
      : (live && typeof live.getMode === "function" ? String(live.getMode() || "").toLowerCase() : "");

    var flagOn = flag === "on" || flag === "1" || flag === "true" || flag === "live";
    var rtOk = (transport === "ws" || transport === "loop") && liveMode !== "saved" && liveMode !== "solo" && liveMode !== "ghost";
    var multiplayer = flagOn && rtOk;

    return {
      multiplayer: multiplayer,
      soloOnly: !multiplayer,
      flag: flag,
      transport: transport,
      notice: multiplayer ? "" : COPY.soloNotice
    };
  }

  function hasAnyCalmPlayer(players, localCalm) {
    if (localCalm) return true;
    if (!Array.isArray(players)) return false;
    for (var i = 0; i < players.length; i++) {
      if (players[i] && players[i].calmMode === true) return true;
    }
    return false;
  }

  /** Resolve door choice silently: never names who or why Calm Mode steered the lobby. */
  function resolveLobbySelection(requestedMode, players, localCalm, availability) {
    var wantVersus = requestedMode === "versus";
    var steered = hasAnyCalmPlayer(players, !!localCalm);
    var avail = availability || { multiplayer: true, soloOnly: false };
    var mode = steered ? "coop" : (wantVersus ? "versus" : "coop");
    var notice = "";
    if (steered) notice = COPY.calmNotice;
    else if (avail.soloOnly) notice = COPY.soloNotice;

    return {
      mode: mode,
      autoSteered: steered,
      solo: !!avail.soloOnly,
      notice: notice
    };
  }

  function detectReduceMotion(opts) {
    if (opts && opts.reduceMotion != null) return !!opts.reduceMotion;
    var sd = (root && root.SD) || (typeof window !== "undefined" && window && window.SD) || null;
    if (sd && sd.Engine && sd.Engine.reduceMotion) return true;
    try {
      if (typeof window !== "undefined" && window.matchMedia &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
    } catch (e) { /* ignore */ }
    return false;
  }

  function setStyles(el, css) {
    if (el && el.style) el.style.cssText = css;
  }

  /** Mount dual side-by-side Snowball Arena doors into containerEl. */
  function mount(containerEl, opts) {
    var o = opts || {};
    var doc = o.document || (typeof document !== "undefined" ? document : null);
    var win = o.window || (typeof window !== "undefined" ? window : null);

    var players = Array.isArray(o.players) ? o.players.slice() : (Array.isArray(o.seats) ? o.seats.slice() : []);
    var localCalm = !!o.calmMode;
    var reduceMotion = detectReduceMotion(o);
    var availability = resolveAvailability(o);
    var selectedMode = hasAnyCalmPlayer(players, localCalm) ? "coop" : (o.initialMode === "versus" ? "versus" : "coop");
    var closed = false;

    function currentResolution(requested) {
      return resolveLobbySelection(requested != null ? requested : selectedMode, players, localCalm, availability);
    }

    function notifySelect(requested) {
      var res = currentResolution(requested);
      selectedMode = res.mode;
      syncUI();
      if (typeof o.onSelect === "function") {
        o.onSelect(res.mode, res);
      }
      return res;
    }

    // Headless fallback if no DOM is provided.
    if (!containerEl || !doc) {
      return {
        el: null,
        select: notifySelect,
        updatePlayers: function (nextPlayers, nextLocalCalm) {
          players = Array.isArray(nextPlayers) ? nextPlayers.slice() : [];
          if (nextLocalCalm !== undefined) localCalm = !!nextLocalCalm;
          var r = currentResolution();
          selectedMode = r.mode;
          return r;
        },
        updateAvailability: function (nextOpts) {
          availability = resolveAvailability(Object.assign({}, o, nextOpts || {}));
          return availability;
        },
        getState: function () {
          var r = currentResolution();
          return {
            selectedMode: r.mode,
            autoSteered: r.autoSteered,
            solo: r.solo,
            notice: r.notice,
            reduceMotion: reduceMotion,
            closed: closed
          };
        },
        close: function () {
          if (closed) return;
          closed = true;
          if (typeof o.onClose === "function") o.onClose();
        },
        destroy: function () { closed = true; }
      };
    }

    var motionCss = reduceMotion ? "transition:none;" : "transition:transform 140ms ease,box-shadow 140ms ease;";

    var overlay = doc.createElement("div");
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", COPY.title);
    overlay.setAttribute("data-sd-arena-doors", "1");
    setStyles(
      overlay,
      "display:flex;flex-direction:column;gap:14px;padding:18px;border-radius:24px;" +
      "background:var(--snow,#fdf8ec);border:4px solid var(--ink,#1d2b4f);" +
      "box-shadow:0 8px 0 var(--ink,#1d2b4f);color:var(--ink,#1d2b4f);" +
      "font-family:var(--display,system-ui,sans-serif);max-width:680px;width:100%;box-sizing:border-box;"
    );

    var header = doc.createElement("div");
    setStyles(header, "display:flex;align-items:center;justify-content:space-between;gap:12px;");

    var title = doc.createElement("h2");
    title.textContent = COPY.title;
    setStyles(title, "margin:0;font-size:1.35rem;line-height:1.2;color:var(--ink,#1d2b4f);");
    header.appendChild(title);

    var closeBtn = doc.createElement("button");
    closeBtn.type = "button";
    closeBtn.textContent = "×";
    closeBtn.setAttribute("aria-label", COPY.closeLabel);
    setStyles(
      closeBtn,
      "min-width:48px;min-height:48px;width:48px;height:48px;border-radius:999px;" +
      "border:3px solid var(--ink,#1d2b4f);background:#ffffff;color:var(--ink,#1d2b4f);" +
      "font:800 1.4rem/1 var(--display,system-ui,sans-serif);cursor:pointer;" +
      "box-shadow:0 3px 0 var(--ink,#1d2b4f);" + motionCss
    );
    header.appendChild(closeBtn);
    overlay.appendChild(header);

    var noticeEl = doc.createElement("div");
    noticeEl.setAttribute("role", "status");
    noticeEl.setAttribute("aria-live", "polite");
    noticeEl.setAttribute("data-sd-arena-notice", "1");
    setStyles(
      noticeEl,
      "padding:10px 14px;border-radius:14px;background:#e8f3ff;" +
      "border:2.5px solid var(--ink,#1d2b4f);font-weight:700;font-size:1rem;" +
      "text-align:center;color:var(--ink,#1d2b4f);"
    );
    overlay.appendChild(noticeEl);

    var row = doc.createElement("div");
    row.setAttribute("data-sd-arena-row", "1");
    setStyles(
      row,
      "display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;align-items:stretch;"
    );

    function makeDoor(doorMode, iconText, labelText, descText, accentBg) {
      var btn = doc.createElement("button");
      btn.type = "button";
      btn.setAttribute("data-door-mode", doorMode);
      btn.setAttribute("aria-label", labelText);
      setStyles(
        btn,
        "display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;" +
        "min-width:44px;min-height:152px;padding:18px 14px;border-radius:20px;cursor:pointer;" +
        "border:3.5px solid var(--ink,#1d2b4f);background:" + accentBg + ";" +
        "color:var(--ink,#1d2b4f);text-align:center;font-family:var(--display,system-ui,sans-serif);" +
        "box-shadow:0 5px 0 var(--ink,#1d2b4f);" + motionCss
      );

      var icon = doc.createElement("span");
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = iconText;
      setStyles(icon, "font-size:2.1rem;line-height:1;");
      btn.appendChild(icon);

      var nameEl = doc.createElement("span");
      nameEl.textContent = labelText;
      setStyles(nameEl, "font-size:1.12rem;font-weight:800;line-height:1.2;");
      btn.appendChild(nameEl);

      var tagEl = doc.createElement("span");
      tagEl.textContent = descText;
      setStyles(tagEl, "font-size:0.92rem;font-weight:600;line-height:1.3;opacity:0.9;");
      btn.appendChild(tagEl);

      var pillEl = doc.createElement("span");
      pillEl.setAttribute("aria-hidden", "true");
      pillEl.setAttribute("data-door-pill", doorMode);
      setStyles(
        pillEl,
        "display:none;margin-top:4px;padding:4px 10px;border-radius:999px;" +
        "background:#ffffff;border:2px solid var(--ink,#1d2b4f);font-size:0.8rem;font-weight:800;"
      );
      btn.appendChild(pillEl);

      return { btn: btn, pill: pillEl };
    }

    var coopDoor = makeDoor("coop", "🤝", COPY.coopTitle, COPY.coopTag, "#d7eeff");
    var versusDoor = makeDoor("versus", "⛄", COPY.versusTitle, COPY.versusTag, "#fff1c7");
    row.appendChild(coopDoor.btn);
    row.appendChild(versusDoor.btn);
    overlay.appendChild(row);

    function syncUI() {
      var res = currentResolution();
      var steered = res.autoSteered;
      overlay.setAttribute("data-selected-mode", res.mode);
      overlay.setAttribute("data-solo", res.solo ? "1" : "0");
      overlay.setAttribute("data-reduce-motion", reduceMotion ? "1" : "0");

      if (res.notice) {
        noticeEl.textContent = res.notice;
        if (noticeEl.style) noticeEl.style.display = "block";
      } else {
        noticeEl.textContent = "";
        if (noticeEl.style) noticeEl.style.display = "none";
      }

      coopDoor.btn.setAttribute("aria-pressed", res.mode === "coop" ? "true" : "false");
      versusDoor.btn.setAttribute("aria-pressed", res.mode === "versus" ? "true" : "false");

      // Keep ARIA labels neutral: never reveal who or why the lobby shifted to Co-op.
      coopDoor.btn.setAttribute(
        "aria-label",
        res.solo ? COPY.coopTitle + " — " + COPY.soloBadge : COPY.coopTitle
      );
      versusDoor.btn.setAttribute(
        "aria-label",
        steered
          ? COPY.versusTitle + " — " + COPY.calmNotice
          : (res.solo ? COPY.versusTitle + " — " + COPY.soloBadge : COPY.versusTitle)
      );
      if (steered) {
        versusDoor.btn.setAttribute("aria-disabled", "true");
        if (versusDoor.btn.style) versusDoor.btn.style.opacity = "0.62";
      } else {
        versusDoor.btn.removeAttribute("aria-disabled");
        if (versusDoor.btn.style) versusDoor.btn.style.opacity = "1";
      }

      if (res.solo) {
        coopDoor.pill.textContent = COPY.soloBadge;
        versusDoor.pill.textContent = COPY.soloBadge;
        if (coopDoor.pill.style) coopDoor.pill.style.display = "inline-block";
        if (versusDoor.pill.style) versusDoor.pill.style.display = "inline-block";
      } else {
        coopDoor.pill.textContent = "";
        versusDoor.pill.textContent = "";
        if (coopDoor.pill.style) coopDoor.pill.style.display = "none";
        if (versusDoor.pill.style) versusDoor.pill.style.display = "none";
      }
    }

    function onCoopClick() {
      if (closed) return;
      notifySelect("coop");
    }

    function onVersusClick() {
      if (closed) return;
      notifySelect("versus");
    }

    function close() {
      if (closed) return;
      closed = true;
      detachListeners();
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      if (typeof o.onClose === "function") o.onClose();
    }

    function onKeyDown(e) {
      if (closed || !e) return;
      var k = e.key;
      if (k === "Escape") {
        if (typeof e.preventDefault === "function") e.preventDefault();
        close();
      } else if (k === "ArrowLeft") {
        if (typeof e.preventDefault === "function") e.preventDefault();
        if (typeof coopDoor.btn.focus === "function") coopDoor.btn.focus();
      } else if (k === "ArrowRight") {
        if (typeof e.preventDefault === "function") e.preventDefault();
        if (typeof versusDoor.btn.focus === "function") versusDoor.btn.focus();
      }
    }

    function detachListeners() {
      coopDoor.btn.removeEventListener("click", onCoopClick);
      versusDoor.btn.removeEventListener("click", onVersusClick);
      closeBtn.removeEventListener("click", close);
      overlay.removeEventListener("keydown", onKeyDown);
      if (win && typeof win.removeEventListener === "function") {
        win.removeEventListener("keydown", onKeyDown);
      }
    }

    coopDoor.btn.addEventListener("click", onCoopClick);
    versusDoor.btn.addEventListener("click", onVersusClick);
    closeBtn.addEventListener("click", close);
    overlay.addEventListener("keydown", onKeyDown);
    if (win && typeof win.addEventListener === "function") {
      win.addEventListener("keydown", onKeyDown);
    }

    syncUI();
    containerEl.appendChild(overlay);

    return {
      el: overlay,
      coopButton: coopDoor.btn,
      versusButton: versusDoor.btn,
      closeButton: closeBtn,
      noticeEl: noticeEl,
      select: notifySelect,
      updatePlayers: function (nextPlayers, nextLocalCalm) {
        players = Array.isArray(nextPlayers) ? nextPlayers.slice() : [];
        if (nextLocalCalm !== undefined) localCalm = !!nextLocalCalm;
        var res = currentResolution();
        selectedMode = res.mode;
        syncUI();
        return res;
      },
      updateAvailability: function (nextOpts) {
        availability = resolveAvailability(Object.assign({}, o, nextOpts || {}));
        syncUI();
        return availability;
      },
      getState: function () {
        var res = currentResolution();
        return {
          selectedMode: res.mode,
          autoSteered: res.autoSteered,
          solo: res.solo,
          notice: res.notice,
          reduceMotion: reduceMotion,
          closed: closed
        };
      },
      close: close,
      destroy: close
    };
  }

  var api = {
    COPY: COPY,
    resolveAvailability: resolveAvailability,
    resolveLobbySelection: resolveLobbySelection,
    hasAnyCalmPlayer: hasAnyCalmPlayer,
    detectReduceMotion: detectReduceMotion,
    mount: mount
  };

  if (typeof window !== "undefined" && window) {
    window.SD = window.SD || {};
    window.SD.ArenaDoors = api;
  } else if (root && root.window === root) {
    root.SD = root.SD || {};
    root.SD.ArenaDoors = api;
  }
  if (typeof module !== "undefined" && module && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);

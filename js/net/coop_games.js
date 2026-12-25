/* Snow Day net: Live Co-Op Shared Moments (SD.CoopGames) — M-36, M-37, M-38.
   Classic script on window.SD (IIFE, "use strict", iOS 15.4 compatible); also module.exports for Node.
   100% lazy-loaded ONLY via NET_SCRIPTS in js/main.js — zero pilot payload.
   Strictly inert when !(SD.Live && isLive): zero DOM injected, zero styles, zero timers, zero sockets.
   Invariants (D60 / D73):
     - sharedOnly: true — shared class progress ONLY (zero per-child rankings, zero leaderboards).
     - Zero chat, zero free text, zero inputs, zero visible grade levels.
     - Never emits a paused or question state; excludes invisible/ghost staff (vis === 1) from counts.
     - reduceMotion & calmMode safe; zero WebGL draw calls added. */
(function (root) {
  "use strict";

  var STYLE_ID = "sd-coop-style";
  var PILL_ID = "sdCoopPill";
  var STATE_TOWN = 0;
  var STATE_GAME = 1;
  var ACT_JOIN_EVENT = 8;
  var CHANGED_TREE = 5;
  var ACT_SEND_MIN_MS = 1200;

  var ACTIVITIES = Object.freeze({
    skating: Object.freeze({
      id: "skating",
      code: "M-36",
      title: "Skate Together",
      icon: "⛸️",
      unit: "spins",
      goal: 6,
      detail: 1,
      placement: "bottom-left",
      accent: "#2d9ae6",
      fill: "linear-gradient(90deg,#56c2ff,#2d9ae6)",
      bg: "linear-gradient(180deg,rgba(255,255,255,.96),rgba(225,244,255,.95))",
      celebrate: "Class Rink Sparkle! +1 🎄"
    }),
    cocoa: Object.freeze({
      id: "cocoa",
      code: "M-37",
      title: "Co-op Cocoa",
      icon: "☕",
      unit: "mugs",
      goal: 8,
      detail: 2,
      placement: "bottom-left",
      accent: "#c96a2b",
      fill: "linear-gradient(90deg,#ffb85c,#e07834)",
      bg: "linear-gradient(180deg,rgba(255,252,245,.96),rgba(255,237,214,.95))",
      celebrate: "Class Cocoa Cheers! +1 🎄"
    }),
    studio: Object.freeze({
      id: "studio",
      code: "M-38",
      title: "Jam Session",
      icon: "🎵",
      unit: "beats",
      goal: 8,
      detail: 3,
      placement: "top-right",
      accent: "#8354e8",
      fill: "linear-gradient(90deg,#b788ff,#7d52e6)",
      bg: "linear-gradient(180deg,rgba(252,248,255,.96),rgba(238,226,255,.95))",
      celebrate: "Class Jam Encore! +1 🎄"
    })
  });

  var CSS = [
    "#" + PILL_ID + "{position:fixed;z-index:24;pointer-events:none;box-sizing:border-box;width:236px;max-width:calc(100vw - 24px);padding:8px 12px 9px;border-radius:18px;border:3px solid var(--ink,#1d2b4f);background:var(--coop-bg,rgba(253,248,236,.95));color:var(--ink,#1d2b4f);box-shadow:0 4px 0 var(--ink,#1d2b4f),0 10px 20px rgba(22,40,92,.18);font-family:var(--display,Fredoka,Andika,system-ui,sans-serif);user-select:none;}",
    "#" + PILL_ID + "[data-placement='bottom-left']{left:16px;bottom:calc(env(safe-area-inset-bottom,0px) + 16px);}",
    "#" + PILL_ID + "[data-placement='top-right']{right:16px;top:calc(env(safe-area-inset-top,0px) + 82px);}",
    "#" + PILL_ID + ".is-goal{background:linear-gradient(180deg,#fffbe8,#ffeaa8);border-color:#2b6f47;box-shadow:0 4px 0 #2b6f47,0 0 18px rgba(255,207,74,.45);}",
    "#" + PILL_ID + " .sd-coop-row{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:5px;}",
    "#" + PILL_ID + " .sd-coop-title{display:inline-flex;align-items:center;gap:5px;font-weight:800;font-size:14px;line-height:1.1;white-space:nowrap;}",
    "#" + PILL_ID + " .sd-coop-meter{padding:2px 7px;border-radius:999px;background:#fff;border:2px solid var(--ink,#1d2b4f);font-size:12px;font-weight:800;line-height:1.15;font-variant-numeric:tabular-nums;white-space:nowrap;}",
    "#" + PILL_ID + ".is-goal .sd-coop-meter{background:#e4f8ec;border-color:#2b6f47;color:#1e663b;}",
    "#" + PILL_ID + " .sd-coop-track{position:relative;height:9px;border-radius:999px;background:rgba(29,43,79,.12);border:1.5px solid var(--ink,#1d2b4f);overflow:hidden;margin-bottom:4px;}",
    "#" + PILL_ID + " .sd-coop-fill{height:100%;width:0%;border-radius:999px;background:var(--coop-fill,#2d9ae6);transition:width .24s ease;}",
    "#" + PILL_ID + ".is-goal .sd-coop-fill{background:linear-gradient(90deg,#ffd24d,#43b874);}",
    "#" + PILL_ID + " .sd-coop-sub{font-size:11.5px;font-weight:700;line-height:1.15;color:var(--ink-2,#3f527a);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}",
    "#" + PILL_ID + ".is-goal .sd-coop-sub{color:#1e663b;}",
    "#" + PILL_ID + " .sd-coop-sparks{position:absolute;inset:-6px;pointer-events:none;overflow:visible;}",
    "#" + PILL_ID + " .sd-coop-spark{position:absolute;font-size:13px;line-height:1;opacity:0;animation:sdCoopSpark 1.1s ease-out forwards;}",
    "#" + PILL_ID + "[data-reduce-motion='1'] .sd-coop-fill{transition:none;}",
    "#" + PILL_ID + "[data-reduce-motion='1'] .sd-coop-spark,#" + PILL_ID + "[data-calm='1'] .sd-coop-spark{display:none;animation:none;}",
    "@keyframes sdCoopSpark{0%{opacity:0;transform:translate(0,4px) scale(.6)}25%{opacity:1;transform:translate(var(--sx,0px),var(--sy,-12px)) scale(1.1)}100%{opacity:0;transform:translate(var(--sx2,0px),var(--sy2,-24px)) scale(.8)}}",
    "@media(max-height:760px){#" + PILL_ID + "[data-placement='top-right']{top:calc(env(safe-area-inset-top,0px) + 74px);}}",
    "@media(max-width:640px){#" + PILL_ID + "{width:202px;padding:6px 10px 7px;border-width:2.5px;}#" + PILL_ID + "[data-placement='bottom-left']{left:10px;bottom:calc(env(safe-area-inset-bottom,0px) + 78px);}#" + PILL_ID + "[data-placement='top-right']{right:10px;top:calc(env(safe-area-inset-top,0px) + 70px);}#" + PILL_ID + " .sd-coop-title{font-size:13px;}#" + PILL_ID + " .sd-coop-sub{font-size:11px;}}",
    "@media(prefers-reduced-motion:reduce){#" + PILL_ID + " .sd-coop-fill{transition:none;}#" + PILL_ID + " .sd-coop-spark{display:none;animation:none;}}"
  ].join("\n");

  function getSD() {
    if (typeof window !== "undefined" && window && window.SD) return window.SD;
    return (root && root.SD) || (root && root.window && root.window.SD) || {};
  }

  function isLiveNow(liveObj) {
    var SD = getSD();
    var live = liveObj !== undefined ? liveObj : (SD && SD.Live);
    if (!live) return false;
    if (typeof live.isLive === "function") return !!live.isLive();
    if (typeof live.getState === "function") return live.getState() === "live";
    return false;
  }

  function detectCalm(opts, SD) {
    if (opts && (opts.calm === true || opts.calmMode === true)) return true;
    if (SD && SD.save && SD.save.settings && SD.save.settings.calmMode) return true;
    if (SD && SD.Access && typeof SD.Access.is === "function" && SD.Access.is("sensoryCalm")) return true;
    return false;
  }

  function detectReduceMotion(opts, SD) {
    if (opts && opts.reduceMotion === true) return true;
    if (detectCalm(opts, SD)) return true;
    if (SD && SD.E && SD.E.reduceMotion) return true;
    try {
      if (typeof window !== "undefined" && window.matchMedia &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        return true;
      }
    } catch (e) { /* ignore */ }
    return false;
  }

  function countVisibleClassmates(live) {
    if (!live) return 0;
    if (typeof live.getRemotes === "function") {
      var list = live.getRemotes() || [];
      var n = 0;
      for (var i = 0; i < list.length; i++) {
        var r = list[i];
        if (!r || r.invisible || r.vis === 1) continue;
        n++;
      }
      return n;
    }
    if (typeof live.neighborCount === "function") {
      var cnt = Number(live.neighborCount());
      return Number.isFinite(cnt) && cnt > 0 ? Math.floor(cnt) : 0;
    }
    return 0;
  }

  function ensureStyle(doc) {
    if (!doc || !doc.createElement) return;
    if (typeof doc.getElementById === "function" && doc.getElementById(STYLE_ID)) return;
    var el = doc.createElement("style");
    el.id = STYLE_ID;
    el.textContent = CSS;
    var parent = doc.head || doc.body || doc.documentElement;
    if (parent && typeof parent.appendChild === "function") parent.appendChild(el);
  }

  function protoCode(SD, group, key, fallback) {
    var P = SD && SD.NetProto;
    if (P && P[group] && typeof P[group][key] === "number") return P[group][key];
    return fallback;
  }

  var active = null;
  var pendingTreeTicks = 0;

  function supports(gameId) {
    return !!(gameId && Object.prototype.hasOwnProperty.call(ACTIVITIES, String(gameId)));
  }

  function listActivities() {
    return [ACTIVITIES.skating, ACTIVITIES.cocoa, ACTIVITIES.studio];
  }

  function getActivity(gameId) {
    return supports(gameId) ? ACTIVITIES[String(gameId)] : null;
  }

  function buildInertState() {
    return {
      mounted: false,
      inert: true,
      sharedOnly: true,
      gameId: null,
      code: null,
      title: "",
      progress: 0,
      goal: 0,
      classmates: 0,
      milestones: 0,
      treeTicked: false,
      celebrating: false,
      sparkleActive: false,
      reduceMotion: false,
      calm: false,
      placement: ""
    };
  }

  function mount(gameId, opts) {
    var o = opts || {};
    var SD = getSD();
    var act = getActivity(gameId);
    var live = o.live !== undefined ? o.live : (SD && SD.Live);

    // Strictly inert offline, on pilot /, or for unsupported games.
    if (!act || !isLiveNow(live)) {
      if (active) unmount();
      return null;
    }

    if (active) unmount();

    var doc = o.document !== undefined ? o.document : (typeof document !== "undefined" ? document : null);
    var calm = detectCalm(o, SD);
    var reduceMotion = detectReduceMotion(o, SD);
    var goal = Math.max(1, Math.min(24, Math.floor(Number(o.goal) || act.goal)));
    var placement = (o.placement === "top-right" || o.placement === "bottom-left") ? o.placement : act.placement;
    var nowFn = typeof o.now === "function" ? o.now : function () { return Date.now(); };
    var setT = typeof o.setTimeout === "function" ? o.setTimeout : setTimeout;
    var clrT = typeof o.clearTimeout === "function" ? o.clearTimeout : clearTimeout;

    var st = {
      mounted: true,
      inert: false,
      sharedOnly: true,
      gameId: act.id,
      code: act.code,
      title: act.title,
      icon: act.icon,
      detail: act.detail,
      progress: 0,
      goal: goal,
      classmates: countVisibleClassmates(live),
      milestones: 0,
      treeTicked: false,
      celebrating: false,
      sparkleActive: false,
      reduceMotion: reduceMotion,
      calm: calm,
      placement: placement,
      lastActSentMs: -1e9,
      sparkTimer: 0,
      live: live,
      doc: doc,
      onTreeTick: typeof o.onTreeTick === "function" ? o.onTreeTick : null,
      onCelebrate: typeof o.onCelebrate === "function" ? o.onCelebrate : null,
      el: null,
      meterEl: null,
      fillEl: null,
      subEl: null,
      sparksEl: null,
      unsubs: []
    };

    // Update safe closed-set activity presence (STATE.GAME, detail = 1|2|3).
    if (typeof live.sendState === "function") {
      try {
        live.sendState(protoCode(SD, "STATE", "GAME", STATE_GAME), act.detail);
      } catch (e) { /* safe guard */ }
    }

    // Build compact non-overlapping pill DOM only while live.
    if (doc && doc.body && typeof doc.createElement === "function") {
      ensureStyle(doc);
      var existing = typeof doc.getElementById === "function" ? doc.getElementById(PILL_ID) : null;
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);

      var pill = doc.createElement("aside");
      pill.id = PILL_ID;
      pill.setAttribute("role", "status");
      pill.setAttribute("aria-live", "polite");
      pill.setAttribute("data-coop-game", act.id);
      pill.setAttribute("data-coop-code", act.code);
      pill.setAttribute("data-shared-only", "1");
      pill.setAttribute("data-placement", placement);
      pill.setAttribute("data-reduce-motion", reduceMotion ? "1" : "0");
      pill.setAttribute("data-calm", calm ? "1" : "0");
      if (pill.style && typeof pill.style.setProperty === "function") {
        pill.style.setProperty("--coop-bg", act.bg);
        pill.style.setProperty("--coop-fill", act.fill);
      }

      var row = doc.createElement("div");
      row.className = "sd-coop-row";

      var titleSpan = doc.createElement("span");
      titleSpan.className = "sd-coop-title";
      titleSpan.textContent = act.icon + " " + act.title;

      var meterSpan = doc.createElement("span");
      meterSpan.className = "sd-coop-meter";

      row.appendChild(titleSpan);
      row.appendChild(meterSpan);

      var track = doc.createElement("div");
      track.className = "sd-coop-track";
      track.setAttribute("aria-hidden", "true");
      var fill = doc.createElement("div");
      fill.className = "sd-coop-fill";
      track.appendChild(fill);

      var sub = doc.createElement("div");
      sub.className = "sd-coop-sub";

      var sparks = doc.createElement("div");
      sparks.className = "sd-coop-sparks";
      sparks.setAttribute("aria-hidden", "true");

      pill.appendChild(row);
      pill.appendChild(track);
      pill.appendChild(sub);
      pill.appendChild(sparks);
      doc.body.appendChild(pill);

      st.el = pill;
      st.meterEl = meterSpan;
      st.fillEl = fill;
      st.subEl = sub;
      st.sparksEl = sparks;
    }

    function render() {
      if (!st.mounted) return;
      st.classmates = countVisibleClassmates(st.live);
      var pct = Math.max(0, Math.min(100, Math.round((st.progress / st.goal) * 100)));
      if (!st.el) return;

      st.el.className = st.celebrating ? "is-goal" : "";
      if (st.meterEl) {
        st.meterEl.textContent = st.celebrating
          ? "Class Goal!"
          : ("Class " + Math.min(st.progress, st.goal) + "/" + st.goal);
      }
      if (st.fillEl && st.fillEl.style) {
        st.fillEl.style.width = pct + "%";
      }
      if (st.subEl) {
        if (st.celebrating) {
          st.subEl.textContent = act.celebrate;
        } else if (st.classmates > 0) {
          st.subEl.textContent = "Shared with " + st.classmates + (st.classmates === 1 ? " classmate" : " classmates");
        } else {
          st.subEl.textContent = "Shared class progress";
        }
      }
    }

    function triggerSparkles() {
      if (!st.sparksEl || !st.doc || st.reduceMotion || st.calm) {
        st.sparkleActive = false;
        return;
      }
      st.sparkleActive = true;
      st.sparksEl.innerHTML = "";
      var glyphs = ["✨", "⭐", "❄️", "🎄", "✨"];
      var offsets = [
        { left: "12%", top: "6px", sx: "-6px", sy: "-12px", sx2: "-10px", sy2: "-24px" },
        { left: "34%", top: "2px", sx: "2px", sy: "-14px", sx2: "4px", sy2: "-26px" },
        { left: "58%", top: "4px", sx: "-2px", sy: "-12px", sx2: "-4px", sy2: "-24px" },
        { left: "80%", top: "6px", sx: "6px", sy: "-12px", sx2: "10px", sy2: "-22px" },
        { left: "90%", top: "14px", sx: "8px", sy: "-8px", sx2: "14px", sy2: "-18px" }
      ];
      for (var i = 0; i < offsets.length; i++) {
        var sp = st.doc.createElement("span");
        sp.className = "sd-coop-spark";
        sp.textContent = glyphs[i % glyphs.length];
        if (sp.style) {
          sp.style.left = offsets[i].left;
          sp.style.top = offsets[i].top;
          if (typeof sp.style.setProperty === "function") {
            sp.style.setProperty("--sx", offsets[i].sx);
            sp.style.setProperty("--sy", offsets[i].sy);
            sp.style.setProperty("--sx2", offsets[i].sx2);
            sp.style.setProperty("--sy2", offsets[i].sy2);
          }
        }
        st.sparksEl.appendChild(sp);
      }
      if (st.sparkTimer) clrT(st.sparkTimer);
      st.sparkTimer = setT(function () {
        st.sparkTimer = 0;
        st.sparkleActive = false;
        if (st.sparksEl) st.sparksEl.innerHTML = "";
      }, 1200);
    }

    function celebrateMilestone() {
      st.milestones += 1;
      st.celebrating = true;

      // Gentle calm-safe audio chime (optional)
      try {
        var curSD = getSD();
        if (curSD.A && curSD.A.sfx) {
          if (st.calm || st.reduceMotion) {
            if (curSD.A.sfx.chime) curSD.A.sfx.chime();
          } else if (curSD.A.sfx.sparkle) {
            curSD.A.sfx.sparkle();
          } else if (curSD.A.sfx.chime) {
            curSD.A.sfx.chime();
          }
        }
      } catch (e) { /* audio optional */ }

      triggerSparkles();

      // Neighborhood Tree light tick (at most 1 per game session to keep tree pacing steady).
      if (!st.treeTicked) {
        st.treeTicked = true;
        var curSD2 = getSD();
        var nbhd = curSD2 && curSD2.NeighborhoodUI;
        var nbhdMounted = !!(nbhd && typeof nbhd.getState === "function" && nbhd.getState().mounted);
        if (nbhdMounted && typeof nbhd.advanceTreeProgress === "function") {
          try { nbhd.advanceTreeProgress(1); } catch (e) { /* ignore */ }
        } else {
          pendingTreeTicks += 1;
        }
        if (st.live && typeof st.live.sendChanged === "function") {
          try {
            st.live.sendChanged(protoCode(curSD2, "CHANGED", "TREE", CHANGED_TREE), st.milestones);
          } catch (e) { /* ignore */ }
        }
        if (st.onTreeTick) {
          try { st.onTreeTick({ gameId: st.gameId, delta: 1, milestones: st.milestones }); } catch (e) { /* ignore */ }
        }
      }

      if (st.onCelebrate) {
        try {
          st.onCelebrate({
            gameId: st.gameId,
            milestones: st.milestones,
            calm: st.calm,
            reduceMotion: st.reduceMotion,
            sparkleActive: st.sparkleActive
          });
        } catch (e) { /* ignore */ }
      }
    }

    function advance(amount, fromRemote) {
      if (!st.mounted) return null;
      if (!isLiveNow(st.live)) {
        unmount();
        return null;
      }
      var n = Math.floor(Number(amount));
      if (!Number.isFinite(n) || n <= 0) n = 1;
      if (n > 10) n = 10;

      var prev = st.progress;
      st.progress = Math.min(st.goal, st.progress + n);

      if (!fromRemote && st.live && typeof st.live.sendAct === "function") {
        var tNow = nowFn();
        if (tNow - st.lastActSentMs >= ACT_SEND_MIN_MS) {
          st.lastActSentMs = tNow;
          try {
            st.live.sendAct(protoCode(getSD(), "ACT", "JOIN_EVENT", ACT_JOIN_EVENT), 0, st.detail);
          } catch (e) { /* ignore */ }
        }
      }

      if (prev < st.goal && st.progress >= st.goal) {
        celebrateMilestone();
      }
      render();
      return snapshot(st);
    }

    // Subscribe to live roster / act / state updates safely.
    if (typeof live.on === "function") {
      var onRosterChange = function () { render(); };
      var onAct = function (ev) {
        if (!st.mounted || !ev) return;
        var joinCode = protoCode(getSD(), "ACT", "JOIN_EVENT", ACT_JOIN_EVENT);
        if (ev.action === joinCode && ev.arg === st.detail) {
          advance(1, true);
        }
      };
      var onLiveState = function (next) {
        if (next === "off") unmount();
      };
      live.on("join", onRosterChange);
      live.on("leave", onRosterChange);
      live.on("act", onAct);
      live.on("state", onLiveState);
      st.unsubs.push(function () {
        if (typeof live.off === "function") {
          live.off("join", onRosterChange);
          live.off("leave", onRosterChange);
          live.off("act", onAct);
          live.off("state", onLiveState);
        }
      });
    }

    st.advance = advance;
    st.render = render;
    st.clearTimer = function () {
      if (st.sparkTimer) {
        clrT(st.sparkTimer);
        st.sparkTimer = 0;
      }
    };

    active = st;
    render();
    return snapshot(st);
  }

  function snapshot(st) {
    if (!st || !st.mounted) return buildInertState();
    return {
      mounted: true,
      inert: false,
      sharedOnly: true,
      gameId: st.gameId,
      code: st.code,
      title: st.title,
      progress: st.progress,
      goal: st.goal,
      classmates: st.classmates,
      milestones: st.milestones,
      treeTicked: st.treeTicked,
      celebrating: st.celebrating,
      sparkleActive: st.sparkleActive,
      reduceMotion: st.reduceMotion,
      calm: st.calm,
      placement: st.placement
    };
  }

  function tick(amount) {
    if (!active || !active.mounted) return null;
    return active.advance(amount == null ? 1 : amount, false);
  }

  function unmount(expectedGameId) {
    if (!active) return false;
    if (expectedGameId && active.gameId !== String(expectedGameId)) return false;
    var st = active;
    active = null;
    st.mounted = false;
    st.sparkleActive = false;
    st.clearTimer();
    for (var i = 0; i < st.unsubs.length; i++) {
      try { st.unsubs[i](); } catch (e) { /* ignore */ }
    }
    st.unsubs.length = 0;
    if (st.el && st.el.parentNode) {
      st.el.parentNode.removeChild(st.el);
    }
    st.el = st.meterEl = st.fillEl = st.subEl = st.sparksEl = null;

    // Restore safe town presence only if live is still active.
    if (st.live && isLiveNow(st.live) && typeof st.live.sendState === "function") {
      try {
        st.live.sendState(protoCode(getSD(), "STATE", "TOWN", STATE_TOWN), 0);
      } catch (e) { /* ignore */ }
    }
    return true;
  }

  function getState() {
    return snapshot(active);
  }

  function getPendingTreeTicks() {
    return pendingTreeTicks;
  }

  function consumePendingTreeTicks() {
    var n = pendingTreeTicks;
    pendingTreeTicks = 0;
    return n;
  }

  var api = {
    ACTIVITIES: ACTIVITIES,
    PILL_ID: PILL_ID,
    STYLE_ID: STYLE_ID,
    supports: supports,
    listActivities: listActivities,
    getActivity: getActivity,
    isLive: function (liveObj) { return isLiveNow(liveObj); },
    mount: mount,
    tick: tick,
    unmount: unmount,
    getState: getState,
    getPendingTreeTicks: getPendingTreeTicks,
    consumePendingTreeTicks: consumePendingTreeTicks
  };

  if (typeof window !== "undefined" && window) {
    window.SD = window.SD || {};
    window.SD.CoopGames = api;
  } else if (root && root.window === root) {
    root.SD = root.SD || {};
    root.SD.CoopGames = api;
  }
  if (typeof module !== "undefined" && module && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);

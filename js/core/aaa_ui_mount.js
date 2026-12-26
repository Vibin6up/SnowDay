/* Snow Day: mounts AAA Town & Closet UI modules cleanly (window.SD.AAAUI).
   - 13-Emote Wheel (SD.EmoteWheel) on #emoteBtn & #lodgeEmoteBtn (+ Kokoro voice + SD.Live.sendEmote)
   - Daily Quest Journal Postcards (SD.QuestJournal) on #journalBtn (zero FOMO, zero grade/level text)
   - Winter Postcard Photo Mode (SD.Postcard) on #photoBtn (local-only, live composed preview, zero uploads/PII)
   - Closet Turntable Stage (SD.ClosetStage) hooked from js/core/ui.js (warm rim-lit rig + smooth inertia spin)
   iOS 15.4 compliant, >=44px tap targets, keyboard & switch-scan accessible, reduceMotion/sensoryCalm safe. */
(function (root) {
  "use strict";

  const SD = (root.SD = root.SD || {});
  const doc = typeof document !== "undefined" ? document : null;

  const $ = (id) => (doc ? doc.getElementById(id) : null);

  const STATE = {
    mounted: false,
    emoteWheel: null,
    journalEl: null,
    journalOpen: false,
    journalTab: "today",
    journalIndex: 0,
    journalPrevFocus: null,
    journalKeyFn: null,
    journalLastTrigger: null,
    postcardUI: null,
    postcardSnap: null,
    postcardPreview: null,
    closetStage: null,
    closetUpdater: null,
    closetOrigFacing: null,
    closetKid: null,
    origLodgeEnter: null,
    origGamesStart: null,
    origOpenYardSpot: null,
    origSetCoins: null
  };

  function isCalm() {
    const s = SD.save && SD.save.settings;
    if (s && s.calmMode) return true;
    return !!(SD.Access && typeof SD.Access.is === "function" && SD.Access.is("sensoryCalm"));
  }

  function isReduced() {
    if (SD.E && SD.E.reduceMotion) return true;
    try {
      if (root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
    } catch (_) {}
    return false;
  }

  function isSwitchMode() {
    return !!(SD.Access && typeof SD.Access.is === "function" && SD.Access.is("switchScan"));
  }

  function stopScan() {
    if (SD.Access && typeof SD.Access.stopScan === "function") {
      try { SD.Access.stopScan(); } catch (_) {}
    }
  }

  function announce(msg) {
    if (SD.AAA && typeof SD.AAA.announce === "function") {
      try { SD.AAA.announce(msg, "polite"); } catch (_) {}
    } else if (SD.Access && typeof SD.Access.announce === "function") {
      try { SD.Access.announce(msg); } catch (_) {}
    }
  }

  function toast(msg) {
    if (msg && SD.UI && typeof SD.UI.toast === "function") SD.UI.toast(msg);
  }

  function playerNow() {
    return (SD.save && SD.save.player) || null;
  }

  function closeSmallTownMenus() {
    const rw = $("rideWheel"); if (rw) rw.hidden = true;
    const ew = $("emoteWheel"); if (ew) ew.hidden = true;
    const lew = $("lodgeEmoteWheel"); if (lew) lew.hidden = true;
  }

  function closeCompanionModals() {
    if (SD.SessionLoop && typeof SD.SessionLoop.close === "function") {
      try { SD.SessionLoop.close(); } catch (_) {}
    }
    if (SD.KeepsakeBooks && typeof SD.KeepsakeBooks.close === "function") {
      try { SD.KeepsakeBooks.close(); } catch (_) {}
    }
    if (SD.WinterPlaces && typeof SD.WinterPlaces.close === "function") {
      try { SD.WinterPlaces.close(); } catch (_) {}
    }
    if (SD.ComfortPanel && typeof SD.ComfortPanel.close === "function") {
      try { SD.ComfortPanel.close(); } catch (_) {}
    }
    if (SD.WinterWorldEvents && typeof SD.WinterWorldEvents.close === "function") {
      try { SD.WinterWorldEvents.close(); } catch (_) {}
    }
    if (SD.SkillBadges && typeof SD.SkillBadges.close === "function") {
      try { SD.SkillBadges.close(); } catch (_) {}
    }
  }

  const HUB_LAUNCHERS = [
    {
      id: "today",
      icon: "📅",
      label: "Today & Goals",
      available: () => !!(SD.SessionLoop && typeof SD.SessionLoop.openToday === "function"),
      open: (triggerEl) => SD.SessionLoop.openToday({ trigger: triggerEl })
    },
    {
      id: "wrapup",
      icon: "🌟",
      label: "Proud Wrap-Up",
      available: () => !!(SD.SessionLoop && typeof SD.SessionLoop.openWrapUp === "function"),
      open: (triggerEl) => SD.SessionLoop.openWrapUp({ trigger: triggerEl })
    },
    {
      id: "fish",
      icon: "🐟",
      label: "Fish Book",
      available: () => !!(SD.KeepsakeBooks && typeof SD.KeepsakeBooks.openFishBook === "function"),
      open: (triggerEl) => SD.KeepsakeBooks.openFishBook({ trigger: triggerEl })
    },
    {
      id: "creations",
      icon: "🎨",
      label: "My Creations",
      available: () => !!(SD.KeepsakeBooks && typeof SD.KeepsakeBooks.openCreations === "function"),
      open: (triggerEl) => SD.KeepsakeBooks.openCreations({ trigger: triggerEl })
    },
    {
      id: "howto",
      icon: "📖",
      label: "How to Play",
      available: () => !!(SD.KeepsakeBooks && typeof SD.KeepsakeBooks.openHowTo === "function"),
      open: (triggerEl) => SD.KeepsakeBooks.openHowTo(undefined, { trigger: triggerEl })
    },
    {
      id: "mailbox",
      icon: "📮",
      label: "Mailbox",
      available: () => !!(SD.WinterPlaces && typeof SD.WinterPlaces.openMailbox === "function"),
      open: (triggerEl) => SD.WinterPlaces.openMailbox({ trigger: triggerEl })
    },
    {
      id: "weather",
      icon: "🌤️",
      label: "Weather",
      available: () => !!(SD.WinterPlaces && typeof SD.WinterPlaces.openWeather === "function"),
      open: (triggerEl) => SD.WinterPlaces.openWeather({ trigger: triggerEl })
    },
    {
      id: "comfort",
      icon: "🌿",
      label: "Comfort",
      available: () => !!(SD.ComfortPanel && typeof SD.ComfortPanel.open === "function"),
      open: (triggerEl) => SD.ComfortPanel.open(triggerEl)
    },
    {
      id: "world_events",
      icon: "🎉",
      label: "Events & Finds",
      available: () => !!(SD.WinterWorldEvents && typeof SD.WinterWorldEvents.openHub === "function"),
      open: (triggerEl) => SD.WinterWorldEvents.openHub({ trigger: triggerEl })
    },
    {
      id: "badges_projects",
      icon: "🏅",
      label: "Badges & Projects",
      available: () => !!(SD.SkillBadges && typeof SD.SkillBadges.openModal === "function"),
      open: (triggerEl) => SD.SkillBadges.openModal({ trigger: triggerEl })
    }
  ];

  function isQuestionOpen() {
    const qc = $("qCard");
    if (qc && qc.classList && qc.classList.contains("open")) return true;
    return !!(SD.Q && typeof SD.Q.isOpen === "function" && SD.Q.isOpen());
  }

  /* =====================================================================
   * 1) Closed 13-Emote Wheel (SD.EmoteWheel)
   * ===================================================================== */
  const FREE_EMOTE_FALLBACK = {
    wave: true, cheer: true, clap: true, dance: true, thumbsup: true, hop: true, snowangel: true
  };
  const SECRET_EMOTE_FALLBACK = { frostcomet: true };

  function emoteDefById(id) {
    if (!id) return null;
    if (SD.Kid && Array.isArray(SD.Kid.EMOTE_LIST)) {
      for (let i = 0; i < SD.Kid.EMOTE_LIST.length; i++) {
        if (SD.Kid.EMOTE_LIST[i] && SD.Kid.EMOTE_LIST[i].id === id) return SD.Kid.EMOTE_LIST[i];
      }
    }
    return null;
  }

  function isEmoteLocked(emote) {
    if (!emote || !emote.id) return false;
    const def = emoteDefById(emote.id);
    const isShop = def ? !!def.shop : (!FREE_EMOTE_FALLBACK[emote.id] && !SECRET_EMOTE_FALLBACK[emote.id]);
    const isSecret = def ? !!def.secretReward : !!SECRET_EMOTE_FALLBACK[emote.id];
    if (!isShop && !isSecret) return false;
    const p = playerNow();
    const key = (def && def.key) || ("emote:" + emote.id);
    if (SD.save && typeof SD.save.owns === "function") {
      try {
        if (SD.save.owns(key, p) || SD.save.owns("emote:" + emote.id, p)) return false;
      } catch (_) {}
    }
    if (p && Array.isArray(p.owned)) {
      return p.owned.indexOf(key) === -1 && p.owned.indexOf("emote:" + emote.id) === -1;
    }
    return true;
  }

  function lockedEmoteNotice(emote) {
    const def = emote && emoteDefById(emote.id);
    const isSecret = def ? !!def.secretReward : !!(emote && SECRET_EMOTE_FALLBACK[emote.id]);
    return isSecret ? "Earn this secret emote!" : "Unlock in Timber Lodge!";
  }

  function performEmote(emote, opts) {
    if (!emote || !emote.id) return;
    const shouldBroadcast = !opts || opts.broadcast !== false;
    const inLodge = SD.App && SD.App.mode === "lodge";
    const kid = SD.App && SD.App.kid;

    if (!inLodge && SD.Town && typeof SD.Town.emote === "function") {
      SD.Town.emote(emote.id);
    } else if (kid) {
      if (typeof kid.emote === "function" && !kid.emote(emote.id)) {
        const fb = (emote.id === "spin" || emote.id === "frostcomet") ? "spin"
          : (emote.id === "backflip" || emote.id === "waddle") ? "hop"
          : (emote.id === "juggle" || emote.id === "robot") ? "dance"
          : (emote.id === "cheer" || emote.id === "hop" || emote.id === "wave" ? emote.id : "wave");
        if (typeof kid.react === "function") kid.react(fb);
      }
      const justClapped = emote.id === "clap" && !!(kid && kid._lastClapSfxAt && (Date.now() - kid._lastClapSfxAt) < 250);
      if (!justClapped && SD.A && SD.A.sfx) {
        if (typeof SD.A.sfx.emote === "function") SD.A.sfx.emote(emote.id);
        else if (emote.id === "cheer" && typeof SD.A.sfx.cheer === "function") SD.A.sfx.cheer();
        else if (typeof SD.A.sfx.pop === "function") SD.A.sfx.pop();
      }
    }

    // Play character emote voice if kid.emote didn't already trigger it (prevents duplicate audio).
    const justSpoke = !!(kid && kid._lastEmoteVoiceAt && (Date.now() - kid._lastEmoteVoiceAt) < 250);
    if (!justSpoke && SD.A && typeof SD.A.sfx === "object" && SD.A.sfx && typeof SD.A.sfx.emoteVoice === "function") {
      try { SD.A.sfx.emoteVoice(emote.id); } catch (_) {}
    }

    // Broadcast emote index (0..12) when connected to a live neighborhood street.
    if (shouldBroadcast && SD.Live && typeof SD.Live.sendEmote === "function") {
      try { SD.Live.sendEmote(emote.index); } catch (_) {}
    }

    // Gentle journal exploration stamp when waving near a snowman.
    if (emote.id === "wave" && !inLodge && isNearSnowman(kid)) recordEvent("wave_snowman", true);
  }

  function isNearSnowman(kid) {
    if (SD.Town && typeof SD.Town.isNearSnowman === "function") {
      try { return !!SD.Town.isNearSnowman(); } catch (_) {}
    }
    const p = kid && kid.root && kid.root.position;
    if (!p) return true;
    // Village Square snowman (-7.8, 5.8) and home walkway snowman (-4.8, -42.9)
    const d1 = Math.hypot((p.x || 0) - (-7.8), (p.z || 0) - 5.8);
    const d2 = Math.hypot((p.x || 0) - (-4.8), (p.z || 0) - (-42.9));
    return Math.min(d1, d2) <= 14;
  }

  function ensureEmoteWheel() {
    if (STATE.emoteWheel) return STATE.emoteWheel;
    if (!doc || !doc.body || !SD.EmoteWheel || typeof SD.EmoteWheel.mount !== "function") return null;

    const wheel = SD.EmoteWheel.mount(doc.body, {
      layout: isSwitchMode() ? "grid" : "radial",
      closeOnSelect: true,
      reduceMotion: isReduced(),
      calm: isCalm(),
      isLocked: isEmoteLocked,
      lockedNotice: lockedEmoteNotice,
      onSelect(result) {
        if (!result) return;
        const emote = result.emote
          || (SD.EmoteWheel && Array.isArray(SD.EmoteWheel.EMOTES) ? SD.EmoteWheel.EMOTES[result.index] : null)
          || (result.id ? { id: result.id, index: result.index, label: result.label } : null);
        if (!emote || !emote.id) return;
        if (result.locked) {
          if (SD.A && SD.A.sfx && typeof SD.A.sfx.tap === "function") SD.A.sfx.tap();
          const msg = result.notice || lockedEmoteNotice(emote);
          announce(msg);
          return;
        }
        if (result.sent || result.allowed || result.localPreview) {
          if (!result.sent && result.localPreview && result.notice) {
            toast(result.notice);
          }
          performEmote(emote, { broadcast: !!(result.sent || result.allowed) });
        }
      },
      onClose(_reason, restoreEl) {
        if (restoreEl && typeof restoreEl.focus === "function") {
          try { restoreEl.focus(); } catch (_) {}
        }
      }
    });

    STATE.emoteWheel = wheel;
    if (wheel && wheel.el && wheel.el.classList) {
      wheel.el.classList.add("screen");
    }
    if (SD.AAA && typeof SD.AAA.registerWheel === "function") {
      try { SD.AAA.registerWheel(wheel); } catch (_) {}
    }
    return wheel;
  }

  function openEmotes(triggerEl) {
    const wheel = ensureEmoteWheel();
    if (!wheel) return false;
    closeSmallTownMenus();
    closeJournal();
    closePostcard();
    if (typeof wheel.setReduceMotion === "function") wheel.setReduceMotion(isReduced());
    if (typeof wheel.setCalm === "function") wheel.setCalm(isCalm());
    wheel.toggle(triggerEl);
    return true;
  }

  function closeEmotes() {
    if (STATE.emoteWheel && typeof STATE.emoteWheel.close === "function") {
      STATE.emoteWheel.close("api");
    }
  }

  /* =====================================================================
   * 2) Daily Quest Journal Postcards (SD.QuestJournal)
   * ===================================================================== */
  function loadJournalState() {
    if (!SD.QuestJournal) return null;
    const p = playerNow();
    const raw = p && p.questJournal ? p.questJournal : null;
    return SD.QuestJournal.hydrate(raw);
  }

  function saveJournalState(st) {
    if (!SD.QuestJournal || !st) return;
    const p = playerNow();
    if (!p) return;
    p.questJournal = SD.QuestJournal.serialize(st);
    if (SD.save && typeof SD.save.persist === "function") {
      try { SD.save.persist(); } catch (_) {}
    }
  }

  function recordEvent(eventId, quiet) {
    if (!SD.QuestJournal || !eventId) return null;
    const st = loadJournalState();
    const res = SD.QuestJournal.recordEvent(st, eventId);
    if (res && res.state) saveJournalState(res.state);
    if (res && res.stamped) {
      refreshJournalBadge();
      if (!quiet && !isQuestionOpen() && res.card) {
        toast("Postcard stamp: " + res.card.stampLabel + "!");
        announce("New postcard stamp earned: " + res.card.stampLabel);
      }
    }
    if (STATE.journalOpen) renderJournal();
    return res;
  }

  function refreshJournalBadge() {
    const btn = $("journalBtn");
    if (!btn || !SD.QuestJournal) return;
    const st = loadJournalState();
    const n = SD.QuestJournal.todayStampCount(st, null);
    const total = SD.QuestJournal.CARDS_PER_DAY || 3;
    btn.setAttribute("aria-label", "Postcards (" + n + " of " + total + " stamped today)");
  }

  function ensureJournalStyles() {
    if (!doc || doc.getElementById("sdQJAlbumStyle")) return;
    const st = doc.createElement("style");
    st.id = "sdQJAlbumStyle";
    st.textContent =
      ".qj-card{width:min(780px,100%);gap:9px;padding:clamp(12px,1.8vw,18px);box-sizing:border-box;}" +
      ".qj-hub-bar{display:flex;flex-wrap:wrap;gap:7px;align-items:center;padding:8px 10px;border-radius:18px;border:2px solid rgba(29,43,79,.16);background:linear-gradient(180deg,#eef6ff 0%,#e2effe 100%);box-sizing:border-box;}" +
      ".qj-hub-bar[hidden]{display:none;}" +
      ".qj-hub-pill{min-height:44px;min-width:44px;padding:7px 13px;border-radius:999px;border:2.5px solid #1d2b4f;background:#fff;color:#1d2b4f;font:700 14px/1.15 var(--display,inherit);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;box-shadow:0 3px 0 rgba(29,43,79,.2);box-sizing:border-box;white-space:nowrap;transition:transform .1s ease,background-color .12s ease;}" +
      ".qj-hub-pill:hover{background:#fff8dc;}" +
      ".qj-hub-pill:active{transform:translateY(2px);box-shadow:0 1px 0 rgba(29,43,79,.2);}" +
      ".qj-hub-pill:focus-visible{outline:3px solid #2b7de9;outline-offset:2px;}" +
      ".qj-tabs{display:flex;flex-wrap:wrap;gap:8px;align-items:center;}" +
      ".qj-tab{min-height:44px;min-width:44px;padding:8px 16px;border-radius:999px;border:2.5px solid rgba(29,43,79,.22);background:#fff;color:#1d2b4f;font:700 15px/1.1 var(--display,inherit);cursor:pointer;display:inline-flex;align-items:center;gap:6px;}" +
      ".qj-tab[aria-selected='true']{background:#1d2b4f;color:#fff;border-color:#1d2b4f;box-shadow:0 3px 0 rgba(29,43,79,.25);}" +
      ".qj-album{display:grid;grid-template-columns:repeat(auto-fill,minmax(148px,1fr));gap:10px;}" +
      ".qj-tile{display:flex;flex-direction:column;align-items:center;text-align:center;gap:6px;padding:12px 10px;border-radius:16px;border:2.5px dashed rgba(29,43,79,.22);background:rgba(255,255,255,.72);color:#355182;box-sizing:border-box;min-height:118px;}" +
      ".qj-tile.is-earned{border-style:solid;border-color:#b45309;background:linear-gradient(180deg,#fffbef 0%,#fef3c7 100%);color:#1d2b4f;box-shadow:0 3px 0 rgba(180,83,9,.22);}" +
      ".qj-tile-ic{width:46px;height:46px;border-radius:50%;display:grid;place-items:center;font-size:24px;line-height:1;background:#f1f6fd;border:2px solid rgba(29,43,79,.16);flex:none;}" +
      ".qj-tile.is-earned .qj-tile-ic{background:#fff;border-color:#b45309;}" +
      ".qj-tile-nm{font:700 13.5px/1.2 var(--display,inherit);color:inherit;margin:0;}" +
      ".qj-tile-st{font:700 12px/1.1 var(--read,inherit);padding:3px 9px;border-radius:999px;background:#eef5fc;color:#355182;}" +
      ".qj-tile.is-earned .qj-tile-st{background:#fde68a;color:#78350f;}" +
      "#qjClose,#qjPrev,#qjNext{min-width:44px;min-height:44px;}" +
      ".qj-postcard .qj-stamp{white-space:normal;text-align:center;line-height:1.15;}" +
      "body.a11y-calm .qj-hub-pill,body.sd-reduce-motion .qj-hub-pill{transition:none;}" +
      "body.a11y-contrast .qj-hub-pill{border-color:#0b1224;background:#fff;color:#0b1224;}" +
      "body.a11y-contrast .qj-hub-pill:focus-visible{outline:4px solid #ffe14d;box-shadow:0 0 0 7px #0b1224;}" +
      "@media (prefers-reduced-motion:reduce){.qj-hub-pill{transition:none;}}" +
      "@media (max-width:520px){.qj-hub-bar{gap:6px;padding:7px 8px;}.qj-hub-pill{flex:1 1 calc(50% - 6px);font-size:13px;padding:7px 9px;white-space:normal;text-align:center;}.qj-deck{grid-template-columns:1fr;}.qj-album{grid-template-columns:repeat(2,minmax(0,1fr));}}";
    (doc.head || doc.documentElement).appendChild(st);
  }

  function launchHubItem(item) {
    if (!item || !item.available()) return false;
    const triggerEl = STATE.journalLastTrigger || $("journalBtn") || STATE.journalPrevFocus || null;
    closeJournal({ restoreFocus: false });
    let opened = false;
    try {
      opened = item.open(triggerEl) !== false;
    } catch (_) {
      opened = false;
    }
    if (!opened && triggerEl && typeof triggerEl.focus === "function") {
      try { triggerEl.focus(); } catch (_) {}
    }
    return opened;
  }

  function renderJournalHubBar() {
    const bar = $("qjHubBar");
    if (!bar || !doc || typeof doc.createElement !== "function") return;
    bar.innerHTML = "";
    let count = 0;
    for (let i = 0; i < HUB_LAUNCHERS.length; i++) {
      const item = HUB_LAUNCHERS[i];
      if (!item.available()) continue;
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "qj-hub-pill";
      btn.setAttribute("data-hub", item.id);
      btn.innerHTML = '<span aria-hidden="true">' + item.icon + '</span><span>' + escHtml(item.label) + '</span>';
      btn.onclick = () => launchHubItem(item);
      bar.appendChild(btn);
      count++;
    }
    bar.hidden = count === 0;
  }

  function ensureJournalDom() {
    if (STATE.journalEl || !doc || !doc.body) return STATE.journalEl;
    ensureJournalStyles();
    const sec = doc.createElement("section");
    sec.id = "journalModal";
    sec.className = "screen dim";
    sec.hidden = true;
    sec.setAttribute("role", "dialog");
    sec.setAttribute("aria-modal", "true");
    sec.setAttribute("aria-labelledby", "qjTitle");

    sec.innerHTML =
      '<div class="card qj-card">' +
      '  <div class="qj-head">' +
      '    <div><h2 id="qjTitle">Winter Postcards</h2><p class="qj-sub" id="qjSub"></p></div>' +
      '    <button type="button" class="icon-btn" id="qjClose" aria-label="Close postcards">' +
      '      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>' +
      '    </button>' +
      '  </div>' +
      '  <div class="qj-hub-bar" id="qjHubBar" role="navigation" aria-label="Snow Day quick places" hidden></div>' +
      '  <div class="qj-tabs" role="tablist" aria-label="Postcard views">' +
      '    <button type="button" class="qj-tab" id="qjTabToday" role="tab" aria-selected="true" data-tab="today"><span aria-hidden="true">📮</span><span>Postcards</span></button>' +
      '    <button type="button" class="qj-tab" id="qjTabAlbum" role="tab" aria-selected="false" data-tab="album"><span aria-hidden="true">★</span><span>Stamp Album</span></button>' +
      '  </div>' +
      '  <div class="qj-summary" id="qjSummary" aria-live="polite"></div>' +
      '  <div class="qj-deck" id="qjDeck" role="region" aria-label="Today\'s postcard deck"></div>' +
      '  <div class="qj-album" id="qjAlbum" role="region" aria-label="Keepsake stamp album" hidden></div>' +
      '  <div class="qj-foot">' +
      '    <div class="qj-nav" id="qjNav">' +
      '      <button type="button" class="btn white small" id="qjPrev" aria-label="Previous postcard">◀</button>' +
      '      <button type="button" class="btn white small" id="qjNext" aria-label="Next postcard">▶</button>' +
      '    </div>' +
      '    <p class="qj-foot-note" id="qjFootNote"></p>' +
      '  </div>' +
      '</div>';

    doc.body.appendChild(sec);
    STATE.journalEl = sec;

    const closeBtn = $("qjClose");
    const prevBtn = $("qjPrev");
    const nextBtn = $("qjNext");
    const tabToday = $("qjTabToday");
    const tabAlbum = $("qjTabAlbum");
    if (closeBtn) closeBtn.onclick = () => closeJournal();
    if (prevBtn) prevBtn.onclick = () => stepJournal(-1);
    if (nextBtn) nextBtn.onclick = () => stepJournal(1);
    if (tabToday) tabToday.onclick = () => setJournalTab("today");
    if (tabAlbum) tabAlbum.onclick = () => setJournalTab("album");
    sec.addEventListener("click", (e) => { if (e && e.target === sec) closeJournal(); });

    STATE.journalKeyFn = (e) => {
      if (!STATE.journalOpen || !e) return;
      if (e.key === "Escape") {
        e.preventDefault();
        closeJournal();
      } else if (STATE.journalTab === "today" && e.key === "ArrowLeft") {
        e.preventDefault();
        stepJournal(-1);
      } else if (STATE.journalTab === "today" && e.key === "ArrowRight") {
        e.preventDefault();
        stepJournal(1);
      }
    };
    if (root.addEventListener) root.addEventListener("keydown", STATE.journalKeyFn, true);
    return sec;
  }

  function setJournalTab(tab) {
    STATE.journalTab = tab === "album" ? "album" : "today";
    if (SD.A && SD.A.sfx && typeof SD.A.sfx.tap === "function") SD.A.sfx.tap();
    renderJournal();
  }

  function stepJournal(delta) {
    const total = (SD.QuestJournal && SD.QuestJournal.CARDS_PER_DAY) || 3;
    STATE.journalIndex = (STATE.journalIndex + delta + total) % total;
    renderJournal();
  }

  function escHtml(s) {
    if (SD.U && typeof SD.U.esc === "function") return SD.U.esc(s);
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderJournal() {
    const sec = ensureJournalDom();
    if (!sec || !SD.QuestJournal) return;
    renderJournalHubBar();
    const st = loadJournalState();
    const isAlbum = STATE.journalTab === "album" && typeof SD.QuestJournal.keepsakeAlbum === "function";

    const title = $("qjTitle");
    const sub = $("qjSub");
    const sum = $("qjSummary");
    const box = $("qjDeck");
    const albumBox = $("qjAlbum");
    const nav = $("qjNav");
    const foot = $("qjFootNote");
    const tabToday = $("qjTabToday");
    const tabAlbum = $("qjTabAlbum");

    if (tabToday) tabToday.setAttribute("aria-selected", String(!isAlbum));
    if (tabAlbum) tabAlbum.setAttribute("aria-selected", String(isAlbum));
    if (box) box.hidden = isAlbum;
    if (albumBox) albumBox.hidden = !isAlbum;
    if (nav) nav.hidden = isAlbum;

    if (isAlbum) {
      const album = SD.QuestJournal.keepsakeAlbum(st);
      if (title) title.textContent = album.title || "Keepsake Stamp Album";
      if (sub) sub.textContent = album.subtitle || "";
      if (sum) sum.textContent = album.earnedCount + " of " + album.totalCount + " stamps collected · Total keepsakes: " + album.totalStamps;
      if (foot) foot.textContent = album.note || "";
      if (!albumBox) return;
      albumBox.innerHTML = album.stamps.map((s) => {
        const cls = "qj-tile" + (s.earned ? " is-earned" : "");
        const stTxt = s.earned ? (s.stampCount > 1 ? "★ ×" + s.stampCount : "★ Collected") : "Ready";
        return (
          '<article class="' + cls + '" role="article" aria-label="' + escHtml(s.ariaLabel) + '">' +
          '  <span class="qj-tile-ic" aria-hidden="true">' + escHtml(s.icon) + '</span>' +
          '  <h3 class="qj-tile-nm">' + escHtml(s.stampLabel) + '</h3>' +
          '  <span class="qj-tile-st">' + escHtml(stTxt) + '</span>' +
          '</article>'
        );
      }).join("");
      return;
    }

    const deck = SD.QuestJournal.deckState(st, null, { activeIndex: STATE.journalIndex });
    if (title) title.textContent = deck.title || "Winter Postcards";
    if (sub) sub.textContent = deck.subtitle || "";
    if (sum) sum.textContent = deck.summary + " · Total keepsake stamps: " + deck.totalStamps;
    if (foot) foot.textContent = deck.footerNote || "";
    if (!box) return;

    box.innerHTML = deck.cards.map((c, idx) => {
      const cls = "qj-postcard" + (c.active ? " is-active" : "") + (c.stamped ? " is-stamped" : "");
      const badge = c.stamped ? "★ " + c.stampLabel : "Open to try";
      const note = c.stamped ? (c.cheer || c.celebration || "") : "";
      return (
        '<article class="' + cls + '" role="article" aria-label="' + escHtml(c.ariaLabel) + '" data-card="' + idx + '">' +
        '  <div class="qj-pc-top">' +
        '    <span class="qj-pc-icon" aria-hidden="true">' + escHtml(c.icon) + '</span>' +
        '    <span class="qj-stamp">' + escHtml(badge) + '</span>' +
        '  </div>' +
        '  <h3 class="qj-pc-title">' + escHtml(c.title) + '</h3>' +
        '  <p class="qj-pc-prompt">' + escHtml(c.prompt) + '</p>' +
        (note ? '  <p class="qj-pc-note">' + escHtml(note) + '</p>' : '') +
        '</article>'
      );
    }).join("");
  }

  function openJournal(triggerEl) {
    if (!SD.QuestJournal) return false;
    const sec = ensureJournalDom();
    if (!sec) return false;
    closeSmallTownMenus();
    closeEmotes();
    closePostcard();
    closeCompanionModals();

    STATE.journalPrevFocus = triggerEl || (doc && doc.activeElement) || null;
    STATE.journalLastTrigger = triggerEl || $("journalBtn") || null;
    STATE.journalOpen = true;
    renderJournal();
    sec.hidden = false;
    if (SD.A && SD.A.sfx && typeof SD.A.sfx.tap === "function") SD.A.sfx.tap();

    const closeBtn = $("qjClose");
    if (closeBtn && typeof closeBtn.focus === "function") {
      try { closeBtn.focus(); } catch (_) {}
    }
    if (isSwitchMode() && SD.Access && typeof SD.Access.startScan === "function") {
      const btns = Array.prototype.slice.call(sec.querySelectorAll("button"));
      try { SD.Access.startScan(btns, (b) => b && b.click && b.click()); } catch (_) {}
    }
    announce("Winter Postcards opened.");
    return true;
  }

  function closeJournal(opts) {
    if (!STATE.journalOpen || !STATE.journalEl) return;
    STATE.journalOpen = false;
    STATE.journalEl.hidden = true;
    stopScan();
    const prev = STATE.journalPrevFocus;
    STATE.journalPrevFocus = null;
    if (!(opts && opts.restoreFocus === false) && prev && typeof prev.focus === "function") {
      try { prev.focus(); } catch (_) {}
    }
  }

  /* =====================================================================
   * 3) Local-Only Winter Postcard Photo Mode (SD.Postcard)
   * ===================================================================== */
  function captureSceneSnapshot() {
    if (!doc) return null;
    const renderer = SD.E && SD.E.renderer;
    const src = renderer && renderer.domElement;
    if (!src || !src.width || !src.height) return null;

    // Render one fresh frame so preserveDrawingBuffer:false never yields black.
    try {
      if (SD.E && SD.E.scene && SD.E.camera && typeof renderer.render === "function") {
        renderer.render(SD.E.scene, SD.E.camera);
      }
    } catch (_) {}

    const maxW = 960;
    const scale = Math.min(1, maxW / src.width);
    const w = Math.max(320, Math.round(src.width * scale));
    const h = Math.max(180, Math.round(src.height * scale));
    const snap = doc.createElement("canvas");
    snap.width = w;
    snap.height = h;
    const ctx = snap.getContext && snap.getContext("2d");
    if (!ctx) return null;
    try {
      ctx.drawImage(src, 0, 0, w, h);
    } catch (_) {
      return null;
    }
    return snap;
  }

  function ensurePostcardPreview() {
    const host = $("sdPostcard");
    if (!host || !doc) return null;
    if (host.classList) host.classList.add("screen");
    const card = host.querySelector(".pc-card");
    if (!card) return null;
    let wrap = card.querySelector(".pc-preview-wrap");
    if (!wrap) {
      wrap = doc.createElement("div");
      wrap.className = "pc-preview-wrap";
      const cv = doc.createElement("canvas");
      cv.className = "pc-preview";
      cv.width = 640;
      cv.height = 360;
      cv.setAttribute("role", "img");
      cv.setAttribute("aria-label", "Live Winter Postcard preview");
      wrap.appendChild(cv);
      const tabs = card.querySelector(".pc-tabs");
      if (tabs) card.insertBefore(wrap, tabs);
      else card.appendChild(wrap);
      STATE.postcardPreview = cv;

      const foot = card.querySelector(".pc-foot");
      if (foot && !foot.querySelector(".pc-local-note")) {
        const note = doc.createElement("p");
        note.className = "pc-local-note";
        note.textContent = "Saved only on your device — never uploaded.";
        foot.insertBefore(note, foot.firstChild);
      }
    }
    return STATE.postcardPreview;
  }

  function renderPostcardPreview(composeOpts) {
    if (!SD.Postcard || typeof SD.Postcard.compose !== "function") return;
    const preview = ensurePostcardPreview();
    const snap = STATE.postcardSnap;
    if (!preview || !snap) return;
    const opts = composeOpts || (STATE.postcardUI && STATE.postcardUI.state && STATE.postcardUI.state.toComposeOptions());
    if (!opts) return;
    const ctx = preview.getContext && preview.getContext("2d");
    if (!ctx) return;
    preview.width = snap.width;
    preview.height = snap.height;
    ctx.drawImage(snap, 0, 0);
    SD.Postcard.compose(preview, opts);
  }

  function poseKidForPostcard(poseId) {
    const kid = SD.App && SD.App.kid;
    if (!kid) return;
    const map = { wave: "wave", cheer: "cheer", clap: "clap", hop: "hop", dance: "dance", thumbsup: "thumbsup" };
    const id = map[poseId] || "wave";
    if (typeof kid.emote === "function" && !kid.emote(id) && typeof kid.react === "function") {
      kid.react(id);
    }
    if (typeof kid.update === "function") {
      try { kid.update(0.18); } catch (_) {}
    }
    const fresh = captureSceneSnapshot();
    if (fresh) {
      STATE.postcardSnap = fresh;
      renderPostcardPreview();
    }
  }

  function ensurePostcardUI() {
    if (STATE.postcardUI) return STATE.postcardUI;
    if (!SD.Postcard || typeof SD.Postcard.createUI !== "function") return null;

    STATE.postcardUI = SD.Postcard.createUI({
      reduceMotion: isReduced(),
      onChange() {
        renderPostcardPreview();
      },
      onPose(poseId) {
        poseKidForPostcard(poseId);
      },
      onExport(composeOpts) {
        renderPostcardPreview(composeOpts);
        const preview = STATE.postcardPreview;
        if (!preview || typeof SD.Postcard.downloadLocal !== "function") return;
        const ok = SD.Postcard.downloadLocal(preview, { type: "image/png" });
        if (ok) {
          toast("Postcard saved on your device!");
          announce("Postcard saved on your device.");
        }
      }
    });
    return STATE.postcardUI;
  }

  function openPostcard(triggerEl) {
    const ui = ensurePostcardUI();
    if (!ui) return false;
    closeSmallTownMenus();
    closeEmotes();
    closeJournal();

    STATE.postcardSnap = captureSceneSnapshot();
    if (SD.A && SD.A.sfx && typeof SD.A.sfx.tap === "function") SD.A.sfx.tap();
    ui.open(triggerEl || (doc && doc.activeElement) || null);
    renderPostcardPreview();
    recordEvent("watch_flurries", true);
    return true;
  }

  function closePostcard() {
    if (STATE.postcardUI && typeof STATE.postcardUI.close === "function" && STATE.postcardUI.isOpen()) {
      STATE.postcardUI.close();
    }
  }

  /* =====================================================================
   * 4) Closet Turntable Stage (SD.ClosetStage)
   * ===================================================================== */
  function attachClosetStage(ctx) {
    detachClosetStage();
    if (!ctx || ctx.lodge || !ctx.kid || !SD.ClosetStage || typeof SD.ClosetStage.create !== "function") return null;
    if (!SD.E || !SD.E.scene || !root.THREE) return null;

    const stage = SD.ClosetStage.create({
      target: null,   // rotation flows via onYaw -> C.userTurn so kid.update(dt) never fights ClosetStage
      reduceMotion: isReduced(),
      calm: isCalm(),
      lighting: {
        // Soft additive rim-lit rig tuned to complement engine.js sun + hemi without blowing out snow.
        key: { intensity: 0.34, position: [3.0, 4.2, 3.6] },
        fill: { intensity: 0.14, position: [-3.2, 2.0, 2.4] },
        rim: { intensity: 0.44, position: [-1.8, 3.5, -3.2] },
        groundBounce: { intensity: 0.18 }
      }
    });

    stage.attachScene(SD.E.scene, root.THREE, { plinth: false, shadows: false });

    // Align warm 3-point rig around the kid's position in Hub.
    if (SD.E.scene.children && ctx.kid.root && ctx.kid.root.position) {
      for (let i = SD.E.scene.children.length - 1; i >= 0; i--) {
        const ch = SD.E.scene.children[i];
        if (ch && ch.name === "closetStage" && ch.position && typeof ch.position.set === "function") {
          ch.position.set(ctx.kid.root.position.x, ctx.kid.root.position.y || 0, ctx.kid.root.position.z);
          break;
        }
      }
    }

    STATE.closetStage = stage;
    STATE.closetKid = ctx.kid;
    STATE.closetOrigFacing = ctx.kid.facing || 0;
    let lastYaw = stage.getState().yaw || 0;

    if (typeof SD.E.onUpdate === "function") {
      STATE.closetUpdater = SD.E.onUpdate((dt) => {
        if (!STATE.closetStage || STATE.closetStage.isDisposed()) return "done";
        STATE.closetStage.setReduceMotion(isReduced());
        STATE.closetStage.setCalm(isCalm());
        const st = STATE.closetStage.update(dt);
        if (st && typeof st.yaw === "number" && st.yaw !== lastYaw) {
          lastYaw = st.yaw;
          if (typeof ctx.onYaw === "function") ctx.onYaw(st.yaw);
        }
        // Subtle volume-preserving try-on squash-stretch when motion is allowed.
        const k = STATE.closetKid;
        if (k && k.root && k.root.scale && st && typeof st.scaleY === "number" && typeof st.scaleXZ === "number") {
          k.root.scale.set(st.scaleXZ, st.scaleY, st.scaleXZ);
        }
      });
    }
    return stage;
  }

  function pulseClosetTryOn(slot) {
    if (slot === "hat") recordEvent("try_hat", true);
    if (STATE.closetStage && typeof STATE.closetStage.triggerTryOn === "function") {
      STATE.closetStage.triggerTryOn(slot || "jacket");
    }
  }

  function detachClosetStage() {
    if (STATE.closetUpdater && SD.E && typeof SD.E.offUpdate === "function") {
      SD.E.offUpdate(STATE.closetUpdater);
      STATE.closetUpdater = null;
    }
    if (STATE.closetStage) {
      const s = STATE.closetStage;
      STATE.closetStage = null;
      if (typeof s.dispose === "function") s.dispose();
    }
    if (STATE.closetKid && STATE.closetKid.root && STATE.closetKid.root.scale) {
      STATE.closetKid.root.scale.set(1, 1, 1);
    }
    STATE.closetKid = null;
  }

  /* =====================================================================
   * 5) Boot Wiring (buttons + gentle exploration event hooks)
   * ===================================================================== */
  function wireButtons() {
    const emoteBtn = $("emoteBtn");
    if (emoteBtn) {
      emoteBtn.onclick = () => {
        if (SD.App && SD.App.mode === "hub" && !isQuestionOpen()) {
          openEmotes(emoteBtn);
        }
      };
    }

    const lodgeEmoteBtn = $("lodgeEmoteBtn");
    if (lodgeEmoteBtn) {
      lodgeEmoteBtn.onclick = () => {
        if (SD.App && SD.App.mode === "lodge" && !isQuestionOpen()) {
          openEmotes(lodgeEmoteBtn);
        }
      };
    }

    const journalBtn = $("journalBtn");
    if (journalBtn) {
      journalBtn.onclick = () => openJournal(journalBtn);
    }

    const photoBtn = $("photoBtn");
    if (photoBtn) {
      photoBtn.onclick = () => openPostcard(photoBtn);
    }

    // Also close overlays when switching to Map/Closet/Lodge/Games.
    const closetBtn = $("closetBtn");
    if (closetBtn) {
      closetBtn.addEventListener("click", () => {
        closeEmotes();
        closeJournal();
        closePostcard();
      });
    }
    const mapBtn = $("mapBtn");
    if (mapBtn) {
      mapBtn.addEventListener("click", () => {
        closeEmotes();
        closeJournal();
        closePostcard();
      });
    }
  }

  function wireExplorationHooks() {
    if (SD.Lodge && typeof SD.Lodge.enter === "function" && !STATE.origLodgeEnter) {
      STATE.origLodgeEnter = SD.Lodge.enter;
      SD.Lodge.enter = function () {
        closeEmotes(); closeJournal(); closePostcard();
        const res = STATE.origLodgeEnter.apply(this, arguments);
        recordEvent("visit_lodge", true);
        return res;
      };
    }

    if (SD.Games && typeof SD.Games.start === "function" && !STATE.origGamesStart) {
      STATE.origGamesStart = SD.Games.start;
      SD.Games.start = function (id) {
        closeEmotes(); closeJournal(); closePostcard();
        if (id === "snowball" || id === "snowman") recordEvent("roll_snowball", true);
        if (id === "sled") recordEvent("sled_peek", true);
        return STATE.origGamesStart.apply(this, arguments);
      };
    }

    if (SD.UI && typeof SD.UI.openYardSpot === "function" && !STATE.origOpenYardSpot) {
      STATE.origOpenYardSpot = SD.UI.openYardSpot;
      SD.UI.openYardSpot = function (slotId, slotLabel, onSave) {
        return STATE.origOpenYardSpot.call(this, slotId, slotLabel, function () {
          recordEvent("decorate_yard", true);
          if (typeof onSave === "function") return onSave.apply(this, arguments);
        });
      };
    }

    // Close open AAA overlays if UI.hideAll runs.
    if (SD.UI && typeof SD.UI.hideAll === "function" && !SD.UI._aaaHideWrapped) {
      const origHide = SD.UI.hideAll;
      SD.UI._aaaHideWrapped = true;
      SD.UI.hideAll = function () {
        closeEmotes();
        closeJournal();
        closePostcard();
        return origHide.apply(this, arguments);
      };
    }
  }

  function mount() {
    if (STATE.mounted || !doc) return SD.AAAUI;
    STATE.mounted = true;
    wireButtons();
    wireExplorationHooks();
    refreshJournalBadge();
    return SD.AAAUI;
  }

  SD.AAAUI = {
    mount,
    openEmotes,
    closeEmotes,
    openJournal,
    closeJournal,
    openPostcard,
    closePostcard,
    recordEvent,
    refreshJournalBadge,
    attachClosetStage,
    detachClosetStage,
    pulseClosetTryOn,
    getClosetStage: () => STATE.closetStage,
    getEmoteWheel: () => STATE.emoteWheel,
    isJournalOpen: () => STATE.journalOpen,
    isPostcardOpen: () => !!(STATE.postcardUI && STATE.postcardUI.isOpen())
  };

  if (doc) {
    if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", mount);
    else mount();
  }
})(typeof window !== "undefined" ? window : globalThis);

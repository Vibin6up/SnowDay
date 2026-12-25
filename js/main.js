/* Snow Day: app flow. Title → (new player) → front door → the town (SD.Town; mode "hub") → mini-game → results → back at that game's entrance. */
(function (SD) {
  "use strict";
  const U = SD.U, E = SD.E, UI = SD.UI, A = SD.A, $ = U.$;
  if (!E.ok) { if ($("soundBtn")) $("soundBtn").hidden = true; $("noThree").hidden = false; return; }

  SD.save.load();
  if (!SD.save.canSave) $("saveNote").hidden = false;
  let kid = null, mode = "title", lodgeShopOpen = false;
  let roamSec = 0, roamPaused = false, roamChipOn = false, lastRoamCeil = -1;
  let brainBoostPending = false, brainBoostStrict = false;
  let boostAt = -1e9, clockSaveT = 0;   // play second of the last Brain Boost; seconds since the world clock was saved
  const isHidden = (id) => { const el = $(id); return !el || el.hidden; };
  function cleanupAssistive() {
    if (SD.Voice && SD.Voice.stop) SD.Voice.stop();
    if (SD.Access && SD.Access.stopScan) SD.Access.stopScan();
    if (SD.Whiteboard && SD.Whiteboard.close) SD.Whiteboard.close();
    const ah = $("audioHub");
    if (ah) ah.hidden = true;
  }
  /** SD.App.mode ("title" | "create" | "hub" | "closet" | "lodge" | "game"), SD.App.kid (the player's Kid, or null), SD.App.startGame(id). */
  const App = { get mode() { return mode; }, get kid() { return kid; } };
  SD.App = App;

  function resetRoam() {
    roamSec = 0; roamPaused = false; lastRoamCeil = -1;
    if (roamChipOn) {
      roamChipOn = false;
      if (mode === "hub" || mode === "lodge") UI.chips(null);
    }
  }
  function openRoamModal(isStrictRetry) {
    const modal = $("roamModal"), box = $("roamGames");
    if (!modal || !box || !modal.hidden) return;
    const titleEl = $("roamTitle"), subEl = modal.querySelector(".roam-sub");
    if (isStrictRetry) {
      if (titleEl) titleEl.textContent = "Almost Back! 🧠❄️";
      if (subEl) subEl.textContent = "Oops! You left early — pick another game, and this time complete the whole game to head back to the neighborhood!";
    } else {
      if (titleEl) titleEl.textContent = "Brain Boost Time! 🧠❄️";
      if (subEl) subEl.textContent = "Time to practice a skill and earn more rewards! Pick a mini-game:";
    }
    const p = SD.save.player;
    const all = SD.Games && SD.Games.list ? SD.Games.list() : [];
    const unlocked = all.filter((g) => !SD.save.ownsGame || SD.save.ownsGame(g.id, p));
    const list = unlocked.length ? unlocked : all;
    box.innerHTML = "";
    list.forEach((g) => {
      const b = document.createElement("button");
      b.className = "game-btn roam-game-btn";
      b.innerHTML = `<span class="em" aria-hidden="true">${U.esc(g.icon || "❄️")}</span><span class="rg-name">${U.esc(g.name)}</span>`;
      b.onclick = () => {
        A.unlock(); A.sfx.tap();
        brainBoostPending = true;
        modal.hidden = true; E.paused = false;
        if (mode === "lodge" && SD.Lodge) { SD.Lodge.exit(); mode = "hub"; }
        startGame(g.id);
      };
      box.appendChild(b);
    });
    roamPaused = true; E.paused = true; modal.hidden = false; boostAt = E.worldClock.play;
    if (A.sfx && A.sfx.chime) A.sfx.chime();
    else if (A.sfx && A.sfx.pop) A.sfx.pop();
    if (A.say) {
      A.say(
        isStrictRetry
          ? "Oops! You left early. Pick another game, and this time complete the whole game to head back to the neighborhood!"
          : "Brain boost time! Pick a mini-game to play.",
        true
      );
    }
  }
  /** Can a town event of `secs` seconds run now without coming within 40 s of a Brain Boost, before or after? */
  App.clearOfBoost = (secs) => {
    const limit = +(SD.save.settings && SD.save.settings.roamLimit || 0);
    const on = limit > 0 && !(SD.Access && SD.Access.is && SD.Access.is("blind"));
    return (!on || limit - roamSec >= secs + 40) && Math.abs(E.worldClock.play - boostAt) >= 40;   // abs: play restarts at midnight
  };
  App.resetRoam = resetRoam;
  App.triggerRoamModal = openRoamModal;
  App.roamState = () => ({
    sec: +roamSec.toFixed(1),
    limit: +(SD.save.settings && SD.save.settings.roamLimit || 0),
    open: !isHidden("roamModal"),
    pending: brainBoostPending,
    strict: brainBoostStrict
  });

  // Rarely, because on a full class save it costs as much as any other save. Coins, answers, a flurry starting and
  // leaving the page all save the clock too, so this only matters after a crash.
  const CLOCK_SAVE_SECS = 300;
  /** Keep the player's world clock in the save (and roll its day over at midnight). Never the rest of the save. */
  function saveClock() { clockSaveT = 0; SD.save.saveClock(); }
  window.addEventListener("pagehide", saveClock);

  // The kid keeps breathing and reacting (hop, cheer, oops) while a question card holds game time still.
  let lastT = performance.now();
  E.onUpdate((dt) => {
    const now = performance.now(), gone = (now - lastT) / 1000, real = Math.min(0.05, gone); lastT = now;
    // Play time: town, lodge, closet and games, with question cards (they pause the game) but not other pauses.
    if (mode !== "title" && mode !== "create" && !E.held && (!E.paused || SD.Q.isOpen())) {
      const add = Math.min(0.5, gone);
      E.tickWorldClock(add); if ((clockSaveT += add) >= CLOCK_SAVE_SECS) saveClock();
    }
    if (kid) kid.update(E.paused && SD.Q.isOpen() && !kid.goal && !E.held ? real : dt);
    if (mode === "hub" || mode === "lodge") {
      const limit = +(SD.save.settings && SD.save.settings.roamLimit || 0);
      const blindMode = !!(SD.Access && SD.Access.is && SD.Access.is("blind"));
      const noModal = isHidden("create") && isHidden("settings") && isHidden("accessModal") && isHidden("confirm") && isHidden("townMap") && isHidden("roamModal") && isHidden("audioHub") && isHidden("yardSpotModal");
      const inIntro = !!(SD.Town && typeof SD.Town.isIntro === "function" && SD.Town.isIntro());
      if (limit > 0 && !blindMode) {
        if (!E.paused && !roamPaused && !lodgeShopOpen && noModal && !inIntro) {
          roamSec += dt;
          if (roamSec >= limit) { roamSec = limit; openRoamModal(); }
        }
        const rem = Math.max(0, limit - roamSec);
        if (rem <= 45) {
          const c = Math.ceil(rem);
          if (!roamChipOn || c !== lastRoamCeil) {
            roamChipOn = true; lastRoamCeil = c;
            UI.chips([{ id: "roam", icon: "🧠", label: "Next game", value: UI.clock(rem), warn: rem <= 15 }]);
          }
        } else if (roamChipOn) {
          roamChipOn = false; lastRoamCeil = -1; UI.chips(null);
        }
      } else if (roamChipOn) {
        roamChipOn = false; lastRoamCeil = -1; UI.chips(null);
      }
    } else if (roamChipOn) {
      roamChipOn = false; lastRoamCeil = -1;
    }
  });
  // load the clear-digits font early so canvas text (signs, gates) can use it too
  if (document.fonts && document.fonts.load) document.fonts.load('800 24px "SDDigits"', "0123456789").catch(() => {});
  function lookForKid(look, p) {
    if (!look || !look.suit || look.suit === "none") return look;
    const v = p && SD.save && typeof SD.save.suitVariantOf === "function"
      ? SD.save.suitVariantOf(look.suit, p)
      : look.suitVariant;
    return v ? Object.assign({}, look, { suitVariant: v }) : look;
  }
  function getKid(look, grade, p) {
    const kLook = lookForKid(look, p);
    if (!kid) kid = new SD.Kid.Kid(kLook);
    else kid.setLook(kLook);
    const g = grade != null ? grade : (SD.save.player && SD.save.player.grade) || 3;
    if (typeof kid.setGrade === "function") kid.setGrade(g);
    return kid;
  }
  /** Camera for the dress-up panel: kid on the left, panel on the right. */
  function closeup() {
    const p = kid.root.position, wide = window.innerWidth / window.innerHeight > 1.15;
    const H = (kid && kid._gradeP ? kid._gradeP.height : 1.78), hScale = H / 1.78;
    const cy = p.y + H * 0.52;
    if (wide) {
      const d = 5.4 * hScale, off = d * 0.266;
      E.setCamera([p.x + off, cy + 0.12 + d * 0.065, p.z + d], [p.x + off, cy, p.z]);
    } else {
      const d = 5.4 * hScale;
      E.setCamera([p.x, cy + d * 0.17, p.z + d * 1.06], [p.x, cy - d * 0.17, p.z]);
    }
    kid.faceTo(0);
  }

  /* ---------- Optional neighborhood multiplayer (lazy, flag-gated) ----------
     Loads js/net/*.js strictly when neighborhoods !== "off" or a loopback ?rt=loop preview is requested.
     100% inert (zero downloads, zero timers, zero sockets) on the default flag-OFF pilot build. */
  const NET_SCRIPTS = [
    "js/net/proto.js",
    "js/net/layouts.js",
    "js/net/capsules.js",
    "js/net/porch_audio.js",
    "js/net/street_events.js",
    "js/net/teacher_mod.js",
    "js/net/houses.js",
    "js/net/stickers.js",
    "js/net/live.js",
    "js/net/arena_doors.js",
    "js/net/session.js",
    "js/net/social_town.js",
    "js/net/neighborhood_ui.js",
    "js/net/coop_games.js"
  ];
  let netLoad = null, netLiveUpd = null, netBound = false, netPeople = new Map(), netPeopleAt = 0, netPeopleBusy = false, netMounted = new Set(), netPrevPos = null, netTeacherMod = null;
  let netTreeBonus = 0, netTreePending = 0;
  const NET_EMOTE_FALLBACK = ["wave", "cheer", "clap", "dance", "thumbsup", "hop", "snowangel", "backflip", "juggle", "waddle", "robot", "spin", "frostcomet"];
  function remoteEmoteName(idx) {
    const n = Number(idx);
    if (!Number.isInteger(n) || n < 0) return "wave";
    const list = SD.Kid && Array.isArray(SD.Kid.EMOTE_LIST) ? SD.Kid.EMOTE_LIST : null;
    if (list && n < list.length && list[n] && list[n].id) return list[n].id;
    return NET_EMOTE_FALLBACK[n] || "wave";
  }
  const netStamped = (file) => { const m = document.querySelector('meta[name="snowday-build"]'); return m ? `${file}?v=${m.content}` : file; };
  function netFlagMode() {
    const a = SD.Account;
    if (a && a.flags && a.flags.neighborhoods) return String(a.flags.neighborhoods);
    if (a && a.config && a.config.flags && a.config.flags.neighborhoods) return String(a.config.flags.neighborhoods);
    if (a && a.boot && a.boot.flags && a.boot.flags.neighborhoods) return String(a.boot.flags.neighborhoods);
    if (SD.Flags && SD.Flags.neighborhoods) return String(SD.Flags.neighborhoods);
    return "off";
  }
  function netLoopRequested() {
    try {
      const host = String(location.hostname || "").toLowerCase();
      const local = window.SD_ALLOW_RT_LOOP === true || host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host.endsWith(".local") || host.endsWith(".test");
      return local && new URLSearchParams(location.search || "").get("rt") === "loop";
    } catch (e) { return false; }
  }
  function loadNetScripts() {
    if (netLoad) return netLoad;
    netLoad = NET_SCRIPTS.reduce((chain, src) => chain.then(() => new Promise((ok, no) => {
      const s = document.createElement("script");
      s.src = netStamped(src);
      s.onload = ok;
      s.onerror = () => no(new Error("load failed: " + src));
      document.body.appendChild(s);
    })), Promise.resolve()).catch((e) => { netLoad = null; SD.Diag && SD.Diag.caught("net load", e); return false; });
    return netLoad;
  }
  function mountLiveRemote(r) {
    if (mode !== "hub" || !SD.Town || !r || r.invisible || r.vis === 1) return;
    const info = r.uid ? netPeople.get(r.uid) : null;
    const name = (info && info.display_name) || r.name || "";
    const grade = (info && info.appearance_grade != null) ? info.appearance_grade : (r.grade != null ? r.grade : r.appearance_grade);
    const role = (info && info.role === "staff") || r.role === 1 || r.role === "staff" ? "staff" : "student";
    const remoteLook = (info && info.look) || null;
    SD.Town.addRemote("rt-" + r.slot, remoteLook, name, {
      capsule: !(remoteLook && SD.Kit && SD.Kit.enabled),
      appearanceGrade: grade,
      role,
      vis: 0,
      seated: !!r.seated
    });
    netMounted.add(r.slot);
    if (r.x != null && r.z != null) SD.Town.updateRemote("rt-" + r.slot, r.x, r.z, r.yaw);
  }
  function refreshNetPeople(force) {
    const now = Date.now();
    if (netPeopleBusy || (!force && now - netPeopleAt < 10000)) return;
    netPeopleBusy = true; netPeopleAt = now;
    fetch("/api/v1/me/class/people", { credentials: "same-origin", cache: "no-store" })
      .then((res) => (res && res.ok ? res.json() : null))
      .then((data) => {
        if (!data || !Array.isArray(data.people)) return;
        for (let i = 0; i < data.people.length; i++) {
          const p = data.people[i];
          if (p && p.id) netPeople.set(p.id, p);
        }
        if (mode === "hub" && SD.Live && SD.Live.getRemotes && SD.Town) {
          const list = SD.Live.getRemotes();
          for (let i = 0; i < list.length; i++) {
            const r = list[i];
            if (r && netMounted.has(r.slot) && r.uid && netPeople.has(r.uid)) mountLiveRemote(r);
          }
        }
      })
      .catch(() => { /* optional hydration */ })
      .finally(() => { netPeopleBusy = false; });
  }
  function bindNetToTown() {
    if (netBound || !SD.Live || !SD.Town) return;
    netBound = true;
    const L = SD.Live;
    L.on("join", (r) => {
      mountLiveRemote(r);
      if (r && r.uid && !netPeople.has(r.uid) && !netLoopRequested()) refreshNetPeople(false);
    });
    L.on("leave", (r) => {
      if (r && r.slot != null) { netMounted.delete(r.slot); SD.Town.removeRemote("rt-" + r.slot); }
    });
    L.on("emote", (ev) => {
      if (mode !== "hub" || !SD.Town || !ev || ev.slot == null) return;
      const emoteName = remoteEmoteName(ev.emote);
      let r = null;
      if (typeof L.getRemotes === "function") {
        const list = L.getRemotes();
        for (let i = 0; i < list.length; i++) {
          if (list[i] && list[i].slot === ev.slot) { r = list[i]; break; }
        }
      }
      SD.Town.updateRemote("rt-" + ev.slot, r ? r.x : null, r ? r.z : null, r ? r.yaw : null, emoteName);
    });
    L.on("event", (ev) => {
      const handled = SD.NeighborhoodUI && typeof SD.NeighborhoodUI.triggerStreetEvent === "function"
        ? SD.NeighborhoodUI.triggerStreetEvent(ev)
        : false;
      if (!handled && SD.Town.applyLiveEvent) SD.Town.applyLiveEvent(ev);
    });
    if (typeof L.sendEmote === "function") {
      const prevOnEmote = SD.Town.onEmote;
      SD.Town.onEmote = (name) => {
        if (typeof prevOnEmote === "function") prevOnEmote(name);
        if (L.isActive && L.isActive()) {
          const list = SD.Kid && Array.isArray(SD.Kid.EMOTE_LIST) ? SD.Kid.EMOTE_LIST : null;
          let idx = -1;
          if (list) idx = list.findIndex((e) => e && e.id === name);
          else idx = NET_EMOTE_FALLBACK.indexOf(name);
          if (idx >= 0 && idx <= 12) L.sendEmote(idx);
        }
      };
    }
  }
  function stopLiveTownForGame() {
    stopLiveTown({ keepLiveForGame: true });
  }
  function stopLiveTown(opts) {
    const keepLive = !!(opts && opts.keepLiveForGame);
    if (!keepLive && netLiveUpd && E.offLiveUpdate) { E.offLiveUpdate(netLiveUpd); netLiveUpd = null; }
    if (SD.NeighborhoodUI && typeof SD.NeighborhoodUI.unmount === "function") {
      SD.NeighborhoodUI.unmount(keepLive ? { keepSession: true } : undefined);
    }
    if (netTeacherMod && typeof netTeacherMod.destroy === "function") { try { netTeacherMod.destroy(); } catch (e) {} }
    netTeacherMod = null;
    if (SD.Town && typeof SD.Town.setTeacherMod === "function") SD.Town.setTeacherMod(null);
    netPrevPos = null;
    netMounted.clear();
    if (!keepLive && SD.Live && typeof SD.Live.stop === "function" && SD.Live.isActive && SD.Live.isActive()) SD.Live.stop();
    if (SD.Town && typeof SD.Town.remoteIds === "function") {
      SD.Town.remoteIds().forEach((id) => { if (id.startsWith("rt-")) SD.Town.removeRemote(id); });
    }
  }
  function startLiveTownIfEnabled() {
    const flag = netFlagMode(), loop = netLoopRequested();
    if (!loop && (flag === "off" || !(SD.Account && SD.Account.user))) return;
    loadNetScripts().then((ok) => {
      if (ok === false || mode !== "hub" || !SD.Live) return;
      bindNetToTown();
      if (SD.TeacherMod && typeof SD.TeacherMod.createController === "function" && !netTeacherMod) {
        const u = SD.Account && SD.Account.user;
        const userRole = (u && (u.role === "owner" || (u.role === "teacher" && u.approval === "approved"))) ? "staff" : "student";
        netTeacherMod = SD.TeacherMod.createController({
          role: userRole,
          vis: 0,
          hooks: {
            playChime: () => { if (A.sfx && A.sfx.chime) A.sfx.chime(); },
            speak: (txt) => { if (A.say) A.say(txt, true); },
            onToast: (txt) => { if (UI.toast) UI.toast(txt); },
            onSendHome: () => { if (mode === "hub") goTitle(true); }
          }
        });
        if (SD.Town.setTeacherMod) SD.Town.setTeacherMod(netTeacherMod);
      }
      if (SD.NeighborhoodUI && typeof SD.NeighborhoodUI.mount === "function") {
        SD.NeighborhoodUI.mount({
          loop,
          flag,
          player: SD.save.player,
          town: SD.Town,
          live: SD.Live,
          treeBonus: netTreeBonus,
          onReady: (ctrl) => {
            if (netTreePending > 0 && ctrl && typeof ctrl.advanceTreeProgress === "function") {
              const step = netTreePending;
              netTreePending = 0;
              netTreeBonus += step;
              ctrl.advanceTreeProgress(step);
            }
          }
        });
      }
      const alreadyActive = !!(SD.Live.isActive && SD.Live.isActive());
      const started = alreadyActive || SD.Live.start({ flag, mode: loop ? "loop" : undefined });
      if (started && !loop) refreshNetPeople(true);
      if (started && E.onLiveUpdate && !netLiveUpd) {
        netLiveUpd = E.onLiveUpdate((dt) => {
          SD.Live.step(dt);
          if (mode !== "hub") return;
          if (SD.Town.getLocalPose) {
            const lp = SD.Town.getLocalPose();
            if (lp && SD.NeighborhoodUI && typeof SD.NeighborhoodUI.update === "function") {
              SD.NeighborhoodUI.update(dt, lp);
            }
            if (lp && SD.Live.sendMove) {
              let speed = 0;
              if (netPrevPos && dt > 0.001) {
                speed = Math.min(12, Math.hypot(lp.x - netPrevPos.x, lp.z - netPrevPos.z) / dt);
              }
              netPrevPos = { x: lp.x, z: lp.z };
              SD.Live.sendMove(lp.x, lp.z, lp.yaw, lp.moving ? 1 : 0, speed);
            }
          }
          const remotes = SD.Live.getRemotes();
          for (let i = 0; i < remotes.length; i++) {
            const r = remotes[i];
            if (!r || r.invisible || r.vis === 1) continue;
            if (!netMounted.has(r.slot)) mountLiveRemote(r);
            SD.Town.updateRemote("rt-" + r.slot, r.x, r.z, r.yaw);
          }
        });
      }
    });
  }

  /* ---------- Title ---------- */
  const TITLE_WELCOME_TEXT = "It's a Snow Day! Are you ready to play?";
  let titleGreeted = false, titlePendingGreet = false;
  function playTitleWelcome() {
    if (mode !== "title" || titleGreeted) return;
    const st = SD.save && SD.save.settings;
    if (!A.on || (st && st.readAloud === false)) { titlePendingGreet = false; return; }
    titlePendingGreet = true;
    A.playVoiceClip("ui:title_welcome", "narrator", TITLE_WELCOME_TEXT, {
      noFallback: true,
      onStart() { titleGreeted = true; titlePendingGreet = false; }
    });
  }
  async function goTitle(fade) {
    saveClock();
    if (fade) await UI.fade(true);
    cleanupAssistive();
    if (SD.Access && SD.Access.apply) SD.Access.apply(null);
    brainBoostPending = false; brainBoostStrict = false;
    lodgeShopOpen = false; E.paused = false; resetRoam();
    titleGreeted = false; titlePendingGreet = false;
    netTreeBonus = 0; netTreePending = 0;
    stopLiveTown();
    UI.hideAll(); if ($("lodgeJumpBtn")) $("lodgeJumpBtn").hidden = true; if ($("lodgeDock")) $("lodgeDock").hidden = true; if ($("lodgeEmoteWheel")) $("lodgeEmoteWheel").hidden = true; SD.Town.exit(); if (SD.Lodge) SD.Lodge.exit(); SD.Hub.exit(); SD.save.player = null; mode = "title";
    // the kid on the title is the player who played last (a random kid on a new computer)
    const lastP = SD.save.players.filter((p) => !SD.Account || SD.Account.onTitle(p)).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
    getKid(lastP ? lastP.look : SD.Kid.randomLook(), lastP ? (lastP.grade || 3) : 3, lastP);
    SD.Hub.enter(kid, () => {}, { noSigns: true }); E.pointerHandler = null;
    titleCamera();
    UI.renderTitle(enterHub); if (SD.AccountUI) SD.AccountUI.title(); $("title").hidden = false; if ($("soundBtn")) $("soundBtn").hidden = false;
    A.unlock(); A.music("title");
    if (fade) await UI.fade(false);
    if (mode === "title") playTitleWelcome();
    setTimeout(() => kid && mode === "title" && kid.react("wave"), 600);
  }
  /** Title view: the card is on the left, so the camera looks left of the kid: kid and house show on the right. */
  function titleCamera() {
    const wide = window.innerWidth / window.innerHeight > 1.15;
    if (wide) { kid.place(TITLE_KID[0], TITLE_KID[1], -0.27); E.setCamera([-2.2, 4.4, 13.2], [-2.2, 2.9, -4], true); }
    else E.setCamera([0, 5.2, 12], [0, 3.6, -4], true);
  }
  const TITLE_KID = [1.75, 2];
  window.addEventListener("resize", () => { if (mode === "title" && kid) titleCamera(); });
  UI.onPlayersChanged = () => { if (mode === "title") UI.renderTitle(enterHub); };
  UI.onGradeChanged = (p) => {
    if (kid && typeof kid.setGrade === "function") kid.setGrade((p && p.grade) || 3);
    if (mode === "hub" && kid) kid.react("hop");
  };

  $("newBtn").onclick = () => {
    titlePendingGreet = false;
    A.unlock(); A.sfx.tap(); mode = "create"; UI.hideAll();
    getKid(SD.Kid.randomLook(), 3); kid.place(SD.Hub.KID_HOME[0], SD.Hub.KID_HOME[1], 0); closeup();
    UI.openCreator({
      kid,
      onDone(d) {
        const p = SD.save.normPlayer({ name: d.name.trim(), look: d, grade: d.grade, subject: d.subject });
        SD.save.players.push(p); SD.save.persist(); kid.react("cheer"); A.sfx.cheer();
        setTimeout(() => enterHub(p), 700);
      },
      onCancel() { goTitle(false); }
    });
    A.say(UI.NAME_SAY);
  };

  /* For the account screens (account_ui.js). who = {name, grade}: dress up for the first time, without the name and grade pages. */
  App.goTitle = goTitle; App.enterHub = enterHub;
  App.dressUp = (who, onDone) => {
    titlePendingGreet = false; mode = "create"; UI.hideAll();
    getKid(SD.Kid.randomLook(), who.grade); kid.place(SD.Hub.KID_HOME[0], SD.Hub.KID_HOME[1], 0); closeup();
    UI.openCreator({ kid, account: who, onDone(d) { kid.react("cheer"); A.sfx.cheer(); const p = onDone(d); setTimeout(() => enterHub(p), 700); }, onCancel() { goTitle(false); } });
    A.say("Pick your clothes.");
  };

  /* ---------- Blind-Assistive Audio Village Hub ---------- */
  let activeHubGames = [], activeHubAnnounce = null;
  function showAudioHub(p) {
    const hub = $("audioHub"), grid = $("ahubGrid"), status = $("ahubStatus"), voiceBtn = $("ahubVoiceBtn"), exitBtn = $("ahubExit");
    if (!hub || !grid || !p || mode !== "hub" || SD.Town.asking()) return;   // a present is being opened, with its question
    cleanupAssistive();
    SD.Town.onPresent = () => { if (!hub.hidden) showAudioHub(p); };   // say the new list when one arrives
    const allGames = SD.Games && SD.Games.list ? SD.Games.list() : [];
    const unlocked = allGames.filter((g) => !SD.save.ownsGame || SD.save.ownsGame(g.id, p));
    const games = (unlocked.length ? unlocked : allGames).slice(0, 9);
    const cur = SD.Currency;
    const coinsFmt = cur ? cur.formatFull(p.coins, p.grade) : (p.coins + " coins");
    const coinsSay = cur ? cur.say(p.coins, p.grade) : (p.coins + (p.coins === 1 ? " coin" : " coins"));
    if (status) status.textContent = `${p.name} · ${coinsFmt}` + (SD.Account && SD.Account.isAccount(p) ? "" : ` · ${UI.gsLabel(p)}`);

    const items = [];
    activeHubGames = [];
    games.forEach((g, i) => {
      const num = i + 1;
      const item = {
        num, icon: g.icon || "❄️", label: g.name,
        aliases: [String(num), g.name, g.id],
        action: () => { if (hub.hidden) return; cleanupAssistive(); startGame(g.id); }
      };
      items.push(item);
      activeHubGames.push(item);
    });
    const present = SD.Town.presentWaiting();
    if (present) {
      items.push({
        badge: present.icon, icon: present.icon, label: present.label,
        aliases: present.aliases,
        action: async () => { if (hub.hidden) return; cleanupAssistive(); await SD.Town.openPresent(); if (SD.save.player === p && hub.hidden) showAudioHub(p); }
      });
    }
    if (SD.Lodge) {
      items.push({
        badge: "🏔️", icon: "🏔️", label: "Winter Lodge",
        aliases: ["lodge", "timber lodge", "shop", "boutique"],
        action: () => { if (hub.hidden) return; cleanupAssistive(); enterLodge(); }
      });
    }
    items.push({
      badge: "👕", icon: "👕", label: "Closet",
      aliases: ["closet", "clothes", "change clothes", "dress up"],
      action: () => { if (hub.hidden) return; cleanupAssistive(); openCloset(); }
    });

    const announce = () => {
      const gameSpoken = games.map((g, i) => `${i + 1}, ${g.name}`).join(". ");
      const tail = SD.Lodge ? "Or say Winter Lodge, Closet, Repeat, or Back to Title." : "Or say Closet, Repeat, or Back to Title.";
      const summary = `Welcome to Snow Day Village, ${p.name}! You have ${coinsSay}. Press 1 to ${games.length}, or say a game name: ${gameSpoken}. ${present ? present.say + " " : ""}${tail}`;
      if (A.say) A.say(summary, true);
      if (SD.Access && SD.Access.announce) SD.Access.announce(summary);
    };
    activeHubAnnounce = announce;

    items.push({
      badge: "🔊", icon: "🔊", label: "Repeat Coins & Options",
      aliases: ["repeat", "coins", "options", "help", "again"],
      action: () => { if (!hub.hidden) announce(); }
    });

    grid.innerHTML = "";
    const voiceChoices = [];
    items.forEach((item, idx) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ahub-btn";
      if (item.num) {
        b.innerHTML = `<span class="ahub-num">${U.esc(String(item.num))}</span><span class="ahub-ic" aria-hidden="true">${U.esc(item.icon)}</span><span class="ahub-lbl">${U.esc(item.label)}</span>`;
      } else {
        b.innerHTML = `<span class="ahub-num is-ic" aria-hidden="true">${U.esc(item.badge || item.icon || "•")}</span><span class="ahub-lbl">${U.esc(item.label)}</span>`;
      }
      b.setAttribute("aria-label", item.num ? `${item.num}. ${item.label}` : item.label);
      b.onclick = () => { A.unlock(); A.sfx.tap(); item.action(); };
      grid.appendChild(b);
      voiceChoices.push({
        index: idx + 1, num: item.num || null, text: item.label, label: item.label,
        aliases: item.aliases, words: item.aliases, keywords: item.aliases,
        el: b, onPick: item.action, action: item.action
      });
    });

    const exitAction = () => { if (hub.hidden) return; cleanupAssistive(); goTitle(true); };
    if (exitBtn) exitBtn.onclick = () => { A.unlock(); A.sfx.tap(); exitAction(); };
    voiceChoices.push({
      index: voiceChoices.length + 1, text: "Back to Title", label: "Back to Title",
      aliases: ["back", "title", "back to title", "exit", "switch player", "leave"],
      words: ["back", "title", "back to title", "exit", "switch player", "leave"],
      el: exitBtn, onPick: exitAction, action: exitAction
    });

    const startVoice = () => {
      if (hub.hidden || mode !== "hub") return;
      if (SD.Voice && SD.Voice.listenChoices) {
        SD.Voice.listenChoices(voiceChoices, (picked) => {
          if (picked && picked.action && !hub.hidden) picked.action();
        }, { prompt: "Say a number or game name" });
      }
    };
    if (voiceBtn) voiceBtn.onclick = () => { A.unlock(); A.sfx.tap(); startVoice(); };

    hub.hidden = false;
    announce();
    if (SD.Access && SD.Access.is && SD.Access.is("voice")) startVoice();
    if (SD.Access && SD.Access.is && SD.Access.is("switchScan") && SD.Access.startScan) {
      const scanBtns = Array.from(hub.querySelectorAll("button")).filter((b) => !b.hidden && !b.disabled);
      try { SD.Access.startScan(scanBtns); } catch (e) { SD.Access.startScan(hub); }
    } else if (grid.firstElementChild) {
      try { grid.firstElementChild.focus(); } catch (e) {}
    }
  }

  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tg = e.target;
    if (tg && (tg.tagName === "INPUT" || tg.tagName === "TEXTAREA" || tg.tagName === "SELECT" || tg.isContentEditable)) return;
    const noOtherModal = isHidden("create") && isHidden("settings") && isHidden("accessModal") && isHidden("confirm") && isHidden("roamModal") && isHidden("yardSpotModal");
    if (!noOtherModal || mode !== "hub") return;
    const hub = $("audioHub");
    const blind = !!(SD.Access && SD.Access.is && SD.Access.is("blind"));
    if (hub && !hub.hidden) {
      if (/^[1-9]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        if (activeHubGames[idx]) { e.preventDefault(); A.unlock(); A.sfx.tap(); activeHubGames[idx].action(); }
        return;
      }
      if (e.key === " " && !(SD.Access && SD.Access.is && SD.Access.is("switchScan")) && !(tg && tg.tagName === "BUTTON")) {
        e.preventDefault();
        if (activeHubAnnounce) activeHubAnnounce();
      }
    } else if (blind && e.key === " ") {
      e.preventDefault();
      if (SD.save.player) showAudioHub(SD.save.player);
    }
  });

  /* ---------- The town (mode "hub") ---------- */
  const LODGE_TABS = { gear: 1, suits: 1, rides: 1, lodge: 1, pets: 1, porch: 1, emotes: 1 };
  function handleTownCloset(startTab) {
    if (typeof startTab === "string" && LODGE_TABS[startTab] && SD.Lodge) enterLodge();
    else openCloset(startTab);
  }
  /** at: a game id = come back at that game's entrance; "home" = by the front gate, no door scene; nothing = leave the front door. */
  let askedToKeep = false;
  /** Safari deletes what a page saved after 7 days without a visit, unless the page asked to keep it. Firefox would show a question: not there. */
  function askToKeep() {
    if (askedToKeep || !navigator.storage || !navigator.storage.persist || /firefox/i.test(navigator.userAgent)) return;
    askedToKeep = true; try { navigator.storage.persist().catch(() => {}); } catch (e) {}
  }
  async function enterHub(p, noFade, at) {
    askToKeep();
    if (mode === "title" || mode === "create") { E.worldClock = SD.save.clockOf(p, true); boostAt = E.worldClock.play; }
    if (mode === "title") { titlePendingGreet = false; if (A.hush) A.hush(); }
    A.unlock();
    if (!noFade) await UI.fade(true);
    if (SD.Assets && SD.Assets.ready) await SD.Assets.ready(800);
    cleanupAssistive();
    lodgeShopOpen = false; E.paused = false; roamPaused = false; roamChipOn = false; lastRoamCeil = -1;
    UI.hideAll(); if ($("lodgeJumpBtn")) $("lodgeJumpBtn").hidden = true; if ($("lodgeDock")) $("lodgeDock").hidden = true; if ($("lodgeEmoteWheel")) $("lodgeEmoteWheel").hidden = true; mode = "hub"; SD.save.player = p;
    if (SD.Access && SD.Access.apply) SD.Access.apply(p);
    const blindMode = !!(SD.Access && SD.Access.is && SD.Access.is("blind"));
    getKid(p.look, p.grade || 3, p); if (SD.Lodge) SD.Lodge.exit(); SD.Hub.exit();
    const ridePaint = (p && p.equip && p.equip.sledPaint) || "gold";
    SD.Town.enter(kid, {
      player: p,
      at: at || null,
      intro: !at && !blindMode,
      ridePaint,
      onPlay: startGame,
      onCloset: handleTownCloset,
      onYardSpot(slotId, slotLabel) {
        UI.openYardSpot(slotId, slotLabel, () => {
          const pl = SD.save.player;
          if (pl && SD.Town.refreshPorch) SD.Town.refreshPorch(pl);
        });
      }
    });
    const tod = SD.save.settings && SD.save.settings.timeOfDay;
    if (tod && tod !== "cycle") { if (E.cycleTimeOfDay) E.cycleTimeOfDay(false); if (E.env) E.env(tod); }
    if (SD.Town.refreshEmotes) SD.Town.refreshEmotes();
    UI.setPlayerChip(p); UI.setCoins(p.coins); UI.chips(null); UI.setGradePill(p);
    $("hud").hidden = false; if ($("soundBtn")) $("soundBtn").hidden = false; $("dock").hidden = false;
    if (!noFade) await UI.fade(false);
    if (mode !== "hub") return;
    if (blindMode) showAudioHub(p);
    else if (at && !brainBoostPending && !brainBoostStrict) A.say(at === "home" || at === "rideshop" ? "Looking good!" : "Where to next?");
    startLiveTownIfEnabled();
    if (!brainBoostPending && !brainBoostStrict && SD.Remediation && SD.Remediation.maybeShow) {
      await SD.Remediation.maybeShow(p);
    }
  }

  /* ---------- Timber Resort Lodge (mode "lodge") ---------- */
  async function enterLodge() {
    if (mode !== "hub" || !SD.Lodge) return;
    mode = "lodge"; lodgeShopOpen = false;
    const p = SD.save.player;
    if (kid && typeof kid.setGrade === "function") kid.setGrade((p && p.grade) || 3);
    const squallWarmup = SD.Town.consumeSquallWarmup && SD.Town.consumeSquallWarmup();
    await UI.fade(true);
    if (SD.Assets && SD.Assets.ready) await SD.Assets.ready(800);
    if (mode !== "lodge") return;
    cleanupAssistive();
    if (SD.Access && SD.Access.apply) SD.Access.apply(p);
    stopLiveTown();
    SD.Town.exit(); SD.Hub.exit();
    $("dock").hidden = true; UI.setGradePill(null); UI.banner(""); UI.chips(null); roamChipOn = false; lastRoamCeil = -1;
    UI.setPlayerChip(p); UI.setCoins(p.coins);
    $("hud").hidden = false;
    if ($("soundBtn")) $("soundBtn").hidden = false;
    if ($("lodgeDock")) $("lodgeDock").hidden = false;
    if ($("lodgeJumpBtn")) $("lodgeJumpBtn").hidden = false;
    SD.Lodge.enter(kid, {
      player: p,
      squallWarmup,
      onShop(tab) { openLodgeShop(tab); },
      onExit() { enterHub(p, false, "rideshop"); }
    });
    await UI.fade(false);
    if (mode === "lodge" && !squallWarmup) A.say("Welcome to Winter Lodge! Walk up to any corner to shop.");
  }
  function openLodgeShop(startTab) {
    if (mode !== "lodge" || !SD.Lodge || lodgeShopOpen) return;
    const p = SD.save.player; if (!p) return;
    lodgeShopOpen = true;
    const prevPtr = E.pointerHandler; E.pointerHandler = null;
    SD.Lodge.lockCamera(true);
    $("hud").hidden = true;
    if ($("soundBtn")) $("soundBtn").hidden = true;
    if ($("audioMixer")) $("audioMixer").hidden = true;
    if ($("lodgeJumpBtn")) $("lodgeJumpBtn").hidden = true;
    if ($("lodgeDock")) $("lodgeDock").hidden = true;
    if ($("lodgeEmoteWheel")) $("lodgeEmoteWheel").hidden = true;
    const finishShop = () => {
      lodgeShopOpen = false;
      if (mode === "lodge") {
        E.pointerHandler = prevPtr;
        $("hud").hidden = false;
        if ($("soundBtn")) $("soundBtn").hidden = false;
        if ($("lodgeDock")) $("lodgeDock").hidden = false;
        if ($("lodgeJumpBtn")) $("lodgeJumpBtn").hidden = false;
        SD.Lodge.refreshPlayer();
        SD.Lodge.lockCamera(false);
        UI.setCoins(p.coins);
        UI.setPlayerChip(p);
      }
    };
    UI.openCreator({
      kid, player: p, mode: "lodge", startTab,
      onDone(d) {
        p.look = SD.Kid.normLook(d);
        if (d && d.suit && d.suit !== "none" && d.suitVariant && SD.save.setSuitVariant) {
          SD.save.setSuitVariant(d.suit, d.suitVariant);
        }
        p.updatedAt = Date.now(); SD.save.persist();
        kid.setLook(lookForKid(p.look, p));
        finishShop();
        kid.react("cheer"); UI.toast("Looking good!");
      },
      onCancel() {
        kid.setLook(lookForKid(p.look, p));
        finishShop();
      }
    });
  }
  /* Change clothes: a quick trip back to the front yard (the dress-up view), then out by the gate again.
     startTab: a closet tab id ("rides" from the Ride Shop: the kid comes back out at the shop). */
  async function openCloset(startTab) {
    if (mode !== "hub") return; mode = "closet";
    const p = SD.save.player, back = startTab === "rides" && SD.Town.PLACES.rideshop ? "rideshop" : "home";
    startTab = typeof startTab === "string" ? startTab : undefined;
    await UI.fade(true);
    if (SD.Assets && SD.Assets.ready) await SD.Assets.ready(800);
    cleanupAssistive();
    stopLiveTown();
    SD.Town.exit(); $("dock").hidden = true; $("hud").hidden = true; if ($("soundBtn")) $("soundBtn").hidden = true; if ($("audioMixer")) $("audioMixer").hidden = true; UI.setGradePill(null); UI.banner("");
    SD.Hub.enter(kid, () => {}, { noSigns: true }); E.pointerHandler = null;
    if (kid && typeof kid.setGrade === "function") kid.setGrade((p && p.grade) || 3);
    kid.place(SD.Hub.KID_HOME[0], SD.Hub.KID_HOME[1], 0); closeup();
    UI.openCreator({
      kid, player: p, startTab,
      onDone(d) {
        p.look = SD.Kid.normLook(d);
        if (d && d.suit && d.suit !== "none" && d.suitVariant && SD.save.setSuitVariant) {
          SD.save.setSuitVariant(d.suit, d.suitVariant);
        }
        p.updatedAt = Date.now();
        SD.save.persist();
        kid.setLook(lookForKid(p.look, p));
        kid.react("cheer");
        UI.toast("Looking good!");
        setTimeout(() => enterHub(p, false, back), 600);
      },
      onCancel() { kid.setLook(lookForKid(p.look, p)); enterHub(p, false, back); }
    });
    await UI.fade(false);
    A.say(startTab === "rides" ? UI.ridesSay() : "Pick your clothes.");
  }

  /* ---------- Games ---------- */
  async function startGame(id, skipArenaDoors, launchOpts) {
    if (mode !== "hub" || !SD.Games.get(id)) return;
    if (id === "snowball" && !skipArenaDoors && SD.NeighborhoodUI && SD.NeighborhoodUI.shouldShowSnowballDoors && SD.NeighborhoodUI.shouldShowSnowballDoors()) {
      SD.NeighborhoodUI.openSnowballDoors({
        onStart: (selMode, res, launch) => {
          startGame("snowball", true, launch || { mode: selMode, res, solo: !!(res && res.solo) });
        }
      });
      return;
    }
    const nbhdWasMounted = !!(SD.NeighborhoodUI && SD.NeighborhoodUI.getState && SD.NeighborhoodUI.getState().mounted);
    const mpLaunch = (id === "snowball" && launchOpts && !launchOpts.solo && launchOpts.session)
      ? launchOpts
      : null;
    const coopLive = !!(nbhdWasMounted && SD.CoopGames && typeof SD.CoopGames.supports === "function" && SD.CoopGames.supports(id) && SD.Live && SD.Live.isActive && SD.Live.isActive());
    if (mpLaunch) {
      if (SD.NeighborhoodUI && typeof SD.NeighborhoodUI.takeSnowballLaunch === "function") {
        SD.NeighborhoodUI.takeSnowballLaunch();
      }
      SD.Games._pendingSnowball = mpLaunch;
    } else if (SD.Games) {
      SD.Games._pendingSnowball = null;
    }
    if (!brainBoostPending) resetRoam();
    mode = "game"; await UI.fade(true);
    cleanupAssistive();
    if (SD.Access && SD.Access.apply) SD.Access.apply(SD.save.player);
    const curP = SD.save.player;
    if (kid && typeof kid.setGrade === "function") kid.setGrade((curP && curP.grade) || 3);
    if (mpLaunch || coopLive) stopLiveTownForGame();
    else stopLiveTown();
    SD.Town.exit(); SD.Hub.exit(); $("dock").hidden = true; if ($("lodgeJumpBtn")) $("lodgeJumpBtn").hidden = true; if ($("lodgeDock")) $("lodgeDock").hidden = true; if ($("lodgeEmoteWheel")) $("lodgeEmoteWheel").hidden = true; $("hud").hidden = false; if ($("soundBtn")) $("soundBtn").hidden = false; UI.setGradePill(null);
    SD.Games.start(id, kid, async (info) => {
      if (SD.Games) SD.Games._pendingSnowball = null;
      const coopTreeTicks = (SD.CoopGames && typeof SD.CoopGames.consumePendingTreeTicks === "function")
        ? SD.CoopGames.consumePendingTreeTicks()
        : 0;
      if (nbhdWasMounted && coopTreeTicks > 0) netTreePending += coopTreeTicks;
      if (brainBoostPending && !(info && info.completed)) {
        brainBoostStrict = true;
        await enterHub(SD.save.player, false, id);
        if (mode === "hub") openRoamModal(true);
        return;
      }
      if (info && info.completed) {
        brainBoostPending = false;
        brainBoostStrict = false;
        if (nbhdWasMounted) netTreePending += 1;
      }
      resetRoam();
      await enterHub(SD.save.player, false, id);
    });
    await UI.fade(false);
  }
  App.startGame = startGame;
  App.enterLodge = enterLodge;

  /** Wire a touchscreen Jump button so pointerdown fires immediately without steering the canvas, while keeping Enter/Space click support. */
  function wireJumpBtn(id, fn) {
    const btn = $(id);
    if (!btn) return;
    let sawPtr = false;
    const clearPtr = () => { setTimeout(() => { sawPtr = false; }, 0); };
    btn.addEventListener("pointerdown", (e) => {
      if (e.button != null && e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      sawPtr = true;
      window.addEventListener("pointerup", clearPtr, { once: true });
      window.addEventListener("pointercancel", clearPtr, { once: true });
      A.unlock();
      fn();
    });
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (sawPtr) { sawPtr = false; return; }
      A.unlock();
      fn();
    });
  }
  wireJumpBtn("jumpBtn", () => { if (SD.Town && SD.Town.jump) SD.Town.jump(); });
  wireJumpBtn("lodgeJumpBtn", () => { if (SD.Lodge && SD.Lodge.jump) SD.Lodge.jump(); });

  $("homeBtn").onclick = async () => {
    A.sfx.tap();
    if (mode === "game") {
      // game time stands still while the kid decides
      const was = E.paused; E.paused = true;
      const leave = await UI.confirm("Leave this game?", "You keep the coins you’ve already earned.", "Leave");
      if (leave) SD.Games.quit(); else if (SD.Games.running()) E.paused = was;
    }
    else if (mode === "lodge") {
      if (A.sfx && A.sfx.lodgeDoor) A.sfx.lodgeDoor();
      const p = SD.save.player;
      if (p) enterHub(p, false, "rideshop");
      else goTitle(true);
    }
    else if (mode === "hub") goTitle(true);
  };
  document.addEventListener("contextmenu", (e) => e.preventDefault());
  function onFirstGesture(e) {
    if (!A.ctx || A.ctx.state !== "running") A.unlock();
    if (mode === "title" && titlePendingGreet && !titleGreeted) {
      const t = e && e.target;
      if (!t || !t.closest || !t.closest(".pcard, #newBtn, #teacherBtn, #audioMixer, #soundBtn")) {
        playTitleWelcome();
      }
    }
  }
  // on an iPad or iPhone a finger going down is not yet a "real" tap that may start sound: lifting it, or the click, is
  ["pointerdown", "pointerup", "click"].forEach((t) => window.addEventListener(t, onFirstGesture));
  window.addEventListener("keydown", onFirstGesture);

  E.start();
  goTitle(false);
})(window.SD);

/* Snow Day core: the HTML screens (title, make-a-kid / closet, HUD, banner, results, teacher settings). */
(function (SD) {
  "use strict";
  const UI_STAMP = (/\?v=[^#]+/.exec((document.currentScript && document.currentScript.src) || "") || [""])[0];   // the build's name on this file: browsers keep scripts for a year
  const U = SD.U, A = SD.A, $ = U.$, esc = U.esc, LOOK = SD.LOOK;
  const UI = {};

  /* ---------- Little helpers ---------- */
  const SCREENS = ["title", "create", "hud", "dock", "results", "settings", "confirm", "actions", "roamModal", "accessModal", "audioHub", "yardSpotModal", "goalsModal", "remediationModal", "audioMixer", "soundBtn"];
  UI.hideAll = function () {
    if (C) UI.closeCreator();
    if (SD.Whiteboard && SD.Whiteboard.close) SD.Whiteboard.close();
    if (SD.MathTools && SD.MathTools.hideAll) SD.MathTools.hideAll();
    if (SD.Voice && SD.Voice.stop) SD.Voice.stop();
    SCREENS.forEach((id) => { const el = $(id); if (el) el.hidden = true; });
    if ($("soundBtn")) $("soundBtn").setAttribute("aria-expanded", "false");
    if ($("lodgeJumpBtn")) $("lodgeJumpBtn").hidden = true;
    if ($("lodgeDock")) $("lodgeDock").hidden = true;
    if ($("lodgeEmoteWheel")) $("lodgeEmoteWheel").hidden = true;
    if ($("lookUpBtn")) $("lookUpBtn").hidden = true;
    UI.banner(""); $("qCard").classList.remove("open"); UI.setGradePill(null);
    if (typeof syncMixerUI === "function") syncMixerUI();
  };

  /* ---------- Currency formatting helpers (uses SD.Currency when loaded) ---------- */
  const Cur = () => SD.Currency || null;
  const curIsMoney = (grade) => { const c = Cur(); return !!(c && c.isMoney(grade)); };
  const curFmt = (base, grade) => { const c = Cur(); return c ? c.format(base, grade) : String(Math.round(+base || 0)); };
  const curFull = (base, grade) => {
    const c = Cur();
    if (c) return c.formatFull(base, grade);
    const n = Math.round(+base || 0);
    return n + (Math.abs(n) === 1 ? " coin" : " coins");
  };
  const curDelta = (base, grade) => {
    const c = Cur();
    if (c) return c.formatDelta(base, grade);
    const n = Math.round(+base || 0);
    return (n >= 0 ? "+" : "") + n;
  };
  const curSay = (base, grade) => {
    const c = Cur();
    if (c) return c.say(base, grade);
    const n = Math.round(+base || 0);
    return n + (Math.abs(n) === 1 ? " coin" : " coins");
  };
  const curCheckout = (have, cost, grade) => {
    const c = Cur();
    if (c) return c.checkoutText(have, cost, grade);
    const h = Math.max(0, Math.round(+have || 0)), k = Math.max(0, Math.round(+cost || 0));
    return h >= k ? `${h} - ${k} = ${h - k} ${h - k === 1 ? "coin" : "coins"} left` : `Need ${k - h} more`;
  };
  const curChipHtml = (base, grade) => (curIsMoney(grade) ? "" : '<span class="coin" aria-hidden="true"></span>') + esc(curFmt(base, grade));
  const curNeedHtml = (needBase, grade) => `Need ${esc(curFmt(needBase, grade))} more${curIsMoney(grade) ? "" : ' <span class="coin" aria-hidden="true"></span>'}`;
  UI.fade = (on) => { $("fade").classList.toggle("on", on); return U.sleep(420); };
  let toastT = null;
  UI.toast = function (msg) {
    const t = $("toast");
    clearTimeout(toastT);
    if (!msg) { t.classList.remove("show", "at-bottom"); return; }
    t.textContent = msg;
    // with the creator / closet panel open the toast sits over the kid on the left, never on the panel's tabs
    const card = !$("create").hidden && document.querySelector("#create .card"), r = card && card.getBoundingClientRect(), side = !!r && r.left > 240;
    const dock = $("mathToolsDock"), board = $("mathBoard"), b = $("banner");
    const bannerUp = !side && !!(b && b.classList.contains("show"));
    const toolsUp = !side && ((dock && !dock.hidden) || (board && !board.hidden) || bannerUp);
    t.classList.toggle("at-kid", side);
    t.classList.toggle("at-bottom", toolsUp);
    t.style.left = side ? (r.left / 2).toFixed(0) + "px" : ""; t.style.maxWidth = side ? (r.left - 28).toFixed(0) + "px" : "";
    t.classList.add("show"); toastT = setTimeout(() => t.classList.remove("show"), 2200);
  };
  let bannerT = null, bannerSay = "";
  /**
   * Big message near the top of the screen. ms=0 keeps it up until the next banner call.
   * speakText (a string, or true = read the text) reads it aloud and puts the yellow "hear it again" button on the
   * banner's left end; it repeats that banner for as long as the banner is up.
   */
  UI.banner = function (text, ms, speakText) {
    const b = $("banner"), h = $("bannerHear"), bd = $("bannerBoard"); clearTimeout(bannerT);
    if (!text) {
      b.classList.remove("show"); bannerSay = "";
      if (bd) bd.hidden = true;
      return;
    }
    $("bannerText").textContent = text; b.classList.add("show");
    bannerSay = speakText ? (speakText === true ? String(text) : String(speakText)) : "";
    h.hidden = !bannerSay; b.classList.toggle("can-hear", !!bannerSay);
    if (bd) bd.hidden = !(SD.Whiteboard && SD.Whiteboard.canShowBanner && SD.Whiteboard.canShowBanner(text));     // only when the banner is the question
    if (SD.MathTools && SD.MathTools.syncButtons) SD.MathTools.syncButtons();
    if (bannerSay) A.say(bannerSay);
    if (ms !== 0) bannerT = setTimeout(() => b.classList.remove("show"), ms || 2400);
  };
  $("bannerHear").onclick = () => { if (bannerSay) { A.unlock(); A.say(bannerSay, true, { asked: true }); } };
  /** Buttons along the bottom during a game. list = [{label, kind:"red"|"green"|"white", onClick}] or [] to hide. */
  UI.actions = function (list) {
    const box = $("actions"); box.innerHTML = "";
    (list || []).forEach((a) => { const b = document.createElement("button"); b.className = "btn " + (a.kind || "white"); b.textContent = a.label; b.onclick = () => { A.sfx.tap(); a.onClick(); }; box.appendChild(b); });
    box.hidden = !(list && list.length);
  };
  /** Yes / no dialog. o = { no: label ("Keep playing"; null = no such button),
      kind: yes button color ("red" | "green"), pic: html above the head, ic, noIc: pictures on the buttons, told: it is read aloud already }. */
  UI.confirm = function (head, text, yes, o) {
    o = o || {};
    return new Promise((r) => {
      $("cfHead").textContent = head; $("cfText").textContent = text; $("cfYes").textContent = yes || "Leave";
      $("cfNo").textContent = o.no || "Keep playing"; $("cfNo").hidden = o.no === null; $("cfYes").dataset.ic = o.ic || (o.kind === "green" ? "✅" : "🚪"); $("cfNo").dataset.ic = o.noIc || (o.no ? "✖️" : "▶️"); $("cfYes").className = "btn " + (o.kind || "red");
      const pic = $("cfPic"); if (pic) { pic.innerHTML = o.pic || ""; pic.hidden = !o.pic; }
      $("confirm").classList.toggle("has-pic", !!o.pic);
      $("confirm").hidden = false; if (!o.told && SD.Notices) SD.Notices.tell(`${head} ${text}`);
      $("cfYes").onclick = () => { $("confirm").hidden = true; r(true); };
      $("cfNo").onclick = () => { $("confirm").hidden = true; r(false); };
    });
  };

  /* ---------- Teacher PIN (the owner's classroom testing) ----------
     Teacher settings and the grade/subject picker ask for this PIN so kids can't change timers or grades.
     Only a speed bump (anyone can read it in this file): a stopgap until the teacher dashboard and Google sign-in exist.
     After a right PIN it stays open for 5 minutes. */
  const TEACHER_PIN = "1225", PIN_GRACE_MS = 5 * 60 * 1000;
  let pinOkUntil = 0;
  /** Resolves true once the teacher PIN is entered (or it was entered in the last 5 minutes), false on Cancel. */
  UI.askPin = function () {
    if (SD.Account && SD.Account.user) return Promise.resolve(false);   // signed in: the teacher page has the settings, no PIN here
    if (Date.now() < pinOkUntil) return Promise.resolve(true);
    return new Promise((done) => {
      const pad = $("pinPad"), dots = $("pinDots"), keys = $("pinKeys");
      let typed = "";
      const show = () => [...dots.children].forEach((d, i) => d.classList.toggle("on", i < typed.length));
      const finish = (ok) => {
        pad.hidden = true; document.removeEventListener("keydown", onKey, true);
        if (ok) pinOkUntil = Date.now() + PIN_GRACE_MS;
        done(ok);
      };
      const press = (k) => {
        A.sfx.tap();
        if (k === "back") typed = typed.slice(0, -1);
        else if (typed.length < 4) typed += k;
        dots.classList.remove("bad"); show();
        if (typed.length < 4) return;
        if (typed === TEACHER_PIN) { setTimeout(() => finish(true), 120); return; }
        void dots.offsetWidth; dots.classList.add("bad"); $("pinText").textContent = "That’s not the PIN. Try again.";
        setTimeout(() => { typed = ""; show(); }, 380);
      };
      const onKey = (e) => {
        if (/^[0-9]$/.test(e.key)) press(e.key);
        else if (e.key === "Backspace") press("back");
        else if (e.key === "Escape") finish(false);
        else return;
        e.preventDefault(); e.stopPropagation();
      };
      keys.innerHTML = "";
      ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "back"].forEach((k) => {
        if (!k) { keys.appendChild(document.createElement("span")); return; }
        const b = el("button", "btn white", k === "back" ? "⌫" : k); b.type = "button";
        b.setAttribute("aria-label", k === "back" ? "Delete" : k);
        b.onclick = () => press(k); keys.appendChild(b);
      });
      $("pinCancel").onclick = () => { A.sfx.tap(); finish(false); };
      $("pinText").textContent = "Enter the 4-digit teacher PIN."; dots.classList.remove("bad"); show();
      pad.hidden = false; document.addEventListener("keydown", onKey, true);
    });
  };

  /* ---------- HUD ---------- */
  UI.setPlayerChip = function (p) {
    $("nameChip").innerHTML = `<img alt="" src="${SD.Kid.portrait(p.look, 88)}">${esc(p.name)}`;
    UI.updateGoalsBadge(p);
  };
  UI.setCoins = function (n, pop) {
    const chip = $("coinChip"), coinIcon = chip && chip.querySelector(".coin");
    const grade = SD.save && SD.save.player ? SD.save.player.grade : undefined;
    const money = curIsMoney(grade);
    if (coinIcon) coinIcon.hidden = money;
    if (chip) chip.classList.toggle("is-money", money);
    $("coinNum").textContent = curFmt(n, grade);
    const sc = $("rideCoins");
    if (sc && C && C.player) { sc.classList.toggle("is-money", curIsMoney(C.player.grade)); sc.innerHTML = curChipHtml(n, C.player.grade); }
    if (pop && chip) { chip.classList.remove("pop"); void chip.offsetWidth; chip.classList.add("pop"); }
  };
  /** Game chips in the middle of the HUD: UI.chips([{id:"time", label:"Time", value:"1:30", warn:false}]). */
  UI.chips = function (list) {
    const box = $("gameChips");
    if (!list) { box.innerHTML = ""; return; }
    list.forEach((c) => {
      let el = box.querySelector(`[data-id="${c.id}"]`);
      if (!el) { el = document.createElement("div"); el.className = "chip"; el.dataset.id = c.id; box.appendChild(el); }
      el.innerHTML = `${c.icon ? `<span aria-hidden="true">${c.icon}</span>` : ""}${esc(String(c.value))}${c.label ? ` <span class="lbl">${esc(c.label)}</span>` : ""}`;
      el.classList.toggle("warn", !!c.warn);
    });
  };
  UI.clock = (s) => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
  function mixerState() {
    if (A && typeof A.mixerState === "function") return A.mixerState();
    const s = (SD.save && SD.save.settings) || {};
    const mv = typeof s.musicVolume === "number" ? s.musicVolume : 0.28;
    const sv = typeof s.sfxVolume === "number" ? s.sfxVolume : 0.90;
    const musicOn = A.on !== false && s.music !== false && mv > 0;
    const sfxOn = A.on !== false && s.sound !== false && sv > 0;
    return { musicOn, musicVolume: mv, sfxOn, sfxVolume: sv, allMuted: !musicOn && !sfxOn };
  }
  function syncMixerUI() {
    const b = $("soundBtn"), mixer = $("audioMixer");
    const mMute = $("mixMusicMute"), mVol = $("mixMusicVol"), mPct = $("mixMusicPct");
    const sMute = $("mixSfxMute"), sVol = $("mixSfxVol"), sPct = $("mixSfxPct");
    const st = mixerState(), anyOn = !st.allMuted;
    if (b) {
      b.setAttribute("aria-pressed", String(anyOn));
      b.setAttribute("aria-label", anyOn ? "Audio mixer (sound on)" : "Audio mixer (muted)");
      if (mixer) b.setAttribute("aria-expanded", String(!mixer.hidden));
    }
    const mVal = Math.round(U.clamp(st.musicVolume, 0, 1) * 100);
    const sVal = Math.round(U.clamp(st.sfxVolume, 0, 1) * 100);
    if (mMute) {
      mMute.setAttribute("aria-pressed", String(st.musicOn));
      mMute.setAttribute("aria-label", st.musicOn ? "Mute music" : "Unmute music");
      if (mMute.parentElement) mMute.parentElement.classList.toggle("is-muted", !st.musicOn);
    }
    if (mVol) {
      mVol.value = String(mVal);
      mVol.style.setProperty("--pct", mVal + "%");
      mVol.setAttribute("aria-valuetext", st.musicOn ? `${mVal}%` : `Muted (${mVal}%)`);
    }
    if (mPct) mPct.textContent = mVal + "%";
    if (sMute) {
      sMute.setAttribute("aria-pressed", String(st.sfxOn));
      sMute.setAttribute("aria-label", st.sfxOn ? "Mute effects" : "Unmute effects");
      if (sMute.parentElement) sMute.parentElement.classList.toggle("is-muted", !st.sfxOn);
    }
    if (sVol) {
      sVol.value = String(sVal);
      sVol.style.setProperty("--pct", sVal + "%");
      sVol.setAttribute("aria-valuetext", st.sfxOn ? `${sVal}%` : `Muted (${sVal}%)`);
    }
    if (sPct) sPct.textContent = sVal + "%";
    syncVoicePicker();
  }
  /* ---------- Voice picker in the sound popover: ◀ name ▶, each pick says hello in that voice ----------
     Same setting as the teacher's voice dropdown (settings.voiceName; "" = Auto / best voice). */
  function voiceChoices() {
    const list = A.voices ? A.voices() : [], out = [];
    out.push({ value: "", label: "Best voice" });
    const seen = {};
    list.forEach((v) => {
      let label = A.voiceLabel(v);
      if (seen[label]) label += " " + (++seen[label]); else seen[label] = 1;
      out.push({ value: v.name, label });
    });
    return out;
  }
  function currentVoiceIndex(ch) {
    const pick = A.voicePick ? A.voicePick() : (SD.save.settings.voiceName || "");
    const i = ch.findIndex((c) => c.value === pick);
    return i < 0 ? ch.findIndex((c) => c.value === "") : i;
  }
  function syncVoicePicker() {
    const name = $("mixVoiceName"); if (!name) return;
    const ch = voiceChoices(), c = ch[currentVoiceIndex(ch)] || ch[0];
    name.textContent = c ? c.label : "Best voice";
    name.title = c && c.value ? c.value : "";
    const one = ch.length < 2;
    $("mixVoicePrev").disabled = one; $("mixVoiceNext").disabled = one;
  }
  function sayVoiceHello() {
    A.unlock();
    const ch = voiceChoices(), c = ch[currentVoiceIndex(ch)];
    A.say(c && c.value ? `Hi! I'm ${c.label.replace(/\s*\(offline\)$/, "")}. I will read to you.` : "Hi! I will read the questions to you.", { force: true, noClipMatch: true });
  }
  function stepVoice(d) {
    const ch = voiceChoices(); if (ch.length < 2) return;
    const i = (currentVoiceIndex(ch) + d + ch.length) % ch.length;
    SD.save.settings.voiceName = ch[i].value; SD.save.persist();
    syncVoicePicker();
    if (!$("settings").hidden) renderVoices();
    sayVoiceHello();
  }
  if ($("mixVoicePrev")) {
    $("mixVoicePrev").onclick = () => stepVoice(-1);
    $("mixVoiceNext").onclick = () => stepVoice(1);
    $("mixVoiceTest").onclick = sayVoiceHello;
    A.onVoices(() => { if (!$("audioMixer").hidden) syncVoicePicker(); });
  }
  function closeMixer() {
    const mixer = $("audioMixer"), b = $("soundBtn");
    if (mixer && !mixer.hidden) mixer.hidden = true;
    if (b) b.setAttribute("aria-expanded", "false");
  }
  function openMixer() {
    const mixer = $("audioMixer"), b = $("soundBtn"), pk = $("gsPicker");
    if (!mixer) return;
    if (pk && !pk.hidden) pk.hidden = true;
    syncMixerUI();
    mixer.hidden = false;
    if (b) b.setAttribute("aria-expanded", "true");
  }
  UI.syncAudioMixer = syncMixerUI;
  (function sound() {
    const b = $("soundBtn"), mixer = $("audioMixer");
    if (!b) return;
    b.onclick = () => {
      A.unlock();
      if (mixer) {
        if (mixer.hidden) openMixer();
        else closeMixer();
        if (A.sfx && A.sfx.tap) A.sfx.tap();
        return;
      }
      A.on = !A.on; b.setAttribute("aria-pressed", String(A.on)); b.setAttribute("aria-label", A.on ? "Turn sound off" : "Turn sound on"); if (!A.on) A.hush();
    };
    if (!mixer) return;
    const saveSettings = (patch) => {
      if (SD.save && SD.save.settings) {
        Object.assign(SD.save.settings, patch);
        if (typeof SD.save.persist === "function") SD.save.persist();
      }
    };
    const mMute = $("mixMusicMute"), mVol = $("mixMusicVol");
    const sMute = $("mixSfxMute"), sVol = $("mixSfxVol");
    if (mMute) {
      mMute.onclick = () => {
        A.unlock();
        const st = mixerState();
        if (st.musicOn) {
          saveSettings({ music: false });
          if (A.setMusicMuted) A.setMusicMuted(true);
        } else {
          const nextVol = st.musicVolume <= 0 ? 0.28 : st.musicVolume;
          saveSettings({ music: true, musicVolume: nextVol });
          if (st.musicVolume <= 0 && A.musicVolume) A.musicVolume(nextVol);
          if (A.setMusicMuted) A.setMusicMuted(false);
        }
        syncMixerUI();
        if (!$("settings").hidden) renderSettings();
        if (A.sfx && A.sfx.tap) A.sfx.tap();
      };
    }
    if (mVol) {
      const onMusicSlide = () => {
        A.unlock();
        const v = U.clamp((Number(mVol.value) || 0) / 100, 0, 1);
        const patch = { musicVolume: v };
        if (v > 0) patch.music = true;
        saveSettings(patch);
        if (v > 0 && A.setMusicMuted) A.setMusicMuted(false);
        if (A.musicVolume) A.musicVolume(v);
        syncMixerUI();
        if (!$("settings").hidden) renderSettings();
      };
      mVol.addEventListener("input", onMusicSlide);
      mVol.addEventListener("change", onMusicSlide);
    }
    if (sMute) {
      sMute.onclick = () => {
        A.unlock();
        const st = mixerState();
        if (st.sfxOn) {
          saveSettings({ sound: false });
          if (A.setSfxMuted) A.setSfxMuted(true);
        } else {
          const nextVol = st.sfxVolume <= 0 ? 0.90 : st.sfxVolume;
          saveSettings({ sound: true, sfxVolume: nextVol });
          if (st.sfxVolume <= 0 && A.sfxVolume) A.sfxVolume(nextVol);
          if (A.setSfxMuted) A.setSfxMuted(false);
        }
        syncMixerUI();
        if (!$("settings").hidden) renderSettings();
        if (mixerState().sfxOn && A.sfx && A.sfx.tap) A.sfx.tap();
      };
    }
    if (sVol) {
      const applySfxSlide = () => {
        A.unlock();
        const v = U.clamp((Number(sVol.value) || 0) / 100, 0, 1);
        const patch = { sfxVolume: v };
        if (v > 0) patch.sound = true;
        saveSettings(patch);
        if (v > 0 && A.setSfxMuted) A.setSfxMuted(false);
        if (A.sfxVolume) A.sfxVolume(v);
        syncMixerUI();
        if (!$("settings").hidden) renderSettings();
      };
      sVol.addEventListener("input", applySfxSlide);
      sVol.addEventListener("change", () => {
        applySfxSlide();
        if (mixerState().sfxOn && A.sfx && A.sfx.tap) A.sfx.tap();
      });
    }
    const closeOnOutside = (e) => {
      if (mixer.hidden) return;
      if (!mixer.contains(e.target) && !b.contains(e.target)) closeMixer();
    };
    document.addEventListener("pointerdown", closeOnOutside);
    document.addEventListener("click", closeOnOutside);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !mixer.hidden) {
        closeMixer();
        if (b && typeof b.focus === "function") b.focus();
      }
    });
    syncMixerUI();
  })();

  /* ---------- Title ---------- */
  UI.renderTitle = function (onPick) {
    const G = $("playerGrid");
    const list = SD.save.players.filter((p) => !SD.Account || SD.Account.onTitle(p)).sort((a, b) => a.name.localeCompare(b.name));
    let search = $("titleSearch");
    if (!search && G && G.parentNode) {
      search = document.createElement("input");
      search.type = "search"; search.id = "titleSearch"; search.className = "title-search";
      search.placeholder = "Find your name…"; search.setAttribute("aria-label", "Find your name");
      G.parentNode.insertBefore(search, G);
    }
    if (search) {
      search.hidden = list.length < 6;
      if (search.hidden) search.value = "";
    }
    const draw = () => {
      G.innerHTML = "";
      if (!list.length) {
        G.innerHTML = `<div class="empty-note">No players yet. Tap “New player” to get dressed for the snow!</div>`;
        return;
      }
      const q = search && !search.hidden ? search.value.trim().toLowerCase() : "";
      const shown = q ? list.filter((p) => p.name.toLowerCase().includes(q)) : list;
      if (!shown.length) {
        G.innerHTML = `<div class="empty-note">No player named “${esc(search.value.trim())}”.</div>`;
        return;
      }
      shown.forEach((p) => {
        const b = document.createElement("button"); b.className = "pcard";
        const coinPart = curIsMoney(p.grade) ? esc(curFmt(p.coins, p.grade)) : `<span class="coin" aria-hidden="true"></span> ${esc(curFmt(p.coins, p.grade))}`;
        b.innerHTML = `<img alt="" src="${SD.Kid.portrait(p.look, 96)}"><span><span class="nm">${esc(p.name)}</span><br><span class="meta">Grade ${p.grade} · ${coinPart}</span></span>`;
        b.onclick = () => { A.sfx.tap(); onPick(p); };
        G.appendChild(b);
      });
    };
    if (search) search.oninput = draw;
    draw();
  };

  /* ---------- Make a kid / closet ---------- */
  // Each page is a list of rows. Row kinds: "name", "choice" (pills), "faces" (face pictures), "swatch" (colors),
  // "thumbs" (pictures of the real kid wearing each option; frame = which part of the kid the picture shows).
  const NAME_SAY = UI.NAME_SAY = ["Tap the letters to type your name.", "Or tap the yellow button, and I pick a name for you."];
  const EASY_NAMES = ["Snowy", "Frosty", "Flurry", "Sparkle", "Maple", "Clover", "Pepper", "Cocoa", "Mitten", "Breezy", "Sunny", "Berry", "Acorn", "Tinsel", "Pebble", "Waffle"];
  /** For a child who cannot type a name yet: one that nobody on this computer has. */
  function pickName() {
    const used = SD.save.players.map((p) => p.name).concat(C.draft.name), free = EASY_NAMES.filter((n) => !used.includes(n)), list = free.length ? free : EASY_NAMES;
    C.draft.name = list[Math.floor(Math.random() * list.length)]; A.say(`Your name is ${C.draft.name}!`);
  }
  const PAGES = {
    name: { label: "Name", say: NAME_SAY, rows: [{ kind: "name" }] },
    grade: { label: "Grade", say: "What grade are you in? Then pick what you want to practice.", rows: [
      { kind: "grade", label: "What grade are you in?" }, { kind: "subject", label: "What do you want to practice?" }] },
    me: { label: "Me", say: "Pick boy or girl, and your skin.", view: "body", rows: [
      { kind: "thumbs", key: "type", label: "I am a", frame: "bust", big: true, opts: [["boy", "Boy"], ["girl", "Girl"]], over: { hat: "none", scarf: "none" } },
      { kind: "swatch", key: "skin", label: "Skin", colors: LOOK.skins }] },
    face: { label: "Face", say: "Pick your eyes, eyebrows, nose, chin, and smile.", view: "face", rows: [
      { kind: "faces", key: "eyeStyle", label: "Eyes", zoom: "eyes", opts: LOOK.eyeStyles },
      { kind: "swatch", key: "eyes", label: "Eye color", colors: LOOK.eyeColors },
      { kind: "faces", key: "brows", label: "Eyebrows", zoom: "brows", opts: LOOK.brows },
      { kind: "faces", key: "nose", label: "Nose", zoom: "nose", opts: LOOK.noses },
      { kind: "faces", key: "mouth", label: "Smile", zoom: "mouth", opts: LOOK.mouths },
      { kind: "thumbs", key: "chin", label: "Chin shape", frame: "head", opts: LOOK.chins || [["round", "Round"]], over: { hat: "none", scarf: "none" } },
      { kind: "thumbs", key: "faceItem", label: "Face items", frame: "head", opts: LOOK.faceItems }] },
    hair: { label: "Hair", say: "Pick your hair style and color.", view: "head", rows: [
      { kind: "thumbs", key: "hairStyle", label: "Style", frame: "head", opts: LOOK.hairStyles, over: { hat: "none" } },
      { kind: "swatch", key: "hair", label: "Color", colors: LOOK.hairColors }] },
    clothes: { label: "Clothes", say: "Pick your jacket, colors, pants, and boots.", view: "body", rows: [
      { kind: "thumbs", key: "jacketStyle", label: "Jacket", frame: "torso", opts: LOOK.jacketStyles, over: { scarf: "none" } },
      { kind: "swatch", key: "jacket", label: "Jacket color", colors: LOOK.jackets },
      { kind: "swatch", key: "shirt", label: "Trim color", colors: LOOK.shirts },
      { kind: "swatch", key: "pants", label: "Snow pants", colors: LOOK.pants },
      { kind: "swatch", key: "boots", label: "Boots", colors: LOOK.boots }] },
    extras: { label: "Extras", say: "Pick a hat, a scarf, trim color, and your mittens.", view: "top", rows: [
      { kind: "thumbs", key: "hat", label: "Hat", frame: "head", opts: LOOK.hats },
      { kind: "thumbs", key: "scarf", label: "Scarf", frame: "bust", opts: LOOK.scarves },
      { kind: "thumbs", key: "backpack", label: "Backpack", frame: "back", opts: LOOK.backpacks },
      { kind: "swatch", key: "shirt", label: "Trim color", colors: LOOK.shirts },
      { kind: "swatch", key: "mittens", label: "Mittens", colors: LOOK.mittens }] },
    gear: { label: "Gear", say: "Shop for festive winter coats, holiday hats, and fun backpacks!", view: "body", rows: [{ kind: "gear" }] },
    suits: { label: "Suits", say: "Dress up in cozy animal snow suits!", view: "body", rows: [{ kind: "suits" }] },
    rides: { label: "Rides", say: "Rides make you faster in town! Pick a ride, snowmobile paint, or snow trail.", view: "ride", rows: [{ kind: "rides" }] },
    pets: { label: "Pets", say: "Pick a snowy buddy to follow you around the village!", view: "pets", rows: [{ kind: "pets" }] },
    porch: { label: "Porch", say: "Decorate your house door, wreath, roof lights, mailbox, and front yard!", view: "porch", rows: [{ kind: "porch" }] },
    emotes: { label: "Emotes", say: "Tap an emote to try it out, or unlock new moves!", view: "emotes", rows: [{ kind: "emotes" }] }
  };
  UI.ridesSay = () => PAGES.rides.say;
  /** What the page of the panel asks for, and what its two buttons do: for the speaker button. */
  UI.pageSay = () => (C ? `${[].concat(PAGES[C.tab].say).join(" ")} ${C.editing ? "The green button saves. The white button goes back and changes nothing." : "Then tap the green button."}` : "");

  /** Shared Porch & Home boutique catalog (populated from SD.Town.PORCH_DECO_CATALOG when loaded). */
  const PORCH_CATALOG = {
    door: [
      { id: "classic", name: "Forest Pine", icon: "🚪", price: 0, color: 0x1f5245, blurb: "Cozy evergreen front door." },
      { id: "holly", name: "Holly Red", icon: "🎀", price: 20, color: 0xb82938, blurb: "Festive crimson door with brass trim." },
      { id: "gold", name: "Sunburst Gold", icon: "🌟", price: 30, color: 0xd99b26, blurb: "Warm golden glow for your entryway." },
      { id: "starry", name: "Midnight Star", icon: "🌌", price: 35, color: 0x263f7d, blurb: "Deep starry night blue with silver stars." },
      { id: "candy", name: "Peppermint", icon: "🍬", price: 40, color: 0xd93a48, blurb: "Sweet candy-cane striped front door!" }
    ],
    wreath: [
      { id: "classic", name: "Classic Pine", icon: "🌿", price: 0, color: 0x24644a, blurb: "Fresh evergreen wreath with a red bow." },
      { id: "berry", name: "Winter Berry", icon: "🍒", price: 15, color: 0xd93a48, blurb: "Sparkling red holly berries all around." },
      { id: "gold", name: "Golden Bell", icon: "🔔", price: 25, color: 0xf2b82e, blurb: "Shimmering gold ribbon and jingle bells." },
      { id: "snowflake", name: "Frosted Ice", icon: "❄️", price: 30, color: 0x8ad4ff, blurb: "Silver-dusted pine with crystal snowflakes." },
      { id: "lights", name: "Twinkle Wreath", icon: "💡", price: 40, color: 0xffd34d, blurb: "Tiny glowing fairy bulbs woven in!" }
    ],
    lights: [
      { id: "classic", name: "Party Bulbs", icon: "🎄", price: 0, color: 0xff5a5a, blurb: "Cheerful classic multicolor porch lights." },
      { id: "warm", name: "Warm Amber", icon: "🕯️", price: 15, color: 0xffc666, blurb: "Cozy golden cabin glow along the roof." },
      { id: "icy", name: "Icicle Blue", icon: "🧊", price: 20, color: 0x7cd4ff, blurb: "Cool shimmering frost-blue bulbs." },
      { id: "rainbow", name: "Aurora String", icon: "🌈", price: 30, color: 0x6ef3d6, blurb: "Bright rainbow sparkle lights!" },
      { id: "candy", name: "Candy Glow", icon: "🍭", price: 30, color: 0xff6b9d, blurb: "Peppermint red & white alternating bulbs." }
    ],
    icicles: [
      { id: "none", name: "No Icicles", icon: "🏠", price: 0, color: 0xdbe9f8, blurb: "Clean snow-trimmed eaves." },
      { id: "crystal", name: "Crystal Ice Icicles", icon: "🧊", price: 25, color: 0x9ce2ff, blurb: "Sparkling crystal icicles along your roof eaves!" },
      { id: "rainbow", name: "Rainbow Dripping Icicles", icon: "🌈", price: 280, color: 0x7df5e6, blurb: "Glowing rainbow icicles with shimmering frost drips!" }
    ],
    lantern: [
      { id: "classic", name: "Cabin Brass", icon: "🏮", price: 0, color: 0xffbe55, blurb: "Warm brass porch lantern." },
      { id: "frost", name: "Frost Lantern", icon: "❄️", price: 20, color: 0x9ce2ff, blurb: "Cool icy-blue porch glow." },
      { id: "berry", name: "Crimson Glow", icon: "🕯️", price: 25, color: 0xd93a48, blurb: "Festive ruby glass lantern." }
    ],
    mat: [
      { id: "classic", name: "Cozy Woven", icon: "🟫", price: 0, color: 0x8b5a34, blurb: "Warm braided welcome mat." },
      { id: "holly", name: "Holly Welcome", icon: "🌿", price: 15, color: 0x2f8a57, blurb: "Festive evergreen welcome mat." },
      { id: "star", name: "Starry Mat", icon: "⭐", price: 25, color: 0x3b66b8, blurb: "Golden stars on midnight navy." }
    ],
    mailbox: [
      { id: "classic", name: "Classic Box", icon: "📬", price: 0, color: 0x3f8fe0, blurb: "Your trusty snowy blue mailbox." },
      { id: "snowman", name: "Snowman Post", icon: "⛄", price: 25, color: 0xe6f1ff, blurb: "A cheerful snowman holding your mail!" },
      { id: "cocoa", name: "Cocoa Mug", icon: "☕", price: 30, color: 0xd93a48, blurb: "A giant steaming mug at the curb." },
      { id: "rocket", name: "Star Rocket", icon: "🚀", price: 40, color: 0x7c4dff, blurb: "Ready to blast off letters to space!" }
    ],
    yard: [
      { id: "pine", name: "Cozy Mini Pine", icon: "🌲", price: 0, color: 0x24644a, blurb: "A snow-dusted evergreen tree for your yard!" },
      { id: "snowlantern", name: "Glowing Snow Lantern", icon: "🏮", price: 35, color: 0xffcf4a, blurb: "A warm carved snow lantern lighting your path." },
      { id: "snowdog", name: "Snow Puppy", icon: "🐕", price: 55, color: 0xf4f8ff, blurb: "A playful sculpted snow pup!" },
      { id: "giftstack", name: "Holiday Gift Stack", icon: "🎁", price: 65, color: 0xd93a48, blurb: "Stacked festive presents with shiny bows!" },
      { id: "inflatable_snowman", name: "Giant Inflatable Snowman", icon: "⛄", price: 95, color: 0xe8f4ff, blurb: "A towering cheerful lawn snowman!" },
      { id: "inflatable_penguin", name: "Giant Inflatable Penguin", icon: "🐧", price: 100, color: 0x2a456b, blurb: "A jumbo cozy penguin waving hello!" },
      { id: "inflatable_santa", name: "Giant Inflatable Santa", icon: "🎅", price: 110, color: 0xd93a48, blurb: "A giant jolly Santa welcoming friends!" },
      { id: "inflatable_reindeer", name: "Giant Inflatable Reindeer", icon: "🦌", price: 120, color: 0x8f562e, blurb: "A huge prancing reindeer with red nose!" },
      { id: "inf_cat", name: "Giant Inflatable Kitty", icon: "🐱", price: 110, color: 0xffa64d, blurb: "Plump glossy inflatable winter kitty with cozy scarf and curled tail!" },
      { id: "inflatable_ginger", name: "Giant Inflatable Gingerbread", icon: "🍪", price: 130, color: 0xb9743b, blurb: "A giant frosted gingerbread friend!" }
    ]
  };
  const PORCH_CAT_KEYS = ["door", "wreath", "lights", "icicles", "lantern", "mat", "mailbox", "yard"];
  function getPorchCatalog() {
    const src = SD.Town && SD.Town.PORCH_DECO_CATALOG;
    if (!src) return PORCH_CATALOG;
    const out = {};
    PORCH_CAT_KEYS.forEach((k) => {
      if (Array.isArray(src[k]) && src[k].length) out[k] = src[k];
      else if (k === "yard" && Array.isArray(src.yardProp) && src.yardProp.length) out[k] = src.yardProp;
      else if (PORCH_CATALOG[k]) out[k] = PORCH_CATALOG[k];
    });
    return out;
  }
  Object.defineProperty(SD, "PORCH_CATALOG", { get: getPorchCatalog, configurable: true });

  /* Where the camera sits for each page: [height it looks at, distance]. The kid stays left of the panel. */
  const VIEWS = {
    body: [1.38, 6.6], top: [1.85, 4.3], head: [2.14, 3.5], face: [2.12, 3.0],
    ride: [1.12, 9.2], pets: [1.32, 6.8], porch: [1.38, 6.6], emotes: [1.38, 6.4]
  };
  function frameKid(snap) {
    const E = SD.E, U = SD.U, p = C.kid.root.position, viewName = PAGES[C.tab].view || "body";
    const gp = (C.kid && C.kid._gradeP) || (SD.Kid && SD.Kid.gradeProfile ? SD.Kid.gradeProfile(C.draft.grade) : null);
    const H = gp ? gp.height : 1.85, headY = gp ? gp.headY : 1.55, shY = gp ? gp.shY : 1.28;
    const hScale = U.clamp(Math.pow(H / 1.85, 1.15), 0.78, 1.14);
    const headScale = U.clamp((gp ? gp.headScale : 0.89) / 0.89, 0.84, 1.10);
    let lookY = p.y + H * 0.50, d = 4.65 * hScale;
    if (viewName === "emotes") { lookY = p.y + H * 0.50; d = 4.65 * hScale; }
    else if (viewName === "top") { lookY = p.y + shY * 0.98; d = 3.35 * U.clamp(H / 1.85, 0.80, 1.12); }
    else if (viewName === "head") { lookY = p.y + headY + 0.04; d = 2.60 * headScale; }
    else if (viewName === "face") { lookY = p.y + headY - 0.02; d = 2.20 * headScale; }
    else if (viewName === "pets") { lookY = p.y + Math.max(0.80, H * 0.48); d = 5.4 * U.clamp(H / 1.85, 0.86, 1.12); }
    else if (viewName === "ride") { lookY = p.y + Math.max(0.88, H * 0.52); d = 8.2; }
    const aspect = window.innerWidth / Math.max(1, window.innerHeight), wide = aspect > 1.15;
    const inLodge = !!(C.lodge && SD.Lodge);
    let theta = inLodge ? (p.x > 3.5 ? 0.42 : p.x < -3.5 ? -0.22 : 0) : 0;
    if (inLodge && C.tab === "rides") theta = -0.18;
    const lx = Math.sin(theta), lz = -Math.cos(theta), rx = -lz, rz = lx;
    C.baseFace = -theta;
    if (wide) {
      const off = C.tab === "rides" ? d * Math.min(0.40, Math.max(0.30, aspect * 0.207)) : d * 0.266;
      E.setCamera([p.x - lx * d + rx * off, lookY + 0.10 + d * 0.06, p.z - lz * d + rz * off], [p.x + rx * off, lookY, p.z + rz * off], snap);
    } else {
      E.setCamera([p.x - lx * d * 1.06, lookY + d * 0.17, p.z - lz * d * 1.06], [p.x, lookY - d * 0.17, p.z], snap);
    }
    applyCreatorFacing(); C.view = C.tab;
    if (inLodge && SD.Lodge.setShopTab) SD.Lodge.setShopTab(C.tab);
  }
  let C = null; // { draft, tabs, tab, kid, onDone, onCancel, editing, lodge, userTurn, turnDir }
  let turnPill = null, turnBtns = [], creatorCtrls = null;
  const rotState = { keyL: false, keyR: false, btnL: false, btnR: false };
  function applyCreatorFacing() {
    if (C && C.kid && typeof C.kid.faceTo === "function") C.kid.faceTo((C.baseFace || 0) + rideTurn() + (C.userTurn || 0));
  }
  function syncTurnDir() {
    if (!C) return;
    C.turnDir = (rotState.keyR || rotState.btnR ? 1 : 0) - (rotState.keyL || rotState.btnL ? 1 : 0);
  }
  function stepTurn(delta) {
    if (!C || C.busy) return;
    C.userTurn = (C.userTurn || 0) + delta;
    applyCreatorFacing();
  }
  function resetRotInputs() {
    rotState.keyL = rotState.keyR = rotState.btnL = rotState.btnR = false;
    turnBtns.forEach((b) => { b._held = false; b.classList.remove("held"); });
    syncTurnDir();
  }
  function ensureTurnPill() {
    if (turnPill) return turnPill;
    turnPill = $("createTurn") || document.createElement("div");
    turnPill.id = "createTurn"; turnPill.className = "create-turn"; turnPill.hidden = true;
    turnPill.innerHTML = `<button type="button" class="turn-btn" data-dir="-1" aria-label="Turn character left">⟲</button><span class="turn-lbl">Turn<span class="turn-keys"> (A / D)</span></span><button type="button" class="turn-btn" data-dir="1" aria-label="Turn character right">⟳</button><button type="button" class="turn-btn turn-rand" aria-label="Surprise me with a random look">🎲 Surprise!</button>`;
    if (!turnPill.parentNode) document.body.appendChild(turnPill);
    turnBtns = Array.from(turnPill.querySelectorAll(".turn-btn[data-dir]"));
    turnBtns.forEach((b) => {
      const dir = Number(b.dataset.dir) < 0 ? -1 : 1;
      const setBtn = (on) => { if (dir < 0) rotState.btnL = on; else rotState.btnR = on; syncTurnDir(); };
      b.addEventListener("pointerdown", (e) => {
        if (!C || C.busy) return;
        e.preventDefault(); e.stopPropagation(); A.unlock();
        b._downAt = performance.now(); b._held = true; b.classList.add("held");
        setBtn(true);
        if (b.setPointerCapture) { try { b.setPointerCapture(e.pointerId); } catch (_) {} }
      });
      const endBtn = (e) => {
        if (!b._held) return;
        b._held = false; b.classList.remove("held"); setBtn(false);
        if (e && e.type === "pointerup" && C && !C.busy && performance.now() - (b._downAt || 0) < 140) { A.sfx.tap(); stepTurn(dir * 0.28); }
      };
      b.addEventListener("pointerup", endBtn);
      b.addEventListener("pointercancel", endBtn);
      b.addEventListener("click", (e) => { if (e.detail === 0 && C && !C.busy) { A.unlock(); A.sfx.tap(); stepTurn(dir * 0.45); } });
    });
    const randBtn = turnPill.querySelector(".turn-rand");
    if (randBtn) randBtn.onclick = () => {
      if (!C || C.busy || C.lodge) return;
      A.unlock(); A.sfx.tap();
      const keep = { name: C.draft.name, grade: C.draft.grade, subject: C.draft.subject, suit: C.draft.suit };
      C.draft = Object.assign(SD.Kid.randomLook(), keep);
      if (!C.editing) {
        C.draft.hat = "none";
        if (!isStarterGear("jacket", C.draft.jacketStyle)) C.draft.jacketStyle = "puffer";
        if (!isStarterGear("pack", C.draft.backpack)) C.draft.backpack = "none";
      }
      C.touched = {};
      dressKid();
      if (typeof C.kid.react === "function") C.kid.react("hop");
      if (A.sfx && A.sfx.sparkle) A.sfx.sparkle();
      renderPage();
    };
    return turnPill;
  }
  function attachCreatorControls() {
    detachCreatorControls();
    const stageEl = $("stage");
    let dragId = null, lastX = 0;
    if (stageEl) stageEl.classList.add("rot-drag");
    const onDown = (e) => {
      if (!C || C.busy || !stageEl) return;
      if (e.button != null && e.button !== 0 && e.pointerType === "mouse") return;
      if (!stageEl.contains(e.target)) return;
      dragId = e.pointerId; lastX = e.clientX;
      stageEl.classList.add("dragging");
      if (C.turntable && typeof C.turntable.beginDrag === "function") C.turntable.beginDrag(e.clientX);
      if (stageEl.setPointerCapture) { try { stageEl.setPointerCapture(e.pointerId); } catch (_) {} }
    };
    const onMove = (e) => {
      if (!C || C.busy || dragId === null || e.pointerId !== dragId) return;
      const dx = e.clientX - lastX; lastX = e.clientX;
      if (!dx) return;
      if (C.turntable && typeof C.turntable.moveDrag === "function") C.turntable.moveDrag(e.clientX);
      else { C.userTurn = (C.userTurn || 0) + dx * 0.012; applyCreatorFacing(); }
    };
    const onUp = (e) => {
      if (dragId === null || (e && e.pointerId !== undefined && e.pointerId !== dragId)) return;
      dragId = null;
      if (C && C.turntable && typeof C.turntable.endDrag === "function") C.turntable.endDrag();
      if (stageEl) {
        stageEl.classList.remove("dragging");
        if (stageEl.releasePointerCapture && e && e.pointerId !== undefined) { try { stageEl.releasePointerCapture(e.pointerId); } catch (_) {} }
      }
    };
    const onKeyDown = (e) => {
      if (!C || C.busy) return;
      const tg = e.target;
      if (tg && ((tg.closest && tg.closest("input,textarea")) || tg.isContentEditable)) return;
      if (C.tab === "name") {
        if (!e.ctrlKey && !e.metaKey && !e.altKey && /^[a-z]$/i.test(e.key)) { typeKey(e.key.toUpperCase()); return; }
        if (e.key === "Backspace") { e.preventDefault(); typeKey("Erase"); return; }
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const isL = e.code === "ArrowLeft" || (C.tab !== "name" && (e.code === "KeyA" || e.key === "a" || e.key === "A"));
      const isR = e.code === "ArrowRight" || (C.tab !== "name" && (e.code === "KeyD" || e.key === "d" || e.key === "D"));
      if (isL) { e.preventDefault(); rotState.keyL = true; syncTurnDir(); }
      else if (isR) { e.preventDefault(); rotState.keyR = true; syncTurnDir(); }
    };
    const onKeyUp = (e) => {
      if (!C) return;
      if (e.code === "ArrowLeft" || e.code === "KeyA" || e.key === "a" || e.key === "A") { rotState.keyL = false; syncTurnDir(); }
      if (e.code === "ArrowRight" || e.code === "KeyD" || e.key === "d" || e.key === "D") { rotState.keyR = false; syncTurnDir(); }
    };
    const onBlur = () => { dragId = null; if (stageEl) stageEl.classList.remove("dragging"); resetRotInputs(); };
    if (stageEl) stageEl.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    const onTurned = () => { if (C && !C.busy) frameKid(true); };   // the device was turned: the child stays in sight beside or above the panel
    window.addEventListener("resize", onTurned);
    const upd = SD.E && SD.E.onUpdate ? SD.E.onUpdate((dt) => {
      if (!C) return "done";
      if (!C.busy && C.turnDir) { C.userTurn = (C.userTurn || 0) + C.turnDir * dt * 2.4; applyCreatorFacing(); }
    }) : null;
    creatorCtrls = () => {
      if (stageEl) { stageEl.removeEventListener("pointerdown", onDown); stageEl.classList.remove("rot-drag", "dragging"); }
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("resize", onTurned);
      if (upd && SD.E && SD.E.offUpdate) SD.E.offUpdate(upd);
    };
  }
  function detachCreatorControls() {
    if (SD.AAAUI && typeof SD.AAAUI.detachClosetStage === "function") SD.AAAUI.detachClosetStage();
    if (C) C.turntable = null;
    if (creatorCtrls) { creatorCtrls(); creatorCtrls = null; }
    resetRotInputs();
    if (turnPill) turnPill.hidden = true;
  }

  /**
   * Open the panel. o = { kid, player?, mode?, startTab?, onDone(draft), onCancel() }
   * New player: Name → Grade & subject → Me → Face → Hair → Clothes → Extras.
   * Closet (player given): Clothes, Suits, Extras, Hair, Face, Me.
   * Lodge (mode: "lodge"): Gear, Suits, Pets, Rides, Porch, Emotes.
   */
  const TABS_LODGE = ["gear", "suits", "pets", "rides", "porch", "emotes"];
  const TABS_CLOSET = ["clothes", "suits", "extras", "hair", "face", "me", "pets", "rides", "porch", "emotes"];
  const LODGE_SECTIONS = {
    gear: { tabs: ["gear", "suits"], title: "Gear & Suits" },
    suits: { tabs: ["gear", "suits"], title: "Gear & Suits" },
    pets: { tabs: ["pets"], title: "Pet Parlor" },
    rides: { tabs: ["rides"], title: "Ride Showroom" },
    porch: { tabs: ["porch"], title: "Home & Porch" },
    emotes: { tabs: ["emotes"], title: "Emotes & Poses" }
  };
  UI.openCreator = function (o) {
    if (C) UI.closeCreator();
    const isLodge = o.mode === "lodge", hasP = !!o.player, editing = !!(hasP || isLodge);
    const sec = isLodge && typeof o.startTab === "string" ? LODGE_SECTIONS[o.startTab] : null;
    const tabs = isLodge
      ? (sec ? sec.tabs.slice() : TABS_LODGE.slice())
      : editing ? TABS_CLOSET.slice()
      : o.account ? ["me", "face", "hair", "clothes", "extras"]     // account = {name, grade}: both are already settled
      : ["name", "grade", "me", "face", "hair", "clothes", "extras"];
    const initGrade = hasP ? (o.player.grade || 3) : (o.account && o.account.grade) || 3;
    const initSubj = hasP ? (o.player.subject || "both") : "both";
    const draft = Object.assign({ name: hasP ? o.player.name : (isLodge ? "Player" : o.account ? o.account.name : ""), grade: initGrade, subject: initSubj }, hasP ? o.player.look : o.kid.look);
    if (draft.suit && draft.suit !== "none" && !draft.suitVariant && SD.save && typeof SD.save.suitVariantOf === "function") {
      draft.suitVariant = SD.save.suitVariantOf(draft.suit, o.player);
    }
    C = { editing, lodge: isLodge, kid: o.kid, player: o.player || null, onDone: o.onDone, onCancel: o.onCancel,
      rideView: null, shownRide: undefined, shownPaint: undefined, highlightPaint: false, baseFace: 0, userTurn: 0, turnDir: 0,
      prevFacing: o.kid ? o.kid.facing : 0, tabs, touched: {}, draft };
    C.tab = C.tabs.includes(o.startTab) ? o.startTab : C.tabs[0];
    if (hasP) C.rideView = SD.save.rideOf(o.player);
    if (!editing && draft.hat !== "none") { draft.hat = "none"; if (o.kid && typeof o.kid.setLook === "function") o.kid.setLook(draft); }   // a new kid starts without a hat: hair comes first
    if (o.kid && draft.suitVariant && typeof o.kid.setLook === "function") o.kid.setLook(draft);
    if (o.kid && typeof o.kid.setGrade === "function") o.kid.setGrade(initGrade);
    $("createTitle").textContent = isLodge
      ? (sec ? sec.title : "Winter Lodge Boutique")
      : editing ? (o.startTab === "rides" && C.tab === "rides" ? "Ride Shop" : "Change your look")
      : "Get ready for the snow";
    const T = $("ctabs"); T.innerHTML = "";
    T.hidden = C.tabs.length <= 1;
    C.tabs.forEach((id) => { const b = document.createElement("button"); b.className = "tab"; b.dataset.tab = id; b.setAttribute("role", "tab"); b.textContent = PAGES[id].label; b.onclick = () => { A.sfx.tap(); C.tab = id; renderPage(); A.say(PAGES[id].say); }; T.appendChild(b); });
    $("create").hidden = false;
    attachCreatorControls();
    if (SD.AAAUI && typeof SD.AAAUI.attachClosetStage === "function") {
      C.turntable = SD.AAAUI.attachClosetStage({ kid: C.kid, lodge: C.lodge, onYaw(y) { if (C) { C.userTurn = y; applyCreatorFacing(); } } });
    }
    const tp = ensureTurnPill(); tp.hidden = false;
    const randBtn = tp.querySelector(".turn-rand"); if (randBtn) randBtn.hidden = !!isLodge;
    renderPage();
    frameKid(!isLodge);
  };
  UI.closeCreator = function () {
    const prev = C;
    if (C && C.bare && C.kid) { C.bare = ""; C.kid.setLook(C.draft); }
    detachCreatorControls();
    $("create").hidden = true; $("cpages").dataset.tab = ""; C = null;
    if (prev && prev.kid) {
      if (prev.player && typeof prev.kid.setGrade === "function") prev.kid.setGrade(prev.player.grade || 3);
      if (prev.editing && typeof prev.kid.setRide === "function") { try { prev.kid.setRide(null); } catch (e) { console.error(e); } }
      if (prev.lodge) {
        if (SD.Lodge && SD.Lodge.setShopTab) SD.Lodge.setShopTab(null);
        if (typeof prev.kid.faceTo === "function" && prev.prevFacing != null) prev.kid.faceTo(prev.prevFacing);
      }
    }
  };

  /* The kid on show wears the draft, but not a hat (or an animal hood) that would hide what this page is for. Only the picture
     changes: the draft keeps the hat, and it is back on the next page. */
  const BARE = { hair: { hat: "none", suit: "none" }, face: { hat: "none" } };
  function hiddenHere() {
    const o = C && BARE[C.tab]; if (!o) return "";
    return o.suit && C.draft.suit && C.draft.suit !== "none" ? "suit" : (!C.draft.suit || C.draft.suit === "none") && C.draft.hat && C.draft.hat !== "none" ? "hat" : "";
  }
  function dressKid() {
    if (!C || !C.kid || typeof C.kid.setLook !== "function") return;
    const what = hiddenHere(); C.bare = what;
    C.kid.setLook(what ? Object.assign({}, C.draft, BARE[C.tab]) : C.draft);
  }
  const REACT = { type: "hop", hairStyle: "hop", hat: "hop", jacketStyle: "spin", jacket: "spin", scarf: "spin", pants: "hop", boots: "hop", grade: "hop" };
  function setVal(key, v) {
    const same = C.draft[key] === v;
    C.draft[key] = v; C.touched[key] = true; A.unlock(); A.sfx.tap();
    if (key === "grade") {
      if (C.kid && typeof C.kid.setGrade === "function") C.kid.setGrade(C.draft.grade);
      frameKid(false);
      if (!same) C.kid.react("hop");
      renderPage();
      return;
    }
    // boy / girl suggests a hair style and a jacket, until the player has picked their own
    if (key === "type" && !C.editing) { const d = SD.Kid.TYPE_DEFAULTS[v] || {}; Object.keys(d).forEach((k) => { if (!C.touched[k]) C.draft[k] = d[k]; }); }
    dressKid();
    if (SD.AAAUI && typeof SD.AAAUI.pulseClosetTryOn === "function") SD.AAAUI.pulseClosetTryOn(key);
    if (REACT[key] && !same && !(C.kid.act && C.kid.act.type === "spin")) C.kid.react(REACT[key]);
    renderPage();
  }
  function renderCreatorSteps() {
    const T = $("ctabs"); if (!T || !T.parentNode) return;
    let steps = $("cSteps");
    if (!steps) {
      steps = document.createElement("div"); steps.id = "cSteps"; steps.className = "c-steps";
      T.parentNode.insertBefore(steps, T);
    }
    if (!C || C.editing || !C.tabs.includes("name")) { steps.hidden = true; steps.innerHTML = ""; return; }
    steps.hidden = false;
    const stage = C.tab === "name" ? 0 : C.tab === "grade" ? 1 : 2;
    steps.innerHTML = ["1. Name", "2. Grade", "3. Look"].map((lbl, i) => {
      const cls = "c-step" + (i === stage ? " on active" : i < stage ? " done" : "");
      return `<span class="${cls}"${i === stage ? ' aria-current="step"' : ""}>${lbl}</span>`;
    }).join("");
  }
  const STUDIO_ITEM_KEYS = { hat: 1, scarf: 1, backpack: 1, jacketStyle: 1 };
  function studioItemLook(baseLook, slotKey, val, keepTrim) {
    const out = Object.assign({}, baseLook || {}, {
      suit: "none",
      faceItem: "none",
      hat: "none",
      scarf: "none",
      backpack: "none",
      jacket: 10,
      pants: 0,
      boots: 1,
      mittens: 9
    });
    if (!keepTrim) {
      out.shirt = (slotKey === "jacketStyle" || slotKey === "backpack") ? 0 : 7;
      out.hairStyle = "short";
      out.hair = 1;
      out.skin = 2;
      out.eyeStyle = "round";
      out.mouth = "smile";
      out.nose = "button";
      out.brows = "soft";
    }
    if (slotKey !== "jacketStyle") out.jacketStyle = "sweater";
    if (slotKey) out[slotKey] = val;
    return out;
  }
  function renderCreatorRow(row, target) {
    if (row.label) { const h = document.createElement("h3"); h.className = "group-lbl"; h.textContent = row.label; target.appendChild(h); }
    if (row.kind === "name") {
      const nb = document.createElement("div"); nb.className = "name-box"; nb.innerHTML = C.draft.name ? esc(C.draft.name) + '<span class="caret"></span>' : '<span class="ph">Tap letters to type your name</span>'; target.appendChild(nb);
      const hint = document.createElement("p"); hint.className = "name-hint"; hint.textContent = "Type on your keyboard or tap the letters below!"; target.appendChild(hint);
      const pickB = document.createElement("button"); pickB.type = "button"; pickB.className = "btn small name-pick"; pickB.id = "namePick"; pickB.dataset.ic = "🎲"; pickB.textContent = "Pick a name for me"; pickB.onclick = () => { A.unlock(); A.sfx.pop(); pickName(); renderPage(); }; target.appendChild(pickB);
      const K = document.createElement("div"); K.className = "keys"; target.appendChild(K);
      "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").concat(["Erase"]).forEach((L) => { const b = document.createElement("button"); b.className = "key" + (L === "Erase" ? " wide" : ""); b.textContent = L; b.onclick = () => typeKey(L); K.appendChild(b); });
    } else if (row.kind === "grade" || row.kind === "subject") {
      const R = document.createElement("div"); target.appendChild(R);
      UI.gsButtons(R, row.kind, C.draft[row.kind], (v) => {
        C.draft[row.kind] = v;
        if (row.kind === "grade" && C.kid && typeof C.kid.setGrade === "function") { C.kid.setGrade(C.draft.grade); frameKid(false); }
        A.unlock(); C.kid.react("hop"); renderPage();
      });
    } else if (row.kind === "choice") {
      const R = document.createElement("div"); R.className = "choice-row"; target.appendChild(R);
      row.opts.forEach(([v, label, em]) => { const b = document.createElement("button"); b.className = "choice"; b.setAttribute("aria-pressed", String(C.draft[row.key] === v)); b.innerHTML = (em ? `<span class="em" aria-hidden="true">${em}</span>` : "") + label; b.onclick = () => setVal(row.key, v); R.appendChild(b); });
    } else if (row.kind === "faces") {     // row.zoom: a picture of that one feature only, zoomed in and drawn at 2x
      const R = document.createElement("div"); R.className = "opt-grid"; target.appendChild(R);
      row.opts.forEach(([v, label]) => { const b = document.createElement("button"); b.className = "tile" + (row.zoom ? " feat" : ""); b.setAttribute("aria-pressed", String(C.draft[row.key] === v)); b.appendChild(SD.Kid.faceThumb(C.draft, { [row.key]: v }, 96, row.zoom, 320)); const s = document.createElement("span"); s.textContent = label; b.appendChild(s); b.onclick = () => setVal(row.key, v); R.appendChild(b); });
    } else if (row.kind === "thumbs") {
      const gearCat = GEAR_SLOT_CAT[row.key] || null;
      const p = C.player || (SD.save && SD.save.player) || { coins: 0, grade: 3, owned: [] };
      const opts = !C.editing && gearCat
        ? row.opts.filter(([v]) => isStarterGear(gearCat, v))
        : gearCat
          ? row.opts.filter(([v]) => { const it = gearItem(gearCat, v); return !(it && it.secretReward && !gearOwned(gearCat, v, p)); })
          : row.opts;
      if (C.editing && !C.lodge && gearCat) ensureGearCss();
      const R = document.createElement("div"); R.className = "opt-grid pics" + (row.big ? " big" : ""); target.appendChild(R);
      opts.forEach(([v, label]) => {
        const locked = !!(C.editing && !C.lodge && gearCat && !gearOwned(gearCat, v, p));
        const b = document.createElement("button"); b.className = "tile pic" + (locked ? " locked" : "");
        b.setAttribute("aria-pressed", String(!locked && C.draft[row.key] === v));
        // the Boy / Girl cards show what picking them gives: the suggested hair and jacket too, until the player has picked their own
        const sug = row.key === "type" && !C.editing ? SD.Kid.TYPE_DEFAULTS[v] || {} : {}, rawLook = Object.assign({}, C.draft, row.over);
        Object.keys(sug).forEach((k) => { if (!C.touched[k]) rawLook[k] = sug[k]; }); rawLook[row.key] = v;
        const look = STUDIO_ITEM_KEYS[row.key]
          ? studioItemLook(rawLook, row.key, v, row.key === "hat" || row.key === "scarf")
          : rawLook;
        const cv = document.createElement("canvas"); SD.Kid.snapInto(cv, look, row.frame, row.big ? 320 : 128); b.appendChild(cv);
        if (locked) {
          const badge = document.createElement("i"); badge.className = "em-lock"; badge.setAttribute("aria-hidden", "true"); badge.textContent = "🔒 Lodge";
          b.appendChild(badge);
        }
        const s = document.createElement("span"); s.textContent = label; b.appendChild(s);
        b.onclick = locked
          ? () => { A.unlock(); A.sfx.tap(); UI.toast("Buy new gear in Winter Lodge!"); A.say("Buy that in Winter Lodge!", true); }
          : () => setVal(row.key, v);
        R.appendChild(b);
      });
    } else if (row.kind === "gear") {
      renderGear(target);
    } else if (row.kind === "suits") {
      renderSuits(target);
    } else if (row.kind === "rides") {
      renderRides(target);
    } else if (row.kind === "pets") {
      renderPets(target);
    } else if (row.kind === "porch") {
      renderPorch(target);
    } else if (row.kind === "emotes") {
      renderEmotes(target);
    } else if (row.kind === "note") {
      const n = document.createElement("p"); n.className = "c-note"; n.textContent = row.text; target.appendChild(n);
    } else if (row.kind === "swatch") {
      const R = document.createElement("div"); R.className = "swatches"; target.appendChild(R);
      row.colors.forEach((c, i) => { const b = document.createElement("button"); b.className = "sw"; b.style.background = U.hex(c); b.setAttribute("aria-label", `${row.label} color ${i + 1}`); b.setAttribute("aria-pressed", String(C.draft[row.key] === i)); b.onclick = () => setVal(row.key, i); R.appendChild(b); });
    }
  }
  const FACE_GROUPS = [
    { title: "1. Eyes & Eyebrows", keys: ["eyeStyle", "eyes", "brows"] },
    { title: "2. Nose, Smile & Chin", keys: ["nose", "mouth", "chin"] },
    { title: "3. Fun Face Items", keys: ["faceItem"] }
  ];
  function renderPage() {
    const page = PAGES[C.tab], box = $("cpages"), keep = box.dataset.tab === C.tab ? box.scrollTop : 0; box.innerHTML = ""; box.dataset.tab = C.tab;
    document.querySelectorAll("#ctabs .tab").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === C.tab)));
    renderCreatorSteps();
    const wrap = document.createElement("div"); wrap.className = "cpage cpage-" + C.tab; box.appendChild(wrap);
    if (C.view !== C.tab) frameKid(false);
    showRide();
    if ((C.bare || "") !== hiddenHere()) dressKid();
    const off = C.bare ? `Your ${C.bare} is off so you can see your ${C.tab === "hair" ? "hair" : "face"}. It comes right back!`
      : C.tab === "extras" && C.draft.suit && C.draft.suit !== "none" ? "Hats hide under your animal suit. Take the suit off to see your hat." : "";
    if (off) { const n = document.createElement("p"); n.className = "c-note"; n.textContent = off; wrap.appendChild(n); }
    if (C.tab === "face") {
      FACE_GROUPS.forEach((grp) => {
        const sec = document.createElement("div"); sec.className = "face-sec";
        const hd = document.createElement("h3"); hd.className = "face-sec-title"; hd.textContent = grp.title;
        sec.appendChild(hd);
        page.rows.filter((r) => grp.keys.includes(r.key)).forEach((r) => renderCreatorRow(r, sec));
        wrap.appendChild(sec);
      });
    } else {
      page.rows.forEach((row) => renderCreatorRow(row, wrap));
    }
    const last = C.tabs.indexOf(C.tab) === C.tabs.length - 1;
    $("createGo").textContent = C.editing ? "Save" : last ? "Let’s go!" : "Next";
    $("createBack").textContent = C.editing ? "Cancel" : "Back"; $("createGo").dataset.ic = C.editing ? "✅" : last ? "🎉" : "➡️"; $("createBack").dataset.ic = C.editing ? "✖️" : "⬅️";
    box.scrollTop = keep;   // a tap that re-draws the page keeps it where it was
  }
  /* ---------- Rides (closet only): a ladder from boots to the snowmobile; prices and speeds come from SD.Rides ---------- */
  const NUM_SAY = ["", "one", "two", "three", "four", "five", "six"];
  /** Kid-friendly speed words: [short label, spoken]. */
  function fastWords(sp) {
    if (sp >= 4.0) return ["4x+ faster! ✨", "Over four times faster and leaps through the air!"];
    if (sp >= 3.0) return [`${Math.round(sp * 10) / 10}x faster!`, "Over three times faster!"];
    if (sp >= 2.5) return [`${Math.round(sp * 10) / 10}x faster!`, "Over two and a half times faster!"];
    if (sp >= 2.0) return [`${Math.round(sp * 10) / 10}x faster!`, "Over two times faster!"];
    if (sp >= 1.5) return ["Super fast!", "Super fast!"];
    if (sp >= 1.25) return ["Faster glide!", "Faster glide!"];
    return ["Walking speed", "Walking speed."];
  }
  function rideList() { return SD.Rides && Array.isArray(SD.Rides.LIST) ? SD.Rides.LIST : []; }
  function rideName(id) { const r = SD.Rides && SD.Rides.get && SD.Rides.get(id); return r ? r.name : U.cap(String(id)); }
  /** "on" (wearing) | "owned" | "locked" (needs the ride before it) | "poor" (not enough coins) | "buy". */
  function rideState(r, p) {
    const S = SD.save;
    if (S.rideOf(p) === r.id) return "on";
    if (S.ownsRide(r.id, p)) return "owned";
    if (r.needs && !S.ownsRide(r.needs, p)) return "locked";
    return p.coins < (r.price || 0) ? "poor" : "buy";
  }
  function rideActLabel(id) { return id === "snowboard" || id === "snowmobile" || id === "reindeer" ? "Ride" : "Equip"; }
  function rideSay(r, p) {
    const st = rideState(r, p), f = fastWords(r.speed || 1)[1], g = p.grade;
    const tail = st === "on" ? "You have it on." : st === "owned" ? `It’s yours! Tap ${rideActLabel(r.id)} to use it.` : st === "locked" ? `Get ${rideName(r.needs)} first!`
      : st === "poor" ? `It costs ${curSay(r.price, g)}. You need ${curSay(r.price - p.coins, g)} more. Play games to earn more!` : `It costs ${curSay(r.price, g)}.`;
    return `${r.name}. ${f} ${tail}`;
  }
  function ridePic(r, size, paintId) {
    let src = null; try { src = SD.Rides && SD.Rides.thumb ? SD.Rides.thumb(r.id, size || 168, paintId) : null; } catch (e) { src = null; }
    return src ? `<img alt="" src="${src}">` : `<span class="ride-em" aria-hidden="true">${r.icon || "❄️"}</span>`;
  }
  /** On the Rides tab a kid on a ride turns three-quarters toward the panel: the board / sled shows side on. */
  function rideTurn() { const r = C && C.tab === "rides" && C.shownRide; return !r || r === "boots" ? 0 : r === "snowmobile" ? 1.05 : 0.62; }
  /** The closet kid always stands on foot while picking clothes/suits; the Rides tab shows the previewed ride. */
  function showRide() {
    if (!C || !C.editing || !C.kid || typeof C.kid.setRide !== "function") return;
    const fallbackRide = "boots";
    const want = C.tab === "rides" ? C.rideView || SD.save.rideOf(C.player) : fallbackRide;
    const paint = (C.player && C.player.equip && C.player.equip.sledPaint) || "gold";
    if (want === C.shownRide && (want !== "snowmobile" || paint === C.shownPaint)) return;
    C.shownRide = want; C.shownPaint = paint;
    try {
      if (want === "snowmobile" && C.kid.ride === "snowmobile") C.kid.setRide(null);
      C.kid.setRide(want === "boots" ? null : want, want === "snowmobile" ? { paint } : undefined);
    } catch (e) { console.error(e); }
    if (C.view === C.tab) applyCreatorFacing();
  }

  /* ---------- Shared Boutique Shop Helpers (Rides, Paints, Trails, Pets, Porch, Emotes) ---------- */
  function shopHead(wrap, leadHtml, p) {
    const head = document.createElement("div"); head.className = "ride-head";
    head.innerHTML = `<p class="ride-lead">${leadHtml}</p><span class="ride-coins${curIsMoney(p.grade) ? " is-money" : ""}" id="rideCoins">${curChipHtml(p.coins, p.grade)}</span>`;
    wrap.appendChild(head);
  }
  function shopPricePill(price, grade) {
    return `<span class="ride-price${curIsMoney(grade) ? " is-money" : ""}">${curChipHtml(price, grade)}</span>`;
  }
  function needTagHtml(needBase, grade) {
    return `<span class="shop-tag need">${curNeedHtml(needBase, grade)}</span>`;
  }
  async function confirmShopBuy(o) {
    if (!C || C.busy) return false;
    const p = o.p, S = SD.save; A.unlock(); A.sfx.tap();
    const head = `${o.verb || "Buy"} ${o.name} for ${curFull(o.price, p.grade)}?`;
    const sub = curCheckout(p.coins, o.price, p.grade);
    A.say(`${head} ${sub}`, true);
    C.busy = true; resetRotInputs();
    const done = () => { if (C) C.busy = false; };
    const yes = await UI.confirm(head, sub, "Yes!", { no: "Not yet", kind: "green", told: true, pic: o.picHtml ? `<span class="cf-ride">${o.picHtml}</span>` : "" });
    if (!C || C.player !== p) { done(); return false; }
    if (!yes) { done(); A.hush(); return false; }
    const bought = await S.buyAsync(o.itemId, o.price);   // no other tab can use the same coins meanwhile
    done(); if (!C || C.player !== p) return bought;
    if (!bought) { A.sfx.wrong(); UI.toast(curIsMoney(p.grade) ? "Not enough yet!" : "Not enough coins yet!"); renderPage(); return false; }
    A.sfx.buy();
    if (o.onBought) o.onBought();
    UI.setCoins(p.coins, true); renderPage();
    const chip = $("rideCoins"); if (chip) chip.classList.add("pop");
    C.kid.react && C.kid.react("cheer");
    return true;
  }

  function renderRides(wrap) {
    const p = C.player, S = SD.save, list = rideList().filter((r) => !r.secret || S.ownsRide(r.needs, p) || S.ownsRide(r.id, p)), maxSp = list.reduce((m, r) => Math.max(m, r.speed || 1), 1);
    const curPaint = (p.equip && p.equip.sledPaint) || "gold";
    shopHead(wrap, "Rides make you <b>faster</b> in town!", p);
    const L = document.createElement("ol"); L.className = "ride-ladder"; wrap.appendChild(L);
    list.forEach((r, i) => {
      const st = rideState(r, p), sp = r.speed || 1, fw = fastWords(sp), li = document.createElement("li");
      li.className = "ride st-" + st + (C.rideView === r.id ? " viewing" : "") + (r.secret ? " is-prestige" : "");
      const pips = list.map((_, k) => `<i class="pip${k <= i ? " on" : ""}"></i>`).join("");
      const price = st === "on" || st === "owned" ? "" : shopPricePill(r.price, p.grade);
      const unlock = r.unlocksName
        ? `<span class="ride-unlock">${st === "on" || st === "owned" ? "✨" : "🔓"} Unlocks ${esc(r.unlocksName)}!</span>`
        : r.secret
          ? `<span class="ride-unlock">${st === "on" || st === "owned" ? "🦌" : "✨"} Secret Final Mount! Mega Speed &amp; Soaring Leap!</span>`
          : "";
      let act;
      if (st === "on") act = `<span class="shop-tag on pet-with-you">${rideActLabel(r.id) === "Ride" ? "✓ Riding" : "✓ Equipped"}</span>`;
      else if (st === "owned") act = `<button class="btn white small ride-btn" data-act="wear">${rideActLabel(r.id)}</button>`;
      else if (st === "buy") act = `<button class="btn green small ride-btn" data-act="buy">Buy</button>`;
      else if (st === "locked") act = `<button class="ride-tag lock" data-act="info"><span aria-hidden="true">🔒</span>Get ${esc(rideName(r.needs))} first!</button>`;
      else act = `<button class="ride-tag need" data-act="info">${curNeedHtml(r.price - p.coins, p.grade)}</button>`;
      li.innerHTML = `<button class="ride-main" data-act="view" aria-label="${esc(r.name)}. ${esc(fw[0])}">
          <span class="ride-step" aria-hidden="true">${i + 1}</span>
          <span class="ride-pic">${ridePic(r, 130, curPaint)}</span>
          <span class="ride-info"><span class="ride-name">${esc(r.name)}</span>
            <span class="ride-speed"><span class="pips" aria-hidden="true">${pips}</span><span class="ride-fast">${esc(fw[0])}</span></span>
            <span class="ride-bar" aria-hidden="true"><i style="width:${Math.round(100 * (0.18 + 0.82 * (sp - 1) / Math.max(0.01, maxSp - 1)))}%"></i></span>${unlock}</span>
        </button>
        <div class="ride-act">${price}${act}</div>`;
      li.querySelectorAll("[data-act]").forEach((b) => (b.onclick = (e) => { e.stopPropagation(); rideTap(r, b.dataset.act); }));
      if (r.id === "snowmobile" && S.ownsRide("snowmobile", p) && SD.Rides && Array.isArray(SD.Rides.PAINTS) && SD.Rides.PAINTS.length) {
        li.classList.add("has-paints");
        const box = document.createElement("div");
        box.className = "ride-paints" + (C.highlightPaint ? " is-highlight" : "");
        const lbl = document.createElement("div"); lbl.className = "rp-lbl"; lbl.textContent = "Pick or change your snowmobile color anytime (Free):";
        const row = document.createElement("div"); row.className = "rp-row";
        SD.Rides.PAINTS.forEach((pt) => {
          const b = document.createElement("button"); b.type = "button"; b.className = "ride-paint-btn";
          b.setAttribute("aria-pressed", String(curPaint === pt.id));
          b.setAttribute("aria-label", `${pt.name} (Free)`);
          b.innerHTML = `<span class="rp-swatch" style="background:linear-gradient(135deg,${U.hex(pt.hi)} 0%,${U.hex(pt.body)} 65%,${U.hex(pt.trim)} 100%)"></span><span>${esc(pt.name)}</span>`;
          b.onclick = (e) => {
            e.stopPropagation();
            A.unlock(); A.sfx.tap();
            S.equipItem("sledPaint", pt.id);
            C.highlightPaint = false;
            C.rideView = "snowmobile"; C.shownPaint = null; showRide();
            if (SD.Town && SD.Town.setRide && S.rideOf(p) === "snowmobile") SD.Town.setRide("snowmobile", true);
            const picEl = li.querySelector(".ride-pic");
            if (picEl) picEl.innerHTML = ridePic(r, 130, pt.id);
            C.kid && C.kid.react && C.kid.react("hop");
            renderPage();
            A.say(`${pt.name} snowmobile color!`, true);
          };
          row.appendChild(b);
        });
        box.appendChild(lbl); box.appendChild(row);
        li.appendChild(box);
      }
      L.appendChild(li);
    });
    if (!list.length) wrap.appendChild(Object.assign(document.createElement("p"), { className: "c-note", textContent: "The Ride Shop is getting ready. Come back soon!" }));

    if (SD.Rides && Array.isArray(SD.Rides.TRAILS)) {
      renderRideCosmetics(wrap, p, "Snow Trails", SD.Rides.TRAILS, {
        slot: "trail", prefix: "trail:", fallback: "none",
        pic: (tr) => `<span class="shop-em" aria-hidden="true">${esc(tr.icon)}</span>`,
        blurb: (tr) => tr.blurb
      });
    }
  }
  function renderRideCosmetics(wrap, p, heading, list, cfg) {
    const S = SD.save, cur = (p.equip && p.equip[cfg.slot]) || cfg.fallback;
    const h = document.createElement("h3"); h.className = "group-lbl"; h.textContent = heading; wrap.appendChild(h);
    const grid = document.createElement("div"); grid.className = "shop-grid"; wrap.appendChild(grid);
    list.forEach((it) => {
      const owned = it.secretReward
        ? S.owns(cfg.prefix + it.id, p)
        : (it.price === 0 || it.id === cfg.fallback || S.owns(cfg.prefix + it.id, p));
      if (it.secretReward && !owned) return;
      const on = cur === it.id, poor = !owned && p.coins < it.price;
      const card = document.createElement("div");
      card.className = "shop-card" + (on ? " st-on" : poor ? " st-poor" : "");
      const achBadge = it.secretReward ? `<span class="shop-tag ach">🏆 Achievement Unlock!</span>` : "";
      const foot = on ? `${achBadge}<span class="shop-tag on">Using</span>`
        : owned ? `${achBadge}<button class="btn white small" data-go="wear">Use</button>`
        : !poor ? `${shopPricePill(it.price, p.grade)}<button class="btn green small" data-go="buy">Buy</button>`
        : `${shopPricePill(it.price, p.grade)}${needTagHtml(it.price - p.coins, p.grade)}`;
      card.innerHTML = `<div class="shop-pic">${cfg.pic(it)}</div>
        <div class="shop-info"><span class="shop-name">${esc(it.name)}</span>${cfg.blurb ? `<span class="shop-blurb">${esc(cfg.blurb(it))}</span>` : ""}<div class="shop-foot">${foot}</div></div>`;
      const btn = card.querySelector("[data-go]");
      if (btn) btn.onclick = () => {
        if (btn.dataset.go === "wear") {
          A.unlock(); A.sfx.tap(); S.equipItem(cfg.slot, it.id);
          if (cfg.onEquip) cfg.onEquip();
          C.kid.react && C.kid.react("hop"); renderPage(); A.say(`${it.name} equipped.`, true);
        } else {
          confirmShopBuy({
            name: it.name, price: it.price, p, itemId: cfg.prefix + it.id, picHtml: cfg.pic(it),
            onBought() { S.equipItem(cfg.slot, it.id); if (cfg.onEquip) cfg.onEquip(); UI.toast(`Got ${it.name}!`); A.say(`You got ${it.name}!`, true); }
          });
        }
      };
      grid.appendChild(card);
    });
  }
  async function rideTap(r, act) {
    if (!C || C.busy) return;
    const p = C.player, S = SD.save; A.unlock();
    if (act === "view" || act === "info") {
      A.sfx.tap(); const was = C.rideView; C.rideView = r.id; renderPage(); A.say(rideSay(r, p), true);
      if (was !== r.id && C.kid.react) C.kid.react("hop");
      return;
    }
    if (act === "wear") {
      A.sfx.tap(); S.equipRide(r.id); C.rideView = r.id; renderPage(); C.kid.react && C.kid.react("hop");
      A.say(`${r.name}. ${fastWords(r.speed || 1)[1]}`, true); return;
    }
    if (act !== "buy") return;
    C.rideView = r.id; renderPage();
    await confirmShopBuy({
      name: r.name, price: r.price, p, itemId: "ride:" + r.id, picHtml: ridePic(r, 200, (p.equip && p.equip.sledPaint) || "gold"),
      onBought() {
        S.equipRide(r.id); C.rideView = r.id;
        if (r.id === "snowmobile") C.highlightPaint = true;
        UI.toast(`You got ${r.name}!`); A.say(`You got ${r.name}! ${fastWords(r.speed || 1)[1]}`, true);
      }
    });
  }

  /* ---------- Holiday Gear Shop (Hats, Jackets, Backpacks) ---------- */
  const GEAR_FREE = {
    hat: { none: 1, beanie: 1, earmuffs: 1, beanie_muffs: 1 },
    jacket: { puffer: 1, parka: 1, vest: 1, hoodie: 1 },
    pack: { none: 1, classic: 1 }
  };
  const GEAR_SLOT_CAT = { hat: "hat", jacketStyle: "jacket", backpack: "pack" };
  function ensureGearCss() {
    if (document.getElementById("sdGearUiCss")) return;
    const st = document.createElement("style");
    st.id = "sdGearUiCss";
    st.textContent = [
      ".cpage-gear{gap:clamp(8px,1.3vh,14px);}",
      ".tile.pic.locked canvas{filter:grayscale(.72) brightness(1.03);opacity:.8;}",
      ".tile.pic .em-lock{position:absolute;right:-5px;top:-6px;padding:2px 6px;border-radius:999px;border:2px solid var(--ink,#1d2b4f);background:var(--sun,#ffd24a);color:var(--ink,#1d2b4f);font:600 11px/1.1 var(--display,sans-serif);font-style:normal;box-shadow:0 2px 0 var(--ink,#1d2b4f);pointer-events:none;}"
    ].join("");
    document.head.appendChild(st);
  }
  function fallbackGearList(cat, lookList) {
    const freeSet = GEAR_FREE[cat] || {};
    return (lookList || []).map(([id, name]) => {
      const free = !!freeSet[id];
      return { id, name, price: free ? 0 : 25, blurb: free ? "Cozy starter favorite!" : "Festive Winter Lodge gear!", key: cat + ":" + id };
    });
  }
  function gearCatalog() {
    const src = SD.Kid && SD.Kid.GEAR_SHOP;
    return {
      hat: src && Array.isArray(src.hat) && src.hat.length ? src.hat : fallbackGearList("hat", LOOK.hats),
      jacket: src && Array.isArray(src.jacket) && src.jacket.length ? src.jacket : fallbackGearList("jacket", LOOK.jacketStyles),
      pack: src && Array.isArray(src.pack) && src.pack.length ? src.pack : fallbackGearList("pack", LOOK.backpacks)
    };
  }
  function gearItem(cat, id) {
    const list = gearCatalog()[cat] || [];
    for (let i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function isStarterGear(cat, id) {
    const it = gearItem(cat, id);
    if (it && it.secretReward) return false;
    return (it && it.price === 0) || !!(GEAR_FREE[cat] && GEAR_FREE[cat][id]);
  }
  function gearOwned(cat, id, p) {
    const it = gearItem(cat, id);
    if (it && it.secretReward) {
      const key = it.key || (cat + ":" + id);
      return !!(SD.save && SD.save.owns && SD.save.owns(key, p));
    }
    if (isStarterGear(cat, id)) return true;
    const key = (it && it.key) || (cat + ":" + id);
    return !!(SD.save && SD.save.owns && SD.save.owns(key, p));
  }
  const GEAR_SECTIONS = [
    { cat: "hat", slotKey: "hat", frame: "head", title: "Holiday Hats", icon: "🎩" },
    { cat: "jacket", slotKey: "jacketStyle", frame: "torso", title: "Coats & Sweaters", icon: "🧥" },
    { cat: "pack", slotKey: "backpack", frame: "back", title: "Fun Backpacks", icon: "🎒" }
  ];
  function gearPicHtml(it, slotKey, frame, fallbackEm) {
    try {
      if (SD.Kid && typeof SD.Kid.thumb === "function") {
        const res = SD.Kid.thumb(studioItemLook(C.draft, slotKey, it.id, false), frame, 200);
        if (typeof res === "string" && res) return `<img alt="" src="${res}">`;
      }
    } catch (e) {}
    return `<span class="shop-em" aria-hidden="true">${esc(it.icon || fallbackEm || "🧥")}</span>`;
  }
  function renderGear(wrap) {
    ensureGearCss();
    const p = C.player || (SD.save && SD.save.player) || { coins: 0, grade: 3, owned: [] };
    const S = SD.save, catalog = gearCatalog();
    shopHead(wrap, "Shop for <b>holiday coats, hats &amp; backpacks</b>!", p);
    GEAR_SECTIONS.forEach(({ cat, slotKey, frame, title, icon }) => {
      const items = catalog[cat] || [];
      if (!items.length) return;
      const cur = C.draft[slotKey] || (cat === "jacket" ? "puffer" : "none");
      const sec = document.createElement("section"); sec.className = "porch-sec";
      sec.innerHTML = `<h3 class="porch-sec-head"><span aria-hidden="true">${icon}</span>${esc(title)}</h3>`;
      const grid = document.createElement("div"); grid.className = "shop-grid"; sec.appendChild(grid);
      items.forEach((it) => {
        const price = Math.max(0, Number(it.price) || 0);
        const key = it.key || (cat + ":" + it.id);
        const owned = gearOwned(cat, it.id, p);
        if (it.secretReward && !owned) return;
        const on = cur === it.id, poor = !owned && p.coins < price;
        const card = document.createElement("div");
        card.className = "shop-card" + (owned ? " shop-card-btn" : "") + (on ? " st-on" : poor ? " st-poor" : "");
        const achBadge = it.secretReward ? `<span class="shop-tag ach">🏆 Achievement Unlock!</span>` : "";
        const foot = on ? `${achBadge}<span class="shop-tag on">Wearing ✓</span>`
          : owned ? `${achBadge}<button class="btn white small" data-go="wear">Equip</button>`
          : !poor ? `${shopPricePill(price, p.grade)}<button class="btn green small" data-go="buy">Buy</button>`
          : `${shopPricePill(price, p.grade)}${needTagHtml(price - p.coins, p.grade)}`;
        card.innerHTML = `<div class="shop-pic"></div>
          <div class="shop-info"><span class="shop-name">${esc(it.name)}</span><span class="shop-blurb">${esc(it.blurb || "")}</span><div class="shop-foot">${foot}</div></div>`;
        const picBox = card.querySelector(".shop-pic");
        if (SD.Kid && typeof SD.Kid.snapInto === "function") {
          const cv = document.createElement("canvas");
          try { SD.Kid.snapInto(cv, studioItemLook(C.draft, slotKey, it.id, false), frame, 128); picBox.appendChild(cv); }
          catch (e) { picBox.innerHTML = `<span class="shop-em" aria-hidden="true">${esc(it.icon || icon)}</span>`; }
        } else {
          picBox.innerHTML = `<span class="shop-em" aria-hidden="true">${esc(it.icon || icon)}</span>`;
        }
        const equipGear = () => {
          A.unlock(); A.sfx.tap();
          C.draft[slotKey] = it.id;
          dressKid();
          if (C.player) { C.player.look = SD.Kid.normLook(C.draft); C.player.updatedAt = Date.now(); if (S && S.persist) S.persist(); }
          C.kid.react && C.kid.react(slotKey === "hat" ? "hop" : "spin");
          renderPage();
          A.say(it.id === "none" ? `Took off ${cat === "pack" ? "backpack" : "hat"}.` : `${it.name} equipped!`, true);
        };
        if (owned && !on) card.onclick = equipGear;
        const btn = card.querySelector("[data-go]");
        if (btn) btn.onclick = (e) => {
          e.stopPropagation();
          if (btn.dataset.go === "wear") { equipGear(); return; }
          confirmShopBuy({
            name: it.name, price, p, itemId: key, picHtml: gearPicHtml(it, slotKey, frame, icon),
            onBought() {
              C.draft[slotKey] = it.id;
              dressKid();
              if (C.player) { C.player.look = SD.Kid.normLook(C.draft); C.player.updatedAt = Date.now(); if (S && S.persist) S.persist(); }
              UI.toast("Got " + it.name + "!");
              A.say("You got " + it.name + "!", true);
              renderPage();
            }
          });
        };
        grid.appendChild(card);
      });
      wrap.appendChild(sec);
    });
  }

  /* ---------- Animal Suits Shop (Closet equip + Timber Lodge purchase) ---------- */
  const FALLBACK_SUITS = [{ id: "none", name: "Normal Clothes", icon: "🧥", price: 0, blurb: "Your winter jacket & pants." }];
  function suitList() {
    return SD.Kid && Array.isArray(SD.Kid.SUITS) && SD.Kid.SUITS.length ? SD.Kid.SUITS : FALLBACK_SUITS;
  }
  function suitVariantsFor(s) {
    if (!s || !s.id || s.id === "none") return null;
    const list = SD.Pets && SD.Pets.VARIANTS && SD.Pets.VARIANTS[s.id];
    return Array.isArray(list) && list.length > 1 ? list : null;
  }
  function getSuitVariantId(s, p) {
    const vars = suitVariantsFor(s);
    if (!vars) return null;
    let id = null;
    if (C && C.draft && C.draft.suit === s.id && C.draft.suitVariant) id = C.draft.suitVariant;
    else if (SD.save && typeof SD.save.suitVariantOf === "function") id = SD.save.suitVariantOf(s.id, p);
    return id && vars.some((v) => v.id === id) ? id : vars[0].id;
  }
  function suitThumb(s, size, varId) {
    const baseLook = studioItemLook(C.draft, null, null, false);
    const suitLook = Object.assign({}, baseLook, { suit: s.id });
    if (varId) suitLook.suitVariant = varId;
    let html = `<span class="shop-em" aria-hidden="true">${esc(s.icon || "🧥")}</span>`;
    try {
      if (SD.Kid && typeof SD.Kid.thumb === "function") {
        const res = SD.Kid.thumb(suitLook, "body", size || 112);
        if (typeof res === "string" && res) html = `<img alt="" src="${res}">`;
      }
    } catch (e) {}
    if (SD.Kid && typeof SD.Kid.snapInto === "function") {
      const cv = document.createElement("canvas");
      try { SD.Kid.snapInto(cv, suitLook, "body", size || 112); } catch (e) {}
      return { type: "node", node: cv, html };
    }
    return { type: html.indexOf("<img") === 0 ? "img" : "em", html };
  }
  function renderSuits(wrap) {
    const p = C.player || SD.save.player || { coins: 0, grade: 3, owned: [] }, S = SD.save, list = suitList();
    shopHead(wrap, C.lodge ? "Dress up in cozy <b>animal snow suits</b>!" : "Pick an <b>animal snow suit</b> to wear!", p);
    const cur = C.draft.suit || "none";
    const grid = document.createElement("div"); grid.className = "shop-grid"; wrap.appendChild(grid);
    list.forEach((s) => {
      const owned = s.secretReward
        ? S.owns("suit:" + s.id, p)
        : (s.id === "none" || s.price === 0 || S.owns("suit:" + s.id, p));
      if (s.secretReward && !owned) return;
      const on = cur === s.id, poor = !owned && p.coins < s.price;
      const vars = suitVariantsFor(s);
      const curVar = getSuitVariantId(s, p);
      const thumb = suitThumb(s, 112, curVar);
      const card = document.createElement("div");
      card.className = "shop-card" + (owned ? " shop-card-btn" : "") + (on ? " st-on" : poor ? " st-poor" : "");
      const achBadge = s.secretReward ? `<span class="shop-tag ach">🏆 Achievement Unlock!</span>` : "";
      let foot;
      if (on) foot = `${achBadge}<span class="shop-tag on">Wearing ✓</span>`;
      else if (owned) foot = `${achBadge}<button class="btn white small" data-go="wear">Equip</button>`;
      else if (C.lodge) {
        foot = !poor
          ? `${shopPricePill(s.price, p.grade)}<button class="btn green small" data-go="buy">Buy</button>`
          : `${shopPricePill(s.price, p.grade)}${needTagHtml(s.price - p.coins, p.grade)}`;
      } else {
        foot = `<span class="shop-tag need">🏔️ Buy in Winter Lodge</span>`;
      }
      card.innerHTML = `<div class="shop-pic">${thumb.type === "node" ? "" : thumb.html}</div>
        <div class="shop-info"><span class="shop-name">${esc(s.name)}</span><span class="shop-blurb">${esc(s.blurb || "")}</span><div class="shop-foot">${foot}</div></div>`;
      const picEl = card.querySelector(".shop-pic");
      if (thumb.type === "node" && picEl) picEl.appendChild(thumb.node);
      if (vars) {
        const infoEl = card.querySelector(".shop-info"), footEl = card.querySelector(".shop-foot");
        const varRow = document.createElement("div"); varRow.className = "pet-vars";
        vars.forEach((v) => {
          const vb = document.createElement("button"); vb.type = "button"; vb.className = "pet-var-btn";
          vb.dataset.suit = s.id; vb.dataset.variant = v.id;
          vb.setAttribute("aria-pressed", String(curVar === v.id));
          vb.innerHTML = `<span class="pet-var-dot" style="background:${esc(petVarSwatchBg(v))}"></span><span>${esc(v.name)}</span>`;
          vb.onclick = (e) => {
            e.stopPropagation();
            A.unlock();
            A.sfx.tap();
            if (S && typeof S.setSuitVariant === "function") S.setSuitVariant(s.id, v.id);
            varRow.querySelectorAll(".pet-var-btn").forEach((b) => b.setAttribute("aria-pressed", String(b === vb)));
            if (picEl && SD.Kid && typeof SD.Kid.snapInto === "function") {
              let cv = picEl.querySelector("canvas");
              if (!cv) { cv = document.createElement("canvas"); picEl.innerHTML = ""; picEl.appendChild(cv); }
              const baseLook = studioItemLook(C.draft, null, null, false);
              try { SD.Kid.snapInto(cv, Object.assign({}, baseLook, { suit: s.id, suitVariant: v.id }), "body", 112); } catch (err) {}
            }
            if (owned) {
              const wasOn = C.draft.suit === s.id;
              C.draft.suit = s.id;
              C.draft.suitVariant = v.id;
              dressKid();
              if (!wasOn) renderPage();
            }
          };
          varRow.appendChild(vb);
        });
        infoEl.insertBefore(varRow, footEl);
      }
      const equipSuit = () => {
        A.unlock(); A.sfx.tap();
        const varId = getSuitVariantId(s, p);
        C.draft.suit = s.id;
        if (varId) C.draft.suitVariant = varId;
        else delete C.draft.suitVariant;
        dressKid();
        C.kid.react && C.kid.react("hop");
        renderPage();
        A.say(s.id === "none" ? "Back in your winter clothes." : `${s.name} equipped!`, true);
      };
      if (owned && !on) card.onclick = equipSuit;
      else if (!owned && !C.lodge) card.onclick = () => { A.unlock(); A.sfx.tap(); A.say(`${s.name}. Buy in Winter Lodge!`, true); };
      const btn = card.querySelector("[data-go]");
      if (btn) btn.onclick = (e) => {
        e.stopPropagation();
        if (btn.dataset.go === "wear") equipSuit();
        else {
          const big = suitThumb(s, 200, getSuitVariantId(s, p));
          confirmShopBuy({
            name: s.name, price: s.price, p, itemId: "suit:" + s.id, picHtml: big.html,
            onBought() {
              const varId = getSuitVariantId(s, p);
              C.draft.suit = s.id;
              if (varId) {
                C.draft.suitVariant = varId;
                if (S && typeof S.setSuitVariant === "function") S.setSuitVariant(s.id, varId);
              } else {
                delete C.draft.suitVariant;
              }
              dressKid();
              if (C.player) {
                C.player.look = SD.Kid.normLook(C.draft);
                C.player.updatedAt = Date.now();
                S.persist();
              }
              UI.toast(`Got ${s.name}!`);
              A.say(`You got ${s.name}!`, true);
            }
          });
        }
      };
      grid.appendChild(card);
    });
  }

  /* ---------- Pets Tab (Timber Lodge Boutique & Home Closet) ---------- */
  function petVariantsFor(pt) {
    if (!pt || pt.id === "none" || pt.id === "reindeer") return null;
    const list = SD.Pets && SD.Pets.VARIANTS && SD.Pets.VARIANTS[pt.id];
    return Array.isArray(list) && list.length > 1 ? list : null;
  }
  function getPetVariantId(pt, p) {
    const vars = petVariantsFor(pt);
    if (!vars) return null;
    let id = null;
    if (SD.save && typeof SD.save.petVariantOf === "function") id = SD.save.petVariantOf(pt.id, p);
    else if (SD.save && typeof SD.save.petVariant === "function") id = SD.save.petVariant(pt.id, p);
    else if (SD.save && typeof SD.save.getPetVariant === "function") id = SD.save.getPetVariant(pt.id, p);
    else if (p && p.equip && p.equip.petColors && p.equip.petColors[pt.id]) id = p.equip.petColors[pt.id];
    else if (p && p.petVariants && p.petVariants[pt.id]) id = p.petVariants[pt.id];
    else if (p && p.equip && p.equip.petVariants && p.equip.petVariants[pt.id]) id = p.equip.petVariants[pt.id];
    return id && vars.some((v) => v.id === id) ? id : vars[0].id;
  }
  function setPetVariantId(pt, variantId, p) {
    const S = SD.save;
    if (S && typeof S.setPetVariant === "function") {
      S.setPetVariant(pt.id, variantId);
    } else if (p) {
      p.petVariants = p.petVariants || {};
      p.petVariants[pt.id] = variantId;
      p.updatedAt = Date.now();
      if (S && S.persist) S.persist();
    }
  }
  function getPetGenderId(pt, p) {
    if (!pt || pt.id === "none") return "girl";
    if (SD.save && typeof SD.save.petGenderOf === "function") return SD.save.petGenderOf(pt.id, p);
    return "girl";
  }
  function getPetCustomName(pt, p) {
    if (!pt || pt.id === "none") return "";
    if (SD.save && typeof SD.save.petNameOf === "function") return SD.save.petNameOf(pt.id, p);
    return "";
  }
  function petDisplayName(pt, p) {
    const nm = getPetCustomName(pt, p);
    return nm ? `${nm} (${pt.name})` : pt.name;
  }
  function petVarSwatchBg(v) {
    const c = v.swatchBg != null ? v.swatchBg : v.swatch != null ? v.swatch : v.color != null ? v.color : v.coat != null ? v.coat : v.hi != null ? v.hi : v.body;
    if (typeof c === "number") return U.hex(c);
    if (typeof c === "string" && c) return c;
    return "#dcebff";
  }
  function petBlurbFor(pt, variantId) {
    if (!pt) return "";
    const vars = petVariantsFor(pt);
    if (vars && variantId) {
      const found = vars.find((v) => v.id === variantId);
      if (found && found.blurb) return found.blurb;
    }
    if (SD.Pets && typeof SD.Pets.getBlurb === "function") {
      const b = SD.Pets.getBlurb(pt.id, variantId);
      if (b) return b;
    }
    return pt.blurb || "";
  }
  function petThumbHtml(pt, size, variantId, gender) {
    let src = null;
    try {
      if (SD.Pets && SD.Pets.thumb) {
        if (gender != null) src = SD.Pets.thumb(pt.id, size || 160, variantId, gender);
        else if (variantId != null) src = SD.Pets.thumb(pt.id, size || 160, variantId);
        else src = SD.Pets.thumb(pt.id, size || 160);
      }
    } catch (e) { src = null; }
    return src ? `<img alt="" src="${src}">` : `<span class="shop-em" aria-hidden="true">${esc(pt.icon || "❄️")}</span>`;
  }
  /* The name list and its card are fetched when a child first wants them. */
  let pickerFile = null;
  function loadPicker() {
    const get = (f) => new Promise((ok, no) => { const e = document.createElement("script"); e.src = f + UI_STAMP; e.onload = ok; e.onerror = () => { e.remove(); no(); }; document.head.appendChild(e); });
    pickerFile = pickerFile || get("js/core/pet_names.js").then(() => get("js/core/pet_picker.js"));
    pickerFile.catch(() => { pickerFile = null; });
    return pickerFile;
  }
  function renderPets(wrap) {
    const p = C.player, S = SD.save, list = SD.Pets && Array.isArray(SD.Pets.LIST) ? SD.Pets.LIST : [];
    shopHead(wrap, "Bring a <b>snowy pet</b> buddy along!", p);
    const cur = (p.equip && p.equip.pet) || "none";
    const grid = document.createElement("div"); grid.className = "shop-grid"; wrap.appendChild(grid);
    list.forEach((pt) => {
      const owned = pt.secretReward
        ? S.owns("pet:" + pt.id, p)
        : (pt.id === "none" || pt.price === 0 || S.owns("pet:" + pt.id, p));
      if (pt.secretReward && !owned) return;
      const on = cur === pt.id, poor = !owned && p.coins < pt.price;
      const vars = petVariantsFor(pt);
      const curVar = getPetVariantId(pt, p);
      const curGender = getPetGenderId(pt, p);
      const curCustomName = getPetCustomName(pt, p);
      const curBlurb = petBlurbFor(pt, curVar);
      const thumb = petThumbHtml(pt, 160, curVar, curGender);
      const card = document.createElement("div");
      card.className = "shop-card shop-card-btn" + (on ? " st-on" : poor ? " st-poor" : "");
      const achBadge = pt.secretReward ? `<span class="shop-tag ach">🏆 Achievement Unlock!</span>` : "";
      const foot = on ? `${achBadge}<span class="shop-tag on pet-with-you">${pt.id === "none" ? "✓ Active" : "✓ With You"}</span>`
        : owned ? `${achBadge}<button class="btn white small" data-go="wear">${pt.id === "none" ? "Select" : "Bring"}</button>`
        : !poor ? `${shopPricePill(pt.price, p.grade)}<button class="btn green small" data-go="buy">Adopt</button>`
        : `${shopPricePill(pt.price, p.grade)}${needTagHtml(pt.price - p.coins, p.grade)}`;
      card.innerHTML = `<div class="shop-pic">${thumb}</div>
        <div class="shop-info"><span class="shop-name">${esc(petDisplayName(pt, p))}</span><span class="shop-blurb">${esc(curBlurb)}</span><div class="shop-foot">${foot}</div></div>`;
      const infoEl = card.querySelector(".shop-info"), footEl = card.querySelector(".shop-foot"), picEl = card.querySelector(".shop-pic"), blurbEl = card.querySelector(".shop-blurb"), nameEl = card.querySelector(".shop-name");
      if (vars) {
        const varRow = document.createElement("div"); varRow.className = "pet-vars";
        vars.forEach((v) => {
          const vb = document.createElement("button"); vb.type = "button"; vb.className = "pet-var-btn";
          vb.dataset.species = pt.id; vb.dataset.variant = v.id;
          vb.setAttribute("aria-pressed", String(curVar === v.id));
          vb.innerHTML = `<span class="pet-var-dot" style="background:${esc(petVarSwatchBg(v))}"></span><span>${esc(v.name)}</span>`;
          vb.onclick = (e) => {
            e.stopPropagation();
            A.unlock();
            setPetVariantId(pt, v.id, p);
            varRow.querySelectorAll(".pet-var-btn").forEach((b) => b.setAttribute("aria-pressed", String(b === vb)));
            if (picEl) picEl.innerHTML = petThumbHtml(pt, 160, v.id, getPetGenderId(pt, p));
            if (blurbEl) blurbEl.textContent = petBlurbFor(pt, v.id);
            if (pt.id !== "none" && A.sfx.pet) A.sfx.pet(pt.id); else A.sfx.tap();
            if (SD.Lodge && SD.Lodge.refreshPlayer) SD.Lodge.refreshPlayer();
          };
          varRow.appendChild(vb);
        });
        infoEl.insertBefore(varRow, footEl);
      }
      if (pt.id !== "none") {
        const metaBox = document.createElement("div"); metaBox.className = "pet-meta-box";
        // the name is picked from a list, never typed (D104). A name typed before stays until the child picks another.
        const nameBtn = document.createElement("button"); nameBtn.type = "button"; nameBtn.className = "pet-name-btn";
        const nameIt = () => { const n = getPetCustomName(pt, p); nameBtn.textContent = "✏️ " + (n || "Name your pet"); nameBtn.setAttribute("aria-label", n ? `${n}. Change your ${pt.name}'s name` : `Name your ${pt.name}`); if (nameEl) nameEl.textContent = petDisplayName(pt, p); };
        nameIt();
        nameBtn.onclick = (e) => {
          e.stopPropagation(); A.unlock(); A.sfx.tap();
          loadPicker().then(() => {
            if (!nameBtn.isConnected) return;   // the page was left meanwhile
            SD.PetPicker.open({
              pic: petThumbHtml(pt, 160, getPetVariantId(pt, p), getPetGenderId(pt, p)), kind: pt.name, name: getPetCustomName(pt, p),
              onPick(n) { S.setPetName(pt.id, n); nameIt(); },
              onClose() { if (SD.Lodge && SD.Lodge.refreshPlayer) SD.Lodge.refreshPlayer(); }
            });
          }, () => UI.toast("The names can’t load right now. Try again soon!"));
        };
        metaBox.appendChild(nameBtn);

        const genderRow = document.createElement("div"); genderRow.className = "pet-gender-row";
        [["boy", "Boy", "#2b86e6"], ["girl", "Girl", "#ee5c9b"]].forEach(([g, lbl, col]) => {
          const gb = document.createElement("button"); gb.type = "button"; gb.className = "pet-var-btn pet-gender-btn";
          gb.dataset.species = pt.id; gb.dataset.gender = g;
          gb.setAttribute("aria-pressed", String(curGender === g));
          gb.innerHTML = `<span class="pet-var-dot" style="background:${col}"></span><span>${lbl}</span>`;
          gb.onclick = (e) => {
            e.stopPropagation();
            A.unlock();
            if (S && typeof S.setPetGender === "function") S.setPetGender(pt.id, g);
            genderRow.querySelectorAll(".pet-gender-btn").forEach((b) => b.setAttribute("aria-pressed", String(b === gb)));
            if (picEl) picEl.innerHTML = petThumbHtml(pt, 160, getPetVariantId(pt, p), g);
            A.sfx.tap();
            if (SD.Lodge && SD.Lodge.refreshPlayer) SD.Lodge.refreshPlayer();
          };
          genderRow.appendChild(gb);
        });
        metaBox.appendChild(genderRow);
        infoEl.insertBefore(metaBox, footEl);
      }
      card.onclick = () => {
        A.unlock();
        if (pt.id !== "none" && A.sfx.pet) A.sfx.pet(pt.id); else A.sfx.tap();
        A.say(`${petDisplayName(pt, p)}. ${petBlurbFor(pt, getPetVariantId(pt, p))}`, true);
      };
      const btn = card.querySelector("[data-go]");
      if (btn) btn.onclick = (e) => {
        e.stopPropagation();
        if (btn.dataset.go === "wear") {
          A.unlock(); S.equipItem("pet", pt.id);
          if (SD.Lodge && SD.Lodge.refreshPlayer) SD.Lodge.refreshPlayer();
          if (pt.id !== "none" && A.sfx.pet) A.sfx.pet(pt.id); else A.sfx.tap();
          C.kid.react && C.kid.react("hop"); renderPage();
          A.say(pt.id === "none" ? "Going out on your own." : `${petDisplayName(pt, p)} is following you!`, true);
        } else {
          confirmShopBuy({
            verb: "Adopt", name: pt.name, price: pt.price, p, itemId: "pet:" + pt.id, picHtml: petThumbHtml(pt, 200, getPetVariantId(pt, p), getPetGenderId(pt, p)),
            onBought() {
              if (A.sfx.pet) A.sfx.pet(pt.id);
              S.equipItem("pet", pt.id);
              if (SD.Lodge && SD.Lodge.refreshPlayer) SD.Lodge.refreshPlayer();
              UI.toast(`Welcome, ${petDisplayName(pt, p)}!`); A.say(`You adopted ${petDisplayName(pt, p)}! ${petBlurbFor(pt, getPetVariantId(pt, p))}`, true);
            }
          });
        }
      };
      grid.appendChild(card);
    });
    if (!list.length) wrap.appendChild(Object.assign(document.createElement("p"), { className: "c-note", textContent: "Pets are arriving soon!" }));
  }

  /* ---------- Porch Tab (Timber Lodge Boutique) + Yard Spot Customizer ---------- */
  const PORCH_CATS = [
    ["door", "Front Door", "🚪"],
    ["wreath", "Door Wreath", "🌿"],
    ["lights", "Roof Lights", "✨"],
    ["icicles", "Roof Icicles", "🧊"],
    ["lantern", "Porch Lantern", "🏮"],
    ["mat", "Welcome Mat", "🟫"],
    ["mailbox", "Mailbox", "📬"],
    ["yard", "Front Yard & Inflatables", "⛄"]
  ];
  /* The five places of the yard are the town's own list: a second list here once had other names, and nothing bought was ever placed. */
  const yardSpots = () => (SD.Town && SD.Town.HOME_SPOTS) || [];
  function getYardSpotVal(slotId, p) { return (p && SD.save.normPorch(p.porch).spots[slotId]) || "none"; }
  /** Put decoId (or "none") in a place. True when the save took it. */
  function saveYardSpot(slotId, decoId) { return !!SD.save.setYardSpot(slotId, decoId || "none"); }
  function isYardItemEquipped(itemId, p) { return yardSpots().some((sp) => getYardSpotVal(sp.id, p) === itemId); }
  function showYard(p) { if (SD.Town && SD.Town.refreshPorch && p) SD.Town.refreshPorch(p); }
  /** Put a yard item in the first empty place and say so. When all are full the child picks one to swap: nothing is thrown out unasked. */
  function placeYardItem(it, p, done) {
    const said = (sp) => {
      if (A.sfx.sparkle) A.sfx.sparkle();
      UI.toast(`${it.name} placed: ${sp.label}!`); A.say(`${it.name} placed in your yard!`, true);
      if (done) done(sp);
    };
    const empty = yardSpots().filter((sp) => getYardSpotVal(sp.id, p) === "none"), free = empty.find((sp) => !sp.porch) || empty[0];   // the lawn first: it is seen from the road
    if (free) { if (saveYardSpot(free.id, it.id)) { showYard(p); said(free); } return; }
    askYardSwap(it, p, (sp) => { if (saveYardSpot(sp.id, it.id)) { showYard(p); said(sp); } });
  }
  /** Take every copy of a yard item in. It stays owned. */
  function putAwayYardItem(it, p) {
    yardSpots().forEach((sp) => { if (getYardSpotVal(sp.id, p) === it.id) saveYardSpot(sp.id, "none"); });
    showYard(p); UI.toast(`${it.name} put away.`); A.say(`${it.name} put away. You still have it!`, true);
  }
  function renderPorch(wrap) {
    const p = C.player, S = SD.save, porch = p.porch || {}, catalog = getPorchCatalog();
    shopHead(wrap, "Decorate your <b>home, porch &amp; front yard</b>!", p);
    PORCH_CATS.forEach(([cat, label, catIcon]) => {
      let items = (catalog[cat] || []).slice();
      if (!items.length) return;
      if (cat === "icicles" && !items.some((x) => x.id === "none")) {
        items.unshift({ id: "none", name: "No Icicles", icon: "🏠", price: 0, color: 0xdbe9f8, blurb: "Clean snow-trimmed eaves." });
      }
      const defId = cat === "yard" || cat === "icicles" ? "none" : (items[0] && items[0].price === 0 ? items[0].id : "classic");
      const cur = porch[cat] || defId;
      const sec = document.createElement("section"); sec.className = "porch-sec";
      sec.innerHTML = `<h3 class="porch-sec-head"><span aria-hidden="true">${catIcon}</span>${esc(label)}</h3>`;
      const grid = document.createElement("div"); grid.className = "shop-grid"; sec.appendChild(grid);
      items.forEach((it) => {
        if (cat === "yard" && it.id === "none") return;
        const key = it.key || ("porch:" + cat + ":" + it.id);
        const ownsDirect = S.owns(key, p) || (cat === "yard" && (S.owns("yard:" + it.id, p) || S.owns("porch:yardProp:" + it.id, p)));
        const owned = it.secretReward ? ownsDirect : (it.price === 0 || ownsDirect);
        if (it.secretReward && !owned) return;
        const on = cat === "yard" ? isYardItemEquipped(it.id, p) : cur === it.id;
        const poor = !owned && p.coins < it.price;
        const pic = `<span class="shop-em" aria-hidden="true">${esc(it.icon || "✨")}</span>`;
        const card = document.createElement("div");
        card.className = "shop-card" + (on ? " st-on" : poor ? " st-poor" : "");
        const achBadge = it.secretReward ? `<span class="shop-tag ach">🏆 Achievement Unlock!</span>` : "";
        let foot;
        if (cat === "yard") {
          foot = owned
            ? `${achBadge}<span class="shop-tag on">${on ? "In your yard ✓" : "Owned ✓"}</span><button class="btn white small" data-go="${on ? "away" : "wear"}">${on ? "Put away" : "Put in yard"}</button>`
            : !poor ? `${shopPricePill(it.price, p.grade)}<button class="btn green small" data-go="buy">Buy</button>`
            : `${shopPricePill(it.price, p.grade)}${needTagHtml(it.price - p.coins, p.grade)}`;
        } else {
          foot = on ? `${achBadge}<span class="shop-tag on">Placed</span>`
            : owned ? `${achBadge}<button class="btn white small" data-go="wear">Use</button>`
            : !poor ? `${shopPricePill(it.price, p.grade)}<button class="btn green small" data-go="buy">Buy</button>`
            : `${shopPricePill(it.price, p.grade)}${needTagHtml(it.price - p.coins, p.grade)}`;
        }
        card.innerHTML = `<div class="shop-pic" style="border-color:${U.hex(it.color || 0x8ad4ff)}">${pic}</div>
          <div class="shop-info"><span class="shop-name">${esc(it.name)}</span><span class="shop-blurb">${esc(it.blurb || "")}</span><div class="shop-foot">${foot}</div></div>`;
        const btn = card.querySelector("[data-go]");
        if (btn) btn.onclick = () => {
          if (btn.dataset.go === "away") {
            A.unlock(); A.sfx.tap(); putAwayYardItem(it, p); renderPage();
          } else if (btn.dataset.go === "wear") {
            A.unlock(); A.sfx.tap();
            if (cat === "yard") {
              placeYardItem(it, p, () => { if (!C) return; if (C.kid.react) C.kid.react("hop"); renderPage(); });
            } else {
              S.setPorch({ [cat]: it.id });
              if (SD.Town && SD.Town.refreshPorch && p) SD.Town.refreshPorch(p);
              C.kid.react && C.kid.react("hop"); renderPage();
              A.say(`${it.name} placed on your porch!`, true);
            }
          } else {
            confirmShopBuy({
              name: it.name, price: it.price, p, itemId: key, picHtml: pic,
              onBought() {
                if (cat === "yard") { placeYardItem(it, p, () => { if (C) renderPage(); }); return; }
                S.setPorch({ [cat]: it.id });
                showYard(p);
                UI.toast(`${it.name} added to your porch!`);
                A.say(`You got ${it.name}!`, true);
              }
            });
          }
        };
        grid.appendChild(card);
      });
      wrap.appendChild(sec);
    });
  }

  function ysHint(text) { const h = document.querySelector("#yardSpotModal .ys-hint"); if (h) h.textContent = text; }
  /** All five places are taken: which one shall the new thing have? Closing changes nothing, the thing stays owned. */
  function askYardSwap(it, p, pick) {
    const modal = $("yardSpotModal"), grid = $("ysGrid"), all = getPorchCatalog().yard || [];
    $("ysTitle").textContent = "Your yard is full";
    ysHint(`Pick a spot to swap for ${it.name}. What was there stays yours.`);
    grid.innerHTML = "";
    const shut = () => { modal.hidden = true; modal.style.zIndex = ""; };
    yardSpots().forEach((sp) => {
      const now = all.find((x) => x.id === getYardSpotVal(sp.id, p)) || { name: "Decoration", icon: "✨" }, card = document.createElement("button");
      card.type = "button"; card.className = "shop-card shop-card-btn";
      card.innerHTML = `<div class="shop-pic" style="border-color:${U.hex(now.color || 0x8ad4ff)}"><span class="shop-em" aria-hidden="true">${esc(now.icon || "✨")}</span></div>
        <div class="shop-info"><span class="shop-name">${esc(sp.label)}</span><span class="shop-blurb">${esc(now.name)}</span><div class="shop-foot"><span class="btn white small">Swap</span></div></div>`;
      card.onclick = () => { A.unlock(); A.sfx.tap(); shut(); pick(sp); };
      grid.appendChild(card);
    });
    const close = () => { A.sfx.tap(); shut(); };
    $("ysClose").onclick = close; modal.onclick = (e) => { if (e.target === modal) close(); };
    modal.style.zIndex = 57;   // over the shop and the goals window
    modal.hidden = false; grid.scrollTop = 0; grid.firstChild.focus();
    A.say(`Your yard is full. Pick a spot to swap for ${it.name}.`, true);
  }
  /** Children who bought decorations while the shop could not place them: tell them once, with one button that places all there is
      room for. The coins stay as they are. Resolves true when something was placed. */
  UI.offerWaitingDeco = async function (p) {
    const seen = p && p.townSeen, S = SD.save, room = yardSpots().filter((sp) => getYardSpotVal(sp.id, p) === "none").length;
    if (!seen || seen.deco || !room) return false;
    const its = (getPorchCatalog().yard || []).filter((x) => x.id !== "none" && (x.price > 0 || x.secretReward) && !isYardItemEquipped(x.id, p) &&
      ["porch:yard:", "yard:", "porch:yardProp:"].some((k) => S.owns(k + x.id, p))).slice(0, room);
    if (!its.length) return false;
    seen.deco = 1; S.persist();
    const one = its.length === 1, head = one ? "You have a decoration waiting!" : "You have decorations waiting!", text = one ? `${its[0].name} is ready for your yard.` : `${its.length} decorations are ready for your yard.`;
    A.say(`${head} ${text}`, true);
    const yes = await UI.confirm(head, text, one ? "Place it!" : "Place them!", { no: "Not now", kind: "green", told: true, pic: `<span style="font-size:2.6rem;line-height:1">${its.map((x) => esc(x.icon || "🎁")).join("")}</span>` });
    if (yes) its.forEach((it) => placeYardItem(it, p));
    return yes;
  };

  /** Yard / Porch Spot Customizer modal: choose from owned yard decorations (always includes free Cozy Mini Pine) or Clear Spot. */
  UI.openYardSpot = function (slotId, slotLabel, onSave) {
    const modal = $("yardSpotModal"), title = $("ysTitle"), grid = $("ysGrid"), closeBtn = $("ysClose");
    const S = SD.save, p = S && S.player;
    if (!modal || !grid || !p) return;
    if (title) title.textContent = slotLabel ? `Decorate: ${slotLabel}` : "Decorate Yard Spot";
    ysHint("Buy more inflatables & decorations in Winter Lodge!");
    const catalog = getPorchCatalog();
    const rawYard = (catalog.yard || []).filter((it) => it && it.id !== "none");
    const ownedItems = rawYard.filter((it) => {
      const key = it.key || ("porch:yard:" + it.id);
      const ownsIt = S.owns(key, p) || S.owns("yard:" + it.id, p) || S.owns("porch:yardProp:" + it.id, p);
      if (it.secretReward) return ownsIt;
      return it.price === 0 || ownsIt;
    });
    if (!ownedItems.some((it) => it.id === "pine" || it.id === "minipine" || /mini pine/i.test(it.name || ""))) {
      ownedItems.unshift({ id: "pine", name: "Cozy Mini Pine", icon: "🌲", price: 0, color: 0x24644a, blurb: "A snow-dusted evergreen tree for your yard!" });
    }
    const cur = getYardSpotVal(slotId, p);
    grid.innerHTML = "";
    const options = [{ id: "none", name: "Clear Spot", icon: "❄️", color: 0xdbe9f8, blurb: "Leave this snowy spot open." }].concat(ownedItems);
    options.forEach((it) => {
      const isCur = it.id === "none" ? (!cur || cur === "none") : cur === it.id;
      const card = document.createElement("button");
      card.type = "button";
      card.className = "shop-card shop-card-btn" + (isCur ? " st-on" : "");
      const pic = `<span class="shop-em" aria-hidden="true">${esc(it.icon || "🌲")}</span>`;
      const achBadge = it.secretReward ? `<span class="shop-tag ach">🏆 Achievement Unlock!</span>` : "";
      const badge = isCur ? `${achBadge}<span class="shop-tag on">${it.id === "none" ? "Empty ✓" : "Placed ✓"}</span>`
        : `${achBadge}<span class="btn white small">${it.id === "none" ? "Clear" : "Place"}</span>`;
      card.innerHTML = `<div class="shop-pic" style="border-color:${U.hex(it.color || 0x8ad4ff)}">${pic}</div>
        <div class="shop-info"><span class="shop-name">${esc(it.name)}</span><span class="shop-blurb">${esc(it.blurb || "")}</span><div class="shop-foot">${badge}</div></div>`;
      card.onclick = () => {
        A.unlock(); A.sfx.tap();
        modal.hidden = true;
        if (!saveYardSpot(slotId, it.id)) return;
        if (typeof onSave === "function") onSave(it.id, slotId);
        UI.toast(it.id === "none" ? "Spot cleared!" : `${it.name} placed!`);
        A.say(it.id === "none" ? "Spot cleared." : `${it.name} placed!`, true);
      };
      grid.appendChild(card);
    });
    const close = () => { A.sfx.tap(); modal.hidden = true; };
    if (closeBtn) closeBtn.onclick = close;
    modal.onclick = (e) => { if (e.target === modal) close(); };
    modal.hidden = false;
    grid.scrollTop = 0;
  };

  /* ---------- Emotes Tab (Timber Lodge Boutique) ---------- */
  const STARTER_EMOTE_INFO = {
    wave: ["👋", "Wave", "Say hi to friends in town!"],
    cheer: ["🙌", "Cheer", "Jump up and celebrate!"],
    clap: ["👏", "Clap", "Applaud a great job!"],
    dance: ["💃", "Dance", "Groove to the winter beat!"],
    thumbsup: ["👍", "Thumbs up", "Give a friendly thumbs up!"],
    hop: ["🐇", "Hop", "Bounce happily in the snow!"],
    snowangel: ["❄️", "Snow angel", "Drop down and make a snow angel!"]
  };
  const BUY_EMOTES = [
    { id: "backflip", name: "Backflip", icon: "🤸", price: 30, blurb: "Flip high into the winter air!" },
    { id: "juggle", name: "Juggle", icon: "🤹", price: 45, blurb: "Juggle snowballs like a pro!" },
    { id: "waddle", name: "Waddle", icon: "🐧", price: 35, blurb: "Do a silly penguin waddle!" },
    { id: "robot", name: "Robot", icon: "🤖", price: 50, blurb: "Beep boop! Mechanical snow dance!" },
    { id: "spin", name: "Super Spin", icon: "🌀", price: 40, blurb: "Twirl around like a snow flurry!" }
  ];
  function emoteCatalog() {
    if (SD.Kid && Array.isArray(SD.Kid.EMOTE_LIST) && SD.Kid.EMOTE_LIST.length) {
      return SD.Kid.EMOTE_LIST.map((e) => {
        const m = STARTER_EMOTE_INFO[e.id];
        const b = BUY_EMOTES.find((x) => x.id === e.id);
        return Object.assign({}, e, {
          icon: e.icon || (m && m[0]) || (b && b.icon) || "😊",
          name: e.name || (m && m[1]) || (b && b.name) || U.cap(e.id),
          blurb: e.blurb || (m && m[2]) || (b && b.blurb) || "Fun winter move!",
          price: Math.max(0, Number(e.price) || 0)
        });
      });
    }
    const buyIds = BUY_EMOTES.map((e) => e.id);
    const starterIds = ["wave", "cheer", "clap", "dance", "thumbsup", "hop", "snowangel"];
    if (SD.Kid && Array.isArray(SD.Kid.EMOTES)) {
      SD.Kid.EMOTES.forEach((id) => { if (!starterIds.includes(id) && !buyIds.includes(id)) starterIds.push(id); });
    }
    const starters = starterIds.map((id) => {
      const m = STARTER_EMOTE_INFO[id];
      return { id, icon: m ? m[0] : "😊", name: m ? m[1] : U.cap(id), price: 0, blurb: m ? m[2] : "Fun winter move!" };
    });
    return starters.concat(BUY_EMOTES);
  }
  function previewEmote(id) {
    if (!C || !C.kid) return;
    const ok = typeof C.kid.emote === "function" && C.kid.emote(id);
    if (!ok && typeof C.kid.react === "function") {
      C.kid.react(id);
      if (typeof C.kid.onEmote === "function") C.kid.onEmote(id, C.kid);
    }
    if (A.sfx && A.sfx.emote) A.sfx.emote(id);
  }
  function renderEmotes(wrap) {
    const p = C.player, S = SD.save, list = emoteCatalog();
    shopHead(wrap, "Tap any emote to <b>try it in the mirror</b>!", p);
    const grid = document.createElement("div"); grid.className = "shop-grid"; wrap.appendChild(grid);
    list.forEach((em) => {
      const key = em.key || ("emote:" + em.id);
      const owned = em.secretReward
        ? !!(S.owns(key, p) || S.owns("emote:" + em.id, p))
        : ((em.price === 0 && !em.shop) || S.owns(key, p));
      if (em.secretReward && !owned) return;
      const poor = !owned && p.coins < em.price;
      const pic = `<span class="shop-em" aria-hidden="true">${esc(em.icon)}</span>`;
      const card = document.createElement("div");
      card.className = "shop-card shop-card-btn" + (owned ? "" : poor ? " st-poor" : "");
      const achBadge = em.secretReward ? `<span class="shop-tag ach">🏆 Achievement Unlock!</span>` : "";
      const foot = owned
        ? `${achBadge}<button class="btn white small" data-go="try">Try it!</button>`
        : !poor ? `${shopPricePill(em.price, p.grade)}<button class="btn green small" data-go="buy">Buy</button>`
        : `${shopPricePill(em.price, p.grade)}${needTagHtml(em.price - p.coins, p.grade)}`;
      card.innerHTML = `<div class="shop-pic">${pic}</div>
        <div class="shop-info"><span class="shop-name">${esc(em.name)}</span><span class="shop-blurb">${esc(em.blurb)}</span><div class="shop-foot">${foot}</div></div>`;
      card.onclick = () => { A.unlock(); previewEmote(em.id); };
      const btn = card.querySelector("[data-go]");
      if (btn) btn.onclick = (e) => {
        e.stopPropagation();
        A.unlock();
        if (btn.dataset.go === "try") { previewEmote(em.id); return; }
        previewEmote(em.id);
        confirmShopBuy({
          name: em.name, price: em.price, p, itemId: key, picHtml: pic,
          onBought() {
            previewEmote(em.id);
            if (SD.Town && SD.Town.refreshEmotes) SD.Town.refreshEmotes();
            UI.toast(`Unlocked ${em.name}!`); A.say(`You unlocked ${em.name}!`, true);
          }
        });
      };
      grid.appendChild(card);
    });
  }

  function typeKey(L) {
    A.unlock(); A.sfx.tap();
    if (L === "Erase") C.draft.name = C.draft.name.slice(0, -1);
    else if (C.draft.name.length < 12) C.draft.name += C.draft.name.length ? L.toLowerCase() : L;
    renderPage();
  }
  $("createGo").onclick = () => {
    if (!C) return;
    const i = C.tabs.indexOf(C.tab);
    if (C.tab === "name" && !C.draft.name.trim()) { A.sfx.pop(); pickName(); renderPage(); return; }   // a child who cannot type gets a name, sees and hears it, and taps once more
    if (!C.editing && i < C.tabs.length - 1) { A.sfx.tap(); C.tab = C.tabs[i + 1]; renderPage(); A.say(PAGES[C.tab].say); return; }
    if (!C.draft.name.trim()) { C.tab = "name"; renderPage(); A.sfx.wrong(); UI.toast("Type your name first!"); return; }
    A.sfx.right(); const d = C.draft, done = C.onDone; UI.closeCreator(); done(d);
  };
  $("createBack").onclick = () => {
    if (!C) return; A.sfx.tap();
    const i = C.tabs.indexOf(C.tab);
    if (!C.editing && i > 0) { C.tab = C.tabs[i - 1]; renderPage(); return; }
    const cancel = C.onCancel; UI.closeCreator(); cancel();
  };

  /* ---------- Grade & subject (creator step, yard pill picker, teacher table) ---------- */
  const ORD = ["", "1st", "2nd", "3rd", "4th", "5th"], ORD_SAY = ["", "First", "Second", "Third", "Fourth", "Fifth"];
  const SUBJ = { math: ["🔢", "Math", "Numbers", "Math"], ela: ["📖", "Reading", "Words", "Reading"], both: ["⭐", "Both", "Math + Reading", "Both, math and reading"] };
  UI.SUBJ = SUBJ;
  /** Big buttons in box: kind "grade" (1-5) or "subject" (math/ela/both). onPick(value) after a tap (read aloud). */
  UI.gsButtons = function (box, kind, value, onPick) {
    box.className = "gs-row gs-" + kind; box.innerHTML = "";
    const list = kind === "grade" ? [1, 2, 3, 4, 5] : ["math", "ela", "both"];
    list.forEach((v) => {
      const b = document.createElement("button"); b.className = "gs-btn"; b.setAttribute("aria-pressed", String(v === value));
      if (kind === "grade") { b.innerHTML = `<span class="gs-big">${v}</span><span class="gs-sub">${ORD[v]} grade</span>`; b.setAttribute("aria-label", `${ORD[v]} grade`); }
      else b.innerHTML = `<span class="gs-em" aria-hidden="true">${SUBJ[v][0]}</span><span><span class="gs-name">${SUBJ[v][1]}</span><span class="gs-sub">${SUBJ[v][2]}</span></span>`;
      b.onclick = () => { A.sfx.tap(); A.say(kind === "grade" ? `${ORD_SAY[v]} grade` : SUBJ[v][3]); onPick(v); };
      box.appendChild(b);
    });
  };
  /** Short label like "Grade 3 · Both". */
  UI.gsLabel = (p) => `Grade ${p.grade} · ${SUBJ[p.subject] ? SUBJ[p.subject][1] : "Both"}`;
  /** Show the grade/subject pill on the yard HUD for player p (null hides it). Hidden when the teacher locked it. */
  UI.setGradePill = function (p) {
    const pill = $("gsPill"); $("gsPicker").hidden = true;
    if (!p || p.lockedByTeacher) { pill.hidden = true; pill._p = null; return; }
    pill._p = p; pill.hidden = false;
    pill.innerHTML = `<span class="gs-em" aria-hidden="true">${SUBJ[p.subject][0]}</span>${esc(UI.gsLabel(p))}`;
    pill.setAttribute("aria-label", `${UI.gsLabel(p)}. Tap to change.`);
  };
  function renderPicker() {
    const p = $("gsPill")._p; if (!p) return;
    const pick = (k) => (v) => { SD.save.updatePlayer(p, { [k]: v }); UI.setGradePill(p); UI.setCoins(p.coins); $("gsPicker").hidden = false; renderPicker(); if (UI.onGradeChanged) UI.onGradeChanged(p); };
    UI.gsButtons($("gsGrades"), "grade", p.grade, pick("grade"));
    UI.gsButtons($("gsSubjects"), "subject", p.subject, pick("subject"));
  }
  $("gsPill").onclick = async () => {
    const pk = $("gsPicker"); if (!$("gsPill")._p) return; A.unlock(); A.sfx.tap();
    closeMixer();
    if (!pk.hidden) { pk.hidden = true; return; }
    if (!(await UI.askPin()) || !$("gsPill")._p) return;   // grade and subject are the teacher's call (PIN)
    renderPicker(); pk.hidden = false; A.say("Pick your grade, and what you want to practice.");
  };
  $("gsDone").onclick = () => { A.sfx.tap(); $("gsPicker").hidden = true; };

  /* ---------- Results ---------- */
  const STAR = '<svg viewBox="0 0 48 48" aria-hidden="true"><path class="st-fill st-edge" d="M24 3l6.2 13 14.3 1.8-10.5 9.9 2.7 14.1L24 34.9l-12.700 6.900 2.700-14.100L3.500 17.800 17.800 16z" stroke-width="3.2" stroke-linejoin="round"/><path class="st-shine" d="M16.500 20.500c1.800-4 5-6.200 9-6.400" fill="none" stroke="#fff6c9" stroke-width="3" stroke-linecap="round"/></svg>';
  const STAR_NOTES = [523, 659, 784, 1047, 1319];
  let resT = null;
  /**
   * r = { title, lines:[text], coins, stars, maxStars? } . Resolves when the player taps the button.
   *   coins: the number on the coin chip (it counts up). This screen only shows it; it never adds coins.
   *   stars: 1..maxStars gold stars (default maxStars = 3; supports up to 5). 0 / missing = no star row.
   */
  UI.showResults = function (r) {
    return new Promise((res) => {
      const calm = SD.E && SD.E.reduceMotion, coins = Math.max(0, Math.round(+r.coins || 0));
      const maxStars = Math.max(1, Math.min(5, Math.round(+r.maxStars || 3)));
      const stars = Math.max(0, Math.min(maxStars, Math.round(+r.stars || 0)));
      // the coin chip says how many coins: a "Coins earned: 12" line would only repeat it
      const lines = (r.lines || []).filter((l) => !(coins && /^coins earned\b/i.test(String(l))));
      $("resHead").textContent = r.title || "Nice playing!";
      $("resLines").innerHTML = lines.map((l) => `<p>${esc(l)}</p>`).join("");
      const S = $("resStars"); S.innerHTML = "";
      if (stars) {
        const order3 = [1, 0, 2];
        for (let i = 0; i < maxStars; i++) {
          const rank = maxStars === 3 ? order3.indexOf(i) : i;
          const on = rank < stars;
          S.insertAdjacentHTML("beforeend", `<span class="res-star${on ? " on" : ""}" style="--i:${rank}">${STAR}</span>`);
        }
        S.setAttribute("role", "img");
        S.setAttribute("aria-label", `${stars} of ${maxStars} stars`);
      } else {
        S.removeAttribute("role");
        S.removeAttribute("aria-label");
      }
      $("results").classList.toggle("has-stars", !!stars);
      $("results").classList.toggle("has-5-stars", !!(stars && maxStars === 5));
      const C = $("resCoins"); clearInterval(resT); C.classList.remove("done");
      const money = curIsMoney(), dispTotal = Cur() ? Cur().displayValue(coins) : coins;
      const word = (n) => (n === 1 ? "coin" : "coins");
      C.classList.toggle("is-money", money);
      if (!coins) C.innerHTML = "";
      else {
        const iconHtml = money ? "" : '<span class="coin" aria-hidden="true"></span>';
        const unitHtml = money ? "" : `&nbsp;${word(dispTotal)}`;
        const startText = calm ? esc(curDelta(coins)) : (money ? "$0.00" : "+0");
        C.innerHTML = `${iconHtml}<span id="resCoinNum">${startText}</span>${unitHtml}`;
        if (calm) C.classList.add("done");
        else {
          // count up after the stars have popped in
          const t0 = performance.now() + 450 + stars * 280, dur = Math.min(1400, 300 + coins * 55), num = $("resCoinNum");
          if (money) {
            const centsTotal = Math.round(dispTotal * 100);
            let lastCents = 0, ticks = 0;
            resT = setInterval(() => {
              const k = Math.max(0, Math.min(1, (performance.now() - t0) / dur));
              const c = Math.round(centsTotal * (1 - Math.pow(1 - k, 2)));
              if (c !== lastCents) {
                lastCents = c;
                const d = Math.floor(c / 100), r2 = String(c % 100).padStart(2, "0");
                const dStr = String(d).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
                num.textContent = (c > 0 ? "+$" : "$") + dStr + "." + r2;
                if (++ticks % 2 || c === centsTotal) A.sfx.tap();
              }
              if (k >= 1) { clearInterval(resT); num.textContent = curDelta(coins); C.classList.add("done"); A.sfx.coin(); }
            }, 40);
          } else {
            const target = Math.round(dispTotal);
            let last = 0, ticks = 0;
            resT = setInterval(() => {
              const k = Math.max(0, Math.min(1, (performance.now() - t0) / dur));
              const n = Math.round(target * (1 - Math.pow(1 - k, 2)));
              if (n !== last) {
                last = n;
                num.textContent = "+" + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
                if (++ticks % 2 || n === target) A.sfx.tap();
              }
              if (k >= 1) { clearInterval(resT); num.textContent = curDelta(coins); C.classList.add("done"); A.sfx.coin(); }
            }, 40);
          }
        }
      }
      if (stars && !calm) {
        for (let i = 0; i < stars; i++) {
          setTimeout(() => {
            if ($("results").hidden) return;
            if (A.live && A.live() && A.tone) {
              const f = STAR_NOTES[i] || 1319;
              A.tone("sine", f, f * 1.02, 0.24, 0.065, 0);
              A.tone("triangle", f * 2, f * 2, 0.16, 0.025, 0.02);
            } else if (A.sfx && A.sfx.tap) {
              A.sfx.tap();
            }
          }, 260 + i * 280);
        }
      }
      $("results").hidden = false;
      A.say([r.title || "", stars ? `${stars} ${stars === 1 ? "star" : "stars"}` : ""].concat(lines, coins ? [curSay(coins)] : []).filter(Boolean).join(". "));
      $("resGo").onclick = () => { A.sfx.tap(); clearInterval(resT); $("results").hidden = true; res(); };
    });
  };

  /* ---------- Goals & Secret Rewards Modal (#goalsModal + #goalsBtn) ---------- */
  UI.updateGoalsBadge = function (player) {
    const badge = $("goalsBadge");
    if (!badge) return 0;
    const p = player || (SD.save && SD.save.player);
    let count = 0;
    if (p && SD.Ach) {
      if (typeof SD.Ach.unseenCount === "function") count = Number(SD.Ach.unseenCount(p)) || 0;
      else if (typeof SD.Ach.getUnseenCount === "function") count = Number(SD.Ach.getUnseenCount(p)) || 0;
      else if (typeof SD.Ach.badgeCount === "function") count = Number(SD.Ach.badgeCount(p)) || 0;
      else if (p.achievements && Array.isArray(p.achievements.unseen)) count = p.achievements.unseen.length;
    }
    badge.hidden = count <= 0;
    badge.textContent = count > 9 ? "9+" : count > 0 ? String(count) : "";
    const btn = $("goalsBtn");
    if (btn) btn.setAttribute("aria-label", count > 0 ? `Goals and achievements (${count} new)` : "Goals and achievements");
    return count;
  };
  function achRewardMeta(reward) {
    if (!reward) return null;
    const key = String(reward.key || reward.itemId || "");
    let kind = reward.kind || reward.type || "";
    let id = reward.id || "";
    if ((!kind || !id) && key.includes(":")) {
      const parts = key.split(":");
      if (parts[0] === "porch" && parts.length >= 3) {
        kind = parts[1] === "yard" || parts[1] === "yardProp" ? "yard" : "porch:" + parts[1];
        id = parts.slice(2).join(":");
      } else {
        kind = parts[0];
        id = parts.slice(1).join(":");
      }
    }
    const actionLabel = kind === "emote" ? "Try Emote!"
      : (kind === "yard" || kind === "yardProp" || kind.indexOf("porch") === 0) ? "Place"
      : "Wear";
    return { key, kind, id, actionLabel };
  }
  function applySecretReward(reward, p, closeModal) {
    if (!reward || !p) return;
    const S = SD.save, meta = achRewardMeta(reward);
    if (!meta) return;
    if (SD.Ach && typeof SD.Ach.applyReward === "function") {
      try { if (SD.Ach.applyReward(reward, p)) { if (meta.kind === "emote" && closeModal) closeModal(); return; } } catch (e) {}
    }
    const k = meta.kind, id = meta.id;
    const activeKid = (SD.App && SD.App.kid) || null;
    if (k === "hat" || k === "jacket" || k === "pack" || k === "backpack" || k === "suit") {
      const slot = k === "jacket" ? "jacketStyle" : (k === "pack" ? "backpack" : k);
      p.look = SD.Kid ? SD.Kid.normLook(Object.assign({}, p.look, { [slot]: id })) : Object.assign({}, p.look, { [slot]: id });
      p.updatedAt = Date.now();
      if (S && S.persist) S.persist();
      if (activeKid && typeof activeKid.setLook === "function") {
        activeKid.setLook(p.look);
        if (activeKid.react) activeKid.react(slot === "hat" ? "hop" : "spin");
      }
      UI.setPlayerChip(p);
      if (A.sfx && A.sfx.sparkle) A.sfx.sparkle();
      UI.toast(`Equipped ${reward.name || reward.title || id}!`);
      A.say(`${reward.name || reward.title || id} equipped!`, true);
    } else if (k === "emote") {
      if (closeModal) closeModal();
      if (SD.Town && SD.Town.refreshEmotes) SD.Town.refreshEmotes(p);
      if (SD.Town && typeof SD.Town.emote === "function") SD.Town.emote(id);
      else if (activeKid && typeof activeKid.emote === "function") activeKid.emote(id);
      if (A.sfx && A.sfx.emote) A.sfx.emote(id);
      UI.toast(`${reward.name || reward.title || id}!`);
    } else if (k === "yard" || k === "yardProp") {
      const it = { id, name: reward.name || reward.title || id };
      if (isYardItemEquipped(id, p)) UI.toast(`${it.name} is in your yard already!`);
      else placeYardItem(it, p);
    } else if (k.indexOf("porch:") === 0) {
      const cat = k.slice(6);
      if (S && S.setPorch) S.setPorch({ [cat]: id });
      if (SD.Town && SD.Town.refreshPorch) SD.Town.refreshPorch(p);
      if (A.sfx && A.sfx.sparkle) A.sfx.sparkle();
      UI.toast(`${reward.name || reward.title || id} placed on your porch!`);
      A.say(`${reward.name || reward.title || id} placed on your porch!`, true);
    } else if (k === "ride" && S && S.equipRide) {
      S.equipRide(id);
      if (SD.Town && SD.Town.setRide) SD.Town.setRide(id);
      if (A.sfx && A.sfx.sparkle) A.sfx.sparkle();
      UI.toast(`Riding ${reward.name || reward.title || id}!`);
    } else if (k === "trail" && S && S.equipItem) {
      S.equipItem("trail", id);
      if (A.sfx && A.sfx.sparkle) A.sfx.sparkle();
      UI.toast(`Equipped ${reward.name || reward.title || id}!`);
    } else if (k === "pet" && S && S.equipItem) {
      S.equipItem("pet", id);
      if (SD.Town && SD.Town.refreshPet) SD.Town.refreshPet(p);
      if (A.sfx && A.sfx.pet) A.sfx.pet(id);
      UI.toast(`${reward.name || reward.title || id} is following you!`);
    }
  }
  UI.openGoals = function (player) {
    const modal = $("goalsModal"), body = $("goalsBody"), summary = $("goalsSummary");
    const p = player || (SD.save && SD.save.player);
    if (!modal || !body) return;
    const Ach = SD.Ach || null;
    const grade = (p && p.grade) || 3;
    const wasPaused = SD.E ? !!SD.E.paused : false;
    if (SD.E) SD.E.paused = true;

    const unseenSet = new Set();
    if (p && p.achievements && Array.isArray(p.achievements.unseen)) {
      p.achievements.unseen.forEach((id) => unseenSet.add(id));
    }
    if (Ach && typeof Ach.unseenIds === "function" && p) {
      try { (Ach.unseenIds(p) || []).forEach((id) => unseenSet.add(id)); } catch (e) {}
    }

    let groups = [];
    if (Ach) {
      if (typeof Ach.getGroups === "function") groups = Ach.getGroups(p) || [];
      else if (Array.isArray(Ach.GROUPS)) groups = Ach.GROUPS;
      else if (Array.isArray(Ach.groups)) groups = Ach.groups;
      else if (Array.isArray(Ach.LIST)) {
        const byG = new Map();
        Ach.LIST.forEach((a) => {
          const gid = a.group || "goals";
          if (!byG.has(gid)) byG.set(gid, { id: gid, title: a.groupTitle || U.cap(gid), icon: a.groupIcon || "🏆", items: [] });
          byG.get(gid).items.push(a);
        });
        groups = Array.from(byG.values());
      }
    }

    if (Ach && typeof Ach.markSeen === "function" && p) {
      try { Ach.markSeen(p); } catch (e) {}
    } else if (p && p.achievements && Array.isArray(p.achievements.unseen)) {
      p.achievements.unseen = [];
      if (SD.save && SD.save.persist) SD.save.persist();
    }
    UI.updateGoalsBadge(p);

    const closeModal = () => {
      A.sfx.tap();
      modal.hidden = true;
      if (SD.E) SD.E.paused = wasPaused;
    };
    if ($("goalsClose")) $("goalsClose").onclick = closeModal;
    if ($("goalsDone")) $("goalsDone").onclick = closeModal;
    modal.onclick = (e) => { if (e.target === modal) closeModal(); };

    body.innerHTML = "";
    if (!groups.length) {
      if (summary) summary.innerHTML = `<span class="goals-summary-text">Play mini-games and explore Snow Day Village to unlock goals!</span>`;
      body.innerHTML = `<p class="c-note">Goals and secret rewards are loading — check back after playing a round!</p>`;
      modal.hidden = false;
      return;
    }

    let totalGoals = 0, totalDone = 0, secretsDone = 0;
    const grid = document.createElement("div");
    grid.className = "goals-grid";

    groups.forEach((grp) => {
      const items = grp.items || grp.goals || grp.achievements || (Ach && Array.isArray(Ach.LIST) ? Ach.LIST.filter((a) => a.group === grp.id) : []);
      const secret = grp.secretReward || grp.reward || grp.secret || null;
      let doneInGroup = 0;
      const itemCards = [];

      items.forEach((ach) => {
        totalGoals++;
        const unlocked = Ach && typeof Ach.isUnlocked === "function"
          ? !!Ach.isUnlocked(ach.id, p)
          : !!(p && p.achievements && ((p.achievements.unlocked && p.achievements.unlocked[ach.id]) || (Array.isArray(p.achievements) && p.achievements.includes(ach.id))));
        if (unlocked) { doneInGroup++; totalDone++; }
        const isNew = unlocked && (unseenSet.has(ach.id) || (Ach && typeof Ach.isUnseen === "function" && Ach.isUnseen(ach.id, p)));
        let progCur = 0, progTarget = Number(ach.target || ach.goal || 1) || 1;
        if (Ach && typeof Ach.progress === "function") {
          const pr = Ach.progress(ach, p);
          if (typeof pr === "number") progCur = pr;
          else if (pr && typeof pr === "object") {
            progCur = Number(pr.cur != null ? pr.cur : pr.value || 0);
            if (pr.target || pr.max) progTarget = Number(pr.target || pr.max);
          }
        } else if (p && p.achievements && p.achievements.progress && p.achievements.progress[ach.id] != null) {
          progCur = Number(p.achievements.progress[ach.id]) || 0;
        }
        progCur = unlocked ? progTarget : Math.max(0, Math.min(progTarget, Math.floor(progCur)));

        const text = Ach && typeof Ach.goalText === "function"
          ? Ach.goalText(ach, grade)
          : (grade <= 2 && ach.shortDesc ? ach.shortDesc : (ach.desc || ach.text || ""));
        const punnyBadge = ach.badge || ach.pun || "";
        const pillText = unlocked ? (punnyBadge ? `✓ ${punnyBadge}` : "✓ Unlocked") : `${progCur} / ${progTarget}`;

        itemCards.push({ ach, unlocked, isNew, text, pillText });
      });

      const targetCount = items.length || 4;
      const secretKey = secret && (secret.key || secret.itemId);
      const ownsSecret = !!(secretKey && SD.save && SD.save.owns && SD.save.owns(secretKey, p));
      const groupComplete = (doneInGroup >= targetCount && targetCount > 0) || ownsSecret;
      if (groupComplete && secret) secretsDone++;

      const gEl = document.createElement("section");
      gEl.className = "goal-group" + (groupComplete ? " is-complete" : "");
      const pctW = Math.round(100 * Math.min(1, doneInGroup / Math.max(1, targetCount)));
      gEl.innerHTML = [
        `<div class="goal-group-head">`,
        `  <span class="goal-group-ic" aria-hidden="true">${esc(grp.icon || "🏆")}</span>`,
        `  <div class="goal-group-title">`,
        `    <h3>${esc(grp.title || grp.name || "Goals")}</h3>`,
        `    ${grp.subtitle || grp.desc ? `<div class="goal-group-sub">${esc(grp.subtitle || grp.desc)}</div>` : ""}`,
        `  </div>`,
        `</div>`,
        `<div class="goal-prog">`,
        `  <div class="goal-prog-bar" aria-hidden="true"><span class="goal-prog-fill" style="width:${pctW}%"></span></div>`,
        `  <span class="goal-prog-num">${doneInGroup} / ${targetCount}</span>`,
        `</div>`,
        `<div class="goal-list"></div>`
      ].join("\n");

      const listEl = gEl.querySelector(".goal-list");
      itemCards.forEach(({ ach, unlocked, isNew, text, pillText }) => {
        const row = document.createElement("div");
        row.className = "goal-item" + (unlocked ? " is-done" : "") + (isNew ? " is-new" : "");
        row.innerHTML = [
          `<span class="goal-ic" aria-hidden="true">${esc(ach.icon || (unlocked ? "⭐" : "🎯"))}</span>`,
          `<div class="goal-info">`,
          `  <span class="goal-name">${esc(ach.title || ach.name || ach.id)}</span>`,
          text ? `  <span class="goal-desc">${esc(text)}</span>` : "",
          `</div>`,
          `<span class="goal-pill${unlocked ? " is-done" : ""}${isNew ? " is-new" : ""}">${isNew ? "✨ " : ""}${esc(pillText)}</span>`
        ].join("\n");
        listEl.appendChild(row);
      });

      if (secret) {
        const secBox = document.createElement("div");
        if (groupComplete) {
          const meta = achRewardMeta(secret);
          secBox.className = "goal-secret is-unlocked";
          secBox.innerHTML = [
            `<div class="goal-secret-ic" aria-hidden="true">${esc(secret.icon || "🎁")}</div>`,
            `<div class="goal-secret-info">`,
            `  <div class="goal-secret-title">🏆 Secret Unlocked: ${esc(secret.name || secret.title || "Mystery Reward")}</div>`,
            secret.blurb || secret.desc ? `  <div class="goal-secret-blurb">${esc(secret.blurb || secret.desc)}</div>` : "",
            `</div>`,
            `<button type="button" class="btn green small" data-reward-go="1">${esc(meta ? meta.actionLabel : "Equip")}</button>`
          ].join("\n");
          const rBtn = secBox.querySelector("[data-reward-go]");
          if (rBtn) rBtn.onclick = () => { A.unlock(); A.sfx.tap(); applySecretReward(secret, p, closeModal); };
        } else {
          secBox.className = "goal-secret is-locked";
          secBox.innerHTML = [
            `<div class="goal-secret-ic" aria-hidden="true">🔒</div>`,
            `<div class="goal-secret-info">`,
            `  <div class="goal-secret-title">🔒 Secret Mystery Reward</div>`,
            `  <div class="goal-secret-blurb">Complete all ${targetCount} goals to reveal!</div>`,
            `</div>`
          ].join("\n");
        }
        gEl.appendChild(secBox);
      }
      grid.appendChild(gEl);
    });

    if (summary) {
      summary.innerHTML = [
        `<span class="goals-summary-text">${esc(p ? p.name : "Player")}: ${totalDone} of ${totalGoals} Goals Unlocked</span>`,
        `<div class="goals-summary-pills">`,
        `  <span class="goal-pill is-done">🏆 Secret Rewards: ${secretsDone} / ${groups.length}</span>`,
        `</div>`
      ].join("\n");
    }
    body.appendChild(grid);
    body.scrollTop = 0;
    modal.hidden = false;
    A.say(`You have unlocked ${totalDone} of ${totalGoals} goals, and ${secretsDone} secret rewards.`);
  };
  if ($("goalsBtn")) {
    $("goalsBtn").onclick = () => {
      A.unlock(); A.sfx.tap();
      const ew = $("emoteWheel"); if (ew) ew.hidden = true;
      const lew = $("lodgeEmoteWheel"); if (lew) lew.hidden = true;
      const rw = $("rideWheel"); if (rw) rw.hidden = true;
      UI.openGoals();
    };
  }

  /* ---------- Teacher settings ---------- */
  (function hold() {
    const b = $("teacherBtn"); let t = null;
    const start = (e) => { e.preventDefault(); b.classList.add("holding"); t = setTimeout(() => { b.classList.remove("holding"); UI.openSettings(); }, 1400); };
    const stop = () => { b.classList.remove("holding"); clearTimeout(t); };
    b.addEventListener("pointerdown", start); ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => b.addEventListener(ev, stop));
    b.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); UI.openSettings(); } });
  })();
  UI.openSettings = async function () {
    A.unlock(); A.sfx.tap(); closeMixer();
    if (!(await UI.askPin())) return;
    renderSettings(); $("settings").hidden = false; $("settingsScroll").scrollTop = 0;
  };
  function optRow(id, opts, isOn, toggle) {
    const R = $(id); R.innerHTML = "";
    opts.forEach(([k, label]) => { const b = document.createElement("button"); b.className = "opt"; b.textContent = label; b.setAttribute("aria-pressed", String(!!isOn(k))); b.onclick = () => { if (toggle(k) !== false) { SD.save.persist(); renderSettings(); } }; R.appendChild(b); });
  }
  const pct = (a) => (a && a[1] ? `${Math.round(a[0] / a[1] * 100)}% (${a[0]}/${a[1]})` : "–");
  const SUBJ_NAMES = { math: "Math", ela: "Reading (ELA)" };
  let skillGrade = 3, skillMsg = null; const openRows = new Set();
  function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function smallBtn(label, fn) { const b = el("button", "opt small", esc(label)); b.onclick = () => { A.sfx.tap(); fn(); SD.save.persist(); renderSettings(); }; return b; }

  /** Skills: grade tabs, then Math and Reading, each grouped by the skill's group. */
  function renderSkills() {
    const S = SD.save.settings, real = SD.Q.realSkills(), all = real.length ? real : SD.Q.skills;
    const tabs = $("skillTabs"); tabs.innerHTML = "";
    [1, 2, 3, 4, 5].forEach((g) => {
      const n = all.filter((s) => s.grades.includes(g)), on = n.filter(SD.Q.isOn).length;
      const b = el("button", "opt", `Grade ${g} <small>${on}/${n.length}</small>`); b.setAttribute("aria-pressed", String(g === skillGrade));
      b.onclick = () => { A.sfx.tap(); skillGrade = g; renderSkills(); }; tabs.appendChild(b);
    });
    const box = $("skillBox"); box.innerHTML = "";
    const inGrade = all.filter((s) => s.grades.includes(skillGrade));
    /* One skill per subject always stays on (any grade): with none, students would have no questions at all.
       A refused change leaves every switch alone and shows skillMsg next to the button that was pressed. */
    const setAll = (list, v, at) => {
      if (!v) {
        const subj = ["math", "ela"].find((k) => list.some((s) => s.subject === k && SD.Q.isOn(s)) && !all.some((s) => s.subject === k && SD.Q.isOn(s) && !list.includes(s)));
        if (subj) {
          const other = subj === "math" ? "Reading" : "Math";
          skillMsg = { at, text: `Nothing changed. At least one ${SUBJ_NAMES[subj]} skill has to stay on, so turn another one on first. Want only ${other} questions? Set each player’s Subject to ${other} in the Players table, lower on this page.` };
          return;
        }
      }
      list.forEach((s) => { if (v) delete S.skills[s.id]; else S.skills[s.id] = false; });
    };
    const msg = skillMsg; skillMsg = null;
    const note = (parent, at) => { if (msg && msg.at === at) { const n = el("p", "sk-warn", esc(msg.text)); n.setAttribute("role", "alert"); parent.appendChild(n); } };
    const top = el("div", "sk-bar"); top.appendChild(el("span", "sk-note", `Grade ${skillGrade}: ${inGrade.length} skills`));
    top.appendChild(smallBtn(`All on (grade ${skillGrade})`, () => setAll(inGrade, true)));
    top.appendChild(smallBtn(`All off (grade ${skillGrade})`, () => setAll(inGrade, false, "top")));
    box.appendChild(top); note(box, "top");
    if (!real.length) box.appendChild(el("p", "sk-note", "The full skill bank isn’t installed yet, so players get simple practice questions."));
    ["math", "ela"].forEach((subj) => {
      const list = inGrade.filter((s) => s.subject === subj); if (!list.length) return;
      const sec = el("div", "sk-subject"), head = el("div", "sk-head");
      head.appendChild(el("h4", null, `${SUBJ_NAMES[subj]} <small>${list.filter(SD.Q.isOn).length}/${list.length} on</small>`));
      head.appendChild(smallBtn("All on", () => setAll(list, true))); head.appendChild(smallBtn("All off", () => setAll(list, false, subj)));
      sec.appendChild(head); note(sec, subj);
      if (!all.some((s) => s.subject === subj && SD.Q.isOn(s))) sec.appendChild(el("p", "sk-warn", `Every ${SUBJ_NAMES[subj]} skill is off in every grade, so no ${SUBJ_NAMES[subj]} questions are asked. Turn at least one on.`));
      else if (!list.some(SD.Q.isOn)) {
        // what Q.pool does: this grade's skills in the player's subjects, else the nearest grade's
        const other = subj === "math" ? "ela" : "math", otherOn = inGrade.some((s) => s.subject === other && SD.Q.isOn(s));
        sec.appendChild(el("p", "sk-warn", `No ${SUBJ_NAMES[subj]} skills are on for grade ${skillGrade}. Grade ${skillGrade} players with Subject set to ${SUBJ[subj][1]} get the nearest grade’s ${SUBJ_NAMES[subj]} skills. Players set to Both get ${otherOn ? `only ${SUBJ_NAMES[other]} questions` : "the nearest grade’s skills in either subject"}.`));
      }
      const groups = []; list.forEach((s) => { if (!groups.includes(s.group)) groups.push(s.group); });
      groups.forEach((gname) => {
        sec.appendChild(el("div", "sk-group", esc(gname)));
        const R = el("div", "opt-row"); sec.appendChild(R);
        const near = [];   // codes that are only the closest one: starred, with the reason under the row
        list.filter((s) => s.group === gname).forEach((s) => {
          const st = SD.Remediation.standardFor(s.id, skillGrade, s.standard);
          if (st.note) near.push(`* ${s.name}: ${st.code} is the closest match only (${st.note}).`);
          const b = el("button", "opt sk-opt", `${esc(s.name)}${st.label ? ` <small>${esc(st.label)}${st.note ? "*" : ""}</small>` : ""}${s.grades.length > 1 ? ` <small>gr ${s.grades.join(",")}</small>` : ""}`);
          b.setAttribute("aria-pressed", String(SD.Q.isOn(s)));
          b.onclick = () => { A.sfx.tap(); setAll([s], !SD.Q.isOn(s), subj + "/" + gname); SD.save.persist(); renderSkills(); };
          R.appendChild(b);
        });
        near.forEach((t) => sec.appendChild(el("p", "sk-note", esc(t))));
        note(sec, subj + "/" + gname);
      });
      box.appendChild(sec);
    });
  }

  function renderVoices() {
    const S = SD.save.settings, sel = $("voiceSel"), list = A.voices();
    if (!sel) return;
    sel.innerHTML = "";
    const add = (v, label) => { const o = document.createElement("option"); o.value = v; o.textContent = label; sel.appendChild(o); };
    add("", list[0] ? `Auto (best: ${list[0].name})` : "Auto (best voice)");
    list.forEach((v) => add(v.name, v.name));
    const pick = A.voicePick();   // an old save's removed built-in voice reads as "" (Auto)
    if (pick && !list.some((v) => v.name === pick)) {
      add(pick, pick + " (not on this computer)");
    }
    sel.value = pick || "";
  }
  A.onVoices(() => { if (!$("settings").hidden) renderVoices(); });
  $("voiceSel").onchange = (e) => { SD.save.settings.voiceName = e.target.value; SD.save.persist(); syncVoicePicker(); A.say("Hi! I will read the questions to you.", true); };
  $("voiceTest").onclick = () => { A.unlock(); A.say("Hi! I will read the questions to you. What is 6 times 7?", true); };

  const ACCESS_OPTIONS = [
    { key: "blind", label: "Audio Village / Blind Assist", desc: "Opens the spoken Audio Village menu with keyboard 1–9, voice, and switch scanning." },
    { key: "voice", label: "Voice Answers", desc: "Speak answers aloud with the microphone during questions and menus." },
    { key: "dyslexia", label: "Dyslexia-Friendly Reading", desc: "Extra spacing, calm reading tint, and clear font support." },
    { key: "largePrint", label: "Large Print", desc: "Larger text and buttons across cards and menus." },
    { key: "highContrast", label: "High Contrast", desc: "Stronger outlines and higher text contrast." },
    { key: "colorblind", label: "Colorblind Symbols", desc: "Adds clear symbols alongside color indicators." },
    { key: "switchScan", label: "1-Switch Auto-Scan", desc: "Highlights buttons in turn; press Space or Enter to select." },
    { key: "untimed", label: "Untimed / Extra Time", desc: "Removes or relaxes timers during questions and activities." },
    { key: "sensoryCalm", label: "Sensory Calm", desc: "Softer sound effects, gentle motion, and calmer visuals." },
    { key: "captions", label: "Visual Sound Cues", desc: "Shows on-screen icons and text captions for key sound effects." },
    { key: "hundredsChart", label: "💯 Hundreds Chart (1–100)", desc: "Allow popup 100s number grid during math questions." },
    { key: "multTable", label: "✖️ Multiplication Table (1–12)", desc: "Allow popup 1–12×12 times table during math questions." }
  ];
  function getAccessOptions() {
    if (SD.Access && Array.isArray(SD.Access.OPTIONS) && SD.Access.OPTIONS.length) {
      return SD.Access.OPTIONS.map((o) => ({
        key: o.id || o.key,
        label: (o.icon ? o.icon + " " : "") + (o.name || o.label || o.id),
        desc: o.desc || ""
      }));
    }
    return ACCESS_OPTIONS;
  }
  const ACCESS_PRESETS = [
    { label: "🔊 Audio/Blind + Voice", patch: { blind: true, voice: true, untimed: true } },
    { label: "📖 Dyslexia", patch: { dyslexia: true } },
    { label: "🔍 Low Vision", patch: { largePrint: "large", highContrast: true } },
    { label: "🕹️ Motor / Switch", patch: { switchScan: 2500, untimed: true } },
    { label: "🌿 Sensory Calm", patch: { sensoryCalm: true } },
    { label: "💬 Deaf / Visual Cues", patch: { captions: true } },
    { label: "↺ Reset All", patch: { blind: false, voice: false, dyslexia: false, largePrint: "normal", highContrast: false, colorblind: false, switchScan: 0, untimed: false, sensoryCalm: false, captions: false, hundredsChart: false, multTable: false } }
  ];
  const LARGE_CYCLE = ["normal", "large", "xlarge"];
  const SCAN_CYCLE = [0, 2500, 1500, 4000];
  function accIsOn(acc, key) {
    if (!acc) return false;
    if (key === "largePrint") return !!(acc.largePrint && acc.largePrint !== "normal");
    if (key === "switchScan") return Number(acc.switchScan) > 0;
    return !!acc[key];
  }
  function accPillText(acc, key) {
    if (key === "largePrint") return acc.largePrint === "xlarge" ? "X-Large" : (acc.largePrint === "large" ? "Large" : "Normal");
    if (key === "switchScan") return Number(acc.switchScan) > 0 ? `${(Number(acc.switchScan) / 1000).toFixed(1).replace(/\.0$/, "")}s` : "Off";
    return acc && acc[key] ? "On" : "Off";
  }
  function savePlayerAccess(p, patch) {
    if (SD.save && typeof SD.save.updateAccess === "function") {
      SD.save.updateAccess(p, patch);
      if (patch && p && p.access) {
        let extra = false;
        ["hundredsChart", "multTable"].forEach((k) => {
          if (patch[k] !== undefined && p.access[k] !== !!patch[k]) { p.access[k] = !!patch[k]; extra = true; }
        });
        if (extra) {
          if (SD.save.persist) SD.save.persist();
          if (p === SD.save.player && SD.Access && SD.Access.apply) SD.Access.apply(p);
        }
      }
    } else {
      p.access = Object.assign({}, p.access || {}, patch);
      if (SD.save && SD.save.persist) SD.save.persist();
      if (SD.save && p === SD.save.player && SD.Access && SD.Access.apply) SD.Access.apply(p);
    }
  }
  function openAccessModal(p) {
    const modal = $("accessModal"), body = $("accessBody"), title = $("accessTitle");
    if (!modal || !body || !p) return;
    if (title) title.textContent = `${p.name} — Accessibility`;
    const render = () => {
      const acc = (SD.save && SD.save.accessOf) ? SD.save.accessOf(p) : (p.access || {});
      body.innerHTML = "";
      const pTitle = el("h3", null, "Quick IEP Presets");
      const pRow = el("div", "opt-row acc-presets");
      ACCESS_PRESETS.forEach((pr) => {
        const b = el("button", "opt small", esc(pr.label));
        b.onclick = () => { A.sfx.tap(); savePlayerAccess(p, pr.patch); render(); };
        pRow.appendChild(b);
      });
      body.appendChild(pTitle);
      body.appendChild(pRow);
      body.appendChild(el("h3", null, "Individual Accommodations"));
      const list = el("div", "access-list");
      getAccessOptions().forEach((opt) => {
        const on = accIsOn(acc, opt.key);
        const row = el("button", "access-row");
        row.type = "button";
        row.setAttribute("aria-pressed", String(on));
        row.innerHTML = `<span class="acc-info"><span class="acc-name">${esc(opt.label)}</span><span class="acc-desc">${esc(opt.desc)}</span></span><span class="acc-pill">${esc(accPillText(acc, opt.key))}</span>`;
        row.onclick = () => {
          A.sfx.tap();
          let nextVal = !acc[opt.key];
          if (opt.key === "largePrint") {
            const idx = LARGE_CYCLE.indexOf(acc.largePrint);
            nextVal = LARGE_CYCLE[(idx + 1) % LARGE_CYCLE.length];
          } else if (opt.key === "switchScan") {
            const idx = SCAN_CYCLE.indexOf(Number(acc.switchScan) || 0);
            nextVal = SCAN_CYCLE[(idx + 1) % SCAN_CYCLE.length];
          }
          savePlayerAccess(p, { [opt.key]: nextVal });
          render();
        };
        list.appendChild(row);
      });
      body.appendChild(list);
    };
    const close = () => { A.sfx.tap(); modal.hidden = true; renderPlayers(); };
    if ($("accessClose")) $("accessClose").onclick = close;
    if ($("accessDone")) $("accessDone").onclick = close;
    render();
    modal.hidden = false;
    body.scrollTop = 0;
  }

  function renderPlayers() {
    const T = $("ptable"), P = SD.save.players.filter((p) => !SD.Account || !SD.Account.isAccount(p)), all = SD.Q.realSkills().length ? SD.Q.realSkills() : SD.Q.skills;
    T.innerHTML = "";
    if (!P.length) { T.innerHTML = `<tr><td>No players yet.</td></tr>`; return; }
    T.appendChild(el("tr", null, "<th>Player</th><th>Grade</th><th>Subject</th><th title='Locked hides the grade picker in the yard'>Lock</th><th>Access</th><th>Coins</th><th>Games</th><th>Skills</th><th></th>"));
    P.slice().sort((a, b) => a.grade - b.grade || a.name.localeCompare(b.name)).forEach((p) => {
      const tr = el("tr");
      tr.appendChild(el("td", null, esc(p.name)));
      const gSel = el("select", "sel"); gSel.setAttribute("aria-label", `${p.name} grade`);
      [1, 2, 3, 4, 5].forEach((g) => { const o = el("option", null, `Grade ${g}`); o.value = g; gSel.appendChild(o); }); gSel.value = p.grade;
      gSel.onchange = () => { SD.save.updatePlayer(p, { grade: +gSel.value }); renderPlayers(); };
      const sSel = el("select", "sel"); sSel.setAttribute("aria-label", `${p.name} subject`);
      [["both", "Both"], ["math", "Math"], ["ela", "Reading"]].forEach(([v, l]) => { const o = el("option", null, l); o.value = v; sSel.appendChild(o); }); sSel.value = p.subject;
      sSel.onchange = () => { SD.save.updatePlayer(p, { subject: sSel.value }); renderPlayers(); };
      const lk = el("button", "opt small", p.lockedByTeacher ? "🔒 Locked" : "Unlocked"); lk.setAttribute("aria-pressed", String(p.lockedByTeacher));
      lk.onclick = () => { A.sfx.tap(); SD.save.updatePlayer(p, { lockedByTeacher: !p.lockedByTeacher }); renderPlayers(); };
      const acc = p.access || {};
      const accCount = getAccessOptions().filter((o) => accIsOn(acc, o.key)).length;
      const ab = el("button", "opt small", accCount ? `♿ Access (${accCount})` : "♿ Access");
      ab.setAttribute("aria-pressed", String(accCount > 0));
      ab.setAttribute("aria-label", `${p.name} accessibility settings (${accCount} active)`);
      ab.onclick = () => { A.sfx.tap(); openAccessModal(p); };
      [gSel, sSel, lk, ab].forEach((c) => { const td = el("td"); td.appendChild(c); tr.appendChild(td); });
      tr.appendChild(el("td", null, curFull(p.coins, p.grade)));
      tr.appendChild(el("td", null, String(Object.values(p.stats.plays).reduce((a, b) => a + b, 0))));
      const tried = all.filter((s) => p.stats.skills[s.id]);
      const sb = el("button", "opt small", openRows.has(p.id) ? "Hide" : `Show (${tried.length})`); sb.setAttribute("aria-expanded", String(openRows.has(p.id)));
      sb.onclick = () => { A.sfx.tap(); openRows.has(p.id) ? openRows.delete(p.id) : openRows.add(p.id); renderPlayers(); };
      let td = el("td"); td.appendChild(sb); tr.appendChild(td);
      const del = el("button", "del", "Delete"); td = el("td"); td.appendChild(del); tr.appendChild(td);
      let armed = false, tm = null;
      del.onclick = () => {
        if (!armed) { armed = true; del.classList.add("armed"); del.textContent = "Tap again to delete"; tm = setTimeout(() => { armed = false; del.classList.remove("armed"); del.textContent = "Delete"; }, 3000); return; }
        clearTimeout(tm); SD.save.players = SD.save.players.filter((x) => x.id !== p.id); SD.save.persist(); renderPlayers(); if (UI.onPlayersChanged) UI.onPlayersChanged();
      };
      T.appendChild(tr);
      if (openRows.has(p.id)) {
        const dr = el("tr", "pdetail"), dtd = el("td"); dtd.colSpan = 9; dr.appendChild(dtd);
        if (!tried.length) dtd.appendChild(el("p", "sk-note", "No answers yet."));
        ["math", "ela"].forEach((subj) => {
          const list = tried.filter((s) => s.subject === subj); if (!list.length) return;
          dtd.appendChild(el("h4", null, SUBJ_NAMES[subj]));
          const groups = []; list.forEach((s) => { if (!groups.includes(s.group)) groups.push(s.group); });
          groups.forEach((gname) => {
            const row = el("div", "acc-row"); row.appendChild(el("span", "sk-group", esc(gname)));
            list.filter((s) => s.group === gname).forEach((s) => {
              const a = p.stats.skills[s.id], r = a[1] ? a[0] / a[1] : 0, ms = SD.save.skillAvgMs(s.id, p);
              const band = a[1] < 4 ? "new" : r >= 0.85 ? "good" : r >= 0.75 ? "ok" : "low";
              const icon = band === "good" ? "★" : band === "ok" ? "●" : band === "low" ? "▲" : "○";
              row.appendChild(el("span", "acc " + band, `<b aria-hidden="true">${icon}</b> ${esc(s.name)}: ${pct(a)}${ms ? ` · ${(ms / 1000).toFixed(1)} s` : ""}`));
            });
            dtd.appendChild(row);
          });
        });
        T.appendChild(dr);
      }
    });
  }

  function getTeacherAlerts() {
    const S = SD.save && SD.save.settings;
    if (S && Array.isArray(S.teacherAlerts)) return S.teacherAlerts;
    if (SD.save && Array.isArray(SD.save.teacherAlerts)) return SD.save.teacherAlerts;
    return [];
  }
  function formatAlertTime(ts) {
    if (!ts) return "";
    try { return new Date(ts).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); }
    catch (e) { return String(ts); }
  }
  function csvCell(v) {
    const s = String(v == null ? "" : v);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  /** The standard column of the CSV and the printed report. */
  function alertStandard(v) { return v.note ? `${v.label} (closest match only: ${v.note})` : v.label; }
  function exportTeacherAlertsCsv(alerts) {
    const header = ["Date", "Student", "Grade", "Skill", "Indiana Standard", "Status", "Read", "Summary"];
    const rows = alerts.map((a) => [a, SD.Remediation.alertView(a)]).map(([a, v]) => [
      a.timestamp ? new Date(a.timestamp).toISOString() : "",
      a.studentName || a.playerName || "Student",
      a.grade != null ? `Grade ${a.grade}` : "",
      a.skillName || a.skillId || "",
      alertStandard(v),
      a.resolved ? "Refresher Passed" : "Practice Needed",
      a.read ? "Read" : "Unread",
      v.message
    ].map(csvCell).join(","));
    const csv = [header.map(csvCell).join(",")].concat(rows).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `snow-day-refresher-alerts-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800);
    UI.toast("Alerts CSV downloaded");
  }
  function printTeacherAlertsReport(alerts) {
    const unread = alerts.filter((a) => a && !a.read).length;
    const passed = alerts.filter((a) => a && a.resolved).length;
    const rowsHtml = alerts.length
      ? alerts.map((a) => {
          const name = esc(a.studentName || a.playerName || "Student");
          const gr = a.grade != null ? `Grade ${esc(String(a.grade))}` : "";
          const v = SD.Remediation.alertView(a), std = esc(alertStandard(v) || "—");
          const st = a.resolved ? "✓ Refresher Passed" : "Practice Needed";
          const dt = esc(formatAlertTime(a.timestamp));
          const msg = esc(v.message);
          return `<tr><td>${name}</td><td>${gr}</td><td>${std}</td><td>${st}</td><td>${dt}</td><td>${msg}</td></tr>`;
        }).join("")
      : `<tr><td colspan="6">No student refresher alerts recorded yet.</td></tr>`;
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Snow Day — Student Refresher Alerts Report</title>
      <style>body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#1d2b4f;margin:28px;}h1{margin:0 0 6px;font-size:24px;}
      .meta{margin:0 0 16px;color:#4a5b85;font-size:14px;}table{width:100%;border-collapse:collapse;font-size:13px;}
      th,td{border:1px solid #bfd3ea;padding:8px 10px;text-align:left;vertical-align:top;}th{background:#e7f2ff;}
      tr:nth-child(even) td{background:#f8fbff;}@media print{body{margin:12px;}}</style></head>
      <body><h1>Snow Day — Student Refresher Alerts Report</h1>
      <p class="meta">Generated ${esc(new Date().toLocaleString())} · Total Alerts: ${alerts.length} · Unread: ${unread} · Refresher Passed: ${passed}</p>
      <table><thead><tr><th>Student</th><th>Grade</th><th>Standard</th><th>Status</th><th>Time</th><th>Summary</th></tr></thead>
      <tbody>${rowsHtml}</tbody></table></body></html>`;
    let win = null;
    try { win = window.open("", "_blank", "width=920,height=700"); } catch (e) { win = null; }
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
      win.focus();
      setTimeout(() => { try { win.print(); } catch (e) {} }, 120);
      return;
    }
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
    document.body.appendChild(frame);
    const doc = frame.contentDocument || (frame.contentWindow && frame.contentWindow.document);
    if (doc) {
      doc.open(); doc.write(html); doc.close();
      setTimeout(() => {
        try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch (e) {}
        setTimeout(() => frame.remove(), 1200);
      }, 150);
    }
  }
  function renderTeacherAlerts() {
    const S = SD.save.settings;
    let box = $("teacherAlertsBox");
    if (!box) {
      const scroll = $("settingsScroll");
      if (!scroll) return;
      box = document.createElement("div");
      box.id = "teacherAlertsBox";
      const firstH3 = scroll.querySelector("h3");
      if (firstH3) scroll.insertBefore(box, firstH3);
      else scroll.prepend(box);
    }
    const alerts = getTeacherAlerts().slice().sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    const unread = alerts.filter((a) => a && !a.read).length;

    box.innerHTML = "";
    const card = el("div", "teacher-alerts-card");
    const head = el("div", "ta-head");
    const titleWrap = el("div", "ta-title-wrap");
    titleWrap.appendChild(el("h3", null, "🔔 Student Refresher Alerts"));
    titleWrap.appendChild(el("span", "ta-unread-pill" + (unread ? " has-unread" : ""), unread ? `${unread} Unread` : "All Caught Up"));
    head.appendChild(titleWrap);

    const actions = el("div", "ta-actions");
    const markBtn = el("button", "opt small", "Mark All Read");
    markBtn.disabled = !unread;
    markBtn.onclick = () => {
      A.sfx.tap();
      if (typeof SD.save.markTeacherAlertsRead === "function") {
        SD.save.markTeacherAlertsRead();
      } else {
        getTeacherAlerts().forEach((a) => { if (a) a.read = true; });
        SD.save.persist();
      }
      renderTeacherAlerts();
    };
    const clearBtn = el("button", "opt small", "Clear Alerts");
    clearBtn.disabled = !alerts.length;
    clearBtn.onclick = () => {
      A.sfx.tap();
      if (typeof SD.save.clearTeacherAlerts === "function") {
        SD.save.clearTeacherAlerts();
      } else {
        S.teacherAlerts = [];
        if (Array.isArray(SD.save.teacherAlerts)) SD.save.teacherAlerts.length = 0;
        SD.save.persist();
      }
      renderTeacherAlerts();
    };
    const csvBtn = el("button", "opt small", "📥 Export CSV");
    csvBtn.onclick = () => { A.sfx.tap(); exportTeacherAlertsCsv(alerts); };
    const printBtn = el("button", "opt small", "🖨️ Print Report");
    printBtn.onclick = () => { A.sfx.tap(); printTeacherAlertsReport(alerts); };
    [markBtn, clearBtn, csvBtn, printBtn].forEach((b) => actions.appendChild(b));
    head.appendChild(actions);
    card.appendChild(head);

    const ctrls = el("div", "ta-controls");
    const notifyBtn = el("button", "opt small", "Notify teacher when student triggers Refresher Lesson");
    notifyBtn.setAttribute("aria-pressed", String(S.notifyRemediation !== false));
    notifyBtn.onclick = () => {
      A.sfx.tap();
      S.notifyRemediation = S.notifyRemediation === false;
      SD.save.persist();
      renderTeacherAlerts();
    };
    ctrls.appendChild(notifyBtn);

    card.appendChild(ctrls);

    const listEl = el("div", "ta-list");
    if (!alerts.length) {
      listEl.appendChild(el("p", "ta-empty", "No refresher alerts yet. When a student misses 3 of their last 4 problems of the same skill, a calm refresher lesson triggers and logs an alert here."));
    } else {
      alerts.forEach((a) => {
        const studentName = a.studentName || a.playerName || "Student";
        const isUnread = !a.read;
        const resolved = !!a.resolved;
        const item = el("div", "ta-item" + (isUnread ? " ta-unread" : "") + (resolved ? " is-resolved" : ""));
        const top = el("div", "ta-item-top");
        top.appendChild(el("span", "ta-student", esc(studentName)));
        if (a.grade != null) top.appendChild(el("span", "ta-pill", `Grade ${esc(String(a.grade))}`));
        const v = SD.Remediation.alertView(a);
        if (v.label) top.appendChild(el("span", "ta-pill ta-std-pill", esc(v.note ? `${v.label} (closest match)` : v.label)));
        top.appendChild(el("span", "ta-pill ta-status-pill " + (resolved ? "is-passed" : "is-pending"), resolved ? "✓ Refresher Passed" : "Practice Needed"));
        if (isUnread) top.appendChild(el("span", "ta-pill ta-new-pill", "New"));
        top.appendChild(el("span", "ta-time", esc(formatAlertTime(a.timestamp))));
        item.appendChild(top);
        if (v.message) item.appendChild(el("p", "ta-msg", esc(v.message)));
        listEl.appendChild(item);
      });
    }
    card.appendChild(listEl);
    box.appendChild(card);
  }

  UI.applyTimeOfDay = applyTownTimeOfDay;
  function applyTownTimeOfDay(tod) {
    if (!SD.App || SD.App.mode !== "hub" || !SD.E) return;
    if (!tod || tod === "cycle") { if (SD.E.cycleTimeOfDay) SD.E.cycleTimeOfDay(true); }
    else { if (SD.E.cycleTimeOfDay) SD.E.cycleTimeOfDay(false); if (SD.E.env) SD.E.env(tod); }
  }
  function renderSettings() {
    const S = SD.save.settings;
    renderTeacherAlerts();
    renderSkills();
    optRow("optCount", [[3, "3 questions"], [4, "4 questions"], [5, "5 questions"]], (k) => S.qCount === k, (k) => { S.qCount = k; });
    optRow("optFight", [[60, "1 minute"], [90, "1½ minutes"], [120, "2 minutes"]], (k) => S.fightRound === k, (k) => { S.fightRound = k; });
    optRow("optCalm", [[false, "Normal"], [true, "Calm mode (no snowballs thrown back; good for grades 1–2)"]], (k) => !!S.calmMode === k, (k) => { S.calmMode = k; });
    optRow("optCocoa", [[true, "Build drinks with marshmallows (math models)"], [false, "Pick the answer mug only"]], (k) => (S.cocoaBuild !== false) === k, (k) => { S.cocoaBuild = k; });
    if ($("optCurrency") && SD.Currency) {
      optRow("optCurrency", SD.Currency.MODES, (k) => (S.currencyMode || "auto") === k, (k) => { S.currencyMode = k; if (SD.save.player) UI.setCoins(SD.save.player.coins); });
    }
    if ($("optTime")) {
      optRow("optTime", [["cycle", "Cycle gently"], ["morning", "Morning"], ["midday", "Midday"], ["afternoon", "Afternoon"], ["twilight", "Twilight"]],
        (k) => (S.timeOfDay || "cycle") === k, (k) => { S.timeOfDay = k; applyTownTimeOfDay(k); });
    }
    if (!$("optSanta")) {   // its row is made here, after the time of day, so the page itself needs no change
      const h = el("h3", "", "Santa visits"), about = el("p", "", "About every 10 minutes of play, Santa drops three presents in the village. Each child opens one: 5 coins and a bonus question. With Santa off, a mail plane drops plain supply packages instead, with the same coins and question.");
      const row = el("div", "opt-row"); row.id = "optSanta"; $("optTime").after(h, about, row);
    }
    optRow("optSanta", [[true, "Santa with presents"], [false, "Mail plane with supply packages"]], (k) => (S.santaVisits !== false) === k, (k) => { S.santaVisits = k; });
    if ($("optUnlock")) {
      optRow("optUnlock", [[false, "Earn with rides & coins"], [true, "Unlock all mini-games"]], (k) => !!S.unlockAllGames === k, (k) => { S.unlockAllGames = k; });
    }
    if ($("optRoam")) {
      optRow("optRoam", [[0, "Off (Free Play)"], [120, "2 minutes"], [180, "3 minutes"], [300, "5 minutes"], [480, "8 minutes"]],
        (k) => (S.roamLimit == null ? 180 : S.roamLimit) === k,
        (k) => { S.roamLimit = k; if (SD.App && SD.App.resetRoam) SD.App.resetRoam(); });
    }
    optRow("optSound", [["sound", "Sound effects"], ["music", "Music"], ["readAloud", "Read questions aloud"], ["readChoices", "Read answer choices"]], (k) => S[k] !== false, (k) => {
      S[k] = S[k] === false;
      if (k === "sound") {
        if (S.sound && !(S.sfxVolume > 0)) { S.sfxVolume = 0.90; if (A.sfxVolume) A.sfxVolume(0.90); }
        if (A.setSfxMuted) A.setSfxMuted(S.sound === false);
      }
      if (k === "music") {
        if (S.music && !(S.musicVolume > 0)) { S.musicVolume = 0.28; if (A.musicVolume) A.musicVolume(0.28); }
        if (A.setMusicMuted) A.setMusicMuted(S.music === false);
      }
      syncMixerUI();
    });
    if (!$("optMusicVol")) { const r = el("div", "opt-row"); r.id = "optMusicVol"; r.style.marginTop = "10px"; $("optSound").after(r); }
    $("optMusicVol").hidden = S.music === false;
    const curMVol = typeof S.musicVolume === "number" ? S.musicVolume : 0.28;
    optRow("optMusicVol", [[0.18, "Music: quiet"], [0.28, "Music: normal"], [0.5, "Music: louder"]], (k) => Math.abs(curMVol - k) < 0.005, (k) => {
      S.musicVolume = k;
      if (A.musicVolume) A.musicVolume(k);
      syncMixerUI();
    });
    syncMixerUI();
    optRow("optRate", [[0.8, "Slow"], [0.93, "Normal"], [1.05, "Brisk"]], (k) => S.speechRate === k, (k) => { S.speechRate = k; A.say("This is how fast I will read.", true); });
    optRow("optQuality", [["auto", "Automatic"], ["low", "Fastest (older Chromebooks)"], ["high", "Sharpest"], ["ultra", "Ultra (fast computers)"]], (k) => S.quality === k, (k) => { S.quality = k; SD.E.applyQuality(k); });
    U.speed($("optQuality"));   // F-09 hook: speed numbers and speed lap
    renderVoices();
    renderPlayers();
  }
  $("settingsDone").onclick = $("settingsClose").onclick = () => { A.sfx.tap(); $("settings").hidden = true; if (SD.save.player) UI.setCoins(SD.save.player.coins); if (UI.onPlayersChanged) UI.onPlayersChanged(); };
  $("backupBtn").onclick = () => {
    const blob = new Blob([SD.save.exportJSON()], { type: "application/json" }), a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `snow-day-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800); UI.toast("Backup downloaded");
  };
  $("restoreBtn").onclick = () => $("restoreFile").click();
  $("restoreFile").onchange = (e) => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = () => { try { SD.save.importJSON(rd.result); if (A.setMusicMuted) A.setMusicMuted(SD.save.settings.music === false); if (A.setSfxMuted) A.setSfxMuted(SD.save.settings.sound === false); renderSettings(); if (UI.onPlayersChanged) UI.onPlayersChanged(); UI.toast(`Restored ${SD.save.players.length} players`); } catch (err) { UI.toast("That file isn’t a Snow Day backup"); } e.target.value = ""; };
    rd.readAsText(f);
  };

  SD.UI = UI;
})(window.SD);

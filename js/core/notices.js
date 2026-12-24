/* Snow Day core: what a child has to be told, in a picture, a short sentence and a voice, and the way back (pilot fixes, 12-23).

     SD.Notices.ear(box, text)   a speaker button in box that reads text (a string or a function) aloud
     SD.Notices.tell(text)       say it by itself, to a child of the youngest classes only: see young()
     SD.Notices.back()           what the browser's Back button does: one screen back, or "Leave Snow Day?"

   The notices: the server does not answer (title card; SD.Account.resting), it answers again, a guest is playing (badge), the
   connection went during play and is back, and the test of the pilot (D80). None of them opens over a question, a game or
   another card. At the end: the copy of the game for a start without wifi (tools/release/sw.js), only in a built release. */
(function (SD) {
  "use strict";
  const U = SD.U, A = SD.A, UI = SD.UI, $ = U.$, S = SD.save, Acc = SD.Account, N = SD.Notices = {};
  const EAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16.500 8.500a5 5 0 0 1 0 7M19 6a8.500 8.500 0 0 1 0 12"/></svg>';
  const WORDS = N.WORDS = {
    rest: "We can’t reach Snow Day right now. You can play as a guest. Your coins today will not be saved.",
    still: "Not yet. You can play as a guest.",
    back: "Snow Day is back! You can sign in now.",
    guests: "Who is going out to play? Tap your picture. Or tap the red button to make a new player.",
    first: "Who is going out to play? Tap the red button to make a new player.",
    off: "The internet is resting. Keep playing! Your coins are safe on this computer.",
    on: "We are back! Your coins are saved.",
    again: "Your sign-in is over. Your coins are safe on this computer. Ask your teacher to help you sign in again.",
    map: "Where do you want to go? Tap a picture on the map.",
    leave: ["Leave Snow Day?", "You can come back to play any time."],
    bye: "Bye bye! You can close Snow Day now.",
    test: ["We are trying out Snow Day!", "When the test is over, your coins and things start again. You keep a special badge, and one thing to share."]
  };
  const mode = () => (SD.App ? SD.App.mode : "title"), up = (id) => { const e = $(id); return !!e && !e.hidden; };

  /** Is this child, or the last one on this computer, in the youngest classes or on the easiest questions? Unknown counts as yes. Never shown. */
  N.young = function () {
    const p = S.player || (Acc && Acc.player()) || S.players.filter((x) => !Acc || Acc.onTitle(x)).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
    return !p || p.grade === 1 || !!(p.qs && SD.Q && SD.Q.code && ["math", "ela"].some((s) => p.qs[s] && ["K", 1].some((l) => SD.Q.code(s, l) === p.qs[s])));
  };
  N.tell = (text) => { if (N.young()) A.say(text); };
  N.ear = function (box, text) {
    const b = document.createElement("button"); b.type = "button"; b.className = "icon-btn nt-ear"; b.setAttribute("aria-label", "Read it to me"); b.innerHTML = EAR;
    b.onclick = (e) => { e.stopPropagation(); A.unlock(); if (A.on) A.say(typeof text === "function" ? text() : text, true); else UI.toast("The sound is off."); };
    box.appendChild(b); return b;
  };
  const textOf = (id) => $(id).textContent;
  N.ear($("confirm").firstElementChild, () => `${textOf("cfHead")} ${textOf("cfText")} ${textOf("cfYes")}${$("cfNo").hidden ? "" : ", or " + textOf("cfNo")}`);
  N.ear($("townCard"), () => `${textOf("tcName")}. ${textOf("tcBlurb")}`);
  $("tcPlay").dataset.ic = "✅"; $("tcNo").dataset.ic = "✖️";
  $("tmClose").before(N.ear($("townMap").firstElementChild, WORDS.map));
  N.ear($("create").firstElementChild, () => UI.pageSay());

  /* ---------- The title ---------- */
  const box = document.createElement("div"); box.id = "restBox"; box.className = "nt-rest"; box.hidden = true; $("playerGrid").before(box);
  box.innerHTML = '<svg class="nt-pic" viewBox="0 0 120 90" aria-hidden="true"><g stroke="#1d2b4f" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M32 74a20 20 0 0 1-2-40 28 28 0 0 1 53-6 23 23 0 0 1 5 46z" fill="#bfe0f7"/><path d="M42 50q5 5 10 0M66 50q5 5 10 0M55 61q4 3 8 0"/><path d="M92 8h12l-12 14h12M108 28h8l-8 10h8" stroke="#7a4fc4"/></g></svg><p></p>';
  const words = box.querySelector("p"), again = document.createElement("button");
  words.textContent = WORDS.rest; words.setAttribute("role", "status");
  again.type = "button"; again.className = "btn green"; again.id = "restAgain"; again.dataset.ic = "🔄"; again.textContent = "Try again";
  $("newBtn").before(again); $("newBtn").dataset.ic = "⛄"; again.hidden = true;
  const titleEar = N.ear(box, () => titleWords());
  function titleWords() {
    if (Acc && Acc.resting) return WORDS.rest + " To play as a guest, tap the red button.";
    return $("playerGrid").querySelector(".pcard") ? WORDS.guests : WORDS.first;
  }
  /** The server does not answer: say so, offer another try, and let the child play. */
  function drawTitle() {
    const off = !Acc || Acc.state === "off", rest = off && !!Acc && Acc.resting && !Acc.unfinished();
    box.hidden = !off || !!(Acc && Acc.unfinished()); box.classList.toggle("on", rest); $("title").classList.toggle("nt-resting", rest);
    again.hidden = !rest; $("newBtn").textContent = rest ? "Play as a guest" : "New player";
    titleEar.classList.toggle("nt-corner", !rest);
  }
  again.onclick = async () => {
    A.unlock(); A.sfx.tap(); again.disabled = true; words.textContent = "Looking for Snow Day…";
    await Promise.all([Acc.again(), U.sleep(900)]);
    again.disabled = false; words.textContent = WORDS.rest;
    if (Acc.resting && mode() === "title") A.say(WORDS.still);
  };
  /* Browsers stay silent until the first tap. A tap beside the buttons is a question: then the title says what to do, after the greeting. */
  let told = "";
  function firstTap(e) {
    if (e.isTrusted === false || mode() !== "title" || (e.target.closest && e.target.closest("button,a,input,.acct"))) return;
    const now = Acc ? Acc.state + Acc.resting : ""; if (told === now || !N.young()) return;
    told = now;
    setTimeout(() => A.onIdleSpeech(() => {
      if (mode() !== "title" || up("acctScreen") || !A.on || S.settings.readAloud === false) return;
      const ear = !box.hidden ? titleEar : $("title").querySelector(".acct-ear"); if (ear) ear.click();
    }), 50);
  }

  /* ---------- A calm moment ---------- */
  const CARDS = ["settings", "accessModal", "roamModal", "townMap", "confirm", "audioHub", "goalsModal", "yardSpotModal", "townCard", "remediationModal", "acctScreen", "pinPad", "mathBoard", "gsPicker", "audioMixer", "results", "waitCard"];
  const calm = () => mode() === "hub" && up("dock") && !SD.E.paused && !CARDS.some(up) && !$("fade").classList.contains("on") && !$("qCard").classList.contains("open") && !SD.Town.isIntro() && !SD.Town.asking() && !A.isSpeaking();
  /** The game stands still behind a question of this file. */
  async function ask(head, text, yes, o) {
    const was = SD.E.paused; SD.E.paused = true;
    const r = await UI.confirm(head, text, yes, o); SD.E.paused = was; return r;
  }
  const pic = (t) => `<span class="nt-pics" aria-hidden="true">${t}</span>`;

  /* ---------- Guests: the badge a teacher sees from across the room ---------- */
  const badge = document.createElement("div"), frame = document.createElement("div");
  badge.id = "guestBadge"; badge.className = "nt-badge"; badge.innerHTML = '<span aria-hidden="true">👋</span>Guest'; frame.className = "nt-frame"; frame.id = "guestFrame";
  badge.hidden = frame.hidden = true; document.body.append(badge, frame);
  const guest = () => !!(Acc && S.player && !Acc.isAccount(S.player) && !["title", "create"].includes(mode()) && (Acc.site || Acc.resting));

  /* ---------- Every second ---------- */
  let wasOff = false, offered = false, still = 0, state = "";
  async function backAgain() {
    offered = true;
    // The guest's play is in the guests' own file and stays there. An account's file is opened only from the title, after signing in.
    if (await ask("Snow Day is back!", "You can sign in now, or keep playing as a guest.", "Sign in", { no: "Keep playing", kind: "green", pic: pic("☀️☁️"), ic: "🔑", noIc: "⛄" })) { await SD.App.goTitle(true); Acc.again(); }
  }
  const seen = (put) => { try { const o = JSON.parse(localStorage.getItem("snowDay.notices.v1")) || {}; if (put) localStorage.setItem("snowDay.notices.v1", JSON.stringify(Object.assign(o, put))); return o; } catch (e) { return {}; } };
  /** D80: coins and things start again when the pilot ends. Once on a device, and once more in the last week.
      boot.pilot_ends = "2027-02-26": the last day; null: there is no pilot (any more). The server does not send it yet: then once. */
  function testNotice() {
    const p = S.player; if (!Acc || !Acc.playing() || Acc.isAdult() || !Acc.klass || (window.SD_TOWN_TEST || {}).noIntro || SD.Town.needsTour(p)) return;
    const ends = Acc.boot && Acc.boot.pilot_ends, o = seen(), days = ends ? (Date.parse(ends) - Date.now()) / 864e5 : NaN;
    if (ends === null || days < -1) return;
    const last = days <= 7; if (last ? o.last === ends : o.test) return;
    seen(last ? { test: 1, last: ends } : { test: 1 });
    ask(WORDS.test[0], WORDS.test[1], "OK!", { no: null, kind: "green", pic: pic("🪙🧢 ➜ 🔄<br>🏅🎁 ➜ 💙"), ic: "👍" });
  }
  function tick() {
    if (!SD.App || !SD.E) return;
    const g = guest(); if (badge.hidden === g) { badge.hidden = frame.hidden = !g; }
    if (mode() === "title") { offered = false; }
    // the connection of a signed-in child
    const mine = !!Acc && Acc.playing() && !Acc.isAdult(), w = SD.Sync ? SD.Sync.state.word : "", q = $("qCard").classList.contains("open") || A.isSpeaking();
    if (!mine) wasOff = false;
    else if (!q && !wasOff && !Acc.expired && (!Acc.connected || w === "offline")) { wasOff = true; N.tell(WORDS.off); }
    else if (!q && wasOff && Acc.connected && w === "saved") { wasOff = false; UI.toast(WORDS.on); N.tell(WORDS.on); }
    still = calm() ? still + 1 : 0;
    if (still >= 2 && g && Acc.back && !offered) backAgain(); else if (still >= 10) { still = 0; testNotice(); }
  }
  setInterval(tick, 1000);
  /** The small line during play ("Not connected ...") gets a picture and its own speaker. */
  N.dress = function (line, over) { line.dataset.ic = over ? "🔑" : "☁️"; N.ear(line, over ? WORDS.again : WORDS.off); };

  if (Acc) Acc.onChange(() => {
    const now = Acc.state + Acc.resting, was = state; state = now; drawTitle();
    if (now === was) return;
    if (Acc.resting) { if (mode() !== "title") UI.toast(WORDS.rest); N.tell(WORDS.rest); }
    else if (/true$/.test(was) && Acc.state === "out" && mode() === "title") { UI.toast(WORDS.back); N.tell(WORDS.back); }
  });
  drawTitle();
  window.addEventListener("pointerdown", firstTap); window.addEventListener("keydown", firstTap);

  /* ---------- Back ----------
     Two steps of the browser's history belong to this page, so that Back comes here first. A browser counts such a step only
     when somebody has touched the page before it was made: so they are made at a tap or a key, one for each. */
  const DEEP = 2, CLOSE = { settings: "settingsClose", accessModal: "accessClose", goalsModal: "goalsClose", yardSpotModal: "ysClose", townMap: "tmClose", remediationModal: "remedLater", gsPicker: "gsDone", audioMixer: "soundBtn", townCard: "tcNo", results: "resGo" };
  const deep = () => (history.state && +history.state.sd) || 0; let at = 0;
  const deeper = () => { try { history.pushState({ sd: deep() + 1 }, ""); at = deep(); } catch (e) { /* a browser that has had enough of them */ } };
  const touched = (e) => { if (e.isTrusted !== false && SD.App && deep() < DEEP) deeper(); };
  N.back = function () {
    const press = (id) => { $(id).click(); return id; };
    if (!SD.App || $("fade").classList.contains("on") || up("waitCard")) return "wait";
    if (up("pinPad")) return press("pinCancel");
    if (up("confirm")) return press("cfNo");
    if (up("acctScreen")) { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true })); return "account"; }
    if (up("mathBoard") && SD.Whiteboard) { SD.Whiteboard.close(); return "board"; }
    const id = Object.keys(CLOSE).find((x) => up(x) && $(CLOSE[x])); if (id) return press(CLOSE[id]);
    if (up("create")) return press("createBack");
    if (mode() === "game" || mode() === "lodge") return press("homeBtn");
    if (mode() === "closet" || up("roamModal")) return "wait";
    leave(); return "leave";
  };
  async function leave() {
    if (!(await ask(WORDS.leave[0], WORDS.leave[1], "Leave", { pic: pic("⛄👋"), ic: "🚪", noIc: "▶️" }))) return;
    S.persist(true);
    history.go(-(deep() + 1));                         // to the page before the game; there may be none
    await U.sleep(900);
    if (mode() !== "title") await SD.App.goTitle(true);
    UI.toast(WORDS.bye); N.tell(WORDS.bye);
  }
  if (window.history && history.pushState && window.addEventListener) {
    at = deep();
    ["pointerup", "keydown"].forEach((n) => window.addEventListener(n, touched, true));
    window.addEventListener("pageshow", () => { at = deep(); });
    window.addEventListener("popstate", () => { const was = at; at = deep(); if (at >= was) return; if (!at) deeper(); N.back(); });
  }

  /* ---------- A copy of the game for a start without wifi ---------- */
  const build = document.querySelector('meta[name="snowday-build"]'), sw = navigator.serviceWorker;
  if (build && document.querySelector('meta[name="snowday-offline"]') && sw && window.isSecureContext) {
    try { performance.setResourceTimingBufferSize(1500); } catch (e) { /* the list may end early: the rest is kept next time */ }
    const keep = () => sw.ready.then((r) => { if (SD.Assets && SD.Assets.status().pending.length) return; r.active.postMessage({ keep: build.content, files: performance.getEntriesByType("resource").map((x) => x.name) }); });
    const go = () => sw.register("sw.js", { updateViaCache: "none" }).then(() => { keep(); setInterval(keep, 60000); }).catch(() => { /* not allowed here: the game needs the net to start, as before */ });
    window.addEventListener("load", () => setTimeout(go, 5000));
  }
})(window.SD);

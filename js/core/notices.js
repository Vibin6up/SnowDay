/* Snow Day core: what a child has to be told, in a picture, a short sentence and a voice, and the way back (pilot fixes, 12-23).

     SD.Notices.ear(box, text)   a speaker button in box that reads text (a string or a function) aloud
     SD.Notices.tell(text)       say it by itself, to everybody who has reading aloud on: never by the level (D60)
     SD.Notices.back()           what the browser's Back button does: one screen back, or "Leave Snow Day?"

   The notices: the server does not answer (title card; SD.Account.resting), it answers again, a guest is playing (badge). Those
   for a signed-in child are at the end of account_ui.js. None opens over a question, a game or another card. */
(function (SD) {
  "use strict";
  const U = SD.U, A = SD.A, UI = SD.UI, $ = U.$, S = SD.save, Acc = SD.Account, N = SD.Notices = {};
  const EAR = String($("qHear").innerHTML).trim();                 // the same picture everywhere
  const WORDS = N.WORDS = {
    rest: "We can’t reach Snow Day right now. You can play as a guest. Your coins today will not be saved.",
    still: "Not yet. You can play as a guest.",
    back: "Snow Day is back! You can sign in now.",
    guests: "Who is going out to play? Tap your picture. Or tap the red button to make a new player.",
    first: "Who is going out to play? Tap the red button to make a new player.",
    map: "Where do you want to go? Tap a picture on the map.",
    leave: ["Leave Snow Day?", "You can come back to play any time."],
    bye: "Bye bye! You can close Snow Day now."
  };
  const mode = () => (SD.App ? SD.App.mode : "title"), up = (id) => { const e = $(id); return !!e && !e.hidden; };

  N.tell = (text) => A.say(text);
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
  /* Browsers are silent until a tap. One beside the buttons is a question: the title says what to do, after the greeting. */
  let told = "";
  function firstTap(e) {
    if (e.isTrusted === false || mode() !== "title" || (e.target.closest && e.target.closest("button,a,input,.acct"))) return;
    const now = Acc ? Acc.state + Acc.resting : ""; if (told === now) return;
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
  const ask = N.ask = async function (head, text, yes, o) {
    const was = SD.E.paused; SD.E.paused = true;
    const r = await UI.confirm(head, text, yes, o); SD.E.paused = was; return r;
  };
  const pic = N.pic = (t) => `<span class="nt-pics" aria-hidden="true">${t}</span>`;

  /* ---------- Guests: the badge a teacher sees from across the room ---------- */
  const badge = document.createElement("div"), frame = document.createElement("div");
  badge.id = "guestBadge"; badge.className = "nt-badge"; badge.innerHTML = '<span aria-hidden="true">👋</span>Guest'; frame.className = "nt-frame"; frame.id = "guestFrame";
  badge.hidden = frame.hidden = true; document.body.append(badge, frame);
  const guest = () => !!(Acc && S.player && !Acc.isAccount(S.player) && !["title", "create"].includes(mode()) && (Acc.site || Acc.resting));

  /* ---------- Every second ---------- */
  let offered = false, still = 0, state = "";
  async function backAgain() {
    offered = true;
    // The guest's play is in the guests' own file and stays there. An account's file is opened only from the title, after signing in.
    if (await ask("Snow Day is back!", "You can sign in now, or keep playing as a guest.", "Sign in", { no: "Keep playing", kind: "green", pic: pic("☀️☁️"), ic: "🔑", noIc: "⛄" })) { await SD.App.goTitle(true); Acc.again(); }
  }
  function tick() {
    if (!SD.App || !SD.E) return;
    const g = guest(); if (badge.hidden === g) { badge.hidden = frame.hidden = !g; }
    if (mode() === "title") { offered = false; }
    still = calm() ? still + 1 : 0;
    if (still >= 2 && g && Acc.back && !offered) backAgain();
    if (N.more) N.more(still);                         // for a signed-in child: account_ui.js
  }
  setInterval(tick, 1000);
  if (Acc) Acc.onChange(() => {
    const now = Acc.state + Acc.resting, was = state; state = now; drawTitle();
    if (now === was) return;
    if (Acc.resting) { if (mode() !== "title") UI.toast(WORDS.rest); N.tell(WORDS.rest); }
    else if (/true$/.test(was) && Acc.state === "out" && mode() === "title") { UI.toast(WORDS.back); N.tell(WORDS.back); }
  });
  drawTitle();
  window.addEventListener("pointerdown", firstTap); window.addEventListener("keydown", firstTap);

  /* ---------- Back ----------
     Two steps of the history are ours, so Back comes here first. A browser counts a step only when it was made after a tap or key. */
  const DEEP = 2, CLOSE = { settings: "settingsClose", accessModal: "accessClose", goalsModal: "goalsClose", yardSpotModal: "ysClose", townMap: "tmClose", remediationModal: "remedLater", gsPicker: "gsDone", audioMixer: "soundBtn", townCard: "tcNo", results: "resGo" };
  const deep = () => (history.state && +history.state.sd) || 0; let at = 0;
  const deeper = () => { try { history.pushState({ sd: deep() + 1 }, ""); at = deep(); } catch (e) { /* too many */ } };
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
})(window.SD);

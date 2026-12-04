/* Snow Day core: the HTML screens (title, make-a-kid / closet, HUD, banner, results, teacher settings). */
(function (SD) {
  "use strict";
  const U = SD.U, A = SD.A, $ = U.$, esc = U.esc, LOOK = SD.LOOK;
  const UI = {};

  /* ---------- Little helpers ---------- */
  const SCREENS = ["title", "create", "hud", "dock", "results", "settings", "confirm", "actions"];
  UI.hideAll = function () { SCREENS.forEach((id) => ($(id).hidden = true)); UI.banner(""); $("qCard").classList.remove("open"); };
  UI.fade = (on) => { $("fade").classList.toggle("on", on); return U.sleep(420); };
  let toastT = null;
  UI.toast = function (msg) { const t = $("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2200); };
  let bannerT = null;
  /** Big message near the top of the screen. ms=0 keeps it up until the next banner call. */
  UI.banner = function (text, ms) {
    const b = $("banner"); clearTimeout(bannerT);
    if (!text) { b.classList.remove("show"); return; }
    b.textContent = text; b.classList.add("show");
    if (ms !== 0) bannerT = setTimeout(() => b.classList.remove("show"), ms || 2400);
  };
  /** Buttons along the bottom during a game. list = [{label, kind:"red"|"green"|"white", onClick}] or [] to hide. */
  UI.actions = function (list) {
    const box = $("actions"); box.innerHTML = "";
    (list || []).forEach((a) => { const b = document.createElement("button"); b.className = "btn " + (a.kind || "white"); b.textContent = a.label; b.onclick = () => { A.sfx.tap(); a.onClick(); }; box.appendChild(b); });
    box.hidden = !(list && list.length);
  };
  UI.confirm = function (head, text, yes) {
    return new Promise((r) => {
      $("cfHead").textContent = head; $("cfText").textContent = text; $("cfYes").textContent = yes || "Leave";
      $("confirm").hidden = false;
      $("cfYes").onclick = () => { $("confirm").hidden = true; r(true); };
      $("cfNo").onclick = () => { $("confirm").hidden = true; r(false); };
    });
  };

  /* ---------- HUD ---------- */
  UI.setPlayerChip = function (p) { $("nameChip").innerHTML = `<img alt="" src="${SD.Kid.portrait(p.look, 88)}">${esc(p.name)}`; };
  UI.setCoins = function (n, pop) { $("coinNum").textContent = n; if (pop) { const c = $("coinChip"); c.classList.remove("pop"); void c.offsetWidth; c.classList.add("pop"); } };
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
  (function sound() {
    const b = $("soundBtn");
    b.onclick = () => { A.on = !A.on; b.setAttribute("aria-pressed", String(A.on)); b.setAttribute("aria-label", A.on ? "Turn sound off" : "Turn sound on"); if (!A.on) A.hush(); };
  })();

  /* ---------- Title ---------- */
  UI.renderTitle = function (onPick) {
    const G = $("playerGrid"); G.innerHTML = "";
    const list = SD.save.players.slice().sort((a, b) => a.name.localeCompare(b.name));
    if (!list.length) G.innerHTML = `<div class="empty-note">No players yet. Tap “New player” to get dressed for the snow!</div>`;
    list.forEach((p) => {
      const b = document.createElement("button"); b.className = "pcard";
      b.innerHTML = `<img alt="" src="${SD.Kid.portrait(p.look, 96)}"><span><span class="nm">${esc(p.name)}</span><br><span class="meta"><span class="coin" aria-hidden="true"></span> ${p.coins} coins</span></span>`;
      b.onclick = () => { A.sfx.tap(); onPick(p); };
      G.appendChild(b);
    });
  };

  /* ---------- Make a kid / closet ---------- */
  // Each page is a list of rows. Row kinds: "name", "choice" (pills), "faces" (face pictures), "swatch" (colors).
  const PAGES = {
    name: { label: "Name", say: "Tap the letters to type your name.", rows: [{ kind: "name" }] },
    me: { label: "Me", say: "Pick boy or girl, and your skin.", rows: [
      { kind: "choice", key: "type", label: "I am a", opts: [["boy", "Boy", "👦"], ["girl", "Girl", "👧"]] },
      { kind: "swatch", key: "skin", label: "Skin", colors: LOOK.skins }] },
    face: { label: "Face", say: "Pick your eyes, eyebrows, nose, and smile.", rows: [
      { kind: "faces", key: "eyeStyle", label: "Eyes", opts: LOOK.eyeStyles },
      { kind: "swatch", key: "eyes", label: "Eye color", colors: LOOK.eyeColors },
      { kind: "faces", key: "brows", label: "Eyebrows", opts: LOOK.brows },
      { kind: "faces", key: "nose", label: "Nose", opts: LOOK.noses },
      { kind: "faces", key: "mouth", label: "Smile", opts: LOOK.mouths }] },
    hair: { label: "Hair", say: "Pick your hair style and color.", rows: [
      { kind: "choice", key: "hairStyle", label: "Style", opts: LOOK.hairStyles.map(([v, l]) => [v, l, ""]) },
      { kind: "swatch", key: "hair", label: "Color", colors: LOOK.hairColors }] },
    clothes: { label: "Clothes", say: "Pick your shirt, jacket, pants, and boots.", rows: [
      { kind: "swatch", key: "shirt", label: "Shirt", colors: LOOK.shirts },
      { kind: "swatch", key: "jacket", label: "Jacket", colors: LOOK.jackets },
      { kind: "swatch", key: "pants", label: "Snow pants", colors: LOOK.pants },
      { kind: "swatch", key: "boots", label: "Boots", colors: LOOK.boots }] }
  };
  let C = null; // { draft, tabs, tab, kid, onDone, onCancel, editing }

  /**
   * Open the panel. o = { kid, player?, startTab?, onDone(draft), onCancel() }
   * New player: Name → Me → Face → Hair → Clothes. Closet (player given): Clothes, Hair, Face, Me.
   */
  UI.openCreator = function (o) {
    const editing = !!o.player;
    C = { editing, kid: o.kid, onDone: o.onDone, onCancel: o.onCancel,
      tabs: editing ? ["clothes", "hair", "face", "me"] : ["name", "me", "face", "hair", "clothes"],
      draft: Object.assign({ name: editing ? o.player.name : "" }, editing ? o.player.look : o.kid.look) };
    C.tab = o.startTab || C.tabs[0];
    $("createTitle").textContent = editing ? "Change your look" : "Get ready for the snow";
    const T = $("ctabs"); T.innerHTML = "";
    C.tabs.forEach((id) => { const b = document.createElement("button"); b.className = "tab"; b.dataset.tab = id; b.setAttribute("role", "tab"); b.textContent = PAGES[id].label; b.onclick = () => { A.sfx.tap(); C.tab = id; renderPage(); A.say(PAGES[id].say); }; T.appendChild(b); });
    $("create").hidden = false; renderPage();
  };
  UI.closeCreator = function () { $("create").hidden = true; C = null; };

  function setVal(key, v) {
    C.draft[key] = v; A.unlock(); A.sfx.tap();
    C.kid.setLook(C.draft);
    if (key === "type" || key === "hairStyle" || key === "jacket") { C.kid.react("hop"); }
    renderPage();
  }
  function renderPage() {
    const page = PAGES[C.tab], box = $("cpages"); box.innerHTML = "";
    document.querySelectorAll("#ctabs .tab").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === C.tab)));
    const wrap = document.createElement("div"); wrap.className = "cpage"; box.appendChild(wrap);
    page.rows.forEach((row) => {
      if (row.label) { const h = document.createElement("h3"); h.className = "group-lbl"; h.textContent = row.label; wrap.appendChild(h); }
      if (row.kind === "name") {
        const nb = document.createElement("div"); nb.className = "name-box"; nb.innerHTML = C.draft.name ? esc(C.draft.name) + '<span class="caret"></span>' : '<span class="ph">Tap letters to type your name</span>'; wrap.appendChild(nb);
        const K = document.createElement("div"); K.className = "keys"; wrap.appendChild(K);
        "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").concat(["Erase"]).forEach((L) => { const b = document.createElement("button"); b.className = "key" + (L === "Erase" ? " wide" : ""); b.textContent = L; b.onclick = () => typeKey(L); K.appendChild(b); });
      } else if (row.kind === "choice") {
        const R = document.createElement("div"); R.className = "choice-row"; wrap.appendChild(R);
        row.opts.forEach(([v, label, em]) => { const b = document.createElement("button"); b.className = "choice"; b.setAttribute("aria-pressed", String(C.draft[row.key] === v)); b.innerHTML = (em ? `<span class="em" aria-hidden="true">${em}</span>` : "") + label; b.onclick = () => setVal(row.key, v); R.appendChild(b); });
      } else if (row.kind === "faces") {
        const R = document.createElement("div"); R.className = "opt-grid"; wrap.appendChild(R);
        row.opts.forEach(([v, label]) => { const b = document.createElement("button"); b.className = "tile"; b.setAttribute("aria-pressed", String(C.draft[row.key] === v)); b.appendChild(SD.Kid.faceThumb(C.draft, { [row.key]: v }, 96)); const s = document.createElement("span"); s.textContent = label; b.appendChild(s); b.onclick = () => setVal(row.key, v); R.appendChild(b); });
      } else if (row.kind === "swatch") {
        const R = document.createElement("div"); R.className = "swatches"; wrap.appendChild(R);
        row.colors.forEach((c, i) => { const b = document.createElement("button"); b.className = "sw"; b.style.background = U.hex(c); b.setAttribute("aria-label", `${row.label} color ${i + 1}`); b.setAttribute("aria-pressed", String(C.draft[row.key] === i)); b.onclick = () => setVal(row.key, i); R.appendChild(b); });
      }
    });
    const last = C.tabs.indexOf(C.tab) === C.tabs.length - 1;
    $("createGo").textContent = C.editing ? "Save" : last ? "Let’s go!" : "Next";
    $("createBack").textContent = C.editing ? "Cancel" : "Back";
  }
  function typeKey(L) {
    A.unlock(); A.sfx.tap();
    if (L === "Erase") C.draft.name = C.draft.name.slice(0, -1);
    else if (C.draft.name.length < 12) C.draft.name += C.draft.name.length ? L.toLowerCase() : L;
    renderPage();
  }
  document.addEventListener("keydown", (e) => {
    if (!C || C.tab !== "name") return;
    if (/^[a-z]$/i.test(e.key)) typeKey(e.key.toUpperCase());
    else if (e.key === "Backspace") { e.preventDefault(); typeKey("Erase"); }
  });
  $("createGo").onclick = () => {
    if (!C) return;
    const i = C.tabs.indexOf(C.tab);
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

  /* ---------- Results ---------- */
  /** r = { title, lines:[text], coins } . Resolves when the player taps the button. */
  UI.showResults = function (r) {
    return new Promise((res) => {
      $("resHead").textContent = r.title || "Nice playing!";
      $("resLines").innerHTML = (r.lines || []).map((l) => `<p>${esc(l)}</p>`).join("");
      $("resCoins").innerHTML = r.coins ? `<span class="coin" aria-hidden="true"></span>+${r.coins} coins` : "";
      $("results").hidden = false; A.say((r.title || "") + ". " + (r.lines || []).join(". "));
      $("resGo").onclick = () => { A.sfx.tap(); $("results").hidden = true; res(); };
    });
  };

  /* ---------- Teacher settings ---------- */
  (function hold() {
    const b = $("teacherBtn"); let t = null;
    const start = (e) => { e.preventDefault(); b.classList.add("holding"); t = setTimeout(() => { b.classList.remove("holding"); UI.openSettings(); }, 1400); };
    const stop = () => { b.classList.remove("holding"); clearTimeout(t); };
    b.addEventListener("pointerdown", start); ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => b.addEventListener(ev, stop));
    b.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); UI.openSettings(); } });
  })();
  UI.openSettings = function () { A.unlock(); A.sfx.tap(); renderSettings(); $("settings").hidden = false; };
  function optRow(id, opts, isOn, toggle) {
    const R = $(id); R.innerHTML = "";
    opts.forEach(([k, label]) => { const b = document.createElement("button"); b.className = "opt"; b.textContent = label; b.setAttribute("aria-pressed", String(!!isOn(k))); b.onclick = () => { if (toggle(k) !== false) { SD.save.persist(); renderSettings(); } }; R.appendChild(b); });
  }
  const pct = (a) => (a && a[1] ? `${Math.round(a[0] / a[1] * 100)}% (${a[0]}/${a[1]})` : "–");
  function renderSettings() {
    const S = SD.save.settings, sk = SD.Q.skills;
    optRow("optSkills", sk.map((s) => [s.id, s.name]), (k) => S.skills[k] !== false, (k) => {
      const onCount = sk.filter((s) => S.skills[s.id] !== false).length;
      if (S.skills[k] !== false && onCount === 1) { UI.toast("Keep at least one skill turned on"); return false; }
      S.skills[k] = S.skills[k] === false;
    });
    optRow("optCount", [[3, "3 questions"], [4, "4 questions"], [5, "5 questions"]], (k) => S.qCount === k, (k) => { S.qCount = k; });
    optRow("optFight", [[60, "1 minute"], [90, "1½ minutes"], [120, "2 minutes"]], (k) => S.fightRound === k, (k) => { S.fightRound = k; });
    optRow("optSound", [["sound", "Sound effects"], ["readAloud", "Read questions aloud"]], (k) => S[k] !== false, (k) => { S[k] = S[k] === false; });
    optRow("optQuality", [["auto", "Automatic"], ["low", "Fastest (older Chromebooks)"], ["high", "Sharpest"]], (k) => S.quality === k, (k) => { S.quality = k; SD.E.applyQuality(k); });
    const T = $("ptable"), P = SD.save.players;
    if (!P.length) { T.innerHTML = `<tr><td>No players yet.</td></tr>`; return; }
    T.innerHTML = `<tr><th>Player</th><th>Coins</th><th>Games</th>${sk.map((s) => `<th>${esc(s.name)}</th>`).join("")}<th></th></tr>` +
      P.map((p) => `<tr><td>${esc(p.name)}</td><td>${p.coins}</td><td>${Object.values(p.stats.plays).reduce((a, b) => a + b, 0)}</td>${sk.map((s) => `<td>${pct(p.stats.skills[s.id])}</td>`).join("")}<td><button class="del" data-id="${p.id}">Delete</button></td></tr>`).join("");
    T.querySelectorAll(".del").forEach((b) => {
      let armed = false, tm = null;
      b.onclick = () => {
        if (!armed) { armed = true; b.classList.add("armed"); b.textContent = "Tap again to delete"; tm = setTimeout(() => { armed = false; b.classList.remove("armed"); b.textContent = "Delete"; }, 3000); return; }
        clearTimeout(tm); SD.save.players = SD.save.players.filter((p) => p.id !== b.dataset.id); SD.save.persist(); renderSettings(); if (UI.onPlayersChanged) UI.onPlayersChanged();
      };
    });
  }
  $("settingsDone").onclick = () => { A.sfx.tap(); $("settings").hidden = true; if (UI.onPlayersChanged) UI.onPlayersChanged(); };
  $("backupBtn").onclick = () => {
    const blob = new Blob([SD.save.exportJSON()], { type: "application/json" }), a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `snow-day-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800); UI.toast("Backup downloaded");
  };
  $("restoreBtn").onclick = () => $("restoreFile").click();
  $("restoreFile").onchange = (e) => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = () => { try { SD.save.importJSON(rd.result); renderSettings(); if (UI.onPlayersChanged) UI.onPlayersChanged(); UI.toast(`Restored ${SD.save.players.length} players`); } catch (err) { UI.toast("That file isn’t a Snow Day backup"); } e.target.value = ""; };
    rd.readAsText(f);
  };

  SD.UI = UI;
})(window.SD);

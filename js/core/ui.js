/* Snow Day core: the HTML screens (title, make-a-kid / closet, HUD, banner, results, teacher settings). */
(function (SD) {
  "use strict";
  const U = SD.U, A = SD.A, $ = U.$, esc = U.esc, LOOK = SD.LOOK;
  const UI = {};

  /* ---------- Little helpers ---------- */
  const SCREENS = ["title", "create", "hud", "dock", "results", "settings", "confirm", "actions"];
  UI.hideAll = function () { SCREENS.forEach((id) => ($(id).hidden = true)); UI.banner(""); $("qCard").classList.remove("open"); UI.setGradePill(null); };
  UI.fade = (on) => { $("fade").classList.toggle("on", on); return U.sleep(420); };
  let toastT = null;
  UI.toast = function (msg) {
    const t = $("toast"); t.textContent = msg;
    // with the creator / closet panel open the toast sits over the kid on the left, never on the panel's tabs
    const card = !$("create").hidden && document.querySelector("#create .card"), r = card && card.getBoundingClientRect(), side = !!r && r.left > 240;
    t.classList.toggle("at-kid", side); t.style.left = side ? (r.left / 2).toFixed(0) + "px" : ""; t.style.maxWidth = side ? (r.left - 28).toFixed(0) + "px" : "";
    t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2200); };
  let bannerT = null, bannerSay = "";
  /**
   * Big message near the top of the screen. ms=0 keeps it up until the next banner call.
   * speakText (a string, or true = read the text) reads it aloud and puts the yellow "hear it again" button on the
   * banner's left end; it repeats that banner for as long as the banner is up.
   */
  UI.banner = function (text, ms, speakText) {
    const b = $("banner"), h = $("bannerHear"); clearTimeout(bannerT);
    if (!text) { b.classList.remove("show"); bannerSay = ""; return; }
    $("bannerText").textContent = text; b.classList.add("show");
    bannerSay = speakText ? (speakText === true ? String(text) : String(speakText)) : "";
    h.hidden = !bannerSay; b.classList.toggle("can-hear", !!bannerSay);
    if (bannerSay) A.say(bannerSay);
    if (ms !== 0) bannerT = setTimeout(() => b.classList.remove("show"), ms || 2400);
  };
  $("bannerHear").onclick = () => { if (bannerSay) { A.unlock(); A.say(bannerSay, true); } };
  /** Buttons along the bottom during a game. list = [{label, kind:"red"|"green"|"white", onClick}] or [] to hide. */
  UI.actions = function (list) {
    const box = $("actions"); box.innerHTML = "";
    (list || []).forEach((a) => { const b = document.createElement("button"); b.className = "btn " + (a.kind || "white"); b.textContent = a.label; b.onclick = () => { A.sfx.tap(); a.onClick(); }; box.appendChild(b); });
    box.hidden = !(list && list.length);
  };
  /** Yes / no dialog. o = { no: label ("Keep playing"), kind: yes button color ("red" | "green"), pic: html above the head }. */
  UI.confirm = function (head, text, yes, o) {
    o = o || {};
    return new Promise((r) => {
      $("cfHead").textContent = head; $("cfText").textContent = text; $("cfYes").textContent = yes || "Leave";
      $("cfNo").textContent = o.no || "Keep playing"; $("cfYes").className = "btn " + (o.kind || "red");
      const pic = $("cfPic"); if (pic) { pic.innerHTML = o.pic || ""; pic.hidden = !o.pic; }
      $("confirm").classList.toggle("has-pic", !!o.pic);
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
      b.innerHTML = `<img alt="" src="${SD.Kid.portrait(p.look, 96)}"><span><span class="nm">${esc(p.name)}</span><br><span class="meta">Grade ${p.grade} · <span class="coin" aria-hidden="true"></span> ${p.coins}</span></span>`;
      b.onclick = () => { A.sfx.tap(); onPick(p); };
      G.appendChild(b);
    });
  };

  /* ---------- Make a kid / closet ---------- */
  // Each page is a list of rows. Row kinds: "name", "choice" (pills), "faces" (face pictures), "swatch" (colors),
  // "thumbs" (pictures of the real kid wearing each option; frame = which part of the kid the picture shows).
  const PAGES = {
    name: { label: "Name", say: "Tap the letters to type your name.", rows: [{ kind: "name" }] },
    grade: { label: "Grade", say: "What grade are you in? Then pick what you want to practice.", rows: [
      { kind: "grade", label: "What grade are you in?" }, { kind: "subject", label: "What do you want to practice?" }] },
    me: { label: "Me", say: "Pick boy or girl, and your skin.", view: "body", rows: [
      { kind: "thumbs", key: "type", label: "I am a", frame: "bust", big: true, opts: [["boy", "Boy"], ["girl", "Girl"]], over: { hat: "none", scarf: "none" } },
      { kind: "swatch", key: "skin", label: "Skin", colors: LOOK.skins }] },
    face: { label: "Face", say: "Pick your eyes, eyebrows, nose, and smile.", view: "face", rows: [
      { kind: "faces", key: "eyeStyle", label: "Eyes", zoom: "eyes", opts: LOOK.eyeStyles },
      { kind: "swatch", key: "eyes", label: "Eye color", colors: LOOK.eyeColors },
      { kind: "faces", key: "brows", label: "Eyebrows", zoom: "brows", opts: LOOK.brows },
      { kind: "faces", key: "nose", label: "Nose", zoom: "nose", opts: LOOK.noses },
      { kind: "faces", key: "mouth", label: "Smile", zoom: "mouth", opts: LOOK.mouths }] },
    hair: { label: "Hair", say: "Pick your hair style and color.", view: "head", rows: [
      { kind: "thumbs", key: "hairStyle", label: "Style", frame: "head", opts: LOOK.hairStyles, over: { hat: "none" } },
      { kind: "swatch", key: "hair", label: "Color", colors: LOOK.hairColors }] },
    clothes: { label: "Clothes", say: "Pick your jacket, colors, pants, and boots.", view: "body", rows: [
      { kind: "thumbs", key: "jacketStyle", label: "Jacket", frame: "torso", opts: LOOK.jacketStyles, over: { scarf: "none" } },
      { kind: "swatch", key: "jacket", label: "Jacket color", colors: LOOK.jackets },
      { kind: "swatch", key: "shirt", label: "Trim color", colors: LOOK.shirts },
      { kind: "swatch", key: "pants", label: "Snow pants", colors: LOOK.pants },
      { kind: "swatch", key: "boots", label: "Boots", colors: LOOK.boots }] },
    extras: { label: "Extras", say: "Pick a hat, a scarf, and your mittens.", view: "top", rows: [
      { kind: "thumbs", key: "hat", label: "Hat", frame: "head", opts: LOOK.hats },
      { kind: "thumbs", key: "scarf", label: "Scarf", frame: "bust", opts: LOOK.scarves },
      { kind: "swatch", key: "mittens", label: "Mittens", colors: LOOK.mittens },
      { kind: "note", text: "Hats and scarves use your trim color (Clothes)." }] },
    rides: { label: "Rides", say: "Rides make you faster in town! Use your coins to buy one. Each ride is faster than the one before.", view: "ride", rows: [{ kind: "rides" }] }
  };
  UI.ridesSay = () => PAGES.rides.say;
  /* Where the camera sits for each page: [height it looks at, distance]. The kid stays left of the panel. */
  const VIEWS = { body: [1.38, 6.6], top: [1.85, 4.3], head: [2.14, 3.5], face: [2.12, 3.0], ride: [1.15, 7.4] };
  function frameKid(snap) {
    const E = SD.E, p = C.kid.root.position, v = VIEWS[PAGES[C.tab].view || "body"], wide = window.innerWidth / window.innerHeight > 1.15, d = v[1];
    if (wide) { const off = d * 0.266; E.setCamera([p.x + off, v[0] + 0.12 + d * 0.065, p.z + d], [p.x + off, v[0], p.z], snap); }
    else E.setCamera([p.x, v[0] + d * 0.17, p.z + d * 1.06], [p.x, v[0] - d * 0.17, p.z], snap);
    C.kid.faceTo(rideTurn()); C.view = C.tab;
  }
  let C = null; // { draft, tabs, tab, kid, onDone, onCancel, editing }

  /**
   * Open the panel. o = { kid, player?, startTab?, onDone(draft), onCancel() }
   * New player: Name → Grade & subject → Me → Face → Hair → Clothes (draft.grade, draft.subject). Then Extras. Closet (player given): Clothes, Extras, Hair, Face, Me.
   */
  UI.openCreator = function (o) {
    const editing = !!o.player;
    C = { editing, kid: o.kid, player: o.player || null, onDone: o.onDone, onCancel: o.onCancel, rideView: null, shownRide: undefined,
      tabs: editing ? ["clothes", "extras", "hair", "face", "me"].concat(SD.Rides ? ["rides"] : []) : ["name", "grade", "me", "face", "hair", "clothes", "extras"], touched: {},
      draft: Object.assign({ name: editing ? o.player.name : "", grade: 3, subject: "both" }, editing ? o.player.look : o.kid.look) };
    C.tab = C.tabs.includes(o.startTab) ? o.startTab : C.tabs[0];
    if (editing) C.rideView = SD.save.rideOf(o.player);
    $("createTitle").textContent = editing ? (o.startTab === "rides" && C.tab === "rides" ? "Ride Shop" : "Change your look") : "Get ready for the snow";
    const T = $("ctabs"); T.innerHTML = "";
    C.tabs.forEach((id) => { const b = document.createElement("button"); b.className = "tab"; b.dataset.tab = id; b.setAttribute("role", "tab"); b.textContent = PAGES[id].label; b.onclick = () => { A.sfx.tap(); C.tab = id; renderPage(); A.say(PAGES[id].say); }; T.appendChild(b); });
    $("create").hidden = false; renderPage();
    frameKid(true);   // opened on any tab (the Ride Shop opens on Rides): the kid and the ride are framed at once, no slow glide from the last camera
  };
  UI.closeCreator = function () { $("create").hidden = true; $("cpages").dataset.tab = ""; C = null; };

  const REACT = { type: "hop", hairStyle: "hop", hat: "hop", jacketStyle: "spin", jacket: "spin", scarf: "spin", pants: "hop", boots: "hop" };
  function setVal(key, v) {
    const same = C.draft[key] === v;
    C.draft[key] = v; C.touched[key] = true; A.unlock(); A.sfx.tap();
    // boy / girl suggests a hair style and a jacket, until the player has picked their own
    if (key === "type" && !C.editing) { const d = SD.Kid.TYPE_DEFAULTS[v] || {}; Object.keys(d).forEach((k) => { if (!C.touched[k]) C.draft[k] = d[k]; }); }
    C.kid.setLook(C.draft);
    if (REACT[key] && !same && !(C.kid.act && C.kid.act.type === "spin")) C.kid.react(REACT[key]);
    renderPage();
  }
  function renderPage() {
    const page = PAGES[C.tab], box = $("cpages"), keep = box.dataset.tab === C.tab ? box.scrollTop : 0; box.innerHTML = ""; box.dataset.tab = C.tab;
    document.querySelectorAll("#ctabs .tab").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === C.tab)));
    const wrap = document.createElement("div"); wrap.className = "cpage cpage-" + C.tab; box.appendChild(wrap);
    if (C.view !== C.tab) frameKid(false);
    showRide();
    page.rows.forEach((row) => {
      if (row.label) { const h = document.createElement("h3"); h.className = "group-lbl"; h.textContent = row.label; wrap.appendChild(h); }
      if (row.kind === "name") {
        const nb = document.createElement("div"); nb.className = "name-box"; nb.innerHTML = C.draft.name ? esc(C.draft.name) + '<span class="caret"></span>' : '<span class="ph">Tap letters to type your name</span>'; wrap.appendChild(nb);
        const K = document.createElement("div"); K.className = "keys"; wrap.appendChild(K);
        "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").concat(["Erase"]).forEach((L) => { const b = document.createElement("button"); b.className = "key" + (L === "Erase" ? " wide" : ""); b.textContent = L; b.onclick = () => typeKey(L); K.appendChild(b); });
      } else if (row.kind === "grade" || row.kind === "subject") {
        const R = document.createElement("div"); wrap.appendChild(R);
        UI.gsButtons(R, row.kind, C.draft[row.kind], (v) => { C.draft[row.kind] = v; A.unlock(); C.kid.react("hop"); renderPage(); });
      } else if (row.kind === "choice") {
        const R = document.createElement("div"); R.className = "choice-row"; wrap.appendChild(R);
        row.opts.forEach(([v, label, em]) => { const b = document.createElement("button"); b.className = "choice"; b.setAttribute("aria-pressed", String(C.draft[row.key] === v)); b.innerHTML = (em ? `<span class="em" aria-hidden="true">${em}</span>` : "") + label; b.onclick = () => setVal(row.key, v); R.appendChild(b); });
      } else if (row.kind === "faces") {     // row.zoom: a picture of that one feature only, zoomed in and drawn at 2x
        const R = document.createElement("div"); R.className = "opt-grid"; wrap.appendChild(R);
        row.opts.forEach(([v, label]) => { const b = document.createElement("button"); b.className = "tile" + (row.zoom ? " feat" : ""); b.setAttribute("aria-pressed", String(C.draft[row.key] === v)); b.appendChild(SD.Kid.faceThumb(C.draft, { [row.key]: v }, 96, row.zoom, 320)); const s = document.createElement("span"); s.textContent = label; b.appendChild(s); b.onclick = () => setVal(row.key, v); R.appendChild(b); });
      } else if (row.kind === "thumbs") {
        const R = document.createElement("div"); R.className = "opt-grid pics" + (row.big ? " big" : ""); wrap.appendChild(R);
        row.opts.forEach(([v, label]) => {
          const b = document.createElement("button"); b.className = "tile pic"; b.setAttribute("aria-pressed", String(C.draft[row.key] === v));
          // the Boy / Girl cards show what picking them gives: the suggested hair and jacket too, until the player has picked their own
          const sug = row.key === "type" && !C.editing ? SD.Kid.TYPE_DEFAULTS[v] || {} : {}, look = Object.assign({}, C.draft, row.over);
          Object.keys(sug).forEach((k) => { if (!C.touched[k]) look[k] = sug[k]; }); look[row.key] = v;
          const cv = document.createElement("canvas"); SD.Kid.snapInto(cv, look, row.frame, row.big ? 320 : 128); b.appendChild(cv);
          const s = document.createElement("span"); s.textContent = label; b.appendChild(s); b.onclick = () => setVal(row.key, v); R.appendChild(b);
        });
      } else if (row.kind === "rides") {
        renderRides(wrap);
      } else if (row.kind === "note") {
        const n = document.createElement("p"); n.className = "c-note"; n.textContent = row.text; wrap.appendChild(n);
      } else if (row.kind === "swatch") {
        const R = document.createElement("div"); R.className = "swatches"; wrap.appendChild(R);
        row.colors.forEach((c, i) => { const b = document.createElement("button"); b.className = "sw"; b.style.background = U.hex(c); b.setAttribute("aria-label", `${row.label} color ${i + 1}`); b.setAttribute("aria-pressed", String(C.draft[row.key] === i)); b.onclick = () => setVal(row.key, i); R.appendChild(b); });
      }
    });
    const last = C.tabs.indexOf(C.tab) === C.tabs.length - 1;
    $("createGo").textContent = C.editing ? "Save" : last ? "Let’s go!" : "Next";
    $("createBack").textContent = C.editing ? "Cancel" : "Back";
    box.scrollTop = keep;   // a tap that re-draws the page keeps it where it was
  }
  /* ---------- Rides (closet only): a ladder from boots to the snowmobile; prices and speeds come from SD.Rides ---------- */
  const NUM_SAY = ["", "one", "two", "three", "four", "five", "six"];
  /** Kid-friendly speed words: [short label, spoken]. */
  function fastWords(sp) {
    if (sp >= 1.95) { const n = Math.round(sp * 10) / 10; return [`${n}x faster!`, `${n === 2 ? "Two" : n} times faster!`]; }
    if (sp >= 1.45) return ["Super fast!", "Super fast!"];
    if (sp >= 1.25) return ["Even faster!", "Even faster!"];
    if (sp > 1.01) return ["A bit faster", "A little bit faster."];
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
  function rideSay(r, p) {
    const st = rideState(r, p), f = fastWords(r.speed || 1)[1];
    const tail = st === "on" ? "You have it on." : st === "owned" ? "It’s yours! Tap Wear to use it." : st === "locked" ? `Get ${rideName(r.needs)} first!`
      : st === "poor" ? `It costs ${r.price} coins. You need ${r.price - p.coins} more coins. Play games to earn coins!` : `It costs ${r.price} coins.`;
    return `${r.name}. ${f} ${tail}`;
  }
  function ridePic(r, size) {
    let src = null; try { src = SD.Rides && SD.Rides.thumb ? SD.Rides.thumb(r.id, size || 168) : null; } catch (e) { src = null; }
    return src ? `<img alt="" src="${src}">` : `<span class="ride-em" aria-hidden="true">${r.icon || "❄️"}</span>`;
  }
  /** On the Rides tab a kid on a ride turns three-quarters toward the panel: the board / sled shows side on. */
  function rideTurn() { return C && C.tab === "rides" && C.shownRide && C.shownRide !== "boots" ? 0.62 : 0; }
  /** The closet kid wears the previewed ride on the Rides tab and the equipped one on every other tab. */
  function showRide() {
    if (!C || !C.editing || !C.kid || typeof C.kid.setRide !== "function") return;
    const want = C.tab === "rides" ? C.rideView || SD.save.rideOf(C.player) : SD.save.rideOf(C.player);
    if (want === C.shownRide) return;
    C.shownRide = want;
    try { C.kid.setRide(want === "boots" ? null : want); } catch (e) { console.error(e); }
    if (C.view === C.tab) C.kid.faceTo(rideTurn());
  }
  function renderRides(wrap) {
    const p = C.player, list = rideList(), maxSp = list.reduce((m, r) => Math.max(m, r.speed || 1), 1);
    const head = document.createElement("div"); head.className = "ride-head";
    head.innerHTML = `<p class="ride-lead">Rides make you <b>faster</b> in town!</p><span class="ride-coins" id="rideCoins"><span class="coin" aria-hidden="true"></span>${p.coins}</span>`;
    wrap.appendChild(head);
    const L = document.createElement("ol"); L.className = "ride-ladder"; wrap.appendChild(L);
    list.forEach((r, i) => {
      const st = rideState(r, p), sp = r.speed || 1, fw = fastWords(sp), li = document.createElement("li");
      li.className = "ride st-" + st + (C.rideView === r.id ? " viewing" : "");
      const pips = list.map((_, k) => `<i class="pip${k <= i ? " on" : ""}"></i>`).join("");
      const price = st === "on" || st === "owned" ? "" : `<span class="ride-price"><span class="coin" aria-hidden="true"></span>${r.price}</span>`;
      let act;
      if (st === "on") act = `<span class="ride-tag on"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12.5l4 4L18 8"/></svg>Wearing</span>`;
      else if (st === "owned") act = `<button class="btn white small ride-btn" data-act="wear">Wear</button>`;
      else if (st === "buy") act = `<button class="btn green small ride-btn" data-act="buy">Buy</button>`;
      else if (st === "locked") act = `<button class="ride-tag lock" data-act="info"><span aria-hidden="true">🔒</span>Get ${esc(rideName(r.needs))} first!</button>`;
      else act = `<button class="ride-tag need" data-act="info">Need ${r.price - p.coins} more <span class="coin" aria-hidden="true"></span></button>`;
      li.innerHTML = `<button class="ride-main" data-act="view" aria-label="${esc(r.name)}. ${esc(fw[0])}">
          <span class="ride-step" aria-hidden="true">${i + 1}</span>
          <span class="ride-pic">${ridePic(r)}</span>
          <span class="ride-info"><span class="ride-name">${esc(r.name)}</span>
            <span class="ride-speed"><span class="pips" aria-hidden="true">${pips}</span><span class="ride-fast">${esc(fw[0])}</span></span>
            <span class="ride-bar" aria-hidden="true"><i style="width:${Math.round(100 * (0.18 + 0.82 * (sp - 1) / Math.max(0.01, maxSp - 1)))}%"></i></span></span>
        </button>
        <div class="ride-act">${price}${act}</div>`;
      li.querySelectorAll("[data-act]").forEach((b) => (b.onclick = (e) => { e.stopPropagation(); rideTap(r, b.dataset.act); }));
      L.appendChild(li);
    });
    if (!list.length) wrap.appendChild(Object.assign(document.createElement("p"), { className: "c-note", textContent: "The Ride Shop is getting ready. Come back soon!" }));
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
    A.sfx.tap(); C.rideView = r.id; renderPage();
    const head = `Buy ${r.name} for ${r.price} coins?`;
    A.say(head, true);
    C.busy = true;
    const yes = await UI.confirm(head, `You will have ${p.coins - r.price} coins left.`, "Yes!", { no: "Not yet", kind: "green", pic: `<span class="cf-ride">${ridePic(r, 200)}</span>` });
    if (C) C.busy = false;
    if (!C || C.player !== p) return;
    if (!yes) { A.hush(); return; }
    if (!S.buy("ride:" + r.id, r.price)) { A.sfx.wrong(); UI.toast("Not enough coins yet!"); renderPage(); return; }
    A.sfx.buy(); S.equipRide(r.id); C.rideView = r.id; UI.setCoins(p.coins, true); renderPage();
    const chip = $("rideCoins"); if (chip) chip.classList.add("pop");
    C.kid.react && C.kid.react("cheer");
    UI.toast(`You got ${r.name}!`); A.say(`You got ${r.name}! ${fastWords(r.speed || 1)[1]}`, true);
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
    const pick = (k) => (v) => { SD.save.updatePlayer(p, { [k]: v }); UI.setGradePill(p); $("gsPicker").hidden = false; renderPicker(); if (UI.onGradeChanged) UI.onGradeChanged(p); };
    UI.gsButtons($("gsGrades"), "grade", p.grade, pick("grade"));
    UI.gsButtons($("gsSubjects"), "subject", p.subject, pick("subject"));
  }
  $("gsPill").onclick = () => {
    const pk = $("gsPicker"); if (!$("gsPill")._p) return; A.unlock(); A.sfx.tap();
    if (!pk.hidden) { pk.hidden = true; return; }
    renderPicker(); pk.hidden = false; A.say("Pick your grade, and what you want to practice.");
  };
  $("gsDone").onclick = () => { A.sfx.tap(); $("gsPicker").hidden = true; };

  /* ---------- Results ---------- */
  const STAR = '<svg viewBox="0 0 48 48" aria-hidden="true"><path class="st-fill st-edge" d="M24 3l6.2 13 14.3 1.8-10.5 9.9 2.7 14.1L24 34.9l-12.700 6.900 2.700-14.100L3.500 17.800 17.800 16z" stroke-width="3.2" stroke-linejoin="round"/><path class="st-shine" d="M16.500 20.500c1.800-4 5-6.200 9-6.400" fill="none" stroke="#fff6c9" stroke-width="3" stroke-linecap="round"/></svg>';
  let resT = null;
  /**
   * r = { title, lines:[text], coins, stars } . Resolves when the player taps the button.
   *   coins: the number on the coin chip (it counts up). This screen only shows it; it never adds coins.
   *   stars: 1-3 gold stars out of three (0 / missing = no star row).
   */
  UI.showResults = function (r) {
    return new Promise((res) => {
      const calm = SD.E && SD.E.reduceMotion, coins = Math.max(0, Math.round(+r.coins || 0)), stars = Math.max(0, Math.min(3, Math.round(+r.stars || 0)));
      // the coin chip says how many coins: a "Coins earned: 12" line would only repeat it
      const lines = (r.lines || []).filter((l) => !(coins && /^coins earned\b/i.test(String(l))));
      $("resHead").textContent = r.title || "Nice playing!";
      $("resLines").innerHTML = lines.map((l) => `<p>${esc(l)}</p>`).join("");
      const S = $("resStars"); S.innerHTML = "";
      if (stars) { for (let i = 0; i < 3; i++) { const on = [1, 0, 2].indexOf(i) < stars; S.insertAdjacentHTML("beforeend", `<span class="res-star${on ? " on" : ""}" style="--i:${[1, 0, 2].indexOf(i)}">${STAR}</span>`); } S.setAttribute("role", "img"); S.setAttribute("aria-label", `${stars} of 3 stars`); }
      $("results").classList.toggle("has-stars", !!stars);
      const C = $("resCoins"); clearInterval(resT); C.classList.remove("done");
      const word = (n) => (n === 1 ? "coin" : "coins");
      if (!coins) C.innerHTML = "";
      else {
        C.innerHTML = `<span class="coin" aria-hidden="true"></span><span id="resCoinNum">+${calm ? coins : 0}</span>&nbsp;${word(coins)}`;
        if (calm) C.classList.add("done");
        else {
          // count up after the stars have popped in
          const t0 = performance.now() + 500 + stars * 320, dur = Math.min(1400, 300 + coins * 55), num = $("resCoinNum"); let last = 0;
          resT = setInterval(() => {
            const k = Math.max(0, Math.min(1, (performance.now() - t0) / dur)), n = Math.round(coins * (1 - Math.pow(1 - k, 2)));
            if (n !== last) { last = n; num.textContent = "+" + n; if (n % 2 || n === coins) A.sfx.tap(); }
            if (k >= 1) { clearInterval(resT); C.classList.add("done"); A.sfx.coin(); }
          }, 40);
        }
      }
      if (stars && !calm) for (let i = 0; i < stars; i++) setTimeout(() => { if (!$("results").hidden) A.sfx.tap(); }, 300 + i * 320);
      $("results").hidden = false;
      A.say([r.title || "", stars ? `${stars} ${stars === 1 ? "star" : "stars"}` : ""].concat(lines, coins ? [`${coins} ${word(coins)}`] : []).filter(Boolean).join(". "));
      $("resGo").onclick = () => { A.sfx.tap(); clearInterval(resT); $("results").hidden = true; res(); };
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
  UI.openSettings = function () { A.unlock(); A.sfx.tap(); renderSettings(); $("settings").hidden = false; $("settingsScroll").scrollTop = 0; };
  function optRow(id, opts, isOn, toggle) {
    const R = $(id); R.innerHTML = "";
    opts.forEach(([k, label]) => { const b = document.createElement("button"); b.className = "opt"; b.textContent = label; b.setAttribute("aria-pressed", String(!!isOn(k))); b.onclick = () => { if (toggle(k) !== false) { SD.save.persist(); renderSettings(); } }; R.appendChild(b); });
  }
  const pct = (a) => (a && a[1] ? `${Math.round(a[0] / a[1] * 100)}% (${a[0]}/${a[1]})` : "–");
  const SUBJ_NAMES = { math: "Math", ela: "Reading (ELA)" };
  let skillGrade = 3; const openRows = new Set();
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
    const setAll = (list, v) => list.forEach((s) => { if (v) delete S.skills[s.id]; else S.skills[s.id] = false; });
    const top = el("div", "sk-bar"); top.appendChild(el("span", "sk-note", `Grade ${skillGrade}: ${inGrade.length} skills`));
    top.appendChild(smallBtn(`All on (grade ${skillGrade})`, () => setAll(inGrade, true)));
    top.appendChild(smallBtn(`All off (grade ${skillGrade})`, () => setAll(inGrade, false)));
    box.appendChild(top);
    if (!real.length) box.appendChild(el("p", "sk-note", "The full skill bank isn’t installed yet, so players get simple practice questions."));
    ["math", "ela"].forEach((subj) => {
      const list = inGrade.filter((s) => s.subject === subj); if (!list.length) return;
      const sec = el("div", "sk-subject"), head = el("div", "sk-head");
      head.appendChild(el("h4", null, `${SUBJ_NAMES[subj]} <small>${list.filter(SD.Q.isOn).length}/${list.length} on</small>`));
      head.appendChild(smallBtn("All on", () => setAll(list, true))); head.appendChild(smallBtn("All off", () => setAll(list, false)));
      sec.appendChild(head);
      if (!list.some(SD.Q.isOn)) sec.appendChild(el("p", "sk-warn", `No ${SUBJ_NAMES[subj]} skills are on for grade ${skillGrade}. Players in grade ${skillGrade} get the nearest grade’s skills instead.`));
      const groups = []; list.forEach((s) => { if (!groups.includes(s.group)) groups.push(s.group); });
      groups.forEach((gname) => {
        sec.appendChild(el("div", "sk-group", esc(gname)));
        const R = el("div", "opt-row"); sec.appendChild(R);
        list.filter((s) => s.group === gname).forEach((s) => {
          const b = el("button", "opt sk-opt", `${esc(s.name)}${s.standard ? ` <small>${esc(s.standard)}</small>` : ""}${s.grades.length > 1 ? ` <small>gr ${s.grades.join(",")}</small>` : ""}`);
          b.setAttribute("aria-pressed", String(SD.Q.isOn(s)));
          b.onclick = () => { A.sfx.tap(); if (SD.Q.isOn(s)) S.skills[s.id] = false; else delete S.skills[s.id]; SD.save.persist(); renderSkills(); };
          R.appendChild(b);
        });
      });
      box.appendChild(sec);
    });
  }

  function renderVoices() {
    const S = SD.save.settings, sel = $("voiceSel"), list = A.voices();
    sel.innerHTML = "";
    const add = (v, label) => { const o = document.createElement("option"); o.value = v; o.textContent = label; sel.appendChild(o); };
    add("", list[0] ? `Auto (best: ${list[0].name})` : "Auto (best voice)");
    list.forEach((v) => add(v.name, v.name));
    if (S.voiceName && !list.some((v) => v.name === S.voiceName)) add(S.voiceName, S.voiceName + " (not on this computer)");
    sel.value = S.voiceName || "";
  }
  A.onVoices(() => { if (!$("settings").hidden) renderVoices(); });
  $("voiceSel").onchange = (e) => { SD.save.settings.voiceName = e.target.value; SD.save.persist(); A.say("Hi! I will read the questions to you.", true); };
  $("voiceTest").onclick = () => { A.unlock(); A.say("Hi! I will read the questions to you. What is 6 times 7?", true); };

  function renderPlayers() {
    const T = $("ptable"), P = SD.save.players, all = SD.Q.realSkills().length ? SD.Q.realSkills() : SD.Q.skills;
    T.innerHTML = "";
    if (!P.length) { T.innerHTML = `<tr><td>No players yet.</td></tr>`; return; }
    T.appendChild(el("tr", null, "<th>Player</th><th>Grade</th><th>Subject</th><th title='Locked hides the grade picker in the yard'>Lock</th><th>Coins</th><th>Games</th><th>Skills</th><th></th>"));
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
      [gSel, sSel, lk].forEach((c) => { const td = el("td"); td.appendChild(c); tr.appendChild(td); });
      tr.appendChild(el("td", null, String(p.coins)));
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
        const dr = el("tr", "pdetail"), dtd = el("td"); dtd.colSpan = 8; dr.appendChild(dtd);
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

  function renderSettings() {
    const S = SD.save.settings;
    renderSkills();
    optRow("optCount", [[3, "3 questions"], [4, "4 questions"], [5, "5 questions"]], (k) => S.qCount === k, (k) => { S.qCount = k; });
    optRow("optFight", [[60, "1 minute"], [90, "1½ minutes"], [120, "2 minutes"]], (k) => S.fightRound === k, (k) => { S.fightRound = k; });
    optRow("optCalm", [[false, "Normal"], [true, "Calm mode (no snowballs thrown back; good for grades 1–2)"]], (k) => !!S.calmMode === k, (k) => { S.calmMode = k; });
    optRow("optCocoa", [[true, "Build drinks with marshmallows (math models)"], [false, "Pick the answer mug only"]], (k) => (S.cocoaBuild !== false) === k, (k) => { S.cocoaBuild = k; });
    optRow("optSound", [["sound", "Sound effects"], ["music", "Music"], ["readAloud", "Read questions aloud"], ["readChoices", "Read answer choices"]], (k) => S[k] !== false, (k) => { S[k] = S[k] === false; });
    if (!$("optMusicVol")) { const r = el("div", "opt-row"); r.id = "optMusicVol"; r.style.marginTop = "10px"; $("optSound").after(r); }
    $("optMusicVol").hidden = S.music === false;
    optRow("optMusicVol", [[0.2, "Music: quiet"], [0.35, "Music: normal"], [0.5, "Music: louder"]], (k) => (S.musicVolume || 0.35) === k, (k) => { S.musicVolume = k; });
    optRow("optRate", [[0.8, "Slow"], [0.93, "Normal"], [1.05, "Brisk"]], (k) => S.speechRate === k, (k) => { S.speechRate = k; A.say("This is how fast I will read.", true); });
    optRow("optQuality", [["auto", "Automatic"], ["low", "Fastest (older Chromebooks)"], ["high", "Sharpest"]], (k) => S.quality === k, (k) => { S.quality = k; SD.E.applyQuality(k); });
    renderVoices();
    renderPlayers();
  }
  $("settingsDone").onclick = $("settingsClose").onclick = () => { A.sfx.tap(); $("settings").hidden = true; if (UI.onPlayersChanged) UI.onPlayersChanged(); };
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

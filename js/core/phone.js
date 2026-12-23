/* Snow Day on phones and tablets.
   1. The top bar of a game fits the window: when its boxes do not fit in one row they get smaller, then lose their
      words, then the game's own boxes take a second row (classes hud-s, hud-xs, hud-2; the rules are in style.css).
   2. "Turn your phone sideways": on a phone held upright, a card covers the games that need the width. The game stands
      still behind it (E.held) and goes on by itself as soon as the phone is turned. */
(function (SD) {
  "use strict";
  const E = SD.E, A = SD.A, Q = SD.Q, $ = SD.U.$;
  if (!E.ok) return;

  /* ---------- 1. The top bar ---------- */
  const hud = $("hud"), chips = $("gameChips"), STEPS = ["", "hud-s", "hud-s hud-xs", "hud-s hud-2"];
  let step = 0, told = "";
  function setStep(n) { step = n; hud.classList.remove("hud-s", "hud-xs", "hud-2"); if (STEPS[n]) hud.classList.add(...STEPS[n].split(" ")); }
  function fits() {
    const s = getComputedStyle(hud); let need = (hud.children.length - 1) * parseFloat(s.columnGap || 0);
    for (const g of hud.children) need += g.offsetWidth;   // hud-fit: nothing shrinks, so this is what it really wants
    return need <= hud.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) + 1;
  }
  /** Pick the first step that fits. Looks again only when the window, or which boxes there are, changed, or when a box grew. */
  function fitHud() {
    if (hud.hidden) return;
    const on = chips.children.length > 0, low = window.innerHeight <= 480;
    hud.classList.toggle("hud-fit", on);
    const now = window.innerWidth + "x" + window.innerHeight + Array.from(chips.children, (c) => c.dataset.id).join();
    if (!on) { if (step !== (low ? 1 : 0)) setStep(low ? 1 : 0); told = now; return; }
    if (now === told && (step === 3 || fits())) return;
    told = now;
    for (let n = low || window.innerWidth <= 520 ? 1 : 0; n < 4; n++) { setStep(n); if (n === 3 || fits()) break; }
  }
  if (window.ResizeObserver) {
    let soon = 0; const ro = new ResizeObserver(() => { if (!soon) soon = requestAnimationFrame(() => { soon = 0; fitHud(); }); });
    [hud, chips].concat(Array.from(hud.children)).forEach((e) => ro.observe(e));
  }
  window.addEventListener("resize", fitHud);

  /* ---------- 2. "Turn your phone sideways" ----------
     Not here: the title, signing in, the town, its map, the Lodge, the closet and the results fit an upright phone, and so do
     the studio, the bakery and the board for working a question out. A tablet or a Chromebook never sees the card, whatever the shape of its window. */
  const FITS = { studio: 1, bakery: 1 }, SAY = "Turn your phone sideways!", LEAVE_MS = 8000;
  let card = null, anyway = "", since = 0, out = 0, focusWas = null, heldFor = 0, heldAt = 0;
  const isPhone = () => Math.min(screen.width, screen.height) < 600;
  const typing = () => { const e = document.activeElement; return !!e && (e.tagName === "TEXTAREA" || e.isContentEditable || (e.tagName === "INPUT" && !/^(range|checkbox|radio|button)$/.test(e.type))); };
  function wanted() {
    const g = SD.Games && SD.Games.current();
    if (!g) { anyway = ""; return false; }
    if (FITS[g] || anyway === g || !isPhone() || (SD.Whiteboard && SD.Whiteboard.isOpen && SD.Whiteboard.isOpen())) return false;   // the board fits upright
    if (typing()) return E.held;     // the keyboard makes the window low, not sideways: nothing changes until it is gone
    if (window.innerHeight <= window.innerWidth) return false;
    // a child who listens instead of looking, or who plays with a switch on a fixed stand, does not have to turn anything
    return !(SD.Access && SD.Access.is && (SD.Access.is("blind") || SD.Access.is("switchScan")));
  }
  function build() {
    card = document.createElement("section"); card.id = "turnCard"; card.hidden = true; card.tabIndex = -1;
    card.setAttribute("role", "alertdialog"); card.setAttribute("aria-label", SAY);
    card.innerHTML = `<svg viewBox="0 0 220 220" aria-hidden="true"><g class="tn-up"><rect x="20" y="30" width="72" height="132" rx="14"/><path d="M48 150h16"/></g>
      <path class="tn-arrow" d="M112 40c42 0 70 22 76 62M168 88l21 18 13-24"/>
      <g class="tn-side"><rect x="72" y="126" width="136" height="76" rx="14"/><path class="tn-snow" d="M76 184c20-16 38-12 54-4s38 8 74-8v16q0 10-10 10H86q-10 0-10-10z"/><circle cx="140" cy="152" r="11"/><path d="M196 156v16"/></g></svg>
      <h2>${SAY}</h2><button type="button" class="btn white small" hidden>Play like this</button>`;
    // a phone may be locked upright: nobody gets stuck behind the card
    card.querySelector("button").onclick = () => { A.unlock(); A.sfx.tap(); anyway = SD.Games.current() || ""; look(); };
    document.body.appendChild(card);
  }
  function show(on) {
    if (on && !card) build();
    E.held = on; card.hidden = !on; clearTimeout(out);
    const b = card.querySelector("button"); b.hidden = true;
    if (on) {
      heldAt = performance.now(); focusWas = document.activeElement; card.focus({ preventScroll: true });
      A.say(SAY, true); out = setTimeout(() => { b.hidden = false; }, LEAVE_MS);
      return;
    }
    heldFor += performance.now() - heldAt;
    if (focusWas && focusWas.isConnected) focusWas.focus({ preventScroll: true }); focusWas = null;
    if (!SD.Games.current()) return;
    // the card spoke over the game: say what stands on the screen once more
    if (SD.save.settings.readAloud === false) return;
    if (Q.isOpen()) $("qHear").click(); else if ($("banner").classList.contains("show") && !$("bannerHear").hidden) $("bannerHear").click();
  }
  function look() {
    const on = wanted(); if (on !== !!E.held) show(on);
    // "Play like this": the view is as wide as on a tablet, so that every answer is in the picture
    const z = anyway && anyway === (SD.Games && SD.Games.current()) ? Math.min(1, window.innerWidth / window.innerHeight / 0.95) : 1;
    if (E.camera.zoom !== z) { E.camera.zoom = z; E.camera.updateProjectionMatrix(); }
  }
  /* Time behind the card is not thinking time: every wait and every measured second of a question leaves it out. */
  const shown = Q.shownMs;
  Q.shownMs = () => shown() - heldFor - (E.held ? performance.now() - heldAt : 0);
  E.onUpdate(look);
  window.addEventListener("resize", look);
  SD.Phone = { fit: fitHud, look };
})(window.SD);

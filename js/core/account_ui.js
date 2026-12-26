/* Snow Day core: the screens for signing in, class codes, picture login and the signed-in player (P-11).
   The state and every server call are in account.js. Without a server none of this shows and the title is as it always was.
   Words here are for grade 1 readers: short and concrete. Never a question grade, a standard code or an address. */
(function (SD) {
  "use strict";
  const U = SD.U, A = SD.A, UI = SD.UI, $ = U.$, esc = U.esc, Acc = SD.Account;
  if (!Acc) return;

  /** The signs a class code is made of (server/src/Classes/Codes.php; tools/test_account.py compares them). */
  const SIGNS = "CDFHJKMNPRTVWX234679";
  /* The twelve pictures of picture login, [{id, say}] in the server's order. The drawings and names.json are the ones on the
     printed login card (teach/img/pictures), so the pad and the card always match. Fetched when a class with pictures is opened. */
  const ART = "/teach/img/pictures/";
  let PICTURES = [], BADGES = null;
  /* The badge beside a name, a shape in a color, is on the card too: a child who cannot read finds the name by it. It says nothing about the
     pictures (server/src/Auth/Badges.php). Without the drawings the names stand alone. */
  const badgeOf = (n) => { const B = BADGES; if (!B || !Number.isInteger(n)) return null; const s = B.shapes[Math.floor(n / B.colours.length)], c = B.colours[n % B.colours.length];
    return s && c ? { say: `${c.say} ${s.say}`, svg: `<svg class="acct-badge" viewBox="0 0 48 48" aria-hidden="true"><path d="${esc(s.path)}" fill="${esc(c.fill)}" stroke="#16223F" stroke-width="2.5" stroke-linejoin="round"/></svg>` } : null; };
  async function pictures() {
    if (!BADGES) try { const r = await fetch("/teach/img/badges.json"); if (r.ok) BADGES = await r.json(); } catch (e) { /* the next step says that there is no connection */ }
    if (PICTURES.length) return;
    try {
      const r = await fetch(ART + "names.json"); if (!r.ok) throw r;
      const list = await r.json();
      await Promise.all(list.map((p) => { const i = new Image(); i.src = `${ART}${p.id}.svg`; return i.decode(); }));   // no empty tiles
      PICTURES = list;
    } catch (e) { throw { code: "offline", status: 0 }; }
  }
  const art = (id) => `<img alt="" src="${ART}${esc(id)}.svg">`;
  const TERMS = 1;                                     // the version of legal/terms.html an adult accepts here, as in teach/js/door.js
  const PRIVACY = "/legal/privacy.html", TEACH = "/teach/";
  const local = ["localhost", "[::1]"].includes(location.hostname);

  /* ---------- Words for refusals ----------
     The server's code never reaches the screen. What is not in this list gets the last sentence. */
  const WORDS = {
    code_not_found: "That code did not work. Check it with your teacher.",
    wrong_school: "This code is for a different school. Ask your teacher.",
    class_full: "This class is full. Please tell your teacher.",
    family_code: "This code is for a family class. Stay in your school class.",
    joining_locked: "Your teacher has closed this class for now.",
    removed: "Please ask your teacher about this class.",
    not_a_student: "This is a grown-up account. Only players type a class code.",
    slow_down: "Let’s wait a minute, then try again. You can also ask your teacher.",
    account_suspended: "This account is paused. Please ask your teacher.",
    account_closed: "This account was closed. Please ask your teacher.",
    domain_blocked: "Snow Day is not open for this account yet. Please ask your teacher.",
    email_unverified: "Google has not checked this account yet. Ask a grown-up for help.",
    offline: "Snow Day can’t connect right now. Check the internet and try again."
  };
  const SIGN_IN_AGAIN = "That did not work. Please try the button again.";
  const wordsFor = (e) => WORDS[e && e.code] || "Something went wrong. Try again in a moment.";

  /* ---------- Small parts ---------- */
  const EAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16.500 8.500a5 5 0 0 1 0 7M19 6a8.500 8.500 0 0 1 0 12"/></svg>';
  const G = '<svg class="acct-g" viewBox="0 0 48 48" aria-hidden="true"><path fill="#4285F4" d="M45 24.500c0-1.600-.1-2.700-.4-4H24v7.300h12.100c-.2 1.900-1.600 4.800-4.500 6.700v5.500h7c4.100-3.800 6.400-9.400 6.400-15.500z"/><path fill="#34A853" d="M24 46c5.900 0 10.900-2 14.600-5.300l-7-5.500c-1.900 1.300-4.400 2.200-7.600 2.200-5.800 0-10.700-3.800-12.500-9.100H4.300V34C7.900 41.100 15.400 46 24 46z"/><path fill="#FBBC05" d="M11.500 28.300c-.5-1.400-.7-2.800-.7-4.300s.3-2.900.7-4.300V14H4.300C2.800 17 2 20.400 2 24s.8 7 2.300 10z"/><path fill="#EA4335" d="M24 10.600c4.100 0 6.900 1.800 8.500 3.300l6.200-6.100C34.900 4.300 29.900 2 24 2 15.400 2 7.900 6.900 4.300 14l7.200 5.700c1.800-5.300 6.700-9.100 12.500-9.100z"/></svg>';
  /** A button. o: {cls, aria, ic: picture in front, say: spoken on tap (string), pressed, off, row: switch-scanning group} */
  function button(label, cls, run, o) {
    o = o || {};
    const b = document.createElement("button"); b.type = "button"; b.className = cls; b.innerHTML = o.html || esc(label);
    if (o.aria) b.setAttribute("aria-label", o.aria);
    if (o.off) b.disabled = true;
    if (o.ic) b.dataset.ic = o.ic;
    b.onclick = () => { A.unlock(); A.sfx.tap(); if (o.say) A.say(o.say); run(b); };
    return b;
  }
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  const add = (box, ...kids) => { kids.forEach((k) => { if (k) box.appendChild(k); }); return box; };
  const link = (text, href) => { const a = el("a", "acct-link", text); a.href = href; a.target = "_blank"; a.rel = "noopener"; return a; };
  const shown = (e) => !!e && !e.disabled && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden";
  /** Everything a card says, for the ear button and for reading a new card aloud. data-quiet: keys and lists that speak when tapped. */
  function textOf(box) {
    const out = [];
    (function walk(n) {
      if (n.nodeType !== 1 || n.hidden || n.dataset.quiet != null || n.getAttribute("aria-hidden") === "true") return;
      if (/^(H2|P|BUTTON|A|LABEL)$/.test(n.tagName)) { const t = (n.dataset.say || n.getAttribute("aria-label") || n.textContent).replace(/\s+/g, " ").trim(); if (t) out.push(/[.!?…]$/.test(t) ? t : t + "."); return; }
      [...n.children].forEach(walk);
    })(box);
    return out;
  }
  function earButton(box, opts) {
    const b = button("", "icon-btn acct-ear", () => { if (A.on) A.say(textOf(box), Object.assign({ force: true }, opts || {})); else UI.toast("The sound is off."); }, { html: EAR, aria: "Read it to me" });
    b.dataset.quiet = "";
    return b;
  }

  /* ---------- The card over everything ---------- */
  const root = el("section", "screen dim acct"); root.id = "acctScreen"; root.hidden = true;
  root.setAttribute("role", "dialog"); root.setAttribute("aria-modal", "true"); root.setAttribute("aria-labelledby", "acctHead");
  document.body.appendChild(root);
  const flow = { code: "" };                           // a class code typed before signing in
  let now = null, wasPaused = false, before = null;    // now = {id, back(), key(e), rows}
  const open = () => !root.hidden;
  /**
   * Show a card. o = {title, cls, back: function (Back button and Escape) or null, backText, build(body, foot, card), key(e), paste(text), rows: [[elements]] for
   * switch scanning (else every button in order), focus: element, quiet: true = do not read it aloud}
   */
  function show(id, o) {
    if (root.hidden) { wasPaused = !!SD.E.paused; before = document.activeElement; if (SD.App.mode !== "title") SD.E.paused = true; }
    applyProfile();
    root.innerHTML = ""; root.dataset.screen = id;
    const card = el("div", "card acct-card " + (o.cls || "")), head = el("div", "acct-head"), h = el("h2", "", o.title), body = el("div", "acct-body"), foot = el("div", "acct-foot");
    h.id = "acctHead"; h.tabIndex = -1;
    add(root, add(card, add(head, h, earButton(card)), body, foot));
    now = { id, back: o.back || null, key: o.key, paste: o.paste, rows: null, card };
    if (o.back) foot.appendChild(button(o.backText || "Back", "btn white small acct-back", o.back));
    root.hidden = false;
    o.build(body, foot, card);
    now.rows = o.rows || null;
    const f = o.focus && o.focus();
    (f || h).focus({ preventScroll: true });
    if (!o.quiet) A.say(textOf(card));
    rescan();
  }
  function close() {
    if (root.hidden) return;
    root.hidden = true; root.innerHTML = ""; now = null; flow.code = ""; stopScan(); A.hush();
    if (SD.App.mode !== "title") SD.E.paused = wasPaused;
    else title();
    if (before && before.isConnected && before.focus) before.focus({ preventScroll: true });
  }
  /** The line under a card's buttons for what went wrong. */
  function message(body) {
    const m = el("p", "acct-msg"); m.setAttribute("role", "alert"); m.hidden = true; body.appendChild(m);
    return (text) => { m.hidden = !text; m.textContent = text || ""; if (text) A.say(text); };
  }
  /** Runs work with the buttons of the card switched off, so an impatient second tap does nothing. */
  async function busy(work) {
    const card = now && now.card, list = card ? [...card.querySelectorAll("button")].filter((b) => !b.disabled) : [];
    list.forEach((b) => { b.disabled = true; }); if (card) card.setAttribute("aria-busy", "true");
    try { return await work(); }
    finally { list.forEach((b) => { b.disabled = false; }); if (card) card.removeAttribute("aria-busy"); if (now && now.card === card) rescan(); }
  }

  /* ---------- Keyboard ---------- */
  const visible = (box) => [...box.querySelectorAll("button,a[href],input")].filter(shown);
  function step(dir) {                                 // the arrow keys go to the nearest button that way
    const at = document.activeElement, list = visible(root); if (!list.length) return;
    if (!list.includes(at)) { list[0].focus(); return; }
    const r = at.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    let best = null, d0 = 1e9;
    list.forEach((e) => {
      if (e === at) return;
      const q = e.getBoundingClientRect(), dx = q.left + q.width / 2 - x, dy = q.top + q.height / 2 - y;
      const go = dir === "ArrowLeft" ? -dx : dir === "ArrowRight" ? dx : dir === "ArrowUp" ? -dy : dy, off = dir === "ArrowLeft" || dir === "ArrowRight" ? dy : dx;
      if (go < 8) return;
      const d = go + Math.abs(off) * 2.5; if (d < d0) { d0 = d; best = e; }
    });
    if (best) best.focus();
  }
  window.addEventListener("keydown", (e) => {
    if (!open()) return;
    if (scanOn && (e.key === " " || e.key === "Enter")) return;   // the scanner picks with these
    e.stopPropagation();                               // the town behind the card steers with the same keys
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const typing = e.target && e.target.tagName === "INPUT" && e.target.type !== "checkbox";
    if (e.key === "Escape") { e.preventDefault(); if (now.back && !now.card.getAttribute("aria-busy")) now.back(); return; }
    if (e.key === "Tab") {
      const list = visible(root), i = list.indexOf(document.activeElement); e.preventDefault();
      if (list.length) list[(i + (e.shiftKey ? (i < 0 ? 0 : -1) : 1) + list.length) % list.length].focus();
      return;
    }
    if (typing) return;
    if (e.key.startsWith("Arrow")) { e.preventDefault(); step(e.key); return; }
    if (now.key) now.key(e);
  }, true);
  document.addEventListener("paste", (e) => {
    if (!open() || !now.paste || (e.target && e.target.tagName === "INPUT")) return;
    e.preventDefault(); now.paste(e.clipboardData ? e.clipboardData.getData("text") : "");
  });

  /* ---------- One-switch stepping ----------
     Uses the game's own scanner (SD.Access.startScan). A card can give rows: the switch picks a row first, then a button in it,
     so the 20 keys of the code pad take 9 steps at most instead of 24. */
  let scanOn = false, scanT = null, rowT = null;
  /** Before anybody plays, the supports of the signed-in player count, or those of the last player here if they use one switch. */
  function applyProfile() {
    if (!SD.Access || (SD.save.player && SD.App.mode !== "title")) return;
    let p = Acc.player();
    if (!p && !Acc.user) { const last = SD.save.players.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0]; if (last && last.access && last.access.switchScan) p = last; }
    if (p) SD.Access.apply(p);
  }
  function stopScan() { clearTimeout(scanT); clearTimeout(rowT); if (scanOn) { scanOn = false; SD.Access.stopScan(); } }
  function rescan() {
    stopScan();
    if (!SD.Access || !SD.Access.is("switchScan") || (!open() && !(SD.App.mode === "title" && Acc.state !== "off" && !$("title").hidden))) return;
    scanT = setTimeout(() => {
      const press = (b) => { scanOn = false; b.click(); if (!scanOn) rescan(); };
      const rows = now && now.rows ? now.rows().map((r) => r.filter(shown)).filter((r) => r.length) : null;
      if (!rows) {
        const list = open() ? visible(root).filter((b) => b.tagName !== "INPUT" || b.type === "checkbox") : visible($("title")).filter((b) => b.id !== "teacherBtn" && b.tagName !== "INPUT");
        const last = (b) => (b.classList.contains("acct-ear") || b.classList.contains("acct-back") ? 1 : 0);
        list.sort((a, b) => last(a) - last(b));        // reading aloud and Back come after the card's own buttons
        scanOn = list.length > 0; SD.Access.startScan(list, press);
        return;
      }
      const pickRow = () => {
        // A row is shown by its first button's parent; a row of one button is that button.
        const tops = rows.map((r) => (r.length === 1 ? r[0] : r[0].parentNode));
        scanOn = true;
        SD.Access.startScan(tops, (top) => {
          const r = rows[tops.indexOf(top)]; if (r.length === 1) { press(r[0]); return; }
          scanOn = true; SD.Access.startScan(r, (b) => { clearTimeout(rowT); press(b); });
          rowT = setTimeout(pickRow, SD.Access.current().switchScan * r.length * 2);   // twice round without a pick: the wrong row
        });
      };
      pickRow();
    }, 60);
  }

  /* ---------- The Google button ---------- */
  let script = null;
  const googleScript = () => (window.google && window.google.accounts ? Promise.resolve() : script || (script = new Promise((ok, no) => {
    const s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; s.async = true; s.onload = ok;
    s.onerror = () => { script = null; s.remove(); no(new Error("blocked")); };
    document.head.appendChild(s);
  })));
  const ownButton = (run, off) => button("", "btn white acct-google", run, { html: G + "<span>Sign in with Google</span>", off });
  let drawn = 0, redrawT = null;
  /** Our own button first. Google's script, and with it any word to Google, comes only for somebody who chose Google by tapping it. */
  function googleButton(box, tell, use) {
    const client = Acc.boot && Acc.boot.google_client_id; clearTimeout(redrawT); drawn++;
    box.innerHTML = ""; box.classList.add("acct-gbox");
    box.appendChild(ownButton(() => { if (client) drawGoogle(box, tell, false, use); else if (local) standIn(); else closedWindow(); }));
  }
  /** Draw it in box. tell(text) shows what went wrong. use(credential): something else than signing in, with the proof Google gives. A nonce is good for 5 minutes, so it is drawn afresh before that. */
  function drawGoogle(box, tell, again, use) {
    const my = ++drawn, client = Acc.boot && Acc.boot.google_client_id; clearTimeout(redrawT);
    box.innerHTML = ""; box.classList.add("acct-gbox");
    const mine = () => my === drawn && box.isConnected, wait = ownButton(() => {}, true); box.appendChild(wait);
    Promise.all([Acc.nonce(), googleScript()]).then(([nonce]) => {
      if (!mine()) return;
      let got = false, t = null;
      const closed = () => { clearTimeout(t); window.removeEventListener("focus", back); if (!got && mine()) closedWindow(); };
      const back = () => { clearTimeout(t); t = setTimeout(closed, 1500); };   // the credential comes a moment after the window goes
      const id = window.google.accounts.id;
      id.initialize({ client_id: client, nonce, auto_select: false, use_fedcm_for_button: true, callback(r) {
        got = true; clearTimeout(t); window.removeEventListener("focus", back);
        if (use) { use(r.credential); return; }
        signIn(() => Acc.google(r.credential), (m) => {
          // The answer can come after "Show this to your teacher" has covered or replaced this button: say it where it can be seen.
          if (box.isConnected && (!open() || root.contains(box))) { drawGoogle(box, tell); tell(m); }
          else if (now && now.id === "closed") signInCard("", m);
          else { UI.toast(m); A.say(m); }
        });
      } });
      box.innerHTML = "";
      const place = el("div", "acct-gsi"); box.appendChild(place);
      id.renderButton(place, { theme: "outline", size: "large", shape: "pill", text: "signin_with", width: 260,
        click_listener() { got = false; window.addEventListener("focus", back, { once: true }); clearTimeout(t); t = setTimeout(closed, 60000); } });
      redrawT = setTimeout(() => { if (mine()) drawGoogle(box, tell, true, use); }, 270000);
    }).catch((e) => {
      if (!mine()) return;
      googleButton(box, tell, use); if (again) return;
      if (e && e.code) tell(wordsFor(e)); else closedWindow();   // our server is away; or the school blocks Google's script
    });
  }
  /** Finish any kind of sign-in. fail(text) is for a try that may simply be made again. */
  async function signIn(work, fail) {
    let r;
    const was = Acc.user && Acc.user.id, during = SD.App.mode !== "title";
    sure = true;                                       // whoever has just signed in is who they are
    try { r = await work(); }
    catch (e) {
      sure = false;
      if (["account_suspended", "account_closed", "domain_blocked", "email_unverified"].includes(e.code)) stopCard(wordsFor(e));
      else if (e.note) fail(e.note);
      else fail(e.status === 0 || e.status >= 500 ? wordsFor(e) : SIGN_IN_AGAIN);   // also for slow_down: a good try still works (INTERFACE.md)
      return;
    }
    if (!r) return;                                    // the work has shown a card of its own
    if (r.ask) { roleCard(r); return; }
    if (during) {                                      // the "sign in again" card
      close();
      if (Acc.user.id !== was) SD.App.goTitle(true); else UI.toast("You are signed in again!");
      return;
    }
    if (Acc.isAdult()) {
      if (flow.code || Acc.joinCode) { flow.code = ""; adultLinkCard(); } else location.assign(TEACH);
      return;
    }
    if (flow.code) { const c = flow.code; flow.code = ""; codeCard(c, true); return; }
    if (Acc.user.needsCode || Acc.joinCode) { codeCard(Acc.joinCode); return; }
    close();
  }

  /* ---------- Cards ---------- */
  /** Google's window closed, or never opened: often the school has not allowed the game yet. */
  function closedWindow() {
    show("closed", { title: "Show this to your teacher", back: close, cls: "acct-mid", build(body) {
      add(body, el("p", "acct-big", "Your school may need to allow Snow Day. Show this to your teacher."),
        add(el("div", "acct-row"), button("Try again", "btn green", () => signInCard()), button("I have a class code", "btn", () => codeCard(""))),
        add(el("p", "acct-small"), document.createTextNode("Teachers: "), link("how to allow Snow Day at your school", "/legal/it-sheet.html")));
    } });
  }
  function signInCard(why, wrong) {
    show("signin", { title: why ? "Almost there!" : "Sign in", back: close, cls: "acct-mid", build(body) {
      add(body, el("p", "acct-big", why || "Tap the button. Then pick your school account."));
      const g = el("div"); body.appendChild(g); const tell = message(body); googleButton(g, tell);
      if (wrong) tell(wrong);
    }, quiet: !!wrong });
  }
  /** A developer's computer has no Google button: the made-up school signs in by its test names. Never on the real site. */
  function standIn() {
    show("standin", { title: "Test sign-in", back: closedWindow, cls: "acct-mid", quiet: true, focus: () => root.querySelector("input"), build(body) {
      const f = el("form", "acct-row"), i = el("input", "title-search"), b = el("button", "btn green small", "Sign in");
      i.value = "seed-student-001"; i.setAttribute("aria-label", "Test account"); i.spellcheck = false; i.autocomplete = "off"; b.type = "submit";
      add(body, el("p", "", "Only on a developer’s computer."), add(f, i, b)); const tell = message(body);
      f.onsubmit = (e) => { e.preventDefault(); busy(() => signIn(() => Acc.testSignIn(i.value.trim()), tell)); };
    } });
  }
  function stopCard(text) {
    show("stop", { title: "Let’s get help", back: close, backText: "OK", cls: "acct-mid", build(body) { body.appendChild(el("p", "acct-big", text)); } });
  }

  /** A grown-up opened a class link or typed a class code. Nothing about the account may change by that. */
  function adultLinkCard() {
    const leave = () => { Acc.joinCode = ""; close(); };
    show("adultlink", { title: "Class codes are for students", back: leave, backText: "OK", cls: "acct-mid", build(body) {
      add(body, el("p", "acct-big", `You are signed in with a grown-up account (${Acc.user.name}). Nothing was changed.`),
        el("p", "acct-big", "To let a child join, sign out first. Then the child signs in and types the code."),
        add(el("div", "acct-row"), button("Open the teacher page", "btn green", () => location.assign(TEACH)), button("Sign out", "btn white", byeCard)));
    } });
  }

  /** The question to an account that is not from a student address. */
  function roleCard(r) {
    const other = async () => { await Acc.cancelRole(); close(); };
    const send = (body, tell) => busy(() => signIn(() => Acc.role(body), tell));
    show("role", { title: "Are you a teacher or a parent?", back: other, backText: "Use a different account", cls: "acct-mid", build(body) {
      const row = el("div", "acct-col"), tell = message(body); body.insertBefore(row, body.firstChild);
      if (r.answers.includes("teacher")) row.appendChild(button("I’m a teacher", "btn green", () => adultCard(r, "teacher", send)));
      if (r.answers.includes("parent")) row.appendChild(button("I’m a parent", "btn", () => adultCard(r, "parent", send)));
      if (r.answers.includes("no")) row.appendChild(button("No, I’m here to play", "btn white", () => send({ answer: "no" }, tell)));
    } });
  }
  function adultCard(r, answer, send) {
    show("adult", { title: "One last thing", back: () => roleCard(r), cls: "acct-mid", build(body) {
      const tick = el("label", "acct-tick"), box = el("input"), words = el("span"); box.type = "checkbox";
      add(words, document.createTextNode("I am an adult, and I agree to the "), link("terms", "/legal/terms.html"), document.createTextNode(" and the "), link("privacy policy", PRIVACY), document.createTextNode("."));
      const go = button("Make my account", "btn green", () => send({ answer, adult: true, consent_version: TERMS }, tell), { off: true });
      box.onchange = () => { go.disabled = !box.checked; rescan(); };
      add(body, el("p", "acct-big", `You are signing up as a ${answer}.`), add(tick, box, words), add(el("div", "acct-row"), go));
      const tell = message(body);
    } });
  }

  /* ---------- The class code pad ---------- */
  const tidy = (t) => {
    t = String(t || ""); const m = /[?&]join=([^&#\s]+)/i.exec(t); if (m) t = m[1];
    return t.toUpperCase().split("").filter((c) => SIGNS.includes(c)).join("").slice(0, 6);
  };
  const TAP_GO = "Now tap the green Go button.";       // for children who cannot read what the button says
  const spell = (c) => c.split("").join(". ") + ".";
  const canKokoro = (text) => {
    const t = String(text || "").trim();
    if (!t || !SD.TTS) return false;
    if (SD.TTS.findPhrase && SD.TTS.findPhrase(t, "narrator")) return true;
    if (SD.TTS.resolveStitch && SD.TTS.resolveStitch(t, "narrator")) return true;
    return false;
  };
  const speakCodeChar = (c) => {
    const ch = String(c || "").toUpperCase();
    if (!/^[A-Z0-9]$/.test(ch)) return;
    if (A.playVoiceClip) A.playVoiceClip("ui:code_" + ch, "narrator", ch, { force: true, noFallback: true });
    else A.say(ch, { noFallback: true });
  };
  const speakFullCode = (c) => {
    const chars = String(c || "").toUpperCase().split("").filter((ch) => /^[A-Z0-9]$/.test(ch));
    if (!chars.length) return;
    if (A.playVoiceSequence) {
      const seq = chars.map((ch, i) => ({
        key: "ui:code_" + ch,
        path: "assets/audio/voices/ui/code_" + ch + ".mp3",
        text: ch,
        pauseAfter: i < chars.length - 1 ? 65 : 140
      }));
      seq.push({ key: "ui:acct_tap_go", path: "assets/audio/voices/ui/acct_tap_go.mp3", text: TAP_GO, pauseAfter: 0 });
      A.playVoiceSequence(seq, "narrator", { force: true, noFallback: true });
    } else {
      A.say([spell(chars.join("")), TAP_GO], { noFallback: true });
    }
  };
  /** given: a code to start with. goNow: the child typed it a moment ago, before signing in, so send it at once. */
  function codeCard(given, goNow, asStudent) {
    let code = tidy(given), slots, go, tell, keys = [], tools = [];
    const fromLink = !!given && given === Acc.joinCode;
    const draw = () => {
      slots.forEach((s, i) => { s.textContent = code[i] || ""; s.classList.toggle("on", !!code[i]); s.classList.toggle("next", i === code.length); });
      slots[0].parentNode.setAttribute("aria-label", code ? "Your code: " + spell(code) : "Your code is empty"); go.disabled = code.length < 6; go.classList.toggle("ready", code.length === 6);
    };
    const type = (c) => {
      if (code.length >= 6) return;
      code += c; tell(""); draw();
      if (code.length === 6) { speakFullCode(code); go.focus({ preventScroll: true }); rescan(); } else speakCodeChar(c);
    };
    const undo = () => { code = code.slice(0, -1); tell(""); draw(); };
    const leave = () => { Acc.joinCode = ""; close(); };
    const send = () => { if (code.length === 6) busy(() => useCode(code, tell, { asStudent })); };
    show("code", { title: fromLink ? "Is this your class code?" : "Type the class code", back: leave, cls: "acct-pad", quiet: goNow,
      focus: () => (code.length === 6 ? go : null),
      key(e) {
        if (e.repeat) { e.preventDefault(); return; }
        const c = e.key.toUpperCase();
        if (e.key === "Backspace") { e.preventDefault(); A.sfx.tap(); undo(); }
        else if (e.key === "Enter" && !(document.activeElement && document.activeElement.tagName === "BUTTON")) { e.preventDefault(); send(); }
        else if (c.length === 1 && SIGNS.includes(c)) { e.preventDefault(); A.sfx.tap(); type(c); }
        else if (/^[A-Z0-9]$/.test(c)) { e.preventDefault(); tell(`Class codes never have ${/[AEFHILMNORSX8]/.test(c) ? "an" : "a"} ${c}. Look again.`); }
      },
      paste(t) { const c = tidy(t); if (c) { code = c; tell(""); draw(); if (code.length === 6) { speakFullCode(code); go.focus(); } } },
      rows: () => [...keys, tools, [go], [root.querySelector(".acct-ear")], [root.querySelector(".acct-back")]],
      build(body, foot) {
        const line = el("div", "acct-code"); line.setAttribute("role", "img");
        slots = Array.from({ length: 6 }, () => el("i")); slots.forEach((s, i) => { if (i === 3) line.appendChild(el("b", "", "–")); line.appendChild(s); });
        body.appendChild(line); tell = message(body);
        const pad = el("div", "acct-keys"); pad.dataset.quiet = "";
        for (let r = 0; r < 4; r++) {
          const row = el("div", "acct-keyrow"); keys.push(SIGNS.slice(r * 5, r * 5 + 5).split("").map((c) => { const b = button(c, "key", () => type(c)); row.appendChild(b); return b; }));
          pad.appendChild(row);
        }
        body.appendChild(pad);
        const erase = button("Erase", "btn white small", undo); erase.dataset.quiet = ""; tools = [erase];
        go = button("Go", "btn green small acct-go", send); add(foot, erase, go); draw();
      } });
    if (goNow) send();
  }
  /** What a finished code does: join when signed in, otherwise the names of a class with picture login.
      o = {asked: the child said yes to the class, token: the yes to moving, asStudent: a grown-up's account that belongs to a child} */
  async function useCode(code, tell, o) {
    o = o || {};
    if (Acc.state === "in" && !Acc.expired) {
      if (Acc.isAdult() && !o.asStudent) { adultLinkCard(); return; }
      try {
        if (!o.asked && !Acc.klass) {                  // a child who is in a class already gets the question about moving instead
          const name = await Acc.lookUp(code, o.asStudent);
          if (name !== null || o.asStudent) { askCard(code, name, o); return; }
        }
        const r = await Acc.join(code, o.token, o.asStudent); Acc.joinCode = "";
        if (r.waiting) waitCard(); else joinedCard(r.name);
      } catch (e) {
        if (e.code === "confirm_move") moveCard(code, e.fields);
        else if (e.code === "not_signed_in") { flow.code = code; signInCard("Sign in to join your class."); }
        else if (e.code === "slow_down" && o.token) tell("You have changed classes three times today. That is enough for one day. You are still in your class, and you can move tomorrow.");
        else tell(e.code === "slow_down" && e.retry > 3600 ? "That was a lot of tries. Ask your teacher for help." : wordsFor(e));
      }
      return;
    }
    if (!Acc.boot.picture_login) { flow.code = code; Acc.joinCode = ""; signInCard("Now sign in to join your class."); return; }
    try { const r = await Acc.rosterNames(code); await pictures(); Acc.joinCode = ""; namesCard(code, r); }
    catch (e) {
      if (e.code === "code_not_found" || e.code === "not_found") {
        // The server never says whether the code is wrong or the class signs in with Google, so both ways are offered.
        flow.code = code;
        show("nopics", { title: "Let’s try another way", back: () => { flow.code = ""; codeCard(code); }, cls: "acct-mid", build(body) {
          add(body, el("p", "acct-big", "No picture cards for this code. Check the code with your teacher, or sign in with Google."));
          const g = el("div"); body.appendChild(g); const say = message(body); googleButton(g, say);
        } });
      } else tell(wordsFor(e));
    }
  }
  /** Asked before the first class is joined. name: empty when the server cannot say. */
  function askCard(code, name, o) {
    const no = () => { Acc.joinCode = ""; close(); };
    const tText = name ? `Join ${name}?` : "Join this class?";
    show("ask", { title: tText, back: null, cls: "acct-mid", build(body) {
      if (!canKokoro(tText)) $("acctHead").dataset.say = "Join this class?";
      if (o.asStudent) body.appendChild(el("p", "acct-big", "Your account is a grown-up account now. It will be a student account."));
      const row = el("div", "acct-row"); body.appendChild(row); const tell = message(body); now.back = no;
      add(row, button("Yes, join", "btn green", () => busy(() => useCode(code, tell, { asked: true, asStudent: o.asStudent }))), button("No", "btn white", no));
    } });
  }
  function moveCard(code, f) {
    const tText = `Move to ${f.to}?`;
    const bodyText = `You are in ${f.from} now. Your house and your class settings will change.`;
    show("move", { title: tText, back: null, cls: "acct-mid", build(body) {
      if (!canKokoro(tText)) $("acctHead").dataset.quiet = "";
      const pEl = el("p", "acct-big", bodyText);
      if (!canKokoro(bodyText)) pEl.dataset.quiet = "";
      body.appendChild(pEl);
      const row = el("div", "acct-row"); body.appendChild(row); const tell = message(body);
      const stay = () => { Acc.joinCode = ""; close(); };
      now.back = stay;
      add(row, button("Yes, move me", "btn green", () => busy(() => useCode(code, tell, { token: f.token }))), button("No, stay", "btn white", stay));
    } });
  }
  function joinedCard(name) {
    const done = () => { close(); if (SD.App.mode === "title") title(); };
    const tText = `You joined ${name}!`;
    if (A.sfx.cheer) A.sfx.cheer();
    show("joined", { title: tText, back: null, cls: "acct-mid", focus: () => root.querySelector(".btn.green"), build(body) {
      if (!canKokoro(tText)) $("acctHead").dataset.say = "Let's go!";
      now.back = done;
      add(body, el("p", "acct-hero", "🎉"), add(el("div", "acct-row"), button("Let’s go!", "btn green", () => { done(); play(); })));
      body.firstChild.setAttribute("aria-hidden", "true");
    } });
  }
  function waitCard() {
    show("waiting", { title: "Waiting for your teacher", back: close, backText: "OK", cls: "acct-mid", build(body) {
      body.appendChild(el("p", "acct-big", "Your teacher will let you in soon." + (Acc.user && !Acc.user.needsCode ? " You can play while you wait." : "")));
    } });
  }
  Acc.onJoined = (name) => {
    const msg = `You joined ${name}!`;
    UI.toast(msg);
    A.say(canKokoro(msg) ? msg : "Let's go!", { noFallback: true });
  };

  /* ---------- Picture login: name, then pictures. Nothing of it is stored on the computer. ---------- */
  const NAMES = 12;                                    // on one page: more is a wall for a child who cannot read
  function namesCard(code, r, note, page) {
    const pages = Math.max(1, Math.ceil(r.names.length / NAMES)), at = Math.min(page || 0, pages - 1), here = r.names.slice(at * NAMES, (at + 1) * NAMES), badges = here.some((n) => badgeOf(n.badge));
    let tiles = [], turns = [];
    const turn = (to) => { namesCard(code, r, "", to); };
    show("names", { title: note || "Tap your name", back: () => codeCard(""), cls: "acct-wide", quiet: page != null,
      rows: () => [...Array.from({ length: Math.ceil(tiles.length / 4) }, (_, i) => tiles.slice(i * 4, i * 4 + 4)), ...turns.map((b) => [b]), [root.querySelector(".acct-ear")], [root.querySelector(".acct-back")]],
      key(e) { const b = e.key === "PageDown" ? turns[turns.length - 1] : e.key === "PageUp" ? turns[0] : null; if (b && !b.disabled) { e.preventDefault(); b.click(); } },
      build(body) {
        if (!r.names.length) { body.appendChild(el("p", "acct-big", "No names here yet. Ask your teacher.")); return; }
        const say = el("p", "acct-find", badges ? "Find the shape from your card." : "Find your name.");
        say.dataset.say = (badges ? "Find the shape from your card. It is next to your name." : "Find your name.") + (pages > 1 ? " Tap the big arrow to see more names." : "");
        const list = el("div", "acct-names"); list.dataset.quiet = "";
        tiles = here.map((n) => { const b = badgeOf(n.badge);
          return list.appendChild(button("", "acct-name", () => picturesCard(code, r, n, at), { html: (b ? b.svg : "") + `<span>${esc(n.display_name)}</span>`, aria: b ? `${n.display_name}, ${b.say}` : n.display_name, say: b ? `${n.display_name.replace(/\.$/, "")}. ${b.say}.` : n.display_name })); });
        body.appendChild(say);
        if (pages === 1) { body.appendChild(list); return; }
        const arrow = (dir, to, words) => { const b = button("", "acct-turn", () => turn(to), { html: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="${dir < 0 ? "M31 7 13 24l18 17" : "M17 7l18 17-18 17"}" fill="none" stroke="currentColor" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></svg>`, aria: words, say: words, off: to < 0 || to >= pages }); b.dataset.quiet = ""; return b; };
        turns = [arrow(-1, at - 1, "Names before these"), arrow(1, at + 1, "More names")];
        const dots = el("div", "acct-dots"); dots.setAttribute("role", "img"); dots.setAttribute("aria-label", `Page ${at + 1} of ${pages}`);
        for (let i = 0; i < pages; i++) dots.appendChild(el("i", i === at ? "on" : ""));
        add(body, add(el("div", "acct-book"), turns[0], list, turns[1]), dots);
      } });
  }
  function picturesCard(code, r, who, page) {
    const most = r.taps === 4 || r.pin_length === 4 ? 4 : 3, picked = []; let slots, go, undo, tell;
    const draw = () => {
      slots.forEach((s, i) => { const p = picked[i]; s.innerHTML = p ? art(p) : ""; s.classList.toggle("on", !!p); s.classList.toggle("next", i === picked.length); });
      slots[0].parentNode.setAttribute("aria-label", `${picked.length} of ${most} pictures picked`);
      undo.disabled = !picked.length; go.disabled = picked.length < 3; go.classList.toggle("ready", picked.length === most);    // an older card may have three pictures in a class of four
    };
    const pick = (p) => { if (picked.length >= most) return; picked.push(p.id); tell(""); draw();
      if (picked.length >= 3) A.say([p.say + ".", picked.length === most ? TAP_GO : "Is that all? Then tap the green Go button."]);
      if (picked.length === most) { go.focus({ preventScroll: true }); rescan(); } };
    const send = () => busy(() => signIn(async () => {
      try { return await Acc.rosterSignIn(code, who.handle, picked.slice()); }
      catch (e) {
        picked.length = 0; draw();
        if (e.code === "locked") { lockedCard(); return null; }
        if (e.code === "names_again") { namesCard(code, await Acc.rosterNames(code), "Tap your name one more time"); return null; }
        if (e.code === "wrong_pictures") { const n = +e.fields.tries_left || 0; throw { note: "Not quite. Look at your card and try again." + (n ? ` ${n} ${n === 1 ? "try" : "tries"} left.` : "") }; }
        throw { note: wordsFor(e) };
      }
    }, tell)).then(draw);
    show("pictures", { title: `Hi, ${who.display_name}${/\.$/.test(who.display_name) ? "" : "."} Tap your pictures in order`, back: () => namesCard(code, r, "", page), backText: "Not me", cls: "acct-wide",
      rows: () => [...root.querySelectorAll(".acct-picrow")].map((x) => [...x.children]).concat([[undo], [go], [root.querySelector(".acct-ear")], [root.querySelector(".acct-back")]]),
      build(body, foot) {
        const mine = badgeOf(who.badge); if (mine) $("acctHead").insertAdjacentHTML("afterbegin", mine.svg);      // a wrong tap shows at once
        $("acctHead").dataset.say = "Tap your pictures in order.";
        const line = el("div", "acct-slots"); line.setAttribute("role", "img"); slots = Array.from({ length: most }, () => el("i")); add(line, ...slots);
        body.appendChild(line); tell = message(body);
        const grid = el("div", "acct-pics"); grid.dataset.quiet = "";
        for (let k = 0; k < 12; k += 6) {
          const row = el("div", "acct-picrow");
          PICTURES.slice(k, k + 6).forEach((p) => row.appendChild(button("", "acct-pic", () => pick(p), { html: `${art(p.id)}<small>${esc(p.say)}</small>`, aria: p.say, say: p.say })));
          grid.appendChild(row);
        }
        body.appendChild(grid);
        undo = button("Undo", "btn white small", () => { picked.pop(); draw(); }); undo.dataset.quiet = "";
        go = button("Go", "btn green small acct-go", send); add(foot, undo, go); draw();
      } });
  }
  function lockedCard() {
    show("locked", { title: "Ask your teacher to unlock your card", back: close, backText: "OK", cls: "acct-mid", build(body) { body.appendChild(el("p", "acct-big", "Your card is resting. Your teacher can open it again.")); } });
  }

  /* ---------- Playing ---------- */
  function play() {
    const p = Acc.player();
    if (Acc.isAdult()) { gradeCard(true); return; }
    if (!Acc.hasGrade() && Acc.connected && !(p && Acc.klass)) { gradeCard(false); return; }
    if (p) { Acc.fit(); SD.App.enterHub(p); } else dress(0);
  }
  function dress(grade) {
    const s = Acc.config && Acc.config.settings;
    SD.App.dressUp({ name: Acc.user.name, grade: grade || (s && s.appearance_grade) || 3 }, (look) => Acc.makePlayer(look, grade));
  }
  /** A child without a class picks once. A grown-up testing the game picks each time. */
  function gradeCard(adult) {
    let g = 0, go;
    show("grade", { title: adult ? "Play as which grade?" : "What grade are you in?", back: close, cls: "acct-mid", build(body, foot) {
      const row = el("div"); body.appendChild(row);
      if (!adult) body.appendChild(el("p", "acct-big", "You pick this one time."));
      const tell = message(body);
      const draw = () => { UI.gsButtons(row, "grade", g, (v) => { g = v; draw(); go.disabled = false; go.focus({ preventScroll: true }); rescan(); }); };
      go = button(adult ? "Play" : "Yes, that’s me", "btn green small acct-go", () => busy(async () => {
        const p = Acc.player();
        if (!adult) { try { await Acc.pickGrade(g); } catch (e) { tell(wordsFor(e)); return; } }
        else if (p) SD.save.updatePlayer(p, { grade: g });
        close();
        if (p) { Acc.fit(); SD.App.enterHub(p); } else dress(g);
      }), { off: true });
      foot.appendChild(go); draw();
    } });
  }
  /** Nobody can press Play while the last things are sent (8 seconds at most). */
  async function signOutNow() {
    show("leaving", { title: "Signing out…", back: null, cls: "acct-mid", quiet: true, build(body) { body.appendChild(el("p", "acct-big", "One moment.")); } });
    await Acc.signOut(); close();
  }
  function byeCard() {
    show("bye", { title: "Sign out?", back: close, backText: "No, stay", cls: "acct-mid", build(body) {
      add(body, el("p", "acct-big", Acc.player() ? (Acc.connected ? "Your player is saved. Sign in again to get it back, on any computer." : "Not connected. What is not sent yet stays locked on this computer until you sign in here again.") : "You can sign in again any time."));
      add(body, add(el("div", "acct-row"), button("Yes, sign out", "btn red", () => busy(async () => {
        if (SD.App.mode !== "title") { close(); await SD.App.goTitle(true); }   // the town must not run without its player
        await signOutNow();
      }))));
    } });
  }
  /** The sign-in ran out during play. The game goes on behind it. */
  let laterUntil = 0;
  function againCard() {
    const later = () => { laterUntil = Date.now() + 10 * 60000; close(); };
    show("again", { title: "Sign in again", back: later, backText: "Keep playing", cls: "acct-mid", build(body) {
      add(body, el("p", "acct-big", "Your snow day is safe on this computer."));
      const g = el("div"); body.appendChild(g); const tell = message(body); googleButton(g, tell);
      if (Acc.boot && Acc.boot.picture_login) body.appendChild(button("I have a class code", "btn", () => codeCard("")));
    } });
  }

  /* ---------- The title screen ---------- */
  const box = el("div", "acct-title"); box.id = "acctBox"; box.hidden = true;
  $("playerGrid").parentNode.insertBefore(box, $("playerGrid"));
  let asGuest = false, drawnAs = "";
  /** Called whenever the title is drawn (main.js) and whenever the account changes. */
  function title() {
    const T = $("title"), s = Acc.state; Acc.retry();
    const me = s === "in" && !(Acc.user.needsCode && asGuest), out = s === "out" || (s === "in" && Acc.user.needsCode && asGuest);
    const guests = !Acc.boot || Acc.boot.guest_play !== false, undone = s !== "in" && Acc.unfinished();
    if (!Acc.fresh()) return;
    T.classList.toggle("acct-wait", s === "wait"); T.classList.toggle("acct-me", me); T.classList.toggle("acct-out", out); T.classList.toggle("acct-noguest", out && !guests);
    box.hidden = s === "off" && !undone;
    if (open()) return;                                // drawn when the card closes
    if (s === "in" && Acc.expired) { Acc.leave(); return; }   // whoever is here next must sign in; Acc.leave draws this again
    box.innerHTML = ""; drawn++; clearTimeout(redrawT);
    if (undone) notYet(undone);
    if (s === "wait") box.appendChild(el("p", "acct-big", "Getting ready…"));
    else if (me) mine();
    else if (undone) { if (guests) box.appendChild(el("p", "acct-or", "Or play on this computer")); }   // no new sign-in before the old one is over
    else if (out) signedOut(guests);
    if (s === "off" || s === "wait") { if (undone && drawnAs !== "undone") { drawnAs = "undone"; A.say(textOf(box), { noFallback: true }); } return; }
    const tag = (undone ? "undone" : s + sure) + (Acc.user ? Acc.user.id + Acc.user.needsCode : "") + asGuest;
    if (tag !== drawnAs) { drawnAs = tag; if (undone || (s === "in" && !out)) A.say(textOf(box), { noFallback: true }); }
    applyProfile(); rescan();
    if (Acc.joinCode && SD.App.mode === "title" && !asks()) { if (Acc.isAdult()) adultLinkCard(); else codeCard(Acc.joinCode); }
  }
  /** "Sign out" was pressed, but the server has not heard of it. who = 2: a grown-up, whose pages would still open for the next person. */
  function notYet(who) {
    const w = el("div", "acct-undone"), m = el("div"); w.setAttribute("role", "alert");
    add(w, el("p", "acct-big", "You are NOT signed out yet."),
      el("p", "", Acc.closed ? "Snow Day is closed for sign-ins right now, so it could not end yours. It does that by itself when it opens again. To be sure now, close this browser." : who === 2 ? "Snow Day could not be reached. Connect to the internet and press Try again, or close this browser. Until then your class pages could be opened again on this computer." : "There is no internet. Ask a grown-up: press Try again when it is back, or close this browser."),
      add(el("div", "acct-row"), button("Try again", "btn green", () => { tell(""); Acc.tryOut().then(() => { if (Acc.unfinished()) tell("Still not connected."); }); })), m);
    const tell = message(m); box.appendChild(w);
  }

  /* ---------- "Are you ...?" ----------
     Computers and tablets are shared, and a child who walks away does not sign out. So a page that starts with somebody signed in
     first asks who is there. At the start only (the owner, 12-23). Only children are asked: a grown-up's sign-in ends by itself. */
  let sure = false;                                    // sure: this child has answered yes, or has just signed in
  const asks = () => !sure && Acc.state === "in" && !Acc.isAdult();
  function signedOut(guests) {
    const save = el("p", "acct-save"); add(save, document.createTextNode((Acc.wasEnded ? "Sign in again to get your player back. " : "") + "Sign in, and your character, coins and house are saved to your account. Players without a sign-in are saved on this computer only. "), link("Privacy", PRIVACY));
    const row = el("div", "acct-row"), g = el("div"); const signedAlready = Acc.state === "in";
    if (!signedAlready) row.appendChild(g);
    row.appendChild(button("I have a class code", "btn", () => codeCard(Acc.joinCode), { ic: "🎫" }));
    save.dataset.say = "Do you have a card from your teacher? Tap the button with the ticket." + (guests ? " Or tap the red button to play as a guest." : "");   // for the ear: short, and by the pictures
    const m = el("div"); add(box, earButton(box), save, row, m); const tell = message(m);
    if (!signedAlready) googleButton(g, tell);
    if (guests) box.appendChild(el("p", "acct-or", "Or play on this computer"));
  }
  function mine() {
    const p = Acc.player(), adult = Acc.isAdult(), card = el("div", "acct-mine"), words = el("div", "acct-hi");
    const ttsReady = !(SD.TTS && SD.TTS.status && !SD.TTS.status().manifestLoaded);
    const applyLateKokoro = (node, txt, fallbackSay, quiet) => {
      if (ttsReady) {
        if (!canKokoro(txt)) {
          if (quiet) node.dataset.quiet = "";
          else if (fallbackSay) node.dataset.say = fallbackSay;
        }
        return;
      }
      if (SD.TTS && SD.TTS.waitReady) {
        SD.TTS.waitReady(1500).then(() => {
          if (!node.isConnected) return;
          if (!canKokoro(txt)) {
            if (quiet) node.dataset.quiet = "";
            else if (fallbackSay) node.dataset.say = fallbackSay;
          }
        });
      }
    };
    if (asks()) {
      const qAsk = `Are you ${Acc.firstName()}?`;
      const askEl = el("p", "acct-name-big", qAsk);
      applyLateKokoro(askEl, qAsk, "Welcome back!", false);
      const yesLabel = "Yes, I’m " + Acc.firstName();
      const yesBtn = button(yesLabel, "btn", () => { sure = true; drawnAs = ""; title(); });
      applyLateKokoro(yesBtn, yesLabel, "Yes, that’s me.", false);
      add(box, earButton(box, { noFallback: true }), askEl);
      add(box, add(el("div", "acct-row acct-who"), yesBtn, button("No, I’m not", "btn", signOutNow))); return;
    }
    if (p) { const i = el("img"); i.alt = ""; i.src = SD.Kid.portrait(p.look, 160); card.appendChild(i); }
    const greetText = adult ? `Hi, ${Acc.user.name}`.replace(/\w$/, "$&!") : `Hi, ${Acc.firstName()}!`;
    const greetEl = el("p", "acct-name-big", greetText);
    applyLateKokoro(greetEl, greetText, "Hi, friend!", false);
    words.appendChild(greetEl);
    if (Acc.klass) {
      const klEl = el("p", "", Acc.klass.name);
      applyLateKokoro(klEl, Acc.klass.name, "", true);
      words.appendChild(klEl);
    }
    if (Acc.notice) words.appendChild(el("p", "", Acc.notice));
    if (Acc.waiting && !Acc.klass) words.appendChild(el("p", "", "Waiting for your teacher to let you in."));
    if (p || !Acc.connected) { const s = el("p", Acc.connected ? "acct-saved" : "acct-off", saveWord()); s.id = "acctSaved"; words.appendChild(s); }
    card.appendChild(words); box.appendChild(earButton(box, { noFallback: true })); box.appendChild(card);
    const row = el("div", "acct-row"), low = el("div", "acct-row"); add(box, row, low);
    if (adult) {
      add(row, button("Open the teacher page", "btn green", () => location.assign(TEACH)), button("Teacher test play", "btn", play));
      if (Acc.user.approval === "pending") low.appendChild(button("I’m a student, I have a class code", "btn white small", () => codeCard("", false, true)));
      low.appendChild(button("Sign out", "btn white small", byeCard));
      return;
    }
    if (Acc.user.needsCode) {
      row.appendChild(button("Type my class code", "btn green", () => codeCard("")));
      if (Acc.boot.guest_play !== false) row.appendChild(button("Play on this computer", "btn", () => { asGuest = true; UI.renderTitle(SD.App.enterHub); title(); }));
    } else {
      row.appendChild(button("Play", "btn green acct-play", play));
      if (!Acc.klass && Acc.connected) row.appendChild(button("Type my class code", "btn", () => codeCard("")));
    }
    low.appendChild(button("Not you?", "btn white small", byeCard, { aria: "Not you? Sign out" }));
  }
  /** The kid beside the title card is the signed-in player's. */
  function refreshKid() {
    asGuest = false;
    if (SD.App.mode !== "title" || !SD.App.kid) return;
    UI.renderTitle(SD.App.enterHub); title();
    const p = Acc.player(); SD.App.kid.setLook(p ? p.look : SD.Kid.randomLook()); if (SD.App.kid.setGrade) SD.App.kid.setGrade((p && p.grade) || 3);
  }
  let who = null;
  Acc.onChange(() => {
    const id = Acc.user ? Acc.user.id + Acc.user.needsCode : "";
    if (SD.App && SD.App.mode === "title") { if (id !== who) refreshKid(); else title(); }
    if (!Acc.expired) laterUntil = 0;
    who = id; tick();
  });

  /* ---------- During play: one small line, and signing out from the sound menu ---------- */
  const OFFLINE = "Not connected. Saved here for now";
  /** Where the save is, in a few words, from SD.Sync.state. */
  function saveWord() {
    const w = SD.Sync ? SD.Sync.state.word : "off";
    if (Acc.expired || w === "signin") return "Sign in to save";
    if (!Acc.connected || w === "offline") return OFFLINE;
    return { saved: "Saved", saving: "Saving…", device: "Saved here for now" }[w] || "";
  }
  let lineWords = ""; const line = el("div", "acct-line"); line.id = "acctLine"; line.hidden = true; line.setAttribute("role", "status"); document.body.appendChild(line);
  const out = el("div", "mix-row acct-mix"), whoAmI = el("span", "acct-mixname"); out.hidden = true;
  add(out, whoAmI, button("Sign out", "btn white small", () => { $("audioMixer").hidden = true; byeCard(); })); $("audioMixer").appendChild(out);
  /* D89: a child with pictures ties a Google account to the same player, so that nobody becomes two students (finding B9). It stands here and not
     on the title, where it would only be one more button for a child who cannot read. Asked once for each sign-in. */
  const addGoogle = el("div", "mix-row acct-mix"); addGoogle.id = "acctAddGoogle"; addGoogle.hidden = true; out.after(addGoogle);
  let tied = null, tiedFor = "";
  const REFUSED = { google_has_player: "This Google account has a Snow Day player already. Tell your teacher: they can make the two one.", google_taken: "This Google account belongs to somebody else. Nothing was changed.", google_not_for_players: "That is not a student’s Google account. Pick your own school account.",
    link_waiting: "You have asked already. Your teacher still has to say yes.", has_google: "You can sign in with Google already.", family_class: "Google cannot be added in this class." };
  function askTied() {
    const id = Acc.state === "in" && !Acc.isAdult() && Acc.connected && Acc.boot && Acc.boot.google_client_id && Acc.klass ? Acc.user.id : "";
    if (id === tiedFor) return;
    tiedFor = id; tied = null; if (id) Acc.googleLink().then((r) => { if (tiedFor === id) { tied = r; drawTied(); } }, () => {});
  }
  function drawTied() {
    addGoogle.innerHTML = "";
    if (tied && tied.waiting) addGoogle.appendChild(el("span", "acct-mixname", "Google: your teacher still has to say yes"));
    else if (tied && tied.can_ask) add(addGoogle, el("span", "acct-mixname", "Sign in with Google too?"), button("Add Google", "btn white small", () => { $("audioMixer").hidden = true; tieCard(); }));
  }
  function tieCard() {
    show("tie", { title: "Add your Google account", back: close, cls: "acct-mid", build(body) {
      add(body, el("p", "acct-big", "Then you can sign in with Google or with your card. It is the same player. Your teacher has to say yes first."));
      const g = el("div"); body.appendChild(g); const tell = message(body);
      const use = (credential) => busy(async () => {
        try { tied = Object.assign({}, tied, { can_ask: false, waiting: await Acc.askGoogle(credential) }); drawTied(); }
        catch (e) { googleButton(g, tell, use); tell(REFUSED[e.code] || (e.status === 0 ? wordsFor(e) : SIGN_IN_AGAIN)); return; }
        show("tied", { title: "Your teacher will say yes soon", back: close, backText: "OK", cls: "acct-mid", build(b2) { b2.appendChild(el("p", "acct-big", "Use your card until then. Nothing else has changed.")); } });
      });
      googleButton(g, tell, use);
    } });
  }
  function tick() {
    const mode = SD.App ? SD.App.mode : "title", on = mode !== "title" && mode !== "create" && Acc.playing();
    /* On the playing screen only what is out of the ordinary; "Saved" and "Saving…" stand on the title and in the sound menu. */
    const state = Acc.user ? saveWord() : "", low = $("acctSaved");
    if (low && low.textContent !== state) { low.textContent = state; low.className = /^(Sign|Not)/.test(state) ? "acct-off" : "acct-saved"; }
    const words = !on ? "" : [Acc.isAdult() ? "Teacher test play" : "", /^(Sign|Not)/.test(state) ? state : ""].filter(Boolean).join(" · ");
    if (lineWords !== words) { lineWords = line.textContent = words; line.hidden = !words; if (SD.Notices && /^(Sign|Not)/.test(state) && words) lineIcon(state[0] === "S"); else delete line.dataset.ic; }
    askTied(); addGoogle.hidden = !Acc.user || mode === "game" || !addGoogle.firstChild;
    out.hidden = !Acc.user || mode === "game"; const mine = Acc.user ? Acc.user.name + (state ? " · " + state : "") : ""; if (whoAmI.textContent !== mine) whoAmI.textContent = mine;
    if (on && mode === "hub") {
      if (Acc.fitLater) Acc.fit();
      const free = !open() && !SD.E.paused && !$("dock").hidden && !(SD.Town.isIntro && SD.Town.isIntro()) && ["settings", "accessModal", "roamModal", "townMap", "confirm", "audioHub", "goalsModal", "yardSpotModal", "townCard", "remediationModal"].every((id) => $(id).hidden);
      if (Acc.expired && free && Date.now() > laterUntil) againCard();
    }
  }
  setInterval(tick, 700);

  /* ---------- Notices for a signed-in child (the others are in notices.js, which calls more() every second) ---------- */
  const N = SD.Notices, OFF = "The internet is resting. Keep playing! Your coins are safe on this computer.", ON = "We are back! Your coins are saved.",
    ENDED = "Your sign-in is over. Your coins are safe on this computer. Ask your teacher to help you sign in again.";
  /** The small line during play gets a picture and its own speaker. */
  function lineIcon(over) { line.dataset.ic = over ? "🔑" : "☁️"; N.ear(line, over ? ENDED : OFF); }
  /** D80: coins and things start again when the pilot ends. Once on a device. The server knows no last day yet, so there is no reminder in the last week. */
  const ONCE = "snowDay.notices.v1";
  function testNotice() {
    if (!Acc.klass || (window.SD_TOWN_TEST || {}).noIntro || SD.Town.needsTour(SD.save.player)) return;
    try { if (localStorage.getItem(ONCE)) return; localStorage.setItem(ONCE, '{"test":1}'); if (!localStorage.getItem(ONCE)) return; } catch (e) { return; }
    N.ask("We are trying out Snow Day!", "When the test is over, your coins and things start again. You keep a special badge, and one thing to share.", "OK!", { no: null, kind: "green", pic: N.pic("🪙🧢 ➜ 🔄<br>🏅🎁 ➜ 💙"), ic: "👍" });
  }
  let wasOff = false;
  if (N) N.more = (calm) => {                          // calm: for how many seconds nothing has gone on in the town
    if (!Acc.playing() || Acc.isAdult()) { wasOff = false; return; }
    const w = SD.Sync ? SD.Sync.state.word : "";
    if (!$("qCard").classList.contains("open") && !A.isSpeaking()) {
      if (!wasOff && !Acc.expired && (!Acc.connected || w === "offline")) { wasOff = true; N.tell(OFF); }
      else if (wasOff && Acc.connected && w === "saved") { wasOff = false; UI.toast(ON); N.tell(ON); }
    }
    if (calm >= 10) testNotice();
  };

  SD.AccountUI = { title, get PICTURES() { return PICTURES; }, SIGNS, get screen() { return now ? now.id : null; } };
})(window.SD);

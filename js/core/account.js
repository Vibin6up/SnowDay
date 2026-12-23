/* Snow Day core: who is signed in (P-11). Every server call for accounts is here; the screens are in account_ui.js.
   Those screens are fetched only where the site has accounts (loadScreens), so index.html does not name them.
   The calls are described in server/INTERFACE.md. Any answer but a good one means "play as today": nothing in this file
   may stop or slow down the game. Never log anything from here, and keep an adult's address out: it is dropped in take(). */
(function (SD) {
  "use strict";
  const BASE = "/api/v1", MARK = "snowDay.account.v1", TAG = "acct-";
  /* The one place for the call "which class is this code?" (D94). While the server does not have it, a code joins at once. */
  const LOOKUP = { method: "POST", path: "/me/class/look", ask: (code, asStudent) => (asStudent ? { code, i_am_student: true } : { code }), read: (r) => (r.class && r.class.name) || null };
  /* The marker is all this file stores. No name, address or code:
     {on: this site has accounts, id: account signed in here, until: when its sign-in ends, adult, wait: asked to join a class,
     ended: its sign-in ran out, out: signed out here, the server not told yet, none: when this site had no server at all} */
  const readMark = () => { try { return JSON.parse(localStorage.getItem(MARK)) || {}; } catch (e) { return {}; } };
  const mark = (fields) => { try { localStorage.setItem(MARK, JSON.stringify(Object.assign(readMark(), fields))); } catch (e) { /* private window */ } };

  const A = {
    state: "off",        // "wait" (asking the server) | "off" (no accounts: today's game) | "out" | "in"
    boot: null,          // GET /bootstrap
    user: null,          // {id, role, approval, name, needsCode}
    klass: null,         // {id, name}
    notice: null,        // the server's sentence for this person
    config: null,        // {version, settings, skills} of GET /me/config: students only. No question grade is in it (D73)
    connected: true,     // false: the server cannot be reached now
    expired: false,      // the sign-in ran out during play
    joinCode: "",        // from a ?join= link, until it is used
    wasEnded: false,     // the last sign-in on this computer ran out
    waiting: false       // asked to join a class, the teacher has not answered
  };
  let csrf = "", etag = "", booting = null, bootAt = 0, beats = 0;
  const listeners = [];
  const pageReady = new Promise((r) => { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", r); else r(); });   // the save is loaded by then
  const changed = () => listeners.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
  A.onChange = (fn) => { listeners.push(fn); };

  // The code of a ?join= link leaves the address bar before anything else happens, so nobody can read or bookmark it there.
  (function () {
    try {
      const u = new URL(location.href), c = u.searchParams.get("join");
      if (c == null) return;
      A.joinCode = c.slice(0, 40); u.searchParams.delete("join");
      history.replaceState(null, "", u.pathname + u.search + u.hash);
    } catch (e) { /* an address that cannot be read has no code */ }
  })();

  /* The server's sign-in cookie cannot be seen from here. This one says nothing but "yes", and goes when that one goes: at the end
     of its time, or when the browser closes (a sign-in of up to 12 hours, server/INTERFACE.md). */
  const HERE = "sd_here=1";
  const here = () => document.cookie.split("; ").includes(HERE);
  const setHere = (until) => { document.cookie = HERE + "; path=/; SameSite=Lax" + (until > Date.now() + 12.2 * 36e5 ? "; expires=" + new Date(until).toUTCString() : ""); };

  /** One call. Resolves to the reply's body; rejects with {code, status, fields, retry}. status 0 = no answer. */
  async function send(method, path, body, ms) {
    const headers = {}, stop = new AbortController(), t = setTimeout(() => stop.abort(), ms || 15000);
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (csrf) headers["X-SD-CSRF"] = csrf;
    if (path === "/me/config" && etag) headers["If-None-Match"] = etag;
    let res, data = null;
    try {
      res = await fetch(BASE + path, { method, headers, credentials: "same-origin", cache: "no-store", signal: stop.signal, body: body === undefined ? undefined : JSON.stringify(body) });
      const text = res.status === 204 || res.status === 304 ? "" : await res.text();
      if (text) try { data = JSON.parse(text); } catch (e) { data = undefined; }   // a page of the host, not our server
    } catch (e) { throw { code: "offline", status: 0 }; } finally { clearTimeout(t); }
    if (res.status === 304) return null;
    if (res.ok && data !== undefined) { if (path === "/me/config") etag = res.headers.get("ETag") || ""; return data; }
    const err = (data && data.error) || { code: res.status === 404 ? "no_server" : "" };
    throw { code: err.code || "server_error", status: res.ok ? 502 : res.status, fields: err.fields || {}, retry: +err.retry_after || 0 };
  }
  /** As send, for somebody signed in. Another tab may have signed in again: the same person's call goes once more with the new proof. */
  async function call(method, path, body) {
    try { return await send(method, path, body); }
    catch (e) {
      if (e.code !== "forbidden" || body === undefined || !A.user) throw e;
      const old = csrf, me = await send("GET", "/me");
      if (me.user.id !== A.user.id || me.csrf === old) throw e;
      csrf = me.csrf;
      return send(method, path, body);
    }
  }

  /* ---------- Who is it ---------- */
  A.isAdult = () => !!A.user && A.user.role !== "student";
  /** Is p the local profile of an account (anybody's), not a guest player? */
  A.isAccount = (p) => !!p && String(p.id).startsWith(TAG);
  /** The signed-in person's own profile on this computer, or null. */
  A.player = () => (A.user && SD.save.players.find((p) => p.id === TAG + A.user.id)) || null;
  /** Is the signed-in person playing now, as themselves? */
  A.playing = () => !!A.user && !!SD.save.player && SD.save.player.id === TAG + A.user.id;
  /** Which players the title screen may show: signed in only your own, otherwise only guests. */
  A.onTitle = (p) => (A.user && A.user.needsCode !== true ? p.id === TAG + A.user.id : !A.isAccount(p));
  A.firstName = () => (A.user ? A.user.name.split(" ")[0] : "");

  function take(me) {
    const u = me.user;
    csrf = me.csrf; etag = "";
    A.user = { id: u.id, role: u.role, approval: u.approval, name: String(u.display_name || "Player"), needsCode: !!u.needs_code };
    A.klass = me.class ? { id: me.class.id, name: me.class.name } : null;
    A.notice = me.notice || null;
    A.state = "in"; A.expired = A.wasEnded = false; A.connected = true;
    if (A.klass) A.waiting = false;
    const s = me.session || {}, until = Math.min(s.expires_at || 0, s.idle_expires_at || Infinity);
    setHere(s.expires_at); mark({ on: 1, id: u.id, until, adult: u.role !== "student", wait: A.waiting, out: undefined, ended: undefined });
  }
  async function settle(me) {
    if (!A.user || A.user.id !== me.user.id) { A.config = null; A.waiting = readMark().id === me.user.id && !!readMark().wait; }
    take(me); A.fit();                                 // a player that was put away gets the name back
    await config();
    changed();
  }
  async function config() {
    if (!A.user || A.isAdult() || A.user.needsCode) return;
    try { const c = await call("GET", "/me/config"); if (c) { A.config = c; A.fit(); } }
    catch (e) { trouble(e); }
  }
  /** What a failed call says about the connection. */
  function trouble(e) {
    // The marker forgets the account at once: a reload without the server must not let the next child go on as this one.
    if (e.code === "not_signed_in") { A.expired = true; mark({ id: undefined, until: undefined, ended: 1 }); }
    else if (e.status === 0 || e.status >= 500) A.connected = false;
  }

  /* ---------- The local profile ----------
     Until the account save package takes over, a signed-in player is an ordinary saved player with the id "acct-<account>". */
  const FITS = ["name", "grade", "subject", "lockedByTeacher", "access"];
  const ACCESS = ["blind", "voice", "dyslexia", "largePrint", "highContrast", "colorblind", "switchScan", "untimed", "sensoryCalm", "captions"];
  const looksLike = () => (A.config && A.config.settings && A.config.settings.appearance_grade) || null;
  /** Has the grade for the character's size been settled, by the class or by the child's one pick? */
  A.hasGrade = () => !!looksLike();
  /** Bring the profile in line with the class: name, size of the character, subjects, supports. Not in the middle of a game. */
  A.fit = function () {
    const p = A.player(); if (!p) return;
    if (SD.App && SD.App.mode === "game") { A.fitLater = true; return; }
    A.fitLater = false;
    const state = () => JSON.stringify(FITS.map((k) => p[k])), was = state(), c = A.config, s = c && c.settings;
    if (A.connected) p.name = A.user.name.slice(0, 14);
    p.lockedByTeacher = true;                          // no grade picker in town
    if (s) {
      if (s.appearance_grade) p.grade = s.appearance_grade;
      const m = !!(c.skills && c.skills.math), e = !!(c.skills && c.skills.ela);
      p.subject = m === e ? "both" : m ? "math" : "ela";
      const acc = {}; ACCESS.forEach((k) => { if (k in s) acc[k] = s[k]; });
      p.access = SD.save.normAccess(Object.assign({}, p.access, acc));
    }
    if (state() === was) return;
    SD.save.persist();                                 // save.js adds this to what other tabs have saved
    if (!A.playing()) return;
    if (SD.Access) SD.Access.apply(p);
    SD.UI.setPlayerChip(p); SD.UI.setCoins(p.coins);
    if (SD.UI.onGradeChanged) SD.UI.onGradeChanged(p);
  };
  /** First time on this computer: make the profile. */
  A.makePlayer = function (look, grade) {
    const p = SD.save.normPlayer({ id: TAG + A.user.id, name: A.user.name, look, grade: looksLike() || grade, subject: "both", lockedByTeacher: true });
    SD.save.players.push(p); SD.save.persist(true); A.fit();
    return p;
  };
  /* ---------- Put away ----------
     Until accounts are saved on the server, this computer has the only copy of a child's progress. So signing out never deletes it:
     the player is put away, no title shows it (onTitle), and it comes back when the same account signs in here.
     Name, supports and notes to the teacher are taken out; they come back from the server. */
  const isAway = (id, at) => String(id).startsWith(TAG) && id !== at;
  const bare = (p) => { p.name = "Player"; p.classId = null; p.access = SD.save.normAccess(null); };
  function putAway() {
    const S = SD.save, p = A.player(); if (!p) return;
    if (S.player === p) S.player = null;
    bare(p); S.settings.teacherAlerts = (S.settings.teacherAlerts || []).filter((a) => a.playerId !== p.id);
    S.persist(true);
  }
  /**
   * The same for what save.js keeps beside the players: the newest changes, and the spare copy of the day. Runs before the save is
   * loaded, too: that puts away the player of a sign-in that ran out. Guests are not touched.
   */
  function scrub() {
    const KEY = "snowDay.v1", BAK = "snowDay.v1.bak", m = readMark(), at = m.id && !m.out ? TAG + m.id : "";
    try {
      const raw = localStorage.getItem(KEY); if (!raw || !(raw + (localStorage.getItem(BAK) || "")).includes(TAG)) return;
      const save = JSON.parse(raw); if (!Array.isArray(save.players) || (save.w && save.w.f !== 1)) return;
      const kept = new Set(save.players.map((p) => p.id));
      const notes = (s) => { if (s && Array.isArray(s.teacherAlerts)) s.teacherAlerts = s.teacherAlerts.filter((a) => !isAway(a.playerId, at)); };
      const clean = (d) => {
        d.players = d.players.filter((p) => !isAway(p.id, at) || kept.has(p.id)); notes(d.settings);
        d.players.forEach((p) => { if (isAway(p.id, at)) bare(p); });
        (d.d || []).forEach((e) => {                   // {c: {p: {player: [before, after]}, s: [before, after]}}. "before" null = a new player, "after" null = taken off
          Object.keys(e.c.p || {}).forEach((id) => {
            const c = e.c.p[id]; if (!isAway(id, at) || c[1] === null) return;
            if (!kept.has(id)) delete e.c.p[id];
            else if (c[0] == null) bare(c[1]);
            else c.forEach((x) => { delete x.name; delete x.access; });
          });
          (e.c.s || []).forEach(notes);
        });
        return JSON.stringify(d);
      };
      const text = clean(save); if (text !== raw) localStorage.setItem(KEY, text);
      const bak = localStorage.getItem(BAK), i = bak ? bak.indexOf("|") : -1;
      if (i > 0 && bak.includes(TAG)) localStorage.setItem(BAK, bak.slice(0, i + 1) + clean(JSON.parse(bak.slice(i + 1))));
    } catch (e) { /* a save that cannot be read is for save.js to handle */ }
  }

  /* ---------- Start, and staying in touch ---------- */
  /* 127.0.0.1 is where the test tools serve the plain files, with no server behind them; the local server is "localhost". */
  const possible = /^https?:$/.test(location.protocol) && location.hostname !== "127.0.0.1";
  /* The screens (account_ui.js and its styles) are fetched only where accounts are on: everybody else's first visit stays small. */
  let screens = null;
  /* Browsers keep js/ and css/ for a year on the real site (tools/make_web.py), so these links need its ?v=<build> as well. */
  const stamped = (file) => { const m = document.querySelector('meta[name="snowday-build"]'); return m ? `${file}?v=${m.content}` : file; };
  const loadScreens = () => screens || (screens = new Promise((ok, no) => {
    const css = (href, first) => new Promise((done) => {
      const l = document.createElement("link"); l.rel = "stylesheet"; l.href = stamped(href); l.onload = l.onerror = done;
      // tokens.css goes in front: the game's own style.css uses some of the same names, and must win
      if (first) document.head.insertBefore(l, document.querySelector("link[rel=stylesheet]")); else document.head.appendChild(l);
    });
    const s = document.createElement("script"); s.src = stamped("js/core/account_ui.js");
    s.onerror = () => { screens = null; s.remove(); no({ code: "offline", status: 0 }); }; s.onload = ok;
    Promise.all([css("css/tokens.css", true), css("css/account.css"), pageReady]).then(() => document.body.appendChild(s));
  }));
  /** While it is not known who is signed in, the title offers nobody: it would change under a finger. */
  const hold = (yes) => { const c = document.querySelector("#title .title-card"); if (c) c.style.visibility = yes ? "hidden" : ""; };
  const HOUR = 36e5;
  /** quiet: asked again behind a title that is in use already, so nothing changes there until the answer is a good one. */
  function start(quiet) {
    if (!possible) return Promise.resolve();
    if (booting) return booting;
    const known = readMark();
    // A site without our server answers 404, and the browser writes that in its console whatever we do. So ask once an hour at most.
    if (!known.on && Math.abs(Date.now() - (known.none || 0)) < HOUR) return Promise.resolve();
    if (known.on && !quiet) { A.state = "wait"; if (!SD.AccountUI) { hold(true); loadScreens().then(changed, () => {}).then(() => hold(false)); } }
    bootAt = Date.now();
    booting = (async () => {
      try {
        const b = await send("GET", "/bootstrap", undefined, 4000);
        if (!b || !b.accounts_mode || b.accounts_mode === "off") { A.state = "off"; mark({ on: undefined }); return; }
        A.boot = b; mark({ on: 1, none: undefined }); await loadScreens();
        try {
          const me = await send("GET", "/me"); await pageReady;
          if (readMark().out) { csrf = me.csrf; await send("POST", "/auth/logout", {}); csrf = ""; mark({ out: undefined }); A.state = "out"; }
          else await settle(me);
        } catch (e) {
          if (e.code !== "not_signed_in") throw e;
          const m = readMark(); A.state = "out"; A.wasEnded = !m.out && !!(m.id || m.ended);
          mark({ out: undefined, ...(m.id ? { id: undefined, until: undefined, ended: 1 } : {}) });
        }
      } catch (e) {
        await pageReady; fromMemory();
        if (e.code === "no_server" && !known.on) mark({ none: Date.now() });
        if (A.state === "in") await loadScreens().catch(() => { A.user = null; A.state = "off"; });
      }
    })().then(() => { booting = null; changed(); });
    return booting;
  }
  /** The server is away. Somebody whose sign-in is still good can go on with what is saved here; an ended one never. */
  function fromMemory() {
    const m = readMark(), p = m.id && !m.out && m.until > Date.now() && here() && SD.save && SD.save.players.find((x) => x.id === TAG + m.id);
    if (!p) { A.state = "off"; return; }
    A.boot = A.boot || { guest_play: true, picture_login: false, google_client_id: null };
    A.user = { id: m.id, role: m.adult ? "teacher" : "student", approval: "none", name: p.name, needsCode: false };
    A.state = "in"; A.connected = false;
  }
  /** Ask again when the server was away or too slow before: when the title comes back, and now and then while it is open. */
  A.retry = () => { if (A.state === "off" && readMark().on && Date.now() - bootAt > 20000) start(true); };
  /** A sign of life: is the sign-in still good, has the teacher changed something or let the child in? */
  A.beat = async function () {
    if (A.state !== "in" || A.expired || booting) return;
    try {
      const wasOff = !A.connected;
      if (++beats % 5 === 0 || wasOff || A.waiting || A.isAdult() || A.user.needsCode) {
        const me = await send("GET", "/me");
        if (me.user.id !== A.user.id) { location.reload(); return; }   // another tab signed in as somebody else
        const joined = !A.klass && me.class;
        await settle(me);
        if (joined && A.onJoined) A.onJoined(A.klass.name);
      } else { await config(); if (!A.connected || A.expired) changed(); }
    } catch (e) { const c = A.connected, x = A.expired; trouble(e); if (c !== A.connected || x !== A.expired) changed(); }
  };
  let beatAt = Date.now();
  setInterval(() => {
    if (!document.hidden && SD.App && SD.App.mode === "title") A.retry();
    if (document.hidden || Date.now() - beatAt < (A.connected ? 60000 : 15000)) return;
    beatAt = Date.now(); A.beat();
  }, 5000);
  window.addEventListener("online", () => A.beat());
  window.addEventListener("pageshow", (e) => { if (e.persisted) A.beat(); });   // "Back" from the teacher page
  window.addEventListener("offline", () => { if (A.state === "in" && A.connected) { A.connected = false; changed(); } });
  // Another tab signed in or out. A page that belongs to the old account starts again, so it cannot write that player back.
  window.addEventListener("storage", (e) => {
    if (e.key !== MARK) return;
    if (readMark().ended && A.user) { A.beat(); return; }   // it ran out: this tab finds out by itself and keeps the play going
    const now = readMark(), id = now.out ? null : now.id || null, mine = A.user ? A.user.id : null;
    if (id !== mine && (mine || (SD.App && SD.App.mode === "title"))) location.reload();
  });

  /* ---------- Signing in and out ---------- */
  /** The reply of a sign-in: {state: "needs_role", ...} is passed on, otherwise the person is in. */
  async function enter(reply) {
    if (reply.state === "needs_role") { csrf = reply.csrf; return { ask: true, name: String(reply.display_name || ""), answers: reply.answers || [] }; }
    await settle(reply.me);
    return { ask: false };
  }
  A.nonce = async () => (await send("POST", "/auth/nonce", {})).nonce;
  A.google = async (credential) => enter(await send("POST", "/auth/google", { credential }));
  A.testSignIn = async (id) => enter(await send("POST", "/auth/test", { google_id: id }));
  A.role = async (body) => enter(await send("POST", "/auth/role", body));
  A.cancelRole = async () => { try { await send("POST", "/auth/cancel", {}); } catch (e) { /* it ends by itself */ } csrf = ""; };
  /** Picture login: {taps, names: [{handle, display_name}]}. Kept by nobody but the screen that shows them. */
  A.rosterNames = (code) => send("POST", "/auth/roster/names", { code });
  A.rosterSignIn = async (code, handle, pictures) => enter(await send("POST", "/auth/roster/sign-in", { code, handle, pictures }));

  const nobody = () => {
    csrf = etag = ""; A.user = A.klass = A.config = A.notice = null; A.expired = A.waiting = false; A.connected = true;
    A.state = A.boot ? "out" : "off";
  };
  /** Sign out; the player is put away. Works offline too: the server is told at the next start. */
  A.signOut = async function () {
    putAway();
    mark({ id: undefined, until: undefined, ended: undefined, adult: undefined, wait: undefined, out: true });
    scrub();
    let told = true;
    try { await call("POST", "/auth/logout", {}); } catch (e) { told = e.code === "not_signed_in"; }
    if (told) mark({ out: undefined });
    try { window.google.accounts.id.disableAutoSelect(); } catch (e) { /* Google's script is not there */ }
    nobody();
    if (told) { location.reload(); return new Promise(() => {}); }   // nothing of this player stays in the memory of the page
    changed();
  };
  /** The sign-in had run out and the child is back at the title: whoever is there next must sign in. */
  A.leave = function () { putAway(); scrub(); nobody(); A.wasEnded = true; changed(); };

  /** The name of the class with this code; "" when the server is too busy to say (joining still works); null when it has no such call. A wrong code rejects as join does. */
  A.lookUp = async function (code, asStudent) {
    try { return LOOKUP.read(await call(LOOKUP.method, LOOKUP.path, LOOKUP.ask(code, asStudent))); }
    catch (e) { if (e.code === "slow_down") return ""; if (e.code === "not_found" || e.code === "no_server") return null; throw e; }
  };
  /** Enter a class code. asStudent: a grown-up's account that waits says "I'm a student", and becomes one. Resolves to {waiting, name}; "confirm_move" rejects with fields {from, to, token}. */
  A.join = async function (code, token, asStudent) {
    const body = { code };
    if (token) body.confirm_move = token;
    if (asStudent) body.i_am_student = true;
    const r = await call("POST", "/me/class/join", body), name = r.class ? r.class.name : "";
    if (r.me) take(r.me);                              // a grown-up's account that turned out to be a child's
    A.waiting = r.state === "waiting"; mark({ wait: A.waiting });
    try { await settle(await send("GET", "/me")); } catch (e) { trouble(e); changed(); }
    return { waiting: r.state === "waiting", name };
  };
  /** The one grade question of a child without a class. */
  A.pickGrade = async function (grade) {
    let me = null;
    try { me = await call("PATCH", "/me", { grade }); } catch (e) { if (e.code !== "grade_locked") throw e; }
    if (me) take(me);
    await config();
    changed();
  };

  scrub();
  SD.Account = A; A.LOOKUP = LOOKUP;
  A.ready = start();
})(window.SD);

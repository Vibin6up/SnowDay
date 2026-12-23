/* Snow Day core: who is signed in (P-11). Every server call for accounts is here; the screens are in account_ui.js.
   The calls are described in server/INTERFACE.md. Any answer but a good one means "play as today": nothing in this file
   may stop or slow down the game. Never log anything from here, and keep an adult's address out: it is dropped in take(). */
(function (SD) {
  "use strict";
  const BASE = "/api/v1", MARK = "snowDay.account.v1", TAG = "acct-";
  /* The marker is all this file stores. No name, address or code:
     {on: this site has accounts, id: account, adult, wait: asked to join a class, out: signed out here, the server not told yet} */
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
    const err = (data && data.error) || {};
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
    A.state = "in"; A.expired = false; A.connected = true;
    if (A.klass) A.waiting = false;
    mark({ on: 1, id: u.id, adult: u.role !== "student", wait: A.waiting, out: undefined });
  }
  async function settle(me) {
    if (!A.user || A.user.id !== me.user.id) { A.config = null; A.waiting = readMark().id === me.user.id && !!readMark().wait; }
    take(me);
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
    if (e.code === "not_signed_in") A.expired = true;
    else if (e.status === 0 || e.status >= 500) A.connected = false;
  }

  /* ---------- The local profile ----------
     Until the account save package takes over, a signed-in player is an ordinary saved player with the id "acct-<account>". */
  const FITS = ["name", "grade", "subject", "lockedByTeacher", "access"];
  const ACCESS = ["blind", "voice", "dyslexia", "largePrint", "highContrast", "colorblind", "switchScan", "untimed", "sensoryCalm", "captions"];
  /** Change the save as it is on disk now, not as this tab remembers it: another tab may have newer coins. */
  function patch(fn) {
    try {
      const d = JSON.parse(localStorage.getItem("snowDay.v1"));
      if (d && Array.isArray(d.players) && !d.w) { fn(d); localStorage.setItem("snowDay.v1", JSON.stringify(d)); return; }
    } catch (e) { /* no save yet, or no room */ }
    SD.save.persist();                                 // a save with "w" merges the tabs by itself
  }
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
    patch((d) => { const q = d.players.find((x) => x.id === p.id); if (q) FITS.forEach((k) => { q[k] = p[k]; }); });
    if (!A.playing()) return;
    if (SD.Access) SD.Access.apply(p);
    SD.UI.setPlayerChip(p); SD.UI.setCoins(p.coins);
    if (SD.UI.onGradeChanged) SD.UI.onGradeChanged(p);
  };
  /** First time on this computer: make the profile. */
  A.makePlayer = function (look, grade) {
    const p = SD.save.normPlayer({ id: TAG + A.user.id, name: A.user.name, look, grade: looksLike() || grade, subject: "both", lockedByTeacher: true });
    SD.save.players.push(p); SD.save.persist(); A.fit();
    return p;
  };
  /** Take everything about one account off this computer. */
  function wipe(id) {
    const S = SD.save, pid = TAG + id;
    if (S.player && S.player.id === pid) S.player = null;
    if (typeof S.forgetPlayer === "function") S.forgetPlayer(pid);   // the save package may know more copies than we do
    const clean = (d) => {
      d.players = d.players.filter((p) => p.id !== pid);
      if (d.settings && Array.isArray(d.settings.teacherAlerts)) d.settings.teacherAlerts = d.settings.teacherAlerts.filter((a) => a.playerId !== pid);
    };
    clean(S); patch(clean);
    try {
      const all = JSON.parse(localStorage.getItem("snowDay.town.v1") || "{}");   // town.js: finds and visited places
      if (all[pid]) { delete all[pid]; localStorage.setItem("snowDay.town.v1", JSON.stringify(all)); }
    } catch (e) { /* nothing there */ }
  }

  /* ---------- Start, and staying in touch ---------- */
  /* 127.0.0.1 is where the test tools serve the plain files, with no server behind them; the local server is "localhost". */
  const possible = /^https?:$/.test(location.protocol) && location.hostname !== "127.0.0.1";
  function start() {
    if (!possible) return Promise.resolve();
    if (booting) return booting;
    if (readMark().on) A.state = "wait";               // so the title does not offer the guests and then change under a finger
    bootAt = Date.now();
    booting = (async () => {
      try {
        const b = await send("GET", "/bootstrap", undefined, 4000);
        if (!b || !b.accounts_mode || b.accounts_mode === "off") { A.state = "off"; return; }
        A.boot = b; mark({ on: 1 });
        try {
          const me = await send("GET", "/me"); await pageReady;
          if (readMark().out) { csrf = me.csrf; await send("POST", "/auth/logout", {}); csrf = ""; mark({ out: undefined }); A.state = "out"; }
          else await settle(me);
        } catch (e) {
          if (e.code !== "not_signed_in") throw e;
          A.state = "out"; if (readMark().out) mark({ out: undefined });
        }
      } catch (e) { await pageReady; fromMemory(); }
    })().then(() => { booting = null; changed(); });
    return booting;
  }
  /** The server is away. Somebody who was signed in on this computer can go on with what is saved here. */
  function fromMemory() {
    const m = readMark(), p = m.id && !m.out && SD.save && SD.save.players.find((x) => x.id === TAG + m.id);
    if (!p) { A.state = "off"; return; }
    A.boot = A.boot || { guest_play: true, picture_login: false, google_client_id: null };
    A.user = { id: m.id, role: m.adult ? "teacher" : "student", approval: "none", name: p.name, needsCode: false };
    A.state = "in"; A.connected = false;
  }
  /** Ask again when the title comes back and the server was away before. */
  A.retry = () => { if (A.state === "off" && readMark().on && Date.now() - bootAt > 20000) start(); };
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
    if (document.hidden || Date.now() - beatAt < (A.connected ? 60000 : 15000)) return;
    beatAt = Date.now(); A.beat();
  }, 5000);
  window.addEventListener("online", () => A.beat());
  window.addEventListener("offline", () => { if (A.state === "in" && A.connected) { A.connected = false; changed(); } });
  // Another tab signed in or out. A page that belongs to the old account starts again, so it cannot write that player back.
  window.addEventListener("storage", (e) => {
    if (e.key !== MARK) return;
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

  /** Sign out and take this account off this computer. Works offline too: the server is told at the next start. */
  A.signOut = async function () {
    const id = A.user && A.user.id;
    mark({ id: undefined, adult: undefined, wait: undefined, out: true });
    if (id) wipe(id);
    try { await call("POST", "/auth/logout", {}); mark({ out: undefined }); }
    catch (e) { if (e.code === "not_signed_in") mark({ out: undefined }); }
    try { window.google.accounts.id.disableAutoSelect(); } catch (e) { /* Google's script is not there */ }
    csrf = etag = ""; A.user = A.klass = A.config = A.notice = null; A.expired = A.waiting = false; A.connected = true;
    A.state = A.boot ? "out" : "off";
    changed();
  };

  /** Enter a class code. Resolves to {waiting, name}; "confirm_move" rejects with fields {from, to, token}. */
  A.join = async function (code, token) {
    const body = { code };
    if (token) body.confirm_move = token;
    if (A.isAdult()) body.i_am_student = true;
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

  SD.Account = A;
  A.ready = start();
})(window.SD);

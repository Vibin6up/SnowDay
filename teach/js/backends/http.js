/* Back end: the Snow Day server, on this same address. */
/* "Sign out" was pressed on this computer and the server has not confirmed it: `out` in the game's mark (js/core/account.js).
   Until it has, nobody is signed in here: the first thing said to the server is "end this", and nothing else goes before it. */
const MARK = "snowDay.account.v1";
const read = () => { try { return JSON.parse(localStorage.getItem(MARK)) || {}; } catch { return {}; } };
const out = (v) => { try { const m = read(); if (v) m.out = v; else delete m.out; delete m.id; localStorage.setItem(MARK, JSON.stringify(m)); } catch { /* private window */ } };

export function httpBackend(base = "/api/v1") {
  let ending = null;
  const post = (method, path, more) => fetch(base + path, { method, credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(20000), ...more });
  const finish = () => ending || (ending = (async () => {
    const me = await post("GET", "/me");
    if (me.status !== 401) {
      if (!me.ok) throw new Error("not signed out yet");
      const r = await post("POST", "/auth/logout", { headers: { "Content-Type": "application/json", "X-SD-CSRF": (await me.json()).csrf }, body: "{}" });
      if (!r.ok && r.status !== 401) throw new Error("not signed out yet");
    }
    out(0);
  })().finally(() => { ending = null; }));
  return {
    name: "server",
    async send({ method, path, body, csrf }) {
      const leaving = path === "/auth/logout";
      if (leaving) out(2); else if (read().out) await finish();       // it throws while the server cannot be told: "cannot be reached"
      const headers = {};
      if (body !== undefined) headers["Content-Type"] = "application/json";
      if (csrf) headers["X-SD-CSRF"] = csrf;
      const res = await fetch(base + path, {
        method, headers, credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(20000),
        body: body === undefined ? undefined : JSON.stringify(body)
      });
      const text = await res.text();
      let data = null;
      if (leaving && (res.ok || res.status === 401)) out(0);
      try { data = text ? JSON.parse(text) : null; } catch { /* an error page from the host, not our JSON */ }
      return { status: res.ok && text && data === null ? 502 : res.status, body: data };
    }
  };
}

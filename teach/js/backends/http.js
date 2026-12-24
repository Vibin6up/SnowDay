/* Back end: the Snow Day server, on this same address. */
/* `out` in the game's mark (js/core/account.js): "Sign out" was pressed here and the server has not confirmed it. Then out.js comes first. */
const MARK = "snowDay.account.v1";
const read = () => { try { return JSON.parse(localStorage.getItem(MARK)) || {}; } catch { return {}; } };
export const getOut = () => read().out;
export const setOut = (v) => {
  const m = read(); delete m.id; delete m.out; if (v) m.out = v;
  try { if (Object.keys(m).length) localStorage.setItem(MARK, JSON.stringify(m)); else localStorage.removeItem(MARK); } catch { /* private window */ }
};

export function httpBackend(base = "/api/v1") {
  return {
    name: "server",
    async send({ method, path, body, csrf }) {
      const leaving = path === "/auth/logout";
      if (leaving) { setOut(2); await import("./out.js").then((m) => m.alone(() => {})).catch(() => {}); } else if (read().out) await (await import("./out.js")).finish(base);
      const headers = {};
      if (body !== undefined) headers["Content-Type"] = "application/json";
      if (csrf) headers["X-SD-CSRF"] = csrf;
      const res = await fetch(base + path, {
        method, headers, credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(20000),
        body: body === undefined ? undefined : JSON.stringify(body)
      });
      const text = await res.text();
      let data = null;
      if (leaving && (res.ok || res.status === 401)) setOut(0);
      try { data = text ? JSON.parse(text) : null; } catch { /* an error page from the host, not our JSON */ }
      return { status: res.ok && text && data === null ? 502 : res.status, body: data };
    }
  };
}

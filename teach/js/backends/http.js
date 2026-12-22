/* Back end: the Snow Day server, on this same address. */
export function httpBackend(base = "/api/v1") {
  return {
    name: "server",
    async send({ method, path, body }) {
      const res = await fetch(base + path, {
        method, credentials: "same-origin", cache: "no-store",
        headers: body === undefined ? {} : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body)
      });
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch { /* an error page from the host, not our JSON */ }
      return { status: res.ok && text && data === null ? 502 : res.status, body: data };
    }
  };
}

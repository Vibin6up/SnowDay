/* Back end: the Snow Day server, on this same address. */
export function httpBackend(base = "/api/v1") {
  return {
    name: "server",
    async send({ method, path, body, csrf }) {
      const headers = {};
      if (body !== undefined) headers["Content-Type"] = "application/json";
      if (csrf) headers["X-SD-CSRF"] = csrf;
      const res = await fetch(base + path, {
        method, headers, credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(20000),
        body: body === undefined ? undefined : JSON.stringify(body)
      });
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch { /* an error page from the host, not our JSON */ }
      return { status: res.ok && text && data === null ? 502 : res.status, body: data };
    }
  };
}

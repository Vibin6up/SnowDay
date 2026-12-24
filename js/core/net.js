/* Snow Day core: calls to the server for the save of a signed-in account (F-19). Fetched by SD.save.cloud() at the first
   sign-in, never by guests. The calls are described in server/INTERFACE.md. Any answer but a good one means "play on":
   nothing here may stop the game. Never log a body from here. */
(function (SD) {
  "use strict";
  const BASE = "/api/v1";
  const N = { id: "", csrf: "" };   // the account this page plays as, and the proof the server wants with every change
  const tag = document.querySelector('meta[name="snowday-build"]'), shape = /^(?=.{1,16}$)\d{1,4}(\.\d{1,4}){0,3}(-(a|b|rc|dev|pilot|test)\d{0,3})?$/;
  N.build = tag && shape.test(tag.content) ? tag.content : "0-dev";

  /** One call. body = text or undefined. Resolves to the reply; rejects with {code, status, fields, retry}. status 0 = no answer. */
  N.send = async function (method, path, body, ms) {
    const headers = {}, stop = new AbortController(), t = setTimeout(() => stop.abort(), ms || 20000);
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (N.csrf) headers["X-SD-CSRF"] = N.csrf;
    let res, data;
    try {
      res = await fetch(BASE + path, { method, headers, credentials: "same-origin", cache: "no-store", signal: stop.signal, body });
      const text = res.status === 204 ? "null" : await res.text();
      try { data = JSON.parse(text); } catch (e) { data = undefined; }   // a page of the host or of a school's filter, not our server
    } catch (e) { throw { code: "offline", status: 0, fields: {}, retry: 0 }; } finally { clearTimeout(t); }
    if (res.ok && data !== undefined) return data;
    const err = (data && data.error) || {};
    throw { code: err.code || "server_error", status: err.code ? res.status : 502, fields: err.fields || {}, retry: +err.retry_after || +res.headers.get("Retry-After") || 0 };
  };
  /** Ask who is signed in, and take the proof. Somebody else than the account this page plays as: "wrong_account". */
  N.proof = async function () {
    const me = await N.send("GET", "/me", undefined, 10000);
    if (!me || !me.user || me.user.id !== N.id) throw { code: "wrong_account", status: 409, fields: {}, retry: 0 };
    const old = N.csrf; N.csrf = me.csrf;
    return old !== me.csrf;
  };
  /** A change. Another tab may have signed in again: then the same body goes once more with the new proof. */
  N.post = async function (path, body, ms) {
    if (!N.csrf) await N.proof();
    try { return await N.send("POST", path, body, ms); }
    catch (e) {
      if (e.code !== "forbidden" || !(await N.proof())) throw e;
      return N.send("POST", path, body, ms);
    }
  };
  /** While the page closes: sent by the browser, the answer is not waited for. 60 KB at most. */
  N.last = function (path, body) {
    if (!N.csrf) return;
    try { fetch(BASE + path, { method: "POST", keepalive: true, credentials: "same-origin", headers: { "Content-Type": "application/json", "X-SD-CSRF": N.csrf }, body }).catch(() => {}); } catch (e) { /* the queue keeps it */ }
  };
  /** Tell the owner about something that cannot happen. Codes only: never a name, an answer or a text. Ten for each page at most. */
  let told = 0;
  N.report = function (message) {
    if (told++ >= 10) return;
    N.send("POST", "/client-errors", JSON.stringify({ build: N.build, message: ("sync: " + message).slice(0, 200) }), 10000).catch(() => {});
  };

  SD.Net = N;
})(window.SD);

/* A sign-out on this computer that the server has not confirmed (pressed without a network, in the game or here). Until it has,
   nobody is signed in here: the first thing said to the server is "end this", and nothing else goes before it. While the server
   cannot be told, this throws, and the page says that Snow Day cannot be reached. */
import { getOut, setOut } from "./http.js";
let ending = null;
/** One tab at a time, and not while a game's save is on its way (the same lock as in js/core/sync.js and account.js). */
export const alone = (fn) => (navigator.locks ? navigator.locks.request("snowDay.sync", { signal: AbortSignal.timeout(9000) }, fn).catch((e) => { if (/^(Abort|Timeout)Error$/.test(e && e.name)) return fn(); throw e; }) : fn());
export const finish = (base) => ending || (ending = alone(async () => {
  if (!getOut()) return;                    // another tab has just done it

  const call = (method, path, more) => fetch(base + path, { method, credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(20000), ...more });
  const me = await call("GET", "/me");
  if (me.status !== 401) {
    if (!me.ok) throw new Error("not signed out yet");
    const r = await call("POST", "/auth/logout", { headers: { "Content-Type": "application/json", "X-SD-CSRF": (await me.json()).csrf }, body: "{}" });
    if (!r.ok && r.status !== 401) throw new Error("not signed out yet");
  }
  setOut(0);
}).finally(() => { ending = null; }));

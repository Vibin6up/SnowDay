/* The only door between the dashboard and its data (decision D61). Screens call api.<name>() and nothing else, so an
   offline edition can put a local database behind the same calls.
   A back end is any object with  send({ method, path, body, csrf }) -> Promise<{ status, body }>.  Contract: server/INTERFACE.md */
import { httpBackend } from "./backends/http.js";

/** Every failure a screen sees, whichever back end is in use. `message` is plain English and may be shown as it is. */
export class ApiError extends Error {
  constructor(status, error) {
    super(error.message);
    this.status = status;                        // 0 = no answer at all
    this.code = error.code;
    this.fields = error.fields || null;
    this.retryAfter = error.retry_after || null;
  }
}

/** hooks: online(yes) after every call; signIn(error) asks the person to sign in again and says whether they did;
    switched(me) when the browser turns out to be signed in as somebody else (another tab did that). */
export function createApi(backend, hooks) {
  let csrf = "", user = "";
  const keep = (r) => { const me = r && (r.me || r); if (me && me.csrf) { csrf = me.csrf; user = me.user ? me.user.id : ""; } return r; };

  async function send(method, path, body) {
    let r;
    try { r = await backend.send({ method, path, body, csrf }); }
    catch { hooks.online(false); throw new ApiError(0, { code: "offline", message: "Snow Day cannot be reached. Check the internet and try again." }); }
    hooks.online(true);
    if (r.status >= 200 && r.status < 300) return r.body;
    throw new ApiError(r.status, (r.body && r.body.error) || { code: "server_error", message: "Something went wrong. Try again in a moment." });
  }

  /** Who is signed in now? Somebody else than this page belongs to: everything stops here, and nothing is sent in their name. */
  async function checkWho() {
    const was = user, me = await send("GET", "/me");
    keep(me);
    if (was && me.user.id !== was) { hooks.switched(me); throw new ApiError(0, { code: "switched", message: "Somebody else signed in on this browser." }); }
  }

  /** A call of somebody signed in. When the sign-in has run out, it is sent once more after the new one. */
  async function call(method, path, body) {
    try { return await send(method, path, body); }
    catch (e) {
      if (e.code === "not_signed_in" || e.code === "sign_in_again") {
        if (await hooks.signIn(e)) return send(method, path, body);
      } else if (e.code === "forbidden" || e.code === "not_found") {
        // Another tab may have signed in since. The same person: only our proof (csrf) is old, and the call may go again.
        const old = csrf;
        await checkWho();
        if (e.code === "forbidden" && body !== undefined && csrf !== old) return send(method, path, body);
      }
      throw e;
    }
  }
  const at = (cid, sid) => `/teacher/classes/${encodeURIComponent(cid)}` + (sid ? `/students/${encodeURIComponent(sid)}` : "");

  return {
    bootstrap: () => send("GET", "/bootstrap"),
    me: async () => keep(await send("GET", "/me")),
    /** Asked when the page is looked at again, and before names are shown again. */
    checkWho: async () => { try { await checkWho(); } catch (e) { if (e.code !== "not_signed_in" || !await hooks.signIn(e)) throw e; } },
    nonce: () => send("POST", "/auth/nonce", {}),
    google: async (credential, stay) => keep(await send("POST", "/auth/google", { credential, keep: stay })),
    testSignIn: async (id, stay) => keep(await send("POST", "/auth/test", { google_id: id, keep: stay })),
    role: async (body) => keep(await send("POST", "/auth/role", body)),
    cancelRole: () => send("POST", "/auth/cancel", {}),
    logout: () => send("POST", "/auth/logout", {}),
    forget: () => { csrf = user = ""; },

    tour: (method, body) => send(method, "/me/tour", body),
    standing: () => call("GET", "/teacher/approval"),
    redeem: (code) => call("POST", "/teacher/redeem-code", { code }),
    iAmStudent: (code) => call("POST", "/me/class/join", { code, i_am_student: true }),

    classes: () => call("GET", "/teacher/classes"),
    createClass: (body) => call("POST", "/teacher/classes", body),
    oneClass: (cid) => call("GET", at(cid)),
    changeClass: (cid, body) => call("PATCH", at(cid), body),
    newCode: (cid) => call("POST", at(cid) + "/regenerate-code", {}),
    archive: (cid) => call("POST", at(cid) + "/archive", {}),
    restore: (cid) => call("POST", at(cid) + "/restore", {}),
    deleteClass: (cid, confirm) => call("DELETE", at(cid), { confirm }),

    students: (cid) => call("GET", at(cid) + "/students?status=all").then((r) => r.students),
    changeStudent: (cid, sid, body) => call("PATCH", at(cid, sid), body),
    admit: (cid, sid) => call("POST", at(cid, sid) + "/admit", {}),
    remove: (cid, sid) => call("POST", at(cid, sid) + "/remove", {}),
    move: (cid, sid, to) => call("POST", at(cid, sid) + "/move", { to_class: to }),

    classSettings: (cid) => call("GET", at(cid) + "/settings"),
    setAll: (cid, body) => call("PATCH", at(cid) + "/settings", body),
    child: (cid, sid) => call("GET", at(cid, sid) + "/settings"),
    changeChild: (cid, sid, body) => call("PATCH", at(cid, sid) + "/settings", body),
    clearChild: (cid, sid) => call("DELETE", at(cid, sid) + "/settings", {}),
    /** Named calls from other files (owner-api.js). */
    more: (make) => make(call)
  };
}

/** The real server, or made-up data with /teach/?backend=sample (no server needed). */
const query = new URLSearchParams(location.search);
export const isTour = query.has("tour");
export const isSample = isTour || query.get("backend") === "sample";
export async function pickBackend() {
  if (isTour) return (await import("../tour/backend.js")).tourBackend();
  return isSample ? (await import("./backends/sample.js")).sampleBackend() : httpBackend();
}

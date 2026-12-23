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

/** hooks: online(yes) after every call; signIn(error) asks the person to sign in again and says whether they did. */
export function createApi(backend, hooks) {
  let csrf = "";
  const keep = (r) => { const me = r && (r.me || r); if (me && me.csrf) csrf = me.csrf; return r; };

  async function send(method, path, body) {
    let r;
    try { r = await backend.send({ method, path, body, csrf }); }
    catch { hooks.online(false); throw new ApiError(0, { code: "offline", message: "Snow Day cannot be reached. Check the internet and try again." }); }
    hooks.online(true);
    if (r.status >= 200 && r.status < 300) return r.body;
    throw new ApiError(r.status, (r.body && r.body.error) || { code: "server_error", message: "Something went wrong. Try again in a moment." });
  }

  /** A call of somebody signed in. When the sign-in has run out, it is sent once more after the new one. */
  async function call(method, path, body) {
    try { return await send(method, path, body); }
    catch (e) {
      if (e.code === "not_signed_in" || e.code === "sign_in_again") {
        if (await hooks.signIn(e)) return send(method, path, body);
      } else if (e.code === "forbidden" && body !== undefined) {
        // Another tab may have signed in since: then only our proof (csrf) is old.
        const old = csrf;
        keep(await send("GET", "/me"));
        if (csrf !== old) return send(method, path, body);
      }
      throw e;
    }
  }
  const at = (cid, sid) => `/teacher/classes/${encodeURIComponent(cid)}` + (sid ? `/students/${encodeURIComponent(sid)}` : "");

  return {
    bootstrap: () => send("GET", "/bootstrap"),
    me: async () => keep(await send("GET", "/me")),
    nonce: () => send("POST", "/auth/nonce", {}),
    google: async (credential, stay) => keep(await send("POST", "/auth/google", { credential, keep: stay })),
    testSignIn: async (id, stay) => keep(await send("POST", "/auth/test", { google_id: id, keep: stay })),
    role: async (body) => keep(await send("POST", "/auth/role", body)),
    cancelRole: () => send("POST", "/auth/cancel", {}),
    logout: () => send("POST", "/auth/logout", {}),
    forget: () => { csrf = ""; },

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
    clearChild: (cid, sid) => call("DELETE", at(cid, sid) + "/settings", {})
  };
}

/** The real server, or made-up data with /teach/?backend=sample (no server needed). */
export async function pickBackend() {
  return new URLSearchParams(location.search).get("backend") === "sample" ? (await import("./backends/sample.js")).sampleBackend() : httpBackend();
}

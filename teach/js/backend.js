/* The only door between the dashboard and its data (decision D61). Screens call api.<name>() and nothing else, so an
   offline edition can put a local database behind the same calls.
   A back end is any object with  send({ method, path, body }) -> Promise<{ status, body }>.  Contract: server/INTERFACE.md */
import { httpBackend } from "./backends/http.js";
import { sampleBackend } from "./backends/sample.js";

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

export function createApi(backend) {
  async function call(method, path, body) {
    let reply;
    try { reply = await backend.send({ method, path, body }); }
    catch { throw new ApiError(0, { code: "offline", message: "Snow Day cannot be reached. Check the internet and try again." }); }
    if (reply.status >= 200 && reply.status < 300) return reply.body;
    throw new ApiError(reply.status, (reply.body && reply.body.error) || { code: "server_error", message: "Something went wrong. Try again in a moment." });
  }
  return {
    health: () => call("GET", "/health")
  };
}

/** The real server, or made-up data with /teach/?backend=sample (no server needed). */
export function pickBackend() {
  return new URLSearchParams(location.search).get("backend") === "sample" ? sampleBackend() : httpBackend();
}

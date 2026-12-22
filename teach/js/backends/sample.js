/* Back end: made-up answers inside the page. For building screens without a server, and proof that the back end can be
   swapped. The demo class for waiting teachers (P-23) can grow from here. */
const ANSWERS = {
  "GET /health": () => ({ ok: true, db: true, migration: null, cron_age_s: null })
};

export function sampleBackend() {
  return {
    name: "sample",
    async send({ method, path }) {
      const make = ANSWERS[`${method} ${path}`];
      return make ? { status: 200, body: make() } : { status: 404, body: { error: { code: "not_found", message: "That is not here." } } };
    }
  };
}

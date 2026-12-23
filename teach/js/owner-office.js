/* What the owner's screens share. In memory only, and gone at sign-out (S.office). */
import { S, api, didIt, oops, set, toast } from "./state.js";

/** The calls of the first screen; owner-api.js adds the others. */
export const desk = api.more((call) => {
  const id = encodeURIComponent;
  return { pending: () => call("GET", "/owner/pending"), approve: (uid) => call("POST", `/owner/pending/${id(uid)}/approve`, {}),
    deny: (uid) => call("POST", `/owner/pending/${id(uid)}/deny`, {}), change: (uid, part) => call("PATCH", `/owner/users/${id(uid)}`, part) };
});

const isOwner = () => !!S.me && S.me.user.role === "owner";
/** Not when somebody else has the page by now. */
export const keep = (part) => { if (isOwner()) set({ office: { ...S.office, ...part } }); };
export const known = (name) => (S.office ? S.office[name] : undefined);

/** What is being done right now, in words, for "Please sign in again". */
export const doing = new Set();
/** For every change. backend.js keeps the call and sends it again, once. */
export async function act(what, work) {
  doing.add(what);
  try { return await work(); } finally { doing.delete(what); }
}
/** No name comes up while the page is covered. */
export const said = (text, back) => didIt(S.hide ? "Done." : text, back);
export function fail(e, again) {
  if (!isOwner()) return;
  if (e.code === "sign_in_again") toast("You did not sign in again, so nothing was changed.", { kind: "bad" });
  else oops(e, again);
}

let turn = 0;
export async function loadPending() {
  const mine = ++turn, pending = await desk.pending();
  if (mine === turn) keep({ pending });
}
/** An answer still on its way is older than this change. */
export function putPending(change) { turn++; const p = known("pending"); if (p) keep({ pending: { ...p, pending: change(p.pending) } }); }

export const day = (ms) => (ms ? new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "");
const since = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
export function ago(ms) {
  const m = Math.floor((Date.now() - ms) / 60000);
  return m < 1 ? "just now" : m < 60 ? since.format(-m, "minute") : m < 1440 ? since.format(-Math.floor(m / 60), "hour") : since.format(-Math.floor(m / 1440), "day");
}
/** The page has a <base>: "#/..." alone would lead to the teacher app. */
export const here = (to) => `${location.pathname}${location.search}#/${to}`;

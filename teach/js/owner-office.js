/* What the screens of the owner's page share. Like everywhere in the dashboard: in memory only, and gone at sign-out (S.office). */
import { useEffect, useRef, useState } from "./vendor/hooks.js";
import { S, api, didIt, oops, set, toast } from "./state.js";
import { ownerCalls } from "./owner-api.js";
import { Loading, Trouble, html, useId } from "./ui.js";

export let desk = null;                        // the owner's calls
export const openDesk = () => { desk = api.more(ownerCalls); };

const isOwner = () => !!S.me && S.me.user.role === "owner";
/** Keeps a part of what the page knows, unless somebody else has the page by now. */
export const keep = (part) => { if (isOwner()) set({ office: { ...S.office, ...part } }); };
export const known = (name) => (S.office ? S.office[name] : undefined);

// ---------- changing something ----------
/** What is being done right now, in words: the window "Please sign in again" says what it will finish. */
export const doing = new Set();
/** Every change goes through here. The call itself is kept, and sent again once, by backend.js. */
export async function act(what, work) {
  doing.add(what);
  try { return await work(); } finally { doing.delete(what); }
}
/** Says what was done, with Undo. While the page is covered no name comes up. */
export const said = (text, back) => didIt(S.hide ? "Done." : text, back);
export function fail(e, again) {
  if (!isOwner()) return;                      // somebody else signed in: they already know
  if (e.code === "sign_in_again") toast("You did not sign in again, so nothing was changed.", { kind: "bad" });
  else oops(e, again);
}

// ---------- asking for something ----------
/** Loads when the screen opens, and again with load(). A slow old answer never covers a newer one. */
export function useLoad(work, deps = []) {
  const [now, setNow] = useState({ data: null, error: null }), turn = useRef(0);
  const load = async () => {
    const mine = ++turn.current;
    try { const data = await work(); if (mine === turn.current) setNow({ data, error: null }); }
    catch (error) { if (mine === turn.current && S.me) setNow((old) => ({ data: old.data, error })); }
  };
  useEffect(() => { load(); return () => { turn.current++; }; }, deps);
  return { ...now, load, put: (data) => { turn.current++; setNow({ data, error: null }); } };
}
/** The three faces of a part that is loaded: waiting, lost, here. */
export const Part = ({ of, what, children }) => (of.data !== null ? children(of.data) : of.error ? html`<${Trouble} error=${of.error} retry=${of.load} />` : html`<${Loading} what=${what} />`);

let turn = 0;
export async function loadPending() {
  const mine = ++turn, pending = await desk.pending();
  if (mine === turn) keep({ pending });
}
/** Changes the list on screen at once. An answer that is still on its way is older than this. */
export function putPending(change) { turn++; const p = known("pending"); if (p) keep({ pending: { ...p, pending: change(p.pending) } }); }

// ---------- words ----------
export const ROLE = { student: "Student", teacher: "Teacher", parent: "Parent", owner: "Owner" };
export const day = (ms) => (ms ? new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric", ...(new Date(ms).getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) }) : "");
export function ago(ms) {
  const m = Math.floor((Date.now() - ms) / 60000), n = (k, w) => `${k} ${w}${k === 1 ? "" : "s"} ago`;
  return m < 1 ? "just now" : m < 60 ? n(m, "minute") : m < 1440 ? n(Math.floor(m / 60), "hour") : n(Math.floor(m / 1440), "day");
}
const HOMEMADE = ["gmail.com", "googlemail.com"];
/** Where an address comes from, in words. */
export const schoolOf = (a) => (a.workspace ? `School account at ${a.workspace}` : !a.domain ? "Google cannot vouch for this address" : HOMEMADE.includes(a.domain) ? "Personal Gmail account" : `Address at ${a.domain}`);
/** An address on this page. The page has a <base>, so "#/..." alone would lead to the teacher app. */
export const here = (to) => `${location.pathname}${location.search}#/${to}`;
/** Why a parent cannot be approved, and where that is switched on. */
export const ParentsOff = ({ id }) => html`<span id=${id}>Approving parents is switched off. It is switched on from <a href=${here("site")}>Site settings</a>.</span>`;

/** Enter in any box sends the form: browsers want a real submit button for that, and ours stand outside the form. */
export const Sends = () => html`<button type="submit" hidden></button>`;
export function Choose({ label, hint, options, value, onPick, cls = "", disabled }) {
  const id = useId("s");
  return html`<div class=${"field " + cls}><label for=${id}>${label}</label><select id=${id} value=${value} disabled=${disabled} aria-describedby=${hint ? id + "h" : null} onChange=${(e) => onPick(e.currentTarget.value)}>
    ${options.map(([v, word]) => html`<option key=${v} value=${v}>${word}</option>`)}</select>${hint && html`<p class="hint" id=${id + "h"}>${hint}</p>`}</div>`;
}

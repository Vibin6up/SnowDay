/* What the page knows, in memory only: nothing about students is ever put in the browser's storage. */
import { useEffect, useState } from "./vendor/hooks.js";
import { createApi, isTour, pickBackend } from "./backend.js";

const EMPTY = {
  me: null, standing: null, classes: null,     // classes: the reply of GET /teacher/classes
  room: null,                                  // the class on screen: { cid, info, students, settings }
  drafts: {},                                  // class id -> settings changed but not saved yet
  child: null,                                 // the private panel: { sid, data, error }
  big: null,                                   // the class whose code is on the projector ("Show big")
  office: null,                                // what the owner's page knows (owner-office.js)
  undo: null, toasts: [], asking: null, idle: false,
  hides: 0, naps: 0                            // part of the screens' keys: a new number starts them afresh, with nothing left open
};
export const S = { ...EMPTY, boot: null, screen: "loading", online: true, hide: false, layers: [] };

const watchers = new Set();
let version = 0;
export function set(part) { Object.assign(S, part); version++; for (const f of [...watchers]) f(); }
export function useS() {
  const [, redraw] = useState(0), seen = version;      // what this drawing shows
  useEffect(() => {
    const f = () => redraw((n) => n + 1);
    watchers.add(f);
    if (seen !== version) f();         // something changed before we began to listen
    return () => watchers.delete(f);
  }, []);
  return S;
}

// ---------- the server ----------
export let api = null;
export async function connect() {
  api = createApi(await pickBackend(), {
    online: (yes) => { if (S.online !== yes) set({ online: yes }); },
    // One question for all calls that were refused at the same time. A different person signing in must not send them.
    signIn: (e) => {
      if (!S.me) return Promise.resolve(false);
      if (!S.asking) { let done; const answer = new Promise((r) => { done = r; }); set({ asking: { done, answer, why: e.code } }); }
      return S.asking.answer;
    },
    switched: (me) => { takeOver(me); toast("Another account signed in on this browser. This page now belongs to it.", { kind: "bad" }); }
  });
}

/** A sign-in has worked. @returns true when it is the same person as before, who can go on where they were. */
export function signedIn(me) {
  const same = S.me && S.me.user.id === me.user.id, asking = S.asking;
  if (same) set({ me, asking: null });
  else takeOver(me);
  if (asking) asking.done(!!same);
  if (tabs) tabs.postMessage(me.user.id);
  return same;
}

/** The page goes to somebody new. Coming from another account it opens at the start, not at the other one's class. */
function takeOver(me) {
  const other = !!S.me;
  wipe();
  if (other) toStart();
  set({ me, screen: "in", notice: "" });
}
const toStart = () => history.replaceState(null, "", location.pathname + location.search);

// ---------- leaving ----------
const PREF = "snowday.teach";                  // one harmless choice: names hidden or not
const tabs = "BroadcastChannel" in self ? new BroadcastChannel("snowday.teach") : null;
export function wipe() {
  if (S.asking) S.asking.done(false);
  for (const t of S.toasts) clearTimeout(t.timer);
  set({ ...EMPTY, drafts: {}, toasts: [] });
}
export async function signOut() {
  let left = true;
  try { await api.logout(); } catch (e) { left = e.status === 401 || e.status === 403; }
  leave(left ? "" : "This computer could not reach Snow Day, so you may still be signed in. Close the browser, or sign in and out again.");
  if (tabs) tabs.postMessage("out");
}
function leave(notice) {
  wipe(); api.forget();
  try { localStorage.removeItem(PREF); } catch { /* storage switched off */ }
  if (self.google && self.google.accounts) self.google.accounts.id.disableAutoSelect();
  toStart();
  set({ screen: "signin", notice, hide: false });
}
// Other tabs say "out", or who signed in there. Coming back to this one, the page also asks the server.
const look = () => { if (S.me && !S.asking) api.checkWho().catch(() => {}); };
if (tabs) tabs.onmessage = ({ data }) => { if (!S.me) return; if (data === "out") leave("You signed out in another tab."); else if (data !== S.me.user.id) look(); };
document.addEventListener("visibilitychange", () => { if (!document.hidden) look(); });

// ---------- names on a projector ----------
const remember = () => { if (!isTour) try { localStorage.setItem(PREF, JSON.stringify({ hide: S.hide })); } catch { /* storage switched off */ } };
/** Covers every name. "Show big" stays up: it never holds one, and it stands on the board while children join. Other windows, menus, the private panels and half-typed boxes all close, because any of them may hold one. */
export function hideNames(idle = false) {
  dropToasts();
  if (S.undo) S.undo.text = "Undo the last change";          // it still works, but its words may hold a name
  if (S.room) S.room.stay = true;              // the class page starts afresh, its data need not
  set({ hide: true, idle, child: null, hides: S.hides + 1, naps: S.naps + (idle ? 1 : 0) });
  remember();
}
/** The only way back: the server must still know this person. When the sign-in has run out it is asked for first. */
export async function showNames() {
  try { await api.checkWho(); } catch (e) { oops(e); return; }
  if (!S.me) return;
  dropToasts();
  set({ hide: false, idle: false });
  remember();
}
if (!isTour) try { S.hide = JSON.parse(localStorage.getItem(PREF) || "{}").hide === true; } catch { /* nothing kept */ }

/** The name to show, or "Student 4" while names are hidden. The number stays the same while the page is open. */
export function nameOf(s) {
  if (!S.hide) return s.display_name;
  const all = S.room ? S.room.students : [];
  return "Student " + (all.map((x) => x.id).sort().indexOf(s.id) + 1);
}

const IDLE = 20 * 60000;
let lastUse = Date.now();
for (const e of ["pointerdown", "keydown", "pointermove", "wheel"]) addEventListener(e, () => { lastUse = Date.now(); }, { passive: true, capture: true });
setInterval(() => {
  if (!S.me || S.idle || Date.now() - lastUse < IDLE) return;
  hideNames(true);
}, 5000);
export const resting = () => document.hidden || S.idle || !!S.asking;     // then the page asks for nothing by itself

/** Asks again and again while somebody is looking. */
export function usePoll(work, ms, on = true) {
  useEffect(() => {
    if (!on) return undefined;
    const t = setInterval(() => { if (!resting()) work(); }, ms);
    return () => clearInterval(t);
  }, [on, ms]);
}

// ---------- short messages ----------
let nextToast = 1;
/** kind: "good", "bad". action: { label, run }. Bad news stays until it is closed. */
export function toast(text, { kind = "good", action = null } = {}) {
  // "Saved for Maya R.." : a name may end with a dot of its own.
  const t = { id: nextToast++, text: text.replace(/\.\.$/, "."), kind, action };
  // One good message at a time: its Undo belongs to the last change. Bad news waits to be read.
  const old = S.toasts.filter((x, i) => x.kind !== "bad" || i < S.toasts.length - 1);
  old.forEach((x) => clearTimeout(x.timer));
  set({ toasts: [...S.toasts.filter((x) => !old.includes(x)), t] });
  if (kind !== "bad") holdToast(t, false);
  return t;
}
export function closeToast(t) { clearTimeout(t.timer); set({ toasts: S.toasts.filter((x) => x !== t) }); }
export function dropToasts() { S.toasts.forEach((t) => clearTimeout(t.timer)); set({ toasts: [] }); }
/** Pointing at a message, or having the focus in it, stops its clock. */
export function holdToast(t, hold) {
  clearTimeout(t.timer);
  if (!hold && t.kind !== "bad") t.timer = setTimeout(() => closeToast(t), t.action ? 10000 : 6000);
}

/** Say what was done and how to take it back. `back` is also the Undo button of the page, until the next change. */
export function didIt(text, back) {
  const undo = back && { text, run: async () => {
    if (S.undo === undo) set({ undo: null });
    dropToasts();
    try { await back(); toast("Undone."); } catch (e) { oops(e, undo.run); }
  } };
  set({ undo: undo || null });
  toast(text, { action: undo ? { label: "Undo", run: undo.run } : null });
}

export function waitWords(seconds) {
  if (seconds < 90) return `${Math.max(1, Math.ceil(seconds))} seconds`;
  const m = Math.ceil(seconds / 60);
  return m < 90 ? `${m} minutes` : `${Math.ceil(m / 60)} hours`;
}
/** The sentence for a failure. The wrong field's own sentence says more than "Some of that needs fixing". */
export function sayError(e) {
  if (!e.code) { console.error(e); return "Something went wrong on this page. Reload it and try again."; }
  if (e.code === "slow_down" && e.retryAfter) return `That was a lot of tries. Try again in ${waitWords(e.retryAfter)}.`;
  const f = e.fields && Object.values(e.fields)[0];
  return e.status === 422 && f && e.code === "invalid" ? f : e.message;
}
export function oops(e, retry) {
  if (e.code === "switched" || e.code === "not_signed_in" && !S.me) return;
  toast(sayError(e), { kind: "bad", action: retry && (e.status === 0 || e.status >= 500) ? { label: "Try again", run: retry } : null });
}

// ---------- addresses: #/ , #/new , #/c/<class id>[/start|/settings|/setup] , #/tour ----------
export function route() {
  const [a, b, c] = location.hash.replace(/^#\/?/, "").split("/");
  if (a === "c" && b && c === "start") return { page: "start", cid: b };
  return a === "c" && b ? { page: "class", cid: b, tab: c === "settings" || c === "setup" ? c : "students" } : { page: a === "new" || a === "tour" ? a : "home" };
}
export const go = (hash) => { location.hash = hash; };

// ---------- the classes and the class on screen ----------
const who = () => S.me && S.me.user.id;
export async function loadClasses() {
  const me = who(), classes = await api.classes();
  if (me && me === who()) set({ classes });          // signed out meanwhile: nothing comes back on screen
}
export function putClass(c) {
  if (S.classes) S.classes.classes = S.classes.classes.some((x) => x.id === c.id) ? S.classes.classes.map((x) => (x.id === c.id ? { ...x, ...c } : x)) : [...S.classes.classes, c];
  if (S.room && S.room.cid === c.id) S.room.info = { ...S.room.info, ...c };
  set({});
}

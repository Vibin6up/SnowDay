/* Picture login, the teacher's side: what its screens share. The other pictures-*.js are fetched only for a class
   that uses picture cards, or when "Code and class" is open; this file also with links.js. A child's pictures are the way into their account: they are never
   kept in S, only inside the one window that shows them, and they go when it closes. */
import { useEffect, useRef, useState } from "./vendor/hooks.js";
import { S, api, dropToasts, oops, sayError, set, showNames, toast, useS } from "./state.js";
import { nameOf } from "./class-api.js";
import { atHome, freshRoom } from "./room.js";
import { Button, html, lazy, panelLooks, plural } from "./ui.js";
import { Dialog } from "./windows.js";

// ---------- the calls ----------
export const calls = () => api.more((call) => {
  const at = (cid, rest) => `/teacher/classes/${encodeURIComponent(cid)}/${rest}`, kid = encodeURIComponent;
  return {
    status: (cid) => call("GET", at(cid, "roster")),
    check: (cid, names) => call("POST", at(cid, "roster/paste"), { names, dry_run: true }),
    make: (cid, names, students) => call("POST", at(cid, "roster/paste"), { names, students }),
    cards: (cid) => call("GET", at(cid, "roster/cards")),
    renew: (cid, sid) => call("POST", at(cid, `students/${kid(sid)}/roster/reset`), {}),
    renewAll: (cid) => call("POST", at(cid, "roster/reset-all"), {}),
    giveAll: (cid) => call("POST", at(cid, "roster/give-all"), {}),
    unlock: (cid, sid) => call("POST", at(cid, `roster/${kid(sid)}/unlock`), {}),
    unlockAll: (cid) => call("POST", at(cid, "roster/unlock-all"), {})
  };
});

/** No answer, or a broken one: the server may have done the work all the same. Then the page looks before it says or sends anything more. */
export const isLost = (e) => e.status === 0 && e.code === "offline" || e.status >= 500;
/** Which cards are what they were? Compared inside the window that asked, never kept. */
export const printOf = (cards) => new Map(cards.map((c) => [c.id, JSON.stringify(c.pictures)]));
/** Somebody comes back to this window: another tab, or a colleague, may have changed something meanwhile. */
export function useReturn(work, on) {
  const now = useRef(); now.current = work;
  useEffect(() => {
    if (!on) return undefined;
    const back = () => { if (!document.hidden) now.current(); };
    addEventListener("focus", back); document.addEventListener("visibilitychange", back);
    return () => { removeEventListener("focus", back); document.removeEventListener("visibilitychange", back); };
  }, [on]);
}

/** S.room.cards: who has a card, who is locked out, and whether the owner allows it at all. Never which pictures.
    `ui` is what the list of students draws with (pictures-class.js). */
let ui = null;
export const drawWith = (u) => { ui = u; };
export async function freshCards() {
  const room = S.room;
  if (!room) return;
  const mine = room.cardsAsked = (room.cardsAsked || 0) + 1;
  try {
    const r = await calls().status(room.cid);
    if (S.room !== room || room.cardsAsked !== mine) return;          // a newer answer is on its way
    room.cards = { ...r, of: new Map(r.students.map((x) => [x.id, x])), ui };
    room.cardsLost = false;
  } catch { if (S.room !== room) return; room.cardsLost = true; }
  set({});
}
export const lockedOnes = () => (S.room.cards ? S.room.cards.students.filter((x) => x.locked) : []);

/** Both are asked again: the class counts its cards of the other length. */
export const freshBoth = () => Promise.all([freshCards(), freshRoom()]);

/** The first card for one student (x) or for everybody who has none, as after joining with Google. It never touches a card that is there.
    @returns {Promise<string[]>} whose cards to print now */
export async function firstCards(x) {
  await freshCards();                                    // a colleague may have made it meanwhile
  if (S.room.cardsLost) throw Object.assign(new Error("Snow Day cannot be reached. Check the internet and try again."), { code: "offline", status: 0 });      // "reset" would replace a card we do not know of
  const { cid, cards } = S.room, ids = x ? [x.id] : cards.no_card, left = () => S.room.cardsLost || ids.some((id) => !S.room.cards.of.has(id));
  if (left()) {
    try { await (x ? calls().renew(cid, x.id) : calls().giveAll(cid)); }
    catch (e) { if (!isLost(e)) throw e; await freshCards(); if (left()) throw e; }          // the answer got lost: is the card there?
  }
  await freshBoth();
  return ids;
}

// ---------- the pictures ----------
let art = null;
/** The twelve drawings and their words. Always all twelve, in one order: what the browser and the web server's log remember says nothing about any card. */
export const pictures = () => art || (art = (async () => {
  const get = async (f) => { const r = await fetch("img/pictures/" + f); if (!r.ok) throw new Error(f); return r; };
  const names = await (await get("names.json")).json();
  return new Map(await Promise.all(names.map(async ({ id, say }) => [id, { say, svg: await (await get(id + ".svg")).text() }])));
})().catch((e) => { art = null; throw Object.assign(e, { code: "offline", status: 0, message: "The pictures did not load. Check the internet and try again." }); }));
/** One child's pictures in order. The drawing is our own file, so it may go in as markup; nothing else ever does. */
export const PictureRow = ({ ids, all }) => html`<ol class=${"pic-row of" + ids.length}>${ids.map((id, i) => html`<li key=${i}><span class="pic-art" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: all.get(id).svg }}></span><span class="pic-word"><b>${i + 1}</b>\u00a0${all.get(id).say}</span></li>`)}</ol>`;

let looks = null;
/** The looks of these screens, after the shared ones of the panels. */
export const looksReady = (part) => Promise.all([part, panelLooks(), looks || (looks = new Promise((ok, no) => {
  const l = Object.assign(document.createElement("link"), { rel: "stylesheet", href: "css/pictures.css", onload: ok, onerror: () => { looks = null; l.remove(); no(new Error("css")); } });
  document.head.append(l);
}))]).then(([m]) => m);

// ---------- small pieces ----------
/** A window goes to its next step: the keyboard and the screen reader begin at its title again. */
export function useStep(step) {
  const was = useRef(step);
  useEffect(() => { if (was.current === step) return; was.current = step; const all = document.querySelectorAll("dialog[open] h2"); if (all.length) all[all.length - 1].focus(); }, [step]);
}
export const PrintIcon = () => html`<svg class="i" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 9V3h10v6M7 17H3.5V9h17v8H17M7 14h10v7H7z" /></svg>`;
/** Names are hidden: nothing with a name or a picture opens until they are shown again. */
export const Covered = () => html`<div class="note"><p>Names are hidden now, and this window needs them. Show them only when nobody else can see your screen.</p><${Button} icon="eye" onClick=${showNames}>Show names</${Button}></div>`;

export function when(ms, tz) {
  const day = (t) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(t), at = new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", timeZone: tz });
  const ago = Math.round((Date.parse(day(new Date())) - Date.parse(day(new Date(ms)))) / 86400000);
  return (ago <= 0 ? "today" : ago === 1 ? "yesterday" : "on " + new Date(ms).toLocaleDateString(undefined, { month: "long", day: "numeric", timeZone: tz })) + " at " + at;
}

/** The same card works again. */
export async function unlock(x) {
  await calls().unlock(S.room.cid, x.id);
  toast(`${nameOf(x)} can try again with the same card.`);
  await freshCards();
}
export async function unlockAll() {
  const { unlocked } = await calls().unlockAll(S.room.cid);
  toast(unlocked ? `${plural(unlocked, "student")} can try again with the same cards.` : "Nobody is locked out now.");
  await freshCards();
}

// ---------- the windows ----------
const AddChild = lazy(() => import("./consent.js").then((m) => m.ready(m.AddChild)));      // a family class: with the parent's agreement
let Add = null, Print = null;
/** Fetched as soon as there is a button for them, so that a window opens at once, also when the connection has gone since. */
export const warm = () => (Print ? Promise.resolve() : Promise.all([import("./pictures-add.js"), import("./pictures-print.js")]).then(([a, p]) => { Add = a.AddStudents; Print = p.PrintCards; }));

/** One window at a time. win: ["add", "one" or "many"], ["print", ids or null, what to say first], ["renew", student], ["renewAll"] */
export function Windows({ win, open }) {
  const about = win && win[0];
  useEffect(() => { if (about) dropToasts(); if (about === "renewAll") freshCards(); }, [about]);       // an old message would lie over the buttons; the number of cards is the one of now
  const wait = (about === "add" || about === "print") && !Print;
  useEffect(() => { warm().then(() => wait && set({}), () => { if (wait) { oops(Object.assign(new Error("This part of the page did not load. Check the internet and try again."), { code: "offline", status: 0 })); open(null); } }); }, [wait]);
  if (!win || wait) return null;
  const [kind, what, said] = win;
  if (S.hide && kind !== "renew") return html`<${Dialog} key="hidden" title="Names are hidden" onClose=${() => open(null)}><${Covered} /></${Dialog}>`;
  if (kind === "add" && atHome()) return html`<${AddChild} key="child" onClose=${() => open(null)} onPrint=${(ids, text) => open(["print", ids, text])} />`;
  if (kind === "add") return html`<${Add} key=${kind + what} one=${what === "one"} onClose=${() => open(null)} onPrint=${(ids, text) => open(["print", ids, text])} />`;
  if (kind === "print") return html`<${Print} key=${kind} only=${what} said=${said} onClose=${() => open(null)} />`;
  if (kind === "renew" || kind === "renewAll") return html`<${Renew} key=${kind} x=${kind === "renew" ? what : null} onClose=${() => open(null)} onPrint=${(ids, text) => open(["print", ids, text])} />`;
  return null;
}

/** New pictures do not put out a Google account that was approved by mistake: links.js says so when there is one. */
const Warn = lazy(() => import("./links.js").then((m) => m.Warn));

/** New pictures for one student (x), or for everyone. When the answer is lost, the cards themselves tell whether it happened. */
function Renew({ x, onClose, onPrint }) {
  const s = useS(), { cid, info, cards } = s.room, count = cards ? cards.students.length : 0, [error, setError] = useState(""), before = useRef(null), n = x && nameOf(x);
  const done = async (many, held, lost) => {
    before.current = null; await freshBoth();
    onPrint(x ? [x.id] : null, (lost ? "The answer got lost on the way, but the new pictures were made. " : "") + (x ? `${n} has new pictures. Print the new card now, and throw the old one away.` : `${plural(many, "student has", "students have")} new pictures. Print the new cards now, and throw the old ones away.`) + (held ? " A Google account that was added can still sign in: only Undo in the private panel ends that." : ""));
  };
  /** @returns true when it did happen */
  const look = async () => {
    const now = printOf((await calls().cards(cid)).cards), was = before.current, changed = [...was].filter(([id, p]) => now.has(id) && now.get(id) !== p && (!x || id === x.id)).length;
    if (!changed) return false;
    const { links } = S.room; await done(changed, !!links && links.students.some((r) => r.linked && (!x || r.id === x.id)), true); return true;
  };
  const UNSURE = `Snow Day did not answer. The new pictures may have been made, and then the old ${x ? "card does" : "cards do"} not work any more. Check the internet, then press “Look again”.`;
  const run = async () => {
    setError("");
    try {
      if (before.current) { if (!await look()) { before.current = null; setError(`Nothing has changed: the old ${x ? "card still works" : "cards still work"}. You can try again.`); } return; }
      const was = printOf((await calls().cards(cid)).cards);
      before.current = was;
      const r = x ? await calls().renew(cid, x.id) : await calls().renewAll(cid);
      await done(x ? 1 : r.cards.length, x ? r.linked : r.linked.length);
    } catch (e) {
      if (!before.current) { setError(sayError(e)); return; }                  // nothing was sent yet
      if (!isLost(e)) { before.current = null; setError(sayError(e)); return; }
      try { if (!await look()) { before.current = null; setError(`Snow Day did not answer, and nothing has changed: the old ${x ? "card still works" : "cards still work"}. You can try again.`); } }
      catch { setError(UNSURE); }
    }
  };
  const close = () => { if (before.current && error) toast(`The new pictures ${x ? `for ${n} ` : ""}may have been made. Print the ${x ? "card" : "cards"} again before you use ${x ? "it" : "them"}.`, { kind: "bad" }); onClose(); };
  return html`<${Dialog} title=${x ? `New pictures for ${n}?` : "New pictures for everyone?"} onClose=${close} foot=${html`<${Button} onClick=${close}>Cancel</${Button}><${Button} kind=${x ? "main" : "danger"} disabled=${!x && !count} onClick=${run}>${error === UNSURE ? "Look again" : x ? "Make new pictures" : `Make ${plural(count, "new card")}`}</${Button}>`}>
    ${x ? html`<p>The old card stops working now. If ${n} is playing, the game asks them to sign in again.</p><p>Their character and coins stay. You can print the new card next.</p>`
      : html`<p>${count === 1 ? "The one card" : `All ${count} cards`} of this class stop working now. Students who are playing with a card are asked to sign in again.</p>
        <p>Each new card has ${info.pin_length} pictures. Characters and coins stay. You need to print and hand out the new cards.</p>`}
    <${Warn} quiet x=${x} />${error && html`<p class="error" role="alert">${error}</p>`}</${Dialog}>`;
}

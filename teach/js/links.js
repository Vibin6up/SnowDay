/* "Add Google" to a child with pictures (D89, D94): who asks, the teacher's yes or no, and Undo. Fetched with the class page.
   The list on the class page may be on a projector: it has the names of the roster and nothing else. What Google says about the account
   is private, so it shows only in the windows and in a child's private panel. */
import { useEffect, useRef, useState } from "./vendor/hooks.js";
import { S, api, sayError, set, toast, usePoll, useS } from "./state.js";
import { nameOf } from "./class-api.js";
import { freshRoom } from "./room.js";
import { Button, Icon, html, plural } from "./ui.js";
import { Dialog } from "./windows.js";
import { Covered, freshCards, isLost, unlock, useStep, when } from "./pictures-kit.js";
import { lastDay } from "./roster.js";

const calls = () => api.more((call) => {
  const at = (sid) => `/teacher/classes/${encodeURIComponent(S.room.cid)}/` + (sid ? `students/${encodeURIComponent(sid)}/google-link` : "google-links");
  return {
    list: () => call("GET", at()),
    approve: (sid, id, confirm) => call("POST", `${at(sid)}/${encodeURIComponent(id)}/approve`, confirm ? { confirm: true } : {}),
    refuse: (sid, id) => call("POST", `${at(sid)}/${encodeURIComponent(id)}/refuse`, {}),
    undo: (sid) => call("DELETE", at(sid), {})
  };
});

// ---------- S.room.links: { picture_login, of: child's id -> { google, pictures, linked, request } } ----------
async function getLinks() {
  const room = S.room, mine = room.linksAsked = (room.linksAsked || 0) + 1, r = await calls().list(), links = { ...r, of: new Map(r.students.map((x) => [x.id, x])) };
  if (S.room === room && room.linksAsked === mine) { Object.assign(room, { links, linksLost: false, linksAt: Date.now() }); set({}); }      // else a newer answer is on its way
  return links;
}
const freshLinks = async () => { const room = S.room; if (room) try { await getLinks(); } catch { if (S.room === room) { room.linksLost = true; set({}); } } };
/** The list and the private panel both ask: not twice within a few seconds. */
const poll = () => { if (S.room && Date.now() - (S.room.linksAt || 0) > 7000) freshLinks(); };

// ---------- words ----------
/** The security review of D89 asks for this sentence wherever a teacher may suspect a wrong link. */
const ONLY_UNDO = "Printing new picture cards does not sign out a Google account that was approved by mistake. Only Undo does.";
const KIND = { student: "a school's student account", school: "a school or company account, not known as a student's", personal: "a personal account, not from a school" };
const About = ({ g }) => html`<p class="note"><b>Google account: ${g.google_name || "no name we can show"}</b><br />${KIND[g.google_account] || ""}</p>`;
const Private = () => html`<p class="private"><${Icon} n="lock" s="18" /><b>Private: not on the board.</b></p>`;

// ---------- whose name is it? ----------
/** "Maya R. 2" -> maya, r. The number at the end is ours, not the child's. */
const parts = (name) => { const [first, ...rest] = name.normalize("NFD").replace(/[\u0300-\u036f.]/g, "").toLowerCase().replace(/ \d+$/, "").trim().split(/\s+/); return [first, rest.join(" ")]; };
/** One letter more, less or different. */
const nearly = (a, b) => { if (a === b) return true; if (Math.min(a.length, b.length) < 3 || Math.abs(a.length - b.length) > 1) return false; let i = 0; while (i < a.length && a[i] === b[i]) i++; let j = 0; while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++; return Math.max(a.length, b.length) - i - j <= 1; };
/** How well do two names fit? 3 the same, 2 one may be the short form of the other ("Maya", "Maya R.", "Maya Ri."), 1 nearly, 0 no. */
function fit(a, b) {
  const [f, l] = parts(a), [g, m] = parts(b), last = l === m || l.startsWith(m) || m.startsWith(l);
  return f === g && l === m ? 3 : f === g && last ? 2 : nearly(f, g) && last ? 1 : 0;
}
const classmates = (x) => S.room.students.filter((o) => o.id !== x.id && o.status === "active");
/** The others whose name could be taken for this one's. Only names of the list, so it may stand on the class page. */
const alike = (x) => classmates(x).filter((o) => fit(x.display_name, o.display_name) > 0);
const sameName = (x, o) => x.display_name.toLowerCase() === o.display_name.toLowerCase();
/** The others whom this Google name fits as well as it fits x, or better. */
const rivals = (x, g) => { const mine = g.google_name ? fit(g.google_name, x.display_name) : 0; return g.google_name ? classmates(x).filter((o) => { const f = fit(g.google_name, o.display_name); return f > 0 && f >= mine; }) : []; };
/** With two of the same name, the day they last played helps to tell them apart. */
const told = (x, all) => (all.some((o) => o.id !== x.id && sameName(o, x)) ? `${x.display_name} (last played: ${lastDay(x.last_active_day, S.room.info.tz)})` : x.display_name);

const lastUntil = (ms, tz) => new Date(ms).toLocaleDateString(undefined, { month: "long", day: "numeric", timeZone: tz });
/** A sentence that ends with a name: "Leo K." has its dot already. */
const dot = (text) => (text.endsWith(".") ? text : text + ".");

/** Can the child get in with pictures now? @returns {{ ok, text, locked }} the truth in one sentence */
function way(x) {
  const { cards, cardsLost, links } = S.room, n = nameOf(x), card = cards && cards.of.get(x.id);
  if (!links.picture_login) return { ok: false, text: `${n} cannot sign in with pictures now, because picture cards are switched off. The switch is under “Code and class”. If it is not there, ask the owner of the site.` };
  if (!cards || cardsLost) return { ok: true, text: `${n} needs the picture card to sign in.` };
  if (!card) return { ok: false, text: `${n} has no picture card yet, so cannot sign in with pictures. Make one in the private panel.` };
  return card.locked ? { ok: false, locked: true, text: `${n} cannot sign in with pictures now: the card is locked after too many wrong tries.` } : { ok: true, text: `${n} can sign in with pictures.` };
}

/** Beside "New pictures", for one student (x) or for everyone. While we do not know who has a link, the sentence stands there too. */
export function Warn({ x }) {
  const { links } = useS().room;
  useEffect(() => { freshLinks(); }, []);
  const held = links ? (x ? [links.of.get(x.id)] : links.students).filter((r) => r && r.linked).length : 0;
  if (links && !held) return null;
  return html`<p class="note">${held > 0 && html`<b>${x ? `A Google account that was added can sign in as ${nameOf(x)} too.` : `${plural(held, "student")} can also sign in with a Google account that was added.`}</b> `}${ONLY_UNDO} Undo is in the student's private panel.</p>`;
}

// ---------- on the class page ----------
const FEW = 4;
export function LinksBar({ canEdit }) {
  const s = useS(), { cid, info, links, students } = s.room, [win, setWin] = useState(null), [all, setAll] = useState(false);
  useEffect(() => { freshLinks(); }, [cid, info.google_waiting]);
  usePoll(poll, 15000);
  const asks = links ? students.filter((x) => x.status === "active" && links.of.has(x.id) && links.of.get(x.id).request).map((x) => [x, links.of.get(x.id).request]).sort((a, b) => a[1].asked_at - b[1].asked_at) : [];
  const shown = all ? asks : asks.slice(0, FEW);
  return html`${asks.length > 0 && html`<section class="card asks links-asks" aria-label="Waiting to add Google"><h2 role="status">${plural(asks.length, "student asks", "students ask")} to add Google</h2>
      ${shown.map(([x, r]) => html`<div class="list-row" key=${r.id}><div><b>${nameOf(x)}</b><small>Asked ${when(r.asked_at, info.tz)}</small>${!s.hide && alike(x).length > 0 && html`<small class="warn">${alike(x).some((o) => sameName(o, x)) ? "Same name as another student" : "Another student has a similar name"}</small>`}</div>
        ${canEdit && html`<${Button} kind="main" aria-label=${`Approve Google for ${nameOf(x)}`} onClick=${() => setWin(["approve", x, r])}>Approve</${Button}><${Button} kind="quiet" aria-label=${`Not this child: ${nameOf(x)}`} onClick=${() => setWin(["refuse", x, r])}>Not this child</${Button}>`}</div>`)}
      ${asks.length > shown.length && html`<${Button} kind="quiet" icon="down" onClick=${() => setAll(true)}>Show all ${asks.length}</${Button}>`}
      ${!canEdit && html`<p class="hint">A teacher who can change this class says yes or no.</p>`}</section>`}
    <${Window} win=${win} open=${setWin} />`;
}

// ---------- in a student's private panel ----------
/** Something to answer or to undo: at the top of the panel. Otherwise nothing here, so the settings stay where they were. */
export function LinkPart({ x, canEdit }) {
  const s = useS(), { links, info } = s.room, [win, setWin] = useState(null), n = nameOf(x);
  useEffect(() => { freshLinks(); }, [x.id]);
  usePoll(poll, 15000);
  const row = links && links.of.get(x.id), g = row && (row.linked || row.request), shut = row && !row.google && !links.picture_login;
  const seen = g && (s.hide ? html`<p class="hint">Show names first to see the Google account.</p>` : html`<${About} g=${g} />`);
  // The window has its own place: it goes on saying what an Undo did when there is nothing left above it.
  return html`${g && html`<section class="plain pic-part" aria-label="Google"><h3>Google <span class=${"pill" + (row.linked ? "" : " warm")}>${row.linked ? "Added" : "Waiting for you"}</span></h3>
    ${row.linked ? html`<p>${n} can also sign in with Google. Approved ${when(g.approved_at, info.tz)}.</p>${seen}<p class="hint">${ONLY_UNDO}</p>
        ${canEdit && html`<div class="row"><${Button} icon="undo" onClick=${() => setWin(["undo", x, g])}>Undo Google</${Button}></div>`}`
      : html`<p>${n} asks to add a Google account. Asked ${when(g.asked_at, info.tz)}.</p>${seen}
        ${canEdit && html`<div class="row"><${Button} kind="main" onClick=${() => setWin(["approve", x, g])}>Approve</${Button}><${Button} onClick=${() => setWin(["refuse", x, g])}>Not this child</${Button}></div>`}`}</section>`}
    ${shut && html`<p class="error box">${n} has no way to sign in now. Picture cards are switched off, and no Google account is added. Switch picture cards on under “Code and class”. If the switch is not there, ask the owner of the site.</p>`}
    <${Window} win=${win} open=${setWin} />`;
}
/** Nothing to do about Google: one line at the end of the panel. */
export function LinkNone({ x }) {
  const { links, linksLost } = useS().room, row = links && links.of.get(x.id), n = nameOf(x);
  if (links ? !row || row.linked || row.request || !row.google && !links.picture_login : !linksLost) return null;
  return html`<section class="plain" aria-label="Google"><h3>Google</h3><p>${!links ? html`This did not load. <button type="button" class="link" onClick=${freshLinks}>Try again</button>`
    : row.google ? `${n} joined with Google and signs in with it${row.pictures && links.picture_login ? ", or with pictures" : ""}.` : `Not added. ${n} signs in with pictures.`}</p></section>`;
}

/** Before a child is taken out (x) or the class is archived: afterwards no teacher can undo an added Google account any more. */
export function Leaving({ x }) {
  const s = useS(), { links, linksLost, students } = s.room, [win, setWin] = useState(null);
  useEffect(() => { freshLinks(); }, []);
  if (!links) return linksLost ? html`<p class="note">If a Google account was added, it can still sign in after this. Was it added by mistake? Then press Undo in the private panel first.</p>` : null;
  const held = students.filter((o) => o.status === "active" && (!x || o.id === x.id) && links.of.has(o.id) && links.of.get(o.id).linked);
  return html`${held.length > 0 && html`<div class="note"><p><b>${x ? `The Google account that was added can still sign in as ${nameOf(x)} after this.` : `${plural(held.length, "Google account")} that you added can still sign in after this.`}</b> You cannot undo that any more then. Was ${held.length > 1 ? "one" : "it"} added by mistake? Undo it first.</p>
      ${held.length <= FEW ? html`<div class="row">${held.map((o) => html`<${Button} key=${o.id} icon="undo" onClick=${() => setWin(["undo", o, links.of.get(o.id).linked])}>${x ? "Undo Google first" : `Undo Google for ${nameOf(o)}`}</${Button}>`)}</div>` : html`<p>Undo is in the private panel of each student: ${held.map(nameOf).join(", ")}</p>`}</div>`}
    <${Window} win=${win} open=${setWin} />`;
}

// ---------- the windows ----------
/** win: ["approve" or "refuse", student, request] or ["undo", student, link]. The request is the one that was on the screen, never a newer one. */
function Window({ win, open }) {
  if (!win) return null;
  const [kind, x, what] = win, close = () => open(null), Kind = { approve: Approve, refuse: Refuse, undo: Undo }[kind];
  if (S.hide && kind !== "refuse") return html`<${Dialog} key="hidden" title="Names are hidden" onClose=${close}><${Covered} /></${Dialog}>`;
  return html`<${Kind} key=${kind + (what.id || what.approved_at)} x=${x} what=${what} onClose=${close} open=${open} />`;
}
/** The window for new pictures, when this class uses them now. */
const newPictures = (x) => (S.room.links.picture_login && S.room.cards && S.room.cards.picture_login && S.room.cards.of.has(x.id) && S.room.cards.ui.ready() ? S.room.cards.ui.renew : null);
const UNSURE = "Snow Day did not answer, so we do not know yet whether it worked. Check the internet and press the button again. Nothing happens twice.";
const SAME = "Snow Day did not answer, and nothing has changed. You can try again.";
/** The request or the link is not what it was: answered here before (its answer got lost), by a colleague, or taken back by the child. */
const MOVED = ["link_gone", "has_google", "not_linked"];

/**
 * Sends one answer. When the reply gets lost, or says that things have moved on, the list tells what is true now.
 * @returns {{ reply, row }} reply: the server's; or else row: how the list has the child now (null = not in the class any more)
 * Throws what the teacher has to read; for a lost reply that is a sentence of ours.
 */
async function send(x, work, same) {
  try { const reply = await work(); freshLinks(); return { reply }; }
  catch (e) {
    if (!isLost(e) && !MOVED.includes(e.code)) { freshLinks(); throw e; }
    let links;
    try { links = await getLinks(); } catch { throw Object.assign(new Error(UNSURE), { code: "unsure", status: 0 }); }
    const row = links.of.get(x.id) || null;
    if (isLost(e) && row && same(row)) throw Object.assign(new Error(SAME), { code: "unsure", status: 0 });
    return { row };
  }
}
/** One press at a time, and its error. */
function useWork() {
  const busy = useRef(false), [error, setError] = useState("");
  return { busy, error, setError, run: (work) => async () => { if (busy.current) return; busy.current = true; setError(""); try { await work(); } finally { busy.current = false; } } };
}
const Bad = ({ text }) => text && html`<p class="error box" role="alert">${text}</p>`;
const gone = (x) => toast(`${nameOf(x)} is not waiting to add Google any more.`);
/** Taken out or moved while the window was open: nothing here is left to answer. */
const left = (e, onClose) => { if (e.code !== "not_in_class") return false; onClose(); toast(sayError(e)); freshRoom(); return true; };

function Approve({ x, what: req, onClose, open }) {
  const s = useS(), { links, info } = s.room, n = nameOf(x), [step, setStep] = useState("ask"), [got, setGot] = useState(null), [who, setWho] = useState(""), { busy, error, setError, run } = useWork();
  useStep(step);
  const row = links.of.get(x.id), waits = !!row && !!row.request && row.request.id === req.id, asking = step === "ask" || step === "empty";
  const moved = (now) => { if (now && now.linked) { setGot({ linked: now.linked }); setStep("done"); } else { onClose(); gone(x); } };
  useEffect(() => { if (asking && !waits && !busy.current) moved(row); }, [waits]);          // taken back, or answered by a colleague
  const yes = (confirm) => run(async () => {
    try {
      const r = await send(x, () => calls().approve(x.id, req.id, confirm), (now) => now.request && now.request.id === req.id);
      if (r.reply) { setGot(r.reply); setStep("done"); } else moved(r.row);
    } catch (e) {
      if (left(e, onClose)) return;
      if (e.code === "google_has_empty_player") setStep("empty");
      else if (NO[e.code]) { setGot(NO[e.code]); setStep("no"); }             // the server has closed the request
      else setError(sayError(e));
    }
  });
  if (step === "done") return html`<${Dialog} title=${`${n} can sign in with Google now`} onClose=${onClose} foot=${html`${got.linked && html`<${Button} icon="undo" onClick=${() => open(["undo", x, got.linked])}>Undo</${Button}>`}<${Button} kind="main" onClick=${onClose}>Done</${Button}>`}>
    <${Private} />${got.linked && html`<${About} g=${got.linked} /><p>Approved ${when(got.linked.approved_at, info.tz)}.</p>`}<p>${got.removed_empty_player && "The empty player is removed. "}The pictures, character and coins stay as they were.</p>
    <p class="note"><b>Was this the wrong account?</b> ${ONLY_UNDO} You find Undo here and in the private panel of this student.</p></${Dialog}>`;
  if (step === "no") return html`<${Dialog} title="This Google account cannot be added" onClose=${onClose} foot=${html`<${Button} kind="main" onClick=${onClose}>OK</${Button}>`}>
    <p>${got}</p><p>The request is closed, and nothing else has changed. ${n} can ask again with another Google account. ${way(x).text}</p></${Dialog}>`;
  if (step === "empty") return html`<${Dialog} title="Remove the empty player?" onClose=${onClose} foot=${html`<${Button} onClick=${onClose}>Cancel</${Button}><${Button} kind="danger" onClick=${yes(true)}>Remove it and add Google</${Button}>`}>
    <p><b>This Google account already has an empty player. Remove it and add Google?</b></p><p>It was made when somebody signed in with Google before adding it here. It has no class, no coins and nothing saved. It is deleted for good.</p><p>The character and coins of ${n} stay.</p><${Bad} text=${error} /></${Dialog}>`;
  const used = req.own_player === "used", fits = rivals(x, req), near = alike(x), others = [...new Set([...fits, ...near])], all = [x, ...others], mine = req.google_name ? fit(req.google_name, x.display_name) : 3;
  // Two children could be meant: then the teacher says first which one asked. A wrong press on Approve alone does nothing.
  const pick = others.length > 0, blind = others.some((o) => told(o, all) === told(x, all)), names = (list) => list.map((o) => told(o, all)).join(" and ");
  const best = Math.max(0, ...fits.map((o) => fit(req.google_name, o.display_name))), first = fits.filter((o) => fit(req.google_name, o.display_name) === best);
  return html`<${Dialog} title=${`Add Google for ${n}?`} onClose=${onClose} foot=${html`<${Button} onClick=${() => open(["refuse", x, req])}>Not this child</${Button}>${used ? html`<${Button} kind="main" onClick=${onClose}>Close</${Button}>` : html`<${Button} kind="main" disabled=${pick && who !== x.id} onClick=${yes(false)}>Approve</${Button}>`}`}>
    <${Private} /><${About} g=${req} /><p>${req.started_by === "teacher" ? "Asked on a teacher's screen" : `Somebody who was signed in as ${used ? n : told(x, all)} asked`} ${when(req.asked_at, info.tz)}.</p>
    ${used ? html`<p><b>It cannot be added.</b> This Google account is used in Snow Day already, by another player or by a grown-up. Two games are never mixed together. Press “Not this child” to close the request.</p>`
      : html`${pick ? html`<div class="error box" role="alert">${fits.length > 0 ? html`${dot(`This Google name fits ${names(first)} ${best > mine ? "better than" : "as well as"} ${told(x, all)}`)}` : html`Another student here has ${near.some((o) => sameName(o, x)) ? "the same" : "a similar"} name: ${dot(names(near))}`} Is this the right child?</div>
        ${blind ? html`<p><b>Nothing here tells these two students apart.</b> Close this window and change one of the two names first (“More” beside the name). The picture card in each private panel shows who is who.</p>` : html`<h3 id="linkwhoq">Who asked to add Google?</h3><div class="choices left links-who" role="radiogroup" aria-labelledby="linkwhoq">${[...all].sort((a, b) => a.display_name.localeCompare(b.display_name) || a.id.localeCompare(b.id)).map((o) => html`<label key=${o.id} class=${"choice" + (who === o.id ? " on" : "")}><input type="radio" name="linkwho" checked=${who === o.id} onChange=${() => setWho(o.id)} /><span><b>${told(o, all)}</b></span></label>`)}</div>`}
        ${!blind && near.some((o) => sameName(o, x)) && html`<p class="hint">Not sure which is which? Look at the picture card in each private panel, or change one of the names first.</p>`}
        ${who && who !== x.id && html`<p role="status"><b>Then do not approve.</b> ${dot(`This request came from the game of ${told(x, all)}`)} Press “Not this child”. The other student can ask from their own game.</p>`}`
        : mine === 0 ? html`<p><b>The names are not the same.</b> Look twice before you approve.</p>` : mine < 3 && html`<p>Google writes the name a little differently.</p>`}<p>Ask ${n}: “Did you do this?” Whoever has this Google account can then sign in as ${n} and play.</p>`}<${Bad} text=${error} /></${Dialog}>`;
}
/** These three come with the yes, and the request is deleted then. The server's own words are for the child. */
const NO = {
  google_has_player: "This Google account already has a player of its own with something saved in it. Two games are never mixed together.",
  google_taken: "This Google account belongs to somebody else in Snow Day already.",
  google_not_for_players: "This Google account is not one for a student."
};

function Refuse({ x, what: req, onClose }) {
  const s = useS(), n = nameOf(x), { busy, error, setError, run } = useWork(), row = s.room.links.of.get(x.id), waits = !!row && !!row.request && row.request.id === req.id;
  const moved = (now) => { onClose(); if (now && now.linked) toast(`Somebody has approved this Google account for ${n} already. If that was a mistake, press Undo in the private panel.`, { kind: "bad" }); else gone(x); };
  useEffect(() => { if (!waits && !busy.current) moved(row); }, [waits]);
  const no = run(async () => {
    try {
      const r = await send(x, () => calls().refuse(x.id, req.id), (now) => now.request && now.request.id === req.id);
      if (!r.reply) { moved(r.row); return; }
      onClose();
      const renew = newPictures(x);
      toast(`The request of ${n} is deleted, and Google was not added.` + (renew ? " Did they not ask? Then somebody knows their pictures." : ""), { action: renew && { label: "New pictures", run: () => renew(x) } });
    } catch (e) { if (!left(e, onClose)) setError(sayError(e)); }
  });
  return html`<${Dialog} title=${`Not ${n}?`} onClose=${onClose} foot=${html`<${Button} onClick=${onClose}>Cancel</${Button}><${Button} kind="main" onClick=${no}>Do not add it</${Button}>`}>
    <p>The Google account is not added, and the request is deleted. ${way(x).text}</p><p>If ${n} did not ask, somebody else knows the pictures. Then make new pictures as well.</p><${Bad} text=${error} /></${Dialog}>`;
}

function Undo({ x, what: link, onClose }) {
  const s = useS(), { links } = s.room, n = nameOf(x), [done, setDone] = useState(false), { busy, error, setError, run } = useWork(), row = links.of.get(x.id);
  const same = (now) => !!now && !!now.linked && now.linked.approved_at === link.approved_at && now.linked.google_name === link.google_name;
  const replaced = () => { onClose(); toast(`Somebody has changed the Google account of ${n} meanwhile. Look at it again before you undo.`, { kind: "bad" }); };
  useStep(done ? "done" : "ask");
  useEffect(() => { if (!done && !busy.current && row && row.linked && !same(row)) replaced(); }, [row]);
  const undo = run(async () => {
    try {
      const now = (await getLinks().catch(() => links)).of.get(x.id);          // the call does not say which account it means, so look first
      if (now && now.linked && !same(now)) { replaced(); return; }
      await send(x, () => calls().undo(x.id), same);
      await Promise.all([getLinks().catch(() => {}), freshCards()]);           // is the picture card locked?
      setDone(true);
    } catch (e) { if (!left(e, onClose)) setError(sayError(e)); }
  });
  if (done) {
    const renew = newPictures(x), can = way(x);
    return html`<${Dialog} title="Google is taken off again" onClose=${onClose} foot=${html`${renew && html`<${Button} icon="fresh" onClick=${() => { onClose(); renew(x); }}>New pictures</${Button}>`}${can.locked && html`<${Button} icon="lock" onClick=${async () => { try { await unlock(x); } catch (e) { setError(sayError(e)); } }}>Unlock the card</${Button}>`}<${Button} kind="main" onClick=${onClose}>Done</${Button}>`}>
      <p>The Google account cannot get in as ${n} any more, and everybody who was signed in as ${n} is signed out.</p>
      <p class=${can.ok ? null : "error box"} role=${can.ok ? null : "alert"}>${can.text}</p>
      ${renew && html`<p>${can.locked ? "Did somebody guess? Then make new pictures: that opens the card too. If not, unlock it." : "Does somebody else know the pictures? Then make new ones too."}</p>`}<${Bad} text=${error} /></${Dialog}>`;
  }
  return html`<${Dialog} title=${`Undo Google for ${n}?`} onClose=${onClose} foot=${html`<${Button} onClick=${onClose}>Cancel</${Button}><${Button} kind="danger" onClick=${undo}>Undo Google</${Button}>`}>
    <${Private} /><${About} g=${link} /><p>This takes only the Google account off ${n}: it is signed out and cannot get in as ${n} any more. If ${n} is playing, the game asks them to sign in again. Character, coins and pictures stay.</p>
    ${row && row.apart_until && html`<p class="note"><b>${n} was two students, and you made them one.</b> Undo Google does not bring the other game back. Were they really two children? Then ask the owner of Snow Day to “Take them apart”: that brings back the other game and its Google account. It can be done until ${lastUntil(row.apart_until, s.room.info.tz)}, also after you press Undo Google. Until that day the Google account cannot be used for anything else.</p>`}
    ${!way(x).ok && html`<p class="error box">${way(x).text}</p>`}<p class="hint">${ONLY_UNDO}</p><${Bad} text=${error} /></${Dialog}>`;
}

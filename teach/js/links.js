/* "Add Google" to a child with pictures (D89, D94): who asks, the teacher's yes or no, and Undo. Fetched with the class page.
   The list on the class page may be on a projector: it has the names of the roster and nothing else. What Google says about the account
   is private, so it shows only in the windows and in a child's private panel. */
import { useEffect, useRef, useState } from "./vendor/hooks.js";
import { S, api, nameOf, sayError, set, toast, usePoll, useS } from "./state.js";
import { freshRoom } from "./room.js";
import { Button, Dialog, Icon, html, plural } from "./ui.js";
import { Covered, isLost, useStep, when } from "./pictures-kit.js";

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
/** "Maya R. 2" is the Maya R. of Google. */
const other = (x, g) => g.google_name && g.google_name.toLowerCase() !== x.display_name.replace(/ \d+$/, "").toLowerCase();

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
      ${shown.map(([x, r]) => html`<div class="list-row" key=${r.id}><div><b>${nameOf(x)}</b><small>Asked ${when(r.asked_at, info.tz)}</small></div>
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
  const row = links && links.of.get(x.id), g = row && (row.linked || row.request), window = html`<${Window} win=${win} open=${setWin} />`;
  if (!g) return window;                                 // the answer to an Undo may still be on the screen
  const seen = s.hide ? html`<p class="hint">Show names first to see the Google account.</p>` : html`<${About} g=${g} />`;
  return html`<section class="plain pic-part" aria-label="Google"><h3>Google <span class=${"pill" + (row.linked ? "" : " warm")}>${row.linked ? "Added" : "Waiting for you"}</span></h3>
    ${row.linked ? html`<p>${n} can also sign in with Google. Approved ${when(g.approved_at, info.tz)}.</p>${seen}<p class="hint">${ONLY_UNDO}</p>
        ${canEdit && html`<div class="row"><${Button} icon="undo" onClick=${() => setWin(["undo", x, g])}>Undo the Google link</${Button}></div>`}`
      : html`<p>${n} asks to add a Google account. Asked ${when(g.asked_at, info.tz)}.</p>${seen}
        ${canEdit && html`<div class="row"><${Button} kind="main" onClick=${() => setWin(["approve", x, g])}>Approve</${Button}><${Button} onClick=${() => setWin(["refuse", x, g])}>Not this child</${Button}></div>`}`}
    ${window}</section>`;
}
/** Nothing to do about Google: one line at the end of the panel. */
export function LinkNone({ x }) {
  const { links, linksLost } = useS().room, row = links && links.of.get(x.id), n = nameOf(x);
  if (links ? !row || row.linked || row.request : !linksLost) return null;
  return html`<section class="plain" aria-label="Google"><h3>Google</h3><p>${!links ? html`This did not load. <button type="button" class="link" onClick=${freshLinks}>Try again</button>`
    : row.google ? `${n} joined with Google and signs in with it.` : `Not added.${links.picture_login ? ` ${n} signs in with pictures.` : ""}`}</p></section>`;
}

// ---------- the windows ----------
/** win: ["approve" or "refuse", student, request] or ["undo", student, link]. The request is the one that was on the screen, never a newer one. */
function Window({ win, open }) {
  if (!win) return null;
  const [kind, x, what] = win, close = () => open(null), Kind = { approve: Approve, refuse: Refuse, undo: Undo }[kind];
  if (S.hide && kind !== "refuse") return html`<${Dialog} key="hidden" title="Names are hidden" onClose=${close}><${Covered} /></${Dialog}>`;
  return html`<${Kind} key=${kind + (what.id || "")} x=${x} what=${what} onClose=${close} open=${open} />`;
}
/** The window for new pictures, when this class uses them now. */
const newPictures = (x) => (S.room.links.picture_login && S.room.cards && S.room.cards.picture_login && S.room.cards.of.has(x.id) ? S.room.cards.ui.renew : null);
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
  const s = useS(), { links, info } = s.room, n = nameOf(x), [step, setStep] = useState("ask"), [got, setGot] = useState(null), { busy, error, setError, run } = useWork();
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
    <p>${got}</p><p>The request is closed, and nothing else has changed. ${n} can go on signing in with pictures, and can ask again with another Google account.</p></${Dialog}>`;
  if (step === "empty") return html`<${Dialog} title="Remove the empty player?" onClose=${onClose} foot=${html`<${Button} onClick=${onClose}>Cancel</${Button}><${Button} kind="danger" onClick=${yes(true)}>Remove it and link</${Button}>`}>
    <p><b>This Google account already has an empty player. Remove it and link?</b></p><p>It was made when somebody signed in with Google before adding it here. It has no class, no coins and nothing saved. It is deleted for good.</p><p>The character and coins of ${n} stay.</p><${Bad} text=${error} /></${Dialog}>`;
  const used = req.own_player === "used";
  return html`<${Dialog} title=${`Add Google for ${n}?`} onClose=${onClose} foot=${html`<${Button} onClick=${() => open(["refuse", x, req])}>Not this child</${Button}>${used ? html`<${Button} kind="main" onClick=${onClose}>Close</${Button}>` : html`<${Button} kind="main" onClick=${yes(false)}>Approve</${Button}>`}`}>
    <${Private} /><${About} g=${req} /><p>${req.started_by === "teacher" ? "Asked on a teacher's screen" : `Somebody who was signed in as ${n} asked`} ${when(req.asked_at, info.tz)}.</p>
    ${used ? html`<p><b>It cannot be added.</b> This Google account is used in Snow Day already, by another player or by a grown-up. Two games are never mixed together. Press “Not this child” to close the request.</p>`
      : html`${other(x, req) && html`<p><b>The names are not the same.</b> Look twice before you approve.</p>`}<p>Ask ${n}: “Did you do this?” Whoever has this Google account can then sign in as ${n} and play.</p>`}<${Bad} text=${error} /></${Dialog}>`;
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
    <p>The Google account is not added, and the request is deleted. ${n} can go on signing in with pictures.</p><p>If ${n} did not ask, somebody else knows the pictures. Then make new pictures as well.</p><${Bad} text=${error} /></${Dialog}>`;
}

function Undo({ x, what: link, onClose }) {
  const s = useS(), { links } = s.room, n = nameOf(x), [can, setCan] = useState(null), { error, setError, run } = useWork();
  useStep(can === null ? "ask" : "done");
  const undo = run(async () => {
    try { const r = await send(x, () => calls().undo(x.id), (now) => now.linked && now.linked.approved_at === link.approved_at); setCan(r.reply ? r.reply.can_sign_in : S.room.links.picture_login); }
    catch (e) { if (!left(e, onClose)) setError(sayError(e)); }
  });
  if (can !== null) { const renew = newPictures(x); return html`<${Dialog} title="The Google link is undone" onClose=${onClose} foot=${html`${renew && html`<${Button} icon="fresh" onClick=${() => { onClose(); renew(x); }}>New pictures</${Button}>`}<${Button} kind="main" onClick=${onClose}>Done</${Button}>`}>
    <p>The Google account cannot get in as ${n} any more, and everybody who was signed in as ${n} is signed out.</p>
    ${can ? html`<p>${n} can sign in again with pictures.</p>` : html`<p class="error box" role="alert">${n} cannot sign in now, because picture cards are switched off. Switch them on under “Code and class”, or ask the owner of the site.</p>`}
    ${renew && html`<p>Does somebody else know the pictures? Then make new ones too.</p>`}</${Dialog}>`; }
  return html`<${Dialog} title=${`Undo Google for ${n}?`} onClose=${onClose} foot=${html`<${Button} onClick=${onClose}>Cancel</${Button}><${Button} kind="danger" onClick=${undo}>Undo the link</${Button}>`}>
    <${Private} /><${About} g=${link} /><p>This account is signed out and cannot get in as ${n} any more. If ${n} is playing, the game asks them to sign in again. Character, coins and pictures stay.</p>
    ${!links.picture_login && html`<p class="error box">Picture cards are switched off for this class, so ${n} could not sign in at all until they are on again.</p>`}<p class="hint">${ONLY_UNDO}</p><${Bad} text=${error} /></${Dialog}>`;
}

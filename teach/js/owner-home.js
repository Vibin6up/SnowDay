/* "Needs you": who waits for a yes, and the school in numbers. */
import { useEffect, useState } from "./vendor/hooks.js";
import { S, useS } from "./state.js";
import { Button, Confirm, Icon, Loading, Trouble, html, plural } from "./ui.js";
import { ParentsOff, act, ago, day, desk, fail, here, keep, known, loadPending, putPending, schoolOf, said } from "./owner-office.js";

export function Home() {
  useS();
  const [lost, setLost] = useState(null), list = known("pending");
  const load = () => { setLost(null); return loadPending().catch((e) => { if (S.me) setLost(e); }); };
  useEffect(() => { load(); loadDoor().then(loadCounts).catch(() => {}); }, []);
  return html`<div class="head"><div><h1>Needs you</h1><p>${!list ? "" : list.pending.length ? `${plural(list.pending.length, "person waits", "people wait")} for your answer.` : "You are all caught up."}</p></div></div>
    ${known("door") === "shut" && html`<div class="banner"><${Icon} n="alert" /><div class="grow"><b>New students cannot sign in yet.</b> Your school's student rule is missing.</div><a class="btn main" href=${here("school")}>Set it up</a></div>`}
    ${list ? html`<${Queue} list=${list} />` : lost ? html`<${Trouble} error=${lost} retry=${load} />` : html`<${Loading} what="Looking who is waiting" />`}
    <${Numbers} />`;
}
/** Can a new student get in at all? */
async function loadDoor() {
  const rules = await desk.rules(), flags = await desk.flags();
  keep({ door: flags.student_signup === "pilot" && !rules.some((r) => r.outcome === "student") ? "shut" : "open" });
}

function Queue({ list }) {
  const [busy, setBusy] = useState(false), [ask, setAsk] = useState(null), open = list.parents_open;
  /** One answer. The person leaves the list; Undo puts them back to waiting, as what they said they are. */
  const answer = async (p, what, work, words) => {
    if (busy) return;
    setBusy(true);
    try {
      await act(what, work);
      putPending((all) => all.filter((x) => x.id !== p.id));
      said(words, async () => { await act(`Undo: ${p.display_name} waits again`, () => desk.change(p.id, { role: p.role, approval: "pending" })); await loadPending(); loadCounts().catch(() => {}); });
      loadCounts().catch(() => {});
    } catch (e) { fail(e); loadPending().catch(() => {}); }
    setBusy(false);
  };
  const approve = (p, role) => answer(p, `Approve ${p.display_name} as a ${role}`, () => (role === p.role ? desk.approve(p.id) : desk.change(p.id, { role, approval: "approved" })),
    role === p.role ? `${p.display_name} is approved as a ${role}.` : `${p.display_name} is approved as a ${role}. They sign in once more to see it.`);
  if (!list.pending.length) return html`<section class="card empty"><img src="img/village.svg" alt="" width="224" height="120" /><h2>Nobody is waiting</h2>
    <p>When a teacher or parent signs in for the first time, they show up here. You can also give a teacher a code. Then they do not have to wait.</p><a class="btn main" href=${here("codes")}><${Icon} n="key" />Make a teacher code</a></section>`;
  return html`<ul class="queue">${list.pending.map((p) => html`<li key=${p.id} class="card ask" aria-label=${p.display_name}>
      <div class="ask-who"><h2>${p.display_name} <span class="pill warm">Says: ${p.role}</span></h2><p class="any">${p.email || "The email address shows after their next sign-in"}</p>
        <p class="small">${schoolOf(p)}${p.domain ? "" : ". Ask this person another way first"}${p.approved_from_domain > 0 && p.workspace ? ` · ${plural(p.approved_from_domain, "approved adult")} from there` : ""}</p>
        <p class="small">Asked ${ago(p.asked_at)}, on ${day(p.asked_at)}</p></div>
      <div class="ask-do">${["teacher", "parent"].map((role) => { const off = role === "parent" && !open; return html`<${Button} key=${role} kind=${role === p.role ? "main" : ""} cls="tall" disabled=${off} aria-describedby=${off ? "parents-off-" + p.id : null}
          aria-label=${`Approve as ${role}: ${p.display_name}`} onClick=${() => approve(p, role)}>Approve as ${role}</${Button}>`; })}
        <${Button} cls="tall" aria-label=${`Deny: ${p.display_name}`} onClick=${() => answer(p, `Deny ${p.display_name}`, () => desk.deny(p.id), `${p.display_name} was denied. They cannot make classes.`)}>Deny</${Button}>
        <button type="button" class="link" aria-label=${`It's a student: ${p.display_name}`} onClick=${() => setAsk(p)}>It's a student</button>
        ${!open && html`<p class="small"><${ParentsOff} id=${"parents-off-" + p.id} /></p>`}</div></li>`)}</ul>
    ${list.more && html`<p class="note">More people are waiting. They show up here as you answer these.</p>`}
    ${ask && html`<${Confirm} title=${`Make ${ask.display_name} a student?`} yes="Make a student" danger onClose=${() => setAsk(null)} onYes=${async () => {
      await act(`Make ${ask.display_name} a student`, () => desk.change(ask.id, { role: "student" }));
      putPending((all) => all.filter((x) => x.id !== ask.id)); said(`${ask.display_name} is a student now.`); loadCounts().catch(() => {}); }}>
      <p>Their email address is deleted from Snow Day, and they are signed out. Next time they sign in, they go to the game and can type a class code.</p></${Confirm}>`}`;
}

// ---------- the school in numbers ----------
const PAGES = 6;                               // 300 accounts of a kind; after that the number gets a "+"
/** The server has no call for totals yet, so the lists are counted, one page after the other. Nothing of them is kept. */
async function tally(role, more = {}) {
  const midnight = new Date().setHours(0, 0, 0, 0), sum = { n: 0, classes: 0, today: 0, over: false };
  let after = null;
  for (let page = 0; page < PAGES; page++) {
    const r = await desk.find({ role, ...more, ...(after ? { after } : {}) });
    for (const a of r.accounts) { sum.n++; sum.classes += a.classes_owned; if (a.last_login_at >= midnight) sum.today++; }
    if (!(after = r.next)) return sum;
  }
  return { ...sum, over: true };
}
let counting = null, stale = false;
/** One count at a time. Asked again meanwhile: once more afterwards, because something changed. */
function loadCounts() {
  if (counting) { stale = true; return counting; }
  counting = (async () => {
    do {
      stale = false;
      const teacher = await tally("teacher", { approval: "approved" }), parent = await tally("parent", { approval: "approved" }), owner = await tally("owner"), student = await tally("student");
      keep({ counts: { teacher, parent, student, classes: { n: teacher.classes + parent.classes + owner.classes, over: teacher.over || parent.over }, today: { n: student.today, over: student.over } } });
    } while (stale && S.me);
  })().finally(() => { counting = null; });
  return counting;
}

function Numbers() {
  const c = known("counts"), tile = (key, one, many, to) => {
    const v = c && c[key], text = html`<b>${v ? (v.over ? `${v.n}+` : v.n) : "–"}</b><span>${v && v.n === 1 ? one : many}</span>`;
    return html`<li key=${key}>${to ? html`<a class="card number" href=${here(to)}>${text}</a>` : html`<div class="card number">${text}</div>`}</li>`;
  };
  return html`<h2 class="numbers-title">Your Snow Day</h2><ul class="numbers" aria-busy=${c ? null : "true"}>${tile("teacher", "teacher", "teachers", "people/teacher")}${tile("parent", "parent", "parents", "people/parent")}
    ${tile("student", "student", "students", "people/student")}${tile("classes", "class", "classes")}${tile("today", "student signed in today", "students signed in today")}</ul>`;
}

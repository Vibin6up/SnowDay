/* "Needs you": who waits. The rest (owner-extras.js) comes a moment later. */
import { useEffect, useState } from "./vendor/hooks.js";
import { S, useS } from "./state.js";
import { Button, Icon, Loading, Trouble, html, lazy, plural } from "./ui.js";
import { act, ago, day, desk, fail, here, keep, known, loadPending, putPending, said } from "./owner-office.js";

const ApproveTeacher = lazy(() => import("./owner-parts.js").then((m) => m.ApproveTeacher));
const Health = lazy(() => import("./owner-health.js").then((m) => m.Health));
const MakeStudent = lazy(() => import("./owner-parts.js").then((m) => m.MakeStudent));

export function Home() {
  useS();
  const [lost, setLost] = useState(null), [Extras, setExtras] = useState(null), [half, setHalf] = useState(false), list = known("pending");
  const load = () => { setLost(null); return loadPending().catch((e) => { if (S.me) setLost(e); }); };
  const more = () => import("./owner-extras.js").then((m) => { setExtras(m); setHalf(false); }, () => setHalf(true));
  useEffect(() => { load(); more(); }, []);
  return html`<div class="head"><div><h1>Needs you</h1><p>${!list ? "" : list.pending.length ? `${plural(list.pending.length, "person waits", "people wait")} for your answer.` : "You are all caught up."}</p></div></div>
    ${Extras && html`<${Health} quiet /><${Extras.Start} />`}
    ${list ? html`<${Queue} list=${list} Extras=${Extras} />` : lost ? html`<${Trouble} error=${lost} retry=${load} />` : html`<${Loading} what="Looking who is waiting" />`}
    ${Extras ? html`<${Extras.Numbers} />` : half && html`<p class="note" role="alert">Part of this page did not load. Check the internet. <${Button} onClick=${more}>Try again</${Button}></p>`}`;
}
function Queue({ list, Extras }) {
  const [busy, setBusy] = useState(false), [ask, setAsk] = useState(null), [sure, setSure] = useState(null), open = list.parents_open;
  // Undo puts the person back to waiting, as what they said they are.
  const answer = async (p, what, work, words) => {
    if (busy) return;
    setBusy(true);
    try {
      await act(what, work);
      putPending((all) => all.filter((x) => x.id !== p.id));
      said(words, async () => { await act(`Undo: ${p.display_name} waits again`, () => desk.change(p.id, { role: p.role, approval: "pending" })); await loadPending(); keep({ changed: Date.now() }); });
      keep({ changed: Date.now() });
    } catch (e) { fail(e); loadPending().catch(() => {}); }
    setBusy(false);
  };
  // Only a staff ending of one of the owner's schools says that somebody is a teacher: everybody else gets one more look (a stranger can buy a Workspace too).
  // Somebody without a school's address is most likely a parent (D115), and a stranger must not become a teacher by one slip.
  const priv = (p) => !p.workspace, order = (p) => (priv(p) ? ["parent", "teacher"] : ["teacher", "parent"]);
  const approve = (p, role) => answer(p, `Approve ${p.display_name} as a ${role}`, () => (role === p.role ? desk.approve(p.id) : desk.change(p.id, { role, approval: "approved" })), `${p.display_name} is approved as a ${role}.${role === p.role ? "" : " They sign in once more to see it."}`);
  if (!list.pending.length) return Extras && html`<${Extras.Nobody} />`;
  return html`<ul class="queue">${list.pending.map((p) => html`<li key=${p.id} class="card ask" aria-label=${p.display_name}>
      <div class="ask-who"><h2>${p.display_name} <span class="pill warm">Says: ${p.role}</span></h2><p class="any">${p.email || "Email address: after their next sign-in"}</p>
        <p class="small from">${Extras && html`<${Extras.From} p=${p} />`}</p>
        <p class="small">Asked ${ago(p.asked_at)}, on ${day(p.asked_at)}</p></div>
      <div class="ask-do">${order(p).map((role) => { const off = role === "parent" && !open; return html`<${Button} key=${role} kind=${(priv(p) ? role === "parent" : role === p.role) ? "main" : ""} cls="tall" disabled=${off} aria-describedby=${off ? "parents-off-" + p.id : null}
          aria-label=${`Approve as ${role}: ${p.display_name}`} onClick=${() => (role === "teacher" && !p.staff_ending ? setSure(p) : approve(p, role))}>Approve as ${role}</${Button}>`; })}
        <${Button} cls="tall" aria-label=${`Deny: ${p.display_name}`} onClick=${() => answer(p, `Deny ${p.display_name}`, () => desk.deny(p.id), `${p.display_name} was denied. They cannot make classes.`)}>Deny</${Button}>
        <button type="button" class="link" aria-label=${`It's a student: ${p.display_name}`} onClick=${() => setAsk(p)}>It's a student</button>
        ${!open && Extras && html`<p class="small"><${Extras.ParentsOff} id=${"parents-off-" + p.id} /></p>`}</div></li>`)}</ul>
    ${list.more && html`<p class="note">More people are waiting. They show up here as you answer these.</p>`}
    ${sure && html`<${ApproveTeacher} p=${sure} onClose=${() => setSure(null)} onDone=${() => { putPending((all) => all.filter((x) => x.id !== sure.id)); keep({ changed: Date.now() }); }} />`}
    ${ask && html`<${MakeStudent} p=${ask} onClose=${() => setAsk(null)} onDone=${() => { putPending((all) => all.filter((x) => x.id !== ask.id)); keep({ changed: Date.now() }); }} />`}`;
}

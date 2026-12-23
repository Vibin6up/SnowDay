/* "My classes": a card for each class, and the archived ones below (archived.js, fetched when there are any). */
import { useEffect, useState } from "./vendor/hooks.js";
import { api, go, loadClasses, usePoll, useS } from "./state.js";
import { isSample } from "./backend.js";
import { Button, Icon, html, lazy, plural } from "./ui.js";

const Archived = lazy(() => import("./archived.js").then((m) => m.Archived));
export const HOW = { open: "Anyone with the code can join", approve: "You say yes to each student", locked: "Joining is locked" };

export function Home() {
  const s = useS(), { classes, may_create, limit, used } = s.classes;
  const active = classes.filter((c) => c.status === "active"), old = classes.filter((c) => c.status !== "active");
  useEffect(() => { loadClasses().catch(() => {}); }, []);
  usePoll(() => loadClasses().catch(() => {}), 30000);
  return html`<${Offer} /><div class="head"><div><h1>My classes</h1><p>${active.length ? `${plural(used, "class", "classes")} of ${limit}` : "Let's set up your first class."}</p></div>
      ${active.length > 0 && html`<${Button} kind="main" icon="plus" data-tour="new-class" disabled=${!may_create || used >= limit} onClick=${() => go("/new")}>New class</${Button}>`}</div>
    ${active.length > 0 && used >= limit && html`<p class="note">You have as many classes as your account allows. Archive one to make room.</p>`}
    ${!active.length && html`<section class="card empty"><img src="img/village.svg" alt="" width="280" height="150" /><h2>Your class is three steps away</h2>
      <ol class="steps-list"><li>Name your class and pick its grade.</li><li>Show the class code on the board.</li><li>Watch your students arrive.</li></ol>
      <${Button} kind="main" icon="plus" cls="tall" data-tour="new-class" onClick=${() => go("/new")}>Make a class</${Button}></section>`}
    <ul class="class-grid">${active.map((c) => html`<li key=${c.id}><a class="card class-card" data-tour="class-card" href=${"#/c/" + c.id}>
      <span class="tag">Grade ${c.grade}${c.room_number ? ` · Room ${c.room_number}` : ""}</span><h2>${c.name}</h2>
      <p class="big-count"><b>${c.students}</b> ${c.students === 1 ? "student" : "students"}</p>
      <p class="class-foot"><span class="code">${c.code}</span>${c.waiting > 0 ? html`<span class="pill warm">${c.waiting} waiting</span>` : c.join_mode === "locked" ? html`<span class="pill"><${Icon} n="lock" s="14" />Locked</span>` : null}</p></a></li>`)}</ul>
    ${old.length > 0 && html`<${Archived} old=${old} />`}`;
}

/** The guided tour (teach/tour/) is offered until it is answered once. The answer is kept with the account. */
function Offer() {
  const [on, setOn] = useState(false), ask = (...a) => api.more((call) => call(...a));
  useEffect(() => { if (!isSample) ask("GET", "/me/tour").then((t) => setOn(!t.offered), () => {}); }, []);
  return on && html`<section class="card row"><p class="grow"><b>New here?</b> See how it all works in a few minutes, on a made-up class.</p><${Button} onClick=${() => { setOn(false); ask("PUT", "/me/tour", {}).catch(() => {}); }}>Not now</${Button}><a class="btn main" href="?tour=start">Show me around</a></section>`;
}

/* "My classes": a card for each class, and the archived ones below. */
import { useEffect, useState } from "./vendor/hooks.js";
import { S, api, didIt, go, loadClasses, oops, putClass, usePoll, useS } from "./state.js";
import { Button, Confirm, Field, Icon, Menu, html, plural } from "./ui.js";

const day = (d) => new Date(d + "T12:00:00").toLocaleDateString(undefined, { month: "long", day: "numeric" });
export const HOW = { open: "Anyone with the code can join", approve: "You say yes to each student", locked: "Joining is locked" };

export function Home() {
  const s = useS(), { classes, may_create, limit, used } = s.classes, [ask, setAsk] = useState(null);
  const active = classes.filter((c) => c.status === "active"), old = classes.filter((c) => c.status !== "active");
  useEffect(() => { loadClasses().catch(() => {}); }, []);
  usePoll(() => loadClasses().catch(() => {}), 30000);
  const back = async (c) => { try { putClass(await api.restore(c.id)); await loadClasses(); didIt(`${c.name} is back, with a new class code.`); } catch (e) { oops(e); } };
  return html`<div class="head"><div><h1>My classes</h1><p>${active.length ? `${plural(used, "class", "classes")} of ${limit}` : "Let's set up your first class."}</p></div>
      ${active.length > 0 && html`<${Button} kind="main" icon="plus" disabled=${!may_create || used >= limit} onClick=${() => go("/new")}>New class</${Button}>`}</div>
    ${active.length > 0 && used >= limit && html`<p class="note">You have as many classes as your account allows. Archive one to make room.</p>`}
    ${!active.length && html`<section class="card empty"><img src="img/village.svg" alt="" width="280" height="150" /><h2>Your class is three steps away</h2>
      <ol class="steps-list"><li>Name your class and pick its grade.</li><li>Show the class code on the board.</li><li>Watch your students arrive.</li></ol>
      <${Button} kind="main" icon="plus" cls="tall" onClick=${() => go("/new")}>Make a class</${Button}></section>`}
    <ul class="class-grid">${active.map((c) => html`<li key=${c.id}><a class="card class-card" href=${"#/c/" + c.id}>
      <span class="tag">Grade ${c.grade}${c.room_number ? ` · Room ${c.room_number}` : ""}</span><h2>${c.name}</h2>
      <p class="big-count"><b>${c.students}</b> ${c.students === 1 ? "student" : "students"}</p>
      <p class="class-foot"><span class="code">${c.code}</span>${c.waiting > 0 ? html`<span class="pill warm">${c.waiting} waiting</span>` : c.join_mode === "locked" ? html`<span class="pill"><${Icon} n="lock" s="14" />Locked</span>` : null}</p></a></li>`)}</ul>
    ${old.length > 0 && html`<section class="card list"><h2>Archived classes</h2>
      ${old.map((c) => html`<div class="list-row" key=${c.id}><div><b>${c.name}</b><small>Grade ${c.grade}${c.restore_until ? ` · You can bring it back until ${day(c.restore_until)}` : ""}</small></div>
        ${c.my_role === "owner" && html`<${Button} icon="undo" onClick=${() => back(c)}>Bring back</${Button}><${Menu} label=${`More for ${c.name}`} items=${[{ label: "Delete for good", icon: "bin", danger: true, run: () => setAsk(c) }]} />`}</div>`)}</section>`}
    ${ask && html`<${DeleteClass} c=${ask} onClose=${() => setAsk(null)} />`}`;
}

function DeleteClass({ c, onClose }) {
  const [typed, setTyped] = useState("");
  return html`<${Confirm} title="Delete this class for good?" yes="Delete for good" danger disabled=${typed.trim() !== c.name} onClose=${onClose} onYes=${async () => {
      await api.deleteClass(c.id, c.name); await loadClasses().catch(() => {}); didIt(`${c.name} was deleted.`); }}>
    <p>The class, its settings and its reports are removed. <b>This cannot be undone.</b> Students keep their own characters.</p>
    <${Field} label=${`To be sure, type the class name: ${c.name}`} value=${typed} onInput=${setTyped} autocomplete="off" spellcheck="false" data-first="1" /></${Confirm}>`;
}

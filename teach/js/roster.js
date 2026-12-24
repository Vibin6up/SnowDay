/* The students of a class. This list may be on a projector: no question grades, no supports, only a mark and a number where a
   student has settings of their own. */
import { useState } from "./vendor/hooks.js";
import { atHome, change, freshRoom, openChild } from "./room.js";
import { S, api, didIt, go, oops, sayError, set, useS } from "./state.js";
import { addWithCards, mayCards, nameOf } from "./class-api.js";
import { Button, Icon, Menu, html, lazy, plural, withLooks } from "./ui.js";
import { Confirm, Dialog, Field, Mark, Tip } from "./windows.js";

const HomeCard = lazy(() => import("./consent.js").then((m) => m.ready(m.HomeCard)));      // a family class: who may be let in is there
/** An added Google account goes on after a child is taken out: links.js says so. */
const Leaving = lazy(() => import("./links.js").then((m) => m.Leaving));
const StudentPanel = lazy(() => withLooks(import("./student.js")).then((m) => m.StudentPanel));

/** The one place for live numbers. null = nothing yet, and the list has no columns for them. Once the call for them
    (GET /teacher/classes/{cid}/live) is there, give { here, questions, coins, last } and the real columns take its place. */
export const liveFacts = (student) => null;          // eslint-disable-line no-unused-vars
const LIVE = [["here", "Here now"], ["questions", "Questions today"], ["coins", "Coins"]];

export function lastDay(d, tz) {
  if (!d) return "Not yet";
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date()), days = Math.round((Date.parse(today) - Date.parse(d)) / 86400000);
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : new Date(d + "T12:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
const HUES = ["#1C5FAF", "#1F7A48", "#9A4B12", "#7A3E9D", "#0E6E7C", "#A8324A"];
/** What picture login adds to this list (pictures-class.js), or null. */
const cardsUi = () => (S.room.cards && S.room.cards.picture_login ? S.room.cards.ui : null);
const Face = ({ s }) => { const n = nameOf(s); return html`<span class="face" aria-hidden="true" style=${{ background: S.hide ? "#5C677D" : HUES[[...s.id].reduce((a, c) => a + c.charCodeAt(0), 0) % HUES.length] }}>${S.hide ? n.slice(8) : n.charAt(0)}</span>`; };

export function Roster({ canEdit, onBig }) {
  const s = useS(), { cid, info, students } = s.room;
  const [find, setFind] = useState(""), [show, setShow] = useState("all"), [sort, setSort] = useState(["name", 1]), [ask, setAsk] = useState(null);
  const active = students.filter((x) => x.status === "active"), asks = atHome() ? [] : students.filter((x) => x.status === "pending"), gone = students.filter((x) => x.status === "removed");
  const own = active.filter((x) => x.own_settings > 0), kind = show === "own" && !own.length || show === "gone" && !gone.length ? "all" : show;
  const twice = new Set(active.map((x) => x.display_name.toLowerCase()).filter((n, i, a) => a.indexOf(n) !== i));
  const words = find.trim().toLowerCase(), by = { name: (x) => nameOf(x), look: (x) => x.appearance_grade || 0, last: (x) => x.last_active_day || "" }[sort[0]];
  const rows = (kind === "own" ? own : kind === "gone" ? gone : active).filter((x) => !words || nameOf(x).toLowerCase().includes(words))
    .sort((a, b) => { const p = by(a), q = by(b); return sort[1] * (typeof p === "number" ? p - q : p.localeCompare(q, undefined, { numeric: true })) || nameOf(a).localeCompare(nameOf(b)); });
  if (atHome() && !s.room.home) return html`<${HomeCard} />`;
  const live = rows.some(liveFacts);
  const quiet = (work) => async (...a) => { try { await work(...a); } catch (e) { oops(e); freshRoom(); } };

  const letIn = quiet(async (x) => { await change(x.id, { status: "active", own_settings: 0, appearance_grade: info.grade }, () => api.admit(cid, x.id)); didIt(`${nameOf(x)} is in the class.`, () => change(x.id, { status: "removed" }, () => api.remove(cid, x.id))); });
  const allIn = quiet(async () => { let n = 0; for (const x of asks) { await change(x.id, { status: "active", own_settings: 0, appearance_grade: info.grade }, () => api.admit(cid, x.id)); n++; } didIt(`${plural(n, "student is", "students are")} in the class.`); });
  const cards = cardsUi(), menu = (x) => [
    { label: "Open the private panel", icon: "sliders", run: () => openChild(x.id) },
    canEdit && { label: "Change the name", icon: "pencil", run: () => setAsk(["rename", x]) },
    canEdit && { label: "Move to another class", icon: "swap", run: () => setAsk(["move", x]) },
    ...(cards && canEdit ? cards.menu(x) : []),
    canEdit && { label: "Take out of the class", icon: "out", danger: true, run: () => setAsk(["remove", x]) }];
  const head = (id, text, tip) => html`<th scope="col" class=${tip ? "has-tip" : null} aria-sort=${sort[0] === id ? (sort[1] > 0 ? "ascending" : "descending") : null}><button type="button" onClick=${() => setSort([id, sort[0] === id ? -sort[1] : 1])}>${text}<${Icon} n="down" s="14" /></button>${tip}</th>`;
  const Ask = ask && { rename: Rename, move: Move, remove: Remove, no: SayNo }[ask[0]];

  return html`${atHome() && html`<${HomeCard} />`}${asks.length > 0 && html`<section class=${"card asks" + (asks.length === 1 ? " one" : "")} aria-label="Waiting to join"><div class="row spread"><h2>${plural(asks.length, "student wants", "students want")} to join</h2>${asks.length > 1 && canEdit && html`<${Button} icon="check" onClick=${allIn}>Let everyone in</${Button}>`}</div>
      ${asks.map((x) => html`<div class="list-row" key=${x.id}><${Face} s=${x} /><b class="grow">${nameOf(x)}</b>${canEdit && html`<${Button} kind="main" onClick=${() => letIn(x)}>Let in</${Button}><${Button} kind="quiet" onClick=${() => setAsk(["no", x])}>Say no</${Button}>`}</div>`)}</section>`}
    ${!active.length && !gone.length ? atHome() ? null : cards ? cards.none(onBig) : html`<section class="card empty"><img src="img/village.svg" alt="" width="280" height="150" /><h2>No students yet</h2><p>Put the code on the board. Students go to <b>${location.host}</b>, sign in and type it. They show up here by themselves.</p>${canEdit && mayCards() ? html`<div class="row center"><${Button} kind="main" icon="plus" cls="tall" onClick=${quiet(() => addWithCards(info))}>Add students and print picture cards</${Button}><${Button} icon="big" cls="tall" onClick=${onBig}>Show the code</${Button}></div>` : html`<${Button} kind="main" icon="big" cls="tall" onClick=${onBig}>Show the code</${Button}>`}</section>`
      : html`<section class="card table-card"><div class="tools"><h2>${kind === "gone" ? "Taken out" : "Students"} <span class="soft">${rows.length}</span></h2>
        <input class="search" type="search" data-tour="find" aria-label="Find a student" placeholder="Find a student" value=${find} onInput=${(e) => setFind(e.currentTarget.value)} />
        <div class="filters" role="group" aria-label="Which students">${[["all", `All ${active.length}`], own.length && ["own", html`<${Mark} /> Own settings ${own.length}`], gone.length && ["gone", `Taken out ${gone.length}`]].filter(Boolean).map(([v, t]) => html`<button type="button" key=${v} aria-pressed=${String(kind === v)} class=${kind === v ? "on" : ""} onClick=${() => setShow(v)}>${t}</button>`)}</div>
        <${Button} kind="quiet" icon="undo" cls="undo-last" data-tour="undo" disabled=${!s.undo} title=${s.undo ? s.undo.text : "Nothing to undo"} onClick=${() => s.undo && s.undo.run()}>Undo</${Button}>
        <${Button} icon="sliders" onClick=${() => go(`/c/${cid}/settings`)}>Class settings</${Button}></div>
      ${!rows.length ? html`<p class="note">${words ? `No student matches “${find}”.` : "Nobody is in the class now."}</p>` : kind === "gone" ? rows.map((x) => html`<div class="list-row" key=${x.id}><${Face} s=${x} /><div class="grow"><b>${nameOf(x)}</b></div>
          ${canEdit && html`<${Button} icon="undo" onClick=${quiet(async () => { const r = await change(x.id, { status: "active" }, () => api.admit(cid, x.id)); const back = !r.student || r.student.status === "active"; didIt(back ? `${nameOf(x)} is back in the class.` : `${nameOf(x)} can come back by typing the class code.`, back ? () => change(x.id, { status: "removed" }, () => api.remove(cid, x.id)) : null); })}>Bring back</${Button}>`}</div>`)
      : html`<table class="roster"><thead><tr>${head("name", "Student")}${head("look", "Grade Level", html`<${Tip} id="gradecol" about="Grade Level">Affects player appearance</${Tip}>`)}${live ? LIVE.map(([k, t]) => html`<th scope="col" key=${k}>${t}</th>`) : null}${head("last", "Last played")}<th scope="col"><span class="sr">More</span></th></tr></thead>
        <tbody>${rows.map((x) => { const f = liveFacts(x) || {}, n = nameOf(x); return html`<tr key=${x.id}>
          <th scope="row"><button type="button" class="who" data-tour="student" onClick=${() => openChild(x.id)}><${Face} s=${x} /><span class="clip">${n}</span>
            ${x.own_settings > 0 && html`<span class="own" data-tour="own-mark" title="Settings of their own. Open the private panel to see them."><${Mark} label=${plural(x.own_settings, "own setting")} /><span aria-hidden="true">${x.own_settings}</span></span>`}</button>
            ${!s.hide && twice.has(x.display_name.toLowerCase()) && html`<small class="warn">Same name as another student</small>`}${cards && cards.badge(x)}</th>
          <td data-l="Grade Level">Grade ${x.appearance_grade}</td>${live ? LIVE.map(([k, t]) => html`<td key=${k} data-l=${t}>${f[k] ?? "–"}</td>`) : null}<td data-l="Last played" data-tour="last-played">${lastDay(f.last || x.last_active_day, info.tz)}</td>
          <td class="more" data-tour="student-menu"><${Menu} label=${`More for ${n}`} items=${menu(x)} /></td></tr>`; })}</tbody></table>`}</section>`}
    ${s.child && html`<${StudentPanel} key=${s.child.sid} canEdit=${canEdit} cards=${cards} />`}
    ${Ask && html`<${Ask} x=${ask[1]} onClose=${() => setAsk(null)} />`}`;
}

function Rename({ x, onClose }) {
  const { cid, students } = S.room, [name, setName] = useState(S.hide ? "" : x.display_name), [error, setError] = useState(""), [sure, setSure] = useState("");
  const save = async () => {
    const to = name.trim();
    if (!to) { setError("Type a name."); return; }
    if (to === x.display_name) { onClose(); return; }
    if (sure !== to && students.some((o) => o.id !== x.id && o.status === "active" && o.display_name.toLowerCase() === to.toLowerCase())) { setSure(to); setError("Another student in this class has this name. Add a letter to tell them apart, or press Save again to keep it."); return; }
    try {
      await change(x.id, { display_name: to }, () => api.changeStudent(cid, x.id, { display_name: to }));
      onClose(); didIt("The name is changed.", () => change(x.id, { display_name: x.display_name }, () => api.changeStudent(cid, x.id, { display_name: x.display_name })));
    } catch (e) { setError(sayError(e)); }
  };
  return html`<${Dialog} title="Change the name" onClose=${onClose} foot=${html`<${Button} onClick=${onClose}>Cancel</${Button}><${Button} kind="main" onClick=${save}>Save</${Button}>`}>
    <form onSubmit=${(e) => { e.preventDefault(); e.currentTarget.closest("dialog").querySelector(".btn.main").click(); }}><${Field} label=${S.hide ? `New name for ${nameOf(x)}` : "Name other students see"} hint="A first name and a last initial work well. Leave out full last names." value=${name} error=${error} onInput=${(v) => { setName(v); setError(""); }} maxlength="24" autocomplete="off" spellcheck="false" data-first="1" /></form>${cardsUi() && cardsUi().note("rename", x)}</${Dialog}>`;
}
function Remove({ x, onClose }) {
  const { cid } = S.room, n = nameOf(x);
  return html`<${Confirm} title=${`Take ${n} out of the class?`} yes="Take out" danger onClose=${onClose} onYes=${async () => { await change(x.id, { status: "removed" }, () => api.remove(cid, x.id)); set({ child: null }); didIt(`${n} is out of the class.`, () => change(x.id, { status: "active" }, () => api.admit(cid, x.id))); }}>
    <p>${n} keeps their character and coins. You can bring them back from “Taken out”.</p>${cardsUi() && cardsUi().note("remove", x)}<${Leaving} quiet x=${x} /></${Confirm}>`;
}
function SayNo({ x, onClose }) {
  const { cid } = S.room, n = nameOf(x);
  return html`<${Confirm} title=${`Say no to ${n}?`} yes="Say no" onClose=${onClose} onYes=${async () => { await change(x.id, { status: "removed" }, () => api.remove(cid, x.id)); didIt(`${n} was not let in.`); }}><p>They are told to talk to you. If this was a mistake, press “Bring back” under “Taken out”, and the class code works for them again.</p></${Confirm}>`;
}
function Move({ x, onClose }) {
  const { cid } = S.room, n = nameOf(x), others = S.classes.classes.filter((c) => c.id !== cid && c.status === "active" && c.my_role !== "viewer"), [to, setTo] = useState(others.length === 1 ? others[0].id : "");
  if (!others.length) return html`<${Dialog} title=${`Move ${n}`} onClose=${onClose} foot=${html`<${Button} kind="main" onClick=${onClose}>OK</${Button}>`}><p>You have only this class. Make another class first, then you can move students into it.</p></${Dialog}>`;
  const target = others.find((c) => c.id === to);
  return html`<${Confirm} title=${`Move ${n} to another class`} yes="Move" disabled=${!to} onClose=${onClose} onYes=${async () => { await change(x.id, { status: "left" }, () => api.move(cid, x.id, to).then(() => null)); set({ child: null });
      didIt(`${n} is now in ${target.name}.`, async () => { await api.move(to, x.id, cid); await freshRoom(); }); }}>
    <div class="choices left">${others.map((c) => html`<label class=${"choice" + (c.id === to ? " on" : "")} key=${c.id}><input type="radio" name="to" checked=${c.id === to} onChange=${() => setTo(c.id)} /><span><b>${c.name}</b><small>Grade ${c.grade} · ${plural(c.students, "student")}</small></span></label>`)}</div>
    <p class="hint">They keep their character and coins, and get the settings of the new class. Their own settings stay behind.</p>${cardsUi() && cardsUi().note("move", x, target)}</${Confirm}>`;
}

/* The three-step start: name and grade, show the code, students appear. */
import { useEffect, useRef, useState } from "./vendor/hooks.js";
import { openRoom, freshRoom } from "./room.js";
import { S, set, api, go, loadClasses, oops, sayError, toast, usePoll, useS } from "./state.js";
import { addWithCards, mayCards, nameOf, putClass } from "./class-api.js";
import { Button, Icon, Trouble, html, plural } from "./ui.js";
import { copyText, Field, joinLink, Pick } from "./windows.js";

const GRADES = [1, 2, 3, 4, 5].map((g) => [g, String(g)]);
// Browsers still give some places their old names, which the server's list does not have.
const OLD_ZONES = { "America/Indianapolis": "America/Indiana/Indianapolis", "America/Louisville": "America/Kentucky/Louisville", "America/Buenos_Aires": "America/Argentina/Buenos_Aires" };

/** The class name is typed to delete a class and picked from lists, so one teacher does not have it twice. */
export const nameTaken = (name, but) => ((S.classes && S.classes.classes) || []).some((c) => c.id !== but && c.name.trim().toLowerCase() === name.trim().toLowerCase());
export const TAKEN = "You already have a class with this name. Pick another one, such as “Period 2”.";

const isParent = () => S.me.user.role === "parent";       // a family class goes on with the parent's agreement, not with a code on the board
const Steps = ({ at }) => !isParent() && html`<ol class="steps" aria-label="Steps">${(mayCards() ? ["Name and grade", "Add students", "Print the cards"] : ["Name and grade", "Show the code", "Students join"]).map((t, i) => html`<li key=${t} class=${i + 1 < at ? "done" : i + 1 === at ? "now" : ""} aria-current=${i + 1 === at ? "step" : null}>
  <b>${i + 1 < at ? html`<${Icon} n="check" s="16" />` : i + 1}</b><span>${t}</span></li>`)}</ol>`;

export function NewClass() {
  const s = useS(), [name, setName] = useState(""), [grade, setGrade] = useState(0), [room, setRoom] = useState(""), [errors, setErrors] = useState({});
  const form = useRef();
  const make = async () => {
    const wrong = {};
    if (!name.trim()) wrong.name = "Give the class a name."; else if (nameTaken(name)) wrong.name = TAKEN;
    if (!grade) wrong.grade = "Pick a grade.";
    setErrors(wrong);
    if (Object.keys(wrong).length) { setTimeout(() => { const f = form.current && form.current.querySelector("[aria-invalid],.wrong input"); if (f) f.focus(); }); return; }
    const body = { name: name.trim(), grade }, zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (room.trim()) body.room_number = room.trim();
    if (zone) body.tz = OLD_ZONES[zone] || zone;
    try {
      let c;
      try { c = await api.createClass(body); }
      catch (e) { if (!(e.fields && e.fields.tz)) throw e; delete body.tz; c = await api.createClass(body); }     // the site's own time zone then
      putClass(c);
      loadClasses().catch(() => {});
      location.replace(`#/c/${c.id}${isParent() ? "" : "/start"}`);      // its own address: a reload stays here, and "Back" does not offer the empty form
    } catch (e) { setErrors(e.fields && (e.fields.name || e.fields.grade || e.fields.room_number) ? e.fields : { all: sayError(e) }); }
  };
  return html`<div class="narrow"><${Steps} at=${1} /><section class="card roomy"><h1>Make a class</h1>${isParent() && html`<p class="note">During the pilot a class of your own is only for looking around. Please do not add a child to it. A child in a school class stays there, and your code does not work for them.</p>`}
    <form ref=${form} onSubmit=${(e) => { e.preventDefault(); e.currentTarget.querySelector(".btn.main").click(); }}>
      <${Field} label="Class name" hint="Students see this name when they join." value=${name} error=${errors.name} onInput=${setName} maxlength="40" autocomplete="off" placeholder="Mitten Room" data-tour="new-name" autofocus />
      <div class=${"field" + (errors.grade ? " wrong" : "")} data-tour="new-grade"><span class="label" id="gl">Grade</span><${Pick} cls="large" label="Grade" options=${GRADES} value=${grade} describedby="gh" onPick=${setGrade} />
        <p class=${errors.grade ? "error" : "hint"} id="gh" role=${errors.grade ? "alert" : null}>${errors.grade || "Everyone starts here. You can change it for one student later."}</p></div>
      <${Field} label="Room number (you can skip this)" hint="It goes on the lodge sign in the game: “Room 12 Lodge”." value=${room} error=${errors.room_number} onInput=${setRoom} maxlength="8" autocomplete="off" cls="short" />
      ${errors.all && html`<p class="error box" role="alert">${errors.all}</p>`}
      <div class="row end"><${Button} kind="quiet" onClick=${() => go("/")}>Cancel</${Button}><${Button} kind="main" onClick=${make}>Make the class</${Button}></div></form></section></div>`;
}

/** Steps 2 and 3. The class exists by now, so this screen can be opened again at any time. */
export function CodeReady({ cid }) {
  const s = useS(), title = useRef(), [byCode, setByCode] = useState(false);
  useEffect(() => { openRoom(cid); if (title.current) title.current.focus(); }, []);
  usePoll(freshRoom, 4000);
  const c = s.classes.classes.find((x) => x.id === cid), room = s.room && s.room.cid === cid ? s.room : null;
  const inside = room ? room.students.filter((x) => x.status === "active") : [], n = inside.length;
  if (!c || !c.code) return html`<${Trouble} error=${{ status: 404, code: "not_found", message: "This class is not in your list, or it is archived." }}><a class="btn main" href="#/">My classes</a></${Trouble}>`;
  // With picture cards there is one next step for every class: the list of names. The code alone is for children who have Google and can read.
  if (mayCards() && !n && !byCode) return html`<div class="narrow"><${Steps} at=${2} /><section class="card roomy center-text"><h1 ref=${title} tabindex="-1">${c.name} is ready</h1>
      <p class="lead">Next: add your students. Each one gets a <b>picture card</b> to sign in with, also a child who cannot read yet.</p>
      <div class="row center"><${Button} kind="main" icon="plus" cls="tall" data-tour="add-and-print" onClick=${async () => { try { await addWithCards(c); } catch (e) { oops(e); } }}>Add students and print picture cards</${Button}></div>
      <p class="small">Do all your students have a school Google account? <button type="button" class="link" onClick=${() => setByCode(true)}>Use the class code instead</button></p></section></div>`;
  return html`<div class="narrow"><${Steps} at=${mayCards() ? 2 : n ? 3 : 2} /><section class="card roomy center-text"><h1 ref=${title} tabindex="-1">${c.name} is ready</h1><p class="lead">Students go to <b>${location.host}</b>, sign in, and type this code:</p>
      <p class="code huge">${c.code}</p>
      <div class="row center"><${Button} kind="main" icon="big" cls="tall" onClick=${() => set({ big: cid })}>Show big</${Button}><${Button} icon="copy" cls="tall" onClick=${() => copyText(joinLink(c.code), "The join link is copied.", toast)}>Copy the join link</${Button}></div></section>
    <section class="card roomy"><h2 role="status">${n ? `${plural(n, "student is", "students are")} in` : "Waiting for the first student"}</h2>
      ${n ? html`<ul class="chips">${inside.map((x) => html`<li key=${x.id} class="chip pop">${nameOf(x)}</li>`)}</ul>` : html`<p class="wait-line"><i class="snow" aria-hidden="true"></i>Names appear here by themselves as students join.</p>`}
      <div class="row end"><a class="btn" href=${"#/c/" + cid}>Go to the class</a></div></section></div>`;
}

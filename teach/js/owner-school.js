/* "School emails": the schools of the pilot, and for each what comes after the @ of its students and of its teachers. The two may look nothing
   alike; that they are one school is what the owner says here, and it decides who may add children (finding A3). */
import { useEffect, useRef, useState } from "./vendor/hooks.js";
import { S, sayError, usePoll, useS } from "./state.js";
import { Button, Icon, html, plural } from "./ui.js";
import { Confirm, Dialog, Field, Pick } from "./windows.js";
import { act, day, desk, fail, here, keep, said } from "./owner-office.js";
import { Choose, Part, Sends, Who, useLoad } from "./owner-parts.js";
import { addEnding, changeEnding, endings, flags, joinedAlone, setFlag } from "./owner-contract.js";
import { Waited } from "./owner-waited.js";
import { isShut } from "./owner-extras.js";

const ASK = {
  student: ["What comes after the @ in your students' school email?", "New people with this ending become students.", "Example: student.myschool.example"],
  teacher: ["What comes after the @ for your teachers and staff?", "They become teachers without waiting for you.", "Example: myschool.example. Only this exact ending counts."]
};
const KIND = { student: "students", teacher: "teachers", asked: "asked if they are a teacher or a parent", blocked: "not let in", other: "handled in their own way" };
const nameOf = (x) => (x.numbers ? `numbers@${x.ending}` : x.some ? `some addresses at ${x.ending}` : `@${x.ending}`);

export function School() {
  useS();
  const of = useLoad(async () => { const [list, f, schools] = await Promise.all([endings(), flags(), desk.schools()]); keep({ shut: isShut(list, f.student_signup.value) }); return { list, schools, signup: f.student_signup }; });
  const [edit, setEdit] = useState(null), [drop, setDrop] = useState(null), [fence, setFence] = useState(false), [wait, setWait] = useState(null), [joins, setJoins] = useState(0), pilot = !of.data || of.data.signup.value === "pilot", list = of.data ? of.data.list : [], [adding, setAdding] = useState(false), first = useRef({ id: "", name: "" });
  const schools = of.data ? of.data.schools : [], shown = schools.length ? schools : [first.current];
  const put = (part) => { const now = { ...of.data, ...part }; of.put(now); keep({ shut: isShut(now.list, now.signup.value) }); };
  /** Without an answer nobody knows whether it was saved: the list goes away until the server is asked. */
  const lost = (e) => { if (e.status === 0 || e.status >= 500) of.doubt(e); else of.load(); };
  usePoll(of.load, 4000, !!of.error);        // comes back by itself with the connection
  const saved = (x, id) => { put({ list: [...list.filter((y) => y.id !== (id || x.id)), x] }); setEdit(null); of.load(); said(`Saved. New people at ${nameOf(x)} are ${KIND[x.who]}.`); if (x.waited && x.waited.people.length) setWait(x); };
  const lastOne = (x) => pilot && x.who === "student" && list.filter((y) => y.who === "student").length === 1;
  const flip = async (to) => { const f = await act(to === "open" ? "Open sign-up to every school" : "Let only your school sign up", () => setFlag("student_signup", of.data.signup, to)); put({ signup: f.student_signup }); };
  return html`<div class="head"><div><h1>School emails</h1><p>The end of an email address tells Snow Day who is a student and who is a teacher.</p></div></div>
    <${Part} of=${of} what="Getting your school emails">${() => html`<p class="note">Many schools need nothing here: when the word “student” is in the ending, like student.myschool.example, new people there are students already.${pilot ? " While only your school may sign up, add your own ending below all the same." : ""}</p>
      <p class="note"><b>A school is its teachers and its students together.</b> Put both endings in, also when they look different. Teachers of the school can then add children with picture cards, and its students can join their classes.</p>
      ${shown.map((school) => html`<section class="school" key=${school.id || "first"} aria-label=${school.name || "Your school"}><${SchoolHead} school=${school} many=${schools.length > 1} onDone=${of.load} first=${first} />
        <div class="two">${["student", "teacher"].map((who) => html`<${Question} key=${who} who=${who} school=${school} list=${list.filter((x) => x.who === who && (x.school || shown[0].id) === school.id)} onWait=${setWait} onEdit=${setEdit} onDrop=${setDrop} onSaved=${saved} onLost=${lost} />`)}</div></section>`)}
      ${schools.length > 0 && html`<div class="row">${adding ? html`<${SchoolName} label="Name of the other school" button="Add the school" onCancel=${() => setAdding(false)} send=${async (name) => { await act("Add a school", () => desk.makeSchool(name)); setAdding(false); await of.load(); said(`${name} is added. Now its email endings.`); }} />` : html`<${Button} icon="plus" onClick=${() => setAdding(true)}>Add another school</${Button}>`}</div>`}
      ${list.some((x) => !ASK[x.who]) && html`<section class="card list"><h2>Other endings</h2>${list.filter((x) => !ASK[x.who]).map((x) => html`<${Ending} key=${x.id} x=${x} about=${`New people there are ${KIND[x.who]}.`} onDrop=${setDrop} />`)}</section>`}
      <${Joined} key=${joins} any=${list.some((x) => x.who === "teacher")} />
      <section class="card fence"><div class="fence-in"><${Icon} n=${pilot ? "lock" : "door"} s="32" /><div class="grow"><h2>Who may sign up now: ${pilot ? "only my school" : "every school"}</h2>
        <p>${pilot ? "A new student gets in only with a student ending from your list, or when you set the role beforehand. Teachers and parents can sign up and wait for you." : "Any new student can make an account, and so can anybody who says “I'm here to play”."}</p></div><${Button} onClick=${() => setFence(true)}>${pilot ? "Open to every school" : "Only my school"}</${Button}></div></section>
      <p class="hint">An ending counts at the first sign-in. People who have an account keep it as it is. If two endings fit somebody, the longer one counts: staff.myschool.example before myschool.example.</p>`}</${Part}>
    ${edit && html`<${Dialog} title="Change this ending" onClose=${() => setEdit(null)}><${Form} who=${edit.who} old=${edit} school=${{ id: edit.school }} schools=${schools} onCancel=${() => setEdit(null)} onSaved=${saved} onLost=${lost} /></${Dialog}>`}
    ${wait && html`<${Waited} x=${wait} onClose=${() => setWait(null)} onDone=${() => { setJoins(joins + 1); of.load(); }} />`}
    ${drop && html`<${Confirm} title="Remove this ending?" yes="Remove it" danger onClose=${() => setDrop(null)} onYes=${async () => {
        try { await act(`Remove ${nameOf(drop)}`, () => desk.dropRule(drop.id)); } catch (e) { if (e.code !== "not_found") { lost(e); throw e; } }
        put({ list: list.filter((x) => x.id !== drop.id) }); said(`${nameOf(drop)} is removed.`, async () => { await act(`Bring ${nameOf(drop)} back`, () => addEnding(drop, true)); await of.load(); }); }}>
      <p>New people at <b class="any">${nameOf(drop)}</b> are not ${KIND[drop.who]} any more. ${drop.who === "teacher" ? "Teachers who are in stay in." : "People who have an account keep it."}</p>
      ${lastOne(drop) && html`<p class="error box">This is your only student ending. Without it, no new student can sign in.</p>`}</${Confirm}>`}
    ${fence && of.data && html`<${Confirm} title=${pilot ? "Open sign-up to every school?" : "Let only your school sign up?"} yes=${pilot ? "Open to every school" : "Only my school"} danger onClose=${() => setFence(false)} onYes=${async () => { await flip(pilot ? "open" : "pilot"); said(pilot ? "Every school can sign up now." : "Only your school can sign up now.", () => flip(pilot ? "pilot" : "open")); }}>
      ${pilot ? html`<p>Students from any school, and anybody who says “I'm here to play”, can make an account. Accounts that exist stay the same.</p>`
        : html`<p>New students get in only with a student ending from your list. Everybody else can still play as a guest. Accounts that exist stay the same.</p>${isShut(list, "pilot") && html`<p class="error box">You have no student ending. No new student can sign in until you add one.</p>`}`}</${Confirm}>`}`;
}

/** One box for a name, for a new school and for a better name. */
function SchoolName({ label, value = "", button, send, onCancel }) {
  const [name, setName] = useState(value), [error, setError] = useState("");
  const go = async () => { if (!name.trim()) { setError("Type a name."); return; } setError(""); try { await send(name.trim()); } catch (e) { setError(e.code === "sign_in_again" ? "You did not sign in again, so nothing was saved." : (e.fields && e.fields.name) || sayError(e)); } };
  return html`<form class="school-name" onSubmit=${(e) => { e.preventDefault(); e.currentTarget.querySelector(".btn.main").click(); }}><${Field} label=${label} value=${name} error=${error} onInput=${(v) => { setName(v); setError(""); }} maxlength="80" autocomplete="off" data-first="1" />
    <div class="row"><${Button} onClick=${onCancel}>Cancel</${Button}><${Button} kind="main" onClick=${go}>${button}</${Button}></div><${Sends} /></form>`;
}
/** The name above the two questions. Before the first ending is saved there is no school yet: the name typed here is used for it. */
function SchoolHead({ school, many, onDone, first }) {
  const [edit, setEdit] = useState(false), [name, setName] = useState(first.current.name);
  if (!school.id) return html`<${Field} label="What is your school or district called?" hint="Only you see this name." value=${name} onInput=${(v) => { setName(v); first.current.name = v; }} maxlength="80" autocomplete="off" cls="school-first" />`;
  if (edit) return html`<${SchoolName} label="Name of the school" value=${school.name} button="Save the name" onCancel=${() => setEdit(false)} send=${async (to) => { await act("Rename a school", () => desk.nameSchool(school.id, to)); setEdit(false); await onDone(); said("The name is saved."); }} />`;
  const extra = [school.teachers && `${plural(school.teachers, "teacher")} put in by hand`, school.children && `${plural(school.children, "child", "children")} with picture cards`].filter(Boolean).join(" · ");
  return html`<div class="school-head"><div class="grow"><h2 class="any">${school.name}</h2>${extra && html`<p class="hint">${extra}</p>`}</div><${Button} aria-label=${`Change the name of ${school.name}`} onClick=${() => setEdit(true)}>Change the name</${Button}>
    ${many && !school.endings && !school.teachers && !school.children && html`<${Button} aria-label=${`Remove the school ${school.name}`} onClick=${async () => { try { await act("Remove a school", () => desk.dropSchool(school.id)); said(`${school.name} is removed.`); } catch (e) { fail(e); } onDone(); }}>Remove the school</${Button}>`}</div>`;
}

function Question({ who, school, list, onWait, onEdit, onDrop, onSaved, onLost }) {
  const [more, setMore] = useState(false), [ask, then] = ASK[who], open = !list.length || more;
  return html`<section class=${"card ending-card " + who} aria-label=${who === "student" ? "Students" : "Teachers and staff"}><h2>${ask}</h2><p class="hint gap">${then}</p>
    ${list.map((x) => html`<${Ending} key=${x.id} x=${x} onWait=${onWait} about=${[typeof x.here === "number" ? `${plural(x.here, who === "student" ? "student" : "teacher")} here now` : "", x.note].filter(Boolean).join(" · ")} onEdit=${onEdit} onDrop=${onDrop} />`)}
    ${open ? html`<${Form} who=${who} school=${school} onCancel=${list.length ? () => setMore(false) : null} onSaved=${(x) => { setMore(false); onSaved(x); }} onLost=${onLost} />` : html`<${Button} icon="plus" onClick=${() => setMore(true)}>Add another ending</${Button}>`}</section>`;
}
const Ending = ({ x, about, onWait, onEdit, onDrop }) => html`<div class="list-row ending"><div><b class="any">${x.numbers ? "Only numbers " : x.some ? "Some addresses " : ""}@${x.ending}</b>${about && html`<small class="any">${about}</small>`}${onWait && x.who === "teacher" && x.waiting > 0 && html`<button type="button" class="link" onClick=${() => onWait(x)}>Teachers who wait</button>`}</div>
  ${onEdit && !(x.some && !x.numbers) && html`<${Button} aria-label=${`Change ${nameOf(x)}`} onClick=${() => onEdit(x)}>Change</${Button}>`}<${Button} aria-label=${`Remove ${nameOf(x)}`} onClick=${() => onDrop(x)}>Remove</${Button}></div>`;

/** One ending, new or changed. For students it always asks about teachers: a new teacher there would become a student. */
function Form({ who, old, school, schools = [], onCancel, onSaved, onLost }) {
  const [text, setText] = useState(old ? old.ending : ""), [shared, setShared] = useState(old ? (old.numbers ? "numbers" : "no") : ""), [error, setError] = useState(""), [all, setAll] = useState(""), [ask, setAsk] = useState(null), alarm = useRef(), student = who === "student", [into, setInto] = useState(school.id);
  useEffect(() => { if (ask) alarm.current.scrollIntoView({ block: "nearest" }); }, [ask]);
  // Somebody may paste a whole address: only its ending counts.
  const ending = text.trim().toLowerCase().replace(/^.*@/, ""), numbers = student && shared === "numbers", touch = (f) => (v) => { f(v); setError(""); setAll(""); setAsk(null); };
  const save = async (yes) => {
    setError(""); setAll("");
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(ending)) { setError("Write it like myschool.example, without the part before the @."); return; }
    if (student && !shared) { setAll("Answer the question about teachers first."); return; }
    if (student && shared === "yes" && !yes) { setAsk({ inUse: true, others: [] }); return; }
    const x = { ending, who, numbers, note: old ? old.note : "" }, seen = yes && ask.seen;
    try {
      // The very first ending makes the school as well, under the name in the box above. Kept in the object, so that a second try does not make another.
      if (!old && !school.id) school.id = (await act("Add your school", () => desk.makeSchool((school.name || "").trim() || "My school"))).id;
      x.school = old ? into : school.id;
      onSaved(await act(`Save ${nameOf(x)}`, () => (old ? changeEnding(old.id, x, seen) : addEnding(x, seen))), old && old.id);
    } catch (e) {
      if (e.ask) { setAsk(e.ask); return; }
      setAsk(null);
      if (e.never) { setAll(never(e.never, x)); return; }
      if (e.field) { setError(e.field); return; }
      setAll(e.code === "sign_in_again" ? "You did not sign in again, so nothing was saved." : e.status === 0 ? "No answer came back, so we do not know if it was saved. Look at the list when you are online again." : e.code === "not_found" ? "This ending is not on your list any more." : sayError(e)); onLost(e);
    }
  };
  const calm = ask && ask.letIn && !ask.overlap && !ask.says && !ask.student && !ask.pictures;
  return html`<form class="ending-form" onSubmit=${(e) => { e.preventDefault(); e.currentTarget.querySelector(".btn.main,.btn.danger").click(); }}>
    <${Field} label=${student ? "After the @ for students" : "After the @ for teachers"} hint=${ASK[who][2]} value=${text} error=${error} onInput=${touch(setText)} autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="191" data-first=${old ? "1" : null} />
    ${old && schools.length > 1 && html`<${Choose} label="School" options=${schools.map((s) => [s.id, s.name])} value=${into} onPick=${setInto} />`}
    ${student && html`<div class="field"><span class="label">Do teachers use this ending too?</span><${Pick} label="Do teachers use this ending too?" options=${[["no", "No, only students"], ["yes", "Yes"], ["numbers", "Yes, but students have numbers"]]} value=${shared} onPick=${touch(setShared)} />
      ${numbers && html`<p class="hint">Only addresses like 12345@${ending || "myschool.example"} become students. Everybody else there is asked who they are.</p>`}</div>`}
    ${ask && html`<div class=${calm ? "note asks-yes" : "error box asks-yes"} role="alert" ref=${alarm}><${Reasons} ask=${ask} ending=${ending} numbers=${numbers} /></div>`}
    ${all && html`<p class="error box" role="alert">${all}</p>`}
    <div class="row end">${onCancel && html`<${Button} onClick=${onCancel}>Cancel</${Button}>`}${ask ? html`<${Button} kind=${calm ? "main" : "danger"} onClick=${() => save(true)}>${calm ? "Yes, let them in" : "Save it anyway"}</${Button}>` : html`<${Button} kind="main" onClick=${() => save(false)}>${old ? "Save" : student ? "Add student addresses" : "Add teacher addresses"}</${Button}>`}</div><${Sends} /></form>`;
}
/** The same ending is there already. For students and for teachers at once is never possible, whatever the owner says. */
const never = ({ other }, x) => (x.who === "teacher" && other.who === "student" ? `One ending cannot be for both. ${nameOf(other)} is on your students' list, so teachers there cannot get in by themselves. Send them a code, or approve them when they wait.`
  : x.who === "student" && other.who === "teacher" ? `One ending cannot be for both. @${other.ending} is on your teachers' list, so a student there could get in as a teacher. Remove it there first.`
    : `${nameOf(other)} is on your list already: new people there are ${KIND[other.who]}.`);

/** Everything the server wants a yes for, all at once. */
function Reasons({ ask: a, ending, numbers }) {
  const seen = [[a.teacher, "teacher"], [a.parent, "parent"], [a.waiting, "adult who waits for you", "adults who wait for you"], [a.denied, "adult you denied", "adults you denied"]].filter(([n]) => n).map(([n, one, many]) => plural(n, one, many)).join(", ");
  const kids = (a.student || 0) + (a.pictures || 0), what = numbers ? "a number at this ending" : "this ending";
  return html`${a.inUse && html`<p>${a.own ? "Your own address has this ending. You stay the owner. " : ""}${seen ? `Already here with ${what}: ${seen}. They keep their accounts. ` : ""}<b>Every new teacher with ${what} would become a student.</b></p>
      <p class="after">${numbers ? "Set" : "If students have only numbers before the @, pick “Yes, but students have numbers”. If not, set"} the role of new teachers first, under <a href=${here("people/before")}>Before they sign in</a>.</p>`}
    ${a.says && html`<p><b>This looks like a student ending: the word “student” is in it.</b> If your students have it, any child could get in as a teacher.</p>`}
    ${a.letIn && html`<p><b>Everybody who signs in with @${ending} and says “teacher” gets in at once.</b> Make sure that no student has this ending.</p>
      ${kids > 0 && html`<p><b>${plural(kids, "student", "students")} at this school ${kids === 1 ? "is" : "are"} here already${a.pictures ? `, ${a.pictures} of them with picture login` : ""}.</b> A student with this ending could say “teacher” and get in.</p>`}`}
    ${a.overlap && html`<p>This ending meets others on your list:</p><ul class="dots">${a.others.map((o) => html`<li key=${o.id} class="any"><b>${nameOf(o)}</b>: new people there are ${KIND[o.who]}. Where both fit, <b>${o.wins === "this" ? `@${ending} counts` : `${nameOf(o)} counts`}</b>.</li>`)}</ul>`}`;
}

/** Teachers who came in through an ending, without a yes from the owner: here they can be stopped. */
function Joined({ any }) {
  const of = useLoad(() => joinedAlone(), [any]), [ask, setAsk] = useState(null), r = of.data;
  if (!r || (!any && !r.people.length)) return null;
  const set = (id, status) => of.put({ ...r, people: r.people.map((x) => (x.id === id ? { ...x, status } : x)) });
  const turn = async (p, status) => { await act(`${status === "active" ? "Restore" : "Pause"} ${p.display_name}`, () => desk.change(p.id, { status })); set(p.id, status); };
  const more = async () => { const next = await joinedAlone(r.next); of.put({ ...next, people: [...r.people, ...next.people] }); };
  return html`<section class="card list joined"><h2>Joined automatically</h2><p class="hint gap">These people became teachers through a teacher ending. If you do not know somebody, pause the account. Whoever was waiting before you added the ending waits until you approve them.</p>
    ${r.people.length ? r.people.map((p) => html`<div class="list-row" key=${p.id}><div><b class="any">${p.display_name}</b><small class="any">${p.email} · joined ${day(p.at)}</small></div>${p.status === "suspended" && html`<span class="pill bad">Paused</span>`}
      <${Button} aria-label=${`${p.status === "suspended" ? "Restore" : "Pause"} ${p.display_name}`} onClick=${() => setAsk(p)}>${p.status === "suspended" ? "Restore" : "Pause"}</${Button}></div>`) : html`<p class="soft">Nobody yet.</p>`}
    ${r.next && html`<div class="row center"><${Button} onClick=${() => more().catch((e) => { if (S.me) of.doubt(e); })}>Show more</${Button}></div>`}
    ${ask && (ask.status === "suspended" ? html`<${Confirm} title="Restore this account?" yes="Restore" onClose=${() => setAsk(null)} onYes=${async () => { await turn(ask, "active"); said(`${ask.display_name} can sign in again.`); }}><${Who} a=${ask} /><p>They can sign in and make classes again.</p></${Confirm}>`
      : html`<${Confirm} title="Pause this account?" yes="Pause" danger onClose=${() => setAsk(null)} onYes=${async () => { await turn(ask, "suspended"); said(`${ask.display_name} is paused.`, () => turn(ask, "active")); }}><${Who} a=${ask} /><p>They are signed out now on every computer, and cannot sign in until you restore the account. Nobody can join their classes meanwhile. Nothing is deleted.</p></${Confirm}>`)}</section>`;
}

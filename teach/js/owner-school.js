/* "School emails": what comes after the @ of students, and of teachers. Two questions, and nobody needs to know how it works inside. */
import { useEffect, useRef, useState } from "./vendor/hooks.js";
import { S, sayError, usePoll, useS } from "./state.js";
import { Button, Confirm, Dialog, Field, Icon, Pick, html, plural } from "./ui.js";
import { act, day, desk, here, keep, said } from "./owner-office.js";
import { Part, Sends, Who, useLoad } from "./owner-parts.js";
import { addEnding, changeEnding, endings, flags, joinedAlone, setFlag } from "./owner-contract.js";
import { isShut } from "./owner-extras.js";

const ASK = {
  student: ["What comes after the @ in your students' school email?", "New people with this ending become students.", "Example: student.myschool.example"],
  teacher: ["What comes after the @ for your teachers and staff?", "They become teachers without waiting for you.", "Example: myschool.example. Only this exact ending counts."]
};
const KIND = { student: "students", teacher: "teachers", asked: "asked if they are a teacher or a parent", blocked: "not let in", other: "handled in their own way" };
const nameOf = (x) => (x.numbers ? `numbers@${x.ending}` : x.some ? `some addresses at ${x.ending}` : `@${x.ending}`);

export function School() {
  useS();
  const of = useLoad(async () => { const list = await endings(), f = await flags(); keep({ shut: isShut(list, f.student_signup.value) }); return { list, signup: f.student_signup }; });
  const [edit, setEdit] = useState(null), [drop, setDrop] = useState(null), [fence, setFence] = useState(false), pilot = !of.data || of.data.signup.value === "pilot", list = of.data ? of.data.list : [];
  const put = (part) => { const now = { ...of.data, ...part }; of.put(now); keep({ shut: isShut(now.list, now.signup.value) }); };
  /** Without an answer nobody knows whether it was saved: the list goes away until the server is asked. */
  const lost = (e) => { if (e.status === 0 || e.status >= 500) of.doubt(e); else of.load(); };
  usePoll(of.load, 4000, !!of.error);        // comes back by itself with the connection
  const saved = (x, id) => { put({ list: [...list.filter((y) => y.id !== (id || x.id)), x] }); setEdit(null); said(`Saved. New people at ${nameOf(x)} are ${KIND[x.who]}.`); };
  const lastOne = (x) => pilot && x.who === "student" && list.filter((y) => y.who === "student").length === 1;
  const flip = async (to) => { const f = await act(to === "open" ? "Open sign-up to every school" : "Let only your school sign up", () => setFlag("student_signup", of.data.signup, to)); put({ signup: f.student_signup }); };
  return html`<div class="head"><div><h1>School emails</h1><p>The end of an email address tells Snow Day who is a student and who is a teacher.</p></div></div>
    <${Part} of=${of} what="Getting your school emails">${() => html`<p class="note">Many schools need nothing here: when the word “student” is in the ending, like student.myschool.example, new people there are students already.${pilot ? " While only your school may sign up, add your own ending below all the same." : ""}</p>
      <div class="two">${["student", "teacher"].map((who) => html`<${Question} key=${who} who=${who} list=${list.filter((x) => x.who === who)} all=${list} onEdit=${setEdit} onDrop=${setDrop} onSaved=${saved} onLost=${lost} />`)}</div>
      ${list.some((x) => !ASK[x.who]) && html`<section class="card list"><h2>Other endings</h2>${list.filter((x) => !ASK[x.who]).map((x) => html`<${Ending} key=${x.id} x=${x} about=${`New people there are ${KIND[x.who]}.`} onDrop=${setDrop} />`)}</section>`}
      <${Joined} any=${list.some((x) => x.who === "teacher")} />
      <section class="card fence"><div class="fence-in"><${Icon} n=${pilot ? "lock" : "door"} s="32" /><div class="grow"><h2>Who may sign up now: ${pilot ? "only my school" : "every school"}</h2>
        <p>${pilot ? "A new student gets in only with a student ending from your list, or when you set the role beforehand. Teachers and parents can sign up and wait for you." : "Any new student can make an account, and so can anybody who says “I'm here to play”."}</p></div><${Button} onClick=${() => setFence(true)}>${pilot ? "Open to every school" : "Only my school"}</${Button}></div></section>
      <p class="hint">An ending counts at the first sign-in. People who have an account keep it as it is. A student ending on your school's main name also covers names inside it, like staff.myschool.example, and there it wins over a teacher ending.</p>`}</${Part}>
    ${edit && html`<${Dialog} title="Change this ending" onClose=${() => setEdit(null)}><${Form} who=${edit.who} old=${edit} onCancel=${() => setEdit(null)} onSaved=${saved} onLost=${lost} /></${Dialog}>`}
    ${drop && html`<${Confirm} title="Remove this ending?" yes="Remove it" danger onClose=${() => setDrop(null)} onYes=${async () => {
        try { await act(`Remove ${nameOf(drop)}`, () => desk.dropRule(drop.id)); } catch (e) { if (e.code !== "not_found") { lost(e); throw e; } }
        put({ list: list.filter((x) => x.id !== drop.id) }); said(`${nameOf(drop)} is removed.`, async () => { await act(`Bring ${nameOf(drop)} back`, () => addEnding(drop, true)); await of.load(); }); }}>
      <p>New people at <b class="any">${nameOf(drop)}</b> are not ${KIND[drop.who]} any more. ${drop.who === "teacher" ? "Teachers who are in stay in." : "People who have an account keep it."}</p>
      ${lastOne(drop) && html`<p class="error box">This is your only student ending. Without it, no new student can sign in.</p>`}</${Confirm}>`}
    ${fence && of.data && html`<${Confirm} title=${pilot ? "Open sign-up to every school?" : "Let only your school sign up?"} yes=${pilot ? "Open to every school" : "Only my school"} danger onClose=${() => setFence(false)} onYes=${async () => { await flip(pilot ? "open" : "pilot"); said(pilot ? "Every school can sign up now." : "Only your school can sign up now.", () => flip(pilot ? "pilot" : "open")); }}>
      ${pilot ? html`<p>Students from any school, and anybody who says “I'm here to play”, can make an account. Accounts that exist stay the same.</p>`
        : html`<p>New students get in only with a student ending from your list. Everybody else can still play as a guest. Accounts that exist stay the same.</p>${isShut(list, "pilot") && html`<p class="error box">You have no student ending. No new student can sign in until you add one.</p>`}`}</${Confirm}>`}`;
}

function Question({ who, list, all, onEdit, onDrop, onSaved, onLost }) {
  const [more, setMore] = useState(false), [ask, then] = ASK[who], open = !list.length || more;
  return html`<section class=${"card ending-card " + who} aria-label=${who === "student" ? "Students" : "Teachers and staff"}><h2>${ask}</h2><p class="hint gap">${then}</p>
    ${list.map((x) => html`<${Ending} key=${x.id} x=${x} warn=${beaten(x, all)} about=${[typeof x.here === "number" ? `${plural(x.here, who === "student" ? "student" : "teacher")} here now` : "", x.note].filter(Boolean).join(" · ")} onEdit=${onEdit} onDrop=${onDrop} />`)}
    ${open ? html`<${Form} who=${who} onCancel=${list.length ? () => setMore(false) : null} onSaved=${(x) => { setMore(false); onSaved(x); }} onLost=${onLost} />` : html`<${Button} icon="plus" onClick=${() => setMore(true)}>Add another ending</${Button}>`}</section>`;
}
/** A student ending on the school's main name also covers the names inside it, and wins there. */
const beaten = (x, all) => { const by = x.who === "teacher" && all.find((y) => y.who === "student" && !y.some && x.ending.endsWith("." + y.ending)); return by ? `Your student ending @${by.ending} covers this one too, so new people here become students. Change one of them.` : ""; };
const Ending = ({ x, about, warn, onEdit, onDrop }) => html`<div class="list-row ending"><div><b class="any">${x.numbers ? "Only numbers " : x.some ? "Some addresses " : ""}@${x.ending}</b>${about && html`<small class="any">${about}</small>`}${warn && html`<p class="error any">${warn}</p>`}</div>
  ${onEdit && !(x.some && !x.numbers) && html`<${Button} aria-label=${`Change ${nameOf(x)}`} onClick=${() => onEdit(x)}>Change</${Button}>`}<${Button} aria-label=${`Remove ${nameOf(x)}`} onClick=${() => onDrop(x)}>Remove</${Button}></div>`;

/** One ending, new or changed. For students it always asks about teachers: a new teacher there would become a student. */
function Form({ who, old, onCancel, onSaved, onLost }) {
  const [text, setText] = useState(old ? old.ending : ""), [shared, setShared] = useState(old ? (old.numbers ? "numbers" : "no") : ""), [error, setError] = useState(""), [all, setAll] = useState(""), [over, setOver] = useState(null), alarm = useRef(), student = who === "student";
  useEffect(() => { if (over) alarm.current.scrollIntoView({ block: "nearest" }); }, [over]);
  // Somebody may paste a whole address: only its ending counts.
  const ending = text.trim().toLowerCase().replace(/^.*@/, ""), numbers = shared === "numbers", touch = (f) => (v) => { f(v); setError(""); setAll(""); setOver(null); };
  const save = async (sure) => {
    setError(""); setAll("");
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(ending)) { setError("Write it like myschool.example, without the part before the @."); return; }
    if (student && !shared) { setAll("Answer the question about teachers first."); return; }
    if (student && shared === "yes" && !sure) { setOver({}); return; }
    const x = { ending, who, numbers: student && numbers, note: old ? old.note : "" };
    try { onSaved(await act(`Save ${nameOf(x)}`, () => (old ? changeEnding(old.id, x, sure) : addEnding(x, sure))), old && old.id); }
    catch (e) {
      if (e.overlap) { setOver(e.overlap); return; }
      if (e.field) { setError(e.field); return; }
      if (old && e.code === "not_found") { onLost(e); setAll("Nothing was changed. This ending cannot be changed right now. Add the new ending first, then remove this one."); return; }
      setAll(e.code === "sign_in_again" ? "You did not sign in again, so nothing was saved." : e.status === 0 ? "No answer came back, so we do not know if it was saved. Look at the list when you are online again." : sayError(e)); onLost(e);
    }
  };
  const seen = over && [[over.teacher, "teacher"], [over.parent, "parent"], [over.waiting, "adult who waits for you", "adults who wait for you"], [over.denied, "adult you denied", "adults you denied"]].filter(([n]) => n).map(([n, one, many]) => plural(n, one, many)).join(", ");
  return html`<form class="ending-form" onSubmit=${(e) => { e.preventDefault(); e.currentTarget.querySelector(".btn.main").click(); }}>
    <${Field} label=${student ? "After the @ for students" : "After the @ for teachers"} hint=${ASK[who][2]} value=${text} error=${error} onInput=${touch(setText)} autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="191" data-first=${old ? "1" : null} />
    ${student && html`<div class="field"><span class="label">Do teachers use this ending too?</span><${Pick} label="Do teachers use this ending too?" options=${[["no", "No, only students"], ["yes", "Yes"], ["numbers", "Yes, but students have numbers"]]} value=${shared} onPick=${touch(setShared)} />
      ${numbers && html`<p class="hint">Only addresses like 12345@${ending || "myschool.example"} become students. Everybody else there is asked who they are.</p>`}</div>`}
    ${over && html`<div class="error box" role="alert" ref=${alarm}>${student ? html`<p>${over.own ? "Your own address has this ending. You stay the owner. " : ""}${seen ? `Already here with ${numbers ? "a number at this ending" : "this ending"}: ${seen}. They keep their accounts. ` : ""}<b>Every new teacher with ${numbers ? "a number at this ending" : "this ending"} would become a student.</b></p>
      <p class="after">${numbers ? "" : "If students have only numbers before the @, pick “Yes, but students have numbers”. If not, set"}${numbers ? "Set" : ""} the role of new teachers first, under <a href=${here("people/before")}>Before they sign in</a>.</p>`
      : html`<p>${plural(over.student, "student uses", "students use")} this ending too. <b>A new student there could say “teacher” and get in as a teacher.</b></p><p class="after">It is safer to send your teachers a code.</p>`}</div>`}
    ${all && html`<p class="error box" role="alert">${all}</p>`}
    <div class="row end">${onCancel && html`<${Button} onClick=${onCancel}>Cancel</${Button}>`}${over ? html`<${Button} kind="danger" onClick=${() => save(true)}>Save it anyway</${Button}>` : html`<${Button} kind="main" onClick=${() => save(false)}>${old ? "Save" : student ? "Add student addresses" : "Add teacher addresses"}</${Button}>`}</div><${Sends} /></form>`;
}

/** Teachers who came in through an ending, without a yes from the owner: here they can be stopped. */
function Joined({ any }) {
  const of = useLoad(() => joinedAlone(), [any]), [ask, setAsk] = useState(null), r = of.data;
  if (!r || (!any && !r.people.length)) return null;       // the server has no such list yet, or there is nothing to say
  const set = (id, status) => of.put({ ...r, people: r.people.map((x) => (x.id === id ? { ...x, status } : x)) });
  const turn = async (p, status) => { await act(`${status === "active" ? "Restore" : "Pause"} ${p.display_name}`, () => desk.change(p.id, { status })); set(p.id, status); };
  const more = async () => { const next = await joinedAlone(r.next); of.put({ ...next, people: [...r.people, ...next.people] }); };
  return html`<section class="card list joined"><h2>Joined automatically</h2><p class="hint gap">These people became teachers through your teacher ending. If you do not know somebody, pause the account. Adults who were waiting before you added the ending still wait for you under <a href=${here("")}>Needs you</a>.</p>
    ${r.people.length ? r.people.map((p) => html`<div class="list-row" key=${p.id}><div><b class="any">${p.display_name}</b><small class="any">${p.email} · joined ${day(p.at)}</small></div>${p.status === "suspended" && html`<span class="pill bad">Paused</span>`}
      <${Button} aria-label=${`${p.status === "suspended" ? "Restore" : "Pause"} ${p.display_name}`} onClick=${() => setAsk(p)}>${p.status === "suspended" ? "Restore" : "Pause"}</${Button}></div>`) : html`<p class="soft">Nobody yet.</p>`}
    ${r.next && html`<div class="row center"><${Button} onClick=${() => more().catch((e) => { if (S.me) of.doubt(e); })}>Show more</${Button}></div>`}
    ${ask && (ask.status === "suspended" ? html`<${Confirm} title="Restore this account?" yes="Restore" onClose=${() => setAsk(null)} onYes=${async () => { await turn(ask, "active"); said(`${ask.display_name} can sign in again.`); }}><${Who} a=${ask} /><p>They can sign in and make classes again.</p></${Confirm}>`
      : html`<${Confirm} title="Pause this account?" yes="Pause" danger onClose=${() => setAsk(null)} onYes=${async () => { await turn(ask, "suspended"); said(`${ask.display_name} is paused.`, () => turn(ask, "active")); }}><${Who} a=${ask} /><p>They are signed out now on every computer, and cannot sign in until you restore the account. Nobody can join their classes meanwhile. Nothing is deleted.</p></${Confirm}>`)}</section>`;
}

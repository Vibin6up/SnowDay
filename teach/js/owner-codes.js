/* Teacher codes: make one, see what happened to it, stop it. */
import { useState } from "./vendor/hooks.js";
import { sayError, toast, useS } from "./state.js";
import { Button, Icon, html, lazy, plural, withLooks } from "./ui.js";
import { Confirm, copyText, Dialog, Field, Pick } from "./windows.js";
import { ParentsOff } from "./owner-extras.js";
import { act, ago, day, desk, keep, known, said } from "./owner-office.js";
import { Choose, Part, Sends, useLoad } from "./owner-parts.js";
import { flags as readFlags, refusedCodes } from "./owner-contract.js";

const Person = lazy(() => withLooks(import("./owner-people.js")).then((m) => m.Person));
const STATE = { open: ["Works", "good"], used_up: ["Used up", ""], expired: ["Too old", ""], revoked: ["Stopped", ""] };
const FEW = 10;

export function Codes() {
  useS();
  const list = useLoad(() => desk.codes()), [make, setMake] = useState(false), [ask, setAsk] = useState(null), [who, setWho] = useState(null), [all, setAll] = useState(false);
  const put = (c) => list.put(list.data.map((x) => (x.id === c.id ? c : x)));
  return html`<div class="head"><div><h1>Teacher codes</h1><p>Give a teacher a code, and they can start without waiting for you.</p></div>${list.data && list.data.length > 0 && html`<${Button} kind="main" icon="plus" onClick=${() => setMake(true)}>Make a code</${Button}>`}</div>
    <${Part} of=${list} what="Getting your codes">${(codes) => {
      const open = codes.filter((c) => c.state === "open"), old = codes.filter((c) => c.state !== "open"), row = (c) => html`<${Row} key=${c.id} c=${c} onStop=${() => setAsk(c)} onPerson=${setWho} />`;
      return !codes.length ? html`<section class="card empty"><${Icon} n="key" s="56" /><h2>No codes yet</h2><p>A code is a key you can put in an email. The teacher signs in with Google, types it once, and can make classes.</p><${Button} kind="main" cls="tall" onClick=${() => setMake(true)}>Make your first code</${Button}></section>`
        : html`<section class="card list codes"><h2>Codes that work</h2>${open.length ? open.map(row) : html`<p class="soft">None right now.</p>`}</section>
          ${old.length > 0 && html`<section class="card list codes"><h2>Codes that no longer work</h2>${(all ? old : old.slice(0, FEW)).map(row)}${!all && old.length > FEW && html`<${Button} onClick=${() => setAll(true)}>Show all ${old.length}</${Button}>`}</section>`}`; }}</${Part}>
    <section class="card tellme"><h2>“My code did not work”</h2><p>A teacher always reads the same sentence, whatever is wrong: “That code did not work. Check it, or wait for approval.” This keeps strangers from guessing.</p>
      <p>Ask for the last four letters, and find the code in your lists. If it still works there, it was typed wrong, or it is tied to somebody else.</p><${Refused} onPerson=${setWho} /></section>
    ${make && html`<${Make} onClose=${() => setMake(false)} onMade=${(r) => { setMake(false); keep({ fresh: r }); list.load(); }} onLost=${list.load} />`}
    ${known("fresh") && !make && html`<${Fresh} made=${known("fresh")} onClose=${() => keep({ fresh: null })} />`}
    ${who && html`<${Person} uid=${who} onClose=${() => setWho(null)} />`}
    ${ask && html`<${Confirm} title="Stop this code?" yes="Stop the code" danger onClose=${() => setAsk(null)} onYes=${async () => { put((await act("Stop a teacher code", () => desk.stopCode(ask.id))).teacher_code); said("The code is stopped."); }}>
      <p>${ask.label ? html`The code <b>${ask.label}</b>` : "The code"} ending in <b>${ask.ends_with}</b> stops working now. This cannot be undone, but you can make a new one.</p>
      ${ask.uses > 0 && html`<p>${ask.uses === 1 ? "The person who used it stays" : `The ${ask.uses} people who used it stay`} approved. To change that, open “Who used it” and pick the person.</p>`}</${Confirm}>`}`;
}

const WHY = { unknown: "There is no such code.", used_up: "The code was used up.", expired: "The code was too old.", revoked: "You stopped this code.", wrong_kind: "The code is for the other kind of adult.", wrong_person: "The code is tied to somebody else.", used_before: "This person used the code before.", not_waiting: "The account was not waiting. Maybe it was denied." };
/** The newest tries that did not work. Left out while the server cannot tell. */
function Refused({ onPerson }) {
  const { data } = useLoad(() => refusedCodes());
  return data && html`<h3 class="gap">Newest tries that did not work</h3>${data.length ? html`<ul class="refused">${data.map((r, i) => html`<li key=${i}>${r.id ? html`<button type="button" class="link any" onClick=${() => onPerson(r.id)}>${r.name}</button>` : html`<span>Somebody</span>`}<span>${WHY[r.why] || "The code did not work."}${r.ends ? ` Ends in ${r.ends}.` : ""}</span><span class="small">${day(r.at)}, ${ago(r.at)}</span></li>`)}</ul>` : html`<p class="soft">None.</p>`}`;
}

function Row({ c, onStop, onPerson }) {
  const [open, setOpen] = useState(false), [word, look] = STATE[c.state] || [c.state, ""];
  const when = c.state === "revoked" ? `Stopped on ${day(c.revoked_at)}` : c.state === "expired" ? `Ended on ${day(c.expires_at)}` : `Works until ${day(c.expires_at)}`;
  return html`<div class="code-row"><div class="code-main"><p><b class="any">${c.label || "No note"}</b> <span class=${"pill " + look}>${word}</span></p>
      <p class="small">Ends in <b class="code">${c.ends_with}</b> · Used ${c.uses} of ${c.max_uses} · ${when}</p>
      ${(c.bound || c.grants !== "teacher") && html`<p class="small any">${c.bound === "address" ? "Only for one email address. " : c.bound === "domain" ? `Only for accounts at ${c.bound_domain}. ` : ""}${{ parent: "For parents.", any: "For teachers and parents." }[c.grants] || ""}</p>`}</div>
    ${c.uses > 0 && html`<${Button} aria-expanded=${String(open)} onClick=${() => setOpen(!open)}>Who used it</${Button}>`}
    ${c.state === "open" && html`<${Button} aria-label=${`Stop the code ending in ${c.ends_with}`} onClick=${onStop}>Stop</${Button}>`}
    ${open && html`<${Users} id=${c.id} uses=${c.uses} onPerson=${onPerson} />`}</div>`;
}
function Users({ id, uses, onPerson }) {
  const used = useLoad(() => desk.code(id), [uses]);
  return html`<div class="users"><${Part} of=${used} what="Looking">${({ used_by }) => (used_by.length ? html`<ul>${used_by.map((u) => html`<li key=${u.id}><button type="button" class="link any" onClick=${() => onPerson(u.id)}>${u.display_name}</button>
    <span class="any">${u.email || ""}</span><span class="small">${day(u.at)}${u.approval === "approved" ? "" : " · not approved now"}</span></li>`)}</ul>` : html`<p class="small">The account is gone.</p>`)}</${Part}></div>`;
}

function Make({ onClose, onMade, onLost }) {
  const [label, setLabel] = useState(""), [many, setMany] = useState(false), [count, setCount] = useState("10"), [days, setDays] = useState(30), [tie, setTie] = useState(""), [to, setTo] = useState("");
  const [grants, setGrants] = useState("teacher"), [limit, setLimit] = useState("10"), [errors, setErrors] = useState({}), flags = useLoad(() => readFlags()), several = many && tie !== "bound_email", [sure, setSure] = useState(false), risky = several && !tie;
  const send = async () => {
    const n = Number(count), wrong = {};
    if (several && !(Number.isInteger(n) && n >= 2 && n <= 500)) wrong.max_uses = "Type a number from 2 to 500.";
    if (tie && !to.trim()) wrong[tie] = tie === "bound_email" ? "Type the teacher's email address." : "Type the school's ending, like school.example.";
    setErrors(wrong);
    if (Object.keys(wrong).length) return;
    try { onMade(await act("Make a teacher code", () => desk.makeCode({ ...(label.trim() ? { label: label.trim() } : {}), grants, class_limit: +limit, max_uses: several ? n : 1, expires_in_days: days, ...(tie ? { [tie]: to.trim() } : {}) }))); }
    catch (e) {
      if (e.fields) { setErrors(e.fields); return; }
      setErrors({ all: e.code === "sign_in_again" ? "You did not sign in again, so no code was made." : e.status === 0 ? `${sayError(e)} If you then see a code in your list that you never saved, stop it.` : sayError(e) });
      if (e.status === 0) onLost();
    }
  };
  return html`<${Dialog} title="Make a teacher code" onClose=${onClose} foot=${html`<${Button} onClick=${onClose}>Cancel</${Button}><${Button} kind="main" id="make-code" disabled=${risky && !sure} onClick=${send}>Make the code</${Button}>`}>
    <form onSubmit=${(e) => { e.preventDefault(); document.getElementById("make-code").click(); }}>
      <${Field} label="A note for yourself" hint="Like “for Mrs. Lee”. Only you see it." value=${label} error=${errors.label} onInput=${setLabel} maxlength="80" autocomplete="off" data-first="1" />
      <div class="field"><span class="label">Who may use it?</span><${Pick} label="Who may use it?" options=${[["", "Anyone with the code"], ["bound_email", "One address"], ["bound_domain", "One school"]]} value=${tie} onPick=${(v) => { setTie(v); setTo(""); setErrors({}); }} />
        ${!tie && !several && html`<p class="hint">Fine for an email to one teacher.</p>`}</div>
      ${tie === "bound_email" && html`<${Field} key="e" label="The teacher's email address" hint="We do not keep the address, so write a note above. The code works one time." value=${to} error=${errors.bound_email} onInput=${setTo} type="email" autocomplete="off" />`}
      ${tie === "bound_domain" && html`<${Field} key="d" label="The school's ending" hint="The part after the @, like school.example" value=${to} error=${errors.bound_domain} onInput=${setTo} autocomplete="off" autocapitalize="none" spellcheck="false" />`}
      ${tie !== "bound_email" && html`<div class="field"><span class="label">How many people?</span><${Pick} label="How many people?" options=${[[false, "One"], [true, "More than one"]]} value=${many} onPick=${setMany} /></div>`}
      ${several && html`<${Field} cls="short" label="At most" value=${count} error=${errors.max_uses} onInput=${(v) => { setCount(v); setSure(false); }} inputmode="numeric" maxlength="3" autocomplete="off" />`}
      ${risky && html`<div class="error box" role="alert"><p>Anyone who gets this code can become a ${grants === "teacher" ? "teacher" : grants === "parent" ? "parent" : "teacher or parent"}: up to ${count || "?"} people, for ${days} days. If it is passed on, strangers get in too.</p><p>It is safer to pick <b>One school</b> above.</p></div>
        <label class="tick"><input type="checkbox" checked=${sure} onChange=${(e) => setSure(e.currentTarget.checked)} /><span>I understand. Make it for anyone.</span></label>`}
      <div class="field"><span class="label">How long does it work?</span><${Pick} label="How long does it work?" options=${[[7, "7 days"], [30, "30 days"], [90, "90 days"]]} value=${days} onPick=${(v) => { setDays(v); setSure(false); }} />${errors.expires_in_days && html`<p class="error">${errors.expires_in_days}</p>`}</div>
      ${flags.data && html`<div class="field"><span class="label">Who is it for?</span>${flags.data.parent_approval.value ? html`<${Pick} label="Who is it for?" options=${[["teacher", "A teacher"], ["parent", "A parent"], ["any", "Either"]]} value=${grants} onPick=${setGrants} />` : html`<p class="hint">Teachers. <${ParentsOff} onDone=${flags.put} /></p>`}</div>`}
      <${Choose} cls="short" label="Most classes each" options=${Array.from({ length: 10 }, (_, i) => [String(i + 1), String(i + 1)])} value=${limit} onPick=${setLimit} />
      ${errors.all && html`<p class="error box" role="alert">${errors.all}</p>`}<${Sends} /></form></${Dialog}>`;
}

/** The address of the site is the one this page was opened at. */
const mail = ({ code, teacher_code: c }) => `Here is your Snow Day ${c.grants === "parent" ? "parent" : "teacher"} code: ${code}

1. Go to ${new URL("./", document.baseURI).href}
2. Sign in with your ${c.bound === "domain" ? "school " : ""}Google account${c.bound === "address" ? " (this email address)" : ""}.
3. Choose ${{ parent: "Parent", any: "Teacher or Parent" }[c.grants] || "Teacher"}, and type the code.

The code works until ${day(c.expires_at)}.`;

/** The only time the code is on a screen. It cannot be closed by accident, and it comes back after the cover (S.office). */
function Fresh({ made, onClose }) {
  const c = made.teacher_code, text = mail(made);
  return html`<${Dialog} title="Your new code" stay onClose=${onClose} foot=${html`<${Button} kind="main" onClick=${onClose}>I saved it</${Button}>`}>
    <p class="note"><b>Copy it now.</b> To keep it safe, we show it only this one time.</p>
    <p class="fresh-code"><span class="code">${made.code}</span><${Button} icon="copy" data-first="1" onClick=${() => copyText(made.code, "The code is copied.", toast)}>Copy the code</${Button}></p>
    <p class="small any">${c.label ? html`<b>${c.label}</b> · ` : ""}${c.max_uses === 1 ? "Works one time" : `Works for ${plural(c.max_uses, "person", "people")}`}, until ${day(c.expires_at)}</p>
    <div class="field mail"><label for="mail-text">Or paste this in an email</label><textarea id="mail-text" readonly rows="7" value=${text} onFocus=${(e) => e.currentTarget.select()}></textarea></div>
    <${Button} icon="copy" onClick=${() => copyText(text, "The email text is copied.", toast)}>Copy the email text</${Button}></${Dialog}>`;
}

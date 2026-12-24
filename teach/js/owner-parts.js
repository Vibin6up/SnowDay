/* Pieces the screens behind the first one share. */
import { useEffect, useRef, useState } from "./vendor/hooks.js";
import { S, toast } from "./state.js";
import { Button, Loading, Trouble, html } from "./ui.js";
import { Confirm, copyText, useId } from "./windows.js";
import "./owner-api.js";
import { act, desk, said } from "./owner-office.js";

// ---------- asking for something ----------
/** Loads when the screen opens, and again with load(). A slow old answer never covers a newer one. */
export function useLoad(work, deps = []) {
  const [now, setNow] = useState({ data: null, error: null }), turn = useRef(0);
  const load = async () => {
    const mine = ++turn.current;
    try { const data = await work(); if (mine === turn.current) setNow({ data, error: null }); }
    catch (error) { if (mine === turn.current && S.me) setNow((old) => ({ data: old.data, error })); }
  };
  useEffect(() => { load(); return () => { turn.current++; }; }, deps);
  return { ...now, load, put: (data) => { turn.current++; setNow({ data, error: null }); },
    /** After a change without an answer nobody knows what the server has: better no list than a wrong one. */
    doubt: (error) => { turn.current++; setNow({ data: null, error }); } };
}
/** The three faces of a part that is loaded: waiting, lost, here. */
export const Part = ({ of, what, children }) => (of.data !== null ? children(of.data) : of.error ? html`<${Trouble} error=${of.error} retry=${of.load} />` : html`<${Loading} what=${what} />`);

export const ROLE = { student: "Student", teacher: "Teacher", parent: "Parent", owner: "Owner" };
/** Enter in any box sends the form: browsers want a real submit button for that, and ours stand outside the form. */
export const Sends = () => html`<button type="submit" hidden></button>`;
export function Choose({ label, hint, options, value, onPick, cls = "", disabled }) {
  const id = useId("s");
  return html`<div class=${"field " + cls}><label for=${id}>${label}</label><select id=${id} value=${value} disabled=${disabled} aria-describedby=${hint ? id + "h" : null} onChange=${(e) => onPick(e.currentTarget.value)}>
    ${options.map(([v, word]) => html`<option key=${v} value=${v}>${word}</option>`)}</select>${hint && html`<p class="hint" id=${id + "h"}>${hint}</p>`}</div>`;
}

/** Whom a question is about. Two people may share a name, so the address and the role always stand beside it. */
export const Who = ({ a }) => html`<p class="whom any"><b>${a.display_name}</b><span>${a.role === "student" ? (a.class ? `in ${a.class.name}` : "no class") : a.email || "address not known yet"}</span><span class="pill">${ROLE[a.role]}</span></p>`;

/** A command for the server's own window, to copy and not to type. */
export const Command = ({ text }) => html`<div class="command"><code>${text}</code><${Button} icon="copy" aria-label=${`Copy: ${text}`} onClick=${() => copyText(text, "Copied. Paste it into the server's command window and press Enter.", toast)}>Copy</${Button}></div>`;
export const flagCommand = (name, value) => `php ~/snowday-app/bin/flags.php ${name} ${value}`;

/** A teacher whose address is not one of the owner's staff endings, from the waiting list: one more look, and the school they belong to. */
export function ApproveTeacher({ p, onClose, onDone }) {
  const of = useLoad(() => desk.schools()), [school, setSchool] = useState(""), all = of.data || [];
  return html`<${Confirm} title="Approve as a teacher?" yes="Yes, approve as a teacher" onClose=${onClose} onYes=${async () => {
      await act(`Approve ${p.display_name} as a teacher`, () => desk.change(p.id, { role: "teacher", approval: "approved", ...(school ? { school } : {}) })); onDone();
      said(`${p.display_name} is approved as a teacher.${p.role === "teacher" ? "" : " They sign in once more to see it."}`); }}><${Who} a=${p} />
    <p><b>A teacher can make classes, add children, and see their names, answers and reports.</b> ${p.workspace ? html`Their address ends in <b class="any">${p.domain}</b>, which is not on your list of teacher endings` : "This person has no school address"}, so be sure who it is.</p>
    ${all.length > 0 && html`<${Choose} label="In the pilot" hint="Without a school they cannot add children. You can set it later on their row under People." options=${[["", "No school yet"], ...all.map((x) => [x.id, x.name])]} value=${school} onPick=${setSchool} />`}</${Confirm}>`;
}

/** "It's a student", from the waiting list. */
export const MakeStudent = ({ p, onClose, onDone }) => html`<${Confirm} title="Make this person a student?" yes="Make a student" danger onClose=${onClose} onYes=${async () => {
    await act(`Make ${p.display_name} a student`, () => desk.change(p.id, { role: "student" })); onDone(); said(`${p.display_name} is a student now.`); }}><${Who} a=${p} />
  <p>Their email address is deleted from Snow Day, and they are signed out. Next time they sign in, they go to the game and can type a class code.</p></${Confirm}>`;

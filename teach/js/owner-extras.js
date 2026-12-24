/* What stands around the waiting list: "Students can't sign in yet", and the school in numbers. */
import { useEffect, useState } from "./vendor/hooks.js";
import { useS } from "./state.js";
import { Icon, html, lazy, plural } from "./ui.js";
import { here, keep, known } from "./owner-office.js";
import { endings, flags, summary } from "./owner-contract.js";

/** Can a new student get in at all? */
export const isShut = (list, signup) => signup === "pilot" && !list.some((r) => r.who === "student");
export function Start() {
  useS();
  useEffect(() => { Promise.all([endings(), flags()]).then(([list, f]) => keep({ shut: isShut(list, f.student_signup.value) })).catch(() => {}); }, []);
  return known("shut") && html`<div class="banner"><${Icon} n="alert" /><div class="grow"><b>Students can't sign in yet.</b> Tell Snow Day which email addresses belong to your students.</div><a class="btn main" href=${here("school")}>Add student addresses</a></div>`;
}

const TILES = [["teachers", "teacher", "teachers", "people/teacher"], ["parents", "parent", "parents", "people/parent"], ["students", "student", "students", "people/student"], ["classes", "class", "classes"], ["today", "student signed in today", "students signed in today"]];
export function Numbers() {
  useS();
  const n = known("numbers"), changed = known("changed");
  useEffect(() => { summary().then((numbers) => keep({ numbers })).catch(() => {}); }, [changed]);
  return n && html`<h2 class="numbers-title">Your Snow Day</h2><ul class="numbers">${TILES.filter(([k]) => typeof n[k] === "number").map(([k, one, many, to]) => { const text = html`<b>${n[k]}</b><span>${n[k] === 1 ? one : many}</span>`;
    return html`<li key=${k}>${to ? html`<a class="card number" href=${here(to)}>${text}</a>` : html`<div class="card number">${text}</div>`}</li>`; })}</ul>${n.day && html`<p class="hint">School day: ${n.day.today}. A new one starts at midnight in the time zone ${n.day.tz.replace(/_/g, " ")}. Everything daily in the game and the reports goes by it.</p>`}`;
}

export const Nobody = () => html`<section class="card empty"><img src="img/village.svg" alt="" width="224" height="120" /><h2>Nobody is waiting</h2>
    <p>When a teacher or parent signs in for the first time, they show up here. You can also give a teacher a code. Then they do not have to wait.</p><a class="btn main" href=${here("codes")}><${Icon} n="key" />Make a teacher code</a></section>`;

const ParentsSwitch = lazy(() => import("./owner-parents.js").then((m) => m.ParentsSwitch));
/** Why a parent cannot be approved, and the switch for it. */
export function ParentsOff({ id, onDone }) {
  const [ask, setAsk] = useState(false);
  return html`<span id=${id}>Approving parents is switched off.</span> <button type="button" class="link" onClick=${() => setAsk(true)}>Switch it on</button>${ask && html`<${ParentsSwitch} onClose=${() => setAsk(false)} onDone=${onDone} />`}`;
}

/** Where an address comes from, in words. */
export const schoolOf = (a) => (a.workspace ? `School account at ${a.workspace}` : !a.domain ? "Google cannot vouch for this address" : /^(gmail|googlemail)\.com$/.test(a.domain) ? "Personal Gmail account" : `Address at ${a.domain}`);
export const From = ({ p }) => html`${schoolOf(p)}${p.domain ? "" : ". Ask this person another way first"}${p.approved_from_domain > 0 && p.workspace ? ` · ${plural(p.approved_from_domain, "approved adult")} from there` : ""}`;

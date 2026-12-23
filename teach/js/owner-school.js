/* "School rules": which addresses are students, which may be teachers, and who may sign up at all. */
import { useEffect, useRef, useState } from "./vendor/hooks.js";
import { sayError, useS } from "./state.js";
import { Button, Confirm, Dialog, Field, Icon, Pick, html, plural } from "./ui.js";
import { Part, Sends, act, desk, here, keep, useLoad, said } from "./owner-office.js";

const WHAT = { student: ["are students", "New people there go right to the game."], staff: ["may be teachers or parents", "New people there are asked which one, and then wait for your yes or type a code."], blocked: ["cannot sign up", "New people there are turned away. They can still play as a guest."] };
const NUMBERS = "\\d+";
const which = (r) => (!r.local_pattern ? "Addresses" : r.local_pattern === NUMBERS ? "Addresses that are only numbers" : `Addresses that match ${r.local_pattern}`);
const isShut = (rules, signup) => signup === "pilot" && !rules.some((r) => r.outcome === "student");
const order = (all) => [...all].sort((a, b) => a.domain.localeCompare(b.domain) || b.priority - a.priority);

export function School() {
  useS();
  const of = useLoad(async () => { const rules = await desk.rules(), flags = await desk.flags(); keep({ door: isShut(rules, flags.student_signup) ? "shut" : "open" }); return { rules, signup: flags.student_signup }; });
  const [edit, setEdit] = useState(null), [drop, setDrop] = useState(null), [fence, setFence] = useState(false);
  return html`<div class="head"><div><h1>School rules</h1><p>The part of an email address after the @ tells us who somebody is.</p></div>${of.data && of.data.rules.length > 0 && html`<${Button} kind="main" icon="plus" onClick=${() => setEdit({ outcome: "staff" })}>Add a rule</${Button}>`}</div>
    <${Part} of=${of} what="Getting the rules">${({ rules, signup }) => {
      const pilot = signup === "pilot", put = (part) => { const now = { ...of.data, ...part }; of.put(now); keep({ door: isShut(now.rules, now.signup) ? "shut" : "open" }); };
      const flip = async (to) => put({ signup: (await act(to === "open" ? "Open sign-up to every school" : "Let only your school sign up", () => desk.setFlags({ student_signup: to }))).student_signup });
      const last = (r) => pilot && r.outcome === "student" && rules.filter((x) => x.outcome === "student").length === 1;
      return html`${!rules.some((r) => r.outcome === "student") && html`<section class="card first-steps"><h2>Set up your school</h2><ol class="walk">
          <li class="now"><b>Step 1: Add your school's student rule</b><p>Look at one student's email address. Copy the part after the @, for example <b>student.school.example</b>. ${pilot ? "Until this rule is here, no new student can sign in." : ""}</p><${Button} kind="main" cls="tall" onClick=${() => setEdit({ outcome: "student" })}>Add the student rule</${Button}></li>
          <li><b>Step 2: Get your teachers in</b><p>Send each teacher a code, or approve them when they show up under “Needs you”. <a href=${here("codes")}>Teacher codes</a></p></li>
          <li><b>Step 3: Try it</b><p>Ask one student to sign in. They should land in the game, and a class code from a teacher lets them in the class.</p></li></ol></section>`}
        ${rules.length > 0 && html`<section class="card list"><h2>Your rules</h2>${order(rules).map((r) => html`<div class="list-row rule" key=${r.id}><div><p class="any">${which(r)} at <b>${r.domain}</b> <span class=${"says " + r.outcome}>${WHAT[r.outcome][0]}</span></p><small class="any">${r.note || WHAT[r.outcome][1]}</small></div>
          <${Button} aria-label=${`Edit the rule for ${r.domain}`} icon="pencil" onClick=${() => setEdit(r)}>Edit</${Button}><${Button} aria-label=${`Remove the rule for ${r.domain}`} onClick=${() => setDrop(r)}>Remove</${Button}></div>`)}
          <p class="hint gap">Rules count at the first sign-in. People who have an account keep it as it is. An address without a rule: the person is asked if they are a teacher or a parent.</p></section>`}
        <section class="card fence"><div class="fence-in"><${Icon} n=${pilot ? "lock" : "door"} s="32" /><div class="grow"><h2>Who may sign up now: ${pilot ? "only my school" : "every school"}</h2>
          <p>${pilot ? "A new student gets in only when a student rule fits, or when you set the role beforehand. Teachers and parents can sign up and wait for you." : "Any new student can make an account, and so can anybody who says “I'm here to play”."}</p></div><${Button} onClick=${() => setFence(true)}>${pilot ? "Open to every school" : "Only my school"}</${Button}></div></section>
        ${edit && html`<${Edit} rule=${edit} rules=${rules} pilot=${pilot} onClose=${() => setEdit(null)} onLost=${of.load} onDone=${(r, old) => { put({ rules: [...rules.filter((x) => x.id !== old), r] }); setEdit(null); said(`Saved. New addresses at ${r.domain} ${WHAT[r.outcome][0]}.`); }} />`}
        ${drop && html`<${Confirm} title="Remove this rule?" yes="Remove the rule" danger onClose=${() => setDrop(null)} onYes=${async () => { await act(`Remove the rule for ${drop.domain}`, () => desk.dropRule(drop.id)); put({ rules: rules.filter((x) => x.id !== drop.id) });
            said(`The rule for ${drop.domain} is gone.`, async () => { await act(`Bring the rule for ${drop.domain} back`, () => desk.makeRule(bodyOf(drop))); await of.load(); }); }}>
          <p>${which(drop)} at <b class="any">${drop.domain}</b> will not be ${{ student: "students", staff: "asked about teacher or parent by this rule", blocked: "turned away" }[drop.outcome]} any more. People who have an account keep it.</p>
          ${last(drop) && html`<p class="error box">This is your only student rule. Without it, no new student can sign in.</p>`}</${Confirm}>`}
        ${fence && html`<${Confirm} title=${pilot ? "Open sign-up to every school?" : "Let only your school sign up?"} yes=${pilot ? "Open to every school" : "Only my school"} danger onClose=${() => setFence(false)} onYes=${async () => { await flip(pilot ? "open" : "pilot"); said(pilot ? "Every school can sign up now." : "Only your school can sign up now.", () => flip(signup)); }}>
          ${pilot ? html`<p>Students from any school, and anybody who says “I'm here to play”, can make an account. Your data and your costs can grow. Accounts that exist stay the same.</p>`
            : html`<p>New students get in only when one of your student rules fits. Everybody else can still play as a guest. Accounts that exist stay the same.</p>${isShut(rules, "pilot") && html`<p class="error box">You have no student rule. No new student can sign in until you add one.</p>`}`}</${Confirm}>`}`; }}</${Part}>`;
}

const bodyOf = (r) => ({ domain: r.domain, outcome: r.outcome, ...(r.local_pattern ? { local_pattern: r.local_pattern } : {}), priority: r.priority || 0, ...(r.note ? { note: r.note } : {}) });

const goneAlready = (e) => { if (e.code !== "not_found") throw e; };       // a second try after a broken connection

function Edit({ rule, rules, pilot, onClose, onDone, onLost }) {
  const old = rule.id ? rule : null;
  const [domain, setDomain] = useState(rule.domain || ""), [outcome, setOutcome] = useState(rule.outcome), [note, setNote] = useState(rule.note || ""), [kind, setKind] = useState(!rule.local_pattern ? "all" : rule.local_pattern === NUMBERS ? "numbers" : "own");
  const [pattern, setPattern] = useState(rule.local_pattern || ""), [first, setFirst] = useState(String(rule.priority || 0)), [errors, setErrors] = useState({}), [warn, setWarn] = useState(null), [sure, setSure] = useState(false), alarm = useRef();
  useEffect(() => { if (warn) alarm.current.scrollIntoView({ block: "end" }); }, [warn]);
  // Somebody may paste a whole address: only its ending counts.
  const ending = domain.trim().toLowerCase().replace(/^.*@/, "");
  const touch = (f) => (v) => { f(v); setWarn(null); setSure(false); };
  const body = bodyOf({ domain: ending, outcome, local_pattern: kind === "all" ? null : kind === "numbers" ? NUMBERS : pattern.trim(), priority: Number(first), note: note.trim() });

  /** What this could do to people, said before it is saved. */
  const dangers = async () => {
    const list = [];
    if (outcome !== "staff") {
      const seen = (await desk.find({ domain: ending })).accounts.filter((a) => a.role === "teacher" || a.role === "parent").length;
      if (outcome === "blocked") list.push(`Nobody new at ${ending} can sign up, teachers too.${seen ? ` The ${plural(seen, "adult")} we know there keep their accounts.` : ""}`);
      else if (seen) list.push(`${plural(seen, "adult")} we know ${seen === 1 ? "uses" : "use"} an address at ${ending}. They keep their accounts, but every new teacher there would become a student. Before a new teacher signs in, set their role under People.`);
    }
    if (old && old.outcome === "student" && pilot && outcome !== "student" && !rules.some((r) => r !== old && r.outcome === "student")) list.push("This was your only student rule. After this change, no new student can sign in.");
    return list;
  };
  const save = async () => {
    const wrong = {};
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(ending)) wrong.domain = "Write it like school.example.";
    if (kind === "own" && !pattern.trim()) wrong.local_pattern = "Type the pattern, or pick “All of them”.";
    if (!/^-?\d+$/.test(first.trim())) wrong.priority = "Type a whole number.";
    setErrors(wrong);
    if (Object.keys(wrong).length) return;
    let gone = false;
    try {
      if (!warn) { const list = await dangers(); if (list.length) { setWarn(list); return; } }
      await act(`Save the rule for ${ending}`, async () => {
        // The server cannot change a rule. The same address twice is refused, so there the old one must go first; otherwise it goes last.
        const same = old && old.domain === ending && (old.local_pattern || "") === (body.local_pattern || "");
        if (same) { await desk.dropRule(old.id).catch(goneAlready); gone = true; }
        const { rule: made } = await desk.makeRule(body);
        if (old && !same) await desk.dropRule(old.id).catch(goneAlready);
        onDone(made, old && old.id);
      });
    } catch (e) {
      if (gone) { try { await desk.makeRule(bodyOf(old)); gone = false; } catch { /* said below */ } }
      if (e.fields) setErrors(e.fields);
      else setErrors({ all: gone ? "The old rule is gone, and the new one was not saved. Press Save again now." : e.code === "sign_in_again" ? "You did not sign in again, so nothing was saved." : sayError(e) });
      onLost();
    }
  };
  return html`<${Dialog} title=${old ? "Edit the rule" : outcome === "student" && !rules.length ? "Your school's student rule" : "Add a rule"} onClose=${onClose} foot=${html`<${Button} onClick=${onClose}>Cancel</${Button}><${Button} kind="main" id="save-rule" disabled=${!!warn && !sure} onClick=${save}>${warn ? "Yes, save it" : "Save the rule"}</${Button}>`}>
    <form onSubmit=${(e) => { e.preventDefault(); document.getElementById("save-rule").click(); }}><${Field} label="Addresses ending in" hint="The part after the @, like student.school.example" value=${domain} error=${errors.domain} onInput=${touch(setDomain)} autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="191" data-first="1" />
      <div class="choices" role="radiogroup" aria-label="What they are">${Object.entries(WHAT).map(([v, [word, about]]) => html`<label key=${v} class=${"choice" + (outcome === v ? " on" : "")}><input type="radio" name="outcome" checked=${outcome === v} onChange=${() => touch(setOutcome)(v)} /><span><b>${word[0].toUpperCase() + word.slice(1)}</b><small>${about}</small></span></label>`)}</div>
      <${Field} label="A note for yourself" value=${note} error=${errors.note} onInput=${setNote} maxlength="120" autocomplete="off" />
      <details class="more" open=${kind !== "all" || first !== "0"}><summary>Only some of the addresses</summary><p class="hint gap">Use this when students and teachers share the same ending.</p>
        <div class="field"><${Pick} label="Which addresses" options=${[["all", "All of them"], ["numbers", "Only numbers"], ["own", "My own pattern"]]} value=${kind} onPick=${touch(setKind)} />${kind === "numbers" && html`<p class="hint">Like 12345@${ending || "school.example"}. The other addresses follow your other rules.</p>`}</div>
        ${kind === "own" && html`<${Field} label="Pattern for the part before the @" hint="A regular expression. Ask your helper if you are not sure." value=${pattern} error=${errors.local_pattern} onInput=${touch(setPattern)} maxlength="80" autocomplete="off" spellcheck="false" />`}
        ${kind !== "own" && errors.local_pattern && html`<p class="error">${errors.local_pattern}</p>`}
        <${Field} cls="short" label="Order" hint="If two rules fit, the higher number wins. 0 is fine." value=${first} error=${errors.priority} onInput=${touch(setFirst)} maxlength="4" autocomplete="off" /></details>
      ${warn && html`<div class="error box" role="alert">${warn.map((w) => html`<p key=${w}>${w}</p>`)}</div><label class="tick" ref=${alarm}><input type="checkbox" checked=${sure} onChange=${(e) => setSure(e.currentTarget.checked)} /><span>I understand. Save it anyway.</span></label>`}
      ${errors.all && html`<p class="error box" role="alert">${errors.all}</p>`}<${Sends} /></form></${Dialog}>`;
}

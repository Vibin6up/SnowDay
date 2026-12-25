/* "Code and class": the code, who may join, and the class's own facts. */
import { useState } from "./vendor/hooks.js";
import { S, api, didIt, go, loadClasses, oops, sayError, set, toast, useS } from "./state.js";
import { putClass } from "./class-api.js";
import { Button, Icon, html, lazy } from "./ui.js";
import { Confirm, copyText, Field, joinLink, Pick, Switch } from "./windows.js";
import { TAKEN, nameTaken } from "./start.js";

const Leaving = lazy(() => import("./links.js").then((m) => m.Leaving));
const SignInWays = lazy(() => import("./pictures-kit.js").then((k) => k.looksReady(import("./pictures-setup.js"))).then((m) => m.SignInWays));
const QuickSetupWizard = lazy(() => import("./quick_setup.js").then((m) => m.QuickSetupWizard));

export function Setup({ canEdit }) {
  const s = useS(), c = s.room.info, [ask, setAsk] = useState(""), [wizard, setWizard] = useState(false), away = c.turned_away || {}, cards = !!s.room.cards && s.room.cards.students.length > 0;
  /** Show it at once, save it, and offer the way back. */
  const save = async (part, said) => {
    const old = Object.fromEntries(Object.keys(part).map((k) => [k, c[k]]));
    putClass({ id: c.id, ...part });
    try { putClass(await api.changeClass(c.id, part)); didIt(said, async () => putClass(await api.changeClass(c.id, old))); }
    catch (e) { putClass({ id: c.id, ...old }); oops(e, () => save(part, said)); }
  };
  const finishWizard = async (payload) => {
    if (!payload || !payload.settings) { setWizard(false); return; }
    try {
      const before = await api.classSettings(c.id);
      const restore = { set: Object.fromEntries(Object.keys(payload.settings).map((k) => [k, before.settings && before.settings[k] ? before.settings[k].value : null])) };
      const fresh = await api.setAll(c.id, { set: payload.settings });
      if (S.room && S.room.cid === c.id) { S.room.settings = fresh; set({}); }
      setWizard(false);
      didIt("Quick setup saved for this class.", async () => {
        const back = await api.setAll(c.id, restore);
        if (S.room && S.room.cid === c.id) { S.room.settings = back; set({}); }
      });
    } catch (e) { oops(e); }
  };
  if (wizard && canEdit) {
    return html`<div class="qs-host"><${QuickSetupWizard}
      initialState=${{ grade: c.grade }}
      classCode=${c.code || ""}
      joinOrigin=${location.origin}
      onComplete=${finishWizard}
      onSkip=${() => setWizard(false)}
      onCopyLink=${(url) => copyText(url, "The join link is copied.", toast)}
    /></div>`;
  }
  return html`<div class="two"><section class="card"><h2>Class code</h2><p class="code huge">${c.code}</p>
      <div class="row"><${Button} icon="copy" onClick=${() => copyText(joinLink(c.code), "The join link is copied.", toast)}>Copy the join link</${Button}>${canEdit && html`<${Button} icon="fresh" onClick=${() => setAsk("code")}>New code</${Button}>`}${canEdit && html`<${Button} kind="quiet" icon="sliders" onClick=${() => setWizard(true)}>Quick setup</${Button}>`}</div>
      <h3>Who can join</h3><div class="choices left" data-tour="join-mode">${[["open", "Anyone with the code", "Students are in as soon as they type it."], ["approve", "I say yes to each student", "They wait on your list until you let them in."], ["locked", "Nobody new", "Good once everyone is here. Your students are not affected."]].map(([v, t, about]) => html`<label key=${v} class=${"choice" + (c.join_mode === v ? " on" : "")}>
        <input type="radio" name="mode" checked=${c.join_mode === v} disabled=${!canEdit} onChange=${() => save({ join_mode: v }, { open: "Anyone with the code can join.", approve: "New students wait for your yes.", locked: "Joining is locked." }[v])} /><span><b>${t}</b><small>${about}</small></span></label>`)}</div>
      ${c.school && html`<div class="set-row"><div class="set-text"><p class="set-name">Only accounts from ${c.school}</p><p class="hint">Off: a student with any account can use the code.</p></div><${Switch} label=${`Only accounts from ${c.school}`} on=${c.domain_lock === "org"} disabled=${!canEdit} onFlip=${(on) => save({ domain_lock: on ? "org" : "any" }, on ? "Only your school can join." : "Any account can join.")} /></div>`}
      ${(away.wrong_school > 0 || away.class_full > 0 || away.in_school_class > 0) && html`<p class="note">In the last 30 days ${[away.wrong_school > 0 && `${away.wrong_school} could not join because of their school account`, away.class_full > 0 && `${away.class_full} could not join because the class was full`, away.in_school_class > 0 && `${away.in_school_class} could not join because they are in a teacher's class at school, where they stay`].filter(Boolean).join(", and ")}.</p>`}</section>
    <div><${SignInWays} canEdit=${canEdit} save=${save} /><${Facts} key=${c.id} c=${c} canEdit=${canEdit} />
      ${c.my_role === "owner" && html`<section class="card"><h2>End of the year</h2><p>Archiving puts the class away. The code stops and students leave the class. You can bring it back for 30 days.</p><${Button} icon="box" data-tour="archive" onClick=${() => setAsk("archive")}>Archive this class</${Button}></section>`}</div></div>
    ${ask === "code" && html`<${Confirm} title="Make a new code?" yes="Make a new code" onClose=${() => setAsk("")} onYes=${async () => { const { code } = await api.newCode(c.id); putClass({ id: c.id, code }); didIt("The class has a new code."); }}><p>The old code stops working now. Students who are already in the class are not affected.</p>${cards && html`<p>Picture cards show the class code. The pictures stay the same, but print the cards again, because the code on them is old.</p>`}</${Confirm}>`}
    ${ask === "archive" && html`<${Confirm} title=${`Archive ${c.name}?`} yes="Archive" danger onClose=${() => setAsk("")} onYes=${async () => { const done = await api.archive(c.id); putClass(done); await loadClasses().catch(() => {}); go("/"); didIt(`${c.name} is archived.`, async () => { putClass(await api.restore(c.id)); await loadClasses(); if (cards) setTimeout(() => toast("The class is back, with a new class code. Print the picture cards again: the code on them is old.")); }); }}><p>${c.students ? `${c.students} students leave the class now. ` : ""}They keep their characters and coins. If you bring the class back, it gets a new code.</p>${cards && html`<p>Picture cards stop working now. If you bring the class back, the pictures stay the same, but print the cards again: they show the old code.</p>`}<${Leaving} quiet /></${Confirm}>`}`;
}

function Facts({ c, canEdit }) {
  const [name, setName] = useState(c.name), [room, setRoom] = useState(c.room_number || ""), [grade, setGrade] = useState(c.grade), [most, setMost] = useState(String(c.max_students)), [errors, setErrors] = useState({});
  const part = {};
  if (name.trim() !== c.name) part.name = name.trim();
  if (room.trim() !== (c.room_number || "")) part.room_number = room.trim() || null;
  if (grade !== c.grade) part.grade = grade;
  if (most.trim() !== String(c.max_students)) part.max_students = /^\d+$/.test(most.trim()) ? +most : most;
  const save = async () => {
    if (part.name === "") { setErrors({ name: "Give the class a name." }); return; }
    if (part.name && nameTaken(part.name, c.id)) { setErrors({ name: TAKEN }); return; }
    setErrors({});
    const old = Object.fromEntries(Object.keys(part).map((k) => [k, c[k]])), room = S.room;
    const send = async (body) => {
      const now = await api.changeClass(c.id, body);
      putClass(now);
      setName(now.name); setRoom(now.room_number || ""); setGrade(now.grade); setMost(String(now.max_students));
      if ("grade" in body) { const fresh = await api.classSettings(c.id); if (S.room === room) { room.settings = fresh; set({}); } }
    };
    try { await send(part); didIt("The class is saved.", () => send(old)); }
    catch (e) { if (e.fields) setErrors(e.fields); else setErrors({ all: sayError(e) }); }
  };
  return html`<section class="card"><h2>About the class</h2><form onSubmit=${(e) => { e.preventDefault(); e.currentTarget.querySelector(".btn.main").click(); }}>
    <${Field} label="Class name" value=${name} error=${errors.name} onInput=${setName} maxlength="40" disabled=${!canEdit} autocomplete="off" />
    <div class="pair"><${Field} label="Room number" hint=${room.trim() ? `The sign says “Room ${room.trim()} Lodge”.` : "Empty: the sign says “Rainwater Lodge”."} value=${room} error=${errors.room_number} onInput=${setRoom} maxlength="8" disabled=${!canEdit} autocomplete="off" />
      <${Field} label="Most students" hint=${`Up to ${c.max_students_cap}.`} value=${most} error=${errors.max_students} onInput=${setMost} inputmode="numeric" maxlength="3" disabled=${!canEdit} autocomplete="off" /></div>
    <div class="field"><span class="label">Grade</span><${Pick} label="Grade" options=${[1, 2, 3, 4, 5].map((g) => [g, String(g)])} value=${grade} onPick=${setGrade} disabled=${!canEdit} describedby="gradehint" /><p class="hint" id="gradehint">A new grade changes how the class looks and what it is asked. Students with their own settings keep them.</p></div>
    ${errors.all && html`<p class="error box" role="alert">${errors.all}</p>`}
    ${canEdit && html`<div class="row end"><${Button} kind="main" disabled=${!Object.keys(part).length} onClick=${save}>Save</${Button}></div>`}</form></section>`;
}

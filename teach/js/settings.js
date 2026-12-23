/* Settings: one row for each setting of the server's list, the class's page of them, and the bar that saves for everybody. */
import { useState } from "./vendor/hooks.js";
import { draftOf, draftSize, freshRoom } from "./room.js";
import { S, api, didIt, oops, set, useS } from "./state.js";
import "./class-api.js";
import { Button, Icon, html, lazy, plural } from "./ui.js";
import { Dialog, IconButton, Mark, Pick, Switch, Tip, useId } from "./windows.js";
import { SELDOM, SUBJECTS, choosable, groupOf, hasTip, helpOf, isPrivate, labelOf, sectionOf, spokenOf, valueWord } from "./words.js";

const Skills = lazy(() => import("./skills.js").then((m) => m.Skills));

/** differs: the class's value in words, when a child has another one. onReset takes the own value away. */
export function Row({ item, value, onChange, differs, onReset, changed, locked, note }) {
  const id = useId("r"), name = labelOf(item), spoken = spokenOf(item), tip = hasTip(item), help = tip ? "" : helpOf(item), off = locked || (item.who !== "teacher" && S.me.user.role !== item.who);
  const words = item.type === "yes_no" ? null : item.allowed.map((v) => [v, valueWord(item, v)]);
  return html`<div data-tour=${"set-" + item.key} class=${"set-row" + (words && words.some((w) => w[1].length > 1) && words.reduce((n, w) => n + Math.max(47, 9 * w[1].length + 27), 0) > 250 ? " tall" : "") + (changed ? " changed" : "")}>
    <div class="set-text"><p class=${"set-name" + (tip ? " has-tip" : "")}>${differs !== undefined && html`<${Mark} label="Different from the class" />`}${name}${tip && html`<${Tip} id=${id + "t"} about=${name}>${helpOf(item)}</${Tip}>`}${changed && html`<span class="pill warm">Not saved</span>`}</p>
      <p class="hint" id=${id}>${help}${differs !== undefined && html` <b>Class: ${differs}.</b>`}${note && html` <b>${note}</b>`}</p></div>
    <div class="set-do">${onReset && html`<${IconButton} icon="undo" label=${`${spoken}: same as the class again`} onClick=${onReset} />`}
      ${words ? html`<${Pick} label=${spoken} options=${words} value=${value} onPick=${onChange} disabled=${off} describedby=${tip ? `${id}t ${id}` : id} />`
        : html`<${Switch} label=${name} on=${value === true} onFlip=${onChange} disabled=${off} describedby=${id} />`}</div></div>`;
}

/** The rows of a list, in sections. row(item) draws one. Sections few teachers need start closed; note(items) says what is inside. */
export function Sections({ items, row, note, card = "card" }) {
  const groups = [...new Set(items.map(sectionOf))];
  return groups.map((g) => {
    const [title, about] = groupOf(g), mine = items.filter((i) => sectionOf(i) === g), said = note && note(mine);
    return SELDOM.includes(g) ? html`<details class=${card + " set-group"} key=${g}><summary><h3>${title}</h3><small>${said || plural(mine.length, "setting")}</small></summary>${mine.map(row)}</details>`
      : html`<section class=${card + " set-group"} key=${g}><h3>${title}</h3>${about && html`<p class="about">${about}</p>`}${mine.map(row)}</section>`; });
}

// ---------- the class ----------
function draft(cid, part, key, value, now) {
  const d = draftOf(cid), next = { ...d, [part]: { ...d[part], [key]: value } };
  if (value === now) delete next[part][key];
  set({ drafts: { ...S.drafts, [cid]: next } });
}
/** Only the part of the draft that this screen shows: the page never says that something private is waiting. */
function partOf(cid, list, secret) {
  const d = draftOf(cid), secretKeys = new Set(list.filter(isPrivate).map((i) => i.key));
  return { set: Object.fromEntries(Object.entries(d.set).filter(([k]) => secretKeys.has(k) === secret)), skills: secret ? d.skills : {} };
}
const drop = (cid, part) => {
  const d = draftOf(cid), left = (all, gone) => Object.fromEntries(Object.entries(all).filter(([k]) => !(k in gone)));
  set({ drafts: { ...S.drafts, [cid]: { set: left(d.set, part.set), skills: left(d.skills, part.skills) } } });
};

export function ClassSettings({ canEdit }) {
  const s = useS(), { cid, settings } = s.room, [open, setOpen] = useState(false);
  const items = settings.list.filter((i) => choosable(i, "class") && !isPrivate(i));
  const row = (i) => html`<${ClassRow} key=${i.key} item=${i} canEdit=${canEdit} />`, grades = items.filter((i) => sectionOf(i) === "grades"), d = draftOf(cid).set;
  return html`<div class="settings-page"><section class="card set-group grades"><h3>Grades</h3>${grades.map(row)}
      <div class="private-card" data-tour="class-private"><${Icon} n="lock" s="24" /><div><p class="set-name">Math, ELA and supports</p>
        <p>These are about the work, not about how a student looks. Close the panel before you project.</p></div><${Button} icon="sliders" onClick=${() => setOpen(true)}>Open the private panel</${Button}></div></section>
    <${Sections} items=${items.filter((i) => !grades.includes(i))} row=${row} note=${(list) => list.some((i) => i.key in d) && "Not saved yet"} />
    ${canEdit && html`<${SaveBar} secret=${false} />`}
    ${open && html`<${ClassPrivate} canEdit=${canEdit} onClose=${() => setOpen(false)} />`}</div>`;
}
function ClassRow({ item, canEdit }) {
  const { cid, settings } = S.room, now = settings.settings[item.key].value, d = draftOf(cid).set, changed = item.key in d;
  return html`<${Row} item=${item} value=${changed ? d[item.key] : now} changed=${changed} locked=${!canEdit} onChange=${(v) => draft(cid, "set", item.key, v, now)} />`;
}

/** Math or ELA in a private panel: the level of its questions, and its skills and standards. `level` is the row, children the switches. */
export function Subject({ id, title, level, skills, rules = {}, children }) {
  const [open, setOpen] = useState(false), mine = skills.filter((k) => k.subject === id && (k.available || k.extra_grade)), rule = (k) => (k.id in rules ? rules[k.id] : k.rule);
  const on = mine.filter((k) => rule(k) !== "off").length, focus = mine.filter((k) => rule(k) === "focus").length, own = mine.filter((k) => k.from === "child").length;
  return html`<section class="plain set-group subject" aria-label=${title}><h3>${title}</h3>${level}
    <details onToggle=${(e) => setOpen(e.currentTarget.open)}><summary data-tour=${"skills-" + id} aria-label=${`${title} skills and standards`}><h4>Skills and standards</h4>
      <small>${own > 0 && html`<${Mark} label="Different from the class" /> `}${on} of ${mine.length} on${focus ? ` · ${focus} in focus` : ""}</small></summary>${open && children}</details></section>`;
}

/** The class's own private panel: Math, ELA, and the supports. */
function ClassPrivate({ canEdit, onClose }) {
  const s = useS(), { cid, settings } = s.room, d = draftOf(cid);
  const items = settings.list.filter((i) => choosable(i, "class") && isPrivate(i)), row = (i) => html`<${ClassRow} key=${i.key} item=${i} canEdit=${canEdit} />`;
  return html`<${Dialog} kind="drawer" title="For the whole class" onClose=${onClose} foot=${canEdit && html`<${SaveBar} secret=${true} />`}>
    <${PrivateHint} />
    ${SUBJECTS.map(([id, title]) => { const level = items.find((i) => i.key === "q_grade_" + id); return html`<${Subject} key=${id} id=${id} title=${title} skills=${settings.skills} rules=${d.skills} level=${level && row(level)}>
      <${Skills} subject=${id} skills=${settings.skills} rules=${d.skills} locked=${!canEdit} wait=${"q_grade_" + id in d.set}
        onRules=${(list) => { for (const [k, rule] of list) draft(cid, "skills", k, rule, settings.skills.find((x) => x.id === k).rule); }} /></${Subject}>`; })}
    <${Sections} card="plain" items=${items.filter((i) => sectionOf(i) !== "grades")} row=${row} /></${Dialog}>`;
}
export const PrivateHint = () => html`<p class="private" data-tour="private"><${Icon} n="lock" s="18" /><b>Private: close before projecting.</b></p>`;
export const Tabs = ({ tabs, value, onPick }) => html`<div class="tabs" data-tour="panel-tabs" role="group" aria-label="Parts of this panel">${tabs.map(([v, t]) => html`<button type="button" key=${v} class=${v === value ? "on" : ""} aria-pressed=${String(v === value)} onClick=${() => onPick(v)}>${t}</button>`)}</div>`;

/** "Set all": save for everybody, and say what happens to students who have settings of their own. */
function SaveBar({ secret }) {
  const s = useS(), { cid, settings, info } = s.room, part = partOf(cid, settings.list, secret), n = draftSize(part), [clear, setClear] = useState(false), own = s.room.students.filter((x) => x.status === "active" && x.own_settings > 0).length;
  if (!n) return null;
  const save = async () => {
    const room = S.room, old = settings, body = {};
    if (Object.keys(part.set).length) body.set = part.set;
    if (Object.keys(part.skills).length) body.skills = part.skills;
    if (clear) body.clear_children = true;
    // Back to exactly what it was: null where the class had no value of its own (the two kinds that need one always have it).
    const before = { set: {}, skills: {} };
    for (const k of Object.keys(part.set)) before.set[k] = old.settings[k].from === "class" ? old.settings[k].value : null;
    for (const k of Object.keys(part.skills)) before.skills[k] = old.skills.find((x) => x.id === k).rule;
    try {
      const r = await api.setAll(cid, body);
      drop(cid, part); setClear(false);
      const back = clear && r.children.cleared ? null : async () => { const u = await api.setAll(cid, before); if (S.room && S.room.cid === cid) { S.room.settings = u; set({}); } };
      if (S.room === room) { room.settings = r; freshRoom(); }
      didIt(countWords(r.children, secret), back);
    } catch (e) { oops(e, save); }
  };
  return html`<div class="save-bar" role="region" aria-label="Changes that are not saved"><div><b class="n">${plural(n, "change")} for ${info.students ? `all ${plural(info.students, "student")}` : "the class"}</b>
      ${own > 0 && html`<${Pick} label="Students with their own settings" value=${clear} onPick=${setClear} options=${[[false, "Keep students' own settings"], [true, "Also clear students' own settings"]]} />`}
      ${own > 0 && html`<p class="hint">${clear ? "Students lose their own choice for what you changed here. This part cannot be undone." : `${plural(own, "student has", "students have")} settings of their own. Those stay.`}</p>`}</div>
    <div class="row"><${Button} kind="quiet" onClick=${() => drop(cid, part)}>Cancel</${Button}><${Button} kind="main" icon="check" data-tour="set-all" onClick=${save}>Set all</${Button}></div></div>`;
}
function countWords({ changed, left_alone, cleared, over_focus_limit }, secret) {
  const out = [changed ? `Saved. The game changes for ${plural(changed, "student")}.` : "Saved for the class."];
  if (left_alone) out.push(`${plural(left_alone, "student")} kept their own setting.`);
  if (cleared) out.push(`${plural(cleared, "student")} went back to the class setting.`);
  // Said only where focus skills can be changed. Four in focus is the most for one student, and their own come first.
  if (secret && over_focus_limit) out.push(`${plural(over_focus_limit, "student has", "students have")} focus skills of their own, so not all of the class's fit (4 at most).`);
  return out.join(" ");
}

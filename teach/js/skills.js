/* The skill switches, for a class or for one child. Shown in private panels only: a standard code tells the grade of the questions. */
import { useState } from "./vendor/hooks.js";
import { toast } from "./state.js";
import { Button, Icon, html, plural } from "./ui.js";
import { IconButton, Mark, Pick } from "./windows.js";

const RULES = [["auto", "Auto"], ["focus", "Focus"], ["review", "Review"], ["off", "Off"]];
const MOST = 4;
const NAMES = { math: "Math", ela: "ELA" };
const isK = (k) => k.grades.includes(0);

/** The switches of one subject. rules: skill id -> rule that is not saved yet. child: the switches of one child (own rules carry a mark, other grades can be added). */
export function Skills({ subject, skills, rules = {}, onRules, onReset, onExtra, child, locked, wait }) {
  const [by, setBy] = useState("topic"), [find, setFind] = useState(""), [openK, setOpenK] = useState(false);
  const rule = (k) => (k.id in rules ? rules[k.id] : k.rule);
  const all = skills.filter((k) => k.subject === subject), usable = all.filter((k) => k.available || k.extra_grade);
  // The ten K skills are the whole list at level K. At another level they stand apart, closed, and count for nothing yet.
  const atK = usable.some((k) => k.available && isK(k)), kinder = atK ? [] : all.filter(isK);
  const focused = (l) => l.filter((k) => rule(k) === "focus").length, isOn = (l) => l.filter((k) => rule(k) !== "off").length, focus = focused(usable), on = isOn(usable);
  const words = find.trim().toLowerCase(), found = (l) => l.filter((k) => !words || `${k.name} ${k.standard_code || ""}`.toLowerCase().includes(words)), shown = found(usable), shownK = found(kinder);
  const pick = (list, r) => {
    const group = kinder.includes(list[0]) ? kinder : usable, focus = focused(group), on = isOn(group);
    const adds = list.filter((k) => rule(k) !== "focus").length;
    if (r === "focus" && focus + adds > MOST) { toast(`Focus on ${MOST} ${subject === "math" ? "math" : NAMES[subject]} skills at most. Take one off first.`, { kind: "bad" }); return false; }
    if (r === "off" && on - list.filter((k) => rule(k) !== "off").length < 1) { toast("Leave at least one skill on. To stop a whole subject, use “Subjects”.", { kind: "bad" }); return false; }
    onRules(list.map((k) => [k.id, r]));
    return true;
  };
  const sorted = (l) => { const groups = new Map();
  for (const k of l) { const g = by === "topic" ? k.strand : k.standard_code || "No standard code (extra practice)"; groups.set(g, [...(groups.get(g) || []), k]); }
  return by === "topic" ? [...groups] : [...groups].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true })); };
  const choice = (list, label) => { const r = rule(list[0]), same = list.every((k) => rule(k) === r); return html`<${Pick} cls="rules" label=${label} options=${RULES} value=${same ? r : null} disabled=${locked} onPick=${(v) => pick(list, v)} />`; };
  const Skill = (k) => html`<div class=${"skill" + (k.id in rules ? " changed" : "")} key=${k.id}><div class="set-text"><p class="set-name">${child && k.from === "child" && html`<${Mark} label="Different from the class" />`}${k.name}</p>
      <p class="hint">${k.standard_code || "No standard code"}${k.extra_grade ? ` · added from grade ${k.extra_grade}` : ""}${k.id in rules ? " · not saved" : ""}</p>
      ${child && k.over_limit && html`<p class="over"><${Icon} n="alert" s="15" />The class has this in focus. This student already has ${MOST} in focus, so it counts as Auto.</p>`}</div>
    <div class="set-do">${k.extra_grade ? !locked && html`<${IconButton} icon="x" label=${`Take ${k.name} off again`} onClick=${() => onExtra(k.id, null)} />` : child && k.from === "child" && !locked && html`<${IconButton} icon="undo" label=${`${k.name}: same as the class again`} onClick=${() => onReset(k.id)} />`}
      ${choice([k], k.name)}</div></div>`;
  const Groups = (l) => sorted(l).map(([g, list]) => (by === "code" ? html`<div class="skill" key=${g}><div class="set-text"><p class="set-name">${child && list.some((k) => k.from === "child") && html`<${Mark} label="Different from the class" />`}${g}</p>
        <p class="hint">${list.map((k) => k.name).join(" · ")}</p>${child && list.some((k) => k.over_limit) && html`<p class="over"><${Icon} n="alert" s="15" />In focus for the class, but this student already has ${MOST} in focus.</p>`}</div><div class="set-do">${choice(list, g)}</div></div>`
      : html`<details open key=${g}><summary>${g}<small>${isOn(list)} of ${list.length} on</small></summary>
        ${list.length > 1 && !locked && html`<div class="row bulk"><button type="button" class="link" onClick=${() => pick(list, "auto")}>All auto</button><button type="button" class="link" onClick=${() => pick(list, "off")}>All off</button></div>`}
        ${list.map(Skill)}</details>`));
  return html`<div class="skills"><div class="row spread"><${Pick} label="Sort by" value=${by} onPick=${setBy} options=${[["topic", "By topic"], ["code", "By standard"]]} /></div>
    <p class="legend"><b>Auto</b> the game decides. <b>Focus</b> asks it most. <b>Review</b> now and then. <b>Off</b> never.</p>
    ${wait ? html`<p class="note">You changed the question level. Save that first, then the skills of the new level show here.</p>` : html`
    <div class="row spread"><input class="search" type="search" aria-label="Find a skill or a standard" placeholder="Find a skill or a code" value=${find} onInput=${(e) => setFind(e.currentTarget.value)} />
      <p class="small" role="status">${on} of ${usable.length} on · <b>${focus} of ${MOST} in focus</b></p></div>
    ${atK && html`<p class="note">Level K: every question is spoken and answered with pictures. These skills come up at this level only.</p>`}
    ${Groups(shown)}
    ${shownK.length > 0 && html`<details class="kinder" onToggle=${(e) => e.target === e.currentTarget && setOpenK(e.currentTarget.open)}><summary>Kindergarten skills (level K)<small>${isOn(kinder)} of ${kinder.length} on</small></summary>
      ${openK && html`<p class="note">These count only ${child ? "when this student's" : "for students whose"} ${NAMES[subject]} question level is K. At other levels they never come up.</p>${Groups(shownK)}`}</details>`}
    ${!shown.length && !shownK.length && html`<p class="note">Nothing here matches “${find}”.</p>`}
    ${onExtra && !locked && html`<${Extra} list=${all.filter((k) => !k.available && !k.extra_grade && !isK(k))} onAdd=${onExtra} />`}`}</div>`;
}

/** A skill from another grade, for one child. */
function Extra({ list, onAdd }) {
  const [at, setAt] = useState("");
  const options = list.flatMap((k) => k.grades.map((g) => [`${k.id}:${g}`, `Grade ${g}: ${k.name}`])).sort((a, b) => a[1].localeCompare(b[1]));
  if (!options.length) return null;
  return html`<div class="extra"><h4>Add a skill from another grade</h4><div class="row"><select aria-label="Skill from another grade" value=${at} onChange=${(e) => setAt(e.currentTarget.value)}><option value="">Pick a skill</option>
    ${options.map(([v, t]) => html`<option key=${v} value=${v}>${t}</option>`)}</select><${Button} icon="plus" disabled=${!at} onClick=${() => { const [id, g] = at.split(":"); setAt(""); return onAdd(id, +g); }}>Add</${Button}></div></div>`;
}

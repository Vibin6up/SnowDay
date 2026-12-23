/* The one filter bar of all reports. Lists open in place, are read before they are used (Done), and Escape leaves them as they were. */
import { useEffect, useLayoutEffect, useRef, useState } from "../vendor/hooks.js";
import { Button, Icon, html, plural } from "../ui.js";
import { Pick, useId } from "../windows.js";
import { NO_FILTERS, PRESETS, filtered, plusDays, range, turn } from "./address.js";
import { SUBJECT, span } from "./data.js";

/** A button with a panel. onLeave runs when it closes, but not after Escape. */
function Pop({ label, text, on, children, onOpen, onLeave }) {
  const [open, setOpen] = useState(false), box = useRef(), pop = useRef(), id = useId("pop"), leave = useRef();
  leave.current = onLeave;
  const close = (use, focus) => { setOpen(false); if (use && leave.current) leave.current(); if (focus) box.current.querySelector("button").focus(); };
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!box.current.contains(e.target)) close(true); };
    addEventListener("pointerdown", away, true);
    return () => removeEventListener("pointerdown", away, true);
  }, [open]);
  useLayoutEffect(() => {
    if (!open) return;
    const r = pop.current.getBoundingClientRect(), over = r.right - document.documentElement.clientWidth + 8;
    if (over > 0) pop.current.style.left = -Math.min(over, r.left - 8) + "px";
    const first = pop.current.querySelector("input:checked,input,select,button");
    if (first) first.focus({ preventScroll: true });
  }, [open]);
  return html`<div class="rp-pop" ref=${box} onKeyDown=${(e) => { if (e.key === "Escape" && open) { e.preventDefault(); e.stopPropagation(); close(false, true); } }}
      onFocusOut=${(e) => { const to = e.relatedTarget; if (open && to && !box.current.contains(to) && !to.contains(box.current)) close(true); }}>
    <button type="button" class=${"rp-pick" + (on ? " on" : "")} aria-expanded=${String(open)} aria-controls=${open ? id : null} onClick=${() => { if (open) close(true); else { if (onOpen) onOpen(); setOpen(true); } }}>
      <small>${label}</small><span class="clip">${text}</span><${Icon} n="down" s="16" /></button>
    ${open && html`<div class="rp-panel" id=${id} ref=${pop} role="group" aria-label=${label}>${children((use = true) => close(use, true))}</div>`}</div>`;
}

function Dates({ a, options }) {
  const [from, to] = range(a, options.today), [own, setOwn] = useState([from, to]), [wrong, setWrong] = useState("");
  const show = (done) => {
    const [x, y] = own;
    if (!x || !y) return setWrong("Pick a first and a last day.");
    const [f, t] = x <= y ? [x, y] : [y, x];
    if (f > options.today) return setWrong("These days are still to come.");
    if (plusDays(f, 366) <= t) return setWrong("Pick a year at most.");
    done(); return turn({ days: "custom", from: f, to: t > options.today ? options.today : t });
  };
  const preset = PRESETS.find(([id]) => id === a.days);
  return html`<${Pop} label="Dates" text=${preset ? preset[1] : span(from, to)} onOpen=${() => { setOwn([from, to]); setWrong(""); }}>${(done) => html`
    <ul class="rp-days">${PRESETS.map(([id, word]) => html`<li key=${id}><button type="button" aria-pressed=${String(a.days === id)} onClick=${() => { done(); turn({ days: id, from: "", to: "" }); }}>${word}${a.days === id && html`<${Icon} n="check" s="16" />`}</button></li>`)}</ul>
    <div class="rp-own"><b>Your own dates</b><label>From <input type="date" value=${own[0]} max=${options.today} onInput=${(e) => setOwn([e.currentTarget.value, own[1]])} /></label>
      <label>To <input type="date" value=${own[1]} max=${options.today} onInput=${(e) => setOwn([own[0], e.currentTarget.value])} /></label>
      ${wrong && html`<p class="error" role="alert">${wrong}</p>`}<${Button} onClick=${() => show(done)}>Show these days</${Button}></div>`}</${Pop}>`;
}

/** Several of a list. groups: [title, [[id, word]]] */
function Several({ label, any, one, many, name, groups, value, find }) {
  const [pick, setPick] = useState(value), [words, setWords] = useState("");
  const all = groups.flatMap((g) => g[1]), chosen = all.filter(([id]) => value.includes(id)), seek = words.trim().toLowerCase();
  const text = !value.length ? any : chosen.length === 1 && value.length === 1 && one ? chosen[0][1] : plural(value.length, ...many);
  const flip = (id) => setPick(pick.includes(id) ? pick.filter((x) => x !== id) : [...pick, id]);
  const use = (list) => { if ([...list].sort().join() !== [...value].sort().join()) turn({ [name]: list }); };
  return html`<${Pop} label=${label} text=${text} on=${value.length > 0} onOpen=${() => { setPick(value); setWords(""); }} onLeave=${() => use(pick)}>${(done) => html`
    ${find && html`<input class="search" type="search" aria-label=${find} placeholder=${find} value=${words} onInput=${(e) => setWords(e.currentTarget.value)} />`}
    <div class="rp-list">${groups.map(([title, list]) => { const shown = list.filter(([, word]) => !seek || word.toLowerCase().includes(seek)); return shown.length > 0 && html`<fieldset key=${title || "all"}>${title && html`<legend>${title}</legend>`}
      ${shown.map(([id, word]) => html`<label class="tick" key=${id}><input type="checkbox" checked=${pick.includes(id)} disabled=${!pick.includes(id) && pick.length >= 60} onChange=${() => flip(id)} /><span>${word}</span></label>`)}</fieldset>`; })}</div>
    <div class="row spread"><button type="button" class="link" disabled=${!pick.length} onClick=${() => setPick([])}>Pick none</button><${Button} kind="main" onClick=${() => done()}>Done</${Button}></div>`}</${Pop}>`;
}

export function FilterBar({ a, options, safe }) {
  const skills = options.skills.filter((k) => !a.subject || k.subject === a.subject), strands = (subject) => { const by = new Map(); for (const k of skills) if (k.subject === subject) { const t = `${SUBJECT[subject]}: ${k.strand || "Other"}`; by.set(t, [...(by.get(t) || []), [k.code, k.name]]); } return [...by]; };
  const setSubject = (subject) => turn({ subject, skills: a.skills.filter((id) => { const k = options.skills.find((x) => x.code === id); return k && (!subject || k.subject === subject); }) });
  const one = a.view === "student";
  return html`<div class="rp-filters" role="group" aria-label="Filters"><${Dates} a=${a} options=${options} />
    <${Pick} cls="rp-subject" label="Subject" value=${a.subject} onPick=${setSubject} options=${[["", "All"], ["math", "Math"], ["ela", "ELA"]]} />
    <${Several} label="Skills" name="skills" any="All skills" one many=${["skill"]} find="Find a skill" value=${a.skills} groups=${[...strands("math"), ...strands("ela")]} />
    ${!safe && html`<${Several} label="Question level" name="levels" any="Any" many=${["level chosen", "levels chosen"]} value=${a.levels} groups=${[["", options.levels.map((l) => [l.level_name, l.level_name === "K" ? "Level K (before grade 1)" : `Level ${l.level_name}`])]]} />`}
    <label class=${"rp-pick rp-native" + (a.game ? " on" : "")}><small>Game</small><select value=${a.game} onChange=${(e) => turn({ game: e.currentTarget.value })}><option value="">All games</option>${options.games.map((g) => html`<option key=${g.game} value=${g.game}>${g.name}</option>`)}</select></label>
    ${!safe && !one && html`<${Several} label="Students" name="students" any="Everyone" one many=${["student"]} find="Find a student" value=${a.students} groups=${[["", options.students.map((s) => [s.id, s.name])]]} />`}
    ${filtered(a, safe) && html`<${Button} kind="quiet" icon="x" cls="rp-clear" onClick=${() => turn(NO_FILTERS)}>Clear filters</${Button}>`}</div>`;
}

/** The filters in words, for the top of a printed page. Which question levels: only on a page about one student, or when they are shown. */
export function inWords(a, options, { safe, levels }) {
  const name = (list, key, id) => (list.find((x) => x[key] === id) || {}).name || id, out = [];
  if (a.subject) out.push(`Subject: ${SUBJECT[a.subject]}`);
  if (a.skills.length) out.push(`Skills: ${a.skills.map((id) => name(options.skills, "code", id)).join(", ")}`);
  if (a.game) out.push(`Game: ${name(options.games, "game", a.game)}`);
  if (!safe && a.levels.length) out.push(levels ? `Question level: ${a.levels.join(", ")}` : plural(a.levels.length, "question level") + " chosen");
  if (!safe && a.view !== "student" && a.students.length) out.push(`Students: ${a.students.map((id) => name(options.students, "id", id)).join(", ")}`);
  return out.join(" · ") || "Everything: no filters";
}

/* The mastery map: students down, skills across. On a projector the same question is answered without students: how many stand where. */
import { useMemo, useRef } from "../vendor/hooks.js";
import { go } from "../state.js";
import { Button, Icon, html, plural } from "../ui.js";
import { Pick } from "../windows.js";
import { query, turn, write } from "./address.js";
import { Ball, BandLegend, Some, Trend, useNote } from "./charts.js";
import { BANDS, Frame, SUBJECT, TRENDS, bandWord, codeOf, short, useReport } from "./data.js";
import { About, Nothing, TooFew } from "./index.js";
import { Withheld } from "./overview.js";

export function MapView(p) {
  const { a, safe } = p;
  if (a.game) return html`<section class="card empty"><${Icon} n="info" s="48" /><h2>Mastery is not kept for one game</h2><p>Students practise a skill in every game, so the map always looks at all of them.</p><${Button} kind="main" onClick=${() => turn({ game: "" })}>Show all games</${Button}></section>`;
  return safe ? html`<${SafeMap} ...${p} />` : html`<${StudentMap} ...${p} />`;
}

// A group without its number stands after the big ones: its place in the list must not tell the number either.
const rough = (n) => (n === null ? 1 : n);
function SafeMap({ a, o, clear }) {
  const of = useReport(a.cid, "skills" + query(a, o.today, { safe: true }));
  return html`<${Frame} of=${of} tall=${600} clear=${clear}>${(d) => { const rows = d.rows.filter((r) => Object.values(r.bands).some((n) => n !== 0)).sort((x, y) => rough(y.bands.help) - rough(x.bands.help) || rough(y.bands.getting) - rough(x.bands.getting));
    if (!rows.length) return d.few ? html`<${TooFew} o=${o} why=${d.few_why} />` : html`<${Nothing} a=${a} o=${o} safe />`;
    return html`<${About} a=${a} o=${o} data=${d} /><section class="card rp-card"><h2>How well the class knows each skill</h2><p class="small">The number of students in each group.</p><${Some} />
      <table class="rp-table rp-safemap"><thead><tr><th scope="col">Skill</th>${BANDS.map(([id, word]) => html`<th scope="col" key=${id}><${Ball} band=${id} /> ${word}</th>`)}</tr></thead>
        <tbody>${rows.map((r) => html`<tr key=${r.skill}><th scope="row">${r.name}<small>${SUBJECT[r.subject]}</small></th>${BANDS.map(([id]) => html`<td key=${id} class=${r.bands[id] !== 0 ? "b-" + id + (r.bands[id] === null ? " some" : "") : ""}>${r.bands[id] === null ? "some" : r.bands[id] || html`<span class="soft">0</span>`}</td>`)}</tr>`)}</tbody></table>
      ${d.withheld > 0 && html`<${Withheld} n=${d.withheld} />`}</section>`; }}</${Frame}>`;
}

/** A student can know one skill at two question levels. The map shows the one worked on last; the note tells of the other. */
function newest(cells) { return [...cells].sort((x, y) => (y.last_day || "").localeCompare(x.last_day || "") || y.answers - x.answers); }
const rank = (c) => (!c ? 1000 : c.score === null ? 500 : c.score);

function StudentMap({ a, o, levels, clear }) {
  const of = useReport(a.cid, "matrix" + query(a, o.today, { more: { limit: 100 } }));
  return html`<${Frame} of=${of} tall=${700} clear=${clear}>${(d) => html`<${Grid} a=${a} o=${o} d=${d} levels=${levels} />`}</${Frame}>`;
}
function Grid({ a, o, d, levels }) {
  const note = useNote(), box = useRef();
  const { rows, skills } = useMemo(() => {
    const list = d.rows.map((r) => { const by = {}; for (const c of r.cells) (by[c.skill] = by[c.skill] || []).push(c); for (const k in by) by[k] = newest(by[k]); return { ...r, by, help: Object.values(by).filter((c) => c[0].band === "help").length }; });
    // Skills that only a few students have met stand behind the others of their subject.
    const met = (s) => list.filter((r) => r.by[s.skill]).length, most = Math.max(...d.skills.map(met), 1), late = (s) => (met(s) * 5 < most ? 1 : 0);
    d.skills = [...d.skills].sort((x, y) => late(x) - late(y));
    return { rows: list, skills: [...d.skills.filter((s) => s.subject === "math"), ...d.skills.filter((s) => s.subject !== "math")] };
  }, [d]);
  const by = a.sort === "help" ? "help" : (skills.find((s) => codeOf(o, s.skill) === a.sort) || { skill: "" }).skill;
  const sorted = !by ? rows : [...rows].sort((x, y) => (by === "help" ? y.help - x.help : rank(x.by[by] && x.by[by][0]) - rank(y.by[by] && y.by[by][0])) || x.name.localeCompare(y.name));
  if (!skills.length) return html`<${Nothing} a=${a} o=${o} />`;
  const math = skills.filter((s) => s.subject === "math").length;
  const cellAt = (e) => { const td = e.target.closest && e.target.closest("td[data-r]"); return td && { td, r: sorted[+td.dataset.r], s: skills[+td.dataset.c] }; };
  const tell = (e) => { const at = cellAt(e); if (!at) { note.hide(); return; }
    const cells = at.r.by[at.s.skill];
    note.show(at.td, html`<b>${at.r.name}</b><p>${at.s.name}</p>${!cells ? html`<p>Never practised</p>` : cells.map((c, i) => html`<div key=${i} class="rp-note-part">${cells.length > 1 && html`<p><b>${levels ? `Level ${c.level || "K"}` : i ? "At another question level" : "At the newest question level"}</b></p>`}
      <p><${Ball} band=${c.band} /> <b>${bandWord[c.band]}${c.score === null ? "" : `, ${c.score}`}</b></p><p>${plural(c.answers, "answer")} on ${plural(c.days, "day")}${c.last_day ? `, last on ${short(c.last_day)}` : ""}</p><p>In these dates: ${c.questions ? `${c.right_first} of ${c.questions} right first try` : "no questions"}</p><p>Trend: ${TRENDS[c.trend]}</p></div>`)}`); };
  const open = (e) => { const at = cellAt(e); if (at && at.r.by[at.s.skill]) go(write({ ...a, view: "student", sid: at.r.id, sort: "", skills: [codeOf(o, at.s.skill)] }).slice(1)); };
  // One stop for Tab; the arrow keys walk from cell to cell.
  const keys = (e) => {
    const at = cellAt(e); if (!at) return;
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(e); return; }
    if (e.key === "Escape") { note.hide(); return; }
    const step = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0], Home: [0, -99], End: [0, 99] }[e.key]; if (!step) return;
    e.preventDefault();
    const r = Math.max(0, Math.min(sorted.length - 1, +at.td.dataset.r + step[0])), c = Math.max(0, Math.min(skills.length - 1, +at.td.dataset.c + step[1])), next = box.current.querySelector(`td[data-r="${r}"][data-c="${c}"]`);
    at.td.tabIndex = -1; next.tabIndex = 0; next.focus();
  };
  const say = (r, s) => { const c = (r.by[s.skill] || [])[0]; return `${r.name}, ${s.name}: ${c ? `${bandWord[c.band]}${c.score === null ? "" : `, ${c.score}`}` : "never practised"}`; };
  return html`<${About} a=${a} o=${o} data=${d} /><section class="card rp-card"><div class="rp-title"><div><h2>Mastery map</h2><p class="small">How well each student knows each skill on ${short(d.range.to)}. The number is the share of right first tries; newer answers count more. Pick a box to see the student's work on that skill.</p></div>
        <${Pick} label="Sort the students" value=${by === "help" || !by ? by : null} onPick=${(sort) => turn({ sort }, true)} options=${[["", "A to Z"], ["help", "Needs help first"]]} /></div>
      <${BandLegend} none />
      <div class="rp-scroll rp-mapbox" ref=${box} onScroll=${note.hide}><table class="rp-map" aria-label="Mastery map" onPointerOver=${tell} onPointerLeave=${note.hide} onFocusIn=${tell} onFocusOut=${note.hide} onClick=${open} onKeyDown=${keys}>
        <thead><tr class="subj"><th class="stick" rowspan="2" scope="col">Student</th>${math > 0 && html`<th colspan=${math} scope="colgroup"><span>Math</span></th>`}${math < skills.length && html`<th colspan=${skills.length - math} scope="colgroup" class="ela"><span>ELA</span></th>`}</tr>
          <tr>${skills.map((s, i) => html`<th scope="col" key=${s.skill} class=${"sk" + (i === math && math ? " ela" : "")} aria-sort=${by === s.skill ? "ascending" : null}><button type="button" title=${`${s.name}: sort by this skill`} aria-label=${`${s.name}: sort, weakest first`} onClick=${() => turn({ sort: by === s.skill ? "" : codeOf(o, s.skill) }, true)}><span>${s.name}</span></button></th>`)}</tr></thead>
        <tbody>${sorted.map((r, y) => html`<tr key=${r.id}><th scope="row" class="stick"><a href=${write({ ...a, view: "student", sid: r.id, sort: "" })}>${r.name}</a></th>${skills.map((s, x) => { const c = (r.by[s.skill] || [])[0];
          return html`<td key=${s.skill} data-r=${y} data-c=${x} tabindex=${x || y ? -1 : 0} class=${(c ? "b-" + c.band : "none") + (x === math && math ? " ela" : "")} aria-label=${say(r, s)}>${c ? html`<${Ball} band=${c.band} s="13" />${c.score === null ? "" : c.score}${levels && html`<small>L${c.level || "K"}</small>`}` : "·"}</td>`; })}</tr>`)}</tbody>
        <tfoot><tr><th class="stick" scope="row">Need help</th>${skills.map((s, i) => { const n = rows.filter((r) => r.by[s.skill] && r.by[s.skill][0].band === "help").length; return html`<td key=${s.skill} class=${i === math && math ? "ela" : ""}>${n || html`<span class="soft">0</span>`}</td>`; })}</tr></tfoot></table></div>
      ${d.next !== null && html`<p class="note">This map shows 100 students. Pick students in the filter bar to see the others.</p>`}${note.node}</section>`;
}

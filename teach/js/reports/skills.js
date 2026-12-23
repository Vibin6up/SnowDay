/* Skills: how each one goes for the class, and right answers beside all questions for each skill on each day. */
import { useEffect, useRef, useState } from "../vendor/hooks.js";
import { Button, html } from "../ui.js";
import { Pick } from "../windows.js";
import { query, turn, write } from "./address.js";
import { BandBar, BandLegend, Legend, MiniStack, Some, RateBar, Trend } from "./charts.js";
import { Frame, SUBJECT, addUp, codeOf, keyOf, levelNotes, num, slotWords, stepsOf, useReport } from "./data.js";
import { About, Nothing, TooFew } from "./index.js";
import { Withheld } from "./overview.js";

const few = (r) => (r.first_try === null ? 1 : 0);
export const worstFirst = (rows) => [...rows].sort((x, y) => few(x) - few(y) || x.first_try - y.first_try || y.questions - x.questions);
const SORTS = { "": worstFirst, most: (rows) => [...rows].sort((x, y) => y.questions - x.questions), name: (rows) => [...rows].sort((x, y) => x.name.localeCompare(y.name)) };

/** all: every row, so a skill at two question levels is marked even when only one of the two is shown. */
export function SkillTable({ a, o, rows, all, levels }) {
  const notes = new Map(levelNotes(all, levels).map((n, i) => [all[i], n])), known = rows.some((r) => r.bands);
  return html`<table class="rp-table rp-skills"><thead><tr><th scope="col">Skill</th><th scope="col">Right first try</th><th scope="col" class="n">Right of all</th>${known && html`<th scope="col">Trend</th><th scope="col">Students by mastery</th>`}</tr></thead>
    <tbody>${rows.map((r) => html`<tr key=${r.skill + (r.level ?? "")}><th scope="row"><a href=${write({ ...a, view: "skills", skills: [codeOf(o, r.skill)] })}>${r.name}</a><small>${[SUBJECT[r.subject], notes.get(r)].filter(Boolean).join(" · ")}</small></th>
      <td class="bar"><${RateBar} row=${r} /></td><td class="n">${num(r.right_first)} of ${num(r.questions)}</td>
      ${known && html`<td class="t">${r.trend ? html`<${Trend} t=${r.trend} />` : r.trends ? html`<span class="small">${ups(r.trends)}</span>` : "–"}</td><td class="m"><${BandBar} bands=${r.bands} /></td>`}</tr>`)}</tbody></table>`;
}
const many = (t, k) => t[k] !== 0 && `${t[k] === null ? "some" : t[k]} ${k}`;
const ups = (t) => [many(t, "improving"), many(t, "slipping"), many(t, "steady")].filter(Boolean).join(", ") || "Not enough yet";

export function SkillsView({ a, o, safe, levels, clear }) {
  const q = query(a, o.today, { safe }), of = useReport(a.cid, "skills" + q), days = useReport(a.cid, "daily" + query(a, o.today, { safe, more: { by: "skill" } })), sort = SORTS[a.sort] ? a.sort : "";
  return html`<${Frame} of=${of} tall=${700} clear=${clear}>${(d) => { const rows = SORTS[sort](d.rows.filter((r) => r.questions));
    return html`<${About} a=${a} o=${o} data=${d} />${!rows.length ? d.few ? html`<${TooFew} o=${o} why=${d.few_why} />` : html`<${Nothing} a=${a} o=${o} safe=${safe} />` : html`
      <section class="card rp-card"><div class="rp-title"><div><h2>Right answers by skill, day by day</h2><p class="small">In each box: right on the first try / all questions. An empty box means no questions.</p></div></div>
        <${Frame} of=${days} tall=${420} clear=${clear}>${(e) => html`<${DayGrid} days=${e.days} rows=${[...e.rows].sort((x, y) => y.total.questions - x.total.questions).map((r) => ({ key: r.skill, name: r.name, note: SUBJECT[r.subject], total: r.total, cells: r.cells.map((c) => [e.days[c[0]], ...c.slice(1)]) }))} />${e.withheld_days > 0 && html`<p class="small">Boxes with too few students are left empty; the total may count more.</p>`}`}</${Frame}></section>
      <section class="card rp-card"><div class="rp-title"><div><h2>How each skill goes</h2><p class="small">Mastery is the share of right first tries, where newer answers count more.</p></div>
          <${Pick} label="Sort the skills" value=${sort} onPick=${(v) => turn({ sort: v }, true)} options=${[["", "Needs help first"], ["most", "Most questions"], ["name", "A to Z"]]} /></div>
        ${rows[0].bands && html`<${BandLegend} />`}${safe && html`<${Some} />`}<${SkillTable} a=${a} o=${o} rows=${rows} all=${d.rows} levels=${levels} />${d.withheld > 0 && html`<${Withheld} n=${d.withheld} />`}</section>`}`; }}</${Frame}>`;
}

/** Skills down, days across, the total first. rows: { key, name, note, total, cells: [day, questions, right first, right second, wrong] } */
export function DayGrid({ rows, days, few: fewRows = 14 }) {
  const most = stepsOf(days[0] || "2026-01-01", days[days.length - 1] || "2026-01-01", 126), wide = most !== "day" ? most : days.length > 31 ? "week" : "day";
  const [all, setAll] = useState(false), [own, setOwn] = useState(""), box = useRef(), step = own || wide;
  const keys = [...new Set(days.map((d) => keyOf(d, step)))].sort(), shown = all ? rows : rows.slice(0, fewRows);
  useEffect(() => { box.current.scrollLeft = 1e6; }, [keys.join()]);          // the newest days are on the right
  return html`<div class="row spread"><${Legend} />${days.length > 5 && html`<${Pick} label="Columns" value=${step} onPick=${setOwn} options=${[["day", "Days"], ["week", "Weeks"], ...(most === "month" ? [["month", "Months"]] : [])]} />`}</div><div class="rp-scroll" ref=${box} tabindex="0" role="region" aria-label="Right answers by skill and day"><table class="rp-table rp-grid"><thead><tr><th scope="col" class="stick">Skill</th><th scope="col" class="all">Total</th>${keys.map((k) => html`<th scope="col" key=${k}><abbr title=${slotWords(k, step).long}>${step === "week" && html`<small>Week of</small>`}${slotWords(k, step).label}</abbr></th>`)}</tr></thead>
      <tbody>${shown.map((r) => { const by = addUp(r.cells, step); return html`<tr key=${r.key}><th scope="row" class="stick">${r.name}<small>${r.note}</small></th>
        <td class="all"><${Cell} c=${{ q: r.total.questions, f: r.total.right_first, s: r.total.right_second || 0 }} /></td>${keys.map((k) => html`<td key=${k}>${by.get(k) && by.get(k).q > 0 && html`<${Cell} c=${by.get(k)} />`}</td>`)}</tr>`; })}</tbody></table></div>
    ${rows.length > fewRows && html`<p class="row center rp-more"><${Button} onClick=${() => setAll(!all)}>${all ? "Show fewer skills" : `Show all ${rows.length} skills`}</${Button}></p>`}`;
}
const Cell = ({ c }) => (c.q ? html`<span class="rp-cell"><b>${num(c.f)}</b>/${num(c.q)}<${MiniStack} ...${c} /></span>` : null);

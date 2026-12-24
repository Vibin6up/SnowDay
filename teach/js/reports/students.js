/* Every student in one list, each with a way to their own report. */
import { html, plural } from "../ui.js";
import { Pick } from "../windows.js";
import { query, turn, write } from "./address.js";
import { BandBar, BandLegend, RateBar, Trend } from "./charts.js";
import { Frame, num, short, useReport } from "./data.js";
import { About } from "./index.js";

const trouble = (r) => (r.bands ? r.bands.help * 100 + r.bands.getting : 0);
const SORTS = { "": () => 0, help: (x, y) => trouble(y) - trouble(x), most: (x, y) => y.questions - x.questions, least: (x, y) => x.questions - y.questions };

export function StudentsView({ a, o, levels, clear }) {
  const of = useReport(a.cid, "students" + query(a, o.today, { more: { limit: 100 } })), sort = SORTS[a.sort] ? a.sort : "";
  const Sub = (p) => (p ? html`<span class="rp-sub">${p.trend ? html`<${Trend} t=${p} />` : html`<span class="small">${p.right_first} of ${p.questions}</span>`}${levels && p.level_name !== null && html`<small>Level ${p.level_name}</small>`}</span>` : html`<span class="soft">–</span>`);
  return html`<${Frame} of=${of} tall=${700} clear=${clear}>${(d) => html`<${About} a=${a} o=${o} data=${d} />${!d.rows.length ? html`<section class="card empty"><h2>No students yet</h2><p>Students show here once they have joined the class.</p></section>` : html`<section class="card rp-card">
    <div class="rp-title"><div><h2>${plural(d.rows.length, "student")}</h2><p class="small">Pick a name for the student's own report.</p></div><${Pick} label="Sort the students" value=${sort} onPick=${(s) => turn({ sort: s }, true)} options=${[["", "A to Z"], ["help", "Needs help first"], ["most", "Most questions"], ["least", "Fewest questions"]]} /></div>
    ${d.rows[0].bands && html`<${BandLegend} />`}
    <table class="rp-table rp-students"><thead><tr><th scope="col">Student</th><th scope="col" class="n">Questions</th><th scope="col">Right first try</th><th scope="col" class="n">Days active</th><th scope="col" class="n">Last day</th><th scope="col">Math trend</th><th scope="col">ELA trend</th><th scope="col">Skills by mastery</th></tr></thead>
      <tbody>${[...d.rows].sort(SORTS[sort]).map((r) => html`<tr key=${r.id}><th scope="row"><a href=${write({ ...a, view: "student", sid: r.id, sort: "" })}>${r.name}</a></th><td class="n" data-l="Questions">${num(r.questions)}</td><td class="bar"><${RateBar} row=${r} /></td><td class="n" data-l="Days active">${r.active_days}</td><td class="n" data-l="Last day">${r.last_day ? short(r.last_day) : "–"}</td>
        <td data-l="Math">${Sub(r.math)}</td><td data-l="ELA">${Sub(r.ela)}</td><td class="m"><${BandBar} bands=${r.bands} of="skill" /></td></tr>`)}</tbody></table>
    ${d.next !== null && html`<p class="note">This list shows 100 students. Pick students in the filter bar to see the others.</p>`}</section>`}`}</${Frame}>`;
}

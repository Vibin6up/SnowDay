/* The class at a glance: four numbers, the days, the skills that need a look, subjects, games and (behind a click) question levels. */
import { Button, Icon, html, plural } from "../ui.js";
import { Pick } from "../windows.js";
import { query, turn, write } from "./address.js";
import { Columns, Legend, RateBar, Some, Tile } from "./charts.js";
import { Frame, SUBJECT, addUp, firstTry, full, num, slotsOf, stepsOf, time, useReport } from "./data.js";
import { About, Nothing, TooFew } from "./index.js";
import { SkillTable, worstFirst } from "./skills.js";

export const than = (n, unit, before) => `${n ? num(Math.abs(n)) + (unit === "%" ? (Math.abs(n) === 1 ? " point " : " points ") : unit ? " " + unit + " " : " ") + (n > 0 ? "more" : "fewer") : "Same as"} ${n ? "than" : ""} ${before}`.replace(/ +/g, " ");
/** The tiles of a class and of a student begin alike. `time before` is null when it is not whole or empty. */
export function countTiles(d, days) {
  const t = d.totals, b = d.before && d.before.questions ? d.before : null, was = `the ${days === 1 ? "day" : days + " days"} before`, none = d.few_before ? "Too few students in the time before" : d.before ? "No questions in the time before" : "No earlier time to compare with";
  const change = (now, then, say, good) => b && now !== null && then !== null && then !== undefined ? { n: now - then, good, text: say(now - then) } : null;
  const min = (n) => (n ? `${time(Math.abs(n))} ${n > 0 ? "more" : "less"} than ${was}` : `Same as ${was}`);
  return { b, was, none, change, tiles: html`
    <${Tile} label="Questions answered" none=${none} change=${b && change(t.questions, b.questions, (n) => than(n, "", was), null)} sub=${`${num(t.right_first)} right first try, ${num(t.right_second)} on the second`}>${num(t.questions)}</${Tile}>
    <${Tile} label="Right first try" none=${b ? "Not enough answers to compare" : none} change=${change(t.first_try, b && b.first_try, (n) => (n ? `${Math.abs(n)} ${Math.abs(n) === 1 ? "point" : "points"} ${n > 0 ? "higher" : "lower"} than ${was}` : `Same as ${was}`), true)}
      sub=${t.first_try === null ? `${t.right_first} of ${t.questions} so far` : null}>${t.first_try === null ? html`<span class="rp-few">Not enough answers yet</span>` : t.first_try + "%"}</${Tile}>
    <${Tile} label="Time on questions" none=${none} change=${b && change(t.answer_s, b.answer_s, min, null)} sub=${d.play ? `${time(d.play.play_s)} in ${plural(num(d.play.games), "game")}` : null}>${time(t.answer_s)}</${Tile}>` };
}
export const daysIn = (r) => Math.round((Date.parse(r.to) - Date.parse(r.from)) / 864e5) + 1;

export function Overview({ a, o, safe, levels, showLevels, clear }) {
  const of = useReport(a.cid, "summary" + query(a, o.today, { safe })), q = query(a, o.today, { safe });
  return html`<${Frame} of=${of} tall=${900} clear=${clear}>${(d) => { if (d.few) return html`<${About} a=${a} o=${o} data=${d} /><${TooFew} o=${o} why=${d.few_why} />`;
    if (!d.totals.questions) return html`<${About} a=${a} o=${o} data=${d} /><${Nothing} a=${a} o=${o} safe=${safe} />`;
    const { b, was, none, change, tiles } = countTiles(d, daysIn(d.range));
    return html`<${About} a=${a} o=${o} data=${d} /><div class="rp-tiles">${tiles}<${Tile} label="Active students" none=${none} change=${b && change(d.students_active, b.students_active, (n) => than(n, "", was), true)} sub=${`on ${plural(d.days_active, "day")}`}>${d.students_active}<small> of ${d.students}</small></${Tile}></div>
      <${Days} a=${a} o=${o} safe=${safe} levels=${levels} clear=${clear} />
      <section class="card rp-card rp-quicklinks" aria-label="Next steps for this class">
        <div class="rp-title"><div><h2>Plan your next 2 minutes</h2><p class="small">Jump to grouped practice, individualized next steps, or family notes.</p></div></div>
        <div class="row">
          <a class="btn" href=${write({ ...a, view: "groups", sort: "" })}>Small groups</a>
          <a class="btn" href=${write({ ...a, view: "diff", sort: "" })}>Differentiation</a>
          <a class="btn" href=${write({ ...a, view: "digest", sort: "" })}>Family notes</a>
        </div>
      </section>
      <${Worst} a=${a} o=${o} q=${q} safe=${safe} levels=${levels} clear=${clear} />
      <div class="rp-two"><${Rates} title="By subject" rows=${d.by_subject.map((r) => ({ ...r, name: SUBJECT[r.subject] }))} />
        ${safe ? null : levels ? html`<${Rates} title="By question level" rows=${d.by_level.map((r) => ({ ...r, name: "Level " + r.level_name }))} students />`
          : html`<section class="card rp-card rp-asklevels"><h2>By question level</h2><p>Question levels are private. Open this only when no student can see your screen.</p><${Button} icon="lock" onClick=${showLevels}>Show question levels</${Button}></section>`}</div>
      <${Rates} title="By game" rows=${d.by_game} games=${d.by_game.some((g) => g.plays !== null)} students since=${gamesSince(d.range, d.by_game_from)} />`; }}</${Frame}>`;
}

/** "By game" of a part of the questions knows 90 days only. When that is less than the page is about, it says so. */
export const gamesSince = (range, from) => (from === null ? "With these filters games are known for 90 days only, and these dates are older." : from > range.from ? `With these filters games are known for 90 days only: this part begins on ${full(from)}, not on ${full(range.from)}.` : "");
/** Subjects, levels or games: a bar for each. */
export function Rates({ title, rows, games, students, since }) {
  const sorted = title === "By game" ? [...rows].sort((x, y) => y.questions - x.questions) : rows;
  return html`<section class="card rp-card"><h2>${title}</h2>${since && html`<p class="small rp-since"><${Icon} n="info" s="16" /> ${since}</p>`}${rows.length ? html`<table class="rp-table rp-rates"><thead><tr><th scope="col">${title.slice(3).replace(/^./, (c) => c.toUpperCase())}</th><th scope="col">Right first try</th><th scope="col" class="n">Right of all</th>${students && html`<th scope="col" class="n">Students</th>`}${games && html`<th scope="col" class="n">Games played</th><th scope="col" class="n">Time</th>`}</tr></thead>
    <tbody>${sorted.map((r) => html`<tr key=${r.name}><th scope="row">${r.name}</th><td class="bar"><${RateBar} row=${r} /></td><td class="n">${num(r.right_first)} of ${num(r.questions)}</td>${students && html`<td class="n">${r.students}</td>`}${games && html`<td class="n">${r.plays === null ? "–" : num(r.plays)}</td><td class="n">${r.play_s === null ? "–" : time(r.play_s)}</td>`}</tr>`)}</tbody></table>` : html`<p class="soft">Nothing here in these dates.</p>`}</section>`;
}

const SPLITS = [["", "All together"], ["subject", "By subject"], ["game", "By game"]];
/** Right answers beside all questions, day by day. */
function Days({ a, o, safe, levels, clear }) {
  const splits = levels ? [...SPLITS, ["level", "By level"]] : SPLITS, by = splits.some(([id]) => id === a.split) ? a.split : "";
  const of = useReport(a.cid, "daily" + query(a, o.today, { safe, more: { by: by || "all" } }));
  return html`<section class="card rp-card"><div class="rp-title"><div><h2>Questions each day</h2><p class="small">The full height is every question. The dark part was right on the first try.</p></div>
      <${Pick} label="Show the days" value=${by} options=${splits} onPick=${(split) => turn({ split }, true)} /></div>
    <${Frame} of=${of} tall=${330} clear=${clear}>${(d) => {
      const step = stepsOf(d.range.from, d.range.to, 45), rows = d.rows.map((r) => ({ name: r.name || SUBJECT[r.subject] || (r.level_name ? "Level " + r.level_name : "All questions"), total: r.total, slots: slotsOf(d.range.from, d.range.to, step), sums: addUp(r.cells.map((c) => [d.days[c[0]], ...c.slice(1)]), step) }));
      for (const r of rows) for (const s of r.slots) s.sum = r.sums.get(s.key) || null;
      const words = step === "day" ? "" : `Each column is one ${step}.`, top = Math.max(1, ...rows.flatMap((r) => r.slots.map((s) => (s.sum ? s.sum.q : 0))));
      if (!rows.length) return html`<p class="soft">${d.few ? "Too few students to show this on the board." : "No questions in these dates."}</p>`;
      const notes = html`${by === "game" && d.range.from > d.range.asked_from && html`<p class="small rp-since"><${Icon} n="info" s="16" /> ${gamesSince({ from: d.range.asked_from }, d.range.from)}</p>`}${d.withheld_days > 0 && html`<p class="small rp-withheld"><${Icon} n="info" s="16" />${by ? "Days" : plural(d.withheld_days, "day")} with too few students ${!by && d.withheld_days === 1 ? "is" : "are"} left out here.</p>`}`;
      if (d.by === "all") return html`${words && html`<p class="small">${words}</p>`}${notes}<${Columns} name="Questions each day" slots=${rows[0].slots} />`;
      return html`${words && html`<p class="small">${words}</p>`}${notes}<${Legend} known=${rows[0].total.right_second !== undefined} /><div class="rp-many">${rows.map((r) => html`<div key=${r.name}><h3>${r.name} <small>${plural(num(r.total.questions), "question")}, ${firstTry(r.total)} right first try</small></h3><${Columns} small name=${r.name} slots=${r.slots} top=${top} high=${170} legend=${false} /></div>`)}</div>`;
    }}</${Frame}></section>`;
}

function Worst({ a, o, q, safe, levels, clear }) {
  const of = useReport(a.cid, "skills" + q);
  return html`<section class="card rp-card"><div class="rp-title"><div><h2>Skills to look at first</h2><p class="small">The fewest right first tries at the top.</p></div><a class="btn" href=${write({ ...a, view: "skills" })}>All skills by day</a></div>
    <${Frame} of=${of} tall=${330} clear=${clear}>${(d) => html`<${SkillTable} a=${a} o=${o} rows=${worstFirst(d.rows).slice(0, 7)} all=${d.rows} levels=${levels} />${safe && html`<${Some} />`}${d.withheld > 0 && html`<${Withheld} n=${d.withheld} />`}`}</${Frame}></section>`;
}
export const Withheld = ({ n }) => html`<p class="small rp-withheld"><${Icon} n="info" s="16" />${plural(n, "skill")} ${n === 1 ? "is" : "are"} left out here: too few students to show on the board.</p>`;

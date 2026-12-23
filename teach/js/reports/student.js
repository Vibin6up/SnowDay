/* One student: what they did, how it changes, each skill over time, and the single questions. For the teacher's own screen, so
   question levels stand here. */
import { useEffect, useState } from "../vendor/hooks.js";
import { api, go, sayError } from "../state.js";
import { Button, Icon, html, plural } from "../ui.js";
import { query, turn, write } from "./address.js";
import { Band, Columns, RateBar, Tile, Trend } from "./charts.js";
import { Frame, SUBJECT, addUp, bandWord, num, short, slotsOf, stepsOf, useReport } from "./data.js";
import { About, Nothing } from "./index.js";
import { Rates, countTiles, daysIn, gamesSince } from "./overview.js";
import { DayGrid } from "./skills.js";

export function StudentView({ a, o, room, clear }) {
  const q = query(a, o.today, { one: true }), of = useReport(a.cid, `students/${encodeURIComponent(a.sid)}${q}`), known = o.students.some((s) => s.id === a.sid);
  return html`<div class="rp-who"><a class="btn quiet" href=${write({ ...a, view: "students" })}><${Icon} n="undo" />All students</a>
      <label><span class="sr">Student</span><select value=${known ? a.sid : ""} onChange=${(e) => go(write({ ...a, sid: e.currentTarget.value }).slice(1))}>${!known && html`<option value="">Pick a student</option>`}${o.students.map((s) => html`<option key=${s.id} value=${s.id}>${s.name}</option>`)}</select></label>
      <p class="small"><${Icon} n="lock" s="15" /> Private: this page shows question levels. Close it before projecting.</p></div>
    <${Frame} of=${of} tall=${1000} clear=${clear}>${(d) => html`<${Profile} a=${a} o=${o} d=${d} clear=${clear} />
      <${Answers} key=${q} cid=${a.cid} sid=${a.sid} q=${q} o=${o} tz=${room.tz} />`}</${Frame}>`;
}

const words = (list) => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`);
function Profile({ a, o, d }) {
  const t = d.totals, name = d.student.name;
  const levels = html`<div class="rp-levels">${d.subjects.filter((s) => s.levels.length || s.level !== null).map((s) => html`<section class="card rp-level" key=${s.subject}><h2>${SUBJECT[s.subject]}</h2><p class="rp-level-n">Question level <b>${s.level_name}</b></p>${s.trend && html`<${Trend} t=${s} />`}
      ${s.levels.length > 1 && html`<ul class="small">${s.levels.map((l) => html`<li key=${l.level}>Level ${l.level_name}: ${short(l.first_day)} to ${short(l.last_day)}, ${l.right_first} of ${l.questions} right first try</li>`)}</ul>`}</section>`)}</div>`;
  if (!t.questions && !d.skills.length) return html`<${About} a=${a} o=${o} data=${d} /><${Nothing} a=${a} o=${o} />`;
  const { tiles, b } = countTiles(d, daysIn(d.range)), up = d.skills.filter((s) => s.trend && s.trend.trend === "improving"), down = d.skills.filter((s) => s.trend && s.trend.trend === "slipping");
  const step = stepsOf(d.range.from, d.range.to, 45), slots = slotsOf(d.range.from, d.range.to, step), sums = addUp(d.days.map((x) => [x.day, x.questions, x.right_first, x.right_second, x.wrong]), step);
  for (const s of slots) s.sum = sums.get(s.key) || null;
  const played = d.skills.filter((s) => s.questions), dayList = [...new Set(played.flatMap((s) => s.days.map((c) => c[0])))].sort();
  const list = (rows, none) => (rows.length ? html`<ul>${rows}</ul>` : html`<p class="soft">${none}</p>`);
  const change = b && t.first_try !== null && b.first_try !== null ? t.first_try - b.first_try : null;
  return html`<${About} a=${a} o=${o} data=${d} />
    <p class="rp-story"><b>${name}</b> answered ${plural(num(t.questions), "question")} on ${plural(d.days.filter((x) => x.questions).length, "day")}.${t.first_try !== null ? ` ${t.first_try}% were right on the first try${change === null ? "" : change ? `, ${Math.abs(change)} ${Math.abs(change) === 1 ? "point" : "points"} ${change > 0 ? "higher" : "lower"} than before` : ", the same as before"}.` : " That is not enough answers yet for a percentage."}${d.next_steps && d.next_steps.length ? ` Next: ${words(d.next_steps.map((s) => s.name))}.` : ""}</p>
    <div class="rp-tiles">${tiles}${d.play ? html`<${Tile} label="Coins earned" none="From games and questions" sub=${`${num(d.play.coins_spent)} spent${d.play.coins_given ? `, ${num(d.play.coins_given)} given by teachers` : ""}`}>${num(d.play.coins_earned)}</${Tile}>` : html`<${Tile} label="Days active" none="Days with 5 or more questions">${d.active_days}</${Tile}>`}</div>
    ${levels}
    <section class="card rp-card"><h2>Questions each ${step}</h2><p class="small">The full height is every question. The dark part was right on the first try.</p>${t.questions ? html`<${Columns} name=${`Questions of ${name} each ${step}`} slots=${slots} high=${200} />` : html`<p class="soft">No questions in these dates.</p>`}</section>
    <div class="rp-three"><section class="card rp-card"><h2>Skills to work on</h2>${list((d.next_steps || []).map((s) => html`<li key=${s.skill + s.level}><b>${s.name}</b><${Band} band=${s.band} /></li>`), a.game ? "Not known for one game." : "Nothing stands out now.")}</section>
      <section class="card rp-card"><h2>Getting better</h2>${list(up.slice(0, 4).map((s) => html`<li key=${s.skill + s.level}><b>${s.name}</b><${Trend} t=${s.trend} /></li>`), "A trend needs 20 answers to a skill in these dates. Try more days.")}${down.length > 0 && html`<h3>Slipping</h3>${list(down.slice(0, 3).map((s) => html`<li key=${s.skill + s.level}><b>${s.name}</b><${Trend} t=${s.trend} /></li>`))}`}</section>
      <section class="card rp-card"><h2>Strongest</h2>${list((d.strongest || []).map((s) => html`<li key=${s.skill + s.level}><b>${s.name}</b><${Band} band=${s.band} /></li>`), a.game ? "Not known for one game." : "Shows after some more questions.")}</section></div>
    ${played.length > 0 && html`<section class="card rp-card rp-gridcard"><h2>Right answers by skill, day by day</h2><p class="small">In each box: right on the first try / all questions.</p><${DayGrid} days=${dayList} few=${12} rows=${[...played].sort((x, y) => y.questions - x.questions).map((s) => ({ key: s.skill + s.level, name: s.name, note: `${SUBJECT[s.subject]} · level ${s.level_name}`, total: s, cells: s.days }))} /></section>`}
    <section class="card rp-card"><h2>Every skill</h2><p class="small">Mastery looks back up to 180 days, so a skill can stand here without questions in these dates.</p><table class="rp-table rp-skills rp-every"><thead><tr><th scope="col">Skill</th><th scope="col">Right first try</th><th scope="col" class="n">Right of all</th>${!a.game && html`<th scope="col">Mastery</th><th scope="col">Trend</th><th scope="col" class="n">Last practised</th>`}</tr></thead>
      <tbody>${d.skills.map((s) => html`<tr key=${s.skill + s.level}><th scope="row">${s.name}<small>${SUBJECT[s.subject]} · level ${s.level_name}${s.standard_code ? ` · ${s.standard_code}` : ""}</small></th><td class="bar"><${RateBar} row=${s} /></td><td class="n">${s.questions ? `${s.right_first} of ${s.questions}` : "–"}</td>
        ${!a.game && html`<td class="m">${s.mastery && bandWord[s.mastery.band] ? html`<${Band} band=${s.mastery.band} />${s.mastery.score !== null && html` <b>${s.mastery.score}</b>`}` : "–"}</td><td class="t"><${Trend} t=${s.trend} /></td><td class="n">${s.mastery && s.mastery.last_day ? short(s.mastery.last_day) : "–"}</td>`}</tr>`)}</tbody></table></section>
    ${d.games.length > 0 && html`<div class="rp-notpaper"><${Rates} title="By game" rows=${d.games} games=${d.games.some((g) => g.plays !== null)} since=${gamesSince(d.range, d.games_from)} /></div>`}`;
}

const RESULT = { right_first: ["check", "Right first try"], right_second: ["fresh", "Right second try"], wrong: ["x", "Wrong"], no_answer: ["dots", "No answer"] };
const PAGE = 20;
/** The single questions, newest first, twenty at a time. */
function Answers({ cid, sid, q, o, tz }) {
  const [s, setS] = useState({ list: [], next: "", error: null, busy: false });
  const more = async (from, list) => {
    setS((x) => ({ ...x, busy: true, error: null }));
    try { const r = await api.more((call) => call("GET", `/teacher/classes/${encodeURIComponent(cid)}/reports/students/${encodeURIComponent(sid)}/answers${q}&limit=${PAGE}${from ? "&after=" + from : ""}`)); setS({ list: [...list, ...r.answers], next: r.next, error: null, busy: false }); }
    catch (error) { setS((x) => ({ ...x, error, busy: false })); }
  };
  useEffect(() => { more("", []); }, []);
  const when = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: tz });
  return html`<section class="card rp-card rp-answers"><h2>Recent questions</h2><p class="small">Newest first. Single questions are kept for 90 days, back to ${short(o.answers_from)}.</p>
    ${s.list.length > 0 && html`<ol>${s.list.map((x) => { const [icon, word] = RESULT[x.result]; return html`<li key=${x.at + x.skill + x.question} class=${x.result}><p class="rp-when">${short(x.day)}, ${when.format(new Date(x.at))}<small>${x.game_name || ""}</small></p>
        <div class="rp-q"><p><b>${x.question || "The words of this question were not kept."}</b></p>${x.choices && html`<p class="small">Choices: ${x.choices.join(" · ")}</p>`}<p class="small">${x.name} · level ${x.level_name}${x.whiteboard ? " · used the workspace" : ""}${x.hints ? " · with a hint" : ""}${x.answer_s !== null ? ` · ${x.answer_s} s` : ""}</p></div>
        <div class="rp-a"><p class=${"rp-res " + x.result}><${Icon} n=${icon} s="16" />${word}</p>${x.picked !== null && html`<p>Answered <b>${x.picked}</b>${x.second_picked !== null ? html`, then <b>${x.second_picked}</b>` : ""}</p>`}${x.right_answer !== null && x.result !== "right_first" && html`<p>Right answer: <b>${x.right_answer}</b></p>`}
          ${x.rushed ? html`<p class="small">Rushed: too fast to count</p>` : !x.counts && x.result !== "no_answer" && html`<p class="small">Practice: not in the totals</p>`}</div></li>`; })}</ol>`}
    ${s.error ? html`<p class="note">${sayError(s.error)} <button type="button" class="link" onClick=${() => more(s.next, s.list)}>Try again</button></p>` : !s.list.length && !s.busy && s.next === null && html`<p class="soft">No single questions in these dates.</p>`}
    ${(s.next || s.busy) && html`<p class="row center rp-more"><${Button} busy=${s.busy} onClick=${() => more(s.next, s.list)}>Show older questions</${Button}></p>`}</section>`;
}

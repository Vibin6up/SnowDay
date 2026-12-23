/* Getting reports and saying what is in them. Numbers come from the server as they are shown: a page never works out a percentage. */
import { useEffect, useRef, useState } from "../vendor/hooks.js";
import { api, sayError, waitWords } from "../state.js";
import { ApiError } from "../backend.js";
import { Button, Icon, html } from "../ui.js";
import { plusDays } from "./address.js";

// ---------- asking ----------
const kept = new Map(), FRESH = 60000;               // in memory, and only while the reports are open
export const forget = () => kept.clear();
function ask(path) {
  const old = kept.get(path);
  if (old && Date.now() - old.at < FRESH) return old.work;
  const one = { at: Date.now(), data: null, work: null };
  one.work = api.more((call) => call("GET", path)).then((data) => { one.data = data; return data; }, (e) => { kept.delete(path); throw e; });
  kept.set(path, one);
  return one.work;
}
/** One report. While the next one is on its way the last one stays (busy), so nothing jumps. path null: nothing to ask yet. */
export function useReport(cid, what) {
  const path = what && `/teacher/classes/${encodeURIComponent(cid)}/reports/${what}`;
  const [, redraw] = useState(0), me = useRef({ data: null, path: "", error: null }).current;
  const ready = path && kept.get(path);
  if (ready && ready.data && me.path !== path && Date.now() - ready.at < FRESH) { me.data = ready.data; me.path = path; me.error = null; }
  const [again, setAgain] = useState(0);
  useEffect(() => {
    if (!path || me.path === path && !me.error) return undefined;
    let on = true;
    const done = (part) => { if (on) { Object.assign(me, { error: null }, part, { path }); redraw((n) => n + 1); } };
    const t = setTimeout(() => ask(path).then((data) => done({ data }), (error) => done({ error })), me.data ? 250 : 0);     // a teacher still choosing filters asks once
    return () => { on = false; clearTimeout(t); };
  }, [path, again]);
  const busy = !!path && me.path !== path;
  return { data: me.data, busy, error: busy ? null : me.error, retry: () => { me.path = ""; me.error = null; setAgain(again + 1); } };
}

const CALM = {
  forbidden: ["This is not open to you", "Only the teachers of a class see its reports."],
  not_found: ["We could not find that", "This class or student is not in your list."],
  not_in_class: ["Not in this class now", "Reports show the students who are in the class today. This student has left it."],
  class_archived: ["This class is archived", "Bring the class back from “My classes” to see its reports."]
};
/** A report that did not come, said calmly. After "too many" it asks again by itself. */
export function Calm({ error, retry, clear }) {
  const slow = error.status === 429, wait = error.retryAfter || 60;
  useEffect(() => { if (!slow) return undefined; const t = setTimeout(retry, wait * 1000); return () => clearTimeout(t); }, [error]);
  const [title, text] = slow ? ["One moment, please", `That was a lot of reports in a short time. This one comes back by itself in ${waitWords(wait)}.`]
    : CALM[error.code] || (error.status === 422 ? ["These filters do not fit", `${sayError(error)} A bookmark can be older than the class list.`]
    : error.status === 403 ? CALM.forbidden : error.status === 404 ? CALM.not_found : [error.status === 0 ? "No connection" : "This report did not load", sayError(error)]);
  return html`<section class="card rp-calm" role="status"><${Icon} n=${slow ? "flake" : "info"} s="40" /><h2>${title}</h2><p>${text}</p><div class="row center">
    ${error.status === 422 && clear ? html`<${Button} kind="main" onClick=${clear}>Clear filters</${Button}>` : ![403, 404, 409, 429].includes(error.status) && html`<${Button} kind="main" icon="fresh" onClick=${retry}>Try again</${Button}>`}</div></section>`;
}

/** The place of a report: grey shapes of the right height at first, later the old numbers, paler, until the new ones are here. */
export function Frame({ of, tall = 300, clear, children }) {
  if (of.error) return html`<${Calm} error=${of.error} retry=${of.retry} clear=${clear} />`;
  if (!of.data) return html`<div class="rp-ghost" role="status" style=${{ minHeight: tall + "px" }}><span class="sr">Getting the numbers…</span></div>`;
  return html`<div class=${"rp-frame" + (of.busy ? " busy" : "")} aria-busy=${of.busy ? "true" : null}>${children(of.data)}</div>`;
}

/** Saves one of the server's files. Not a plain link: a refusal would then leave the page or save an error as a file. */
export async function saveFile(cid, query, again = true) {
  const r = await fetch(`/api/v1/teacher/classes/${encodeURIComponent(cid)}/reports/export.csv${query}`, { credentials: "same-origin", cache: "no-store" })
    .catch(() => { throw new ApiError(0, { code: "offline", message: "Snow Day cannot be reached. Check the internet and try again." }); });
  if (r.status === 401 && again) { await api.checkWho(); return saveFile(cid, query, false); }
  if (!r.ok) { const b = await r.json().catch(() => null); throw new ApiError(r.status, (b && b.error) || { code: "server_error", message: "The file could not be made. Try again in a moment." }); }
  const name = (/filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") || "") || [])[1] || "snow-day-report.csv";
  const url = URL.createObjectURL(await r.blob()), a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return name;
}

// ---------- days ----------
const at = (day) => new Date(day + "T00:00:00Z"), words = (o) => { const f = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...o }); return (day) => f.format(at(day)); };
export const short = words({ month: "short", day: "numeric" }), full = words({ month: "short", day: "numeric", year: "numeric" }), long = words({ weekday: "long", month: "long", day: "numeric" });
const month = words({ month: "short" }), monthLong = words({ month: "long", year: "numeric" });
export const span = (from, to) => (from === to ? full(from) : from.slice(0, 4) === to.slice(0, 4) ? `${short(from)} to ${full(to)}` : `${full(from)} to ${full(to)}`);
const monday = (day) => plusDays(day, -((at(day).getUTCDay() + 6) % 7));

/** Puts days together when there are too many to read: weeks, then months. most: how many fit. */
export function stepsOf(from, to, most) {
  const n = (at(to) - at(from)) / 864e5 + 1;
  return n <= most ? "day" : n / 7 <= most ? "week" : "month";
}
export const keyOf = (day, step) => (step === "day" ? day : step === "week" ? monday(day) : day.slice(0, 7) + "-01");
export function slotWords(key, step) {
  if (step === "month") return { label: month(key), long: monthLong(key) };
  return step === "week" ? { label: short(key), long: `Week of ${long(key)}` } : { label: short(key), long: long(key) };
}
/** Every step from the first day to the last, those without play too: a gap stays a gap. */
export function slotsOf(from, to, step) {
  const out = [];
  for (let d = from; d <= to; d = plusDays(d, 1)) { const k = keyOf(d, step); if (!out.length || out[out.length - 1].key !== k) out.push({ key: k, ...slotWords(k, step), sum: null }); }
  return out;
}
/** Counts by step. cells: [day, questions, right first, right second, wrong] with the day itself. The last two are null when they are not known. */
export function addUp(cells, step) {
  const by = new Map();
  for (const [day, q, f, s, w] of cells) { const k = keyOf(day, step), o = by.get(k) || { q: 0, f: 0, s: 0, w: 0 }; by.set(k, { q: o.q + q, f: o.f + f, s: s === null ? null : o.s + s, w: w === null ? null : o.w + w }); }
  return by;
}

// ---------- words ----------
export const num = (n) => n.toLocaleString("en-US");
export function time(s) {
  if (s < 60) return s ? "under 1 min" : "0 min";
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : `${num(Math.floor(m / 60))} h${m % 60 ? ` ${m % 60} min` : ""}`;
}
export const SUBJECT = { math: "Math", ela: "ELA" };
export const BANDS = [["help", "Needs help"], ["getting", "Getting there"], ["ontrack", "On track"], ["mastered", "Mastered"], ["not_enough", "Not enough answers yet"]];
export const bandWord = Object.fromEntries(BANDS);
export const TRENDS = { improving: "Improving", steady: "Steady", slipping: "Slipping", not_enough: "Not enough answers yet" };
/** First try in words: the percentage from the server, or the counts when it gives none. */
export const firstTry = (r) => (r.first_try !== null ? `${r.first_try}%` : r.questions ? `${r.right_first} of ${r.questions}` : "–");
/** The code of a skill for the address; what is no skill of the list stays as it is. */
export const codeOf = (o, id) => { const k = id && o && o.skills.find((x) => x.skill === id); return k ? k.code : id; };
/** Marks the skills that stand in a list twice, once for each question level. Which level is said only when `levels` is on. */
export function levelNotes(rows, levels) {
  const n = new Map(), seen = new Map();
  for (const r of rows) n.set(r.skill, (n.get(r.skill) || 0) + 1);
  return rows.map((r) => {
    if (levels && r.level_name) return `Level ${r.level_name}${r.standard_code ? ` · ${r.standard_code}` : ""}`;
    if (n.get(r.skill) < 2 || r.level === undefined) return "";
    seen.set(r.skill, (seen.get(r.skill) || 0) + 1);
    return `${seen.get(r.skill)} of ${n.get(r.skill)} question levels`;
  });
}

/* The reports of one class: which view, the filter bar, printing and files. Fetched when "Reports" is opened for the first time. */
import { useEffect, useMemo, useState } from "../vendor/hooks.js";
import { S, api, didIt, oops, showNames, toast, useS } from "../state.js";
import { isSample } from "../backend.js";
import { Button, Icon, Menu, html, lazy } from "../ui.js";
import { filtered, range, query, turn, useAddress, write, NO_FILTERS } from "./address.js";
import { Frame, codeOf, forget, full, saveFile, short, span, useReport } from "./data.js";
import { FilterBar, inWords } from "./filters.js";

const VIEWS = { class: ["Class overview", lazy(() => import("./overview.js").then((m) => m.Overview))], skills: ["Skills by day", lazy(() => import("./skills.js").then((m) => m.SkillsView))],
  map: ["Mastery map", lazy(() => import("./map.js").then((m) => m.MapView))], students: ["Students", lazy(() => import("./students.js").then((m) => m.StudentsView))],
  groups: ["Small groups", lazy(() => import("./groups.js").then((m) => m.GroupsView))], diff: ["Differentiation", lazy(() => import("./differentiation.js").then((m) => m.DifferentiationView))],
  digest: ["Family notes", lazy(() => import("./digest.js").then((m) => m.DigestTab))], student: ["Student report", lazy(() => import("./student.js").then((m) => m.StudentView))] };
const TABS = ["class", "skills", "map", "students", "groups", "diff", "digest"];

/** Builds the inverse PATCH body for one child or class settings snapshot so 1-tap changes have Undo. */
function inverseBody(prev, body) {
  const out = {};
  if (body.skills) {
    out.skills = {};
    for (const k of Object.keys(body.skills)) out.skills[k] = (prev.skills && prev.skills[k]) || "auto";
  }
  if (body.extra) {
    out.extra = {};
    for (const k of Object.keys(body.extra)) out.extra[k] = (prev.extra && prev.extra[k]) != null ? prev.extra[k] : null;
  }
  if (body.set) {
    out.set = {};
    for (const k of Object.keys(body.set)) out.set[k] = (prev.settings && prev.settings[k]) ? prev.settings[k].value : null;
  }
  return out;
}

async function applyToStudents(cid, studentIds, body, said) {
  const ids = [...new Set((studentIds || []).filter(Boolean))];
  if (!ids.length) return false;
  const before = await Promise.all(ids.map((sid) => api.child(cid, sid)));
  await Promise.all(ids.map((sid) => api.changeChild(cid, sid, body)));
  didIt(said, async () => {
    await Promise.all(ids.map((sid, i) => api.changeChild(cid, sid, inverseBody(before[i], body))));
  });
  return true;
}

async function applyToClass(cid, body, said) {
  const before = await api.classSettings(cid);
  await api.setAll(cid, body);
  didIt(said, async () => { await api.setAll(cid, inverseBody(before, body)); });
  return true;
}
const FILES = [["class_skills", "Skills of the class"], ["class_days", "Days of the class"], ["students", "Every student"], ["student_skills", "Every student by skill"], ["student_days", "Every student by day"]];

/* What the projector view takes out of the address: picked students, question levels, whose report was open. It comes back with the names. */
let aside = null;

let looks = null;
export const ready = () => (looks || (looks = new Promise((ok, no) => {
  const l = Object.assign(document.createElement("link"), { rel: "stylesheet", href: "css/reports.css", onload: ok, onerror: () => { looks = null; l.remove(); no(new Error("css")); } });
  document.head.append(l);
}))).then(() => Reports);

export function Reports(p) {
  return isSample ? html`<section class="card empty"><h2>No reports in the sample</h2><p>Sign in with a class of your own to see its reports.</p></section>` : html`<${Real} ...${p} />`;
}
function Real({ room }) {
  const s = useS(), asked = useAddress(), [levels, setLevels] = useState(false), options = useReport(asked.cid, "options"), o = options.data;
  useEffect(() => () => { forget(); if (!S.me || !/^#\/c\/[^/]+\/reports/.test(location.hash)) aside = null; }, []);
  const safe = s.hide || asked.big, rest = safe && !!(asked.students.length || asked.levels.length || asked.view === "student");
  // A skill stands in the address by its code: an id begins with its question level (D73). Older bookmarks may still have ids.
  const a = useMemo(() => ({ ...asked, skills: asked.skills.map((k) => codeOf(o, k)), sort: codeOf(o, asked.sort), ...(rest ? { students: [], levels: [], ...(asked.view === "student" ? { view: "students", sid: "" } : {}) } : {}) }), [asked, o, rest]);
  useEffect(() => {
    if (rest) aside = { cid: a.cid, students: asked.students, levels: asked.levels, sid: asked.sid };
    if (write(a) !== write(asked)) { turn(a, true); return; }
    if (safe || !aside) return;
    const was = aside; aside = null;
    if (was.cid === a.cid) turn({ students: was.students, levels: was.levels, ...(was.sid && a.view === "students" ? { view: "student", sid: was.sid } : {}) }, true);
  });
  const put = aside && aside.cid === a.cid ? aside : rest ? asked : null, one = a.view === "student", clear = () => turn(NO_FILTERS), [, View] = VIEWS[a.view];
  const who = one && o && (o.students.find((x) => x.id === a.sid) || {}).name;
  const save = async (kind) => {
    const more = { kind };
    if (one) more.students = a.sid;
    try { await saveFile(a.cid, query(a, o.today, { safe, one, more })); toast("The file is saved. It holds student records: keep it where only you can open it."); } catch (e) { oops(e); }
  };
  const canEdit = room && room.my_role !== "viewer" && room.status === "active";
  const onSetFocus = canEdit ? async (g, scope = "students") => {
    const body = { skills: { [g.skill]: "focus" } };
    try {
      if (scope === "class") return await applyToClass(a.cid, body, `Set ${g.name} as Focus for the whole class.`);
      const ids = Array.isArray(g.students) ? g.students.map((x) => x.id) : [];
      if (!ids.length) return false;
      return await applyToStudents(a.cid, ids, body, `Set ${g.name} as Focus for ${ids.length} ${ids.length === 1 ? "student" : "students"}.`);
    } catch (e) { oops(e); return false; }
  } : undefined;
  const onDiffAction = canEdit ? async (payload) => {
    if (!payload || !payload.body) return false;
    try {
      if (payload.scope === "child" || payload.scope === "students") {
        const ids = payload.studentIds && payload.studentIds.length ? payload.studentIds : (payload.studentId ? [payload.studentId] : []);
        if (!ids.length) return false;
        return await applyToStudents(a.cid, ids, payload.body, `${payload.label} applied to ${ids.length} ${ids.length === 1 ? "student" : "students"}.`);
      }
      return false; // never silently apply a differentiation action to the whole class
    } catch (e) { oops(e); return false; }
  } : undefined;
  const files = FILES.filter(([id]) => (safe ? /^class/.test(id) : one ? /^student_/.test(id) : true));
  const closed = safe && a.view === "students";
  return html`<section class=${"reports" + (safe ? " safe" : "") + " v-" + a.view} aria-label="Reports">
    ${o && !closed && html`<header class="rp-paper"><h1>${one ? who || "Student report" : room.name}</h1><p><b>${VIEWS[a.view][0]}</b>${one ? ` · ${room.name}` : ""} · ${span(...range(a, o.today))}</p><p>${inWords(a, o, { safe, levels: one || levels })}</p><p>Snow Day · printed ${full(o.today)}${safe ? "" : " · student records, for school use only"}</p></header>`}
    <div class="rp-head"><nav class="rp-views" aria-label="Reports">${TABS.map((v) => html`<a key=${v} href=${write({ ...a, view: v, sort: "" })} aria-current=${a.view === v || one && v === "students" ? "page" : null}>${VIEWS[v][0]}</a>`)}</nav>
      <span class="grow"></span>
      ${!one && !safe && html`<${Button} kind="quiet" icon="lock" aria-pressed=${String(levels)} cls=${levels ? "on" : ""} onClick=${() => setLevels(!levels)}>${levels ? "Hide levels" : "Question levels"}</${Button}>`}
      ${(!one || a.big) && html`<${Button} kind="quiet" icon=${safe ? "eyeoff" : "big"} aria-pressed=${String(safe)} cls=${safe ? "on" : ""} disabled=${s.hide} title=${s.hide ? "On, because names are hidden" : "No names and no question levels"} onClick=${() => { setLevels(false); turn({ big: !a.big }); }}>Projector view</${Button}>`}
      ${o && !closed && html`<${Menu} label="Download a file" icon="down" text="Download" items=${files.map(([id, word]) => ({ label: one ? (id === "student_days" ? "This student by day" : "This student by skill") : word, icon: "down", run: () => save(id) }))} /><${Button} kind="quiet" onClick=${() => print()}><svg class="i" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 8V3h10v5M7 17H3.5V8h17v9H17M7 14h10v7H7z" /></svg>Print</${Button}>`}</div>
    ${closed ? html`<section class="card empty"><${Icon} n="eyeoff" s="48" /><h2>For your own screen only</h2><p>${put && put.sid ? "This report is about one student" : "This list names every student"}, so it stays closed while ${s.hide ? "names are hidden" : "the projector view is on"}.</p>
        <${Button} kind="main" onClick=${async () => { if (a.big) turn({ big: false }, true); if (S.hide) await showNames(); }}>${s.hide ? "Show names" : "Turn projector view off"}</${Button}></section>`
      : html`<${Frame} of=${options} tall=${520}>${() => html`<${FilterBar} a=${a} options=${o} safe=${safe} />
        ${safe && html`<p class="rp-safe"><${Icon} n="eyeoff" s="18" />Safe to project: no names, no question levels, and no line or total of fewer than ${o.rules.few_students} students.${put && (put.students.length || put.levels.length) ? " The filters for students and question levels rest meanwhile." : ""}</p>`}
        <${View} key=${a.view + a.sid + safe} a=${a} o=${o} room=${room} safe=${safe} levels=${levels && !safe} showLevels=${() => setLevels(true)} clear=${clear} onSetFocus=${onSetFocus} onAction=${onDiffAction} />`}</${Frame}>`}</section>`;
}

/** What the numbers are about, in one line, with whatever is not whole about them. */
export function About({ a, o, data }) {
  const r = data.range, b = data.before, notes = [];
  if (r.asked_from < r.from) notes.push(`Answers by game are kept 90 days, so this begins on ${short(r.from)}.`);
  if (o.first_day && b && o.first_day > b.from && o.first_day <= b.to) notes.push(`The class began on ${short(o.first_day)}, so the time before is not whole.`);
  if (r.no_answer_from > r.from) notes.push(`Skipped questions are known from ${short(r.no_answer_from)} on.`);
  return html`<p class="rp-about"><b>${span(r.from, r.to)}</b>${b && b.questions > 0 ? ` compared with ${span(b.from, b.to)}` : ""}${notes.map((n) => html`<span key=${n}> · ${n}</span>`)}</p>`;
}
/** The projector view of something that only a few students did: no number at all, and why. */
const WHY = { skills: "choice of skills", subject: "choice of subject", game: "choice of game" };
export const TooFew = ({ o, why }) => html`<section class="card empty rp-few-card"><${Icon} n="people" s="48" /><h2>Too few students to show on the board</h2><p>${why ? `With this ${WHY[why]}, the numbers of fewer than ${o.rules.few_students} students could be worked out.` : `Fewer than ${o.rules.few_students} students answered these questions, so their numbers would point at them.`} Pick more days or another filter, or turn the projector view off on your own screen.</p></section>`;
/** Nothing in these dates: say so, and offer the way on. */
export function Nothing({ a, o, safe }) {
  if (!o.first_day) return html`<section class="card empty"><img src="img/village.svg" alt="" width="240" height="128" />${S.boot && S.boot.flags && S.boot.flags.answers_upload === false ? html`<h2>Reports are switched off</h2><p>They stay empty until the owner of Snow Day switches them on.</p>` : html`<h2>No answers yet</h2><p>The first numbers show here as soon as students have answered questions in the game.</p>`}</section>`;
  return html`<section class="card empty"><${Icon} n="flake" s="48" /><h2>No questions in these dates</h2><p>${filtered(a, safe) ? "Nothing fits all of the filters. Try fewer, or more days." : "Nobody answered questions on these days."}</p><div class="row center">
    ${a.days !== "90" && html`<${Button} kind="main" onClick=${() => turn({ days: "90", from: "", to: "" })}>Show the last 90 days</${Button}>`}${filtered(a, safe) && html`<${Button} onClick=${() => turn(NO_FILTERS)}>Clear filters</${Button}>`}</div></section>`;
}

/* The newer owner calls (RnD/plan/P-16-owner-server-contract.md). EVERY name this page expects from them stands in NAMES, and only
   here: a name that turns out different on the server is one word to change. */
import "./owner-api.js";
import { desk } from "./owner-office.js";

export const NAMES = {
  // GET /owner/summary
  summary: { path: "/owner/summary", students: "people.students", teachers: "people.teachers", parents: "people.parents", today: "signed_in_today.students", classes: "classes.active", day: "school_day" },
  // GET /owner/teacher-codes/refused
  refused: { path: "/owner/teacher-codes/refused", list: "refused", at: "at", why: "reason", id: "account.id", name: "account.display_name", ends: "code.ends_with" },
  // GET /owner/auto-joined
  joined: { path: "/owner/auto-joined", list: "accounts", next: "next", after: "after", id: "id", name: "display_name", email: "email", at: "joined_at", status: "status", role: "role", ending: "ending" },
  // GET and PUT /owner/flags; allowed.<name> is a list of words or { min, max, step }
  flags: { list: "flags", allowed: "allowed", others: "others", min: "min", max: "max", step: "step" },
  // /owner/domain-rules
  ending: { rule: "rule", id: "id", ending: "domain", who: "outcome", part: "local_pattern", note: "note", confirm: "confirm", wins: "wins", school: "school", schoolId: "school.id", schoolName: "school.name", students: "accounts.students", pictures: "accounts.picture_students", teachers: "accounts.teachers", waiting: "accounts.waiting" },
  who: { student: "student", staff_approved: "teacher", staff: "asked", blocked: "blocked" },     // the server's word: ours
  // 409: the questions that may be answered with a yes, and the two that never may
  ask: { reasons: "reasons", inUse: "ending_in_use", letIn: "confirm_staff_ending", overlap: "rules_overlap", rules: "rules", says: "says_student",
    own: "counts.owner", teacher: "counts.teachers", parent: "counts.parents", waiting: "counts.waiting", denied: "counts.denied", student: "counts.students", pictures: "counts.picture_students" },
  never: { both: "ending_is_both", twice: "rule_exists" },
  // teachers who waited already, in the reply to a saved ending and at /owner/domain-rules/{id}/waiting-teachers
  waited: { list: "waiting_teachers", more: "more", id: "id", name: "display_name", email: "email", at: "asked_at", send: "accounts", approved: "approved", skipped: "skipped", gone: "not_staff_ending" }
};
const N = NAMES, NUMBERS = "\\d+";
const at = (o, path) => path.split(".").reduce((x, k) => (x === null || x === undefined ? undefined : x[k]), o);

// ---------- looking ----------
export async function summary() {
  const r = await desk.raw("GET", N.summary.path);
  return Object.fromEntries(["students", "teachers", "parents", "today", "classes", "day"].map((k) => [k, at(r, N.summary[k])]));
}
export async function refusedCodes() {
  const n = N.refused;
  return at(await desk.raw("GET", n.path), n.list).map((x) => ({ at: at(x, n.at), why: at(x, n.why), id: at(x, n.id), name: at(x, n.name), ends: at(x, n.ends) }));
}
export async function joinedAlone(after) {
  const n = N.joined, r = await desk.raw("GET", n.path + (after ? `?${n.after}=${encodeURIComponent(after)}` : ""));
  return { next: at(r, n.next) || null, people: at(r, n.list).map((x) => ({ id: at(x, n.id), display_name: at(x, n.name), email: at(x, n.email), at: at(x, n.at), status: at(x, n.status), role: at(x, n.role), ending: at(x, n.ending) })) };
}

// ---------- switches ----------
/** name -> { value, can, min, max, step }. on/off is true/false here. `can`: this server lets the page change it. */
export async function flags() { return readFlags(await desk.flags()); }
function readFlags(r) {
  const allowed = at(r, N.flags.allowed) || {}, others = Object.fromEntries(Object.entries(at(r, N.flags.others) || {}).map(([k, v]) => [k, { value: v === "on" ? true : v === "off" ? false : v, can: false }]));
  return Object.assign(others, Object.fromEntries(Object.entries(at(r, N.flags.list) || {}).map(([k, v]) => { const a = allowed[k]; return [k, { value: v === "on" ? true : v === "off" ? false : v, words: typeof v === "string", can: !!a || k === "student_signup",
    ...(a && !Array.isArray(a) ? { min: a[N.flags.min], max: a[N.flags.max], step: a[N.flags.step] || 1 } : {}) }]; })));
}
export const setFlag = async (name, flag, value) => readFlags(await desk.setFlags({ [name]: typeof value === "boolean" && flag.words ? (value ? "on" : "off") : value }));

// ---------- school email endings ----------
const show = (r) => { const n = N.ending, part = r[n.part], who = N.who[r[n.who]] || "other";
  return { id: r[n.id], ending: r[n.ending], who, numbers: part === NUMBERS, some: !!part, part, note: r[n.note] || "", wins: r[n.wins], here: who === "teacher" ? at(r, n.teachers) : (at(r, n.students) || 0) + (at(r, n.pictures) || 0), waiting: at(r, n.waiting) || 0, school: at(r, n.schoolId) || "", schoolName: at(r, n.schoolName) || "" }; };
export const endings = async () => (await desk.rules()).map(show);
const body = (x) => ({ [N.ending.ending]: x.ending, [N.ending.who]: Object.keys(N.who).find((k) => N.who[k] === x.who), ...(x.school ? { [N.ending.school]: x.school } : {}), ...(x.numbers || x.part ? { [N.ending.part]: x.numbers ? NUMBERS : x.part } : {}) });
const waited = (r) => ({ more: !!r[N.waited.more], people: (r[N.waited.list] || []).map((x) => ({ id: x[N.waited.id], display_name: x[N.waited.name], email: x[N.waited.email], at: x[N.waited.at], role: "teacher" })) });

/** The server's refusals as the page needs them: e.ask (a question with everything it asks), e.never, or e.field. It never speaks of rules or domains. */
function inWords(e) {
  const f = e.fields || {}, n = N.ask;
  if (at(f, n.reasons)) {
    const has = (k) => at(f, n.reasons).includes(n[k]);
    e.ask = { seen: JSON.stringify(f), inUse: has("inUse"), letIn: has("letIn"), overlap: has("overlap"), says: !!f[n.says], others: (f[n.rules] || []).map(show),
      ...Object.fromEntries(["own", "teacher", "parent", "waiting", "denied", "student", "pictures"].map((k) => [k, at(f, n[k]) || 0])) };
  } else if (e.code === N.never.both || e.code === N.never.twice) e.never = { other: show(f[n.rules][0]) };
  else if (e.code === "invalid") e.field = (f[N.ending.ending] || f[N.ending.part] || Object.values(f)[0] || "").replace(/domain/g, "ending");
  return e;
}
/** `seen`: the question the owner said yes to. The server is asked again first, and the yes only counts when it still asks the very same. */
async function send(method, path, what, seen) {
  const go = async (more) => { const r = await desk.raw(method, path, { ...what, ...more }); return { ...show(r[N.ending.rule]), waited: waited(r) }; };
  try { return await go(); }
  catch (e) {
    if (!inWords(e).ask || seen !== true && e.ask.seen !== seen) throw e;
    try { return await go({ [N.ending.confirm]: true }); } catch (again) { throw inWords(again); }
  }
}
export const addEnding = (x, seen) => send("POST", "/owner/domain-rules", { ...body(x), ...(x.note ? { [N.ending.note]: x.note } : {}) }, seen);
/** One step on the server: the old ending counts until the new one does. */
export const changeEnding = (id, x, seen) => send("PATCH", place(id), { [N.ending.part]: null, ...body(x) }, seen);

const place = (id, more = "") => `/owner/domain-rules/${encodeURIComponent(id)}${more}`;
export const whoWaited = async (id) => waited(await desk.raw("GET", place(id, "/waiting-teachers")));
export async function approveWaited(id, people) {
  const r = await desk.raw("POST", place(id, "/waiting-teachers/approve"), { [N.waited.send]: people });
  return { ...waited(r), approved: r[N.waited.approved].length, skipped: r[N.waited.skipped].length };
}
export const notLetIn = (e) => e.code === N.waited.gone;

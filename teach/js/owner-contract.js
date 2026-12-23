/* The newer owner calls (RnD/plan/P-16-owner-server-contract.md). EVERY name this page expects from them stands in NAMES, and only
   here: a name that turns out different on the server is one word to change. A call the server does not have yet gives null, and the
   screens leave that part out. */
import "./owner-api.js";
import { desk } from "./owner-office.js";

export const NAMES = {
  // GET /owner/summary
  summary: { path: "/owner/summary", students: "people.students", teachers: "people.teachers", parents: "people.parents", today: "signed_in_today.students", classes: "classes.active" },
  // GET /owner/teacher-codes/refused
  refused: { path: "/owner/teacher-codes/refused", list: "refused", at: "at", why: "reason", id: "account.id", name: "account.display_name", ends: "code.ends_with" },
  // GET /owner/auto-joined
  joined: { path: "/owner/auto-joined", list: "accounts", next: "next", after: "after", id: "id", name: "display_name", email: "email", at: "joined_at", status: "status", role: "role", ending: "ending" },
  // GET and PUT /owner/flags; allowed.<name> is a list of words or { min, max, step }
  flags: { list: "flags", allowed: "allowed", min: "min", max: "max", step: "step" },
  // /owner/domain-rules
  ending: { ending: "domain", who: "outcome", part: "local_pattern", note: "note", confirm: "confirm", students: "accounts.students", teachers: "accounts.teachers" },
  who: { student: "student", staff_approved: "teacher", staff: "asked", blocked: "blocked" },     // the server's word: ours
  // the two 409 that ask "are you sure?", with their numbers
  overlap: { adults: "ending_in_use", students: "students_use_ending", own: "fields.owner", teacher: "fields.teachers", parent: "fields.parents", waiting: "fields.waiting", denied: "fields.denied", student: "fields.students" }
};
const N = NAMES, NUMBERS = "\\d+";
const at = (o, path) => path.split(".").reduce((x, k) => (x === null || x === undefined ? undefined : x[k]), o);

const missing = new Set();
async function maybe(path, query = "") {
  if (missing.has(path)) return null;
  try { return await desk.raw("GET", path + query); }
  catch (e) { if (e.code !== "not_found") throw e; missing.add(path); return null; }
}

// ---------- looking ----------
export async function summary() {
  const r = await maybe(N.summary.path);
  return r && Object.fromEntries(["students", "teachers", "parents", "today", "classes"].map((k) => [k, at(r, N.summary[k])]));
}
export async function refusedCodes() {
  const r = await maybe(N.refused.path);
  return r && (at(r, N.refused.list) || []).map((x) => ({ at: at(x, N.refused.at), why: at(x, N.refused.why), id: at(x, N.refused.id), name: at(x, N.refused.name), ends: at(x, N.refused.ends) }));
}
export async function joinedAlone(after) {
  const n = N.joined, r = await maybe(n.path, after ? `?${n.after}=${encodeURIComponent(after)}` : "");
  return r && { next: at(r, n.next) || null, people: (at(r, n.list) || []).map((x) => ({ id: at(x, n.id), display_name: at(x, n.name), email: at(x, n.email), at: at(x, n.at), status: at(x, n.status), role: at(x, n.role), ending: at(x, n.ending) })) };
}

// ---------- switches ----------
/** name -> { value, can, min, max, step }. on/off is true/false here. `can`: this server lets the page change it. */
export async function flags() { return readFlags(await desk.flags()); }
function readFlags(r) {
  const allowed = at(r, N.flags.allowed) || {};
  return Object.fromEntries(Object.entries(at(r, N.flags.list) || {}).map(([k, v]) => { const a = allowed[k]; return [k, { value: v === "on" ? true : v === "off" ? false : v, words: typeof v === "string", can: !!a || k === "student_signup",
    ...(a && !Array.isArray(a) ? { min: a[N.flags.min], max: a[N.flags.max], step: a[N.flags.step] || 1 } : {}) }]; }));
}
export const setFlag = async (name, flag, value) => readFlags(await desk.setFlags({ [name]: typeof value === "boolean" && flag.words ? (value ? "on" : "off") : value }));

// ---------- school email endings ----------
const show = (r) => { const part = r[N.ending.part]; return { id: r.id, ending: r[N.ending.ending], who: N.who[r[N.ending.who]] || "other", numbers: part === NUMBERS, some: !!part, note: r[N.ending.note] || "", here: at(r, N.ending[N.who[r[N.ending.who]] === "teacher" ? "teachers" : "students"]), part }; };
export const endings = async () => (await desk.rules()).map(show);
const body = (x) => ({ [N.ending.ending]: x.ending, [N.ending.who]: Object.keys(N.who).find((k) => N.who[k] === x.who), ...(x.numbers || x.part ? { [N.ending.part]: x.numbers ? NUMBERS : x.part } : {}) });

/** Our words for the server's refusals: the page never speaks of rules or domains. */
function inWords(e) {
  const o = N.overlap;
  if (e.code === o.adults || e.code === o.students) e.overlap = Object.fromEntries(["own", "teacher", "parent", "waiting", "denied", "student"].map((k) => [k, at(e, o[k]) || 0]));
  else if (e.code === "rule_exists") e.message = "This ending is on your list already.";
  else if (e.fields) { const f = e.fields; e.field = (f[N.ending.ending] || (f[N.ending.who] ? "This is not available yet. Until then, send your teachers a code." : f[N.ending.part]) || "").replace(/domain/g, "ending"); }
  return e;
}
/** `sure`: the owner has seen that adults use this ending too. The server is asked first either way. */
async function send(method, path, what, sure) {
  try { return show((await desk.raw(method, path, what)).rule); }
  catch (e) {
    if (!sure || !inWords(e).overlap) throw inWords(e);
    try { return show((await desk.raw(method, path, { ...what, [N.ending.confirm]: true })).rule); } catch (again) { throw inWords(again); }
  }
}
export const addEnding = (x, sure) => send("POST", "/owner/domain-rules", { ...body(x), ...(x.note ? { [N.ending.note]: x.note } : {}) }, sure);
/** One step on the server: the old ending counts until the new one does. */
export const changeEnding = (id, x, sure) => send("PATCH", `/owner/domain-rules/${encodeURIComponent(id)}`, { [N.ending.part]: null, ...body(x) }, sure);

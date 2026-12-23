/* Back end of the guided tour (/teach/?tour=...): made-up classes that live in this page only.
   The page the tour runs in talks to nothing but this object. It hands on to the server the few calls of REAL, all about the
   adult who is signed in; every other call is answered here from memory, and one it does not know is refused. So nothing done
   in the tour can reach a real class, and leaving the page is what removes the sample. */
import { httpBackend } from "../js/backends/http.js";
import { S } from "../js/state.js";
import { LIST, SKILLS } from "./sample-settings.js";

const REAL = new Set(["GET /bootstrap", "GET /me", "GET /me/tour", "PUT /me/tour", "POST /auth/nonce", "POST /auth/google", "POST /auth/test", "POST /auth/role", "POST /auth/cancel", "POST /auth/logout"]);
/** Who takes the tour, as the server said: { parent, cards, waiting }. */
export const who = { parent: false, cards: false, waiting: false };

const day = (back) => new Date(Date.now() - back * 86400000).toISOString().slice(0, 10);
const PICTURES = ["snowman", "sled", "mitten", "star", "penguin", "fox", "owl", "fish", "cookie", "cocoa", "gift", "tree"];
const no = (status, code, message, fields) => ({ status, body: { error: { code, message, ...(fields ? { fields } : {}) } } });
const yes = (body, status = 200) => ({ status, body: structuredClone(body) });

// The codes hold letters that no real class code has (server/src/Classes/Codes.php), so they can never be somebody's class.
let rooms = [], made = 0, person = "";
const room = (id, name, grade, code, names, more = {}) => ({ id, name, grade, code, room_number: null, status: "active", join_mode: "open", login_mode: "google", pin_length: 3, max_students: 30, set: {}, rules: {}, ...more,
  kids: names.map((n, i) => ({ id: `${id}-${i + 1}`, name: n, status: "active", last: i % 5 === 4 ? null : day(i % 3), set: {}, rules: {}, extra: {} })) });
/** The sample as it was: at the start, and before each chapter. */
export function reset() {
  made = 0;
  if (who.parent) rooms = [room("sample", "Sample class at home", 3, "SAM-PLE", ["Acorn B.", "Birch B."])];
  else {
    rooms = [room("sample", "Sample class", 3, "SAM-PLE", ["Acorn B.", "Birch C.", "Comet A.", "Flurry D.", "Nutmeg E.", "Pebble F.", "Sparrow G.", "Tundra H."], { room_number: "12", login_mode: who.cards ? "both" : "google" }),
      room("sample2", "Second sample class", 4, "SAM-PL2", ["Badger J.", "Cricket K.", "Otter L."])];
    const [, birch, comet] = rooms[0].kids;
    birch.set = { readAloud: true, qCount: 3 }; comet.set = { untimed: true };
  }
}

const inClass = (r) => r.kids.filter((k) => k.status === "active");
const show = (r) => ({ id: r.id, name: r.name, grade: r.grade, room_number: r.room_number, status: r.status, my_role: "owner", code: r.status === "active" ? r.code : null, students: inClass(r).length, waiting: 0, school: null,
  join_mode: r.join_mode, domain_lock: "any", login_mode: r.login_mode, pin_length: r.pin_length, pictures_locked: 0, pictures_attention: 0, pictures_other_length: 0, max_students: r.max_students, max_students_cap: 40, tz: "UTC", restore_until: r.status === "active" ? null : day(-30) });
const own = (k) => Object.keys(k.set).length + Object.keys(k.rules).length + (Object.keys(k.extra).length ? 1 : 0);
const pupil = (r, k) => { const here = k.status === "active"; return { id: k.id, display_name: k.name, status: k.status, last_active_day: here ? k.last : null, appearance_grade: here ? valueOf(r, k, "appearance_grade") : null, own_settings: here ? own(k) : null }; };

// ---------- settings: the child's own, else the class's, else the site's ----------
const itemOf = (key) => LIST.find((i) => i.key === key);
const ofClass = (r, key) => r.set[key] ?? (/grade/.test(key) ? r.grade : itemOf(key).default);
const valueOf = (r, k, key) => (k && k.set[key]) ?? ofClass(r, key);
const skillsOf = (r, k) => SKILLS.map(({ codes, ...s }) => {
  const level = valueOf(r, k, "q_grade_" + s.subject), extra = (k && k.extra[s.id]) || null, mine = k && k.rules[s.id], open = String(level) in codes;
  return { ...s, grades: Object.keys(codes).map(Number), available: open, extra_grade: extra, standard_code: codes[open ? level : extra] ?? codes["0"] ?? null, rule: mine || r.rules[s.id] || "auto", from: mine ? "child" : r.rules[s.id] ? "class" : "site", over_limit: false };
});
const usable = (scope) => LIST.filter((i) => i.allowed && i.scope.includes(scope));
const classView = (r) => ({ settings: Object.fromEntries(usable("class").map((i) => [i.key, { value: ofClass(r, i.key), from: i.key in r.set ? "class" : "site" }])), skills: skillsOf(r), children_with_own: inClass(r).filter(own).map((k) => ({ id: k.id, own: own(k) })), list: LIST });
const childView = (r, k) => ({ student: k.id, settings: Object.fromEntries(usable("child").map((i) => [i.key, { value: valueOf(r, k, i.key), from: i.key in k.set ? "child" : "class", own: k.set[i.key] ?? null, class_value: ofClass(r, i.key) }])), skills: skillsOf(r, k) });
const put = (to, from = {}) => { for (const [key, v] of Object.entries(from)) if (v === null) delete to[key]; else to[key] = v; };

function setAll(r, { set = {}, skills = {}, clear_children: clear }) {
  put(r.set, set); put(r.rules, skills);
  for (const [id, rule] of Object.entries(r.rules)) if (rule === "auto") delete r.rules[id];
  const touched = inClass(r).filter((k) => Object.keys(set).some((x) => x in k.set) || Object.keys(skills).some((x) => x in k.rules));
  if (clear) for (const k of touched) { for (const x of Object.keys(set)) delete k.set[x]; for (const x of Object.keys(skills)) delete k.rules[x]; }
  return { ...classView(r), children: { changed: inClass(r).length - (clear ? 0 : touched.length), left_alone: clear ? 0 : touched.length, cleared: clear ? touched.length : 0, over_focus_limit: 0 } };
}

// ---------- picture cards ----------
const hasCards = (r) => who.cards && r.login_mode !== "google";
const card = (r, k) => { const n = r.kids.indexOf(k) + (k.turn || 0) * 5; return { id: k.id, display_name: k.name, pictures: Array.from({ length: r.pin_length }, (_, i) => PICTURES[(n * 7 + i * 5 + (n >> 2)) % 12]), locked: false }; };
const cardsOf = (r) => ({ code: r.code, cards: inClass(r).map((k) => card(r, k)) });
/** "Rivera, Maya" and "Maya Rivera" both become "Maya R." The real rules, with their filter, are the server's. */
function shortName(line) {
  const text = line.replace(/["\d]+[.)]?/g, " ").trim(), [last, first] = text.includes(",") ? text.split(",").map((x) => x.trim()) : ["", ""];
  const words = (first ? `${first} ${last}` : text).split(/\s+/).filter(Boolean);
  return words.length > 1 ? `${words[0]} ${words[words.length - 1][0].toUpperCase()}.`.slice(0, 24) : (words[0] || "").slice(0, 24);
}
function paste(r, { names, dry_run: dry }) {
  const list = names.split(/\r\n|\r|\n/).map((t, i) => ({ line: i + 1, text: t })).filter((x) => x.text.trim()), taken = new Set(inClass(r).map((k) => k.name));
  const out = list.map(({ line, text }) => {
    if (text.includes("@")) return { line, display_name: null, changed: false, problem: "Please leave out email addresses." };
    const plain = shortName(text); let name = plain;
    for (let i = 2; taken.has(name); i++) name = `${plain} ${i}`;
    taken.add(name);
    return plain ? { line, display_name: name, changed: name !== plain, problem: null } : { line, display_name: null, changed: false, problem: "There is no name on this line." };
  });
  const seats = r.max_students - inClass(r).length;
  if (dry) return yes({ dry_run: true, students: inClass(r).length, seats_left: seats, fits: out.length <= seats, names: out });
  if (out.some((x) => x.problem) || out.length > seats) return no(422, "invalid", "Some of that needs fixing.");
  const fresh = out.map((x) => ({ id: `new-${++made}`, name: x.display_name, status: "active", last: null, set: {}, rules: {}, extra: {} }));
  r.kids.push(...fresh);
  return yes({ students: fresh.map((k) => ({ id: k.id, display_name: k.name })), seats_left: seats - fresh.length }, 201);
}

// ---------- the calls ----------
const CALLS = [
  ["GET", "", (r) => yes({ ...show(r), turned_away: { wrong_school: 0, class_full: 0, in_school_class: 0 } })],
  ["PATCH", "", (r, k, b) => { if ("grade" in b) for (const g of ["appearance_grade", "q_grade_math", "q_grade_ela"]) delete r.set[g]; Object.assign(r, b); return yes(show(r)); }],
  ["POST", "/regenerate-code", (r) => { r.code = r.code === "SAM-PLE" ? "SAM-PLA" : "SAM-PLE"; return yes({ code: r.code }); }],
  ["POST", "/archive", (r) => { r.status = "archived"; return yes(show(r)); }],
  ["POST", "/restore", (r) => { r.status = "active"; return yes(show(r)); }],
  ["DELETE", "", (r) => { rooms = rooms.filter((x) => x !== r); return yes({ deleted: true, finished: true }, 202); }],
  ["GET", "/students", (r) => yes({ students: r.kids.map((k) => pupil(r, k)) })],
  ["PATCH", "/students/:k", (r, k, b) => { if ("display_name" in b) k.name = b.display_name; return yes({ student: pupil(r, k) }); }],
  ["POST", "/students/:k/admit", (r, k) => { k.status = "active"; return yes({ student: pupil(r, k) }); }],
  ["POST", "/students/:k/remove", (r, k) => { k.status = "removed"; return yes({ student: pupil(r, k) }); }],
  ["POST", "/students/:k/move", (r, k, b) => { const to = rooms.find((x) => x.id === b.to_class); if (!to) return no(404, "not_found", "That is not here."); r.kids = r.kids.filter((x) => x !== k); to.kids.push({ ...k, set: {}, rules: {}, extra: {} }); return yes({ student: pupil(to, k) }); }],
  ["GET", "/settings", (r) => yes(classView(r))],
  ["PATCH", "/settings", (r, k, b) => yes(setAll(r, b))],
  ["GET", "/students/:k/settings", (r, k) => yes(childView(r, k))],
  ["PATCH", "/students/:k/settings", (r, k, b) => { put(k.set, b.set); put(k.rules, b.skills); put(k.extra, b.extra); return yes(childView(r, k)); }],
  ["DELETE", "/students/:k/settings", (r, k) => { k.set = {}; k.rules = {}; k.extra = {}; return yes(childView(r, k)); }],
  ["GET", "/roster", (r) => yes({ picture_login: hasCards(r), allowed: who.cards, alert_at: null, students: hasCards(r) ? inClass(r).map((k) => ({ id: k.id, locked: false, wrong_tries: 0, last_wrong_at: null, attention: false })) : [], no_card: hasCards(r) ? [] : inClass(r).map((k) => k.id) })],
  ["POST", "/roster/paste", (r, k, b) => paste(r, b)],
  ["GET", "/roster/cards", (r) => yes(cardsOf(r))],
  ["POST", "/students/:k/roster/reset", (r, k) => { k.turn = (k.turn || 0) + 1; return yes({ code: r.code, card: card(r, k), linked: null }); }],
  ["POST", "/roster/reset-all", (r) => { for (const k of r.kids) k.turn = (k.turn || 0) + 1; return yes({ ...cardsOf(r), linked: [] }); }],
  ["POST", "/roster/give-all", (r) => yes({ ...cardsOf(r), made: [] })],
  // The made-up class is a school class, also in a parent's tour: classes at home are not open, and nobody real agrees for a made-up child.
  ["GET", "/agreements", () => yes({ needed: false, open: false, can_agree: false, can_add: false, version: 2, students: [], withdrawn: [] })],
  ["GET", "/google-links", (r) => yes({ picture_login: hasCards(r), students: inClass(r).map((k) => ({ id: k.id, display_name: k.name, google: r.login_mode !== "roster", pictures: hasCards(r), linked: null, request: null })) })],
  ["POST", "/roster/unlock-all", () => yes({ unlocked: 0 })]
].map(([method, path, work]) => ({ method, re: new RegExp(`^/teacher/classes/([\\w-]+)${path.replace(":k", "([\\w-]+)")}$`), work }));

function answer(method, path, body = {}) {
  const at = path.split("?")[0];
  if (at === "/teacher/classes") {
    if (method === "GET") return yes({ classes: rooms.map(show), may_create: true, limit: 10, used: rooms.filter((r) => r.status === "active").length });
    if (method === "POST") { const r = room(`made-${++made}`, body.name, body.grade, "SAM-PL" + (made + 2), [], { room_number: body.room_number || null }); rooms.push(r); return yes(show(r), 201); }
  }
  for (const c of CALLS) {
    const m = c.method === method && c.re.exec(at);
    if (!m) continue;
    const r = rooms.find((x) => x.id === m[1]), k = r && m[2] ? r.kids.find((x) => x.id === m[2]) : null;
    return !r || m[2] && !k ? no(404, "not_found", "That is not here.") : c.work(r, k, body);
  }
  return no(403, "sample", "The sample class cannot do that. Nothing was changed.");
}

export function tourBackend() {
  // Nothing chosen in here, such as "Hide names", is kept in the browser, and the made-up names are never hidden from the start.
  Storage.prototype.setItem = () => {};
  S.hide = false;
  const server = httpBackend();
  /** In here a waiting adult sees the classes too. What the server allows them does not change by it. */
  const meet = (me) => {
    const u = me && me.user;
    if (!u) return;
    if (u.role === "student") { location.replace(location.pathname); return; }
    who.parent = u.role === "parent"; who.waiting = u.role !== "owner" && u.approval !== "approved";
    if (who.waiting) u.approval = "approved";
    if (person !== u.id) { person = u.id; reset(); }        // /me is asked again now and then: the sample stays as it is
  };
  import("./engine.js").then((m) => m.begin());
  return {
    name: "tour",
    async send(q) {
      if (!REAL.has(`${q.method} ${q.path}`)) return answer(q.method, q.path, q.body);
      const r = await server.send(q);
      if (q.path === "/bootstrap" && r.body) who.cards = r.body.picture_login === true;
      if (r.status === 200 && r.body) meet(q.path === "/me" ? r.body : r.body.me);
      return r;
    }
  };
}

/* Back end: made-up answers inside the page, for looking at the screens without a server (/teach/?backend=sample), and proof that
   the back end can be swapped. Every name is invented. Nothing can be changed. The demo class (P-23) can grow from here. */
const yes = (key, label, group, on, scope = ["class", "child"], support = false) => ({ key, label, group, type: "yes_no", allowed: [true, false], default: on, scope, who: "teacher", support });
const one = (key, label, group, allowed, value, support = false) => ({ key, label, group, type: "one_of", allowed, default: value, scope: ["class", "child"], who: "teacher", support });
const LIST = [one("appearance_grade", "Grade Level", "questions", [1, 2, 3, 4, 5], 3), one("q_grade_math", "Math question level", "questions", [0, 1, 2, 3, 4, 5], 3),
  one("q_grade_ela", "ELA question level", "questions", [0, 1, 2, 3, 4, 5], 3), one("subject_mode", "Subjects", "questions", ["both", "math", "ela"], "both"),
  one("qCount", "Questions in a break", "questions", [3, 4, 5], 5), one("roamLimit", "Brain Boost", "play", [0, 120, 180, 300, 480], 180), yes("santa", "Santa visits", "play", true, ["class"]), yes("firstRunTutorial", "First-time tour", "play", true, ["class"]),
  yes("readAloud", "Read questions aloud", "reading", true), one("questionVoice", "Spoken questions", "reading", ["auto", "tap"], "auto"), yes("untimed", "More time", "support", false, ["class", "child"], true), yes("toolHundredsChart", "Hundreds chart", "tools", true)];
const skill = (id, subject, name, strand, code) => ({ id, subject, name, strand, grades: [3], available: true, extra_grade: null, standard_code: code, rule: "auto", from: "site", over_limit: false });
const SKILLS = [skill("m3_mult", "math", "Multiplication facts 0-10", "Computation & Algebraic Thinking", "3.CA.4"), skill("m3_area", "math", "Area", "Measurement", "3.M.5"), skill("e3_mainidea", "ela", "Main idea", "Reading Comprehension: Informational", "3.RC.9")];
const CLASS = { id: "sample", name: "Sample Room", grade: 3, room_number: "12", status: "active", my_role: "viewer", code: "KTM-4R7", students: 8, waiting: 0, school: null, join_mode: "open", domain_lock: "any",
  max_students: 40, max_students_cap: 40, tz: "UTC", restore_until: null };
const STUDENTS = ["Acorn B.", "Birch C.", "Comet A.", "Flurry D.", "Nutmeg E.", "Pebble F.", "Sparrow G.", "Tundra H."].map((display_name, i) => ({ id: "s" + i, display_name, status: "active", last_active_day: null, appearance_grade: 3, own_settings: 0 }));
const values = (child) => Object.fromEntries(LIST.filter((i) => i.scope.includes(child ? "child" : "class")).map((i) => [i.key, { value: i.default, from: "class", ...(child ? { own: null, class_value: i.default } : {}) }]));

const ANSWERS = [
  [/^\/health$/, () => ({ ok: true, db: true, migration: null, cron_age_s: null })],
  [/^\/bootstrap$/, () => ({ accounts_mode: "optional", google_client_id: null })],
  [/^\/me$/, () => ({ user: { id: "sample", role: "teacher", approval: "approved", display_name: "Sample teacher" }, csrf: "sample" })],
  [/^\/teacher\/classes$/, () => ({ classes: [CLASS], may_create: false, limit: 2, used: 1 })],
  [/^\/teacher\/classes\/sample$/, () => CLASS],
  [/\/google-links$/, () => ({ picture_login: false, students: STUDENTS.map(({ id, display_name }) => ({ id, display_name, google: true, pictures: false, linked: null, request: null })) })],
  [/\/students\?/, () => ({ students: STUDENTS })],
  [/\/students\/\w+\/settings$/, () => ({ settings: values(true), skills: SKILLS })],
  [/\/settings$/, () => ({ settings: values(false), skills: SKILLS, children_with_own: [], list: LIST })]
];

/** With ?tour= it is the guided tour, whose classes can be changed (teach/tour/). */
export async function sampleBackend() {
  if (new URLSearchParams(location.search).has("tour")) return (await import("../../tour/backend.js")).tourBackend();
  return {
    name: "sample",
    async send({ method, path }) {
      if (path === "/auth/logout") return { status: 204, body: null };
      if (method !== "GET") return { status: 403, body: { error: { code: "sample", message: "This is a sample. Nothing is saved." } } };
      const hit = ANSWERS.find(([re]) => re.test(path));
      return hit ? { status: 200, body: structuredClone(hit[1]()) } : { status: 404, body: { error: { code: "not_found", message: "That is not here." } } };
    }
  };
}

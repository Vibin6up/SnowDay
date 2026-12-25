// Checks the solution steps of every math question (js/skills/model.js): part of `npm run verify`.
// Usage: node tests/check_steps.mjs [skill id ...] [--n 2000] [--seed 1]      Exit code 1 = a step disagrees with its question.
// Makes N questions of every math skill at every one of its grades, "K" included, and works each one again on its own:
//   - each step's arithmetic is done afresh here and must give the step's result; the last one is the answer marked right
//   - where the title is a sum, the title itself is worked out too, and must give the same
//   - every number a step uses stands in the question (its words, its picture's arguments), is a known fact, or comes from an earlier step
//   - no number is said that is not one of those; what is shown before the answer (ask) and the ready-made grid hold no result
//   - as many steps as the question needs; no level or standard code; exactly one choice is right
//   - what a tag says about a wrong choice is true for these numbers (tests/lib/slips.mjs; the stories: check_words.mjs), and no choice is under zero
//   - no word for a method that comes in a later grade
//   - a wrong choice with a mistake's tag has its sentence, and content/error_tags.json lists the same tags
import fs from "node:fs";
import path from "node:path";
import { loadGame, pageScripts, WORD_FILES, ROOT } from "./lib/game.mjs";
import { tooEarly, untrue } from "./lib/slips.mjs";

const args = process.argv.slice(2), only = []; let N = 2000, SEED = 1;
for (let i = 0; i < args.length; i++) { if (args[i] === "--n") N = +args[++i]; else if (args[i] === "--seed") SEED = +args[++i]; else only.push(args[i]); }
const { SD } = loadGame({ seed: SEED, files: pageScripts().concat(WORD_FILES, ["js/skills/picture_art.js", "js/skills/pictures.js"]) });
const Q = SD.Q, TAGS = SD.Model.TAGS;

/* What the pictures were drawn from: the arguments of every picture the question asked for. */
let drawn = [];
for (const [lib, names] of [[SD.Vis, ["clock", "fractionBar", "fractionCircle", "numberLine", "coins", "shape", "angle", "prism", "rectArea", "hundredGrid", "array"]], [SD.PicArt, ["group"]]])
  for (const k of names) { const f = lib[k]; lib[k] = (...a) => { drawn.push([k, a]); return f(...a); }; }
const SIDES = { circle: 0, oval: 0, triangle: 3, square: 4, rectangle: 4, rhombus: 4, trapezoid: 4, pentagon: 5, hexagon: 6, octagon: 8 }, COIN = { p: 1, n: 5, d: 10, q: 25 };
/** The numbers a child can read or count from the pictures. */
const inPictures = () => drawn.flatMap(([k, a]) => k === "clock" ? [a[0], Math.floor(a[1] / 5) || 12, a[1] % 5, ...(a[1] < 5 ? [a[1]] : [])]
  : k === "numberLine" ? [Math.round((a[1] - a[0]) / a[2]), Math.round((a[3] - a[0]) / a[2])] : k === "coins" ? a[0].map((c) => COIN[c]) : k === "shape" ? [SIDES[a[0]]]
  : k === "group" ? [a[1], a[2] && a[2].gone || 0] : a.filter((x) => typeof x === "number"));
/* Facts a child knows and the question does not say, by skill. */
const FACTS = { m1_tensones: [10], m1_time: [], m1_coins: [1, 5, 10, 25], m2_placevalue: [1, 10, 100], m2_time5: [5], m3_time1: [5], m3_mult: [0, 1], m3_fractions: [0, 1], m4_factors: [1, 3, 5, 7], m4_mult: [10], m5_mult: [10],
  m4_fracAddLike: [1], m4_decimals: [100], m4_angles: [90], m5_decPlace: [1, "0.1", "0.01", "0.001", 5, 0], m5_decOps: [10, 1, 2, 3], m5_convert: [1, 12, 3, 36, 100, 10, 1000, 60, 16, 4, 24, 7], m0_next: [1], m4_words: [60], m5_words: [100, 1] };
const UNIT = { "foot inches": 12, "yard feet": 3, "yard inches": 36, "meter centimeters": 100, "centimeter millimeters": 10, "kilometer meters": 1000, "kilogram grams": 1000, "liter milliliters": 1000, "hour minutes": 60,
  "minute seconds": 60, "pound ounces": 16, "gallon quarts": 4, "day hours": 24, "week days": 7 };

/* ---------- exact arithmetic, apart from the game's own ---------- */
const gcd = (a, b) => (b ? gcd(b, a % b) : a < 0n ? -a : a);
const F = (n, d) => { const g = gcd(n, d) || 1n; return [n / g, d / g]; };
/** A value or a written number as an exact fraction; null when it is not a number. */
function exact(v) {
  if (v && typeof v === "object") return Number.isInteger(v.n) && v.d > 0 ? F(BigInt(v.n), BigInt(v.d)) : null;
  const m = /^(\d+)(?:\.(\d+))?(?:\/(\d+))?$/.exec(String(v).replace(/,/g, "")); if (!m) return null;
  return F(BigInt(m[1] + (m[2] || "")), 10n ** BigInt((m[2] || "").length) * BigInt(m[3] || 1));
}
const same = (x, y) => !!x && !!y && x[0] === y[0] && x[1] === y[1];
const less = (x, y) => x[0] * y[1] < y[0] * x[1];
const op2 = { "+": (x, y) => F(x[0] * y[1] + y[0] * x[1], x[1] * y[1]), "−": (x, y) => F(x[0] * y[1] - y[0] * x[1], x[1] * y[1]), "×": (x, y) => F(x[0] * y[0], x[1] * y[1]), "÷": (x, y) => F(x[0] * y[1], x[1] * y[0]) };
/** Works out "7 + 12 ÷ 3" or "(8 − 2) × 4", with × and ÷ first. A fraction like 3/4 is one number. */
function work(text) {
  const t = text.match(/[\d,.]+(?:\/\d+)?|[()+−×÷]/g); let i = 0;
  const atom = () => { if (t[i] === "(") { i++; const v = sum(); i++; return v; } return exact(t[i++]); };
  const part = () => { let v = atom(); while (t[i] === "×" || t[i] === "÷") v = op2[t[i++]](v, atom()); return v; };
  const sum = () => { let v = part(); while (t[i] === "+" || t[i] === "−") v = op2[t[i++]](v, part()); return v; };
  return sum();
}
const n = (v) => { const e = exact(v); return e ? Number(e[0]) / Number(e[1]) : NaN; };
/** The digit k places left of the ones, read from the written number. */
const digitOf = (v, k) => { const [a, b = ""] = String(v).split("."); return +(k < 0 ? b[-k - 1] : a[a.length - 1 - k]) || 0; };
const sign = (x, y) => (same(x, y) ? "=" : less(x, y) ? "<" : ">");

/** What a step must give, or true / false when it can only be judged. v = the values of its args. */
const REPLAY = {
  digits: (v) => v.reduce((t, x, i) => t * 10 + (i ? x % 10 : x), 0),
  split: (v, r) => r.length === 2 && r[0] + r[1] === v[0] && r.every((x) => x > 0),
  trade: (v, r) => r.reduce((t, x) => t * 10 + x, 0) === v[0] && r.every((x) => x >= 0 && x < 20),
  digit: (v) => v[1], compare: (v) => sign(exact(v[0]), exact(v[1])),
  minutes: (v) => ({ 12: 0, 6: 30 })[v[0]], time: (v, r) => r.h === v[0] && r.m === v[1],
  coin: (v) => ({ 1: "penny", 5: "nickel", 10: "dime" })[v[0]], know: (v) => v[0], count: (v) => v[0], read: (v) => v[0],
  shape: (v, r) => SIDES[r] === v[0], between: (v, r) => r[1] - r[0] === v[1] && r[0] % v[1] === 0 && r[0] <= v[0] && v[0] < r[1],
  nearest: (v) => (v[0] - v[1] < v[2] - v[0] ? v[1] : v[2]), frac: (v, r) => r.n === v[0] && r.d === v[1],
  divide: (v) => ({ q: Math.floor(v[0] / v[1]), r: v[0] % v[1] }), up: (v) => v[0].q + 1, full: (v) => v[0].q, left: (v) => v[0].r,          // a story with something left over
  fit: (v) => Math.floor(v[0] / v[1]), remainder: (v, r) => r.q === v[0] && r.r === v[1],
  pick: (v) => v[0], prime: (v) => { for (let k = 2; k * k <= v[0]; k++) if (v[0] % k === 0) return false; return v[0]; },
  common: (v, r) => v.every((x) => r % x.d === 0) && !Array.from({ length: r - 1 }, (_, i) => i + 1).some((x) => v.every((y) => x % y.d === 0)),
  same: (v, r) => r.d === v[1] && same(exact(r), exact(v[0])), simplest: (v, r) => same(exact(r), exact(v[0])) && Number(gcd(BigInt(r.n), BigInt(r.d))) === 1, mixed: (v) => v[0],
  greatest: (v, r) => r === v[0] && v.slice(1).every((x) => less(exact(x), exact(r))), angle: (v) => (v[0] < v[1] ? "acute" : v[0] === v[1] ? "right" : v[0] < 180 ? "obtuse" : "straight"),
  pad: (v, r) => /^\d+\.\d+$/.test(r) && same(exact(r), exact(v[0])),
  round: (v, r) => { const x = n(v[0]), p = n(v[2]), k = Math.round(1 / p), t = Math.floor(x * k + 1e-9) + (v[1] >= 5 ? 1 : 0); return Math.abs(t / k - n(r)) < 1e-9 && r.split(".")[1].length === String(k).length - 1; },
  more: (v) => v[0] > v[1] && v[0], fewer: (v) => v[0] < v[1] && v[0]
};
const equal = (x, y) => JSON.stringify(x) === JSON.stringify(y) || same(exact(x), exact(y));

/** How many steps a question needs at least, told from its title. */
function needs(id, q) {
  const t = q.title, ops = (t.replace(/\d\/\d/g, "").match(/[+−×÷]/g) || []).length;
  if (id === "m5_order") return ops;
  if (/^m[345]_(addsub|mult|divrem)$|^m2_(add|sub)100$|^m5_div$|_perimeter$|_volume$/.test(id)) { const f = /([\d,]+) × ([\d,]+)/.exec(t); return id === "m3_mult" ? 1 : f && [f[1], f[2]].every((x) => /^[1-9][0,]*$/.test(x)) ? 1 : 2; }
  if (id === "m5_fracUnlike") return 3;
  if (id === "m5_fracWhole") return / of /.test(t) && /What is 1\//.test(t) ? 1 : 2;
  if (id === "m4_fracEquiv" || id === "m4_fracAddLike" || id === "m4_factors" || id === "m3_round") return 2;
  if (id === "m2_placevalue") return /hundred/.test(t) ? 3 : Math.max(1, ops);
  if (/_words$/.test(id)) return 1;                                  // tests/check_words.mjs knows how many each story needs
  if (id === "m1_tensones") return /make/.test(t) ? 2 : 1;
  if (/_time/.test(id)) return 2;
  return Math.max(1, ops);
}
const plain = (h) => String(h || "").replace(/<svg[\s\S]*?<\/svg>/g, " ").replace(/<[^>]*>/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const numbers = (t) => (String(t).match(/\d[\d,]*(?:\.\d+)?/g) || []).map((x) => x.replace(/,$/, "").replace(/,/g, ""));
const flat = (v) => (Array.isArray(v) ? v.flatMap(flat) : v && typeof v === "object" ? Object.values(v).flatMap(flat) : [String(v)]);
const used = new Set();

function check(id, q, bad, grade) {
  // what must stay on one line is joined by spaces that do not break (Model.glue); everything below reads them as spaces
  if (q.model && !q.pics) for (const s of [plain(q.explain), ...q.model.steps.flatMap((s) => [s.say, s.ask])]) {
    if (/[\d¢▢)] [+−×÷] [\d$▢(]| R\d|=\u00A0?$/.test(s) || /[\d¢] [a-z]/.test(s) || /[\d¢▢)] = ?[\d$▢(]/.test(s) && !s.split(" ").some((x) => x.length > 20)) bad(`may break in the middle of a sum, or after a number: "${s}"`);
  }
  const flatten = (s) => (typeof s === "string" ? s.replace(/\u00A0/g, " ") : s);
  q = { ...q, explain: flatten(q.explain), body: flatten(q.body), model: q.model && { ...q.model, steps: q.model.steps.map((s) => ({ ...s, say: flatten(s.say), ask: flatten(s.ask) })) } };
  const M = q.model; if (!M || !Array.isArray(M.steps) || !M.steps.length) return bad("no model");
  const right = q.answers.filter((a) => a.correct), key = right[0]; if (right.length !== 1) return bad("not one right answer");
  const words = [q.title, plain(q.body), q.speak, ...(q.parts || []).map((x) => x.say)].join(" "), asked = numbers(words), pics = inPictures(), facts = (FACTS[id] || []).map(String), choices = q.answers.flatMap((a) => numbers(a.text));
  const fracs = words.match(/\d+\/\d+/g) || [], val = new Map(), open = new Set();       // open: ids whose number may be shown before the answer
  for (const m of M.quantities) for (const x of m.of || []) if (!M.quantities.some((y) => y.id === x) && !M.steps.some((s) => s.id === x)) bad("a number comes from nowhere");
  /* Quantities are looked at in the order in which the steps need them. */
  const learn = (x) => {
    if (val.has(x)) return val.get(x);
    const c = M.quantities.find((y) => y.id === x); if (!c) { bad(`uses ${x} before it is known`); return NaN; }
    const v = c.value, of = (c.of || []).map(learn), at = `${show(v)} (${c.from})`;
    const has = (l) => l.some((y) => same(exact(y), exact(v)));
    if (c.from === "text") { if (!(v.d ? fracs.includes(`${v.n}/${v.d}`) : has(asked) || has(pics))) bad(`${at} is not in the question`); }
    else if (c.from === "pic") { if (!has(pics)) bad(`${at} is not in the picture`); }
    else if (c.from === "choice") { if (!has(choices)) bad(`${at} is not among the answers`); }
    else if (c.from === "fact") { if (!facts.includes(String(v))) bad(`${at} is not a fact a child knows here`); }
    else if (c.from === "digit") { if (digitOf(of[0], c.k) !== v) bad(`${at} is not the digit`); }
    else if (c.from === "place") { if (digitOf(of[0], c.k) * 10 ** c.k !== v) bad(`${at} is not worth that`); }
    else if (c.from === "carry") { if (Math.floor(of[0] / 10) !== v) bad(`${at} is not what is carried`); }
    else if (c.from === "part") { if (of[0][c.k] !== v) bad(`${at} is not that part`); }
    else if (c.from === "fit") { if (Math.floor(of[0] / of[1] / c.k) * c.k !== v) bad(`${at} is not the most that fits`); }
    else bad(`${at}: from where?`);
    if (c.from === "text" || c.from === "fact" || ((c.from === "digit" || c.from === "place") && open.has(c.of[0]))) open.add(x); else if (c.seen) bad(`${at} would be shown before the answer`);
    val.set(x, v); return v;
  };
  const known = new Set(facts);                                  // every number that may be said by now
  const free = new Set(facts);                                   // and before the answer
  const say = (list, v) => flat(v).forEach((x) => { numbers(x).forEach((y) => list.add(y)); if (exact(x)) list.add(String(n(x))); });
  asked.forEach((x) => { known.add(x); free.add(x); });
  let last = null;
  for (const s of M.steps) {
    const v = s.args.map(learn), r = s.result; let sum = null;
    if (v.some((x) => typeof x === "number" && !Number.isFinite(x))) return;
    if (op2[s.op]) { sum = [exact(v[0])]; v.slice(1).forEach((x) => sum.push(op2[s.op](sum[sum.length - 1], exact(x)))); if (!same(sum[sum.length - 1], exact(r))) bad(`step ${s.id}: ${v.map(show).join(` ${s.op} `)} is not ${show(r)}`); }
    else if (!REPLAY[s.op]) bad("unknown step " + s.op);
    else { const want = REPLAY[s.op](v, r); if (want !== true && (want === false || !equal(want, r))) bad(`step ${s.id} (${s.op}) of ${v.map(show).join(", ")} is not ${show(r)}`); }
    if (typeof r === "number" && !Number.isInteger(r)) bad(`a binary fraction: ${r}`);
    M.quantities.filter((x) => val.has(x.id) || (x.of || []).every((y) => val.has(y) || y === s.id)).forEach((x) => { if (!val.has(x.id) && !(x.of || []).includes(s.id)) learn(x.id); });
    v.forEach((x) => say(known, x)); say(known, r); if (Array.isArray(r) || Number.isInteger(r)) flat(r).forEach((x) => [...x].forEach((c) => known.add(c)));
    M.quantities.forEach((x) => { if (val.has(x.id)) { say(known, x.value); if (open.has(x.id)) say(free, x.value); } });
    if (sum) sum.forEach((x) => known.add(String(Number(x[0]) / Number(x[1]))));       // counting on names the numbers in between
    if (r && r.d && r.n > r.d) { known.add(String(Math.floor(r.n / r.d))); known.add(String(r.n % r.d)); }
    const has = (l, x) => l.has(x) || l.has(String(+x));
    numbers(s.say.replace(/\d+:\d\d/g, (t) => (r.h && t === SD.Model.show(r) ? "" : t))).forEach((x) => { if (!has(known, x)) bad(`"${s.say}" says ${x}`); });
    numbers(s.ask).forEach((x) => { if (!has(free, x)) bad(`"${s.ask}" gives ${x} away`); });
    // a sum that is said must be right
    for (const m of s.say.matchAll(/([\d,.]+(?:\/\d+)?(?: [+−×÷] [\d,.]+(?:\/\d+)?)+) = ([\d,]+(?:\.\d+)?(?:\/\d+)?)(?!\d| R)/g)) if (!same(work(m[1]), exact(m[2]))) bad(`"${m[0]}" is wrong`);
    if (!s.say.trim() || /undefined|NaN|\[object|[#@]|▢/.test(s.say) || /undefined|NaN|\[object|[#@]/.test(s.ask) || (!q.pics && !s.ask.trim())) bad(`text: "${s.say}" / "${s.ask}"`);
    if (/\bgrade|\blevel\b|standard|\b[K1-5]\.(NS|CA|G|M|DA)\b/i.test(s.say + s.ask)) bad(`tells the level: "${s.say}"`);
    val.set(s.id, r); last = s;
  }
  /* The end is the answer. */
  if (!equal(last.result, M.answer)) bad("the model's answer is not its last result");
  const text = SD.Model.show(M.answer), told = String(key.text), money = /_words$/.test(id) ? told.replace(/[¢$]/, "") : /[¢$]/.test(told) ? String(Math.round(+told.replace(/[¢$]/g, "") * (/\$/.test(told) ? 100 : 1))) : told;      // a word problem counts in dollars, a coin picture in cents
  if (text !== money && !same(exact(text), exact(money))) bad(`the steps give ${text}, the answer is ${told}`);
  if (exact(text) && key.value != null && !same(exact(text), exact(String(+key.value.toFixed(6))))) bad(`the steps give ${text}, the value is ${key.value}`);
  const eq = /^(?:What is )?([\d,.]+(?:\/\d+)? [+−×÷] .+?|\([\d].+?)(?: in simplest form)?(?:\?| = \?)$/.exec(q.title);
  if (eq) { let w = work(eq[1]); if (/ R/.test(told)) { const m = /(\d+) R(\d+)/.exec(told), d = exact(eq[1].split(" ÷ ")[1]); w = same(w, op2["+"]([BigInt(m[1]), 1n], op2["÷"]([BigInt(m[2]), 1n], d))) && BigInt(m[2]) < d[0] ? exact("0") : null; if (!w) bad("remainder"); } else if (!same(w, exact(text))) bad(`${eq[1]} is not ${text}`); }
  const u = id === "m5_convert" && /1 (\w+) = ([\d,]+) (\w+)\./.exec(last.say); if (id === "m5_convert" && (!u || UNIT[u[1] + " " + u[3]] !== +u[2].replace(",", ""))) bad("wrong unit fact: " + last.say);
  if (M.steps.length < needs(id, q)) bad(`${M.steps.length} steps, needs ${needs(id, q)}`);
  if (!q.pics && !/^(m1_compare|m4_fracCompare)$/.test(id)) { const v = q.answers.map((a) => exact(String(a.text).replace(/[¢$]/g, "")) || a.text); if (v.some((x, i) => v.some((y, j) => j > i && (Array.isArray(x) ? Array.isArray(y) && same(x, y) && !/[¢$]/.test(told) : x === y)))) bad("two choices are worth the same"); }
  if (id === "m4_factors") { const k = +(/of (\d+)/.exec(q.title) || [])[1], ok = q.answers.filter((a) => (/factor/.test(q.title) ? k % a.value === 0 : /multiple/.test(q.title) ? a.value % k === 0 : REPLAY.prime([a.value]) !== false)); if (ok.length !== 1) bad("more than one choice is right"); }
  /* The explanation comes from the steps. */
  const ex = plain(q.explain); if (ex !== SD.Model.explain(M)) bad(`the explanation is not the steps: ${ex}`);
  if (M.short) { numbers(M.short).forEach((x) => { if (!known.has(x) && x !== "10") bad(`"${M.short}" says ${x}`); }); if (!M.short.includes(text)) bad("the short explanation lacks the answer"); }
  if (/binary|undefined/.test(ex) || !q.explainSay && !q.pics) bad("explanation: " + ex);
  if (M.setup) M.setup.rows.forEach((x) => { if (!asked.includes(x)) bad(`the grid holds ${x}`); });
  /* Mistakes. */
  if (key.why || key.feedback) bad("the right answer has a mistake's tag");
  const early = [q.title, plain(q.body), q.speak, ex, q.explainSay, ...M.steps.map((s) => s.ask), ...q.answers.map((a) => a.feedback)].map((x) => tooEarly(String(x || ""), grade)).find(Boolean); if (early) bad(`the word "${early}" comes in a later grade`);
  if (q.answers.some((a) => /^[-−]\s*[\d.]/.test(String(a.text)) || a.value < 0)) bad("a choice under zero");
  q.answers.forEach((a) => { if (/so close/i.test(a.feedback) && (a.why !== "off-by-one" || asked.includes(String(a.value)))) bad(`praise for ${a.text}, a number that stands in the question or no slip`); });
  if (!/_words$/.test(id)) q.answers.forEach((a) => { const no = a.why && untrue(id, a, q, drawn); if (no) bad("not true: " + no); });
  q.answers.forEach((a) => { if (!a.why) return; used.add(a.why); if (!TAGS[a.why] || a.feedback !== TAGS[a.why] && !/_words$/.test(id)) bad("no sentence for the tag " + a.why); });
}
const show = (v) => (typeof v === "object" ? JSON.stringify(v) : String(v));

let failed = 0, all = 0, kinds = 0; const rows = [];
const skills = Q.skills.filter((s) => s.subject === "math" && !s.fallback && (!only.length || only.includes(s.id)));
for (const s of skills) for (const g of s.grades) {
  const errs = new Map(), steps = new Set(); let wrong = 0, tagged = 0, choices = 0, longest = 0;
  for (let i = 0; i < N; i++) {
    drawn = []; const q = s.make(g); let hit = false;
    try { check(s.id, q, (what) => { hit = true; const k = what.replace(/[\d.,/]+/g, "#").slice(0, 60); if (!errs.has(k)) errs.set(k, `${q.title}: ${what}`); }, g); }
    catch (e) { hit = true; errs.set("stopped", `${q.title}: ${e.stack.split("\n").slice(0, 2).join(" ")}`); }
    if (hit) wrong++;
    if (q.model) { steps.add(q.model.steps.length); tagged += q.answers.filter((a) => a.why).length; } choices += q.answers.length - 1; longest = Math.max(longest, plain(q.explain).length);
  }
  all += N; failed += wrong; kinds += wrong ? 1 : 0; const c = [...steps].sort((a, b) => a - b);
  rows.push(`${wrong ? "FAIL" : "ok  "} ${s.id.padEnd(15)} ${String(g).padStart(2)} ${String(N).padStart(6)} ${String(wrong).padStart(8)}   ${(c.length ? c[0] === c[c.length - 1] ? "" + c[0] : c[0] + "-" + c[c.length - 1] : "none").padEnd(6)} ${String(Math.round(tagged / choices * 100)).padStart(4)}%   ${longest}`);
  [...errs.values()].slice(0, 4).forEach((x) => rows.push("       " + x.slice(0, 210)));
}
const list = JSON.parse(fs.readFileSync(path.join(ROOT, "content/error_tags.json"), "utf8")), ids = Object.keys(TAGS), other = [];
if (JSON.stringify(list.map((x) => x.id).sort()) !== JSON.stringify([...ids].sort())) other.push("content/error_tags.json and TAGS in js/skills/model.js do not list the same tags: " + [...ids.filter((x) => !list.some((y) => y.id === x)), ...list.filter((x) => !TAGS[x.id]).map((x) => x.id)].join(", "));
list.forEach((x) => { if (x.id.length > 24 || !/^[a-z-]+$/.test(x.id)) other.push("tag id too long or odd: " + x.id); if (!x.teacher || /[<>]/.test(x.teacher)) other.push("no line for the teacher: " + x.id); });
ids.forEach((x) => { if (/\d|grade|level/i.test(TAGS[x])) other.push("a number or a level in the sentence of " + x); if (!only.length && !used.has(x)) other.push("no question ever uses the tag " + x); });

console.log("     skill       grade  checked failures   steps  tagged  longest explanation");
rows.concat(other.map((x) => "FAIL " + x)).forEach((x) => console.log(x));
console.log(`check_steps: ${skills.length} skills, ${rows.filter((x) => /^(ok|FAIL)/.test(x)).length} skill and grade pairs, ${all} questions, ${failed} with a step that disagrees (${kinds} pairs), ${ids.length} mistake tags`);
process.exit(failed || other.length ? 1 : 0);

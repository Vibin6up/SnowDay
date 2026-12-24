// Second language review of the word problems: what a reading specialist counts.
// Usage: node read_words.mjs <repo root> [--n 400] [--seed 31]
//   sentence lengths (story, question, steps, reasons), vocabulary per grade, names that sound alike, how often each reason shows,
//   wrong choices whose reason is shadowed by a number of the story, what the voice says, the fixes B1 to B8 of review 1.
import path from "node:path";
import { pathToFileURL } from "node:url";
const a = process.argv.slice(2), root = path.resolve(a[0]), opt = (k, d) => { const i = a.indexOf("--" + k); return i < 0 ? d : +a[i + 1]; };
const { loadGame } = await import(pathToFileURL(path.join(root, "tests/lib/game.mjs")).href);
const { SD } = loadGame({ seed: opt("seed", 31) }), W = SD.Words, Q = SD.Q, N = opt("n", 400), PLAIN = SD.Model.PLAIN;
const make = (g, s, id) => { const own = W.make; W.make = (x, y) => own(x, y, id); try { return Q.byId[`m${g}_words`].make(g, s); } finally { W.make = own; } };
const num = (t) => +String(t).replace(/[$¢,]/g, ""), eq = (x, y) => Math.abs(x - y) < 1e-6, inc = (o, k, d = 1) => { o[k] = (o[k] || 0) + d; };
const sents = (t) => t.split(/(?<=[.?!])\s+/).filter(Boolean), len = (s) => s.split(/\s+/).length, med = (l) => { const s = l.slice().sort((x, y) => x - y); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
/* rough sounds of the names (one letter or sign a sound; capitals = long or r-coloured vowels) */
const SOUND = { Ana: "ana", Ben: "ben", Cam: "kam", Dev: "dev", Eli: "Ili", Finn: "fin", Gia: "jIa", Ida: "Yda", Jin: "jin", Kim: "kim", Leo: "lIO", Lin: "lin", Max: "maks", Mia: "mIa", Nia: "nIa", Omar: "Omar", Rosa: "rOza", Sam: "sam", Tess: "tes", Zoe: "zOI",
  Amara: "amara", Bruno: "brUnO", Carmen: "karmen", Diego: "dIAgO", Elena: "elAna", Farid: "farId", Greta: "greta", Hana: "hana", Isaac: "Yzik", Jada: "jAda", Kofi: "kOfI", Lucia: "lUSa", Mateo: "matAO", Nadia: "nadIa", Oscar: "oskar", Priya: "prIa", Quinn: "kwin", Ravi: "ravI", Sofia: "sOfIa", Theo: "TIO", Uma: "Uma", Victor: "viktor", Wren: "ren", Yusuf: "yUsuf" };
const edit = (x, y) => { const d = Array.from({ length: x.length + 1 }, (_, i) => [i]); for (let j = 0; j <= y.length; j++) d[0][j] = j; for (let i = 1; i <= x.length; i++) for (let j = 1; j <= y.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1)); return d[x.length][y.length]; };
const NAMES = new Set(W.NAMES), pairs = {}, vocab = {}, lens = {}, over = {}, why = {}, misses = {}, shadow = {}, eg = {}, voice = {}, B = {}, first = {};
const note = (o, k, t) => { inc(o, k); eg[k] ??= t; };
for (const g of [1, 2, 3, 4, 5]) for (const t of W.list(g)) for (const size of [1, 2, 3, 4]) for (let i = 0; i < N; i++) {
  const q = make(g, size, t.id), all = `${q.story} ${q.title}`, id = `G${g} ${t.id}`, L = (k, s, lim) => { (lens[`G${g} ${k}`] ??= []).push(len(s)); if (len(s) > lim) (over[`G${g} ${k}`] ??= {})[`${t.id}: ${s.replace(/[$]?\d[\d,.]*\d|\d/g, "#")}`] = len(s); };
  const lim = g <= 2 ? 10 : 15; sents(q.story).forEach((s) => L("story", s, lim)); L("question", q.title, lim);
  q.model.steps.forEach((s) => L("step", s.say.split(":")[0], lim)); q.answers.filter((x) => !x.correct).forEach((x) => sents(x.feedback).forEach((s) => L("reason", s, lim)));
  all.match(/[A-Za-z’']+/g).filter((w) => !NAMES.has(w)).forEach((w) => ((vocab[g] ??= {})[w.toLowerCase()] ??= new Set()).add(t.id));
  const two = [...new Set(all.match(/[A-Z][a-z]+/g).filter((w) => NAMES.has(w)))]; if (two.length === 2) { const [x, y] = two.map((n) => SOUND[n]), d = edit(x, y); inc(pairs, `G${g} all`); if (d <= 1 || x[0] === y[0]) { inc(pairs, `G${g} ${d <= 1 ? "one sound apart" : "same first sound"}`); inc(pairs, `   ${two.slice().sort().join("/")}`); } }
  const told = q.model.quantities.filter((x) => x.from === "text"), need = told.filter((x) => !x.extra).map((x) => +x.value), key = num(q.answers.find((x) => x.correct).text);
  q.answers.filter((x) => !x.correct).forEach((x) => { const v = num(x.text); inc(misses, g); inc(why[g] ??= {}, x.why || "PLAIN");
    if (x.why === "extra-number" && need.some((n) => eq(n, v))) note(shadow, `extra-number reason, but the choice is a needed number of the story | ${id}`, `${all} right ${key}, wrong ${x.text}: ${x.feedback}`);
    if (x.why === "off-by-one" && need.some((n) => eq(n, v))) note(shadow, `"So close!" for a number copied from the story | ${id}`, `${all} right ${key}, wrong ${x.text}: ${x.feedback}`);
    if (x.why === "one-group-off" || x.why === "group-size-off") note(B, `B4 ${x.why} | ${id}`, `${all} right ${key}, wrong ${x.text}`);
    if (g === 1 && /carry|trade/i.test(x.feedback)) note(B, `B7 carry or trade in grade 1 | ${id}`, all);
    if (x.why === "added-all" && !eq(v, told.reduce((p, z) => p + +z.value, 0))) note(B, `B6 not the sum | ${id}`, all);
    if (/change/.test(t.id) && v > need[need.length - 1]) note(B, `B5 more than was paid | ${id}`, all);
    if (/\d{4}/.test(x.text)) note(B, `B5 no comma | ${id}`, x.text); });
  if (/[^A-Za-z0-9 .,?’':-]/.test(q.speak + q.explainSay + q.answers.map((x) => Q.choiceSay(x)).join(" "))) note(voice, `sign left | ${id}`, q.speak + q.explainSay);
  if (size === 4) (first[id] ??= q.story);
}
console.log("== words per sentence: median / longest"); for (const [k, l] of Object.entries(lens)) console.log(`${k.padEnd(14)} ${med(l)} / ${l.reduce((x, y) => Math.max(x, y), 0)}`);
console.log("\n== over the limit"); for (const [k, o] of Object.entries(over)) { console.log(k); Object.entries(o).forEach(([s, n]) => console.log(`   ${n}  ${s}`)); }
console.log("\n== reasons per 1,000 misses (each wrong choice as likely as the others)"); for (const g in why) console.log(`G${g} ` + Object.entries(why[g]).sort((x, y) => y[1] - x[1]).map(([k, n]) => `${k} ${Math.round(1000 * n / misses[g])}`).join(", "));
console.log("\n== shadowed reasons"); Object.entries(shadow).forEach(([k, n]) => console.log(`${n}/${4 * N} ${k}\n      ${eg[k]}`));
console.log("\n== B checks"); Object.entries(B).forEach(([k, n]) => console.log(`${n}/${4 * N} ${k}  e.g. ${eg[k]}`));
console.log("\n== names"); Object.entries(pairs).forEach(([k, n]) => console.log(k, n));
console.log("\n== voice"); console.log(Object.keys(voice).length ? voice : "no sign left");
console.log("\n== size 4 stories"); Object.entries(first).forEach(([k, s]) => console.log(`${k}: ${s}`));
console.log("\n== vocabulary, 4 letters and more"); for (const g in vocab) console.log(`G${g}: ` + Object.entries(vocab[g]).filter(([w]) => w.length > 3).sort().map(([w, s]) => `${w}(${s.size})`).join(" "));

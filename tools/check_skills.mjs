// Self-check for the question generators in js/skills/. Node, no dependencies.
// Usage: node tools/check_skills.mjs [skill files, default js/skills/math.js js/skills/ela.js] [--n 300] [--seed 1]
// Loads the real game scripts (tests/lib/game.mjs) and calls make(g) N times for every grade each skill covers.
// Errors fail (exit 1); warnings are listed but pass. The random numbers are seeded, so the same code gives the same result;
// try other seeds (--seed 2) to look further.
// --sample K prints K example questions per skill instead (title | answers, * = correct | explain).
// Output is capped at about 60 lines (sample mode: 150).
import path from "node:path";
import { loadGame, pageScripts, WORD_FILES, ROOT } from "../tests/lib/game.mjs";

const args = process.argv.slice(2);
let N = 300, SAMPLE = 0, SEED = 1, files = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--n") N = +args[++i];
  else if (args[i] === "--seed") SEED = +args[++i];
  else if (args[i] === "--sample") SAMPLE = +args[++i] || 1;
  else files.push(path.relative(ROOT, path.resolve(args[i])).split(path.sep).join("/"));
}
const isSkillFile = (f) => f.startsWith("js/skills/");
if (!files.length) files = pageScripts().filter(isSkillFile).concat(WORD_FILES);

const { SD } = loadGame({ seed: SEED, files: pageScripts().filter((f) => !isSkillFile(f)).concat(files) });
const Q = SD.Q;
const skills = Q.realSkills();
if (!skills.length) { console.log("check_skills: no skills found in " + files.join(", ")); process.exit(1); }
if (SAMPLE) {
  let n = 0;
  for (const s of skills) for (let k = 0; k < SAMPLE; k++) {
    const g = s.grades[k % s.grades.length], q = s.make(g);
    if (n++ < 150) console.log(`${s.id} g${g}: ${q.title} | ${q.answers.map((a) => (a.correct ? "*" : "") + a.text).join("  ")} | ${q.explain}`.slice(0, 220));
  }
  process.exit(0);
}

/* ---------- checks ---------- */
let lines = 0; const MAX = 60;
const out = (s) => { s = String(s); if (s.length > 220) s = s.slice(0, 217) + "..."; if (lines++ < MAX) console.log(s); else if (lines === MAX + 1) console.log("[output capped]"); };
const BAD = /\b(NaN|undefined|null|Infinity)\b|\[object/;
const NUMERIC = /^[\d,]*\.?\d+$/;
const tagBalanced = (h) => { const s = String(h); return (s.match(/</g) || []).length === (s.match(/>/g) || []).length && (s.match(/<svg\b/g) || []).length === (s.match(/<\/svg>/g) || []).length; };

// The explanation must contain the answer marked right: that catches a key on the wrong choice.
// These explain the rule instead of repeating the answer, so they are left out:
const NO_ANSWER_IN_EXPLAIN = new Set([
  "m1_time",          // answer "7:00", explanation "It is 7 o'clock"
  "e1_punctuation",   // answer "?", explanation "ends with a question mark"
  "e4_commas",        // answers are whole sentences; the explanation gives the comma rule
  "e5_tense"          // explains the time words, not the verb
]);
const bare = (s) => String(s).replace(/<[^>]*>/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
  .replace(/(\d),(?=\d{3})/g, "$1").replace(/[“”"’'‘]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
/** Is the answer in the explanation as a whole word or number ("7" is not in "17" or "7.5")? */
function names(explain, answer) {
  const e = bare(explain), a = bare(answer);
  for (let i = e.indexOf(a); a && i >= 0; i = e.indexOf(a, i + 1)) {
    const before = e.slice(0, i), after = e.slice(i + a.length);
    if (!(/^[a-z0-9]/.test(a) && /([a-z0-9]|\d[.\/])$/.test(before)) && !(/[a-z0-9]$/.test(a) && /^([a-z0-9]|[.\/]\d)/.test(after))) return true;
  }
  return false;
}

let errTotal = 0, warnTotal = 0; const perGrade = {}; const report = [];
for (const s of skills) {
  const errs = new Map(), warns = new Map();
  const err = (k, ex) => { if (!errs.has(k)) errs.set(k, { n: 0, ex }); errs.get(k).n++; };
  const warn = (k, ex) => { if (!warns.has(k)) warns.set(k, { n: 0, ex }); warns.get(k).n++; };
  if (!/^[me]\d_[a-z0-9]+$/i.test(s.id)) err("id format", s.id);
  if (!s.standard) warn("no standard code", s.name);   // a few skills have none in the state's list
  else if (!/^IN [1-5]\.(NS|CA|G|M|DA|RF|RC|W)(\.\d+(\.?[a-z])?)?$/.test(s.standard)) err("standard code", s.standard);
  if (!s.name || !s.group) err("name/group missing", s.id);
  s.grades.forEach((g) => (perGrade[g] = (perGrade[g] || 0) + 1));
  for (const g of s.grades) for (let i = 0; i < N; i++) {
    let q;
    try { q = s.make(g); } catch (e) { err("make threw", e.message); continue; }
    if (!q || typeof q !== "object") { err("no question", g); continue; }
    const strs = [q.title, q.speak, q.body, q.explain, q.explainSay].filter((x) => x != null);
    for (const k of ["title", "speak", "explain"]) if (typeof q[k] !== "string" || !q[k].trim()) err(k + " empty", q.title);
    const A = q.answers;
    if (!Array.isArray(A)) { err("answers not array", q.title); continue; }
    if (A.length < 2 || A.length > 4) err("answers count " + A.length, q.title);
    else if (g <= 2 && A.length > 3) warn("grade 1-2 with 4 choices", q.title);
    else if (g >= 3 && A.length < 3) warn("grade 3-5 with 2 choices", q.title);
    if (A.filter((a) => a && a.correct).length !== 1) err("correct count", q.title + " " + A.map((a) => a && a.text).join("|"));
    const key = A.find((a) => a && a.correct);
    if (key && !NO_ANSWER_IN_EXPLAIN.has(s.id) && !names(q.explain, key.text) && !names(q.explainSay || "", key.text)) err("the answer marked right is not in the explanation", `${q.title} [${key.text}] ${q.explain}`);
    const texts = A.map((a) => String(a && a.text));
    if (new Set(texts).size !== texts.length) err("duplicate texts", q.title + " " + texts.join("|"));
    if (A.some((a) => !a || a.text == null || String(a.text).trim() === "")) err("empty answer text", q.title);
    for (const a of A) {
      if (!a) continue;
      strs.push(String(a.text)); if (a.html) strs.push(a.html); if (a.say) strs.push(a.say);
      const t = String(a.text);
      if (NUMERIC.test(t)) {
        if (typeof a.value !== "number" || !isFinite(a.value)) err("numeric text without value", q.title + " " + t);
        else if (Math.abs(+t.replace(/,/g, "") - a.value) > 1e-9) err("value != text", q.title + " " + t + " vs " + a.value);
      }
      if (/^[-−]\s*\d/.test(t)) err("negative answer", q.title + " " + t);
      if (s.inWorld && t.length > 8) err("inWorld text > 8", q.title + " " + t);
      if (s.inWorld && a.html && !/^[\d/]+$/.test(t)) warn("inWorld answer has picture html", q.title + " " + t);
      if (a.html && !tagBalanced(a.html)) err("answer html unbalanced", t);
      if (!Q.choiceSay(a)) err("choice says nothing", q.title);
    }
    if (strs.some((x) => BAD.test(String(x).replace(/<[^>]*>/g, " ")))) err("NaN/undefined in text", strs.find((x) => BAD.test(String(x).replace(/<[^>]*>/g, " "))));
    if (q.body && !tagBalanced(q.body)) err("body unbalanced < >", q.title);
    if (!tagBalanced(q.explain)) err("explain unbalanced < > (use &lt;)", q.explain);
    if (q.body && (String(q.body).match(/data-fill/g) || []).length > 1) err("more than one data-fill", q.title);
    const spoken = [q.speak, q.explainSay || q.explain].join(" ");
    if (/[×÷−<>¢]|&lt;|&gt;/.test(spoken)) warn("symbol left in speech", spoken.slice(0, 120));
    if (/\d+\/\d+/.test(spoken)) warn("fraction digits in speech", spoken.slice(0, 120));
  }
  const ne = [...errs.values()].reduce((x, y) => x + y.n, 0), nw = [...warns.values()].reduce((x, y) => x + y.n, 0);
  errTotal += ne; warnTotal += nw;
  report.push({ s, errs, warns, ne, nw });
}

out(`check_skills: ${files.join(", ")}  (${skills.length} skills, ${N} makes per grade)`);
out("skills per grade: " + [1, 2, 3, 4, 5].map((g) => `G${g} ${perGrade[g] || 0}`).join(", "));
const ids = new Set(); skills.forEach((s) => { if (ids.has(s.id)) { out("DUPLICATE ID " + s.id); errTotal++; } ids.add(s.id); });
for (const r of report) {
  if (!r.ne && !r.nw) continue;
  out(`${r.ne ? "FAIL" : "warn"} ${r.s.id} [${r.s.grades}]`);
  for (const [k, v] of r.errs) out(`   error ${k} x${v.n}: ${String(v.ex).slice(0, 150)}`);
  for (const [k, v] of r.warns) out(`   warn  ${k} x${v.n}: ${String(v.ex).slice(0, 150)}`);
}
out(`ok: ${report.filter((r) => !r.ne && !r.nw).length}/${skills.length} clean; ${errTotal} errors, ${warnTotal} warnings`);
process.exit(errTotal ? 1 : 0);

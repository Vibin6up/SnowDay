// Self-check for skill files (cards C2 math, C3 ELA). Node, no dependencies.
// Usage: node tools/check_skills.mjs js/skills/math.js [more skill files] [--n 300]
// Loads util.js, visuals.js and the real questions.js in a vm with a tiny fake DOM, then the skill files, and calls every
// real skill's make(g) N times (default 300) for each grade it covers. Errors fail (exit 1); warnings are listed but pass.
// --sample K prints K example questions per skill instead (title | answers, * = correct | explain).
// Output is capped at about 60 lines (sample mode: 150).
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
let N = 300, SAMPLE = 0; const files = [];
for (let i = 0; i < args.length; i++) { if (args[i] === "--n") N = +args[++i]; else if (args[i] === "--sample") SAMPLE = +args[++i] || 1; else files.push(args[i]); }
if (!files.length) { console.log("usage: node tools/check_skills.mjs js/skills/math.js [--n 300]"); process.exit(2); }

/* ---------- fake browser ---------- */
const el = () => ({ classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, style: {}, dataset: {}, onclick: null, hidden: false,
  innerHTML: "", textContent: "", querySelector: () => null, querySelectorAll: () => [], appendChild() {}, setAttribute() {}, addEventListener() {} });
const document = {
  getElementById: () => el(),
  createElement: () => { let h = ""; return { set innerHTML(v) { h = String(v); }, get innerHTML() { return h; },
    get textContent() { return h.replace(/<[^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"); } }; },
  addEventListener() {}, querySelector: () => null, body: el()
};
const ctx = { console, performance, document, setTimeout, clearTimeout, localStorage: { getItem: () => null, setItem() {} } };
ctx.window = ctx; vm.createContext(ctx);
const load = (f) => vm.runInContext(fs.readFileSync(path.resolve(root, f), "utf8"), ctx, { filename: f });
load("js/core/util.js");
ctx.SD.A = { say() {}, unlock() {}, hush() {}, sfx: { right() {}, wrong() {}, tap() {} } };
load("js/core/visuals.js");
load("js/core/questions.js");
files.forEach((f) => load(f));
const Q = ctx.SD.Q;
const skills = Q.realSkills();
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

let errTotal = 0, warnTotal = 0; const perGrade = {}; const report = [];
for (const s of skills) {
  const errs = new Map(), warns = new Map();
  const err = (k, ex) => { if (!errs.has(k)) errs.set(k, { n: 0, ex }); errs.get(k).n++; };
  const warn = (k, ex) => { if (!warns.has(k)) warns.set(k, { n: 0, ex }); warns.get(k).n++; };
  if (!/^[me]\d_[a-z0-9]+$/i.test(s.id)) err("id format", s.id);
  if (!/^IN [1-5]\.(NS|CA|G|M|DA|RF|RC|W)$/.test(s.standard || "")) err("standard code", s.standard);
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

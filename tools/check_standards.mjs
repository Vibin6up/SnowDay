#!/usr/bin/env node
// Lists every skill's old and new standard code, and checks SD.Standards against the skills and lessons.
// Usage: node tools/check_standards.mjs [folder with the IDOE 2023 text files m1..m5.txt, e1..e5.txt] [git ref for "old"]
// With the folder, each code's wording is also found in the document, next to its code label.
// --quiet prints only the problems and the last line (npm run verify). Without the old commit (a copy with a short
// history) the comparison with the old codes is skipped, and says so.
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import vm from "node:vm";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const quiet = process.argv.includes("--quiet");
const [docs, ref = "8cba244"] = process.argv.slice(2).filter((a) => a !== "--quiet");
const say = (line) => { if (!quiet) console.log(line); };
const FILES = ["js/core/util.js", "js/core/questions.js", "js/core/visuals.js", "js/core/standards_lessons.js", "js/skills/model.js", "js/skills/math.js", "js/skills/ela.js"];

function load(read) {
  const ctx = { console };
  ctx.window = ctx;
  ctx.addEventListener = () => {};
  ctx.SD = {};
  ctx.document = { getElementById: () => ({}) };
  vm.createContext(ctx);
  for (const f of FILES) vm.runInContext(read(f), ctx, { filename: f });
  return ctx.SD;
}
const now = load((f) => readFileSync(path.join(root, f), "utf8"));
let before = null;
try { before = load((f) => execFileSync("git", ["-C", root, "show", `${ref}:${f}`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })); }
catch (e) { console.log(`old commit ${ref} is not in this copy: the comparison with the old codes is skipped`); }
const S = now.Standards, bad = [];

/* ---- find wording in the document: the code label sits inside its own paragraph, so take it out and remember where ---- */
const cache = {};
function doc(file) {
  if (cache[file]) return cache[file];
  const raw = readFileSync(path.join(docs, file), "utf8").replace(/^.*2023 Indiana Academic Standards:.*$/gm, " ")
    .replace(/^\s*\d{1,2}\s*$/gm, " ").replace(/\(E\)/g, " ");
  let text = ""; const labels = [];
  raw.split(/(\b[1-5]\.(?:NS|CA|G|M|DA|RF|RC|W|CC)\.\d+\b)/).forEach((part, i) => {
    if (i % 2) labels.push({ code: part, at: text.length });
    else text = (text + " " + part).replace(/\s+/g, " ");
  });
  return (cache[file] = { text, labels });
}
function found(code) {
  const base = code.split(".").slice(0, 3).join(".");
  const file = (/\.(RF|RC|W)\./.test(code) ? "e" : "m") + code[0] + ".txt";
  if (!existsSync(path.join(docs, file))) return "no document";
  const { text, labels } = doc(file), [want, ...more] = S.TEXT[code].split(" … ");
  for (let i = text.indexOf(want); i >= 0; i = text.indexOf(want, i + 1)) {
    // the standard's own label is the last one before the wording's end, or the first one just after it starts
    const prev = [...labels].reverse().find((l) => l.at <= i), next = labels.find((l) => l.at > i);
    const own = (next && next.code === base && next.at - i < 700) || (prev && prev.code === base && i - prev.at < 900);
    // later pieces are parts of the same standard, further down
    if (own && more.every((m) => { const j = text.indexOf(m, i); return j >= 0 && j - i < 1500; })) return file;
  }
  return "";
}

const old = !before ? {} : Object.fromEntries(before.Q.realSkills().map((s) => [s.id, s.standard]));
const skills = now.Q.realSkills();
const FLAGGED = ["m2_time5", "m2_coins", "m2_arrays", "m3_area", "m3_perimeter", "m4_addsub", "m5_decPlace", "m5_order",
  "e1_rhyme", "e1_sight", "e3_affixes", "e3_affixwords"];
let pairs = 0;
say("skill | grade | old | new | match | standard text | source");
for (const sk of skills) {
  const have = Object.keys(sk.standards || {}).map(Number);
  if (String(have) !== String([...sk.grades].sort())) bad.push(`${sk.id}: codes for grades ${have}, skill has ${sk.grades}`);
  if (sk.standardsVersion !== "IN-2023") bad.push(`${sk.id}: no version`);
  if (sk.standard !== S.code(sk.id)) bad.push(`${sk.id}: standard differs from the table`);
  const lesson = now.Lessons.ALL[sk.id];
  if (!lesson) bad.push(`${sk.id}: no lesson`);
  else if (lesson.standard !== sk.standard) bad.push(`${sk.id}: lesson says ${lesson.standard}`);
  for (const g of have) {
    pairs++;
    if (sk.standards[g] !== null && !/^[1-5]\.(NS|CA|G|M|DA|RF|RC|W)\.\d+(\.[a-z])?$/.test(sk.standards[g])) bad.push(`${sk.id}:${g}: ${sk.standards[g]} is not a standard code`);
    const code = sk.standards[g], note = S.note(sk.id, g), closest = S.closest(sk.id, g);
    let src = "", words = "not in the 2023 list";
    // a note that only names the lettered part does not say what is missing
    if (closest && !note.replace(/^parts? [a-z](\.[IVX]+| to [a-z])?(;\s*|$)/, "")) bad.push(`${sk.id}:${g}: closest only, with no note`);
    // another grade's code can never be an exact match
    if (code && code[0] !== String(g) && !closest) bad.push(`${sk.id}:${g}: ${code} is another grade's code but not listed as closest`);
    if (code === null) { if (!note) bad.push(`${sk.id}: null without a note`); src = "-"; }
    else {
      words = S.TEXT[code] || "";
      if (!words) bad.push(`${code}: no text`);
      src = docs ? found(code) : "(not checked)";
      if (!src || src === "no document") { bad.push(`${code}: wording not found in the document`); src = "UNVERIFIED"; }
      else if (docs) src = `IDOE 2023 ${src[0] === "m" ? "Math" : "ELA"} grade ${code[0]} (${src})`;
    }
    say([sk.id, g, old[sk.id] || "?", code === null ? "null" : "IN " + code, code === null ? "none: " + note : (closest ? "closest" : "direct") + (note ? ": " + note : ""), words, src].join(" | "));
  }
}
if (skills.length !== 80) bad.push(`${skills.length} skills, expected 80`);
for (const key of [...S.CLOSEST, ...Object.keys(S.NOTES)]) {
  const [id, g] = key.split(":");
  if (!S.CODES[id] || (g && !(g in S.CODES[id]))) bad.push(`${key}: note or closest entry for no such skill and grade`);
}
for (const code of Object.keys(S.TEXT)) if (!Object.values(S.CODES).some((m) => Object.values(m).includes(code))) bad.push(`${code}: text but no skill uses it`);
for (const id of Object.keys(S.CODES)) if (!now.Q.byId[id]) bad.push(`${id}: in the table but not a skill`);
say("\nThe 12 codes the audit flagged:");
for (const id of FLAGGED) {
  const next = Object.values(now.Q.byId[id].standards).map((c) => (c ? "IN " + c : "null")).join(", ");
  say(`  ${id}: ${old[id] || "?"} -> ${next}`);
  if (before && next === old[id]) bad.push(`${id}: still ${old[id]}`);
}
console.log(`\n${skills.length} skills, ${pairs} skill-grade pairs, version ${S.version}, ${bad.length} problems${docs ? "" : " (wording not checked: no folder given)"}`);
for (const b of bad) console.log("  " + b);
process.exit(bad.length ? 1 : 0);

// Checks every word problem (js/skills/gen/word_*.js): part of `npm run verify`.
// Usage: node tests/check_words.mjs [story id ...] [--n 300] [--seed 1]     Exit code 1 = a problem is wrong, or the reading list is old.
//        node tests/check_words.mjs --doc      writes docs/content/word-problems-for-review.md: every story, its steps and wrong answers
// Makes N problems of every story at every size (1 to 4) and works each one again from the words a child reads, with its own arithmetic:
//   - KEY below says how each story is solved. It was written from the stories, not from their steps, so a wrong step cannot hide in both
//   - every step is done afresh; a two-step story has exactly two; each number of a step stands in the story at the place the
//     model points to, or is the first step's result, or a fact of FACT
//   - numbers that make sense: whole people and things, no more than a child would believe (SENSE), nothing under zero, exact sharing
//   - at most 10 words in a sentence for grades 1 and 2, 15 for 3 to 5; one question, at the end; no sentence starts with a digit
//   - one right choice, no two choices the same, every tagged wrong choice is what that mistake gives; no level or standard code anywhere
import fs from "node:fs";
import path from "node:path";
import { loadGame, ROOT } from "./lib/game.mjs";

const args = process.argv.slice(2), only = []; let N = 300, SEED = 1, DOC = false;
for (let i = 0; i < args.length; i++) { if (args[i] === "--n") N = +args[++i]; else if (args[i] === "--seed") SEED = +args[++i]; else if (args[i] === "--doc") DOC = true; else only.push(args[i]); }
const FILE = "docs/content/word-problems-for-review.md", GRADES = [1, 2, 3, 4, 5];

/* How each story is solved. a, b, c = the numbers in the order in which the story tells them, without the one nobody needs.
   Two calculations = two steps, the first one in brackets. */
const KEY = {
  1: { snowballs: "a+b", "cocoa-cups": "a-b", ducks: "a+b", skaters: "a-b", "more-carrots": "b-a", "birds-on-fence": "b+a", mittens: "a+b", "red-sleds": "a-b", "snowman-buttons": "a+b", "cookies-and-pies": "a-b", stickers: "a-b",
    "snowball-toss": "a+b", "soup-bowls": "a-b", "bell-and-ribbon": "a+b", icicles: "a-b", "melting-snow": "a-b", "sled-and-rest": "a+b", "spend-pennies": "a-b" },
  2: { "tree-lights": "a+b", "jar-of-buttons": "b-a", "stamps-given": "b+a", "coat-hooks": "a-b", "food-boxes": "a-b", "two-trees": "a-b", "scarf-and-hat": "a+b", "rope-cut": "a-b", "lodge-bus": "(a-b)+c", "melted-snowballs": "(a+b)-c",
    "shelf-of-books": "(a-b)+c", "star-cookies": "a-(b+c)", "pine-cones": "(a+b)+a", "team-points": "a-(b+c)", "shop-money": "(a-b)-c", "path-to-lodge": "a-(b+c)" },
  3: { "sled-seats": "a*b", "horse-carrots": "a/b", "muffin-rows": "a*b", "weekend-tickets": "a+b", "two-trails": "a-b", "ribbon-pieces": "a/b", "bags-of-cones": "(a*b)+c", "cookie-trays": "(a*b)-c", "marshmallow-cups": "(a+b)/c",
    "candle-tables": "(a-b)/c", "saving-for-sled": "a-(b+c)", "skates-and-pizza": "(a*b)+c", "glove-shop": "(a-b)-c", "snow-bricks": "(a+b)+a", "skating-practice": "(a*b)-c", "photo-pages": "(a/b)+c" },
  4: { "giant-snowman": "a*b", "laps-this-winter": "a/b", "snow-train": "a*b", "ski-classes": "a/b", "road-salt": "a+b", "storm-minutes": "a*60", "snow-globe-change": "c-(a*b)", "boxes-of-candles": "(a*b)-c", "ski-trip-vans": "(a+b)/c",
    "rope-for-swings": "(a-b)/c", "loaded-sled": "a+(b*c)", "food-drive": "a+(b*a)", "two-fir-trees": "(b*a)-a", "skating-time-left": "(a*60)-b", "crates-of-apples": "(a/b)*c", "stacks-of-chairs": "(a*b)/c" },
  5: { "sled-factory": "a*b", "cocoa-packets": "a/b", "ski-day": "a+b", "two-snowfalls": "a-b", "cups-of-cocoa": "a*b", "shared-sled": "b/a", "tickets-and-map": "(a*b)+c", "socks-change": "c-(a*b)", "cocoa-stand": "(a*b)-c",
    "rolls-and-buns": "(a+b)/c", "moving-books": "(a-b)/c", "snow-trucks": "(a*b)*c", "wrapping-machine": "(a/b)*c", "rope-in-centimeters": "(a*100)/b", "trail-left": "a-(b+c)", "clean-the-ice": "(a*b)-c" }
};
const FACT = { "storm-minutes": 60, "skating-time-left": 60, "rope-in-centimeters": 100 };
/* The most a child would believe, by the words after the number (the first line that fits counts). */
const SENSE = [[/^(more )?minutes/, 120], [/^hours/, 12], [/^days/, 31], [/^weeks/, 20], [/^years old/, 20], [/^inches (deep|melt|of snow)/, 20], [/^inches/, 60], [/^times/, 9], [/^miles long|^miles from/, 50], [/^kilometers/, 30], [/^centimeters of snow/, 25], [/^adults/, 60], [/^kids|^friends/, 130],
  [/^people/, 100], [/^(more )?(snowballs|boxes of food)/, 95], [/^tons/, 40], [/^dogs|^cats/, 6], [/^benches|^doors|^rooms/, 20]];
const MOST = { 1: 20, 2: 100, 3: 1000, 4: 10000, 5: 100000 }, WORDS = { 1: 10, 2: 10, 3: 15, 4: 15, 5: 15 };

const { SD } = loadGame({ seed: SEED }), W = SD.Words, Q = SD.Q, TAGS = SD.Model.TAGS;
/* Thousandths as whole numbers: exact for everything here. */
const K = 1000, mil = (t) => Math.round(+String(t).replace(/[$¢,]/g, "") * K);
const doOp = { "+": (x, y) => x + y, "-": (x, y) => x - y, "*": (x, y) => x * y / K, "/": (x, y) => x * K / y }, SIGN = { "+": "+", "−": "-", "×": "*", "÷": "/" };
/** Works "a-(b+c)" out: the value of each calculation, the one in brackets first. */
function solve(key, n) {
  const got = [], val = (t) => (t === "#" ? got[0] : /\d/.test(t) ? +t * K : n["abc".indexOf(t)]), one = (t) => { const [, x, op, y] = /^([abc#]|\d+)([-+*/])([abc#]|\d+)$/.exec(t); got.push(doOp[op](val(x), val(y))); };
  const m = /\(([^)]+)\)/.exec(key); if (m) one(m[1]); one(m ? key.replace(m[0], "#") : key);
  return got;
}
/** What a known mistake gives, worked out from KEY; null = any value will do (off the unit fact, a lost carry). */
function slips(tag, key, n) {
  const last = (op) => { const out = key.replace(/\([^)]+\)/, (m) => "_".repeat(m.length)), i = out.search(/[-+*/]/); return key.slice(0, i) + op + key.slice(i + 1); }, inner = (f) => key.replace(/\(([^)]+)\)/, (m, s) => f(s)), end = (k) => { const r = solve(k, n); return Math.abs(r[r.length - 1]); }, right = end(key);
  const parts = /\((.+)([-+*/])(.+)\)/.exec(key), rest = parts && key.replace(parts[0], "").replace(/[-+*/]/, ""), outer = parts && key.replace(parts[0], "").replace(/[^-+*/]/g, "");
  switch (tag) {
    case "added": return [end(last("+"))]; case "subtracted": return [end(last("-"))]; case "multiplied": return [end(last("*"))];
    case "added-at-end": return [end(last("+"))]; case "subtracted-at-end": return [end(last("-"))]; case "subtracted-not-divided": return [end(last("-"))];
    case "added-factors": return [end(last("+")), ...(parts ? [end(inner((s) => `(${s.replace("*", "+")})`))] : [])];
    case "wrong-first-step": return [end(inner((s) => `(${s.replace(/[-+]/, (o) => (o === "+" ? "-" : "+"))})`))];
    case "skipped-first-step": return [end(key.replace(parts[0], parts[1])), end(key.replace(parts[0], parts[3]))];
    case "added-all": return [end(key.replace(/[-*/]/g, "+"))];
    case "wrong-order": return [[parts[1], parts[3]], [parts[3], parts[1]]].flatMap(([x, y]) => [`${x}${parts[2]}(${y}${outer}${rest})`, `(${rest}${outer}${x})${parts[2]}${y}`]).map(end);
    case "stopped-early": return [solve(key, n)[0]]; case "off-by-one": return [right - K, right + K];
    default: return null;
  }
}
const plain = (h) => h.replace(/<[^>]*>/g, "").replace(/&#39;/g, "'").replace(/&amp;/g, "&");
const sentences = (t) => t.split(/(?<=[.?!])\s+/), numbersIn = (t) => t.match(/\$?\d+(?:,\d{3})*(?:\.\d+)?¢?/g) || [];

function check(g, t, size, q, bad) {
  const story = plain(q.body), all = `${story} ${q.title}`, M = q.model, x = M.quantities.filter((c) => c.extra), two = /\(/.test(KEY[g][t.id]), steps = M.steps;
  if (q.story !== story) bad("the story on the card is not the one its numbers point into");
  /* the words */
  if (sentences(story).some((s) => !/^[A-Z]/.test(s) || !/\.$/.test(s)) || /\?/.test(story) || !/^[A-Z][^?.!]*\?$/.test(q.title.replace(/\d\.\d/g, ""))) bad("not sentences with one question at the end: " + all);
  sentences(all).forEach((s) => { const n = s.split(/\s+/).length; if (n > WORDS[g]) bad(`${n} words in a sentence: ${s}`); });
  if (/undefined|NaN|[{}|#@]|\s\s|\ba [aeiou]|(?<![.,\d])1 /.test(all)) bad("text: " + all);
  for (const s of [all, q.speak, q.explain, q.explainSay, ...steps.map((s) => s.ask), ...q.answers.map((a) => a.feedback || ""), q.template]) if (/\bgrade|\blevel\b|standard|\b[1-5]\.(NS|CA|G|M|DA)\b/i.test(s)) bad("tells the level: " + s);
  if (/[$¢×÷−{}]/.test(q.speak + q.explainSay)) bad("a sign is left in what is said: " + q.speak);
  /* the numbers of the story: each one is known to the model, at its place */
  const told = numbersIn(all), at = M.quantities.filter((c) => c.from === "text");
  if (told.length !== at.length || at.some((c) => !c.at || mil(all.slice(...c.at)) !== mil(c.value) || !told.includes(all.slice(...c.at)))) bad("a number is not where the model says");
  if (at.some((c) => !q.body.includes(`data-q="${c.id}">${all.slice(...c.at)}<`))) bad("a number is not marked on the card");
  if (x.length !== (size === 4 ? 1 : 0) || x.some((c) => steps.some((s) => s.args.includes(c.id)))) bad("the number nobody needs");
  const need = at.filter((c) => !c.extra).sort((p, r) => p.at[0] - r.at[0]); if (need.some((c) => !steps.some((s) => s.args.includes(c.id)))) bad("a number that is not marked as extra is never used");
  /* solved from the story */
  const v = need.map((c) => mil(all.slice(...c.at))), r = solve(KEY[g][t.id], v), key = q.answers.filter((a) => a.correct);
  if (key.length !== 1 || mil(key[0].text) !== r[r.length - 1] || Math.round(key[0].value * K) !== r[r.length - 1]) bad(`the answer is ${r[r.length - 1] / K}, marked right is ${key.map((a) => a.text)}`);
  if (steps.length !== (two ? 2 : 1) || r.length !== steps.length) bad(`${steps.length} steps`);
  /* each step again */
  const known = new Map(M.quantities.map((c) => [c.id, c]));
  steps.forEach((s, i) => {
    const vals = s.args.map((id) => { const c = known.get(id), before = steps.slice(0, i).find((p) => p.id === id); if (before) return mil(before.result); if (!c || c.from === "fact" && c.value !== FACT[t.id]) bad("a number from nowhere: " + id); return c ? mil(c.value) : NaN; });
    if (doOp[SIGN[s.op]](...vals) !== mil(s.result) || mil(s.result) !== r[i]) bad(`step ${i + 1} gives ${s.result}, not ${r[i] / K}`);
    if (i && !s.args.includes(steps[0].id)) bad("the last step does not use the first");
    if (!s.say.includes(` ${s.op} `) || !s.ask.endsWith("= ▢.")) bad("step text: " + s.say);
  });
  if (mil(M.answer) !== r[r.length - 1]) bad("the model's answer");
  /* sensible */
  const all_ = v.concat(r); if (all_.some((n) => !(n > 0) || n > MOST[g] * K || n % (g === 5 ? 10 : K))) bad(`a number that makes no sense: ${all_.map((n) => n / K)}`);
  if (g === 3 && steps.some((s, i) => /[×÷]/.test(s.op) && Math.max(r[i], ...s.args.map((id) => mil((known.get(id) || steps[0]).value ?? steps[0].result))) > 100 * K)) bad("multiplies beyond 100");
  at.forEach((c) => { const after = all.slice(c.at[1]).trim(), n = mil(all.slice(...c.at)) / K, rule = SENSE.find(([re]) => re.test(after)); if (rule && n > rule[1]) bad(`${n} ${after.split(" ")[0]}: more than a child would believe`); if (!Number.isInteger(n) && !/^\$/.test(all.slice(...c.at)) && !/^(kilometers|centimeters)/.test(after)) bad(`${n} ${after.slice(0, 20)}`); });
  /* the choices */
  const worth = q.answers.map((a) => mil(a.text)); if (q.answers.length !== (g <= 2 ? 3 : 4) || new Set(worth).size !== worth.length || worth.some((n) => !(n > 0))) bad("choices: " + q.answers.map((a) => a.text));
  if (new Set(q.answers.map((a) => (a.text.match(/[$¢]/) || [""])[0])).size > 1) bad("dollars and plain numbers among the choices");
  const wrong = q.answers.filter((a) => !a.correct); wrong.forEach((a) => { if (a.why && (!TAGS[a.why] || a.feedback !== TAGS[a.why])) bad("no sentence for " + a.why); });
  if (two && !wrong.some((a) => a.why === "stopped-early" && mil(a.text) === r[0])) bad("the first step alone is not among the choices");
  if (wrong.filter((a) => a.why === "extra-number").length !== (size === 4 ? 1 : 0)) bad("not one choice for the extra number");
  wrong.filter((a) => a.why === "extra-number").forEach((a) => { if (Math.abs(mil(a.text) - r[r.length - 1]) !== mil(x[0].value)) bad("the extra number's mistake"); });
  wrong.forEach((a) => { const w = a.why && slips(a.why, KEY[g][t.id], v); if (w && !w.some((n) => Math.abs(n - mil(a.text)) < 1)) bad(`${a.why} would give ${w.map((n) => n / K)}, not ${a.text}`); });
  if (q.speakChoices === false || !q.answers.every((a) => Q.choiceSay(a))) bad("a choice cannot be read aloud");
  return { set: v.join(), tagged: wrong.filter((a) => a.why).length };
}

if (DOC || !only.length) docCheck();
let failed = 0, total = 0; const lines = [], per = [], kinds = new Set();
if (!DOC) for (const g of GRADES) {
  const list = W.list(g), count = [0, 0]; let least = Infinity;
  const missing = Object.keys(KEY[g]).filter((id) => !list.some((t) => t.id === id)).concat(list.filter((t) => !KEY[g][t.id]).map((t) => t.id)); if (missing.length) { failed++; lines.push(`FAIL grade ${g}: stories and KEY differ: ${missing}`); }
  for (const t of list.filter((x) => KEY[g][x.id] && (!only.length || only.includes(x.id)))) {
    const errs = new Map(), sets = [], two = t.steps.length === 2; let wrong = 0, tagged = 0, items = 0; count[two ? 1 : 0]++; kinds.add(t.kind);
    for (const size of [1, 2, 3, 4]) {
      const seen = new Set();
      for (let i = 0; i < N; i++) {
        let hit = false; const note = (e) => { hit = true; const k = e.replace(/[\d.,]+/g, "#").slice(0, 40); if (!errs.has(k)) errs.set(k, `size ${size}: ${e}`); };
        try { const q = make(g, size, t.id), r = check(g, t, size, q, note); seen.add(r.set); tagged += r.tagged; } catch (e) { note(e.stack.split("\n").slice(0, 2).join(" ")); }
        items++; if (hit) wrong++;
      }
      sets.push(seen.size);
    }
    least = Math.min(least, ...sets); total += items; failed += wrong;
    lines.push(`${wrong ? "FAIL" : "ok  "} ${t.id.padEnd(20)} ${String(g).padStart(5)}  ${t.kind.padEnd(8)} ${two ? "two" : "one"} ${String(items).padStart(6)} ${String(wrong).padStart(8)}   ${sets.map((n) => String(n).padStart(3)).join(" ")} ${String(Math.round(tagged / items / (g <= 2 ? 2 : 3) * 100)).padStart(5)}%`);
    [...errs.values()].slice(0, 4).forEach((e) => lines.push("       " + e.slice(0, 220)));
  }
  per.push(`grade ${g}: ${count[0]} one-step, ${count[1]} two-step`);
}
/** Through the skill, as the game asks for it (the wording for the voice and the mistakes' sentences are added there), but a certain story. */
function make(g, size, id) { const own = W.make; W.make = (a, b) => own(a, b, id); try { return Q.byId[`m${g}_words`].make(g, size); } finally { W.make = own; } }

/* ---------- the reading list ---------- */
function docCheck() {
  const KIND = { join: "Join and separate", parts: "Part, part, whole", compare: "Compare", groups: "Equal groups and rows", measure: "Measurement, money and time" };
  const { SD: S2 } = loadGame({ seed: 19 }), out = [];
  const teach = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(ROOT, "content/error_tags.json"), "utf8")).map((x) => [x.id, x.teacher]));
  out.push("# Word problems: the reading list", "", "Made by `node tests/check_words.mjs --doc` from `js/skills/gen/word_*.js`; `npm run verify` fails when it is out of date. Do not edit it here: change the story and make it again.", "",
    "For the language reviewer and for the owner. Every story stands here once, with one example at each size: 1 small numbers, 2 middle, 3 full size for the grade, 4 full size with **one extra number that nobody needs** (in the story as *12*). Names and numbers change each time a child gets the story. On the card the question stands on top and the story under it; the voice reads the story first and the question last.", "",
    "Look for: a sentence a child could read in two ways, a second answer that could be defended, a step that names the wrong thing, a wrong choice whose reason does not fit, anything unkind or untrue.", "",
    "Indiana 2023: grade 1 is 1.CA.2, grade 2 is 2.CA.1, grade 3 is 3.CA.7 and 3.CA.2, grade 4 is 4.M.3 and 4.CA.5, grade 5 is 5.CA.2, 5.CA.10 and 5.M.1. Children never see these.", "");
  for (const g of GRADES) {
    const list = S2.Words.list(g); out.push(`## Grade ${g}`, "", `${list.filter((t) => t.steps.length === 1).length} one-step and ${list.filter((t) => t.steps.length === 2).length} two-step stories.`, "");
    for (const t of list) {
      out.push(`### ${t.id}`, "", `${KIND[t.kind]}, ${t.steps.length === 2 ? "two steps" : "one step"}`, "");
      for (const size of [1, 2, 3, 4]) {
        const own = S2.Words.make; S2.Words.make = (a, b) => own(a, b, t.id); const q = S2.Q.byId[`m${g}_words`].make(g, size); S2.Words.make = own;
        const x = q.model.quantities.find((c) => c.extra), text = x ? `${q.story.slice(0, x.at[0])}*${q.story.slice(...x.at)}*${q.story.slice(x.at[1])}` : q.story, key = q.answers.find((a) => a.correct);
        out.push(`${size}. ${text} **${q.title}**`, `   - Steps: ${q.model.steps.map((s) => s.say).join(" ")}`, `   - Right: ${key.text}. Wrong: ${q.answers.filter((a) => !a.correct).map((a) => `${a.text} (${a.why ? teach[a.why].replace(/\.$/, "").replace(/^./, (c) => c.toLowerCase()) : "a number close by"})`).join("; ")}`);
      }
      out.push("");
    }
  }
  const text = out.join("\n"), file = path.join(ROOT, FILE);
  if (DOC) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); console.log(`wrote ${FILE}`); }
  else if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== text) { console.log(`FAIL ${FILE} is out of date: node tests/check_words.mjs --doc`); process.exitCode = 1; }
}

if (!DOC) {
  console.log("     story                grade  kind     steps items failures   different number sets (sizes 1-4), wrong choices that are a known mistake");
  lines.forEach((x) => console.log(x));
  if (!only.length && kinds.size !== 5) { failed++; console.log("FAIL not all five kinds of story are used: " + [...kinds]); }
  console.log(`check_words: ${total} problems, ${failed} failures; ${per.join("; ")}`);
  if (failed) process.exitCode = 1;
}

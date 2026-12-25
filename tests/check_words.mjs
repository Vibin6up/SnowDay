// Checks every word problem (js/skills/gen/word_*.js): part of `npm run verify`.
// Usage: node tests/check_words.mjs [story id ...] [--n 300] [--seed 1]     Exit code 1 = a problem is wrong, or the reading list is old.
//        node tests/check_words.mjs --doc      writes docs/content/word-problems-for-review.md: every story, its steps and wrong answers
// Makes N problems of every story at every size (1 to 4) and works each one again from the words a child reads, with its own arithmetic:
//   - KEY below says how each story is solved. It was written from the stories, not from their steps, so a wrong step cannot hide in both
//   - every step is done afresh; a two-step story has exactly two; each number of a step stands in the story at the place the
//     model points to, or is the first step's result, or a fact of FACT
//   - numbers that make sense: whole people and things, no more than a child would believe (SENSE), nothing under zero, exact sharing
//   - at most 10 words in a sentence for grades 1 and 2, 15 for 3 to 5; one question, at the end; no sentence starts with a digit
//   - the question makes sense before the story is read (it stands above it); two names in a story do not look or sound alike
//   - one right choice, no two choices the same; no level or standard code anywhere
//   - what a child is told about a wrong choice is true for these numbers: slips() works out what the mistake gives, and refuses a tag it does
//     not know. No choice that cannot be in the story's world (WORLD): more left than there was, more change than was paid
//   - no word for a method of a later grade (tests/lib/slips.mjs)
//   - a wrong choice that stands in the story is told what it is there and what was asked, never "so close" or "not needed"; "so close" is only
//     for one off that no other mistake gives; "one sled too few" is on the right side; at most 100 of 1,000 misses get a general line
import fs from "node:fs";
import path from "node:path";
import { loadGame, ROOT } from "./lib/game.mjs";
import { noCarry, noTrade, tooEarly } from "./lib/slips.mjs";

const args = process.argv.slice(2), only = []; let N = 300, SEED = 1, DOC = false;
for (let i = 0; i < args.length; i++) { if (args[i] === "--n") N = +args[++i]; else if (args[i] === "--seed") SEED = +args[++i]; else if (args[i] === "--doc") DOC = true; else only.push(args[i]); }
const FILE = "docs/content/word-problems-for-review.md", GRADES = [1, 2, 3, 4, 5];

/* How each story is solved. a, b, c = the numbers in the order in which the story tells them, without the one nobody needs.
   Two calculations = two steps, the first one in brackets. */
const KEY = {
  1: { snowballs: "a+b", "milk-cups": "a-b", ducks: "a+b", skaters: "a-b", "more-sticks": "b-a", "birds-on-log": "b+a", mittens: "a+b", "red-sleds": "a-b", "snowman-dots": "a+b", "buns-and-pies": "a-b", stickers: "a-b",
    "more-snowballs": "a+b", "cups-for-kids": "a-b", "bell-and-pin": "a+b", "birds-on-roof": "a-b", "kids-in-snow": "b-a", "fewer-hats": "a-b", "two-ropes": "a-b", "melting-snow": "a-b", "sled-and-rest": "a+b", "spend-pennies": "a-b" },
  2: { "tree-lights": "a+b", "jar-of-shells": "b-a", "stamps-given": "b+a", "coat-hooks": "a-b", "food-boxes": "a-b", "two-trees": "a-b", "rocks-in-box": "a+b", "coat-and-hat": "a+b", "rope-cut": "a-b", "kids-on-bus": "(a-b)+c", "melted-snowballs": "(a+b)-c",
    "shelf-of-books": "(a-b)+c", "star-cookies": "a-(b+c)", "pine-cones": "(a+b)+a", "team-points": "a-(b+c)", "shop-money": "(a-b)-c", "path-to-pond": "a-(b+c)" },
  3: { "sled-seats": "a*b", "horse-carrots": "a/b", "muffin-rows": "a*b", "weekend-tickets": "a+b", "two-trails": "a-b", "ribbon-pieces": "a/b", "bags-of-cones": "(a*b)+c", "cookie-trays": "(a*b)-c", "marshmallow-cups": "(a+b)/c",
    "cups-on-tables": "(a-b)/c", "saving-for-sled": "a-(b+c)", "buy-both": "(a+b)-c", "skates-and-pizza": "(b*a)+c", "glove-shop": "(a-b)-c", "snow-bricks": "(a+b)+a", "skating-practice": "(b*a)-c", "cards-on-pages": "(a/b)+c" },
  4: { "huge-snowman": "b*a", "laps-this-winter": "a/b", "snow-train": "b*a", "times-as-many-shells": "a/b", "how-many-more-shells": "a-b", "ski-classes": "a/b", "road-salt": "a+b", "storm-minutes": "(a*60)+b", "mug-change": "c-(a*b)", "boxes-of-candles": "(a*b)-c", "ski-trip-vans": "(a+b)/c",
    "rope-for-swings": "(a-b)/c", "loaded-sled": "a+(b*c)", "cans-of-food": "a+(b*a)", "two-pine-trees": "(b*a)-a", "skating-time-left": "(a*60)-b", "boxes-of-apples": "(a/b)*c", "stacks-of-chairs": "(a*b)/c" },
  5: { "sled-shop": "b*a", "cocoa-packets": "a/b", "boxes-for-all": "a/b^", "buses-to-show": "a/b^", "rolls-left-over": "a%b", "strings-of-beads": "a/b_", "ski-day": "a+b", "two-snowfalls": "a-b", "cups-of-cocoa": "b*a", "shared-sled": "b/a", "tickets-and-map": "(a*b)+c", "socks-change": "c-(a*b)", "cocoa-stand": "(a*b)-c",
    "rolls-and-buns": "(a+b)/c", "moving-books": "(a-b)/c", "snow-trucks": "(a*b)*c", "wrapping-machine": "(a/b)*c", "rope-in-centimeters": "(a*100)/b", "trail-left": "a-(b+c)", "clean-the-ice": "(a*b)-c" }
};
/* The answer of these divisions counts groups; in the others it is the size of a share. */
const COUNTS = ["ribbon-pieces", "cocoa-packets", "times-as-many-shells", "rope-in-centimeters"];
/* What the answer can never be more than in the story's world: what there was, what was paid, the whole way. The rest have no such limit. */
const WORLD = { "milk-cups": "a", skaters: "a", "more-sticks": "b", "birds-on-roof": "a", "kids-in-snow": "b", "red-sleds": "a", "buns-and-pies": "a", "cups-for-kids": "a", "melting-snow": "a", "spend-pennies": "a", "fewer-hats": "a",
  "jar-of-shells": "b", "coat-hooks": "a", "food-boxes": "a", "rope-cut": "a", "kids-on-bus": "a+c", "melted-snowballs": "a+b", "shelf-of-books": "a", "star-cookies": "a", "team-points": "a", "shop-money": "a", "path-to-pond": "a",
  "horse-carrots": "a", "ribbon-pieces": "a", "cookie-trays": "a*b", "marshmallow-cups": "a+b", "cups-on-tables": "a", "saving-for-sled": "a", "buy-both": "a+b", "glove-shop": "a", "skating-practice": "a*b", "cards-on-pages": "a+c",
  "ski-classes": "a", "mug-change": "c", "boxes-of-candles": "a*b", "ski-trip-vans": "a+b", "rope-for-swings": "a", "skating-time-left": "a*60", "boxes-of-apples": "a", "stacks-of-chairs": "a*b", "two-pine-trees": "a*b", "times-as-many-shells": "a",
  "cocoa-packets": "a", "shared-sled": "b", "socks-change": "c", "cocoa-stand": "a*b", "rolls-and-buns": "a+b", "moving-books": "a", "rope-in-centimeters": "a*100", "trail-left": "a", "clean-the-ice": "a*b", "boxes-for-all": "a", "buses-to-show": "a", "rolls-left-over": "a", "strings-of-beads": "a" };
/* The mistake that a story with something left over is about. */
const KEEN = { "^": "left-some-out", _: "counted-part-group", "%": "gave-the-groups" };
/* Names are compared by sound: the first sound, and the ending. */
const ending = (n) => n.toLowerCase().replace(/(.)\1/g, "$1").replace(/y/g, "i").replace(/m$/, "n").slice(-2), start = (n) => ({ C: "K", Q: "K", J: "J" })[n[0]] || (/^Gi/.test(n) ? "J" : n[0]);
const FACT = { "storm-minutes": 60, "skating-time-left": 60, "rope-in-centimeters": 100 };
/* The most a child would believe, by the words after the number (the first line that fits counts). */
const SENSE = [[/^(more )?minutes/, 120], [/^hours/, 12], [/^days/, 31], [/^weeks/, 20], [/^years old/, 20], [/^inches (deep|melt|of snow)/, 20], [/^kids to an ice show/, 700], [/^inches/, 100], [/^times/, 9], [/^miles long|^miles from/, 50], [/^(more )?kilometers/, 30], [/^centimeters of snow/, 25], [/^grown-ups/, 60], [/^kids|^friends/, 130],
  [/^people up/, 98], [/^people/, 200], [/^(more )?(snowballs|boxes of food)/, 95], [/^tons/, 40], [/^dogs|^cats/, 6], [/^benches|^doors|^rooms/, 20]];
const MOST = { 1: 20, 2: 100, 3: 1000, 4: 10000, 5: 100000 }, WORDS = { 1: 10, 2: 10, 3: 15, 4: 15, 5: 15 };

const { SD } = loadGame({ seed: SEED }), W = SD.Words, Q = SD.Q, TAGS = SD.Model.TAGS;
/* Thousandths as whole numbers: exact for everything here. */
const K = 1000, mil = (t) => Math.round(+String(t).replace(/[$¢,]/g, "") * K);
const doOp = { "+": (x, y) => x + y, "-": (x, y) => x - y, "*": (x, y) => x * y / K, "/": (x, y) => x * K / y }, SIGN = { "+": "+", "−": "-", "×": "*", "÷": "/" };
/** Works "a-(b+c)" out: the value of each calculation, the one in brackets first. "a/b^" = divide, and one more for the rest; "a/b_" = only whole
    groups; "a%b" = what is left. */
function solve(key, n, abs) {
  if (/[%^_]/.test(key)) { const q = Math.floor(n[0] / n[1]) * K; return [q, key.endsWith("^") ? q + K : key.endsWith("_") ? q : n[0] % n[1]]; }
  const got = [], val = (t) => (t === "#" ? got[0] : /\d/.test(t) ? +t * K : n["abc".indexOf(t)]), one = (t) => { const [, x, op, y] = /^([abc#]|\d+)([-+*/])([abc#]|\d+)$/.exec(t); const v = doOp[op](val(x), val(y)); got.push(abs && !got.length ? Math.abs(v) : v); };
  const m = /\(([^)]+)\)/.exec(key); if (m) one(m[1]); one(m ? key.replace(m[0], "#") : key);
  return got;
}
/** What a known mistake gives, worked out from KEY and the story's numbers n (x = the extra one, or null). null = nobody can say: refused.
    "a*b" in KEY means a groups of b. */
function slips(tag, id, key, n, x) {
  const last = (op) => { const out = key.replace(/\([^)]+\)/, (m) => "_".repeat(m.length)), i = out.search(/[-+*/]/); return key.slice(0, i) + op + key.slice(i + 1); }, inner = (f) => key.replace(/\(([^)]+)\)/, (m, s) => f(s));
  const end = (k) => { const r = solve(k, n); return Math.abs(r[r.length - 1]); }, right = end(key), two = /\(/.test(key), told = n.concat(x == null ? [] : [x]), one = two || /[%^_]/.test(key) ? null : /^(.+)([-+*/])(.+)$/.exec(key), val = (t) => n["abc".indexOf(t)];
  const parts = /\((.+)([-+*/])(.+)\)/.exec(key), rest = parts && key.replace(parts[0], "").replace(/[-+*/]/, ""), outer = parts && key.replace(parts[0], "").replace(/[^-+*/]/g, "");
  if (/[%^_]/.test(key)) {                                     // something is left over
    const t = n[0] / K, b = n[1] / K, q = Math.floor(t / b), left = t % b, only = (k, ...l) => (key.endsWith(k) || k === "%" && /%/.test(key) ? l.map((v) => v * K) : []);
    return { "left-some-out": only("^", q), "counted-part-group": only("_", q + 1), "gave-the-groups": only("%", q), "gave-the-remainder": /%/.test(key) ? [] : [left * K], "subtracted-not-divided": [(t - b) * K], "off-by-one": [right - K, right + K], "extra-number": [right - x, right + x] }[tag] || null;
  }
  switch (tag) {
    case "put-together": case "added": return one && one[2] === "-" ? [end(last("+"))] : []; case "subtracted": return one && one[2] === "+" ? [end(last("-"))] : []; case "multiplied": return one && one[2] === "/" ? [end(last("*"))] : []; case "divided": return one && one[2] === "-" ? [end(last("/"))] : [];
    case "added-at-end": return outer === "-" ? [end(last("+"))] : []; case "subtracted-at-end": return outer === "+" ? [end(last("-"))] : []; case "subtracted-not-divided": return (outer || one[2]) === "/" ? [end(last("-"))] : [];
    case "added-factors": return [...((outer || one[2]) === "*" ? [end(last("+"))] : []), ...(parts && parts[2] === "*" ? [end(inner((s) => `(${s.replace("*", "+")})`))] : [])];
    case "one-group-off": return one && one[2] === "*" ? [right - val(one[3]), right + val(one[3])] : COUNTS.includes(id) ? [right - K, right + K] : id === "shared-sled" ? [n[1] / (n[0] / K - 1), n[1] / (n[0] / K + 1)] : [];
    case "group-size-off": return one && one[2] === "*" ? [right - val(one[1]), right + val(one[1])] : [];
    case "no-regroup": case "flipped-digits": { if (!one || one[2] !== (tag === "no-regroup" ? "+" : "-")) return []; const [a, b] = [one[1], one[3]].map((t) => val(t) / 10); return [(tag === "no-regroup" ? noCarry : noTrade)(a, b) * 10]; }
    case "wrong-first-step": return parts && /[-+]/.test(parts[2]) ? [Math.abs(solve(inner((s) => `(${s.replace(/[-+]/, (o) => (o === "+" ? "-" : "+"))})`), n, true)[1])] : [];      // a child takes the smaller number from the bigger one
    case "skipped-first-step": return parts ? [end(key.replace(parts[0], parts[1])), end(key.replace(parts[0], parts[3]))] : [];
    case "added-all": return [told.reduce((a, b) => a + b, 0)];
    case "wrong-order": return parts && !/\(/.test(rest) ? [[parts[1], parts[3]], [parts[3], parts[1]]].flatMap(([p, r]) => [`${p}${parts[2]}(${r}${outer}${rest})`, ...(outer === "+" ? [`(${rest}${outer}${p})${parts[2]}${r}`] : [])]).map(end) : [];
    case "stopped-early": return two ? [solve(key, n)[0]] : []; case "off-by-one": return [right - K, right + K];
    case "extra-number": return x == null ? [] : [right - x, right + x]; case "story-number": return told;
    case "one-hour-only": return /60/.test(key) ? [end(key.replace(/\(a\*60\)/, "60"))] : [];
    case "wrong-unit-fact": return ({ "storm-minutes": [100], "skating-time-left": [100], "rope-in-centimeters": [10, 1000] }[id] || []).map((f) => end(key.replace(/\b(60|100)\b/, String(f))));
    default: return null;
  }
}
const NAMES = new Set(SD.Words.NAMES);
/* Mistakes whose value can also be one off: then that is what happened, not a slip. */
const OTHERS = ["added", "put-together", "subtracted", "stopped-early", "added-at-end", "subtracted-at-end", "one-group-off", "gave-the-remainder", "left-some-out", "counted-part-group", "gave-the-groups", "extra-number"];
/* Tags whose sentence is made from the story's own words. */
const OWN = { "story-number": /./, "one-group-off": /^That is one [a-z ]+ too (few|many)\.$|^That shares the price with one friend too (few|many)\.$/, "group-size-off": /^That is one [a-z]+ too (few|many|little|much) (on|in|for) each [a-z ]+\.$/, "added-factors": /^You added\. [A-Z][^.]+\.$/ };
const plain = (h) => h.replace(/<[^>]*>/g, "").replace(/&#39;/g, "'").replace(/&amp;/g, "&");
const sentences = (t) => t.split(/(?<=[.?!])\s+/), numbersIn = (t) => t.match(/\$?\d+(?:,\d{3})*(?:\.\d+)?¢?/g) || [];

const soft = (s) => (typeof s === "string" ? s.replace(/\u00A0/g, " ") : s);
/* Words a reason may use beside those of the sentence its number stands in. */
const SMALL = /^(is|are|there|how|many|much|more|fewer|what|first|now|at|in|all|the|a|has|had|have|than|to|on|of|and|left|long|tall|deep|still|cost|costs|put|puts|makes|years|old|one|both|kids)$/;
const stem = (w) => w.toLowerCase().replace(/[^a-z]/g, "").replace(/(ing|es|s)$/, "");
/** What is said of a wrong choice that stands in the story: which number it is there, and what was asked. "" when true. */
function copied(a, story, title, at) {
  const m = /^(\S+) is (.+)\. The question asks (.+)\.$/.exec(a.feedback || ""); if (!m) return "does not say what the number is in the story, and what the question asks";
  if (m[1] !== a.text) return `speaks of ${m[1]}`;
  const own = sentences(story).find((s, i, l) => { const from = l.slice(0, i).join(" ").length + (i ? 1 : 0); return at[0] >= from && at[0] < from + s.length; }), has = (text) => new Set(text.split(/\s+/).map(stem));
  const strange = (part, text) => part.split(/\s+/).filter((w) => !SMALL.test(w.toLowerCase()) && !has(text).has(stem(w)));
  const x = strange(m[2], own), y = strange(m[3], title); if (x.length) return `calls it "${m[2]}", but its sentence is "${own}"`; if (y.length) return `says the question asks ${m[3]}, but it is "${title}"`;
  return /first/.test(m[2]) && /\b[Nn]ow\b/.test(own) || / now$/.test(m[2]) && !/\b[Nn]ow\b/.test(own) ? `"${m[2]}" is the wrong time for "${own}"` : "";
}
function check(g, t, size, q0, bad) {
  const q = { ...q0, body: soft(q0.body), story: soft(q0.story), explain: soft(q0.explain), speak: soft(q0.speak), model: { ...q0.model, steps: q0.model.steps.map((s) => ({ ...s, say: soft(s.say), ask: soft(s.ask) })) } };
  if (/[\d¢] [a-z]/.test(plain(q0.body))) bad("a number may be cut from its word: " + plain(q0.body));
  const story = plain(q.body), all = `${story} ${q.title}`, M = q.model, x = M.quantities.filter((c) => c.extra), rest = (/[%^_]/.exec(KEY[g][t.id]) || [])[0], two = /\(/.test(KEY[g][t.id]) || !!rest, steps = M.steps;
  if (q.story !== story) bad("the story on the card is not the one its numbers point into");
  /* the words */
  if (sentences(story).some((s) => !/^[A-Z]/.test(s) || !/\.$/.test(s)) || /\?/.test(story) || !/^[A-Z][^?.!]*\?$/.test(q.title.replace(/\d\.\d/g, ""))) bad("not sentences with one question at the end: " + all);
  sentences(all).forEach((s) => { const n = s.split(/\s+/).length; if (n > WORDS[g]) bad(`${n} words in a sentence: ${s}`); });
  if (/\b(they|them|their|he|she|his|her|that|this|these|those|it)\b/i.test(q.title)) bad("the question points at a story not read yet: " + q.title);
  const names = [...new Set((all.match(/\b[A-Z][a-z]+/g) || []).filter((w) => NAMES.has(w)))]; if (names.length > 2 || names.length === 2 && (start(names[0]) === start(names[1]) || ending(names[0]) === ending(names[1]))) bad("names that look alike: " + names);
  for (const s of [all, q.explain, q.explainSay, ...steps.map((s) => s.ask), ...q.answers.map((a) => a.feedback || "")]) { const w = tooEarly(s, g); if (w) bad(`the word "${w}" comes in a later grade`); }
  if (x.length) { const l = sentences(story), i = l.findIndex((s, n) => x[0].at[0] < l.slice(0, n + 1).join(" ").length), after = l[i + 1]; if (after && /\b(it|they|them|that|its|their)\b/i.test(after) && !/^They (wait|use)/.test(after)) bad(`"${after}" points past the extra sentence`); }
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
  if (r.length === 2 && told.map(mil).includes(r[0])) bad("the first result is a number of the story as well");
  if (rest) {
    const [d, e] = steps, q0 = r[0] / K, left = v[0] % v[1] / K;
    if (d.op !== "divide" || d.result.q !== q0 || d.result.r !== left || !(left > 0 && left < v[1] / K) || d.args.map((id) => mil(known.get(id).value)).join() !== v.join()) bad("the division with a remainder: " + d.say);
    if (e.op !== { "^": "up", _: "full", "%": "left" }[rest] || e.args.join() !== d.id || mil(e.result) !== r[1]) bad("what the remainder does to the answer: " + e.say);
    if (!d.say.includes(` = ${q0} R${left}.`) || !d.ask.endsWith("= ▢.") || !e.ask.endsWith("▢.")) bad("step text: " + d.say + e.say);
  } else steps.forEach((s, i) => {
    const vals = s.args.map((id) => { const c = known.get(id), before = steps.slice(0, i).find((p) => p.id === id); if (before) return mil(before.result); if (!c || c.from === "fact" && c.value !== FACT[t.id]) bad("a number from nowhere: " + id); return c ? mil(c.value) : NaN; });
    if (doOp[SIGN[s.op]](...vals) !== mil(s.result) || mil(s.result) !== r[i]) bad(`step ${i + 1} gives ${s.result}, not ${r[i] / K}`);
    if (i && !s.args.includes(steps[0].id)) bad("the last step does not use the first");
    if (!s.say.includes(` ${s.op} `) || !s.ask.endsWith("= ▢.")) bad("step text: " + s.say);
  });
  if (mil(M.answer) !== r[r.length - 1]) bad("the model's answer");
  /* sensible */
  const all_ = v.concat(r); if (all_.some((n) => !(n > 0) || n > MOST[g] * K || n % (g === 5 ? 10 : K))) bad(`a number that makes no sense: ${all_.map((n) => n / K)}`);
  if (g === 3 && steps.some((s, i) => /[×÷]/.test(s.op) && Math.max(r[i], ...s.args.map((id) => mil((known.get(id) || steps[0]).value ?? steps[0].result))) > 100 * K)) bad("multiplies beyond 100");
  at.forEach((c) => { const after = all.slice(c.at[1]).trim(), n = mil(all.slice(...c.at)) / K, rule = SENSE.find(([re]) => re.test(after)); if (rule && n > rule[1]) bad(`${n} ${after.split(" ")[0]}: more than a child would believe`); if (!Number.isInteger(n) && !/^\$/.test(all.slice(...c.at)) && !/^(more )?(kilometers|centimeters)/.test(after)) bad(`${n} ${after.slice(0, 20)}`); });
  /* the choices */
  const worth = q.answers.map((a) => mil(a.text)); if (q.answers.length !== (g <= 2 ? 3 : 4) || new Set(worth).size !== worth.length || worth.some((n) => !(n > 0))) bad("choices: " + q.answers.map((a) => a.text));
  if (new Set(q.answers.map((a) => (a.text.match(/[$¢]/) || [""])[0])).size > 1) bad("dollars and plain numbers among the choices");
  const wrong = q.answers.filter((a) => !a.correct); wrong.forEach((a) => {
    const c = at.find((c) => mil(c.value) === mil(a.text)), near = Math.abs(mil(a.text) - r[r.length - 1]);
    if (c && a.why !== "story-number") bad(`${a.text} stands in the story, but the child is told "${a.feedback}"`);
    if (a.why === "story-number") { const no = c ? copied(a, story, q.title, c.at) : "is not in the story"; if (no) bad(`${a.text}: ${no}`); }
    if (/so close/i.test(a.feedback) && (a.why !== "off-by-one" || near !== K || OTHERS.some((w) => (slips(w, t.id, KEY[g][t.id], v, x.length ? mil(x[0].value) : null) || []).some((n) => Math.abs(n - mil(a.text)) < 1)))) bad(`praise for ${a.text}, which is more than a slip`);
    if (/not need|extra/i.test(a.feedback) && a.why !== "extra-number") bad(`"${a.feedback}" of a number that is needed`);
    const own = OWN[a.why] && OWN[a.why].test(a.feedback) || a.why === "skipped-first-step" && /^You left out [\w ]+\.$/.test(a.feedback), up = mil(a.text) > r[r.length - 1];
    if (a.why && !TAGS[a.why] || a.why && a.feedback !== TAGS[a.why] && !own) bad(`no sentence for ${a.why}: ${a.feedback}`);
    // "one sled too few": the side must be right, and the thing must be in the story
    const m = /^That is one (.+?) too (few|many|little|much)/.exec(a.feedback); if (m && (/few|little/.test(m[2]) === up || !new Set((story + " " + q.title).split(/\s+/).map(stem)).has(stem(m[1].split(" ").pop()).replace(/^dollar$/, "")) && !(m[1] === "dollar" && /\$/.test(story)) && !/^(person|inch|group)$/.test(m[1]))) bad(`"${a.feedback}" does not fit ${a.text}`);
    if (/one friend too (few|many)/.test(a.feedback) && /few/.test(a.feedback) !== up) bad(`"${a.feedback}" does not fit ${a.text}`);
  });
  if (two && !wrong.some((a) => rest ? a.why === KEEN[rest] : a.why === "stopped-early" && mil(a.text) === r[0])) bad("the mistake this story is about is not among the choices");
  if (wrong.filter((a) => a.why === "story-number").length > 1) bad("the answer is the only number that is not in the story");
  const most = WORLD[t.id] ? solve(WORLD[t.id].length > 1 ? WORLD[t.id] : WORLD[t.id] + "*1", v)[0] : Infinity; wrong.forEach((a) => { if (mil(a.text) > most) bad(`${a.text} cannot be: at most ${most / K} in this story`); });
  if (wrong.filter((a) => a.why === "extra-number").length !== (size === 4 ? 1 : 0)) bad("not one choice for the extra number");
  wrong.filter((a) => a.why === "extra-number").forEach((a) => { if (Math.abs(mil(a.text) - r[r.length - 1]) !== mil(x[0].value)) bad("the extra number's mistake"); });
  wrong.forEach((a) => {
    if (!a.why) { if (a.feedback !== SD.Model.PLAIN) bad("a choice that no known mistake gives says more than the plain line: " + a.feedback); return; }
    const w = slips(a.why, t.id, KEY[g][t.id], v, x.length ? mil(x[0].value) : null);
    if (!w) bad(`nobody can work out what the mistake ${a.why} gives`); else if (!w.some((n) => Math.abs(n - mil(a.text)) < 1)) bad(`not true: ${a.why} would give ${w.length ? w.map((n) => n / K).join(" or ") : "nothing here"}, not ${a.text}`);
  });
  if (q.speakChoices === false || !q.answers.every((a) => Q.choiceSay(a))) bad("a choice cannot be read aloud");
  wrong.forEach((a) => { const w = WHY[g] = WHY[g] || { all: 0, plain: 0 }; w.all++; if (!a.why || a.feedback === TAGS["story-number"]) w.plain++; });
  return { set: v.join(), tagged: wrong.filter((a) => a.why).length };
}

const WHY = {};      // per grade: how many wrong choices get only a line that says nothing about them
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
  out.push("# Word problems: the reading list", "", "Made by `node tests/check_words.mjs --doc` from `js/skills/gen/word_*.js`; `npm run verify` fails when it is out of date. Do not edit it here: change the story and make it again.", "",
    "For the language reviewer and for the owner. Every story stands here once, with one example at each size: 1 small numbers, 2 middle, 3 full size for the grade, 4 full size with **one extra number that nobody needs** (in the story as *12*). Names and numbers change each time a child gets the story. On the card the question stands on top and the story under it; the voice reads the question, the story and the question once more.", "",
    "Look for: a sentence a child could read in two ways, a second answer that could be defended, a step that names the wrong thing, a wrong choice whose reason does not fit, anything unkind or untrue.", "",
    "Indiana 2023: grade 1 is 1.CA.2, grade 2 is 2.CA.1, grade 3 is 3.CA.7 and 3.CA.2, grade 4 is 4.M.3 and 4.CA.5, grade 5 is 5.CA.2, 5.CA.10 and 5.M.1. Children never see these.", "");
  for (const g of GRADES) {
    const list = S2.Words.list(g); out.push(`## Grade ${g}`, "", `${list.filter((t) => t.steps.length === 1).length} one-step and ${list.filter((t) => t.steps.length === 2).length} two-step stories.`, "");
    for (const t of list) {
      out.push(`### ${t.id}`, "", `${KIND[t.kind]}, ${t.steps.length === 2 ? "two steps" : "one step"}`, "");
      for (const size of [1, 2, 3, 4]) {
        const own = S2.Words.make; S2.Words.make = (a, b) => own(a, b, t.id); const q = S2.Q.byId[`m${g}_words`].make(g, size); S2.Words.make = own;
        const x = q.model.quantities.find((c) => c.extra), text = x ? `${q.story.slice(0, x.at[0])}*${q.story.slice(...x.at)}*${q.story.slice(x.at[1])}` : q.story, key = q.answers.find((a) => a.correct);
        out.push(`${size}. ${text} **${q.title}**`, `   - Steps: ${q.model.steps.map((s) => s.say).join(" ")}`, `   - Right: ${key.text}. Wrong: ${q.answers.filter((a) => !a.correct).map((a) => `${a.text} (“${a.feedback}”)`).join(" ")}`);
      }
      out.push("");
    }
  }
  const text = soft(out.join("\n")), file = path.join(ROOT, FILE);
  if (DOC) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); console.log(`wrote ${FILE}`); }
  else if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== text) { console.log(`FAIL ${FILE} is out of date: node tests/check_words.mjs --doc`); process.exitCode = 1; }
}

if (!DOC) {
  console.log("     story                grade  kind     steps items failures   different number sets (sizes 1-4), wrong choices that are a known mistake");
  lines.forEach((x) => console.log(x));
  const share = GRADES.filter((g) => WHY[g]).map((g) => [g, Math.round(WHY[g].plain / WHY[g].all * 1000)]);
  console.log("of 1,000 misses, so many get only a general line: " + share.map(([g, n]) => `grade ${g} ${n}`).join(", ")); share.forEach(([g, n]) => { if (n > 100 && !only.length) { failed++; console.log(`FAIL grade ${g}: more than 100 of 1,000 misses get only a general line`); } });
  if (!only.length && kinds.size !== 5) { failed++; console.log("FAIL not all five kinds of story are used: " + [...kinds]); }
  console.log(`check_words: ${total} problems, ${failed} failures; ${per.join("; ")}`);
  if (failed) process.exitCode = 1;
}

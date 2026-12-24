// Counts, over many random items, the faults named in RnD/reviews/L-19-language-review-1.md.
// Usage: node count_issues.mjs <repo root> [--n 400]
import path from "node:path";
import { pathToFileURL } from "node:url";
const root = path.resolve(process.argv[2]), ni = process.argv.indexOf("--n"), n = ni < 0 ? 400 : +process.argv[ni + 1];
const { loadGame } = await import(pathToFileURL(path.join(root, "tests/lib/game.mjs")).href);
const { SD } = loadGame({ seed: 5 }), W = SD.Words, Q = SD.Q;
const make = (g, s, id) => { const own = W.make; W.make = (x, y) => own(x, y, id); try { return Q.byId[`m${g}_words`].make(g, s); } finally { W.make = own; } };
const C = {}, ex = {}, all = {}, hit = (k, g, id, q, extra) => { k = `${k}`; C[k] ??= {}; C[k][`G${g} ${id}`] = (C[k][`G${g} ${id}`] || 0) + 1; ex[k] ??= `${q.story} ${q.title} [${extra}]`; };
const num = (t) => +t.replace(/[$¢,]/g, ""), eq = (a, b) => Math.abs(a - b) < 1e-6, words = {};
for (const g of [1, 2, 3, 4, 5]) for (const t of W.list(g)) for (const size of [1, 2, 3, 4]) for (let i = 0; i < n; i++) {
  const q = make(g, size, t.id), M = q.model, told = M.quantities.filter((x) => x.from === "text"), need = told.filter((x) => !x.extra).map((x) => +x.value), key = num(q.answers.find((a) => a.correct).text);
  all[`G${g} ${t.id}`] = 4 * n;
  if (M.steps.length === 2 && told.some((x) => eq(+x.value, +M.steps[0].result))) hit("first step's result is also a number of the story", g, t.id, q, M.steps.map((s) => s.say).join(" "));
  const [s1] = M.steps, val = (id) => +M.quantities.find((x) => x.id === id).value;
  for (const a of q.answers.filter((x) => !x.correct)) {
    const v = num(a.text), show = `right ${key}, wrong ${a.text}: ${a.feedback || ""}`;
    // one-group-off is true only when the miss is one whole group: the size of a group for x, one group for "how many groups"
    if (a.why === "one-group-off" && M.steps.length === 1 && s1.op === "×") { const lead = t.steps[0]; const [x, y] = [val(s1.args[0]), val(s1.args[1])];
      if (s1.args.every((id) => M.quantities.find((z) => z.id === id).from === "text") && !eq(Math.abs(v - key), y) && !eq(x, y)) hit("'one group off' but the miss is not a whole group (x)", g, t.id, q, show + ` (${lead[3]}: ${x} groups of ${y})`); }
    if (a.why === "one-group-off" && M.steps.length === 1 && s1.op === "÷" && ["horse-carrots", "ski-classes", "shared-sled", "laps-this-winter"].includes(t.id)) hit("'one group off' where the answer is the size of a share (÷)", g, t.id, q, show);
    if (a.why === "added-all" && !eq(v, told.reduce((p, x) => p + +x.value, 0))) hit("'You added all the numbers' is not the sum of the story's numbers", g, t.id, q, show);
    if (["no-regroup", "flipped-digits"].includes(a.why) && g === 1) hit("grade 1: carry/trade sentence", g, t.id, q, show);
    if (a.why === "no-regroup" && v < Math.max(...need)) hit("no-regroup choice smaller than a number that was added", g, t.id, q, show);
    if (["snow-globe-change", "socks-change"].includes(t.id) && a.why === "wrong-order") hit("change bigger than what was paid (wrong-order)", g, t.id, q, show);
    if (/\d{4,}/.test(a.text)) hit("thousands without a comma", g, t.id, q, show);
    if (a.why === "added-factors" && need.some((x) => eq(x, v))) hit("added-factors gives back a story number", g, t.id, q, show);
    if (need.length && a.why && need.some((x) => eq(x, v))) hit("a wrong choice is just a number of the story", g, t.id, q, show);
  }
  const names = [...new Set(q.story.match(/\b[A-Z][a-z]+\b/g))]; const two = t.story.includes("{B}") || t.ask.includes("{B}");
  if (two) { const nm = [...(q.story + " " + q.title).matchAll(/\b[A-Z][a-z]{1,6}\b/g)].map((m) => m[0]).filter((x) => /^(Ana|Ben|Cam|Dev|Eli|Finn|Gia|Ida|Jin|Kim|Leo|Lin|Max|Mia|Nia|Omar|Rosa|Sam|Tess|Zoe|Amara|Bruno|Carmen|Diego|Elena|Farid|Greta|Hana|Isaac|Jada|Kofi|Lucia|Mateo|Nadia|Oscar|Priya|Quinn|Ravi|Sofia|Theo|Uma|Victor|Wren|Yusuf)$/.test(x)); const u = [...new Set(nm)];
    C._two = (C._two || 0) + 1; if (u.length === 2 && (u[0][0] === u[1][0] || u[0].slice(-2) === u[1].slice(-2))) hit("two names with the same first letter or the same last two letters", g, t.id, q, u.join("/")); }
  if (i === 0 && size === 3 && /\b(they|that|them|it|the two|the day|the tall tree|the old tree)\b/i.test(q.title)) hit("question on top leans on a word the child has not read yet", g, t.id, q, q.title);
  const w = (words[g] ??= { s: 0, w: 0, long: 0 }); (q.story + " " + q.title).split(/(?<=[.?!])\s+/).forEach((s) => { const k = s.split(/\s+/).length; w.s++; w.w += k; w.long = Math.max(w.long, k); });
}
for (const [k, v] of Object.entries(C)) { if (k === "_two") { console.log("items with two names:", v); continue; } const e = Object.entries(v).sort((a, b) => b[1] - a[1]); console.log(`\n${k}: ${e.reduce((p, x) => p + x[1], 0)} times in ${e.length} stories\n  ${e.slice(0, 24).map(([id, c]) => `${id} ${c}/${all[id]}`).join(", ")}\n  e.g. ${ex[k]}`); }
console.log("\nwords per sentence", Object.entries(words).map(([g, w]) => `G${g} mean ${(w.w / w.s).toFixed(1)} max ${w.long}`).join("; "));

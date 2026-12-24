// Prints random word problems for a teacher to read, and counts what a reader should look at.
// Usage: node sample_words.mjs <repo root> [--n 12] [--seed 77] [--grade g] [--id story] [--scan 1500]
//   reading mode: every template x size 1-4 x n items: story, question, choices, key, tags, feedback, steps, spoken text.
//   --scan N: no items; per template, how often each mistake tag shows, distinct number sets, and pattern hits.
import path from "node:path";
import { pathToFileURL } from "node:url";
const a = process.argv.slice(2), root = path.resolve(a[0]), opt = (k, d) => { const i = a.indexOf("--" + k); return i < 0 ? d : a[i + 1]; };
const { loadGame } = await import(pathToFileURL(path.join(root, "tests/lib/game.mjs")).href);
const { SD } = loadGame({ seed: +opt("seed", 77) }), W = SD.Words, Q = SD.Q, n = +opt("n", 12), scan = +opt("scan", 0);
const make = (g, size, id) => { const own = W.make; W.make = (x, y) => own(x, y, id); try { return Q.byId[`m${g}_words`].make(g, size); } finally { W.make = own; } };
for (const g of [1, 2, 3, 4, 5]) {
  if (opt("grade") && +opt("grade") !== g) continue;
  for (const t of W.list(g)) {
    if (opt("id") && opt("id") !== t.id) continue;
    if (!scan) console.log(`\n#### G${g} ${t.id} [${t.kind}, ${t.steps.length} step]`);
    for (const size of [1, 2, 3, 4]) {
      const tags = {}, sets = new Set();
      for (let i = 0; i < (scan || n); i++) {
        const q = make(g, size, t.id), key = q.answers.find((x) => x.correct);
        if (scan) { q.answers.filter((x) => !x.correct).forEach((x) => { tags[x.why || "(near)"] = (tags[x.why || "(near)"] || 0) + 1; }); sets.add(q.model.quantities.filter((x) => !x.extra).map((x) => x.value).join()); continue; }
        console.log(`${size}.${i + 1} ${q.story} || ${q.title}\n   KEY ${key.text} | ${q.answers.filter((x) => !x.correct).map((x) => `${x.text} <${x.why || "near"}>`).join(" | ")}`);
        if (i === 0) console.log(`   STEPS ${q.model.steps.map((s) => s.say).join(" / ")}\n   ASK ${q.model.steps.map((s) => s.ask).join(" / ")}\n   EXPLAIN ${q.explain}\n   EXPLAINSAY ${q.explainSay}\n   SPEAK ${q.speak}\n   CHOICES SAID ${q.answers.map((x) => Q.choiceSay(x)).join("; ")}\n   FEEDBACK ${q.answers.filter((x) => x.why).map((x) => `${x.text}: ${x.feedback}`).join(" | ")}`);
      }
      if (scan) console.log(`G${g} ${t.id.padEnd(20)} size ${size} sets ${String(sets.size).padStart(4)}  ${Object.entries(tags).sort((x, y) => y[1] - x[1]).map(([k, c]) => `${k} ${Math.round(100 * c / scan)}%`).join(", ")}`);
    }
  }
}

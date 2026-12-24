// What the voice says: words heard before the choices, money with cents, remainders. Usage: node say_words.mjs <repo root>
import path from "node:path"; import { pathToFileURL } from "node:url";
const root = path.resolve(process.argv[2]), { loadGame } = await import(pathToFileURL(path.join(root, "tests/lib/game.mjs")).href), { SD } = loadGame({ seed: 8 }), Q = SD.Q, W = SD.Words;
const seen = new Set();
for (const g of [1, 2, 3, 4, 5]) { const l = [], near = [0, 0]; for (let i = 0; i < 3000; i++) { const q = Q.byId[`m${g}_words`].make(g, i % 4 + 1); l.push(q.speak.split(/\s+/).length);
  const k = +q.model.answer, w = q.answers.filter((a) => !a.correct).map((a) => a.value); near[1]++; if (w.some((x) => Math.abs(x - k + 0.1) < 1e-6) && w.some((x) => Math.abs(x - k - 0.1) < 1e-6)) near[0]++;
  for (const t of (q.speak + " | " + q.explainSay + " | " + q.answers.map((a) => a.text + " -> " + Q.choiceSay(a)).join(" | ")).split("|")) for (const [n, re] of [["cents 0x", /\d+ dollars and [1-9] cents/], ["under a dollar", /\$0\.\d\d ->/], ["one dollar", /\$1(\.\d\d)? ->/], ["remainder", /remainder/], ["thousands", /\d,\d{3} /], ["o'clock", /o.clock/], ["decimal", /\d\.\d+ (kilo|centi)/]]) if (re.test(t) && !seen.has(n)) { seen.add(n); console.log(`${n}: ${t.trim().slice(0, 260)}`); } }
  l.sort((a, b) => a - b); console.log(`G${g} words heard before the choices: median ${l[1500]}, most ${l[2999]}; the answer sits between 10 cents less and 10 cents more: ${near[0]} of ${near[1]}`); }
console.log(["$3.05", "$1", "$1.01"].map((x) => x).join(" "));

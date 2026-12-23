import { world, player } from "./h.mjs";
const root = process.argv[2], n = +process.argv[3], lag = +process.argv[4];
const one = (coins) => ({ players: [player(1, coins)], settings: { v: 3 } }); const coins = (W) => W.disk().players[0].coins;
const W = world({ root, save: one(0), lag, seed: n }); const tabs = Array.from({ length: n }, () => W.tab()); const out = []; let max = 0;
for (let round = 1; round <= 3; round++) {
  tabs.forEach((t) => t.S.addCoins(1));
  for (const s of [3, 20, 60, 120, 300]) { while (W.now % 1e12 < 0) {} const until = s; W.run((s - (out.last || 0)) * 1000, 50); out.last = s; max = Math.max(max, coins(W)); out.push(`${s}s:${coins(W)}`); }
  out.last = 0; out.push("|"); W.run(660000, 1000);
}
console.log(`n=${n} lag=${lag} all visible, 3 rounds of everyone +1 in the same instant (true ${n}, ${2 * n}, ${3 * n}): ${out.join(" ")} highest ${max} live ${[...new Set(tabs.map((t) => t.S.player.coins))]}`);

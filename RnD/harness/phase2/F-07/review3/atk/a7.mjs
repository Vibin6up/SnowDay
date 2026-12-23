import { world, player } from "./h.mjs";
const root = process.argv[2], n = +process.argv[3];
const one = (coins) => ({ players: [player(1, coins)], settings: { v: 3 } }); const coins = (W) => W.disk().players[0].coins; const out = [];
for (const lag of [0, 0.05, 0.3]) for (const gap of [0, 500]) for (const hide of [false, true]) {
  const W = world({ root, save: one(0), lag, seed: n + gap }); const tabs = Array.from({ length: n }, () => W.tab());
  tabs.forEach((t) => { t.S.addCoins(1); if (gap) W.run(gap); });
  if (hide) tabs.slice(1).forEach((t) => t.hide(true));
  W.run(3000); const c3 = coins(W); W.run(40000, 100); const c40 = coins(W); W.run(660000, 1000); const c12 = coins(W);
  tabs.forEach((t) => { t.S.addCoins(1); });   // everyone writes again after 11+ idle minutes, in the same instant
  W.run(20000, 50); tabs.forEach((t) => t.hidden && t.hide(false)); W.run(20000, 100);
  const end = coins(W); out.push(`${lag}/${gap}/${hide ? "h" : "v"}:${c3},${c40},${c12},${end}`);
}
console.log("n=" + n, "want", n, "x3 then", 2 * n, "|", out.join("  "));

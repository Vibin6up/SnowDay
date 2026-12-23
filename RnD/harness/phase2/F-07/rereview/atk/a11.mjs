import { world, player } from "./h.mjs";
const root = process.argv[2], n = +process.argv[3], lag = +process.argv[4], secs = +process.argv[5] || 20;
const one = (coins) => ({ players: [player(1, coins)], settings: { v: 3 } }); const coins = (W) => W.disk().players[0].coins;
const W = world({ root, save: one(0), lag, seed: n }); const tabs = Array.from({ length: n }, () => W.tab());
const writes = () => tabs.reduce((a, t) => a + t.writes, 0); const t0 = Date.now(); const per = [];
tabs.forEach((t) => { t.S.addCoins(1); }); tabs.slice(1).forEach((t) => t.hide(true));
let max = 0; for (let s = 0; s < secs; s++) { const w0 = writes(); W.run(1000); max = Math.max(max, coins(W)); per.push(writes() - w0); }
console.log(`n=${n} lag=${lag}, 1 visible + ${n - 1} hidden, each +1 | writes per simulated second: ${per.join(",")} | coins ${coins(W)} highest ${max} (true ${n}) | real ${Math.round((Date.now() - t0) / 1000)} s`);

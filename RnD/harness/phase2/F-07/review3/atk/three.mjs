import { world, player } from "./h2.mjs";
const root = process.argv[2];
const one = (coins) => ({ players: [player(1, coins)], settings: { v: 3 } });
const show = (W) => { const p = W.disk().players[0]; return `coins ${p.coins} owned ${JSON.stringify(p.owned)}`; };
// 1. the disk is full; the child buys a different 30-coin thing in each of three tabs (42 coins); then there is room again
for (const order of [[0, 1, 2], [2, 1, 0], [1, 2, 0]]) for (const lag of [0, 0.3]) {
  const W = world({ root, save: one(42), lag, seed: 4 }); const T = [W.tab(), W.tab(), W.tab()]; W.run(4000);
  W.full = true; const ok = [];
  ["pet:a", "pet:b", "pet:c"].forEach((it, i) => { ok.push(T[i].S.buy(it, 30)); W.run(1500); });
  const said = W.notices.map((n) => n.kind).join(",");
  W.run(5000); W.full = false; order.forEach((i) => { T[i].S.flush(); W.run(300); }); W.run(40000);
  const p = W.disk().players[0];
  console.log(`full disk, 3 tabs, write order ${order}, lag ${lag}: bought in memory ${ok}; told [${said}]; after: ${show(W)} => paid for ${p.owned.length * 30} with ${42 - p.coins} coins ${p.owned.length * 30 + p.coins === 42 ? "PASS" : "FAIL"}`);
}
// 2. no full disk: three tabs buy in the same instant (plain S.buy, as the shop does)
for (const lag of [0.2, 0.5]) for (const seed of [1, 2, 3, 4]) {
  const W = world({ root, save: one(42), lag, seed }); const T = [W.tab(), W.tab(), W.tab()]; W.run(4000);
  ["pet:a", "pet:b", "pet:c"].forEach((it, i) => { T[i].S.buy(it, 30); if (i < 2 && seed % 2) W.now += 1; }); W.run(40000);
  const p = W.disk().players[0];
  console.log(`same instant, 3 tabs, lag ${lag} seed ${seed}: ${show(W)} ${p.owned.length * 30 + p.coins === 42 ? "PASS" : "FAIL"}`);
}

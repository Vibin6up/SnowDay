import { world, player } from "./h.mjs";
const root = process.argv[2], NS = [+process.argv[3]], PART = process.argv[4];
const one = (coins, more) => ({ players: [player(1, coins, more)], settings: { v: 3 } });
const coins = (W) => W.disk().players[0].coins;
let fails = 0; const ok = (n, c, info) => { if (!c) fails++; console.log(c ? "PASS" : "FAIL", n, info === undefined ? "" : JSON.stringify(info)); };
// A: n tabs +1 each
if (PART === "A") for (const n of NS) for (const lag of [0, 0.05, 0.3, 0.9]) for (const gap of [0, 20, 500]) for (const hide of [false, true]) {
  const W = world({ root, save: one(0), lag, seed: n + gap }); const tabs = Array.from({ length: n }, () => W.tab());
  tabs.forEach((t) => { t.S.addCoins(1); if (gap) W.run(gap); });
  if (hide) tabs.slice(1).forEach((t) => t.hide(true));
  W.run(3000); const c3 = coins(W); W.run(40000); const c40 = coins(W); W.run(900000, 250); const c15 = coins(W);
  if (hide) { tabs.forEach((t) => t.hide(false)); W.run(5000); }
  const cf = coins(W), live = tabs.map((t) => t.S.player.coins);
  const good = c3 <= n && c40 <= n && c15 <= n && cf === n && live.every((x) => x === n);
  if (!good) ok(`A n=${n} lag=${lag} gap=${gap} hide=${hide}`, false, { c3, c40, c15, cf, live: [...new Set(live)] });
}
ok("A: 13/20/40 tabs matrix done", true);
// B: idle 11+ minutes, then write (clock moved, with and without timers running)
if (PART === "B") for (const n of NS) for (const lag of [0, 0.3]) for (const jump of [false, true]) {
  const W = world({ root, save: one(0), lag, seed: 7 }); const tabs = Array.from({ length: n }, () => W.tab());
  let sum = 0;
  for (let round = 0; round < 4; round++) {
    tabs.forEach((t) => { t.S.addCoins(1); sum++; W.run(40); });
    W.run(3000);
    if (jump) W.now += 11 * 60000 + round * 60000; else W.run(11 * 60000, 200);
    // half the tabs write immediately in the same instant after the idle
    tabs.forEach((t, i) => { if (i % 2) { t.S.addCoins(1); sum++; } });
    W.run(100); tabs.forEach((t, i) => { if (!(i % 2)) { t.S.addCoins(1); sum++; t.S.flush(); } });
    W.run(30000);
  }
  W.run(700000, 200);
  const c = coins(W); if (c !== sum) ok(`B n=${n} lag=${lag} jump=${jump}`, false, { c, sum });
}
ok("B: idle 11+ min matrix done", true);
console.log("FAILS", fails);

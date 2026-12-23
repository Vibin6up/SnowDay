const { world, pl } = require("./sim.js"); const root = process.argv[2] || "new";
let fails = 0; const ok = (n, c, info) => { if (!c) fails++; console.log(c ? "PASS" : "FAIL", n, info === undefined ? "" : JSON.stringify(info)); };
{ // sanity: two tabs earning
  const W = world(root); W.seed({ players: [pl(1, 0)], settings: { v: 3 } }); const a = W.tab({ pick: 0 }), b = W.tab({ pick: 0 });
  for (let i = 0; i < 50; i++) { a.S.addCoins(1); b.S.addCoins(2); W.run(70); }
  W.run(5000); ok("sim sanity: 50 + 100", W.disk().players[0].coins === 150, W.disk().players[0].coins);
}
{ // 13 writers within a minute after A's write
  const W = world(root); W.seed({ players: [pl(1, 0)], settings: { v: 3 } }); const a = W.tab({ pick: 0 });
  a.S.addCoins(10); W.run(100);
  for (let i = 0; i < 13; i++) { const b = W.tab({ pick: 0 }); b.S.addCoins(1); W.run(3000); b.close(); }
  W.run(5000); ok("A +10, then 13 fresh tabs +1 each within 40 s: 23", W.disk().players[0].coins === 23, W.disk().players[0].coins);
}
{ // same but slower than the 60 s log
  const W = world(root); W.seed({ players: [pl(1, 0)], settings: { v: 3 } }); const a = W.tab({ pick: 0 });
  a.S.addCoins(10); W.run(100);
  for (let i = 0; i < 13; i++) { const b = W.tab({ pick: 0 }); b.S.addCoins(1); W.run(6000); b.close(); }
  W.run(5000); ok("same over 78 s: 23", W.disk().players[0].coins === 23, W.disk().players[0].coins);
}
for (const n of [12, 13, 14, 20]) { // n tabs open at once, each earns 1
  const W = world(root); W.seed({ players: [pl(1, 0)], settings: { v: 3 } }); const tabs = []; for (let i = 0; i < n; i++) tabs.push(W.tab({ pick: 0 }));
  tabs.forEach((t) => { t.S.addCoins(1); W.run(500); });
  W.run(5000); const c5 = W.disk().players[0].coins; W.run(120000); const c = W.disk().players[0].coins;
  ok(n + " tabs open, each earns 1 coin (visible)", c === n, { after5s: c5, after2min: c });
}
for (const n of [13]) { // hidden tabs: no throttle
  const W = world(root); W.seed({ players: [pl(1, 0)], settings: { v: 3 } }); const tabs = []; for (let i = 0; i < n; i++) tabs.push(W.tab({ pick: 0 }));
  tabs.forEach((t) => { t.S.addCoins(1); W.run(500); }); tabs.slice(1).forEach((t) => t.hide(true));
  W.run(120000); const c = W.disk().players[0].coins;
  ok(n + " tabs, 12 hidden after earning 1 each", c === n, c);
}
console.log("FAILS", fails);

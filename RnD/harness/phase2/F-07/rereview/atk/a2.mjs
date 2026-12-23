import { world, player } from "./h.mjs";
const root = process.argv[2];
const one = (coins, more) => ({ players: [player(1, coins, more)], settings: { v: 3 } });
const coins = (W) => W.disk().players[0].coins;
let fails = 0; const ok = (n, c, info) => { if (!c) fails++; console.log(c ? "PASS" : "FAIL", n, info === undefined ? "" : JSON.stringify(info)); };
const MIN = 60000;
{ // C1: asleep with pending (unwritten) change past the cut-off, others keep writing
  for (const deliver of [true, false]) for (const n of [3, 13]) {
    const W = world({ root, save: one(0) }); const k = W.tab(), others = Array.from({ length: n }, () => W.tab());
    k.S.addCoins(1); W.run(3000); others.forEach((t) => { t.S.addCoins(1); W.run(100); }); W.run(3000);
    k.S.addCoins(5); k.frozen = true;                       // pending, timer not run
    for (let i = 0; i < 13; i++) { others.forEach((t) => t.S.addCoins(1)); W.run(MIN); }
    if (!deliver) k.queue = [];
    k.frozen = false; W.run(30000);
    const want = 1 + n + 5 + 13 * n; ok(`C1 asleep 13 min with unwritten +5 (events ${deliver ? "delivered on wake" : "dropped"}), n=${n}`, coins(W) === want, { got: coins(W), want, notices: W.notices.map((x) => x.kind) });
  }
}
{ // C2: asleep tab whose last WRITE was overwritten in a race, wakes after 13 min
  for (const sleep of [30000, 61000, 13 * MIN]) {
    const W = world({ root, save: one(0), lag: 0.000001 }); const k = W.tab(), b = W.tab();
    k.S.addCoins(1); k.S.flush(); b.events(); k.events(); W.run(3000);
    // race: both read the same text, k writes +5 then b writes +2 over it
    k.S.addCoins(5); b.S.addCoins(2); k.S.flush(); b.S.flush();   // b's view is stale -> overwrites k's write
    k.frozen = true;
    for (let t = 0; t < sleep; t += 20000) { W.run(20000, 200); b.events(); }
    k.frozen = false; k.events(); b.events(); W.run(5000); k.events(); b.events(); W.run(5000); k.events(); b.events();
    ok(`C2 raced write, then tab asleep ${sleep / 1000} s: 8 expected`, coins(W) === 8, { got: coins(W), kLive: k.S.player.coins, notices: W.notices.map((x) => x.kind) });
  }
}
{ // D: clock set backwards between two writes of K, then K pruned
  const W = world({ root, save: one(0) }); const k = W.tab(), b = W.tab();
  k.S.addCoins(10); k.S.flush(); W.run(100);               // write a at T
  W.now -= 11 * MIN;                                       // clock set back 11 minutes
  k.S.addCoins(1); k.S.flush(); W.run(100);                // write b at T-11min
  W.run(10 * MIN + 5000, 200);                             // K idle 10 min
  b.S.addCoins(1); b.S.flush(); W.run(30000);
  ok("D1 clock set back 11 min between a tab's writes, 10 min idle, other tab writes: 12", coins(W) === 12, { got: coins(W) });
}
{ // D2: clock back smaller amounts & forward
  for (const back of [1, 5, 9, 9.5, 10.5, 30, 600]) for (const idle of [0.5, 5, 10.2, 12]) {
    const W = world({ root, save: one(0) }); const k = W.tab(), b = W.tab(), c = W.tab(); let sum = 0;
    k.S.addCoins(10); sum += 10; k.S.flush(); W.run(100); b.S.addCoins(1); sum++; W.run(3000);
    W.now -= back * MIN;
    k.S.addCoins(1); sum++; k.S.flush(); W.run(100); c.S.addCoins(1); sum++; W.run(3000);
    W.run(idle * MIN, 200);
    b.S.addCoins(1); sum++; b.S.flush(); W.run(100); c.S.addCoins(1); sum++; c.S.flush(); W.run(30000);
    k.S.addCoins(1); sum++; W.run(30000);
    if (coins(W) !== sum) ok(`D2 back=${back}min idle=${idle}min`, false, { got: coins(W), sum });
  }
  ok("D2 matrix done", true);
}
{ // D3: clock forward jumps between writes
  for (const fwd of [1, 9, 11, 600]) {
    const W = world({ root, save: one(0), lag: 0.3 }); const tabs = Array.from({ length: 5 }, () => W.tab()); let sum = 0;
    for (let r = 0; r < 6; r++) { tabs.forEach((t) => { t.S.addCoins(1); sum++; }); W.run(500); W.now += fwd * MIN; tabs.forEach((t) => { t.S.addCoins(1); sum++; }); W.run(5000); }
    W.run(60000); if (coins(W) !== sum) ok(`D3 fwd=${fwd}`, false, { got: coins(W), sum });
  }
  ok("D3 done", true);
}
{ // E: tab reloaded mid-merge (killed right after a raced write, new tab opened)
  const W = world({ root, save: one(0), lag: 0.000001 }); const k = W.tab(), b = W.tab();
  k.S.addCoins(5); b.S.addCoins(2); k.S.flush(); b.S.flush(); k.kill(); const k2 = W.tab(); b.events(); k2.events(); W.run(5000); b.events(); k2.events(); W.run(5000);
  ok("E reload right after a raced write (kill, no pagehide): 7 if nothing lost", coins(W) === 7, { got: coins(W), notices: W.notices.map((x) => x.kind) });
  const W2 = world({ root, save: one(0), lag: 0.000001 }); const a = W2.tab(), c = W2.tab();
  a.S.addCoins(5); c.S.addCoins(2); a.S.flush(); c.S.flush(); a.close(); const a2 = W2.tab(); c.events(); a2.events(); W2.run(5000); c.events(); a2.events(); W2.run(5000);
  ok("E2 same with pagehide", coins(W2) === 7, { got: coins(W2) });
}
{ // F: replay by hand
  const W = world({ root, save: one(0) }); const a = W.tab(), b = W.tab();
  a.S.addCoins(10); a.S.flush(); W.run(500); const t1 = W.store.get("snowDay.v1");
  b.S.addCoins(5); b.S.flush(); W.run(500); const t2 = W.store.get("snowDay.v1");
  for (let i = 0; i < 5; i++) { a.fire("storage", { key: "snowDay.v1", newValue: t1 }); b.fire("storage", { key: "snowDay.v1", newValue: t1 }); a.fire("storage", { key: "snowDay.v1", newValue: t2 }); b.fire("storage", { key: "snowDay.v1", newValue: t2 }); W.run(3000); }
  ok("F1 old storage events replayed 5 times: 15", coins(W) === 15, { got: coins(W) });
  for (let i = 0; i < 5; i++) { W.store.set("snowDay.v1", t1); a.queue.push({ key: "snowDay.v1", newValue: t1 }); b.queue.push({ key: "snowDay.v1", newValue: t1 }); W.run(3000); a.S.addCoins(1); W.run(3000); }
  ok("F2 store put back to an old text 5 times (+1 each): 20", coins(W) === 20, { got: coins(W) });
  // strip w and replay
  const d = JSON.parse(t2); delete d.w; W.store.set("snowDay.v1", JSON.stringify(d)); W.run(5000); b.S.addCoins(1); W.run(5000);
  ok("F3 old-format copy of an older state put in: never more than 21", coins(W) <= 21, { got: coins(W) });
}
{ // G: two tabs with the same tab id (forced)
  const W = world({ root, save: one(0) }); const a = W.tab({ uid: "sameid" }), b = W.tab({ uid: "sameid" });
  for (let i = 0; i < 5; i++) { a.S.addCoins(1); a.S.flush(); W.run(300); }
  b.S.addCoins(1); b.S.flush(); W.run(10000);
  ok("G same tab id forced in two tabs: 6", coins(W) === 6, { got: coins(W) });
}
{ // I: storage cleared in one tab
  const W = world({ root, save: one(0) }); const a = W.tab(), b = W.tab();
  a.S.addCoins(10); W.run(3000); b.S.addCoins(1); W.run(3000);
  W.store.clear(); a.queue.push({ key: null, newValue: null }); b.queue.push({ key: null, newValue: null }); W.run(5000);
  const gone = !W.store.has("snowDay.v1");
  a.S.addCoins(1); W.run(5000); b.S.addCoins(1); W.run(5000);
  ok("I storage cleared, both tabs go on: 13, never more", coins(W) === 13, { got: coins(W), stayedClearedUntilChange: gone });
  const W2 = world({ root, save: one(0) }); const c = W2.tab(), d = W2.tab();
  c.S.addCoins(10); W2.run(3000); W2.store.clear(); const e = W2.tab(); W2.run(3000); d.S.addCoins(1); c.S.addCoins(1); W2.run(5000); e.S.sync(); W2.run(3000);
  ok("I2 cleared, fresh tab opened, old tabs write: 12", coins(W2) === 12, { got: coins(W2), players: W2.disk().players.length });
}
console.log("FAILS", fails);

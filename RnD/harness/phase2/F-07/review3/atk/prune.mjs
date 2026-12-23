import { world, player } from "./h2.mjs";
const root = process.argv[2];
const one = (coins) => ({ players: [player(1, coins)], settings: { v: 3 } });
for (const lag of [0, 0.3]) {
  const W = world({ root, save: one(0), lag, seed: 3 }); let sum = 0;
  const L = W.tab(), Hd = W.tab(), Fz = W.tab(); W.run(3000);
  L.S.addCoins(5); sum += 5; W.run(3000); Hd.S.addCoins(2); sum += 2; W.run(3000); Fz.S.addCoins(4); sum += 4; W.run(3000);
  Hd.hide(true); Fz.fire("pagehide", { persisted: true }); Fz.frozen = true; W.run(1000);
  for (let i = 0; i < 260; i++) { const t = W.tab(); t.S.addCoins(1); sum++; W.run(2500); if (i % 7 === 0) { L.S.addCoins(1); sum++; } t.close(); W.run(300); }
  let d = W.disk(); const mid = `after 260 short tabs: disk ${d.players[0].coins} want ${sum}; ids in the table ${Object.keys(d.w.seen).length}, cut ${d.w.cut}, g ${d.w.g}, text ${W.store.get("snowDay.v1").length} chars`;
  Fz.queue = []; Fz.view = new Map(W.store); Fz.frozen = false; Fz.fire("pageshow", { persisted: true }); W.run(5000);
  Hd.hide(false); W.run(5000);
  for (const t of [L, Hd, Fz]) { t.S.addCoins(1); sum++; } W.run(20000);
  d = W.disk(); console.log(`lag ${lag}: ${mid} | long-lived, hidden and frozen tab each +1: disk ${d.players[0].coins} want ${sum}; live ${[L, Hd, Fz].map((t) => t.S.player.coins)} ${d.players[0].coins === sum ? "PASS" : "FAIL"}`);
}

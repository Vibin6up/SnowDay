import { world, player } from "./h2.mjs";
const NEW = process.argv[2], OLD = process.argv[3];
const one = (coins, more) => ({ players: [player(1, coins, more)], settings: { v: 3 } });
for (const variant of ["N1 closed", "N1 hidden", "N1 visible"]) for (const lag of [0, 0.3]) {
  const W = world({ root: NEW, save: one(100), lag, seed: 7 });
  const N1 = W.tab(), N2 = W.tab(); W.run(3000); N2.hide(true); W.run(3000);
  N1.S.addCoins(5); N1.S.flush(); W.run(3000);
  if (variant === "N1 closed") N1.close(); else if (variant === "N1 hidden") N1.hide(true);
  W.run(500);
  const O = W.tab({ root: OLD }); O.S.addCoins(3); W.run(30000);   // an old-version page loads now (reads 105) and earns 3
  N2.hide(false); W.run(30000);
  console.log(`${variant}, lag ${lag}: want 108: disk ${W.disk().players[0].coins}; live ${W.tabs.map((t) => (t.closed ? "x" : t.S.player.coins)).join(",")}`);
}

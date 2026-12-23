import { world, player } from "./h2.mjs";
const NEW = process.argv[2], OLD = process.argv[3];
const one = (coins, more) => ({ players: [player(1, coins, more)], settings: { v: 3 } });
const disk = (W) => { const p = W.disk().players[0]; return `coins ${p.coins} owned ${JSON.stringify(p.owned)}`; };
for (const lag of [0, 0.3]) {
  // A. the usual case: an old tab from before the update, and a new tab
  { const W = world({ root: NEW, save: one(100), lag, seed: 5 });
    const O = W.tab({ root: OLD }), N = W.tab(); W.run(3000);
    for (let i = 0; i < 10; i++) { N.S.addCoins(3); W.run(2500); }               // +30 in the new tab, all written
    const ok = N.S.buy("pet:fox", 80); W.run(3000); const before = disk(W);
    N.hide(true); O.S.addCoins(2); W.run(15000);                                  // the child goes back to the old tab: one more coin award there
    console.log(`A lag ${lag}: new tab earned 30 and bought a fox (${ok}): ${before}. Then the old tab earns 2: disk ${disk(W)}; new tab now ${N.S.player.coins} ${JSON.stringify(N.S.player.owned)}; notices ${JSON.stringify(W.notices.map((n) => n.kind))}`);
    N.hide(false); N.S.addCoins(1); W.run(5000); O.S.recordAnswer("add", true, 300); W.run(15000);
    console.log(`   then new +1, old answers a question: disk ${disk(W)} (earned in all: 100+30+2+1 = 133, fox 80)`);
  }
  // B. two new tabs and an old-version page that loads AFTER a new tab wrote (mixed cache, or a roll-back)
  { const W = world({ root: NEW, save: one(100), lag, seed: 7 });
    const N1 = W.tab(), N2 = W.tab(); W.run(3000); N2.hide(true); W.run(100);
    N1.addCoins; N1.S.addCoins(5); N1.S.flush(); W.run(200);
    const O = W.tab({ root: OLD }); O.S.addCoins(3); W.run(30000);
    N2.hide(false); W.run(30000);
    console.log(`B lag ${lag}: 100 + 5 (new tab 1) + 3 (old page loaded later) = 108 wanted: disk ${disk(W)}; live N1 ${N1.S.player.coins} N2 ${N2.S.player.coins} O ${O.S.player.coins}`);
  }
}

import { world, player } from "./h2.mjs";
const root = process.argv[2];
const one = (coins) => ({ players: [player(1, coins)], settings: { v: 3 } });
const W = world({ root, save: one(42), lag: 0, seed: 4 }); const T = [W.tab(), W.tab(), W.tab()]; W.run(4000);
const st = (tag) => { const d = W.disk(), p = d.players[0]; console.log(tag.padEnd(34), `disk ${p.coins} ${JSON.stringify(p.owned)} by tab ${T.findIndex((t) => d.w && t.S && d.w.by && JSON.stringify(d.w.seen).length && false)} g ${d.w && d.w.g} seen ${d.w ? Object.values(d.w.seen).map((x) => x[0]).join("/") : "-"} d ${(d.d || []).map((e) => "n" + e.n + "g" + e.g + ":" + JSON.stringify(e.c.p.p1 && [e.c.p.p1[0].owned, e.c.p.p1[1].owned, e.c.p.p1[0].coins, e.c.p.p1[1].coins])).join(" ")} | live ${T.map((t) => t.S.player.coins + JSON.stringify(t.S.player.owned)).join(" ")}`); };
st("start"); W.full = true;
["pet:a", "pet:b", "pet:c"].forEach((it, i) => { T[i].S.buy(it, 30); W.run(1500); }); st("three purchases, disk full");
W.run(5000); W.full = false;
for (const i of [2, 1, 0]) { T[i].S.flush(); st(`tab ${i} writes`); W.run(300); st("  0.3 s later"); }
W.run(40000); st("40 s later"); console.log(W.notices.map((n) => n.tab + ":" + n.kind).join(" "));

import { world, player } from "./h.mjs";
const root = process.argv[2]; const one = (c) => ({ players: [player(1, c)], settings: { v: 3 } });
for (const dt of [0, 1]) for (const seed of [1, 2, 3]) {
  const W = world({ root, save: one(100), lag: 0.2, seed }), a = W.tab(), b = W.tab();
  a.S.buy("trail:stars", 80); W.now += dt; b.S.buy("pet:fox", 80); W.run(8000);
  console.log("dt", dt, "seed", seed, "disk", W.disk().players[0].coins, W.disk().players[0].owned, "tabs", [...a.S.player.owned], [...b.S.player.owned], "undone told in tabs", W.notices.filter((n) => n.kind === "undone").map((n) => n.tab), "writes", a.writes, b.writes);
}

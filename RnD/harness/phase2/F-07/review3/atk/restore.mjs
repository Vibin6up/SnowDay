import { world, player, SAVE_KEY } from "./h2.mjs";
const root = process.argv[2];
// Tab A open since yesterday with written changes; today's first visit renewed the spare copy; the stored text gets broken;
// a new tab R brings the players back from the spare copy while A is still open (hidden).
for (const variant of ["A hidden", "A visible"]) for (const big of [1, 30]) {
  const players = Array.from({ length: big }, (_, i) => player(i + 1, 100));
  const W = world({ root, save: { players, settings: { v: 3 } }, lag: 0, seed: 9 });
  const A = W.tab(); W.run(8000); for (let i = 0; i < 6; i++) { A.S.addCoins(5); W.run(2500); }      // yesterday: +30, all written -> 130
  W.now += 20 * 3600e3;                                                                               // next day
  const B = W.tab(); W.run(9000); B.close(); W.run(500);                                              // first visit of the day renews the spare copy (130)
  const bak = W.store.get("snowDay.v1.bak"); const bakCoins = bak ? JSON.parse(bak.slice(bak.indexOf("|") + 1)).players[0].coins : null;
  if (variant === "A hidden") A.hide(true); W.run(500);
  const good = W.store.get(SAVE_KEY); W.store.set(SAVE_KEY, good.slice(0, -40));                      // the text breaks on the disk (no storage event)
  const R = W.tab(); const n = R.S.restoreGood(); R.S.player = R.S.players[0]; W.run(30000);
  A.hide(false); W.run(30000);
  const d = W.disk(); console.log(`${variant}, ${big} player(s): spare copy has ${bakCoins}; brought back ${n}; disk ${d.players[0].coins} (want 130); live A ${A.S.player.coins} R ${R.S.player ? R.S.player.coins : "-"} players ${d.players.length} ${d.players[0].coins === 130 ? "PASS" : "FAIL"}`);
}

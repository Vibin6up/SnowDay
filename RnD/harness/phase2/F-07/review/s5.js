const { world, pl } = require("./sim.js"); const vm = require("vm"), fs = require("fs"); const root = process.argv[2] || "new";
let fails = 0; const ok = (n, c, info) => { if (!c) fails++; console.log(c ? "PASS" : "FAIL", n, info === undefined ? "" : JSON.stringify(info).slice(0, 500)); };
const K = "snowDay.v1";
{ // a second load() (nobody does this today) and persist before load
  const W = world(root); W.seed({ players: [pl(1, 100)], settings: { v: 3 } });
  const a = W.tab({ pick: 0 });
  // persist before load: emulate by a fresh tab whose load we delay
  const src = fs.readFileSync(root + "/js/core/save.js", "utf8");
  const ctx = a.ctx; // reuse the realm: run save.js again -> a new SD.save that has not loaded yet
  vm.runInContext(src, ctx); const S2 = ctx.SD.save; S2.persist(); W.run(100); S2.load(); S2.player = S2.players[0]; S2.addCoins(9); W.run(6000);
  ok("persist() called before load() does not stop later saves", W.disk().players[0].coins === 109, W.disk().players[0].coins);
}
{ // deleted in A while B is in a game as that player; then B goes to title and picks again
  const W = world(root); W.seed({ players: [pl(1, 100), pl(2, 50)], settings: { v: 3 } }); const a = W.tab(), b = W.tab({ pick: 0 });
  b.S.addCoins(5); W.run(3000);
  a.S.players = a.S.players.filter((p) => p.id !== "p1"); a.S.persist(); W.run(3000);
  b.S.addCoins(10); b.S.recordGame("sled", 3, {}); W.run(3000);
  console.log("   B plays on as deleted player: in list?", b.S.players.includes(b.S.player), "coins in memory", b.S.player.coins, "on disk players", W.disk().players.map((p) => p.id + ":" + p.coins).join(), "| notices", JSON.stringify(W.notices), "| canSave", b.S.canSave);
}
{ // player deleted in A, B had unsaved coins for them and is NOT playing them (teacher view)
  const W = world(root); W.seed({ players: [pl(1, 100), pl(2, 50)], settings: { v: 3 } }); const a = W.tab(), b = W.tab({ pick: 1 });
  a.S.players = a.S.players.filter((p) => p.id !== "p1"); a.S.persist(); b.S.addCoins(1); W.run(4000);
  ok("delete p1 in A, B plays p2", W.disk().players.map((p) => p.id + ":" + p.coins).join() === "p2:51", W.disk().players.map((p) => p.id + ":" + p.coins).join());
}
{ // world clock: two tabs on the same player
  const W = world(root); W.seed({ players: [pl(1, 100)], settings: { v: 3 } }); const a = W.tab({ pick: 0 }), b = W.tab({ pick: 0 });
  const ca = a.S.clockOf(a.S.player, true), cb = b.S.clockOf(b.S.player, true);
  ca.play = 600; ca.townT = 300; ca.flurries = 2; ca.flurryAt = 500; ca.sky = 0.5; a.S.saveClock(); W.run(100);
  cb.play += 30; cb.townT += 20; b.S.saveClock(); W.run(3000);
  const c = W.disk().players[0].clock; ok("clock: same-day counts never go down across tabs", c.play >= 600 && c.townT >= 300 && c.flurries === 2 && c.flurryAt === 500, c);
  ok("live clock object in B is still the engine's object and has the merged counts", b.S.player.clock === cb && cb.flurries === 2 && cb.play >= 600, cb);
  // midnight in one tab
  W.now += 864e5; const ca2 = a.S.clockOf(a.S.player); ok("next day in A: counts start over", ca2.play === 0 && ca2.flurries === 0);
  a.S.saveClock(); W.run(3000); const c2 = W.disk().players[0].clock;
  cb.play += 5; b.S.persist(); W.run(3000); const c3 = W.disk().players[0].clock;
  ok("B (has not noticed midnight yet) cannot bring yesterday's counts back", c3.day === c2.day && c3.flurries === 0 && c3.play < 100, [c2, c3]);
}
{ // pending refresher: set in B (five misses) while teacher tab A changes something else on the player
  const W = world(root); W.seed({ players: [pl(1, 100)], settings: { v: 3 } }); const a = W.tab({ pick: 0 }), b = W.tab({ pick: 0 });
  b.S.player.pendingRemediation = { skillId: "m3_mult", grade: 3, standard: "", alertId: "al1" }; b.S.player.skillStreaks.m3_mult = 5; b.S.addTeacherAlert({ id: "al1", playerId: "p1", skillId: "m3_mult" }); 
  a.S.updatePlayer(a.S.players[0], { grade: 4 }); W.run(4000);
  const p = W.disk().players[0]; ok("refresher waiting + alert + grade change all kept", p.pendingRemediation && p.pendingRemediation.skillId === "m3_mult" && p.grade === 4 && W.disk().settings.teacherAlerts.length === 1, [p.pendingRemediation, p.grade]);
  // refresher done in B (cleared + alert resolved) while A marks alerts read
  b.S.player.pendingRemediation = null; b.S.resolveTeacherAlert("al1"); a.S.markTeacherAlertsRead(); W.run(4000);
  const al = W.disk().settings.teacherAlerts[0]; ok("done in B + read in A", W.disk().players[0].pendingRemediation === null && al.resolved && al.read, al);
}
{ // storage wiped while a tab is open (sign-out wipe, or 'clear site data')
  const W = world(root); W.seed({ players: [pl(1, 100)], settings: { v: 3 } }); const a = W.tab({ pick: 0 }); a.S.addCoins(1); W.run(3000);
  W.store.clear(); a.view = new Map(); a.S.addCoins(1); W.run(3000);
  console.log("   storage cleared under an open tab, then it earns: save written back?", W.store.has(K), W.store.has(K) ? W.disk().players[0].coins : "");
}
console.log("FAILS", fails);

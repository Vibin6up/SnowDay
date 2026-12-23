const { world, pl } = require("./sim.js"); const root = process.argv[2] || "new";
let fails = 0; const ok = (n, c, info) => { if (!c) fails++; console.log(c ? "PASS" : "FAIL", n, info === undefined ? "" : JSON.stringify(info).slice(0, 400)); };
const DAY = 864e5, K = "snowDay.v1", BAK = K + ".bak", DEV = "snowDay.device.v1";
const day = (W, d) => { const T0 = W.tab(); const k = T0.S.dayKey(W.now + (d || 0) * DAY); T0.kill(); return k; };
const corruptKeys = (W) => Array.from(W.store.keys()).filter((k) => k.startsWith(K + ".corrupt."));
const class30 = () => ({ players: Array.from({ length: 30 }, (_, i) => pl(i + 1, 100 + i)), settings: { v: 3, qCount: 8 } });

{ console.log("== corrupt, child taps OK and makes a new player; next day");
  const W = world(root), good = JSON.stringify(class30()), bad = good.slice(0, -40);
  W.seed(bad, { [BAK]: day(W, -1) + "|" + good });
  const a = W.tab(); W.run(100);
  ok("told, with the restore day", W.notices.length === 1 && W.notices[0][1] === "corrupt" && W.notices[0][2].goodDay === day(W, -1), W.notices);
  ok("corrupt text copied", corruptKeys(W).length === 1 && W.store.get(corruptKeys(W)[0]) === bad);
  ok("nothing written over it yet", W.store.get(K) === bad);
  a.S.players.push(a.S.normPlayer({ name: "New" })); a.S.persist(); W.run(5000);
  ok("new player saved, spare copy and corrupt copy still there", W.disk().players.length === 1 && W.store.get(BAK).endsWith(good) && corruptKeys(W).length === 1);
  a.close(); W.now += DAY; W.notices.length = 0;
  const b = W.tab(); W.run(5000);
  const bak = W.store.get(BAK), n = JSON.parse(bak.slice(bak.indexOf("|") + 1)).players.length;
  ok("NEXT DAY: the spare copy still holds the 30 players", n === 30, { playersInSpareCopy: n, noticeNextDay: W.notices });
  ok("NEXT DAY: restore still brings players back", b.S.restoreGood() === 30, { players: b.S.players.length });
}
{ console.log("== corrupt, restore pressed on the day");
  const W = world(root), good = JSON.stringify(class30()), bad = "{bad" + good.slice(5);
  W.seed(bad, { [BAK]: day(W, -1) + "|" + good });
  const a = W.tab(); W.run(100); const n = a.S.restoreGood(); W.run(100);
  ok("restore brings 30 back with settings", n === 30 && W.disk().players.length === 30 && W.disk().settings.qCount === 8, n);
  ok("corrupt copy and spare copy untouched by restore", corruptKeys(W).length === 1 && W.store.get(corruptKeys(W)[0]) === bad && W.store.get(BAK).endsWith(good));
  ok("restore twice adds nobody twice", a.S.restoreGood() === 0 && a.S.players.length === 30);
}
{ console.log("== one broken player among 30");
  const W = world(root), o = class30(); const goodS = JSON.stringify(o); o.players[4] = "junk"; o.players[7] = null;
  W.seed(o, { [BAK]: day(W, -1) + "|" + goodS });
  const a = W.tab(); W.run(100); ok("28 load, told", a.S.players.length === 28 && W.notices[0][1] === "corrupt");
  a.S.player = a.S.players[0]; a.S.addCoins(5); W.run(3000);
  const n = a.S.restoreGood(); ok("restore adds the 2 back, others keep today's coins", n === 2 && a.S.players.length === 30 && a.S.players[0].coins === 105, n);
}
{ console.log("== corrupt save AND corrupt spare copy; corrupt device key");
  const W = world(root); W.seed("{{{", { [BAK]: "garbage-without-bar", [DEV]: "{not json" });
  let err = null, a; try { a = W.tab(); W.run(100); } catch (e) { err = String(e); }
  ok("loads without error", !err, err); ok("notice", W.notices.length === 1, W.notices);
  let r; try { r = a.S.restoreGood(); } catch (e) { err = String(e); } ok("restore gives 0, no error", r === 0 && !err, [r, err]);
  a.S.settings.musicVolume = 0.5; a.S.persist(); W.run(3000); ok("device key rewritten", JSON.parse(W.store.get(DEV)).musicVolume === 0.5, W.store.get(DEV));
}
{ console.log("== storage genuinely full");
  const W = world(root), good = JSON.stringify(class30()); W.seed(good, { [BAK]: day(W, 0) + "|" + good });
  const a = W.tab({ pick: 0 }); W.run(4000);
  let used = 0; W.store.forEach((v, k) => { used += k.length + v.length; }); W.quota = used + 20;   // no room to grow
  const before = W.store.get(K), bakBefore = W.store.get(BAK);
  for (let i = 0; i < 40; i++) { a.S.recordAnswer("skill_" + i, true, 500); a.S.addCoins(3); W.run(200); }
  const grew = W.store.get(K).length > before.length;
  console.log("   after 40 answers: save written?", grew, "spare copy kept?", W.store.has(BAK), "notices", JSON.stringify(W.notices.map((x) => x[1])), "canSave", a.S.canSave);
  ok("play continues in memory", a.S.player.coins === 100 + 120);
  ok("save on disk still readable and not older than before", JSON.parse(W.store.get(K)).players.length === 30);
  W.quota = used - bakBefore.length + 20; W.store.delete(BAK); // truly no room even without the spare copy
  const cur = W.store.get(K); for (let i = 0; i < 40; i++) { a.S.recordAnswer("more_" + i, true, 500); a.S.addCoins(1); W.run(200); }
  ok("no room at all: told 'full', old save untouched", W.notices.some((x) => x[1] === "full") && W.store.get(K) === cur && a.S.canSave === false, W.notices.map((x) => x[1]));
  W.quota = Infinity; W.run(11000); ok("room again: saved by itself and told", W.disk().players[0].coins === a.S.player.coins && W.notices.some((x) => x[1] === "ok"), [W.disk().players[0].coins, a.S.player.coins]);
}
{ console.log("== full AND corrupt");
  const W = world(root), good = JSON.stringify(class30()), bad = good.slice(0, -5); W.seed(bad);
  let used = 0; W.store.forEach((v, k) => { used += k.length + v.length; }); W.quota = used + 50;
  const a = W.tab(); W.run(100); a.S.players.push(a.S.normPlayer({ name: "New" })); a.S.persist(true); W.run(30000);
  ok("unreadable save never written over when its copy could not be kept", W.store.get(K) === bad, { notices: W.notices.map((x) => x[1]) });
}
console.log("FAILS", fails);

const { world, pl } = require("./sim.js"); const root = process.argv[2] || "new";
let fails = 0; const ok = (n, c, info) => { if (!c) fails++; console.log(c ? "PASS" : "FAIL", n, info === undefined ? "" : JSON.stringify(info).slice(0, 500)); };
const K = "snowDay.v1", BAK = K + ".bak", DEV = "snowDay.device.v1";
const oldPlayers = () => [Object.assign(pl(1, 12), { email: "kid@school.example", googleSub: "g-123", pendingSync: [{ type: "session", stars: 3, maxStars: 3, t: 1 }, { type: "session", stars: 3, maxStars: 3, quit: true, t: 2 }, { type: "session", stars: 1, maxStars: 3, t: 3 }, { type: "session", stars: 5, maxStars: 5, t: 4 }] }), { name: "NoId", coins: 7 }];
const VERS = { v1: { speechRate: 1, fightRound: 120, musicVolume: 0.5, sfxVolume: 0.4, quality: "low", voiceName: "Vox", sound: false, music: false, qCount: 7, skills: { m3_area: false }, teacherWebhookUrl: "https://hook.example/x" },
  v2: { v: 2, speechRate: 0.8, fightRound: 90, musicVolume: 0.5, sfxVolume: 0.4, quality: "low", voiceName: "Vox", sound: false, music: false, qCount: 7, skills: { m3_area: false }, teacherWebhookUrl: "https://hook.example/x" },
  v3: { v: 3, speechRate: 1.05, fightRound: 120, musicVolume: 0.5, sfxVolume: 0.4, quality: "low", voiceName: "Vox", sound: false, music: false, qCount: 7, skills: { m3_area: false }, teacherWebhookUrl: "https://hook.example/x" } };
const WANT = { v1: [0.93, 60], v2: [0.8, 90], v3: [1.05, 120] };
const devOf = (s) => [s.quality, s.sound, s.music, s.musicVolume, s.sfxVolume, s.voiceName].join();
for (const v of Object.keys(VERS)) {
  console.log("== settings " + v);
  const W = world(root); W.seed({ players: oldPlayers(), settings: VERS[v] });
  let a = W.tab(); const s = a.S.settings;
  ok("loads: rate, fight round, teacher choices, device choices", s.speechRate === WANT[v][0] && s.fightRound === WANT[v][1] && s.qCount === 7 && s.skills.m3_area === false && devOf(s) === "low,false,false,0.5,0.4,Vox", [s.speechRate, s.fightRound, devOf(s)]);
  ok("players: coins, counter from the queue, id given", a.S.players.length === 2 && a.S.players[0].coins === 12 && a.S.players[0].stats.topStars === 2 && !!a.S.players[1].id && a.S.players[1].stats.topStars === 0, a.S.players.map((p) => [p.id, p.coins, p.stats.topStars]));
  W.run(5000); a.close();
  const raw1 = W.store.get(K); console.log("   opened and closed with no change: removed fields still on disk?", /email|googleSub|Webhook/.test(raw1), "| device key written?", W.store.has(DEV), "| spare copy has them?", /email|googleSub|Webhook/.test(W.store.get(BAK) || ""));
  a = W.tab({ pick: 0 }); a.S.addCoins(1); W.run(3000);
  const all = JSON.stringify(Array.from(W.store.entries()).filter(([k]) => !k.includes("corrupt")));
  ok("after one change: email, googleSub, webhook gone from save (and spare copy)", !/kid@school|g-123|hook\.example/.test(all), all.match(/.{30}(kid@school|g-123|hook\.example).{10}/g));
  ok("device choices in their own key, not in the save", devOf(JSON.parse(W.store.get(DEV))) === "low,false,false,0.5,0.4,Vox" && !("musicVolume" in W.disk().settings) && !("quality" in W.disk().settings), W.store.get(DEV));
  a.close(); a = W.tab({ pick: 0 });
  ok("reload: nothing reset", devOf(a.S.settings) === "low,false,false,0.5,0.4,Vox" && a.S.settings.speechRate === WANT[v][0] && a.S.settings.fightRound === WANT[v][1] && a.S.players[0].coins === 13 && a.S.players[0].stats.topStars === 2, [devOf(a.S.settings), a.S.settings.speechRate, a.S.settings.fightRound]);
  a.S.settings.musicVolume = 0.2; a.S.settings.quality = "high"; a.S.persist(); W.run(2500);
  const b = W.tab(); ok("volume change kept for the next tab; first tab's later change reaches it", b.S.settings.musicVolume === 0.2 && (a.S.settings.sfxVolume = 0.7, a.S.persist(), W.run(2500), b.S.settings.sfxVolume === 0.7), [b.S.settings.musicVolume, b.S.settings.sfxVolume]);
  a.S.players[0].pendingSync.length = 0; a.S.persist(true); a.close(); b.close(); a = W.tab();
  ok("emptied queue: counter stays", a.S.players[0].stats.topStars === 2 && a.S.players[0].pendingSync.length === 0);
}
{ console.log("== old game version still open in another tab (writes the old format)");
  const W = world(root); W.seed({ players: [pl(1, 100)], settings: { v: 3, musicVolume: 0.5 } }); const a = W.tab({ pick: 0 }); a.S.addCoins(5); W.run(3000);
  const d = W.disk(); delete d.w; d.players[0].coins = 150; d.settings.musicVolume = 0.9; d.settings.teacherWebhookUrl = "https://hook.example/x";
  a.S.addCoins(2);   // not saved yet
  W.store.set(K, JSON.stringify(d)); a.queue.push({ key: K, newValue: JSON.stringify(d) }); W.run(3000);
  ok("old-format write taken in, own unsaved coins kept, device volume not taken from it", W.disk().players[0].coins === 152 && a.S.settings.musicVolume === 0.5 && !/hook/.test(W.store.get(K)), [W.disk().players[0].coins, a.S.settings.musicVolume]);
}
{ console.log("== backup / export / import");
  const W = world(root); const P = Array.from({ length: 30 }, (_, i) => pl(i + 1, 100 + i, { owned: ["ride:skis"], stats: { skills: { add: [3, 4] }, plays: { sled: 2 } } }));
  W.seed({ players: P, settings: { v: 3, qCount: 8, musicVolume: 0.5, skills: { x: false } } }); const a = W.tab({ pick: 0 }); a.S.addCoins(1); W.run(3000);
  const ex = a.S.exportJSON(), before = JSON.stringify(a.S.players);
  ok("export has no device choices, no write marks", !/musicVolume|quality|"w"/.test(ex));
  a.S.players.length = 0; a.S.settings.qCount = 3; a.S.settings.musicVolume = 0.1; a.S.persist(true);
  a.S.importJSON(ex); W.run(100);
  ok("round trip: 30 players identical, teacher settings back, this computer's volume kept", JSON.stringify(a.S.players) === before && a.S.settings.qCount === 8 && a.S.settings.musicVolume === 0.1 && W.disk().players.length === 30, [a.S.players.length, a.S.settings.qCount, a.S.settings.musicVolume]);
  // a backup made by the old code: settings carry device fields, webhook; players carry email
  const OLD = world("old"); OLD.seed({ players: P, settings: { v: 3, qCount: 6, musicVolume: 0.77, quality: "low", teacherWebhookUrl: "https://hook.example/x" } }); const o = OLD.tab(); const oldBackup = o.S.exportJSON();
  console.log("   old backup has", ["email", "googleSub", "teacherWebhookUrl", "musicVolume"].filter((k) => oldBackup.includes(k)).join());
  let err = null; try { a.S.importJSON(oldBackup); } catch (e) { err = String(e); } W.run(100);
  ok("old backup imports", !err && a.S.players.length === 30 && a.S.players[3].coins === 103 && a.S.settings.qCount === 6 && a.S.settings.musicVolume === 0.1 && !/hook\.example|"email"|googleSub/.test(W.store.get(K)), [err, a.S.players.length, a.S.settings.qCount, a.S.settings.musicVolume]);
  // a second tab that was open during the import
  const b = W.tab({ pick: 0 }); b.S.addCoins(4); W.run(3000); a.S.importJSON(ex); W.run(3000);
  ok("import while another tab is open: other tab follows", b.S.players.length === 30 && b.S.players[0].coins === JSON.parse(ex).players[0].coins, [b.S.players[0].coins, JSON.parse(ex).players[0].coins]);
  let e2 = null; try { a.S.importJSON("not a backup"); } catch (e) { e2 = e.message; } ok("bad file refused, nothing changed", e2 === "Not a Snow Day backup" && a.S.players.length === 30, e2);
}
{ console.log("== grouped writes");
  const W = world(root); W.seed({ players: [pl(1, 100)], settings: { v: 3 } }); const a = W.tab({ pick: 0 }); W.run(5000);
  let n = 0; const set = W.store.set.bind(W.store); W.store.set = (k, v) => { if (k === K) n++; return set(k, v); };
  for (let i = 0; i < 40; i++) { a.S.recordAnswer("add", true, 500); a.S.addCoins(1); W.run(250); }
  ok("40 answers in 10 s: at most 6 writes", n <= 6, n); W.run(2500);
  n = 0; a.S.addCoins(1); W.run(20); const c0 = W.disk().players[0].coins; a.S.addCoins(1); W.run(20); const r = a.S.buy("ride:skis", 50);
  ok("purchase is on disk at once (with the coins waiting)", r && W.disk().players[0].owned.includes("ride:skis") && W.disk().players[0].coins === a.S.player.coins, [W.disk().players[0].coins, a.S.player.coins]);
  a.S.addCoins(7); const mem = a.S.player.coins; ok("not yet on disk inside the 2 s", W.disk().players[0].coins === mem - 7);
  ok("S.flush() writes it", a.S.flush() === true && W.disk().players[0].coins === mem);
  a.S.addCoins(3); a.hide(true); ok("tab hidden: written", W.disk().players[0].coins === mem + 3); a.hide(false);
  a.S.addCoins(2); a.close(); ok("page closed: written", W.disk().players[0].coins === mem + 5);
  const b = W.tab({ pick: 0 }); b.S.addCoins(1); W.run(50); b.S.addCoins(10); W.run(1900); b.kill(); ok("crash 1.9 s after a write: only what came after that write is lost", W.disk().players[0].coins === mem + 6, W.disk().players[0].coins - mem);
  const c = W.tab({ pick: 0 }); c.S.clockOf(c.S.player, true).play = 55; ok("saveClock writes at once", c.S.saveClock() === true && W.disk().players[0].clock.play === 55);
}
console.log("FAILS", fails);

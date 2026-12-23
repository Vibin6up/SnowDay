import { world, player } from "./h.mjs";
const root = process.argv[2];
let fails = 0; const ok = (n, c, info) => { if (!c) fails++; console.log(c ? "PASS" : "FAIL", n, info === undefined ? "" : JSON.stringify(info)); };
const DAY = 864e5, BAK = "snowDay.v1.bak", KEY = "snowDay.v1";
const thirty = { players: Array.from({ length: 30 }, (_, i) => player(i + 1, 100 + i)), settings: { v: 3, qCount: 8 } };
const cut = JSON.stringify(thirty).slice(0, -30);
const broken = (o = {}) => world({ root, save: o.save || cut, extra: { [BAK]: o.bak || "2027-01-10|" + JSON.stringify(thirty) }, lag: o.lag || 0 });
const spare = (W) => { const v = W.store.get(BAK); try { return JSON.parse(v.slice(v.indexOf("|") + 1)).players.length; } catch (e) { return "unreadable"; } };
const kept = (W) => [...W.store.keys()].filter((k) => k.startsWith("snowDay.v1.corrupt."));
const asks = (W) => W.notices.filter((n) => n.kind === "corrupt").length;
{ // first review's sequence, then 10 visits over 40 days, two tabs at a time, writes all the time
  const W = broken(); let t = W.tab();
  t.S.players.push(t.S.normPlayer({ name: "New" })); t.S.player = t.S.players[0]; t.S.persist(); W.run(9000); t.close();
  let good = true, n0 = asks(W);
  for (let v = 1; v <= 10; v++) {
    W.now += 4 * DAY; const a = W.tab(), b = W.tab(); a.S.addCoins(1); b.S.addCoins(1); W.run(9000); a.S.importJSON ? 0 : 0;
    if (spare(W) !== 30 || asks(W) !== n0 + 2 * v || !W.notices.at(-1).info.goodDay) good = false; a.close(); b.close();
  }
  ok("cut-off save + good spare copy: 10 later visits over 40 days (2 tabs each): copy intact, asked on every load", good && kept(W).length === 1, { spare: spare(W), asks: asks(W), kept: kept(W).length, coins: W.disk().players[0].coins });
  t = W.tab(); const n = t.S.restoreGood(); W.run(3000);
  ok("Bring back: 30 players added, the new one kept with coins, teacher settings back", n === 30 && W.disk().players.length === 31 && W.disk().players[0].coins === 20 && W.disk().settings.qCount === 8, { n, len: W.disk().players.length });
  t.close(); W.now += DAY; W.tab(); W.run(9000); ok(" then not asked again, copy renewed (31)", asks(W) === n0 + 21 && spare(W) === 31, { asks: asks(W), spare: spare(W) });
}
{ // Start fresh
  const W = broken(); let t = W.tab(); t.S.players.push(t.S.normPlayer({ name: "New" })); t.S.persist(); W.run(9000);
  t.S.startFresh(); W.run(9000); const same = spare(W); t.close(); const t2 = W.tab(); W.run(9000); const sameDay = spare(W), a1 = asks(W); t2.close();
  W.now += DAY; W.tab(); W.run(9000);
  ok("Start fresh: not asked again; copy replaced on the next day", a1 === 1 && asks(W) === 1 && spare(W) === 1, { rightAfter: same, laterSameDay: sameDay, nextDay: spare(W), keptCorrupt: kept(W).length });
}
{ // corrupt spare copy too
  const W = broken({ bak: "2027-01-10|" + cut }); const t = W.tab(); W.run(9000);
  const n = W.notices.at(-1); t.S.players.push(t.S.normPlayer({ name: "New" })); t.S.persist(); W.run(9000); t.close();
  W.now += DAY; const t2 = W.tab(); W.run(9000);
  ok("spare copy unreadable too: told (no offer), both texts still there next day, asked again", n.kind === "corrupt" && !n.info.goodDay && asks(W) === 2 && W.store.get(BAK).endsWith(cut) && kept(W).length === 1 && W.store.get(kept(W)[0]) === cut, { info: n.info, asks: asks(W), bakStillOld: W.store.get(BAK).endsWith(cut), kept: kept(W).length, restore: t2.S.restoreGood() });
}
{ // one damaged player among 30
  const d = JSON.parse(JSON.stringify(thirty)); d.players[7] = "oops"; const W = broken({ save: JSON.stringify(d) }); const t = W.tab(); W.run(9000);
  const before = t.S.players.length, n = t.S.restoreGood(); W.run(3000);
  ok("one damaged player: 29 open, copy offered, Bring back adds the one", before === 29 && n === 1 && W.disk().players.length === 30 && asks(W) === 1, { before, n });
}
{ // a tab that still has the players sees the save turn unreadable (another program or a full disk cut it)
  const W = world({ root, save: thirty, extra: { [BAK]: "2027-01-10|" + JSON.stringify(thirty) } }); const a = W.tab(); W.run(9000);
  W.store.set(KEY, cut); a.queue.push({ key: KEY, newValue: cut }); W.run(5000); a.S.addCoins(1); W.run(5000);
  ok("open tab with all players sees a cut-off save: writes its players back, keeps the text, no question", W.disk().players.length === 30 && kept(W).length === 1 && asks(W) === 0, { len: W.disk().players.length, kept: kept(W).length, asks: asks(W) });
}
{ // undecided, then the bad text is found a second time (other tab wrote garbage again)
  const W = broken(); const a = W.tab(); W.run(9000); W.store.set(KEY, "{bad2"); a.queue.push({ key: KEY, newValue: "{bad2" }); W.run(9000); a.close();
  W.now += DAY; W.tab(); W.run(9000); ok("second unreadable text while undecided: still asked, copy intact", spare(W) === 30 && asks(W) >= 2 && kept(W).length === 2, { spare: spare(W), asks: asks(W), kept: kept(W).length });
}
{ // five different corrupt texts while undecided: 3 newest kept, still asked
  const W = broken(); for (let i = 0; i < 5; i++) { const t = W.tab(); W.run(9000); t.close(); W.store.set(KEY, "{bad" + i); W.now += DAY; }
  const t = W.tab(); W.run(9000);
  ok("5 unreadable saves: 3 newest kept, copy intact, still asked", kept(W).length === 3 && spare(W) === 30 && W.notices.at(-1).kind === "corrupt", { kept: kept(W).map((k) => W.store.get(k).slice(0, 6)), spare: spare(W) });
}
console.log("FAILS", fails);

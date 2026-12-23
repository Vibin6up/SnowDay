import { world, player } from "./h.mjs";
const root = process.argv[2];
const one = (coins, more) => ({ players: [player(1, coins, more)], settings: { v: 3 } });
const P = (W) => W.disk().players[0];
let fails = 0; const ok = (n, c, info) => { if (!c) fails++; console.log(c ? "PASS" : "FAIL", n, info === undefined ? "" : JSON.stringify(info)); };
const DAYK = "2027-01-11";
// ---- collect once
{
  let bad = [];
  for (let seed = 1; seed <= 60; seed++) for (const lag of [0, 0.1, 0.5]) {
    const W = world({ root, save: one(100, { townFound: { day: DAYK, ids: [] } }), lag, seed }); const n = 2 + Math.floor(W.rnd() * 6), tabs = Array.from({ length: n }, () => W.tab());
    const ids = ["flake1", "flake2", "flake3"]; let earned = 0; const told = [];
    for (let i = 0; i < 40; i++) {
      const t = tabs[Math.floor(W.rnd() * n)], r = W.rnd();
      if (r < 0.5) { const id = ids[Math.floor(W.rnd() * 3)]; if (t.S.collectOnce(id, 1)) told.push(id); }
      else if (r < 0.7) { t.S.addCoins(2); earned += 2; }
      else if (r < 0.8) t.hide(!t.hidden);
      W.run(W.rnd() < 0.3 ? 0 : W.rnd() < 0.8 ? 20 + W.rnd() * 200 : 5000);
    }
    tabs.forEach((t) => t.hidden && t.hide(false)); W.run(20000);
    const p = P(W), found = new Set(told).size, want = 100 + earned + found, daily = Object.values(p.stats.daily)[0];
    if (p.coins !== want || p.townFound.ids.length !== found || (daily ? daily.coins : 0) !== earned + found) bad.push({ seed, lag, coins: p.coins, want, ids: p.townFound.ids, saidYes: told.length, daily: daily && daily.coins, wantDaily: earned + found });
  }
  ok("collectOnce fuzz: 2-7 tabs, 3 flakes, simultaneous and stale: each paid exactly once", !bad.length, bad.slice(0, 3));
}
{ // stale tab that never syncs (hidden), collects long after
  const W = world({ root, save: one(100, { townFound: { day: DAYK, ids: [] } }) }), a = W.tab(), b = W.tab(); b.hide(true);
  a.S.collectOnce("flake1", 1); W.run(15 * 60000, 500); const r = b.S.collectOnce("flake1", 1); W.run(5000); b.hide(false); W.run(5000);
  ok("stale hidden tab collects the same flake 15 min later: refused, 101", r === false && P(W).coins === 101, { r, coins: P(W).coins });
  // townFound missing on one side / other day
  const W2 = world({ root, save: one(100) }), c = W2.tab(), d = W2.tab();
  c.S.collectOnce("flake1", 1); d.S.collectOnce("flake1", 1); W2.run(5000); c.S.collectOnce("flake2", 1); W2.run(5000);
  ok("no townFound in the save at first, two tabs at once: 102", P(W2).coins === 102, { coins: P(W2).coins, tf: P(W2).townFound });
}
{ // achievements: once-only list (no coins) and group reward
  const W = world({ root, save: one(0) }), a = W.tab(), b = W.tab();
  a.S.player.achievements.push("first_coin"); a.S.persist(); b.S.player.achievements.push("first_coin"); b.S.player.achievements.push("x2"); b.S.persist(); W.run(5000);
  ok("achievements list merged without repeats", JSON.stringify(P(W).achievements.sort()) === '["first_coin","x2"]', P(W).achievements);
}
// ---- purchases
{
  const PRICE = { "ride:skis": 80, "pet:fox": 70, "ride:board": 30, "trail:stars": 45, "game:lodge": 60, "hat:a": 10, "hat:b": 25 }; const items = Object.keys(PRICE);
  let bad = [], undone = 0, lateUndo = [], yes = 0, undoAfterTrue = 0;
  for (let seed = 1; seed <= 150; seed++) for (const lag of [0, 0.05, 0.3]) {
    const W = world({ root, save: one(100), lag, seed }); const n = 2 + Math.floor(W.rnd() * 4), tabs = Array.from({ length: n }, () => W.tab()); let earned = 0, neg = false; const boughtAt = {};
    for (let i = 0; i < 30; i++) {
      const t = tabs[Math.floor(W.rnd() * n)], ti = tabs.indexOf(t), r = W.rnd();
      if (r < 0.6) { const it = items[Math.floor(W.rnd() * items.length)]; const before = W.notices.length; if (t.S.buy(it, PRICE[it])) { yes++; boughtAt[ti + it] = W.now; if (W.notices.slice(before).some((x) => x.kind === "undone" && x.tab === ti) && !t.S.player.owned.includes(it)) undoAfterTrue++; } }
      else if (r < 0.85) { const c = 5 + Math.floor(W.rnd() * 40); t.S.addCoins(c); earned += c; }
      const before = W.notices.length;
      W.run(W.rnd() < 0.5 ? 0 : W.rnd() < 0.8 ? 20 + W.rnd() * 100 : 4000);
      W.notices.slice(before).forEach((x) => { if (x.kind === "undone") undone++; });
      tabs.forEach((t2) => { if (t2.S.player.coins < 0) neg = true; });
      if (W.disk().players[0].coins < 0) neg = true;
    }
    W.run(20000);
    const p = P(W), spent = p.owned.reduce((a, i) => a + PRICE[i], 0), live = tabs.map((t) => t.S.player.coins + "/" + [...t.S.player.owned].sort().join("+"));
    if (neg || p.coins + spent !== 100 + earned || new Set(live).size !== 1 || new Set(p.owned).size !== p.owned.length) bad.push({ seed, lag, coins: p.coins, spent, start_plus_earned: 100 + earned, owned: p.owned, neg, liveDiffer: new Set(live).size });
  }
  ok("purchase fuzz (450 runs): coins + price of owned == start + earned, never negative, tabs agree", !bad.length, { bad: bad.length, first: bad.slice(0, 3) });
  console.log("   buy() said yes", yes, "times; 'undone' notices", undone, "; buy() returned true although the item was already taken back inside the call:", undoAfterTrue);
}
{ // exact same instant, how long was it owned before being taken back; equip kept?
  const W = world({ root, save: one(100), lag: 0.2, seed: 3 }), a = W.tab(), b = W.tab();
  a.S.buy("ride:skis", 80); W.now += 1; const r = b.S.buy("pet:fox", 70); b.S.equipItem("pet", "fox"); const t0 = W.now;
  let at = null; for (let i = 0; i < 500 && at == null; i++) { W.run(20); if (!b.S.player.owned.includes("pet:fox")) at = W.now - t0; }
  W.run(8000); const p = P(W);
  ok("later purchase undone; ms the child saw it owned", p.coins === 20 && p.owned.join() === "ride:skis", { ownedFor_ms: at, r, equipOnDisk: p.equip, liveEquip: b.S.player.equip, notices: W.notices.map((n) => [n.tab, n.kind, n.text]) });
}
{ // hidden tab bought earlier (stale, never synced), visible tab buys 10 minutes later
  const W = world({ root, save: one(100), lag: 0.2, seed: 5 }), a = W.tab(), b = W.tab();
  b.hide(true); W.run(1000);
  a.S.buy("ride:skis", 80); W.run(10 * 60000, 500); const r = b.S.buy("pet:fox", 70); W.run(5000); b.hide(false); W.run(5000);
  ok("stale hidden tab buys 10 min later: refused", r === false && P(W).coins === 20, { r, coins: P(W).coins, owned: P(W).owned, notices: W.notices.map((n) => [n.tab, n.kind]) });
}
// ---- removed player
{
  const two = { players: [player(1, 5), player(2, 5)], settings: { v: 3 } };
  for (const lag of [0, 0.3]) for (const hidden of [false, true]) {
    const W = world({ root, save: two, lag, seed: 9 }), a = W.tab(), b = W.tab(); if (hidden) b.hide(true);
    b.S.addCoins(3);                                    // unsaved change of the player about to be deleted
    a.S.players = a.S.players.filter((p) => p.id !== "p1"); a.S.persist(); W.run(3000);
    let threw = null; try { for (let i = 0; i < 20; i++) { b.S.addCoins(5); b.S.recordAnswer("add", true, 300); b.S.recordGame("sled", 3, { stars: 1, maxStars: 3 }); b.S.buy("hat:a", 1); b.S.collectOnce("flake1", 1); b.S.saveClock(); b.S.equipItem("pet", "fox"); b.S.updateAccess({ captions: true }); W.run(700); } } catch (e) { threw = String(e.stack || e).slice(0, 300); }
    if (hidden) { b.hide(false); W.run(3000); }
    b.close(); W.run(5000); const c = W.tab(); W.run(3000);
    ok(`removed player (lag ${lag}, tab ${hidden ? "hidden" : "visible"}): told once, no error, never written again`, !threw && W.disk().players.map((p) => p.id).join() === "p2" && W.notices.filter((n) => n.kind === "removed").length === 1 && c.S.players.length === 1,
      { threw, ids: W.disk().players.map((p) => p.id), notices: W.notices.map((n) => [n.tab, n.kind]), p2coins: W.disk().players[0].coins });
  }
  // deletion raced by the deleted player's own tab writing in the same instant
  const W = world({ root, save: two, lag: 0.000001 }), a = W.tab(), b = W.tab();
  a.S.players = a.S.players.filter((p) => p.id !== "p1"); b.S.addCoins(3); a.S.flush(); b.S.flush();
  for (let i = 0; i < 10; i++) { a.events(); b.events(); W.run(1500); }
  ok("deletion and the player's own write in the same instant: stays deleted, told", W.disk().players.map((p) => p.id).join() === "p2" && W.notices.some((n) => n.kind === "removed"), { ids: W.disk().players.map((p) => p.id), notices: W.notices.map((n) => [n.tab, n.kind]) });
  // deleted then a new player made: other tab not confused
  const W3 = world({ root, save: two }), x = W3.tab(), y = W3.tab(); y.S.player = y.S.players[1];
  x.S.players = x.S.players.filter((p) => p.id !== "p1"); x.S.players.push(x.S.normPlayer({ name: "New" })); x.S.persist(); W3.run(3000); y.S.addCoins(1); W3.run(3000);
  ok("another player's tab is not told", !W3.notices.length && W3.disk().players.length === 2 && W3.disk().players.find((p) => p.id === "p2").coins === 6, { n: W3.notices, d: W3.disk().players.map((p) => [p.id, p.coins]) });
}
console.log("FAILS", fails);

// Random play in several tabs. The books must balance: coins = start + earned - spent, items = bought, counts add up.
const { world, pl } = require("./sim.js"); const root = process.argv[2] || "new", RUNS = +process.argv[3] || 200, LAG = process.argv[4] == null ? 0 : +process.argv[4];
let seed = (+process.argv[5] || 12345) >>> 0; const rnd = () => { seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; Math.random = rnd; let over = 0, under = 0;
let bad = 0; const kinds = {};
for (let run = 0; run < RUNS; run++) {
  const W = world(root); W.lag = LAG; const DBG = +process.env.DBG === run; if (DBG) { const set = W.store.set.bind(W.store); W.store.set = (k, v) => { if (k === 'snowDay.v1') { const d = JSON.parse(v), p = d.players[0]; console.log('   WRITE t=' + (W.now % 1e7) + ' by ' + (d.w ? d.w.by.slice(-4) : '?') + ' seen ' + (d.w ? Object.entries(d.w.seen).map(([a, b]) => a.slice(-4) + ':' + b).join(',') : '') + ' coins ' + p.coins + ' ps ' + (p.pendingSync||[]).length + ' daily ' + ((Object.values((p.stats||{}).daily||{})[0]||{}).coins) + ' owned ' + (p.owned || []).join()); } return set(k, v); }; } W.seed({ players: [pl(1, 100), pl(2, 100)], settings: { v: 3 } });
  const nt = 2 + Math.floor(rnd() * 3), tabs = []; for (let i = 0; i < nt; i++) tabs.push(W.tab({ pick: 0 }));
  const exp = { coins: 100, owned: new Set(), plays: 0, right: 0, total: 0, top: 0, daily: 0, ps: 0 }; const trace = [];
  const steps = 40 + Math.floor(rnd() * 120);
  for (let i = 0; i < steps; i++) {
    let ti = Math.floor(rnd() * tabs.length), T = tabs[ti]; const r = rnd();
    if (T.closed) { T = tabs[ti] = W.tab({ pick: 0 }); trace.push(ti + ":reopen"); continue; }
    if (T.S.player && !T.S.players.includes(T.S.player)) { kinds.orphan = (kinds.orphan || 0) + 1; }
    if (r < 0.40) { const n = 1 + Math.floor(rnd() * 5); T.S.addCoins(n); exp.coins += n; exp.daily += n; trace.push(ti + ":+" + n); }
    else if (r < 0.55) { const ok = rnd() < 0.6; T.S.recordAnswer("add", ok, 500); exp.total++; if (ok) exp.right++; trace.push(ti + ":ans"); }
    else if (r < 0.63) { const st = rnd() < 0.5 ? 5 : 2; T.S.recordGame("sled", 3, { stars: st, maxStars: 5 }); exp.plays++; exp.ps++; if (st === 5) exp.top++; trace.push(ti + ":game"); }
    else if (r < 0.72) { T.events(); const id = "item:" + Math.floor(rnd() * 6), price = 10 + Math.floor(rnd() * 60); const before = T.S.player.coins; const ok = T.S.buy(id, price); if (ok) { exp.coins -= price; exp.owned.add(id); } trace.push(ti + ":buy" + id + "@" + price + (ok ? "ok" : "no")); }
    else if (r < 0.78) { T.hide(!T.hidden); trace.push(ti + (T.hidden ? ":hide" : ":show")); }
    else if (r < 0.82) { T.close(); trace.push(ti + ":close"); }
    else if (r < 0.84) { W.run(2500); T.kill(); trace.push(ti + ":kill-after-2.5s"); }
    else if (r < 0.88) { T.S.settings.qCount = 3 + Math.floor(rnd() * 5); T.S.persist(); trace.push(ti + ":set"); }
    if (DBG) console.log(' OP', trace[trace.length - 1], 'tab id', T.closed ? 'x' : '', 'exp', exp.coins, 'expps', exp.ps, 'expdaily', exp.daily, 'mem', tabs.map((x) => x.closed ? 'x' : x.S.players[0].coins).join('/'));
    W.run(Math.floor(rnd() * (rnd() < 0.2 ? 3000 : 300)));
  }
  W.lag = 0; tabs.forEach((T) => { if (!T.closed) T.hide(false); }); W.run(6000); W.run(6000);
  const p = W.disk().players[0], day = Object.values(p.stats.daily)[0] || { coins: 0 };
  const got = { coins: p.coins, owned: p.owned.slice().sort().join(), plays: p.stats.plays.sled || 0, sk: (p.stats.skills.add || [0, 0]).join("/"), top: p.stats.topStars, daily: day.coins, ps: p.pendingSync.length };
  const want = { coins: exp.coins, owned: Array.from(exp.owned).sort().join(), plays: exp.plays, sk: exp.total ? exp.right + "/" + exp.total : "0/0", top: exp.top, daily: exp.daily, ps: exp.ps };
  const mem = tabs.filter((T) => !T.closed).map((T) => T.S.players[0] && T.S.players[0].coins);
  const diff = Object.keys(want).filter((k) => got[k] !== want[k]); if (mem.some((c) => c !== p.coins)) diff.push("memory");
  if (got.coins > want.coins) over++; if (got.coins < want.coins) under++; if (diff.length) { bad++; diff.forEach((k) => { kinds[k] = (kinds[k] || 0) + 1; }); if (bad <= (+process.argv[6] || 0)) console.log("RUN", run, "tabs", nt, "diff", diff.map((k) => k + ": got " + (k === "memory" ? mem : got[k]) + " want " + want[k]).join("; "), "\n  ", trace.join(" ").slice(0, 700)); }
}
console.log(root, "runs", RUNS, "lag", LAG, "bad", bad, JSON.stringify(kinds), "coins too many in", over, "runs, too few in", under);

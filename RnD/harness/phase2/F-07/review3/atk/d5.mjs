import { world, player } from "./h.mjs";
const root = process.argv[2], S0 = +process.argv[3], S1 = +process.argv[4], F = new Set((process.argv[5] || "").split(",")), LAGS = (process.argv[6] || "0,0.1,0.5").split(",").map(Number);
const one = (coins, more) => ({ players: [player(1, coins, more)], settings: { v: 3 } });
let mint = 0, loss = 0, runs = 0; const bad = [];
for (let seed = S0; seed <= S1; seed++) for (const lag of LAGS) {
  const W = world({ root, save: one(0), lag, seed: seed * 7 + 1 }); const LOG = []; let K = 0; const kills = [], replays = []; let sum = 0, minted = false; W.tab(); W.tab();
  const check = (where) => {
    const raw = W.store.get("snowDay.v1"); if (!raw) return; const c = JSON.parse(raw).players[0].coins;
    const live = Math.max(...W.tabs.filter((t) => !t.closed).map((t) => (t.S.player ? t.S.player.coins : 0)));
    if (c > sum || live > sum) { if (!minted) bad.push({ seed, lag, where, disk: c, live, sum }); minted = true; }
  };
  for (let i = 0; i < 300; i++) {
    const open = W.tabs.filter((t) => !t.closed), r = W.rnd();
    const t = open[Math.floor(W.rnd() * open.length)];
    if (r < 0.08 && open.length < 25) W.tab();
    else if (r < 0.12 && open.length > 2) { if (F.has("kill") && W.rnd() < 0.5) { const pk = t.wAt === t.writes ? (t.pend || 0) : 0; K += pk; kills.push({ i, tab: W.tabs.indexOf(t), unwritten: pk, hidden: t.hidden, frozen: t.frozen }); t.kill(); } else if (F.has("close")) t.close(); }
    else if (r < 0.60) { const c = 1 + Math.floor(W.rnd() * 5); if (t.S.player && !t.frozen) { t.S.addCoins(c); sum += c; t.pend = (t.wAt === t.writes ? (t.pend || 0) : 0) + c; t.wAt = t.writes; } }
    else if (r < 0.70) { if (!t.frozen) t.S.recordAnswer("add", true, 500); }
    else if (r < 0.78) { if (!t.frozen) t.S.flush(); }
    else if (r < 0.84) { if (!t.frozen) t.hide(!t.hidden); }
    else if (r < 0.88) { if (!t.frozen) t.S.sync(); }
    else if (r < 0.92 && F.has("freeze")) t.frozen = !t.frozen;
    else if (r < 0.94) {
      const amt = Math.floor(W.rnd() * 20 * 60000), back = W.rnd() < 0.5;
      if (back && F.has("back")) W.now -= amt; else if (!back && F.has("fwd")) W.now += amt;
      else if (!back && F.has("sleep")) W.now += amt * (W.rnd() < 0.3 ? 60 : 1);   // whole computer asleep: no tab runs, the clock moves on
    }
    else if (r < 0.96 && F.has("replay")) { const old = t.lastText; if (old) { replays.push(i); W.store.set("snowDay.v1", old); W.tabs.forEach((o) => { if (!o.closed) o.queue.push({ key: "snowDay.v1", newValue: old }); }); } }
    if (W.rnd() < 0.05) t.lastText = W.store.get("snowDay.v1");
    const q = W.rnd(); W.run(q < 0.03 ? 11.5 * 60000 : q < 0.08 ? 70000 : q < 0.2 ? 5000 : 20 + W.rnd() * 300, q < 0.08 ? 200 : 20);
    check(i); { const dk = JSON.parse(W.store.get('snowDay.v1')); LOG.push(`${i}: r=${r.toFixed(3)} tab ${W.tabs.indexOf(t)}${t.hidden?'h':''}${t.frozen?'f':''}${t.closed?'x':''} | disk ${dk.players[0].coins} by ${dk.w&&dk.w.by.slice(-4)} g ${dk.w&&dk.w.g} sum ${sum} K ${K} | live ${W.tabs.map((x)=>x.closed?'x':(x.S.player?x.S.player.coins:'-')+(x.hidden?'h':'')+(x.frozen?'f':'')).join(',')} replays ${replays.length}`); }
  }
  W.tabs.forEach((t) => { t.frozen = false; if (t.hidden && !t.closed) t.hide(false); }); W.run(30000); check("end");
  const c = W.disk().players[0].coins; runs++; LOG.push(`end: disk ${c} sum ${sum} K ${K} live ${W.tabs.map((x)=>x.closed?'x':x.S.player.coins).join(',')}`); if (c < sum - K) console.log(LOG.join('\n'));
  if (c > sum) mint++; else if (c < sum) { loss++; console.log(JSON.stringify({ seed, lag, sum, disk: c, lost: sum - c, K, explained: sum - c === K, kills: kills.filter((k) => k.unwritten), replays: replays.length })); }
}
console.log([...F].join("+").padEnd(24), "runs", runs, "minted in", bad.length, "end>sum", mint, "end<sum", loss, JSON.stringify(bad.slice(0, 2)));

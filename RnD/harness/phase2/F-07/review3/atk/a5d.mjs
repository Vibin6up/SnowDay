import { world, player } from "./h.mjs";
const root = process.argv[2], F = new Set((process.argv[3] || "").split(",")), S0 = +process.argv[4], S1 = +process.argv[5], LAGS = (process.argv[6] || "0,0.1,0.5").split(",").map(Number);
const one = (coins, more) => ({ players: [player(1, coins, more)], settings: { v: 3 } });
function go(seed, lag, N, verbose) {
  const W = world({ root, save: one(0), lag, seed: seed * 7 + 1 }); let sum = 0; W.tab(); W.tab(); const L = [];
  for (let i = 0; i < N; i++) {
    const open = W.tabs.filter((t) => !t.closed), r = W.rnd();
    const t = open[Math.floor(W.rnd() * open.length)], ti = W.tabs.indexOf(t); let op = "-";
    if (r < 0.08 && open.length < 25) { W.tab(); op = "open"; }
    else if (r < 0.12 && open.length > 2) { if (F.has("kill") && W.rnd() < 0.5) { t.kill(); op = "kill " + ti; } else if (F.has("close")) { t.close(); op = "close " + ti; } }
    else if (r < 0.60) { const c = 1 + Math.floor(W.rnd() * 5); if (t.S.player && !t.frozen) { t.S.addCoins(c); sum += c; op = `add ${c} tab ${ti}`; } }
    else if (r < 0.70) { if (!t.frozen) t.S.recordAnswer("add", true, 500); }
    else if (r < 0.78) { if (!t.frozen) { t.S.flush(); op = "flush " + ti; } }
    else if (r < 0.84) { if (!t.frozen) { t.hide(!t.hidden); op = (t.hidden ? "hide " : "show ") + ti; } }
    else if (r < 0.88) { if (!t.frozen) { t.S.sync(); op = "sync " + ti; } }
    else if (r < 0.92 && F.has("freeze")) { t.frozen = !t.frozen; op = (t.frozen ? "freeze " : "wake ") + ti; }
    else if (r < 0.94) {
      const amt = Math.floor(W.rnd() * 20 * 60000), back = W.rnd() < 0.5;
      if (back && F.has("back")) { W.now -= amt; op = "clock back " + Math.round(amt / 1000) + " s"; } else if (!back && F.has("fwd")) { W.now += amt; op = "clock fwd " + Math.round(amt / 1000) + " s"; }
      else if (!back && F.has("sleep")) { const a = amt * (W.rnd() < 0.3 ? 60 : 1); W.now += a; op = "sleep " + Math.round(a / 1000) + " s"; }
    }
    else if (r < 0.96 && F.has("replay")) { const old = t.lastText; if (old) { W.store.set("snowDay.v1", old); W.tabs.forEach((o) => { if (!o.closed) o.queue.push({ key: "snowDay.v1", newValue: old }); }); } }
    if (W.rnd() < 0.05) t.lastText = W.store.get("snowDay.v1");
    const q = W.rnd(), ms = q < 0.03 ? 11.5 * 60000 : q < 0.08 ? 70000 : q < 0.2 ? 5000 : 20 + W.rnd() * 300; W.run(ms, q < 0.08 ? 200 : 20);
    L.push(`${i}: ${op}; +${Math.round(ms)} ms; disk ${W.disk().players[0].coins} sum ${sum} live ${W.tabs.map((x) => (x.closed ? "x" : x.S.player.coins + (x.hidden ? "h" : "") + (x.frozen ? "F" : ""))).join(",")}`);
  }
  if (verbose) { W.trace = []; console.log('before settle', JSON.stringify(W.disk().w), 'now', W.now); W.tabs.forEach((t, i) => { if (!t.closed) console.log(' tab', i, 'frozen', t.frozen, 'queue', t.queue.length, 'timers', t.timers.length, 'coins', t.S.player.coins); }); }
  W.tabs.forEach((t) => { t.frozen = false; if (t.hidden && !t.closed) t.hide(false); }); W.run(30000);
  if (verbose) console.log(W.trace.map((x) => JSON.stringify(x)).join('\n'));
  if (verbose) console.log(L.slice(-(+process.argv[7] || 10)).join("\n"));
  return { c: W.disk().players[0].coins, sum };
}
let shown = 0;
for (let seed = S0; seed <= S1 && shown < 2; seed++) for (const lag of LAGS) {
  const full = go(seed, lag, 300); if (full.c === full.sum) continue;
  let N = 1; for (; N <= 300; N++) { const r = go(seed, lag, N); if (r.c !== r.sum) break; }
  console.log(`seed ${seed} lag ${lag}: first ${full.c > full.sum ? "MINT/any" : "loss"} after op ${N - 1}`, JSON.stringify(go(seed, lag, N, true))); shown++; if (shown >= 2) break;
}

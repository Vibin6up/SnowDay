import { world, player } from "./h.mjs";
const root = process.argv[2], seed = +process.argv[3], lag = +process.argv[4];
const one = (coins, more) => ({ players: [player(1, coins, more)], settings: { v: 3 } });
function go(N, verbose) {
  const W = world({ root, save: one(0), lag, seed: seed * 7 + 1 }); let sum = 0, answers = 0; W.tab(); W.tab(); const logl = [];
  for (let i = 0; i < N; i++) {
    const open = W.tabs.filter((t) => !t.closed), r = W.rnd();
    const t = open[Math.floor(W.rnd() * open.length)], ti = W.tabs.indexOf(t); let op = "-";
    if (r < 0.08 && open.length < 25) { W.tab(); op = "open"; }
    else if (r < 0.12 && open.length > 2) { t.close(); op = "close " + ti; }
    else if (r < 0.60) { const c = 1 + Math.floor(W.rnd() * 5); if (t.S.player) { t.S.addCoins(c); sum += c; op = `add ${c} tab ${ti}${t.hidden ? " (hidden)" : ""}`; } }
    else if (r < 0.70) { if (t.S.player) { t.S.recordAnswer("add", true, 500); answers++; op = "answer " + ti; } }
    else if (r < 0.78) { t.S.flush(); op = "flush " + ti; }
    else if (r < 0.84) { t.hide(!t.hidden); op = (t.hidden ? "hide " : "show ") + ti; }
    else if (r < 0.88) { t.S.sync(); op = "sync " + ti; }
    else if (r < 0.92) {} else if (r < 0.94) {} else if (r < 0.96) {}
    if (W.rnd() < 0.05) t.lastText = 1;
    const q = W.rnd(), ms = q < 0.03 ? 11.5 * 60000 : q < 0.08 ? 70000 : q < 0.2 ? 5000 : 20 + W.rnd() * 300; W.run(ms, q < 0.08 ? 200 : 20);
    logl.push(`${i}: ${op}; then ${Math.round(ms)} ms; disk ${W.disk().players[0].coins} sum ${sum} live ${W.tabs.map((x) => (x.closed ? "x" : x.S.player.coins + (x.hidden ? "h" : ""))).join(",")}`);
  }
  W.tabs.forEach((t) => { if (t.hidden && !t.closed) t.hide(false); }); W.run(30000);
  if (verbose) console.log(logl.slice(-14).join("\n"));
  return { c: W.disk().players[0].coins, sum, ans: (W.disk().players[0].stats.skills.add || [0, 0])[1], answers };
}
let first = -1; for (let N = 1; N <= 300; N++) { const r = go(N); if (r.c !== r.sum || r.ans !== r.answers) { first = N; console.log("first loss after op", N - 1, JSON.stringify(r)); break; } }
if (first > 0) go(first, true);

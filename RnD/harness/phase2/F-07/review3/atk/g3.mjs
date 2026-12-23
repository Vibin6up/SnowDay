// Fuzz with purchases, two players, a full disk, back-forward cache, kills. node f3.mjs <root> <s0> <s1> <flags> [lags]
import { world, player } from "./h2.mjs";
const root = process.argv[2], S0 = +process.argv[3], S1 = +process.argv[4], F = new Set((process.argv[5] || "").split(",")), LAGS = (process.argv[6] || "0,0.1,0.5").split(",").map(Number);
const PRICE = (i) => 5 + (i * 7) % 36, ITEMS = Array.from({ length: 30 }, (_, i) => "pet:x" + i);
let runs = 0, bad = 0, lossRuns = 0; const out = [];
for (let seed = S0; seed <= S1; seed++) for (const lag of LAGS) {
  const NP = F.has("two") ? 2 : 1;
  const W = world({ root, save: { players: Array.from({ length: NP }, (_, i) => player(i + 1, 0)), settings: { v: 3 } }, lag, seed: seed * 13 + 5 });
  const LOG = []; const sum = [0, 0], K = [0, 0], who = new Map(), minted = [];
  const open1 = () => { const t = W.tab(); const k = Math.floor(W.rnd() * NP); t.S.player = t.S.players.find((p) => p.id === "p" + (k + 1)) || null; who.set(t, k); return t; };
  open1(); open1();
  const price = (owned) => (owned || []).reduce((a, id) => a + PRICE(+id.slice(5)), 0);
  const check = (where) => {
    const raw = W.store.get("snowDay.v1"); if (!raw) return; const d = JSON.parse(raw);
    d.players.forEach((p) => { const k = +p.id.slice(1) - 1; if (p.coins + price(p.owned) > sum[k] && !minted.length) minted.push({ where, k, coins: p.coins, owned: (p.owned || []).length, paid: price(p.owned), sum: sum[k] }); });
    W.tabs.forEach((t) => { if (t.closed || t.frozen || !t.S.player) return; const p = t.S.player, k = who.get(t); if (p.coins + price(p.owned) > sum[k] && !minted.length) minted.push({ where, live: W.tabs.indexOf(t), k, coins: p.coins, paid: price(p.owned), sum: sum[k] }); });
  };
  for (let i = 0; i < 300; i++) {
    const open = W.tabs.filter((t) => !t.closed), r = W.rnd();
    const t = open[Math.floor(W.rnd() * open.length)], k = who.get(t), live = !t.frozen && t.S.player && t.S.players.includes(t.S.player);
    if (r < 0.08 && open.length < (F.has("many") ? 60 : 25)) open1();
    else if (r < 0.12 && open.length > 2) {
      if (F.has("kill") && W.rnd() < 0.5) { if (!t.frozen) { const pk = t.wAt === t.writes ? (t.pend || 0) : 0; K[k] += pk; } t.closed = true; }
      else if (!t.frozen) t.close(); }
    else if (r < 0.50) { const c = 1 + Math.floor(W.rnd() * 5); if (live) { t.S.addCoins(c); sum[k] += c; t.pend = (t.wAt === t.writes ? (t.pend || 0) : 0) + c; t.wAt = t.writes; } }
    else if (r < 0.62) { const it = ITEMS[Math.floor(W.rnd() * ITEMS.length)]; if (live) { const w0 = t.writes; t.S.buy(it, PRICE(+it.slice(5))); if (t.writes > w0) { t.pend = 0; t.wAt = t.writes; } } }
    else if (r < 0.70) { if (live) t.S.recordAnswer("add", true, 500); }
    else if (r < 0.78) { if (!t.frozen) t.S.flush(); }
    else if (r < 0.84) { if (!t.frozen) t.hide(!t.hidden); }
    else if (r < 0.88) { if (!t.frozen) t.S.sync(); }
    else if (r < 0.92 && F.has("bfc")) {   // into the back-forward cache, or out of it: no events arrive in there
      if (!t.frozen) { t.fire("pagehide", { persisted: true }); t.frozen = true; } else { t.queue = []; t.view = new Map(W.store); t.frozen = false; t.fire("pageshow", { persisted: true }); } }
    else if (r < 0.94 && F.has("clock")) W.now += (W.rnd() < 0.5 ? 1 : -1) * Math.floor(W.rnd() * 3 * 864e5);
    else if (r < 0.97 && F.has("full")) W.full = !W.full;
    const q = W.rnd(); W.run(q < 0.03 ? 11.5 * 60000 : q < 0.08 ? 70000 : q < 0.2 ? 5000 : 20 + W.rnd() * 300, q < 0.08 ? 200 : 20);
    check(i); { const dk = JSON.parse(W.store.get('snowDay.v1')), p = dk.players[0]; LOG.push(`${i}: r=${r.toFixed(3)} tab ${W.tabs.indexOf(t)} full=${!!W.full} | disk c ${p.coins} paid ${price(p.owned)} tot ${p.coins + price(p.owned)} by ${dk.w && dk.w.by.slice(-4)} g ${dk.w && dk.w.g} | sum ${sum[0]} K ${K[0]} | live ${W.tabs.map((x) => (x.closed ? 'x' : x.S.player ? (x.S.player.coins + price(x.S.player.owned)) + '/' + x.S.player.owned.length + (x.hidden ? 'h' : '') + (x.S.canSave ? '' : '!') : '-')).join(' ')}`); }
  }
  W.full = false;
  W.tabs.forEach((t) => { if (t.closed) return; if (t.frozen) { t.queue = []; t.view = new Map(W.store); t.frozen = false; t.fire("pageshow", { persisted: true }); } if (t.hidden) t.hide(false); }); W.run(60000); check("end");
  runs++; const d = W.disk(); let wrong = false, lost = false;
  d.players.forEach((p) => { const k = +p.id.slice(1) - 1, got = p.coins + price(p.owned), want = sum[k] - K[k]; if (got !== want) wrong = true; if (K[k]) lost = true;
    if (got !== want) out.push({ seed, lag, k, coins: p.coins, owned: (p.owned || []).length, paid: price(p.owned), earned: sum[k], unwrittenAtKill: K[k], off: got - want }); });
  const lives = W.tabs.filter((t) => !t.closed && t.S.player).map((t) => { const p = d.players.find((x) => x.id === t.S.player.id); return p && p.coins === t.S.player.coins && JSON.stringify((p.owned || []).slice().sort()) === JSON.stringify(t.S.player.owned.slice().sort()); });
  if (lives.some((x) => !x)) { wrong = true; out.push({ seed, lag, where: "a tab disagrees with the disk" }); }
  if (minted.length) { wrong = true; out.push({ seed, lag, minted: minted[0] }); }
  if (minted.length) console.log(LOG.slice(Math.max(0, minted[0].where - 22), minted[0].where + 2).join('\n'));
  if (wrong) bad++; if (lost) lossRuns++;
}
console.log([...F].join("+").padEnd(26), "runs", runs, "wrong", bad, "(runs with a kill that had unwritten coins:", lossRuns + ")", JSON.stringify(out.slice(0, 4)));

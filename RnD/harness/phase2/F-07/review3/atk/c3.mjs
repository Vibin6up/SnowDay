import { world, player } from "./h.mjs";
const root = process.argv[2], S0 = +process.argv[3], S1 = +process.argv[4], MODE = process.argv[5] || "clean";
const one = (coins, more) => ({ players: [player(1, coins, more)], settings: { v: 3 } });
let mint = 0, loss = 0, runs = 0; const bad = [];
for (let seed = S0; seed <= S1; seed++) for (const lag of [0, 0.1, 0.5]) {
  const W = world({ root, save: one(0), lag, seed: seed * 7 + 1 }); let K = 0; const kills = [], replays = []; let sum = 0, answers = 0, minted = false; W.tab(); W.tab();
  const check = (where) => {
    const raw = W.store.get("snowDay.v1"); if (!raw) return; const c = JSON.parse(raw).players[0].coins;
    const live = Math.max(...W.tabs.filter((t) => !t.closed).map((t) => (t.S.player ? t.S.player.coins : 0)));
    if (c > sum || live > sum) { if (!minted) bad.push({ seed, lag, where, disk: c, live, sum }); minted = true; }
  };
  for (let i = 0; i < 300; i++) {
    const open = W.tabs.filter((t) => !t.closed), r = W.rnd();
    const t = open[Math.floor(W.rnd() * open.length)];
    if (r < 0.08 && open.length < 25) W.tab();
    else if (r < 0.12 && open.length > 2) { if (MODE === "rough" && W.rnd() < 0.5) { const pk = t.wAt === t.writes ? (t.pend || 0) : 0; K += pk; kills.push({ i, tab: W.tabs.indexOf(t), unwritten: pk, hidden: t.hidden, frozen: t.frozen }); t.kill(); } else t.close(); }
    else if (r < 0.60) { const c = 1 + Math.floor(W.rnd() * 5); if (t.S.player) { t.S.addCoins(c); sum += c; t.pend = (t.wAt === t.writes ? (t.pend || 0) : 0) + c; t.wAt = t.writes; } }
    else if (r < 0.70) { if (t.S.player) { t.S.recordAnswer("add", true, 500); answers++; } }
    else if (r < 0.78) t.S.flush();
    else if (r < 0.84) t.hide(!t.hidden);
    else if (r < 0.88) t.S.sync();
    else if (r < 0.92 && MODE !== "clean") t.frozen = !t.frozen;
    else if (r < 0.94 && MODE === "rough") W.now += (W.rnd() < 0.5 ? 1 : -1) * Math.floor(W.rnd() * 20 * 60000);
    else if (r < 0.96 && MODE !== "clean") { const old = t.lastText; if (old) { replays.push(i); W.store.set("snowDay.v1", old); W.tabs.forEach((o) => { if (!o.closed) o.queue.push({ key: "snowDay.v1", newValue: old }); }); } }
    if (W.rnd() < 0.05) t.lastText = W.store.get("snowDay.v1");
    const q = W.rnd(); W.run(q < 0.03 ? 11.5 * 60000 : q < 0.08 ? 70000 : q < 0.2 ? 5000 : 20 + W.rnd() * 300, q < 0.08 ? 200 : 20);
    check(i);
  }
  W.tabs.forEach((t) => { t.frozen = false; if (t.hidden && !t.closed) t.hide(false); }); W.run(30000); check("end");
  const c = W.disk().players[0].coins; runs++;
  if (c > sum) mint++; else if (c < sum) { loss++; console.log(JSON.stringify({ seed, lag, sum, disk: c, lost: sum - c, K, explained: sum - c === K, kills: kills.filter((k) => k.unwritten), replays: replays.length })); if (MODE === "clean") bad.push({ seed, lag, where: "LOSS", disk: c, sum }); }
  const live = W.tabs.filter((t) => !t.closed).map((t) => t.S.player && t.S.player.coins);
  if (MODE === "clean" && live.some((x) => x !== c)) bad.push({ seed, lag, where: "tabs disagree", live: [...new Set(live)], disk: c });
  const sk = W.disk().players[0].stats.skills.add;
  if (MODE === "clean" && (sk ? sk[1] : 0) !== answers) bad.push({ seed, lag, where: "answers", got: sk, answers });
}
console.log(MODE, S0, S1, "runs", runs, "mint", mint, "loss", loss, "problems", bad.length, JSON.stringify(bad.slice(0, 4)));

import { world, player } from "./h.mjs";
const root = process.argv[2]; const one = (c) => ({ players: [player(1, c), player(2, 9)], settings: { v: 3, qCount: 8 } });
const ok = (n, c, info) => console.log(c ? "PASS" : "FAIL", n, info === undefined ? "" : JSON.stringify(info));
{ const W = world({ root, save: one(7) }), t = W.tab({ load: false });
  t.S.persist(); t.S.persist(true); t.S.flush(); t.S.sync(); W.run(5000); const untouched = W.store.get("snowDay.v1") === JSON.stringify(one(7));
  t.S.settings.qCount = 3; t.S.persist(true); W.run(3000); const still = W.store.get("snowDay.v1") === JSON.stringify(one(7));
  t.S.load(); W.run(5000); const d = W.disk();
  ok("persist/flush/sync before load: stored save untouched; after load both players there", untouched && still && d.players.length === 2 && d.players[0].coins === 7, { untouched, still, n: d.players.length, q: d.settings.qCount, memQ: t.S.settings.qCount }); }
{ // storage that throws (blocked cookies / some private modes)
  const W = world({ root, save: one(7) }); const t = W.tab({ load: false }); const ls = t.ctx.localStorage; let err = null;
  ["getItem", "setItem", "removeItem", "key"].forEach((k) => { ls[k] = () => { throw new Error("SecurityError"); }; }); Object.defineProperty(ls, "length", { get() { throw new Error("SecurityError"); } });
  try { t.S.load(); t.S.players.push(t.S.normPlayer({ name: "A" })); t.S.player = t.S.players[0]; t.S.addCoins(3); t.S.buy("hat:a", 1); t.S.collectOnce("flake1", 1); t.S.saveClock(); W.run(30000); t.fire("pagehide"); } catch (e) { err = String(e.stack).slice(0, 300); }
  ok("storage refuses everything: no exception, child told once", !err && t.S.canSave === false, { err, canSave: t.S.canSave, notices: W.notices.map((n) => n.kind) }); }

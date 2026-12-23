/* One browser, many tabs: nothing earned is lost, nothing is counted twice, nothing is overwritten. */
import test from "node:test";
import assert from "node:assert/strict";
import { world, player } from "./lib/tabs.mjs";

const one = (coins, more) => ({ players: [player(1, coins, more)], settings: { v: 3 } });
const coins = (W) => W.disk().players[0].coins;
const DAY = 864e5, BAK = "snowDay.v1.bak";

for (const n of [2, 13, 20, 40]) for (const lag of [0, 0.3]) {
  test(`${n} tabs each earn 1 coin${lag ? ", writes arriving late" : ""}: exactly ${n}, also minutes later`, () => {
    const W = world({ save: one(0), lag }); const tabs = Array.from({ length: n }, () => W.tab());
    tabs.forEach((t) => { t.S.addCoins(1); W.run(200); });
    W.run(20000); assert.equal(coins(W), n);
    const writes = () => tabs.reduce((a, t) => a + t.writes, 0), w = writes();
    W.run(700000, 200); assert.equal(coins(W), n); assert.equal(writes(), w, "the tabs come to rest");
  });
}

test("random earning, answers and page loads in up to 25 tabs add up exactly", () => {
  for (let seed = 1; seed <= 4; seed++) {
    const W = world({ save: one(0), lag: 0.4, seed }); let sum = 0, answers = 0; W.tab();
    for (let i = 0; i < 150; i++) {
      const open = W.tabs.filter((t) => !t.closed);
      if (W.rnd() < 0.15 && open.length < 25) W.tab();
      const t = open[Math.floor(W.rnd() * open.length)];
      if (W.rnd() < 0.7) { const c = 1 + Math.floor(W.rnd() * 5); t.S.addCoins(c); sum += c; } else { t.S.recordAnswer("add", true, 500); answers++; }
      W.run(W.rnd() < 0.1 ? 5000 : 20 + W.rnd() * 300);
    }
    W.run(20000); assert.equal(coins(W), sum, "seed " + seed); assert.equal(W.disk().players[0].stats.skills.add[1], answers, "seed " + seed);
  }
});

test("a tab whose name was dropped from the list never adds its coins again", () => {
  const W = world({ save: one(0) }), a = W.tab(), b = W.tab();
  a.S.addCoins(10); a.S.flush(); W.run(100);
  const d = W.disk(), mine = d.w.by; d.w.cut = d.w.seen[mine][1]; delete d.w.seen[mine];
  d.w.g++; d.w.seen.other = [1, d.w.g]; d.w.by = "other"; d.players[0].coins += 5; d.d = [];
  W.store.set("snowDay.v1", JSON.stringify(d)); a.queue.push({ key: "snowDay.v1", newValue: JSON.stringify(d) });
  W.run(20000); assert.equal(coins(W), 15);
  b.S.addCoins(1); W.run(5000); assert.equal(coins(W), 16);
});

test("250 page loads in a row, each earning a coin, keep the list and the sum right", () => {
  const W = world({ save: one(0) }), a = W.tab(); a.S.addCoins(10); W.run(100);
  for (let i = 0; i < 250; i++) { const b = W.tab(); b.S.addCoins(1); W.run(i % 2 ? 400 : 20000, 100); b.close(); }
  W.run(5000); assert.equal(coins(W), 260); a.S.addCoins(1); W.run(5000); assert.equal(coins(W), 261); assert.equal(Object.keys(W.disk().w.seen).length, 200);
});

test("a golden snowflake pays once, one tab after the other or both at once", () => {
  for (const lag of [0, 0.2]) {
    const W = world({ save: one(100, { townFound: { day: "2027-01-11", ids: [] } }), lag }), a = W.tab(), b = W.tab();
    a.S.collectOnce("flake3", 1); b.S.collectOnce("flake3", 1); W.run(5000);
    b.S.collectOnce("flake1", 1); W.run(5000); assert.equal(a.S.collectOnce("flake1", 1), false); W.run(5000);
    const p = W.disk().players[0]; assert.equal(p.coins, 102); assert.deepEqual([...p.townFound.ids].sort(), ["flake1", "flake3"]);
    assert.equal(Object.values(p.stats.daily)[0].coins, 2);
    assert.equal(a.S.player.coins, 102); assert.equal(b.S.player.coins, 102);
  }
});

const MIN = 60000;
test("a clock set back or forward by minutes, hours or days never adds or loses a coin", () => {
  for (const jump of [-11, -700, -3000, 11, 700, 3000]) {
    const W = world({ save: one(0) }), a = W.tab(), b = W.tab();
    a.S.addCoins(10); a.S.flush(); W.run(100); W.now += jump * MIN;
    a.S.addCoins(1); a.S.flush(); W.run(10 * MIN, 1000); b.S.addCoins(1); W.run(5000); assert.equal(coins(W), 12, jump + " min");
    W.now -= 2 * jump * MIN; a.S.addCoins(1); W.run(20000); assert.equal(coins(W), 13, "saved soon after the jump");
  }
  for (let seed = 1; seed <= 6; seed++) {
    const W = world({ save: one(0), lag: 0.3, seed }); let sum = 0; for (let i = 0; i < 6; i++) W.tab();
    for (let i = 0; i < 80; i++) {
      const c = 1 + Math.floor(W.rnd() * 5); W.tabs[Math.floor(W.rnd() * 6)].S.addCoins(c); sum += c; W.run(20 + W.rnd() * 900);
      if (W.rnd() < 0.2) W.now += (W.rnd() - 0.5) * [20, 600, 8000][i % 3] * MIN;
      assert.ok(coins(W) <= sum);
    }
    W.run(20000); assert.equal(coins(W), sum, "seed " + seed);
  }
});

test("a change overwritten in the same instant survives sleep, and its tab being closed", () => {
  for (const what of ["sleep", "close"]) {
    const W = world({ save: one(0), lag: 1e-6 }), a = W.tab(), b = W.tab();
    a.S.addCoins(5); b.S.addCoins(2); a.S.flush();
    if (what === "close") { a.S.addCoins(1); a.close(); } else a.frozen = true;
    b.S.flush(); W.run(30 * MIN, 1000); a.frozen = false;
    for (let i = 0; i < 3; i++) { [a, b].forEach((t) => t.closed || t.events()); W.run(6000); }
    assert.equal(coins(W), what === "close" ? 8 : 7, what);
  }
});

test("a change in a hidden tab is stored at once, and one still waiting when the tab is hidden or put to sleep", () => {
  for (const how of ["visibilitychange", "freeze", "pagehide"]) {
    const X = world({ save: one(0) }), a = X.tab(); a.S.addCoins(1); a.S.flush(); a.S.addCoins(7); assert.equal(coins(X), 1);
    a.hidden = true; a.fire(how); assert.equal(coins(X), 8, how); a.S.addCoins(2); assert.equal(coins(X), 10);
  }
});

test("hidden tabs write only for their own changes", () => {
  const W = world({ save: one(0) }), tabs = Array.from({ length: 40 }, () => W.tab()); tabs.slice(1).forEach((t) => { t.hidden = true; });
  for (let i = 0; i < 30; i++) { tabs.forEach((t) => t.S.addCoins(1)); W.run(1000); }
  tabs.forEach((t) => assert.ok(t.writes <= (t.hidden ? 31 : 17), "" + t.writes)); W.run(30000); assert.equal(coins(W), 1200);
  const idle = W.tab(); idle.hidden = true; tabs[0].S.addCoins(1); W.run(20000); assert.equal(idle.writes, 0);
});

test("what went back to the shop is not left on: pet, ride, trail, clothes, porch", () => {
  const put = {
    "pet:fox": (S) => S.equipItem("pet", "fox"), "ride:skis": (S) => S.equipRide("skis"), "trail:gold": (S) => S.equipItem("trail", "gold"),
    "hat:crown": (S) => { S.player.look = { skin: 1, hat: "crown" }; S.persist(); }, "suit:cat": (S) => { S.player.look = { skin: 1, suit: "cat" }; S.persist(); },
    "porch:door:gold": (S) => S.setPorch({ door: "gold" }), "porch:yard:snowdog": (S) => S.setYardSpot("lawnLeft", "snowdog")
  };
  for (const [item, use] of Object.entries(put)) for (const later of [0, 1]) for (const lag of [0.2, 1e-6]) {
    const W = world({ save: one(100, { owned: ["pet:owl"], equip: { pet: "owl" } }), lag }), a = W.tab(), b = W.tab();
    a.S.buy("game:studio", 80); W.now += later; if (b.S.buy(item, 80)) use(b.S);
    for (let i = 0; i < 4; i++) { W.run(3000); a.events(); b.events(); }
    const gone = !W.disk().players[0].owned.includes(item); if (later) assert.ok(gone, item);
    const told = W.notices.filter((n) => n.kind === "undone").map((n) => n.tab); assert.deepEqual(told, [gone ? 1 : 0], "only the tab that lost it is told");
    for (const p of [W.disk().players[0], a.S.player, b.S.player]) {
      assert.equal(p.coins, 20); assert.equal(p.owned.length, 2);
      const on = JSON.stringify([p.equip, p.look, p.porch]).includes('"' + item.split(":").pop() + '"');
      assert.equal(on, !gone, item + " " + JSON.stringify(p.equip)); if (gone || !item.startsWith("pet")) assert.equal(p.equip.pet, "owl");
    }
  }
});

test("two purchases in the same instant: only what the coins pay for stays", () => {
  const W = world({ save: one(100), lag: 0.2 }), a = W.tab(), b = W.tab();
  assert.equal(a.S.buy("ride:skis", 80), true); W.now += 1; b.S.buy("pet:fox", 70); W.run(5000);
  let p = W.disk().players[0]; assert.deepEqual(p.owned, ["ride:skis"]); assert.equal(p.coins, 20);
  assert.deepEqual([...b.S.player.owned], ["ride:skis"]); assert.deepEqual(W.notices.map((n) => [n.tab, n.kind]), [[1, "undone"]]);
  b.S.addCoins(80); W.run(5000); b.S.buy("ride:board", 30); a.S.buy("ride:board", 30); W.run(5000);   // the same item twice is paid once
  p = W.disk().players[0]; assert.equal(p.coins, 70); assert.deepEqual(p.owned, ["ride:skis", "ride:board"]);
});

test("buyAsync: under the browser's lock the second tab is told no; without locks it still works", async () => {
  const W = world({ save: one(100), locks: true }), a = W.tab(), b = W.tab();
  const both = Promise.all([a.S.buyAsync("ride:skis", 80), b.S.buyAsync("pet:fox", 70)]);
  for (let i = 0; i < 40; i++) { await new Promise(setImmediate); W.run(20); }
  assert.deepEqual(await both, [true, false]); assert.equal(coins(W), 20);
  const X = world({ save: one(100) }).tab(); assert.equal(await X.S.buyAsync("ride:skis", 80), true); assert.equal(await X.S.buyAsync("pet:fox", 70), false);
});

test("a purchase another tab wrote over comes back at once", () => {
  const W = world({ save: one(100), lag: 0.0001 }), a = W.tab(), b = W.tab();
  a.S.buy("ride:skis", 60); b.S.addCoins(1); b.S.flush(); a.events();
  assert.deepEqual(W.disk().players[0].owned, ["ride:skis"]); assert.equal(coins(W), 41);
});

const thirty = { players: Array.from({ length: 30 }, (_, i) => player(i + 1, 100 + i)), settings: { v: 3, qCount: 8 } };
const broken = () => world({ save: JSON.stringify(thirty).slice(0, -30), extra: { [BAK]: "2027-01-10|" + JSON.stringify(thirty) } });
const spare = (W) => { const v = W.store.get(BAK); return JSON.parse(v.slice(v.indexOf("|") + 1)).players.length; };

test("after an unreadable save the spare copy stays, and is offered on every visit, until someone decides", () => {
  const W = broken(); let t = W.tab();
  t.S.players.push(t.S.normPlayer({ name: "New" })); t.S.persist(); W.run(9000); t.close();
  for (let day = 1; day <= 3; day++) { W.now += DAY; t = W.tab(); W.run(9000); assert.equal(spare(W), 30); if (day < 3) t.close(); }
  assert.equal(W.notices.filter((n) => n.kind === "corrupt" && n.info.goodDay === "2027-01-10").length, 4);
  assert.equal(t.S.restoreGood(), 30); assert.equal(W.disk().players.length, 31); assert.equal(W.disk().settings.qCount, 8); t.close();
  W.now += DAY; W.tab(); W.run(9000); assert.equal(W.notices.length, 4, "not asked again"); assert.equal(spare(W), 31, "renewed again");
});

test("starting fresh is a choice; then the spare copy is renewed and old damaged text goes after 30 days", () => {
  const W = broken(), t = W.tab(); t.S.players.push(t.S.normPlayer({ name: "New" })); t.S.startFresh(); t.S.persist(); W.run(9000); t.close();
  const kept = () => [...W.store.keys()].filter((k) => k.startsWith("snowDay.v1.corrupt.")).length;
  W.now += DAY; W.tab(); W.run(9000); assert.equal(spare(W), 1); assert.equal(W.notices.length, 1); assert.equal(kept(), 1);
  W.now += 31 * DAY; W.tab(); W.run(9000); assert.equal(kept(), 0);
});

test("at most three damaged saves are kept, the newest", () => {
  const W = broken(); for (let i = 0; i < 5; i++) { const t = W.tab(); W.run(9000); t.close(); W.store.set("snowDay.v1", "{bad" + i); W.now += DAY; }
  assert.deepEqual([...W.store].filter(([k]) => k.startsWith("snowDay.v1.corrupt.")).map(([, v]) => v).sort(), ["{bad1", "{bad2", "{bad3"]); assert.equal(spare(W), 30);
});

test("a player removed in another tab: their tab is told, and the player stays removed", () => {
  const W = world({ save: { players: [player(1, 5), player(2, 5)], settings: { v: 3 } } }), a = W.tab(), b = W.tab();
  a.S.players = a.S.players.filter((p) => p.id !== "p1"); a.S.persist(); W.run(3000);
  b.S.addCoins(5); W.run(5000); b.close();
  assert.deepEqual(W.notices.map((n) => [n.tab, n.kind]), [[1, "removed"]]); assert.deepEqual(W.disk().players.map((p) => p.id), ["p2"]);
});

test("asking to save before the save was read keeps the stored players and does not block later saves", () => {
  const W = world({ save: one(7) }), t = W.tab({ load: false });
  t.S.persist(); t.S.persist(true); W.run(3000); assert.equal(coins(W), 7);
  t.S.load(); t.S.player = t.S.players[0]; t.S.addCoins(1); W.run(3000); assert.equal(coins(W), 8);
});

test("a purchase or a find that cannot be stored did not happen", () => {
  for (const order of [[0, 1, 2], [2, 1, 0], [1, 2, 0]]) for (const lag of [0, 0.3]) {
    const W = world({ save: one(42), lag }), T = [W.tab(), W.tab(), W.tab()]; W.run(4000); W.full = true;
    ["pet:a", "pet:b", "pet:c"].forEach((it, i) => { assert.equal(T[i].S.buy(it, 30), false); assert.equal(T[i].S.collectOnce("flake1", 1), false); assert.equal(T[i].S.player.coins, 42); W.run(1500); });
    assert.equal(W.notices.filter((n) => n.kind === "notbought").length, 3);
    W.full = false; order.forEach((i) => { T[i].S.flush(); W.run(300); }); W.run(40000);
    const p = W.disk().players[0]; assert.equal(p.coins, 42); assert.equal(p.owned.length, 0); assert.equal(p.townFound ? p.townFound.ids.length : 0, 0);
    assert.equal(T[0].S.buy("pet:a", 30), true); assert.equal(T[0].S.collectOnce("flake1", 1), true); W.run(5000); assert.equal(coins(W), 13);
  }
});

test("coins and results of a finished game are stored at once", () => {
  const W = world({ save: one(0) }), a = W.tab(); a.S.recordAnswer("add", true, 400); W.run(500);
  a.S.addCoins(12); a.S.recordGame("sled", 5, { stars: 1, maxStars: 3 }); assert.equal(coins(W), 12); assert.equal(W.disk().players[0].stats.plays.sled, 1);
});

test("players brought back while a tab from yesterday is open are not paid twice", () => {
  for (const hidden of [true, false]) for (const notNow of [false, true]) {
    const W = world({ save: one(100) }), a = W.tab(); W.run(8000); for (let i = 0; i < 6; i++) { a.S.addCoins(5); W.run(2500); }
    W.now += DAY; const b = W.tab(); W.run(9000); b.close(); a.S.addCoins(3); W.run(5000);   // the +3 is newer than the spare copy
    a.hidden = hidden; W.store.set("snowDay.v1", W.store.get("snowDay.v1").slice(0, -40));
    const r = W.tab(); if (notNow) { r.S.players.push(r.S.normPlayer({ name: "New" })); r.S.persist(); W.run(9000); }
    r.S.restoreGood(); W.run(30000); a.hidden = false; a.fire("visibilitychange"); W.run(30000);
    const p = W.disk().players.find((x) => x.id === "p1"); assert.ok(p.coins <= 133 && p.coins >= 130, hidden + " " + notNow + " " + p.coins);
  }
});

test("a tab with the version from before this one, in every order: nothing overwritten, nothing twice", () => {
  for (const lag of [0, 0.3]) {
    { // open since before the update
      const W = world({ save: one(100), lag }), o = W.tab({ old: true }), n = W.tab(); W.run(3000);
      for (let i = 0; i < 20; i++) { n.S.addCoins(3); W.run(2500); } assert.equal(n.S.buy("pet:fox", 80), true); W.run(3000);
      n.hidden = true; o.S.addCoins(2); W.run(lag ? 1000 : 100); assert.equal(coins(W), 82, "put right at once, also by a hidden tab"); n.hidden = false; W.run(9000); n.S.addCoins(1); W.run(9000);
      for (let i = 0; i < 3; i++) { o.S.addCoins(2); W.run(9000); n.S.addCoins(1); W.run(9000); }
      const p = W.disk().players[0]; assert.equal(p.coins, 92); assert.deepEqual(p.owned, ["pet:fox"]); assert.equal(W.notices.length, 0);
    }
    for (const first of ["closed", "hidden", "visible"]) { // opened after the new version wrote
      const W = world({ save: one(100), lag }), n1 = W.tab(), n2 = W.tab(); W.run(3000); n2.hidden = true;
      n1.S.addCoins(5); n1.S.flush(); W.run(3000); if (first === "closed") n1.close(); else n1.hidden = first === "hidden";
      const o = W.tab({ old: true }); o.S.addCoins(3); W.run(20000); n2.hidden = false; n2.S.addCoins(1); W.run(20000); assert.equal(coins(W), 109, first);
    }
    { // the new tab opens on what the old one wrote, while another new one is open; a new tab that never saw the first changes
      const W = world({ save: one(100), lag }), o = W.tab({ old: true }), n1 = W.tab(); W.run(3000);
      n1.S.addCoins(10); W.run(3000); o.S.addCoins(2); const n3 = W.tab(); W.run(9000); n3.S.addCoins(1); W.run(9000); assert.equal(coins(W), 113);
      for (let i = 0; i < 30; i++) { n1.S.addCoins(1); W.run(2500); } n1.close(); n3.close(); const n4 = W.tab(); W.run(3000);
      o.S.addCoins(4); W.run(20000); assert.ok(coins(W) === 143 || coins(W) === 147, "" + coins(W));   // the old tab's 4 may go, the 143 stay
      assert.equal(n4.S.player.coins, coins(W));
    }
  }
});

test("random play in new and old tabs never pays twice, and new tabs lose nothing", () => {
  for (let seed = 1; seed <= 25; seed++) for (const lag of [0, 0.4]) {
    const W = world({ save: one(0), lag, seed }); let all = 0, fresh = 0; W.tab({ old: true }); W.tab(); W.tab();
    for (let i = 0; i < 80; i++) {
      if (W.rnd() < 0.08 && W.tabs.length < 9) W.tab({ old: W.rnd() < 0.3 });
      const t = W.tabs[Math.floor(W.rnd() * W.tabs.length)], c = 1 + Math.floor(W.rnd() * 5), old = !t.S.flush;
      t.S.addCoins(c); all += c; if (!old) fresh += c; W.run(20 + W.rnd() * 3000); assert.ok(coins(W) <= all, `seed ${seed}: ${coins(W)} of ${all}`);
    }
    W.tabs.forEach((t) => { if (t.S.flush) t.S.sync(); }); W.run(30000);
    assert.ok(coins(W) <= all && coins(W) >= fresh, `seed ${seed} lag ${lag}: ${fresh} <= ${coins(W)} <= ${all}`);
  }
});

test("a save from a newer version is never touched: the tab asks to be refreshed", () => {
  const newer = JSON.stringify({ w: { f: 99, what: "ever" }, players: "somewhere else" });
  const W = world({ save: one(5) }), a = W.tab(), b = W.tab(); a.S.addCoins(1); W.run(3000);
  b.S.addCoins(1); W.store.set("snowDay.v1", newer); a.queue.push({ key: "snowDay.v1", newValue: newer }); W.run(5000);
  const c = W.tab(); [a, b, c].forEach((t) => { t.S.addCoins(1); t.S.buy("pet:fox", 1); t.S.saveClock(); t.close(); }); W.run(5000);
  assert.equal(W.store.get("snowDay.v1"), newer); assert.deepEqual(W.notices.map((n) => n.tab + n.kind).sort(), ["-1update", "0update", "1update"]);
  assert.ok(![...W.store.keys()].some((k) => k.includes("corrupt")));   // (tab -1: the notice came while it was loading)
  assert.match(world({ save: one(1) }).tab().S.exportJSON(), /players/); assert.match((() => { const X = world({ save: one(1) }), t = X.tab(); t.S.addCoins(1); t.S.flush(); return X.store.get("snowDay.v1"); })(), /^\{"w":\{"f":\d+,/);
});

test("records other parts keep in the clock survive loading, a backup and two tabs", () => {
  const santa = { day: "2027-01-11", n: 1, door: 0, orn: 2, took: 7, fly: { seed: 7, at: 12.5 } };
  const W = world({ save: one(1, { clock: { day: "2027-01-11", sky: 0.3, santa, later: { a: 1 }, huge: "x".repeat(9000) } }) }), a = W.tab(), b = W.tab();
  const plain = (x) => JSON.parse(JSON.stringify(x));
  assert.deepEqual(plain(a.S.player.clock.santa), santa); assert.deepEqual(plain(a.S.player.clock.later), { a: 1 }); assert.equal(a.S.player.clock.huge, undefined);
  const live = a.S.player.clock.santa; b.S.player.clock.santa.n = 2; b.S.player.clock.santa.fly = null; b.S.saveClock(); W.run(3000);
  assert.equal(a.S.player.clock.santa, live, "the live object stays"); assert.equal(live.n, 2); assert.equal(live.fly, null);
  live.orn++; a.S.saveClock(); W.run(3000); const text = a.S.exportJSON(), c = world({ save: one(1) }).tab(); c.S.importJSON(text);
  assert.deepEqual(plain(c.S.players[0].clock.santa), { ...santa, n: 2, orn: 3, fly: null });
});

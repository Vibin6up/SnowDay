/* The way of an event from the game to the server (F-19): every coin counts once, whatever happens in between, and every
   refusal is obeyed as server/INTERFACE.md, "Every code", says. The server here is a stand-in (lib/cloud.mjs); the real one is
   used by tools/test_sync.py. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { cloudWorld, code, DAY } from "./lib/cloud.mjs";

const GO = 40000;   // time for the next sync
const start = async (o) => { const W = cloudWorld(o), D = W.device(o), T = await D.tab({ app: "hub" }); T.S.player = null; T.SD.App.mode = "title"; await T.signIn("kid1"); T.SD.App.mode = "hub"; return { W, D, T, a: W.server.of("kid1") }; };
const err = (status, code, more) => ({ status, body: { error: { code, message: "x", ...more } } });
/** The end every story must have: the same coins and things on both sides, each event once, nothing left behind. */
async function settled(W, tabs, D, ms = 200000) {
  const a = W.server.of("kid1"); await W.run(ms, 500);
  const ids = a.ledger.map((x) => x.id); assert.equal(new Set(ids).size, ids.length, "each event is in the ledger once");
  assert.equal(a.ledger.reduce((n, x) => n + x.n, 0), a.balance);
  tabs.forEach((T) => { assert.equal(T.me().coins, a.balance, "the game shows what the server has"); assert.deepEqual([...T.me().owned].sort(), [...a.items].sort()); assert.equal(T.SD.Sync.state.word, "saved"); });
  [].concat(D).forEach((d) => assert.equal([...d.q.values()].filter((r) => r.type !== "session").length, 0, "the queue is empty")); return a;
}

test("earning, buying, finding and placing: the ledger has each coin once, with its reason", async () => {
  const { W, D, T } = await start(); T.S.addCoins(50); T.S.buy("ride:skates", 30); T.S.collectOnce("flake1", 1); T.S.setYardSpot("porchLeft", "snow_lantern"); T.S.equipRide("skates");
  T.SD.Games.start("sled"); T.S.addCoins(2); T.SD.Games.cur = null; T.S.addCoins(4); T.S.recordGame("sled", 9, { secs: 61.4, right: 1, total: 1, coins: 6 }); T.SD.App.mode = "hub";
  const a = await settled(W, [T], D); assert.equal(a.balance, 27); assert.deepEqual(a.ledger.map((x) => x.why), ["found", "shop", "flake1", "answer", "finish"]); assert.equal(a.plays, 1);
  assert.equal(a.sections.porch.value.spots.porchLeft, "snow_lantern"); assert.equal(a.sections.equip.value.ride, "skates");
});

test("the answer is lost again and again: the batch is sent again and changes nothing", async () => {
  const { W, D, T } = await start(); let lost = 10; const handle = W.server.handle.bind(W.server);
  W.server.handle = (...x) => { const r = handle(...x); return x[1] === "/sync" && lost-- > 0 ? { lost: true } : r; };
  T.S.addCoins(10); T.S.buy("hat:bear", 5); W.server.price = {}; const a = await settled(W, [T], D, 5e6); assert.equal(a.balance, 5); assert.ok(lost <= 0);
  const times = {}; W.server.requests.forEach((b) => b.events.forEach((e) => { times[e.id] = (times[e.id] || 0) + 1; })); assert.ok(Math.max(...Object.values(times)) >= 10);
});

test("a tab killed before each single thing it does, during play and sending, then opened again: no coin lost, none made", async () => {
  let ended = false;
  for (let k = 1; k < 120 && !ended; k++) {
    const { W, D, T } = await start({ seed: k }); await W.run(2000); T.killAt = D.steps + k; let earned = 0; const earn = (n) => { if (!T.dead) { T.S.addCoins(n); earned += n; } };
    earn(40); await W.run(5000); if (!T.dead) T.S.buy("ride:skates", 30); earn(7); await W.run(GO); if (!T.dead) T.S.collectOnce("flake2", 1); earn(5); await W.run(GO); ended = !T.dead; T.kill();
    const file = JSON.parse(D.store.get("snowDay.acct.kid1")).players[0], U = await D.tab(); U.SD.App.mode = "title"; await U.signIn("kid1"); const a = await settled(W, [U], D);
    assert.ok(a.balance >= file.coins, `step ${k}: ${a.balance} on the server, ${file.coins} were stored`); assert.ok(a.balance + (a.items.has("ride:skates") ? 30 : 0) <= earned + 1, "step " + k);
  }
  assert.ok(ended, "every step was tried");
});

test("out-of-order answers: an old answer changes no coins", async () => {
  const { W, T } = await start(); T.S.addCoins(10); await W.run(GO); const C = T.SD.Sync.parts, p = T.me();
  C.apply(p, { server_time: p.cloud.at - 5000, wallet: { balance: 3, rev: 0 }, inventory: [], once: {} }, [], []); assert.equal(p.coins, 10);
  C.apply(p, { server_time: p.cloud.at + 5000, wallet: { balance: 12, rev: 3 }, inventory: ["hat:bear"], once: {} }, [{ id: "w", type: "coins", d: { amount: 4 } }], []); assert.equal(p.coins, 16); assert.ok(p.owned.includes("hat:bear"));
  C.apply(p, { server_time: p.cloud.at + 9000, once: {} }, [], []); assert.equal(p.coins, 16, "a part that is missing changes nothing");
});

test("a partial answer: the verdicts count, the missing parts stay and come later", async () => {
  const { W, D, T } = await start(); const handle = W.server.handle.bind(W.server); let n = 2;
  W.server.handle = (...x) => { const r = handle(...x); if (x[1] === "/sync" && n-- > 0) { ["wallet", "inventory", "sections", "once", "gifts", "config"].forEach((k) => delete r.body[k]); r.body.partial = true; } return r; };
  T.S.addCoins(9); await W.run(1500); assert.equal(T.me().coins, 9); await settled(W, [T], D); assert.ok(W.server.of("kid1").sections.look);
});

test("a week offline, a reload every day, then online: everything arrives once", async () => {
  const { W, D, T } = await start(); await W.run(GO); D.online = false; let tab = T, sum = 0;
  for (let d = 0; d < 7; d++) { for (let i = 0; i < 20; i++) { tab.S.addCoins(3); sum += 3; tab.S.recordAnswer("m4_mult", true, 800); await W.run(1000); } assert.match(tab.SD.Sync.state.word, /offline|saving/); tab.close(); W.real += DAY; tab = await D.tab(); tab.SD.App.mode = "title"; await tab.signIn("kid1"); tab.SD.App.mode = "hub"; assert.equal(tab.me().coins, sum); }
  await W.run(GO); assert.equal(tab.SD.Sync.state.word, "offline"); D.online = true; tab.fire("online"); const a = await settled(W, [tab], D); assert.equal(a.balance, sum); assert.equal(a.answers, 140);
});

test("the clock goes back a day, or forward a year, while coins, purchases and waits are open", async () => {
  for (const jump of [-DAY, 365 * DAY, -400 * DAY]) {
    const { W, D, T } = await start(); W.server.verdict = null; T.S.addCoins(40); await W.run(1000); D.skew = jump; T.S.buy("ride:skates", 30); T.S.addCoins(5); await W.run(2000); D.skew = 0; T.S.addCoins(1);
    const a = await settled(W, [T], D); assert.equal(a.balance, 16, "jump " + jump); assert.equal(a.ledger.find((x) => x.why === "shop").n, -30, "the purchase never went before its coins");
    let held = 1; W.server.verdict = (e) => (e.type === "coins" && held-- > 0 ? { r: "held", code: "try_later", retry_after: 600 } : null); D.skew = 365 * DAY; T.S.addCoins(2); await W.run(GO); D.skew = 0; assert.equal((await settled(W, [T], D)).balance, 18, "a wait begun in the wrong year ends");
  }
});

test("a queue of 5,000 events goes out in order, in batches of at most 200 and 256 KB, at least 5 seconds apart", async () => {
  const { W, D, T } = await start(); await W.run(GO); D.online = false; let sum = 0;
  for (let i = 0; i < 5000; i++) { if (i % 2) { T.S.addCoins(1); sum++; } else T.S.recordAnswer("m4_mult", i % 3 > 0, 700); if (i % 500 === 499) await W.run(700000, 5000); }
  assert.ok(D.q.size >= 4900); assert.equal(T.me().box.length < 700, true); D.online = true; T.fire("online"); W.server.requests.length = 0; let at = 0; const handle = W.server.handle.bind(W.server);
  W.server.handle = (m, u, h, b) => { if (u === "/sync") { assert.ok(b.length <= 262144); assert.ok(W.real - at >= 4900, "apart"); at = W.real; } return handle(m, u, h, b); };
  const a = await settled(W, [T], D, 900000); assert.equal(a.balance, sum); assert.equal(a.answers, 2500); assert.ok(W.server.requests.every((b) => b.events.length <= 200));
});

test("two tabs of one child, earning and buying at once: the sum of both, no thing for coins that were spent", async () => {
  const { W, D, T } = await start(); T.S.addCoins(40); await W.run(3000); const U = await D.tab(); U.SD.App.mode = "title"; await U.signIn("kid1"); U.SD.App.mode = "hub";
  assert.equal(U.me().coins, 40); T.S.addCoins(3); U.S.addCoins(4); await W.run(3000); assert.equal(T.me().coins, 47); assert.equal(U.me().coins, 47);
  T.S.buyAsync("ride:skates", 30); U.S.buyAsync("hat:bear", 20); await W.run(3000); const a = await settled(W, [T, U], D); assert.equal(a.balance, 17); assert.equal(a.items.size, 1);
  T.S.collectOnce("flake1", 1); U.S.collectOnce("flake1", 1); assert.equal((await settled(W, [T, U], D)).balance, 18);
});

test("random play in up to six tabs that come, go and die: both sides always end the same", async () => {
  for (let seed = 1; seed <= 6; seed++) for (const o of [{}, { idb: false }, { locks: false }]) {
    const { W, D, T } = await start({ seed, ...o }); let tabs = [T]; const r = (n) => Math.floor(((seed * 7919 + W.real * 31 + tabs.length * 17) % 1000) / 1000 * n); let i = 0;
    for (i = 0; i < 90; i++) {
      const t = tabs[(i * 5 + seed) % tabs.length], what = (i * 7 + seed * 3 + r(5)) % 12;
      if (what < 6) t.S.addCoins(1 + (i % 4)); else if (what === 6) t.S.buy(["ride:skates", "pet:fox", "hat:bear"][i % 3], [30, 75, 20][i % 3]); else if (what === 7) D.online = !D.online; else if (what === 8) t.S.recordAnswer("m4_mult", true, 500);
      else if (what === 9 && tabs.length < 6) { const n = await D.tab(); n.SD.App.mode = "title"; await n.signIn("kid1"); if (n.me()) { n.SD.App.mode = "hub"; tabs.push(n); } }
      else if (what === 10 && tabs.length > 1) { t.close(); tabs = tabs.filter((x) => x !== t); } else if (what === 11 && tabs.length > 1) { t.kill(); tabs = tabs.filter((x) => x !== t); }
      await W.run(500 + (i % 7) * 4000, 500);
    }
    D.online = true; tabs.forEach((t) => t.fire("online")); await settled(W, tabs, D, 900000);
  }
});

test("two devices of one child on one day, in turn and at once: the sum of both", async () => {
  const { W, D, T } = await start(); T.S.addCoins(20); await W.run(GO); const E = W.device(), U = await E.tab(); U.SD.App.mode = "title"; await U.signIn("kid1"); U.SD.App.mode = "hub"; assert.equal(U.me().coins, 20);
  D.online = false; T.S.addCoins(5); U.S.addCoins(6); T.S.player.look.hat = "fox"; T.S.persist(); U.S.player.look.hat = "bear"; U.S.persist(); await W.run(GO); assert.equal(U.me().coins, 26); D.online = true; T.fire("online");
  T.S.collectOnce("flake3", 1); U.S.collectOnce("flake3", 1);
  const a = await settled(W, [T, U], [D, E], 700000); assert.equal(a.balance, 32, "the snowflake of the day counts once"); assert.equal(T.me().look.hat, "bear", "the last look the server took"); assert.equal(U.me().look.hat, "bear");
  assert.equal(T.S.collectOnce("flake3", 1), false);
});

test("both devices buy the same thing: paid once, the second price comes back", async () => {
  const { W, D, T } = await start(); T.S.addCoins(50); await W.run(GO); const E = W.device(), U = await E.tab(); U.SD.App.mode = "title"; await U.signIn("kid1"); U.SD.App.mode = "hub";
  D.online = E.online = false; T.S.buy("ride:skates", 30); U.S.buy("ride:skates", 30); await W.run(3000); D.online = E.online = true; T.fire("online"); U.fire("online");
  const a = await settled(W, [T, U], [D, E], 700000); assert.equal(a.balance, 20); assert.equal(a.ledger.filter((x) => x.why === "shop").length, 1);
});

/* ---------- every code of INTERFACE.md ---------- */
const refusedCodes = ["bad_event", "bad_text", "bad_id", "bad_amount", "unknown_type", "event_too_big", "unknown_item", "unknown_key", "unknown_game", "claim_limit", "already_owned", "session_seen", "unknown_gift", "wallet_full",
  "over_event_max", "over_minute", "over_day", "over_today", "santa_limit", "santa_soon", "unknown_place", "not_for_sale", "wrong_price", "locked_item", "cannot_afford", "not_a_prize", "once_taken", "no_catch", "unpaid_visit"];
const heldCodes = ["answers_off", "daily_limit", "try_later", "day_full", "coins_held", "clock_wait"];
const batchCodes = ["wrong_account", "too_many_events", "too_many_sections", "too_large", "bad_request", "invalid", "needs_class_code", "forbidden", "slow_down", "maintenance", "not_signed_in", "accounts_off"];
const sectionCodes = ["bad_section", "section_too_big", "unknown_section", "conflict", "take"], notes = ["late", "future", "clock", "unknown_skill"];

test("the lists below have every code of the interface", () => {
  const text = fs.readFileSync(new URL("../server/INTERFACE.md", import.meta.url), "utf8"), part = text.slice(text.indexOf("### Every code"), text.indexOf("### Sections"));
  const found = new Set(part.split("\n").filter((l) => l.startsWith("| `")).flatMap((l) => [...l.split("|")[1].matchAll(/`([a-z_]+)`/g)].map((m) => m[1])));
  const known = new Set([...refusedCodes, ...heldCodes, ...batchCodes, ...sectionCodes, ...notes]); assert.deepEqual([...found].filter((c) => !known.has(c)), []); assert.ok(found.size > 40);
});

for (const code of refusedCodes) test("refused " + code + ": dropped, never sent again, and the server's coins and things are taken", async () => {
  const { W, D, T } = await start(); T.S.addCoins(50); await W.run(GO); const type = /item|sale|price|afford|owned/.test(code) ? "purchase" : "coins"; W.server.verdict = (e) => (e.type === type ? { r: "refused", code } : null);
  T.S.buy("ride:skates", 30); T.S.addCoins(4); T.S.recordAnswer("m4_mult", true, 500); await W.run(GO); const sent = () => W.server.requests.flatMap((b) => b.events).filter((e) => e.type === type).length, n = sent();
  const a = await settled(W, [T], D); assert.equal(sent(), n, "not sent again"); assert.equal(a.balance, type === "purchase" ? 54 : 20); assert.equal(a.answers, 1, "the others of the batch count"); if (type === "purchase") assert.notEqual(T.me().equip.ride, "skates");
});

for (const code of [...heldCodes, "a_code_of_next_year"]) test("held " + code + ": kept with its id, not before its time, and the coins stay on the screen", async () => {
  const { W, D, T } = await start(); let hold = true; W.server.verdict = (e) => (hold && e.type === "coins" ? { r: code[1] === "_" ? "later" : "held", code, retry_after: 900 } : null);
  T.S.addCoins(8); await W.run(GO); const ids = () => W.server.requests.flatMap((b) => b.events).filter((e) => e.type === "coins").map((e) => e.id); assert.equal(ids().length, 1); await W.run(500000, 500); assert.equal(ids().length, 1, "not before 15 minutes are over"); assert.equal(T.me().coins, 8);
  hold = false; const a = await settled(W, [T], D, 700000); assert.equal(a.balance, 8); assert.equal(new Set(ids()).size, 1);
});

test("too_many_events, too_large: in pieces", async () => {
  for (const [status, code, max] of [[413, "too_many_events", 30], [413, "too_large", 30], [413, "too_many_events", 7]]) {
    const { W, D, T } = await start(); await W.run(GO); W.server.fault = (b) => (b.events.length > max ? err(status, code, code === "too_large" ? {} : { fields: { max_events: String(max) } }) : null);
    for (let i = 0; i < 120; i++) T.S.addCoins(1); assert.equal((await settled(W, [T], D, 700000)).balance, 120);
  }
});

test("bad_request, invalid: in halves; the one broken event is dropped and reported, all others arrive", async () => {
  for (const code of ["bad_request", "invalid"]) {
    const { W, D, T } = await start(); await W.run(GO); for (let i = 0; i < 50; i++) T.S.addCoins(1); T.S.addCoins(13); for (let i = 0; i < 50; i++) T.S.addCoins(1);
    W.server.fault = (b) => (b.events.some((e) => e.d.amount === 13) ? err(code === "invalid" ? 422 : 400, code) : null);
    const a = await settled(W, [T], D, 700000); assert.equal(a.balance, 100); assert.equal(T.me().coins, 100); assert.ok(W.server.reports.some((x) => x.includes("dropped coins " + code)));
  }
});

test("invalid for every batch is a fault of the game, not of the events: nothing is thrown away", async () => {
  const { W, D, T } = await start(); await W.run(GO); let broken = true; W.server.fault = () => (broken ? err(422, "invalid", { fields: { client_time: "x" } }) : null);
  for (let i = 0; i < 40; i++) T.S.addCoins(2); await W.run(3e6, 1000); assert.equal(W.server.of("kid1").balance, 0); assert.equal(T.me().coins, 80); assert.ok(W.server.requests.length < 40, "and the server is not hammered: " + W.server.requests.length);
  broken = false; assert.equal((await settled(W, [T], D, 3e6)).balance, 80);
});

test("too_many_sections, and sections that are refused: the events count, a section is not sent again until it changes", async () => {
  { const { W, D, T } = await start(); W.server.fault = (b) => (Object.keys(b.sections || {}).length > 2 ? err(413, "too_many_sections", { fields: { max_sections: "2" } }) : null); T.S.addCoins(1); const a = await settled(W, [T], D); assert.equal(Object.keys(a.sections).length, 4, "all but the empty one"); }
  for (const code of ["bad_section", "section_too_big"]) {
    const { W, T } = await start(); const handle = W.server.handle.bind(W.server); let bad = true; W.server.handle = (...x) => { const r = handle(...x); if (x[1] === "/sync" && bad && r.body.sections && r.body.sections.look) r.body.sections.look = { r: "refused", code }; return r; };
    const sent = () => W.server.requests.filter((b) => b.sections && b.sections.look && b.sections.look.value).length; await W.run(GO); assert.equal(sent(), 1); await W.run(200000); assert.equal(sent(), 1); bad = false; T.S.player.look.hat = "bear"; T.S.persist(); await W.run(GO); assert.equal(sent(), 2);
  }
});

for (const [status, code] of [[409, "wrong_account"], [403, "needs_class_code"], [403, "forbidden"], [401, "not_signed_in"], [503, "accounts_off"]]) test(code + ": the queue is kept, nothing more is sent, and it goes at the next sign-in", async () => {
  const { W, D, T } = await start(); await W.run(GO); T.S.addCoins(6); W.server.fault = () => err(status, code); await W.run(GO); const n = W.server.requests.length; await W.run(400000, 500); assert.equal(W.server.requests.length, n);
  assert.equal(T.SD.Sync.state.word, { wrong_account: "signin", not_signed_in: "signin", accounts_off: "offline" }[code] || "device"); assert.equal(T.me().coins, 6); assert.ok(T.SD.Sync.state.waiting >= 1);
  W.server.fault = null; await T.signIn("kid1"); assert.equal((await settled(W, [T], D)).balance, 6);
});

test("forbidden because another tab signed in again: the new proof is fetched and the same batch goes once more", async () => {
  const { W, D, T } = await start(); await W.run(GO); W.server.csrf = "proof2"; T.S.addCoins(3); assert.equal((await settled(W, [T], D)).balance, 3);
});

for (const [status, code] of [[429, "slow_down"], [503, "maintenance"]]) test(code + ": waits as long as it is told, 30 seconds at least, also after a reload", async () => {
  const { W, D, T } = await start(); await W.run(GO); for (const wait of [5, 120]) {
    let n = 0; W.server.fault = () => { n++; return err(status, code, { retry_after: wait }); }; T.S.addCoins(1); await W.run(GO); assert.equal(n, wait === 5 ? 1 : n); const at = n; if (wait === 120) { T.close(); const U = await D.tab(); U.SD.App.mode = "title"; await U.signIn("kid1"); await W.run(60000); assert.equal(n, at); W.server.fault = null; assert.equal((await settled(W, [U], D, 400000)).balance, 2); } else { W.server.fault = null; await W.run(GO); }
  }
});

test("a server that fails or cannot be reached: longer and longer waits, a filter's page is no answer", async () => {
  for (const r of [{ status: 500, body: { error: { code: "server_error" } } }, { status: 200, body: "<html>blocked by the school</html>" }, { lost: true }]) {
    const { W, D, T } = await start(); await W.run(GO); T.S.addCoins(4); let n = 0; W.server.fault = () => { n++; return r; }; await W.run(3.6e6, 1000); assert.ok(n >= 5 && n < 16, n + " tries in an hour"); assert.equal(T.SD.Sync.state.word, "offline"); assert.equal(T.me().coins, 4);
    W.server.fault = null; assert.equal((await settled(W, [T], D, 5e6)).balance, 4);
  }
});

test("one event the server falls over: the others get through, it waits and is not lost", async () => {
  const { W, D, T } = await start(); await W.run(GO); for (let i = 0; i < 20; i++) T.S.addCoins(1); T.S.addCoins(13); let on = true; W.server.fault = (b) => (on && b.events.some((e) => e.d.amount === 13) ? err(500, "server_error") : null);
  await W.run(1.5e7, 2000); assert.ok(W.server.of("kid1").balance >= 20); assert.equal(T.me().coins, 33); on = false; assert.equal((await settled(W, [T], D, 5e6)).balance, 33);
});

test("history older than 60 days goes only after the server has it", async () => {
  const { W, D, T } = await start(); const day = (n) => T.S.dayKey(W.real - n * DAY), p = T.me(), old = { skills: { m4_mult: [1, 2, 900] }, games: 1, coins: 4 };
  D.online = false; D.skew = -70 * DAY; T.S.recordAnswer("m4_mult", true, 500); T.S.addCoins(2); D.skew = 0; assert.ok(!p.stats.daily[day(70)], "a clock that was set back moves no play to another day"); p.stats.daily[day(70)] = { ...old }; p.stats.daily[day(65)] = { ...old }; p.stats.daily[day(59)] = { ...old }; p.stats.daily[day(66)] = { ...old }; p.cloud.gap.push(day(66)); T.S.flush();
  await W.run(GO); assert.ok(p.stats.daily[day(70)], "not sent yet: kept"); assert.ok(p.stats.daily[day(65)]); D.online = true; T.fire("online"); await settled(W, [T], D);
  assert.equal(p.stats.daily[day(70)], undefined); assert.equal(p.stats.daily[day(65)], undefined); assert.ok(p.stats.daily[day(59)]); assert.ok(p.stats.daily[day(66)], "a day the server never got stays");
});

test("what is sent names no skill, grade, level or child", async () => {
  const { W, D, T } = await start(); T.S.recordAnswer("m4_mult", true, 500); T.S.recordAnswer("e3_vocab", false, 500); T.S.recordGame("sled", 3, { secs: 9, daily: "jingle" }); await settled(W, [T], D);
  const text = JSON.stringify(W.server.requests); assert.doesNotMatch(text, /m4_|e3_|grade|level|Fern|standard/i); assert.equal(T.SD.Sync.token("m4_mult", 4), "ab011015"); assert.equal(W.server.of("kid1").sections.progress.value.jingleDay, T.S.dayKey());
});

const KID = (T) => { const p = T.me(); return { all: p.stats.skills, streak: p.skillStreaks, next: p.pendingRemediation && p.pendingRemediation.code, practice: p.practice, tool: p.mathScaffold.addSubMiss, near: T.S.skillAccuracy("m3_mult") }; };
const M3 = code("m3_mult", "*");
const plain = (x) => JSON.parse(JSON.stringify(x));
test("skill history, the waiting refresher and the sound practice survive a sign-out and follow the child", async () => {
  const { W, D, T } = await start(); const p = T.me(); for (let i = 0; i < 7; i++) T.S.recordAnswer("m3_mult", i > 3, 0); T.S.recordAnswer("m0_count", true, 0);
  p.skillStreaks = { [M3]: 2 }; p.pendingRemediation = { code: code("m3_area", 3) }; p.mathScaffold.addSubMiss = 2; T.S.practice((x) => { x.n = 9; x.at[12] = [1, 2, 2, 11]; }); p.townSeen = { sled: true, tour: { v: 1, step: 4, done: 1 } }; T.S.flush();
  const was = plain(KID(T)); await settled(W, [T], D); const sent = JSON.stringify(W.server.requests.map((b) => b.sections)); assert.doesNotMatch(sent, /m\d_|e\d_|"K"|grade/); assert.ok(sent.includes(code("m3_mult", "*")));
  assert.ok(await T.signOut()); assert.doesNotMatch([...D.store.values()].join(), /m3_mult/); await T.signIn("kid1"); assert.deepEqual(plain(KID(T)), was); assert.deepEqual(plain(T.me().townSeen), { sled: true, tour: { v: 1, step: 4, done: 1 } });
  const E = W.device(), U = await E.tab(); U.SD.App.mode = "title"; await U.signIn("kid1"); U.SD.App.mode = "hub"; assert.deepEqual(plain(KID(U)), was);
  // both go on, one without a network; the refresher is done on the second
  D.online = false; T.S.recordAnswer("m3_mult", true, 0); T.S.recordAnswer("m3_mult", false, 0); U.S.recordAnswer("m3_mult", true, 0); delete U.me().pendingRemediation; U.S.persist(); await W.run(GO); D.online = true; T.fire("online"); await settled(W, [T, U], [D, E], 900000);
  for (const X of [T, U]) { assert.deepEqual(plain(X.me().stats.skills[M3]), [5, 10], "the sum of both"); assert.ok(!X.me().pendingRemediation); }
});

/** Answers on one skill, as SD.Q.record tells them: "x" missed, "o" right. */
const say = (T, id, row) => [...row].forEach((c) => { T.S.recordAnswer(id, c === "o", 0); T.SD.Remediation.recordAnswer(id, c === "o", { grade: 3 }); });
const tries = (T, id = "m3_mult") => T.me().skillStreaks[code(id, "*")] || 0;
const lesson = (T) => T.SD.Remediation.skillOf(T.me().pendingRemediation);
/** What closing the lesson does; then the next in line is up. */
const done = (T) => { const id = T.SD.Remediation.hasPending(T.me()) && lesson(T), p = T.me(); p.skillStreaks[code(id, "*")] = 16; delete p.pendingRemediation; T.S.persist(); T.SD.Remediation.hasPending(p); T.S.persist(); return id; };
test("the lessons in line are codes only, and wait through a sign-out, a sign-in on a card and on another computer; nobody else gets them", async () => {
  const { W, D, T } = await start(); say(T, "m3_mult", "oxxx"); say(T, "m3_area", "xxx"); say(T, "m4_mult", "xx"); say(T, "m3_area", "x");
  const was = plain([T.me().skillStreaks, T.me().pendingRemediation]);
  assert.deepEqual(was, [{ [M3]: 16, [code("m3_area", "*")]: 49, [code("m4_mult", "*")]: 19 }, { code: code("m3_mult", 3) }]);
  T.S.flush(); assert.doesNotMatch([...D.store.values()].join(), /m\d_|e\d_/); await settled(W, [T], D);
  assert.doesNotMatch(JSON.stringify(W.server.requests.map((b) => b.sections)), /m\d_|e\d_|"K"|grade|level/);
  // the last miss is made without a network and goes out with the next sign-in; the next child has none of it
  D.online = false; say(T, "m4_mult", "x"); assert.ok(await T.signOut()); D.online = true; W.server.session = "kid2"; await T.signIn("kid2"); assert.ok(!T.SD.Remediation.hasPending(T.me())); assert.deepEqual(plain(T.me().skillStreaks), {}); await T.signOut();
  // a save somebody left here for the child is not believed (sign-in on a card), what waited under the seal is
  D.store.set("snowDay.acct.kid1", JSON.stringify({ v: 5, players: [{ id: "acct-kid1", name: "P", grade: 3, coins: 0, created: 1, box: [], cloud: {}, skillStreaks: { [M3]: 63 }, pendingRemediation: { code: code("m3_perimeter", 3) } }], settings: { v: 3 } }));
  W.server.session = "kid1"; await T.signIn("kid1", { here: false }); await settled(W, [T], D); const all = { ...was[0], [code("m4_mult", "*")]: 48 };
  assert.deepEqual(plain([T.me().skillStreaks, T.me().pendingRemediation]), [all, was[1]]);
  const E = W.device(), U = await E.tab(); U.SD.App.mode = "title"; await U.signIn("kid1"); U.SD.App.mode = "hub"; assert.deepEqual(plain([U.me().skillStreaks, U.me().pendingRemediation]), [all, was[1]]);
  const line = []; while (U.SD.Remediation.hasPending(U.me()) && line.length < 9) line.push(done(U)); assert.deepEqual(line.sort(), ["m3_area", "m3_mult", "m4_mult"]);
  await settled(W, [U, T], [E, D], 900000); assert.ok(!T.SD.Remediation.hasPending(T.me()), "seen there: not shown here again"); assert.ok(Object.values(T.me().skillStreaks).every((n) => n === 16));
});

test("two computers at once: the last four tries are his and then ours, a lesson done on one is done, and of two new ones none is lost", async () => {
  const { W, D, T } = await start(); say(T, "m3_mult", "xo"); T.me().skillStreaks[code("m3_area", "*")] = 2; T.S.recordAnswer("m3_area", false, 0); T.S.persist(); await settled(W, [T], D);
  const E = W.device(), U = await E.tab(); U.SD.App.mode = "title"; await U.signIn("kid1"); U.SD.App.mode = "hub"; assert.equal(tries(U), 18); assert.equal(tries(U, "m3_area"), 2, "a number of an older game travels as it is");
  const both = async () => { D.online = true; T.fire("online"); await settled(W, [T, U], [D, E], 900000); };
  D.online = false; say(T, "m3_mult", "x"); say(U, "m3_mult", "xo"); await settled(W, [U], [E], 60000); await both();
  for (const X of [T, U]) assert.equal(tries(X), 16 + 5, "xoxo and then x: the last four are oxox");
  D.online = false; say(T, "m3_area", "x"); assert.equal(lesson(T), "m3_area", "two misses of the older game and one more"); say(U, "m4_mult", "xxx"); await settled(W, [U], [E], 60000); await both();
  for (const X of [T, U]) { assert.equal(lesson(X), "m4_mult"); assert.ok(tries(X, "m3_area") & 32, "in line"); }
  D.online = false; say(T, "m4_mult", "o"); assert.equal(done(U), "m4_mult"); await settled(W, [U], [E], 60000); await both();
  for (const X of [T, U]) { assert.equal(lesson(X), "m3_area"); assert.ok(!(tries(X, "m4_mult") & 32)); assert.ok(!(tries(X, "m3_area") & 32), "up, and not in line a second time"); }
});

test("skill counts are never added twice: answers lost, tabs killed at any moment, signed out without a network", async () => {
  for (let k = 0; k < 60; k++) {
    const { W, D, T } = await start({ seed: k + 1 }); T.S.recordAnswer("m3_mult", true, 0); await W.run(GO); T.S.recordAnswer("m3_mult", true, 0); T.S.flush();
    let X = T; if (k) { T.killAt = D.steps + k; await W.run(GO); if (!T.dead) break; X = await D.tab(); X.SD.App.mode = "title"; await X.signIn("kid1"); X.SD.App.mode = "hub"; } else { let n = 1; const h = W.server.handle.bind(W.server); W.server.handle = (...a) => { const r = h(...a); return a[1] === "/sync" && n-- > 0 ? { lost: true } : r; }; await W.run(GO); }
    X.S.recordAnswer("m3_mult", false, 0); X.S.flush(); if (k % 3 === 0) D.online = false; if (k % 2) { await X.signOut(); D.online = true; await X.signIn("kid1"); } D.online = true; X.fire("online"); await settled(W, [X], D, 700000); assert.deepEqual(plain(X.me().stats.skills[M3]), [2, 3], "step " + k);
  }
});

test("the class's config: level codes, switched-off skills as codes, tap to hear; nothing readable is stored or sent", async () => {
  const { W, D, T } = await start(); let got = null; T.SD.Sync.on("config", (c) => { got = c; T.SD.Sync.fit(T.me(), c); });
  W.server.config = { version: "v2", settings: { questionVoice: "tap", firstRunTutorial: false }, qs: { math: code("math", 3), ela: code("ela", "K") }, skills: { math: [{ t: code("m3_mult", 3) }], ela: [{ t: code("e0_first", "K") }] } };
  await W.run(GO); assert.equal(got.settings.firstRunTutorial, false); assert.deepEqual(plain(T.me().qs), { math: code("math", 3), ela: code("ela", "K") }); assert.deepEqual(plain(T.S.settings.off), [code("m3_area", "*")]); assert.equal(T.S.settings.questionVoice, "tap");
  await W.run(GO); assert.doesNotMatch(D.store.get("snowDay.acct.kid1"), /m3_|m0_|e0_|"K"/); assert.ok(!JSON.stringify(W.server.requests).includes(code("ela", "K"))); assert.equal(T.SD.Sync.fit(T.me(), got), false, "the same again changes nothing");
});

test("one school day: the server's, whatever the device's clock and zone say; it turns once, while playing, without a network and after a reload", async () => {
  const at = (day, h) => Date.UTC(2027, 0, day, h, 30);
  for (const zone of [-8, 9]) for (const edge of ["local", "UTC"]) for (const skew of [0, DAY, -DAY]) for (const tz of [-8, 0, 9]) for (const net of [true, false]) {
    const what = [zone, edge, skew / DAY, tz, net].join(" "), W = cloudWorld(); W.server.zone = zone;
    const start0 = edge === "UTC" ? at(12, 23) : at(13, 23) - zone * 36e5; W.real = start0;      // half an hour before that midnight
    const D = W.device(); D.skew = skew; D.tz = tz; const T = await D.tab({ app: "title" }); await T.signIn("kid1"); T.SD.App.mode = "hub"; await W.run(3000);
    const d1 = W.server.dayAt(W.real); assert.equal(T.S.dayKey(), d1, what); assert.equal(T.S.dayKey(W.real + skew - DAY), W.server.dayAt(W.real - DAY), what);
    const day = async (X) => { const k = X.S.dayKey(), c = X.S.clockOf(X.me()); for (const f of ["flake1", "flake2", "flake3"]) { X.S.collectOnce(f, 1); assert.equal(X.S.collectOnce(f, 1), false, what); } X.S.recordGame("studio", 3, { daily: "jingle" }); assert.equal(c.day, k); assert.equal(X.me().jingleDay, k); return k; };
    assert.equal(await day(T), d1, what); await W.run(20 * 60000, 5000); assert.equal(T.S.dayKey(), d1, what); D.online = net;
    await W.run(20 * 60000, 5000); const d2 = W.server.dayAt(W.real); assert.equal(d2 !== d1, edge === "local", what); assert.equal(T.S.dayKey(), d2, what); assert.equal(T.me().jingleDay === T.S.dayKey(), d2 === d1, what);
    assert.equal(await day(T), d2, what); T.S.flush();
    let X = T; if (!net) { T.kill(); X = await D.tab({ app: "title" }); await X.S.signIn({ here: true, user: { id: "kid1" } }); X.S.player = X.me(); X.SD.App.mode = "hub"; assert.equal(X.S.dayKey(), d2, "after a reload without a network " + what); assert.equal(X.S.collectOnce("flake1", 1), false, what); D.online = true; }
    const a = await settled(W, [X], D, 700000), n = d1 === d2 ? 3 : 6; assert.equal(a.balance, n, what); assert.equal(X.me().coins, n, what); assert.equal(a.once[d1].length, 3, what); assert.equal(X.S.dayKey(), W.server.dayAt(W.real), what);
  }
});

test("a device that was a day ahead before the server was heard comes back to the school day, and what was paid stays counted", async () => {
  const W = cloudWorld(); W.server.zone = -5; const D = W.device(), T = await D.tab({ app: "title" }); await T.signIn("kid1"); T.SD.App.mode = "hub"; await W.run(3000);
  const p = T.me(), d = T.S.dayKey(); p.clock.santa = { day: d, n: 4 }; p.clock.day = d; D.online = false; await W.run(200000, 5000); D.skew = DAY; await W.run(1000);
  const c = T.S.clockOf(p); assert.notEqual(c.day, d, "without a network the device's clock is all there is"); c.santa.day = c.day; c.santa.n = 1; p.jingleDay = c.day; T.S.persist();
  D.online = true; T.fire("online"); await W.run(700000); T.S.clockOf(T.me()); assert.equal(T.S.dayKey(), d); assert.equal(T.me().clock.day, d); assert.equal(T.me().clock.santa.day, d); assert.ok(T.me().jingleDay <= d);
});

test("signed out in another tab: nothing more goes out in the old name, and what waits is there at the next sign-in", async () => {
  const { W, D, T } = await start(); await W.run(GO); const K = "snowDay.account.v1"; D.store.set(K, JSON.stringify({ on: 1, id: "kid1" })); T.S.addCoins(3); await W.run(GO); const sent = W.server.requests.length;
  T.S.addCoins(4); T.S.flush(); D.store.set(K, JSON.stringify({ on: 1, out: 1 })); W.server.session = null;
  await W.run(GO); T.fire("online"); T.fire("pagehide"); await W.run(GO); assert.equal(W.server.requests.length, sent, "no save"); assert.notEqual(T.SD.Sync.state.word, "saved");
  const p = await T.S.signOut({ send: false }); assert.equal(W.server.requests.length, sent); D.store.set(K, JSON.stringify({ on: 1, id: "kid1" })); W.server.session = "kid1"; T.SD.App.mode = "title"; await T.signIn("kid1"); assert.equal((await settled(W, [T], D)).balance, 7);
});

test("a device holds 6,000 events: then heartbeats go, answers stop and their days are remembered; coins and purchases never stop", async () => {
  const { W, D, T } = await start(); await W.run(GO); D.online = false; for (let k = 0; k < 13; k++) { for (let i = 0; i < 250; i++) { T.S.addCoins(1); T.S.recordAnswer("m3_mult", true, 0); } await W.run(700000, 5000); }
  const n = () => [...D.q.values()], answers = n().filter((r) => r.type === "answer").length; assert.ok(D.q.size <= 6300 && D.q.size >= 5900, D.q.size); assert.ok(answers < 3250); assert.equal(n().filter((r) => r.type === "coins").length, 3250); assert.ok(T.me().cloud.gap.length > 0);
  D.online = true; T.fire("online"); assert.equal((await settled(W, [T], D, 900000)).balance, 3250);
});

test("what the child picked goes along", async () => {
  const { W, D, T } = await start(); const a = (text, correct) => ({ text, correct }), q = { skill: "m3_mult", grade: 3, title: "7 x 8 = ?", answers: [a("54"), a("56", true), a("63")] };
  T.SD.Q.record = null; const rec = (o) => { const S = T.S, was = T.SD.Q; Object.assign(q, o); T.SD.Sync.asked(q, () => S.recordAnswer("m3_mult", o.tries === 1 && q.last.correct, 900)); };
  rec({ tries: 1, picked: q.answers[1], last: q.answers[1] }); rec({ tries: 2, picked: q.answers[0], picked2: q.answers[1], last: q.answers[1] }); rec({ tries: 0, picked: "63", picked2: undefined, last: undefined });
  const A = (await settled(W, [T], D)).seenAnswers; assert.deepEqual(A.map((d) => [d.picked, d.picked2, d.tries, d.final_ok]), [["56", undefined, 1, true], ["54", "56", 2, true], ["63", undefined, undefined, undefined]]);
});

test("the kind of mistake goes along: a word of the closed list, \"other\" for anything else, never a level", async () => {
  const { W, D, T } = await start(); const a = (text, correct, err) => ({ text, correct, ...(err ? { err } : {}) });
  const q = { skill: "m3_div", grade: 3, title: "17 ÷ 5 = ?", answers: [a("3", false, "remainder_drop"), a("3 r2", true), a("4", false, "grade3_level"), a("85")] };
  T.SD.Q.record = null; const rec = (o) => { const S = T.S; Object.assign(q, { err: undefined, err2: undefined, stepMiss: undefined }, o); T.SD.Sync.asked(q, () => S.recordAnswer("m3_div", o.tries === 1 && q.last.correct, 900)); };
  rec({ tries: 2, picked: q.answers[0], picked2: q.answers[1], last: q.answers[1], stepMiss: 2 });     // a tagged choice and SD.StepCoach's step
  rec({ tries: 3, picked: q.answers[2], picked2: q.answers[3], last: q.answers[1], err2: "Unit_Mismatch" });   // unknown word: "other"; a game's own tag
  rec({ tries: 1, picked: q.answers[1], last: q.answers[1], err: "guess", stepMiss: 1 });               // right first: no mistake at all
  rec({ tries: 2, picked: "3", picked2: "3 r2", last: q.answers[1], err: "remainder_ignore", stepMiss: 9 });   // a gate's text: the game's tag; no step past 7
  const A = (await settled(W, [T], D)).seenAnswers;
  assert.deepEqual(A.map((d) => [d.err, d.err2, d.step_miss]), [["remainder_drop", undefined, 2], ["other", "unit_mismatch", undefined], [undefined, undefined, undefined], ["remainder_ignore", undefined, undefined]]);
  assert.doesNotMatch(JSON.stringify(W.server.requests), /grade|level|m3_/i);
  assert.deepEqual([...T.SD.Sync.MISTAKES.slice(-5)], ["extra_number", "missed_step", "unit_mismatch", "remainder_drop", "remainder_ignore"]);
});

test("closing the page sends what is new, once, and never a purchase before its coins", async () => {
  const { W, D, T } = await start(); await W.run(GO + 10000); T.S.addCoins(35); T.S.buy("ride:skates", 30); T.close(); assert.equal(W.server.of("kid1").balance, 35);
  const U = await D.tab(); U.SD.App.mode = "title"; await U.signIn("kid1"); assert.equal((await settled(W, [U], D)).balance, 5);
});

test("the owner starts an account afresh: the game follows, coins and things", async () => {
  const { W, D, T, a } = await start(); T.S.addCoins(60); T.S.buy("ride:skates", 30); await settled(W, [T], D); Object.assign(a, { balance: 0, rev: 0, items: new Set(), ledger: [] }); await W.run(GO); assert.equal(T.me().coins, 0); assert.equal(T.me().owned.length, 0);
});

test("signing out while a sync hangs: over in 8 seconds, and its late answer does not touch the next child", async () => {
  const { W, D, T } = await start(); await W.run(GO); T.S.addCoins(5); const handle = W.server.handle.bind(W.server); let hang = true, free = [];
  const f = T.ctx.fetch; T.ctx.fetch = (u, o) => (hang && u.endsWith("/sync") ? new Promise((ok, no) => free.push(() => f(u, o).then(ok, no))) : f(u, o));
  const t = W.real; assert.ok(await T.signOut()); assert.ok(W.real - t < 10000, "8 seconds at most"); assert.equal(T.S.account, null);
  hang = false; W.server.session = "kid2"; await T.signIn("kid2"); T.S.addCoins(2); free.forEach((x) => x()); await W.run(GO * 2); assert.equal(T.SD.Sync.state.word, "saved"); assert.equal(T.me().coins, 2); assert.equal(W.server.of("kid2").balance, 2);
  await T.signOut(); W.server.session = "kid1"; await T.signIn("kid1"); assert.equal((await settled(W, [T], D)).balance, 5);
});

test("the queue cannot be opened for a while: the coins stay on the screen, a purchase waits for the coins before it", async () => {
  const { W, D, T } = await start(); T.S.addCoins(4); await W.run(GO); D.online = false; T.S.addCoins(30); await W.run(GO); assert.ok(D.q.size > 0); T.kill(); D.online = true; D.idb = false;
  const U = await D.tab(); U.SD.App.mode = "title"; await U.signIn("kid1"); U.SD.App.mode = "hub"; U.S.buy("ride:skates", 30); U.S.addCoins(1); await W.run(GO * 2); assert.equal(U.me().coins, 5); assert.equal(W.server.of("kid1").balance, 5, "4 + 1: no purchase yet"); assert.equal(W.server.of("kid1").items.size, 0);
  U.kill(); D.idb = true; const V = await D.tab(); V.SD.App.mode = "title"; await V.signIn("kid1"); assert.equal((await settled(W, [V], D)).balance, 5); assert.ok(V.me().owned.includes("ride:skates"));
});

test("a full storage: signing out still takes the save away, and the coins wait in the queue", async () => {
  const { W, D, T } = await start(); await W.run(GO); D.online = false; T.S.addCoins(5); await W.run(GO); D.full = true; await T.signOut(); assert.equal(T.S.account, null); D.full = false; T.kill(); D.online = true;
  const U = await D.tab(); U.SD.App.mode = "title"; await U.signIn("kid1"); assert.equal((await settled(W, [U], D)).balance, 5);
});

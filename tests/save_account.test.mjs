/* The save of a signed-in account (F-19): upgrades of old saves step by step, one file for each account, signing in and out
   on a shared computer. What travels to the server is in sync_queue.test.mjs. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { loadGame, SAVE_KEY } from "./lib/game.mjs";
import crypto from "node:crypto";
import { cloudWorld, code, sealKey, DAY } from "./lib/cloud.mjs";

const plain = (x) => JSON.parse(JSON.stringify(x));
const guest = (more = {}) => ({ id: "g1", name: "Ada", grade: 3, coins: 40, created: 1, ...more });
const GUESTS = { "snowDay.v1": JSON.stringify({ v: 4, players: [guest()], settings: { v: 3 } }) };
const file = (D, id) => D.store.get("snowDay.acct." + id), guests = (D) => JSON.parse(D.store.get("snowDay.v1")).players;
const everything = (D) => [...D.store.entries()].concat([...D.q], [...D.s]).map((x) => JSON.stringify(x)).join("\n");

/* One stored example for each upgrade step: [what was stored, what it must become]. A new step in save.js needs a new line here. */
const STEPS = [
  ["1: speechRate was a multiplier", { players: [guest()], settings: { speechRate: 1.13 } }, (s) => { assert.equal(s.settings.speechRate, 1.05); assert.equal(s.settings.v, 3); }],
  ["2: the fight's 2 minutes became 1", { v: 1, players: [guest()], settings: { v: 2, fightRound: 120, speechRate: 0.8 } }, (s) => { assert.equal(s.settings.fightRound, 60); assert.equal(s.settings.speechRate, 0.8, "a real rate is not changed again"); }],
  ["3: the day of the studio's bonus", { v: 2, players: [guest({ pendingSync: [{ type: "session", game: "studio", day: "2026-12-20", t: 5, daily: "jingle" }, { type: "session", game: "sled", day: "2026-12-21", t: 6 }] })], settings: { v: 3 } }, (s) => assert.equal(s.players[0].jingleDay, "2026-12-20")],
  ["4: played before accounts", { v: 3, players: [guest(), guest({ id: "g2", name: "Bo", coins: 7 })], settings: { v: 3 } }, (s) => assert.deepEqual(s.players.map((p) => p.founder), [1, 1])],
  ["5: no old changes beside an account's player", { v: 4, w: { f: 1, by: "t", g: 1, cut: 0, seen: { t: [1, 1] } }, d: [{ b: "t", n: 1, g: 1, c: { p: { "acct-x": [{}, { pendingRemediation: { skillId: "m4_mult" } }] } } }], players: [guest(), guest({ id: "acct-x" })], settings: { v: 3 } }, (s) => assert.equal(s.players.length, 2)]
];
for (const [name, stored, check] of STEPS) test("upgrade step " + name, () => {
  const a = loadGame({ saved: JSON.stringify(stored) }); a.SD.save.load();
  const now = plain({ players: a.SD.save.players, settings: a.SD.save.settings }); check(now);
  assert.equal(now.players[0].coins, 40);
  a.SD.save.persist(); a.SD.save.flush(); const text = a.storage.getItem(SAVE_KEY); assert.equal(JSON.parse(text).v, STEPS.length, "the stored version is the number of steps, and each has an example here");
  const b = loadGame({ saved: text }); b.SD.save.load(); assert.deepEqual(plain({ players: b.SD.save.players, settings: b.SD.save.settings }), now, "a second visit changes nothing");
});
test("the real old saves go through every step without a loss, and stay Founding Snow Friends", () => {
  for (const f of ["save-v1.json", "save-v2.json"]) {
    const raw = JSON.parse(fs.readFileSync(new URL("fixtures/" + f, import.meta.url), "utf8")), { SD } = loadGame({ saved: JSON.stringify(raw) }); SD.save.load();
    raw.players.forEach((p, i) => { const q = SD.save.players[i]; assert.equal(q.coins, p.coins); assert.equal(q.founder, 1); assert.equal(q.name, p.name); (p.owned || []).forEach((x) => assert.ok(q.owned.includes(x))); });
  }
});
test("a player made after the upgrade is no founder, and the mark outlives an old version of the game", () => {
  const { SD, storage } = loadGame({ saved: GUESTS["snowDay.v1"] }), S = SD.save; S.load();
  S.players.push(S.normPlayer({ id: "new", name: "Cy" })); S.players[0].founder = 1; S.flush();
  const d = JSON.parse(storage.getItem(SAVE_KEY)); assert.equal(d.players[1].founder, undefined);
  delete d.v; delete d.players[0].founder;                                    // what an old tab writes
  const b = loadGame({ saved: JSON.stringify(d) }); b.SD.save.load(); assert.equal(b.SD.save.players[0].founder, 1);
});

test("an account has its own file: guests are not in it, it is not among the guests, and neither is in a backup of the other", async () => {
  const W = cloudWorld(), D = W.device({ files: GUESTS }), T = await D.tab({ app: "title" });
  assert.equal(T.S.players[0].name, "Ada"); await T.signIn("kid1");
  assert.deepEqual(plain(T.S.players.map((p) => p.id)), ["acct-kid1"]); T.S.addCoins(9); T.S.flush();
  assert.equal(guests(D).length, 1); assert.equal(guests(D)[0].coins, 40); assert.ok(!D.store.get("snowDay.v1").includes("acct-"));
  assert.deepEqual(JSON.parse(T.S.exportJSON()).players, []); assert.equal(D.store.get("snowDay.acct.kid1.bak"), undefined);
  assert.ok(await T.signOut()); assert.equal(T.S.players[0].id, "g1"); assert.equal(T.S.players[0].coins, 40);
  assert.ok(!T.S.exportJSON().includes("acct-"));
});

test("“Not you?” on a computer with guest players: the guests stay, the account goes", async () => {
  for (const send of [true, false]) for (const online of [true, false]) {
    const W = cloudWorld(), D = W.device({ files: GUESTS }), T = await D.tab({ app: "title" }); await T.signIn("kid1"); T.S.addCoins(5); await W.run(3000);
    const before = D.store.get("snowDay.v1"); D.online = online; assert.ok(await T.signOut({ send }));
    assert.deepEqual(plain(JSON.parse(D.store.get("snowDay.v1")).players), plain(JSON.parse(before).players));
    assert.equal(file(D, "kid1"), undefined); assert.equal(T.S.account, null); assert.equal(T.S.player, null);
  }
});

test("signed out with everything sent: nothing of the child is left on the computer", async () => {
  const W = cloudWorld(), D = W.device({ files: { ...GUESTS, "snowDay.town.v1": JSON.stringify({ g1: { seen: {} }, "acct-kid1": { seen: { sled: true } } }), "snowDay.acct.kid1.corrupt.5": "{broken" } }), T = await D.tab({ app: "title" });
  await T.signIn("kid1"); T.S.addCoins(5); await W.run(8000); D.store.set("snowDay.acct.kid1.corrupt.9", "x"); assert.ok(await T.signOut());
  assert.doesNotMatch(everything(D), /kid1|Fern/); assert.ok(D.store.get("snowDay.town.v1").includes("g1")); assert.equal(D.q.size + D.s.size, 0);
});

test("the next child sees nothing of the first, whose unsent coins wait sealed and arrive at its next sign-in", async () => {
  for (const idb of [true, false]) {
    const W = cloudWorld(), D = W.device({ idb }), T = await D.tab({ app: "title" });
    await T.signIn("kid1", { look: { hat: "bear" } }); await W.run(8000); T.S.addCoins(30); await W.run(40000);
    D.online = false; T.S.addCoins(12); T.S.buy("ride:skates", 30); T.S.player.look.hat = "fox"; T.S.persist(); await W.run(3000);
    assert.ok(await T.signOut()); assert.doesNotMatch(everything(D), /Fern/, "no name in what is kept");
    D.online = true; W.server.session = "kid2"; const p2 = await T.signIn("kid2");
    assert.equal(p2.coins, 0); assert.equal(p2.owned.length, 0); assert.notEqual(p2.look.hat, "fox"); T.S.addCoins(3); await W.run(40000);
    assert.equal(W.server.of("kid2").balance, 3); assert.equal(W.server.of("kid1").balance, 30, "the first child's queue did not go under the second");
    assert.ok(await T.signOut()); W.server.session = "kid1"; const p1 = await T.signIn("kid1"); assert.equal(p1.coins, 12); assert.ok(p1.owned.includes("ride:skates")); assert.equal(p1.look.hat, "fox");
    await W.run(40000); const a = W.server.of("kid1"); assert.equal(a.balance, 12); assert.equal(T.me().coins, 12); assert.equal(a.sections.look.value.hat, "fox"); assert.equal(D.q.size, 0); assert.equal([...D.store.keys()].filter((k) => k.includes("sealed")).length, 0);
  }
});

test("a tab killed at any moment of signing out: nobody else sees the save, and no coin is lost", async () => {
  for (let k = 1; k < 60; k++) {
    const W = cloudWorld({ seed: k }), D = W.device({ files: GUESTS }), T = await D.tab({ app: "title" }); await T.signIn("kid1"); await W.run(8000);
    T.S.addCoins(20); T.S.flush(); D.online = k % 2 === 0; T.killAt = D.steps + k; const done = await T.signOut();
    D.online = true; W.server.session = "kid2"; const U = await D.tab({ app: "title" }), p2 = await U.signIn("kid2"); assert.equal(p2.coins, 0); assert.equal(file(D, "kid1"), undefined, "swept at the next sign-in, step " + k);
    await U.signOut(); W.server.session = "kid1"; await U.signIn("kid1"); await W.run(40000);
    assert.equal(W.server.of("kid1").balance, 20, "step " + k); assert.equal(U.me().coins, 20); assert.equal(guests(D)[0].coins, 40);
    if (done) return;                                                          // it got to the end: every step was tried
  }
  assert.fail("signing out never ended");
});

test("sealed for 14 days: answers and choices go, coins stay and still arrive", async () => {
  const W = cloudWorld(), D = W.device(), T = await D.tab({ app: "title" }); await T.signIn("kid1"); await W.run(8000);
  D.online = false; T.S.addCoins(7); T.S.recordAnswer("m4_mult", true, 900); T.S.flush(); await T.signOut(); const types = () => [...D.q.values()].map((r) => r.type).filter((t) => t !== "session").sort();
  assert.deepEqual(types(), ["answer", "coins"]); T.kill(); W.real += 15 * DAY; D.online = true; W.server.session = "kid2"; const U = await D.tab({ app: "title" }); await U.signIn("kid2"); await U.signOut();
  assert.deepEqual(types(), ["coins"]); W.server.session = "kid1"; await U.signIn("kid1"); await W.run(9000); assert.equal(W.server.of("kid1").balance, 7); assert.equal(U.me().coins, 7);
});

test("the 14 days are the server's: a clock that was wrong ends nothing early, and a child's own return loses nothing at any time", async () => {
  for (const [skew, days] of [[-30 * DAY, 0], [400 * DAY, 0], [0, 40], [-30 * DAY, 40]]) for (const other of [false, true]) for (const idb of [true, false]) {
    if (other && days) continue;                                             // then the 14 days are really over: the test above
    const W = cloudWorld(), D = W.device({ idb }), T = await D.tab({ app: "title" }); await T.signIn("kid1", { look: { hat: "bear" } }); await W.run(40000);
    D.online = false; D.skew = skew; T.S.addCoins(9); for (let i = 0; i < 6; i++) T.S.recordAnswer("m4_mult", i > 2, 900); T.S.player.look.hat = "fox"; T.S.persist(); T.S.flush(); await T.signOut(); T.kill();
    D.skew = 0; W.real += days * DAY; D.online = true;
    if (other) { W.server.session = "kid2"; const V = await D.tab({ app: "title" }); await V.signIn("kid2"); await W.run(40000); await V.signOut(); V.kill(); W.server.session = "kid1"; }
    const U = await D.tab({ app: "title" }); await U.signIn("kid1"); await W.run(50000); const a = W.server.of("kid1");
    assert.deepEqual([a.balance, a.answers, a.sections.look.value.hat], [9, 6, "fox"], JSON.stringify([skew / DAY, days, other, idb]));
  }
});

test("what waits is sealed: the next child's changes to it are thrown away and never sent", async () => {
  for (const idb of [true, false]) {
    const W = cloudWorld(), D = W.device({ idb }), T = await D.tab({ app: "title" }); await T.signIn("kid1", { look: { hat: "bear" } }); T.S.addCoins(9); await W.run(40000);
    D.online = false; T.S.addCoins(2); T.S.addCoins(3); T.S.recordAnswer("m4_mult", true, 900); T.S.recordAnswer("m4_mult", true, 901); T.S.player.look.hat = "fox"; T.S.persist(); if (idb) await W.run(40000); await T.signOut(); T.kill();
    assert.equal([...D.store.values()].join().includes(sealKey("kid1")), false, "the key has left with the save");
    const K = "snowDay.sealed.kid1", S = idb ? null : JSON.parse(D.store.get(K)), rows = idb ? [...D.q.values()] : S.events, coin = rows.find((r) => r.type === "coins" && r.d.amount === 3), ans = rows.find((r) => r.type === "answer");
    const fake = { ...coin, id: "00000000-0000-4000-8000-000000000001", type: "purchase", d: { item: "ride:skates", price: 30 } }; ans.d.ok = false; coin.d.amount = 500;
    if (idb) { D.q.set("kid1|" + fake.id, fake); D.s.get("kid1").sections.look.value.hat = "planted"; rows.forEach((r) => { r.hold = { at: W.real, w: 1e9 }; r.n = 1000 - r.n; }); } else { S.events.push(fake); S.sections.look.value.hat = "planted"; D.store.set(K, JSON.stringify(S)); }
    D.online = true; W.server.session = "kid2"; const V = await D.tab({ app: "title" }); await V.signIn("kid2"); await W.run(40000); await V.signOut(); W.server.session = "kid1"; await V.signIn("kid1"); await W.run(50000);
    const a = W.server.of("kid1"); assert.equal(a.balance, 11, "9 and the 2 nobody touched"); assert.equal(V.me().coins, 11); assert.equal(a.items.size, 0); assert.deepEqual(a.seenAnswers.map((d) => d.ok), [true]); assert.equal(a.sections.look.value.hat, "bear");
    assert.ok(W.server.reports.some((r) => /no good seal/.test(r)));
  }
});

test("the keyed check is HMAC-SHA-256", async () => {
  const W = cloudWorld(), T = await W.device().tab({ app: "title" }); await T.signIn("kid1");
  for (const n of [0, 1, 54, 55, 56, 63, 64, 65, 119, 120, 1000]) { const k = sealKey("k" + n), t = "é×a".repeat(n).slice(0, n); assert.equal(T.SD.Sync.hmac(k, t), crypto.createHmac("sha256", Buffer.from(k, "hex")).update(t).digest("hex"), n); }
});

test("an account's save from before the codes: no skill id, level, standard or alert stays in it", async () => {
  const old = { id: "acct-kid1", name: "Fern", grade: 3, coins: 4, created: 1, stats: { skills: { m4_mult: [3, 5], e3_vocab: [1, 1] }, daily: { "2027-01-10": { skills: { m4_mult: [3, 5, 900] }, games: 1, coins: 4 } } }, skillStreaks: { m4_mult: 2 }, pendingRemediation: { skillId: "m4_mult", grade: 4, standard: "4.CA.1", alertId: "x" } };
  const text = JSON.stringify({ v: 4, players: [old], settings: { v: 3, teacherAlerts: [{ id: "x", playerId: "acct-kid1", playerName: "Fern", skillId: "m4_mult", skillName: "Multiplying", standard: "IN 4.CA.1", grade: 4, message: "Fern missed 5" }] } });
  const W = cloudWorld(), D = W.device({ files: { "snowDay.acct.kid1": text } }), T = await D.tab({ app: "title" }), p = await T.signIn("kid1");
  assert.deepEqual(plain([p.stats.skills[code("m4_mult", "*")], p.stats.daily["2027-01-10"].skills[code("m4_mult", "*")], p.skillStreaks[code("m4_mult", "*")], p.pendingRemediation]), [[3, 5], [3, 5, 900], 2, { code: code("m4_mult", 4) }]);
  T.S.recordAnswer("m4_mult", true, 500); assert.deepEqual(plain(T.S.skillAccuracy("m4_mult")).total, 6); T.S.addTeacherAlert({ playerName: "Fern", grade: 4, skillId: "m4_mult" }); T.S.addCoins(1); await W.run(5000);
  assert.doesNotMatch(file(D, "kid1").replace(/"question".*/, ""), /m4_mult|e3_vocab|4\.CA|missed|Multiplying|"standard"/); assert.equal(T.S.settings.teacherAlerts.length, 0);
});

test("a thing written into the stored save is gone after the next sync", async () => {
  const W = cloudWorld(), D = W.device(), T = await D.tab({ app: "title" }), p = await T.signIn("kid1"); T.S.addCoins(40); T.S.buy("ride:skates", 30); p.owned.push("ride:reindeer"); p.equip.ride = "reindeer"; T.S.flush(); await W.run(40000);
  assert.deepEqual(plain(T.me().owned), ["ride:skates"]); assert.equal(T.S.rideOf(), "boots");
});

test("a save, an unreadable copy or a player among the guests that somebody put here for an account is not believed at a sign-in on a card", async () => {
  const fake = { id: "00000000-0000-4000-8000-000000000001", seq: 50, t: Date.UTC(2027, 0, 11, 15), type: "coins", d: { amount: 400, reason: "bonus", place: "town" } }, pl = { id: "acct-kid1", name: "Player", grade: 3, coins: 400, created: 1, box: [fake], cloud: { n: 50 } };
  const text = JSON.stringify({ v: 5, players: [pl], settings: { v: 3 } });
  for (const K of ["snowDay.acct.kid1", "snowDay.acct.kid1.corrupt.1", "snowDay.v1"]) for (const key of [null, "ab".repeat(32)]) {
    const W = cloudWorld(), D = W.device(), T = await D.tab({ app: "title" }); await T.signIn("kid1"); T.S.addCoins(9); await W.run(40000); D.online = false; T.S.addCoins(2); T.S.flush(); await T.signOut(); D.online = true;
    D.store.set(K, text); if (key) D.store.set("snowDay.acct.kid1.key", key); D.store.set("snowDay.town.v1", JSON.stringify({ "acct-kid1": { seen: { planted: true } } }));
    if (K === "snowDay.v1") T.kill(); const U = K === "snowDay.v1" ? await D.tab({ app: "title" }) : T;
    await U.signIn("kid1", { here: false }); await W.run(60000); const a = W.server.of("kid1"); assert.equal(a.balance, 11, K); assert.equal(U.me().coins, 11); assert.ok(!(U.me().townSeen || {}).planted); assert.ok(!JSON.stringify(W.server.requests).includes(fake.id));
  }
});

test("a new device starts from the server's copy; sound follows the child and does not stay for the next one", async () => {
  const W = cloudWorld(), D = W.device(), T = await D.tab({ app: "title" }); await T.signIn("kid1", { look: { hat: "bear" } }); T.S.addCoins(60); T.S.settings.musicVolume = 0.77; T.S.settings.quality = "low"; T.S.persist(); T.S.buy("ride:skates", 30); await W.run(9000);
  const E = W.device({ files: GUESTS }), U = await E.tab({ app: "title" }), p = await U.signIn("kid1");
  assert.equal(p.coins, 30); assert.equal(p.look.hat, "bear"); assert.ok(p.owned.includes("ride:skates")); assert.equal(U.S.settings.musicVolume, 0.77); assert.equal(U.S.settings.quality, "auto", "the picture quality is this computer's");
  await U.signOut(); assert.equal(U.S.settings.musicVolume, 0.28); assert.equal(JSON.parse(E.store.get("snowDay.device.v1")).musicVolume, 0.28);
});

test("the character's size is the class's, whatever look comes from the server", async () => {
  const W = cloudWorld(), D = W.device(), T = await D.tab({ app: "title" }); await T.signIn("kid1", { look: { hat: "bear" } }); T.me().grade = 2; T.S.persist(); await W.run(9000); assert.equal(T.me().look.grade, 2);
  assert.doesNotMatch(JSON.stringify(W.server.of("kid1").sections), /grade/); await T.signOut(); await T.signIn("kid1"); T.me().grade = 2; T.S.persist(); await W.run(4000); assert.equal(T.me().look.grade, 2);
});

test("a pet name from the list follows the child both ways; one typed before stays on the computer and nothing of the server takes it away", async () => {
  const W = cloudWorld(), D = W.device(), T = await D.tab({ app: "title" }); await T.signIn("kid1"); T.SD.PET_NAMES = ["Biscuit", "Snowball"];
  T.S.equipItem("petMeta", { fox: { name: "Zorbla" } }); assert.equal(T.S.setPetName("cat", "Snowball"), true); assert.equal(T.S.setPetName("cat", "Zorbla"), false); T.S.setPetGender("fox", "boy"); await W.run(9000);
  const of = () => W.server.of("kid1").sections.equip; assert.deepEqual(plain(of().value.petMeta), { fox: { gender: "boy" }, cat: { name: "Snowball" } });
  // the other device has the name at once, without the list, and picks another
  const U = await W.device().tab({ app: "title" }); await U.signIn("kid1"); assert.equal(U.S.petNameOf("cat"), "Snowball"); assert.equal(U.S.petNameOf("fox"), "");
  U.SD.PET_NAMES = ["Biscuit", "Snowball"]; assert.equal(U.S.setPetName("cat", "Biscuit"), true); await W.run(9000); await U.signOut();
  T.S.addCoins(1); await W.run(400000); assert.equal(T.S.petNameOf("cat"), "Biscuit"); assert.equal(T.S.petNameOf("fox"), "Zorbla");
  // what an older server made of a name it did not know, and no name at all
  for (const petMeta of [{ fox: { name: "other", gender: "girl" }, cat: { name: "other" } }, {}]) {
    const s = of(); s.value = Object.assign({}, s.value, { petMeta }); s.rev++; T.S.addCoins(1); await W.run(400000);
    assert.equal(T.S.petNameOf("fox"), "Zorbla"); assert.equal(T.S.petNameOf("cat"), "Biscuit");
  }
  assert.doesNotMatch(JSON.stringify(W.server.requests), /Zorbla|listed/);
});

test("an account save that cannot be read comes back from the server, with the events that were still in it", async () => {
  const W = cloudWorld(), D = W.device(), T = await D.tab({ app: "title" }); await T.signIn("kid1"); T.S.addCoins(25); await W.run(9000); D.online = false; T.S.addCoins(6); T.S.flush();
  T.kill(); D.store.set("snowDay.acct.kid1", file(D, "kid1").slice(0, -40)); D.q.clear(); D.online = true;
  const U = await D.tab({ app: "title" }), p = await U.signIn("kid1"); assert.ok(p); await W.run(40000);
  assert.equal(W.server.of("kid1").balance, 31); assert.equal(U.me().coins, 31); assert.equal([...D.store.keys()].filter((k) => k.includes("corrupt")).length, 0);
});

test("a guest in the middle of playing is not thrown out when the sign-in arrives; the account opens at the title", async () => {
  const W = cloudWorld(), D = W.device({ files: GUESTS }), T = await D.tab(); T.S.player = T.S.players[0];
  await T.S.signIn({ user: { id: "kid1" }, csrf: "proof1" }); assert.equal(T.S.account, null); T.S.addCoins(2);
  T.S.player = null; T.SD.App.mode = "title"; await W.run(4000); assert.equal(T.S.account, "kid1"); assert.equal(guests(D)[0].coins, 42);
});

test("today's guests: buying at once and awaited, as before", async () => {
  const W = cloudWorld(), D = W.device({ files: GUESTS }), T = await D.tab(); T.S.player = T.S.players[0];
  assert.equal(T.S.buy("hat:bear", 20), true); assert.equal(T.S.player.coins, 20); let r; T.S.buyAsync("pet:fox", 15).then((x) => { r = x; }); await W.run(1000);
  assert.equal(r, true); assert.equal(T.S.player.coins, 5); assert.equal(T.S.player.box, undefined); assert.equal(W.server.requests.length, 0); assert.equal(T.SD.Sync, undefined, "guests never fetch the sync");
});

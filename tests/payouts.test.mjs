/* What a game round pays. The rule is tested with made-up rates; the real rates (SD.Games.REWARDS) against
   payouts.json. tools/smoke.py and tools/test_payouts.py check that the played games really pay this. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loadGame, ROOT, seededRandom } from "./lib/game.mjs";
import { world, player } from "./lib/tabs.mjs";

const file = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/payouts.json"), "utf8")), pinned = file.games;
const G = loadGame().SD.Games;
const sum = (a) => a.reduce((x, y) => x + y, 0);
const plain = (x) => JSON.parse(JSON.stringify(x));

test("every rate is the one pinned in payouts.json", () => {
  assert.deepEqual(plain(G.REWARDS), file.rates);
});
test("the pin catches a change of any single value", () => {
  let n = 0;
  const walk = (at, where) => {
    for (const k of Object.keys(at)) {
      const was = at[k], here = where + "." + k;
      if (was && typeof was === "object") { walk(was, here); continue; }
      at[k] = typeof was === "number" ? was + 0.01 : typeof was === "boolean" ? !was : was + "x";
      assert.notDeepEqual(plain(G.REWARDS), file.rates, here); n++;
      at[k] = was;
    }
  };
  walk(G.REWARDS, "REWARDS");
  assert.ok(n > 70, n + " values");
  assert.deepEqual(plain(G.REWARDS), file.rates);
});
test("every game is pinned, and a perfect round pays what payouts.json says", () => {
  const ids = Array.from(G.list(), (g) => g.id).sort();
  assert.deepEqual(Object.keys(G.REWARDS.games).sort(), ids);
  assert.deepEqual(Object.keys(pinned).sort(), ids);
  for (const id of ids) {
    const T = G.REWARDS.games[id], P = pinned[id], all = { first: T.questions, honest: T.questions };
    const lots = Object.fromEntries(Object.keys(T.pickups).map((k) => [k, 1000]));
    assert.deepEqual(P.answers, Array(T.questions).fill(G.REWARDS.first), id + ": one payment per right answer");
    assert.equal(G.payout(id, { ...all, finished: false, pickups: lots }).total, sum(P.answers), id + ": left at the last moment");
    const least = G.payout(id, { ...all, work: 0 }).total - sum(P.answers), most = G.payout(id, { ...all, pickups: lots }).total - sum(P.answers);
    assert.ok(P.finish[0] >= least && P.finish[1] === most, `${id}: pays ${least} to ${most} at the end, payouts.json says ${P.finish}`);
    const daily = sum(Object.values(T.daily || {}).map((d) => d.pay));
    const slopes = typeof T.finish === "object" ? Object.fromEntries(Object.keys(T.finish).map((variant) => [variant, G.payout(id, { ...all, variant, pickups: lots }).total])) : most + sum(P.answers) + daily;
    assert.deepEqual(slopes, P.most, id + ": the largest round");
  }
});

const own = loadGame().SD.Games;
Object.assign(own.REWARDS, { first: 10, retry: 3, audioFinish: 5, ramp: 1, care: { full: 0.5, least: 0.25 } });
own.REWARDS.games.sled = { questions: 4, finish: { low: 8, high: 12 }, variant: "low", pickupCap: 3, pickups: { a: { per: 5, pay: 1 }, b: { per: 2, pay: 2, up: true } } };
const pays = (o) => { const { answers, finish, pickups, total } = own.payout("sled", o); assert.equal(total, answers + finish + pickups); return [answers, finish, pickups]; };

test("answers: first try, retry, and never more than the round has questions", () => {
  assert.deepEqual(pays({ first: 2, retry: 1, honest: 4 }), [23, 8, 0]);
  assert.deepEqual(pays({ first: 3, retry: 9, honest: 4 }), [33, 8, 0]);
  assert.deepEqual(pays({ first: 99, honest: 99 }), [40, 8, 0]);
  assert.deepEqual(pays({}), [0, 0, 0]);
});
test("finish bonus: half the questions honestly tried, and shrinks with the share that was; by variant", () => {
  assert.deepEqual(pays({ first: 2, honest: 3 }), [20, 6, 0]);
  assert.deepEqual(pays({ first: 2, honest: 2 }), [20, 4, 0]);
  assert.deepEqual(pays({ first: 1, honest: 1 }), [10, 0, 0]);
  assert.deepEqual(pays({ first: 2, honest: 4, variant: "high" }), [20, 12, 0]);
  assert.deepEqual(pays({ honest: 0, total: 0 }), [0, 0, 0], "no question could be asked");
});
test("finish bonus: grows with the share of right answers, never nothing for a child who tried", () => {
  assert.deepEqual([0, 1, 2, 3, 4].map((first) => pays({ first, honest: 4 })[1]), [2, 4, 8, 8, 8]);
});
test("time: finish bonus and pickups grow with it, answers never wait", () => {
  const T = own.REWARDS.games.sled, a = 1000, short = (o) => own.payout("sled", o).short;
  T.minSecs = 60;
  assert.deepEqual([0, 15, 30, 60, 90].map((secs) => pays({ first: 1, honest: 4, secs, pickups: { a } })), [[10, 0, 0], [10, 1, 0], [10, 2, 1], [10, 4, 1], [10, 4, 1]]);
  assert.deepEqual([short({ first: 1, honest: 4, secs: 30 }), short({ first: 1, honest: 4, secs: 60 }), short({ first: 1, honest: 4, secs: 59 })], [true, false, false], "said only when it cost something");
  assert.deepEqual(pays({ first: 2, honest: 4, secs: 5, pickups: { a } }), [20, 8, 2], "quick and right");
  own.REWARDS.ramp = 2; assert.deepEqual([30, 60].map((secs) => pays({ first: 1, honest: 4, secs })[1]), [1, 4], "ramp 2: half the time, a quarter"); own.REWARDS.ramp = 1;
  assert.deepEqual(pays({ first: 1, honest: 4, secs: 5, audio: true }), [10, 3, 0], "audio rounds: any speed, a smaller bonus (5 x a half, rounded)");
  delete T.minSecs;
});
test("work: the bonus grows with it, quick and right is no substitute, and the daily bonus needs all of it", () => {
  const T = own.REWARDS.games.sled, daily = (o) => { const x = own.payout("sled", { honest: 4, daily: "gem", ...o }); return [x.finish, x.daily, x.short]; };
  T.work = 100; T.daily = { gem: { pay: 6 } };
  assert.deepEqual(daily({ first: 4, work: 0 }), [0, 0, true]);
  assert.deepEqual(daily({ first: 4, work: 50 }), [4, 0, true]);
  assert.deepEqual(daily({ first: 4, work: 250 }), [8, 6, false]);
  assert.deepEqual(daily({ first: 1, work: 100 }), [4, 3, false], "with care, like the bonus");
  assert.equal(daily({ first: 0, work: 100 })[1], 0, "the daily one needs a right answer");
  assert.deepEqual(daily({ first: 0, honest: 0, work: 100 }), [0, 0, false], "nothing tried");
  delete T.work; delete T.daily;
});
test("without one honest try there is nothing on top of right answers", () => {
  assert.deepEqual(pays({ first: 2, honest: 0, pickups: { a: 1000 } }), [20, 0, 0], "a ride nobody steered");
});
test("pickups: rates, the cap, and never more than the right answers", () => {
  assert.deepEqual(pays({ first: 4, honest: 4, pickups: { a: 9 } }), [40, 8, 1]);
  assert.deepEqual(pays({ first: 4, honest: 4, pickups: { b: 1 } }), [40, 8, 2]);
  assert.deepEqual(pays({ first: 4, honest: 4, pickups: { a: 1000, b: 1000, unknown: 5 } }), [40, 8, 3]);
  assert.deepEqual(pays({ first: 1, honest: 4, pickups: { a: 1000 } }), [10, 4, 1]);
  assert.deepEqual(pays({ first: 0, honest: 4, pickups: { a: 1000 } }), [0, 2, 0]);
});
test("leaving early keeps the right answers and nothing else", () => {
  assert.deepEqual(pays({ first: 2, honest: 3, pickups: { a: 1000 }, finished: false }), [20, 0, 0]);
});
test("stars: one scale for every game", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((r) => G.starsFor(r, 5, 5)), [1, 1, 2, 3, 4, 5]);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((r) => G.starsFor(r, 5, 3)), [1, 1, 1, 2, 3, 3]);
  assert.deepEqual([0, 1, 2, 3, 4].map((r) => G.starsFor(r, 4, 5)), [1, 1, 2, 4, 5]);
  assert.deepEqual([0, 1, 2, 3].map((r) => G.starsFor(r, 3, 5)), [1, 2, 3, 5]);
  assert.equal(G.starsFor(0, 0, 5), 0);
});
test("hasty guessing: the next answers wait; careful, slow or right answers never do", () => {
  const { SD } = loadGame(), S = SD.save, R = SD.Games.REWARDS.rush;
  const as = (name) => { S.player = S.normPlayer({ id: name, name, grade: 3 }); S.players.push(S.player); };
  const say = (ok, secs) => { SD.Q.record({ skill: "m3_mult" }, ok, secs * 1000); return SD.Q.rushWait(); };
  const { wait, longWait } = R;
  as("a"); assert.deepEqual([1, 1, 1, 1, 1].map((s) => say(false, s)), [0, 0, wait, wait, longWait]);
  assert.deepEqual([9, 9, 9, 9, 9].map((s) => say(false, s)), [longWait, longWait, wait, wait, 0], "slow answers push them out, right or wrong");
  [1, 1, 1].forEach((s) => say(false, s)); as("b"); assert.equal(SD.Q.rushWait(), 0, "never the next child's");
  assert.deepEqual([1, 1, 1, 1, 1, 1].map((s) => say(true, s)), [0, 0, 0, 0, 0, 0], "quick and right");
  assert.deepEqual([6, 12, 20, 8].map((s) => say(false, s)), [0, 0, 0, 0], "slow and wrong");
});
test("how often a quick child meets the wait: 90% right in 2-3 s, on at most 3% of the questions", (t) => {
  const { SD } = loadGame(), S = SD.save, rnd = seededRandom(5), met = {};
  for (const right of [0.95, 0.9, 0.8]) {
    S.player = S.normPlayer({ name: "Ada", grade: 3 }); let n = 0;
    for (let i = 0; i < 20000; i++) { if (SD.Q.rushWait()) n++; SD.Q.record({ skill: "m3_mult" }, rnd() < right, 2000 + 1000 * rnd()); S.player.pendingSync.length = 0; }
    met[right] = n / 200;
  }
  t.diagnostic(`questions with a wait: 95% right ${met[0.95]}%, 90% right ${met[0.9]}%, 80% right ${met[0.8]}%`);
  assert.ok(met[0.95] <= 1 && met[0.9] <= 3 && met[0.8] <= 20, JSON.stringify(met));
});
test("the record of hasty answers outlives a reload and is one for all tabs", () => {
  const W = world({ save: { players: [player(1)], settings: { v: 3 } } }), a = W.tab(), b = W.tab(), n = (t) => t.S.hasteOf().filter(Boolean).length;
  a.S.noteHaste(true); b.S.noteHaste(true); assert.deepEqual([n(a), n(b)], [2, 2], "at once, before any event arrives");
  a.S.noteHaste(false); a.S.noteHaste(true); W.run(5000); assert.deepEqual([n(a), n(b), b.S.hasteOf().length], [3, 3, 4]);
  a.S.roundOpen(true); a.close(); const c = W.tab();
  assert.equal(n(c), 3); assert.ok(W.now - c.S.roundOpen(false) < 100, "a round lost in a reload is known"); assert.equal(c.S.roundOpen(false), 0);
  for (let i = 0; i < 30; i++) (i % 2 ? b : c).S.noteHaste(false);
  W.run(5000); assert.deepEqual([n(b), n(c), W.disk().players[0].haste.last.length], [0, 0, 12]);
});

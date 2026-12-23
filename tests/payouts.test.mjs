/* What a game round pays. The rule is tested with made-up rates; the real rates (SD.Games.REWARDS) against
   payouts.json. tools/smoke.py and tools/test_payouts.py check that the played games really pay this. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loadGame, ROOT } from "./lib/game.mjs";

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
    const least = G.payout(id, all).total - sum(P.answers), most = G.payout(id, { ...all, pickups: lots }).total - sum(P.answers);
    assert.ok(P.finish[0] >= least && P.finish[1] === most, `${id}: pays ${least} to ${most} at the end, payouts.json says ${P.finish}`);
    const daily = sum(Object.values(T.daily || {}).map((d) => d.pay));
    const slopes = typeof T.finish === "object" ? Object.fromEntries(Object.keys(T.finish).map((variant) => [variant, G.payout(id, { ...all, variant, pickups: lots }).total])) : most + sum(P.answers) + daily;
    assert.deepEqual(slopes, P.most, id + ": the largest round");
  }
});

const own = loadGame().SD.Games;
Object.assign(own.REWARDS, { first: 10, retry: 3, audioFinish: 5, care: { full: 0.5, least: 0.25 } });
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
  assert.deepEqual(pays({ first: 1, honest: 4, secs: 5, audio: true }), [10, 3, 0], "audio rounds: any speed, a smaller bonus (5 x a half, rounded)");
  delete T.minSecs;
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
  as("a"); assert.deepEqual([1, 1, 1, 1, 1].map((s) => say(false, s)), [0, R.wait, R.wait, R.longWait, R.longWait]);
  assert.deepEqual([9, 9, 9, 9, 9].map((s) => say(false, s)), [R.longWait, R.longWait, R.wait, R.wait, 0], "slow answers push them out, right or wrong");
  say(false, 1); say(false, 1); as("b"); assert.equal(SD.Q.rushWait(), 0, "never the next child's");
  assert.deepEqual([1, 1, 1, 1, 1, 1].map((s) => say(true, s)), [0, 0, 0, 0, 0, 0], "quick and right");
  assert.deepEqual([5, 12, 20, 8].map((s) => say(false, s)), [0, 0, 0, 0], "slow and wrong");
});

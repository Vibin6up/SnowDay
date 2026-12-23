/* What a game round pays. The rule is tested with made-up rates; the real rates (SD.Games.REWARDS) against
   payouts.json. tools/smoke.py and tools/test_payouts.py check that the played games really pay this. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loadGame, ROOT } from "./lib/game.mjs";

const pinned = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/payouts.json"), "utf8")).games;
const G = loadGame().SD.Games;
const sum = (a) => a.reduce((x, y) => x + y, 0);

test("every game has rates, and they are the ones in payouts.json", () => {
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
own.REWARDS.first = 10; own.REWARDS.retry = 3; own.REWARDS.audioFinish = 5;
own.REWARDS.games.sled = { questions: 4, finish: { low: 7, high: 9 }, variant: "low", pickupCap: 3, pickups: { a: { per: 5, pay: 1 }, b: { per: 2, pay: 2, up: true } } };
const pays = (o) => { const { answers, finish, pickups, total } = own.payout("sled", o); assert.equal(total, answers + finish + pickups); return [answers, finish, pickups]; };

test("answers: first try, retry, and never more than the round has questions", () => {
  assert.deepEqual(pays({ first: 2, retry: 1, honest: 4 }), [23, 7, 0]);
  assert.deepEqual(pays({ first: 3, retry: 9, honest: 4 }), [33, 7, 0]);
  assert.deepEqual(pays({ first: 99, honest: 99 }), [40, 7, 0]);
  assert.deepEqual(pays({}), [0, 0, 0]);
});
test("finish bonus: half the questions honestly tried, right or wrong; by variant", () => {
  assert.deepEqual(pays({ honest: 4 }), [0, 7, 0]);
  assert.deepEqual(pays({ honest: 3 }), [0, 5, 0], "three of four tried: three quarters of the bonus");
  assert.deepEqual(pays({ honest: 2 }), [0, 4, 0]);
  assert.deepEqual(pays({ honest: 1 }), [0, 0, 0]);
  assert.deepEqual(pays({ honest: 2, total: 2, variant: "high" }), [0, 9, 0]);
  assert.deepEqual(pays({ honest: 0, total: 0 }), [0, 0, 0], "no question could be asked");
});
test("a round that was tapped through pays only its right answers", () => {
  const T = own.REWARDS.games.sled, a = 1000;
  T.minSecs = 60; T.minSecsPer = { asked: 5, right: 10 };   // 80 s, and 10 more for each right answer
  assert.deepEqual(pays({ first: 1, honest: 4, secs: 89, pickups: { a } }), [10, 0, 0]);
  assert.deepEqual(pays({ first: 1, honest: 4, secs: 90, pickups: { a } }), [10, 7, 1]);
  assert.deepEqual(pays({ first: 0, honest: 4, secs: 80, pickups: { a } }), [0, 7, 0], "nothing right, but honestly tried");
  assert.deepEqual(pays({ first: 0, honest: 2, total: 2, secs: 70 }), [0, 7, 0], "fewer questions, less time");
  assert.deepEqual(pays({ first: 3, honest: 4, secs: 20, pickups: { a } }), [30, 7, 3], "quick and right");
  assert.deepEqual(pays({ first: 1, honest: 4, secs: 20, audio: true }), [10, 5, 0], "audio rounds: any speed, a smaller bonus");
  delete T.minSecs; delete T.minSecsPer;
});
test("pickups: rates, the cap, and never more than the right answers", () => {
  assert.deepEqual(pays({ first: 4, honest: 4, pickups: { a: 9 } }), [40, 7, 1]);
  assert.deepEqual(pays({ first: 4, honest: 4, pickups: { b: 1 } }), [40, 7, 2]);
  assert.deepEqual(pays({ first: 4, honest: 4, pickups: { a: 1000, b: 1000, unknown: 5 } }), [40, 7, 3]);
  assert.deepEqual(pays({ first: 1, honest: 4, pickups: { a: 1000 } }), [10, 7, 1]);
  assert.deepEqual(pays({ first: 0, honest: 4, pickups: { a: 1000 } }), [0, 7, 0]);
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

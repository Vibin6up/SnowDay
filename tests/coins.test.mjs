/* The wallet: what goes in and out is exactly what was asked. What each game pays is checked in tools/smoke.py. */
import test from "node:test";
import assert from "node:assert/strict";
import { loadGame } from "./lib/game.mjs";

function player(grade, coins = 0) {
  const { SD } = loadGame(), S = SD.save;
  S.player = S.normPlayer({ name: "Ada", grade, coins }); S.players.push(S.player);
  return { SD, S, p: S.player, earnedToday: () => S.player.stats.daily[S.dayKey()]?.coins || 0 };
}

test("earning adds exactly that many coins, at every grade", () => {
  for (let grade = 1; grade <= 5; grade++) {
    const { S, p, earnedToday } = player(grade, 5);
    assert.equal(S.addCoins(3), 8); assert.equal(p.coins, 8);
    assert.equal(S.addCoins(1), 9); assert.equal(S.addCoins(0), 9);
    assert.equal(earnedToday(), 4, "the teacher's daily count");
  }
});
test("spending takes coins away, never below zero, and is not counted as earned", () => {
  const { S, p, earnedToday } = player(3, 10);
  assert.equal(S.addCoins(-4), 6); assert.equal(S.addCoins(-99), 0); assert.equal(p.coins, 0);
  assert.equal(earnedToday(), 0);
});
test("nonsense amounts change nothing", () => {
  const { S, p } = player(3, 10);
  for (const n of [NaN, undefined, null, "many"]) S.addCoins(n);
  assert.equal(p.coins, 10);
});
test("the same wallet, earned and spent, as each grade sees it", () => {
  const seen = {};
  for (let grade = 1; grade <= 5; grade++) {
    const { SD, S, p } = player(grade, 0), show = () => SD.Currency.formatFull(p.coins, grade, { currencyMode: "auto" });
    S.addCoins(50); const before = show();
    assert.equal(S.buy("ride:skates", 30), true);
    seen[grade] = [before, show()];
  }
  assert.deepEqual(seen, { 1: ["50 coins", "20 coins"], 2: ["50 coins", "20 coins"], 3: ["500 coins", "200 coins"], 4: ["$12.50", "$5.00"], 5: ["$12.50", "$5.00"] });
});

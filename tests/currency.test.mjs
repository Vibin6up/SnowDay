/* Coins are stored in one unit and shown by grade (D37): small coins, ten times as many, or dollars. */
import test from "node:test";
import assert from "node:assert/strict";
import { loadGame } from "./lib/game.mjs";

const { SD } = loadGame(), C = SD.Currency, AUTO = { currencyMode: "auto" };

test("the same 30 coins at every grade", () => {
  assert.deepEqual([1, 2, 3, 4, 5].map((g) => C.format(30, g, AUTO)), ["30", "30", "300", "$7.50", "$7.50"]);
});
test("a teacher's choice beats the grade", () => {
  assert.equal(C.format(30, 1, { currencyMode: "dollars" }), "$7.50");
  assert.equal(C.format(30, 5, { currencyMode: "small" }), "30");
  assert.equal(C.format(30, 5, { currencyMode: "nonsense" }), "$7.50");
});
test("thousands, one coin, changes and nothing", () => {
  assert.equal(C.format(400, 3, AUTO), "4,000"); assert.equal(C.format(16000, 5, AUTO), "$4,000.00");
  assert.equal(C.formatFull(1, 1, AUTO), "1 coin"); assert.equal(C.formatFull(2, 1, AUTO), "2 coins");
  assert.equal(C.formatDelta(15, 1, AUTO), "+15"); assert.equal(C.formatDelta(-30, 4, AUTO), "-$7.50");
  assert.equal(C.format(0, 5, AUTO), "$0.00"); assert.equal(C.format(undefined, 1, AUTO), "0");
});
test("read aloud", () => {
  assert.equal(C.say(30, 1, AUTO), "30 coins"); assert.equal(C.say(1, 1, AUTO), "1 coin");
  assert.equal(C.say(30, 4, AUTO), "7 dollars and 50 cents"); assert.equal(C.say(3, 4, AUTO), "75 cents"); assert.equal(C.say(4, 4, AUTO), "1 dollar");
});
test("checkout sums are right in every grade", () => {
  const num = (s) => Number(s.replace(/[^\d.]/g, ""));
  for (let g = 1; g <= 5; g++) for (let have = 0; have <= 200; have += 7) for (const cost of [1, 25, 30, 99]) {
    const t = C.checkoutText(have, cost, g, AUTO);
    if (have < cost) { assert.match(t, /^Need /); continue; }
    const [a, b, c] = t.split(/ [-=] /).map(num);
    assert.ok(Math.abs(a - b - c) < 1e-9, `grade ${g}: ${t}`);
  }
});

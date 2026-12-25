/* The budget for the games on a slow computer (tests/perf/games-budget.json, G-56) stays whole: a place for the town
   and for every game, and a margin for every number. The measuring itself is tools/perf_games.py. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./lib/game.mjs";

const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const budget = JSON.parse(read("tests/perf/games-budget.json"));
const games = fs.readdirSync(path.join(ROOT, "js/games"))
  .filter((f) => f.endsWith(".js") && read(`js/games/${f}`).includes("SD.Games.register("))
  .map((f) => f.slice(0, -3));

test("the budget has the town and every game", () => {
  assert.deepEqual(Object.keys(budget.places).sort(), ["town", ...games].sort());
  for (const [name, p] of Object.entries(budget.places)) {
    for (const k of ["frame", "p95", "cpu", "calls", "triangles", "textures", "geometries"]) assert.ok(p[k] > 0, `${name}: ${k}`);
  }
});

test("it is the slow computer's budget: software drawing, 4x slower, the Fastest level", () => {
  assert.match(budget.chip, /SwiftShader|llvmpipe/i);
  assert.equal(budget.throttle, 4); assert.equal(budget.level, "low"); assert.equal(budget.screen, "1366x768");
});

test("every number that is compared has a margin, and the five plays have their limits", () => {
  const { why, ...rules } = budget.allowed;
  assert.ok(why.length > 50);
  for (const k of ["calls", "triangles", "cpu", "frame", "p95"]) assert.ok(rules[k], k);
  for (const [k, r] of Object.entries(rules)) { assert.ok(r.percent >= 0 && r.plus >= 0, k); assert.ok(Object.values(budget.places).some((p) => p[k] != null), `${k} is in no place`); }
  for (const k of ["heapMB", "geometries", "textures"]) assert.ok(budget.fivePlays[k] > 0, k);
});

test("the budget says how busy the computer was, and in words when it was not quiet", () => {
  assert.equal(typeof budget.quiet, "boolean"); assert.ok(budget.load >= 0);
  assert.equal(budget.quiet, budget.load <= 8);
  assert.match(budget.quietNote, budget.quiet ? /^Measured on a quiet computer/ : /^NOT measured on a quiet computer/);
});

test("the tool keeps what the budget holds", () => {
  const tool = read("tools/perf_games.py"), keep = JSON.parse(/^KEEP = (\[[^\]]*\])/m.exec(tool)[1]);
  for (const k of Object.keys(budget.allowed)) if (k !== "why") assert.ok(keep.includes(k), k);
});

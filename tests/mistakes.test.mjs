/* One closed list of the kinds of mistake (D73: opaque words, never a level): the server's (server/src/Sync/Catalog.php MISTAKES), what the
   game sends (js/core/sync.js), what SD.Adaptive weighs (js/core/adaptive.js) and what SD.StepCoach coaches (js/core/step_coach.js). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const read = (f) => readFileSync(join(ROOT, f), "utf8");
const words = (src) => [...src.matchAll(/"([a-z_0-9]+)"|'([a-z_0-9]+)'/g)].map((m) => m[1] || m[2]);
const require = createRequire(import.meta.url);

const server = words(read("server/src/Sync/Catalog.php").match(/const MISTAKES = \[([\s\S]*?)\];/)[1]);
const game = words(read("js/core/sync.js").match(/const MISTAKES = \[([\s\S]*?)\];/)[1]);
const Adaptive = require(join(ROOT, "js/core/adaptive.js"));
const StepCoach = require(join(ROOT, "js/core/step_coach.js"));

test("the server, the game and SD.Adaptive keep the same list, in the same order", () => {
  assert.equal(server.length, 13);
  assert.deepEqual(game, server);
  assert.deepEqual([...Adaptive.ERR_TAGS], server);
});

test("every tag SD.StepCoach coaches is on the list, and a word off the list is \"other\" everywhere", () => {
  for (const t of StepCoach.ERROR_TAGS) assert.ok(server.includes(t), t);
  for (const t of server) { assert.equal(Adaptive.normErrTag(t), t); assert.equal(StepCoach.normErrTag(t), t); }
  for (const t of ["grade_3", "m3_mult", "level", "", "other"]) { assert.equal(Adaptive.normErrTag(t), "other"); assert.equal(StepCoach.normErrTag(t), "other"); }
});

test("no word on the list says a level, a grade or a standard (D60, D73)", () => {
  for (const t of server) assert.doesNotMatch(t, /grade|level|standard|^[me]\d|\d/);
});

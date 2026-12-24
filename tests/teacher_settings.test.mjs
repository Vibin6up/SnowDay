/* What a teacher sets reaches the game (P-13): the one table, C.TABLE in js/core/sync.js, against the server's list, and what the
   questions make of the skill rules. The same on the real pages and with a real child: tools/test_settings_reach.py. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loadGame, ROOT } from "./lib/game.mjs";
import { cloudWorld, code } from "./lib/cloud.mjs";
import { LIST } from "../teach/tour/sample-settings.js";      // the server's own list: tools/test_tour.py compares the two

const files = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(dir + "/" + f.name) : /\.js$/.test(f.name) ? [dir + "/" + f.name] : []));
async function table() { const W = cloudWorld(), D = await W.device(), T = await D.tab(); await T.signIn("kid1"); return T.SD.Sync.TABLE; }

test("every setting a teacher can press has its line in the table, and somebody reads it there", async () => {
  const T = await table(), missing = LIST.filter((i) => i.allowed.length > 1 && !(i.key in T)).map((i) => i.key);
  assert.deepEqual(missing, [], "without a line in C.TABLE (js/core/sync.js) these do nothing in the game: connect them, or hide them in server/config/settings.php");
  const code = files("js").filter((f) => !/sync\.js$/.test(f)).map((f) => fs.readFileSync(path.join(ROOT, f), "utf8")).join("\n"), own = fs.readFileSync(path.join(ROOT, "js/core/sync.js"), "utf8");
  for (const [key, [where, who]] of Object.entries(T)) {
    const name = where.split(".")[1]; assert.ok(who, key);
    assert.ok(new RegExp(`\\b${name}\\b`).test(code) || own.split(`st.${name}`).length > 1, `${key}: nothing reads ${where}`);
  }
});
test("no two settings share a place", async () => { const at = Object.values(await table()).map(([w]) => w); assert.equal(new Set(at).size, at.length); });

const rounds = (SD, n = 1500) => { const got = {}; for (let i = 0; i < n; i++) { const q = SD.Q.next({}); const k = q.skill + ":" + q.grade; got[k] = (got[k] || 0) + 1; } return got; };
const child = (grade, more = {}) => { const { SD } = loadGame(), S = SD.save; S.player = S.normPlayer({ name: "Ada", grade, subject: "math" }); Object.assign(S.settings, more); return SD; };

test("focus is asked most, review now and then, the others take turns", () => {
  const got = rounds(child(3, { focus: [code("m3_mult", "*")], review: [code("m3_area", "*")] })), rest = Object.entries(got).filter(([k]) => !/m3_mult|m3_area/.test(k)).map(([, n]) => n);
  assert.ok(rest.length > 3); assert.ok(got["m3_mult:3"] > 2 * Math.max(...rest), JSON.stringify(got));
  assert.ok(got["m3_area:3"] > 0 && got["m3_area:3"] < 0.6 * Math.min(...rest), JSON.stringify(got));
});
test("only review skills left: they are asked", () => {
  const SD = child(3), all = SD.Q.pool({}).map((s) => s.id); SD.save.settings.review = all.map((id) => code(id, "*")); assert.ok(Object.keys(rounds(SD, 200)).length > 3);
});
test("a skill of another grade is added at its own grade, also when the class has it off, and is the only thing asked when all others are off", () => {
  const SD = child(5, { extra: [code("m3_area", 3)], off: [code("m3_area", "*")] }), got = rounds(SD); assert.ok(got["m3_area:3"] > 0); assert.ok(Object.keys(got).every((k) => k === "m3_area:3" || k.endsWith(":5")), JSON.stringify(got));
  SD.save.settings.off = SD.Q.realSkills().filter((s) => s.grades.includes(5)).map((s) => code(s.id, "*")); assert.deepEqual(Object.keys(rounds(SD, 100)), ["m3_area:3"]);
});
test("a guest has none of this", () => { const SD = child(4), a = SD.Q.pool({}); assert.ok(a.length > 3 && a.every((s) => s.grades.includes(4))); assert.equal(SD.Q.breakCount(4), 4); SD.save.settings.qCount = 3; assert.equal(SD.Q.breakCount(4), 4); });

/* The state standard behind every skill at every grade it is asked. The wording is checked by tools/check_standards.mjs. */
import test from "node:test";
import assert from "node:assert/strict";
import { loadGame } from "./lib/game.mjs";

const { SD } = loadGame(), CODES = SD.Standards.CODES;
const UNCODED = ["e1_rhyme:1", "m5_order:5"];   // the 2023 list has no standard for these two; the owner keeps the skills

test("every skill and grade the game offers has an entry", () => {
  for (const s of SD.Q.realSkills()) for (const g of s.grades) assert.ok(CODES[s.id] && g in CODES[s.id], `${s.id} grade ${g}`);
});
test("no entry without a skill and grade", () => {
  for (const [id, byGrade] of Object.entries(CODES)) for (const g of Object.keys(byGrade)) assert.ok(SD.Q.byId[id]?.grades.includes(+g), `${id} grade ${g}`);
});
test("every code is well-formed, fits its subject and has its text", () => {
  const none = [];
  for (const [id, byGrade] of Object.entries(CODES)) for (const [g, code] of Object.entries(byGrade)) {
    if (code === null) { none.push(`${id}:${g}`); continue; }
    assert.match(String(code), id[0] === "m" ? /^[1-5]\.(NS|CA|G|M|DA)\.\d{1,2}(\.[a-z])?$/ : /^[1-5]\.(RF|RC|W)\.\d{1,2}(\.[a-z])?$/, `${id} grade ${g}`);
    assert.ok(SD.Standards.TEXT[code], `${id} grade ${g}: ${code} is not in the list of standards`);
  }
  assert.deepEqual(none.sort(), UNCODED, "skills without a code");
});
test("a question carries the code of the grade it was asked at", () => {
  for (const s of SD.Q.realSkills()) for (const g of s.grades) assert.equal(SD.Q.fromSkill(s.id, g).standard, CODES[s.id][g] ? "IN " + CODES[s.id][g] : "", `${s.id} grade ${g}`);
});

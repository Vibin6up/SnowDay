/* What the games get when they ask for a question. The questions themselves are checked by tools/check_skills.mjs. */
import test from "node:test";
import assert from "node:assert/strict";
import { loadGame } from "./lib/game.mjs";

test("SD.Q.next: one right answer, of the player's subject, for every grade", () => {
  const { SD } = loadGame(), S = SD.save;
  for (let grade = 1; grade <= 5; grade++) for (const subject of ["math", "ela", "both"]) for (const inWorld of [false, true]) {
    S.player = S.normPlayer({ name: "Ada", grade, subject });
    for (let i = 0; i < 60; i++) {
      const q = SD.Q.next({ inWorld }), at = `grade ${grade} ${subject} inWorld ${inWorld}`;
      assert.ok(q, "no question: " + at);
      assert.equal(q.answers.filter((a) => a.correct).length, 1, `${at}: ${q.title}`);
      assert.ok(SD.Q.byId[q.skill], at);
      if (subject !== "both") assert.equal(q.subject, subject, at);
    }
  }
});

test("answers are counted for the player", () => {
  const { SD } = loadGame(), S = SD.save;
  S.player = S.normPlayer({ name: "Ada", grade: 3 }); S.players.push(S.player);
  const q = SD.Q.next({});
  SD.Q.record(q, true, 2000); SD.Q.record(q, false, 3000);
  const a = S.skillAccuracy(q.skill);
  assert.equal(a.right, 1); assert.equal(a.total, 2);
});

test("the teacher's switches hold: a skill that is off is never picked", () => {
  const { SD } = loadGame(), S = SD.save, all = [...SD.Q.realSkills()];
  const only = (ids) => { S.settings.skills = Object.fromEntries(all.filter((s) => !ids.includes(s.id)).map((s) => [s.id, false])); };
  for (const s of all) for (const grade of s.grades) {   // each skill alone, at each of its grades
    S.player = S.normPlayer({ name: "Ada", grade, subject: "both" });
    only([s.id]);
    for (const inWorld of [false, true]) {
      const at = `only ${s.id} on, grade ${grade}, inWorld ${inWorld}`;
      assert.deepEqual([...SD.Q.pool({ inWorld })].map((x) => x.id), inWorld && !s.inWorld ? [] : [s.id], at);
      for (let i = 0; i < 5; i++) { const q = SD.Q.next({ inWorld }); if (q) assert.equal(q.skill, s.id, at); else assert.ok(inWorld && !s.inWorld, "no question: " + at); }
    }
  }
  only([]);
  assert.equal(SD.Q.pool({}).length, 0, "everything off"); assert.equal(SD.Q.next({}), null, "everything off");
  // one switched off among many
  S.settings.skills = { m3_mult: false }; S.player = S.normPlayer({ name: "Ada", grade: 3, subject: "math" });
  for (let i = 0; i < 200; i++) assert.notEqual(SD.Q.next({}).skill, "m3_mult");
});

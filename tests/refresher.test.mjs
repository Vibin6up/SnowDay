/* The refresher (js/core/remediation.js): 3 misses among the last 4 tries on a skill, one lesson at a time, at every level.
   What the child sees of it: tools/test_level_hidden.py. */
import test from "node:test";
import assert from "node:assert/strict";
import { loadGame, pageScripts, seededRandom } from "./lib/game.mjs";

const PICS = ["js/skills/picture_art.js", "js/skills/pictures.js"];
function load(saved) {
  const g = loadGame({ files: pageScripts().concat(PICS), saved }), S = g.SD.save;
  g.as = (o, levels) => { S.player = S.normPlayer(Object.assign({ name: "Ada", grade: 5, subject: "both" }, o)); S.players.push(S.player); if (levels) g.SD.Q.setLevels(levels); return S.player; };
  return g;
}
const median = (l) => l.slice().sort((a, b) => a - b)[Math.floor(l.length / 2)];

/** Tries on one skill until its lesson waits. right = the share this child gets right. */
function triesToLesson(g, skill, grade, right, rnd, most) {
  g.as({ grade });
  for (let n = 1; n <= most; n++) {
    g.SD.Q.record({ skill, subject: g.SD.Q.byId[skill].subject, grade }, rnd() < right, 6000);
    if (g.SD.Remediation.hasPending()) return n;
  }
  return Infinity;
}
/** The rule until L-06: five misses in a row. */
function oldRule(right, rnd, most) { let row = 0; for (let n = 1; n <= most; n++) { row = rnd() < right ? 0 : row + 1; if (row === 5) return n; } return Infinity; }

test("a struggling child meets the lesson within 8 tries, a strong child next to never", () => {
  const g = load();
  for (const [grade, skill] of [[1, "m1_add20"], [3, "m3_mult"], [5, "e5_tone"]]) {
    const rnd = seededRandom(grade * 101), weak = [], before = [];
    for (let i = 0; i < 400; i++) { weak.push(triesToLesson(g, skill, grade, 0.25, rnd, 60)); before.push(oldRule(0.25, rnd, 5000)); }
    assert.ok(median(weak) <= 8, `grade ${grade}: ${median(weak)} tries`);
    assert.ok(median(weak) < median(before));
    // 60 children, 100 real questions each, over all the skills of their grade: how many lessons
    const asked = 6000, lessonsAt = (right) => {
      let n = 0;
      for (let i = 0; i < asked / 100; i++) {
        const p = g.as({ grade });
        for (let k = 0; k < 100; k++) {
          g.SD.Q.record(g.SD.Q.next({}), rnd() < right, 6000);
          if (g.SD.Remediation.hasPending(p)) { n++; g.SD.Remediation.clearPending(p); }
        }
      }
      return n;
    };
    const lessons = lessonsAt(0.95), middle = lessonsAt(0.8);
    assert.ok(lessons / asked < 1 / 1000, `${lessons} lessons in ${asked} questions`);
    console.log(`grade ${grade}: missing 3 of 4 → a lesson after ${median(weak)} tries at the median (five in a row: ${median(before)}); 95% right → ${lessons} lessons in ${asked} questions, 80% right → ${middle}`);
  }
});

test("at K no lesson ever waits: they have to be read. What was missed comes back as a question instead", () => {
  const g = load(), Q = g.SD.Q, rnd = seededRandom(9), waits = [];
  for (let child = 0; child < 60; child++) {
    const p = g.as({ grade: 1 }, { math: "K", ela: "K" }); let missed = null, at = 0;
    for (let i = 0; i < 80; i++) {
      const q = Q.next({}), ok = rnd() < 0.25;
      if (missed != null && q.spot === missed) { waits.push(i - at); missed = null; }
      if (!ok && missed == null && q.spot >= 0) { missed = q.spot; at = i; }
      Q.record(q, ok, 6000);
    }
    assert.ok(!g.SD.Remediation.hasPending(p));
  }
  console.log(`K: a missed letter comes back after ${median(waits)} questions at the median`);
  let back = 0, asked = 0; const p = g.as({ grade: 1 }, { math: "K", ela: "K" });
  for (let i = 0; i < 400; i++) { const q = Q.next({}); asked++; Q.record(q, rnd() < 0.95, 6000); if (g.SD.Remediation.hasPending(p)) back++; }
  assert.equal(back, 0);
});

test("exactly: the third miss among the last four, never a right answer, and afterwards from the start", () => {
  const g = load(), R = g.SD.Remediation;
  const after = (row) => { const p = g.as({}); [...row].forEach((c) => R.recordAnswer("m5_mult", c === "o", { grade: 5 })); return R.hasPending(p); };
  for (const row of ["xxx", "xoxx", "xxox", "oxxx", "xxoox" + "xx"]) assert.ok(after(row), row);
  for (const row of ["xx", "xxo", "xoxo", "xxoo", "xooxx", "xoxoxoxo", "xxooxx"]) assert.ok(!after(row), row);
  const p = g.as({}); "xxx".split("").forEach(() => R.recordAnswer("m5_mult", false, { grade: 5 })); R.clearPending(p);
  R.recordAnswer("m5_mult", false, { grade: 5 }); R.recordAnswer("m5_mult", false, { grade: 5 }); assert.ok(!R.hasPending(p), "two misses after a lesson are not enough");
  R.recordAnswer("m5_mult", false, { grade: 5 }); assert.ok(R.hasPending(p));
});

test("several lessons wait in line, through a reload, and none is lost, doubled or given to another child", () => {
  const g = load(), S = g.SD.save, R = g.SD.Remediation; S.load(); S.settings.teacherAlerts = [];
  const p = g.as({}, { math: 4, ela: 2 }), miss = (id, n) => { for (let i = 0; i < n; i++) R.recordAnswer(id, false, { grade: 4 }); };
  miss("m4_mult", 3); miss("e2_plurals", 3); miss("m4_angles", 3); miss("m4_mult", 4); miss("e2_plurals", 5);
  const other = g.as({ name: "Ben" }); assert.ok(!R.hasPending(other), "it belongs to Ada"); S.player = p;
  S.flush();
  const raw = JSON.parse(g.storage.getItem("snowDay.v1")).players.find((x) => x.id === p.id);
  assert.deepEqual(Object.keys(raw.pendingRemediation).sort(), ["alertId", "skillId"], "no level is written down");
  const b = load(g.storage.getItem("snowDay.v1")), B = b.SD.save; B.load(); B.player = B.players.find((x) => x.id === p.id);
  const line = [];
  while (b.SD.Remediation.hasPending() && line.length < 9) {
    const id = B.player.pendingRemediation.skillId; line.push(id);
    B.player.skillStreaks[id] = 16; B.player.pendingRemediation = null;      // what closing the lesson does
  }
  assert.deepEqual(line, ["m4_mult", "e2_plurals", "m4_angles"]);
});

test("a save from before counts its misses in a row", () => {
  const g = load(), R = g.SD.Remediation;
  let p = g.as({ skillStreaks: { m5_mult: 2, m5_div: 4, m5_order: 0 } });
  R.recordAnswer("m5_order", false, { grade: 5 }); assert.ok(!R.hasPending(p));
  R.recordAnswer("m5_mult", false, { grade: 5 }); assert.ok(R.hasPending(p));
  p = g.as({ skillStreaks: { m5_div: 4 } }); R.recordAnswer("m5_div", true, { grade: 5 }); assert.ok(!R.hasPending(p));
});

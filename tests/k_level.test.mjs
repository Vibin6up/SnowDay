/* The question level "K": spoken questions with picture answers, for children who cannot read yet (js/skills/pictures.js).
   What a child sees and hears in the real page: tools/test_k_level.py. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loadGame, pageScripts, seededRandom, ROOT } from "./lib/game.mjs";

const PICS = ["js/skills/picture_art.js", "js/skills/pictures.js"];
const load = () => {
  const g = loadGame({ files: pageScripts().concat(PICS) }), S = g.SD.save;
  g.as = (o, levels) => { S.player = S.normPlayer(Object.assign({ name: "Ada", grade: 1, subject: "both" }, o)); S.players.push(S.player); if (levels) g.SD.Q.setLevels(levels); };
  return g;
};
/** As if these recorded sounds were loaded. */
const withClips = (SD, codes) => { SD.Clips.ready = () => codes; };
const ALL_CLIPS = Array.from({ length: 26 }, (_, i) => "A" + (i + 1));
const SEEDS = 40, PER_SEED = 60;
const plain = (h) => String(h).replace(/<[^>]*>/g, " ");

test("every generator, many seeds: one right answer, three different choices, sound and pictures, nothing to read", () => {
  const { SD } = load(), Q = SD.Q, I = SD.PicItems; withClips(SD, ALL_CLIPS);
  const count = {};
  for (const id of Q.PIC_SKILLS) {
    const s = Q.byId[id], keys = count[id] = new Set(); assert.ok(s, id);
    assert.match(s.standard, /^IN K\.(NS|CA|G|RF)\.\d+$/, id);
    for (let seed = 1; seed <= SEEDS; seed++) {
      const rnd = seededRandom(seed * 7919);
      for (let i = 0; i < PER_SEED; i++) {
        const q = s.make("K", rnd), at = `${id} seed ${seed} #${i} ${q.key}`, A = q.answers, right = A.filter((a) => a.correct), r = right[0];
        keys.add(q.key);
        assert.equal(right.length, 1, at); assert.equal(A.length, 3, at);
        for (const k of ["text", "say", "html"]) assert.equal(new Set(A.map((a) => a[k])).size, 3, `${at}: three different ${k}`);
        assert.ok(q.pics && q.title && q.speak && q.explain, at);
        assert.ok(A.every((a) => /<svg/.test(a.html)), at + ": a picture on every choice");
        const all = [q.title, q.speak, q.body, q.explain, ...A.map((a) => a.html + a.say)].join(" ");
        assert.doesNotMatch(all, /NaN|undefined|null|\[object/, at);
        assert.doesNotMatch(plain([q.title, q.body, ...A.map((a) => a.html)].join(" ")), /\bgrade\b|\blevel\b|kinder|K\.(NS|CA|G|RF)/i, at);
        if (s.subject === "math" && r.value != null) for (const a of A) { assert.equal(String(a.value), a.text, at); assert.ok(a.value >= 0 && a.value <= 20, at); }
        // the drawing really holds as many things as the choice says
        const drawn = (h) => (h.match(/<g stroke/g) || []).length;
        if (/^(find|more|fewer)/.test(q.key)) for (const a of A) assert.equal(drawn(a.html), a.value, at);
        if (q.key.startsWith("count")) assert.equal(drawn(q.body), r.value, at);
        if (q.than) { assert.equal(drawn(q.body), q.than, at); for (const a of A) assert.equal(q.more ? a.value > q.than : a.value < q.than, !!a.correct, at); }
        if (q.sum) { assert.equal(q.sum[0] + q.sum[1], r.value, at); for (const v of [q.sum[0], ...A.map((a) => a.value)]) assert.ok(v >= 0 && v <= 5, at); assert.equal(drawn(q.body), q.sum[0] + Math.max(0, q.sum[1]), at); }
        if (q.key.startsWith("next")) assert.equal(+plain(q.body).trim().split(/\s+/).pop() + 1, r.value, at);
        if (id === "m0_shapes") {
          const t = A.map((a) => a.text); assert.ok(!(t.includes("square") && t.includes("rectangle")), at + ": a square is a rectangle");
          if (q.key.startsWith("sides")) assert.equal(A.filter((a) => I.SHAPES[a.text].corners === I.SHAPES[r.text].corners).length, 1, at);
        }
        if (id === "e0_letters") for (const a of A) for (const b of A) if (a !== b) assert.ok(!I.lookAlike(a.text, b.text) && !I.sameIn(I.NAME_ALIKE, a.text.toLowerCase(), b.text.toLowerCase()), `${at}: ${a.text} ${b.text}`);
        if (id === "e0_first" || q.key.startsWith("pic")) {
          const first = (w) => Object.keys(I.WORDS).find((k) => I.WORDS[k].includes(w));
          for (const a of A) if (!a.correct) assert.ok(first(a.text) !== q.sound && !I.sameIn(I.SOUNDS_ALIKE, first(a.text), q.sound), `${at}: ${a.text}`);
          assert.equal(first(r.text), q.sound, at);
          if (q.like) { assert.equal(first(q.like), q.sound, at); assert.ok(!A.some((a) => a.text === q.like), at); }
        }
        if (id === "e0_sounds") assert.ok(q.parts.some((p) => p.clip === q.clip) && !new RegExp(`\\b${q.sound}\\b`, "i").test(q.speak + q.title + q.parts.filter((p) => typeof p === "string").join(" ")), at);
        else assert.ok(!(q.parts || []).some((p) => p.clip), at);
        // the card's title must not show the answer to a child who only matches shapes
        if (q.speakChoices === false) assert.ok(!q.title.split(/\W+/).includes(r.text), at);
      }
    }
  }
  console.log("different questions:", Object.entries(count).map(([k, v]) => `${k} ${v.size}`).join(", "));
  assert.equal(count.e0_letters.size, 78); assert.equal(count.m0_number.size, 21); assert.equal(count.m0_add.size, 10); assert.equal(count.m0_sub.size, 15);
});

test("the same seed gives the same questions", () => {
  const run = () => { const { SD } = load(), rnd = seededRandom(5); return SD.Q.PIC_SKILLS.filter((id) => id !== "e0_sounds").map((id) => { const q = SD.Q.byId[id].make("K", rnd); return q.key + q.answers.map((a) => a.text); }); };
  assert.equal(String(run()), String(run()));
});

test("the word list: every word has a picture, no blends, and no word twice", () => {
  const { SD } = load(), I = SD.PicItems, words = Object.values(I.WORDS).flat();
  assert.equal(new Set(words).size, words.length);
  for (const w of words.concat(Object.keys(I.THINGS))) assert.ok(SD.PicArt.names.includes(w), w);
  for (const [s, list] of Object.entries(I.WORDS)) for (const w of list) {
    assert.ok(s === "k" ? /^[ck]/.test(w) : w[0] === s, w); assert.doesNotMatch(w, /^(sh|ch|th|wh|ph|kn|wr|[^aeiou][lr]|s[^aeiou]|x|q)/, w);
  }
});

test("a child at K gets only K questions there; the two subjects are set apart; nobody else ever gets one", () => {
  const { SD, as } = load(), Q = SD.Q, pic = (q) => Q.PIC_SKILLS.includes(q.skill);
  as({}, { math: "K", ela: "K" });
  for (let i = 0; i < 300; i++) { const q = Q.next({}); assert.ok(pic(q) && q.grade === "K", q.skill); assert.notEqual(q.skill, "e0_sounds", "no clips yet"); }
  assert.equal(Q.next({ inWorld: true }), null, "never in the game's own world");
  for (let i = 0; i < 50; i++) assert.ok(pic(Q.next({ grade: 2 })), "a game that asks for the looks-like grade");
  as({ grade: 2 }, { math: "K", ela: 2 });
  const seen = { math: 0, ela: 0 };
  for (let i = 0; i < 400; i++) {       // as ctx.nextQuestion does
    const q = Q.next({ inWorld: true }) || Q.next({ inWorld: false }); seen[q.subject]++;
    assert.equal(pic(q), q.subject === "math"); assert.equal(q.grade, q.subject === "math" ? "K" : 2); if (q.subject === "ela") assert.ok(Q.byId[q.skill].grades.includes(2));
  }
  assert.ok(seen.math > 100 && seen.ela > 100, JSON.stringify(seen));
  as({ grade: 1, subject: "math" }, { ela: "K" });
  for (let i = 0; i < 100; i++) { const q = Q.next({}); assert.ok(!pic(q) && q.subject === "math"); }
  for (let grade = 1; grade <= 5; grade++) { as({ grade }); for (let i = 0; i < 100; i++) assert.ok(!pic(Q.next({}))); }
});

test("the teacher's switches hold at K, and grade 1 questions never fill a gap", () => {
  const { SD, as } = load(), Q = SD.Q; as({}, { math: "K", ela: "K" });
  const off = (ids) => { SD.save.settings.skills = Object.fromEntries(ids.map((id) => [id, false])); };
  off(Q.PIC_SKILLS.filter((id) => id !== "m0_add")); for (let i = 0; i < 30; i++) assert.equal(Q.next({}).skill, "m0_add");
  off(Q.PIC_SKILLS); assert.equal(Q.next({}), null);
});

test("letter sounds are asked only while a recorded sound can be played", () => {
  const { SD, as } = load(), Q = SD.Q; as({ subject: "ela" }, { ela: "K" });
  const drawn = () => { const n = {}; for (let i = 0; i < 200; i++) { const q = Q.next({}); n[q.skill] = (n[q.skill] || 0) + 1; } return n; };
  assert.equal(drawn().e0_sounds, undefined);
  withClips(SD, ["A13", "A19"]); assert.ok(drawn().e0_sounds > 30);
  withClips(SD, ["B2", "D4"]); assert.equal(drawn().e0_sounds, undefined, "letter names and words are not sounds");
  withClips(SD, []); assert.equal(drawn().e0_sounds, undefined);
});

test("a child who plays by sound only gets questions that can be answered by ear", () => {
  const { SD, as } = load(), Q = SD.Q; as({}, { math: "K", ela: "K" });
  for (let i = 0; i < 150; i++) { const q = Q.next({ audioSafe: true }); assert.ok(!q.needsEyes, q.skill); }
});

test("speech: always more than the title, choices named one by one, the recorded sound in its place", () => {
  const { SD, as } = load(), Q = SD.Q; as({}, { math: "K", ela: "K" }); withClips(SD, ALL_CLIPS); SD.save.settings.readChoices = false;
  for (const id of Q.PIC_SKILLS) for (let i = 0; i < 40; i++) {
    const q = Q.fromSkill(id), parts = Q.speechParts(q, true);
    assert.ok(parts.some((p) => typeof p === "string" && p.length > 5), id);
    assert.equal(Object.keys(parts.choiceAt).length, q.speakChoices === false ? 0 : 3, id);
    if (id === "e0_sounds") assert.equal(parts.filter((p) => p.clip).length, 2);
  }
});

test("the save keeps a code, not the level, and drops anything else", () => {
  const { SD, as, storage } = load(), S = SD.save, Q = SD.Q; S.load(); as({ grade: 2 }, { math: "K", ela: 3 }); S.persist(); S.flush();
  const p = JSON.parse(storage.getItem("snowDay.v1")).players.at(-1);
  assert.deepEqual(p.qs, { math: Q.code("math", "K"), ela: Q.code("ela", 3) }); assert.match(p.qs.math, /^[0-9a-f]{8}$/);
  assert.equal(p.grade, 2, "the looks-like grade stays");
  S.player = S.normPlayer(p); assert.equal(Q.level("math"), "K"); assert.equal(Q.level("ela"), 3);
  assert.equal(S.normPlayer({ qs: { math: "K", ela: 7 } }).qs, undefined); assert.equal(S.normPlayer({}).qs, undefined);
  assert.equal(Q.code("m4_mult", 4), "ab011015", "the same code as the server's");
});

test("nothing about it is loaded with the page, and no file name gives it away", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  for (const f of PICS) { assert.ok(fs.existsSync(path.join(ROOT, f))); assert.ok(!html.includes(path.basename(f)), f); }
  const { SD } = loadGame(); assert.equal(SD.PicArt, undefined); assert.equal(SD.Q.realSkills().length, 80);
  SD.save.player = SD.save.normPlayer({ name: "Ada", grade: 1 }); SD.Q.setLevels({ math: "K" });
  const q = SD.Q.next({ subject: "math" }); assert.ok(q.pending, "a place holder until the files are there"); assert.equal(SD.Q.next({ subject: "math", inWorld: true }), null);
});

test("the list of recorded sounds holds only approved clips that exist", () => {
  const dir = path.join(ROOT, "assets/audio/phonemes"), { clips } = JSON.parse(fs.readFileSync(path.join(dir, "index.json"), "utf8"));
  for (const [code, x] of Object.entries(clips)) {
    assert.match(code, /^(A([1-9]|1\d|2[0-6])|B([1-9]|1\d|2[0-6])|C([1-9]|1\d|2[0-2])|D([1-9]|1\d|2[0-6]))$/);
    assert.equal(x.status, "approved", code); assert.ok(fs.existsSync(path.join(dir, x.file)), x.file);
  }
});

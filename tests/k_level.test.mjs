/* The question level "K": spoken questions with picture answers, for children who cannot read yet (js/skills/pictures.js).
   What a child sees and hears in the real page: tools/test_k_level.py. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { sheet } from "../tools/spoken_lines.mjs";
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
/* Which letters can spell each letter's sound, written down apart from the game's own list: cat/kite/queen, city, gem, gym,
   edge, one, rose, nose, box ... The game may leave out more, never less. */
const SPELL = { a: "a", b: "b", c: "ckqx", d: "d", e: "eay", f: "fv", g: "g", h: "hw", i: "iye", j: "jgd", k: "kcqx", l: "l", m: "m", n: "n", o: "oa", p: "p", q: "qkcw", r: "r", s: "scxz", t: "td", u: "uo", v: "vf", w: "wuoq", x: "xkcsz", y: "yiue", z: "zsx" };
const plain = (h) => String(h).replace(/<[^>]*>/g, " ");

test("every generator, many seeds: one right answer, three different choices, sound and pictures, nothing to read", () => {
  const { SD } = load(), Q = SD.Q, I = SD.PicItems; withClips(SD, ALL_CLIPS);
  const count = {}, lines = new Map(I.spoken().map((x) => [x.id, x.say]));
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
        if (q.sum) { assert.equal(q.sum[0] + q.sum[1], r.value, at); for (const v of [q.sum[0], ...A.map((a) => a.value)]) assert.ok(v >= 0 && v <= 7, at); assert.ok(q.sum[0] <= 5 && r.value <= 5, at); assert.equal(drawn(q.body), q.sum[0] + Math.max(0, q.sum[1]), at); }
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
        if (q.key.startsWith("let")) for (const a of A) if (!a.correct) assert.ok(!SPELL[r.text].includes(a.text) && !SPELL[a.text].includes(r.text), `${at}: ${a.text} can make the sound of ${r.text}`);
        if (id === "e0_sounds") assert.ok(q.parts.some((p) => p.clip === q.clip) && !new RegExp(`\\b${q.sound}\\b`, "i").test(q.speak + q.title), at);
        else assert.ok(!q.parts.some((p) => p.clip), at);
        for (const p of q.parts.concat(q.again, q.miss, q.slow, q.speakChoices === false ? [] : A)) if (!p.pause && !p.clip) assert.equal(lines.get(p.id), p.say, `${at}: "${p.say}" is not in the list of spoken lines`);
        // the card's title must not show the answer to a child who only matches shapes
        if (q.speakChoices === false) assert.ok(!q.title.split(/\W+/).includes(r.text), at);
      }
    }
  }
  console.log("different questions:", Object.entries(count).map(([k, v]) => `${k} ${v.size}`).join(", "));
  assert.equal(count.e0_letters.size, 78); assert.equal(count.m0_count.size, 30); assert.equal(count.m0_number.size, 21); assert.equal(count.m0_add.size, 10); assert.equal(count.m0_sub.size, 15);
});

test("the right answer stands first, in the middle and last equally often, for every kind", () => {
  const { SD } = load(), Q = SD.Q; withClips(SD, ALL_CLIPS); const out = [];
  for (const id of Q.PIC_SKILLS) {
    const rnd = seededRandom(11), at = {}, N = 6000;
    for (let i = 0; i < N; i++) { const q = Q.byId[id].make("K", rnd), kind = id + (/^(count|find)/.exec(q.key) || [""])[0]; (at[kind] = at[kind] || [0, 0, 0])[q.answers.findIndex((a) => a.correct)]++; }
    for (const [kind, n] of Object.entries(at)) { const all = n[0] + n[1] + n[2]; out.push(kind + " " + n.map((x) => Math.round(100 * x / all)).join("/")); for (const x of n) assert.ok(x / all > 0.29 && x / all < 0.38, `${kind}: ${n}`); }
  }
  console.log("place of the right answer, %:", out.join(", "));
});

test("ELA at K: a sound question in every three cards, both subjects equally often, in any kind of game", () => {
  const names = [];
  for (const [math, clips] of [["K", 0], ["K", 1], [1, 0], [1, 1], [3, 0]]) for (const world of ["card", "world", "mixed"]) {
    const { SD, as } = load(), Q = SD.Q; withClips(SD, clips ? ALL_CLIPS : []); as({ grade: 1 }, { math, ela: "K" });
    let ela = 0, quiet = 0, most = 0; const N = 2000;
    for (let i = 0; i < N; i++) {
      const w = world === "world" || world === "mixed" && i % 3 === 0, q = (w && Q.next({ inWorld: true })) || Q.next({}); if (q.subject === "ela") ela++;
      quiet = /^e0_(first|sounds)$/.test(q.skill) ? 0 : quiet + 1; most = Math.max(most, quiet); Q.record(q, i % 5 > 0, 6000);
    }
    const at = `math ${math}, clips ${clips}, ${world}`; assert.ok(most <= 2, `${at}: ${most} cards without a sound`); assert.ok(ela / N > 0.45 && ela / N < 0.55, `${at}: ELA ${ela / N}`); names.push(Math.round(100 * ela / N));
  }
  console.log("ELA share, %:", names.join(" "));
});

test("nobody without K has the mix changed: the picker keeps no count of subjects for them", () => {
  const { SD, as } = load(); as({ grade: 1 }); const n = { math: 0, ela: 0 };
  const share = SD.Q.pool({}).filter((s) => s.subject === "math").length / SD.Q.pool({}).length;
  for (let i = 0; i < 3000; i++) n[SD.Q.next({}).subject]++; assert.ok(Math.abs(n.math / 3000 - share) < 0.04, JSON.stringify(n) + share);
});

test("counting: the numbers are not read out while the child counts", () => {
  const { SD, as } = load(), Q = SD.Q; as({}, { math: "K" }); let q; do q = Q.fromSkill("m0_count"); while (!q.key.startsWith("count"));
  assert.equal(Q.speechParts(q, true).length, 1); assert.notEqual(q.speakChoices, false, "the small speakers stay");
});

test("no picture for short e", () => { const { SD } = load(); assert.ok(!SD.PicItems.WORDS.e && !SD.PicArt.names.includes("egg")); });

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

test("spoken lines: one id each, the sheet to record from is up to date, no letter sound on it", () => {
  const { SD } = load(), all = SD.PicItems.spoken();
  assert.equal(new Set(all.map((x) => x.id)).size, all.length);
  assert.ok(all.every((x) => x.say && !/^A\d/.test(x.id)));
  assert.equal(fs.readFileSync(path.join(ROOT, "content/items/k/spoken-lines.md"), "utf8"), sheet(), "run: node tools/spoken_lines.mjs");
});

test("recordings take over by the line's id, but never half a question", () => {
  const { SD, as } = load(), Q = SD.Q; as({}, { math: "K", ela: "K" });
  const q = Q.fromSkill("m0_add"), ids = q.parts.concat(q.answers, q.again, q.miss, q.slow).filter((x) => x.id).map((x) => x.id), said = () => Q.speechParts(q, true).filter((p) => !p.pause);
  assert.ok(said().every((p) => typeof p === "string"));
  SD.Clips.playable = (id) => id !== ids[0] && ids.includes(id); assert.ok(said().every((p) => typeof p === "string"), "one is missing: the computer says all of it");
  SD.Clips.playable = (id) => ids.includes(id); assert.ok(said().every((p) => p.clip && p.say));
});

/* A child who misses two sounds, whatever the question. Returns how often each spot was asked, over n questions. */
function pupil(SD, n, misses, seen) {
  const Q = SD.Q, by = {}; let last = "", row = 0, longest = 0;
  for (let i = 0; i < n; i++) {
    const q = Q.next({ inWorld: true }) || Q.next({}), wrong = misses.includes(q.spot);
    assert.notEqual(q.skill + q.key, last, "the same question twice in a row"); last = q.skill + q.key;
    by[q.spot] = (by[q.spot] || 0) + 1; row = wrong ? row + 1 : 0; longest = Math.max(longest, row); if (seen) seen(q);
    Q.record(q, !wrong, 6000);
  }
  return { by, longest, share: misses.reduce((a, k) => a + (by[k] || 0), 0) / n };
}
for (const [name, clips] of [["with recorded sounds", ALL_CLIPS], ["with whole words only", []]]) test(`a child who always misses /m/ and /t/ meets them more often, until they are right (${name})`, () => {
  const { SD, as } = load(), S = SD.save, M = 12, T = 19; withClips(SD, clips); as({ subject: "ela" }, { ela: "K" });
  const before = pupil(SD, 400, []), usual = ((before.by[M] || 0) + (before.by[T] || 0)) / 400;
  assert.equal(Object.values(S.player.practice.at).filter((a) => a[2]).length, 0, "nothing to practise when all is right");
  const missing = pupil(SD, 400, [M, T]), at = S.player.practice.at;
  assert.ok(missing.share > 2 * usual && missing.share > 0.25, `${missing.share} against ${usual}`);
  assert.ok(missing.share <= 0.45, "never mostly failing: " + missing.share); assert.ok(missing.longest <= 3, "misses in a row: " + missing.longest);
  assert.ok(at[M][2] === 3 && at[T][2] === 3 && at[M][1] > 30);
  // from now on the child knows them: three right answers each, and they are ordinary again
  let n = 0; while ((S.player.practice.at[M][2] || S.player.practice.at[T][2]) && n < 100) { pupil(SD, 1, []); n++; }
  assert.ok(n >= 6 && n <= 40, "took " + n);
  const after = pupil(SD, 400, []); const share = ((after.by[M] || 0) + (after.by[T] || 0)) / 400;
  assert.ok(share < usual * 1.6 + 0.02, `${share} against ${usual}`);
  console.log(`${name}: /m/ and /t/ are ${(usual * 100).toFixed(0)}% of questions, ${(missing.share * 100).toFixed(0)}% while missed, ${(share * 100).toFixed(0)}% after ${n} more questions`);
});

test("with math as well, practice leaves math its share", () => {
  const { SD, as } = load(); as({}, { math: "K", ela: "K" }); let math = 0;
  pupil(SD, 400, [12, 19], (q) => { if (q.subject === "math") math++; }); assert.ok(math > 160, String(math));
});

test("the practice record: numbers only, small, and still there after a reload", () => {
  const g = load(), { SD } = g, S = SD.save; S.load(); g.as({}, { ela: "K" }); pupil(SD, 300, [3]); S.flush();
  const text = g.storage.getItem("snowDay.v1"), p = JSON.parse(text).players.at(-1), rec = JSON.stringify(p.practice);
  assert.match(rec, /^\{"n":\d+,"at":\{("\d+":\[\d+,\d+,\d+,\d+\],?)+\}\}$/); assert.ok(rec.length < 1300, String(rec.length));
  const b = loadGame({ files: pageScripts().concat(PICS), saved: text }); b.SD.save.load();
  assert.equal(JSON.stringify(b.SD.save.players.at(-1).practice), rec);
  assert.equal(S.normPlayer({ practice: { n: "x", at: { 60: [1, 1, 1, 1], 4: "text", a: [1] } } }).practice, undefined);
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
    assert.equal(Object.keys(parts.choiceAt).length, q.speakChoices === false || q.ownPace ? 0 : 3, id);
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
    assert.match(code, /^(A([1-9]|1\d|2[0-6])|B([1-9]|1\d|2[0-6])|C([1-9]|1\d|2[0-2])|D([1-9]|1\d|2[0-6])|(line|num|shape|word)-[a-z0-9]+)$/);
    assert.equal(x.status, "approved", code); assert.ok(fs.existsSync(path.join(dir, x.file)), x.file);
  }
});

/* M9 Track 5 tests: SVG bar/picture graphs (L-20, Q-18), DataGraph generator (L-20),
   and expanded winter reading passages across grades 1-5 (L-24). */
import test from "node:test";
import assert from "node:assert/strict";
import { loadGame } from "./lib/game.mjs";
import { tooEarly } from "./lib/slips.mjs";

const GRADE_LEAK = /\b(?:grade|level|standard)\b|\b[1-5](?:st|nd|rd|th)\s+grade\b|\bIN\s+[K1-5]\.(?:NS|CA|G|M|DA|RF|RC|W)\b|\b[K1-5]\.(?:NS|CA|G|M|DA|RF|RC|W)\.\d+/i;
const BAD_TEXT = /\b(?:NaN|undefined|null|Infinity)\b|\[object/;
const SPOKEN_SYM = /[×÷−<>¢]|&lt;|&gt;/;

function tagBalanced(html) {
  const s = String(html);
  const opens = (s.match(/</g) || []).length;
  const closes = (s.match(/>/g) || []).length;
  const svgOpen = (s.match(/<svg\b/g) || []).length;
  const svgClose = (s.match(/<\/svg>/g) || []).length;
  return opens === closes && svgOpen === svgClose;
}

function bare(s) {
  return String(s).replace(/<[^>]*>/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
    .replace(/(\d),(?=\d{3})/g, "$1").replace(/[“”"’'‘]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
}

function names(explain, answer) {
  const e = bare(explain), a = bare(answer);
  for (let i = e.indexOf(a); a && i >= 0; i = e.indexOf(a, i + 1)) {
    const before = e.slice(0, i), after = e.slice(i + a.length);
    if (!(/^[a-z0-9]/.test(a) && /([a-z0-9]|\d[.\/])$/.test(before)) &&
        !(/[a-z0-9]$/.test(a) && /^([a-z0-9]|[.\/]\d)/.test(after))) return true;
  }
  return false;
}

function assertCleanSvg(svg, label) {
  assert.match(svg, /^<svg\b[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"[^>]*>[\s\S]*<\/svg>$/, `${label}: valid root svg`);
  assert.match(svg, /role="img"/, `${label}: role=img`);
  assert.match(svg, /aria-label="[^"]+"/, `${label}: non-empty aria-label`);
  assert.match(svg, /<title>[\s\S]+<\/title>/, `${label}: title element`);
  assert.ok(tagBalanced(svg), `${label}: balanced tags`);
  assert.ok(!/<script\b/i.test(svg), `${label}: no script element`);
}

test("SD.Vis.barGraph renders accessible SVG with scaled axes and XSS safety", () => {
  const { SD } = loadGame({ seed: 42 });
  const svg = SD.Vis.barGraph(
    [{ label: "Cocoa", value: 8 }, { label: "Cider", value: 4 }, { label: "Milk", value: 10 }],
    { title: "Warm Drinks", unit: "cups", step: 2 }
  );
  assertCleanSvg(svg, "barGraph");
  assert.match(svg, /aria-label="Bar graph titled Warm Drinks\. Cocoa: 8 cups, Cider: 4 cups, Milk: 10 cups\."/);
  assert.match(svg, />Warm Drinks</);
  assert.match(svg, />Cocoa</);
  assert.match(svg, />10</);

  const hiddenVals = SD.Vis.barGraph(
    [{ label: "A", value: 15 }, { label: "B", value: 25 }],
    { title: "Scaled Chart", step: 5, showValues: false }
  );
  assertCleanSvg(hiddenVals, "barGraph hidden values");
  assert.match(hiddenVals, /aria-label="Bar graph titled Scaled Chart\. A: 15, B: 25\."/);

  const xss = SD.Vis.barGraph(
    [{ label: `<img src=x onerror="alert(1)">`, value: 3 }],
    { title: `Safe & "Clean" <Title>` }
  );
  assertCleanSvg(xss, "barGraph xss");
  assert.ok(!xss.includes("<img"), "label escaped");
  assert.ok(!xss.includes("<Title>"), "title escaped");
  assert.match(xss, /&lt;img/);
  assert.match(xss, /&amp;/);
});

test("SD.Vis.pictureGraph renders winter icons, scaled keys, half symbols, and unique clipPaths", () => {
  const { SD } = loadGame({ seed: 7 });
  for (const icon of SD.Vis.graphIcons) {
    const svg = SD.Vis.pictureGraph(
      [{ label: "North", value: 6, icon }, { label: "South", value: 10, icon }],
      { title: "Winter " + icon, scale: 2, unit: "items", icon }
    );
    assertCleanSvg(svg, `pictureGraph/${icon}`);
    assert.match(svg, /Key:/);
    assert.match(svg, /= 2 items/);
    assert.match(svg, /Key: each picture equals 2 items\./);
  }

  // Half-symbols get distinct clipPath ids across separate renders.
  const h1 = SD.Vis.pictureGraph([{ label: "Snowmen", value: 5 }], { title: "Half A", scale: 2, icon: "snowman" });
  const h2 = SD.Vis.pictureGraph([{ label: "Mittens", value: 7 }], { title: "Half B", scale: 2, icon: "mitten" });
  assertCleanSvg(h1, "half1");
  assertCleanSvg(h2, "half2");
  const id1 = /<clipPath id="([^"]+)"/.exec(h1)?.[1];
  const id2 = /<clipPath id="([^"]+)"/.exec(h2)?.[1];
  assert.ok(id1 && id2 && id1 !== id2, "clipPath ids are unique across renders");

  // Explicit emoji fallback + XSS safety
  const em = SD.Vis.pictureGraph([{ label: `<bad>`, value: 4, emoji: "⛄" }], { title: `T & S`, scale: 2 });
  assertCleanSvg(em, "pictureGraph emoji");
  assert.ok(!em.includes("<bad>"));
  assert.match(em, /⛄/);
});

test("SD.DataGraph produces 240+ valid, accessible, grade-scaled questions with zero grade leaks", () => {
  const { SD } = loadGame({ seed: 101 });
  assert.equal(SD.Q.realSkills().length, 85, "preserves 85 IN-2023 skills");
  assert.equal(typeof SD.DataGraph.make, "function");
  assert.equal(SD.Q.makeDataGraph, SD.DataGraph.make);

  const seenVisuals = new Set();
  const seenKinds = new Set();
  const seenScales3 = new Set();
  const seenScales45 = new Set();
  let total = 0;

  for (const g of ["K", 1, 2, 3, 4, 5]) {
    const gn = g === "K" ? 0 : g;
    for (let i = 0; i < 45; i++) {
      const q = SD.DataGraph.make(g);
      total++;
      const at = `DataGraph g=${g} #${i} (${q.kind}/${q.visual})`;
      assert.equal(q.subject, "math", at);
      assert.equal(q.group, "Data Analysis", at);
      assert.equal(q.inWorld, false, at);
      seenVisuals.add(q.visual);
      seenKinds.add(q.kind);

      if (q.visual === "pictureGraph") {
        if (gn <= 2) assert.equal(q.scale, 1, `${at}: K-2 pictograph scale is 1`);
        else if (gn === 3) { assert.ok([2, 5].includes(q.scale), `${at}: G3 pictograph scale 2 or 5`); seenScales3.add(q.scale); }
        else { assert.ok([2, 5, 10].includes(q.scale), `${at}: G4-5 pictograph scale 2/5/10`); seenScales45.add(q.scale); }
      }

      assertCleanSvg(q.body, at);
      assert.ok(q.alt && q.alt.length > 20, `${at}: alt summary`);
      assert.ok(q.speak.length > q.title.length, `${at}: speak includes data summary`);
      assert.ok(!SPOKEN_SYM.test([q.speak, q.explainSay].join(" ")), `${at}: no raw math symbols in speech`);
      assert.ok(!/\d+\/\d+/.test([q.speak, q.explainSay].join(" ")), `${at}: no raw fraction digits in speech`);

      const right = q.answers.filter((a) => a.correct);
      assert.equal(right.length, 1, `${at}: exactly 1 correct choice`);
      const key = right[0];
      const expectedChoices = gn <= 2 ? 3 : 4;
      assert.equal(q.answers.length, expectedChoices, `${at}: expected choice count`);
      const texts = q.answers.map((a) => String(a.text));
      assert.equal(new Set(texts).size, texts.length, `${at}: unique answer texts`);

      for (const a of q.answers) {
        assert.ok(String(a.text).trim().length > 0, `${at}: non-empty answer text`);
        if (/^[\d,]+$/.test(String(a.text))) {
          assert.equal(typeof a.value, "number", `${at}: numeric choice has value`);
          assert.equal(a.value, +String(a.text).replace(/,/g, ""), `${at}: value matches text`);
          assert.ok(a.value >= 0, `${at}: non-negative answer`);
        }
        if (a.why) {
          assert.ok(SD.Model.TAGS[a.why], `${at}: known error tag ${a.why}`);
          assert.equal(a.feedback, SD.Model.TAGS[a.why], `${at}: tag feedback matches`);
        }
      }

      assert.ok(names(q.explain, key.text), `${at}: explain names answer [${key.text}] in "${q.explain}"`);
      assert.ok(q.model && q.model.v === 1 && q.model.steps.length >= 1, `${at}: valid model`);
      assert.equal(q.model.answer, q.model.steps[q.model.steps.length - 1].result, `${at}: model answer matches last step`);

      // Zero grade/level leaks & no NaN/undefined.
      const textsAll = [q.title, q.speak, q.explain, q.explainSay, q.alt,
        ...q.model.steps.flatMap((s) => [s.say, s.ask]),
        ...q.answers.map((a) => a.text)];
      for (const t of textsAll) {
        assert.ok(!BAD_TEXT.test(String(t)), `${at}: no bad token in "${t}"`);
        assert.ok(!GRADE_LEAK.test(String(t)), `${at}: no grade leak in "${t}"`);
      }
      if (gn <= 2) {
        for (const t of [q.title, q.explain, q.speak, ...q.model.steps.map((s) => s.ask)]) {
          assert.equal(tooEarly(String(t), g), "", `${at}: age-appropriate math wording in "${t}"`);
        }
      }
    }
  }

  assert.ok(total >= 270);
  assert.deepEqual([...seenVisuals].sort(), ["barGraph", "pictureGraph"]);
  for (const k of ["most", "fewest", "total", "more_than", "fewer_than", "read_scaled", "compare_pair", "difference_extreme"]) {
    assert.ok(seenKinds.has(k), `kind ${k} generated`);
  }
  assert.ok(seenScales3.has(2) && seenScales3.has(5), "G3 uses ×2 and ×5 pictograph keys");
  assert.ok(seenScales45.has(2) && seenScales45.has(5), "G4-5 uses scaled pictograph keys");
});

test("Expanded winter ELA reading passages across grades 1-5 pass integrity and zero-leak checks", () => {
  const { SD } = loadGame({ seed: 2026 });
  const passageSkills = ["e2_keydetail", "e3_contextclues", "e3_causeeffect", "e3_mainidea", "e4_inference", "e5_evidence", "e5_theme"];
  let total = 0;
  let sawMultiSentenceKd = false;

  for (const id of passageSkills) {
    const sk = SD.Q.byId[id];
    assert.ok(sk, `skill ${id} exists`);
    for (const g of sk.grades) {
      for (let i = 0; i < 40; i++) {
        const q = sk.make(g);
        total++;
        const at = `${id} g=${g} #${i}`;
        assert.ok(q.title && q.title.trim(), `${at}: title`);
        assert.ok(q.speak && q.speak.trim(), `${at}: speak`);
        assert.ok(q.explain && q.explain.trim(), `${at}: explain`);
        assert.ok(q.body && tagBalanced(q.body), `${at}: balanced body html`);
        if (id === "e2_keydetail" && /lanterns|sparrow|maple|toboggan|cinnamon|cranberries|snowy owl|pine branch/i.test(q.body)) {
          sawMultiSentenceKd = true;
        }
        const right = q.answers.filter((a) => a.correct);
        assert.equal(right.length, 1, `${at}: one correct answer`);
        const key = right[0];
        if (g <= 2) assert.ok(q.answers.length >= 2 && q.answers.length <= 3, `${at}: G1-2 choice count ${q.answers.length}`);
        else assert.ok(q.answers.length >= 3 && q.answers.length <= 4, `${at}: G3-5 choice count ${q.answers.length}`);
        const texts = q.answers.map((a) => String(a.text));
        assert.equal(new Set(texts).size, texts.length, `${at}: unique choices`);
        assert.ok(names(q.explain, key.text), `${at}: explain names [${key.text}] in "${q.explain}"`);
        for (const t of [q.title, q.speak, q.body, q.explain, ...texts]) {
          const clean = String(t).replace(/<[^>]*>/g, " ");
          assert.ok(!BAD_TEXT.test(clean), `${at}: bad token in "${clean}"`);
          assert.ok(!GRADE_LEAK.test(clean), `${at}: grade leak in "${clean}"`);
        }
        assert.ok(!SPOKEN_SYM.test(q.speak), `${at}: no raw math symbols in speech`);
      }
    }
  }
  assert.ok(total >= 400, "checked 400+ live passage questions");
  assert.ok(sawMultiSentenceKd, "e2_keydetail serves expanded multi-sentence winter stories");

  // SD.WinterPassages covers grades 1-5 with all 4 comprehension question types.
  for (let g = 1; g <= 5; g++) {
    const list = SD.WinterPassages.all[g];
    assert.ok(Array.isArray(list) && list.length >= 2, `grade ${g} has >=2 winter passages`);
    for (const p of list) {
      const types = new Set(p.qs.map((x) => x.skill));
      for (const req of ["key_detail", "main_idea", "inference", "vocab"]) {
        assert.ok(types.has(req), `${p.id} includes ${req}`);
      }
      for (const qspec of p.qs) {
        const q = SD.WinterPassages.make(g, { id: p.id, skill: qspec.skill });
        const right = q.answers.filter((a) => a.correct);
        assert.equal(right.length, 1, `${p.id}/${qspec.skill}: 1 correct`);
        assert.equal(q.answers.length, g <= 2 ? 3 : 4, `${p.id}/${qspec.skill}: choice count`);
        assert.ok(names(q.explain, right[0].text), `${p.id}/${qspec.skill}: explain contains answer`);
        for (const t of [q.title, q.speak, q.body, q.explain, ...q.answers.map((a) => a.text)]) {
          const clean = String(t).replace(/<[^>]*>/g, " ");
          assert.ok(!BAD_TEXT.test(clean), `${p.id}/${qspec.skill}: no bad token`);
          assert.ok(!GRADE_LEAK.test(clean), `${p.id}/${qspec.skill}: no grade leak`);
        }
      }
    }
  }
});

/* Snow Day skills: the word problems' kit (package L-19). Fetched with the story files word_one.js to word_five.js by
   SD.Q.loadWords(), never with the page. js/skills/math.js registers the skills m1_words to m5_words, which call SD.Words.make.

   A story:  T(id, kind, nums, story, ask, steps, extra, o)
     kind    "join" (join and separate) | "parts" (part, part, whole) | "compare" | "groups" (equal groups and rows) | "measure" (measurement, money, time)
     nums    { a: "2-5 3-7 4-10", b: ..., c: (v) => v.a + v.b, ok: (v) => true }
             one range per size 1 to 4 (the last one repeats). "10-90/5" = steps of 5, "125-475/25c" = $1.25 to $4.75, "12-48t" = 1.2 to 4.8.
             A function works a number out from the ones before it. ok refuses a set that would not make sense.
     story   sentences parted by "|". {a} = a number, ${a} = dollars, {a}¢ = cents, {A} {B} = two names
     steps   [op, x, y, what this step finds]: x and y are numbers' letters, 1 = the result of the first step, "60!" = a known fact.
             One step or two: exactly as many as the story really needs. ["×", x, y] is x groups of y.
             ["÷R", x, y] divides with a remainder; then "up" (one more group for the rest), "full" (only whole groups) or "left" (what is left).
     extra   [where, sentence with {x}, range]: a number nobody needs. Only at size 4.
     o       { wrong: (v) => [[value, tag]] } mistakes that only this story invites; { most: (v) => n } the most the answer could be in this
             story's world (what there was, what was paid): no choice goes over it; { counts: true } the answer of a ÷ counts groups
             { says: { a: "how many cups there are at first" }, asks: "how many are left" } what each number is in the story, for a child who
             copied it: "16 is how many cups there are at first. The question asks how many are left." Without says such a number is no choice.
             { one: ["sled", "kid", "on each sled"] } a group, a thing in it and where: "That is one sled too few." { skip: "You left out December." }
             what to say when the first step was left out, { plus: "You added. ..." } when two numbers were added, where the story has better words
   The question stands above the story, so it must make sense before the story is read: no "they", "that", "it" in it.
   Sizes 1 to 3 are small, middle and full-size numbers for the grade; size 4 is size 3 with the extra number.

   Everything else is made from the steps, so it cannot disagree with the story: the solution model, where in the story each of its
   numbers stands (quantity.at), the explanation, and the wrong answers. Those are what a known mistake gives with these numbers.
   tests/check_words.mjs works every story out again by itself. */
(function (SD) {
  "use strict";
  if (SD.Words || !SD.Model || !SD.U) return;
  const U = SD.U, M = SD.Model, R = U.randi, BLANK = M.BLANK, GRADES = [1, 2, 3, 4, 5];
  const books = { 1: [], 2: [], 3: [], 4: [], 5: [] }, bags = {};
  const LIMIT = { 1: 20, 2: 100, 3: 1000, 4: 10000, 5: 100000 };       // no number, and no result, is bigger
  // Names a new reader can sound out come first and are the only ones in book 1; book 2 has the short ones as well.
  const NAMES = ["Ben", "Cam", "Dev", "Finn", "Jin", "Kim", "Lin", "Max", "Meg", "Nell", "Raj", "Sam", "Sol", "Tess", "Vik", "Ana", "Eli", "Gia", "Ida", "Leo", "Mia", "Nia", "Omar", "Rosa", "Zoe",
    "Amara", "Bruno", "Carmen", "Diego", "Elena", "Farid", "Greta", "Hana", "Isaac", "Jada", "Kofi", "Lucia", "Mateo", "Nadia", "Oscar", "Priya", "Quinn", "Ravi", "Sofia", "Theo", "Uma", "Victor", "Wren", "Yusuf"], KNOWN = { 1: 15, 2: 25 };

  /* ---------- numbers: whole, or a decimal as a string ("3.75"), as in model.js ---------- */
  const dec = (x) => M.dec(Math.round(x * 1000) / 1000);
  const calc = (op, x, y) => dec(op === "+" ? +x + +y : op === "−" ? x - y : op === "×" ? x * y : x / y);
  const whole = (v) => typeof v === "number", tidy = (v) => +v > 0 && Math.abs(v * 100 - Math.round(v * 100)) < 1e-6;
  /** How a value is written: unit "$", "¢" or "". */
  const show = (v, unit) => (unit === "$" ? "$" + (whole(v) ? M.show(v) : (+v).toFixed(2)) : M.show(v) + (unit || ""));
  function spin(range, size) {
    const list = range.split(" "), m = /^(\d+)-(\d+)(?:\/(\d+))?([ct]?)$/.exec(list[Math.min(size, list.length) - 1]), by = +(m[3] || 1);
    return dec(R(Math.ceil(m[1] / by), Math.floor(m[2] / by)) * by / ({ c: 100, t: 10 }[m[4]] || 1));
  }

  /* ---------- wrong answers: what a known mistake gives ---------- */
  /** Adding or subtracting in columns without a carry or a trade. */
  function careless(op, x, y) {
    let a = Math.round(x * 100), b = Math.round(y * 100), r = 0;
    for (let p = 1; a > 0 || b > 0; p *= 10) { const i = a % 10, j = b % 10; r += (op === "+" ? (i + j) % 10 : Math.abs(i - j)) * p; a = Math.floor(a / 10); b = Math.floor(b / 10); }
    return r / 100;
  }
  const isSum = (op) => op === "+" || op === "−", other = { "+": "−", "−": "+" };
  /** "That is one sled too few." one = what a group is, in the story's own words: [group, thing, where the things are]. */
  const few = (d, word) => (word === "dollar" ? (d < 0 ? "little" : "much") : d < 0 ? "few" : "many");
  const groupOff = (t, d) => `That is one ${t.one[0]} too ${few(d, t.one[0])}.`, sizeOff = (t, d) => `That is one ${t.one[1]} too ${few(d, t.one[1])} ${t.one[2]}.`;
  /** [value, tag, what the child is told if the tag's own line would not fit] of every mistake that these numbers allow. What the child is told about each must be true for this very item. */
  function mistakes(t, v, r, g) {
    const out = [], put = (x, tag, say) => out.push([x, tag, say]), val = (k, first) => (k === 1 ? first : v[k] !== undefined ? v[k] : parseInt(k, 10)), end = r[r.length - 1];
    const [p, q] = t.steps, x = val(p[1]), y = val(p[2]), r1 = r[0], fact = [p[1], p[2]].some((k) => /!$/.test(k)), told = Object.keys(v).filter((k) => t.told.includes(k)).map((k) => +v[k]);
    if (p[0] === "÷R") {                                       // sharing with something left over
      const { q: n, r: left } = r1;
      put(left, "gave-the-remainder"); put(x - y, "subtracted-not-divided");
      if (q[0] === "up") put(n, "left-some-out"); if (q[0] === "full") put(n + 1, "counted-part-group"); if (q[0] === "left") put(n, "gave-the-groups");
      put(+end + 1, "off-by-one"); put(end - 1, "off-by-one");
    } else if (!q) {
      if (p[0] === "+") put(Math.abs(x - y), "subtracted");
      if (p[0] === "−") put(+x + +y, t.most ? "added" : "put-together");
      if (p[0] === "×") { put(+x + +y, "added-factors", t.plus); [-1, 1].forEach((d) => { put(+r1 + d * y, "one-group-off", groupOff(t, d)); put(+r1 + d * x, "group-size-off", sizeOff(t, d)); }); }       // x groups of y
      if (p[0] === "÷") { put(x - y, "subtracted-not-divided"); if (t.counts) [-1, 1].forEach((d) => put(+r1 + d, "one-group-off", groupOff(t, d))); if (x * y <= 40 * r1) put(x * y, "multiplied"); }
      const c = isSum(p[0]) && g > 1 ? careless(p[0], x, y) : 0;          // grade 1 has no columns yet
      if (c && (p[0] === "−" || c >= Math.max(x, y))) put(c, p[0] === "+" ? "no-regroup" : "flipped-digits");
    } else {
      put(r1, "stopped-early");
      const last = (a) => calc(q[0], val(q[1], a), val(q[2], a)), z = q[1] === 1 ? val(q[2]) : val(q[1]), twice = q.includes(p[1]) || q.includes(p[2]);
      if (isSum(q[0])) put(Math.abs(calc(other[q[0]], val(q[1], r1), val(q[2], r1))), q[0] === "+" ? "subtracted-at-end" : "added-at-end");
      else if (q[0] === "×") put(+r1 + +z, "added-factors"); else put(r1 - z, "subtracted-not-divided");
      if (!fact) (p[0] === "+" || p[0] === "×" ? [x, y] : [x]).forEach((a) => put(last(a), "skipped-first-step", t.skip));      // "− y" or "÷ y" alone is no start
      if (isSum(p[0])) put(last(Math.abs(calc(other[p[0]], x, y))), "wrong-first-step"); else if (p[0] === "×" && !fact) put(last(+x + +y), "added-factors");
      if (isSum(p[0]) !== isSum(q[0]) && q[1] === 1 && !twice) put(calc(p[0], x, calc(q[0], y, z)), "wrong-order");      // the other step first
      if (t.steps.some((s) => s[0] !== "+") || twice) put(told.reduce((a, b) => a + b, 0), "added-all");               // each number of the story once, the extra one too
    }
    if (v.x !== undefined) { put(+end + +v.x, "extra-number"); put(end - v.x, "extra-number"); }
    // a value that stands in the story is no sign of the mistake that would also give it: it was most likely copied. Either the child is
    // told what it is in the story (t.says), or it is no choice
    const seen = out.concat((t.wrong ? t.wrong(v, end) : []).map(([a, tag, say]) => [a, tag, say || (tag === "one-group-off" ? groupOff(t, a - end) : undefined)]))
      .filter(([a, tag], i, all) => !told.some((n) => Math.abs(n - a) < 1e-9) && !(tag === "off-by-one" && all.some((c) => c[1] !== tag && Math.abs(c[0] - a) < 1e-9)));
    if (t.says) t.told.forEach((k) => seen.push([+v[k], "story-number", { is: t.says[k], asks: t.asks }]));
    // nothing that cannot be: more left than there was, more change than was paid
    const most = t.most ? t.most(v) : Infinity;
    return seen.filter(([a]) => +a <= +most + 1e-9);
  }
  function choices(right, unit, cands, n, must, most, told) {
    const seen = [+right], out = [], fits = (x) => tidy(x) && !seen.some((y) => Math.abs(y - x) < 1e-9) && (Number.isInteger(+x) || !whole(right) || unit === "$");
    // these two only once: 13 less and 13 more would point at the answer between them, and it must not be the only number that is new
    const ONCE = ["extra-number", "story-number"];
    const take = ([x, tag, say]) => { if (out.length < n - 1 && fits(x) && !(ONCE.includes(tag) && out.some((c) => c[1] === tag))) { seen.push(+x); out.push([dec(+x), tag, false, say]); } };
    // the mistakes that must be among the choices come first, then a mix of the others
    must.forEach((t) => { const c = U.shuffle(cands.slice()).find((z) => z[1] === t && fits(z[0])); if (c) take(c); });
    U.shuffle(cands.filter((c) => c[1])).forEach(take); const known = out.length;
    const e = +right, step = whole(right) ? 1 : 0.1;
    // numbers nearby. Not one of the story, and "so close" only for what no other mistake gives
    const near = (x) => !told.some((n) => Math.abs(n - x) < 1e-9) && !cands.some((c) => c[1] !== "off-by-one" && Math.abs(c[0] - x) < 1e-9), side = R(0, 1) * 2 - 1;
    const slips = whole(right) ? U.shuffle([[e + step, step === 1 ? "off-by-one" : null], [e - step, step === 1 ? "off-by-one" : null]].concat(e >= 40 ? [[e + 10], [e - 10]] : [], e >= 400 ? [[e + 100], [e - 100]] : [])) : [[e + side * step], [e - side]];      // of a decimal only one is ten cents away, or the answer would stand between them
    if (whole(right)) slips.push([e + 2], [e - 2]);                // the last resort, where one more and one less are taken
    slips.filter((c) => +c[0] <= most + 1e-9 && near(c[0])).forEach(take);
    return { known, list: U.shuffle(out.concat([[right, "", true]])).map(([x, tag, ok, say]) => Object.assign({ text: show(x, unit), value: +x }, ok ? { correct: true } : tag ? Object.assign({ why: tag }, say ? { feedback: say } : {}) : { feedback: M.PLAIN })) };
  }

  /* ---------- one question ---------- */
  /** The mistake that a story with a remainder is about: it is always among the choices. */
  const KEEN = { up: "left-some-out", full: "counted-part-group", left: "gave-the-groups" };
  /** Two names that cannot be mixed up: another first sound (Cam, Kim, Quinn; Gia, Jin), another ending (Kim, Jin). */
  const ending = (s) => s.toLowerCase().replace(/(.)\1/g, "$1").replace(/y/g, "i").replace(/m$/, "n").slice(-2), start = (s) => (/^[CKQ]/.test(s) ? "K" : /^(J|Gi)/.test(s) ? "J" : s[0]);
  function twoNames(g) {
    const [A, ...more] = U.shuffle(NAMES.slice(0, KNOWN[g] || NAMES.length));
    return [A, more.find((B) => start(B) !== start(A) && ending(B) !== ending(A))];
  }
  function build(t, g, size) {
    const n = g <= 2 ? 3 : 4, two = t.steps.length === 2, rest = t.steps[0][0] === "÷R";
    let v, good = false, pack = null, r = [];
    const unitOf = {}; (t.story + "|" + (t.extra ? t.extra[1] : "")).replace(/(\$?)\{([a-z])\}(¢?)/g, (m, d, k, c) => { unitOf[k] = d || c; });
    t.told = Object.keys(unitOf).filter((k) => k !== "x" || size === 4);
    for (let tries = 0; tries < 5000 && !good; tries++) {
      v = {}; Object.keys(t.nums).forEach((k) => { if (k !== "ok") v[k] = typeof t.nums[k] === "function" ? t.nums[k](v) : spin(t.nums[k], size); });
      if (size === 4) v.x = spin(t.extra[2], 1);
      const told = Object.keys(unitOf).filter((k) => v[k] !== undefined).map((k) => +v[k]); r = [];
      t.steps.forEach(([op, a, b]) => { const at = (k) => (k === 1 ? r[0] : v[k] !== undefined ? v[k] : parseInt(k, 10)); r.push(op === "÷R" ? { q: Math.floor(at(a) / at(b)), r: at(a) % at(b) } : op === "up" ? r[0].q + 1 : op === "full" ? r[0].q : op === "left" ? r[0].r : calc(op, at(a), at(b))); });
      const end = r[r.length - 1], all = told.concat(rest ? [r[0].q, r[0].r, end] : r.map(Number));
      good = new Set(told).size === told.length && !told.includes(+end) && !(two && told.includes(+(rest ? r[0].q : r[0]))) && all.every((x) => tidy(x) && x >= (g === 5 ? 0.1 : 2) && x <= LIMIT[g]) && (g === 5 || r.every(whole)) && (!rest || r[0].q !== r[0].r) && (!t.nums.ok || t.nums.ok(v, r));
      if (!good) continue;
      const units = stepUnits(t, unitOf);
      pack = Object.assign({ units, end }, choices(end, units[units.length - 1], mistakes(t, v, r, g), n, (rest ? [KEEN[t.steps[1][0]]] : two ? ["stopped-early"] : []).concat(size === 4 ? ["extra-number"] : []), t.most ? +t.most(v) : Infinity, told));
      const has = (tag) => pack.list.some((c) => c.why === tag);           // mostly real mistakes, not just numbers nearby
      good = pack.list.length === n && (pack.known >= (two ? n - 1 : n - 2) || tries > 40 && pack.known >= 1) && (!two || has(rest ? KEEN[t.steps[1][0]] : "stopped-early")) && (size !== 4 || has("extra-number"));
    }
    if (!good) throw new Error("no numbers fit the story " + t.id);

    /* The words. at = where the number stands in story + " " + ask. */
    const [A, B] = twoNames(g), name = (s) => s.replace(/\{A\}/g, A).replace(/\{B\}/g, B), lines = t.story.split("|");
    if (size === 4) lines.splice(t.extra[0], 0, t.extra[1]);
    const m = M("story"), q = {}, tell = (s) => name(s).replace(/\{([a-z])\}/g, (_, k) => show(v[k], unitOf[k])); let story = "", html = "";
    pack.list.forEach((a) => { if (a.feedback && a.feedback.is) a.feedback = `${a.text} is ${tell(a.feedback.is)}. The question asks ${tell(a.feedback.asks)}.`; });
    // each sentence is a line of its own where the card is wide enough; a number stays with the word after it
    lines.map(name).forEach((line, n) => { if (n) { story += " "; html += " "; } html += '<span class="wp-s">'; line.split(/(\$?\{[a-z]\}¢?)/).forEach((part, i) => {
      if (i % 2 === 0) { const s = i ? part.replace(/^ (?=[a-z])/, "\u00A0") : part; story += s; html += U.esc(s); return; }
      const k = /[a-z]/.exec(part)[0], s = show(v[k], unitOf[k]); q[k] = m.text(v[k]); q[k].at = [story.length, story.length + s.length];
      story += s; html += `<span class="wp-n" data-q="${q[k].id}">${s}</span>`;
    }); html += "</span>"; });
    if (q.x) q.x.extra = true;
    const done = [];
    t.steps.forEach(([op, a, b, lead], i) => {
      const lead1 = tell(lead);
      if (rest) {                                              // first how many times it fits and what is left, then what the question makes of that
        const of = i ? [done[0]] : [q[a], q[b]], to = show(r[i], "");
        const sum = (open) => (!i ? `${show(v[a])} ÷ ${show(v[b])} = ` : op === "up" ? `${open ? r[0].q : BLANK} + 1 = ` : "");
        done.push(m.step(op === "÷R" ? "divide" : op, of, `${lead1}: ${sum(true)}${to}.`, { r: r[i], ask: `${lead1}: ${sum(false)}${BLANK}.` })); return;
      }
      const args = [a, b].map((k) => (k === 1 ? done[0] : q[k] || (q[k] = m.fact(parseInt(k, 10))))), us = [a, b].map((k) => (k === 1 ? pack.units[0] : unitOf[k] || ""));
      const sum = (open) => args.map((x, j) => (open || x.seen ? show(x.op ? x.result : x.value, us[j]) : BLANK)).join(` ${op} `), to = show(r[i], pack.units[i]);
      done.push(m.step(op, args, `${lead1}: ${sum(true)} = ${to}.`, { r: r[i], ask: `${lead1}: ${sum(false)} = ${BLANK}.` }));
    });
    const ask = name(t.ask);
    return { title: ask, speak: `${ask} ${story} ${ask}`, body: `<div class="ela-card">${html}</div>`, story, template: t.id, answers: pack.list, model: m };
  }
  /** What each step's result is counted in: dollars times a number are dollars, dollars shared out as well. */
  function stepUnits(t, unitOf) {
    const out = [];
    if (t.steps[0][0] === "÷R") return ["", ""];
    t.steps.forEach(([op, a, b]) => { const [x, y] = [a, b].map((k) => (k === 1 ? out[0] : unitOf[k] || "")); out.push(op === "÷" && x && y ? "" : x || y); });
    return out;
  }

  const SIZES = [1, 1, 2, 2, 2, 3, 3, 4];           // how often each comes up, until a question can be asked for by its size (L-29)
  SD.Words = {
    NAMES,
    /** The story files hand in their stories here: book(grade, (T) => { T(...); ... }). A file fetched twice counts once. */
    book(g, fill) {
      if (books[g].length) return;
      fill((id, kind, nums, story, ask, steps, extra, o) => books[g].push(Object.assign({ id, kind, nums, story, ask, steps, extra }, o)));
    },
    ready: () => GRADES.every((g) => books[g].length > 0),
    list: (g) => books[g],
    /** One question. size: 1 to 4, else any. id: a certain story, else each has its turn before one comes again. */
    make(g, size, id) {
      if (!bags[g] || !bags[g].length) bags[g] = U.shuffle(books[g].slice());
      return build(id ? books[g].find((t) => t.id === id) : bags[g].pop(), g, size || U.pick(SIZES));
    }
  };
})(window.SD);

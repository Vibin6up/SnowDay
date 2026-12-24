/* Snow Day skills: the word problems' kit (package L-19). Fetched with the story files word_one.js to word_five.js by
   SD.Q.loadWords(), never with the page. js/skills/math.js registers the skills m1_words to m5_words, which call SD.Words.make.

   A story:  T(id, kind, nums, story, ask, steps, extra, o)
     kind    "join" (join and separate) | "parts" (part, part, whole) | "compare" | "groups" (equal groups and rows) | "measure" (measurement, money, time)
     nums    { a: "2-5 3-7 4-10", b: ..., c: (v) => v.a + v.b, ok: (v) => true }
             one range per size 1 to 4 (the last one repeats). "10-90/5" = steps of 5, "125-475/25c" = $1.25 to $4.75, "12-48t" = 1.2 to 4.8.
             A function works a number out from the ones before it. ok refuses a set that would not make sense.
     story   sentences parted by "|". {a} = a number, ${a} = dollars, {a}¢ = cents, {A} {B} = two names
     steps   [op, x, y, what this step finds]: x and y are numbers' letters, 1 = the result of the first step, "60!" = a known fact.
             One step or two: exactly as many as the story really needs.
     extra   [where, sentence with {x}, range]: a number nobody needs. Only at size 4.
     o       { wrong: (v) => [[value, tag]] } mistakes that only this story invites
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
  // Short names first: the younger children get only those.
  const NAMES = ["Ana", "Ben", "Cam", "Dev", "Eli", "Finn", "Gia", "Ida", "Jin", "Kim", "Leo", "Lin", "Max", "Mia", "Nia", "Omar", "Rosa", "Sam", "Tess", "Zoe",
    "Amara", "Bruno", "Carmen", "Diego", "Elena", "Farid", "Greta", "Hana", "Isaac", "Jada", "Kofi", "Lucia", "Mateo", "Nadia", "Oscar", "Priya", "Quinn", "Ravi", "Sofia", "Theo", "Uma", "Victor", "Wren", "Yusuf"], SHORT = 20;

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
  function mistakes(S, v, end) {
    const out = [], put = (x, tag) => out.push([x, tag]), val = (k, first) => (k === 1 ? first : v[k] !== undefined ? v[k] : parseInt(k, 10));
    const [p, q] = S, x = val(p[1]), y = val(p[2]), r1 = calc(p[0], x, y), fact = [p[1], p[2]].some((k) => /!$/.test(k));
    if (!q) {
      if (p[0] === "+") put(Math.abs(x - y), "subtracted");
      if (p[0] === "−") put(+x + +y, "added");
      if (p[0] === "×") { put(+x + +y, "added-factors"); [y, x].forEach((z) => { if (!fact) { put(r1 - z, "one-group-off"); put(+r1 + +z, "one-group-off"); } }); }
      if (p[0] === "÷") { put(x - y, "subtracted-not-divided"); put(r1 - 1, "one-group-off"); put(+r1 + 1, "one-group-off"); if (x * y <= 40 * r1) put(x * y, "multiplied"); }
      if (isSum(p[0])) put(careless(p[0], x, y), p[0] === "+" ? "no-regroup" : "flipped-digits");
    } else {
      put(r1, "stopped-early");
      const last = (a) => calc(q[0], val(q[1], a), val(q[2], a)), z = q[1] === 1 ? val(q[2]) : val(q[1]);
      if (isSum(q[0])) put(Math.abs(calc(other[q[0]], val(q[1], r1), val(q[2], r1))), q[0] === "+" ? "subtracted-at-end" : "added-at-end");
      else if (q[0] === "×") put(+r1 + +z, "added-factors"); else put(r1 - z, "subtracted-not-divided");
      if (!fact) [x, y].forEach((a) => put(last(a), "skipped-first-step"));
      if (isSum(p[0])) put(last(calc(other[p[0]], x, y)), "wrong-first-step"); else if (p[0] === "×" && !fact) put(last(+x + +y), "added-factors");
      if (isSum(p[0]) !== isSum(q[0])) {                      // the other step first
        if (q[1] === 1) put(calc(p[0], x, calc(q[0], y, z)), "wrong-order"); else put(calc(p[0], calc(q[0], z, x), y), "wrong-order");
      }
      if ([p[0], q[0]].some((o) => o !== "+") && !fact) put(+x + +y + +z, "added-all");
    }
    if (v.x !== undefined) { put(+end + +v.x, "extra-number"); put(end - v.x, "extra-number"); }
    return out;
  }
  function choices(right, unit, cands, n, must) {
    const seen = [+right], out = [], fits = (x) => tidy(x) && !seen.some((y) => Math.abs(y - x) < 1e-9) && (Number.isInteger(+x) || !whole(right) || unit === "$");
    // the extra number only once: 13 less and 13 more would point at the answer between them
    const take = ([x, tag]) => { if (out.length < n - 1 && fits(x) && !(tag === "extra-number" && out.some((c) => c[1] === tag))) { seen.push(+x); out.push([dec(+x), tag]); } };
    // the mistakes that must be among the choices come first, then a mix of the others
    must.forEach((t) => { const c = U.shuffle(cands.slice()).find((z) => z[1] === t && fits(z[0])); if (c) take(c); });
    U.shuffle(cands.filter((c) => c[1])).forEach(take); const known = out.length;
    const e = +right, step = whole(right) ? 1 : 0.1;
    U.shuffle([[e + step, step === 1 ? "off-by-one" : null], [e - step, step === 1 ? "off-by-one" : null]].concat(e >= 40 ? [[e + 10], [e - 10]] : [], e >= 400 ? [[e + 100], [e - 100]] : [])).forEach(take);
    return { known, list: U.shuffle(out.concat([[right, "", true]])).map(([x, tag, ok]) => Object.assign({ text: show(x, unit), value: +x }, ok ? { correct: true } : tag ? { why: tag } : {})) };
  }

  /* ---------- one question ---------- */
  function build(t, g, size) {
    const n = g <= 2 ? 3 : 4, two = t.steps.length === 2;
    let v, good = false, pack = null, r = [];
    const unitOf = {}; (t.story + "|" + (t.extra ? t.extra[1] : "")).replace(/(\$?)\{([a-z])\}(¢?)/g, (m, d, k, c) => { unitOf[k] = d || c; });
    for (let tries = 0; tries < 5000 && !good; tries++) {
      v = {}; Object.keys(t.nums).forEach((k) => { if (k !== "ok") v[k] = typeof t.nums[k] === "function" ? t.nums[k](v) : spin(t.nums[k], size); });
      if (size === 4) v.x = spin(t.extra[2], 1);
      const told = Object.keys(unitOf).filter((k) => v[k] !== undefined).map((k) => +v[k]); r = [];
      t.steps.forEach(([op, a, b]) => { const at = (k) => (k === 1 ? r[0] : v[k] !== undefined ? v[k] : parseInt(k, 10)); r.push(calc(op, at(a), at(b))); });
      const end = r[r.length - 1], all = told.concat(r.map(Number));
      good = new Set(told).size === told.length && !told.includes(+end) && all.every((x) => tidy(x) && x >= (g === 5 ? 0.1 : 2) && x <= LIMIT[g]) && (g === 5 || r.every(whole)) && (!t.nums.ok || t.nums.ok(v, r));
      if (!good) continue;
      const units = stepUnits(t, unitOf);
      pack = Object.assign({ units, end }, choices(end, units[units.length - 1], mistakes(t.steps, v, end).concat(t.wrong ? t.wrong(v, end) : []), n, (two ? ["stopped-early"] : []).concat(size === 4 ? ["extra-number"] : [])));
      const has = (tag) => pack.list.some((c) => c.why === tag);           // mostly real mistakes, not just numbers nearby
      good = (pack.known >= (two ? n - 1 : n - 2) || tries > 150 && pack.known >= 1) && (!two || has("stopped-early")) && (size !== 4 || has("extra-number"));
    }
    if (!good) throw new Error("no numbers fit the story " + t.id);

    /* The words. at = where the number stands in story + " " + ask. */
    const [A, B] = U.shuffle(NAMES.slice(0, g <= 2 ? SHORT : NAMES.length)), name = (s) => s.replace(/\{A\}/g, A).replace(/\{B\}/g, B), lines = t.story.split("|");
    if (size === 4) lines.splice(t.extra[0], 0, t.extra[1]);
    const m = M("story"), q = {}; let story = "", html = "";
    name(lines.join(" ")).split(/(\$?\{[a-z]\}¢?)/).forEach((part, i) => {
      if (i % 2 === 0) { story += part; html += U.esc(part); return; }
      const k = /[a-z]/.exec(part)[0], s = show(v[k], unitOf[k]); q[k] = m.text(v[k]); q[k].at = [story.length, story.length + s.length];
      story += s; html += `<span class="wp-n" data-q="${q[k].id}">${s}</span>`;
    });
    if (q.x) q.x.extra = true;
    const done = [];
    t.steps.forEach(([op, a, b, lead], i) => {
      const args = [a, b].map((k) => (k === 1 ? done[0] : q[k] || (q[k] = m.fact(parseInt(k, 10))))), us = [a, b].map((k) => (k === 1 ? pack.units[0] : unitOf[k] || ""));
      const sum = (open) => args.map((x, j) => (open || x.seen ? show(x.op ? x.result : x.value, us[j]) : BLANK)).join(` ${op} `), to = show(r[i], pack.units[i]);
      done.push(m.step(op, args, `${name(lead)}: ${sum(true)} = ${to}.`, { r: r[i], ask: `${name(lead)}: ${sum(false)} = ${BLANK}.` }));
    });
    const ask = name(t.ask);
    return { title: ask, speak: `${story} ${ask}`, body: `<div class="ela-card">${html}</div>`, story, template: t.id, answers: pack.list, model: m };
  }
  /** What each step's result is counted in: dollars times a number are dollars, dollars shared out as well. */
  function stepUnits(t, unitOf) {
    const out = [];
    t.steps.forEach(([op, a, b]) => { const [x, y] = [a, b].map((k) => (k === 1 ? out[0] : unitOf[k] || "")); out.push(op === "÷" && x && y ? "" : x || y); });
    return out;
  }

  const SIZES = [1, 1, 2, 2, 2, 3, 3, 4];           // how often each comes up, until a question can be asked for by its size (L-29)
  SD.Words = {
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

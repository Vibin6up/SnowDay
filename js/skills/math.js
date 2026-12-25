/* Snow Day skills: Math, grades 1-5 (DESIGN_v2 6.2 and the Math column of the section 7 matrix). Card C2.
   40 skills, and the five of the word problems, whose questions are in js/skills/gen/. Ids "m<grade>_<name>"; standard codes (2023 Indiana) come from SD.Standards.
   Wrong answers are likely mistakes (forgot to regroup, off by one group, reversed digits, wrong place, added instead of
   multiplied) and carry that mistake's tag: a candidate [value, "tag"] becomes a choice with why and feedback (TAGS in model.js).
   How a question is solved is its model (model.js), made from the same numbers; the explanation is made from the model's steps,
   never written by hand. Pictures come from SD.Vis (js/core/visuals.js). Every skill's make(grade) is checked by
   `node tools/check_skills.mjs js/skills/math.js`.
   The add() wrapper clamps the grade into the skill's grades, turns symbols in speak into words and fills in the explanation. */
(function (SD) {
  "use strict";
  const U = SD.U, Q = SD.Q, V = SD.Vis, M = SD.Model;
  if (!U || !Q || !V || !M) return;
  const R = U.randi, pick = U.pick, shuffle = U.shuffle;

  /* ---------- helpers ---------- */
  const r3 = (x) => Math.round(x * 1000) / 1000;
  const fmt = (v) => Number(v).toLocaleString("en-US");
  const nCh = (g) => (g <= 2 ? 3 : 4);
  const BOX = '<span class="qbox" data-fill>?</span>';
  const RED = V.colors.RED, SUN = V.colors.SUN;
  const big = (s, size) => `<div class="big"${size ? ` style="font-size:${size}"` : ""}>${s}</div>`;
  const row = (...p) => `<div style="display:flex;align-items:center;justify-content:center;gap:clamp(14px,2.4vw,36px);flex-wrap:wrap">${p.join("")}</div>`;
  const col = (...p) => `<div style="display:flex;flex-direction:column;align-items:center;gap:10px">${p.join("")}</div>`;
  const hi = (s) => `<span style="color:${RED};text-decoration:underline;text-underline-offset:.12em">${s}</span>`;
  const pl = (n, w, p) => (n === 1 ? w : p || w + "s");
  const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
  const lcm = (a, b) => (a / gcd(a, b)) * b;
  const rev = (n) => +String(n).split("").reverse().join("");
  const article = (w) => (/^[aeiou]/.test(w) ? "an " : "a ") + w;
  /** Adding with every carry forgotten. NaN (no such choice) when it comes out smaller than one of the two numbers: nobody believes that. */
  function noCarry(a, b) { const top = Math.max(a, b); let r = 0, p = 1; while (a > 0 || b > 0) { r += ((a % 10 + b % 10) % 10) * p; a = Math.floor(a / 10); b = Math.floor(b / 10); p *= 10; } return r < top ? NaN : r; }
  /** Two decimals added as if they ended at the same place: 7.72 + 5.6 = 8.28. */
  const jam = (x, y) => { const at = [x, y].map((v) => (String(v).split(".")[1] || "").length); return at[0] === at[1] ? NaN : [x, y].reduce((t, v) => t + +String(v).replace(".", ""), 0) / 10 ** Math.max(...at); };
  function absCols(a, b) { let r = 0, p = 1; while (a > 0 || b > 0) { r += Math.abs(a % 10 - b % 10) * p; a = Math.floor(a / 10); b = Math.floor(b / 10); p *= 10; } return r; }

  /** Numeric answers: Q.opts with rounding and finite candidates only. A candidate is a number, or [number, tag of the mistake]. */
  function num(ans, cands, n) {
    const list = cands.map((c) => [].concat(c)).filter((c) => Number.isFinite(c[0]) && c[0] >= 0).map((c) => [r3(c[0]), c[1]]);
    return Q.opts(r3(ans), list.map((c) => c[0]), n || 3).map((a) => { const c = !a.correct && list.find((x) => x[1] && x[0] === a.value); return c ? Object.assign(a, { why: c[1] }) : a; });
  }
  const why = (a, tag) => (tag ? Object.assign({}, a, { why: tag }) : a);
  /** Text answers: correct first, then up to n-1 distinct wrong ones (first `keep` kept in order, the rest shuffled). */
  function pickAns(correct, wrongs, n, keep) {
    keep = keep || 0;
    const pool = wrongs.slice(0, keep).concat(shuffle(wrongs.slice(keep)));
    const out = [Object.assign({}, correct, { correct: true })], seen = [String(correct.text)];
    pool.forEach((w) => {
      if (!w || out.length >= n) return;
      const t = String(w.text); if (seen.includes(t)) return;
      seen.push(t); const c = Object.assign({}, w); delete c.correct; out.push(c);
    });
    return shuffle(out);
  }

  /* fractions */
  const ORD = { 2: "half", 3: "third", 4: "fourth", 5: "fifth", 6: "sixth", 7: "seventh", 8: "eighth", 9: "ninth", 10: "tenth", 11: "eleventh",
    12: "twelfth", 13: "thirteenth", 14: "fourteenth", 15: "fifteenth", 16: "sixteenth", 17: "seventeenth", 18: "eighteenth", 19: "nineteenth",
    20: "twentieth", 21: "twenty-first", 22: "twenty-second", 23: "twenty-third", 24: "twenty-fourth", 30: "thirtieth", 40: "fortieth", 60: "sixtieth", 100: "hundredth", 1000: "thousandth" };
  const ordPl = (d) => (d === 2 ? "halves" : ORD[d] + "s");
  /** Fraction in words for read-aloud: "3 fourths", "1 half". */
  function fw(n, d) {
    if (d === 1) return String(n);
    if (!ORD[d]) return `${n} over ${d}`;
    return `${n} ${n === 1 ? ORD[d] : ordPl(d)}`;
  }
  const fa = (n, d) => ({ text: `${n}/${d}`, html: V.frac(n, d), say: fw(n, d) });
  const low = (w) => { const g = gcd(w[0], w[1]); return [w[0] / g, w[1] / g]; };
  /** Fraction answers; a wrong one is [top, bottom] or [top, bottom, tag]. Wrong ones with a zero/invalid part, or worth the same as the right one or as another wrong one
      (1/1 and 2/2), are dropped. simple: every choice is in simplest form, so the form never gives the answer away. */
  function fracAns(c, wrongs, n, keep, simple) {
    const spare = [[c[0], c[1] + 1], [c[0], c[1] + 2], [c[0], c[1] + 3], [c[0] + 1, c[1]]], vals = [c[0] / c[1]], ok = [];
    wrongs.concat(spare).forEach((w) => {
      if (!w || (spare.includes(w) && ok.length >= n - 1)) return;
      if (!(w[0] > 0 && w[1] > 0 && Number.isInteger(w[0]) && Number.isInteger(w[1]))) return;
      const v = w[0] / w[1], x = simple ? low(w) : w;
      if ((simple && x[1] === 1) || vals.some((y) => Math.abs(y - v) < 1e-9)) return;
      vals.push(v); ok.push(why(fa(x[0], x[1]), w[2]));
    });
    return pickAns(fa(c[0], c[1]), ok, n, keep);
  }

  /* time and money */
  const nx = (h) => (h % 12) + 1, pv = (h) => ((h + 10) % 12) + 1;
  const T = (h, m) => `${h}:${String(m).padStart(2, "0")}`;
  const timeSay = (h, m) => (m === 0 ? `${h} o'clock` : m < 10 ? `${h} oh ${m}` : `${h} ${m}`);
  const ta = (h, m) => ({ text: T(h, m), say: timeSay(h, m) });
  const cents = (c) => (c >= 100 ? "$" + (c / 100).toFixed(2) : c + "¢");
  const centsSay = (c) => (c >= 100 ? `${Math.floor(c / 100)} ${pl(Math.floor(c / 100), "dollar")}${c % 100 ? ` and ${c % 100} ${pl(c % 100, "cent")}` : ""}` : `${c} ${pl(c, "cent")}`);
  function moneyAns(c, cands, n) { return num(c, cands, n).map((a) => why({ text: cents(a.value), value: a.value, say: centsSay(a.value), correct: a.correct }, a.why)); }
  const COINV = { p: 1, n: 5, d: 10, q: 25 };
  const runCount = (list) => { let t = 0; return list.map((k) => (t += COINV[k])); };

  /** Words for read-aloud: drops tags, reads symbols, fractions, remainders and cents as words. */
  function sayify(s) {
    return String(s).replace(/<[^>]*>/g, " ").replace(/&lt;/g, " is less than ").replace(/&gt;/g, " is greater than ").replace(/&amp;/g, " and ")
      .replace(/(\d+)\s*R(\d+)/g, "$1 remainder $2").replace(/\b(\d+):(\d\d)\b/g, (m, h, x) => timeSay(+h, +x)).replace(/\$(\d+)\.(\d\d)/g, (m, d, c) => centsSay(d * 100 + +c)).replace(/(\d) (?=\d+\/\d)/g, "$1 and ").replace(/(\d+)\/(\d+)/g, (m, a, b) => fw(+a, +b))
      .replace(/\$(\d[\d,]*)/g, (m, d) => d + (d === "1" ? " dollar" : " dollars")).replace(/(\d+)¢/g, (m, a) => a + (a === "1" ? " cent" : " cents"))
      .replace(/×/g, " times ").replace(/÷/g, " divided by ").replace(/−/g, " minus ").replace(/\s\+\s/g, " plus ").replace(/\s=\s/g, " equals ")
      .replace(/\s+([,.?!])/g, "$1").replace(/\s+/g, " ").trim();
  }

  /* compare signs, always in the same order */
  function signAns(sym, tags) {
    return [["<", "less than"], ["=", "equal to"], [">", "greater than"]].map(([t, s]) => (t === sym ? { text: t, say: s, correct: true } : why({ text: t, say: s }, tags(t))));
  }
  const symOf = (x, y) => (x < y ? "<" : x > y ? ">" : "=");
  const esc = (t) => t.replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const GROUP = { NS: "Number Sense", CA: "Computation & Algebraic Thinking", G: "Geometry", M: "Measurement", DA: "Data Analysis" };
  function add(id, name, grades, dom, inWorld, make, more) {
    const lo = Math.min.apply(null, grades), top = Math.max.apply(null, grades);
    Q.addSkill({
      id, name, subject: "math", grades, ...SD.Standards.fields(id), group: GROUP[dom], inWorld, ...more,
      make(grade, size) {
        const q = make(Math.max(lo, Math.min(top, grade || lo)), size); if (!q) return null;
        q.speak = sayify(q.speak || q.title);
        q.model = q.model.end(); q.explain = esc(M.explain(q.model)); q.explainSay = sayify(q.explain); q.explain = M.glue(q.explain); q.model.steps.forEach((s) => { s.say = M.glue(s.say); s.ask = M.glue(s.ask); });
        q.answers.forEach((a) => { if (a.why === "off-by-one" && a.value != null && (q.title.match(/\d+/g) || []).includes(String(a.value))) delete a.why;      // it stands in the question: copied, not a slip
          if (a.why && !a.feedback) a.feedback = M.TAGS[a.why]; if (/[$¢]/.test(a.text) && !a.say) a.say = sayify(a.text); });
        return q;
      }
    });
  }

  /* =================================== Grade 1 =================================== */
  add("m1_add20", "Add within 20", [1, 2], "CA", true, (g) => {
    let a = g <= 1 ? R(2, 9) : R(3, 10), b = g <= 1 ? R(1, Math.min(9, 18 - a)) : R(2, 10);
    if (Math.random() < 0.5) { const t = a; a = b; b = t; }
    const s = a + b;
    const m = M("arith"), A = m.text(a), B = m.text(b);
    if (s > 10 && a < 10 && b < 10) {                 // make a ten, from the bigger number
      const [X, Y] = a >= b ? [A, B] : [B, A], x = X.value, y = Y.value, p = 10 - x;
      const two = m.step("split", [Y, X], `Break ${y} into ${p} and ${y - p}, to make a ten with ${x}.`, { r: [p, y - p], ask: `Break ${y} into two parts, to make a ten with ${x}.` });
      m.step("+", [m.step("+", [X, m.part(two, 0)], "#."), m.part(two, 1)], `#, so ${a} + ${b} = @.`);
    } else m.step("+", [A, B], `Start at ${a} and count on ${b}: #.`);
    return { title: `What is ${a} + ${b}?`, speak: `What is ${a} plus ${b}?`,
      body: row(V.tenFrames(a, b), big(`${a} + ${b} = ${BOX}`)),
      answers: num(s, [[s + 1, "off-by-one"], [s - 1, "off-by-one"], [Math.abs(a - b), "subtracted"], s + 2, s - 2], 3), model: m };
  });

  add("m1_sub20", "Subtract within 20", [1, 2], "CA", true, (g) => {
    const a = g <= 1 ? R(6, 18) : R(10, 20), b = R(2, Math.min(g <= 1 ? 9 : 10, a - 1)), d = a - b, o = a - 10;
    const pic = a > 10 ? V.tenFrames(10, o, { cross: b, same: true }) : V.tenFrame(a, { cross: b });
    const m = M("arith"), A = m.text(a), B = m.text(b);
    if (a > 10 && b > o) {                            // back to ten first
      const two = m.step("split", [B, A], `Break ${b} into ${o} and ${b - o}, to get from ${a} back to ten.`, { r: [o, b - o], ask: `Break ${b} into two parts, to get from ${a} back to ten.` });
      m.step("−", [m.step("−", [A, m.part(two, 0)], "#."), m.part(two, 1)], `#, so ${a} − ${b} = @.`);
    } else m.step("−", [A, B], `Take away ${b} and count what is left: #.`);
    return { title: `What is ${a} − ${b}?`, speak: `What is ${a} minus ${b}?`, body: row(pic, big(`${a} − ${b} = ${BOX}`)),
      answers: num(d, [[d + 1, "off-by-one"], [d - 1, "off-by-one"], g > 1 && a > 10 && b > o ? [absCols(a, b), "flipped-digits"] : d + 2, [a + b, "added"]], 3), model: m };
  });

  add("m1_tensones", "Tens and ones", [1], "NS", true, () => {
    const t = R(1, 9), o = R(0, 9), n = t * 10 + o, m = M("placevalue");
    if (Math.random() < 0.6) {
      m.step("+", [m.step("×", [m.text(t), m.fact(10)], `${t} ${pl(t, "ten")} is @.`), m.text(o)], `${t * 10} and ${o} more is @.`, { ask: `Now add ${o} more.` });
      return { title: `${t} ${pl(t, "ten")} and ${o} ${pl(o, "one")} make what number?`, speak: `${t} ${pl(t, "ten")} and ${o} ${pl(o, "one")}. What number is that?`,
        body: row(V.base10(0, t, o, { vh: 20 }), big(`= ${BOX}`)),
        answers: num(n, [o ? [o * 10 + t, "swapped-digits"] : n + 1, [t + o, "added-digits"], n + 10, n - 10, n + 1], 3), model: m };
    }
    const N = m.text(n); m.digit(N, 0);
    m.step("digit", [N, m.digit(N, 1)], `${n} is @ ${pl(t, "ten")} and ${o} ${pl(o, "one")}.`, { r: t, ask: "Find the tens place. That digit says how many tens." });
    return { title: `How many tens are in ${n}?`, speak: `How many tens are in ${n}?`, body: row(V.base10(0, t, o, { vh: 20 }), big(String(n))),
      answers: num(t, [[o, "wrong-place"], n, t + 1, t - 1], 3), model: m };
  });

  add("m1_compare", "Compare numbers < > =", [1, 2], "NS", true, (g) => {
    const lo = g <= 1 ? 10 : 100, top = g <= 1 ? 99 : 999;
    let a = R(lo, top), b = a; const r = Math.random();
    if (r >= 0.28) {                                 // equal pairs 28% of the time, so "=" is a real choice
      for (let k = 0; k < 20 && (b === a || b < lo || b > top); k++) {
        if (r < 0.49 && a % 10) b = rev(a);
        else if (r < 0.75) b = a - (a % 10) + R(0, 9);
        else b = R(lo, top);
        if (k > 5) b = R(lo, top);
      }
      if (b === a) b = a === top ? a - 1 : a + 1;
    }
    const sym = symOf(a, b), m = M("compare"), A = m.text(a), B = m.text(b);
    let how = "", ask = "Start at the left. Which number has more there?";
    if (sym === "=") how = `Both numbers are ${a}.`;
    else {
      const sa = String(a), sb = String(b), names = sa.length === 3 ? ["hundreds", "tens", "ones"] : ["tens", "ones"],
        count = (dg, k) => `${dg} ${pl(+dg, names[k].slice(0, -1))}`;
      const i = [...sa].findIndex((c, k) => c !== sb[k]);
      m.digit(A, sa.length - 1 - i); m.digit(B, sa.length - 1 - i);
      if (i > 0) ask = `The ${names.slice(0, i).join(" and ")} are the same. Look at the ${names[i]}.`;
      how = `${i > 0 ? "The " + names.slice(0, i).join(" and ") + " are the same. " : ""}${count(sa[i], i)} ${sa[i] < sb[i] ? "is less than" : "is more than"} ${count(sb[i], i)}.`;
    }
    m.step("compare", [A, B], `${how} So ${a} @ ${b}.`, { r: sym, ask });
    return { title: `Compare ${a} and ${b}.`, speak: `Is ${a} less than, equal to, or greater than ${b}?`, body: big(`${a} ${BOX} ${b}`),
      answers: signAns(sym, (t) => (t !== "=" && sym !== "=" ? "sign-flipped" : "")), model: m };
  });

  add("m1_time", "Time to the hour and half hour", [1], "M", false, () => {
    const h = R(1, 12), m = pick([0, 30]);
    const wrongs = m === 30 ? [why(ta(nx(h), 30), "hour-hand"), why(ta(h, 0), "minute-hand"), ta(pv(h), 30)] : [why(ta(h, 30), "minute-hand"), ta(nx(h), 0), ta(pv(h), 0)];
    const mo = M("time"), H = mo.pic(h), L = mo.pic(m ? 6 : 12), ask = "Look at the long hand. Is it on the hour or half past?";
    const X = mo.step("minutes", [L], m ? "The long hand points to 6, so it is half past." : "The long hand points to 12, so it is on the hour.", { r: m, ask });
    mo.step("time", [H, X], m ? `The short hand is just past ${h}, so it is @.` : `The short hand points to ${h}. It is ${h} o'clock.`, { r: { h, m }, ask: "Look at the short hand. Which hour is it?" });
    return { title: "What time is it?", speak: "What time does the clock show?", body: V.clock(h, m),
      answers: pickAns(ta(h, m), wrongs, 3, m === 30 ? 1 : 0), model: mo };
  });

  /** Counting on through a row of coins. */
  function countCoins(list, big) {
    const m = M("money"), run = runCount(list), tot = run[run.length - 1];
    m.step("+", list.map((k) => m.pic(COINV[k])), `${big ? "Start with the biggest coins and count" : "Count"} on: ${run.join(", ")}. That makes ${cents(tot)}.`, { ask: "Start with the biggest coins and count on." });
    return m;
  }
  add("m1_coins", "Pennies, nickels and dimes", [1], "M", false, () => {
    const r = Math.random();
    if (r < 0.6) {
      let d, n, p;
      do { d = R(0, 3); n = R(0, 2); p = R(0, 5); } while (d + n + p < 2 || d + n === 0);
      const list = [].concat(Array(d).fill("d"), Array(n).fill("n"), Array(p).fill("p")), tot = 10 * d + 5 * n + p;
      return { title: "How much money is this?", speak: "How much money is this? Count the coins.", body: V.coins(list),
        answers: moneyAns(tot, [[d + n + p, "counted-coins"], [5 * d + 10 * n + p, "swapped-coins"], [tot + 1, "off-by-one"], [tot - 1, "off-by-one"], tot + 5, tot - 5], 3),
        model: countCoins(list) };
    }
    const names = { p: "penny", n: "nickel", d: "dime" }, k = pick(["p", "n", "d"]), m = M("money");
    if (r < 0.8) {
      m.step("coin", [m.pic(COINV[k])], `This coin is worth ${COINV[k]}¢. It is a @.`, { r: names[k], ask: "Look at its size and its color." });
      return { title: "What is this coin called?", speak: "What is the name of this coin?", body: V.coins([k], { h: 150 }),
        answers: pickAns({ text: names[k] }, ["p", "n", "d"].filter((x) => x !== k).map((x) => ({ text: names[x], why: "swapped-coins" })), 3), model: m };
    }
    m.step("know", [m.fact(COINV[k])], `A ${names[k]} is worth @¢.`, { r: COINV[k] });
    return { title: `How much is a ${names[k]} worth?`, speak: `How much is a ${names[k]} worth?`, body: big(`1 ${names[k]} = ${BOX}`, "clamp(44px,7vh,84px)"),
      answers: moneyAns(COINV[k], [1, 5, 10, 25].filter((v) => v !== COINV[k]).map((v) => [v, "swapped-coins"]), 3), model: m };
  });

  const SIDES = { triangle: 3, square: 4, rectangle: 4, rhombus: 4, trapezoid: 4, pentagon: 5, hexagon: 6, octagon: 8 };
  // near misses first; a shape that would also be right is taken out below, so the far ones are spares
  const LOOKALIKE = { circle: ["oval", "hexagon", "octagon"], square: ["rectangle", "rhombus", "trapezoid", "triangle", "pentagon", "hexagon"],
    rectangle: ["square", "trapezoid", "oval", "triangle"], triangle: ["trapezoid", "pentagon", "rhombus"], hexagon: ["pentagon", "octagon", "circle"],
    pentagon: ["hexagon", "octagon", "triangle"], octagon: ["hexagon", "pentagon", "circle"], trapezoid: ["rectangle", "triangle", "rhombus", "pentagon", "hexagon"],
    rhombus: ["square", "trapezoid", "rectangle", "triangle"] };
  // a square IS a rectangle and a rhombus, and many books call all of these trapezoids too
  const ALSO = { square: ["rectangle", "rhombus", "trapezoid"], rectangle: ["trapezoid"], rhombus: ["trapezoid"] };
  const isAlso = (x, y) => (ALSO[x] || []).includes(y);
  add("m1_shapes", "2D shapes", [1], "G", false, () => {
    const name = pick(Object.keys(LOOKALIKE)), rot = /gon$/.test(name) ? pick([0, 0, 15, -12]) : 0, sides = SIDES[name];
    const about = name === "circle" ? "A circle is round. It has no sides and no corners."
      : name === "square" ? "A square has 4 equal sides and 4 square corners."
      : name === "rectangle" ? "A rectangle has 4 sides and 4 square corners. This one has two long sides and two short sides."
      : name === "rhombus" ? "A rhombus has 4 equal sides. This one is a diamond shape, so its corners are not square corners."
      : name === "trapezoid" ? "A trapezoid has 4 sides. Only two of them go the same way."
      : `${U.cap(article(name))} has ${sides} sides and ${sides} corners.`;
    const r = Math.random(), m = M("geometry"), S = m.pic(sides || 0);
    if (r < 0.25 && sides) {
      m.step("count", [S], `Count the straight sides: @. ${about}`, { r: sides, ask: "Count the straight sides." });
      return { title: "How many sides does this shape have?", speak: "How many sides does this shape have?", body: V.shape(name, { rot }),
        answers: num(sides, [[sides + 1, "off-by-one"], [sides - 1, "off-by-one"], sides + 2], 3), model: m };
    }
    m.step("shape", [S], r < 0.55 ? about : `${about} It is ${article(name)}.`, { r: name, ask: "Count the sides. Then look at the corners." });
    if (r < 0.55) {
      const pic = (n) => V.shape(n, { h: 96 });
      return { title: `Which one is ${article(name)}?`, speak: `Which one is ${article(name)}?`, speakChoices: false,
        answers: pickAns({ text: name, html: pic(name) }, LOOKALIKE[name].filter((n) => !isAlso(n, name)).slice(0, 3).map((n) => ({ text: n, html: pic(n) })), 3), model: m };
    }
    return { title: "What shape is this?", speak: "What shape is this?", body: V.shape(name, { rot }),
      answers: pickAns({ text: name }, LOOKALIKE[name].filter((n) => !isAlso(name, n)).slice(0, 3).map((n) => ({ text: n })), 3), model: m };
  });

  /* =================================== Grade 2 =================================== */
  add("m2_add100", "Add within 100", [2], "CA", true, () => {
    const regroup = Math.random() < 0.7; let a = 0, b = 0;
    for (let k = 0; k < 50; k++) { a = R(12, 78); b = R(11, 99 - a); if ((a % 10 + b % 10 >= 10) === regroup) break; }
    const s = a + b, m = M("arith"); m.add(m.text(a), m.text(b));
    return { title: `What is ${a} + ${b}?`, speak: `What is ${a} plus ${b}?`, body: big(`${a} + ${b} = ${BOX}`),
      answers: num(s, [[noCarry(a, b), "no-regroup"], s + 10, s - 10, [s + 1, "off-by-one"], [s - 1, "off-by-one"]], 3), model: m };
  });

  add("m2_sub100", "Subtract within 100", [2], "CA", true, () => {
    const regroup = Math.random() < 0.7; let a = 0, b = 0;
    for (let k = 0; k < 50; k++) { a = R(30, 99); b = R(11, a - 1); if ((a % 10 < b % 10) === regroup) break; }
    const d = a - b, m = M("arith"); m.sub(m.text(a), m.text(b));
    return { title: `What is ${a} − ${b}?`, speak: `What is ${a} minus ${b}?`, body: big(`${a} − ${b} = ${BOX}`),
      answers: num(d, [[absCols(a, b), "flipped-digits"], d + 10, d - 10, [d + 1, "off-by-one"], [d - 1, "off-by-one"]], 3), model: m };
  });

  add("m2_skip", "Skip counting", [2], "NS", true, () => {
    const step = pick([2, 5, 10, 10, 100]);
    const s = step === 100 ? R(1, 6) * 100 : step === 10 ? (Math.random() < 0.5 ? R(1, 6) * 10 : R(11, 59)) : step === 5 ? R(1, 15) * 5 : R(1, 30) * 2;
    const seq = [s, s + step, s + 2 * step], last = seq[2], next = s + 3 * step, m = M("pattern"), by = m.text(step);
    m.step("+", [m.text(last), by], `Each jump adds ${step}. #.`);
    return { title: `Count by ${step}s: ${seq.join(", ")}, ?`, speak: `Count by ${step}s. ${seq.join(", ")}. What comes next?`,
      body: V.numberLine(s, next, step, null, { labelEvery: 1, ask: next, w: 560, jumps: [[s, s + step, "+" + step], [s + step, last, "+" + step], [last, next, "+" + step]] }),
      answers: num(next, [[last + 1, "wrong-jump"], [next + step, "skipped-one"], next + 1, next - 1, [last + (step === 100 ? 10 : step === 10 ? 1 : 10), "wrong-jump"]], 3), model: m };
  });

  add("m2_placevalue", "3-digit place value", [2], "NS", true, () => {
    const r = Math.random(), m = M("placevalue");
    if (r < 0.4) {
      let n; do { n = R(102, 987); } while (new Set(String(n)).size < 3 || /0/.test(String(n)));
      const s = String(n), i = R(0, 2), d = +s[i], val = d * [100, 10, 1][i];
      m.step("×", [m.digit(m.text(n), 2 - i), m.fact([100, 10, 1][i])], `The ${d} is in the ${["hundreds", "tens", "ones"][i]} place, so it is worth @.`, { ask: `Which place is the ${d} in?` });
      return { title: `What is the value of the ${d} in ${n}?`, speak: `In the number ${n}, what is the value of the digit ${d}?`,
        body: big([...s].map((c, k) => (k === i ? hi(c) : c)).join("")),
        answers: num(val, [[d, "digit-not-value"], [d * 10, "wrong-place"], [d * 100, "wrong-place"]].filter((v) => v[0] !== val), 3), model: m };
    }
    let h, t, o; do { h = R(1, 9); t = Math.random() < 0.25 ? 0 : R(0, 9); o = Math.random() < 0.2 ? 0 : R(0, 9); } while (!t && !o);      // "What is 400?" asks nothing
    const n = h * 100 + t * 10 + o;
    if (r < 0.75) {
      const H = m.step("×", [m.text(h), m.fact(100)], `${h} ${pl(h, "hundred")} is @.`), X = m.step("×", [m.text(t), m.fact(10)], `${t} ${pl(t, "ten")} is @.`);
      m.step("+", [H, X, m.text(o)], "#.");
      return { title: `${h} ${pl(h, "hundred")}, ${t} ${pl(t, "ten")}, ${o} ${pl(o, "one")} make what number?`,
        speak: `${h} ${pl(h, "hundred")}, ${t} ${pl(t, "ten")}, and ${o} ${pl(o, "one")}. What number is that?`,
        body: row(V.base10(h, t, o, { h: Math.min(180, 70 * Math.ceil(h / 5) + 60), vh: 20 }), big(`= ${BOX}`)),
        answers: num(n, [o ? [o * 100 + t * 10 + h, "swapped-digits"] : n + 100, [h * 100 + o * 10 + t, "swapped-digits"], [h + t + o, "added-digits"], n + 10, n - 100, n + 100], 3), model: m };
    }
    const parts = [h * 100, t * 10, o].filter((v) => v > 0), squeezed = +`${h}${t || ""}${o || ""}`;
    parts.map(m.text).reduce((x, y) => m.step("+", [x, y], "#."));
    return { title: `What is ${parts.join(" + ")}?`, speak: `What is ${parts.join(" plus ")}?`, body: big(`${parts.join(" + ")} = ${BOX}`, "clamp(40px,7vh,84px)"),
      answers: num(n, [squeezed !== n ? [squeezed, "lost-zero"] : n + 10, [h + t + o, "added-digits"], n + 10, n - 10, n + 100], 3), model: m };
  });

  /** Reading a clock: the minutes by fives, then the marks after that, then the hour. */
  function readClock(h, m) {
    const mo = M("time"), H = mo.pic(h), k = Math.floor(m / 5), extra = m % 5, far = "How many small marks after that?"; let X = null;
    if (k) X = mo.step("×", [mo.pic(k), mo.fact(5)], `${extra ? "The long hand is past" : "The long hand points to"} ${k}. Count by 5s to @ minutes.`, { ask: "Count by 5s to the long hand." });
    if (extra) X = k ? mo.step("+", [X, mo.pic(extra)], `Then ${extra} more: @ minutes.`, { ask: far }) : mo.step("count", [mo.pic(m)], `The long hand is just past the top. Count the small marks: @ ${pl(m, "minute")}.`, { r: m, ask: "Count the small marks to the long hand." });
    mo.step("time", [H, X], `The short hand is past ${h}, so it is @.`, { r: { h, m }, ask: "Which number did the short hand pass last? That is the hour." });
    return mo;
  }
  add("m2_time5", "Time to 5 minutes", [2], "M", false, () => {
    const h = R(1, 12), k = R(1, 11), m = k * 5;
    const wrongs = [why(ta(h, k), "minute-hand"), m >= 30 ? why(ta(nx(h), m), "hour-hand") : ta(pv(h), m), ta(h, m + 5 < 60 ? m + 5 : m - 10), why(ta(k, (h * 5) % 60), "swapped-hands")];
    const mo = readClock(h, m);
    return { title: "What time is it?", speak: "What time does the clock show?", body: V.clock(h, m),
      answers: pickAns(ta(h, m), wrongs, 3, 1), model: mo };
  });

  add("m2_coins", "Count coins to $1", [2], "M", false, () => {
    let q, d, n, p, tot, cnt;
    do { q = R(0, 3); d = R(0, 4); n = R(0, 3); p = R(0, 4); tot = 25 * q + 10 * d + 5 * n + p; cnt = q + d + n + p; }
    while (tot < 15 || tot > 100 || cnt < 3 || cnt > 10 || q + d === 0);
    const list = [].concat(Array(q).fill("q"), Array(d).fill("d"), Array(n).fill("n"), Array(p).fill("p"));
    return { title: "How much money is this?", speak: "How much money is this? Count the coins.", body: V.coins(list),
      answers: moneyAns(tot, [[cnt, "counted-coins"], tot - 5 * q, [25 * q + 5 * d + 10 * n + p, "swapped-coins"], [tot + 1, "off-by-one"], [tot - 1, "off-by-one"], tot + 5, tot - 5, tot + 10], 3),
      model: countCoins(list, true) };
  });

  const EMOJI = ["❄️", "⛄", "🧤", "🍪", "⭐", "🌲"];
  add("m2_arrays", "Equal groups and arrays", [2, 3], "CA", true, (g) => {
    const r = R(2, g <= 2 ? 5 : 6), c = R(2, g <= 2 ? 5 : 7), p = r * c, groups = Math.random() < 0.4;
    const what = groups ? `${r} groups of ${c}` : `${r} rows of ${c}`, m = M("arith"), C = m.text(c);
    m.text(r); m.step("+", Array(r).fill(C), `${what} is #.`);
    return { title: `${what}. How many in all?`, speak: `${what}. How many in all?`,
      body: row(V.array(r, c, { emoji: pick(EMOJI), groups }), big(`= ${BOX}`)),
      answers: num(p, [[r + c, "added-factors"], [(r + 1) * c, "one-group-off"], r * (c + 1), [p - 1, "off-by-one"], [p + 1, "off-by-one"]], nCh(g)), model: m };
  });

  /* =================================== Grade 3 =================================== */
  add("m3_addsub", "Add and subtract within 1,000", [3], "CA", true, () => {
    const m = M("arith");
    if (Math.random() < 0.5) {
      let a = 0, b = 0;
      for (let k = 0; k < 50; k++) { a = R(100, 899); b = R(100, 999 - a); if (noCarry(a, b) !== a + b || Math.random() < 0.2) break; }
      const s = a + b; m.add(m.text(a), m.text(b));
      return { title: `What is ${a} + ${b}?`, speak: `What is ${a} plus ${b}?`, body: V.column(a, b, "+"),
        answers: num(s, [[noCarry(a, b), "no-regroup"], s + 10, s - 10, s + 100, s - 100, [s + 1, "off-by-one"]], 4), model: m };
    }
    let a = R(200, 999); if (Math.random() < 0.25) a = R(2, 9) * 100 + (Math.random() < 0.5 ? 0 : R(1, 9));
    const b = R(100, a - 1), d = a - b; m.sub(m.text(a), m.text(b));
    return { title: `What is ${a} − ${b}?`, speak: `What is ${a} minus ${b}?`, body: V.column(a, b, "−"),
      answers: num(d, [[absCols(a, b), "flipped-digits"], d + 10, d + 100, d - 10, [d + 1, "off-by-one"]], 4), model: m };
  });

  add("m3_mult", "Multiplication facts 0-10", [3, 4], "CA", true, (g) => {
    let a = R(0, 10), b = R(0, 10); if (Math.random() < 0.8) { a = R(2, 9); b = R(2, 9); }
    const p = a * b, eq = big(`${a} × ${b} = ${BOX}`);
    const body = g === 3 && a >= 2 && a <= 5 && b >= 2 && b <= 6 && Math.random() < 0.5 ? row(V.array(a, b, { h: 140 }), eq) : eq;
    const m = M("arith");
    m.step("×", [m.text(a), m.text(b)], a === 0 || b === 0 ? "Any number times 0 is 0. #." : a === 1 || b === 1 ? "Any number times 1 stays the same. #." : `${a} groups of ${b} make @. #.`); m.fact(a && b ? 1 : 0);
    return { title: `What is ${a} × ${b}?`, speak: `What is ${a} times ${b}?`, body,
      answers: num(p, [[(a + 1) * b, "one-group-off"], [(a - 1) * b, "one-group-off"], [a * (b + 1), "group-size-off"], [a * (b - 1), "group-size-off"], [a + b, "added-factors"], [p + 1, "off-by-one"]], 4), model: m };
  });

  add("m3_div", "Division facts", [3, 4], "CA", true, () => {
    const d = Math.random() < 0.1 ? pick([1, 10]) : R(2, 9), q = Math.random() < 0.05 ? 0 : R(1, 10), n = d * q;
    const things = pick(["cookies", "stickers", "snowballs", "marbles", "mittens"]);
    const word = d >= 2 && q >= 1 && Math.random() < 0.3, m = M("arith");
    m.step("÷", [m.text(n), m.text(d)], `${d} × @ = ${n}, so #.`);
    return { title: word ? `${n} ${things} shared by ${d} kids. How many each?` : `What is ${n} ÷ ${d}?`,
      speak: word ? `${n} ${things} are shared equally by ${d} kids. How many does each kid get?` : `What is ${n} divided by ${d}?`,
      body: big(`${n} ÷ ${d} = ${BOX}`), answers: num(q, [[q + 1, "off-by-one"], [q - 1, "off-by-one"], d, [n - d, "subtracted-not-divided"], q + 2], 4), model: m };
  });

  add("m3_round", "Round to 10, 100, 1,000", [3, 4], "NS", true, (g) => {
    const place = pick(g >= 4 ? [10, 100, 1000] : [10, 100]);
    let n; do { n = place === 1000 ? R(1001, 9989) : place === 100 ? R(101, 989) : R(11, 989); } while (n % place === 0);
    const lo = Math.floor(n / place) * place, top = lo + place, up = n - lo >= place / 2, r = up ? top : lo;
    const otherPlace = place === 10 ? 100 : place / 10, other = Math.round(n / otherPlace) * otherPlace;
    const m = M("placevalue"), N = m.text(n), P = m.text(place), names = { 10: "tens", 100: "hundreds", 1000: "thousands" }, half = n - lo === place / 2;
    const two = m.step("between", [N, P], half ? `${fmt(n)} is exactly halfway between ${fmt(lo)} and ${fmt(top)}.` : `${fmt(n)} is between ${fmt(lo)} and ${fmt(top)}.`, { r: [lo, top], ask: `Which two ${names[place]} is ${fmt(n)} between?` });
    m.step("nearest", [N, m.part(two, 0), m.part(two, 1)], half ? "Halfway rounds up to @." : "It is closer to @.", { r, ask: "Which of the two is closer? Halfway rounds up." });
    return { title: `Round ${fmt(n)} to the nearest ${fmt(place)}.`, speak: `Round ${n} to the nearest ${place}.`,
      body: V.numberLine(lo, top, place / 10, n, { labels: [lo, lo + place / 2, top], markLabel: fmt(n), fmt }),
      answers: num(r, [[up ? lo : top, "rounded-wrong-way"], other !== r ? [other, "rounded-wrong-place"] : Math.ceil(n / otherPlace) * otherPlace, Math.floor(n / otherPlace) * otherPlace, r - place, r + place].filter((v) => { const x = [].concat(v)[0]; return x !== n && x !== r && x > 0; }), 4), model: m };
  });

  add("m3_fractions", "Fractions on bars and circles", [3], "NS", false, () => {
    const d = pick([2, 3, 4, 6, 8]), n = Math.random() < 0.08 ? d : R(1, d - 1), r = Math.random(), m = M("fraction");
    if (r < 0.25 && n < d) {
      const pic = (a, b) => V.fractionCircle(a, b, { h: 104 });
      m.step("frac", [m.text(n), m.text(d)], `@ means ${d} equal parts with ${n} shaded.`, { r: { n, d }, ask: `Find ${d} equal parts. ${n} of them must be shaded.` });
      const ok = [[d - n, d, "counted-unshaded"], [n, d + 1], [Math.min(n + 1, d), d], [n, d - 1]].filter((w, i, all) => w[0] > 0 && w[1] > 1 && w[0] <= w[1] && Math.abs(w[0] / w[1] - n / d) > 1e-9 &&
        all.findIndex((x) => Math.abs(x[0] / x[1] - w[0] / w[1]) < 1e-9) === i);
      const ans = pickAns(Object.assign(fa(n, d), { html: pic(n, d) }), ok.map((w) => why(Object.assign(fa(w[0], w[1]), { html: pic(w[0], w[1]) }), w[2])), 3);
      return { title: `Which picture shows ${n}/${d}?`, speak: `Which picture shows ${fw(n, d)}?`, speakChoices: false, body: big(V.frac(n, d, { size: "1em" })),
        answers: ans, model: m };
    }
    const top = m.pic(n), low = m.pic(d);
    if (r < 0.5 && n < d) {
      m.fact(0); m.fact(1);
      m.step("frac", [top, low], `From 0 to 1 there are ${d} equal jumps. The dot is ${n} ${pl(n, "jump")} from 0, so it is at @.`, { r: { n, d }, ask: "Count all the jumps from 0 to 1. Then count the jumps from 0 to the dot." });
      return { title: "What fraction is at the dot?", speak: "What fraction is at the red dot?",
        body: V.numberLine(0, 1, 1 / d, n / d, { labels: [0, 1], fmt: (v) => String(Math.round(v)), w: 560 }),
        answers: fracAns([n, d], [[n, d + 1], [n + 1, d], [n - 1, d], [d - n, d]], 4, 1), model: m };
    }
    if (n === d) m.fact(1);
    m.step("frac", [top, low], `The whole has ${d} equal parts and ${n} ${n === 1 ? "is" : "are"} shaded, so it is @${n === d ? " = 1 whole" : ""}.`, { r: { n, d }, ask: "Count all the parts. Then count the shaded parts." });
    const pic = Math.random() < 0.5 ? V.fractionBar(n, d, { h: 70 }) : V.fractionCircle(n, d);
    return { title: "What fraction is shaded?", speak: "What fraction of the shape is shaded?", body: pic,
      answers: fracAns([n, d], [[d - n, d, "counted-unshaded"], [n, d - n, "part-to-part"], [d, n, "flipped-fraction"], [n, d + 1], [n - 1, d], [Math.min(n + 1, d), d]].filter((w) => w[1] > 1), 4), model: m };   // no "3/1": it is not a part of a whole
  });

  const UNITS = [["cm", "centimeters"], ["m", "meters"], ["in", "inches"], ["ft", "feet"]];
  add("m3_area", "Area", [3, 4], "M", false, (g) => {
    const grid = g === 3, w = grid ? R(2, 8) : R(4, 15), h = grid ? R(2, 6) : R(3, 12), A = w * h, [unit, uName] = grid ? ["", "units"] : pick(UNITS), m = M("measure"), labels = !grid || Math.random() < 0.4, side = labels ? m.text : m.pic;
    if (grid) m.step("×", [side(h), side(w)], `Area counts the squares inside. ${h} rows of ${w} is #.`, { ask: "How many rows are there? How many squares in each row? Multiply: #." });
    else m.step("×", [side(w), side(h)], `Area is length times width: # square ${uName}.`);
    return { title: `What is the area in square ${uName}?`,
      speak: grid ? "Count the squares. What is the area in square units?" : `What is the area of the rectangle in square ${uName}?`,
      body: V.rectArea(w, h, { grid, labels, unit }),
      answers: num(A, [[2 * (w + h), "perimeter-for-area"], [w + h, "added-sides"], [w * (h + 1), "one-group-off"], [(w - 1) * h, "group-size-off"], [A + 1, "off-by-one"]], 4), model: m };
  });

  add("m3_perimeter", "Perimeter", [3, 4], "M", false, (g) => {
    let w = g === 3 ? R(2, 9) : R(5, 25), h = g === 3 ? R(2, 7) : R(3, 18); if (Math.random() < 0.2) h = w = Math.min(w, 12);
    const P = 2 * (w + h), [unit, uName] = pick(UNITS), m = M("measure"), half = m.step("+", [m.text(w), m.text(h)], "Perimeter is the distance all the way around. Two sides: #.");
    m.step("+", [half, half], `The other two sides are the same: # ${uName}.`);
    return { title: `What is the perimeter in ${uName}?`, speak: `What is the perimeter of the ${w === h ? "square" : "rectangle"}?`,
      body: V.rectArea(w, h, { grid: g === 3 && Math.random() < 0.5, labels: true, unit }),
      answers: num(P, [[w * h, "area-for-perimeter"], [w + h, "half-way-around"], [2 * w + h, "missed-a-side"], [w + 2 * h, "missed-a-side"], P + 2], 4), model: m };
  });

  add("m3_time1", "Time to the minute", [3], "M", false, () => {
    const h = R(1, 12); let m; do { m = R(1, 59); } while (m % 5 === 0 && Math.random() < 0.8);
    const swapped = m % 10 && rev(m) < 60 && rev(m) !== m ? rev(m) : m < 55 ? m + 5 : m - 5;
    const wrongs = [m >= 30 ? why(ta(nx(h), m), "hour-hand") : ta(pv(h), m), ta(h, m < 55 ? m + 5 : m - 5), ta(h, m > 5 ? m - 5 : m + 10), ta(h, swapped), ta(h, m < 59 ? m + 1 : m - 1)];
    return { title: "What time is it?", speak: "What time does the clock show?", body: V.clock(h, m),
      answers: pickAns(ta(h, m), wrongs, 4, 1), model: readClock(h, m) };
  });

  /* =================================== Grade 4 =================================== */
  add("m4_addsub", "Multi-digit add and subtract", [4, 5], "CA", true, (g) => {
    const big5 = g >= 5, m = M("arith");
    if (Math.random() < 0.5) {
      const a = big5 ? R(10000, 89999) : R(1000, 8999), b = big5 ? R(1000, 99999 - a) : R(100, 9999 - a), s = a + b; m.add(m.text(a), m.text(b));
      return { title: `What is ${fmt(a)} + ${fmt(b)}?`, speak: `What is ${a} plus ${b}?`, body: V.column(a, b, "+"),
        answers: num(s, [[noCarry(a, b), "no-regroup"], s + 10, s - 10, s + 100, s - 100, s + 1000, s - 1000], 4), model: m };
    }
    const a = big5 ? R(20000, 99999) : R(2000, 9999), b = big5 ? R(1000, a - 1000) : R(100, a - 100), d = a - b; m.sub(m.text(a), m.text(b));
    return { title: `What is ${fmt(a)} − ${fmt(b)}?`, speak: `What is ${a} minus ${b}?`, body: V.column(a, b, "−"),
      answers: num(d, [[absCols(a, b), "flipped-digits"], d + 10, d + 100, d + 1000, d - 10], 4), model: m };
  });

  add("m4_mult", "Multiply 2×1, 3×1, 4×1 and 2×2", [4], "CA", true, () => {
    const type = pick(["21", "21", "31", "41", "22", "22"]);
    const a = type === "41" ? R(1002, 9999) : type === "31" ? R(102, 999) : R(12, 99), b = type === "22" ? R(11, 99) : R(3, 9), p = a * b, m = M("arith"), A = m.text(a), B = m.text(b);
    let wrongs;
    if (type === "22") {
      const b1 = Math.floor(b / 10), b0 = b % 10, a1 = Math.floor(a / 10), a0 = a % 10;
      wrongs = [[a * b0 + a * b1, "missed-place-shift"], [a1 * b1 * 100 + a0 * b0, "missed-cross-parts"], p + 10, p - 10, p + 100];
      m.times(A, B, B);
    } else {
      let fc = 0, x = a, pw = 1; while (x > 0) { fc += ((x % 10) * b % 10) * pw; x = Math.floor(x / 10); pw *= 10; }
      wrongs = [[fc < a ? NaN : fc, "no-regroup"], [a * (b + 1), "one-group-off"], [a * (b - 1), "one-group-off"], p + 10, p - 10];
      m.times(A, B, A);
    }
    return { title: `What is ${fmt(a)} × ${b}?`, speak: `What is ${a} times ${b}?`, body: V.column(a, b, "×"), answers: num(p, wrongs, 4), model: m };
  });

  add("m4_divrem", "Division with remainders", [4], "CA", true, () => {
    const d = R(2, 9), q = Math.random() < 0.7 ? R(2, 12) : R(13, 40), r = R(1, d - 1), n = d * q + r;
    const qa = (x, y) => ({ text: `${x} R${y}`, say: `${x} remainder ${y}` });
    const m = M("arith"), N = m.text(n), D = m.text(d), fit = m.step("fit", [N, D], `The most groups of ${d} that fit in ${n} is @.`, { r: q });
    const left = m.step("−", [N, m.step("×", [D, fit], "#.")], "Left over: #.");
    m.step("remainder", [fit, left], `So ${n} ÷ ${d} = @.`, { r: { q, r } }); m.setup("÷", N, D);
    const wrongs = [why(qa(q - 1, r + d), "remainder-too-big"), r + 1 < d ? qa(q, r + 1) : qa(q, r - 1), why(qa(q + 1, r), "one-group-off"), why(qa(q - 1, r), "one-group-off"), d - r !== r ? qa(q, d - r) : qa(q - 1, r + 1)];
    return { title: `What is ${n} ÷ ${d}?`, speak: `What is ${n} divided by ${d}?`, body: big(`${n} ÷ ${d} = ${BOX}`),
      answers: pickAns(qa(q, r), wrongs.filter((w) => !/^0 /.test(w.text)), 4, 1), model: m };
  });

  const PRIMES = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97];
  const ODDCOMP = [9, 15, 21, 25, 27, 33, 35, 39, 45, 49, 51, 55, 57, 63, 65, 69, 77, 81, 85, 87, 91, 93, 95];
  const numA = (v) => ({ text: fmt(v), value: v });
  add("m4_factors", "Factors, multiples and primes", [4, 5], "NS", true, (g) => {
    const r = Math.random(), m = M("factors"), left = "Divide by each choice. Which one leaves nothing over?";
    if (r < 0.4) {
      const N = pick([12, 16, 18, 20, 24, 28, 30, 32, 36, 40, 42, 45, 48, 54, 56, 60, 63, 64, 72, 81]);
      const fs = []; for (let k = 2; k < N; k++) if (N % k === 0) fs.push(k);
      const f = pick(fs), cand = [f + 1, f - 1, N / f + 1, N / f - 1, f + 2, N - 1, N + f].filter((v) => v >= 2 && N % v !== 0);
      for (let v = 2; cand.length < 6 && v < N; v++) if (N % v) cand.push(v);
      const F = m.choice(f); m.step("÷", [m.text(N), F], "#, and nothing is left over.", { ask: left.replace("by", N + " by") }); m.step("pick", [F], `So @ is a factor of ${N}.`, { r: f, ask: "Pick that one." });
      return { title: `Which number is a factor of ${N}?`, speak: `Which number is a factor of ${N}?`, body: big(String(N)),
        answers: pickAns(numA(f), cand.map(numA), nCh(g)), model: m };
    }
    if (r < 0.75) {
      const k = R(3, 9), j = R(3, 10), M_ = k * j, cand = [M_ + 1, M_ - 1, M_ + 2, M_ - 2, k + j, M_ + k + 1].filter((v) => v > 0 && v % k !== 0);
      const X = m.choice(M_); m.step("÷", [X, m.text(k)], "#, and nothing is left over.", { ask: `Divide each choice by ${k}. Which one leaves nothing over?` }); m.step("pick", [X], `So @ is a multiple of ${k}.`, { r: M_, ask: "Pick that one." });
      return { title: `Which number is a multiple of ${k}?`, speak: `Which number is a multiple of ${k}?`, body: big(String(k)),
        answers: pickAns(numA(M_), cand.map(numA), nCh(g)), model: m };
    }
    const p = pick(PRIMES.filter((v) => v > 10)), comps = shuffle(ODDCOMP.filter((v) => Math.abs(v - p) < 40)).slice(0, 3);
    const c0 = comps[0], f0 = [3, 5, 7].find((k) => c0 % k === 0);
    m.fact(1); m.step("÷", [m.choice(c0), m.fact(f0)], `${c0} = ${f0} × @, so ${c0} is not prime. The others can be split too.`, { ask: "Can a choice be split into equal groups? Then it is not prime." });
    m.step("prime", [m.choice(p)], "@ has only two factors, 1 and itself, so it is prime.", { r: p, ask: "Find the one that cannot be split." });
    return { title: "Which number is prime?", speak: "Which number is prime?", body: "",
      answers: pickAns(numA(p), comps.map((c) => why(numA(c), "called-it-prime")), nCh(g)), model: m };
  });

  add("m4_fracEquiv", "Equivalent fractions", [4, 5], "NS", true, () => {
    const b = pick([2, 3, 4, 5, 6]), a = R(1, b - 1), ks = [2, 3, 4, 5, 6].filter((k) => b * k <= 12), k = pick(ks), N = a * k, D = b * k, m = M("fraction"), A = m.text(a), B = m.text(b);
    if (Math.random() < 0.6) {
      const X = m.pic(D), by = m.step("÷", [X, B], `The new bottom is ${D}: ${b} × @ = ${D}.`, { ask: "What was the bottom multiplied by to get the new one?" });
      m.step("frac", [m.step("×", [A, by], "Do the same to the top: #."), X], `So ${a}/${b} = @.`, { r: { n: N, d: D } });
      return { title: `Which fraction equals ${a}/${b}?`, speak: `Which fraction is equal to ${fw(a, b)}?`,
        body: row(col(V.fractionBar(a, b, { h: 46, w: 360 }), V.fractionBar(0, D, { h: 46, w: 360 })), big(`${V.frac(a, b)} = ${BOX}`)),
        answers: fracAns([N, D], [[a + k, b + k, "added-top-and-bottom"], [N, b, "changed-only-top"], [a, D, "changed-only-bottom"], [N + 1, D], [N - 1, D]], 4, 1), model: m };
    }
    m.step("×", [A, m.step("÷", [m.text(D), B], `The bottom: ${b} × @ = ${D}.`)], "Do the same to the top: #.");
    return { title: `${a}/${b} = ?/${D}`, speak: `${fw(a, b)} is equal to how many ${ordPl(D)}?`,
      body: big(`${V.frac(a, b)} = ${V.frac(BOX, D)}`),
      answers: num(N, [[a + D - b, "added-top-and-bottom"], [k, "stopped-early"], N + 1, N - 1, D - N], 4), model: m };
  });

  /** Both fractions with the bottom L: the ones that have another bottom are changed. */
  function likeParts(m, F, G, L) {
    const low = m.step("common", [F, G], `Use ${ordPl(L)} for both.`, { r: L, ask: "Which bottom number works for both?" });
    return [F, G].map((x) => { const { n, d } = x.value; return d === L ? x : m.step("same", [x, low], `${n}/${d} = @.`, { r: { n: n * L / d, d: L } }); });
  }
  add("m4_fracCompare", "Compare fractions", [4], "NS", true, () => {
    const dens = [2, 3, 4, 5, 6, 8, 10, 12], t = Math.random();
    let a, b, c, d;
    for (;;) {
      b = pick(dens); d = pick(dens); a = R(1, b - 1); c = R(1, d - 1);
      if (t < 0.28) { const k = pick([2, 3]); b = pick([2, 3, 4, 5, 6].filter((x) => x * k <= 12)); a = R(1, b - 1); c = a * k; d = b * k; if (Math.random() < 0.5) { [a, b, c, d] = [c, d, a, b]; } }   // equal, 28%
      else if (t < 0.49) { if (b === d) continue; const m = Math.min(b, d) - 1; if (m < 1) continue; a = c = R(1, m); }
      else if (t < 0.62) { d = b; if (b < 3) continue; c = R(1, b - 1); if (c === a) continue; }
      else if (b === d || a * d === c * b) continue;
      break;
    }
    const sym = symOf(a * d, c * b), L = lcm(b, d), m = M("compare"), F = m.text({ n: a, d: b }), G = m.text({ n: c, d }), end = `${a}/${b} @ ${c}/${d}.`;
    if (b === d) m.step("compare", [F, G], `Both are ${ordPl(b)}, so compare the tops: ${a} and ${c}. ${end}`, { r: sym, ask: "The parts are the same size. Compare the tops." });
    else if (a === c) m.step("compare", [F, G], `The tops are the same. ${U.cap(ordPl(Math.min(b, d)))} are bigger parts than ${ordPl(Math.max(b, d))}. ${end}`, { r: sym, ask: "The tops are the same. Which parts are bigger?" });
    else { const [x, y] = likeParts(m, F, G, L); m.step("compare", [x, y], `So ${end}`, { r: sym, ask: "Now the parts are the same size. Compare the tops." }); }
    const tags = (t) => (b !== d && t === symOf(a, c) ? "compared-tops" : a !== c && b !== d && t === symOf(b, d) ? "compared-bottoms" : t !== "=" && sym !== "=" ? "sign-flipped" : "");
    const showBars = Math.random() < 0.4;
    const eq = big(`${V.frac(a, b)} ${BOX} ${V.frac(c, d)}`);
    return { title: `Compare ${a}/${b} and ${c}/${d}.`, speak: `Is ${fw(a, b)} less than, equal to, or greater than ${fw(c, d)}?`,
      body: showBars ? row(col(V.fractionBar(a, b, { h: 42, w: 340 }), V.fractionBar(c, d, { h: 42, w: 340, color: SUN })), eq) : eq,
      answers: signAns(sym, tags), model: m };
  });

  add("m4_fracAddLike", "Add and subtract like fractions", [4], "CA", true, () => {
    const d = pick([3, 4, 5, 6, 8, 10, 12]), m = M("fraction"), solve = (a, op, b) => {
      const s = m.step(op, [m.text(a), m.text(b)], `The parts are the same size, so ${op === "+" ? "add" : "subtract"} the tops: #.`), n = s.result;
      m.step("frac", [s, m.text(d)], `Keep the bottom: @${n === d ? " = 1 whole" : ""}.`, { r: { n, d }, ask: "Keep the bottom: @." }); if (n === d) m.fact(1);
    };
    if (Math.random() < 0.6) {
      const a = R(1, d - 2), b = R(1, d - a), s = a + b; solve(a, "+", b);
      return { title: `${a}/${d} + ${b}/${d} = ?`, speak: `What is ${fw(a, d)} plus ${fw(b, d)}?`, body: big(`${V.frac(a, d)} + ${V.frac(b, d)} = ${BOX}`),
        answers: fracAns([s, d], [[s, 2 * d, "combined-bottoms"], [s + 1, d, "off-by-one"], [s - 1, d, "off-by-one"], [Math.abs(a - b), d, "subtracted"]], 4, 1), model: m };
    }
    const a = R(2, d), b = R(1, a - 1), s = a - b; solve(a, "−", b);
    return { title: `${a}/${d} − ${b}/${d} = ?`, speak: `What is ${fw(a, d)} minus ${fw(b, d)}?`, body: big(`${V.frac(a, d)} − ${V.frac(b, d)} = ${BOX}`),
      answers: fracAns([s, d], [[a + b, d, "added"], [s + 1, d, "off-by-one"], [s - 1, d, "off-by-one"], [s, 2 * d]], 4, 1), model: m };
  });

  add("m4_decimals", "Decimals to hundredths", [4], "NS", false, () => {
    const r = Math.random(), m = M("placevalue");
    if (r < 0.35) {
      let n; do { n = R(1, 99); } while (n % 10 === 0 && Math.random() < 0.7);
      const ans = n / 100, rv = (n % 10) * 10 + Math.floor(n / 10);
      m.step("÷", [m.pic(n), m.fact(100)], `${n} of the 100 squares ${n === 1 ? "is" : "are"} shaded. That is ${n} ${pl(n, "hundredth")}, or ${n % 10 ? "@" : `${ans.toFixed(2)}, which is the same as @`}.`, { ask: "Count the shaded squares out of 100." });
      return { title: "What decimal is shaded?", speak: "What decimal shows the shaded part?", body: row(V.hundredGrid(n), big(`= ${BOX}`)),
        answers: num(ans, [[n / 10, "point-misplaced"], rv !== n ? [rv / 100, "swapped-digits"] : n / 1000, [(100 - n) / 100, "counted-unshaded"], [n / 1000, "point-misplaced"]], 4), model: m };
    }
    if (r < 0.65) {
      const d = pick([10, 100]), n = d === 10 ? R(1, 9) : R(11, 99), ans = n / d;
      m.step("÷", [m.text(n), m.text(d)], `${n}/${d} is ${n} ${pl(n, ORD[d])}, which is written @.`);
      return { title: `What is ${n}/${d} as a decimal?`, speak: `What is ${fw(n, d)} as a decimal?`, body: big(`${V.frac(n, d)} = ${BOX}`),
        answers: num(ans, d === 10 ? [[n / 100, "point-misplaced"], [n, "dropped-point"], [n / 1000, "point-misplaced"], 1 + n / 10] : [[n / 10, "point-misplaced"], [n / 1000, "point-misplaced"], [n, n % 10 ? "dropped-point" : ""], [rev(n) / 100, "swapped-digits"]], 4), model: m };
    }
    const t = R(3, 9), top = t / 10, a = (t - 1) / 10 + R(1, 9) / 100, b = R(1, 9) / 100, c = Math.max(0, t - 2) / 10 + R(11, 99) / 1000;
    const vals = [top, a, b, c].map(r3);
    if (new Set(vals).size < 4) vals[3] = r3((t - 1) / 10 + 0.005);
    const Top = m.choice(String(top)); m.digit(Top, -1);
    m.step("greatest", [Top, ...vals.slice(1).map((v) => m.choice(String(v)))], `Compare the tenths first. @ has ${t} ${pl(t, "tenth")}, more than the others, so it is the greatest.`, { r: String(top), ask: "Compare the tenths first." });
    return { title: "Which decimal is the greatest?", speak: "Which decimal is the greatest?", body: "",
      answers: shuffle(vals.map((v, i) => (why({ text: String(v), value: v, correct: i === 0 }, i % 2 ? "longer-is-bigger" : "")))).filter((x, i, arr) => arr.findIndex((y) => y.text === x.text) === i), model: m };
  });

  add("m4_angles", "Acute, right and obtuse angles", [4, 5], "G", false, (g) => {
    const kinds = g >= 5 ? ["acute", "right", "obtuse", "straight"] : ["acute", "right", "obtuse"], kind = pick(kinds);
    const deg = kind === "acute" ? R(20, 75) : kind === "right" ? 90 : kind === "obtuse" ? R(105, 160) : 180;
    const m = M("geometry"), about = { acute: "It is smaller than a square corner, so it is an acute angle.", right: "It makes a square corner, so it is a right angle.",
      obtuse: "It opens wider than a square corner, but not all the way flat, so it is an obtuse angle.", straight: "It makes a straight line, so it is a straight angle." }[kind];
    m.step("angle", [m.pic(deg), m.fact(90)], about, { r: kind, ask: "Is it smaller or wider than a square corner?" });
    return { title: "What kind of angle is this?", speak: "What kind of angle is this?", body: V.angle(deg, { flip: Math.random() < 0.5 }),
      answers: kinds.map((k) => (k === kind ? { text: k, correct: true } : why({ text: k }, /acute|obtuse/.test(k) && /acute|obtuse/.test(kind) ? "wide-or-narrow" : ""))), model: m };
  });

  /* =================================== Grade 5 =================================== */
  add("m5_mult", "Multi-digit multiplication", [5], "CA", true, () => {
    const type = pick(["32", "32", "32", "22", "42"]);
    const a = type === "42" ? R(1002, 9999) : type === "32" ? R(102, 999) : R(12, 99), b = R(12, 99), p = a * b, b1 = Math.floor(b / 10), b0 = b % 10, m = M("arith"), B = m.text(b); m.times(m.text(a), B, B);
    return { title: `What is ${fmt(a)} × ${b}?`, speak: `What is ${a} times ${b}?`, body: V.column(a, b, "×"),
      answers: num(p, [[a * b0 + a * b1, "missed-place-shift"], [a * b0 + a * b1 * 100, b0 ? "" : "extra-zero"], p + 100, p - 100, p + 10, p - 10].filter((v) => !(v[0] >= 1e6)), 4), model: m };
  });

  add("m5_div", "Multi-digit division", [5], "CA", true, () => {
    let d, q;
    if (Math.random() < 0.6) { d = R(11, 48); q = R(12, Math.min(99, Math.floor(9999 / d))); }
    else { d = R(3, 9); q = Math.random() < 0.35 ? R(1, 9) * 100 + R(0, 9) : R(102, Math.floor(9999 / d)); }
    const n = d * q, noZero = +String(q).replace(/0/g, ""), m = M("arith"); m.divide(m.text(n), m.text(d));
    return { title: `What is ${fmt(n)} ÷ ${d}?`, speak: `What is ${n} divided by ${d}?`, body: big(`${fmt(n)} ÷ ${d} = ${BOX}`, "clamp(44px,7vh,90px)"),
      answers: num(q, [noZero !== q ? [noZero, "lost-zero"] : q + 10, [q + 1, "one-group-off"], [q - 1, "one-group-off"], rev(q) !== q && q % 10 ? [rev(q), "swapped-digits"] : q - 10, [q * 10, "extra-zero"], q + 10], 4), model: m };
  });

  add("m5_fracUnlike", "Add and subtract unlike fractions", [5], "CA", true, () => {
    const dens = [2, 3, 4, 5, 6, 8, 10, 12];
    let a, b, c, d, L, plus, top;
    for (;;) {
      b = pick(dens); d = pick(dens); if (b === d) continue; L = lcm(b, d); if (L > 24) continue;
      a = R(1, b - 1); c = R(1, d - 1); plus = Math.random() < 0.6;
      if (!plus && a * d < c * b) { [a, b, c, d] = [c, d, a, b]; }
      top = plus ? a * (L / b) + c * (L / d) : a * (L / b) - c * (L / d);
      if (top > 0 && top % L) break;      // never a whole number: "1/1" is not an answer anyone writes
    }
    const g = gcd(top, L), N = top / g, D = L / g, op = plus ? "+" : "−", m = M("fraction");
    let end = m.step(op, likeParts(m, m.text({ n: a, d: b }), m.text({ n: c, d }), L), "#.");
    if (g > 1) end = m.step("simplest", [end], `${top}/${L} = @.`, { r: { n: N, d: D }, ask: "Divide the top and the bottom by the same number, as far as you can." });
    if (N > D) m.step("mixed", [end], `@ is the same as ${Math.floor(N / D)} ${N % D}/${D}.`, { r: { n: N, d: D }, ask: "Is it more than one whole?" });
    const wrongs = plus ? [[a + c, b + d, "combined-bottoms"], [a + c, L, "kept-old-tops"], [top + 1, L], [top - 1, L], [N + 1, D], [top, b * d], [top + 2, L]]
      : [[a - c, Math.abs(b - d), "combined-bottoms"], [Math.abs(a - c), L, "kept-old-tops"], [top + 1, L], [top - 1, L], [N + 1, D], [top, b * d], [top + 2, L]];
    return { title: `What is ${a}/${b} ${op} ${c}/${d} in simplest form?`, speak: `What is ${fw(a, b)} ${plus ? "plus" : "minus"} ${fw(c, d)}, in simplest form?`,
      body: big(`${V.frac(a, b)} ${op} ${V.frac(c, d)} = ${BOX}`),
      answers: fracAns([N, D], wrongs, 4, 1, true), model: m };
  });

  add("m5_fracWhole", "Multiply a fraction by a whole number", [5], "CA", true, () => {
    const m = M("fraction");
    if (Math.random() < 0.55) {
      let w, n, d; do { w = R(2, 9); d = pick([3, 4, 5, 6, 8, 10]); n = R(1, d - 1); } while ((w * n) % d === 0);
      const P = w * n, [N, D] = low([P, d]);
      let end = m.step("frac", [m.step("×", [m.text(w), m.text(n)], "Multiply the top: #."), m.text(d)], "Keep the bottom: @.", { r: { n: P, d } });
      if (D < d) end = m.step("simplest", [end], `${P}/${d} = @.`, { r: { n: N, d: D }, ask: "Divide the top and the bottom by the same number, as far as you can." });
      if (N > D) m.step("mixed", [end], `@ is the same as ${Math.floor(N / D)} ${N % D}/${D}.`, { r: { n: N, d: D }, ask: "Is it more than one whole?" });
      return { title: `What is ${w} × ${n}/${d} in simplest form?`, speak: `What is ${w} times ${fw(n, d)}, in simplest form?`, body: big(`${w} × ${V.frac(n, d)} = ${BOX}`),
        answers: fracAns([N, D], [[P, w * d, "multiplied-bottom"], [n, w * d, "multiplied-bottom"], [w + n, d, "added-factors"], [P + 1, d], [P - 1, d]], 4, 1, true), model: m };
    }
    const d = pick([2, 3, 4, 5, 6, 8, 10]), n = R(1, d - 1), j = R(2, 9), W = d * j, ans = n * j;
    const X = m.text(n), one = m.step("÷", [m.text(W), m.text(d)], `Split ${W} into ${d} equal parts: #.`); if (n > 1) m.step("×", [X, one], `Take ${n} of the parts: #.`);
    return { title: `What is ${n}/${d} of ${W}?`, speak: `What is ${fw(n, d)} of ${W}?`, body: big(`${V.frac(n, d)} × ${W} = ${BOX}`),
      answers: num(ans, [j !== ans ? [j, "stopped-early"] : ans + j, n > 1 ? [n * W, "skipped-divide"] : W, [W - ans, "found-the-rest"], ans + n, ans + j], 4), model: m };
  });

  add("m5_decPlace", "Decimal place value and rounding", [5], "NS", true, () => {
    const m = M("placevalue");
    if (Math.random() < 0.55) {
      let s; do { s = `${R(1, 9)}.${R(1, 9)}${R(1, 9)}${R(1, 9)}`; } while (new Set(s.replace(".", "")).size < 4);
      const k = pick([1, 2, 3, 3, 2, 0]), ch = s.replace(".", "")[k], dg = +ch, val = r3(dg / Math.pow(10, k));
      const idx = k === 0 ? 0 : k + 1, others = [0, 1, 2, 3].filter((j) => j !== k).map((j) => [dg / Math.pow(10, j), j ? "wrong-place" : "digit-not-value"]).concat([[dg * 10, "wrong-place"]]);
      m.step("×", [m.digit(m.text(s), -k), m.fact(M.dec(1 / 10 ** k))], `The ${dg} is in the ${["ones", "tenths", "hundredths", "thousandths"][k]} place, so it is worth @.`, { ask: `Which place is the ${dg} in?` });
      return { title: `What is the value of the ${dg} in ${s}?`, speak: `In the number ${s}, what is the value of the digit ${dg}?`,
        body: big([...s].map((c, i) => (i === idx ? hi(c) : c)).join("")),
        answers: num(val, others, 4), model: m };
    }
    let X; do { X = R(1001, 9999); } while (X % 10 === 0);
    const s = (X / 1000).toFixed(3), tenth = Math.random() < 0.55, step = tenth ? 100 : 10;
    // work in thousandths and print every choice with the places asked for: 8.025 to the nearest tenth is 8.0, not 8
    const places = tenth ? 1 : 2, up = X % step >= step / 2, ans = (Math.floor(X / step) + (up ? 1 : 0)) * step, txt = (v) => (v / 1000).toFixed(places);
    const wrongs = [up ? ans - step : ans + step, Math.round(X / (step * 10)) * step * 10, ans + 2 * step, ans - 2 * step, ans + 1000, ans - 1000];
    const choice = (v) => ({ text: txt(v), value: v / 1000 }), S = m.text(s), keep = ans % (step * 10) ? "" : `Keep the 0 to show the ${tenth ? "tenths" : "hundredths"} place.`;
    const nd = m.step("digit", [S, m.digit(S, -places - 1)], `Look at the next place to the right: @. ${up ? "It is 5 or more, so round up" : "It is less than 5, so round down"}.`, { r: Math.floor(X / (step / 10)) % 10, ask: "Look at the next place to the right. Is it 5 or more?" }); m.fact(5); m.fact(0);
    m.step("round", [S, nd, m.fact(M.dec(step / 1000))], `${s} rounds to @.`, { r: txt(ans), more: keep });
    return { title: `Round ${s} to the nearest ${tenth ? "tenth" : "hundredth"}.`, speak: `Round ${s} to the nearest ${tenth ? "tenth" : "hundredth"}.`,
      body: big(s), answers: pickAns(choice(ans), wrongs.map((v, i) => [v, choice(v), ["rounded-wrong-way", "rounded-wrong-place"][i]]).filter((v) => v[0] > 0 && v[0] !== ans).map((v) => why(v[1], v[2])), 4, 1), model: m };
  });

  add("m5_decOps", "Decimal operations", [5], "CA", true, () => {
    const t = pick(["add", "add", "sub", "sub", "pow", "mul"]), m = M("arith");
    /** Both numbers with the same number of places, then the sum. */
    const lineUp = (x, op, y) => {
      const list = [x, y].map((v) => m.text(M.dec(v))), size = (v) => (String(v).split(".")[1] || "").length, most = Math.max(size(x), size(y)); m.setup(op, ...list);
      const same = list.map((q) => (size(q.value) === most ? q : m.step("pad", [q], `Line up the decimal points. Write ${q.value} as @.`, { r: (+q.value).toFixed(most), ask: `Line up the decimal points. Write ${q.value} with ${most === 1 ? "one place" : "two places"}.` })));
      m.step(op, same, same.some((q) => q.op) ? "#." : "Line up the decimal points: #.");
    };
    if (t === "add") {
      const A = R(101, 999), B = R(11, 99), ans = (A + B * 10) / 100, [x, y] = Math.random() < 0.5 ? [A / 100, B / 10] : [B / 10, A / 100]; lineUp(x, "+", y);
      return { title: `What is ${x} + ${y}?`, speak: `What is ${x} plus ${y}?`, body: big(`${x} + ${y} = ${BOX}`, "clamp(44px,7vh,90px)"),
        answers: num(ans, [[jam(x, y), "not-lined-up"], ans + 0.1, ans - 0.1, ans + 1, ans + 0.01], 4), model: m };
    }
    if (t === "sub") {
      const A10 = R(31, 99), B100 = R(101, A10 * 10 - 1), ans = (A10 * 10 - B100) / 100; lineUp(A10 / 10, "−", B100 / 100);
      return { title: `What is ${A10 / 10} − ${B100 / 100}?`, speak: `What is ${A10 / 10} minus ${B100 / 100}?`, body: big(`${A10 / 10} − ${B100 / 100} = ${BOX}`, "clamp(44px,7vh,90px)"),
        answers: num(ans, [[absCols(A10 * 10, B100) / 100, "flipped-digits"], ans + 0.1, ans - 0.1, ans + 1, ans - 0.01], 4), model: m };
    }
    if (t === "pow") {
      const X = R(11, 999), x = X / 100, p = pick([10, 100, 1000, 0.1]), ans = r3((X * (p === 0.1 ? 1 : p)) / (p === 0.1 ? 1000 : 100));
      const opT = p === 0.1 ? "÷ 10" : `× ${fmt(p)}`, opS = p === 0.1 ? "divided by 10" : `times ${p}`;
      const far = Math.log10(p === 0.1 ? 10 : p), move = `each digit ${far} ${pl(far, "place")} to the`; m.fact(far);
      m.step(p === 0.1 ? "÷" : "×", [m.text(M.dec(x)), m.text(p === 0.1 ? 10 : p)], p === 0.1 ? `Dividing by 10 moves ${move} right: #.` : `Multiplying by ${fmt(p)} moves ${move} left: #.`);
      return { title: `What is ${x} ${opT}?`, speak: `What is ${x} ${opS}?`, body: big(`${x} ${opT} = ${BOX}`, "clamp(44px,7vh,90px)"),
        answers: num(ans, [[ans * 10, "point-misplaced"], [Math.abs(r3(ans / 10) * 10 - ans) > 1e-9 ? NaN : ans / 10, "point-misplaced"], x, [ans * 100, "point-misplaced"]], 4), model: m };
    }
    const x = R(2, 9) / 10, w = R(2, 9), ans = r3(x * w), Y = m.text(M.dec(x)), t10 = m.fact(10), tenths = m.step("×", [Y, t10], `${x} is @ tenths.`);
    m.step("÷", [m.step("×", [tenths, m.text(w)], "# tenths."), t10], `That is @.`, { ask: "How do you write that many tenths?" });
    return { title: `What is ${x} × ${w}?`, speak: `What is ${x} times ${w}?`, body: big(`${x} × ${w} = ${BOX}`, "clamp(44px,7vh,90px)"),
      answers: num(ans, [[ans / 10, "point-misplaced"], [ans * 10, "point-misplaced"], [x + w, "added-factors"], ans + 0.1], 4), model: m };
  });

  add("m5_order", "Order of operations", [5], "CA", true, () => {
    const f = R(1, 7), m = M("arith"), t = m.text, first = { "×": "Multiply first: #.", "÷": "Divide first: #.", p: "Parentheses first: #." };
    let expr, say, ans, wrongs;
    if (f === 1) { const a = R(2, 12), b = R(2, 9), c = R(2, 9); ans = a + b * c; expr = `${a} + ${b} × ${c}`; say = `${a} plus ${b} times ${c}`; wrongs = [[(a + b) * c, "left-to-right"]]; m.step("+", [t(a), m.step("×", [t(b), t(c)], first["×"])], "Then #."); }
    else if (f === 2) { const a = R(2, 9), b = R(2, 9), c = R(2, 9); ans = (a + b) * c; expr = `(${a} + ${b}) × ${c}`; say = `open parenthesis ${a} plus ${b} close parenthesis, times ${c}`; wrongs = [[a + b * c, "ignored-parentheses"]]; m.step("×", [m.step("+", [t(a), t(b)], first.p), t(c)], "Then #."); }
    else if (f === 3) { const b = R(2, 6), c = R(2, 6), a = b * c + R(1, 20); ans = a - b * c; expr = `${a} − ${b} × ${c}`; say = `${a} minus ${b} times ${c}`; wrongs = [[(a - b) * c, "left-to-right"]]; m.step("−", [t(a), m.step("×", [t(b), t(c)], first["×"])], "Then #."); }
    else if (f === 4) { const a = R(2, 9), b = R(2, 9), c = R(2, 9); ans = a * (b + c); expr = `${a} × (${b} + ${c})`; say = `${a} times, open parenthesis ${b} plus ${c} close parenthesis`; wrongs = [[a * b + c, "ignored-parentheses"]]; m.step("×", [t(a), m.step("+", [t(b), t(c)], first.p)], "Then #."); }
    else if (f === 5) { const c = R(2, 9), k = R(2, 9), b = c * k, a = R(2, 20); ans = a + k; expr = `${a} + ${b} ÷ ${c}`; say = `${a} plus ${b} divided by ${c}`; wrongs = [(a + b) % c === 0 ? [(a + b) / c, "left-to-right"] : a + b, a + b - c]; m.step("+", [t(a), m.step("÷", [t(b), t(c)], first["÷"])], "Then #."); }
    else if (f === 6) { const c = R(2, 6), d = R(2, 6), a = R(2, 6), b = R(2, 6); ans = a * b + c * d; expr = `${a} × ${b} + ${c} × ${d}`; say = `${a} times ${b} plus ${c} times ${d}`; wrongs = [[(a * b + c) * d, "left-to-right"]]; m.step("+", [m.step("×", [t(a), t(b)], first["×"]), m.step("×", [t(c), t(d)], "Multiply here too: #.")], "Then add: #."); }
    else { const c = R(2, 9), q = R(2, 9), b = R(1, 9), a = b + c * q; ans = q; expr = `(${a} − ${b}) ÷ ${c}`; say = `open parenthesis ${a} minus ${b} close parenthesis, divided by ${c}`; wrongs = [b % c === 0 ? [a - b / c, "ignored-parentheses"] : a - b, a - b - c]; m.step("÷", [m.step("−", [t(a), t(b)], first.p), t(c)], "Then #."); }
    return { title: `What is ${expr}?`, speak: `What is ${say}?`, body: big(`${expr} = ${BOX}`, "clamp(40px,6.5vh,84px)"),
      answers: num(ans, wrongs.concat([ans + 1, ans - 1, ans + 2, ans + 10]), 4), model: m };
  });

  add("m5_volume", "Volume of rectangular prisms", [5], "M", false, () => {
    const cubes = Math.random() < 0.65, l = cubes ? R(2, 5) : R(3, 12), w = cubes ? R(2, 4) : R(2, 8), h = cubes ? R(2, 4) : R(2, 9), Vol = l * w * h, [unit, uName] = pick(UNITS), m = M("measure"), side = cubes ? m.pic : m.text;
    const layer = m.step("×", [side(l), side(w)], cubes ? "Each layer has # cubes." : "The bottom layer: length times width, #.", { ask: cubes ? "How many cubes are in one layer? #." : "" });
    m.step("×", [layer, side(h)], cubes ? `There are ${h} layers: #.` : "Then times the height: #.", { ask: cubes ? "Multiply by the number of layers: #." : "" });
    return { title: `What is the volume in cubic ${cubes ? "units" : uName}?`,
      speak: cubes ? "How many unit cubes make this box? What is its volume?" : `What is the volume of the box in cubic ${uName}?`,
      body: cubes ? V.prism(l, w, h) : V.prism(l, w, h, { cubes: false, labels: true, unit, size: Math.min(26, 220 / (l + w)) }),
      answers: num(Vol, [[l * w, "stopped-early"], [l + w + h, "added-sides"], [l * w * (h - 1), "one-layer-off"], [l * w * (h + 1), "one-layer-off"], [2 * (l * w + l * h + w * h), "surface-for-volume"]], 4), model: m };
  });

  const CONV = [["feet", "foot", "inches", 12], ["yards", "yard", "feet", 3], ["yards", "yard", "inches", 36], ["meters", "meter", "centimeters", 100],
    ["centimeters", "centimeter", "millimeters", 10], ["kilometers", "kilometer", "meters", 1000], ["kilograms", "kilogram", "grams", 1000],
    ["liters", "liter", "milliliters", 1000], ["hours", "hour", "minutes", 60], ["minutes", "minute", "seconds", 60], ["pounds", "pound", "ounces", 16],
    ["gallons", "gallon", "quarts", 4], ["days", "day", "hours", 24], ["weeks", "week", "days", 7]];
  add("m5_convert", "Measurement conversions", [4, 5], "M", true, (g) => {
    const [bigU, one, small, f] = pick(g >= 5 ? CONV : CONV.filter((c) => c[3] !== 36)), n = R(2, 9), S = n * f, sz = "clamp(34px,5.4vh,64px)", m = M("measure"), F = m.fact(f), know = `1 ${one} = ${fmt(f)} ${small}. `; m.fact(1);
    if (g >= 5 && Math.random() < 0.3) {
      m.step("÷", [m.text(S), F], `${know}#, so it is @ ${bigU}.`);
      return { title: `${fmt(S)} ${small} = how many ${bigU}?`, speak: `How many ${bigU} are in ${S} ${small}?`, body: big(`${fmt(S)} ${small} = ${BOX} ${bigU}`, sz),
        answers: num(n, [S * f < 100000 ? [S * f, "converted-wrong-way"] : n + 2, [n + 1, "off-by-one"], [n - 1, "off-by-one"], S - f, n * 10], 4), model: m };
    }
    m.step("×", [m.text(n), F], `${know}#, so it is @ ${small}.`);
    return { title: `${n} ${bigU} = how many ${small}?`, speak: `How many ${small} are in ${n} ${bigU}?`, body: big(`${n} ${bigU} = ${BOX} ${small}`, sz),
      answers: num(S, [[n * (f === 10 ? 100 : 10), "wrong-unit-fact"], [n + f, "added-factors"], [S + f, "one-group-off"], [S - f, "one-group-off"], [f, "one-unit-only"]], nCh(g)), model: m };
  });

  /* =================================== Word problems ===================================
     One skill per grade, so that a teacher can switch them on and off per grade. The stories are in js/skills/gen/word_*.js,
     which SD.Q fetches when a child is about to need them (Q.loadWords). Card only: a story does not fit on a sled gate. */
  ["Word problems within 20", "Word problems within 100", "Word problems with + − × ÷", "Word problems with bigger numbers", "Word problems with decimals and big numbers"].forEach((name, i) =>
    add(`m${i + 1}_words`, name, [i + 1], "CA", false, (g, size) => (SD.Words && SD.Words.ready() ? SD.Words.make(g, size) : null), { files: true, ready: () => !!(SD.Words && SD.Words.ready()) }));

  /* =================================== Data & Graphs (L-20, Q-18) ===================================
     Crisp SVG bar-graph and winter picture-graph question generator (K-5 scaled) with full accessible
     aria-label summaries, read-aloud data descriptions, unique choices, and verified step models.
     Exported as SD.DataGraph and SD.Q.makeDataGraph without altering Q.realSkills() (85 IN-2023 skills). */
  const DATA_THEMES = [
    { title: "Winter Gear Found", unit: "items", icon: "mitten", labels: ["Snowmen", "Mittens", "Hats", "Sleds"], icons: ["snowman", "mitten", "hat", "sled"], noun: "snow items" },
    { title: "Warm Drinks Served", unit: "cups", icon: "cocoa", labels: ["Cocoa", "Cider", "Milk", "Tea"], icons: ["cocoa", "cocoa", "cocoa", "cocoa"], noun: "cups of cocoa and drinks", askTotal: "How many cups were served in all?" },
    { title: "Bakery Cookies Sold", unit: "cookies", icon: "cookie", labels: ["Monday", "Tuesday", "Wednesday", "Thursday"], icons: ["cookie", "cookie", "cookie", "cookie"], noun: "cookies" },
    { title: "Snowflakes Spotted", unit: "snowflakes", icon: "flake", labels: ["Morning", "Noon", "Afternoon", "Evening"], icons: ["flake", "flake", "flake", "flake"], noun: "snowflakes" },
    { title: "Pine Trees Counted", unit: "trees", icon: "tree", labels: ["Park", "Hill", "Pond", "Trail"], icons: ["tree", "tree", "tree", "tree"], noun: "pine trees" },
    { title: "Stars Earned", unit: "stars", icon: "star", labels: ["Mia", "Leo", "Ava", "Sam"], icons: ["star", "star", "star", "star"], noun: "stars" },
    { title: "Sled Rides Taken", unit: "rides", icon: "sled", labels: ["North Hill", "Oak Lane", "Park Slope", "Pine Ridge"], icons: ["sled", "sled", "sled", "sled"], noun: "sled rides" },
    { title: "Winter Cocoa Cups", unit: "cups", icon: "cocoa", labels: ["North", "South", "East", "West"], icons: ["cocoa", "cocoa", "cocoa", "cocoa"], noun: "cups of cocoa", askTotal: "Total cups of cocoa across all cabins?" }
  ];

  function dgKindsFor(grade) {
    const g = grade === "K" ? 0 : Math.max(1, Math.min(5, Number(grade) || 3));
    if (g === 0) return ["most", "fewest", "total"];
    if (g === 1) return ["most", "fewest", "total", "more_than"];
    if (g === 2) return ["most", "fewest", "total", "more_than", "fewer_than"];
    if (g === 3) return ["read_scaled", "total", "more_than", "most", "fewest"];
    return ["read_scaled", "total", "more_than", "compare_pair", "difference_extreme"];
  }

  /** Pick `count` distinct positive integer counts for a graph so max and min are unique. */
  function dgCounts(count, lo, hi, scale) {
    const vals = [];
    for (let tries = 0; tries < 60 && vals.length < count; tries++) {
      const n = R(lo, hi);
      if (!vals.includes(n)) vals.push(n);
    }
    while (vals.length < count) vals.push(vals.length ? vals[vals.length - 1] + 1 : lo);
    return vals.map((c) => c * scale);
  }

  function dgSummary(visual, theme, items, scale) {
    const list = items.map((it) => `${it.label}: ${it.value} ${theme.unit}`).join(", ");
    const keyTxt = visual === "pictureGraph"
      ? (scale > 1 ? ` Key: each picture equals ${scale} ${theme.unit}.` : ` Key: each picture equals 1.`)
      : "";
    return `${visual === "pictureGraph" ? "Picture graph" : "Bar graph"}: ${theme.title}. ${list}.${keyTxt}`;
  }

  function dgMake(grade, opts) {
    opts = opts || {};
    const g = grade === "K" ? 0 : Math.max(1, Math.min(5, Number(grade) || 3));
    const kinds = dgKindsFor(grade);
    const kind = opts.kind && kinds.includes(opts.kind) ? opts.kind : pick(kinds);
    const visual = opts.visual === "barGraph" || opts.visual === "pictureGraph"
      ? opts.visual
      : (kind === "read_scaled" || Math.random() < 0.5 ? "pictureGraph" : "barGraph");
    const theme = opts.theme != null && DATA_THEMES[opts.theme] ? DATA_THEMES[opts.theme] : pick(DATA_THEMES);

    const nBars = g <= 1 ? 3 : (g === 2 ? pick([3, 4]) : 4);
    const scale = visual === "pictureGraph"
      ? (opts.scale || (g <= 2 ? 1 : g === 3 ? pick([2, 5]) : pick([2, 5, 10])))
      : 1;
    const rawLo = g === 0 ? 1 : 2;
    const rawHi = g === 0 ? 5 : g === 1 ? 6 : g === 2 ? (visual === "pictureGraph" ? 7 : 12) : (visual === "pictureGraph" ? 8 : 25);
    const barScale = visual === "barGraph" && g >= 3 ? pick(g === 3 ? [2, 5] : [5, 10]) : 1;
    const effScale = visual === "pictureGraph" ? scale : barScale;
    const values = dgCounts(nBars, rawLo, visual === "barGraph" && g >= 3 ? 10 : rawHi, effScale);
    const pickIdx = shuffle([0, 1, 2, 3]).slice(0, nBars);
    const items = pickIdx.map((li, i) => ({
      label: theme.labels[li],
      value: values[i],
      icon: theme.icons[li],
      color: [V.colors.RED, V.colors.SKY, V.colors.GREEN, V.colors.SUN][i % 4]
    }));

    const alt = dgSummary(visual, theme, items, visual === "pictureGraph" ? scale : 1);
    const body = visual === "pictureGraph"
      ? V.pictureGraph(items, { title: theme.title, scale, unit: theme.unit, icon: theme.icon, label: alt })
      : V.barGraph(items, { title: theme.title, unit: theme.unit, step: barScale, showValues: g <= 2, label: alt });
    const choiceCount = g <= 2 ? 3 : 4;
    const m = M(kind === "most" || kind === "fewest" ? "compare" : "arith");

    let title = "", askSpeak = "", answers = [];
    if (kind === "most" || kind === "fewest") {
      const sorted = items.slice().sort((a, b) => (kind === "most" ? b.value - a.value : a.value - b.value));
      const best = sorted[0], other = sorted[sorted.length - 1];
      title = kind === "most" ? "Which bar has the most?" : "Which bar has the fewest?";
      if (visual === "pictureGraph") title = kind === "most" ? "Which row has the most?" : "Which row has the fewest?";
      askSpeak = kind === "most" ? "Which one has the most?" : "Which one has the fewest?";
      const op = kind === "most" ? "more" : "fewer";
      m.step(op, [m.text(best.value), m.text(other.value)], `${best.label} has ${best.value}, ${kind === "most" ? "more" : "fewer"} than every other choice (${best.value} vs ${other.value}).`, { r: best.value, ask: `Compare each value. Which one is the ${kind === "most" ? "greatest" : "least"}?` });
      answers = pickAns({ text: best.label }, sorted.slice(1).map((x) => ({ text: x.label })), choiceCount);
    } else if (kind === "read_scaled") {
      const target = pick(items);
      const pics = target.value / scale;
      title = `How many ${theme.unit} does ${target.label} show?`;
      askSpeak = title;
      if (visual === "pictureGraph" && scale > 1) {
        m.step("×", [m.pic(pics), m.fact(scale)], `${target.label} shows ${pics} ${pl(pics, "picture")}, and each picture equals ${scale}: # ${theme.unit}.`, { ask: `Count the pictures for ${target.label}, then use the key.` });
        answers = num(target.value, [[pics, "stopped-early"], [target.value + scale, "one-group-off"], [Math.max(1, target.value - scale), "one-group-off"], [pics + scale, "added-factors"]], choiceCount);
      } else {
        m.step("read", [m.text(target.value)], `Read the bar for ${target.label}: it reaches @ ${theme.unit}.`, { r: target.value, ask: `Follow the top of the ${target.label} bar to the scale.` });
        answers = num(target.value, [[target.value + effScale, "wrong-jump"], [Math.max(1, target.value - effScale), "wrong-jump"], [target.value + 1, "off-by-one"], [Math.max(1, target.value - 1), "off-by-one"]], choiceCount);
      }
    } else if (kind === "total") {
      const tot = items.reduce((s, x) => s + x.value, 0);
      title = theme.askTotal || `How many ${theme.unit} in all?`;
      askSpeak = title;
      const qs = items.map((x) => m.text(x.value));
      m.step("+", qs, `Add all the values: # ${theme.unit}.`, { ask: "Add each value together." });
      const largest = Math.max.apply(null, items.map((x) => x.value));
      answers = num(tot, [[tot - items[items.length - 1].value, "stopped-early"], [tot + 1, "off-by-one"], [Math.max(1, tot - 1), "off-by-one"], [tot + effScale, "one-group-off"], [largest, "story-number"]], choiceCount);
    } else if (kind === "compare_pair") {
      const [a, b, c] = shuffle(items.slice()).slice(0, 3);
      let x = a, y = b, z = c;
      if (x.value + y.value <= z.value) { const s = [a, b, c].sort((p, q) => q.value - p.value); x = s[0]; y = s[1]; z = s[2]; }
      const sumXY = x.value + y.value, diff = sumXY - z.value;
      title = `How many more ${x.label} and ${y.label} combined than ${z.label}?`;
      askSpeak = title;
      const s1 = m.step("+", [m.text(x.value), m.text(y.value)], `First add ${x.label} and ${y.label}: #.`);
      m.step("−", [s1, m.text(z.value)], `Now subtract ${z.label}: # more ${theme.unit}.`);
      answers = num(diff, [[sumXY, "stopped-early"], [sumXY + z.value, "added-at-end"], [diff + 1, "off-by-one"], [Math.max(1, diff - 1), "off-by-one"], [Math.abs(x.value - z.value), "skipped-first-step"]], choiceCount);
    } else if (kind === "difference_extreme") {
      const sorted = items.slice().sort((a, b) => b.value - a.value);
      const hi = sorted[0], lo = sorted[sorted.length - 1], diff = hi.value - lo.value;
      title = `How many more ${theme.unit} does the most have than the fewest?`;
      askSpeak = title;
      m.step("−", [m.text(hi.value), m.text(lo.value)], `Subtract the fewest (${lo.label}: ${lo.value}) from the most (${hi.label}: ${hi.value}): # ${theme.unit}.`);
      answers = num(diff, [[hi.value + lo.value, "added"], [hi.value, "story-number"], [diff + effScale, "one-group-off"], [diff + 1, "off-by-one"], [Math.max(1, diff - 1), "off-by-one"]], choiceCount);
    } else {
      // more_than / fewer_than
      const pairs = shuffle(items.slice());
      let a = pairs[0], b = pairs[1];
      if (a.value < b.value) { const t = a; a = b; b = t; }
      const diff = a.value - b.value;
      title = kind === "fewer_than"
        ? `How many fewer ${b.label} than ${a.label}?`
        : `How many more ${a.label} than ${b.label}?`;
      askSpeak = title;
      m.step("−", [m.text(a.value), m.text(b.value)], `Compare ${a.label} (${a.value}) and ${b.label} (${b.value}): #.`);
      answers = num(diff, [[a.value + b.value, "put-together"], [diff + 1, "off-by-one"], [Math.max(1, diff - 1), "off-by-one"], [diff + effScale, "one-group-off"], [a.value, "story-number"]], choiceCount);
    }

    const model = m.end();
    const explainRaw = M.explain(model);
    const explain = esc(explainRaw);
    const explainSay = sayify(explain);
    const finalAnswers = answers.map((a) => {
      if (a.why && !a.feedback && M.TAGS[a.why]) a.feedback = M.TAGS[a.why];
      return a;
    });
    const finalKey = finalAnswers.find((a) => a.correct);
    // Ensure explanation explicitly names the winning label for most/fewest
    const safeExplain = (kind === "most" || kind === "fewest") && finalKey && !explainRaw.includes(finalKey.text)
      ? `${finalKey.text} has ${model.answer}. ${explain}`
      : M.glue(explain);
    return {
      subject: "math",
      group: GROUP.DA,
      inWorld: false,
      visual,
      kind,
      scale: visual === "pictureGraph" ? scale : barScale,
      alt,
      title,
      speak: sayify(`${alt} ${askSpeak}`),
      body,
      answers: finalAnswers,
      model,
      explain: safeExplain,
      explainSay: sayify(safeExplain)
    };
  }

  SD.DataGraph = {
    make: dgMake,
    kindsFor: dgKindsFor,
    themes: DATA_THEMES
  };
  Q.makeDataGraph = dgMake;

})(window.SD);

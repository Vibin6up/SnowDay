/* Snow Day skills: Math, grades 1-5 (DESIGN_v2 6.2 and the Math column of the section 7 matrix). Card C2.
   40 skills. Ids "m<grade>_<name>"; standard codes use the 2023 Indiana domains NS, CA, G, M, DA.
   Wrong answers are likely mistakes (forgot to regroup, off by one group, reversed digits, wrong place, added instead of
   multiplied). Pictures come from SD.Vis (js/core/visuals.js). Every skill's make(grade) is checked by
   `node tools/check_skills.mjs js/skills/math.js`.
   The add() wrapper clamps the grade into the skill's grades, turns symbols in speak into words and fills explainSay. */
(function (SD) {
  "use strict";
  const U = SD.U, Q = SD.Q, V = SD.Vis;
  if (!U || !Q || !V) return;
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
  function noCarry(a, b) { let r = 0, p = 1; while (a > 0 || b > 0) { r += ((a % 10 + b % 10) % 10) * p; a = Math.floor(a / 10); b = Math.floor(b / 10); p *= 10; } return r; }
  function absCols(a, b) { let r = 0, p = 1; while (a > 0 || b > 0) { r += Math.abs(a % 10 - b % 10) * p; a = Math.floor(a / 10); b = Math.floor(b / 10); p *= 10; } return r; }

  /** Numeric answers: Q.opts with rounding and finite candidates only. */
  const num = (ans, cands, n) => Q.opts(r3(ans), cands.filter((v) => Number.isFinite(v) && v >= 0).map(r3), n || 3);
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
    20: "twentieth", 21: "twenty-first", 22: "twenty-second", 23: "twenty-third", 24: "twenty-fourth", 100: "hundredth", 1000: "thousandth" };
  const ordPl = (d) => (d === 2 ? "halves" : ORD[d] + "s");
  /** Fraction in words for read-aloud: "3 fourths", "1 half". */
  function fw(n, d) {
    if (d === 1) return String(n);
    if (!ORD[d]) return `${n} over ${d}`;
    return `${n} ${n === 1 ? ORD[d] : ordPl(d)}`;
  }
  const fa = (n, d) => ({ text: `${n}/${d}`, html: V.frac(n, d), say: fw(n, d) });
  const low = (w) => { const g = gcd(w[0], w[1]); return [w[0] / g, w[1] / g]; };
  /** Fraction answers: wrong ones with a zero/invalid part, or worth the same as the right one or as another wrong one
      (1/1 and 2/2), are dropped. simple: every choice is in simplest form, so the form never gives the answer away. */
  function fracAns(c, wrongs, n, keep, simple) {
    const spare = [[c[0], c[1] + 1], [c[0], c[1] + 2], [c[0], c[1] + 3], [c[0] + 1, c[1]]], vals = [c[0] / c[1]], ok = [];
    wrongs.concat(spare).forEach((w) => {
      if (!w || (spare.includes(w) && ok.length >= n - 1)) return;
      if (!(w[0] > 0 && w[1] > 0 && Number.isInteger(w[0]) && Number.isInteger(w[1]))) return;
      const v = w[0] / w[1], x = simple ? low(w) : w;
      if ((simple && x[1] === 1) || vals.some((y) => Math.abs(y - v) < 1e-9)) return;
      vals.push(v); ok.push(x);
    });
    return pickAns(fa(c[0], c[1]), ok.map((w) => fa(w[0], w[1])), n, keep);
  }
  /** ", which is the same as 1 5/12" for a fraction over one whole, else "". */
  const asMixed = (n, d) => (n > d && n % d ? `, which is the same as ${Math.floor(n / d)} ${n % d}/${d}` : "");

  /* time and money */
  const nx = (h) => (h % 12) + 1, pv = (h) => ((h + 10) % 12) + 1;
  const T = (h, m) => `${h}:${String(m).padStart(2, "0")}`;
  const timeSay = (h, m) => (m === 0 ? `${h} o'clock` : m < 10 ? `${h} oh ${m}` : `${h} ${m}`);
  const ta = (h, m) => ({ text: T(h, m), say: timeSay(h, m) });
  const cents = (c) => (c >= 100 ? "$" + (c / 100).toFixed(2) : c + "¢");
  const centsSay = (c) => (c >= 100 ? `${Math.floor(c / 100)} ${pl(Math.floor(c / 100), "dollar")}${c % 100 ? ` and ${c % 100} ${pl(c % 100, "cent")}` : ""}` : `${c} ${pl(c, "cent")}`);
  function moneyAns(c, cands, n) { return num(c, cands, n).map((a) => ({ text: cents(a.value), value: a.value, say: centsSay(a.value), correct: a.correct })); }
  const COINV = { p: 1, n: 5, d: 10, q: 25 };
  const runCount = (list) => { let t = 0; return list.map((k) => (t += COINV[k])); };

  /** Words for read-aloud: drops tags, reads symbols, fractions, remainders and cents as words. */
  function sayify(s) {
    return String(s).replace(/<[^>]*>/g, " ").replace(/&lt;/g, " is less than ").replace(/&gt;/g, " is greater than ").replace(/&amp;/g, " and ")
      .replace(/(\d+)\s*R(\d+)/g, "$1 remainder $2").replace(/(\d) (?=\d+\/\d)/g, "$1 and ").replace(/(\d+)\/(\d+)/g, (m, a, b) => fw(+a, +b))
      .replace(/(\d+)¢/g, (m, a) => a + (a === "1" ? " cent" : " cents"))
      .replace(/×/g, " times ").replace(/÷/g, " divided by ").replace(/−/g, " minus ").replace(/\s\+\s/g, " plus ").replace(/\s=\s/g, " equals ")
      .replace(/\s+([,.?!])/g, "$1").replace(/\s+/g, " ").trim();
  }

  /* compare signs, always in the same order */
  function signAns(sym) {
    return [["<", "less than"], ["=", "equal to"], [">", "greater than"]].map(([t, s]) => (t === sym ? { text: t, say: s, correct: true } : { text: t, say: s }));
  }
  const symOf = (x, y) => (x < y ? "<" : x > y ? ">" : "=");
  const symHtml = (s) => (s === "<" ? "&lt;" : s === ">" ? "&gt;" : "=");

  const GROUP = { NS: "Number Sense", CA: "Computation & Algebraic Thinking", G: "Geometry", M: "Measurement", DA: "Data Analysis" };
  const STD = {
    m1_add20: "IN 1.CA.1",
    m1_sub20: "IN 1.CA.1",
    m1_tensones: "IN 1.NS.2",
    m1_compare: "IN 1.NS.4",
    m1_time: "IN 1.M.2",
    m1_coins: "IN 1.M.3",
    m1_shapes: "IN 1.G.1",
    m2_add100: "IN 2.CA.1",
    m2_sub100: "IN 2.CA.1",
    m2_skip: "IN 2.NS.1",
    m2_placevalue: "IN 2.NS.4",
    m2_time5: "IN 2.M.5",
    m2_coins: "IN 2.M.7",
    m2_arrays: "IN 2.CA.5",
    m3_addsub: "IN 3.CA.1",
    m3_mult: "IN 3.CA.5",
    m3_div: "IN 3.CA.5",
    m3_round: "IN 3.NS.6",
    m3_fractions: "IN 3.NS.2",
    m3_area: "IN 3.M.6",
    m3_perimeter: "IN 3.M.7",
    m3_time1: "IN 3.M.3",
    m4_addsub: "IN 4.CA.1",
    m4_mult: "IN 4.CA.1",
    m4_divrem: "IN 4.CA.2",
    m4_factors: "IN 4.CA.4",
    m4_fracEquiv: "IN 4.NS.3",
    m4_fracCompare: "IN 4.NS.4",
    m4_fracAddLike: "IN 4.CA.6",
    m4_decimals: "IN 4.NS.5",
    m4_angles: "IN 4.G.2",
    m5_mult: "IN 5.CA.2",
    m5_div: "IN 5.CA.1",
    m5_fracUnlike: "IN 5.CA.3",
    m5_fracWhole: "IN 5.CA.5",
    m5_decPlace: "IN 5.NS.5",
    m5_decOps: "IN 5.CA.9",
    m5_order: "IN 5.CA.11",
    m5_volume: "IN 5.M.4",
    m5_convert: "IN 5.M.1"
  };
  function add(id, name, grades, dom, inWorld, make) {
    const lo = Math.min.apply(null, grades), top = Math.max.apply(null, grades);
    Q.addSkill({
      id, name, subject: "math", grades, standard: STD[id] || `IN ${grades[0]}.${dom}`, group: GROUP[dom], inWorld,
      make(grade) {
        const q = make(Math.max(lo, Math.min(top, grade || lo)));
        q.speak = sayify(q.speak || q.title);
        if (!q.explainSay) q.explainSay = sayify(q.explain);
        return q;
      }
    });
  }

  /* =================================== Grade 1 =================================== */
  add("m1_add20", "Add within 20", [1, 2], "CA", true, (g) => {
    let a = g <= 1 ? R(2, 9) : R(3, 10), b = g <= 1 ? R(1, Math.min(9, 18 - a)) : R(2, 10);
    if (Math.random() < 0.5) { const t = a; a = b; b = t; }
    const s = a + b;
    const how = s > 10 && a < 10 && b < 10 ? `${a} and ${10 - a} make 10, and ${b - (10 - a)} more makes ${s}.` : `Start at ${a} and count on ${b}.`;
    return { title: `What is ${a} + ${b}?`, speak: `What is ${a} plus ${b}?`,
      body: row(V.tenFrames(a, b), big(`${a} + ${b} = ${BOX}`)),
      answers: num(s, [s + 1, s - 1, Math.abs(a - b), s + 2, s - 2], 3), explain: `${a} + ${b} = ${s}. ${how}` };
  });

  add("m1_sub20", "Subtract within 20", [1, 2], "CA", true, (g) => {
    const a = g <= 1 ? R(6, 18) : R(10, 20), b = R(2, Math.min(g <= 1 ? 9 : 10, a - 1)), d = a - b, o = a - 10;
    const pic = a > 10 ? V.tenFrames(10, o, { cross: b, same: true }) : V.tenFrame(a, { cross: b });
    const how = a > 10 && b > o ? `Take ${o} to get to 10, then ${b - o} more to get ${d}.` : `Take away ${b} and count what is left.`;
    return { title: `What is ${a} − ${b}?`, speak: `What is ${a} minus ${b}?`, body: row(pic, big(`${a} − ${b} = ${BOX}`)),
      answers: num(d, [d + 1, d - 1, a > 10 && b > o ? 10 + Math.abs(o - b) : d + 2, a + b], 3), explain: `${a} − ${b} = ${d}. ${how}` };
  });

  add("m1_tensones", "Tens and ones", [1], "NS", true, () => {
    const t = R(1, 9), o = R(0, 9), n = t * 10 + o;
    if (Math.random() < 0.6) {
      return { title: `${t} ${pl(t, "ten")} and ${o} ${pl(o, "one")} make what number?`, speak: `${t} ${pl(t, "ten")} and ${o} ${pl(o, "one")}. What number is that?`,
        body: row(V.base10(0, t, o, { vh: 20 }), big(`= ${BOX}`)),
        answers: num(n, [o ? o * 10 + t : n + 1, t + o, n + 10, n - 10, n + 1], 3), explain: `${t} ${pl(t, "ten")} is ${t * 10}. ${t * 10} and ${o} more is ${n}.` };
    }
    return { title: `How many tens are in ${n}?`, speak: `How many tens are in ${n}?`, body: row(V.base10(0, t, o, { vh: 20 }), big(String(n))),
      answers: num(t, [o, n, t + 1, t - 1], 3), explain: `${n} is ${t} ${pl(t, "ten")} and ${o} ${pl(o, "one")}.` };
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
    const sym = symOf(a, b), word = { "<": "is less than", ">": "is greater than", "=": "is equal to" }[sym];
    let why = "";
    if (sym === "=") why = `Both numbers are ${a}.`;
    else {
      const sa = String(a), sb = String(b), names = sa.length === 3 ? ["hundreds", "tens", "ones"] : ["tens", "ones"],
        count = (dg, k) => `${dg} ${pl(+dg, names[k].slice(0, -1))}`;
      const i = [...sa].findIndex((c, k) => c !== sb[k]);
      why = `${i > 0 ? "The " + names.slice(0, i).join(" and ") + " are the same. " : ""}${count(sa[i], i)} ${sa[i] < sb[i] ? "is less than" : "is more than"} ${count(sb[i], i)}.`;
    }
    return { title: `Compare ${a} and ${b}.`, speak: `Is ${a} less than, equal to, or greater than ${b}?`, body: big(`${a} ${BOX} ${b}`),
      answers: signAns(sym), explain: `${why} So ${a} ${symHtml(sym)} ${b}.`, explainSay: `${why} So ${a} ${word} ${b}.` };
  });

  add("m1_time", "Time to the hour and half hour", [1], "M", false, () => {
    const h = R(1, 12), m = pick([0, 30]);
    const wrongs = m === 30 ? [ta(nx(h), 30), ta(h, 0), ta(pv(h), 30)] : [ta(h, 30), ta(nx(h), 0), ta(pv(h), 0)];
    const explain = m === 0 ? `The short hand points to ${h} and the long hand points to 12. It is ${h} o'clock.`
      : `The long hand points to 6, so it is half past. The short hand is just past ${h}, so it is ${T(h, 30)}.`;
    return { title: "What time is it?", speak: "What time does the clock show?", body: V.clock(h, m),
      answers: pickAns(ta(h, m), wrongs, 3, m === 30 ? 1 : 0), explain, explainSay: explain.replace(T(h, 30), timeSay(h, 30)) };
  });

  add("m1_coins", "Pennies, nickels and dimes", [1], "M", false, () => {
    const r = Math.random();
    if (r < 0.6) {
      let d, n, p;
      do { d = R(0, 3); n = R(0, 2); p = R(0, 5); } while (d + n + p < 2 || d + n === 0);
      const list = [].concat(Array(d).fill("d"), Array(n).fill("n"), Array(p).fill("p")), tot = 10 * d + 5 * n + p;
      return { title: "How much money is this?", speak: "How much money is this? Count the coins.", body: V.coins(list),
        answers: moneyAns(tot, [d + n + p, 5 * d + 10 * n + p, tot + 1, tot - 1, tot + 5, tot - 5], 3),
        explain: `Count on: ${runCount(list).join(", ")}. That makes ${tot}¢.` };
    }
    const names = { p: "penny", n: "nickel", d: "dime" }, k = pick(["p", "n", "d"]);
    if (r < 0.8) {
      return { title: "What is this coin called?", speak: "What is the name of this coin?", body: V.coins([k], { h: 150 }),
        answers: pickAns({ text: names[k] }, ["p", "n", "d"].filter((x) => x !== k).map((x) => ({ text: names[x] })), 3),
        explain: `This coin is worth ${COINV[k]}¢. It is a ${names[k]}.` };
    }
    return { title: `How much is a ${names[k]} worth?`, speak: `How much is a ${names[k]} worth?`, body: big(`1 ${names[k]} = ${BOX}`, "clamp(44px,7vh,84px)"),
      answers: moneyAns(COINV[k], [1, 5, 10, 25].filter((v) => v !== COINV[k]), 3), explain: `A ${names[k]} is worth ${COINV[k]}¢.` };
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
    const r = Math.random();
    if (r < 0.25 && sides) {
      return { title: "How many sides does this shape have?", speak: "How many sides does this shape have?", body: V.shape(name, { rot }),
        answers: num(sides, [sides + 1, sides - 1, sides + 2], 3), explain: `Count the straight sides: ${sides}. ${about}` };
    }
    if (r < 0.55) {
      const pic = (n) => V.shape(n, { h: 96 });
      return { title: `Which one is ${article(name)}?`, speak: `Which one is ${article(name)}?`, speakChoices: false,
        answers: pickAns({ text: name, html: pic(name) }, LOOKALIKE[name].filter((n) => !isAlso(n, name)).slice(0, 3).map((n) => ({ text: n, html: pic(n) })), 3), explain: about };
    }
    return { title: "What shape is this?", speak: "What shape is this?", body: V.shape(name, { rot }),
      answers: pickAns({ text: name }, LOOKALIKE[name].filter((n) => !isAlso(name, n)).slice(0, 3).map((n) => ({ text: n })), 3), explain: `${about} It is ${article(name)}.` };
  });

  /* =================================== Grade 2 =================================== */
  add("m2_add100", "Add within 100", [2], "CA", true, () => {
    const regroup = Math.random() < 0.7; let a = 0, b = 0;
    for (let k = 0; k < 50; k++) { a = R(12, 78); b = R(11, 99 - a); if ((a % 10 + b % 10 >= 10) === regroup) break; }
    const s = a + b, ao = a % 10, bo = b % 10, at = Math.floor(a / 10), bt = Math.floor(b / 10);
    const explain = ao + bo >= 10 ? `${ao} + ${bo} = ${ao + bo}, so write ${(ao + bo) % 10} and carry 1 ten. ${at} + ${bt} + 1 = ${at + bt + 1} tens, so ${a} + ${b} = ${s}.`
      : `Add the tens: ${at * 10} + ${bt * 10} = ${(at + bt) * 10}. Add the ones: ${ao} + ${bo} = ${ao + bo}. Together that is ${s}.`;
    return { title: `What is ${a} + ${b}?`, speak: `What is ${a} plus ${b}?`, body: big(`${a} + ${b} = ${BOX}`),
      answers: num(s, [noCarry(a, b), s + 10, s - 10, s + 1, s - 1], 3), explain };
  });

  add("m2_sub100", "Subtract within 100", [2], "CA", true, () => {
    const regroup = Math.random() < 0.7; let a = 0, b = 0;
    for (let k = 0; k < 50; k++) { a = R(30, 99); b = R(11, a - 1); if ((a % 10 < b % 10) === regroup) break; }
    const d = a - b, ao = a % 10, bo = b % 10, at = Math.floor(a / 10), bt = Math.floor(b / 10);
    const explain = ao < bo ? `You can't take ${bo} from ${ao}, so trade 1 ten for 10 ones. ${10 + ao} − ${bo} = ${10 + ao - bo}, and ${at - 1} − ${bt} = ${at - 1 - bt} ${pl(at - 1 - bt, "ten")}. So ${a} − ${b} = ${d}.`
      : `Take away the tens: ${at} − ${bt} = ${at - bt} ${pl(at - bt, "ten")}. Take away the ones: ${ao} − ${bo} = ${ao - bo}. So ${a} − ${b} = ${d}.`;
    return { title: `What is ${a} − ${b}?`, speak: `What is ${a} minus ${b}?`, body: big(`${a} − ${b} = ${BOX}`),
      answers: num(d, [absCols(a, b), d + 10, d - 10, d + 1, d - 1], 3), explain };
  });

  add("m2_skip", "Skip counting", [2], "NS", true, () => {
    const step = pick([2, 5, 10, 10, 100]);
    const s = step === 100 ? R(1, 6) * 100 : step === 10 ? (Math.random() < 0.5 ? R(1, 6) * 10 : R(11, 59)) : step === 5 ? R(1, 15) * 5 : R(1, 30) * 2;
    const seq = [s, s + step, s + 2 * step], last = seq[2], next = s + 3 * step;
    return { title: `Count by ${step}s: ${seq.join(", ")}, ?`, speak: `Count by ${step}s. ${seq.join(", ")}. What comes next?`,
      body: V.numberLine(s, next, step, null, { labelEvery: 1, ask: next, w: 560, jumps: [[s, s + step, "+" + step], [s + step, last, "+" + step], [last, next, "+" + step]] }),
      answers: num(next, [last + 1, next + step, next + 1, next - 1, last + (step === 100 ? 10 : step === 10 ? 1 : 10)], 3),
      explain: `Each jump adds ${step}. ${last} + ${step} = ${next}.` };
  });

  add("m2_placevalue", "3-digit place value", [2], "NS", true, () => {
    const r = Math.random();
    if (r < 0.4) {
      let n; do { n = R(102, 987); } while (new Set(String(n)).size < 3 || /0/.test(String(n)));
      const s = String(n), i = R(0, 2), d = +s[i], val = d * [100, 10, 1][i];
      return { title: `What is the value of the ${d} in ${n}?`, speak: `In the number ${n}, what is the value of the digit ${d}?`,
        body: big([...s].map((c, k) => (k === i ? hi(c) : c)).join("")),
        answers: num(val, [d, d * 10, d * 100].filter((v) => v !== val), 3), explain: `The ${d} is in the ${["hundreds", "tens", "ones"][i]} place, so it is worth ${val}.` };
    }
    const h = R(1, 9), t = Math.random() < 0.25 ? 0 : R(0, 9), o = Math.random() < 0.2 ? 0 : R(0, 9), n = h * 100 + t * 10 + o;
    if (r < 0.75) {
      return { title: `${h} ${pl(h, "hundred")}, ${t} ${pl(t, "ten")}, ${o} ${pl(o, "one")} make what number?`,
        speak: `${h} ${pl(h, "hundred")}, ${t} ${pl(t, "ten")}, and ${o} ${pl(o, "one")}. What number is that?`,
        body: row(V.base10(h, t, o, { h: Math.min(180, 70 * Math.ceil(h / 5) + 60), vh: 20 }), big(`= ${BOX}`)),
        answers: num(n, [o ? o * 100 + t * 10 + h : n + 100, h * 100 + o * 10 + t, h + t + o, n + 10, n - 100, n + 100], 3),
        explain: `${h * 100} + ${t * 10} + ${o} = ${n}.` };
    }
    const parts = [h * 100, t * 10, o].filter((v) => v > 0), squeezed = +`${h}${t || ""}${o || ""}`;
    return { title: `What is ${parts.join(" + ")}?`, speak: `What is ${parts.join(" plus ")}?`, body: big(`${parts.join(" + ")} = ${BOX}`, "clamp(40px,7vh,84px)"),
      answers: num(n, [squeezed !== n ? squeezed : n + 10, h + t + o, n + 10, n - 10, n + 100], 3),
      explain: `${h} ${pl(h, "hundred")}, ${t} ${pl(t, "ten")} and ${o} ${pl(o, "one")} make ${n}.` };
  });

  add("m2_time5", "Time to 5 minutes", [2], "M", false, () => {
    const h = R(1, 12), k = R(1, 11), m = k * 5;
    const wrongs = [ta(h, k), m >= 30 ? ta(nx(h), m) : ta(pv(h), m), ta(h, m + 5 < 60 ? m + 5 : m - 10), ta(k, (h * 5) % 60)];
    const explain = `The long hand points to ${k}. Count by 5s to ${m} minutes. The short hand is past ${h}, so it is ${T(h, m)}.`;
    return { title: "What time is it?", speak: "What time does the clock show?", body: V.clock(h, m),
      answers: pickAns(ta(h, m), wrongs, 3, 1), explain, explainSay: explain.replace(T(h, m), timeSay(h, m)) };
  });

  add("m2_coins", "Count coins to $1", [2], "M", false, () => {
    let q, d, n, p, tot, cnt;
    do { q = R(0, 3); d = R(0, 4); n = R(0, 3); p = R(0, 4); tot = 25 * q + 10 * d + 5 * n + p; cnt = q + d + n + p; }
    while (tot < 15 || tot > 100 || cnt < 3 || cnt > 10 || q + d === 0);
    const list = [].concat(Array(q).fill("q"), Array(d).fill("d"), Array(n).fill("n"), Array(p).fill("p"));
    return { title: "How much money is this?", speak: "How much money is this? Count the coins.", body: V.coins(list),
      answers: moneyAns(tot, [cnt, tot - 5 * q, 25 * q + 5 * d + 10 * n + p, tot + 1, tot - 1, tot + 5, tot - 5, tot + 10], 3),
      explain: `Start with the biggest coins and count on: ${runCount(list).join(", ")}. That makes ${cents(tot)}.`,
      explainSay: `Start with the biggest coins and count on: ${runCount(list).join(", ")}. That makes ${centsSay(tot)}.` };
  });

  const EMOJI = ["❄️", "⛄", "🧤", "🍪", "⭐", "🌲"];
  add("m2_arrays", "Equal groups and arrays", [2, 3], "CA", true, (g) => {
    const r = R(2, g <= 2 ? 5 : 6), c = R(2, g <= 2 ? 5 : 7), p = r * c, groups = Math.random() < 0.4;
    const what = groups ? `${r} groups of ${c}` : `${r} rows of ${c}`;
    return { title: `${what}. How many in all?`, speak: `${what}. How many in all?`,
      body: row(V.array(r, c, { emoji: pick(EMOJI), groups }), big(`= ${BOX}`)),
      answers: num(p, [r + c, r * (c + 1), (r + 1) * c, p - 1, p + 1], nCh(g)), explain: `${what} is ${Array(r).fill(c).join(" + ")} = ${p}.` };
  });

  /* =================================== Grade 3 =================================== */
  add("m3_addsub", "Add and subtract within 1,000", [3], "CA", true, () => {
    if (Math.random() < 0.5) {
      let a = 0, b = 0;
      for (let k = 0; k < 50; k++) { a = R(100, 899); b = R(100, 999 - a); if (noCarry(a, b) !== a + b || Math.random() < 0.2) break; }
      const s = a + b;
      return { title: `What is ${a} + ${b}?`, speak: `What is ${a} plus ${b}?`, body: V.column(a, b, "+"),
        answers: num(s, [noCarry(a, b), s + 10, s - 10, s + 100, s - 100, s + 1], 4),
        explain: `Add the ones, then the tens, then the hundreds. Carry when a column makes 10 or more: ${a} + ${b} = ${s}.` };
    }
    let a = R(200, 999); if (Math.random() < 0.25) a = R(2, 9) * 100 + (Math.random() < 0.5 ? 0 : R(1, 9));
    const b = R(100, a - 1), d = a - b;
    return { title: `What is ${a} − ${b}?`, speak: `What is ${a} minus ${b}?`, body: V.column(a, b, "−"),
      answers: num(d, [absCols(a, b), d + 10, d + 100, d - 10, d + 1], 4),
      explain: `Subtract the ones, then the tens, then the hundreds. Trade from the next place when the top digit is too small: ${a} − ${b} = ${d}.` };
  });

  add("m3_mult", "Multiplication facts 0-10", [3, 4], "CA", true, (g) => {
    let a = R(0, 10), b = R(0, 10); if (Math.random() < 0.8) { a = R(2, 9); b = R(2, 9); }
    const p = a * b, eq = big(`${a} × ${b} = ${BOX}`);
    const body = g === 3 && a >= 2 && a <= 5 && b >= 2 && b <= 6 && Math.random() < 0.5 ? row(V.array(a, b, { h: 140 }), eq) : eq;
    const explain = a === 0 || b === 0 ? `Any number times 0 is 0. ${a} × ${b} = 0.` : a === 1 || b === 1 ? `Any number times 1 stays the same. ${a} × ${b} = ${p}.`
      : `${a} groups of ${b} make ${p}. ${a} × ${b} = ${p}.`;
    return { title: `What is ${a} × ${b}?`, speak: `What is ${a} times ${b}?`, body,
      answers: num(p, [a * (b + 1), a * (b - 1), (a + 1) * b, (a - 1) * b, a + b, p + 1], 4), explain };
  });

  add("m3_div", "Division facts", [3, 4], "CA", true, () => {
    const d = Math.random() < 0.1 ? pick([1, 10]) : R(2, 9), q = Math.random() < 0.05 ? 0 : R(1, 10), n = d * q;
    const things = pick(["cookies", "stickers", "snowballs", "marbles", "mittens"]);
    const word = d >= 2 && q >= 1 && Math.random() < 0.3;
    return { title: word ? `${n} ${things} shared by ${d} kids. How many each?` : `What is ${n} ÷ ${d}?`,
      speak: word ? `${n} ${things} are shared equally by ${d} kids. How many does each kid get?` : `What is ${n} divided by ${d}?`,
      body: big(`${n} ÷ ${d} = ${BOX}`), answers: num(q, [q + 1, q - 1, d, n - d, q + 2], 4), explain: `${d} × ${q} = ${n}, so ${n} ÷ ${d} = ${q}.` };
  });

  add("m3_round", "Round to 10, 100, 1,000", [3, 4], "NS", true, (g) => {
    const place = pick(g >= 4 ? [10, 100, 1000] : [10, 100]);
    let n; do { n = place === 1000 ? R(1001, 9989) : place === 100 ? R(101, 989) : R(11, 989); } while (n % place === 0);
    const lo = Math.floor(n / place) * place, top = lo + place, up = n - lo >= place / 2, r = up ? top : lo;
    const otherPlace = place === 10 ? 100 : place / 10, other = Math.round(n / otherPlace) * otherPlace;
    const explain = n - lo === place / 2 ? `${fmt(n)} is exactly halfway between ${fmt(lo)} and ${fmt(top)}, and halfway rounds up to ${fmt(top)}.`
      : `${fmt(n)} is between ${fmt(lo)} and ${fmt(top)}. It is closer to ${fmt(r)}.`;
    return { title: `Round ${fmt(n)} to the nearest ${fmt(place)}.`, speak: `Round ${n} to the nearest ${place}.`,
      body: V.numberLine(lo, top, place / 10, n, { labels: [lo, lo + place / 2, top], markLabel: fmt(n), fmt }),
      answers: num(r, [up ? lo : top, other !== r ? other : Math.ceil(n / otherPlace) * otherPlace, Math.floor(n / otherPlace) * otherPlace, r - place, r + place].filter((v) => v !== n && v !== r && v > 0), 4), explain };
  });

  add("m3_fractions", "Fractions on bars and circles", [3], "NS", false, () => {
    const d = pick([2, 3, 4, 6, 8]), n = Math.random() < 0.08 ? d : R(1, d - 1), r = Math.random();
    if (r < 0.25 && n < d) {
      const pic = (a, b) => V.fractionCircle(a, b, { h: 104 });
      const ok = [[d - n, d], [n, d + 1], [Math.min(n + 1, d), d], [n, d - 1]].filter((w, i, all) => w[0] > 0 && w[1] > 1 && w[0] <= w[1] && Math.abs(w[0] / w[1] - n / d) > 1e-9 &&
        all.findIndex((x) => Math.abs(x[0] / x[1] - w[0] / w[1]) < 1e-9) === i);
      const ans = pickAns(Object.assign(fa(n, d), { html: pic(n, d) }), ok.map((w) => Object.assign(fa(w[0], w[1]), { html: pic(w[0], w[1]) })), 3);
      return { title: `Which picture shows ${n}/${d}?`, speak: `Which picture shows ${fw(n, d)}?`, speakChoices: false, body: big(V.frac(n, d, { size: "1em" })),
        answers: ans, explain: `${n}/${d} means ${d} equal parts with ${n} shaded.` };
    }
    if (r < 0.5 && n < d) {
      return { title: "What fraction is at the dot?", speak: "What fraction is at the red dot?",
        body: V.numberLine(0, 1, 1 / d, n / d, { labels: [0, 1], fmt: (v) => String(Math.round(v)), w: 560 }),
        answers: fracAns([n, d], [[n, d + 1], [n + 1, d], [n - 1, d], [d - n, d]], 4, 1),
        explain: `From 0 to 1 there are ${d} equal jumps. The dot is ${n} ${pl(n, "jump")} from 0, so it is at ${n}/${d}.` };
    }
    const pic = Math.random() < 0.5 ? V.fractionBar(n, d, { h: 70 }) : V.fractionCircle(n, d);
    return { title: "What fraction is shaded?", speak: "What fraction of the shape is shaded?", body: pic,
      answers: fracAns([n, d], [[d - n, d], [n, d - n], [d, n], [n, d + 1], [n - 1, d], [Math.min(n + 1, d), d]].filter((w) => w[1] > 1), 4),   // no "3/1": it is not a part of a whole
      explain: `The whole has ${d} equal parts and ${n} ${n === 1 ? "is" : "are"} shaded, so it is ${n}/${d}${n === d ? " = 1 whole" : ""}.` };
  });

  const UNITS = [["cm", "centimeters"], ["m", "meters"], ["in", "inches"], ["ft", "feet"]];
  add("m3_area", "Area", [3, 4], "M", false, (g) => {
    const grid = g === 3, w = grid ? R(2, 8) : R(4, 15), h = grid ? R(2, 6) : R(3, 12), A = w * h, [unit, uName] = grid ? ["", "units"] : pick(UNITS);
    return { title: `What is the area in square ${uName}?`,
      speak: grid ? "Count the squares. What is the area in square units?" : `What is the area of the rectangle in square ${uName}?`,
      body: V.rectArea(w, h, { grid, labels: !grid || Math.random() < 0.4, unit }),
      answers: num(A, [2 * (w + h), w + h, w * (h + 1), (w - 1) * h, A + 1], 4),
      explain: grid ? `Area counts the squares inside. ${h} rows of ${w} is ${h} × ${w} = ${A}.` : `Area is length times width: ${w} × ${h} = ${A} square ${uName}.` };
  });

  add("m3_perimeter", "Perimeter", [3, 4], "M", false, (g) => {
    let w = g === 3 ? R(2, 9) : R(5, 25), h = g === 3 ? R(2, 7) : R(3, 18); if (Math.random() < 0.2) h = w = Math.min(w, 12);
    const P = 2 * (w + h), [unit, uName] = pick(UNITS);
    return { title: `What is the perimeter in ${uName}?`, speak: `What is the perimeter of the ${w === h ? "square" : "rectangle"}?`,
      body: V.rectArea(w, h, { grid: g === 3 && Math.random() < 0.5, labels: true, unit }),
      answers: num(P, [w * h, w + h, 2 * w + h, w + 2 * h, P + 2], 4),
      explain: `Perimeter is the distance all the way around: ${w} + ${h} + ${w} + ${h} = ${P}.` };
  });

  add("m3_time1", "Time to the minute", [3], "M", false, () => {
    const h = R(1, 12); let m; do { m = R(1, 59); } while (m % 5 === 0 && Math.random() < 0.8);
    const k = Math.floor(m / 5), extra = m % 5, swapped = m % 10 && rev(m) < 60 && rev(m) !== m ? rev(m) : m < 55 ? m + 5 : m - 5;
    const wrongs = [m >= 30 ? ta(nx(h), m) : ta(pv(h), m), ta(h, m < 55 ? m + 5 : m - 5), ta(h, m > 5 ? m - 5 : m + 10), ta(h, swapped), ta(h, m < 59 ? m + 1 : m - 1)];
    const explain = `Count by 5s to the ${k || 12} (${k * 5} minutes)${extra ? `, then ${extra} more: ${m} minutes` : ""}. The short hand is past ${h}, so it is ${T(h, m)}.`;
    return { title: "What time is it?", speak: "What time does the clock show?", body: V.clock(h, m),
      answers: pickAns(ta(h, m), wrongs, 4, 1), explain, explainSay: explain.replace(T(h, m), timeSay(h, m)) };
  });

  /* =================================== Grade 4 =================================== */
  add("m4_addsub", "Multi-digit add and subtract", [4, 5], "CA", true, (g) => {
    const big5 = g >= 5;
    if (Math.random() < 0.5) {
      const a = big5 ? R(10000, 89999) : R(1000, 8999), b = big5 ? R(1000, 99999 - a) : R(100, 9999 - a), s = a + b;
      return { title: `What is ${fmt(a)} + ${fmt(b)}?`, speak: `What is ${a} plus ${b}?`, body: V.column(a, b, "+"),
        answers: num(s, [noCarry(a, b), s + 10, s - 10, s + 100, s - 100, s + 1000, s - 1000], 4),
        explain: `Line up the places and add from the ones to the left, carrying when a column makes 10 or more: ${fmt(s)}.` };
    }
    const a = big5 ? R(20000, 99999) : R(2000, 9999), b = big5 ? R(1000, a - 1000) : R(100, a - 100), d = a - b;
    return { title: `What is ${fmt(a)} − ${fmt(b)}?`, speak: `What is ${a} minus ${b}?`, body: V.column(a, b, "−"),
      answers: num(d, [absCols(a, b), d + 10, d + 100, d + 1000, d - 10], 4),
      explain: `Line up the places and subtract from the ones to the left, trading from the next place when the top digit is too small: ${fmt(d)}.` };
  });

  add("m4_mult", "Multiply 2×1, 3×1, 4×1 and 2×2", [4], "CA", true, () => {
    const type = pick(["21", "21", "31", "41", "22", "22"]);
    const a = type === "41" ? R(1002, 9999) : type === "31" ? R(102, 999) : R(12, 99), b = type === "22" ? R(11, 99) : R(3, 9), p = a * b;
    let wrongs, explain;
    if (type === "22") {
      const b1 = Math.floor(b / 10), b0 = b % 10, a1 = Math.floor(a / 10), a0 = a % 10;
      wrongs = [a * b0 + a * b1, a1 * b1 * 100 + a0 * b0, p + 10, p - 10, p + 100];
      explain = b0 ? `${a} × ${b0} = ${a * b0} and ${a} × ${b1 * 10} = ${fmt(a * b1 * 10)}. Add them: ${fmt(p)}.` : `${a} × ${b1} = ${fmt(a * b1)}, and times 10 more is ${fmt(p)}.`;
    } else {
      let fc = 0, x = a, pw = 1; while (x > 0) { fc += ((x % 10) * b % 10) * pw; x = Math.floor(x / 10); pw *= 10; }
      wrongs = [fc, a * (b + 1), a * (b - 1), p + 10, p - 10];
      explain = type === "21" ? `Split ${a} into ${a - (a % 10)} + ${a % 10}. ${a - (a % 10)} × ${b} = ${(a - (a % 10)) * b} and ${a % 10} × ${b} = ${(a % 10) * b}. Add them: ${p}.`
        : `Multiply each place by ${b}, starting with the ones, and carry: ${fmt(a)} × ${b} = ${fmt(p)}.`;
    }
    return { title: `What is ${fmt(a)} × ${b}?`, speak: `What is ${a} times ${b}?`, body: V.column(a, b, "×"), answers: num(p, wrongs, 4), explain };
  });

  add("m4_divrem", "Division with remainders", [4], "CA", true, () => {
    const d = R(2, 9), q = Math.random() < 0.7 ? R(2, 12) : R(13, 40), r = R(1, d - 1), n = d * q + r;
    const qa = (x, y) => ({ text: `${x} R${y}`, say: `${x} remainder ${y}` });
    const wrongs = [qa(q - 1, r + d), r + 1 < d ? qa(q, r + 1) : qa(q, r - 1), qa(q + 1, r), qa(q - 1, r), d - r !== r ? qa(q, d - r) : qa(q - 1, r + 1)];
    return { title: `What is ${n} ÷ ${d}?`, speak: `What is ${n} divided by ${d}?`, body: big(`${n} ÷ ${d} = ${BOX}`),
      answers: pickAns(qa(q, r), wrongs.filter((w) => !/^0 /.test(w.text)), 4, 1),
      explain: `${d} × ${q} = ${d * q}, and ${n} − ${d * q} = ${r} left over. So it is ${q} R${r}.` };
  });

  const PRIMES = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97];
  const ODDCOMP = [9, 15, 21, 25, 27, 33, 35, 39, 45, 49, 51, 55, 57, 63, 65, 69, 77, 81, 85, 87, 91, 93, 95];
  const numA = (v) => ({ text: fmt(v), value: v });
  add("m4_factors", "Factors, multiples and primes", [4, 5], "NS", true, (g) => {
    const r = Math.random();
    if (r < 0.4) {
      const N = pick([12, 16, 18, 20, 24, 28, 30, 32, 36, 40, 42, 45, 48, 54, 56, 60, 63, 64, 72, 81]);
      const fs = []; for (let k = 2; k < N; k++) if (N % k === 0) fs.push(k);
      const f = pick(fs), cand = [f + 1, f - 1, N / f + 1, N / f - 1, f + 2, N - 1, N + f].filter((v) => v >= 2 && N % v !== 0);
      for (let v = 2; cand.length < 6 && v < N; v++) if (N % v) cand.push(v);
      return { title: `Which number is a factor of ${N}?`, speak: `Which number is a factor of ${N}?`, body: big(String(N)),
        answers: pickAns(numA(f), cand.map(numA), nCh(g)), explain: `${f} × ${N / f} = ${N}, so ${f} is a factor of ${N}.` };
    }
    if (r < 0.75) {
      const k = R(3, 9), m = R(3, 10), M = k * m, cand = [M + 1, M - 1, M + 2, M - 2, k + m, M + k + 1].filter((v) => v > 0 && v % k !== 0);
      return { title: `Which number is a multiple of ${k}?`, speak: `Which number is a multiple of ${k}?`, body: big(String(k)),
        answers: pickAns(numA(M), cand.map(numA), nCh(g)), explain: `${k} × ${m} = ${M}, so ${M} is a multiple of ${k}.` };
    }
    const p = pick(PRIMES.filter((v) => v > 10)), comps = shuffle(ODDCOMP.filter((v) => Math.abs(v - p) < 40)).slice(0, 3);
    const c0 = comps[0], f0 = [3, 5, 7].find((k) => c0 % k === 0);
    return { title: "Which number is prime?", speak: "Which number is prime?", body: "",
      answers: pickAns(numA(p), comps.map(numA), nCh(g)),
      explain: `${p} has only two factors, 1 and ${p}. The others are not prime, like ${c0} = ${f0} × ${c0 / f0}.` };
  });

  add("m4_fracEquiv", "Equivalent fractions", [4, 5], "NS", true, () => {
    const b = pick([2, 3, 4, 5, 6]), a = R(1, b - 1), ks = [2, 3, 4, 5, 6].filter((k) => b * k <= 12), k = pick(ks), N = a * k, D = b * k;
    if (Math.random() < 0.6) {
      return { title: `Which fraction equals ${a}/${b}?`, speak: `Which fraction is equal to ${fw(a, b)}?`,
        body: row(col(V.fractionBar(a, b, { h: 46, w: 360 }), V.fractionBar(0, D, { h: 46, w: 360 })), big(`${V.frac(a, b)} = ${BOX}`)),
        answers: fracAns([N, D], [[a + k, b + k], [N, b], [a, D], [N + 1, D], [N - 1, D]], 4, 1),
        explain: `Multiply the top and the bottom by ${k}: ${a}/${b} = ${N}/${D}.` };
    }
    return { title: `${a}/${b} = ?/${D}`, speak: `${fw(a, b)} is equal to how many ${ordPl(D)}?`,
      body: big(`${V.frac(a, b)} = ${V.frac(BOX, D)}`),
      answers: num(N, [a + D - b, k, N + 1, N - 1, D - N], 4), explain: `${b} × ${k} = ${D}, so multiply the top by ${k} too: ${a} × ${k} = ${N}.` };
  });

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
    const sym = symOf(a * d, c * b), L = lcm(b, d), word = { "<": "is less than", ">": "is greater than", "=": "is equal to" }[sym];
    const why = b === d ? `Both are ${ordPl(b)}, so compare the tops: ${a} and ${c}.`
      : a === c ? `${U.cap(ordPl(Math.min(b, d)))} are bigger parts than ${ordPl(Math.max(b, d))}.`
      : sym === "=" ? (b < d ? `Multiply the top and bottom of ${a}/${b} by ${d / b} to get ${c}/${d}.` : `Multiply the top and bottom of ${c}/${d} by ${b / d} to get ${a}/${b}.`)
      : [[a, b], [c, d]].filter((x) => x[1] !== L).map((x) => `${x[0]}/${x[1]} = ${x[0] * L / x[1]}/${L}`).join(" and ") + ".";
    const showBars = Math.random() < 0.4;
    const eq = big(`${V.frac(a, b)} ${BOX} ${V.frac(c, d)}`);
    return { title: `Compare ${a}/${b} and ${c}/${d}.`, speak: `Is ${fw(a, b)} less than, equal to, or greater than ${fw(c, d)}?`,
      body: showBars ? row(col(V.fractionBar(a, b, { h: 42, w: 340 }), V.fractionBar(c, d, { h: 42, w: 340, color: SUN })), eq) : eq,
      answers: signAns(sym), explain: `${why} So ${a}/${b} ${symHtml(sym)} ${c}/${d}.`, explainSay: sayify(`${why} So ${a}/${b} ${word} ${c}/${d}.`) };
  });

  add("m4_fracAddLike", "Add and subtract like fractions", [4], "CA", true, () => {
    const d = pick([3, 4, 5, 6, 8, 10, 12]);
    if (Math.random() < 0.6) {
      const a = R(1, d - 2), b = R(1, d - a), s = a + b;
      return { title: `${a}/${d} + ${b}/${d} = ?`, speak: `What is ${fw(a, d)} plus ${fw(b, d)}?`, body: big(`${V.frac(a, d)} + ${V.frac(b, d)} = ${BOX}`),
        answers: fracAns([s, d], [[s, 2 * d], [s + 1, d], [s - 1, d], [Math.abs(a - b), d]], 4, 1),
        explain: `The parts are the same size, so add the tops: ${a} + ${b} = ${s}. Keep the bottom: ${s}/${d}${s === d ? " = 1 whole" : ""}.` };
    }
    const a = R(2, d), b = R(1, a - 1), s = a - b;
    return { title: `${a}/${d} − ${b}/${d} = ?`, speak: `What is ${fw(a, d)} minus ${fw(b, d)}?`, body: big(`${V.frac(a, d)} − ${V.frac(b, d)} = ${BOX}`),
      answers: fracAns([s, d], [[a + b, d], [s + 1, d], [s - 1, d], [s, 2 * d]], 4, 1),
      explain: `The parts are the same size, so subtract the tops: ${a} − ${b} = ${s}. Keep the bottom: ${s}/${d}.` };
  });

  add("m4_decimals", "Decimals to hundredths", [4], "NS", false, () => {
    const r = Math.random();
    if (r < 0.35) {
      let n; do { n = R(1, 99); } while (n % 10 === 0 && Math.random() < 0.7);
      const ans = n / 100, rv = (n % 10) * 10 + Math.floor(n / 10);
      return { title: "What decimal is shaded?", speak: "What decimal shows the shaded part?", body: row(V.hundredGrid(n), big(`= ${BOX}`)),
        answers: num(ans, [n / 10, rv !== n ? rv / 100 : n / 1000, (100 - n) / 100, n / 1000], 4),
        explain: `${n} of the 100 squares ${n === 1 ? "is" : "are"} shaded. That is ${n} ${pl(n, "hundredth")}, or ${n % 10 ? r3(ans) : `${ans.toFixed(2)}, which is the same as ${r3(ans)}`}.` };
    }
    if (r < 0.65) {
      const d = pick([10, 100]), n = d === 10 ? R(1, 9) : R(11, 99), ans = n / d;
      return { title: `What is ${n}/${d} as a decimal?`, speak: `What is ${fw(n, d)} as a decimal?`, body: big(`${V.frac(n, d)} = ${BOX}`),
        answers: num(ans, d === 10 ? [n / 100, n, n / 1000, 1 + n / 10] : [n / 10, n / 1000, n, rev(n) / 100], 4),
        explain: `${n}/${d} is ${n} ${pl(n, ORD[d])}, which is written ${r3(ans)}.` };
    }
    const t = R(3, 9), top = t / 10, a = (t - 1) / 10 + R(1, 9) / 100, b = R(1, 9) / 100, c = Math.max(0, t - 2) / 10 + R(11, 99) / 1000;
    const vals = [top, a, b, c].map(r3);
    if (new Set(vals).size < 4) vals[3] = r3((t - 1) / 10 + 0.005);
    return { title: "Which decimal is the greatest?", speak: "Which decimal is the greatest?", body: "",
      answers: shuffle(vals.map((v, i) => ({ text: String(v), value: v, correct: i === 0 }))).filter((x, i, arr) => arr.findIndex((y) => y.text === x.text) === i),
      explain: `Compare the tenths first. ${top} has ${t} tenths, more than the others, so it is the greatest.` };
  });

  add("m4_angles", "Acute, right and obtuse angles", [4, 5], "G", false, (g) => {
    const kinds = g >= 5 ? ["acute", "right", "obtuse", "straight"] : ["acute", "right", "obtuse"], kind = pick(kinds);
    const deg = kind === "acute" ? R(20, 75) : kind === "right" ? 90 : kind === "obtuse" ? R(105, 160) : 180;
    const why = { acute: "It is smaller than a square corner, so it is an acute angle.", right: "It makes a square corner, so it is a right angle.",
      obtuse: "It opens wider than a square corner, but not all the way flat, so it is an obtuse angle.", straight: "It makes a straight line, so it is a straight angle." }[kind];
    return { title: "What kind of angle is this?", speak: "What kind of angle is this?", body: V.angle(deg, { flip: Math.random() < 0.5 }),
      answers: kinds.map((k) => (k === kind ? { text: k, correct: true } : { text: k })), explain: why };
  });

  /* =================================== Grade 5 =================================== */
  add("m5_mult", "Multi-digit multiplication", [5], "CA", true, () => {
    const type = pick(["32", "32", "32", "22", "42"]);
    const a = type === "42" ? R(1002, 9999) : type === "32" ? R(102, 999) : R(12, 99), b = R(12, 99), p = a * b, b1 = Math.floor(b / 10), b0 = b % 10;
    return { title: `What is ${fmt(a)} × ${b}?`, speak: `What is ${a} times ${b}?`, body: V.column(a, b, "×"),
      answers: num(p, [a * b0 + a * b1, a * b0 + a * b1 * 100, p + 100, p - 100, p + 10, p - 10].filter((v) => v < 1e6), 4),
      explain: b0 ? `${fmt(a)} × ${b0} = ${fmt(a * b0)} and ${fmt(a)} × ${b1 * 10} = ${fmt(a * b1 * 10)}. Add them: ${fmt(p)}.` : `${fmt(a)} × ${b1} = ${fmt(a * b1)}, and times 10 more is ${fmt(p)}.` };
  });

  add("m5_div", "Multi-digit division", [5], "CA", true, () => {
    let d, q;
    if (Math.random() < 0.6) { d = R(11, 48); q = R(12, Math.min(99, Math.floor(9999 / d))); }
    else { d = R(3, 9); q = Math.random() < 0.35 ? R(1, 9) * 100 + R(0, 9) : R(102, Math.floor(9999 / d)); }
    const n = d * q, noZero = +String(q).replace(/0/g, "");
    return { title: `What is ${fmt(n)} ÷ ${d}?`, speak: `What is ${n} divided by ${d}?`, body: big(`${fmt(n)} ÷ ${d} = ${BOX}`, "clamp(44px,7vh,90px)"),
      answers: num(q, [noZero !== q ? noZero : q + 10, q + 1, q - 1, rev(q) !== q && q % 10 ? rev(q) : q - 10, q * 10, q + 10], 4),
      explain: `${d} × ${fmt(q)} = ${fmt(n)}, so ${fmt(n)} ÷ ${d} = ${fmt(q)}.` };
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
    const g = gcd(top, L), N = top / g, D = L / g, op = plus ? "+" : "−";
    const wrongs = plus ? [[a + c, b + d], [a + c, L], [top + 1, L], [top - 1, L], [N + 1, D], [top, b * d], [top + 2, L]]
      : [[a - c, Math.abs(b - d)], [Math.abs(a - c), L], [top + 1, L], [top - 1, L], [N + 1, D], [top, b * d], [top + 2, L]];
    return { title: `What is ${a}/${b} ${op} ${c}/${d} in simplest form?`, speak: `What is ${fw(a, b)} ${plus ? "plus" : "minus"} ${fw(c, d)}, in simplest form?`,
      body: big(`${V.frac(a, b)} ${op} ${V.frac(c, d)} = ${BOX}`),
      answers: fracAns([N, D], wrongs, 4, 1, true),
      explain: `Use ${ordPl(L)}: ${[[a, b], [c, d]].filter((x) => x[1] !== L).map((x) => `${x[0]}/${x[1]} = ${x[0] * L / x[1]}/${L}`).join(" and ")}. ${a * L / b}/${L} ${op} ${c * L / d}/${L} = ${top}/${L}${g > 1 ? ` = ${N}/${D}` : ""}${asMixed(N, D)}.` };
  });

  add("m5_fracWhole", "Multiply a fraction by a whole number", [5], "CA", true, () => {
    if (Math.random() < 0.55) {
      let w, n, d; do { w = R(2, 9); d = pick([3, 4, 5, 6, 8, 10]); n = R(1, d - 1); } while ((w * n) % d === 0);
      const P = w * n, [N, D] = low([P, d]);
      return { title: `What is ${w} × ${n}/${d} in simplest form?`, speak: `What is ${w} times ${fw(n, d)}, in simplest form?`, body: big(`${w} × ${V.frac(n, d)} = ${BOX}`),
        answers: fracAns([N, D], [[P, w * d], [n, w * d], [w + n, d], [P + 1, d], [P - 1, d]], 4, 1, true),
        explain: `Multiply the top by ${w}: ${w} × ${n} = ${P}. Keep the bottom, so it is ${P}/${d}${D < d ? ` = ${N}/${D}` : ""}${asMixed(N, D)}.` };
    }
    const d = pick([2, 3, 4, 5, 6, 8, 10]), n = R(1, d - 1), m = R(2, 9), W = d * m, ans = n * m;
    return { title: `What is ${n}/${d} of ${W}?`, speak: `What is ${fw(n, d)} of ${W}?`, body: big(`${V.frac(n, d)} × ${W} = ${BOX}`),
      answers: num(ans, [m !== ans ? m : ans + m, n * W, W - ans, ans + n, ans + m], 4), explain: `${W} ÷ ${d} = ${m}, and ${n} × ${m} = ${ans}.` };
  });

  add("m5_decPlace", "Decimal place value and rounding", [5], "NS", true, () => {
    if (Math.random() < 0.55) {
      let s; do { s = `${R(1, 9)}.${R(1, 9)}${R(1, 9)}${R(1, 9)}`; } while (new Set(s.replace(".", "")).size < 4);
      const k = pick([1, 2, 3, 3, 2, 0]), ch = s.replace(".", "")[k], dg = +ch, val = r3(dg / Math.pow(10, k));
      const idx = k === 0 ? 0 : k + 1, others = [0, 1, 2, 3].filter((j) => j !== k).map((j) => dg / Math.pow(10, j)).concat([dg * 10]);
      return { title: `What is the value of the ${dg} in ${s}?`, speak: `In the number ${s}, what is the value of the digit ${dg}?`,
        body: big([...s].map((c, i) => (i === idx ? hi(c) : c)).join("")),
        answers: num(val, others, 4), explain: `The ${dg} is in the ${["ones", "tenths", "hundredths", "thousandths"][k]} place, so it is worth ${val}.` };
    }
    let X; do { X = R(1001, 9999); } while (X % 10 === 0);
    const s = (X / 1000).toFixed(3), tenth = Math.random() < 0.55, step = tenth ? 100 : 10;
    // work in thousandths and print every choice with the places asked for: 8.025 to the nearest tenth is 8.0, not 8
    const places = tenth ? 1 : 2, up = X % step >= step / 2, ans = (Math.floor(X / step) + (up ? 1 : 0)) * step, txt = (v) => (v / 1000).toFixed(places);
    const wrongs = [up ? ans - step : ans + step, Math.round(X / (step * 10)) * step * 10, ans + 2 * step, ans - 2 * step, ans + 1000, ans - 1000];
    const choice = (v) => ({ text: txt(v), value: v / 1000 });
    return { title: `Round ${s} to the nearest ${tenth ? "tenth" : "hundredth"}.`, speak: `Round ${s} to the nearest ${tenth ? "tenth" : "hundredth"}.`,
      body: big(s), answers: pickAns(choice(ans), wrongs.filter((v) => v > 0 && v !== ans).map(choice), 4, 1),
      explain: `Look at the next place to the right. ${up ? "It is 5 or more, so round up" : "It is less than 5, so round down"}: ${txt(ans)}.${ans % (step * 10) ? "" : ` Keep the 0 to show the ${tenth ? "tenths" : "hundredths"} place.`}` };
  });

  add("m5_decOps", "Decimal operations", [5], "CA", true, () => {
    const t = pick(["add", "add", "sub", "sub", "pow", "mul"]);
    if (t === "add") {
      const A = R(101, 999), B = R(11, 99), ans = (A + B * 10) / 100, mis = (A + B) / 100, [x, y] = Math.random() < 0.5 ? [A / 100, B / 10] : [B / 10, A / 100];
      return { title: `What is ${x} + ${y}?`, speak: `What is ${x} plus ${y}?`, body: big(`${x} + ${y} = ${BOX}`, "clamp(44px,7vh,90px)"),
        answers: num(ans, [mis, ans + 0.1, ans - 0.1, ans + 1, ans + 0.01], 4), explain: `Line up the decimal points first: ${A / 100} + ${(B / 10).toFixed(2)} = ${r3(ans)}.` };
    }
    if (t === "sub") {
      const A10 = R(31, 99), B100 = R(101, A10 * 10 - 1), ans = (A10 * 10 - B100) / 100;
      return { title: `What is ${A10 / 10} − ${B100 / 100}?`, speak: `What is ${A10 / 10} minus ${B100 / 100}?`, body: big(`${A10 / 10} − ${B100 / 100} = ${BOX}`, "clamp(44px,7vh,90px)"),
        answers: num(ans, [absCols(A10 * 10, B100) / 100, ans + 0.1, ans - 0.1, ans + 1, ans - 0.01], 4),
        explain: `Line up the decimal points and write ${A10 / 10} as ${(A10 / 10).toFixed(2)}: ${(A10 / 10).toFixed(2)} − ${B100 / 100} = ${r3(ans)}.` };
    }
    if (t === "pow") {
      const X = R(11, 999), x = X / 100, p = pick([10, 100, 1000, 0.1]), ans = r3((X * (p === 0.1 ? 1 : p)) / (p === 0.1 ? 1000 : 100));
      const opT = p === 0.1 ? "÷ 10" : `× ${fmt(p)}`, opS = p === 0.1 ? "divided by 10" : `times ${p}`;
      return { title: `What is ${x} ${opT}?`, speak: `What is ${x} ${opS}?`, body: big(`${x} ${opT} = ${BOX}`, "clamp(44px,7vh,90px)"),
        answers: num(ans, [ans * 10, ans / 10, x, ans * 100], 4),
        explain: p === 0.1 ? `Dividing by 10 moves each digit one place to the right: ${r3(ans)}.` : `Multiplying by ${fmt(p)} moves each digit ${Math.log10(p)} ${pl(Math.log10(p), "place")} to the left: ${fmt(ans)}.` };
    }
    const x = R(2, 9) / 10, w = R(2, 9), ans = r3(x * w);
    return { title: `What is ${x} × ${w}?`, speak: `What is ${x} times ${w}?`, body: big(`${x} × ${w} = ${BOX}`, "clamp(44px,7vh,90px)"),
      answers: num(ans, [ans / 10, ans * 10, x + w, ans + 0.1], 4), explain: `${Math.round(x * 10)} tenths × ${w} = ${Math.round(x * 10) * w} tenths, which is ${ans}.` };
  });

  add("m5_order", "Order of operations", [5], "CA", true, () => {
    const f = R(1, 7);
    let expr, say, ans, wrongs, explain;
    if (f === 1) { const a = R(2, 12), b = R(2, 9), c = R(2, 9); ans = a + b * c; expr = `${a} + ${b} × ${c}`; say = `${a} plus ${b} times ${c}`; wrongs = [(a + b) * c]; explain = `Multiply first: ${b} × ${c} = ${b * c}. Then ${a} + ${b * c} = ${ans}.`; }
    else if (f === 2) { const a = R(2, 9), b = R(2, 9), c = R(2, 9); ans = (a + b) * c; expr = `(${a} + ${b}) × ${c}`; say = `open parenthesis ${a} plus ${b} close parenthesis, times ${c}`; wrongs = [a + b * c]; explain = `Parentheses first: ${a} + ${b} = ${a + b}. Then ${a + b} × ${c} = ${ans}.`; }
    else if (f === 3) { const b = R(2, 6), c = R(2, 6), a = b * c + R(1, 20); ans = a - b * c; expr = `${a} − ${b} × ${c}`; say = `${a} minus ${b} times ${c}`; wrongs = [(a - b) * c]; explain = `Multiply first: ${b} × ${c} = ${b * c}. Then ${a} − ${b * c} = ${ans}.`; }
    else if (f === 4) { const a = R(2, 9), b = R(2, 9), c = R(2, 9); ans = a * (b + c); expr = `${a} × (${b} + ${c})`; say = `${a} times, open parenthesis ${b} plus ${c} close parenthesis`; wrongs = [a * b + c]; explain = `Parentheses first: ${b} + ${c} = ${b + c}. Then ${a} × ${b + c} = ${ans}.`; }
    else if (f === 5) { const c = R(2, 9), k = R(2, 9), b = c * k, a = R(2, 20); ans = a + k; expr = `${a} + ${b} ÷ ${c}`; say = `${a} plus ${b} divided by ${c}`; wrongs = [(a + b) % c === 0 ? (a + b) / c : a + b, a + b - c]; explain = `Divide first: ${b} ÷ ${c} = ${k}. Then ${a} + ${k} = ${ans}.`; }
    else if (f === 6) { const c = R(2, 6), d = R(2, 6), a = R(2, 6), b = R(2, 6); ans = a * b + c * d; expr = `${a} × ${b} + ${c} × ${d}`; say = `${a} times ${b} plus ${c} times ${d}`; wrongs = [(a * b + c) * d]; explain = `Multiply first: ${a} × ${b} = ${a * b} and ${c} × ${d} = ${c * d}. Then add: ${ans}.`; }
    else { const c = R(2, 9), q = R(2, 9), b = R(1, 9), a = b + c * q; ans = q; expr = `(${a} − ${b}) ÷ ${c}`; say = `open parenthesis ${a} minus ${b} close parenthesis, divided by ${c}`; wrongs = [a - (b % c === 0 ? b / c : b), a - b - c]; explain = `Parentheses first: ${a} − ${b} = ${a - b}. Then ${a - b} ÷ ${c} = ${ans}.`; }
    return { title: `What is ${expr}?`, speak: `What is ${say}?`, body: big(`${expr} = ${BOX}`, "clamp(40px,6.5vh,84px)"),
      answers: num(ans, wrongs.concat([ans + 1, ans - 1, ans + 2, ans + 10]), 4), explain };
  });

  add("m5_volume", "Volume of rectangular prisms", [5], "M", false, () => {
    const cubes = Math.random() < 0.65, l = cubes ? R(2, 5) : R(3, 12), w = cubes ? R(2, 4) : R(2, 8), h = cubes ? R(2, 4) : R(2, 9), Vol = l * w * h, [unit, uName] = pick(UNITS);
    return { title: `What is the volume in cubic ${cubes ? "units" : uName}?`,
      speak: cubes ? "How many unit cubes make this box? What is its volume?" : `What is the volume of the box in cubic ${uName}?`,
      body: cubes ? V.prism(l, w, h) : V.prism(l, w, h, { cubes: false, labels: true, unit, size: Math.min(26, 220 / (l + w)) }),
      answers: num(Vol, [l * w, l + w + h, l * w * (h - 1), l * w * (h + 1), 2 * (l * w + l * h + w * h)], 4),
      explain: `Each layer has ${l} × ${w} = ${l * w} cubes, and there are ${h} layers: ${l * w} × ${h} = ${Vol}.` };
  });

  const CONV = [["feet", "foot", "inches", 12], ["yards", "yard", "feet", 3], ["yards", "yard", "inches", 36], ["meters", "meter", "centimeters", 100],
    ["centimeters", "centimeter", "millimeters", 10], ["kilometers", "kilometer", "meters", 1000], ["kilograms", "kilogram", "grams", 1000],
    ["liters", "liter", "milliliters", 1000], ["hours", "hour", "minutes", 60], ["minutes", "minute", "seconds", 60], ["pounds", "pound", "ounces", 16],
    ["gallons", "gallon", "quarts", 4], ["days", "day", "hours", 24], ["weeks", "week", "days", 7]];
  add("m5_convert", "Measurement conversions", [4, 5], "M", true, (g) => {
    const [bigU, one, small, f] = pick(g >= 5 ? CONV : CONV.filter((c) => c[3] !== 36)), n = R(2, 9), S = n * f, sz = "clamp(34px,5.4vh,64px)";
    if (g >= 5 && Math.random() < 0.3) {
      return { title: `${fmt(S)} ${small} = how many ${bigU}?`, speak: `How many ${bigU} are in ${S} ${small}?`, body: big(`${fmt(S)} ${small} = ${BOX} ${bigU}`, sz),
        answers: num(n, [S * f < 100000 ? S * f : n + 2, n + 1, n - 1, S - f, n * 10], 4), explain: `1 ${one} = ${f} ${small}. ${fmt(S)} ÷ ${f} = ${n}, so it is ${n} ${bigU}.` };
    }
    return { title: `${n} ${bigU} = how many ${small}?`, speak: `How many ${small} are in ${n} ${bigU}?`, body: big(`${n} ${bigU} = ${BOX} ${small}`, sz),
      answers: num(S, [n * (f === 10 ? 100 : 10), n + f, S + f, S - f, f], nCh(g)), explain: `1 ${one} = ${fmt(f)} ${small}, so ${n} ${bigU} = ${n} × ${fmt(f)} = ${fmt(S)} ${small}.` };
  });

})(window.SD);

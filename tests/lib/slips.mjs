/* What a child is told about a wrong answer must be true for the very numbers of that question. For every tag a wrong choice can carry
   (TAGS in js/skills/model.js) this works out what the mistake gives, apart from the game's own code. A tag that is not here is refused
   by the checkers: such a choice gets no reason of its own. check_steps.mjs uses BARE for the skills, check_words.mjs its own table for
   the stories; both use the column mistakes and the words below. */
const digits = (n, len) => String(n).padStart(len, "0").split("").map(Number);
const byPlace = (a, b, f) => { const len = Math.max(String(a).length, String(b).length), y = digits(b, len); return +digits(a, len).map((d, i) => f(d, y[i])).join(""); };
/** Column adding with every carry forgotten; NaN when nobody could believe it (less than one of the two numbers). */
export const noCarry = (a, b) => { const r = byPlace(a, b, (x, y) => (x + y) % 10); return r < Math.max(a, b) ? NaN : r; };
/** Column subtracting, always the smaller digit from the bigger one. */
export const noTrade = (a, b) => byPlace(a, b, (x, y) => Math.abs(x - y));

/** Words for a method that the grade has not met yet (Indiana 2023). Numbers of tens are carried and traded from grade 2 (2.CA.2);
    times and sharing start in grade 3, remainders in grade 4 (4.CA.2), decimals in grade 4 (4.NS.5). */
const LATER = [[2, /\bcarr(y|ied|ying)\b|\btrad(e|ed|ing)\b|\bregroup|\bborrow/i], [3, /\bmultipl|\bdivid|\btimes\b(?! as)|\bproduct\b|\bquotient/i], [4, /\bremainder|\bdecimal|\bhundredths?\b/i]];
export const tooEarly = (text, grade) => { const g = grade === "K" ? 0 : grade, hit = LATER.find(([from, re]) => g < from && re.test(text)); return hit ? hit[1].exec(text)[0] : ""; };

/* ---------- the skills without a story ---------- */
const rev = (n) => +[...String(n)].reverse().join(""), time = (h, m) => `${h}:${String(m).padStart(2, "0")}`, next = (h) => (h % 12) + 1, COIN = { p: 1, n: 5, d: 10, q: 25 }, SWAP = { d: "n", n: "d" }, WORTH = { penny: 1, nickel: 5, dime: 10 };
const frac = (n, d) => ({ n, d }), sum = (l) => l.reduce((a, b) => a + b, 0), sign = (x, y) => (x < y ? "<" : x > y ? ">" : "="), r4 = (x) => Math.round(x * 1e4) / 1e4;
/** Whole numbers for both, and what to divide by afterwards: 7.72 and 5.6 -> 772, 560, 100. */
const lined = (a, b) => { const p = 10 ** Math.max(...[a, b].map((x) => (String(x).split(".")[1] || "").length)); return [Math.round(a * p), Math.round(b * p), p]; };
/** Works a sum out from left to right, one sign after the other, brackets or not. */
const inARow = (t) => { const p = t.match(/[\d.]+|[+−×÷]/g); let v = +p[0]; for (let i = 1; i < p.length; i += 2) { const y = +p[i + 1]; v = p[i] === "+" ? v + y : p[i] === "−" ? v - y : p[i] === "×" ? v * y : v / y; } return v; };
const timesFirst = (t) => { const p = t.match(/[\d.]+|[+−×÷]/g); for (let i = 1; i < p.length;) { if (/[×÷]/.test(p[i])) p.splice(i - 1, 3, String(p[i] === "×" ? p[i - 1] * p[i + 1] : p[i - 1] / p[i + 1])); else i += 2; } return inARow(p.join(" ")); };
const isPrime = (n) => { for (let k = 2; k * k <= n; k++) if (n % k === 0) return false; return n > 1; };
const decimals = (t) => (String(t).split(".")[1] || "").length;

/**
 * BARE[tag](c) -> the values the mistake gives: numbers, { n, d } or texts. Or true / false, for a mistake that has no single value.
 * c = { id, t: title, n: the numbers in the title, key: the right answer (number, or { n, d }), text: its text, it: the text of the wrong choice,
 *       pic(name) = the arguments the picture was drawn with }
 */
export const BARE = {
  "off-by-one": (c) => (c.key.d ? [frac(c.key.n + 1, c.key.d), frac(c.key.n - 1, c.key.d)] : [c.key - 1, c.key + 1]),
  added: (c) => (c.key.d ? [frac(c.n[0] + c.n[2], c.n[1])] : [c.n[0] + c.n[1]]),
  subtracted: (c) => (c.key.d ? [frac(Math.abs(c.n[0] - c.n[2]), c.n[1])] : [Math.abs(c.n[0] - c.n[1])]),
  "no-regroup": (c) => { if (!/×/.test(c.t)) return [noCarry(c.n[0], c.n[1])]; const r = +digits(c.n[0], 1).map((d) => (d * c.n[1]) % 10).join(""); return [r < c.n[0] ? NaN : r]; },
  "flipped-digits": (c) => { const [a, b, p] = lined(c.n[0], c.n[1]); return [noTrade(a, b) / p]; },
  "swapped-digits": (c) => { if (c.id === "m1_tensones") return [c.n[1] * 10 + c.n[0]]; if (c.id === "m2_placevalue") return [[c.n[2], c.n[1], c.n[0]], [c.n[0], c.n[2], c.n[1]]].map((x) => +x.join("")); if (c.id === "m5_div") return [rev(c.key)]; const s = Math.round(c.key * 100); return [rev(String(s).padStart(2, "0")) / 100]; },
  "added-digits": (c) => [sum([...String(c.key)].map(Number))],
  "wrong-place": (c) => { if (c.id === "m1_tensones") return [c.n[0] % 10]; const d = +String(c.n[0]); return [-3, -2, -1, 0, 1, 2].map((k) => r4(d * 10 ** k)); },
  "digit-not-value": (c) => [c.n[0]],
  "lost-zero": (c) => [+String(c.key).replace(/0/g, "")],
  "extra-zero": (c) => [c.key * 10],
  "sign-flipped": (c) => (c.text === "=" ? false : [c.text === "<" ? ">" : "<"]),
  "hour-hand": (c) => { const [h, m] = c.pic("clock"); return m >= 30 ? [time(next(h), m)] : false; },
  "minute-hand": (c) => { const [h, m] = c.pic("clock"); return c.id === "m1_time" ? [time(h, m ? 0 : 30)] : [time(h, m / 5)]; },
  "swapped-hands": (c) => { const [h, m] = c.pic("clock"); return [time(m / 5, (h * 5) % 60)]; },
  "counted-coins": (c) => [c.pic("coins")[0].length],
  "swapped-coins": (c) => (/called/.test(c.t) ? Object.keys(WORTH) : /worth/.test(c.t) ? [1, 5, 10, 25] : [sum(c.pic("coins")[0].map((k) => COIN[SWAP[k] || k]))]),
  "skipped-one": (c) => [c.key + c.n[0]],
  "wrong-jump": (c) => [1, 10].filter((j) => j !== c.n[0]).map((j) => c.n[c.n.length - 1] + j),
  "added-factors": (c) => (c.id === "m5_convert" ? [c.n[0] + c.key / c.n[0]] : c.key.d ? [frac(c.n[0] + c.n[1], c.n[2])] : [r4(c.n[0] + c.n[1])]),
  // a groups of b: one group more or less is b more or less
  "one-group-off": (c) => { if (c.id === "m4_divrem") { const [q, r] = c.text.split(" R").map(Number); return [q - 1, q + 1].map((x) => `${x} R${r}`); } if (c.id === "m5_div") return [c.key - 1, c.key + 1];
    const size = c.id === "m3_area" ? c.pic("rectArea")[0] : c.id === "m5_convert" ? c.key / c.n[0] : c.id === "m4_mult" ? c.n[0] : c.n[1]; return [c.key - size, c.key + size]; },
  "group-size-off": (c) => { const count = c.id === "m3_area" ? c.pic("rectArea")[1] : c.n[0]; return [c.key - count, c.key + count]; },
  "one-layer-off": (c) => { const [l, w] = c.pic("prism"); return [c.key - l * w, c.key + l * w]; },
  "subtracted-not-divided": (c) => [c.n[0] - c.n[1]],
  "rounded-wrong-way": (c) => { const [x, p] = place(c), lo = Math.floor(x / p + 1e-9) * p; return [lo, lo + p].map(r4).filter((v) => v !== c.key); },
  "rounded-wrong-place": (c) => { const [x, p] = place(c); return (c.id === "m5_decPlace" ? [p * 10] : [p === 10 ? 100 : p / 10]).map((o) => r4(Math.floor(x / o + 0.5 + 1e-9) * o)); },
  "counted-unshaded": (c) => { if (/^Which picture/.test(c.t)) return [frac(c.n[1] - c.n[0], c.n[1])]; const g = c.pic("hundredGrid"); if (g) return [(100 - g[0]) / 100]; const [n, d] = shaded(c); return [frac(d - n, d)]; },
  "part-to-part": (c) => { const [n, d] = shaded(c); return [frac(n, d - n)]; },
  "flipped-fraction": (c) => { const [n, d] = shaded(c); return [frac(d, n)]; },
  "perimeter-for-area": (c) => { const [w, h] = c.pic("rectArea"); return [2 * (w + h)]; },
  "area-for-perimeter": (c) => { const [w, h] = c.pic("rectArea"); return [w * h]; },
  "added-sides": (c) => [sum((c.pic("rectArea") || []).slice(0, 2).concat((c.pic("prism") || []).slice(0, 3)))],
  "half-way-around": (c) => [c.key / 2],
  "missed-a-side": (c) => { const [w, h] = c.pic("rectArea"); return [c.key - w, c.key - h]; },
  "missed-place-shift": (c) => [c.n[0] * sum([...String(c.n[1])].map(Number))],
  "missed-cross-parts": (c) => { const [a, b] = c.n; return [Math.floor(a / 10) * Math.floor(b / 10) * 100 + (a % 10) * (b % 10)]; },
  "remainder-too-big": (c) => { const [q, r] = c.text.split(" R").map(Number); return [`${q - 1} R${r + c.n[1]}`]; },
  "called-it-prime": (c) => !isPrime(+c.it),
  "added-top-and-bottom": (c) => { if (/\?\//.test(c.t)) return [c.n[0] + c.n[2] - c.n[1]]; const k = c.key.n / c.n[0]; return [frac(c.n[0] + k, c.n[1] + k)]; },
  "changed-only-top": (c) => [frac(c.key.n, c.n[1])], "changed-only-bottom": (c) => [frac(c.n[0], c.key.d)],
  "compared-tops": (c) => [sign(c.n[0], c.n[2])], "compared-bottoms": (c) => (c.n[0] === c.n[2] ? false : [sign(c.n[1], c.n[3])]),
  "combined-bottoms": (c) => (/\+/.test(c.t) ? [frac(c.n[0] + c.n[2], c.n[1] + c.n[3])] : [frac(c.n[0] - c.n[2], Math.abs(c.n[1] - c.n[3]))]),
  "kept-old-tops": (c) => { const [a, b, x, d] = c.n; let L = b; while (L % b || L % d) L++; return [frac(/\+/.test(c.t) ? a + x : Math.abs(a - x), L)]; },
  "multiplied-bottom": (c) => [frac(c.n[0] * c.n[1], c.n[0] * c.n[2]), frac(c.n[1], c.n[0] * c.n[2])],
  "skipped-divide": (c) => [c.n[0] * c.n[2]],
  "stopped-early": (c) => (c.id === "m4_fracEquiv" ? [c.n[2] / c.n[1]] : c.id === "m5_volume" ? [c.pic("prism")[0] * c.pic("prism")[1]] : [c.n[2] / c.n[1]]),
  "found-the-rest": (c) => [c.n[2] - c.key],
  "longer-is-bigger": (c) => decimals(c.it) > decimals(c.text),
  "dropped-point": (c) => [+String(c.text).replace(/^0*\.0*/, "")],
  "point-misplaced": (c) => [-3, -2, -1, 1, 2, 3].map((k) => r4(c.key * 10 ** k)),
  "not-lined-up": (c) => { const p = 10 ** Math.max(...c.n.map(decimals)), whole = c.n.map((x) => +String(x).replace(".", "")); return [sum(whole) / p]; },
  "left-to-right": (c) => (/\(/.test(c.t) ? false : [inARow(sumOf(c.t))]),
  "ignored-parentheses": (c) => (/\(/.test(c.t) ? [timesFirst(sumOf(c.t))] : false),
  "surface-for-volume": (c) => { const [l, w, h] = c.pic("prism"); return [2 * (l * w + l * h + w * h)]; },
  "converted-wrong-way": (c) => [c.n[0] * c.n[0] / c.key],
  "wrong-unit-fact": (c) => [10, 100].filter((f) => f !== c.key / c.n[0]).map((f) => c.n[0] * f),
  "one-unit-only": (c) => [c.key / c.n[0]],
  "wide-or-narrow": (c) => /acute|obtuse/.test(c.text) && /acute|obtuse/.test(c.it)
};
const sumOf = (t) => t.replace(/^What is |\?$/g, "");
const place = (c) => [c.n[0], /tenth/.test(c.t) ? 0.1 : /hundredth/.test(c.t) ? 0.01 : c.n[1]];
const shaded = (c) => (c.pic("fractionBar") || c.pic("fractionCircle"));

/** Is what the tag says true for this wrong choice? "" when it is, else what is wrong. a = the choice, q = the question, drawn = its pictures' arguments. */
export function untrue(id, a, q, drawn) {
  const f = BARE[a.why]; if (!f) return `nobody can work out what the mistake ${a.why} gives`;
  const num = (t) => { const s = String(t).replace(/,/g, ""), m = /^(\d+)\/(\d+)$/.exec(s); return m ? { n: +m[1], d: +m[2] } : /^[$¢]?[\d.]+¢?$/.test(s) ? +s.replace(/[$¢]/g, "") * (/\$/.test(s) ? 100 : 1) : s; };
  const it = num(a.text), text = String(q.answers.find((x) => x.correct).text);
  const got = f({ id, t: q.title, n: (q.title.match(/\d[\d,]*(?:\.\d+)?/g) || []).map((x) => +x.replace(/,/g, "")), key: num(text), text, it: String(a.text), pic: (k) => (drawn.find((x) => x[0] === k) || [])[1] });
  if (got === true) return "";
  const eq = (x) => (it.d || x.d ? (it.d ? it.n / it.d : it) - (x.d ? x.n / x.d : x) === 0 || Math.abs((it.d ? it.n / it.d : it) - (x.d ? x.n / x.d : x)) < 1e-9 : typeof it === "number" ? Math.abs(it - x) < 1e-6 * Math.max(1, it) : it === x);
  return got && got.some(eq) ? "" : `${a.why} would give ${got ? got.map((x) => (x.d ? `${x.n}/${x.d}` : x)).join(" or ") : "nothing here"}, not ${a.text}`;
}

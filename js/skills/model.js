/* Snow Day skills: the solution model (package L-08). A math question's make() says how the question is solved, with the very
   numbers it made the question from. The board's steps, the reason after a miss and the ready-made grid are all drawn from
   it, so they cannot disagree with the question. Nothing reads the question's text; no model = a blank board.

     model = { v:1, kind, quantities, steps, answer, short?, setup? }
     quantity = { id, value, from, of?, k?, seen, at?, extra? }   (at = [start, end] of the number in a word problem's story; extra = nobody needs it)
                from: "text" | "pic" | "choice" (in the question), "fact" (known: 1 foot = 12 inches),
                "digit" | "place" (of a number: the 4 in 47, or the 40; k = which place), "carry" (of a step), "part" (number k
                of a step's list), "fit" (the most hundreds, tens or ones (k) of the divisor in what is left)
     step = { id, op, args, result, say, ask }       args are ids of quantities and earlier steps
                say = the step with its result. ask = the same with ▢ for all that is still to be found: safe before the answer
     setup = { op, rows }                            the question's own numbers for a grid; never a result
   Values are whole numbers, "8.05", { n, d }, { q, r } (with a remainder), { h, m } (a time) or a word; never a binary fraction.
   tests/check_steps.mjs works every step again by itself, for thousands of questions of every kind. */
(function (SD) {
  "use strict";
  const BLANK = "▢", PLACES = ["ones", "tens", "hundreds", "thousands", "ten thousands"], cap = (s) => s[0].toUpperCase() + s.slice(1);
  /** Known mistakes: the tag on a wrong answer -> what the child is told. It must be true for the very numbers of the question: the
      checkers work out what the mistake would give (tests/lib/slips.mjs), and a tag they cannot work out is refused. No numbers in them, so that each can be recorded
      once. The same tags with a line for the teacher: content/error_tags.json. */
  const TAGS = {
    "off-by-one": "So close! You are just one off.",
    "added": "You added. This one asks you to take away.",
    "subtracted": "You took away. This one asks you to add.",
    "no-regroup": "Remember to carry when a place makes ten or more.",
    "flipped-digits": "There is not enough on top in one place. Trade first.",
    "swapped-digits": "The digits are in each other’s places.",
    "added-digits": "You added the digits. Think about the place each one is in.",
    "wrong-place": "That is a different place. Check which place it is.",
    "digit-not-value": "That is the digit. What is it worth in its place?",
    "lost-zero": "A zero is missing. It holds an empty place.",
    "extra-zero": "There is an extra zero at the end.",
    "sign-flipped": "The sign is turned around. It opens toward the bigger one.",
    "hour-hand": "The short hand has not reached the next number yet.",
    "minute-hand": "The long hand shows the minutes.",
    "swapped-hands": "The hands are mixed up. The short hand shows the hour.",
    "counted-coins": "You counted the coins. Add up what each coin is worth.",
    "swapped-coins": "Two coins got mixed up. Check what each one is worth.",
    "skipped-one": "You jumped one time too many.",
    "wrong-jump": "Check how big each jump is.",
    "added-factors": "You added the two numbers. Think of equal groups.",
    "one-group-off": "That is one group too many or too few.",
    "one-layer-off": "That is one layer too many or too few.",
    "subtracted-not-divided": "You took away. Think of equal groups.",
    "rounded-wrong-way": "Check which one it is closer to.",
    "rounded-wrong-place": "You rounded to a different place.",
    "counted-unshaded": "You counted the parts that are not shaded.",
    "part-to-part": "The bottom number counts all the parts, shaded or not.",
    "flipped-fraction": "The top and the bottom are switched.",
    "perimeter-for-area": "That is the distance around. Area is the space inside.",
    "area-for-perimeter": "That is the space inside. Perimeter is the distance around.",
    "added-sides": "You added the sides. Multiply them to fill the space inside.",
    "half-way-around": "You added two sides. Go all the way around.",
    "missed-a-side": "One side is missing. Go all the way around.",
    "missed-place-shift": "One digit stands for tens. Its part needs a zero at the end.",
    "missed-cross-parts": "Two parts are missing. Multiply each part by both parts.",
    "remainder-too-big": "So much is left over that it makes another group.",
    "called-it-prime": "That number can be split into equal groups, so it is not prime.",
    "added-top-and-bottom": "You added to the top and the bottom. Multiply them instead.",
    "changed-only-top": "Only the top changed. Do the same to the bottom.",
    "changed-only-bottom": "Only the bottom changed. Do the same to the top.",
    "compared-tops": "You looked only at the top numbers. The size of the parts matters too.",
    "compared-bottoms": "You looked only at the bottom numbers. More parts means smaller parts.",
    "combined-bottoms": "The bottom number tells the size of the parts. Only the tops are added or taken away.",
    "kept-old-tops": "When the bottom number changes, the top changes too.",
    "multiplied-bottom": "Multiply only the top. The size of the parts stays the same.",
    "skipped-divide": "You multiplied. You still need to divide by the bottom number.",
    "stopped-early": "That is only the first step. There is one more.",
    "found-the-rest": "That is the other part, the one left over.",
    "longer-is-bigger": "More digits do not make a decimal bigger. Look at the tenths first.",
    "dropped-point": "The decimal point is missing.",
    "point-misplaced": "The decimal point is in the wrong place.",
    "not-lined-up": "Line up the decimal points first.",
    "left-to-right": "You went from left to right. Multiply and divide come first.",
    "ignored-parentheses": "The part in parentheses comes first.",
    "surface-for-volume": "That is the outside of the box. Volume is the space inside.",
    "converted-wrong-way": "You multiplied. Bigger units means fewer of them, so divide.",
    "wrong-unit-fact": "Check how many small units make one big one.",
    "one-unit-only": "That is for just one of them.",
    "wide-or-narrow": "Check it with a square corner. Is it smaller or wider?",
    "extra-number": "One number is extra. You do not need it.",
    "skipped-first-step": "You left out a step. Something else has to be found first.",
    "wrong-order": "Those are the right steps, but in the wrong order.",
    "added-at-end": "Good start! The last step takes away, but you added.",
    "subtracted-at-end": "Good start! The last step adds, but you took away.",
    "wrong-first-step": "The first step went the wrong way. Check if it adds or takes away.",
    "added-all": "You added all the numbers. Think about what happens in the story.",
    "multiplied": "You multiplied. This one asks you to divide.",
    "group-size-off": "Each group is one too big or one too small.",
    "story-number": "That number is in the story, but it is not the answer.",
    "put-together": "You put them together. This one asks how many more.",
    "one-hour-only": "That is for just one hour. The story has more hours.",
    "divided": "You divided. This one asks how many more.",
    "left-some-out": "Some are left over. They need a place too.",
    "counted-part-group": "The last one is not full, so it does not count.",
    "gave-the-remainder": "That is what is left over. The question asks for something else.",
    "gave-the-groups": "That is how many groups there are. The question asks what is left over."
  };

  /* ---------- Exact numbers ---------- */
  const places = (v) => (typeof v === "string" ? (v.split(".")[1] || "").length : 0);
  /** [top, bottom] of a value. */
  const rat = (v) => (typeof v === "number" ? [v, 1] : typeof v === "string" ? [Math.round(+v * 10 ** places(v)), 10 ** places(v)] : [v.n, v.d]);
  const dec = (x) => (Number.isInteger(x) ? x : String(+x.toFixed(6)));
  function calc(op, list) {
    const frac = list.find((v) => v.d);
    return list.slice(1).reduce((x, y) => {
      const [a, b] = rat(x), [c, d] = rat(y);
      if (frac) return { n: op === "+" ? a * d / b + c : a - c * b / d, d: op === "+" ? d : b };      // only ever of like fractions
      return dec(op === "+" ? (a * d + c * b) / (b * d) : op === "−" ? (a * d - c * b) / (b * d) : op === "×" ? a * c / (b * d) : a * d / (b * c));
    }, list[0]);
  }
  const show = (v) => (typeof v === "number" ? String(v).replace(/\B(?=(\d{3})+$)/g, ",") : typeof v === "string" ? v : v.d ? `${v.n}/${v.d}` : v.h ? `${v.h}:${String(v.m).padStart(2, "0")}` : `${v.q} R${v.r}`);
  /** The digit k places left of the ones (right of them when k is under 0). */
  const digit = (v, k) => (k < 0 ? +(String(v).split(".")[1] || "")[-k - 1] || 0 : Math.floor(v / 10 ** k) % 10);

  /** Model(kind) starts a model. Every quantity and step it hands back can go into a later step's args. */
  function Model(kind) {
    const Qs = [], steps = [], m = {}; let short = "", setup;
    const quantity = (value, from, seen, of, k) => { const q = { id: "q" + (Qs.length + 1), value, from, seen }; if (of) q.of = [].concat(of).map((x) => x.id); if (k != null) q.k = k; Qs.push(q); return q; };
    const val = (x) => (x.op ? x.result : x.value);
    m.text = (v) => quantity(v, "text", true);                 // written in the question, or beside its picture
    m.pic = (v) => quantity(v, "pic", false);                  // to be read or counted from the picture
    m.choice = (v) => quantity(v, "choice", false);            // stands only in the answers
    m.fact = (v) => quantity(v, "fact", true);
    m.digit = (x, k) => quantity(digit(val(x), k), "digit", !!x.seen, x, k);
    m.place = (x, k) => quantity(digit(val(x), k) * 10 ** k, "place", !!x.seen, x, k);
    m.part = (s, k) => quantity(s.result[k], "part", false, s, k);
    /** One step. say: "#" becomes the sum with its result, "@" the result. o.r = the result, where it is not a sum.
        o.more = said only with the result. o.ask = what to say before it, where blanks alone would not do. */
    m.step = function (op, args, say, o) {
      o = o || {};
      const list = args.map(val), result = o.r !== undefined ? o.r : calc(op, list), sum = (f, r) => args.map(f).join(` ${op} `) + " = " + r;
      const put = (eq, r) => (t) => t.replace(/#/g, () => eq).replace(/@/g, () => r), res = Array.isArray(result) ? "" : show(result);
      const s = { id: "s" + (steps.length + 1), op, args: args.map((x) => x.id), result,
        say: put(sum((x) => show(val(x)), res), res)(say) + (o.more ? " " + o.more : ""),
        ask: put(sum((x) => (x.seen ? show(val(x)) : BLANK), BLANK), BLANK)(o.ask || say) };
      steps.push(s); return s;
    };
    /** The whole explanation in one line, for when the steps are too long to be read under a question. */
    m.short = (t) => { short = t; };
    m.setup = (op, a, b) => { setup = { op, rows: [show(a.value), show(b.value)].map((x) => x.replace(/,/g, "")) }; };

    /* ----- the written ways, place by place ----- */
    /** Column adding: from the ones, carrying where a place makes ten or more. */
    m.add = function (A, B) {
      const a = A.value, b = B.value, top = Math.max(a, b), out = []; let carry = null, any = false;
      for (let k = 0; 10 ** k <= top; k++) {
        const list = [A, B].filter((x) => 10 ** k <= x.value).map((x) => m.digit(x, k)).concat(carry || []); carry = null;
        if (list.length < 2) { out.unshift(list[0]); continue; }
        const n = list.reduce((t, x) => t + x.value, 0), over = n > 9 && 10 ** (k + 1) <= top;
        const s = m.step("+", list, `${cap(PLACES[k])}: #.`, over ? { more: `Write ${n % 10}, carry 1.` } : {});
        if (over) { any = true; carry = quantity(1, "carry", false, s); }
        out.unshift(s);
      }
      const eq = `${show(a)} + ${show(b)}`;
      m.step("digits", out, `So ${eq} = @.`, { r: a + b });
      m.short(`Add each place, starting with the ones.${any ? " Carry when a place makes 10 or more." : ""} ${eq} = ${show(a + b)}.`); m.setup("+", A, B);
    };
    /** Column subtracting: first the trades, where there are any, then place by place. */
    m.sub = function (A, B) {
      const a = A.value, b = B.value, L = String(a).length, t = [], out = []; let short1 = -1;
      for (let k = 0; k < L; k++) {
        t[k] = digit(a, k) + (t[k] || 0);                      // t[k] holds -1 when the place before took one
        if (t[k] < digit(b, k)) { t[k] += 10; t[k + 1] = -1; if (short1 < 0) short1 = k; }
      }
      let T = null;
      if (short1 >= 0) {
        const high = t.map((n, k) => [n, k]).reverse().filter(([n, k]) => n || k < L - 1), need = m.digit(B, short1), names = high.map(([n, k]) => `${n} ${n === 1 ? PLACES[k].slice(0, -1) : PLACES[k]}`);
        T = m.step("trade", [A, need], `There are not enough ${PLACES[short1]} to take away ${need.value}, so trade.`, { r: t.slice().reverse(), more: `${show(a)} is ${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}.` });
      }
      for (let k = 0; k < L; k++) {
        const x = T ? m.part(T, L - 1 - k) : m.digit(A, k);
        if (10 ** k > b) { out.unshift(x); continue; }
        out.unshift(m.step("−", [x, m.digit(B, k)], `${cap(PLACES[k])}: #.`));
      }
      const eq = `${show(a)} − ${show(b)}`;
      m.step("digits", out, `So ${eq} = @.`, { r: a - b });
      m.short(`Subtract each place, starting with the ones.${T ? " Trade when there are not enough." : ""} ${eq} = ${show(a - b)}.`); m.setup("−", A, B);
    };
    /** Multiplying by parts: each place of S times the other number, then all of it together. */
    m.times = function (A, B, S) {
      const other = S === A ? B : A, n = S.value, ks = [...String(n)].map((_, i, x) => x.length - 1 - i).filter((k) => digit(n, k)), two = (x) => (S === A ? [x, B] : [A, x]);
      m.setup("×", A, B);
      if (ks.length < 2) {
        if (n < 10 || S === A) return m.step("×", [A, B], "#.");
        return m.step("×", [m.step("×", [A, m.digit(S, ks[0])], "#."), m.fact(10)], "Then ten times that: #.");
      }
      const list = ks.map((k) => m.step("×", two(m.place(S, k)), "#."));
      return m.step("+", list, `Add them: #.`);
    };
    /** Long division without a remainder: as many hundreds, then tens, then ones of the divisor as fit. */
    m.divide = function (N, D) {
      const d = D.value, q = N.value / d, got = []; let left = N;
      m.setup("÷", N, D);
      for (let k = String(q).length - 1; k >= 0; k--) {
        if (!digit(q, k)) continue;
        const f = quantity(digit(q, k) * 10 ** k, "fit", false, [left, D], 10 ** k), last = !(q % 10 ** k); got.push(f);
        const p = m.step("×", [D, f], `#.`, { ask: `How many ${PLACES[k]} fit? #.`, more: last ? "Nothing is left." : "" });
        if (!last) left = m.step("−", [left, p], "#.");
      }
      if (got.length > 1) m.step("+", got, `#, so ${show(N.value)} ÷ ${d} = @.`);
      else m.step("÷", [N, D], "So #.");
      m.short(`${d} × ${show(q)} = ${show(N.value)}, so ${show(N.value)} ÷ ${d} = ${show(q)}.`);
    };

    m.end = function () {
      const o = { v: 1, kind, quantities: Qs, steps, answer: steps[steps.length - 1].result };
      if (short) o.short = short; if (setup) o.setup = setup;
      return o;
    };
    return m;
  }
  /** Joins what must stay on one line with spaces that do not break: a sum up to its result ("35 − 15 = 20", "32 R7"), a number and its word
      ("6 tables"). A very long sum may break before its "=". */
  const NB = "\u00A0";
  Model.glue = (t) => t.replace(/([\d¢▢)]) ([+−×÷=]) (?=[\d$▢(])/g, `$1${NB}$2${NB}`).replace(/(\d) (?=R\d)/g, "$1" + NB).replace(/([\d¢]) (?=[a-z])/g, "$1" + NB)
    .replace(/[\d$▢(][^ ]*\u00A0=\u00A0[^ ]*/g, (sum) => (sum.length > 28 ? sum.replace(NB + "=", " =") : sum));
  const LONG = 170;                 // letters the reason after a miss may have, so that the card and the games' banners can show it
  /** The reason in words: all the steps, or the short line when they are too many. */
  Model.explain = (o) => { const all = o.steps.map((s) => s.say).join(" "); return o.short && all.length > LONG ? o.short : all; };
  /** For a wrong answer that no known mistake gives: true for any of them. */
  Model.PLAIN = "That is not it. Here is how to do it.";
  Model.show = show; Model.dec = dec; Model.TAGS = TAGS; Model.BLANK = BLANK;
  SD.Model = Model;
})(window.SD);

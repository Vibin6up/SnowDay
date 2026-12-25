/* Snow Day word problems, book 4: one and two steps with bigger numbers, "times as many", money, time and weight. No remainders.
   How a story is written: word_kit.js. Sentences of at most 15 words, one question at the end. */
(function (SD) {
  "use strict";
  if (!SD.Words) return;
  const div = (v) => v.b * v.q;
  /** What a person would pay with: the next ten dollars, or the next twenty above a hundred. */
  const bill = (v) => { const by = v.a * v.b < 100 ? 10 : 20; return (Math.floor(v.a * v.b / by) + 1) * by; };
  SD.Words.book(4, (T) => {
    /* ----- one step ----- */
    T("huge-snowman", "compare", { a: "11-20 14-28 18-36", b: "3-4 3-5 4-6" }, "A small snowman is {a} inches tall.|A huge snowman is {b} times as tall.", "How many inches tall is the huge snowman?",
      [["×", "b", "a", "The huge one is that many times the small one"]], [2, "The huge snowman wears a scarf that is {x} inches long.", "40-60"], { one: ["small snowman", "inch", "for each small snowman"], plus: "You added. Think of small snowmen, one on top of the other." });
    T("times-as-many-shells", "compare", { b: "3-6 5-12 8-19", q: "3-4 3-6 4-9", t: div }, "{A} has {t} shells.|{B} has {b} shells.", "How many times as many shells does {A} have as {B}?",
      [["÷", "t", "b", "Find how many groups of {b} fit in {t}"]], [2, "The shells fill {x} jars.", "10-12"], { counts: true, most: (v) => v.t, one: ["group"] });
    T("how-many-more-shells", "compare", { b: "3-6 5-12 8-19", q: "3-4 3-6 4-9", t: div }, "{A} has {t} shells.|{B} has {b} shells.", "How many more shells does {A} have than {B}?",
      [["−", "t", "b", "Find how far apart {t} and {b} are"]], [2, "The shells fill {x} jars.", "10-12"], { wrong: (v) => [[v.q, "divided"]] });
    T("laps-this-winter", "compare", { b: "3-4 3-6 5-9", q: "12-25 18-45 34-78", t: div }, "{A} skated {t} laps this winter.|{A} skated {b} times as many laps as {B}.", "How many laps did {B} skate?",
      [["÷", "t", "b", "{A}’s laps are {b} equal groups of {B}’s laps"]], [2, "The rink opened {x} weeks ago.", "10-14"]);
    T("snow-train", "groups", { a: "3-5 4-7 6-9", b: "24-48 36-75 64-98" }, "A snow train takes {b} people up the hill on each trip.|It makes {a} trips up each day.", "How many people does the train carry up in one day?",
      [["×", "a", "b", "Each trip is an equal group"]], [2, "Each trip takes {x} minutes.", "35-55"], { one: ["trip", "person", "on each trip"] });
    T("ski-classes", "groups", { b: "3-5 4-7 5-9", q: "8-14 11-18 13-28", t: div, ok: (v) => v.t <= 200 }, "A ski school puts {t} people into {b} equal groups.", "How many people are in each group?",
      [["÷", "t", "b", "Share the people into equal groups"]], [1, "The ski school has {x} coaches.", "10-12"], { most: (v) => v.t });
    T("road-salt", "join", { a: "1200-2400 2100-3900 3200-5400", b: "1100-2300 1600-3400 2600-4500" }, "A town used {a} pounds of salt on its roads in December.|It used {b} pounds in January.", "How many pounds of salt did the town use in December and January?",
      [["+", "a", "b", "Put the two months together"]], [2, "It used {x} pounds in March.", "210-890"]);
    /* ----- two steps ----- */
    T("storm-minutes", "measure", { a: "2-3 2-6 3-11", b: "10-30/5 5-55/5 11-58" }, "A snowstorm lasts for {a} hours and {b} minutes.", "How many minutes does the snowstorm last in all?",
      [["×", "a", "60!", "First, change the hours to minutes, 60 for each"], ["+", 1, "b", "Then add the other minutes"]], [1, "The storm leaves {x} inches of snow.", "12-20"],
      { wrong: (v) => [[v.a * 100 + v.b, "wrong-unit-fact"], [60 + v.b, "one-hour-only"]] });
    T("mug-change", "measure", { a: "2-3 3-6 4-9", b: "4-9 7-14 12-28", c: bill }, "{A} buys {a} mugs for ${b} each.|{A} gives the shop ${c}.", "How much money does {A} get back?",
      [["×", "a", "b", "First, find what the mugs cost"], ["−", "c", 1, "Then take that away from what {A} gives"]], [1, "The shop sells hats for ${x} each.", "5-11"], { most: (v) => v.c });
    T("boxes-of-candles", "join", { a: "4-6 6-9 7-9", b: "12-18 16-28 24-48", c: "15-35 40-90 95-160", ok: (v) => v.a * v.b > v.c + 15 }, "A shop gets {a} boxes with {b} candles in each box.|It sells {c} of the candles in one week.", "How many of the candles are left?",
      [["×", "a", "b", "First, find how many candles there are"], ["−", 1, "c", "Then take away the ones the shop sells"]], [2, "Each candle burns for {x} hours.", "5-8"], { most: (v) => v.a * v.b });
    T("ski-trip-vans", "groups", { c: "5-6 6-8 7-9", q: "3-5 5-8 7-12", a: (v) => Math.floor(v.c * v.q * (0.12 + Math.random() * 0.25)), b: (v) => v.c * v.q - v.a, ok: (v) => v.a > 2 }, "A group of {a} grown-ups and {b} kids goes on a ski trip.|Each van holds {c} people.|Every van is full.", "How many vans does the group fill?",
      [["+", "a", "b", "First, find how many people go"], ["÷", 1, "c", "Then make equal groups, one for each van"]], [3, "The drive is {x} miles long.", "20-45"], { most: (v) => v.a + v.b });
    T("rope-for-swings", "measure", { c: "3-4 4-6 5-8", q: "6-12 9-18 13-24", b: "4-9 8-15 12-35", a: (v) => v.c * v.q + v.b }, "A rope is {a} feet long.|{A} cuts off {b} feet.|Then {A} cuts the rest into {c} equal pieces.", "How many feet long is each equal piece?",
      [["−", "a", "b", "First, find how much rope is left"], ["÷", 1, "c", "Then share it into equal pieces"]], [1, "The rope weighs {x} pounds.", "4-9"], { most: (v) => v.a });
    T("loaded-sled", "measure", { a: "3-5 4-7 6-9", b: "12-18 15-28 22-38", c: "20-35 30-55 45-85" }, "A big sled weighs {c} pounds when it is empty.|Workers load it with {a} boxes that weigh {b} pounds each.", "How many pounds do the big sled and the boxes weigh together?",
      [["×", "a", "b", "First, find what all the boxes weigh"], ["+", 1, "c", "Then add the empty sled"]], [2, "A small sled weighs {x} pounds.", "10-19"]);
    T("cans-of-food", "compare", { a: "12-20 18-40 35-75", b: "2-3 3-5 4-6" }, "{A} brings {a} cans of food.|{B} brings {b} times as many cans as {A}.", "How many cans do {A} and {B} bring in all?",
      [["×", "b", "a", "First, find how many cans {B} brings"], ["+", 1, "a", "Then add the cans {A} brings"]], [2, "The cans fill {x} boxes.", "7-10"]);
    T("two-pine-trees", "compare", { a: "11-15 14-24 18-35", b: "3-4 3-5 4-6" }, "A small pine tree costs ${a}.|A tall pine tree costs {b} times as much.", "How much more does the tall tree cost than the small tree?",
      [["×", "b", "a", "First, find what the tall tree costs"], ["−", 1, "a", "Then take away what the small tree costs"]], [2, "A star costs ${x}.", "7-16"], { most: (v) => v.a * v.b });
    T("skating-time-left", "measure", { a: "2-3 2-4 3-5", b: "15-55/5 35-95/5 65-115/5" }, "{A} plans to skate for {a} hours today.|So far, {A} has skated for {b} minutes.", "How many more minutes will {A} skate?",
      [["×", "a", "60!", "First, change the hours to minutes, 60 for each"], ["−", 1, "b", "Then take away the minutes already skated"]], [2, "The rink is {x} meters long.", "40-60"],
      { wrong: (v) => [[v.a * 100 - v.b, "wrong-unit-fact"], [60 - v.b, "one-hour-only"]], most: (v) => v.a * 60 });
    T("boxes-of-apples", "groups", { b: "4-6 5-8 6-9", q: "7-12 12-24 18-36", t: div, c: "2-3 2-4 3-5", ok: (v) => v.c < v.b }, "A farm packs {t} pounds of apples into {b} boxes.|Each box holds the same amount.|A baker buys {c} of the boxes.", "How many pounds of apples does the baker buy?",
      [["÷", "t", "b", "First, find what is in one box"], ["×", 1, "c", "Then find what is in the boxes the baker buys"]], [3, "The farm is {x} miles from town.", "11-19"], { most: (v) => v.t });
    T("stacks-of-chairs", "groups", { a: "4-7 5-10 7-12", c: "3-7 5-12 8-20", q: "5-9 5-12 6-12", b: (v) => v.c * v.q / v.a, ok: (v) => Number.isInteger(v.b) && v.b >= 5 && v.b <= 20 }, "A hall has {a} rows with {b} chairs in each row.|After the show, {A} puts all the chairs into {c} equal stacks.", "How many chairs are in each stack?",
      [["×", "a", "b", "First, find how many chairs there are"], ["÷", 1, "c", "Then share them into equal stacks"]], [1, "The show lasts {x} minutes.", "20-40"], { most: (v) => v.a * v.b });
  });
})(window.SD);

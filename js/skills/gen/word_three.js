/* Snow Day word problems, book 3: one and two steps; adding and taking away within 1,000, multiplying and dividing within 100.
   How a story is written: word_kit.js. Sentences of at most 15 words, one question at the end. */
(function (SD) {
  "use strict";
  if (!SD.Words) return;
  const FEW = "3-5 3-7 4-9", EACH = "3-6 4-8 5-10";
  SD.Words.book(3, (T) => {
    /* ----- one step ----- */
    T("sled-seats", "groups", { a: "4-7 5-10 6-14", b: "2-3 2-4 3-5" }, "There are {a} long sleds at the top of the hill.|Each sled holds {b} kids.", "How many kids can ride at the same time?",
      [["×", "a", "b", "Each sled is an equal group"]], [1, "The hill has {x} pine trees.", "10-19"]);
    T("horse-carrots", "groups", { b: FEW, q: EACH, t: (v) => v.b * v.q }, "{A} has {t} carrots to share among {b} horses.|Each horse gets the same number of carrots.", "How many carrots does each horse get?",
      [["÷", "t", "b", "Share the carrots into equal groups"]], [2, "The barn has {x} doors.", "2-5"]);
    T("muffin-rows", "groups", { a: FEW, b: EACH }, "A baker sets out {a} rows of muffins.|Each row has {b} muffins.", "How many muffins does the baker set out?",
      [["×", "a", "b", "Each row is an equal group"]], [2, "The muffins cost ${x} each.", "2-3"]);
    T("weekend-tickets", "parts", { a: "120-250 180-400 260-520", b: "110-240 150-380 230-460" }, "The ice rink sold {a} tickets on Saturday.|It sold {b} tickets on Sunday.", "How many tickets did the rink sell in the two days?",
      [["+", "a", "b", "Put the two days together"]], [2, "The rink is open for {x} hours each day.", "8-11"]);
    T("two-trails", "compare", { a: "300-500 450-750 600-960", b: "110-280 180-420 250-570", ok: (v) => v.a > v.b + 40 }, "The forest trail is {a} meters long.|The lake trail is {b} meters long.", "How many meters longer is the forest trail?",
      [["−", "a", "b", "Find the difference between the two trails"]], [2, "The lake trail has {x} signs along the way.", "12-29"]);
    T("ribbon-pieces", "measure", { b: FEW, q: EACH, t: (v) => v.b * v.q }, "{A} has a ribbon that is {t} feet long.|{A} cuts it into pieces that are each {b} feet long.", "How many pieces does {A} make?",
      [["÷", "t", "b", "Find how many equal pieces fit in the ribbon"]], [2, "{A} started with {x} colors to pick from.", "11-14"]);
    /* ----- two steps ----- */
    T("bags-of-cones", "join", { a: FEW, b: EACH, c: "3-9 6-15 11-28", ok: (v) => v.a * v.b + v.c <= 100 }, "{A} fills {a} bags with {b} pine cones each.|Then {A} finds {c} more pine cones.", "How many pine cones does {A} have in all?",
      [["×", "a", "b", "First, find how many are in the bags"], ["+", 1, "c", "Then add the ones {A} finds later"]], [2, "The walk takes {x} minutes.", "20-45"]);
    T("cookie-trays", "join", { a: FEW, b: EACH, c: "3-8 6-15 11-30", ok: (v) => v.a * v.b > v.c + 4 }, "{A} bakes {a} trays of cookies with {b} cookies on each tray.|The skaters eat {c} of the cookies.", "How many cookies are left?",
      [["×", "a", "b", "First, find how many cookies there are"], ["−", 1, "c", "Then take away the ones the skaters eat"]], [1, "They bake for {x} minutes.", "9-14"]);
    T("marshmallow-cups", "groups", { c: "2-4 3-6 4-9", q: "4-6 4-8 5-10", a: (v) => Math.floor(v.c * v.q * (0.3 + Math.random() * 0.4)), b: (v) => v.c * v.q - v.a, ok: (v) => v.a > 3 && v.b > 3 }, "{A} has {a} marshmallows, and {B} has {b} marshmallows.|They share all of them equally among {c} cups of cocoa.", "How many marshmallows go in each cup?",
      [["+", "a", "b", "First, put all the marshmallows together"], ["÷", 1, "c", "Then share them among the cups"]], [2, "The kitchen has {x} chairs.", "2-6"]);
    T("candle-tables", "groups", { c: "2-4 3-6 4-9", q: "3-6 4-8 5-10", b: "2-5 3-9 5-14", a: (v) => v.c * v.q + v.b }, "The lodge has {a} candles, but {b} of them are broken.|{A} puts the good candles on {c} tables, with the same number on each.", "How many candles go on each table?",
      [["−", "a", "b", "First, take away the broken candles"], ["÷", 1, "c", "Then share the good ones among the tables"]], [2, "Dinner starts in {x} minutes.", "15-30"]);
    T("saving-for-sled", "measure", { a: "35-50 50-75 70-99", b: "8-15 14-30 22-40", c: "5-10 8-20 13-32", ok: (v) => v.a > v.b + v.c + 4 }, "A new sled costs ${a}.|{A} has saved ${b} and then earns ${c} for shoveling snow.", "How much more money does {A} need?",
      [["+", "b", "c", "First, find how much {A} has now"], ["−", "a", 1, "Then take that away from the price"]], [1, "The sled is {x} inches long.", "36-48"]);
    T("skates-and-pizza", "measure", { a: "3-5 4-7 6-9", b: "2-4 3-6 4-8", c: "9-12 11-16 13-19" }, "Renting skates costs ${a} for each person.|A group of {b} friends rents skates and then buys a pizza for ${c}.", "How much do the friends spend in all?",
      [["×", "b", "a", "First, find what all the skates cost"], ["+", 1, "c", "Then add the price of the pizza"]], [2, "They skate for {x} minutes.", "45-60"]);
    T("glove-shop", "join", { a: "300-450 450-700 650-950", b: "60-130 110-220 180-330", c: "40-110 90-190 150-290", ok: (v) => v.a > v.b + v.c + 30 }, "A shop had {a} pairs of gloves.|It sold {b} pairs in December and {c} pairs in January.", "How many pairs of gloves are left?",
      [["−", "a", "b", "First, take away the pairs sold in December"], ["−", 1, "c", "Then take away the pairs sold in January"]], [2, "The gloves come in {x} colors.", "12-18"]);
    T("snow-bricks", "compare", { a: "30-60 70-150 160-320", b: "12-25 20-60 45-140" }, "The red team makes {a} snow bricks.|The blue team makes {b} more bricks than the red team.", "How many snow bricks do the two teams make in all?",
      [["+", "a", "b", "First, find how many the blue team makes"], ["+", 1, "a", "Then add the bricks of the red team"]], [2, "Each team has {x} kids.", "11-15"]);
    T("skating-practice", "compare", { a: "5-6 6-8 7-10", b: "3-4 4-6 5-7", c: "6-10 10-20 15-40", ok: (v) => v.a * v.b > v.c + 3 }, "{A} practices skating for {a} minutes a day for {b} days.|{B} practices for {c} minutes in all.", "How many more minutes does {A} practice than {B}?",
      [["×", "b", "a", "First, find how long {A} practices in all"], ["−", 1, "c", "Then take away the minutes {B} practices"]], [2, "The rink is {x} blocks away.", "2-4"]);
    T("photo-pages", "parts", { b: FEW, q: "3-5 4-8 6-9", t: (v) => v.b * v.q, c: "2-4 2-6 3-8" }, "{A} puts {t} photos on {b} pages, with the same number on each page.|Then {A} adds {c} more photos to the first page.", "How many photos are on the first page now?",
      [["÷", "t", "b", "First, find how many photos each page gets"], ["+", 1, "c", "Then add the new ones on the first page"]], [2, "Each page is {x} inches wide.", "10-14"]);
  });
})(window.SD);

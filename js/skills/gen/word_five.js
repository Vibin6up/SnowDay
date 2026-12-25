/* Snow Day word problems, book 5: one and two steps with big numbers, decimals, changing units, and what to do with a remainder.
   How a story is written: word_kit.js. Sentences of at most 15 words, one question at the end. */
(function (SD) {
  "use strict";
  if (!SD.Words) return;
  const div = (v) => v.b * v.q, left = (v) => v.t % v.b > 1 && v.t / v.b > 3, cents = (x) => SD.Model.dec(Math.round(x * 100) / 100);
  SD.Words.book(5, (T) => {
    /* ----- one step ----- */
    T("sled-shop", "groups", { a: "105-160 140-320 260-480", b: "11-14 12-19 16-28" }, "A shop makes {a} sleds every day.|It is open for {b} days in May.", "How many sleds does the shop make in May?",
      [["×", "b", "a", "Each day is an equal group"]], [2, "The shop has {x} workers.", "45-90"], { one: ["day", "sled", "on each day"] });
    T("cocoa-packets", "groups", { b: "12-15 14-24 18-36", q: "12-20 18-45 35-75", t: div }, "A shop has {t} packets of cocoa to put into boxes.|Each full box holds {b} packets.", "How many boxes can the shop fill?",
      [["÷", "t", "b", "Find how many equal groups there are"]], [2, "The shop has {x} shelves.", "5-9"], { counts: true, most: (v) => v.t, one: ["box"] });
    T("ski-day", "join", { a: "12-35t 24-68t 451-1196c", b: "11-32t 21-57t 381-989c" }, "{A} skis {a} kilometers in the morning.|In the afternoon, {A} skis {b} kilometers.", "How many kilometers does {A} ski in all?",
      [["+", "a", "b", "Put the morning and the afternoon together"]], [2, "The longest trail in the park is {x} kilometers long.", "13-19"]);
    T("two-snowfalls", "compare", { a: "58-95t 85-160t 1251-2448c", b: "14-45t 28-79t 561-1189c", ok: (v) => +v.a > +v.b + 0.5 }, "On Monday, {a} centimeters of snow fell.|On Tuesday, {b} centimeters of snow fell.", "How many more centimeters of snow fell on Monday than on Tuesday?",
      [["−", "a", "b", "Find the difference between the two days"]], [2, "On Friday, {x} centimeters of snow fell.", "2-9"]);
    T("cups-of-cocoa", "measure", { a: "125-250/25c 135-295/5c 175-385/5c", b: "3-4 4-7 6-9" }, "One cup of cocoa costs ${a}.|{A} buys {b} cups for the team.", "How much does {A} pay for the cocoa?",
      [["×", "b", "a", "Each cup costs the same"]], [2, "The team plays for {x} minutes.", "30-60"], { one: ["cup", "dollar", "for each cup"], plus: "You added. Each cup costs the same, so think of all the cups." });
    T("shared-sled", "measure", { b: "3-4 3-5 4-8", q: "525-975/25c 615-1295/5c 845-1895/5c", t: (v) => cents(v.b * v.q), ok: (v) => Math.round(v.t * 100) % (v.b - 1) === 0 }, "A group of {b} friends buys a sled together for ${t}.|Each friend pays the same amount.", "How much does each friend pay?",
      [["÷", "t", "b", "Share the price equally"]], [1, "A helmet costs ${x}.", "22-35"], { most: (v) => v.t, wrong: (v) => [[v.t / (v.b - 1), "one-group-off", "That shares the price with one friend too few."], [v.t / (+v.b + 1), "one-group-off", "That shares the price with one friend too many."]] });
    /* ----- something is left over: what does the question make of it? ----- */
    T("boxes-for-all", "groups", { t: "50-99 100-290 210-890", b: "11-12 11-18 14-36", ok: left }, "A shop has {t} packets of cocoa to pack.|One box holds {b} packets.", "How many boxes does the shop need for all the packets?",
      [["÷R", "t", "b", "First, find how many boxes are full, and what is left"], ["up", 1, null, "Then add one more box for the packets left over"]], [2, "The shop has {x} shelves.", "5-9"], { most: (v) => v.t });
    T("buses-to-show", "groups", { t: "70-120 120-290 240-690", b: "21-28 24-38 28-54", ok: left }, "A school takes {t} kids to an ice show.|Each bus has seats for {b} kids.", "How many buses does the school need?",
      [["÷R", "t", "b", "First, find how many buses are full, and who is left"], ["up", 1, null, "Then add one more bus for the kids left over"]], [2, "The show lasts {x} minutes.", "60-95"], { most: (v) => v.t });
    T("rolls-left-over", "groups", { t: "50-99 100-290 210-890", b: "11-12 11-18 14-36", ok: left }, "A bakery makes {t} rolls.|The bakery puts {b} rolls in each bag.|The bakery fills as many bags as possible.", "How many rolls are left over?",
      [["÷R", "t", "b", "First, find how many bags are full, and what is left"], ["left", 1, null, "The rolls that do not fill a bag are left over"]], [1, "The oven is on for {x} hours.", "4-9"], { most: (v) => v.t });
    T("strings-of-beads", "measure", { t: "50-99 100-290 210-890", b: "11-12 11-18 14-36", ok: left }, "{A} has {t} beads.|Each string needs {b} beads.", "How many whole strings of beads can {A} make?",
      [["÷R", "t", "b", "First, find how many times {b} fits, and what is left"], ["full", 1, null, "Only whole strings count"]], [2, "The beads come in {x} colors.", "5-9"], { most: (v) => v.t });
    /* ----- two steps ----- */
    T("tickets-and-map", "measure", { a: "2-3 3-5 4-8", b: "250-575/25c 445-895/5c 675-1485/5c", c: "125-275/25c 165-395/5c 225-595/5c" }, "{A} buys {a} ski tickets for ${b} each and one trail map for ${c}.", "How much does {A} pay in all?",
      [["×", "a", "b", "First, find what all the tickets cost"], ["+", 1, "c", "Then add the price of the map"]], [1, "A hat costs ${x}.", "9-14"]);
    T("socks-change", "measure", { a: "2-3 3-5 4-7", b: "325-575/25c 445-895/5c 675-1285/5c", c: (v) => [20, 30, 40, 50, 60, 80, 100].find((x) => x > v.a * v.b) }, "{A} buys {a} pairs of warm socks for ${b} a pair.|{A} pays with ${c}.", "How much change does {A} get back?",
      [["×", "a", "b", "First, find what all the socks cost"], ["−", "c", 1, "Then take that away from what {A} pays with"]], [1, "Gloves cost ${x} a pair.", "11-15"], { most: (v) => v.c });
    T("cocoa-stand", "join", { a: "24-36 32-58 45-95", b: "125-175/25c 135-225/5c 165-295/5c", c: "825-1450/25c 1245-2495/5c 1875-3995/5c", ok: (v) => v.a * v.b > +v.c + 8 }, "A class sells {a} cups of cocoa for ${b} each.|The class spends ${c} of that money on cups and milk.", "How much of the money does the class have left?",
      [["×", "a", "b", "First, find how much money the class takes in"], ["−", 1, "c", "Then take away the cost of the cups and milk"]], [2, "The stand is open for {x} hours.", "3-6"], { most: (v) => v.a * v.b });
    T("rolls-and-buns", "parts", { c: "12-14 12-18 14-24", q: "12-20 18-35 28-60", a: (v) => Math.floor(v.c * v.q * (0.35 + Math.random() * 0.25)), b: (v) => v.c * v.q - v.a }, "A bakery makes {a} rolls and {b} buns.|The bakery packs all the rolls and buns into bags of {c}.|Every bag is full.", "How many bags does the bakery fill?",
      [["+", "a", "b", "First, find how many rolls and buns there are"], ["÷", 1, "c", "Then make equal groups, one for each bag"]], [3, "The oven is on for {x} hours.", "4-8"], { most: (v) => v.a + v.b });
    T("moving-books", "parts", { c: "12-15 15-20 18-28", q: "11-18 15-28 24-45", b: "25-60 55-140 120-290", a: (v) => v.c * v.q + v.b }, "A library has {a} books to move.|Helpers carry {b} books by hand.|They pack the other books into boxes of {c}.", "How many boxes do the helpers fill?",
      [["−", "a", "b", "First, take away the books they carry"], ["÷", 1, "c", "Then make equal groups, one for each box"]], [1, "The new library has {x} rooms.", "4-9"], { most: (v) => v.a });
    T("snow-trucks", "groups", { a: "3-5 4-8 6-9", b: "10-14 10-20 12-25", c: "3-4 4-7 5-9" }, "A truck moves {b} tons of snow on each trip.|It makes {a} trips a day for {c} days.", "How many tons of snow does the truck move in all?",
      [["×", "a", "b", "First, find how much it moves in one day"], ["×", 1, "c", "Then find how much that is for all the days"]], [2, "The truck is {x} feet long.", "22-30"]);
    T("wrapping-machine", "groups", { b: "4-6 5-9 8-15", q: "12-18 16-35 28-64", t: div, c: "11-15 15-25 20-45", ok: (v) => v.c > v.b }, "A machine wraps {t} candy bars in {b} minutes.|It always works at the same speed.|Today it runs for {c} minutes.", "How many candy bars does the machine wrap today?",
      [["÷", "t", "b", "First, find how many it wraps in one minute"], ["×", 1, "c", "Then find how many it wraps today"]], [3, "The machine weighs {x} pounds.", "150-240"]);
    T("rope-in-centimeters", "measure", { b: "20-25/5 15-50/5 15-80/5", a: "3-6 4-9 6-18", ok: (v) => v.a * 100 % v.b === 0 }, "A rope is {a} meters long.|{A} cuts the rope into pieces.|Each piece is {b} centimeters long.", "How many pieces does {A} make?",
      [["×", "a", "100!", "First, change the meters to centimeters, 100 for each"], ["÷", 1, "b", "Then find how many pieces fit"]], [1, "The rope cost ${x}.", "7-14"],
      { wrong: (v) => [[v.a * 10 / v.b, "wrong-unit-fact"], [v.a * 1000 / v.b, "wrong-unit-fact"], [v.a * 100 / v.b - 1, "one-group-off"], [v.a * 100 / v.b + 1, "one-group-off"]], most: (v) => v.a * 100, one: ["piece"] });
    T("trail-left", "compare", { t: "82-120t 115-185t 1651-2948c", a: "15-38t 28-65t 451-1078c", b: "12-32t 21-48t 361-849c", ok: (v) => +v.t > +v.a + +v.b + 0.5 }, "A ski trail is {t} kilometers long.|{A} skis {a} kilometers and stops for lunch.|Then {A} skis {b} more kilometers.", "How many kilometers of the trail are left?",
      [["+", "a", "b", "First, find how far {A} has skied"], ["−", "t", 1, "Then take that away from the whole trail"]], [3, "Lunch is {x} crackers and a cup of soup.", "3-8"], { most: (v) => v.t });
    T("clean-the-ice", "measure", { a: "24-32 28-46 38-60", b: "12-18 15-26 21-30", c: "80-190 210-390 420-740" }, "An ice rink is {a} meters long and {b} meters wide.|Workers have cleaned {c} square meters of the ice.", "How many square meters of ice are left to clean?",
      [["×", "a", "b", "First, find the area of the whole rink"], ["−", 1, "c", "Then take away the part that is clean"]], [2, "They started {x} minutes ago.", "12-35"], { most: (v) => v.a * v.b });
  });
})(window.SD);

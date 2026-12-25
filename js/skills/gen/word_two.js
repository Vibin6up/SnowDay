/* Snow Day word problems, book 2: one and two steps, adding and taking away within 100. How a story is written: word_kit.js.
   Sentences of at most 10 words, one question at the end. */
(function (SD) {
  "use strict";
  if (!SD.Words) return;
  const ADD = "11-25 15-40 25-50", MORE = "5-9 8-25 15-45", BIG = "20-40 35-70 50-95", LESS = "5-9 9-25 15-45";
  SD.Words.book(2, (T) => {
    /* ----- one step ----- */
    T("tree-lights", "join", { a: ADD, b: MORE }, "The town puts {a} lights on a tree.|Then the town adds {b} more lights.", "How many lights are on the tree now?",
      [["+", "a", "b", "Put the lights together"]], [2, "The tree is {x} feet tall.", "12-30"], { says: { a: "how many lights the town puts on first", b: "how many more lights the town adds", x: "how many feet tall the tree is" }, asks: "how many lights there are now" });
    T("jar-of-shells", "join", { a: ADD, b: MORE, c: (v) => v.a + v.b }, "A jar had {a} shells in it.|{A} put in some more shells.|Now the jar has {c} shells.", "How many shells did {A} put in?",
      [["−", "c", "a", "Take away the shells that were there first"]], [3, "The jar is {x} inches tall.", "6-9"], { most: (v) => v.c, says: { a: "how many shells the jar had at first", c: "how many shells the jar has now", x: "how many inches tall the jar is" }, asks: "how many shells {A} put in" });
    T("stamps-given", "join", { a: ADD, b: MORE }, "{A} had some stamps.|{A} gave {b} stamps to {B}.|Now {A} has {a} stamps.", "How many stamps did {A} have at first?",
      [["+", "a", "b", "Put back the stamps {A} gave away"]], [3, "{A} has {x} books about stamps.", "2-9"], { says: { a: "how many stamps {A} has now", b: "how many stamps {A} gave to {B}", x: "how many books {A} has" }, asks: "how many stamps {A} had at first" });
    T("coat-hooks", "parts", { a: BIG, b: LESS }, "There are {a} coats on the hooks.|{A} counts {b} red coats.|The other coats are blue.", "How many coats are blue?",
      [["−", "a", "b", "Take away the red coats"]], [3, "There are {x} bags by the hooks.", "4-12"], { most: (v) => v.a, says: { a: "how many coats there are in all", b: "how many red coats there are", x: "how many bags there are" }, asks: "how many coats are blue" });
    T("food-boxes", "compare", { a: BIG, b: LESS }, "{A} packs {a} boxes of food.|{B} packs {b} fewer boxes than {A}.", "How many boxes does {B} pack?",
      [["−", "a", "b", "Start with the boxes {A} packs and take away"]], [2, "Both work for {x} hours.", "2-4"], { most: (v) => v.a, says: { a: "how many boxes {A} packs", b: "how many fewer boxes {B} packs", x: "how many hours both work" }, asks: "how many boxes {B} packs" });
    T("rocks-in-box", "compare", { a: ADD, b: MORE }, "{A} has {a} rocks in a box.|{A} has {b} fewer rocks than {B}.", "How many rocks does {B} have?",
      [["+", "a", "b", "{B} has as many as {A} and then some more"]], [2, "The box is {x} inches tall.", "5-9"], { says: { a: "how many rocks {A} has", b: "how many fewer rocks {A} has than {B}", x: "how many inches tall the box is" }, asks: "how many rocks {B} has" });
    T("two-trees", "compare", { a: BIG, b: "11-19 15-34 25-49", ok: (v) => v.a > v.b + 3 }, "The old tree is {a} feet tall.|The new tree is {b} feet tall.", "How many feet taller is the old tree?",
      [["−", "a", "b", "Find how far apart the two heights are"]], [2, "There are {x} birds in the old tree.", "3-12"], { says: { a: "how tall the old tree is", b: "how tall the new tree is", x: "how many birds there are" }, asks: "how much taller the old tree is" });
    T("coat-and-hat", "measure", { a: "11-15 12-25 20-38", b: "5-9 8-15 15-28" }, "A warm coat costs ${a}.|A hat costs ${b}.", "How much do the coat and hat cost together?",
      [["+", "a", "b", "Put the two prices together"]], [2, "The shop has {x} coats.", "5-18"], { says: { a: "what the coat costs", b: "what the hat costs", x: "how many coats the shop has" }, asks: "what both cost together" });
    T("rope-cut", "measure", { a: BIG, b: LESS }, "A rope is {a} feet long.|{A} cuts off {b} feet for a sled.", "How many feet of rope are left?",
      [["−", "a", "b", "Take away the part {A} cuts off"]], [2, "The sled is {x} years old.", "2-9"], { most: (v) => v.a, says: { a: "how long the rope is at first", b: "how many feet {A} cuts off", x: "how many years old the sled is" }, asks: "how many feet are left" });
    /* ----- two steps ----- */
    T("kids-on-bus", "join", { a: "20-30 25-45 35-60", b: "5-9 8-15 12-25", c: "3-8 6-14 11-24" }, "A bus has {a} kids on it.|At the next stop, {b} kids get off.|Then {c} kids get on.", "How many kids are on the bus now?",
      [["−", "a", "b", "First, take away the kids who get off"], ["+", 1, "c", "Then add the kids who get on"]], [3, "The bus drives for {x} minutes.", "26-34"], { most: (v) => v.a + v.c });
    T("melted-snowballs", "join", { a: "10-20 15-30 25-45", b: "5-9 8-20 15-40", c: "3-8 5-15 11-30", ok: (v) => v.a + v.b > v.c + 5 }, "{A} makes {a} snowballs.|{B} makes {b} snowballs.|Then {c} of the snowballs melt.", "How many snowballs are left?",
      [["+", "a", "b", "First, put all the snowballs together"], ["−", 1, "c", "Then take away the ones that melt"]], [2, "They wait for {x} minutes.", "6-10"], { most: (v) => v.a + v.b });
    T("shelf-of-books", "join", { a: "20-35 30-60 50-90", b: "5-9 8-20 12-35", c: "3-8 6-18 11-30", ok: (v) => v.c < v.b }, "The class has {a} books about snow.|Kids take home {b} of them.|The next day, {c} books come back.", "How many snow books are in class now?",
      [["−", "a", "b", "First, take away the books that go home"], ["+", 1, "c", "Then add the books that come back"]], [3, "The class has {x} games, too.", "4-10"], { most: (v) => v.a });
    T("star-cookies", "parts", { t: "25-40 40-65 60-95", a: "6-12 10-25 18-40", b: "5-9 8-20 13-35", ok: (v) => v.t > v.a + v.b + 3 }, "There are {t} cookies on a tray.|{A} counts {a} round cookies and {b} square cookies.|The other cookies look like stars.", "How many cookies look like stars?",
      [["+", "a", "b", "First, put the round and square cookies together"], ["−", "t", 1, "Then take those away from all the cookies"]], [3, "The tray is {x} inches wide.", "10-15"], { most: (v) => v.t });
    T("pine-cones", "compare", { a: "8-15 12-25 20-38", b: "3-7 5-15 8-22", ok: (v) => 2 * v.a + v.b <= 100 }, "{A} finds {a} pine cones.|{B} finds {b} more pine cones than {A}.", "How many pine cones do both kids find in all?",
      [["+", "a", "b", "First, find how many {B} has"], ["+", 1, "a", "Then add the ones {A} has"]], [2, "The kids walk by {x} ponds.", "4-9"]);
    T("team-points", "compare", { a: "25-40 35-65 55-95", b: "8-15 12-30 20-50", c: "4-9 6-15 11-30", ok: (v) => v.a > v.b + v.c + 2 }, "Team Red has {a} points.|Team Blue has {b} points.|Then Team Blue gets {c} more points.", "How many points ahead is Team Red now?",
      [["+", "b", "c", "First, find the points Team Blue has now"], ["−", "a", 1, "Then take that away from the points Team Red has"]], [1, "Each team has {x} kids.", "5-9"], { most: (v) => v.a });
    T("shop-money", "measure", { a: "25-40 35-60 55-95", b: "5-12 9-20 14-35", c: "3-9 6-15 11-28", ok: (v) => v.a > v.b + v.c + 2 }, "{A} has ${a}.|{A} buys a hat for ${b}.|Then {A} buys a game for ${c}.", "How much money does {A} have left?",
      [["−", "a", "b", "First, pay for the hat"], ["−", 1, "c", "Then pay for the game"]], [2, "The shop opens at {x} o’clock.", "9-10"], { most: (v) => v.a, skip: "You left out the hat." });
    T("path-to-pond", "measure", { t: "30-45 45-70 65-98", a: "8-15 12-25 20-40", b: "4-9 8-20 12-35", ok: (v) => v.t > v.a + v.b + 3 }, "The path to the pond is {t} feet long.|{A} walks {a} feet and stops.|Then {A} walks {b} more feet.", "How many more feet does {A} need to walk?",
      [["+", "a", "b", "First, find how far {A} has walked"], ["−", "t", 1, "Then take that away from the whole path"]], [2, "{A} stops for {x} minutes.", "2-7"], { most: (v) => v.t });
  });
})(window.SD);

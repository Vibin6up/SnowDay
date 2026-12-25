/* Snow Day word problems, book 1: one step, adding and taking away within 20. How a story is written: word_kit.js.
   Sentences of at most 10 words, words a new reader can sound out or meets early, one question at the end. */
(function (SD) {
  "use strict";
  if (!SD.Words) return;
  const ADD = "2-5 3-8 5-10", MORE = "2-5 2-6 4-10", BIG = "5-10 8-14 11-20", LESS = "2-4 2-6 3-9", A = (v) => v.a, C = (v) => v.c;
  SD.Words.book(1, (T) => {
    /* ----- join and separate ----- */
    T("snowballs", "join", { a: ADD, b: MORE }, "{A} makes {a} snowballs.|Then {A} makes {b} more.", "How many snowballs does {A} have now?",
      [["+", "a", "b", "Put the snowballs together"]], [1, "There are {x} birds in a tree.", "2-6"],
      { says: { a: "how many snowballs {A} makes first", b: "how many more {A} makes", x: "how many birds are in the tree" }, asks: "how many {A} has now" });
    T("milk-cups", "join", { a: BIG, b: LESS }, "There are {a} cups of milk.|The kids drink {b} cups.", "How many cups of milk are left?",
      [["−", "a", "b", "Take away the cups they drink"]], [1, "There are {x} caps, too.", "2-8"],
      { most: A, says: { a: "how many cups there are at first", b: "how many cups the kids drink", x: "how many caps there are" }, asks: "how many cups are left" });
    T("ducks", "join", { a: ADD, b: MORE }, "There are {a} ducks on the pond.|Then {b} more ducks come.", "How many ducks are on the pond now?",
      [["+", "a", "b", "Put the ducks together"]], [1, "There are {x} kids by the pond.", "2-6"],
      { says: { a: "how many ducks there are at first", b: "how many more ducks come", x: "how many kids are by the pond" }, asks: "how many ducks there are now" });
    T("skaters", "join", { a: BIG, b: LESS }, "There are {a} kids on the ice.|Then {b} of the kids go home.", "How many kids are still on the ice?",
      [["−", "a", "b", "Take away the kids who go home"]], [2, "There are {x} dogs by the ice.", "2-6"],
      { most: A, says: { a: "how many kids there are at first", b: "how many kids go home", x: "how many dogs are by the ice" }, asks: "how many kids are still there" });
    T("more-sticks", "join", { a: ADD, b: MORE, c: (v) => v.a + v.b }, "{A} has {a} sticks for the snowmen.|{A} gets some more sticks.|Now {A} has {c} sticks.", "How many more sticks does {A} get?",
      [["−", "c", "a", "Take away the sticks {A} has first"]], [3, "{A} has {x} hats, too.", "2-6"],
      { most: C, says: { a: "how many sticks {A} has first", c: "how many sticks {A} has now", x: "how many hats {A} has" }, asks: "how many more {A} gets" });
    T("birds-on-log", "join", { a: ADD, b: MORE }, "Some birds sit on a log.|Then {b} birds fly away.|Now {a} birds are on the log.", "How many birds were there at first?",
      [["+", "a", "b", "Put back the birds that fly away"]], [3, "There are {x} cats by the door.", "2-5"],
      { says: { a: "how many birds there are now", b: "how many birds fly away", x: "how many cats there are" }, asks: "how many birds there were at first" });
    T("birds-on-roof", "join", { a: BIG, b: LESS, c: (v) => v.a - v.b }, "There are {a} birds on a roof.|Some of the birds fly away.|Now there are {c} birds on the roof.", "How many birds fly away?",
      [["−", "a", "c", "Take away the birds still on the roof"]], [3, "There are {x} cats in the yard.", "2-6"],
      { most: A, says: { a: "how many birds there are at first", c: "how many birds there are now", x: "how many cats there are" }, asks: "how many birds fly away" });
    T("kids-in-snow", "join", { a: ADD, b: MORE, c: (v) => v.a + v.b }, "Some kids play in the snow.|Then {b} more kids come.|Now there are {c} kids.", "How many kids were there at first?",
      [["−", "c", "b", "Take away the kids who come later"]], [3, "There are {x} sleds in the snow.", "2-6"],
      { most: C, says: { b: "how many more kids come", c: "how many kids there are now", x: "how many sleds there are" }, asks: "how many kids there were at first" });
    /* ----- part, part, whole ----- */
    T("mittens", "parts", { a: ADD, b: MORE }, "{A} has {a} red mittens and {b} blue mittens.", "How many mittens does {A} have in all?",
      [["+", "a", "b", "Put the red and blue mittens together"]], [1, "{A} has {x} hats, too.", "2-6"],
      { says: { a: "how many red mittens {A} has", b: "how many blue mittens {A} has", x: "how many hats {A} has" }, asks: "how many mittens there are in all" });
    T("red-sleds", "parts", { a: BIG, b: LESS }, "There are {a} sleds on the hill.|{A} sees {b} red sleds.|The other sleds are green.", "How many sleds are green?",
      [["−", "a", "b", "Take away the red sleds"]], [3, "There are {x} trees on the hill.", "2-9"],
      { most: A, says: { a: "how many sleds there are in all", b: "how many red sleds there are", x: "how many trees there are" }, asks: "how many sleds are green" });
    T("snowman-dots", "parts", { a: ADD, b: MORE }, "The big snowman has {a} dots.|The small snowman has {b} dots.", "How many dots do the two snowmen have in all?",
      [["+", "a", "b", "Put the dots together"]], [2, "There are {x} kids in the yard.", "2-5"],
      { says: { a: "how many dots the big snowman has", b: "how many dots the small snowman has", x: "how many kids there are" }, asks: "how many dots there are in all" });
    T("buns-and-pies", "parts", { a: BIG, b: LESS }, "A box has {a} treats in it.|Just {b} of the treats are pies.|The other treats are buns.", "How many buns are in the box?",
      [["−", "a", "b", "Take away the pies"]], [3, "The box is {x} inches long.", "5-12"],
      { most: A, says: { a: "how many treats are in the box", b: "how many treats are pies", x: "how many inches long the box is" }, asks: "how many buns there are" });
    /* ----- compare ----- */
    T("stickers", "compare", { a: BIG, b: "2-6 3-9 4-12", ok: (v) => v.a > v.b + 1 }, "{A} has {a} stickers.|{B} has {b} stickers.", "How many more stickers does {A} have than {B}?",
      [["−", "a", "b", "Find how far apart the two numbers are"]], [2, "{A} has {x} books, too.", "2-6"],
      { says: { a: "how many stickers {A} has", b: "how many stickers {B} has", x: "how many books {A} has" }, asks: "how many more {A} has" });
    T("more-snowballs", "compare", { a: ADD, b: MORE }, "{A} makes {a} snowballs.|{B} makes {b} more snowballs than {A}.", "How many snowballs does {B} make?",
      [["+", "a", "b", "{B} makes as many as {A} and then more"]], [2, "The kids play for {x} minutes.", "10-15"],
      { says: { a: "how many snowballs {A} makes", b: "how many more {B} makes than {A}", x: "how many minutes the kids play" }, asks: "how many {B} makes in all" });
    T("fewer-hats", "compare", { a: BIG, b: LESS }, "{A} makes {a} red hats.|{B} makes {b} fewer red hats than {A}.", "How many red hats does {B} make?",
      [["−", "a", "b", "Take some away from what {A} makes"]], [2, "The kids use {x} pins.", "2-6"],
      { most: A, says: { a: "how many red hats {A} makes", b: "how many fewer {B} makes than {A}", x: "how many pins the kids use" }, asks: "how many {B} makes" });
    T("cups-for-kids", "compare", { a: BIG, b: LESS }, "At lunch, {a} kids want milk.|Each kid needs one cup.|There are {b} cups on the table.", "How many more cups do the kids need?",
      [["−", "a", "b", "Take away the cups on the table"]], [3, "There are {x} hats on the bench.", "10-19"],
      { most: A, says: { a: "how many kids want milk", b: "how many cups are on the table", x: "how many hats there are" }, asks: "how many more cups the kids need" });
    /* ----- measurement, money, time ----- */
    T("bell-and-pin", "measure", { a: ADD, b: MORE }, "A bell costs {a}¢.|A pin costs {b}¢.", "How much do the bell and pin cost in all?",
      [["+", "a", "b", "Put the two prices together"]], [2, "The shop has {x} bells.", "2-9"],
      { says: { a: "what the bell costs", b: "what the pin costs", x: "how many bells the shop has" }, asks: "what both cost in all" });
    T("two-ropes", "measure", { a: BIG, b: LESS }, "The long rope is {a} inches long.|The short rope is {b} inches long.", "How many inches longer is the long rope?",
      [["−", "a", "b", "Take the short one away from the long one"]], [2, "There are {x} kids in the yard.", "3-9"],
      { says: { a: "how long the long rope is", b: "how long the short rope is", x: "how many kids there are" }, asks: "how much longer the long rope is" });
    T("melting-snow", "measure", { a: BIG, b: LESS }, "The snow is {a} inches deep.|Then {b} inches melt.", "How many inches of snow are left?",
      [["−", "a", "b", "Take away the inches that melt"]], [2, "The yard has {x} trees.", "2-9"],
      { most: A, says: { a: "how deep the snow is at first", b: "how many inches melt", x: "how many trees the yard has" }, asks: "how many inches are left" });
    T("sled-and-rest", "measure", { a: ADD, b: MORE }, "{A} goes sledding for {a} minutes.|Then {A} rests for {b} minutes.", "How many minutes does {A} sled and rest in all?",
      [["+", "a", "b", "Put the minutes together"]], [2, "There are {x} kids on the hill.", "2-9"],
      { says: { a: "how many minutes {A} goes sledding", b: "how many minutes {A} rests", x: "how many kids there are" }, asks: "how many minutes there are in all" });
    T("spend-pennies", "measure", { a: BIG, b: LESS }, "{A} has {a} pennies.|{A} spends {b} pennies on a snack.", "How many pennies does {A} have left?",
      [["−", "a", "b", "Take away the pennies {A} spends"]], [2, "{A} has {x} caps, too.", "2-5"],
      { most: A, says: { a: "how many pennies {A} has at first", b: "how many pennies {A} spends", x: "how many caps {A} has" }, asks: "how many pennies are left" });
  });
})(window.SD);

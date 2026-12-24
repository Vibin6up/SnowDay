/* Snow Day word problems, book 1: one step, adding and taking away within 20. How a story is written: word_kit.js.
   Sentences of at most 10 words, words a new reader meets early, one question at the end. */
(function (SD) {
  "use strict";
  if (!SD.Words) return;
  const ADD = "2-5 3-8 5-10", MORE = "2-5 2-6 4-10", BIG = "5-10 8-14 11-20", LESS = "2-4 2-6 3-9";
  SD.Words.book(1, (T) => {
    /* ----- join and separate ----- */
    T("snowballs", "join", { a: ADD, b: MORE }, "{A} makes {a} snowballs.|Then {A} makes {b} more.", "How many snowballs does {A} have now?",
      [["+", "a", "b", "Put the snowballs together"]], [1, "There are {x} birds in a tree.", "2-6"]);
    T("cocoa-cups", "join", { a: BIG, b: LESS }, "There are {a} cups of cocoa.|The kids drink {b} cups.", "How many cups of cocoa are left?",
      [["−", "a", "b", "Take away the cups they drink"]], [1, "There are {x} spoons, too.", "2-8"], { most: (v) => v.a });
    T("ducks", "join", { a: ADD, b: MORE }, "There are {a} ducks on the pond.|Then {b} more ducks come.", "How many ducks are on the pond now?",
      [["+", "a", "b", "Put the ducks together"]], [1, "There are {x} kids by the pond.", "2-6"]);
    T("skaters", "join", { a: BIG, b: LESS }, "There are {a} kids on the ice.|Then {b} of the kids go home.", "How many kids are still on the ice?",
      [["−", "a", "b", "Take away the kids who go home"]], [2, "There are {x} dogs by the ice.", "2-6"], { most: (v) => v.a });
    T("more-carrots", "join", { a: ADD, b: MORE, c: (v) => v.a + v.b }, "{A} has {a} carrots for the snowmen.|{A} gets some more carrots.|Now {A} has {c} carrots.", "How many more carrots did {A} get?",
      [["−", "c", "a", "Take away the carrots {A} had first"]], [3, "{A} has {x} hats, too.", "2-6"], { most: (v) => v.c });
    T("birds-on-fence", "join", { a: ADD, b: MORE }, "Some birds sit on a fence.|Then {b} birds fly away.|Now {a} birds are on the fence.", "How many birds were there at first?",
      [["+", "a", "b", "Put back the birds that flew away"]], [3, "There are {x} cats by the door.", "2-5"]);
    T("birds-on-roof", "join", { a: BIG, b: LESS, c: (v) => v.a - v.b }, "There are {a} birds on a roof.|Some of the birds fly away.|Now there are {c} birds on the roof.", "How many birds fly away?",
      [["−", "a", "c", "Take away the birds still on the roof"]], [3, "The house has {x} windows.", "4-9"], { most: (v) => v.a });
    T("kids-in-snow", "join", { a: ADD, b: MORE, c: (v) => v.a + v.b }, "Some kids play in the snow.|Then {b} more kids come.|Now there are {c} kids.", "How many kids were there at first?",
      [["−", "c", "b", "Take away the kids who come later"]], [3, "There are {x} sleds in the snow.", "2-6"], { most: (v) => v.c });
    /* ----- part, part, whole ----- */
    T("mittens", "parts", { a: ADD, b: MORE }, "{A} has {a} red mittens and {b} blue mittens.", "How many mittens does {A} have in all?",
      [["+", "a", "b", "Put the red and blue mittens together"]], [1, "{A} has {x} hats, too.", "2-6"]);
    T("red-sleds", "parts", { a: BIG, b: LESS }, "There are {a} sleds on the hill.|{A} counts {b} red sleds.|The rest are green.", "How many sleds are green?",
      [["−", "a", "b", "Take away the red sleds"]], [3, "There are {x} trees on the hill.", "2-9"], { most: (v) => v.a });
    T("snowman-buttons", "parts", { a: ADD, b: MORE }, "The big snowman has {a} buttons.|The small snowman has {b} buttons.", "How many buttons do the two snowmen have in all?",
      [["+", "a", "b", "Put the buttons together"]], [2, "There are {x} kids in the yard.", "2-5"]);
    T("cookies-and-pies", "parts", { a: BIG, b: LESS }, "{A} and {B} bake {a} pies and cookies in all.|Just {b} of them are pies.|The rest are cookies.", "How many cookies are there?",
      [["−", "a", "b", "Take away the pies"]], [3, "They use {x} eggs.", "2-6"], { most: (v) => v.a });
    /* ----- compare ----- */
    T("stickers", "compare", { a: BIG, b: "2-6 3-9 4-12", ok: (v) => v.a > v.b + 1 }, "{A} has {a} stickers.|{B} has {b} stickers.", "How many more stickers does {A} have than {B}?",
      [["−", "a", "b", "Find how far apart the two numbers are"]], [2, "They have {x} books, too.", "2-6"]);
    T("snowball-toss", "compare", { a: ADD, b: MORE }, "{A} throws {a} snowballs.|{B} throws {b} more snowballs than {A}.", "How many snowballs does {B} throw?",
      [["+", "a", "b", "{B} throws as many as {A} and then some more"]], [2, "They play for {x} minutes.", "10-15"]);
    T("fewer-hats", "compare", { a: BIG, b: LESS }, "{A} makes {a} paper hats.|{B} makes {b} fewer paper hats than {A}.", "How many paper hats does {B} make?",
      [["−", "a", "b", "Start with as many as {A} makes and take some away"]], [2, "The kids use {x} pens.", "2-6"], { most: (v) => v.a });
    T("soup-bowls", "compare", { a: BIG, b: LESS }, "At lunch, {a} kids want soup.|Each kid needs one bowl.|There are {b} bowls on the table.", "How many more bowls do the kids need?",
      [["−", "a", "b", "Take away the bowls they have"]], [3, "There are {x} chairs in the hall.", "10-19"], { most: (v) => v.a });
    /* ----- measurement, money, time ----- */
    T("bell-and-ribbon", "measure", { a: ADD, b: MORE }, "A bell costs {a}¢.|A ribbon costs {b}¢.", "How much do the bell and ribbon cost in all?",
      [["+", "a", "b", "Put the two prices together"]], [2, "The shop has {x} bells.", "2-9"]);
    T("icicles", "measure", { a: BIG, b: LESS }, "The long icicle is {a} inches long.|The short icicle is {b} inches long.", "How many inches longer is the long icicle?",
      [["−", "a", "b", "Take the short one away from the long one"]], [2, "There are {x} birds on the roof.", "3-9"]);
    T("melting-snow", "measure", { a: BIG, b: LESS }, "The snow is {a} inches deep.|Then {b} inches melt.", "How many inches of snow are left?",
      [["−", "a", "b", "Take away the inches that melt"]], [2, "The yard has {x} trees.", "2-9"], { most: (v) => v.a });
    T("sled-and-rest", "measure", { a: ADD, b: MORE }, "{A} goes sledding for {a} minutes.|Then {A} rests for {b} minutes.", "How many minutes does {A} sled and rest in all?",
      [["+", "a", "b", "Put the minutes together"]], [2, "There are {x} kids on the hill.", "2-9"]);
    T("spend-pennies", "measure", { a: BIG, b: LESS }, "{A} has {a} pennies.|{A} spends {b} pennies on a snack.", "How many pennies does {A} have left?",
      [["−", "a", "b", "Take away the pennies {A} spends"]], [2, "{A} has {x} keys, too.", "2-5"], { most: (v) => v.a });
  });
})(window.SD);

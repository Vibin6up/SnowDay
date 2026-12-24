# L-19 word problems: language review 2 (reading specialist)

Reviewed: commit `23efcce` (branch `worktree-agent-a120cb27ae424e333`), 93 stories, grades 1 to 5. Reviewer 2 of 2. Nothing in the product was edited.

## Verdict: READY AFTER FIXES

- **No keyed answer is wrong.** `tests/check_words.mjs --n 400 --seed 909`: 148,800 items, 0 failures.
- **B1, B3, B5, B6, B7 and B8 are fixed. B2 and B4 are partly fixed.**
- **Stories: 59 keep, 34 fix, 0 drop.** Most fixes are one sentence.
- **Two faults in the reasons touch many stories** (K1, K2), and **the reason is hard to read on a phone** (K4).

### What I did, and did not do
- Printed 12 items of every story at every size (4,464) and 40 items of each of the 16 stories blocked by B1 to B6 and B8. I read every story's text with and without its extra number, and the choices, steps and reasons of one item at size 1 and one at size 4. In the 40-item samples I read the numbers of snow-train (every fourth), cookies-and-pies, team-points, snow-globe-change, socks-change and part of two-fir-trees. The rest of those samples I checked by script only.
- `read_words.mjs` counted over 148,800 items (400 per story per size). "Of 1,600" means one story at all four sizes.
- `see_words.py` opened all 93 stories at size 4 in the game, at 1366×768 and 390×844, before and after a miss, and measured them. It took 36 card pictures and 16 board pictures. I looked at 27.
- **Not done:** I did not hear a voice. I read the text sent to it. How a real voice says "Dev", "Gia" or "Nia" needs an ear. No child has tried these cards.

Scripts and six picture sheets: `RnD/harness/phase2/L-19/review2/`.

## 1. Were the fixes of review 1 real?

| Fix | State | What I found |
|---|---|---|
| B1 snow-train | **Fixed** | One reading only. "Trips up" and "take up" are phrasal verbs; an optional rewrite is in section 3. |
| B2 cookies-and-pies | **Partly** | The old second reading is gone, but there is a new one. "Max and Eli bake 16 pies and cookies in all. Just 7 of them are pies." A child reads "16 pies", then "7 are pies". Rewrite in section 3. |
| B3 team-points | **Fixed** | One reading only. "By how many points is…" is hard word order for grade 2; easier question in section 3. |
| B4 one group off | **Partly** | Every number now matches its tag. But the words do not fit two stories that have no groups: giant-snowman ("times as tall") and cups-of-cocoa (dollars). See K3. |
| B5 impossible change | **Fixed** | No choice above what was paid in 3,200 items, and no missing comma. Left over, optional: "$20 − 2 globes = $18" is still offered, dollars minus things. |
| B6 added all | **Fixed** | The choice is the true sum of the story's numbers every time, extra number included. |
| B7 carry in grade 1 | **Fixed** | 0 in 33,600 items. The line that replaced it is now used too much: K2. |
| B8 laps-this-winter | **Fixed** | The step says "4 equal groups of Ana's laps". No keyword. |

**The other "fix" rows:**
- L1 (seven questions), L2, L4, L5, L6, L7: done.
- L3: done, but the ribbon line is still loose. "The box has 13 other ribbons": no box was named. Rewrite in section 3.
- P1 to P10: done.
- P11: open. Reasons say "carry" for adding and "trade" for taking away. The owner should pick the words.

## 2. Fixes that touch many stories

**K1. The reason talks about the wrong mistake when the choice is a number of the story.**
- *"So close! You are just one off."* Seen: "Yusuf has 20 carrots to share among 5 horses." Right 4, wrong 5. The child most likely copied the 5, and is praised for it. This happens in 573 of 1,600 horse-carrots items, 507 ribbon-pieces, 254 times-as-many-shells, 105 cocoa-packets, and 830 grade 1 items in all.
- *"You used a number that is not needed."* Seen: "There are 16 sleds on the hill. Omar counts 4 red sleds. The rest are green. There are 8 trees on the hill." Right 12, wrong 4. But 4 **is** needed. The child is told to ignore the red sleds. 395 of the 8,400 grade 1 items with an extra number (about 1 in 21), and 472 items in grades 2 to 5.

Cause: in `mistakes()` the filter for story numbers runs before `extra-number` is added, and the nearby numbers in `choices()` are never filtered. Rule: a choice equal to a needed number may only carry `story-number`, or is left out. `check_words.mjs` should refuse the rest.

**K2. In grade 1, half of all misses get the same line, and it teaches nothing.** "That number is in the story. What does the question ask?" is 487 of 1,000 misses in grade 1 and 245 in grade 2 (counting each wrong choice as equally likely). It ends with a question, but the answer is already on the screen.
- Best: say what the number is, story by story. For 16 cups, 7 drunk, wrong 16: "That is how many there were at first."
- Quick: "That number is in the story. You still need to add or take away."

**K3. Words that do not fit the story.**

| Where | Now | Better |
|---|---|---|
| giant-snowman | That is one group off. Count the groups again. | Check how many times as tall it is. |
| giant-snowman | Each group is one too big or one too small. | Check how tall the small snowman is. |
| cups-of-cocoa | That is one group off. | That is the price for one cup more or less. |
| cups-of-cocoa | Each group is one too big or one too small. | Check the price of one cup. |
| the six "how many more" stories | You added. This one asks you to take away. | You put them together. This one asks how many more. |
| all, extra number | You used a number that is not needed. Read the question again. | One number is extra. You do not need it. |
| grade 2 and up | The digits in one place got flipped around. Trade first when there are not enough. | You need more ones or tens on top. Trade first. |

"Again" lines ("Read the question again", "Count the groups again", "Look at the first step again") come when the answer is already shown. Tell the child what happened instead.

**K4. On a phone the reason is a thin column.** It sits beside the Done button, about 16 letters wide at 17 px. It runs to 9 lines on most cards and 13 at most. In 75 of 93 cards a sum is cut over two lines: "7 / × 86 = 602", "65 − 54 = / 11." Fix: give the reason the full width with the button under it, and never break inside a sum. Put the reason and each step on lines of their own, on every screen.

**K5. Numbers are cut from their words.** "…on 6 / tables", "bake 15 / pies". At size 4 this hit 22 of 93 stories on the laptop and 38 on the phone. Fix: a no-break space after each number. On the laptop also start each sentence on its own line: lines now run to 77 letters in grades 1 and 2 and 90 in grades 3 to 5. That is long for a new reader, who has to find the start of the next line.

**K6. Sound-alike names.** The checker compares letters, not sounds. **Cam and Kim** (100 items) and **Gia and Jin** (92 items) still meet, out of 14,400 two-name items in grades 1 and 2. Also keep Kim apart from Jin, Lin and Finn. In grades 3 to 5: Gia and Jada, and any two of Cam, Kim, Carmen, Kofi, Quinn.

**K7. The reading list is out of date in one line.** `word-problems-for-review.md` says the voice "reads the story first and the question last". It reads question, story, question. The new order is right; the note is not.

## 3. Story fixes: 34

"Ask" is the question. Each sentence was counted: 10 words at most in grades 1 and 2, 15 in 3 to 5. For stories marked with *, only the extra sentence, the reason, the step or the choices change.

| Story | Now | Problem | Rewrite |
|---|---|---|---|
| cookies-and-pies (1) | {A} and {B} bake {a} pies and cookies in all. Just {b} of them are pies. The rest are cookies. | "16 pies"; "the rest"; "They use 6 eggs" sounds like the cookies | A box has {a} treats in it. Just {b} of the treats are pies. The other treats are cookies. Ask: How many cookies are in the box? Extra: The box is {x} inches long. |
| red-sleds (1) | The rest are green. | "Rest" also means stop and sit, in sled-and-rest | The other sleds are green. |
| stickers (1)* | They have {x} books, too. | Each, or together? | {A} has {x} books, too. |
| fewer-hats (1)* | Step: Start with as many as Rosa makes and take some away | 11 words, the only sentence over the limit | Take some away from what {A} makes |
| tree-lights (2) | Then it puts on {b} more. | "It" is a town; "puts on" is a phrasal verb | Then the town adds {b} more lights. |
| star-cookies (2) | {A} counts {a} round ones and {b} square ones. The rest are stars. | "Ones" twice; cookies are not stars | {A} counts {a} round cookies and {b} square cookies. The other cookies look like stars. Ask: How many cookies look like stars? |
| team-points (2) | By how many points is Team Red ahead now? | Hard word order | Ask: How many points ahead is Team Red now? |
| shop-money (2)* | {A} has $59. The shop opens at 10 o'clock. | No shop yet | Same sentence, after the hat is bought |
| path-to-lodge (2) | {A} walks {a} feet and stops to rest. How many feet are left to the pond? | "Left" sounds like a turn; "feet" and "rest" have two meanings | {A} walks {a} feet and stops. Ask: How many more feet does {A} need to walk? Extra: {A} stops for {x} minutes. |
| muffin-rows (3) | A baker sets out {a} rows of muffins. | "Sets out" also means leaves | A baker makes {a} rows of muffins. Ask: How many muffins does the baker make? |
| ribbon-pieces (3) | {A} has a ribbon that is {t} inches long. {A} cuts it into pieces that are each {b} inches long. | Two "that" clauses; "the box" | {A} has a ribbon {t} inches long. {A} cuts the ribbon into pieces. Each piece is {b} inches long. Extra: {A} has {x} other ribbons. |
| marshmallow-cups (3) | They share all of them equally among {c} cups of cocoa. | "They" and "them" in one sentence; "equally among" | {A} has {a} marshmallows. {B} has {b} marshmallows. The friends put all the marshmallows into {c} cups of cocoa. Each cup gets the same number. |
| candle-tables (3) | {A} puts the good candles on {c} tables, with the same number on each. | Words left out after "each" | {A} puts the good candles on {c} tables. Each table gets the same number of candles. |
| saving-for-sled (3) | {A} has saved ${b} and then earns ${c} for shoveling snow. | Two facts, two tenses | {A} has saved ${b}. Then {A} earns ${c} for shoveling snow. |
| buy-both (3) | …A scarf costs $13. Ravi has $41 and wants to buy both. | At size 4 three things have a price: which "both"? | {A} has ${c} and wants the boots and the hat. |
| skates-and-pizza (3) | Renting skates costs ${a} for each person. A group of {b} friends rents skates and then buys a pizza for ${c}. | "Renting" as the subject; two facts | Each person pays ${a} to rent skates. A group of {b} friends rents skates. Then the group buys a pizza for ${c}. |
| skating-practice (3) | …for {a} minutes a day for {b} days. | "A day" means each day | {A} practices skating for {a} minutes each day for {b} days. |
| photo-pages (3) | {A} puts {t} photos on {b} pages, with the same number on each page. | Tail clause carries the key fact | {A} puts {t} photos on {b} pages. Each page gets the same number of photos. |
| giant-snowman (4)* | Reasons about groups | No groups in the story | See K3 |
| laps-this-winter (4) | That is {b} times as many laps as {B} skated. | "That" stands for a whole sentence | {A} skated {b} times as many laps as {B}. |
| ski-classes (4) | For ski lessons, {t} people are put into {b} equal groups. | Passive | A ski school puts {t} people into {b} equal groups. |
| ski-trip-vans (4) | They ride in vans that each hold {c} people, and every van is full. | Clause inside a clause | Each van holds {c} people. Every van is full. |
| rope-for-swings (4) | {A} cuts off {b} feet and then cuts the rest into {c} equal pieces. How many feet long is each of the equal pieces? | Two actions; heavy question | {A} cuts off {b} feet. Then {A} cuts the rest into {c} equal pieces. Ask: How many feet long is each equal piece? |
| food-drive (4) | {A} collects {a} cans for the food drive. | "Drive" is an idiom here, and a car trip in ski-trip-vans | {A} collects {a} cans of food. Extra: They collect cans for {x} days. |
| two-fir-trees (4) | A small fir tree costs ${a}. | Heard as "fur tree" | A small pine tree costs ${a}. A tall pine tree costs {b} times as much. |
| crates-of-apples (4) | …into {b} crates, the same in each. | Words left out | A farm packs {t} pounds of apples into {b} crates. Each crate holds the same amount. |
| ski-day (5)* | The longest trail there is {x} kilometers long. | "There is" pulls the reader the wrong way | The longest trail in the park is {x} kilometers long. |
| cups-of-cocoa (5)* | Reasons about groups | Dollars, not groups | See K3 |
| shared-sled (5)* | Right $14.20, wrong $14.10 and $14.30 | The answer sits in the middle, and both misses get only the plain line | At most one choice 10 cents away; add a real mistake, such as sharing among one friend too few |
| rolls-left-over (5) | A bakery makes 353 rolls. The oven is on for 8 hours. It fills as many bags of 36 rolls as it can. | At size 4 "It" is the oven; "as many… as it can" is dense | The bakery puts {b} rolls in each bag. The bakery fills as many bags as possible. |
| cocoa-stand (5)* | …The stand is open for 4 hours. The class spends $36.65 of that money… | "That money" was two sentences ago | Same extra sentence, at the end |
| moving-books (5) | Helpers carry {b} books and pack the rest into boxes of {c}. | Boxes are carried, too | Helpers carry {b} books by hand. They pack the other books into boxes of {c}. |
| snow-trucks (5) | A truck takes away {b} tons of snow on each trip. | The game uses "take away" for subtraction everywhere else; here the child must multiply | A truck moves {b} tons of snow on each trip. Ask: How many tons of snow does the truck move in all? |
| trail-left (5) | {A} skis {a} kilometers, stops for lunch, and then skis {b} kilometers more. | Three events in one sentence | {A} skis {a} kilometers and stops for lunch. Then {A} skis {b} more kilometers. |

**Optional:** snow-train: "How many people does the train carry up in one day?" bead-bracelets: "Each bracelet needs {b} beads."

## 4. All 93 stories

Kit points K1, K2, K4 and K5 also apply to "keep" stories.

### Grade 1 (17 keep, 4 fix)
| Story | | Note |
|---|---|---|
| snowballs | keep | Short, in time order. |
| cocoa-cups | keep | "Cocoa" needs the voice. |
| ducks | keep | Easiest text of the grade. |
| skaters | keep | "Of the kids" makes it clear. |
| more-carrots | keep | "More" is what is asked; clear. |
| birds-on-fence | keep | Unknown start, in time order. |
| birds-on-roof | keep | New; clear. |
| kids-in-snow | keep | New; clear. |
| mittens | keep | One sentence, two facts, fine. |
| red-sleds | fix | "The rest". |
| snowman-buttons | keep | Question now stands alone. |
| cookies-and-pies | fix | "16 pies and cookies". |
| stickers | fix | Extra sentence. |
| snowball-toss | keep | Clear "more than". |
| fewer-hats | fix | Step has 11 words. |
| soup-bowls | keep | "One bowl each" is now said. |
| bell-and-ribbon | keep | ¢ is spoken "cents". |
| icicles | keep | Hardest word of the grade. |
| melting-snow | keep | Clear. |
| sled-and-rest | keep | Clear once "the rest" is gone from the grade. |
| spend-pennies | keep | Clear. |

### Grade 2 (12 keep, 5 fix)
| Story | | Note |
|---|---|---|
| tree-lights | fix | "It puts on". |
| jar-of-buttons | keep | Clear. |
| stamps-given | keep | Past, then now: signalled well. |
| coat-hooks | keep | "The other coats" would be easier. |
| food-boxes | keep | Clear. |
| shells-in-jar | keep | "Fewer" but add: hard on purpose, fair. |
| two-trees | keep | Clear. |
| scarf-and-hat | keep | Clear. |
| rope-cut | keep | "Cuts off" is easy to picture. |
| lodge-bus | keep | "Get off" and "get on" help each other. |
| melted-snowballs | keep | Clear. |
| shelf-of-books | keep | Time order is good. |
| star-cookies | fix | "Ones", "stars". |
| pine-cones | keep | "Both kids" works. |
| team-points | fix | Question order. |
| shop-money | fix | Extra sentence comes too early. |
| path-to-lodge | fix | "Left to the pond". |

### Grade 3 (8 keep, 9 fix)
| Story | | Note |
|---|---|---|
| sled-seats | keep | Clear. |
| horse-carrots | keep | Text clear; worst case of K1. |
| muffin-rows | fix | "Sets out". |
| weekend-tickets | keep | Good extra day. |
| two-trails | keep | Clear. |
| ribbon-pieces | fix | "That" clauses. |
| bags-of-cones | keep | Clear. |
| cookie-trays | keep | Clear. |
| marshmallow-cups | fix | "They… them". |
| candle-tables | fix | Clipped ending. |
| saving-for-sled | fix | Split. |
| buy-both | fix | "Both" of three. |
| skates-and-pizza | fix | "Renting". |
| glove-shop | keep | Clear. |
| snow-bricks | keep | Clear. |
| skating-practice | fix | "A day". |
| photo-pages | fix | Split. |

### Grade 4 (10 keep, 8 fix)
| Story | | Note |
|---|---|---|
| giant-snowman | fix | Reasons only. |
| times-as-many-shells | keep | Good twin; K1 applies. |
| how-many-more-shells | keep | Good twin. |
| laps-this-winter | fix | "That is". |
| snow-train | keep | One reading now. |
| ski-classes | fix | Passive. |
| road-salt | keep | Clear. |
| storm-minutes | keep | Shortest story of the grade. |
| snow-globe-change | keep | "Get back" is plain. |
| boxes-of-candles | keep | Clear. |
| ski-trip-vans | fix | Split. |
| rope-for-swings | fix | Split. |
| loaded-sled | keep | "That weigh" is fine here. |
| food-drive | fix | "Drive". |
| two-fir-trees | fix | "Fir" and "fur". |
| skating-time-left | keep | "So far" helps. |
| crates-of-apples | fix | Clipped ending. |
| stacks-of-chairs | keep | Clear. |

### Grade 5 (12 keep, 8 fix)
| Story | | Note |
|---|---|---|
| sled-factory | keep | Clear. |
| cocoa-packets | keep | Clear. |
| ski-day | fix | Extra sentence. |
| two-snowfalls | keep | Clear. |
| cups-of-cocoa | fix | Reasons only. |
| shared-sled | fix | Choices only. |
| boxes-for-all | keep | "For all" is the right cue. |
| buses-to-show | keep | Best remainder story. |
| rolls-left-over | fix | "It" is the oven. |
| bead-bracelets | keep | "Whole" is the right cue. |
| tickets-and-map | keep | Long, but one idea. |
| socks-change | keep | "Change… get back" explains itself. |
| cocoa-stand | fix | "That money". |
| rolls-and-buns | keep | Clear. |
| moving-books | fix | "Carry" and "pack". |
| snow-trucks | fix | "Takes away". |
| wrapping-machine | keep | "Same speed" is well said. |
| rope-in-centimeters | keep | Clear. |
| trail-left | fix | Split. |
| clean-the-ice | keep | Clear. |

## 5. Sentence length, as measured

Words per sentence, a number counting as one word: **median / longest**.

| Grade | Story | Question | Step (without the sum) | Reason | Heard before the choices: median / most |
|---|---|---|---|---|---|
| 1 | 6 / 10 | 7 / 10 | 6 / 11 | 5 / 8 | 30 / 41 |
| 2 | 6 / 9 | 8 / 10 | 7 / 10 | 6 / 10 | 33 / 44 |
| 3 | 8 / 14 | 9 / 13 | 7 / 9 | 5 / 10 | 37 / 55 |
| 4 | 8 / 14 | 9 / 13 | 7 / 10 | 5 / 10 | 37 / 51 |
| 5 | 7 / 14 | 7.5 / 12 | 8 / 11 | 5 / 11 | 36 / 54 |

**Over the limit: one**, the step of fewer-hats (11 words). No story sentence or question is over.

## 6. Hard words

**Is the voice enough?** Mostly yes. The card reads the question, the story and the choices, and each choice has its own speaker. It is fair while read-aloud is on. With "tap to hear", a grade 1 child who does not tap meets the words below alone.

### Grade 1
| Word | Story | Replacement |
|---|---|---|
| icicle | icicles | rope: "The long rope is {a} inches long." |
| cocoa | cocoa-cups | milk |
| carrots | more-carrots | sticks |
| fence | birds-on-fence | log |
| ribbon | bell-and-ribbon | pin |
| soup, bowl | soup-bowls | milk, cup |
| paper | fewer-hats | red |
| buttons | snowman-buttons | dots |
| cookies | cookies-and-pies | buns |
| throws | snowball-toss | makes |
| counts | red-sleds | sees |
| house, windows | birds-on-roof (extra) | "There are {x} cats in the yard." |
| chairs, hall | soup-bowls (extra) | "There are {x} hats on the bench." |
| spoons, keys | cocoa-cups, spend-pennies (extra) | caps |
| mittens, stickers, snowballs, snowman, snowmen, sledding | several | Keep: long, but regular, and shown or named in the game |
| inches, minutes, pennies, fewer, more, cost | several | Keep: math words the grade must learn; rely on the voice |
| table, door | soup-bowls, birds-on-fence (extra) | Keep: common |
| there, were, some, many, does, come, goes | most | Keep: taught by sight |

**Names.** Ten of the 20 short names can be sounded out: Ben, Cam, Dev, Finn, Jin, Kim, Lin, Max, Sam, Tess. Ten cannot: Ana, Eli, Gia, Ida, Leo, Mia, Nia, Omar, Rosa, Zoe. For grade 1 use the first ten and add short ones such as Meg, Raj, Vik, Nell and Sol. Keep the other ten from grade 2 on.

### Grade 2
| Word | Story | Replacement |
|---|---|---|
| lodge | lodge-bus | stop: "At the next stop, {b} people get off." |
| people | lodge-bus | kids |
| scarf, scarves | scarf-and-hat | coat, coats |
| young | two-trees | new |
| square | star-cookies | Keep: shape word |
| benches | coat-hooks (extra) | bags |
| buttons | jar-of-buttons | shells |
| houses | pine-cones (extra) | ponds |
| hours, o'clock, inches, minutes, feet, money | several | Keep: measuring words; rely on the voice |
| buys, walks, lights, warm, food, class, town, together | several | Keep: common; rely on the voice |

### Grades 3 to 5, for a reader two grades below
| Grade | Word | Story | Replacement |
|---|---|---|---|
| 3 | marshmallows | marshmallow-cups | Keep: used in the game |
| 3 | equally | marshmallow-cups | the same number |
| 3 | practices | skating-practice | skates |
| 3 | renting, rents | skates-and-pizza | "pays to use" |
| 3 | shoveling, earns | saving-for-sled | "gets ${c} for work" |
| 3 | photos | photo-pages | cards |
| 3 | candles, broken | candle-tables | cups, "too old to use" |
| 3 | pieces, meters, minutes, December, January, days of the week | several | Keep: taught words |
| 4 | mountain | snow-train | hill |
| 4 | weigh, weighs | loaded-sled | Keep: math word |
| 4 | crates | crates-of-apples | boxes |
| 4 | wreath | two-fir-trees (extra) | star |
| 4 | adults | ski-trip-vans | grown-ups |
| 4 | giant, collects | giant-snowman, food-drive | huge, finds |
| 4 | globes | snow-globe-change | mugs (then the extra sells hats) |
| 5 | kilometers, centimeters, square meters | several | Keep: math words |
| 5 | factory, machine | sled-factory, wrapping-machine | shop; keep "machine" |
| 5 | supplies | cocoa-stand | cups and milk |
| 5 | bracelet | bead-bracelets | string of beads |
| 5 | library, bakery, packets | several | Keep: common in school |

## 7. Language that hides the mathematics

- **"Take away" twice over.** The game uses it for subtraction in steps and reasons. snow-trucks uses it for hauling, and the child must multiply. The clearest trap in the set.
- **"Rest", "left", "feet", "drive".** Each has two meanings within one grade. Fixed by the rewrites above. "Left" for what remains is fine elsewhere: always "are left" or "have left".
- **Order in time matches order in the text** in every story. Unknown-start stories say "at first" and "now". Good.
- **"Fewer" is used both ways** (fewer-hats takes away, shells-in-jar adds). Good: no keyword works.
- **Pronouns:** the extra sentence breaks the link in rolls-left-over, cocoa-stand and cookies-and-pies. The checker looks for pronouns only in the question. It could also refuse "it", "they" or "that" right after an extra sentence.
- **Children who have never seen snow:** a word search of the game's code finds sleds, mittens, rinks, the lodge, and icicles and wreaths (both are porch decorations). A small snow globe stands on the lodge mantel, but I found no place that names it for the child. "Snow globe" is the one a child is most likely to stop at. Salt on roads is not shown in the game. No story needs the object to be known in order to be solved.

## 8. The spoken text

- Order: question, story, question, then "Is it 6, 9 or 3?". Right for a listener.
- Read as text, all correct: "8 dollars and 5 cents", "60 cents", "1 dollar", "5 times 7 equals 35", "16 minus 7 equals 9", "6 remainder 17". No sign is left over in any of the 148,800 items.
- The card prints "6 R17" and the voice says "6 remainder 17". That helps.
- "1,554" and "12.4" go to the voice as digits. Check by ear once.
- The question is heard twice, so a long one costs twice: another reason to shorten it.

## 9. Reasons and steps

Per 1,000 misses, each wrong choice counted as equally likely:

| Grade | Most used | The plain line ("That is not it. Look at what the question asks.") |
|---|---|---|
| 1 | story number 487, one off 216, took away 133, extra 125, added 39 | 0 |
| 2 | story number 245, only the first step 235, extra 125, left out a step 115, took away 82 | 6 |
| 3 | only the first step 216, left out a step 151, extra 83, one group off 75, not divided 67 | 18 |
| 4 | only the first step 204, not divided 96, added all 85, extra 83, one off 79 | 26 |
| 5 | only the first step 167, not divided 103, left out a step 97, extra 83, one group off 77 | 63 |

- The plain line is rare. It is common only in shared-sled, where more than half of the wrong choices get it.
- Tone: kind, no blame, one idea a sentence.
- "You left out a step. Something else has to be found first." is not quite right in glove-shop. January can be taken away before December. Better there: "You left out one of the months."

## 10. Two questions from the brief

**The extra number: fair.** It is always a full sentence of its own, and never needed. By my count 16 of the 55 stories in grades 3 to 5 share the unit of a needed number, close to the third that review 1 asked for. In five stories it reads as pasted in: rolls-left-over, cocoa-stand, shop-money, cookies-and-pies and ribbon-pieces. All five are in section 3.

**"Added" in the six "how many more" stories: keep it.** These are stickers, icicles, two-trees, two-trails, how-many-more-shells and two-snowfalls. Adding because the question says "more" is the most common mistake with these stories, so the choice tells the teacher something. The sum is a real amount (both together), unlike too much change. Only the reason should change: K3.

## 11. The card, as seen

- **Good:** nothing is cut off on the laptop. Contrast is 13.6 to 1 or better. The story is 26 px in grades 1 and 2 and 22 px in 3 to 5. The question on top is bigger and bold. A child reading from top to bottom meets the goal, then the facts, then the choices.
- **Phone, size:** the question (18 to 23 px) is smaller than the story (24 to 28 px). It should be at least as big.
- **Phone, after a miss:** the story starts to scroll in three stories (giant-snowman, road-salt, ski-day). The thin reason column is the cause: K4.
- **Phone, board:** the steps box shows about two and a half lines. Step 2 is cut in half or hidden, and nothing says that it scrolls. Let it grow, or show one step at a time.
- **Numbers are not marked on the card**, only on the board when Steps is open: blue with one line for step 1, yellow with a double line for step 2. The marks are clear without color. The extra number stays plain, which is a good quiet hint.
- Line breaks: K5.

## 12. For the owner

1. **Read six stories aloud to a grade 1 child, or have one read them:** cookies-and-pies, icicles, fewer-hats, red-sleds, soup-bowls, birds-on-fence. Watch where they stop.
2. **Choose your words** for "carry" and "trade", as your classes say them.
3. **Read K2.** Is "That is how many there were at first" what you would say at the table?
4. **Listen once** to Dev, Gia, Nia, Jin, "1,554" and "12.4" with the voice your children will hear.
5. **Miss one question on a phone** and read the reason. That is the weakest spot of the card.

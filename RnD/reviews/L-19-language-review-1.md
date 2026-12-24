# L-19 word problems: language and teaching review 1

Reviewed: commit `d1565af` (branch `worktree-agent-a120cb27ae424e333`), 82 stories, grades 1 to 5. Reviewer 1 of 2 (teacher and children's editor). Nothing was edited.

## Verdict: READY AFTER FIXES

- **No keyed answer is wrong.** `tests/check_words.mjs`: 98,400 items, 0 failures.
- **Three stories can fairly be read a second way** (snow-train, cookies-and-pies, team-points).
- **Five explanation or wrong-choice rules in the kit say something untrue or unhelpful** (B4 to B8). They touch many stories, but each is a small change in `word_kit.js`, `TAGS` or one step line.
- Stories: **56 keep, 26 fix, 0 drop.** "Keep" is about the story itself; the kit rules below still apply to it.

### What I did, and did not do
- `sample_words.mjs` printed 12 random items for each story at each size (3,936). I read the full text of every story, with and without the extra number, and the numbers, choices and tags of 6 of the 12 items per size (1,968 items: at least 384 per grade). The other 6 I did not read one by one.
- `count_issues.mjs` counted the faults over 131,200 items (400 per story per size; the "of 1,600" figures below). One item can hold two bad choices, so a count of choices can be above 1,600.
- Standards were read from the 2023 text saved in `RnD/harness/08/std`.
- I read text only. I did not open the card in a browser or listen to a voice.

Both scripts are in `RnD/harness/phase2/L-19/review1/`. Run: `node count_issues.mjs <repo>`.

## 1. Blockers: ambiguous mathematics, or an explanation that is not true

**B1. snow-train (grade 4): two defensible answers.** Seen: "A snow train goes up the mountain 6 times each day. It carries 97 people on every trip. How many people does the train carry in one day?" Key 582. A train that goes up 6 times also comes down, and "every trip" includes the trips down: 1,164.
Rewrite: "A snow train takes {b} people up the mountain on each trip. It makes {a} trips up each day." Ask: "How many people does the train take up in one day?"

**B2. cookies-and-pies (grade 1): the pies sound like extra.** Seen: "Tess and Eli bake 20 treats. They bake 8 pies. The rest are cookies. How many treats are cookies?" A six-year-old hears 20 treats, and then 8 pies as well. "How many treats are cookies" is also hard to parse.
Rewrite: "{A} and {B} bake {a} pies and cookies in all. Just {b} of them are pies. The rest are cookies." Ask: "How many cookies are there?"

**B3. team-points (grade 2): "more" than what?** Seen: "Team Red has 86 points. Team Blue has 42 points. Then Team Blue gets 28 more points. How many more points does Team Red have now?" "More" was just used for points gained, so the question can mean "how many did Red gain?" (none).
Rewrite the question: "By how many points is Team Red ahead now?"

**B4. "That is one group off. Count the groups again." is often false.**
- Multiplying (sled-seats, muffin-rows, giant-snowman, snow-train, sled-factory, cups-of-cocoa): the kit adds or takes away *either* number. Seen: 5 sleds of 2 kids, right 10, wrong 5. One sled off would be 8 or 12; 5 is one kid too few on every sled. 10,706 such choices in 9,600 items.
- Sharing (horse-carrots, ski-classes, laps-this-winter, shared-sled): the answer is the size of a share, not a number of groups. Seen: 15 carrots, 3 horses, right 5, wrong 4. That is one carrot off for each horse. 9,526 choices in 6,400 items.

Rule: keep `one-group-off` only when the miss is exactly one group's size, or when the answer counts groups (ribbon-pieces, cocoa-packets, rope-in-centimeters). For the other multiplying miss add a tag: "Each group is one too big or one too small. Check how many are in each group." For sharing use `off-by-one`. In shared-sled drop the $1 misses, or say "You are one dollar off."
`check_words.mjs` cannot see this: `slips()` returns null for this tag, so any value passes. Add a check.

**B5. Change problems offer impossible change and call it "the right steps".** snow-globe-change and socks-change, 980 of 3,200 items. Seen: 3 globes at $6, paid with $20, right $2, wrong **$102**: "Those are the right steps, but in the wrong order." That is ($20 − 3) × $6: dollars minus globes. No child does this, and nobody gets back more than they paid. It also prints "$1190.40" with no comma.
Rule: delete the `else` branch of "the other step first" in `mistakes()`; only these two stories reach it.

**B6. "You added all the numbers" is not always true.**
- At size 4 the sum leaves out the extra number. Seen: 9 bags, 8 cones, 25 more, a 38-minute walk; wrong 42 = 9 + 8 + 25.
- In two-fir-trees and food-drive one number is counted twice. Seen: $14 and "3 times as much", wrong $31 = 14 + 3 + 14.

4,556 choices in 27 stories. Rule: add each number of the story once. At size 4 include the extra number, or leave this choice out.

**B7. Grade 1 is told to "carry" and "trade".** Seen: 7 + 4, wrong choice **1**: "Remember to carry when a place makes ten or more." And 10 − 3, wrong choice 13: "Trade first when there are not enough." These are facts within 20. Grade 1 has no column method for them, and no child who has 7 and gets more answers 1. 9,043 choices in 28,800 grade 1 items.
Rule: no `careless()` in grade 1. Use "one off", "added / took away", and a new tag for a number copied from the story: "That number is in the story. What does the question ask?"
In every grade, drop a no-carry choice that is smaller than a number being added. Seen in grade 5: 6 + 8.8 = 4.8.

**B8. laps-this-winter (grade 4): the step teaches a keyword trick.** Seen: "Wren skated fewer laps, so divide: 76 ÷ 4 = 19." "Fewer" means take away in food-boxes (grade 2). Standard 4.CA.5 asks children to tell "times as many" from "more than".
Rewrite the step: "{A}’s laps are {b} equal groups of {B}’s laps".

## 2. Language fixes

**L1. The question stands on top, so it must make sense alone.** Seeing the goal first helps a child read for a purpose; keep it. But seven questions use a word that points at a story not read yet:

| Story | Now | Rewrite |
|---|---|---|
| snowman-buttons (1) | How many buttons do they have in all? | How many buttons do the two snowmen have in all? |
| soup-bowls (1) | How many more bowls do they need? | How many more bowls do the kids need? |
| bell-and-ribbon (1) | How much do they cost in all? | How much do a bell and a ribbon cost in all? |
| sled-and-rest (1) | How many minutes is that in all? | How many minutes does {A} sled and rest in all? |
| scarf-and-hat (2) | How much do they cost together? | How much do the scarf and hat cost together? |
| pine-cones (2) | How many pine cones do they find in all? | How many pine cones do both kids find in all? |
| ski-trip-vans (4) | How many vans do they fill? | How many vans does the group fill? |

The eye meets the question first, but the voice reads it last. A child following along with the voice starts in the wrong place. Best order for the voice: question, story, question. At the least, highlight the line being read.

**L2. soup-bowls.** "12 kids want soup. There are 4 bowls on the table." It never says one bowl each. Add "Each kid needs one bowl."

**L3. Extra sentences that read oddly.**
- snowman-buttons: "It took 3 kids to make them." Them = buttons or snowmen? Use "There are {x} kids in the yard."
- cookie-trays: "Ana bakes 5 trays ... They bake for 13 minutes." No "they" yet. Use "Each tray bakes for {x} minutes."
- ribbon-pieces: "Tess started with 13 colors to pick from." Different tense, no link to the story. Use "The box has {x} other ribbons."
- icicles: "There are 3 icicles on the roof", after a story about two icicles. Use "There are {x} birds on the roof."

**L4. Two names that look alike.** Mia and Max, Nia and Gia, Jin and Lin. 727 of 17,600 two-name items (4%) share a first letter or the last two letters. Rule: never pair such names. The list itself is good: short, from many cultures, and no pronoun is ever guessed.

**L5. food-boxes step (2).** "Rosa packs fewer boxes, so take some away" is the same keyword habit as B8. Use "Start with the boxes {A} packs and take away".

**L6. Explanations shown when the question is already over.** Where there is one try, the right answer is on screen, so `stopped-early` "Keep going." is too late. Use "That is only the first step. There is one more."

**L7. skating-time-left (4).** 3 hours, 50 minutes skated, wrong choice 10: "That is for just one of them." One of what? Use "That is for just one hour. {A} plans more than one."

## 3. Numbers and polish

- **P1. First step equals a number of the story.** photo-pages 544 of 1,600, wrapping-machine 79, skates-and-pizza 69, lodge-bus 56. Seen: "12 photos on 3 pages ... adds 4 more": 12 ÷ 3 = 4, then 4 + 4. "75 bars in 5 minutes ... runs for 15 minutes": 75 ÷ 5 = 15, then 15 × 15. The child cannot tell which 4 or 15 is meant. Rule: the first result may not equal any number in the story.
- **P2. two-fir-trees (4).** In 947 of 1,600 items a choice is just the "times" number with a dollar sign. Seen: small tree $27, "4 times as much", wrong **$4**: "You added the two numbers." Drop that choice when it gives back a story number.
- **P3. sled-seats (3)** goes to 14 × 5. Grade 3 facts stop at 10 (3.CA.6). Cap at 10 sleds.
- **P4. ribbon-pieces (3).** An 80-foot ribbon in 8-foot pieces is not believable. Use inches.
- **P5. skates-and-pizza (3).** "A group of 2 friends": start at 3.
- **P6. snow-trucks (5).** 35 tons a trip is too much for one truck. Use 10 to 25.
- **P7. loaded-sled (4).** One child loads 9 boxes of 38 pounds. Use "Workers load it with ...".
- **P8. storm-minutes (4)** has 3, 5, 7 and 7 number sets. Make it "{a} hours and {b} minutes": a × 60, then + b. That gives over 70 sets and practises 4.M.2.
- **P9. snow-globe-change (4).** A child pays $100 for a $60 bill. Allow $60, $70, $80, $120 and so on.
- **P10. Decimals (5).** ski-day, two-snowfalls and trail-left use tenths only. 5.CA.9 and 5.CA.10 go to hundredths; let size 3 use them.
- **P11. "Carry" and "trade"** are used for the same idea. Pick one word pair with the teachers, for example "make a ten" and "trade a ten".

## 4. Every story

"Kit" = the kit rules B4 to B7 also apply; the story itself is fine.

### Grade 1 (12 keep, 6 fix)
| Story | Rating | Note |
|---|---|---|
| snowballs | keep | Clear. Same skeleton as ducks. Kit. |
| cocoa-cups | keep | Clear. Kit. |
| ducks | keep | Clear; good "now" question. Kit. |
| skaters | keep | "Then {b} of the kids go home" would be a little safer. Kit. |
| more-carrots | keep | Good missing-change story. Kit. |
| birds-on-fence | keep | Good missing-start story. Kit. |
| mittens | keep | Clear. Kit. |
| red-sleds | keep | Clear part and whole. Kit. |
| snowman-buttons | fix | "They" and "them": L1, L3. |
| cookies-and-pies | fix | Two readings: B2. |
| stickers | keep | Standard compare wording; good step. Kit. |
| snowball-toss | keep | Good step wording. Kit. |
| soup-bowls | fix | Say one bowl each; "they": L1, L2. |
| bell-and-ribbon | fix | Question does not stand alone: L1. |
| icicles | fix | Extra sentence: L3. |
| melting-snow | keep | Clear. Kit. |
| sled-and-rest | fix | "That" in the question: L1. |
| spend-pennies | keep | Clear. Kit. |

### Grade 2 (12 keep, 4 fix)
| Story | Rating | Note |
|---|---|---|
| tree-lights | keep | Clear; winter, not one holiday. |
| jar-of-buttons | keep | Good missing change. |
| stamps-given | keep | Good missing start; step is well said. |
| coat-hooks | keep | Clear. |
| food-boxes | fix | Step teaches a keyword: L5. |
| two-trees | keep | Clear; "how far apart" is right. |
| scarf-and-hat | fix | Question does not stand alone: L1. |
| rope-cut | keep | Clear. |
| lodge-bus | keep | True two steps. P1 rule. |
| melted-snowballs | keep | True two steps. |
| shelf-of-books | keep | True two steps; natural. |
| star-cookies | keep | Hidden question is clear. |
| pine-cones | fix | "They" in the question: L1. |
| team-points | fix | More than what: B3. |
| shop-money | keep | True two steps. |
| path-to-lodge | keep | Clear, though "more feet" comes twice. |

### Grade 3 (11 keep, 5 fix)
| Story | Rating | Note |
|---|---|---|
| sled-seats | fix | Beyond 10 × 10: P3. Kit. |
| horse-carrots | keep | Good sharing story. Kit (B4). |
| muffin-rows | keep | Good rows story; fair extra price. Kit (B4). |
| weekend-tickets | keep | Clear. |
| two-trails | keep | Clear. |
| ribbon-pieces | fix | 80-foot ribbon; odd extra: P4, L3. |
| bags-of-cones | keep | Natural two steps. Kit (B6). |
| cookie-trays | fix | "They bake": L3. |
| marshmallow-cups | keep | Clear. Kit (B6). |
| candle-tables | keep | Good hidden question. |
| saving-for-sled | keep | Clear; earning is a nice touch. |
| skates-and-pizza | fix | "A group of 2 friends": P5. P1 rule. |
| glove-shop | keep | Clear. |
| snow-bricks | keep | Good compare, then total. |
| skating-practice | keep | Clear. |
| photo-pages | fix | A third of the items repeat a number: P1. |

### Grade 4 (8 keep, 8 fix)
| Story | Rating | Note |
|---|---|---|
| giant-snowman | keep | "Times as tall" is right. Kit (B4). |
| laps-this-winter | fix | Step reason: B8. |
| snow-train | fix | Up or down: B1. |
| ski-classes | keep | Clear. Totals stop at 120, easy for the grade. Kit (B4). |
| road-salt | keep | Clear. |
| storm-minutes | fix | 7 number sets: P8. |
| snow-globe-change | fix | Impossible change: B5, P9. |
| boxes-of-candles | keep | Clear. |
| ski-trip-vans | fix | "They" in the question: L1. |
| rope-for-swings | keep | Good hidden question. |
| loaded-sled | fix | A child lifting 342 pounds: P7. |
| food-drive | keep | Kind story, good compare. Kit (B6). |
| two-fir-trees | fix | $4 choice; false "added all": P2, B6. |
| skating-time-left | fix | "Just one of them": L7. |
| crates-of-apples | keep | Good unit-rate story. |
| stacks-of-chairs | keep | Clear; real rearranging. |

### Grade 5 (13 keep, 3 fix)
| Story | Rating | Note |
|---|---|---|
| sled-factory | keep | Clear. Kit (B4). |
| cocoa-packets | keep | Clear; good base for a remainder story. |
| ski-day | keep | Clear; tenths only: P10. Kit (B7). |
| two-snowfalls | keep | Clear; tenths only: P10. |
| cups-of-cocoa | keep | Clear. Kit (B4). |
| shared-sled | keep | Clear. Kit (B4, $1 misses). |
| tickets-and-map | keep | Clear; tickets are cheap but harmless. |
| socks-change | fix | Impossible change; missing comma: B5. |
| cocoa-stand | keep | Good real story. |
| rolls-and-buns | keep | Clear. |
| moving-books | keep | Clear. |
| snow-trucks | fix | 35 tons a trip: P6. |
| wrapping-machine | fix | First step can equal the minutes: P1. |
| rope-in-centimeters | keep | Good unit change. |
| trail-left | keep | Clear; tenths only: P10. |
| clean-the-ice | keep | Good area story. |

## 5. The wider questions

- **Extra number (size 4): fair in every story.** It always stands in its own sentence and is never needed. It is nearly always about a different thing (birds, doors, chairs), so children may learn "skip the odd sentence" instead of thinking. In about a third of grade 3 to 5 stories let it share the unit of a needed number, as muffin-rows does with a price. The explanation ("You used a number that is not needed. Read the question again.") is kind and true.
- **Steps:** short, in working order, and every number can be found in the story. Good, apart from B8 and L5.
- **Tone:** kind throughout. No scary, religious or brand content, and no story about family or home. No child is shown short of money in a shaming way. Five of the 32 stories in grades 4 and 5 are about skiing, which many Indiana children have never done; add no more.
- **Before a second try** nothing is given away: with retry on, the card says only "Not quite. Try again!" (read in `questions.js`).
- **No equal choices** and no wrong choice equal to the right one, in the checker's 98,400 items.
- **Spoken text:** money, cents, signs, decimals and times come out as words ("3 dollars and 50 cents"). The only issue is the order (L1).
- **Sentence length:** mean 6.0, 6.4, 8.5, 8.8 and 8.3 words for grades 1 to 5; longest 9, 9, 14, 14 and 14. Good.
- **Variety:** grades 2 to 5 feel different from story to story. In grade 1, snowballs and ducks are one story with new nouns, and so are cocoa-cups, melting-snow and spend-pennies. Narrow ranges at full size: storm-minutes 7 sets, sled-seats 27, horse-carrots, muffin-rows and ribbon-pieces 31, skating-time-left about 30, ski-classes 34, stacks-of-chairs 36. For grade 3 facts that is natural; for the grade 4 ones, widen.
- **Two-step in grade 1: none is right.** 1.CA.2 does not ask for it.
- **Remainders: none in grade 4 is right.** 4.CA.5 says grade 4 problems should not include one. **None in grade 5 is a gap:** 5.CA.2 asks children to explain what the remainder does to the answer.

## 6. The ten stories to add first

1. Grade 5, 5.CA.2: remainder, round up. "A shop has 250 packets. A box holds 12 packets. How many boxes does it need to hold them all?"
2. Grade 5, 5.CA.2: remainder is the answer. "The shop fills as many boxes as it can. How many packets are left over?"
3. Grade 5, 5.CA.4: add or subtract unlike fractions (cups of milk in two pots).
4. Grade 5, 5.CA.7: fraction times a whole or mixed number (3/4 of a 2-kilometer trail).
5. Grade 4, 4.CA.8: like fractions (parts of a pan of cornbread eaten and left).
6. Grade 4, 4.CA.5: how many times as many, beside a "how many more" twin, so children must tell them apart.
7. Grade 3, 3.M.3: time passed, in minutes (starts at 3:10, skates 35 minutes).
8. Grade 3, 3.M.4: is there enough money to buy both? How much is missing?
9. Grade 2, 2.CA.1: compare where the word misleads. "Ben packs 34 boxes. That is 9 fewer than Ida packs. How many does Ida pack?"
10. Grade 1, 1.CA.2: missing change when taking away. "There are 12 birds. Some fly away. Now there are 5. How many flew away?"

Also missing: a "fewer" compare and "some, then 4 more come, now 9" in grade 1; half-hour time stories (2.M.4) in grade 2; mass and liquid volume (3.M.1) in grade 3; dividing with fractions (5.CA.8) in grade 5.

## 7. For the second reviewer (a reading specialist)

- Decoding load for a grade 1 reader without the voice: "icicle", "snowman", "minutes", "mittens", and the names Zoe, Gia and Ida.
- Whether question on top and story below works for real children, by eye and with the voice.
- The words "equally", "in all", "together", "each" and "rest" ("the rest" and "stops to rest" both appear) for children learning English.
- Grade 3 to 5 sentences that hold two facts (saving-for-sled, candle-tables, rope-for-swings, trail-left) for a reader two grades below.
- The rewrites in this review, read cold, with the marked answer hidden.

# Creative mini-games (cocoa, snowman, bakery, studio): audit and improvement plan

## Summary
- All four games run start to finish, look good at 1366x768 and gave no console errors in the runs made here. They are safe, kind and polished on the surface.
- **One P0:** Snowman can lock up completely. A small first ball makes every later ball "Too big!" forever, and Squish says "Now it fits!" when it does not (GC-01, reproduced with a real drag).
- **Three trust bugs:** Cocoa reads aloud the answers of questions that must not be read (GC-02), Studio overwrites a kid's saved jingle with a worse instrument (GC-03), and coin amounts disagree on one screen in grades 3-5 (GC-04).
- **Biggest design gap:** three of the four are "answer a generic question, then get a toy". Only Cocoa's Build mode makes the math the mechanic, and it appears in only 11-23% of orders with both subjects on.
- **Nothing the kid makes survives**, except one porch jingle. The snowman, its photo and all five cookies are thrown away.
- **The 10th play equals the first:** no unlocks, stars, stand upgrades or personal bests shown. Bakery has the same 5 orders in the same sequence.
- **Rewards are uneven:** Cocoa pays up to 44 base coins, the others 12-13. Studio pays 4 coins for zero right answers in about 20 s.
- **Best wins, in order:** fix the bugs; save creations as tiny id-only recipes and show them in yards (C3); turn Bakery and Cocoa into real recipe, order and change-making games; add light in-game progression.

## How it works today

### Files and shared shell
| File | Role |
|---|---|
| `js/games/cocoa.js` (1290 lines) | Hot Cocoa Stand, overlay `#coLayer` |
| `js/games/snowman.js` (964) | Snowman Workshop, overlay `#smLayer` |
| `js/games/bakery.js` (1789) | Cookie Bakery, overlay `#sdBakeryLayer`, lodge unlock (55 base coins) |
| `js/games/studio.js` (1311) | **Beat Studio**: a step sequencer that makes the Porch Jingle, overlay `#sdStudioLayer`, lodge unlock (40) |
| `js/core/games.js` (488) | `ctx` object, `finish`, stars (390, 428-449), blind-mode audio versions (239-291) |
| `js/core/questions.js` (547) | question card: one try, right moves on after 1.1 s, wrong shows an explanation and a Next button |

Coins below are **base units**. `SD.Currency` shows 1 unit as 1 coin in grades 1-2, 10 coins in grade 3 and $0.25 in grades 4-5.

`ctx.ask` pauses the engine (dt = 0) while a card is open. Difficulty by grade comes only from the question bank: no game changes its own rules by grade, except stars (max 3 in grades 1-2, max 5 in grades 3-5).

### Settings and accessibility: what changes these games
| Setting | Cocoa | Snowman | Bakery | Studio |
|---|---|---|---|---|
| Question count (`qCount` 3/4/5) | ignored (always 8) | ignored (4) | ignored (5) | ignored (3) |
| `cocoaBuild` | off = pick a mug only | - | - | - |
| Calm mode (teacher) | no effect | no effect | no effect | no effect |
| Untimed (`timeScale` 2.4) | not needed | not needed | not needed | **ignored** (GC-14) |
| Sensory calm (access) | reduceMotion, quieter audio | same | same | same |
| Blind mode | generic spoken quiz | same | same | same, and no jingle is saved |
| Keyboard | **none** in pick mode | roll phase none | HTML buttons only | HTML buttons only |

### Cocoa: rules as implemented
- **Goal:** serve a shift of 8 customers (`SHIFT`, L17). Two are VIPs (L687).
- **Order:** each customer's "order" is any question from the bank.
- **Pick mode:** tap the mug that carries the right answer tag.
- **Build mode:** used when the answer is a whole number 1-20 and the title does not start with "Which" (`buildValue`, L889-896). Tap the bowl or cup to add a marshmallow, or use Undo / Add 1 / Add 5 / Serve.
- **One try.** Wrong: the right answer is shown, there is a forced wait of up to 6 s, the customer gets plain cocoa, there is no tip and the streak resets.
- **No timer.** The clock chip is decoration (1 game minute per 1.5 s). It ends after customer 8.

Share of orders that use Build mode (600 questions sampled in-game per cell):
| Subject setting | G1 | G2 | G3 | G4 | G5 |
|---|---|---|---|---|---|
| Both | 23% | 21% | 19% | 12% | 11% |
| Math only | 65% | 47% | 40% | 16% | 17% |
| ELA only | 0% | 0% | 0% | 0% | 0% |

### Snowman: rules as implemented
1. **Roll:** drag, or tap a spot, to roll a ball. It grows from radius 0.45 to 1.25 (0.024 per unit). Minimum to stack is 0.55. Each ball must be at most 0.96x the one below.
2. **Stack** 2 to 5 balls, then tap Ready to decorate.
3. **Question break:** 4 questions, always.
4. **Decorate:** picks = 2 + right answers (max 6). 8 categories, 14 options, one optional theme out of 5.
5. **Photo**, then results. No timer and no fail state (apart from the GC-01 lock-up).

### Bakery: rules as implemented
- 5 fixed orders in the same sequence (L33-39): Snowflake, Star, Tree, Gingerbread, Mittens. One generic question per order (L1550).
- **Right:** a frosting bar with 5 shapes, 5 frostings and 4 toppings (caps 36/20/20/28), plus Clear, Surprise and Box It.
- **Wrong:** a plain cookie with only a Box Cookie button.
- No timer. Ends with a showcase of 5 snapshots, then results.

### Studio: rules as implemented
- 3 questions. Then compose for 60 s + 30 s per right answer (max 150 s).
- Grid: 5 pentatonic notes plus a sleigh-bell row, 8 or 16 steps, 3 tempos (88/112/136).
- Instruments: celesta always; 1+ right adds marimba and synth; 2+ adds bass; 3 adds sleigh.
- Buttons: Play/Stop, Cozy Idea (random tune), Clear, Save to My Porch. Timeout saves automatically.
- The jingle plays in town when a kid is within 14 units of home (`town.js` 3966-3973).

### Reward table (exact, base units)
| Game | Source | Value | Where | Paid |
|---|---|---|---|---|
| Cocoa | right order, normal customer | random 2-4 | L17, L1134 | live, L1158 |
| Cocoa | right order, VIP (2 per shift) | random 4-7 | L17, L1134 | live |
| Cocoa | streak of 3 or more | +1 per order | L1135 | live |
| Cocoa | wrong order / finishing | 0 / 0 | L1280 | - |
| **Cocoa total** | | **0 to 44**; perfect shift 26 min, about 35 average | | |
| Snowman | each decoration placed | 1, cap 6 | L22, L911 | at finish |
| Snowman | each right answer | 1, max 4 | L911-948 | at finish |
| Snowman | theme matched | +2 | L883 | at finish |
| **Snowman total** | | **0 to 12**; 4 with zero right answers (measured) | | |
| Bakery | right order | 2 | L20-21, L1668 | live, L1670 |
| Bakery | streak of 3 or more | +1 | L1668 | live |
| **Bakery total** | | **0 to 13** (2+2+3+3+3, measured) | | |
| Studio | each right answer | 2 | L1237 | live, L1238 |
| Studio | 3 of 3 | +2 | L1237 | live |
| Studio | saved a jingle / nothing saved | 4 / 1 | L918 | at finish |
| **Studio total** | | **1 to 12**; 4 with zero right answers and a save (measured) | | |

Blind-mode versions of all four: 2 per right answer, +1 at streak 3 or more, 3-5 rounds.

### Coins per minute
Measured runs are scripted and answer instantly, so they are **ceilings**. The player columns are **estimates**, not measurements. They assume accuracy and time per question of weak 50% / 15 s, average 75% / 9 s, strong 95% / 5 s, plus the fixed overheads measured here.

| Game | Weak | Average | Strong | Session | Fastest scripted run |
|---|---|---|---|---|---|
| Cocoa | ~4 (15 coins) | ~9 (24) | ~16 (33) | 2-3.5 min | 103 s, 7 of 8 right, 27 coins (15.7/min) |
| Snowman | ~2.7 (8) | ~4.5 (10) | ~7 (12) | 1.6-3 min | not usable (rendering load inflated the time) |
| Bakery | ~2 (5) | ~3 (9) | ~4.5 (12) | 2.7-3 min | 58 s, 5 of 5, 13 coins (13.4/min) |
| Studio | ~3.5 (7) | ~4 (9) | ~5 (11) | 2-2.5 min | 29 s, 3 of 3, 12 coins (24.6/min) |
| Studio, zero effort | | | | 20 s | 0 of 3, 4 coins (11.8/min) |

### Render cost (1366x768, headless, grade 3, quality auto; includes shadow and post passes)
| Game | Draw calls | Triangles |
|---|---|---|
| Cocoa | 79 | 149,000 |
| Snowman | 41 | 142,000 |
| Bakery | 28 | 60,000 |
| Studio | 31 | 58,000 |

After quitting Bakery and Studio in a row, no game overlay was left in the page.

## Findings

### A. Bugs

### GC-01 Snowman soft-lock when the first ball is small
- Type: bug
- Priority: P0
- Evidence: `snowman.js` L612-616 (`tryStack`), L654-662 (`squish`), L664 (`endRoll` needs 2 balls). Reproduced with one real straight drag. `shots/review/audit-05/snowman-softlock.jpg`, `snowman-toobig.jpg`
- Problem: a ball needs r >= 0.55 to stack and must be <= 0.96x the ball below. If the bottom ball is under 0.573, no legal second ball exists. Squish sets `max(0.55, 0.8 x below)`, says "Now it fits!", and the ball is rejected again. "Ready to decorate" needs 2 balls, so it never appears. The only way out is Home, and all progress is lost. One short, direct drag to the stand triggers it, so a young or trackpad player is the likeliest victim. The same limit silently blocks a 3rd to 5th ball, though decorating is possible there.
- Proposal: do all three.
  1. Require r >= 0.75 for the bottom ball ("Make a big one for the bottom!") and grow it automatically if the kid taps Stack early.
  2. Lower the minimum for upper balls to `min(0.55, below.r * 0.9)`.
  3. Make squish set `below.r * 0.8` with no floor, so its promise is always true.
  Add a test: for every bottom radius from 0.45 to 1.25, a squished ball must stack.
- Effort: S

### GC-02 Cocoa reads the choices aloud when it must not
- Type: bug
- Priority: P1
- Evidence: `cocoa.js` L897-905 (`speakText`) ignores `speakChoices === false`. Captured speech for an `e3_homophones` item: "It is time blank build a snowman. Is it too, two, or to?" Share of questions affected: both subjects G1 18%, G2 36%, G3 45%, G4 12%, G5 10%; ELA only up to 83% (G3).
- Problem: spelling and vocabulary answers are given away, or the sentence is nonsense ("too, two, or to"). It also makes Cocoa data unreliable for the teacher.
- Proposal: when `q.speakChoices === false`, speak only the prompt. Better, use one shared `SD.Q.speechFor(q)` for the card and Cocoa.
- Effort: S

### GC-03 Studio downgrades the kid's saved jingle
- Type: bug
- Priority: P1
- Evidence: `studio.js` `loadPattern` (about L661): if the saved instrument is not unlocked this time it falls back to celesta, and Save or timeout writes that back. Reproduced: a saved `sleigh` jingle, 0 of 3 right, Save: the porch now has `celesta`.
- Problem: a kid who earned Sleigh Bells last week loses them by having a bad quiz today. That punishes their own creation.
- Proposal: an instrument already in the kid's saved jingle is always unlocked. Better, make instrument unlocks permanent (GC-33). On timeout, never overwrite unless the pattern changed.
- Effort: S

### GC-04 Raw coin numbers disagree with the wallet in grades 3-5
- Type: bug
- Priority: P1
- Evidence: `cocoa-g4-results.jpg`: "Tips earned: 27 coins" next to "+$6.75"; `cocoa-g4-tip5.jpg`: "11 tips" chip next to a $27.75 wallet. Cocoa L844, L1150, L1157, L1278. Snowman L765, L777, L864, L913, L928, L946 ("+6 coins" while the total shows money). Bakery and Studio do it correctly.
- Problem: in a game that teaches money, the numbers contradict each other. In grade 3 it is off by 10x.
- Proposal: run every amount through `SD.Currency`, including the spoken lines.
- Effort: S

### GC-05 Studio pays 4 coins for no learning, in 20 seconds
- Type: balance
- Priority: P1
- Evidence: measured with real clicks: 3 wrong answers, then Save on the already-loaded jingle: 4 coins in 20.3 s (11.8 per minute). Random guessing averages about 6 coins in 25 s (estimate). Finishing also satisfies Brain Boost (`main.js` 499-511).
- Problem: this pays more per minute than an average kid's honest Cocoa shift. It teaches "click anything fast".
- Proposal: pay the save bonus only when the pattern changed and at least 1 answer was right; 1 coin otherwise. Count a game toward Brain Boost only with at least half right, or at least 3 honest attempts (time on question over 2 s).
- Effort: S - Depends on: economy agent's targets

### GC-06 Snowman pays 4 coins for zero right answers
- Type: balance
- Priority: P2
- Evidence: measured twice (grades 5 and 1): 0 of 4 right, 2 free picks spent on the 2 theme items: 2 + 2 = 4 coins.
- Problem: every theme needs 2 items or fewer, so the theme bonus is free. It is slower than Studio, so less of a farm.
- Proposal: pay 3 per right answer (max 12) and 2 for the theme if at least 1 answer was right, and nothing per decoration. The maximum becomes 14, and zero right answers pays 0.
- Effort: S

### GC-07 Grades 3-5 can never get a perfect snowman
- Type: bug
- Priority: P1
- Evidence: `snowman.js` L944 sets stars 1-3; `games.js` L390 and L434 use a maximum of 5 for grades 3-5. `snowman-results-0.jpg` (grade 5) shows a 5-star row above the text "3 snowballs + 3 decorations = 3 stars!".
- Problem: older kids get 3 of 5 stars for their best possible work, and the "perfect" reward cannot fire.
- Proposal: return a fraction and let the shell scale it. Suggested: 1 star for finishing, the rest from right answers and theme, never from the number of balls.
- Effort: S

### GC-08 Leaving Snowman loses the coins the dialog says you keep
- Type: bug
- Priority: P2
- Evidence: Snowman pays only at finish (L948); the Leave dialog in `main.js` (about L549) says "You keep the coins you've already earned". From code.
- Problem: a kid called away by the bell after 4 right answers gets nothing.
- Proposal: pay question coins live, right after the question break.
- Effort: S

### GC-09 "Rainbow" sprinkles use only 3 of 6 colours
- Type: bug
- Priority: P3
- Evidence: `bakery.js` L1183: `ci: (list.length + i)` while pushing into `list`, so the index moves by 2. Confirmed: only red, green and purple among the placed instances.
- Proposal: use a running counter. Check the other toppings with an even number of colours.
- Effort: S

### GC-10 The cookie does not match its order
- Type: bug
- Priority: P1
- Evidence: `bakery-deco1.jpg`: the order says "Starlight Sugar" (star) and the cookie is a snowflake. `bakery-showcase-01101.jpg`: orders 1, 3, 4 and 5 are all snowflakes.
- Problem: the order names are meaningless. A kid who does not touch the shape buttons gets five of the same cookie.
- Proposal: start each order with its own shape now (S). Then make orders real (GC-30).
- Effort: S

### GC-11 The showcase banner covers the title of the showcase
- Type: visual
- Priority: P2
- Evidence: `bakery-showcase-01101.jpg` at 1366x768: "Bakery Box Showcase! Look at your 5 cookies!" hides the card's heading.
- Problem: this is the proudest moment of the game and it looks broken.
- Proposal: do not show a banner while the showcase is open; speak the line instead.
- Effort: S

### GC-12 Small layout faults in Bakery
- Type: visual
- Priority: P3
- Evidence: `bakery-decorated-10111.jpg`: the "36" count badge is cut off at the Sprinkles button's edge, the selected frosting swatch touches the FROSTING label, and the shape labels are very small. Showcase cards say "Peppermint Pink · ⭐🫧" and wrap.
- Proposal: put the badge at the button's top right corner, add 6 px above the swatches, set labels to at least 14 px, and drop the text line on showcase cards.
- Effort: S

### GC-13 The count bubble hides the cocoa
- Type: visual
- Priority: P2
- Evidence: `cocoa-g1-wrongbuild.jpg`, `cocoa-board.jpg`: the "8 mallows" bubble sits on the rim of the big mug, exactly where the marshmallows land. The order bubble covers half the Hot Cocoa sign on tall questions.
- Problem: the kid cannot see the thing being built. The ten-frames on the counter front do show it well.
- Proposal: move the count to the left of the mug, or onto the mug's band.
- Effort: S

### GC-14 Studio ignores the Untimed accommodation
- Type: bug
- Priority: P1
- Evidence: measured with Untimed on (`timeScale()` = 2.4): 5.01 real seconds used 5.04 timer seconds.
- Problem: a student with an extended-time accommodation does not get it here.
- Proposal: remove the compose timer (GC-34), or at least multiply it by `ctx.timeScale` and hide it when Untimed.
- Effort: S - Depends on: accessibility agent

### GC-15 Cocoa pays about three times what its sister games pay
- Type: balance
- Priority: P1
- Evidence: reward table: perfect Cocoa averages 35, Snowman 12, Bakery 13, Studio 12. Cocoa is a free starter game; Bakery costs 55 and Studio 40 to unlock.
- Problem: buying a new game lowers a kid's income, so nobody replays the paid games.
- Proposal: aim every creative game at 8-10 coins per minute for an average player. Suggested start: Cocoa tips 2-3, VIP 4-5 (perfect about 28); Bakery 4 per right order +1 streak (max 23); Snowman per GC-06; Studio 3 per right answer + 3 for a new save (max 12, shorter session). The economy agent owns the final numbers.
- Effort: S - Depends on: economy agent

### GC-16 Tips are random
- Type: balance
- Priority: P3
- Evidence: `cocoa.js` L1134: two identical perfect shifts can pay 26 or 44.
- Problem: a kid cannot see what earned a bigger tip.
- Proposal: tie tips to something visible: base 2, +1 first try without the hint, +1 for the streak, +2 for a VIP.
- Effort: S

### GC-17 No keyboard or switch path in Cocoa and Snowman's roll
- Type: UX
- Priority: P1
- Evidence: no `keydown` handler in any of the four files. In Cocoa pick mode, keys 1, 2, Space, Enter and Tab did nothing (served stayed 0).
- Problem: a student who cannot use a pointer cannot play. Number keys are also the fastest input on a Chromebook.
- Proposal: Cocoa: 1-4 pick a mug, Space adds a marshmallow, Backspace undoes, Enter serves. Snowman: arrow keys roll, Space stacks. Bakery and Studio: arrow-key focus in their grids. Put the mugs in the switch-scan list as real, visually hidden buttons.
- Effort: M - Depends on: accessibility agent

### GC-18 Teacher settings do not reach these games
- Type: UX
- Priority: P2
- Evidence: `ui.js` L2827 offers 3/4/5 questions per break, but Snowman uses 4, Studio 3, Bakery 5x1 and Cocoa 8. Calm mode changes nothing here.
- Problem: a teacher who sets 3 questions sees 4, 5 or 8.
- Proposal: Snowman and Studio follow `qCount`. Cocoa and Bakery get a "short / normal shift" that follows it (5 / 8 customers, 3 / 5 cookies). Calm mode hides streak talk and the queue. Label the setting honestly.
- Effort: S

### GC-19 "You built it" achievements fire for anything
- Type: balance
- Priority: P3
- Evidence: `achievements.js` 522-531: `cocoa_pro` and `snowman_art` unlock on any finish, even 0 right. Bakery and Studio have none.
- Proposal: tiered badges: 6 of 8 orders right, a snowman matching its theme, a perfect bakery box, a first porch jingle.
- Effort: S

### GC-20 Header comments are out of date
- Type: perf
- Priority: P3
- Evidence: `cocoa.js` claims about 41k triangles; measured 134k-149k with all passes. Snowman is 142k.
- Problem: for a Celeron with 4 GB this is heavy for a still scene. The effect on frame rate is **unverified** (no real Chromebook here).
- Proposal: measure on the Chromebooks (D18). First candidates: fewer background trees, and shadows only near the stand.
- Effort: M - Depends on: performance agent

### GC-21 Bakery's score rewards spam-tapping
- Type: balance
- Priority: P3
- Evidence: `bakery.js` L1760: score = coins x 10 + toppings x 2 + streak x 5. Studio L919 counts notes the same way.
- Problem: the saved "best" is higher for a cookie buried in sprinkles. It is harmless today because bests are not shown.
- Proposal: score from right answers and order match only, before bests are ever displayed (GC-28).
- Effort: S

### GC-22 Undo is missing where kids need it
- Type: UX
- Priority: P2
- Evidence: Bakery "Clear" removes all toppings but not the frosting, and there is no single undo. Studio's Cozy Idea replaces the kid's tune with no way back, and in 8-step mode it leaves old notes in cells 9-16. A stacked snowball cannot be taken back.
- Proposal: one Undo button per game (last 10 steps). Cozy Idea asks nothing but can be undone; clear cells 9-16.
- Effort: S

### GC-23 Emoji that show the wrong thing
- Type: visual
- Priority: P3
- Evidence: Cocoa uses a dango skewer emoji for marshmallows on the menu, buttons and count bubble (`cocoa-board.jpg`). Customer icons are the same generic face.
- Proposal: draw a small marshmallow icon and use each customer's portrait.
- Effort: S - Depends on: visual agent

### GC-24 Wrong answers cost more time than they teach
- Type: UX
- Priority: P2
- Evidence: Cocoa holds up to 6 s on a small explanation in the bubble, with no button. The explanation text is the smallest on screen (`cocoa-g1-wrongbuild.jpg`).
- Problem: fast readers wait and slow readers do not finish.
- Proposal: show a Next button after 1.5 s, enlarge the text, and in Build mode count the marshmallows out one by one in the ten-frame. Bring the same skill back later in the shift.
- Effort: S

### GC-25 Fixed overhead of about 9.5 s per customer
- Type: UX
- Priority: P2
- Evidence: 103 s for 8 instantly answered orders.
- Problem: about 75 s of a shift is watching people walk. It is charming twice and slow by the 5th play.
- Proposal: the next customer steps up while the last one leaves, and a tap skips to the next order. Target 5 s.
- Effort: S

### GC-26 Snowman's best control is never taught
- Type: UX
- Priority: P2
- Evidence: tapping a spot rolls the ball there (works; needs no dragging), but the only hint is "Drag me!". There is no way to shrink a ball that got too big until it has been rejected.
- Problem: holding a drag on a trackpad is the hardest gesture for a 6-year-old.
- Proposal: a ghost hand taps the snow and the ball rolls there. A dotted ring on the stand shows the size that fits; the ball turns green when it is in range. Offer Squish as soon as the ball is over size.
- Effort: S

### GC-27 A tall snowman loses its face
- Type: visual
- Priority: P3
- Evidence: `snowman-photo.jpg`: with 5 balls the face is a small part of the photo. The camera frames the whole tower well.
- Proposal: a second photo pose (close-up), and a "turn the snowman" drag while decorating.
- Effort: S

### B. Game feel, content and progression

### GC-28 Nothing carries over from one play to the next
- Type: new feature
- Priority: P1
- Evidence: `stats.best` and `stats.plays` are saved (`save.js` L660) and never shown in these games. There are no unlockable options in any of them.
- Problem: play 10 is identical to play 1.
- Proposal: a small shared mastery track per game, driven by right answers and never by grade: levels at 5, 15, 30, 60 and 100 right. Each level unlocks one visible thing (a hat, a cookie shape, a stand upgrade, an instrument). Show it on the results card as a bar that fills, with the next prize as a silhouette.
- Effort: M

### GC-29 Cocoa: make the order an order
- Type: new feature
- Priority: P1
- Evidence: the customer can say "Hmm, I ordered <", because the order is any question. The kid never chooses anything about the drink.
- Problem: the setting and the learning do not match. Build mode proves they can.
- Proposal: an order generator with grade-tuned templates (the teacher's hidden level decides), used for at least half of the customers:
  | Level | Order |
  |---|---|
  | 1 | "7 marshmallows. 3 are already in." Count on; compare two mugs |
  | 2 | "Two cups, 6 in each." Pay with coins: give change from $1 |
  | 3 | 3 x 4 marshmallows; fill the cup to 3/4 on a marked mug; elapsed time on the clock |
  | 4 | A recipe for 2, make it for 6; $5.00 - $3.35 change |
  | 5 | 2/3 cup milk + 1/4 cup cream; unit price; decimal totals |
  ELA customers get a recipe card to read and follow in order (sequence words, context clues) instead of a mug with a word on it.
- Effort: L - Depends on: curriculum agent (skill codes), D6 answer types

### GC-30 Bakery: bake to the recipe
- Type: new feature
- Priority: P1
- Evidence: the questions have nothing to do with baking, and the game has no mixing or oven step. The question is a toll booth.
- Problem: this is the best place in the game for fractions, measuring, arrays and symmetry, and it uses none of them.
- Proposal: each order has three short beats:
  1. **Measure:** tap scoops to reach the amount (1/4 cup scoops for 3/4 cup). This is the graded question.
  2. **Bake:** stop the oven dial at the right time (elapsed time; never burns, only "a bit crispy").
  3. **Decorate to the ticket:** "half pink", "3 rows of 4 pearls", "make both sides match", then free decorating.
  Pick 5 orders from about 20, never the same set twice in a row.
- Effort: L - Depends on: curriculum agent

### GC-31 A wrong answer in Bakery removes the fun
- Type: UX
- Priority: P1
- Evidence: `bakery-deco1.jpg`: wrong = a plain cookie and one button.
- Problem: a struggling student may decorate 2 of 5 cookies while a strong one decorates all 5. The child who most needs the fun gets the least, and the showcase displays it.
- Proposal: always allow frosting and one topping. A right answer adds premium toppings and coins. Give one retry with a hint for half coins.
- Effort: S

### GC-32 Snowman: too few parts, too few picks
- Type: content
- Priority: P1
- Evidence: 14 options; one style each of eyes, nose, mouth, arms and earmuffs; at most 6 picks for 8 categories, so a complete snowman is impossible (`snowman-deco-4.jpg`: no arms or scarf even at 4 of 4).
- Problem: every snowman looks alike, and a perfect score still leaves it unfinished.
- Proposal: the face is always free. Right answers buy special pieces. Grow to about 50 options: 6 eyes, 5 noses, 6 mouths, 6 arms, 10 hats, 8 scarves in 6 colours, glasses, tails, a pet snow-dog. Add poses (wave, dance) as instanced low-poly parts.
- Effort: M

### GC-33 Studio: permanent instruments, real music ideas
- Type: new feature
- Priority: P2
- Evidence: instruments are re-earned on every visit. Fixed 5 notes, one voice plus a bell row, 16 steps at most.
- Problem: strong pattern learning is possible here and none is asked for.
- Proposal: instruments unlock for good. The quiz becomes music play: finish the pattern (AB, ABB), "fill 3/4 of the bar", echo the rhythm. Add a drum row, a second melody voice and named slots for 3 jingles.
- Effort: M

### GC-34 Studio: the timer punishes weaker students
- Type: UX
- Priority: P1
- Evidence: 60 s with 0 right, 150 s with 3 right.
- Problem: creative time is taken from the kids who struggled. A timer adds nothing to composing.
- Proposal: no timer. Let the teacher's session limit do that job. If one must stay, use 150 s for everyone.
- Effort: S - Depends on: GC-05

### GC-35 The goal is not clear in 5 seconds without reading
- Type: UX
- Priority: P1
- Evidence: per game: **Cocoa** good (a queue, a bowl with a "Tap!" bubble), but pick mode shows only tags on mugs. **Snowman** fair. **Bakery** poor: it opens on a question card before any cookie is seen. **Studio** poor: three questions, then a 96-cell grid full of text.
- Problem: grade 1 cannot read "Tap tray or buttons to frost & sprinkle!".
- Proposal: a 3-second wordless demo with a ghost hand on the first two plays, repeated after 6 s of no input. Bakery: show the finished cookie on the ticket first. Studio: start with a 4-column grid with the first beat playing, and grow it.
- Effort: M

### GC-36 Customers have names but no character
- Type: content
- Priority: P2
- Evidence: 12 voiced thank-you lines are shared by everyone; VIPs differ by a crown.
- Proposal: about 10 regulars (a shivering mail carrier, a grandma who orders for 6, a picky penguin) with a favourite order, a small story over several shifts and a sticker when they become a friend. Later, real classmates' characters can stand in the queue as non-interactive customers.
- Effort: M - Depends on: character agent

### GC-37 Stand and kitchen upgrades
- Type: new feature
- Priority: P2
- Evidence: the stand never changes.
- Proposal: spend coins or mastery on visible things: lights, a new sign, a music box, a bigger awning, a cinnamon machine. Cosmetic only, so nobody buys an advantage. This is also a coin sink.
- Effort: M - Depends on: GC-28, economy agent

### GC-38 Endings are flat
- Type: visual
- Priority: P2
- Evidence: all four end on the same results card. In `cocoa-g4-results.jpg` the last customer is cut off at the screen edge behind it.
- Proposal: end inside the world: the whole queue toasts with their mugs, the snowman waves and tips its hat, the box ribbon ties itself, the porch lights blink to the new jingle. Then the card, with one next step ("Put it in my yard").
- Effort: M

### GC-39 Animation list
- Type: visual
- Priority: P2
- Evidence: observed in play and code. Good today: ball squash on landing, tip coins, bouncing marshmallows, mallets on the beat. Missing: the items below.
- Proposal:
  - Cocoa: ladle and pour, steam that follows the mug, a sip and a face change, impatient but friendly idles.
  - Snowman: the kid pushing with both hands and leaning, snow sticking to the ball, a snowman that comes alive for the photo.
  - Bakery: dough rolling, cutter press, oven glow and rise, frosting that pipes along the tap path.
  - Studio: the kid plays the chosen instrument; tiles bounce by note.
- Effort: L - Depends on: character agent

### GC-40 Audio list
- Type: audio
- Priority: P2
- Evidence: only Cocoa has recorded character lines.
- Proposal: rising pitch per marshmallow (counting you can hear), pouring, oven ding, piping squeak, different snow crunch by ball size, one voiced greeting and thank-you per regular. Mute game music while the kid's jingle plays. All text prompts need read-aloud.
- Effort: M - Depends on: audio agent

### GC-41 Fairness between grade 1 and grade 5
- Type: balance
- Priority: P2
- Evidence: grade 1 gets 2-3 choices and grade 5 gets 3-4, so a blind guess is worth more in grade 1. Reading load per order is much higher in grade 5 for the same tip.
- Problem: coins per minute favour young kids in shared shops and neighborhoods.
- Proposal: pay by expected time per skill, not per answer. Never show the reason to students (the hidden level must stay hidden).
- Effort: S - Depends on: economy agent

### GC-42 Session length fits, but there is no clean stop
- Type: UX
- Priority: P3
- Evidence: sessions are about 2-3.5 min, so 2-3 plays fit a 5-10 min block.
- Proposal: "One more shift?" on the results card, and when the teacher ends the block, let the current customer finish and save the creation automatically.
- Effort: S

### GC-43 Blind-mode versions create nothing
- Type: UX
- Priority: P2
- Evidence: `games.js` 239-291: the same scripted quiz for all four; the Studio version saves no jingle.
- Problem: a blind student cannot make a jingle, the one activity here that is all about sound.
- Proposal: an audio Studio: arrow keys move, each cell speaks its note, Enter toggles, P plays, S saves. For Snowman and Bakery, choose parts from a spoken list and save the result like everyone else.
- Effort: M - Depends on: accessibility agent

### C. Keeping and showing creations

### GC-44 Save snowmen, cookies and jingles as recipes
- Type: architecture
- Priority: P1
- Evidence: the snowman's 440 px photo and Bakery's five 180 px snapshots are discarded. Bakery already holds a compact recipe object, and the yard already has 5 spots that store string ids.
- Problem: the kid makes something and it is gone. C3 needs things worth looking at.
- Proposal: save **ids and numbers only, never pictures or text**. Every client redraws from the recipe.
  ```
  snowman: { v:1, id, r:[125,110,86], parts:{eyes:1,nose:2,hat:7,scarf:12}, theme:3, name:14, t }
  cookies: { v:1, id, box:[{s:1,f:2,t:[18,0,4,0],seed:4711}, ... 5], t }
  jingle:  { v:1, id, bpm:112, inst:0, root:72, steps:[ ...up to 16 ], t }
  ```
  - Estimated size: snowman under 200 bytes, cookie box under 400, jingle under 600 (estimates, not measured).
  - Limits: 12 snowmen, 12 boxes, 5 jingles per kid; 1 KB per item; about 20 KB per kid in total. Placed items are limited by yard spots.
  - The server checks each field against allowed ranges and drops unknown keys. Never accept client HTML or images.
  - Toppings are placed from a seed, so another kid's client shows the same cookie.
- Effort: M - Depends on: server/save agent

### GC-45 Show them in the yard, porch and lodge
- Type: new feature
- Priority: P1
- Evidence: `save.js` porch spots (`porchLeft/Right`, `lawnLeft/Center/Right`, string ids up to 32 characters); `town.js` 2954-2975 builds them.
- Proposal: allow `sm:<id>` and `ck:<id>` in a spot. Snowman stands on the lawn; the cookie box sits on a porch table; the jingle plays as now. Results card button: "Put it in my yard", with a drag onto the spot. Add an album page in the lodge. Draw a snowman as one merged mesh, with a simpler version beyond about 25 units, because 10 houses may each have one.
- Effort: M - Depends on: GC-44, neighborhoods

### GC-46 Moderation: safe by design
- Type: architecture
- Priority: P1
- Evidence: today's snowman names come from a fixed list and there is no free text in any of the four games.
- Problem: creations must not carry rude content to other kids.
- Proposal:
  - No free text, no freehand drawing and no photo uploads in shared creations. Names come from lists.
  - **Cookies:** share seeded or symmetric topping layouts, not raw tap positions, because tapped dots could spell or draw something.
  - **Snowman:** parts attach only to fixed anchors, with no free placement or scaling. Ball ratios are clamped by the stacking rule.
  - **Studio:** the note grid could be used to draw or spell. Other kids hear it and never see the grid.
  - Teacher dashboard: see a class gallery, hide any item with one click, and switch sharing off.
- Effort: S - Depends on: GC-44, teacher dashboard agent

### GC-47 Kind reactions without chat
- Type: new feature
- Priority: P3
- Evidence: C3 has no chat.
- Proposal: a visitor can leave one of 4 stamps (heart, star, snowflake, wow) on a creation, once a day each. No counts are compared and nothing negative exists.
- Effort: S - Depends on: GC-45

### GC-48 Co-op later
- Type: new feature
- Priority: P3
- Evidence: design judgment from reading the code; none of these games has networking today.
- Proposal, easiest first:
  | Game | Two-player idea | Difficulty |
  |---|---|---|
  | Snowman | Each kid rolls a ball; both decorate the same snowman | Medium: share ball positions and part ids |
  | Studio | Each kid owns two rows of one loop | Medium: share cell toggles; each client plays its own clock |
  | Bakery | One measures, one decorates, then swap | Medium: turn-based |
  | Cocoa | One takes the order, one builds | Hard: needs a shared queue, two question levels and handling for a player who leaves |
  Each kid must answer at their own hidden level; never show the partner's question. The relay stays stateless if one client is the host.
- Effort: L - Depends on: realtime server

## Bigger proposals

### 1. One "creation" system for all four (recommended first)
GC-44, GC-45 and GC-46 together. One module `SD.Creations` with `save`, `list`, `place` and `build(recipe)`. It gives every game a lasting reward and feeds the neighborhoods.
- **Alternative:** store pictures. Simpler to show, but roughly 100 times larger, needs moderation and cannot be rebuilt in 3D. Not recommended.

### 2. Questions as the mechanic
| Option | What it means | Trade-off |
|---|---|---|
| A. Keep the bank, improve wrapping | Fix the wording, pick fitting skills per game | S-M; still a toll booth |
| **B. Mixed (recommended)** | Half the rounds are generated orders and recipes tagged with skill codes; the rest are bank questions | L; keeps ELA and full coverage |
| C. Only in-world tasks | Every question becomes a physical task | Very large; ELA coverage suffers |

Start B with Cocoa, because Build mode, ten-frames and the tip jar already exist. Then Bakery.

### 3. Build order
1. GC-01, 02, 03, 04, 07, 10, 11, 14 and the pay fixes (05, 06, 15). All small.
2. GC-31, 32, 34, 35, 17.
3. GC-44 to 46, then 28.
4. GC-29, 30, then animation and audio.
5. Co-op after neighborhoods are stable.

## Things that are good and should be kept
- Cocoa's Build mode with the ten-frames on the counter: the best learning moment in the four games.
- Nobody can fail or be shamed; wrong orders still get a cocoa and a kind line.
- Snowball rolling: trails in the snow, growth you can see, squash on landing, tap-to-roll.
- The snowman photo card, including good framing of a 5-ball tower.
- Studio's pentatonic grid (nothing sounds bad), the 16-step layout at 1366x768 (cells are 67 x 32 px with no overflow) and the porch jingle idea.
- Bakery's cosy scene, instant 3D toppings and the box showcase. Bakery and Studio are also the cheapest to draw.
- Fixed name lists and no free text.
- Clean overlay removal on quit (checked for Bakery and Studio).

## Open questions for Michael
1. Should a creative game pay any coins for creating when all answers were wrong? This plan says 1 at most.
2. May cookies and snowmen be shown to classmates automatically, or should the teacher approve each one? This plan says automatic, because the recipes cannot contain text or drawings, with a teacher hide button.
3. Is it fine to remove the Studio timer and rely on the teacher's session limit?

## What I could not check
- **Real Chromebooks, real trackpads and real touchscreens.** Touch was simulated: marshmallow taps, mug picks and a snowball drag worked. Frame rate was not measured; this machine was under heavy load.
- **Sound by ear.** Speech text was captured, but no audio was listened to. Whether the Studio loop keeps sounding behind the Leave dialog is **unverified** (its state stayed "playing" while its timer paused).
- **The coins-per-minute player columns** are estimates. No child was observed.
- Blind mode, switch scanning, and the Cocoa whiteboard button in grades 2-5 were read in code, not played.
- Bakery was played in grades 1, 3 and 5; Snowman in 1, 2 and 5; Studio in 1, 3 and 4; Cocoa fully in 4 and for three orders in 1.
- GC-08 (quit and lose the coins) comes from code only.

# Whiteboard, math tools and the question-answering experience: audit and improvement plan

Audit agent 07. IDs: `WB-` (whiteboard and math tools), `QUX-` (everything else about answering a question).
Tested on git HEAD 99478a9 in headless Chrome (the Chromebook engine) at 1366x768, plus 1366x650 (what a Chromebook
really gives a page once the tab strip, toolbar and shelf are on screen) and 768x1024 (tablet portrait).
Screenshots: `snow-day/shots/review/audit-07/`. Test scripts: `/tmp/claude-1000/s/487352783984/scratchpad/07/`.
Nothing in the game was changed.

## Summary

- **A6 reproduces.** On the card the board only gets the space above it. Writing area at 1366x768: **922 x 90 px** for
  22 of 47 skill-grade pairs (pictures, stacked column problems, most of grade 2). At 1366x650: 922 x 82 px, and for
  26 of 47 the board covers the question title. In-world it **hides the answer gates, fish and signs**; in Cocoa it
  hides the question. Grade 1 and ELA have no board.
- **A7 reproduces.** The board guesses the math by pattern-matching the question's text. Wrong set-ups over 16,200
  generated questions: order of operations **88.3%** (0% right), 3-addend sums **100%**, compare **100%** (drawn
  as subtraction), fraction compare **100%** (drawn as "1 − 1"). Fix: generators emit a solution model (B1).
- **A8 reproduces.** Freehand ink is the only input. B2 specifies a full-screen workspace with the question, the
  answer choices, a typed place-value grid, a number pad and manipulatives.
- Also: no second try, no hints, and each answer saves only right/wrong + time. B3 defines the per-answer event.

## How it works today

| Piece | File | What it does |
|---|---|---|
| Question pick + card | `js/core/questions.js` (547 lines) | `Q.addSkill`, `Q.next(o)` (shuffled bag of skills, "tricky" skills twice), `Q.round(o)` (the card `#qCard`), `Q.record(q, firstTry, ms)` |
| Whiteboard | `js/core/whiteboard.js` (1,349 lines) | `#mathBoard`: 3 stacked offscreen canvases (background set-up, guided animation, ink) composited into `#mbCanvas` |
| Helper charts | `js/core/math_tools.js` (885 lines) | `#mathToolsDock`: hundreds chart, 12x12 times table; "struggling learner" counters that force a chart on |
| Pictures | `js/core/visuals.js` (368 lines) | `SD.Vis`: clock, ten frames, number line, fraction bar/circle, coins, base-10, array, shapes, angle, prism, area grid, `V.column(a, b, op)` |
| Refresher lesson | `js/core/remediation.js` (498), `js/core/standards_lessons.js` (1,692) | 5 misses in a row on one skill queues a lesson shown on return to the town; 80 hand-written lessons (one per skill), 24 visual types |
| In-game wrapper | `js/core/games.js:300-341` | `ctx.Q.next()` (sets the board's question in "world" mode), `ctx.ask()` (pauses `E.paused`, runs `Q.round`) |
| Banner | `js/core/ui.js:72-89` | `UI.banner(text, ms, speak)`; shows `#bannerBoard` when a world-mode math question is active |
| Styles | `css/access.css:659-862` (board), `css/curriculum.css` (answers, lesson), `css/style.css:244-259` (card) | |

Question object (the whole contract today, `questions.js:16-27`):
`{ title, speak, speakChoices?, body? (HTML/SVG), answers:[{text, value?, correct?, html?, say?}], explain, explainSay? }`
plus `skill, subject, grade, standard, shownAt` added by `makeQuestion`. **There is no field for operands,
operation, steps or the kind of problem.** 40 math skills, 40 ELA skills.

How the board decides what to draw (`whiteboard.js:190-210`, `parseVerticalMath(q)`):
1. `extractBinary()` on the **body** text (tags and SVG stripped): first `number op number` match; rejected if
   another operator appears before or after it (`hasAnotherOp`).
2. Same on the **title**. 3. Same on the **read-aloud text** (`q.speak`).
4. `extractWordProblem()` on title, body, speak: needs exactly two numbers, then picks the operation from keywords
   ("each", "left", "more", "altogether" ...).
5. Otherwise `kind:"prompt"`: the question text as a 2-line header over a lined grid.
Result kinds: `vertical` (a over b in columns), `division` (long-division bracket), `fraction` and `prompt` (both
drawn as a text header only). `math_tools.js:81-108` reuses the same parse to classify a question as add/sub or
mult/div for the scaffolding counters and to feed the guided animations.

Numbers that matter:
- Board is available when `q.subject === "math"` and grade >= 2 (`whiteboard.js:969-973`).
- Card mode height: `clamp(196, 370, cardTop − hudBottom − 18)` (`whiteboard.js:1009-1019`), then capped again by
  CSS `#mathBoard:not(.mb-docked){max-height:min(44vh,360px)}` (`access.css:757-761`; the classes `mb-docked` and
  `mb-world` are never set by any script, so this rule always applies). Head 36 px + tool bar 48 px + padding leave
  the canvas 115-128 px less than the board, and `.mb-wrap{min-height:96px}` is why it bottoms out at 90.
- World mode: board top = banner bottom + 10, height capped at 338 px at 768 high (286 px at 650 high).
- Pen 4.2 px, eraser 20 px, 3 colours, undo (no redo), clear (not undoable). Ink is kept while the same question is
  up (closing and reopening keeps it), cleared on the next question, never saved.
- Scaffolding: 5 first-try misses on add/sub (grades 2-3) or mult/div (grades 3-5) force the chart open; then 5
  (add/sub) or 3 (mult/div) more misses queue 3 "guided" animations that solve the live question; 5 hits in a row
  turn it off (`math_tools.js:732-796`).
- Saved per answer (`save.js:644-652`): `stats.skills[skill] = [right, total]` and
  `stats.daily[YYYY-MM-DD].skills[skill] = [right, total, msSum]` (ms capped at 120,000 per answer). Per game:
  one `pendingSync` entry `{type:"session", game, score, day, t, secs, right, total, coins}` (last 200 kept).

## Where a question can appear, and what the whiteboard does there (A6)

All sizes measured at 1366x768 unless noted. "Canvas" is the area a child can actually write in.

| Context | How the question is shown | Board button | Opens | Board / canvas (px) | Pauses game | Problems seen |
|---|---|---|---|---|---|---|
| Bakery (1 per order, 5 orders) | card (`ctx.ask`) | `#qBoardBtn` on the card | yes | 960x325 / **922x197** (text only); 960x205 / **922x90** (picture) | yes (already paused by `ctx.ask`) | WB-01, WB-02. `card-bakery-g5-order-board.jpg` |
| Snowball (3-5 after round 1) | card | same | yes | 960x311 / 922x183 measured on "What is 3 × 10?" | yes | WB-01. `card-snowball-board.jpg` |
| Snowman (4 before decorating) | card | same | not driven (same `ctx.ask` path) | unverified | yes by code (`ctx.ask`) | unverified |
| Studio (3 at the start) | card | same | yes | 960x205 / **922x90** (area picture) | yes | WB-01. `card-studio-g3-board-ink.jpg` |
| Audio adventure (blind mode, any game) | card, 1 at a time | same | not driven | unverified | yes by code | unverified |
| Sled | banner + answer gates | `#bannerBoard` in the banner | yes | 960x338 / 922x210 | yes: `E.time` 10.08 before, 10.08 after 4 s open, resumes on close | board covers every gate (WB-05). `world-sled-board.jpg` |
| Skating | banner + gates on the rink | same | yes | 960x338 / 922x210 | yes (3.38 → 3.38) | covers all gates. `world-skating-board.jpg` |
| Fishing | banner + tags on fish | same | yes | 960x338 / 922x210 | yes (5.43 → 5.43) | covers most fish tags. `world-fishing-board.jpg` |
| Delivery | banner + 4 lane signs | same | yes | 960x338 / 922x210 | yes (13.98 → 13.98) | covers all 4 signs. `world-montage-3.jpg` |
| Cocoa | customer speech bubble (DOM) + mugs or marshmallow count | its own button in the bubble, plus a second one on the tutorial banner | yes | 960x338 / 922x210 | yes (6.98 → 6.98) | **board covers the whole question bubble**; tutorial banner overlaps the bubble; helper-chart buttons dead (WB-06). `world-cocoa-q.jpg`, `world-cocoa-board.jpg` |
| Refresher lesson practice question | inside `#remediationModal` | none | n/a | n/a | yes | no board, no tools (QUX-10) |
| Brain Boost | not a question: a game picker shown after 180 s of roaming (`index.html:267-274`) | n/a | | | | |
| Town, lodge, house | no questions | n/a | | | | |
| Any context, grade 1 | | **none** (`canShow` needs grade >= 2) | | | | WB-07 |
| Any context, ELA | | **none** (`canShow` needs math) | | | | WB-07 |

In-world at 1366x650 the board is 960x286 with a 922x158 canvas (fishing, measured; `world650-fishing-board.jpg`).

Canvas height on the card for every math skill (one sample each, board opened in the page; the last column is how
many pixels of the card the board covers):

At 1366x768, **22 of 47** skill-grade pairs get a canvas of 94 px or less, and they include the ones that need
scratch space most: 3- and 4-digit column addition and subtraction (`m3_addsub`, `m4_addsub`) and multi-digit
multiplication (`m4_mult`, `m5_mult`), because their card shows the stacked problem and is 446 px tall. The best
case is 210 px. At 1366x650, **35 of 47** get 84 px or less and for **26 of 47** the board lies over the top of the
card (up to 58 px, which is the whole title row). Skills with several question forms vary from sample to sample.
Script: `scratchpad/07/h3.js`.

| Skill | Grade | Card height | Canvas height @768 | Canvas height @650 | Board over card @650 |
|---|---|---|---|---|---|
| `m1_add20` | 2 | 466 | **90** | 82 | 58 px |
| `m1_sub20` | 2 | 466 | **90** | 82 | 49 px |
| `m1_compare` | 2 | 360 | 168 | 82 | 0 |
| `m2_add100` | 2 | 360 | 168 | 82 | 0 |
| `m2_sub100` | 2 | 360 | 168 | 82 | 0 |
| `m2_skip` | 2 | 450 | **90** | 82 | 49 px |
| `m2_placevalue` | 2 | 447 | **90** | 82 | 0 |
| `m2_time5` | 2 | 466 | **90** | 82 | 49 px |
| `m2_coins` | 2 | 466 | **90** | 82 | 49 px |
| `m2_arrays` | 2 | 466 | **90** | 82 | 49 px |
| `m2_arrays` | 3 | 447 | **90** | 82 | 31 px |
| `m3_addsub` | 3 | 446 | **90** | 82 | 49 px |
| `m3_mult` | 3 | 345 | 183 | 84 | 0 |
| `m3_mult` | 4 | 345 | 183 | 84 | 0 |
| `m3_div` | 3 | 345 | 183 | 84 | 0 |
| `m3_div` | 4 | 345 | 183 | 84 | 0 |
| `m3_round` | 3 | 434 | **94** | 82 | 49 px |
| `m3_round` | 4 | 434 | **94** | 82 | 49 px |
| `m3_fractions` | 3 | 453 | **90** | 82 | 49 px |
| `m3_area` | 3 | 451 | **90** | 82 | 49 px |
| `m3_area` | 4 | 451 | **90** | 82 | 49 px |
| `m3_perimeter` | 3 | 451 | **90** | 82 | 49 px |
| `m3_perimeter` | 4 | 451 | **90** | 82 | 49 px |
| `m3_time1` | 3 | 451 | **90** | 82 | 49 px |
| `m4_addsub` | 4 | 446 | **90** | 82 | 49 px |
| `m4_addsub` | 5 | 446 | **90** | 82 | 49 px |
| `m4_mult` | 4 | 446 | **90** | 82 | 49 px |
| `m4_divrem` | 4 | 345 | 183 | 84 | 0 |
| `m4_factors` | 4 | 274 | 210 | 90 | 0 |
| `m4_factors` | 5 | 339 | 189 | 147 | 0 |
| `m4_fracEquiv` | 4 | 409 | 119 | 155 | 0 |
| `m4_fracEquiv` | 5 | 264 | 210 | 82 | 47 px |
| `m4_fracCompare` | 4 | 380 | 148 | 82 | 5 px |
| `m4_fracAddLike` | 4 | 293 | 210 | 122 | 0 |
| `m4_decimals` | 4 | 274 | 210 | 147 | 0 |
| `m4_angles` | 4 | 414 | 114 | 82 | 49 px |
| `m4_angles` | 5 | 414 | 114 | 82 | 49 px |
| `m5_mult` | 5 | 446 | **90** | 82 | 49 px |
| `m5_div` | 5 | 337 | 191 | 95 | 0 |
| `m5_fracUnlike` | 5 | 293 | 210 | 122 | 0 |
| `m5_fracWhole` | 5 | 409 | 119 | 82 | 4 px |
| `m5_decPlace` | 5 | 339 | 189 | 90 | 0 |
| `m5_decOps` | 5 | 337 | 191 | 95 | 0 |
| `m5_order` | 5 | 331 | 197 | 98 | 0 |
| `m5_volume` | 5 | 451 | **90** | 82 | 49 px |
| `m5_convert` | 4 | 322 | 206 | 106 | 0 |
| `m5_convert` | 5 | 322 | 206 | 106 | 0 |

## Does the board's math match the problem? Scale test (A7)

Method: in the page, for each of the 40 math skills at each grade it serves (54 skill-grade pairs), 300 questions
from the skill's own `make(grade)` (16,200 in all; 14,100 of them in grades 2-5, where the board exists), tagged the same way
`Q.next` tags them, then `SD.Whiteboard.parseVerticalMath(q)`. The parsed set-up was evaluated (a op b) and compared
with the value of the choice marked `correct`. "Match" = the set-up leads to the answer. "Mismatch" = the board
draws a computation that does not give the answer. "Text only" = no set-up, just the question text.
Script: `scratchpad/07/harness.js`, raw output `h1.json`; second run with 400 per pair `h2math.json`.

Per grade (every skill weighted equally, as the bag does):

| Grade | Skills | Match | **Mismatch** | Text only | Skills that mismatch |
|---|---|---|---|---|---|
| 1 (board hidden today) | 7 | 28.6% | 14.3% | 57.1% | m1_compare 300/300 |
| 2 | 10 | 50.9% | **11.3%** | 37.7% | m1_compare 300/300, m2_placevalue 40/300 |
| 3 | 9 | 44.4% | 0.0% | 55.6% | none |
| 4 | 15 | 40.0% | **6.7%** | 53.3% | m4_fracCompare 300/300 |
| 5 | 13 | 46.2% | **6.8%** | 47.1% | m5_order 265/300 |

Per skill, the failures, with verbatim examples (question → what the board drew → the real answer):

| Skill | Failure rate | Example | Board drew | Should show |
|---|---|---|---|---|
| `m5_order` Order of operations (grade 5) | **265/300 = 88.3%** mismatch, 35/300 text only, **0% correct** (second run: 351/400 = 87.8%) | "What is 7 + 12 ÷ 3?" (answer 11) | `7 + 12` in columns (gives 19, the classic left-to-right mistake) | step 1: 12 ÷ 3; step 2: 7 + ▢ |
| | | "What is 5 × (7 + 5)?" (answer 60) | `7 + 5` | step 1: 7 + 5; step 2: 5 × ▢ |
| | | "What is (9 + 6) × 6?" (answer 90) | `9 + 6` | step 1: 9 + 6; step 2: ▢ × 6 |
| | | "What is (6 + 4) × 4?" (answer 40), seen live in the Bakery | `6 + 4` (`card-bakery-g5-order-board.jpg`) | both steps |
| | | "What is 6 × 4 + 6 × 3?" (answer 42) | text only | 6 × 4, 6 × 3, then add |
| `m2_placevalue` 3-digit place value (grade 2) | 40/300 = 13.3% of the skill (51/400 = 12.8% in run 2); **100% of the "a + b + c" form** | "What is 500 + 40 + 3?" (answer 543) | `500 + 40` | three addends in columns |
| | | "What is 900 + 70 + 7?" (answer 977) | `900 + 70` | |
| `m1_compare` Compare numbers (grades 1-2) | **300/300 = 100%** | "Compare 669 and 810." (answer <) | `810 − 669` vertical subtraction | place-value chart or number line with both numbers, no operation |
| | | "Compare 19 and 19." (answer =) | `19 − 19` | |
| `m4_fracCompare` Compare fractions (grade 4) | **300/300 = 100%** | "Compare 1/4 and 1/3." (answer <) | `1 − 1` | two fraction bars, or common denominators |
| | | "Compare 10/12 and 1/10." (answer >) | `10 − 1` | |

Of the seven `m5_order` forms (`math.js:677-690`, picked evenly): three draw the wrong operation first
("a + b × c", "a − b × c", "a + b ÷ c": the board shows a + b or a − b), three draw only the bracketed part
("(a + b) × c", "a × (b + c)", "(a − b) ÷ c"), one draws nothing ("a × b + c × d"). None shows the whole problem.

Root causes:
1. **No data, three text sources.** The guard against multi-operation expressions (`hasAnotherOp`,
   `whiteboard.js:90-96`) works on the body and the title, where the symbols `+ − × ÷` are present. The parser then
   falls through to the read-aloud text, where the same problem is spelled out ("What is 7 plus 12 divided by
   3?"). There the guard needs a digit before the operator word, and "divided by 3?" has none, so `7 plus 12` is
   accepted. Run 2 confirmed it: all 351 wrong `m5_order` set-ups and all 51 wrong `m2_placevalue` set-ups came from
   the `speak` text, 0 from body or title.
2. **Keyword guessing.** `extractWordProblem` rejects "compare" in the title, then accepts the read-aloud text of
   the same question because it has two numbers and the words "less than" (a subtraction keyword). For fractions
   the read-aloud says "1 fourth and 1 third", so the two numbers found are 1 and 1.
3. **Exactly-two-numbers rule.** Any real two-step word problem has three or more numbers, so the word-problem path
   can only ever return nothing or the wrong pair. The bank has no two-step word problems today; when the
   curriculum agent adds them, this parser fails on all of them.
4. The generators already know the answer path. `V.column(a, b, "+")` is called with the operands and the
   `explain` string spells out each step ("Multiply first: 6 × 4 = 24. Then 43 − 24 = 19."). That knowledge is
   flattened into HTML and prose, and the board tries to recover it from the prose.

The same parse feeds two more features, so the damage is wider than the drawing:
- **Guided hundreds-chart demo on a compare question.** With `hundredsGuideLeft > 0` (a grade 2-3 child who kept
  missing), "Compare 98 and 99." opened the chart and animated a subtraction; the chart's chip read
  "99 − 98 = 1". On "Compare 487 and 701." it toasted "Use the Hundreds Chart for tens and ones!". Measured in the
  page (`scratchpad/07/s_misc2.json`).
- **Scaffolding counters.** Misses on compare questions count as add/sub misses (grades 2-3), which can force the
  hundreds chart on for a child whose adding is fine.

## Findings

### WB-01 The board is too small to write in on the question card, and at real Chromebook height it covers the question
- Type: bug | Priority: **P0**
- Evidence: `whiteboard.js:1009-1019`, `access.css:757-761`. Canvas 922x90 px for "What is the area in square
  units?" (`card-studio-g3-board-ink.jpg`), 922x197 for a text-only question, 922x82 at 1366x650 with the board's
  bottom 49 px below the card's top so the title row and the Board button are hidden (`card-board-1366x650.jpg`,
  `layout-montage-2.jpg`). Per-skill table above: 22 of 47 skill-grade pairs get 94 px or less at 768 high, 35 of
  47 get 84 px or less at 650 high, and 26 of 47 overlap the card there. In text-only questions the top 30 px of
  the canvas is the header strip.
- Problem: the board only gets the space the card leaves, and the card is tallest exactly when the problem is
  hardest (a picture, or grade 2's bigger buttons). A child cannot write a 3-digit subtraction with borrowing in a
  60 px strip. This is the "does not open well enough to be used" complaint.
- Proposal: replace the floating strip with the full-screen workspace (Bigger proposal B2). Stopgap if B2 is
  later: when the board opens in card mode, collapse the card to its answer row (hide `#qBody`, one-line title),
  give the board `top: hudBottom + 8` to `answersTop − 8`, and delete the CSS max-height.
- Effort: S for the stopgap, L for B2 | Depends on: B2

### WB-02 The set-up is guessed from text and is wrong on multi-step problems
- Type: bug / architecture | Priority: **P0**
- Evidence: scale test above. `whiteboard.js:116-210`.
- Problem: the board shows a computation that does not lead to the answer; for "a + b × c" it shows exactly the
  mistake the question is testing. Children who trust the board get the wrong answer.
- Proposal: (a) stopgap, about an hour: in `parseVerticalMath` keep only the body and title sources (never
  `speak`, never keywords), and accept a set-up only if evaluating it equals the value of the correct choice;
  otherwise show the plain question text. By construction this takes all four failing skills to 0% mismatch.
  (b) real fix: Bigger proposal B1, a `model` on every question; delete `extractBinary`, `extractWordProblem`
  and `classifyQuestion`'s regexes.
- Effort: S (a), M (b, with the curriculum agent) | Depends on: B1

### WB-03 Compare questions are drawn as subtraction; fraction compare as "1 − 1"
- Type: bug | Priority: P1
- Evidence: 300/300 each; examples above.
- Proposal: covered by WB-02 (a). With B1: `kind:"compare"` gets a place-value chart (whole numbers) or two
  fraction bars (fractions), no operator.
- Effort: S | Depends on: WB-02

### WB-04 Guided demos and scaffolding counters inherit the wrong parse
- Type: bug | Priority: P1
- Evidence: "Compare 98 and 99." → hundreds chart chip "99 − 98 = 1"; `math_tools.js:81-108, 820-861`.
- Proposal: classify from `q.model.kind` and `model.steps[].op` (or, until B1, from an explicit `family` on the
  skill spec: `addsub | multdiv | none`). Never start a demo on a question whose model is not a single add,
  subtract, multiply or divide step.
- Effort: S | Depends on: B1 (or a `family` field)

### WB-05 In the in-world games the board hides the answers; in Cocoa it hides the question
- Type: UX | Priority: P1
- Evidence: `world-sled-board.jpg`, `world-fishing-board.jpg`, `world-montage-3.jpg`, `world-cocoa-board.jpg`.
  Board 960x338 placed directly under the banner, over the middle of the scene.
- Problem: the child works the sum, closes the board, then has to find the number again on a gate while the game
  restarts at once (no countdown). In Cocoa the board shows only "2 × 6" while the question in the bubble was
  "2 rows of 6. How many in all?" with a picture.
- Proposal: the workspace (B2) carries the question (title + picture) and the answer choices as buttons. Choosing
  an answer there closes it and tells the game which choice was picked through one new call,
  `ctx.onWorkspacePick(fn(index))`; each game then plays its normal outcome (sled and skating steer to that gate
  for the child, fishing hooks that fish, delivery picks that lane, cocoa serves that mug). Until a game adopts the
  call, the workspace shows "You picked 890. Close to go get it!" and the game rings that gate on resume. Always
  give a 3-2-1 resume and re-read the question.
- Effort: M (core) + S per game | Depends on: B2

### WB-06 Cocoa: three defects around the question bubble
- Type: bug | Priority: P1
- Evidence: `world-cocoa-q.jpg`; `cocoa.js:868-870, 1057-1077, 1099`; `ui.js:87`.
- Problem: (1) the tutorial banner "Tap the bowl, then Serve!" (3.2 s, on count-the-marshmallows orders among
  the first three) sits on top of the bubble's first lines. (2) Because a world question is active, that banner also gets a "Board" button, so two are on
  screen. (3) The helper-chart buttons in the bubble call `SD.MathTools.toggleTool`, which does not exist (the
  method is `toggle(kind)`), and look up `hundredsChart` / `multTable` while `toolsForQuestion` returns
  `hundreds` / `mult`; by the code they render as "🧮 hundreds" and do nothing (not seen live: needs a forced chart).
- Proposal: (1) show the tutorial line inside the bubble (the `co-mode` row) instead of the banner. (2) `UI.banner`
  shows the Board button only when the caller passes `{question:true}`; question banners in sled, skating, fishing
  and delivery pass it. (3) call `SD.MathTools.toggle(id)` and use the ids `hundreds` and `mult`.
- Effort: S

### WB-07 No workspace for grade 1 or for ELA
- Type: UX | Priority: P1
- Evidence: `whiteboard.js:969-973`; tour run: board button "no" for every grade 1 and ELA card.
- Problem: grade 1 is where counters, ten frames and number lines matter most; ELA has no way to mark a passage or
  cross out a choice.
- Proposal: the workspace opens for every question. Grade 1 defaults to manipulatives (counters, ten frames,
  number line to 20), not ink. ELA tools are listed in B2.
- Effort: with B2

### WB-08 Drawing is the only input, and it is weak on a trackpad, with touch and with a stylus
- Type: UX | Priority: **P0** for trackpad, P1 for the rest
- Evidence: `whiteboard.js:775-844`.
  - Trackpad: a stroke needs press-and-hold while dragging, the hardest gesture on a Chromebook trackpad. There is
    no click-to-start / click-to-stop mode and no typing.
  - Mouse and trackpad jitter: points closer than 1.5 px are dropped and the line is drawn with midpoint quadratic
    curves, but there is no stabiliser, so a shaky drag stays shaky. `getCoalescedEvents()` is not used, so fast
    strokes are polygonal on slow machines.
  - Stylus: `e.pressure` and `e.pointerType` are ignored (fixed 4.2 px line).
  - Palm: any new `pointerdown` replaces `activePtrId`, so a resting palm ends the pen stroke and starts drawing
    (read from code; not driven with real multi-touch: unverified live).
  - Pointer capture is used and `touch-action:none` is set, so the page does not scroll while drawing. Good.
  - Every `pointermove` recomposites three full canvases (`composite()`); fine at 922x210, too slow for a
    full-screen board on a Celeron.
- Proposal: in B2: typed text and the place-value grid as the main route (no drawing needed); "click to draw"
  sticky pen; stabiliser (follow the pointer with a 0.35-0.5 lerp for mouse, off for pen); coalesced events;
  pressure width for pens (1x to 1.8x); palm rejection (while a pen has been seen in the last 2 s ignore touch for
  ink, and always ignore contacts wider than 30 px); stacked DOM canvases so only the ink layer repaints.
- Effort: M inside B2

### WB-09 Whiteboard controls are below touch size
- Type: UX | Priority: P2
- Evidence: measured: colour swatches 32x32, Eraser/Undo/Clear 34 px high, close X 36x36, Done 76x34
  (`access.css:778-810`). Times-table cells 32x21, hundreds-chart similar.
- Proposal: 48 px minimum for every control, 56 px in the workspace tool rail; chart cells at least 40x36.
- Effort: S

### WB-10 Missing basics: redo, undoable clear, highlighter, shapes, line widths
- Type: UX | Priority: P2
- Evidence: `whiteboard.js:1325-1338`. Clear empties the stroke list and cannot be undone. Three colours, one width.
- Proposal: command stack with undo/redo (50 deep) covering strokes, text, grid edits and stamps; Clear is one
  undoable command; highlighter; line, arrow, rectangle, circle, jump arc; three widths.
- Effort: with B2

### WB-11 The guided multiplication/division demo is unreadable on the card and gives the answer away
- Type: bug | Priority: P1
- Evidence: `guide-m4_mult-auto.jpg`: on "What is 570 × 3?" the board wrote 210, 1500 and the total **1710**
  while the four answer buttons (one of them 1,710) were still live; a tap then counts as first-try correct.
  `anim-card-strip.jpg`: the demo is drawn in a 90 px canvas with digits about 9 px high and the last row cut off
  (34 × 27: the 918 total is not visible; 3058 × 7: 21406 is half cut). The header says "Math Whiteboard · Game
  Paused" and the button "Done & Resume" even on the card, because `onQuestionShow` runs before the card gets
  its `open` class (`questions.js:332-333` vs `476`).
- Problem: the demo turns a missed skill into a free right answer and pollutes the data the dashboard will show.
- Proposal: a demo never runs on the live question. After a wrong answer (or from the hint ladder's last step)
  show the worked steps for that question as the explanation, from `model.steps`, in the full-size workspace;
  then give a fresh question of the same skill. Mark any answer given after a demo `supports.guidedDemo:true`.
- Effort: M | Depends on: B1, B2

### WB-12 Helper charts are hidden from most children and limited to two
- Type: UX / content | Priority: P2
- Evidence: `math_tools.js:447-456`: a chart button appears only with the accessibility flag on, or after 5
  misses. Only hundreds chart and times table exist.
- Proposal: tools become part of the workspace palette, recommended per question by `model.tools`, with a
  per-class and per-student teacher switch for each tool (times table off for a fluency check, on for a child with
  an accommodation). Add the manipulatives listed in B2.
- Effort: L (the set), S each

### WB-13 Text-only questions get a 2-line header with no picture
- Type: UX | Priority: P2
- Evidence: `whiteboard.js:427-463`; `card-studio-g3-board-ink.jpg` ("What is the area in square units?" with no
  rectangle). 37.7-57.1% of questions per grade are text only.
- Proposal: the workspace always shows the real question (title and body picture). The header strip goes away.
- Effort: with B2

### WB-14 Work is lost on reload and not rescaled when the board changes size
- Type: bug | Priority: P2
- Evidence: strokes are an in-memory array in CSS pixels (`whiteboard.js:22, 603-644`); `resizeCanvases` redraws
  them at the same coordinates. Close and reopen keeps them (verified, `card-studio-g3-board-reopen.jpg`).
- Proposal: store work in workspace units (0-1000 on the long side), keyed by question id, mirrored to
  `sessionStorage` on change; cleared when the question is answered.
- Effort: S inside B2

### WB-15 Timing is counted three different ways across games
- Type: bug (data) | Priority: P2
- Evidence: sled measures game time, which stops while the board is open (`sled.js:1205`); fishing uses
  `Date.now()` (`fishing.js:831`) and cocoa `performance.now()` (`cocoa.js:1101-1114`), which keep running;
  bakery's test hook records a fixed 420 ms. Banner timers are real time: Cocoa's tutorial banner disappeared
  while the board was open and the game was paused.
- Proposal: one clock in `ctx.Q`: `q.clock = {shownAt, activeMs, workspaceMs}` kept by the core; games call
  `ctx.Q.record(q, choiceIndex)` and never compute ms. Banner and toast timers pause with `E.paused`.
- Effort: S

### WB-16 Dead and duplicated board code
- Type: architecture | Priority: P3
- Evidence: `ensureFallbackStyles` and the "build toolbar if missing" branch (`whiteboard.js:40-58, 711-731`)
  never run with the shipped HTML; selectors cover three naming schemes (`data-mb-tool`, `data-tool`, ids); CSS
  for `.mb-docked` / `.mb-world` / `.mb-dot` / `.mb-btn` is unused; JS sets a height that CSS then overrides.
- Proposal: do not refactor; replace with the workspace module and delete.
- Effort: with B2

### WB-17 Escape closes the board but there is no keyboard way to work in it
- Type: UX (access) | Priority: P2
- Evidence: `whiteboard.js:850-852`; canvas has no keyboard path. Focus is not moved into or out of the board.
- Proposal: typed grid and text boxes are fully keyboard driven (B2); focus goes to the first tool on open and
  back to the Board button on close.
- Effort: with B2

### QUX-01 One wrong tap ends the question everywhere; there is no second try
- Type: UX / learning design | Priority: P1
- Evidence: `Q.round` supports `retry:true` (`questions.js:445-451`) but no game passes it (grep: only
  `retry: false` or nothing). A wrong tap reveals the answer and shows "Next".
- Problem: the child never gets to fix a slip, and the explanation arrives after the chance to use it is gone.
- Proposal: two-attempt model on the card and in the workspace: wrong tap 1 → that choice greys out, feedback for
  that specific mistake (QUX-03), hint ladder opens, try again; wrong tap 2 → reveal + worked steps. Only the
  first try counts for mastery and coins scale (full / half / none). Keep single-try for snowball's timed break
  if the multiplayer design needs it. In-world games keep one physical try (you cannot un-sled a gate) but get
  the same feedback text.
- Effort: M

### QUX-02 No hints; help arrives only after 5 misses
- Type: UX | Priority: P1
- Evidence: no hint control on `#qCard`; `math_tools.js:742, 768`.
- Proposal: a "Hint" button on the card and workspace with up to three steps from `model.hints`: (1) what the
  question asks and where to start, (2) set up the recommended tool, (3) the first step worked. Each press is
  logged (`hintsUsed`, `hintLevelMax`). Hints never state the answer before an attempt.
- Effort: M | Depends on: B1

### QUX-03 The explanation does not respond to the answer the child chose
- Type: content | Priority: P1
- Evidence: one `explain` string per question. Generators already build distractors from named mistakes
  (`noCarry`, `absCols`, reversed digits, `(a + b) × c` for `a + b × c`) and then discard the reason.
  Example seen: "What is 948 − 915?" → "Subtract the ones, then the tens, then the hundreds. Trade from the next
  place when the top digit is too small: 948 − 915 = 33." (no trade is needed in that problem).
- Proposal: `answers[i].why` (a short tag) and `answers[i].feedback` ("You added 7 + 12 first. Divide before you
  add."). Fall back to `explain`. The tag goes into the answer event so teachers see the misconception, not just
  a miss. Weak explains to rewrite: `m3_addsub`, `m4_addsub` (procedure recited, no worked columns), `e1_sight`
  ("Look at every letter."), `e5_tone`, `e4_figurative`.
- Effort: M (with the curriculum agent)

### QUX-04 An answer saves almost nothing a teacher needs
- Type: architecture / new feature | Priority: **P0 for C2**
- Evidence: `save.js:644-652`. Not saved: which choice, attempts, the question itself, the game, time of day,
  hints, read-aloud use, whiteboard use, tools, device. Daily totals cannot be split by game or session.
  The refresher's practice answer is not recorded at all (stats unchanged after answering; measured).
- Proposal: Bigger proposal B3 (answer-event record and outbox).
- Effort: M client, plus server work | Depends on: C1/C2 backend

### QUX-05 Guess-spam and accidental taps are accepted
- Type: bug | Priority: P1
- Evidence: a click on the first choice in the same tick the card opened was accepted ("Yes!") and stored as
  `[1,1,1]` (1 ms) (`scratchpad/07/s_misc.json`). No minimum display time, no rapid-guess flag.
- Proposal: answers enable 600 ms after the card is fully open (longer when read-aloud is forced: after the stem
  is read). Flag `rapidGuess` when time to first tap < max(800 ms, 120 ms × words in the question). Three rapid
  wrong guesses in a row → answers lock 2 s, the question is read again, "Take your time". Rapid guesses are
  excluded from mastery and shown to the teacher as their own count. No coins for a rapid-guess correct answer.
- Effort: S

### QUX-06 Answer position: even overall, fixed for compare questions
- Type: balance | Priority: P2
- Evidence: correct position over 16,200 math questions: 3-choice 34.8 / 30.1 / 35.1%, 4-choice 24.6 / 25.5 /
  24.9 / 25.1%. The 3-choice dip is two skills with a fixed "<, =, >" order: `m1_compare` 177/55/168 of 400,
  `m4_fracCompare` 169/60/171. "=" is right 12-15% of the time. `e1_vowels` 130/171/99 (grade 1) and 152/158/90
  (grade 2) also leans. All other skills are flat (Fisher-Yates in `U.shuffle`).
- Proposal: keeping "<, =, >" in order is right for reading; raise the share of equal pairs to about 25-30% so
  "=" is not a throwaway. Check `e1_vowels` (2-choice items inflate position 1 and 2). In-world games re-shuffle
  only when they trim to 4 choices, so the same bias carries to gates.
- Effort: S (curriculum agent)

### QUX-07 Keyboard: focus stays on the page body, 10 tab stops before the first answer, no number keys
- Type: UX (access) | Priority: P2
- Evidence: after the card opens `document.activeElement` is BODY; the first answer is focusable element 11 of
  28. No key handler for 1-4 or A-D (`questions.js` has key handlers only for blind and switch modes).
- Proposal: move focus to the title (tabindex −1) on open; keys 1-4 and A-D focus that answer, Enter or a
  second press confirms; W opens the workspace, H the hint, R reads again. Show the letter badges for everyone
  (today only in colour-blind and blind modes).
- Effort: S

### QUX-08 In-world wrong-answer feedback differs by game
- Type: UX | Priority: P2
- Evidence: sled shows the full `explain` as a banner for up to 12 s while the sled keeps moving
  (`sled.js:1241-1243`); skating shows it and makes the child skate through the right gate (good,
  `skating.js:1043-1050`); fishing shows only `The answer is ${rt}.` with no reason (`fishing.js:899-900`); cocoa puts it in the
  bubble ("Hmm, I ordered 12." + explain); delivery not checked.
- Proposal: one shared "after a miss" panel from the core (answer, one-line reason for the chosen mistake, a
  "Show me" button that opens the worked steps in the workspace), with game time paused while it is up.
- Effort: M

### QUX-09 The refresher lesson triggers rarely, cannot be skipped, and its practice is not counted
- Type: UX / learning design | Priority: P1
- Evidence: `remediation.js:9, 161-193, 279-469`; `remed-m3_mult-1.jpg`, `-3.jpg`; measured: card 884x664,
  about 90 words at 18-21 px, lesson area scrolls (485 of 421 visible, then 705 of 491 once the practice question
  is added, so the answer buttons start below the fold), Escape does nothing, the only way out is "Try One Quick
  Problem" then "Back to Neighborhood".
  - Trigger: 5 first-try misses **in a row on the same skill**; any right answer resets it. With 9-15 math
    skills per grade in rotation (plus the ELA ones) that is 5 full passes of the bag. A child who misses a skill
    60% of the time has about an 8% chance of five straight misses in any run of five, so most struggling
    children wait a long time for it. Only one lesson can be pending; a second one overwrites it.
  - The lesson is not read aloud on open (only a one-line intro clip); a grade 1-2 non-reader faces 90 words.
  - A wrong practice answer shows the explanation and ends; no second question. Right or wrong, the result is
    not passed to `Q.record` and the pending flag is cleared either way.
  - The worked example is always the same fixed problem per skill, not the one the child missed.
  - `settings.teacherWebhookUrl` posts the student's name to any https URL the device was given
    (`remediation.js:49-61`): a privacy risk once accounts exist (flag for the accounts/dashboard design).
- Proposal: trigger on accuracy, not streak: 3 misses in the last 5 tries on a skill (or the "tricky" test
  already in `Q.isTricky`). Offer it right after the game's results screen as "Quick tip?" with "Not now" (comes
  back next time; teacher can make it required). Read it aloud step by step with the step highlighted; one idea
  per screen for grades 1-2 (3 short screens instead of one dense one). Worked example built from the missed
  question's `model`. Two or three practice questions with the workspace available, recorded as
  `flags.practice:true`. Replace the webhook with the server's own alert once C2 exists.
- Effort: M

### QUX-10 At 1366x650 the question card itself has to scroll for picture questions
- Type: UX | Priority: P2
- Evidence: card `max-height:62vh` (`style.css:244`); at 1366x650 a perimeter question measured scroll height 420
  in a 395 px box.
- Proposal: design to 1366x650 as the floor: let the card use up to `100vh − hud − 16`, shrink the picture
  (`max-height:min(30vh,280px)` → `min(24vh,220px)`) before anything scrolls.
- Effort: S

### QUX-11 The speaker button sits inside each answer button
- Type: UX | Priority: P2
- Evidence: `.ans-say` 40x40 at the top-right of a 222x84 answer (`curriculum.css:48`). A miss on the speaker is
  an answer, and wrong answers are final (QUX-01).
- Proposal: put the speaker outside the answer button (a 48 px tab on its left edge or under it), or make
  answering two-step for grade 1 (tap to select and hear, tap "Check" to confirm) as a teacher option.
- Effort: S

### QUX-12 Sizes for grade 1 are good; a few small spots remain
- Type: visual | Priority: P3
- Evidence (1366x768): title 35.5 px in grades 1-2, 30 px in 3-5; number answers 68 px in 301x100 buttons (grades
  1-2), 55 px in 222x84 (grades 3-5), 18 px gaps; passage text 22.3 px / 30 px line; sentence answers 24 px in
  940x57 rows; feedback 26 px. `tour-montage-1.jpg`.
- Proposal: keep. Raise sentence-row height to 64 px, passage line height to 1.5, and give grade 1 passages
  26 px. Cap title length at about 45 characters for grades 1-2 (longest seen: 82 in `e5_evidence`, 56 in
  `e3_irregularpast`).
- Effort: S

### QUX-13 In-world questions drop the picture and show fraction answers as plain text
- Type: UX | Priority: P2
- Evidence: banners show `q.title` only; gates use `a.text` ("3/4"), not `a.html` (`sled.js:1171`,
  `skating.js:1012`). Skills marked `inWorld:false` are kept off gates, so nothing is unanswerable, but 12 of 40
  math skills (clocks, coins, shapes, fraction pictures, area, perimeter, decimals grid, angles, volume) never
  appear in the five in-world games.
- Proposal: banner gets an optional small picture slot (clock, coins, shape at 120 px); gate textures draw stacked
  fractions. Then more skills can be `inWorld`.
- Effort: M

### QUX-14 Read-aloud works; add word tracking and a visible speed control
- Type: UX | Priority: P3
- Evidence: stem and choices are read on open, the card's speaker repeats them, each choice has its own speaker,
  long choices light up while read (`questions.js:478-482`).
- Proposal: highlight the word being spoken where the voice reports boundaries (sentence-level otherwise); a
  turtle/rabbit toggle next to the speaker (today speed is a voice command or a settings page).
- Effort: S-M

### QUX-15 Celebration is one note
- Type: UX | Priority: P3
- Evidence: right: tick badge, "Yes!", 16 confetti bits, kid cheer, auto-advance after 1.1 s. Wrong: cross, "Not
  quite.", explanation, "Next". No streak, no progress toward the round's reward on the card.
- Proposal: show the round's reward filling on the card (studio seconds, snowman picks, snowball bonus time);
  streak flame at 3 and 5; a different, bigger moment for "fixed it on the second try" (effort praise).
- Effort: S

### QUX-16 Time pressure
- Type: balance | Priority: P2
- Evidence: the card has no timer (good). Sled gives lead time 5.75 s (grades 1-2) or 4 s (3-5) plus 4.5 s, then
  gates arrive in about 2 s (`sled.js:332, 1161`). Opening the board pauses everything, so the board is the escape
  hatch, but closing it drops the child straight back into motion.
- Proposal: 3-2-1 on resume; gates held at least 4 s after resume; teacher switch "untimed questions" per class
  and per student (in-world questions wait for the child). Multiplayer snowball (C4) cannot pause for one child:
  make its question break a fixed window per question (suggest 45 s, teacher-set, workspace allowed inside it)
  and say so to the multiplayer design.
- Effort: S-M

### QUX-17 `Q.record` cannot carry what happened
- Type: architecture | Priority: P1
- Evidence: signature `(q, firstTryCorrect, ms)`; each in-world game calls it with its own timing; the chosen
  answer never reaches the core.
- Proposal: `Q.answer(q, choiceIndex, meta)` is the only entry: it computes correctness, timing, flags, builds the
  event (B3), updates local rollups, scaffolds and achievements. `Q.record` stays as a thin shim during migration.
- Effort: S | Depends on: B3

### QUX-18 The lesson (and the HUD) show the child their level
- Type: UX | Priority: P2
- Evidence: the refresher's header pills print the skill name, the standard code and the grade band, for example
  "Multiplication facts 0-10 · IN 3.CA.5 · Grades 3–4" (`remediation.js:308-311`, `remed-m3_mult-1.jpg`). The HUD
  pill reads "Grade 3 · Both" (`ui.js:1957`).
- Problem: requirement C2 says a student never sees what level their questions are. A grade 5 child given grade 2
  ELA would read "Grades 1–2" on the lesson.
- Proposal: students see only the friendly skill name. Standard code and grade band move to the teacher view. The
  HUD pill shows the appearance grade or nothing (decision belongs to the accounts/dashboard plan).
- Effort: S

### QUX-19 Skill choice has no memory beyond "tricky"
- Type: learning design | Priority: P2
- Evidence: `Q.next` draws from a shuffled bag of every enabled skill at the grade; a skill under 75% over the last
  14 days is in the bag twice (`questions.js:105-110, 160-192`). No mastery state, no spacing, no step down to an
  easier form after a miss, no step up after a run of fast right answers.
- Proposal: belongs mainly to the curriculum audit; from the answering side the event record (B3) and
  `model.steps` length give what a mastery model needs (first-try accuracy, time, hints, steps). After a miss,
  serve the same skill once more within the next 3 questions (a near-immediate second chance teaches more than a
  retry on the same item).
- Effort: M | Depends on: B3

## Bigger proposals

### B1 Structured solution model: generators say how the problem is solved; the board only draws

Each `make(grade)` returns one more field, `model`. The board, hints, explanations, scaffolding classification,
teacher replay and the answer event all read it. Nothing parses text again.

```ts
interface SolutionModel {
  v: 1;
  kind: "arith" | "compare" | "placevalue" | "fraction" | "measure" | "time" | "money" | "geometry" | "pattern" | "ela";
  expr?: Expr;            // the whole problem as a tree; evaluates to `answer`
  steps: Step[];          // 1..n in solving order; the last step's result equals `answer`
  answer: Value;          // must equal the choice marked correct
  tools: Tool[];          // recommended workspace tools, best first; [] = plain scratch
  setup?: { tool: Tool; args: object };   // what to pre-place; never contains a result
  hints?: string[];       // up to 3, escalating; plain text (read aloud through the existing sayify)
  units?: string;         // "inches", "square units", "¢"
}
type Value = { n: number } | { frac: [number, number] } | { q: number; r: number }
           | { time: [number, number] } | { cents: number } | { text: string };
type Operand = number | { frac: [number, number] } | { ref: number };      // ref = result of step id
type Expr = Operand | { op: Op; a: Expr; b: Expr; paren?: true };
type Op = "+" | "−" | "×" | "÷";
interface Step {
  id: number;                                  // 1-based
  op: Op | "compare" | "round" | "convert" | "count" | "read" | "equiv";
  a: Operand; b?: Operand;
  result: Value;                               // hidden from the child until hint 3 or the explanation
  layout: "columns" | "longdiv" | "area" | "numberline" | "fractionbars" | "inline" | "none";
  say: string;                                 // "Divide first: 12 ÷ 3 = 4."
  why?: string;                                // rule tag: "mult-before-add", "parentheses-first", "regroup"
}
type Tool = "columns" | "longdiv" | "areaModel" | "array" | "numberLine" | "hundredsChart" | "timesTable"
          | "base10" | "tenFrame" | "counters" | "fractionBars" | "fractionCircles" | "clock" | "coins"
          | "ruler" | "protractor";
// and on each wrong choice:
interface Answer { text: string; value?: number; correct?: boolean; html?: string; say?: string;
                   why?: string;        // misconception tag: "left-to-right", "no-regroup", "added-denominators"
                   feedback?: string; } // one sentence for this mistake
```

Rules (enforced by a test that runs every generator 500 times per grade, in the page and in CI):
1. Evaluating `steps` in order gives `answer`; `answer` equals the correct choice; `expr`, when present, evaluates
   to the same value.
2. Every literal operand appears in the question's text or picture; anything else is a `ref`.
3. `setup` and the first screen of the workspace never show a `result`.
4. A question may omit `model` (ELA, pictures to read): the workspace then opens as plain scratch with the question
   shown. It never guesses.

Examples.

"What is 7 + 12 ÷ 3?" (`m5_order`, form 5)
```js
model: { v: 1, kind: "arith",
  expr: { op: "+", a: 7, b: { op: "÷", a: 12, b: 3 } },
  steps: [ { id: 1, op: "÷", a: 12, b: 3, result: { n: 4 }, layout: "inline", say: "Divide first: 12 ÷ 3 = 4.", why: "div-before-add" },
           { id: 2, op: "+", a: 7, b: { ref: 1 }, result: { n: 11 }, layout: "inline", say: "Then 7 + 4 = 11." } ],
  answer: { n: 11 }, tools: [],
  hints: ["Which part comes first: the + or the ÷?", "Divide first: 12 ÷ 3.", "12 ÷ 3 = 4. Now add 7."] },
answers: [ { text: "11", value: 11, correct: true },
           { text: "19", value: 19, why: "ignored-division", feedback: "That is 7 + 12. The ÷ 3 still has to happen, and it goes first." }, ... ]
```
"What is 948 − 915?" (`m3_addsub`)
```js
model: { v: 1, kind: "arith", expr: { op: "−", a: 948, b: 915 },
  steps: [ { id: 1, op: "−", a: 948, b: 915, result: { n: 33 }, layout: "columns", say: "8 − 5 = 3 ones, 4 − 1 = 3 tens, 9 − 9 = 0 hundreds." } ],
  answer: { n: 33 }, tools: ["columns", "base10", "numberLine"],
  setup: { tool: "columns", args: { rows: [948, 915], op: "−", borrowRow: true } } }
```
"Compare 669 and 810." (`m1_compare`)
```js
model: { v: 1, kind: "compare",
  steps: [ { id: 1, op: "compare", a: 669, b: 810, result: { text: "<" }, layout: "none", say: "6 hundreds is less than 8 hundreds." } ],
  answer: { text: "<" }, tools: ["base10", "numberLine"],
  setup: { tool: "placeValueChart", args: { numbers: [669, 810] } } }
```
"What is the perimeter in feet?" (7 ft by 4 ft rectangle)
```js
model: { v: 1, kind: "measure", units: "feet",
  steps: [ { id: 1, op: "+", a: 7, b: 4, result: { n: 11 }, layout: "inline", say: "One long side and one short side: 7 + 4 = 11." },
           { id: 2, op: "×", a: { ref: 1 }, b: 2, result: { n: 22 }, layout: "inline", say: "There are two of each: 11 × 2 = 22." } ],
  answer: { n: 22 }, tools: ["ruler"] }
```
A future two-step word problem ("Mia has 3 bags of 6 cookies and eats 4. How many are left?") is the same shape:
step 1 `×` (3, 6) → 18, step 2 `−` (ref 1, 4) → 14.

How the workspace uses it: the full expression sits under the question; below it a row of step chips
"① 12 ÷ 3 = ▢   ② 7 + ▢ = ▢" **only after hint 2** (before that the child plans the steps alone); the tool in
`setup` is placed for step 1; typing in a ▢ never marks it right or wrong before the answer is chosen.

Roll-out: (1) stopgap WB-02 (a) now. (2) Helpers in `math.js` (`M.one(a, op, b, layout)`, `M.chain(...)`,
`M.compare(a, b)`) and models for the 22 skills that are plain arithmetic; `explain` strings are generated from
`steps[].say` so they can never disagree with the board. (3) The remaining 18 (time, money, shapes, fractions on
pictures) get `kind` + `tools` + `setup` and usually no steps. (4) Delete the parser.
Effort: M for the contract, test and 22 skills; M for the rest. Owner: curriculum agent with this area.

### B2 The workspace: a full-screen place to work with the question and the answers on it

One component, `SD.Workspace`, replaces `#mathBoard` and `#mathToolsDock`. It opens from the card ("Work it out"),
from in-world banners, and from the lesson practice. It is a modal over a paused, dimmed game.

**Landscape, 1366x768 (must also fit 1366x650; sizes in px, rows flex):**
```
┌────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│ [✕ Back] (2/5)  What is the perimeter in feet?                      [🔊 Read] [🐢] [💡 Hint] [? Help] │ header 64 (title 30-36 px, 2 lines → 96)
├────────┬──────────────────────────────────────────────────────────────────────────┬──────────────────┤
│ TOOLS  │ WORK AREA                                                                │ QUESTION PICTURE │
│ 72 wide│ 1,010 x 570 at 768 high · 1,010 x 468 at 650 high                        │ 260 wide         │
│ ✏ Pen  │                                                                          │ (figure, passage │
│ 🖍 Mark │   ┌──────────────┐                                                       │  or number line; │
│ ⌨ Type │   │   7   4      │   typed place-value grid, text boxes, ink, stamps     │  tap to enlarge; │
│ ▦ Grid │   │ + 7   4      │                                                       │  hidden when the │
│ ╱ Line │   │ ─────────    │                                                       │  question has no │
│ ◯ Shape│   │   ▢   ▢      │                                                       │  picture, work   │
│ 🧮 Kit ▸│   └──────────────┘                                                       │  area grows to   │
│ ⌫ Erase│                                                                          │  1,270)          │
│ ↶  ↷   │                                                                          │                  │
│ 🗑 Clear│                                                                          │ [number pad when │
│ 56x56  │                                                                          │  typing by touch]│
├────────┴──────────────────────────────────────────────────────────────────────────┴──────────────────┤
│  Your answer:   [ A  22 ]   [ B  11 ]   [ C  28 ]   [ D  18 ]                      ≥ 220 x 72 each     │ answer bar 112 (96 at 650)
└────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```
Today's writing area is 922 x 90 (the usual card case) or 922 x 210 (in-world). This is 1,010 x 570: 6.9 times
the first and 3 times the second.

**Tablet portrait, 768x1024:**
```
┌──────────────────────────────────────────────┐
│ [✕]  (2/5)                  [🔊] [🐢] [💡]   │ 56
│ What is the perimeter in feet?               │ title, up to 3 lines (≤ 120)
│ [picture, ≤ 200 high, tap to fold away]      │
├──────────────────────────────────────────────┤
│ ✏  🖍  ⌨  ▦  ╱  ◯  🧮  ⌫  ↶  ↷  🗑  (56 px, scrolls sideways) │ 64
├──────────────────────────────────────────────┤
│ WORK AREA 744 x ~440 (grows to ~640 with the picture folded) │
├──────────────────────────────────────────────┤
│ [ A  22 ]  [ B  11 ]                         │ answers 2 x 2, rows 84 → 184
│ [ C  28 ]  [ D  18 ]                         │
└──────────────────────────────────────────────┘
number pad: slides up over the answer rows while a box is being typed in (4 rows x 60 = 240), "Done" brings the answers back
```

**Elements**
- **Question, always visible:** title, the body picture, and the speaker. Long ELA passages go in the left 55%
  with the work/notes column on the right.
- **Answers on the workspace:** the same choices as the card, with letter badges. First tap selects (button
  lifts, "Check ✓" appears beside it), second tap or Check confirms; a teacher setting can make it one tap for
  older grades. A right-click or long-press crosses a choice out ("not this one"); crossed choices still work.
- **Type tool (default tool on a device with no touch):** click anywhere to place a text box and type. `*` types
  ×, `/` types ÷, `-` types −. Boxes snap to an 8 px grid and to each other's baselines. 28 px text, 44 px high.
- **Place-value grid (the main answer to "hard with a touchpad"):** a table of cells 48 x 56 (44 x 52 portrait).
  Pre-built from `model.setup` (operands locked in the right columns, column heads Th H T O and a decimal point
  column when needed), or added blank from the Grid button (pick + − × ÷ and digits). Rows: small carry/borrow row
  (32 px cells, red), operand rows, rule, answer row, more rows for partial products; a long-division template
  (divisor, bracket, quotient row, work rows). Typing a digit fills the focused cell and moves **left** in
  +, −, × answer rows and **right** in a quotient row, as on paper. Arrow keys move. Backspace clears and steps
  back. `C` or ↑ jumps to the carry box over the next column. `/` on an operand digit strikes it and opens a small
  box above it for the regrouped value. Nothing is checked or auto-corrected while the child works.
- **Number pad (touch):** 0-9, + − × ÷ = . , backspace, arrows, "carry". Keys 64 x 56. Shown when a box or cell
  is focused by touch or pen; the device's own keyboard is suppressed (`inputmode="none"`) so it does not cover
  half the screen.
- **Pen:** 3 widths, 6 colours with names, pressure for styluses, stabiliser for mouse, **"click to draw"** mode
  (one click puts the pen down, moving draws, the next click lifts; switched on by default when the first
  pointer seen is a mouse on ChromeOS), hold still 400 ms at the end of a stroke to straighten it.
- **Highlighter:** wide, see-through, drawn under ink; on text it snaps to whole words.
- **Eraser:** tap a stroke or object to remove it whole (default, easy on a trackpad), or rub mode.
- **Undo / redo / clear:** every action; Clear asks once and can be undone.
- **Line and shapes:** line (snaps to 15°), arrow, rectangle, circle, jump arc.
- **Kit (stamps and manipulatives; objects that drag, snap and count, not pictures):**
  counters in two colours; ten frame and double ten frame (counters snap in); base-ten blocks (unit, rod, flat,
  cube; drop 10 units together to make a rod, double-tap a rod to break it: this is regrouping made visible);
  number line (start, end and step from the model; drag out hops that label themselves "+10", "+3" and show
  where they land); fraction strips (1 to 1/12, snap along a one-whole track, tap to shade) and circles; array /
  area model (drag the corner to resize, label follows "4 × 6", drag a split line for 20 + 3); hundreds chart and
  times table (the two that exist); clock with geared hands; coins and bills; ruler (inch / cm, drag and
  rotate); protractor. The kit lists the model's recommended tools first, the rest under "More", and hides what
  the teacher switched off.
- **Hint:** the ladder from QUX-02.
- **Read aloud:** question, then choices; tap any text object to hear it; hint and step text is spoken.
- **Per-question persistence:** work is stored against the question id in memory and `sessionStorage`; closing and
  reopening, switching between card and workspace, or a reload brings it back; it is cleared once the question is
  answered (after being attached to the answer event if saving is on).

**Timed and real-time games**
- Opening pauses game time, banner timers, ride audio and speech queues; the scene dims behind the workspace.
- No time limit inside. On close: "3, 2, 1" (1.5 s), the question is read again, and moving answers are held at
  least 4 s.
- An answer chosen in the workspace is the answer (WB-05), so the child never has to carry a number in their head
  across the resume.
- Three clocks are recorded: total, active (excluding pauses), and time inside the workspace.

**Keyboard and switch access**
- Tab order: header, tools, work-area objects (in reading order), answers. Shortcuts: P pen, M marker, T type,
  G grid, L line, K kit, E eraser, Ctrl+Z / Ctrl+Y, 1-4 or A-D pick an answer (Enter confirms), R read, H hint,
  Esc back. Arrow keys nudge the focused object 8 px (1 px with Shift).
- Everything a pen can do has a typed or placed equivalent (grid, text, stamps), so a keyboard-only or
  switch-scanning child can show full work. Switch scanning (`SD.Access.startScan`) gets the tool rail and the
  answers as scan groups.
- Screen reader: each object has a label ("text: 24", "base-ten rod", "grid: tens column, answer row, empty");
  a live region announces moves. Large-print settings scale cells to 60 and 72 px. Reduced motion and the
  dyslexia font carry over.

**ELA workspace** (same shell; the kit changes)
- Passage on the left in large type (24-26 px, line height 1.5); tap a sentence to hear it, a word to hear the
  word.
- Highlighters with meaning: yellow "important", green "proof for my answer", pink "a word I don't know".
- Cross out choices; "try it" for fill-in items: drag a choice into the blank and hear the whole sentence read
  with it before confirming.
- Notes: sticky notes (typed, 80 characters) or ink in the margin.
- Word-parts tiles for affix, root, compound, syllable and contraction skills: the word splits into tiles
  (un | happy | ness), drag a divider to split it yourself, meaning chips snap under each part; sound boxes for
  grade 1 phonics (one box per sound, letter tiles).
- Sentence building for grammar, tense, agreement, conjunctions and commas: word tiles on a strip, tap between
  words to place a comma, reorder by drag.
- Labels for comprehension: mark a sentence "main idea" / "detail", "cause" / "effect".
- ELA `model`: `{ kind:"ela", passage:{ sentences:[...] }, target:{ word, parts:[{ t:"un", role:"prefix", meaning:"not" }] }, evidence:[sentenceIndex], tools:[...] }`.

**Build notes**
- DOM/SVG objects over one ink `<canvas>`; only the ink layer repaints while drawing; `getCoalescedEvents`;
  `desynchronized:true` context where supported. No library needed (about 1,500-2,000 lines to replace 2,234).
- Data: `{ v:1, w, h, items:[ {t:"s", c, w, p:"x,y dx,dy ..."} | {t:"x", x, y, s} | {t:"g", ...cells} | {t:"m", kind, x, y, n} ] }`,
  coordinates in 0.5 px integers, strokes simplified (Douglas-Peucker, 0.6 px) on pen-up.
- Order of work: shell + question + answers + type tool + grid (this alone answers A6 and A8) → pen upgrades →
  number line, base-ten, counters, fraction strips → the rest of the kit → ELA tools.
- Effort: L (shell, answers, type, grid, pen: about 2 days of agent work), then S-M per manipulative.
- Alternative considered: keep the floating board and enlarge it. Rejected: it cannot show the answers without
  covering the card, and in-world it would still hide the scene's answers.

### B3 The answer event: what the client records and sends

One event per question shown, built by `Q.answer()`. Stored in a local outbox and posted in batches.

```json
{
  "v": 1,
  "eventId": "c0a8…-uuid",
  "sessionId": "uuid of this game play",
  "ts": "2026-12-22T15:04:05.123Z",
  "day": "2026-12-22",
  "context": { "game": "sled", "mode": "inWorld", "round": 3, "input": "touch", "viewport": [1366, 650], "build": "99478a9" },
  "q": { "skill": "m5_order", "standard": "IN 5.CA.11", "subject": "math", "grade": 5,
         "template": "m5_order.f5", "seed": 1934772113, "text": "What is 7 + 12 ÷ 3?",
         "choices": ["11", "19", "16", "12"], "correctIndex": 0, "steps": 2 },
  "attempts": [ { "choice": 1, "correct": false, "ms": 8400, "why": "ignored-division" },
                { "choice": 0, "correct": true, "ms": 15200 } ],
  "firstTryCorrect": false,
  "finalCorrect": true,
  "revealed": false,
  "ms": { "toFirst": 8400, "total": 15200, "active": 15200, "workspace": 6100 },
  "supports": { "readAloudAuto": true, "readAloudReplays": 1, "hintsUsed": 1, "hintLevelMax": 1,
                "workspaceOpened": true, "workspaceObjects": 7, "toolsUsed": ["columns"],
                "crossedOut": [2], "scaffoldForced": [], "guidedDemo": false, "access": ["dyslexia"] },
  "flags": { "rapidGuess": false, "timedOut": false, "skipped": false, "practice": false, "afterLesson": false },
  "work": null
}
```
- The student, class and role come from the signed-in session on the server, never from the client body.
- `q.grade` is the question's grade (the hidden per-subject level in C2), not the appearance grade.
- `q.seed` + `q.template` let the server or dashboard rebuild the exact question; needs generators to take a
  seeded random (today they call `Math.random`). `text` and `choices` are kept anyway so reports do not depend on
  generator versions.
- `mode`: `card | inWorld | workspace | lesson`. `input`: `mouse | touch | pen | keyboard | switch | voice`.
- What the dashboard gets from it: per student, per skill, per day right / wrong on first try, attempts, time,
  hints used, whiteboard used, the misconception tags behind the misses, rapid-guess counts, and which games the
  practice happened in.
- Transport: outbox in IndexedDB (fallback `localStorage`), POST `/api/events` in batches of up to 50 every 20 s,
  at game end and on `visibilitychange` (`sendBeacon`); the server ignores an `eventId` it already has; keep at
  most 1,000 queued (about 1 MB) for flaky Wi-Fi; local daily rollups stay for the offline UI.
- Size: about 700-900 bytes per event as JSON, about 300 gzipped. 30 students x 60 questions a day is about
  1.5 MB raw per class per day before compression.
- Suggested table: `answer_events(id, student_id, class_id, session_id, ts, day, skill, standard, subject,
  q_grade, game, mode, first_try, final_correct, attempts, ms_first, ms_total, hints, workspace, rapid_guess,
  payload JSON)` with indexes on `(class_id, day)`, `(student_id, skill, day)`; a nightly rollup table per
  student-skill-day keeps the dashboard fast.

### B4 Saving the whiteboard work for teachers: worth doing, in a limited form

- Size, estimated from the stroke format (not measured on real children's work): a 1-second stroke is about 60
  points, 12-20 after simplifying, 60-100 bytes delta-encoded. A worked problem of 20-40 strokes is 2-4 KB of
  JSON, about 1-1.5 KB deflated (`CompressionStream` is in Chrome). Typed grid or text work is 100-300 bytes. If a
  third of a class's 60 daily questions used the workspace: 30 x 20 x 1.5 KB ≈ 0.9 MB per class per day. Per-stroke
  timestamps for animated replay add about 10%.
- Value: a teacher sees how the child got a wrong answer (no regrouping, misaligned columns, counted on fingers),
  which the right/wrong number cannot show. Typed-grid work is the most useful and the smallest.
- Privacy: it is student work tied to an account, so it is an education record. Free ink and free text can contain
  anything a child writes (a name, a message). Keep it teacher-only and class-scoped, never shown to other
  students, deleted with the account, kept 30-60 days then dropped (the event row stays). In math, limit typed
  characters to digits, operators and units, which also stops the workspace becoming a chat channel in
  multiplayer. Let a district or teacher turn saving off.
- Recommendation: yes, in three steps. (1) From day one record only `workspaceOpened`, object count and tools
  used. (2) Save the vector for math questions where the workspace was used and has at least 3 objects, capped at
  6 KB (drop ink past the cap, keep typed work), shown on the dashboard as a still image rendered from the vector.
  (3) Animated replay later if teachers ask. Do not save pixels.

## Things that are good and should be kept

- The question card's look and sizes: large type, big answer buttons with 18 px gaps, grade 1-2 variant, picture
  bodies, the fill-in box that completes when answered.
- Read-aloud: auto-read stem and choices, per-choice speakers, per-choice highlight for long choices, spelling
  items that do not read the choices, the blind/voice/switch paths in `Q.round`.
- Right/wrong language that does not rely on colour (tick/cross badges, "Yes!" / "Not quite.").
- The board pauses in-world games correctly and restores the previous pause state (verified in 5 games).
- Ink survives closing and reopening within a question; pointer capture; `touch-action:none`.
- `explain` text is correct and short for most skills; skating's "go through the right gate" after a miss.
- The lesson library (`standards_lessons.js`): steps + worked example + visual per skill is the right shape and
  close to the solution model; its 24 visual renderers can seed the manipulatives.
- `SD.Vis` pictures, and `V.column`, which already takes structured operands.
- The skill bag with double weight for tricky skills, and no time limit on the card.
- Even answer-position spread outside the compare skills.

## Open questions for Michael

1. In the in-world games, may an answer picked on the workspace count as the answer (the game then plays it out),
   or must the child always steer/fish/deliver it themselves after working it out?
2. Second try: allow one retry with reduced coins on question cards (recommended), or keep one try?
3. Should helper tools (times table, hundreds chart, number line, base-ten blocks) be open to every student by
   default with teacher switches, or stay off until a teacher or the scaffolding turns them on?
4. Save students' whiteboard work for teachers (B4 step 2)? If yes, how long to keep it (suggest 30-60 days)?
5. Multiplayer snowball: fixed time per question in the break (suggest 45 s), or wait for the slowest player?

## What I could not check

- Real hardware: an actual Chromebook trackpad, touch screen, stylus and palm contact. Input findings in WB-08
  come from reading the pointer code and from synthetic mouse drags and touch taps in headless Chrome.
- Snowman's and the blind-mode audio adventure's question cards were not driven end to end (same `ctx.ask` path as
  bakery, snowball and studio, which were).
- Whether game buttons under the board (fishing "Drop line", delivery "Deliver!", cocoa "Serve") misbehave when
  tapped while the board has the game paused: they stay visible and clickable; not exercised.
- Delivery's wrong-answer feedback text.
- Firefox, and browser zoom levels other than 100%.
- Stroke-size estimates in B4 are calculations, not measurements of children's work.
- The correctness and standards coverage of the question bank itself (another agent's area); distractor oddities
  seen in passing, such as "664" offered for 83 × 53 beside 4,389 / 4,399 / 4,409, are for that audit.

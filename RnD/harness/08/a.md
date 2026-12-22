# Curriculum and question bank: audit and improvement plan

## Summary
- 80 skills (40 math, 40 ELA), 151 question forms, all four-or-fewer-choice multiple choice. Grade 1 is thinnest (15 skills), grade 5 widest (29).
- **The math is right.** 27,000 generated math questions were re-solved by an independent solver: 0 wrong keys, 0 pictures that disagree with the numbers, 0 wrong equations in explanations. The ELA keys are right too, but 8 skills have items with a second defensible answer (up to 14% of draws in one skill).
- **12 of 80 standard codes are wrong or do not exist** in the 2023 Indiana standards (checked against the IDOE documents). Reports and teacher alerts quote these codes.
- **New math standards were adopted in October 2026** for school year 2027-28; codes shift. Codes must become data with a version.
- **There are no two-step word problems at all**, no data/graph questions in any grade, and the only word problem is one-line equal sharing. This is the largest content gap.
- Difficulty is grade only. A mastered skill keeps the same share of questions as a new one (3.3% vs 3.5%); a skill at 0% only rises to 6.7%.
- **The teacher's skill switches leak:** in the five games that show answers in the world, turning on only "Area" serves five other skills instead.
- Questions carry only text, so the whiteboard guesses the math by pattern; it cuts 6 of 7 order-of-operations forms down to one step. A structured contract is proposed below.
- Biggest wins: fix codes and leaks (S), structured model (M), learner model with levels (L), word problems + data skills (L), JSON item bank with CI checks (L).

## How it works today
- `js/skills/math.js` (714 lines) and `js/skills/ela.js` (1,118 lines) call `SD.Q.addSkill({id, name, subject, grades, standard, group, inWorld, make(grade)})`. Math items are generated; ELA items are mostly fixed banks in code arrays, filled with 36 random kid names.
- `make(grade)` returns `{title, speak, speakChoices?, body(HTML/SVG), answers:[{text, value?, correct?, html?, say?}], explain, explainSay?}`. `makeQuestion` (questions.js:133) adds `skill, subject, grade, standard`; `fromSkill`/`next` add `shownAt`. Nothing carries operands, steps, level, item id, or why a wrong choice is wrong.
- **Selection** (`Q.pool`, `Q.next`, questions.js:95-203): take the skills that are on, match the subject, include the grade, and (for in-world games) have `inWorld:true`. Put each id in a shuffled bag, twice if `isTricky` (under 75% over the last 14 days with 4+ tries). Draw until empty, never the same skill twice in a row.
- **Kept data** (save.js:644): all-time `stats.skills[id]=[right,total]` and per day `[right,total,ms]`. First try only. Not kept: question, choice picked, grade, level, game, time of day.
- **Remediation** (remediation.js:9,155): 5 misses in a row on one skill queues one lesson (from `standards_lessons.js`, 80 of 80 skills have one) plus one practice question, and a teacher alert.
- **Settings:** `settings.skills[id]=false` turns a skill off for the whole device (ui.js:2387-2420). Each player has one `grade` and one `subject`.
- **Who asks:** sled, fishing, cocoa, skating and delivery use `Q.next({inWorld:true})`. Bakery, snowball, snowman and studio use `ctx.ask` (the card).

### How the checks were run
- The page's own generators were run in headless Chrome: 500 questions for each of 116 skill-and-grade pairs = 58,000 (27,000 math, 31,000 ELA), plus 6,000 draws per pair to count distinct items.
- A separate Python solver re-computed each math answer from the title and from the drawn SVG (clock hand angles, coin labels, shaded parts, dot position, block and cube counts, side labels, polygon corners). It was tested by marking a random wrong choice as right in 5,400 questions: it caught all 5,400.
- `check_skills.mjs` rules (one correct answer, duplicates, empty/NaN text, 8-character limit, speech symbols, numeric value vs text, choice count) were ported into the same run, apart from its tag-balance and `value`-field checks.
- ELA: every word bank and passage in `ela.js` was read in the source, plus printed samples. Rates come from matching the bad patterns in the 500-question dumps. This was one reader's judgement, not a teacher's review.
- Standards: 2023 math and ELA grades 1-5 and the 2026 math correlation guides, read from the IDOE site on 2026-12-22.

## 1. Inventory
| Grade | Math skills (inWorld) | ELA skills (inWorld) | Total (inWorld) |
|---|---|---|---|
| 1 | 7 (4) | 8 (7) | 15 (11) |
| 2 | 10 (8) | 13 (9) | 23 (17) |
| 3 | 9 (5) | 12 (6) | 21 (11) |
| 4 | 15 (11) | 13 (6) | 28 (17) |
| 5 | 13 (11) | 16 (6) | 29 (17) |

34 skills serve more than one grade. No ELA skill gets harder with grade: the grade only changes 3 choices to 4. Eight of the 16 grade 5 ELA skills are the grade 4 skills with the same bank.

"Distinct items" = different question + answer seen in 6,000 draws, ignoring kid names, emoji and wrong choices (a floor for large generators). "First repeat" = median of 25 simulated runs.


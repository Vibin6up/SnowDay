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
- `make(grade)` returns `{title, speak, speakChoices?, body(HTML/SVG), answers:[{text, value?, correct?, html?, say?}], explain, explainSay?}`. `makeQuestion` (questions.js:122) adds `skill, subject, grade, standard`; `fromSkill`/`next` add `shownAt`. Nothing carries operands, steps, level, item id, or why a wrong choice is wrong.
- **Selection** (`Q.pool`, `Q.next`, questions.js:88-200): take the skills that are on, match the subject, include the grade, and (for in-world games) have `inWorld:true`. Put each id in a shuffled bag, twice if `isTricky` (under 75% over the last 14 days with 4+ tries). Draw until empty, never the same skill twice in a row.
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

| id | name | grades | code in game | 2023 check | group | inWorld | forms | what the forms are | distinct items (per grade) | median questions to first repeat |
|---|---|---|---|---|---|---|---|---|---|---|
| m1_add20 | Add within 20 | 1,2 | IN 1.CA.1 | OK | Computation & Algebraic Thinking | yes | 1 | a + b + ten-frames | 80 / 80 | 10 / 12 |
| m1_sub20 | Subtract within 20 | 1,2 | IN 1.CA.1 | OK | Computation & Algebraic Thinking | yes | 1 | a − b + crossed ten-frames | 94 / 98 | 10 / 12 |
| m1_tensones | Tens and ones | 1 | IN 1.NS.2 | OK | Number Sense | yes | 2 | T tens and O ones make?; how many tens in N? | 180 | 16 |
| m1_compare | Compare numbers < > = | 1,2 | IN 1.NS.4 | OK for g1; g2 is 2.NS.5 | Number Sense | yes | 1 | a ▢ b, pick < = > | 2,448 / 4,830 | 44 / 130 |
| m1_time | Time to the hour and half hour | 1 | IN 1.M.2 | OK | Measurement | no | 1 | read clock :00/:30 | 24 | 7 |
| m1_coins | Pennies, nickels and dimes | 1 | IN 1.M.3 | OK | Measurement | no | 3 | count coins; name the coin; value of a coin | 70 | 7 |
| m1_shapes | 2D shapes | 1 | IN 1.G.1 | OK (rhombus, trapezoid, octagon go past it) | Geometry | no | 3 | name shape; pick the picture; count sides | 23 | 6 |
| m2_add100 | Add within 100 | 2 | IN 2.CA.1 | WEAK: 2.CA.1 is word problems; use 2.CA.2 | Computation & Algebraic Thinking | yes | 1 | 2-digit + 2-digit | 2,171 | 50 |
| m2_sub100 | Subtract within 100 | 2 | IN 2.CA.1 | WEAK: use 2.CA.2 | Computation & Algebraic Thinking | yes | 1 | 2-digit − 2-digit | 2,583 | 59 |
| m2_skip | Skip counting | 2 | IN 2.NS.1 | OK | Number Sense | yes | 1 | next in count by 2/5/10/100 | 102 | 10 |
| m2_placevalue | 3-digit place value | 2 | IN 2.NS.4 | OK (+2.NS.2) | Number Sense | yes | 3 | value of digit; H/T/O make?; expanded form sum | 2,549 | 56 |
| m2_time5 | Time to 5 minutes | 2 | IN 2.M.5 | WRONG: 2.M.5 is time relationships; use 2.M.4 | Measurement | no | 1 | read clock to 5 min | 132 | 15 |
| m2_coins | Count coins to $1 | 2 | IN 2.M.7 | NOT IN 2023 LIST; use 2.M.6 | Measurement | no | 1 | count p/n/d/q to $1 | 291 | 22 |
| m2_arrays | Equal groups and arrays | 2,3 | IN 2.CA.5 | NOT IN 2023 LIST; use 2.G.3 (g2), 3.CA.3 (g3) | Computation & Algebraic Thinking | yes | 2 | r rows of c; r groups of c | 32 / 60 | 8 / 8 |
| m3_addsub | Add and subtract within 1,000 | 3 | IN 3.CA.1 | OK | Computation & Algebraic Thinking | yes | 2 | column + ; column − | 5,922 | 250+ |
| m3_mult | Multiplication facts 0-10 | 3,4 | IN 3.CA.5 | WEAK: facts are 3.CA.6 | Computation & Algebraic Thinking | yes | 1 | a × b (sometimes with array) | 141 / 121 | 13 / 11 |
| m3_div | Division facts | 3,4 | IN 3.CA.5 | WEAK: 3.CA.6 (word form 3.CA.7) | Computation & Algebraic Thinking | yes | 2 | n ÷ d; "n things shared by d kids" | 541 / 545 | 15 / 13 |
| m3_round | Round to 10, 100, 1,000 | 3,4 | IN 3.NS.6 | OK g3; g4 is 4.NS.7 | Number Sense | yes | 1 | nearest 10/100 (g4 adds 1,000) | 1,703 / 3,331 | 47 / 73 |
| m3_fractions | Fractions on bars and circles | 3 | IN 3.NS.2 | OK (+3.NS.3 for the line) | Number Sense | no | 3 | fraction shaded; pick the picture; dot on number line | 79 | 10 |
| m3_area | Area | 3,4 | IN 3.M.6 | WRONG: 3.M.6 is perimeter; use 3.M.5 / 4.M.4 | Measurement | no | 1 | rectangle, grid (g3) or labels (g4) | 57 / 480 | 7 / 27 |
| m3_perimeter | Perimeter | 3,4 | IN 3.M.7 | NOT IN 2023 LIST; use 3.M.6 / 4.M.4 | Measurement | no | 1 | rectangle side labels | 400 / 1,315 | 20 / 24 |
| m3_time1 | Time to the minute | 3 | IN 3.M.3 | OK (intervals missing) | Measurement | no | 1 | read clock to 1 min | 688 | 30 |
| m4_addsub | Multi-digit add and subtract | 4,5 | IN 4.CA.1 | WRONG: 4.CA.1 is multiplication; nearest is 3.CA.1 | Computation & Algebraic Thinking | yes | 2 | 4-5 digit column + ; − | 6,000 / 6,000 | 250+ / 250+ |
| m4_mult | Multiply 2×1, 3×1, 4×1 and 2×2 | 4 | IN 4.CA.1 | OK | Computation & Algebraic Thinking | yes | 4 | 2×1, 3×1, 4×1, 2×2 digits | 4,279 | 78 |
| m4_divrem | Division with remainders | 4 | IN 4.CA.2 | OK (standard goes to 4 digits) | Computation & Algebraic Thinking | yes | 1 | n ÷ d = q Rr (dividend ≤ 368) | 1,168 | 32 |
| m4_factors | Factors, multiples and primes | 4,5 | IN 4.CA.4 | OK (primes not in the text) | Number Sense | yes | 3 | factor of; multiple of; which is prime | 187 / 187 | 16 / 15 |
| m4_fracEquiv | Equivalent fractions | 4,5 | IN 4.NS.3 | OK | Number Sense | yes | 2 | pick equal fraction; missing numerator | 52 / 52 | 10 / 9 |
| m4_fracCompare | Compare fractions | 4 | IN 4.NS.4 | OK | Number Sense | yes | 1 | a/b ▢ c/d | 1,979 | 34 |
| m4_fracAddLike | Add and subtract like fractions | 4 | IN 4.CA.6 | OK | Computation & Algebraic Thinking | yes | 2 | like + ; like − | 338 | 11 |
| m4_decimals | Decimals to hundredths | 4 | IN 4.NS.5 | OK (+4.NS.6) | Number Sense | no | 3 | hundred grid; fraction to decimal; greatest | 204 | 9 |
| m4_angles | Acute, right and obtuse angles | 4,5 | IN 4.G.2 | OK | Geometry | no | 1 | name the angle | 6 / 8 | 4 / 4 |
| m5_mult | Multi-digit multiplication | 5 | IN 5.CA.2 | WEAK: 5.CA.2 is word problems | Computation & Algebraic Thinking | yes | 3 | 3×2, 2×2, 4×2 digits | 5,807 | 250+ |
| m5_div | Multi-digit division | 5 | IN 5.CA.1 | OK (no remainders) | Computation & Algebraic Thinking | yes | 2 | 2-digit divisor; 1-digit divisor | 4,077 | 88 |
| m5_fracUnlike | Add and subtract unlike fractions | 5 | IN 5.CA.3 | OK (no mixed numbers) | Computation & Algebraic Thinking | yes | 2 | unlike + ; − | 1,083 | 31 |
| m5_fracWhole | Multiply a fraction by a whole number | 5 | IN 5.CA.5 | OK (no fraction × fraction) | Computation & Algebraic Thinking | yes | 2 | w × n/d; n/d of W | 438 | 23 |
| m5_decPlace | Decimal place value and rounding | 5 | IN 5.NS.5 | NOT IN 2023 LIST (NS stops at 5.NS.4); nearest 5.NS.1 | Number Sense | yes | 2 | value of digit; round to tenth/hundredth | 5,327 | 173 |
| m5_decOps | Decimal operations | 5 | IN 5.CA.9 | OK | Computation & Algebraic Thinking | yes | 4 | +; −; × or ÷ power of ten; tenths × whole | 4,936 | 56 |
| m5_order | Order of operations | 5 | IN 5.CA.11 | WRONG in 2023 (5.CA.11 = coordinate plane); right in 2026 | Computation & Algebraic Thinking | yes | 7 | 7 expression shapes | 3,301 | 82 |
| m5_volume | Volume of rectangular prisms | 5 | IN 5.M.4 | OK (+5.M.5) | Measurement | no | 2 | cube picture; labelled box | 1,383 | 8 |
| m5_convert | Measurement conversions | 4,5 | IN 5.M.1 | OK g5; g4 is 4.M.2 | Measurement | yes | 2 | big to small; small to big | 104 / 224 | 13 / 22 |
| e1_begin | Beginning sounds | 1 | IN 1.RF.3 | OK | RF: Phonics | yes | 1 | starts like W | 685 | 36 |
| e1_ending | Ending sounds | 1 | IN 1.RF.3 | OK | RF: Phonics | yes | 1 | ends like W | 705 | 28 |
| e1_blends | Consonant blends | 1,2 | IN 1.RF.2 | OK (+1.RF.5) | RF: Phonics | yes | 1 | __ed: which letters | 57 / 57 | 28 / 27 |
| e1_vowels | Short and long vowels | 1,2 | IN 1.RF.5 | OK | RF: Phonics | yes | 2 | same vowel sound as W; short or long? | 940 / 937 | 62 / 56 |
| e1_rhyme | Rhyming words | 1 | IN 1.RF.3 | WRONG: rhyme is not in 1.RF.3 or any grade 1 standard | RF: Phonological Awareness | yes | 1 | rhymes with W | 380 | 32 |
| e1_sight | Sight words | 1 | IN 1.RF.7 | WRONG: 1.RF.7 is affixes/compounds; use 1.W.8.c | RF: Word Recognition | yes | 2 | word in a sentence; find the word | 55 | 31 |
| e1_punctuation | End punctuation . ? ! | 1,2 | IN 1.W.8 | OK | Writing: Conventions | no | 1 | end mark | 42 / 42 | 30 / 27 |
| e1_synonyms | Synonyms and antonyms | 1,2 | IN 1.RC.10 | OK g1; g2 is 2.RC.12 | RC: Vocabulary | yes | 2 | synonym; antonym | 65 / 65 | 45 / 44 |
| e2_vowelteams | Vowel teams | 2 | IN 2.RF.2 | OK | RF: Phonics | yes | 1 | missing vowel team | 51 | 28 |
| e2_rcontrolled | R-controlled vowels | 2,3 | IN 2.RF.1 | OK | RF: Phonics | yes | 1 | missing ar/or/er/ir/ur | 33 / 33 | 25 / 25 |
| e2_compound | Compound words | 2 | IN 2.RF.3 | OK | RF: Word Analysis | no | 3 | which is compound; ___ + b; a + ___ | 120 | 32 |
| e2_contractions | Contractions | 2,3 | IN 2.RF.3 | OK | RF: Word Analysis | yes | 2 | short form of; what does it mean | 47 / 47 | 22 / 25 |
| e2_plurals | Singular and plural nouns | 2,3 | IN 2.W.7 | OK | Writing: Conventions | yes | 1 | one X, three ___ | 190 / 190 | 34 / 31 |
| e2_affixmeaning | Prefixes and suffixes un- re- -ful (meaning) | 2 | IN 2.RF.3 | OK | RF: Word Analysis | no | 1 | meaning of un/re/ful word | 45 | 26 |
| e2_affixwords | Prefixes and suffixes un- re- -ful (words) | 2 | IN 2.RF.3 | OK | RF: Word Analysis | yes | 1 | word for the meaning | 45 | 26 |
| e2_wordtypes | Nouns, verbs, adjectives | 2 | IN 2.W.7 | OK | Writing: Grammar | yes | 3 | which is a noun; verb; adjective | 72 | 53 |
| e2_keydetail | Key details in a story | 2,3 | IN 2.RC.1 | OK | RC: Literature | no | 5 | who, color, where, what did they do, snack | 5,691 / 5,712 | 250+ / 250+ |
| e3_partsofspeech | Parts of speech | 3,4 | IN 3.W.7 | OK | Writing: Grammar | no | 6 | 6 sentence frames, tag the marked word | 5,387 / 5,397 | 168 / 159 |
| e3_homophones | Homophones to/too/two, there/their/they're | 3,4,5 | IN 3.W.8 | OK | Writing: Conventions | yes | 1 | fill the blank | 32 / 32 / 32 | 26 / 25 / 25 |
| e3_irregularpast | Irregular past tense verbs | 3,4 | IN 3.W.7 | OK | Writing: Grammar | yes | 1 | fill the past tense | 42 / 42 | 26 / 26 |
| e3_affixes | Prefixes and suffixes (meaning) | 3 | IN 3.RF.2 | WRONG: 3.RF.2 is spelling patterns; use 3.RF.4 / 3.RC.13 | RF: Word Analysis | no | 1 | meaning of the word | 57 | 28 |
| e3_affixwords | Prefixes and suffixes (build the word) | 3,4 | IN 3.RF.2 | WRONG: same | RF: Word Analysis | yes | 1 | word for the meaning | 54 / 54 | 27 / 28 |
| e3_contextclues | Context clues | 3,4,5 | IN 3.RC.11 | OK | RC: Vocabulary | no | 1 | meaning of the marked word | 32 / 32 / 32 | 26 / 25 / 24 |
| e3_causeeffect | Cause and effect | 3 | IN 3.RC.6 | OK | RC: Informational | no | 2 | cause; effect | 24 | 22 |
| e3_mainidea | Main idea | 3,4 | IN 3.RC.5 | OK | RC: Informational | no | 1 | what is this mostly about | 25 / 25 | 24 / 24 |
| e4_roots | Greek and Latin roots | 4,5 | IN 4.RF.2 | OK (+4.RC.12) | RF: Word Analysis | yes | 1 | meaning of the root | 65 / 65 | 25 / 25 |
| e4_figurative | Simile, metaphor, idiom | 4 | IN 4.RC.13 | OK | RC: Vocabulary | no | 1 | simile / metaphor / idiom | 36 | 25 |
| e4_idioms | Idioms | 4,5 | IN 4.RC.13 | OK | RC: Vocabulary | no | 1 | meaning of the idiom | 26 / 26 | 24 / 24 |
| e4_agreement | Subject-verb agreement | 4,5 | IN 4.W.6 | WEAK: agreement is not named in 4.W.6 | Writing: Grammar | yes | 3 | action verb; is/are; has/have | 289 / 289 | 21 / 18 |
| e4_commas | Commas and quotation marks | 4,5 | IN 4.W.7 | OK | Writing: Conventions | no | 8 | 8 comma and quote patterns | 749 / 779 | 13 / 11 |
| e4_shades | Shades of meaning | 4,5 | IN 4.RC.11 | OK | RC: Vocabulary | yes | 2 | strongest; weakest | 32 / 32 | 15 / 15 |
| e4_inference | Making inferences | 4,5 | IN 4.RC.1 | OK | RC: Literature | no | 1 | question on 2-3 sentences | 25 / 25 | 23 / 24 |
| e5_morphology | Roots and affixes (word meaning) | 5 | IN 5.RF.1 | OK (+5.RC.13) | RF: Word Analysis | no | 1 | meaning of the word | 32 | 25 |
| e5_affixes | Prefixes, suffixes, and roots | 5 | IN 5.RF.1 | OK (+5.RC.13) | RF: Word Analysis | yes | 2 | part to meaning; meaning to part (3 kinds) | 78 | 22 |
| e5_tense | Verb tenses and tense shifts | 5 | IN 5.W.6 | OK | Writing: Grammar | no | 2 | fill the verb; same-tense sentence | 275 | 15 |
| e5_conjunctions | Conjunctions | 5 | IN 5.W.6 | WEAK: 5.W.6 is correlative; these are 4.W.6.e | Writing: Grammar | yes | 1 | fill the blank | 22 | 20 |
| e5_figurative | Figurative language | 5 | IN 5.RC.14 | OK | RC: Vocabulary | no | 1 | name the device (4 kinds) | 45 | 27 |
| e5_tone | Tone and mood | 5 | IN 5.RC.14 | OK | RC: Literature | no | 1 | name the tone | 24 | 22 |
| e5_evidence | Main idea and supporting evidence | 5 | IN 5.RC.6 | OK (+5.RC.9) | RC: Informational | no | 2 | main idea; best evidence | 28 | 14 |
| e5_theme | Theme and inference | 5 | IN 5.RC.2 | OK | RC: Literature | no | 2 | theme; inference | 32 | 17 |

## 2. Correctness results
| Check | Math (27,000) | ELA (31,000) |
|---|---|---|
| Not exactly one marked answer | 0 | 0 |
| Marked answer wrong (independent solve) | 0 | not mechanical; none found by reading |
| Duplicate choice text, empty text, NaN/undefined, unfilled `{N}` | 0 | 0 |
| Another choice equal in value to the right one | 0 | n/a |
| Two wrong choices equal to each other | 160 (0.6%) | n/a |
| Negative answers | 0 | 0 ("-est" suffix labels only) |
| In-world answer over 8 characters | 0 | 0 |
| Grade 1-2 without 3 choices | 0 | `e1_vowels` 31% have 2 (short/long; by design) |
| Title and speech numbers differ | 0 | n/a |
| Picture disagrees with numbers | 0 | n/a |
| Wrong equation in an explanation | 0 | n/a |

### Items with a second defensible answer, or other content defects
| Skill | Rate | Verbatim example (* = marked right) | Cause |
|---|---|---|---|
| e3_affixes | 14.0% | What does "fearless" mean? fear again / *without fear / **not fear** / full of fear | ela.js:549, `AFX_FIT.noun` always offers `un` = "not X" beside "-less" |
| e1_ending | 11.2% | Which word ends like "bus"? boat / *kiss / **fox** | ela.js:122, x and s listed as "near" sounds, but fox ends in /ks/, which ends in /s/ |
| m1_shapes | 9.8% | Which one is a rhombus? **square** / *rhombus / rectangle | math.js:232, `LOOKALIKE`: a square is also a rectangle and a rhombus (3.G.1 teaches this) |
| e5_evidence | 7.4% | Which sentence best shows that you can protect yourself from frostbite? *Wearing layers, hats, and mittens helps prevent it. / **If skin turns pale or numb, go inside right away.** | ela.js:1070, wrong choice is any other passage sentence. 5 of 14 passages: frostbite, skates, penguins, bears, snow heat |
| e5_tense | 5.6% + 5.6% | Every morning, Noah ___ the dog before school. **walked** / *walks / will walk / was walking. Also "Next week, Finn ___ in the winter concert": **sings** / *will sing | ela.js:949-950 |
| e1_sight | 2.8% | Can you ___ with me? **plan** / pay / *play | ela.js:211 |
| e1_punctuation | 2.6% | We won the race__ : "." is also correct | ela.js:237 |
| e5_affixes | 1.6% | Which root means "look"? bio / **vis** / struct / *spect | ela.js:925, `vis`=see and `spect`=look are near-synonyms. `over-` vs `super-` (above) can also collide; 0 seen in 500 |
| e3_partsofspeech | 3.6% (g3), 2.0% (g4) | "... **a icy** ..." | ela.js:474,477, article is always "a" |
| e4_agreement | 4.4-6.8% | "The box of mittens ___ before bed each night." *reads | ela.js:773, subject crossed with any verb. "The dog/penguins read before bed" adds more |
| e2_contractions | about 20% of g2 draws | "they will" becomes "they'll". The apostrophe takes the place of the missing **letter**. | ela.js:365, only "won't" says letters; 'll, 've and can't drop two or more |
| m5_decPlace | 5.6% | Round 8.025 to the nearest tenth. 8.03 / *8 / 8.1 / 9 | math.js:645, trailing zero dropped; should read 8.0, and "8" looks like rounding to a whole |
| m4_fracAddLike | 18.2% | 8/10 + 2/10 = ? *10/10 | math.js:540, a sum of one whole is never shown as "= 1"; 43.6% of all answers are unsimplified while m5_fracUnlike always simplifies |

### Answers that give themselves away
| Skill | Rate | What happens |
|---|---|---|
| e2_compound | 67% | "snow + ___ = snowball": the whole word is printed (ela.js:340) |
| e1_sight | 23% | "Find the word: “look”" prints the word to find (ela.js:225); should be heard only |
| e3_mainidea | 80% | The right answer is the longest choice (chance 25%) |
| e5_theme | 78% | Same (chance 25%) |
| e2_plurals 57%, e3_causeeffect 46%, e4_inference 40% | | Longest-choice cue (chance 33%, 25%, 25%) |
| e4_figurative | 100% of similes | Every simile has "like" or "as"; no metaphor or idiom in the bank is a near miss |
| e5_morphology | 100% | Word parts are printed and spoken before the question |
| affix skills | most | Wrong choices are often non-words ("buildful", "trueful") |

Read-aloud does not leak spelling or homophone answers: those skills set `speakChoices:false` and speak "blank". The two leaks found are the "Find the word" form, and same-form plurals (sheep, deer, moose), which are harmless.
A side effect: `e4_commas` never reads its choices, so a child who depends on read-aloud cannot do it.

### Grade fit, vocabulary, culture, repetition
- Above grade: rhombus, trapezoid and octagon in grade 1 (1.G.1 names triangles as its example). Primes in grade 4 are not in 4.CA.4. Order of operations is not in the 2023 grade 5 list (it is in 2026).
- Off the list: grade 4 equivalent fractions use denominators 9 and 12 (2023 limit: 2, 3, 4, 5, 6, 8, 10, 25, 100; 2026 adds 12).
- Below the standard: grade 2 add/subtract stops at 100 (2.CA.2 goes to 1,000); grade 4 division dividends stop at 368 (4.CA.2 goes to four digits); grade 5 division never has a remainder.
- Coins have the value printed on them (visuals.js:180-196), so "name the coin" and counting never test knowing the coin.
- 1st-grade add/subtract always shows filled ten-frames, so counting always works and fluency (1.CA.1) is never tested.
- Names are varied. Idioms are the main cultural load for English learners. Snow-day settings assume snow, which suits Indiana.
- `e5_tone` asks for "tone" but most of its 24 keys are mood (cozy, scary, gloomy).
- Spelling and grammar in the fixed text: only the "a icy" and "missing letter" errors above were found.

## 3. Multi-step and word problems
**Word problems today:** `m3_div`, 25% of draws ("42 snowballs shared by 6 kids. How many each?"). One step, plain wording, fine for grade 3. `m2_arrays` ("4 rows of 5. How many in all?") is close. **Two-step word problems: none in any grade.**

Bare problems that need more than one step:
| Skill | Steps | What the whiteboard parser returns today |
|---|---|---|
| m5_order (7 forms) | 2-3 | `20 + 21 ÷ 3` becomes `20 + 21`; `(42 − 6) ÷ 4` becomes `42 − 6`; 6 of 7 forms are cut to one step, 1 falls back to text |
| m2_placevalue `900 + 20 + 6` | 2 | becomes `900 + 20` |
| m5_fracWhole `3/4 of 32` | 2 (÷ then ×) | one step `3/4 × 32` |
| m3_perimeter | 2-3 | text only, no sides |
| m3_area, m5_volume | 1, 2 | area: text only; volume not tested |
| m4_mult 2×2, m5_mult | partial products | not tested here |
| m5_fracUnlike | rename, add, simplify | not tested here |

The question object holds only text for all of these, so the parser (`parseVerticalMath`, whiteboard.js:190) takes the first `a op b` it finds. This is a content-side cause of the owner's item A7.

### Proposed data contract (content side)
```json
{ "itemId": "m5_order.f5#a20b21c3", "skill": "m5_order", "level": 2, "gradeBand": 5,
  "standards": {"IN2026": ["5.CA.11"]},
  "stem": {"text": "What is 20 + 21 ÷ 3?", "speak": "What is 20 plus 21 divided by 3?"},
  "model": {
    "kind": "expression",
    "quantities": [{"id":"a","value":20},{"id":"b","value":21},{"id":"c","value":3}],
    "steps": [
      {"id":"s1","op":"÷","args":["b","c"],"result":7,"say":"Divide first: 21 ÷ 3 = 7.","layout":"fact"},
      {"id":"s2","op":"+","args":["a","s1"],"result":27,"say":"Then 20 + 7 = 27.","layout":"column"}],
    "answer": {"ref":"s2","value":27,"unit":null}},
  "choices": [{"text":"27","value":27,"correct":true},
              {"text":"41","value":41,"error":"added_before_dividing"}],
  "visual": {"type":"none"}, "hints": ["Which operation goes first?"],
  "response": {"type":"choice","accept":["27"]} }
```
Rules:
1. `steps` form a chain: an argument is a quantity id or an earlier step id. A validator replays them and must reach `answer.value`.
2. Values are integers, `{"n":3,"d":4}`, or decimal strings ("8.0"); never binary floats.
3. `layout` is one of `fact, column, longdiv, area_model, fraction, numberline, equation`: the whiteboard picks its renderer from this and never parses text.
4. Word problems add `context`: `{"quantities":[{"id":"a","value":48,"noun":"cookies","span":[0,10]}],"unknown":"cookies left"}`, so the board can highlight each number in the sentence.
5. `error` on a wrong choice names the misconception; it feeds explanations and teacher reports.
6. ELA items use `model.kind:"text"` with `evidence:[{sentence:2}]` or `{word:5}` to highlight the reason.
7. If `model` is missing, the whiteboard shows the question and a blank board. It must not guess.

## 4. Standards coverage
Sources: IDOE 2023 math and ELA grade documents, and the 2026/2023 math correlation guides (in.gov/doe/students/indiana-academic-standards). The guide states the 2026 math standards were adopted in October 2026 and are effective starting the 2027-2028 school year. The IDOE ELA page lists no 2026 ELA document.

### Wrong codes in the game (same codes are repeated in `standards_lessons.js`)
| Skill | Game says | That code is (2023) | Use for 2023 | Use for 2026 |
|---|---|---|---|---|
| m2_time5 | 2.M.5 | relationships of time | 2.M.4 | 2.M.3 |
| m2_coins | 2.M.7 | does not exist | 2.M.6 | 2.M.5 |
| m2_arrays | 2.CA.5 | does not exist | 2.G.3 (g2), 3.CA.3 (g3) | same |
| m3_area | 3.M.6 | perimeter | 3.M.5 (g3), 4.M.4 (g4) | same |
| m3_perimeter | 3.M.7 | does not exist | 3.M.6 (g3), 4.M.4 (g4) | same |
| m4_addsub | 4.CA.1 | multiplication | 3.CA.1; no grade 4 or 5 whole-number +/− standard | 3.CA.1 |
| m5_decPlace | 5.NS.5 | does not exist | 5.NS.1 is nearest; rounding decimals is not listed | same |
| m5_order | 5.CA.11 | coordinate plane | none in grade 5 | 5.CA.11 (correct) |
| e1_rhyme | 1.RF.3 | beginning, middle, final sounds | none in grade 1 (likely kindergarten; verify) | - |
| e1_sight | 1.RF.7 | affixes, compounds, contractions | 1.W.8.c | - |
| e3_affixes, e3_affixwords | 3.RF.2 | blends and spelling patterns | 3.RF.4, 3.RC.13 | - |

Weak matches (7): m2_add100, m2_sub100 (use 2.CA.2), m3_mult, m3_div (use 3.CA.6), m5_mult (5.CA.2 is word problems), e4_agreement (not named in 4.W.6), e5_conjunctions (coordinating and subordinating are 4.W.6.e; grade 5 is correlative).
Each skill has one code, so a grade 2 child's comparing work is reported as 1.NS.4. 34 multi-grade skills need one code per grade.

### Coverage matrix (2023; count = standards touched at least partly / standards in the strand)
Math:
| Strand | G1 | G2 | G3 | G4 | G5 |
|---|---|---|---|---|---|
| Number Sense | thin 2/4 | well 4/5 | thin 3/6 | well 5/7 | thin 1/4 |
| Computation & Algebra | thin 1/4 | thin 1/4 | well 6/8 | thin 4/9 | thin 5/11 |
| Geometry | thin 1/3 | missing 0/4 | missing 0/3 | thin 1/3 | missing 0/1 |
| Measurement | well 2/3 | thin 2/6 | thin 3/6 | thin 2/4 | thin 3/5 |
| Data Analysis | **missing** 0/1 | **missing** 0/1 | **missing** 0/1 | **missing** 0/2 | **missing** 0/2 |

Total 46 of 107, many only in part.

ELA (RF and RC counted; Writing judged on grammar/conventions only, since a choice game cannot test composing):
| Strand | G1 | G2 | G3 | G4 | G5 |
|---|---|---|---|---|---|
| Reading Foundations (not fluency) | well (RF.4, .6, .7 missing) | well | thin | thin | thin |
| Reading Comprehension | **1/10** (synonyms only, no passages) | 2/12 | 5/13 | 6/13 | 8/14 |
| Writing: grammar (W.7 / W.6) | missing | thin | thin | thin | thin |
| Writing: conventions (W.8 / W.7) | thin | thin | thin | thin | thin (grade 4 comma bank) |
| Communication & Collaboration | not testable in this format | | | | |

Reading comprehension total 22 of 62.

### Missing standards to add first
Order is my judgement of classroom weight, using the (E) essential mark; confirm with a teacher.
1. **Word problems, one and two steps** (all E): 1.CA.2, 2.CA.1, 3.CA.2, 3.CA.7, 4.CA.5, 4.CA.8, 4.M.3, 5.CA.2, 5.CA.4, 5.CA.7, 5.CA.8, 5.CA.10.
2. **Reading passages:** 1.RC.1, 1.RC.3, 1.RC.6, 2.RC.2, 2.RC.8, 3.RC.2, 3.RC.8, 4.RC.2, 4.RC.4, 4.RC.7, 5.RC.8.
3. **Data and graphs** (E at every grade): 1.DA.1 to 5.DA.2 (bar graphs, pictographs, line plots, mean/median/mode).
4. **Fraction ladder:** 1.G.3, 2.G.4, 3.NS.4, 3.NS.5, 4.NS.2, 4.CA.7, 5.CA.5 (fraction × fraction), 5.CA.6.
5. **Place value and larger numbers:** 1.NS.1, 1.CA.3, 2.CA.2 to 1,000, 3.NS.1, 4.NS.1, 5.NS.1 (decimals to thousandths), 2.NS.3 odd/even.
6. **Time, money, measuring:** time intervals (3.M.3), making a purchase (3.M.4), a.m./p.m. (2.M.4), ruler reading (2.M.2, 3.M.2, 4.M.1).
7. **Area:** 4.M.4 joined rectangles, 5.M.3 triangles, parallelograms, trapezoids.
8. **Language:** 2.RC.12 / 3.RC.12 / 4.RC.11 multiple-meaning words, possessives (2.W.8, 3.W.8), capital letters (all), comparatives (3.W.7), 5.W.7 appositives and tag questions, 3.RC.9 / 4.RC.8 fact and opinion, text features.
9. **Geometry:** 2.G.1, 3.G.1, 4.G.1, 4.G.3, 5.G.1; coordinate plane (5.CA.11 in 2023, 5.CA.12 in 2026).
10. **Patterns:** 1.CA.4, 2.CA.4, 3.CA.8, 4.CA.9.

Not suited to this game: handwriting, essays, research, discussion, oral fluency.

## 5. Difficulty and adaptivity
### Measured behaviour
- Difficulty = grade. Of the 14 math skills that serve more than one grade, 11 change numbers or pictures with the grade; no ELA skill does. No levels inside any skill.
- In a grade 5 pool of 29 skills, a skill gets 3.5% of questions for a new player. Set to 0 right of 20 it gets 6.7%. A skill at 200 of 200 still gets 3.3%.
- Exposure is thin: about one try per skill per 29 questions. At 30 questions a day that is one a day per skill.
- Remediation needs 5 straight misses. A child who misses 3 of 4 needs about 13 tries on average, which is about 370 questions in grade 5. A child at 50% needs about 62 tries (about 1,800 questions).
- `isTricky` needs 4 tries and the same doubling applies at 74% and at 0%.
- No spaced review, no prerequisites, no placement, no target success rate.

### Against good practice
| Practice | Today |
|---|---|
| Mastery learning | no mastered state; right/total only |
| Spaced retrieval | none; mastered skills are over-asked |
| Interleaving | good: skills take turns, never twice in a row |
| 80-85% success | not aimed at; depends on the grade match |
| Prerequisites | none |
| Quick placement | none; grade is picked by hand |
| Hidden level | broken by the refresher, which shows "Grades 1–2" and "IN 1.CA.1" to the child (remediation.js:309-311) |

### Proposed learner model
**Settings, strictest wins in this order: student override, class setting, default.**
```
student.appearanceGrade          1-5   (size, grade chip)
student.questionGrade            {math:4, ela:2}
class.questionGrade              {math:5, ela:5}
standardRule[scope][skillId]     "auto" | "focus" | "review" | "off"
levelCap / levelFloor            optional, per student per skill
```
The client gets the resolved list only. Question objects never put grade, level or code in anything the child sees. Lessons, card styling (`g-low`) and voice must follow a reading-support setting, not the question grade.

**State per student and skill:** `level (1-5), theta, right/total at level, streak, interval (days), dueOn, lastSeen, state`. States: `new, learning, practising, mastered, review`.

**Estimate (Elo style, runs on the client, re-checked on the server):**
- chance right `P = c + (1 − c) / (1 + e^−(θ − β))`; `c` = 1/choices, or 0 for typed and built answers; `β` = item difficulty, starting at level − 3.
- after an answer `θ += K × (result − P)`, K = 0.4 for the first 10 tries, then 0.15. Tune on real data; these values are starting guesses.

**Choosing the next question:**
1. Build the allowed set (teacher rules, question grade, prerequisites met).
2. Pick a slot: 60% focus (2-4 skills in `learning`/`practising`), 25% review that is due, 15% other allowed skills for mixing.
3. In that skill choose the level where P is nearest 0.82. After two misses in a row on anything, give one item with P of 0.9 or more.
4. Never the same item within 60 questions, and never the same skill twice in a row except a planned retry.
5. After a miss, bring back the same skill and level with new numbers 3-5 questions later.

**Moving:** up a level at 8 of the last 10 right over two or more days; down at 3 misses in the last 4. Mastered = level 4 passed and one correct review after 7+ days. Review gaps 1, 3, 7, 16, 35 days; a miss returns the skill to `practising`.

**Placement:** 10-12 questions per subject hidden in the first two games. Start at the teacher's question grade, step up or down one grade after two same results, and stop early when stable. The teacher sees "looks ready for grade 3 math" and accepts it; the game does not cross the set grade alone.

**Remediation triggers:** 3 misses in the last 4 tries, or under 50% after 5 tries at the lowest level. First response is a worked example in the question panel; second is the full lesson; third checks prerequisites and alerts the teacher.

**Data to log (one row per answer):** `student, class, ts, day, game, skill, itemId, level, questionGrade, responseType, pickedValue, errorTag, correctFirstTry, tries, ms, usedReadAloud, usedWhiteboard, usedHint, P`. A daily table `student × day × skill × level: right, total, ms` serves the dashboard. Whole-day totals and "right by skill by day" come straight from it. Exclude reading time from `ms`, or log audio length: today `ms` includes the read-aloud.

### Skill graph (first version; levels run easy to hard)
| Chain | Order (arrow = needed first) | Example levels 1 to 5 |
|---|---|---|
| Add/subtract | add20 → sub20 → tens+ones → add100 → sub100 → within 1,000 → multi-digit | add20: sums to 5; to 10; make ten; missing part `8 + ? = 13`; mixed, no picture |
| Place value | count to 120 → tens and ones → compare 2-digit → 3-digit value → round 10/100 → to 1,000,000 → decimals | round: on a line with midpoint; line without; no line; to 1,000; "which could round to 400?" |
| Multiply/divide | skip count → arrays → ×2,5,10 → ×3,4 → ×6-9 → division facts → multi-digit → long division → remainders in context | facts: 2/5/10 with array; 3/4; 6-9; missing factor; mixed × and ÷ |
| Fractions | halves/fourths → shaded part → number line → same top or bottom → equivalent → like + − → unlike + − → fraction × whole → × fraction → ÷ | unlike: one renames; both rename; simplify; mixed numbers; word problem |
| Decimals | tenths → hundredths → compare → + − → × ÷ by 10s → × ÷ decimals | |
| Measurement | hour → half hour → 5 min → 1 min → intervals; coins → $1 → bills → change; area → joined shapes → volume | |
| Data | picture graph → scaled bars → two-step from graph → line plot → mean/median/mode | |
| Word problems | needs the matching computation skill at level 3 | one step result unknown; one step part unknown; compare; two step; two step with an extra number |
| Phonics | first/last sound → short vowels → blends → long vowels → teams → r-controlled → syllables | blends: picture + sound; no picture; end blends; three letters; spell with tiles |
| Word parts | plurals → compounds → contractions → un/re/ful → more affixes → roots | |
| Grammar | noun/verb/adjective → past tense → agreement → conjunctions → tense → commas and quotes | |
| Comprehension | key detail → sequence → cause → main idea → inference → theme → evidence → two texts | detail: one sentence; three; six; two paragraphs; two texts |
| Vocabulary | synonyms → context clues → shades → figurative → tone | |

## 6. Variety and quality
### New item types
All need: a tap-tap alternative to dragging (tap the piece, tap the place), 44 px targets, keyboard use, one "Check" button, and partial results logged.
| Type | Use for | Fits in | Effort |
|---|---|---|---|
| Number pad (typed answer) | facts, computation; no guessing | card, bakery, whiteboard | S |
| Build the number (tap hundreds, tens, ones) | place value, decimals | cocoa, bakery | M |
| Fill the ten-frame / tap to count | grade 1 add, subtract | bakery trays | S |
| Number-line drop | rounding, fractions, decimals, time | sled track, skating | M |
| Drag to order | numbers, fractions, story events | delivery route, snowman | M |
| Match pairs | equal fractions, synonyms, contractions | card, fishing | M |
| Sort into bins | nouns/verbs, odd/even, shapes, fact/opinion | delivery | M |
| Tap the word | parts of speech, evidence, commas | card | S |
| Sentence unscramble | grammar, capitals, end marks | snowman | M |
| Listen and spell with letter tiles | phonics, sight words, plurals | fishing (letters), card | M |
| Set the clock / pay with coins | time, money | cocoa stand, bakery | M |
| Build or read the graph | all data standards | fishing results, card | M |
| Tap squares for area | area, perimeter | studio, card | S |

Suggested order: number pad, tap the word, letter tiles, number line, sort, order, graph, then the rest. In-world games can keep choices; the skills that lose the most to guessing (facts, spelling) should move to building first.

### Better explanations
- Replace the one-line `explain` with the item's `steps` shown one at a time, with the same picture as the question.
- Name the mistake from `error`: "You added first. Multiply before you add."
- ELA: highlight the sentence that proves the answer. `e3_causeeffect` and others now say only "The passage tells us...".

### Word-problem templates (original; generators fill in numbers and names)
- G2, two step: "{N} made 24 snowballs. {A} made 18 snowballs. They threw 15. How many are left?" `(24 + 18) − 15`
- G3: "There are 6 sleds. Each sled holds 4 kids. 3 seats are empty. How many kids are on the sleds?" `6 × 4 − 3`
- G4: "A cup of cocoa costs $3. {N} buys 14 cups and pays with $50. How much change does {he} get?" `50 − 14 × 3`
- G5: "A class of 27 rides in vans. Each van holds 6 kids. How many vans are needed?" answer 5; the remainder matters.

Rules: grade 2 sentences of 10 words or fewer, grades 3-5 of 15 or fewer; one idea per sentence; every unknown named; no trick words; 1 in 5 at level 5 has an extra number.

### Reading passages
Today the longest text is 4 sentences. Target for grades 3-5: 80-120, 120-180 and 180-250 words, 4-5 questions each, spread over several breaks so play is not stopped for long. Text stays open beside the questions.

Original sample (grade 3):
> *The Lost Bell.* The biggest sled in town had a small brass bell. Every time the sled ran, the bell rang. One morning, the bell was gone. Omar looked under the porch. Lily looked in the barn. Then Lily stood still. "Listen," she said. Far off, something rang. They followed the sound to the old pine tree. A crow sat on a high branch with the bell in its beak. Omar set a shiny button on the snow and stepped back. The crow hopped down, dropped the bell, and took the button. "A fair trade," said Omar.

Questions: How did Lily find out where the bell was? (she listened) What did Omar do that solved the problem? (offered a trade) Put three events in order. Which word best describes Omar: clever, angry or careless?

### Seasonal tie-ins (cheap: passages and data sets, no new systems)
Snowflake shapes, animals in winter, why salt melts ice, lake-effect snow, reading a thermometer, Indiana cardinals, mail and maps, Wilson Bentley. Facts need a source noted in the item. Science and social studies codes were not researched.

### Content pipeline
```
content/skills.json          id, name, prerequisites, levels, response types
content/standards.json       {"IN2023": {...}, "IN2026": {...}} skill+grade -> codes
content/items/<skill>.json   fixed items: id, level, stem, choices, error tags, evidence, author, reviewedBy, status
content/passages/<id>.json   text, word count, source note, questions
js/skills/gen/*.js           generators: make(level, seed) -> item
```
1. **Seeded generators:** `make(level, seed)` replaces `Math.random()`, so any item can be replayed from its id.
2. **Validators:** the rules in section 2; the step replay; solver per generator kept in a different file; longest-choice cue under 40%; duplicate stems; banned pairs list; word count and sentence length by grade; code exists in `standards.json`.
3. **CI:** a GitHub Action with Node runs 500 items per skill and level on every change and fails on any error. `check_skills.mjs` is the base; it needs a solver, since today it cannot tell a wrong key.
4. **Review:** `draft → checked by script → read by a teacher → live`. Only live items ship. A "report this question" button on the teacher dashboard returns an item to draft.
5. **Data loop:** flag items under 40% or over 98% right, or where one wrong choice beats the key.
6. Load only the student's skills; keep each grade's bank under about 150 KB compressed.

## 7. Bank size targets
**Now, simulated** with both subjects, all skills on, 30 questions a day; share of the day's questions already seen:
| Grade | Day 10 card / in-world | Day 20 card / in-world |
|---|---|---|
| 1 | 17% / 17% | 40% / 27% |
| 2 | 13% / 0% | 27% / 20% |
| 3 | 3% / 30% | 27% / 47% |
| 4 | 7% / 7% | 17% / 17% |
| 5 | 3% / 7% | 10% / 23% |

One run each, 30 questions a day, so single days swing. In this run nothing resets; in real play the "recently used" list (ela.js:66) clears on every page load, so repeats come sooner. 25 of 40 ELA skills have 60 or fewer items.

**Need:** 30 questions a day × 20 school days = 600 a month. With the proposed mix, a focus skill gets about 4-5 a day, or about 90 a month; a review skill about 5-10. These follow from an assumed 30 a day; replace with real logs.

| Kind | Target per skill | Today |
|---|---|---|
| Fixed ELA item skills | 120 (3 levels × 40); 60 is the minimum to ship | 22-65 for most |
| Math generators | 300+ per level | fine for computation; low for clocks, shapes, arrays, fractions, equal fractions |
| Fact families | all facts; repeats are wanted, vary the form | 80-140 |
| Passages, grades 3-5 | 40 per grade × 4-5 questions | 14-26 short texts per skill |
| Passages, grades 1-2 | 30 per grade × 3 questions | 1 template (grade 2), none (grade 1) |
| Word problems | 25 story templates per grade, each with 30+ number sets | 1 sentence, 5 nouns |

ELA total: 25 fixed-bank skills hold 943 items today (average 37). Bringing those to 120 each means 3,000 items, about 2,057 new ones, before any new skills.

## Findings
### CUR-01 Teacher skill switches leak in the in-world games
- Type: bug | Priority: P0 (teacher control does not hold)
- Evidence: questions.js:88-105. Measured: only `m3_area` on, grade 3 math. Card pool = `m3_area`. In-world pool = `m2_arrays, m3_addsub, m3_mult, m3_div, m3_round`, all switched off. With every skill off, 9 switched-off skills are still served.
- Problem: `Q.pool` filters by `inWorld` first, then falls back to switched-off skills. The settings screen only warns about "nearest grade" (ui.js:2408).
- Proposal: resolve the allowed set first. If none fit in-world, the game shows a question card with an allowed skill. Never serve a skill that is off. Block "all off" in the dashboard with a message.
- Effort: S-M (five games need the card path) | Depends on: none

### CUR-02 Twelve wrong or missing standard codes
- Type: content | Priority: P1
- Evidence: table in section 4; math.js:93-134, `standard:` fields in ela.js, `standards_lessons.js`.
- Problem: teacher alerts say "This skill measures Indiana State Standard IN 3.M.7", which does not exist.
- Proposal: move codes to `content/standards.json`, one per skill and grade, with 2023 and 2026 sets. Correct the 12 and the 7 weak ones.
- Effort: S | Depends on: none

### CUR-03 2026 math standards start in 2027-28
- Type: content | Priority: P1
- Evidence: IDOE correlation guides (section 4).
- Problem: codes and scope move: grade 1 subtracts within 100 (1.CA.5) and solves problems within 100; grade 2 problems reach 1,000 and time/coins become 2.M.3/2.M.5; grade 3 works to 100,000 and rounds to 1,000; grade 4 multiplies fractions by whole numbers in problems (4.CA.9) and patterns become 4.CA.10; grade 5 gains order of operations (5.CA.11) and the coordinate plane becomes 5.CA.12.
- Proposal: store both sets; the class setting picks one, and the default switches for 2027-28.
- Effort: S for data, plus content under CUR-06 | Depends on: CUR-02

### CUR-04 Questions carry no structure
- Type: architecture | Priority: P1
- Evidence: question keys are `title, speak, body, answers, explain, explainSay, skill, subject, grade, standard, shownAt`; parser results in section 3.
- Problem: the whiteboard shows the wrong work on multi-step items (owner item A7).
- Proposal: the contract in section 3. First add `model` to m5_order, m5_fracWhole, m2_placevalue, m4_mult, m5_mult, m5_fracUnlike, m3_perimeter, m3_area, m5_volume, m5_convert, m4_divrem; then the rest.
- Effort: M | Depends on: none; the whiteboard work depends on this

### CUR-05 No levels and almost no adaptation
- Type: new feature | Priority: P1
- Evidence: section 5 (3.5% / 6.7% / 3.3% shares).
- Problem: strong students grind known skills; struggling students rarely meet the skill they need.
- Proposal: learner model and skill graph in section 5.
- Effort: L | Depends on: CUR-04, CUR-08, accounts and database

### CUR-06 No word problems beyond one-step sharing
- Type: content | Priority: P1
- Evidence: section 3; 12 essential standards untouched or barely touched.
- Proposal: 25 templates per grade in the contract format, five problem structures, two-step from grade 2.
- Effort: L | Depends on: CUR-04

### CUR-07 No data and graph questions, few passages
- Type: content | Priority: P1
- Evidence: Data Analysis 0 standards in all five grades. Grade 1 has no passages; grades 3-5 have 1-4 sentence texts.
- Proposal: graph visuals (bar, picture, line plot) with 1- and 2-step questions; 40 passages per grade.
- Effort: L | Depends on: CUR-13

### CUR-08 Answers are not logged in enough detail
- Type: architecture | Priority: P1
- Evidence: save.js:644-653. Stored per skill only; a grade 2 and a grade 3 result merge. The wrong choice picked is lost.
- Proposal: the attempt row in section 5, sent in batches, with a daily rollup.
- Effort: M | Depends on: accounts and database

### CUR-09 The child can see the level
- Type: bug (against C2) | Priority: P1
- Evidence: remediation.js:309-311 shows the code and "Grades 1–2". `q.grade` also sets the card's `g-low` style (questions.js:319), so an older child on grade 2 work gets the little-kid card.
- Proposal: drop both badges for students; style by reading support or appearance grade.
- Effort: S | Depends on: none

### CUR-10 Items with two defensible answers
- Type: bug | Priority: P1
- Evidence: rates and lines in section 2.
- Proposal: e3_affixes: remove `un` from the noun list, use "a lot of X". e1_ending: never pair x with s. m1_shapes: no square beside rectangle or rhombus in "which one is", and for "what shape" drop rectangle and rhombus when the key is square. e5_evidence: list allowed wrong sentences per passage. e5_tense: add clues ("Every morning this year", "Next week ... `___` for the first time") and remove "walked" and "sings". e1_sight: replace "plan". e1_punctuation: drop "We won the race". e5_affixes: ban vis/spect and over/super pairs.
- Effort: S | Depends on: none

### CUR-11 Grammar and accuracy errors in text
- Type: bug | Priority: P2
- Evidence: "a icy" (ela.js:474,477), "missing letter" (ela.js:365), "The box of mittens reads" (ela.js:773).
- Proposal: a/an helper; "missing letters" when two or more drop; tag subjects `person/animal/thing` and verbs with what can do them.
- Effort: S | Depends on: none

### CUR-12 Answers that give themselves away
- Type: content | Priority: P2
- Evidence: table in section 2.
- Proposal: balance choice length for main idea and theme (key longest in under 40%); compound words from a picture or meaning, not the printed word; "find the word" heard only; more near misses in figurative language; real words as wrong choices for affixes.
- Effort: M | Depends on: none

### CUR-13 ELA banks are small and locked in code
- Type: architecture | Priority: P1
- Evidence: 25 of 40 ELA skills hold 60 or fewer items; section 7.
- Proposal: JSON bank, seeded generators, CI validators, review states (section 6).
- Effort: L | Depends on: none

### CUR-14 Refresher arrives far too late
- Type: balance | Priority: P1
- Evidence: remediation.js:9; about 13 tries (about 370 questions) for a child missing 3 of 4.
- Proposal: 3 of the last 4, worked example first, then lesson, then teacher alert.
- Effort: S now; full version with CUR-05 | Depends on: none

### CUR-15 Only multiple choice
- Type: new feature | Priority: P1
- Evidence: all 151 forms. Blind guessing scores 25-33%, which blurs mastery data.
- Proposal: item types in section 6; number pad and letter tiles first.
- Effort: L | Depends on: CUR-04

### CUR-16 Decimal rounding drops the zero
- Type: bug | Priority: P2
- Evidence: 5.6% of m5_decPlace; "Round 8.025 to the nearest tenth" gives 8. math.js:645-649.
- Proposal: show rounding answers with fixed places, for all choices.
- Effort: S | Depends on: none

### CUR-17 Fraction answer form is inconsistent
- Type: content | Priority: P2
- Evidence: m4_fracAddLike 43.6% unsimplified, 18.2% equal one whole; m5_fracWhole 27% unsimplified; m5_fracUnlike always simplified, 27% improper.
- Proposal: say what is wanted ("in simplest form") at the levels that teach it; show "= 1 whole" and mixed numbers in explanations; drop equal wrong pairs such as 1/1 and 2/2.
- Effort: S | Depends on: none

### CUR-18 Grade range gaps inside existing skills
- Type: content | Priority: P2
- Evidence: section 2, grade fit.
- Proposal: 3-digit add/subtract in grade 2; 4-digit dividends in grade 4; remainders in grade 5; denominators 9 and 12 out of 2023 grade 4 equivalents; primes, rhombus, trapezoid, octagon as higher-level items; decimal compare for 5.NS.1.
- Effort: M | Depends on: CUR-05 for levels

### CUR-19 Pictures do the work, and never fade
- Type: content | Priority: P2
- Evidence: m1_add20 and m1_sub20 always draw filled ten-frames; coins print their value.
- Proposal: full picture at levels 1-2, tap-to-reveal help at level 3, none at 4-5; coins drawn with original head/tail art and no number from level 2.
- Effort: M | Depends on: CUR-05

### CUR-20 Skill switches are per device and per skill only
- Type: new feature | Priority: P1
- Evidence: `settings.skills` is one map for all players.
- Proposal: `standardRule` by class and by student with auto / focus / review / off, grouped by standard.
- Effort: M | Depends on: CUR-01, CUR-02, accounts

### CUR-21 `Q.next({grade})` mixes two grades
- Type: bug | Priority: P3
- Evidence: questions.js:90,111,162: the pool uses `o.grade`, the question uses the player's grade, and the bag key ignores `o.grade`. Cocoa passes it (cocoa.js:884) with the same grade today, so no visible fault yet.
- Proposal: resolve grade once per subject and pass it through.
- Effort: S | Depends on: CUR-05

### CUR-22 Response time includes the read-aloud
- Type: architecture | Priority: P2
- Evidence: `ms` runs from card open to first tap (questions.js:477, `t0`).
- Proposal: log audio length separately; do not judge fluency from `ms` until then.
- Effort: S | Depends on: CUR-08

### CUR-23 The checker cannot run here and cannot spot a wrong key
- Type: architecture | Priority: P2
- Evidence: `tools/check_skills.mjs` needs Node (not installed on this machine) and has no solver.
- Proposal: CI job with Node and the solver approach used in this audit.
- Effort: M | Depends on: CUR-13

### CUR-24 Comma questions are unusable by ear
- Type: UX | Priority: P2
- Evidence: e4_commas sets `speakChoices:false` and its choices differ only in punctuation.
- Proposal: change to "tap where the comma goes"; leave the skill out when the blind setting is on.
- Effort: S-M | Depends on: CUR-15

### CUR-25 Tone and mood are mixed
- Type: content | Priority: P3
- Evidence: e5_tone, ela.js:1002-1031.
- Proposal: ask "What is the mood?" for scenes and keep "tone" for the narrator's attitude.
- Effort: S | Depends on: none

## Bigger proposals: options and recommendation
| Choice | Options | Recommendation |
|---|---|---|
| Learner model | (a) rules only: levels with 8-of-10 gates; (b) Elo with gates; (c) Bayesian knowledge tracing | (b). Few parameters, works per item, runs on a Chromebook. Ship (a) first with the same data, add θ after a few weeks of logs |
| Content store | (a) stay in JS; (b) JSON + generators in the repo; (c) items in MySQL with an editor | (b). It is checked in CI and works offline. Add (c) only if teachers will write items |
| Whiteboard source | (a) better text parsing; (b) structured `model` | (b). Text parsing fails again with every new word problem |
| Where questions are chosen | (a) client; (b) server | Client, with rules fetched at sign-in and answers sent in batches, so weak Wi-Fi does not stop play |

**Order:** 1) CUR-01, 02, 09, 10, 11, 14, 16. 2) CUR-04 with word-problem templates. 3) CUR-13 and 23. 4) CUR-08, 20, 05. 5) CUR-15, 07, 06 to full size.

## Things that are good and should be kept
- Math generators are accurate, with wrong choices built from real mistakes (forgot to regroup, added tops and bottoms).
- Pictures are drawn from the same numbers and always match.
- Speech is handled with care: symbols, fractions and times become words; spelling items never read the choices.
- Every skill has a refresher lesson, and lesson codes match the skill codes.
- Skills take turns, so practice is already mixed.
- Original, warm, seasonal writing with varied names and correct pronouns.
- First-try-only scoring and per-day rollups are the right base for reports.

## Open questions for Michael
1. Should the class switch to the 2026 math standards now or in fall 2027? Recommended: keep 2023 as the default this year.
2. Who can review ELA passages and items? About 2,050 new fixed items plus passages need a teacher's read.
3. May the game suggest a different question grade, with the teacher approving? Recommended: yes.
4. Are typed and built answers welcome in class, given they take longer than choices?

## What I could not check
- No real student data, so difficulty, success rates and every number in the learner model are starting values.
- ELA correctness is one reader's judgement. Regional sounds (dog/log, egg) were not tested with speakers.
- Real audio output was not listened to; speech was checked as text only.
- 2026 grade documents were read through the correlation guides, whose two-column text was cropped by script; confirm wording before publishing codes.
- Social studies and science standards were not researched.
- Emoji shown as clues (e.g. 💅 for "nail") were not checked on a Chromebook.
- Questions per day (30) is an assumption.

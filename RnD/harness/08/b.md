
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
| m1_shapes | 9.8% | Which one is a rhombus? **square** / *rhombus / rectangle | math.js:260, `LOOKALIKE`: a square is also a rectangle and a rhombus (3.G.1 teaches this) |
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
- Coins have the value printed on them (visuals.js:173-191), so "name the coin" and counting never test knowing the coin.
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

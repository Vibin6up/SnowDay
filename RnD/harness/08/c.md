### CUR-01 Teacher skill switches leak in the in-world games
- Type: bug | Priority: P0 (teacher control does not hold)
- Evidence: questions.js:95-112. Measured: only `m3_area` on, grade 3 math. Card pool = `m3_area`. In-world pool = `m2_arrays, m3_addsub, m3_mult, m3_div, m3_round`, all switched off. With every skill off, 9 switched-off skills are still served.
- Problem: `Q.pool` filters by `inWorld` first, then falls back to switched-off skills. The settings screen only warns about "nearest grade" (ui.js:2408).
- Proposal: resolve the allowed set first. If none fit in-world, the game shows a question card with an allowed skill. Never serve a skill that is off. Block "all off" in the dashboard with a message.
- Effort: S-M (five games need the card path) | Depends on: none

### CUR-02 Twelve wrong or missing standard codes
- Type: content | Priority: P1
- Evidence: table in section 4; math.js:112-153, `standard:` fields in ela.js, `standards_lessons.js`.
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
- Evidence: remediation.js:309-311 shows the code and "Grades 1–2". `q.grade` also sets the card's `g-low` style (questions.js:318), so an older child on grade 2 work gets the little-kid card.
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
- Evidence: questions.js:166,173: the pool uses `o.grade`, the question uses the player's grade, and the bag key ignores `o.grade`. Cocoa passes it (cocoa.js:884) with the same grade today, so no visible fault yet.
- Proposal: resolve grade once per subject and pass it through.
- Effort: S | Depends on: CUR-05

### CUR-22 Response time includes the read-aloud
- Type: architecture | Priority: P2
- Evidence: `ms` runs from card open to first tap (questions.js, `t0`).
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
2. Who can review ELA passages and items? About 1,900 new fixed items plus passages need a teacher's read.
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

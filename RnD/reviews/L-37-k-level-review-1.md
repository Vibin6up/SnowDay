# L-37 K level core set: review 1

Branch `worktree-agent-ac02ff907bae427d9`, commit `4e3eef1`. Reviewed: only what L-37 adds on top of the payout branch
(12 files). Run in a fresh clone, graphics launcher, December 23. No code was changed.

## Verdict: PASS WITH FIXES

The build is solid. Every card is spoken, has three large picture choices and gives a second try. No answer key is wrong
in what can be asked today (no letter-sound clips are approved yet). Children in grades 1 to 5 get what they got before.
Four findings must be fixed before the pilot. Finding 1 lets a child score without counting, 2 breaks an owner decision,
3 becomes live when the letter-sound clips arrive, and 4 puts the level in the save.

## Must fix before the pilot

1. **Counting: the right answer is almost always the middle button.** `js/skills/pictures.js:126-127`.
   The wrong numbers are always n-1 and n+1, and the choices are sorted. Over 6,000 draws of `m0_count` ("How many?") the
   right answer was first / middle / last in 0% / 96% / 4%. The exceptions are n = 20. A five-year-old finds "always press
   the middle one" quickly, and the teacher report then shows mastery that is not there.
   Same cause, milder: "what comes next" 0 / 63 / 37, adding 0 / 37 / 63, taking away 51 / 47 / 2.
   *Reproduce:* call `SD.Q.byId.m0_count.make("K", Math.random)` many times and note the index of the correct answer.
   *Fix should achieve:* about one third in each place for all four kinds. Keep smallest-first order, but choose the wrong
   numbers so that both can be below or both above (n+1, n+2 or n-2, n-1). Add a test on the position.

2. **A child at K for ELA does not get first-sound practice in every break (D106).** `js/core/questions.js`, `Q.next`: the bag
   holds one entry per skill, and K has 7 math skills against 2 ELA skills without clips (3 with clips).
   Measured in 400 simulated breaks of 5 questions, subject "both":

   | Math / ELA | Clips | ELA share | Breaks with no first-sound or letter-sound question |
   |---|---|---|---|
   | K / K | none | 22% | 47% |
   | K / K | all | 30% | 21% |
   | 1 / K (a likely pilot case) | none | 22% | 47% |
   | 1 / K | all | 30% | 24% |

   An all-ELA child is fine (0% of breaks without one). Missed sounds do raise the share, but only after a miss.
   *Fix should achieve:* with ELA at K, every break of normal length holds at least one first-sound or letter-sound
   question, and the two subjects get roughly equal shares. Single-question games (fishing, bakery) need the rule counted
   across cards. Children without K must keep today's mix.

3. **Letter-sound questions can have two right answers.** `js/skills/pictures.js:287` (`SAME_SOUND`) and `:302`.
   Seen in 60,000 draws with all clips on:
   - sound /s/ (A19) offers the letter **c** (city, circle)
   - sound /j/ (A10) offers the letter **g** (giraffe, gem)
   - short /i/ (A9) offers the letter **y** (gym)
   - /g/ offers j, /k/ from c offers s, /y/ offers i, /e/ offers y, /w/ offers q and /kw/ offers w. These are defensible
     but unfair: the pair shares a sound or a common confusion.

   Not live today because `index.json` is empty. It goes live the moment clips are approved, so fix it before that.
   *Fix should achieve:* c is never offered with s, g never with j, y never with i or e, q never with w, in both directions.
   Extend the existing generator test with these pairs.

4. **The level is written into the save by Santa's bonus question (D73).** `js/core/questions.js:458` (`Q.bonus`) stores
   `grade: q.grade`, which is now the word "K", in `pendingSync`, the queue meant for the server.
   *Reproduce:* child at K, `SD.Q.bonus({question: SD.Q.next(), place: "santa", visit: "v"})`, answer it. The queue then holds
   `{"type":"answer","place":"santa","skill":"m0_shapes","grade":"K",...}`.
   The line is older than L-37 (it stored a grade number before), but L-37 is what makes it say "K".
   *Fix should achieve:* the queue holds the scrambled code (`Q.code(skill, level)`) and no plain skill id, grade or level.

## Should fix

5. **The voice counts over the child who is counting.** `m0_count` "How many?" (`pictures.js:126`). The spoken parts are "How many
   do you see? Count them.", a pause of 0.45 s, then "8", "9", "10". A child touching 16 balls hears "15, 16, 17" while
   counting. *Fix should achieve:* on this kind the choices are not read out by themselves (or only after a long wait).
   The small speaker beside each number stays.

6. **"Which one starts the same way?" does not say what to compare.** `pictures.js:71`, `line-startsame`. A five-year-old may match
   color or shape. The explanation already says "the same sound". *Fix should achieve:* a line that names the sound, for
   example "Which one starts with the same sound?". Change it before the January recordings.

7. **"egg" for short e.** `pictures.js:212`. Many Midwestern speakers say "ayg", so the word models the wrong sound. It is used as the
   only answer picture for /e/ once clips exist. The nest picture, which shows three eggs, can stand beside it as a wrong
   choice. *Fix should achieve:* no picture question for /e/ until there is a safe word, or at least never egg with nest.

## Small

8. **Spoken but not on the recording sheet:** "Take your time!" (`SLOW_SAY` in `questions.js`) is said to K children who tap too fast.
   After the January recordings it will still be the computer voice. After a hasty miss the code also says "Not quite."
   as its own line. Both need ids.
9. **"Look at the top. Which box has more?"** never says "than the top". The key stays safe, because the right box is always the
   most (or fewest) of the three as well. "Which box has more than the top?" is clearer.
10. **Title and voice differ:** the letter-pair card is titled "Find the same letter." and says "Find the little letter that goes with it."
    The child is not affected; a helping adult may be.
11. **"worm" may be called "snake".** The name is spoken on the card, so this is a picture note only.

## What was checked and is right

- **Fixed lists.** All 41 picture words and pictures were looked at. No blends, digraphs, q or x at the start; c and k
  words are grouped by sound; "house / mouse" and "cat / hat" are kept apart. "Cup" is only used for counting, so
  "mug" does no harm. Letter-name choices avoid rhyming names and look-alikes. A square and a rectangle never appear together.
- **Pictures for counting.** Rows of five, no overlap, no scatter, up to 20. Taking away shows the crossed-out ones last and
  matches the spoken line, including the zero answer.
- **`spoken-lines.md`.** All 115 entries match the code (a test compares them). Wording is short and suits the age, apart from 6 and 9.
  How a real voice says single letters could not be judged: every run used a stand-in voice.
- **Indiana kindergarten standards.** The math codes K.NS.1, 2, 3, 5, K.CA.1 and K.G.1 and the ELA codes K.RF.3, 6 and 7 fit the
  2023 correlation guides. Nothing in the set is beyond kindergarten. K.RF.7 names consonants, so vowel sounds carry a code
  that does not quite cover them.
- **In the browser.** Snowball, snowman and bakery at 1366x768, snowball and fishing at 1180x820 and 820x1180, using touch taps on
  the cards. Smallest targets: answers 191x214, hear-again 104x84, the per-choice speaker 48 wide, home 48x48.
  Hear-again pressed three times in a row restarted cleanly each time. A new card cut off the old card's speech every time.
  The second try disables the wrong picture, says "Not quite. Try again!" and repeats the question; it paid 1 coin.
- **Reading.** Nothing on the card has to be read: the title is spoken, and "Tap your answer." is only a hint.
- **Tap-to-hear.** The builder's page test covers blocked speech, the class setting and no voice at all. It passed here with
  touch taps, including the cover going away.
- **Level hidden.** Not on the card, in the address bar or in request addresses. The save keeps codes for the two levels.
  It also keeps plain skill ids such as `m0_shapes` in `stats.skills` and the daily totals, as for every other grade. The
  code change that D73 asks for in later saving packages must include these ten. Finding 4 is the one plain level word seen.
- **K math with grade 2 ELA.** Only K math and only grade 2 ELA; 35% math, 65% ELA.
- **Grades 1 to 5.** 6,750 seeded questions (all grades, all subject choices) were identical on this branch and on its base:
  same skill, text, answers, speech and saved skill totals. No K file is loaded for them.
- **Missed sounds (D106).** For a K/K child who always misses /m/ and /t/, those two rise from 2.5% to 30% of questions. In the
  first 60 questions after the child gets them right they fall to 10%, then to 3%.

## Declared thin spots, for a January 4 pilot

- **No real voice, Chromebook, iPad or Safari tested:** matters most. Try one real Chromebook and one iPad first, and listen to all 26
  letter names.
- **Server and teacher screens do not accept "K":** blocks the pilot use of K, because a teacher cannot set it.
- **Top bar "Grade 1 · Both" in town:** goes against D60. It is older than L-37 and should be gone by the pilot.
- **No alert after five misses in a row:** acceptable for a short pilot if teachers are told.
- **Nine shape questions:** acceptable for the pilot; they will repeat.

## Test runs

| Command | Exit code |
|---|---|
| `node --test tests/k_level.test.mjs` (17 of 17) | 0 |
| `python3 tools/test_k_level.py` (all four parts) | 0 |
| `npm run verify` (unit tests, smoke, checks) | 0 |

**The delivery memory check:** the builder's claim holds. I ran `tools/smoke.py --only delivery` ten times on this branch and ten
times on main at `09e8c3f`, which has no L-37 code. It failed once, on main ("leak: 2 more geometries after every visit to
delivery"), and never on this branch. Ten runs each are too few to compare the rates, but the failure does not need L-37.

Not covered: a real voice, Safari, a physical touch device, a throttled Chromebook speed, and the accessibility modes with K.

# W-12 child's first-time tutorial: review 1

Commit `e79fbca`, merged locally with `origin/main` (`f930093`) in a fresh clone. Reviewed 2026-12-23. Nothing was edited, committed to the project or merged.

## Verdict: PASS WITH FIXES

The guided path is good: every step is spoken, written and pointed at, and it works with mouse, keyboard and touch. The faults are all off the path: nobody can leave the first-time tour, and it can come back after it should be over. Fix 1 to 3 before the pilot.

## Must fix before pilot

**1. The teacher cannot skip it for a class (D97).** `js/core/town.js`, `tourOn()`; `server/config/settings.php` has no `firstRunTutorial`.
- The game reads the class value correctly (the builder's test passes with a simulated account), but the server does not know the key, so it refuses to save it and no teacher can set it.
- There is also no adult skip on screen (D84), so today an adult has no way at all to turn it off.
- Fix: add a yes/no class setting, default on, so the teacher page can show it and the class configuration sends it. Test it through the real server, not only a simulated account.

**2. A child cannot leave the first-time tour, and playing does not end it.** `js/core/firstrun.js:89` hides the ✕ unless it is a replay; `:62` counts a started game only at step 3.
- Reproduce: new child, tap "Let's go!", then start Sled Hill, leave, start Hot Cocoa, leave. After each game Fox is back with "Walk with me to the lodge." The save still says step 1.
- The card, faded buttons and hidden place pins return on every town visit until the child obeys. Other buttons do work, so it is not a lock, but a fifth grader who knows the game is nagged without end.
- Fix: a way out in the first tour too (for example the ✕ from the second step, or after the first town visit), saved as done. Starting any game by oneself should move on to "You did it!" or end the tour.

**3. "Show me around again" in the middle of the first tour leaves the first tour unfinished.** `js/core/firstrun.js:37` (a replay saves nothing), `js/core/town.js` `#tmTour`.
- Reproduce: at "Walk with me to the lodge", open the Map. The button is visible. Tap it, stop the replay with ✕, reload. The save still says `{v:1, step:1}` with no `done`, so the first tour is still due.
- Reproduced with ✕. From the code, finishing the whole replay has the same result, because `keep()` returns early: the child would do the tour twice.
- Fix: while the first tour is unfinished, hide that button or make it restart the first tour; finishing or stopping it must save `done`.

## Should fix

**4. The first decoration is missing.** D84 says to keep the "first game, first coins and first decoration". The game pays the first coins (19 in the test run), but no gift or decoration follows. Build it, or have the owner agree to leave it out of the pilot.

**5. Safari speech needs a real iPad or iPhone.** `js/core/firstrun.js:93-97`; `js/core/audio.js` `A.say` speaks from a 40 ms timer.
- The unlock runs inside the "Let's go!" tap, which is the right idea. But "Hi! I am Fox..." is requested before that tap, so the first line may be silent there. 🔊 also goes through the timer.
- Not verified: no Safari here. The ring and hand still show what to tap.
- Fix: test on a device. If the first line is silent, unlock speech on the title's player tap.

**6. A Brain Boost can interrupt the tour.** `js/main.js` play-time update. With the default 180 s limit, a child who waited on the first step got the Brain Boost chooser. The tour waits and resumes (tested), but a slow six-year-old is sent to choose among games mid-lesson. From the code, a Brain Boost game started at step 3 also counts as "started a game". Fix: hold the timer while the tour is showing, with a sensible upper limit.

**7. Phone width, 390 px.** The Map close button is 41 px wide (`#tmClose`), under 48. Map labels overlap heavily and the sound button covers the grade chip. The cocoa target itself is clear: 118 x 73 px, on top and ringed. Fix the close button and labels.

**8. The lodge is seen only from outside.** Fox says "You can shop here!" while the "enter" card is hidden (`firstrun.js:147`), so the child is never shown how to go in. A short line such as "Tap Yes to go in" on a later visit, or letting the card stay, would teach it.

## Small

**9.** "Play!" on the last card only closes it (`firstrun.js:182`). A child may expect a game. "OK!" or "Bye, Fox!" is clearer.

**10.** After "Let's go!" there is no ring for about 1.8 s while the camera turns, and Enter does nothing in that time. The spoken line already says "Tap the gold ring!".

**11.** If the tour file fails to load and the child then plays a game, `needsTour()` is false from then on: that child is never offered it, except from the Map. From the code, not run.

**12.** Any place tapped on the Map moves the tour on, also a locked one (`firstrun.js:137`). No dead end: Fox then points to the cocoa stand.

**13. At merge:** regenerate `server/words.json` as the builder says. `export_words.py --check` exits 1 without it and 0 after it.

## As a teacher

- **Without reading:** every step is doable. Each has a spoken line, a ring and a hand. "Show me" came after 10 idle seconds and does the step.
- **Wording:** short and plain, right for grade 1 and not babyish for grade 5. The missing exit (2) is what will annoy grade 5.
- **What it teaches:** the Map, fast travel and starting a game are done by the child. The lodge/shop is only pointed out (8).
- **Wandering off:** closing the Map, saying No, the closet, the lodge, a Brain Boost, the title and a reload at each step all resume sensibly. Leaving the cocoa game early counts, so losing cannot trap anyone.
- **Replay from the Map:** present and working, and it can be stopped.
- **Existing saves:** a child with coins, items, plays or places seen is not sent through it. That is right; they can use the Map button. A child who has only a name and a look gets it, which is also right.

**Length,** tapping at once, 1366x768. Times include the front-door scene of about 6 s.

| Step appears | Seconds |
|---|---|
| Hello | 6.3 |
| Walk to the lodge | 9.2 |
| Lodge | 18.5 |
| Open the Map | 21.6 |
| Tap the cocoa | 22.4 |
| Say Yes | 23.8 |

The cocoa game then took 73 s of play. My estimate for a child who listens to each line is two to two and a half minutes in all, well under the five-minute limit.

## As a tester

- **Target sizes:** at 1366x768 (mouse), 768x1024 and 390x844 (touch only), every target of the tour is at least 48 px. The ring was on the right thing, uncovered, at every step.
- **Speech:** requested at each step, and the old line is cancelled first. With sound fully off nothing is spoken, the text stays and the steps still advance (lodge step 4.7 s). Turning off only "Sound effects" does not silence Fox; that is how the game's read-aloud already works.
- **Memory:** 13 start-and-stop replays: page nodes 1431 and listeners 132 throughout; geometries 247, then 250 and flat; heap 11.2 to 11.9 MB and flat.
- **Frame rate:** 59 to 59.5 with the guide, 60.2 without. Graphics launcher, processor slowed 4 times. This is not a real Chromebook.
- **Save:** W-12 adds only `townSeen.tour` (`{v, step}`, then `done`). It survives reload.
- **Levels and grades:** Fox's lines and the save additions reveal none. The old "Grade 1 · Both" chip is still on the town screen, against D60. W-12 did not add it.
- **Console:** no errors in any run.

## Test runs

| Check | Exit code |
|---|---|
| `tools/test_firstrun.py`, run 1 / run 2 | 0 / 0 |
| `npm run verify`, run 1 | **1** |
| `npm run verify`, repeat | 0 |
| `npm run verify`, plain main | 0 |
| `npm run build` | 0 |
| `python3 tools/ci/secret_scan.py` | 0 (0 findings) |

The `verify` failure is **not** the builder's skating payout, which I never saw. It was in the smoke stage: "delivery: leak: 2 more geometries after every visit". The other browser test was running at the same time. The delivery stage then passed 3 of 3 alone on this branch and 3 of 3 on main, and the traces name only `engine.js`, `hub.js` and `delivery.js`. It looks like an occasional failure unrelated to W-12, but I did not find its cause.

## Do the open items matter for January 4?

- **Class switch not wired: yes.** D97 promises it (finding 1).
- **Phone overlaps at 390 px: not in the classroom,** which uses Chromebooks and tablets. They matter for iPhones at home (D105), so fix them soon after, or before if time allows.
- **The sign hides the child after the cocoa game: no.** Cosmetic. The message, its button and the Map stay visible, and the child can walk away.

## Not verified

Real Safari, a real Chromebook, real children, and a signed-in child against the live server.

# L-10 Workspace, first version: independent review 1

Commit `2655804` (branch `worktree-agent-af7d828357fe36492`) against `origin/main` `abbe547`, in one fresh clone.
Screenshots: `RnD/harness/phase2/L-10/review1/`. Browser: headless Chrome with the graphics launcher.

## Verdict: PASS WITH FIXES

The design answers what the owner asked for, and answering from it counts correctly. Three faults must be fixed before
merge: pictures too small to read on a Chromebook, a lost style file that breaks the board for the session, and dead switch access.

## The owner's four complaints

| Complaint | Result | Evidence |
|---|---|---|
| "does not open well enough in many places" | Partly | It opens full screen in all nine games, Santa's question and the refresher; but one lost style file leaves it open and invisible (finding 2). |
| "the math shown doesn't match the problem" | Met | Nothing is drawn for the child: every skill in the skill list opened with an empty board, and the grids start empty. |
| "hard to use a touch pad ... text box tool to type?" | Met | Typing anywhere, typed grids, number keys and click-to-draw all worked with real key, mouse and touch events. |
| "full screen, question at the top clearly, plenty of room, answer options on it" | Partly | At 1366x600 the work area is 1,216 x 421 px for a two-line word problem (670 x 380 beside a passage) and the answers sit below it; but number lines shrink to 7 px labels (finding 1), equations are cut on upright screens (4), and answers vanish while the number keys are up on upright screens (5). |

## Must fix before merge

**1. Pictures are too small to read on a Chromebook.** `css/workspace.css:63` (`.ws-pic.small{ width:200px }`), chosen in
`js/core/workspace/workspace.js:388`; `fitPic()` at 460 can only work inside that width.
- Reproduce: 1366x768, `m3_round` ("Round 904 to the nearest 100"), `m3_fractions` ("What fraction is at the dot?") or `m1_coins`; press Board.
- Smallest label: 28.8 px on the card, **6.8 / 7.8 px** in the workspace; coins 22.4 px on the card, 7.2 px in the workspace.
  Same at 1366x600 and 1024x768 (and `m3_round` at 844x390). Upright sizes are fine (14 to 34 px).
- Tapping the picture enlarges it, but nothing on the page says so.
- Shots: `cut-m3_round-1366x768.png` beside `cut-m3_round-1366x768-card.png`, `cut-m3_fractions-1366x768.png`, `world-sled.png`.
- A fix must achieve: when the board opens, every picture question can be read without a further tap, with labels no smaller than the card's own rule (`LABEL_PX`, 11 px, in `questions.js`) and preferably near the card's size.

**2. If the small style file fails once, the board is broken for the whole session.** `js/core/whiteboard.js:24-29` and `:79`.
- `open()` only asks whether `SD.Workspace` exists. If `workspace.js` arrived and `workspace.css` did not, the board opens without styles, behind the game, and the style file is never asked for again. The silent fetch 1.5 s after the first question can cause this before the child presses anything.
- Reproduce: answer 404 for `css/workspace.css`, show a card, wait 2.5 s, press Board. `isOpen()` is true, position is `static`, no message appears and only a stray Check button shows. Unblock the file, close, press Board again: still broken.
- While it is "open" it takes every key. By the code (not run), in a game's own scene it would also hold the game paused.
- Shots: `css-lost-1.png`, `css-lost-2.png`.
- A fix must achieve: the board counts as ready only when both files are in; otherwise the child gets the existing "did not open" message, the game goes on, and the next press tries the missing file again.

**3. Switch access stops working while the board is open (a regression).** `js/core/whiteboard.js:120-124`.
- The key handler stops every key before the scanner sees it, and the scanner keeps highlighting the hidden card buttons.
- Reproduce: `access.switchScan` 1500, card up, press Board, then Space or Enter. No answer is given and nothing visible is highlighted. The same steps on `main` answer the question.
- The scan list never contains Board or Back, so a helper has to open it, and a switch user then cannot get out.
- Shot: `scan.png`.
- A fix must achieve: with scanning on, a switch press with the board open always does something visible, and the child can always answer or leave.

## Should fix

**4. Equations are cut off on upright screens.** `css/workspace.css:18-21` with `:94`; the 40-character limit at `workspace.js:385`.
`.ws-eq .big` never wraps and is never fitted. `m5_convert` is cut at 768x1024 and 390x844; `e5_morphology` and `e2_contractions` are cut at 390x844. The part cut off can hold the "?" box.
Shots: `cut-m5_convert-768x1024.png`, `cut-m5_convert-390x844.png`, `cut-e5_morphology-390x844.png`. A fix must achieve: the whole equation is visible at every size.

**5. The answers disappear while the number keys are open on upright screens.** `css/workspace.css:99`. Also on a 768x1024 tablet, which has room for both. This goes against the owner's words about seeing the answer options with the work. Shots: `tablet-up-typing.png`, `phone-up-typing.png`. A fix must achieve: on a tablet at least, answers and keys are visible together; on a phone, an obvious way back to the answers.

**6. A slow connection freezes a moving game with no sign.** `js/core/whiteboard.js:78-85`. With `workspace.js` delayed, 4 s after pressing Board in the sled game the game stood still and nothing on screen said why; there is no time limit. Shot: `slow-load.png`. A fix must achieve: a visible "opening" sign at once, and a limit after which the game goes on with the message.

**7. A picture question can leave a non-reader at a dead Check button.** `workspace.js:411`, `:442`. When the card waits for "tap to hear" (class setting `questionVoice` = "tap", or a browser that has not spoken), the big speaker is on the card but not on the board. The child picks, Check stays grey, and nothing explains it. Shots: `k-tap-card.png`, `k-tap-stuck.png`. The speaker at the top does clear it. `test_workspace.py` hides this by pressing the speaker for the child. A fix must achieve: the same unmissable "tap to hear" prompt inside the board.

**8. A slow press crosses out the answer instead of choosing it.** `workspace.js:399` (550 ms). A 0.7 s touch on the right answer struck it through and left Check grey. Young children often press that long. The crossed-out state is not in the button's spoken label either. Shot: `slow-tap-crossed.png`. A fix must achieve: a slow press by a five-year-old still chooses, and crossing out is deliberate and announced.

**9. Extra-large print does not enlarge the question.** `workspace.js:457`, `css/workspace.css:117-119`. The title is 30 px in the board and 40 px on the card in that mode; answers grow (28 to 36 px). Shot: `mode-xlarge.png`. A fix must achieve: the question grows with the child's print setting.

**10. On a phone held sideways, a helper chart covers the question and the speaker**, and its lower rows are cut (they need scrolling). `workspace.js:480` asks for a place below the header; the chart ends up at the top of the window (8 to 208 px). Shots: `chart-mult-844x390.png`, `chart-hundreds-844x390.png`. A fix must achieve: the question stays readable with a chart open at every size.

**11. `tools/test_workspace.py` misses findings 1 to 10.** It blocks only the script file, never the style file; its picture check looks at cut-off and target size, not label size; its size checks use one word problem, one passage and one picture; it never opens a chart, uses scanning, or changes print size. Coverage lost with `check_whiteboard.py`: charts and board together, extra-large print, 150% zoom, and chart plus board in games, plus the check of charts on the plain card, which this package still lays out. The set-up arithmetic checks are rightly gone. A fix must achieve: the new test fails on each must-fix above and regains chart, extra-large and zoom layout, on the card and in the board.

## Small

**12.** The cross icon beside "Not quite." is white on nearly white, so it looks like an empty circle (`second-try.png`, `wrong-explained.png`).
**13.** At 390x844 a grade 5 passage (`e5_evidence`) shows 227 of 382 px; it scrolls, but the hidden part has no sign (`read-g5-390x844.png`).
**14.** Time in the board is added to the answer time with no limit (`Whiteboard.spent()`), so a board left open counts as thinking time. Settle this with the package that measures active time.
**15.** In cocoa's "put in the marshmallows" orders the board offers four answers where the game itself offers none (`js/games/cocoa.js:1129`). Not a hint to the right one, but easier than the game's task. An owner choice.
**16.** Answer text is about half the card's size at normal print (28 px against 55 px). Readable; noted because the brief asked.

## What was checked and holds

- **Counting.** Builder's test, run twice by me: in all nine games a right pick paid the first-try amount, a wrong one paid nothing, and each was recorded as picked. Card second try matched the plain card. In my own run three quick presses of Check recorded one answer, and closing after a wrong try kept that try.
- **Closing without answering.** In the five scene games, 20 open/close cycles changed no coins, records, streaks or canvases, and the game was unpaused afterwards. In the four card games this rests on the builder's single close and reopen. On a card, 21 cycles left page elements, canvases and listeners unchanged.
- **Sound state** was read, not listened to: the scene games that play ride or wind sound set it again every frame.
- **Order.** Same question and same choices in the same order in the five scene games.
- **Timers.** I found no countdown on questions. In scene games the clock stands still under the board (0.0 s in 5 s), so a child can think as long as they like but gains no coins by it. The Brain Boost clock was not run; by the code it counts only unpaused town time. The wait after rushed answers holds in the board.
- **Working a problem.** 948 - 915, 34 x 27, 1,368 / 4 and 3.4 + 0.75 by keyboard only and by touch only (builder's test); I looked at three of the resulting pictures. Work survives Back and turning the screen.
- **K picture questions.** The Board button there is acceptable: drawing helps counting, only drawing tools show, and a pick is meant to be spoken (by the code). "Draw here." and the button itself are not spoken. Finding 7 is the condition.
- **Reading questions.** The passage sits beside a notes area, with cross-out. Useful enough for a first version.
- **Blind mode.** Hiding the board is right: that mode answers by voice and spoken choices.
- **Other modes.** High contrast darkens ink and outlines, the dyslexia font carries over, and calm and colorblind modes showed no problem.
- **Honesty.** No level, standard code or skill id on the board in the builder's sweep; I saw no hint toward the right answer.
- **Pick hooks.** The five follow one contract, and no other game needs one. `questions.js` is unchanged.
- **Syntax.** No lookbehind anywhere in `js/`, and a search of the new files found nothing newer than iOS 15.4. Keeping this loader in a merge conflict is right.
- **Inputs** are 28 px, so no zoom on focus.

## Not verified

- A real iPhone or iPad. For reading questions the text box is focused on pointer-down; Safari may not raise its keyboard until a second tap. Try it on a device.
- A real on-screen keyboard over the page.

## Commands
All in the fresh clone, graphics launcher on:

| Command | Exit |
|---|---|
| `python3 tools/test_workspace.py` (run 1, run 2) | 0, 0 |
| `python3 tools/test_k_level.py` | 0 |
| `python3 tools/test_payouts.py` | 0 |
| `npm run verify` (one run; the skating fault did not show) | 0 |
| `python3 tools/export_words.py` | 0 |
| `npm run build` | 0 |
| `python3 tools/ci/dist_size.py` | 0 |
| `python3 tools/ci/secret_scan.py` (0 findings) | 0 |

My own size sweep opened every listed skill at grades 1, 3 and 5, two questions each, at six window sizes.
Loaded on demand: 52,363 bytes (40,879 script, 11,484 styles), as the builder says.
First load: the built copy's scripts and styles together are 3,259,513 bytes on main and 3,258,516 bytes here, and here that
includes the two on-demand files. So the first load did go down, by about 50 KB. I did not reproduce the builder's exact
3,187,945 and 3,133,518 figures.

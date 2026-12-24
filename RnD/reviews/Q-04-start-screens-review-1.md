# Q-04 start screens: review 1

Reviewed `e1c8b0f` merged with `origin/main` `35b9199` (clean merge). Graphics launcher, headless Chrome 159. My scripts:
`RnD/harness/phase2/Q-04/review1/` (`probe.py`, `variants.py`, `missing_game.py`).

## Verdict: PASS WITH FIXES (2 must fix, 4 should fix, 6 small)

The screens themselves are good: calm, readable, focus on the button, no requests after they show. The auto-reload cannot loop
and never fires once the title is up. But the check now stops a game that runs today.

## Must fix before merge

**1. One missing file that the game can do without now ends the whole game.** `js/boot/check.js:112-115` (also `:121`).
Any of our script or style files that fails twice gives SD-LOAD and nothing runs. With the same file missing, `main` plays.
- Reproduce: `probe.py onefile`, on the branch and on `main`. A 404 for `js/games/bakery.js`, `js/core/voice.js`,
  `js/core/whiteboard.js`, `js/core/achievements.js` or `css/access.css`: on `main` title and town come with no page error; on the
  branch SD-LOAD every time.
- `missing_game.py` on `main`: without `bakery.js` the other 8 games are listed and Sled Hill starts. With a web page in place of
  `bakery.js` too (one SyntaxError, the rest plays).
- Who gets it: a class whose web filter blocks one address, or a bad upload of one file. "Try again" cannot help there.
- A fix must: keep the one automatic second try. After it, stop only when the game cannot start or cannot be used: `SD.App` is not
  there at DOMContentLoaded, or a file from a short named list of essentials (such as `css/style.css`) is missing. Otherwise
  start, with a line for the grown-up (SD-LOAD) on the title card. `test_boot.py`'s `load` case demands today's behaviour for
  `sled.js` and `town.css`, so it needs changing, plus a case "one game missing: the rest plays".

**2. A damaged or replaced file says "This device needs an update", with no button.** `js/boot/check.js:121`.
Every SyntaxError without a `<` in its message becomes SD-OLD, although the browser has just passed the age test.
- Reproduce: `probe.py syntax`. `sled.js` cut in half, a plain-text page "Access denied by policy", and a JSON answer: all three end
  in SD-OLD, button: none. Only an HTML page gives SD-LOAD.
- Result: the teacher is told to update a current Chromebook, and the child has no way on.
- A fix must: once the feature test has passed, use SD-LOAD with Try again (its adult line may add "or the browser is too old").
  Keep SD-OLD without a button for the feature test only. With fix 1, a damaged optional file must not stop the game at all.

## Should fix

**3. A hanging `check.js` leaves a blank page (the builder's gap).** `index.html:8, 16-17`. Not must-fix: any hanging style or
script in the head did this before, but this adds one more such file, and it is the first.
- An inline timer is the wrong tool: the build refuses inline scripts and the content policy blocks them once enforced.
- Fix, tried by me on the built copy with the policy enforced (`variants.py`, variant C): keep the order "noscript, bootlate style,
  `#bootPlain`, then the `check.js` tag, then the four stylesheet links" at the top of `<body>`, not in `<head>`. When `check.js` hangs,
  the SD-PAGE text and its link were painted (picture taken at 15 s). Also passed: normal start, no policy violation, SD-3D, town.js 404, style.css hanging.
- CSS text on `html::before` in the head (variant B) did not help: the browser gave no picture there.
- Add this case to `test_boot.py`. Only Chrome was tried; Safari's painting is not verified.

**4. A short busy spell (13 s tried; the rule needs about 8) gives the plain look for the rest of the visit.** `js/boot/notes.js:60-69`.
- Reproduce: `probe.py hiccup`. A busy computer for 13 s: "auto" becomes "low"; 25 s after it is over the game runs at 60 fps and is
  still "low", no effects. The engine's own "auto" climbs back; this switch turns that off.
- Undo exists only for the teacher: picking Automatic (already shown as chosen) brings it back, and it works. The SD-SLOW line
  stays on the title card even then. A child cannot undo it.
- A fix must: return to "auto" after a lasting fast spell (at most once or twice a visit, so it does not swing), and clear the line.

**5. The 30 s rule counts finished files, and the clock runs while the lid is shut.** `js/boot/check.js:93-104`.
- Slow links are fine: with gzip, no false alarm at 3000, 400, 150 or 80 kbit/s (title after 6, 34, 88, 165 s; longest gap between
  finished files 0.9, 4.7, 11.1, 24.8 s). By that trend it would trip at roughly 65 kbit/s and below. HTTP/2 was not tried.
- Lid shut or tab asleep for over 30 s while loading: the first tick after waking reloads at once, or shows SD-LOAD if already
  reloaded (`probe.py lid`, clock stand-in). It cures itself when the files arrive, so it is an alarm, not a dead end.
- A fix must: treat a tick that comes more than about 5 s late as sleep, and restart the 30 s from there.

**6. "Tap for sound" covers the game's name on an upright phone.** `js/boot/notes.js:41`. At 390x664 it lies over "Snow" in the
logo, right under the game's own sound button (`probe.py sound`). At 1366x600, 768x1024 and in the town it covers no control.
Put it inside the title card in that layout.

## Small

7. `check.js:16` says iPads need iOS 15.4; the test at `:109` admits Safari 14.1. 15.4 is the project's promise
   (`tests/apple.test.mjs`). Admitting more is the safe side; correct the comment or the docs so the two agree.
8. `notes.js:12`: "Kindergarten questions" stands on a screen children see, against the rule on grade levels. "Some questions are only
   read aloud" says the same. `test_boot.py` (`sound`) demands the word.
9. `notes.js:32`: any key counts as a tap, also Shift. With working sound no false notice came; where sound is held back until a real
   tap, a lone Shift or Escape could show it early.
10. Speed lap: SD-SLOW can change the look in the middle of `?perf=lap`; the report then says "Automatic, plain look" with no reason
    (`perf.js:59`, by reading). `&hold=1` is safe. Skip the switch during a lap, or name it in the report.
11. `index.html`: `#noThree` can no longer be seen in practice; its text is a second, older version of SD-3D.
12. With right-to-left forced, the "!" moves to the front of the last line. Add `dir="ltr"` to the card. Nothing else breaks.

## Answers to the questions asked

- **Oldest browsers admitted:** Chrome and Edge 87, Safari 14.1 (iPadOS 14.5), Firefox 77 (from the features tested: CSS `inset` and
  `replaceAll`, known release versions, not old browsers run here). Current Safari has both. Below that the layout really breaks:
  `inset` is used about 30 times in the styles and scripts. ChromeOS before 87 is turned away.
- **Reload:** one, only before the title is up. The second load counts as a reload, so it stops there. No play or waiting save can
  be lost, because nobody has played yet. "Try again" and "back online" also act only from a stop screen.
- **SD-NET:** never during play. With the network cut on the title, the town still opened, no card, no reload. It shows only when a
  file fails while the device says it is offline.
- **SD-SLOW:** not at 4, 6 or 10 times slowed processor, through loading, title and town. At 20 times it came in the town (8 fps), rightly.
  Hidden tabs are left out (by reading). A look the teacher chose stays.
- **Saves:** storage blocked and storage full pass in `test_boot.py`; the stored save was unchanged. The new files write only a
  cookie that is removed at once, and `SD.Diag` notes that stay on the device.
- **Privacy:** no request in the 4 s after SD-LOAD and SD-3D. Read-aloud uses only a voice on the device, and no button otherwise.
- **Sound unlock:** the button calls the same `A.unlock()` as every other button; calling it twice does no harm.
- **Upright phone, double text size:** scrolls, no sideways scrolling.

## Not verified
Real iPad, Chromebook, old browser or school policy; the read-aloud button (this browser has no voices); Firefox; the sound button
together with the first-time tutorial (by the style files the tutorial card lies above it); a real shut lid; HTTP/2.

## Runs
| Check | Result |
|---|---|
| npm run build | exit 0 |
| secret scan | exit 0, 0 findings |
| dist_size | exit=0 1s |
| verify | exit=0 136s |
| boot1 | exit=0 296s |
| boot2 | exit=0 276s |
| bootdist | exit=0 302s |
| apple | exit=0 102s |
| crash | exit=0 74s |
| firstrun | exit=0 1016s |
| tabs | exit=0 152s |
| release | exit=0 54s |

boot1 and boot2 are the two runs on the source files, bootdist the run on `dist/snowday`. verify ran after the build.

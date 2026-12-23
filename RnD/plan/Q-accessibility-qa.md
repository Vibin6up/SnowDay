# Workstream Q: Accessibility, compatibility and quality assurance

## Goal
Any child can start, play, answer, shop, decorate and join friends with whatever they use: trackpad, touch, keys, one
switch, a gamepad, listening only, or a wheelchair-using character (D20). Nothing a child earned is lost to a full disk, a
second tab or a damaged save. When something fails, the child sees a friendly screen, never a blank one. Every change is
checked by machine at 1366x600 before it ships and on Michael's three Chromebooks at each stage. Target: WCAG 2.2 AA.

**What the pilot needs (D55).** No pilot student uses a switch, screen reader, magnifier or speech device, so no
accessibility package gates January 4. The packages that should be live by then are safety ones: **Q-03** (saves), **Q-04**
(no blank screens), **Q-05** (readout), plus the paper of **Q-06, Q-09, Q-22**. Everything else keeps its normal stage.

**Ownership.** F foundation, G games/economy/audio, L learning core, M multiplayer, P platform/dashboards, W world, A
visual/UI (and the art workstream; A's file did not exist when this was written, so its packages are not numbered). Each
package says **Build** (who writes the feature) and **Q adds** (the rule and check). Work built elsewhere is not counted here.

**Hours** are a build agent's own time including test runs, the same basis as files L and P. F, M and W use larger units, as
P's plan notes. They are rough estimates, not measurements. Michael's time is listed separately.

## Work packages

### Q-01 Test driver that cannot pass a broken run, and safe-keeping of the audit scripts
- Stage: S0
- Covers: QA-03 (item 7, "extra driver need"), ARCH-07, D14
- **Build: Q**, alongside F-02 (which owns Node, unit tests, the basic smoke run and `shot.py`'s built-copy mode). What changes:
  - **First, before temporary storage is cleared:** copy `/tmp/claude-1000/s/487352783984/scratchpad/14/` (`lib.py`, `mm.py`,
    `games.py`, `rob.py`, `kb.py`, `k2.py`, `flow.py`, `t.py`, `cb.py` and the `.json` step files) to `RnD/harness/14/`. The
    other audits have a folder there; 14 does not. `mm.py` contains the teacher PIN: read it from a fixture when porting.
  - Fix ways `shot.py` can report success on a broken run: `[console.error]` lines do not fail it; a `waitFor` timeout prints
    and still exits 0; output stops at 150 lines (write a full log and a JSON result); the error hook is only injected by the
    built-in server (use `Page.addScriptToEvaluateOnNewDocument` when a `url` is given).
  - New steps: `assert`, Shift+Tab and Ctrl keys, two-finger and pen input through `Input.dispatchTouchEvent`, reload, offline,
    second tab. New options: seeded random before any game script, frozen date, reduced motion, contrast.
  - `tools/qa/run.py <suite>`; fixtures with invented names only, because repository and test pictures are public.
- Files touched: `tools/shot.py`, new `tools/qa/`, `tests/fixtures/`
- Depends on: F-01, F-02 (agree one owner for `shot.py` edits: suggested F-02 first, then this)
- Size: 1.5 h, Opus
- Done when: a deliberate `console.error`, a failed `waitFor` and a thrown error each exit 1.

### Q-02 Failure drills and full play-through of all nine games
- Stage: S0
- Covers: QA-03 (1, 6, 7), COMPAT-05, ARCH-15, GA-13, PERF-19
- **Build: Q.** F-02 starts and quits each game; F-03 runs GitHub. Q adds suites to that same workflow:
  - Play-through: each game from start to `finish()`, results closed, coins equal before and after returning to town.
  - Drills: WebGL off, context lost and restored in town and in a game, offline after load, reduced motion, CPU slowed 4x, one
    updater that throws, F-06's "paused 60 s with no window" watchdog.
  - Chrome on every push; Firefox nightly and before release. From F-15 on, run against the built output.
- Files touched: `tools/qa/games.py`, `tools/qa/drills.py`, `.github/workflows/`
- Depends on: Q-01, F-02, F-03; drills go green after F-06 and Q-04
- Size: 1.5 h, Opus
- Done when: the job is green on `main`, and a branch that breaks one game turns it red and names the game.

### Q-03 Save guard: missing pieces and the test set
- Stage: S0 (S2 for sync cases)
- Covers: COMPAT-10, ARCH-04 (quick part), D36, D38, PLAT-06
- **Build: F-07** (copy of unreadable text, last-good copy, grouped writes, "can't save" message). F-07 does **not** mention
  the points below, so **Q builds them** right after it, in the same file:
  - Two tabs: one tab holds the pen. The second shows "Snow Day is open in another tab" with **Play here instead**; the first then
    locks, and the new one re-reads the save before it may write. (Today a stale tab erased a new player and 9,999 coins.)
  - `players` that is not a list counts as damaged too. Entries that are not objects are skipped, not turned into "Player".
  - If the safety copy cannot be written, write nothing at all. `persist()` obeys `canSave` and returns success.
  - The "Not saving!" badge stays until a write works. Session saved on `pagehide`. Importing a backup keeps the old save first.
  - No trimming of daily history yet (Conflicts 4).
  - Fixtures: v1, settings v2 and v3, current, cut off at five points, not a list, junk entries, disk full at load and mid-session,
    storage blocked, two tabs in both orders, 30 players, a 180-day heavy player. Each release adds its own save.
  - S2 fixtures with P-09 and P-22: sync cut halfway, same batch twice, grade changed while offline, first sign-in (look kept,
    coins reset, badge given).
- Files touched: `js/core/save.js`, `index.html`; `tools/qa/saves.py`, `tests/fixtures/saves/`
- Depends on: F-07, Q-01; P-09, P-22 for S2
- Size: 1.5 h, Opus (S0) + 0.5 h (S2)
- Done when: every fixture ends either fully loaded or with the original text still stored, and never a silent failure.

### Q-04 Friendly screens for "no 3D" and "browser too old"
- Stage: S0
- Covers: COMPAT-01, COMPAT-02, COMPAT-03 (boot check), ARCH-14
- **Build: F-06** for context loss and crash return. **Q builds** the no-WebGL card, which no other plan has:
  - Wrap renderer creation (`engine.js:10`), set `E.ok=false`, stop `main.js:84` safely, show the existing `#noThree` card: "Try
    closing other tabs or restart. Tell your teacher: code GL-1", with Reload.
  - Test for the WebGL version the engine needs. After F-21 that is WebGL 2, so the card also covers old graphics chips.
  - "This computer needs an update" check in plain old JavaScript, before any other script.
  - Added rules for F-06: no game may start while the picture is lost (today the Sled Hill countdown runs on an invisible hill);
    resume with "3, 2, 1"; never show technical text; cards work without the 3D engine.
- Files touched: `js/core/engine.js`, `js/main.js`, `index.html`
- Depends on: Q-01, F-06
- Size: 1 h, Opus
- Done when: Q-02's drills show a readable card each time, and coins are equal before and after a forced loss.

### Q-05 On-screen performance readout: requirement and acceptance
- Stage: S0, before any device test (S5 adds multiplayer lines)
- Covers: QA-07, ARCH-05, D18, D35, MP-M7 (readout list)
- **Build: F-09** (readout, scripted lap, copy report). **Q adds** to its requirement:
  - Text 16 px or larger, collapsible, covering no control at 1366x600.
  - A **30 fps verdict** (D35): share of the last 60 s at 30 or above, green tick or amber exclamation mark, not colour alone.
  - Seconds from "Yes" to playing, save status, error count and the last 50 errors in the report.
  - Opened only by the address option or teacher switch, never by a gesture children could find.
  - Check: numbers match `renderer.info`, report holds no fixture name, and the readout costs under 0.5 ms a frame.
- Files touched: `tools/qa/readout.py`
- Depends on: F-09
- Size: 0.25 h, Sonnet
- Done when: the check passes and Michael can read each value and paste a report into a message intact.

### Q-06 Home test for three student Chromebooks
- Stage: S0 to write; repeated at the end of every stage
- Covers: QA-02, QA-01 (Must tier), COMPAT-08, D18, D35, D36
- **Build: Q** makes a one-page printable sheet. F-09's lap measures speed hands-off; this sheet covers what only a person can
  see. F-31 schedules the rounds, P-15 adds the sign-in rehearsal, M-25 the multiplayer script. Draft:

| # | Do this on each Chromebook | Write down | Good result |
|---|---|---|---|
| 1 | Settings > About ChromeOS. Unplug. Close other tabs | model, version | 90 or newer |
| 2 | Open the game with `?perf=1`. Time it with a phone | seconds to the title | no blank, no error |
| 3 | Run the scripted lap (about 6 min), press Copy report | report saved? | steady 30 or more |
| 4 | Make a player. Listen | did it read aloud? | speaks after the first tap |
| 5 | Walk 30 s each by trackpad, finger (if touch), arrow keys | fps, stutter | steady 30 or more |
| 6 | Map > Sled Hill on all three together, then Snowball | seconds from Yes to playing | no long freeze |
| 7 | Answer 5 questions, one wrong on purpose | anything cut off? | Next visible without scrolling |
| 8 | Open the workspace, do 24 + 18 on the trackpad | easy, OK, hard | done without help |
| 9 | Lodge: buy one thing, change clothes | coins before, after | sum is right |
| 10 | Ctrl and + to 125%, then 150%. One question each | anything cut off | all answers reachable |
| 11 | One game with keys only: Tab, arrows, Enter, Escape | where you got stuck | nowhere |
| 12 | Wi-Fi off for one game, then on | what broke | game goes on, coins kept |
| 13 | Close the lid 2 minutes, reopen | sound, picture, coins | all return |
| 14 | Close the tab mid-game, reopen. Then sign out of the Chromebook and in | coins, player there? | yes both times (D36) |
| 15 | Open the game in two tabs | message? | second tab explains itself |
| 16 | Play 20 minutes. Search + Esc at minutes 1 and 20 | tab memory twice, heat | no reload, no slowdown |

  - The first round is a **baseline**: steps 7, 10, 11 and 15 are expected to fail until their fixes land.
  - Results in `RnD/device-results/<date>.md` by model, no student names.
- Files touched: new `docs/testing/home-chromebooks.md`
- Depends on: F-09; Q-03, Q-04 live first
- Size: 0.5 h, Sonnet; Michael about 1.5 h a round
- Done when: one filled sheet per Chromebook is filed and the weakest model is named as the reference device.

### Q-07 Keyboard first aid: results, hidden card, pins, Space, Escape
- Stage: S0
- Covers: A11Y-03, A11Y-04, A11Y-05, A11Y-06, A11Y-10, GA-03, QUX-07
- **Build:** L-05 does the question card's focus and number keys; G-15 stops games swallowing Space; W-09 reshapes Brain Boost.
  **Q builds the rest:**
  - Results: after 600 ms focus "Back outside"; Enter, Space or Escape press it; the result is announced.
  - The closed question card is `inert`, so nothing invisible can be tabbed to.
  - Map, Goals, wheels and the leave-game question close with Escape (Escape there means "Keep playing").
  - Town pins use `click`, not only `pointerdown` (`town.js:3248`). Space jumps only when no button has focus (`town.js:1702`).
  - Brain Boost off for Untimed and switch users unless the teacher turns it on (`main.js:88-93`); W-09 keeps this rule.
  - A "Shops" list button in the Lodge (W-20 keeps it).
- Files touched: `ui.js`, `questions.js`, `town.js`, `lodge.js`, `main.js`
- Depends on: Q-01; L-05, G-15
- Size: 1 h, Opus
- Done when: a key-only script picks a player, opens the map, plays snowball, answers, leaves results and buys an item.

### Q-08 Fairness first aid: blind-mode questions, long answers, Calm
- Stage: S0
- Covers: A11Y-07 (stopgap), A11Y-08 (long answers), A11Y-09 (test), A11Y-12, A11Y-20, GC-14, GA-43
- **Build:** G-16 makes Untimed real in every game, G-46 removes Studio's timer. **Q builds the rest:**
  - Blind mode stops serving the picture-only skills (19 found by A11Y-07's sampling) until Q-18 gives them words.
  - Long sentence answers grow with Large and Extra large (24 px in all three today, `curriculum.css:132`).
  - Calm and "reduce motion" read live as `E.reduceMotion` where missed (`engine.js` 28, 683, 1011, 1325), also mid-session.
  - Colour-blind letter badges get their own space instead of covering the first digit.
  - List handed to G-16: snowball ends on "Done", the fish waits, a right answer waits for Next.
- Files touched: `questions.js`, `engine.js`, `curriculum.css`, `access.css`; `tools/qa/untimed.py`
- Depends on: Q-01; G-16, G-46
- Size: 1 h, Opus
- Done when: 500 blind-mode questions hold no picture-only item; with Untimed on, no game ends or withdraws a choice in 5 idle
  minutes; long answers measure larger at each step.

### Q-09 Release checklist and rollback
- Stage: S0, used at every release
- Covers: QA-05, ARCH-06, ECO-24, PLAT-01, D9, D57
- **Build: Q**; the upload itself is F-04. `docs/testing/release-checklist.md` plus `tools/qa/release.py`:
  - Machine: suites green; coin cheat off; no test hooks; readout off by default; no secrets or real emails; last release's save
    loads; size inside budget; live files identical to the build; version changed.
  - Person or agent: keyboard-only loop, screenshots looked at, Q-06 steps 1-9 on three Chromebooks, licence list, changelog with
    known issues, the shared teacher PIN no longer the one in the public repository (F-26).
  - Rollback: previous folder and database backup kept; one page on switching back; rehearsed once.
  - P0 (blocks play, loses coins or work, leaks data) stops a release; P1 needs Michael's yes; the rest are listed.
- Files touched: `docs/testing/`, `tools/qa/release.py`
- Depends on: Q-02, Q-03, F-04
- Size: 1 h, Sonnet
- Done when: the check fails a build with the cheat left on, and one rollback has been practised.

### Q-10 Device and browser matrix
- Stage: S0 (list), S3 (iPad pass)
- Covers: QA-01, COMPAT-03, COMPAT-04, COMPAT-05, ARCH-15
- **Build: Q**; **A** uses `dvh` sizing; **F-15** sets the build target; **F-25** runs WebKit.
  - Supported: Chrome, ChromeOS and Edge 90+, iPadOS 15.4+, Firefox 100+. Confirm after Q-06 shows the class's versions and after
    F-21. State it on the help page.
  - Must: three Chromebooks, one touch 2-in-1 in both postures, oldest ChromeOS in the class. Should: iPad, Windows at 125%.
    Could: Firefox.
  - iPad list: toolbars hiding buttons, first-tap sound, silent switch, return from background, context loss, seven-day clean-up
    of local saves (accounts solve it; say so in teacher help).
- Files touched: `docs/testing/matrix.md`
- Depends on: Q-06 results
- Size: 0.5 h, Sonnet; iPad pass needs a device
- Done when: each Must row has a dated result and the supported list is published.

### Q-11 Dialog and screen manager
- Stage: S1
- Covers: A11Y-01 (base), A11Y-02, A11Y-15 (landmarks), UI-40, WB-17 (focus), WCAG 1.3.1, 2.4.3, 2.4.11, 4.1.2
- **Build: Q** writes the module; **A, L, W, P** use it for every panel.
  - `ui.openDialog(el, {title, initialFocus, onEscape})`: role, label, everything behind `inert`, focus on the safe choice, focus
    back to the opener on close.
  - One stack: title, creator, town, game, question, workspace, pause, results, shop, sign-in, wheels. Only the top one gets keys,
    scanning and announcements.
  - Escape does the safe thing and never leaves a game or submits an answer.
  - One main landmark and one heading per screen; the canvas has a short label and is hidden under dialogs.
  - Check in GitHub: no overlay may open except through this module.
- Files touched: new UI dialog module, every overlay
- Depends on: F-15 (F-17 preferred)
- Size: 2 h, Opus
- Done when: for every dialog the test checks role, name and focus, Tabs round without leaving, presses Escape, and finds focus
  back on the opener.

### Q-12 One shared action layer: design and core
- Stage: S1, before G-18 and before any game is rebuilt
- Covers: A11Y-16, GA-05, COMPAT-09 (gamepad path), D6
- **Build: Q** owns the layer. **G-18** puts the nine games on it: its `ctx.choices([{label, pick()}])` becomes a thin wrapper, so
  there is one system, not two. L (workspace, answer types), W (town) and M (shared play) use it too.
  - A place declares what can be done now: `actions.set([{id, label, key, target, enabled, onPress}])`, `target` being a button, a
    screen area or a 3D point; plus continuous controls `axis("steer")`, `axis("move")`.
  - The layer supplies keys, switch items, hidden real buttons for screen readers, optional large buttons, 48 px touch areas,
    voice words and gamepad.
  - Every held control has a tap form ("duck for 2 seconds", left / middle / right, next target).
  - Single-letter shortcuts can be turned off and are ignored while typing (WCAG 2.1.4).
  - Records input type (mouse, touch, pen, keyboard, switch, voice, gamepad) for L-09's answer record.
  - Sends the same intents as M-08, so a switch user's throw is an ordinary throw to friends.
  - Written guide plus a tiny demo game for the tests, including the tap-to-place contract that Q-31 enforces.
- Files touched: new input module, `games.js` contract
- Depends on: Q-11, F-18
- Size: 2.5 h, Fable
- Done when: the demo is finished by key, one switch, touch, a simulated gamepad and hidden buttons with identical records.

### Q-13 Town and Lodge on the action layer, and the "finish it without a mouse" suite
- Stage: S1
- Covers: A11Y-01, A11Y-06, GA-04, GA-05, GA-26, GC-17, TOWN-09, file 14 "Input methods" table
- **Build: Q** for town and Lodge (with W-13, W-14, W-20); **G-15, G-18, G-37** for the games. **Q adds** the suite for all.
  - Town: destination list, enter, door, wheels, porch. Lodge: shop list, item grid, try-on, buy, back.
  - Suite: every game, start to results, three ways: keys only, one switch only, taps only (no drags or holds).
  - Snowball's Space auto-aim stays for switch, Calm and grades 1-2 when G changes it for others (GA-17).
- Files touched: `town.js`, `lodge.js`; `tools/qa/inputs.py`
- Depends on: Q-12, G-18
- Size: 1.5 h, Opus
- Done when: the suite passes for nine games plus one full trip: title, town, shop, purchase, home.

### Q-14 Automated accessibility checks and the mode-by-screen matrix
- Stage: S1, extended each stage
- Covers: QA-03 (2), QA-04, UI-11, UI-12, UI-13, WB-09, QUX-11, A11Y-21
- **Build: Q.** Design belongs to A and L; Q fails the build when limits are missed.
  - Each option x {title, creator, town, clock card, coin card, long reading card, workspace, results, shop, settings, sign-in} at
    1366x600, plus likely pairs: switch + Untimed, Large + contrast, blind + captions, Calm + Untimed.
  - axe-core (a copy in `tests/vendor`, never shipped) plus own checks: touch size, text size, contrast, names on controls, hidden or
    covered controls in the Tab order, scanner running on every screen.
  - Limits: child controls 56 px (64 main buttons), 48 px floor for tool rails, tiles and teacher screens, 12 px gaps. Text 18 px or
    more, 22 for grades 1-2, 28 for questions. Contrast 4.5 text, 3 large text and shapes, 7 in high contrast.
  - Text over the 3D scene is measured from screenshots at noon and night.
  - Today's failures go in a dated list that may shrink but never grow.
- Files touched: `tools/qa/a11y.py`, `tests/golden/`, `tests/vendor/`
- Depends on: Q-01, Q-11
- Size: 2 h, Opus
- Done when: a 30 px button, a 3:1 label and an unnamed control on a test branch each fail with the element named.

### Q-15 Screenshot comparison: scenes, sizes and approval
- Stage: S1, before F-21 and the art change
- Covers: QA-03 (4), ART-13 (in-game side), ARCH-13 (upgrade safety), D58
- **Build: F-25** makes the tool. **Q adds** what is pictured and how a change is approved:
  - About 40 pictures at **1366x600** (F-25 says 650; Conflicts 2): each screen, each game at a fixed moment, town at four times of
    day; some at 1280x585, 1024x768, 768x1024, 911x400 and 1920x1080.
  - Seeded random, frozen clock and a "step N frames" hook, so pictures repeat exactly.
  - Screens strict, 3D loose. A change needs a before/after sheet someone looks at. Planned art changes are approved in batches.
  - The model-swap check of D58 stays with the art workstream; swapped models also pass this suite and Q-30.
  - Approved pictures live in `tests/baseline/`; `shots/review/` is ignored by git.
- Files touched: `tests/baseline/`, scene list
- Depends on: F-25
- Size: 1 h, Opus
- Done when: two runs of one commit match, and a button moved 10 px is reported.

### Q-16 Switch scanning everywhere
- Stage: S1 (does not gate the pilot, D55)
- Covers: A11Y-01, GC-17, GA-05
- **Build: Q.**
  - The scanner follows the top screen by itself. No screen has to remember to start it.
  - Groups first, then items, "back" last. One switch (automatic) or two (step, choose). Speeds 1.5, 2.5, 4, 6, 8 s. After three
    rounds without a press it rests.
  - Today the setting belongs to a player nobody has picked yet, so the title cannot scan. The device remembers "a switch user plays
    here"; with accounts, sign-in scans too (Q-24).
  - Outline plus pointer, never colour alone. Moving games hold choices until one is picked.
- Files touched: `access.js`, input module
- Depends on: Q-11, Q-12
- Size: 1.5 h, Opus
- Done when: a script pressing only Space goes from title to town, each game, a purchase and home, with no dead end.

### Q-17 Every timer obeys Untimed, pauses and slow devices
- Stage: S1
- Covers: A11Y-09, A11Y-10, QUX-16, PERF-16, ARCH-11, GC-34, WCAG 2.2.1
- **Build: F-20** (clock), **G-16** (games), **L-11** (workspace resume). **Q adds** rules and tests:
  - Untimed: no countdown, no choice withdrawn, instructions stay until dismissed.
  - Read-aloud time never counts against a child. After a pause: "3, 2, 1", choices held at least 4 s.
  - Fast-guess rules skip switch, voice and blind play (L-05 already says so; G-05 must match).
  - Check: raw `setTimeout` countdowns in game code fail unless marked decorative.
- Files touched: `tools/qa/timers.py`
- Depends on: F-20, G-16
- Size: 0.75 h, Opus
- Done when: Untimed, each game waits 5 idle minutes at a question and still accepts the answer; at 4x slowdown a 60 s round
  lasts 60 s within 1 s.

### Q-18 Words for every question picture, and an audio-first path
- Stage: S1 (today's pictures), S4 (the bank)
- Covers: A11Y-07, A11Y-15, QUX-13, CUR-24, D47, WCAG 1.1.1
- **Build: Q** for today's `visuals.js`; **L-14, L-18, L-23** carry the fields in the bank; **L-28** records them.
  - Each picture describes itself from its own data: "Clock: short hand just past 2, long hand on 3". Never the answer: "a shape with
    straight sides", not "a hexagon".
  - Items carry `alt`, `spokenStem` and `audioOk`. The length-based `isAudioSafe()` guess goes.
  - Pictures that cannot be described fairly are swapped in blind mode for a listening version of the same skill, or reported as
    "not assessed", never as a miss.
  - One text feeds screen reader, captions, card, in-world signs and reports.
  - L-22's two AI reviews (D8) add: "Solvable from the words alone? Do the words give it away?"
- Files touched: `visuals.js`, `questions.js`, item format
- Depends on: L-08, L-14
- Size: 1.5 h, Opus (S1) + 1 h, Opus (S4)
- Done when: over 200 samples per skill and grade, every picture has a description or `audioOk:no`, no description contains the
  answer unless the question does, and blind mode serves none marked no.

### Q-19 Screen reader announcements
- Stage: S1 (does not gate the pilot, D55)
- Covers: A11Y-15, WCAG 4.1.2, 4.1.3
- **Build: Q.**
  - One announcer, polite and urgent, cleared on each screen change. "Question 2 of 5: ... Choices: ..." once; the card stops being a
    live region.
  - Player cards, coins, purchases, save state and results announced. Colours have names, not "color 1".
  - "I use a screen reader" setting keeps the game's own voice quiet where the reader speaks. Choices never read for spelling items
    stay unread in both.
- Files touched: `access.js`, `ui.js`, `questions.js`
- Depends on: Q-11, Q-12, Q-18
- Size: 1 h, Opus
- Done when: the announcement log of a full game matches a golden script with no doubles; one ChromeVox pass is noted before any
  conformance claim.

### Q-20 Large print, zoom and small windows
- Stage: S1 (card, sizes), S3 (redesigned screens)
- Covers: A11Y-08, A11Y-21, COMPAT-07, UI-01, UI-02, UI-03, UI-04, UI-05, QUX-10, WB-01, WCAG 1.4.4, 1.4.10, 1.4.12
- **Build: A** (type scale, layouts), **L-05, L-10** (card, workspace), **G** (in-world signs). **Q adds** rule and tests:
  - At **1366x600** nothing needed to continue is hidden: question, answers, feedback, Next.
  - One text multiplier for everything, including passages, price tags, fish tags, gates and mugs. Large 1.25, Extra large 1.5 as
    starting values. The browser's font setting is honoured. The title remembers the device's last size.
  - 125% (1093x480) and 150% (911x400): question beside answers, Next pinned. 200% (683x300) and 320 px wide: one scrolling column for
    HTML screens; 3D scenes offer the action list instead.
  - Portrait tablets keep Map and Jump. Wider text spacing cuts nothing off.
- Files touched: `tools/qa/layout.py`
- Depends on: A's tokens, L-05, L-10
- Size: 1 h, Opus
- Done when: at seven sizes x three text sizes no required control is clipped or behind an unmarked scroll, and every text role
  grows at each step.

### Q-21 Touch, palm, stylus and gamepad
- Stage: S1 (touch), S3 (gamepad)
- Covers: COMPAT-09, GA-27, WB-08 (palm), WB-17, WCAG 2.5.1, 2.5.2, 2.5.7
- **Build: Q** for the shared pointer helper (G-15's first-finger rule moves into it) and gamepad; **L-10, L-33** for the pen.
  - Buttons act on release, so sliding off cancels. No long-press menus, image dragging or pull-to-refresh. Browser zoom stays allowed.
  - Pet and code fields are not hidden by the on-screen keyboard.
  - Gamepad (new): stick moves, A chooses, B goes back; also serves adaptive controllers.
  - Checks for L: 24 + 18 with keys only; click-to-draw without holding; a palm during a pen stroke leaves no mark; focus enters the
    first tool and returns to the Board button.
- Files touched: input module, base stylesheet; `tools/qa/pointer.py`
- Depends on: Q-12, L-10
- Size: 1.5 h, Opus
- Done when: two-finger, palm and slide-off tests pass in every game and the workspace.

### Q-22 Classroom pilot checklist
- Stage: S2 (January 4, 2027 or later, if sign-in works)
- Covers: D18, D3, D36, D55, D57, COMPAT-08, QA-02, PLAT-95
- **Build: Q** writes one page to carry plus one of detail. P-15 owns the technical go/no-go evidence; this is the teacher's side.
  Multiplayer gets its own later pilot (M-25).
  - **Week before:** privacy page ready (P-14; no school approval needed for the owner's district, D62); game and sign-in open on a **student** account on school Wi-Fi;
    headphones; login cards printed as fallback (D50); microphone permission tried if voice answers will be used; Q-06 done.
  - **Day before, go or no-go:** P-15's list all yes; sign-in on 3 of 3 student accounts; a save made on one Chromebook appears on
    another; save guard, no-3D card and readout live; no open P0; rollback page at hand.
  - **Lesson:** 3 students first, then a third, then all (also tests everyone signing in at once). 5 min sign-in, 15-20 play, 5 close.
  - **Tally:** minutes until all are playing, help requests by cause, stuck screens, reloads, who cannot hear, who struggles with the
    trackpad, whether a non-reader starts within 5 seconds, anything unkind.
  - **Ask children** what was fun, hard, next. No names, photos or voices recorded.
  - **If it fails:** picture password, then guest play, then stop. Nothing is graded on pilot data.
  - **After:** copy reports from three devices, compare dashboard with tally, sort issues within a day.
  - Suggested gate to widen: 90% playing within 5 minutes, no lost work, no P0, weakest model steady at 30 fps.
  - **(D79, D80, D90)** Teachers and parents are both in the pilot; each takes the dashboard tour (P-50). Tell teachers and children up front that pilot coins and items reset later. Cards may carry 3 or 4 pictures.
- Files touched: `docs/testing/classroom-pilot.md`
- Depends on: P-15, F-09, Q-03, Q-04, Q-06, Q-09. **Not** on switch, screen reader or large-print packages (D55)
- Size: 0.5 h, Opus; Michael one lesson plus about 1 h
- Done when: Michael can run it from paper alone and results are filed without names.

### Q-23 Offline, weak Wi-Fi and tab reloads
- Stage: S2
- Covers: COMPAT-06, COMPAT-08, PERF-17, PLAT-65, WB-14
- **Build: F-16** (offline copy), **F-11** (loading), **P-09** (sync). **Q adds** rules and tests:
  - "Still playing, will save when online" banner. A missing clip or model never blocks play.
  - "Pick up where you left off" card after a discarded tab: back to town, coins right, workspace notes kept (L-10).
  - three.js served from our own site in the source too, not only the built copy; no request outside an allowed list.
  - Tests: offline at title, town, in-game, during sign-in and during a save; slow network; one file missing; server errors; old
    offline copy meets a new version.
- Files touched: `tools/qa/offline.py`
- Depends on: F-16, P-09
- Size: 1 h, Opus
- Done when: every case stays playable, with equal coins on device and server after reconnecting.

### Q-24 Sign-in, class code, picture password and dashboards for everyone
- Stage: S2
- Covers: DASH-83, DASH-91 (sizes), PLAT-25, PLAT-31, PLAT-40, D3, D50
- **Build: P-07, P-11, P-12.** **Q adds** rules and tests:
  - Sign-in, code pad and picture pad work by keys, switch and read-aloud; each picture has a spoken name. Because classmates could
    overhear, offer the badge (P-19) or teacher help instead.
  - Google's own window is outside our control: note how it behaves with zoom and ChromeVox, and offer the fallback.
  - A child's supports travel with the account and show only in that child's drawer.
  - Dashboard: grids move by arrow keys, real tables, a table view for charts, colour paired with a mark, a button for each drag, 200%
    zoom, readable in grey print.
- Files touched: `tools/qa/web_app.py`
- Depends on: P-07, P-11, P-12
- Size: 1.5 h, Opus
- Done when: axe finds no serious issue, and key-only scripts sign in with the class code and picture password, change one
  setting and read one report.

### Q-25 Calm and reduced motion, complete
- Stage: S3
- Covers: A11Y-12, AUD-25, UI-45, WCAG 2.2.2, 2.3.1
- **Build: Q** for the shared "motion level" and Pause; **art, A, G-16, G-55** read it.
  - Calm: half the snow, no camera shake, bank or zoom kick, no surprise buzzers, one soft music layer, quiet celebrations.
  - Reduced motion changes movement only; Calm changes movement and sound. Both also apply on the title.
  - Nothing flashes more than three times a second, including the founder hat firework, tree lights and aurora.
  - A real Pause button in every single-player game.
- Files touched: `access.js`, camera, particles, HUD; `tools/qa/motion.py`
- Depends on: F-20, G-55, art animation
- Size: 1.5 h, Opus
- Done when: frame-to-frame change in Calm is clearly below normal in each game, the flash test passes and no "sudden" sound plays.

### Q-26 High contrast, dyslexia and colour-blind modes worth turning on
- Stage: S3
- Covers: A11Y-13, A11Y-14, A11Y-20, VIS-25, VIS-36, GA-31, UI-13, QUX-14, WCAG 1.4.1, 1.4.11
- **Build: A** (styles), art (outline), **L-13** (sentence highlight). **Q** wires the modes and checks them:
  - High contrast: solid 7:1 buttons, 4 px outlines, solid sign backs, dark rim round child, targets and snowballs, less snow and
    fog. Follows the system's contrast settings.
  - Dyslexia: font, 15% larger, left aligned, about 65 letters a line, sentence highlighted while read.
  - Colour-blind: every colour choice also has a shape or word; nine games in three simulated types (snowball, cocoa and bakery were
    never checked).
- Files touched: `access.js`, `tools/qa/colour.py`
- Depends on: A's design system, F-21
- Size: 1 h, Opus
- Done when: high-contrast pictures differ clearly on every screen, and the simulated pictures pass review.

### Q-27 Comfort panel children can reach
- Stage: S3
- Covers: A11Y-22, AUD-23
- **Build: Q** with A's design and G-55's sound rows (one panel, not two).
  - Text size, read aloud and speed, calm, captions, contrast, on every screen including title and sign-in. Pictures and a live sample.
  - Teacher can lock each. Switch, blind, Untimed and voice answers stay teacher-set.
  - Follows the account when signed in, the device before. Classmates never see it.
- Files touched: comfort panel, settings
- Depends on: Q-11, Q-20, G-55, P-08
- Size: 1 h, Opus
- Done when: a key-only script changes text size on the title, reloads and finds it kept; a locked row says "Ask your teacher".

### Q-28 Captions for every sound that matters
- Stage: S3
- Covers: A11Y-18, AUD-24, D52
- **Build: G-55.** **Q adds:** captions name the side ("Snowball from the left"); several can queue; the porch jingle caption shows only
  on that porch; the check that every sound has a caption or a "decorative" mark.
- Files touched: `tools/qa/captions.py`
- Depends on: G-55
- Size: 0.25 h, Sonnet
- Done when: a sound with neither mark, or a gameplay sound with no picture cue, fails the build.

### Q-29 Playable without reading
- Stage: S3
- Covers: A11Y-19, GA-47, GC-35, UI-48, TOWN-06
- **Build: G-23** (helping hand), **W-12, W-13, A.** **Q adds:** grades 1-2 instructions six words or fewer, each with a picture and
  speaker; the demo shows the child's own input (key, tap or switch); a copy check; an observation row in Q-22.
- Files touched: `tools/qa/copy.py`
- Depends on: G-23, W-12
- Size: 0.25 h, Sonnet
- Done when: no grade 1-2 instruction breaks the rule and every game's demo appears in its first run.

### Q-30 A wheelchair-using student takes part in everything: the proof
- Stage: S3, extended in S5 and S6
- Covers: D20, D58, CHAR-25, ART-08, ART-09, LOOP-21, MP-108
- **Build: art, G-24, W-23, W-24, M-27.** **Q adds** the test:
  - A wheelchair-using character runs the full smoke path: every door, shop, porch, ride, emote, game, seat and house step.
  - No fallback to a walking animation; hands on rims, bars or ropes; same speed, price, reward and unlocks; counters and props in
    reach at all five sizes; same target size in the snowball fight.
  - Implants (one or both), hearing aids, glasses and head coverings against every hat, on the art workstream's sheets.
  - All free from the first minute.
- Files touched: `tools/qa/wheelchair.py`
- Depends on: ART-08, ART-09, G-24, W-24
- Size: 1 h, Opus; animation look by Fable
- Done when: no unreachable place and no missing clip, and someone who uses such equipment has been invited to look.

### Q-31 New answer types: tap to pick, tap to place
- Stage: S4 (the contract is written in S1 inside Q-12)
- Covers: D6, CUR-15, A11Y-16, WCAG 2.5.7
- **Build: L-25, L-26.** **Q adds** the contract and tests:
  - Typed number: on-screen pad and keys. Order: tap an item, tap its slot, or move it by arrows. Build the number: plus and minus.
    Number line: tap or arrow steps. Letter tiles: tap to add, Backspace to remove.
  - Dragging is an extra, never the only way. Nothing is sent before "Check". Undo always.
  - Each has a scan order, a spoken state ("3 is in slot 2 of 4") and works by sound alone or is marked `audioOk:no`.
- Files touched: `tools/qa/answers.py`
- Depends on: Q-12, Q-18, L-25
- Size: 1 h, Opus
- Done when: each type is answered right and wrong by tap, keys, switch and hidden buttons with identical records.

### Q-32 Question bank: fits, speaks, hides the level
- Stage: S4
- Covers: QA-03 (5), CUR-23, C2, D47
- **Build: L-14** (one right answer, solver, duplicates). **Q adds** what only the running game shows: longest item per skill and
  answer type at 1366x600, normal and Extra large; description and recording present and matching; no grade or standard code visible.
- Files touched: `tools/qa/questions.py`
- Depends on: L-14, L-27, Q-18, Q-20
- Size: 0.5 h, Opus
- Done when: the whole bank passes with zero errors.

### Q-33 Real listening play, first set
- Stage: S4
- Covers: A11Y-17, GC-43
- **Build: G-27** makes Beat Studio, Snowman and Bakery by ear. **Q builds:**
  - "Press H to hear the game" on the title; the teacher setting makes it permanent.
  - Spoken menus for closet, shop, house and goals, so coins can be spent.
  - **Sled:** lanes spoken left, middle, right; hazards ping from their side. **Fishing:** choices spoken in turn, press on the one you
    want, hear the bite. **Cocoa:** a spoken order and menu.
  - Side is also spoken, for mono speakers. Delivery and skating keep the quiz.
- Files touched: `games.js` audio mode, `sled.js`, `fishing.js`, `cocoa.js`, `lodge.js`
- Depends on: Q-12, Q-18, Q-19, G-27, L-27
- Size: 2.5 h, Opus
- Done when: with the screen blanked a script finishes each from announcements alone, and one person has done it by ear.

### Q-34 Listening snowball fight
- Stage: S6
- Covers: A11Y-17, MP-108
- **Build: Q** with M-27: "Throw from the left" plus a sided sound, arrows to face, Space to throw, a tone when on target. Same rewards,
  same intents, so friends see a normal player.
- Files touched: snowball controls
- Depends on: Q-12, Q-33, M-08, M-27
- Size: 1 h, Opus
- Done when: a blind-mode player finishes a match with three simulated friends without the picture.

### Q-35 Shared town for everyone
- Stage: S5
- Covers: D16, D41, D42, D44, D49, D52, MP-53, MP-89, MP-120
- **Build: M, W, P.** **Q adds** rules and tests:
  - Visiting, stickers, moving house, the ladder and emotes work by keys, switch and spoken lists. Gifting (M-34, S6) joins later.
  - A spoken "Who is here?" list. Arrival notices are gentle and can be off. Calm lowers avatar motion.
  - Name tags pass contrast at noon and night and grow with large print.
  - Classmates never see that a child uses a support, except what the child chooses to wear.
  - Losing the connection never moves focus or interrupts an answer.
- Files touched: `tools/qa/neighborhood.py`
- Depends on: M-06, M-10, M-16, M-17, M-19, Q-16
- Size: 1 h, Opus
- Done when: a one-switch script does each action while ten simulated neighbours move about.

### Q-36 Playing together for everyone
- Stage: S6
- Covers: C4, D29, D39, D40, D45, D46, D48, MP-105, MP-107
- **Build: M-26 to M-39.** **Q adds:**
  - Snowball, waiting game, cocoa stand, skating, tree, blizzard and jam session each playable by one switch.
  - The waiting game can be watched instead, respects Calm, has no fail sound and hands focus back cleanly.
  - "Still there?" (20 s) and the takeover (40 s) stretch for switch users, whose silence is often scanning.
  - No child is shown as the one others wait for. Pooled time follows D40 (Untimed: question below).
  - Class Blizzard on a projector: 28 px or larger, not colour alone, no names shown as wrong.
- Files touched: `tools/qa/together.py`
- Depends on: M-26 to M-39, Q-35
- Size: 1 h, Opus
- Done when: a simulated match of one switch, one blind-mode, one wheelchair and one plain player ends with all four paid by the
  same rule.

### Q-37 Accessibility page now, formal report only if wanted
- Stage: S2 (short page), later and **optional** (formal report, D56)
- Covers: QA-06, file 14 section 8, PLAT-85 (document 12), D56
- **Build: Q.**
  - S2: a plain web page: what works, what does not yet, how to ask for help, who answers. Updated each release.
  - Later, if a district asks: the VPAT form against WCAG 2.2 AA with the 2.1 AA rows marked; game, sign-in and dashboard rated
    separately. The district does not require one.
  - **What an honest one needs:** date, build, device, browser, tool and tester for each row; ChromeVox on a real Chromebook, keys only,
    a switch, 200% and 400% zoom, contrast, captions, text spacing. "Supports" only when tested. Limits named: 3D scenes, games
    where listening play is a quiz, 400% zoom of 3D views, Google's window. Labelled a self-assessment. Q-14's scans are not enough.
  - Federal dates (looked up December 22, 2026): public bodies of 50,000 or more people **April 26, 2027**; smaller ones and special
    districts **April 26, 2028**; the standard is WCAG 2.1 AA. The district decides which applies. Sources:
    [Federal Register](https://www.federalregister.gov/documents/2026/04/20/2026-07663/extension-of-compliance-dates-for-nondiscrimination-on-the-basis-of-disability-accessibility-of-web),
    [ADA.gov](https://www.ada.gov/title-ii-web-rule/).
- Files touched: public help page, `docs/accessibility/`
- Depends on: P-14 (page home); report: Q-14, Q-19, Q-20, Q-24, Q-31
- Size: 0.5 h, Sonnet; optional report 1.5 h, Opus
- Done when: the page matches the release's known issues; for the report, a second agent confirms ten random "Supports" rows.

### Q-38 Voice answers: kept, explained, and easy to turn off
- Stage: S2
- Covers: D57, AUD-26, file 14 "Voice in", COMPAT-06 (speech part)
- **Build: L-07** (speech code), **P-08, P-12** (teacher switch), **P-14** (privacy page). **Q adds** the requirement and tests:
  - The feature stays. The privacy page says plainly that the browser's own speech service processes the audio.
  - Teacher off-switch per class and per child. Off means the microphone is never requested.
  - The same notice appears beside the switch. A clear "listening" sign shows while the microphone is open, and it closes after each
    answer. Our server never receives or stores audio.
  - If the microphone is blocked or missing (Firefox has no recognition), a short message and the keys or taps still work.
- Files touched: `tools/qa/voice.py`
- Depends on: L-07, P-08, P-14
- Size: 0.5 h, Opus
- Done when: with the switch off no microphone request is made; with it blocked a quiz can still be finished; the privacy text is live.

### Hours by stage
| Stage | Packages first landing here | Q hours |
|---|---|---|
| S0 | 10 (Q-01 to Q-10) | 9.75 |
| S1 | 11 (Q-11 to Q-21) | 16.25 |
| S2 | 5 (Q-22, Q-23, Q-24, Q-37, Q-38), plus Q-03's sync cases | 4.5 |
| S3 | 6 (Q-25 to Q-30) | 5 |
| S4 | 3 (Q-31, Q-32, Q-33), plus Q-18's bank part | 5 |
| S5 | 1 (Q-35) | 1 |
| S6 | 2 (Q-34, Q-36) | 2 |
| **Total** | **38** | **43.5** (plus 1.5 for the optional report) |

## Finding coverage table

### File 14 (number A11Y-11 is not used in the audit)
| ID | Where it goes |
|---|---|
| A11Y-01 | Q-16, Q-13 (base Q-11, Q-12) |
| A11Y-02 | Q-11 (Escape first in Q-07) |
| A11Y-03 | Q-07 |
| A11Y-04 | Q-07 |
| A11Y-05 | L-05 builds, Q-07 checks |
| A11Y-06 | Q-07, Q-13 |
| A11Y-07 | Q-08 (stopgap), Q-18 |
| A11Y-08 | Q-08 (long answers), Q-20 (A, L, G build) |
| A11Y-09 | G-16 and F-20 build, Q-08 and Q-17 check |
| A11Y-10 | Q-07 (W-09 keeps the rule) |
| A11Y-12 | Q-08, Q-25 |
| A11Y-13 | Q-26 |
| A11Y-14 | Q-26 |
| A11Y-15 | Q-19, Q-11, Q-18 |
| A11Y-16 | Q-12, G-18, Q-31 |
| A11Y-17 | Q-33, Q-34, G-27 |
| A11Y-18 | G-55 builds, Q-28 checks |
| A11Y-19 | G-23, W-12 and A build, Q-29 checks |
| A11Y-20 | Q-08, Q-26 |
| A11Y-21 | A and L build, Q-14 and Q-20 check |
| A11Y-22 | Q-27 |
| COMPAT-01 | Q-04 |
| COMPAT-02 | F-06 builds, Q-04 adds rules, Q-02 drills |
| COMPAT-03 | Q-04 (boot check), Q-10 |
| COMPAT-04 | Q-10 (A builds sizing) |
| COMPAT-05 | Q-02, Q-10 |
| COMPAT-06 | F-16 and P-09 build, Q-23 checks. Webhook: F-08 and P-01. Speech: Q-38 |
| COMPAT-07 | A and L build, Q-20 checks |
| COMPAT-08 | Q-06, Q-22, Q-23. Game print style: handed to workstream P (reports) if wanted |
| COMPAT-09 | Q-21, G-15 |
| COMPAT-10 | F-07 and Q-03. "Pay snowman coins as earned": handed to workstream G (GC-08). 60-day trimming: deferred, Conflicts 4 |
| QA-01 | Q-10, Q-06 |
| QA-02 | Q-06 |
| QA-03 | Q-01, Q-02, Q-03, Q-14, Q-15, Q-32 |
| QA-04 | Q-14 |
| QA-05 | Q-09 |
| QA-06 (inside section 8) | Q-37; the report is optional under D56 |
| QA-07 | F-09 builds, Q-05 accepts |

### Accessibility and input items from other audits
| ID | Built by | Q check |
|---|---|---|
| ARCH-04 | F-07, F-19, Q-03 | Q-03 |
| ARCH-05, ARCH-14, PERF-19 | F-06 | Q-02, Q-04 |
| ARCH-07 | F-02, F-03, F-25 | Q-01, Q-02 |
| ARCH-11, PERF-16 | F-20 | Q-17 |
| ARCH-15 | F-15, F-25 | Q-10 |
| PERF-17 | F-11 | Q-23 |
| UI-01 | L-05 (card), A | Q-20 |
| UI-02, UI-03, UI-04 | A | Q-20 |
| UI-05, WB-01 | L-02, L-10 | Q-20 |
| UI-11, UI-12, UI-13 | A | Q-14 |
| UI-40 | A, on Q-11 | Q-11 |
| UI-45 | A | Q-25 |
| UI-48 | A, W-12 | Q-29 |
| GA-03, GA-26, GA-27 | G-15 | Q-07, Q-13, Q-21 |
| GA-04 | G-37, G-18 | Q-13 |
| GA-05, GC-17 | G-18 on Q-12 | Q-13, Q-16 |
| GA-13 | G-15, F-06 | Q-02 |
| GA-17 (auto-aim kept for switch) | G | Q-13 |
| GA-43 | G-37 | Q-08 |
| GA-47, GC-35 | G-23 | Q-29 |
| GC-14, GC-34 | G-16, G-46 | Q-08, Q-17 |
| GC-18 (Calm part) | G-16 | Q-25 |
| GC-43 | G-27 | Q-33 |
| WB-08, WB-17 | L-10, L-33 | Q-21 |
| WB-09 | L-10 | Q-14 |
| WB-14 | L-10 | Q-23 |
| QUX-05 | L-05 | Q-17 |
| QUX-07, QUX-10, QUX-11 | L-05 | Q-07, Q-20, Q-14 |
| QUX-13 | L | Q-18 |
| QUX-14 | L | Q-26 |
| QUX-16 | L-11, G-16 | Q-17 |
| AUD-23, AUD-24, AUD-25 | G-55 | Q-27, Q-28, Q-25 |
| AUD-26 | L-07, P-14 (keep, per D57) | Q-38 |
| CHAR-25, ART-08, ART-09 | art | Q-30 |
| ART-13 | art, F-25 | Q-15 |
| CUR-15 | L-25, L-26 | Q-31 |
| CUR-23 | L-14 | Q-32 |
| CUR-24 | L-25 | Q-18 |
| DASH-83, DASH-91 | P | Q-24 |
| PLAT-25 (picture login access) | P-07 | Q-24 |
| PLAT-65 | P-09 | Q-03, Q-23 |
| MP-M7 | M-25 | Q-05 |
| MP-105, MP-107, MP-108 | M-27 to M-30 | Q-36, Q-30 |
| LOOP-21 (adapted rides) | W-23, art | Q-30 |

## Conflicts and choices
1. **Test tool.** File 14 builds on `shot.py`; file 01 prefers Playwright. **Choice:** as F-02 and F-25: `shot.py` now, Playwright
   from S1 for WebKit and picture compare. Q's play-through suites stay on `shot.py`; none is written twice.
2. **Window size.** Files 03, 14 and L-05 use 1366x600; files 07, 13 and F-25 use 1366x650. **Choice:** 600 for the game, since passing
   there is the harder test. F-25 should change its number. Q-06 measures the real one.
3. **Touch size.** 44 (file 08), 48 (07, L-25), 56 and 64 (03), 24 (WCAG 2.2 AA). **Choice:** 56 for children, 64 main buttons, 48 floor.
4. **Trimming daily history at 60 days:** file 14 says now, file 01 only once the server holds it. **Choice:** file 01. There is no other
   copy today, and D34 keeps summaries for the school year.
5. **Two tabs:** merge by newest time or let one tab hold the pen. **Choice:** one tab. Merging by time can still lose coins.
6. **Two input systems:** file 04's `ctx.choices` (G-18) and file 14's action layer. **Choice:** one. Q-12 first; `ctx.choices` is a
   wrapper on it. If G-18 is built first, it must follow Q-12's shape.
7. **Opening the readout.** File 12 suggests a triple tap on the coin chip. **Choice:** address option or teacher switch; children would
   find a triple tap.
8. **Overridden by D36:** the worry about saves lost at sign-out applies to guest mode and other schools. Q-06 step 14 confirms.
9. **Overridden by D55 and D56:** file 14's P0 for switch users does not move that work ahead of the pilot, and the VPAT is optional.
10. **Overridden by D57:** "remove voice answers?" is settled: keep. AUD-26 and G's table say "off by default"; D57 asks for a teacher
    off-switch and a privacy note and does not set the default. **Choice:** today's behaviour, chosen by the teacher per child.
11. **Federal dates.** File 14 says, from memory, that they "began in 2026". They were extended in April 2026; see Q-37.
12. **What a child may change.** File 13: captions, large print, contrast. File 14: also calm and read-aloud. **Choice:** all five,
    each lockable by the teacher.
13. **Earnings taper after about 20 minutes (D54)** also reaches children who need longer per question. Handed to G-08: base it on
    questions done rather than minutes for Untimed and switch users, or show it does no harm.

## Owner actions needed
- Bring three student Chromebooks home and run the home sheet each stage (about 1.5 h). Include the weakest and, if possible, a
  touch-screen model.
- Run the classroom pilot lesson, January 4, 2027 or later, once sign-in works.
- Name a contact for accessibility questions (a role address, not a personal one).
- Later, if you can: 20 minutes with ChromeVox; borrow a switch, a gamepad and an iPad; invite someone who uses a wheelchair or
  cochlear implant to look at those characters.

## Open questions for the owner
1. In the shared snowball question break (30 s x questions), should a child set to Untimed have questions they did not reach **left out**
   of the group average instead of counted wrong? Recommended: yes. The time cap stays, so nobody waits longer. (D29 counts them
   as not correct today.)

## Bullets for Michael

**Keeping kids' work safe**
- A damaged save is copied and kept, never overwritten.
- The game can bring back the last good save.
- A clear "Not saving!" badge appears if the computer cannot save.
- Opening the game in two tabs no longer wipes coins; the second tab explains and offers "Play here instead".
- Odd leftovers in a save no longer show up as mystery players.
- Restoring a backup keeps a copy of what was there before.
- Every new version is tested with saves from older versions.

**No more blank screens**
- If a computer cannot show 3D, kids see a friendly message with a code to tell the teacher.
- If the picture drops out mid-game, the game pauses, says "One moment...", then counts down and carries on.
- If something breaks, kids go back to town with their coins.
- Very old browsers get "This computer needs an update" instead of a broken page.
- Wi-Fi dropouts show "Still playing, will save when online".
- After a tab reloads by itself, a "Pick up where you left off" card appears. (new)
- Updates wait until a game is over.

**Playing without a mouse or trackpad**
- Every game, the town and the Lodge can be played with the keyboard alone.
- The results screen closes with Enter, Space or Escape.
- Escape always closes a window safely and never throws away a game.
- The keyboard highlight goes to the window that just opened and never gets lost behind it.
- The arrows pointing to places in town work from the keyboard.
- Space presses the button you are on instead of making the kid jump.
- A list of shops in the Lodge, so no one has to find the right spot to stand. (new)
- Anything that needs holding or dragging also has a simple tap way.
- A resting palm or second finger no longer messes up the game.
- Sliding your finger off a button cancels the press.
- Game controllers work, including adaptive ones. (new)
- Every single-player game has a Pause button. (new)

**One-switch players**
- A child using a single switch can do everything: pick a player, dress up, walk, play, shop and leave.
- A two-switch option: one to move, one to choose. (new)
- More speeds, and the scan rests when no one presses. (new)
- Moving games wait for the child's choice.

**Children who cannot see the screen**
- They are no longer asked about pictures they cannot see, or marked wrong for them.
- Pictures get spoken descriptions that do not give away the answer.
- Questions that cannot be fairly described are swapped, or shown to you as "not assessed".
- Closet, shop, house and goals can be used by listening. (new)
- Listening versions of Sled Hill, Ice Fishing and Cocoa. (new)
- A listening version of the snowball fight, later. (new)
- "Press H to hear the game" on the first screen. (new)
- Screen readers get clear, single announcements, and colours have real names.

**Children who need more time or less noise**
- Untimed really means untimed in every game.
- Brain Boost does not interrupt children who use Untimed or a switch.
- Slow Chromebooks get the same length rounds as fast ones.
- Children using a switch, voice or listening play are not penalised by the fast-guess rules.
- Calm mode calms everything: less snow, no camera shake, softer sound, no sudden noises.
- The computer's own "reduce motion" setting is respected right away.
- Nothing in the game flashes quickly, including fireworks and light shows.

**Easier to see and read**
- Large print makes everything bigger, including long answers, stories and signs in the games.
- Nothing important is cut off on a Chromebook window, even zoomed in.
- Turning a tablet upright no longer hides Map and Jump.
- High contrast becomes a real difference: bold buttons, outlines, clearer signs.
- Dyslexia mode gets larger text, shorter lines and a highlight that follows the reading.
- Colour-blind badges no longer cover the numbers, and colour is never the only clue.
- Captions for every sound that matters, plus subtitles for spoken lines.
- Instructions for grades 1-2 are six words or fewer, with a speaker button.
- A "Comfort" button lets kids set text size, reading voice, calm, captions and contrast; you can lock it. (new)

**Answering by voice**
- Voice answers stay, with a switch for you to turn them off for a class or a child.
- The privacy page says plainly that the browser's speech service processes the sound.
- Kids see a clear "listening" sign, and the microphone closes after each answer.
- If the microphone is blocked, taps and keys still work.

**Everyone included**
- A student with a wheelchair character is tested in every place, ride, game and emote, with the same speed, prices and rewards.
- Implants, hearing aids, glasses and head coverings are checked with every hat, and free from the start.
- New question types always have a tap way, never only dragging.
- Class code and picture password work by keyboard, switch and with pictures read aloud.
- A child's support settings follow them to any Chromebook and stay private from classmates.
- Your dashboard works by keyboard, zoomed in, and in grey print.
- Visiting, stickers, gifts and all group games work with a single switch.
- No child is ever shown as the one others are waiting for.

**Testing and trust**
- Every change is automatically played through all nine games before it goes live. (new)
- Automatic checks for small buttons, faint text, cut-off screens and lost keyboard focus. (new)
- Before-and-after pictures catch anything that changes by accident. (new)
- Every question is checked to fit the screen and never show its level.
- The speed readout shows a simple "steady 30" tick or warning. (new)
- A one-page home test for your three Chromebooks. (new)
- A one-page plan for the first classroom day: checks, what to watch, and what to do if it fails. (new)
- A checklist for every release, and a practised way to go back to the previous version. (new)
- A list of supported computers and browsers, including iPad.
- An honest accessibility page: what works, what does not yet, and who to ask. (new)
- A formal accessibility report only if a district ever asks for one. (new)

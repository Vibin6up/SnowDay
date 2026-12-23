# Workstream L: Learning core (questions, workspace, voice)

Sources: `07-whiteboard-question-ux.md` (cited as **07**), `08-curriculum-question-bank.md` (**08**),
`09-audio-voice.md` (**09**), with the data tables in `11-platform-accounts-backend.md` (**11**) and
`13-dashboards-reporting.md` (**13**). D-numbers are `00-DECISIONS.md`.

## Goal
- A child can work any problem on a full screen: question on top, answers at the bottom, typed grid in the middle. No
  drawing is ever required, and it works the same way in every game at 1366x600.
- The worked math can never disagree with the problem, because every question carries its own solution steps.
- About 74,000 checked questions (math, word problems, graphs, reading) with a natural recorded voice for each, at
  the right difficulty for each child, with the teacher in charge and the child never seeing a level.
- Every answer leaves one complete record (both tries, the mistake made, help used), so the dashboards can be true.

### The owner's three whiteboard complaints: where each is visibly solved
| Complaint | Quick fix (S0) | Real fix | How Michael can see it |
|---|---|---|---|
| **A6** "does not open well enough to be used" | L-02: board takes the whole space above the answers | L-10 shell, L-11 every game | Open it in all 9 games at 1366x600: question, picture, answers and at least 1,010 x 420 px of work space, nothing covered |
| **A7** "math is often wrong on two-step problems" | L-02: a set-up is drawn only if it gives the right answer | L-08 solution steps on every math question | "7 + 12 ÷ 3" shows step 1: 12 ÷ 3, step 2: 7 + ▢. Wrong set-ups: 88.3% of order-of-operations questions today, 0 allowed |
| **A8** "hard to write on with a touchpad" | none (needs the new screen) | L-10 typed text, place-value grid, number pad; L-15 blocks and number lines | Solve 948 − 915 with the keyboard only, then tap the answer without closing the work |

### Volumes used in this plan (estimates)
| Content | Items | Audio on the server |
|---|---|---|
| 40 existing math skills, 188 skill-and-level sets (26 skills x 4 levels; 14 two-grade skills x 6 levels, middle ones shared) | 42,900 | 1.03 GB |
| Word problems, 5 grades x 4 levels x 300 | 6,000 | 0.31 GB |
| Data and graphs, 5 x 4 x 200 | 4,000 | 0.14 GB |
| 16 new math skills x 4 levels x about 250 | 16,000 | 0.45 GB |
| ELA fixed items, 40 skills x 120 (943 items in the 25 fixed-bank skills today) | 4,800 | 0.21 GB |
| Passage questions (180 passages) and the passages themselves | 720 | 0.06 GB |
| **Total** | **about 74,400** | **about 2.2 GB, about 230 hours of speech, about 230,000 clips** |

- Based on 09's measurements (2,663 bytes a second, 13 characters a second) and assumed text lengths. L-28's pilot
  replaces these numbers before the full run.
- "About 300" is a target, not always possible: about 16 math skills have a small number space (24 clock faces to the
  half hour, 141 times facts; 08 section 1). Those sets hold every distinct item, planned at 120.
- 2.2 GB is slightly over D47's 1.5-2 GB because it also counts new skills and ELA. The host has 20 GB.

Agent-hours below are rough and mean an agent's own working time (writing, running, screenshots, fixing). They leave
out waiting for Michael and the machine time of voice rendering, which is listed separately.

## Work packages

### L-01 Skill switches that hold
- Stage: S0
- Covers: CUR-01, CUR-21, D7, C2; first step of DASH-20
- What changes:
  - `Q.pool` (`questions.js:88-105`): decide the allowed skills first (switch, subject, grade), then look for ones
    that fit in-world. Delete both fallbacks that ignore the switch.
  - New `ctx.nextQuestion()`: returns an in-world question, or `{card:true, q}` when no allowed skill fits. Sled,
    skating, fishing, delivery and cocoa then show the question card and apply its result to the gate, fish or mug.
  - "Nearest grade" fallback may use only skills that are on.
  - Settings screen refuses to save a subject with every skill off, with a plain message. If a device already has
    everything off, the child sees "Your teacher is picking questions" and no question is served.
  - Resolve grade once per call and include `o.grade` in the pool, the bag key and `makeQuestion` (CUR-21).
- Files touched: `js/core/questions.js`, `js/core/games.js`, `js/core/ui.js` (skill settings), the five in-world games
- Depends on: none
- Size: 1 h, Opus
- Done when: a scripted run with only "Area" on (grade 3) plays all nine games and logs 0 questions from any other
  skill (today five others are served); same run with all skills off serves 0.

### L-02 Whiteboard stopgap: right math, usable size
- Stage: S0
- Covers: WB-01 (stopgap), WB-02 (a), WB-03, WB-04, WB-06, WB-11 (stop the give-away), A6, A7
- What changes:
  - `parseVerticalMath`: read only the body and title, never the read-aloud text or keywords. Evaluate the set-up;
    draw it only if it equals the correct choice. Otherwise show the plain question.
  - Compare questions show no operator. Helper counters and demos use a `family` field on each skill
    (`addsub | multdiv | none`).
  - Turn the guided multiply/divide demo off while the question is live (it writes the answer on the board).
  - On the card: hide the picture and shrink the title to one line while the board is open; board runs from the
    HUD to 8 px above the answers; delete the `max-height:min(44vh,360px)` rule.
  - Cocoa: tutorial line moves into the bubble, one Board button only, chart buttons call `toggle('hundreds'|'mult')`.
  - Detail: 07 "WB-02", "WB-06", "WB-11".
- Files touched: `js/core/whiteboard.js`, `math_tools.js`, `ui.js` (banner), `css/access.css`, `js/games/cocoa.js`
- Depends on: none. Thrown away when L-10 lands, so do not polish it.
- Size: 1 h, Opus
- Done when: 07's harness (300 draws x 54 skill-grade pairs) reports 0 mismatches; at 1366x600 the canvas is at
  least 922 x 220 on every card and no answer or title is covered.

### L-03 Content bug fixes
- Stage: S0
- Covers: CUR-10, CUR-11, CUR-16, CUR-17, CUR-25, QUX-06, D8
- What changes:
  - The eight skills with a second defensible answer, exactly as listed in 08 CUR-10 (fearless, bus/fox,
    square/rhombus, passage evidence, tenses, "plan with me", "We won the race", vis/spect).
  - "a icy", "missing letter(s)" and "The box of mittens reads" fixed with an article helper and subject/verb tags.
  - Rounding answers keep their places ("8.0"); fraction questions say "in simplest form" when they want it, and
    show "= 1 whole"; equal wrong pairs (1/1 and 2/2) are dropped.
  - Compare questions: "=" is right 25-30% of the time (12-15% today). Short/long vowel answers balanced.
  - "What is the mood?" for scenes; "tone" only for the narrator's attitude.
  - Two separate agents re-read every changed ELA item (small first use of the D8 rule).
- Files touched: `js/skills/ela.js`, `js/skills/math.js`
- Depends on: none
- Size: 1 h, Opus; reviewers Opus
- Done when: 08's bad-pattern checks over 500 draws per skill find 0 of each listed defect; both reviewers find no
  second defensible answer in the changed items.

### L-04 Standard codes as data, with a version
- Stage: S0
- Covers: CUR-02, CUR-03 (field only), D5
- What changes:
  - New `content/standards.json`: `skill + question grade -> [codes]`, with `standardsVersion: "IN-2023"`.
  - Correct the 12 wrong and 7 weak codes from 08 section 4. The two with no true home (`e1_rhyme`, `m5_order`)
    carry `code: null, note: "not in the 2023 list"` instead of a false code.
  - 34 multi-grade skills get one code per grade. `standards_lessons.js` reads the same file.
  - The 2026 set is **not** built. Only the version field exists.
  - Tell the platform workstream: `skill_standards` in 11 (PLAT-58) needs `question_grade` in its key, because one
    skill has different codes at different grades.
- Files touched: `content/standards.json` (new), `js/skills/*.js`, `js/core/standards_lessons.js`
- Depends on: none
- Size: 0.5 h, Sonnet
- Done when: a script finds every code in the 2023 list copied from the IDOE documents, or an explicit null.

### L-05 Question card: fits, reads, and cannot be mis-tapped
- Stage: S0
- Covers: QUX-05, QUX-07, QUX-10, QUX-11, QUX-12; the question-card part of UI-01; ECO-10 and GA-22 (the detector)
- What changes:
  - Card becomes a grid: title, flexible picture, answers, pinned footer. Up to `min(86dvh, 720px)`; only the picture
    shrinks. Design floor 1366x600.
  - Speaker is a 48 px tab outside the answer button, so missing it is not an answer.
  - Answers unlock 600 ms after the card opens. `Q.minReadMs(q) = max(800, 120 x words)`: a faster first tap is
    "rushed". Three rushed wrong taps in a row lock the answers for 2 s, re-read the question, "Take your time!".
    Skipped for switch, voice and blind modes.
  - Focus moves to the title on open; keys 1-4 and A-D choose, Enter confirms, R reads again. Letter badges for all.
  - Sentence answers 64 px high; grade 1 passages 26 px; passage line height 1.5.
  - **(D78)** After a wrong answer the explanation stays 4 seconds before Next works (it can still be read aloud again). A child who rushes several wrong answers gets the short "Take your time!" pause.
- Files touched: `js/core/questions.js`, `css/style.css`, `css/curriculum.css`
- Depends on: agree with the UI workstream who edits the card for UI-01 (proposal: this package does)
- Size: 1.5 h, Opus
- Done when: screenshots at 1366x600, 1280x585, 1024x768 and 768x1024 for all 116 skill-grade pairs, right and wrong
  states, show nothing clipped; a same-tick tap is ignored; a keyboard-only run answers 10 questions.

### L-06 Hide the level; bring the refresher sooner
- Stage: S0
- Covers: CUR-09, QUX-18, UI-37 (lesson and card part), CUR-14 (quick part), C2
- What changes:
  - Remove standard code and "Grades 3-4" pills from the refresher.
  - Card style (`g-low`), voice pace and passage size follow the appearance grade, not `q.grade`.
  - Refresher trigger: 3 misses in the last 4 tries on a skill (today 5 in a row). Queue instead of overwrite when
    two are pending. "Not now" button; it returns next time.
- Files touched: `js/core/remediation.js`, `questions.js`, `ui.js` (HUD chip, with the UI workstream)
- Depends on: none
- Size: 0.5 h, Sonnet
- Done when: a text search of every student screen in a scripted run finds no "Grade" on a question or lesson and no
  "IN x.y" code; a simulated child missing 3 of 4 meets a lesson within 8 tries at the median.

### L-07 Read-aloud repairs and removal of the on-device voice
- Stage: S0
- Covers: AUD-02, AUD-03, AUD-04, AUD-06, AUD-07, AUD-26, GC-02, PERF-18, D12, D47
- What changes:
  - Read-aloud no longer depends on Music or Effects being on. "Mute everything" is its own button.
  - One `Q.speechFor(q)` builds all question speech for the card, Sled, Delivery and Cocoa. It respects "do not read
    the choices" on spelling and homophone items.
  - Sled and Delivery wait on `A.isSpeaking()`, not only the browser voice.
  - One `speakable(text)` with at least 60 test cases: 17,336; 1,000,000; 3 1/2; 2:05; 6 cm; 12 ft²; 90°; −.
  - Drop the on-device voice from the speech code. F-01 deletes the files (Piper, ONNX Runtime, eSpeak); land together.
  - Voice answers stay off by default; the teacher switch says plainly that Chrome may send the child's speech to
    Google, and uses on-device recognition where offered.
- Files touched: `js/core/audio.js`, `tts.js`, `g2p.js`, `voice.js`, `lib/`, `tools/make_web.py`, `sled.js`,
  `delivery.js`, `cocoa.js`
- Depends on: F-01 (same release). Workstream G owns the rest of `audio.js`: agree on edit order.
- Size: 1 h, Opus
- Done when: with Music and Effects muted a question is still read; the captured speech of an `e3_homophones` item in
  Cocoa contains no choices; the 60 cases pass; no `ort*` or `espeak` file is in the build.

### L-08 Solution steps on every math question
- Stage: S1
- Covers: WB-02 (b), WB-03, WB-04, WB-16 (parser), CUR-04, 07 B1, A7
- What changes:
  - One contract, merging 07 B1 and 08 section 3 (see Conflicts): `model {v, kind, expr, quantities, steps[], answer,
    tools[], setup, hints[], units}`; each wrong answer carries `why` (a mistake tag) and `feedback`.
  - Values are integers, `{n,d}` or decimal strings, never binary floats.
  - Helpers `M.one`, `M.chain`, `M.compare`; explanations are generated from `steps[].say`, so text and board cannot
    disagree.
  - Order: the 11 multi-step skills listed in CUR-04, the other arithmetic ones, then pictures (kind, tools and
    set-up, usually no steps).
  - One shared list of mistake tags with a teacher sentence for each (`content/error_tags.json`); ids at most 24
    characters to fit the database column.
  - No model means a blank board with the question. It never guesses. The text parser is deleted.
- Files touched: `js/skills/math.js`, `js/skills/model.js` (new), `content/error_tags.json` (new), `whiteboard.js`
- Depends on: L-03
- Size: 2.5 h, **Fable** for the contract and the first 11 skills, Opus for the rest
- Done when: 500 draws per skill and grade: replaying the steps gives the marked answer in 100%, every number in a
  step is in the question or is an earlier result, and `setup` never contains a result.

### L-09 The answer record
- Stage: S1
- Covers: QUX-04, QUX-17, WB-15, CUR-08, CUR-22, DASH-51 (question part), D26, 07 B3
- What changes:
  - `Q.answer(q, choice, meta)` is the only way to record an answer. It works out right/wrong, tries, time, rushed and
    mistake tag. `Q.record` stays as a thin shim until every game has moved.
  - One question clock, built on F-20's shared clock and pause: total, active (pauses removed), time in the workspace, and read-aloud length kept apart.
    Banner and toast timers pause with the game.
  - Record: item id, skill, question grade, level, both picks and both mistake tags, first try right, final right,
    tries, times, hints, workspace opened, tools used, read-aloud used, input type, game, context, build.
    "No answer" (child never steered, GA-08/GA-09) is its own result, not a miss.
  - Stored through 11's outbox shape (PLAT-65: UUID v7, IndexedDB, batches of 100). Until accounts exist it writes to
    a local 5,000-row log only. Refresher practice is recorded with a practice flag.
  - Extra fields requested from the platform workstream on top of PLAT-58: `correct_final`, `picked2`, `error_tag2`,
    `workspace_ms`, `tools` (bit set), `rushed` and `no_answer` flags, `stem` (160 characters, until the bank
    ships), and `ctx` values `santa` and `event`.
- Files touched: `js/core/questions.js`, `js/core/answer_log.js` (new), `save.js`, all nine games (call sites)
- Depends on: L-08 for mistake tags (can start without); F-20; PLAT-58 and PLAT-65 for upload
- Size: 1.5 h, Opus
- Done when: a scripted run through nine games writes one record per question with every field filled; opening the
  workspace for 10 s adds 0 to active time in all nine; records survive a tab close.

### L-10 The workspace, first version
- Stage: S1
- Covers: WB-01, WB-05 (layout), WB-07, WB-08 (typing), WB-09, WB-10 (undo, redo, clear), WB-13, WB-14, WB-16, WB-17,
  UI-05, A6, A8, D27, 07 B2
- What changes:
  - `SD.Workspace`: full-screen page over a paused, dimmed game. Header with the question, speaker and hint; tool rail
    with 56 px buttons; work area; picture panel; answer bar with the same choices. Layouts in 07 B2.
  - Heights at 1366x600: header 64, answers 96, work area about 440. Grid cells 48 x 56; long-division templates use
    40 px rows so a 4-digit division (10 rows) still fits.
  - **Typed place-value grid**, pre-built from the question's `setup`: carry and borrow boxes, partial products,
    long division, decimal column. Digits move left in + − × rows and right in a quotient. Nothing is auto-corrected.
  - **Text tool** (click anywhere, type; `*` gives ×, `/` gives ÷) and an on-screen **number pad** for touch.
  - Pen, eraser that removes whole strokes, "click to draw" for trackpads, undo, redo, undoable clear.
  - Tap to select an answer, Check to confirm; long-press crosses one out.
  - Opens for every grade and for ELA (question, passage, notes, cross-out), not only math from grade 2.
  - Work is kept per question through close, reopen and reload; keyboard works throughout; screen-reader labels.
- Files touched: `js/core/workspace/` (new), `css/workspace.css` (new), removes `whiteboard.js` and the drawing part
  of `math_tools.js`
- Depends on: L-08; design tokens from the UI workstream (can start with today's colours)
- Size: 3 h, **Fable**
- Done when: 948 − 915, 34 x 27, 1,368 ÷ 4 and 3.4 + 0.75 are each solved by keyboard only and by touch only; the work
  area is at least 1,010 x 420 at 1366x600; drawing holds 30 fps at 4x CPU slow-down.

### L-11 The workspace in every game
- Stage: S1
- Covers: WB-05, WB-06, QUX-13, QUX-16, A6, A8; the shared part of GA-05
- What changes:
  - `ctx.onWorkspacePick(i)`: an answer picked on the workspace is the answer. Sled and skating steer to that gate,
    fishing hooks that fish, delivery takes that lane, cocoa serves that mug. Card games answer the card.
  - `ctx.choices([{label, pick}])`: one list per game drives the workspace, number keys, switch scanning and voice.
  - Closing gives a 3-2-1, reads the question again and holds moving answers for at least 4 s.
  - Question banners get a small picture (120 px) and stacked fractions on gates, so 12 picture skills can finally
    appear in the in-world games.
  - "Untimed questions" switch per class and student: in-world questions wait for the child.
  - Works in the refresher and the audio-only games too.
- Files touched: `js/core/games.js`, `ui.js`, all nine games
- Depends on: L-10; coordinate with the games workstreams (they edit the same files)
- Size: 2.5 h, Opus
- Done when: a script opens the workspace in all nine games plus the refresher at 1366x600 and 768x1024, picks the
  right answer there, and each game plays its normal right-answer result.

### L-12 One retry, hints, and feedback that fits the mistake
- Stage: S1
- Covers: QUX-01, QUX-02, QUX-03, QUX-08, QUX-15, WB-11 (worked steps), D26, GA-23, GA-41, UI-32, UI-33
- What changes:
  - Wrong tap 1: that choice greys out, one sentence about that mistake, a hint, try again. Wrong tap 2: answer plus
    worked steps in the workspace.
  - Hint button with three steps: where to start, set up the tool, first step worked. Never the answer.
  - Hints and mistake sentences are **written without numbers** ("Which part goes first?"), so each is recorded once
    per question type rather than once per question.
  - One shared "after a miss" panel for all games: answer, reason, "Show me", Next. Game time waits.
  - In-world retry: wrong gate or fish goes away, the rest stay; sled and delivery bring the question back at the next
    set (agree with the games workstream).
  - The core returns `credit: first | retry | none`; the economy workstream sets the coins for each.
  - `Q.single({context})` serves one untimed question outside a game, for Santa's bonus (D51).
  - Card shows the round's reward filling; a bigger moment for "fixed it on the second try".
  - **(D78)** The shared "after a miss" panel holds Next for 4 seconds, in every game.
- Files touched: `js/core/questions.js`, `js/core/feedback.js` (new), games, `js/skills/*.js` (feedback text)
- Depends on: L-08, L-09, L-11
- Size: 2 h, Opus
- Done when: in all nine games a first miss allows exactly one more try and the record holds both; every math wrong
  choice built from a named mistake shows its own sentence; no hint text contains the answer (checked by script).

### L-13 Speech queue and one speech call
- Stage: S1
- Covers: AUD-05, AUD-08, AUD-13, QUX-14 (speed control), the reader rows of AUD-23, the speech part of AUD-24
- What changes:
  - `SD.Audio.speak(lines, {priority})` with four levels: question > lesson and feedback > banner > characters. Lower
    ones wait up to 1.5 s, then drop. Only answering, replaying or leaving stops a question.
  - Turtle / rabbit speed next to the speaker, working on recorded clips without changing pitch. A Reader volume.
  - Decoded clips limited to 12 MB; clip files named by content.
  - Captions show the spoken words. `onWord` is available for highlighting.
- Files touched: `js/core/speech.js` (new, split out of `audio.js` and `tts.js`)
- Depends on: L-07; workstream G provides the `reader` bus and ducking (AUD-29)
- Size: 1 h, Opus
- Done when: an achievement fired during a question no longer cuts it; at slow speed a clip lasts about 1.25x with its
  pitch within 1%; memory for clips stays under 12 MB in a 40-question run.

### L-14 Item bank format, checkers and automatic tests
- Stage: S1
- Covers: CUR-13 (format), CUR-23, D47 (format), D8 (states)
- What changes:
  - `content/skills.json`: name, prerequisites, levels, question grades each level serves, answer types.
  - **Math bank rows are small:** `{id, template, params, hash}` (about 80 bytes). Text, choices and steps are built
    from the parameters by the generator; the hash proves the result has not changed since it was checked and recorded.
    If it changes, the item gets a new id and is re-checked and re-recorded.
  - ELA items and passages are full JSON, with evidence, source note and status
    `draft → checked → reviewed → live | pulled`. Only `live` ships. Rules in 08 "Content pipeline".
  - Generators take `make(level, seed)`; no `Math.random` in content.
  - Checkers: exactly one right answer; step replay; an **independent solver kept in a separate file** and written by
    a different agent; duplicates; longest-choice cue under 40%; sentence length by grade; banned pairs; code exists.
  - The solver is itself tested: mark a wrong choice as right in 5,400 items, all must be caught (08's method).
  - Runs in F-02's `npm test` on this PC and in F-03's automatic checks on GitHub.
- Files touched: `content/` (new), `tools/bank/` (new), `tests/`, replaces `tools/check_skills.mjs`
- Depends on: L-08, F-02, F-03
- Size: 2 h, Opus
- Done when: the GitHub check passes on today's 40 math skills and fails on each of 10 planted defects.

### L-15 Workspace kit, first set of math tools
- Stage: S1
- Covers: WB-07 (grade 1), WB-12, D27, 07 B2 (kit)
- What changes:
  - Objects that drag, snap and count: counters, ten-frame and double ten-frame, base-ten blocks (ten units join into a
    rod, a rod breaks apart), number line with labelled hops, fraction strips, plus today's hundreds chart and times
    table at readable size (cells at least 40 x 36).
  - Grade 1 opens on counters, ten-frame or number line, not on the pen.
  - The question's `tools` list decides which come first. Every drag also works as tap, then tap.
  - Open to every child by default. Each tool has an id so teachers can switch it off (switch arrives with L-17).
- Files touched: `js/core/workspace/kit/*.js`
- Depends on: L-10
- Size: 1.5 h, Opus
- Done when: each tool is usable by touch, trackpad and keyboard at 1366x600; 23 + 48 regroups with blocks; no tool
  shows the answer when opened.

### L-16 Voice pipeline, voice choice, and clean licences
- Stage: S1
- Covers: AUD-27, AUD-28 (pipeline), AUD-03, D12, D47; 09 "Build pipeline"
- What changes:
  - `tools/voice/`: export every spoken line, apply `speakable()` and pronunciation overrides (read, close, wind,
    live, lead...), render on this PC with Kokoro, trim, level to -18 LUFS, encode Opus 24 kbps.
  - Automatic check: a speech-recognition model writes down each clip and the text is compared. Mismatches, clipping
    and odd lengths are re-rendered or listed.
  - **Voice audition:** 10 sample lines in 3-4 voices for Michael to pick the narrator and two character voices.
  - Re-record all 206 existing clips (made through an unofficial route to Microsoft voices) and delete the old ones
    from the current files. They stay in the public repo's history unless Michael approves a history rewrite.
  - Add the new voice to F-01's third-party notices; confirm Kokoro's terms on its model page before the run.
- Files touched: `tools/voice/` (new), `assets/audio/voices/`, `THIRD-PARTY-NOTICES.md`
- Depends on: Michael's voice pick; permission to download the voice and recognition models
- Size: 1.5 h, Opus, plus machine time
- Done when: 206 new clips pass the check; a 500-item pilot reports real size, speed and mismatch rate; no file from
  `edge-tts` is in the current tree.

### L-17 Settings from the teacher, resolved per child
- Stage: S2
- Covers: CUR-20, D27, C2, DASH-04 (question part); feeds DASH-20
- What changes:
  - The learning code reads one resolved list from `GET /me/config` (PLAT-55): appearance grade, question grade per
    subject, skill rule (auto, focus, review, off), allowed tools, reading support, untimed, read-aloud.
  - Question grade is used **only** to choose questions. Size, stars, coins, card style and wording use the appearance
    grade or the reading-support setting.
  - Until L-29, focus = three times the weight, review = one third.
  - Skill list, codes and tool ids exported for the server and dashboard.
  - Guest play keeps today's device settings.
  - **(D85)** Question grade per subject may be **K**, below 1. It is private to the teacher and never changes the Grade Level (looks).
  - **(D81)** A teacher's lock on a child's level is part of the resolved list.
- Files touched: `js/core/questions.js`, `js/core/learn_config.js` (new), `tools/export_catalog`
- Depends on: L-01, L-04, L-15; PLAT-55, PLAT-62
- Size: 1 h, Opus
- Done when: a child set to look grade 5, ELA 2, math 4 gives screenshots identical to a 5/5/5 child apart from the
  questions; a tool switched off for one student is missing only for that student.

### L-18 The math bank: 40 existing skills, four levels, about 300 each
- Stage: S4
- Covers: CUR-05 (levels), CUR-12 (math), CUR-18, CUR-19, D47, GA-48
- What changes:
  - Rewrite each generator as `make(level, seed)` with four steps of difficulty per grade (examples in 08 "Skill
    graph"). Level 5 exists in the format but stays empty at launch.
  - A two-grade skill shares its middle levels between grades, so an item is recorded once.
  - Fill the gaps in CUR-18: 3-digit work in grade 2, 4-digit dividends in grade 4, remainders in grade 5,
    denominators 9 and 12 out of grade 4. Rhombus, trapezoid, octagon and primes only at the top level.
  - Pictures fade: full at levels 1-2, tap-to-reveal at 3, none at 4. Coins drawn without a number from level 2.
  - `tools/bank/build` draws candidates, keeps those that pass every checker and picks 300 spread over the number
    range (or all of them when fewer exist).
  - Release in three waves by grade; a skill without a bank keeps its live generator until its wave.
- Files touched: `js/skills/gen/`, `content/bank/math/`, `js/core/visuals.js`
- Depends on: L-08, L-14
- Size: 4 h, Opus (Fable to approve the level ladder first)
- Done when: 188 sets hold 300 items or are listed as "complete at n"; solver finds 0 wrong keys; a 20-day simulation
  at 30 questions a day shows under 5% repeats outside fact practice.

### L-19 Word problems, one and two steps
- Stage: S4
- Covers: CUR-06, A7
- What changes:
  - 25 original story templates per grade (125) in five structures, two-step from grade 2; four levels, 300 items per
    level and grade (about 48 number sets per template).
  - Short sentences (10 words in grades 1-2, 15 in 3-5), no trick words. Extra-number problems at level 4.
  - Each number in the story is linked to its step, so the workspace can highlight it.
  - Templates are language, so all 125 also go through both reviewers (L-22); the numbers go through the solver.
- Files touched: `js/skills/gen/word_*.js`, `content/bank/word/`
- Depends on: L-08, L-14, L-22
- Size: 2 h, Opus
- Done when: 6,000 items pass the solver and sensible-number rules (no 0.5 children, answers in a believable range);
  both reviewers pass every template.

### L-20 Data and graph questions
- Stage: S4
- Covers: CUR-07 (data)
- What changes:
  - New pictures: bar graph, picture graph with a key, line plot, table; readable at 300 px wide.
  - One- and two-step questions per grade; mean, median and mode in grade 5. About 4,000 items.
  - Winter data sets, some shaped like the child's own games (fish caught, cocoa sold).
- Files touched: `js/core/visuals.js`, `js/skills/gen/data_*.js`, `content/bank/data/`
- Depends on: L-14
- Size: 2 h, Opus
- Done when: the solver reads the values back from the drawn picture and agrees on 100%; each grade's Data Analysis
  standards move from 0 to touched.

### L-21 Sixteen new math skills for missing standards
- Stage: S4
- Covers: the content list in 08 "Missing standards to add first", items 4-7, 9, 10
- What changes (about 250 items x 4 levels each):
  - Fractions: halves and fourths of shapes; same-size fractions on a line; fraction x fraction; dividing with unit
    fractions.
  - Numbers: count and write to 120; odd and even; read and write to 1,000,000; decimals to thousandths.
  - Measuring: time between two clocks; buying and change; reading a ruler; joined-shape and triangle area.
  - Shapes and patterns: sides, corners and solids; lines and symmetry; coordinate plane; number patterns.
  - A refresher lesson for each.
- Files touched: `js/skills/gen/`, `content/bank/math/`, `standards_lessons.js`
- Depends on: L-14, L-18; L-25/L-26 for the ones that need typed or placed answers
- Size: 4 h, Opus
- Done when: math coverage rises from 46 of 107 standards to at least 80, counted by script from
  `standards.json`; solver finds 0 wrong keys.

### L-22 Double AI review line
- Stage: S4 (first package of the stage)
- Covers: D8, CUR-13 (review), DASH-63 (feed)
- What changes:
  - Two independent reviewers per item, with different models and different instructions; neither sees the other's
    result or **the marked answer**. Each answers the question cold, lists any other defensible answer, and checks
    grade fit, facts, kindness and grammar.
  - Live only if both pick the marked answer and raise nothing. Otherwise a third agent rewrites it (two rounds), or
    it is dropped.
  - Planted bad items (5%) measure each reviewer; a batch where a reviewer catches fewer than 95% is redone.
  - Every disagreement goes to a flag list Michael can read. Nothing waits for him.
- Files touched: `tools/bank/review/` (new), `content/flags.json`
- Depends on: L-14
- Size: 1.5 h, Fable for the instructions, Opus and Sonnet as the two reviewers
- Done when: on 200 items containing 20 planted defects both reviewers catch at least 19, and no planted defect
  goes live.

### L-23 ELA bank: 120 items per skill
- Stage: S4
- Covers: CUR-12, CUR-13, CUR-24 (rewrite), CUR-25, CUR-10
- What changes:
  - Move the existing items to JSON and put **all** of them through the reviewers, not only new ones.
  - Bring 25 fixed-bank skills from 943 items to 3,000 (about 2,057 new); the others to 120. Minimum to ship a skill: 60.
  - Three real levels per skill of 40 items; grades 4 and 5 stop sharing the same bank.
  - Give-aways removed: choice lengths balanced, compound words from a picture or meaning, "find the word" heard only,
    real words as wrong choices, better near misses for similes.
  - New language skills: words with more than one meaning, possessives, capital letters, comparing words, fact or
    opinion, text features (minimum 60 each).
- Files touched: `content/items/`, `js/skills/ela.js` (shrinks to templates)
- Depends on: L-14, L-22
- Size: 4 h, Opus writers, reviewers as L-22
- Done when: every skill has at least 60 live items and 25 skills have 120; the longest choice is right in under 40%;
  0 live items without two passes.

### L-24 Reading passages
- Stage: S4
- Covers: CUR-07 (passages)
- What changes:
  - 30 passages each for grades 1 and 2 (3 questions each) and 40 each for grades 3, 4 and 5 (4-5 questions): 180
    passages, about 720 questions. Lengths from 08 section 6.
  - Original stories and winter facts; each fact has a source note. Names and settings varied.
  - One passage is spread over several breaks; the text stays open beside the questions; the proving sentence lights
    up in the explanation.
- Files touched: `content/passages/`, `js/core/questions.js` (passage sessions)
- Depends on: L-14, L-22
- Size: 3 h, Opus
- Done when: 180 passages pass both reviewers and the word-count checks; grade 1 reading comprehension goes from 1 of
  10 standards to at least 4.

### L-25 New answer types, first set
- Stage: S4
- Covers: CUR-15, CUR-24, D6
- What changes:
  - Typed number (whole, decimal, fraction), tap the word, letter tiles, build the number, number line, put in order.
  - Used in question breaks and untimed moments. Fast action keeps quick choices.
  - Shared rules: tap-tap instead of drag, 48 px targets, keyboard, one Check button, a clear reading of equal answers
    (1/2 and 2/4, 8 and 8.0) set per item, one retry with a hint.
  - Comma questions become "tap where the comma goes", with a spoken version; left out when the blind setting is on
    if no spoken version exists.
- Files touched: `js/core/answers/` (new), `questions.js`, `workspace/`
- Depends on: L-10, L-12, L-14; GA-03 (Snowball swallowing keys)
- Size: 2.5 h, Opus
- Done when: each type works by touch, keyboard and switch at 1366x600, in the card and the workspace; 30 test entries
  per type are judged correctly; none appears in an in-world action moment.

### L-26 New answer types, second set
- Stage: S4
- Covers: CUR-15, D6; the building blocks for GC-29 and GC-30
- What changes: sort into bins, match pairs, rebuild the sentence, set the clock, pay with coins, build or read the
  graph, tap squares for area, fill the ten-frame. Offered to Cocoa and Bakery as ready parts.
- Files touched: `js/core/answers/`
- Depends on: L-25, L-20
- Size: 2.5 h, Opus
- Done when: same checks as L-25.

### L-27 Recorded voice: delivery to the Chromebook
- Stage: S4
- Covers: AUD-28 (playback), QUX-14 (word tracking), CUR-22, D47
- What changes:
  - Clips are packed one file per skill and level (a few MB), with a small index; the game asks for just the bytes it
    needs. This turns about 230,000 clips into a few hundred files.
  - Partial downloads cannot be put straight into the browser's cache store, so cut clips are saved in IndexedDB
    (40 MB cap, oldest dropped first).
  - Fetch the current and next question; the explanation only after a miss. Number and word choices share clips.
  - Order: recorded clip, stitched numbers (scores, coins, prices), browser voice. One question never mixes readers.
  - Word highlighting from saved timings. Clip length is stored, so reading time leaves the answer time.
- Files touched: `js/core/speech.js`, `js/core/clip_store.js` (new), hosting rules for `/voice/`
- Depends on: L-13, L-16, F-32 (hosting, separate upload, device store); the host must answer byte-range requests
  (check on Hostinger)
- Size: 1.5 h, Opus
- Done when: 40 questions download under 1.5 MB; speech starts under 300 ms after the card opens on a throttled
  school-speed connection when prefetched; offline, cached questions still speak.

### L-28 The full voice render
- Stage: S4 (after each content wave)
- Covers: AUD-28, D47
- What changes:
  - Render wave by wave: existing math first, then word problems, graphs, new skills, ELA, passages, 96 lessons,
    hints and mistake sentences.
  - Only `live` items are rendered; unchanged lines are skipped by content name.
  - Upload to the host, never to GitHub; the text list and index stay in the repo.
  - Machine time for about 230 hours of speech: 11.5 h at 20x real time, 4.6 h at 50x. The real speed is unknown until
    L-16's pilot.
- Files touched: host `/voice/`, `content/voice_index/`
- Depends on: L-16, L-18 to L-24, L-27; upload access from Michael
- Size: 1 h of agent time, Sonnet, plus the machine time
- Done when: every live item has a stem, choice and explanation clip or is listed as silent on purpose; the
  recognition check passes on at least 99%, the rest re-rendered or flagged; total size reported.

### L-29 Learner model: the right question next
- Stage: S4
- Covers: CUR-05, QUX-19, CUR-14 (full trigger), D7, C2, DASH-31 (version 2 input), GA-48
- What changes:
  - Per child and skill: level, streak, next review date, state (new, learning, practising, mastered, review).
  - Next question: 60% current focus, 25% due reviews, 15% mix; aim near 82% right; an easy one after two misses; the
    same skill returns 3-5 questions after a miss; no item repeats within 60 questions.
  - Start with simple rules (up at 8 of the last 10 over two days, down at 3 misses in 4). The ability estimate runs
    silently beside it and takes over after a few weeks of real data.
  - Skill prerequisites from 08's skill graph. The teacher's rules, locks, floors and caps always win.
  - **Badge by growth** (asked for by W-30): a skill also earns its badge when the child climbs two levels above where
    they started and holds it on two different days, with 20+ counted answers. Starting value, tuned by simulation.
  - The same function runs in the game and on the server, tested with shared examples.
  - **(D81)** The game may move a child one step at a time between easier and harder questions, inside the grade **and across grades**. The teacher is told, sees it in reports and can lock the child's level. The child never sees a level.
  - **(D85)** Moves may go between K and 1.
- Files touched: `js/core/learner/` (new), a PHP twin with the platform workstream
- Depends on: L-09, L-14, L-17, L-18; PLAT-54 (`skill_state`)
- Size: 2 h, **Fable**
- Done when: simulated children (weak, average, strong) settle at 78-86% right; a mastered skill falls from 3.3% to
  under 1.5% of questions; client and server agree on 10,000 replayed answers.

### L-30 Hidden placement and level suggestions
- Stage: S4
- Covers: CUR-05 (placement), D7, DASH-22 (engine side)
- What changes:
  - 10-12 placement questions per subject blended into the first two games. The child is told nothing.
  - Suggestions "ready to move up" and "needs support" with their evidence, using DASH-22's thresholds; rushed answers
    left out; one open suggestion per subject; "Not yet" hides it for 14 days.
  - A locked child changes only when the teacher clicks (D81).
  - **(D81)** Level moves may happen by themselves (L-29) unless the child is locked; suggestions remain as the teacher's notice and for locked children.
- Files touched: `js/core/learner/`, server job with the platform workstream
- Depends on: L-29; PLAT-58 (`level_suggestions`), DASH-22 cards
- Size: 1 h, Opus
- Done when: simulated children set one grade wrong get the right suggestion within 60 questions in at least 90% of
  runs, and well-placed ones get a wrong one in under 5%.

### L-31 Refresher lessons rebuilt
- Stage: S4
- Covers: QUX-09, CUR-14, UI-38, ECO-15 (event), DASH-01
- What changes:
  - Offered after the results screen as "Quick tip?" with "Not now"; the teacher can make it required.
  - First help is a worked example of the question the child missed; second the full lesson; third the earlier skill it
    builds on, plus a note to the teacher.
  - One idea per page, large moving picture, read aloud step by step. Three short pages in grades 1-2.
  - Two or three practice questions with the workspace, recorded as practice. Alerts belong to one child.
  - All 80 lessons rewritten to the shorter shape and double-reviewed, plus 16 new ones.
- Files touched: `js/core/remediation.js`, `content/lessons/` (replaces `standards_lessons.js`)
- Depends on: L-08, L-10, L-22, L-29
- Size: 2 h, Opus
- Done when: no page scrolls at 1366x600 or passes 30 words; practice shows up in the records; two children on one
  device keep separate alerts.

### L-32 Saved work for teachers
- Stage: S4
- Covers: D28, 07 B4
- What changes:
  - Saved: every missed math question where the workspace held at least 3 objects, and 1 in 10 right ones. As shapes
    and text, not a picture; 6 KB cap, typed work kept first.
  - Kept 30 days, visible only to that child's teachers, deleted with the account, switchable off per class.
  - Shown as a still picture beside the question on the dashboard.
  - Math typing accepts digits, signs and units only. ELA notes never leave the device.
- Files touched: `js/core/workspace/store.js`, new table and view with the platform and dashboard workstreams
- Depends on: L-09, L-10; accounts; the 30-day purge job (PLAT-83)
- Size: 1 h, Opus
- Done when: a missed 948 − 915 shows on the dashboard as the child left it; nothing older than 30 days remains; an
  estimate of 130 MB a month for 500 students is checked against pilot data.

### L-33 Workspace kit, second set, and a better pen
- Stage: S4
- Covers: WB-08 (pen), WB-10, WB-12, QUX-14 (tap to hear)
- What changes:
  - Pen: smoother mouse and trackpad lines, pressure for styluses, palm ignored, three widths, six colours,
    highlighter, straight lines, arrows, boxes, circles, jump arcs.
  - Tools: fraction circles, array and area model, clock with geared hands, coins and bills, ruler, protractor.
- Files touched: `js/core/workspace/`
- Depends on: L-10, L-15
- Size: 2 h, Opus
- Done when: a palm-plus-pen test on a real touch Chromebook leaves no stray marks; each tool passes L-15's checks.

### L-34 Reading and writing workspace
- Stage: S4
- Covers: WB-07 (ELA), 07 B2 "ELA workspace"
- What changes: passage on the left in 24-26 px type, tap a sentence or word to hear it; three highlighters with a
  meaning; "try it" puts a choice in the blank and reads the sentence; word-part and sound tiles; sentence strips;
  main idea / detail and cause / effect labels.
- Files touched: `js/core/workspace/ela/`
- Depends on: L-10, L-24, L-25
- Size: 2 h, Opus
- Done when: each ELA skill group opens with a fitting tool at 1366x600; reading a word aloud never gives a spelling
  answer away.

### L-35 Watching the questions themselves
- Stage: S4
- Covers: 08 "Content pipeline" step 5, D8, DASH-63 (feed)
- What changes:
  - Nightly check: items with 30+ answers from 10+ students that are under 40% or over 98% right, or where a wrong
    choice beats the key, go to the flag list.
  - A "pulled" list reaches every game at the next sync, without a new release.
  - Monthly tuning note for level difficulty.
- Files touched: server job, `js/core/questions.js`
- Depends on: L-09, L-14; DASH-63
- Size: 0.5 h, Sonnet
- Done when: a planted bad item is flagged after 30 simulated answers and stops appearing within one sync.

### L-36 Question service for shared activities
- Stage: S6
- Covers: D40, D29, D51 (question part), D48 (Class Blizzard, Neighborhood Tree), MP-105 (question side)
- What changes:
  - `Q.session({count, poolMs})`: pooled time (30 s x questions), workspace and one retry allowed inside it, calm
    notice in the last 20 s, unanswered counts as not correct (except Untimed, D91), returns the share correct.
  - `Q.single({context})` for Santa's bonus question, at the child's own level and untimed. That one
    call ships early, in S1 with L-12. W-05 changes Santa in S0, so it uses today's question card until then.
  - Class Blizzard: each child answers at their own level; the projector shows only the class total.
  - **(D91)** In the pooled break an Untimed child's unreached questions are left out of the group average; a right answer on the second try counts half.
- Files touched: `js/core/questions.js`
- Depends on: L-12, L-29; the multiplayer workstream
- Size: 1 h, Opus
- Done when: four scripted players with different speeds get the right pooled cut-off and share; no player's answers or
  level appear in any network message.

### L-37 The K question level, with picture answers
- Stage: S4 (may move earlier if the owner asks for a short K before the pilot)
- Pilot: no, after the pilot
- Covers: D85, D86 (question side)
- What changes:
  - **(D85)** One extra question level "K", below 1, for Math and ELA separately. A question level only: private to the teacher, never a Grade Level; the child looks like their class.
  - **(D85)** Content follows Indiana's kindergarten standards. ELA: letter names, letter sounds, first sound of a spoken word, rhyme, blending short words by ear, a few sight words. Math: counting to 20, small amounts at a glance (dots, ten frames), more / fewer, number recognition, one more / one less, adding and taking away within 5 then 10 with pictures, shapes, sorting, patterns.
  - **(D85)** Every K question is audio-first, with picture answers, three choices, no reading and no timer. Same coins as any level.
  - **(D85, D81)** Auto level may move a child between K and 1. Teacher screens offer K in the Math and ELA question grade.
  - **(D86)** Letter-sound questions are part of K, using the clips from L-38. Until those are in, K uses whole spoken words and letter names only.
- Files touched: `content/items/k/`, `js/skills/`, `js/core/questions.js`, `server/config/settings.php`, `teach/students/`
- Depends on: L-14, L-22 (double review), L-27 (recorded voice), A-43 (picture set); L-29 for auto moves
- Size: 4 h, Opus writers, reviewers as L-22
- Done when: a child set to K plays every game with the sound on and no reading needed; no K card shows a level or a timer; reports show K skills with their standard codes.

### L-38 Letter-sound clips: cut, check and load
- Stage: S4 (the cutter and review page can be built as soon as recordings arrive)
- Pilot: no, after the pilot
- Covers: D86
- What changes:
  - **(D86)** Use an open-licensed American English phoneme set only if it is good enough; otherwise the owner's own recordings (`23-phoneme-recording-plan.md`).
  - **(D86)** Pure sounds (/m/, not "muh"), even loudness, one voice.
  - A cutter (split on silence, match to the item codes, best take, even loudness, short fades) and a review page that plays every clip with OK / redo marks.
  - **No clip reaches a child until a teacher's ear has passed it.** Raw recordings never go into the repository.
- Files touched: `tools/voice/phonemes/`, `assets/audio/phonemes/`, `THIRD-PARTY-NOTICES.md` if a set is borrowed
- Depends on: the recordings or a licence check (`22-phoneme-audio-sources.md`)
- Size: 1 h, Opus
- Done when: every sound in the list has one approved clip; an unapproved clip is never built into the game.

### Totals
| Stage | Packages | Agent-hours |
|---|---|---|
| S0 | L-01 to L-07 (7) | 6.5 |
| S1 | L-08 to L-16 (9) | 17.5 |
| S2 | L-17 (1) | 1 |
| S3 | none; visual restyling of the card and workspace is the UI workstream's | 0 |
| S4 | L-18 to L-35 (18) | 38.5 |
| S5 | none | 0 |
| S6 | L-36 (1) | 1 |
| **All** | **36** | **about 64.5, plus roughly 5-12 h of voice rendering (unmeasured)** |
| Added 12-23 (D85, D86): L-37, L-38 | 2 | 5 (not in the total above) |

## Finding coverage table
"G" is the audio workstream. Other workstreams are named by their audit file.

| ID | Where it goes |
|---|---|
| WB-01 | L-02 (stopgap), L-10 |
| WB-02 | L-02 (a), L-08 (b) |
| WB-03 | L-02, L-08 |
| WB-04 | L-02, L-08 |
| WB-05 | L-10, L-11 |
| WB-06 | L-02, L-11 |
| WB-07 | L-10, L-15, L-34 |
| WB-08 | L-10 (typing), L-33 (pen) |
| WB-09 | L-10, L-15 |
| WB-10 | L-10, L-33 |
| WB-11 | L-02 (off), L-12 (worked steps after the answer) |
| WB-12 | L-15, L-33, switches in L-17 |
| WB-13 | L-10 |
| WB-14 | L-10 |
| WB-15 | L-09 |
| WB-16 | L-08, L-10 (deleted) |
| WB-17 | L-10 |
| QUX-01 | L-12 |
| QUX-02 | L-12 |
| QUX-03 | L-08 (tags), L-12 |
| QUX-04 | L-09 |
| QUX-05 | L-05 |
| QUX-06 | L-03 |
| QUX-07 | L-05 |
| QUX-08 | L-12 |
| QUX-09 | L-06 (trigger), L-31. Webhook removal handed to platform (PLAT-03, DASH-05) |
| QUX-10 | L-05 |
| QUX-11 | L-05 |
| QUX-12 | L-05 |
| QUX-13 | L-11 |
| QUX-14 | L-13, L-27, L-33 |
| QUX-15 | L-12 |
| QUX-16 | L-11; the 45 s multiplayer window is overridden by D40 (L-36) |
| QUX-17 | L-09 |
| QUX-18 | L-06; HUD chip shared with the UI workstream (UI-37) |
| QUX-19 | L-29 |
| 07 B1 | L-08 |
| 07 B2 | L-10, L-11, L-15, L-33, L-34 |
| 07 B3 | L-09 |
| 07 B4 | L-32, retention set by D28 |
| CUR-01 | L-01 |
| CUR-02 | L-04 |
| CUR-03 | overridden by D5: only the version field, in L-04 |
| CUR-04 | L-08 |
| CUR-05 | L-18, L-29, L-30 |
| CUR-06 | L-19 |
| CUR-07 | L-20, L-24 |
| CUR-08 | L-09 |
| CUR-09 | L-06, L-17 |
| CUR-10 | L-03, L-23 |
| CUR-11 | L-03 |
| CUR-12 | L-18, L-23 |
| CUR-13 | L-14, L-22, L-23; its human review step is overridden by D8 |
| CUR-14 | L-06, L-29, L-31 |
| CUR-15 | L-25, L-26 |
| CUR-16 | L-03 |
| CUR-17 | L-03 |
| CUR-18 | L-18 |
| CUR-19 | L-18 |
| CUR-20 | L-17; the picker screen is handed to dashboards (DASH-20) |
| CUR-21 | L-01 |
| CUR-22 | L-09, L-27 |
| CUR-23 | L-14 (solver and checkers); running them: F-02, F-03 |
| CUR-24 | L-25 |
| CUR-25 | L-03, L-23 |
| AUD-01 | handed to G (loud clicks) |
| AUD-02 | L-07 |
| AUD-03 | L-07, L-16 |
| AUD-04 | L-07 (code), files removed in F-01 |
| AUD-05 | L-13 |
| AUD-06 | L-07 |
| AUD-07 | L-07 |
| AUD-08 | L-13 |
| AUD-09 | handed to G (emote sounds) |
| AUD-10 | handed to G (jingle notes) |
| AUD-11 | handed to G (Beat Studio muted by Effects) |
| AUD-12 | handed to G (browser recovery); L-13 routes speech through its mixer |
| AUD-13 | L-13, L-27 |
| AUD-14 | handed to G; question voice target -18 LUFS is met by L-16 |
| AUD-15 | handed to G |
| AUD-16 | handed to G |
| AUD-17 | handed to G |
| AUD-18 | handed to G |
| AUD-19 | handed to G |
| AUD-20 | handed to G |
| AUD-21 | handed to G (keep the leak test) |
| AUD-22 | handed to G and dashboards; "voice only" must leave L-13's reader on |
| AUD-23 | L-13 for Reader volume and speed; the rest handed to G and UI |
| AUD-24 | L-13 for speech captions; sound captions handed to G |
| AUD-25 | handed to G |
| AUD-26 | L-07 |
| AUD-27 | F-01 (GPL files out, notices), L-16 (clips re-recorded, voice notices) |
| AUD-28 | L-16, L-27, L-28 |
| AUD-29 | handed to G; L-13 supplies `SD.Audio.speak` and needs its `reader` bus and ducking |
| AUD-30 | handed to G; "ten at once" cannot occur (D52) |
| AUD-31 | handed to G |
| AUD-32 | handed to G; range rules overridden by D52 |
| AUD-33 | handed to G and platform (server check of jingles) |
| AUD-34 | handed to G |

Picked up from other audits: UI-01 (question card), UI-05, UI-32, UI-33, UI-37 (lesson), UI-38, GA-22, GA-23 (core), GA-41,
GA-48, GA-66 (question target, L-29), GC-02, ECO-10 (detector), ECO-15 (event), DASH-01, DASH-04 (question part), DASH-51 (question part), PERF-18.
Left with their owners: UI-30 (picture label sizes, UI), GA-03 (must be fixed before L-25), GA-05 (each game's list),
GC-14 and GC-18 (games), GC-29 and GC-30 (Cocoa and Bakery redesign, using L-19 templates and L-26 parts).

## Conflicts and choices
| Topic | Positions | Choice |
|---|---|---|
| **What may move without the teacher** | D7: "nothing changes until the teacher clicks." File 08 moves levels by itself inside a grade; files 11 and 13 ask only for grade changes | **Owner to decide.** Built so levels can move by themselves inside the grade, but shipped as suggestions only until he says so. Recommended: allow it inside the grade |
| Levels per skill | 08 has 1-5; D47's size was worked out on 3-4 | Four at launch. "Mastered" already means level 4 passed. Level 5 stays in the format |
| Voice size | D47: 1.5-2 GB; this plan: about 2.2 GB | Keep 2.2 GB (it adds new skills and ELA, and the host has 20 GB). If the pilot runs high, trim sets to 240 items |
| Repo bank | 08: item JSON; D47: fixed bank | Math as small parameter rows plus a hash; ELA as full JSON. Keeps the repo small and every recording tied to its exact text |
| Solution contract | 07 uses `expr`, `ref` and nine layouts; 08 uses `quantities` and named args, seven layouts, exact decimals | One contract: 07's steps, hints and tools; 08's `quantities` (for highlighting numbers in stories) and exact values; layout names from 07 |
| Coins for a retry | 07: full/half/none; GA-23: 1 coin; GC-31: half | L-12 reports first / retry / none. The economy workstream sets one number for all games |
| "Too fast" rule | 07 and 13: max(800 ms, 120 ms x words); ECO-10: 1.5 s or 2 s by grade | The 07/13 rule everywhere, so coins and reports never disagree. Economy may tune the constant |
| Very fast answers in reports | 11 leaves them out of totals; 13 wants them counted separately | 13: count as "rushed", keep out of mastery |
| Record queue | 07: own endpoint, batches of 50; 11: shared sync, batches of 100 | 11's |
| Multiplayer question time | 07: 45 s each; D40: pooled 30 s x questions | D40 |
| Saved work | 07: 30-60 days; D28: about 30 | 30 days |
| Voice downloads | F-32: packs of about 1 MB fetched whole, so the offline cache can hold them; L-27: byte ranges out of larger packs | L-27's. Forty questions touch many skills, so whole packs could mean tens of MB, not 1 MB. Storing cut clips in IndexedDB keeps offline use. F-32 keeps hosting, upload and the store (40 or 60 MB cap: settle by pilot) |
| Target success rate | GA-66: about 75% right; 08: about 82% | 82%, one target everywhere |
| Free text from children | 07 has sticky notes; 13 says never record free text | Notes stay on the device. Saved math work allows only digits, signs and units, but **pen strokes can still spell words**, so it stays teacher-only |
| Answer on the workspace during action games (07 question 1) | The game plays it out, or the child must still steer | It counts, and the game plays it out. Requirement A8 asks for exactly this |
| Voice files | 09: about 45,000 files, or packs of 50; host file limit unverified | One pack per skill and level: a few hundred files, no dependence on the limit |

## Owner actions needed
- Pick the narrator and two character voices from the samples (L-16). This blocks all recording.
- Allow the download of the voice model and a speech-recognition model to this PC (free; sizes stated when asked).
- Decide whether to rewrite the public repo's history to remove the 206 old clips. It is disruptive; deleting them from
  the current files is the minimum.
- Upload access for about 2.2 GB of voice files on Hostinger, and a check that the plan's disk and file limits allow it.
- Try the workspace on the three student Chromebooks: trackpad, touch and, if there is one, a pen (L-10, L-33).
- On a school Chromebook, see which voices the browser offers and whether they speak with Wi-Fi off (the last fallback).
- Optional: read the flag list of ELA items the two reviewers disagreed on.

## Open questions for the owner
1. **Settled (D81): yes, inside the grade and across grades, one step at a time, with a teacher lock.** Was: may the game move a child between easier and harder questions by itself (recommended), or
   should even that wait for your click?
2. Should the public repo's history be cleaned of the old voice clips, or is removing them going forward enough?

## Bullets for Michael

**The whiteboard becomes a full-screen workspace**
- Opens full screen, with the question and its picture at the top the whole time (new)
- The answer choices are on the workspace, so a student can answer while still seeing their work (new)
- Type numbers into a place-value grid with carry and borrow boxes, no drawing needed (new)
- Long multiplication, long division and decimal grids set up with the columns lined up (new)
- Click anywhere and type, for notes and number sentences (new)
- On-screen number pad for touch screens (new)
- "Click to draw" pen for touchpads: click once to start, click again to stop (new)
- Undo, redo, and a Clear that can be undone
- Smoother pen lines, more colours and widths, a highlighter, straight lines and shapes (new)
- Better stylus support, and a resting palm no longer draws
- Students can cross out answers they have ruled out (new)
- Works in all nine games and in refresher lessons, and pauses the game while open
- In action games, the answer picked on the workspace counts and the game plays it out (new)
- A 3-2-1 countdown and a re-read of the question when returning to the action (new)
- Work stays put if the student closes the workspace or the page reloads
- Now available for grade 1 and for reading questions, not only math from grade 2 (new)
- Everything works with the keyboard, and buttons are bigger
- Until it is ready: a quick fix makes today's board bigger and stops it covering the question on the question card

**The worked math always matches the problem**
- Two-step problems show both steps in the right order
- Comparing numbers or fractions no longer shows up as a subtraction problem
- Explanations come from the same steps, so the words and the board always agree
- If the game does not know the steps, it shows a clean board instead of guessing
- The board no longer writes out the answer while the question is still open

**Math and reading tools**
- Counters, ten-frames, base-ten blocks, number lines and fraction strips that students move around (new)
- Fraction circles, area models, clocks, coins and bills, a ruler and a protractor later on (new)
- Tools are open to everyone, and you can turn any of them off for a class or one student (new)
- Reading tools: colour highlighters, tap a word or sentence to hear it, word-part tiles, sentence strips (new)

**Answering questions**
- One second try after a miss, with a hint, for fewer coins (new)
- A Hint button with up to three small steps that never gives the answer (new)
- Feedback about the exact mistake, such as "You added first. Divide before you add." (new)
- The same clear explanation after a miss in every game
- A bigger cheer for fixing a mistake on the second try (new)
- The question card fits a Chromebook screen, so the Next button and explanation are never cut off
- The speaker button moves outside the answers, so tapping it cannot count as an answer
- Accidental and lightning-fast taps are ignored, and guessing gets a kind "Take your time" (new)
- Number and letter keys choose answers (new)
- Larger text for grade 1 passages and sentence answers
- Clocks, coins and shapes can appear in the action games (new)
- An "untimed questions" switch for a class or one student (new)

**New ways to answer**
- Type a number, tap a word, spell with letter tiles, build a number, use a number line, put things in order (new)
- Later: sort, match, rebuild a sentence, set a clock, pay with coins, build a graph, fill squares for area (new)
- Comma questions become "tap where the comma goes"
- Fast action moments keep quick multiple choice

**More and better questions**
- About 300 checked questions for each math skill and difficulty level, or every possible one when fewer exist (new)
- Four difficulty levels inside each math skill, with pictures that fade as students improve (new)
- One- and two-step word problems for every grade, about 6,000 in all (new)
- Graph and data questions for every grade, about 4,000 (new)
- Sixteen new math skills, including fractions, larger numbers, elapsed time, making change, rulers, area, the
  coordinate plane and patterns (new)
- Reading and language questions grow to about 120 per skill, from about 37 in most today
- New language skills such as possessives, capital letters, words with several meanings, and fact or opinion (new)
- 180 original short passages with about 720 questions (new)
- Harder number ranges where the game stopped short of the grade's standard
- Far fewer repeated questions

**Mistakes fixed in today's questions**
- Questions with two reasonable answers corrected in eight skills
- Small grammar and wording errors fixed
- Rounded decimals keep their zero, and fraction questions say when they want simplest form
- Questions that gave their own answer away are rewritten
- "Equal" is the right answer more often in comparing questions
- "Mood" and "tone" are no longer mixed up

**Checking the content**
- Every math answer is re-solved by a separate checker before it can appear (new)
- Every reading and language question is reviewed by two independent AI reviewers who are not shown the answer (new)
- You can read a list of anything they disagreed on, but nothing waits for you (new)
- Questions that behave oddly with real students are flagged, and can be pulled from every game quickly (new)

**A natural voice for every question**
- Every question, answer and explanation is recorded in one high-quality voice, the same on every Chromebook (new)
- You choose the voice from samples (new)
- Each student downloads only what they hear, about 1 MB for 40 questions
- All 206 existing voice lines are re-recorded so the rights are clean
- The large voice download is removed from the game for good
- Read-aloud keeps working when music and sound effects are muted
- Large numbers, fractions, times and units are read correctly
- The game no longer reads spelling answers out loud in Cocoa
- Questions are no longer cut off by other voices
- Turtle and rabbit speed buttons and a separate reader volume (new)
- Words light up as they are read (new)
- Spoken lines also appear as captions (new)
- Voice answering stays off unless you turn it on, with a plain note about where the sound may go

**The right level for each student, kept private**
- Skills you turn off stay off in every game
- Math and reading levels are set separately, and apart from the grade the student appears to be (new)
- Students never see a level, a grade band or a standard code on a question or lesson
- Mark a skill as focus, review only, or off, for a class or one student (new)
- The game mixes current skills with older ones due for review (new)
- A quiet check during the first games estimates each student's starting level (new)
- You get "ready to move up" and "needs support" suggestions, and grade changes wait for your click (new)

**Refresher lessons**
- Offered sooner, after 3 misses in 4 tries instead of 5 in a row
- Shorter, one idea at a time, read aloud, starting from the question the student missed
- "Not now" is allowed unless you make lessons required (new)
- Practice questions in a lesson are recorded, and one student passing no longer clears another student's alert

**What teachers will be able to see**
- For every question: both tries, the mistake made, time, hints and tools used (new)
- Reading-aloud time is kept separate from thinking time (new)
- A child who never chose an answer is no longer marked wrong
- Saved work from missed questions and a few right ones, for 30 days, seen only by the student's teachers (new)
- Correct 2023 Indiana codes on every skill, ready for the 2026 set to be added later

**Playing together**
- In multiplayer question breaks, each student has their own questions and one shared pool of time to use (new)
- Santa's bonus question is at the student's own level and is never timed (new)
- In whole-class review, every student answers at their own level and only the class total shows (new)

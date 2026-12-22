# Accessibility, input, compatibility, save robustness and QA: audit and improvement plan

Audit agent 14. IDs `A11Y-`, `COMPAT-`, `QA-`. Game at git HEAD 99478a9, headless Chrome at **1366x600** unless
stated, one pass in headless Firefox. Screenshots: `snow-day/shots/review/audit-14/`. Test scripts and logs:
`/tmp/claude-1000/s/487352783984/scratchpad/14/` (temporary). Nothing in the game was changed.

## Summary
- Good base: 12 accessibility options exist, question cards work by switch scan, a spoken "Audio Village" plays a quiz end to end, touch input is clean, colour is rarely the only cue.
- But each mode covers only the question card or one screen. **Switch scanning cannot leave the title or the town**; 7+ modes barely reach the games.
- Keyboard: modals do not take focus or trap it, Escape mostly does nothing, the results card never gets focus, the closed question card stays in the tab order.
- Blind mode asks "What time does the clock show?" with no text alternative (every SVG is `aria-hidden`).
- Compatibility: WebGL failure is a **blank blue screen**; context loss too. Firefox runs all 9 games without errors.
- Saves: a corrupt save is overwritten, two tabs silently destroy each other's data, quota failure is silent.
- Biggest wins: one focus/dialog manager, one input-action layer for games, fixed large-print CSS, visual text alternatives, save write-guard. Mostly S and M work.

## How it works today
| Piece | Where | Notes |
|---|---|---|
| Options | `js/core/access.js` `OPTIONS`; `save.js` `ACCESS_DEFAULT` | blind, voice, dyslexia, largePrint normal/large/xlarge, highContrast, colorblind, switchScan 0/1500/2500/4000, untimed, sensoryCalm, captions, hundredsChart, multTable |
| Apply | `Access.apply(player)` | body classes `a11y-*`, `E.reduceMotion`, only while a player is loaded (title and first-time creator get none) |
| Who can set them | Teacher settings (PIN, press and hold) > Players > Accessibility drawer | per player, per device; presets exist |
| Switch scan | `Access.startScan(list)` | only called for: audio hub, question answers, the wrong-answer Next button |
| Timers | `Access.timeScale()` 2.4 untimed, 1.6 switch | used by sled, skating, delivery only |
| Blind | `main.js showAudioHub`, `games.js runBlindAdventure` | keys 1-9, speech in; every game becomes the same quiz |
| Voice in | `js/core/voice.js` | Web Speech recognition of answers, plus keys 1-9, A-D, R |
| Announce | `#srLive` (polite), `#bannerText` aria-live, `#qCard` aria-live | |
| Pointer | `engine.js` pointerdown/move/up with capture, one handler | |
| Save | `localStorage['snowDay.v1']`, whole blob | see file 01 ARCH-04 |

## 1. Mode x screen matrix
W works, P partial, I ignored, B broken (blocks use). Basis: probe + screenshots for Large/XL, contrast,
colorblind, dyslexia, captions on town/card/board/settings/creator/results (`{mode}-{screen}.jpg`); game runs for
default, XL, switch, blind (`g-{mode}-{game}.jpg`); other cells from code (marked *).

| Mode | Title | Creator / closet | Town | Question card | Whiteboard | Results | Lodge shop | Teacher settings |
|---|---|---|---|---|---|---|---|---|
| Blind | I (silent) | B* | W (audio hub replaces town) | P (A11Y-07) | B* | B (A11Y-03) | B* | I* |
| Voice | I | I | P* (audio hub only) | W* (mic required; keys fallback) | I* | I* | I* | I* |
| Dyslexia | I | P | P | P (A11Y-13) | I | P | P* | P |
| Large / XL | I | P (tile labels collide) | P (buttons 20>23>27 px) | P (A11Y-08) | I (writing area stays 952 x 188 box) | W | P* | W |
| High contrast | I | P | I | P (A11Y-14) | I | P | P* | P |
| Colorblind | I | I (swatches unnamed) | I | P (badge overlaps digits) | I | I | I* | I |
| Switch scan | **B** | **B** | **B** | W | B* | **B** | **B*** | B* |
| Untimed | n/a | n/a | I (Brain Boost, A11Y-10) | W (no timer) | n/a | n/a | n/a | n/a |
| Sensory calm | I | P* | P (A11Y-12) | W* (confetti, CSS off) | W* | W* | P* | W* |
| Captions | I | P* | P | P | n/a | P* | P* | n/a |
| Hundreds / times table | n/a | n/a | n/a | W* | W* | n/a | n/a | n/a |

| Game | Blind | Large/XL (banner 30>36 px) | Switch | Untimed | Calm / reduced motion | Colorblind | Keyboard |
|---|---|---|---|---|---|---|---|
| snowball | P: generic quiz | P: banner only | B (no scan on Ready/build/throw) | **I** (60 s round) | P | I* | W* (arrows, Space) |
| snowman | P: generic quiz | P | B | n/a | P | I* | **B** roll (GC-17) |
| sled | P: generic quiz | P: gate signs tiny | B | W* | P | W* symbols | P* steer; tier buttons Tab |
| fishing | P: quiz (played to results) | P: fish tags not scaled | B (verified) | n/a (3-4 s bite) | P | I* | **B** (GA-04) |
| cocoa | P: generic quiz | P: mug tags not scaled* | B | n/a | P | I* | **B** (GC-17) |
| skating | P: generic quiz | P: gate signs not scaled | B | W* | P | W* symbols | W* |
| studio | P: quiz, no jingle saved | P | B after the quiz | **I** (GC-14) | P | I* | P (HTML buttons) |
| delivery | P: generic quiz | P | B | W* | P | W* symbols | W* |
| bakery | P: generic quiz | P | B after the quiz | n/a | P | I* | P (HTML buttons) |

Layout at 1366x600 with large print: no new page overflow. Problems: creator tile names overlap ("Gingerbread
coat", "Holiday sweater", `xlarge-creator.jpg`); card feedback and Next fall below the fold (same at default
size, file 03 UI-01); whiteboard is a thin strip (file 07, file 03 UI-05).

## Findings: keyboard and switch

### A11Y-01 Switch users are locked out before the first screen ends
- Type: bug | Priority: P0 (for any child who uses a switch)
- Evidence: `flow.log`: title `isScanning=false`, town `false`, fishing `false`, leave-game confirm `false`; only the question card `true`. `startScan` callers: audio hub, `questions.js` answers and Next.
- Problem: a single-switch child cannot pick their name, walk, choose a game, play, leave, see results off, or buy. Switch scan plus Brain Boost (A11Y-10) is a second dead end*.
- Proposal: one global scanner driven by a "screen stack": whenever a screen or dialog opens, scan its actionable items (title, creator rows then row items, town = list of destinations + dock, confirm, results, shop, pause). Canvas games register actions (fish 1-4, lane L/M/R, mug 1-3, "stack"). Auto-start whenever `switchScan>0`; add a two-switch option (step + select).
- Effort: L | Depends on: A11Y-02, A11Y-16

### A11Y-02 Dialogs do not take focus, trap it, or close with Escape
- Type: bug | Priority: P1
- Evidence (`kb.log`): Map: focus stays on the Map button, Escape leaves it open. Goals: Tab goes to Jump behind the dialog, Escape leaves it open. Emote and Ride wheels: not entered, Escape leaves them open. Leave-game confirm: focus stays on Home, "Keep playing" is 4 Tabs away through covered buttons, Escape leaves it open. PIN pad: Tab walks the dock, the banner and hidden answers. Only the mixer, PIN pad and town Play card handle Escape.
- Also: `#confirm`, `#townMap`, `#settings`, `#results` have no `role="dialog"` (`index.html`).
- Proposal: `UI.openDialog(el,{initialFocus,onEscape})`: set `role=dialog aria-modal aria-labelledby`, mark siblings `inert`, focus the safe default, restore focus on close. Use it for every overlay.
- Effort: M

### A11Y-03 Results card: no focus, Enter and Escape do nothing
- Type: bug | Priority: P1
- Evidence: `k2.log` and `flow.log`: focus is BODY; still open after Enter, Escape and 20 s. A blind player finished fishing and stayed on the card (`blind-results.jpg`).
- Proposal: focus "Back outside" after a 600 ms guard; Enter/Space/Escape activate it; announce the result in `#srLive`.
- Effort: S

### A11Y-04 Closed question card and hidden content stay in the tab order
- Type: bug | Priority: P1
- Evidence: title tab order: New player > Teacher > Sound > **"Read it to me" of the invisible question card** > body. After a round the old answer buttons are still reachable (`pin:` line in `kb.log`).
- Proposal: toggle `inert` (or `visibility:hidden` after the slide-out) on `#qCard` whenever it lacks `.open`.
- Effort: S

### A11Y-05 Question card does not receive focus and number keys do nothing by default
- Type: UX | Priority: P1
- Evidence: `card focus=BODY`; first Tabs go to ten town pins; key `1` gives no feedback. Keys 1-4/A-D exist only with voice or blind on. Same as file 07 QUX-07.
- Proposal: as QUX-07; always bind 1-4 and A-D, focus the title or first answer on open.
- Effort: S

### A11Y-06 Town keyboard gaps: direction pins dead, Space steals button presses
- Type: bug | Priority: P2
- Evidence: the 31x31 "Go to ..." pins are buttons that only listen for `pointerdown` (`town.js:3248`): Enter does nothing (`k2.log`). `town.js:1702` calls `preventDefault` on Space even when a HUD button is focused: Space on the focused Map button jumped instead.
- Also: arrows walk, Map > place > Yes works fully by keyboard (verified). Lodge shops need the child to walk onto an unmarked spot; Tab there reaches only Emote/Jump/HUD (no shop list).
- Proposal: use `click` for pins; skip the jump shortcut when `e.target` is a button; add a "Shops" list button in the Lodge.
- Effort: S

Keyboard loop summary (verified unless marked): pick player W, create character W (Tab + Enter; physical typing of
the name works; after "New player" focus drops to BODY), walk W, open a game W (via Map), play: snowball/skating/
delivery/sled W*, studio/bakery P, **fishing, cocoa, snowman B**; answer P (Tab far), results **B without extra
Tabs**, buy P (walk onto a spot*). Focus ring is visible everywhere tested (5 px sun-yellow) — keep.

## Findings: screen reader and blind mode

### A11Y-07 Visual questions have no text alternative; blind mode asks unsolvable ones
- Type: bug / content | Priority: P1
- Evidence: all SVG visuals are `role=img aria-hidden=true` because no caller passes `label` (`visuals.js:45-51`). Sampling 1,740 generated questions: 376 contain SVG, **307 pass `isAudioSafe()`** only because the spoken stem is over 22 characters (`questions.js:115-119`), across 19 skills, e.g. "What time does the clock show?", "How much money is this? Count the coins.", "How many sides does this shape have?", "Count the squares...", "What fraction is at the red dot?".
- Problem: a blind child is guessing and the teacher's report records it as a real miss.
- Proposal: (1) every `V.*` builds a description ("Clock: short hand just past 2, long hand on 3", "one quarter, two dimes", "a shape with straight sides: ..." without giving the answer); (2) replace the length test with an explicit `q.audioOk` set per skill; skills that cannot be voiced fairly (reading a clock face, counting sides) are swapped for audio equivalents in blind mode; (3) `role=img` + `aria-label` for sighted screen reader users.
- Effort: M

### A11Y-15 What is and is not announced
- Type: UX | Priority: P2
- Evidence: title says nothing on load and Tab to a player card says nothing (app speech); `#srLive` gets the question stem, not choices; choices are spoken by app TTS only; no canvas label (`role`/`aria-label` absent); no `<main>` landmark; `#qCard aria-live=polite` will make a screen reader re-read the whole card on each change (unverified with ChromeVox); colour swatches are named "Jacket color color 1" (`ui.js:916`), with no colour name; in-world answers (fish tags, gates, mugs) exist only in the 3D canvas; `#srLive` keeps stale text from a previous game.
- Proposal: spoken and `aria-label`ed player cards; canvas `role=img aria-label="Snow Day town"` with `aria-hidden` when a dialog is open; remove aria-live from the card and announce "Question 2 of 5: stem. Choices: ..." once; name colours; mirror in-world choices into a visually hidden list of real buttons (also solves switch and keyboard); avoid double speech when a screen reader is active (teacher option "I use a screen reader").
- Effort: M

### A11Y-17 Blind mode is one quiz in nine costumes, and cannot be started by the child
- Type: new feature | Priority: P2
- Evidence: audio hub and keys 1-5 work (`blind-hub.jpg`); `runBlindAdventure` (`games.js`) is shared. Closet and Lodge are listed in the hub but open visual screens with no audio path*. Blind mode can only be set behind the teacher PIN.
- Playable without sight today: the quiz only. Candidates for real audio play: snowball (stereo "throw from left/right, press the arrow"), sled (stereo hazard pings, answer lanes spoken left/middle/right), fishing (choices spoken in turn, press on the one you want, bite sound), studio (grid with spoken row/step, the best fit). Snowman, cocoa, bakery fit with spoken menus. Delivery and skating: keep the quiz.
- Proposal: audio menu for shop and closet; offer "Press H to hear the game" at the title; build sled and fishing audio versions first.
- Effort: L

## Findings: visual modes

### A11Y-08 Large Print does not enlarge long answers, in-world signs or the whiteboard
- Type: bug | Priority: P1
- Evidence: long (sentence) answers measure **24 px at normal, large and extra large** (probe, `large-card-long.jpg`); `.q-answers.rows1 .ans.long` (`curriculum.css:132`) out-ranks `body.a11y-large .ans.long`. Passage text in `q-body` is also not scaled. Default short answers are 55 px, "large" 52 px, XL 59 px. In-world tags are sprites and do not scale. Nothing applies on the title.
- Proposal: drive every font size from one `--a11y-mult` custom property (including passage, passage clues, sprites via a canvas scale, HUD chips); remember the setting on the title; test at XL in CI (QA-03).
- Effort: M

### A11Y-13 Dyslexia mode is mostly spacing and tint
- Type: UX | Priority: P3
- Evidence: swaps to Lexend, adds letter/word spacing and cream paper, highlights the stem (`dyslexia-card-long.jpg`). Passage, answers and in-world text stay the same size; long passage is about 17 px.
- Proposal: add size +15%, max line length about 65 characters, left alignment, sentence-by-sentence highlight during read-aloud.
- Effort: S

### A11Y-14 High contrast barely changes anything
- Type: UX | Priority: P2
- Evidence: `contrast-card-clock.jpg` and `contrast-hub.jpg` look almost identical to default: darker ink and white paper only; green/red button contrast failures (file 03 UI-13) remain; 3D scene and signs unchanged.
- Proposal: solid button colours at 7:1, 4 px outlines, opaque sign backgrounds with larger text, character/target rim outline, reduced snow and fog in this mode.
- Effort: M

## Findings: motor, cognitive, sensory

### A11Y-09 Untimed does not cover every timer
- Type: bug | Priority: P1
- Evidence: snowball round 60/90/120 s ignores `timeScale` (`snowball.js:84`); Studio timer (file 05 GC-14); fishing bite window 3-4 s (`fishing.js:807`, older grades lose the bite and wait again); correct answers auto-advance after 1.1 s (`questions.js`), toasts and banners expire on fixed timers. Sled, skating, delivery do scale. Slow devices also stretch clocks (file 01 PERF-16).
- Proposal: all timers go through `ctx.time(seconds)`; untimed = no countdown where possible (snowball ends on "Done"); never remove feedback without a button when untimed.
- Effort: M

### A11Y-10 Brain Boost interrupts Untimed and switch users
- Type: bug | Priority: P2
- Evidence: `main.js:88-93` checks only blind mode; a forced dialog appears after 180 s by default with no scan*. File 10 LOOP-01 covers its loop issues.
- Proposal: off when untimed or switch scan is on (teacher can override).
- Effort: S

### A11Y-12 Sensory Calm and reduced motion miss engine effects
- Type: bug | Priority: P2
- Evidence: `engine.js` lines 28, 683, 1011, 1325 read the local `const reduceMotion` (OS setting at load), not `E.reduceMotion`, so the in-game Sensory Calm option does not stop wisps, tree sway, squall strength or aurora. Falling snow is not reduced by either (inferred from code). OS reduced motion was emulated: `E.reduceMotion=true`, no running CSS animations in town. An OS change mid-session is not picked up.
- Also: no rapid flashing found; screen-edge flash in sled is one soft fade and is damped. Camera shake and bank are damped.
- Proposal: read `E.reduceMotion` live; listen for the media query change; calm = half snow, no camera bank/shake/FOV kick, softer music.
- Effort: S

### A11Y-18 Sound-only information has few captions
- Type: UX | Priority: P2
- Evidence: 10 caption entries (`audio.js` CUES) out of about 40 effects; `right`, `wrong` (card captions them), `win`, `combo`, `reelTick`, `chime`, `pour`, porch jingles and spoken lines from characters have none outside the card/banner. Bite, correct gate and hits have visual cues.
- Proposal: caption every effect that carries meaning and show spoken lines as subtitles when Captions is on; a "read it" speaker always pairs with text (already true).
- Effort: S

### A11Y-19 Reading load for non-readers
- Type: UX | Priority: P2
- Evidence: instructions are sentences ("Drag the snowball to roll it! It gets bigger as it rolls."); town card "Do you want to play Ice Fishing?"; grade 1-2 rely on read-aloud, which a teacher can turn off and which is silent until the first tap. Emoji-only chips.
- Proposal: every instruction has an icon animation (the "Drag me" hand in snowman is the model) and a repeat-speaker; grade 1-2 copy at 6 words or fewer.
- Effort: M

Consistent placement (good): Home top left, coins and sound top right, banner top centre, Jump/Map bottom right.
Colour-only cues: simulated deuteranopia (`cbsim-*.jpg`): right/wrong use tick/cross, clock hands differ in
length, answer signs use words. No blocking colour-only cue found on card, sled, fishing, skating, delivery,
closet (snowball, cocoa, bakery not simulated). The colorblind badges (A●, B▲) cover the first digit of short
answers (`colorblind-card-clock.jpg`): **A11Y-20** (bug, P3, S): put the badge in its own padding.

### A11Y-21 Target size and text size
- Type: UX | Priority: P1 | Effort: M | see file 03 UI-11, UI-12
- Measured here: town pins 31x31 (36 on tablet), "Hear this answer" 40x40 inside the answer, creator swatches 34x34 (44 of 73 creator controls are under 44 px). WCAG 2.5.8 minimum is 24 px (passes), but children need 48+.

### A11Y-22 No way to set accessibility without the teacher; OS text size is ignored
- Type: UX | Priority: P2
- Evidence: 0 `rem` units and 233 fixed `px` font sizes in CSS, so Chrome/ChromeOS "font size" does nothing (page zoom works). Comfort options (read aloud, calm, text size, captions) are PIN-guarded.
- Proposal: a small child-reachable "Comfort" panel on the sound button (text size, calm, captions, read aloud); teacher can lock; `rem`-based type scale; honour `prefers-contrast`, `forced-colors`.
- Effort: M

## Findings: input methods

| Interaction that uses a drag or hold | Required? | Tap-tap or key alternative (proposal) |
|---|---|---|
| Whiteboard drawing | **Yes** | Click-to-lock pen, type/stamp/grid tools (file 07 WB-08). The hardest trackpad gesture in the game |
| Snowman roll ("Drag me!") | No: clicking a point already rolls the ball there (verified, `tap-snowman1.jpg`) | Change copy to "Tap where to roll"; arrows + Enter |
| Snowball: move the kid by sliding the bottom 20% | Yes, to move | Tap left/right arrow pads; arrows exist |
| Snowball: Duck button | Hold | Option "tap to duck for 2 s" |
| Snowball: aim | No (tap throws) | Space auto-aims |
| Sled / delivery steer | No, but a tap moves only 2.6 of 10.6 | Follow pointer without button, tap a gate to go there (GA-26) |
| Skating | No (tap target) | fine |
| Town / lodge walk | No (tap to walk; hold to steer) | fine |
| Creator turn buttons | Hold or keys | each click turns 45 degrees (exists for keyboard) |
| Creator drag to spin | No | buttons |
| Sound sliders | No (click) | fine |
| Teacher button | 1.4 s hold | keyboard Enter opens the PIN; fine |
| Fishing, cocoa, studio, bakery | No drag | need key paths (GA-04, GC-17) |

### A11Y-16 No shared action layer for keyboard, switch, touch, gamepad
- Type: architecture | Priority: P1
- Evidence: each game adds its own `window` key listeners and pointer handler; 4 of 9 have no keys for the core action.
- Proposal: games declare actions (`ctx.actions.register({id,label,key,rect|3D anchor,onPress})`) and axes (`steer`); the layer provides keys, switch scan, hidden DOM buttons for screen readers, and gamepad. New D6 answer types (drag to order, number line, letter tiles) must be tap-to-pick then tap-to-place from day one, never drag-only (WCAG 2.5.7).
- Effort: L

### COMPAT-09 Touch, palm and multi-touch
- Type: bug / polish | Priority: P2
- Good (verified with touch emulation): swipes on the town and sled gave down/move/up with no `pointercancel`; `body` has `touch-action:none`, `user-select:none`, tap highlight off; context menu suppressed; no hover-only information (hover styles are inside `@media (hover:hover)`).
- Gaps (from code, unverified on a device): handlers do not filter `pointerId`, so a resting palm or second finger restarts a drag or moves the kid (file 04 GA-27); no `-webkit-touch-callout:none` or `-webkit-user-drag:none` (long-press/drag on portraits and SVGs); no `overscroll-behavior:none` (pull-to-refresh/back swipe); viewport meta has no zoom limit (correct for accessibility, `touch-action` blocks accidental pinch).
- Stylus: works as a pointer; palm rejection is in file 07. On-screen keyboard: only the "Find your name" search and pet name field open it; the creator uses its own keys. Check on a touch Chromebook that the pet field is not covered.
- Gamepad: none (`getGamepads` not used). Worth adding after A11Y-16 (S-M): it is also the path for adaptive controllers. P3.
- Proposal: track the first pointer only; add the CSS lines.
- Effort: S

## Findings: compatibility

### COMPAT-01 No WebGL = blank blue screen
- Type: bug | Priority: P0
- Evidence: Chrome with `--disable-webgl`: `THREE.WebGLRenderer: Error creating WebGL context`, then `E.onUpdate is not a function` at `main.js:84`; `#noThree` stays hidden, title never shows (`nowebgl.jpg`). `engine.js:10` is not in a try/catch; `E.ok` only checks that THREE loaded.
- Problem: managed devices with GPU acceleration off, or a crashed GPU process, show nothing at all.
- Proposal: wrap renderer creation; set `E.ok=false`; show the existing card with "Try closing other tabs or restart. Tell your teacher: code GL-1". Add a generic `window.onerror` "Something went wrong, Reload" card.
- Effort: S

### COMPAT-02 Context loss is a silent blank; the game keeps running
- Type: bug | Priority: P1 | see file 01 ARCH-14
- Evidence: forced loss: blank sky with HUD, no message; restore recovers (`ctx-lost.jpg`, `ctx-restored.jpg`). Started Sled Hill while lost: countdown ran on an invisible hill (`ctx-lost-game.jpg`).
- Proposal: pause timers and input on loss, overlay with spinner then Reload.
- Effort: S

### COMPAT-03 Chrome, Safari and Firefox floors
- Type: risk | Priority: P2
- JavaScript is conservative (no `?.`, `??`, `.at` array method, private fields; `roundRect` is feature-tested). CSS sets the floor:

| Feature | Min Chrome | Safari / iPadOS |
|---|---|---|
| `inset` (all overlays) | 87 | 14.5 |
| `:focus-visible` | 86 | 15.4 |
| `:where()` (whiteboard style) | 88 | 14 |
| `aspect-ratio` (map) | 88 | 15 |
| flex `gap` | 84 | 14.1 |
| `clamp()` | 79 | 13.1 |
| BigInt64Array (neural voice only) | 67 | 15 |
| WASM SIMD (voice; non-SIMD file shipped) | 91 | 16.4 |

- **State: support Chrome/ChromeOS 90+ (guaranteed), iPadOS 15.4+, Firefox 100+** (versions from knowledge, not run on old browsers). Add a boot check that says "This computer needs an update" instead of a broken layout. If Phase 2 adds modules or newer syntax, keep that floor in the build target. `ort.min.js` (532 KB) is loaded even on the live build that ships no model (unverified whether it parses it usefully).
- Effort: S

### COMPAT-04 Safari / iPad
- Type: risk | Priority: P2 | all unverified, no device
- 57 `vh` uses, no `dvh/svh`: bottom dock and card can hide under Safari toolbars. At 768x954 Jump and Map are cut off (`ipadP-card.jpg`, file 03 UI-02). `AudioContext` is unlocked on `pointerdown`, which normally works; verify speech and recorded clips on first tap, with the ring/silent switch, and after backgrounding. iOS recycles WebGL memory aggressively: run COMPAT-02. Website data is evicted after 7 days of non-use in Safari tabs, so local saves are not durable there.
- Proposal: `dvh` with `vh` fallback; `visualViewport` sizing; add iPad to the matrix.
- Effort: M

### COMPAT-05 Firefox
- Verified: town, card and all 9 games load with **no console errors**; same layout (card 980 px wide vs 992). No speech recognition (keys fallback), voice list differs. P3: add Firefox to the smoke test.

### COMPAT-06 Offline, flaky Wi-Fi, filters
- Type: robustness | Priority: P1
- Evidence: going offline after town load, Bakery and Lodge still worked (`offline-*.jpg`); clips and models not yet fetched would be missing (unverified). No service worker: a reload or discarded tab while offline shows Chrome's offline page. No loading or retry UI (file 01 PERF-17).
- Third-party requests observed: only `cdnjs.cloudflare.com` (three.js, source `index.html`; the live `make_web.py` build rewrites it to local). Fonts are local. Remaining outbound paths: the optional teacher webhook (`remediation.js:54`, posts student name to any https URL, `no-cors`: a privacy item for file 11) and Web Speech recognition (audio goes to the browser vendor; needs disclosure and district approval; COPPA/FERPA).
- Proposal: drop the CDN tag in source too (`document.write` fallback is also fragile); service worker precache with a version prompt; offline banner "Still playing, will save when online" once sync exists.
- Effort: M

### COMPAT-07 Zoom 125-150% and small windows
- Type: bug | Priority: P1
- Evidence: at 150% (911x400) the question card shows **half of each answer button** and needs a scroll with no cue (`zoom150-card.jpg`); town pins pile up (`zoom150-hub.jpg`). 125% (1093x480) scrolls 366/290. WCAG 1.4.10 requires reflow at 320 px wide / 400%: fails.
- Proposal: at heights under 520 px hide the question visual's margins, shrink title, 2x2 answers, sticky footer with Next.
- Effort: M

### COMPAT-08 Managed Chromebook restrictions
- Type: risk | Priority: P1 | policy behaviour unverified for this district
- Blocked storage: game shows "can't save" on the title and plays. Ephemeral/guest mode: everything is lost at sign-out: the strongest argument for account sync (D3) before the classroom test. Kiosk mode: backup download and print window will not work. Downloads and popups may be blocked. Microphone usually blocked by policy. Memory-saver can discard the tab: reload lands on the title.
- Print: there is no `@media print` for the game; only the teacher report window prints (file 13).
- Proposal: test sheet in QA-02; sync queue; a "Resume" card after reload.
- Effort: S (tests)

## Findings: save robustness (tests in `rob.py`; extends file 01 ARCH-04)

| Case | Result |
|---|---|
| Truncated JSON | 0 players, `canSave=false`, warning shown; **the first later `persist()` overwrote it; old player gone, no backup key** |
| `players` not an array | silently ignored, no warning, will be overwritten |
| Junk entries (`null`, `5`, `"x"`) | each becomes a phantom player "Player" (4 players shown) |
| v1 save (grade "9", coins "12", fight 120) | migrated correctly (grade 3, v2/v3, 60 s) |
| Quota exceeded | `canSave=false`, **no message**; title note stays hidden until a reload; coins appear to be earned and are lost |
| Two tabs | **stale tab wrote over the other: a new player and 9999 coins vanished** |
| 20 players, long names | names cut to 14 and wrap mid-word ("Wolfgangama/deu"), grid scrolls, search appears, OK |
| Heavy player (180 school days) | **144 KB each**; `persist()` 2.9 ms on this PC per such player; about 35 heavy players reach the ~5 MB origin quota |
| Clock changed | daily buckets follow the local clock; moving it back re-opens daily items and extends the 5-min PIN grace (code, unverified; managed clocks are usually locked) |

What is lost when a tab closes mid-game: coins paid live (`ctx.coins`) and every answer are already saved. The
game play count, best score and session record are only written at the end. **Snowman pays only at the end**
(all coins lost); studio/cocoa pay part at the end. Position and round progress are never saved.

### COMPAT-10 Guard the save before anything else (quick fix ahead of the new save layer)
- Type: bug | Priority: P0
- Proposal: on parse/shape failure copy raw to `snowDay.v1.corrupt.<time>` and never write over it; keep `snowDay.v1.bak` from the previous session; skip non-object players; listen to `storage` and merge by `updatedAt` per player (or block the second tab with "Snow Day is open in another tab"); show a visible "Not saving!" badge when a write fails; prune `stats.daily` over 60 days; save session on `pagehide`; pay snowman coins as they are earned.
- Effort: M

## 8. Compliance: WCAG 2.2 AA (assessment by this audit, not a formal conformance test)
| SC | Status | Finding |
|---|---|---|
| 1.1.1 Non-text content | Fail | A11Y-07, A11Y-15 (canvas, visuals) |
| 1.3.1 Info and relationships | Partial | dialog roles, landmarks |
| 1.3.4 Orientation | Partial | portrait loses Map/Jump |
| 1.4.1 Use of colour | Mostly pass | |
| 1.4.3 Contrast | Fail | file 03 UI-13 |
| 1.4.4 Resize text / 1.4.10 Reflow | Fail | COMPAT-07 |
| 1.4.11 Non-text contrast | Likely fail (pale ground rings, VIS-36) | |
| 1.4.12 Text spacing | Not tested | |
| 1.4.13 Hover content | Pass | |
| 1.4.2 Audio control / 2.2.2 Pause, stop | Partial: mixer exists; no pause in games except via Home dialog | |
| 2.1.1 Keyboard | **Fail** | fishing, cocoa, snowman, pins |
| 2.1.2 No keyboard trap | Pass | |
| 2.1.4 Character key shortcuts | Partial: R, L, digits single-key, cannot be turned off | |
| 2.2.1 Timing adjustable | Fail for children without the teacher setting | A11Y-09, A11Y-10 |
| 2.3.1 Flashing | Pass (none seen) | |
| 2.4.3 Focus order / 2.4.11 Focus not obscured | **Fail** | A11Y-02, A11Y-04 |
| 2.4.7 Focus visible | Pass | |
| 2.5.1 Pointer gestures / 2.5.7 Dragging | Fail (whiteboard; snowball slide) | table above |
| 2.5.2 Pointer cancellation | Partial: game actions fire on pointerdown | |
| 2.5.8 Target size 24 px | Pass | |
| 3.2.x Consistent behaviour/help | Pass | |
| 3.3.x Input errors | Pass (few inputs) | |
| 4.1.2 Name, role, value | Partial | canvas targets, swatches |
| 4.1.3 Status messages | Partial | results, coins, toasts not all in live regions |

**What a US district asks for:** usually a VPAT 2.5 Accessibility Conformance Report (WCAG and Section 508
editions), plus a student data privacy agreement. Under ADA Title II rules, public schools' web content is
expected to meet WCAG 2.1 AA, with compliance dates that began in 2026 for larger entities (confirm current dates
with the district; from knowledge, not checked). **To write one honestly:** fix the Fail rows or declare them
"Does Not Support"; test with ChromeVox on a real Chromebook, keyboard only, a switch, 200-400% zoom, and a
contrast checker; record versions and dates; name the evaluator; describe the known limits (3D games, blind play
is a quiz alternative); give a contact and an accommodation path; re-issue per release. Effort M after fixes
(**QA-06**, P2).

## 9. QA plan for Phase 2

### QA-01 Device and browser matrix (P1, S)
| Tier | Device | CPU class | Run |
|---|---|---|---|
| Must | The 3 student Chromebooks (record model) | Celeron N4000/N4020/N4500 or MediaTek MT8183 / Kompanio | full script, each release stage |
| Must | Touch Chromebook (2-in-1), laptop and tablet posture | any | input + rotation |
| Must | Oldest ChromeOS in the class fleet | - | boot + smoke |
| Should | iPad (9th/10th gen), Safari | A13/A14 | audio, vh, memory |
| Should | Windows laptop, Chrome and Edge, 125% scaling | i3/i5 | layout, voices |
| Could | Firefox latest | - | smoke |
| Before multiplayer | 3 Chromebooks on school Wi-Fi + 1 teacher device | - | file 12 |

### QA-02 Home script for 3 Chromebooks (P0 for the Jan 4 pilot, S)
Needs the **on-screen readout first (QA-07)**. Write one row per machine.
1. Settings > About ChromeOS: write model and version. Charge unplugged, close other tabs.
2. Open https://6uplabs.com/snowday/ (with `?perf=1` once built). Stopwatch: seconds to "New player". Note any blank or error.
3. Make a player on each. Write: did read-aloud speak? Which voice?
4. In town, walk for 30 s by trackpad, then by touch, then arrow keys. Write FPS, quality tier, any stutter.
5. Open Map > Sled Hill on all three at once. Write FPS during the run and seconds from "Yes" to playing.
6. Repeat step 5 for Snowball, Skating, Cocoa, Bakery.
7. Answer 5 questions. Open the whiteboard and write "24 + 18" on the trackpad. Note difficulty.
8. Go to the Lodge, buy one thing, change clothes. Write the coin total.
9. Zoom to 125% (Ctrl +), answer one question, note anything cut off; Ctrl 0.
10. Turn Wi-Fi off for one game, then on. Note what broke.
11. Close the lid 2 minutes, reopen. Note sound, picture, coins.
12. Close the tab mid-game, reopen. Write coin total and whether the player is still there.
13. Sign out of the Chromebook and back in (or Guest mode). Is the player still there?
14. Play 20 minutes straight. Press Search+Esc (Task Manager) at 1 and 20 minutes; write tab memory. Note heat, fan, reload.
15. Teacher: hold the Teacher button, download a backup.
Record sheet: model | OS | load s | FPS town / sled / snowball | tier | memory 1 / 20 min | problems (step number).

### QA-03 Automated tests on `tools/shot.py` (P1, M)
`tools/qa/run.py` generating step files, one browser at a time, fail on console errors:
1. Smoke per game (9): start, 6 s, screenshot, assert mode, quit; then finish() and results.
2. Accessibility matrix: each option x {title, creator, town, card (clock, coins, long ELA), board, results, shop}; assert computed font size grows with large print, no control off-screen without scroll, scanner active on every screen when switch is on. Base: `scratchpad/14/mm.py`, `games.py` (copy before cleanup).
3. Save fixtures: v1, current, truncated, junk, quota stub, two-tab, 30 players; assert nothing lost (`rob.py`).
4. Screenshot regression at 1366x600 with seeded random and frozen time; pixel threshold, human review of diffs.
5. Question bank: every skill x grade x 200: one correct answer, audio alternative for each visual, fits the card.
6. Failure injection: no WebGL, context loss, offline after load, reduced motion, CPU 4x.
7. Firefox smoke. `shot.py` is untracked in git (`git status`): commit it.
Extra driver need: fail the run on `[console.error]`, a seed-random hook, and a longer output cap.

### QA-04 Automated accessibility checks (P2, M)
Inject a local copy of axe-core per screen (needs adding the file); plus own probes: targets under 48 px,
text under 16 px, visible control without accessible name, focusable element that is covered or in a closed panel,
dialog without role/focus/Escape, Tab-walk order dump compared to a golden list, contrast from computed colours.

### QA-05 Release checklist (P1, S)
Tests green; bundle built by `make_web.py`; cheat off (`TEST_CHEATS`), no test hooks or debug overlay on by
default; PIN changed from the public-repo value until accounts replace it (`ui.js:104`); save-migration fixture
from the previous release passes; 3-Chromebook script steps 2-8; keyboard-only loop by hand; ChromeVox spot
check; Lighthouse/weight budget; bump asset version; tag release, keep the previous folder for rollback; after
upload verify the live files match and hard-reload once; changelog with known issues.

### QA-07 On-device performance and error readout (P0 before Jan 4, S)
`?perf=1` or Teacher settings toggle: fps, worst frame ms, draw calls, triangles, quality tier, load ms, heap
(if available), build id, "Copy report" / "Download". `SD.E.fps` already exists. Add an error ring buffer in the
same report (file 01 ARCH-05).

## Bigger proposals
1. **UI shell with a screen stack** (focus, Escape, inert, scan, announce in one place). Fixes A11Y-01..06, 15.
   Recommended first; M-L.
2. **Game action layer** (A11Y-16): every new or rebuilt game uses it. L, but cheaper than patching nine games and
   it also serves multiplayer emotes and gamepad.
3. **Questions render as data + accessible description** so card, in-world sprites, screen reader, captions and
   reports share one source (A11Y-07, 08). M, coordinate with curriculum work.

Suggested order: COMPAT-10, COMPAT-01, QA-07 (before pilot) > A11Y-03/04/02/05 > A11Y-08/07 > COMPAT-07/02 >
A11Y-16/01 > audio games.

## Good things to keep
Per-student profiles with presets; focus ring; tick/cross feedback; read-aloud and per-answer speakers; spoken
audio hub; choices hidden from read-aloud for spelling items; tap-to-move everywhere; pointer capture and
`touch-action`; local fonts; no third-party trackers; old-save migration; Firefox parity; offline tolerance once
loaded; OS reduced-motion support.

## Open questions for Michael
1. Do any students in the pilot classes use a switch, screen reader, magnification or AAC? This sets whether A11Y-01/07 come before or after the pilot.
2. Does the district require a VPAT before classroom use?
3. Is microphone voice answering allowed by the district, or should it be removed?

## What I could not check
Real Chromebooks, trackpad, touch screen, stylus, palm; real frame rate and memory discard; iPad/Safari; ChromeVox
or any screen reader; audible output (speech calls were logged, not heard); microphone recognition; managed-device
policies; old browser versions; a physical switch or gamepad; blind play of games other than Fishing; keyboard play
of snowball, skating, delivery, sled (read from code); shop purchase by keyboard; contrast ratios (taken from file 03).

# Apple and touch readiness audit (12-23)

**Read:** `main` at 6d5dc8a, plus these branch commits: sign-in 0e8a4f8, K level 3154977 (merged into `main` during this audit), tutorial 4121816, saves and sync 4dfde51, dashboard tour 32f8abc. Line numbers are from those commits.

**How each finding was checked**
- **Code** = follows from the code and the published Safari rules (MDN, WebKit source).
- **Emulated** = seen in Chrome with touch, a phone or tablet size and an iOS user agent. This proves layout and input, NOT Safari.
- **Stand-in** = Chrome with a small script that applies one documented Safari rule. It proves what our code does under that rule.
- **Device** = only a real iPad or iPhone can settle it.

Sizes used: phone upright 390x664 (also 375x553), phone sideways 750x340, iPad sideways 1080x735, iPad upright 810x1005.

## Which iOS versions work
| | Oldest iOS | Why |
|---|---|---|
| Game, as it is now | **16.4** | finding A1 |
| Game, after A1 is fixed | about 15.4 (from the code, not run) | no other blocking feature found |
| Teacher app | 16.0 | finding B9 |

A school iPad from 2018 (6th generation) is **in, if updated**: it can run iPadOS 17. The 2017 iPad (5th generation), iPhone 8 and iPhone X are in on 16.7. iPad Air 2, iPad mini 4 and iPhone 7 stop at 15.8: **out until A1 is fixed**. An iPad never updated past 16.3 is out too.

## A. Will break for most children

**A1. On iOS 16.3 and older, no question ever opens.** Certain (code + stand-in). Area: core game (whiteboard).
- `js/core/whiteboard.js:112`: `OP` uses regex lookbehind `(?<=`, which Safari has only since 16.4. The pattern is built at line 113, called for every question from `parseVerticalMath` (line 153) through `setQuestion` (`js/core/questions.js:515` at 6d5dc8a).
- Stand-in result: math AND reading cards fail with a SyntaxError and never open; the cocoa game ends with "Let's try another game".
- "Most" means most children on such a device. On 16.4 and newer nothing is wrong.
- Fix: rewrite `OP` without lookbehind. At the least, wrap `parseVerticalMath` in try/catch and return the plain "prompt" board.

**A2. After a lock screen, tab switch or phone call, music, sound effects and recorded clips stay silent until a reload.** Certain that our code never recovers (stand-in: 0 `resume()` calls after coming back and tapping twice); how often iOS recovers by itself: device. Area: core game (audio).
- iOS puts the `AudioContext` in state `"interrupted"`. `js/core/audio.js:90` and `:1266`, and `js/core/tts.js:48`, resume only from `"suspended"`.
- Fix: in all three, resume when the state is neither `"running"` nor `"closed"`.

**A3. The game's first spoken lines are silent.** Certain in the code and stand-in; confirm on device. Area: core game (audio); it helps the tutorial and K level too.
- iOS drops `speechSynthesis.speak()` without any error until one call has been made inside a tap. The town greeting (`js/core/town.js:3774`) and automatic question reading come from timers. With the rule applied, the greeting, the first question and "Tap the snow to walk!" were all silent; the hear button then worked.
- Each dropped line also counts as "speaking" for 4.5 to 25 s (guard in `A.say`, `js/core/audio.js`, just above line 1485), so music stays turned down.
- The tutorial's first line (`js/core/firstrun.js:177-186`) is affected; its "Let's go!" tap then unlocks speech (it speaks a silent line inside the tap). The K level recovers by itself with its big speaker button (seen working).
- Fix, one place: on the first `click` or `touchend` anywhere, speak one empty utterance at volume 0. The player-card tap then unlocks everything.

**A4. Upright iPad and any phone: the Map and Jump buttons are off the screen.** Certain (emulated). Area: tutorial branch, which already has the fix.
- On `main`, `css/town.css:2`: the bar is one row about 890 px wide. At 810 px Map and Jump are cut off; at 390 px Walk, Emote, Goals, Jump and Map are.
- The tutorial branch (`css/town.css:77-79`) wraps the bar; there Map was reachable at all four sizes.
- Fix: merge those CSS lines even if the tutorial itself is late.

## B. Will break for some children

**B1. Picture login on an upright phone: two of the twelve pictures cannot be reached.** Certain (emulated). Area: sign-in.
- `css/account.css:72` and `:106`: six columns stay at 390 px. Fox and tree are off the screen, penguin is cut, and the card scrolls only up and down. A child with one of them on the card cannot sign in unless the phone is turned.
- Fix: below about 520 px, show each row as 3 columns (`grid-template-columns:repeat(3,1fr)`).

**B2. Cookie Bakery on a sideways phone: "Box It!" is off the top.** Certain (emulated). Area: bakery.
- The panel is taller than the screen, so the child cannot finish a cookie by touch, only leave. Upright phone and iPad are fine.
- Fix: limit the `.bk-bar` height to the window and let it scroll (`touch-action:pan-y`).

**B3. Beat Studio on a phone.** Certain (emulated). Area: studio.
- `js/games/studio.js:54` and `:134`: height is `100vh - 295px`, which leaves about 50 px sideways, so only the voice buttons show. Upright, two of the note rows show and squares are about 8 px wide. iPad upright is usable (squares 38x42).
- Fix: under 500 px height, drop the 295 px allowance and scroll the grid; offer 8 steps on phones.

**B4. Hot Cocoa on an upright phone: one of the answer mugs is off the left side.** Certain (emulated, in two runs). It can be the right answer. Area: cocoa.
- `js/games/cocoa.js:1243`: a fixed camera. Turning the phone fixes it.
- Fix: move the camera back when the window is narrow.

**B5. There is no "please turn your device" message anywhere.** Certain (code). Area: core game.
- The other upright-phone troubles share this cause: the question title breaks into one letter per line (`css/style.css:253-256`), map places cover each other, top-bar chips run under the sound button, snowball's outer "+" spots are cut.
- Fix: one full-screen "Turn your phone sideways" card for upright windows under about 600 px, but NOT on the sign-in cards. It covers B4 and most of this list; B2 and B3 must be fixed as well, because they fail sideways.

**B6. Naming a pet zooms the page, and it may stay zoomed.** Zoom: likely; stuck: device. Area: core game (closet).
- `css/style.css:487`: the field's text is 13.5 px; iOS zooms into any field under 16 px. `touch-action:none` on `body` (`css/style.css:41`) may block pinching back. The field is also only 32 px high.
- Fix: 16 px text, 44 px height.

**B7. Players and unsent work can be deleted after 7 days without a visit.** Likely (Safari's rule for script-written storage). Area: saves.
- Applies to `localStorage` and IndexedDB, so to guest players and to events still waiting in the sync queue. What the server already has is safe. Nothing calls `navigator.storage.persist()`.
- Fix: send the queue at every chance (already the design), call `persist()` once after sign-in, and tell families that guest play on Apple devices is not permanent.

**B8. Google sign-in may show "Show this to your teacher" by mistake.** Device. Area: sign-in.
- `js/core/account_ui.js:222-223`: that card opens 1.5 s after the page gets focus back without an answer. On iOS Google's window is a separate tab and our page may be frozen meanwhile. A late answer is still accepted.
- From the home-screen icon the window may not be able to report back at all.
- Fix if seen: wait 5 s, and only while the page is visible.

**B9. Teacher app on iOS 15: every server call fails.** Certain (code). Area: teacher app.
- `teach/js/backends/http.js:10` uses `AbortSignal.timeout`, in Safari since 16.0.
- Fix: the `AbortController` pattern already used in `js/core/account.js`.

**B10. "Add to Home Screen" is a separate place.** Likely; device. Area: sign-in, saves.
- It has its own storage, so guests are not there and the child signs in again. There is no web app manifest or Apple icon.
- Fix for the pilot: tell families to use Safari, not the icon.

**B11. First tap and sound.** Device. Area: core game.
- `js/main.js:600`: sound is unlocked on `pointerdown`, which for a finger does not count as a full tap in every browser. Many buttons also unlock on `click`, so this shows mainly for a child who only touches the 3D picture.
- Fix: also listen for `pointerup` and `click`.

**B12. The ring/silent switch.** Device. Game sounds may be silent while the spoken voice is not, or both may be. Fix if wanted: `navigator.audioSession.type = "playback"` where it exists (check on the device).

**B13. Typing on the whiteboard.** Device. Area: core game (whiteboard).
- `js/core/whiteboard.js:698`: the full letter keyboard opens and may cover the board and the answers. The first tap on the canvas uses `pointerdown` focus, which may not open the keyboard; the Type button should. Finger drawing works (emulated).
- Fix: `inputMode="decimal"` is too narrow for signs; keep text, but move the board up using `visualViewport`.

## C. Cosmetic
- **C1.** "Saved on this Chromebook" on an iPad: `js/core/account_ui.js:616`, `:625`; `js/core/save.js:659`, `:662`, `:664`. Say "this device".
- **C2.** "Turn (A / D)" names keys that a tablet does not have (`js/core/ui.js`, turn pill).
- **C3.** Long press on a picture button may open Apple's save-image menu: `-webkit-touch-callout` is not set. Add `none` to `body`.
- **C4.** Targets under 44 px: town pins 31 px, turn buttons 40 px, name letters 33 px wide on phones, studio squares 38 px on iPad, bakery buttons 38 to 42 px on phones, Board button in cocoa 35 px high.
- **C5.** Logo fill missing before Safari 17.4: `css/style.css:100` uses `content:"..." / ""`. Put a plain `content` line before it.
- **C6.** `100vh` in the town map (`css/town.css:59`, `:62`) can be a little too tall while Safari's address bar shows. Use `dvh` with the `vh` line kept as fallback.
- **C7.** Low Power Mode holds Safari near 30 frames a second, just above our limit of 29.5 (`js/core/engine.js`, auto quality), so the picture may get softer.
- **C8.** On a sideways phone the title card hides most of a saved player's button behind "New player" (emulated).
- **C9.** Letter recordings must be **mp3 or wav**. The loader also accepts webm, which older Safari cannot decode.

## Games by touch alone
No game needs a keyboard or mouse; all use pointer events. "Reached" says how far the emulated runs got; no game was played to its end by touch.

| Game | Touch control in the code | iPad | Phone sideways | Phone upright |
|---|---|---|---|---|
| Snowball | tap to build and throw, hold Duck, slide low to move | fight reached | fight reached | playable, sides cut |
| Snowman | tap or drag, buttons | rolling and stacking reached | same | same; decorating not reached |
| Sled | drag or tap a side | ride reached | ride reached | ride reached, banner tall |
| Fishing | tap fish, Drop line, Reel in | reached | banner covers some answers | reached |
| Cocoa | tap a mug, Serve | reached | reached | **B4** |
| Skating | tap or drag | reached | reached | reached |
| Studio | tap squares | reached | **B3** | **B3** |
| Delivery | drag, tap a gate, Deliver | reached | start reached | reached |
| Bakery | buttons, tap the cookie | reached | **B2** | reached |

Town and lodge: tap or hold to walk; Jump, Map, ride and emote have buttons. Only looking up and down (Q/E) is keyboard-only, and Look Up has a button when Santa flies.

## Touch Chromebooks and tablets (Chrome)
A1, A2, A3, B7 and B8 are Apple-only. The layout findings (A4, B1 to B5) apply to any narrow window, including a Chromebook tablet held upright. Class codes, picture login and player names use our own on-screen keys, so the system keyboard is needed only for pet names, whiteboard typing and the search box for many players.

## Fine, checked (do not re-audit)
- One WebGL context. After a forced loss the town came back by itself (emulated; whether iOS restores it: device).
- Canvas size is safe: pixel ratio capped at 1.15 on Automatic, 1.5 on Sharpest. "Ultra" does not start by itself for Safari's "Apple GPU" name.
- No `preserveDrawingBuffer`, `OffscreenCanvas`, pointer lock or top-level await. `requestIdleCallback`, `navigator.locks` and `crypto.randomUUID` have fallbacks.
- Safe-area insets are used for top and bottom bars. The page did not scroll or zoom while dragging; the clothes panel scrolled by finger (emulated).
- Turning the device mid-game redraws at the right size without errors (emulated).
- All 206 voice clips are mp3. `getVoices()` arriving late is handled. The guard timer rescues speech that never ends.
- The save catches failed writes, shows a message, keeps coins safe and tries again. Private windows play but forget.
- Sync opens without IndexedDB, reopens it after an error, and saves on `pagehide`.
- The session cookie is first-party, HttpOnly, SameSite=Lax, and `/api` is on the same site: Safari's third-party cookie block does not apply. A student sign-in ends with the browser or after 12 hours, by design.
- No camera use in any page. A QR code is read by the device's own Camera app.
- Teacher app class list at phone and iPad sizes: no overflow (emulated, sample data).

## Not checked
- The dashboard tour on a small screen: it needs the local server, which was not started.
- Real Google sign-in, real Safari speech and memory limits.
- Snowman decorating and the ends of games on phones.

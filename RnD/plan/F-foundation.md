# Workstream F: Foundation, engine and performance

## Goal
- The game starts fast, survives bad school Wi-Fi, and holds a steady 60 fps, or a locked 30 on the weakest Chromebooks (D35), while the art gets much richer.
- We keep three.js (D13, D30), upgrade it, and move to modules with a build step. The game stays playable after every package.
- No child sees a frozen picture or loses a save silently. Every failure leaves a trace the owner can read.
- Every push is tested by machine. Every release is one approval, and undoing one is one command.
- Numbers from three real Chromebooks (D18), not guesses, set the final quality levels.

**How to use this file.** "01" to "15" are the audit files in `RnD/`. Sizes are rough agent-hours, not measurements.
**Totals:** 33 packages, about 219 agent-hours: S0 14 (60 h), S1 11 (102 h), S2 2 (6 h), S3 4 (40 h), S4 1 (6 h), S5 1 (5 h).

**Before the Jan 4, 2027 classroom window:** F-01 to F-09 come first. F-05 (subdomain) blocks Google sign-in, because the
sign-in address must be right the first time (PLAT-14). F-10 to F-14 can run beside them. Sign-in does **not** wait for S1,
except F-19 (save system), which can start straight after F-07 and is needed before cloud saves.

## Performance budgets per scene (the contract for all workstreams)
"Today" is measured in 01, "Measured: render cost per screen" (busiest reading per scene). Targets are proposals until
F-31 confirms them on the three Chromebooks. New art spends inside these numbers. Draw calls / triangles in view:

| Scene | Today | Target, medium and up | Target, low tier |
|---|---|---|---|
| Title | 41 / 105k | 35 / 70k | 25 / 40k |
| Creator, closet | 38 / 105k | 35 / 70k | 25 / 40k |
| Town, spawn | 179 / 224k | 90 / 160k | 45 / 90k |
| Town, worst view | 212 / 230k | 110 / 160k | 60 / 90k |
| Town + 10 classmates | 230 / 250k | 130 / 185k | 75 / 100k |
| Lodge | 62 / 87k | 45 / 75k | 30 / 50k |
| Snowball fight | 67 / 129k | 60 / 100k | 40 / 60k |
| Snowman | 41 / 142k | 40 / 90k | 30 / 55k |
| Sled | 79 / 216k | 60 / 120k | 40 / 70k |
| Fishing | 47 / 66k | 45 / 70k | 30 / 45k |
| Cocoa | 45 / 144k | 45 / 100k | 30 / 60k |
| Skating | 69 / 119k | 55 / 90k | 35 / 55k |
| Studio | 31 / 58k | 35 / 65k | 25 / 45k |
| Delivery | 43 / 124k | 45 / 100k | 30 / 60k |
| Bakery | 28 / 60k | 35 / 70k | 25 / 45k |

| Whole-game budget | Today | After S0 | Final |
|---|---|---|---|
| Title: requests / MB on the wire | 60 / 3.6 | 55 / 1.9 | 12 / 0.6 |
| Everything needed to reach town, MB | not measured separately | - | 2.5 |
| Repeat visit download | about 45 re-checks | near 0 | 0 before the title appears |
| Shader programs: title / town / whole session | 32 / 51 / 79 | same | 8 / 10 / 12 |
| Town script per frame, 4x slowdown | 19 to 27 ms | 15 ms | 10 ms alone, 14 ms with 10 classmates |
| Longest freeze after first load, 4x | 0.7 to 2.1 s | 0.5 s | 0.25 s |
| First town entry, script at full speed | 1.65 s | 0.9 s | 0.2 s |
| Town textures / geometry | about 32 MB / 20.5 MB held twice | same | 16 / 10 MB |
| Textures gained after 10 lodge trips | +40 | 0 | 0 |

Counts and bytes are hard gates in CI. Times use loose limits, because CI machines vary and draw without a graphics chip.

## Work packages

### F-01 Repo hygiene, licences, and removing the unused voice engine
- Stage: S0
- Covers: AUD-27 (files and eSpeak part), AUD-04, PERF-18, ARCH-09 (files part), D12, D14, D47, PLAT-72 (ignore list)
- What changes:
  - Commit `tools/shot.py`. Add `README.md`: what the game is, how to run, test, build and release it, and a folder map.
  - Move old notes (`DESIGN*`, `REVIEW-*`, `ROADMAP-AAA.md`, `PORTFOLIO-SCORECARD.md`, `STATE.md`) to `docs/history/`. Keep a short current `docs/STATUS.md`.
  - Remove the neural voice files: `assets/voices/`, `lib/ort*`, `lib/espeak/` (about 85 MB, and eSpeak is GPL). In the **same commit** drop the voice-engine tag from `index.html`, its patch in `make_web.py` (which exits if its pattern is missing) and the offline voice row in the picker. Recorded clips and the browser voice stay.
  - Add `THIRD-PARTY-NOTICES.md` with full licence texts for three.js, GLTFLoader and the five fonts. Read each licence at its source; do not write it from memory.
  - Add `LICENSE`: all rights reserved (D80).
  - `.gitignore`: add `node_modules/`, `.env*`, `config.php`, `*.sql`, `*.sql.gz`, `server/vendor/`, `test-results/`.
  - Do not rewrite git history: deleted files stay in old commits (`.git` is 77 MB). CI uses shallow clones. The 206 `edge-tts` clips stay until audio replaces them.
  - **(D80, D94)** `LICENSE` says all rights reserved. Old voice clips and engine are removed going forward only; public history is not rewritten for them.
- Files touched: root files, `lib/`, `assets/voices/`, `index.html`, `tools/make_web.py`, `js/core/tts.js`, `js/core/audio.js`
- Depends on: owner's licence choice (only the `LICENSE` file waits)
- Size: 3 h, Sonnet
- Done when: `git ls-files` shows no file over 1 MB except those listed in the README; the built game reads questions aloud as before; every shipped library and font has a notice.

### F-02 Test harness on this PC: Node, unit tests, smoke run
- Stage: S0
- Covers: ARCH-07, CUR-23 (running the checker)
- What changes:
  - Install the current Node LTS in the user's home folder. Add `package.json` with `check`, `test`, `smoke`, `build`. No runtime dependencies yet.
  - `check`: `node --check` on every script, then `tools/check_skills.mjs` on math and ELA.
  - `test` uses Node's own runner. First tests: save repair fixtures, currency display, unique catalogue ids and prices. Other workstreams add theirs in the same place: reward pay-outs (economy), question solver and two-step whiteboard checks (learning).
  - `tools/smoke.py`, built on `shot.py`: boot, create a player, town, each of nine games started and quit twice, lodge, closet tabs, title. It fails on any page or console error, or if textures or geometries end more than 2 above the first cycle. F-12's known leaks are listed as expected failures until fixed.
  - `shot.py` gains a `dist` mode that serves the built copy with the error hook, and seeds saves through its blank page only. Today, with a URL, it opens `css/style.css`, which will break once file names carry hashes.
- Files touched: `package.json`, `tests/`, `tools/smoke.py`, `tools/shot.py`
- Depends on: F-01
- Size: 6 h, Opus
- Done when: `npm test` and `npm run smoke` pass here, and a deliberate `throw` in one game makes the smoke run fail.

### F-03 Automatic checks on GitHub
- Stage: S0
- Covers: ARCH-07, CUR-23, PLAT-72 (repo part)
- What changes:
  - `.github/workflows/ci.yml` on every push and pull request: check, test, build, smoke in Chrome. Firefox runs nightly.
  - Runners supply Chrome and its driver; `shot.py` already reads `CHROME` and `CHROMEDRIVER`. Pin the runner image to `ubuntu-24.04`.
  - Upload one screenshot per screen plus a JSON of draw calls, triangles, programs, textures and bytes.
  - Secret scan fails the build on key-like strings or real email addresses. Third-party actions are pinned to a commit.
  - Dependabot for npm and Actions. Leave named, empty jobs for `server/` and `teach/`.
- Files touched: `.github/`
- Depends on: F-02; owner turns on secret scanning and push protection
- Size: 3 h, Sonnet
- Done when: a branch with a broken game shows a red check, and a clean one is green in under 10 minutes.

### F-04 Release pipeline to Hostinger, compression and safe headers
- Stage: S0
- Covers: ART-01, PERF-10 (no-build part), PLAT-08, PLAT-74 (static part), PLAT-91 (game part)
- What changes:
  - `make_web.py`: add `model/gltf-binary` to compression. The live site sends 2.34 MB of models raw; gzip makes that about 0.6 MB (01, PERF-10).
  - Stamp the build id into the page. Every script and style link gets `?v=<build>` and a one-year cache; `index.html` stays `no-cache`.
  - Load models when the first scene needing them is built, not at boot (01, PERF-10).
  - Headers from PLAT-74, with the content policy in report-only mode first. Move the inline script at `index.html:374` to a file, and always load three.js locally.
  - Workflow: push to `main` updates staging; a version tag plus the owner's approval updates production. Build, upload to a new release folder, switch over, smoke-test the live address.
  - Route: rsync over SSH (PLAT-91 option A). [Hostinger's guide](https://www.hostinger.com/support/1583645-how-to-enable-ssh-access/) indicates Premium includes SSH; confirm in the panel. Fallback: a built `deploy` branch the panel pulls (option C). Manual zip stays as the emergency path.
  - A deploy never deletes outside its own folder and never touches the private config. Platform adds its API steps to this same workflow.
- Files touched: `tools/make_web.py`, `index.html`, `js/core/assets.js`, `.github/workflows/deploy.yml`
- Depends on: F-03; owner: SSH switched on, credentials stored as GitHub secrets, production approval rule
- Size: 6 h, Opus
- Done when: `curl` shows compressed models, year-long caching and the headers; rolling back to the previous tag works in a rehearsal.

### F-05 Move to the subdomain without losing today's kids
- Stage: S0
- Covers: D31, D38, PLAT-14, PLAT-90 (staging address)
- What changes:
  - Serve the game at the new subdomain (name from the owner) with HTTPS, plus a password-protected staging subdomain.
  - **Catch: browsers keep saves per address.** A plain redirect would strand every current save on the old address, and with it the look and Founding Snow Friend proof that D38 promises.
  - So `/snowday/` keeps two tiny pages. One says "We moved!" and forwards. The other is a hidden hand-off page that passes the old save to the new address, by `postMessage`, checking the exact origin on both sides.
  - Both addresses share one site, so browsers should allow this read. Prove it in Chrome, Firefox and on one Chromebook first. Fallback: a one-tap "Bring my kid" button on the old page.
  - Never put save data in a web address (it holds names). Treat the import as untrusted: it goes through `normSettings`/`normPlayer` and stays on the device. It only runs if the new address has no save.
  - Mark imported players `legacy: true` so accounts can grant look, badge and hat later (PLAT-67, platform). Leave the old save where it is.
  - **(D79)** The signed-in version goes on its own subdomain; today's public game stays untouched until the new one is proven. Build and test the hand-off first, but switch on the "We moved!" forward only then.
- Files touched: `web/moved/`, `js/core/save.js`, `tools/make_web.py`
- Depends on: F-04; owner: subdomain name, creation, and a check that school filters allow it
- Size: 4 h, Opus
- Done when: a browser with an old save opens the old link and sees the same players at the new address; a second visit imports nothing twice.

### F-06 Crash safety: no more frozen pictures
- Stage: S0
- Covers: PERF-19, ARCH-05 (local part), ARCH-14, GA-13
- What changes:
  - Wrap each updater, timer and game `update` in the frame loop, and always draw. On a game's first throw, end it kindly ("Let's try another game"), keep earned coins, return to town.
  - `js/core/diagnostics.js`: catch page errors and rejected promises; keep the last 50 with scene, game and build. No names, no typed text.
  - Handle graphics context loss: pause, "One moment...", Reload button after 5 s; on return, rebuild targets one quality level lower.
  - Watchdog: paused over 60 s with no visible dialog is logged and resumed.
  - Replace the riskiest empty `catch` blocks (audio unlock, save, voice, game exit) with a logged soft error. The rest go during F-17.
- Files touched: `js/core/engine.js`, `js/core/games.js`, `js/core/diagnostics.js`
- Depends on: F-02
- Size: 4 h, Opus
- Done when: an injected throw in each game returns to town with a log entry; forced context loss in town, lodge and one game recovers.

### F-07 Save safety quick fixes
- Stage: S0
- Covers: ARCH-04 (parts 3 to 5 on today's format), ECO-17, PLAT-07
- What changes:
  - If the save cannot be read, copy the raw text to `snowDay.v1.corrupt.<time>` before anything writes. Today the next write replaces it with an empty list (01, ARCH-04). Offer a one-step restore.
  - Keep one rolling "last good" copy, refreshed daily.
  - Group writes: at most one per 2 s, plus at once on hide, page close and purchases.
  - If storage is full or blocked, say "This Chromebook can't save right now" instead of failing silently.
  - Goal progress uses stored counters, not the length of the sync queue (ECO-17). Remove the unused `email` and `googleSub` fields.
  - Move quality, volume and voice to `snowDay.device.v1`, which never syncs. F-13 and F-24 use the same key.
- Files touched: `js/core/save.js`, `js/core/achievements.js`
- Depends on: F-02
- Size: 4 h, Opus
- Done when: tests cover corrupt text, a full disk, old v1/v2 saves and a queue emptied by sync; goal totals do not change.

### F-08 Cheat off by default, alert webhook removed
- Stage: S0
- Covers: ARCH-06 (first part), ECO-24, PLAT-03, DASH-05
- What changes:
  - `TEST_CHEATS` becomes false unless the page runs on localhost **and** the address has `?cheats=1`. Update the `make_web.py` patch in the same commit, or the build stops.
  - Delete the alert webhook: setting, field and sending code. It can send a child's name to any address and fails silently. On-device alerts stay until the dashboard replaces them.
  - The teacher PIN stays for now as a speed bump and is documented as such. F-26 removes it.
- Files touched: `js/main.js`, `js/core/remediation.js`, `js/core/ui.js`, `js/core/save.js`, `tools/make_web.py`
- Depends on: F-02
- Size: 1 h, Sonnet
- Done when: "snowtest" does nothing on the live address, and a search finds no webhook code.

### F-09 On-device speed readout and scripted lap
- Stage: S0
- Covers: D18, D36, ARCH-05 (readout), ARCH-07 (real devices), MP-M7 (readout part), PERF-07, PERF-14, PERF-15 (measuring)
- What changes:
  - **Readout** at `?perf=1` or a teacher-settings switch. Large, photo-friendly text: fps (average and worst over 10 s), script time, frame time, draw calls, triangles, programs, textures, quality level, picture scale, memory where offered, screen size, graphics chip, build. Empty slots for classmates, relay delay and houses (MP-M7).
  - **Lap** at `?perf=lap`, about 6 minutes, hands-off: title, first town entry, fixed walk, each game 20 s with simple bot input, lodge, closet tabs, town again, then 2 minutes standing still to show heat slowdown.
  - The lap uses a throwaway player held in memory. It never writes a save, pays coins or records answers.
  - Each step records median and worst frame, longest freeze, time to first picture and programs built.
  - Short tests at the end: edge smoothing on and off (PERF-14), blur on and off (PERF-15), picture read-back (PERF-07), 30 fps lock.
  - The end screen is one table with green, amber and red against the budgets, plus "Copy report" and "Save file". Reports hold no names or accounts.
  - `tools/perf_compare.py` turns three reports into one side-by-side table.
- Files touched: `js/core/perf.js`, `tools/perf_compare.py`, `tests/perf/budgets.json`
- Depends on: F-06; F-04 to put it online
- Size: 7 h, Opus
- Done when: two laps on this PC agree within 10% on counts, the save is byte-identical before and after, and the owner needs only one link and one button.

### F-10 Fast walking map
- Stage: S0
- Covers: PERF-05, ART-02
- What changes:
  - `buildGrid`: loop over obstacles and mark only the cells each covers, instead of testing 39,176 cells against every obstacle.
  - `floodGrid`: an `Int32Array` stack and inline neighbours.
  - Keep a slow reference copy in the tests and compare cell by cell.
  - Expose a partial rebuild for one area, so decorations and ten lots can change without a full pass (MP-06).
- Files touched: `js/core/town.js:180-225`, `tests/`
- Depends on: F-02
- Size: 2 h, Sonnet
- Done when: both grids match the old code exactly, and the build takes under 15 ms here (was 675 ms).

### F-11 Shorter freezes between scenes, and a real loading screen
- Stage: S0
- Covers: PERF-01 (steps 1 to 3), PERF-06 (short term), PERF-17, UI-23 (technical part)
- What changes:
  - Turn off `checkShaderErrors` in shipped builds; keep it in development and CI.
  - Keep game materials for the whole session instead of rebuilding them on every start (01, PERF-01 step 2).
  - Compile each scene, footprints and spray included, before the fade lifts.
  - Start building the town in 8 ms slices once the title is usable. If a child taps early, show progress on their card.
  - A small animated snowflake on the fade after 400 ms, and an instant splash with the logo before scripts load. UI owns the final artwork.
  - Friendly error with one Retry button if the game cannot load.
- Files touched: `js/core/engine.js`, `js/core/town.js`, `js/main.js`, `js/games/*.js`, `index.html`
- Depends on: F-10
- Size: 7 h, Opus
- Done when: a second visit to any game builds 0 new programs, and no freeze after first load exceeds 0.5 s at 4x slowdown, not counting software shader compiling.

### F-12 Memory leaks and wrong-pose thumbnails
- Stage: S0
- Covers: PERF-09, MP-02, CHAR-29
- What changes:
  - `E.dispose` frees skeletons, instanced meshes and all non-shared texture slots, and respects the shared mark on textures.
  - Remote kids free their name-tag and face textures (MP-02 left open which ones leak: trace first).
  - `snapNow` refreshes each limb skeleton after posing, so cards of kids in different grades cannot borrow each other's arms.
  - Smoke run adds: 10 lodge trips, 5 rounds of `fakeRemotes(10)`, and a snowball fight played to the end. The audit did not measure the fight.
- Files touched: `js/core/engine.js`, `js/core/kid.js`, `js/core/town.js`, `tools/smoke.py`
- Depends on: F-02
- Size: 3 h, Opus
- Done when: texture count is flat over all three loops, and a grade 1 and grade 5 card drawn in one frame match the same cards drawn alone.

### F-13 A "Fastest" setting that is really faster, and the 30 fps lock
- Stage: S0
- Covers: PERF-03, PERF-04 (quick fix), PERF-14, PERF-15, UI-26, D35
- What changes:
  - Quality levels become a data table. Low: draw distance 60 m, earlier simple models, half the small decorations, snow x0.3, slower far animation (01, "Adaptive quality").
  - Edge smoothing is chosen at page load from the saved device level: off on low, on otherwise. F-09 numbers settle the default.
  - Remember the settled picture scale per scene, start there next time, react in 1 s steps, and never rebuild materials mid-play.
  - **30 fps lock:** if a device cannot hold 50 fps for 5 s at its lowest scale, draw evenly at 30. Try 60 again only at the next scene change.
  - Remove live blur from direction pins, map and yard dialogs; use solid translucent colour.
- Files touched: `js/core/engine.js`, `js/core/town.js`, `css/town.css`, `css/style.css`, `css/access.css`
- Depends on: F-07 (device key), F-09
- Size: 5 h, Opus
- Done when: at town spawn, low draws at most 120 calls and 130k triangles (today 177 / 224k), and frame gaps under lock stay within 33 ms +/- 3 in a throttled test.

### F-14 First cut of town drawing work
- Stage: S0
- Covers: PERF-02 (steps 2, 3, 6, 7)
- What changes:
  - Merge loose props that never move into the town chunks; move flags and bunting in the shader.
  - One merged mesh per chunk for blob shadows, light pools and halos.
  - 48 m chunks for groups with few triangles.
  - Freeze transforms on everything static.
- Files touched: `js/core/town.js`, `js/core/engine.js`
- Depends on: F-12; merge after the look workstream's S0 town fixes, or agree on file order, since both edit `town.js`
- Size: 5 h, Opus
- Done when: spawn is at most 150 calls and the worst view 180, with before and after screenshots a reviewer cannot tell apart.

### F-15 Build step, stage one: same code, three bundles
- Stage: S1
- Covers: ARCH-01, PERF-10 (bundling)
- What changes:
  - Vite builds today's files in today's order into three minified bundles with hashed names: core, games, lodge and extras. No code is rewritten yet.
  - Build flags replace text patching: development, build id, cheats. `make_web.py` shrinks to packaging, then retires.
  - `npm run dev` gives a live-reload server.
  - The teacher dashboard shares the repo and token file but is **not** blocked by this: it may ship as plain modules first (see Conflicts).
  - Agree the folder layout from 01 "Target structure" now, so new code lands in the right place.
- Files touched: `vite.config.js`, `package.json`, `index.html`, `tools/make_web.py`
- Depends on: F-03, F-04
- Size: 6 h, Opus
- Done when: the built game passes the full smoke run, and all scripts together are at most 0.6 MB compressed (today about 0.97 MB with styles and page).

### F-16 Works through Wi-Fi drops, installs like an app
- Stage: S1
- Covers: PERF-10 (offline), ARCH-01, D36
- What changes:
  - A service worker keeps the shell, core and town. Hashed files come from the device; the page itself is tried online for 3 s, then taken from the device.
  - It never touches `/api/`, `/teach/`, the perf lap or Google sign-in requests.
  - Updates install quietly and switch on at the next title visit, never mid-game. A server "minimum build" can ask for a reload at a safe moment.
  - App manifest, icons and landscape mode, so Chromebooks offer Install and school admins can pin it.
  - **Off switch shipped from day one:** a tiny replacement worker that clears itself, rehearsed once on staging.
- Files touched: `sw.js`, `manifest.webmanifest`, `assets/icons/`
- Depends on: F-05 (never register it at the old address), F-15
- Size: 5 h, Opus
- Done when: with the network off, a second visit reaches town and plays a game; a new release appears after one title visit; the off switch works.

### F-17 Real modules, one step at a time
- Stage: S1
- Covers: ARCH-02, ARCH-08, ARCH-09 (code part), CHAR-31, GC-20
- What changes:
  - Convert leaf files first (utilities, currency, skills, questions, save), each still attached to `window.SD` until its users move.
  - Split the five giants by job: town, kid, lodge, UI, hub (01, ARCH-02).
  - Shared tables (items, prices, rewards, skill ids) become one package used by game, dashboard and server, with a generated `catalog.json` for PHP (PLAT-68 item 6).
  - One shared set of shape, particle, tween and drawing helpers replaces the 4 to 8 copies in the games.
  - A small event bus replaces cross-calls. Import rules are checked in CI.
  - Delete dead code and wrong header comments along the way. Pure moves and behaviour changes go in separate commits.
- Files touched: all of `js/`, new `packages/`
- Depends on: F-15; freeze one file at a time and announce it, since every workstream edits these files
- Size: 20 h, Opus (Fable for the dependency map)
- Done when: no file is over 1,500 lines, no import cycles remain, `window.SD` is only a debug handle, and smoke screenshots match.

### F-18 Game contract, game list and loading games on demand
- Stage: S1
- Covers: ARCH-03, PERF-10 (lazy games)
- What changes:
  - A game list file (name, icon, accent, unlock) so town signs do not need every game loaded.
  - One lifecycle: preload, build, start, update, pause, resume, dispose. `ctx` offers learning, audio, UI layers, clock and quality.
  - Each game becomes its own bundle with its own styles. The likely next games load quietly while the child is in town.
  - Optional network hooks for the shared snowball fight (multiplayer defines them).
  - Port games one by one behind an adapter; an old-style game still runs.
- Files touched: `packages/games/`, `js/core/games.js`
- Depends on: F-17 (core part)
- Size: 9 h, Opus
- Done when: the title loads no game code, and each game starts and stops alone in a test page.

### F-19 Save system built for accounts
- Stage: S1
- Covers: ARCH-04, PLAT-65 (client queue), PLAT-68 (item 2), D33, D38
- What changes:
  - Versioned save with ordered upgrade steps, each with a stored example in the tests.
  - Three stores: account (server-owned, read-only here), progress (coins as a list of signed changes with ids), device (never synced).
  - A sync queue in IndexedDB with no 200-entry limit; sending an entry twice changes nothing.
  - Guest play keeps local storage and today's function names, so games need no edits. Buying becomes awaitable.
  - Daily history is trimmed to 60 days only after the server confirms it holds it.
  - Sign-out wipes the account cache on shared Chromebooks.
- Files touched: `packages/state/`, `js/core/save.js`
- Depends on: F-07. It must **not** wait for F-17: accounts need it early. Agree the event shape with platform.
- Size: 9 h, Fable for the design, Opus to build
- Done when: tests cover upgrades, replayed batches, offline then online, two devices, and sign-out wiping.

### F-20 One clock and one pause
- Stage: S1
- Covers: PERF-16, ARCH-11
- What changes:
  - Round timers use real time, minus time hidden or paused. Physics keeps its safe step limit.
  - One pause and resume used by dialogs, whiteboard, hidden tab, context loss and lost network, each with a named reason.
  - Loose `setTimeout` game logic moves to the shared clock.
  - The clock accepts an outside source, so a shared match can follow the server.
- Files touched: `js/core/engine.js`, `js/core/games.js`, `js/games/snowball.js`, `js/core/ui.js`
- Depends on: F-06
- Size: 3 h, Opus
- Done when: a 60 s round lasts 60 s +/- 0.5 at 60 fps, 30 fps and a forced 7 fps, and a 30 s hidden tab does not use up the round.

### F-21 three.js upgrade with one shared material
- Stage: S1
- Covers: ARCH-13, PERF-01 (steps 4, 5), VIS-23 (technical contract), D13, D30, PERF-15 (vignette), ART-12 (the material it configures)
- What changes:
  - Pin one exact current release (the [migration guide](https://github.com/mrdoob/three.js/wiki/Migration-Guide) listed r189 on 2026-12-22). Never load it from another site.
  - Checked in that guide: `skinning` flag gone in r129, multisample target in r138, per-pixel Lambert from r144, new colour handling in r152, legacy lights changed in r155, classic script build gone in r161, WebGL 1 gone in r163. The last one means a device without WebGL 2 gets the friendly error page: F-09 checks all three Chromebooks first.
  - Write one owned `SDMaterial`. First match today's look exactly ("classic" values). Colours stay unconverted at first.
  - Rim, fill, snow and gloss become values, not separate programs. Compile-time switches only for skinned, instanced, ground detail, skin, sway and one small texture.
  - Reserve what the new art needs: palette-slot colour (15, "Conventions") and named day, dusk, night and indoor light presets. The art workstream then adds looks A and C (D23, ART-12) as values.
  - Compile everything in the background during loading. The lodge keeps the outdoor light set-up, with its warm light baked in.
  - Run on a branch, old and new side by side, until screenshots agree.
- Files touched: `packages/engine/`, `js/core/engine.js`, every custom shader in games, town, lodge and kid
- Depends on: F-15, F-17 (engine part), F-25 (picture compare)
- Size: 20 h, Fable for the material, Opus for the port
- Done when: at most 12 programs in a whole session, all screens within the agreed difference limit, and the lap on one Chromebook is no slower anywhere.

### F-22 Town at 90 draws
- Stage: S1
- Covers: PERF-02 (steps 1, 4, 5), PERF-12 (signs)
- What changes:
  - With one material, group static props by chunk only.
  - Instance or batch repeated props: lamps, benches, fences, trees, gift beacons.
  - All signs share one picture sheet, with a redraw path for data-driven text such as "Room N Lodge" (D24).
  - Leave a reserved draw budget of 40 calls for classmates and their houses (MP-52).
- Files touched: `packages/world/town/`, `packages/engine/`
- Depends on: F-21
- Size: 8 h, Opus
- Done when: the town rows of the budget table pass in CI.

### F-23 Asset loader and asset factory
- Stage: S1
- Covers: ARCH-12, ART-03 (manifest and budget part), ART-04 (loader part), PERF-11 (format), D22
- What changes:
  - One manifest for every model, picture and sound pack: name, hash, bytes, triangles, which scene needs it.
  - Loader: by scene, cached by hash, keeps bones, sockets and clips (today's loader drops them), retries once, then shows a simple stand-in.
  - Shipping format: compact numbers plus normal server compression, no decoder. That is about 24 bytes per vertex against 44 to 52 (15, "Compression"). Add a meshopt decoder only if loading proves slow on a Chromebook.
  - `tools/bake/` takes Blender files and code-built shapes, makes simpler far versions, checks budgets and writes the manifest. CI fails when a budget is broken.
  - Built files are committed, so only artists need Blender.
- Files touched: `packages/engine/assets/`, `tools/bake/`, `assets/manifest.json`
- Depends on: F-15; the art toolkit (ART-03) supplies the Blender side
- Size: 8 h, Opus
- Done when: the prototype kid, fox and pine load in the game through the manifest with working bones, and an oversized model turns CI red.

### F-24 Adaptive quality system
- Stage: S1
- Covers: PERF-04, PERF-03 (final), PERF-14 (final), D35
- What changes:
  - Four levels as data: low, medium (Chromebook default), high, ultra. Values in 01, "Adaptive quality".
  - Starting level: saved result for this device, else graphics chip, memory and cores, then a 1 s check on the title.
  - The governor tells a slow graphics chip from slow script. Slow chip: lower picture scale. Slow script: fewer full classmates, slower far animation, shorter distance, less decor, then the 30 fps lock.
  - Nothing rebuilds mid-play; bigger changes wait for the next fade.
  - Slowdown from heat is written back to the device record. A context loss starts one level lower.
  - The manual choice stays: Automatic, Fastest, Sharpest.
- Files touched: `packages/engine/quality/`
- Depends on: F-13, F-21, first F-09 results
- Size: 8 h, Opus
- Done when: scripted "slow chip" and "slow script" tests each pull the right lever within 3 s, no program is compiled during play, and a second visit starts at the settled level.

### F-25 Full test net: three browsers, picture compare, budgets
- Stage: S1
- Covers: ARCH-07, ARCH-15, DASH-91 (runner), ART-13 (picture-compare tool)
- What changes:
  - Playwright runs the smoke path in Chromium, Firefox and WebKit. `shot.py` stays for quick local work and slow-CPU tests.
  - Compare each screen with the last release at 1366x650, with fixed time of day, weather and random seed. Differences are reviewed by an agent or person, not accepted automatically.
  - Turn on the budget file: counts and bytes fail the build, times only warn.
  - Give the dashboard the same runner at its three sizes (DASH-91).
  - One manual iPad pass per release. WebKit in CI is not the same as Safari on an iPad.
- Files touched: `tests/smoke/`, `tests/perf/budgets.json`, `.github/workflows/`
- Depends on: F-15
- Size: 6 h, Opus
- Done when: a one-colour change to the snow is flagged, a 20-call increase in town fails, and the whole run takes under 15 minutes.

### F-26 Teacher PIN out of the game code
- Stage: S2
- Covers: ARCH-06 (final), PLAT-01, PLAT-06, PLAT-93 (client rule), DASH-92 (code part), D10, D33, ECO-24 (final)
- What changes:
  - Signed in: no PIN, grade picker, in-game teacher settings or backup import. The server's role and class settings decide.
  - Guest play: an adult sets their own device PIN on first use; only a salted hash is stored. `1225` leaves the source.
  - Test coins come only from an owner grant on the server. The cheat code is deleted.
  - Hard rule: if the server is off, slow (4 s) or says "off", the game plays exactly as the no-login game does.
  - The sign-in slice may ship before this. The PIN goes only when the dashboard covers every setting (DASH-92).
- Files touched: `js/core/ui.js`, `js/main.js`, `js/core/save.js`
- Depends on: F-19; platform roles and class settings; dashboard class settings
- Size: 3 h, Opus
- Done when: a search of the built files finds no PIN or cheat word; a student account cannot reach any teacher control, with the server up or down.

### F-27 Problem reports the owner can see
- Stage: S2
- Covers: ARCH-05 (reporting), PLAT-94 (client part), DASH-51 (device tier, fps band, build)
- What changes:
  - Send grouped, capped error reports to our own server: message, place in code, scene, build, device type. Never names, answers, account ids or typed text. No outside service.
  - Send one small speed summary per session: quality level, fps band, longest freeze, graphics chip group.
  - Platform stores them; the owner dashboard shows "what classrooms really run at".
  - If the server is unreachable, drop the reports quietly.
- Files touched: `js/core/diagnostics.js`, `js/core/perf.js`
- Depends on: F-06, F-09; platform's `/client-errors` endpoint
- Size: 3 h, Opus
- Done when: a test error on staging appears once in the owner view, 100 repeats count as one group, and a privacy check of the payload passes.

### F-28 Scenes prepared ahead of time instead of built on the Chromebook
- Stage: S3
- Covers: PERF-06 (final), PERF-11, PERF-12, PERF-13
- What changes:
  - Town first, then lodge, then each game as its new art lands: build static scenery on the PC, with soft shading and ground shadows baked in.
  - Baked shading must hold for day and night (D23), so bake sky shade only, not a fixed sun direction.
  - The walking map stays computed on the device (F-10), because lots and decorations change it.
  - Compact vertex data, with the spare copy freed after upload except where taps need it.
  - Far versions of each chunk at about 40% of the triangles, used everywhere on low.
  - Smaller sign and face pictures; drop spare canvases. Keep code-built: kids' looks, porch items, question pictures, sign text.
- Files touched: `tools/bake/`, `packages/world/`, `packages/games/*/scene`
- Depends on: F-22, F-23; art workstream's props and buildings (ART-11)
- Size: 14 h, Opus
- Done when: first town entry uses at most 0.2 s of script at full speed, the memory rows pass, and each finished game meets its scene budget.

### F-29 One-draw kids: engine side
- Stage: S3
- Covers: PERF-08, CHAR-27, CHAR-P3, ART-04 (render part), PERF-12 (faces)
- What changes:
  - Draw any kid as one skinned mesh plus one face, on the shared material. Art supplies body, hair and clothes; this package supplies drawing, face sheet, detail levels and caps.
  - Detail by height on screen with a margin against flicker, not by rank. Own kid about 8,000 triangles; near classmate about 4,000; middle about 900; far kids are small pictures drawn in one call.
  - Classmates' faces share one picture sheet, with blinking by swapping tiles.
  - Middle kids animate at 20 Hz, far ones at 10 Hz. Graphics-chip skinning at every level replaces the slow far-kid path.
  - Name tags: one sheet, one draw. Wheelchair and rides use the same path, so no child is a special slow case (D20).
  - The old kid stays as fallback until every game has moved.
- Files touched: `packages/avatar/`, `packages/engine/`
- Depends on: F-21, F-23; art's body and assembler (ART-04, ART-05); the animation system (CHAR-P2)
- Size: 14 h, Fable for the design, Opus to build
- Done when: own kid costs at most 4 calls including shadow, and 10 extra kids add at most 40 calls, 25k triangles and 4 ms at 4x slowdown.

### F-30 Smooth outfit changes and closet pictures
- Stage: S3
- Covers: CHAR-28, PERF-07, MP-11
- What changes:
  - Cache finished parts by style, colour and fit; identical looks share one mesh.
  - Build queue: a simple stand-in first, at most one kid per frame, only when there is time to spare.
  - Draw a whole closet tab in one go, and copy the pictures without the slow read-back. Drop the oldest pictures instead of clearing all.
  - Pets, rides and suits use pictures made ahead of time.
- Files touched: `packages/avatar/thumbnails`, `js/core/kid.js`, `js/core/ui.js`
- Depends on: F-29
- Size: 6 h, Opus
- Done when: changing a hat takes under 8 ms at 4x slowdown (today 22), and switching closet tabs has no freeze over 50 ms.

### F-31 Chromebook tuning and release gate
- Stage: S3
- Covers: D18, D35, D15, PERF-14, ARCH-15
- What changes:
  - The owner runs the F-09 lap on all three Chromebooks at four points: after S0, after F-21, after the first new art, and before the full look ships.
  - Set default levels, edge smoothing, budgets and decor density from those numbers. Update `budgets.json` with the date and device models.
  - Include a 20-minute heat run and a slow-network first load.
  - A stage does not go live to all if the weakest device cannot hold 30 fps in town and in every game.
- Files touched: `packages/engine/quality/tiers.js`, `tests/perf/budgets.json`, `docs/devices.md`
- Depends on: F-09, F-24; owner time, about 20 minutes per round
- Size: 6 h across four rounds, Opus
- Done when: four dated reports are stored, and the final one is green on all three devices.

### F-32 Voice pack delivery and storage on the device
- Stage: S4
- Covers: AUD-13, D47, PERF-18
- What changes:
  - Serve recorded clips in small packs, hashed by content, so a re-recorded line is never stale.
  - Prefer packs of about 1 MB fetched whole. A service worker cannot store partial downloads in its cache, so big files read in slices would lose offline use.
  - Fetch the next few questions' clips early. Limit the on-device store (start at 60 MB, oldest out first) and decoded sound in memory (12 MB).
  - Clips deploy separately from the game: about 2 GB must not upload with each release, and the file count must fit the host.
  - Missing clip: browser voice, as now.
- Files touched: `sw.js`, `packages/audio/clips`, `tools/bake/voice_packs`, deploy workflow
- Depends on: F-16, F-23; audio (recording) and learning (question ids)
- Size: 6 h, Opus
- Done when: 40 questions download about 1 MB, a replay with the network off still speaks, and a game release uploads no voice files.

### F-33 Multiplayer speed gate
- Stage: S5
- Covers: MP-01 (interim), MP-52, ARCH-10 (performance part), D15, MP-M7, PERF-08 (interim limits)
- What changes:
  - If neighborhoods ship before F-29, use the interim limits: 2 simplified and 6 far kids, slower far updates, 10 Hz spacing (MP-01).
  - Replay seven recorded bot kids in CI and on the Chromebooks. Fill in the readout's network lines.
  - Run the owner's three-Chromebook script with multiplayer (12, MP-M7).
  - The neighborhood limit stays 10 until town plus 12 holds 30 fps on the weakest device.
- Files touched: `packages/world/town/remotes`, `js/core/perf.js`, `tests/perf/`
- Depends on: F-29, F-31; the multiplayer client and relay
- Size: 5 h, Opus
- Done when: the "Town + 10 classmates" row passes in CI and steps 1 to 5 of MP-M7 pass on real devices.

## Finding coverage table
### File 01 (owned in full)
| ID | Where |
|---|---|
| PERF-01 | F-11 (steps 1 to 3), F-21 (steps 4, 5) |
| PERF-02 | F-14 (steps 2, 3, 6, 7), F-22 (steps 1, 4, 5) |
| PERF-03 | F-13, F-24 |
| PERF-04 | F-13 (quick fix), F-24 |
| PERF-05 | F-10 |
| PERF-06 | F-11 (short term), F-28 (final; the baked walking map is not used, see Conflicts) |
| PERF-07 | F-30 (measured in F-09) |
| PERF-08 | F-29; interim limits F-33 |
| PERF-09 | F-12 |
| PERF-10 | F-04, F-15, F-16, F-18 |
| PERF-11 | F-23 (format), F-28 |
| PERF-12 | F-22 (signs), F-28; faces F-29 |
| PERF-13 | F-28 |
| PERF-14 | F-09 (measure), F-13, F-24, F-31 |
| PERF-15 | F-13 (blur; measured in F-09). The vignette moves into the sky shader in F-21 |
| PERF-16 | F-20; server clock use handed to multiplayer |
| PERF-17 | F-11 |
| PERF-18 | F-01 (removal), F-32 (delivery); recording handed to audio |
| PERF-19 | F-06 |
| ARCH-01 | F-15, F-16 |
| ARCH-02 | F-17 |
| ARCH-03 | F-18 |
| ARCH-04 | F-07, F-19 |
| ARCH-05 | F-06, F-09, F-27 |
| ARCH-06 | F-08, F-26 |
| ARCH-07 | F-02, F-03, F-25 |
| ARCH-08 | F-17 |
| ARCH-09 | F-01 (files), F-17 (code) |
| ARCH-10 | F-33 (speed). Connection, rooms, lots and match rules handed to multiplayer |
| ARCH-11 | F-20 |
| ARCH-12 | F-23 |
| ARCH-13 | F-21 |
| ARCH-14 | F-06 |
| ARCH-15 | F-25, F-31 |

### File 15 (loader and build parts)
| ID | Where |
|---|---|
| ART-01 | F-04. The audit left the live server unchecked; file 01 measured it: models are sent raw |
| ART-02 | F-10 |
| ART-03 | Handed to art (Blender toolkit); manifest and budgets F-23 |
| ART-04 | Loader F-23, drawing F-29; assembler and porting poses handed to art |
| ART-05 to ART-11 | Handed to art and characters (ART-05, ART-06, ART-07, ART-08, ART-09, ART-10, ART-11) |
| ART-12 | Handed to art; F-21 supplies the material it configures |
| ART-13 | Handed to art; F-25 supplies the picture-compare tool |

### File 02 (engine-side items only; the other CHAR items belong to art and characters)
| ID | Where |
|---|---|
| CHAR-27 | F-29 |
| CHAR-28 | F-30 |
| CHAR-29 | F-12 |
| CHAR-31 | F-17 |
| CHAR-P3 | F-29 |
| CHAR-P4 | Overridden by D22 (Blender pipeline) |

### Items picked up from other files
| ID | Where |
|---|---|
| AUD-04 | F-01: the engine is removed |
| AUD-13 | F-32 |
| AUD-20 | Handed to audio; it can read the quality level from F-24 |
| AUD-27 | F-01 (notices, eSpeak); replacing the 206 clips handed to audio |
| CUR-23 | F-02, F-03 (runs in CI); the solver handed to learning |
| DASH-05, PLAT-03 | F-08 |
| DASH-91 | F-25 (runner); test content handed to dashboard |
| DASH-92 | F-26 (code); settings checklist handed to dashboard |
| DASH-51 | F-27 (device level, fps, build); the rest handed to learning and platform |
| ECO-17 | F-07 |
| ECO-24 | F-08, F-26 |
| GA-13 | F-06 |
| GC-20 | F-17 |
| MP-01, MP-52 | F-33 (speed part); the rest handed to multiplayer |
| MP-02 | F-12 |
| MP-11 | F-30 |
| MP-41 | Handed to multiplayer (relay server deployment) |
| MP-M7 | F-09 (readout), F-33 (steps 1 to 5); the rest handed to multiplayer |
| PLAT-01, PLAT-06 | F-26 |
| PLAT-07 | F-07 |
| PLAT-08 | F-04 |
| PLAT-14 | F-05 |
| PLAT-65, PLAT-68 | F-19 (client queue and save adapter); server and screens handed to platform |
| PLAT-72 | F-01, F-03 (repo part); server secrets handed to platform |
| PLAT-74 | F-04 (static site); API headers and logs handed to platform |
| PLAT-90 | F-05 (staging address); databases and Google clients handed to platform |
| PLAT-91 | F-04 (game); API and migrations handed to platform |
| PLAT-93 | F-26 (client rule); flags handed to platform |
| PLAT-94 | F-27 (client); server handed to platform |
| UI-23 | F-11 (behaviour); artwork handed to UI |
| UI-26 | F-13 |
| VIS-23 | F-21 (light presets as a mechanism); values handed to look and art |
| WB-16 | Handed to the workspace rebuild, which replaces that code |

## Conflicts and choices
| Topic | The two sides | Choice |
|---|---|---|
| Build step | 01 wants Vite; 13 (DASH-80) wants no build step | **Vite for the game, optional for the dashboard.** Its plain modules ship as they are, so S2 never waits for S1. |
| Model compression | 01: meshopt. 15: compact numbers plus gzip, nearly the same size without a decoder | **15's way**, since it was measured. Add meshopt only if Chromebook loading is slow. |
| Where scenery is baked | 01: Node runs today's generators. 15: Blender makes everything | **Both feed one factory (F-23).** Blender for new art; Node for ground and leftovers. |
| Walking map | 01 and 15 both offer a pre-baked map | **Compute it fast on the device.** Ten changeable lots (MP-06) would make a fixed map wrong. |
| Shared material | 01: keep today's look. ART-12: new look A with C at night (D23) | **Both, in order.** Match today first, to prove the upgrade; then art switches to A and C. |
| Kid budgets | CHAR-27: 6 calls, 16k triangles. 15: 2 calls, 8k (prototype is 11.1k). MP-52: near 5k, middle 1k | **Own kid 8k, near 4k, middle 900, far picture; 4 calls including shadow.** Closet close-up may use 12k. |
| Classmates allowed near and middle | 01 and MP-52 agree: low 1/4, medium 3/7, high 4/rest | Use as is. |
| Neighborhood limit | 12 suggests 12 present after the new kids land; D15 says 10 by default | **10 (D15)**, raised only after F-33 passes. |
| Test tool | `shot.py` exists; 01 wants Playwright | **`shot.py` now, Playwright in S1** for WebKit and picture compare. |
| Old address | D31 says the old link redirects; D38 promises looks and badge carry over | **Forward through a small hand-off page**, not a server redirect, which would strand saves. |

## Owner actions needed
1. Choose the subdomain name; create it and a staging one in the hosting panel, with HTTPS.
2. Switch on SSH in the panel. Store the deploy key in GitHub's secrets yourself (never in chat). Note that this key can reach the whole hosting account, main site included.
3. In GitHub: turn on secret scanning and push protection, and make yourself the approver for production releases.
4. Ask school IT, or test at school, that the new address is not blocked.
5. Bring the three Chromebooks home. Open one link on each, wait about 6 minutes, send the report. Four rounds in all. The first round before Jan 4 matters most.
6. Note each Chromebook's model name and its update-expiry date.
7. Optional: one iPad pass per release.

## Open questions for the owner
1. **Licence for the public repo.** Recommended: "all rights reserved" (people can read it, not reuse it). An open licence is the alternative and cannot be taken back for copies already made.
2. **Old voice clips and the voice model stay in the public git history** after deletion. Leave them (recommended, simplest), or wipe the history, which changes every commit id and needs a forced push?
3. **Subdomain name:** `snowday.6uplabs.com`?

## Bullets for Michael
**Speed and smoothness**
- The first walk into town loads much faster; the slowest single step drops from most of a second to almost nothing.
- Freezes when entering and leaving games, the lodge and the closet get much shorter.
- Games you already opened start faster the second time.
- The "Fastest (older Chromebooks)" setting really becomes faster: shorter view, fewer small decorations, lighter snow.
- The weakest Chromebooks run at an even, locked 30 frames a second instead of a wobble.
- The game picks the right quality for each device by itself and remembers it (new).
- It adjusts gently during play when a Chromebook gets warm and slows down.
- It never makes a big quality change in the middle of play.
- The town is drawn with about half the work, looking the same or better.
- Town scenery is prepared ahead of time instead of being built on the Chromebook.
- Trees, buildings and props get soft, natural shading even on weak devices (new).
- Ten classmates on screen cost far less than today, so neighborhoods can run on school hardware.
- Classmates far away become simple figures, and close ones show full detail.
- Changing a hat or hairstyle no longer causes a hitch.
- Closet pictures appear without stutter.
- Direction pins and pop-ups lose their blur, which costs speed; they stay easy to read.
- Every scene gets a fixed "speed budget" that new art must fit inside.

**Loading and Wi-Fi**
- The first download shrinks from about 3.6 MB to about 0.6 MB before the title appears.
- 3D models are sent compressed, as they should have been.
- Each game downloads only when needed, and likely ones load quietly while a child is in town.
- After the first visit, the game opens almost at once.
- The game keeps working through a Wi-Fi drop, and can even start without internet after a first visit (new).
- Children can install it like an app, and school admins can pin it (new).
- Updates arrive quietly and never interrupt a game.
- A proper loading screen with the logo appears right away.
- A small moving snowflake shows the game is working during longer loads (new).
- If loading fails, a friendly message with a Retry button appears.
- Recorded voices download in small packs and stay on the device for next time (new).

**Fewer crashes, safer saves**
- If one game breaks, the child gets a kind message, keeps their coins and goes back to town.
- If the graphics chip resets, the game says "One moment..." and recovers.
- A game that gets stuck on pause frees itself.
- A damaged save is backed up instead of being wiped.
- The game keeps a daily "last good" copy of each save (new).
- If a Chromebook cannot save, the game says so.
- Goal progress will not disappear when online saving starts.
- Sound and picture settings stay with the device, not the child's account.
- Saving is rebuilt so work done offline is kept and counted only once when the internet returns (new).
- Signing out clears the child's information from a shared Chromebook (new).
- Long sessions no longer slowly fill up memory.
- Player pictures no longer risk showing arms at the wrong height when kids of different grades appear together.
- A one-minute round lasts one real minute on every device, fast or slow.
- Pausing works the same way everywhere.

**Privacy and security**
- The secret coin cheat is switched off everywhere except on the development computer, then deleted.
- The option that sent student alerts to an outside web address is removed.
- The teacher PIN disappears from the game once teacher accounts work.
- Play without an account keeps a PIN that the adult chooses.
- Unused places for a child's email in the saved file are removed.
- The website sends modern safety settings to every browser.
- Nothing in the game loads from other companies' sites, except Google's sign-in button later.

**New address**
- The game moves to its own web address, and the old link still works.
- Children who already play keep their characters after the move, and their Founding Snow Friend proof is saved.
- A private practice site lets you see changes before children do (new).

**Tools for you**
- A speed readout you can turn on and read off the screen (new).
- A hands-off 6-minute speed test for your three Chromebooks, with a colour-coded result and one-button report (new).
- A side-by-side comparison of the three Chromebooks (new).
- Automatic, anonymous problem and speed reports, sent only to your own site (new).
- A stage does not go out to everyone if your weakest Chromebook cannot run it smoothly.

**Under the hood**
- We keep the same graphics engine and move to its current version.
- All surfaces share one lighting recipe, so the new day and night looks apply everywhere.
- The code is reorganised into small, tidy pieces, so changes are quicker and safer.
- Leftover, unused code is deleted.
- Every change is tested automatically: every game opened and closed, questions checked, pictures compared.
- Tests run in three browsers, including the family that iPads use.
- A new version goes live only when you approve it, and the previous one can be put back quickly.
- New 3D models are size-checked automatically before they can ship.
- The large unused voice engine is removed from the project, which also clears up a licence problem.
- The project page gets a clear introduction, a licence of your choice, and credits for the free software and fonts we use.
- Old design notes are filed away in one folder.

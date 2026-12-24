# Snow Day: handoff for the multiplayer build

Written 2026-12-24 by the orchestrator of the overhaul, for the engineer (person or agent) who takes over Snow Day
and builds neighbourhood multiplayer. Paths are relative to the repository root unless they start with `RnD/`,
which is the records folder (a copy is kept inside the repository as `RnD/`).

How to read it: **Decided** means the owner said so (decision IDs are rows in `RnD/00-DECISIONS.md`).
**Proposal** means the plan suggests it and nobody has approved it: you may propose something else.
**Not defined** means nothing is written anywhere. The facts below were gathered by a read-only pass over the code
on `main` at `5577cbf`; line numbers drift, so search for the name if a line is off.

## 0. Before anything else

- **The owner's answers of 12-24:** you merge the five waiting branches (section 2), and multiplayer work starts
  before the pilot work is finished. Merge them first, in the order given, one at a time: merge into `main`, run
  the checks on the merged code from a fresh clone, run the secret scan, then push. Until a branch has landed, do
  not edit the files it touches. The earlier swarm stays paused; it is not restarted to do this.
- **The repository is public** (github.com/Vibin6up/SnowDay). Section 6 lists what must never go into it.
- **Pilot: January 4**, 30 to 75 children, grades 1, 3, 4 and 5. Multiplayer is NOT part of the pilot: the pilot is
  sign-in, classes and the teacher dashboard. Nothing you build may change what a pilot child sees unless it is
  behind a flag that is off.
- Full plan: `RnD/20-DEVELOPMENT-PLAN.md`. Multiplayer packages M-01 to M-40: `RnD/plan/M-multiplayer.md`.
  Multiplayer audit with measurements and the technical proposal: `RnD/12-multiplayer-neighborhoods.md`.
  State at the pause: `RnD/00-ORCHESTRATOR-STATE.md`, heading "STATE AT THE PAUSE".

## 1. Repository and architecture map

**Folders**

| Folder | What it is |
|---|---|
| `index.html`, `css/`, `js/` | The game. `js/core` engine and systems, `js/games` the nine games, `js/skills` questions, `js/boot` |
| `lib/` | three.js r128 and its loaders, vendored |
| `assets/` | `assets/models/hero_*.glb` (used today), `assets/kit/` (new art kit, not loaded by the game yet) |
| `art/`, `tools/art.sh` | Blender scripts that build the art kit (section 3) |
| `api/index.php`, `server/` | PHP 8.2+ and MariaDB server, `/api/v1`. `api/index.php` is the only public PHP file |
| `teach/` | Teacher and owner web app |
| `tools/`, `tests/`, `.github/workflows/` | Build, checks, release, CI |
| `dist/` | Build output (`npm run build`); never edit |
| `docs/`, `RnD/`, `legal/` | Documents. `README.md` and `docs/STATUS.md` are out of date (they say there is no server) |

**How the game starts**

- Classic script tags, one global namespace `SD`, no modules and no bundler. Script order is in `index.html`
  (three.js, core, skills, ui, hub, games, town, lodge, then `js/main.js`). Order matters.
- `js/main.js` loads the save and calls `E.start()`. `SD.App` holds the current mode and the child.

**Core loop:** `js/core/engine.js`, `frame()` then `tick()` then `draw()`.

- Variable timestep, delta time clamped to 0.1 s. Systems register with `E.onUpdate(fn)`.
- While a question card is open, game time is paused: every updater gets a delta of 0. A live street must keep
  drawing classmates while the local child answers a question, so this needs a decision (section 5).

**Movement and controls**

- Walking in the town: `js/core/town.js`, `update()`. Walk speed 5.0 units a second. Keyboard (arrows, WASD, Q/E,
  Space, R), pointer and touch are handled in the same file. No gamepad support exists.
- Collision is a 2D walk grid (1.0 unit cells, 0.45 padding around obstacles) plus a ground-height lookup.
  There is no physics engine.
- The child's own motion and animation: `js/core/kid.js`. Ride speeds: `js/core/rides.js` (1 to 4.3 times walking).
- The sled and delivery games drive their own vehicles inside `js/games/sled.js` and `js/games/delivery.js`.
- Camera: follow camera in `town.js`, smoothing in `engine.js`. One camera, `E.camera`.

**UI and saved state**

- Menus, character creator, settings: `js/core/ui.js`. Phone layout: `phone.js`. Questions: `questions.js`
  (`SD.Q`). Whiteboard: `whiteboard.js` and `workspace/workspace.js`.
- Save: `js/core/save.js`. `SD.save.player` is the current child. Stored in localStorage under `snowDay.v1`
  (with `.bak`), `snowDay.device.v1`, `snowDay.account.v1`, `snowDay.town.v1`.
- Server: `js/core/account.js` talks to `/api/v1` with `fetch`, cookies and a CSRF header; a heartbeat every 60 s.
  No sockets anywhere. The client half of save sync (`js/core/net.js`, `js/core/sync.js`) exists only on the
  waiting branches, not on `main`.

**The town, and what already exists for other players**

- `town.js` builds the street (`buildStatic`), enters and leaves it (`Town.enter`, `Town.exit`).
  `js/core/hub.js` holds shared scenery.
- **Hooks for classmates already exist in `town.js`:** `Town.addRemote`, `Town.updateRemote`,
  `Town.removeRemote`, and `updateRemotes` (interpolation, name tags, three detail levels: 3 full figures within
  30 units, up to 10 children, low figures beyond). `Town.test.fakeRemotes(n)` puts n simulated classmates on the
  street. Build on these hooks; they are the seam.
- 13 emotes exist in `kid.js` (`EMOTE_LIST`).
- Measured in the audit: 10 simulated classmates cost +47 draw calls and +14.5 ms of script per frame at 4x
  slowdown, and a texture leak was seen. Whether these were fixed later has not been checked.
- **No networking is built.** There is no `js/net/` live module and no `server/rt/`.
- Server pieces that exist: flags `neighborhoods` (off / saved / live) and `mp_snowball`, both off, with
  `default_lots` 10 and `default_presence_cap` 10 (`server/src/Core/Flags.php`); a slot for a `wss://` relay host
  in the teacher app's security header (`server/src/Core/Headers.php`); a `student_live` table that holds only a
  last-sync time. No game code reads the multiplayer flags yet. There are no neighbourhood or lot tables.
- The game page's own content-security policy is written by `tools/make_web.py` and allows only the site itself
  and Google. A relay host has to be added there or the browser will refuse the socket.

**Run and check**

- Game only: `python3 tools/serve.py` (port 8123). With the server: `python3 server/dev.py up`, then
  `python3 server/dev.py seed` (port 8080).
- Checks: `npm run verify`, `npm run check`, `npm run test`, `npm run smoke`; `tools/test_*.py`;
  `php server/tests/run.php`. Build: `npm run build`. Release: `tools/release/release.py`.
- Server interface: `server/INTERFACE.md`. Database: `server/SCHEMA.md`.

## 2. Working versus fragile

**Solid and playable on `main`**

- Nine games: snowball, snowman, sled, fishing, cocoa, skating, studio, delivery, bakery.
- Town, lodge and ride shop, pets, wearables, porch and yard decorations, goals, Santa, the first-time tour, the
  teacher app.
- Behind server flags, default off: accounts, picture login, parent approval, answers upload, neighbourhoods,
  shared snowball.

**Five waiting branches, in merge order (none merged)**

| # | What | Commit | Files changed | Touches |
|---|---|---|---|---|
| 1 | Account saves and sync (F-19), `waiting/1-account-saves` | `7abaca9` | 89 | `town.js`, `save.js`, `ui.js`, `questions.js` |
| 2 | Settings reach every device, `waiting/2-settings-reach` | `e984f30` | 111 | same |
| 3 | Pilot fixes, grown-up side, `waiting/3-pilot-fixes-grownups` | `b42a9d9` | 154 | same |
| 4 | Pilot fixes, game side, `waiting/4-pilot-fixes-game` | `7cc9aad` | 100 | same, plus `main.js` |
| 5 | Word problems (L-19 with L-08), `waiting/5-word-problems` | `4803c23` | 33 | `questions.js` |

- Branches 1 to 4 each add `js/core/net.js` and `js/core/sync.js` and rewrite about 125 lines of `save.js`.
  Their `town.js` edits are small (5 to 11 lines).
- A conflict is expected between branches 3 and 4 (the "Tap your name" screen). No fresh-clone check has run on
  2, 3 or 4 yet. Each branch's remaining review notes are in `RnD/00-ORCHESTRATOR-STATE.md`, "STATE AT THE PAUSE".
- All of them are on GitHub under the `waiting/` names in the table (pushed 12-24; the secret scan found nothing
  on any of them). `waiting/5b-word-problems-l08` (`8fa26a4`) is the L-08 part on its own; it is already inside
  branch 5, so merging branch 5 brings it in. Delete each `waiting/` branch on GitHub once it has landed.
- Accounts stay switched off for real children until branch 1 has been merged and reviewed (section 6).

**Do not break during the multiplayer work**

- `js/core/town.js` (5,322 lines) is the riskiest file: position, scene building, Santa rewards and saving all
  live in it, with module-level state (`st`, `keys`). Add to it only through the remote hooks above.
- `js/core/save.js`, `js/core/ui.js`, `js/core/questions.js`, `js/main.js`: do not edit them for multiplayer
  until the waiting branches are merged, or the two will collide.
- `js/core/kid.js` (4,466 lines) builds the child in code; the art track will replace it (section 3).
- Put new multiplayer code in new files (the plan names a client module `SD.Live` and a server folder
  `server/rt/`) so it can be reviewed and switched off as one piece.

**Everything assumes exactly one player.** `SD.save.player`, `SD.App.kid`, `SD.Q`, `E.camera`, `E.paused`,
`E.pointerHandler` (a single handler) are all singletons. `main.js` and `lodge.js` also mix the child, the scenes
and the save.

**Known bugs and loose ends (from the pause notes)**

- `test_boot.py` fails one slow-computer case because its threshold is out of date.
- Bakery banner and hint overlap by 5 px on sideways phones.
- Flaky under load: a letter-sounds warning, a payouts guessing-ratio test, workspace timing, a ledger test
  (1 run in 4).
- A pet-name clash between branch 1 and the touch work.
- Performance tests already measure the town above the planned budgets before any classmates are added
  (section 4).

## 3. Blender and asset contract

**Where things live**

- Entry point: `tools/art.sh` (`build --all | <id> | clips`, `check`, `sheet`, `import FILE ID CLASS`, `size`,
  `list`). It is pinned to Blender 5.2.6 LTS by checksum.
- Scripts: `art/build.py` (runs asset scripts), `art/clay.py` (modelling), `art/glb.py` (writer),
  `art/manifest.py`, `art/import_model.py` (outside models), `art/clips/make.py` (animation clips, no Blender),
  `tools/art_check/contract.py` (the checker).
- **The contract is `art/CONTRACT.md` (version 1.4.0). The numbers are in `art/kitspec.py`, which wins if the two
  differ.**
- Exported kit: `assets/kit/*.glb` with `manifest.json` and `palette.json`. **The game does not load the kit yet**
  and the build leaves it out. Loader and assembly are planned packages F-23 and A-17.
- In the game today: six `assets/models/hero_*.glb`, listed in `js/core/assets.js`, loaded with
  `lib/GLTFLoader.js`. The child itself is built from three.js shapes in `js/core/kid.js`.
- Format: GLB 2.0 with `KHR_mesh_quantization` only. No Draco, no meshopt, no KTX2, no textures.

**Conventions for anything that stands in for a character**

| Item | Value |
|---|---|
| Unit | 1 unit = 1 game unit; outside models are imported as 1 metre |
| Up axis | +Y |
| Facing | +Z is forward; +X is the child's left |
| Origin (pivot) | On the ground under the centre of the body; feet at y = 0 |
| Kit heights | K to grade 1: 1.55. Grades 2 to 3: 1.80. Grades 4 to 5: 2.073. Head is 0.48 high in every band |
| Heights in the game today | Grades 1 to 5: about 1.57, 1.71, 1.85, 1.93, 2.02 (worked out from `GRADE_PROFILES` in `kid.js`) |
| Which grade sets the size | The appearance grade the teacher set, never the question grade (D60: no grade is shown) |
| Movement | The game moves the root; clips do not travel |

- **Collision capsule: not defined.** No radius or height is written anywhere. The nearest numbers in the code are
  the walk grid's 0.45 obstacle padding, and the soft push that keeps classmates 1.25 units from the player and
  0.95 from each other. The plan says children pass through each other with a 0.9 unit visual nudge (M-04).
  For a greybox: a capsule with its origin at the feet, facing +Z, as tall as the band height above. Propose the
  radius.
- Attachment points today: `kid.anchors` with `head`, `neck`, `back`, `hand`.
- Kit sockets, as nodes named `sock_<name>`. Head: `crown, brow, noseBridge, chin, eyeL, eyeR, earL, earR, nape,
  mouth, cheekL, cheekR`. Body: `collar, back, seat, lap, handL, handR, footL, footR, petShoulder`. Held items
  use `handR`; pets use `perch`; rides use `seat` and `petSeat`.
- Skeleton: 27 named bones (contract section 6; section 5 still says 25).
- Clips. Core: `walk, run, start, stop, turn_l, idle, look, jump, shiver, sad, think`. Emotes: `wave, cheer,
  point, pickup, carry, hold_tray, hold_mug, knock` and three faces. Game sets: throw, sled, skate, fish.
- Naming: `<class>_<item>[.variant].glb`; nodes `<id>_lod0`, `_lod1`, `_lod2`; one material, `sd_clay`.
- Budgets, near / mid / far triangles: dressed child 8,800 / 4,200 / 900 in 2 / 2 / 1 draw calls. Body 3,000 /
  1,500 / 400 (150 KB). Head 2,800 / 1,300 / 320 (260 KB). Hat 40 KB, pet 110 KB, ride 150 KB. Small prop
  800 / 400 / 150 (40 KB).
- Art decisions: D22 (art is made by Blender scripts), D23 (clay look by day, aurora at night), D58 (models are
  swappable), D118 (sculpted feature-film style heads; never a real child's likeness, never a copy of a studio's
  characters), D20 (mobility and hearing items are free).

## 4. Hard constraints

**Hardware: school Chromebooks first**

- Target: a steady 30 frames a second on the weakest school Chromebook (4 GB; Celeron N4000 / N4020 / N4500 or
  MediaTek MT8183 class). Also touch Chromebooks, tablets, family iPads and iPhones, home Windows and Mac (D105).
- Quality tiers, in `js/core/engine.js`:

| Tier | Pixel-ratio cap | Shadows |
|---|---|---|
| auto (default) | 1.15, steps down to 0.65 under 29.5 fps | off |
| low ("Fastest") | 0.8 | off |
| high | 1.5 | 1024 map |
| ultra | 2 | 2048 map |

- Shadows are off on the default and low tiers; antialiasing is off on low and on software drawing.
  Fog 50 to 190, camera far plane 400. Town scenery is merged per map chunk and instanced.
- Owner, 12-24: low draw calls, no heavy shadows, capped pixel ratio.
- Planned budgets (proposals until tested on real Chromebooks), draw calls / triangles:

| Scene | Medium and up | Low |
|---|---|---|
| Town at spawn | 90 / 160k | 45 / 90k |
| Town, worst view | 110 / 160k | 60 / 90k |
| Town with 10 classmates | 130 / 185k | 75 / 100k |
| Snowball | 60 / 100k | 40 / 60k |

- Ten classmates may add at most 40 draw calls and 4 ms of script at 4x slowdown.
- **Reality check:** the enforced baselines in `tests/perf/budgets.json` are already above those targets with no
  classmates: 197 calls and 250k triangles on a PC card; on the slow-computer stand-in at "Fastest", 98 calls
  typical and 152 peak. Real Chromebook numbers are blank; tests are planned for December 29 to 31.

**Network**

- **10 players per map** (D15; the cap is a server setting, `default_presence_cap`).
- **Secure WebSocket over port 443 only**, because school firewalls block everything else (owner, 12-24).
- **Silent reconnects** when a lid closes or Wi-Fi drops: no error screens for a child (owner, 12-24).
- Budget and hosting: about $10 a month (D1); the host's 1-core, 4 GB server for a year, about 50 children online
  at first; the owner buys it when asked (D103). The main site is PHP on shared hosting, which cannot hold
  sockets, so the relay runs on that separate server.

**Children's safety, all decided**

- No chat and no free text between children, ever. Emotes and positive stickers only (D42).
- Names shown: first name and last initial, set by the teacher; children type nothing (D4). Pet names come from a
  list (D104). No grade level is shown (D60). No student email is stored (D32).
- Names must not pass through the relay (plan proposal MP-31, and it follows from D32).

**What the neighbourhood is, all decided**

- A class has neighbourhoods of 10 lots; a new one opens when one is full (D15, D16). Visiting is free (D16).
- A child may move house once an hour, to an open lot only; the teacher can move anyone at any time (D75).
- The teacher places students and can drop in without a house (D17). Three street layouts rotate (D74).
- Sign-in is Google or picture login on the same child record (D3, D89).
- Shared snowball: up to 4 children, no winners or losers; pooled 30 s per question (D29, D40), 20 s minimum
  bonus (D39), scoring (D91), a waiting game for children who finish early (D46), an opt-in meadow with no coins
  (D45).
- Co-operative activities only, no paced races (D48). Santa comes for everyone at once (D51). Porch jingles play
  on the porch (D52). Creations are visible to others (D82). Gift limits (D93).

## 5. Open decisions: where you have a green light to propose

The plan holds a complete technical proposal (`RnD/12-multiplayer-neighborhoods.md`, packages M-12 and M-16).
**None of it is an owner decision.** Treat it as the starting point and propose changes with reasons.

| Question | What the plan proposes | Status |
|---|---|---|
| Backend stack | Node `ws` relay behind Caddy at a `wss://` host on 443 | Open |
| Authority | Relay only, no server simulation; the thrower owns the throw, the child who is hit decides the hit | Open |
| Send rate and format | Binary messages, 10 a second each way, one batched snapshot per room | Open |
| Smoothing | Classmates drawn 150 ms in the past, 400 ms of dead reckoning | Open |
| Reconnect | Retries from 1 to 60 s; the same slot if back within 30 s | Open in its details (silent is decided) |
| Fallback | HTTPS long-poll, then saved houses with nobody live | Open |
| Sign-in to socket | A signed, single-use, 60 s ticket from PHP | Open |
| Coins in shared play | PHP grants coins from its own answer log | Open; the ledger only observes during the pilot (D110) |
| Join flow for a live street | A class code exists; the lot picker is only planned (M-10) | Open |
| Collision capsule | Nothing | Not defined |
| Question card pauses time | Nothing; today it freezes every updater | Not defined |
| Snowball sides | Asked in the audit: friendly sides, or everyone against snow buddies | No answer yet |
| Invisible teacher | Asked in the audit; the audit advises against | No answer yet |

Not yet measured by anyone: relay CPU per room, how school web filters treat the socket, real Chromebook frame
rates with classmates.

**Records that disagree with each other (ask the owner, do not pick silently)**

- Waiting game: D29 says an endless runner, D46 says a snowflake catcher or dodger. D46 is the later one.
- Porch tunes: D82 says visible from the road, the plan says heard only on the porch.
- Street: the audit says ten uniform lots on one street, D74 says three layouts.
- Classmates and obstacles: M-04 says no obstacle tests for classmates; `town.js` tests them today.
- Load: D103 says about 50 online; the pilot is 30 to 75 children in total.

## 6. Rules that always hold

- The repository is public. Never commit: secrets, keys, passwords, real email addresses, the school's name or
  email endings, server addresses, hosting account names, database names. Tests and documents use made-up names
  and `*.example` addresses only. Run `python3 tools/ci/secret_scan.py` before every push.
- No force push and no history rewrite on `main`.
- Nothing reaches the live site except from a tagged release, and agents deploy nothing.
- The defaults of `ledger_enforce`, `parent_approval` and `student_signup` stay as they are.
- Accounts stay off for real children until account saves (branch 1) is merged and reviewed.
- Children's voice recordings never go to GitHub or any public place.
- No downloaded models, textures, fonts or add-ons in the art track.
- These wait for the owner, always: money, keys and passwords, deleting data, anything public beyond pushing this
  repository, security settings, and changes to scope, budget or design.

## 7. What went wrong in the swarm, and the rules that save tokens

**What happened (measured, 12-22 to 12-24):** 188 subagents, 245 agent hours, about 3.33 billion tokens.
About 38% of all usage was avoidable. The same usage could have paid for about 1.6 times the work.

| Cause | Measured |
|---|---|
| Workers waited longer than their prompt cache lives (5 minutes for a subagent) and re-sent their whole context | 646 full re-writes; median wait before one: 11 minutes |
| Workers had no context cap | 86 of 188 went over 300k tokens; the largest reached 966,854 |
| Finished workers were resumed for fix rounds after long idle times | 41 agents resumed after 30 minutes or more |
| The usage meter was the only thing watched | It hid all three for two days |

The root cause: the owner's rules against all three existed on an old install and were never copied to the new
machines, and the orchestrator did not check before starting. Numbers and method: `RnD/PORTFOLIO-SCORECARD.md`
and `RnD/stats/collect_stats.py`.

**The rules (apply the equivalent for whatever model you run on)**

1. **Check the rules before any swarm.** On the owner's PCs: `~/.claude/tools/swarm-preflight` must print PASS,
   and every PC must print the same fingerprint. Rules live per machine; they do not follow an account.
2. **Waiting is never free.** No tool call or wait longer than 270 seconds for a worker, one wait per message.
   Find your own model's cache lifetime and stay under it.
3. **Cap every worker's context** (300k here), by default and for every model version.
4. **One card per agent, then it retires.** The next card, and any fix round, goes to a fresh agent that starts
   cold from a brief. No long-running agents. An agent that wrote a spec does not go on to build it.
5. **Cards wait, agents never do.** Start an agent only when its card is ready and a slot is free. Stop anything
   that has nothing to do.
6. **Briefs let a fresh agent start cold:** the rules, the spec path, the base branch, the exact test commands
   word for word, "and nothing else".
7. **Test changed code once.** Builders run quick checks only. One full check per card at landing, on the merged
   code. Never repeat a green check on unchanged code. Small cards share one check.
8. **Batch small reviews.** Reviews of money, key and sync code are never skipped.
9. **Match the model to the job:** the cheaper model for searches, sweeps and mundane edits; the strongest only
   for hard design, security and money reviews.
10. **Measure while it runs.** At every usage reading also read: the largest worker context, the count of full
    cache re-writes, and agents resumed after idling. Any of these growing is a bug to fix before going on.
11. **Slowness is a bug.** Know how long a step should take; at 1.5 times that, stop and find the cause before
    running it again.
12. **Cap one-off output** at about 150 lines; never list a big folder; never read a worker's transcript into
    your own context.
13. **Two writers never work in one tree.** One worktree per card.
14. **Keep a scorecard** (`RnD/PORTFOLIO-SCORECARD.md`) and run the collector at each phase end and before
    anything is pruned.

## 8. Answered by the owner, and still open

- Answered 12-24: you merge the five waiting branches.
- Answered 12-24: multiplayer starts before the pilot work is finished. Everything you add stays behind flags that
  are off, so a pilot child sees no change, and the pilot dates (practice deploy December 29 to 31, start
  January 4) keep priority if the two compete.
- Still open: when the relay server is ordered (D103 says the owner buys it when asked). Ask when the first test
  that needs it is ready.

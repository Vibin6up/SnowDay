# Snow Day: portfolio scorecard

Grades 1-5 winter learning game (browser, three.js r128, Chromebook-first). Orchestrated by Claude Code (Opus 5.5),
with Claude subagents (Opus builders, Fable for graphics and the visual critic). No local GPU workers this project.

## Timeline (UTC, from transcript timestamps)
| Phase | Start | End | Notes |
|---|---|---|---|
| Phase 0: read docs, plan, tooling | 2026-12-04 ~13:45 | 12-04 ~14:01 | the owner's scope: no backend/dashboard this round; shaders OK at 30 fps; games + visuals first |
| Phase 1: core, curriculum, engine, 5 games | 12-04 14:01 | 12-04 15:17 | 9 build cards (8 Opus, 1 Fable) |
| Phase 2: critic R1/R2a + fixes, character, world, audio | 12-04 14:37 | 12-04 16:22 | 2 critic rounds (43 findings), 9 fix/feature cards |
| Phase 3: walkable town + queue sweep | 12-04 15:38 | 12-04 16:41 | the owner asked for a walkable neighborhood in place of the game buttons |
| Phase 4: critic R3 (~70% to "AAA for a browser") + 4 FX fix cards | 12-04 16:34 | 12-04 17:40 | 25 findings, all routed to FX-LOOK / FX-GAMES / FX-CHAR / FX-TOWN |
| Real-browser smoke test (RTX 3090, high tier) | 12-04 17:45 | 12-04 17:50 | town + all 5 games, 0 console errors, 75 fps, 35-73 draw calls |

## Agents (tokens and minutes from task notifications)
| Card | Model | Start | Minutes | Tokens | Result |
|---|---|---|---|---|---|
| C1 core-curriculum | Opus | 14:01 | 11 | 151K | landed |
| C4 graphics engine | Fable | 14:01 | 26 | 242K | landed |
| G-sled | Opus | 14:01 | 27 | 246K | landed |
| G-cocoa | Opus | 14:02 | 27 | 208K | landed |
| C2 math skills (40) + SD.Vis | Opus | 14:14 | 25 | 220K | landed |
| G-fishing | Opus | 14:14 | 22 | 178K | landed |
| G-snowman | Opus | 14:28 | 26 | 210K | landed |
| C3 ELA skills (40) | Opus | 14:30 | 28 | 228K | landed |
| G-snowball | Opus | 14:30 | 46 | 264K | landed |
| R1 visual critic | Fable | 14:37 | 14 | 179K | 19 findings |
| F-UI polish | Fable | 14:53 | 20 | 192K | landed |
| F-sled | Opus | 14:53 | 33 | 30K* | landed |
| F-cocoa-fish | Opus | 14:53 | 19 | 202K | landed |
| F-3D polish | Opus | 14:55 | 24 | 207K | landed |
| R2a critic (snowball/snowman) | Fable | 15:18 | 17 | 168K | 24 findings |
| CH character & cosmetics | Fable | 15:20 | 60 | 88K* | landed |
| W2 world art | Fable | 15:33 | 24 | 193K | landed |
| AU audio & music | Opus | 15:33 | 16 | 108K | landed |
| F-snowball | Opus | 15:35 | 42 | 243K | landed |
| F-snowman | Opus | 15:35 | 46 | 34K* | landed |
| TOWN neighborhood | Fable | 15:38 | 55 | 61K* | landed |
| Q1 queue sweep | Opus | 16:21 | 19 | 154K | landed |
| R3 final critic | Fable | 16:34 | 22 | 265K | 25 findings, ~70% |
| FX-LOOK shared lighting | Fable | 16:57 | 18 | 180K | landed |
| FX-GAMES five-game fixes | Opus | 16:57 | 26 | 227K | landed |
| FX-CHAR character + creator | Fable | 16:57 | 38 | 256K | landed |
| FX-TOWN camera + wayfinding | Fable | 16:57 | 40 | 260K | landed |

*Reported count looks low (the agent's context was compacted or the count reset mid-card); treat as a floor.

- Cards: 27 (23 builds, 3 critic reviews, 1 queue sweep). Agent time: ~12.1 h total across agents.
- Tokens: ~5.0M subagent tokens (Opus 16 cards ~2.91M, Fable 11 cards ~2.08M), plus the orchestrator. No local GPU tokens.
- Peak agents at once: 6.

## Usage
- Start of session: weekly all-models 79% used (21% left), Fable weekly 28%, resets 12-04 20:00 UTC.
- 14:38: 81% after 7 cards (about 2% for ~1.4M subagent tokens).
- 16:22: 86% after 19 cards (~3.7M subagent tokens). Fable weekly 37%.
- 17:41: 89% after 27 cards (~5.0M subagent tokens). Fable weekly 41%. So ~10% of the weekly limit for the whole build.
- Usage cost: inside the Pro plan, extra usage off, $0 credits spent.

## Reviews (Found by: on every finding)
| Round | Reviewer | Scope | Findings | Outcome |
|---|---|---|---|---|
| R1 | Fable critic (in-session) | title, creator, sled, cocoa, fishing, UI | 19 | fixed by F-UI, F-sled, F-cocoa-fish, F-3D |
| R2a | Fable critic (in-session) | snowball, snowman | 24 | fixed by F-snowball, F-snowman |
| R3 | Fable critic (in-session) | whole game incl. town | 25 | grades A- to C+, overall ~70% to "AAA for a browser"; fixed by FX-LOOK/GAMES/CHAR/TOWN |
| Orchestrator | Claude (me) | engine loop, save | 2 real bugs | auto quality stuck low after a hidden tab; save dropped town secrets. Both fixed by me. |

- Found by: all 68 critic findings by the Fable critic; no GPT, Gemini or GPU-worker reviews this project.
- Fix rounds: 1 per review round (no re-review after R3 fixes yet).

## Codebase size
- Baseline (starter): 1,640 lines of JS across 15 files; 0 tests.
- Now: 11,592 lines of JS/CSS/HTML, 47 commits, 80 skills (40 math, 40 ELA), 5 games, walkable town.
- Tests: no unit suite; screenshot-driven checks (tools/shot.mjs), skill self-check (tools/check_skills.mjs), real-browser smoke test.

## Performance
- Real GPU (RTX 3090, high tier): 75 fps everywhere; draw calls town 73, fishing 50, sled 40, snowball 37, cocoa 36, snowman 35.
- Budgets: games under 150 calls, town under 200; town ~58k triangles with no remotes, 55-60k with 16 fake remotes (thin margin).
- Not yet measured: a real Chromebook.

## Wins and lessons
- Zero-install headless-Edge DevTools driver (tools/shot.mjs) replaced Playwright, which wasn't installed.
- Headless runs at ~8 fps, so "auto" quality judged the low tier; seeding quality "high" fixed critic accuracy. Lesson: check what tier a screenshot is actually showing.
- Three Fable critic rounds took the look from rough to ~70% of "AAA for a browser" in about 4 hours of wall time.
- One shared lighting preset (E.env) fixed the cross-scene cohesion grade in a single card.
- Lesson: agent token counts reset after compaction (CH, TOWN, F-sled, F-snowman report low); read durations alongside tokens.

## Phase 5: rides, polish push, R4/R5 fixes, ultra tier (12-04 17:55-20:00 UTC, the owner: "10% left, make it count")
| Card | Model | Start | Minutes | Tokens | Result |
|---|---|---|---|---|---|
| RIDE-ART ride models + poses | Fable | 17:48 | 18 | 182K | landed |
| RIDE-SHOP shop, save, town speed | Opus | 17:48 | 24 | 253K | landed |
| POLISH-SLED | Fable | 18:09 | 14 | 142K | landed |
| POLISH-COCOA | Fable | 18:09 | 25 | 176K | landed |
| POLISH-SNOWBALL | Fable | 18:09 | 21 | 166K | landed |
| R4 critic | Fable | 18:14 | 16 | 134K | 15 findings, ~80% |
| FIX4-GAMES (snowman, fishing, results) | Opus | 18:31 | 11 | 130K | landed |
| FIX4-RIDES (rides, kid) | Fable | 18:31 | 17 | 143K | landed |
| FIX4-TOWN (town, closet) | Fable | 18:31 | 19 | 225K | landed |
| R5 critic | Fable | 18:52 | 15 | 158K | 12 findings, ~84% |
| KID-BODY (legs, lod 2, cheer hold) | Fable | 18:53 | 16 | 145K | landed |
| ULTRA quality tier | Fable | 18:53 | 28 | 144K | landed |
| FIX5-SLED | Fable | 19:09 | 14 | 124K | landed |
| FIX5-COCOA | Opus | 19:09 | 15 | 133K | landed |
| FIX5-SNOWBALL | Opus | 19:09 | 7 | 82K | landed |
| PONY ponytail | Fable | 19:10 | 13 | 112K | landed |
| WIRE far kids + cheer hold | Opus | 19:10 | 9 | 73K | landed |
| ULTRA-TIDY (bloom, sled shadow) | Opus | 19:28 | 3 | 51K | landed |
| R6 final critic | Fable | 19:28 | 5 | 80K | ~86% on high, ultra ~88% after washout fix |
| QUICK-PONY ponytail from front | Opus | 19:38 | 5 | 69K | landed |
| QUICK-SLED play camera drop | Opus | 19:38 | 9 | 72K | landed |

- Phase 5: 21 cards (13 Fable ~1.93M, 8 Opus ~0.86M = ~2.79M tokens). Peak 6 agents at once.
- Running total: 48 cards, ~7.8M subagent tokens (Opus ~3.77M, Fable ~4.01M), plus the orchestrator. Weekly usage 79% -> 94% for the whole build (~15%), $0 extra credit.
- Orchestrator work this phase: real-browser tests of buying + speed (snowmobile 1.97x), a full cocoa shift (build + pick) on high and on ultra, ultra fps on the RTX 3090 (75 fps everywhere, auto climbs to ultra in 4.9 s; draw calls town 161, cocoa 135, sled 90-106, fishing 82, snowman 66, snowball 61), the "snowtest" playtest cheat, the snowmobile closet angle, a private playtest artifact link.
- Grades over time (Fable critic): R3 ~70% -> R4 ~80% -> R5 ~84% -> R6 ~86% on high (ultra ~88% once its washout was fixed; I fixed it after R6: bloom scaled down over bright pixels).
- R6 grades (high): Title A-, Creator B+, Character B+, Town A-, Rides B+, Sled B+, Cocoa A-, Fishing A-, Snowball A-, Snowman B+, Question A-, Results B+, Cohesion A-; ultra tier B+.
- Reviews: 6 Fable critic rounds (R1 19, R2a 24, R3 25, R4 15, R5 12, R6 9 findings = 104), all in-session; no GPT/Gemini/GPU reviews this project.
- Lessons: give every card its own scratchpad subfolder (FIX4 agents overwrote each other's gen.mjs); a "Script error." seen once on ultra came from a game file caught mid-edit and did not recur on committed code; 75 fps on a 3090 is not a Chromebook number, so new quality goes into an opt-in tier, never the default.

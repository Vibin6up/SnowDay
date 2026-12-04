# Snow Day: portfolio scorecard

Grades 1-5 winter learning game (browser, three.js r128, Chromebook-first). Orchestrated by Claude Code (Opus 5.5),
with Claude subagents (Opus builders, Fable for graphics and the visual critic). No local GPU workers this project.

## Timeline
| Phase | Start | End | Notes |
|---|---|---|---|
| Phase 0: read docs, plan, tooling | 2026-12-04 ~13:45 | 12-04 ~14:05 | Michael's scope: no backend/dashboard this round; shaders OK at 30 fps; games + visuals first |
| Phase 1: core curriculum, graphics engine, Sled, Cocoa | 12-04 ~14:05 | | 4 agents (3 Opus, 1 Fable) |

## Agents (tokens from task notifications)
| Card | Model | Start | End | Tokens | Result |
|---|---|---|---|---|---|
| C1 core-curriculum | Opus | 14:05 | 14:17 | 151K | landed |
| C4 graphics | Fable | 14:05 | 14:31 | 243K | landed |
| G-sled | Opus | 14:05 | 14:33 | 246K | landed |
| G-cocoa | Opus | 14:05 | 14:33 | 209K | landed |
| C2 math skills (40) + SD.Vis | Opus | 14:18 | 14:43 | 221K | landed |
| G-fishing | Opus | 14:18 | 14:41 | 178K | landed |
| G-snowman | Opus | 14:32 | 14:58 | 211K | landed |
| C3 ELA skills (40) | Opus | 14:34 | 15:02 | 228K | landed |
| G-snowball | Opus | 14:36 | 15:23 | 264K | landed |
| R1 visual critic | Fable | 14:42 | 14:57 | 180K | 19 findings |
| F-UI polish | Fable | 14:58 | 15:19 | 192K | landed |
| F-sled | Opus | 14:58 | 15:32 | 30K* | landed (*reported) |
| F-cocoa-fish | Opus | 14:58 | 15:18 | 203K | landed |
| F-3D polish | Opus | 15:03 | 15:28 | 207K | landed |
| R2a critic (snowball/snowman) | Fable | 15:24 | 15:41 | 168K | 24 findings |
| CH character & cosmetics | Fable | 15:30 | 16:31 | 89K* | landed |
| W2 world art | Fable | 15:45 | 16:10 | 193K | landed |
| AU audio & music | Opus | 15:45 | 16:01 | 109K | landed |
| F-snowball | Opus | 15:42 | 16:24 | 243K | landed |
| F-snowman | Opus | 15:42 | | | running |
| TOWN neighborhood | Fable | 15:55 | | | running |
| Q1 queue sweep | Opus | 16:32 | | | running |

Peak agents at once: 6. Times are approximate (local clock, from notifications).

## Usage
- Start of session: weekly all-models 79% used (21% left), Fable weekly 28%, resets 12-04 20:00 UTC.
- 14:38: 81% after 7 cards finished (about 2% for ~1.4M subagent tokens).
- 16:22: 86% after 19 cards (~3.7M subagent tokens). Fable weekly 37%.

## Reviews (Found by: on every finding)
(visual critic rounds go here)

## Codebase size
- Baseline (starter): 1,640 lines of JS across 15 files; 0 tests (screenshot-driven checks via tools/shot.mjs).

## Wins and lessons
- Zero-install headless-Edge DevTools driver (tools/shot.mjs) replaced Playwright, which wasn't installed.

# Snow Day: portfolio scorecard

Grades 1-5 winter learning game (browser, three.js r128, Chromebook-first). Orchestrated by Claude Code (Opus 5.5),
with Claude subagents (Opus builders, Fable for graphics and the visual critic). No local GPU workers this project.

## Timeline
| Phase | Start | End | Notes |
|---|---|---|---|
| Phase 0: read docs, plan, tooling | 2026-12-04 ~13:45 | 12-04 ~14:05 | Michael's scope: no backend/dashboard this round; shaders OK at 30 fps; games + visuals first |
| Phase 1: core curriculum, graphics engine, Sled, Cocoa | 12-04 ~14:05 | | 4 agents (3 Opus, 1 Fable) |

## Agents (measured from transcripts at phase end; estimates marked)
| Card | Model | Start | End | Tokens | Result |
|---|---|---|---|---|---|
| C1 core-curriculum | Opus | 14:05 | | | |
| C4 graphics | Fable | 14:05 | | | |
| G-sled | Opus | 14:05 | | | |
| G-cocoa | Opus | 14:05 | | | |

Peak agents at once: 4 (so far).

## Usage
- Start of session: weekly all-models 79% used (21% left), Fable weekly 28%, resets 12-04 20:00 UTC.

## Reviews (Found by: on every finding)
(visual critic rounds go here)

## Codebase size
- Baseline (starter): 1,640 lines of JS across 15 files; 0 tests (screenshot-driven checks via tools/shot.mjs).

## Wins and lessons
- Zero-install headless-Edge DevTools driver (tools/shot.mjs) replaced Playwright, which wasn't installed.

# Snow Day Phase 1 synthesis: brief for workstream planners

You turn audit files into one part of the development plan. Read in this order, in this folder:
1. `00-REQUIREMENTS.md` (what the owner asked for)
2. `00-DECISIONS.md` (**settled owner decisions D1-D54: they override any audit finding or proposal that disagrees.**
   Where an audit item conflicts with a decision, follow the decision and say so.)
3. `00-FINDINGS-INDEX.md` (one line per finding across all audits: use it to see the other workstreams)
4. Your source files, **in full** (named in your prompt). Other audit files: read only the parts you need.

Rules: change nothing in the game repo. Write only your one file under `plan/`. No subagents. Never write a real
email address. Do not invent findings: every work package must trace to finding IDs, a decision, or a requirement.

## What to produce: `plan/<your file>.md`

```
# Workstream <code>: <name>
## Goal (3-5 lines: what "100x better" means for this workstream when it is done)
## Work packages
### <WS code>-<nn> <title>
- Stage: S0 | S1 | S2 | S3 | S4 | S5 | S6 (see stages below)
- Covers: <finding IDs>, <decision IDs>, <requirement refs like A6, C2>
- What changes: 3-8 concrete bullets (values, files, behaviour): enough for a build agent to start from, with
  pointers to the audit sections that hold the detail (file + heading) instead of copying long specs
- Files touched: main files or new folders
- Depends on: other work packages (any workstream), owner actions
- Size: agent-hours (rough) and suggested model: Sonnet (mechanical, well-specified), Opus (most building),
  Fable (hard design, cross-cutting architecture, subtle visual/animation judgement)
- Done when: a check a reviewer can run (test, screenshot, measurement, number)
## Finding coverage table
Every finding ID in your source files, one row each: ID → work package, or "dropped: reason", or "overridden by
D<n>", or "handed to workstream <X>" (only for items that clearly belong elsewhere; name the item so they can pick
it up). No ID may be missing.
## Conflicts and choices
Where two audits disagree (numbers, approach), state both and pick one with a reason, or mark "owner to decide".
## Owner actions needed (things only Michael can do: accounts, purchases, approvals, real-device tests)
## Open questions for the owner (only ones still open after 00-DECISIONS.md; keep it short)
## Bullets for Michael
A plain-language bullet list of EVERY proposed change in this workstream, grouped under short headings, written
for a teacher who is not a programmer: what the player, teacher or owner will see or get, not how it is coded.
One line each, no IDs, no jargon, no file names. Include the small ones. Mark with "(new)" anything that is a new
feature rather than a fix or improvement. This section is copied into the review list he signs off, so it must be
complete and readable on its own.
```

## Stages (shared by all workstreams; the master plan fixes the final order)
- **S0 Safety net and quick fixes** on today's code: repo hygiene, test harness, bugs that block kids, coin leaks,
  cheap performance and visual wins. Days, not weeks. Nothing here may depend on a rebuild.
- **S1 Foundation:** build step and modules, engine upgrade, shared material/lighting, asset loader for Blender
  models, design tokens, answer-event recording, the new workspace's first version.
- **S2 Accounts and classes:** sign-in (Google + picture-password), sync, class codes, roles, first teacher
  dashboard (roster, class defaults, overrides), owner dashboard basics. The owner can test in a classroom from
  **Jan 4, 2027** if sign-in works, so the smallest useful slice of S2 runs **in parallel** with S0/S1 (it is
  mostly separate code: a PHP/MySQL API and a `/teach` app).
- **S3 Look, feel and sound:** full Blender art set, characters and wearables, animation system, town/lodge/game
  visuals, UI redesign, audio direction, music and effects.
- **S4 Learning depth:** fixed bank of about 300 items per skill and level, recorded voice, new answer types,
  learner model, full reports.
- **S5 Neighborhoods:** realtime relay, shared town, houses from data, visiting, stickers, shared Santa, house
  ladder.
- **S6 Together:** multiplayer snowball fight, waiting mini-game, co-op cocoa, skate together, neighborhood tree,
  class blizzard, jam session, gifting.
A work package belongs to the earliest stage where it can ship on its own. Split a big item across stages if a
small first slice is valuable early.

## Constraints that apply everywhere
- Chromebook first: 4 GB Celeron/MediaTek, about 1366x600-660 usable window, touch and trackpad; steady 30 fps is
  acceptable on the weakest devices (D35).
- The game must stay playable at every step: each stage ships a working game. The current no-login game keeps
  working until accounts are ready (feature flags).
- The repo is public: no secrets, no real emails, licences must be clean (see AUD-27 on the recorded clips and
  eSpeak GPL).
- Students never see grade levels or standard codes (requirement C2). Porch jingles play only on the porch (D52).
- No chat anywhere. No free text typed by students that other kids can see.

## Your final message back
Under 250 words: your file path, the number of work packages per stage, total agent-hours, the 5 riskiest or
largest packages, conflicts needing the owner, and anything another workstream must know.

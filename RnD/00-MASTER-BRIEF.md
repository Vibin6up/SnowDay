# Snow Day Phase 1: brief for the master plan and the review list

Inputs (this folder): `00-REQUIREMENTS.md`, `00-DECISIONS.md` (D1-D59, settled), `00-SYNTHESIS-BRIEF.md` (stage
definitions S0-S6 and constraints), `00-FINDINGS-INDEX.md` (679 findings), and the eight workstream plans in
`plan/`: `F-foundation.md`, `A-art-characters-ui.md`, `L-learning-core.md`, `G-games-economy-audio.md`,
`W-world-loop.md`, `P-platform-dashboards.md`, `M-multiplayer.md`, `Q-accessibility-qa.md`. The audit files
`01`-`15` hold the detail; open them only to settle a conflict.

Rules: change nothing in the game repo. No subagents. Never write a real email address. Plain, direct English.

## Orchestrator rulings on cross-workstream conflicts (use these; do not re-open them)
- R1 Naming: `SD.Net` is account sync (workstream P). `SD.Live` is realtime play (workstream M).
- R2 Other players' characters: A builds the models and detail levels; F owns the drawing path (one-draw skinned
  kids, batching, name-tag batching); M owns movement, interpolation and networking. One owner per package.
- R3 Coins in town: Santa sits outside the daily town cap. Santa is D51 (5 guaranteed + a 20-coin bonus question,
  about every 10 minutes: first visit 3-6 minutes in, then 10-14 minute gaps). Town finds and squalls share a small
  daily cap. G's extra "at most 4 paid Santa visits a day" is an owner option (default: on).
- R4 Window target for every layout and test: 1366x600 usable (not 650 or 768).
- R5 Hours: the eight plans used two scales. L, P and Q counted roughly one agent's focused time; A, F, G, M and W
  counted larger. Put every package on ONE scale (elapsed agent-hours including build, test and review rounds, the
  larger scale) and say how you converted. Totals are rough planning numbers; say so.
- R6 Skill badges (Star Roof, Snow Castle Trim, sticker album) can also be earned by clear improvement, so a
  struggling child can reach them; badge steps never block coin steps. Owner to confirm (default: yes).
- R7 Student-to-student gifts: off by default per class, at most 3 a week, weekly count resets Saturday night (same
  as teacher gifts). Owner to confirm the default.
- R8 Porch jingle (D52): trigger on the porch footprint only.
- R9 Moving to the subdomain (D31) needs the save hand-off page before the Google sign-in client is created.
  D38 still applies: coins and items reset; the look, the founder badge and the founder hat carry over.
- R10 Target success rate for levelled questions: about 82%.
- R11 Voice clip delivery (whole small packs vs byte ranges): check range-request support on the host in S0, then
  choose; default to small whole packs if unverified.
- R12 Old recorded clips with unclear licence: replace as early as the new voice allows; delete from the tree
  then. Rewriting public git history is an owner choice (default: no rewrite).
- R13 Pilot (D18, D59): Michael's class plus 1-2 other teachers' classes from Jan 4, 2027 if sign-in works and the
  school has approved in writing. The pilot slice includes the teacher-code flow.
- R14 Grade chip (owner decision D60, replaces the earlier ruling): **remove the grade chip from the student's
  screen.** Appearance grade is a teacher-side control: joining with a class code forces the class default
  appearance grade; the teacher can change it per student afterwards. No grade, level or subject label is shown
  to students anywhere.
- R15 Where plans disagree with no ruling, the review list (`21-REVIEW-BULLETS.md`, section 22) lists the choice
  with a default; the master plan uses the same defaults.
- R16 Standalone offline version (owner decision D61): add a **final stage S7, after S6**, "Standalone offline
  edition": a downloadable build with a local database in place of the server, a parent password that gates the
  dashboard, the same controls and reports, no Google sign-in, no live multiplayer. It is built only when the game
  is done. What must happen EARLY so S7 is an add-on and not a rewrite: the game's account/sync layer (`SD.Net`)
  and the dashboard app talk to the server through one documented interface with a swappable back end (remote
  PHP/MySQL now; local database later); the dashboard needs no server-rendered pages; content (question bank,
  voice clips, art) is packaged in versioned bundles that can be shipped inside a download. Name the S2 packages
  that carry this constraint and add S7 packages (owner: P for the local back end and parent gate, F for
  packaging and updates, L for content/voice packs, Q for testing on the target systems).

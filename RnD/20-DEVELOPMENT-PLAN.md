# Snow Day: development plan for Phase 2

Written 2026-12-22 by the master planner. Inputs: `00-REQUIREMENTS.md` (sections A-F), `00-DECISIONS.md` (D1-D61), `00-MASTER-BRIEF.md` (rulings R1-R16), `21-REVIEW-BULLETS.md` (section 22 defaults) and the eight workstream plans in `plan/`. Package detail stays in those eight files: this document gives the order, the rulings, the sizes and the rules, and points to packages by ID (for example F-04 = package 04 in `plan/F-foundation.md`). Where a plan file and this document disagree, this document wins.

All hours are rough planning numbers on one scale (section 4). Nothing here has been built or measured in Phase 2 yet.

## 1. Summary

**What the game becomes.** A studio-quality learning game that runs at a steady 30 frames a second or better on the weakest school Chromebook. Children sign in once and find their character on any device. Every question can be worked on a full-screen workspace with the answers in view. Coins come from learning, at about 100 per session. Teachers run classes from a website with reports that show who needs help today. Classmates live on streets of ten houses and play a snowball fight with no losers. A last stage adds a downloadable offline edition for homeschool families.

**Eight workstreams** (one plan file each):

| Code | Workstream | Packages | Hours |
|---|---|---|---|
| F | Foundation, engine, performance | 33 | 225 |
| A | Art, characters, interface design | 56 | 598 |
| L | Learning core: questions, workspace, voice | 36 | 392 |
| G | Mini-games, economy, audio | 56 | 342 |
| W | World and play loop | 37 | 374 |
| P | Platform: accounts, server, dashboards | 48 | 321 |
| M | Multiplayer and neighborhoods | 40 | 565 |
| Q | Accessibility, compatibility, QA | 38 | 229 |
| | **Total in the eight plans** | **344** | **about 3,050** |
| S7 | Standalone offline edition (new, section 5.4) | 7 | about 120 |

78 of those hours are optional work (two new places with their art, and bigger streets).

**Stage order.** S0 quick fixes, with the pilot slice of S2 beside it from the first hour. Then S1 foundation and the rest of S2 together, S3 look and sound, S4 learning depth (its content work starts early because it touches no game code), S5 neighborhoods, S6 together, S7 offline edition. The work is cut into **52 waves of at most 8 agents, plus 3 waves for S7** (section 5).

**Size, honestly.** About 3,170 agent-hours in about 386 build jobs, each followed by a review. This is many weeks of agent work, not days. My estimate is 10 to 14 weeks of full weekly usage, probably three to four calendar months once owner tests and reviews are counted (section 4.3 shows the reasoning and how to check it after the first three waves).

**The three biggest risks.**
1. **The January 4 pilot depends on people, not code.** The school's written approval and the Google sign-in project must be finished during winter break. The build fits in 9 waves; the paperwork may not (section 6).
2. **The character overhaul is open-ended.** D58 sets a quality bar with no fixed number of rounds, and about 600 hours of art depend on one Chromebook test passing (T3). If the new kid is too slow or does not reach the bar, S3 stretches.
3. **Three old files hold everything up.** In the first 19 waves, 18 packages write `ui.js`, 17 write `town.js`, 14 write `questions.js` and 13 write `save.js`. One agent per file at a time makes S0 take about 19 short waves, however many agents are free.

**What the owner must do first** (details in sections 6 and 9):
1. Today or tomorrow: ask the principal and the technology contact for **written approval** covering every pilot class.
2. By December 24: read the facts off the Hostinger panel, choose the web address, create the game and practice addresses, switch on SSH.
3. By December 26: create the two databases; approve installing Node, PHP and MariaDB on the development PC; turn on GitHub secret scanning.
4. By December 28: read and approve the privacy and terms drafts; name the 1-2 other pilot teachers.
5. By December 29: create the Google sign-in project, and name a second owner for it.
6. Have three student Chromebooks at home for a speed test (about December 29) and a sign-in rehearsal (January 1-2).

## 2. Verdicts on the owner's direct questions

**Graphics engine (E, D13, D30).** Keep three.js. Upgrade it to the current release with one shared material, move the code to modules with a build step, and bake scenery and models on the PC instead of building them on the Chromebook. No other engine was found that would run this game better on a 4 GB Chromebook, and a switch would mean rewriting every scene. Delivered by F-15 (build step), F-17 (modules), F-21 (upgrade and shared material), F-22 (town at 90 draws), F-23 (asset loader and factory), F-28 (baked scenes), F-24 and F-31 (quality tiers set on real Chromebooks).

**Art style and the Blender pipeline (D22, D23, D58).** "Storybook Clay Winter" by day and "Northern Lights Glow" at night, built by a script-driven Blender pipeline. The characters get a full redesign with review rounds, not the prototype polished up. Every model follows one written contract, so a newer file replaces an older one with no code change, and an automatic swap test proves it. Delivered by A-10 and A-11 (the look), A-07 (toolkit), A-08 (contract and swap test), A-09 (picture tests), A-14 to A-17 (new kid, behind a preview switch until test T3 passes), A-20 to A-32 (wardrobe, animation, rides, pets), A-30 (whole-cast sign-off and swap drill), A-33 to A-51 (world, games, screens, polish).

**Voice (E, D12, D47).** No voice model on Chromebooks. Every fixed question, answer and explanation is recorded once on the development PC in one natural voice and fetched as small clips, with the browser voice as the last fallback. The owner picks the voice from samples. Delivered by F-01 and L-07 (remove the old engine, repair read-aloud), L-16 (recording pipeline, voice audition, the 206 old clips replaced), L-14 and L-18 to L-24 (the fixed bank that gets recorded), L-27 and F-32 (delivery and storage on the device), L-28 (the full recording run).

**Whiteboard (A6, A7, A8).** A quick fix in wave 4 makes today's board bigger and stops it drawing wrong set-ups. The real fix is a full-screen workspace: question on top, answer choices at the bottom, a typed place-value grid, a text tool, a number pad and click-to-draw for trackpads. Worked steps come from the question itself, so they cannot disagree with it. Delivered by L-02 (stopgap), L-08 (solution steps on every math question), L-10 (workspace, wave 9), L-11 (in all nine games, wave 10), L-15 and L-33 (math tools, better pen), L-34 (reading tools), A-46 (final design).

**Santa, sled snowflakes and balance (A3, A4, A5, D37, D51, D53, D54).** Santa pays 5 coins plus 20 for a right bonus question, first visit 3-6 minutes in and then every 10-14 minutes, at most 4 paid visits a day (R3). Sled snowflakes pay at most 3 coins a run and jumps pay none. Every game uses one payout rule, a session earns about 100 coins, and large upgrades take about 6-13 weeks at 3-5 sessions a week. These numbers come from a model, not from classroom data; bots re-check them before release and pilot data two weeks later. Delivered by W-05 and G-02 (Santa), G-01 and G-28 (one payout rule, sled), G-03 to G-06 (timers, money display, honest-try rule, goals), G-07 to G-09 (rewards as data, Today and weekly bonuses, server rules), G-13 (more to buy), G-14 (bot check, then pilot data).

**Wearables against hair, and grade sizes (A1, A2).** A table fix on today's kid in wave 9 puts bands in front of puffs, lifts crowns on tall hair and closes the bald patches, checked by a picture test of all 360 hair and hat pairs at grades 1, 3 and 5. The new characters then solve it for good with a fit system in which each hat is shaped to each hair style at build time. Delivered by A-05 and A-06 (now), A-09 (picture tests), A-14 and A-15 (proportions per grade), A-20 to A-26 (fit system, hair, hats, clothes, devices), A-31 (rides sized to the child), G-24 (poses in games).

**Accounts, roles, class codes, dashboards (C1, C2).** Google sign-in plus class code with a picture password, roles decided on the server, an owner page for approvals and teacher codes, up to 10 class codes per teacher, and a teacher website with per-student controls, three separate grades (looks, math, reading) and visual reports. Students never see a grade, level or subject label (D60). Delivered by P-02 to P-15 (pilot slice), P-16 (teacher codes and owner page, in the pilot by R13), P-17 to P-19 (full controls, skills picker, class life), P-20 to P-22 (server coins, gifts, founder claim), P-23 and P-24 (test-play, retiring the PIN with F-26), P-25 to P-30 (reports, privacy tools, owner health), P-31 to P-40 (deeper reports in S4), L-17 (settings resolved per child).

**Neighborhoods (C3, D15, D16, D17).** Streets of 10 lots with the cap as a server setting, free visiting, moving house about once an hour at the front door, teacher placement and a visible teacher avatar. Houses come from the database, so a child sees the street even when the live server is down. The cap stays at 10 until test T5 on real Chromebooks says it may rise. Delivered by M-03 to M-07 (lots, classmates, name tags, ten houses at the cost of one), F-29 (one-draw kids, R2), P-41 to P-45 (lots, teacher page, tickets, live controls, street services), M-09 to M-25 (ghost street, picker, relay, presence, visiting, stickers, teacher, shared Santa, tests), F-33 (speed gate).

**Multiplayer snowball (C4, D29, D39, D40, D46).** Two to four children, a one-minute first round, each child's own questions with pooled time of 30 seconds per question, then a bonus round of the average share correct times two minutes, never under 20 seconds. No winner. A one-button snowflake catcher plays while anyone waits. Delivered by M-08 (rules split from picture, also improves the solo game), M-26 to M-31 (lobby, match, question break, waiting game, drop-outs, shared ending), L-36 (pooled question service), P-46 (pay once), A-54 (art), M-32 and test T6 (proof on three Chromebooks).

**Standalone offline edition (F, D61, R16).** Built last, as stage S7: an installable offline version with a local database, a parent password over the dashboard, the same controls and reports, no Google sign-in and no live play. It stays an add-on only if three early rules hold; they are carried by P-03, P-09, P-12, P-04, P-25, F-19, F-23, L-14 and F-32 (section 5.4). Recommendation: an installable offline web app first, because it is the only form that runs on a Chromebook, and a desktop wrapper only if families need a double-click installer.

## 3. Reconciliation

**Conclusion.** The eight plans fit together once 16 orchestrator rulings and 32 further rulings are applied. No requirement or decision is left without a delivering package. Five pieces of work had no owner and are assigned below (rows X10, X11, X30, X31, X32). The planners' own "Conflicts and choices" tables were otherwise accepted as written.

**How I checked.** I read all eight plans in full, resolved every "Depends on" line to a package ID (workstream M had named findings, not packages), and ran the result through a script that rejects a dependency on a missing package, a cycle, or two packages in one wave writing the same file. I did not re-audit the 679 findings; I checked that each hand-off named in the eight coverage tables lands on a real package.

### 3.1 Rulings R1-R16 and the packages they change

| Ruling | Effect on packages |
|---|---|
| R1 names | P-09 keeps `SD.Net`; M-01 and M-13 use `SD.Live`. Both plans already agree. |
| R2 other players' characters | F-29 owns drawing for every kid: one skinned mesh, face sheet, detail level by size on screen, caps per tier, name-tag batching (14 → 20 h). A-15 supplies the body at each detail level; A-53 the crowd art. M-04 owns movement. M-05 shrinks to wiring classmates onto F-29 and proving the multiplayer budget (24 → 12 h). M-06 keeps tag text, layout and rules (7 → 5 h). |
| R3 Santa and the town cap | W-05 changes its timing to 3-6 minutes, then 10-14, and stops counting Santa's 5 against any cap. M-23 uses the same gaps. G-02, G-03 and P-20 carry the numbers; "4 paid visits a day" stays on as an owner option. |
| R4 window 1366x600 | F-25 and Q-15 compare pictures at 600, not 650. Done-checks in W-13, W-18 and P-11 read 1366x600. |
| R5 hours | Section 4. |
| R6 badges by improvement | L-29 writes the growth rule, W-30 awards the badge, W-21 keeps badge steps from blocking coin steps. |
| R7 student gifts | P-47 (limit, Saturday reset, class switch off by default), M-34 (in-game flow), G-11 (which items can be given), P-08 (the setting). |
| R8 porch jingle | G-54 triggers on the porch footprint only (its "plus a step" is dropped). M-11 passes each lot's footprint. Today's 14-unit radius goes. |
| R9 subdomain and hand-off | F-05 ships before the owner creates the Google client. P-22, G-09, A-18 and W-17 deliver the D38 fresh start. |
| R10 82% | L-29 targets 82%; the 75% in GA-66 is dropped; G-14's model uses it. |
| R11 voice clip delivery | F-04 adds a range-request check against Hostinger to its done-check. F-32 defaults to small whole packs; L-27 uses byte ranges only if that check passed. |
| R12 old clips | L-16 re-records the 206 clips and deletes the old ones from the tree; F-01 leaves them until then. No history rewrite. |
| R13 pilot | P-16 joins the pilot slice and P-15 waits for it. Pilot slice is 20 raw hours, 100 on the plan scale, not P's 18.5. |
| R14 grade chip (D60) | A-04 removes grade and subject from the town screen and title, as the art plan proposed. L-06 and P-13 show no grade pill anywhere (P-13's "pill shows the appearance grade" is dropped). P-06 forces the class default appearance grade on joining with a code; P-12 and P-17 let the teacher change it per student. |
| R15 review-list defaults | G-55: volume stays on the Chromebook, so its "saved per student" part is dropped (the class sound setting stays). M-11: floating notes show only on the porch, so its road-side notes and plate are dropped. L-29 and L-30: level moves are suggestions only. Others in section 10. |
| R16 offline edition (D61) | New stage S7 (section 5.4). Early rules carried by P-03, P-04, P-09, P-12, P-25, F-19, F-23, L-14, F-32. |

### 3.2 Further rulings (conflicts, overlaps and gaps found while merging)

| # | What was found | Ruling | Packages that change |
|---|---|---|---|
| X1 | P-02 waits for F-03, F-04, F-05, which would push the whole pilot back four waves | Split: local set-up first (wave 1), joining the release workflow later | P-02, P-02·2 |
| X2 | F-17 rewrites every file that every workstream edits | Five slices, one frozen file group each, pure-move commits | F-17 (five slices, F-17 and F-17·2, ·3, ·4, ·5) |
| X3 | F-17, G-07, P-02 and L-17 all make the shared catalogue | G-07 owns the catalogue and reward data. F-17 only moves code. P-02's export script is a pilot stopgap that G-07 retires; L-17 adds skills and tool ids to the same export | F-17, G-07, P-02, L-17 |
| X4 | F-21 is one 20-hour change across engine, town, lodge, kid and nine games | Two slices: material and engine, then the shader port | F-21, F-21·2 |
| X5 | Cycle: A-33 waits for F-28, F-28 waits for the art | F-28 builds the bake pipeline on today's scenery; F-28·2 re-bakes with final art | F-28, F-28·2, A-33 |
| X6 | Cycles between art and behaviour (A-37 and M-03/M-07; A-38 and W-21; A-42 and W-25; A-40/A-41 and the game packages; A-29/A-31 and W-23/W-24/G-24; A-32 and W-22; A-08 and M-03) | Working version first, then final art: M-03 → M-07 → A-37; W-21 → A-38; W-25 → A-42; game play → A-40, A-41. Art first where behaviour cannot exist without it: A-29, A-31 → W-23, G-24; A-32 → W-22. A-08 defines house sockets and no longer waits for M-03 or W-21. W-24 (access rules) runs straight after M-03 | A-08, A-29, A-31, A-32, A-37 to A-42, M-03, M-07, W-21 to W-25, G-24 |
| X7 | S3 packages that wait for S4 ones (A-41 → G-43; A-43 → L-23; A-46 → L-25, L-31; A-38, A-48 → W-30; G-32 → L-25) and an S2 package waiting for S3 (A-18 → G-52) | The S3 package ships on what exists. Small S4 touch-ups added: A-41·2, A-46·2. A-43's picture set comes first and L-23 must use only that set. New answer types reach the snowball break in G-20·2. A-18 uses today's sound | A-18, A-38, A-41, A-43, A-46, A-48, G-32, L-23 |
| X8 | Three input systems: `ctx.choices` in L-11, in G-18, and Q-12's action layer | One system. Q-12's one-page interface note is written with L-10. L-11 builds `ctx.choices` to that shape straight after L-10, so the workspace reaches all nine games early. Q-12 and G-18 later sit on top. Q-12 no longer waits for F-18 | L-11, Q-12, G-18 |
| X9 | L-12 and G-19 both build the in-world second try | L-12: retry core, hints, feedback panel, credit signal. G-19: behaviour inside six games | L-12, G-19 |
| X10 | **Gap:** G-26 (creations) and G-54 (jingles) need server storage and checks; no P package has them | Each adds a validated save section through P-09's sync. P-42 adds the teacher's hide button and sharing switch (+3 h) | G-26 (+2 h), G-54, P-42 |
| X11 | **Gap:** W-15's teacher controls (wrap-up button, class end time, Brain Boost, Today class goal, switches) and W-28's teacher notes have no dashboard package | P-17 adds them as settings and one sync-delivered "wrap up" command | P-17, W-15, W-28 |
| X12 | House record: M-03 and P-41 store one tier number; W-21 needs a set, because badge steps can come out of order. Lots assume 5 decoration spots; Big Porch has 8 | A set of owned steps; budgets for 8 spots | M-03, M-07, M-09, P-04, P-41 |
| X13 | Neighborhood tree: D48 and M-33 count correct answers; W-32, P-45, P-48 and W-34 count finished questions | D48 stands: correct answers, first or second try. Levelled questions keep it fair | W-32, W-34, P-45, P-48 |
| X14 | M-24 (S5) needs dashboard buttons that P-48 builds in S6 | P-48 moves to S5; Class Blizzard's start button comes with M-39 | P-48, M-24, M-39 |
| X15 | "Saving for" pin planned twice | W-20 builds it; G-12 keeps the tiers, the wording and the test (4 → 2 h) | G-12, W-20 |
| X16 | G-09 and P-20 each wait for the other | G-09 (numbers, per-game limits) first, then P-20 | G-09, P-20 |
| X17 | Four L/P pairs overlap | L-17 owns question weighting, P-18 the picker screen. L-30 the suggestion rule, P-32 the cards. L-32 capture, P-38 storage and view. L-35 the nightly job and the game's "pulled" list, P-39 the screen | L-17, L-30, L-32, L-35, P-18, P-32, P-38, P-39 |
| X18 | Founder hat planned three times | P-22 server claim → A-18 hat, firework, badge art → W-17 grant and welcome scene. Sharing is M-34 with P-47 | P-22, A-18, W-17, M-34, P-47 |
| X19 | Santa timing, Today bonus and goal thresholds differ between G and W | G owns numbers: timing by R3; the Today 30 is paid by the Play and Learn rows; G-06's thresholds replace W-02's | W-02, W-05, W-10, G-06, G-08 |
| X20 | A-02 and G-28 both rebuild the sled start | G-28 builds it; A-02 drops that bullet | A-02, G-28 |
| X21 | F-12 and M-01 both fix the classmate texture leak | F-12 fixes it in S0; M-01 only re-tests | F-12, M-01 |
| X22 | P-10 and L-09 both change how answers are recorded; P-13, L-06 and L-17 all touch the hidden level | P-10 ships a thin recorder for the pilot, L-09 replaces it. P-13 does the three-grade split, L-17 the full resolved settings | P-10, L-09, P-13, L-17 |
| X23 | M-20 and P-44 both claim the live class controls; P-47, M-34 and G-11 all claim student gifts | P-44: dashboard, signed calls, pause overlay. M-20: relay events and teacher avatar. P-47: server. M-34: in-game flow. G-11: catalogue flags and test | M-20, P-44, P-47, M-34, G-11 |
| X24 | Three plans add checks to `tools/shot.py` | F-02 owns it, then Q-01. Every other check goes in its own file under `tools/qa/` | A-01, A-03, A-06, Q-01 |
| X25 | After F-19, many packages add save fields | One small migration file per package; the orchestrator assigns version numbers at merge | all S3+ packages that save data |
| X26 | F-01 and L-07 both remove the voice engine; L-07, G-39 and G-48 share files | F-01 first, L-07 next, both in one release; then G-48 and G-39 | F-01, L-07, G-39, G-48 |
| X27 | The earnings taper after 20 minutes also slows children who need longer (Q's conflict 13) | For Untimed and switch users G-08 counts questions answered, not minutes | G-08 |
| X28 | F-08 and F-07 both edit `save.js` on the pilot path | F-07 removes the webhook field for F-08, so both fit in wave 3 | F-07, F-08 |
| X29 | A-12 is needed by L-10, W-13 and P-12 before it can finish | Its first commit is `tokens.css` alone; P-12 uses its own copy until then | A-12, P-12 |
| X30 | **Gap:** C1 says a waiting teacher or parent can see the dashboard and test-play; P-05 shows them only a waiting page | P-16 gives waiting adults the dashboard with class codes locked; P-23 gives them test-play and the demo class | P-05, P-16, P-23 |
| X31 | **Gap:** UI-31 (question pictures checked against the standard) was handed to L with no package | L-18 checks pictures as it rebuilds them; Q-32 tests them | L-18, Q-32 |
| X32 | **Gap:** Q's plan could not number A's packages | Q-20 follows A-12 and A-44 to A-46; Q-25 follows A-27; Q-26 follows A-12; Q-30 follows A-26 and A-29 | Q-20, Q-25, Q-26, Q-30 |

### 3.3 Coverage: requirements

| Item | Delivered by |
|---|---|
| A1 wearables against hair | A-05, A-06, A-09, A-20, A-21, A-22, A-26 |
| A2 grade sizes | A-05, A-06, A-09, A-14, A-15, A-31, G-24 |
| A3 Santa | W-05, G-02, P-20, M-23 |
| A4 sled snowflakes | G-01, G-28 |
| A5 balance | G-01, G-03, G-04, G-05, G-07, G-08, G-09, G-13, G-14 |
| A6 whiteboard opens badly | L-02, L-10, L-11, A-46 |
| A7 wrong two-step math | L-02, L-08, L-19 |
| A8 hard on a touchpad | L-10, L-11, L-15, L-33, Q-21 |
| A9 other gameplay changes | G-15 to G-47, W-01 to W-14, Q-07, Q-08 |
| B audit areas | Visual: A-01, A-10, A-11, A-33 to A-41. Code and browser: F-04, F-10 to F-18, F-21 to F-24, F-28 to F-30. Audio: G-48 to G-55, L-13. Animation: A-27, A-28. Loop: W-09 to W-12, W-26. Architecture: F-15 to F-20. Access and safety: Q-01 to Q-38, P-14, P-29 |
| C1 accounts and sign-in | P-04 to P-07, P-09, P-11, P-16, P-19, P-22 (and X30) |
| C2 teacher dashboard | P-08, P-12, P-13, P-17, P-18, P-21, P-23 to P-28, P-31 to P-36, L-17, G-10, F-26 |
| C3 neighborhoods | M-03 to M-07, M-09 to M-25, P-41 to P-45, F-29, F-33, A-37, A-52 |
| C4 multiplayer snowball | M-08, M-26 to M-32, L-36, P-46, A-54, Q-36 |
| D process (GitHub, review list, live site) | F-01, F-03, F-04, Q-09; the review list is `21-REVIEW-BULLETS.md` |
| E engine verdict; voice | F-15, F-21, F-23, F-28; L-07, L-16, L-27, L-28, F-32 |
| F standalone offline edition | S7-01 to S7-07; early rules in P-03, P-04, P-09, P-12, P-25, F-19, F-23, L-14, F-32 |

None is without a package.

### 3.4 Coverage: decisions D1-D61

| D | Delivered by | D | Delivered by |
|---|---|---|---|
| D1 | M-02, M-12 | D32 | P-04, P-05 |
| D2 | P-02, M-02, M-12, M-15 | D33 | P-05, P-06, P-11, F-19 |
| D3 | P-05, P-07, P-11 | D34 | P-10, P-15, P-19, P-29 |
| D4 | P-05, P-06, P-12, M-06 | D35 | F-13, F-24, F-31 |
| D5 | L-04, P-34 | D36 | F-07, F-19, Q-03 |
| D6 | L-25, L-26, Q-31 | D37 | G-01, G-07, G-08, G-13, P-20 |
| D7 | L-29, L-30, P-32 | D38 | F-05, P-22, A-18, W-17, G-09, M-34, P-47 |
| D8 | L-03, L-22, L-23, L-35, P-39 | D39 | G-31, M-28, P-46 |
| D9 | Q-09, F-31 (release gates; section 7) | D40 | L-36, M-28 |
| D10 | P-05, P-06, P-11, P-16 | D41 | M-20, A-42, P-44 |
| D11 | P-06, P-19 | D42 | M-19, P-45, A-52 |
| D12 | F-01, L-07, L-16 | D43 | P-21, G-10 |
| D13 | F-21 | D44 | P-47, M-34, G-11, P-08 |
| D14 | F-01, F-03 | D45 | M-35 |
| D15 | M-03, P-41, P-42, F-33, M-25, M-40 | D46 | M-29, M-26, A-54 |
| D16 | M-10, M-17, P-41 | D47 | L-14, L-16, L-18, L-27, L-28, F-32 |
| D17 | P-42, M-20 | D48 | M-33, M-36, M-37, M-38, M-39, W-32, P-48 |
| D18 | F-09, F-31, Q-05, Q-06, P-15, Q-22, M-25 | D49 | W-21, A-38, W-30, G-13, M-03 |
| D19 | W-16, A-14, A-17, A-19 | D50 | P-07 |
| D20 | A-26, A-29, G-24, W-23, W-24, Q-30 | D51 | W-05, G-02, M-23, P-20 |
| D21 | A-14, A-15 | D52 | G-54, M-11 |
| D22 | A-07, A-08, F-23 | D53 | G-08, G-13, G-14 |
| D23 | A-10, A-11, A-36 | D54 | G-08, W-10 |
| D24 | W-07, W-15, P-06, A-39, M-03 | D55 | Q-22 (no access package gates the pilot) |
| D25 | W-20, A-44 | D56 | Q-37 (formal report deferred) |
| D26 | L-12, G-19, L-09 | D57 | L-07, Q-38, P-14 |
| D27 | L-15, L-17, P-08, P-17 | D58 | A-08, A-09, A-14 to A-16, A-20 to A-30 |
| D28 | L-32, P-38 | D59 | P-16, P-05, P-15 |
| D29 | M-28, M-29, L-36 | D60 | A-04, L-06, P-13, P-06, P-17 |
| D30 | F-15, F-21, F-23, F-28 | D61 | S7-01 to S7-07 |
| D31 | F-04, F-05 | | |

None is without a package. D9, D55 and D56 are decisions about order and scope; they are met by the gates and by what is left out, not by a feature.

## 4. One hour scale

**Conclusion.** On one scale the eight plans come to **344 packages and about 3,050 agent-hours**; the offline edition adds 7 packages and about 120 hours. These are rough planning numbers, not measurements. Their best use is to compare the stages with each other.

### 4.1 How the hours were converted
- **The scale** is the larger one (R5): elapsed agent-hours for one package including building, testing, fixing and its review rounds. Plans A, F, G, M and W already use it and are unchanged, apart from the rulings in section 3 (R2, X10, X15) and 16 hours for the four later events that W-31 lists outside its own total.
- **Plans L, P and Q counted an agent's own focused time.** I multiplied them by **5**. The factor comes from pairs of similar jobs sized on both scales: L-07 (1 h) against G-48 (4 h) in the same audio file; Q-01 (1.5 h) against F-02 (6 h) on the test driver; P-09 (2.5 h) against F-19 (9 h) on saving and sync; L-10 (3 h) against W-18 (20 h), both full-screen tools; P-12 (2 h) against W-20 (18 h), both multi-screen apps. The ratios run from about 4 to 9.
- **Seven content packages use 8 instead of 5** (L-18, L-19, L-20, L-21, L-23, L-24, L-31), because their size is set by how many thousand items are written and double-reviewed, not by code.
- Results are rounded to whole hours with a floor of 2. Machine time for voice rendering (5 to 12 hours, unmeasured) and the owner's own time are not included.

### 4.2 Packages and hours by workstream and stage
Each cell is packages / hours. A package that spans stages is counted once, in its first stage; its hours are split across the stages where the work happens.

| Workstream | S0 | S1 | S2 | S3 | S4 | S5 | S6 | Total |
|---|---|---|---|---|---|---|---|---|
| F Foundation | 14 / 62 | 11 / 104 | 2 / 6 | 4 / 43 | 1 / 6 | 1 / 5 | 0 / 0 | **33 / 225** |
| A Art, characters, UI | 6 / 24 | 11 / 109 | 2 / 12 | 32 / 381 | 0 / 6 | 2 / 28 | 3 / 38 | **56 / 598** |
| L Learning core | 7 / 34 | 9 / 90 | 1 / 5 | 0 / 0 | 18 / 258 | 0 / 0 | 1 / 5 | **36 / 392** |
| G Games, economy, audio | 21 / 59 | 7 / 33 | 3 / 11 | 20 / 173 | 4 / 56 | 0 / 9 | 1 / 1 | **56 / 342** |
| W World and loop | 8 / 35 | 6 / 66 | 3 / 22 | 13 / 147 | 3 / 26 | 1 / 10 | 3 / 68 | **37 / 374** |
| P Platform, dashboards | 1 / 3 | 0 / 0 | 29 / 207 | 0 / 0 | 10 / 57 | 6 / 45 | 2 / 9 | **48 / 321** |
| M Multiplayer | 0 / 0 | 1 / 8 | 1 / 4 | 6 / 101 | 0 / 0 | 17 / 216 | 15 / 236 | **40 / 565** |
| Q Accessibility, QA | 10 / 52 | 11 / 79 | 5 / 25 | 6 / 32 | 3 / 26 | 1 / 5 | 2 / 10 | **38 / 229** |
| **All** | **67 / 268** | **56 / 488** | **46 / 292** | **81 / 877** | **39 / 435** | **28 / 318** | **27 / 367** | **344 / 3,046** |

- Share of the whole, with S7's 120 hours added: S0 8%, S1 15%, S2 9%, S3 28%, S4 14%, S5 10%, S6 12%, S7 4%.
- Optional work inside those totals: 78 hours (W-35, W-36, A-56, M-40).
- The pilot path (section 6) is 41 jobs and about 215 hours, 7% of the whole. P's pilot slice alone is 100 hours once P-16 is counted (R13).
- The 344 packages become **379 build jobs** once the 35 second and third slices are counted, and 386 with S7.

### 4.3 Model mix and usage

| Lead model | Build jobs | Hours | Used for |
|---|---|---|---|
| Sonnet 5.6 | 53 | 181 | Small, well-specified fixes, test scripts, checklists |
| Opus 5.6 | 250 | 2,004 | Most building |
| Opus 5.6 with a Fable 5.2 design or review step | 45 | 516 | Building where the design or the visual judgement is hard |
| Fable 5.2 | 31 | 345 | Character design, animation, the model contract, the workspace, schema, sync, learner model, live snowball |
| S7 (mostly Opus) | 7 | 120 | Offline edition |

Reviews come on top: one fresh reviewer per job, and for art a Fable reviewer after every pass of the review loop.

**How much weekly usage this is. Assumptions stated; the answer is a range.**
- Measured today: the account shows **32% of this week's allowance used** (31% of the Fable allowance), resetting December 25. That paid for Phase 1: 15 audits, 8 plans, the review list and this plan, about 25 heavy agent runs, plus anything else Michael ran. So one heavy run costs at most about 1.2% of a week.
- Phase 2 needs about 386 build runs, about 386 lighter review runs (counted as half), rework on perhaps 30% of jobs, and about 40 extra art rounds: roughly 735 heavy-run equivalents.
- 735 x 1.2% is about **9 full weekly allowances**. With the stop at 90% and other sessions sharing the account, that is about 10 weeks if every week is used to the limit. Build runs may cost less than audit runs (many S0 jobs are small) or more (art loops, the engine port), so the honest range is **6 to 14 weeks of usage**, and three to four calendar months with owner tests in between.
- The pilot path alone is about two thirds of one weekly allowance. Waves 1 to 9 run in full are about 362 plan-hours, a little over one allowance, spread across two usage weeks (the allowance resets on December 25). Usage is therefore a real limit on the pilot only if every non-pilot package is also run; section 6.1 says what to drop.
- The Fable allowance is the one to watch in S3, where most Fable-led work sits.
- **Check after wave 3:** divide the usage spent by the plan-hours merged. The estimate above works out to about 0.3% of a week per plan-hour. If the real figure is higher, the total is over 10 weeks; tell the owner then, not later.

## 5. Build sequence

**Conclusion.** 52 waves build S0 to S6, and 3 more build S7. Waves 1 to 9 hold the S0 quick fixes and the pilot slice side by side. No wave has more than 8 agents, and no two agents in a wave write the same file.

### 5.1 How to read the waves
- A wave is a set of packages that are safe to run together. It is an order, not a time box: a wave ends when its packages are merged and its gate has passed. A package from the next wave may start early once everything it depends on is merged and the files it owns are free.
- **Stage** is the stage the package belongs to. Waves mix stages on purpose: server, dashboard, art and content work touch no game files, so they fill the slots that the queue for `ui.js`, `town.js` and `save.js` leaves empty.
- **A dot after an ID** (G-42·2) is a later slice of the same package, described in its plan file under the later stage.
- **Owns** lists short names for what the package may write. Nobody else in the wave writes those. A dotted name is one part of the plain name (`town.lots` is one module of the town), and the plain name locks every part.

| Short name | Files today | After the module split (F-17) |
|---|---|---|
| `ui`, `ui.*` | `js/core/ui.js` | `packages/ui/` and its screens |
| `town`, `town.*` | `js/core/town.js` | `packages/world/town/` modules |
| `kid`, `avatar`, `avatar.*` | `js/core/kid.js` | `packages/avatar/` |
| `main` | `js/main.js` | same, much smaller |
| `save`, `state` | `js/core/save.js` | `packages/state/` (one migration file per package, X25) |
| `questions` | `js/core/questions.js` | `packages/learning/` |
| `games` | `js/core/games.js` (the shell all games share) | `packages/games/` shell |
| `sled`, `skate`, `deliv`, `fish`, `snowb`, `cocoa`, `snowm`, `bake`, `studio`; `ALLG` = all nine | `js/games/<name>.js` | one folder per game; `.scene` is its scenery part |
| `engine`, `eng-*` | `js/core/engine.js` | `packages/engine/` (materials, assets, quality, effects) |
| `html` | `index.html` | same |
| `css-style`, `css-town`, `css-access`, `css-curr` | `css/style.css`, `town.css`, `access.css`, `curriculum.css` | replaced by `uikit` (tokens and components) |
| `audio`, `audio.*`, `tts`, `speech` | `js/core/audio.js`, `tts.js`, `g2p.js`, `voice.js` | `packages/audio/` |
| `lodge`, `hub`, `ach`, `remed`, `wb`, `access`, `currency`, `pets`, `rides` | the file of that name in `js/core/` (`ach` = achievements, `remed` = remediation, `wb` = whiteboard and math tools) | modules of the same name |
| `sk-math`, `sk-ela`, `sk-gen*`, `bank.*`, `content.*` | `js/skills/` | `content/` and the bank tools |
| `shot`, `makeweb`, `smoke`, `ci`, `deploy`, `pkgjson`, `tools.*`, `tests.*` | `tools/shot.py`, `tools/make_web.py`, `tools/smoke.py`, `.github/workflows/`, `package.json`, `tools/`, `tests/` | same |
| `srv-*` | `server/src/<area>/`, migrations, tests | same |
| `teach-*` | `teach/<area>/` | same |
| `net`, `account_ui` | new `js/core/net.js` (`SD.Net`), `account_ui.js` | same |
| `live`, `live.*`, `proto`, `rt.*` | new `js/net/` (`SD.Live`) and `server/rt/` | same |
| `art.*` | new `art/<folder>/` (Blender sources and built files) | same |
| `loop.*`, `home.*`, `album`, `events`, `workspace*`, `answers`, `learner`, `catalog` | new modules of that name | same |

### 5.2 The standard gate (applies after every wave)
1. Each builder works on its own branch from the current `main` and writes only the files it owns.
2. The builder runs the package's "Done when" check from its plan file and posts the evidence: test output, screenshots or contact sheets, measurements.
3. **A fresh agent that did not build it reviews it.** An Opus reviewer for Sonnet and Opus builds. A Fable reviewer for Fable builds, for all art, and for anything that guards accounts, coins or tickets. The reviewer re-runs the check, reads the diff and looks at every picture.
4. The orchestrator merges the branches one at a time. After each merge CI must be green: syntax check, unit tests, smoke run through all nine games; from F-25 also the budgets and the picture compare.
5. The next wave starts when everything is merged. A package that fails review twice moves to the next wave and keeps its files reserved.
6. Reviewers use slots as builders finish. There are never more than 8 agents alive, builders and reviewers together.

Extra evidence for single packages is listed under the wave. Owner tests are listed where they fall and summed up in 5.5.

### 5.3 The waves

#### Wave 1 · S0, S2 · 8 agents · about 30 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| F-01 | Repo hygiene, licences, and removing the unused voice engine | S0 | Sonnet | 3 | `html`, `makeweb`, `tts`, `audio` |
| P-02 | dev environment, server and dashboard layout, seed data (local) | S2 | Opus | 3 | `srv-layout`, `teach-skel`, `export_catalog` |
| L-01 | Skill switches that hold | S0 | Opus | 5 | `questions`, `games`, `ui`, `sled`, `skate`, `fish`, `deliv`, `cocoa` |
| P-14 | Privacy pages and school paperwork, drafts | S2 | Opus | 4 | `legal` |
| W-04 | One world clock: evening comes, the flurry happens | S0 | Opus | 4 | `engine`, `town`, `save`, `main` |
| L-03 | Content bug fixes | S0 | Opus | 5 | `sk-ela`, `sk-math` |
| G-42 | snowman: no lock-up, teaching ring | S0 | Sonnet | 3 | `snowm` |
| G-44 | Bakery: the cookie on the ticket, and fun for everyone | S0 | Sonnet | 3 | `bake` |

**Gate before wave 2:** standard gate (section 5.2).

#### Wave 2 · S0, S2 · 6 agents · about 35 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| F-02 | Test harness on this PC: Node, unit tests, smoke run | S0 | Opus | 6 | `pkgjson`, `tests`, `smoke`, `shot` |
| P-03 | Server skeleton, flags and headers | S2 | Opus | 5 | `srv-core` |
| P-04 | One reconciled database schema | S2 | Fable | 8 | `srv-mig` |
| G-01 | One payout rule for all nine games | S0 | Opus | 6 | `games`, `ALLG` |
| W-05 | Santa: 5 coins and a bonus question | S0 | Opus | 7 | `town`, `questions`, `save`, `ui` |
| L-04 | Standard codes as data, with a version | S0 | Sonnet | 3 | `standards`, `sk-ela`, `sk-math`, `lessons` |

**Gate before wave 3:** standard gate (section 5.2). Also: G-01: payout table test passes for worst cases in all nine games; W-05: wallet moves by exactly 5 or 25; no two Santa visits under 10 minutes apart in a 60-minute bot run (with G-02).

#### Wave 3 · S0, S2 · 8 agents · about 37 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| F-03 | Automatic checks on GitHub | S0 | Sonnet | 3 | `ci` |
| P-05 | Google sign-in, sessions, roles and names | S2 | Opus | 8 | `srv-auth` |
| F-06 | Crash safety: no more frozen pictures | S0 | Opus | 4 | `engine`, `games`, `diag` |
| F-07 | Save safety quick fixes | S0 | Opus | 4 | `save`, `ach` |
| Q-01 | Test driver that cannot pass a broken run, and safe-keeping of the ... | S0 | Opus | 8 | `shot`, `tools.qa` |
| F-08 | Cheat off by default, alert webhook removed | S0 | Sonnet | 1 | `main`, `remed`, `ui`, `makeweb` |
| G-02 | Santa: 5 coins and a question worth 20 | S0 | Sonnet | 1 | `tests.eco.santa` |
| L-05 | Question card: fits, reads, and cannot be mis-tapped | S0 | Opus | 8 | `questions`, `css-style`, `css-curr` |

**Gate before wave 4:** standard gate (section 5.2).

#### Wave 4 · S0, S1, S2 · 8 agents · about 39 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| F-04 | Release pipeline to Hostinger, compression and safe headers | S0 | Opus | 6 | `makeweb`, `html`, `assets`, `deploy` |
| P-06 | Classes, codes, joining and roster (server) | S2 | Opus | 5 | `srv-classes` |
| F-09 | On-device speed readout and scripted lap | S0 | Opus | 7 | `perf`, `budgets` |
| F-19 | Save system built for accounts | S1 | Opus + Fable | 9 | `save`, `state` |
| G-05 | Honest-try rule | S0 | Sonnet | 2 | `games`, `questions`, `sled`, `skate`, `fish`, `deliv` |
| F-12 | Memory leaks and wrong-pose thumbnails | S0 | Opus | 3 | `engine`, `kid`, `town`, `smoke` |
| A-06 | Keep the audit's picture harness as a tool | S0 | Sonnet | 2 | `tools.fitcheck` |
| L-02 | Whiteboard stopgap: right math, usable size | S0 | Opus | 5 | `wb`, `ui`, `css-access`, `cocoa` |

**Gate before wave 5:** standard gate (section 5.2). Also: F-04: rollback to the previous tag rehearsed; `curl` shows compressed models and headers; **range-request check on Hostinger recorded (R11)**; F-19: tests cover upgrades, replayed batches, offline then online, two devices, sign-out wipe; L-02: 07 harness: 0 mismatches in 300 draws x 54 skill-grade pairs.

#### Wave 5 · S0, S2 · 8 agents · about 39 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| P-08 | Settings that follow the class and the child (server) | S2 | Opus | 5 | `srv-settings` |
| Q-06 | Home test for three student Chromebooks | S0 | Sonnet | 3 | `docs.testing.home` |
| Q-05 | On-screen performance readout: requirement and acceptance | S0 | Sonnet | 2 | `tools.qa.readout` |
| P-09 | Cloud saves and the sync client | S2 | Fable | 13 | `net`, `main`, `srv-sync` |
| F-05 | Move to the subdomain without losing today's kids | S0 | Opus | 4 | `web-moved`, `save`, `makeweb` |
| G-15 | Input that never fights the child | S0 | Opus | 4 | `games`, `sled`, `deliv`, `snowb`, `wb` |
| A-01 | World quick wins: door, daylight, night roads, plaza, tree, snowflakes | S0 | Opus | 5 | `engine`, `town`, `hub` |
| L-06 | Hide the level; bring the refresher sooner | S0 | Sonnet | 3 | `remed`, `questions`, `ui` |

**Gate before wave 6:** standard gate (section 5.2). Also: P-09: same batch sent ten times changes totals once; two children on one Chromebook never mix; F-05: old save appears at the new address in Chrome, Firefox and on one Chromebook; second visit imports nothing.

#### Wave 6 · S0, S2 · 8 agents · about 34 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| F-31·1 | Chromebook round 1: results sheet and the switch that sets first defaults from it | S0 | Opus | 1.5 | `budgets`, `docs.devices` |
| P-13 | The hidden question level inside the game | S2 | Opus | 4 | `questions`, `currency`, `games`, `remed`, `cocoa`, `sled`, `deliv` |
| P-12 | Teacher web app, first version | S2 | Opus + Fable | 10 | `teach-core` |
| Q-03 | save guard: two tabs, damaged saves, fixtures | S0 | Opus | 8 | `save`, `html`, `tools.qa.saves` |
| P-02·2 | server jobs joined to CI and the release workflow | S2 | Opus | 2 | `ci`, `deploy` |
| G-31 | Snowball: honest rules | S0 | Opus | 4 | `snowb` |
| F-10 | Fast walking map | S0 | Sonnet | 2 | `town` |
| G-37 | Fishing: playable and clear | S0 | Sonnet | 3 | `fish` |

**Gate before wave 7:** standard gate (section 5.2).

#### Wave 7 · S0, S1, S2 · 8 agents · about 45 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| P-10 | Answer logging from day one | S2 | Opus | 8 | `questions`, `sled`, `deliv`, `cocoa`, `fish`, `skate`, `bake`, `remed`, `srv-answers` |
| P-07 | Picture-password login and login cards | S2 | Opus | 5 | `srv-auth.roster`, `teach-print` |
| P-16 | Approving adults: teacher codes and the owner page | S2 | Opus | 8 | `srv-owner`, `teach-owner` |
| Q-04 | Friendly screens for "no 3D" and "browser too old" | S0 | Opus | 5 | `engine`, `main`, `html` |
| W-01 | Yard decorations bought at the Lodge really appear | S0 | Sonnet | 3 | `ui`, `save`, `ach` |
| Q-02 | Failure drills and full play-through of all nine games | S0 | Opus | 8 | `tools.qa.games`, `ci` |
| G-46 | Studio: keep the tune, drop the timer | S0 | Sonnet | 3 | `studio` |
| A-10 | Art direction book | S1 | Fable | 5 | `art.refs`, `art.palette` |

**Gate before wave 8:** standard gate (section 5.2).

*While this wave is built (it needs only what earlier waves merged):* **Owner test T1**: speed lap and home sheet on the three Chromebooks (F-09, Q-06). Decides the default quality tier, whether edge smoothing is on, the 30 fps lock, and that all three have WebGL 2 (needed before F-21).

#### Wave 8 · S0, S1, S2 · 8 agents · about 48 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| P-11 | Sign-in, class code and account screens in the game | S2 | Opus | 8 | `account_ui`, `ui`, `main`, `html`, `css-style` |
| Q-09 | Release checklist and rollback | S0 | Sonnet | 5 | `docs.testing.release`, `tools.qa.release` |
| G-28 | Sled: no more empty slope | S0 | Opus | 3 | `sled` |
| G-21 | results card: best, again | S0 | Opus | 3 | `games`, `save`, `bake`, `studio`, `deliv` |
| F-14 | First cut of town drawing work | S0 | Opus | 5 | `town`, `engine` |
| Q-10 | Device and browser matrix | S0 | Sonnet | 3 | `docs.testing.matrix` |
| L-08 | Solution steps on every math question | S1 | Opus + Fable | 13 | `sk-math`, `model`, `wb` |
| L-16 | Voice pipeline, voice choice, and clean licences | S1 | Opus | 8 | `voice.tools`, `assets.voices`, `notices` |

**Gate before wave 9:** standard gate (section 5.2).

#### Wave 9 · S0, S1, S2 · 8 agents · about 55 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| P-15 | Pilot safety gate and rehearsal | S2 | Opus | 8 | `srv-tests`, `srv-bin`, `runbook` |
| Q-22 | Classroom pilot checklist | S2 | Opus | 3 | `docs.testing.pilot` |
| W-03 | Brain Boost clock cannot be dodged | S0 | Sonnet | 3 | `main`, `save`, `town` |
| A-05 | Character quick fixes on today's kid | S0 | Opus | 7 | `kid`, `pets`, `ui`, `deliv`, `bake` |
| F-15 | Build step, stage one: same code, three bundles | S1 | Opus | 6 | `pkgjson`, `html`, `makeweb` |
| L-10 | The workspace, first version | S1 | Fable | 15 | `workspace`, `wb`, `css-workspace` |
| L-14 | Item bank format, checkers and automatic tests | S1 | Opus | 10 | `content.skills`, `bank.tools`, `tests.bank` |
| G-56 | Chromebook cost of the games | S1 | Opus | 3 | `cocoa`, `snowm` |

**Gate before wave 10:** standard gate (section 5.2). Also: P-15: every line of the go / no-go list has evidence; refusal test, restore and 60-student load test green; a separate agent reviews security; A-05: fit check: 0 failing cells in 360 hair x hat pairs; L-10: four sample problems solved by keyboard only and by touch only; work area at least 1,010 x 420 at 1366x600.

#### Wave 10 · S0, S1 · 8 agents · about 53 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| G-03 | Timer and squall faucets | S0 | Sonnet | 1 | `tests.eco.timer` |
| L-11 | The workspace in every game | S1 | Opus | 13 | `games`, `ui`, `ALLG` |
| W-02 | Goals unlock only for what they say | S0 | Sonnet | 4 | `ach`, `save` |
| F-13 | A "Fastest" setting that is really faster, and the 30 fps lock | S0 | Opus | 5 | `engine`, `town`, `css-town`, `css-style`, `css-access` |
| F-17 | dependency map and leaf files (utilities, currency, skills, questions) | S1 | Opus + Fable | 4 | `currency`, `sk-math`, `sk-ela`, `questions`, `util` |
| F-25 | Full test net: three browsers, picture compare, budgets | S1 | Opus | 6 | `tests.smoke`, `ci`, `budgets` |
| A-12 | Design system: tokens, components, gallery | S1 | Opus + Fable | 12 | `uikit` |
| L-15 | Workspace kit, first set of math tools | S1 | Opus | 8 | `workspace.kit` |

**Gate before wave 11:** standard gate (section 5.2).

*While this wave is built (it needs only what earlier waves merged):* **Owner test TP**: sign-in rehearsal on the three Chromebooks at home (P-15 script), then the classroom pilot (Q-22). Go / no-go sheet decides accounts or guest play that day.

#### Wave 11 · S0, S1 · 8 agents · about 37 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| A-04 | Interface quick wins: contrast, labels, dialogs | S0 | Sonnet | 4 | `css-style`, `css-town`, `css-access`, `css-curr`, `ui`, `access` |
| L-07 | Read-aloud repairs and removal of the on-device voice | S0 | Opus | 5 | `audio`, `tts`, `makeweb`, `sled`, `deliv`, `cocoa` |
| G-06 | Honest goals and counters | S0 | Sonnet | 1 | `ach`, `save` |
| F-17·2 | split `town.js` (pure move) | S1 | Opus + Fable | 4 | `town` |
| F-17·3 | split `kid.js`, pets, rides | S1 | Opus + Fable | 4 | `kid`, `pets`, `rides` |
| F-23 | Asset loader and asset factory | S1 | Opus | 8 | `eng-assets`, `bake` |
| Q-15 | Screenshot comparison: scenes, sizes and approval | S1 | Opus | 5 | `tests.baseline` |
| A-13 | Icon set, first 40 | S1 | Opus | 6 | `icons` |

**Gate before wave 12:** standard gate (section 5.2). Also: F-17·2: pure-move commit; smoke screenshots identical.

#### Wave 12 · S0, S1, S2 · 8 agents · about 32 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| G-48 | Audio bugs you can hear | S0 | Opus | 4 | `audio`, `studio`, `kid`, `town` |
| W-08 | Pet names from a list | S0 | Sonnet | 3 | `save`, `ui`, `petnames` |
| G-17 | "No answer" is not a wrong answer | S0 | Sonnet | 2 | `sled`, `deliv`, `questions` |
| G-39 | Cocoa: small fixes, faster queue | S0 | Sonnet | 3 | `cocoa` |
| A-07 | Art toolkit | S1 | Opus | 8 | `art.kit` |
| F-16 | Works through Wi-Fi drops, installs like an app | S1 | Opus | 5 | `sw` |
| Q-20 | large print and zoom checks: card and workspace | S1 | Opus | 3 | `tools.qa.layout` |
| M-02 | School-network probe and the small server | S2 | Sonnet | 4 | `rt.setup`, `netcheck` |

**Gate before wave 13:** standard gate (section 5.2).

#### Wave 13 · S0, S1, S2 · 8 agents · about 48 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| G-49 | Cheap balance pass on today's engine | S0 | Sonnet | 2 | `audio` |
| W-07 | Fewer taps at doors, and one name for the lodge | S0 | Sonnet | 5 | `town`, `lodge`, `ui`, `hub`, `games`, `main`, `html` |
| G-35 | Delivery: fix the promises | S0 | Sonnet | 2 | `deliv` |
| A-08 | The model contract: swap any model without touching code | S1 | Fable | 8 | `art.contract` |
| Q-18 | words for today's question pictures | S1 | Opus | 8 | `visuals`, `questions`, `itemformat` |
| P-17 | Full control per student, set-all, bulk edit and undo | S2 | Opus | 10 | `teach-students`, `srv-settings` |
| P-25 | Report numbers and mastery | S2 | Fable | 8 | `srv-reports`, `srv-cron` |
| P-22 | Claiming an old player: look, founder badge and hat | S2 | Opus | 5 | `account_ui`, `srv-import` |

**Gate before wave 14:** standard gate (section 5.2). Also: A-08: swap test passes in CI.

#### Wave 14 · S0, S1, S2 · 8 agents · about 55 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| Q-07 | Keyboard first aid: results, hidden card, pins, Space, Escape | S0 | Opus | 5 | `ui`, `questions`, `town`, `lodge`, `main` |
| A-14 | Characters 1: design sheets and proportions per grade | S1 | Fable | 12 | `art.kid` |
| G-50 | new sound engine, buses and events | S1 | Opus + Fable | 9 | `audio` |
| A-09 | Picture tests for the new art and every screen | S1 | Opus | 8 | `art.check`, `tests.screens` |
| P-26 | Report look, filters, print and export | S2 | Fable | 8 | `teach-charts`, `teach-filters` |
| F-27 | Problem reports the owner can see | S2 | Opus | 3 | `diag`, `perf` |
| P-19 | Class life: co-teachers, moving, archiving, badges | S2 | Opus | 5 | `srv-classes`, `teach-setup` |
| P-23 | Test-play and demo class | S2 | Opus | 5 | `teach-testplay`, `account_ui` |

**Gate before wave 15:** standard gate (section 5.2). Also: A-14: review loop: every score 4 or more from a Fable reviewer who did not build it.

#### Wave 15 · S0, S1, S2 · 8 agents · about 67 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| G-16 | Teacher settings and accommodations reach every game | S0 | Sonnet | 3 | `games`, `cocoa`, `snowm`, `bake`, `studio`, `ui` |
| A-15 | Characters 2: body, hands and clean bending | S1 | Fable | 16 | `art.kid.body`, `art.rig` |
| A-16 | Characters 3: face and expressions | S1 | Fable | 14 | `art.kid.head`, `avatar.face` |
| M-01 | Live-play module and the test street with pretend classmates | S1 | Opus | 8 | `live`, `proto`, `town`, `main` |
| L-13 | Speech queue and one speech call | S1 | Opus | 5 | `speech`, `audio`, `tts` |
| L-17 | Settings from the teacher, resolved per child | S2 | Opus | 5 | `questions`, `learn_config`, `export_catalog` |
| P-27 | Activity report and mastery map | S2 | Opus | 8 | `teach-reports` |
| P-28 | Student profile | S2 | Opus | 8 | `teach-student` |

**Gate before wave 16:** standard gate (section 5.2).

#### Wave 16 · S0, S1, S2 · 8 agents · about 47 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| G-04 | The right money everywhere, and price fixes | S0 | Sonnet | 3 | `ALLG`, `currency`, `town`, `ui` |
| Q-08 | Fairness first aid: blind-mode questions, long answers, Calm | S0 | Opus | 5 | `questions`, `engine`, `css-curr`, `css-access` |
| W-09 | Brain Boost becomes an invitation | S1 | Opus | 10 | `main`, `loop`, `html`, `css-style` |
| P-18 | Skills and standards picker | S2 | Opus | 10 | `teach-skills`, `srv-settings.skills` |
| G-55 | per-student and class sound settings | S2 | Opus | 3 | `audio.settings`, `access` |
| P-30 | Owner health, usage and class support | S2 | Opus | 8 | `teach-owner`, `srv-owner` |
| Q-03·2 | save guard: sync fixtures | S2 | Opus | 3 | `tools.qa.saves` |
| Q-23 | Offline, weak Wi-Fi and tab reloads | S2 | Opus | 5 | `tools.qa.offline` |

**Gate before wave 17:** standard gate (section 5.2).

#### Wave 17 · S0, S2 · 8 agents · about 40 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| F-11 | Shorter freezes between scenes, and a real loading screen | S0 | Opus | 7 | `engine`, `town`, `main`, `ALLG`, `html` |
| G-14 | pacing check with bots | S0 | Sonnet | 3 | `tools.bots` |
| A-03 | Town bar on tablets, and an automatic "nothing cut off" check | S0 | Opus | 3 | `css-town`, `css-style`, `ui` |
| P-24 | Retire the PIN and the in-game teacher screen | S2 | Sonnet | 3 | `teach-core.checklist`, `srv-settings` |
| P-29 | Privacy tools and district pack | S2 | Opus | 10 | `srv-privacy`, `teach-owner.requests`, `legal` |
| Q-24 | Sign-in, class code, picture password and dashboards for everyone | S2 | Opus | 8 | `tools.qa.web` |
| Q-37 | Accessibility page now, formal report only if wanted | S2 | Sonnet | 3 | `help.page`, `docs.accessibility` |
| Q-38 | Voice answers: kept, explained, and easy to turn off | S2 | Opus | 3 | `tools.qa.voice` |

**Gate before wave 18:** standard gate (section 5.2). Also: G-14: bot income within 15% of the round table; order strong > average > weak > guesser.

#### Wave 18 · S0, S3, S4 · 8 agents · about 70 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| A-02 | Game picture quick wins | S0 | Opus | 3 | `skate`, `bake`, `fish`, `sled`, `town` |
| P-01 | Fix today's alert and export bugs | S0 | Sonnet | 3 | `remed`, `save`, `ui` |
| G-50·2 | sound samples | S3 | Opus + Fable | 5 | `audio.samples` |
| G-21·2 | results card: medals | S3 | Opus | 1 | `games` |
| A-43 | Full icon set, goodbye to emoji | S3 | Opus | 10 | `icons`, `uikit.sweep` |
| L-18 | The math bank: 40 existing skills, four levels, about 300 each | S4 | Opus + Fable | 32 | `sk-gen`, `bank.math`, `visuals` |
| L-22 | Double AI review line | S4 | Opus + Fable | 8 | `bank.review` |
| P-33 | Skill detail and small groups | S4 | Opus | 8 | `teach-reports.skill`, `teach-groups`, `srv-reports.groups` |

**Gate before wave 19:** standard gate (section 5.2). Also: L-22: both reviewers catch at least 19 of 20 planted defects.

#### Wave 19 · S0, S3, S4 · 8 agents · about 124 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| W-06 | Small bugs and unkind messages in town | S0 | Sonnet | 6 | `town`, `lodge`, `ui`, `main`, `html` |
| G-51 | Music that plays along | S3 | Opus + Fable | 14 | `audio.music` |
| L-20 | Data and graph questions | S4 | Opus | 16 | `visuals`, `sk-gen.data`, `bank.data` |
| L-23 | ELA bank: 120 items per skill | S4 | Opus | 32 | `content.items`, `sk-ela` |
| F-32 | Voice pack delivery and storage on the device | S4 | Opus | 6 | `sw`, `audio.clips`, `bake.voice`, `deploy` |
| L-24 | Reading passages | S4 | Opus | 24 | `content.passages`, `questions` |
| L-19 | Word problems, one and two steps | S4 | Opus | 16 | `sk-gen.word`, `bank.word` |
| L-33 | Workspace kit, second set, and a better pen | S4 | Opus | 10 | `workspace.pen`, `workspace.kit` |

**Gate before wave 20:** standard gate (section 5.2).

#### Wave 20 · S1, S2, S4 · 8 agents · about 56 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| F-17·4 | split `ui.js` | S1 | Opus + Fable | 4 | `ui` |
| W-13 | One arrow, a readable map, fewer buttons | S1 | Opus | 9 | `town`, `css-town`, `html` |
| W-11 | Wrap-up: a clean ending | S1 | Opus | 12 | `loop.wrapup`, `main`, `games`, `ALLG` |
| G-14·2 | pacing check against two weeks of pilot data | S2 | Sonnet | 2 | `tools.bots` |
| P-31 | "Who needs me today" and the bell | S4 | Fable | 8 | `teach-today`, `srv-reports.triage` |
| L-27 | Recorded voice: delivery to the Chromebook | S4 | Opus | 8 | `speech`, `clip_store`, `voice.hosting` |
| Q-18·2 | picture words carried through the bank | S4 | Opus | 5 | `itemformat`, `tools.qa.alt` |
| P-34 | Standards, growth and comparing classes | S4 | Opus | 8 | `teach-reports.standards` |

**Gate before wave 21:** standard gate (section 5.2). Also: F-17·4: pure-move commit; smoke screenshots identical.

#### Wave 21 · S1, S4 · 4 agents · about 16 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| F-17·5 | split lodge, hub, main, games shell; event bus; import rules | S1 | Opus + Fable | 4 | `lodge`, `hub`, `main`, `games` |
| G-07 | Rewards and catalogue as data | S1 | Opus | 5 | `catalog`, `save`, `ui`, `town`, `kid`, `rides`, `pets` |
| P-35 | One-page family summary | S4 | Sonnet | 4 | `teach-print` |
| Q-32 | Question bank: fits, speaks, hides the level | S4 | Opus | 3 | `tools.qa.questions` |

**Gate before wave 22:** standard gate (section 5.2).

#### Wave 22 · S1, S2, S3 · 6 agents · about 62 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| F-21 | shared material and engine upgrade on a branch | S1 | Opus + Fable | 10 | `engine`, `eng-mat` |
| F-18 | Game contract, game list and loading games on demand | S1 | Opus | 9 | `games`, `ALLG` |
| Q-11 | Dialog and screen manager | S1 | Opus | 10 | `ui.dialog`, `ui`, `html` |
| W-10 | The Today card, daily bonus and weekly bonus | S1 | Opus | 14 | `loop.today`, `town`, `save` |
| G-09 | Server wallet rules | S2 | Opus | 3 | `srv-rewards`, `currency` |
| W-26 | The sticker album | S3 | Opus | 16 | `ach`, `album` |

**Gate before wave 23:** standard gate (section 5.2).

#### Wave 23 · S1, S2 · 5 agents · about 49 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| F-21·2 | port every custom shader (games, town, lodge, kid) | S1 | Opus + Fable | 10 | `engine`, `ALLG`, `town`, `lodge`, `kid` |
| Q-12 | One shared action layer: design and core | S1 | Fable | 13 | `input`, `games` |
| Q-14 | Automated accessibility checks and the mode-by-screen matrix | S1 | Opus | 10 | `tools.qa.a11y` |
| W-15 | The teacher steers the session | S2 | Opus | 10 | `loop`, `settings.reader` |
| W-16 | First visit with an account | S2 | Opus | 6 | `ui`, `main` |

**Gate before wave 24:** standard gate (section 5.2). Also: F-21·2: all screens inside the agreed difference limit; at most 12 shader programs in a session.

#### Wave 24 · S1, S2, S3 · 8 agents · about 50 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| F-22 | Town at 90 draws | S1 | Opus | 8 | `town`, `engine` |
| A-17 | Putting the new kid in the game, and the Chromebook gate | S1 | Opus + Fable | 12 | `avatar`, `kid` |
| A-11 | The look itself: material values and light presets | S1 | Fable | 8 | `eng-mat` |
| G-18 | Choice list: keyboard, switch and voice in every world | S1 | Opus | 7 | `games`, `access`, `ALLG` |
| F-31·2 | Chromebook round 2 after the engine upgrade | S1 | Opus | 1.5 | `budgets`, `docs.devices` |
| Q-21 | touch, palm and stylus helper | S1 | Opus | 5 | `input`, `css-base`, `tools.qa.pointer` |
| F-26 | Teacher PIN out of the game code | S2 | Opus | 3 | `ui`, `main`, `save` |
| W-28 | The mailbox | S3 | Sonnet | 6 | `loop.mailbox`, `home.mailbox` |

**Gate before wave 25:** standard gate (section 5.2). Also: A-17: look change under 8 ms at 4x slowdown; nine games run with the new kid behind the preview switch.

#### Wave 25 · S1, S3 · 8 agents · about 77 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| F-20 | One clock and one pause | S1 | Opus | 3 | `engine`, `games`, `snowb`, `ui` |
| W-12 | The first five minutes | S1 | Opus | 14 | `loop.firstrun`, `town`, `cocoa` |
| Q-16 | Switch scanning everywhere | S1 | Opus | 8 | `access`, `input` |
| G-38 | fishing: gentle reel and Fish Book | S3 | Opus | 8 | `fish`, `lodge.aquarium` |
| G-47 | studio: real little music maker | S3 | Opus | 9 | `studio`, `audio.jingle` |
| G-33 | Skating: a rink you skate | S3 | Opus + Fable | 12 | `skate` |
| A-34 | Town landmarks, plaza and props | S3 | Opus + Fable | 14 | `art.props`, `art.entrances` |
| G-42·2 | snowman: full parts set | S3 | Opus | 9 | `snowm` |

**Gate before wave 26:** standard gate (section 5.2).

*While this wave is built (it needs only what earlier waves merged):* **Owner test T3**: the new kid on the three Chromebooks (A-17). Decides whether the new characters ship; wardrobe production (A-20 onward) starts only on a steady 30 fps in town.

*While this wave is built (it needs only what earlier waves merged):* **Owner test T2**: lap again after the engine upgrade. The upgrade ships only if no scene is slower on any of the three.

#### Wave 26 · S1, S2, S3 · 8 agents · about 77 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| L-09 | The answer record | S1 | Opus | 8 | `questions`, `answer_log`, `save`, `ALLG` |
| W-14 | Camera and touch controls anyone can use | S1 | Opus | 7 | `town`, `access` |
| F-24 | Adaptive quality system | S1 | Opus | 8 | `eng-quality`, `engine` |
| Q-17 | Every timer obeys Untimed, pauses and slow devices | S1 | Opus | 4 | `tools.qa.timers` |
| A-19 | Title, sign-in and first-look design | S2 | Opus | 8 | `ui.title`, `css-style`, `html` |
| A-27 | Animation system | S3 | Fable | 16 | `avatar.anim` |
| A-20 | Characters 4: slots and the fit system | S3 | Fable | 8 | `art.fit`, `avatar.fit`, `catalog` |
| W-20 | The Lodge shop and the closet | S3 | Opus | 18 | `ui.shop`, `ui.closet`, `lodge` |

**Gate before wave 27:** standard gate (section 5.2).

#### Wave 27 · S1, S3 · 8 agents · about 118 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| L-12 | One retry, hints, and feedback that fits the mistake | S1 | Opus | 10 | `questions`, `feedback`, `games`, `sk-math`, `sk-ela` |
| Q-13 | Town and Lodge on the action layer, and the "finish it without a mo... | S1 | Opus | 8 | `town`, `lodge`, `tools.qa.inputs` |
| F-29 | One-draw kids: engine side | S3 | Opus + Fable | 20 | `avatar`, `engine`, `tags.draw` |
| A-28 | Characters 11: the animation set | S3 | Fable | 20 | `art.clips` |
| A-21 | Characters 5: hair | S3 | Fable | 20 | `art.hair` |
| A-23 | Characters 7: coats, trousers, boots, mittens, scarves | S3 | Opus + Fable | 14 | `art.clothes` |
| M-08 | Split the snowball game into rules, picture and controls | S3 | Opus | 20 | `snowb` |
| G-40 | Shared game-feel kit | S3 | Fable | 6 | `feel` |

**Gate before wave 28:** standard gate (section 5.2). Also: F-29: 10 extra kids add at most 40 draw calls and 4 ms at 4x slowdown.

#### Wave 28 · S1, S2, S3 · 8 agents · about 70 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| Q-19 | Screen reader announcements | S1 | Opus | 5 | `access`, `ui`, `questions` |
| G-19 | Second try inside the worlds | S1 | Opus | 5 | `games`, `skate`, `fish`, `sled`, `deliv`, `cocoa`, `bake` |
| A-18 | Founder hat and badge, first version | S2 | Opus | 4 | `kid`, `town.fx`, `icons.founder` |
| W-25 | Townsfolk and visitors | S3 | Opus | 12 | `town.folk`, `voice.lines` |
| A-22 | Characters 6: hats and head items | S3 | Opus + Fable | 8 | `art.hats` |
| A-29 | Characters 12: wheelchair, its animations, a version of every ride | S3 | Fable | 18 | `art.mobility`, `art.clips.chair` |
| G-32 | Snowball: a stage worth fighting on | S3 | Opus | 10 | `snowb` |
| A-31 | Rides and trails | S3 | Opus + Fable | 8 | `art.rides`, `avatar.rides` |

**Gate before wave 29:** standard gate (section 5.2).

#### Wave 29 · S1, S2, S3 · 8 agents · about 70 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| G-08 | Today, weekly, learning bonuses and taper (on the device) | S1 | Opus | 2 | `games`, `save`, `ui.hud` |
| W-17 | Founding Snow Friends | S2 | Opus | 6 | `ach`, `kid.wearables`, `town.fx` |
| M-04 | Classmates in town: smooth movement and safe behaviour | S3 | Opus | 20 | `town.remotes`, `live`, `kid.remote` |
| A-42 | Townsfolk, guide, Santa and the teacher | S3 | Opus + Fable | 10 | `art.npc` |
| G-24 | Adapted play for every body | S3 | Opus + Fable | 8 | `ALLG` |
| A-26 | Characters 10: inclusivity set, always free | S3 | Fable | 10 | `art.devices`, `art.coverings`, `catalog` |
| A-24 | Characters 8: backpacks, glasses and face items | S3 | Opus + Fable | 6 | `art.packs`, `art.face` |
| A-25 | Characters 9: animal and snowman suits | S3 | Opus + Fable | 8 | `art.suits` |

**Gate before wave 30:** standard gate (section 5.2).

#### Wave 30 · S1, S2, S3 · 8 agents · about 61 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| G-20 | no repeated questions | S1 | Opus | 2 | `games`, `questions`, `deliv`, `skate` |
| P-20 | Server-held coins and shop | S2 | Fable | 10 | `srv-wallet`, `save`, `ui.shopcalls`, `town.shopcalls` |
| M-06 | Readable name tags | S3 | Opus | 5 | `tags`, `town.tags` |
| G-26 | keep what you make: save and show at home | S3 | Opus | 9 | `creations`, `snowm`, `bake`, `studio`, `lodge.album`, `srv-sync` |
| G-41 | cocoa: regular customers | S3 | Opus | 5 | `cocoa` |
| G-29 | Sled: feel, skill and tracks | S3 | Opus | 12 | `sled` |
| G-55·2 | sound popover and captions | S3 | Opus | 4 | `ui.soundpop`, `access`, `audio.captions` |
| A-32 | Twelve pets | S3 | Opus + Fable | 14 | `art.pets`, `avatar.pets` |

**Gate before wave 31:** standard gate (section 5.2). Also: P-20: shadow differences under 1% before the switch; edited coins change nothing after a sync.

#### Wave 31 · S2, S3 · 8 agents · about 69 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| P-21 | Coin gifts from the teacher | S2 | Opus | 5 | `srv-wallet.gifts`, `teach-gifts` |
| G-08·2 | bonuses worked out by the server | S2 | Opus | 1 | `srv-wallet.bonus` |
| M-03 | Ten house lots built from data | S3 | Opus | 24 | `town` |
| G-23 | Wordless how-to | S3 | Opus | 6 | `games`, `ALLG` |
| F-30 | Smooth outfit changes and closet pictures | S3 | Opus | 6 | `avatar.thumbs`, `kid`, `ui.closet` |
| A-46 | Question, whiteboard and lesson design | S3 | Opus + Fable | 9 | `ui.question`, `workspace.css`, `visuals.art` |
| A-45 | Town screen, map, emote wheel, pop-ups and transitions | S3 | Opus | 10 | `ui.hud`, `ui.map`, `ui.popovers` |
| A-36 | Effects and the aurora night | S3 | Opus + Fable | 8 | `eng-fx`, `backdrop.sky` |

**Gate before wave 32:** standard gate (section 5.2).

#### Wave 32 · S2, S3 · 8 agents · about 84 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| G-10 | Teacher coin gifts: limits and the child's moment | S2 | Sonnet | 2 | `ui.giftmoment` |
| M-07 | Ten decorated houses at the cost of one | S3 | Opus | 20 | `town.porch` |
| W-24 | Ramps and access everywhere | S3 | Opus | 6 | `layout.rules`, `tests.access` |
| W-18 | Decorate with the house on screen | S3 | Opus + Fable | 20 | `home.decorate`, `ui.porch`, `town.yard` |
| G-25 | proud endings | S3 | Opus | 6 | `games`, `ALLG`, `town.endings`, `lodge.shelf` |
| W-37 | Build the town so seasons can change | S3 | Fable | 4 | `town.seasonformat` |
| M-05 | One-draw classmates: near, mid and billboard levels | S3 | Fable | 12 | `avatar.remote`, `town.remotes` |
| A-44 | Creator, closet and Lodge shop design | S3 | Opus + Fable | 14 | `ui.closet`, `ui.shop`, `ui.create`, `art.thumbs` |

**Gate before wave 33:** standard gate (section 5.2).

#### Wave 33 · S3 · 8 agents · about 83 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| W-21 | The house ladder: coin steps | S3 | Opus | 14 | `home.ladder`, `catalog` |
| G-36 | delivery: a real mail route | S3 | Opus | 7 | `deliv` |
| G-45 | bakery: oven, animation, new flow | S3 | Opus | 8 | `bake` |
| W-19 | A yard worth looking at, with things the child made | S3 | Opus | 12 | `home.yard`, `ui.results.hook` |
| W-23 | Rides worth owning, for everyone | S3 | Opus | 14 | `rides`, `town.ramps` |
| A-48 | Album, Today card, wrap-up, Brain Boost and Decorate design | S3 | Opus | 12 | `ui.loopscreens`, `art.stickers` |
| A-39 | The Lodge, inside and out | S3 | Opus | 8 | `art.lodge`, `lodge` |
| A-35 | Camera, see-through objects and shadows | S3 | Opus | 8 | `town.camera`, `engine.shadow` |

**Gate before wave 34:** standard gate (section 5.2).

#### Wave 34 · S3 · 8 agents · about 63 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| G-13 | new things to spend on: first set, with the ladder | S3 | Opus | 5 | `catalog`, `stands` |
| A-37 | Homes, yards and the ten-lot street | S3 | Opus + Fable | 18 | `art.homes`, `art.street`, `art.porch` |
| G-22 | Reasons for the tenth play | S3 | Opus | 8 | `games`, `ALLG` |
| A-30 | Characters 13: whole-cast sign-off and swap drill | S3 | Fable | 12 | `art.signoff`, `kid` |
| A-47 | Results, rewards and coins | S3 | Opus | 8 | `ui.results` |
| A-50 | Remaining small screens | S3 | Sonnet | 5 | `ui.dialogs`, `access` |
| G-54 | porch jingle on your own porch (R8) | S3 | Opus | 3 | `audio.jingle`, `town.porchaudio` |
| G-53 | A town that breathes | S3 | Opus | 4 | `town.audio` |

**Gate before wave 35:** standard gate (section 5.2). Also: A-30: swap drill change list holds only art files and the manifest; no item under 4 of 5.

#### Wave 35 · S3 · 8 agents · about 68 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| G-52 | Sounds for every game | S3 | Opus | 12 | `audio.sfx`, `ALLG` |
| A-38 | House ladder art | S3 | Opus + Fable | 14 | `art.ladder`, `ui.houseladder` |
| A-49 | new things to buy: first set of models | S3 | Opus + Fable | 12 | `art.newitems`, `catalog` |
| W-22 | Pets that do something | S3 | Opus | 14 | `pets`, `lodge.parlor`, `home.pethouse` |
| W-27 | Little finds around town | S3 | Sonnet | 6 | `town.secrets` |
| W-29 | Emotes that connect | S3 | Opus | 5 | `emotes`, `town.emotes` |
| Q-20·2 | large print and zoom checks: redesigned screens | S3 | Opus | 2 | `tools.qa.layout` |
| Q-21·2 | gamepad | S3 | Opus | 3 | `input.gamepad` |

**Gate before wave 36:** standard gate (section 5.2).

#### Wave 36 · S3, S4 · 8 agents · about 42 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| F-28 | bake pipeline; town and lodge from current scenery | S3 | Opus | 8 | `bake`, `town`, `lodge` |
| G-12 | "Saving for..." and shop tiers | S3 | Opus | 2 | `catalog`, `tests.eco.pin` |
| Q-25 | Calm and reduced motion, complete | S3 | Opus | 8 | `access`, `camera.motion`, `fx.motion`, `ui.hud.pause` |
| Q-27 | Comfort panel children can reach | S3 | Opus | 5 | `ui.comfort`, `settings.comfort` |
| Q-28 | Captions for every sound that matters | S3 | Sonnet | 2 | `tools.qa.captions` |
| Q-29 | Playable without reading | S3 | Sonnet | 2 | `tools.qa.copy` |
| Q-30 | A wheelchair-using student takes part in everything: the proof | S3 | Opus | 5 | `tools.qa.wheelchair` |
| L-29 | Learner model: the right question next | S4 | Fable | 10 | `learner` |

**Gate before wave 37:** standard gate (section 5.2).

#### Wave 37 · S3, S4 · 8 agents · about 78 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| A-41 | Game scenes 2: snowball, snowman, bakery, studio, cocoa | S3 | Opus + Fable | 15 | `art.games.b`, `snowb.scene`, `snowm.scene`, `bake.scene`, `studio.scene`, `cocoa.scene` |
| A-33 | Winter nature: trees, ground, roads, creek, mountains, sky | S3 | Opus + Fable | 14 | `art.nature`, `town.ground`, `backdrop` |
| Q-26 | High contrast, dyslexia and colour-blind modes worth turning on | S3 | Opus | 5 | `access`, `tools.qa.colour` |
| L-25 | New answer types, first set | S4 | Opus | 13 | `answers`, `questions`, `workspace` |
| W-32 | The town tree grows with your answers | S4 | Sonnet | 5 | `town.tree` |
| G-34 | Skating: trace what you know | S4 | Opus | 5 | `skate` |
| W-31 | events engine and two events | S4 | Opus | 12 | `events` |
| W-30 | Skill badges, and the ladder's badge steps | S4 | Opus | 9 | `album`, `home.ladder`, `srv-badge` |

**Gate before wave 38:** standard gate (section 5.2).

#### Wave 38 · S3, S4 · 8 agents · about 67 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| A-40 | Game scenes 1: skating, fishing, sled, delivery | S3 | Opus + Fable | 16 | `art.games.a`, `sled.scene`, `skate.scene`, `deliv.scene`, `fish.scene` |
| L-26 | New answer types, second set | S4 | Opus | 13 | `answers` |
| G-41·2 | cocoa: orders from the fixed bank | S4 | Opus | 9 | `cocoa` |
| L-30 | Hidden placement and level suggestions | S4 | Opus | 5 | `learner` |
| G-27 | Creative games by ear | S4 | Opus | 6 | `games`, `studio`, `snowm`, `bake` |
| L-32 | Saved work for teachers | S4 | Opus | 5 | `workspace.store` |
| L-35 | Watching the questions themselves | S4 | Sonnet | 3 | `srv-itemsjob`, `questions` |
| L-34 | Reading and writing workspace | S4 | Opus | 10 | `workspace.ela` |

**Gate before wave 39:** standard gate (section 5.2).

#### Wave 39 · S3, S4 · 8 agents · about 78 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| A-51 | Whole-game polish pass and clean-out | S3 | Fable | 14 | `art.polish` |
| F-28·2 | re-bake with the final art, far versions, game scenes | S3 | Opus | 6 | `bake`, `town.baked`, `lodge.baked` |
| L-21 | Sixteen new math skills for missing standards | S4 | Opus | 32 | `sk-gen`, `bank.math`, `lessons` |
| G-43 | Snowman: building with math and words | S4 | Opus | 8 | `snowm` |
| P-32 | Level suggestions | S4 | Opus | 5 | `srv-reports.suggest`, `teach-today`, `teach-skills` |
| G-20·2 | pace that fits; wider pool; new answer types in the snowball break | S4 | Opus | 3 | `games`, `questions`, `snowb` |
| G-30 | Sled: learning on the slope | S4 | Opus | 6 | `sled` |
| G-36·2 | delivery: mail puzzles | S4 | Opus | 4 | `deliv` |

**Gate before wave 40:** standard gate (section 5.2). Also: A-51: nothing under 4 of 5; all picture tests and budgets pass.

#### Wave 40 · S3, S4 · 8 agents · about 58 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| F-31 | Chromebook rounds 3-4: final tiers and budgets | S3 | Opus | 3 | `eng-quality`, `budgets` |
| L-31 | Refresher lessons rebuilt | S4 | Opus | 16 | `remed`, `content.lessons`, `lessons` |
| G-45·2 | bakery: recipes from the bank | S4 | Opus | 8 | `bake` |
| Q-33 | Real listening play, first set | S4 | Opus | 13 | `games.audiomode`, `sled`, `fish`, `cocoa`, `lodge` |
| G-47·2 | studio: music questions | S4 | Opus | 4 | `studio` |
| P-36 | Play and learning report | S4 | Opus | 4 | `teach-reports.play` |
| P-37 | Server side of the learner model | S4 | Fable | 5 | `srv-learner`, `teach-charts` |
| P-38 | Saved workspace work | S4 | Opus | 5 | `srv-work`, `teach-student` |

**Gate before wave 41:** standard gate (section 5.2).

#### Wave 41 · S4, S5 · 8 agents · about 37 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| A-41·2 | S4 touch-up: bakery layout, snowman build cards | S4 | Opus + Fable | 3 | `bake.scene`, `snowm.scene` |
| A-46·2 | S4 styling: new answer types and lessons | S4 | Opus + Fable | 3 | `ui.question`, `answers.css` |
| L-28 | The full voice render | S4 | Sonnet | 5 | `voice.host`, `voice.index` |
| G-38·2 | fishing: measuring the catch | S4 | Opus | 3 | `fish` |
| P-39 | Question flags | S4 | Opus | 5 | `teach-owner.flags`, `srv-flags` |
| P-40 | Dashboard on tablet and phone | S4 | Opus | 5 | `teach-core`, `teach-today`, `teach-students` |
| Q-31 | New answer types: tap to pick, tap to place | S4 | Opus | 5 | `tools.qa.answers` |
| P-41 | Neighborhood data: lots, claiming, moving | S5 | Opus | 8 | `srv-nbhd` |

**Gate before wave 42:** standard gate (section 5.2). Also: L-28: recognition check passes on at least 99% of clips; total size reported.

*While this wave is built (it needs only what earlier waves merged):* **Owner test T4**: full new look on the three Chromebooks, 20-minute heat run, colour on dim panels, touch. S3 does not go live to all unless the weakest device holds 30 fps in town and every game.

#### Wave 42 · S5, S6 · 7 agents · about 54 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| P-43 | Link between the website and the realtime server | S5 | Fable | 8 | `srv-realtime` |
| M-09 | Neighbors' houses from the database (ghost street) | S5 | Opus | 14 | `live.houses`, `town.lots` |
| P-42 | Neighborhoods page for the teacher | S5 | Opus | 11 | `teach-nbhd` |
| A-53 | Light versions for crowds | S5 | Opus | 8 | `art.lod` |
| G-13·2 | new things to spend on: later sets | S5 | Opus | 3 | `catalog` |
| L-36 | Question service for shared activities | S6 | Opus | 5 | `questions` |
| P-47 | Gifts between students, and sharing the founder hat | S6 | Opus | 5 | `srv-gifts`, `teach-setup` |

**Gate before wave 43:** standard gate (section 5.2).

#### Wave 43 · S5 · 8 agents · about 76 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| M-12 | The live relay server | S5 | Opus + Fable | 28 | `rt.core`, `proto`, `rt.deploy` |
| P-45 | Shared-street services: Santa, stickers, tree | S5 | Opus | 5 | `srv-street` |
| P-44 | Live class controls | S5 | Opus | 8 | `teach-today`, `srv-live`, `game.pauseoverlay` |
| M-11 | A neighbor's jingle on a neighbor's porch | S5 | Sonnet | 6 | `town.porchaudio`, `audio.jingle` |
| M-10 | Choosing a lot, moving house and the street picker | S5 | Opus | 16 | `ui.picker`, `ui.doorcard`, `town.sleighstop` |
| A-49·2 | new things to buy: seasonal sets and the rest | S5 | Opus + Fable | 8 | `art.newitems`, `catalog` |
| G-25·2 | results that reach town (medals on houses) | S5 | Opus | 2 | `town.medals` |
| G-26·2 | creations visible to neighbors; teacher hide | S5 | Opus | 3 | `creations`, `town.creations` |

**Gate before wave 44:** standard gate (section 5.2). Also: M-12: forged, expired and replayed tickets refused; no-text unit test passes; Fable review of protocol and tickets.

#### Wave 44 · S5, S6 · 5 agents · about 48 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| M-13 | Seeing classmates live | S5 | Opus | 16 | `live`, `main`, `town.remotes` |
| P-48 | Class events from the dashboard | S5 | Opus | 5 | `teach-events`, `srv-live` |
| M-15 | Load test with pretend children | S5 | Sonnet | 10 | `rt.tools` |
| G-54·2 | porch jingles with neighbors: checks and class mute | S5 | Opus | 1 | `audio.jingle` |
| W-31·2 | four later events | S6 | Opus | 16 | `events` |

**Gate before wave 45:** standard gate (section 5.2). Also: M-13: two browsers agree on position within 0.5 m.

#### Wave 45 · S5 · 5 agents · about 59 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| M-16 | Staying connected, and failing quietly | S5 | Opus | 18 | `live`, `rt.poll`, `ui.hud.chip` |
| M-19 | Doorbell and house stickers | S5 | Opus | 10 | `ui.mailbox`, `ui.stickerbook` |
| M-20 | The teacher in the world and live class controls | S5 | Opus | 18 | `rt.events`, `town.teacher` |
| F-33 | Multiplayer speed gate | S5 | Opus | 5 | `town.remotes`, `perf`, `budgets` |
| M-14 | Where is everyone? Activity bubbles and friends on the map | S5 | Opus | 8 | `town.bubbles`, `ui.map`, `loop.boostcard` |

**Gate before wave 46:** standard gate (section 5.2).

#### Wave 46 · S5, S6 · 7 agents · about 82 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| M-23 | One Santa and one snow squall for the whole street | S5 | Opus | 14 | `rt.events`, `town.santa` |
| M-18 | Emotes, waves, high fives and follow | S5 | Opus | 14 | `town.emotes`, `ui.wheel`, `live.emotes` |
| M-25 | Three-Chromebook test and classroom pilot | S5 | Sonnet | 8 | `docs.mp`, `srv-settings.defaults` |
| W-33 | The loop with neighbours | S5 | Opus | 10 | `loop`, `home`, `live.msgs` |
| M-22 | Classmates' rides, pets and trails | S5 | Opus | 10 | `art.lod.use`, `town.remotes` |
| M-26 | Match framework and the snowball lobby | S6 | Opus | 18 | `rt.match`, `live.session`, `town.arena` |
| M-35 | Snowball Meadow | S6 | Opus | 8 | `town.meadow`, `rt.room` |

**Gate before wave 47:** standard gate (section 5.2).

#### Wave 47 · S5, S6 · 7 agents · about 84 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| M-24 | Class events a teacher can start | S5 | Opus | 10 | `rt.events`, `town.scenery` |
| M-17 | Live visiting between streets | S5 | Opus | 8 | `ui.picker`, `live` |
| M-21 | Kindness and safety checks | S5 | Opus | 8 | `tests.mp`, `settings.social`, `ui.hud.raisehand` |
| M-27 | The fight itself for 2, 3 and 4 children | S6 | Fable | 28 | `snowb`, `rt.match` |
| P-46 | Snowball match results and pay | S6 | Opus | 4 | `srv-matches` |
| M-29 | Waiting mini-game: a silly snowflake catcher | S6 | Opus | 10 | `waitgame` |
| M-38 | Jam Session | S6 | Opus | 16 | `town.bandstand`, `audio.jam` |

**Gate before wave 48:** standard gate (section 5.2). Also: M-27: no child hit while ducking at 250 ms delay; phase changes agree within 100 ms on four browsers.

*While this wave is built (it needs only what earlier waves merged):* **Owner test T5**: three-Chromebook neighborhood script (M-25) and one class with a second adult. Decides the neighborhood cap (stay at 10, or raise to 12 / 15) and the default lot count.

#### Wave 48 · S5, S6 · 8 agents · about 113 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| A-52 | Neighborhood screens | S5 | Opus | 8 | `ui.nbhd` |
| Q-35 | Shared town for everyone | S5 | Opus | 5 | `tools.qa.nbhd` |
| M-28 | Question break and bonus round | S6 | Opus | 14 | `snowb`, `rt.match`, `questions` |
| M-33 | The Neighborhood Tree | S6 | Opus | 12 | `town.tree` |
| M-34 | Gifts between students and sharing the founder hat | S6 | Opus | 14 | `ui.mailbox`, `live.gift` |
| M-36 | Skate Together | S6 | Opus | 18 | `skate`, `live.session` |
| M-39 | Class Blizzard | S6 | Opus | 20 | `teach-projector`, `town.overlay`, `rt.events` |
| W-35 | New place: Weather Station *(optional)* | S6 | Opus | 22 | `game.weather` |

**Gate before wave 49:** standard gate (section 5.2).

#### Wave 49 · S5, S6 · 7 agents · about 97 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| A-51·2 | polish pass after S5 | S5 | Fable | 4 | `art.polish` |
| M-30 | Leaving, lost connections and fair play | S6 | Opus | 14 | `snowb`, `rt.match` |
| M-37 | Co-op Cocoa Stand | S6 | Opus + Fable | 24 | `cocoa`, `live.session` |
| G-11 | Gifts between classmates | S6 | Sonnet | 1 | `catalog` |
| W-34 | Street projects | S6 | Opus | 8 | `events`, `town.scenery` |
| W-36 | New place: Snow Post Office *(optional)* | S6 | Opus | 22 | `game.post` |
| M-40 | Bigger streets: 15 or 20 houses (only if the measurements allow) *(optional)* | S6 | Opus | 24 | `town.terrain`, `town.lots` |

**Gate before wave 50:** standard gate (section 5.2).

#### Wave 50 · S6 · 4 agents · about 37 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| M-31 | Coins, stars and the together ending | S6 | Opus | 8 | `snowb.results` |
| A-55 | Art for shared activities, gifts and hat sharing | S6 | Opus + Fable | 14 | `art.together.b`, `ui.gift` |
| Q-34 | Listening snowball fight | S6 | Opus | 5 | `snowb.controls` |
| A-56 | New places: Weather Station and Snow Post Office *(optional)* | S6 | Opus + Fable | 10 | `art.newplaces` |

**Gate before wave 51:** standard gate (section 5.2).

#### Wave 51 · S6 · 3 agents · about 23 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| A-54 | Snowball arena, lobby, question break and waiting game art | S6 | Opus | 10 | `ui.lobby`, `art.together.a` |
| M-32 | Snowball match test pass | S6 | Sonnet | 8 | `tests.mp.match` |
| Q-36 | Playing together for everyone | S6 | Opus | 5 | `tools.qa.together` |

**Gate before wave 52:** standard gate (section 5.2).

#### Wave 52 · S6 · 1 agent · about 4 h
| Package | What | Stage | Model | Hours | Owns in this wave |
|---|---|---|---|---|---|
| A-51·3 | polish pass after S6 | S6 | Fable | 4 | `art.polish` |

**Gate before wave 53:** standard gate (section 5.2).

*While this wave is built (it needs only what earlier waves merged):* **Owner test T6**: snowball match on three Chromebooks (M-32): clocks side by side, a very slow answerer, relay stopped mid-round. Decides whether shared snowball opens to classes.

### 5.6 Packages added on 12-23 (decisions D62-D96)

Where this section, `00-DECISIONS.md` or a package's "(D##)" line disagrees with an older ruling, table or default in this document (for example R7, R15, X19, section 6 on school approval, or section 10), the decision wins. Nothing already built is reordered.

**Pilot slice (needed by January 4).** These run beside the last pilot waves (8 and 9), after the packages they depend on.

| Package | What | Stage | Model | Plan-hours | Place |
|---|---|---|---|---|---|
| P-49 | Picture login and Google together (D89) | S2 | Opus, Fable review | 8 | after P-07, P-11, P-16 |
| P-50 | Guided tour of the teacher and parent dashboard (D90) | S2 | Opus | 10 | after the pages it points at (P-07, P-12, P-16) |

Pilot work added to existing packages: P-06 and P-11 ("Join …'s class?"), P-07 (3 or 4 pictures), P-11, P-14, P-15, Q-22 (tell pilot families the reset), P-12 (wording), P-16 (parents, school domains, automatic teachers, waiting teachers).

**After the pilot.**

| Package | What | Stage | Model | Plan-hours | Place |
|---|---|---|---|---|---|
| W-38 | The new town: one engine, three layouts (D68, D74, D77) | S3 | Fable + Opus | 40 | design and grey-box **before wave 25** (A-34), and so before M-03 (wave 31) and A-33 |
| W-39 | The reindeer flies; pets ride along (D69, D71) | S3 | Opus | 16 | after W-38 and W-23 |
| W-40 | Travel goals and stunts (D72) | S3 | Opus | 10 | after W-38, W-26, W-27 |
| A-57 | Special roofs, snow-fort walls, house themes: art (D92, D96) | S3 | Opus + Fable | 40 | after A-38 (wave 35) |
| W-41 | Special roofs and themes: buy and place (D92, D96) | S3 | Opus | 10 | after W-21 (wave 33) and A-57 |
| L-37 | The K question level (D85) | S4 | Opus | 20 | after L-14, L-27; auto moves with L-29 (wave 36) |
| L-38 | Letter-sound clips (D86) | S4 | Opus | 5 | the cutter as soon as recordings arrive |
| P-51 | Pilot reset (D80) | S4 | Opus | 4 | before the game opens wider |

These ten packages add about 163 plan-hours to the totals in sections 1 and 4, which are not recounted here. L and P sizes are converted by the factor of section 4.1.

### 5.4 Stage S7: standalone offline edition (D61, R16)

**Conclusion.** Seven new packages, about 120 hours, built only when S0 to S6 are live and solid. It stays that small only if three rules are kept from the first server package on.

**The early rules, and who carries them.**

| Rule | Carried by |
|---|---|
| The game's account and sync layer and the dashboard reach the server through **one documented interface**, with one error format, so a local back end can stand in for it | P-03 writes the interface document and the contract tests. P-09 (`SD.Net`) and P-12 (dashboard) call it through one small adapter file each and never call the server any other way. P-05 keeps sign-in methods behind the same interface (Google, picture password, later a parent password) |
| The dashboard has **no server-rendered pages**: static files plus data calls | P-12, and every later dashboard package (P-16 to P-19, P-21, P-23, P-26 to P-28, P-30 to P-36, P-40, P-42, P-44, P-48) |
| Database work stays portable: plain SQL, rules in one place | P-04 notes every MySQL-only feature it uses; P-25 keeps report queries in one layer; G-09 and P-20 keep coin rules as generated data, not hand-written SQL |
| Content ships in **versioned bundles** that can go inside a download | F-23 (asset manifest), L-14 (question bank format), F-32 with L-27 (voice packs with content hashes), G-07 (catalogue), F-19 (three stores and a queue that do not care where the server is), F-16 (offline shell) |

The reviewer of each package above checks its rule as part of the gate.

**The packages.**

| ID | Owner | What | Model | Hours |
|---|---|---|---|---|
| S7-01 | P | Local back end: the same interface answered from a local database (accounts, settings, answers, roll-ups, reports, coins) | Fable design, Opus build | 40 |
| S7-02 | P | Parent gate and family mode: a parent-made password in front of the dashboard, several child profiles on one computer, export, backup and delete to a file | Opus | 18 |
| S7-03 | F | Packaging, install and updates for the chosen systems | Opus | 24 |
| S7-04 | L | Content and voice packs chosen by grade at download, with a size report | Opus | 12 |
| S7-05 | M | Offline street: siblings' houses from the local database, live features hidden, shared activities in their solo form | Opus | 10 |
| S7-06 | Q | Tests on each target system: install, first run with no network, update, damaged save, accessibility modes | Opus | 12 |
| S7-07 | P | Privacy note ("nothing leaves this computer"), licences in the download, a parent guide | Sonnet | 5 |

Waves: 53 (S7-01, S7-03, S7-04, S7-07), 54 (S7-02, S7-05), 55 (S7-06, then a release gate on the target systems).

**Packaging options.**

| | Installable offline web app | Desktop wrapper (Electron or Tauri) with SQLite inside |
|---|---|---|
| How a family gets it | Opens the site once, presses Install; after that it starts with no network | Downloads an installer |
| Chromebook | **Works**, including school-managed ones | Does not run on ChromeOS |
| Windows and Mac | Works in Chrome or Edge | Works; feels like a normal program |
| Local database | In the browser's own storage (SQLite built for the browser, or IndexedDB). The browser may clear it unless the app is installed and storage is marked persistent | A normal file on disk, easy to back up |
| Truly offline first install | No: one online visit is needed | Yes, from a USB stick if wanted |
| Extra cost | Almost none: it reuses F-16 | Signing certificates for Windows and Mac (cost not checked), an update channel, a second thing to test. Electron adds about 100 MB but draws exactly like Chrome; Tauri is small but uses each system's own web view, so the 3D must be re-tested on each |
| Parent password | A real gate for a child; not protection against a determined adult, because the data is on the device | The same |

**Recommendation.** Build the offline web app first. It is the only form that works on Chromebooks, it is nearly free after F-16, and S7-01 is the same work either way. Add an Electron wrapper around the same files only if families ask for a double-click installer or a first install with no internet. The browser-storage claims above come from general knowledge, not from a test in this project: S7-03 must verify them before the choice is final.

### 5.5 The owner's real-Chromebook tests

| Test | When | What it decides |
|---|---|---|
| T1 | After wave 6 | Baseline speed on the three Chromebooks. Default quality tier, edge smoothing on or off, the 30 fps lock, and that all three have WebGL 2. The engine upgrade (F-21) does not start without it |
| TP | After wave 9 | Sign-in rehearsal at home, then the classroom pilot. Accounts or guest play on the day |
| T2 | After wave 24 | Whether the engine upgrade ships: no scene may be slower |
| T3 | After wave 24 | **Whether the new characters ship.** Wardrobe production (A-20 onward, about 300 hours) starts only if the new kid holds 30 fps in town |
| T4 | After wave 40 | Whether the full new look goes live: 30 fps in town and every game on the weakest device, a 20-minute heat run, colour and touch. Also the first run of the neighborhood script with pretend classmates |
| T5 | After wave 46 | **The neighborhood cap.** Stay at 10, or raise to 12 or 15; whether bigger streets (M-40) are worth building. Then one class with a second adult |
| T6 | After wave 51 | Whether the shared snowball fight opens to classes |

Each stage also ends with the one-page home sheet (Q-06, about 1.5 hours of the owner's time).

## 6. Critical path to the January 4, 2027 classroom pilot

**Verdict.** The code can be ready, but only just: the pilot path is 41 jobs in waves 1 to 9, about 215 hours. That is nine waves in the twelve days left, so about one wave a day with three days spare. **I would not promise accounts in class on January 4.** The school's written approval and the Google project must both be finished during winter break, and neither is in the agents' hands. The likely outcome is the improved no-login game in class on January 4 and accounts one or two weeks later. D9 puts quality before the date, so that is an acceptable result.

### 6.1 The packages, in order
One wave per day from December 23 is the assumed pace. It is an assumption, not a measurement. Only the pilot-path packages of each wave are shown; the full waves are in section 5.3.

**Usage for these nine waves.** Run in full they are about 362 plan-hours: about 102 before the allowance resets on December 25 and about 260 in the week after. By the estimate in section 4.3 the second figure is close to a whole week's allowance. If usage runs hot, the orchestrator runs the pilot-path rows first and moves the other rows of waves 4 to 9 to later waves.

| Wave | Target day | Pilot-path packages | True at the end of the wave |
|---|---|---|---|
| 1 | Dec 23 | F-01, L-01, P-02, P-14, W-04 | Old voice engine gone; skill switches hold; one world clock; server and dashboard skeleton run on the PC; privacy drafts ready for Michael |
| 2 | Dec 24 | F-02, G-01, P-03, P-04, W-05 | Test harness runs on the PC; API contract and database schema written; one payout rule; Santa pays 5 + 20 on the new timing |
| 3 | Dec 25 | F-03, F-06, F-07, F-08, G-02, P-05, Q-01 | CI green on GitHub; Google sign-in and sessions on the PC; crash guard; save quick fixes; cheats off; audit scripts kept |
| 4 | Dec 26 | F-04, F-09, F-19, G-05, P-06 | **First tagged release to the practice address**, rollback rehearsed; classes and codes; save system ready for accounts; speed readout |
| 5 | Dec 27 | F-05, P-08, P-09, Q-05, Q-06 | **Game live at the new address with old saves handed over** (Michael can now create the Google client); settings and cloud sync on the PC |
| 6 | Dec 28 | F-31·1, P-02·2, P-12, P-13, Q-03 | Server running on the practice address; teacher web app v1; three teacher-side grades; save guard; ready for the first Chromebook speed test (T1, next day) |
| 7 | Dec 29 | P-07, P-10, P-16, Q-04 | Picture-password cards; answers logged; teacher codes and owner page; "no 3D" and "old browser" screens |
| 8 | Dec 30 | P-11, Q-09 | Sign-in and class-code screens in the game; release checklist written |
| 9 | Dec 31 | P-15, Q-22, W-03 | **Go / no-go sheet filled**: refusal test, restore, 60-student load test, security review; classroom pilot checklist |
| | Jan 1-2 | Owner: rehearsal on three Chromebooks (test TP) | Michael signs the go / no-go sheet |
| | Jan 3 | Tagged pilot release, `accounts_mode` optional | Live site serves accounts to the pilot domain only |
| | Jan 4 | Classroom pilot (Q-22) | |

Not on the path but wanted before children get accounts, so that no child sees income fall afterwards: G-03 (wave 10), with the Santa and payout fixes already in waves 2-3.

### 6.2 The owner's actions and their latest dates

| Latest | Action | Why then | Step-by-step |
|---|---|---|---|
| Dec 23 | Ask for the school's **written approval** covering every pilot teacher's class | Staff may be unreachable until January; this is the likeliest delay | P plan, owner action O-7; audit 11, PLAT-80 and PLAT-85 item 7; the request letter is drafted by P-14 in wave 1 |
| Dec 23 | Approve installing Node, PHP and MariaDB on the development PC | F-02 (wave 2) and P-02 (wave 1) cannot run without them | F-02, P-02 |
| Dec 24 | Read the Hostinger panel facts: PHP and database versions, SSH, cron, backups, folder above `public_html` | P-04 and F-04 are written against them | P plan O-1; audit 11, PLAT-15 |
| Dec 25 | Choose the web address; create it and a practice address, both with HTTPS; switch on SSH | F-04 (wave 4) releases to the practice address; F-05 (wave 5) needs the real one | P plan O-2; F plan owner actions 1-2; audit 11, PLAT-14 |
| Dec 26 | In GitHub: store the deploy key, make yourself the approver for releases, turn on secret scanning | F-04 | F plan owner action 3; P plan O-8 |
| Dec 27 | Create the two databases; type the passwords and the owner email into the server's private config yourself | P-02·2 (wave 6) runs the server on the practice address | P plan O-3, O-8; audit 11, PLAT-72 |
| Dec 28 | Read and approve the privacy policy, terms and retention pages; set up the privacy mailbox | Google's form asks for the public links | P plan O-6; P-14; audit 11, PLAT-85 items 1-6 |
| Dec 28 | Name the 1-2 other pilot teachers | Their classes must be in the written approval; they need codes | P-16 |
| Dec 29 | Create the Google Cloud project and consent screen; send the client id; name a second owner | Needs the address, the hand-off page (F-05, R9) and the privacy links first. P-05 must be tried with real Google accounts by wave 8 | P plan O-4; audit 11, PLAT-20 |
| Dec 29 | Speed test T1 on the three Chromebooks (one link, about 6 minutes each) | First real numbers; also proves the practice address opens | F-09, Q-06 |
| Dec 30 | Give the district's Google administrator the IT sheet, **or** decide to use picture-password cards | Only students' Google sign-in needs the admin setting | P plan O-5; P-14 (IT sheet); P-07 (cards) |
| Jan 2 | Create teacher codes on the owner page and email them; print login cards | P-16 and P-07 land in wave 7 | P-16, P-07 |
| Jan 1-2 | Sign-in rehearsal on the three Chromebooks at home | P-15's go / no-go sheet needs it | P plan O-9; P-15; Q-22 |
| Jan 4, before class | Open the new address on school Wi-Fi with a student account | The school filter cannot be tested from home | Q-22 |

**Not known:** whether Michael has three student Chromebooks at home during the break; whether anyone at the school can sign an approval before January 4; how long Google takes to review the app's name and logo (the P plan says 1-2 weeks, unverified); whether Hostinger Premium really allows SSH (F-04 has two fallbacks).

### 6.3 The smallest pilot, what may slip, and the fallback
- **Smallest useful pilot:** Michael's own class only. Michael signs in with Google; students sign in with class code and picture-password cards, which need no district setting. Roster, class defaults, the three teacher-side grades, cloud saves with coins in shadow, every answer logged, delete and backup proven. The other teachers join a few days later.
- **Most likely to slip, in order:** the written approval; the Google project; P-09 with F-19 (the hardest code on the path, sync that must never lose or double a coin); P-15's restore and load tests; P-16 for the other teachers; the rehearsal, if the Chromebooks are at school.
- **If P-16 slips:** Michael's class starts alone. He can approve the other teachers from the owner page later, with no code needed.
- **If students' Google sign-in is blocked:** picture-password cards. This is why P-07 is in the pilot slice.
- **If any line of P-15's go / no-go sheet is "no" on January 3** (approval, deletion, backup, refusal test): children play the **improved no-login game** on January 4. By then it has the Santa and sled coin fixes, the whiteboard quick fix, the skill switches that hold, the crash guard and the speed readout. Accounts start when the sheet is all "yes", realistically the week of January 11 or 19.
- Nothing is graded on pilot data, and no access package gates the pilot (D55).

## 7. Working rules for Phase 2

**Before the first wave.** The project is pushed to GitHub (`github.com/Vibin6up/SnowDay`, branch `main`) and Michael has read `21-REVIEW-BULLETS.md`. Nothing in the game repo changes before both are true.

**Branches and commits.**
- One branch per package, named `pkg/<ID>` (for example `pkg/F-04`). Small commits; each message starts with the package ID.
- A pure move of code and a change of behaviour never share a commit (F-17 depends on this).
- Only the orchestrator merges to `main`, one branch at a time, after the gate. Every merge is pushed to GitHub the same hour.
- The repo is public: no secrets, no real email addresses, no student names. F-03's secret scan fails the build on either.
- This PC has no `gh` tool; pushes use the repo's deploy key.

**The live site only changes from a tagged release.**
- `main` goes to the practice site automatically once F-04 exists. Production changes only from a version tag plus Michael's approval click.
- Before F-04 exists, the live site is not touched.
- Every release runs Q-09's checklist. Going back is one step to the previous tag, rehearsed once in F-04.

**How an agent is briefed.** Every brief has the same seven parts:
1. Package ID and the plan file to read (the package's own section, in full).
2. The rulings from section 3 that change this package.
3. The files it owns in this wave, copied from the wave table, and the rule that it writes nothing else.
4. The commit on `main` it starts from, and which packages are already merged.
5. The "Done when" check, to be run and shown.
6. What to hand back: branch name, evidence, anything it could not do, anything it found in another workstream's area (reported, not fixed).
7. The standing limits: no secrets, no real emails, no change to another package's files, no release.
A fresh agent is used for each package, on the model named in the wave table. Agents that need more than their package ask the orchestrator; they do not widen their own scope.

**Testing.**
- `tools/shot.py` drives Chrome for Testing (in `~/.cache/snowday-browsers`) for screenshots and scripted play. From F-02: `npm run check`, `npm test`, `npm run smoke`. From F-03 the same runs on GitHub on every push.
- Q-02 plays all nine games to the end on every push. F-25 adds Firefox and WebKit, budgets and the picture compare.
- Every layout check runs at 1366x600 (R4).
- The S0 tests are written before the fixes they guard where that is possible: F-02, Q-01, A-06 and G-14's bots come early for that reason.

**Reviewing visual work.**
- The builder never approves its own pictures. A fresh Fable reviewer looks at contact sheets: grades 1, 3 and 5; four sides; day and night; closet size and 120 px; film strips for anything that moves.
- Character and art packages follow the review loop in the A plan: every score 4 of 5 or better, no fixed number of rounds, a change of method after four failed rounds.
- Any planned change to a screen needs a before-and-after sheet that a reviewer has looked at (Q-15).
- Michael sees four picture sets as they are ready: characters, wardrobe, town by day and night, house ladder. Work does not wait for his notes (D22).

**Feature flags, so today's game keeps working.**

| Flag | Values | Set by |
|---|---|---|
| `accounts_mode` | off / optional / required | P-03. If the server is off or slower than 4 seconds, the game is today's no-login game |
| `wallet_authority` | device / shadow / server | P-09, P-20 |
| New-kid preview | off / on | A-17, until test T3 passes and A-30 signs off |
| `neighborhoods` | off / saved / live | M-09, M-13. "saved" is the safe fallback at any time |
| `mp_snowball`, one flag per shared activity | off / on | M-26 to M-39 |
| Speed readout | off unless `?perf=1` or the teacher switch | F-09 |
| Cheats | off except on localhost with `?cheats=1`; deleted in F-26 | F-08 |

A flag is switched on for production only at its stage's release gate.

**Watching usage.**
- The orchestrator reads the account's usage before launching each wave.
- At **90% of the weekly limit** (all models, or the Fable limit when the wave has Fable jobs): running agents finish, nothing new starts, and Michael is told. Other sessions share the allowance.
- If Michael asks for 5 agents instead of 8, each wave is run as its first five rows, then the rest.
- After wave 3 the orchestrator reports usage per plan-hour and a new end date (section 4.3).

**Releasing each stage to the live site.**

| Release | After wave | Must be true |
|---|---|---|
| S0, first cut | 5 | Release pipeline and rollback rehearsed; Santa and payout fixes pass their bot tests; old saves arrive at the new address |
| Pilot | 9 | P-15's go / no-go sheet all "yes"; Q-09 checklist; `accounts_mode` optional and fenced to the pilot school's domain |
| S0 complete | 19 | All 67 S0 packages merged; T1 filed; Q-06 home sheet done once |
| S1 | 30 | T2 passed; picture compare approved; the workspace solves the four sample problems on a real Chromebook trackpad |
| S2 complete | 32 | P-29 privacy tools done before classes beyond the pilot join; two weeks of clean shadow coins before P-20 switches the wallet |
| S3 | 40 | T3 and T4 passed; A-30 and A-51 sign-offs; no scene over budget |
| S4 | 41 | Whole bank passes L-14's checkers and Q-32; L-28 voice check at 99% or better |
| S5 | 49 | T5 passed; M-21's safety table all green; one class piloted with a second adult |
| S6 | 52 | T6 passed; Q-36's four-player access match paid by one rule |
| S7 | 55 | S7-06 passed on every target system |

A stage does not go live to everyone if the weakest Chromebook cannot hold 30 fps in town and in every game (F-31).

## 8. Risk register

**Conclusion.** The two risks most likely to cost weeks are outside the code (school approval, the Google project). The two that could cost the most rework are inside it (the character overhaul, sync). Likelihood and impact are my judgement, not measurements.

| # | Risk | Likelihood | Impact | Early warning | Mitigation |
|---|---|---|---|---|---|
| 1 | The school's written approval does not arrive during winter break | High | Accounts miss January 4 | No reply by December 30 | Ask on December 23 with P-14's letter; fallback is the no-login game (section 6.3); nothing else waits on it |
| 2 | Google sign-in is not usable in time: the name review is slow, or the district blocks outside apps for students | Medium | Students cannot sign in with Google | Consent screen still "in review" on January 2; a student account is refused in the rehearsal | Picture-password cards (P-07) need neither; Michael's own sign-in works while the app is in testing mode with named test users (to confirm when the project is created) |
| 3 | Sync loses or doubles coins or progress | Medium | Children lose work; trust in accounts is gone | A difference in the shadow-coin report; a failed replay test in P-09 | Coins stay on the device in shadow until two clean weeks (P-20); save guard and fixtures (Q-03); backups proven by a restore (P-15); `accounts_mode` can go back to off |
| 4 | The new characters are too slow on the weakest Chromebook, or do not reach the quality bar | Medium | About 300 hours of wardrobe work waits; S3 stretches | Look change over 8 ms in A-17; review scores stuck under 4 after four rounds | Preview switch keeps today's kid live; T3 decides before wardrobe production; A plan's change-of-method rule; F-29 budgets fixed first |
| 5 | The engine upgrade or module split breaks games in ways the tests miss | Medium | A broken game in class | Picture compare differences after F-21·2; a smoke run that passes while a game is wrong | Pure-move commits; F-17 in five slices; smoke run plays all nine games to the end (Q-02); T2 on real devices; one-step rollback |
| 6 | Usage runs out: the work costs more per package than assumed | Medium | Months longer, or weeks with nothing running | Usage per plan-hour after wave 3 above the estimate; a 90% stop before Wednesday | Measure and re-project after wave 3; move Opus-suitable work off Fable; optional work last; five agents instead of eight |
| 7 | The queue for `ui.js`, `town.js` and `save.js` stalls: one late package blocks the next eight | High | S0 takes weeks | A package fails review twice; a wave that needs three merges of one file | One writer per file per wave; small packages first; F-17 freezes one file group at a time; failed packages keep their files and move one wave |
| 8 | Voice: the chosen voice misreads words, or the clips are too large for the host | Medium | Recording slips; the browser voice stays longer | L-16's pilot batch under 99% on the recognition check; over 1 MB per 40 questions; no range requests on Hostinger | Voice is chosen from samples before any bulk run; whole small packs by default (R11); the size is unknown until L-16 measures it |
| 9 | The question bank ships wrong or weak items | Medium | A child is taught something false | The two reviewers disagree on over 10% of a batch; L-22's planted-defect test under 19 of 20 | L-14's checkers; two reviewers and the 20-defect test; D8's instant pull by teachers; Q-32 |
| 10 | Live neighborhoods are too heavy for school Wi-Fi or the Chromebooks | Medium | The cap stays at 10; S5 slips | M-13 over budget with pretend classmates; the Network check not green at school | Houses from the database work with the relay off; cap is a server setting; T5 decides; F-33 gate; `neighborhoods = saved` is always available |
| 11 | A privacy or safety hole: a secret in the public repo, one teacher reading another's class, a way for children to pass text | Low | Serious, for children and for the school | The secret scan fires; the refusal test fails; a new field that accepts typed text | Secret scan in CI (F-03); the refusal test on every push (P-03); no free text between children anywhere (M-21's table); Fable review of P-05, P-15, M-12, P-43 |
| 12 | The economy numbers are wrong in real classes | Medium | Children earn far too fast or too slowly | The pilot pacing report outside 80-120 coins a session | Bots before release (G-14); pilot data after two weeks (G-14·2); slow, normal and fast settings; all numbers in one data file (G-07) |

Also watched, below the top twelve: Hostinger shared hosting limits (cron, SSH, database size: facts still unread); one maintainer and one Google project owner (open choice 23); the hot-file rule failing because a package's real edits differ from its plan (the reviewer checks the diff against the owned files).

## 9. Owner checklist

**Conclusion.** Fourteen actions come before the pilot, and four of them are on the critical path this week. Everything else can be done when its stage arrives. This list uses the same groups as section 21 of `21-REVIEW-BULLETS.md`.

### Now, before the pilot (dates in section 6.2)

| Action | Where the steps are |
|---|---|
| Ask for the school's written approval for every pilot class | P plan, owner action O-7; P-14 (letter draft); audit 11, PLAT-80 and PLAT-85 |
| Read the facts off the Hostinger panel; switch on SSH | P plan O-1; F plan owner actions; audit 11, PLAT-15 |
| Choose the web address; create it and a practice address with HTTPS | P plan O-2; F-04, F-05; audit 11, PLAT-14 |
| Create the two databases; keep the passwords in a password manager | P plan O-3; P-02·2; audit 11, PLAT-72 |
| Type the passwords and the owner email into the server's private config (never in chat) | P plan O-8; P-02·2 |
| In GitHub: store the deploy key, become the release approver, turn on secret scanning | F plan owner actions; F-03, F-04 |
| Approve installing Node, PHP and MariaDB on the development PC | F-02, P-02 |
| Read and approve the privacy policy, terms and retention pages; set up a privacy mailbox | P plan O-6; P-14; audit 11, PLAT-85 |
| Create the Google sign-in project and consent screen on an account you will keep; name a second owner | P plan O-4; P-05; audit 11, PLAT-20 |
| Ask the district's Google administrator to allow Snow Day (picture passwords work without it) | P plan O-5; P-14 (IT sheet) |
| Name the 1-2 other pilot teachers; create and send their codes | P-16 |
| Bring three student Chromebooks home, including the weakest; run the speed test (T1) and the sign-in rehearsal (TP) | F-09, Q-06; P plan O-9; P-15 |
| Note each Chromebook's model and update-expiry date | Q-05 |
| Check that the new address is not blocked at school | Q-22; Q-05 |

### During and after the pilot

| Action | Where the steps are |
|---|---|
| Run the first classroom lesson from the one-page plan | Q-22 |
| Run the Network check on one school Chromebook; if it is not green, ask IT to allow the live connection | M-02 |
| Make a first backup copy in week one; set up a weekly off-site copy and a free "is the site up" alert | P-15, P-30 |
| After two weeks, read the coin pacing report and pick slow, normal or fast | G-14·2 |
| Try the wrap-up button at the real end of a lesson; say if 3 minutes is right | W-15, P-17 |
| Enter room numbers and, if wanted, class end times | P-06, W-15, P-17 |
| Name a role address (not a personal one) for accessibility questions | Q-37 |
| Approve the wallet moving to the server after two clean shadow weeks | P-20 |

### While the new look, sound and voice are built

| Action | Where the steps are |
|---|---|
| Test T2 (engine upgrade) and T3 (new characters) on the three Chromebooks | F-31·2; A-17 |
| Look at four picture sets: characters, wardrobe, town by day and night, house ladder | A-14, A-30, A-33, A-38 |
| Pick the narrator and two character voices from samples. **All recording waits for this** | L-16 |
| Allow the free voice tools to be downloaded to the development PC | L-16 |
| Approve the main tune and about 10 sound samples | G-50·2, G-51 |
| Read the 60 pet names, the letters and the townspeople's lines before they are recorded | W-08, W-28, W-25 |
| Watch two or three first graders play the first five minutes | W-16 |
| Try the workspace, camera turning and decorating by touch, trackpad and pen | L-10, W-14, W-18, Q-21 |
| Check which voices a school Chromebook offers, and whether they work with Wi-Fi off | L-13, Q-05 |
| Ask people who use a cochlear implant, a wheelchair or head coverings, or their families, to look at those items | A-26, A-29, Q-30 |
| Bring the Chromebooks home at the end of each stage (about 1.5 hours) | Q-06, F-31 |
| Check there is upload access and room for about 2.2 GB of voice files | F-32, L-28 |
| Test T4: the full new look | F-31, A-51 |

### Before neighborhoods

| Action | Where the steps are |
|---|---|
| Order the small server and add its web address | M-12; M plan owner actions; audit 12 |
| Run the three-Chromebook street test (T5) and later the snowball test (T6) | M-25; M-32 |
| Offer one class and a second adult for the live pilot | M-25 |

### Before parents or other schools join

| Action | Where the steps are |
|---|---|
| Have a lawyer or the district review the privacy policy and the parent-consent wording | P-14, P-29, P-35 |
| Confirm the privacy tools are finished (export, delete, retention) | P-29 |

### Before the offline edition

| Action | Where the steps are |
|---|---|
| Say which systems it must run on (Chromebook, Windows, Mac) and whether a double-click installer is needed | S7-03 (section 5.4) |
| If a desktop installer is chosen: buy the signing certificates | S7-03 |
| Test the download on a family computer with the network off | S7-06 |

### Only if you want to

| Action | Where the steps are |
|---|---|
| Spend about $20-40 once on an AI 3D tool for a few special models | A-07 |
| Do one iPad check per release | Q-10 |
| Try a screen reader, a switch and a game controller for 20 minutes | Q-19, Q-16, Q-21·2 |
| Read the list of reading questions the two AI reviewers disagreed on | L-22, L-23 |

## 10. Open choices for the owner

**Conclusion (updated 12-23).** Most of 1-26 are now settled (marked below); 24 is still open. Numbers 1-26 are the same as section 22 of `21-REVIEW-BULLETS.md`, with the same defaults (R15). Numbers 27-37 were found while merging the plans. If Michael says nothing, the default is built.

| # | Choice | Default the plan builds | Packages |
|---|---|---|---|
| 1 | May the game move a child between easier and harder questions by itself, inside the grade the teacher set? | **Settled (D81):** yes, inside the grade and across grades; the teacher can lock | L-29, L-30, P-32 |
| 2 | Shared snowball: leave an Untimed child's unreached questions out of the group average? | **Settled (D91):** yes | M-28, L-36 |
| 3 | Shared snowball bonus: a right answer on the second try counts half? | **Settled (D91):** yes | M-28 |
| 4 | Skill badges may also be earned by clear improvement? | **Settled (D92):** yes | L-29, W-30 |
| 5 | Family page leaves out the question grade unless the teacher adds it? | **Settled (D94):** yes, unless the teacher shares it | P-35 |
| 6 | Paid Santa visits stop at 4 a day, ornament after that? | **Settled (D78):** yes | W-05, G-02 |
| 7 | Mail plane with the same coins and question when Santa is off? | **Settled (D78):** yes, supply packages | W-05, W-28 |
| 8 | Weekly bonus 100 or 130? | **Settled (D81):** 150 | G-08 |
| 9 | Weekly bonus counts three different days? | **Settled (D81):** three different days | G-08 |
| 10 | Which rows of the Today card pay the 30 coins? | **Settled (D81):** any 2 of 3 rows; all 3 add a sticker or badge | G-08, W-10 |
| 11 | Student gifts off until a teacher turns them on; count resets Saturday night? | **Settled (D93):** on by default; 5-coin gift and 2 item gifts | P-47, M-34 |
| 12 | Pilot children keep coins and items when the game opens wider? | **Settled (D80):** no, pilot accounts reset; look, badge and hat kept | P-22, G-09 |
| 13 | Headphones on poofs and big hair | **Settled (D83):** in front of the poofs; move the poofs back slightly in the models if needed | A-05, A-22 |
| 14 | Three body builds, shown as pictures without words? | **Settled (D83):** one build for now | A-14, A-19 |
| 15 | Pet collars by colour, not "boy / girl"? | **Settled (D83):** yes | A-32, W-22 |
| 16 | Grade chip | **Settled by D60:** removed; teacher-side only | A-04, L-06, P-13 |
| 17 | Remove the Beat Studio composing timer? | **Settled (D83):** yes | G-47 |
| 18 | Snowmen and cookies show to classmates automatically, with a teacher hide button? | **Settled (D82):** yes | G-26·2, P-42 |
| 19 | Volume settings stay on the Chromebook or follow the child? | **Settled (D82):** follow the child | G-55, F-07 |
| 20 | Floating notes on houses with a tune, visible from the road? | **Settled (D82):** yes, notes visible from the road | M-11, G-54 |
| 21 | Web address | **Settled (D79):** its own subdomain; the public game stays untouched until proven | F-04, F-05 |
| 22 | Owner may open another teacher's class, view-only, with a visible reason? | **Settled (D80):** yes, and may change things, all logged | P-16, P-30 |
| 23 | **Second owner of the Google sign-in project** | **Settled (D82):** the owner's own personal account | P-05 |
| 24 | Which small server for live play | Hostinger (prices unverified) | M-12 |
| 25 | Licence for the public project | **Settled (D80):** all rights reserved | F-01 |
| 26 | Wipe old voice clips from the public history? | **Settled (D94):** no rewrite | F-01, L-16 |
| 27 | Answering by voice (microphone) | Off until a teacher turns it on; a notice to families first (D57) | L-07, Q-38, P-14 |
| 28 | The 20-minute earnings taper for children set to Untimed or switch access | Counted in questions answered, not minutes | G-08 |
| 29 | The two new places (Weather Station, Post Office sorting room) | Built last, after S6, and only if usage allows | W-35, W-36, A-56 |
| 30 | Bigger streets (12 or 15 houses) | Stay at 10 until T5 says otherwise | M-40, M-25 |
| 31 | Neighborhood Tree counts correct answers or finished questions? | Correct answers (D48) | W-32, M-33, P-45 |
| 32 | A waiting teacher or parent can test-play and see the dashboard before approval? | Yes, with class codes locked (requirement C1) | P-16, P-23 |
| 33 | Paid AI 3D tool | Not bought; everything is made with free tools | A-07 |
| 34 | Offline edition: several child profiles on one computer? | Yes | S7-02 |
| 35 | Offline edition: siblings' houses on the street? | Yes, from the local database | S7-05 |
| 36 | Offline edition: which voice packs | Chosen by grade at download | S7-04 |
| 37 | Offline edition: which systems, and web app or installer | Decided at that stage; web app first | S7-03 |

The workstream plans also list smaller choices inside single packages (for example exact prices of new items, which ten badges come first). Those are in each plan's "Open choices" list with defaults, and nothing in this plan depends on them.

## 11. After this plan

**Conclusion.** Nothing below is in any wave. It is listed so nothing is dropped silently. The list agrees with section 23 of `21-REVIEW-BULLETS.md`.

### Waiting for later
- **The 2026 Indiana math standards** (D5). Planned for 2027, before the 2027-28 school year. L-04 gives every skill a standards-version field so the change is a data update.
- **A formal accessibility conformance report** (D56). Q-37 writes the plain-language statement; the formal report is made only if a district asks (the Q plan sizes it at 1.5 raw hours).
- A fifth difficulty level inside each math skill.
- Streets of 30 houses. Streets of 12 or 15 are M-40, optional, after test T5.
- Fall and spring versions of the town. F-28 and A-33 only make the town ready for them.
- More new places: Ice Block Builder, Frosty Library, Clock Tower, Winter Market, Star Dome, an Animal Tracks trail, the insides of houses.
- A lawyer's review of the privacy pages: an owner action before parents or other schools join, not a package.
- Parent accounts beyond the one-page family summary (P-35), and other schools' own sign-up: after S6, when the privacy review is done.
- An Electron installer for the offline edition, unless families ask for it (section 5.4).

### Considered and not chosen
- A different graphics engine (D13).
- The Bold Ink Cartoon and Soft Toon Polish art styles (D23).
- The Big Catch and Snow Fort group activities, and any paced race between children (D48).
- Chat, or anything typed by one child and seen by another.
- Winning or losing in the shared snowball fight; racing a friend's ghost on the sled.
- Teachers watching the world invisibly (D41).
- Hearing porch jingles from the street (D52, R8).
- Carrying old coins and bought items into the new accounts (D38).
- Raising the prices of the big items (D53).
- Daily streaks, penalties for missed days, random prize boxes, renting, upkeep, trading, countdown sales.
- A class project paid for with children's coins.
- A human who must approve every new reading question (D8).
- A large voice program on the Chromebooks (D12, D47).
- Rewriting the public git history (R12).

### One cost no package counts
- **Machine time for the voice run** on the development PC (5 to 12 hours by the L plan's guess, unmeasured) is in no package's hours. L-28 reports the real figure after L-16's pilot batch.

### What the orchestrator should re-plan as it learns
- After wave 3: usage per plan-hour and a new end date.
- After T1: quality tiers and whether F-13's 30 fps lock is the default.
- After T3: the size of S3's wardrobe work.
- After two weeks of pilot data: the economy numbers (G-14·2) and the report designs (P-31).
- After T5: the cap, M-40, and how much of S6 runs live.

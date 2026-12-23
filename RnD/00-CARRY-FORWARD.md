# Carry-forward notes from reviews (orchestrator's list; hand each to the package named)

- **L-05 (question card, wave 3):** after a wrong grade-1 answer at 1366x600 the feedback and Done button (`#qNext`)
  are cut off in 9 of 30 questions: the card is capped at `62vh` (`css/style.css:244`), content 410 px in 364.
  Scroll `#qNext` into view when it appears, or fix the cap. Screenshot in the G-44 review folder. Also: the card's
  0.45 s slide-in can leave answers low or off-screen for over a second on slow rendering.
- **G-01 (one payout rule, wave 2):** bakery pays 13 for a perfect round (2,2,3,3,3); the plan's table says 18
  (2 each, +3 decorated, +5 finish).
- **Owner choice (bakery):** a child can change the cookie's shape away from the ticket; the game says nothing and
  pays normally. Lock it, or keep it as free choice?
- **W-05 (Santa, wave 2):** W-04 saved a `santaAt` field and added `App.clearOfBoost(secs)` for reuse; Santa's
  timing itself is unchanged so far.
- **G-03:** the 10-a-day finds cap is not built yet. `currency.js` header comment still gives old 15/20 amounts.
- **ui.js owner (D63 work):** dead `"builtin"` voice branches at `ui.js:236-237, 2429-2441`.
- **main.js owner:** a comment names the owner by first name.
- **L-23:** "Find the word" still prints its answer (24.6% of e1_sight draws); compounds 64%.
- **Standards lessons owner:** `js/core/standards_lessons.js:1627-1641` e5_tone refresher defines only tone and
  calls a cabin scene "cozy tone"; the question now calls that "mood". Add a definition of mood.
- **P-05:** `sessions.pre_claims` holds an email for ~15 minutes; store only the fingerprint. Add the local-only
  test sign-in (seeded Google ids are in `server/README.md`).
- **P-15/P-19/P-29:** nightly job must delete error reports at 30 days; July 31 and 180-day deletion jobs.
- **W-08 must ship before accounts** (privacy page says pet names are picked from a list).
- **Art (VIS-07/08):** evening roads glow white and snow looks muddy; visible now that evening arrives (W-04).
- **L-08 / whiteboard owner:** the whiteboard sets up "Compare 868 and 557." as 868 − 557 (same before L-03).
- **Check in-game signs:** longer titles such as "What is 5/12 + 3/8 in simplest form?" are used on in-game signs;
  confirm they fit (L-05 or the game owners).
- **G-01:** with every skill switched off, snowball (7) and studio (4) still pay play coins. Snowman: a perfect
  grade 5 run gets 3 of 5 stars and 12 coins; 0 right still pays 4; `snowman.js:993` text "3 decorations = 3 stars!"
  under a 5-star row (GC-07).
- **Before L-04 merges:** `tools/export_catalog.py --check` fails on the two null standard codes; allow empty codes
  and regenerate `server/catalog.json` with per-grade codes. Then: `questions.js` set
  `q.standard = SD.Standards.code(sk.id, grade)`; `remediation.js` prefer `q.standard`, remove the code badge
  students see in the refresher lesson, and fix the null-code alert text; `ui.js` settings use
  `SD.Standards.code(s.id, skillGrade)`.
- **P-14 follow-up:** update `legal/data-columns.csv` for P-04's 18 mismatches (after the P-04 review says which
  side changes). **P-02 follow-up:** delete `seed/stopgap_schema.sql`, its branch in `bin/seed.php` and the
  `dev_stopgap_schema` check; add `origins` to the host config; write `teach/.htaccess` with `teach_htaccess.php`
  at release. **P-05:** implement `Core/Sessions.php`, replace `NoSessions`. **P-12:** add `/bootstrap` to
  `sample.js`. **P-20:** D37 earn rate as a flag. **G-07/W-21:** house steps as catalogue items.
- **Capacity:** P-04 estimates the 3 GB database ceiling near 2,000 students (file 11 said 4,800).
- **F-07 / F-08 (save safety):** a stale second tab that earns coins or records an answer still writes its whole
  old save (`persist()`); pre-existing, not fixed by W-04 (which only fixed its own clock path). Fix in `persist()`:
  re-read and merge, or a version stamp that refuses a stale write. Two-tab test.
- **Performance:** a save write costs about 100 ms with 30 players (1.3 MB) on a 4x-slowed CPU; W-04 therefore
  saves the clock every 300 s, not 30 s. F-19 (save system for accounts) should split per-player saves.
- **F-03 CI:** `php server/tests/run.php` needs `dev.py up` + `seed` first (api_test fails without seed data).
- **L-04 second slice (after L-01 merges; before W-05 takes the same files):** wire per-grade codes:
  `questions.js:133` use `SD.Standards.code(sk.id, grade)`; `remediation.js:175` prefer `q.standard` (today
  `info.standard` wins), `:495` pass the grade, `:66-68` null code gives broken text "measures Indiana State
  Standard Indiana Academic Standard." (alert, webhook, pill, CSV, print: `ui.js:2805, 2647, 2669`);
  `ui.js:2414` use `skillGrade`; show the "closest only" notes to teachers wherever a code is shown; remove the
  student-facing code badge and grade pill in the refresher lesson (`remediation.js:308-311`, was L-06's);
  refresh codes stored in old saves' alerts and pending lessons (an old save still shows the non-existent
  "IN 3.M.7"). `tools/check_skills.mjs:59` pattern rejects null codes (F-02 replaces the tool).
- **Owner question:** `m5_order` (grade 5) and `e1_rhyme` (grade 1) have no 2023 standard at those grades. Keep on
  by default? Reviewer suggests: keep rhyme as review; label number ordering "extra" or default it off.
- **P-04 fix list (from L-04):** `skill_standards.standard_code` nullable, keyed by skill + question grade + version; `answer_events` takes its code from skill and question grade; `server/seed/school.php` still copies the skill's lowest-grade code.
- **Pilot set-up (owner page P-16, or a one-off before Jan 4):** the sign-in fence is closed by default (flag
  `student_signup` = `pilot`). The pilot school needs a `student` row in `domain_rules` before the first child
  signs in, entered on the server (never in the repo). P-16 needs a screen for domain rules and the flag.
- **P-15 (pilot safety gate):** the 30-day rule that removes pending adults (and their stored address) has NO code
  yet; a child on a personal account who taps "teacher" has an address stored until it runs. Must exist before
  accounts open beyond the pilot domain.
- **P-06 / P-16:** call `Accounts::becomeStudent()` whenever an account becomes a student (it nulls the address).
  **P-06 / P-09 / P-20:** create the wallet row (sign-up does not). **Core / P-07:** Google redirect fallback
  (PLAT-22) needs a form-post exception. **dev.py:** a way to set a real Google client id (`up` rewrites the
  config). **SCHEMA.md / README:** stale P-05 lines; list `app_kv` keys `owner_sub`, `google.certs`,
  `google.certs.failed`, `nonce.*`; `domain_rules` is no longer the fence.
- **G-01 / games.js:** coins merged from another tab mid-game count in that game's "coins earned" (`coins0`).
  **Tests:** call `SD.save.flush()` before reading `localStorage` after `persist()`. F-07's two-tab test script is
  kept in `RnD/harness/phase2/F-07/` for Q-01 to adopt. **save.js:** store `q.rushed` (L-05 sets it in memory).
- **L-10 / whiteboard:** at 1366x600 the board covers the question title and sometimes the picture; the tools
  panel can cover the title.
- **L-06 / L-10 (whiteboard), SERIOUS:** at 1366x600 the whiteboard hides the question title on 29 of 47 math
  cards (L-05 review). The owner's whiteboard complaints are the full-screen workspace package; the stopgap
  (L-06/L-07) must at least stop covering the title.

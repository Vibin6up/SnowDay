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
- **Design text to correct (D32 wins: students are never found by address):** `13-teacher-master-dashboards.md`
  DASH-60 (about line 724), `11-platform-accounts-backend.md` PLAT-35 item 1 and PLAT-64 `GET /owner/users ?q=`
  (search is a POST; students by name, class or school domain only). PLAT-34: codes use a KEYED hash.
- **P-15 (nightly job):** call `server/bin/clean_waiting.php`; mark archived classes past `purge_after` deleted and
  run `Classes\Purge::run()`. Until then nothing is cleaned up.
- **Owner page (teach/owner, later half of P-16):** owner changes need a Google sign-in from the last 10 minutes
  (fixed window): the page re-signs in and replays the action.
- **Hosting check before the pilot:** production web-server access logs must not record request bodies; the app's
  database user can alter audit rows (no call does): ask whether the host allows a second, narrower DB user.
- **Pilot check:** the real hosted-domain values Google sends for the district's staff and student accounts decide
  the class school lock and the `student` domain rule; confirm with one real sign-in each.
- **Shops (ui.js `confirmShopBuy`, town.js `tcPlay`):** switch to `await SD.save.buyAsync(...)` (F-07) so two tabs
  cannot both buy with the same coins; until then the later purchase is undone with a message.
- **P-15:** jobs that archive classes must write `sent_out` in the `class.archived` log line (restore reads it);
  delete `app_kv` rows `move.%` older than 10 minutes. **Settings package (P-08):** `room_number` in `/me`.
- **Schema request (next migration):** unique key on `domain_rules` (domain + pattern, NULL as a value).
  **Auth:** check `parent_approval` in `Accounts::enter()` if approved parent presets are wanted; optional actor
  argument for `becomeStudent()` audit rows.
- **F-06 (crash safety) test case:** headless Chrome with `--use-angle=vulkan --enable-features=Vulkan
  --ignore-gpu-blocklist` loses the WebGL context in the wardrobe ("closet") and the snowman game ("Error creating
  WebGL context", `getShaderInfoLog` null → `TypeError … 'trim'`, "Framebuffer not complete"): a ready-made way to
  reproduce context loss on demand. The game must recover instead of throwing.
- **Q-01 / test tools:** add a proper `SD_GPU=1` switch to `tools/shot.py` (today a launcher outside the repo,
  `~/.cache/snowday-tools/chrome-gpu`, swaps the flags).
- **New packages to add to the master plan (owner, 12-22):** **W-30 Town layout redesign** (D68: 10 lots, spread
  out, distance-limited drawing; before M-03 and before the art overhaul's town pieces; F-10's
  `rebuildGridArea` and the walk grid must follow the new map); **W-31 Flying reindeer** (D69: flight ceiling,
  edges, landing rules, camera, multiplayer view). **W-05 (Santa, S0):** drop 3 presents, child may collect 1 per
  fly-by (D70), so the solo and shared versions match; M-23 follows D70.
- **W-31 also covers D71:** pet rides behind / on shoulders, bird pets fly alongside; needs a mount point per pet
  type on the two pet skeletons and per ride (art workstream: pets and rides share skeletons, so add the seat and
  shoulder attachment points when those models are rebuilt).
- **D70 final (W-05 now, M-23 later):** 3 presents spread across the map; each child may take any one; the other
  two vanish for that child only (per-child state, never a race).
- **D72: widen W-26 (sticker album = the rebuilt achievements window; prizes are decorations, wearables, emotes)
  and W-27 (more secrets; golden snowflakes improved); new W-32 travel stunts and goals (ramp jump per ride type,
  corners of the map, tracks).** Ramps and stunt spots belong in the W-30 town redesign; pet attachment points
  (D71) in the art overhaul's pet and ride models.

- **Hidden level over the network (D60, from the P-08 review):** the child's config carries one opaque token per
  (skill, question grade); **P-13** builds the same token table in the game and never draws an id or level;
  **P-09 / P-10** upload the token, not skill id + question grade. Limit: a child who reads the game's source can
  map tokens back; only **server-side question selection** (later package) closes that fully.
- **P-08 leftovers for others:** production needs a loader for `skills` / `skill_standards` (deploy / P-15);
  `staff_prefs` table for `notifyRemediation` (next migration); owner page needs a call to change `earn_rate`;
  `Resolver::forStudent()` version in each sync reply (P-09); helper-tool keys `toolHundredsChart`, `toolMultTable`…
  must match L-15's tool ids.
- **G-08 (Today card):** reviewer suggests 20 coins, not 30, so a typical session stays near 100 (G-01 review).
- **Bakery:** intermittent "4 more geometries after every visit" in the smoke leak check (F-03 review is tracing it).
- **D73:** owner: source-code reading by children is not a concern; server-side question selection is NOT required
  for hiding the level. Still required everywhere: nothing level-revealing on screen, in `localStorage` in readable
  form where avoidable, in URLs, console logs, error reports or network bodies (P-09, P-10, P-13, F-06 diagnostics).

- **Walking by tap (from F-10):** passing another game's door opens its card and stops the walk (18 of 272 planned
  paths, e.g. a Snowman Park tap routed past the Studio). Suppress entrance cards while walking to a different
  destination (W-13 "one arrow, readable map" or the W-05 town work).
- **Public history carries a personal address:** every commit before 12-22 evening has the owner's personal
  Gmail as author/committer. New commits use GitHub's no-reply address. Rewriting the old history (replace the
  address in all commits, force-push) is the owner's call and must happen when NO agent branch is in flight.
- **History rewrite DONE 12-22 evening** (all 28 branches, 240 commits, files unchanged, force-pushed; backup bundle in `/run/media/superinodez/SSD1/snow-day/backups/`). Original note: **History rewrite APPROVED by the owner (12-22):** replace the old personal address in every commit with the
  project address now in the repo config (author and committer; also the GitHub no-reply commits made in
  between), across ALL local refs including agent branches, then force-push `main`. Only when no agent is
  running. Steps: bundle backup outside the repo → rewrite (`git filter-branch --env-filter` over `--all`, or
  filter-repo) → check 0 commits carry the old address and trees are unchanged (`git diff` old tip vs new tip is
  empty) → force-push → re-verify from a fresh clone of GitHub. Pushes are HELD until then.
- **Plan numbering:** D68/D69/D72 name new packages W-30, W-31, W-32, but `plan/W-world-loop.md` already uses those
  numbers. When the town redesign is added to the master plan, give them the next free numbers and fix the
  decision rows.
- **Town layout design delivered** (`prototypes/town-layout/`, three options, recommendation A "Star Wreath"); costs
  are counted estimates, not measurements: grey-box walk on real Chromebooks comes before any art. Awaiting the
  owner's choice.
- **Old commit ids changed on 12-22 evening** (history rewrite). Any commit id written in notes or briefs before then
  no longer exists on GitHub; branch names and merge titles are unchanged.

- **First GitHub check run (12-23 04:19 UTC): green.** PHP 8.2 and 8.4 with MariaDB 11.8 pass. Smoke part 1 took
  8 m 48 s against a 10-minute limit (part 2: 3 m 39 s): rebalance the two halves in `tools/ci/smoke_part.py`.
  MySQL 8.4 (informational) fails at Migrate: read the annotation after the next push; the host's panel says
  "MySQL" but shared Hostinger plans normally run MariaDB: confirm the real version in phpMyAdmin.
- **MySQL 8.4 migrate error (from CI, 12-23):** `0001_init.sql failed part way: SQLSTATE[HY000] 1215 Cannot add foreign
  key constraint`. Likely a foreign key that points at a column without its own unique key (MySQL 8.4 refuses that by
  default, `restrict_fk_on_non_standard_key`; MariaDB allows it) or a type/collation mismatch. Fix only matters if the
  host turns out to be MySQL: waiting for the owner's phpMyAdmin "Server version" line. Nothing is deployed, so
  0001 may still be corrected in place.
- **Server tests depend on a clean database:** `run.php` fails (`schema_test`, `sign_in_test`) after the teacher page's
  browser test has used the same instance (stale `audit_log` rows). Make the tests independent of earlier use (P-15).
- **Host database confirmed by the owner (12-23): MariaDB 12.3.4** (the panel calls it MySQL). Local and CI tests ran on
  11.8; a 12.3 CI job was added as informational: make it required once green. The MySQL 8.4 foreign-key error is
  therefore NOT a pilot blocker (keep the job informational; fix when cheap). One staging database exists, empty.
- **Host facts from the owner (12-23):** PHP 8.3 (so the "host runs 8.2" lines in server docs are stale: correct them);
  MariaDB 12.3; SSH is available on the plan but switched off: the owner enables it at deploy time (non-standard
  port; the address and account ids stay out of the repo); two databases exist, live and staging, both empty, external
  connections off (good: only the site itself can reach them). GitHub secret protection and push protection are ON.
  Cron jobs: AVAILABLE (panel form; "PHP" kind = fixed `/usr/bin/php /home/<account>/` prefix + a path the owner types + five schedule drop-downs; "Custom" kind = free command). Still unknown: trigger rights for the database users.
- **Google Cloud project:** the owner could not create one yet (creation did not go through). If he was signed in with
  the school account, the district may block project creation: use a personal or business Google account instead.
  Needed about a week before the pilot; nothing built depends on it until real sign-in is tried.
- **Safety gate package (P-15) built, in review.** After it merges: the cloud-saves package must add its expectation rows
  (`server/tests/gate/expect/sync.php`), its tables in `server/bin/data/map.php`, their 90-day nightly clean-up and a
  `sync_body()` for the load test: the gate and the delete test stay red until the first two exist. Owner screens
  (approve teachers, the school's `student` rule) are still not on `main` and are needed before Jan 4.
- **Possible flaky gate stage:** the P-15 builder saw `npm run verify` fail once on a skating payout and pass on rerun
  (on `main`'s payout code; the payout package in fix round replaces it). If it shows again after that merges, trace it.
- **Teacher web app merged (12-23).** Not wired yet: `liveFacts()` (the "Coming soon" column) waits for
  `GET /api/v1/teacher/classes/{cid}/live` from the cloud-saves package. The server's focus-limit message still says
  "reading skills": change to "ELA skills" (D76) in the settings code. The page half of picture login must show: locked
  badge, Unlock, Unlock all, wrong tries since the card was made.
- **Cloud saves, server half built (in security review).** Its requests: add `tools/export_payouts.py --check` to
  `tests/verify.mjs`; add town and bonus payouts to `tests/payouts.json`; the privacy pages must say that a flagged
  event can hold a question's words for 90 days; the owner page should list flagged coin events; the nightly job must
  call `Sync\Retention::purge` (never before 90 days). Not built there: answer implausibility flags, Santa's
  10-minute spacing on the server, ownership check of equipped items.
- **Picture login review (12-23):** fix round sent (right codes and pictures never rate-limited; unlock and unlock-all;
  wrong tries visible; archive/remove end sessions). Later idea, not built: count wrong tries from networks the class
  has never used separately, so an outsider with the code can only block sign-in from outside school.
- **Payout rule:** struggling honest child lands at 66-67% of a typical child's coins (target lowered to 65%: skill
  matters by the owner's design). A fishing round stalled three times in early test runs, cause unknown, not seen since.
- **A second flaky gate stage:** the picture-login builder saw `npm run verify` fail once on a "cocoa geometry leak" and
  pass on re-run, with no game files changed. Together with the skating payout flake this needs tracing once the
  memory-leak and payout packages are merged (is the leak check racing a late texture or geometry release?).
- **Picture login requests:** the nightly job must expire `rate_limits` rows by `window_start`; `security.html` still
  says pictures are not scrambled (they are encrypted now).
- **Save safety limits to remember:** an old-version tab's own award is lost if no open tab knows all newer changes; a tab
  showing the "refresh" card drops its unwritten changes. `ui.js:1020` and `town.js:4370` still say "not enough" when
  storage is full (the toast is replaced, the town's spoken line is not).
- **Santa fix round done (12-23), waits for the save-safety merge.** Still open after it merges: presents wait 3
  minutes anywhere on today's map (the owner's "fixed clearings, 2 minutes" is for the NEW town, D77); shop items still
  mention Santa when Santa is off; all new spoken lines need recording (Santa and mail-plane versions); a device clock
  once set far ahead leaves ornaments only until that date (server ledger is the real cap).
- **Cloud saves review (12-23):** fix round sent (six items). In shadow mode a child with developer tools can still give
  themselves coins that a new device loads: accepted for the pilot because pilot accounts reset (D80).
- **MySQL 8.4 error 1215, likely cause:** `class_staff.fk_class_staff_class` and `enrollments.fk_enr_user`: CASCADE on
  the base column of a STORED generated column.
- **Third flaky sighting:** a software-drawing `npm run verify` failed once on bakery ("3 more geometries"), passed alone.
  Same family as the cocoa one: the leak check, not the games, is the suspect.
- **K level (D85/D86) and the wider first-time sequence (D84)** need package numbers in the master plan (fresh numbers:
  W-30..32 are taken). Research on phoneme clips: `22-phoneme-audio-sources.md` when the agent reports.
- **Letter-sound recordings (D86):** the owner records on 12-24 following `23-phoneme-recording-plan.md` (four long
  files with spoken item codes; raw files to `/run/media/superinodez/SSD1/snow-day/audio-inbox/`, never the repo). To
  build when they arrive: a cutter (split on silence, map to codes in order, pick the best of three takes, match
  loudness by ear-safe peak/RMS rules, 50 ms pads, 5-10 ms fades), and a review page that plays every clip with
  OK / redo marks. Wrong clips get re-recorded with the same set-up.
- **Owner page built (12-23), in review.** Server calls it asks for (queue a small server builder when a slot frees; each
  new route also needs a safety-gate expectation row): `PUT /owner/flags` to accept `parent_approval` (NEEDED FOR THE
  PILOT since parents are in it, D79; until then the owner would have to run `flags.php parent_approval on` on the
  host), `earn_rate`, `teacher_gift_week`, `student_gift_week`, with `GET` returning them; `GET /owner/summary`
  (counts); `GET /owner/teacher-codes/refused`; `PATCH /owner/domain-rules/{rule}` (edit in one step instead of
  remove-then-add); `dev-router.php` to serve `/teach/owner/` (and `/legal/*`); `tools/make_web.py` to ship `teach/`.
- **Save safety merged (12-23).** Known limit: an ordinary mid-game award in a visible tab can be lost if the tab
  crashes within about 2 s (end-of-game awards, purchases, golden snowflakes and hidden tabs write at once).
- **For the queued owner-server job (D87):** widen the generic student rule from "`student`/`students` as a whole part of
  the domain" to "the domain contains `student`" (still Google-vouched domains only, never gmail.com), with tests for
  `students-school.example`, `k12student.school.example`, and non-matches; and let the owner flip `student_signup`
  between `pilot` and `open` with a plain-words warning (already in `PUT /owner/flags`).
- **For the queued owner-server job and the owner page fix round (D88):** owner-entered staff domains that approve
  teachers automatically (exact domain only; student entries win; Workspace domains only; logged; listed as "joined
  automatically" with suspend). Page: on the school screen, two plain questions: "What comes after the @ for your
  students?" and "What comes after the @ for your teachers and staff? (they become teachers without waiting for you)".
- **D89 follow-up (queue after P-11 and the picture pages merge; server part needs a Fable security review):**
  (a) server: every enrolled child has a picture-login entry, including children who joined with Google (teacher can
  print a card for anyone); (b) server: `link Google to this child` call, started from a picture session or by the
  teacher, one Google identity per child, refused when the identity already belongs to another account, logged,
  undoable by the teacher, sealed address only; think about account-takeover (a classmate who knows the pictures must
  not be able to tie THEIR Google account to someone else's house without the teacher seeing it: suggest the teacher
  approves each link, or links are only allowed when the Google account's domain matches a student ending); (c) game:
  an "Add Google sign-in" button for picture-login children (P-11 screens); (d) teacher page: shows which children
  have Google, pictures, or both, with "undo link".
- **From the P-11 builder (in-game sign-in screens, 12-23):**
  - **F-19 account saves must:** take over the local `acct-<id>` profiles; keep them out of backups; clear
    unreadable-save copies at sign-out. Until F-19 merges, accounts stay OFF for real children ("Not you?" erases a
    device-only save; the title's "saved to your school account" is not yet true).
  - **P-13 settings:** only the appearance grade, subjects and supports from `/me/config` are applied today; question
    grades and all other class settings are not.
  - **Server (small job):** a call that returns a class's display name for a valid class code BEFORE joining, so a
    first join can confirm "Join Mrs K's class?" (rate-limited like the roster names call; nothing for a wrong code).
  - **Tools:** `make_web.py` must ship `legal/` and `teach/img/pictures/` (the owner-server builder is shipping
    `teach/`; check it covers these); `shot.py` should ignore `/api/` 404s.
  - Pictures are sent only on "Go" (also for 3), so Undo works on the last one; `INTERFACE` says after the third:
    update the interface note if the reviewer agrees.
  - Not verified anywhere yet: the real Google button (look, popup-close detection), a real Chromebook, screen readers;
    one-switch users cannot press Google's own button.
- **Santa / mail plane lines that still need a recorded or generated voice (from the W-05 builder, 12-23; amounts vary
  by grade):** Santa: "Santa dropped three presents. Pick one!" / "A present is waiting by your door!" / "A present
  from Santa! Plus 5 coins!" / "A shiny ornament from Santa!" / "Santa has a question for you!" / "A present is waiting
  for you! Say Open your present." Mail plane: "Look up! The mail plane is flying overhead!" / "The mail plane dropped
  three supply packages. Pick one!" / "A supply package is waiting by your door!" / "A supply package from the mail
  plane! Plus 5 coins!" / "A letter with a pretty stamp from the mail plane!" / "The mail plane has a question for
  you!" / "A supply package is waiting for you! Say Open your package." Both: "Get it right for 20 coins more!" /
  "Say yes, or no thanks." / "Great thinking! Plus 20 coins!" / "Great thinking!" / "You keep your 5 coins!"
  Already recorded: "Look up! Santa's sleigh is flying overhead!"
- **Santa off (W-05):** renamed in words only: Santa hat → Red pom-pom hat; Santa coat → Red winter coat; Inflatable
  Santa → Giant Inflatable Winter Friend; Mini Rudolph: blurb only. The MODELS still look like Santa items: art work.
- **D93 gifts:** the owner-server switch `student_gift_week` (0-3) no longer fits; reshape to "coin gift 5, once per
  classmate per week" and "2 small cosmetic items per week" when gifting is built (W package), default ON.
- **P-15 builder's requests (12-23):** privacy pages must mention exports (kept 30 days) and pre-restore copies (7 days);
  cloud saves needs `expect/sync.php`, map entries, `Sync\Retention::purge` in `Nightly.php` and `sync_body()`; the gate
  stays red until every new call or reply field has its row (owner-server rows: owner-only GET summary, auto-joined,
  teacher-codes/refused; `owner!` PATCH domain-rules/{rule}; new tables `domain_rule_approves`, `auto_approvals`).
- **Owner-server builder (12-23):** `schema_test.php` fails when run after `test_teach.py` (audit rows left behind): a
  test-order problem to fix; `parent_approval` is now the strings "on"/"off"; a student ending on a Workspace name beats
  staff sub-domains; adults already waiting stay waiting when a staff ending is added.
- **D89/D94 server job built (12-23), calls** (T = `/teacher/classes/{cid}`, S = `T/students/{sid}`): `POST /me/class/look
  {code}` → `{class:{name}}`; `POST T/roster/give-all` → `{code, made:[id], cards}`; `GET T/roster` adds `no_card:[id]`,
  class adds `google_waiting`; `GET|POST|DELETE /me/google-link`; `GET T/google-links`; `POST S/google-link`;
  `POST S/google-link/{request}/approve|refuse`; `DELETE S/google-link`; `GET /owner/google-links` + approve/refuse/delete.
  Trap to explain in the UI: a Google account that already signed in on its own (even empty) cannot be added; after an
  undo, a school account's next sign-in makes a new empty player. Teacher page and owner page need screens for pending
  links (not built). The dashboard tour (D90) should cover it.


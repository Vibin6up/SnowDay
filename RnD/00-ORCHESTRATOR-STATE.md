# Orchestrator state (saved 2026-12-23 about 08:20 UTC, before the owner compacts the session)

Read this first after a compaction. It says what is running, what to do when each agent reports, and what is queued.
Standing rules are in memory (`project_snowday_swarm_rules.md`) and in `00-BUILD-BRIEF.md` / `00-REVIEW-BRIEF.md`.

## Rules in force
- At most 8 agents alive. No idle slots: refill a freed slot in the same turn. Stop new launches at **95%** weekly usage (owner raised it from 90% on 12-23: "Push to 95% usage before stopping gracefully")
  (last reading 12-23 08:15 UTC: 78% all models, 81% Fable; resets 12-25 20:00 UTC). Prefer Opus or Sonnet for new launches; Fable
  only for security reviews of accounts, coins and children's data. **Builders are Opus 5.6 (or Fable) by default;
  Sonnet only for builds I judge truly mundane (owner, 12-23).**
- Authorised to BUILD: quick fixes and the sign-in / pilot slice only (pilot January 4). Everything else is
  design and decisions until the owner directs.
- **Agents never end their turn to wait** (wait script `~/.cache/snowday-tools/waitfor`; rule is in both briefs).
  Every new agent prompt must say: read the brief including the section "Never end your turn to wait".
  If a "waiting on its own background work" notice still arrives: do not write the owner a status line for it;
  resend the rule to that agent. Monitor with `~/.cache/snowday-tools/wakecount` at every usage check (baseline:
  75 genuine notices before the fix at 12-23 06:20 UTC, 2 since — both were reviewers reporting while a child process was
  still exiting; the brief now says all processes must have exited first. Earlier figures 168, 54 and 27 were miscounts;
  the counter now also counts notices that arrive mid-turn and names the agent) and report the "since the fix" number
  to the owner with each usage reading.
- **GPU back ON for all agents (owner, 12-23 after the compaction: 'you may use the gpu again as needed for all agents').** The switch file `~/.cache/snowday-tools/gpu-off` was deleted. If he asks for the card again: recreate that file and stop any test browser of ours still on the card.
- Hermes (the owner's bot on the GPU) is back ON from 12-23: timing checks may flake on the graphics launcher; rerun on software drawing before calling a failure.
- **TMPDIR must be SHORT (found 12-23):** a socket path may be at most 108 characters, so `TMPDIR` under `agent-tmp/` or the scratchpad makes browsers fail ('Chrome instance exited') and the dev database stop. Agents and I use `TMPDIR=/var/tmp/sd-<max 8 chars>` (disk, swept by tmpsweep; NOT under the home folder: the dev database refuses a temp folder there); clones and logs stay in `agent-tmp/`. Both briefs carry the correction.
- **Memory hygiene (owner, 12-23):** agents keep clones/profiles on the SSD (`agent-tmp/<own folder>`, `TMPDIR` set; rule is in both briefs) and delete their folder at the end. Backstop: `~/.cache/snowday-tools/tmpsweep --loop 600` runs detached (pid in `tmpsweep.pid`, one line per sweep in `tmpsweep.log`); restart it after a reboot. `tmpsweep --scratch` also clears big stale scratch folders: run it by hand at quiet moments only. Glance at `tail -1 tmpsweep.log` at each usage check; do not poll it.
- Graphics-card launcher for agents: `export CHROME=$HOME/.cache/snowday-tools/chrome-gpu`.
- Merges: `git merge --no-ff` into `main`, verify from a fresh clone (`npm run verify`; server:
  `SNOWDAY_DEV_NAME=<name> python3 server/dev.py up|seed|check|down`, `php server/tests/run.php`; `tools/test_teach.py`;
  `python3 tools/ci/secret_scan.py`), then push. Sync outer `RnD/` into the repo with the rsync line used before
  (excludes `harness/08/dump/`, `__pycache__/`, `*.out`, harness images and blend files).
- Privacy: the repo is public. Never write a real person's email, the school's domain, the host's address or the
  database names in any file. The owner's commit address is in the repo config only.

## State of `main`
`main` = GitHub = the commit that adds this file (after `3b79f28`). 29 packages merged; newest: W-05 Santa (`af81210`).
CI: the host's pair (PHP 8.3 + MariaDB 12.3) is a required job. MySQL 8.4 informational job fails at migrate (1215).
Known flaky checks on `main`: skating payout (about 1 run in 8; G-01 replaces that code) and the leak check on the
graphics launcher (F-12's stricter check replaces it).

**Merge order to respect when the fix rounds report** (each: my own fresh-clone check, `--no-ff`, push):
1. P-16 owner SERVER (then send final names to the page builder, who reruns `test_owner.py` on the real server) →
   P-16 owner PAGE. 2. P-07 picture PAGES (then P-11 takes `main`'s drawings). 3. P-11 sign-in screens (accounts stay OFF).
4. P-09 cloud saves. 5. P-15 safety gate — then add gate/map/nightly rows for P-09, owner-server and the Google-link job
(the P-15 builder's report gives the one-step procedure). 6. D89/D94 Google-link server job after its Fable review and
after owner-server (needs `legal/data-columns.csv` + `SCHEMA.md` rows first). 7. G-01, F-12 are independent of the above
(F-12 and P-15 both touch `.github/workflows/ci.yml`: merge one, then merge `main` into the other).
After those: dashboard tour (D90), P-13, P-10, F-19, teacher/owner pages for pending Google links, D94 approve-waiting UI.

## Agents in flight (updated 12-23 ~10:00 UTC, after the fourth question round; 8 running)
`main` = GitHub = `09e8c3f` + (pending, see below). Usage 84% all models / 85% Fable at 10:00 UTC (stop line 95%;
resets 12-25 20:00 UTC). Wasted wake-ups since the fix: 3 (third: the clip-cutter builder reported while a child process
was still exiting). GPU in use by all test browsers. Temp rule: `TMPDIR=/var/tmp/sd-<max 8 chars>`.

| Agent | Branch | Doing | When it reports |
|---|---|---|---|
| G-01 payout builder `ab480a21e6a481801` | `worktree-agent-ab480a21e6a481801` | fix round 4 (studio pay, saved guard, sled/delivery, skating 4 s) | my ratio-table check + fresh clone, short Opus look at studio, merge; then P-13 and P-10 (both touch `questions.js`) |
| P-11 sign-in screens `a172d254c3c0d7cd1` | `worktree-agent-a172d254c3c0d7cd1` | fix round (15 items); told to take `main`'s drawings and check the release build | my check of the must-fix items, merge with accounts OFF |
| P-15 safety gate `a8144e7951b08c5ba` | `worktree-agent-a8144e7951b08c5ba` | fix round 2 (9 items) | I reproduce the 2037 two-run case; merge; then gate/map/nightly rows for P-09, owner server, Google link (`remove-empty` must be in the deletion log) |
| P-16 owner PAGE `a72307d756fad6cc6` | `worktree-agent-a72307d756fad6cc6` | finishing against the real server; D94 waiting list; gift switches; `test_teach.py` sliding-panel wait | fresh-clone check, merge, send owner 4 screenshots |
| K level core set L-37 `ac02ff907bae427d9` | its worktree branch | Opus build (D97, D105, D106: computer voice for words, auto-speak, touch + Safari, practice weighted to missed sounds) | Opus content review; add script/style lines at merge; then teacher screens offer K + server setting |
| First-time tutorial W-12 `acd3f8d889aa9912c` | its worktree branch | Opus build (D84, D97, D105) | Opus review with a non-reader's eyes; add start-up lines; class switch on server + teacher page |
| Dashboard tour P-50 `a5ca4169fed5f1a4c` | its worktree branch | Opus build (D90); migration `0008_tour_seen.sql` | fresh-clone check, short review, merge, screenshots to owner |
| F-19 account saves `ab276a578c1f0f8cf` | its worktree branch | Opus build of the game-side sync (depends on G-01 and P-11 branches) | **Fable security review**, then merge; only then may accounts be ON for real children |

**PENDING IN THE MAIN CHECKOUT (do this first after a compaction):** `main` has an UNCOMMITTED merge of the Google-link
branch `worktree-agent-ae71cae0b8b6706a2` (fix round done: 10 items; `server/SCHEMA.md` conflict resolved to "27 tables";
`server/words.json` checked). A background test run on that tree writes to `/var/tmp/sd-orch/` (`run1.out`, `run2.out`,
`check.out`, `race1.out`, `race7.out`, `take.out`, `legal.out`). If server tests exit 0 twice, the race scripts show 0
live sessions and the legal check exits 0: `git commit` the merge (message "Merge D89/D94 picture login for every child
and Google link, security fix round"), secret scan, push. If not: `git merge --abort` and send the failure to the builder.
Do NOT rsync `RnD/` into the repo or commit anything else until that merge is committed or aborted.
Then: write `reviews/D89-link-security-review-1.md` from the reviewer's report (in the transcript), sync RnD, push.

Merged today (all after my own fresh-clone checks): F-12 `5d55cf3`; P-07 picture pages + clip cutter `ffa486c`;
F-04 release pipeline `711d495`; P-16 owner server `755f55d` (build-script conflict resolved: ship teach, legal, api;
three school-only legal files stay out); P-09 cloud saves `09e8c3f` (flags conflict resolved; words list refreshed).
Follow-ups noted by builders: `gift` → "shovel" in `Pictures.php` and `INTERFACE.md`, then drop the exception in
`test_pictures.py`; the gifts package must change `student_gift_week_totals` (still refuses more than 3) and the class
setting `studentGifts` default (D93 says on); `server/README.md` and cron must use `snowday-app-<version>` /
`snowday-run.php` after F-04, and `tools/release/ci-job.yml.txt` holds the CI job text to add; the seven `legal/` pages
still contain `<mark>` blanks; practice and real sites need separate app folders; day coin total column not widened
(needs a migration); P-09 gate rows are listed in its report (in the transcript); pet names from a list (D104).
Screens to build for the Google link (after merge): game "Add Google sign-in"; teacher page pending links with
approve / refuse / undo and the "remove empty account and link" question; owner `remove-empty`. Call names are in the
link builder's report (transcript) and `server/INTERFACE.md`.
Next to launch when a slot frees: P-13 + P-10 (after G-01), teacher settings follow-up (K as a question grade, tutorial
class switch, "tap to hear"), Google-link screens, F-06 crash safety, F-05 address move (D98: forward only on the owner's
switch), a Safari/touch checklist for the owner's Apple test (D106), pet-name list (D104).
Housekeeping open: 12 contradictions in `24-PLAN-HOUSEKEEPING-12-23.md` (several now answered by D97-D106: update
plan text); pacing tables still use a 100 weekly bonus (D81 says 150); `/var/tmp` holds 14 GB of old stopped dev
databases (disk, not memory; delete stale `snowday-dev-1000/<name>` folders at a quiet moment); the empty folder
`t` at the top of SSD1 is mine and the safety check will not let me remove it (told the owner).

## Queued, start when a slot frees (in this order)
1b. **Teacher AND parent dashboard guided tour (D90)**, Opus builder: start once the picture-login pages AND the owner page have merged
   (it touches `teach/` and spotlights those screens; one owner per file). New lazy module + sample class + `staff_prefs`
   'tour seen' flag on the server (small migration) + test that every step's target exists. Pilot teachers need it by Jan 4.
1c. D89/D94 server job: BUILT on `worktree-agent-ae71cae0b8b6706a2` (builder `ae71cae0b8b6706a2`, `f14f8b4`, migration `0007_link_google.sql`); **Fable security review running** (reviewer `a96f8f45c7328ec53`, scripts to `harness/phase2/D89-link/review1/`). Needs before merge: `legal/data-columns.csv` rows for all 14 `google_links` columns + `SCHEMA.md` row (CI legal check fails until then); gate rows; map entry; `GoogleLink::tidy($db,1000)` in the nightly job; after the owner-server merge `GoogleLink::kind()` should use `SchoolDomain::isStudent`. Then: P-11 builder adds the 'Add Google sign-in' button; teacher page shows pending links (new small page job).
2. P-13 hidden question level in the game (after G-01 merges; touches `js/core/questions.js`).
3. P-10 answer logging and F-19 account saves / `js/core/net.js` (after P-09 merges).
4. Letter-sound clip cutter and review page (when the owner's recordings arrive in
   `/run/media/superinodez/SSD1/snow-day/audio-inbox/`; plan: `23-phoneme-recording-plan.md`). No ffmpeg on this PC:
   use Python.
5. Then: F-06 crash safety, Q-01 test driver, F-04/F-05/F-09, G-37, G-31, G-05, W-03, W-08, A-06, L-06.
6. Plan housekeeping (no agent needed): give package numbers to the K level (D85, D86), the wider first-time
   sequence (D84), the town work (D74, D77), and update `21-REVIEW-BULLETS.md` section 22 with today's answers.

## Decisions made 12-23 (all in `00-DECISIONS.md`, D76 to D96)
D76-D88: see the file (teacher wording, town, Santa, pictures 3/4, pilot resets, auto level, weekly bonus 150, sound,
headphones, first-time sequence, K level, letter sounds, student filter, automatic teacher domains).
D89 every child has a picture login; Google can be tied to it, teacher approves. D90 guided dashboard tour for teachers
and parents (agreed design; build for the pilot). D91 shared snowball: Untimed left out, second try counts half.
D92 badges by improvement; bigger rewards (roof family, snow-fort walls, 5-10 house themes). D93/D95 gifts: on by
default, 5 coins from the giver once per classmate per week, 2 bought cosmetic items a week, no pets/vehicles.
D94 approve already-waiting teachers on adding a staff ending; "Join …'s class?"; family page hides question grade;
no history rewrite for old voice clips. D96 house themes chosen (+ wacky: aquarium, cat, dog, and my picks: snow
globe, rocket) — animated, never hiding the child's decorations; art rebuild, not pilot work.
Standing rule changes 12-23: stop line 95% (was 90%); builders Opus by default, Sonnet only if mundane; GPU back on
for all agents (switch file `~/.cache/snowday-tools/gpu-off` removed 12-23); keep test files off
`/tmp` (SSD `agent-tmp/`, sweeper running).

## Waiting on the owner
- Records the letter sounds on 12-24 with a helper session (plan pushed to GitHub).
- Google Cloud project (try a non-school account), about a week before the pilot.
- Creates the privacy contact mailbox; reads and approves the privacy pages when sent.
- Names the pilot teachers; Chromebook rehearsal with a checklist once the slice is merged.
- Deploy day: enable SSH, enter database passwords and school domains on the host, add the cron job.
- Not asked again unless he raises it: build short versions of the K level and the tutorial before the pilot, or after
  (current default: after, so sign-in, saves and the safety gate come first).
- Host facts known: PHP 8.3, MariaDB 12.3, SSH available (off), cron available (panel form), two empty databases,
  GitHub push protection on. Hermes (his bot on the GPU) is off; he turns it back on himself.


## Update 12-23 ~11:00 UTC (after compaction)
- **Google link merged and pushed: `main` = `412acd8`.** My merged-tree run: server tests 0, 0; check 0; undo race 0/150 and 0/150; legal 0; scan 0. Review write-up `reviews/D89-link-security-review-1.md`. Nothing uncommitted in the main checkout now.
- **K level L-37 builder finished** (`ac02ff907bae427d9`, commit `4e3eef1`, branch `worktree-agent-ac02ff907bae427d9`; contains the payout branch, so it merges AFTER G-01). Needs: server + teacher screens accept "K" (store 0, widen 1-5 checks, ten skills in the catalogue, sync `player.practice`), class setting `questionVoice` auto/tap, approved clips in `assets/audio/phonemes/index.json` (mp3, new file name when replaced). Shapes thin (9). Opus content review launched; it writes `reviews/L-37-k-level-review-1.md`.
- Usage 85% / 85% (stop 95%). Wasted wake-ups since the fix: 3. My check clones in `agent-tmp/orch-*` deleted.
- ~12:30 UTC. **Finished builders:** G-01 round 4 (`36ad51e`; my check `agent-tmp/orch-g01.sh` → `orch-g01.log`; merge if all exit 0; no fifth review), P-11 fix round (`0e8a4f8`; my check `orch-p11.sh` → `orch-p11.log`; merge after G-01; the F-19 Fable security review covers these screens), W-12 tutorial (`e79fbca`, branch `worktree-agent-acd3f8d889aa9912c`; Opus review running, writes `reviews/W-12-first-run-tutorial-review-1.md`; at merge run `export_words.py`), P-50 tour (`32f8abc`, branch `worktree-agent-a5ca4169fed5f1a4c`, migration 0008; Opus review running, writes `reviews/P-50-dashboard-tour-review-1.md`; owner screenshots in its worktree `shots/review/P-50-for-owner/`, copy before removing the worktree).
- **K level:** review 1 = PASS WITH FIXES (11 findings, 4 must-fix); builder `ac02ff907bae427d9` resumed for the fix round.
- **New builders:** K + pilot class settings (server + teacher settings; migration 0009 if needed), P-25 report numbers (server only; migration 0010 if needed).
- **Main has one failing local gate:** `tools/test_pictures.py` exits 1 since the Google-link merge (lines 304-308 expect "Picture card not available yet" for a child with Google; D89 gives every child a card). Not in CI. Fix it inside the Google-link teacher screens package (next launch: teacher pending-links approve/refuse/undo, "remove empty account and link" confirm, sentence that new cards do not sign out a wrongly approved Google account; base on main, do not move controls the tour points at).
- Still queued: P-13 + P-10 (after G-01 and K merge; P-10 needs F-19's queue), report screens P-26 to P-28 (after P-25), game "Add Google sign-in" (after P-11/F-19 merge), F-06, F-05, pet-name list, gifts package, owner `remove-empty` button, CI job from `tools/release/ci-job.yml.txt`, add `test_tour.py` to CI.

## Update 12-23 ~16:30 UTC
- **`main` = `b297e30`, pushed.** Merged today after my own checks: Google link `412acd8`, payout rule G-01 `6d5dc8a`, K level L-37 `5c26b11`, sign-in screens P-11 `23977ed`, K + pilot class settings `c3b2cac` (migration 0009), owner page P-16 `44df5d6`, release follow-up `b297e30`. Nothing uncommitted in the main checkout. RnD edits since `f930093` (this file, reviews, audit 25, checklist 26) NOT yet synced into the repo.
- **Usage 92% all / 87% Fable at ~15:45 UTC** (stop line 95%; reset 12-25 20:00 UTC). At 95%: launch nothing, let agents finish, merge what passes, report in. Wasted wake-ups since the fix: 3.
- **After EVERY merge:** run every `tools/export_*.py` (words, payouts, once, catalog) and commit the result, or `run.php` fails with "payouts.json is out of date".
- **Agents in flight (8):**
  - P-15 safety gate `a8144e7951b08c5ba` final short round (merge main, add gate rows, how-to note). After it merges, every server merge needs gate rows (tour 0008, reports 0010, link screens, F-19).
  - F-19 account saves `ab276a578c1f0f8cf` round 2 "connect it" (hooks into account.js, config.qs, questionVoice, skill history/refresher sync, 14-day rule, `picked`, maybe pet-name list). Then **Fable security review** (covers the sign-in screens too) before accounts go on.
  - Google-link teacher screens `a6ad210df357a485e` (also repairs `tools/test_pictures.py`, gift→shovel label, `EmptyPlayer::remove` deletions.log).
  - Dashboard tour P-50 `a5ca4169fed5f1a4c` fix round 1 (auto-start on first visit, sample class must not change real "Hide names"). After merges that change teach/ pages run `python3 tools/test_tour.py write-sample`.
  - Flaky tests `a1740a4f7d03e0cff` round 2 (bakery leak, merge main; round 1 found a REAL leak in delivery + sled, rate-limit clock hold, order fix; commits 70ac40e, 9dcb0b9).
  - Apple/touch fixes `a22d987a701b53de1` (audio resume, speech unlock, whiteboard lookbehind, login pictures on upright phone, bakery/beat studio sideways). Audit: `25-apple-touch-readiness-audit.md`; owner checklist `26-owner-apple-checklist.md` (update after fixes).
  - Report screens P-26..P-28 `aa075acca3bb31d76` on top of report server branch `worktree-agent-aed2778eecf3cb303` (`0728a78`, migration 0010, NOT merged: needs Fable security review; rerun `seed-reports` after merge; K child seeded on grade 1).
  - F-06 crash safety `ab040dc38f320e8f6`.
- **Waiting for my check/merge:** tutorial W-12 fix round (`a34dd92`, branch `worktree-agent-acd3f8d889aa9912c`; check `agent-tmp/orch-tut.sh` → `orch-tut.log` running).
- **Follow-ups not yet assigned:** cloud saves cost ~16 queries per sync (budget 8) → P-09 builder `ab158743d5e416ec2`; `teach/js/words.js:59` still says "Up to three small gifts a week" (D93) + gifts package; P-13/P-10 remainder after F-19; game "Add Google sign-in" button; F-05 address move; owner `remove-empty` button; add `test_tour.py`/`test_firstrun.py`/`test_k_level.py` to CI if not there; send owner the tour screenshots (after tour fix round) and link/report screenshots.
- Owner already has: owner page screenshots (sent 12-23).

## Update 12-23, after the owner reset usage to 0% (read THIS section first after compaction)
- Owner: "We've reset back to 0 usage - continue with the work but maintain strict token efficiency." Usage 0%/0%; next weekly reset 12-25 20:00 UTC; stop line still 95%. Efficiency habits: one combined check for several branches, briefs point at plan sections, reviewers write their own review file, skip re-reviews when each must-fix has a test, Sonnet for mundane builds, ask for a compact when my context passes ~70%.
- **`main` = `9a7a49e` pushed** (adds P-15 safety gate on top of `b297e30`). Since the gate merged, EVERY server merge needs gate rows: how-to at the top of `server/tests/gate/expect/README.md`. After every merge run every `tools/export_*.py` and commit.
- **Ready, waiting for my combined check** (`agent-tmp/orch-int.sh` → `orch-int.log`, background task; it waits for `orch-fl.log` ALLDONE, then tests main + four branches together): tutorial W-12 `worktree-agent-acd3f8d889aa9912c` (`a34dd92`; its own check passed all gates), flaky tests + delivery/sled leak `worktree-agent-a1740a4f7d03e0cff` (`084ed0d`), Apple fixes `worktree-agent-a22d987a701b53de1` (`d6ef0d8`, contains the tutorial), crash safety F-06 `worktree-agent-ab040dc38f320e8f6` (`487e2e9`). If `orch-int.log` shows every gate exit 0: in the main checkout merge the four `--no-ff` in that order (regenerate data files on a `server/*.json` conflict), push. If a gate fails: read `agent-tmp/orch-int-<gate>.out`/`.first`, find the branch, send it back.
- F-06 left lines for owners: `if (SD.Diag) SD.Diag.soft("audio unlock", e)` at `audio.js` 80, 88, 93, 94; "save" at `save.js` 689, 737, 955, 1009, 1012; `tts.js` 49, 229, 506. `tools/test_crash.py` is not in default verify (`verify -- all`).
- **Agents in flight (8):**
  - F-19 account saves round 2 `ab276a578c1f0f8cf` (connect sign-in/sync/settings; told about gate rows). Next: **Fable security review of F-19 + sign-in screens**, then accounts may go on.
  - Google-link teacher screens `a6ad210df357a485e` (repairs `test_pictures.py`; `EmptyPlayer::remove` deletions.log; gate rows).
  - Tour P-50 `a5ca4169fed5f1a4c` final round (gate rows for `/me/tour` + `staff_tour`, `write-sample`). Then my check (`agent-tmp/orch-tour.sh` exists; it waits on `orch-fl.log`) and merge; send owner the refreshed screenshots from its worktree `shots/review/P-50-for-owner/`.
  - Reports security review (Fable) `ad7bca26185445e1c` → `reviews/P-25-reports-security-review-1.md`; fixes go to server builder `aed2778eecf3cb303` (`0728a78`, migration 0010) and screens builder `aa075acca3bb31d76` (`0195c43`); both need gate rows; rerun `seed-reports` after merge.
  - NEW: A-05 character quick fixes `aeb7a951e9e2dac68` (Opus; hair × headwear × grade sizes; owner pictures in `shots/review/A-05-for-owner/`).
  - NEW: L-10 workspace first version `af7d828357fe36492` (Opus; the owner's whiteboard request; `tools/test_workspace.py`; pictures in `shots/review/L-10-for-owner/`).
  - NEW: G-31 snowball honest rules `a55357b993aef5ca1` (Opus).
  - NEW: G-37 fishing + G-46 studio `a0be6780587ca5401` (Sonnet, two commits).
- **Next launches when slots free** (from the plan's waves 3-9, not yet built; pick ones whose files are free): G-28 sled, Q-04 friendly "no 3D / browser too old" screens (after crash safety merges; matters for old iPads), W-01 yard decorations really appear, W-03, G-05, L-06, G-15, G-21, Q-01, Q-02, Q-03, F-09, F-05 (D98), L-08, L-14, L-16, F-14, F-15, G-56, A-06, A-10, Q-22 pilot checklist; P-13/P-10 remainder and the game's "Add Google sign-in" button after F-19; P-09 query count (16 vs 8) to `ab158743d5e416ec2` after F-19; gifts wording `teach/js/words.js:59` (D93).
- For the owner, open: create the `privacy@` mailbox (the privacy page contact is still blank); practice deploy 12-29 to 12-31; his real-device Apple test with `26-owner-apple-checklist.md`; Google Cloud project about a week before pilot; send him tour, link-screen, A-05 and L-10 pictures as they land. Sent already: owner page (4), report screens (4).
- **Pacing rule from the owner (12-23, after the reset):** "we should try to use roughly 2% usage per hour before the reset in 2 days so continue with token efficiency best practices and continue on with the work". So: aim for about 2 points an hour on the weekly meter until 12-25 20:00 UTC (8 Opus agents ran at about 2.4 an hour earlier today; keep slots full but prefer fewer, larger, well-briefed agents, Sonnet for mundane work, and check the meter about once an hour: if the hourly rise is well over 2, leave a slot or two empty; if well under, fill everything). He is away for a few hours.
- Since the last update: reports security review = PASS WITH FIXES (must-fix: `safe=1` single-child figures); the whole fix round (server + screens + gate rows + K seed) is with the screens builder `aa075acca3bb31d76`; merge ITS branch only. A-05 built (`5e65e16`, branch `worktree-agent-aeb7a951e9e2dac68`; needs `export_words.py` at merge; `tools/test_fit.py`); owner has 3 sheets. Flaky branch conflicts with main in `server/tests/classes/look_test.php`: builder `a1740a4f7d03e0cff` resolving. Combined check `agent-tmp/orch-int.sh` → `orch-int.log` now covers tutorial + Apple + crash safety + A-05 (branches acd3f…, a22d9…, ab040…, aeb7a…); merge those four in that order if all gates exit 0.
- Usage reading at the reset: 0% at about the time of the owner's message; take the next reading one hour later to measure the rate.

## SAVED FOR COMPACTION, 12-23 (the newest section; it overrides anything above that disagrees)
- `main` = `a498c37` pushed. Main checkout clean. Usage was reset to 0% today; pacing rule: about 2 points an hour until 12-25 20:00 UTC (check the meter about hourly; stop line 95%). Owner is away for a few hours.
- **My combined check is running** (background): `agent-tmp/orch-int.sh` → `agent-tmp/orch-int.log` (gate outputs `agent-tmp/orch-int-<gate>.out`, first failures `.first`). It tests main + four branches merged in this order: tutorial `worktree-agent-acd3f8d889aa9912c` (`a34dd92`), Apple fixes `worktree-agent-a22d987a701b53de1` (`d6ef0d8`), crash safety `worktree-agent-ab040dc38f320e8f6` (`487e2e9`), character fixes A-05 `worktree-agent-aeb7a951e9e2dac68` (`5e65e16`). When the log ends with ALLDONE and every gate says `exit 0` (a `first run exit 1` followed by `exit 0` = flaky, note which): in the main checkout `git merge --no-ff` each of the four in that order (on a `server/*.json` conflict run every `tools/export_*.py`, `git add server/*.json`, commit), run every `tools/export_*.py` once more and commit if anything changed, secret scan, push. Then delete `agent-tmp/orch-int/`. If a gate fails: read its `.out`, decide which branch, send it back to that builder (ids below).
- **Agents in flight (8):**
  1. Fable security review of account saves + sign-in screens `ac8ef30f7b1934cb2` → `reviews/F-19-accounts-security-review-1.md`. Fixes go to F-19 builder `ab276a578c1f0f8cf` (branch `worktree-agent-ab276a578c1f0f8cf`, `447bcd0`, round 2 done, all gates 0 by its report). After fixes: my check, merge, then accounts may be switched on for the pilot. Builder flagged readable question grades/standards kept on the device by older refresher/alert code (D60/D73): reviewer judges.
  2. Google-link teacher screens `a6ad210df357a485e` (repairs `tools/test_pictures.py`; `EmptyPlayer::remove` deletions.log; gate rows; owner pictures in its worktree `shots/review/links-for-owner/`).
  3. Tour P-50 final round `a5ca4169fed5f1a4c` (gate rows, `write-sample`). Then my check (`agent-tmp/orch-tour.sh`: remove its `until ... orch-fl.log` wait line first), merge, send owner refreshed pictures from its worktree `shots/review/P-50-for-owner/`.
  4. Reports fix round (server + screens) `aa075acca3bb31d76`; merge ITS branch only (contains report server `0728a78`); migration 0010; rerun `seed-reports` after merge.
  5. L-10 full-screen workspace `af7d828357fe36492` (owner's whiteboard request; pictures `shots/review/L-10-for-owner/`).
  6. G-31 snowball `a55357b993aef5ca1`.
  7. G-37 fishing + G-46 studio `a0be6780587ca5401` (Sonnet).
  8. Flaky tests + delivery/sled leak `a1740a4f7d03e0cff`: resolving a conflict with main in `server/tests/classes/look_test.php`; then my check and merge (no outside review planned).
- **Merge habits:** fresh-clone or combined check first; `--no-ff`; every `tools/export_*.py` after each merge; gate rows for every server change (`server/tests/gate/expect/README.md`); after teach/ page changes run `python3 tools/test_tour.py write-sample` once the tour is on main; secret scan; push; then sync RnD (rsync line in this file's header/summary) and push.
- **Next launches as slots free** (keep ~2 points/hour): Q-04 friendly "no 3D / browser too old" screens (after crash safety merges), G-28 sled, W-01, W-03, G-05, L-06, G-15, G-21, Q-01, Q-02, Q-03, F-09, F-05, L-08, L-14, L-16, F-14, F-15, G-56, A-06, A-10, Q-22; after F-19 merges: P-13/P-10 remainder (class settings such as `qCount` not applied yet; `picked` in in-world games untested), game "Add Google sign-in" button, P-09 query count (16 vs 8) → `ab158743d5e416ec2`, F-06's `SD.Diag.soft` lines in audio/save/tts; gifts wording `teach/js/words.js:59`.
- **Owner has seen:** owner page (4 pictures), report screens (4), character sheets (3). Still to send: tour, link screens, workspace, snowball/fishing/studio. Owner to do: `privacy@` mailbox (privacy page contact blank), practice deploy 12-29..31, Apple device test with `26-owner-apple-checklist.md`, Google Cloud project.
- Wasted wake-ups since the fix: 3 (unchanged). Sweeper loop running (`~/.cache/snowday-tools/tmpsweep.pid`).
- **CORRECTION to the section above (last thing before compaction):** A-05 conflicts with the Apple fixes in `js/games/bakery.js`, so the combined check was restarted WITHOUT A-05: it now tests main + tutorial + Apple fixes + crash safety (three branches: acd3f…, a22d9…, ab040…); merge those three in that order when `agent-tmp/orch-int.log` ends ALLDONE with every gate `exit 0`. A-05 builder `aeb7a951e9e2dac68` was sent back to merge the Apple branch and resolve `bakery.js`; it is the 9th agent only briefly (a short round; counts as in flight). After it reports: its own fresh-clone gates are enough if main already holds the three branches and its branch merges cleanly; then merge and push.
- G-37 fishing + G-46 studio DONE: branch `worktree-agent-a0be6780587ca5401` (commits `990f286`, `e9d5ae0`; payout tables unchanged; all gates 0 by its report). Not merged: after the tutorial/Apple/crash merge lands on main, send builder `a0be6780587ca5401` a short round to merge main (expect a conflict or layout clash with the Apple fixes in the studio on a sideways phone; recheck with the new Undo button), then my check and merge. Owner pictures in its worktree `shots/review/G-37-G-46-for-owner/`. Agents in flight after this: 8.
- (after compaction, 12-23) G-31 snowball DONE: branch `worktree-agent-a55357b993aef5ca1` `766b428` (files `js/games/snowball.js`, `tools/test_payouts.py`; payout tables unchanged; gates 0 by its report; pictures in its worktree `shots/review/G-31-for-owner/`). Not merged: goes into my SECOND combined check together with A-05, flaky, fishing+studio once the first (tutorial/Apple/crash) is on main. F-09 speed readout + scripted lap launched: `a99591ebe87e4e7ad` (Opus). Usage 3% at this point. Autocompact window set by owner to 350k.
- Q-22 pilot checklist MERGED and pushed (`abbe547`; `docs/testing/pilot/`, six printable sheets; owner was sent sheets 1, 3, 5). A-05 conflict round DONE: `4b55205` (contains main + Apple branch d6ef0d8; all gates 0 by its report): merge right after the tutorial/Apple/crash merge. Q-01 honest test driver launched (Opus): leaves new tools (test_firstrun, test_apple, test_crash, test_fit, test_tour, test_reports, test_sync, test_workspace, speed lap) for a later pass.
- **Questions for the owner raised by the pilot sheets (ask when he is back):** (1) the runbook needs two mornings of night jobs before go/no-go, so the REAL site must be up by December 31, and runbook step 6 overwrites the practice site: confirm the order practice first, real site on the 31st. (2) D79 lets parents hold accounts/classes, but the privacy and terms pages say parent classes are not open: which is true for the pilot? (3) runbook says a safety "no" means guest play; D106 says delay: sheet follows D106.
- Reports fix round DONE `b5f3c80` (branch `worktree-agent-aa075acca3bb31d76`); Fable re-review (narrow) running: resumed `ad7bca26185445e1c` → `reviews/P-25-reports-security-review-2.md`. Builder edited gate test `refusal_test.php` (reviewer judging). After pass: my check, merge, `seed-reports`, owner pictures from its worktree `shots/review/reports-for-owner/` (9 = too few, 10 = K child).
- Tour final round DONE `6c1363b`; my check running: `agent-tmp/orch-tour.sh` → `orch-tour.log`; merge if all 0 (branch `worktree-agent-a5ca4169fed5f1a4c`), then run `test_tour.py write-sample` after later teach/ merges. Owner page is 52 bytes under its 60,000 limit.
- L-10 workspace BUILT `2655804` (branch `worktree-agent-af7d828357fe36492`); Opus review running `acf2f9c334fc7c474` → `reviews/L-10-workspace-review-1.md`; owner got 4 pictures. It touches cocoa/delivery/fishing/skating/sled/whiteboard/index.html/access.css: merge LAST of the game branches, after a merge round by its builder `af7d828357fe36492` (keep ITS `whiteboard.js` in a conflict; run `export_words.py`).
- Planned merge order for game branches: (1) tutorial+Apple+crash [combined check running], (2) A-05 `4b55205`, (3) flaky when its builder reports, (4) G-31 `766b428`, (5) fishing+studio after a merge round, (6) L-10 after review fixes + merge round. Known flaky on main: skating test autopilot crosses a wrong gate ~19 of 300 plays (give to flaky builder `a1740a4f7d03e0cff` when it reports).
- Usage 5% at this point; machine load 32/32, so one slot left empty until a check finishes.
- **F-19 accounts security review 1 = PASS WITH FIXES** (`reviews/F-19-accounts-security-review-1.md`; 1 must: offline/failed sign-out leaves session alive and `/teach/` opens for the next person; 7 should; 6 small). Fix round 1 with builder `ab276a578c1f0f8cf` (same branch): all findings, plus my decision for finding 3 (client-side "Are you <name>?" at every fresh page start and after 10 min idle; owner to confirm), plus a ledger proof test (all nine games + town finds + Santa + weekly bonus honest under `ledger_enforce` ON; default NOT changed). After it reports: narrow Fable re-review (resume `ac8ef30f7b1934cb2`) of findings 1, 2, 4, 7 and any contract change, then my check, merge.
- **More questions for the owner:** (4) Coins in the pilot: today (`ledger_enforce` off) a child who opens the browser's developer tools can mint coins and items for good; accept for the pilot (tools are normally off on school Chromebooks: is that true for his district? and the pilot is reset, D80) or switch enforcement on once the nine-game proof passes on the practice site. (5) Shared devices: is every pilot Chromebook one login per child? Any class sharing one browser profile (shared iPads, a shared login)? (6) Confirm my default: the game asks "Are you <name>?" at every fresh start and after 10 minutes without input.
- Flaky branch fixed commit `b539a82` (merge by id); its builder now chasing the skating autopilot flake as a new commit on top. Google-link screens DONE `29c241a` (branch `worktree-agent-a6ad210df357a485e`), Opus review running `afe6dc6334f8eb700` → `reviews/D94-link-screens-review-1.md`; teach merge order: tour → link screens → reports.
- Owner answered (12-23): D107 real site by Dec 31 after practice; D108 parent classes OPEN for the pilot; D109 failed safety check = guest play. Sheets + legal pages updated and MERGED (`c1b5b7e` pushed; legal changes marked for owner approval; lawyer/district look advised). **Parent agreement step (PLAT-80) launched:** builder `a0d173383c75f655a` (Opus; migration 0011; new `teach/js/consent.js`; `tools/test_consent.py`; pictures `shots/review/consent-for-owner/`). Needs a Fable security review after (children's data). Switch `parent_approval` stays OFF until live; if not live by January 2 the home-class legal text must come out again. Pilot fence: outside-account parents cannot add picture children today (builder judging the smallest safe change).
- Owner answers 12-23 (D110-D113): pilot coins accepted in shadow mode (reset anyway); devices = own Chromebook login per child + shared family devices at home; "Are you (name)?" at fresh start ONLY (F-19 builder told to drop the idle check); parents opened anyway by the owner by hand if the agreement step is late (legal words must then match what is live).
- **Tour P-50 MERGED and pushed** (my check all 0). Migration 0008 now on main. After later teach/ merges run `python3 tools/test_tour.py write-sample`.
- Reports re-review 2 = PASS WITH FIXES, nothing blocking; fix round 2 with builder `aa075acca3bb31d76` (withhold when any single picked skill/subject/level has 1-4 children; projector mastery groups hide counts under 5; small gate test fix). Then my check and merge, no third review.
- Owner answers 12-23 (D114-D117): K level / tutorial late → START ON TIME without that piece (replaces D106); pilot parents = parents of pilot students only (steer to look-and-try; guard so a school-class child cannot leave by typing a parent's code); projector groups under 5 hidden; owner approves legal wording himself, wants ONE SHORT PAGE of changed paragraphs for the practice-deploy days.
- L-10 review 1 = PASS WITH FIXES (3 must: tiny pictures, failed CSS load leaves board invisible, switch scanning dead; 8 should; 5 small). Fix round with builder `af7d828357fe36492`; I must MESSAGE IT when the game branches have landed so it merges main again (it was told not to wait).
- Consent builder `a0d173383c75f655a` re-scoped: guard first (own commit), fence untouched, agreement step after.
- **TODO when a slot frees (docs, short):** resume pilot-sheet builder `a446b7ed7a5a5e3c6`: sheets for D114 (lines 1-2 of the go/no-go move out of "delay") and D115 (parents look-and-try; line 13; family note), legal pages reworded so they are true for the pilot (parent accounts are for looking and trying; a child is only ever in a school class; home classes open when the agreement step is live), and the one-page list of changed legal paragraphs for the owner (D117).
- Agents in flight (8): F-19 fix round, flaky skating, F-09, Q-01, link-screens review, consent, reports fix 2, L-10 fix. Combined check still running (through tabs, all 0 so far).
- Link-screens review 1 = PASS WITH FIXES (must: same-name wrong-click warning); fix round with builder `a6ad210df357a485e` (also fixes `WaitingCleanup::remove` deletions.log gap as its own commit; merges main with the tour). Flaky builder found a REAL skating fault (a gate crossed on the way to a tapped gate was recorded as the answer: 48 of 600 plays) and fixed it: branch `worktree-agent-a1740a4f7d03e0cff` now at `d5f0d12` (on top of b539a82; `tools/test_skate_gates.py`); merge the whole branch. Pilot-sheet builder `a446b7ed7a5a5e3c6` resumed for D110-D117 sheets, legal rewording for the pilot and `7-legal-words-to-approve.html`.
- F-09 speed readout DONE `edad2a2` (branch `worktree-agent-a99591ebe87e4e7ad`; `?perf=1`, `?perf=lap`, `docs/SPEED-TEST.md`; hooks in `util.js`, `ui.js`, `export_words.py`; +1,017 bytes first load; `SD.Diag` not reused because crash safety was not on main yet). Goes into my SECOND combined check with A-05, flaky (`d5f0d12`), G-31; then fishing+studio and L-10 after their merge rounds. Usage 8%/6% (about 3 points in the last hour: slightly over pace, so the 8th slot stays empty for now; 7 running: F-19 fix, Q-01, consent, reports fix 2, L-10 fix, link fix, pilot sheets).
- Pilot sheets + legal pages for D110-D117 MERGED (`25b21de` pushed): sheet 7 = legal words for the owner to approve (13 paragraphs, on December 30); legal pages describe parent accounts as look-and-try; marks read `[OWNER TO APPROVE]`. 47 `<mark>` blanks remain across `legal/`: release builder `a5cccde2efd2fea24` resumed to build a private values file (outside the repo) + a release step that fills blanks in the built copies and refuses a release with blanks/unapproved marks left.
- **Not built, found by the sheet builder:** the pilot-end badge and shareable item (D80) do not exist in `js/core`: a package to schedule before the pilot ENDS (not needed January 4). The parent guard is not on main yet (consent builder, first commit).
- Agents in flight (7): F-19 fix, Q-01, consent, reports fix 2, L-10 fix, link fix, release blanks.

## STATE 12-23 late (newest; overrides anything above that disagrees)
- `main` = `1ff6e44` pushed. MERGED today after my checks: Q-22 pilot sheets (three rounds), tour P-50, tutorial W-12, Apple/touch fixes, crash safety F-06. Migrations on main: 0001, 0002, 0003, 0006, 0007, 0008, 0009.
- **Second combined check running** (background): `agent-tmp/orch-int.sh` → `agent-tmp/orch-int.log`: main + A-05 `worktree-agent-aeb7a951e9e2dac68` + flaky/skating `worktree-agent-a1740a4f7d03e0cff` (`d5f0d12`) + G-31 `worktree-agent-a55357b993aef5ca1` + F-09 `worktree-agent-a99591ebe87e4e7ad`. If ALLDONE and every gate 0: merge those four `--no-ff` in that order in the main checkout (generated `server/*.json` conflicts: run every `tools/export_*.py`, `git add server/*.json`, commit), regenerate, secret scan, push; delete `agent-tmp/orch-int/`. THEN message L-10 builder `af7d828357fe36492` that the game branches have landed (plus fishing+studio when it lands) so it merges main again; and Q-04 (friendly "no 3D / browser too old" screens) may be launched (crash safety is on main).
- **Agents in flight (8):** F-19 fix round `ab276a578c1f0f8cf` (then narrow Fable re-review by `ac8ef30f7b1934cb2`, my check, merge; accounts stay OFF until then); Q-01 test driver `a07ee7a68151944f2`; parent guard + agreement `a0d173383c75f655a` (guard is the pilot-critical first commit; needs Fable review); reports fix 2 `aa075acca3bb31d76` (then my check, merge, `seed-reports`); L-10 fix `af7d828357fe36492`; link-screens fix `a6ad210df357a485e` (then my check, merge; teach order: links → reports); release blanks `a5cccde2efd2fea24`; fishing+studio merge round `a0be6780587ca5401`.
- Usage 8%/6% at last reading; pace target ~2 points/hour to 12-25 20:00 UTC; my context ~75% of 350k (owner may compact).
- Owner still to do: read sheet 7 and fill legal blanks (Dec 30), practice deploy Dec 29-31, real site by Dec 31, Apple device test, speed lap on a Chromebook and iPad (`docs/SPEED-TEST.md`), Google Cloud project, `privacy@` mailbox, switch `parent_approval` on himself only after the guard is merged. To schedule: pilot-end badge + shareable item (D80), parent view of own child (later), `test_tour.py write-sample` after teach merges.

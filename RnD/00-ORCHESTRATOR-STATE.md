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

## Agents in flight (updated 12-23, after the second question round; 7 running)
| Agent | Branch | Doing | When it reports |
|---|---|---|---|
| G-01 payout builder `ab480a21e6a481801` | `worktree-agent-ab480a21e6a481801` | fix round 4 (studio pay, saved guard, sled/delivery, skating 4 s) | my ratio-table check + fresh clone, short Opus look at studio, merge, then P-13 |
| P-11 sign-in screens `a172d254c3c0d7cd1` | `worktree-agent-a172d254c3c0d7cd1` | fix round (15 items) | review of the must-fix items by my own check, merge with accounts OFF; it takes `main`'s drawings after P-07 merges |
| P-15 safety gate `a8144e7951b08c5ba` | `worktree-agent-a8144e7951b08c5ba` | fix round 2 (9 items) | I reproduce the 2037 two-run case, merge, then gate rows for P-09, owner server, Google link |
| Google-link builder `ae71cae0b8b6706a2` | `worktree-agent-ae71cae0b8b6706a2` | fix round after the Fable review (10 items; review in `reviews/` to be written from the report in the transcript) | rerun reviewer scripts in `harness/phase2/D89-link/review1/`, merge after owner server |
| P-16 owner PAGE `a72307d756fad6cc6` | `worktree-agent-a72307d756fad6cc6` | finishing against the real server (final names, D94 waiting list, gift switches, `test_teach.py` sliding-panel wait) | fresh-clone check, merge after owner server |
| K level core set (L-37) `ac02ff907bae427d9` | its worktree branch | Opus build, pilot work (D97) | Opus content review (K-appropriate, one right answer), then merge after G-01 |
| First-time tutorial (W-12 + D84) `acd3f8d889aa9912c` | its worktree branch | Opus build, pilot work (D97) | Opus review with a non-reader's eyes, add script tag / start-up lines at merge |

**Finished, waiting for MY fresh-clone check (two detached runs, logs `agent-tmp/orch-A.log` and `orch-B.log`):**
P-07 picture pages (`worktree-agent-aaa3786ccc5d4585d`, dc5a559), P-16 owner SERVER (`worktree-agent-aaa30762138d64a95`),
P-09 cloud saves round 2 (`worktree-agent-ab158743d5e416ec2`, 99bb70d), F-04 release pipeline
(`worktree-agent-a5cccde2efd2fea24`, 313b5c7; adds no CI job itself: its job text is in `tools/release/ci-job.yml.txt`;
`make_web.py` now needs PHP), letter-sound clip cutter (`worktree-agent-ada665bd0574f063e`, 2f80393).
Merged today: F-12 fix round (`5d55cf3`). Follow-ups noted by builders: `gift` → "shovel" in `Pictures.php` and
`INTERFACE.md` then drop the exception in `test_pictures.py`; the gifts package must change `student_gift_week_totals`
(still refuses more than 3) and the class setting `studentGifts` default (D93 says on); `server/README.md` and cron
must use `snowday-app-<version>` / `snowday-run.php` after F-04; the seven `legal/` pages still contain `<mark>` blanks;
practice and real sites need separate app folders; P-09: a pet's typed name no longer syncs (D104: names from a list);
day coin total column not widened (needs a migration); gate rows listed in the P-09 report.
Next to launch when a slot frees: dashboard tour P-50 (after P-07 pages merge; also give it the tutorial's class switch
and the K question-grade option in teacher screens), P-10 + F-19 (after P-09 merges), P-13 (after G-01), F-06 crash safety.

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

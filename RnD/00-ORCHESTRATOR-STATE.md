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
- **TMPDIR must be SHORT (found 12-23):** a socket path may be at most 108 characters, so `TMPDIR` under `agent-tmp/` or the scratchpad makes browsers fail ('Chrome instance exited') and the dev database stop. Agents and I use `TMPDIR=$HOME/.sdt/<max 8 chars>` (ext4 disk, swept by tmpsweep); clones and logs stay in `agent-tmp/`. Both briefs carry the correction.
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

## Agents in flight (8: seven builders in fix rounds + one Fable reviewer `a96f8f45c7328ec53` on the Google-link job)
| What | Agent id | Branch | When it reports |
|---|---|---|---|
| G-01 payout rule: re-review PASS WITH FIXES, builder in **fix round 4** (studio pay + test, guard saved through F-07, sled/delivery right answer pays, skating 4 s, quick-right children rarely wait) | builder `ab480a21e6a481801` | `worktree-agent-ab480a21e6a481801` | On report: my own check of the ratio table + fresh-clone tests, short Opus look at studio only, merge, then P-13. |
| F-12 memory leaks: builder in fix round (stricter leak check patch, three CI parts) | builder `ac6bd14ee23256570` | `worktree-agent-ac6bd14ee23256570` | My own fresh-clone check and merge, no second review. Watch `ci.yml` (keep the server matrix). |
| P-15 safety gate: re-review PASS WITH FIXES (clock guard still wipes data on a second wrong-clock run), builder in fix round 2 (9 items; `reviews/P-15-safety-gate-review-2.md`) | builder `a8144e7951b08c5ba` | `worktree-agent-a8144e7951b08c5ba` | On report: I reproduce the 2037 two-run case myself + fresh-clone tests + gate; merge. It also adds a CI job (watch the `ci.yml` merge with F-12's three smoke parts). |
| P-11 in-game sign-in screens: review PASS WITH FIXES, builder in fix round (15 items; `reviews/P-11-sign-in-screens-review-1.md`) | builder `a172d254c3c0d7cd1` | `worktree-agent-a172d254c3c0d7cd1` | On report: my fresh-clone check (incl. secret scan), merge WITH ACCOUNTS OFF. Send it the class-name lookup names when the link-server builder (`ae71cae0b8b6706a2`) reports. Accounts stay off for real children until F-19. |
| P-09 cloud saves server: re-review PASS WITH FIXES, builder in fix round 2 (6 items; `reviews/P-09-cloud-saves-security-review-2.md`) | builder `ab158743d5e416ec2` | `worktree-agent-ab158743d5e416ec2` | On report: I rerun `harness/phase2/P-09/review2/` scripts + fresh-clone tests myself, merge, push. Then: gate rows (builder lists them), teacher `liveFacts()` → `/live`, start P-10 and F-19. |
| W-05 Santa: **MERGED** `af81210` (12-23) | - | - | Owner still to see mail-plane screenshots (`.claude/worktrees/agent-aa60944f744bec39e/shots/review/W-05/`). |
| P-07 teacher picture-login PAGES: review PASS WITH FIXES, builder in fix round (8 items + D89 wording; a drawing may change) | builder `aaa3786ccc5d4585d` | `worktree-agent-aaa3786ccc5d4585d` | My own fresh-clone check, merge, send owner the card PDFs. If drawings changed: P-11 must re-copy them. |
| P-16 owner SERVER calls: security review PASS WITH FIXES, builder in fix round (8 items; `reviews/P-16-owner-server-security-review-1.md`) | builder `aaa30762138d64a95` | `worktree-agent-aaa30762138d64a95` | On report: I run the reviewer's scripts in `harness/phase2/P-16/server-review1/` + fresh-clone tests myself (no third agent unless something looks off), merge, send new names to the page builder `a72307d756fad6cc6`, gate rows to P-15. |
| P-16 owner PAGE: fix round done (`afadc99`; 'Needs you' still 70.5 KB total, first drawing 59.7 KB) — **waiting for the server half** | builder `a72307d756fad6cc6` | `worktree-agent-a72307d756fad6cc6` | When the server fix round reports: send the page builder the final names (new 409 reasons, waiting-adults list + approve call, `student_coin_gift`, `student_item_gifts_week`), it reruns `test_owner.py` against the REAL server after merging the server branch; then my check and merge (server first, page second). Page no longer creates blocked/asked/pattern endings (existing ones can be seen and removed). |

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

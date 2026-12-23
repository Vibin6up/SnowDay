# Orchestrator state (saved 2026-12-23, before a context compaction)

Read this first after a compaction. It says what is running, what to do when each agent reports, and what is queued.
Standing rules are in memory (`project_snowday_swarm_rules.md`) and in `00-BUILD-BRIEF.md` / `00-REVIEW-BRIEF.md`.

## Rules in force
- At most 8 agents alive. No idle slots: refill a freed slot in the same turn. Stop new launches at **95%** weekly usage (owner raised it from 90% on 12-23: "Push to 95% usage before stopping gracefully")
  (last reading: 70% all models, 75% Fable; resets 12-25 20:00 UTC). Prefer Opus or Sonnet for new launches; Fable
  only for security reviews of accounts, coins and children's data. **Builders are Opus 5.6 (or Fable) by default;
  Sonnet only for builds I judge truly mundane (owner, 12-23).**
- Authorised to BUILD: quick fixes and the sign-in / pilot slice only (pilot January 4). Everything else is
  design and decisions until the owner directs.
- **Agents never end their turn to wait** (wait script `~/.cache/snowday-tools/waitfor`; rule is in both briefs).
  Every new agent prompt must say: read the brief including the section "Never end your turn to wait".
  If a "waiting on its own background work" notice still arrives: do not write the owner a status line for it;
  resend the rule to that agent. Monitor with `~/.cache/snowday-tools/wakecount` at every usage check (baseline:
  27 genuine notices before the fix at 12-23 06:20 UTC; the figures 168 and 54 quoted to the owner were over-counts
  that included text quoting the phrase; the counter now counts only genuine notices and names the agent) and report
  the "since the fix" number to the owner with each usage reading.
- Graphics-card launcher for agents: `export CHROME=$HOME/.cache/snowday-tools/chrome-gpu`.
- Merges: `git merge --no-ff` into `main`, verify from a fresh clone (`npm run verify`; server:
  `SNOWDAY_DEV_NAME=<name> python3 server/dev.py up|seed|check|down`, `php server/tests/run.php`; `tools/test_teach.py`;
  `python3 tools/ci/secret_scan.py`), then push. Sync outer `RnD/` into the repo with the rsync line used before
  (excludes `harness/08/dump/`, `__pycache__/`, `*.out`, harness images and blend files).
- Privacy: the repo is public. Never write a real person's email, the school's domain, the host's address or the
  database names in any file. The owner's commit address is in the repo config only.

## State of `main`
`main` = GitHub = `34a47d9` (plus whatever the commit that adds this file becomes). 28 packages merged. Latest merges:
teacher web app (P-12), picture login server half (P-07, two security reviews), save safety (F-07, three reviews).
CI: the host's pair (PHP 8.3 + MariaDB 12.3) is a required job. MySQL 8.4 informational job fails at migrate (1215).

## Agents in flight (8)
| What | Agent id | Branch | When it reports |
|---|---|---|---|
| G-01 payout rule: re-review PASS WITH FIXES, builder in **fix round 4** (studio pay + test, guard saved through F-07, sled/delivery right answer pays, skating 4 s, quick-right children rarely wait) | builder `ab480a21e6a481801` | `worktree-agent-ab480a21e6a481801` | On report: my own check of the ratio table + fresh-clone tests, short Opus look at studio only, merge, then P-13. |
| F-12 memory leaks: builder in fix round (stricter leak check patch, three CI parts) | builder `ac6bd14ee23256570` | `worktree-agent-ac6bd14ee23256570` | My own fresh-clone check and merge, no second review. Watch `ci.yml` (keep the server matrix). |
| P-15 safety gate: fix round done (`bf715e0`), **Opus re-review running** | builder `a8144e7951b08c5ba`; reviewer `a578ab167a468d240` | `worktree-agent-a8144e7951b08c5ba` | PASS: merge; then gate rows for cloud saves and the owner-server routes (see carry-forward). |
| P-11 in-game sign-in screens: review PASS WITH FIXES, builder in fix round (15 items; `reviews/P-11-sign-in-screens-review-1.md`) | builder `a172d254c3c0d7cd1` | `worktree-agent-a172d254c3c0d7cd1` | On report: my fresh-clone check (incl. secret scan), merge WITH ACCOUNTS OFF. Send it the class-name lookup names when the link-server builder (`ae71cae0b8b6706a2`) reports. Accounts stay off for real children until F-19. |
| P-09 cloud saves server: fix round done (`994b0f9`), **Fable re-review running** | builder `ab158743d5e416ec2`; reviewer id in the transcript (launched 12-23, 'Security re-review P-09 cloud saves') | `worktree-agent-ab158743d5e416ec2` | PASS: fresh-clone check, merge, push. Then: P-15 builder adds gate/map rows for sync tables; wire teacher `liveFacts()` to `/live`; start P-10 and F-19. Note: `0002_sync.sql` changed in place (dev databases need a reset); builder chose Santa 8 minutes apart; ids kept 400 days. |
| W-05 Santa: **MERGED** `af81210` (12-23) | - | - | Owner still to see mail-plane screenshots (`.claude/worktrees/agent-aa60944f744bec39e/shots/review/W-05/`). |
| P-07 teacher picture-login PAGES: review PASS WITH FIXES, builder in fix round (8 items + D89 wording; a drawing may change) | builder `aaa3786ccc5d4585d` | `worktree-agent-aaa3786ccc5d4585d` | My own fresh-clone check, merge, send owner the card PDFs. If drawings changed: P-11 must re-copy them. |
| P-16 owner SERVER calls: security review PASS WITH FIXES, builder in fix round (8 items; `reviews/P-16-owner-server-security-review-1.md`) | builder `aaa30762138d64a95` | `worktree-agent-aaa30762138d64a95` | On report: I run the reviewer's scripts in `harness/phase2/P-16/server-review1/` + fresh-clone tests myself (no third agent unless something looks off), merge, send new names to the page builder `a72307d756fad6cc6`, gate rows to P-15. |
| P-16 owner PAGE: fix round done (`afadc99`; 'Needs you' still 70.5 KB total, first drawing 59.7 KB) — **waiting for the server half** | builder `a72307d756fad6cc6` | `worktree-agent-a72307d756fad6cc6` | When the server fix round reports: send the page builder the final names (new 409 reasons, waiting-adults list + approve call, `student_coin_gift`, `student_item_gifts_week`), it reruns `test_owner.py` against the REAL server after merging the server branch; then my check and merge (server first, page second). Page no longer creates blocked/asked/pattern endings (existing ones can be seen and removed). |

## Queued, start when a slot frees (in this order)
1b. **Teacher AND parent dashboard guided tour (D90)**, Opus builder: start once the picture-login pages AND the owner page have merged
   (it touches `teach/` and spotlights those screens; one owner per file). New lazy module + sample class + `staff_prefs`
   'tour seen' flag on the server (small migration) + test that every step's target exists. Pilot teachers need it by Jan 4.
1c. RUNNING (Opus builder launched 12-23, 'Build picture-login-for-all server job', migration `0007_link_google.sql`; needs a Fable security review on report): **Small server job:** pictures for children who joined with Google (D89: today `409 not_picture_child`); class-name lookup for a valid code before joining (D94); 'tie Google to a picture login' call with the teacher in the loop (D89). Files: `server/src/Auth/Roster*`, `Pictures.php`, classes join route. Start after the owner-server branch merges.
2. P-13 hidden question level in the game (after G-01 merges; touches `js/core/questions.js`).
3. P-10 answer logging and F-19 account saves / `js/core/net.js` (after P-09 merges).
4. Letter-sound clip cutter and review page (when the owner's recordings arrive in
   `/run/media/superinodez/SSD1/snow-day/audio-inbox/`; plan: `23-phoneme-recording-plan.md`). No ffmpeg on this PC:
   use Python.
5. Then: F-06 crash safety, Q-01 test driver, F-04/F-05/F-09, G-37, G-31, G-05, W-03, W-08, A-06, L-06.
6. Plan housekeeping (no agent needed): give package numbers to the K level (D85, D86), the wider first-time
   sequence (D84), the town work (D74, D77), and update `21-REVIEW-BULLETS.md` section 22 with today's answers.

## Decisions made today (all in `00-DECISIONS.md`, D76 to D88)
D76 teacher page wording; D77 town size, flying, presents; D78 cocoa stand, 4 s wrong-answer pause, Santa 4 a day,
supply packages; D79 3 or 4 pictures per class, parents in the pilot, own sub-domain; D80 pilot accounts reset, owner
can change any class, privacy contact address, all rights reserved; D81 auto level across grades, weekly bonus 150,
Today card 2 of 3; D82 sound settings follow the child, tune notes, creations show, second project owner; D83
headphones in front of poofs, one body build, collar colours, no studio timer, future ideas list; D84 first-time
sequence; D85 K question level; D86 letter-sound recordings; D87 student filter; D88 automatic teacher domains.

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

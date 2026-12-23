# Orchestrator state (saved 2026-12-23, before a context compaction)

Read this first after a compaction. It says what is running, what to do when each agent reports, and what is queued.
Standing rules are in memory (`project_snowday_swarm_rules.md`) and in `00-BUILD-BRIEF.md` / `00-REVIEW-BRIEF.md`.

## Rules in force
- At most 8 agents alive. No idle slots: refill a freed slot in the same turn. Stop new launches at 90% weekly usage
  (last reading: 69% all models, 74% Fable; resets 12-25 20:00 UTC). Prefer Opus or Sonnet for new launches; Fable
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
| G-01 payout rule: builder done (`4faca0d`), **Opus re-review running** | reviewer `a27ddace40797b9ea`; builder `ab480a21e6a481801` | `worktree-agent-ab480a21e6a481801` | PASS: merge, fresh-clone verify, push, then start P-13. Fixes: send to the builder. Open point: studio jingle round reaches .99 at grade 1 (once a day). |
| F-12 memory leaks, Opus reviewer (long runs) | `a7ac1d0ad2bb31cd4` | reviews `worktree-agent-ac6bd14ee23256570` | Send findings to the F-12 builder (`ac6bd14ee23256570`) or merge. Ask it about the flaky leak check (cocoa, bakery "more geometries" seen 3 times by other agents). |
| P-15 safety gate, builder (fix round: 11 items + rate_limits expiry + go/no-go step) | `a8144e7951b08c5ba` | `worktree-agent-a8144e7951b08c5ba` | Short re-review (Opus) of items 1-7, then merge. After merge: ask the cloud-saves builder to add its gate rows and map rows. |
| P-11 in-game sign-in screens, Opus builder | `a172d254c3c0d7cd1` | its worktree branch | Opus review (child-facing UI, forbidden words, no student email), then merge. |
| P-09 cloud saves server, Fable builder (fix round: 6 items) | `ab158743d5e416ec2` | `worktree-agent-ab158743d5e416ec2` | Fable re-review using the scripts in `/tmp/claude-1000/s/487352783984/scratchpad/P09-review-z4w8n/attacks/` (may be gone after a reboot), then merge. Then wire the teacher page's `liveFacts()` to `/live`, and start P-10 and F-19. |
| W-05 Santa, builder (merging `main` with save safety; 4 tabs = 1 payment; neutral shop names; list of spoken lines) | `aa60944f744bec39e` | `worktree-agent-aa60944f744bec39e` | My own check from a fresh clone (`tools/test_santa.py`, `test_tabs.py`, `npm run verify`), then merge. Send the owner the mail-plane screenshots. |
| P-07 teacher picture-login pages, Opus builder | `aaa3786ccc5d4585d` | its worktree branch | Opus review (pictures never on class screens, print view, unlock), then merge. |
| P-16 owner SERVER calls, Opus builder (started 12-23) | `aaa30762138d64a95` | its worktree branch | Contract: `plan/P-16-owner-server-contract.md`. On report: Fable security review (role escalation, look-alike domains, races), merge, give its gate rows to the P-15 builder. |
| P-16 owner PAGE: reviewed, **fix round NOT yet sent** (no free slot) | builder `a72307d756fad6cc6` | `worktree-agent-a72307d756fad6cc6` | At the next free slot send it `reviews/P-16-owner-page-review-1.md` + the contract (code against the contract; real calls once the server half merges). Then short Opus re-review, merge. |

## Queued, start when a slot frees (in this order)
1. P-16 owner PAGE fix round (see the table above); the owner-server job is now running.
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

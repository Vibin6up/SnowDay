# Handoff to the next orchestrator session (written 2026-12-24)

> **This file is for a Claude session that works on Snow Day on this PC** (rules check first, then how workers are
> launched). The engineer who takes over the multiplayer build reads `00-HANDOFF-MULTIPLAYER.md` instead.
> **Changed 12-24 night:** the owner gave the five waiting branches to that engineer to merge (they are on GitHub
> as `waiting/...`). A Claude session does NOT merge them: read `git log` and the `waiting/` branches on GitHub
> first to see what has landed, and ask the owner what is left for you. Section 4 below is the state at the pause.

You are taking over the Snow Day overhaul as orchestrator. **The swarm is PAUSED.** Do not launch a worker, merge
a branch or resume the roadmap until the owner says so in his own words in your session. Until then you may read,
check and answer.

Read this file first, then `00-ORCHESTRATOR-STATE.md` (the section "STATE AT THE PAUSE" and everything dated 12-24),
then the three memory notes for this project.

## 1. Before anything else: prove the owner's rules are in place

Two days of work on this project ran without the owner's waste rules, because they were never copied to the new
machine and nobody checked. About 38% of everything the project used was avoidable (`PORTFOLIO-SCORECARD.md`).
**This check is a hard gate. If any step fails: stop, launch nothing, tell the owner what is missing.**

1. Run: `~/.claude/tools/swarm-preflight /srv/hermes/fast/build/snow-day/RnD/00-BUILD-BRIEF.md /srv/hermes/fast/build/snow-day/RnD/00-REVIEW-BRIEF.md`
   It must end with `PASS: swarm rules are in place`. Tell the owner the rules fingerprint it prints.
   At the end of 12-24 this PC printed `8732c2902c8b`. A different fingerprint means a rule file changed: find out what and
   why before going on, and remember the owner's other PC must print the same one.
2. Look at the agent types your Agent tool offers. `swarm-builder` and `swarm-builder-fable` must be in the list.
   The three fallback types should be there too. They normally load when an app session starts (in the session
   of 12-24 they appeared some time after being installed). If they are missing, say so and ask the owner to start
   a new session; do not fall back to `general-purpose`.
3. Check that the global rules reached you: your instructions should contain the heading "Subagent context: one
   card, then a fresh agent". If not, `~/.claude/CLAUDE.md` did not load: stop and tell the owner.
4. Read the "General rules" list in `~/.claude/carried-memory/INDEX.md` (the memories from the owner's Windows
   install) and open the ones that bear on what you are about to do.
5. If the preflight fails because files are missing, the installer is at
   `/srv/hermes/fast/build/snow-day/agent-tmp/claude-rules-bundle/install.py` (`python3 install.py`; it keeps
   backups and never replaces a differing file without `--replace`). Installing changes the owner's settings, so
   ask him first unless he has already told you to.
6. The project moved to the NVMe on 12-24: everything is under `/srv/hermes/fast/build/snow-day` (repository in
   `snow-day/`, records in `RnD/`, worktrees repaired). The old folder on the SSD is a frozen copy: do not work
   in it. A git backup with every branch is on the SSD; run `~/.cache/snowday-tools/backup-ssd` after each
   GitHub push. Transcripts of the sessions before the move stay under the old project name in
   `~/.claude/projects/`; the collector's default still points there.

## 2. How workers are launched from now on

- Only as `swarm-builder` (Opus; pass model "sonnet" for mundane work) or `swarm-builder-fable` (art, optimisation,
  accounts, coins, safety, hard reviews). Never `general-purpose`: it has no context cap, no `tools:` line and none
  of the card rules.
- If the newest version of a family is not available (overloaded, API 529), use the fallback type for that family:
  `swarm-builder-fallback` (Opus), `swarm-builder-sonnet-fallback`, `swarm-builder-fable-fallback`. One version
  earlier, no need to ask, say so in one line, and go back as soon as the newest answers.
- One package per agent. When it reports, it is finished. A fix round goes to a FRESH agent with the review notes,
  unless the builder's context is still small and it reported less than 5 minutes ago.
- Briefs let a fresh agent start cold: the brief file, the package's plan section, the base branch, the exact test
  commands "and nothing else".
- No tool call over 270 seconds, one wait per message (`~/.cache/snowday-tools/waitfor` waits at most 240 s).
  Never tell an agent that waiting is free.
- Cards wait, agents never do: start an agent only when its package is ready and a slot is free.
- Count running agents before every launch. Caps the owner has set, newest last: 8, then 6, then 4 overnight,
  then 3 for the trial. Ask him which applies when he says resume; start with 4 and step up only while usage
  and the machine stay smooth.
- Builders run quick checks; one full check per package at landing, on the merged code, by you from a fresh
  clone; a green check is never repeated on unchanged code.
- Every merge and records sync: `set -o pipefail`, then the secret scan, then push. GitHub first, then
  `~/.cache/snowday-tools/backup-ssd` (every branch and the records, to the SSD).

## 3. Measure while it runs (the meter alone hid the waste for two days)

- At every usage reading, also run `python3 RnD/stats/collect_stats.py` and read three numbers: the largest
  worker context, the count of full cache re-writes, and agents resumed after 30 minutes. A worker over 300K, any
  re-write count that grows, or a resumed agent is a bug: stop that agent's pattern and fix the cause first.
- **Not yet proven:** that the 300K default in `~/.claude/settings.json` really caps a worker that has no cap of
  its own. The documents imply it; nobody has seen it happen. The `swarm-builder` types carry their own cap, which
  is documented. Check the first builder that grows large and tell the owner what you saw.
- Stop line: 95% of the weekly meter (let running work finish, start nothing, report). Another session of the
  owner's shares the meter.

## 4. Where the work stands

- `main` is clean and pushed; see `git log -3`. 50 packages are merged of 354 planned.
- Waiting branches, in merge order, with what each still needs: `00-ORCHESTRATOR-STATE.md`, "STATE AT THE PAUSE".
  In short: (1) account saves F-19, (2) settings reach, (3) pilot fixes for grown-ups, (4) pilot fixes game side,
  (5) word problems L-19 with L-08. My own fresh-clone check has not run on 2, 3 and 4.
- Small jobs waiting for a builder, the pilot readiness audit, switching accounts on, the practice deploy of
  12-29 to 12-31, and the owner's own open items are listed in the same section.
- Pilot: 2027-01-04. If K level or the tutorial is not solid by 01-02, the pilot starts on time without that piece.
- The four old Snow Day memory notes from the Windows install (`~/.claude/carried-memory/snow-day/`) describe the
  first build of 12-04; nothing in them conflicts with the current plan.

## 5. Scorecard duty (the owner's global rule)

- `PORTFOLIO-SCORECARD.md` holds the numbers up to the pause; `stats/collect_stats.py` re-creates
  `stats/stats-latest.json` from the transcripts and git. The portfolio index has a row for this project.
- Run the collector and update the scorecard at every phase end, at each release, and before anything is pruned or
  moved (transcripts, worktrees, the project folder). Still owed: a "Found by" tally of review findings.

## 6. Open with the owner (do not act on these without his word)

- **The owner's other PC** had the same gap and installed the same bundle on 12-24 (same fingerprint). A rule change must reach both;
  rebuild the bundle and tell him. You cannot change files on that PC; its own session installs at his word.
- **Proposal, not adopted:** the small `sdx` look-up helper and batching rule from the efficiency trial (14% saving
  in 3 runs). The third-party tool that was trialled is not to be adopted.
- **Withdrawn:** a 1-hour cache for subagents (the owner's earlier measurement: it only breaks even).
- The owner's first name stays out of source code and test text; real names, addresses and the school's details
  stay out of this public repository (the rules are in the briefs and the state file).

## 7. What changed on this PC on 12-24 (so you can tell it from damage)

"Hermes" alone means the owner's agent that runs on this PC, not the PC.
`~/.claude/CLAUDE.md`, `~/.claude/agents/swarm-builder*.md`, `~/.claude/tools/swarm-preflight`,
`~/.claude/carried-memory/` (118 notes, an index and the swarm playbook) are new. `~/.claude/settings.json` gained a
default `autoCompactWindow` of 300000 and 300000 on every listed model except Fable 5.2, which keeps the owner's
350000. `~/.cache/snowday-tools/waitfor` waits at most 240 s. Both briefs have a new waiting section. Copies of
everything as it was before: `agent-tmp/claude-rules-staging/before/`.

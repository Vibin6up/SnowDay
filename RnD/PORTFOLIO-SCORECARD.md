# Snow Day overhaul: portfolio scorecard

State on 2026-12-24, at the pause. Every number here is measured from the sources (the orchestrator session's
transcript, its 188 subagent transcripts, git) by `stats/collect_stats.py`; the full data is in
`stats/stats-latest.json`. Anything marked "estimate" is one. Re-run the collector at every phase end, at each
release, and before any prune of transcripts or worktrees: pruned sources cannot be counted later.

The earlier single-player build of 2026-12-04 has its own scorecard in the repository at
`docs/history/PORTFOLIO-SCORECARD.md`.

## Dates

| What | When (UTC) |
|---|---|
| Session start, phase 1 (study of the whole game, plan) | 2026-12-22 19:48 |
| First builder started (phase 2) | 2026-12-22 20:16 |
| Last builder finished; swarm paused by the owner | 2026-12-24 14:16 |
| Efficiency trial (18 agents, 27 minutes of agent time) | 2026-12-24 16:50 to 17:17 |
| Rules found missing on this PC, installed, both briefs corrected | 2026-12-24 18:30 to 19:20 |
| Pilot planned | 2027-01-04 (practice deploy 12-29 to 12-31) |

Session length so far: 47.2 hours of clock time, one orchestrator session (Fable), compacted 14 times.

## Headline numbers

| Measure | Value |
|---|---|
| Subagents started | 188 (Opus 127, Fable 47, Sonnet 12, Haiku 2) |
| Most agents working at once | 11 (upper estimate: an agent counts as working through gaps of up to 30 minutes; the owner's cap was 8, later 6, 4 and 3) |
| Agent hours (time agents were working) | 245 (Opus 191, Fable 47, Sonnet 8) |
| Model calls / tool calls by subagents | 10,658 / 16,698 |
| Orchestrator model calls / tool calls | 1,599 / 1,562 |
| Owner messages | 69 |
| Decisions recorded | 119 (`00-DECISIONS.md`) |
| Packages in the plan | 354 (`plan/`), from 679 findings |
| Packages merged to `main` | 50 package IDs in 238 merges |
| Commits since the overhaul began | 652 (742 in all) |
| Code change since the overhaul began (base `242667f`, 2026-12-09) | 1,610 files changed, 409,950 lines added, 8,139 removed |
| Tracked files / test files | 1,849 / 130 |
| Review reports on file | 27 (`reviews/`) |
| Worktrees kept | 74 |

Lines in the repository now, by type: JavaScript 114,090; Python 41,385; PHP 33,698; Markdown 43,173; CSS 7,698;
modules (`.mjs`) 4,412; HTML 1,967; shell 1,363; SQL 1,042; JSON 206,748 (mostly generated question and skill data).

## Agents by job and model

Jobs are read from each agent's one-line description, so the split is an estimate; most phase 1 audits count as "review".

| Job / model | Agents | Working hours | Resumed after 30+ min idle | Went over 300k context | Full cache re-writes | Cost index |
|---|---|---|---|---|---|---|
| Build / Opus | 58 | 167.7 | 33 | 46 | 581 | 541.7M |
| Build / Fable | 12 | 25.5 | 2 | 12 | 18 | 87.1M |
| Build / Sonnet | 8 | 6.7 | 3 | 0 | 13 | 12.3M |
| Review / Fable | 34 | 20.7 | 3 | 15 | 2 | 77.4M |
| Review / Opus | 42 | 21.0 | 0 | 8 | 31 | 45.6M |
| Review / Sonnet | 1 | 0.8 | 0 | 1 | 0 | 2.3M |
| Phase 1 study (Opus 9, Sonnet 2, Fable 1) | 12 | 2.0 | 0 | 4 | 0 | 12.3M |
| Efficiency trial (Opus 17, Sonnet 1) | 18 | 0.7 | 0 | 0 | 0 | 6.6M |
| Research (docs look-ups) | 3 | 0.2 | 0 | 0 | 1 | 0.5M |

## Tokens by model

| Who | Model calls | Cache written | Cache read | Output | Largest context | Cost index |
|---|---|---|---|---|---|---|
| Opus subagents (127) | 5,290 | 319.0M | 1,518.0M | 10.2M | 966,854 | 601.7M |
| Fable subagents (47) | 4,910 | 26.5M | 958.5M | 7.7M | 466,965 | 167.7M |
| Sonnet subagents (12) | 447 | 5.2M | 71.1M | 0.5M | 320,155 | 16.1M |
| Haiku subagents (2) | 11 | 0.3M | 0.4M | 0.0M | 111,756 | 0.5M |
| **All subagents (188)** | 10,658 | 351.0M | 2,548.0M | 18.5M | | **786.0M** |
| Orchestrator (Fable, 1-hour cache) | 1,599 | 4.8M | 404.9M | 1.7M | 466,824 | 58.4M |
| **Total** | 12,257 | 355.8M | 2,952.9M | 20.2M | | **844.4M** |

Total tokens through the models: about 3.33 billion (almost all of it cache reads). The cost index weights them by
price (fresh input 1, cache write 1.25, 1-hour cache write 2, cache read 0.1, output 5). The weights are an
assumption taken from API price ratios; how the subscription meter counts each kind is not documented.

By day agents started: 12-22: 51 agents, 80.1M; 12-23: 105 agents, 579.0M; 12-24: 32 agents, 126.9M.

## Usage meter readings (weekly, shared with the owner's other sessions)

| When (UTC) | All models | Fable |
|---|---|---|
| 12-23 about 10:00 | 84% | 85% |
| 12-23 about 15:45 | 92% | 87% |
| 12-23 16:47, after the owner's reset | 15% | 10% |
| 12-23 18:49 | 22% | 13% |
| 12-23 23:03 | 39% | 31% |
| 12-24 10:07 | 75% | 66% |
| 12-24, end of the trial | 80% | 70% |

## The waste, measured (the main lesson of this project so far)

- **612 of 5,290 Opus worker calls re-sent the worker's whole context to the cache**: 274.3M tokens, 57% of what
  the Opus workers cost by the index. All subagents: 646 re-writes, 281M tokens, 351M of the 786M index (45%).
- **Cause 1, waits:** a subagent's prompt cache lasts 5 minutes; the briefs allowed 10-minute waits and called
  waiting free. Median wait before a re-write: 11 minutes.
- **Cause 2, no context cap:** 86 of 188 agents went over 300k tokens; 46 of the 58 Opus builders did (median
  largest context 435k, largest 966,854). A bigger context makes every call and every re-write dearer.
- **Cause 3, resumed agents:** 41 agents were resumed after sitting idle for 30 minutes or more (33 of them Opus
  builders, for fix rounds), each time re-writing a context that had long expired.
- **The single dearest agent:** the account-saves builder, 68.8M index, 74 re-writes, 966,854 tokens of context.
- **Root cause:** the owner's rules that forbid all three (270-second waits, a 300k worker cap, one package per
  agent then a fresh one) were written in November on his old install and were never copied to the new machines.
  The orchestrator did not check for them before starting the swarm.
- **Size of the loss (estimate):** with waits under the cache limit those 646 calls would have been cache reads:
  about 323M of the 844M index, 38% of everything this project used. The same usage would have paid for about 1.6
  times the work, before counting the smaller contexts.
- **Fixed 12-24:** rules file, capped agent types, a 300k default cap for every model version, a preflight check
  with a fingerprint, corrected briefs and wait script. See `00-HANDOFF-NEXT-SESSION.md`.

## Reviews and fix rounds

- 27 review reports in `reviews/`; 14 verdict lines read "PASS WITH FIXES" or "ready after fixes". The other
  reports word their verdict differently and the collector does not classify them yet.
- Reviewers: Fable for art, accounts, coins and safety; Opus for the rest. 77 review-type agents in all (including
  the phase 1 audits): Opus 42, Fable 34, Sonnet 1.
- Fix rounds were mostly sent back to the original builder (33 Opus builders resumed). That is now against the
  rules: a fix round goes to a fresh agent.
- Not yet counted per finding: who found what. The review files carry the findings; a "Found by" tally is still owed.

## Efficiency trial (12-24)

- A third-party context-compression tool was tested in isolation against the normal workflow: 13 agent runs on 9
  exercises, all correct. It saved nothing measurable (minus 2% to plus 1%, inside the baseline's own spread of
  minus 7% to plus 10%), ran 16% to 35% slower, and left out lines the work needed. Not adopted.
- A small helper of our own with a batching rule saved 14% (3 runs). Still a proposal.
- The trial's real result was the cache finding above.

## Wins

- A full study and a 354-package plan in the first hours, with 119 owner decisions recorded.
- 50 packages merged in two days, each through a fresh-clone check, a secret scan and a push; `main` never broken.
- Merged work includes the release pipeline (F-04), one payout rule (G-01), the pilot safety gate (P-15), faster
  town drawing on weak machines (F-14) and phones and touch. Account saves (F-19) and four more branches wait in
  merge order (see `00-ORCHESTRATOR-STATE.md`).

## Lessons

1. Before any swarm, on any machine: run the preflight. Rules live per machine; they do not follow the account.
2. Waiting is never free for a subagent. No tool call over 270 seconds, one wait per message.
3. Cap every worker's context, by default and for every model version, not by naming one version.
4. One package per agent; a fix round goes to a fresh agent with the review notes.
5. Read worker context sizes whenever the usage meter is read. The meter alone hid this for two days.
6. Never call a setting the owner's choice without checking what wrote it.
7. When rewriting one section of a file, prove the rest is unchanged (a brief lost its tail for a few minutes on 12-24).

## Still to record

- A "Found by" tally of review findings; fix rounds per package.
- Tokens per phase once phase 2 ends; the release numbers (final gate timings, pilot results).
- The collector must run again before the project folder is moved or any worktree or transcript is pruned.

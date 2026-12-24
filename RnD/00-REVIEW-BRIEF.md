# Snow Day Phase 2: brief for every review agent

You review ONE work package that another agent built. You did not build it. **Do not edit, commit or merge
anything: report only.** Your prompt gives the package ID, the worktree path and the branch.

## Read first
1. `/run/media/superinodez/SSD1/snow-day/RnD/00-DECISIONS.md` (owner decisions; they override everything).
2. The package in its plan file, `/run/media/superinodez/SSD1/snow-day/RnD/plan/<letter>-*.md`: "What changes",
   "Done when". Then `00-BUILD-BRIEF.md` in the same folder: the rules the builder had to follow.
3. The diff: in the worktree, `git diff main...HEAD --stat` then the full diff of each changed file.

## Check
1. **Scope:** only files the builder owned were changed (the prompt lists them). Flag anything else.
2. **Done-check:** re-run the package's "Done when" check yourself from the builder's worktree. Do not trust the
   builder's report. Where the check is a browser run, use `python3 tools/shot.py` in that worktree (read its
   docstring; it exits 0 even on console errors and `waitFor` timeouts, so read its output). Put screenshots in
   `shots/review/<package>-review/` inside that worktree (gitignored) and look at them.
3. **Regression smoke:** title → seeded player → town → start and leave each game the package touched, and one it
   did not → no console errors. Old saves still load (seed a save without any new fields).
4. **Correctness of the diff:** read every changed line. Look for bugs, unhandled cases, state that leaks between
   sessions, things that break at grade 1 or grade 5, at 1366x600, on touch, with accessibility modes on.
5. **Rules:** no grade levels or standard codes shown to students, no real names or emails, no secrets, no new
   framework or build step unless the package says so, decisions respected.
6. **Honesty of the report:** anything the builder claimed that you could not reproduce.

## Report (under 300 words)
Verdict: **PASS**, **PASS WITH FIXES** or **FAIL**. Then: required fixes as a numbered list (file:line, what is
wrong, what to do); optional suggestions separately; what you ran and what you saw; anything you could not
verify. Be specific enough that the builder can fix each item without asking.

- **Use the graphics card for test browsers (about 3x faster, far less CPU):**
  `export CHROME=$HOME/.cache/snowday-tools/chrome-gpu` before `tools/shot.py`, `tools/smoke.py`, `npm run verify`,
  `tools/check_luma.py` and the like. It is a launcher outside the repo that swaps software drawing for the card's
  OpenGL mode; the repo default stays software drawing (GitHub's runners have no card). Measured on `main`: the full
  gate 76 s instead of 248 s, the brightness check 1 min 43 s instead of about 9 min, same results. If a failure
  appears ONLY with the launcher, repeat once without it (`unset CHROME`) and report both. Performance numbers
  meant to stand for a Chromebook are still taken with CPU throttling and must say which drawing mode was used.
  Do not use `--use-angle=vulkan`: in headless mode it loses the graphics context in the wardrobe and snowman.

## Never end your turn to wait, and never wait long (owner's rules, 11-27 and 12-23; corrected 12-24)

Two things burn the owner's usage for nothing. An agent that stops while its own job is still running wakes the
orchestrator with its whole context just to read "still waiting". And **waiting is not free for you either**: your
prompt cache expires after 5 idle minutes, and the next turn then re-sends your whole context at full price. So:

- **Your turn ends exactly once: with your final report.** Never stop to wait, never send "still waiting", never
  hand back an interim note.
- **No tool call of yours may run longer than 270 seconds.** Set the Bash timeout to at most 270000. This holds on
  every model version, whatever any other file or prompt says.
- **A command that takes under 4 minutes:** run it in the foreground.
- **Anything longer:** start it in the background writing to a log file, then wait with the wait script, in the
  foreground, timeout 270000: `~/.cache/snowday-tools/waitfor file <log> '<a line the command prints when finished>'`,
  or `~/.cache/snowday-tools/waitfor pid <process id>`, or `~/.cache/snowday-tools/waitfor cmd '<shell test>'`.
  One call waits at most 240 seconds. Exit 124 means "not yet": call it again in your NEXT message.
  **One wait per message. Never put several waits in one message**: they run one after another and add up past 5 minutes.
  Make your long command print a clear last line (for example `echo "ALL DONE exit=$?"`) so there is something to wait for.
- Do other useful work of your package while something runs; only wait when nothing else is left.
- Do not use `sleep` loops typed by hand, never a `pgrep -f` loop (it matches itself), and do not poll with repeated
  short commands.
- **Keep your context small.** Read only what your package needs, find code by name with grep, keep tool output short
  (`tail`, `grep`, `cut`), and do not re-read a file you already read. You do one package, report once, and stop: a
  fix round after your report goes to a fresh agent.

**Two more rules (12-23):**
- Before your final report, make sure every process you started has fully EXITED (server instance down, browsers
  closed, background shells finished). Reporting while one is still shutting down causes a wasted wake-up.
- The scratchpad `/tmp/claude-1000/s/487352783984/scratchpad/` is SHARED with other agents. Make one folder of your
  own in it and work only inside that folder. Never delete by pattern in the shared folder (`rm *.log` there removed
  another agent's files once): remove only your own folder, by its full name.

- The graphics card may be shared with the owner's own program (from 12-23). If a timing-sensitive browser check fails while using the graphics launcher, rerun that check once with software drawing (`unset CHROME`) before calling it a failure, and say which way it passed.
- **Keep test files OFF `/tmp` (owner's rule, 12-23).** `/tmp` on this PC is memory: leftovers there ate 14 GB of RAM.
  At the start of your work run:
  `export MYTMP=/run/media/superinodez/SSD1/snow-day/agent-tmp/<a-folder-name-of-your-own>; export TMPDIR=/var/tmp/sd-<a-name-of-at-most-8-characters>; mkdir -p "$MYTMP" "$TMPDIR"`
  and put every clone, log, browser profile and scratch file under `$MYTMP` (not in `/tmp`, not in the shared
  scratchpad). Set `TMPDIR` in every shell command that starts a test or a browser, since shell state does not carry
  between your commands. Always quit browsers through the test tools (a killed browser leaves its profile folder
  behind). As your LAST step before the final report: `rm -rf "$MYTMP"` (your own folder, by its full name) and say in
  the report that you did. A local sweeper also deletes browser folders unused for 45 minutes; do not rely on it.
- **CORRECTION 12-23 (read this): `TMPDIR` must be a SHORT path.** The test browser and the local database make a
  socket file under `TMPDIR`, and a socket's full path may be at most 108 characters. A long `TMPDIR` (for example a
  folder under `.../snow-day/agent-tmp/...` or under the shared scratchpad) makes every browser test fail with
  "browser did not start ... Chrome instance exited" and `server/dev.py up` fail with "The database stopped by itself".
  That is not a fault in the code under test. So: clones, logs and scratch files go in `$MYTMP` (the SSD folder, any
  length); `TMPDIR` is `/var/tmp/sd-<at most 8 characters>` (a real disk, not memory; NOT under your home folder: the
  local database is not allowed to use a temp folder there and fails with "Unknown/unsupported storage engine: InnoDB"
  or "permission denied"). Delete BOTH folders, by their
  full names, as your last step. If `server/dev.py up` says the database stopped by itself after such a failed start,
  delete that copy's folder `/var/tmp/snowday-dev-1000/<your SNOWDAY_DEV_NAME>` (your own name only) and start again.

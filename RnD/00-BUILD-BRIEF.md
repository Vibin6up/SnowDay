# Snow Day Phase 2: brief for every build agent

You build ONE work package. Your prompt names it (for example `L-01`) and the files you own.

## Read first (absolute paths; this folder is `/run/media/superinodez/SSD1/snow-day/RnD/`)
1. `00-DECISIONS.md`: the owner's settled decisions (D1-D61). They override anything else.
2. Your package in its workstream plan, `plan/<letter>-*.md` (F, A, L, G, W, P, M, Q): "What changes", "Files
   touched", "Depends on", "Done when". Then the audit sections it points to (`01`-`15` in this folder) for the
   detail: read those sections, not whole files.
3. `20-DEVELOPMENT-PLAN.md` section 3 (rulings R1-R16 and X1-X32) only if your package is named there
   (`grep -n "<your ID>" 20-DEVELOPMENT-PLAN.md`).

## Rules
- You are in your own git worktree on your own branch. **Write only the files your prompt says you own** (plus new
  files that clearly belong to your package). If you need a change in a file you do not own, do not make it:
  describe it in your report under "Requests to other packages".
- Do not edit anything under `RnD/` in the repo (it is a mirror) or in the outer RnD folder.
- Keep the game working: no half-finished states, no new console errors. Keep existing saves loading
  (`js/core/save.js` normalises old saves; if you add a saved field, default it there only if you own `save`).
- The stack today: plain scripts on a global `SD` namespace, three.js r128, no build step, no ES modules. Do not
  introduce a framework, a bundler or modules unless your package says so.
- Plain, short code comments that say why, in the style of the file. No real names or email addresses anywhere.
  No secrets in the repo (it is public).
- Students never see grade levels or standard codes. No chat. No free text typed by students that others see.
- Target window for any layout: 1366x600 usable. Touch and trackpad must work; never require a held drag as the
  only way to do something.
- Do not spawn subagents. Do not push. Do not touch `main`, other branches, tags, or git config.

## Tools on this machine
- `export PATH=$HOME/.local/bin:$PATH` gives Node 26 (`node`, `npm`, `npx`). Python 3.14 with `requests` and PIL.
  Blender is at `~/.cache/snowday-tools/` (only if your package is art). No sudo.
- Browser tests: `python3 tools/shot.py steps.json` (headless Chrome; read its docstring). It serves THIS worktree on
  a free port. Example steps and helper snippets: `RnD/harness/<audit number>/` in this folder holds the scripts
  each audit used (economy bots in `06`, whiteboard checks in `07`, question generators in `08`, town walks in
  `10`, accessibility matrices in `14`). Known weakness until Q-01 lands: the driver exits 0 even when the page
  logs `console.error` or a `waitFor` times out, so read its output; do not trust the exit code.
- Headless Chrome renders in software: fps is not real. Measure draw calls, triangles, JS time under
  `{"cdp":["Emulation.setCPUThrottlingRate",{"rate":4}]}`.
- Put screenshots under `shots/review/<package id>/` (gitignored). Look at your own screenshots.

## Done means
1. The "Done when" check in your package passes, and you ran it. Evidence in your report: the command, the key
   output lines, screenshot paths, numbers before and after.
2. A smoke run still works: title → new or seeded player → town → start and leave each game you touched → no
   console errors.
3. You committed your work on your branch in small, clear commits (message starts with the package ID, for example
   `L-01: skill switches hold in in-world games`). End each commit message with the line
   `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`. The working tree is clean when you finish.

## Your final message (under 300 words)
Branch name and commit hashes; what changed (bullets); the done-check evidence; anything you could not verify;
"Requests to other packages" (file, change, why); and any decision you had to make that the plan did not cover.
If you could not finish, say exactly what is left: do not claim more than you tested.

## Added after wave 1 (read these too)
- **Databases:** this machine refuses kill signals to `mariadbd` from agent sessions. Start and stop a local
  database ONLY with `python3 server/dev.py up` / `down` (see `server/README.md`), always with your own
  `SNOWDAY_DEV_NAME=<package id>` so you never share an instance. Never start `mariadbd` by hand, never delete a
  data folder while its server runs, and run `down` before you finish. Two stray instances (PIDs 265560, 284891)
  belong to the owner: leave them alone.
- **Commit trailer:** end commit messages with `Co-Authored-By: Claude <noreply@anthropic.com>` naming the model
  that actually did the work (for example `Claude Opus 5.6`).
- `tools/shot.py` does not collect console errors when given an outside `url`: inject your own collector there.
- `tools/check_skills.mjs` is broken (crashes at start); do not rely on it. F-02 replaces it.
- **Check your files are really committed.** This repo sits on a case-insensitive drive (`core.ignorecase=true`),
  so an ignore pattern such as `config.php` also swallows `Config.php`. Before you report, clone your branch into a
  temporary folder and run your done-check THERE, not in your worktree. Never name a source file so that it
  matches a secrets pattern in `.gitignore`.
- **Never write the whole save from a side path.** A timer, `pagehide` handler or status update must re-read
  `localStorage` and patch only its own field: another tab may hold newer coins. Test with two tabs.
- **Scratch space:** the scratchpad folder is shared by every agent. Work only inside your own uniquely named
  subfolder (`<scratchpad>/<package id>-<random>/`); never delete or overwrite a folder you did not create.
- **This machine is shared and often overloaded** (up to 8 agents, each driving headless Chrome with software
  rendering; load averages above 100 on 32 cores have been seen). Run at most TWO browsers at a time yourself,
  prefer virtual-clock tests over real-time waits, use generous timeouts, and when a run times out re-run it once
  before calling it a failure (say so in your report). Stop every browser you start.
- **The gate exists now:** `npm run verify` (syntax, answer-key and catalogue checks, unit tests, a real play-through
  smoke run of all nine games; about 4-5 minutes; `export PATH=$HOME/.local/bin:$PATH`) must exit 0 from a fresh
  clone before you report, for any package that changes game files. If your change alters a number the gate pins
  (payouts in `tests/payouts.json`, catalogue, standards), update that file in the same commit and say so.
- **/tmp is memory-backed and has a quota** (it filled once with ~2,000 leftover browser profile folders and broke
  running agents). `tools/shot.py` and `tools/smoke.py` now clean up after themselves: use them rather than your
  own driver code; delete your fresh clones and large scratch files when you finish; never leave a browser running.

- **Use the graphics card for test browsers (about 3x faster, far less CPU):**
  `export CHROME=$HOME/.cache/snowday-tools/chrome-gpu` before `tools/shot.py`, `tools/smoke.py`, `npm run verify`,
  `tools/check_luma.py` and the like. It is a launcher outside the repo that swaps software drawing for the card's
  OpenGL mode; the repo default stays software drawing (GitHub's runners have no card). Measured on `main`: the full
  gate 76 s instead of 248 s, the brightness check 1 min 43 s instead of about 9 min, same results. If a failure
  appears ONLY with the launcher, repeat once without it (`unset CHROME`) and report both. Performance numbers
  meant to stand for a Chromebook are still taken with CPU throttling and must say which drawing mode was used.
  Do not use `--use-angle=vulkan`: in headless mode it loses the graphics context in the wardrobe and snowman.
- **Commit author address:** the repo's `user.email` is the owner's chosen project address (set in the repo config). Never set or pass another
  author or committer email (`git -c user.email=…`, `--author`, `GIT_AUTHOR_EMAIL`); never write a real address
  in a commit message or trailer other than the model's `noreply@anthropic.com` line.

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

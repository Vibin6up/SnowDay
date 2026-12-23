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

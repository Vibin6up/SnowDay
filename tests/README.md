# Tests

Before merging anything:

    npm run verify

It runs three steps, always all of them, and exits with 1 when any fails. There is nothing to install with npm.

| Step | Alone | What it proves |
|---|---|---|
| check | `npm run check` | every script parses; every question generator holds its rules at every grade; standard codes hold; `server/catalog.json` has the game's ids and prices |
| test | `npm test` | saves, coins, catalogue, question picking and skill switches, standard codes, and that every named file exists; in Node without a browser. Then the browser driver's self-tests: about 40 runs that are broken on purpose must each be reported as failed (`tools/qa/selftest.py`, under a minute) |
| smoke | `npm run smoke` | in headless Chrome: new player, town, lodge, closet, title, reload; every game left half way, then played to its own end and paid as in `payouts.json`; no errors or new leaks |

When something fails, the last line names each failed part (for the smoke run: which game) and says whether it is on the known-flaky
list in `verify.mjs`. That list is empty and should stay so: a test that fails by chance gets its cause found.

`npm run verify -- all` adds the longer browser checks: every file named `tools/test_*.py` (exit code 0 = pass). Several of them, with a list of
how each went at the end: `python3 tools/qa/run.py test_tabs "test_workspace card sums"`; without a name it lists them all. On GitHub the
quick ones run on every push (`.github/workflows/ci.yml`, job "browser"), the rest every night (`nightly.yml`), among them those
that need the local server (`server/dev.py up`, `seed`, `seed-reports`).

Needs: Node 22 or newer, Python 3 with `requests` and `Pillow`, and Chrome with its driver. `tools/shot.py` looks in
`~/.cache/snowday-browsers`, or set `CHROME` and `CHROMEDRIVER`. It never picks another browser by itself;
`SD_BROWSER=firefox` asks for one. Stopping a run, even with `kill -9`, stops its browsers too (Linux).

`SD_FULL=1 npm test` also tries every random walking-grid set: run it nightly, or whenever the grid code in `js/core/town.js` changes.

## Adding a test

- Rules and numbers: `tests/<topic>.test.mjs`. `loadGame()` from `lib/game.mjs` loads the real scripts listed in
  `index.html` with a stand-in page and seeded random numbers. Old saves go in `fixtures/` (made-up names only).
- Something that needs a real page: `tools/test_<topic>.py`, using `driver.Browser` and `driver.main` of `tools/qa/driver.py`. The
  driver fails the run by itself on errors in the page, missing files, a lost or single-colour 3D picture, a wait that runs out and a
  browser that dies; its last line is `RESULT pass|fail <checks> <failed>`. An error the test causes on purpose is declared with
  `expect(pattern, reason)`. A fault somebody else has to mend: `driver.known(...)`. Never use `shot.Browser` alone: it reports nothing.
- After a wait that ran out, `test-results/driver/` has a screenshot, the state of the page and the last lines of its console.
- Every control on the teacher pages has a check in `tools/test_settings_reach.py`: see `docs/testing/SETTINGS.md`.
- Clean-up stops only processes the driver started itself, found by descent and start time, never by name or port. `tools/qa/decoys.py`
  proves it with other programs beside it. A test that stops the web server of `server/dev.py` uses `driver.stop_dev_web()`.
- A quick look at one thing: `python3 tools/shot.py steps.json`, as strict as the rest. Its docstring lists every step.
- `tools/smoke.py --only bakery` tests one game. It asks the game for its list, so a new game is covered by itself.
  Pictures land in `test-results/smoke/`.
- The same run fails on anything a game or the lodge leaves in memory, and names the line that made it (`tools/leakwatch.py`).
- `python3 tools/perf_lap.py` runs the speed lap (`?perf=lap`) and compares it with `perf/budgets.json`. About 8 minutes, not part of `verify`. See `docs/SPEED-TEST.md`.
- `tools/playbot.py` holds the virtual clock and the bot that plays a game to its end. A game that pays differently on
  purpose: change `payouts.json`. A changed price or item: `python3 tools/export_catalog.py` writes the catalogue again.

- `node tests/check_words.mjs` works every word problem again from its own words (300 per story and size). A changed or new story: write
  how it is solved into KEY there, then `node tests/check_words.mjs --doc` makes `docs/content/word-problems-for-review.md` again.
  `python3 tools/test_words.py` looks at them in the browser, in six window sizes, with an example of every other math skill on a phone: no
  step or reason cut off, no sum over two lines (`SIZES="390x844x1"` = only that size, every story).
- What a child is told about a wrong answer must be true for the numbers of that question. `tests/lib/slips.mjs` works out what each mistake
  gives, for every math skill, apart from the game. A new mistake tag needs its line there; without one the checkers refuse it. The same file
  holds the words of methods that a grade has not met yet ("carry" before grade 2).

## What a pass does not prove

- That every ELA key is right. The maths is worked again by `tests/check_steps.mjs`: the steps, the key and, where the title
  is a sum, the title itself (2,000 questions per skill and grade; `--n 20000 --seed 5` looks further). For
  `e1_punctuation`, `e4_commas` and `e5_tense` the key is not compared with the explanation at all, and for `e4_shades`
  it hardly helps, because the explanation lists every choice.
- That a game is fun, looks right or is easy to use: nobody looks at the pictures. The bot uses the games' test hooks
  (`SD_*_TEST`), so a broken control can hide behind them; only the first seconds use real taps, drags and keys.
- Every path through a game: it plays grade 3, the easiest course, all answers right. `npm run verify -- extra` adds
  other grades and wrong answers. Luck-based payouts are checked as a range.
- Speed, real graphics chips, sound you can hear, or anything on `server/` and `teach/`.

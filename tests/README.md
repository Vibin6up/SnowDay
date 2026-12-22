# Tests

Before merging anything:

    npm run verify

It runs three steps, always all of them, and exits with 1 when any fails. There is nothing to install with npm.

| Step | Alone | What it proves |
|---|---|---|
| check | `npm run check` | every script parses; every question generator holds its rules at every grade |
| test | `npm test` | saves, money, catalogue and question picking, in Node without a browser |
| smoke | `npm run smoke` | in headless Chrome: new player, town, all games started and left twice, lodge, closet, title, reload, with no errors or new leaks |

`npm run verify -- all` adds the longer browser checks: every file named `tools/test_*.py` (exit code 0 = pass).

Needs: Node 22 or newer, Python 3 with `requests` and `Pillow`, and Chrome with its driver. `tools/shot.py` looks in
`~/.cache/snowday-browsers`, or set `CHROME` and `CHROMEDRIVER`.

## Adding a test

- Rules and numbers: `tests/<topic>.test.mjs`. `loadGame()` from `lib/game.mjs` loads the real scripts listed in
  `index.html` with a stand-in page and seeded random numbers. Old saves go in `fixtures/` (made-up names only).
- Something that needs a real page: `tools/test_<topic>.py`, using `shot.Browser`.
- `tools/smoke.py --only bakery` tests one game. It asks the game for its list, so a new game is covered by itself.
  Pictures land in `test-results/smoke/`.
- Known leaks are named in `KNOWN_LEAKS` in `tools/smoke.py`; take them out when they are fixed.

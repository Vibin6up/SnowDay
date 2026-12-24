# The speed test on a real Chromebook or iPad

1. On the device, open the game's address with `?perf=lap` at the end, tap **Start the speed lap**, and leave it alone for about 7 minutes, plugged in.
2. When the table comes, take a photo of it and tap **Save file** (or **Copy report**, and paste it into an email to yourself).
3. Give the file to Claude with the name of the device. The budget is then filled with `python3 tools/perf_lap.py --report FILE --set chromebook-1` (or `chromebook-2`, `chromebook-3`, `ipad`).

Good to know
- Saved players are not used and not changed. The report holds no names.
- `!` and `!!` mark slow numbers. The line under the table says from where.
- If the browser gives up on the way, open the same address again in the same tab: it shows the numbers so far.
- To see the numbers while playing, use `?perf=1` instead. Both are also buttons in Teacher settings (hold **Teacher**, PIN), under Graphics. Opening the game without `?perf` turns the numbers off.
- Three devices side by side: `python3 tools/perf_compare.py a.json b.json c.json`.

On this computer, `python3 tools/perf_lap.py` runs the same lap and fails when a number is over its budget in `tests/perf/budgets.json`. That file says which computer and which kind of drawing each budget came from. The real devices stay blank until their first test. After a wanted change that costs more, run it again with `--set pc-card` (and once with `--software --set pc-software`), and commit the file.

## The games on a slow computer

The lap above walks the town and starts each game. `python3 tools/perf_games.py` plays every game and the town for 12 seconds on a stand-in for a slow Chromebook (drawing in software, 1366x768, the processor four times slower, the graphics setting Fastest), plays each game five times in a row to see that nothing is left behind, and fails when a number is over `tests/perf/games-budget.json`. It takes about 8 minutes, so it belongs with the nightly checks and not with every commit. The head of the tool says what each number means and which switches try things out (`--card`, `--level`, `--profile`, `--pre`, `--settle` for the automatic level).

The stand-in is not a Chromebook. Its frame time rises and falls with whatever else the computer is doing; the processor time for one picture (`cpu`) is the number that holds still, and the budget trusts that one and the counts. It also writes down the computer's 1-minute load for every place. Over 8, other work shares the processor and times cannot be judged: the tool warns at the start, a time over the budget is then a warning and not a failure, and a budget set on such a day says so itself (`quiet`, `load`, `quietNote` in the file). Counts and the five plays do not depend on load and are always judged. After a wanted change that costs more: run it three times with `--out`, then `python3 tools/perf_games.py --report A B C --set`, commit the file and say why.

What the Fastest level gives up for speed, and only there: no edge smoothing, trees from about a third of the triangles and mountains from half, and the lighter cut of the other kids in the cocoa stand and the snowball fight. Software drawing gives up edge smoothing on every level. The automatic level gets the same lighter scenery once it has given up the soft look.

In the town the Fastest level also gives up (F-14): the far ring of trees has two rings of branches a tier instead of four, the round signs at the edge of the screen have no frosted blur behind them, and the lamps' pools of light on the snow are not drawn by day. Its sky is the same picture, computed more cheaply; the version with stars is made ready at the moment evening begins.

On a Chromebook, after the lap, stand in the town on Fastest for a minute and look at three things the lap cannot judge: the signs at the edge of the screen while turning, the far trees against the mountains, and the moment evening begins (a short stop there would be the star sky being made ready: write it down).

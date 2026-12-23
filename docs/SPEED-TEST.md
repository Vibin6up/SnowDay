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

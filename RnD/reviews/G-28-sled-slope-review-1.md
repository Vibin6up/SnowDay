# G-28 "Sled: no more empty slope": review 1

Branch `worktree-agent-a6fab651044d08f82` at `02c6bc2`, in a fresh clone (already contains origin/main `585465e`), after `python3 tools/export_words.py`.
Lines are in `js/games/sled.js` unless said otherwise. Scripts: `RnD/harness/phase2/G-28/review1/` (`drive.py` = by hand, `spree.py` = the guessing part of the payout test).

## Verdict: PASS WITH FIXES (1 must fix, 5 should fix, 6 small)

The empty slope is gone, nobody is launched, a tapped gate is the answer, every question was recorded once in all my rides, and nothing leaks.
The fault that matters: **Go gives an answer the child has not chosen.**

## Must fix before merge

**1. "Go!" without choosing records an answer (`wantGo`, 1314-1318; reset in `ask`, 1272).**
The rule "a child who has not steered and stands between two gates has not chosen yet" only works when the sled happens to stand between gates.
With 3 answers it starts exactly in front of the middle one. After any question it still stands in the lane of the last answer. The button says only "Go! ▶", nothing marks the gate it will take, and it is the same button that starts the ride.
Reproduce: `drive.py CLONE go` (Up on each question, never steering). Grade 1: 3 of 3 questions recorded that way (right, wrong, wrong). Grades 3 and 5: question 1 waved the gates as intended, questions 2 and 3 were recorded at once in the old lane.
A fix must achieve: Go starts only after a choice made **for this question** (a gate tapped, or steering since the question came); otherwise the gates wave, whatever the number of answers and wherever the sled stands. The gate that Go will take should be visibly marked. Test it with 3 answers and on questions 2-5.

## Should fix

**2. A steering tap in the first moments of a question is an answer (pointer handler and `gateAt`, 1052).** Gates count from the first frame of `ask`, while they still rise. A tap where a gate stands, 0.25 s after the question came, set Go and was recorded in 6 of 6 tries (5 wrong; the time to read was 0.8-1.3 s). A tap on another gate corrects it, but only for about 2 s. It takes bad luck: 2.5% of the snow under the banner is gate or coloured line (20 of 800 points, none lower than y 321 of 600). A fix must achieve: a tap before `readT` never says Go and never becomes the answer by itself; a finger that went down before the question came does not count either.

**3. The coloured line on the snow is also a button (1052: "or its lane on the snow").** A tap on the snow at y 303 or 335 of 600, just above the rider's head, launched and answered (2 of 2). That is where a child taps for a flake. A fix must achieve: only the arch and its sign say Go; the line steers at most.

**4. Snowflake coins are lower for a careful child, not for a quick one (`FLAKES_A_ROUND`, 41; `spawnWait`, 1243).** For a child who goes after every flake: Go after 2 s 2.7 / 2.7 / 2.7 coins (grade 1 / 3 / 5), 9 s 2.3 / 2.0 / 2.0, 30 s 2.0 each. Main: 2.0-2.7 at grade 1, 3.0 at 3 and 5. So on the easy slope a quick child gets as many as before or more; the average (57-60) sits right at the third coin (60). The three flakes of each wait are outside the allowance. This was the owner's complaint. A fix must achieve: about 2 for quick children too, with the wait flakes counted, and the test limit (65, `FLAKES_MOST`) under 60.

**5. `tools/test_sled_slope.py` is not yet the sled's `test_skate_gates.py`.** It covers "the chosen gate counts", not "what was not chosen does not". Go without steering is tested only `if nAns%2===0` (line 90) and only on question 1, which steps around finding 1. The late tap is a made-up handler call, not a real tap. Needed: findings 1-3 as cases, gate A then B, a gate then a key, a double tap, and exactly one record each time.

**6. The payout test treats the sled as a game that is slow to reach its questions (`SPREE`, `tools/test_payouts.py` 42).** That was true; now the first question comes about 1.5 s after the start. "Leave after 1" is now worth as much as staying at grade 1. Add the sled to `SPREE`.

## Small

7. `ms` is the time of the **first** Go (`goAt`, 1318 and 1366), also when the child then changes gate: 183-200 ms recorded for a gate crossed over 2 s later, and a wrong one is noted as hasty. Use the moment of the last choice.
8. `spawnOne` (1216) makes arrays (`obs.filter`, a list literal) for each thing it lays out, about twice a second, not every frame. The file's header promises none; count in a loop.
9. After a wrong answer the next question still comes 5 s later, while the explanation is timed for up to 12 s (1387), so a long one is cut off for a slow reader. Main does the same; not caused by the 14 s round.
10. Calm mode works (picture widens to 71 instead of 75 degrees, tilt 0.036 instead of 0.120, no full spins), but every Go now adds a boost with speed streaks and edge glow, in calm mode too (1331). Leave that boost out there.
11. "A struggling child's session" is 65.3% of a typical one against a floor of 65%. It passes, with no room left. I did not measure main.
12. On a 667 x 375 screen the waiting signs are about 38 px wide and hard to read in a picture at 1 dot a point (`shots/phone_ask.jpg`). That is where the child must now choose. A real phone draws finer; bring the gates nearer on small screens if it is still hard there. The picker fits, but the banner hides the rider.

## The questions asked

- **Why the guessing share rose, and is it right?** It is right, and the model is not kinder than the game. A guesser's coins follow rounds per minute, and the shortest round went from 16 to 14 s. A careful child lost in snowflakes what the shorter round gave, a guesser had little to lose. Quick leaving also pays more, because the forced 8.5-10 s wait is gone. Played out as minutes of real guessing in 12 ways (`spree.py`): .45 / .42 / .39, best way "just play on". Far under 0.90. The change to the bot (Go after thinking) is fair: Go is held until `readT`, and the wait after hasty answers holds too.
- **Skip thinking or stall for coins?** Finding 1 is the only way to skip choosing. Waiting 40 s gave no flake to a sled that stayed put, and only 3 are laid out per question. Tapping two gates by turns holds the approach (25 s tried) but records nothing and pays nothing.
- **Slow readers:** the question waits without limit (40 s tried). The 14 s only matters to a child who answers in under about 9 s.
- **Bumps and trees:** 0 of 30 chosen gates missed when going at once through what was left on the slope. Collision uses the sled's place only, so character size changes nothing.
- **Few frames:** software drawing with the processor slowed 6 times (10 frames a second): 15 of 15 by tap, 15 of 15 by key. Real touch 4 of 4, and 1 of 1 on a phone-size screen.
- **Grades:** K, 1, 3 and 5 start and ask; no grade level on the picker or the slope.
- **Not checked:** the Board opened over a waiting question (it did not open in my script), a real phone or Chromebook.

## My numbers against the builder's

| | builder | measured |
|---|---|---|
| longest empty stretch | 14.2 → 1.0 s | 14.2 → 1.0 s |
| flake coins, child after every flake | 2.5-3 → about 2 | 2.0-3.0 → 2.7 (Go after 2 s), 2.0-2.3 (9 s) |
| careful coins a minute, grade 1/3/5 | 7.1 / 7.8 / 8.6 | 7.8 / 7.9 / 8.6 (gate), 7.3 / 8.0 / 8.7 (again); main 6.8 / 8.1 / 8.6 |
| best guessing, share of careful | .46 / .44 / .40 | .42 / .43 / .41, .45 / .49 / .39 (again), .45 / .42 / .39 (minutes of guessing); main .39 / .41 / .34 |
| idle child, coins | 0 | 0 / 0 / 0 (main 4 / 0 / 0) |
| geometries in town after each of 6 rides | flat | 254 every time (textures 42, programs 57) |
| speed lap, sled draw calls (graphics card / software) | 79 / 73 | 79 / 76, both inside budget (82 + allowance); shapes 422 / 415, programs 63 / 63, 60 frames a second on the card |

`tests/perf/budgets.json` is not changed on this branch, although the task named it; it needs no change.

## Exit codes

verify 0, 0 · test_sled_slope 0, 0 · test_payouts 0 · test_skate_gates 0 · test_apple 0 · test_tabs 0 · smoke_part --check 0 · build 0 · test_release --browser 0 · dist_size 0 · secret_scan 0 (0 findings) · perf_lap graphics card 0, software 0

## Merging with the workspace (`worktree-agent-af7d828357fe36492`)

Read from both diffs, not run together. That branch keeps its own `picked` lane: it steers there every frame, and `judge` uses `picked` even when the sled is elsewhere. It counts on the gates coming by themselves. Here they never do, so taken as it stands **a pick would steer the sled and then wait forever**. G-28 already has the right idea, `aim`: drop `picked` and make a pick the same as a tap on that gate.

1. In `ask()`, after `aim` is reset and `ans` is final (at most 4 answers): `SD.Whiteboard.setPick(q, ans, (i) => choose(i))`. One function `choose(i)` for tap, pick and switch button.
2. `choose(i)` while `ask`: set `aim`, `tx = gx[i]`, `touched`, `steered`; then `wantGo()`. When Go was already said, only change `aim`, `tx` and the time of the choice. A pick is a deliberate choice, so it needs no second press of Go. `readT` still holds.
3. `choose(i)` while `gates`: the late-tap rule. The row waits until the sled is in front of that gate (`hold`), so the branch's "chosen too late to get there" case is gone.
4. Last 10 units (`rowZ > SZ - 10`): the right gate may be lit, so no new answer. Stop offering the pick from there (`setPick(q, null, null, ...)`), or a child could see no green light, open the Board and pick another. An offered pick must never be dropped without a word.
5. `judge()`: `if (aim >= 0) lane = aim`, once. `ms = (time of last choice - askT) + SD.Whiteboard.spent()`. Keep `noInput` false.
6. Steering afterwards (key or drag) clears `aim`, as now.

Test, in `tools/test_workspace.py` or the sled test, with real clicks: open the Board on a waiting question, pick the right answer from the far side of the slope, press Check, and **do not press Go**. Expect one record, right, with a time that includes the Board, and the next question to come. Repeat with a wrong answer; after a tap on another gate; with the Board opened while the gates come; and in the last 10 units (first answer stands). `test_workspace.py` sets the sled's test hook, which hides the Go button: a pick must work without it.

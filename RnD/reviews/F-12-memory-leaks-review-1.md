# F-12 memory leaks: review 1 (Opus, 2026-12-23): PASS WITH FIXES

Branch `worktree-agent-ac6bd14ee23256570` (builder `ac6bd14ee23256570`). The game code is sound; both fixes are test tooling.

## Required
1. **CI never runs `loops`.** `tools/ci/smoke_part.py`: `loops` is not in `PART_1` and part 2 lists only games. Use THREE
   parts (also in `.github/workflows/ci.yml`): app + snowball; loops + cocoa + skating; the rest. Estimated 6-7 minutes
   each on GitHub (today's two parts: 234 s and 265 s locally; part 1 took 8:48 on GitHub).
2. **The leak check misses real leaks.** `leaks()` stops at the first clean visit. Of five planted leaks it caught two
   (texture per game, material per remote kid) and missed: geometry on every second visit, a lodge listener, a
   thumbnail canvas. Reviewer's patch: `reviews/F-12-stricter-leak-check.patch` (checks visits in pairs, counts a line
   only if it leaks in both, adds listeners, canvases and a card loop). With it all five are caught; bakery 20/20 clean,
   full smoke 2/2. Still hidden even then: one-time leaks, objects never drawn, growth in `E.geo` / `E.mat`.

## Verified
No use-after-free (mixed games, four quality tiers, lodge, closet, remote kids, forced context loss). Cocoa textures
71→191 before, 43→43 after; remote kids 129→535 before, 46→46 after. Three virtual hours: textures 65-70, listeners and
DOM flat, heap level near 24 MB. Thumbnails: 63 looks × 7 framings, 0 pixels different. Disposal cost a few ms.

## Existing flake (not F-12's)
The skating payout check fails about 1 run in 8 (`main` 4/40, branch 6/40). G-01 replaces that payout code; re-measure
after G-01 merges and fix separately if it remains.

## Not tested
Equipped pets and rides (closet preview only); the patch on current `main` (it applies cleanly).

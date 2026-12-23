# Recommendation: build Option A, Star Wreath

## Why A

1. **It is the only layout with no unlucky lot.** All ten porches are 39 to 42 m from the tree and look straight at it. Every lot has a house on both sides. The average walk from a porch to a game door differs by 6 m between the best lot and the worst (121 to 127 m). In B it differs by 24 m and four lots sit at the ends; in C by 76 m.
2. **The plaza really is where everyone meets**, because it is everyone's front garden. Eight seconds from any door, and on the way to everything. In C the square is 16 to 31 seconds from home; in B it depends on the lot.
3. **It is the most spread out for the least extra walking.** The area is 2.24 times today's, but the average walk from home to a game is 25 seconds against 20 today (B 32, C 36). The longest walk in town is 55 seconds on foot, 17 on the snowmobile, 13 on the reindeer.
4. **Children see each other's houses.** From any porch four other houses are within the low tier's 60 m; from the tree all ten house fronts are within 50 m. A lap of the ring road past every decorated house is 188 m: 38 seconds on foot.
5. **A child who cannot read can stand at the tree and turn.** Five roads, each with a giant landmark at the end, a picture stone at the start and its own lamp colour. And the tree's star is always "the way home".
6. **It flies well.** The round outline has no corners; the tree in the middle is the natural thing to circle; at night the ring of lamps and the five lit roads make a star in a wreath.
7. **It fits the budget in the estimate**: worst view 65 draw calls and 61,000 triangles on the low tier (budget 75 and 100,000), 78 and 106,000 on medium (budget 130 and 185,000), with ten decorated houses and eleven avatars. The three options are within a few percent of each other here, so cost does not decide between them.

## What to borrow from the others

- **From B, the street feeling.** Lamps on both kerbs of the ring road, light strings across each spoke mouth, and a name arch there. A ring can feel like a roundabout unless it is dressed like a street.
- **From B, ice you can cross.** Make Mitten Lake a real short cut for skates and give skates a small speed bonus on ice, so the first ride a child buys (30 coins) has a place where it shines.
- **From B, a view that ends in something.** Each spoke already ends in a landmark; keep the last 40 m of each spoke straight so the landmark is seen from the plaza.
- **From C, the picture from the sky** as a goal: "see the star in the wreath" from the ceiling over the tree.
- **From C, separate rooms.** Keep the Pine Belt thick enough that districts are hidden from the ring. It hides the swap from real models to skyline pieces, and it means the houses and the busy game doors never share a view.
- **From C, a present zone at home** is not needed in A: the three clearings are 7 to 16 seconds from every porch.

## Risks

| Risk | How likely | What to do |
|---|---|---|
| The cost figures are a count, not a measurement. Ground detail, snow banks and real decorations may cost more than the allowances. | medium | Grey-box the layout with stand-in models at the budget sizes and run the F-09 lap on the three Chromebooks before any art is built (package 2 below). In the estimate the low tier has about 39 % headroom on triangles and 13 % on draw calls. |
| Five similar roads confuse a young child. | medium | No two districts share a ground feature (rise, hill, lake, park, shops); landmark, picture stone and lamp colour per road; test with two first graders in the grey-box. |
| Games are farther from the tree than today (22 seconds on average against 11). | certain | The Map button, the guide arrow along road waypoints, and skates at 30 coins. If the pilot shows too much walking, the outer districts can move in by 15 m without changing the design. |
| On the low tier, houses across the plaza are blocks with lights. | certain | Make the far level a coloured block plus lights, not lights alone, so it reads by day. Owner question 3. |
| The ring is the heaviest thing to load first. | medium | Stage 1 loads only the child's pair and the two pairs beside it; the far side arrives as blocks, then fills in. |
| Flying shows the draw distance from above. | medium | Ceiling at 20 m, haze from 35 m, skyline set, dotted fade. Check from the ceiling in the grey-box on a low-tier Chromebook before the flying package is built. |
| Moving every door and the home breaks tests and saved positions. | certain | The layout becomes one data file; the walk-grid tests and the Map picture are generated from it; a saved position outside the new map falls back to the child's porch. |
| Five bridges on the south side are pinch points. | low | Decks 5 m wide, 8 to 49 m apart along the creek; the creek stays jumpable on any ride (a travel goal). |
| Front yards are only a little bigger than today's (217 m2 against 200), because the ring is kept tight so neighbours stay within 60 m. | low | Enough for eight decoration spots. If decorations feel cramped, widen the ring by 5 m; the next-but-one neighbour then falls just outside 60 m on the low tier. |

## Questions for the owner (six)

1. **Which layout?** Suggested: **A, Star Wreath.**
2. **How much bigger?** Suggested: **as drawn, 320 x 256 m, 2.2 times today's area**, then decide after walking the grey-box. It can go 15 % either way without redesign.
3. **On the weakest Chromebooks, may houses more than 60 m away be drawn as a simple coloured block with their lights?** Suggested: **yes.** Near houses are always real; the alternative is fewer decorations for everyone.
4. **Flying limits: ceiling at 20 m, no landing inside anyone's yard or on a porch, doors only work on foot.** Suggested: **yes to all three.**
5. **Santa's presents always land in the same three marked clearings (striped pole), and wait 2 minutes instead of 90 seconds.** Suggested: **yes.** The worst-case walk is 30 seconds; fixed places are something a first grader can learn.
6. **The cocoa stand leaves the plaza and joins the bakery on Treat Street, so the plaza holds only the tree, fire ring, bandstand and Sleigh Stop.** Suggested: **yes**: the plaza stays open for eleven avatars and the growing tree. A cart that sells nothing can stand on the green for atmosphere.

## Build outline

Hours are agent-hours and rough. "New" means not already inside another package's estimate.

| # | Package | What it delivers | Model, hours | Needs |
|---|---|---|---|---|
| 1 | **Layout data, frozen** | `town-layout` data file made from `numbers.json`: bound, plaza, ten lots (x, z, ry, porch, gate), doors, roads as control points, bridges, ramps with fans, secrets, present zones, districts, landmark heights. Walk-grid origin and size read from it; flood fill starts at the plaza. A check script (port of `tools/make_maps.py`) for access, ramp fans and secrets. | Opus, 10 h new | owner's answers to questions 1 and 2 |
| 2 | **Grey-box town and Chromebook lap** | The new town in the running game with flat ground, painted roads, stand-in boxes at the budget triangle counts for every building, tree, lamp and house, all doors and the Map screen moved. F-09 lap on three Chromebooks from the plaza, a porch, the worst views the script found, and the ceiling. | Opus, 14 h new | 1, F-09, F-10 (merged) |
| 3 | **Layout v2** | Changes from the lap and from the owner's walk-through; coordinates frozen for art and for the lots package. | Fable, 4 h new | 2 |
| 4 | **Distance drawing** | District chunks, skyline set, dotted fade, haze, staged loading. Part of F-22 and F-28, with the layout as input. | Opus, about 12 h inside F | 3, F-21 |
| 5 | **Ten lots from data (M-03)** | As planned, now on the ring: `lotLayout(10)` returns the frozen lots; lot-local intro, mailbox, porch ramp; empty-lot plot. | as M-03, 24 h | 3 |
| 6 | **Town art on the new positions (A-33, A-34, A-37)** | Nature, landmarks, plaza, homes and the ring street, built to the frozen positions, sizes and landmark heights. | as planned | 3, A-11 |
| 7 | **Access test (W-24)** | The automated wheelchair-path check, extended with the ramp-fan and secret checks from package 1. | Sonnet, 5 h (W-24 has 6 h) | 5 |
| 8 | **Santa's three zones (D70)** | Zones from data, one present per zone, per-child pick-up, 120 s wait, sleigh at 30 m. | Opus, 4 h new on top of M-23 | 3 |
| 9 | **Secrets and travel goals (W-27 and the travel-stunts package)** | 25 spots from data, three golden snowflakes a day, flag lines on ramps, the 35-degree ramp rule, album pages. | Sonnet and Opus, 8 h new on top of W-27 | 3, W-26 |
| 10 | **Flying (D69, D71)** | Height value per grid cell, ceiling, edge steering, landing ring, no-fly domes, Sky Ramp, pet seats. | Fable, about 20 h | 3, 4, A-31 and A-32 for seats |

Order: 1, 2, 3 first and alone (about 28 hours, one agent after another, since all three edit the town). Then 4, 5 and 6 can run side by side with agreed file ownership; 7, 8 and 9 after 5; 10 last.

**Before the art overhaul builds any town piece**: packages 1 to 3 (frozen positions, sizes, road widths, landmark heights, the lot standard) and the Chromebook lap result.

**Before the ten-lots package (M-03)**: packages 1 to 3. M-03's own plan of "ten lots on the crescent at a 17.5 m pitch" is replaced by the ring; everything else in M-03 stands.

New work that is not already inside another estimate: about 45 agent-hours (packages 1, 2, 3, 8, 9 and the extra in 7).

## Notes for the coordinator

- **Package numbers clash.** Decisions D68, D69 and D72 call the new packages W-30, W-31 and W-32, but `plan/W-world-loop.md` already uses those numbers for skill badges, the events calendar and the town tree. They need new numbers before they go into the master plan.
- `town.js` changed while this study was being made (F-10 merged). The maps and numbers were regenerated after the merge. The script finds the tree lists by their comments, not by line number.
- `tools/make_maps.py` re-draws all four maps and `numbers.json` in about a minute (Python 3 with Pillow only). Change a coordinate in `tools/layouts.py`, run it, and it reports any ramp fan, secret or door that is no longer clear or reachable.
- Not checked: nothing here was run in the game or on a Chromebook. Tree positions in the options are generated by rule and will be re-placed by the art package. Today's rim trees are approximate, because the game places them with its own seeded random.

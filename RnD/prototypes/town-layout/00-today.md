# Today's town: what is really there

Map: `today.png` (drawn from the coordinates in `js/core/town.js`, read on 22 December after package F-10 merged; 6 pixels = 1 m, north up, the same scale and legend as the three option maps).

Units: 1 game unit is treated as 1 metre. x runs east, z runs south. Constants are named as they appear in `town.js` so they can be found again after the file moves.

## The numbers

| Thing | Value today | Where it comes from |
|---|---|---|
| Playable area | 224 x 156 m, corners rounded at 16 m: 34,724 m2 | `BOUND` |
| Walk grid | 236 x 166 cells of 1 m = 39,176 cells, origin (-118, -84) | `CELL`, `GX0`, `GZ0`, `NX`, `NZ` |
| Grid build time | about 3 ms after F-10 (was about 560 ms); `Town.rebuildGridArea` redoes one block, then floods the whole map again | F-10 merge note |
| Village Square | 34 x 32 m paved, centred (4, 3.5); tree at (4, 4); fire pit at (16.5, 6.5) | `SQUARE`, `FIREPIT` |
| Lodge (shop) | building at (-28, -8), door at (-24.6, 0.4), porch step 0.44 high | `LODGE`, `PLACES.rideshop`, `groundHeight` |
| Pond / rink | fishing pond radius 10.5 at (56, 48); skating rink radius 5 at (-18, 50) | `POND`, rink block in `buildStatic` |
| Creek and bridge | 9-point creek from (4, 72) to the pond; one bridge at (34, 33), 8 m long, arched 0.62 high | `CREEK_PTS`, `BRIDGE` |
| Sled Hill | radius 28, 17.5 high, centred (126, -14): outside the walkable area | `HILL`, `inBounds` |
| House lots | 9: seven on the north crescent 26.6 to 28.7 m apart, two "south cottages" 110 m away | `HOUSES` |
| The child's home | lot 0 at (0, -51.5), front path ends at (0, -34.5) | `HOME`, `PLACES.home` |
| Game entrances | Snowball (-48, 36), Snowman (-76, 6), Sled (88, -14), Fishing (44, 41), Cocoa (33, 4), Skating (-18, 40), Studio (-50, -3), Delivery (84, 12), Bakery (82, 34) | `PLACES` |
| Roads | 6 spline roads, 6.4 m wide, 553 m in all | `ROAD_CURVES`, `buildCurvedRoadMesh` (half width 3.2) |
| Footpaths | 22 straight pieces, 2.5 to 3.6 m wide (one of 5.2 m to Sled Hill), 269 m in all | `PATHS` |
| Ramps | 7, all the same size (4.4 long, 3.2 wide, 1.05 high), all on or beside roads | `RAMPS`, `rampOnCurve` |
| Lamps | 17 | `LAMPS` |
| Trees | 50 inside the village, 44 listed perimeter pines, about 65 more placed by seeded random round the edge | tree lists in `buildStatic` |
| Buildings | 9 houses, Lodge, 5 game cabins, cocoa stand, gazebo, 2 snow forts | `buildStatic` |
| Secrets | 3 golden snowflakes, fixed at (-90, -24), (86, 44), (-38, 60), 1 coin each | `Town.addSecret` calls |
| Santa | 12 fixed drop spots; at most 2 presents exist at once; a present waits 90 s | `SANTA_DROP_SPOTS`, `spawnParachuteGift`, `updateSantaAndGifts` |
| Map pins | 11 pins on a 240 x 170 picture | `MAPV`, `MAP_AT` |
| Drawing distance | chunks hidden beyond 115 m; houses swap to a simple model at 40 m (56 m with effects on); fog ends at 265 m | `CULL_FAR`, `cull`, `FOG_FAR` |
| Walk speed | 5 m per second | `WALK` |
| Ride speeds | skates x1.45, skis x1.9, snowboard x2.5, snowmobile x3.3, reindeer x4.3 | `core/rides.js` |

### How long things take today

Shortest step-free route on a 1 m grid built from the buildings and the creek (trees and small props left out, so real walks are a second or two longer).

| Route | Metres | Boots | Skates | Skis | Board | Snowmobile | Reindeer |
|---|---:|---:|---:|---:|---:|---:|---:|
| Home porch (lot 0) to the tree | 43 | 9 s | 6 s | 5 s | 3 s | 3 s | 2 s |
| Farthest other house (lot 3) to the tree | 89 | 18 s | 12 s | 9 s | 7 s | 5 s | 4 s |
| Tree to Lodge | 22 | 4 s | 3 s | 2 s | 2 s | 1 s | 1 s |
| Tree to Hot Cocoa | 22 | 4 s | 3 s | 2 s | 2 s | 1 s | 1 s |
| Tree to Skating | 37 | 7 s | 5 s | 4 s | 3 s | 2 s | 2 s |
| Tree to Ice Fishing | 48 | 10 s | 7 s | 5 s | 4 s | 3 s | 2 s |
| Tree to Beat Studio | 49 | 10 s | 7 s | 5 s | 4 s | 3 s | 2 s |
| Tree to Snowball | 57 | 11 s | 8 s | 6 s | 5 s | 3 s | 3 s |
| Tree to Snowman | 73 | 15 s | 10 s | 8 s | 6 s | 4 s | 3 s |
| Tree to Delivery Rally | 76 | 15 s | 10 s | 8 s | 6 s | 5 s | 4 s |
| Tree to Cookie Bakery | 83 | 17 s | 11 s | 9 s | 7 s | 5 s | 4 s |
| Tree to Sled Hill | 84 | 17 s | 12 s | 9 s | 7 s | 5 s | 4 s |
| Longest door-to-door walk (lot 3 to lot 8) | 189 | 38 s | 26 s | 20 s | 15 s | 11 s | 9 s |

### How far a ramp throws each ride today

From the ramp code in `update` (take-off speed 11.4 + up to 3.6 by ride speed, gravity 21, or 18.5 on the reindeer). Boots do not trigger a ramp.

| Ride | Ground speed | Ramp jump length | Height | Time in the air |
|---|---:|---:|---:|---:|
| Skates | 7.3 m/s | 8.7 m | 3.8 m | 1.2 s |
| Skis | 9.5 m/s | 11.8 m | 4.0 m | 1.2 s |
| Snowboard | 12.5 m/s | 16.1 m | 4.4 m | 1.3 s |
| Snowmobile | 16.5 m/s | 22.3 m | 4.8 m | 1.4 s |
| Reindeer | 21.5 m/s | 34.9 m | 6.1 m | 1.6 s |

## What is wrong with it

### For ten houses
1. There are nine lots, not ten, and they are two kinds: seven on the crescent and two "south cottages" 110 m away that face the other way. A child given lot 7 or 8 would live alone at the bottom of the map.
2. Lot 0 is special in code and in place. It is the only one with a porch you can stand on, a front-door scene, Frosty and a Map pin, and it sits dead centre: 43 m from the tree, while lot 3 is 89 m away. Whoever gets lot 0 wins.
3. The end lots (3 and 6) have a neighbour on one side only.
4. The crescent is one-sided and 158 m long. Ten uniform lots fit only at a 17.5 m pitch with 15 m of frontage (file 12, MP-60), so yards nearly touch and there is no room for the bigger yard of the house ladder (D49).
5. Seven of the nine houses stand more than 60 m from the tree in a straight line (56 to 94 m). On the low tier, which draws 60 m, almost no house can be seen from the square, so the square does not show off the street.

### For multiplayer
6. The square is small (34 x 32 m) and holds the tree, the fire pit, five benches and the cocoa stand's apron. Eleven avatars with rides and pets crowd it.
7. Everything meets at three T-junctions on 6.4 m roads; door paths are 2.5 m wide. Two snowmobiles and a wheelchair do not pass on a door path.
8. Two ramps sit in front of homes: Ramp 2 is 14 m from lot 4's porch and Ramp 1 is 21 m from lot 1's. With ten riders that is a stunt lane through front gardens.
9. Santa uses 12 fixed drop spots but only 2 presents exist at a time, so the nearest real present can be the far side of town. D70 needs three, spread.
10. There is no place for the opt-in Snowball Meadow (D45) that is clearly apart from walking routes; the snowball field sits between two roads.

### For flying
11. The map is too small for a mount that flies at 21.5 m per second: edge to edge is 224 m, about 10 seconds. A child would hit the edge constantly.
12. A reindeer ramp jump is already 35 m long. From Ramp 7 (Big Air) it lands outside the walkable area on the hill foot and is snapped back; from Ramp 5 it comes down beside the lot 8 house.
13. Nothing stops height today, Santa's presents start falling from 17 m, and the hill is 17.5 m high: a ceiling has to be designed together with Santa's path.
14. From above the town has no shape: six similar roads, nine similar cabins, a round pond in one corner. Nothing reads as a picture or tells a flyer where they are.

### For secrets and travel goals
15. Three secrets, always in the same three far corners, and nothing hidden in the middle, by the water or near homes.
16. Seven identical ramps give no reason to try each ride: there is no small one for skates and no big one for the snowmobile, and no landing area kept clear.
17. The roads are two short loops. There is no long loop to lap, no trail, no lake to cross.

### For a six-year-old who cannot read yet
18. The only landmark seen from far away is the tree. Game doors look alike (seven matching arches and a signpost that must be read) and five of them sit at the end of thin side paths.
19. West Scenic Loop and East Valley Curve mirror each other, so "which side am I on?" has no quick answer.
20. From the front door the child faces a fence and open snow; the square is 43 m away down one road and nothing on the way says "this way".
21. The two south cottages look like homes but are scenery, which is confusing once classmates really live in houses.

### For the weakest Chromebooks
22. Measured today (file 01): 179 draw calls and 224,000 triangles at spawn, 188 to 212 draw calls looking in from the corners, 230 and 250,000 with ten classmates. The low-tier target is 75 and 100,000. The layout itself is not the cause (the art and the many small draws are), but a bigger map must be planned around the 60 m draw distance from the start, which is what the options do.

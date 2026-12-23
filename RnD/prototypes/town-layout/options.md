# Three layouts for the new town

Maps: `option-A.png`, `option-B.png`, `option-C.png` (6 pixels = 1 m, north up, same legend as `today.png`). Every number here was worked out by `tools/make_maps.py` from the layout data in `tools/layouts.py`, and is also in `numbers.json` (lot coordinates, doors, ramps, secrets, Santa zones) for whoever builds it. Walking times are the shortest step-free route on a 1 m grid, the same cell size the game uses.

The three options differ in how the homes relate to the middle:

| | Idea | Homes | Shape |
|---|---|---|---|
| **A Star Wreath** | the homes ring the tree | one ring, five pairs | round hub with five spokes |
| **B Lantern Street** | the homes line one street through the tree | two blocks either side of the plaza | one long street beside a long lake |
| **C Sleeping Snowman** | the homes have their own round close, apart from the square | one closed circle | three round rooms in a row |

A fourth idea, homes scattered in pairs next to the games, was dropped: it is the cheapest to draw but there is no street left for the class to share.

---

## Rules that hold in all three options

### Size
All three are a little over twice today's area (2.15 to 2.33 times; today is 224 x 156 m). That is 1.4 to 1.8 times as far across. Each can be scaled about 15 % up or down without changing the idea; the map sizes here are the ones the times and costs were worked out for.

### The house lot
- One `Lot` record for every lot (M-03). All ten are the same kind of thing: house, porch, front yard, back yard, gate, mailbox, gate lamp. No lot has code of its own. Lot numbers in data are 0 to 9; children see house numbers 1 to 10 on the gate.
- House footprint 10 x 6 m, the same for every step of the house ladder (D49), so collision never changes.
- Front yard 215 to 270 m2 (today's lot 0 has about 200 m2 and five decoration spots), which leaves room for eight spots at the "Big Porch and Yard" step. Back yard 175 to 200 m2, kept for later.
- The porch faces the street and nothing taller than the 1 m fence stands between gate and porch, so every porch and its jingle plate ("♪ ...'s jingle", M-11) can be seen from the road. The jingle still plays only while standing on that porch (D52).
- Porch floor 0.3 m up, as today, with a ramp beside the step (1 in 12, 3.6 m long) so a wheelchair rolls up (W-24).
- **An empty lot** is never dark or bare: the same fence, gate lamp lit, a mailbox with the flag down, a rope outline of a house, a family of three small snowmen "saving the place", and a wooden sign with a picture of a house and a plus sign. One instanced mesh for all empty lots (file 12, MP-62).
- **Playing alone** (no class yet): the child is on lot 4 and the other nine are friendly townsfolk houses (M-03).
- **Reading as "our class's street"**: the street has an arch at each way in with the street's name drawn from class data, one lamp design and one door-colour family per street (from the street's name key, MP-61), ten matching mailboxes with name plates, and a class snowman on the green who wears the class scarf.

### Roads, paths and access
- Roads 7 to 8 m wide (today 6.4), ride trails 5 m, footpaths 3.6 m (today 2.5 to 3.6). A snowmobile and a wheelchair pass each other on any of them.
- The whole map is flat, as today. Bridges are flat decks 5 m wide with rails (today's bridge arches 0.62 m). The only steps are porches and the Lodge porch, each with a ramp.
- Turning room of 1.5 m is kept at every door, gate, bench, secret and present zone (W-24).
- The script checked that every door, porch, ramp and secret can be reached on the walk grid without leaving the ground: no cell in any option is cut off. The same check should become the automated W-24 test.

### Ramps and stunts
The game's own ramp code gives these jump lengths: skates 8.7 m, skis 11.8 m, snowboard 16.1 m, snowmobile 22.3 m, reindeer 34.9 m (table in `00-today.md`).

- Eight ramps per option, none on a street with homes. Six are sized: four have a painted flag line on the landing strip at 8, 11, 15 and 21 m (one each for skates, skis, snowboard, snowmobile), one crosses the creek, one launches onto lake ice. The seventh is the reindeer's take-off ramp. The eighth is a pair of low rollers that suits the sit-ski and the wheelchair hop.
- Any ride may use any ramp. The flag is the goal: "land past the blue flag". So a child with skates is never shut out of a ramp, and a child with a snowmobile has a reason to come back to the small ones.
- **Landing fan**: ahead of every ramp, 27 m long and 35 degrees either side, there is no building, door, porch, yard, fence, meadow or map edge (dashed orange on the maps; the script checks it). 27 m is the snowmobile's jump plus 20 %.
- Two code rules go with this. A ramp fires only when the rider is within 35 degrees of its line (today it is 78 degrees, which lets a child launch sideways). On the reindeer a ramp starts a flight instead of a 35 m throw; until flying ships, the reindeer's ramp jump is capped at the snowmobile's.
- The map edge is a soft snow bank inside the hard limit, and the game already puts a rider who comes down inside an obstacle on the nearest free cell.
- On foot a ramp gives the small hop of W-23. Nothing about a ramp needs a ride the child may not own.

### Secrets and travel goals
- 25 or 26 named secret spots per option (numbered diamonds on the maps), every district has at least one, all on flat ground reachable on foot. Each is a thing a first grader can name: an owl in a hollow tree, a lost mitten, a wishing well.
- The three golden snowflakes of the day hide at three of these spots, chosen each day (W-27), with the sparkle sound inside 20 m.
- Finding a spot gives a sticker for the album (W-26). Sets give things, not coins (D72): animal friends (owl, fox, rabbits, bird feeder, paw prints) give a yard decoration; lost and found (mitten, button, sled, cocoa cups) gives a wearable; sound spots (music stones, bells, singing ice hole, humming lamp) give an emote; look-outs (telescope, lantern rock, weather vane, star stone) give a decoration.
- Travel goals for W-32: a ramp jump with each of the five rides; land past each flag; lap the long trail; cross every bridge; cross the lake on skates; visit every district in one visit; ring both bells.
- Goals that need the reindeer (fly round the tree, touch the cloud ceiling, see the town's shape from the sky) sit on their own album page, so nobody's book has holes they cannot fill.

### Santa's three presents (D70)
- Three fixed present zones per map, each a clearing with a red-and-white striped pole so children learn where presents land. One present parachutes into each zone on every fly-by. Each child may take any one; the other two then vanish for that child only.
- The zones were placed to make the worst walk as short as it can be with three points. On maps this size that is 26 to 30 seconds on foot from the very worst corner, 13 or 14 seconds on average, and 7 to 17 seconds from any home porch. Figures per option below.
- So the present should wait at least 120 seconds (today 90), which gives a first grader on foot four times the worst-case walk.
- Santa's sleigh flies at 30 m, above the flight ceiling, so a flying child never meets it.

### Flying (D69) and pets (D71)
The same rules for every option, because every child on a street must share them.

| Rule | Value |
|---|---|
| Ceiling | 20 m above the ground everywhere. Lift fades from 16 m, so the reindeer levels off instead of hitting a lid. A thin layer of sparkling cloud shows at 20 m when the child is above 14 m. |
| Why 20 m | Tallest things inside the map: big tree about 14 m, Lodge roof 11 m, game landmarks up to 12 m. The Sled Hill (17.5 m) is scenery beyond the edge. 20 m clears all of it, and from 20 m the low tier's 60 m of drawing still reaches the ground 55 m around the child. |
| Cruise height | 8 m by default: over every roof except the Lodge and the tree, low enough to read the town. |
| Buildings | Solid up to roof height plus 1.5 m. The reindeer rises on its own to clear them (a height value per walk-grid cell), so a child is never stuck against a wall or inside a model. |
| The big tree | A solid column 6 m wide up to the ceiling. Children fly round it, which is a travel goal. |
| Game doors and the Lodge door | A no-fly dome 8 m wide and 6 m high over each door: the reindeer lifts over it and cannot land in it. Doors, porch jingles, secrets and presents only react to a child on the ground, so nobody drops into a game from the sky. |
| Yards and porches | No landing inside any lot's fence. Flying over the houses is allowed: it is the best view of the decorations. |
| Snowball Meadow | No throwing and no hits while mounted; the reindeer cannot land inside the rope. |
| Landing | Only on free ground with 2 m clear all round (roads, paths, open snow, plaza, lake ice). A ring on the ground under the reindeer shows where it will set down and slides to the nearest good spot; if none is within 12 m the Land button is greyed. |
| Take-off | From any place the child could land, or instantly from a Sky Ramp. |
| Map edge | 12 m inside the edge (blue dots on the maps) the reindeer is turned gently along the edge; it never stops dead or bounces. A curtain of northern lights at night, or a snow-cloud wall by day, stands on the line so the limit is seen before it is felt. |
| Indoors | No flying. Walking into the Lodge or a game dismounts. |
| Other children | They see the flyer with name tag, and a round shadow on the ground under it so height can be judged. |
| Pets | The pet sits behind the child or on a shoulder; cardinal and owl fly alongside (D71). On landing it hops down and follows. |
| Wheelchair users | The sleigh seat behind the reindeer (W-23) follows the same rules. |

### How it stays inside the Chromebook budget
The budgets are the F plan's: on the low tier a town view with ten classmates may use 75 draw calls and 100,000 triangles; on the medium tier (the Chromebook default) 130 and 185,000. The low tier draws real models to 60 m and swaps to simple ones at 30 m; medium draws to 85 m and swaps at 45 m (file 01, "Adaptive quality").

The main finding: **because real models stop at 60 m, a view on a map twice the size costs about the same as a view today.** What grows is the total held in memory and the download, and those are handled by loading in stages.

Technique, the same for all options:
1. **Districts.** The static town is baked per district (F-28) into merged chunks of about 48 m, one material (F-21), so a chunk is one draw call. A district beyond the draw distance is simply not drawn.
2. **Instancing** for everything repeated: trees (three shapes, two or three detail levels), lamps, fence runs, mailboxes, benches, empty-lot plots, flag lines (F-22). Five hundred trees cost four to six draw calls.
3. **Lot houses from data** at three levels (M-07): full within 22 m (at most 2 on low, 3 on medium), street level to 60 m (all houses share two meshes), far beyond that. The far level should be the twelve glowing dots of M-07 **plus a 60-triangle block in the owner's wall and roof colours**: dots alone do not show a house by day.
4. **The skyline set**: always drawn, at any distance, about 6,000 triangles and at most 9 draw calls in all. It holds the ground with roads and ice painted on it, the mountain strip, the rim forest as flat tree cards, one merged silhouette piece per district (its giant game landmark at 150 to 300 triangles, building blocks, tree clumps), the big tree's far model with its star, the house blocks, and lamps as glow dots at night.
5. **No popping.** Real chunks fade in between 50 and 60 m with a dotted pattern in the shared shader (no sorting, no new shader program) while the matching skyline piece fades out. Snow haze starts at 35 m and reaches the sky colour at 70 m on the low tier, and the skyline set is painted paler, so far things look like the next layer of a storybook picture.
6. **Staged loading.** Stage 1 (the child can walk within about two seconds of the fade-in): ground, skyline set, the child's own lot and the lots beside it, the walk grid. Stage 2: the rest of the home district and the plaza. Stage 3: the other districts, nearest first, built a slice at a time (at most 4 ms a frame). A child who outruns stage 3 on a fast ride sees the skyline piece until the real one fades in.
7. **Walk grid.** F-10 already builds today's 39,176-cell grid in about 3 ms. The options need 84,000 to 91,000 cells at the same 1 m cell: about 2.2 times the cells and several times the tree obstacles, so an estimated 8 to 12 ms for a full build and 3 to 5 ms for `rebuildGridArea` (it refloods the whole map). Memory for the grids and path arrays goes from about 0.7 MB to about 1.6 MB. Two changes are needed: the grid's origin and size must come from the layout data instead of constants, and the flood fill should start at the plaza instead of `PLACES.home`. Long `goTo` walks (Map button, guide arrow) should follow road waypoints and use the grid search only for the first and last 60 m, so a cross-map path never searches 90,000 cells.

The cost figures below come from a count, not a measurement: for about 1,100 to 1,200 standing points per map and 12 directions each, the script counts what falls inside the camera's view and draw distance and prices it with the art plan's triangle allowances (tree 600 / 200 on low, building 2,500 / 800, small prop 400 / 150, own child with ride and pet 14,000, ten other avatars with rides and pets 15,000 triangles and 20 draws on low). They are for comparing options and for spotting a layout that cannot fit. Real numbers come from the grey-box lap on the three Chromebooks (see `recommendation.md`). The same count applied to today's layout gives 69 draws and 58,500 triangles on low, so the model says the new art budgets, not the map size, decide the cost.

---

## Option A: Star Wreath

**The idea.** The ten homes stand in a ring round the big tree, in five pairs, so the plaza is everyone's front garden. Five lamp-lit roads run out between the pairs like the points of a star to five play districts, and a loop trail joins the districts.

**Size.** 320 x 256 m, corners rounded at 70 m: 77,714 m2, 2.24 times today. 1.4 times as wide and 1.6 times as tall.

### The ten lots
| Lot | House centre x, z | Faces (ry) | Porch to the tree |
|---|---|---|---|
| 0 | 17.4, -47.9 | -0.35 | 42 m, 8 s |
| 1 | 40.2, -31.4 | -0.91 | 40 m, 8 s |
| 2 | 51.0, 1.8 | -1.61 | 39 m, 8 s |
| 3 | 42.3, 28.5 | -2.16 | 41 m, 8 s |
| 4 | 14.1, 49.0 | -2.86 | 42 m, 8 s |
| 5 | -14.1, 49.0 | 2.86 | 42 m, 8 s |
| 6 | -42.3, 28.5 | 2.16 | 41 m, 8 s |
| 7 | -51.0, 1.8 | 1.61 | 40 m, 8 s |
| 8 | -40.2, -31.4 | 0.91 | 40 m, 8 s |
| 9 | -17.4, -47.9 | 0.35 | 42 m, 8 s |

- Why a ring: it is the only shape where all ten lots are truly equal. Every porch is 39 to 42 m from the tree (8 seconds on foot) and looks straight at it. There is no end lot, no middle lot and no far lot.
- Each lot has a neighbour on both sides: its pair-mate 28 m away across a 3.6 m lane, and the next pair 35 m away across a spoke road. From any porch four other houses are within 60 m, so even the low tier draws them as real houses; the five across the plaza (80 to 102 m) show as coloured blocks with lights.
- Frontage 15.8 m at the gate widening to 21 m at the house; front yard about 217 m2; back yard about 175 m2.
- Lot 0 is one of ten identical wedges. The numbering simply starts north and runs clockwise.
- Our class's street: the ring road is the street ("Wreath Circle" on the map; the real name comes from class data). Its ten gate lamps and ten mailboxes face the green, and the five spoke mouths carry the street-name arches. The class snowman, the Sleigh Stop for visitors, the fire ring and the bandstand stand on the green inside the ring.

### The centre
A paved plaza 32 m across with the tree in the middle, inside a snow green 52 m across. Every trip from home to anywhere starts across it, so children meet there without being sent. The Neighborhood Tree (D48) is seen from every porch. On the paving, five picture stones at the spoke mouths show where each road leads (see "Finding the way").

### Where things are
| District (bearing from the tree) | What is there |
|---|---|
| North: Lodge Rise | the Lodge with the shops at the end of the north road; Beat Studio beside it; a plot kept for the Weather Station (W-35) |
| North-east: Sled Hill | Sled Hill door with the lift tower; Delivery Rally garage; Big Air |
| South-east: Mitten Lake | a mitten-shaped frozen lake; Ice Fishing on the palm, Skating at the thumb; Lake Launch |
| South-west: Snow Park | Snowball arena, Snowman workshop, and the roped opt-in Snowball Meadow 35 m off the road, where nobody walks through it by accident |
| North-west: Treat Street | Hot Cocoa and the Cookie Bakery; a plot kept for the Snow Post Office (W-36) |
| Pine Belt (between ring and districts) | five nooks at the end of the lanes: lookout, snow maze, wishing well, playground, bird-feeder grove; the three present clearings |

| Route | Metres | Boots | Skates | Skis | Board | Snowmobile | Reindeer |
|---|---:|---:|---:|---:|---:|---:|---:|
| Home porch to the tree: nearest lot (2) | 39 | 8 s | 5 s | 4 s | 3 s | 2 s | 2 s |
| Home porch to the tree: farthest lot (0) | 42 | 8 s | 6 s | 4 s | 3 s | 3 s | 2 s |
| Tree to Lodge (shops) | 90 | 18 s | 12 s | 9 s | 7 s | 5 s | 4 s |
| Tree to Beat Studio | 95 | 19 s | 13 s | 10 s | 8 s | 6 s | 4 s |
| Tree to Sled Hill | 137 | 27 s | 19 s | 14 s | 11 s | 8 s | 6 s |
| Tree to Delivery Rally | 110 | 22 s | 15 s | 12 s | 9 s | 7 s | 5 s |
| Tree to Ice Fishing | 120 | 24 s | 17 s | 13 s | 10 s | 7 s | 6 s |
| Tree to Skating | 106 | 21 s | 15 s | 11 s | 8 s | 6 s | 5 s |
| Tree to Snowball | 109 | 22 s | 15 s | 11 s | 9 s | 7 s | 5 s |
| Tree to Snowman | 108 | 22 s | 15 s | 11 s | 9 s | 7 s | 5 s |
| Tree to Hot Cocoa | 108 | 22 s | 15 s | 11 s | 9 s | 7 s | 5 s |
| Tree to Cookie Bakery | 123 | 25 s | 17 s | 13 s | 10 s | 7 s | 6 s |
| Tree to Snowball Meadow | 122 | 24 s | 17 s | 13 s | 10 s | 7 s | 6 s |
| Longest walk: Sled Hill to Snowball Meadow | 275 | 55 s | 38 s | 29 s | 22 s | 17 s | 13 s |

A creek runs from the west edge round the south side into the lake, crossed by five flat bridges. The Loop Trail is 616 m round: 2 minutes on foot, 29 seconds on the reindeer. A lap of the ring road past all ten houses is 188 m: 38 seconds on foot.

### Ramps
| Ramp | Where (x, z) | Points | Sized for | Flag to land past |
|---|---|---|---|---|
| R1 Bunny Bump | -99.5, -10 | south | skates | 8 m |
| R2 Ski Kicker | 99.5, -10 | south | skis | 11 m |
| R3 Board Table | 95, 38 | south-west | snowboard | 15 m |
| R4 Big Air | 124, -8 | south | snowmobile | 21 m |
| R5 Creek Leap | -128, 14 | south | any ride | 6 m |
| R6 Lake Launch | 46, 112 | east | any ride | 12 m |
| R7 Sky Ramp | -60, -84 | west | reindeer take-off | none: it starts a flight |
| R8 Twin Rollers | 58, -85 | east | any ride | 5 m |

### Secrets
| District | Secrets (numbers as on the map) |
|---|---|
| Plaza | 1 Star stone under the big tree; 4 Sleigh Stop bell |
| Homes ring | 2 Humming lamp on Wreath Circle; 3 The class snowman's lost button |
| Pine belt | 5 Lookout telescope; 6 Middle of the snow maze; 7 Wishing well coin; 8 Buried sled at the playground; 9 Bird feeder to fill |
| North | 10 Owl in the hollow pine; 11 Weather vane behind the Lodge; 12 Music stones |
| North-east | 13 Fox den at the hill foot; 14 Old sled in the drift; 15 Paw prints by the garage |
| South-east | 16 Frozen waterfall; 17 Singing ice hole; 18 Lantern rock |
| South-west | 19 Snowman family; 20 Snow-angel field; 21 Lost mitten by the bridge |
| North-west | 22 End of the cookie-crumb trail; 23 Tower of cocoa cups; 24 Tiny door in the big pine |
| West woods | 25 Rabbit village |

### Santa
Zones in three Pine Belt clearings (north-north-west, east, south-west), 76 m from the tree. Worst walk to the nearest zone from anywhere: 148 m, 30 seconds on foot. Average 14 seconds. From the home porches: 7 to 16 seconds.

### Flying
- Edge: the rounded outline has no corners to get caught in; the turn-back line is 12 m inside it.
- From above: by day a wreath of ten roofs round the tree, a dark ring of pines, and five straight white roads; by night the ring of gate lamps and the five lamp lines make a star inside a circle, with ten houses' lights as the wreath. The mitten-shaped lake and the creek's ribbon say "south", the Lodge's wide roof says "north", the hill says "east".
- Roofs and lamp banners take each game's own colour (the `ACCENT` table in `town.js`), so districts differ from above and from the ground.
- Special spot: the tree column in the exact middle makes "fly round the tree" the natural first flight.

### Finding the way without reading
- Stand at the tree and turn: five roads, each with a giant landmark at its end (A-34) and a picture stone at its start. Lamps on each road wear that district's colour and its symbol.
- Anywhere in town, the tree's star is "the way home".
- The risk with a five-way shape is that every road looks the same; the fix is that no two districts share a ground feature: rise, hill, lake, park, shops.

### What a child sees
- **At home**: the tree straight ahead across the green, the pair-mate's house beside them, the next pair across the road, lights of the houses opposite.
- **At the plaza**: ten front doors all round, five roads between the pairs, a landmark at the end of each.
- **At the far edge** (for example behind the lake): the rim forest and mountains behind, the district's landmark close by, and the tree's star over the Pine Belt. On the low tier the homes ring is a row of coloured blocks with lights in the haze.

### Chromebook cost
| | Today | Option A |
|---|---|---|
| Lot houses / other buildings | 9 / 9 | 10 / 11 |
| Trees inside the map / rim forest | 50 / about 109 | 382 / 288 |
| Lamps | 17 | 46 |
| Small props | about 49 | about 90 |
| Roads / paths and trails | 553 m / 269 m | 654 m / 1,159 m |
| Walk grid cells | 39,176 | 88,976 |

| View | Low tier: draws / triangles | Medium tier: draws / triangles |
|---|---|---|
| Standing at a home gate, worst direction | 55 / 55,600 | 64 / 91,800 |
| Standing by the tree, worst direction | 56 / 51,700 | 65 / 98,300 |
| Most triangles found anywhere (at (16, -62)) | 61 / 61,300 | 66 / 105,800 |
| Most draw calls found anywhere (at (-32, -126)) | 65 / 47,300 | 78 / 89,800 |
| Budget (F plan, town + 10 classmates) | 75 / 100,000 | 130 / 185,000 |

- The heaviest view is from the Pine Belt looking along the ring (24 trees and 4 houses). The plaza itself is light because only two or three of the ten houses fit in one view.
- At 60 m and beyond on the low tier: from the tree, all ten house fronts are inside 50 m, so they are real. From a porch, the houses opposite are blocks with lights; the districts are skyline pieces behind the Pine Belt. The belt is what hides the swap.
- Stage 1 load is the ring and plaza: the heaviest single district (ten lots and the tree), so the first stage is the largest of the three options.
- Room to grow (D15, M-40): five more lots fit in the Pine Belt nooks at 15, ten more at 20, as a second ring facing inward.

---

## Option B: Lantern Street

**The idea.** One long lamp-lit street runs from the Lodge at the west end to Sled Hill at the east end, with the plaza and tree in the middle and five homes in a block on each side of it. A long frozen lake lies in front, with a loop path round it and the lake games on the far shore.

**Size.** 390 x 196 m, corners rounded at 44 m: 74,778 m2, 2.15 times today. 1.7 times as wide, 1.3 times as tall.

### The ten lots
| Lot | House centre x, z | Faces (ry) | Porch to the tree |
|---|---|---|---|
| 0 | -99.8, -50.5 | 0.07 | 98 m, 20 s |
| 1 | -74.7, -52.0 | 0.02 | 74 m, 15 s |
| 2 | -49.0, -51.2 | -0.06 | 48 m, 10 s |
| 3 | 61.7, -51.8 | 0.03 | 61 m, 12 s |
| 4 | 87.7, -51.4 | -0.07 | 86 m, 17 s |
| 5 | 97.2, -10.6 | 3.07 | 96 m, 19 s |
| 6 | 74.0, -12.0 | 3.13 | 72 m, 14 s |
| 7 | 51.1, -11.3 | -3.09 | 49 m, 10 s |
| 8 | -63.0, -11.8 | 3.11 | 60 m, 12 s |
| 9 | -85.0, -11.5 | -3.08 | 83 m, 17 s |

- Two blocks, west and east of the plaza; three lots on one side of the street and two on the other, staggered, so every porch looks between two houses opposite. Lots are 22 m wide and 25.8 m deep: front yard about 238 m2, back yard about 198 m2. Neighbours are 24 m apart along the street and about 40 m porch to porch across it.
- This is the option that most looks like a street: houses on both sides, lamps on both kerbs, strings of lights across the road.
- It is not equal. Porch to tree is 48 m for the lots beside the plaza (2 and 7) and 96 to 98 m for the far end lots (0 and 5): 10 seconds against 20. The trade is that end lots are nearest the Lodge, or the bakery and the hill.
- Every lot has houses across the street, but only four lots (1, 3, 6, 8) have a house on both sides, and that counts the two townsfolk cottages by the plaza (the mail carrier's, which later becomes the Snow Post Office, and the guide's). Lots 2 and 7 have the plaza on one side. The four end lots (0, 4, 5, 9) have a lane and a game building on one side.
- Lot 0 is the west end of the north side; no lot is special in code. The lots by the plaza (2, 3, 7, 8) are the favoured ones.
- Our class's street: the street itself, with its name on an arch at each end of the two home blocks.

### The centre
A round plaza 48 m across that the street runs through, the tree in the middle of the road like a roundabout, a pier running south onto the lake, a lane running north to the Sky Ramp and the look-out. Every trip along the street passes it; trips round the lake do not.

### Where things are
| District | What is there |
|---|---|
| Lodge End (west) | the Lodge closes the view down the street; Beat Studio and Snowman workshop face each other; playground; Snowball Meadow south of the workshop, away from the street |
| Homes and plaza (middle) | the two home blocks, plaza, Sleigh Stop, fire ring, bandstand, pier |
| Hill End (east) | Hot Cocoa and Cookie Bakery face each other; Delivery Rally garage; Sled Hill closes the view |
| Long Lake and South Shore | 228 x 62 m of ice with Lantern Island; Skating straight across from the pier; Ice Fishing in the east cove; Snowball arena in the south-west |
| Back Woods (north) | a ride trail behind the homes with three sized ramps; look-out; a plot for the Weather Station |

| Route | Metres | Boots | Skates | Skis | Board | Snowmobile | Reindeer |
|---|---:|---:|---:|---:|---:|---:|---:|
| Home porch to the tree: nearest lot (2) | 48 | 10 s | 7 s | 5 s | 4 s | 3 s | 2 s |
| Home porch to the tree: farthest lot (0) | 98 | 20 s | 14 s | 10 s | 8 s | 6 s | 5 s |
| Tree to Lodge (shops) | 161 | 32 s | 22 s | 17 s | 13 s | 10 s | 7 s |
| Tree to Beat Studio | 132 | 26 s | 18 s | 14 s | 11 s | 8 s | 6 s |
| Tree to Snowman | 134 | 27 s | 18 s | 14 s | 11 s | 8 s | 6 s |
| Tree to Hot Cocoa | 131 | 26 s | 18 s | 14 s | 10 s | 8 s | 6 s |
| Tree to Cookie Bakery | 136 | 27 s | 19 s | 14 s | 11 s | 8 s | 6 s |
| Tree to Delivery Rally | 162 | 32 s | 22 s | 17 s | 13 s | 10 s | 8 s |
| Tree to Sled Hill | 168 | 34 s | 23 s | 18 s | 13 s | 10 s | 8 s |
| Tree to Skating | 102 | 20 s | 14 s | 11 s | 8 s | 6 s | 5 s |
| Tree to Ice Fishing | 134 | 27 s | 18 s | 14 s | 11 s | 8 s | 6 s |
| Tree to Snowball | 150 | 30 s | 21 s | 16 s | 12 s | 9 s | 7 s |
| Tree to Snowball Meadow | 173 | 35 s | 24 s | 18 s | 14 s | 10 s | 8 s |
| Longest walk: Sled Hill to Snowball Meadow | 357 | 71 s | 49 s | 38 s | 29 s | 22 s | 17 s |

The Lake Loop is 578 m round (just under 2 minutes on foot); crossing the ice from the pier to Skating is 58 m.

### Ramps
| Ramp | Where (x, z) | Points | Sized for | Flag to land past |
|---|---|---|---|---|
| R1 Bunny Bump | -141, -75.5 | east | skates | 8 m |
| R2 Ski Kicker | 14, -78.5 | east | skis | 11 m |
| R3 Board Table | 100, -79 | east | snowboard | 15 m |
| R4 Big Air | 121, 40 | west | snowmobile | 21 m |
| R5 Creek Leap | -160, -12 | south | any ride | 6 m |
| R6 Jump Dock | -42, 80 | north | any ride | 12 m |
| R7 Sky Ramp | 0, -57 | north | reindeer take-off | none: it starts a flight |
| R8 Twin Rollers | -84, 42 | east | any ride | 5 m |

### Secrets
| District | Secrets (numbers as on the map) |
|---|---|
| Lodge end | 1 Owl in the hollow pine; 2 Music stones; 3 Snowman family |
| Back woods | 4 Buried sled at the playground; 5 Tiny door in the big pine; 6 Lookout telescope; 7 Bird feeder to fill; 8 Old sled in the drift |
| Homes | 9 Humming lamp on Lantern Street; 10 Letter box for the mail carrier; 11 The class snowman's lost button |
| Plaza | 12 Star stone under the big tree; 13 Sleigh Stop bell; 14 End of the Tree Pier |
| Lake | 15 Lantern Island light; 16 Singing ice hole; 17 Frozen waterfall; 18 Skaters' figure-eight |
| South shore | 19 Lost mitten on the south shore; 20 Snow-angel field; 21 Lantern rock |
| Hill end | 22 Fox den at the hill foot; 23 Paw prints by the garage; 24 End of the cookie-crumb trail; 25 Rabbit village |

### Santa
Zones on the lake-side promenade: west, by the pier, east. Worst walk: 129 m, 26 seconds. Average 13 seconds. From the porches: 7 to 17 seconds. The long thin shape suits three zones best of the three options.

### Flying
- Edge: the map is only 196 m north to south, so a flyer crossing that way meets the turn-back line after about 8 seconds. East to west gives 17 seconds. Flying here is mostly up and down the street and round the lake.
- From above: a double row of roofs along a ribbon of lamps, a long blue lake with one island, the Lodge at one end and the hill at the other. Clear, but a strip more than a picture.
- At night the lamps and house lights reflect in the ice (a flat mirrored copy of the glow dots, no extra drawing of the houses).

### Finding the way without reading
The simplest of the three: everything is "along the street" or "round the lake". Look one way and the Lodge ends the view; look the other and it is the hill. The lake is always on the same side.

### What a child sees
- **At home**: the street, the houses opposite, lamps both ways; from the south-side back yards, the lake.
- **At the plaza**: the tree in the roadway, the street running off both ways to its two landmarks, the pier and the whole lake to the south.
- **At the far edge** (south shore): the lake in front and, across it, all ten houses in a row with their lights. On the low tier they are blocks with lights at 90 to 140 m.

### Chromebook cost
| | Today | Option B |
|---|---|---|
| Lot houses / other buildings | 9 / 9 | 10 / 13 |
| Trees inside the map / rim forest | 50 / about 109 | 278 / 312 |
| Lamps | 17 | 39 |
| Small props | about 49 | about 89 |
| Roads / paths and trails | 553 m / 269 m | 425 m / 1,203 m |
| Walk grid cells | 39,176 | 83,616 |

| View | Low tier: draws / triangles | Medium tier: draws / triangles |
|---|---|---|
| Standing at a home gate, worst direction | 57 / 55,300 | 71 / 89,800 |
| Standing by the tree, worst direction | 58 / 50,400 | 69 / 92,000 |
| Most triangles found anywhere (at (-96, -46)) | 61 / 64,400 | 70 / 107,400 |
| Most draw calls found anywhere (at (-168, -62)) | 67 / 46,900 | 80 / 78,700 |
| Budget (F plan, town + 10 classmates) | 75 / 100,000 | 130 / 185,000 |

- The heaviest view is down the street from the end of a home block: all ten houses are in the picture, though only five or six are within 60 m.
- The lake is the cheapest ground there is: a third of the middle of the map is flat ice with almost nothing on it.
- At 60 m and beyond on the low tier: the far home block and both street ends are skyline pieces. Because the street is nearly straight, the swap happens in the middle of the view down the street, where it is easiest to notice; the gentle bends and the haze have to hide it.
- Stage 1 load is one home block and the plaza.
- Room to grow: the easiest. Lengthen either block by 24 m per extra pair of lots.

---

## Option C: Sleeping Snowman

**The idea.** Three round rooms in a row from west to east: the home circle (the head), the town square with four shops round the tree (the body), and the big lake with the wild play lands (the base). Two straight roads north and south of the square are the stick arms, the creek between head and body is the scarf, and a block of pines past the west edge is the top hat: from the reindeer the town is a snowman lying in the snow.

**Size.** 400 x 208 m, corners rounded at 50 m: 81,054 m2, 2.33 times today. 1.8 times as wide, 1.3 times as tall.

### The ten lots
| Lot | House centre x, z | Faces (ry) | Porch to the tree |
|---|---|---|---|
| 0 | -81.1, 19.1 | -1.99 | 81 m, 16 s |
| 1 | -98.4, 39.4 | -2.57 | 105 m, 21 s |
| 2 | -124.0, 47.0 | -3.14 | 128 m, 26 s |
| 3 | -149.6, 39.4 | 2.57 | 149 m, 30 s |
| 4 | -166.9, 19.1 | 1.99 | 157 m, 31 s |
| 5 | -166.9, -19.1 | 1.15 | 157 m, 31 s |
| 6 | -149.6, -39.4 | 0.58 | 150 m, 30 s |
| 7 | -124.0, -47.0 | 0.00 | 129 m, 26 s |
| 8 | -98.4, -39.4 | -0.58 | 106 m, 21 s |
| 9 | -81.1, -19.1 | -1.15 | 82 m, 16 s |

- The homes stand round their own small circle with a green in the middle, closed off by pines: a close that belongs to the class and to nobody else. Visitors arrive at the Sleigh Stop on the green and are at once surrounded by all ten houses. This is the strongest "our class's street" of the three.
- Each lot has a neighbour on both sides, 27 m door to door. Two pairs (0 and 9, 4 and 5) are neighbours across the gate road and the hat path. From any porch three or four houses are within 60 m and all ten within 94 m, so on the medium tier, which draws 85 m, nearly the whole circle is real houses.
- Frontage 15.8 m at the gate widening to 23 m at the house; front yard about 268 m2, the largest of the three; back yard about 196 m2.
- It is not equal in one way: the walk to the tree. Lots by the east gate are 81 m from the tree (16 seconds), lots on the west side 157 m (31 seconds). West-side lots are next to the hat woods and its secrets.
- Lot 0 is by the east gate; no lot is special in code.

### The centre
The town square: a plaza 52 m across with the tree in the middle and the Lodge, bakery, cocoa stand and studio at its four corners, 28 m from the tree. It is the busiest and most town-like centre of the three, and every route between homes, arms and lake crosses it. But it is a 16 to 31 second walk from home, where in option A it is 8.

### Where things are
| District | What is there |
|---|---|
| Home circle (west) | ten lots, green, Sleigh Stop, class snowman, path to the hat clearing |
| Scarf creek | one covered bridge with a red roof on the road to town; playground beside the creek |
| Town square (middle) | tree, Lodge (shops), Cookie Bakery, Hot Cocoa, Beat Studio, fire ring, bandstand; a plot for the Snow Post Office |
| North arm | Sled Hill door and lift tower, Delivery Rally garage; a plot for the Weather Station |
| South arm | Snowball arena, Snowman workshop, and the roped Snowball Meadow on a side path |
| Big lake (east) | 92 x 88 m of ice with Lantern Island; Ice Fishing on the north shore, Skating on the south; lake ring trail |
| Stunt Park and Whispering Woods (far east corners) | two ramps and a lane in the north-east; the Sky Ramp and three secrets in the south-east |

| Route | Metres | Boots | Skates | Skis | Board | Snowmobile | Reindeer |
|---|---:|---:|---:|---:|---:|---:|---:|
| Home porch to the tree: nearest lot (0) | 81 | 16 s | 11 s | 9 s | 6 s | 5 s | 4 s |
| Home porch to the tree: farthest lot (5) | 157 | 31 s | 22 s | 17 s | 13 s | 10 s | 7 s |
| Tree to Lodge (shops) | 28 | 6 s | 4 s | 3 s | 2 s | 2 s | 1 s |
| Tree to Cookie Bakery | 28 | 6 s | 4 s | 3 s | 2 s | 2 s | 1 s |
| Tree to Hot Cocoa | 28 | 6 s | 4 s | 3 s | 2 s | 2 s | 1 s |
| Tree to Beat Studio | 29 | 6 s | 4 s | 3 s | 2 s | 2 s | 1 s |
| Tree to Sled Hill | 83 | 17 s | 11 s | 9 s | 7 s | 5 s | 4 s |
| Tree to Delivery Rally | 74 | 15 s | 10 s | 8 s | 6 s | 4 s | 3 s |
| Tree to Snowball | 73 | 15 s | 10 s | 8 s | 6 s | 4 s | 3 s |
| Tree to Snowman | 76 | 15 s | 10 s | 8 s | 6 s | 5 s | 4 s |
| Tree to Ice Fishing | 125 | 25 s | 17 s | 13 s | 10 s | 8 s | 6 s |
| Tree to Skating | 127 | 25 s | 18 s | 13 s | 10 s | 8 s | 6 s |
| Tree to Snowball Meadow | 82 | 16 s | 11 s | 9 s | 7 s | 5 s | 4 s |
| Longest walk: lot 5 porch to Skating | 299 | 60 s | 41 s | 31 s | 24 s | 18 s | 14 s |

### Ramps
| Ramp | Where (x, z) | Points | Sized for | Flag to land past |
|---|---|---|---|---|
| R1 Bunny Bump | 36, -72.5 | east | skates | 8 m |
| R2 Ski Kicker | 44, 71.5 | east | skis | 11 m |
| R3 Board Table | 140, -80 | west | snowboard | 15 m |
| R4 Big Air | 160, -58 | north | snowmobile | 21 m |
| R5 Scarf Leap | -36, 57 | west | any ride | 6 m |
| R6 Lake Launch | 80, 40 | north-east | any ride | 12 m |
| R7 Sky Ramp | 152, 72 | west | reindeer take-off | none: it starts a flight |
| R8 Twin Rollers | 70, -70 | east | any ride | 5 m |

### Secrets
| District | Secrets (numbers as on the map) |
|---|---|
| Home circle | 1 The class snowman's lost button; 2 Humming lamp on Snowman Circle; 3 Sleigh Stop bell; 4 Tiny door in the big pine; 5 Rabbit village in the hat |
| Scarf creek | 6 Lost mitten on Scarf Bridge; 7 Frozen waterfall; 8 Buried sled at the playground |
| Town square | 9 Star stone under the big tree; 10 Music stones; 11 End of the cookie-crumb trail; 12 Tower of cocoa cups |
| North arm | 13 Fox den at the hill foot; 14 Lookout telescope; 15 Paw prints by the garage |
| South arm | 16 Snowman family; 17 Snow-angel field; 18 Bird feeder to fill |
| Lake | 19 Lantern Island light; 20 Singing ice hole; 21 End of the lake pier; 22 Skaters' figure-eight |
| Stunt park | 23 Old sled in the drift |
| Whispering woods | 24 Owl in the hollow pine; 25 Lantern rock; 26 Wishing well coin |

### Santa
Zones on the home green, on the plaza and on the ice by the lake pier: one per room. Worst walk: 150 m, 30 seconds (the far east corners and the ends of the arms). Average 14 seconds. From the porches: 7 to 11 seconds, the best of the three, because a present always lands in the home circle.

### Flying
- The best picture from the sky: three circles, two arms, scarf and hat. "See the Sleeping Snowman" is a ready-made flying goal, and "I live in the snowman's head" is something a first grader will say to a friend.
- Edge: 208 m north to south (about 9 seconds between turn-back lines), 400 m east to west (17 seconds).
- The Sky Ramp is in the far south-east, the longest trip from home, so the first flight is an outing.
- Faces and buttons are made of things that are there anyway: the Sleigh Stop's orange roof is the nose, two dark stone lamps on the green are the eyes, bandstand, tree and fire ring are the buttons.

### Finding the way without reading
Three rooms on one line: home, town, lake. The creek and its red-roofed bridge mark the first doorway, the lake pier the second. The arms are the only side turnings. The weakness: from home nothing of the town can be seen but the tree's star over the pines.

### What a child sees
- **At home**: all ten houses round the green, the Sleigh Stop, the gap to the east with the red bridge roof and the tree's star beyond.
- **At the plaza**: four shop fronts round the tree, four roads out, the lake glinting down the east one.
- **At the far edge** (east shore): the whole lake in front, the island, and the town's lights low on the far side. On the low tier the town is one skyline piece.

### Chromebook cost
| | Today | Option C |
|---|---|---|
| Lot houses / other buildings | 9 / 9 | 10 / 11 |
| Trees inside the map / rim forest | 50 / about 109 | 541 / 306 plus 66 in the hat |
| Lamps | 17 | 30 |
| Small props | about 49 | about 93 |
| Roads / paths and trails | 553 m / 269 m | 477 m / 834 m |
| Walk grid cells | 39,176 | 90,640 |

| View | Low tier: draws / triangles | Medium tier: draws / triangles |
|---|---|---|
| Standing at a home gate, worst direction | 53 / 54,200 | 64 / 94,600 |
| Standing by the tree, worst direction | 55 / 48,000 | 71 / 85,300 |
| Most triangles found anywhere (at (-120, 50)) | 56 / 65,000 | 68 / 112,900 |
| Most draw calls found anywhere (at (-88, -30)) | 66 / 60,000 | 81 / 93,300 |
| Budget (F plan, town + 10 classmates) | 75 / 100,000 | 130 / 185,000 |

- The two expensive things never share a view: the ten decorated houses are in one room, the tree, the shops and the crowd in another, 100 m apart with pines between.
- It has the most trees (the pine walls that make the rooms), and they are the heaviest thing in its worst views. Tree walls beyond 30 m should be flat cards.
- At 60 m and beyond on the low tier: each room is drawn only when the child is in it or at its door. The creek belt and the lake shore are where the swaps hide.
- Stage 1 load is the home circle alone: the smallest and cleanest first stage. The rest loads while the child walks the 60 m to the bridge.
- One bridge is the only way out of the home circle. It is 8 m wide, which is enough, but everything funnels through it.
- Room to grow: a second ring of lots outside the first, facing in.

---

## Side by side

| | Today | A Star Wreath | B Lantern Street | C Sleeping Snowman |
|---|---|---|---|---|
| Playable size | 224 x 156 m | 320 x 256 m | 390 x 196 m | 400 x 208 m |
| Area against today | 1 | 2.24 | 2.15 | 2.33 |
| House lots | 9 (one playable) | 10 equal | 10 | 10 |
| Porch to tree, nearest / farthest lot | 43 / 89 m | 39 / 42 m | 48 / 98 m | 81 / 157 m |
| Tree to a game door, average | 55 m (11 s) | 111 m (22 s) | 141 m (28 s) | 67 m (13 s) |
| Home porch to a game door, average over all lots and doors | 100 m (20 s) | 124 m (25 s) | 159 m (32 s) | 182 m (36 s) |
| The same, best lot / worst lot | 88 / 116 m | 121 / 127 m | 149 / 173 m | 139 / 215 m |
| Longest door-to-door walk | 189 m (38 s) | 275 m (55 s) | 357 m (71 s) | 299 m (60 s) |
| The same on the reindeer | 9 s | 13 s | 17 s | 14 s |
| Other houses within 60 m of a porch | 2 to 4 | 4 | 3 to 4 | 3 to 4 |
| A house on both sides | 5 of 9 | all ten | 4 of ten (all have houses opposite) | all ten |
| Ramps / secrets | 7 / 3 | 8 / 25 | 8 / 25 | 8 / 26 |
| Santa: worst walk to a present zone | not three zones | 30 s | 26 s | 30 s |
| Worst view, low tier (budget 75 / 100k) | measured 212 / 230k | 65 / 61k est. | 67 / 64k est. | 66 / 65k est. |
| Worst view, medium tier (budget 130 / 185k) | | 78 / 106k est. | 80 / 107k est. | 81 / 113k est. |
| Walk grid cells | 39,176 | 88,976 | 83,616 | 90,640 |
| Map screen: pixels per metre on a 432 px panel | 2.5 | 1.6 | 2.1 | 2.0 |
| Shape from the sky | none | star in a wreath | street and lake | snowman |

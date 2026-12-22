# Player character, wearables, rides, pets, creator/closet: audit and improvement plan

Audit agent 02 (IDs `CHAR-`). Look-only: nothing in the game was changed. Screenshots are in
`snow-day/shots/review/audit-02/` (names given per finding). Game at git HEAD 99478a9, headless Chrome 1366x768.

## Summary
- The kid is fully procedural (`js/core/kid.js`, 4,383 lines): 24 hair styles, 15 hats, 15 jackets, 14 backpacks, 12 suits, 11 face items, 16 emotes; 2.85 heads tall at grade 1, 4.12 at grade 5.
- **Owner item A1 confirmed, with a wider cause:** headband hats (earmuffs, cat ears, antlers) use one fixed arc for every hair style and the code then crushes hair in a slab around it, cutting a trench through puffs, buns, afro, high-top, spiky hair.
- Measured on all 360 hair x hat cells: band hats 19 fail + 14 marginal of 72; top hat, crowns, halo 12 fail + 19 marginal of 120 (they sink into tall hair); the 7 cap hats never fail (14 marginal of 168).
- **Owner item A2 confirmed:** clothes, packs and hats scale with grade, but rides and game props do not (snowboard is 1.4x a 1st grader's height; sled, bakery counter, fishing stool are one size) and long hair buries a grade 1 backpack.
- Two hair styles have holes with no hat at all (scalp shows through Undercut and Crew cut); the beanie hides the eyebrows; the Hair page previews hair under a hat.
- Animation is one hand-written pose function: no states, no blending, feet slide 52-68 % (walk cycle covers 1.6-2.4 units/s, the town moves the kid at 5.0), expressions are mouth-only.
- Closet: locked items cannot be tried on or bought there, "Surprise!" wipes a saved look in one tap, no undo, no saved outfits, 10 tabs in a row.
- Inclusivity: skin tones and hair textures are good; no head coverings, hearing aids, wheelchairs or mobility aids, body shapes.
- Cost per kid: 10-16 draw calls / 9.5k-16.2k triangles at full detail, 1 call / 0.8k-1.3k far; ten remotes add 48 calls today; a one-mesh GPU-skinned avatar would bring 11 kids to about 20-25 calls.
- Biggest wins: a data-driven fit system with an automatic contact-sheet test (CHAR-P1), grade scaling for rides and props (CHAR-10), an animation state machine (CHAR-P2), merged remote avatars (CHAR-P3).

## How it works today
| Thing | Where | Notes |
|---|---|---|
| Option lists, prices | `kid.js:19-163` (`LOOK`, `SUITS`, `GEAR_SHOP`) | `normLook` (167) cleans a look; `randomLook` (202) |
| Face drawing | `kid.js:231-770` | 256x192 box drawn at 3x (768x576 canvas) per full-detail kid, 2x for lod 1; redrawn on every blink (`kid.js:4028-4030`, `redrawFace` 3602) |
| Grade proportions | `kid.js:776-796` | table below |
| Head shape, hair shells | `kid.js:860-1057` (`headPt`, `HS` table, `shellGeo`) | hair = thick shell over the skull + lock/puff/bun parts from `hairParts` (1263-1468) |
| Hat rules | `kid.js:986-987` | `FULL_HATS` = beanie, beanie_muffs, bear, ushanka, wizard, santa, elf. `BAND_HATS` = earmuffs, cat, antlers. Everything else (tophat, crown, icecrown, aurora_crown, halo) has no rule |
| Hats, scarves, packs | `kid.js:1656-2085` (`ACC`) | parts are merged into the head / torso meshes, not separate objects |
| Hair pressed under hats | `kid.js:3385-3419` (`fitHairPos`) | moves hair vertices: caps squash to radius 1.045, bands squash a slab `|z+0.008|<0.052`, crowns flatten the very top |
| Kid class | `kid.js:2871-4200` | rig: hips, 2-bone skinned legs and arms, torso, head. `setGrade` 3604, `solve` 3716 (knee/elbow bend), `update` 3733 (all animation), `setRide` 4045 |
| Emotes | `kid.js:2800-2843`, played in `update` 3815-3943 | 16 actions, durations 0.55-3.2 s |
| Rides | `js/core/rides.js` (546 lines) | catalog 27-34, models 117-400 |
| Pets | `js/core/pets.js` (1,611 lines) | 12 species, 43 colour variants, follow the kid in town |
| Creator / closet | `js/core/ui.js:438-1800`, `main.js:412-487` | pages 441-477; new player = 7 tabs, closet = 10 tabs, lodge shop = 6 |
| Remote kids | `js/core/town.js:1652, 4650-4730` | nearest 3 within 30 units = lod 1 kid, next up to 10 = lod 2 kid, rest = "low" marker; no networking yet |

Grade profile (measured with `SD.Kid.gradeProfile`):

| Grade | Height (units) | Heads tall | Head scale | Leg scale | Torso scale | Arm scale | Hip y | Shoulder y | Head y |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 1.568 | 2.85 | 0.94 | 0.50 | 0.54 | 0.52 | 0.570 | 0.970 | 1.275 |
| 2 | 1.706 | 3.20 | 0.91 | 0.57 | 0.61 | 0.59 | 0.650 | 1.101 | 1.422 |
| 3 | 1.849 | 3.55 | 0.89 | 0.64 | 0.68 | 0.66 | 0.730 | 1.233 | 1.571 |
| 4 | 1.933 | 3.84 | 0.86 | 0.69 | 0.72 | 0.71 | 0.787 | 1.319 | 1.665 |
| 5 | 2.022 | 4.12 | 0.84 | 0.74 | 0.76 | 0.75 | 0.844 | 1.406 | 1.760 |

How each piece is attached and scaled:

| Piece | Attached to | Scales with grade? |
|---|---|---|
| Hair, hat, face item, ears, brows | head group (`kid.js:2927-2952`), scale `(headScale x roundness, headScale, headScale)` (3651) | yes, with the head only. Long hair does not know how short the torso is |
| Ponytail / half-up tail, pom-pom | own pivot groups under the head (spring motion) | with the head |
| Jacket, suit body, collar, straps | torso mesh, scale `(torsoWidth, torsoScale, torsoWidth)` (3644) | yes |
| Scarf | `scarfP` under the torso (3653), tails spring | yes |
| Backpack | `backP` (3659), uniform scale `0.84 x sqrt(torsoScale x torsoWidth)` = 0.57 at grade 1, 0.73 at grade 5 | yes |
| Mittens, boots | merged into the skinned arm / leg meshes | yes |
| Ride foot parts (skate blades, bindings) | knee bones, scale `(limbWidth, legScale, limbWidth)` (4062) | yes |
| Ride body (skis, board, snowmobile, reindeer), ski poles | `rideG` under the kid root (4059) | **no** (poles scale in y only) |
| Game props (sled, fishing stool, counter, rod) | each game's own scene | **no** |
| Pets | separate objects that follow | no (fine), but the owl's hover height is fixed |

### Complete inventory
Body: 2 types (`boy`, `girl`: lashes, cheek, jaw width and default hair/jacket only; the bodies are the same).
Grades 1-5. Skin: 8 tones (`0xfde3cf` to `0x663c22`). Chin: round, pointed (Soft V), square, wide (Full).
Hair colour: 10 (6 natural + grey, purple, blue, pink). Eye colour: 6. Eyes: 9 styles. Brows: 9. Mouths: 11. Noses: 6.

Hair styles (24), free: short, buzz, spiky, curly, long, ponytail, buns, braids, afro, bob, fluffy, wavy, puffs,
curls, fade (High-top), spacebuns, halfup, locs, sidepart, crew, undercut, shaggy, pomp (Quiff), cornrows.

| Slot | Items (id: price in coins; 0 = free starter) | Fit behaviour today |
|---|---|---|
| Hat (`look.hat`) | none 0, beanie 0, earmuffs 0, beanie_muffs 0, bear 25, cat 25, ushanka 30, antlers 35, santa 35, elf 35, tophat 40, crown 45, wizard 45, halo 50, icecrown 55, aurora_crown (achievement reward) | cap hats switch hair to a "low" variant and squash it; band hats squash a slab; ushanka hides ears; only `cat` looks at the hair style (buns, spacebuns, puffs: band tilts forward 0.26 rad, `kid.js:1686-1700`) |
| Face item (`look.faceItem`, one at a time) | none, glasses, shades, starglasses, googly, goggles, monocle, mustache, beard, bandage, clown, stickers (all free) | `faceItemParts(fi, hairHex, hat, suit)` `kid.js:2135` |
| Scarf | none, striped, plain (free) | tails are a spring part |
| Jacket style | puffer 0, parka 0, vest 0, hoodie 0, block 25, sporty 25, sweater 30, cape 40, snowflake_sweater 40, gingerbread 45, candy_coat 45, elf_tunic 50, santa_coat 55, star_cloak 60, aurora_cape (reward) | 12 jacket colours, 12 trim colours |
| Pants / boots / mittens | 10 colours each | colour only, no styles |
| Backpack | none 0, classic 0, penguin 35, cat 35, cocoa 40, rocket 45, present 45, candycane 45, sleighbell 45, lollipop 50, gingerhouse 50, xmastree 55, snowglobe 60, wings 65, galaxy_pack (reward) | adds strap geometry to the torso |
| Suit (replaces jacket, pants, hat; hides hair) | cat 50, dog 50, penguin 55, cardinal 55, snowman 60, bunny 60, fox 65, owl 65, husky 70, bear 70, reindeer 75, yeti 80 | colour variants per suit |
| Emote | free: wave, cheer, clap, dance, thumbsup, hop, snowangel. Shop: backflip 30, waddle 35, spin 40, juggle 45, robot 50. Reward: frostcomet. Internal only: oops, sad, throw | |
| Ride | boots 0, skates 30 (x1.45 speed), skis 80 (x1.9), snowboard 160 (x2.5), snowmobile 400 (x3.3), reindeer 900 (x4.3, secret) | 7 snowmobile paints (free), 5 trails: none 0, frost 25, gold 45, rainbow 55, aurora 65 |
| Pet | penguin 45, bunny 40, cat 45, dog 50, cardinal 55, snowman 65, bear 70, fox 75, owl 90, reindeer 95, husky 110, yeti 150 | 43 colour variants, boy/girl collar |

## Test method (so Phase 2 can repeat it)
I built a harness that creates `SD.Kid.Kid` objects in a private scene with the game's own renderer and lights and
draws labelled contact sheets on a DOM canvas (appendix A has the core). 21 sheets, about 1,500 rendered kids.
For hair x hat I also measured, from four views (front, side, back, above), the share of the hat's pixels hidden by
hair: render head + hat alone, then with hair, count pixels. Numbers in the matrix are the worst view, in percent.
One trap for anyone repeating this: `engine.js:1273` sets `renderer.info.autoReset = false`, and three.js r128 only
updates a skeleton once per `info.render.frame`, so several renders inside one frame reuse stale arm and leg bones.
The harness calls `renderer.info.reset()` before each render (see CHAR-29 for the same risk in the game's own thumbnails).

## Hair x headwear pass / fail matrix (owner item A1)
P = pass, M = marginal (readable but untidy), F = fail (hat hidden, hair cut, or hair through the hat).
The number is the measured share of the hat hidden by hair (%). Verdicts for band hats: F at 25+, M at 12-24.
Top hat: F at 40+, M at 20-39. Crowns: F at 75+, M at 55-74 (an open crown always hides its far side, so the
baseline is 25-50). Caps: every cell also checked by eye on the sheets. All 360 cells were rendered front 3/4 and back
3/4 (`hh-band-1/2.jpg`, `hh-crownA-1/2.jpg`, `hh-crownB-1/2.jpg`, `hh-capA-1/2.jpg`, `hh-capB-1.jpg`, `hh-capC-2.jpg`);
`hh-capB-2.jpg` and `hh-capC-1.jpg` were rendered and measured but not inspected by eye.

| Hair \ Hat | earmuffs | cat | antlers | tophat | crown | icecrown | aurora crown | halo | beanie | beanie muffs | bear | ushanka | santa | elf | wizard |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| short | P 8 | P 8 | P 7 | P 7 | P 32 | P 44 | P 52 | P 1 | P 0 | P 0 | P 0 | P 1 | P 0 | P 0 | P 1 |
| buzz | P 2 | P 1 | P 1 | P 1 | P 6 | P 8 | P 10 | P 0 | P 0 | P 0 | P 0 | P 0 | P 0 | P 0 | P 1 |
| spiky | F 39 | F 59 | F 49 | M 23 | M 58 | M 74 | M 73 | P 5 | P 0 | P 0 | P 0 | P 1 | P 0 | P 0 | P 1 |
| curly | P 9 | M 16 | M 15 | P 11 | P 36 | P 54 | M 61 | P 0 | P 1 | P 2 | P 0 | P 1 | P 1 | P 0 | P 1 |
| long | P 9 | P 7 | P 7 | P 6 | P 24 | P 39 | P 47 | P 0 | P 1 | P 4 | P 0 | M 11 | P 1 | P 0 | P 1 |
| ponytail | P 7 | P 5 | P 5 | P 12 | P 28 | P 39 | P 45 | P 1 | P 0 | P 0 | P 0 | P 1 | P 1 | P 0 | P 1 |
| buns | F 28 | M 58 | F 38 | M 26 | M 55 | M 56 | M 58 | P 0 | P 0 | P 4 | P 0 | P 6 | P 0 | P 0 | P 1 |
| braids | P 7 | P 5 | P 5 | P 3 | P 23 | P 27 | P 35 | P 0 | P 0 | P 1 | P 0 | P 3 | P 1 | P 0 | P 1 |
| afro | F 72 | F 92 | F 74 | F 57 | F 82 | F 94 | F 90 | M 27 | M 1 | M 5 | M 1 | M 3 | M 1 | M 0 | M 1 |
| bob | P 10 | P 7 | P 7 | P 7 | P 28 | P 44 | P 52 | P 0 | P 1 | P 4 | P 0 | M 8 | P 1 | P 0 | P 1 |
| fluffy | F 26 | F 36 | F 29 | P 18 | P 44 | M 61 | M 64 | P 1 | P 0 | P 1 | P 0 | P 1 | P 1 | P 0 | P 1 |
| wavy | M 12 | P 8 | P 7 | P 6 | P 24 | P 40 | P 49 | P 0 | P 1 | P 5 | P 0 | M 12 | P 1 | P 0 | P 1 |
| puffs | F 39 | F 79 | F 61 | F 52 | F 91 | F 86 | F 82 | M 28 | P 1 | P 7 | P 0 | P 6 | P 0 | P 0 | P 1 |
| curls | P 8 | M 15 | M 14 | P 9 | P 33 | P 49 | M 57 | P 1 | P 1 | P 2 | P 0 | P 1 | P 1 | P 0 | P 1 |
| fade | F 29 | F 60 | F 48 | F 57 | F 95 | F 98 | F 94 | M 27 | P 0 | P 0 | P 0 | P 0 | P 0 | P 0 | P 1 |
| spacebuns | F 30 | M 62 | F 39 | M 24 | M 58 | M 58 | M 60 | P 8 | P 0 | P 5 | P 0 | M 10 | P 1 | P 0 | P 1 |
| halfup | P 10 | P 6 | P 7 | P 5 | P 24 | P 35 | P 45 | P 0 | P 0 | P 5 | P 0 | M 11 | P 1 | P 0 | P 1 |
| locs | M 19 | P 4 | P 5 | P 4 | P 24 | P 26 | P 35 | P 1 | P 1 | M 8 | P 0 | M 11 | P 1 | P 0 | P 1 |
| sidepart | P 7 | P 6 | P 6 | P 5 | P 27 | P 36 | P 43 | P 1 | P 0 | P 0 | P 0 | P 1 | P 0 | P 0 | P 1 |
| crew | P 4 | P 3 | P 3 | P 3 | P 17 | P 20 | P 24 | P 0 | P 0 | P 0 | P 0 | P 0 | P 0 | P 0 | P 1 |
| undercut | M 12 | M 15 | M 13 | P 3 | P 4 | P 13 | P 14 | P 0 | P 0 | P 0 | P 0 | P 0 | P 0 | P 0 | P 1 |
| shaggy | P 9 | P 10 | P 8 | P 8 | P 33 | P 47 | P 54 | P 1 | P 0 | P 3 | P 0 | P 3 | P 1 | P 0 | P 1 |
| pomp | M 14 | M 19 | M 18 | P 4 | P 27 | P 41 | P 45 | P 0 | P 0 | P 0 | P 0 | P 0 | P 0 | P 0 | P 1 |
| cornrows | P 5 | P 3 | P 3 | P 2 | P 10 | P 13 | P 17 | P 0 | P 0 | P 0 | P 0 | P 0 | P 0 | P 0 | P 1 |

Totals: band hats 19 F + 14 M of 72. Top hat 3 F + 3 M of 24. Three crowns 9 F + 13 M of 72. Halo 3 M of 24.
Caps 0 F, 14 M of 168 (afro under every cap, long styles under the trapper hat).
By-eye overrides of the thresholds: cat ears on buns / spacebuns are M, not F (the ears are placed in front of the
buns on purpose, `kid.js:1686`, and read from the front); afro under every cap is M (ragged back, CHAR-04).

Not shown as a column, true for every row: with band hats on thin hair (buzz, crew, cornrows, fade sides, short,
ponytail) the band **floats** above the scalp with a visible gap (CHAR-02), and with caps every short style shows no
hair at all (CHAR-04).

## Wearable x grade matrix (owner item A2)
R = rendered and checked at that grade. (R) = rendered in a stacked outfit only. - = not rendered; same code path
as the neighbours, so expected to match: **unverified**.

| Wearable group | G1 | G2 | G3 | G4 | G5 | Result | Evidence |
|---|---|---|---|---|---|---|---|
| 15 jackets (front 3/4; back at G1) | R | - | R | - | R | Pass: patterns, belts, hems scale. Fail only when sitting (CHAR-13) | `wg-A-jackets.jpg` |
| 14 backpacks (back 3/4 + side) | R | - | (R) | - | R | Scale pass; all read too small (CHAR-09); buried by long hair at G1-G2 (CHAR-08) | `wg-B-packs.jpg`, `zoom-poses.jpg` |
| 12 suits (front + back) | R | - | (R) | - | R | Pass on fit; 6 blow out to white (CHAR-22) | `wg-C-suits.jpg`, `wg-G-suits-acc.jpg` |
| Scarf (striped) on 15 jackets | R | - | - | - | R | Pass | `wg-F-scarf-pack-jacket.jpg` |
| Hats (wizard, ushanka, beanie_muffs, antlers, earmuffs) | R | (R) | R | (R) | R | Pass: hats scale with the head, so the hair x hat result is the same at every grade | `wg-D-grades.jpg`, `anim-*.jpg` |
| 11 face items x 6 hats | - | - | R | - | - | Pass (goggle strap over a suit hood is clumsy: CHAR-23) | `wg-E-face.jpg` |
| Stack A: wizard + goggles + scarf + wings + parka + long hair | R | R | R | R | R | Pass | `wg-D-grades.jpg` |
| Stack B: ushanka + beard + scarf + xmastree + star cloak + braids (back) | R | R | R | R | R | Pass | `wg-D-grades.jpg` |
| Both body types, plain, front + side | R | R | R | R | R | Pass; boy and girl bodies are identical | `wg-D-grades.jpg` |
| 16 emotes, 2 phases, bulky outfit | R | - | - | - | R | No detached parts. Arms brush the earmuffs at G1 (CHAR-33) | `anim-emotes.jpg`, `anim-emotes2.jpg` |
| Walk (3 phases), idle, shiver, arms up, sit, air | R | - | - | - | R | Feet slide (CHAR-14); thighs through parka when sitting (CHAR-13) | `anim-loco.jpg` |
| 5 rides, idle + moving, 3 angles | R | - | R | - | R | **Fail on scale**: board, skis, snowmobile, reindeer are one size (CHAR-10) | `anim-rides.jpg`, `anim-rides2.jpg`, `zoom-poses.jpg` |
| 12 pets beside the kid | R | - | - | - | R | Pass; owl height fixed (CHAR-32) | `anim-pets.jpg` |
| In game: hub, sled, skating, fishing, bakery, delivery | R | - | - | - | part | Sled and counter too big for G1 (CHAR-10, CHAR-12); hands off handlebars (CHAR-11) | `game-g1-*.jpg`, `game-g5-*.jpg` |

## Findings

### CHAR-01 Headband hats cut through puffs, buns, afro, high-top, spiky hair (owner item A1)
- Type: bug / visual
- Priority: P1
- Evidence: `zoom-earmuffs-puffs.jpg` (front, 3/4, side, back, above), `hh-band-1.jpg`, `hh-band-2.jpg`,
  `hh-capC-2.jpg` (side views), in game `game-g1-sled.jpg`, `game-g5-delivery.jpg`. Matrix: puffs 39/79/61 % of the
  earmuffs / cat ears / antlers hidden, afro 72/92/74, fade 29/60/48, spiky 39/59/49, buns 28/58/38, spacebuns
  30/62/39, fluffy 26/36/29.
- Problem: the band is one half-torus of radius `HRX x 1.18` at `z = -0.014` for every hair style
  (`kid.js:1662`, same shape reused at 1690 and 1702). Puffs sit at `z = -0.028`, `y = 0.255`, radius 0.165
  (`kid.js:1375`), buns and space buns in the same plane (1346, 1401), the high-top block and afro puffs on top
  (1391, 1308). So the band passes through the middle of them. Then `fitHairPos` (`kid.js:3406-3413`) pulls every hair
  vertex inside the slab `|z + 0.008| < 0.052, y > -0.028` down to radius 1.16, which cuts a trench through each puff
  (the split puff in the side view). Only the cat-ear band has a special case, and only for three styles.
- Proposal (see the fit system under Bigger proposals for the general form). Per hair group:
  - puffs, buns, spacebuns: with a band hat use the existing low variant (the `fullCap` positions already in
    `kid.js:1346, 1375, 1401`: behind and below the ears, smaller) or, better looking, keep them high and move them
    back to `z = -0.11` and tilt the band forward 0.30 rad so it sits **in front of** the puffs like a real headband.
    Skip the slab squash for the puff/bun parts (squash the shell only). Recommend "band in front, puffs back".
  - afro, curly, curls, fluffy, locs: do not push the band through the hair. Build the band along the hair's outer
    surface: sample the hair shell radius along the ear-to-ear arc and loft the band 0.012 outside it, then press a
    shallow groove (0.03) under it. Muffs move out to the hair surface at ear height.
  - fade (high-top), undercut, pomp, spiky: band goes **behind** the top volume: tilt back 0.35 rad and drop spikes
    that lie within 0.05 of the arc (the list at `kid.js:1285`).
  - Remove the cat-only special case once the table drives all three band hats.
- Effort: M - Depends on: CHAR-P1 (fit system) if done properly; a table-only patch is S.

### CHAR-02 Headbands float above thin hair
- Type: visual
- Priority: P2
- Evidence: `hh-band-1.jpg` rows 2, 4, 6 (white crescent between band and hair on short, buzz, long, braids),
  `anim-rides2.jpg` (antlers on a ponytail: band stands off like a hoop).
- Problem: band top is at `y = 0.008 + 0.321 x 1.14 = 0.374`; the scalp top is 0.312 and buzz/crew/cornrows hair
  adds only 0.012. The gap is about 0.05 units, one sixth of the head radius.
- Proposal: band radius = local hair surface + 0.012 (same sampler as CHAR-01), minimum = skull + 0.02.
- Effort: S - Depends on: CHAR-01

### CHAR-03 Top hat, crowns and halo sink into tall hair
- Type: bug / visual
- Priority: P1
- Evidence: `hh-crownA-1.jpg`, `hh-crownA-2.jpg`, `hh-crownB-1.jpg`, `hh-crownB-2.jpg`. Hidden share: crown on fade
  95 %, on puffs 91 %, on afro 82 %; ice crown on fade 98 %, afro 94 %; top hat on afro and fade 57 %, puffs 52 %;
  halo on afro, puffs, fade 27-28 %.
- Problem: these hats sit at a fixed height (`by = 0.25 x HSCL`, `kid.js:1733, 1782, 1793, 1814`; halo 0.438 at
  1809) and are in neither hat list, so hair is only flattened in a 0.175 radius disc at the very top
  (`kid.js:3414-3415`). The crown ends up inside the high-top and the afro; spikes pass through the brim.
- Proposal: "perch" fit: lift the hat by `hairTop(style) - skullTop` (afro +0.11, fade +0.26, curls +0.05), flatten
  the hair under the brim/ring footprint with a soft dent, and for twin volumes (puffs, buns, spacebuns) keep the hat
  on the centre line and move the volumes 0.03 outward. Halo: float 0.06 above the highest hair point.
- Effort: M - Depends on: CHAR-P1

### CHAR-04 Under a cap every short style looks bald; the afro becomes a ragged skirt
- Type: visual
- Priority: P2
- Evidence: `hh-capA-1.jpg`, `hh-capA-2.jpg`, `hh-capB-1.jpg`. The measured share of hair hidden by a beanie is
  99-100 % for short, buzz, spiky, fluffy, sidepart, crew, undercut, pomp, cornrows, fade; 86 % for afro.
- Problem: caps remove the fringe and sideburns (`fullCap` branches in `hairParts`), so ten styles are identical
  under a hat and the hair colour disappears. The afro's cap variant is three small puffs low at the back
  (`kid.js:1306`) plus the squashed shell, which reads as torn fabric.
- Proposal: every style gets a designed cap variant that keeps identity: a fringe peeking 0.03-0.05 under the
  cuff, sideburn tabs in front of the ears (the `sideTabs` part already exists), and for afro / curls / puffs a
  rounded mass at the nape and sides (wider than the cap, as real curly hair sits under a beanie).
- Effort: M - Depends on: CHAR-P1

### CHAR-05 Holes in the hair: scalp shows through Undercut (back) and Crew cut (nape)
- Type: bug
- Priority: P1
- Evidence: `zoom-earmuffs-puffs.jpg` bottom row ("undercut back seam", "crew nape"); visible with no hat in
  `hh-crownB-2.jpg` last two rows and under every hat.
- Problem: shell thickness at the back is `t[2], t[3] = 0.026, 0.028` (undercut) and `0.030, 0.034` (crew)
  (`kid.js:1008-1009`), but the groove term adds `+-0.022` / `+-0.016` (`gr[0]`, line 1034), the crew/undercut
  ripple adds `+-0.018` (1041), and the nape multiplies by 0.34 (1044). Thickness goes negative, so the hair
  surface dips under the skin in vertical strips.
- Proposal: clamp in `shellGeo`: `T = Math.max(T, 0.010)` before `multiplyScalar(1 + T)`, and scale the groove by
  the local thickness (`gr[0] x min(1, T / 0.06)`). Add a regression check: for every style, minimum shell radius
  must be >= skull radius + 0.006 at every vertex.
- Effort: S

### CHAR-06 Beanie cuff covers the eyebrows
- Type: visual
- Priority: P2
- Evidence: `ux-create-3-face.jpg` (Eyebrows row is being chosen, the kid shows none), `ux-closet-extras.jpg`,
  `hh-capA-1.jpg`.
- Problem: the cuff's lower edge is at polar angle 1.48 and the beanie is tilted back 0.3 rad (`BEANIE_TILT`,
  `kid.js:1486-1494`), which puts the front edge at about 1.18. The 3D brows are at 1.142 (`kid.js:961`). Brows carry
  most of a face's expression; with the two starter beanies they are gone.
- Proposal: raise the front of the cuff to polar angle 1.02 (tilt 0.38 and shorten the front rows), or draw the
  brows 0.02 lower when a cap is worn. Same check for bear, santa, elf, ushanka.
- Effort: S

### CHAR-07 The Hair page previews hair under a hat
- Type: UX
- Priority: P1
- Evidence: `ux-create-4-hair.jpg`: "Afro" is selected and the live kid shows a beanie with two tufts.
- Problem: the option pictures are rendered with `over: { hat: "none" }` (`ui.js:457`), but the live kid keeps its
  hat. `randomLook` gives a new kid a hat 4 times in 7 (`kid.js:211`), so most new players choose hair they cannot see.
  The same happens in the closet.
- Proposal: while the Hair tab (and the Face tab, for brows) is open, hide the hat on the preview kid only
  (`C.kid.setLook(Object.assign({}, C.draft, { hat: "none" }))`), show a small "hat is hidden while you pick hair"
  chip, and put it back on tab change. Also start new kids with `hat: "none"`.
- Effort: S

### CHAR-08 Long hair is sized to the head, not the body: at grade 1 it reaches the hips and buries the backpack
- Type: visual
- Priority: P2
- Evidence: `wg-A-jackets.jpg` bottom row (grade 1 from behind: hair covers the whole jacket), `zoom-poses.jpg`
  ("g1 long+parka+pack back": the pack pokes out through the hair at waist height), `wg-F-scarf-pack-jacket.jpg` row 3.
- Problem: hair hangs from the head group, which is scaled 0.94 at grade 1 while the torso is scaled 0.54. A drop of
  0.38 x head (`HS.long.drop`, `kid.js:994`) is two thirds of a grade 1 torso. Affects long, wavy, halfup,
  spacebuns, bob, braids (to a lesser degree), locs.
- Proposal: scale the hanging part of the hair by `lerp(1, torsoScale / 0.68, 0.7)` (grade 3 stays as designed),
  and when a backpack is on, sweep the back locks to the sides of the pack (a "pack" hair variant, or simply cap the
  drop so hair ends above `backBaseY + 0.12`).
- Effort: M - Depends on: CHAR-P1

### CHAR-09 Backpacks are badge-sized
- Type: visual
- Priority: P2
- Evidence: `wg-B-packs.jpg`, `zoom-poses.jpg` ("g5 classic pack 3/4 back").
- Problem: pack scale is `0.84 x sqrt(torsoScale x torsoWidth)` (`kid.js:3660`): 0.57 at grade 1, 0.73 at grade 5.
  The classic pack body is 0.23 wide before scaling, against a torso about 0.5 wide. "Giant present", "Giant candy
  cane" and "Giant lollipop" are a third of the back's width, and the classic pack sits inside the parka's fur collar.
  Kids pay 35-65 coins for something they can barely see from the town camera.
- Proposal: base scale 1.15 (classic) to 1.5 (the "Giant" items), lower the anchor by 0.05 so the top clears the
  collar, and push it back by the jacket's back depth (parka and capes are deeper than the puffer). Recheck the
  strap geometry (`backpackStrapGeo`, `kid.js:2646`).
- Effort: S

### CHAR-10 Rides and game props are one size for all grades
- Type: visual / bug
- Priority: P2
- Evidence: `anim-rides.jpg`, `anim-rides2.jpg`, `zoom-poses.jpg`, `game-g1-sled.jpg` against `game-g5-sled.jpg`.
- Problem: `setRide` scales only the foot parts (`kid.js:4062`); the ride body is added unscaled (4061). The
  snowboard is 2.2 long (`rides.js:154`): 1.40x a grade 1's height, 1.09x a grade 5's. Bindings are 0.90 apart, so a
  grade 1 (leg 0.57) stands with each leg 38 degrees out. Skis are about as long. The grade 1 kid sinks into the
  snowmobile cowl. The sled in the sled game is about 2.5 kid-widths wide for grade 1 and the kid cannot reach the
  steering hoop.
- Proposal: one helper `kid.propScale()` = `lerp(0.78, 1.0, (stature - 0.71) / 0.20)` used by `setRide` for the
  ride root (board, skis, poles in all three axes) and exported for games (sled, stool, rod). Stance width =
  `min(0.90, 1.1 x leg length)`. For the snowmobile and reindeer scale 0.85-1.0 and raise the seat for small kids
  instead of sinking them.
- Effort: M

### CHAR-11 Snowmobile Delivery: hands are not on the handlebars
- Type: bug / visual
- Priority: P1
- Evidence: `game-g5-delivery.jpg`, `game-g1-delivery.jpg` (mittens hang in front of the chest, bars are lower and
  further forward; in the side view the legs pass into the body of the machine). The town ride pose from
  `kid.setRide("snowmobile")` does reach the grips (`anim-rides.jpg`, `zoom-poses.jpg`).
- Problem: the game replaces the ride pose with its own `snowmobilePose` hook (`delivery.js:733`) whose arm
  targets do not match the handlebar position or the grade's arm length. I did not read the hook: cause **unverified**.
- Proposal: solve the arms to the grip positions: expose `ride.grips` (two world points) from `SD.Rides.build` and
  have the kid place its hands there with the existing 2-bone solver (`_armD` + shoulder direction). Same anchors for
  the reindeer reins, ski poles, sled rope.
- Effort: S-M

### CHAR-12 A 1st grader is hidden behind the bakery counter
- Type: visual
- Priority: P2
- Evidence: `game-g1-bakery.jpg` (head only), `game-g5-bakery.jpg` (waist up).
- Problem: grade 1 shoulder height is 0.97 units, the counter top is near that height. The baker's hands and
  the kneading / rolling poses (`bakery.js:984`) are invisible for grades 1-2. The cocoa stand was captured
  (`game-g1-cocoa.jpg`) but not inspected: **unverified**.
- Proposal: stand the kid on a step stool of height `1.406 - shoulderY(grade)` (grade 5 needs none) wherever a kid
  works at a counter.
- Effort: S

### CHAR-13 Sitting with a long jacket: thighs pass through the hem; hips sink into seats
- Type: visual
- Priority: P2
- Evidence: `zoom-poses.jpg` ("g5 sit legs-1.5", "g5 snowmobile side", "g1 snowmobile side"), `anim-loco.jpg`
  ("sit" cells).
- Problem: the torso mesh is rigid and the parka, capes, Santa coat and elf tunic extend below the hip. `solve()`
  drops the hips to seat height when the legs point forward (`kid.js:3718`) but the hem stays a tube.
- Proposal: give the torso mesh one extra "skirt" bone (or two vertex-weight bands) that follows the average thigh
  angle: hem vertices below the hip rotate forward with the thighs and spread sideways by 8 %. Cheap: it is the same
  2-bone skinning the limbs already use.
- Effort: M

### CHAR-14 Feet slide: the walk cycle does not match the speed
- Type: animation
- Priority: P1
- Evidence: code: leg swing `+-0.52 rad` at `sin(t x 9)` (`kid.js:3744, 3757`), so 2.86 steps per second whatever
  the speed. Step length = `2 x hip x sin(0.52)`: 0.57 units at grade 1, 0.84 at grade 5, so the cycle covers
  1.6 and 2.4 units/s. The town moves the kid at `WALK = 5.0` (`town.js:78`, logged `kid.speed = 5` in the hub).
  Derived slide: 68 % of the distance at grade 1, 52 % at grade 5. Remote kids are moved at 2.2-9.5 units/s
  (`town.js:4703`) with the same cycle. Derived from constants, not measured frame by frame.
- Problem: kids glide. Small kids glide most, which is the opposite of what a kids' game wants.
- Proposal: drive the cycle phase by distance: `phase += distanceMoved / strideLength(grade, gait)`. Add a run
  gait above 3.2 units/s (longer stride 1.3x, flight phase, more lean, arms bent 90 degrees) so 5.0 units/s reads as
  a run. Plant the stance foot (pin it in world space until toe-off, the solver already supports a target distance).
- Effort: M - Depends on: CHAR-P2

### CHAR-15 All animation is one function with no states or blending
- Type: architecture / animation
- Priority: P1
- Evidence: `kid.js:3733-4041`: one `update` builds the pose from the idle, then `if (A.type === ...)` for 16
  actions, then air, land, shiver, hold overrides. `react()` (3696) replaces the current action instantly. Actions
  fade with a fixed envelope (`min(k / 0.15, (1 - k) / 0.2)`, line 3816); there is no cross-fade between two
  actions, and games bypass everything with `poseHook` (23 uses across games).
- Problem: pops when an emote interrupts another, every new animation means editing a 300-line function, and remote
  kids cannot share timing. Squash and stretch exists on jumps (`pose.sq`), anticipation exists on cheer, backflip
  and frost comet; walk, wave, throw, thumbs-up have none.
- Proposal: see CHAR-P2.
- Effort: L

### CHAR-16 Faces: mouth-only expressions, no look-at, brows never move
- Type: animation / visual
- Priority: P2
- Evidence: `setExpr` accepts `open | o | frown` (`kid.js:3689`); `joy` closes the eyes; brows are static 3D meshes
  built per style (`brow3dGeo`, 934). Head turns come from a sine idle (3792), never toward anything.
- Problem: the kid cannot look surprised, worried, proud or focused, cannot look at the question board, a pet or
  another kid. Blink redraws the whole 768x576 face canvas and re-uploads it (0.8 ms of script at 4x CPU throttle
  per redraw, plus a 1.7 MB texture upload that I could not time in software GL), twice per blink, per kid.
- Proposal: an expression set of 8 (neutral, happy, big laugh, surprised, thinking, worried, sad, determined) =
  mouth shape + brow offset/tilt + eye openness + blush. Draw eyes and mouth into small separate canvases (or a
  pre-drawn sprite atlas of the eye states) so a blink updates a 128x64 region. Brows become two tiny meshes with a
  transform. Head and eyes look at a point of interest with 0.3 s easing (pupils shift up to 4 px on the canvas).
- Effort: M

### CHAR-17 Secondary motion covers four parts only
- Type: animation
- Priority: P2
- Evidence: `kid.js:4001-4025`: one spring drives the ponytail / half-up tail, the beanie pom, the scarf tails and
  the backpack bob. Long hair, braids, locs, puffs, buns, bunny / cat ears, capes, the elf and Santa hat tips,
  wizard hat tip, antlers and suit tails are rigid. `anim-emotes2.jpg` backflip: the ponytail points up while the kid
  is upside down.
- Proposal: 2-3 link verlet chains (or one damped pendulum each) for: back hair locks, braids, locs, hat tips,
  cape hem, suit tails and ears. Gravity in world space so hair falls correctly when upside down. Budget: 6 chains
  x 3 links for the local kid, 2 chains for near remotes, none for far.
- Effort: M - Depends on: CHAR-P2

### CHAR-18 Skates idle leans backwards
- Type: animation
- Priority: P3
- Evidence: `zoom-poses.jpg` ("g3 skates idle side"), `anim-rides.jpg` column 1: torso tilted back with the feet
  ahead of the hips, as if falling.
- Proposal: neutral skate stance = knees bent 15 degrees, torso forward 6 degrees, arms out 20 degrees, slow sway.
- Effort: S

### CHAR-19 Several emotes read the same at game distance
- Type: animation
- Priority: P3
- Evidence: `anim-emotes.jpg`: at 85 px tall, wave, thumbs-up, juggle, robot (first pose), oops, sad and throw are
  hard to tell apart. In the hub the kid is 119 px tall at grade 1 and 155 px at grade 5 (measured, 1366x768).
- Proposal: design each emote around one strong silhouette held for at least 0.4 s, add a prop or particle per
  emote (juggle already implies snowballs: show them; thumbs-up: a big mitten pop and star), and exaggerate at
  distance (scale amplitude by `1 + 0.3 x far`).
- Effort: M

### CHAR-20 Low-poly, unreadable volume hair and fluff
- Type: visual
- Priority: P2
- Evidence: `zoom-earmuffs-puffs.jpg` ("afro hair0", "afro hair3", earmuff balls), `hh-crownB-2.jpg` bottom rows.
- Problem: afro, puffs and buns use one faceted lump (`puffGeo`), and the darkest hair colour (`0x1f1611`) renders
  as a black blob with no form. Earmuff pads are 8x5 balls with a hexagonal outline (`fluffBall`, `kid.js:842`).
- Proposal: smooth normals on puffs (they are smooth surfaces already; the facets come from the lump function's
  high-frequency term, lower it and add segments 8 -> 12 for lod 0), a soft rim/sheen term in the hair material so
  dark hair keeps a highlight, and lift the darkest hair value to about `0x2a1e17`.
- Effort: S-M

### CHAR-21 "Quiff" and "Undercut" look like top knots
- Type: visual
- Priority: P2
- Evidence: `zoom-earmuffs-puffs.jpg` ("pomp (Quiff)"), `hh-crownB-2.jpg` (undercut, pomp columns).
- Problem: `pompGeo` is a rounded lump placed on top of the crown (`kid.js:1436, 1456`); it reads as an onion bun.
- Proposal: reshape as a forward-and-up swept wedge that starts at the hairline (front lip overhanging the
  forehead by 0.04) and tapers back to nothing at the crown; undercut keeps a flat swept top with shaved sides.
- Effort: S

### CHAR-22 Half of the suits are white and lose all form
- Type: visual
- Priority: P2
- Evidence: `wg-C-suits.jpg`, `wg-G-suits-acc.jpg`: cat, fox, owl, snowman, bunny and bear are near-white; from
  behind only the ear shape differs. In a snow world they also blend into the ground.
- Proposal: give each suit a mid-value body colour and a darker secondary (fox: pale grey-blue with white tips;
  owl: warm cream with brown bars; bunny: soft pink-grey), cap albedo at about 0.85, add belly / back patterns
  that show from behind, and a thin dark outline or rim for white-on-snow.
- Effort: S-M

### CHAR-23 A suit silently removes the hat and hair; goggle strap over the hood
- Type: UX / visual
- Priority: P3
- Evidence: `wg-G-suits-acc.jpg` (row 1: beanie selected, not shown; row 4: strap is a dark bar across the hood).
- Proposal: in the closet show "Hat hidden while wearing a suit" on the Hat row; let small hats (crown, halo,
  antlers, cat ears) sit on the hood via the perch fit; drop the goggle strap when a hood is on.
- Effort: S

### CHAR-24 Fur collars poke through long hair
- Type: visual
- Priority: P3
- Evidence: `wg-F-scarf-pack-jacket.jpg` row 3 ("bp+parka", "bp+santa_coa": white specks through the hair).
- Proposal: push back hair locks out to the collar radius + 0.01 between neck and shoulder height when the jacket
  has a collar or hood (a `collarR` per jacket style).
- Effort: S

### CHAR-25 Inclusivity gaps
- Type: new feature / content
- Priority: P1
- Evidence: option lists `kid.js:19-83`; `ui.js:446` ("I am a: Boy / Girl").
- What is good: 8 skin tones, 24 hair styles including afro, twin puffs, locs, cornrows, braids, high-top; 4 kinds
  of glasses; every style is open to both types.
- Gaps: no head coverings (hijab, turban / patka, kippah, headscarf / bonnet); no hearing aids or cochlear implant;
  no wheelchair, walker, crutches, leg brace or prosthetic; no body-shape choice (one build); no eye patch; glasses
  share one slot with fun items, so a kid who wears real glasses cannot also have cheek stars or a bandage; the
  first choice is a binary "Boy / Girl".
- Proposal:
  - Head coverings as a hair-slot alternative ("Hair / Head covering" row) so hats and earmuffs fit over them
    through the same fit system: hijab (3 wraps, uses the scarf colour), turban and patka, kippah, bonnet/headwrap.
  - Ears slot: hearing aid (behind-the-ear, colour choice), cochlear processor. Eyes slot separate from the fun
    face slot.
  - Mobility: a wheelchair and a sport wheelchair as "rides" that are always available and free (replace the walk
    in town, keep ride speed bonuses when a ride is owned: for example a sit-ski and a sled-hockey sledge as the ski /
    snowboard equivalents), forearm crutches as a held pair, a prosthetic leg style (colour and pattern).
  - Build: a 3-step "build" slider (slim / medium / round) that scales torso width and depth 0.92-1.12.
  - Replace "I am a: Boy / Girl" with a neutral "Pick a starting look" (two or three presets) so the choice is
    about style.
- Effort: L (each item S-M once the fit system exists) - Depends on: CHAR-P1, CHAR-37

### CHAR-26 Creator and closet UX on 1366x768 touch
- Type: UX
- Priority: P2
- Evidence: `ux-create-3-face.jpg`, `ux-create-4-hair.jpg`, `ux-closet-extras.jpg`. Measured: option area 457 px
  tall (504 in the closet); Face page content 1,359 px (3 screens, 57 buttons), Hair 790 px, Extras 740 px (1,404 in
  the closet), Clothes 531 px. Tiles 102-109 px wide (good touch size).
- What is good: the live kid beside the panel, drag or buttons to turn (`ui.js:608-700`), option pictures rendered
  from the real kid, a "Surprise!" button, spoken prompts, hop / spin reactions on change.
- Problems:
  1. Closet has 10 tabs in one row (Clothes, Suits, Extras, Hair, Face, Me, Pets, Rides, Porch, Emotes): small
     targets and Porch / Rides / Pets are not clothes.
  2. Locked items show a "Lodge" badge and only speak "Buy that in Timber Lodge!" (`ui.js:895`). The kid cannot try
     them on, and must leave, walk to the lodge, and find the item again.
  3. "Surprise!" in the closet replaces the whole saved look in one tap (`ui.js:633`), with no undo (only Cancel,
     which throws away everything else too).
  4. No saved outfits; changing for a game means re-picking each piece.
  5. The Face page is one long scroll; the kid's head is partly covered by the Turn pill at head zoom.
  6. Hair preview under a hat (CHAR-07); brows hidden (CHAR-06).
  7. Minimum path for a new player: Name, Grade, then Next through 5 look pages = about 9 taps plus the name; fine.
     A full custom look is about 25-30 taps; fine, but there is no progress memory if they leave.
- Proposal: closet tabs = Body (Me, Face, Hair), Clothes, Hats & extras, Suits, Outfits; move Pets / Rides / Porch /
  Emotes to their own buttons in town (they already have lodge sections). Tap a locked item = try it on the live
  kid with a price tag and a "Buy" button that works right there (or "Need 12 more coins"); it comes off on leaving
  the tab if not bought. Undo button (10-step history). 3-5 outfit slots with thumbnails ("Save this outfit").
  "Surprise!" only shuffles the current tab in the closet. Split Face into sub-tabs (Eyes, Brows, Nose, Mouth,
  Extras) to remove the scroll.
- Effort: M

### CHAR-27 Cost of a kid, and what ten more cost (requirement C3)
- Type: perf
- Priority: P1
- Evidence (measured in an isolated scene, no shadow pass; add 1 call for the blob shadow):

| Kid | Draw calls | Triangles | Vertices |
|---|---|---|---|
| lod 0, bare (buzz cut, puffer) | 10 | 9,460 | 5,659 |
| lod 0, full (long hair, beanie+muffs, glasses, scarf, pack, parka) | 16 | 15,092 | 9,664 |
| lod 0, max (curls, aurora crown, goggles, scarf, gingerbread pack, cloak) | 13 | 16,202 | 10,502 |
| lod 0, reindeer suit | 9 | 8,760 | 5,450 |
| lod 0 full + snowmobile / + reindeer | 18 / 23 | 22,298 / 23,788 | 15,003 / 15,737 |
| lod 1 bare / full / max | 8 / 10 / 9 | 5,636 / 8,606 / 7,926 | 3,480 / 5,945 / 5,831 |
| lod 2 bare / full / max | 1 / 1 / 1 | 833 / 1,161 / 1,281 | 623 / 926 / 1,260 |

  Script time at 4x CPU throttle: `update()` lod 0 0.106 ms, lod 1 0.054 ms, **lod 2 0.36 ms** (it skins on the CPU:
  the cheapest kid to draw is the dearest to animate), `setLook` full rebuild 26 ms, hat-only change 22 ms.
  Town with the test hook `SD.Town.test.fakeRemotes(10)`: 185 -> 233 calls (+48), 228k -> 255k triangles, textures
  50 -> 73. Forcing all ten to lod 1: 263 calls (+78), 285k triangles, 109 textures (+59).
  The file header claims "12 draw calls per kid" and "about 2.79 units tall, 5.1 heads" (`kid.js:1-6`); all three
  are out of date.
- Problem: each full kid is up to 16 materials-and-meshes because hair, hat, shiny parts, googly eyes, tail, pom,
  scarf and pack are separate meshes with separate materials; each lod 0/1 kid owns a face canvas and texture
  (768x576 or 512x384). Eleven kids at today's lod 1 would be about 110 calls and 11 face textures for kids alone.
- Proposal: see CHAR-P3. Targets: local kid <= 6 calls; near remote <= 3 calls and <= 5k triangles; far remote
  instanced.
- Effort: L

### CHAR-28 Changing one item rebuilds the head: 22-26 ms hitch
- Type: perf
- Priority: P2
- Evidence: timing above; `colorize0` (`kid.js:2985`) rebuilds and re-merges head + hair + hat + brows when any of
  13 keys change (`headKey`, 3310). A remote kid entering lod 0 and lod 1 ranges builds two kids (`town.js:4682-4683`).
- Proposal: cache merged geometry by part key (hair|style|colour|hatFit, hat|id|colour, ...) and keep hair and hat
  as separate cached buffers that are concatenated (or drawn as two ranges of one mesh); build remote kids in idle
  time slices before they are needed; reuse one geometry for identical looks.
- Effort: M

### CHAR-29 Stale arm / leg bones when several kids are rendered in one frame
- Type: bug
- Priority: P2
- Evidence: in the harness, before I added `renderer.info.reset()`, every kid after the first in one script turn
  drew its arms and legs at the first kid's pose (first version of `anim-emotes.jpg`, overwritten). Cause:
  `engine.js:1273` turns off `info.autoReset`, and r128 updates a skeleton only when
  `skeleton.frame !== info.render.frame`.
- Problem: the game's own thumbnail studio (`snapNow`, `kid.js:4287-4305`) renders one kid several times per frame
  (`pump` does up to 4, line 4332; `portrait` for each player card, `ui.js:429`). If two of those differ in grade or
  pose, the later ones use the earlier bones (arms at the wrong height). **Unverified in the shipped UI**: thumbnails
  in one batch usually share a grade, which hides it. It will show with mixed-grade player cards and with any
  future multi-kid render.
- Proposal: in `snapNow`, after `k.update(0)`: `k.legM.concat(k.armM).forEach((m) => m && m.skeleton && m.skeleton.update())`.
- Effort: S

### CHAR-30 "Appearance grade" has no home of its own
- Type: architecture
- Priority: P2 (needed for C2)
- Evidence: body size comes from `look.grade` (`normLook`, `kid.js:173`), but `main.js:389, 467, 497` overwrite it
  with `player.grade` (the question grade) on every mode change.
- Proposal: `player.appearanceGrade` (teacher-set, default = class grade) is the only input to `kid.setGrade`;
  `look.grade` is dropped from saved looks; remote kids receive `appearanceGrade` with the look.
- Effort: S - Affects: accounts / teacher dashboard areas

### CHAR-31 Out-of-date header comment in kid.js
- Type: architecture
- Priority: P3
- Evidence: `kid.js:1-6` against the measured table in CHAR-27 and the grade profile table.
- Proposal: correct it when the file is next touched.
- Effort: S

### CHAR-32 Pets: flying pets hover at a fixed height
- Type: visual
- Priority: P3
- Evidence: `anim-pets.jpg`: the owl and the bird are at chest height beside a grade 1 and at hip height beside a
  grade 5 ("flutters beside your shoulder" in the shop text). Ground pets are one size, which reads fine (about half
  a 1st grader's height, a third of a 5th grader's).
- Proposal: hover height = `kid._shY + 0.1`.
- Effort: S

### CHAR-33 Proportions by grade
- Type: visual
- Priority: P2
- Evidence: `wg-D-grades.jpg`; grade table above.
- What works: a 1st grader reads as clearly younger (bigger head, short limbs) and the steps between grades are even.
- Problems: grade 1 arms are 0.52 of base length with a head at 0.94, so raised arms brush the earmuffs / beanie
  (`zoom-poses.jpg` "g1 armsUp front"), hands cannot reach handlebars, sled rope or the top of the head, and the
  clap needs a special case (`kid.js:3840-3864`). At 2.85 heads the grade 1 kid is closer to a toddler than a
  6-year-old; a 5th grader at 4.1 heads reads younger than 10-11.
- Proposal: range 3.2 heads (grade 1) to 4.6 heads (grade 5): `headScale` 0.92 -> 0.80, `armScale` 0.60 -> 0.80,
  `legScale` 0.54 -> 0.80, `torsoScale` 0.58 -> 0.78; widen grade 4-5 shoulders by 4 %. Recheck the sheets after.
- Effort: S (numbers) + rerun of the contact sheets

### CHAR-34 Face readability at play distance
- Type: visual
- Priority: P3
- Evidence: kid height on screen at 1366x768: hub 119 px (grade 1) / 155 px (grade 5); skating 66 px; fishing 76 px;
  bakery 175 px; sled 221-286 px; delivery 240-311 px. In the hub the camera is behind the kid (`game-g1-hub.jpg`),
  so the face is rarely seen.
- Proposal: keep the big-eye canvas face (it reads well at 150 px and up); use the existing bolder "far" face
  (`far: true`, `kid.js:235`) for the local kid whenever it is under 100 px tall; turn the kid toward the camera for
  reactions (question right / wrong, coins) so the expression is seen.
- Effort: S

### CHAR-35 Shading
- Type: visual
- Priority: P2
- Evidence: `ux-create-3-face.jpg` (close-up: skin is one flat tone, jacket has baked quilting), all sheets.
- Problem: Lambert with baked vertex colour; no rim light, no hair highlight that moves, no contact shadow under
  hats and collars, no outline, so white and pale items merge with snow.
- Proposal: one shared character material: 2-step soft toon ramp, a view-dependent rim (0.25, tinted sky colour),
  a hair sheen band, baked ambient occlusion in vertex alpha under hat brims / collar / arms. It is a small shader
  patch in the existing `E.soft` hook, one program for all character parts (also a prerequisite for merging meshes).
  Coordinate with the visual / engine audits.
- Effort: M

### CHAR-36 Ushanka, Santa hat and bear hat proportions
- Type: visual
- Priority: P3
- Evidence: `hh-capB-1.jpg`: the trapper hat's fur cuff is a white slab wider than the face, with thin dark flaps;
  the Santa hat's cone is short and the pom sits behind the head; the bear hat's trim band is 40 % of its height.
- Proposal: art pass on the three: thinner fur cuff (0.03), wider ear flaps with fur edge, longer drooping Santa
  cone with a spring link (CHAR-17).
- Effort: S

### CHAR-37 One-item slots force combo items
- Type: architecture
- Priority: P2
- Evidence: `beanie_muffs` exists as a separate hat because the hat slot holds one thing; `faceItem` holds one of
  glasses / beard / stickers / ...
- Proposal: slots = hair-or-covering, head-top, ears, eyes, face-lower, face-deco, neck, torso, back, legs, feet,
  hands, held. Each item declares the slots it fills and the slots it blocks (suit blocks torso / legs / head-top
  except perch items; trapper hat blocks ears). The closet greys out blocked rows with the reason. Old saves map
  1:1 (`beanie_muffs` -> beanie + earmuffs).
- Effort: M - Depends on: CHAR-P1

### CHAR-38 Fishing stool and held props ignore grade
- Type: visual
- Priority: P3
- Evidence: `game-g1-fishing.jpg`: the stool is as wide as the kid, feet dangle 0.2 above the ice, the rod is
  three kid-heights long.
- Proposal: use `kid.propScale()` from CHAR-10 for stool, rod, shovel, mug, sled.
- Effort: S - Depends on: CHAR-10

## Bigger proposals

### CHAR-P1 A fit system so new items cannot break (answers A1 for good)
Today the knowledge of what collides with what is spread over `hairParts` (`fullCap` branches), two lists
(`FULL_HATS`, `BAND_HATS`), the vertex squasher `fitHairPos` (a chain of `if (L.hat === ...)`), and one special
case inside the cat hat. Every new hat or hair style needs edits in three places and nothing tests the result.

1. **Named anchors, computed, per head.** `SD.Kid.anchors(look)` returns points and frames in head space:
   `crownTop`, `hairTop`, `browLine`, `earL/R`, `templeL/R`, `noseBridge`, `chin`, `nape`, and `bandArc` (9 points
   ear to ear over the hair). They come from two samplers: `skullR(dir)` (exists as `headPt`) and
   `hairR(style, variant, dir)` = the outer radius of shell + parts (bake once per style / variant into a 32x16
   table). Body anchors: `collarR`, `backPlane`, `shoulderL/R`, `hipSeat`, `handL/R`, `footL/R`, each already scaled
   by grade.
2. **Hair variants.** Each style provides up to four shapes built from the same parameters: `open` (no hat),
   `cap` (top volume removed, fringe and sides kept, buns / puffs / tails moved low: exists today), `band` (twin or
   top volumes moved off the band arc), `perch` (a shallow dent where a hat sits). Styles declare tags:
   `top: none | low | high | twin | block`, `back: none | short | long`.
3. **Hats declare a fit type and a footprint**, not code branches:
   `{ id: "earmuffs", fit: "band", arc: "coronal", pad: 0.012 }`, `{ id: "tophat", fit: "perch", ring: 0.28 }`,
   `{ id: "beanie", fit: "cap", edge: 1.18 }`, `{ id: "halo", fit: "float", gap: 0.06 }`.
4. **One conflict table** (fit type x hair tag) gives the resolution: which hair variant, hat lift, hat tilt, band
   route (front / over / behind). About 20 rows cover today's 360 combinations.
5. **Slot rules** as data (CHAR-37).
6. **Regression test.** Move the harness into `tools/fitcheck.py` + `tools/fitcheck.js`: render every hair x hat
   (and jacket x pack, grade 1 / 3 / 5), compute (a) share of hat hidden by hair, (b) hair pixels in front of a cap,
   (c) band gap, (d) minimum hair-shell clearance over the skull (CHAR-05), compare against thresholds stored in
   `tools/fitcheck.baseline.json`, write the contact sheets, exit 1 on a regression. The whole matrix ran in about
   3 minutes in software GL here.
- Options: (a) table-only patch of today's code (S-M, fixes CHAR-01/02/03 for current items, stays fragile);
  (b) the system above (L, about 2 days, makes CHAR-04, 08, 23, 24, 25, 37 small). Recommendation: (b), with the
  test first so progress is measurable.

### CHAR-P2 Animation system
- **State machine with cross-fades.** Layers: locomotion (idle, walk, run, ride-specific, sit, air), action
  (emotes, throw, hold, game poses), additive (breathing, weight shift, shiver), face. A pose is a flat array of
  named channels (the 30 values in `this._pose` today). Each state is a function `(t, grade) -> pose` or keyframes;
  transitions blend channel-wise over 0.12-0.25 s with ease-in-out. `react()` queues or cross-fades instead of
  replacing. Games register states instead of writing `poseHook` code.
- **Stride matching and foot planting** (CHAR-14); hand targets for held things and ride grips (CHAR-11).
- **Procedural secondary motion** (CHAR-17) and **look-at**.
- **Expression set** (CHAR-16) driven by game events: right answer, wrong answer, coins, near a friend, cold.
- **The twelve principles where they are missing:** anticipation dip before every jump / throw / wave (80-120 ms),
  overshoot and settle on stops (the walk ends dead today), arcs on arm swings, a hold on the key pose, squash and
  stretch on landings (exists) and on the head for laughs.
- **Emotes as data** (JSON keyframes) so remote kids play them from `emoteId + startTime`, and new emotes do not
  touch `kid.js`.
- Options: (a) keep procedural, restructure as above (L, 2-3 days, no new assets, fits the no-build stack);
  (b) authored clips on a glTF skeleton with `THREE.AnimationMixer` (needs an animator and a new character asset; best
  quality ceiling). Recommendation: (a) now; design the channel names so (b) can replace the generators later.

### CHAR-P3 Remote avatars for 10 kids + teacher (C3)
- **One skinned mesh per kid.** All parts already merge into vertex-coloured buffers; give every vertex a bone
  index (hips, torso, head, 2x upper/lower arm, 2x thigh/shin, tail, scarf = 13 bones) and draw the whole kid with
  one `SkinnedMesh` and one material (CHAR-35 makes the materials identical; shiny bits use a vertex flag). Face =
  second draw, or the same draw if the face is put in an atlas and its UVs are kept. Result: 2-3 calls per kid at any
  detail level, GPU skinning for all levels (removes the 0.36 ms CPU skin of lod 2).
- **Shared face atlas.** Near remotes: 256x192 face tiles in one 2048x1024 canvas atlas (up to 40 tiles), blink by
  swapping to a pre-drawn closed-eye tile (UV offset, no canvas redraw). Far remotes: no face texture, vertex-colour
  eyes (as lod 2 does now).
- **Level of detail by screen height, not rank:** > 140 px full (local kid and cinematic moments); 60-140 px
  "near" (about 4-5k triangles, hair and hat simplified, 2 spring chains); < 60 px "far" (800 triangles, pose updated
  at 15 Hz, could be one instanced draw for all far kids with a bone texture).
- **Budget for a full neighbourhood (1 local + 10 remote + pets):** local 6 calls / 16k triangles; 4 near x 3 calls /
  5k; 6 far in 1-6 calls / 0.9k each: about 20-25 calls and 42k triangles for all kids, against about 110 calls with
  today's lod 1. Pets: 2 calls each, cap visible remote pets at 4.
- **Build cost:** cache by look hash, build in idle slices (CHAR-28), never more than one avatar build per frame.
- **Network shape this implies:** look JSON once on join (about 300 bytes) + `appearanceGrade`; state at 5-10 Hz:
  x, z, facing, ride id, gait, emote id + start time. Animation stays local and deterministic.
- Effort: L - Depends on: CHAR-35, CHAR-P2 (channel poses) - Affects: perf, engine, multiplayer areas

### CHAR-P4 Procedural character or an authored one?
- Option A: keep the procedural kid and fix it (everything above). No download cost, every option stays code,
  fits the no-build stack. The look tops out at "clean, simple, toy-like".
- Option B: an authored modular character (glTF: body, 24 hair, hats, jackets as modules on one skeleton, morph
  targets for grade proportions, about 400-700 KB with meshopt). Highest ceiling for appeal; needs a character
  artist and animator, and every existing item must be remade (about 100 pieces).
- Option C: hybrid: procedural body and face stay; the pieces that most need craft (hair volumes, shoes, 5 hero
  hats, hands) become small authored meshes dropped in through the same part lists (the boots already load from
  `assets/models/hero_kid_boots.glb`, `kid.js:3000`).
- Recommendation: A now, with C for hair and hats as art time allows. B only if Michael wants to fund character art.

## Things that are good and should be kept
- The canvas-drawn face: big readable eyes, 9 eye / 9 brow / 11 mouth / 6 nose styles, and option pictures drawn by
  the same code. Random looks are curated to be friendly (`kid.js:192-201`).
- The breadth of hair styles and textures, and every style open to every kid.
- Cap hats over hair: the low bun / puff / ponytail variants under a beanie look right (`hh-capA-2.jpg`).
- Grade proportion tables in one place (`GRADE_PROFILES`) with soles pinned to the ground; wearables on the body
  follow them correctly.
- The posing contract (games set hip and shoulder directions, knees and elbows solve themselves): simple and robust.
  No detached parts in any of 16 emotes at grades 1 and 5.
- Idle life: weight shift, breathing, mitten rub, glance, per-kid arm style (`kid.js:3748-3814`).
- Three levels of detail with the same rig, and the remote-kid tiers and test hooks already in the town.
- Creator layout: live kid + panel, turn control, spoken guidance, big tiles, try-on reactions.
- Ride ladder with paints and trails; pet variety (12 species, 43 variants).
- Geometry and thumbnail caches (`E.geo`, `snapCache`).

## Open questions for Michael
1. Headbands on puffs / buns: band **in front** of the puffs (like a headband, my recommendation) or puffs moved
   **low** behind the ears as they already do under a beanie?
2. Inclusivity set (CHAR-25): are head coverings, hearing aids and wheelchairs / mobility aids wanted in the next
   build, and should mobility aids be free and always available (my recommendation)?
3. Replace the "Boy / Girl" first choice with neutral starting looks?
4. Should a kid be able to try on and buy locked items inside the closet, or must buying stay at the Lodge (it
   gives the Lodge a purpose)?
5. Character art direction: stay procedural (Option A / C) or fund an authored character (Option B)?
6. Proportions: is the chibi look (3-4 heads tall) the intended style, or should 5th graders look older?

## What I could not check
- Real frame rate: headless Chrome draws in software. Texture-upload cost of blinks is not measured.
- Grades 2 and 4 for individual jackets, packs, suits and rides (only in the line-up and stacked outfits).
- `hh-capB-2.jpg` and `hh-capC-1.jpg` (measured, not inspected by eye); `game-g1-cocoa.jpg`, `-snowman.jpg`,
  `-studio.jpg`, `-snowball.jpg`, `game-g5-snowman.jpg`, `-cocoa.jpg`, `-studio.jpg` were captured but not inspected.
- The cause inside `delivery.js` for CHAR-11 (seen, not traced) and whether CHAR-29 shows in the shipped title screen.
- Snow-angel ground contact with a backpack on (my side view missed the body).
- Suit colour variants, the 43 pet variants, snowmobile paints, trails, the emote wheel and the lodge shop screens.
- Chin shapes other than round with hats (the hair shell is built per chin, so fit should match: unverified).
- Lod 1 and lod 2 versions of the hair x hat matrix (they use the same rules with fewer parts: unverified).
- Touch behaviour of the creator (drag-to-turn against page scroll) on a real Chromebook.

## Appendix A: harness core (read-only; paste into the page console or a `shot.py` eval step)
```js
// scene + one reusable kid; lights cloned from the game scene
const S = new THREE.Scene(), cam = new THREE.PerspectiveCamera(26, 1, 0.1, 80), R = SD.E.renderer;
SD.E.scene.traverse(o => { if (o.isLight) { const l = o.clone(); l.position.copy(o.position); S.add(l); } });
const kid = new SD.Kid.Kid({}, { parent: S, shadow: false });
function shot(look, turn, w, h, frame) {            // returns { buf (RGBA, bottom-up), calls, tris }
  kid.setLook(look); kid.act = null; kid.t = 0; kid.blinkT = 99; kid.place(0, 0, turn); kid.update(0);
  kid.head.rotation.set(0, 0, 0);
  const hs = kid._hs, y = frame === "head" ? kid._headY + 0.13 * hs : (kid._headY + 0.4) / 2;
  const d = frame === "head" ? 2.75 * hs : (kid._headY + 0.75) / 0.44;
  cam.aspect = w / h; cam.updateProjectionMatrix(); cam.position.set(0, y + d * 0.07, d); cam.lookAt(0, y, 0);
  const rt = new THREE.WebGLRenderTarget(w, h), buf = new Uint8Array(w * h * 4), old = R.getRenderTarget();
  R.setRenderTarget(rt); R.setClearColor(0xdfe6ee, 1); R.clear();
  R.info.reset();                                   // REQUIRED: forces skeleton.update (engine.js:1273)
  R.render(S, cam); const info = { calls: R.info.render.calls, tris: R.info.render.triangles };
  R.readRenderTargetPixels(rt, 0, 0, w, h, buf); R.setRenderTarget(old); rt.dispose();
  return Object.assign(info, { buf });
}
// share of the hat hidden by hair: flat colours, hat alone vs hat + hair (lod 0 keeps them in separate meshes)
function hatHidden(look, turn) {
  shot(look, turn, 96, 96, "head");
  const red = new THREE.MeshBasicMaterial({ color: 0xff0000 }), grn = new THREE.MeshBasicMaterial({ color: 0x00ff00 }),
        blu = new THREE.MeshBasicMaterial({ color: 0x0000ff });
  const hair = [kid.hairM, kid.tailM], hat = [kid.hatM, kid.pomM, kid.specHeadM], skin = [kid.headM, kid.faceM];
  const all = []; kid.root.traverse(o => { if (o.isMesh) { all.push([o, o.material, o.visible]); o.visible = false; } });
  const was = new Map(all.map(a => [a[0], a[2]])), on = (l, v) => l.forEach(m => { m.visible = v && was.get(m); });
  hair.forEach(m => m.material = red); hat.forEach(m => m.material = grn); skin.forEach(m => m.material = blu);
  const green = () => { const b = shotRaw(); let n = 0; for (let i = 0; i < b.length; i += 4) if (b[i + 1] > 200 && b[i] < 60) n++; return n; };
  on(skin, true); on(hat, true); const alone = green(); on(hair, true); const withHair = green();
  all.forEach(([o, m, v]) => { o.material = m; o.visible = v; });
  return alone > 40 ? 1 - withHair / alone : 0;     // shotRaw = the render half of shot() without setLook
}
```
The full harness (contact-sheet grid, labels, animation phases via `kid.act = { type, p }` + `kid.update(0)`, rides
via `kid.setRide`, in-game close-up insets) is `harness.js` with its `*.py` drivers in the audit scratch folder
`/tmp/claude-1000/s/487352783984/scratchpad/02/` (temporary: copy it to `tools/` at the start of Phase 2 if wanted).

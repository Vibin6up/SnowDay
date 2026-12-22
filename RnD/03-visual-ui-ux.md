# Visual design, world art and UI: audit and improvement plan

Agent 03. IDs: `VIS-` = 3D world and art, `UI-` = 2D interface. Screenshots are in
`snow-day/shots/review/audit-03/` (gitignored); names below are relative to that folder. All captured in headless Chrome
with software WebGL, `auto` quality unless stated, so look is judged here but frame rate is not.

## Summary
- The game already has a coherent, friendly base: ink outline + sticker UI, red cottage, warm lodge, good custom fonts. It does not look like a professional studio game mainly because of **exposure, framing, empty ground, and small dense UI**, not because of missing features.
- **Broken today:** at real Chromebook browser heights (about 600-660 px) the question card cuts off the Next button and the explanation (UI-01). The home front door in town is hidden behind cream trim, so doors kids buy barely show (VIS-01). On portrait tablets Map and Jump are off-screen (UI-02).
- **Biggest visual win for the least work:** fix midday exposure. 21-51% of the picture is clipped pure white in town at midday against 0% in the morning (VIS-02).
- **Second:** lower the town camera. The sky, sun, clouds and a very good aurora exist but are almost never on screen (VIS-03).
- **Third:** ground everything: baked contact shadows and AO, snow banks at edges, layered snow colour (VIS-05, VIS-06).
- **UI:** 233 different hex colours, 123 font-size values, 134 shadows. There is a style but no design system. Shops show 11-15 px text and 25 px buttons to six-year-olds. Emoji stand in for icons almost everywhere (UI-10 to UI-14).
- **The lodge interior is the quality bar** already in the game. The plan is to bring the town and the nine games up to it.

## How it works today
| Part | Where | Notes |
|---|---|---|
| Renderer, quality tiers, sky, fog, lights, snow, post | `js/core/engine.js` | Tiers at :21 `auto` (pixel ratio up to 1.15, drops to 0.65), `low` (0.8, plain Lambert), `high` (1.5 + 1024 shadow map), `ultra` (bloom chain, MSAA, 2048 shadows; strong GPUs only). **Chromebooks on `auto` get no real shadows, no bloom, no grading.** |
| Time of day | `engine.js:215-236` presets; `:263` full cycle 720 s | morning/day, midday, afternoon, twilight |
| Soft material (rim, fill, sparkle) | `engine.js:679` `E.soft` | Patches Lambert; good base for a ramp shader |
| Town | `js/core/town.js` (4,813 lines) | `CAM_D 11.5, CAM_H 5.4` (:3661), `PLACES` (:50) |
| Houses, trees, props | `js/core/hub.js` `S.house`, `S.cabin`; `assets/models/hero_*.glb` (6) | Everything else is merged primitives with vertex colour |
| Textures | `assets/textures/*.webp` | 6 small tiling textures |
| UI | `index.html`, `css/style.css` (712), `access.css` (1,179), `curriculum.css` (270), `town.css` (142), `js/core/ui.js` (2,887) | Tokens exist only for a few colours and 2 shadows (`style.css:19-39`) |
| Question pictures | `js/core/visuals.js` | Inline SVG, clean and consistent |

Measured cost (draw calls / triangles, `auto`, 1366x768): home gate 179 / 223k; cocoa 130 / 174k; lodge exterior 135 / 189k; other town spots 60-98 / 79-142k; lodge interior 62 / 72k. Games: sled 84 / 182k, cocoa 79 / 145k, skating 66 / 119k, fishing 50 / 68k, snowman 41 / 142k, delivery 41 / 92k, snowball 37 / 91k, studio 31 / 58k, bakery 28 / 60k. **The games have room for more art; the home gate view does not.**

Measured UI (CSS): 568 hex uses, 233 unique; 244 `font-size` uses, 123 unique; 194 `box-shadow`, 134 unique; 170 `border-radius`, 21 unique; 25 different `z-index` values from -1 to 80; 44 lines with `!important`.

---

## Findings: 3D world

### VIS-01 The town front door is hidden behind cream trim
- Type: bug | Priority: P0
- Evidence: `12-close-housefront.jpg`, `03-intro-1.jpg`, `13-door-holly.jpg`, `13-door-candy.jpg`, `13-door-gold.jpg`, `13-door-starry.jpg`. Compare the correct green door in the yard scene, `30-closet-7.jpg`.
- Problem: near the house, the player's door shows as a cream slab with only a green patch at the bottom. All five designs were checked: each shows only its raised parts on cream (Holly a small red patch behind the wreath, Gold and Starry their lower panel, Candy its stripes). Kids pay coins for a door they cannot see. The far version of the house shows the right door, so the door also pops from green to cream as you approach.
- Likely cause (mechanism inferred, not proven): the hinge sits at local z 2.55 with a 0.09-thick leaf (`town.js:3198`, door parts `:2827-2876`), so its face is near z 2.595. The cottage model's `walls_body` (`hub.js:1088`) appears to have a door surround in front of that. Only parts thicker than the leaf poke through.
- Proposal: move the hinge forward (try z 2.64), or cut the panel out of the model's door opening. Move the wreath with it. Screenshot all five doors, open and closed, as a regression check.
- Effort: S

### VIS-02 Midday snow is blown out to pure white
- Type: visual | Priority: P1 (largest single visual win)
- Evidence: share of pixels at luminance 250+ in the middle band of the frame. Town midday: 21% (`10-town-plaza-s.jpg`) to 51% (`10-town-creek.jpg`), typically 25-44%. Same plaza spot: morning 0%, midday 27%, afternoon 0%, twilight 0% (`11-tod-*-plaza.jpg`). `14-quality-low.jpg` looks at least as bright.
- Problem: drifts, banks, footprints and snow texture vanish. Compare the same drift in `11-tod-morning-plaza.jpg` and `11-tod-midday-plaza.jpg`: it disappears. The world looks unfinished, and white glare is tiring on a classroom screen.
- Cause: the midday preset (`engine.js:227`) pairs hemi 0.60 with sun 0.76 on near-white ground, plus `snowShade` lift, with no tone curve except on `ultra`.
- Proposal:
  1. Cap lit snow at about `#EEF4FB` and shaded snow at about `#B9CDEB`. Start with midday `hemi 0.50`, `sun 0.66`; tune until under 2% of pixels reach 250.
  2. Add a cheap soft shoulder inside the material shader (no post pass): `c = c / (1.0 + max(0, c - 0.85) * k)`.
  3. Keep pure white for sparkles, highlights and UI only.
  4. Add the clipping measurement to the screenshot tool as a pass/fail check.
- Effort: S

### VIS-03 The town camera hides the best art: sky, sun and aurora
- Type: visual | Priority: P1
- Evidence: every `10-town-*.jpg` is about 60% ground, with grey mountains filling the top. With a low camera the same world looks far better: `12-close-tree.jpg`, `12-close-pines.jpg`, `12-close-mountains.jpg`. The twilight aurora with stars is the prettiest image in the game (`14-twilight-sky.jpg`) but absent from normal twilight play (`11-tod-twilight-plaza.jpg`).
- Proposal: change `CAM_D/CAM_H` from 11.5/5.4 to about 9.5/3.6 and raise the look point, so the horizon sits near 38% from the top and at least 15% of the frame is sky. Lower the mountain ring 25-35%, or push it back and tint it into the fog. Ease the camera back up near obstacles and at entrances. Test taps on ground: a lower camera compresses distance.
- Effort: M | Depends on: VIS-04

### VIS-04 Pine trees block the player; lamp posts turn ghost-white
- Type: visual, UX | Priority: P1
- Evidence: walking to the cocoa stand by normal pathing, a solid pine fills the foreground and overlaps the kid (`16-town-card2.jpg`). Faded lamp posts read as white poles: `10-town-plaza-s.jpg`, `10-town-home.jpg`. An unfaded post stands beside the kid in `10-town-delivery.jpg`.
- Problem: kids lose their character. Faded lamps look like a rendering fault, because their snow and glow parts stay bright while the post goes transparent.
- Proposal: use screen-door (dither) fade for anything between camera and kid: trees, lamps, arches, ramps. It needs no sorting and stays cheap. Fade whole objects including glow parts. Add a soft silhouette of the kid as a fallback. The current fade list is `fadeStands`, `town.js:3644`.
- Effort: M

### VIS-05 Props float: weak or missing contact shadows
- Type: visual | Priority: P1
- Evidence: signs, arches, fences, benches, rocks and bushes at midday in `10-town-snowman.jpg`, `10-town-sled.jpg`, `10-town-fishing.jpg`. The kid has only a faint blob. `14-quality-high.jpg` shows how much shadows add.
- Proposal: (1) one merged "ground shadow" decal mesh per town chunk: a soft blob under every prop plus a long, soft, blue shadow along the sun for tall ones; one texture, one draw per chunk. (2) Bake vertex AO into every generated prop at build time. (3) A sharper two-part shadow for the kid. (4) Shadow length and tint follow time of day. (5) Optional: one 512 shadow map for the kid and pet only.
- Effort: M

### VIS-06 The ground is large, flat and empty
- Type: visual | Priority: P1
- Evidence: `10-town-creek.jpg`, `10-town-rideshop.jpg`, `10-town-studio.jpg`, `10-town-bakery.jpg`.
- Problem: wide blank fields between small props. No focal path leads the eye, and nothing rewards wandering.
- Proposal: gentle height variation and wind-carved ridges; piled banks along both sides of every road; a painted ground tint (warm in sun, blue in hollows, darker near buildings and trees); instanced clusters of small things (twigs, pine cones, half-buried fences, grass tufts, snow-covered shrubs, animal tracks, sled tracks). Target one point of interest in every 12 m of walking. Use instancing: about 6 extra draw calls.
- Effort: L

### VIS-07 Roads glow at night
- Type: bug, visual | Priority: P1
- Evidence: `11-tod-twilight-street.jpg`, `11-tod-twilight-plaza.jpg`, `14-twilight-street.jpg`: roads stay near-white while snow and plaza go dark.
- Cause: road ribbons use an unlit `MeshBasicMaterial` (`town.js:485`; also `:883`). The plaza uses the lit branch at `:484`.
- Proposal: use the lit soft material for all roads, or multiply their colour by a shared time-of-day uniform. A slight moonlit lift is good, but keep it below lamp-pool brightness.
- Effort: S

### VIS-08 Twilight ground is muddy brown-purple
- Type: visual | Priority: P2
- Evidence: `11-tod-twilight-*.jpg`. Snow turns dull plum next to a rich blue sky. Lamp pools are small and few.
- Proposal: shift moonlit snow to blue (`#5F7FC4` lit, `#2E3F7A` shaded). Reduce the orange sun colour's effect on snow. Double the lamp-pool radius, add warm window spill in front of each house, and make tree lights tint nearby snow. This should be the "wow" time of day.
- Effort: S

### VIS-09 Afternoon is flat
- Type: visual | Priority: P2
- Evidence: `11-tod-afternoon-*.jpg`: grey-pink snow, no visible long shadows, no sunset in frame.
- Proposal: long blue shadows (VIS-05), peach light on sun-facing sides only, sunset band visible (VIS-03).
- Effort: S

### VIS-10 The plaza paving is the noisiest thing on screen
- Type: visual | Priority: P2
- Evidence: `10-town-plaza-n.jpg`, `10-town-plaza-s.jpg`, `12-close-lamp.jpg`. High-contrast navy grout and cream/grey tiles compete with the tree, and the edges look jagged and doubled up close.
- Proposal: cut grout contrast by about 60%, use 3 near values of stone, cover 40% with snow patches heavier at the rim, and add a clean compass or snowflake medallion around the tree. Check mipmaps and anisotropy 4.
- Effort: S

### VIS-11 Road texture looks smeared and repeated
- Type: visual | Priority: P2
- Evidence: `12-close-pathedge.jpg`, `10-town-home.jpg`. White wavy ruts look like doodled lines; round translucent blobs overlap; the road ends in a hard cut at the plaza; the right-hand road edge at the crossroads in `10-town-home.jpg` is a jagged torn strip.
- Proposal: repaint as packed snow with two soft ruts and occasional exposed cobbles. Add bank geometry at the edges and a proper junction piece.
- Effort: M

### VIS-12 The village tree is nearly all white
- Type: visual | Priority: P2
- Evidence: `10-town-plaza-s.jpg`, `12-close-tree.jpg` at midday; good at twilight, `14-twilight-sky.jpg`.
- Problem: the town's main landmark merges with white snow and grey mountains. The hard green zig-zag skirts look like paper.
- Proposal: 65% deep green, 35% snow on upper surfaces; bigger baubles in 4 colours; thicker garland; keep the star glow. Remove the daytime white halo around the outline.
- Effort: S

### VIS-13 Two different pine styles, and faceted snow clumps on bare trees
- Type: visual | Priority: P2
- Evidence: jagged leaf-skirt pines beside smooth cone pines in `10-town-sled.jpg` and `10-town-fishing.jpg`; grey blob-topped trees in `10-town-cocoa.jpg`; a huge half-transparent clump on the lens in `10-town-snowman.jpg`.
- Proposal: one tree family (3 pines, 2 bare trees, 1 birch) with rounded, layered boughs, snow caps, baked gradient (dark at trunk, light at tips), plus matching low-detail versions with the same silhouette. Slight wind sway in the vertex shader.
- Effort: M

### VIS-14 Bushes look like green rocks
- Type: visual | Priority: P3
- Evidence: `12-close-creek.jpg`, `10-town-skating.jpg`: faceted green lumps with white polygon patches.
- Proposal: rounded cluster of 5-7 blobs, snow cap on top, red berries.
- Effort: S

### VIS-15 Mountains are smooth grey cones
- Type: visual | Priority: P2
- Evidence: `12-close-mountains.jpg`, all town shots. In play they read as a grey wall and make midday feel overcast.
- Proposal: 2 or 3 painted silhouette layers with crisp ridge lines, snow on lit faces, blue atmospheric tint per layer, and tiny tree lines at the base. Can be one curved strip mesh with a 1024x256 texture, which is cheaper than today.
- Effort: M

### VIS-16 Clouds look like cotton worms
- Type: visual | Priority: P3
- Evidence: `12-close-mountains.jpg`, `40-delivery-0.jpg`, `01-title-empty.jpg`: rows of equal puffs with a yellow edge.
- Proposal: 4 painted cloud shapes with flat bases, varied size, soft lower shadow, very slow drift.
- Effort: S

### VIS-17 The creek and ponds are barely visible
- Type: visual | Priority: P2
- Evidence: `10-town-creek.jpg`, `12-close-creek.jpg`: a pale blue smear with a sharp, angular white polygon overlapping it. Kids are asked to jump this creek for a goal.
- Proposal: raised snow banks, a clear ice edge, darker teal centre, moving highlight lines, a few stones, and a cheap fake reflection (sky gradient by view angle).
- Effort: M

### VIS-18 Game entrances are small and look alike
- Type: visual, UX | Priority: P1
- Evidence: eight of nine entrances use the same arch or hut, wooden sign and "PLAY!" pill (`10-town-*.jpg`). At normal distance signs are unreadable and "PLAY!" is about 8 px tall (`10-town-home.jpg`, `03-intro-5.jpg`). "Snowmobile Rally" is an arch in a field with one red box (`10-town-delivery.jpg`).
- Proposal: give each game a landmark that a non-reader can recognise from across town: giant snowball with goggles, giant top hat and carrot, ski-lift tower, fish-shaped hut, oversized steaming mug, big skate over the rink, giant headphones, snowmobile garage with flags, gingerbread house with cookie chimney. Hide the "PLAY!" pill beyond 25 m and show a larger floating icon instead.
- Effort: L

### VIS-19 Neighbour houses are near-copies
- Type: visual | Priority: P2
- Evidence: `12-close-pines.jpg`, `10-town-plaza-s.jpg`. Saturated purple and magenta walls look flat, with no texture or AO.
- Proposal: three body types, each with its own porch, roof pitch and chimney. Calmer wall palette (barn red, navy, sage, mustard, cream, slate). Needed anyway for 10 multiplayer lots (requirement C3), where decorations must read from the street.
- Effort: M

### VIS-20 The player's yard is sparse
- Type: visual | Priority: P2
- Evidence: `03-intro-2.jpg`, `12-close-housefront.jpg`. The porch uses diamond-shaped light beads; a thin dark line and a floating beam cross the gable (`03-intro-1.jpg`); the plain blue mailbox is a box with a skewed lid.
- Proposal: rounded glowing bulbs on a sagging wire, porch AO, path edging, readable empty "decorate here" spots (a glowing outline rather than plain gold rings), an animated mailbox. Remove or attach the gable beam.
- Effort: M

### VIS-21 Ramps look like loose orange boards
- Type: visual | Priority: P3
- Evidence: `10-town-snowball.jpg`, `10-town-bakery.jpg`, `12-close-pines.jpg`. Unsnowed orange tiles, green arrows and a grey side block clash with the scene, and one ramp sits directly in front of the Snowball Fight arch.
- Proposal: packed-snow ramps with wooden edges and blue-painted chevrons. Move the one at Snowball Fight.
- Effort: S

### VIS-22 Snowflakes look like grey bubbles
- Type: visual | Priority: P2
- Evidence: large translucent discs in `14-quality-high.jpg`, `11-tod-twilight-plaza.jpg`, `40-studio-0.jpg`. Flakes also appear in front of the camera in the roofed bakery and studio scenes.
- Proposal: three layers: tiny far dots, medium soft flakes, and very few near flakes using a real flake sprite with a size cap of about 14 px. No flakes inside roofed sets except behind windows.
- Effort: S

### VIS-23 Lighting and exposure differ between scenes
- Type: visual | Priority: P1
- Evidence: title and snowball fight have good blue-shaded snow (`01-title-empty.jpg`, `40-snowball-0.jpg`); town midday is blown out; skating ice is almost pure white (`40-skating-0.jpg`); delivery and studio snow is grey-beige (`40-delivery-0.jpg`, `40-studio-0.jpg`).
- Proposal: one lighting contract for all scenes: fixed snow values, sky, key light angle and shadow tint. Games may change mood only through named presets. The snowball fight look is the outdoor reference; the lodge is the indoor reference.
- Effort: M | Depends on: VIS-02

### VIS-24 Skating rink: white ice, no material
- Type: visual | Priority: P1
- Evidence: `40-skating-0.jpg`, `40-skating-2.jpg`. The centre is clipped white; the ice gates and small kid have weak contrast. The far answer gate sits directly under the question banner and is partly covered.
- Proposal: blue-teal ice with skate scratches, a soft fake reflection of trees and lights, a painted snowflake centre and edge vignette. Lower the camera a little and move the far gate clear of the banner.
- Effort: M

### VIS-25 Fishing: the fish are nearly invisible
- Type: visual, UX | Priority: P1
- Evidence: `40-fishing-1.jpg`, `40-fishing-4.jpg`. Pale ghost fish under pale ice; only the number tags show.
- Proposal: darker, saturated fish silhouettes with a bright rim and trailing bubbles, coloured to match their tags, 1.5x larger. Darken the water under the ice. Tie the line, hook and hole together as the clear focal point.
- Effort: S

### VIS-26 Sled Hill and Snowmobile Rally: empty slope, far signs
- Type: visual | Priority: P2
- Evidence: `40-sled-2.jpg`, `40-delivery-2.jpg`. Broad pale slope with wavy lines; the kid is small; answer signs start tiny on the horizon (`40-sled-4.jpg`). Both games look like the same scene. The rally start is a bare plain (`40-delivery-0.jpg`).
- Proposal: carve a clear course with banked walls, trees close to the edge for speed, snow spray, speed lines and a slightly wider field of view at speed. Show answers in the banner as coloured lane chips as well as on the signs. Give the rally a village-road identity (houses, mailboxes, bridges, lanterns).
- Effort: L

### VIS-27 Snowball Fight: good light, weak stage
- Type: visual | Priority: P2
- Evidence: `40-snowball-0.jpg`. No opponents are visible during building; the build spots are floating green UI circles.
- Proposal: ghost ice-block outlines on the ground instead of plus buttons, rival kids peeking over their wall, team-coloured flags and forts, and impact splats that stay on walls.
- Effort: M

### VIS-28 Snowman Workshop: large empty foreground
- Type: visual | Priority: P2
- Evidence: `40-snowman-0.jpg`. The bottom third is blank snow; the workbench and parts are small and far away; the request card is tiny in the corner.
- Proposal: move the camera in, set the podium as the centrepiece, bring the parts bench to the foreground, leave visible roll tracks, and show the request as a picture on an easel.
- Effort: M

### VIS-29 Bakery: strong idea, covered by the UI
- Type: visual, UX | Priority: P1
- Evidence: `40-bakery-0.jpg`, `40-bakery-1.jpg`. The sign is cut off behind the status chips. The question card covers the counter and cookie, the thing the child is making. The oven fire is a flat yellow square.
- Proposal: reframe so the counter sits in the top half; dock the question at the side or make it an order ticket; lower the sign; animate the fire and glow; add flour, trays, jars and steam.
- Effort: M

### VIS-30 Beat Studio looks unfinished
- Type: visual | Priority: P1
- Evidence: `40-studio-0.jpg`. A mostly empty open cabin with one tiny keyboard and a drum. It opens straight into questions.
- Proposal: a real little stage: coloured spotlights (additive cones), speakers that pulse to the beat, large instruments, an animal audience, a light-up floor and record posters.
- Effort: M

### VIS-31 Cocoa Stand is the best game scene
- Type: visual | Priority: P3
- Evidence: `40-cocoa-2.jpg`. Clear focal point, warm against cool, answers built into the world. Remaining flaws: oversized jagged pines press on the stand, the chalkboard lettering is heavy and hard to read, and the customers' emoji portrait ("Kai") does not match the character.
- Proposal: soften and push back the pines, use the reading font on the board, use rendered portraits.
- Effort: S

### VIS-32 Lodge interior: keep, and polish
- Type: visual | Priority: P3
- Evidence: `31-lodge.jpg`. Best lighting in the game. Flaws: sign lettering is hard to read; "Outside" is cut by a post; signs on both edges are cropped; the kid is dark against the rug; several areas repeat the same small round rug; a dark roof beam crosses the top.
- Proposal: cream lettering in the UI font, larger icons on signs, a rim light on the kid, fireplace flicker on nearby surfaces, a slightly higher camera.
- Effort: S

### VIS-33 The lodge has two names
- Type: content | Priority: P2
- Evidence: "Winter Lodge" on the building (`10-town-rideshop.jpg`) and map (`20-map.jpg`); "Timber Lodge" in the rides menu, closet, yard dialog and voice line (`20-rides.jpg`, `30-closet-1.jpg`, `20-yardspot.jpg`).
- Proposal: pick one. "Timber Lodge" is used more.
- Effort: S

### VIS-34 Materials look the same
- Type: visual | Priority: P2
- Evidence: snow, wood, metal, ice and cloth respond to light almost alike in `12-close-lodge.jpg` and `12-close-lamp.jpg`.
- Proposal: a small set of named materials using one shared shader: snow (soft ramp, blue shade, sparkle), wood (grain, dark edges), ice (view-angle tint, sharp highlight), metal (matcap), cloth (fuzzy rim), glow. One 256 matcap atlas covers metal, ice and glass.
- Effort: M

### VIS-35 Exterior roofs are plain slabs
- Type: visual | Priority: P3
- Evidence: Snowman and Sled huts in `10-town-snowman.jpg`, `10-town-sled.jpg`, `11-tod-morning-street.jpg`: bare walls and flat cream roofs with no snow thickness when seen from the side or back.
- Proposal: rounded snow caps with overhang and icicles; add side windows.
- Effort: S

### VIS-36 Status rings on the ground are thin and pale
- Type: visual, UX | Priority: P3
- Evidence: `10-town-snowball.jpg`, `10-town-skating.jpg`: washed-out ellipses.
- Proposal: a filled, gently pulsing snow-melt circle with the game's icon in it.
- Effort: S | Depends on: VIS-02

---

## Findings: interface

### UI-01 The Next button and explanation are cut off on a normal Chromebook window
- Type: bug, UX | Priority: P0
- Evidence: `61-q-wrong-1366x625.jpg`. Measured with a wrong answer on a ten-frame question:

| Window height | Card bottom | Next button | Hidden |
|---|---|---|---|
| 585 | 571 | 538-608 | 37 px |
| 625 | 611 | 563-633 | 22 px |
| 657 | 643 | 583-653 | about 10 px |
| 700 | 686 | 611-681 | none |

- Problem: 1366x768 is the *screen*. Chrome's tabs and address bar plus the ChromeOS shelf leave roughly 600-660 px (estimate; confirm on a device). The explanation, the part that teaches, is what gets clipped. The card can scroll, but nothing shows that.
- Cause: `.qcard{ max-height:62vh; overflow:auto }` (`style.css:244`) against a fixed-height picture, 84 px answers and a footer of at least 56-76 px (`style.css:270`, `curriculum.css:107`).
- Proposal: make the card a grid (header, flexible picture, answers, footer). Pin the footer. Let only the picture shrink. Allow up to `min(86dvh, 720px)`. **Make 1366x600 the design size for every screen** and add automated "nothing clipped" checks at 1366x600, 1280x585, 1024x768 and 768x1024.
- Effort: M

### UI-02 Portrait tablets lose Map and Jump
- Type: bug | Priority: P1
- Evidence: `60-hub-768x1024.jpg`: the bottom bar runs off the right edge. The closet panel hides the character at the same size (`60-closet-768x1024.jpg`). Map labels overlap (`60-map-768x1024.jpg`).
- Proposal: under 900 px wide, use icon-only buttons with labels below and move clothes and goals into one menu. Re-centre the kid above the closet panel.
- Effort: S

### UI-03 Very small windows break
- Type: bug | Priority: P2
- Evidence: 853x390 (about what strong browser zoom gives): answers cut in half (`60-q-853x390.jpg`), map unreadable (`60-map-853x390.jpg`), Map button clipped (`60-hub-853x390.jpg`).
- Proposal: a "short" layout with question left and answers right. The game should lay out from a scale variable, not from raw pixels.
- Effort: M | Depends on: UI-01

### UI-04 Large screens get tiny controls
- Type: visual | Priority: P2
- Evidence: `60-hub-1920x1080.jpg`, `60-q-1920x1080.jpg`. The question card is capped at 1000 px and the HUD barely grows, so on a projector everything is small.
- Proposal: a UI scale of about `clamp(0.85, min(vw/1366, vh/640), 1.6)` applied through tokens.
- Effort: M | Depends on: UI-10

### UI-05 The whiteboard gives an 82 px strip
- Type: UX | Priority: P0 (requirements A6, A8)
- Evidence: canvas measured at 922x82 px in a 1366x625 window, including the question title. At that size it also covers the question card's title (`61-board-1366x625.jpg`). At 768 high it is still a thin strip (`52-whiteboard.jpg`). Its question text is stretched. The "Board" button is small (`40-fishing-1.jpg`: 103x44).
- Proposal: full-screen board. Question and picture across the top, answers as large buttons on the right or bottom, work area at least 60% of the screen. Tools: pen, eraser, text, stamps (ten-frame, number line), undo, clear, each 56 px with icons. Work stays visible after answering. Whiteboard logic belongs to the whiteboard agent; this is the layout spec.
- Effort: L

### UI-10 No real design system
- Type: architecture, visual | Priority: P1
- Evidence: counts in "How it works today". Buttons alone come as `.btn`, `.btn.small`, `.icon-btn`, `.opt`, `.tab`, `.pet-var-btn`, `.town-btn`, `.turn-btn`, `.game-btn`, each with its own sizes and shadows.
- Proposal: the token set and component list in "UI design system" below. Rebuild screens on it one at a time; then delete the old rules.
- Effort: L

### UI-11 Text too small for young readers
- Type: UX | Priority: P1
- Evidence (measured at 1366x768): closet tabs 14.8 px, item labels 15.7, face labels 13.7, "Lodge" lock tag 11, ride tags 14.3, lesson pills 15, HUD chip labels 16.4. Goals and shop descriptions look about the same or smaller (`20-goals.jpg`, `30-closet-1.jpg`; not measured).
- Proposal: minimum 18 px for anything a child must read, 22 px body for grades 1-2, 28+ px for questions. If it does not fit, cut words. Item descriptions become a speaker button.
- Effort: M

### UI-12 Touch targets below 48 px
- Type: UX | Priority: P1
- Evidence (measured): pet and suit variants 25 px tall, colour swatches 36-41 px, closet tabs 46, turn buttons 46, "hear answer" 40x40 inside the answer button, town direction pins 31x31, pet name box 33, Adopt button 40, banner Board button 44, settings buttons 44.
- Problem: the 40 px speaker sits inside the answer button, so a small miss submits an answer.
- Proposal: 56 px minimum for kids (64 for primary actions), 48 for teacher screens, 12 px gaps. Move "hear answer" to a separate strip under each answer, or read on first tap and confirm on second for grades 1-2 (teacher option).
- Effort: M

### UI-13 Contrast failures
- Type: UX, accessibility | Priority: P1
- Evidence (computed from CSS colours; AA needs 4.5 for normal text, 3.0 for large):

| Pair | Ratio |
|---|---|
| White on green button, middle `#2f9a5f` | 3.55 |
| White on green button, top `#5fd08d` | 1.93 |
| White on red button, top `#ff7b7f` | 2.50 |
| White on red button, middle | 4.52 |
| "Not quite" grey `#8a94a6` on card | 2.94 |
| Green text `#2f8a57` on card | 4.13 |
| Red text `#d93a48` on card | 4.34 |
| Placeholder and "Tap your answer" (approx.) | 3.5 |
| Ink on card | 13.4 (good) |
| Ink on yellow | 9.5 (good) |

- Proposal: darker flat green `#1F7A48` and red `#C22A3A` under white text, with gloss only on the top edge. Raise miss grey to `#5C677D`.
- Effort: S

### UI-14 Emoji used as icons nearly everywhere
- Type: visual | Priority: P1
- Evidence (emoji characters per file, comments included, so slightly high): `ela.js` 313, `ui.js` 130, `town.js` 55, `bakery.js` 40, `cocoa.js` 34, `achievements.js` 32, `kid.js` 30, `snowman.js` 30, `studio.js` 19, `lodge.js` 18, `sled.js` 16, `snowball.js` 16, `index.html` 15, `skating.js` 13, `access.js` 11, `delivery.js` 11, `rides.js` 11, `pets.js` 10, `audio.js` 10.
- Where kids see them: town bar (clothes, walk, emote, goals, jump, map), all game HUD chips, map spots, game signs, Brain Boost tiles, emote wheel and shop, goals list, pet shop, grade/subject picker, shop icons, customers' portraits, whiteboard button.
- Problem: they change per operating system, clash with the ink-outline style (the Jump icon is a grey square arrow), and some do not mean what they should (owl breeds, "Purr-fect Pal").
- Proposal: a custom set of about 90 SVG icons in the house style (3 px ink line, 2-tone fill, 48 grid), shipped as one sprite. Start with the 40 that appear in the HUD, map, dock and goals. Use rendered thumbnails of the real 3D item for pets, doors and rides. ELA word pictures (221 distinct) can move later, or use one bundled emoji font subset so they at least look identical everywhere.
- Effort: L (first 40: M)

### UI-15 Shops are dense and text-led
- Type: UX | Priority: P1
- Evidence: `30-closet-1.jpg`, `30-closet-6.jpg`, `30-closet-8.jpg`, `30-closet-9.jpg`. Each pet card holds a picture, title, two-line description, 3-5 colour chips, a name box, boy/girl chips, a price and Adopt. Ten equal tabs run across the top. Pet pictures are about 40 px.
- Proposal: a big-picture grid (at least 150 px tiles: picture, price, lock or tick). Tapping an item shows it on the character with one large Buy or Wear button. Colour and name come after adoption, as a small celebration. Group tabs into Me, Clothes, Pets, Rides, Home with icons.
- Effort: L

### UI-16 Closet shows items it cannot sell
- Type: UX | Priority: P2
- Evidence: 10 of 14 jackets carry a tiny "Lodge" tag (`30-closet-0.jpg`); suits say "Buy in Timber Lodge" (`30-closet-1.jpg`), yet rides and pets can be bought from the closet (`30-closet-6.jpg`, `30-closet-7.jpg`).
- Proposal: one rule. Either everything is buyable in both places, or the closet shows only owned items plus one "Visit the Lodge" tile.
- Effort: S

### UI-17 Section labels collide with cards in the creator
- Type: visual | Priority: P2
- Evidence: `02-create-7.jpg`, `03-first-hub.jpg`: the selected frame overlaps "Scarf" and "Backpack"; "Eye color" and "Eyebrows" are clipped by swatches (`02-create-5.jpg`); "I am a" is squeezed against the Boy card (`02-create-4.jpg`).
- Proposal: 12 px between label and row. Draw selection inside the tile.
- Effort: S

### UI-18 The creator shows two competing navigations
- Type: UX | Priority: P2
- Evidence: `02-create-1.jpg`: step chips (Name, Grade, Look) sit directly above seven tabs that begin with the same words.
- Proposal: first run is five full-screen picture steps with one choice each: Name, Skin and hair, Jacket colour, Hat, Done. Everything else waits for the closet.
- Effort: M

### UI-19 Creator content is cut without a scroll cue
- Type: UX | Priority: P2
- Evidence: skin tones half hidden (`02-create-4.jpg`), backpacks and boots clipped (`02-create-6.jpg`, `02-create-7.jpg`).
- Proposal: size rows to fit; if scrolling remains, add a bouncing arrow and an edge fade.
- Effort: S

### UI-20 Thumbnails do not match the child's outfit
- Type: visual | Priority: P3
- Evidence: Extras thumbnails show a grey jacket while the kid wears pink (`03-first-hub.jpg`); closet jackets are grey (`30-closet-0.jpg`). Hair thumbnails do use the child's colours.
- Proposal: render every thumbnail with the current look.
- Effort: M

### UI-21 The turn bar covers the feet, and shows key names
- Type: visual | Priority: P3
- Evidence: `02-create-7.jpg`: "Turn (A / D)" overlaps the boots while the child is choosing boots.
- Proposal: drag the character to turn, with two round arrows beside it. Show key hints only after a key press.
- Effort: S

### UI-22 Boy and Girl cards are almost identical
- Type: UX | Priority: P3
- Evidence: `02-create-4.jpg`.
- Proposal: owner decision. Suggest replacing it with a body or hairstyle choice so all items stay open to everyone.
- Effort: S

### UI-23 No loading screen
- Type: UX | Priority: P2
- Evidence: `00-load-early.jpg`: house and kid with a Teacher button but no title card. On slow Wi-Fi the child sees an unexplained partial screen (longer slow-network states not tested). The only failure state is a plain text box (`index.html` `#noThree`).
- Proposal: an instant inline-SVG splash with the logo and a filling snow globe, then a cross-fade to the title. Friendly illustrated error with one Retry button.
- Effort: S

### UI-24 The title's strongest button is "New player"
- Type: UX | Priority: P2
- Evidence: `01-title-13players.jpg`. Red draws the eye, so returning children may create duplicates. With 13 players only 3.5 rows show and the last is cut in half. The card's snow edge is clipped at the top.
- Proposal: larger player portraits, last player first with a big Play button, New player as a quieter "+" tile. Google sign-in (requirement C1) will replace most of this screen, so design the two together.
- Effort: M

### UI-25 Too many controls in town
- Type: UX | Priority: P1
- Evidence: `10-town-home.jpg`: 5 top items, 6 bottom buttons and up to 6 direction pins, about 17 controls. The pins are 31 px dark circles with tiny art nobody will decode.
- Proposal: keep Map, Emote and Jump as large round buttons; fold clothes, ride and goals into the player portrait. Replace pins with one arrow to the current goal. Let the rest of the dock fade while walking.
- Effort: M

### UI-26 Direction pins and modals blur the live 3D canvas
- Type: perf | Priority: P2
- Evidence: `backdrop-filter: blur` on every `.town-pin` (`town.css:36`), map (`town.css:58`), yard dialog (`town.css:108`), `style.css:645`, `access.css:371`.
- Problem: blurring a canvas that redraws every frame is expensive on integrated graphics (cost not measured here).
- Proposal: remove it from the pins; use a flat dim, or a single frozen blurred snapshot, for modals. Pass to the performance agent to measure.
- Effort: S

### UI-27 The map is pale and crowded
- Type: visual | Priority: P2
- Evidence: `20-map.jpg`: faint grey-blue art, with bold badges on all ten places. "New!" on everything means nothing. Sled, Rally and Bakery labels crowd each other. "Town Square" and "Gazebo" are tiny. `20-map.jpg` uses about two-thirds of the width.
- Proposal: an illustrated picture map with small painted landmarks matching VIS-18, one highlighted suggestion, and "New" only until first visit and for at most two places.
- Effort: M

### UI-28 Goals panel is a wall of small text
- Type: UX | Priority: P2
- Evidence: `20-goals.jpg`: 20 rows of puns ("Chillin' Like a Villain") with 0/1 pills. Content is cut at the bottom. Mostly unusable for a grade 1 reader.
- Proposal: a sticker book. Large picture stickers in grey that fill with colour, tap to hear, three suggested goals at the top.
- Effort: M

### UI-29 Brain Boost is a sudden full stop
- Type: UX | Priority: P2
- Evidence: `20-brainboost.jpg`, `20-brainboost-retry.jpg`: nine equal tiles, one orphaned on the last row, long instructions. "Oops! You left early" is a mild scolding.
- Proposal: Offer three large choices with pictures, picked for variety, plus "Surprise me". Friendly wording: "Pick a game to finish." Give a 30-second warning with a character.
- Effort: S

### UI-30 Question card: small numbers in pictures, plain fractions
- Type: UX | Priority: P2
- Evidence: side labels "4" and "6" on the area grid are tiny (`50-q-m3_area.jpg`) and missing in another draw (`52-whiteboard.jpg`); "+2" hops and tick labels are small (`50-q-m2_skip.jpg`); "1/2 = ?/8" is shown as small inline text with no picture (`50-q-m4_fracEquiv.jpg`) and "Compare 1/6 and 3/6" repeats inline fractions; clock numbers are small (`50-q-m1_time.jpg`).
- Proposal: 20 px minimum for labels after scaling, stacked fractions in titles, larger pictures once UI-01 frees space.
- Effort: M

### UI-31 Coins do not look like real coins
- Type: content | Priority: P2
- Evidence: `50-q-m1_coins.jpg`: discs with the value printed on them, so coin recognition is not practised.
- Proposal: stylised but recognisable coin faces; value labels only as a hint. Check against the standard with the curriculum agent.
- Effort: M

### UI-32 Right-answer feedback is quiet
- Type: UX | Priority: P2
- Evidence: `51-q-correct.jpg`: small tick and "Yes!" in the corner. Confetti exists in code (`questions.js:530`) but was not visible 0.3 s after answering.
- Proposal: the picture completes the sum, the answer pops, the kid cheers in view, and coins or stars fly to the counter. Vary the praise. Keep it under 1.2 s.
- Effort: S

### UI-33 Wrong-answer feedback is good, but the grey cross repeats
- Type: UX | Priority: P3
- Evidence: `51-q-answered-a.jpg`: calm grey, right answer shown, reason given. Good. Two crosses and faded text make it slightly heavy, and it wraps to two lines at the footer (`51-q-answered-c.jpg`).
- Proposal: drop the footer cross, turn the explanation into the main message, animate the ten-frame to show the strategy.
- Effort: S

### UI-34 Results screen is generic
- Type: UX | Priority: P2
- Evidence: `41-results-snowball.jpg`, `41-results-fishing.jpg`: same card for all games. Leftover build buttons show behind it in the snowball fight. Captured by ending games from code, so the lines of text are mine.
- Proposal: show what the child made or did (the snowman, cookie box, catch), stars, coins flying to the counter, progress toward the next goal, then "Play again" and "Back to town". Hide in-game UI first.
- Effort: M

### UI-35 Rewards elsewhere have no moment
- Type: UX | Priority: P2
- Evidence: a buy or save shows a small dark pill, "Looking good!" (`20-toast.jpg`). The toast style (navy with gold) matches no other component.
- Proposal: one shared reward sequence: item spins in on a snow burst, short sound, "Put it on" button. Use the card style for toasts.
- Effort: M

### UI-36 Extra "Do you want to…?" steps
- Type: UX | Priority: P3
- Evidence: `16-town-card.jpg` ("Do you want to play Hot Cocoa Stand?") and a centred dialog for every lodge corner (`31-lodge-suits.jpg`).
- Proposal: keep the compact card, replace the sentence with a big play arrow and picture, and open lodge corners directly with an easy Back.
- Effort: S

### UI-37 Players see their question level
- Type: UX, content | Priority: P1 (requirement C2)
- Evidence: "Grade 1 · Both" in the town HUD (`10-town-home.jpg`), grade on the title list, and "IN 3.M.6 / Grades 3-4" on the refresher lesson (`20-remediation.jpg`).
- Proposal: the HUD chip shows the appearance grade only and is not a button. Remove standard and grade pills from lessons.
- Effort: S

### UI-38 Refresher lesson is text-heavy and clipped
- Type: UX | Priority: P2
- Evidence: `20-remediation.jpg`: three columns' worth of text, the example cut at the bottom.
- Proposal: one idea per page, a large animated picture, narration, Next.
- Effort: M

### UI-39 Teacher settings is a 3,850 px scroll
- Type: UX | Priority: P2
- Evidence: `20-settings-1.jpg` to `20-settings-5.jpg`, `20-settings-end.jpg`. A webhook box is the second thing teachers see; Delete sits beside Show with the same style; the on state is only a green tint.
- Proposal: do not polish it. Move it to the web dashboard (requirement C2) with side navigation. Until then: reorder, collapse sections, separate Delete.
- Effort: S now, L in dashboard work

### UI-40 Stacked dialogs
- Type: UX | Priority: P3
- Evidence: Accessibility opens on top of Teacher settings with two close buttons and two Done buttons visible (`20-access.jpg`). In my test a shop prompt also stayed on top of an open shop (`31-lodge-rides.jpg`), but I triggered that from code, so it may not occur in play.
- Proposal: one dialog layer that replaces rather than stacks, and a six-step z-index scale.
- Effort: M

### UI-41 Dialog buttons and the PIN pad
- Type: visual | Priority: P3
- Evidence: `20-confirm.jpg`: small "Keep playing", large red "Leave", so the unsafe choice is the strongest. `20-grade-pin.jpg`: the 0 key is off-centre.
- Proposal: make the safe choice big and green. Standard keypad layout.
- Effort: S

### UI-42 Sound popover
- Type: UX | Priority: P3
- Evidence: `20-sound.jpg`: percentages, thin sliders, the same speaker icon for Music and Effects, "Best voice" with small arrows.
- Proposal: note and bell icons, 5-step chunky sliders, no numbers, face icons for voices.
- Effort: S

### UI-43 HUD chips need reading and are placed far from the action
- Type: UX | Priority: P2
- Evidence: `40-cocoa-2.jpg` (served, tips, clock), `40-skating-2.jpg` (Round, Stars, Right), `40-sled-2.jpg` (snowflake 0). Meanings differ per game, and total coins are always shown as well.
- Proposal: one progress track for "how far through" (filled dots or a trail) and one score. Hide total coins during games.
- Effort: M

### UI-44 Banner placement hides content
- Type: visual | Priority: P2
- Evidence: covers the far skating gate (`40-skating-2.jpg`), the bakery sign (`40-bakery-0.jpg`) and the fishing hut (`40-fishing-1.jpg`). Its replay icon differs from the speaker icon used on cards.
- Proposal: reserve the top 130 px in every game camera. Use the speaker icon everywhere.
- Effort: S

### UI-45 Motion is thin and inconsistent
- Type: visual | Priority: P2
- Evidence (code): buttons share a good 90 ms press; some panels rise in, but a search of the CSS and `ui.js` found no exit animations, and the screen change is one 0.4 s white fade (`style.css`, `#fade`). Not judged in real time.
- Proposal: the motion spec below, with a themed snow-swirl wipe between places.
- Effort: M

### UI-46 Sled start screen
- Type: UX | Priority: P3
- Evidence: `40-sled-0.jpg`: slope buttons cover the kid's board; the red selected slope reads as "stop" beside a green Go.
- Proposal: three picture cards for slopes above a single Go button.
- Effort: S

### UI-47 Yard decorating uses a list instead of the yard
- Type: UX | Priority: P2
- Evidence: `20-yardspot.jpg`: tiny cards, a snowflake as "Clear Spot", and the yard blurred out while choosing.
- Proposal: keep the yard visible, show items in a bottom tray, preview live on tap.
- Effort: M

### UI-48 First 60 seconds, as a six-year-old sees it
- Type: UX | Priority: P1
- Evidence: `01-title-empty.jpg` to `03-intro-5.jpg`.
  1. The title asks them to read "No players yet. Tap 'New player' to get dressed for the snow!"
  2. A keyboard appears, ordered A to Z, which does not match the Chromebook's keys.
  3. Then seven tabs of choices.
  4. A nice walk out of the front door.
  5. A wide white field, distant unreadable signs, and "Tap the snow to walk!".
  Nothing says what to do or why.
- Proposal: a guide character (a snowman or fox) speaks and points. First run: pick a look in five taps, walk out, follow sparkling footprints to one nearby game, play 30 seconds, earn a first reward, put it on or place it in the yard. Then the map opens.
- Effort: L

---

## Bigger proposals

### A. Art direction: "Storybook Clay Winter"
Soft, rounded, slightly chunky shapes like painted clay miniatures; warm light in a cool world; baked gradients doing the work of expensive lighting. It fits what exists (soft kid, rounded lodge, sticker UI) and runs on weak GPUs.

| Option | Look | Chromebook cost | Fit | Verdict |
|---|---|---|---|---|
| Stylised clay with baked gradient and AO | Warm, premium, timeless | Lowest | Closest to the kid and lodge | **Recommended** |
| Cel shading with outlines | Bold, matches UI ink | Outlines nearly double geometry draws | Would need the kid reworked | Use outline only for highlighted objects |
| Realistic PBR | Detailed | Too heavy | Clashes with UI | No |
| Flat low-poly | Cheap | Lowest | Generic look | No |

Rules: snow never above `#EEF4FB` or below `#8FA9D6` by day; one warm focal point per view; three value groups (dark trees, mid buildings, light snow); saturated colour reserved for things you can use; no sharp facets on anything touchable.

Palette: snow light `#EEF4FB`, snow shade `#B9CDEB`, deep shade `#8FA9D6`, sky `#5AA7EE` to `#D8EAFB`, pine `#1F5A48`, pine light `#3F8F6B`, barn red `#C1443F`, timber `#8A5A3A`, window glow `#FFC766`, night blue `#1B2A5C`.

### B. Lighting and effects stack by budget
| Step | Method | Tier |
|---|---|---|
| Vertex AO and gradients | Baked at build time | All |
| Ramp lighting (3 soft bands, blue shade) | In the shared material | All |
| Soft highlight shoulder and colour grade | In the material shader; per-time-of-day colour multiply | All |
| Contact and sun shadows | Merged decals | All |
| Fake bloom | Additive glow sprites on lamps, windows, stars | All |
| Vignette | Existing CSS layer | All (off on Fastest) |
| Kid and pet shadow | One 512 map | Auto and up, if measured affordable |
| Real shadows, bloom, true LUT pass | Existing chain | High / Ultra |

Avoid SSAO, depth of field, planar reflections and full-screen passes on Chromebooks. Suggested scene budgets, to confirm with the performance agent: town at or below 120 draws and 150k triangles; games at or below 80 and 120k.

### C. Asset pipeline
- **C1. Keep generating in browser code:** no downloads, but quality stays limited and start-up CPU grows.
- **C2. Move props to Blender-scripted GLB with baked vertex AO and one shared atlas (recommended).** `tools/gen_models.py` and six GLB files prove the path. Estimated 40-60 props in about 2-3 MB compressed (estimate). Load per scene.
- **C3. Buy or adopt an asset kit:** fastest, but style match and licence must be checked.

### D. Environment upgrades by area
| Area | Upgrade |
|---|---|
| Plaza | Tree as hero, benches round a fire with sitting animals, market stalls, snowflake paving |
| Home street | Varied houses, hedges, lit paths, mailboxes, decorated yards visible from the road |
| Creek | Banks, ice, stepping stones, a small frozen waterfall |
| Woods edge | Dense tree wall, owl, deer tracks, hidden lanterns |
| Sled Hill | Working lift, course gates, cheering snowmen |
| Outer rim | Painted mountains and tree line, no bare horizon |

### E. Effects list
- **Already present, keep and polish:** breath puffs, footprints, chimney smoke, aurora, falling snow, twinkle lights, snow angels, ride spray and trails.
- **Add:** three-layer snowfall; stronger landing puffs; snow dropping from trees when bumped; sparkle glints near the camera; window silhouettes; fire embers; steam from cocoa; shooting star at night; wind streaks in flurries; coin trail to the counter; ice cracks and splashes when fishing.
- Pool everything in one instanced particle system, 300 particles at most on Auto. Respect reduced motion and calm mode.

## UI design system
**Type** (Fredoka for display, Andika for reading; keep both). At UI scale 1:

| Token | Size / line | Use |
|---|---|---|
| `display` | 48/52 | Title, results |
| `title` | 32/38 | Panel titles |
| `question` | 30/40 | Question text |
| `answer` | 44/48 | Number answers (28 for words) |
| `body` | 22/30 | Kid text |
| `label` | 18/24 | Smallest kid text |
| `teacher` | 16/24 | Teacher screens only |

**Colour tokens:** `ink #1D2B4F`, `ink-soft #4A5B85`, `paper #FFFFFF`, `paper-2 #EDF5FD`, `line #C4D6EA`, `go #1F7A48`, `stop #C22A3A`, `sun #FFCF4A`, `ice #BFE0F7`, `miss #5C677D`, plus one accent per game. Use colour by role, never raw hex.

**Spacing** 4, 8, 12, 16, 24, 32, 48. **Radius** 12, 20, 28, round. **Outline** 3 px; 2 px for small parts. **Depth** three levels only: flat, raised (4 px ink edge), floating.
**Layers** world, HUD, card, dialog, toast, system.

**Components:** primary, secondary and quiet button; round icon button; picture tile; answer button; panel; dialog; dock; progress track; coin counter; speech bubble; toast; tab bar; slider; swatch; sticker. Build them on one gallery page at three sizes for review and screenshot tests.

**Icons:** 48 grid, 3 px ink stroke, rounded ends, at most 3 colours, recognisable at 28 px in greyscale. Test with children without labels.

**Motion:**

| Event | Spec | Sound |
|---|---|---|
| Press | 80 ms down 4 px, 140 ms spring back | soft tap |
| Panel in / out | 240 ms rise with 4% overshoot / 160 ms fall | whoosh up / down |
| Right | 350 ms pop, picture completes, sparkles | two-note chime |
| Not quite | 200 ms gentle settle, no shake | soft low note |
| Coins | 6-10 coins, 600 ms arcs, counter bumps | rising ticks |
| Reward | 1.2 s reveal, skippable | fanfare |
| Change place | 500 ms snow-swirl wipe | wind |

Only transform and opacity animate. Reduced motion becomes a 120 ms fade.

## Before and after by screen
| Screen | Today | Target |
|---|---|---|
| Title | Small text list, loud New player | Living scene, big portraits, one Play button |
| Creator | 3 steps over 7 tabs | Five one-choice picture steps |
| Town | White field, 17 controls | Framed vista with sky, 3 buttons, one goal arrow |
| Map | Pale diagram, all "New!" | Illustrated map with landmarks |
| Closet and shop | Small cards of text | Big pictures, live preview, one action |
| Lodge | Strong room, extra dialogs | Same room, readable signs, direct entry |
| Goals | 20 rows of text | Sticker book |
| Question | Clipped at 625 px | Fits at 600 px, big picture, pinned Next |
| Whiteboard | 82 px strip | Full screen with answers |
| Results | Same card everywhere | Shows what you made, coins fly |
| Brain Boost | Nine-tile interruption | Three picks and a friendly host |
| Teacher settings | Long scroll | Web dashboard |

## Quick wins (each S; do first)
1. VIS-01 front door
2. VIS-02 midday exposure
3. VIS-07 glowing roads
4. VIS-25 visible fish
5. UI-13 contrast colours
6. UI-37 hide grade and standard from students
7. VIS-08 twilight colour
8. VIS-10 calmer plaza
9. VIS-12 greener tree
10. VIS-22 snowflakes
11. UI-17 label collisions
12. UI-02 portrait bar
13. VIS-33 one lodge name
14. UI-26 remove live blur
15. UI-41 dialog emphasis

UI-01 is M but must ship with these.

## Big rebuilds, in order
1. Design tokens, components and the 1366x600 layout (UI-01, 03, 04, 10-13)
2. Whiteboard layout (UI-05)
3. Lighting contract, camera and grounding (VIS-02 to 05, 23)
4. Icon set (UI-14)
5. Prop pipeline and town art (VIS-06, 13, 15, 18, 19, 34)
6. Games art pass: studio, skating, bakery, sled and rally, snowman, snowball
7. Shop and closet, then onboarding (UI-15, 48)

## Good, and should be kept
- Lodge interior lighting and layout (`31-lodge.jpg`)
- Cocoa Stand's answers built into the scene (`40-cocoa-2.jpg`)
- Snowball fight's snow shading (`40-snowball-0.jpg`)
- Aurora and night tree (`14-twilight-sky.jpg`)
- Fonts, especially clear Andika digits
- Ink-outline sticker style and button press feel
- Question pictures and the calm wrong-answer explanation
- Walking out of the front door as an intro
- Accessibility options: large print, contrast, colour-blind symbols, calm mode
- Quality tiers and automatic step-down

## Open questions for Michael
1. Is "Storybook Clay Winter" the look you want?
2. May props move from code to generated model files (about 2-3 MB more to download, better quality)?
3. Lodge name: Timber Lodge or Winter Lodge?
4. Keep the Boy/Girl choice, or open all looks to everyone?

## What I could not check
- Real devices: frame rate, touch feel, colour on school panels, and the exact Chrome window height on a Chromebook.
- Motion, transitions and confetti in real time. I judged stills and code.
- Every game past about 35 seconds, true end-of-game results, and question breaks inside most games. Games were left mostly without input.
- Rides, pets in town, Santa up close (`11-santa.jpg` shows only the Look Up button) and the flurry at full strength; `11-squall.jpg` looked like normal weather after 6 s.
- The street views in `11-tod-*-street.jpg` include a brown lodge beam across the frame. I had placed the kid there by code; walking nearby did not reproduce it (`15-walk-behind-lodge.jpg`).
- 1920x1080, tablet and small-window checks covered title, town, map, question and closet only.
- Large-print and high-contrast modes, the audio menu for blind players, the 3D-failed screen and the slow-network state.
- Emoji appearance on ChromeOS, Windows and Mac. These shots use Linux's emoji font.

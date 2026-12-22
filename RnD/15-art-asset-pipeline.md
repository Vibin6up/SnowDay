# Art asset pipeline: study, working prototype, and production plan

Agent 15. IDs `ART-`. Prototype folder: `RnD/prototypes/15-art-pipeline/` (below: `P/`). Decision D22 already chose the
Blender script pipeline; this file proves it, measures it, and says how to build the full set. Style choice (D23) is
open: **look at `P/style-options.png`**.

## Summary
- **It works, and it is free.** Blender 5.2.6 LTS runs headless here. Scripts produced one kid body with 5 grades, 3 hair styles x 3 fit variants, headphones, a beanie, a cochlear implant (left / right), a wheelchair, a fox pup, a lamp, bench, pine and a cabin corner. Full rebuild of every part: about 70 seconds. $0 spent.
- **It looks clearly better than today's kid** in the same three.js r128 (`P/renders/compare-today-vs-prototype.jpg`), and headphones on puffs / afro are fixed by construction. It is good indie quality, **not finished studio quality**: see "Honest quality review".
- **"Less device strain" is partly right.** At 4x CPU slowdown, building shapes in code costs 0.4-0.8 s at boot, 1.3-1.9 s entering town, 0.2-1.0 s per game. Pre-built files remove most of that. But the largest single cost of entering town is not art: `buildGrid` (the walking map) takes **2.4 s of 5.9 s** and needs its own fix (ART-02).
- **Frame rate** improves from drawing each kid in 2 draw calls (today 8-16 per near kid), not from pre-building as such.
- Changing a look: **5.4 ms** (prototype) against 22-26 ms (audit 02), both at 4x slowdown.
- Download: whole sample set **435 KB** compressed (excluding the lower-detail body copy). Full game set estimated at 4-5 MB, split so a first visit needs about 0.7-1 MB.
- Paid AI 3D is not needed. If wanted later for hero pieces: budget $20-40 once.
- Correction to the brief: `tools/gen_models.py` is **not** a Blender script. It is numpy code that writes GLB bytes itself (0 mentions of Blender).

## How it works today
| Thing | Fact |
|---|---|
| `tools/gen_models.py` | 1,400 lines of hand-placed vertices in numpy; 6 files, 48k triangles, uncompressed float data, 2.3 MB. No remesh, no ray-cast shading, no rig, no preview render |
| `assets/models/*.glb` | cottage 6,830 tris / 417 KB; fireplace 14,392 / 714; holiday tree 10,024 / 470; boots 792 / 34; reindeer 8,696 / 378; snowmobile 7,206 / 326. gzip would take the total from 2.3 MB to 0.6 MB |
| `js/core/assets.js` | loads all 6 at boot, keeps only geometry (drops nodes, skins, clips), converts colours to float |
| `lib/GLTFLoader.js` (r128) | already supports `EXT_meshopt_compression` and `KHR_mesh_quantization`; no decoder file is in `lib/` |
| `kid.js` | head = formula (`headPt`), hair = shell + parts, hats pressed in by moving vertices, face = canvas on a separate patch, every look change re-merges vertices |
| Everything else | thousands of small primitives merged at scene start |

### Baseline: what building art in the browser costs
Headless Chrome, 1366x768, hooks around `E.geo`, `E.merge`, all three.js geometry constructors, normals / bounds and
`canvasTex` (outermost calls only, so nothing is counted twice). Script: `P/measure/inst.js` + `base.py`.
Ranges are 5-6 runs for boot and town; other scenes are 1-2 runs. The machine was shared, so treat as +-20 %.

| Scene | Shape building, 4x slowdown | Canvas textures, 4x | Scene function in total, 4x | Shape building, no slowdown |
|---|---|---|---|---|
| Boot + title | 411-736 ms (kids are 210-385 ms of it) | 4-16 ms | - | 158 ms |
| Town | 1,301-1,900 ms (about 5,000 primitives, 586 merges) | 129-235 ms | `Town.enter` 4,258-5,877 ms | 469 ms |
| Lodge | 453 ms | 93-97 ms | `Lodge.enter` 803-940 ms | 168 ms |
| Cocoa | 962 ms | 38 ms | 1,264 ms | not run |
| Snowball | 624 ms | 16 ms | 895 ms | not run |
| Sled | 472 ms | 63 ms | 965 ms | not run |
| Bakery | 207 ms | 4 ms | 360 ms | not run |

- Town geometry in memory: 25.6 MB of vertex data; lodge 4.8 MB; cocoa 6.8 MB. JS heap 52 MB in town, about 123 MB after leaving it.
- Profile of `Town.enter` (4x, 5,878 ms): `buildGrid` 2,400 ms, `E.merge` own time 430 ms, `readPixels` 259 ms, `drawImage` 169 ms, the rest spread over three.js maths.
- Kid (audit 02, 4x): full rebuild 26 ms, hat only 22 ms.
- Not measured: GPU upload and shader compile. Long-task totals here are dominated by software rendering, so I do not use them.

## Pipeline options compared
Prices read on 2026-12-22. "Primary" = the vendor's own page. Agent-hours are wall-clock agent time.

| | a. Browser code (today) | **b. Blender scripts** | c. AI 3D service | d. AI base, then b | e. CC0 packs | f. Human artist |
|---|---|---|---|---|---|---|
| Visual ceiling | Toy-like | Good to very good | High on single pieces | High | Medium | Highest |
| Consistency over 150+ items | Good | **Best: one material, one palette, one tool** | Poor: each piece differs in shape language and texture | Good after rework | Good within one pack only | Good |
| Cost | $0 | **$0** | about $40-200 for everything with retries | $20-40 | $0 | about $8,000-30,000 (my estimate) |
| Effort | - | about 25-35 agent-hours | similar: clean-up replaces modelling | b + 1 h per hero piece | 10+ h restyle, big gaps | 2-5 months (my estimate) |
| Main risk | Hitches, hat bugs | "Computed" look without art review | Fit, licence change, no uniqueness promise | Extra step | Generic look, no wheelchair / implant / matching hair | Money, scheduling |
| Download | 0 (but more JS) | 4-5 MB in total | 1-5 MB **each** before clean-up (unverified) | as b | small | as b |
| Runtime cost | Highest | Low | High until decimated and re-textured | Low | Low | Low |
| Hat / hair fit, grades | Hand-written rules | **Built in: hats query the hair surface** | None | Only after refit | None | By hand per item |
| New hat next month | Edit 3 places | **One function, one command, one sheet** | Regenerate, clean, refit | as c | Hope a pack has it | New invoice |

Research notes:
- **Meshy** (primary: https://www.meshy.ai/pricing , https://docs.meshy.ai/api/pricing.md ): Pro $20/month for 1,000 credits, Premium $40 for 3,000, Ultra $100 for 8,000 (less when billed yearly); API on all paid plans. Textured model 30 credits, low-poly mode +10, remesh 5, auto-rig 5, animation 3 each. Paid users own output; free-plan output is CC BY 4.0. Terms (https://www.meshy.ai/terms-of-use): output "as is", no guarantee of uniqueness or non-infringement; account holders 14+; I found no ban on children's products, but the separate Acceptable Use Policy was not read.
- **Tripo** (primary: https://developers.tripo3d.ai/): image to 3D $0.20-0.30, retopology $0.10-0.40, auto-rig $0.25, retarget $0.10. Licence page not read: **unverified**.
- **Rodin / Hyper3D** (primary: https://hyper3d.ai/pricing?lang=en): Creator $30/month without API, Business $120/month with API; direct credits $1.50 each; page warned that prices might not be showing correctly. Through resellers about $0.40 per model (https://runware.ai, https://fal.ai, search summary only: **unverified**).
- **Stability AI** (primary: https://stability.ai/license): free under $1M yearly revenue, you own outputs; names Stable Fast 3D. SPAR3D coverage unverified.
- **TRELLIS.2** (primary: https://github.com/microsoft/TRELLIS.2): MIT, runs locally on Linux, needs 24 GB of GPU memory. This PC's RTX 3090 has exactly 24 GB, but 23 GB was in use when I looked. Two NVIDIA parts (nvdiffrast, nvdiffrec) have their own licences: read them before any public use.
- **Hunyuan3D 2.1**: community licence said to exclude the EU, UK and South Korea (secondary source, **unverified**). Avoid.
- **Luma Genie**: reported shut down on 2026-01-01 (one secondary site, **unverified**). Ignore.
- I did not generate any model with these services, so quality and topology statements are judgement, not test results.
- **Kenney**: CC0, no credit needed (https://kenney.nl/support, seen through search text; the page refused a direct read). **Quaternius** (primary: https://quaternius.com/faq.html): each kit is CC0 or its own "QAL" licence, check per kit. **Poly Pizza**: 10,800+ models, licence differs per model.
- **Human artist**: one public job post offered $1,900 for a rigged base character and $275 per fitted garment (Polycount thread 239426, search summary). 100 wearables at that rate is about $27,500.

**Verdict:** b for everything. d only for a hero piece that still disappoints after two script rounds. e only as reference.

## The prototype
Images: `P/style-options.png`, `P/renders/contact-sheet.jpg`, `compare-today-vs-prototype.jpg`, `animation-sheet.jpg`
(copies in `shots/review/audit-15/`).

**Method.** Each item is a short Python function that describes a soft volume (a "signed distance field": ellipsoids,
tubes and boxes that melt together like clay). `clay.py` turns it into a surface with OpenVDB (inside Blender), reduces
triangles, pulls the points back onto the true surface, and takes smooth normals from the volume, so low triangle counts
still look round. Shading is ray-cast per vertex and tinted cool, never grey. Colours are **palette slots**, so one mesh
serves every colour.

**Why hats now fit.** A hat can ask the hair volume where its surface is. The headband is generated along that surface
for each hair style (`out/fit.json` holds the 13 radii + tilt), hair is pressed under it, and the beanie variant of a hair
style is cut automatically (nothing sticks out above the cuff, sides and nape stay). Puffs sit behind the band, as audit 02
recommended. The band over the afro is partly covered by hair from the front; that is a look choice, one number (`PRESS`).

**Why grades are free.** All parts are modelled once. When a kid is assembled, a table moves joints and stretches limbs
(`GRADE` in `assets.py`). It happens once per look, costs nothing per frame, and every wearable follows.

| Grade | Height | Heads tall | Leg share of height | (today: heads / leg share) |
|---|---|---|---|---|
| 1 | 1.60 | 2.8 | 39 % | 2.85 / 36 % |
| 3 | 1.82 | 3.4 | 45 % | 3.55 / 39 % |
| 5 | 2.06 | 4.2 | 50 % | 4.12 / 42 % |

| File (3 variants per hair file) | Triangles | Uncompressed GLB | meshopt | meshopt + gzip |
|---|---|---|---|---|
| kid_base: body, clothes, face patch, 12 bones, 12 sockets, 4 clips | 7,468 | 345 KB | 177 KB | **74 KB** |
| kid_base_lod1 (no clips) | 3,570 | 134 | 70 | 36 |
| hair_sweep / puffs / afro | 3,392 / 5,805 / 4,948 | 118 / 194 / 166 | 53 / 81 / 72 | 35 / 59 / 54 |
| headwear (headphones x3 hair styles, beanie) | 6,374 | 217 | 86 | 51 |
| devices (implant L and R x3 hair styles, 666 tris each) | 3,996 | 137 | 57 | 14 |
| wheelchair (frame 2,366 + one wheel 1,320, mirrored) | 3,686 | 92 | 50 | 25 |
| fox pup | 3,300 | 73 | 43 | 34 |
| pine 3,788, bench 1,772, lamp 1,698 | 7,258 | 172 | 99 | 68 |
| cabin corner | 2,700 | 76 | 40 | 21 |

Runtime in three.js r128 (headless Chrome, `web/perf.html`):

| | No slowdown | 4x slowdown |
|---|---|---|
| Load + decode 9 files from localhost, plain-JS decoder | 111 ms | 374-385 ms |
| Assemble a dressed kid (11.1k tris, 218 KB), average once warm | 1.3 ms | 5.4 ms |
| Same, very first time | 8.7 ms | 37-39 ms (do it behind the fade) |
| Animate one kid per frame (CPU side) | 0.01 ms | 0.04 ms |
| Draw calls per kid | 2 (body + face) | 2 |

Checked: all 40 compressed meshes match their uncompressed versions (same index counts; largest difference 0.4 % of
surface area, on the implant). Clips `idle, walk, wave, chair_push` play on grades 1-5 without foot or hand detachment in
the frames shown.

### Honest quality review
Good now: silhouettes, wheelchair, fox, pine, lamp, beanie, hair volume, colour unity. Not good enough yet:
1. **Faces.** Today's canvas face maps onto the new head unchanged and is kept, but the stare is fixed and the 5 kids look related. Needs softer upper lids, cheek volume, chin shapes, and expressions.
2. **Triangle faceting** on curly hair edges and pine lobes up close.
3. **Jacket sleeve stretches** at the armpit when an arm goes straight up (`wave`): add a shoulder helper bone.
4. **Knees and lap** pinch when seated; feet hover about 3 cm over the footrest at grade 1; hands slide on the push rim (no hand target yet).
5. **Side fringe** ends look cut; hair needs 1-2 more passes per style by someone looking at it.
6. The fox and props are not rigged; no pet animation yet.
7. The implant coil is hidden from the front by puffs, and sits behind the ear as in real life: add a closet camera that turns to show it.
8. The kid and the pine are over budget (11.1k and 3.8k triangles). LOD1 body is measured; pine LODs are not built.
9. The "today" row was rendered in my own test light with default white hats, so it is harsher than in the game.

What closes the gap: an art-review loop (render, compare to a reference board, fix; 3-5 rounds per hero item), better
animation curves, and real-device checks. I expect this method to reach "polished indie / good mobile game"; matching a
Nintendo-class studio would still need a character artist for the face and body.

## Four looks (D23)
`P/style-options.png` is **rendered by three.js r128 from the exported files**, not by Blender, in one pass with no
post-processing. Scene: 25 draw calls, 118k triangles (B: 36 calls, 168k); 11 full-detail pines are most of it.
Costs relative to A are from counts and shader size, **not** measured on a Chromebook.

| | Description | In three.js | Cost against A | Risks |
|---|---|---|---|---|
| **A. Storybook Clay Winter** | Painted clay miniatures: soft rounded forms, golden low sun, blue shade, faint hand-made surface. Warm windows pull the eye. Calm behind text. | One shared material: 3 soft light bands, blue shade tint, rim, baked vertex shading; flat shadows drawn on the ground; surface grain from a tiny texture (prototype computes it) | 1.0 | Can go muddy if snow is tinted too much; depends on good modelling |
| **B. Bold Ink Cartoon** | Comic look: flat strong colours, one hard shade edge, dark outlines, sunburst sky. Matches the game's ink-and-sticker UI. Highest readability at small size. | Two-step light + each object drawn again slightly larger in ink colour | about 1.4x triangles, up to 2x draw calls, cheaper pixels | Outlines thin out far away and break on sharp corners; busy with 11 kids; low-poly edges show most |
| **C. Northern Lights Glow** | Saturated night: aurora, violet snow, orange pools of light, coloured rims. The most striking screenshot. | Night colours, 3 lamp lights in the shader, additive glow sprites, aurora drawn in the sky | about 1.1-1.3x (glow overdraw) | Tiring as an all-day look; skin tones need care; low contrast on dim screens; daytime needs another scheme |
| **D. Soft Toon Polish** | Today's look, cleaned up: midday, pastel, gentle gradients, pale shadows. Familiar and safe. | Smooth half-Lambert light, no bands, no grain | about 0.9x | Least memorable; white snow washes out easily |

Recommendation: **A as the daily look, and C as A's night / event lighting.** Both use the same models and nearly the same
material, so that choice adds colour settings, not art. All geometry is style-neutral: the choice does not block modelling.

## Recommended standard
### Folders and commands
```
art/clay.py                 toolkit (fields, meshing, shading, export helpers)
art/rig.py  art/palette.py  skeleton, sockets, grade table, slots
art/kid/ hair/ hats/ clothes/ packs/ devices/ mobility/ pets/ rides/ props/ buildings/   one file per item
art/clips/                  one file per animation
art/refs/                   reference board and approved sheets
tools/art.sh build [item] | sheet [item] | check | export
assets/kit/*.glb + manifest.json (name, bytes, hash, tris, slots, fit type)
```
Blender version is pinned (5.2.6 LTS, SHA-256 checked) in `~/.cache/snowday-tools/`. Built GLBs are committed, so only
artists need Blender. Seeds are fixed; a byte-for-byte rebuild comparison was **not** run.

### Conventions
- Units = game units, Y up, front = +Z, feet at y = 0. Names `slot_item.variant` (`hair_puffs.band`). Rigged meshes get the prefix `m_`: a mesh and a bone both called `head` made the loader rename one (hit in the prototype). The loader also strips dots from names.
- Bones (12): root, hips, spine, head, arm / fore L and R, thigh / shin L and R; all rest rotations identity, arms at 24 degrees. Production adds shoulder L/R, `tail`, `scarf` and `pack` (17).
- Sockets (empties): crown, brow, earL, earR, nape, collar, back, seat, handL, handR, footL, footR. Production adds noseBridge, chin, lap.
- Colour: RGB = baked shade, alpha = palette slot (13 slots + fixed colour + glow). No textures for characters.
- Fit types from CHAR-P1 (`cap`, `band`, `perch`, `float`) are fields of the item; hair provides `open`, `band`, `cap`, `perch`.
- Data-driven text: the lodge sign is an empty board mesh + socket; the game draws "Rainwater Lodge" or "Room N Lodge" (D24) on a canvas.

### Budgets (triangles; to confirm on the 3 Chromebooks)
| Class | Near | Mid (LOD1) | Far | gzip size target |
|---|---|---|---|---|
| Dressed kid | 8,000 | 4,000 | 900 | base 60 KB |
| Hair (each variant) | 1,500 | 700 | in the far kid | 12 KB |
| Hat / pack / jacket | 900 / 900 / 1,800 | 45 % | - | 8-12 KB |
| Device, glasses | 400 | 200 | - | 3 KB |
| Pet | 2,500 | 1,000 | 300 | 25 KB |
| Ride / wheelchair | 3,500 | 1,500 | 500 | 25 KB |
| Small prop / tree | 800 / 1,500 | 400 / 600 | 150 / 200 | 8-12 KB |
| Building | 6,000 | 2,500 | 800 | 40 KB |

### Compression
Use `EXT_meshopt_compression` + server gzip. Draco was not tested; it needs a larger decoder and does not cover animation.
Blender's own export keeps 32-bit floats in memory (52 bytes per skinned vertex). A small packing step to 16-bit positions
and 8-bit normals gives **24 bytes** with about the same download: measured with gzip alone (no meshopt), kid_base 67 KB
against 74, puffs 55 against 59, props 65 against 68. **So the simplest shipping format is quantised GLB + gzip, no decoder at all.**
Ship that first; add the official meshopt decoder only if parsing proves slow.

### Face
Keep the canvas face (audit 02 agrees). The new head uses the same formula (`headPt`, ported exactly for the round chin),
so all eyes, mouths and noses line up. Changes: feather the canvas edge into the skin (done here), keep brows as thin 3D
strips that can move, use the shared face atlas of CHAR-P3 for other kids, and light the face with rounded normals (done
here) so nose and sockets do not throw hard shade.

### Animation: a mix
- **Clips scripted in Blender** (rotation only, so one clip fits all grades): walk, run, sit, 16 emotes, wheelchair set, ride poses.
- **JS on top:** breathing, look-at, blink, springs (tail, scarf, pom), landing squash, and hand / foot targets for push rims, handlebars and ropes. Keep the `poseHook` names as an adapter while games are ported.
- Wheelchair clips: push, coast, turn on the spot, brake, reverse, reach up, wave, cheer spin, throw, celebrate wheelie, snow-angel alternative (arm-sweep patterns with the wheels).

| Activity | Wheelchair version (same speed, reward and unlocks) |
|---|---|
| Town, boots speed | Everyday chair with winter tyres; ramps at every door |
| Skates / pond | Sledge-hockey sled, two short sticks |
| Skis | Sit-ski with two outriggers |
| Snowboard | Mono-ski, leans the same way |
| Sled hill | Same sled with a high back and belt; chair waits at the bottom |
| Snowmobile / delivery | Same machine, side-transfer seat, belt, hand throttle (it already is hand-driven) |
| Reindeer | Small sleigh with a chair-height deck pulled by the same reindeer |
| Bakery, cocoa, studio, fishing | Lower counter section / clear space at the ice hole; no stool |
| Snowball, snowman | Lap tray of snowballs; reach tool for the snowman's head |

### Visual regression
`tools/art.sh check`: (1) geometry: triangle and size budgets, no empty or invalid mesh, weights sum to 1, hair at least
0.006 outside the skull, band gap; (2) render every hair x hat, jacket x pack, device x hair at grades 1 / 3 / 5 (a
40-object sheet takes 1-2 s here); (3) compare with approved sheets, fail above a threshold; (4) write one contact sheet a
person or agent must look at. Final check renders in three.js too, because that is what kids see.

### Download plan (estimates from the measured sizes)
| Pack | When | gzip |
|---|---|---|
| Core: kid base + LOD1, own hair and items, own pet and ride, skin of town (trees, lamps, benches, home) | First load | 0.7-1.0 MB |
| Rest of town | While in town | 0.5-0.8 MB |
| Other kids' items | As each kid appears, about 10-20 KB per item | - |
| Each game | On entering, prefetch on idle | 0.1-0.3 MB |
| Closet / lodge shop | On opening, small thumbnails first | about 1 MB |
| Everything | | 4-5 MB |

File names carry a hash and are cached for a year, so a Chromebook downloads each once. Today's six files alone are 2.3 MB uncompressed.

### Expected savings against the baseline (4x slowdown)
| | Today | Expected | Basis |
|---|---|---|---|
| Look change | 22-26 ms | about 5-6 ms + face redraw about 3 ms | measured prototype |
| Kid building at boot | 210-385 ms | 40-80 ms | measured first build + decode share |
| Town shapes | 1,300-1,900 ms | about 300-600 ms | estimate: decode + placing; some ground stays in code |
| `Town.enter` | 4,300-5,900 ms | 1,000-2,000 ms **only with ART-02** | estimate |
| 11 kids | about 110 calls | 22 calls + shadows | measured 2 per kid |
| Town vertex memory | 25.6 MB | 6-10 MB | estimate: 24-byte vertices + instancing |

## Findings and work items
### ART-01 Models are probably sent uncompressed
- Type: perf - Priority: P1 - Effort: S
- Evidence: the `.htaccess` template in `tools/make_web.py:42` lists types for DEFLATE and omits `model/gltf-binary`, while line 35 gives `.glb` that type. The live server was not checked.
- Proposal: add `model/gltf-binary`. About 2.3 MB becomes 0.6 MB with no other change.

### ART-02 The walking map takes 2.4 s of town loading (4x slowdown)
- Type: perf - Priority: P1 - Effort: S-M
- Evidence: profile above; `buildGrid`, `js/core/town.js:187`, tests every cell against every obstacle.
- Proposal: loop over obstacles and mark only the cells each covers, or store a baked grid and update it for decorations. For the performance agent's list too.

### ART-03 Production toolkit
- P0 for this area - Effort: M. Turn `P/src` into `art/` + `tools/art.sh`, add the packing step, manifest, checks and a rebuild-is-identical test. Depends on: nothing.

### ART-04 Runtime kit loader and avatar assembler
- P1 - Effort: L. From `P/web/avatar.js`: per-item loading, cache by look, one mesh + face, LOD switch, `SD.Kid` adapter so games keep working; old kid stays as fallback until parity. Depends on: ART-03, CHAR-P2, CHAR-P3.

### ART-05 Body, face, proportions
- P1 - Effort: L. Items 1-4 of the quality review, 4 chin shapes, 3 builds, expressions, neutral starter looks (no boy / girl gate), far kid.

### ART-06 Hair: 24 styles x 4 variants
- P1 - Effort: L. Lock-based, coily, braid / loc and block families as generators. Fixes CHAR-01 to 05, 20, 21.

### ART-07 Wearables: 15 hats, 15 jackets, 14 packs, scarves, 11 face items, 12 suits
- P1 - Effort: L. Suits last. Each hat declares a fit type.

### ART-08 Inclusivity set, free always (D20)
- P1 - Effort: M. Cochlear implant left / right / both, 12 colours for processor and coil; hearing aids; 6 glasses in their own slot; hijab, turban, patka, kippah, bonnet as head-covering styles that hats fit over; prosthetic leg styles, forearm crutches. Implant geometry exists. Have a family or teacher who uses them look at the implant and chair before release.

### ART-09 Wheelchair, clips and adapted rides
- P1 - Effort: L. Chair exists; add the clips and ride table above, seat heights per grade, hand targets, ramp and door-width check in every scene.

### ART-10 Rides and 12 pets
- P1 - Effort: L. Rides sized by grade (CHAR-10). Pets share one four-legged and one two-legged / bird rig; 43 colour variants through palette slots (the fox still has fixed colours).

### ART-11 Props and buildings
- P1 - Effort: L. About 60 props, home variants, lodge with data-driven sign (D24), game entrances. Trees and lamps instanced. Replace the 6 `hero_*.glb`.

### ART-12 Shared material for the chosen look
- P1 - Effort: M. From `P/web/styles.js`; replace the computed grain with a small texture; day / dusk / night settings. Depends on: D23.

### ART-13 Regression sheets
- P1 - Effort: M. As described above. Build before ART-06.

## Work plan
This prototype (toolkit, about 30 meshes, 4 clips, 4 looks) took under an hour of agent wall-clock time. Estimates below
include 3-5 visual review rounds per group; they are estimates, with games integration the least certain.

| Step | Agent-hours | Can run in parallel |
|---|---|---|
| 1. ART-01, 02, 03, 13 | 3-4 | partly |
| 2. ART-05 body and face; ART-12 material | 4-5 | yes |
| 3. ART-04 loader, adapter, porting games' poses | 5-7 | with step 4 |
| 4. ART-06 hair 3; ART-07 wearables 4-5; ART-08 1-2 | 8-10 | yes, 3 agents |
| 5. ART-09 wheelchair and rides 3; ART-10 pets 2-3 | 5-6 | yes |
| 6. ART-11 props 2-3; buildings 2 | 4-5 | yes |
| **Total** | **about 29-37** | with 3-4 agents, 2-3 working days including reviews |

Outside agent time: Michael's look at the sheets, and measurement on the 3 Chromebooks. Do a Chromebook check after step 3, before mass production.

Cost: $0. Optional paid AI for about 20 hero pieces x 3 tries at 40 credits = 2,400 Meshy credits, one $40 month.

## Good, and should be kept
Canvas face and its options; `headPt` head shape; grade table idea; posing contract; vertex-colour-only art; the cocoa and lodge scenes' composition.

## Open questions for Michael
1. **Which look, A, B, C or D?** (Recommended: A, with C as its night.) Only ART-12 waits for this.
2. Headphones on an afro: band partly sunk in the hair (shown) or fully on top? Default if no answer: as shown.

## What I could not check
- Real Chromebook speed, GPU upload, shader compile time, or shader cost of the four looks.
- Any AI 3D service's real output (nothing was bought or uploaded).
- The official meshopt decoder (not installed); my 60-line test decoder is for the prototype only.
- 21 of 24 hair styles and most wearables in this pipeline; head coverings are planned, not tried.
- LOD1 seen on screen (exported and measured only), deformation in every emote, and other chin shapes.
- Whether the live server compresses `.glb` files.

## Reproduce
`P/src/build_parts.sh`; `blender -b --factory-startup --python P/src/export.py`; `... --python P/src/sheet.py -- OUTDIR kids heads chair props`.
Serve `/run/media/superinodez/SSD1/snow-day` on a local port and open `RnD/prototypes/15-art-pipeline/web/styles.html`,
`kids.html?set=lineup|push|walk`, `perf.html`, `verify.html`. Scripts in `P/measure/` contain temporary scratch paths; adjust before reuse.
Blender + its archive use 1.6 GB in `~/.cache/snowday-tools/`; the `dl` folder can be deleted.

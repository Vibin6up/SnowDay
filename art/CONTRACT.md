# The Snow Day model contract (version 1.0.0)

This is the fixed interface between the art and the game. A model that keeps it can be re-made, re-sculpted or
replaced with a hand-made one, and no game code changes (decision D58). A model that breaks it does not ship:
`python3 tools/art_check/contract.py assets/kit` fails with a sentence that says what to change.

Every number below lives in **`art/kitspec.py`**. The build copies that file's data into
`assets/kit/manifest.json` under `contract`, so the game reads numbers, never this page. If this page and
`kitspec.py` disagree, `kitspec.py` is right and this page has a bug.

Contents: 1 file format · 2 units, axes, origin · 3 names · 4 colour and material · 5 detail levels and budgets ·
6 skeletons · 7 sockets · 8 the head and the fit skull · 9 what is worn, and the fit rules · 10 expressions, face
variety and skin · 11 animation clips · 12 the manifest · 13 versions and rollback · 14 what the checker tests ·
15 assumptions about packages not built yet.

## 1. File format

- One **GLB 2.0** file per asset (or per hair variant), one buffer inside it.
- The only extension used is **`KHR_mesh_quantization`**. The game's vendored loader (`lib/GLTFLoader.js`, three.js
  r128) reads it with no decoder. Draco, meshopt and KTX2/Basis need decoders that are not vendored: **forbidden**.
- No images, no textures, no samplers, no cameras, no lights, no animations inside a model file.
- Vertex layout: 20 bytes a vertex (28 when skinned), **one plain block per attribute, not interleaved**. (r128 makes
  one GPU copy of an interleaved block for every different number type in it: three copies for ours.)

| attribute | stored as | meaning |
|---|---|---|
| `POSITION` | int16 ×3, normalised (+2 bytes pad) | position; the LOD node's translation and uniform scale turn it into game units |
| `NORMAL` | int8 ×3, normalised (+1 pad) | unit normal |
| `COLOR_0` | uint8 ×4, normalised | RGB = colour, **linear**. A = baked shade (1 = open sky, 0 = tucked away) |
| `_SD` | uint8 ×4 | slot A, slot B, mix A→B (0 to 255), surface family |
| `JOINTS_0`, `WEIGHTS_0` | uint8 ×4 each | rigged files only; weights sum to 255; at most 4 bones a vertex |

- Indices are 16-bit: at most 65,535 vertices in a detail level.
- `COLOR_0` already holds the default look (default slot colours mixed in), so any stock glTF viewer shows the asset
  correctly without our shader.
- Shapes (morph targets) are `POSITION` differences only, int16 normalised, named in `mesh.extras.targetNames`.

**Reading a file:** the root node is named after the asset id and carries `extras.sd = {contract, id, class, slot?,
fit?, variant?}`. Its children are `<id>_lod0`, `<id>_lod1`, `<id>_lod2` (each one mesh, one primitive, with a
translation and a uniform scale that are part of the quantisation: keep them) and `sock_<name>` empties.
`art/viewer/clay.js` is a working reader of 150 lines; the loader package (F-23) may copy it.

## 2. Units, axes, origin

- 1 unit = 1 game unit. A grade 2-3 child is 1.80 units tall; the head is 0.48 high at every age.
- **Y up, +Z is the front** (a child facing you looks along +Z), X is the child's left. This is three.js's own frame
  and the game's (`SD.Kid` faces +Z).
- Origin by class: things that stand (`prop_small`, `tree`, `building`, `pet`, `ride`, `kid_body`) have their origin
  on the ground under their centre, lowest point at y = 0 (±0.01). Things that are worn have their origin **on the
  frame they attach to, with no offset**: a hat's origin is the head pivot, a pack's is the chest bone.
- The root node has no translation, rotation or scale. Sockets have unit scale.

## 3. Names

- Asset id: lower case, `class-word_item`, optional `.variant`: `prop_lantern`, `hat_wool`, `hair_puffs.band`
  (pattern `^[a-z][a-z0-9]*(_[a-z0-9]+)*(\.[a-z0-9]+)?$`). The file is `<id>.glb`; the root node is `<id>`.
- Detail levels `<id>_lod0..2`. Sockets `sock_<name>`; numbered sockets `sock_lights_0`, `sock_lights_1` …
- The one material is named `sd_clay`. Skinned meshes are named `m_<id>_lod<n>`.
- Scripts: `art/<folder>/<id>.py`; a file whose name starts with `_` is a shared helper, not an asset.

## 4. Colour and material: no textures, one shader

Every kit file uses **vertex colour only** and names the single material `sd_clay`. The game swaps in one shared
shader (reference: `art/viewer/clay.js`). So a whole street of different things can share draw state, and the kit
costs **0 bytes of texture memory**. Why this and not an atlas: on a school Chromebook draw calls and texture memory
run out long before triangles do; textures also need UV unwrapping by script (fragile) and blur at distance.

- **Palette slots** (`_SD` bytes 0 to 2): slot 0 means "use `COLOR_0` as painted". Slots 1 to 15 are colours the
  player or a house theme can change with no new model: `skin, skin_warm, hair, hair_light, eye, main, trim, legs,
  boot, mitten, hat, hat2, accent, metal, fluff`. A vertex names two slots and a mix between them (stripes, blush,
  hair streaks). The shader looks the 16 colours up in a uniform array: recolouring is one uniform write.
- **Surface family** (`_SD` byte 3): `clay, snow, wool, wood, metal, ice, glow, skin, hair, gloss, eye`. Eleven recipes in
  one shader (table in `art/palette.py`, pictures in `art/refs/palette_material_board.jpg`). **Every triangle has
  exactly one family** (the writer splits vertices at family borders; the checker tests it).
- Baked shade (alpha) is cool-tinted in the shader, never grey; skin gets a warm shade.
- `glow` surfaces light themselves and are not shaded. A scene lights at most 3 real lamps (at `sock_light`); other
  lamps are glow sprites.
- Transparency is not used. Ice and glass are opaque with a strong rim. (Blended surfaces need sorting and extra
  draw calls.)

## 5. Detail levels and budgets

Three levels in every file. `lod1` has at most 62 % of `lod0`'s triangles and `lod2` at most 30 %, so each step is a
real saving. One primitive (one draw call) per level. Budgets per class, triangles near / mid / far and file size
before gzip (all three levels together):

| class | near | mid | far | KB | largest side |
|---|---|---|---|---|---|
| `kid_body` | 3,000 | 1,500 | 400 | 150 | 2.4 |
| `head` | 2,800 | 1,300 | 320 | 260 | 0.8 |
| `hair` (one variant) | 1,500 | 700 | 200 | 60 | 1.3 |
| `hat` | 900 | 450 | 150 | 40 | 1.3 |
| `ear_item` | 700 | 350 | 120 | 30 | 0.8 |
| `device` | 400 | 200 | 60 | 16 | 0.5 |
| `coat` | 1,800 | 900 | 250 | 80 | 1.6 |
| `pack`, `legwear` | 900 | 450 | 150 | 40 | 1.2 / 1.4 |
| `pet` | 2,500 | 1,000 | 300 | 110 | 1.6 |
| `ride` | 3,500 | 1,500 | 500 | 150 | 4.0 |
| `prop_small` | 800 | 400 | 150 | 40 | 2.6 |
| `tree` | 1,500 | 600 | 200 | 70 | 7.0 |
| `building` | 6,000 | 2,500 | 800 | 260 | 14.0 |

A dressed child: 8,000 / 4,000 / 900 triangles and **2 draw calls** (body with everything worn merged into one
skinned mesh; head with hair and hat merged into another). Bones: child 25 (limit 28), pet 13 or 9 (limit 16), ride
6, building 4, props 0. Scene targets: town 90 draw calls (130 with children) and 160,000 triangles; low mode 45 (75)
and 90,000; a mini-game 70 and 120,000. Reasons for each number: `art/DIRECTION.md`, "Budgets".

## 6. Skeletons

Fixed names and fixed order (the order is the joint index in every clip and every skinned file):

- **Child, 25 bones:** `root, hips, spine, chest, neck, head, eyeL, eyeR, shoulderL, armL, foreL, handL, shoulderR,
  armR, foreR, handR, thighL, shinL, footL, thighR, shinR, footR, tail, scarf, pack`. The last three are spring
  bones (hair tail, scarf end, pack sway). `eyeL` and `eyeR` turn the eyeballs (the eyes are geometry).
- **Four-legged pet, 13:** `root, hips, spine, neck, head, earL, earR, legFL, legFR, legBL, legBR, tail, tail2`.
- **Two-legged pet (birds, penguin), 9:** `root, hips, spine, head, wingL, wingR, legL, legR, tail`.

Rest pose: every bone's rest rotation is identity, arms 24° from straight down, feet on y = 0, facing +Z. One
skeleton serves all three grade bands: a band is a table of bone positions (`contract.bands`), not a new rig, so
every clip plays on every band. A hand is one bone: mittens are one shape with a thumb; bare hands have a thumb and
four short fingers as geometry at the near level, posed by clips through a few hand shapes, not finger bones (A-14).

## 7. Sockets

A socket is an empty node `sock_<name>` with unit scale; its +Y is up and +Z points out of the surface.
`required` sockets must exist in every file of the class; no other names are allowed.

| class | sockets | used for |
|---|---|---|
| `head` | `crown, brow, noseBridge, chin, eyeL, eyeR, earL, earR, nape, mouth, cheekL, cheekR` (all required) | hats, glasses, devices, stickers, speech bubbles. All but `chin` sit at **fixed** places (section 8) |
| `kid_body` | `collar, back, seat, lap, handL, handR, footL, footR, petShoulder` (+ `hipL, hipR`) | scarf, pack, sitting on rides and chairs, held things, footprints; **`petShoulder`: where a small pet rides (D71)** |
| `pet` | `collar, perch` (+ `mouth, back`) | `perch` is the point of the pet that rests on `petShoulder` |
| `ride` | `seat, gripL, gripR, footL, footR, petSeat` (+ `lamp, trail, tow`) | rider pose; **`petSeat`: the pet sits behind the rider on every ride (D71)** |
| `prop_small` | (+ `light, top, hold`) | lamp or glow sprite; something on top; the point to carry or hang it by |
| `tree` | (+ `top, light, perch`) | star, lights, a bird |
| `building` | `door, mat, wreath, lanternL, lanternR, roof, ramp, landRoof, landYard` (+ `lights_n, yard_n, fence_n, chimney, smoke, sign, mailbox, theme_n, window_n`) | decorations and big house themes (D92, D96): string lights run along `lights_n` in order; yard decorations stand on `yard_n`; fort walls follow `fence_n` (D99); reindeer land on `landRoof` / `landYard` (D77); every door has a `ramp` (A-29); a theme may use `theme_n` but must leave `yard_n` and `lights_n` free |
| `hat` | (+ `tip, top`) | a bobble that springs; a star on top |
| `hair` | (+ `tail`) | where the `tail` spring bone starts |
| `coat` | (+ `hood`) · `pack` (+ `charm`) | hood pivot; a keyring |

## 8. The head and the fit skull

Head space is the `head` bone's frame: origin at the pivot where the skull sits on the neck, Y up, +Z out of the face.

- **The fit skull** is a plain ellipsoid: centre (0, 0.195, −0.015), radii (0.215, 0.200, 0.235). Every head keeps
  its cranium (everything more than 0.03 above the hat line) within **0.006** of it.
- **The hat line** is a tilted plane, `y = 0.153 + 0.389 · z`: 0.235 at the front of the forehead, 0.147 above the
  ears, 0.06 at the back. Above it is hat country; below are the face, the ears and the nape.
- **Fixed anchors** (the sockets of section 7), the same for every head and every grade band: crown (0, 0.395,
  −0.015) · brow (0, 0.168, 0.223) · noseBridge (0, 0.092, 0.217) · eyes (±0.096, 0.088, 0.182), eye radius
  0.060 for fitting · ears (±0.222, 0.085, −0.020) · cheeks (±0.135, 0.020, 0.181) · nape (0, 0.020, −0.215) ·
  mouth (0, −0.034, 0.215). The checker allows 0.002. (Eyes sit low and wide on purpose: child proportions.)
- **`chin` moves** with the grade band and with face variety (K-1 y = −0.072, grades 2-3 −0.085, grades 4-5
  −0.100): read it from the head's manifest entry (`anchors.chin`).
- **The head is one size at every grade band.** Children's heads grow little between 5 and 11; their bodies grow a
  lot. Bands change the face only (jaw, chin, cheeks, nose length, neck, and the SIZE of the eyes about their fixed
  centres: about 8 % bigger for K-1, 7 % smaller for grades 4-5), through the two required shapes `v_bandK1` and
  `v_band45`. The cranium, the ears and every anchor but `chin` stay put. So **anything that fits the fit skull fits every grade**, and the
  owner's check "all wearables at all grade sizes" is true by construction for the head, and a body check for the rest.

Hair, hats, bands, glasses and devices are made against the fit skull and the anchors **only**, never against a
particular head mesh. That is what lets a head be re-sculpted and a hat be swapped without either knowing the other.

## 9. What is worn, and the rules that keep items out of each other

**Slots** (frame it attaches to, class): `hair` (head, hair; also head coverings: hijab, turban, patka, kippah,
bonnet) · `head_top` (head, hat) · `ears` (head, ear_item: headphones, earmuffs) · `ear_device` (head, device:
cochlear implant, hearing aid; always free, never blocked, D20) · `eyes` (head, device: glasses) · `lower_face`
(head, device) · `face_fun` (head, device: stickers, face paint) · `neck` (chest, legwear: scarves) · `torso` (root,
coat; rigged) · `back` (chest, pack) · `legs`, `feet`, `hands` (root, legwear; rigged) · `held` (handR, device).

Everything combines with everything, except pairs listed in `contract.blocks` (today one: a full-body suit hides
ordinary hats, with the sentence the closet shows).

**The fit system.** Every `head_top` or `ears` item declares a `fit`; every hair style ships four variants; the
game shows the hair variant the worn item asks for. No item ever needs to know which hair is under it.

| item's `fit` | example | hair variant shown | rule for the item | rule for that hair variant |
|---|---|---|---|---|
| `cap` | wool hat, helmet, hood | `cap` | covers the skull down to the hat line all round (within 0.030, measured in 16 directions); its surface is at least 0.040 outside the fit skull above the rim zone | above the hat line, at most 0.030 outside the fit skull (pressed flat); below it, free (fringe, sides, lengths show) |
| `band` | headphones, earmuffs, headband | `band` | the band stays in a slab ±0.040 around the plane z = −0.020 (through both ears over the crown), between 0.034 and 0.085 from the fit skull; ear cups stay within 0.105 of each ear anchor | inside that slab and the ear-cup zones, at most 0.030 thick. **Big hair sits behind the band, never under it squashed** (D83): poofs move back, not away |
| `perch` | crown, bow, small party hat | `perch` | sits on top inside a small footprint | a flat spot under it |
| `float` | halo, antlers on a band | `open` | never touches hair | the full shape |
| nothing worn | | `open` | | at least 0.006 outside the fit skull everywhere; inside the hair envelope (radius 0.52, top 0.72, bottom −0.75) |

Rules for every item on the head:

- Nothing comes closer than **0.004** to the fit skull (no flicker against the skin), and nothing sits deep inside it.
- In front of the face (within 55° of straight ahead) nothing on the head top hangs below **y = 0.212**: brows stay
  visible under every hat, so expressions always read.
- Head-top items stay inside radius 0.62 and top 1.05 from the head origin (closet frame, name tag).
- **Glasses** stay inside the box (−0.235, 0.030, 0.020) to (0.235, 0.165, 0.275), rest on `noseBridge` and their
  arms end at the ear anchors: clear of cap rims (hat line 0.147 at the ears is above the arms at 0.088) and of ear cups.
- **Ear devices** live in a ball of radius 0.060 at (±0.205, 0.120, −0.060), at most 0.022 thick: behind and above
  the ear, outside the ear-cup zone's centre, under a cap's rim. Headphones' cups are hollow there by rule.
- Body items are skinned to the child skeleton, so they follow the band's bone table; their rule is a clearance
  from the body surface that A-14/A-20 will add when bodies exist (assumption 4).

The checker tests the head rules above on every file. The slice (head, two hair variants, wool hat) passes today, and the checker's own
self-test shrinks the wool hat into the head, drops it over the brows and moves an ear anchor, and each must fail.

## 10. Expressions, face variety, skin

- **Expressions are data.** A head carries named shapes; an expression is a list of channel weights in
  `contract.expressions` (neutral, happy, laugh, surprised, thinking, worried, sad, determined). A new head can ship
  with re-tuned weights and no code changes.
- **Channels** (`x_`, blended live): `x_blinkL, x_blinkR, x_smile, x_open, x_ooh, x_frown, x_wide, x_squint,
  x_browUp, x_browDown, x_browSad, x_cheek`. A head may leave a channel out (it then does nothing); it may not
  rename one. Every head must have `x_blinkL, x_blinkR, x_smile, x_open`. r128 blends at most 8 shapes at once: an
  expression uses at most 6 channels, leaving 2 for the blinks.
- **Variety shapes** (`v_`, added once when a look is built, then baked): `v_bandK1, v_band45` (required),
  `v_chinRound, v_chinPoint, v_chinSquare, v_cheekFull, v_noseWide, v_noseButton, v_eyeWide, v_earOut`. A child's
  face is a few numbers in their look; A-26 (inclusion) decides the list and the defaults. Variety never moves a
  fixed anchor or the cranium, so it can never break a fit.
- **Eyes** are pieces of the head mesh in family `eye` (which keeps whites white in shade and at night): white, an
  iris in slot `eye`, a pupil and one painted highlight. Lids are separate small pieces driven by the blink, squint
  and smile channels. Gaze is the two eye bones: a head may turn an eyeball with them or slide a flat iris; the game
  only sets the bone.
- **Skin tone** is palette slot `skin` (8 tones today, any colour later) with `skin_warm` derived from it by
  `palette.skin_warm()` (lips, blush, ears, nose tip). The checker's palette test requires every tone to stay
  readable in every preset's shade. Hair is slot `hair` + `hair_light`; brows and lashes use the hair slot.
- Near and mid levels of a head must answer the same channels. The far level keeps only the band shapes.

## 11. Animation clips

Clips are separate rotation-only files `clip_<name>.glb` (30 frames a second; only `root` may move), so movement and
models are replaced independently. Core: `idle, idle2, walk, run, start, stop, turn, jump, land, sit, shiver`.
Prefixes: `emote_` (wave, cheer, clap, dance, thumbsup, hop …), `chair_` (wheelchair versions, A-29), `ride_`,
`game_`. Pets: `idle, walk, run, sit, ride_sit, perch, happy, fly`. The clip format itself is A-18's to finish.

## 12. The manifest

`assets/kit/manifest.json` is written by the build (`art/manifest.py`), never by hand:

```
{ "format": 1, "generator": "snowday-art-kit", "palette_version": 1,
  "contract": { ...all of kitspec.py: classes, sockets, fit, bands, expressions, skeletons... },
  "assets": { "<id>": { "class", "version", "contract", "title", "file", "bytes", "gzip", "sha256",
                        "tris": [near, mid, far], "verts": [...], "lo": [x,y,z], "hi": [x,y,z],
                        "sockets": [...], "shapes": [...], "slot"?, "fit"?, "variant"?, "anchors"?,
                        "source": "art/props/prop_lantern.py", "source_hash": "…" } },
  "totals": { "files", "bytes", "gzip", "tris_lod0" } }
```

`assets/kit/palette.json` holds the named colours, slots, families and light presets. A game that reads these two
files needs no art constants in code.

## 13. Versions and rollback

- `contract` version `major.minor.patch`. The game loads any file whose major number it knows. Adding a socket, a
  slot, a channel or a class is a minor change; moving an anchor, renaming anything or changing the vertex layout is
  major (and re-exports the kit).
- Each asset has its own `version` (bump on any visible change) and a `sha256`. To roll one asset back, restore its
  `.glb` and manifest entry: nothing else depends on it.
- The build is deterministic: the same scripts and the pinned Blender (5.2.6 LTS, SHA-256 in `tools/art.sh`) give
  byte-identical files, so "did anything change" is a hash comparison and a pull request shows exactly which assets moved.

## 14. What the checker tests

`python3 tools/art_check/contract.py assets/kit` (pure Python, no Blender, reads the files with its own GLB reader,
not the writer's): header and names · no root transform · only the allowed extension · no textures, images, cameras
or clips · the one material · three detail levels in order, one primitive each · attribute types · 16-bit indices ·
uniform scale · triangle budget per class and level · the 62 % / 30 % steps · file size · bounding size, origin and
base · unit normals · inside-out triangles · zero-area triangles · valid slots and families · one family per triangle
· slot default colours · required and allowed sockets, unit scale · head anchors within 0.002 · required shapes and
their names · the fit rules of section 9 · manifest and palette agree with the files (hashes, counts) · every hair
style has every variant. `--selftest` builds 13 broken samples from the good files and requires each to fail.
Exit 0 pass, 1 fail, 2 cannot run.

## 15. Assumptions about packages that are not built yet

1. **F-23 (loader).** Reads `manifest.json`, loads `<id>.glb` with the vendored GLTFLoader, takes geometry and
   sockets, discards the file's material and uses one shared clay shader (reference `art/viewer/clay.js`). It
   renames `COLOR_0` to its own attribute name the way the reference does. It keeps each LOD node's transform.
2. **F-21 (quality levels).** Chooses the LOD per object (near / mid / far by screen size) and turns the grain
   texture off on low. The contract only promises that all three levels exist and are real steps.
3. **M-03 / W-21 (houses and yards).** Buildings will carry the house sockets of section 7 with those names and
   meanings; yard size steps add `yard_n` sockets and never renumber old ones. If those packages need other names,
   that is a minor contract change here, not code there.
4. **A-14 (bodies).** Owns the band numbers in `contract.bands` (today: starting values) and will add the body
   clearance rules for coats, packs and legwear, plus hand detail (mitten or fingers) per level.
5. **A-15 / A-16 (hair, hats).** Every hair style ships `open, band, cap, perch`; today's study hair ships only
   `open` and `cap`, and the manifest says so (`hair_variants_required`) rather than hiding it.
6. **A-17 (assembly).** Merges head + hair + head items into one mesh and body + worn items into another (2 draw
   calls a child), bakes `v_` shapes, keeps `x_` shapes live, and drops triangles the fit rules prove hidden.
7. **A-18 (movement).** Clips target the bone names and order of section 6; eye bones exist.
8. **A-26 (inclusion).** Decides the variety shapes list, skin and hair choices, head coverings (hair slot) and
   devices; this contract gives it parameters, not looks.
9. **A-11 (materials).** May add a small shared matcap or face-detail texture. Kit files stay texture-free either way.
10. **The build (`tools/make_web.py`).** It leaves `assets/kit/` out of the built game (`SKIP_PATHS`) because no page
    loads it yet, and `tools/ci/dist_size.py` stops if any kit file is in the built copy. The package that loads the
    kit (F-23 or A-17) removes both lines.

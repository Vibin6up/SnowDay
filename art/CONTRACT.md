# The Snow Day model contract (version 1.4.0)

This is the fixed interface between the art and the game. A model that keeps it can be re-made, re-sculpted or
replaced with a hand-made one, and no game code changes (decision D58). A model that breaks it does not ship:
`python3 tools/art_check/contract.py assets/kit` fails with a sentence that says what to change.

Every number below lives in **`art/kitspec.py`**. The build copies that file's data into
`assets/kit/manifest.json` under `contract`, so the game reads numbers, never this page. If this page and
`kitspec.py` disagree, `kitspec.py` is right and this page has a bug.

Contents: 1 file format · 2 units, axes, origin · 3 names · 4 colour and material · 5 detail levels and budgets ·
6 skeletons · 7 sockets · 8 the head and the fit skull · 9 what is worn, and the fit rules · 10 expressions, face
variety and skin · 11 animation clips · 12 the manifest · 13 versions and rollback · 14 what the checker tests ·
15 assumptions about packages not built yet · 16 homes (1.3.0, 1.4.0).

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
| `JOINTS_0`, `WEIGHTS_0` | uint8 ×4 each | rigged files only (`kid_body`, `head`, `coat`, `legwear`); the joint number is the bone's place in the list of section 6; weights sum to 255; at most 4 bones a vertex |

- Indices are 16-bit: at most 65,535 vertices in a detail level.
- `COLOR_0` already holds the default look (default slot colours mixed in), so any stock glTF viewer shows the asset
  correctly without our shader.
- Shapes (morph targets) are `POSITION` differences only, int16 normalised, named in `mesh.extras.targetNames`.
  A shape that moves at most 55 % of the vertices is stored as a **sparse accessor** (core glTF 2.0, read by the
  vendored r128 loader): the new head's 14 shapes take 194 KB instead of about 480.
- **A rigged file carries weights and no skeleton.** There is no glTF `skin` object, no bone nodes and no inverse
  bind matrices in a kit file: the one skeleton of a child lives in the manifest (`contract.kid_bones`,
  `contract.kid_rest`, `contract.bands.<band>.bones`), so a coat made next year binds to the same bones as the body
  made today, and a file cannot carry a wrong skeleton. (Stock viewers therefore show a rigged file in its rest pose.)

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
| `house_part` (one module of a home) | 2,600 | 1,300 | 400 | 120 | 17.0 |

A **home** is several `house_part` files, or one themed `building` and a fence (section 16). The home without its
fence obeys the `building` budget whatever the child owns; the fence has its own, 1,600 / 800 / 250
(`contract.house.fence_tris`).

A dressed child: 8,800 / 4,200 / 900 triangles (`contract.kid_dressed_tris`; 8,000 / 4,000 before 1.2.0) and **2 draw calls** (body with everything worn merged into one
skinned mesh; head with hair and hat merged into another; at the far level both are merged into **1**). The figure
covers the body or its outfit, the head, the hair and **one** item from the slots `head_top, ears, eyes, back`; each
further item from those slots may add its own class budget (`contract.kid_extra_slots`, `kitspec.kid_budget()`).
Measured (section 11 of `DIRECTION.md`): the default winter child is 7,184 / 3,520 / 803; with a wool hat and
headphones 7,856 / 4,091 / 947 against 8,700 / 4,350 / 1,020. Bones: child 25 (limit 28), pet 13 or 9 (limit 16), ride
6, building 4, props 0. Scene targets: town 90 draw calls (130 with children) and 160,000 triangles; low mode 45 (75)
and 90,000; a mini-game 70 and 120,000. Reasons for each number: `art/DIRECTION.md`, "Budgets".

## 6. Skeletons

Fixed names and fixed order (the order is the joint index in every clip and every skinned file):

- **Child, 27 bones:** `root, hips, spine, chest, neck, head, eyeL, eyeR, shoulderL, armL, foreL, handL, shoulderR,
  armR, foreR, handR, thighL, shinL, footL, thighR, shinR, footR, tail, scarf, pack, hairL, hairR`. The last five are
  **sway bones** (hair at the back, scarf end, pack, a puff / braid / lock on each side; `hairL` and `hairR` came
  with 1.2.0 and were added at the end, so every older joint number is still true). Nothing simulates them in the
  game: every clip carries their keys, baked by a small spring when the clip is built (`contract.sway_bones`:
  stiffness, damping, largest angle, hang direction). The limit is 28 bones (what two more cost: `art/DIRECTION.md` 16). `eyeL` and `eyeR` turn the eyeballs (the eyes are geometry).
- **Four-legged pet, 13:** `root, hips, spine, neck, head, earL, earR, legFL, legFR, legBL, legBR, tail, tail2`.
- **Two-legged pet (birds, penguin), 9:** `root, hips, spine, head, wingL, wingR, legL, legR, tail`.

Rest pose: every bone's rest rotation is identity, arms 24° from straight down, feet on y = 0, facing +Z. Rest
positions (grades 2-3) are `contract.kid_rest`.

**One set of files serves all three grade bands.** A band is a table, `contract.bands.<band>.bones`: for every bone
a rest position and a 3×3 matrix (a stretch along the bone and a thickness across it; identity for `head`, `eyeL`,
`eyeR`, `tail`: one head size). To build a child of a band, a vertex at `p` with weights `w_b` goes to
`sum_b w_b · (pos_band[b] + M_band[b] · (p − rest[b]))`, once, when the look is built; after that it is an ordinary
skinned mesh on a skeleton whose rest positions are `pos_band`. So no file, clip or wearable exists three times, and
every clip plays on every band. `contract.bands.<band>` also gives the measured `height, heads, legs, shoulder, arm,
leg, hand, foot, head_pivot` for cameras, name tags and seats. Reference code: `SDKit.kid()` in `art/viewer/clay.js`.

**Joints.** Shoulders and hips are ball joints hidden inside the coat and the seat; elbows and knees are blend zones
of fixed width in which the weight moves smoothly from one bone to the next (no pinching at 135°: pose sheet
`art/refs/kid_poses.jpg`). Boots and mittens are rigid on `footL/R` and `handL/R`.

**Hands.** A hand is one bone. The default hand is a mitten: a palm, a thumb and one finger block. Two shapes close
it: `h_gripL`, `h_gripR` (0 = open for waving, 1 = closed round a snowball, a rod or a rope; a held thing goes on
the `handL` / `handR` socket). Only `kid_body` and the piece in the `hands` slot may carry `h_` shapes.
**Bare hands** are part of `kid_body`: a palm, a thumb and four simple fingers on the one hand bone, with `h_gripL/R`
and, on bare hands only, `h_pointL/R` (all fingers but the first curl). Leave the `hands` slot empty and they show;
mittens (`covers: handL, handR`) hide them.

**Eyes.** `eyeL` and `eyeR` pivot at `contract.eye_ball.pivot` (0.064, 0.085, 0.078 in head space, mirrored) and
turn at most 12° left or right and 9° up or down (`yaw_max`, `pitch_max`); past that the iris leaves the opening.

## 7. Sockets

(Homes: section 16 gives the fixed places of the house sockets. `lamp_n` is new in 1.3.0: a porch or gate lamp,
where the game may put one of its few real lights and a halo.)

A socket is an empty node `sock_<name>` with unit scale; its +Y is up and +Z points out of the surface.
`required` sockets must exist in every file of the class; no other names are allowed.

| class | sockets | used for |
|---|---|---|
| `head` | `crown, brow, noseBridge, chin, eyeL, eyeR, earL, earR, nape, mouth, cheekL, cheekR` (all required) | hats, glasses, devices, stickers, speech bubbles. All but `chin` sit at **fixed** places (section 8) |
| `kid_body` | `collar, back, seat, lap, handL, handR, footL, footR, petShoulder` (+ `hipL, hipR`) | scarf, pack, sitting on rides and chairs, held things, footprints; **`petShoulder`: where a small pet rides (D71)**. Each follows one bone (`contract.kid_socket_bone`: `seat` and `lap` follow `hips`, `collar`, `back` and `petShoulder` follow `chest`, hands and feet their own bone) and is given in the grades 2-3 rest pose: move it with that bone's band table like a vertex. `handL/R` is in the palm, +Z out of the palm, +Y towards the fingers |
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
(head, device) · `face_fun` (head, device: stickers, face paint) · `neck` (root, legwear: scarves; rigged, the
hanging end follows the `scarf` spring bone) · `torso` (root, coat; rigged) · `back` (chest, pack) · `legs`, `feet`,
`hands` (root, legwear; rigged) · `held` (handR, device).

**Worn body pieces replace the body under them.** A rigged piece lists the bones it hides in `covers` (the puffer
coat: `spine, chest, neck, shoulderL/R, armL/R, foreL/R`; snow trousers: hips and legs; boots: feet; mittens:
hands). The assembler drops every body triangle whose three corners all follow covered bones, so nothing pokes
through and nothing is drawn twice. With the default winter outfit every body triangle is dropped at every level;
the bare body exists for swimsuits, short sleeves and the closet's first frame. A piece must therefore close its own
openings (cuffs reach into mittens, trouser ends into boots, the collar round the neck).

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
- Body items are skinned to the child skeleton, so they follow the band's bone table and fit every band by
  construction. Their rules today: weights only on child bones, `covers` only child bones (previous paragraph). A
  clearance between two worn layers (a pack over a coat) is A-20's to add.
- **Hair families.** A hair file may name its `family` (`straight, wavy, curly, coily, braided, short`) for the
  closet's grouping; it changes no rule. Every style, of every family, ships all four variants.

- **A hat and headphones together (1.2.0).** The band goes under the hat and the cups stay outside. An ear item
  ships two files: `<id>` (band over the hair, for a bare head) and `<id>.cap` (no band; cups a little smaller,
  wholly below the hat's edge). When a `cap` hat is worn the assembler takes the `.cap` file. Two numbers keep the
  two apart on every head: no cap hat hangs lower than `fit.cap_ear_drop` below the hat line where the cups are,
  and no `.cap` ear item comes higher than `fit.cup_cap_top` below it. Hair under a cap stays out of the cup zone.

The checker tests the head rules above on every file. The slice (head, two hair variants, wool hat) passes today, and the checker's own
self-test shrinks the wool hat into the head, drops it over the brows and moves an ear anchor, and each must fail.

## 10. Expressions, face variety, skin

- **Expressions are data.** A head carries named shapes; an expression is a list of channel weights in
  `contract.expressions` (neutral, smile, happy (the big smile), laugh, surprised, thinking, worried, sad,
  determined), plus an optional gaze in degrees in `contract.expression_gaze` (thinking looks up and aside, sad
  looks down). A new head can ship with re-tuned weights and no code changes. Blink is the two blink channels.
- **Channels** (`x_`, blended live): `x_blinkL, x_blinkR, x_smile, x_open, x_ooh, x_frown, x_wide, x_squint,
  x_browUp, x_browDown, x_browSad, x_cheek`. A head may leave a channel out (it then does nothing); it may not
  rename one. Every head must have `x_blinkL, x_blinkR, x_smile, x_open`. r128 blends at most 8 shapes at once: an
  expression uses at most 6 channels, leaving 2 for the blinks.
- **Variety shapes** (`v_`, added once when a look is built, then baked): `v_bandK1, v_band45` (required),
  `v_chinRound, v_chinPoint, v_chinSquare, v_cheekFull, v_noseWide, v_noseButton, v_eyeWide, v_earOut`. A child's
  face is a few numbers in their look; A-26 (inclusion) decides the list and the defaults. Variety never moves a
  fixed anchor or the cranium, so it can never break a fit.
- **Eyes** are pieces of the head mesh in family `eye` (which keeps whites white in shade and at night): white, an
  iris in slot `eye`, a pupil and one painted highlight. Gaze is the two eye bones: a head may turn an eyeball with
  them or slide a flat iris; the game only sets the bone. The scripted head (`kid_head`) has real eye openings in
  the skin with an eyeball behind them: the lids are the skin itself (blink, squint, wide and the lower-lid lift of
  a smile move the opening's edge), and the iris, pupil and half the highlight follow the eye bone. Its far level
  has no openings: the eye is a larger shape on the surface and only the band shapes remain.
- **Skin tone** is palette slot `skin` (8 tones today, any colour later) with `skin_warm` derived from it by
  `palette.skin_warm()` (lips, blush, ears, nose tip). The checker's palette test requires every tone to stay
  readable in every preset's shade. Hair is slot `hair` + `hair_light`; brows and lashes use the hair slot.
- Near and mid levels of a head must answer the same channels. The far level keeps only the band shapes.

## 11. Animation clips

Clips live in **packs**, `contract.clip_packs` (`clips_core`, `clips_emote`, `clips_game`), so movement and models
are replaced independently and a game loads only the packs it needs. They are written by `art/clips/make.py` from
pose descriptions in `art/clips/defs.py` (plain Python, no Blender: `tools/art.sh build clips`).

**A pack** is a valid GLB with no mesh: its nodes are the 27 bones at rest, its root node carries
`extras.sd = { contract, id, class: "clips" }` and `extras.sd_clips = { version: 1, bones: [names], clips: [...] }`,
and one binary block holds every key. glTF animations are not used: the keys sit on a fixed grid, so a player needs
no search and no parser beyond this page. A clip entry:

| field | meaning |
|---|---|
| `name`, `dur`, `loop` | seconds; a loop's last key is a copy of its first |
| `fps`, `keys` | keys a second (7.5, 15 or 30: `contract.clip_key_fps`) and their count; `dur = (keys − 1) / fps` |
| `still` | bone numbers that keep one rotation for the whole clip |
| `moving` | bone numbers with a rotation per key. Bones in neither list are not touched (a clip for the arms or the face only) |
| `hips` | true: the hips bone also moves, as an offset from its rest place in grade 2-3 units; multiply by the band's `leg / 0.72` |
| `shapes` | names of `x_` and `h_` shapes with a weight per key |
| `off`, `len` | where the clip's keys are in the binary block |
| `bands` | `{ k1: { bones, off }, g45: {...} }`: bones whose keys differ on that band (shorter legs and smaller feet need other angles for a foot to stay planted); read these in place of the shared keys |
| `speed` | a gait in place: move the child at `speed × leg / 0.72 × playback rate` units a second |
| `travel` | a start or stop: how far the child has moved at each key (same scaling) |
| `turn` | degrees the child turns, evenly, over the clip |
| `events` | named moments in seconds (`release`, `grab`, `leave`, `land`, `knock` …) |
| `layer` | `arms`, `armR` or `face`: lay it over a whole-body clip |
| `next`, `free_feet`, `note` | the clip to go to; feet that may slide (skates); words for people |

Binary layout from `off`, little-endian: `still` × 4 int16 (x, y, z, w; value / 32767) · `keys` × `moving` × 4 int16
· if `hips`: `keys` × 3 int16 (value / 32767 = units) · `keys` × `shapes` × uint8 (value / 255) · then each band's
`keys` × bones × 4 int16. To play: find the two keys around the time, blend the two rotations in a straight line
and make the result unit length. Reference player: `SDKit.loadClips`, `SDKit.animate` in `art/viewer/clay.js`.

**Rules.** The root never moves or turns (the game moves the child) · the hips stay within `contract.clip_hips_move`
· rotations are unit length · a loop closes · a clip with its list entry is at most `contract.clip_max_bytes`
(12,000) · shapes are expression channels or hand shapes · a left-handed twin is not stored: mirror the clip (swap
L and R bone and shape names, negate the y and z of every rotation and the x of the hips). Names ending `_l` have
their `_r` twin this way.

**Measured, not only looked at** (`tools/art_check/clip_check.py`, every clip on every band, 60 moments a second):
a planted foot stays within 5 % of a step of where it first stood (`clip_foot_slide_max`), a sole goes at most
12 mm under the ground, and a hand goes at most 30 mm into the head, the default coat and trousers or the other hand
(`clip_intersect_max`; the body's shape is read from the kit's own coat and trousers).

Pets: `idle, walk, run, sit, ride_sit, perch, happy, fly` (later packages; the same pack format).

## 12. The manifest

`assets/kit/manifest.json` is written by the build (`art/manifest.py`), never by hand:

```
{ "format": 1, "generator": "snowday-art-kit", "palette_version": 1,
  "contract": { ...all of kitspec.py: classes, sockets, fit, bands, expressions, skeletons... },
  "assets": { "<id>": { "class", "version", "contract", "title", "file", "bytes", "gzip", "sha256",
                        "tris": [near, mid, far], "verts": [...], "lo": [x,y,z], "hi": [x,y,z],
                        "sockets": [...], "shapes": [...], "slot"?, "fit"?, "variant"?, "anchors"?,
                        "skeleton"?: "kid", "covers"?: [bones], "family"?, "needs"?,
                        "theme"?: { "palette": {slot: colour}, "recolour": [slots] },          (a themed home)
                        "motion"?: { "move1": { "kind", "pivot", "axis", "deg" | "amount", "period", "phase" } },
                        "source": "art/props/prop_lantern.py", "source_hash": "…" } },
  "clips": { "<pack>": { "file", "bytes", "gzip", "sha256", "clips": { "<name>": { dur, loop, fps, bytes, ... } } } },
  "totals": { "files", "bytes", "gzip", "tris_lod0", "clips", "clip_bytes", "clip_gzip" } }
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
their names (face shapes only on heads, hand shapes only on the body and the hands piece) · the fit rules of
section 9 · rigged classes carry joints and weights, the weights of a vertex sum to 255, every joint number names a
bone that class may use (a head: `head, eyeL, eyeR, tail`), `covers` names child bones; other classes carry no
weights · manifest and palette agree with the files (hashes, counts) · every hair style has every variant · the
hat-and-headphones rule · clip packs (section 11: bones, grid, lengths, unit rotations, hips limit, loops close,
size, no root).
Homes (section 16): every fixed spot of a `house_part` or a themed building is where `contract.house.spots` puts
it, a themed building carries all of them · every vertex of a building follows exactly one of `base, move1, move2,
move3` · every moving bone has a motion in the manifest and the reverse · every home the ladder, the roofs and the
themes can ask for exists, stays inside the `building` budget without its fence, has at most 4 moving pieces, no
socket twice, and all the building sockets, eight yard spots and the mailbox.
`--selftest` builds 31 broken samples from the good files and requires each to fail (among them: a home whose door
moved, a theme that lost a yard spot, a moving piece that bends, a home over the budget, a coat without
weights, a head that follows a body bone, weights that do not sum, a bone number past the end, a hand shape on a
head, a `covers` entry that is not a bone, headphone cups pushed up under the hat, a loop that does not close, a
clip that moves the root, a rotation that is not unit length).

Two more checks belong to the kit: `python3 tools/art_check/viewer_numbers.py --selftest` loads the viewer page in
a browser and requires every dressed child to stay inside the triangle budget, 2 draw calls (1 far) and the
contract's 27 bones, a crowd of 30 to play clips, and every home to be one draw call and one for each moving piece
(one in all at the far level); `tools/art_check/house_numbers.py` prints what every home costs; `tools/art_check/clip_check.py` measures every clip (section 11);
`tools/art.sh import-proof` sends the built head out as a `.blend` with shape keys and bone vertex groups and
requires it to come back through `tools/art.sh import` with the same triangles, shapes, bones and sockets.
Exit 0 pass, 1 fail, 2 cannot run.

## 15. Assumptions about packages that are not built yet

1. **F-23 (loader).** Reads `manifest.json`, loads `<id>.glb` with the vendored GLTFLoader, takes geometry and
   sockets, discards the file's material and uses one shared clay shader (reference `art/viewer/clay.js`). It
   renames `COLOR_0` to its own attribute name the way the reference does. It keeps each LOD node's transform.
2. **F-21 (quality levels).** Chooses the LOD per object (near / mid / far by screen size) and turns the grain
   texture off on low. The contract only promises that all three levels exist and are real steps.
3. **M-03 / W-21 / W-41 (houses and yards).** The homes are built (A-38, A-57): section 16 is what those packages
   read. Yard size steps add `yard_n` sockets and never renumber old ones. If those packages need other names,
   that is a minor contract change here, not code there.
4. **A-14, A-15, A-16 (the new kid): built.** Bands are measured tables, not starting values; six hair styles
   ship all four variants. Not yet a rule: clearance between two worn layers, and what a `cap` hat and a `band`
   item do when worn together (today the headphone band shows over the hat, see `art/refs/kid_hair_fit.jpg`).
5. **A-17 (assembly).** Does in the game what `SDKit.kid()` does in the viewer: applies the band table, merges head
   + hair + head items into one mesh and body + worn items into another (2 draw calls a child, 1 at the far level),
   bakes `v_` shapes, keeps `x_` and `h_` shapes live, drops body triangles under `covers`, and picks the hair
   variant from `contract.hat_needs_hair` (a worn hat's `fit` decides; an ear item's only when no hat is worn).
6. **A-20 to A-23 (clothes, hats, devices).** New pieces are files in the same slots with the same weights rule;
   a piece that is thicker than the default coat needs no body change, a piece that shows skin (short sleeves)
   lists fewer bones in `covers`.
7. **A-18 (movement).** Clips target the bone names and order of section 6; eye bones exist.
8. **A-26 (inclusion).** Decides the variety shapes list, skin and hair choices, head coverings (hair slot) and
   devices; this contract gives it parameters, not looks.
9. **A-11 (materials).** May add a small shared matcap or face-detail texture. Kit files stay texture-free either way.
10. **The build (`tools/make_web.py`).** It leaves `assets/kit/` out of the built game (`SKIP_PATHS`) because no page
    loads it yet, and `tools/ci/dist_size.py` stops if any kit file is in the built copy. The package that loads the
    kit (F-23 or A-17) removes both lines.

## 16. Homes (1.3.0; decorations, lights and smoke as modules, and their budgets: 1.4.0)

A child's home is assembled, not loaded as one file. Everything here is data in `contract.house` of the manifest
(`kitspec.py`: `HOUSE_*`); the reference reading is `SDKit.house()` in `art/viewer/homes.js`.

**The lot.** Origin on the ground under the middle of the house, +Z toward the street. The house body is 10 wide
and 5 deep (`footprint.half_x`, `half_z`); the deck is at y = 0.30 from z = 2.5 to 5.6 and a ramp (no steps: D23's
ramps for every child) comes down to the ground at z = 8.1. The fence line is today's: front at z = 13.5 with the
gate gap |x| < 1.8, sides at |x| = 7.4 back to z = 6.1.

**The fixed spots** (`contract.house.spots`; the checker holds every home file to them within 0.02):

| socket | x, y, z | what goes there |
|---|---|---|
| `door` | 0, 0.30, 2.5 | the door's foot; where the child stands to go in |
| `mat` | 0, 0.31, 3.65 | door mat |
| `wreath` | 0, 1.85, 2.7 | wreath, door sign |
| `lanternL`, `lanternR` | ∓1.3, 2.5, 2.8 | wall lanterns beside the door |
| `ramp` | 0, 0.30, 5.6 | top of the ramp |
| `yard_0`, `yard_1` | ∓1.95, 0.30, 4.05 | on the deck (today's porchLeft, porchRight) |
| `yard_2`, `yard_3`, `yard_4` | (-4.6, 0, 8.8), (-2.6, 0, 11.6), (4.6, 0, 9.2) | lawn (today's lawnLeft, lawnCenter, lawnRight) |
| `yard_5`, `yard_6`, `yard_7` | (2.75, 0, 11.4), (-6.0, 0, 12.2), (6.1, 0, 12.3) | by the walk and the two front corners: open with Big Porch and Yard (`yard_count`: 5, then 8) |
| `mailbox` | 2.3, 0, 13.8 | mailbox, outside the gate |
| `landYard` | 0, 0, 10.6 | where a pet or a visitor lands: on the walk, which is always clear (1.4.0: it was at -5.6, 0, 5.6, which is now under the wrap-around porch; nothing in the game read it yet) |
| `fence_0` to `fence_5` | the six corners of the fence line | fence lights and garlands run along them in order. They are the picket fence's and the fort wall's corners; the rail fence of the first two steps closes a smaller garden (|x| 5.9, z 6.6 to 12.7), so fence lights belong to Big Porch and Yard and later |

This is a superset of the spots the game uses today (porchLeft, porchRight, lawnLeft, lawnCenter, lawnRight,
mailbox and the door anchor); none moved. Each home also gives points of its own, which differ from home to home
and are read from the sockets, never assumed: `roof` (the highest point, for a roof ornament), `landRoof`,
`lights_0..n` (string lights, in order along the eaves), `lamp_n`, `window_n` (lit panes, for a glow at night),
`chimney` and `smoke` where there is one.

**Modules** (class `house_part`, base rule `frame`: built in the lot's frame, not centred):

| file | variants | what it is |
|---|---|---|
| `home_body` | `s1`, `s2` | walls, windows, door: one storey (wall top y = 4.0) or two (7.0): `contract.house.wall_top` |
| `home_porch` | `stoop`, `lit`, `big` | the deck and ramp; a gabled porch roof and two tall light masts beside the house; the wrap-around porch 14 wide with lean-to roofs, rails, a swing that sways and a bench, its corner posts the masts |
| `home_roof` | `plain`, `star`, `candy`, `rainbow`, `toadstool`, `aurora`, `icecrown`, `woolhat` | built at y = 0 = the wall top: the assembler lifts it by `wall_top` of the body |
| `home_castle` | `s1`, `s2` | Snow Castle Trim: two corner towers taller than the ridge with pointed caps, banners and pennants, snow battlements along the ridge |
| `home_fence` | `rail`, `picket`, `fort` | the fence: a rail fence round a small garden; a picket fence round the whole lot with a roofed gate; `fort`, the snow-fort wall that comes with Snow Castle Trim |
| `home_lights` (decoration) | `eave`, `lit`, `big` | Porch Lights' strings of coloured bulbs: along the eave and up the roof edges (`eave`: built at the wall top and lifted like a roof), and on the porch and out to the masts (`lit` or `big`, to match the porch) |
| `home_dress` (decoration) | `wreath`, `lantern`, `mat`, `mailbox` | the classic door things every home starts with (today's game gives every home these); the game leaves one out when the child has put another thing at that spot |
| `home_smoke` (decoration) | | chimney smoke, one moving piece; only with a roof that has the chimney (`chimney_roofs`); M-09 shows it when the child is online |
| `theme_<name>` (class `building`) | `cat, dog, snowfort, icecastle, workshop, aquarium` | a whole house: replaces body, porch, roof and trim; the fence stays |

**Which modules** (`kitspec.house_parts(steps, roof, theme)`): body `s2` with `two_storey`; porch `big` with
`big_porch`, else `lit` with `porch_lights`; roof = the chosen special roof if `star_roof` is owned, else `star`
with `star_roof`, else `plain`; `home_castle.<body>` with `castle_trim`; fence `fort` with `castle_trim`, else
`picket` with `big_porch`, else `rail`. Decorations: the four `home_dress` files (or the ones asked for), `home_lights.eave`
and `home_lights.lit|big` with `porch_lights`, `home_smoke` where the roof has a chimney. A theme replaces all but the
decorations and the fence; a themed home has no eave strings of its own (the game hangs lights on its `lights_n`).
`kitspec.house_split(parts)` gives (building, decorations, fence). Files whose id starts with an entry of
`contract.house.lifted` are built at the wall top and lifted by `wall_top` of the body.

**Colours.** One material a home. Slots: `main` walls, `trim`, `legs` roof, `accent` door and shutters, `fluff` the
pale partner the others are mixed with. `contract.house.colours` has six sets. A themed home starts from its own
`theme.palette` and takes from the child's set only the slots in `theme.recolour`.

**Moving pieces.** A building may carry the bones `base, move1, move2, move3`; every vertex follows exactly one
(weight 255), so a moving piece is rigid. What it does is data: `motion` in the manifest, kinds `spin` (round `axis`
through `pivot`, one turn a `period`), `sway` (`deg` to each side) and `bob` (`amount` along `axis`). The assembler
splits each moving bone's triangles into its own small mesh and moves that mesh's matrix: **no skinning shader, no
bone uniforms**. At the far level, on reduced motion, and wherever the game wants one draw call, the moving pieces
stay merged at their rest pose. At most 5 moving pieces in a home (`movers_max`; the top step has the star, two
pennants, the swing and the smoke).

**Cost.** One draw call for everything that stands still, fence and decorations included, and one for each moving
piece. Triangle budgets, near / mid / far, checked for every home the ladder and the roofs can ask for: the building
(body, porch, roof, castle trim together) 7,000 / 2,500 / 800 (`home_tris`); a theme 6,000 / 2,500 / 800 (the building
class); the decorations together 1,500 / 700 / 220 (`dress_tris`); the fence 1,600 / 800 / 250. The near budget of an
assembled building is 1,000 above the building class because the top step is six purchases in one picture and only
the one or two homes nearest the camera are ever at the near level (DIRECTION 20 has the measurement).

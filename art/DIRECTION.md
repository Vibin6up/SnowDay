# Snow Day art direction book

The look in rules a builder can follow and a checker can test. Decision D23 chose the style: **Storybook Clay
Winter** by day, **Northern Lights Glow** as the twilight and night lighting of the same world. Decision D58 says the
production characters are a full redesign. The owner's bar: "it should visually look like and physically play like a
professional educational game development studio has produced it", on school Chromebooks.

Exact values live in `art/palette.py` (colours, surfaces, light presets) and `art/kitspec.py` (sizes, budgets, fit
numbers). The interface is `art/CONTRACT.md`. This page explains and judges; if it disagrees with those files, the
files are right. Pictures in `art/refs/` are rendered by `tools/art.sh refs` from the same exported files the game
would load. (Kit files rebuild byte for byte; these review pictures are ray-traced and differ by a few bytes a run.)

Contents: 1 the look in one paragraph · 2 palette · 3 surfaces · 4 shape language · 5 children: the new character
direction · 6 grade bands · 7 faces · 8 what is forbidden · 9 colour without textures · 10 budgets · 11 what was
measured · 12 honest review of the first slice · 13 scripts, hand sculpting and paid tools · 14 what the next
packages do first · 15 to 19 the new kid and its movement · 20 homes: the ladder, the roofs, the themes, the street.

## 1. The look in one paragraph

A small winter town made by hand out of soft clay, wool and painted wood, lit by a low warm sun, with blue (never
grey) shadows. Everything is a little chunky and a little uneven, as if thumbs shaped it. At night the same town sits
under a green and violet sky and every window, lantern and string light glows warm against deep blue snow. Children
are sculpted, appealing, clearly stylised characters with real faces, not balloons with dots.

## 2. Palette

`art/refs/palette_material_board.jpg` shows every value. Rules:

1. **Named roles only.** A script never writes a colour number; it names a role (`snow_shade`, `iron`, `berry`) or a
   player slot (`main`, `hat`, `skin`). 44 world roles, 15 slots.
2. **Snow is never pure white and shade is never grey.** Lit snow is `#EEF4FB`, snow shade `#B9CDEB`. Baked shade
   multiplies by a cool blue (`#8F9BD9`), on skin by a warm rose (`#D48C78`).
3. **Warm against cool.** Things that matter to play (doors, lanterns, children's coats, rewards) are warm or
   saturated; the world behind them is cool and paler. One accent colour leads each asset; trims are quieter.
4. **Six light presets**, each a full set (sun direction, lit colour, shade colour, rim, three sky colours, fog,
   ground, lamp strength, glow strength): `morning`, `midday`, `golden` (the day look), `twilight`, `aurora` (the
   night look), `indoors`. A preset changes uniforms only; no model and no shader is rebuilt.
5. **Night is blue, not black.** In `aurora` the darkest shade on a lit object is `#5856B6`; rim light is aurora
   green from one side and violet from the other; lamps count 1.35 and glow surfaces 1.75 times.
6. **Skin: 8 tones, hair: 10 colours (three are play colours), eyes: 6.** `palette.py` checks that every skin tone
   keeps contrast against its own shade, lips and brows in every preset (`python3 art/palette.py`, exit 0).

## 3. Surfaces: one shader, twelve recipes

A model never brings a material. Each triangle names a **family**, and the one shared shader turns that into light
behaviour (numbers in `palette.FAMILIES`; Blender review renders read the same table, so the two pictures agree).

| family | how light behaves | roughness in Blender | used for |
|---|---|---|---|
| clay | soft wrap 0.35, faint highlight, light rim | 0.80 | the default: painted clay |
| snow | wraps far round (0.60), no highlight, strong sky rim, rare tiny glints | 0.95 | caps, drifts, snowmen |
| wool | wraps 0.55, no highlight, broad soft nap at grazing angles | 1.00 | knit, felt, fleece |
| wood | like clay, a little drier | 0.85 | timber, bark, sticks |
| metal | little wrap, clear highlight | 0.35 | iron, brass, tin |
| ice | bright tight highlight, strongest rim, a few glints; opaque | 0.12 | ice, glass, icicles |
| glow | gives light, ignores shade, stronger at night | 0.60 | panes, flames, bulbs |
| skin | one smooth turn from light to shade, warm shade, no grain | 0.70 | skin |
| hair | broad sheen | 0.65 | hair, brows, fur |
| gloss | tight bright highlight | 0.08 | wet noses, glazed things |
| eye | keeps half its own colour whatever the light; no highlight but the painted one | 0.30 | eyes: whites stay white in shade and at night |
| shell | like clay with a soft sheen and a third of the grain | 0.70 | padded cloth with a smooth face: puffer coats, snow trousers, boots |

Rules for making things look hand-made (helpers in `art/clay.py`):

- **Clay softness.** Light falls in three soft bands, not a smooth gradient and not hard toon steps. Skin is the
  exception: one smooth turn (bands on a face read as dirt).
- **The hand-made bevel.** No edge is sharp. Hard objects use rounded boxes and squircle lathes with a corner radius
  of at least 0.02 (a lantern post) and usually 6 to 12 % of the part's size. Soft objects are built as fields and
  blended with a fillet of 0.02 to 0.08 where parts meet (`U(k, …)`), so joins look pressed together, not glued.
- **Wobble.** Every asset gets a small, seeded unevenness: `wobble()` 0.003 to 0.006 on hard things, `handmade()`
  up to 0.012 on snow. Never more: it must read as hand-made, not as damaged. Seeds are fixed, so builds repeat.
- **Grain.** One shared 64×64 noise texture, made in code, gives a faint surface tooth to everything but skin and
  glow. It is the only texture. Low quality turns it off.
- **Baked shade.** Creases and undersides are darkened once at build time (`bake_ao`) into vertex alpha, at most
  about 30 % and always tinted. It replaces real-time shadows on small things.
- **Snow sits on things**: a rounded pillow that droops over an edge, thick enough to see (at least 0.03), with one
  or two short icicles on eaves. **Wool** has ribs as real geometry on cuffs, stripes as slot mixes. **Wood** shows
  its form (plank, log, twig), never a grain texture. **Metal** is dark iron with brass details. **Ice** is pale
  blue with a white rim. **Glowing things** carry a warm gradient (bright core, amber edge) and light their
  neighbours through at most 3 lamps a scene.

## 4. Shape language and silhouette

- **Chunky, rounded, slightly top-heavy.** Roofs overhang, lids are big, bases are wide. Thin parts (twigs, wire,
  icicles) are thicker than life: nothing thinner than 0.012, so it survives at 40 px.
- **One big shape, one medium, a few small.** Lantern: body, roof with snow, ring. Snowman: three balls, bucket and
  scarf, coal and carrot. If the silhouette alone does not say what it is, the design is not finished.
- **Asymmetry on purpose**: a tilted bucket, a scarf tail to one side, snow heavier on one eave.
- **Silhouette test**: every asset must read as a black shape at 64 px (48 px for the far level).
- **Curves from big to small** (a slow curve ending in a quicker one); no perfectly straight lines longer than 0.3.
- Detail levels keep the silhouette and drop the inside: the far level of the lantern still has its roof, ring and
  glowing block.

## 5. Children: the new character direction

The owner asked for heads and bodies that are "more realistic", closer to the quality of a feature-animation
character than today's "balloon look", with "better chin/facial features sculpted in Blender". That names a
**quality bar, not a studio to imitate**. In rules:

**What "more realistic" means here**

1. **The head has structure.** A cranium wider at the back than the face, a brow that sits over the eyes, eye
   sockets, cheeks with their own volume, a small modelled nose with a bridge and a tip, a jaw that turns under the
   cheeks, a chin, ears with a rim, and a neck that grows out of the shoulders and into the skull.
2. **Eyes and mouth are sculpted, not drawn on.** Real eyeballs sit in sockets under real lids; lips have volume;
   there are teeth and a tongue behind them. Expression comes from moving geometry (section 7).
3. **Hands have a thumb and fingers** at the near level (four fingers, simplified, short and soft); mittens when
   dressed for snow. Feet are boots with a sole and a toe.
4. **Bodies have believable simple anatomy**: a ribcage and hips under the coat, shoulders, elbows and knees in the
   right places, weight on the feet.
5. **Materials stay Storybook Clay** (D23): the realism is in form, not in surface. No pores, no hair strands, no
   cloth weave, no photographic anything.

**Where it stops**

- Still clearly stylised children: the head is about a quarter to a third of the height (section 6), eyes are 1.3
  to 1.5 times life size, the nose is small, features are simplified to a few clean forms.
- **Never uncanny.** No skin detail, no realistic teeth or gums, no eye veins, no realistic iris texture, no
  wrinkles. If a face looks like a small adult or a doll, it is wrong: go rounder, simpler, bigger-eyed.
- **Never a likeness** of a real child, and never built from a photo or a scan.
- **Never a copy** of any studio's or game's characters or their signature design tricks. Our own shapes.
- Friendly and readable at 64 px comes first. Where structure and readability fight, readability wins.

**How: a sculpted head that carries a designed face** (two studies, section 12; the built kid, section 15)

The first study modelled the face the anatomical way (eyeballs in sockets, a cut mouth with teeth). It had structure
and less charm than today's kid. The charm of a child character is in a *graphic* face: big simple eyes, a clean
smile, soft blush, nothing fussy. So the rule is: **sculpt the head, design the face.**

1. The head is sculpted clay: cranium, full cheeks, a small defined chin, a soft jaw, a button nose with a bridge,
   a soft brow, ears, a neck. This is what the profile and the three-quarter view show.
2. The eyes are big designed shapes: an opening in the skin with a clean outline, a white, a large iris that nearly
   fills the opening from lid to lid, a pupil, ONE crisp highlight on the same side of both eyes, a near-black
   upper lid line with a small flick. Behind the opening is a simple eyeball, so the eyes can **look** somewhere;
   the lids are the skin itself, so a blink is skin closing, not a piece sliding over.
3. The closed mouth is one clean near-black line in a pressed-in smile with lifted corners, over a soft lower lip.
   The open mouth is a real opening with depth: a dark inside, one soft band of upper teeth and a tongue. Never
   single teeth, never a flat bar.
4. A smile is corners up + cheeks up + lower lids up. The lower lids are what makes a smile look felt.
5. Brows are single soft shapes, level with a gentle arch. Never lower at the outside than at the inside.
6. Lines that carry the face (lid line, smile line) are near black on every skin tone: a maroon line vanishes on
   deep skin tones. Brows take the hair colour.
7. The far detail level is its own design, not a thinned copy: no openings, a bigger eye on the surface, a wider,
   thicker smile ribbon. It is the face for every head smaller than about 50 px.

**The body** (built in A-15; pictures `art/refs/kid_bands.jpg`, `art/refs/kid_poses.jpg`)

8. A child's body, not a column: narrow sloping shoulders, a coat that widens to the hem, legs that taper to the
   boot, a gap between the legs, arms that hang a little away from the coat. The silhouette shows two arms, two
   legs, two hands and the hair shape at 48 px.
9. Hands are mittens first: a palm, a thumb that is always visible, one finger block; big for the arm (children's
   mittens are). They open to wave and close round a snowball, a rod or a rope.
10. Boots are chunky with a fleece top; trousers go into them. Feet are a little too big on purpose: weight.
11. The winter outfit is five pieces in five slots (coat, trousers, boots, mittens, scarf), each recoloured by
    palette slots (`main, trim, legs, boot, mitten, accent`), each replaceable by a later piece (A-23).
12. Joints never show: shoulders and hips are inside the coat and the seat; elbows and knees bend as a soft curve.

## 6. Grade bands: three bodies, one head size

Children's heads grow little from age 5 to 11; their bodies grow a lot. So the bands are **not scaled copies**:
the head is 0.48 high for everyone and the rest changes. Picture: `art/refs/kid_bands.jpg` (the three bands to one
scale, beside today's kid, and as silhouettes). Numbers are measured from the built kid (`contract.bands`).

| | K-1 | grades 2-3 | grades 4-5 |
|---|---|---|---|
| height | 1.56 | 1.80 | 2.06 |
| heads tall | 3.24 | 3.75 | 4.30 |
| legs, share of height | 40 % | 45 % | 49 % |
| leg length (hip to sole) | 0.54 | 0.72 | 0.91 |
| arm length (shoulder to wrist) | 0.40 | 0.48 | 0.58 |
| shoulder width (joint to joint) | 0.33 | 0.36 | 0.40 |
| hands / feet | 0.93 / 0.94 | 1 / 1 | 1.08 / 1.10 |
| trunk | 7 to 10 % shorter, a little deeper (tummy) | | 8 to 10 % longer; chest 11 % wider, hips 4 % wider |
| face | round cheeks, short chin (−0.072), eyes 8 % bigger | middle (−0.085) | longer jaw and chin (−0.100), slimmer cheeks, eyes 7 % smaller |

**One head size for all bands: decided with pictures.** In `kid_bands.jpg` the same head on the K-1 body reads as a
five-year-old (3.2 heads tall, short legs) and on the 4-5 body as a ten-year-old (4.3 heads, legs half the height).
Head size scaled with the body was tried in the viewer (`art/viewer/?set=bands&today=0&heads=0.88,1,1.10`, and
0.94, 1, 1.05; the trial is the last row of owner sheet 1): the smaller head turns the K-1 child into a shrunken
older child and the bigger head turns the 4-5 child into the 2-3 child drawn larger. The ages flatten, which is
the opposite of what bands are for. What changes with age above the neck is only below the brow: K-1 gets fuller cheeks, a shorter chin
and bigger eyes; grades 4-5 a longer lower face and smaller eyes. The cranium, the ears and the eye centres do not
move, so every hat, band and pair of glasses fits every band (shown in `art/refs/kid_hair_fit.jpg`).

**One set of files, three bodies.** A band is a table of bone positions and a stretch per bone (`CONTRACT.md` 6),
applied when a child's look is built. Arms and legs stretch along the bone only (a 4-5 leg is 26 % longer and 6 %
thicker), so older children look longer, not inflated. Hands and feet scale a little so that they stay big for a
small child and do not become huge on a tall one.

Students never see a grade label; a band is only a body.

## 7. Faces

1. **Always friendly.** The resting face is a slight smile (`neutral` = 30 % smile). No expression in the set is
   angry, mocking or frightened; `worried` and `sad` are soft and brief. Brows rest level or slightly raised.
2. **Readable at 64 px, checked at 36 px** (a head in the town today is about 35 px). At that size a face is three
   things: two dark eyes with one catch light each, and a mouth. So: iris and pupil dark and large; one painted
   catch light at upper left of each eye, never removed; the mouth line and brows at least 1.5 px thick at 64 px,
   which means a **darker lip line and brow than realism would paint**.
3. **Eyes fail first.** Eyes are big designed shapes (section 5), low on the face and wide apart, looking very
   slightly inward. The upper lid line rests on the top of the iris (white all round looks startled). The white is
   a warm off-white that stays white in shade and at night (surface family `eye`). Both eyes must look at the same
   point; gaze is two bones.
4. **Expression interface**: named shapes blended live (`x_blinkL, x_blinkR, x_smile, x_open, x_ooh, x_frown,
   x_wide, x_squint, x_browUp, x_browDown, x_browSad, x_cheek`); nine expressions are weight lists over them
   (`kitspec.EXPRESSIONS`: neutral, smile, happy, laugh, surprised, thinking, worried, sad, determined), and two
   carry a gaze (thinking looks up and aside, sad looks down). A smile must move cheeks and lower lids, not only
   mouth corners. Blink is automatic. Gaze is two bones, at most 12° sideways and 9° up or down. Picture:
   `art/refs/kid_faces.jpg`.
5. **Face variety** is a few numbers (chin, cheeks, nose, eyes, ears: the `v_` shapes) plus skin, hair and eye
   colour. Variety never touches the cranium, so hats and hair still fit. A-26 decides the list.
6. **Budget for a head**: 2,800 / 1,300 / 320 triangles, at most 12 live channels (8 blended at once: r128's
   limit), 2 eye bones, no face texture. Reasons in section 10. Built: 2,484 / 1,196 / 304.
7. **Which face at which size**: near level for a head of 120 px and more (closet, your own child close up), mid
   level from 50 to 120 px, far level under 50 px (the town). At 36 px the far level reads best: its eye is one
   bigger shape and its smile a thicker ribbon; the mid level's lids and brows start to merge there.
8. **Skin stays skin-coloured in every light.** Blue northern-lights light on brown skin gives mauve. Each light
   preset has a `skin_keep` (0.2 by day to 0.85 under the northern lights): that share of the light on skin keeps
   its brightness and loses its colour, so a face at night is a darker, slightly cool version of itself, never
   purple or green. It is one `mix` in the shader (`art/viewer/clay.js`), for the `skin` family only. Picture:
   `art/refs/kid_row_town.jpg`.

## 8. Forbidden

- Photo textures, scanned materials, photogrammetry, realistic skin, realistic hair strands, PBR realism.
- Sharp edges, mirror chrome, lens flares, grime, rust, blood, weapons, anything scary, spooky or gross.
- Grey or black shadows; pure white or pure black anywhere except pupils and catch lights.
- Brand look-alikes (logos, recognisable products, sports marks) and anything that copies an existing game's, film's
  or toy line's characters, creatures, buildings or signature shapes.
- A likeness of a real person. Any real name in an asset.
- Downloaded models, textures, fonts, brushes or matcaps: everything is made by scripts in this repo (or by an
  artist we hire, section 13), so the licence is ours.
- Transparency that needs sorting, more than one material in a kit file, more than three lit lamps in a scene.
- Stereotypes: skin tone never limits hair, clothes, face shape or anything else; devices and coverings are
  ordinary choices, drawn with the same care as hats.

## 9. Colour without textures (the chosen strategy, and why)

**Vertex colour, palette slots and surface families; no textures in any kit file; one shared material.**

- On weak integrated GPUs the limits are, in order: memory, draw calls, filled pixels, and only then triangles.
  Today's town already uses 45 textures and 241 draw calls. A texture atlas per asset adds memory and a material
  per atlas; a shared atlas needs UV unwrapping by script (fragile, with visible seams) and blurs at distance.
- Vertex colour costs 4 bytes a vertex, needs no UVs, no extra downloads, no texture decode pauses, no mip
  shimmer, and one material draws everything, so different assets can share state and static props can be merged.
- Recolouring (a child's coat, a house theme) is 16 colours in a uniform array: no new model, no new texture.
- **Cost**: colour can only change where there is a vertex. Fine patterns (plaid, print, freckles) are not possible
  this way; stripes and two-tone are. Blush and shade on a 2,000-triangle face are coarse (section 12). A-11 may
  add one small shared detail atlas if patterns are wanted; the format has room (`TEXCOORD_0` is not used).
- **Sculpted heads: real geometry, not normal maps.** Our forms are smooth and large; a normal map adds
  fine detail that this style forbids, and costs UVs, a tangent per vertex, a texture per head (or an atlas that
  limits variety), and per-pixel work on the very GPUs that are short of fill rate. 2,800 triangles of real form
  give a true silhouette (chin, nose, cheek in profile), work with shapes for expression, and drop to 320 at
  distance. Measured: a head costs 2 draw calls with hair and 0 texture bytes.
- **Format**: 20 bytes a vertex, positions as 16-bit integers (`KHR_mesh_quantization`, which the game's vendored
  r128 loader reads with no decoder), three detail levels a file. No Draco, meshopt or KTX2: no decoder is vendored.
- **Low quality level** (`?q=low` in the viewer): the same shader works out the light per vertex and the pixel
  stage is a single mix. Measured on software drawing it is 2.8 times cheaper for the same picture of small things.

## 10. Budgets, with reasons

Per class, triangles at near / mid / far and file size (table in `CONTRACT.md` 5, data in `kitspec.CLASSES`).

- **Scene targets**: town 160,000 triangles and 90 draw calls (130 with children); low mode 90,000 and 45 (75); a
  mini-game 120,000 and 70. Today's town measures 392,619 triangles, 241 draw calls and 45 textures, so the target
  is roughly **40 % of today's triangles and draw calls** with better-looking things, which is what a Chromebook
  with an integrated GPU needs to hold 30 frames a second with questions on screen.
- **A dressed child: 8,800 / 4,200 / 900 triangles and 2 draw calls** (today: about 9,040 triangles and 18 draw
  calls; near and mid were 8,000 / 4,000 until round two, section 16). 12 children near the camera are then 24 draw calls instead of 216. That is the largest single saving.
  At the far level a child is **1 draw call**: a class of 30 in the town is 30 draw calls, not 540.
- **Budget change, with its measurement.** The figure covers body or outfit, head, hair and **one** head item;
  each further item (headphones under a hat, glasses, a pack) may add its own class budget. Reason: the built
  winter child is 7,184 / 3,520 / 803; with a wool hat AND headphones it is 7,856 / 4,091 / 947. Holding two head
  items inside 900 at the far level would mean cutting the face or the hair of every child for the few who wear
  both; 30 such children at the far level are 26,057 triangles in the whole scene and 21.7 ms a frame on software
  drawing (section 11), so the extra 47 triangles a child cost nothing measurable.
- **The default outfit hides the whole body**, so the body's 1,840 triangles are not drawn under it: coat 1,560 +
  trousers 756 + boots 620 + mittens 300 + scarf 216 = 3,452 near.
- **Head 2,800**: the face is what a child looks at; it gets a third of the character. Below about 2,000 the mouth
  corners and lids break; above 3,000 nothing visible improves at the sizes we show (closet head is about 170 px).
- **Hair 1,500, hat 900**: silhouette pieces; they need volume, not detail.
- **Props 800, trees 1,500, buildings 6,000**: a street of 8 houses, 12 trees and 40 props is 98,000 triangles at
  the near level and about 45,000 with distance levels: inside the town target with room for children.
- **A home: the building budget without its fence, and 1,600 / 800 / 250 for the fence** (section 20). Budget
  change, with its measurement: a fence was not counted when 6,000 was set. The top home is 5,870 / 2,118 / 697
  and its snow-fort wall 1,581 / 792 / 194; ten homes with fences, eleven pines and yard props are 19,109
  triangles on screen from the town's camera and 19.8 ms a frame on software drawing (empty picture: 13.7 ms).
- **Detail steps 62 % and 30 %**: a step smaller than that is not worth a second mesh.
- **Bones: child 25 (limit 28)**, 4 influences a vertex. r128 uploads bone matrices as uniforms on weak GPUs; under
  about 30 it stays on the fast path everywhere. Pets 16, rides 6, buildings 4 (door, flag, chimney smoke, sign).
- **Shapes: 8 blended at once** (r128's limit), so an expression uses at most 6 channels plus 2 blinks.
- **Textures: 0 bytes from the kit**; shared: one 64×64 grain (5,461 bytes with small copies). A-11 may add at most
  two 256×256 shared textures.
- **Bytes**: the kit is 35 files, 1,337 KB raw, 711 KB gzipped. One child needs body, head and outfit (410 KB raw,
  159 KB gzipped, once for all children and all bands) plus one hair file per style and variant in use (25 to 39 KB
  raw, 15 to 23 KB gzipped each). The head is 194 KB raw (78 KB gzipped) with 14 shapes stored sparsely. All 24
  hair files are 833 KB raw, 509 KB gzipped: the loader fetches a style's variant when a child wears it, never all.
  Hair compresses badly (bumpy surfaces); if the first download matters, thin the three variants that differ little
  (`perch` is nearly `open`) into one file with a shape. Not done here: it needs a loader change (A-17).

## 11. What was measured

Viewer page `art/viewer/` at 1366×600 with the game's own three.js r128 (`python3 tools/art_check/viewer_numbers.py`).
Software drawing (SwiftShader, no graphics card) is the stand-in for the weakest school machine; it is slower than
any real Chromebook GPU, so read it as a ceiling, and as a comparison with today's game on the same machine.

| page | draw calls (kit) | triangles | texture bytes (kit) | graphics card, ms | software, ms |
|---|---|---|---|---|---|
| empty sky (floor of the measurement) | 1 (0) | 528 | 5,461 (0) | 0.4 | 17.7 |
| three props, day | 10 (6) | 7,576 | 9,557 (0) | 0.7 | 37.3 |
| three props, northern lights | 10 (6) | 7,576 | 9,557 (0) | 0.6 | 45.5 |
| three props, far level | 10 (6) | 1,636 | 9,557 (0) | 0.6 | 33.6 |
| three props, low quality, day / night | 10 (6) | 7,576 | 4,096 (0) | 0.4 / 0.5 | 13.3 / 19.4 |
| 40 rows of props (stress), high | 283 (240) | 280,576 | 9,557 (0) | 3.5 | 229.3 |
| 40 rows, low quality, mid level | 283 (240) | 138,536 | 4,096 (0) | 3.2 | 53.1 |
| 12 heads with hair and coats, day / night | 37 (36) | 58,632 | 5,461 (0) | 0.9 / 1.1 | 79.4 / 87.1 |
| 12 heads, low quality, mid level | 37 (36) | 28,344 | 0 (0) | 0.6 | 19.5 |
| today's kid beside the new bust, large (first slice) | 12 (3) | 14,086 | 5,461 (0) | 1.0 | 44.5 |
| **today's town, for scale** | 241 | 392,619 | 45 textures | | about 500 |

**The new kid** (same page, same machine, whole body with the winter outfit; "kit" = the child's own draw calls and
triangles; software = SwiftShader with no graphics card, median of 40 frames, 90th percentile in brackets):

| page | kit draw calls | child triangles | graphics card, ms | software, ms | software, CPU slowed 4×, ms |
|---|---|---|---|---|---|
| one child large, near level, high quality | 2 | 7,184 | 0.5 | 39.6 (44.9) | 34.5 |
| one child large, mid level | 2 | 3,520 | 0.9 | 37.8 | 35.9 |
| one child large, far level | 1 | 803 | 0.7 | 35.0 | 35.3 |
| K-1 child, wool hat and headphones, near | 2 | 7,856 | 0.5 | 42.9 | 40.7 |
| empty sky at low quality (the floor) | 0 | 0 | 0.3 | 13.4 | 12.0 |
| **1 child at town size (36 px head), far level, low quality** | 1 | 797 | 0.6 | **12.0 (14.9)** | 13.1 (15.5) |
| 10 children at town size, far, low, day | 10 | 887 at most | 1.2 | 20.5 (25.2) | 18.5 |
| **30 children at town size, far, low, day** | 30 | 947 at most (26,057 in the scene) | 2.4 | **21.7 (25.9)** | 30.9 (40.7) |
| 30 children, the same under northern lights | 30 | 947 at most | 3.5 | 28.9 (34.3) | 59.0 (67.2) |
| 30 children at the MID level and HIGH quality (what not to do) | 60 | 4,091 at most (110,119) | 3.6 | 115.8 | 154.6 |

Reading: one child at town size costs nothing that can be measured above the empty page. A whole class of 30 at
town size at low quality is about 9 ms above the empty page on software drawing (22 ms a frame, 45 frames a
second), and 31 ms with the processor slowed four times (the slow part is then the 30 skeletons in JavaScript, 25
bones each, not the drawing). The same class at the mid level and high quality is five times as expensive: the
town must use the far level and the low path for crowds on weak machines. Bones: every child measured has 25.

Software timings move with whatever else the machine is doing: runs on a busy machine were up to three times as slow
(37 to 126 ms for the day props at high quality, 13 to 22 ms at low). The ratio is the finding, not the absolute number.

Reading: on software drawing the cost is pixels, not triangles (the empty sky alone is 18 ms; the far level saves
little). The per-pixel clay shader is the expensive part, so the **low quality level matters more than detail
levels** for the weakest machines: it makes the props 2.8 times cheaper, and the stress page 4.3 times together with the mid detail level. Today's
town takes about half a second a frame on the same software path, so the budgets in section 10 are a large step in
the right direction, but only a real Chromebook can confirm the frame rate (F-21 should measure on one).

## 12. Honest review of the first slice

Pictures: `art/refs/props_day_night.jpg` and the owner set in `shots/review/`. (The study head, its hair and its
bust were replaced by the built kid of section 15; the study pictures are in the history of this file's folder.)
Three passes were made on the props and three on the head. What an art director would say:

**Porch lantern**: the strongest piece. Chunky iron, a snow pillow with icicles, a warm block of light; at night
it carries the Northern Lights look by itself. Weak: the far level's roof is a flat plate; the glass is an opaque
glowing block, so there is no flame inside to look at up close.

**Snowman**: instantly readable, charming, good silhouette (bucket, scarf, waving twigs). Honest verdict beside
today's game: **different more than better**. Today's snowman is also a clean, friendly snowman. The new one wins
on softness, the scarf and the night picture, not on idea.

**Wool hat**: reads as knit thanks to real ribs on the cuff and a bobble; stripes recolour. The dome is too smooth
to say "wool" up close: it needs a few knit rows as geometry or the shared detail texture.

**Sculpted head, first study** (eyeballs in sockets, a cut mouth with teeth; kept in the owner's comparison sheet):
structure yes, charm no. The resting mouth looked uncertain, the laugh was a grimace with a tooth bar, the brows
read worried, the eye whites went blue in shade, the hair was a blob, and at town size today's kid read better.

**Sculpted head, second study: designed face** (2,724 / 1,296 / 314 triangles; 8 shapes; with hair and coat 3 draw
calls, 0 texture bytes). Three passes. Beside today's kid, at the same sizes, in the browser:

- *Large (380 px head)*: **better than today's kid.** A real head shape with a chin, cheeks and a nose in profile;
  big clear eyes with one highlight; a clean smile; the smile reaches the eyes; the laugh reads as joy.
- *Closet size (170 px)*: **better.** Eyes and smile are stronger than today's and the head has form.
- *Town size (36 px)*: **better by a small margin, at the far detail level.** Two eyes with whites read more
  clearly than today's and the smile is a visible arc where today's is a dot. At the near detail level the smile
  line is too thin for 36 px, so the town must use the far level (as it would anyway).
- *Northern lights*: whites stay white and the face reads; the skin still goes mauve (the light is blue). A warm
  fill or a rule for skin at night belongs to A-11.

What is still off, plainly:

- The jaw outline shows its triangles at the lower cheek (1,800 triangles of skin is thin for a hero head).
- Lids are layered pieces that slide over the eye. In the game's renderer they are invisible until they move; in a
  ray-traced picture their edges show as faint rings, and a half-raised lower lid is a shape, not a fold of skin.
- The eyes cannot turn yet: with designed eyes the gaze is an iris that slides, which needs its own two shapes.
- The laugh's corners are a little sharp and the open mouth is flat: fine from the front, thin from the side.
- The hair is now a designed, simple style made of a few large locks with a clean hairline, but it is one style, it
  covers most of the forehead, and the locks are softer than drawn hair clumps would be.
- Blush and shade are still per-vertex and coarse. The skin has no warm light from below the chin.

**Would the props look better in today's town?** The lantern and the night look: yes. The snowman and hat: about
level, and they would look out of place beside today's harder, shinier objects until the whole set changes. The
value of this package is the pipeline, the contract and the budgets, not three props.

**Top weaknesses then, in order**: (1) the head's silhouette and lids are script-quality, not sculptor-quality;
(2) the eyes do not turn and the open mouth is flat; (3) one hair style, soft locks, coarse per-vertex blush.
Section 15 says what became of each.

## 13. Scripts, hand sculpting and paid tools

Scripts are right for everything that is a system: props, buildings, trees, hats, the fit rules, colour variants,
detail levels, repeatable builds, and for the head's *structure* (skull, sockets, anchors, shapes interface).
They are the wrong tool for the last 20 % of a hero face: mouth corners, lid edges, the exact curve of a cheek into
a smile and hair with real flow are judged by eye and adjusted by hand in minutes, where a script takes hours per
try and still looks mechanical.

**Recommendation** (D22 allows hand work and paid tools as an option): keep everything script-built, and spend a
small amount of skilled sculpting time on **three hero pieces only**: the base head with its 12 expression shapes,
one pair of hands, and 4 to 6 hair styles. The artist works in Blender (free) on top of the script's head, keeps the
vertex order, the anchors and the fit skull, and the result comes in through `tools/art.sh import`, which runs the
same contract checker. No game code changes (D58). Nothing needs to be bought: Blender's sculpt tools are enough.
A paid sculpting tool is only worth it if the artist already works in one. Nothing needs to be downloaded. If no
artist is available, the second study shows scripts can reach "better than today's kid" at every size; what they do
not reach is the last polish of a hero piece.

**What a hand sculpt or a paid tool would still add**: a smooth, intentional jaw and cheek outline; real lid folds
and a lower lid that bunches when smiling; an open mouth with depth; hair locks with flow and a hairline designed
per style; hands. **What to ask a sculptor or a tool for, so the result drops into the contract** (give them
`art/CONTRACT.md` sections 2, 6, 8 and 10 and the file `assets/kit/kid_head.glb` as the size and anchor guide):
one stylised child head and neck, front, side and three-quarter views agreed first as drawings; neutral pose,
mouth closed in a slight smile, eyes open; Y up, +Z out of the face, origin at the head pivot, 0.48 units from chin
to crown; cranium within 0.006 of the fit skull above the hat line and the 11 fixed anchors within 0.002; quad
topology with edge loops round the eyes and mouth and along the jaw, at most 2,800 triangles when triangulated,
plus hand-made 1,300 and 320 versions named `_lod0`, `_lod1`, `_lod2`; eyes, lids, brows and mouth parts as
separate pieces inside the same mesh; no textures and no UVs needed: flat vertex colours, with material names
giving the surface family and palette slot (`skin+slot_skin`, `eye`, `hair+slot_hair`); shape keys with the same
vertex order named `x_blinkL, x_blinkR, x_smile, x_open, x_squint, x_browUp, x_browDown, x_browSad, x_ooh,
x_frown, x_wide, x_cheek` and `v_bandK1, v_band45`; empties named `sock_<anchor>`; delivered as one `.blend` (or
`.glb`) with sculpt source kept. Hair: 4 to 6 styles in four variants each (`open, band, cap, perch`) against the
same fit skull, at most 1,500 triangles. Hands: one pair, mitten and bare, at most 300 triangles each.
`tools/art.sh import FILE ID CLASS` then converts and checks it.

**The import path is proven for a head** (`tools/art.sh import-proof`). The importer reads colours, families,
slots, detail levels, sockets, **shape keys** (named by the contract's names; any other name is refused by name)
and **bone vertex groups** (named after the bones: `head`, `eyeL`, `eyeR`; a head with no groups follows `head`
and its eyes then do not turn). The proof turns the built head into an ordinary `.blend` (three objects, 14 shape
keys, vertex groups, socket empties), imports it into a scratch kit and requires the same triangles, shapes, bones
and sockets and a pass from the contract checker: 0 differences. So a sculptor's head replaces
`art/kid/kid_head.py` by one command and no game code changes. What a `.blend` does not carry: the two-slot mixes
of the scripted paint (blush); a sculptor paints those as colour.

## 14. What the next packages do first

- **A-11 (materials)**: move `art/viewer/clay.js` into the game's material and quality system; keep the low path
  and the `skin_keep` rule; decide on one shared detail texture; measure on a real Chromebook.
- **A-14, A-15, A-16 (the new kid)**: built; section 15.
- **A-17 (the kid in the game)**: section 15, "What A-17 must know".
- **A-18 (movement in the game)**: the clips exist (sections 17 to 19); what is left is the game's own state
  machine on top of them, and the emotes that have no clip yet (section 18).
- **A-20 to A-23 (hats, devices, clothes)**: glasses and an ear device first (they prove the glasses box and the
  device zone); every new ear item ships its `.cap` file (the hat-and-headphones rule, section 16); a second coat
  to prove a swap.

## 15. The new kid (A-14, A-15, A-16): what was built, the review loops, the verdict

**Built.** One body (`kid_body`), one head (`kid_head`), a winter outfit in five slots (`coat_puffer`,
`legs_snowpants`, `boots_snow`, `mitts_wool`, `scarf_knit`), six hair styles in four variants each (`hair_crop`
short, `hair_sweep` straight, `hair_waves` wavy bob, `hair_curls` curly, `hair_puffs` two coily puffs,
`hair_braids` two braids), headphones (`ear_phones`) and the wool hat from the first slice. One set of files makes
all three bands. The viewer assembles a child (`SDKit.kid(look)` in `art/viewer/clay.js`) into 2 draw calls (1 at
the far level) on a 27-bone skeleton, poses it, sets its face and gaze, and plays clips. Nothing is in the game yet.
Round two (the weak points below, one by one) is section 16; movement is sections 17 to 19.

Pictures (photographs of the viewer page, the renderer the game uses): `art/refs/kid_bands.jpg`, `kid_sizes.jpg`,
`kid_faces.jpg`, `kid_poses.jpg`, `kid_hair.jpg`, `kid_hair_fit.jpg`, `kid_row_town.jpg`; made again by
`tools/art.sh refs`. The committed ones are reduced; the full-size set for the owner (true pixels at closet and
town size) is written by `python3 tools/art_check/kid_sheets.py --out shots/review/new-kid-for-owner`.

**The body: three loops**

1. *First whole body.* The pipeline worked (weights, band tables, one skinned mesh) and the picture was a shop
   mannequin: shoulders as wide as an adult's, a boxy torso, stick legs of one thickness, hands too small to read,
   a coat front that was a blurred stripe. Changed: nothing yet; this loop set the list.
2. *A child's shape.* Narrower sloping shoulders; the coat became an A-line puffer with three quilt seams and the
   zip as a raised strip; thicker sleeves; boots and mittens about a fifth bigger; the scarf lowered off the chin.
   Why: at 170 px the first body read as a small adult, and the hands vanished at 36 px.
3. *Poses and the comparison beside today's kid.* Sixteen poses were shot from the front, the side and behind.
   Found and fixed: boot soles were open from below (visible in the run and on the sled); the zip sank between the
   puffs; the seams did not show at closet size (deeper baked shade, quilted sleeves); the legs were two blocks
   (now tapered, with a gap); the far level's trouser ends poked through the boot tops; the arms of throw, sled and
   rod were built from joint angles and looked broken (now aimed by direction); rod and sled props were oversized.
   Result: shoulders, elbows, hips and knees bend without pinching or ballooning in every pose on the sheet, on all
   three bands (`kid_poses.jpg`: arms straight up, full crouch, sitting on a chair, sled, throw, run).

**The face: three loops** (after the two studies of section 12)

1. *First face on the real openings.* The outline of the eye was straight segments, the lower lid edge showed as a
   reddish ring, the big smile read sly (squint without raised brows), the nose was a dot, the eyes drooped
   outwards. Changed: this loop set the list.
2. *Cleaner eye.* A denser grid round the eyes and along the jaw (the faceted jaw outline of the study is gone at
   every size we show); eyes tilted 6° up at the outside; lash line and lid edge redrawn; expressions retuned;
   a soft shade under the nose so that it reads from the front.
3. *Read at 700 px, 170 px and 36 px.* A smaller iris in a taller opening (more white: gaze reads); the nose, the
   muzzle and the chin a little forward (a real profile); laugh with open eyes and raised brows (joy, not a
   smirk); sad as a real pout with inner brows up and the gaze down; surprised as a round dark "oh" with the teeth
   hidden; a dark line under the open mouth removed (the inside of the mouth poked through the chin); lid edges
   and the eye dish lit like the skin around them; thinking looks up and aside.

Weak points of the second study, one by one: **faceted jaw**: fixed (denser grid; smooth at 380 px). **Layered
lids**: fixed (the lids are the skin; a blink closes the opening). **Eyes cannot turn**: fixed (two bones, ±12°
and ±9°; `kid_faces.jpg` bottom row). **Flat open mouth**: fixed (an opening with a back, teeth and a tongue).
**Smile line too thin at 36 px**: fixed by rule (heads under 50 px use the far face, whose smile is a thicker
ribbon; the mid level's line is still thin at that size). **Mauve skin under the northern lights**: fixed (`skin_keep`, section 7).
**One hair style**: six.

**Hair and the fit proof** (`kid_hair.jpg`, `kid_hair_fit.jpg`). Each style is built against the fit skull only
and ships `open`, `band`, `cap` and `perch`. Headphones and the wool hat are shown on all six styles and all three
bands (the head is one size, so one fit serves all). The two puffs under headphones: the band goes over the top
between the puffs and the puffs sit just behind it, full size, with the cups on the ears in front of them; under a
hat the puffs move down to the nape and stay visible below the rim. No style is squashed to nothing and none
cuts through the band, the cups or the hat in the pictures (front, three-quarter and from behind).

**Verdict against today's kid, whole body, in the browser** (`kid_sizes.jpg`; owner sheets 1 and 2)

- *Large (head about 150 px and more)*: **better.** A face with a chin, a nose and cheeks, eyes that look
  somewhere, a smile that reaches the eyes; hands with thumbs; a body that stands like a child. Today's kid has
  the cleaner coat: its quilting is crisper than ours.
- *Closet size (head 170 px)*: **better**, mostly through the face and the hair. The coat is the weaker half: the
  clay grain makes the red coat look mottled where today's is smooth.
- *Town size (head 36 px), far level*: **better.** Two eyes with whites, brows and a smile arc read where
  today's kid shows two dots and a small mark; hair shapes and coat colours tell children apart in a row of ten
  (`kid_row_town.jpg`), by day and under the northern lights.
- *Town size, mid level*: **about level.** Lids, lashes and brows merge into a dark band over the eyes; use the
  far level under 50 px.
- *Do the bands read?* Yes without any label: K-1 is short, round and big-headed, 4-5 is long-legged. Grades 2-3
  and 4-5 are closer to each other than K-1 is to either.

**Still weak, plainly** (as of the first round; section 16 says what round two did to each)

1. The coat: soft quilting, a mottled look in strong colours, no pockets, no hood. Today's vest is crisper.
2. Script-quality forms: the cheek-to-jaw curve, the lower lid in a smile and the mouth corners are clean but
   plain. On the palest skin a faint ring shows round the eye at 700 px. A sculptor's pass (section 13) would
   show most here.
3. Hair: the wavy bob leaves a small roof-like flap at the temple under headphones; the curls hide the top of the
   band from the front; locks are soft; hair does not swing (all hair is rigid on the head; the `tail` bone is
   unused). Blond hair turns grey-green under the northern lights (`skin_keep` covers skin only).
4. A hat AND headphones together: the band shows over the hat. There is no rule for two head items yet.
5. Hands: mittens only, open and closed. No bare hand with fingers (needed for indoor outfits).
6. The 4-5 body is the 2-3 body with longer limbs and a wider chest; it has no waist or shape of its own.
7. Poses are review poses. Nothing has been animated; the walk has not been seen moving.
8. Frame times are from software drawing on a desktop processor, not from a Chromebook.

**What A-17 (putting the kid in the game) must know**

- `SDKit.kid()` in `art/viewer/clay.js` is the reference: band table applied to vertices once, body pieces merged
  into one skinned mesh and head pieces into another, `covers` drops hidden body triangles, `v_` shapes baked,
  `x_` and `h_` shapes live. The built game does not include `assets/kit/` yet (`tools/make_web.py` `SKIP_PATHS`,
  `tools/ci/dist_size.py`): the package that loads the kit removes both lines.
- Kit files have **no glTF skin**: build the 27 bones from `contract.kid_bones` and `contract.bands.<band>.bones`.
- Movement: section 18 (play a clip, blend two, which clip for which of today's states) and section 19 (cost).
- A hat with headphones: take `<ear item>.cap` when the hat's fit is `cap` (`SDKit.kid()` does it).
- Bare hands: leave the `hands` slot empty (indoors, the closet). `h_pointL/R` exist on bare hands only.
- Detail level by head size on screen: near from 120 px, mid from 50 to 120, far under 50. A far child is one
  mesh and one draw call, has no expression shapes and no eye bones worth turning.
- Crowds on weak machines: far level and the low quality path. 30 children: 30 draw calls, about 26,000
  triangles, 22 ms a frame on software drawing; the cost that grows next is 30 skeletons updated in JavaScript.
  r128 makes one small bone texture per skeleton.
- Hair variant: `contract.hat_needs_hair[fit]`; a worn hat's fit decides, an ear item's only when no hat is worn.
- Expressions: `contract.expressions[name]` are weights for `x_` shapes (never more than 6 plus the 2 blinks);
  `contract.expression_gaze[name]` is a gaze in degrees. Gaze limits: `contract.eye_ball`.
- Held things: sockets `handL`, `handR` (palm, +Z out of the palm) with `h_gripL/R` at 1. Sitting: `seat`, `lap`.
- Recolouring is 16 palette colours per child (one uniform array); skin tone, hair, eyes and every outfit piece.
- Light presets carry `skin_keep`; the game's material must apply it or faces go mauve at night.
- Budget check for a dressed child: `contract.kid_dressed_tris`, `kid_extra_slots` (section 10).

## 16. Round two on the kid's weak points (A-15)

Each point had at least two loops of: build, photograph the viewer at large, closet (head 170 px) and town size
(head 36 px), read the picture critically, change. Before-and-after pictures for the owner:
`shots/review/new-kid-2-for-owner/` (01 to 04).

| weak point | what changed | verdict |
|---|---|---|
| Coat soft and mottled | A new surface family, `shell` (section 3): a third of the clay grain, a soft sheen. Quilt seams are pressed grooves with a puff standing beside each; the zip is a flat placket with a tooth line and a pull; a ribbed hem and cuffs, a stand-up collar and two slanted pocket welts are modelled shapes. Trousers: a rounded seat, a knee panel, a hem seam, a fly and pocket lines. Boots: a thick sole that stands proud, a welt, a toe-cap seam, a turned-down fleece cuff, a strap with a buckle. Mittens: a ribbed cuff and its seam. Scarf: a flat knitted strip with a knot, two stripes and a fringe. | **better**: crisp at large and closet size; at 36 px only the colour blocks and the hem read, as before |
| Grade 4-5 is a stretched 2-3 | Each band has its own thickness table as well as its own lengths: K-1 has a rounder middle, shorter arms, smaller hands and feet (0.90, 0.92); 4-5 has wider shoulders (0.407 against 0.356), a longer narrower waist, bigger hands and feet (1.12, 1.14). | **better, modestly**: K-1 reads little; 4-5 reads older mostly through its legs. Still the same child at three sizes more than three ages |
| Face forms are script-quality | Cheekbone and cheek are two forms with a plane between them; mouth corners have small pads and the line tapers into them; the nose has a bridge, a tip, wings and a cut under it; the jaw turns under the ear along a line. The designed face is kept. | **better**: clearer from three-quarter and the side. Still a plain face; a sculptor's pass (section 13) would still show |
| Headphone band over the hat | One rule (contract 9): band under the hat, cups outside. Ear items ship `<id>` and `<id>.cap`; two fit numbers keep hats, hair and cups apart; the checker refuses a hat, hair variant or ear item that breaks it. Shown on all six hair styles, front, three-quarter, side and behind. | **fixed** |
| No bare hands | `kid_body` has a palm, a thumb and four simple fingers per hand, with grip and point shapes; mittens cover them. | **fixed**, simple: the bare hand looks small beside the coat's wide cuff |
| Hair is rigid | Two sway bones, `hairL` and `hairR` (27 bones; the limit is 28). Puffs, braids and the side locks of the wavy bob are weighted to them; the braids' ends also to `tail`. They are driven by keys baked into every clip (section 17), not by a simulation in the game. | **better**: puffs and braids lag and settle in run, jump and cheer. Small at 36 px; crop, sweep and curls stay rigid |

What two more bones cost: 2 of 27 rotations per clip key (about 7 % of clip bytes), nothing per frame worth
measuring (section 19: a kid's whole pose is 0.03 ms).

**A budget change, with its measurement.** Fingers and the modelled outfit forms added triangles: the default
dressed child went from 7,184 to 7,964 at the near level and from 3,520 to 3,688 at mid; the heaviest look (two
puffs and headphones) is 8,636 near and 4,058 mid. The dressed-child budget is therefore 8,800 / 4,200 (was
8,000 / 4,000); **the far level stays 900**, and a crowd is far children. What it costs: on software drawing one
child filling the view takes 63.0 ms at the near level (7,964 triangles) and 52.3 ms at the far level (803) in the
same run, so 1,000 triangles cost about 1.5 ms there (0.7 ms in a quieter run) and the 780 added ones about 1 ms,
on the one to three children that are ever near (closet, close-ups). Most of a near child's time is pixels, not
triangles.

## 17. Movement: the clips (A-16)

**How a clip is made.** `art/clips/defs.py` describes a pose as a function of time in words a person can read:
where the hips are, how the spine, chest, neck and head lean and turn, where each ankle is (with heel and ball
roll), which way a knee points, and for each arm either swing angles or a place for the hand to reach.
`art/clips/rig.py` solves that for a band's own bone lengths (two-bone reach for arms and legs), `make.py` samples
it on the key grid, simulates the five sway bones at 60 steps a second, and writes the packs. A clip is solved once
for grades 2-3 and again for K-1 and 4-5; bones that come out different get their own keys for that band. That is
why a K-1 foot stays planted in the same walk. No motion data is downloaded; nothing is hand-keyed in Blender.

**The craft rules the clips follow.** Anticipation (a sink before the jump, the first step, the cheer; the arm goes
back before the throw). Order through the body (hips, then chest a moment later, then head; shoulder, elbow, wrist:
the wrist snaps through last in the throw; eyes move before the head in `look`). Offset timing (left and right
never do the same thing at the same moment; hair, scarf and pack follow late and settle). Arcs (hands travel on
curves, round the body and never through it). Weight (the hips are lowest with the weight on one foot and highest
between steps; landings sink and recover). Clear silhouettes (hands away from the body at the moment that matters).

**The set: 36 clips, 175,228 bytes (101,757 gzip)**; the largest is 10,015 bytes. `L` = a loop.

| pack | clips (seconds) |
|---|---|
| `clips_core` 59,100 bytes (32,681 gzip) | `idle` 3.2 L (a breath, a blink) · `look` 3.2 · `walk` 1.0 L · `run` 0.6 L · `start` 0.4 · `stop` 0.47 · `turn_l` 0.6 (a quarter turn) · `jump` 1.07 · `shiver` 0.8 L · `sad` 3.2 L · `think` 3.2 L |
| `clips_emote` 35,692 bytes (16,839 gzip) | `wave` 1.4 · `cheer` 1.27 · `point` 1.2 · `pickup` 1.33 · `knock` 1.2 · arms only: `carry` 1.0 L, `hold_tray` 1.6 L · right arm only: `hold_mug` 1.6 L · face only: `face_right` 1.2, `face_wrong` 1.4 (a small oh, a look down, a try-again smile; never a frown), `face_surprised` 1.0 |
| `clips_game` 80,436 bytes (52,237 gzip) | `throw` 0.93 (release at 0.47) · `pack_snow` 1.6 · `sled_sit`, `sled_lean_l`, `sled_brace` 0.8 L · `skate_glide` 1.6 L · `skate_push` 1.2 L · `skate_turn_l` 0.8 L · `skate_wobble` 1.33 · `skate_fall` 1.07 (a soft sit and a laugh) · `skate_getup` 1.6 · `fish_wait` 3.2 L · `fish_cast` 1.33 · `fish_reel` 0.53 L |

Right-hand and left-hand twins (`turn_r`, `sled_lean_r`, `skate_turn_r`, a left-handed wave or throw) are the same
clip mirrored (contract 11).

**Measured** (`tools/art_check/clip_check.py`, part of `tools/art.sh build clips` and `check`): all 36 clips on all
three bands are inside the limits. Walk: a planted foot wanders 9 to 13 mm, 2.7 to 3.5 % of a step. Run: about 0.5 %.
Start and stop: at most 3.5 %. The deepest a hand goes into the body anywhere is 27 mm (limit 30; the K-1 hand
by the hip in `sad`). Skating feet
are meant to slide and are not measured for it.

**Looked at.** Every clip was read as a strip of eight moments (`?set=strip&clip=…`), two rounds. Found and
changed: the walk was a shuffle (longer step, more bounce, arms that swing); the throw was underarm (now overarm:
the elbow comes up with the hand laid back, the elbow leads, the hand ends low across the body); sitting knees
splayed sideways (a knee direction for sitting); sled hands were up at the knees (now on the sled's sides, placed
from each band's own hips and reach); the stop shuffled the trailing foot; the get-up passed a hand through the
thigh. Pictures: `art/refs/kid_clips.jpg`; the owner's set 05 to 07 and a looping film
(`tools/art.sh film OUT.gif`).

**Still weak, plainly.** The clips are designed, not performed: timing is clean but even, and nothing has the
small accidents of a real child. `turn_l` is two neat steps. The run's arms are a little stiff. `fish_cast` and
`knock` read better from the side than from the front. Sway on the scarf is small. No clip was seen in the game.

## 18. Playing clips: what A-17 and A-18 must know

The reference is `SDKit.loadClips` and `SDKit.animate` in `art/viewer/clay.js` (about 110 lines; copy it).

- **Play one.** `var a = SDKit.animate(kid); a.play("walk"); a.update(dt)` once a frame. A new `play` cross-fades
  from what was playing (0.15 s, or `{ fade: s }`). `{ rate }` changes the speed, `{ mirror: true }` plays the twin.
  `a.done` is true when a clip that is not a loop has ended; its entry names the clip to go to (`next`).
- **Blend two.** `a.mix("sled_lean_l", w)` blends a second whole-body clip into the first by weight (lean by how
  hard the sled turns; `skate_turn_l` into `skate_glide`; `sled_brace` into `sled_sit`). For a turn to the right,
  `{ mirror: true }`.
- **Lay one over.** `a.layer("carry", 1)` (also `hold_tray`, `hold_mug`, and the three `face_` clips): it drives
  only its own bones or the face, the body clip keeps the rest. A face clip takes the whole face while it plays;
  remove it (`a.layer(name, 0)`) and set the resting expression again.
- **Moving the child.** A clip never moves the root. Gaits: move at `clip.speed × kid.legScale × rate`; play the
  walk faster or slower to match the game's speed (0.7 to 1.4 looks right), switch to `run` above that. `start`
  and `stop`: `a.travel` is how far the child has gone since the clip began. `turn_l`: `a.turned` degrees.
- **Events.** `clip.events` are seconds: let go of the snowball at `throw.release`, of the line at
  `fish_cast.release`; `pickup.grab`; `jump.leave` and `jump.land`; `knock.knock` (three); `cheer.top`.
- **Sockets.** A held thing goes on `handR` (snowball, rod, mug) or between `handL` and `handR` (box, tray). Put
  the body's `seat` socket on the sled's `seat`.
- **Bands** need nothing from the game: the player picks a band's own keys and scales the hips by `legScale`.

Which clip for which of today's states (`js/core/kid.js`):

| today | clip |
|---|---|
| standing (`idle`) | `idle`; now and then `look` |
| `walkTo` | `start` → `walk` (or `run`) → `stop`; `turn_l` or its twin for a turn on the spot over about 60° |
| `faceTo` | turn the child; under 60° no clip is needed |
| act `cheer`, pose `armsUp` | `cheer`; to hold arms up, stop at `events.top` |
| act `hop` | `jump` |
| act `wave` | `wave` |
| act `throw` | `throw` (today's is 0.55 s: play at rate 1.7, or start at 0.2 s) |
| act `sad` | `sad` for 1.6 s |
| act `oops` | `face_wrong` over `idle` |
| right answer | `face_right` over whatever plays; `cheer` for a big one |
| `shivering` | `shiver` |
| `ridePose` (sled) | `sled_sit` with `sled_lean_l` and `sled_brace` mixed in |
| skating, fishing, packing a snowball, carrying, knocking | the `clips_game` and `clips_emote` clips of those names |
| acts `spin, clap, dance, thumbsup, snowangel, backflip, juggle, waddle, robot, frostcomet` | **no clip yet**: shop emotes, each a function in `art/clips/defs.py` when wanted |
| `poseHook` | stays the game's: write bone rotations after `a.update` |

## 19. What movement costs, and the rule for far children

Measured in the viewer on software drawing (SwiftShader: the stand-in for a weak Chromebook), 1366 × 600, town size
(head 36 px), far level, low quality; 60 frames each; `python3 tools/art_check/viewer_numbers.py --only anim,class
--frames 60 [--throttle 4]`. Median frame time in ms. The machine is shared: a run differs from the next by up to
a fifth, so the two runs with the CPU slowed are both given.

| | 1 child | 10 | 30 |
|---|---|---|---|
| standing still | 12.6 | 14.8 | 21.5 |
| playing clips | 11.9 | 16.4 | 21.1 |
| CPU slowed 4×: still | 14.0 | 20.0 | 30.2 (24.6 to 25.5 in an earlier run) |
| CPU slowed 4×: playing clips | 15.0 | 19.0 | 36.1 (29.8 earlier) |
| CPU slowed 4×: far children posed on every 2nd frame | | | 32.0 (27.8 to 29.0) |
| CPU slowed 4×: far children posed on every 3rd frame | | | 29.3 (26.6 to 27.3) |

- **Per child per frame.** The clip player itself: 0.03 ms (0.15 ms with the CPU slowed 4×). Added to that,
  three.js rebuilds and sends the bone matrices of every skinned child each frame whether it moved or not, so the
  whole difference between a still and a moving crowd of 30 is 4 to 6 ms with the CPU slowed.
- **Do 30 moving children hold 30 pictures a second (33.3 ms) on the stand-in?** Not safely: 29.8 to 36.1 ms.
- **The rule, and the cheapest thing that works:** a far child (head under 50 px) is posed on every third frame,
  each child on a different frame (`a.every = 3`; `SDKit.animate` also stops three.js from rebuilding the bone
  matrices of a child whose pose did not change). Clip time still runs every frame, so nothing drifts. 30 children:
  26.6 to 29.3 ms. At 36 px a pose held for three frames is not visible as a stutter in a walk; near and mid
  children are posed every frame. Baked vertex animation and frozen poses were not needed and were not built.
- **Bytes.** Kit 1,506,620 (746,556 gzip) + clips 175,228 (101,757 gzip). A game that shows only the town needs
  `clips_core` and `clips_emote`: 94,792 bytes (49,520 gzip).
- These are desktop-processor numbers with software drawing, not a Chromebook's (section 11 says the same).

## 20. Homes (A-38, A-57): the ladder, the roofs, the themes, the street

Pictures: `art/refs/home_ladder_roofs.jpg`, `home_themes.jpg`, `home_street.jpg` (`tools/art_check/house_sheets.py
--refs art/refs`). Viewer: `?set=house`, `ladder`, `roofs`, `colours`, `themes`, `street`. Data: `contract.house`
in the manifest; rules: `art/CONTRACT.md` 16.

### What was built

- **The ladder (D49), six steps, each a real change of silhouette from across the street.** 1 Cozy Cabin: one
  storey, a stoop and a ramp, a rail fence. 2 Porch Lights: a gabled porch roof on posts with two lamps. 3 Big
  Porch and Yard: the porch runs the width of the house with rails and four lamps, the fence becomes a white
  picket fence with gate lamps and stepping stones. 4 Star Roof: a dormer with a lit star window and a gold star
  on the ridge that sways. 5 Two-Storey House: a second storey with a belt course and five more windows.
  6 Snow Castle Trim: two snow towers at the corners with battlements, banners and pennants that fly, and the
  **snow-fort wall** in place of the fence (owner's decision: the wall comes with the step).
- **Eight roofs**: plain, star, and the six bought after Star Roof (D99): candy stripes with a lolly that turns,
  rainbow, toadstool (a round red cap with pale spots), aurora (the northern lights painted in glow colours, a
  moon), ice crown (a row of ice spikes with lights), wool hat (knit stripes, a cuff and a pompom).
- **Six big themes** (D101), each one file that replaces the house and keeps the lot: cat, dog, snow fort, ice
  castle, toy workshop, aquarium.
- **One pine** (`tree_pine`) so a street has something between its lots.

### Modules, and why

Body × 2, porch × 3, roof × 8, castle trim × 2, fence × 3: 18 files give all 76 homes the ladder and the roofs can
ask for, and a step a child buys changes one or two files, not a whole house. Every roof sits on a shared profile
(`_house.py`: rise 3.40, run 3.25, eave 0.40 below the wall top) and is built at the wall top, so every roof fits
both bodies. Shared helpers keep the family look: lap boards with a baked shadow line under each, deep window
frames with lit panes, pillows of snow as modelled shapes on roofs, sills, posts and rails, icicles, drifts at
the wall foot, soft-cornered boxes (8 corners with averaged normals) instead of bevels for everything small.

### The spot table

`CONTRACT.md` 16 has the table. The door, the deck, the ramp, the mailbox and the five decoration places the game
has today did not move; three yard places and six fence corners are new. **A theme may not move or remove any of
them**: the checker fails a themed home that lacks one. The 38 yard items of the decorations branch are placed by
these names.

### Theme rules

A theme **may** change: the whole silhouette above the footing, the windows, the roof, what stands on the deck's
two front corners, its default colours, up to three moving pieces. A theme **may not** change: the lot and the
origin; the door's place and size (a child walks to the same point and the same door opens); the deck and ramp
(the ramp is the way in for every child); any spot of the table; the fence line (the fence is the ladder's, so
Snow Castle Trim's wall goes round a cat house too); the size limit (14 across) and the building budget. No
weapons (the snow fort has a snowman on watch and snowball piles, no launcher), no faces that could frighten
(the cat's lids are low and calm, the puppy looks out of a window). Recolouring: every theme takes the child's
door colour (`accent`); the ones built of boards also take walls, trim and roof. The snow fort takes a tint for
its block courses and the ice colour of its arch, not its snow.

**Translucent-looking things without transparency** (the direction forbids it and a see-through pass is the dear
kind of draw on a Chromebook): ice is the opaque `ice` family (strong rim, sharp highlight, sparkle) with flat
facets and a colour that runs from deep at the foot to pale at the top, and lit slits that glow from inside.
Water is a lit backdrop in the `glow` family, deep below and pale above; fish swim in front of it between a lid
and a base and pass into the wall at the sides; the goldfish bowl is a lit ball of water with the fish circling
just outside it. From the road nobody asks where the glass is.

### Idle motion

Each theme and three ladder parts have one to three moving pieces: the cat's tail sways; the dog's tail wags and
the puppy bobs; the fort's flag flies and its snowman bobs up behind the battlements; the ice castle's star turns
and its pennants fly; the workshop's two gears turn against each other and a wind-up key turns in the side wall;
the aquarium's two rings of fish and the goldfish circle. A moving piece is rigid triangles with a pivot and a
period in the manifest: the assembler makes it a mesh of its own and turns that mesh. **No skinning, no bone
uniforms, no vertex shader work**: per frame it is one quaternion a piece. Reduced motion: do not tick; the rest
pose is a good picture.

### Detail levels, and what the far level is

Near under about 34 units from the camera, mid to 80, far beyond (the viewer's street uses these). The far level
is **not** a block with baked colours: it is the same silhouette built of plain faces, 240 to 700 triangles
without the fence: walls as boxes, roofs as slabs with one snow slab, windows as a lit face on a board, a porch
as a roof on posts, fences as one board a run with posts at the corners, towers as five-sided tubes. It keeps
the four colour slots, so a far home recolours like a near one and needs no second material, and its lit windows
still glow at night. The moving pieces are merged in at rest. A block with baked colours would save about 400
triangles a home and lose the recolouring and the night look; ten far homes are 5,604 triangles together, so
there is nothing to win.

### What every home costs

Read from the manifest by `tools/art_check/house_numbers.py`. Bytes are the files a home needs, all three levels.

| home | triangles near / mid / far (with fence) | house alone | draw calls | bytes | gzip |
|---|---|---|---|---|---|
| 1. Cozy Cabin | 3,730 / 1,630 / 336 | 2,786 / 1,130 / 244 | 1 (far: 1) | 149,320 | 59,603 |
| 2. Porch Lights | 4,152 / 1,682 / 393 | 3,208 / 1,182 / 301 | 1 (far: 1) | 161,648 | 65,366 |
| 3. Big Porch and Yard | 5,572 / 2,068 / 517 | 4,028 / 1,380 / 421 | 1 (far: 1) | 204,096 | 84,046 |
| 4. Star Roof | 5,644 / 2,230 / 585 | 4,100 / 1,542 / 489 | 2 (far: 1) | 232,096 | 87,490 |
| 5. Two-Storey House | 6,238 / 2,410 / 667 | 4,694 / 1,722 / 571 | 2 (far: 1) | 253,728 | 96,682 |
| 6. Snow Castle Trim | 7,451 / 2,910 / 891 | 5,870 / 2,118 / 697 | 4 (far: 1) | 315,264 | 120,609 |
| roof: candy (on step 4) | 5,556 / 2,095 / 608 | 4,012 / 1,407 / 512 | 2 (far: 1) | 236,672 | 85,353 |
| roof: rainbow (on step 4) | 5,479 / 2,135 / 573 | 3,935 / 1,447 / 477 | 1 (far: 1) | 204,200 | 81,787 |
| roof: toadstool (on step 4) | 5,196 / 1,722 / 592 | 3,652 / 1,034 / 496 | 1 (far: 1) | 183,936 | 74,934 |
| roof: aurora (on step 4) | 5,566 / 2,111 / 568 | 4,022 / 1,423 / 472 | 1 (far: 1) | 209,140 | 84,045 |
| roof: icecrown (on step 4) | 5,605 / 2,194 / 591 | 4,061 / 1,506 / 495 | 1 (far: 1) | 208,808 | 84,000 |
| roof: woolhat (on step 4) | 5,487 / 2,058 / 557 | 3,943 / 1,370 / 461 | 1 (far: 1) | 200,336 | 79,996 |
| theme: cat (picket fence) | 4,628 / 2,036 / 430 | 3,084 / 1,348 / 334 | 2 (far: 1) | 166,724 | 69,260 |
| theme: dog (picket fence) | 4,184 / 1,996 / 517 | 2,640 / 1,308 / 421 | 3 (far: 1) | 177,292 | 66,162 |
| theme: snowfort (picket fence) | 5,218 / 1,851 / 470 | 3,674 / 1,163 / 374 | 3 (far: 1) | 193,076 | 69,853 |
| theme: icecastle (picket fence) | 2,894 / 1,507 / 317 | 1,350 / 819 / 221 | 4 (far: 1) | 179,796 | 56,046 |
| theme: workshop (picket fence) | 5,076 / 2,701 / 753 | 3,532 / 2,013 / 657 | 4 (far: 1) | 248,116 | 88,891 |
| theme: aquarium (picket fence) | 4,864 / 2,615 / 626 | 3,320 / 1,927 / 530 | 4 (far: 1) | 225,920 | 84,902 |

All 24 home files: 1,820,124 bytes, 684,537 gzip. A child's own home at step 1 is 149 KB (60 KB gzip); a visitor to a street
downloads only the modules that street uses.

**The street** (`?set=street`: ten lots on a gentle bend 26 apart, five ladder homes and five themes, eleven
pines, the kit's snowman and lantern at the yard spots; software drawing, 1366×768, low quality,
`tools/art_check/viewer_numbers.py --only empty_sky_low,street_ --size 1366x768`):

| page | draw calls | triangles | frame, median / 90th | with the CPU slowed 4× |
|---|---|---|---|---|
| empty picture (sky and ground) | 1 | 528 | 13.7 / 16.0 ms | 14.0 / 18.1 ms |
| the street from the town's camera, day | 35 (homes: 10) | 19,109 | 19.8 / 23.2 ms | 25.7 / 33.0 ms |
| the same under the northern lights (halos and light pools: 2 more draws) | 35 | 19,109 | 26.6 / 29.3 ms | 30.0 / 35.4 ms |
| all ten lots in view (far level) | 29 (homes: 10) | 7,773 | 15.7 / 18.3 ms | 30.0 / 36.5 ms |
| the street at normal quality (homes: 18 draws with their moving pieces) | 41 | 19,109 | 71.1 / 83.5 ms | 66.5 / 73.8 ms |

Ten homes cost about 6 ms a frame over an empty picture on software drawing at low quality, 12 ms with the CPU
slowed four times, and 10 of the town's 45 low-quality draw calls. The machine was shared while these were
taken: the order of the rows is to be trusted, single milliseconds are not. Normal quality on software drawing
is the full clay shader on every pixel and is not what a weak Chromebook runs.
**Rule from the measurement: on low quality only near homes move** (the viewer does this: `still` on every home
past the near level), so ten homes are ten draw calls, not eighteen.

### Putting homes into the game (W-21, W-41, W-57)

1. A save gives owned ladder steps, a chosen roof, a theme or none, and a colour set. `kitspec.house_parts(steps,
   roof, theme)` (in the manifest as `contract.house.parts`) names the files; `SDKit.houseParts` is the same in
   JavaScript.
2. Load those files, merge their triangles for the wanted level into **one geometry**, lifting the roof by
   `contract.house.wall_top[body]`; split off the triangles of each moving bone if this home moves
   (`SDKit.house()` in `art/viewer/homes.js` is 60 lines and is the reference). Cache by the list of ids and the
   level: ten children with the same step share one geometry.
3. One material a home: the clay shader with the home's four slot colours (`SDKit.housePalette`: a theme's own
   palette first, then the child's set for the slots the theme lets through). Changing a colour sets four
   uniforms; nothing is rebuilt.
4. Sockets from all modules together (the roof's lifted like its triangles) are where decorations, lights, the
   mailbox, smoke and pets go. Read them; never assume a roof height.
5. Lamps: `lamp_n` and `window_n` are where light is. The viewer gives the nearest three a real light and draws
   every other pool of light on the snow and every halo in two draw calls for the whole street (`nightGlow`).
6. The ground shade under a home is one soft patch a home in one mesh for the street (`homeShade`); homes do not
   need the shadow map.
7. Today's house keeps working until this lands: nothing in `js/` reads these files yet.

### Review loops

Base house, three loops. Loop 1 (large, street camera, far level): the snow lay on the roof like paint with
straight tongues, homes floated without shade, the first totals were twice the budget. Fixed: snow lobes that
reach the eave and fat rolls on it, a shade patch and wall-foot drifts, soft boxes and cheaper mid windows, far
fences as boards, a budget of its own for the fence. Loop 2: candy stripes blurred because slopes shared
vertices (now one panel a stripe); the star and the lolly did not appear (the assembler's pivot was wrong); the
castle towers hid the end windows (moved outward). Loop 3 (close up): lap boards cut through the lit window
panes (panes moved forward), the ramp's last plank lay under the ground (every home is now clamped to it).
Themes, two loops each: the cat's ears and stripes were under snow and its tail was a thin stick (snow only on
the ear tips and the crown, a thick ringed tail, bigger paws); the dog's tail was a twig; the fort's snowman hid
behind a turret; the ice castle's door hood was an upside-down triangle; the workshop's small gear sat behind
its gable board; the aquarium's fish were too small, its shell and starfish were inside the roof and its water
showed the boards behind it.

### Verdict, plainly

Against today's house (`shots/review/houses-for-owner/02_...`): today's hero cottage with its string lights,
wreath and tree is a prettier single picture than the bare new Cozy Cabin, because it is shown fully decorated
in a finished landscape and the cabin is step 1 with nothing bought. What the new set has that today's has not:
six steps a child can tell apart from the road, a top step that looks like the goal of a season, eight roofs,
six themes with a silhouette to name, colours that change without a rebuild, one draw call a home, and a night
look. The cabin should get today's string lights and wreath at its spots before anyone compares them in the
game.

Strongest theme: the **cat**: the whole house is the face, it reads at 30 px, and nothing else on the street
looks like it. Close second, the ice castle. Weakest: the **dog**: it is a doghouse with a dog's things on it
(ears down the corners, a bone, a puppy in the window), not a dog, and from the side the ears read as brown
blobs. A second pass should make the gable the dog's face (muzzle round the door, nose over it, eyes for the
two upper panes). The aquarium is clear by day; by night its tanks are the best thing on the street.

Known weak points: snow lobes on the plain roof are a little regular; the wool-hat roof reads as a striped roof
with a ball more than as a hat; themes do not carry `theme_n` sockets yet (nothing asks for them); the street
has no mountains, so the pictures flatter nothing and hide nothing.

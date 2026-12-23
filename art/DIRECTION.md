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
packages do first.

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

## 3. Surfaces: one shader, eleven recipes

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

**How: a sculpted head that carries a designed face** (the result of two studies, section 12)

The first study modelled the face the anatomical way (eyeballs in sockets, a cut mouth with teeth). It had structure
and less charm than today's kid. The charm of a child character is in a *graphic* face: big simple eyes, a clean
smile, soft blush, nothing fussy. So the rule is: **sculpt the head, design the face.**

1. The head is sculpted clay: cranium, full cheeks, a small defined chin, a soft jaw, a button nose with a bridge,
   a soft brow, ears, a neck. This is what the profile and the three-quarter view show.
2. The eyes are designed shapes that lie on the face in a shallow dish: white, a large iris that nearly fills the
   opening from lid to lid, a pupil, ONE crisp highlight on the same side of both eyes, a near-black upper lid line
   with a small flick. They have their own clean outline (16 sides at the near level).
3. The closed mouth is one clean near-black line in a pressed-in smile with lifted corners, over a soft lower lip.
   There is no mouth cavity. The open mouth is a rounded dark shape with one soft band of upper teeth and a tongue,
   folded under the lip line when shut. Never single teeth, never a flat bar.
4. A smile is corners up + cheeks up + lower lids up. The lower lids are what makes a smile look felt.
5. Brows are single soft shapes, level with a gentle arch. Never lower at the outside than at the inside.
6. Lines that carry the face (lid line, smile line) are near black on every skin tone: a maroon line vanishes on
   deep skin tones. Brows take the hair colour.
7. The far detail level is designed, not only decimated: a bigger iris (18 %), a wider, thicker, more curved smile.

## 6. Grade bands: three bodies, one head size

Children's heads grow little from age 5 to 11; their bodies grow a lot. So the bands are **not scaled copies**:
the head is 0.48 high for everyone and the rest changes (`art/refs/proportion_sheet.png`; numbers are
starting values that A-14 owns).

| | K-1 | grades 2-3 | grades 4-5 |
|---|---|---|---|
| height | 1.56 | 1.80 | 2.06 |
| heads tall | 3.25 | 3.75 | 4.30 |
| legs, share of height | 40 % | 45 % | 49 % |
| shoulder width | 0.40 | 0.44 | 0.50 |
| neck showing | 0.030 | 0.045 | 0.062 |
| hands / feet | 0.92 / 0.94 | 1 / 1 | 1.08 / 1.10 |
| face | round cheeks, short chin (−0.072), small nose | middle (−0.085) | longer jaw and chin (−0.100), slimmer cheeks, longer nose |
| body | round tummy, short limbs, big hands for the arm | | longer limbs, visible waist, shoulders wider than hips |

**One head size for all bands still holds** after the second study: what changes with age is below the brow. K-1 gets
fuller cheeks, a shorter chin and eyes about 8 % bigger (scaled about their fixed centres); grades 4-5 get a longer
lower face, slimmer cheeks and eyes about 7 % smaller. The cranium, the ears and the eye centres do not move.

Students never see a grade label; a band is only a body. Wearables fit every band because the head is one size and
the body is one skeleton with three bone tables (`CONTRACT.md` 6 and 8).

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
   x_wide, x_squint, x_browUp, x_browDown, x_browSad, x_cheek`); eight expressions are weight lists over them
   (`kitspec.EXPRESSIONS`). A smile must move cheeks and lower lids, not only mouth corners. Blink is automatic.
5. **Face variety** is a few numbers (chin, cheeks, nose, eyes, ears: the `v_` shapes) plus skin, hair and eye
   colour. Variety never touches the cranium, so hats and hair still fit. A-26 decides the list.
6. **Budget for a head**: 2,800 / 1,300 / 320 triangles, at most 12 live channels (8 blended at once: r128's
   limit), 2 eye bones, no face texture. Reasons in section 10.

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
- **A dressed child: 8,000 / 4,000 / 900 triangles and 2 draw calls** (today: about 9,040 triangles and 18 draw
  calls). 12 children near the camera are then 24 draw calls instead of 216. That is the largest single saving.
- **Head 2,800**: the face is what a child looks at; it gets a third of the character. Below about 2,000 the mouth
  corners and lids break; above 3,000 nothing visible improves at the sizes we show (closet head is about 170 px).
- **Hair 1,500, hat 900**: silhouette pieces; they need volume, not detail.
- **Props 800, trees 1,500, buildings 6,000**: a street of 8 houses, 12 trees and 40 props is 98,000 triangles at
  the near level and about 45,000 with distance levels: inside the town target with room for children.
- **Detail steps 62 % and 30 %**: a step smaller than that is not worth a second mesh.
- **Bones: child 25 (limit 28)**, 4 influences a vertex. r128 uploads bone matrices as uniforms on weak GPUs; under
  about 30 it stays on the fast path everywhere. Pets 16, rides 6, buildings 4 (door, flag, chimney smoke, sign).
- **Shapes: 8 blended at once** (r128's limit), so an expression uses at most 6 channels plus 2 blinks.
- **Textures: 0 bytes from the kit**; shared: one 64×64 grain (5,461 bytes with small copies). A-11 may add at most
  two 256×256 shared textures.
- **Bytes**: the whole first slice (7 files, 21 detail levels) is 417 KB raw, about 166 KB gzipped. The head is the
  large one (242 KB raw, 70 KB gzipped) because every shape stores every vertex; sparse shapes would cut that by
  about 60 % and are the first optimisation for A-14.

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
| today's kid beside the new bust, large | 12 (3) | 14,086 | 5,461 (0) | 1.0 | 44.5 |
| **today's town, for scale** | 241 | 392,619 | 45 textures | | about 500 |

Software timings move with whatever else the machine is doing: runs on a busy machine were up to three times as slow
(37 to 126 ms for the day props at high quality, 13 to 22 ms at low). The ratio is the finding, not the absolute number.

Reading: on software drawing the cost is pixels, not triangles (the empty sky alone is 18 ms; the far level saves
little). The per-pixel clay shader is the expensive part, so the **low quality level matters more than detail
levels** for the weakest machines: it makes the props 2.8 times cheaper, and the stress page 4.3 times together with the mid detail level. Today's
town takes about half a second a frame on the same software path, so the budgets in section 10 are a large step in
the right direction, but only a real Chromebook can confirm the frame rate (F-21 should measure on one).

## 12. Honest review of the first slice

Pictures: `art/refs/props_day_night.jpg`, `art/refs/head_study.jpg`, and the owner set in `shots/review/`.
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

**Top weaknesses, in order**: (1) the head's silhouette and lids are script-quality, not sculptor-quality;
(2) the eyes do not turn and the open mouth is flat; (3) one hair style, soft locks, coarse per-vertex blush.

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
`art/CONTRACT.md` sections 2, 8 and 10 and the file `assets/kit/kid_head_study.glb` as the size and anchor guide):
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
`tools/art.sh import FILE ID CLASS` then converts and checks it. (Today's import reads colours, families, slots,
detail levels and sockets; reading shape keys is a small addition A-14 must make first.)

## 14. What the next packages do first

- **A-11 (materials)**: move `art/viewer/clay.js` into the game's material and quality system; keep the low path;
  decide on one shared detail texture; measure on a real Chromebook.
- **A-14 (bodies and heads)**: take the second study's recipe (sculpted head, designed face) as the base; add the
  gaze (sliding iris), the missing channels, sparse shapes and shape keys in `import`; smooth the jaw outline;
  bodies for three bands on the 25-bone skeleton; hands.
- **A-15 (hair)**: real styles in four variants each, including big and textured hair, tested under headphones
  (band), a cap and nothing; coverings in the hair slot.
- **A-16 (hats and head items)**: headphones, glasses and an ear device first, because they prove the band, the
  glasses box and the device zone that this package could only specify.
- **A-17 (assembly)**: merge to 2 draw calls a child and confirm the scene targets with 12 children.

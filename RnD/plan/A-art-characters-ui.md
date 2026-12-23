# Workstream A: Art, characters, visuals and interface design

## Goal
When this is done, a stranger would take Snow Day for a studio-made game: painted-clay winter days, glowing aurora
nights, and one light, material and shape language across town, Lodge and all nine games (D23). The characters are a
**full Blender redesign, not the prototype polished up** (D58): body, face, hands, hair, clothes and movement each go
through design passes and review until they hold up. Every child can make a kid who looks like them and joins in
everything (D20). No hat, hair, coat or grade size combination breaks (A1, A2), because a picture test checks them all.
Any model can later be replaced by a better file with no code change. Every screen fits a 1366x600 window and asks a
six-year-old for one clear choice at a time. Drawing a kid costs a Chromebook 2 draws instead of 8-16.

## Work packages

### Rules for every package here
- **Pointers.** `02#X`, `03#X`, `15#X` = finding or heading X in that audit file. `P/` = `RnD/prototypes/15-art-pipeline/`. New paths follow file 01's target structure; F's names win.
- **Who owns what.** A owns how things look and move. Behaviour and rules belong to F, G, L, M, P and W. Where both touch a screen or scene, the other workstream builds the working version first and A supplies models, layout frame, components and final styling. Shared items are named in "Depends on".
- **The review loop (D58).** Used by every package marked *review loop*:
  1. Passes in order: design sheet, blockout, forms, surface and colour, in the game, in motion.
  2. After each pass, a **Fable reviewer who did not build it** looks at contact sheets: grades 1, 3 and 5; front, side, back and three-quarter; day and night light; at closet size and at 120 px. From the "in motion" pass also film strips of idle, walk, run, arms up, sit, seated in the wheelchair and throw.
  3. Scores 1-5 on silhouette, appeal, proportions, face, hands, hair, clothing, deformation, colour and shade (those that apply).
  4. **Accepted only when every score is 4 or more and no picture test fails.** There is no fixed number of rounds. After four rounds without acceptance the method changes (hand-sculpt step, different generator, or the optional paid base mesh of D22), not the bar.
  5. The prototype is the starting reference, never the thing being approved.
- **Budgets** (triangles near / mid / far): own kid 8,000 (12,000 in the closet close-up); classmates 4,000 / 900 / picture; hair 1,500 / 700; hat or pack 900; coat 1,800; device or glasses 400; pet 2,500 / 1,000 / 300; ride or wheelchair 3,500 / 1,500 / 500; small prop 800 / 400 / 150; tree 1,500 / 600 / 200; building 6,000 / 2,500 / 800. Town 90 draws alone, 130 with ten kids, 160k triangles (low: 45 / 75, 90k); each game 70 draws, 120k.
- **Screens.** Design at 1366x600; also check 1280x585, 1366x657, 1024x768, 768x1024, 853x390, 1920x1080. World top strip at most 64 px, bottom buttons 88 px. Games keep the top 130 px free. Question card at most 516 px high at 600. Panels: 64 header, 72 footer, about 432 content (two rows of 150 px picture tiles with prices).
- **Accessibility.** Reduced motion, calm mode, large print, high contrast and colour-blind symbols keep working everywhere.
- **Hours** are agent time including review rounds. File 15 measured its toolkit, about 30 sample meshes and 4 clips in under an hour and guessed 29-37 h for all assets at sample-plus quality. D58 asks for more, so character packages here are far larger. All are estimates.

---
## Stage S0: quick fixes on today's code

### A-01 World quick wins: door, daylight, night roads, plaza, tree, snowflakes
- Stage: S0
- Covers: VIS-01, VIS-02, VIS-07, VIS-08, VIS-10, VIS-12, VIS-22, VIS-36
- What changes:
  - Front door: hinge forward (try local z 2.64, today 2.55, `town.js:3198`), wreath with it; check all five doors open and closed.
  - Midday (`engine.js:227`): start at hemi 0.50, sun 0.66, plus the soft shoulder in `E.soft` (03#VIS-02). Lit snow near `#EEF4FB`, shade near `#B9CDEB`.
  - Roads (`town.js:485`, `:883`) use the lit branch at `:484`, darker than lamp pools. Twilight snow turns blue (`#5F7FC4`, `#2E3F7A`); lamp pool radius doubled.
  - Plaza grout contrast down about 60 %. Village tree 65 % green, bigger baubles, no day halo.
  - Near snowflakes capped at 14 px with a real flake sprite; none inside roofed scenes. Ground rings filled and gently pulsing.
- Files touched: `js/core/engine.js`, `town.js`, `hub.js`
- Depends on: ships with W-04 (evening arrives)
- Size: 5 h, Opus
- Done when: pixels at luminance 250+ are under 2 % in the audit's midday town views (today 21-51 %), by a new check in `tools/shot.py`; all five doors are recognisable from the gate; at twilight no road is brighter than a lamp pool.

### A-02 Game picture quick wins
- Stage: S0
- Covers: VIS-21, VIS-29, UI-44, UI-46
- What changes:
  - Skating, bakery and fishing cameras keep the far gate, sign and hut out of the top 130 px.
  - Bakery counter and cookie sit in the top half, clear of the question card.
  - The ramp in front of the Snowball Fight arch moves aside.
  - Sled start: three slope picture cards above one Go button; "selected" is not red. The banner uses the same speaker icon as cards.
- Files touched: `js/games/skating.js`, `bakery.js`, `fishing.js`, `sled.js`, `js/core/town.js`
- Depends on: G-37 (makes the fish visible in S0), L-05
- Size: 3 h, Opus
- Done when: at 1366x600 no answer gate, sign or cookie is under the banner or card.

### A-03 Town bar on tablets, and an automatic "nothing cut off" check
- Stage: S0
- Covers: UI-02, UI-03, UI-01 (check)
- What changes:
  - Under 900 px wide: bar buttons become icons with labels below; clothes and goals fold into one menu; the kid re-centres above the closet panel.
  - A script opens every screen at the fixed sizes and fails on clipped buttons or text. L-05 rebuilds the card itself and uses this check.
- Files touched: `css/town.css`, `style.css`, `js/core/ui.js`, `tools/shot.py`
- Depends on: L-05 for the card
- Size: 3 h, Opus
- Done when: Map and Jump are on screen at 768x1024, and the check fails on today's card but passes on L-05's.

### A-04 Interface quick wins: contrast, labels, dialogs
- Stage: S0
- Covers: UI-13, UI-37, UI-17, UI-19, UI-21, UI-33, UI-41, UI-39, UI-12
- What changes:
  - Green `#1F7A48` and red `#C22A3A` under white text; "not quite" grey `#5C677D`; footer cross removed.
  - Grade and subject leave the town HUD and title list (L-06 does lesson and card).
  - 12 px between label and row in the creator; selection drawn inside the tile; arrow and edge fade where a panel scrolls.
  - Two round turn arrows beside the kid replace the bar over the boots; key hints only after a key press.
  - "Keep playing" is the big green button; 0 is centred on the PIN pad. Pet and suit colour chips grow to 48 px.
  - Teacher settings: sections collapse and Delete is set apart.
- Files touched: `css/*.css`, `js/core/ui.js`, `access.js`
- Depends on: L-06, F-13 (removes the live blur, UI-26)
- Size: 4 h, Sonnet with Opus review
- Done when: a contrast script finds no pair under 4.5:1 (3:1 for large text); no grade or subject shows in town or on the title.

### A-05 Character quick fixes on today's kid
- Stage: S0
- Covers: CHAR-01, CHAR-02, CHAR-03, CHAR-05, CHAR-06, CHAR-07, CHAR-11, CHAR-12, CHAR-18, CHAR-23, CHAR-32; requirements A1, A2
- What changes:
  - Band hats, by a per-style table: puffs, buns and space buns move back to z -0.11 with the band tilted 0.30 forward, **in front of** the puffs; the squash touches the hair shell only. Fade, undercut, quiff, spiky: band behind the top volume. Afro and curls: band follows the hair surface.
  - Top hat and crowns lift by style (afro +0.11, fade +0.26, curls +0.05); halo floats 0.06 above the hair.
  - Hair thickness never under 0.010, closing the undercut and crew-cut holes. Beanie front raised so brows show.
  - Hair and Face tabs hide the hat on the preview; new kids start hatless.
  - Delivery: hands meet the handlebars (trace `delivery.js:733` first; cause unverified). Step stool at the bakery counter for small kids.
  - Skate idle leans forward; owl hovers at shoulder height; goggle strap hides under a hood.
  - **(D83)** Headphones on poofs and big hair sit IN FRONT of the poofs, so neither is spoiled; move the poofs back slightly in the model if needed. The band never sinks into the hair.
- Files touched: `js/core/kid.js`, `pets.js`, `ui.js`, `js/games/delivery.js`, `bakery.js`
- Depends on: A-06; F-12 fixes stale thumbnails. A bridge only: the S3 set replaces it, so do not extend it.
- Size: 7 h, Opus
- Done when: the picture tool reports 0 "F" cells in 360 hair x hat pairs (today 31) and no hair point under skull + 0.006 in all 24 styles.

### A-06 Keep the audit's picture harness as a tool
- Stage: S0
- Covers: CHAR-P1, ART-13 (first versions)
- What changes:
  - `RnD/harness/02-character/` becomes `tools/fitcheck.py` and `fitcheck.js`, with `renderer.info.reset()` before each render.
  - Sheets for hair x hat, coats, packs, suits, rides and emotes at grades 1, 3 and 5; today's numbers stored as the baseline; exit 1 when a cell gets worse.
  - "Before" pictures of every screen and scene are stored.
- Files touched: `tools/`
- Depends on: F-02
- Size: 2 h, Sonnet
- Done when: one command writes the sheets, and a deliberately broken hat makes it fail.

---
## Stage S1: foundation

### A-07 Art toolkit
- Stage: S1
- Covers: ART-03, D22, D58
- What changes:
  - `P/src` becomes `art/` (`clay.py`, `rig.py`, `palette.py`, one file per item) with `tools/art.sh build | sheet | check | export | import` (15#Folders and commands).
  - Beyond the prototype: sculpt passes on top of the generated forms, loop-friendly surfaces at shoulder, elbow, hip and knee, hand-corrected weights, corrective shapes.
  - `import` accepts a `.blend` or `.glb` made elsewhere (an artist, a later agent, a paid tool) and checks it against the contract (A-08).
  - Blender 5.2.6 LTS pinned by SHA-256. Built files are committed. Baked shading; packed to 24 bytes a vertex.
- Files touched: new `art/`, `tools/art.sh`
- Depends on: F-23 (manifest, budgets in CI)
- Size: 8 h, Opus
- Done when: a clean checkout rebuilds the sample set in one command, two builds give identical hashes, and an over-budget item fails.

### A-08 The model contract: swap any model without touching code
- Stage: S1
- Covers: D58, D22; ART-04 (contract)
- What changes: one written contract, `art/CONTRACT.md`, and a checker that enforces it.
  - **Skeleton:** one skeleton for every kid, with fixed names, order and rest pose: root, hips, spine, head, shoulder, arm, fore, thigh and shin (left and right), tail, scarf, pack. Pets have two shared skeletons (four-legged, two-legged or bird).
  - **Sockets:** crown, brow, nose bridge, chin, ears L/R, nape, collar, back, seat, lap, hands L/R, feet L/R. Rides add grips, seat and foot points; houses add door, wreath, mat, lights, lanterns and slots; all have fixed names.
  - **Scale and origin:** 1 unit = 1 game unit, Y up, facing +Z, feet or base at y = 0, no leftover transforms.
  - **Colours:** 13 named palette slots plus fixed colour and glow; one shared material. A model never brings its own.
  - **Names:** `slot_item.variant`, rigged meshes prefixed `m_`, and required variants listed per slot (hair: open, band, cap, perch).
  - **Budgets:** triangles per detail level and kilobytes per class (list above and 15#Budgets).
  - **Data, not code:** grade proportions, fit type, blocked slots, price link and clip list live in the manifest.
  - **Versions:** each entry has contract version, item version and hash. The game keeps the last approved version, so going back is a one-line manifest change. An unknown contract version falls back safely instead of breaking.
  - Dependants rebuild themselves: a new hair file regenerates the bands and hats fitted to it, and its shop pictures.
  - Clips are separate, rotation-only files, so movement and models are replaced independently.
- Files touched: `art/CONTRACT.md`, `tools/art_check/contract.py`, `assets/kit/manifest.json`
- Depends on: A-07; F-23 (loader reads it); M-03 and W-21 (house sockets)
- Size: 8 h, Fable
- Done when: **the swap test passes in CI.** It replaces a body, a hair style, a coat, a pet, a ride and a house with clearly different versions, changes only model files and the manifest, and all contact sheets, clips and games still pass. A file with a renamed bone, wrong scale or missing socket is refused with a plain message.

### A-09 Picture tests for the new art and every screen
- Stage: S1
- Covers: ART-13, CHAR-P1; requirements A1, A2
- What changes:
  - Geometry: budgets, empty or invalid meshes, weights sum to 1, hair at least 0.006 outside the skull, band gap.
  - Sheets for hair x hat, coat x pack, device x hair and seated kid x ride at grades 1, 3 and 5, in Blender and again in three.js; compared with approved sheets.
  - Deformation: film strips of the review-loop poses, and a volume check at armpit, elbow, hip and knee.
  - Screens: component gallery and every screen at the fixed sizes; clipping, kid text under 18 px, targets under 56 px, contrast.
  - Each run writes one sheet that a reviewer must look at.
- Files touched: `tools/art_check/`, `tests/screens/`
- Depends on: A-07, A-08, F-25
- Size: 8 h, Opus
- Done when: it catches four planted faults (hat inside hair, pinched armpit, clipped Next, 14 px label) and passes a clean build.

### A-10 Art direction book
- Stage: S1
- Covers: D23, VIS-23, VIS-34
- What changes:
  - A short picture-led guide: soft rounded shapes, three value groups, one warm focal point per view, saturated colour only for things you can use.
  - Palette by role: snow `#EEF4FB` / `#B9CDEB` / `#8FA9D6`, pine `#1F5A48`, barn red `#C1443F`, timber `#8A5A3A`, window glow `#FFC766`, night blue `#1B2A5C`.
  - Named light presets for all scenes: morning, midday, golden afternoon (look A), twilight and aurora night (look C), warm indoors (Lodge reference).
  - Night rules: all eight skin tones readable, at most 3 lamp lights in the shader, the rest glow sprites.
- Files touched: `art/refs/`, `art/palette.py`
- Depends on: nothing
- Size: 5 h, Fable
- Done when: approved reference frames from real three.js renders exist by day and night for town, Lodge, one game and a kid close-up.

### A-11 The look itself: material values and light presets
- Stage: S1
- Covers: ART-12, CHAR-35, VIS-02, VIS-08, VIS-09, VIS-23, VIS-34, D23
- What changes:
  - F-21 owns the shared material and first matches today's look; this package then sets look A and look C from `P/web/styles.js`: three soft light bands, blue shade, rim 0.25, soft highlight shoulder.
  - Surface families by vertex values, not new programs: sparkling snow, wood, cloth, ice, metal and glass (one 256 matcap atlas), skin, hair with sheen, glow.
  - Computed grain becomes one tiny texture, off on low. Day to night blends without recompiling.
- Files touched: `packages/engine/materials/`, presets
- Depends on: A-10, F-21
- Size: 8 h, Fable
- Done when: the same kid, tree and house match in all eleven scenes side by side; under 2 % clipped pixels in every preset; at most 12 shader programs; frame cost read on one Chromebook.

### A-12 Design system: tokens, components, gallery
- Stage: S1
- Covers: UI-10, UI-11, UI-12, UI-03, UI-04, UI-40, UI-45
- What changes:
  - `tokens.css` (03#UI design system): smallest kid text 18, body 22, question 30, answer 44; colours by role; spacing, radius, three depths, six layers. The dashboard uses the same file, calmer (DASH-82).
  - Scale `clamp(0.85, min(vw/1366, vh/640), 1.6)`, so projectors get large controls.
  - Components: buttons, picture tile, answer button, panel, dialog, dock, progress track, coin counter, speech bubble, toast, tabs, five-step slider, swatch, sticker, picture-password tile. Targets 56 px (64 for main actions), 12 px gaps, visible focus.
  - Motion values from the 03 table; only transform and opacity move; reduced motion is a 120 ms fade.
  - One dialog layer that replaces instead of stacking. A gallery page at three sizes and in every accessibility mode.
- Files touched: `packages/ui/tokens.css`, `components/`, gallery
- Depends on: F-15, F-17; the tokens file ships first, because L-10, W-13 and P-12 need it
- Size: 12 h, Opus with Fable review
- Done when: the gallery passes A-09, and a lint rule rejects raw hex colours and font sizes in new screens.

### A-13 Icon set, first 40
- Stage: S1
- Covers: UI-14
- What changes:
  - 40 icons on a 48 grid: 3 px ink line, at most 3 colours, readable at 28 px in grey, one sprite file, each with a spoken name.
  - Town bar, map places, game chips, coin and dollar, speaker, hint, whiteboard tools, back, lock, gift.
- Files touched: `packages/ui/icons/`
- Depends on: A-10, A-12
- Size: 6 h, Opus
- Done when: town bar, map and game chips show no emoji, and all 40 pass at 28, 48 and 96 px.

### A-14 Characters 1: design sheets and proportions per grade
- Stage: S1
- Covers: D58, D19, D21, CHAR-33, CHAR-25 (builds)
- What changes: *review loop*
  - New design sheets from scratch: turnarounds for grades 1 to 5, one body build (D83), and a line-up of eight to ten varied starter kids that replace Boy / Girl.
  - Three clearly different directions for head, face and body shape are drawn and rendered in clay; the Fable reviewer picks one with written reasons.
  - Proportions (starting values): 3.0 / 3.25 / 3.55 / 4.05 / 4.45 heads tall; legs 38 / 41 / 44 / 48 / 51 % of height; arms long enough to reach handlebars and the top of the head; grades 4-5 with slightly wider shoulders.
  - Blockouts checked at 120 px behind the town camera, where kids are mostly seen.
  - **(D83)** One body build for now; three builds are parked in `00-FUTURE-IDEAS.md`.
- Files touched: `art/refs/characters/`, `art/kid/`
- Depends on: A-07, A-08, A-10
- Size: 12 h, Fable
- Done when: accepted by the review loop; a fresh reviewer orders five unlabelled silhouettes by age correctly, and all ten starter kids look like different people, not recolours.

### A-15 Characters 2: body, hands and clean bending
- Stage: S1
- Covers: D58, ART-05, CHAR-13, CHAR-33
- What changes: *review loop*
  - Final body in three builds with sculpted forms, not merged tubes.
  - **Hands:** proper mittens with a thumb, plus simple bare hands for indoors, each in four shapes: open, grip, point, thumbs up.
  - **Bending:** shoulder helper bones, plus corrective shapes at armpit, elbow, hip, knee and lap. Fixes the prototype's stretched sleeve, pinched knees and floating feet (15#Honest quality review).
  - Simpler versions made for each detail level, not only reduced by machine.
- Files touched: `art/kid/body`, `art/kid/hands`, `art/rig.py`
- Depends on: A-14
- Size: 16 h, Fable
- Done when: accepted by the review loop; a bent joint keeps at least 85 % of its resting volume in arms-up, full crouch, chair-seated and snowmobile poses at grades 1, 3 and 5; seated feet touch the footrest.

### A-16 Characters 3: face and expressions
- Stage: S1
- Covers: D58, ART-05, CHAR-16, CHAR-34
- What changes: *review loop*
  - Head re-sculpted: cheeks, soft lids, nose, ears, four chin shapes. Faces must stop looking related.
  - The drawn eyes and mouths stay as an idea (both audits like them) and are redrawn to suit the new head: 9 eyes, 9 brows, 11 mouths, 6 noses, 8 skin tones.
  - Eight expressions: neutral, happy, big laugh, surprised, thinking, worried, sad, determined. Brows move; eyes look at things.
  - Blinks update a small area, not the whole 768x576 face. A bolder face under 100 px tall.
- Files touched: `art/kid/head`, `packages/avatar/face`
- Depends on: A-14
- Size: 14 h, Fable
- Done when: accepted by the review loop; a fresh reviewer names 7 of 8 expressions at 150 px; a 40-face random sheet has no face scored under 4 for appeal, in every skin tone, by day and night.

### A-17 Putting the new kid in the game, and the Chromebook gate
- Stage: S1 (behind a preview switch)
- Covers: ART-04, CHAR-P3, CHAR-P4, CHAR-27, CHAR-28, CHAR-30, D38
- What changes:
  - Assembler from `P/web/avatar.js`: parts by the contract, one skinned mesh plus face, cached by look. F-29 and M-05 build detail levels and crowds on it.
  - `SD.Kid` adapter so all games keep working; the old kid stays as fallback.
  - For the preview and the gate it wears a small test wardrobe (sample hair, one coat, two hats, the chair) brought up to the contract; missing items fall back to the old kid.
  - Body size comes only from `appearanceGrade`, never the question grade.
  - Old looks map one to one. Boy / Girl becomes the matching open options; `beanie_muffs` becomes beanie plus earmuffs.
- Files touched: `packages/avatar/`, adapter in `js/core/kid.js`
- Depends on: A-15, A-16, F-21, F-23; P-08 and P-13 (`appearanceGrade`)
- Size: 12 h, Opus with a Fable adapter design
- Done when: a look change takes under 8 ms at 4x slowdown (today 22-26); all nine games run with the new kid; **the three Chromebooks hold a steady 30 fps in town. Wardrobe production (A-21 onward) waits for this and for accepted A-14 to A-16.**

---
## Stage S2: accounts and classes

### A-18 Founder hat and badge, first version
- Stage: S2 (children receive them the day accounts start)
- Covers: D38
- What changes:
  - A New Year party hat with a small launcher. A click fires one firework above the kid; 5 colour patterns; short cooldown (start at 8 s).
  - Never more than 3 flashes a second. Calm and reduced-motion modes show one slow star bloom.
  - Badge: gold snowflake pin on the coat plus an album icon. It cannot be bought, given or shared.
  - Works on today's kid; rebuilt on the new kid in A-22.
- Files touched: `js/core/kid.js`, `town.js` effects, icon sprite
- Depends on: P-22 and W-17 (who gets it), G-52 (sound)
- Size: 4 h, Opus
- Done when: the hat fits all 24 hair styles, and the firework runs on the low tier with no frame over 50 ms.

### A-19 Title, sign-in and first-look design
- Stage: S2
- Covers: UI-18, UI-22, UI-23, UI-24, D3, D19, D50; requirement C1
- What changes:
  - Splash with logo and a filling snow globe; a friendly error picture. Title as a living scene with one large Play and big portraits.
  - Styling for the Google button, class-code pad, "teacher or parent?" and waiting screens.
  - Picture-password art: simple pictures, distinct in shape and colour, at least 72 px; the same pictures print on login cards.
  - First look: pick a starter kid, change colours, go. Everything else waits in the closet. Uses today's kid until A-17 is on.
- Files touched: `packages/ui/screens/`, `css/`, `index.html`
- Depends on: A-12; P-07, P-11, W-16 and F-11 build the working screens
- Size: 8 h, Opus
- Done when: all screens pass at the fixed sizes, and a new child reaches town in at most 5 taps after sign-in.

---
## Stage S3: look, feel and sound

### A-20 Characters 4: slots and the fit system
- Stage: S3
- Covers: CHAR-01, CHAR-P1, CHAR-37, CHAR-08, CHAR-23, CHAR-24; requirement A1
- What changes:
  - Slots: hair or covering, head top, ears, eyes, lower face, face fun, neck, torso, back, legs, feet, hands, held. Real glasses and cheek stickers work together.
  - Hats declare cap, band, perch or float; hair supplies open, band, cap and perch shapes; one table of about 20 rows joins them.
  - Bands are generated on the hair surface at build time, so nothing is squashed in the browser.
  - Hanging hair scales with the torso and parts around packs and collars.
  - Blocked rows grey out and say why ("Hat hidden while wearing a suit"). Crowns, halo and ears may sit on suit hoods.
- Files touched: `art/fit/`, `packages/avatar/fit`, catalogue fields
- Depends on: A-08, A-17, G-07 (catalogue)
- Size: 8 h, Fable
- Done when: a new test hat needs one model file and one manifest line and passes all 24 hair styles with no hand fixes.

### A-21 Characters 5: hair
- Stage: S3
- Covers: D58, ART-06, CHAR-02, CHAR-04, CHAR-05, CHAR-20, CHAR-21
- What changes: *review loop, style by style*
  - 24 styles x 4 fitted shapes from four families: swept locks, coily, braids and locs, block and fade. Each style gets its own design pass, not one generator setting.
  - Identity stays under a cap: fringe, sideburns, or a rounded shape at sides and nape.
  - Quiff sweeps forward from the hairline; undercut has a flat top with shaved sides.
  - Smooth curls; darkest hair lifted to about `#2A1E17` with a moving highlight; 10 colours.
  - Textured styles get extra rounds and are checked first, because generators do them worst.
- Files touched: `art/hair/`
- Depends on: A-16, A-20
- Size: 20 h, Fable
- Done when: every style is accepted by the review loop; the 360-cell sheet has 0 fail and at most 10 marginal cells, each approved by eye.

### A-22 Characters 6: hats and head items
- Stage: S3
- Covers: D58, ART-07, CHAR-03, CHAR-06, CHAR-36, D38
- What changes: *review loop*
  - The 15 hats redesigned: beanie, earmuffs, beanie with earmuffs, bear, cat ears, trapper, antlers, Santa, elf, top hat, crown, wizard, halo, ice crown, aurora crown; plus the founder hat.
  - Trapper with a thin cuff and wide flaps; Santa with a long swinging tip; bear with a thinner trim.
  - **(D83)** Headphones and earmuff bands go in front of poofs and big hair; move the poofs back slightly in the models if needed.
- Files touched: `art/hats/`
- Depends on: A-20, A-21 (can overlap)
- Size: 8 h, Opus with Fable review
- Done when: accepted by the review loop, and brows are visible under every cap at every grade.

### A-23 Characters 7: coats, trousers, boots, mittens, scarves
- Stage: S3
- Covers: D58, ART-07, CHAR-13, CHAR-24
- What changes: *review loop*
  - 15 coats redesigned with real cloth forms (quilting, knit, cuffs, hems), 12 colours and 12 trims; trousers, boots, mittens, 2 scarves.
  - Long coats get a skirt bone so hems follow the thighs when sitting.
  - Each coat declares collar radius and back depth.
- Files touched: `art/clothes/`
- Depends on: A-15, A-20
- Size: 14 h, Opus with Fable review
- Done when: accepted by the review loop; no thigh through a hem and no armpit tear in sit, sled, snowmobile, chair and arms-up at grades 1, 3 and 5.

### A-24 Characters 8: backpacks, glasses and face items
- Stage: S3
- Covers: ART-07, CHAR-09
- What changes:
  - 14 packs redesigned at 1.15x (classic) to 1.5x ("Giant") size, lowered 0.05 and moved back by coat depth; a version that hangs on the wheelchair.
  - 11 face items; glasses get their own slot.
- Files touched: `art/packs/`, `art/face/`
- Depends on: A-20, A-23
- Size: 6 h, Opus with Fable review
- Done when: accepted by the review loop, and each pack is recognisable from the town camera at grade 1.

### A-25 Characters 9: animal and snowman suits
- Stage: S3
- Covers: ART-07, CHAR-22, CHAR-23
- What changes:
  - 12 suits redesigned with mid-tone bodies, darker second colours and patterns that show from behind; nothing whiter than 0.85.
  - Hoods accept small head items; colour variants stay as palette slots.
- Files touched: `art/suits/`
- Depends on: A-20, A-23
- Size: 8 h, Opus with Fable review
- Done when: accepted by the review loop, and all 12 can be told apart from behind, in grey, at 120 px on snow.

### A-26 Characters 10: inclusivity set, always free
- Stage: S3
- Covers: D20, ART-08, CHAR-25
- What changes: *review loop*
  - **Cochlear implant**: left, right or both; processor and coil coloured separately from 12 colours; sits properly with hair, hats and coverings; the closet camera turns to show it.
  - Hearing aids left, right or both, in the same colours. Six glasses shapes.
  - Hijab in three wraps, turban, patka, kippah, bonnet; hats and earmuffs fit over them where they would in life.
  - Prosthetic leg styles, leg brace, eye patch, and forearm crutches with their own walk.
  - Never priced, locked or shown as a reward; listed among the normal choices.
- Files touched: `art/devices/`, `art/hair/coverings`, catalogue (`alwaysOwned`)
- Depends on: A-20, A-21
- Size: 10 h, Fable
- Done when: accepted by the review loop with all hats at grades 1, 3 and 5; a new account owns every item; people who use these items, or their families, have been shown them before release (owner arranges).

### A-27 Animation system
- Stage: S3
- Covers: CHAR-P2, CHAR-14, CHAR-15, CHAR-16, CHAR-17, CHAR-11, CHAR-08
- What changes:
  - Layers for movement, action, additive life and face, with blends of 0.12-0.25 s.
  - Steps driven by distance; a run above 3.2 units/s; the standing foot stays planted.
  - Hand and foot targets for grips, reins, poles, ropes, push rims and mugs.
  - Head and eyes turn to the question, a pet, a friend or Santa in 0.3 s.
  - Springs for hair, braids, locs, hat tips, capes and tails: 6 chains for the player, 2 for near kids, none for far.
  - Emotes are data with an id and start time, so other screens can play them. `poseHook` keeps working while games move over.
- Files touched: `packages/avatar/animation/`
- Depends on: A-17, F-17
- Size: 16 h, Fable
- Done when: foot slide is under 5 % when walking and running (today 52-68 %, derived from code); interrupting any emote shows no jump between frames; at most 0.15 ms per frame at 4x for the player.

### A-28 Characters 11: the animation set
- Stage: S3
- Covers: D58, CHAR-19, UI-32; GA-53, GC-39, LOOP-22 (animation art)
- What changes: *review loop, judged in motion*
  - Core: idle variations, walk and run per grade (a first grader bounces, a fifth grader strides), start, stop, turn, jump, land, sit, shiver.
  - All 16 actions redone around one strong pose held 0.4 s, with anticipation, overshoot, and a prop or sparkle.
  - Two new snow-marking emotes: draw a heart, stack a tiny snowman.
  - Game actions: sled lean and tumble; snowball wind-up, pack, dodge; skate push, glide, spin; cast and pull; ladle and pour; push and roll; roll dough, press cutter; play each instrument.
  - Reactions: cheer, kind "try again", coin catch. Never sad about a wrong answer.
- Files touched: `art/clips/`
- Depends on: A-15, A-27; G-40 and each game package place the hooks; W-29 (emote rules)
- Size: 20 h, Fable
- Done when: accepted by the review loop from film strips and recordings at grades 1, 3 and 5; a fresh reviewer names 14 of 16 emotes at 85 px.

### A-29 Characters 12: wheelchair, its animations, a version of every ride
- Stage: S3
- Covers: D20, ART-09, CHAR-25; LOOP-21 (wheelchair part)
- What changes: *review loop*
  - Everyday and sport chair, colour choices, seat height per grade, hands that follow the push rims, feet on the rest.
  - Clips: push, coast, turn on the spot, brake, reverse, reach up, throw, idle, shiver, ramp and creek jump, land.
  - A seated version of **every** emote and reaction (wheelie for hop, wheel-and-arm snow angel, spin tricks).
  - Rides at the same price, speed and unlock step: sledge-hockey sled, sit-ski, mono-ski, snowmobile with side-transfer seat and hand throttle, sleigh with a level deck behind the reindeer.
  - Game props: high-back sled with belt, low counters, clear ice hole, lap tray for snowballs, reach tool.
  - Ramps are modelled into every porch, house step, Lodge and entrance.
- Files touched: `art/mobility/`, `art/clips/chair_*`, scene kits
- Depends on: A-27, A-28; G-24 (games), W-23, W-24 (rides, access check)
- Size: 18 h, Fable
- Done when: accepted by the review loop; every standing clip has a seated partner; hands and wheels stay together in all sheets; W-24's path check and G-24's game sheets pass.

### A-30 Characters 13: whole-cast sign-off and swap drill
- Stage: S3
- Covers: D58, D22, CHAR-P4
- What changes:
  - A fresh Fable reviewer judges the finished set together: 60 random dressed kids across grades, builds, skin tones, devices and rides, still and in motion, in town light, night light and three games, beside the art book.
  - The weakest 15 items go back through the loop, then the set is judged again.
  - Swap drill on finished assets: a second agent, given only `CONTRACT.md`, redesigns one hat, one hair style and one coat and ships them without touching code.
  - Old kid builder and old model files are removed once every game uses the new cast.
- Files touched: `art/`, removal in `js/core/kid.js`, `tools/gen_models.py`
- Depends on: A-20 to A-29, A-31
- Size: 12 h, Fable
- Done when: no item scores under 4; the drill's change list contains only art files and the manifest; all nine games run with the old kid deleted.

### A-31 Rides and trails
- Stage: S3
- Covers: ART-10, CHAR-10, CHAR-18, CHAR-38
- What changes: *review loop*
  - Skates, skis, snowboard, snowmobile (7 paints) and reindeer redesigned.
  - Sized by grade (0.78-1.0); stance follows leg length; small kids get a raised seat instead of sinking in. Sled, stool, rod, shovel and mug size the same way.
  - Five trails in the clay style.
- Files touched: `art/rides/`, `packages/avatar/rides`
- Depends on: A-08, A-27; W-23
- Size: 8 h, Opus with Fable review
- Done when: at grades 1, 3 and 5 hands reach the grips, legs stand within 20 degrees of straight on the board, and no kid sinks into a seat.

### A-32 Twelve pets
- Stage: S3
- Covers: ART-10, CHAR-32; LOOP-20 (animation art)
- What changes: *review loop*
  - Penguin, bunny, cat, dog, cardinal, snowman, polar cub, fox, owl, reindeer, husky and yeti on two shared skeletons; all 43 colour variants.
  - Clips each: idle, move, sit, sleep, cheer, look at kid, three tricks, one helper action. Flyers hover by the child's shoulder.
  - Collars are a colour choice, not "boy / girl" (D83). Pets never look hungry, sick or lonely.
- Files touched: `art/pets/`, `packages/avatar/pets`
- Depends on: A-08; W-22 (tricks and jobs)
- Size: 14 h, Opus with Fable review; Fable builds fox and dog first
- Done when: accepted by the review loop, and each pet reads in silhouette at 60 px.

### A-33 Winter nature: trees, ground, roads, creek, mountains, sky
- Stage: S3
- Covers: ART-11, VIS-06, VIS-11, VIS-13, VIS-14, VIS-15, VIS-16, VIS-17, VIS-21
- What changes:
  - One tree family (3 pines, 2 bare, 1 birch) with snow caps and a light sway; round berry bushes.
  - Ground with gentle height, ridges and painted tint; banks along every road; something to notice every 12 m for about 6 extra draws.
  - Packed-snow roads with real junctions; snow ramps with wooden edges.
  - Creek and ponds with banks, ice edge, dark teal centre, stones and a small frozen waterfall.
  - Painted mountain layers on one strip; four flat-based clouds; dense tree wall at the rim.
  - Built as the "winter pack" of W-37, so seasons can be added later.
- Files touched: `art/props/nature/`, `packages/world/town`, `backdrop`
- Depends on: A-11, F-10, F-28, W-37
- Size: 14 h, Opus with Fable review
- Done when: no town reference view is more than 40 % empty snow, the creek is seen from 20 m, and scene budgets hold.

### A-34 Town landmarks, plaza and props
- Stage: S3
- Covers: ART-11, VIS-10, VIS-12, VIS-18, VIS-35; TOWN-06 (art)
- What changes:
  - A giant landmark per game, seen over the trees: snowball with goggles, top hat and carrot, ski-lift tower, fish-shaped hut, steaming mug, skate, headphones, snowmobile garage with flags, gingerbread house.
  - "PLAY!" shows within 25 m; beyond it, a floating icon.
  - Plaza: hero tree whose lights can grow (W-32, M-33), fire ring, benches, stalls, snowflake paving.
  - Lamps, signs, fences and the rest of about 60 props, instanced. Roofs with thick snow and icicles.
  - **(D74, D78)** Positions come from the town layout file (W-38): one set of landmarks, props, district names and lamp colours serves all three layouts. The cocoa stand is on its own street, off the plaza.
- Files touched: `art/props/`, `art/buildings/entrances/`
- Depends on: A-11, A-13, F-22, W-13 (positions)
- Size: 14 h, Opus; Fable for the nine landmarks
- Done when: a reviewer new to the town matches 9 of 9 landmarks to games from pictures at 40 m.

### A-35 Camera, see-through objects and shadows
- Stage: S3
- Covers: VIS-03, VIS-04, VIS-05, VIS-09
- What changes:
  - Town camera about 9.5 back and 3.6 up (today 11.5 and 5.4); horizon near 38 % from the top; at least 15 % sky; it rises near obstacles and entrances.
  - Anything between camera and kid fades as a whole object with a dotted pattern, glow included; a soft kid outline as fallback.
  - One shadow layer per town chunk: contact blob plus a long blue sun shadow that follows the time of day. Sharper two-part shadow for the kid.
- Files touched: `packages/world/town/camera`, `packages/engine/`
- Depends on: A-11, W-14 (camera turning), F-22
- Size: 8 h, Opus
- Done when: on a scripted walk of all roads the kid is never hidden over 0.5 s; every reference view has at least 15 % sky; tap-to-walk lands within 0.5 units in the far half of the screen.

### A-36 Effects and the aurora night
- Stage: S3
- Covers: VIS-08, VIS-22, D23
- What changes:
  - Three-layer snowfall, landing puffs, snow falling from bumped trees, glints, steam, embers, ice cracks, splashes, shooting star, wind streaks (03#E. Effects list).
  - Night: moving aurora, orange lamp pools, window light on snow, glow sprites, coloured rims.
  - One pooled system, 300 particles at most on Auto. Calm mode and reduced motion respected.
- Files touched: `packages/engine/fx`, `packages/world/backdrop`
- Depends on: A-11, W-04
- Size: 8 h, Opus; Fable for the night look
- Done when: night frames match the approved reference, text over the scene passes contrast, and effects add at most 6 draws.

### A-37 Homes, yards and the ten-lot street
- Stage: S3
- Covers: VIS-01, VIS-19, VIS-20, ART-11, D15, D52; TOWN-21, MP-60, MP-62 (art)
- What changes:
  - Three house bodies, each with its own porch, roof and chimney, on the same named sockets. Free wall colours: barn red, navy, sage, mustard, cream, slate.
  - Every home item redesigned to read from the road: doors, wreaths, lights on sagging wires, icicles, lanterns, mats, mailboxes, all yard pieces. Mailbox moves 1.5 units outward; Frosty can be swapped.
  - Near, street and far versions of each decoration for M-07.
  - Ten lots with fence, path and hedges; body and default colour vary, so neighbours never match. Friendly empty lots. Streets differ by door colours, tree mix and lamps.
  - A small music box on the porch; the tune plays only on the porch (D52); the notes are visible from the road (D82).
  - **(D74)** Ten lots in each of the three layouts, placed from W-38's layout file.
  - **(D82)** A house with a tune shows small floating music notes visible from the road.
- Files touched: `art/buildings/homes/`, `art/buildings/street/`, `art/props/porch/`
- Depends on: A-08, A-11, M-03, M-07, W-18, W-19
- Size: 18 h, Opus with Fable review
- Done when: each item is recognisable at 20 units by day and night; body x door x lights sheets pass; ten decorated houses meet M-07's budget.

### A-38 House ladder art
- Stage: S3 (coin steps with W-21; badge steps are used from S4 by W-30)
- Covers: D49, D53, VIS-19; TOWN-22 (art)
- What changes: *review loop*
  - Six steps on all three bodies: **Cozy Cabin**; **Porch Lights** (150 coins); **Big Porch and Yard** (400, more decoration spots, fence and path); **Star Roof** (5 skill badges, glowing star pattern); **Two-Storey House** (900); **Snow Castle Trim** (1,500 + 10 badges, icy turrets and banner).
  - Add-on pieces on shared sockets, because steps can be earned out of order (W-21). Plot size never changes; ramps stay at every step.
  - Each step changes the outline or the light at street distance.
  - Front-door screen: six pictures of **the child's own** house, about 200 px each, all visible at 1366 wide, with price or badge goal and progress bar. A short building moment.
  - **(D92)** Also: the fence-becomes-snow-fort-walls look on the Snow Castle step. The family of special roofs and the big themes are A-57.
- Files touched: `art/buildings/homes/steps/`, `packages/ui/screens/houseladder`
- Depends on: A-37, W-21, W-30, G-13 (prices)
- Size: 14 h, Fable for designs, Opus to build
- Done when: a reviewer orders the steps from street-distance pictures by day and night; every allowed combination of steps x body passes the sheet; the far version stays within 800 triangles.

### A-39 The Lodge, inside and out
- Stage: S3
- Covers: VIS-32, VIS-33, D24, ART-11
- What changes:
  - Exterior rebuilt with a ramp and a blank sign board; the game writes "Rainwater Lodge" or "Room N Lodge" from class data, also on map, menus and prompts.
  - Interior keeps its layout and light, with clearer signs, large icons, rim light on the kid, fire flicker, and nothing in front of "Outside".
  - Try-on corners with camera spots for clothes, pets, rides, porch items and emotes.
- Files touched: `art/buildings/lodge/`, `packages/world/lodge`
- Depends on: A-11, W-07, W-20, M-03 (sign data)
- Size: 8 h, Opus
- Done when: "Room 1" to "Room 9999" fit the sign by day and night, and a wheelchair kid reaches every corner.

### A-40 Game scenes 1: skating, fishing, sled, delivery
- Stage: S3
- Covers: VIS-24, VIS-25, VIS-26
- What changes:
  - Skating: blue-teal ice with scratches, painted snowflake, soft fake reflection.
  - Fishing: cosy hut, dark water, glowing hole, bubbles, distinct species.
  - Sled: banked course, near trees, gates, working lift, cheering snowmen, spray and speed lines; three different-looking slopes.
  - Delivery: village road with houses, bridges, lanterns and mailboxes, unlike the sled hill. Answers also as coloured lane chips.
- Files touched: `art/props/games/`, scene parts of the four games
- Depends on: A-11, A-31, A-33; G-29, G-33, G-36, G-38 (play first)
- Size: 16 h, Opus with Fable review
- Done when: each scene has one clear focal point, matches its approved frame, passes light and clipping checks, and stays at or under 70 draws.

### A-41 Game scenes 2: snowball, snowman, bakery, studio, cocoa
- Stage: S3 (bakery's final layout follows G-45 in S4)
- Covers: VIS-27, VIS-28, VIS-29, VIS-30, VIS-31
- What changes:
  - Snowball: ghost ice blocks instead of plus buttons, rivals peeking, flags, lasting splats, snowballs that show on white.
  - Snowman: closer camera, podium centre, parts in front, roll tracks, request as a picture on an easel.
  - Bakery: order ticket at the side, real oven glow, flour, trays, jars, steam.
  - Studio: a real stage with spotlights, large instruments, pulsing speakers, animal audience.
  - Cocoa: composition kept; softer trees, readable board, portraits of the real customers.
- Files touched: scene parts of the five games, `art/props/games/`
- Depends on: A-28, A-42; G-32, G-41, G-43, G-45, G-47 (play first)
- Size: 18 h, Opus; Fable for the studio
- Done when: as A-40, and the thing the child is making is never covered at 1366x600.

### A-42 Townsfolk, guide, Santa and the teacher
- Stage: S3
- Covers: UI-48, D41, D51; TOWN-05, GC-36, MP-58 (art)
- What changes: *review loop*
  - Six recurring characters (guide, baker, fisher, mail carrier, music teacher, sled ranger) and about ten regular customers from the same kit.
  - Santa with sleigh, sack and a "bonus question" pose: 5 coins, then 20 more if right.
  - Teacher avatar: adult proportions (about 1.15 x grade 5), staff scarf, gold badge, our apple icon.
  - Final styling of the first-five-minutes screens and footprints.
- Files touched: `art/kid/npc/`
- Depends on: A-22, A-23, A-28; W-05, W-12, W-25, M-20
- Size: 10 h, Opus with Fable review
- Done when: a teacher is told from students at 30 m by shape alone, and each character is recognisable without a label.

### A-43 Full icon set, goodbye to emoji
- Stage: S3
- Covers: UI-14
- What changes:
  - About 50 more icons: album, badges, emote wheel, sound, seasons, reactions, neighbourhood, gifts, settings.
  - Pictures of the real 3D item for pets, doors, rides and yard pieces.
  - Word pictures in reading questions (221): one bundled, licence-clean picture font, the same on every computer.
- Files touched: `packages/ui/icons/`, all screens
- Depends on: A-13, L-23 (which pictures carry meaning)
- Size: 10 h, Opus
- Done when: a search finds no emoji in student screens outside the bundled set.

### A-44 Creator, closet and Lodge shop design
- Stage: S3
- Covers: UI-15, UI-16, UI-18, UI-19, UI-20, CHAR-07, CHAR-25, CHAR-26, D25
- What changes:
  - W-20 builds the flow (closet anywhere for owned items; try on and buy at the Lodge). This package designs the screens and the live kid beside them.
  - 150 px pictures, a spoken name, one price, one button, or "12 more coins". No paragraphs. Colour and name after buying.
  - Face split into Eyes, Brows, Nose, Mouth, Extras. Drag the kid to turn; the camera moves to the part being changed.
  - Devices, glasses, coverings and wheelchair sit in the normal tabs.
  - Item pictures use the child's own colours; fixed items get pictures baked with the model, so a swapped model updates its picture.
- Files touched: `packages/ui/screens/closet`, `shop`, `create`, `tools/art.sh thumbs`
- Depends on: A-12, A-20, W-20, F-30
- Size: 14 h, Opus with Fable layout review
- Done when: buying and wearing takes 3 taps from a shop corner, no tab scrolls more than one extra screen at 1366x600, and no picture differs from what the kid then wears.

### A-45 Town screen, map, emote wheel, pop-ups and transitions
- Stage: S3
- Covers: UI-02, UI-25, UI-27, UI-36, UI-40, UI-42, UI-43, UI-45
- What changes:
  - Final styling of W-13's reduced town screen: Map, Emote, Jump, portrait, coins, one arrow.
  - Illustrated map with painted landmarks that match A-34. Compact door card with a big play arrow.
  - In games: one progress trail and one score; total coins hidden until the end.
  - Sound pop-up with note and bell icons, five-step sliders, faces for voices.
  - Snow-swirl wipe between places (500 ms); matching open and close motion.
- Files touched: `packages/ui/hud`, `map`, `popovers`
- Depends on: A-12, A-34, W-07, W-13, G-55
- Size: 10 h, Opus
- Done when: at most 7 controls show in town, each at least 56 px at all sizes.

### A-46 Question, whiteboard and lesson design
- Stage: S3
- Covers: UI-01, UI-05, UI-11, UI-30, UI-31, UI-32, UI-33, UI-38; requirements A6, A8
- What changes:
  - L owns the card, workspace and lessons (L-05, L-10, L-31). This package gives them final components and art, starting with a simple set in S1 for L-10.
  - Workspace at 600 high: header 64, answers 96, tools 72 wide, about 420 px of work height; question and answers always visible.
  - Question pictures: labels at least 20 px, stacked fractions, readable clocks, larger art. Recognisable stylised coins; values only as a hint.
  - Right answer: the picture completes itself, the kid cheers, coins fly, under 1.2 s, with varied praise. Lessons: one idea a page.
- Files touched: `packages/ui/question`, `workspace`, `packages/learning/visuals`
- Depends on: A-12, L-05, L-10, L-12, L-25, L-31
- Size: 12 h, Opus; Fable for the workspace frame
- Done when: every question and answer type passes the checks, and the work area is at least 60 % of the screen at 1366x600.

### A-47 Results, rewards and coins
- Stage: S3
- Covers: UI-32, UI-34, UI-35, UI-45
- What changes:
  - Results show what the child made or did, medals, progress to the next goal, "Play again" and "Back to town". Game buttons hide first.
  - One shared reward moment (1.2 s, skippable) with "Put it on" or "Put it in my yard".
  - Coins fly to the counter in the right unit for the grade. Toasts use the card style.
- Files touched: `packages/ui/results`, `reward`
- Depends on: A-12, A-28, G-04, G-21, G-25, G-40
- Size: 8 h, Opus
- Done when: all nine games show their own result picture and the amount shown equals the amount added.

### A-48 Album, Today card, wrap-up, Brain Boost and Decorate design
- Stage: S3
- Covers: UI-28, UI-29, UI-47, D54; LOOP-06, LOOP-07, LOOP-09, LOOP-10 (art)
- What changes:
  - About 60 sticker pictures and the skill badge pictures (no grade, no level); grey outlines that fill with colour.
  - Final styling for the Today card, wrap-up and Brain Boost invitation.
  - Decorate: glowing slot outlines and a bottom tray that never covers the house.
- Files touched: `packages/ui/screens/`, `art/stickers/`
- Depends on: A-12, A-43; W-09, W-10, W-11, W-18, W-26, W-30
- Size: 12 h, Opus
- Done when: a reviewer using only pictures and the speaker can say what each suggested goal asks for, and every page fits at 1366x600.

### A-49 New things to buy: models
- Stage: S3 (first set), S5 (rest)
- Covers: D37, CHAR-37; ECO-22, GC-37, LOOP-11 (art)
- What changes: models for G-13's list and the events:
  - About 13 new wearables (boot and mitten styles, scarves, hats, coats), bringing the total to about 100.
  - Path, fence, garden lights, porch swing, chimney and roof ornaments; five seasonal yard sets of about 8.
  - Looks-only upgrades for the cocoa stand, bakery, snowman yard and music stage; skins for sleds, fishing hut and rink lights; pet bandana, bed, bowl and toy.
- Files touched: `art/`, catalogue
- Depends on: A-30, A-37, G-13, W-31
- Size: 20 h, Opus with Fable review
- Done when: every item passes the contract, the sheets and the review loop, and shows in the shop and in the world.

### A-50 Remaining small screens
- Stage: S3
- Covers: UI-39, UI-40, UI-41, CHAR-19
- What changes:
  - Restyle confirm, leave game, PIN (until P-24 removes it), accessibility, credits, offline and reconnecting notes, 3D-failed page, blind-mode and switch screens.
  - Emote shop shows short moving previews.
- Files touched: `packages/ui/dialogs`, `access`
- Depends on: A-12, A-43, P-24
- Size: 5 h, Sonnet
- Done when: a crawl that opens every screen finds no old CSS class.

### A-51 Whole-game polish pass and clean-out
- Stage: S3 (last), repeated briefly after S5 and S6
- Covers: D9, D22, D35; 03#Before and after by screen
- What changes:
  - A fresh Fable reviewer scores every scene, screen and animation against the art book; the lowest 15 get another round.
  - Looks tuned on the three Chromebooks: colour on dim panels, touch feel, frame rate.
  - Hero pieces that still disappoint are listed for the owner. Old models and dead CSS removed.
- Files touched: all of the above
- Depends on: all S3 packages here, F-31
- Size: 14 h, Fable
- Done when: nothing scores under 4 of 5, all picture tests and budgets pass, and no old file is used.

---
### A-57 Special roofs, snow-fort walls and big house themes: art
- Stage: S3 (Blender rebuild)
- Pilot: no, after the pilot
- Covers: D92, D96
- What changes: *review loop*
  - **(D92)** A small family of special roofs, and snow-fort walls that replace the yard fence.
  - **(D96)** Themes: Gingerbread house, Ice palace, Log cabin lodge, Snow fort castle, Toy workshop, Northern lights observatory, Treehouse in a giant pine, Aquarium house, Cat house with lots of cats, Dog house with lots of dogs. One or two more (candidates: rocket house, giant snow-globe house, music-box house) only if the owner picks them.
  - Each is animated or has a light show, is fun, and leaves every decoration socket, yard item and light visible on all house bodies.
  - Near, street and far versions; calm and reduced-motion settings still the animation.
- Files touched: `art/buildings/homes/themes/`, `art/buildings/homes/steps/`
- Depends on: A-08, A-37, A-38
- Size: 40 h, Opus with Fable design and review
- Done when: accepted by the review loop; each theme reads from the road by day and night with a fully decorated yard, and ten themed houses stay inside M-07's budget.

## Stage S5: neighborhoods

### A-52 Neighborhood screens
- Stage: S5
- Covers: D4, D16, D41, D42, D52; MP-56, MP-64, MP-66, MP-85 (art)
- What changes:
  - Street picker, "move my house" and visiting screens as pictures of real streets; Sleigh Stop art.
  - Name tag style, gold for staff. Small bubbles for "in a game", "at the Lodge", "away".
  - Four positive mailbox stickers; the owner sees who left each; no totals on the street.
  - No picture suggests a porch tune can be heard from the road.
- Files touched: `packages/ui/screens/neighborhood`
- Depends on: A-12, A-43; M-06, M-10, M-11, M-14, M-17, M-19
- Size: 8 h, Opus
- Done when: all screens pass at 1366x600 and two streets are told apart from one picture.

### A-53 Light versions for crowds
- Stage: S5
- Covers: CHAR-P3, CHAR-27, D20; MP-52, MP-59 (art)
- What changes:
  - Tuned near, mid and far art for M-05 and M-22: rides at 2,500 / 400 triangles including every adapted ride; pets at two draws.
  - Billboards from front, back and side; a wheelchair user is always shown seated.
  - A soft snow-kid stand-in while a friend's avatar loads.
- Files touched: `art/*/lod`
- Depends on: A-30, A-31, A-32, M-05, M-22 (a first pass is needed in S3 for M-05)
- Size: 8 h, Opus
- Done when: M-05's and M-22's budgets hold, and a reviewer does not notice detail changes in a recorded walk-past.

---
## Stage S6: together

### A-54 Snowball arena, lobby, question break and waiting game art
- Stage: S6
- Covers: D29, D39, D40, D46; requirement C4
- What changes:
  - Friendly arena for 2, 3 and 4 kids; coloured forts and flags; no win or lose wording.
  - Lobby with waiting friends; a calm shared snow-globe timer; a bonus-round reveal that grows with the group's answers (at least 20 s); a group picture at the end. Nobody sees another child's wrong answers.
  - Art and silly surprises for M-29's snowflake catcher, unlike any existing game.
- Files touched: `packages/ui/screens/lobby`, `art/props/together/`
- Depends on: A-41, M-26 to M-31
- Size: 10 h, Opus
- Done when: all screens pass with four clients, and a grade 1 kid and a wheelchair kid can both see and throw over their fort.

### A-55 Art for shared activities, gifts and hat sharing
- Stage: S6
- Covers: D38, D43, D44, D45, D48
- What changes:
  - Co-op Cocoa: longer counter with a low section. Skate Together: linked-hands and sledge poses, glowing patterns.
  - Neighborhood Tree light show; Class Blizzard projector screen; Jam Session circle; fenced snowball meadow with a "closed" look.
  - Gift wrapping, "2 of 3 gifts left", delivery at the mailbox; "Share my hat?" with a small firework for both; a card for a teacher's coin gift.
- Files touched: `art/props/together/`, `packages/ui/screens/gift`
- Depends on: A-22, A-34; M-33 to M-39, G-10
- Size: 14 h, Opus; Fable for the light show
- Done when: each passes light, budget and size checks, and Class Blizzard is readable from 6 m on a projector.

### A-56 New places: Weather Station and Snow Post Office
- Stage: S6
- Covers: ART-11; art for W-35 and W-36
- What changes: two landmarks, two scenes, their props and result pictures, seated and standing.
- Files touched: `art/buildings/`, `art/props/games/`
- Depends on: W-35, W-36 (only if the owner approves them)
- Size: 10 h, Opus with Fable review
- Done when: as A-40.

## Finding coverage table
"+" = done in slices; the last package is the final one.

| ID | Where |
|---|---|
| CHAR-01 | A-05 (today's kid); solved for good by the fit system in A-20 |
| CHAR-02 | A-05 + A-21 |
| CHAR-03 | A-05 + A-22 |
| CHAR-04 | A-21 |
| CHAR-05 | A-05 + A-21 |
| CHAR-06 | A-05 + A-22 |
| CHAR-07 | A-05 + A-44 |
| CHAR-08 | A-20 + A-27 |
| CHAR-09 | A-24 |
| CHAR-10 | A-31 (in games: G-24) |
| CHAR-11 | A-05 + A-27 (in games: G-24) |
| CHAR-12 | A-05 (final in games: G-24) |
| CHAR-13 | A-15 + A-23 |
| CHAR-14 | A-27 |
| CHAR-15 | A-27 |
| CHAR-16 | A-16 + A-27 |
| CHAR-17 | A-27 |
| CHAR-18 | A-05 + A-31 |
| CHAR-19 | A-28 + A-50 |
| CHAR-20 | A-21 |
| CHAR-21 | A-21 |
| CHAR-22 | A-25 |
| CHAR-23 | A-05 + A-20, A-25 |
| CHAR-24 | A-20, A-23 |
| CHAR-25 | A-14, A-26, A-29, A-44 |
| CHAR-26 | A-44 (flow: W-20); its "buy inside the closet" part is overridden by D25 |
| CHAR-27 | A-17 + A-53 (drawing: F-29, M-05) |
| CHAR-28 | A-17 (caches: F-30) |
| CHAR-29 | handed to workstream F (F-12) |
| CHAR-30 | A-17 (stored value: P-08, P-13) |
| CHAR-31 | handed to workstream F (F-17) |
| CHAR-32 | A-05 + A-32 |
| CHAR-33 | A-14 + A-15 (numbers adjusted, see Conflicts) |
| CHAR-34 | A-16 |
| CHAR-35 | A-11 |
| CHAR-36 | A-22 |
| CHAR-37 | A-20 + A-49 |
| CHAR-38 | A-31 (in games: G-24) |
| CHAR-P1 | A-06 + A-09, A-20 |
| CHAR-P2 | A-27 |
| CHAR-P3 | A-17 + A-53 (drawing: F-29, M-05) |
| CHAR-P4 | overridden by D22 and D58 (full Blender redesign); carried out in A-17, A-30 |
| VIS-01 | A-01 + A-37 |
| VIS-02 | A-01 + A-11 |
| VIS-03 | A-35 |
| VIS-04 | A-35 |
| VIS-05 | A-35 |
| VIS-06 | A-33 |
| VIS-07 | A-01 |
| VIS-08 | A-01 + A-11, A-36 |
| VIS-09 | A-11 + A-35 |
| VIS-10 | A-01 + A-34 |
| VIS-11 | A-33 |
| VIS-12 | A-01 + A-34 |
| VIS-13 | A-33 |
| VIS-14 | A-33 |
| VIS-15 | A-33 |
| VIS-16 | A-33 |
| VIS-17 | A-33 |
| VIS-18 | A-34 |
| VIS-19 | A-37 + A-38 |
| VIS-20 | A-37 (behaviour: W-19) |
| VIS-21 | A-02 + A-33 |
| VIS-22 | A-01 + A-36 |
| VIS-23 | A-10, A-11 |
| VIS-24 | A-40 (play: G-33) |
| VIS-25 | A-40 (S0 contrast fix: G-37) |
| VIS-26 | A-40 (play: G-29, G-36) |
| VIS-27 | A-41 (play: G-32) |
| VIS-28 | A-41 (play: G-42, G-43) |
| VIS-29 | A-02 + A-41 (play: G-45) |
| VIS-30 | A-41 (play: G-47) |
| VIS-31 | A-41 |
| VIS-32 | A-39 |
| VIS-33 | A-39 (S0 rename: W-07); its suggested "Timber Lodge" is overridden by D24 |
| VIS-34 | A-10, A-11 |
| VIS-35 | A-34 |
| VIS-36 | A-01 (behaviour: W-13) |
| UI-01 | A-03 (check) + A-46; the S0 card rebuild is handed to workstream L (L-05) |
| UI-02 | A-03 + A-45 |
| UI-03 | A-03 + A-12 |
| UI-04 | A-12 |
| UI-05 | A-46 (design); the workspace is handed to workstream L (L-10) |
| UI-10 | A-12 |
| UI-11 | A-12 + A-46 |
| UI-12 | A-04 + A-12 (speaker outside the answer: L-05) |
| UI-13 | A-04 |
| UI-14 | A-13 + A-43 |
| UI-15 | A-44 (flow: W-20) |
| UI-16 | A-44, settled by D25 (flow: W-20) |
| UI-17 | A-04 |
| UI-18 | A-19 + A-44 |
| UI-19 | A-04 + A-44 |
| UI-20 | A-44 |
| UI-21 | A-04 |
| UI-22 | A-19, settled by D19 |
| UI-23 | A-19 (technical part: F-11) |
| UI-24 | A-19 (behaviour: W-16) |
| UI-25 | A-45 (behaviour: W-13) |
| UI-26 | handed to workstream F (F-13) |
| UI-27 | A-45 (behaviour: W-13) |
| UI-28 | A-48 (behaviour: W-26) |
| UI-29 | A-48 (behaviour: W-09) |
| UI-30 | A-46 |
| UI-31 | A-46; checking against the standard is handed to workstream L |
| UI-32 | A-28, A-46, A-47 |
| UI-33 | A-04 + A-46 |
| UI-34 | A-47 (content: G-21, G-25) |
| UI-35 | A-47 |
| UI-36 | A-45 (behaviour: W-07) |
| UI-37 | A-04 (town HUD, title); lesson and card: L-06; accounts: P-13 |
| UI-38 | A-46 (lesson content: L-31) |
| UI-39 | A-04 + A-50; replacement handed to workstream P (P-24) |
| UI-40 | A-12 + A-45, A-50 |
| UI-41 | A-04 + A-50 |
| UI-42 | A-45 (settings: G-55) |
| UI-43 | A-45 |
| UI-44 | A-02 |
| UI-45 | A-12 + A-45, A-47 |
| UI-46 | A-02 |
| UI-47 | A-48 (screen: W-18) |
| UI-48 | A-42 (flow: W-12) |
| ART-01 | handed to workstream F (F-04) |
| ART-02 | handed to workstream F (F-10) |
| ART-03 | A-07 (manifest and budgets in CI: F-23) |
| ART-04 | split: contract A-08, assembler and adapter A-17; loader handed to workstream F (F-23), drawing to F-29 |
| ART-05 | A-15, A-16 |
| ART-06 | A-21 |
| ART-07 | A-22, A-23, A-24, A-25 |
| ART-08 | A-26 |
| ART-09 | A-29 |
| ART-10 | A-31, A-32 |
| ART-11 | A-33, A-34, A-37, A-39, A-56 |
| ART-12 | A-11 (material code: F-21) |
| ART-13 | A-06 + A-09 (compare tool: F-25) |

## Conflicts and choices
1. **How finished the characters must be.** File 15 plans to extend the prototype with 3-5 rounds per group; D58 asks for a full overhaul. D58 wins: new design sheets, a pass per body part, and no acceptance under 4 of 5. This is why hours exceed file 15's 29-37.
2. **Proportions.** File 02 proposes 3.2 to 4.6 heads tall; the prototype has 2.8 to 4.2. Starting point 3.0 to 4.45, with the step at grade 4 that D21 asks for. A-14 may tune it.
3. **Procedural or authored kid.** File 02 recommends the procedural kid; D22 and D58 win.
4. **What "swappable" covers.** Anything that follows the contract swaps freely. A different skeleton is a new contract version and means re-exporting every wearable and clip. So the skeleton is settled in A-08 and A-15, before mass production.
5. **Buying in the closet** (CHAR-26): D25 decides, Lodge only. The one exception is the house step at the front door (D49, W-21).
6. **Fixing today's hats now.** File 02 calls a table patch fragile. Done anyway in S0, because Michael named it first and the new kid arrives later.
7. **Budgets.** File 03 suggests a 120-draw town; file 01 measured and says 90. File 01 wins. Kid sizes follow F's table.
8. **Vertex or pixel lighting.** File 01 wants vertex lighting; the chosen look was rendered per pixel. Pick: soft bands per pixel on medium and up, per vertex on low; confirm on a Chromebook before A-21.
9. **House steps.** TOWN-22 has five coin tiers; D49 has six with badges. D49 wins.
10. **Ladder art stage.** The brief lists the ladder in S5; W-21 ships coin steps in S3. The art is therefore in S3.
11. **Founder hat stage.** Art belongs to S3, but children get the hat when accounts start. A first version ships in S2.
12. **Emoji in other plans** (apple, stickers, tools) are placeholders. Shipped screens use our icons.
13. **Porch tune.** Nothing may suggest a tune is heard from the road (D52).
14. **Hour scales differ between workstreams** (L and P estimate much shorter hours than F, G, M and W). The master plan should set one scale before comparing totals.

## Owner actions needed
- Test the new kid on the three Chromebooks at the end of S1 (A-17). Wardrobe production waits for it.
- Look at four sets of pictures when they are ready: character designs, full wardrobe, town by day and night, house ladder. Notes are welcome; work does not stop for them (D22).
- Ask people who use a cochlear implant, a wheelchair and head coverings, or their families, to look at those items before release.
- A second Chromebook session at the end of S3: colour on dim screens, touch, speed.
- Only if wanted: about $20-40 once for an AI 3D tool for a few hero pieces.

## Open questions for the owner
1. Headphones on poofs and big hair: **settled (D83): in front of the poofs; move the poofs back slightly in the models if needed.**
2. Three body builds (slim, medium, round), shown as pictures without words? Default: yes.
3. Pet "boy / girl" collars become a colour choice? Default: yes.

## Bullets for Michael

**Fixed right away on today's game**
- The front door you buy is fully visible instead of hidden behind cream trim.
- Midday snow is no longer glaring white; drifts and footprints show.
- Roads no longer glow at night, and evening snow turns a pretty blue.
- The town square paving is calmer and the big tree is properly green.
- Snowflakes look like snowflakes, and it no longer snows indoors.
- The circles that mark where to stand are easier to see.
- Signs, gates and cookies are no longer hidden behind the question or banner.
- The ramp blocking the Snowball Fight entrance moves aside.
- Sled slopes are picked from three clear picture cards.
- Map and Jump no longer disappear on upright tablets.
- Button and text colors are easier to read.
- Grade and subject no longer show on the town screen or title.
- "Keep playing" is the big, safe button when leaving a game.
- Character creator labels no longer overlap, turn arrows no longer cover the boots, and an arrow shows when there is more to see.
- The teacher settings screen is tidier until the dashboard replaces it.
- An automatic check catches cut-off buttons on every screen (new).

**A full redesign of the characters, not a touch-up**
- The kids are redesigned from scratch in Blender. The sample you saw is only a starting reference.
- Work goes step by step: design drawings, body, face, hands, hair, clothes, then movement.
- After each step, a separate top-level reviewer checks pictures of first, third and fifth graders from all sides, and in motion.
- Nothing is accepted until it scores at least 4 out of 5. If something stays weak, the method changes, not the standard.
- Each grade has its own body shape; fourth and fifth graders look a bit older, with longer legs.
- Faces are resculpted so kids look like different people, with redrawn eyes, brows, noses and mouths.
- Kids show eight feelings, and look at the question, their pet or a friend (new).
- Proper hands: better mittens, plus bare hands indoors, that can hold, point and give a thumbs up (new).
- Shoulders, elbows and knees bend cleanly, including when sitting.
- Three body builds to choose from (new).
- Kids take much less computer power to draw.
- A final review looks at 60 random kids side by side and sends the weakest pieces back.

**Easy to upgrade later**
- Yes, you can overhaul models later: a newer model file replaces the old one, with no game code changes (new).
- This works for kids, hair, clothes, pets, rides, houses and props, because all follow one written set of rules (new).
- An automatic test swaps in different models and checks pictures of the results before anything goes live (new).
- If you do not like a new model, going back to the old one is a one-line change (new).
- Models from an artist or another tool can be brought in and are checked against the same rules (new).
- The one bigger job would be changing the skeleton inside the kids, so that is settled first.

**Hair, hats and clothes**
- Headphones, cat ears and antlers sit in front of hair puffs instead of cutting through them (first fix right away).
- Crowns, top hats and halos sit on top of tall hair instead of sinking in (first fix right away).
- No more bald patches in two of the haircuts (right away).
- Beanies no longer hide the eyebrows (right away).
- When picking hair, the hat comes off so you can see it (right away).
- All 24 hair styles are redesigned, with extra care for curly, coily, braided and loc styles.
- Hair still shows its style and color under a winter hat.
- All 15 hats, 15 coats, 14 backpacks, 11 face items, 12 suits, plus boots, mittens and scarves, are redesigned.
- Backpacks are bigger, so kids can see what they paid for.
- Long hair no longer buries a first grader's backpack.
- Long coats move with the legs when sitting.
- Animal suits have clearer colors and patterns, so they stand out on snow.
- Real glasses can be worn together with fun face items (new).
- Every hat is checked with every hair style, on small, middle and large kids, so problems do not come back (new).

**Every child can look like themselves**
- Boy / Girl is replaced by a row of varied ready-made kids to start from (new).
- Cochlear implants, left, right or both, in many colors (new).
- Hearing aids in the same colors (new).
- Six glasses shapes (new).
- Hijab, turban, patka, kippah and bonnet, with hats that fit over them where they would in real life (new).
- Prosthetic legs, leg braces, forearm crutches and an eye patch (new).
- A wheelchair and a sport chair with their own push, turn, stop and jump animations (new).
- Every emote and reaction has a wheelchair version (new).
- A wheelchair version of every ride, at the same price and speed: sledge, sit-ski, mono-ski, snowmobile and sleigh (new).
- Wheelchair users can play every game, with ramps at every door (new).
- All the devices, coverings, glasses and chairs are free and always available, never a prize (new).

**How kids move**
- Feet no longer slide; kids walk and run at the right pace, and each grade moves a little differently.
- Movements blend smoothly instead of jumping.
- Hair, braids, capes and hat tips swing.
- Hands really hold handlebars, ropes, poles and mugs.
- All emotes are redone so they are clear from far away.
- Two new emotes leave a mark in the snow: draw a heart and stack a tiny snowman (new).
- Each game gets its own actions, such as casting a line, rolling dough and playing instruments.
- Kids cheer for right answers and never look sad about wrong ones.

**Pets and rides**
- All 12 pets are redesigned in all their colors, and can sit, sleep, cheer and do three tricks.
- Flying pets stay at the child's shoulder.
- Pet collars are chosen by color instead of boy or girl.
- All five rides, their paints and trails are redesigned.
- Rides, sleds, stools and fishing rods are sized to the child.
- First graders get a step stool at tall counters.

**The town**
- The whole game gets the storybook clay winter look by day.
- Nights get the northern lights look: aurora, warm lamps and glowing windows.
- Town, Lodge and all games share one style.
- The camera sits lower, so you see sky, sun and mountains.
- Trees and lamps in front of the child turn see-through.
- Soft shadows, so nothing seems to float.
- Drifts, banks, animal tracks and small things to find, instead of empty white fields.
- New trees, bushes, mountains, clouds, roads and snow ramps.
- The creek and ponds look like real ice, with a small frozen waterfall.
- Each game has a giant landmark that a non-reader can recognize from far away.
- The square gets a hero tree, a fire ring, benches and market stalls.
- New snow, steam, sparkle and fire effects, with calmer versions for sensitive kids.
- Six friendly town characters, including a guide for new players (new).
- Santa is redesigned, with a sack and a bonus question.
- Teachers get an adult avatar with a clear badge (new).

**Homes and the Lodge**
- Three house shapes in calm colors, so neighbors do not look the same.
- Children choose their wall color for free (new).
- All doors, lights, wreaths, mailboxes and yard items are redesigned and easy to see from the road.
- The mailbox no longer hides a decoration spot.
- Children can replace Frosty with their own snowman (new).
- Ten house lots that each look different, and friendly empty lots (new).
- Each street has its own colors and mood (new).
- A little music box and floating notes show a porch tune, only while you stand on that porch (new).
- The house ladder: Cozy Cabin, Porch Lights, Big Porch and Yard, Star Roof, Two-Storey House, Snow Castle Trim (new).
- The front door shows pictures of the child's own house at each step, with its price or badge goal and a progress bar (new).
- The Lodge sign says "Rainwater Lodge", or "Room N Lodge" once a teacher enters a room number (new).
- The Lodge keeps its cozy look, with clearer signs and better light.

**The nine games**
- Skating gets real-looking blue ice.
- Fishing gets a cozy hut, dark water and different kinds of fish.
- Sled Hill gets a banked track, a working lift, cheering snowmen and three different-looking slopes.
- Delivery becomes a village road, so it no longer looks like the sled hill.
- Snowball Fight gets flags, rivals who peek out and splats that stay on walls.
- The snowman workshop moves closer, with the parts in front.
- The bakery gets a glowing oven, and the cookie is never covered.
- The Beat Studio becomes a real stage with big instruments and an animal audience.
- The cocoa stand keeps its layout, with clearer lettering and real customer faces.

**Screens and buttons**
- Every screen fits a Chromebook window and grows on a projector.
- Bigger text, bigger buttons and fewer words.
- Our own picture icons replace emoji, so they look the same on every computer.
- A proper loading picture, and a friendly message if something fails (new).
- A title screen with one big Play button.
- Sign-in, class code and picture-password screens in the same friendly style (new).
- Creating a character takes about five taps; the rest waits in the closet.
- Shop and closet show big pictures, one price and one button.
- The camera moves to whatever part of the kid you are changing.
- Item pictures show the child's own colors.
- An illustrated map with a picture of each place.
- A simpler town screen, with far fewer buttons.
- One simple progress trail in every game.
- Simpler sound controls with pictures.
- A soft snow swirl moves you between places.
- The full-screen whiteboard gets big, clear tools, with the question and answers always in view.
- Question pictures get larger numbers, proper stacked fractions and recognizable coins.
- Right answers get a livelier celebration.
- Refresher lessons show one idea per page with a big picture.
- The results screen shows what the child made or did.
- New items arrive with a small celebration, and coins fly to the counter.
- About 60 sticker pictures, plus skill badges, for the sticker album (new).
- Friendly designs for the Today card, the wrap-up and the Brain Boost invitation (new).
- Decorating keeps the whole house in view, with glowing spots.
- All small pop-ups and accessibility screens match the new style.

**New things to buy**
- About 13 new things to wear, for about 100 in total (new).
- Paths, fences, garden lights, a porch swing and roof ornaments (new).
- Five seasonal yard sets (new).
- Looks-only upgrades for the cocoa stand, bakery, snowman yard and music stage (new).
- New looks for sleds, the fishing hut and rink lights (new).
- Pet bandanas, beds, bowls and toys (new).

**Founder rewards**
- A founder hat that shoots a New Year's firework when clicked, ready the day accounts start (new).
- An exclusive Founding Snow Friend badge that can never be shared or bought (new).
- Fireworks have a gentle version for kids who are sensitive to flashes (new).

**Neighborhoods and playing together**
- Picture screens for visiting streets and moving house (new).
- Clean name tags, gold for teachers (new).
- Four kind mailbox stickers; the owner sees who left them (new).
- Lighter versions of faraway kids keep a busy street smooth; wheelchair users always appear seated.
- A friendly snowball arena for two to four kids, with a waiting area and a shared question timer (new).
- No winner or loser wording, and no one sees another child's wrong answers (new).
- Art for a silly snowflake-catching game while waiting for others (new).
- Art for Co-op Cocoa, Skate Together, the Neighborhood Tree, Class Blizzard, Jam Session and the snowball meadow (new).
- Gift wrapping and delivery, and sharing the founder hat with a friend nearby (new).
- Art for two possible new places, the Weather Station and the Snow Post Office (new).

**Final quality checks**
- A fresh reviewer scores every scene, screen and animation at the end, and the weakest get another round.
- Colors, touch and speed are tuned on your three Chromebooks.
- The old art is removed once the new set is in.

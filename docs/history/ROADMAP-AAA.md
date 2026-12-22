# Snow Day — AAA Visual, Audio, Lodge & Gameplay Roadmap

> **Purpose:** Finalized master plan for pushing Snow Day's visuals, audio, customization, neighborhood, economy, and mini-game depth as close to stylized AAA as a browser allows — while staying lean and smooth on student Chromebooks and slow school Wi-Fi.
> **Audience:** Future AI agents and human contributors working on Snow Day. Read `STATE.md` for current build contracts and this file for the target architecture and phase plan.

---

## 1. North Star & Chromebook Guardrails

### Visual Target: "Cozy Stylized AAA"
Aim for the craft of *Animal Crossing: New Horizons*, *Super Mario 3D World*, and *A Short Hike* — **not** photorealism. Stylized games look AAA because of:
1. **Rich silhouettes** (layered scalloped pine boughs, timber-framed roofs, sculpted hair locks — never bare cones or plain boxes).
2. **Warm-vs-cool lighting contrast** (golden sun & glowing cottage windows against crisp cobalt-blue snow shadows).
3. **Grounding & contact** (baked vertex ambient occlusion where objects meet snow, soft footprints, sculpted snowdrifts tucked around walls/fences).
4. **Lively secondary motion & juice** (bouncing pom-poms, trailing scarves, snow spray, pet hops, tactile audio feedback).

### Hard Constraints (School Environment)
- **Zero external art/audio downloads:** All 3D geometry, procedural canvas textures, and Web Audio synthesis remain local and tiny so the game loads fast on slow/restricted school Wi-Fi.
- **No build step / no ES modules:** Vanilla JS on `window.SD` with Three.js r128.
- **Chromebook Performance Budget:** 30+ fps on low-end Intel/ARM Chromebooks; draw calls `<150` in games, `<200` in the expanded village, and `<60` inside the walkable Lodge interior.
- **Multiplayer-Ready (30–35 Students per Class):** Keep `SD.Town.addRemote / updateRemote / removeRemote` and 3-tier LOD working, and keep player cosmetics, custom porch data, snow-angel spot, and Porch Jingle compact so 30–35 classmates can share a neighborhood smoothly in the future backend phase.

---

## 2. Smarter Graphics Scaling & Engine Upgrades (`js/core/engine.js`)

Separate **free art direction** from **expensive GPU effects** so even `low`-tier Chromebooks look charming:

1. **Free Art Direction on ALL Tiers (including Low):**
   - **Vertex-Baked Contact AO (`E.merge` helper):** Automatically darken vertex colors near `y = 0`, under roof eaves, under tree tiers, and at character neck/armpits (**0 draw calls, 0 fragment cost**).
   - **Per-Vertex Stylized Lighting:** Keep warm-key / cool-shadow wrap lighting on all tiers so Chromebooks never lose the cozy palette.
2. **`THREE.InstancedMesh` for Repeated Props:**
   - Instance forest trees, fence posts, street lamps, bushes, and snow-angel decals so expanding the village *reduces* draw calls.
3. **Dynamic Resolution Scaling (DRS) in `auto`:**
   - Smoothly step pixel ratio (`0.65` → `1.25`) to hold 30+ fps before ever stripping lighting/shaders.
   - Keep `low` / `auto` / `high` / `ultra` presets plus optional simple Teacher toggles (Shadows, Snow Density, Soft Glow).
4. **Snow, Lighting & Atmosphere:**
   - Replace repetitive striped snow-relief with a soft multi-octave wind-sculpted drift texture + view-dependent sparkle glints.
   - Add warm snow subsurface rim on backlit drifts and fix R6 ultra shadow-edge stair-stepping (tighter play-area shadow frustum + normal bias).
   - **Gentle Time-of-Day Cycle** (in `E.env()`): Smoothly drifts **Crisp Morning → Bright Midday → Golden Afternoon → Cozy Twilight** (~12–15 min loop; Teacher Settings can also pin a single mood). At twilight, cottage windows, Lodge windows, string lights, and wrought-iron street lamps glow warm gold against cool blue snow.
   - **Random Weather Events ("Snow Squalls"):** Every ~6–8 minutes in town, a ~45–60s heavy snowfall rolls in (denser angled snow particles, closer soft fog, whistling wind bed; gentle in Calm Mode).
     - Friendly prompt invites kids to duck inside the **Lodge** or **Home** for a fireplace warm-up animation and a generous **Cozy Warm-Up Bonus** (scaled by grade currency, once per squall).
     - Staying outside never blocks reaching a game: kids shiver cutely when idle, and **1–2 rare Golden Snowflakes** spawn in the village for brave explorers (high bonus reward).

---

## 3. World, Expanded Village & Custom Porches (`js/core/hub.js`, `js/core/town.js`)

### Handcrafted Scenery Overhaul
- **Trees:** Multi-tier scalloped evergreen boughs (3–4 silhouettes, snow-laden drooping tips, bark trunks) + snowy birch/winter deciduous trees. Replace flat triangle distant trees in Sled Hill.
- **Snowdrifts:** Sculpted, gently sloped snowbanks blended into terrain with vertex AO (no flat oval pancakes).
- **Architecture:** Stone foundations, timber framing, overhanging eaves with rafters, chimneys with curling smoke, recessed multi-pane glowing windows with snow sills & shutters, porch railings, wrought-iron lamps with warm additive light halos (fixing the stray pink glow patch in town).
- **Props & Life:** Benches, village fire pit with embers/sparks, wooden footbridge over a frozen creek, fluttering winter birds, richer snowmen.

### Bigger Looping Winter Village
- **Maple Lane & Neighborhood Lots:** Player's house (fix spawn orientation to face down the street, not the fence) plus neighbor cottages arranged cleanly so future multiplayer can assign houses/porches to classmates.
- **Village Square:** Central decorated evergreen, crackling fire pit, benches, frozen creek + footbridge, and gathering plaza.
- **The Timber Resort Lodge (Exterior):** Replaces the small Ride Shop stand. Grand alpine chalet with timber beams, stone chimney, glowing windows, ski racks, string lights, and welcoming doorway.
- **Activity Trails:** Clear portals to all 5 starter games + Ice Skating Rink + Snowmobile Rally trailhead + Cabin Bakery / Porch Jingle Studio.

### Customizable Home Porches & Yards (Multiplayer Showcase!)
- Kids can buy porch/yard decorations at the Lodge and apply them to their house:
  - **Door color**, **Wreath style**, **String-light color/pattern**, **Porch lantern**, **Welcome mat**, **Mailbox style**, **Yard snow-sculpture** (snow dog, penguin, mini-castle, glowing ice star), and their custom **Porch Jingle**!
- Stored in a tiny compact `player.porch` object so a future 30–35 student village can render classmates' custom porches cleanly (2–3 merged/instanced draw calls per lot) and gently crossfade each house's Porch Jingle when walking by.

---

## 4. Walkable Timber Resort Lodge Interior & Home Closet (`js/core/lodge.js`, `js/core/pets.js`, `js/core/ui.js`)

### Separately Loaded Walkable Lodge Interior
- Entering the Lodge door calls `E.clearWorld()` and loads a warm, ultra-lean (~30–40 draw calls) timber alpine interior with interactive stations:
  1. **Outfitter Rack** — Clothes, Hats, Backpacks, Scarves, Funny Face items
  2. **Pet Cozy Rug** — Preview 3D pets hopping/napping before adopting
  3. **Gear & Rides Wall** — Skates, Skis, Snowboard, Snowmobile + Snow Trails & Paint
  4. **Emote Mirror / Stage** — Preview unlockable emotes
  5. **Porch & Home Corner** — Wreaths, lights, mailboxes, yard sculptures
  6. **Crackling Stone Fireplace** — Warm-up hangout spot during Snow Squalls (and future multiplayer gathering space!)
- Walking up to a station opens the Boutique UI right on that tab (with a quick top tab bar too, plus **"Buy & Wear Now"**).
- **Home = Closet:** Walking into Home (or tapping the **1-tap HUD Closet button** for quick classroom swaps) lets kids change into anything they *already own* without walking back to the Lodge.

### Winter Pets (`js/core/pets.js`)
- Lightweight 2-draw-call procedural companions that hop/waddle/flutter beside the kid in town & Lodge and react to emotes:
  - **Baby Penguin**, **Arctic Fox**, **Snowy Owl**, **Husky Pup**, **Mini Snowman**, **Red Cardinal**, **Baby Yeti**.

---

## 5. Character, Hairstyles, Funny Faces & Emotes (`js/core/kid.js`)

- **Sculpted Hairstyles (Upgraded + New):** Multi-lock sculpted volume, layered bangs/fringes, clearer front/side/back silhouettes, hat-aware tucking. New styles: **Fluffy/Side-Swept Bangs**, **Twin Puffs**, **Wavy Shoulder-Length**, **Messy Curls**, **High-Top / Fade**, **Space Buns**, **Half-Up Half-Down**, **Braided Locs**, **Fauxhawk**.
- **Expressions & Funny Face Items:**
  - **New Mouths:** **Flat / Neutral (`:|`)**, Cat Smile (`:3`), Tongue-Out (`:P`), Buck-Tooth Grin, Whistle (`:o`).
  - **Funny Face Layer:** Silly Mustache, Fake Santa/Wizard Beard, Round Glasses, Cool Sunglasses, Star Glasses, Googly Glasses, Ski Goggles (forehead or eyes), Monocle, Nose Bandage, Rosy Clown Nose, Star/Heart/Snowflake Cheek Stickers.
- **Clothing & Gear:** Knit Sweater, Hoodie, Ski Suit, Varsity Jacket, Fuzzy Sherpa, Winter Cape; Bear/Cat/Bunny Ear Hats, Reindeer Antlers, Ushanka, Pilot Hat, Crown, Wizard Hat; Scarves with animated trailing tails; Backpacks (penguin, rocket, cocoa mug, classic).
- **Secondary Motion & Snow Angel:** Spring-damped bounce on ponytails, scarves, pom-poms, backpacks; **Snow Angel emote** leaves a persistent sculpted snow impression on the ground (**strictly 1 per player at a time** — doing it again replaces their previous one; multiplayer-ready via shared/instanced decal).

---

## 6. Grade-Scaled Currency & Coin Economy (`js/core/save.js`, `js/core/currency.js`)

Kids in lower grades benefit from small, approachable numbers for number sense, while upper elementary kids love big numbers and learn **dollars & cents**!
- **One Canonical Balance (`save.js`):** Store a single canonical internal value (backwards-compatible with existing `player.coins` saves) so switching grades never loses purchasing power.
- **Display & Scale via `SD.Currency` (default `Auto by grade`, overridable in Teacher Settings):**
  - **Grades 1–2 (`Small Coins`):** `1x` whole coins (games pay ~10–25 coins; Skates `30`, Skis `80`, Snowboard `160`, Snowmobile `400`; Snow Squall Warm-Up `+15`, Golden Snowflake `+20`).
  - **Grade 3 (`Big Coins`):** `10x` whole coins (games pay ~100–250 coins; Skates `300`, Skis `800`, Snowboard `1,600`, Snowmobile `4,000`; Snow Squall Warm-Up `+150`, Golden Snowflake `+200` — practices 3-digit/4-digit place value!).
  - **Grades 4–5 (`Dollars & Cents`):** Decimal money format (`$0.25` per base unit, with realistic prices like `$7.50` Skates, `$20.00` Skis, `$40.00` Snowboard, `$100.00` Snowmobile; games pay ~$2.50–$6.25 including cent bonuses; Snow Squall Warm-Up `+$3.75`, Golden Snowflake `+$5.00`). At the Lodge checkout, show *"You have `$12.50` − `$7.50` = `$5.00` left"* for natural decimal/money practice!

---

## 7. AAA Procedural Audio Overhaul (`js/core/audio.js`)

100% Web Audio synthesized (zero downloads):
- **Surface-Aware Footsteps:** Deep snow crunch, packed-road step, wooden porch/Lodge floor thump, pond-ice tap — with pitch/filter micro-variation.
- **Emote SFX:** Distinct audio per emote (snow angel powder whoosh + crystalline chime, clap burst, cheer chord + chirp, hop boing, dance groove, juggle pops, etc.).
- **Ride SFX:** Ice-skate blade shing/scrape, ski carve swish, snowboard edge whoosh, upgraded multi-harmonic snowmobile purr + rev + idle.
- **Pet SFX:** Cute procedural chirps, yips, hoots, purrs, and snow-patter when tapped or emoting.
- **Town & Lodge Ambience:** Gentle winter breeze, Storm Squall wind swell, warm fireplace crackle inside the Lodge, jingle-bell door chime, tactile UI wood/bell clicks, and distance-faded **Porch Jingles**.
- **Mini-Game Juice:** Pitch-escalating combo chimes, crisp snowball pack/throw/splat, sled wind rush + jump whoosh + landing crunch, fishing reel clicks + underwater plop + splash, cocoa pour/steam/marshmallow plop/register ding.
- **Classroom Safety:** Full ducking under Read-Aloud speech, respects Sound/Music toggles and Calm Mode.

---

## 8. Expanding Mini-Game Depth & Ride-Linked / Creative Unlocks

Keep standards-based Math & ELA questions at the heart of every loop while making gameplay deeply replayable:

### Existing 5 Games (Upgraded Loops + Visual Fixes)
- **Sled Hill (`sled.js`) — Ride-Linked Mountain Tiers:**
  - *Tier 1 (Starter — Sled):* Bunny Slope (steeper drop camera, runner spray, speed streaks, coin/star lines, small bumps).
  - *Tier 2 (Unlocked by **Skis**):* **Pine Run** (ride your skis! Slalom gates, ramps, faster pace, higher payout).
  - *Tier 3 (Unlocked by **Snowboard**):* **Avalanche Peak** (ride your snowboard! Big air jumps, spin tricks, bonus star rings; players can swap between Sled/Skis/Snowboard anytime once owned).
- **Hot Cocoa Stand (`cocoa.js`):** Toppings (whipped cream, candy cane, cinnamon), rush-hour combo streaks, VIP orders, upgradeable stand flair.
- **Ice Fishing (`fishing.js`):** Render fish *under* translucent ice with ripples/bubbles; fish rarities (Common, Golden Trout, Treasure Chest), light reel-tug timing, trophy log.
- **Snowball Fight (`snowball.js`):** Fix build framing; fort upgrades (ice bricks, snow cannon, snowman decoy), power-up snowballs (mega/triple), varied rival waves (respecting Calm Mode).
- **Snowman Workshop (`snowman.js`):** Fix camera/kid framing + cozy workshop clutter; themed snowman challenges (Royal, Cozy, Silly, Explorer) + celebratory rating/photo pose.

### New Unlockable Mini-Games (+ Teacher "Unlock All Modes" Toggle)
1. **Frozen Pond Ice Skating** *(Unlocked by buying **Ice Skates**)*: Glide across a sparkling rink hitting glowing figure-8 paths & answer gates, chaining spins and jumps for streak multipliers.
2. **Snowy Delivery / Snowmobile Rally** *(Unlocked by buying **Snowmobile**)*: Zoom through snowy trails clearing drifts and delivering cocoa/packages to cabins; answering questions refuels turbo boost and multiplies tips.
3. **Porch Jingle Beat Studio** *(Creative Music Game — modest coin unlock or unlocked via Lodge)*:
   - Answering standards-based questions earns **Studio Time** & unlocks **Winter Instrument Packs** (Celesta Bells, Cozy Marimba, Snow Synth, Sleigh Percussion, Warm Bass).
   - Kids compose a 4-bar looping **Porch Jingle** on a pentatonic/major step grid (so *every* creation sounds musical and cozy—plus rhythms reinforce fractions & patterns!).
   - Save it to your house so walking past your porch (and later, classmates walking past in multiplayer!) gently plays your personal beat!
4. **Cabin Cookie Bakery** *(Creative Cozy Game — modest coin unlock)*: Frost and decorate winter cookies matching fraction/measurement/reading orders.

---

## 9. Phased Execution Plan (Max 4 Agents per Wave)

Run **at most 4 parallel agents per wave**, strict file ownership, with visual + performance verification (1920x1080 & 1366x768, `low`/`high`/`ultra`, draw calls/tris, 0 console errors) between every wave.

| Wave | Focus | Agents (≤4) & Ownership | Model Tier |
|---|---|---|---|
| **Wave 1** | Core Visuals, Character, Village & Audio Foundation | 1. **Engine/Shaders/Atmosphere** (`engine.js`: vertex AO helper, soft snow relief, DRS, time-of-day moods, Snow Squall hooks, ultra shadow fix)<br>2. **Character, Hair & Funny Faces** (`kid.js`: sculpted hair + new styles, flat mouth, funny face items, secondary motion, snow angel mesh)<br>3. **World, Bigger Village & Lodge Exterior** (`hub.js`, `town.js`: scalloped trees, instancing, expanded village, Timber Lodge exterior, porch anchor hooks, Snow Squall + Golden Snowflakes, spawn/glow fixes)<br>4. **Audio Overhaul** (`audio.js`: surface footsteps, emote/ride/pet SFX, wind/fireplace ambience, Porch Jingle player, game foley) | Pro for #1, #2, #3; Flash/Medium for #4 |
| **Wave 2** | Walkable Lodge Interior, Pets, Porch Shop & Grade Currency | 1. **Walkable Lodge Interior** (`lodge.js` new, `main.js`, `index.html`)<br>2. **Winter Pets** (`pets.js` new)<br>3. **Grade Currency, Save & Boutique/Closet UI** (`currency.js` new, `save.js`, `ui.js`, `style.css`)<br>4. **Porch Decorations, Snow Angel & Ride Trails** (`town.js`, `rides.js`) | Pro for #1, #2, #3; Flash/Medium for #4 |
| **Wave 3** | Existing 5 Mini-Games Upgrade (Visuals + Deeper Loops) | 1. **Sled / Ski / Snowboard Mountain Tiers** (`sled.js`)<br>2. **Ice Fishing Under-Ice & Rarities** (`fishing.js`)<br>3. **Snowball Fight Fort & Power-Ups** (`snowball.js`)<br>4. **Cocoa Stand & Snowman Workshop** (`cocoa.js`, `snowman.js`) | Pro for all 4 |
| **Wave 4** | New Unlockable Games & Chromebook QA | 1. **Frozen Pond Ice Skating** (`skating.js` new)<br>2. **Porch Jingle Beat Studio** (`studio.js` new)<br>3. **Snowmobile Delivery Rally** (`delivery.js` new; Cabin Bakery in Wave 4b if desired)<br>4. **Village Portals, Teacher Unlock-All Toggle & Chromebook QA** | Pro for #1, #2, #3; Flash/Medium for #4 |

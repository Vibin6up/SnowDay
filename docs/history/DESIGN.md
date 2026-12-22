# Snow Day: Design Document

A winter-themed set of browser mini-games for 3rd and 4th graders. Kids design a character, step outside their house, and pick a snow game. Each game weaves in academic questions. It is a sibling to *Trick-or-Treat Trail* and shares its foundation: the sticker-style UI, the player picker, teacher settings, read-aloud, and localStorage saves.

This document is the source of truth for anyone (human or AI agent) building on the starter code in this folder. Read sections 1 to 6 before touching any file.

---

## 1. Goals and constraints

**Audience.** Grades 3 and 4. Many players read below grade level, so every question can be read aloud and every button uses short, plain words.

**Where it runs.**
- School Chromebooks (low-end Intel Celeron / MediaTek, 4 GB RAM, integrated GPU).
- A touch smartboard at 1920×1080, used by one child at a time while the class watches.
- Chrome. Also check Edge and Safari when convenient.

**Hard rules.**
1. **Touch first.** Everything works with taps and drags. Keyboard is a bonus. No hover-only features, no right-click, and no pinch.
2. **Targets are big.** Buttons are at least 56 px tall (70 px for main actions), with at least 12 px between them.
3. **No build step.** Plain `<script>` files, no bundler, no npm at runtime, no ES modules. It must work when the folder is uploaded to any static host. It should also work opened from disk for quick tests, though fonts and read-aloud may vary there.
4. **No downloaded art or audio.** All 3D art is three.js primitives. All 2D art is canvas drawing or CSS. All sound is Web Audio synthesis. The only external requests are three.js (with the local fallback in `lib/`) and Google Fonts (with fallbacks).
5. **three.js r128 only.** Do not upgrade it; Trick-or-Treat Trail uses the same version. Some newer APIs don't exist in r128: `Texture.userData`, `CapsuleGeometry`, `RoundedBoxGeometry` and `OrbitControls` are all unavailable.
6. **Saves stay on the device.** localStorage only. No accounts, no network calls, and no student data leaves the browser.

## 2. Performance budget (Chromebooks)

Aim for 30+ fps on a low-end Chromebook at 1366×768 with the "Automatic" graphics setting.

| Item | Budget |
|---|---|
| Draw calls per frame (`renderer.info.render.calls`) | under 150 in games, under 200 in the hub |
| Triangles on screen | under 60,000 |
| Lit material | `MeshLambertMaterial` only (via `E.mat`). No Phong, Standard or Physical |
| Shadows | none. Use `E.blobShadow(r)` under things |
| Post-processing | none |
| Lights | the engine's two (hemisphere + sun). Games add none |
| Textures | canvas textures only, 512 px max, no mipmaps for UI-like ones |
| Particles | use `THREE.Points` (one draw call), not many small meshes |
| Extra characters (`SD.Kid.Kid`) on screen | 6 max (each is about 30 draw calls) |
| Per-frame allocations | none in hot loops: reuse vectors, no `new THREE.Vector3()` inside `update` |

Practices that keep it fast:
- Share geometry with `E.geo("key", () => new THREE.SphereGeometry(...))`. Share materials with `E.mat(color)` / `E.basic(color)`. Both are cached and never disposed.
- Use low segment counts: spheres about 12×10, cylinders 8 to 14 sides.
- Reuse objects with pooling. Snowballs, fish and gates should come from a small pool that gets hidden and reshown, not created and destroyed.
- The engine lowers the pixel ratio automatically if frames are slow. Teachers can force "Fastest" in settings.

## 3. Look and feel

- **Palette.** Snow `#f7fbff`, ice `#dff1ff` / `#bfe0f7`, sky `#8ecdf5`, ink `#1d2b4f` for all outlines and text, mitten red `#d93a48` for main actions, pine green `#2f8a57` for go/correct, sun yellow `#ffcf4a` for coins and highlights, and cocoa `#7a4a2e`. The tokens live in `css/style.css`. Use them and don't add new ones casually.
- **Type.** Sniglet (800) for headings, buttons and signs. Andika for reading text, questions and numbers, because its letterforms are built for early readers.
- **UI shapes.** The "sticker" look from Trick-or-Treat Trail: white cards, 4 px ink borders, rounded corners, and a solid ink drop shadow. Buttons press down on tap.
- **3D style.** Soft, rounded, low-poly toy shapes. Matte colors, white snow, pines with snow caps, distant pale mountains in the fog, and gentle falling snow.
- **Words.** Short sentences in sentence case, talking to the kid: "Pick a game." "Roll a big snowball!" Never scold. Wrong answers get "Not quite." and then the right answer with a one-line explanation.
- **Motion.** Motion answers what the kid does: hops, cheers, splats. Nothing flashes, and nothing loops faster than about 1 Hz in the background.

## 4. Core loop

```
Title (pick or make a player)
   └─► Make a kid: Name → Me → Face → Hair → Clothes
         └─► Yard (hub): kid stands outside the house; five signs + big buttons
               ├─► Change clothes (closet: same panel, starts on Clothes)
               └─► Mini-game → questions woven in → Results (+coins) → back to the Yard
```

Coins carry over between games. A **shop** will come later: kids spend coins on hats, scarves, mittens, earmuffs, new jackets and boots, and sleds. The data model and the character's attachment points (`kid.anchors`) are ready for it.

## 5. Code layout and ownership

```
index.html            all screens (HTML only), script order
css/style.css         all styles + design tokens
lib/three.min.js      three.js r128 fallback (do not edit)
js/core/util.js       SD.U: tiny helpers
js/core/audio.js      SD.A: synthesized sfx + read-aloud
js/core/engine.js     SD.E: renderer, scene, camera, loop, snow, materials, pointer
js/core/kid.js        SD.Kid: the character (look options, face drawing, 3D body, animations)
js/core/questions.js  SD.Q: skill registry, question card, question breaks
js/core/save.js       SD.save: players, settings, coins, stats
js/core/ui.js         SD.UI: title, creator/closet, HUD, banner, results, teacher settings
js/core/hub.js        SD.Scenery (shared props) + SD.Hub (the yard)
js/core/games.js      SD.Games: registry, game ctx, start/finish
js/games/*.js         one file per mini-game
js/main.js            app flow between screens
```

**Ownership rules for parallel agents:**
- A game agent edits **only its own `js/games/<id>.js`**. It may add scenery helpers inside its own file.
- Anything in `js/core/`, `index.html` or `css/style.css` is **core**. One agent, the integrator, owns core. Other agents request core changes with a short note: what's needed, why, and the proposed API. They don't edit core directly.
- If two games need the same new prop (for example, a snowball pool), the integrator moves it into `SD.Scenery` or a new core file.
- New skills go in `js/core/questions.js` for now. Once the skill list grows, they can move to `js/skills/*.js` files, each calling `SD.Q.addSkill`.

## 6. Contracts

### 6.1 Game contract

```js
SD.Games.register({
  id: "snowball", name: "Snowball Fight", icon: "❄️", color: 0xbfe0f7,
  status: "stub" | "ready",          // "ready" removes the pale "coming soon" look on the dock button
  blurb: "Build a fort, then win the snowball fight!",
  enter(ctx) { /* build world, place kid, start play; may be async */ },
  update(dt, ctx) { /* optional, every frame */ },
  exit(ctx) { /* optional, cleanup for anything NOT inside ctx.world */ }
});
```

The `ctx` object each game receives:

| Member | Use |
|---|---|
| `ctx.kid` | the player's `Kid`: `place(x,z,face)`, `walkTo(x,z)` (Promise), `faceTo(a)`, `react("cheer"\|"hop"\|"oops"\|"wave"\|"throw"\|"sad")`, `hands[1]` / `hands[-1]` to hold things |
| `ctx.add(obj)` | add to the game world. Everything added is freed when the game ends |
| `ctx.camera(pos, look, snap)` | glide the camera to a new spot |
| `ctx.every(fn)` | `fn(dt, t)` every frame while the game runs |
| `ctx.wait(s)` | game-time delay. Never resolves after the game ends, so `await` chains stop safely |
| `ctx.onPointer(fn)` | taps and drags: `e.type` is `down`/`move`/`up`; `e.ground(y)` gives the point on the ground plane; `e.hit(objects)` gives the first mesh hit |
| `ctx.chips([...])` | HUD counters, e.g. `{id:"time", icon:"⏱️", value:"1:30", warn:true}` |
| `ctx.banner(text, ms)` | big message at the top (`ms=0` keeps it up) |
| `ctx.actions([...])` | big buttons along the bottom |
| `ctx.ask({count, retry})` | question break on the card. Game time pauses. Resolves `{correct, total, results}` |
| `ctx.Q.next()` / `ctx.Q.record(q, firstTry)` | one question for in-world answers (gates, fish, mugs) |
| `ctx.coins(n)` | award coins now (with sound and HUD pop) |
| `ctx.finish({title, lines, coins, score})` | end the game, show results, go back to the yard |
| `ctx.settings` | teacher settings (e.g. `fightRound`) |
| `ctx.Scenery`, `ctx.E`, `ctx.U`, `ctx.A`, `ctx.THREE` | shared helpers |

Rules for games:
- The game must reach `ctx.finish` on its own, within about **2 to 6 minutes**.
- Questions should feel like part of the game, not a wall in front of it.
- The home button can end a game at any moment. Don't rely on `exit()` for saving. Award coins as they're earned or in `finish`.
- Use game time (`ctx.wait`, `dt`), not `setTimeout`, so pausing during questions works.
- Other kids in a game: `new SD.Kid.Kid(SD.Kid.randomLook(), { parent: ctx.E.world })`, and call their `update(dt)` from `ctx.every`.

### 6.2 Skill contract

```js
SD.Q.addSkill({
  id: "mult", name: "Multiplication facts", group: "Multiplying and dividing",
  make() {
    return {
      title: "What is 6 × 7?",            // shown on the card / in-world banner
      speak: "What is 6 times 7?",        // read aloud (write numbers and symbols as words)
      body: '<div class="big">6 × 7 = <span class="qbox" data-fill>?</span></div>', // optional
      answers: [{ text: "42", value: 42, correct: true }, { text: "48", value: 48 }, { text: "13", value: 13 }],
      explain: "6 groups of 7 make 42. 6 × 7 = 42."  // one or two sentences
    };
  }
});
```

- 2 to 4 answers, exactly one correct. Answer `text` should be short (about 8 characters max), because games put answers on gates, fish and mugs.
- Wrong answers should be **likely mistakes** (forgot to regroup, off by one group, added instead of multiplied), not random numbers. `SD.Q.opts(answer, [candidates])` builds the list.
- Include `value` (a number) when the answer is numeric. The Cocoa Stand's "build the order" input needs it.
- Questions with a picture (clocks, place-value disks, fractions) can draw it in `body` as inline SVG.
- The teacher turns skills on and off in settings. `SD.Q.next()` deals from a shuffled bag so the skills take turns.
- The current four skills are **placeholders**. the owner will supply the real skill list.

### 6.3 Save data (`localStorage["snowDay.v1"]`)

```js
{ players: [{ id, name, v:1,
    look: { type, skin, hair, hairStyle, eyeStyle, eyes, brows, mouth, nose, shirt, jacket, pants, boots },
    coins, owned: [itemId], equip: { slot: itemId },
    stats: { plays: {gameId: n}, best: {gameId: score}, skills: {skillId: [firstTryRight, total]} },
    created }],
  settings: { skills:{id:false}, qCount, fightRound, readAloud, sound, speechRate, quality } }
```

Only `save.js` changes this shape. Any change must keep `normPlayer()` able to read older saves.

## 7. The character

- Chibi proportions, about 2.6 units tall, feet at y=0, facing +z.
- **Face** is drawn on a 256×192 canvas and wrapped onto the front of the head. To add a face option, add it to `LOOK` in `kid.js` and add its drawing code in `drawFace` / `drawEye` / `drawMouth`. The creator's picture buttons pick it up automatically.
- **Options today:** boy/girl (changes eyelashes only; every style is open to everyone), 8 skins, 9 hair styles, 10 hair colors, 5 eye styles, 6 eye colors, 5 eyebrows, 4 noses, 6 smiles, 12 shirts, 12 jackets, 10 snow pants, 10 boots.
- **Expressions:** `kid.setExpr("open"|"o"|"frown"|null)` and the `react()` actions, which set expressions on their own.
- **Shop attachment points** (later): `kid.anchors.head`, `.neck`, `.back`, `.hand`. Shop slots planned: hat, scarf, mittens (recolor `M.mitten`), earmuffs, jacket style, boot style, sled.

## 8. Question patterns

Each game uses questions in its own way. Results always count only the **first try** in stats.

| Pattern | Games | How it works |
|---|---|---|
| Time bank | Snowball Fight | A question break earns more play time |
| Unlocks | Snowman Workshop | Right answers unlock more decoration picks |
| Gates | Sled Hill | Answers are gates on the hill; steer through the right one |
| Catch the answer | Ice Fishing | Fish carry answers; catch the right fish |
| Orders | Hot Cocoa Stand | Each customer's order is a question; serve the right mug |

Wrong answers never end a game or take away coins. They cost a little time or a bonus, then show the right answer.

## 9. The mini-games

Each spec lists **controls**, **flow**, **questions**, **rewards**, **art**, and **done when** (acceptance checks). Numbers are starting points to tune in playtesting.

### Game 1: Snowball Fight (`snowball.js`)
**Flow:**
1. **Build the fort (about 30 s):** a row of 7 wall spots sits in front of the player. Tap a spot to pack a block. Each spot holds up to 3 blocks, and the player has 14 blocks in all. Then tap "Ready!".
2. **Round 1:** length set by the teacher (1, 1½ or 2 minutes; default 2).
3. **Question break:** 5 questions (teacher setting 3 to 5), one try each.
4. **Bonus round:** 20 s + 20 s per correct answer, so 20 s to 2 minutes. `bonusSeconds()` is already in the file.
5. **Results.**

*Open question for the owner: confirm this order (fight, then questions, then bonus) rather than questions right after building.*

**Controls:** Tap the field to throw toward that spot, in an arc with a 0.5 s cooldown. Hold "Duck" (a big button, or the S / down-arrow key) to hide behind the wall. While ducking, the kid packs snowballs: +1 every 0.6 s, holding up to 6. Drag left or right (or press A/D) to slide along the fort.

**Opponents:** 3 kids behind their fort. They pop up, throw with some inaccuracy, and duck. A hit opponent "splats," cheers or groans, and hides for 2 s. Their difficulty rises a little during the bonus round.

**Hits:** Snowballs that hit the wall chip away blocks. A hit on the player gives a splat overlay and an "oops," but no penalty other than the splat itself.

**Rewards:** 1 coin per 2 hits, plus 1 coin per correct answer.

**Art:** snow-block forts, snowball pool (`Points` puff on splat), a screen-edge splat overlay as a CSS radial gradient.

**Done when:** the full flow runs end to end; bonus time matches the formula; ducking blocks hits when the wall in front has 2 or more blocks; 30 fps with 3 opponents and 12 snowballs in the air.

### Game 2: Snowman Workshop (`snowman.js`)
**Flow:**
1. **Roll:** drag a snowball around the field. It grows with distance rolled, up to a maximum, and leaves a darker track.
2. **Stack:** drag it onto the stand. Balls stack in the order placed, and a ball bigger than the one under it gets a gentle "too big!" hint. 2 to 5 balls.
3. Tap **"Ready to decorate"**.
4. **Question break:** 2 free picks + 1 per correct answer.
5. **Decorate:** pick from a tray: coal eyes, carrot nose, button styles, a mouth, stick arms, a hat (top hat, beanie, crown), a scarf (colors), earmuffs. Each pick snaps onto the right ball.
6. **Photo moment:** the camera circles, the kid cheers, and results show.

**Rewards:** 1 coin per decoration placed (up to 6), plus 1 coin per correct answer.

**Art:** `snowman()` in the file builds an example snowman; reuse its parts.

**Done when:** rolling feels smooth on touch; stacking works for 2 to 5 balls; picks match 2 + correct answers; the whole game takes 3 to 5 minutes.

### Game 3: Sled Hill (`sled.js`)
**Flow:** A downhill run of about 90 s. The sled moves forward on its own. A **gate round** happens every ~15 s (5 per run). Each gate round starts with the question in the banner and read aloud. About 4 s later, three answer gates appear across the hill.

**Controls:** Drag left and right anywhere, or use the arrow keys or A/D.

**Gates:** The right gate gives a speed boost, sparkles, +2 coins and `Q.record(q, true)`. A wrong gate gives a puff of snow, a short slowdown, the right answer shown, and `Q.record(q, false)`. Missing all the gates counts as wrong.

**Also on the slope:** trees to dodge (a bump-and-wobble, never a crash-out) and snowflakes to collect (+1 coin per 5).

**Art:** the hill height is `h(z)` in the file. Reuse gates and trees from a pool as the run scrolls.

**Done when:** 5 gate rounds per run; the question is readable for at least 4 s before the gates arrive; no wrong-gate crash ends the run; 30 fps.

### Game 4: Ice Fishing (`fishing.js`)
**Flow:**
1. A question shows.
2. 3 or 4 fish swim under the ice, each carrying an answer.
3. Tap "Drop line." The hook sinks below the hole.
4. Tap a fish to lure it. It swims to the hook, and the player taps "Reel in" when it bites (a forgiving timing window).

**Right fish:** it goes in the bucket with +2 coins. **Wrong fish:** it flops back in, the right one glows, and play moves to the next question.

**Session:** 6 fish. A golden fish now and then gives a bonus.

**Art:** the pond, hole and fish are already placed in the file. Put the answer tag on the fish's back so it stays readable through the ice.

**Done when:** every answer tag is readable at the default camera; a session takes 3 to 5 minutes; catching works with touch only.

### Game 5: Hot Cocoa Stand (`cocoa.js`)
**Flow:** A shift of 8 customers. Each walks up with an order bubble, and the order is a question.

**Answer modes:**
- **Pick the mug:** answers are written on mugs on the counter; tap the right one. Works for every skill.
- **Build it:** for numeric answers up to 20 when the teacher allows it. Tap marshmallows into the cup to make the answer, then tap "Serve."

**Right:** the customer is happy and tips +2 coins. **Wrong:** the customer says "Hmm, I ordered ___," the right mug glows, and they leave with a smile (no tip).

**Art:** the stand, mugs and a customer are already in the file. Customers are `SD.Kid` instances with random looks, queued 2 at a time.

**Known issue in the stub:** at the current camera the player's kid is hidden behind the counter. Move the camera or the kid when building the real game.

**Done when:** 8 customers per shift; both answer modes work; tips add up correctly; a shift takes 3 to 5 minutes.

## 10. Teacher settings (press and hold the "Teacher" button on the title screen)

Settings today: skills on and off, questions per break (3 to 5), snowball first-round length, sound effects, read-aloud, graphics quality, a players table with per-skill first-try accuracy, delete player, and backup/restore.

Planned settings: per-skill difficulty levels (once the real skill list arrives), turning individual games off, and a "calm mode" with no opponents throwing at you.

## 11. Accessibility and classroom notes

- Every question is read aloud when the card opens, and the speaker button repeats it.
- Answers stay on screen until tapped; there are no timed questions inside question breaks.
- Color is never the only signal. Right and wrong answers also change border style and play a sound.
- Respect `prefers-reduced-motion` for UI motion.
- Sound has a mute button on the HUD, and the teacher can turn effects off.
- Names use an on-screen keyboard (no OS keyboard on the smartboard).

## 12. Testing

- **Run locally:** from this folder, run `python3 -m http.server 8000` and open `http://localhost:8000`.
- **Screenshot checks (Playwright):** load the page, create a player (or seed `localStorage["snowDay.v1"]`), call `SD.App.startGame("<id>")`, and screenshot at **1920×1080** (smartboard) and **1366×768** (Chromebook). Turn off caching when comparing before-and-after shots.
- **Console:** no errors through title → create → yard → each game → results → yard.
- **Performance:** in DevTools, check `SD.E.fps` and `SD.E.renderer.info.render.calls` during the busiest moment of each game.
- **Saves:** reload mid-way; the player, coins and stats persist.

## 13. Build order

1. **Integrator:** lock the core API above. Add the real skill list when the owner sends it.
2. **In parallel**, one agent per game: Snowman Workshop and Hot Cocoa Stand first (simplest), then Ice Fishing, Sled Hill, and Snowball Fight (most complex).
3. **Integrator:** playtest each game at both screen sizes, then flip `status` to `"ready"`.
4. **Later:** the shop (items, a closet tab for owned items, prices), more face and hair options, sounds polish.

## 14. Open questions for the owner

1. Snowball Fight order: fight, then questions, then bonus (as written), or questions right after building the fort?
2. The skill list, with any difficulty levels per skill.
3. Should coins be plain coins, or should they count real money (like Trick-or-Treat Trail) to practice money skills in the shop?
4. Any game to swap out? Other ideas that fit the same engine: Snow Angel Art, Igloo Builder, Snowflake Catch.

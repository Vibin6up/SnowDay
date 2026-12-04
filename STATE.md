# Snow Day: build state (read this first, every agent)

Updated: 2026-12-04, orchestrator session.

## Scope for this build (Michael's decisions, 12-04)
- Target is **DESIGN v2** (grades 1-5, Indiana standards, ELA + Math, read-aloud) minus the backend:
  **no Google Sign-In, no sync, no api/, no teacher.html dashboard this round.** Keep the in-game teacher settings.
- **Graphics:** custom lightweight shaders are allowed (soft toon/wrap shading, rim light, vertex AO, gradient sky,
  sparkle snow) **if a low-end Chromebook holds 30 fps** and the "Fastest"/low quality tier falls back to plain Lambert.
  Draw-call budget from DESIGN.md section 2 still applies (games <150, hub <200).
- **Priority if budget runs short:** games + visuals first, then the skill bank, then everything else.
- Everything else from DESIGN.md v1 sections 1-3 still holds: touch first, big targets, no build step, no ES modules,
  no downloaded art/audio, three.js r128 only, saves in localStorage.

## File ownership (never edit a file you don't own; request changes in your final report)
| Card | Owner files |
|---|---|
| C1 core-curriculum | js/core/save.js, questions.js, audio.js, ui.js, games.js, js/main.js, index.html, css/curriculum.css (new) |
| C2 math skills | js/core/visuals.js (new, SD.Vis), js/skills/math.js (new) |
| C3 ELA skills | js/skills/ela.js (new) |
| C4 graphics | js/core/engine.js, js/core/hub.js, js/core/kid.js, js/core/util.js, css/style.css |
| G-<id> game | js/games/<id>.js only (scenery helpers go inside the game file) |

## Contracts everyone codes against (v2, sections 6.1-6.3)
- Game ctx additions (C1 provides; games must feature-detect so they work before C1 lands):
  `ctx.grade` (1-5, default 3), `ctx.player`, `ctx.banner(text, ms, speakText)` (speaks + HUD repeat button),
  `ctx.Q.next({inWorld:true})` (short answers that fit gates/fish/mugs), `ctx.Q.record(q, firstTry, responseMs)`,
  `ctx.settings.calmMode`, `ctx.settings.readChoices`.
- Skills: `SD.Q.addSkill({id, name, subject:"math"|"ela", grades:[..], standard:"IN 3.CA", group, inWorld, make(grade)})`;
  `make` returns `{title, speak, speakChoices?, body?, answers:[{text, value?, correct?}], explain}`.
  Skill ids prefixed `m` (math) / `e` (ELA), e.g. `m3_mult`, `e2_contractions`. Exactly one correct answer.
  inWorld answers <= 8 chars. Grades 1-2: 3 choices (2 for true/false); grades 3-5: 3-4.
- SD.Vis (C2): small inline-SVG builders returning strings: `clock(h,m)`, `tenFrame(n)`, `tenFrames(a,b)`,
  `numberLine(min,max,mark)`, `fractionBar(n,d)`, `fractionCircle(n,d)`, `coins([...])`, `base10(h,t,o)`,
  `array(r,c)`, `shape(name)`, `angle(deg)`, `prism(l,w,h)`, `rectArea(w,h)`. C2 documents the final list at the
  top of visuals.js.
- Engine APIs that must stay stable (C4): `E.mat`, `E.basic`, `E.geo`, `E.mesh`, `E.canvasTex`, `E.blobShadow`,
  `E.dispose`, `E.world`, `E.clearWorld`, `E.snowAt`, `E.setCamera`, `E.onUpdate/offUpdate`, `E.wait`,
  `E.toScreen`, `E.pointerHandler`, `SD.Scenery.*` (ground, snowbank, tree, post, mountains, sign, ...),
  `SD.Kid.Kid` + methods listed in DESIGN 6.1.

- C4 additions (landed f980ff6, use them): `E.mat(color,{rim,fill,sparkle})` (pass `{rim:0}` for big flat ground),
  `E.soft(mat)`, `E.merge(parts)` + `E.vmat()` (merge many shapes into one vertex-colored mesh), `E.animate(obj, fn)`,
  `E.fx`, `E.quality`, `E.reduceMotion`. Scenery: `S.forest([[x,z,s]])`, `S.drifts([[x,z,w,h,d]])`,
  `S.shadows([[x,z,rx,rz]])` (one draw call each for many), `S.signpost(emoji,title,color)`, `S.fence(len)`, `S.rock(s)`,
  `S.bush(s)`, `S.lamp()`, `S.sled()`, `S.snowman()`, `S.ice(r)`, `S.path(w,len)`, `S.smoke(size,rise)`, `S.birds(n)`.
  `S.tree` is 2 draw calls; prefer `S.forest` for many trees. The Kid is now 8 draw calls.

## Testing (cheap, fast; no gate on untouched code)
- Static server: `python tools/serve.py 8123` (threaded, big backlog) from this folder (the orchestrator usually has one running on 8123;
  check `curl -s localhost:8123 >/dev/null` first; if you start your own, use another port and stop it when done).
- Browser driver: `node tools/shot.mjs steps.json` (headless Edge over DevTools; see header of tools/shot.mjs).
  Use `"seed"` to preload a player. Put your screenshots in `shots/review/<card>/` (gitignored). Screenshot at
  1920x1080 and 1366x768. Headless uses software WebGL, so fps there is not real: check
  `SD.E.renderer.info.render.calls` and triangle counts (`SD.E.renderer.info.render.triangles`) instead.
- Every card: zero console errors through its flow. Look at your own screenshots (Read the png) and fix what looks off.
- Keep command output short (pipe through `head -150`). Never list big folders.
- Do not commit; the orchestrator commits. Do not run git commands that change state.

## Status
- [x] C1 core-curriculum (Opus) landed d5c2785; API in js/core/questions.js + games.js headers
- [ ] C2 math skills (Opus)
- [ ] C3 ELA skills (Opus)
- [x] C4 graphics engine/hub/kid/UI (Fable) landed f980ff6
- [ ] G-sled, G-cocoa, G-fishing, G-snowman, G-snowball (Opus)
- [ ] Visual critic loop (Fable reviewer)

## Ownership right now (12-04 ~16:20)
CH: kid.js, ui.js, style.css, curriculum.css | W2: engine.js, hub.js | AU: audio.js | F-snowball: snowball.js |
F-snowman: snowman.js | TOWN: town.js (new), town.css (new), main.js, index.html.
- Michael 12-04: walkable neighborhood replaces the game dock (single player, keep a Map/fast-travel button).
  Multiplayer neighborhood (class code, see each other, no chat, buyable kid-friendly emotes) is a LATER phase after
  the teacher portal/backend; build TOWN multiplayer-ready (addRemote/updateRemote, LOD) with no networking now.

## Change requests between cards
(append here: card, file, what, why)
- (orchestrator queue for a later core-integration card) E.toScreen(v, out) optional out arg (cocoa); results card
  `earned` field shown but not re-added (cocoa pays tips live); teacher toggle for cocoa Build-it mode; built-in
  kid "hold"/"drink" pose (cocoa); `.gs-btn/.gs-pill/.ans-say` restyle to var(--paper)+var(--hi) (C4); title camera
  ~1 unit higher (C4).
- (queue, from sled) confirm "Leave this game?" dialog should pause game time (E.paused) (C1); fog API for games
  (sled sets scene.fog near/far itself and restores) (C4); kid.pose/seat hook instead of replacing kid.update (C4).
- (queue, from C2) questions.js fill(): put answer.html (stacked fraction) in the "?" box when present; curriculum.css
  `.q-answers:not(.has-say) .ans.pic{padding:6px}` to center picture answers.
- (queue, orchestrator) m1_coins "What is this coin called?": coin picture shows "10¢" which hints the answer; draw name-questions without the value label (size/color/rim only, or show value only for "how much" questions).
- (Michael 12-04, ~15:15) NEXT CARD after F-3D + F-UI land: "Character & cosmetics" (Fable): more natural body shape
  (shoulders/waist/hips/limbs, less blocky chibi), boy vs girl visually clearer (all styles still open to everyone),
  polished cosmetic options + creator/closet panel. Aim: as close to AAA as a browser allows.
- TESTING NOTE (F-3D, 12-04): headless Edge runs ~8 fps, so quality "auto" drops to the plain-Lambert low tier after
  ~2 s. To judge the real look seed `"settings":{"quality":"high"}`; ALSO check "low" (real Chromebooks may drop too).
- New APIs (F-3D): kid.poseHook = fn(kid, dt) (end of Kid.update; prefer over replacing kid.update);
  E.toScreen(v, out?) -> {x,y,behind}; E.setFog(color,near,far) / E.resetFog(); E.mat/E.soft opts {skin, snow}.
- New APIs (F-UI): ctx.finish({..., earned?, stars?, right?, total?, camera?}); SD.App.kid; canvas digits font
  "800 40px SDDigits, Sniglet, sans-serif"; banner hear button lives on #banner (use ms=0 for repeatable prompts).
- New APIs (W2): E.mat/E.vmat/E.soft opt `detail:true` (snow relief for ground/drifts); E.sunGlow; S.tree(s, variant 0-2);
  S.forest entries [x,z,scale,variant?]; S.SHADOW_DIR; S.mountains() ignores fog. Lone trees: use S.forest (consistent shadows).
- New APIs (CH): new SD.Kid.Kid(look, {lod:1}) (~half triangles, same API); kid.emote(name), SD.Kid.EMOTES =
  wave, cheer, clap, dance, thumbsup, hop, snowangel; LOOK adds jacketStyle, mittens, hat, scarf, hairStyle "bob".
- (queue for game polish) sled: skip own scarf when kid.look.scarf !== "none"; cocoa HAIR_OK add "bob" + customers
  {lod:1}; snowball foes + town remotes {lod:1}; main.js closeup() superseded by ui.js frameKid; DESIGN.md s7 refresh.
- (queue) sled results card shows "+0 coins" (coins paid live): pass ctx.finish({earned}) or check the core fallback.

## Round R3 fixes running (12-04 ~17:15)
FX-LOOK (Fable): engine.js, hub.js (shared env preset; writes "FX-LOOK adoption" section here) | FX-TOWN (Fable): town.js,
town.css | FX-CHAR (Fable): kid.js, ui.js, style.css, curriculum.css, questions.js | FX-GAMES (Opus): js/games/*.js.
Findings: REVIEW-R3.md. After these: commit each, one short re-check, final report to Michael + scorecard.

## FX-LOOK adoption (W2/FX-LOOK, 12-04: one look for title, town and all games; engine.js + hub.js only)
- **What is shared now:** `E.clearWorld()` applies `E.env("day")`: sky gradient, sun, fog (sky-blue 0xd2e5f9, near 50, far 190),
  both lights, snow shade tint, fake-shadow tint. Every scene starts with it and never has to restore anything.
- **API:** `E.env()` -> current values `{name, skyTop, skyMid, skyLow, sunDir, fog, fogNear, fogFar, hemiSky, hemiGround, hemi,
  sunColor, sun, sunPos, snowShade, shadow, glow}`; `E.env("day"|"dusk", overrides?)` applies a preset; `E.env({fogFar: 300})`
  changes the current one. `E.setFog` / `E.resetFog` still work (resetFog = the current env's fog). New: `S.mountains(opts?)`
  (rounded, layered, snow caps; opts `{arc, full, scale, foothills:false, haze}`), `S.ground(r, hole | {hole, flat, detail})`,
  `S.snowMat()` (THE ground snow material) + `S.snowColors(geo, up?)` (vertex colors for your own ground geometry),
  `E.snowScroll.value` (Vector2: slides snow relief + sparkle for scrolling ground), `E.snowShade`, `E.shadowTint`.
- **Rules for every scene:** no own fog color (use `E.env().fog` when pre-tinting far meshes); no own mountains (use
  `S.mountains`); snow ground = `S.ground` or `S.snowMat()`; never a bare `MeshLambertMaterial` for snow (wrap it:
  `E.soft(mat, {snow: true, rim: 0})`), or it renders grey next to everything else.
- **sled.js** (line numbers as of 12-04 ~18:00):
  1. L189 hill material -> `E.soft(new THREE.MeshLambertMaterial({ color: 0xffffff, map: hillTex }), { snow: true, rim: 0, detail: true, sparkle: true })`
  2. L678, beside `hillTex.offset.y = hillOff;` add `E.snowScroll.value.y -= dz;` (relief travels with the tracks; flip the sign if it slides the other way)
  3. L192-194 -> `const FOG_C = E.env({ fogNear: 60, fogFar: 300 }).fog;` and delete the save (L193), the set (L194) and the restore (L851).
  4. L214-221 (the cone "far mountain range" block): delete; add `{ const mt = ctx.Scenery.mountains({ scale: 2.6, foothills: false }); mt.position.y = -40; ctx.add(mt); }`. Keep the two `ridge(...)` layers (already rounded; they now tint toward the shared fog).
  5. L374 trail material: wrap in `E.soft(..., { rim: 0 })` (white vertex colors get the snow tone by themselves). Optional: tree clusters use pine 0x3f9c70 -> 0x1c5540 and snow 0xeef4fc like `S.forest`.
- **cocoa.js:** delete L74 (the `CircleGeometry(80, 40)` ground) and the cone-mountain loop L77-81; where the merged world mesh is added, also `ctx.add(S.ground(80)); ctx.add(S.mountains());`. Path discs (y 0.012) stay.
- **fishing.js, snowman.js, snowball.js:** nothing to change (they already use `S.ground` / `S.mountains` / `S.shadows`; `S.ground(80, POND)` still works). Remove any fog or light tweak if one gets added.
- **town.js:** L463 `E.setFog(null, 28, FOG_FAR)` -> `E.env({ fogNear: 45, fogFar: FOG_FAR })` (near 28 is what whites the town out; keep FOG_FAR >= 150 or drop the override); `E.resetFog()` calls can go. L241 `S.mountains()` -> `S.mountains({ full: true })` if the camera can face away from -z.

## ORCHESTRATOR HANDOFF (12-04 ~17:37, before compaction)
- Landed + committed: C1-C4, 5 games, R1/R2a/R3 fix rounds, CH character, W2 world, AU audio, TOWN, Q1, FX-LOOK,
  FX-GAMES, FX-CHAR, engine auto-quality fix (hidden-tab downgrade bug; verified recovery in real browser, 73-75 fps
  on RTX 3090 high tier, 44-75 draw calls).
- Still running: FX-TOWN (Fable; town.js, town.css). On landing: node --check, commit, view 1-2 shots in shots/review/fxtown/.
- Then: (1) real-browser smoke in the in-app browser pane (show pane first; seed localStorage; SD_TOWN_TEST noIntro;
  SD.App.startGame each id; check console errors); (2) update PORTFOLIO-SCORECARD.md (agents table: add Q1 155K,
  R3 265K, FX-LOOK 181K, FX-GAMES 228K, FX-CHAR 256K, FX-TOWN ?, CH 89K*, TOWN 62K*, F-snowman 35K*) + PORTFOLIO-INDEX
  row; (3) "while you were away" report to Michael: what landed, R3 grade ~70% -> fixes since, open items (fonts from
  Google CDN self-host decision; multiplayer/backend phase; DESIGN.md s7 refresh; real Chromebook fps test; teacher
  should review ELA passages/answer keys).
- Usage: 89% weekly at 17:37 (resets 20:00 UTC = ~15:00 local?); Fable 41%.

## Orchestrator update (12-04 ~17:52 UTC)
- FX-TOWN landed (commit 3a90cec). All four R3 fix cards are in.
- Real-browser smoke test (in-app browser, RTX 3090, auto -> high): title -> town -> walk to fishing via Map -> Play -> each of the 5 games -> back to town. 0 console errors or warnings, 75 fps, draw calls town 73 / fishing 50 / sled 40 / snowball 37 / cocoa 36 / snowman 35.
- index.html: removed the 3 static emote buttons (town.js builds the wheel from SD.Kid.EMOTES).
- Open request from FX-TOWN for kid.js: a lighter far Kid (~800 tris, 4-5 calls) so the town can show 8-10 full remotes again (cap is 6 now; 16-remote view is 55-60k tris). Only matters for the multiplayer phase.
- Town chunks cull at 52 units while fog reaches 150: possible pop-in far down the street. Small, not yet seen in shots.
- Scorecard updated (27 cards, ~5.0M subagent tokens, ~10% of the weekly limit).

## RIDES feature (Michael 12-04 ~17:55 UTC): buyable "vehicles" that make the kid faster in town
Michael: "ice skates, skis, snowboard, snowmobile (expensive, a lot of effort, double speed). Each upgraded vehicle a little faster for getting around town."
Two cards run in parallel against this contract. Neither edits the other's files.

**Catalog (owned by RIDE-ART in `js/core/rides.js`; prices and speeds live ONLY here)**
| id | name | price (coins) | town speed | buy rule |
|---|---|---|---|---|
| boots | Boots | 0 (everyone owns) | 1.0x | default |
| skates | Ice Skates | 30 | 1.15x | - |
| skis | Skis | 80 | 1.3x | must own skates |
| snowboard | Snowboard | 160 | 1.5x | must own skis |
| snowmobile | Snowmobile | 400 | 2.0x | must own snowboard |
Games pay ~10-20 coins each, so the snowmobile is ~670 coins of ladder (~40-50 games): the "lot of effort".

**API (RIDE-ART builds; RIDE-SHOP codes against it and guards with `if (SD.Rides)` / `if (kid.setRide)` until it lands)**
- `SD.Rides.LIST` = `[{ id, name, icon (emoji), price, speed, needs (id|null), blurb }]` in ladder order. `SD.Rides.get(id)`, `SD.Rides.speed(id)` (1 for unknown/null).
- `kid.setRide(id)`: "boots"/null/undefined = on foot. Attaches the ride model under the kid and swaps the walk/idle pose for the ride's own (skates: glide stride; skis: pole push; snowboard: side stance, sway, carve lean; snowmobile: seated, hands on bars, body lean in turns, idle bob). Driven by `kid.walk` and the kid's real step speed, must look right from 0 up to 2x town speed (~8.6 u/s). `kid.ride` = current id. Emotes still play (dismount look is fine, or upper-body only).
- `SD.Rides.thumb(id, size)` -> data URL of a small 3D render of the ride (for shop cards), cached.
- Budgets: a ride adds at most 2 draw calls and ~1.5k triangles (snowmobile), skates/skis/board <= 400. Merged vertex-coloured meshes via E.merge/E.vmat, soft shading like the kid. No downloaded assets.

**Shop, saving, town (RIDE-SHOP)**
- Save (`save.js`): owned rides as `"ride:<id>"` in `player.owned`; equipped in `player.equip.ride`. `S.buy(itemId, price)` -> true/false (enough coins; deducts; persists; does not count as earned coins in daily stats). `S.ownsRide(id)` (boots always true).
- Closet (`ui.js`, `css/style.css`): a "Rides" tab in the closet (not the new-player creator). One card per ride: thumbnail, name, speed as arrows/"2x faster", price chip, Buy / Wear / Wearing states, locked cards say "Get Skis first". Buy asks once ("Buy Skis for 80 coins?" Yes / Not yet). The closet kid preview shows the ride while the Rides tab is open (or while one is equipped). Read-aloud names like the other tabs.
- Town (`town.js`): enter() applies `player.equip.ride` with kid.setRide and multiplies the walk speed (base 4.3) and the drag-steer clamp by `SD.Rides.speed`; exit() calls kid.setRide(null). A **Ride Shop** in town (small stand with skis/board in a rack, near home on the street) with a map pin; tapping it walks there and opens the closet on the Rides tab. Camera follow keeps up at 2x.
- Games never show the ride (town exit clears it). Results/coins unchanged.
- Audio (`audio.js`): `sfx.buy` (cha-ching sparkle) and a soft snowmobile hum that follows speed while moving (quiet, ducked under speech; off when sound is off).
- `main.js`: `openCloset(startTab)` passes the tab through.

**Ownership while these run:** RIDE-ART owns `js/core/rides.js` (new) and `js/core/kid.js`. RIDE-SHOP owns `js/core/save.js`, `js/core/ui.js`, `js/core/town.js`, `js/core/audio.js`, `js/main.js`, `css/style.css`, `css/town.css`, `index.html` (adds `<script src="js/core/rides.js">` right after kid.js).

## Polish push (12-04 ~18:20 UTC, Michael: "10% left, make it count")
- RIDE-ART landed (43b74c2). RIDE-SHOP still running (owns save/ui/town/audio/main/css/index.html).
- POLISH-SLED (Fable, owns js/games/sled.js), POLISH-COCOA (Fable, js/games/cocoa.js), POLISH-SNOWBALL (Fable, js/games/snowball.js): lift each from B-/B to A. One file each.
- Next: when RIDE-SHOP lands -> commit, real-browser test of buying + speed; then critic R4 over everything; then one fix round on the top findings.
- 12-04 ~18:00 UTC: RIDE-SHOP landed (0a82124). Real-browser test: walked to Ride Shop -> closet opened on Rides; bought skates -> skis -> snowboard -> snowmobile with the real buttons (coins 700 -> 30, ladder unlocks in order); snowmobile trip 3.3 s vs boots 6.5 s (1.97x); 75 fps, 56 calls, 0 errors. Hum + sfx.buy not yet listened to (needs Michael's ears).
- Known for the fix round: snowmobile hidden behind the kid from the follow camera (raise/side the camera a bit while riding, or scale the sled); snowboard thumb in the Rides list renders as a navy bar (rides.js thumb angle at small size).
- R4 critic (Fable, review only -> REVIEW-R4.md) running on everything except sled/cocoa/snowball.
- 12-04 ~18:20 UTC: POLISH-SLED (b27527c), POLISH-SNOWBALL (96c3856), POLISH-COCOA (72d7039) landed. R4 critic: ~80% (REVIEW-R4.md). Real-browser check: full cocoa shift in build mode (mixed build + pick orders) reaches "Shift over!" with 0 errors. FIX4-RIDES (rides.js, kid.js), FIX4-TOWN (town.js, town.css, ui.js, style.css), FIX4-GAMES (snowman.js, fishing.js, games.js) running.
- Michael wants to try it from work: after FIX4 lands, publish the game files (no tools/, shots/, docs) as a private claude-artifacts page (owner-only).
- 12-04 ~18:35 UTC: PLAYTEST CHEAT in js/main.js (Michael asked): type "snowtest" outside a text box -> +100 coins, toast, not counted in daily earned coins. **Set TEST_CHEATS = false before classroom use.**
- 12-04 ~18:52 UTC: FIX4-GAMES (f562511), FIX4-RIDES (2392e81), FIX4-TOWN (cf067ed) landed. Final real-browser smoke: town sweep on snowmobile max 81 calls / 46k tris, 75 fps; all 5 games start/quit (31-50 calls, 27-36k tris); ride + 8.6 speed restored after games; 0 errors.
- PLAYTEST LINK (private, owner-only claude-artifacts page, published from files at cf067ed): https://claude.ai/artifact/VmkbvfVN9WPDuYmxFNyYX8 (slug e8ff7aa9-3fe5-4c1c-8fa3-d0f8011d74bf, version 1796410315-8fab). Not yet opened inside the viewer (the in-app browser is not signed in to claude.ai). Republish with publish_files slug + base_version after changes.
- Lessons: give each card its own scratchpad subfolder (FIX4 agents overwrote each other's gen.mjs). Town triangles sit near 58-60k in some settled views at 1366 (FIX4-TOWN sweep); real-browser sweep read 46k.
- Open for a later card: leg knee/ankle taper (#15 kid part); lighter far Kid (~1k tris back for the town, more remotes); Emote button still only toggles; kid.js "hold cheer" option so games.js can drop armsUp.
- 12-04 ~19:00 UTC: running R5 critic (review only -> REVIEW-R5.md: sled/cocoa/snowball + town riding), KID-BODY (Fable, owns kid.js: leg taper, {lod:2} far kid, cheer hold), ULTRA (Fable, owns engine.js, hub.js, optQuality line in ui.js: new "ultra" tier only strong PCs reach via auto; low/auto-weak/high unchanged). Michael agreed: Chromebooks keep today's look.
- 12-04 ~19:30 UTC: landed KID-BODY (b017ecd), WIRE (8e05a34), ULTRA (d28df60), PONY (4469fdc), FIX5-SLED (8df3530), FIX5-COCOA (1215a47), FIX5-SNOWBALL (550cd10), closet snowmobile angle (07b77d1). Real browser on RTX 3090: auto climbs to ultra in 4.9 s; 75 fps in town + all games on ultra; full cocoa shift (build + pick) to results on ultra, 0 errors. Playtest artifact republished (version 1796412431-f8d6).
- Kid API now: {lod:2} far kid (2 calls, ~800-970 tris); kid.react("cheer",{hold:true}); kid.pose("armsUp"|null). Engine: E.ultra, E.ultraCapable(), E.gpu, E.shadowCaster(obj,on), E.ultraHide(mat), E.bloom(v), E.shadowCol.
- Town remotes: FULL_MAX 3 (lod1), KID_MAX 10 (lod2), rest low figures; 16 remotes = 59-62k tris (over 60k in some views); strict option 2/8 = ~58k. Decide in the multiplayer phase.
- Running at ~19:28: ULTRA-TIDY (Opus; sled.js + engine.js, ultra-only tweaks), R6 critic (review only -> REVIEW-R6.md).
- 12-04 ~19:32 UTC: ULTRA-TIDY landed (bfcc461): sled blob shadow ultraHide, bloom 0.72 / threshold 0.92, ultra shadowCol 0.46. Real browser: ultra + sled 75 fps, 0 errors. Playtest artifact version 1796412632-0176. R6 critic still running (review only).
- 12-04 ~19:35 UTC: R6 (REVIEW-R6.md) ~86% on high. Fixed R6 #1 myself (ff1f1a6: ultra bloom scaled down over bright pixels; title sky/clouds stay blue). Artifact version 1796412855-b288.
- DONE after R6: sled play camera keeps the drop (3838162; speed streaks + runner spray from R6 #2 not done), ponytail shows from the front (8b3e1ba).
- OPEN for the next session (from R6): snowman scene empty middle + kid's back to camera; snowball build framing; stair-step ultra shadow edge on the fishing rim; pink glow patch in town + spawn facing the fence; fish lying on the ice; cocoa pick-above-12 not added. Plus: TEST_CHEATS off before classroom use; remote budget 3/10 vs 2/8; real Chromebook fps test; listen to snowmobile hum + sfx.buy.

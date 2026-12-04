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

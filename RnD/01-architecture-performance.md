# Engine, architecture, performance, loading, Chromebook/browser: audit and improvement plan

Audit agent 01 (IDs `PERF-`, `ARCH-`). Look-only. Measured 2026-12-22 on `dist/snowday` (the live build, git HEAD
99478a9) in headless Chrome at 1366x768, plus one Firefox 154 pass on the dev copy.

**How to read the numbers.** Headless Chrome draws WebGL in software (SwiftShader), so fps and anything that waits
on the graphics process (shader compiles, pixel readbacks) is slower here than on a real GPU. Counts (draw calls,
triangles, programs, textures, bytes, requests) are exact. "JS ms per frame" is main-thread time inside the frame
callback (game update + three.js `render()` including WebGL command encoding, not GPU execution). CPU throttle 4x
and 6x are DevTools `Emulation.setCPUThrottlingRate` on an AMD Threadripper 1950X; a Celeron N4020 / MediaTek
Chromebook is roughly 2x to 4x slower per core than this machine (from published benchmarks, **unverified on a real
device**), so read **4x as "slow Chromebook"** and 6x as worst case. Scripts and raw output are in
`/tmp/claude-1000/s/487352783984/scratchpad/01/`; screenshots in `shots/review/audit-01/`.

## Summary

1. The engine layer is sound (cached materials, chunk-merged town, GPU snow, no leaks of heap/DOM/listeners); it is not the cause of slowness.
2. Town is CPU-bound: 57 to 212 draw calls (179 at spawn), 51 programs; frame JS 19 to 27 ms at 4x throttle, 36 ms with 10 remote avatars.
3. The "Fastest" tier cuts nothing that costs CPU: 177 calls / 223.5k triangles vs 179 / 223.5k on auto.
4. Shader compiles block every scene change: 18 links on first town entry, 19 on first lodge, 5 to 8 on every game start, all synchronous.
5. First town entry runs about 1.65 s of JS at 1x (5 to 7 s on a Chromebook); 675 ms is one loop (`buildGrid`) that can be 5 ms.
6. Loading: 59 requests, 3.6 MB on the wire, 39 blocking scripts, nothing minified, GLBs sent uncompressed, no offline cache.
7. Verdict: keep three.js; upgrade it, give it one shared material, bake static art at build time, make avatars one draw each.
8. Replace the fps-only quality governor with a tiered, CPU/GPU-aware one that remembers each device.
9. No build step, tests, CI or error reporting; 4.8k-line files with cyclic imports. Move to ES modules + Vite in stages.
10. Biggest wins: fewer town draws and programs, async precompile, service worker + code splitting, a low tier that really is low.

## Graphics engine verdict

**Keep what we have: three.js, upgraded to the current release, with the custom layer in `js/core/engine.js`
rebuilt around one shared material. Do not switch engines.**

Why (evidence):
1. The measured bottleneck is content structure, not the library. In town, three.js spends 14 to 17 ms per frame at
   4x on about 180 draws (about 0.08 ms per draw at 4x, plus a 3 ms base). Every WebGL engine pays a similar
   per-draw CPU price; Babylon and PlayCanvas win only by batching and instancing, which three.js also has
   (`InstancedMesh` today, `BatchedMesh` and `compileAsync` after the upgrade). Cutting the town to 90 draws gives
   the same gain in any engine, and costs days instead of months.
2. All 54,000 lines of art are three.js code (`E.merge` vertex-colour baking, `onBeforeCompile` shader patches, the
   4,383-line procedural kid). Another engine means rewriting all of it; the look would be re-derived from scratch
   with no visual gain from the engine itself.
3. Three.js has the smallest runtime of the 3D candidates (604 KB raw / 140 KB brotli today; a tree-shaken module
   build of a current release is in the same range) and no editor lock-in, which fits "generated in code" and a
   Blender/GLB pipeline (D22) equally.
4. What the current r128 (April 2021) lacks is exactly what an upgrade brings: async shader compile
   (`KHR_parallel_shader_compile`), `BatchedMesh`, meshopt/KTX2 loaders as modules, ES-module tree shaking,
   maintained WebGL2 path, an optional WebGPU renderer later.

| Candidate | Chromebook fit | Cost of moving | What is lost | Verdict |
|---|---|---|---|---|
| three.js r128 as is | Works; no async compile, no BatchedMesh, global script | none | nothing | Not enough: keep only for the quick-win stage |
| **three.js current, WebGL2, ES modules** | Best: small, WebGL2 everywhere Chromebooks run, async compile, batching | L (about 1 to 2 weeks of agent work, mostly the material rewrite, see ARCH-13) | The `onBeforeCompile` Lambert patch (replaced by one owned shader: a gain) | **Chosen** |
| three.js WebGPURenderer (+ WebGL2 fallback) | WebGPU on low-end and managed Chromebooks is patchy (**unverified** per model); node materials (TSL) rewrite; larger bundle | L+ | Simplicity; two render paths to test | Not now. Keep shaders in one place so it stays possible |
| Babylon.js | Good engine, heavier runtime, strong tooling | XL: rewrite all procedural art and shaders | Months; current look | No |
| PlayCanvas | Fast, mobile-minded, but editor/asset-pipeline centred | XL: rewrite; code-generated art does not fit the editor flow | Months; no-build simplicity | No |
| Phaser (2.5D sprites) | Lightest on GPU | XL: every avatar/wearable combination becomes pre-rendered art; 3D town, rides, camera gone | The 3D world, free camera, per-kid 3D customisation | No |
| Unity / Godot web export | 10 to 30 MB wasm, high memory, slow start on 4 GB devices | XL | Load time, memory headroom | No |

Upgrades worth making to what we keep (detail in the findings): one shared "world" material driven by uniforms and
vertex attributes instead of 20+ `#define` variants (PERF-01, PERF-02); async precompile behind the fade (PERF-01);
bake static town/games geometry offline to meshopt GLB (PERF-06); one-draw skinned avatar (PERF-08); a real
adaptive quality system (PERF-04); modules + Vite + service worker (ARCH-01, PERF-10).

## How it works today

**Boot** (`index.html`): 4 CSS files, then 39 classic `<script>` tags in dependency order at the end of `<body>`
(three.min.js, GLTFLoader, g2p, tts, 23 core files, 9 games, town, lodge, main). Every file is an IIFE that hangs
objects on `window.SD` (`SD.E` engine, `SD.Kid`, `SD.Town`, `SD.Lodge`, `SD.Hub`, `SD.UI`, `SD.Q`, `SD.A`,
`SD.save`, `SD.Games` ...). `js/main.js` ends with `E.start(); goTitle(false)`. The dev copy loads three.js from
cdnjs with a local fallback and the ONNX voice runtime; `tools/make_web.py` copies files, patches
`TEST_CHEATS = false`, points three.js at `lib/`, optionally drops the neural voice, writes `.htaccess`, zips.

**Engine** (`js/core/engine.js`, 1,338 lines): one `WebGLRenderer({antialias:true, powerPreference:"high-performance"})`,
one scene, one camera. `E.world` is a group emptied by `E.clearWorld()` between scenes. Materials come from
`E.mat(color, opts)` (cached forever by colour + JSON of options): a `MeshLambertMaterial` patched through
`onBeforeCompile` (`E.soft`, engine.js:680-753) with wrap light, rim, fill, snow tone, sparkle, sway, skin, micro
textures; each option combination is its own shader program (`customProgramCacheKey`, engine.js:743). `E.merge`
(807) bakes many parts into one vertex-coloured geometry; `E.instanced` (871); `E.dispose` (909) frees non-shared
geometry/material/`map`. Snow and wisps are GPU-animated `Points`. Quality tiers `Q` (engine.js:21): auto
`{pr 1.15, snow 650, fx}`, low `{pr 0.8, snow 220, no fx}`, high `{pr 1.5, shadows}`, ultra (shadows 2048, MSAA
bloom chain, discrete GPUs only). Main loop `frame()` (1275): fps governor, waits, updaters, weather, camera,
`renderer.render`.

**Town** (`js/core/town.js`, 4,813 lines): `buildStatic()` runs once per page load and is kept (`STATIC`); props are
binned per material per 32 m chunk by a `Baker` (town.js:247) and merged; chunks are distance-culled every 0.25 s
(`CULL_FAR = 115`, town.js:3659) with a few hi/lo LOD pairs. A 236 x 166 walk grid + A* (town.js:165-243).
`Town.enter()` rebuilds only the dynamic group (`dyn`: porch, pet, keeper NPC, pins, Santa ...). Multiplayer stubs:
`Town.addRemote/updateRemote/removeRemote` with 3 LOD tiers (3 full kids, up to 10 simplified kids, rest low
figures; town.js:1653, 4650-4724) and no networking.

**Games** (`js/core/games.js`): `SD.Games.register({id, enter(ctx), update?(dt, ctx), exit?(ctx)})`.
`Games.start` clears the world and passes a `ctx` (add, wait, every, onPointer, camera, banner, actions, chips, ask,
coins, finish). `Games.finish` cleans up, records stats, shows results, calls back to `main.js` which re-enters the
town.

**Save** (`js/core/save.js`): one `localStorage` key `snowDay.v1` = `{players[], settings}`, rewritten whole on every
answer and coin change. `normPlayer`/`normSettings` repair shapes on load (player `v:2`, settings `v:3`).
`pendingSync` (last 200 sessions) and `googleSub/email/classId` fields already exist, unused.

**Sizes.** 51,398 lines in js/css/html. `dist/snowday`: 269 files, 10.36 MB (206 voice mp3 = 3.70 MB; 39 js =
3.54 MB; 6 glb = 2.34 MB; 6 webp = 0.44 MB; css 0.14 MB; 5 woff2 = 0.13 MB).

### Measured: boot (live build, cold cache, local server)

| | 1x | 4x | 6x |
|---|---|---|---|
| DOMContentLoaded = title usable (ms) | 8,923 | 10,165 | 11,667 |
| Long tasks (count / total ms / longest ms) | 4 / 6,593 / 4,423 | 6 / 8,988 / 5,126 | 8 / 10,542 / 6,036 |
| Title after boot | 41 calls, 104,783 triangles, 32 programs, 23 textures, 44 geometries | same | same |

- The throttle slope gives **about 0.55 s of boot JS at 1x (about 2.2 s at 4x)**; the rest is software shader
  compiling (CPU profile: 7.0 s inside three.js `WebGLProgram`, 1.37 s in `readRenderTargetPixels` for the player
  card portrait). Firefox reached DOMContentLoaded in 1,524 ms on the same machine, which confirms the Chrome
  figure is a SwiftShader artefact. **Real-GPU boot time is unverified**; expect JS 1.5 to 2.5 s + compile of 32
  programs + download.
- Boot JS self time by file (1x): kid.js 516 ms (341 ms in `portrait`), audio.js 166 ms (reverb impulse + graph),
  engine.js 123 ms, hub.js 113 ms, GLTFLoader 38 ms.

| Requests before the title is usable | Count | Decoded bytes | On the wire (live host) |
|---|---|---|---|
| JS | 39 | 3,540,370 | brotli by host: JS+CSS+HTML together **972,655** (measured against the live site) |
| CSS | 4 | 140,657 | (in the line above) |
| HTML | 1 | 22,609 | (in the line above) |
| GLB models | 6 | 2,340,028 | **2,340,028 (not compressed)**; gzip -9 would be 599,155 |
| WebP textures | 4 of 6 | 169,616 | 169,616 |
| Fonts (woff2) | 4 of 5 | 93,340 | 93,340 |
| Voice manifest json | 1 | 46,694 | 6,710 |
| mp3 (title welcome) | 1 | 16,704 | 16,704 |
| **Total** | **59 (+1 html)** | **6.37 MB** | **about 3.60 MB** |

Live host facts (measured with `curl`): HTTP/2 + HTTP/3, brotli on text (`town.js` 295,125 -> 81,515), `no-cache` on
html/js/css/json, 30-day cache on mp3/glb/webp/woff2, GLB sent raw. Brotli -11 could not be measured locally (no
tool installed); the host's own brotli is about 5% under gzip -9.

Bundling estimates: the 37 game JS files are 2,835,053 bytes; comments + indentation are 16% (2,377,900 after
stripping); gzip -9 as one bundle 799,855, stripped 692,427. A real minifier (name mangling) should reach about
500 to 550 KB gzip (**estimate, unverified**).

Full (neural voice) build adds: `ort.min.js` 541 KB as a blocking script, `ort-wasm-simd.wasm` 10.6 MB, the voice
model 61 MB, espeak data 1.3 MB.

### Measured: render cost per screen (auto tier, pixel ratio 1.0, 1366x768)

| Screen | Draw calls | Triangles | Programs live | Visible drawables (in view) | Transparent in view | Draws under 200 tris | Notes |
|---|---|---|---|---|---|---|---|
| Title | 41 | 100,135 | 32 | 41 | 13 | 19 | one 68,687-tri backdrop mesh |
| Create (new player) | 38 | 103,447 | 32 | 38 | 12 | 16 | |
| Closet | 38 | 105,308 | 47 | 38 | 12 | 16 | |
| Town, spawn | **179** | **223,533** | 49 | 183 | **82** | **92** | 75 materials in view |
| Town, home, 4 directions | 72 to 170 | 93,613 to 230,327 | 49-50 | 78 to 173 | 39 to 75 | | |
| Town, at each game door (9) + lodge door | 57 to 127 | 73,800 to 172,265 | 50-51 | 63 to 132 | 34 to 64 | | lightest: sled 57 / 76,879 |
| Town, centre and square (4 views) | 109 to 158 | 158,301 to 193,834 | 51 | 115 to 161 | 45 to 69 | 78 | |
| Town, far corners looking in (4 views) | **188 to 212** | 206,145 to 220,390 | 51 | 191 to 213 | 78 to 104 | | over the old 200 budget |
| Town, spawn, **Fastest (low)** | **177** | **223,531** | 59 | 180 | 79 | | pr 0.8, plain shaders; nothing else changes |
| Town, spawn, Sharpest (high) | 224 | 223,533 | 83 | 182 | 81 | | + shadow pass (158 casters) |
| Town, spawn, 10 remote avatars near | **230** | 249,900 | 49 | 234 | 102 | | 3 full kids, 7 simplified |
| Lodge | 62 | 86,821 | 66 | 70 | 24 | 42 | 3 point lights + 2 directional |
| Snowball (build phase) | 37 | 91,410 | 55 | 41 | 21 | 24 | |
| Snowball (fight, 3 opponents in) | 67 | 128,884 | 54 | 68 | 17 | | each kid = about 12 draws, 11k tris |
| Snowman | 41 | 141,785 | 53 | 41 | 14 | 17 | one 109,940-tri mesh |
| Sled (start / running) | 39 / 79 | 213,059 / 216,159 | 59-61 | 40 / 79 | 14 / 33 | 14 | |
| Fishing | 47 | 65,996 | 53 | 47 | 17 | 26 | |
| Cocoa (start / 12 s) | 34 / 45 | 133,026 / 144,254 | 52 | 45 | 14 | 17 | |
| Skating | 69 | 119,235 | 58 | 69 | 29 | 39 | same 68,687-tri backdrop |
| Studio | 31 | 58,402 | 57 | 31 | 9 | 16 | |
| Delivery (start / 12 s) | 34 / 43 | 124,081 / 124,064 | 61-63 | 35 / 43 | 10 / 14 | 11 | |
| Bakery | 28 | 60,436 | 56 | 28 | 11 | 11 | |

Town scene graph: 548 objects, 461 drawables, 359 flagged visible, 103 materials, 3 `InstancedMesh` (275
instances), geometry attribute data 20.5 MB (10.7 to 22.5 MB as chunks cull), reachable textures about 32 MB with
mipmaps (**estimate** from image sizes: 1024x1024, 512x1024, one 768x480 sign per game).

### Measured: main-thread JS per frame (ms; pixel ratio forced to 0.25 so the software GPU is not the limit)

| Scene | 1x frame (update + render) | 4x frame (update + render) | 6x frame | Max CPU-bound fps at 4x |
|---|---|---|---|---|
| Town idle at spawn (3 runs) | 4.9 to 8.1 (1.1 + 3.8 to 6.9) | **19.0 to 26.6** (4.5 to 5.1 + 14.4 to 22.1) | 31.9 to 38.1 | 38 to 52 |
| Town walking | (one 2.5 s shader-compile frame at 1x) | 19.4 to 25.3 | | 40 to 51 |
| Town + 10 remotes moving | 9.7 (5.0 + 4.7) | **36.2** (12.9 + 23.3) | | **27** |
| Snowball build / fight | 2.5 / 2.1 | 8.8 / **18.3** (6.9 + 11.4) | 15.1 | 55+ |
| Snowman | 1.8 | 6.8 | 10.1 | 60 |
| Sled | 2.3 | 8.6 | 13.5 | 60 |
| Fishing | 1.4 | 6.7 | 11.5 | 60 |
| Cocoa | 4.2 | (one 885 ms frame; others about 12) | 18.8 | 53+ |
| Skating | 1.5 | 8.1 | 10.0 | 60 |
| Studio | 1.1 | 4.7 | 8.9 | 60 |
| Delivery | 3.5 | 8.9 | 26.9 | 60 |
| Bakery | 1.9 | 7.4 | 9.5 | 60 |

Caveats: 10 to 55 frames per sample (software GL caps the frame rate), so these are +/- 20%. Games were measured
in their opening seconds without input (snowball also mid-fight). Heap growth while idle was 30 to 260 KB/s
(no GC pressure).

### Measured: scene changes

CPU profile at 1x (busy ms split):

| Transition | Game JS | three.js JS | Native GL (mostly shader compile and readback) | Programs linked |
|---|---|---|---|---|
| **First town entry** | **1,150** (`buildGrid` 675, `E.merge` 138) | 500 | 7,939 (`getShaderInfoLog` 4,902; `getProgramInfoLog` 1,222; `readPixels` 565) | **18** |
| Enter sled, first time | 161 | 168 | 1,322 | 8 |
| Enter sled, second time | | | | **5 (again)** |
| Enter snowball / cocoa / studio | | | | 7 / 2 / 5 |
| Back to town (2nd, 3rd time) | 32 to 36 | 37 to 52 | 1,330 to 1,488 | 2 to 4 each time |
| Enter lodge, first time | 187 | 125 | 2,443 | **19** |
| Enter lodge, second time | | | | 1 |
| Open closet, first time | 169 | 78 | 3,378 (`readPixels` 2,130 for 14 thumbnails) | |

Longest single main-thread block at 4x throttle (software GL inflates these): first town entry **7.4 s** (14.4 s
total); entering a game 0.7 to 1.7 s; back to town 0.3 to 2.1 s; lodge 1.0 to 1.9 s.

### Measured: long session (9 games x 4 plays, 7 lodge trips, 7 closet trips; `gc()` before each reading)

| After | Geometries | Textures | Programs | JS heap MB | DOM nodes | Event listeners |
|---|---|---|---|---|---|---|
| Title | 44 | 23 | 32 | 17.8 | 395 | |
| First town | 192 | 39 | 49 | 47.4 | 752 | 112 |
| Every game once | 364 | 48 | 61 | 57.3 | 784 | 131 |
| +3 plays of each game | 364 to 380 | 48 to 62 | 61 | 55.8 to 58.5 (one 69.1 spike, freed) | 784 to 789 | 130 to 131 |
| +4 lodge trips | 384 | 78 -> 82 -> 86 -> 90 | 79 | 59.4 | 803 | 137 |
| +4 closet trips | 382 | 89 (flat) | 79 | 60.4 (flat) | 927 (flat after first) | 214 (flat after first) |

Heap, DOM and listeners are stable. One real leak: **4 textures per visit** whenever a skinned kid is disposed
(PERF-09).

### Firefox 154 (headless, dev copy)

Zero console errors or warnings. Same render counts as Chrome (title 41 calls / 99,610 tris; town 179 / 223,525;
sled 71 / 177,553 at 7 s; snowball 37 / 91,404; cocoa 60 / 131,666; studio 31 / 58,402; lodge 62 / 72,137),
WebGL2 true, `highp`. `speechSynthesis.getVoices()` returned 0 voices (headless Linux; the browser-voice fallback
would be silent there: for the audio audit). Screenshots `ff_title.jpg`, `ff_town.jpg`, `ff_sled.jpg`, `ff_lodge.jpg`.

## Findings

### PERF-01 Shader programs: too many variants, compiled synchronously, rebuilt on every game start
- Type: perf
- Priority: P1
- Evidence: 32 programs on the title for 41 draws (20 are `MeshLambertMaterial` variants); 49 to 51 in town; 76 to
  79 after the lodge. `gl.linkProgram` count per transition: first town 18, first lodge 19 (its 3 point + 2
  directional lights change the light signature, so every material there gets a new program), sled 8 then **5 again
  on the second visit** with 2 to 5 deletes each time, snowball 7, studio 5, back to town 2 to 4 every time.
  `checkShaderErrors:!0` in `lib/three.min.js` and the game never turns it off, so every link is followed by
  `getProgramInfoLog` + 2 x `getShaderInfoLog`, which forces the driver to finish compiling on the main thread
  (profile: 6.1 of 9.7 s of first town entry). r128 has no `KHR_parallel_shader_compile` path. Variants come from
  `customProgramCacheKey` (engine.js:743): rim (5 values) x fill x sparkle x skin x snow x detail x sway x
  skinning x spec x gloss x ice/hair/fabric/wood/stone/foliage, each baked in as `#define`. Switching tier compiles
  a second full set (town 49 -> 59 on low, 83 on high) in the middle of play.
- Problem: every scene change freezes while programs compile; on a Chromebook each link is tens to hundreds of ms
  (**unverified on hardware**), so first town entry and first lodge entry are multi-second stalls and each game
  start stalls again for programs it already compiled last time. A mid-walk compile showed up as one 2.5 s frame
  (software).
- Proposal:
  1. Now (r128, S): `renderer.debug.checkShaderErrors = false` in production builds (keep on in dev).
  2. Now (S): stop destroying programs. Game-local `ShaderMaterial`s and `new THREE.Mesh*Material` in games are
     created per run and disposed on exit; cache them at module level (or mark `userData.shared`) so their programs
     live for the session.
  3. Now (S): warm up behind the fade: after a scene is built and before `UI.fade(false)`, call
     `renderer.compile(scene, camera)` so the stall happens under the opaque fade with a "Loading" paw/snowflake,
     never mid-play. Also warm the town's `dyn` materials that today compile on the first step (likely
     footprints, trail and spray: inferred from the 2.5 s first-walk frame, not traced).
  4. With the material rewrite (PERF-02 / ARCH-13): one `SDMaterial` whose rim, fill, snow, spec, gloss values are
     **uniforms or vertex attributes**, with at most these compile-time switches: skinned, instanced, sparkle+detail
     (ground), skin, sway, one micro-texture slot. Target: **12 or fewer programs for the whole game**, all compiled
     once during the first loading screen with `renderer.compileAsync()` (three.js current).
  5. Keep the lodge on the same light signature as outdoors (bake the hearth/chandelier light into vertex colours,
     which `bakeLodgeWarmthAndAo` already mostly does, and drop the 3 point lights), so no program is duplicated.
- Effort: S for 1 to 3; L for 4 (part of ARCH-13); S for 5 - Depends on: ARCH-13 for 4

### PERF-02 Town draw calls: 57 to 212 per frame, driven by material count and small draws
- Type: perf
- Priority: P1
- Evidence: table above. At spawn: 183 drawables in view, **75 distinct materials**, **92 draws under 200
  triangles (4,568 triangles in total)**, 82 transparent draws, 17 draws of one small transparent shader (halos /
  pools), 3 instanced meshes only. Chunks are binned by `material.uuid` (town.js:252), so two materials that differ
  only in rim or fill can never merge. Render JS scales with draws: about 0.08 ms per draw at 4x (studio 31 draws
  = 4.0 ms; skating 69 = 7.1; town 179 = 14 to 22; town + remotes 230 = 23.3).
- Problem: on a slow Chromebook the town spends 14 to 22 ms per frame just issuing draws; with 10 classmates it
  cannot hold 30 fps (36 ms). This is the main blocker for C3 neighbourhoods.
- Proposal (target: **town 90 calls or fewer solo, 130 or fewer with 10 avatars; 45 or fewer on the low tier**):
  1. One world material (PERF-01.4): all vertex-coloured static props share it, so the baker bins by chunk only.
     Expected: the 18x, 16x, 9x, 7x, 7x, 6x groups (63 draws at spawn) collapse to about 8 to 12.
  2. Bake "loose" props (the `keep` group: animated or non-shared-material meshes) into the chunks unless they
     really animate; animate flags, bunting and smoke in the vertex shader (the sway define already does this for
     pines).
  3. Merge all blob shadows, light pools and halos of a chunk into one quad-batch mesh per chunk (one transparent
     draw instead of 17+), using a small atlas texture.
  4. Instance repeated props (lamp posts, benches, fence posts, pines, gift beacons) where they are not already
     merged, or use `BatchedMesh` after the upgrade.
  5. Sign textures into one atlas (PERF-12) so 9 to 10 sign quads become one draw.
  6. Raise chunk size to 48 m for low-triangle bins (the baker already supports `mat.userData.chunk`).
  7. Freeze transforms: `matrixAutoUpdate = false` on every static object in `STATIC.root` (only the merged chunks
     have it today, town.js:279) and call `updateMatrix()` once.
- Effort: M for 2, 3, 6, 7 on r128; L with 1 and 4 - Depends on: PERF-01, ARCH-13

### PERF-03 "Fastest (older Chromebooks)" does not reduce draw calls or triangles
- Type: perf
- Priority: P1
- Evidence: town spawn low = 177 calls / 223,531 tris (auto = 179 / 223,533); lodge low = 60 / 86,819 (auto 62 /
  86,821). Outside engine.js the tier is read in only two places: `lodDist = E.fx ? 56 : 40` (town.js:3661) and a
  few lodge flame materials. `STATE.md:447` records "Day Low-tier Chromebook draw calls 125 / 189,906 tris
  (<= 135)" and `STATE.md:396` a "strict < 135" budget; the current build is 42% over that (cause of the regression
  **unverified**; the town has grown since).
- Problem: the tier meant for the weakest machines lowers pixel count and shader cost (GPU side) but leaves the CPU
  side, which is the actual limit, untouched.
- Proposal: make tiers data, not `if (E.fx)`: per tier a cull radius (115 / 85 / 60 m), LOD switch distance, a
  "decor density" flag honoured by the baker (skip bunting, small rocks, extra pines, far mountains detail),
  remote-avatar caps (PERF-08), particle multipliers, far-animation rate. See "Adaptive quality" below.
- Effort: M - Depends on: PERF-04

### PERF-04 The auto-quality governor is slow, blind to the CPU, forgetful, and recompiles shaders when it acts
- Type: perf
- Priority: P1
- Evidence: engine.js:1275-1312. It samples the rAF interval in 2 s windows; two windows under 29.5 fps drop pixel
  ratio by 0.1 (floor 0.65); three windows over 48 fps raise it. From 1.0 to 0.65 takes **16 s of sub-30 fps**; only
  then, under 20 fps, it switches `E.fx` off, which sets `needsUpdate` on every material = a full recompile storm
  (+10 programs measured) at the worst moment. It starts every page load at the top (`pr = min(devicePixelRatio,
  1.15)` = 1.0 on a 1366x768 Chromebook) regardless of hardware; no use of GPU name (except to allow ultra),
  `deviceMemory`, `hardwareConcurrency`. The adapted level is one global: a light game raises it (6 s per step),
  the town lowers it again (4 s per step) on every return. It never touches geometry, draw distance, avatars or
  particles, and it cannot tell "GPU is slow" from "JS is slow" because it only sees the frame interval.
  `antialias: true` is fixed at context creation for every tier.
- Problem: a weak Chromebook gets 16+ seconds of bad frames after every load and every return to town, and when the
  limit is JS (town, PERF-02) the governor shrinks the picture for no gain.
- Proposal: replace with the system in "Bigger proposals / Adaptive quality". Minimum quick fix on r128 (S): store
  the settled pixel ratio per scene kind (`town`, `lodge`, `game:<id>`) in a device-local key
  (`snowDay.device.v1`, never synced to the account), start from it next time, react in 1 s windows with 0.15 steps,
  and never flip `E.fx` during play (only at a scene change, behind the fade).
- Effort: S quick fix; L full system - Depends on: PERF-03

### PERF-05 `buildGrid` costs 675 ms (at 1x) on first town entry
- Type: perf
- Priority: P1
- Evidence: profile, `buildGrid town.js:187` 675 ms self. It tests all 39,176 cells against every obstacle with
  `Math.hypot`, then a second list for the creek, then two flood fills that allocate a 4-array per cell visit.
- Problem: 2 to 3 s of frozen screen on a Chromebook for a walk mask that never changes.
- Proposal: rasterise each obstacle into only the cells its padded bounding box covers (expected under 10 ms), or
  bake the two `Uint8Array`s at build time into a 39 KB binary (5 KB compressed) shipped with the town chunk data.
  Flood fill: use an `Int32Array` stack and inline neighbours.
- Effort: S

### PERF-06 First town entry: about 1.65 s of JS at 1x plus 18 program compiles, with no progress indicator
- Type: perf
- Priority: P1
- Evidence: profile row "First town entry": town.js 847 ms, three.js 500 ms (geometry constructors, bounding
  spheres, attribute copies), `E.merge` 138 ms, canvas `drawImage` 101 ms, `texImage2D` 83 ms, GC 119 ms; longest
  block 7.4 s at 4x in software. Later town entries cost only 70 to 90 ms of JS because `STATIC` is cached (good).
- Problem: the first click on a player card freezes the page for an estimated 5 to 8 s on a Chromebook behind a
  plain fade. Kids click again or reload.
- Proposal:
  1. Short term (M): build the town in time-sliced steps (8 ms slices via `MessageChannel`/`requestIdleCallback`)
     starting as soon as the title is interactive, with a progress ring on the player card if the kid clicks early.
  2. Proper (L): bake `buildStatic()` output offline. Run the same generator code under Node at build time
     (three.js core needs no WebGL to build `BufferGeometry`), write one GLB per chunk group with
     `EXT_meshopt_compression` + `KHR_mesh_quantization`, plus the nav grid and the sign atlas. Runtime then only
     fetches (about 1.5 to 2.5 MB estimated from 20.5 MB of float data at 44 bytes per vertex -> 16 to 20 bytes
     quantised, then meshopt; **estimate**) and uploads. Decode runs in a worker. The same route accepts Blender or
     generated GLB props (D22) without touching the runtime.
- Effort: M then L - Depends on: ARCH-01 (build step) for 2

### PERF-07 Portraits and closet thumbnails: synchronous GPU readback + PNG encode on the main thread
- Type: perf
- Priority: P2
- Evidence: kid.js:4287-4351. Each picture = full kid render into a 256 or 512 target, `readRenderTargetPixels`
  (blocks until the GPU finishes), row flip in JS, `putImageData`, `drawImage`, and for portraits
  `toDataURL("image/png")`. Counts: 1 per player card at boot (1.37 s here in software), **14 on opening the
  closet**, then per tab 0 / 13 / 28 / 24 / 14 / 2 / 0 / 5 (Clothes .. Rides), pumped 4 per frame (`pump`,
  kid.js:4330). Cache holds up to 400 canvases (128x128 = 64 KB each, up to about 26 MB) and is cleared whole when
  full.
- Problem: opening or switching a closet tab janks (readback cost on real integrated GPUs is typically 5 to 30 ms
  each, **unverified**); the title with many local players pays one readback per card before first paint.
- Proposal: render all thumbnails of a tab into **one** atlas target and read back once (or zero times: draw the
  WebGL canvas region straight into the 2D canvases with `drawImage(renderer.domElement, ...)` in the same task as
  the render); budget 1 batch per frame with an 8 ms cap; replace `toDataURL` with `canvas.toBlob` + object URL or
  just keep the canvas element; LRU-evict instead of clearing the cache. For fixed catalogue items (pets, rides,
  suits) pre-render thumbnails at build time into a WebP sprite sheet.
- Effort: M

### PERF-08 Remote avatars: 10 classmates add 51 draw calls and double the frame's JS
- Type: perf
- Priority: P1 (blocks C3 on weak devices)
- Evidence: town spawn 179 -> 230 calls, 223.5k -> 249.9k triangles, 4 -> 16 skinned meshes, +10 name-tag
  sprites; update 1.07 -> 5.0 ms and frame 4.9 -> 9.7 ms at 1x; **frame 19 -> 36 ms at 4x** (about 0.8 ms of update
  and 0.9 ms of render per remote at 4x). In the snowball fight each full kid costs about 12 draws, 11,000
  triangles, 4 skinned meshes and one 768x576 face texture (2.3 MB with mips). `updateRemotes` (town.js:4672) runs
  separation as an N x N loop with closures every frame and calls the full `K.update(dt)` for every tier-0/1 kid
  every frame; name tags are one sprite + one canvas texture each.
- Problem: D15 wants the neighbourhood cap set from these numbers. With today's code, 10 remotes on a slow
  Chromebook is about 27 fps CPU-bound before any GPU cost; 15 or 30 is out of reach.
- Proposal:
  1. One-draw avatar: bake each kid's rigid parts + skinned limbs into a single `SkinnedMesh` (one material, bone
     texture, vertex colours; face as a second small draw or an atlas cell). 12 draws -> 2. Wearables become
     geometry ranges toggled at bake time (rebuild on look change only).
  2. Tiered caps by quality: high 4 full / rest mid; auto 3 / 7; low 1 / 4 / rest impostors (a billboard rendered
     once per look into a shared atlas). Mid and far kids animate at 20 Hz and 10 Hz (accumulate dt), not every
     frame.
  3. Name tags: one atlas texture + one instanced quad batch for all tags; 1 draw.
  4. Separation: spatial hash or simply run every 0.1 s; hoist the `push` closure.
  5. Face textures: 256x192 for remotes, 512x384 only for the local kid close-up.
  6. **Recommended default cap for D15: 10 lots**, keep it. Revisit 15 only after PERF-02 and this item land and
     the 3-Chromebook test (D18) shows town + 10 at a steady 30 fps or better on the weakest model.
- Effort: L (avatar bake) + M (rest) - Depends on: PERF-02, PERF-04; character audit (file 02) for the rig

### PERF-09 Bone textures leak: `E.dispose` never disposes skeletons
- Type: bug (perf)
- Priority: P2
- Evidence: textures +4 per lodge trip (78 -> 82 -> 86 -> 90) and +4 per studio play; a WebGL-level trace of
  `createTexture/deleteTexture` shows the survivors are **4 x 4 data textures, 4 per cycle** = the `boneTexture` of
  the lodge keeper's 4 `SkinnedMesh` limbs (the keeper kid is created in `Town.enter`, town.js:3289, and is on
  screen when the player returns near the lodge or studio). `E.dispose` (engine.js:909) frees geometry, material and
  `material.map` only. Remote avatars showed the same: 39 textures before, 75 after adding and removing 10 remotes.
  Snowball opponents are very likely affected too (**unverified**: the leak pass quit before the fight started).
- Problem: a slow, unbounded GL object leak (bytes are tiny, counts are not); it will grow much faster with
  multiplayer LOD churn.
- Proposal: in `E.dispose`: `if (o.isSkinnedMesh && o.skeleton) o.skeleton.dispose();` and also dispose
  `alphaMap`, `emissiveMap` and texture uniforms of non-shared materials, skipping textures marked
  `userData.shared` (today `m.map.dispose()` ignores the shared flag on the texture).
- Effort: S

### PERF-10 Loading: 59 requests, 3.6 MB, 39 blocking scripts, uncompressed models, no minify, no offline
- Type: perf
- Priority: P1
- Evidence: boot tables above. `.htaccess` (from `tools/make_web.py`) compresses `text/*`, json, wasm and
  octet-stream but not `model/gltf-binary`, which it also defines, so 2.34 MB of GLB goes out raw (599 KB gzipped).
  All 6 GLBs are fetched at boot by `SD.Assets` (assets.js:20) although the title needs none (the code has
  procedural fallbacks and waits at most 800 ms). JS/CSS/HTML/JSON are `no-cache`: every visit makes about 45
  conditional requests before the game can start, and nothing works offline. No `<link rel=preload>`, no
  `defer`, no hashes in file names, no service worker, no web app manifest (`<link rel="icon" href="data:,">`).
  All 9 games (812 KB raw), lodge (186 KB), lessons, remediation, whiteboard, math tools, accessibility, g2p and
  tts load and parse before the title.
- Problem: on flaky school Wi-Fi the first load is slow and a dropped connection mid-lesson is fatal on reload;
  30 Chromebooks starting together make about 1,800 requests.
- Proposal: see "Bigger proposals / Loading strategy". Immediate, no build step (S):
  add `model/gltf-binary` to the DEFLATE line; fetch GLBs when the first scene that uses them is being built
  (cottage/tree on town build, fireplace on lodge, reindeer/snowmobile on ride use); change the JS/CSS rule to
  `Cache-Control: no-cache` only for `index.html` and add a `?v=<git short hash>` query to every script/link tag
  in `make_web.py` with `max-age=31536000, immutable` for versioned URLs.
- Effort: S now; M for bundling + service worker - Depends on: ARCH-01

### PERF-11 Geometry memory: 20.5 MB of float attributes in town, kept twice
- Type: perf
- Priority: P2
- Evidence: `E.merge` (engine.js:814) writes position, normal, colour as `Float32Array` x3 and always a `uv`
  Float32 x2 even when the source has none: 44 bytes per vertex. Town static = 20.5 MB of attribute data; three.js
  keeps the JS arrays after upload, so it is held in RAM and in GPU memory. The 6 hero GLBs are 48 bytes per
  vertex with 32-bit indices (2.34 MB for 47,940 triangles).
- Problem: about 40 MB for town geometry on 4 GB machines that share RAM with the GPU; slower uploads; bigger
  downloads once geometry is baked.
- Proposal: colours as normalised `Uint8` (3 bytes), normals as normalised `Int8` x3 (or octahedral `Int8` x2),
  uv only when a part has one, positions `Float32` (or `Int16` quantised per chunk in the baked files): 44 -> 20
  bytes per vertex. Free CPU copies after upload for static chunks (`attribute.onUploadCallback = function () {
  this.array = null; }`) except those needed for raycasts. Rewrite `gen_models.py` output through
  `gltf-transform` (meshopt + quantisation): about 2.34 MB -> 0.3 MB (**estimate**).
- Effort: M

### PERF-12 Texture memory: big canvas textures with mipmaps, kept as canvases too
- Type: perf
- Priority: P2
- Evidence: one 768 x 480 canvas texture per game sign with mipmaps and anisotropy 8 (hub.js:702-703) = about 2 MB
  of GPU memory each, 9 to 10 of them; `E_canvas` stores the source canvas on the texture (`t.sdCanvas`,
  engine.js:784) so the pixels also stay in RAM; face texture 768x576 for full kids (2.3 MB each); plaza cobble
  1024x1024; lodge signs 512x320 x4+. Estimated town texture memory about 32 MB.
- Problem: memory pressure on 4 GB devices raises the chance of context loss and tab discards in long sessions.
- Proposal: one 2048x1024 sign atlas (or 512x320 signs: 0.9 MB each); drop `sdCanvas` after upload when the sign
  has no `redraw`; cap anisotropy at 4 (2 on low); remote faces 256x192; consider KTX2/Basis only for the few
  large static images once the bundler exists (P3: the transcoder is about 200 KB and most textures here are drawn
  at runtime).
- Effort: M

### PERF-13 Triangle counts are high for backdrops that never get close
- Type: perf
- Priority: P2
- Evidence: the title/closet/skating backdrop is one 68,687-triangle mesh; snowman has one 109,940-triangle mesh
  (141,785 total); sled 213,059; cocoa 133,026 to 144,254; delivery 124,081; town 223,533 in view, about 476,000
  to 529,000 flagged visible before frustum culling.
- Problem: vertex load matters on Mali/PowerVR-class GPUs and every vertex is also download and memory; there is
  no low-poly variant for the low tier.
- Proposal: sphere/cylinder segment counts by tier in the shared primitive helpers (most props use 12 to 20
  segments where 6 to 10 read the same at town distances); run `meshoptimizer` simplify at bake time to produce an
  LOD1 per chunk (target 40%) used beyond 40 m and everywhere on low. Budgets: games 120k, town 160k in view
  (low: 90k).
- Effort: M - Depends on: PERF-06 (bake)

### PERF-14 MSAA is forced on for every tier
- Type: perf
- Priority: P2
- Evidence: `new THREE.WebGLRenderer({ antialias: true, ... })` (engine.js:10); a context flag cannot change later.
- Problem: 4x MSAA at 1366x768 costs fill rate and memory bandwidth on Intel UHD 600-class GPUs (**cost
  unverified on hardware**); the low tier cannot switch it off.
- Proposal: choose at boot from the stored device tier (PERF-04): low = `antialias:false` at pixel ratio 1.0 (it
  usually looks better than MSAA at 0.8 and costs less), auto/high = on. Measure both on the three test
  Chromebooks (D18) before fixing the default.
- Effort: S

### PERF-15 DOM effects composited over the 3D canvas every frame
- Type: perf
- Priority: P3
- Evidence: `.town-pin` uses `backdrop-filter` (town.css:36; four pins are always on screen in town), plus
  `#townMap`, `#yardSpotModal`, access and style overlays; a full-screen vignette `div` with two gradients sits
  over the canvas on the soft tier (engine.js:1059).
- Problem: each `backdrop-filter` element forces a blur of the live canvas behind it per frame; cheap on desktops,
  measurable on integrated GPUs (**unverified**).
- Proposal: solid translucent backgrounds for always-on HUD pieces (keep blur for modal dims, where the scene can
  also be paused); move the vignette into the sky/fog shader or drop it on auto.
- Effort: S

### PERF-16 Dynamic time step is clamped, so slow devices play in slow motion and timers stretch
- Type: bug (perf / fairness)
- Priority: P2
- Evidence: `dt = Math.min(0.1, raw)` (engine.js:1277); `E.time` and `ctx.wait()` advance by `dt`. Below 10 fps a
  "60 second" round lasts longer in wall-clock time.
- Problem: round lengths (and coins per minute) differ by device; for C4 the 1-minute fight and the bonus round
  must be identical for four players.
- Proposal: keep the clamp for physics, but run round clocks from wall time (`performance.now()` deltas that skip
  hidden-tab gaps) and, in multiplayer, from the server clock.
- Effort: S - Depends on: realtime design (file 12)

### PERF-17 Scene changes have no loading state and no time budget
- Type: UX (perf)
- Priority: P2
- Evidence: longest block at 4x: game enter 0.7 to 1.7 s, back to town 0.3 to 2.1 s, lodge 1.0 to 1.9 s, first
  town 7.4 s; `enterHub`/`startGame` (main.js:344, 490) fade to white, build synchronously, fade back.
- Problem: on slow devices the fade looks stuck; there is no cue that the game is working.
- Proposal: a tiny animated loader on the fade layer after 400 ms; build scenes in slices (PERF-06); budget in CI:
  no main-thread task over 250 ms at 4x after the first load.
- Effort: S (loader) - Depends on: PERF-01, PERF-06

### PERF-18 Neural voice build must never be the Chromebook default
- Type: perf
- Priority: P2
- Evidence: full build = +541 KB blocking script, +10.6 MB wasm, +61 MB model, +1.3 MB espeak; D12 notes the live
  site already dropped it.
- Problem: 70+ MB download and an ONNX session in RAM on a 4 GB device.
- Proposal: keep the recorded-clip path (206 mp3, lazy, 3.7 MB) as the product; generate every fixed and templated
  line offline with the neural voice (`tools/gen_voices.py`) and ship clips; lazy-load by scene; cache via service
  worker. Final choice belongs to the audio audit.
- Effort: (audio audit)

### PERF-19 Frame loop stops drawing if any updater throws
- Type: bug
- Priority: P1
- Evidence (by code reading): `frame()` (engine.js:1275) schedules the next frame first, then runs
  `updaters[i](...)` with no `try`; a throw skips `renderer.render` and repeats every frame. A game's
  `def.update` exception therefore freezes the picture with the HUD still alive. `def.enter` rejections are caught
  (games.js:364) but `update` and `ctx.every` callbacks are not.
- Problem: one bug in one game looks like a hard hang to a child; nothing is logged anywhere a developer sees.
- Proposal: wrap each updater in `try/catch`; on the first throw from a game updater call
  `Games.finish({ title: "Let's try another game" })` and report (ARCH-05); always render.
- Effort: S

### ARCH-01 No build step: 39 ordered globals, nothing minified, split, hashed or checked
- Type: architecture
- Priority: P1
- Evidence: index.html:373-420; no `package.json`, no lint, no type check, no CI; load order is the dependency
  graph ("Core (load order matters)"); the dev page depends on cdnjs for three.js.
- Problem: every byte ships to every screen; no lazy loading, no tree shaking, no cache busting, no place to hang
  tests, a dashboard app or shared code for the server.
- Proposal: ES modules + Vite (Rollup/esbuild), staged so each step ships. Details in "Bigger proposals".
- Effort: M for stage 2 (bundle as is), L across the module conversion

### ARCH-02 File size and coupling
- Type: architecture
- Priority: P2
- Evidence: town.js 4,813 lines, kid.js 4,383, lodge.js 4,080, ui.js 2,887, hub.js 2,455. Cross-references:
  ui.js -> Town 37, Kid 43, Lodge 21; town.js -> UI 47, Ach 21, Currency 19; main.js -> Access 39; save.js -> Pets
  14, Kid 1, Ach 3 (the data layer imports view modules); audio.js -> App 8. 58 `typeof x === "function"` guards
  in ui.js, 29 in town.js: modules defend against each other being absent.
- Problem: cyclic graphs block lazy loading and unit tests; one file holds layout data, mesh building, input,
  camera, NPCs, Santa, weather, multiplayer stubs.
- Proposal: split by responsibility during the module conversion (target tree below). Town: `layout.data`,
  `static-build` (moves to the bake tool), `nav`, `camera`, `input`, `porch`, `events` (Santa, squall), `remotes`,
  `hud`. Kid: `look-schema`, `rig`, `parts/*`, `face`, `animation`, `thumbnails`. Replace direct cross calls with a
  small event bus (`coins:changed`, `player:changed`, `scene:enter`) and dependency injection through the scene
  context.
- Effort: L - Depends on: ARCH-01

### ARCH-03 Game lifecycle contract is thin
- Type: architecture
- Priority: P2
- Evidence: games.js:295-426. Good: `ctx.alive` guards, `ctx.wait` never resolving after the end, one pointer
  handler, world auto-disposed. Gaps: no `preload`/`build` phase (assets and materials are built inside `enter`
  under the fade, PERF-01/17); no `pause/resume`; a private `ctx._onEnd` hook; games reach past `ctx` to
  `SD.Whiteboard` (cocoa 19 refs, fishing 15), `SD.MathTools`, `SD.A`, `SD.Kid`, `SD.Access`; four games inject
  their own `<style>` and DOM layers (bakery, cocoa, snowman, studio: 33 to 56 CSS rules each inside JS strings);
  game metadata (name, icon, blurb) lives inside each game file, so signs need every game loaded.
- Problem: games cannot be lazy-loaded or smoke-tested in isolation; multiplayer needs lifecycle points that do
  not exist (join, sync, pause on disconnect).
- Proposal: `games/manifest.js` (id, title, icon, blurb, accent, unlock, `load: () => import("./sled/index.js")`);
  contract `preload(ctx) -> build(ctx) -> start(ctx) -> update(dt) -> pause()/resume() -> dispose()`; `ctx`
  exposes everything a game may touch (`ctx.learning`, `ctx.audio`, `ctx.ui.layer(css)` which mounts and unmounts
  a game's DOM + stylesheet); optional `net` hooks (`onPeerState`, `serialize`) for the fight.
- Effort: M (after ARCH-01)

### ARCH-04 Save format: whole-blob writes, ad hoc migration, silent loss paths
- Type: architecture / bug
- Priority: P1
- Evidence: save.js:338-348. `S.persist()` stringifies every player and all settings on every answer
  (`recordAnswer`, 651), coin change and game end. `stats.daily` gains a key per day and is never pruned
  (`normDaily`, 71). No top-level schema version (`KEY = "snowDay.v1"`, player `v:2`, settings `v:3`, upgrades
  scattered in `norm*`). If the stored JSON fails to parse, `S.canSave = false` and players stay empty; the next
  `persist()` (it does not check `canSave`) **overwrites the unreadable save** with the empty list; no backup copy
  is kept. Quota errors also just flip `canSave`. Device settings (quality, volumes, voice) share the object with
  teacher settings (timers, PIN-guarded options). `pendingSync` is capped at 200 sessions and drops the oldest.
  School Chromebooks in ephemeral or guest mode wipe `localStorage` at sign-out (**policy dependent, unverified
  for this district**).
- Problem: progress can vanish; nothing here can merge with a server copy safely; quality settings would roam to
  another device once saves sync.
- Proposal: a `state/` package: (1) versioned schema with ordered migration functions and fixtures in tests;
  (2) three stores: `account` (server-owned: role, grade, class, teacher settings; read-only on the client),
  `progress` (coins as an append-only ledger of signed deltas with ids, owned items, look, stats rollups; syncs
  idempotently through the existing `pendingSync` idea, uncapped in IndexedDB), `device` (quality, volumes, voice;
  never synced); (3) write-behind persistence (coalesce to one write per 2 s and on `visibilitychange`/`pagehide`),
  IndexedDB for the queue and a `localStorage` mirror for fast boot; (4) on a parse failure copy the raw string to
  `snowDay.v1.corrupt.<time>` before anything else writes; (5) prune `daily` to 60 days once the server holds
  history.
- Effort: L - Depends on: platform design (file 11)

### ARCH-05 Errors are swallowed; there is no reporting
- Type: architecture
- Priority: P1
- Evidence: no `window.onerror`/`unhandledrejection` handler in the game (only the test hook adds one); about 120
  empty `catch (e) {}` blocks (audio.js 27, tts.js 14, remediation.js 12, achievements.js 10, ui.js 8 ...); no
  `webglcontextlost` UI; PERF-19.
- Problem: classroom failures are invisible to the owner; D18 asks for on-device read-outs.
- Proposal: `core/diagnostics`: global handlers, a ring buffer of the last 50 errors with scene/game id and build
  hash, a kid-safe "Oops, let's go back to town" recovery, and (once the API exists) a rate-limited POST of
  anonymous error + performance beacons. Replace empty catches with `diag.soft(e, "audio.unlock")`. Add the perf
  HUD (see Test strategy) behind `?perf=1` and a teacher-menu toggle.
- Effort: M

### ARCH-06 Client-side secrets and test switches
- Type: architecture / security
- Priority: P1 (the repo is public, D14)
- Evidence: `const TEACHER_PIN = "1225"` (ui.js:115) guards teacher settings and the grade picker;
  `const TEST_CHEATS = true` in source (main.js:575), turned off only by a regex in `make_web.py` (which does exit
  with an error if the pattern is missing: good); `teacherWebhookUrl` lets the client POST remediation alerts with
  student data to any URL typed into settings (remediation.js:51-54).
- Problem: anything in client JS is readable by students; a public repo makes the PIN and the cheat word one
  search away; the webhook is a data-leak path once real names exist (D4).
- Proposal: until accounts land, accept the PIN as a speed bump only; with accounts, gate teacher functions by
  server role and delete the PIN, the cheat (replace with an owner-only server grant, which C2 "gift coins" needs
  anyway) and the client webhook (alerts go through the API to the dashboard). Make the build flag an environment
  define (`import.meta.env.DEV`) so cheats cannot ship by accident.
- Effort: S now (document), M with accounts - Depends on: file 11

### ARCH-07 No automated tests, no CI
- Type: architecture
- Priority: P1
- Evidence: only `tools/check_skills.mjs` (114 lines, needs Node; Node is not installed on this machine so it
  could not be run) and the manual `tools/shot.py` driver. No `package.json`.
- Problem: Michael reported wrong two-step whiteboard maths (A7) and balance problems (A3 to A5); both are exactly
  what cheap unit tests catch. Every change is verified by hand.
- Proposal: "Test strategy" below.
- Effort: M to start, ongoing

### ARCH-08 The same helpers are re-implemented in most games
- Type: architecture
- Priority: P2
- Evidence: local definitions per name across the 9 game files: `cyl` 8, `sfx` 8, `box` 7, `cone` 6, `starTex` 5,
  `say` 5, `rr` 5, `chips` 5, `tween` 4, `injectCss` 4, `burst` 4, `ball` 4, `dome` 4, `dotTex` 3, `makePts` 3,
  `emit` 3, `toScr` 3.
- Problem: fixes and tier-aware segment counts (PERF-13) must be made 4 to 8 times; each copy creates its own
  textures and programs (PERF-01).
- Proposal: `engine/prims` (tier-aware `box/cyl/cone/ball/dome`), `engine/fx` (one pooled particle system with
  shared star/dot atlas), `engine/tween`, `ui/draw` (`rr`, pills), `ctx.ui.layer`. Convert game by game during the
  module move.
- Effort: M - Depends on: ARCH-01

### ARCH-09 Dead and vestigial code
- Type: architecture
- Priority: P3
- Evidence: `Hub.enter` is only called with `{ noSigns: true }` (main.js:170, 466), so its sign-picking path and
  `onPick` are unused (hub.js:2416; size not measured); private functions with no caller: `syncShopPreviewPets`
  (lodge.js), `hold` (ui.js), `say` and `toppingCountTotal` (bakery.js), `decor` and `leanedShovel` (snowball.js);
  tool docstrings still point at `d:/snow-day/...`; `tools/shot.mjs` duplicates `shot.py` for Windows/Edge.
- Proposal: delete during the module conversion; a bundler's unused-export report will find the rest.
- Effort: S

### ARCH-10 Multiplayer readiness of the client
- Type: architecture
- Priority: P1 (for C3/C4)
- Evidence: present: `Town.addRemote/updateRemote/removeRemote`, LOD tiers, name tags, emote relay field, a fake
  remote driver (`Town.test`, town.js:4792). Missing: any transport; timestamps and an interpolation buffer
  (`updateRemote` just sets a target that the kid walks toward, so latency turns into rubber-banding and remote
  rides/jumps are not represented); one hard-coded home (`HOME`, `PLACES.home`, `HOME_SPOTS`, `porchAnchor`), so
  10 lots need the layout turned into data; per-house porch building is tied to the local `player`
  (`buildPorch(s, player)`); round clocks on stretched game time (PERF-16); coins granted on the client.
- Problem: the stubs cover drawing other kids, not being in a room with them.
- Proposal: `net/` package with `Transport` (WebSocket to the VPS relay, D1), `Room` (join with the signed ticket
  from PLAT-12), `Replicator` (send 8 to 10 Hz: x, z as int16 cm, yaw uint8, ride/anim/emote flags = about 8 bytes;
  receive snapshots with server time; render 150 ms in the past with interpolation; extrapolate at most 250 ms).
  Town: `lots[]` data (position, yaw, owner id, porch state) and `buildPorch(lot, porchState)` for any lot; porch
  states fetched once on join and patched by events. Fight: server-run phase clock, throws sent as events
  `{t, from, dir, power}` and simulated locally, the **target's** client decides hits (no winner, so no cheating
  incentive), results posted to the API by the relay. Budget: 11 avatars within the PERF-08 targets.
- Effort: L - Depends on: PERF-08, files 11 and 12

### ARCH-11 Pause, visibility and resume behaviour is implicit
- Type: architecture
- Priority: P3
- Evidence: hidden tab = rAF stops, so `E.time` stops (good); the fps governor ignores hidden and over-0.25 s frames
  (engine.js:1281, good); audio suspends 500 ms after hide (audio.js:1262, good). No explicit pause state, no
  "tap to continue", `setTimeout`-driven bits (snowball 5, ui 12) keep running.
- Proposal: one `app.pause(reason)` / `resume()` used by visibility, modal dialogs, context loss and network
  loss; in multiplayer show the kid as "away" instead of pausing the room.
- Effort: S

### ARCH-12 Asset pipeline is two unconnected Python scripts
- Type: architecture
- Priority: P2
- Evidence: `tools/gen_models.py` (1,382 lines, numpy; writes 6 GLBs, FLOAT32 everything, UINT32 indices, no
  compression, no materials), `tools/gen_textures.py` (6 WebP), `tools/gen_voices.py`; outputs are committed; no
  manifest, no versioning, no size check.
- Problem: there is no single place where "an asset" is defined, sized, compressed and budgeted; D22 (Blender or
  API-made models) needs one.
- Proposal: `tools/bake/` (Node): inputs = procedural generators (JS), authored GLB (Blender/API), canvases; steps
  = weld, simplify (LODs), quantise + meshopt, atlas, emit `assets/manifest.json` with content hashes, sizes and
  triangle counts; CI fails when a budget is exceeded. Keep the Python generators as one input until replaced.
- Effort: M - Depends on: ARCH-01

### ARCH-13 three.js r128 is 5.5 years old; the upgrade has one hard part
- Type: architecture
- Priority: P1
- Evidence: `REVISION` r128 (April 2021). Game code that depends on r128 internals: the Lambert vertex-lighting
  patch (`#include <lights_lambert_vertex>`, `vLightFront`, `vIndirectFront`, engine.js:366-404; current three.js
  shades Lambert per fragment and those names are gone), `m.skinning` (removed), `WebGLMultisampleRenderTarget`
  (removed; ultra post chain, engine.js:1143), a custom `sun.shadow.updateMatrices`, global `THREE.GLTFLoader`.
  (Upgrade notes are **from memory of the three.js migration guide: check each against the guide for the chosen
  release**; this model's knowledge of very recent releases is limited.)
- Problem: no async compile, no `BatchedMesh`, no module build, no fixes; the patch approach breaks on any
  upgrade.
- Proposal: do the upgrade once, on a branch, with the screenshot suite as the visual diff:
  1. Write `SDMaterial` as an owned `ShaderMaterial` (vertex-lit like today: it is the cheapest option and is the
     game's look), using three.js chunks only for fog, skinning, instancing and colour; port the soft-look maths
     unchanged. This also delivers PERF-01.4.
  2. Set colour management explicitly to reproduce today's colours (r128 treats colours as raw values; current
     releases convert sRGB by default), then decide deliberately whether to move to a linear workflow.
  3. Replace the ultra chain with `WebGLRenderTarget({ samples: 4 })`; keep ultra off Chromebooks.
  4. Import `GLTFLoader`, `MeshoptDecoder` from `three/addons`.
  5. Pin the version in `package.json`; never load from a CDN.
- Effort: L - Depends on: ARCH-01 (modules); gate on the smoke + screenshot tests (ARCH-07)

### ARCH-14 Context loss: recovers, but silently and untested for the heavy paths
- Type: bug risk
- Priority: P2
- Evidence: forced loss with `WEBGL_lose_context` in town: canvas blank while lost, no message; after restore the
  scene came back correctly (179 calls / 223,525 tris, screenshot `ctx_restored.jpg`), no console errors. No
  `webglcontextlost`/`restored` listeners in game code; ultra render targets and the thumbnail targets were not
  exercised.
- Problem: on real devices a loss often comes from memory pressure and may not restore; the child sees a frozen
  white picture.
- Proposal: listen for both events: on loss pause the app and show "One moment..." (and after 5 s a Reload
  button); on restore re-apply quality, rebuild targets, drop to a lower tier and resume; log it (ARCH-05).
- Effort: S

### ARCH-15 Browser compatibility notes
- Type: architecture
- Priority: P2
- Evidence and status:
  - Resize: canvas and camera follow at 768x1024, 640x360, 1920x1080 with no errors (`resize_768x1024.jpg`,
    `resize_640x360.jpg`; HUD layout in portrait is for the UI audit). `devicePixelRatio` 2 is capped to 1.15
    (canvas 1570x883).
  - JS syntax is conservative (no lookbehind, `replaceAll`, `structuredClone`, `??=`, private fields), so old
    Chrome on expired Chromebooks should parse it; CSS uses `aspect-ratio`, `inset`, `clamp()` (Chrome 88+),
    no `:has`, `dvh` or container queries.
  - Audio unlock: `pointerdown`/`keydown` -> `A.unlock()` (main.js:561, engine.js:1258). Headless runs use an
    autoplay flag, so the real gesture path is **unverified** here.
  - Firefox: clean (above).
  - Safari / iPad: **not testable on this machine.** Risks to check on a device: 100vh and safe-area with the
    bottom dock, `speechSynthesis` voice list timing, WebGL2 float `boneTexture` support, memory limits (about
    1 to 1.5 GB per tab) against 32 MB of textures + 20 MB of geometry + canvases, audio unlock after
    backgrounding, `backdrop-filter` cost, pointer capture on the canvas.
- Proposal: add WebKit and Firefox to the CI smoke run (Playwright); one manual iPad pass per release.
- Effort: S (CI) - Depends on: ARCH-07

## Bigger proposals

### 1. Should the engine or the generated-art pipeline be rebuilt?

**Engine: no. Re-platform it (modules, current three.js, one material) rather than rewrite it.
Art pipeline: yes, in part: stop generating static art in the browser; generate or author it at build time.**

| Option | Looks better? | Runs better? | Cost / risk | Carries accounts + 11 avatars + dashboard? | Recommendation |
|---|---|---|---|---|---|
| A. Stay on r128 globals, fix hot spots only (PERF-01.1-3, 05, 09, 10 quick, 04 quick) | No change | Yes, the cheap 30 to 40% | S to M, low risk | Poorly: no code splitting, no shared packages, no tests | **Do first** (Stage 1) |
| B. ES modules + Vite, same three.js | No change | Load: yes (split, minify, hash, SW) | M, low risk if staged | Yes: apps + packages, tests, CI | **Do** (Stages 2-3) |
| C. Upgrade three.js + owned `SDMaterial` + batching | Same look by default; opens better lighting (baked AO/shadows, cleaner colour pipeline) | Yes: async compile, 12 programs, town 90 calls | L, medium risk (visual drift) | Yes | **Do** (Stage 4) |
| D. Bake static town/lodge/game sets offline to GLB (meshopt, quantised, LODs, atlases) | Yes: offline time allows real ambient occlusion and baked sun shadows that are impossible at runtime on a Chromebook; accepts Blender/API models (D22) | Yes: first town entry from about 1.65 s of JS to an upload; smaller RAM | L | Neutral (helps avatar budget) | **Do** (Stage 5) |
| E. Keep runtime generation for parametric things only (kid looks, porch items, question visuals, signs with text) | n/a | n/a | none | Needed: looks and porches arrive over the network as small JSON | **Keep** |
| F. WebGPU renderer | Not by itself | Not on the target devices today (**unverified**) | L+ | Neutral | Later, optional |
| G. Different engine (Babylon, PlayCanvas, Phaser) | No (a rewrite reproduces, it does not improve) | Marginal after batching | XL | Neutral | No |

Where "look better AND run better" come from together:
- **Baked lighting.** `E.merge` already bakes a height-based AO term and the lodge bakes warmth. At build time,
  ray-cast real ambient occlusion per vertex (three-mesh-bvh in Node) and a static sun-shadow term for the fixed
  shadow sun (`shSun`, engine.js:1087) into vertex colour or one town-wide 2048 x 2048 ground shadow map sampled by
  the ground shader. Result: grounded buildings and trees with zero shadow passes on the low and auto tiers
  (today real shadows exist only on high/ultra at +45 draw calls). If the time-of-day cycle moves the visible sun,
  keep the baked term as "sky occlusion" only.
- **One material** removes program count and lets the art team tune one shader.
- **One-draw avatars** make 11 kids cheaper than 3 are today.
- **Authored hero assets** (D22) drop into the same bake as GLB; the runtime does not care who made them.

### 2. Target structure

```
snowday/
  package.json            workspaces; scripts: dev, build, test, smoke, perf, bake
  vite.config.js          two entries: game, dashboard; manualChunks; define __BUILD__, __DEV__
  .github/workflows/ci.yml
  apps/
    game/                 index.html, src/boot.js (loading screen, device tier, sign-in), sw.js, manifest.webmanifest
    dashboard/            teacher + owner dashboards: no three.js, charts only
  packages/
    engine/               renderer, loop, quality/, materials/SDMaterial, merge, instancing, assets, input, diagnostics
    world/                town/{layout.data, chunks, nav, camera, input, porch, events, remotes, hud}, lodge/, backdrop/
    avatar/               look schema, rig, parts/, face, animation, thumbnails, pets, rides
    games/                manifest.js + one folder per game {index, scene, logic (pure), ui, styles.css}
    learning/             question engine, skills/{math,ela}, standards, remediation, whiteboard, math tools
    ui/                   HUD, dialogs, closet, results, css
    state/                schema + migrations, stores (account, progress, device), sync queue
    net/                  api client (REST to PHP), realtime transport, room replication
    shared/               catalogue (items, prices, rewards), economy tables, skill ids, types: used by game,
                          dashboard and server so numbers exist once
  server/
    api/                  PHP + MySQL on Hostinger (file 11)
    realtime/             Node relay for the VPS (file 12)
  tools/
    bake/                 static world, nav grid, atlases, LODs, thumbnails -> assets/ + manifest.json
    gen_models.py  gen_textures.py  gen_voices.py  shot.py
  tests/
    unit/  smoke/  perf/budgets.json
```

Language: keep JavaScript; add `// @ts-check` + JSDoc types and `tsc --noEmit` in CI. Write the new packages
(`state`, `net`, `shared`) in TypeScript from the start, since they define the contracts with the server.

Module rules: `shared` and `learning` import nothing from `engine`/`world`/`ui` (so they run under Node for tests
and in the dashboard); `state` imports only `shared`; games import only their `ctx` and `engine/prims|fx`.

### 3. Migration path (the game stays shippable after every stage)

| Stage | What | Ships | Effort |
|---|---|---|---|
| 0 | `package.json`, CI that runs `node --check` on every file, `check_skills.mjs`, and the existing `shot.py` smoke (boot, town, each game start/quit, lodge) with "no console errors" | same game | S |
| 1 | In-place fixes on r128: PERF-01.1-3, PERF-05, PERF-09, PERF-19, PERF-10 quick wins, PERF-04 quick fix, PERF-03 cull radius, ARCH-14, perf HUD (`?perf=1`) | faster, same code shape | M |
| 2 | Vite "legacy" build: the existing files concatenated in today's order into 3 chunks (core, games, lodge+extras), minified, hashed; service worker + manifest; `.htaccess` immutable caching | much faster load, offline | M |
| 3 | Convert to ES modules leaf-first (`util`, `currency`, `skills`, `questions`, `save` ...), each still assigning to `window.SD` until its users are converted; `games/manifest.js` + `import()` per game; unit tests arrive with each converted module | lazy games | L (spread out) |
| 4 | three.js upgrade + `SDMaterial` + `compileAsync` + batching (ARCH-13, PERF-02) behind screenshot diffs | town at 90 calls | L |
| 5 | Offline bake (PERF-06, 11, 12, 13), one-draw avatar (PERF-08), adaptive quality system | Chromebook targets met | L |
| 6 | `state` stores + API client + sign-in; then `net` + neighbourhoods; then fight; dashboard app in parallel from stage 3 onward (it only needs `shared` + API) | platform features | L+ |

Stages 1 and 2 need no feature freeze. Stage 6 can start on the server side at once; its client side needs
stage 3's `state` conversion first.

### 4. Loading strategy

1. **Shell first.** `index.html` inlines the critical CSS and a 2 KB boot script that paints the logo and a progress
   ring at once, then loads the hashed `core` chunk with `<script type="module">` + `modulepreload`.
2. **Chunks:** `core` (three.js subset, engine, avatar, ui, state, title backdrop): target 350 KB brotli;
   `town` (code) + town baked data; `lodge`; `learning` (question engine + the grade's skills);
   one chunk per game (20 to 35 KB brotli each); `closet`; `access`; `voice-neural` (only if ever enabled).
3. **Order:** title needs `core` only. While the kid looks at the title: fetch `town` + data, decode in a worker,
   compile programs async. On entering town: idle-prefetch the three most played games, then the rest.
4. **Service worker (Workbox or 80 hand-written lines):** precache the shell + `core` + `town`; cache-first for
   every hashed URL; runtime cache for voice clips with a size cap; `index.html` network-first with a 3 s timeout
   then cache. Update: new worker installs in the background and activates on the next visit to the title (never
   mid-game). Second visits then start with **zero** network round trips and the game survives a Wi-Fi drop;
   answers and coins queue in `state` and sync later.
5. **PWA:** `manifest.webmanifest` (name, 192/512 icons, `display: fullscreen`, `orientation: landscape`,
   theme colour). Chromebooks then offer "Install", and admins can pin it from the console. Add a real favicon.
6. **Cache headers (`make_web.py` .htaccess):** hashed files `public, max-age=31536000, immutable`;
   `index.html`, `sw.js`, `manifest.webmanifest` `no-cache`; add `model/gltf-binary` (and `font/woff2` is already
   compressed) to compression; optionally upload pre-compressed `.br` files for the big chunks.
7. **Budgets:** title interactive with 12 or fewer requests and 0.6 MB or less over the wire; town ready with
   2.5 MB or less in total; repeat visit 0 bytes.

### 5. Adaptive quality for 4 GB Celeron/MediaTek Chromebooks at 1366x768

**Tier table (data in `engine/quality/tiers.js`):**

| Setting | low | medium (Chromebook default) | high | ultra (never on Chromebooks) |
|---|---|---|---|---|
| Render scale range | 0.6 to 0.85 | 0.75 to 1.0 | 1.0 to 1.25 | 1.25 to 2.0 |
| MSAA | off | off or 2x (measure, PERF-14) | 4x | 4x + post |
| Look | soft look, sparkle and micro textures off (uniform switch, **no recompile**) | soft look | soft look | + bloom |
| Shadows | baked AO + blob | baked AO + baked ground shadow + blob | + real 1024 map | 2048 map |
| Town cull radius / LOD switch | 60 m / 30 m | 85 m / 45 m | 115 m / 56 m | 115 / 70 |
| Decor density | 0.5 | 0.8 | 1 | 1 |
| Avatars full / mid / rest | 1 / 4 / impostor | 3 / 7 / impostor | 4 / rest mid | 6 / rest mid |
| Far-avatar animation | 10 Hz | 20 Hz | 30 Hz | every frame |
| Snow points | 220 | 450 | 650 | 1,700 |
| Particles | x0.4 | x0.7 | x1 | x1.5 |
| Texture cap | 512 | 1024 | 1024 | 2048 |
| Frame-rate target | 30 locked | 60, falls to 30 locked | 60 | display rate |

**Choosing the starting tier (boot, under the loading ring):**
1. Read the stored result for this device (`snowDay.device.v1`: tier, scale per scene kind, GPU string, build
   hash). If present and the GPU string matches, use it.
2. Otherwise classify: GPU renderer string (`WEBGL_debug_renderer_info`: Mali, PowerVR, Adreno 5xx/6xx low,
   "Intel(R) UHD Graphics 600/605", HD 400/500, Mesa Intel Gemini/Jasper Lake, SwiftShader/llvmpipe -> low or
   medium), `navigator.deviceMemory <= 4`, `hardwareConcurrency <= 4`, screen 1366x768 -> start at **medium**
   (low for the software and PowerVR class).
3. Run a 1 s micro-benchmark on the title backdrop: median CPU frame time (update + render call) and, where
   `EXT_disjoint_timer_query_webgl2` exists, GPU time; move one tier down if CPU > 10 ms or GPU > 12 ms.

**Runtime governor (every frame, cheap):**
- Measure `cpuMs` (performance.now around update + render) and `frameMs` (rAF interval); keep 1 s medians.
- **GPU-bound** (`frameMs` over budget while `cpuMs` < 60% of it): change render scale in 0.05 steps within the
  tier's range, at most one step per second, with hysteresis (go down at > 19 ms, up at < 14 ms sustained 5 s).
- **CPU-bound** (`cpuMs` > 11 ms): do not touch resolution; step the content knobs in this order: avatar caps,
  far-animation rate, cull radius, decor density (chunk visibility flags, no rebuild). If still bound, lock to
  30 fps (render every second rAF) so pacing is even; a steady 30 feels better than a wobbling 35 to 50.
- Never recompile shaders or rebuild geometry during play. Tier changes that need either wait for the next fade.
- Per-scene memory: store the settled scale + knobs for `town`, `lodge`, each game; start there next time.
- Thermal drift (Chromebooks slow down after 10 to 20 minutes): the governor keeps running; a persistent drop is
  written back to the device record.
- Context loss -> restart one tier lower (ARCH-14).
- Teacher/owner override stays (Automatic / Fastest / Sharpest); it pins the tier but leaves scale adaptive.
- The governor's decisions feed the perf HUD and the diagnostics beacon, so the owner can see what classrooms
  actually run at.

### 6. Test strategy and CI

**Unit (Vitest, Node, seconds):**
- Every question generator in `skills/math` and `skills/ela` x grades 1 to 5 x 500 seeds: the marked answer is
  right (independent solver per skill type), choices are unique, exactly one is correct, numbers are in the
  standard's range, text length fits the card, no undefined/NaN in text. Two-step problems: the whiteboard steps
  for the question evaluate to the same answer (A7).
- Economy: simulate each game's reward function over accuracy 40/60/80/100% and play lengths; assert coins per
  minute stay inside the agreed band from the balance audit; Santa and snowflake drops within caps (A3, A4).
- `state`: migration fixtures (v1 players, settings v2/v3, corrupt JSON, quota error), ledger merge is idempotent.
- `shared` catalogue: ids unique, prices present, every item has a thumbnail/geometry entry.
- Avatar look schema: `normLook` round-trips; every wearable x hair style x grade size builds without throwing
  and reports bounds (feeds the wearable/hair overlap checks from file 02).

**Smoke (Playwright; Chromium, Firefox, WebKit; headless; about 3 minutes):** boot -> title -> create a player ->
town -> walk -> for each game: start, 5 s, quit, start, quit -> lodge -> closet tabs -> title. Assert: zero console
errors and page errors; `renderer.info.memory` textures/geometries return to baseline +/- 2 after the second
cycle; DOM node and listener counts flat; a screenshot per screen stored as an artefact and diffed against the
last release (pixelmatch, loose threshold) to catch visual drift during the three.js upgrade.

**Performance budgets (`tests/perf/budgets.json`, checked in CI with SwiftShader: counts are deterministic):**

| Budget | Today | Stage 1 | Final target |
|---|---|---|---|
| Title: requests / wire MB | 60 / 3.6 | 55 / 1.9 | 12 / 0.6 |
| JS shipped (brotli, all) | 0.97 MB | 0.97 | 0.60, title 0.35 |
| Programs: title / town / whole session | 32 / 51 / 79 | same | 8 / 10 / 12 |
| Town draw calls: spawn / worst view / +10 avatars | 179 / 212 / 230 | 150 / 180 / 200 | 90 / 110 / 130 (low: 45 / 60 / 75) |
| Town triangles in view | 223k | 223k | 160k (low 90k) |
| Game draw calls (max) / triangles (max) | 79 / 216k | same | 70 / 120k |
| Town frame JS at 4x throttle (this CI class of machine) | 19 to 27 ms | 15 ms | 10 ms solo, 14 ms with 10 avatars |
| Longest main-thread task after first load, 4x | 0.7 to 2.1 s | 0.5 s | 0.25 s |
| First town entry JS at 1x | 1.65 s | 0.9 s | 0.2 s |
| Textures / geometry memory in town | about 32 MB / 20.5 MB x2 | same | 16 MB / 10 MB |
| Leak check: textures after 10 lodge trips | +40 | +0 | +0 |

Timing budgets in CI use generous thresholds (shared runners vary); counts and bytes are exact gates. Bundle size
gate with `size-limit`.

**GitHub Actions:** `ci.yml` on every push and PR: install, lint, `tsc --noEmit`, unit, build, bake check
(asset budgets), smoke (3 browsers), perf budgets; upload screenshots and a perf JSON; a `deploy` job on tags that
builds `dist/` and uploads to Hostinger (SFTP or the host's git deploy), then runs the smoke suite against the
live URL.

**Real devices (D18):** a perf HUD behind `?perf=1` and a teacher-menu switch: fps, `cpuMs`, `frameMs`, draw
calls, triangles, programs, tier, render scale, avatars full/mid/far, heap MB, build hash, GPU string; a "Copy
report" button that puts 60 s of samples as JSON on the clipboard / downloads a file / posts it to the API. A
scripted lap (`?perf=lap`: fixed walk around town, each game for 20 s with bot input, lodge, closet) so the three
Chromebooks produce comparable numbers. Multiplayer test script: the three devices join one neighbourhood plus 7
bot avatars replayed from a recorded path (the existing `Town.test` fake-remote driver is the seed for this).

## Things that are good and should be kept

- One renderer / scene / camera and a world group cleared between scenes; clear `E.*` helper API with doc comments.
- The static town is built once and cached; returning to town costs 70 to 90 ms of JS. The chunk baker and
  distance culling are the right design: they need fewer materials, not replacement.
- Material and geometry caches with a `shared` flag, and `E.dispose` respecting it.
- GPU-animated snow, wisps and tree sway; no per-frame particle JS.
- The vertex-lit soft look is cheap per pixel and distinctive; port it, do not replace it with PBR.
- Very low garbage per frame (30 to 260 KB/s); scratch vectors reused; `E.toScreen(v, out)` style APIs.
- No heap, DOM or listener leak over a long session; games clean up their key handlers and intervals.
- Game contract ideas: `ctx.alive`, `ctx.wait` that never resumes a dead game, results flow in the core.
- Recorded voice clips load lazily; fonts use `font-display: swap`.
- `make_web.py` fails loudly when a patch does not match; the cheat is off in the shipped copy.
- Conservative JavaScript syntax and CSS: wide browser reach.
- `pendingSync`, `googleSub`, `classId`, `Town.addRemote` and LOD tiers: the hooks for the platform work exist.
- Automatic context restore works.
- `tools/shot.py`: a simple scriptable driver that already covers Chrome and Firefox; it becomes the CI smoke
  seed.

## Open questions for Michael (only ones that change the plan)

1. **Frame-rate target on the weakest Chromebooks:** is a locked, even 30 fps acceptable there (60 on better
   devices)? It decides how far town decor and avatar detail must be cut on the low tier.
2. **Which Chromebook models** will the three test units be (CPU/GPU, year)? The default tier table and the D15
   cap should be tuned to the weakest one the district still uses, including any past their auto-update date.
3. **Do the school Chromebooks keep browser data between sessions** (or run in ephemeral/guest mode)? If they
   wipe it, offline caching helps less and server saves become urgent for progress, not just a feature.
4. **Is a build step acceptable** (Node on the development machine and in GitHub Actions; the hosted site stays
   plain static files)? Everything from Stage 2 on assumes yes.

## What I could not check

- Real fps, GPU time, MSAA cost, shader-compile time, readback cost, thermal behaviour: no real Chromebook;
  headless Chrome uses software WebGL. All "on a Chromebook" timings are scaled estimates.
- Safari, iPad, Android tablets, real touch input, real autoplay/audio-unlock policy.
- Brotli -11 sizes and real minified sizes (no Node, brotli or minifier installed; brotli numbers are the live
  host's, minified sizes are estimates).
- `tools/check_skills.mjs` (needs Node).
- Active play for most games (measured at their opening state; only the snowball fight was driven into play).
  Heavier late-game moments may exceed the table.
- Texture leak in the snowball fight (expected from PERF-09, not measured), and the cause of the STATE.md
  low-tier regression.
- Porch decoration cost per house (matters for 10 lots), time-of-day/aurora extremes, Santa fly-over, squall
  weather, ultra tier on a real GPU.
- WebGPU availability on the target devices, and the exact list of three.js breaking changes since r128
  (stated from memory; confirm against the migration guide for the pinned release).
- The dev copy's boot with the neural voice (sizes read from disk only).
- Network behaviour under throttling and packet loss (no service worker exists to test yet).

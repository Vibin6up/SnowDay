# Workstream M: Multiplayer, neighborhoods and playing together

Sources: `12-multiplayer-neighborhoods.md` (all), `04-games-action.md` GA-60 to GA-67 and the snowball findings they
rest on, `02-character-wearables.md` CHAR-27 to CHAR-30 and CHAR-P3, `01-architecture-performance.md` PERF-08 and
PERF-16. "F12", "F04", "F02", "F01" below mean those files. Sibling plan files did not exist when this was written, so
dependencies on other workstreams are named by finding ID, not by package number.

## Goal
A child signs in and sees a street of ten classmates' decorated houses, whether or not those classmates are online.
When they are online, they walk, ride, wave and play beside each other smoothly on a 4 GB Chromebook. Everything shared
is kind by construction: no chat, no blocking, no rankings, no racing for rewards, a clearly marked teacher. The
snowball fight for 2-4 children has no winner and turns right answers into more play. If the live server is down, no
child loses a game, a coin or their street: they just stop seeing each other move.

## Milestones (each ships and is tested on its own)
| Milestone | Packages | A child or teacher gets | How it is tested | **When the relay is down** |
|---|---|---|---|---|
| **A. Street ready** (S1-S3, no network) | M-01, M-03 to M-08 | Ten proper house lots; test street with pretend classmates | Scripted neighbors in one browser, draw-call and script budgets, first three-Chromebook reading | Nothing uses a relay. The game is single-player with friendly scenery houses |
| **B. Neighbors' houses** (S5) | M-09 to M-11 | Pick a lot, move house, walk any class street, see every house and hear its jingle on its porch, neighbors offline | Fixture data, cache-only reload, claim race | No difference. Houses come from the website's database and the device cache. **This is also the permanent fallback for every later milestone ("ghost street")** |
| **C. Presence** (S5) | M-02 (S2), M-12 to M-15 | Classmates walking around live | Two browsers on one relay; 50- and 200-bot swarm | Milestone B. No live kids, every game playable |
| **D. Visiting and staying connected** (S5) | M-16, M-17 | Live visits to other streets; Wi-Fi blips are invisible | Kill the relay, refuse WebSockets, fill a street | The game retries quietly in the background. The street picker still works, without "who is here" portraits; visits show the houses only. If only WebSockets are blocked, a slower live mode is used |
| **E. Friendly signals** (S5) | M-18 to M-22 | Emotes, waves, high fives, doorbell, stickers, teacher with a badge | Two browsers plus a staff browser | Emotes play for the child only; wave, high five, follow and doorbell are hidden. **Stickers still work** (saved by the website). A teacher can still walk the streets but meets nobody. "Eyes up" reaches children by the slower normal sync (up to about 10 s in an open class session, otherwise up to about 30 s, or 2 min for an idle child) |
| **F. Shared moments** (S5) | M-23, M-24, M-25 | One Santa and one squall for the whole street; class events | Same sleigh position in two browsers; one grant each | Santa and squalls run on each child's own device under the same coin rules. Class events are unavailable and the dashboard says so |
| **G. Snowball fight together** (S6) | M-26 to M-32 | 2-4 player match, waiting mini-game | 2, 3 and 4 browsers with added delay; relay killed mid-match | "Play with friends" is hidden; solo play is unchanged. A match in progress carries on for each child with snow buddies and is paid once |
| **H. Co-op activities** (S6) | M-33 to M-39 | Tree, gifts, meadow, skating, cocoa, jam, blizzard | Per package | Tree and mailbox gifts still work. Hat sharing and the meadow are hidden. Skate, Cocoa and Jam open in their solo form. Class Blizzard cannot start live; one already running continues on each device and the projector refreshes every 10 s from the website |
| **I. Bigger streets** (S6, only if measured) | M-40 | 15 or 20 houses on one map | Three Chromebooks at 16 present | As milestone B, with more houses |

Feature flags (PLAT-93): `neighborhoods = off / saved / live`, `mp_snowball`, plus one on/off flag per milestone H
activity. `saved` is milestone B, so going back from live to safe is a setting, not a release.

## Work packages

### M-01 Live-play module and the test street with pretend classmates
- Stage: S1
- Covers: MP-10, MP-50 (shell and `loop` transport), MP-02, ARCH-10 (module boundary), D18
- What changes:
  - New `js/net/proto.js` (message tables shared by game and server) and a connection module that outlives
    `Town.exit()` and keeps the roster (F12 MP-50).
  - **Name it `SD.Live`, not `SD.Net`:** file 11 already uses `SD.Net` for sign-in and sync (PLAT-68).
  - `loop` transport: an in-page fake server with scripted neighbors (walk, ride, emote, enter games). Replaces
    `fakeRemotes`; chosen with `?rt=loop` (localhost and staging, or a signed-in owner on the live site).
  - Fix the texture leak: dispose the tag's `material.map` and each remote kid's face texture (F12 MP-02).
  - Publish multiplayer lines for the on-device readout: people present, avatars by level, houses by level.
- Files touched: `js/net/` (new), `js/world/town.js`, `js/main.js`
- Depends on: module conversion (ARCH-01); on-device readout (file 01)
- Size: 8 h, Opus
- Done when: `?rt=loop` shows 10 moving neighbors with no server; five add/remove cycles return texture and geometry
  counts to the start (today 39 → 51 → 75 textures after two cycles)

### M-02 School-network probe and the small server
- Stage: S2 (piggybacks on the first classroom sign-in test, from Jan 4, 2027)
- Covers: MP-23, MP-24, part of MP-41, D1, D2, D31
- What changes:
  - Set up the small server: Ubuntu LTS, Caddy with automatic certificates, firewall (22 with keys only, 80, 443),
    automatic updates (F12 MP-41). Host name `rt.6uplabs.com`, port 443, TCP only.
  - A 30-line echo service (WebSocket and plain HTTPS) with no accounts and no stored data.
  - A teacher-only "Network check" page: tries WebSocket and HTTPS for two minutes and shows a big green / yellow /
    red result with round-trip time.
  - One line for the school IT sheet (PLAT-85): allow `*.6uplabs.com` on 443, including WebSockets.
- Files touched: `server/rt/` (new), one static page
- Depends on: **owner action: order the server**; DNS record
- Size: 4 h, Sonnet
- Done when: the page is green from home, and Michael has a result from one school Chromebook on the school network

### M-03 Ten house lots built from data
- Stage: S3
- Covers: MP-06, MP-60, MP-62, ARCH-10 (`lots[]`), D15, D24, D49 (drawing the tier), C3
- What changes:
  - Replace the constants `HOME`, `PLACES.home`, `HOME_SPOTS` and the single porch anchor with one `Lot` object per
    lot in local coordinates through `houseWorld` (`town.js:67`). "My home" becomes `lots[myLot]`.
  - `lotLayout(n)` returns positions. Ten uniform lots on the crescent at a 17.5 m pitch; starting coordinates in F12
    MP-60. The two south cottages become scenery. Today there are 9 lots.
  - Each lot draws from a record: house tier (0-5 of the D49 ladder), colour, porch, name plate. Footprint and
    collision are the same for every tier.
  - Empty lots: one instanced fenced plot with a "This lot is free!" sign.
  - Lodge sign ("Rainwater Lodge" or "Room N Lodge") and street sign text come from class data.
  - Intro walk, Frosty, mailbox, bell and yard obstacles move into lot coordinates.
  - Not signed in: the child is on lot 4 and the other nine are friendly scenery houses.
  - **(D74)** Lot positions come from the town layout file (W-38), ten lots in each of the three layouts; do not build fixed positions.
  - **(D92, D96)** The lot record also holds roof and theme.
- Files touched: `js/world/town.js` (or its successor modules), town asset kit
- Depends on: town module split (ARCH-02), house models (ART-11, VIS-19), house tiers (TOWN-22)
- Size: 24 h, Opus
- Done when: a fixture with ten different porches renders on ten lots; the front-door intro works on lots 0, 4 and 9;
  every door and game entrance is reachable on foot, by ride and by wheelchair; screenshots from the square show all doors

### M-04 Classmates in town: smooth movement and safe behaviour
- Stage: S3 (seen only through the test street until S5)
- Covers: MP-01, MP-05, MP-11, MP-34, MP-51, MP-55, CHAR-28 (remote build queue), CHAR-30 (use of appearance grade), PERF-08 item 4, D19-D21
- What changes:
  - New town calls: `remoteAdd`, `remoteSample`, `remoteEmote`, `remoteStatus`, `remoteLook`, `remoteRemove` (F12
    MP-51); the old three stay as thin wrappers.
  - Remotes are drawn 150 ms in the past, interpolated; up to 400 ms of dead reckoning; hop-and-burst past 8 m.
  - No pathfinding or obstacle tests for remotes. Step cycle driven by real speed, so feet match the ground.
  - Build queue: a one-draw snow-kid placeholder first, then at most one avatar build per frame and only when the
    last frame's script was under 8 ms; geometry cached by look.
  - Kids pass through each other. Visual nudge only: radius 0.9 m, at 10 Hz, off within 3 m of any door.
  - Size and proportions come only from `appearanceGrade`, never from the question grade.
  - Interim limits if M-05 is late: 2 full kids, 6 simple kids, the rest simple figures.
- Files touched: `js/world/town.js`, `js/net/`, `js/world/kid.js`
- Depends on: M-01; appearance grade field (CHAR-30, DASH-04)
- Size: 20 h, Opus
- Done when: 10 test neighbors on interim avatars add at most about 5 ms of script at 4x throttle (today +14.5 ms); a
  reindeer rider at 21.5 m/s does not rubber-band; no single avatar build blocks a frame for over 16 ms at 4x

### M-05 One-draw classmates: near, mid and billboard levels
- Stage: S3
- Covers: MP-04, MP-52, CHAR-27, CHAR-P3, PERF-08 items 1, 2 and 5, D15, D20
- What changes:
  - Built on the new avatar assembler (ART-04): one GPU-skinned mesh and one material per kid, face from a shared
    atlas (256x192 tiles). This package owns the remote levels; the assembler and local kid belong to characters/art.
  - Level by height on screen, with 15% hysteresis: near over 90 px, mid 40-90 px, billboard under 40 px (F12 MP-52).
  - Caps by quality tier for near / mid: 1 / 4, 3 / 7, 4 / the rest. Everyone beyond a cap is a billboard.
  - Pose rates: every frame, 20 Hz, 10 Hz.
  - Seated and mobility-aid versions at **every** level, including the billboard.
  - Whole-multiplayer budget on the lowest tier: at most 40 draw calls, 60,000 triangles, 2 ms of script at 4x, 12 MB
    of textures.
- Files touched: avatar assembler package, `js/world/town.js`
- Depends on: ART-04, CHAR-35 (one shared material), CHAR-P2 (poses), CHAR-28 cache
- Size: 24 h, Fable
- Done when: 13 remotes on the lowest tier add about 14 draw calls and 10,000 triangles (today 10 add 47-51 calls);
  a wheelchair user is recognisable at all three levels in a contact sheet

### M-06 Readable name tags
- Stage: S3
- Covers: MP-03, MP-53, PERF-08 item 3, D4
- What changes:
  - One shared texture and one instanced draw for all tags.
  - Shown within 25 m, text 14-22 px high, at most 6 / 8 / 10 by quality tier; others show a coloured dot.
  - Overlap pass every 100 ms: move up one row (two at most), otherwise become a dot. Anchored to that kid's head.
  - Teacher tag: gold border and apple. Hidden in games, question breaks and while a card or the map is open.
  - Large-print and high-contrast settings scale tags by 1.3 with a solid background.
- Files touched: `js/world/town.js`, new tag module
- Depends on: M-04; design tokens (UI-10)
- Size: 7 h, Opus
- Done when: a crowd of 30 test neighbors shows no overlapping tags and tags cost one draw call

### M-07 Ten decorated houses at the cost of one
- Stage: S3
- Covers: MP-07, MP-68, TOWN-21 (readability at distance, shared with world art), D35
- What changes:
  - `buildPorch(lot, porch)` for any lot, with three levels (F12 MP-68): full (at most 2 / 3 / 4 houses by tier,
    under 22 m), street (22-60 m, all houses share two meshes), far (over 60 m, up to 12 glowing dots per house).
  - The child's own house always gets full detail within 40 m.
  - Lights are glow shapes with shader twinkle, never real lights. Bulbs per string: 60 / 30 / 12.
  - One house built per frame, nearest first. If one porch takes over 8 ms at 4x, split it.
  - Street and far versions exported offline by the Blender pipeline for every decoration.
  - **(D77)** On the weakest Chromebooks a house beyond about 60 m may be a coloured block with lights.
- Files touched: `js/world/town.js` porch code, decoration assets
- Depends on: M-03; decoration models (ART-11)
- Size: 20 h, Opus
- Done when: ten fully decorated houses cost about 14 draw calls and at most 40,000 triangles on the lowest tier (built
  today's way: about 100 calls)

### M-08 Split the snowball game into rules, picture and controls
- Stage: S3 (improves the solo game now; multiplayer needs it later)
- Covers: GA-62 (first step), PERF-16 (round clocks); carries GA-02, GA-03, GA-17, GA-18, GA-19, GA-31, GA-32
- What changes:
  - Three modules: rules (state, throws, walls, phases), view, input. AI rivals sit behind the same interface a remote
    child will use. Throws are records (id, time, start, target, type), as `spawnBall` nearly does already.
  - Phase clocks run on wall time, not clamped frame time.
  - Keep the agreed solo fixes working through the split: pay as earned, no key capture while a question is open,
    Space throws at the aim point, blocked balls charge the Mega Ball, blue-rimmed snowballs. The games workstream
    owns those values; do both in one edit if timing allows.
  - Solo bonus uses the same formula as multiplayer (M-28).
  - Keep the `SD_SNOW_TEST` autoplay hook.
- Files touched: `js/games/snowball.js` → a small folder
- Depends on: ARCH-01; games workstream (agree who edits `snowball.js` first)
- Size: 20 h, Opus
- Done when: a recorded solo match replays to identical hits from its event list; a 60 s round lasts 60 s (±0.1) at 4x
  throttle; the rules module runs with no graphics loaded

### M-09 Neighbors' houses from the database (ghost street)
- Stage: S5 (first milestone; `neighborhoods = saved`)
- Covers: MP-67, MP-120 (ghost street part), D49, C3
- What changes:
  - On entering a street, fetch `GET /neighborhoods/{nid}` (about 9 kB for ten lots) and build all houses from it.
  - Cache the reply per neighborhood on the device; draw from cache at once, then revalidate (ETag). Without a relay,
    recheck every 5 minutes in town.
  - Same house whether the owner is online or not; warm windows and chimney smoke when online (from M-13), a soft
    night-light when not. Display name on the mailbox plate.
  - Reply must also carry house tier, house colour, and later the tree state (M-33).
- Files touched: `js/net/`, `js/world/town.js`; API in file 11's scope
- Depends on: M-03, M-07; PLAT-57 item 10, PLAT-62, PLAT-95 M7
- Size: 14 h, Opus
- Done when: a ten-house fixture draws within budget; with the network removed, a reload still shows the street from
  cache; with no cache, the scenery town appears

### M-10 Choosing a lot, moving house and the street picker
- Stage: S5
- Covers: MP-63, MP-64, MP-65, MP-66 (picker without live portraits), D15, D16, D17
- What changes:
  - Picker card per street: name, picture, ten lot dots, first names of residents, free count. Suggests the
    lowest-numbered street with room. "Surprise me" option. Skipped if the teacher has already placed the child.
  - Someone else took the lot (`409`): refresh and say "Someone just picked that one".
  - Front door card: Decorate / Move house (and the house ladder, D49). Move confirms, plays a 3 s sleigh scene and
    starts the 60-minute wait on the server clock ("Your moving sleigh is resting · 23 min").
  - Decorations, house tier, colour, jingle and stickers move with the child.
  - When the last lot is taken a new street opens and shows a "New!" ribbon.
  - Sleigh Stop shelter in town and a Streets button on the map. Visiting has no wait. A Home button stays on screen.
  - **(D75)** At most one move an hour, only into an open lot; a teacher's move is free and does not start the hour.
  - **(D74)** A house keeps its lot number if the teacher changes the layout.
- Files touched: new picker UI, door card, `js/world/town.js`
- Depends on: M-09; PLAT-62 endpoints; UI components (UI-10); DASH-15 for teacher placement
- Size: 16 h, Opus
- Done when: two browsers claiming one lot give one winner and one clean retry; a second move within the hour is
  refused by the server; a teacher placement ignores the wait

### M-11 A neighbor's jingle on a neighbor's porch
- Stage: S5
- Covers: MP-08, MP-69 (overridden in part), D52
- What changes:
  - The jingle player takes any lot. It plays **only while the child stands on that porch** and fades out on leaving.
    Because only one porch can be stood on, only one tune can ever play.
  - No street-wide or gate-radius playback, and no panning.
  - Silent floating notes over a house that has a jingle, and a plate reading "♪ Ava's jingle", so it is
    discoverable from the road and works with the sound off.
  - Silent under questions, cards, read-aloud and Eyes up. Child choice: everyone's / mine only / off. Class switch.
  - **(D82)** Keep the small floating notes over a house with a tune, visible from the road (this replaces the part of ruling R15 that dropped them). The tune plays only on the porch.
- Files touched: `js/world/town.js`, `js/core/audio.js`
- Depends on: M-09; jingle format and server check (AUD-10, AUD-31, AUD-33)
- Size: 6 h, Sonnet
- Done when: walking the whole street on the road plays no jingle; stepping onto each porch plays that owner's within
  0.5 s; read-aloud is never talked over

### M-12 The live relay server
- Stage: S5
- Covers: MP-20, MP-22, MP-30, MP-31, MP-32, MP-33, MP-38, MP-39, MP-40, MP-41, MP-P1, MP-P3, D1, D2, D15
- What changes:
  - `server/rt/` in the public repo, Node LTS, one dependency (`ws`): sockets, rooms, events, fallback, matches.
  - Rooms per neighborhood; signed 60-second single-use tickets (Ed25519, public key only on the box); 10-minute
    refresh; kick call. **Names never reach the relay.**
  - Small binary messages (F12 MP-32), one batched update per street 10 times a second. No physics on the server.
  - Rate limits, bounds and speed checks; it declines to relay rather than correcting anyone (F12 MP-38).
  - No message can carry text, sound or a picture; a unit test enforces it.
  - Logs without names or IP addresses, 14 days. Health check for the uptime monitor.
  - Updates outside school hours; children reconnect by themselves.
- Files touched: `server/rt/`, `js/net/proto.js`, deploy script
- Depends on: M-02; PLAT-12 with the six small changes in F12 MP-31; Node installed on the dev machine
- Size: 28 h, Opus (Fable review of protocol and ticket handling)
- Done when: forged, expired and replayed tickets are refused; the no-text test passes; two local browsers exchange
  positions; no secret or address appears in the repo or logs

### M-13 Seeing classmates live
- Stage: S5 (`neighborhoods = live`)
- Covers: MP-50 (WebSocket transport), MP-54 (footprints), MP-33 (client side), PERF-08, C3
- What changes:
  - WebSocket transport in `SD.Live`: hello with ticket, roster, position at most 10 times a second and only on change.
  - Names and looks come from `GET /me/class/people`; an outfit or porch change tells neighbors to refetch.
  - Arrive with a snow-puff; leave with a wave; time-outs fade.
  - Shared footprints for classmates: 192 prints, one draw call; wheel tracks and runner tracks by shape.
  - Class flag off or not signed in: never connects, and the town is exactly the single-player one.
- Files touched: `js/net/`, `js/main.js`, `js/world/town.js`
- Depends on: M-04, M-06, M-09, M-12
- Size: 16 h, Opus
- Done when: two browsers agree on each other's position within 0.5 m one second after stopping; an outfit change
  appears on the other screen within 5 s

### M-14 Where is everyone? Activity bubbles and friends on the map
- Stage: S5
- Covers: MP-56, MP-12, D25
- What changes:
  - A classmate entering a game hops and fades; a bubble over that entrance shows up to four faces, then "+2".
  - Faces at each place on the map and dots for walkers ("find my friend").
  - Closet opened anywhere: a little changing tent. Decorating: hammer icon. Away: sitting with 💤.
  - The Brain Boost invitation lists where neighbors are playing. Snowball-lobby waiting does not count as town time.
  - Never shown: that someone is in a question break, a refresher, or has calm or untimed settings.
- Files touched: `js/world/town.js`, map overlay, Brain Boost card
- Depends on: M-13; Brain Boost redesign (LOOP-04)
- Size: 8 h, Opus
- Done when: a screenshot with six neighbors in three games shows three correct bubbles, one draw call each

### M-15 Load test with pretend children
- Stage: S5
- Covers: MP-42, MP-22, D2
- What changes:
  - `tools/swarm.js`: bots that walk, emote, enter games, switch street and drop out.
  - Stages: 50 in 5 streets, 200 in 20, 1,000 in 100, one street of 31, 8-hour soak, kill-the-server, blocked
    WebSockets. Pass numbers in F12 MP-42.
  - A `--lag` / `--jitter` option on the relay for delay tests.
- Files touched: `server/rt/tools/`
- Depends on: M-12
- Size: 10 h, Sonnet
- Done when: 50 bots for 30 minutes give end-to-end p95 under 250 ms and under 10% CPU on the real server; after a
  kill, every bot is back within 60 s

### M-16 Staying connected, and failing quietly
- Stage: S5
- Covers: MP-21, MP-35, MP-36, MP-120, MP-121, MP-122
- What changes:
  - Reconnect waits of 1 s up to 60 s with jitter. Back within 30 s: same place, neighbors saw only a pause.
  - No input for 60 s in town: sits down with 💤. Ten minutes away: disconnect politely.
  - Slower HTTPS mode when WebSockets are blocked (5 updates a second; everything except live matches and M-35 to
    M-38), chosen automatically; retries WebSocket every 5 minutes.
  - One small chip: "🟢 4 neighbors here" or "⚪ Finding your neighbors…" after 5 s. No error words, no pop-ups.
  - Owner emergency switch from live to saved.
  - Automated checks for every row of the failure table (F12 MP-120).
- Files touched: `js/net/`, `server/rt/poll.js`, HUD chip
- Depends on: M-13; PLAT-93
- Size: 18 h, Opus
- Done when: killing the relay under two browsers returns both to the same places; with WebSockets refused both see
  each other within 10 s; with everything blocked, all nine games still play

### M-17 Live visiting between streets
- Stage: S5
- Covers: MP-66 (live part), MP-30 (street limit), MP-P2, D16
- What changes:
  - Picker cards show portraits of who is on each street now, and the line "🍎 Your teacher can see who is playing
    and where".
  - Travel is a 2-3 s sleigh ride that hides loading; the same connection switches streets.
  - A full street says "This street is full right now". Residents and teachers always get in.
  - On a visited street everything works except decorating.
- Files touched: street picker, `js/net/`
- Depends on: M-10, M-13, M-16
- Size: 8 h, Opus
- Done when: a visitor is refused at the limit while a resident is let in; a round trip to another street and home
  leaves texture counts flat

### M-18 Emotes, waves, high fives and follow
- Stage: S5
- Covers: MP-13, MP-80, MP-81, MP-83, D45 (no throwing outside the meadow)
- What changes:
  - The 13 existing emotes travel; `oops` and `sad` never do. One per 1.5 s; the same one three times rests 5 s.
  - Two children doing the same emote together get a shared sparkle.
  - Tapping a neighbor opens three buttons: Wave, High five, Follow. An unanswered high five becomes a wave.
  - Follow walks behind a friend and offers the game they enter. The friend can choose "No thanks" (5-minute rest).
  - At most two emote sounds at once. No coins for any of it.
- Files touched: `js/world/town.js`, action wheel UI, `js/net/`
- Depends on: M-13
- Size: 14 h, Opus
- Done when: an emote shows on the other screen within 300 ms; a muted child's emote plays only for them; the wheel
  works by touch, trackpad and keyboard

### M-19 Doorbell and house stickers
- Stage: S5
- Covers: MP-70, MP-85, GC-47 (merged for houses), D42
- What changes:
  - Mailbox: leave one of four stickers (snowflake, star, tree, snowman). No negative choice. One per giver per house
    per day; none on your own house.
  - **The owner sees who left each one**, in a sticker book, with the mailbox flag up. Nobody else sees counts.
  - "Be a good neighbor" goal points at a house with the fewest recent stickers, so nobody is left out.
  - Stickers add a little porch sparkle and never pay coins.
  - Doorbell heard within 20 m; an owner in town gets "Leo rang your bell!" and Wave back. One ring per 20 s.
  - Tapping someone else's yard spot explains kindly that it is theirs.
- Files touched: mailbox UI, sticker book, `house_stickers` table and two endpoints (file 11)
- Depends on: M-09 (stickers work without a relay), M-13 for the doorbell
- Size: 10 h, Opus
- Done when: a second sticker the same day is refused by the server; an offline owner sees the giver's name next time

### M-20 The teacher in the world and live class controls
- Stage: S5
- Covers: MP-37, MP-43, MP-58, D17, D41
- What changes:
  - Teacher avatar: adult-sized, staff scarf, gold tag with an apple, no house, not counted in the street limit.
    **Always visible.** The "owl" and invisible options are dropped.
  - Children hear a chime and see "Your teacher is here 🍎" once.
  - Tap a child: Eyes up, Send home, Mute emotes. Picker: Gather everyone.
  - Relay side of the dashboard's Eyes up / release / mute / send home / gather / remove, signed and audited by the
    website. Eyes up auto-releases after 10 minutes.
  - Live "who is online, where" feed for the dashboard; a sync-based fallback, labelled as slower.
- Files touched: `server/rt/events.js`, `js/world/town.js`, dashboard live list
- Depends on: M-12, M-13; DASH-14, DASH-15, PLAT-12
- Size: 18 h, Opus
- Done when: Eyes up freezes both test browsers in under 2 s and releases; a muted child is not told; a staff visitor
  is visible on every client

### M-21 Kindness and safety checks
- Stage: S5
- Covers: MP-39, MP-55, MP-88, MP-89, MP-122, C3 (no chat)
- What changes:
  - Automated checks: no text path, no name from a browser, no question level or correctness in any live message, no
    ranking on any student screen.
  - Per-student social setting: on / quiet / solo. Solo is the ghost street and looks the same to everyone.
  - "Raise hand" button lights the child's row on the dashboard, with no message.
  - A one-page safeguard list for parents and the district, from the table in F12 MP-89.
- Files touched: tests, settings, HUD button
- Depends on: M-18, M-19, M-20; pet names chosen from a list (TOWN-32)
- Size: 8 h, Opus
- Done when: every row of F12 MP-89 has a passing test or a named manual check

### M-22 Classmates' rides, pets and trails
- Stage: S5
- Covers: MP-59, MP-54 (trails), CHAR-27 (ride cost), D20
- What changes:
  - Simplified rides at three levels (near 2 calls and 2,500 triangles; mid 1 call and 400; billboard), including the
    adapted rides for wheelchair users.
  - Pets beside near classmates only: 1 / 3 / 6 by quality tier. Paid trails on near classmates from one shared pool.
  - What a child owns comes from the website, never from their browser.
- Files touched: ride and pet assets, `js/world/town.js`
- Depends on: M-05, ART-09, ART-10
- Size: 10 h, Opus
- Done when: a street of riders with pets stays inside the M-05 budget

### M-23 One Santa and one snow squall for the whole street
- Stage: S5
- Covers: MP-09, MP-44, MP-84 (overridden in part), D51, LOOP-12 (shared part)
- What changes:
  - The relay sends an event (kind, seed, start time); every device draws the same sleigh on the same path.
  - Timing per street: **at least 10 minutes between flights plus a random 0-4 minutes.** The website also enforces 10
    minutes per child, so switching streets cannot find extra Santas.
  - **Each child has their own sack: 5 coins for catching it, then a bonus question at their own level for 20 more.**
    A wrong answer keeps the 5. The shared "open it together" present from F12 is dropped.
  - Presents wait 2 minutes at the fixed clearings (D77); W-05's rule for a child inside a game still applies.
  - Claims go through the website with a signed event token and can pay only once.
  - Squall: same clock; everyone shelters together; pay per the economy plan. Golden snowflakes stay personal.
  - Teacher off-switch.
  - **(D70)** 3 presents fall, spread out; each child takes any one and the other two vanish for that child only.
  - **(D77)** Three fixed present clearings per layout; presents wait 2 minutes.
  - **(D78)** At most 4 paid visits a day. With Santa off, a mail plane drops supply packages under the same rules, with no holiday look or words.
- Files touched: `server/rt/events.js`, Santa code in `js/world/town.js`, claim endpoint (file 11)
- Depends on: M-13; server wallet (PLAT-56); solo Santa rules (economy workstream)
- Size: 14 h, Opus
- Done when: two browsers show the sleigh at the same spot at the same server time; each child is paid once; a repeat
  claim, or a claim on another street within 10 minutes, is refused

### M-24 Class events a teacher can start
- Stage: S5
- Covers: MP-87, DASH-14 (events)
- What changes:
  - From the dashboard, at the same moment on every street of the class: aurora night, lantern walk, group snowman
    (shared scenery), "everyone to a game" arrow, class goal ribbon with fireworks. The tree lighting joins in M-33.
  - Goals show only a shared total, never who added what.
  - A teacher-started Santa visit follows the same 10-minute, 25-coin rule per child.
- Files touched: `server/rt/events.js`, town scenery, dashboard buttons
- Depends on: M-23, M-20
- Size: 10 h, Opus
- Done when: one click starts the event on two streets within 1 s of each other; late joiners see it in progress

### M-25 Three-Chromebook test and classroom pilot
- Stage: S5 (first partial run in S3 with M-01's pretend classmates)
- Covers: MP-M7, MP-52, D15, D18, D35
- What changes:
  - The 14-step script in F12 MP-M7, with step 7 changed to "a jingle plays only on its porch" (D52) and steps 10-12
    moved to M-32.
  - A printable checklist and an Export button for the readings.
  - Set the site's default lots and street limit from the results.
  - Then one class with a second adult watching the dashboard.
- Files touched: checklist page, server settings
- Depends on: M-13, M-15, M-16; **owner: three Chromebooks, one class**
- Size: 8 h, Sonnet (plus owner time)
- Done when: the weakest Chromebook holds an average of 30 fps with 10 present and no frame over 100 ms; the pilot
  log records reconnects and how many children needed the slower mode

### M-26 Match framework and the snowball lobby
- Stage: S6
- Covers: GA-64, MP-57 (fence banner only), MP-100, MP-110, D46, C4
- What changes:
  - Reusable layer (F12 MP-110): lobby, roster, server phase clock with pause, "collect one result each and combine",
    drop-out handling, result to the website. Later co-op games plug into it.
  - Four glowing spots by the arena. Starts at once with 4; or when at least 2 are in and all are ready; or 20 s after
    the second child (a newcomer sets it to 10 s).
  - Faces on a board above the field; "Ava wants a snowball fight!" with Join, one notice per child per 3 minutes.
  - Alone for 30 s: offer snow buddies or keep waiting. Waiting children can play M-29.
  - "Play" (solo) is always there. No invitations, no team picking, nobody can remove anybody.
  - Children at the fence see a banner and snow flying, and their cheers reach the players.
- Files touched: `server/rt/match.js`, `js/net/session.js`, arena entrance
- Depends on: M-08, M-16
- Size: 18 h, Opus
- Done when: 2, 3 and 4 browsers form a match by each start rule; a fifth child waits for the next one

### M-27 The fight itself for 2, 3 and 4 children
- Stage: S6
- Covers: GA-60, GA-61, GA-62, MP-101, MP-102, MP-103, MP-104, MP-P4, PERF-16, C4
- What changes (this is the single reconciled design; choices are listed under Conflicts):
  - Build 20 s, round 1 **60 s**, question break, bonus round, 10 s together ending. About 4.5 minutes.
  - Two friendly sides dealt at random. Three bodies per fort, snow buddies fill the gaps. Everyone sees their own
    fort in front. Any child in Calm Mode makes the whole match co-op against buddies who never throw.
  - Every clock is the server's.
  - Thrower owns the throw (one small message; each screen computes the arc). **The child who is hit decides the hit**,
    so nobody is hit after ducking. The thrower's puff shows at once.
  - Walls belong to the defending fort; a teammate cannot damage them. Buddies are run by one child's browser and
    handed over if that child leaves.
  - Scarf colour plus a shape on each hat for colour-blind players.
- Files touched: snowball modules, `server/rt/match.js`
- Depends on: M-05, M-08, M-26
- Size: 28 h, Fable
- Done when: with 250 ms delay and 80 ms jitter, hits register and no child is hit while ducking on their own screen;
  phase changes agree within 100 ms across four browsers, one at 4x throttle

### M-28 Question break and bonus round
- Stage: S6
- Covers: GA-60 (steps 4-5), MP-105, MP-106, D26, D29, D39, D40
- What changes:
  - Each child answers their own questions at their own hidden level with the normal card, read-aloud and workspace.
    Every player in a match gets the same number (class setting; suggest 4).
  - **Pooled time: 30 s x the number of questions.** No clock until the last 20 s, then a calm "Last one: finish this
    question". No new question in the last 10 s. Unanswered counts as not correct (except Untimed, D91).
  - The break ends the moment everyone is done.
  - **Bonus = average share correct x 120 s, never under 20 s.** Right first try counts 1, right on the retry counts
    half (D91).
  - Only the length is announced, rounded to 5 s. Others never see who was right, or who is slow.
  - The child's own card shows their right answers adding bonus time for everyone.
  - **(D91)** An Untimed child's unreached questions are left out of the average; second-try right answers count half (fixed, not a setting).
- Files touched: snowball flow, question card end-cleanly hook, `server/rt/match.js`
- Depends on: M-27; question card and retry (QUX-01, WB-01)
- Size: 14 h, Opus
- Done when: scripted answers give the exact length (all wrong 20 s; half right 60 s; all right 120 s); with 4
  questions a stalled child ends the break at 120 s

### M-29 Waiting mini-game: a silly snowflake catcher
- Stage: S6
- Covers: MP-105 (runner replaced), D29, D46
- What changes:
  - Our own original design. The child's character slides left and right by itself with their tongue out; **one tap (or
    Space) flips direction**. Catch snowflakes; dodge silly things such as falling mittens, pine cones and a snow plop
    from a cheeky bird.
  - No game over: a plop gives a snow hat and a wobble. It gets gently busier for a minute or two.
  - Plays in the lobby and after finishing the question break early; closes the instant everyone is ready.
  - No coins, no scores shown to others. Flakes caught become the child's confetti at the start of the bonus round.
  - A small light 2D panel with nothing to download, so it can be reused anywhere children wait.
  - Guard against rushing: if the pilot shows it, open the game 10 s after the last answer.
- Files touched: new small module
- Depends on: M-26 (hooks only; can be built alone)
- Size: 10 h, Opus
- Done when: playable by touch, trackpad, Space and a single switch; closes within 100 ms of the ready signal; a new
  player understands it in 5 seconds without reading

### M-30 Leaving, lost connections and fair play
- Stage: S6
- Covers: GA-63, GA-65, GA-66, MP-107, MP-108, D20, D21
- What changes:
  - Silent for 1.5 s: the kid ducks. 5 s: a buddy steps in. The seat is held for 60 s with the same wall and coins.
  - Leaving during the break takes that child out of the average. One child left: the match becomes the solo game.
  - Eyes up pauses the whole match and resumes with 3-2-1.
  - No touch for 20 s: "Still there?"; 40 s: a buddy plays until they tap.
  - Same target size for every body and mobility aid. Aim help by appearance grade: 1.2 / 0.8 / 0.5 m, with a quiet
    self-adjustment.
  - Three hits in 6 s gives a 4 s snow shield. Buddies aim at whoever was hit longest ago.
  - Emotes in a match: one per 3 s. The teacher can remove a child from a match.
- Files touched: snowball modules, `server/rt/match.js`
- Depends on: M-27, M-28
- Size: 14 h, Opus
- Done when: dropping any one of four browsers in every phase still ends in results for all, each paid once

### M-31 Coins, stars and the together ending
- Stage: S6
- Covers: GA-67, MP-109, GA-16 (same rule), C4, D39
- What changes:
  - Same rule for every child and both sides (ECO-07): 2 coins per right answer, retry at the shared reduced rate, 1
    per 10 hits up to 3, 8 for finishing. No extra for the side with more hits.
  - Stars from the child's own answers; a "Sharp thrower" ribbon for hits; a "Snow pals" sticker for playing together.
  - Results: everyone on one field, group pose, "Together you landed 37 snowballs", your own coins and stars. No
    winner, no per-child numbers. "Play again together" button.
  - The website pays from its own answer log, once per match and child, whichever path reports first.
- Files touched: results card, match-result endpoint (file 11)
- Depends on: M-28; PLAT-12 step 5, PLAT-56
- Size: 8 h, Opus
- Done when: a repeated or forged result pays nothing extra; both sides with equal answers and hits earn the same

### M-32 Snowball match test pass
- Stage: S6
- Covers: MP-M6 tests, MP-M7 steps 10-12, D18
- What changes:
  - Automated 2, 3 and 4 browser matches with autoplay, delay, message loss and one slow machine.
  - Relay killed in each phase.
  - Three real Chromebooks: phase clocks side by side, a very slow answerer, the relay stopped mid-round.
- Files touched: test scripts
- Depends on: M-26 to M-31; **owner: three Chromebooks**
- Size: 8 h, Sonnet
- Done when: 20 automated matches in a row finish with correct pay; Chromebook clocks agree within a quarter second

### M-33 The Neighborhood Tree
- Stage: S6 (needs no relay, so it can ship first in S6)
- Covers: MP-86 (overridden in part), D48
- What changes:
  - The plaza tree belongs to the street. **Every correct answer by a resident adds a light**, in any game.
  - Full tree: a small gift for every resident and a light show, then a fresh tree. Size scales with the number of
    residents, so a street of three can fill theirs.
  - No list of who added what. Visitors see it; residents grow it.
  - Counted by the website; a neighbor's tree refreshes after each finished game. Teacher "tree lighting" event.
- Files touched: town tree, street reply (file 11), economy value for the gift
- Depends on: M-09; answer events (PLAT-58); M-24 for the event
- Size: 12 h, Opus
- Done when: five correct answers in one browser add five lights in the other; a full tree pays each resident once

### M-34 Gifts between students and sharing the founder hat
- Stage: S6
- Covers: D44, D38, C3
- What changes:
  - **(D93, D95)** At a classmate's mailbox, even when they are offline: give 5 of your own coins, or buy them a new
    small cosmetic at shop price. It arrives gift-wrapped with your name; your own things stay yours.
  - **(D93)** One coin gift per classmate per week; 2 item gifts per week; checked by the website; resets Saturday night.
  - **Class switch**, on by default; the teacher can turn it off (D93).
  - Only items the friend does not have; no pets or vehicles. No "ask for a gift" button, no trades; never called a tip.
  - Founder hat: standing near a friend without one shows "Share your hat?". Both keep one. It does not use up a gift.
    The Founding badge can never be shared. Others see the hat's firework.
- Files touched: mailbox UI, gift endpoint and table (file 11), dashboard switch
- Depends on: M-19, M-18; server inventory (PLAT-54, PLAT-56); founder hat and badge (economy, characters)
- Size: 14 h, Opus
- Done when: a third item gift, or a second coin gift to the same classmate, is refused by the server; hat shares do not count; with the switch off the
  option is absent

### M-35 Snowball Meadow
- Stage: S6
- Covers: MP-82, D45
- What changes:
  - A roped-off patch by the arena. The Throw button exists only inside it. Walking in is joining; walking out is
    leaving.
  - A hit is a puff, a giggle and a three-second snow hat. No coins, no counting, no knock-back, no effect outside.
  - Three hits in 10 s gives a 10 s sparkle shield. One throw per 1.2 s.
  - Class switch so a teacher can close it. Muted or frozen children cannot throw.
- Files touched: `js/world/town.js`, `server/rt/room.js`
- Depends on: M-13, M-20
- Size: 8 h, Opus
- Done when: throws from or at anyone outside the rope do nothing on any screen

### M-36 Skate Together
- Stage: S6
- Covers: D48; form from the "shared later" table in F04
- What changes:
  - 2-4 children on one rink with glowing trails, tracing one big shape together to music. Not a race, no timer.
  - Each child answers their own private questions; right answers light the next part of the shared shape.
  - The finished picture glows for everyone, then a small show with town friends applauding.
  - Reuses town movement messages, so delay is hidden. Wheelchair skaters glide with their own animation.
  - Alone: the same game with your own trail and buddies.
- Files touched: `js/games/skating.js`, `js/net/session.js`
- Depends on: M-26; the skating rework (GA-37, GA-38)
- Size: 18 h, Opus
- Done when: three browsers complete one shape together; dropping one leaves a finishable shape

### M-37 Co-op Cocoa Stand
- Stage: S6
- Covers: D48, GC-48 (cocoa row)
- What changes:
  - 2-4 children run one stand: one takes the order, one builds the cup, one adds toppings, one serves. Jobs rotate
    each customer; buddies fill empty jobs.
  - Each child gets questions at their own hidden level; a partner's question is never shown.
  - One shared queue, a shared "happy customers" total, the same pay for everyone. Customers never leave angry.
  - One browser hosts the queue and hands over if it leaves.
- Files touched: `js/games/cocoa.js`, `js/net/session.js`
- Depends on: M-26; the cocoa order rework (GC-29), which should separate rules from picture
- Size: 24 h, Opus (Fable for the job-flow design)
- Done when: two and four browsers serve five customers; the host leaving mid-order loses no cup

### M-38 Jam Session
- Stage: S6
- Covers: D48, GC-48 (studio row), D52
- What changes:
  - A bandstand in the plaza. Children who step on add their own porch jingle to one shared loop, fitted to the same
    beat and key so it always sounds good. Up to four at a time.
  - Each jingle takes a different part (bells, bass, chords, sparkle); tap to rest or join.
  - **Heard only on the bandstand**, so the porch rule stays true. Each device plays its own copy in time with the
    server clock; only "joined, part, start" is sent.
  - Alone: jam with buddies' jingles. Respects the jingle and quiet-class switches.
- Files touched: town bandstand, `js/core/audio.js`
- Depends on: M-11, M-18, M-23 (clock); jingle arranging (AUD-31), instruments (GC-33)
- Size: 16 h, Opus
- Done when: two machines side by side are within 50 ms of each other; any four test jingles stay in key

### M-39 Class Blizzard
- Stage: S6
- Covers: D48, MP-87 (class goal mechanics)
- What changes:
  - The teacher starts a 5-10 minute whole-class review from the dashboard and shows a projector page: a village
    buried by a blizzard that clears as the class answers.
  - Each child answers on their own Chromebook at their own level, or on teacher-picked skills.
  - The projector shows only the shared village and total. No names, scores or right/wrong per child.
  - Works across all streets at once. Ends with a cleared village and the same small thank-you for everyone.
  - Untimed children simply contribute what they finish.
  - The total is counted by the website from answer events; the relay only makes start and stop instant.
- Files touched: projector page (dashboard), town overlay, `server/rt/events.js`
- Depends on: M-24; PLAT-58; dashboard stack (DASH-80)
- Size: 20 h, Opus
- Done when: 30 bots on three streets start within 2 s of each other; no name or level appears on the projector page;
  with the relay stopped mid-event the total still climbs

### M-40 Bigger streets: 15 or 20 houses (only if the measurements allow)
- Stage: S6, optional
- Covers: MP-61, MP-33 (distance-based updates above 20), MP-P2, D15
- What changes:
  - A second row of houses on a hillside behind the first, all facing the square; ramped paths, no steps.
  - `lotLayout(15)` and `(20)`. The class setting stops at 10 until this ships, and 30 needs a third row after a good
    result at 20.
  - Each street gets its own look from its name: house colours, trees, lamps.
  - Gate: town with 12, then 16 present at a steady 30 fps on the weakest Chromebook.
- Files touched: town terrain and layout
- Depends on: M-05, M-07, M-25
- Size: 24 h, Opus
- Done when: the gate passes and every door is reachable by wheelchair and every ride

## Finding coverage table
| ID | Where |
|---|---|
| MP-01 | M-04 (interim), M-05 (final) |
| MP-02 | M-01 |
| MP-03 | M-06 |
| MP-04 | M-05 |
| MP-05 | M-04 |
| MP-06 | M-03 |
| MP-07 | M-07 |
| MP-08 | M-11 |
| MP-09 | M-23 |
| MP-10 | M-01 |
| MP-11 | M-04 |
| MP-12 | M-14 (the timer itself: handed to the world/gameplay workstream, LOOP-04) |
| MP-13 | M-18 |
| MP-20 | M-12 |
| MP-21 | M-16 |
| MP-22 | M-12, M-15 |
| MP-23 | M-02 |
| MP-24 | M-02 |
| MP-30 | M-12, M-17 |
| MP-31 | M-12 (six API changes: handed to the platform workstream) |
| MP-32 | M-12 |
| MP-33 | M-12, M-13; distance-based updates in M-40 |
| MP-34 | M-04 |
| MP-35 | M-16 |
| MP-36 | M-16 |
| MP-37 | M-20 |
| MP-38 | M-12 |
| MP-39 | M-12, M-21 |
| MP-40 | M-12 |
| MP-41 | M-02 (server set-up), M-12 (deployment) |
| MP-42 | M-15 |
| MP-43 | M-20 |
| MP-44 | M-23 (flight intervals overridden by D51) |
| MP-50 | M-01, M-13 (renamed `SD.Live`) |
| MP-51 | M-04 |
| MP-52 | M-05, M-25 |
| MP-53 | M-06 |
| MP-54 | M-13 (footprints), M-22 (trails) |
| MP-55 | M-04, M-21 |
| MP-56 | M-14 |
| MP-57 | M-26 (fence banner and cheers); dropped: a full spectator camera, low value until matches are popular |
| MP-58 | M-20 (owl and invisible options overridden by D41) |
| MP-59 | M-22 |
| MP-60 | M-03 |
| MP-61 | M-40 |
| MP-62 | M-03 |
| MP-63 | M-10 |
| MP-64 | M-10 |
| MP-65 | M-10 |
| MP-66 | M-10 (saved), M-17 (live) |
| MP-67 | M-09 |
| MP-68 | M-07 |
| MP-69 | M-11; 14 m radius, panning and cross-fade overridden by D52 |
| MP-70 | M-19 |
| MP-80 | M-18 |
| MP-81 | M-18 |
| MP-82 | M-35 |
| MP-83 | M-18 |
| MP-84 | M-23; shared present, 5-6 minute flights and two paid gifts a day overridden by D51 |
| MP-85 | M-19 (givers shown to the owner, D42) |
| MP-86 | M-33; "every finished question" and weekly tiers overridden by D48 |
| MP-87 | M-24, M-39 |
| MP-88 | M-21 |
| MP-89 | M-21 |
| MP-100 | M-26 |
| MP-101 | M-27 |
| MP-102 | M-27 |
| MP-103 | M-27 |
| MP-104 | M-27 |
| MP-105 | M-28; the runner overridden by D46 and rebuilt as M-29 |
| MP-106 | M-28 |
| MP-107 | M-30 |
| MP-108 | M-30 |
| MP-109 | M-31 |
| MP-110 | M-26 |
| MP-120 | M-09, M-16 |
| MP-121 | M-16 |
| MP-122 | M-16, M-21 |
| MP-M7 | M-25, M-32 |
| MP-M0 to MP-M6, MP-M8 (milestones) | Replaced by milestones A to I above |
| MP-P1 | M-12 (own relay chosen; network code kept thin so a move stays possible) |
| MP-P2 | M-17 (streets of ten), M-40 (larger) |
| MP-P3 | M-12 (relay only) |
| MP-P4 | M-27 (sides; all-together is the Calm Mode form) |
| MP-P5 | dropped: a shared lodge interior is not in D48 and the room is already near its drawing limit; revisit after M-05 |
| GA-60 | M-27, M-28 (runner overridden by D46, per-question cap by D40) |
| GA-61 | M-27 (see Conflicts for wall width and team choice) |
| GA-62 | M-08, M-27 (hit rule not adopted, see Conflicts) |
| GA-63 | M-30 |
| GA-64 | M-26 |
| GA-65 | M-30 |
| GA-66 | M-30 (aim); the "about 75% correct" target: handed to the learning workstream |
| GA-67 | M-31 (extra pay for playing together not adopted, see Conflicts) |
| GA-02, GA-03, GA-17, GA-18, GA-31, GA-32 | Handed to the games workstream (values); M-08 preserves them in the split |
| GA-16 | Handed to the games/economy workstreams for solo; same rule in M-31 |
| GA-19 | Handed to the games workstream for solo; formula shared with M-28 |
| GA-07, GA-33, GA-34, GA-35 | Handed to the games workstream (snowball badge, block types, break feedback, rival types). M-28 uses GA-34's idea for the child's own card |
| CHAR-27 | M-05, M-22 (local-kid target: handed to characters) |
| CHAR-28 | M-04 (remote queue); the part cache: handed to characters |
| CHAR-29 | Handed to characters: a one-line fix in `snapNow`, suitable for S0. It also affects lobby and street-picker portraits |
| CHAR-30 | M-04 uses it; the field and teacher setting: handed to platform and dashboards |
| CHAR-P3 | M-05 |
| PERF-08 | M-04, M-05, M-06 |
| PERF-16 | M-08 (snowball), M-27 (server clock); all other games' clocks: handed to performance |

The other findings in files 01, 02 and 04 are not source items for this workstream and are not listed here.

## Conflicts and choices
**The two snowball designs, reconciled**
| Topic | File 12 | File 04 | Chosen, and why |
|---|---|---|---|
| Who decides a hit | the child who is hit | the thrower's screen | **The child who is hit** (file 01 agrees). Being hit after ducking feels unfair; a "+1" arriving 0.1 s late does not |
| Bodies per fort | always 3, buddies fill | 1 + 1 buddy for two players | **3**: a two-player match still feels lively and today's fort needs no redesign |
| Wall | 7 columns | 9 columns | **7**: it is today's arena and fits three bodies. Widen only if testing shows crowding |
| Sides | random | game balances grades | **Random**: with no winner there is nothing to balance, and aim help evens out ages |
| Start of match | 20 s after the second child, 10 s on a newcomer | 15 s, up to 45 s | **File 12's**, plus the waiting mini-game |
| Dropped child | buddy at 5 s, 30 s to return | buddy at 10 s, 60 s to return | **Buddy at 5 s, 60 s to return** |
| Shield | 3 hits in 6 s → 4 s | 3 hits in 5 s → 3 s | **File 12's**, slightly kinder |
| Pay | same as solo | slightly above solo, +1 for blocks, 5 paid matches a day | **Same as solo** with the economy's normal daily taper; one rule is easier to keep fair |
| Bonus display | length announced at the end | group clock fills live | **Announced at the end**: in a two-player match a live clock would reveal the partner's mistakes |
| Waiting game | runner | runner | **Catcher/dodger** (D46) |
| Bonus minimum | 20 s | 15 s "snow party" | **20 s** (D39) |

**Others**
- **Santa:** file 12 follows ECO-01 (5-6 minute flights, two paid a day, one shared present). D51 wins. The economy
  plan's 20-coin daily cap on town coins cannot stand beside a 25-coin Santa: handed to the economy workstream.
- **Jingles:** files 09 and 12 propose 12-14 m playback. D52 wins.
- **Module name:** files 11 and 12 both define `SD.Net`. Sync keeps the name; live play is `SD.Live`.
- **Street limit:** file 11 defaults `presence_cap` to 12, files 01 and 12 to 10. Start at **10**, raise to 12 after M-05
  and M-25. Residents always get in, so a street full of visitors can briefly exceed the limit when residents come
  home (worst case about 19 plus the teacher). Extra kids become billboards, so drawing cost stays bounded; M-25 must
  include this case.
- **Detail thresholds:** file 02 suggests 140 / 60 px, file 12 90 / 40 px. Start with file 12's (it matches the
  Chromebook caps in file 01) and tune by eye.
- **Match tickets:** file 11 offers a `{match_id}` ticket; file 12 does not need it. Drop it.
- **Match result data:** `match_players` stores first-try rights only. The half-credit retry needs a points field.

## Owner actions needed
- Order the small server. **Choose:** Hostinger's smallest (one vendor, about $5-6.50 a month at first, about $12 on
  renewal) or another mainstream provider at about $5-6. All prices are unverified third-party figures. Recommendation:
  Hostinger, for one bill and no extra company on district privacy forms.
- Add the DNS record for the live server.
- Run the Network check on one school Chromebook during the first January sign-in test.
- Ask school IT to allow `*.6uplabs.com` on port 443, including WebSockets, if the check is not green.
- Bring three Chromebooks home for M-25 (a first short run is useful in S3) and again for M-32.
- Offer one class and a second adult for the pilot.
- Approve installing Node on the development computer.

## Open questions for the owner
1. Which server: Hostinger (about $12 a month on renewal, slightly over your $10) or a $5-6 one elsewhere?
2. **Settled (D93): on by default; limits as in M-34.** Was: start switched off until the teacher turns them on, and reset the 3-a-week count on
   Saturday night like teacher gifts? (Both assumed.)
3. In the snowball bonus, should a right answer on the second try count as half? (Assumed yes.)

## Bullets for Michael
**Your street**
- Ten proper house lots on every street, each with a door, porch, yard, mailbox and path (new)
- See your classmates' real decorated houses, even when they are not online (new)
- Streets load instantly the next time, and still show if the internet drops (new)
- House upgrades show from the road for everyone to see (new)
- Each child's name on their mailbox; warm windows when they are online (new)
- Empty lots have a friendly "This lot is free!" sign (new)
- The lodge sign shows "Rainwater Lodge" or your room number (new)
- Children pick a street and a lot from a picture menu, or tap "Surprise me" (new)
- Children can move house at their front door about once an hour, and everything they own comes along (new)
- A new street opens by itself when all lots are taken (new)
- You can place or move any student, with no waiting time (new)
- Each street can have its own look: house colors, trees and lamps (new)
- Later, if your Chromebooks can handle it: streets of 15 or 20 houses on a hillside (new)

**Visiting**
- A Sleigh Stop and a Streets button on the map let children visit any street in their class at any time (new)
- The street menu shows who is on each street right now (new)
- A Home button is always there while visiting (new)
- A very full street politely asks visitors to come back later; residents always get in (new)
- A neighbor's porch jingle plays when you step onto their porch, and only there (new)
- Floating music notes show which houses have a jingle, so it works with the sound off (new)
- Children can choose to hear everyone's jingles, only their own, or none; you can turn them off for the class (new)

**Seeing each other**
- Classmates walk, ride and jump around the street live, and move smoothly (new)
- Classmates appear at the size of the grade you choose for them, never their question level
- Wheelchairs, hearing aids, cochlear implants and head coverings show correctly on classmates at every distance (new)
- Clear name tags that do not pile on top of each other
- Classmates' pets, rides and special trails show when they are close (new)
- Classmates leave footprints and wheel tracks in the snow (new)
- Faces over each game's entrance show who is playing there (new)
- Friends appear on the map (new)
- When it is time for a learning game, the invitation shows where neighbors are playing (new)
- A child changing clothes gets a little tent; a child who is away sits down with a sleepy bubble (new)
- Children walk through each other, so nobody can block a door or a path
- Built to run on older Chromebooks by drawing far-away classmates and houses more simply

**Being friendly, with no chat**
- No typing, voice or drawing can ever be sent between children
- Bought emotes are finally seen by other children (new)
- Only friendly emotes are shared, with a short rest between them
- Two children doing the same emote together make a sparkle (new)
- Tap a classmate to wave, high five or follow them (new)
- A child can say "No thanks" to being followed (new)
- Ring a neighbor's doorbell (new)
- Leave a snowflake, star, tree or snowman sticker at a neighbor's house; the owner sees who left it (new)
- A gentle goal points children to houses that have few stickers, so nobody is left out (new)
- No rankings or leaderboards of children anywhere
- A Raise Hand button that quietly shows on your dashboard (new)
- A one-page safety summary for parents and the district (new)

**You in the world**
- You can visit any street as a teacher with a badge, and children always see you (new)
- "Eyes up" pauses every screen, for the class or one child (new)
- Mute a child's emotes without embarrassing them, send a child back to their house, or gather everyone (new)
- Remove a child from the shared street or a match if you need to; they can keep playing alone (new)
- Your dashboard shows who is online and what they are doing right now (new)
- A "quiet" or "solo" setting for a child who needs space; other children are not told (new)

**Shared moments**
- Santa flies over for everyone on the street at the same time (new)
- Every child gets their own sack: 5 coins, plus a bonus question for 20 more
- Santa comes at most once every 10 minutes or so, and your sack waits for you, so nobody has to race
- You can turn Santa off for a class (new)
- Snow squalls hit the whole street together (new)
- You can start class events on every street at once: aurora night, lantern walk, group snowman, class goal, everyone to one game (new)

**Snowball fight with friends (2 to 4 children)**
- Step onto a glowing spot by the arena to join; it starts when friends are ready (new)
- Neighbors get a "Join" invitation when someone wants to play (new)
- Snow buddies fill empty places, and playing alone is always available (new)
- Sides are dealt at random, so nobody is picked last (new)
- A one-minute first round, then questions, then a bonus round (new)
- Each child gets their own questions at their own hidden level (new)
- Time for questions is shared across the set: 30 seconds times the number of questions (new)
- The more the group gets right, the longer the bonus round: 20 seconds up to 2 minutes (new)
- A silly one-button snowflake-catching game to play while waiting for others (new)
- If you duck in time, you are never hit (new)
- A snow shield protects anyone being hit a lot (new)
- Younger children get more help aiming; every child is the same size target (new)
- If a child's calm setting is on, everyone plays on the same side against snow buddies who never throw (new)
- If a child leaves or loses Wi-Fi, a snow buddy steps in and they can come back within a minute (new)
- No winner: a group pose, a shared snowball total, and coins by the same rule for everyone (new)
- Children watching at the fence can cheer the players on (new)
- The solo snowball game gets the same fair timing and the same bonus-round rule

**More to do together (later)**
- Neighborhood Tree: every right answer on the street adds a light; a full tree brings a small gift and a light show (new)
- Give a classmate 5 of your coins (once a week each) or buy them a small item (2 a week); on unless the teacher turns it off (new) (D93, D95)
- Share the founder hat with a friend standing nearby; the founder badge stays yours alone (new)
- Snowball Meadow: a roped-off spot to toss snowballs just for fun; you can close it (new)
- Skate Together: friends draw one big glowing picture on the ice (new)
- Co-op Cocoa Stand: friends share the jobs of taking orders, making and serving (new)
- Jam Session: friends layer their jingles into one song on the bandstand (new)
- Class Blizzard: a whole-class review for the projector that digs a village out of the snow, with no names shown (new)

**Keeping it working**
- If the live server is ever down, children still see their street and can play every game alone
- Short Wi-Fi drops fix themselves with no error messages
- A slower backup connection for schools that block live connections (new)
- A simple "Network check" page to test your school's internet (new)
- An owner switch that turns live play off safely (new)
- The live server never receives children's names, emails, answers or coins
- Tested with pretend children first, then your three Chromebooks, then one class
- One small extra server to pay for each month (new)

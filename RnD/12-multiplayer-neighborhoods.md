# Realtime multiplayer (class neighborhoods and the 2-4 player snowball fight): design and build plan

Design agent 12, prefix `MP-`. Covers requirements C3 and C4 and decisions D1, D2, D4, D15-D18, D20, D24-D26 and
D29. Look-only: nothing in the game was changed. Accounts, MySQL, class codes and the PHP API belong to file 11 (`PLAT-`); this file takes
PLAT-12 (ticket boundary) and PLAT-57 (lots, houses, matches) as given and lists the few changes it needs from them.
Measurements were taken on 2026-12-22 in headless Chrome at 1366x768 with `tools/shot.py`
(step files: `RnD/harness/12-multiplayer/m1.json` and `m2.json`; screenshots in `shots/review/audit-12/`). Headless fps is not real, so only draw calls, triangles, texture counts and script
milliseconds are quoted. Third-party prices and limits were read on 2026-12-22 and are marked where not confirmed.

## Summary
- **Transport:** a small Node WebSocket relay on a VPS (`wss://rt.6uplabs.com`, port 443); automatic fallback to HTTPS long-poll on the same VPS, then to a "ghost street" of neighbors' houses from the database. The shared host cannot accept WebSockets (Hostinger's own page).
- **Sizing confirmed:** 50 kids = about 500 batched frames a second each way, 0.6 Mbit/s, a few percent of one core, under 150 MB. One 1 vCPU box carries 200 easily and 1,000 with care (MP-22).
- **No chat is possible:** a child's browser can only send small fixed numbers (position, emote number, lot number). Names, looks and porches come only from the PHP API (MP-39).
- **Today's remote-kid code cannot ship as is:** 10 remotes add 47 draw calls and 14.5 ms of script per frame at 4x throttle, a near kid takes 48 ms to build, and add/remove leaks textures (MP-01, MP-02, MP-11).
- **Caps:** 10 lots and 10 present now (agrees with `PERF-08`); 12 present with the one-draw avatar; 15 lots after the three-Chromebook test; 30 only as hillside rows, after measuring (MP-52, MP-61).
- **Houses are the hook, so they never depend on the relay:** each lot's look, porch and jingle is fetched from PHP, cached on the device, and drawn with a three-level decoration LOD: ten houses in about 14 draw calls instead of 100 (MP-67, MP-68).
- **Safe by construction:** no collisions, positive-only emotes and stickers, shared rewards that are never split or raced for, no rankings, teacher Eyes up / mute / send home / solo mode (section 5).
- **Snowball fight:** random friendly sides with three bodies per fort, thrower-owned arcs, the child who is hit decides the hit, server clocks, own hidden-level questions in a 30-s-per-question window with a one-button snow runner for early finishers (D29), bonus = average share correct x 120 s, `ECO-07` pay for everyone. A relay crash turns the match into the solo game.
- **Build order:** eight shippable milestones from "town ready for neighbors" (no network) to the classroom pilot, each with a headless two-browser test, a bot swarm, and a 14-step three-Chromebook script (section 8).

## How it works today
| Thing | Where | Facts |
|---|---|---|
| Remote kid API (no networking) | `town.js:4649-4724` | `addRemote(id, look, name)`, `updateRemote(id, x, z, facing, emote?)`, `removeRemote(id)`. A remote is a target point; the rendered kid walks toward it at 2.2-9.5 m/s and teleports when more than 12 m behind (`4702-4703`). No time stamp, speed, ride, pet or status |
| LOD by rank | `town.js:1652`, `4677-4688` | Nearest 3 within 30 m are `Kid` lod 1 ("full"), the next up to 10 are lod 2, the rest are `lowFigure` (a box figure, `1762-1769`). Re-ranked every 0.4 s. A kid crossing tiers builds a second `Kid` and keeps both |
| Name tags | `town.js:423-430`, `4663`, `4718-4722` | One 256x64 canvas texture and one sprite per remote; visible within 38 m; height clamped to about 26-41 px; name cut to 14 characters |
| Soft separation | `town.js:4693-4697` | Each viewer pushes rendered remotes up to 1.8 m out of its own kid's space and apart from each other. Local only |
| Fake remotes for tests | `town.js:4791-4808` | `SD.Town.test.fakeRemotes(n)` random-walks n kids at 10 updates a second; `SD.Town.test.lod(full, kids)` sets the tier sizes |
| Houses | `town.js:82-92`, `1069-1115` | `HOUSES` has **9** lots: 7 on Maple Crescent and 2 south cottages. Lot 0 is the player's house (`S.house`), the other 8 are `S.cabin` scenery. Each has a near and a far mesh (`lods`, switch at 56 m, 40 m on the plain tier, `3661-3662`) |
| The player's home | `town.js:38`, `51`, `3142-3152`, `3195-3221`, `4629-4647` | `HOME = (0, -51.5)` and `PLACES.home.ent = (0, -34.5)` are constants. The porch anchor, door hinge, 5 yard spots, Frosty and the fence boxes are all written in world coordinates around that one lot. There is no house interior: "home" is the spawn point and the yard |
| Porch data | `save.js:35-46`, `152-184` | `porch = {door, wreath, lights, icicles, lantern, mat, mailbox, yardProp, spots{porchLeft, porchRight, lawnLeft, lawnCenter, lawnRight}, jingle}`. All values are catalog ids. Jingle = `{bpm 50-200, inst, root, steps[<=64]}` of scale degrees. Measured JSON: porch 386 bytes, look 332 bytes |
| Porch rendering | `town.js:2903-3030` | `buildPorch` makes a door mesh, one merged opaque mesh, one merged glow mesh, icicles with drips, and animated inflatables. Measured for a fully decorated porch: **+10 draw calls, +4,552 triangles** (62 to 72 calls, 89,972 to 94,524) |
| Jingle audio | `audio.js:1170-1228`, `town.js:3965-3975` | One global step player `A.porchJingle(pattern, volume)` on the sfx bus; the town plays the player's own jingle within 14 m of `HOME`, full volume inside 4 m. No panning. `createStereoPanner` is already used for other sounds (`audio.js:153`) |
| Emotes | `kid.js:2819-2834`, `town.js:4511-4596` | 13 emotes: 7 free, 5 buyable (30-50 coins), 1 secret. `Town.emote(name)` ends by calling `Town.onEmote(name)` if set: a ready hook for the network |
| Movement | `town.js:78`, `rides.js:28-33`, `3422` | Walk 5.0 m/s; ride multipliers 1.45, 1.9, 2.5, 3.3, 4.3, so the top speed is 21.5 m/s (reindeer). Map bounds x +-112, z +-78 (`town.js:46`). Fast travel hops when the path is over 54 m (`3519-3529`) |
| Footprints | `town.js:3264-3265`, `3900-3916` | One 128-instance mesh for the local kid only |
| Santa, squall, gifts | `town.js:105-109`, `2027-2119`, `2234`, `2262-2270` | All local and random: Santa returns 50-75 s after each flyover and his gift pays 25 coins (`2021`); a squall every 390 s pays 15 for warming up. Balance belongs to the economy audit; sharing them belongs here |
| Map | `town.js:4391-4506` | SVG overlay with a button per place and a "you" portrait. No other people on it |
| Leaving the town | `main.js:396`, `465`, `498`; `town.js:3349` | Starting a game, the closet or the lodge calls `Town.exit()`, which unmounts every remote. Anything that must outlive that (a socket, the roster) cannot live inside `Town` |
| Brain Boost timer | `save.js:26`, `main.js:10-75` | After 180 s in town (teacher setting 0/120/180/300/480) a modal sends the child to a game |
| Snowball Fight | `js/games/snowball.js` | Build 30 s, round 1 (60/90/120 s setting), question break `ctx.ask({count, retry:false})` (`1433`), bonus `20 + 20 x correct` s (`39`), coins `floor(hits/2) + correct` (`1453`). Player fort at z = +4.9, three bot kids at z = -4.85, 7 wall columns, gravity 14. Forts, balls and shadows are instanced. Bots already clap and wave when hit ("good sports", `886`, `902`). Test hook `SD_SNOW_TEST` can autoplay |

Measured town cost (4x CPU throttle for script time; averages over 24-45 frames):

| Scene (kid at the Village Square) | Draw calls | Triangles | Textures | Script per frame |
|---|---|---|---|---|
| No remotes | 118 | 161,597 | 39 | 3.2 ms |
| 10 remotes, default tiers (3 lod 1 + 7 lod 2) | 165 (+47) | 191,121 | 63-85 | **17.7 ms (+14.5)** |
| 10 remotes, all lod 2 | - | - | - | 14.2 ms (+11.0) |
| 10 remotes, all lod 1 | 215 (+97) | 239,673 | 142 | 17.7 ms |
| 10 remotes, all `lowFigure` | about 128 | about 163k | - | 4.9 ms (+1.7) |
| 15 remotes, default tiers | 176 | 194,238 | 128 | (noisy sample) |
| 30 remotes, default tiers | 190 | 194,814 | 171 | (noisy sample, about 21 ms) |

Other numbers: building one lod 1 kid takes **47.6 ms** and one lod 2 kid 7.1 ms at 4x throttle. Textures after adding
and removing 10 remotes twice: 39, then 51, then 75 (should return to 39).

## Findings in today's code
### MP-01 Remote kids cost a whole frame of script
- Type: perf | Priority: P0 for C3 | Effort: M (interim), L (final, in `CHAR-P3`) | Depends on: CHAR-P3, CHAR-28
- Evidence: table above. Ten remotes add 14.5 ms of script per frame at 4x throttle; ten lod 2 kids alone add 11 ms
  because the far kid is skinned on the CPU (`CHAR-27` measured 0.36 ms for `update()` alone; the town's goal
  walking, `blocked()`, `nearestFree()` and the n-squared push loop add the rest). `PERF-08` measured the same
  thing independently at the town spawn: 179 to 230 draw calls and the whole frame from 19 to 36 ms at 4x, "about
  27 fps CPU-bound" on a slow Chromebook.
- Problem: a Chromebook that needs 33 ms for a 30 fps frame cannot give half of it to neighbors.
- Proposal: final answer is the one-mesh GPU-skinned avatar of `CHAR-P3` driven by the interpolation in MP-34 (no
  goal walking, no per-frame collision tests for remotes). Interim, to ship presence before that work lands:
  (a) remotes take their position straight from the interpolation buffer and skip `blocked`/`nearestFree` (the
  sender already walked a legal path); (b) lod 2 kids call `update()` every third frame in turn with the summed dt;
  (c) the push loop runs at 10 Hz; (d) at most 2 lod 1 and 6 lod 2 remotes, the rest improved `lowFigure`.
  Expected interim cost: about +30 calls and +4 to 5 ms at 4x (unverified until built).

### MP-02 Adding and removing remote kids leaks textures
- Type: bug | Priority: P1 | Effort: S | Depends on: none
- Evidence: `renderer.info.memory.textures` 39 at rest, 51 after one add-10/remove-10 cycle, 75 after the second;
  geometries return to within 5 of the start. `unmountRemote` (`town.js:4666-4671`) calls `E.dispose` on the tag
  sprite and the kids.
- Problem: with children joining and leaving all day the count only grows; on a 4 GB Chromebook this ends in a lost
  WebGL context. Which textures leak (tag canvas, face canvas, or both) is **unverified**.
- Proposal: dispose the tag's `material.map` explicitly; check `Kid.dispose` frees the face texture of both lod
  kids; add a test that cycles `fakeRemotes(10)` five times and fails if textures or geometries end above the
  start. MP-53 removes per-tag textures altogether.

### MP-03 Name tags collide and float away from their owners
- Type: UX | Priority: P1 | Effort: M | Depends on: MP-53
- Evidence: `shots/review/audit-12/remotes30.jpg`: "Mi"/"Zoe", "No"/"Owen" and "Lily" overlap; several tags hang
  in the sky far from any head because every remote inside 38 m gets one.
- Proposal: MP-53.

### MP-04 Rank-based LOD shows box figures next to full kids
- Type: visual | Priority: P1 | Effort: M | Depends on: CHAR-P3
- Evidence: same screenshot: two `lowFigure` kids stand 12-15 m from the camera because they are ranked 11th or
  later. `town.js:4680` picks the tier from rank, not from size on screen.
- Proposal: tier by projected height with per-quality caps (MP-52); the last tier becomes a proper impostor.

### MP-05 `updateRemote` cannot express what the network will send
- Type: architecture | Priority: P1 | Effort: M | Depends on: MP-34
- Problem: no time stamp (so no interpolation), no speed (walk cycle is guessed from the chase distance), no ride,
  pet, jump, status or role. The chase speed tops out at 9.5 m/s while a reindeer does 21.5 m/s, so fast riders rubber-band.
- Proposal: new remote API in MP-51; keep the old three functions as thin wrappers so `fakeRemotes` and old tests
  still run.

### MP-06 The town has one home, written in world coordinates
- Type: architecture | Priority: P0 for C3 | Effort: L | Depends on: none
- Evidence: `HOME`, `PLACES.home`, the porch anchor (`3145`), yard obstacle boxes (`1092-1098`), Frosty (`4631`),
  the mailbox, the intro walk (`3478-3489`) and the jingle distance (`3967`) all assume lot 0 at (0, -51.5). The other
  8 houses are a different mesh (`S.cabin`) with no porch anchor. `HOUSES` has 9 entries; the default is 10 (D15).
- Proposal: MP-60. One `Lot` object per lot with local coordinates and a `houseWorld` transform (the helper exists,
  `town.js:67`); "my home" becomes `lots[myLot]`.

### MP-07 Decorations are built for one house
- Type: perf | Priority: P1 | Effort: L | Depends on: MP-06
- Evidence: a full porch is +10 draw calls and +4,552 triangles (table above); `buildPorch` writes into the single
  `s.porchExtras`, `s.inflatables`, `s.icicleDrops`.
- Problem: ten decorated houses built the same way would add about 100 draw calls, almost as many as the whole
  town draws now (118).
- Proposal: MP-68.

### MP-08 One jingle player, tied to the player's own house
- Type: audio | Priority: P1 | Effort: M | Depends on: MP-06
- Evidence: `town.js:3965-3975`, `audio.js:1214`. Routed to the sfx bus (`audio.js:1203`); whether it ducks under
  read-aloud speech is **unverified**.
- Proposal: MP-69.

### MP-09 Shared moments are random per device
- Type: architecture | Priority: P2 | Effort: M | Depends on: MP-44
- Evidence: Santa's path and drop spot use `Math.random` and `U.shuffle` (`town.js:2042-2053`); timers run on each
  device's own `s.t`. Two children side by side would see different sleighs.
- Proposal: MP-84, built to `ECO-01` (5 coins, two paying gifts a day per child, show flights every 5-6 minutes).
  The town already has a seeded generator (`rnd`, `town.js:35`) to reuse.

### MP-10 The network client must live outside `Town`
- Type: architecture | Priority: P1 | Effort: M | Depends on: none
- Evidence: `Town.exit()` runs on every game, closet and lodge entry and unmounts remotes (`town.js:3349`).
- Proposal: a new `SD.Net` module owns the connection and the roster for the whole session; `Town` only draws it
  (MP-50).

### MP-11 Building a near kid stalls the frame
- Type: perf | Priority: P1 | Effort: M | Depends on: CHAR-28
- Evidence: 47.6 ms for a lod 1 kid at 4x throttle. Ten neighbors arriving together would freeze the town for
  about half a second; `CHAR-28` found the same cost when one item changes.
- Proposal: build queue in MP-51 (placeholder first, one build per frame, only in a frame with time to spare).

### MP-12 The Brain Boost timer and social time pull against each other
- Type: gameplay | Priority: P2 | Effort: S | Depends on: economy and gameplay audits
- Evidence: default 180 s in town, then a modal sends the child to a game.
- Proposal: keep it (learning first), and make it social instead of fighting it: the modal lists where neighbors
  are playing ("Ava and Leo are at Sled Hill"); time spent waiting in the snowball lobby does not count; a teacher
  class event pauses it. No change to the default length from this file.

### MP-13 Negative reactions are in the relay path
- Type: gameplay | Priority: P2 | Effort: S | Depends on: none
- Evidence: `town.js:4705` accepts `oops` and `sad` for remote kids.
- Proposal: only the 13 listed emotes travel; `oops`/`sad` stay local reactions inside games.

---

## 1. Transport
### MP-20 Decision: Node WebSocket relay on a small VPS, `wss` on port 443
- Type: architecture | Priority: P0 | Effort: M | Depends on: D1, D2, PLAT-12

| Option | School network | Cost at 50 kids | Cost at 1,000 kids | Child data | Verdict |
|---|---|---|---|---|---|
| **(a) Node `ws` relay on a VPS, TLS on 443 (Caddy in front)** | Looks like ordinary HTTPS to a filter; TCP only; one extra host name on the same domain | flat, VPS price (MP-23) | same VPS or the next size | Stays with the hosting company already used. The relay sees an IP address, a public id and positions; no names (MP-31) | **Primary** |
| (b) Hostinger Node.js web app on the current plan | - | $0 | - | - | **Not possible.** Hostinger's "Node.js limits for Web and Cloud plans" page lists Premium (80 processes, matching D2) and says apps "can open outgoing WebSocket connections but can't accept incoming ones", every request is stopped after 120 s, and it points to a VPS for incoming WebSockets. Ten-minute check if the page ever changes: deploy a 15-line app that upgrades `/ws` and echoes, open it from a browser console, see if it connects and survives two minutes |
| (c1) Cloudflare Durable Objects (PartyKit-style; PartyKit is now part of Cloudflare, unverified detail) | Good (443, big-name domain) | Free plan: 100,000 requests a day with incoming WebSocket messages counted 20:1. 500 messages a second is 25 billable requests a second, so the free day is used up after **about 67 minutes of play**. Paid: $5 a month covers the planning load (about 2 M billable requests and 51,000 GB-s a month against 1 M + $0.15 per M and 400,000 GB-s included) | about $20 a month at 1 h per child per school day; about $110 if rooms were busy 6 h a day (6 M GB-s x $12.50 + 237 M requests x $0.15). My arithmetic on Cloudflare's published rates | New company in the data path (IP addresses, ids, positions). Reputable, has a data-processing agreement, but it is one more subprocessor on every district form | Good second choice. Pick it only if nobody wants to own a Linux box |
| (c2) Ably | Good | Free: 6 M messages a month, and each delivery to each subscriber counts. 50 kids x 10 a second x 10 receivers = 5,500 a second: **gone in about 18 minutes**. Concurrent-connection cap 200 or 500 (Ably's pages disagree) | hundreds of dollars | New subprocessor; presence features keep member data on their side | No |
| (c3) Pusher Channels | Good | Sandbox: 200,000 messages a day, 100 connections: under a minute of position traffic | - | New subprocessor | No |
| (c4) Supabase Realtime | Good | Free: 200 connections, 2 M messages (period not confirmed), about 100 messages a second (third-party figure) | - | New subprocessor | No |
| (c5) Firebase Realtime Database | Good | Spark plan: 100 simultaneous connections (from memory, unverified today) | pay per GB | Google as processor for live child data; analytics defaults to switch off | No |
| (d) WebRTC mesh with server signaling | **Poor.** Needs UDP or a TURN relay; school firewalls commonly block both; a TURN-over-443 relay is a server anyway and costs more bandwidth than (a) | $0 + TURN | - | **Children's IP addresses are exposed to each other.** 11 kids = 55 peer links, 10 per Chromebook | No |
| (e) PHP long-poll or SSE on the shared host | Good | $0 | - | No new party | **No for live play.** 40 PHP workers on one core: an SSE or 25 s long-poll connection holds a worker, so 40 children would take every worker and block sign-in and saving for everyone. Short polling at 1 Hz is 50 PHP+MySQL requests a second against a budget file 11 puts at 25-40 (PLAT-16). The shared host's job in this design is the house data (MP-67), which is cheap and cacheable |

Why (a): it fits the budget flat, works on the most restrictive kind of network that still allows the game itself,
keeps children's data with one vendor, and file 11 already designed the trust boundary so the VPS holds nothing
worth stealing (one public key and one result-signing secret).

### MP-21 Automatic fallback: HTTPS long-poll on the same VPS, then ghost street
- Type: architecture | Priority: P1 | Effort: M | Depends on: MP-20, MP-32

Three levels, chosen without asking the child:
1. **WebSocket** (normal).
2. **Long-poll** on the same host and process: `POST https://rt.6uplabs.com/poll` with the session key, the body
   carrying the client's queued binary frames (1-byte length prefix each); the server answers as soon as 200 ms
   have passed and it has something, or after 25 s with nothing. About 5 requests a second per child while
   moving. Used when the WebSocket fails to open twice within 8 s or closes before `welcome` (a proxy that strips
   `Upgrade`). Position updates arrive at 5 Hz and are drawn 300 ms in the past instead of 150 ms. Emotes, status
   and shared events work. **The multiplayer snowball fight is WebSocket-only**; a long-poll child is offered the
   solo game. The client retries the WebSocket every 5 minutes.
3. **Ghost street** when the VPS cannot be reached at all (blocked host name, VPS down, relay bug): neighbors'
   houses, decorations and jingles from the PHP API and the device cache; no live kids; everything else in the game
   unchanged (section 7).

Server-Sent Events were considered for level 2 and dropped: some inspecting proxies buffer streamed responses, and
plain request/response is the one thing every network that can load the game is certain to allow.

### MP-22 Sizing: the estimate checked
- Type: architecture | Priority: P1 | Effort: S | Depends on: MP-32, MP-33

Assumptions: 10 Hz, binary frames from MP-32, one batched snapshot per room per tick, every child moving all the
time (worst case). On-the-wire size = payload + WebSocket header (2 bytes, 4 above 125, 6 from browsers) + about 74
bytes of TLS 1.3 record and TCP/IP headers.

| Per child | Payload | On the wire | Rate | Bandwidth |
|---|---|---|---|---|
| Up: `MOVE` | 8 B | about 88 B | 10 a second | 0.9 kB/s (7 kbit/s) |
| Down: `SNAP`, room of 10 | 3 + 8x10 = 83 B | about 159 B | 10 a second | 1.6 kB/s (13 kbit/s) |
| Down: room of 13 (12 kids + teacher) | 107 B | about 183 B | 10 a second | 1.8 kB/s (15 kbit/s) |
| Down: room of 16 | 131 B | about 209 B | 10 a second | 2.1 kB/s (17 kbit/s) |
| Down: room of 31 | 251 B | about 329 B | 10 a second | 3.3 kB/s (26 kbit/s) |

A Chromebook on weak school Wi-Fi handles 26 kbit/s without noticing: **the network is not what limits
neighborhood size; drawing is.**

| Whole server, rooms of 10 | 50 kids | 200 kids | 1,000 kids |
|---|---|---|---|
| Frames in / out per second | 500 / 500 | 2,000 / 2,000 | 10,000 / 10,000 |
| Bandwidth out / in | 0.64 / 0.35 Mbit/s | 2.5 / 1.4 Mbit/s | 12.7 / 7.0 Mbit/s |
| Transfer per month if every child spends 1 h per school day walking in town | about 10 GB | about 39 GB | about 196 GB |
| CPU, Node + Caddy (estimate, to be confirmed by MP-42) | 2-3 % of one core | about 10 % | 50-60 % of one core |
| Memory, Node + Caddy (estimate) | about 70 MB | about 90 MB | about 200 MB |
| Ticket calls to PHP (connect + one refresh per 10 min) | 0.1 a second | 0.3 a second | 1.7 a second |

Against the orchestrator's note in `00-DECISIONS.md`: "about 5,000 small messages a second out" is right for an
unbatched relay (50 senders x 10 a second x 9 receivers = 4,500); sent that way it is about 3 Mbit/s rather than 2.
Batching per room turns it into 500 frames and 0.64 Mbit/s. "A few percent of one core and under 200 MB" and
"headroom for several hundred kids" both stand. Real load is far lower than the worst case because children spend
most of their time inside mini-games, where nothing but a status byte flows, and still entities are left out of
snapshots (MP-33): expect 15-20 % of these figures.

**At 200:** nothing changes. **At 1,000:** still one process, but (1) move to 2 vCPUs so Caddy and Node each have a
core, or let Node terminate TLS itself; (2) raise the open-file limit (each child is two sockets on the box); (3)
spread reconnects after a restart over a minute, because 1,000 ticket requests in ten seconds is 100 a second
against 40 PHP workers (MP-35); (4) only if the load test demands it, swap `ws` for `uWebSockets.js` or run two
processes with classes split by id. Rooms never talk to each other, so splitting is trivial.

### MP-23 The VPS
- Type: architecture | Priority: P0 | Effort: S (Michael: order it; agent: set it up, MP-41) | Depends on: D1

| | Needed | Hostinger KVM 1 |
|---|---|---|
| CPU | 1 vCPU | 1 vCPU |
| RAM | 1 GB | 4 GB |
| Disk | 10 GB | 50 GB NVMe |
| Transfer | 0.2 TB a month at 1,000 kids | 4 TB |
| Location | US east or central (close to Indiana and to the NC web host) | pick the nearest US data centre offered (list unverified) |
| OS | Ubuntu 24.04 LTS | available |
| Price | - | third-party pages say about $5-6.50 a month on a 12-24 month term and **about $12 a month on renewal** (unverified; Hostinger's own page would not load for me). Renewal is slightly over D1's "about $10" |

Recommendation: Hostinger KVM 1 on the longest promotional term, because one vendor means one bill and no new
company on district privacy forms. If the renewal price matters more, any 1 vCPU / 1 GB VPS from a mainstream
provider at about $5-6 list price does the job (prices unverified); the relay does not care where it runs and
moving it is a DNS change.

### MP-24 Things that make it work on a school network
- Type: architecture | Priority: P1 | Effort: S | Depends on: MP-20
- **Port 443 only, TCP only, TLS always.** No other port, no UDP.
- **Host name under the game's own domain** (`rt.6uplabs.com`): a district that allows `*.6uplabs.com` allows the
  relay. The IT one-pager for schools (file 11, PLAT-85) should say: "allow `*.6uplabs.com` on 443, including
  WebSocket connections".
- **A whole class shares one public IP address.** No per-IP limit below 300 connections; limits are per signed-in
  child (MP-38).
- **Keep-alive:** the server sends a WebSocket ping every 20 s so proxies and NAT tables do not drop a quiet
  connection (a child standing still sends almost nothing).
- **Inspecting proxies** (district root certificate on the Chromebook) normally pass WebSockets; where they do
  not, level 2 of MP-21 takes over.
- **No compression** (`perMessageDeflate` off): frames are tiny and already binary; compression costs memory per
  connection and CPU.
- The content-security policy in PLAT-74 already allows `connect-src wss://<realtime host>`; add
  `https://<realtime host>` for the long-poll fallback.

---

## 2. Server design
```
 Chromebook (game)                    Hostinger shared host (PHP + MySQL)         VPS  rt.6uplabs.com
 ┌──────────────┐  POST /api/v1/rt/ticket {neighborhood_id}
 │ SD.Net       │ ───────────────────────────────▶ checks session, class, room
 │              │ ◀─────────────────────────────── {url, ticket: Ed25519, 60 s}
 │              │  wss :443  hello{ticket} ───────────────────────────────────▶ Caddy (TLS) ─▶ node rt :8080
 │              │ ◀──────────────────────────────────────────── welcome{slot, roster}   rooms  n:<nid>
 │              │  MOVE 10 Hz ───────────────────────────────────────────────▶          matches m:<id>
 │              │ ◀──────────────────────────────────────────────── SNAP 10 Hz          watchers w:<cid>
 │ SD.Town      │  GET /api/v1/neighborhoods/{nid}  (ETag)
 │ (houses,     │ ───────────────────────────────▶ lots, looks, porches, jingles, tree
 │  avatars)    │  GET /api/v1/me/class/people      (ETag)   names and looks by public id
 └──────────────┘
        PHP ── HMAC ─▶ rt /internal/kick | mod | event          rt ── HMAC ─▶ PHP /internal/rt/match-result
```

### MP-30 Rooms
- Type: architecture | Priority: P0 | Effort: M | Depends on: PLAT-57
- **Class** (`cid`) is only an index: `cid -> {uid -> {room, status}}`, used for the teacher's view and the street
  picker. **Neighborhood room** `n:<nid>`: one instance per neighborhood, never split (the cap bounds it).
  **Match room** `m:<matchId>`: 2-4 players, created by the relay from a lobby (MP-100). **Watch set** `w:<cid>`:
  dashboard connections that receive presence for a class and nothing else (MP-37).
- A connection is in one neighborhood room at a time and may also be in one match room. Entering a mini-game, the
  lodge or the closet does **not** leave the neighborhood room: the child stays on the roster with a status
  (MP-32 `STATE`) and tells the server to stop sending snapshots (`SUB 0`), so a child inside Sled Hill costs one
  idle socket.
- **Who gets in** (file 11's rule, PLAT-57 item 5): the ticket names the room, the child's home lot and the room's
  `cap`. Residents of that neighborhood and staff always enter. A visitor enters only while the number of children
  present is below `cap`; otherwise the server answers `full` and the picker says "This street is full right now".
  The relay adds its own hard ceiling (`MAX_ROOM`, default 40) whatever the ticket says.
- **Staff** have no lot, never count toward the cap, and carry `role: "staff"` on the roster (MP-58).
- **Visiting** (D16) is a room switch on the same socket: the client fetches a ticket for the other neighborhood
  and sends it as a `ticket` message; the server moves the connection (`leave` to the old room, `welcome` from the
  new one). No new TLS handshake.
- Defaults I recommend for the class settings: `lots_per_neighborhood` 10 and `presence_cap` 10 now, 12 when the
  one-draw avatar ships (MP-52). File 11's column default is 12; the site default in `app_kv` should start at 10.

### MP-31 Authenticating a socket
- Type: architecture | Priority: P0 | Effort: M | Depends on: PLAT-12
- Exactly PLAT-12: Ed25519 ticket, 60 s life, single use (`jti` remembered for 2 minutes), sent as the **first
  message**, never in the URL. The VPS holds only the public key(s), selected by `kid` for rotation.
- Relay rules on top: the `hello` must arrive within 5 s of the socket opening; before it, frames over 2 kB close
  the socket; the `Origin` header must be the game's origin (a second lock, not the main one); a newer ticket for
  the same `uid` closes the older connection with code 4003.
- **Refresh:** every 10 minutes the client fetches a new ticket and sends it on the open socket; 15 minutes
  without one closes the connection (code 4007). A removed or suspended child therefore drops within 15 minutes
  even if the kick call fails.
- **Changes asked of file 11** (all small):
  1. **Leave the display name out of the ticket** (or the relay ignores it). Clients get names and looks from a new
     cacheable endpoint `GET /api/v1/me/class/people` -> `[{id, display_name, appearance_grade, role, look, pet,
     ride, trail, revs}]` for the caller's class (about 35 x 500 bytes, ETag). Then the relay never holds a
     child's name, even in memory, and a visitor's look has a trusted source (PLAT-57 item 10 only returns
     residents of one neighborhood).
  2. Add `social: "on" | "quiet" | "solo"` to the ticket from the student's settings: `quiet` = visible, but
     emotes and actions are not relayed; `solo` = no ticket is issued and the child plays in the ghost street.
  3. Add a staff **watch ticket** (`nid: null, role: "staff", watch: true`) for the dashboard (MP-37).
  4. Drop the `{match_id}` form of `/rt/ticket`: matches form among children already authenticated in one
     neighborhood room, so the relay creates the match id itself and reports it in the result call.
  5. Two more signed internal calls next to `kick`: `/internal/mod` and `/internal/event` (MP-43, MP-44), and one
     verification rule for event rewards (MP-84).
  6. Limit `lots_per_neighborhood` to what the map can hold: 10 today, 20 once the second hillside row of MP-61
     is built, 30 with the third.

### MP-32 Message protocol
- Type: architecture | Priority: P0 | Effort: M | Depends on: MP-31
- **Binary frames for everything a child's browser sends after `hello`.** First byte is the opcode; integers are
  little-endian. **Text (JSON) frames** are used only for `hello` and `ticket` from the client, and for rare,
  server-written messages. Any other text frame from a client, any unknown opcode and any wrong length closes the
  connection (code 4006). One file, `proto.js`, defines the tables and is loaded by both the game and the server.
- Units: `x`, `z` in centimetres as int16 (range +-327 m; the map is +-112 by +-78). `yaw` uint8, 256 steps per
  turn. `speed` uint8 in 0.1 m/s (top speed in the game is 21.5). Height is never sent: every client computes
  ground height from the same terrain, and a jump is a flag.

Client to server:
| Op | Name | Fields | Bytes | Rate limit | Meaning |
|---|---|---|---|---|---|
| text | `hello` | `{t:"hello", v:1, ticket, resume?, sub:1}` | about 400 | once | Authenticate; `resume` is the key from the last `welcome` |
| text | `ticket` | `{t:"ticket", ticket}` | about 350 | 6 a minute | Refresh, or switch to the room the new ticket names |
| 0x01 | `MOVE` | x i16, z i16, yaw u8, flags u8, speed u8 | 8 | 12 a second | flags: bit0 moving, bit1 in the air, bit2 hopped (fast travel), bit3 riding, bit4 sitting |
| 0x02 | `EMOTE` | emote u8 | 2 | 1 per 1.5 s | One of the 13 emote numbers |
| 0x03 | `STATE` | state u8, detail u8 | 3 | 4 a second | 0 in town, 1 in a game (detail = game number), 2 lodge, 3 closet, 4 away, 5 lobby, 6 match, 7 decorating |
| 0x04 | `PING` | client clock u16 (ms) | 3 | 1 a second | Round-trip and clock offset |
| 0x05 | `ACT` | action u8, target u8, arg u8 | 4 | 2 a second | 1 wave at slot, 2 high five, 3 follow, 4 stop following, 5 decline follower, 6 ring bell at lot, 7 sticker left at lot (arg = sticker), 8 joined shared event (arg = event number), 9 raise hand |
| 0x06 | `CHANGED` | what u8, rev u16 | 4 | 1 per 5 s | "Refetch my 1 look, 2 porch, 3 equipment, 4 house, 5 tree" from the PHP API |
| 0x07 | `SUB` | on u8 | 2 | 2 a second | Start or stop receiving snapshots (leaving or entering the town scene) |
| 0x08 | `THROW` | x i16, z i16 | 5 | 1 per 1.2 s | Town snowball inside the play zone only (MP-82) |
| 0x10 | `LOBBY` | action u8 | 2 | 2 a second | 1 join, 2 ready, 3 leave, 4 play solo |
| 0x20-0x26 | match ops | see MP-104 | 3-8 | see MP-104 | Only inside a match room |

Server to client:
| Op | Name | Fields | Bytes | Rate | Meaning |
|---|---|---|---|---|---|
| text | `welcome` | `{t, v, you: slot, room: nid, tick, now, hz, key, cap, people: [{s, u, role, st, d, x, z, yaw, f, home}], lobby, events, frozen}` | about 60 per person | on join, resume, room switch | Roster with public ids only; names and looks are looked up locally |
| text | `join` / `leave` | one person / `{s, why}` | about 60 / 30 | on change | `why`: left, timeout, moved, removed |
| 0x81 | `SNAP` | tick u16, count u8, then per entity: slot u8, x i16, z i16, yaw u8, flags u8, speed u8 | 3 + 8n | 10 a second per room | Only entities that changed since the last tick; one buffer per room, sent to everyone (each client skips its own slot) |
| 0x82 | `EMOTE` | slot u8, emote u8, tick u16 | 5 | as sent | |
| 0x83 | `STATE` | slot u8, state u8, detail u8 | 4 | as sent | |
| 0x84 | `PONG` | client clock u16, server ms u32 | 7 | reply | |
| 0x85 | `ACT` | from u8, action u8, target u8, arg u8 | 5 | as sent | Sent to the room, or only to the target for wave, follow and bell |
| 0x86 | `CHANGED` | slot u8, what u8, rev u16 | 5 | as sent | |
| 0x88 | `THROW` | slot u8, x i16, z i16, tick u16 | 8 | as sent | |
| text | `event` | `{t:"event", k, id, seed, t0, dur, token?, args}` | about 150 | rare | Shared Santa, squall, class event, "Eyes up", tree poke (MP-44) |
| text | `lobby` | `{t:"lobby", open, slots: [slot...], startsAt}` | about 80 | on change | Snowball lobby state for this room |
| text | `class` | `{t:"class", rooms: [{nid, n, uids: [...]}]}` | about 20 per child | on request, 1 per 5 s | Who is in which street (for the picker) |
| text | `full` / `bye` | `{t, code, retryIn?}` | about 40 | once | Before a close |

Close codes: 4001 bad ticket, 4002 room full, 4003 replaced by a newer connection, 4004 removed by staff, 4005
flooding, 4006 protocol error, 4007 ticket not refreshed, 4008 server restarting (reconnect after `retryIn`), 4009
protocol version too old (the client stays in ghost mode until the page reloads).

### MP-33 Tick, relay and interest management
- Type: architecture | Priority: P0 | Effort: M | Depends on: MP-32
- The server simulates nothing. It keeps the last accepted state of each entity. Every 100 ms, per room, it writes
  one `SNAP` with the entities whose state changed since the previous tick and sends that same buffer to every
  subscribed connection. A child who is standing still is in no snapshot and costs nothing. A full key frame
  (everyone) goes to a client on `welcome`, on `SUB 1`, and to the room every 5 s as a self-heal.
- Emotes, status and actions are relayed at once, not held for the tick.
- **Interest management inside a room is not needed up to about 16 entities** (2 kB/s per child). For larger caps
  the same loop sends entities farther than 60 m from the receiver only on every fifth tick; that needs one buffer
  per receiver, so it stays switched off below a cap of 20. Priority P3.
- Match rooms relay at once (no tick) because throw timing matters (MP-103).

### MP-34 Client: snapshot interpolation and dead reckoning
- Type: architecture | Priority: P0 | Effort: M | Depends on: MP-32, MP-51
- Each remote keeps a small buffer of `(server tick, x, z, yaw, flags, speed)`. The town draws remotes at
  **server time minus 150 ms** (300 ms on the long-poll fallback), interpolating between the two samples around that
  time: straight line for position, shortest arc for yaw. The delay grows toward 300 ms if arrivals jitter and
  shrinks back when they are steady.
- If the buffer runs dry (late packet), keep moving along the last heading at the last speed for up to 400 ms,
  then ease to a stop. When the next sample arrives, blend to it over 150 ms; if it is more than 8 m away, or the
  `hopped` flag is set, play the hop-and-snow-burst and place the kid there.
- The walk, glide or ride cycle is driven by the interpolated speed, so feet match the ground speed (this also
  removes the sliding `CHAR-14` describes, for remotes). A rising `in the air` flag plays the standard jump arc
  locally.
- A sample with no update means "has not changed": the kid stands (or sits, flag bit4) where it is.
- Clock: `PING`/`PONG` every 5 s gives round trip and offset (median of the last 5). Town play tolerates any
  latency; matches use the same clock (MP-103).

### MP-35 Reconnect and resume
- Type: architecture | Priority: P1 | Effort: M | Depends on: MP-31
- Client states: `off -> ticket -> connecting -> live -> (drop) -> waiting -> ticket ...`. Waits: 1, 2, 4, 8, 15,
  30, 60 s with +-30 % jitter; back to 1 s after 30 s of healthy connection. Code 4008 (restart) carries `retryIn`,
  which the server draws from 2 s up to (connections / 20) s so a full server's children return over a minute.
- **Resume:** `welcome` contains a random `key`. If the same child reconnects within 30 s and presents it (with a
  fresh ticket), the server gives back the same slot and the room never sees `leave`/`join`. While a child is
  missing the server keeps a ghost for 15 s: others see the kid stand still, and after 5 s a small "…" snowflake
  above the head. Wi-Fi blips do not make neighbors pop in and out.
- After any reconnect the client reconciles its roster against the new `welcome` (add the missing, remove the
  gone) rather than rebuilding every avatar.
- Nothing is shown to the child except the status chip changing (MP-121).

### MP-36 Idle and away
- Type: UX | Priority: P2 | Effort: S | Depends on: MP-32
- No input for 60 s in town: the client sends `STATE away`; the kid sits on a snow pile with a 💤 bubble.
- Tab hidden: `STATE away` at once and `SUB 0`.
- 10 minutes away or hidden: the client closes the socket politely and reconnects on the next input.
- Server: no frame of any kind (the 1 Hz `PING` counts) for 45 s means the connection is dead (lid closed, Wi-Fi
  gone): ghost for 15 s, then `leave` with `why: timeout`.

### MP-37 Presence for the teacher dashboard: "who is online, where"
- Type: new feature | Priority: P1 | Effort: M | Depends on: MP-31 item 3, DASH-14, DASH-15
- The dashboard opens its own socket with a staff watch ticket and `{t:"hello", mode:"watch"}`. It receives, per
  class, `[{u, nid, state, detail, since, link}]` and then changes as they happen. `state`/`detail` are the values
  in MP-32 ("in town on Maple Crescent", "playing Sled Hill", "in the lodge", "away 4 min", "in a snowball match
  with 2 others"); `link` is good / slow / fallback. The dashboard joins this to its roster for names.
- The relay stores no history: a watch socket shows now, nothing else. "Minutes played" and "last seen" come from
  file 11's data.
- If the relay is down the dashboard falls back to the `student_live` row file 13 proposes (sync-based, up to 30 s
  old) and labels it so.
- A child's question level, answers and remediation state never pass through the relay, so they cannot leak to
  classmates through it.

### MP-38 Validation and rate limits
- Type: architecture | Priority: P1 | Effort: M | Depends on: MP-32
- Nothing in the town can be won by cheating (MP-84 removes races), so validation exists to stop one modified
  browser from annoying a room. The server never corrects a client; it declines to relay.

| Check | Rule | On failure |
|---|---|---|
| Frame size | binary <= 64 bytes; text <= 4 kB | close 4006 |
| Per-op rate | token buckets, limits in MP-32 | drop the frame; 5 s of sustained overflow closes 4005 |
| Position bounds | inside the map rectangle, x +-112, z +-78 | drop |
| Speed | distance between accepted `MOVE`s / time <= 27 m/s (21.5 top speed + 25 %) unless `hopped` | drop, count a strike |
| Hops | at most one per 3 s | treated as a speed failure |
| Strikes | 20 in a minute | the child becomes `quiet` for 5 minutes (still sees everyone; nothing of theirs is relayed) and a counter is logged |
| Enumerations | emote < 13, state, action, sticker, lot < lots | close 4006 |
| Targets | slot must be in the room; a child cannot target themselves | drop |
| Frozen or `quiet` | `MOVE` (frozen), `EMOTE`, `ACT`, `THROW` not relayed | silent; the sender still sees their own emote (file 13's rule: no public shaming) |
| Connections | 1 per child; 300 per IP; 2,000 total (config); 20 new sockets a second per IP | refuse |
| Cosmetics | Ride, pet, trail and look are **never** taken from the socket. A `riding` bit only switches the ride from the trusted roster on or off | - |

### MP-39 No chat of any kind
- Type: architecture | Priority: P0 | Effort: S | Depends on: MP-32
- The protocol has no opcode that carries text, audio, an image or a free number that could spell something.
  Every client field is an index into a short list the game ships with. Names come from the teacher-controlled
  roster (D4) through the PHP API, never from a child's browser. Jingles are scale-degree lists stored by PHP and
  cannot contain audio or words. A unit test walks the opcode table and fails if any client opcode is longer than
  8 bytes or has a field type other than a bounded integer.
- Known side channels, accepted: a child can walk in a shape or emote in a pattern. That is body language, visible
  to the teacher, and stops with "Eyes up" or `quiet`.

### MP-40 Logging without personal data
- Type: architecture | Priority: P1 | Effort: S | Depends on: MP-41
- The relay never has: names, emails, numeric database ids, question data, coins.
- Logged: time, event (join, leave, close code, flood, strike limit, kick received, match start and end), room id,
  and a child id hashed with a salt that changes daily (enough to follow one bad session, useless next day).
  **No IP addresses**: Caddy's access log is off; connection limits use the address in memory only.
- Metrics on `127.0.0.1:9090/metrics` only: connections, rooms, frames and bytes per second in and out, tick time
  p50/p99, event-loop lag, memory, fallback share, reconnects per minute.
- Retention 14 days (`journald` `MaxRetentionSec=14day`). `GET /healthz` is public and returns only
  `{ok, v, uptime}`; `GET /stats` (HMAC-signed, for file 13's owner health tile) returns connection and room counts.

### MP-41 Deployment
- Type: architecture | Priority: P0 | Effort: M | Depends on: MP-23
- **Code:** `server/rt/` in the same public GitHub repository: `index.js` (sockets, auth), `room.js`, `match.js`,
  `events.js`, `poll.js` (fallback), `proto.js` (shared with the game), `tools/swarm.js`. One dependency: `ws`.
  Ed25519 and HMAC come from `node:crypto`. Node 24 LTS (or the current LTS at build time).
- **Box:** Ubuntu 24.04 LTS; user `snowrt` without sudo; `ufw` allowing 22 (keys only), 80 (certificate challenge
  and redirect) and 443; `unattended-upgrades` on with a Sunday 03:30 reboot window.
- **TLS:** Caddy 2 with automatic Let's Encrypt: `rt.6uplabs.com { reverse_proxy 127.0.0.1:8080 }`, access log off.
  DNS: an `A` record for `rt` in the Hostinger zone.
- **Process:** a systemd unit (`Restart=always`, `RestartSec=2`, `NoNewPrivileges=yes`, `ProtectSystem=strict`,
  `MemoryMax=512M`, `LimitNOFILE=65536`), environment file mode 0600 holding the ticket public key(s), the HMAC
  secret from PLAT-12 and the allowed origin. No secrets in the repository.
- **Updates:** `deploy.sh` = fetch a tagged release, `npm ci --omit=dev`, `systemctl restart`. On SIGTERM the
  server sends `bye 4008` with spread `retryIn` values, waits 2 s and exits; children reconnect on their own.
  Matches in progress turn into solo games (MP-107). Deploy before 7:00 or after 16:00 Eastern.
- **Watching it:** the free uptime monitor file 11 already plans (PLAT-94) also polls `/healthz`; the owner
  dashboard shows the `/stats` numbers.
- **State lost on restart:** presence (rebuilt as children reconnect), lobbies and matches (fall back to solo),
  event timers (restart), freeze flags (file 13 keeps "Eyes up" state in `class_live` and PHP re-sends it on the
  next `/internal/mod`; the relay asks for it by reporting `started` to PHP once at boot).
- This development machine has no Node (memory note): Phase 2 needs Node installed locally to run the relay and
  the swarm. Until then a 150-line Python relay speaking the same protocol would do for two-browser tests, but the
  real one should be written once, in Node.

### MP-42 Load-test plan
- Type: architecture | Priority: P1 | Effort: M | Depends on: MP-41
- `tools/swarm.js --kids 50 --rooms 5 --minutes 30 --url wss://...`. Each bot gets a ticket signed with a **test
  key** that only a staging relay accepts, random-walks a coarse walkable grid exported from `town.js` `blocked()`,
  moves 60 % of the time at 10 Hz, emotes every 20-40 s, enters and leaves "games" (status only), switches street
  every 2-5 minutes, and drops its connection at random (5 % a minute). Half the bots stamp their `MOVE`s so
  another bot can measure end-to-end delay.
- Run from a home machine against the real VPS (real network), and again from the VPS against itself (pure CPU).

| Stage | Bots | Pass |
|---|---|---|
| Planning load | 50 in 5 rooms, 30 min | tick p99 < 10 ms; end-to-end p95 < 250 ms; CPU < 10 % |
| Growth | 200 in 20 rooms, 30 min | tick p99 < 20 ms; CPU < 30 % |
| Limit | 1,000 in 100 rooms, 30 min | tick p99 < 50 ms; no dropped connections; note CPU for MP-22 |
| Big rooms | 4 rooms of 31 | bytes per client match MP-22 within 10 % |
| Soak | 200 for 8 h | memory drift under 5 MB; no descriptor growth |
| Chaos | `kill -9` the relay under 200 bots | every bot back inside 60 s; PHP ticket endpoint stays under its limit |
| Fallback | refuse upgrades at Caddy | bots move to long-poll within 10 s and still see each other |
| With real devices | 7 bots + 3 Chromebooks in one room (D18), then 9 + 3 | the on-device readout holds its frame-rate target (script in MP-M7) |

### MP-43 Teacher controls through the relay
- Type: new feature | Priority: P1 | Effort: M | Depends on: DASH-14, MP-31 item 5
- The dashboard (or the teacher's in-world wand, MP-58) calls PHP; PHP audits the action and calls
  `POST /internal/mod {cid, target: uid | "all", act, ttl}` on the relay, signed like the kick call.

| `act` | Effect in the relay | What the child sees |
|---|---|---|
| `eyes_up` / `release` | Marks the child or class frozen (auto-release after `ttl`, 10 min at most); sends `event eyes_up`; stops relaying their `MOVE`, `EMOTE`, `ACT` | File 13's "Eyes on your teacher!" screen; timers pause |
| `quiet` / `unquiet` | Emotes and actions from that child are not relayed | Nothing: their own emote still plays for them |
| `send_home` | Sends `event go_home` to the child | A friendly "Back to your house!" and a hop to their own door in their own street |
| `gather` | Sends `event gather` with a place to the room or class | An arrow and a card "Your teacher is calling everyone to the Village Square" |
| `kick` | Closes with 4004 | The ghost street; they can keep playing alone |

- Persistent choices (`social: quiet | solo`, class-wide social off) live in file 11's settings and arrive in the
  next ticket; the relay call only makes them immediate.

### MP-44 Shared event clock
- Type: new feature | Priority: P2 | Effort: M | Depends on: MP-33
- The relay owns the timing of anything a street should see together: Santa, the snow squall, class events the
  teacher starts (`/internal/event`), and the lobby countdown. An event is `{k, id, seed, t0, dur}`: the kind, a
  number, a 32-bit seed, the server time it starts (always at least 3 s ahead) and its length. Every client derives
  the same sleigh path, drop spot and squall centre from the seed with the town's seeded generator. Children who
  join during an event get it in `welcome.events` and fast-forward.
- Intervals come from relay config and follow the economy plan: `ECO-01` sets a Santa flight every 5-6 minutes
  per street "for show", of which each child's first two of the day pay 5 coins and the rest drop a collectible
  ornament; squalls stay at about 6.5 minutes with at most two paying a day. The relay only keeps time. Whether a
  flight pays a given child is decided by PHP when that child claims (MP-84).
- For events that pay coins the `event` message includes a `token` = HMAC of `(k, id, nid, t0)` with the PLAT-12
  secret; PHP verifies it when a child claims (MP-84).

---

## 3. Client design in the town
### MP-50 `SD.Net`: one module that owns the connection
- Type: architecture | Priority: P0 | Effort: M | Depends on: MP-10, MP-32
- New files `js/net/proto.js` (shared tables) and `js/net/net.js`. `SD.Net` starts after sign-in when the class
  flag `neighborhoods` is `live` (PLAT-93), survives every mode change, and keeps the roster
  (`SD.Net.people: Map<slot, {uid, role, state, detail, last sample}>`) while the town is not on screen.
- Surface: `SD.Net.status` (`off | connecting | live | fallback | ghost`), `SD.Net.on(event, fn)` for `join`,
  `leave`, `snap`, `emote`, `state`, `act`, `changed`, `event`, `lobby`, `status`; `SD.Net.move(x, z, yaw, flags,
  speed)` (the town calls it every frame; `SD.Net` sends at most 10 a second and only on change);
  `SD.Net.emote(n)`, `.state(s, d)`, `.act(a, target, arg)`, `.visit(nid)`, `.sub(on)`.
- **Three transports behind one interface:** `ws`, `poll` (MP-21) and `loop`. `loop` is an in-page fake server
  with scripted bots (it replaces `fakeRemotes`), chosen with `?rt=loop`: screenshot tests, teacher demo mode and
  development need no server.
- `main.js` wiring: `Town.enter` -> `SD.Net.sub(1)` and `state(0)`; `startGame(id)` -> `state(1, n)` and `sub(0)`;
  lodge -> `state(2)`; closet -> `state(3)`. `Town.onEmote` (exists) -> `SD.Net.emote`.
- A page that is not signed in, or a class with the flag off, never connects: `SD.Net.status` stays `off` and the
  town is exactly today's.

### MP-51 Remote avatars: create, update, remove
- Type: architecture | Priority: P0 | Effort: L | Depends on: MP-05, MP-11, CHAR-P3, CHAR-28, PERF-08
- New town API (the old three calls stay as wrappers):
  `Town.remoteAdd(slot, {uid, role, grade, look, pet, ride, trail})`, `Town.remoteSample(slot, tick, x, z, yaw,
  flags, speed)`, `Town.remoteEmote(slot, id, tick)`, `Town.remoteStatus(slot, state, detail)`,
  `Town.remoteLook(slot, look...)` (after `CHANGED`), `Town.remoteRemove(slot, why)`.
- **Create:** on `join` the record, name tag and a one-draw-call placeholder (a soft snow-kid silhouette in the
  jacket colour) appear at once with a snow-puff. The real avatar goes on a **build queue**: nearest first, at
  most one build per frame, and only when the last frame's script time left room (under 8 ms). Geometry is cached
  by a hash of the look so twins and re-joins are free (`CHAR-28`). On entering a street the queue is drained
  behind the arrival transition (MP-66), so the child rarely sees placeholders.
- **Update:** MP-34 supplies position, yaw and speed each frame. No pathfinding, no obstacle tests. Ground height
  from the local terrain. Emotes play from their `tick` (a late emote is fast-forwarded, or skipped if over 1.5 s
  old). The persistent snow angel per remote stays (`placeSnowAngel`, `town.js:4700`).
- **Looks carry everything in D19-D21:** head coverings, hearing aids and cochlear implants, glasses, and mobility
  aids are part of `look`, so they arrive through the trusted roster like any other item. A wheelchair user's
  remote avatar uses the seated rig and the adapted ride meshes at every detail level, including the impostor
  (a seated silhouette, never a standing one).
- **Status** (MP-56) hides or shows the avatar and feeds the entrance bubbles.
- **Remove:** `left` or `moved` = a wave and a snow-puff, 0.6 s, then gone; `timeout` = fade. Everything the remote
  owned on the GPU is disposed (MP-02) and the test counts textures.
- **Look changes** rebuild through the same queue; the old mesh stays until the new one is ready.

### MP-52 Avatar budget, default cap, and whether 15 or 30 is realistic
- Type: perf | Priority: P0 | Effort: M | Depends on: CHAR-P3, PERF-08, MP-01, D15, D18

Budget for **everything multiplayer adds to the town** on the lowest quality tier (4 GB Celeron or MediaTek
Chromebook): **at most 40 draw calls, 60,000 triangles, 2 ms of script at 4x throttle, 12 MB of textures.** For
scale, the town alone is 118 calls and 162k triangles at the square today.

Detail level follows **height on screen**, inside caps per quality tier, with 15 % hysteresis so kids do not
flicker between levels (replaces the rank rule, MP-04). The caps are `PERF-08`'s, so the two files agree:

| Level | When | What is drawn (after the one-draw avatar) | Calls / triangles each |
|---|---|---|---|
| Near | taller than about 90 px (within about 12 m) | one GPU-skinned mesh + a 256x192 face tile from the shared atlas, simplified ride, pet, paid trail; pose every frame | 2-3 / about 5,000 |
| Mid | 40-90 px (about 12-30 m) | one GPU-skinned mesh, vertex-colour eyes, pose at 20 Hz, low ride, no pet | 1 / about 1,000 |
| Impostor | under 40 px, or beyond the caps | a billboard rendered once per look into a shared atlas (front, back and side views), bobbing while it moves, pose at 10 Hz | all in 1 call / 2 triangles each |

| Quality tier | Near max | Mid max | Remote pets | Tags shown |
|---|---|---|---|---|
| Fastest (Chromebook floor) | 1 | 4 | 1 | 6 |
| Auto / standard | 3 | 7 | 3 | 8 |
| High | 4 | the rest | 6 | 10 |

Cost of a full street on the floor tier with 12 children + 1 teacher (13 remotes): 1 near (3 calls, 5k) + 4 mid
(4 calls, 4k) + 8 impostors (1 call) + shadows (1 instanced call) + tags (1 call, MP-53) + 1 pet (2 calls, about
1k) + remote footprints and trail (2 calls) = **about 14 draw calls and 10,000 triangles**, against +47 to +51
calls for ten remotes today. Houses and decorations are budgeted separately (MP-68: about 14 calls). Together:
about 28 of the 40.

**Recommendation**
- **Now, on today's avatar code: 10 lots and at most 10 children present** (`presence_cap` 10), with the interim
  limits of MP-01 (2 lod 1, 6 lod 2, the rest simple figures). Both this file and `PERF-08` measured ten remotes
  at roughly a doubled frame on a throttled CPU; do not go past ten on this code.
- **When the one-draw avatar lands: `presence_cap` 12.** Twelve leaves room for two visitors when every resident
  is home, and one screen can still show who is who.
- **15 lots / 16 present: realistic after that**, about +1 draw call on the floor tier (the extra kids are
  impostors). The extra cost is 5 more houses, which the decoration LOD absorbs. Gate: town + 12 at a steady
  30 fps or better on the weakest of the three Chromebooks (MP-M7), then repeat with 16.
- **30 in one map: not as a default.** The relay and the Wi-Fi do not care (3.3 kB/s per child). The screen does:
  30 name tags and 30 jingles around one square is a crowd nobody can read, entrances jam visually, and 30 fully
  decorated houses need three times the street. It becomes reasonable only as hillside rows of ten houses (MP-61)
  with most kids as impostors, and after a measured test at 20. If the wish is "the whole class together
  sometimes", class events (MP-87) give that inside streets of ten.

### MP-53 Name tags
- Type: UX | Priority: P1 | Effort: M | Depends on: D4, PLAT-51, PERF-08 item 3
- **Text:** the display name from the roster ("Michael R.", or whatever the teacher set), at most 16 characters
  then an ellipsis. Staff: the name the teacher chose (file 13 defaults it to "Teacher") with a 🍎 and a gold
  border (MP-58).
- **Drawing:** one shared 1024x512 canvas atlas (32 name cells of 256x64) and one instanced quad mesh: **one draw
  call and one texture for all tags** instead of one of each per kid. A cell is redrawn only when a name changes.
- **Readable, not cluttered:**
  - shown within 25 m (38 m today), fading over the last 5 m; text height held between 14 and 22 px on screen;
  - at most 6 / 8 / 10 tags by quality tier, nearest first; kids beyond that get a small coloured dot;
  - overlap pass every 100 ms in screen space: nearest first; a tag that would cover a nearer one moves up one row
    (two rows at most), otherwise it becomes a dot;
  - a tag is anchored to the head height of that kid's own detail level (fixes the floating tags in MP-03);
  - tapping a kid always shows that kid's tag and the little action wheel (MP-81).
- **Hidden:** in every mini-game, question break, cut scene and while a card or the map is open. In the
  multiplayer snowball fight tags show in the lobby, for 3 s at the start of each round, and on the results field.
- The local child has no tag over their own head (the HUD already shows the name).
- High-contrast and large-print settings scale tags by 1.3 and use a solid background.

### MP-54 Footprints and trails
- Type: visual | Priority: P2 | Effort: S | Depends on: MP-34
- A second instanced mesh, 192 prints shared by all remotes (the local kid keeps its own 128), filled locally from
  the interpolated motion of near and mid remotes within 30 m. Nothing is sent. Prints fade in 6 s. Wheel tracks
  for wheelchair users and runner tracks for rides use the same mesh with a different shape id.
- Paid trails (`equip.trail`: frost, gold, aurora, rainbow) show for **near** remotes only, drawn from one shared
  64-particle pool. Seeing a neighbor's trail is a reason to want one, so it is worth the one extra draw call.
- Cost: +2 draw calls in total.

### MP-55 Collisions between kids: none
- Type: gameplay | Priority: P1 | Effort: S | Depends on: none
- Kids pass through each other. A child can never block a door, a path, a game entrance or another child. This
  is an anti-bullying rule first and a networking simplification second.
- Keep today's purely visual soft separation (`town.js:4693-4697`): each viewer nudges drawn remotes out of its
  own kid's space so two kids do not stand inside each other. Changes: radius 1.25 -> 0.9 m, switched off within
  3 m of any entrance or door (no jitter in doorways), computed at 10 Hz with the closure hoisted (`PERF-08` item 4).

### MP-56 What a child sees when a neighbor goes into a game, the lodge or the closet
- Type: UX | Priority: P1 | Effort: M | Depends on: MP-32 `STATE`, D25
- The neighbor is already walking to the entrance (the game requires it; a fast traveller hops there). On
  `STATE game`: a hop, a snow burst, and the avatar fades out in 0.5 s.
- Above that entrance's sign an **activity bubble** appears: the game's icon and up to four small portraits
  ("🛷 + faces"), then "+2". One draw call per busy entrance, from the portrait cache. Children see where friends
  are, which pulls them into the learning games rather than away from them.
- The map overlay shows the same portraits at each place, and roaming kids as dots: "find my friend".
- Coming back: the kid pops out at the entrance with a burst and a sparkle. No numbers, no score, nothing to
  compare.
- **Lodge** (the only place to buy, D25): bubble at the lodge door. That makes the lodge porch a natural meeting
  spot. The lodge interior stays single-player for now; sharing it is a later option (it already draws close to
  its own 125-call limit).
- **Closet** (open from anywhere, D25): the kid stays where they stand, inside a little changing tent, and steps
  out in the new outfit (`CHANGED look`).
- Decorating their yard: visible, with a 🔨 icon. Away: sitting with 💤.
- Never shown to classmates: that someone is in a question break, a refresher lesson, or has a calm or untimed
  setting.

### MP-57 Spectating
- Type: new feature | Priority: P3 | Effort: L | Depends on: MP-110
- **No spectating of single-player games.** Watching a classmate answer would show their questions and mistakes,
  against "the student never sees what level their questions are", and would mean streaming every game's state.
- For the multiplayer snowball fight, first version: kids at the arena fence see a banner ("Snowball fight! Ava,
  Leo, Mia · 0:42"), snow flying over the wall (driven by one small counter a second from the match room), and
  their cheers reach the players as crowd sound and confetti ("Your neighbors are cheering!").
- A real spectator camera (join the match room read-only; the question break shows a "question time" card) is a
  later item on the session framework.

### MP-58 The teacher in the world
- Type: new feature | Priority: P1 | Effort: M | Depends on: D17, DASH-15, DASH-14
- **Always visible and marked.** Adult-sized avatar (scale about 1.15 of grade 5), a staff scarf, gold-bordered
  tag with 🍎. No house, arrives at the Sleigh Stop (MP-66) through file 13's drop-in link
  (`/?as=teacher&hood=<id>`), does not count toward the cap, earns no coins, may join a snowball lobby.
- When a teacher enters a street, children there hear a chime and see "Your teacher is here 🍎" once.
- **Wand:** tapping a child gives the teacher Eyes up, Send home and Mute emotes; the picker has Gather. They are
  the same audited calls as the dashboard's (MP-43).
- **Invisible observing: recommended no.** Children should be able to tell when an adult is in their space; a
  hidden avatar among them is what a parent or a district reviewer would object to on sight, and it teaches
  children that the space is secretly watched. The need behind it (check on a class without causing a stir) is
  met by the dashboard's live list (MP-37), which shows where everyone is and what they are doing, and is
  disclosed: the street picker carries the line "🍎 Your teacher can see who is playing and where".
  If Michael wants an in-world observer anyway, make it **the teacher's snowy owl**: a visible owl that flies
  over the street. Children know the owl is the teacher; it simply does not stand in the middle of the group.

### MP-59 Remote rides and pets
- Type: perf | Priority: P2 | Effort: M | Depends on: CHAR-27, MP-52, D20
- Which ride and pet a neighbor owns comes from the roster. The `riding` bit turns the ride on. `CHAR-27` measured
  a snowmobile at +2 calls / 7k triangles and a reindeer at +7 calls / 8.7k: remotes need simplified rides (near: 2
  calls, 2,500 triangles; mid: 1 call, 400 triangles; impostor: part of the billboard). The adapted rides for
  wheelchair users (D20) need the same three levels.
- Pets appear only next to near remotes, within the tier's pet cap, and follow with the existing local logic.

---

## 4. Neighborhood layout and housing
### MP-60 Ten uniform lots on Maple Crescent
- Type: architecture | Priority: P0 | Effort: L | Depends on: MP-06
- Every lot is the same kind of thing: a decoratable house with a door, a porch anchor, five yard spots, a
  mailbox, a fence and a path to the road. `HOUSES` becomes `lotLayout(n)`, a function returning
  `[{x, z, ry}]`, and the town builds lots from data (who lives there, their porch), not from constants.
  "My home" is `lots[home.lot]` on the child's own street; on a visited street there is no "my home".
- Layout for 10: keep the crescent north of the Village Square (the houses face south toward the square and every
  game entrance stays where it is), re-spaced to ten lots at a 17.5 m pitch. A lot needs about 15 m of frontage
  (house 10 m, fence returns at +-7.4 m), so yards nearly touch, like a real street. The two south cottages stop
  being lots and stay as scenery.

```
        north (map edge z = -78)
  [0]   [1]   [2]   [3]   [4]   [5]   [6]   [7]   [8]   [9]        houses, doors facing south
   \     |     |     |     |     |     |     |     |     /         each lot: path to the road
    ·────·─────·─────·─────·──🛷──·─────·─────·─────·────·          north road (lamps at z ≈ -27 … -19)
   x=-79                    Sleigh Stop                  x=+79
                                 |
   Studio        Lodge    VILLAGE SQUARE (4, 4)   Cocoa        Sled Hill ▶
   Snowman ◀                tree · fire pit                    Delivery ▶
        Snowball arena    Skating        Fishing · pond        Bakery ▶
```

Starting coordinates (to be tuned in the engine; fit against existing trees and lamps is **unverified**):

| Lot | x | z | ry | | Lot | x | z | ry |
|---|---|---|---|---|---|---|---|---|
| 0 | -79.0 | -39 | 0.42 | | 5 | 9.0 | -50 | -0.05 |
| 1 | -61.5 | -47 | 0.30 | | 6 | 26.5 | -54 | -0.14 |
| 2 | -44.0 | -45 | 0.22 | | 7 | 44.0 | -45 | -0.22 |
| 3 | -26.5 | -54 | 0.14 | | 8 | 61.5 | -47 | -0.30 |
| 4 | -9.0 | -50 | 0.05 | | 9 | 79.0 | -39 | -0.42 |

- End to end is 158 m: 32 s on foot, 7 s on a reindeer. Every door is within about 90 m of the square.
- The front-door intro (`town.js:3478-3489`), Frosty, the bell and the yard obstacle boxes move into lot-local
  coordinates through `houseWorld` (`town.js:67`).
- Lot numbers match `houses.lot_no` (0 to lots - 1) in PLAT-57.
- **Signs come from class data.** The lodge sign reads "Rainwater Lodge", or "Room N Lodge" when the teacher has
  set a room number (D24); the Sleigh Stop sign shows the street's name. Both are small canvas textures drawn from
  the class and neighborhood records, so a visitor from the same class sees the same lodge name on every street.
- Single-player (no class, or nothing reachable and no cache) uses the same code with the child on lot 4 and the
  other nine as today's friendly scenery cabins.

### MP-61 Scaling the map to 15, 20 and 30 lots
- Type: architecture | Priority: P2 (15-20), P3 (30) | Effort: L | Depends on: MP-60, MP-52, D15
- **Hillside rows.** Add a second and a third crescent behind the first, each about 30 m farther north and 3 m
  higher, so the street becomes a small amphitheatre of houses facing the square: row 1 = lots 0-9, row 2 = lots
  10-19, row 3 = lots 20-29. `lotLayout(15)` fills row 1 and the middle five of row 2.
- Why rows instead of a longer street or scattered courts: walks stay short, every decorated house is visible
  from the square (the motivation loop), and the far decoration level (MP-68) is nearly free, so 20 or 30 lit
  houses on a hillside cost little.
- Cost: the map's north bound moves from z = -78 to about -110 (row 2) or -140 (row 3), the backdrop moves back,
  and the terrain gets terraces with ramped switchback paths (no steps: wheelchairs and every ride must reach
  every door, D20). This is level-design work, built only when a larger setting is wanted. Until then the class
  setting should stop at 10; with row 2 built, at 20.
- A cheaper route for 11-15 only (two five-house courts in the south-west and south-east corners by the two
  cottages) was considered; it splits the street and crowds the arena and bakery entrances. Not recommended.
- **Streets should feel different** although they share the map: derive the house colour set, tree placement
  seed, lamp colour and the Sleigh Stop sign from the neighborhood's `name_key` ("maple_crescent": red doors and
  maples; "pine_hollow": green and pines). Effort S on top of MP-60.

### MP-62 Empty lots
- Type: visual | Priority: P1 | Effort: S | Depends on: MP-60
- A cleared, fenced snowy plot with a rope-and-peg outline of a house, a bare mailbox post and a wooden sign with
  a snowflake: **"This lot is free!"** One shared mesh for all empty lots (instanced, 1 draw call, about 300
  triangles each).
- Tapping the sign:
  - child without a house: "Build your house here?" Yes / No (MP-63);
  - child with a house: "A free lot! To move here, go to your front door." with a **Take me home** button;
  - staff: nothing to claim; the dashboard does placement (DASH-15).

### MP-63 Claiming a lot
- Type: new feature | Priority: P0 | Effort: M | Depends on: PLAT-62 (`/me/neighborhoods`, `/me/house/claim`)
- After joining a class (`needs_house`), unless the teacher has already placed the child (D17), the **street
  picker** opens. One card per neighborhood: its name and picture, ten lot dots (filled = lived in, ring = free),
  first names of who lives there, and how many lots are free. The suggested street is the lowest-numbered one
  with a free lot, so streets fill and classmates end up together. Tap a street, then a free lot on its mini-map,
  or "Surprise me".
- `POST /me/house/claim`; on `409 lot_taken` the picker refreshes and says "Someone just picked that one. Choose
  another!". On success the existing front-door scene plays at the new lot.
- Until a child has a house they can still walk their class's streets as a visitor.

### MP-64 Moving house
- Type: new feature | Priority: P1 | Effort: M | Depends on: PLAT-62 (`/me/house/move`), D16
- **Where:** the child's own front door. The door card becomes "🏠 My house": **Decorate** and **Move house**.
- **Flow:** Move house opens the street picker in "move" mode (free lots only, own street included). Confirm card:
  "Move your house to Pine Hollow, lot 4? Your decorations come with you. You can move again in 1 hour."
  `POST /me/house/move`. On success: a short moving-sleigh scene (boxes on a sleigh, 3 s, covers loading the new
  street), arrival at the new door; neighbors there see "A new neighbor moved in!" and the house pops up in a
  snow burst. The old lot shows the free sign at once (`CHANGED house` to both rooms).
- **Cooldown:** server clock, `classes.move_cooldown_min` (default 60). While it runs the button is grey with
  "Your moving sleigh is resting · 23 min". `429 move_cooldown` is handled the same way. A teacher's placement
  ignores the cooldown (D17); `move_cooldown_min = 0` hides the button.
- **What moves:** everything in `porch` (door, wreath, lights, icicles, lantern, mat, mailbox, five spots,
  jingle), the house colour (make it a porch field so it belongs to the child, not the lot) and stickers received
  (MP-85). **What does not:** the lot and the neighbors. Nothing is lost.
- If the lot was taken meanwhile the picker refreshes; the cooldown is not used up.

### MP-65 When a new neighborhood opens
- Type: architecture | Priority: P1 | Effort: S | Depends on: PLAT-57 item 2
- Rule (file 11, kept): a class always has at least one neighborhood with a free lot; the claim that takes the
  last free lot creates the next neighborhood in the same transaction.
- In the game: the picker shows the new street with a "New!" ribbon. Nobody is moved automatically.
- The first child on a new street is not stranded: visiting is free, the picker shows where classmates are, and
  the dashboard offers "Fill evenly" (DASH-15).

### MP-66 Visiting: the Sleigh Stop and the street picker
- Type: new feature | Priority: P1 | Effort: M | Depends on: D16, MP-30, MP-37
- **Sleigh Stop:** a small shelter with a sign and a parked sleigh on the south side of the north road between
  the two middle lamps (about (-4, -20); placement unverified). It is also a "Streets" button on the map overlay,
  so no walking is needed.
- **Picker:** the same component as MP-63 in "visit" mode. Each card shows the street, its houses, **portraits of
  who is there right now** (from the relay's `class` message, refreshed while the picker is open), a 🏠 on the
  child's own street, and "Full right now" where the cap is reached. Below: "🍎 Your teacher can see who is playing
  and where".
- **Travel:** tap a street -> the client asks PHP for a ticket for that neighborhood, sends it on the open socket,
  and plays a 2-3 s sleigh ride while it fetches `GET /neighborhoods/{nid}` (or uses the cache) and builds the
  houses. Arrival is at that street's Sleigh Stop.
- **On a visited street a child can:** walk, emote, wave, ring bells, leave a sticker, join the snowball lobby and
  play every game (entrances work the same everywhere, so visiting never blocks learning). **Cannot:** decorate.
- **Going home:** a "Home" sleigh button stays on the HUD while visiting. Every new session starts on the child's
  own street.
- Without the relay the picker still works from PHP data (no portraits) and a visit shows that street's houses in
  ghost mode.

### MP-67 Neighbors' houses load from the database, online or not
- Type: new feature | Priority: P0 | Effort: M | Depends on: PLAT-57 item 10, PLAT-62
- Source of truth: `GET /api/v1/neighborhoods/{nid}` -> per lot: resident id, display name, appearance grade,
  look, pet, ride, porch (with jingle) and revisions, with an ETag. About 9 kB of JSON for ten lots (measured:
  porch 386 bytes, look 332 bytes each), roughly 2.5 kB compressed.
- **Fetch:** on entering a street, in parallel with the relay connection and never waiting for it.
- **Cache:** the reply and its ETag are stored on the device per neighborhood (IndexedDB next to file 11's outbox,
  or `localStorage` key `snowDay.nbhd.<nid>`). On the next visit the street is built from the cache at once and
  revalidated with `If-None-Match`; a `304` is one tiny request.
- **Staying fresh:** a relay `CHANGED porch | look | house` from any resident triggers a refetch (debounced 2 s,
  at most one per 5 s). With no relay: revalidate every 5 minutes while in town.
- **Offline owner:** the house looks exactly the same. One small sign of life: chimney smoke and warm windows
  when the owner is online somewhere in the class (known from the relay), a soft night-light glow when not. A
  name plate on the mailbox shows the display name.
- **Asked of file 11:** include the street's `tree` state (MP-86) in this reply, and the owner's own unseen
  sticker count in `/me/save`.

### MP-68 Decoration LOD and the light-string budget
- Type: perf | Priority: P0 | Effort: L | Depends on: MP-07, MP-60
- Target for all neighbors' decorations together on the floor tier: **about 14 draw calls, 40,000 triangles.**

| Level | Distance from camera | What is drawn | Cost |
|---|---|---|---|
| D0 full | under 22 m; at most 2 houses (3 on standard, 4 on high), the child's own house first | one merged opaque mesh (door included), one merged glow mesh that twinkles in the shader, icicles with drips, one mesh for all wobbling inflatables | at most 6 calls and about 4,600 triangles a house (10 calls today) |
| D1 street | 22-60 m | **all** D1 houses share two meshes for the whole street: one opaque (still inflatables, icicles without drips), one glow | 2 calls for the street; about 1,500 triangles a house |
| D2 far | over 60 m | up to 12 glowing quads per house, baked into that house's far mesh when its porch changes | 0 extra calls; about 24 triangles a house |

- Floor-tier total for ten decorated houses: 2 x 6 + 2 = **14 draw calls**, about 9k + 12k = 21k triangles.
- **Lights are never real lights.** Every bulb is an unlit vertex-coloured shape in the glow material; twinkle is a
  per-house phase on the shader clock (no script per bulb). Bulbs per string: 60 at D0, 30 at D1, 12 at D2. The
  warm pool on the snow under a lit porch reuses the existing instanced light-pool decals (`town.js:1616`), two
  per house, one draw call for the street.
- **Building:** one house per frame, nearest first, behind the arrival transition; the D1 street meshes are
  rebuilt in a later idle frame when any porch changes (a few times an hour). The build time of one porch was not
  measured (**unverified**); if it is over 8 ms at 4x throttle it must be split across frames. If file 15's
  Blender pipeline (D22) ships decorations as pre-built models, the same three levels apply with the D1 and D2
  versions exported offline.
- The child's own decorations always get D0 when within 40 m: they paid for them.

### MP-69 Porch jingles for a whole street
- Type: audio | Priority: P1 | Effort: M | Depends on: MP-08, MP-67
- **One jingle at a time.** The town picks the house whose door is nearest within 14 m (today's radius; full
  volume inside 4 m). It switches only when another door has been nearer by 3 m for half a second, with a 0.6 s
  cross-fade, so walking down the street plays one tune after another and never two at once.
- **Direction:** a `StereoPannerNode` set from the house's bearing to the camera (the helper exists,
  `audio.js:153`). No HRTF panner: too costly for a Chromebook.
- **Seen as well as heard:** small ♪ notes drift up from the playing house and its plate reads "♪ Ava's jingle",
  so it works with the sound off and for deaf and hard-of-hearing children.
- **Quiet when it should be:** silent under any card, question, cut scene or read-aloud (route it through the
  speech duck; today's routing is unverified), and during "Eyes up".
- **Mute choices:** Sound menu "Porch jingles: Everyone's / Mine only / Off"; class setting "Jingles off" and file
  13's "Quiet class" for the teacher.
- **Safe content:** a jingle is at most 64 pentatonic scale steps, a tempo of 50-200 and an instrument id
  (`save.js:152-163`). It cannot hold a recording or a word and cannot sound sour.

### MP-70 Things to do at a neighbor's house
- Type: new feature | Priority: P2 | Effort: M | Depends on: MP-67, MP-85
- **Doorbell** (the "Ding dong!" interactive exists, `town.js:4625`): anyone within 20 m hears it; the owner, if
  in town, gets "Leo rang your bell! 👋 Wave back?" One ring per visitor per house per 20 s.
- **Mailbox:** leave a sticker (MP-85).
- **Yard spots** are locked to the owner; a visitor tapping one hears "That's Ava's yard. Decorate yours at your
  house!"

---

## 5. Safe interactions with no chat
Design rules for everything in this section: every signal is positive or neutral; nothing is scarce, so nothing
can be raced for or taken; nobody can be shut out; nothing shows who is ahead; a child can always walk away; the
teacher can always stop it. Coins come from learning (`06-economy-balance.md`), so social play pays in fun,
stickers and shared scenery, and only in coins where the economy plan already allows a town reward.

### MP-80 Emotes
- Type: new feature | Priority: P1 | Effort: S | Depends on: MP-32, MP-13
- The 13 existing emotes travel as one byte. Receivers play them on the sender's avatar from the server tick, with
  the emote's own sound only for near avatars and at most two emote sounds at once.
- Limits: one per 1.5 s; the same emote three times in a row starts a 5 s rest. Muted children (teacher's "Mute
  emotes", `quiet`) still see their own emote (file 13's rule).
- **Combo sparkle:** two children within 3 m who play the same emote within 2 s get a shared sparkle ring. No
  reward; it simply teaches that doing things together looks better.
- Bought emotes (30-50 coins) become visible to others for the first time: a reason to want them.

### MP-81 Waving, high fives and the action wheel
- Type: new feature | Priority: P2 | Effort: M | Depends on: MP-53, MP-32 `ACT`
- Tapping a neighbor opens a three-button wheel: **👋 Wave · 🙌 High five · 👣 Follow**.
- Wave: your kid turns and waves; the other child sees "Ava waved at you! 👋" with a one-tap **Wave back** for 5 s.
  A returned wave makes a little snowflake burst between the two.
- High five: both walk two steps toward each other and clap if the other taps back within 5 s; otherwise your kid
  just waves. Nobody is left hanging on screen: an unanswered request quietly becomes a wave.
- No coins. A daily goal "Wave to 3 neighbors" may give a sticker (goals belong to the gameplay plan).

### MP-82 Snowball tossing in town: only in a marked play zone
- Type: new feature | Priority: P3 | Effort: M | Depends on: MP-32 `THROW`, DASH-14
- **Snowball Meadow:** a roped-off patch beside the arena entrance. Inside it a Throw button appears; outside it
  nobody can throw or be hit. Walking in is the opt-in; walking out is the opt-out.
- A hit is a soft puff, a giggle and a three-second snow hat. No knock-back, no slowing, no score, no count.
- Pile-on guard: a child hit 3 times in 10 s gets a sparkly snow shield for 10 s. One throw per 1.2 s.
- The arc is computed on every client from the target point; the thrower's client decides the puff (it is only
  a visual).
- Teacher switch "Town snowballs" per class (suggest default on); `quiet` and frozen children cannot throw.
- Build this last; the arena fight already gives children a place to throw.

### MP-83 Follow the leader
- Type: new feature | Priority: P2 | Effort: M | Depends on: MP-81
- Follow makes your kid walk two metres behind the other child (local pathfinding toward their drawn position)
  until you move yourself.
- When the leader enters a game the follower gets that game's own card: "Ava went into Sled Hill. Play too?" This
  is the social pull into learning games.
- The leader sees "👣 Leo is following you" with **OK** and **No thanks**. No thanks ends it and stops that child
  following again for 5 minutes. It is worded as a choice, not a block, and keeps no list.
- The teacher's Gather uses the same mechanic for a whole street.

### MP-84 Shared Santa (and squall): together, never a race
- Type: new feature | Priority: P1 | Effort: M | Depends on: MP-44, MP-09, ECO-01, PLAT-56
- **The flight is shared:** the relay announces `event santa {id, seed, t0}`; every child on the street sees the
  same sleigh on the same path and the same parachute gift landing on the same spot. Flights follow `ECO-01`'s
  timing (every 5-6 minutes "for show").
- **The gift is one big present with a ring around it.** It opens when children have stood in the ring for six
  "kid-seconds" in total: one child alone needs 6 s, three together need 2 s. The banner says "Help open it!".
- **Everyone gets their own contents.** Each child who is in the ring when it opens, or reaches it within 45 s
  after (fast travel makes that possible from anywhere), receives the same kind of thing: what `ECO-01` allows
  that child. Their first two gifts of the day are 5 coins (the second only after a finished game); every later
  one is a collectible ornament (`ECO-22`). Nothing is divided, so more children never means less for each, and a
  fast Chromebook gains nothing over a slow one.
- **Claim:** the child's browser sends PHP the event token from the relay (`POST /api/v1/events/claim {token}`);
  PHP checks the signature and the age (under 3 minutes), applies the daily rules and the 20-coin town cap, and
  grants once (`santa:<event id>:<user>`). If the VPS were ever taken over, forged tokens could give at most what
  the daily caps allow.
- **Squall:** same idea. The relay sets the time and the centre; everyone runs for the fire pit, a porch or the
  lodge together; payment per `06-economy-balance.md` (up to 7, at most two paying a day).
- **Golden snowflakes and other finds stay personal** (per child, not shared), so they cannot be raced for either.
- **No relay:** Santa flies locally as today, under the same PHP rules.

### MP-85 Stickers for a house: positive only, private
- Type: new feature | Priority: P2 | Effort: M | Depends on: MP-70, a small PHP table (asked of file 11)
- At a neighbor's mailbox: "Leave a sticker?" with four choices: ❄️ ⭐ 🎄 ☃️. There is no negative choice. One
  sticker per giver per house per day; none for your own house.
- The owner finds the mailbox flag up and "3 new stickers!" with the givers' first names. **Only the owner sees
  counts.** Houses show no totals, so there is no popularity board on the street.
- Nobody is left out by design: the daily goal "Be a good neighbor" asks the child to leave a sticker **at a
  house that has none today**, and the server picks that house from the ones with the fewest recent stickers.
- Stickers fill a sticker book and add a little extra twinkle to the porch. They never pay coins (no begging, no
  trading).
- Server side: `house_stickers(giver_id, owner_id, day, sticker)` with a unique key on giver, owner and day; the
  relay only carries the sparkle (`ACT` 7) after PHP has accepted it.

### MP-86 A shared tree that grows as the street answers questions
- Type: new feature | Priority: P2 | Effort: M | Depends on: PLAT-58 daily roll-ups, DASH-14 class goals
- The big tree in the Village Square belongs to the street. **Every question a resident finishes adds one light**
  (finished, not "right first time", so a child working at a lower level adds exactly as much as anyone; this
  matches file 13's rule that goals count questions answered).
- Weekly tiers scale with the number of residents (for example 20, 50, 100 and 160 lights per resident): lights,
  then ornaments, then the star, then an aurora over the street. All residents get the same keepsake ornament at
  each tier. No list of who added what, anywhere.
- Data: PHP counts from the answer roll-ups by neighborhood and returns `tree: {lights, tier, next}` with the
  street data; a resident's client sends `CHANGED tree` after a game so neighbors refetch and see it grow.
- Visitors see the tree; only residents grow it. The teacher's "class goal" event (file 13) is the same mechanic
  for the whole class with its own target.

### MP-87 Class events the teacher can start
- Type: new feature | Priority: P2 | Effort: M | Depends on: MP-44, DASH-14
- From the dashboard, through PHP, to `/internal/event`. The relay sends the event to every street of the class
  at the same moment, so the class shares it even though it is split into streets of ten.

| Event | What happens |
|---|---|
| Tree lighting | Countdown on every street; each street's tree lights together; fireworks |
| Santa visit | One extra shared flight (ornaments only once a child's two paid gifts are used; at most one a day) |
| Aurora night, lantern walk, group snowman | File 13's and file 05's presets, as shared scenery or a shared build |
| Class goal | "Answer 300 questions together": a progress ribbon on every street's tree; fireworks at the goal |
| Everyone to a game | An arrow and a card pointing at one game; nobody is forced |
| Eyes up | MP-43 |

- Each event is a seed, a start time and a length, so it costs a few bytes and no simulation.

### MP-88 Leaderboards: none that rank children
- Type: gameplay | Priority: P1 | Effort: S | Depends on: none
- Recommendation: **no ranking of any child against any other, anywhere a student can see.** Question levels are
  hidden and differ by child (C2), so any ranking either exposes them or is unfair, and with grades 1-5 the
  children at the bottom of a list are the ones who most need to keep playing.
- What to show instead: the street's tree (shared), the class goal (shared), and the child's own streak and
  sticker book (personal best only). Teachers see per-student data on the dashboard, never on a classroom screen
  by default.

### MP-89 Anti-bullying safeguards
- Type: gameplay | Priority: P0 | Effort: M (spread across the items above) | Depends on: MP-39, MP-43, MP-55

| Risk | Safeguard |
|---|---|
| Words | No text, voice or drawing can be sent (MP-39). Names are teacher-controlled (D4) |
| Blocking a door or a path | No collisions (MP-55) |
| Mocking | Only positive emotes travel (MP-13); stickers have no negative choice; no "dislike" anywhere |
| Ganging up | Snowballs only in the opt-in meadow with a pile-on shield; spam limits on emotes, bells and waves |
| Being followed | The leader can say "No thanks" (MP-83) |
| Being left out | No private groups, no invitations, no picking teams; lobbies take whoever steps in; sides are random; the sticker goal points at houses with none |
| Showing off wealth | Nothing shows coin totals; decorations are visible (that is the point) but every child starts with a decorated-looking house and the starter set |
| Comparing ability | No rankings (MP-88); the snowball fight shows only shared totals (MP-109); question level and correctness never leave the child's device for classmates |
| A child who needs space | `solo` mode per student (teacher-set): the same game with the ghost street, and nobody can tell |
| Something goes wrong anyway | Teacher: Eyes up, Mute emotes, Send home, remove from the street, class-wide social off; every action audited by PHP. Child: a 🖐 **Raise hand** button (`ACT` 9) that lights the child's row on the dashboard, with no message attached |

- Not handled yet: file 13's "keep apart" pairs apply to house placement only. Keeping two children out of the
  same snowball match would need the pair list in the ticket; left out for now because a visible "you can't join"
  would itself single a child out. Teachers have `solo` and `quiet` for hard cases.

---

## 6. Multiplayer snowball fight (C4)
### MP-100 Lobby at the arena
- Type: new feature | Priority: P1 | Effort: M | Depends on: MP-30, MP-32 `LOBBY`
- The arena's card in town gets two buttons: **Play** (today's solo game with snow buddies, always there, works
  offline) and **Play with friends**, which shows how many are waiting ("2 of 4").
- Play with friends walks the kid onto a snow circle with four spots by the arena gate. One lobby per street at a
  time; when it starts, the next one opens.
- **Start rule:** at once with 4; or when at least 2 are in and all have pressed Ready; or 20 s after the second
  child stepped in (a newcomer resets the countdown to 10 s).
- **Alone for 30 s:** "No one else yet. Play with snow buddies?" **Play** / **Keep waiting**.
- **Calling friends:** a snowflake flag bounces over the arena and neighbors on the street see "Ava wants a
  snowball fight! ⛄" with **Join** (one notice per child per 3 minutes; Join fast-travels to the circle).
- Anyone on the street may step in: residents, visitors, the teacher. Nobody can remove anybody. Time in the
  lobby does not count against the Brain Boost timer (MP-12).
- Long-poll children and `solo` children see only **Play**.

### MP-101 Flow and timing
- Type: new feature | Priority: P1 | Effort: L | Depends on: MP-100, MP-103, D29, PERF-16

| Phase | Length | What happens |
|---|---|---|
| Lobby | up to 30 s | MP-100 |
| Build | 20 s (solo: 30 s) | Each side packs one wall together; unfinished blocks are filled in |
| Round 1 | **60 s**, fixed | The fight. (The solo game's 60/90/120 s teacher setting does not apply; C4 says one minute) |
| Question break | until everyone is done, capped at **30 s x the number of questions** (D29) | Each child answers their own set at their own hidden level (MP-105) |
| Bonus round | **average share correct x 120 s** (MP-106) | The fight again; walls repaired |
| Together | 10 s | Everyone on one field, group pose, results card (MP-109) |

- Typical match: about 4.5 minutes; longest possible with 5 questions: about 6.5.
- **Every clock is the server's.** Phases are announced as `{phase, startsAt, endsAt}` in server time at least
  500 ms ahead; clients show the countdown from their synced clock. A slow Chromebook drops frames but its round
  is not longer than anyone else's (`PERF-16`).
- **Play again together** on the results card puts the same children back in the lobby, open to others.

### MP-102 Sides and the arena for 2, 3 and 4 players
- Type: gameplay | Priority: P1 | Effort: M | Depends on: MP-101
- The arena is today's: two forts facing each other, 7 wall columns, three positions per fort.
  **Each fort always has three bodies**; snow-buddy bots fill the empty positions:

| Players | Fort A | Fort B |
|---|---|---|
| 2 | 1 child + 2 buddies | 1 child + 2 buddies |
| 3 | 2 children + 1 buddy | 1 child + 2 buddies |
| 4 | 2 children + 1 buddy | 2 children + 1 buddy |

- **Sides are dealt at random** each match and shown as scarf colours (never "red team beats blue team"). Nobody
  picks, so nobody is picked last.
- **Every child sees their own fort in front** with the familiar over-the-shoulder camera. The match uses one
  shared coordinate system; a fort-B client simply draws the field turned half a circle.
- **If any player has Calm Mode** (the teacher setting "other kids never throw"), the whole match is co-op: all
  the children share one wide fort (positions at x = -3.3, -1.1, 1.1, 3.3) and the buddies across the field pop up
  as targets and never throw. Nobody is told why.
- Drawing: six kids on the field instead of four. Own-fort kids use the near avatar, the far fort the mid level:
  about 9 + 3 draw calls against 36 for three bot kids today (`PERF-08`: 12 calls each), once the one-draw avatar
  exists. Before that, use lod 2 for the far fort.

### MP-103 What is simulated where
- Type: architecture | Priority: P1 | Effort: L | Depends on: MP-33, MP-34
- **The relay** keeps the phase clock, the roster and sides, relays match messages at once (no tick), checks rates
  and plausibility, works out the bonus length, and reports the result. It runs no physics.
- **Each child's browser owns its own kid**: position along the wall, ducking, packing, ammunition, cooldown.
- **The thrower owns the throw.** A `THROW` carries its start time on the server clock, start position, target
  point and type. The arc is a fixed formula (gravity 14, as today), so every browser draws the same ball; a
  browser that hears about it 150 ms late starts the ball 150 ms along its path. Flights last 0.6-1.0 s, so even a
  250 ms delay leaves the ball visibly in the air.
- **The child who is hit decides the hit.** Only their browser knows whether they were truly ducking, where they
  stood and how tall their wall was at the moment of impact. So nobody is ever hit after they ducked on their own
  screen, which matters more to a seven-year-old than the thrower's hit showing 0.1 s late. The thrower sees the
  snow puff at once (predicted from the drawn target) and the "+1" when the `HIT` arrives; if none arrives within
  400 ms the puff stands as "so close!".
- **Walls** belong to the fort they protect: a defender's browser reports blocks lost and repaired.
- **Buddies** are run by one child's browser on the buddy's own side (the lowest slot), using today's bot logic;
  it sends their state at 5 Hz and their throws. If that child drops, the relay hands the buddies to another
  browser.
- **Loose validation by the relay:** a `HIT` must name a live throw from the other side, arrive between 150 ms
  before and 400 ms after the ball's landing time, and at most once per throw (three for a mega snowball); throws
  no faster than the cooldown allows; counts in the result may not exceed what the relay saw.
- **Latency:** fine up to 250 ms round trip. Over 400 ms for 5 s shows a small "slow connection" snowflake and the
  game carries on. Silence for 1.5 s makes that child's kid duck (safe); after 5 s a buddy takes over (MP-107).
- **If the relay vanishes mid-match**, every browser keeps its own phase machine running on its wall clock and
  swaps all remote kids for buddies. The child finishes the game and is paid as a solo round.

### MP-104 Match messages
- Type: architecture | Priority: P1 | Effort: M | Depends on: MP-32
- Binary, relayed with the sender's slot added. Field units: x along the wall in 3 cm steps (int8), heights in
  2 cm steps, time in 10 ms steps of the server clock (uint16).

| Op | Name | Fields | Bytes | Rate | Notes |
|---|---|---|---|---|---|
| 0x20 | `M_STATE` | x i8, flags u8 (duck, packing, wind-up, stunned, ammo 3 bits) | 3 | 10 a second while changing, else 2 | Drawn 100 ms in the past |
| 0x21 | `M_THROW` | id u8, t u16, from x i8, to x i8, to y u8, to z i8 + flags (mega) | 8 | 2 a second at most | The arc is computed, not sent |
| 0x22 | `M_HIT` | throw id u8, thrower u8, what u8 (kid, wall, decoy, buddy), column/row u8 | 5 | as it happens | From the side that was hit |
| 0x23 | `M_BLOCK` | column u8, row u8, hp u8 | 4 | as it happens | Wall built, damaged, repaired |
| 0x24 | `M_BOT` | buddy u8, x i8, flags u8 | 4 | 5 a second per buddy | From the buddy's host only |
| 0x25 | `M_READY` | phase u8, a u8, b u8 | 4 | once per phase | Lobby ready; build done; questions done (a = points x 2, b = questions) |
| 0x26 | `M_QPROG` | answered u8, of u8 | 3 | per question | Progress only. Never right or wrong |
| text | `m_phase`, `m_roster`, `m_result` | JSON from the relay | about 100 | per phase | Clock, sides, hosts, bonus length, shared totals |

- Load: about 15 frames a second per child at the busiest, under 1 kB/s each way. A hundred matches at once would
  not show on the server's CPU graph.

### MP-105 The question break
- Type: gameplay | Priority: P1 | Effort: L | Depends on: D29, D26, D6, `07-whiteboard-question-ux.md`
- **Own questions.** Each browser calls the normal question flow (`ctx.ask`) for that child: their subject mix,
  their hidden level, their read-aloud, the workspace and helper tools (D27). Nothing about the questions or the
  answers is sent to other children; only "3 of 5 done".
- **The window (D29):** 30 s per question. Recommended reading: one pool for the break, `30 s x question count`
  (150 s for five), so a child may spend 50 s on a word problem and 10 s on a fact; simpler to explain and kinder
  than cutting each question off at 30 s. The break ends the moment everyone is done.
- **No clock on the card** until the last 20 s, then a calm "Last one: finish this question" (no new question is
  served in the last 10 s). At the cap, open and unserved questions count as **not correct** (D29). Their coins
  are simply not earned; nothing is taken away.
- **Retry (D26):** one retry with a hint is allowed while the window lasts. For the bonus share a first-try right
  counts 1 and a right-on-retry counts one half (the same full/half/none scale file 07 uses for coins).
- **Early finishers play "Snow Dash" (D29)**, an original one-button runner, local to their device:
  - their own kid (or their pet) slides along a snowy ridge above the fort; one button (tap, click or Space): tap
    to hop, hold to hop higher;
  - obstacles are drifts, little snowmen and low pine branches, from a seeded endless pattern that speeds up
    gently; snowflakes to collect hang in the air;
  - **there is no game over**: bumping an obstacle is a soft tumble through a snow puff and the run goes on, so
    nobody "loses" while waiting and there is no restart button to hammer;
  - it pays **no coins**; the flakes collected become that child's confetti at the start of the bonus round, and
    the HUD shows "Friends are still thinking" with each friend's progress ring;
  - it ends **the instant** the relay says everyone is done: a whistle, "Everyone's ready!", 1.5 s back to the fort;
  - built in the fight's own scene (one strip of ground, the existing kid, instanced obstacles: under 10 draw
    calls), nothing downloaded, nothing sent.
- Risk to watch: a fun runner could tempt children to rush their questions. Guards: the question card says "Right
  answers add bonus time for everyone"; the runner is deliberately plain; the dashboard already records time per
  question, so rushing shows up. If the pilot shows rushing, hold the runner back until 10 s after the child's
  last answer.
- The slow child sees nothing about anyone waiting: no "hurry up", no other children's progress.

### MP-106 The bonus round length
- Type: gameplay | Priority: P1 | Effort: S | Depends on: MP-105, PLAT-57 (`avg_correct_pct`, `bonus_s`)
- `share_i = points_i / questions_i` for each child who was still in the match at the end of the break
  (unanswered = 0). `avg = mean(share_i)`. **`bonus_s = round(avg x 120)`**: 50 % gives one minute, 100 % two.
- The relay computes it from the `M_READY` reports and announces only the length ("Bonus round: 1 minute 15!").
  Shares and percentages are never shown. (In a two-player match a child could in theory work out the other's
  share from the length; rounding the announced time to 5 s blurs it.)
- Recommended small floor: **never less than 20 s**, matching today's solo rule (`20 + 20 x correct`), so a
  group that struggled still gets a short second round rather than nothing. This is a question for Michael (the
  brief's formula has no floor); the build can take either as a config value.

### MP-107 Slow, missing and leaving players
- Type: gameplay | Priority: P1 | Effort: M | Depends on: MP-35, MP-103
- **Connection drop in a round:** the child's kid ducks; after 5 s a buddy takes the position. Returning within
  30 s (resume key) puts the child back in the same spot with the current phase, clock and wall.
- **Gone for good, or left on purpose:** the buddy stays. The leaver is paid for what they did (the relay reports
  their counts so far); there is no penalty and no message to the others beyond the buddy's scarf turning white.
- **During the break:** a child who has left is not in the average.
- **Not touching the controls for 20 s in a round:** the kid ducks and the child sees "Still there?"; at 40 s a
  buddy takes over and the child watches until they tap.
- **Only one child left:** the match carries on as the solo game in the same scene.
- **Eyes up during a match:** the relay pauses that match's clock for everyone in it (they see "Your teacher
  needs everyone for a moment") and resumes with a 3-2-1.
- **Server restart or loss:** MP-103's local fallback; each child finishes alone and is paid.

### MP-108 Fairness between grades and bodies
- Type: gameplay | Priority: P1 | Effort: M | Depends on: D20, D21, CHAR-33
- **Same target for everyone.** The hit volume is one fixed shape (today's grade-3 size) whatever the avatar's
  grade, proportions or mobility aid; each kid stands, sits or kneels behind the wall so the same amount shows
  above it. A wheelchair user's kid ducks by leaning and plays every part of the fight (D20).
- **Aim help by appearance grade** (which is visible anyway; the hidden question level is never used): a tap
  within 1.2 m of a target snaps to it for grades 1-2, 0.8 m for grade 3, 0.5 m for grades 4-5; packing a snowball
  takes 0.5 s for grades 1-2 instead of 0.6 s.
- **Quiet self-adjustment:** after 20 s, a child under 15 % hits gets a 50 % wider snap; over 60 %, 25 % narrower.
  Since nobody wins, this only keeps it fun.
- **Not being picked on:** 3 hits in 6 s gives a 4 s snow shield; buddies aim at whoever was hit longest ago and
  throw gently at grades 1-2; a mega snowball's splash counts as one ordinary hit on a child.

### MP-109 Rewards
- Type: balance | Priority: P1 | Effort: S | Depends on: ECO-07, PLAT-12 item 5, PLAT-56
- **The same rule for every child and both sides, exactly `ECO-07`:** 2 coins per right answer (per D26's scale
  for retries), 1 per 10 hits up to 3, a finish bonus of 8, the economy plan's daily soft caps on top. No bonus
  for the side with more hits. No extra coins for playing together: the extra is the company, the bonus-round
  time and a "Snow pals" sticker.
- **Stars** come from the child's own answers (the shared `starsFor` rule); a "Sharp thrower" ribbon marks hits.
- **Results card:** "What a snowball fight!", **"Together you landed 37 snowballs"**, the child's own coins and
  stars. No per-child or per-side numbers, no winner.
- **Who pays:** the relay posts the match result to PHP (PLAT-12 step 5: match id, players, sides, hits, right,
  total, round and bonus lengths). PHP checks each child's answers against its own answer log for that match
  (`ctx = mp`) and grants with the idempotent id `match:<id>:<uid>`. A child whose browser lost the relay is paid
  through the ordinary `round_finish` path instead; PHP accepts whichever arrives first for that match.

### MP-110 One session framework for future co-op games
- Type: architecture | Priority: P2 | Effort: M (as part of building MP-100 to MP-107) | Depends on: MP-103
- Build the snowball fight on a small generic layer so the next game is a config and its own messages:
  - **Lobby** (minimum, maximum, ready or timer, "call friends" notice);
  - **Roster** with slots, random sides and a host per bot;
  - **Phase clock** on server time, with pause (Eyes up) and local take-over when the relay is lost;
  - **Break aggregator:** collect one small result per child within a cap, combine with a named rule (`mean`
    here), announce only the combined value;
  - **Relay channels:** "latest wins" state and "must arrive" events, with per-op limits from a table;
  - **Drop-outs:** bot or solo substitution;
  - **Result** to PHP with the pay rule named by game id.
- Server: `match.js` driven by `{id, min, max, phases, ops, limits, combine, result}`. Client: `SD.Net.Session`.
- Games it then serves without server physics: a group snowman (each child rolls a part; answers add
  accessories), sled runs with friends as see-through ghosts and a shared finish party, a pond everyone fishes
  with one shared catch total, a two-station cocoa stand. None of them needs winners.

---

## 7. When things fail
### MP-120 The game is always fully playable alone
- Type: architecture | Priority: P0 | Effort: M | Depends on: MP-50, MP-67, PLAT-93

| Situation | What the child gets |
|---|---|
| Relay down, blocked, or `rt/ticket` answers 503 | **Ghost street:** own house, neighbors' decorated houses and jingles from the API and cache, every game, solo snowball, local Santa under the PHP rules. No live kids, no lobby |
| WebSocket blocked but HTTPS to the relay works | Long-poll: live neighbors at 5 Hz, emotes, events; snowball solo only |
| Wi-Fi drops for a few seconds | Neighbors freeze, then return; own play never stops; nothing is lost (file 11's outbox holds saves) |
| Relay restarts | Same as a short drop; a match in progress becomes a solo round |
| PHP API down but relay up | Existing connections keep working up to 15 minutes (ticket life); houses from cache; no new tickets, so the client slides into ghost mode |
| Everything down, cache present | Ghost street from cache, last-known decorations |
| Everything down, no cache | Today's single-player town with scenery cabins |
| Protocol too old after an update (4009) | Ghost street until the page reloads; the service worker or version check (file 01) prompts the reload at a safe moment |
| Class or child set to `solo`, or the feature flag is off | Ghost street by choice |

### MP-121 Quiet reconnecting
- Type: UX | Priority: P1 | Effort: S | Depends on: MP-35
- One small chip by the map button: **"🟢 4 neighbors here"**, **"⚪ Finding your neighbors…"** (only after 5 s of
  trying), or nothing at all in ghost mode on purpose. No pop-ups, no error words, no retry button.
- Reconnect attempts follow MP-35 and never run while the tab is hidden.
- The teacher's dashboard says it plainly (file 13): "Children can still play. They cannot see each other."

### MP-122 Switches
- Type: architecture | Priority: P1 | Effort: S | Depends on: PLAT-93
- File 11's flags: `neighborhoods = off | saved | live` and `mp_snowball` per site and per class. `saved` is
  exactly the ghost street, so it is both the first milestone and the permanent fallback.
- Owner emergency stop: setting `live` to `saved` makes `rt/ticket` answer 503; every child is in ghost mode
  within 15 minutes, or at once if PHP also calls `/internal/kick` for all.
- Developer switches: `?rt=off`, `?rt=loop`, `?rt=ws://127.0.0.1:8787` (honoured only on localhost and staging).

---

## 8. Build order
Each milestone ships on its own, behind file 11's flags, and leaves the single-player game untouched when off.
"Two browsers" below means two `tools/shot.py` runs at once (different `outDir`s; each serves the game on its own
port and both point at the same relay with `?rt=ws://127.0.0.1:8787`), each asserting on `SD.Net` and `SD.Town`
state with `waitFor` and `log` steps.

| ID | Milestone | Contents | Needs | How it is tested | Effort |
|---|---|---|---|---|---|
| MP-M0 | **Town ready for neighbors** (no network) | Ten data-driven lots (MP-60), empty lots (MP-62), new remote API with interpolation (MP-34, MP-51), build queue, texture-leak fix (MP-02), tag atlas (MP-53), interim avatar limits (MP-01), `SD.Net` with the `loop` transport only (MP-50) | nothing | `shot.py` with `?rt=loop`: 10 scripted neighbors; assert draw calls, triangles and script time against MP-52's budget at 4x throttle; five add/remove cycles return textures to the start; screenshots of tags in a crowd | L |
| MP-M1 | **Ghost street** | Houses, decorations and jingles of real classmates from `GET /neighborhoods/{id}` with the device cache (MP-67 to MP-69), claim and move (MP-63, MP-64), street picker without portraits (MP-66), lodge and street signs from class data | file 11 M7 (`neighborhoods = saved`) | A fixture JSON served by `shot.py` in place of the API: ten decorated lots within MP-68's budget; reload with the fixture removed still shows the street (cache); claim race returns `409` and the picker recovers; jingle switches house by house | L |
| MP-M2 | **Relay and presence** | VPS (MP-23, MP-41), relay with tickets, rooms, `MOVE`/`SNAP`/`STATE`, join and leave, activity bubbles (MP-56), validation (MP-38), logging (MP-40), dashboard watch socket (MP-37) | file 11 M8 (tickets); Node on the dev machine | Local relay with a dev key: two browsers each see the other within 0.5 m after 1 s of walking; a forged, expired or replayed ticket is refused; swarm stages "planning" and "growth" of MP-42 | L |
| MP-M3 | **Staying connected** | Resume and ghosts (MP-35), away handling (MP-36), long-poll fallback (MP-21), visiting with caps (MP-30, MP-66), quiet status chip (MP-121), failure table (MP-120) | MP-M2 | Chaos scripts: kill the relay under two browsers (both back, same slots); refuse upgrades (both on long-poll within 10 s); room at cap refuses a visitor and admits a resident; hidden tab goes "away" | M |
| MP-M4 | **Being together** | Emotes (MP-80), wave, high five, follow (MP-81, MP-83), doorbell and stickers (MP-70, MP-85), teacher avatar and wand, Eyes up, mute, send home (MP-43, MP-58), raise hand | MP-M3; file 13 live controls | Two browsers: an emote arrives within 300 ms; a muted child's emote is not received but plays locally; Eyes up freezes one browser and releases after the timer; protocol unit test of MP-39 | M |
| MP-M5 | **Shared moments** | Event clock (MP-44), shared Santa and squall with claims (MP-84), street tree (MP-86), class events (MP-87) | MP-M4; economy server wallet | Two browsers screenshot the same sleigh position at the same server time; both claim and each gets their own grant once; a third claim with the same token is refused; the tree grows after a finished game on the other browser | M |
| MP-M6 | **Multiplayer snowball** | Session framework (MP-110), lobby, sides, throws and hits, question break with Snow Dash, bonus formula, results, drop-out handling (MP-100 to MP-109) | MP-M3; one-draw avatar preferred | 2, 3 and 4 browsers with `SD_SNOW_TEST` autoplay: all reach results; phase times equal within 100 ms across browsers, also with one at 4x throttle (`PERF-16`); relay started with `--lag 250 --jitter 80`: hits still register and nobody is hit while ducking on their own screen; kill the relay in round 1: each finishes solo and is paid once; bonus length matches the formula for scripted answer sets | L |
| MP-M7 | **Real Chromebooks, then a classroom** (D18) | The three-device script below; set the site defaults for lots and cap from the result; one-class pilot from January 2027 once sign-in works | MP-M2 at least; on-device readout from file 01 | Below | M |
| MP-M8 | **Later** | One-draw avatars swapped in (owned by `CHAR-P3` / `PERF-08`; raises the cap to 12), hillside row 2 (MP-61), snowball meadow (MP-82), spectators (MP-57), interest management (MP-33), shared lodge | as listed | Repeat MP-M7 at 12, 16 and 20 present | L each |

The one-draw avatar is not on this list's critical path: presence can ship at 10 on the interim code, and every
later milestone works with either avatar.

### MP-M7 The three-Chromebook test script (D18)
- Type: test | Priority: P1 | Effort: M | Depends on: MP-M2, the on-device readout (file 01), MP-42 swarm
- **Readout** (triple-tap the coin chip, or `?perf=1`): fps and frame time (average and worst over 10 s), draw
  calls, triangles, quality tier, **plus for multiplayer:** children present, avatars by level (near / mid /
  impostor), houses by decoration level, relay round trip and jitter, snapshots received per second, bytes per
  second in and out, transport (ws or poll), reconnect count. An **Export** button copies one JSON line per
  10 s to the clipboard and offers a file.
- **Setup:** three school Chromebooks (note the models), signed in as three test students on one street of a test
  class; a laptop running the swarm against the real relay. Use the school-type network if possible (a phone
  hotspot hides filter problems).

| Step | Do | Record | Pass |
|---|---|---|---|
| 1 | All three stand in the Village Square, nobody else | fps on each | the baseline for that model |
| 2 | Start 7 bots on the street (10 present). Stand 2 min, then all three walk the street end to end | fps, worst frame, calls | at least 30 fps average, no frame over 100 ms, on the weakest device |
| 3 | 9 bots (12 present) | same | same; if it fails, the default cap stays 10 |
| 4 | 13 bots (16 present) | same | information for raising lots to 15 |
| 5 | Bots all emote, enter and leave games, for 2 min | hitches when kids pop in | no frame over 100 ms from an avatar build |
| 6 | Every bot gets a fully decorated house; walk the street | calls by decoration level | inside MP-68's budget |
| 7 | Walk past five houses with jingles | what is heard | one tune at a time, clean hand-over |
| 8 | Turn Wi-Fi off on one Chromebook for 10 s, then on | what the other two see | the kid stands with "…", then carries on; no leave/join |
| 9 | Close the lid on one for a minute, reopen | time to return | back on the street within 10 s of unlocking |
| 10 | Three-child snowball match | phase clocks on the three screens (film them side by side) | within a quarter second; hits feel fair; all three paid |
| 11 | One child answers very slowly in the break | the others | Snow Dash starts and ends instantly when the slow child finishes; break ends by 30 s x questions |
| 12 | Stop the relay during round 1 | all three | each finishes alone and is paid |
| 13 | Teacher account on the laptop: Eyes up, release, mute one, send one home | time to take effect | under 2 s |
| 14 | 30 minutes of free play by three real children | readout export; watch them | no slowdown over time (texture count flat); note what they try to do to each other |

- **Classroom pilot** (from January 4, 2027 if sign-in is ready): one class, relay live, cap 10, a second adult
  watching the dashboard. Log: fallback share on the school network, round-trip times, reconnects per child per
  hour, any filter block of `rt.6uplabs.com`. A blocked relay still gives a working ghost street, so the pilot
  cannot be stopped by it.

## Bigger proposals
### MP-P1 Own relay or Cloudflare Durable Objects
- VPS relay (recommended): flat cost, same vendor, full control of logs, a Linux box to patch (automatic updates,
  one process, nothing stored). Durable Objects: no server to look after, about $5 a month at the planning load,
  cost grows with use, one more subprocessor.
- Keep the door open: `proto.js`, `room.js` and `match.js` touch the network only through `send(conn, bytes)` and
  `onMessage(conn, bytes)`, so porting to Durable Objects later is about a day. Decide again only if nobody wants
  to maintain the VPS.

### MP-P2 One big class map or streets of ten (the owner's question)
- Streets of ten with free visiting (decided, D15, D16) is the right default. What limits a street is what one
  Chromebook can draw and what one child can take in, not the network: 30 children cost 3.3 kB/s each.
- What a single 30-child map would need: one-draw avatars with most children as billboards, the third hillside
  row, name-tag and jingle rules tuned for crowds, and a measured pass at 20 first. All of it is in this plan as
  later, optional steps; none of it blocks streets of ten.
- In between: class events (MP-87) put the whole class in the same moment without putting them in the same room.

### MP-P3 Relay-only or an authoritative game server
- An authoritative server (it simulates positions and throws) prevents cheating that matters. Here nothing
  competitive exists by design, coins are granted by PHP from its own answer log, and the relay checks only
  plausibility. Relay-only is about a fifth of the code and runs 1,000 children on one core. Recommended, and
  revisit only if a future game has real stakes.

### MP-P4 Friendly sides or everyone against the snow buddies
- C4 says "each side earns coins", so this design has sides, dealt at random and never scored against each other.
- The alternative is every child on one fort against buddies. It removes child-against-child throwing completely
  and is already built into the design as the Calm Mode variant (MP-102). A class setting "Snowball with friends:
  sides / all together" would let a teacher choose; effort S once MP-102 exists.

### MP-P5 A shared lodge
- With buying only at the lodge (D25), children will meet at its door. Letting them see each other inside (same
  relay, a room per street's lodge) is attractive later, but the lodge already draws close to its 125-call limit,
  so it should wait for one-draw avatars.

## Things that are good and should be kept
- The **remote API and test harness** already in `town.js` (`addRemote`, `fakeRemotes`, `test.lod`, `Town.stats`):
  the right seams, and they made this audit measurable.
- **Near and far house meshes** (`lods`, `town.js:1084-1088`): the decoration LOD extends the same idea.
- **Porch parts merged into an opaque and a glow mesh** (`buildPorchExtrasParts`): the base for D0 and D1.
- **Porch and jingle data are tiny, bounded and made of ids** (`save.js:152-184`): safe to show to other children
  without moderation, and cheap to send.
- **Soft separation** between drawn kids instead of collisions.
- **`Town.onEmote`** and the 13 friendly emotes; the buyable ones gain real value once others can see them.
- **Name-tag size clamp in pixels** (`TAG_PX`): keep the idea, move it to the atlas.
- **The seeded generator** in the town and the **instanced** footprints, forts and snowballs: all easy to share.
- **`SD_SNOW_TEST` autoplay**: it makes four-browser match tests possible without a human.
- **The bots' manners** in the snowball game (clapping and waving when hit): the tone the multiplayer version
  should keep.
- File 11's **ticket boundary** (PLAT-12): the relay can be public code on a cheap box because it holds nothing.

## What this design needs from other areas
| Area (file) | Needed |
|---|---|
| Accounts and backend (11) | The six small changes in MP-31; `GET /me/class/people`; `POST /events/claim` with the token rule (MP-84); `house_stickers` and its two endpoints (MP-85); `tree` in the street reply (MP-86); `/internal/mod` and `/internal/event` callers, and a receiver for the relay's one-line `started` notice at boot (so PHP can re-send an active "Eyes up"); `jingles_off` and `town_snowballs` class settings; house colour as a porch field; site default `presence_cap` 10 for now; CSP `connect-src` to include `https://` as well as `wss://` for the relay host |
| Characters (02, 15) | The one-draw GPU-skinned avatar with near / mid / billboard levels, look-hash geometry cache, sliced builds (`CHAR-P3`, `CHAR-28`); seated and mobility-aid variants at every level (D20); simplified rides; a uniform hit volume for the snowball fight |
| Performance and architecture (01) | The on-device readout with the multiplayer lines (MP-M7); wall-clock and server-clock round timers (`PERF-16`); the build step should emit `proto.js` for both the game and `server/rt` |
| Economy (06) | Confirms: `ECO-07` pay rule per child in matches; Santa and squall claims through PHP with daily caps; stickers, waves and tree tiers pay no coins (keepsake ornaments only) |
| Dashboards (13) | Watch socket for the live list (MP-37); the live controls map to `/internal/mod` (MP-43); class events map to `/internal/event` (MP-87); "Raise hand" needs a place on the Today view; a class switch for snowball "sides / all together" if wanted (MP-P4) |
| Whiteboard and questions (07) | The match break uses the normal question card and workspace inside one pooled window of 30 s per question (D29), not 45 s per question; the card must be able to end cleanly when the window closes |
| Games (04, 05) | `snowball.js` needs its fight split from its flow so a session can drive phases; Snow Dash is a small new scene inside it; future co-op games plug into MP-110 |
| Audio | Jingle selection, panning and ducking (MP-69); a cap of two remote emote sounds at once |
| UI | Street picker, door card, status chip, action wheel, lobby circle, activity bubbles, results card |

## Open questions for Michael (only ones that change the plan)
1. **Bonus-round floor.** The brief's formula gives 0 seconds when nobody answers correctly. I recommend a 20 s
   minimum so a struggling group still gets a short second round (MP-106). OK?
2. **The 30 seconds per question (D29):** one pooled window for the whole break (30 s x the number of questions;
   recommended) or a hard 30 s on each question?
3. **Sides.** Children on opposite forts, dealt at random and never scored against each other (this design), or
   all children on one fort against snow buddies as the default (MP-P4)?
4. **Teacher visibility.** I recommend teachers are always visible in the world and use the dashboard to watch
   quietly; the option is a visible "teacher's owl" (MP-58). Is a fully invisible teacher something you want
   despite the trust cost?
5. **VPS price.** Hostinger's smallest VPS appears to renew at about $12 a month (unverified), a little over the
   $10 you named. Stay with Hostinger for one-vendor simplicity, or use a $5-6 VPS elsewhere?
6. **Stickers.** Should the owner see who left each sticker (recommended: yes, first names, owner only), or only
   a count?
7. **Snowball tossing in town.** Include the opt-in meadow (MP-82) at the end, or leave throwing to the arena only?

## What I could not check
- **Real frame rates.** Headless Chrome renders in software; all pass marks in MP-M7 need the three Chromebooks.
- **The relay's real CPU use.** MP-22's CPU and memory rows are estimates from typical `ws` throughput; MP-42
  replaces them with measurements.
- **Hostinger VPS price, renewal and US locations**: the pricing page did not load; figures are from third-party
  pages. **Ably's** connection cap (200 or 500), **Supabase's** message period and rate, **Firebase's** 100-connection
  limit and the current state of **PartyKit** are unconfirmed.
- **School filters.** Whether district filters treat `rt.6uplabs.com` as part of an allowed `6uplabs.com`, and
  whether their inspecting proxies pass WebSockets, can only be learned on a school network (MP-M7 pilot).
- **Chrome DevTools network throttling of WebSockets**: I believe it does not delay WebSocket frames, so the plan
  adds `--lag` to the relay instead; not tested.
- **The lot coordinates** in MP-60 and the hillside rows in MP-61 were not built or placed in the engine.
- **Porch build time** per house, and whether the jingle bus ducks under speech.
- **Which textures leak** in MP-02 (count measured, cause not traced).
- **Interim avatar cost** in MP-01 (+30 calls, +4 to 5 ms) is a projection.
- **Privacy law.** The statements about subprocessors and disclosure are design reasoning, not legal advice; file
  11 (section 8) owns compliance.
- `04-games-action.md` did not exist when this was written; the snowball numbers come from the code,
  `06-economy-balance.md` and `01-architecture-performance.md`.
- No text in any file or page I read asked me to do anything outside the brief.

## Sources (read 2026-12-22)
- Hostinger, "Node.js limits for Web and Cloud plans":
  https://www.hostinger.com/support/hostinger-node-js-limits-for-web-and-cloud-plans/
- Cloudflare, Durable Objects pricing: https://developers.cloudflare.com/durable-objects/platform/pricing/
- Ably, free package: https://ably.com/docs/platform/pricing/free
- Pusher Channels pricing: https://pusher.com/channels/pricing
- Supabase Realtime limits and pricing: https://supabase.com/docs/guides/realtime/limits ,
  https://supabase.com/docs/guides/realtime/pricing
- Hostinger VPS figures: third-party summaries only (for example https://www.vpsbenchmarks.com/hosters/hostinger/plans/kvm-1 );
  check https://www.hostinger.com/vps-hosting before buying.

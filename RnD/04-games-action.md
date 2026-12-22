# Action mini-games (sled, snowball, skating, delivery, fishing): audit and improvement plan

## Summary
- All five games start, run and finish. I saw no console errors and no memory leak, and they are inexpensive to draw (30-84 draw calls, 68k-182k triangles at the sampled moments). They look good. The weakness is design depth and rewards.
- **The sled complaint is correct.** A strong Peak rider catches about 114 snowflakes and earns about 46 coins in 90 s. About 63% of that comes from flakes and jumps, not from answers.
- **Skating has an endless coin farm.** Stars come back forever and a round has no time limit.
- **Snowball round 1 is 1 minute**, as asked. But quitting loses all hit and answer coins although the game says "You keep the coins you've already earned", and holding Space scores as well as an expert.
- Half of a sled run (43-51 s of ~90 s) is an empty slope while the question waits.
- Fishing cannot be played with a keyboard. The snowball game swallows the Space key while a question is open.
- Nothing changes between play 1 and play 10: no tracks, goals, visible best scores or medals.
- Biggest wins: shared payout rules, a "Go" button on the sled, stakes for the snowball fort, medals and daily variations, and a multiplayer snowball fight built on the throws the game already has.

## How it works today

**Files** (all under `/run/media/superinodez/SSD1/snow-day/snow-day/`): `js/games/sled.js`, `snowball.js`, `skating.js`, `delivery.js`, `fishing.js`; shell `js/core/games.js`; questions `js/core/questions.js`; money display `js/core/currency.js`; town side `js/core/town.js`.

**Shell.** A game registers with `SD.Games.register({id, enter(ctx), exit})`. `ctx` gives `coins`, `ask`, `every`, `wait`, `onPointer`, `chips`, `actions`, `banner`, `finish`. `ctx.timeScale` is 2.4 when untimed mode is on, 1.6 for switch scanning, otherwise 1. `ctx.finish` (`games.js:366-426`) shows the results card. Stars come from right answers: grades 1-2 show up to 3, grades 3-5 up to 5 (`games.js:428-450`). Snowball overrides this and uses hits.

**Questions.** Snowball uses the question card (`Q.round`) between its rounds. The other four put the answers in the world (gates, signs, fish) using `Q.next({inWorld:true})`, which only draws from skills with short answers. Skills available that way, per grade:

| Grade | Math in-world / all | ELA in-world / all | Prompt length, median / longest | Answers |
|---|---|---|---|---|
| 1 | 4 / 7 | 7 / 8 | 5 / 10 words | 3 |
| 2 | 8 / 10 | 9 / 13 | 5-6 / 10 | 3 |
| 3 | 5 / 9 | 6 / 12 | 5-6 / 10 | 3-4 |
| 4 | 11 / 15 | 6 / 13 | 5-6 / 10 | 3-4 |
| 5 | 11 / 13 | 6 / 16 | 5-6 / 11 | 3-4 |

**Coins** below are base units. Grades 1-2 see x1, grade 3 sees x10, grades 4-5 see $0.25 each.

### Rules as implemented
| | Sled | Snowball | Skating | Delivery | Fishing |
|---|---|---|---|---|---|
| Needs | nothing; Pine needs skis (80), Peak needs snowboard (160) | nothing | skates (30) | snowmobile (400) | nothing |
| Goal | steer through the gate with the right answer | build a fort, hit kids with snowballs | skate through the right gate, collect stars | steer to the sign with the right answer, grab parcels | pick the fish with the right answer |
| Structure | 5 questions, ~90 s | 30 s build, 60 s fight, 3-5 questions, 20-120 s bonus fight; 2.2-3.9 min plus reading | 6 questions, 51-84 s with bots, no limit | 5 stops, ~107 s | 6 fish, ~75-140 s (model) |
| Question timer | held 10.25 s (grades 1-2) or 8.5 s (3-5), then ~2 s to the gates | none | none | 5.75 / 4.25 s lead + ~2.2 s, skippable | none |
| Mouse / touch | drag, or tap left/right to shift 2.6 units | aim and tap, Duck button | tap or drag to a point; tap a gate | drag, tap a sign, Deliver button | tap fish, Drop line, Reel in |
| Keys | arrows, A/D | arrows, A/S/D/W, Space | arrows, WASD | arrows, Enter/Space/Up | **none** |
| Grade differences | longer hold and 3 answers for 1-2 | bigger aim assist, slower kids for 1-2 | explanation time only | lead time | bite window 4 s and auto-catch for 1-2; 3 s for 3-5 |
| Wrong answer | slowed 1.7 s, explanation | explanation, shorter bonus | explanation 3.4-4.2 s, streak reset | still 1 coin | boot or flop, answer shown |
| Fail state | none | none | none | none | none |
| Calm mode | no trick spin, softer flash | rivals never throw | less effect | milder camera and streaks | less effect |

Blind mode replaces every game with an audio quiz (`games.js:24-161`): 2 coins a right answer (delivery 3), +1 on a streak of 3 or more (`games.js:267`).

### Exact reward table
| Game | Source | Base coins | Cap | Learning? | Code |
|---|---|---|---|---|---|
| Sled | right gate | Bunny 2, Pine 3, Peak 3 | 5 gates | yes | `sled.js:35-57`, `1215-1216` |
| Sled | snowflakes | 1 per 5 | **none** | no | `sled.js:1439` |
| Sled | landed jump | 1, plus 2 flakes | **none** | no | `sled.js:1371-1375` |
| Sled | Strong Run (Peak, 3+ right) | 2 | once | yes | `sled.js:1505` |
| Snowball | hits | floor(hits / 2) | **none**, paid at the end only | no | `snowball.js:1453` |
| Snowball | right answers | 1 each | 5, paid at the end only | yes | `snowball.js:1453` |
| Snowball | decoy target | 1 each, paid live | none | no | `snowball.js:853` |
| Skating | right gate | 2, or 3 on a streak of 3+ | 6 gates = 16 | yes | `skating.js:1066` |
| Skating | Ice Stars | 1 per 3 | **none, stars respawn** | no | `skating.js:1114-1116`, `1129` |
| Delivery | right stop | 3, or 4 on a streak of 3+ | 5 stops = 18 | yes | `delivery.js:1221-1224` |
| Delivery | wrong stop | 1 | 5 | no | `delivery.js:1246-1248` |
| Delivery | parcels | 1 per 4 | none | no | `delivery.js:1472-1474` |
| Fishing | right fish | 2 (Arctic Char 3), +1 on a streak of 3+ | 6 fish | yes | `fishing.js:857-860` |
| Fishing | Golden Trout / Treasure | 3 / 4 | 2 bonuses | needs a right answer | `fishing.js:928` |

### Measured income
Bots played on a fast clock; their accuracy and reaction are my assumptions. The strong bot reacts faster than a child, so read it as an upper bound. "n" is completed runs.

| Game, player | n | Coins (min-max) | Seconds | Coins/min | Notes |
|---|---|---|---|---|---|
| Sled Bunny, no steering | 4 | 6.3 (0-12) | 92 | 4.1 | |
| Sled Bunny, weak / average / strong | 4 each | 9.0 / 19.8 / 27.5 | 92 | 5.9 / 12.8 / 18.0 | 23 / 55 / 80 flakes |
| Sled Pine, weak / average / strong | 3 / 2 / 4 | 10.7 / 22.0 / 40.0 | 91 | 7.0 / 14.6 / 26.7 | 28 / 52 / 106 flakes |
| Sled Peak, weak / average / strong | 4 / 1 / 4 | 9.0 / 28 / 45.8 (40-49) | 90 | 6.0 / 18.7 / 30.8 | 22 / 60 / 114 flakes |
| Delivery, no steering | 4 | 8.5 | 109 | 4.7 | 1.3 right |
| Delivery, weak / average / strong | 4 / 3 / 2 | 16 / 22 / 31 | 107 | 9.0 / 12.3 / 17.4 | 16 / 32 / 54 parcels |
| Skating, three bots | 4 each | 4.5 / 22.5 / 19.0 | 84 / 66 / 51 | 3.2 / 20.5 / 22.6 | 1 / 45 / 30 stars |
| **Skating, star farm** | 1 | **57** | 173 | **19.8** | 1 of 6 right, 167 stars |
| Snowball, idle (0 right / 5 right) | 3 each | 0 / 5 | 132 / 232 | 0 / 1.0 | |
| Snowball, weak / average / strong | 3 each | 10.7 / 26.3 / 36.7 | 173 / 215 / 237 | 2.6 / 5.5 / 7.2 | rate includes assumed reading time; 12 / 32 / 45 hits |
| **Snowball, Space key only** | 3 | **36.7** | 237 | **7.2** | same as the strong bot |
| **Snowball, mashing, 0 right** | 3 | 14.7 | 134 | 4.3 | 5 stars |
| Fishing, weak / average / strong | model | 8.2 / 14.7 / 21.3 | 137 / 110 / 88 | 3.6 / 8.0 / 14.4 | Python model, not played |

File 06 measured the same games separately and reached the same conclusions (Peak 22 coins/min average, 29 strong).

**Owner complaint, sled snowflakes: confirmed.** Peak strong run: 114 flakes / 5 = 23 coins, 6 jumps = 6 coins, answers = 17 coins. A run offers about 100-170 flakes, so 20-34 coins are on the slope before any question is answered.
**Owner request, 1-minute first round: confirmed.** `settings.fightRound` defaults to 60 and the in-game clock was at 0:57 shortly after the start.

## Findings

### A. Bugs and exploits

### GA-01 Skating pays forever without answering
- Type: bug - Priority: P1
- Evidence: `skating.js:1129` starts a new wave when all 4 stars are taken; rounds have no time limit. A farming run made 57 coins in 173 s with 1 of 6 right.
- Problem: the best plan is to ignore the question.
- Proposal: one star wave per question; the next wave appears only after an answer. Cap star coins at 3 a game. Do not add a timer, because slow readers need the time. Matches ECO-05.
- Effort: S

### GA-02 Quitting snowball loses coins the game says you keep
- Type: bug - Priority: P1
- Evidence: hits and answers are paid only in `ctx.finish` (`snowball.js:1453`). I quit in the bonus round with 2 right answers: 0 coins gained. The dialog reads "You keep the coins you've already earned" (`main.js:544-551`, `shots/review/audit-04/quit-confirm.jpg`).
- Problem: this is a broken promise, and it happens most when class ends mid-game.
- Proposal: pay each right answer when it is given and each hit milestone when it happens. The results card then only reports the total.
- Effort: S

### GA-03 Snowball blocks the Space key while a question is open
- Type: bug - Priority: P1
- Evidence: `snowball.js:1186-1195` calls `preventDefault` on arrows, WASD and Space in every phase. With an answer focused, Space gave 0 clicks; both "a" and Space came back as prevented.
- Problem: keyboard and switch users cannot pick an answer with Space. When typed answers arrive (decision D6), the letters a, s, d, w and the space bar will not type.
- Proposal: return early when `SD.Q.isOpen()`, the whiteboard is open, or an input has focus. Skating already does this; move that check into one shared key helper in `games.js`.
- Effort: S - Affects: whiteboard and question UX

### GA-04 Fishing cannot be played with a keyboard
- Type: bug - Priority: P1
- Evidence: no key handler in `fishing.js`. Tab, Enter, arrows and Space left the game unchanged at fish 1 with no answer recorded (`fish-4-keys.jpg`).
- Problem: blocks keyboard users, and also switch users unless blind mode is on.
- Proposal: Left/Right or Tab moves a highlight between fish, Enter/Space drops the line and reels in. Number keys 1-4 pick a fish directly.
- Effort: S

### GA-05 No switch-scan or voice path inside any of the five worlds
- Type: bug (accessibility) - Priority: P1
- Evidence: a search of the five files finds no scanning or voice hooks; `timeScale` 1.6 is the only change. Not tested with a switch.
- Problem: gates, signs and fish are drawn in 3D, so page-level scanning cannot reach them.
- Proposal: each game gives the shell a list `ctx.choices([{label, pick()}])`. The shell draws optional large answer buttons and handles scanning, number keys and voice once for all games.
- Effort: M - Depends on: GA-03

### GA-06 In-game coin messages show the wrong amount in grades 3-5
- Type: bug - Priority: P1
- Evidence: at grade 3 a right sled gate showed "+3" while the wallet rose from 5,020 to 5,050. Same pattern in code: `sled.js:1225`, `1380`, `1507`; `skating.js:1082`, `1119`; `snowball.js:855`; `delivery.js:1476`; `fishing.js:857-860`, `928`.
- Problem: a game that teaches money shows two different amounts.
- Proposal: format every amount with `SD.Currency.formatDelta`. Same as ECO-12.
- Effort: S

### GA-07 One hit or one right answer unlocks the snowball achievement
- Type: bug - Priority: P2
- Evidence: from code: it unlocks at score 5 or more (`achievements.js:518`), and one hit scores 10 (`snowball.js:1468`). One right answer scores 20, so no hit is needed either. Not played.
- Proposal: tie it to something real, such as all questions right or 10 blocked snowballs. Rename it, since C4 wants no winners.
- Effort: S

### GA-08 Not steering counts as an answer in delivery
- Type: bug - Priority: P2
- Evidence: `delivery.js:1188` uses the nearest lane. The no-steering bot got 1.3 of 5 right and 8.5 coins.
- Problem: an idle child creates false answer data for the teacher and still earns coins.
- Proposal: if the child gave no input during a question, record "no answer", stop at the signs and wait for a tap.
- Effort: S - Affects: dashboard data

### GA-09 A gap between sled gates is recorded as a wrong answer
- Type: bug - Priority: P2
- Evidence: `sled.js:1203-1205`
- Problem: a steering miss is stored as a learning error and counts against the skill.
- Proposal: widen the gates so they touch, or snap to the nearest gate within the last 0.5 s. If the child did not steer at all, use GA-08's "no answer".
- Effort: S - Affects: dashboard data

### GA-10 The delivery turbo gauge does nothing
- Type: bug - Priority: P2
- Evidence: `turboFuel` fills and drains (`delivery.js:1225`, `1371`, `1493`) but no control spends it. The chip updates only on events; it read 50% in every sample I took.
- Problem: children see a fuel meter they cannot use.
- Proposal: add a Turbo button (key: Shift, or hold Up) that spends fuel between stops. If not, remove the chip.
- Effort: S

### GA-11 Delivery always says every cabin was delivered
- Type: UX - Priority: P3
- Evidence: the first results line is always "Deliveries: 5 of 5 cabins"; the real result is the line below it (`delivery.js:1280-1283`, from code)
- Proposal: drop the first line and lead with "Right answers: 3 of 5", naming the cabins to revisit.
- Effort: S

### GA-12 Delivery passes no score, so it can never have a personal best
- Type: bug - Priority: P2
- Evidence: the `ctx.finish` call in `delivery.js` has no `score`; `save.js:657-660` stores the best from it
- Proposal: pass right x 10 + parcels. - Effort: S - Depends on: GA-40

### GA-13 Possible stall in long automated runs
- Type: bug (**unverified**) - Priority: P2
- Evidence: 8 of 64 fast-clock sled and delivery runs never finished within 400 s. Ten more Peak runs with logging all finished. File 06 saw some of its bots stuck behind an open whiteboard, which may be the same thing.
- Problem: probably my test harness, but an open whiteboard pauses the game (`whiteboard.js:1253-1254`), and a child who cannot find the close button would see a frozen game.
- Proposal: during the build, add a watchdog log for "paused more than 60 s with no visible dialog". Make sure the whiteboard always shows a large "Back to game" button.
- Effort: S

### B. Balance

### GA-14 Sled flakes and jumps out-earn the questions
- Type: balance - Priority: P1 (owner complaint A4)
- Evidence: tables above; 63-71% of average and strong income is flakes and jumps
- Proposal: use ECO-02 so there is one set of numbers: 1 coin per 20 flakes, at most 3 a run and never more than the right gates; jumps give score only. Keep the sound and sparkle every 5 flakes. Give flakes a second use: they fill a boost meter (GA-25).
- Effort: S

### GA-15 Better sled gear multiplies free coins
- Type: balance - Priority: P1
- Evidence: strong runs earn 18 coins/min on Bunny and 31 on Peak
- Proposal: gates pay 2 on every slope. Harder slopes give a small finish bonus (+1 Pine, +2 Peak) and medals.
- Effort: S - Depends on: GA-14

### GA-16 Snowball pays and awards stars for throwing, not learning
- Type: balance - Priority: P1
- Evidence: stars come from hits (`snowball.js:45-48`). Mashing with 0 right answers gave 14.7 coins and 5 stars.
- Proposal: 2 coins a right answer; 1 per 10 hits, at most 3; finish bonus 8 (ECO-07). Stars from right answers, plus a separate "Sharp Thrower" ribbon.
- Effort: S

### GA-17 Holding Space plays snowball as well as an expert
- Type: balance - Priority: P1
- Evidence: Space aims at the nearest kid (`snowball.js:802-808`, `1193`). Space-only bot: 45.3 hits; strong aiming bot: 45.0.
- Problem: no reason to learn to aim.
- Proposal: Space throws at the current aim point, with the arrows moving it and the existing aim assist helping. Keep full auto-aim only for switch mode, calm mode and grades 1-2, and make its throws a little slower (0.9 s between throws, not 0.5).
- Effort: S

### GA-18 Being hit in snowball costs nothing, so the fort has no purpose
- Type: balance - Priority: P1
- Evidence: `snowball.js:899-904` only shows a splat and shakes the camera. The strong bot was hit 70 times and still earned the most.
- Problem: building, ducking and repairing are half of the game but do not matter.
- Proposal: no punishment, but a reward for defending: each blocked snowball charges the Mega Ball meter; 5 blocks give one. A hit makes the child shake off snow for 0.8 s and drops the hit streak. Calm mode keeps today's behaviour.
- Effort: S

### GA-19 Bonus round length does not match requirement C4
- Type: balance - Priority: P2
- Evidence: the bonus is 20 s + 20 s per right answer (`snowball.js:43`). With 3 questions set by the teacher, the longest is 80 s, not 120.
- Proposal: use the same formula as multiplayer: share correct x 120 s. At 0 right, see the open question.
- Effort: S

### GA-20 Wrong delivery stops pay 1 coin
- Type: balance - Priority: P2
- Evidence: `delivery.js:1246-1248`
- Proposal: 0 coins and a friendly wave; the finish bonus rewards effort (ECO-09). - Effort: S

### GA-21 Fishing rewards luck
- Type: balance - Priority: P3
- Evidence: 25% Arctic Char and 32% second bonus are random; the first bonus is guaranteed by round 4 only after a right answer
- Proposal: tie rarity to streaks: 2 right in a row brings a rare fish, 4 brings the Golden Trout. Children can then plan for it.
- Effort: S

### GA-22 Fast guessing is free everywhere
- Type: balance - Priority: P1
- Evidence: no minimum answer time in `questions.js`; the fishing model gives a 2-second guesser 5.5 coins/min
- Proposal: use the shared rule in ECO-10. For these games, reaction time must start when the answers become visible.
- Effort: S

### GA-23 Retry rule is not built into the worlds
- Type: new feature - Priority: P1
- Evidence: decision D26 wants one retry with a hint for fewer coins. In sled, skating, delivery and fishing a wrong answer ends that question.
- Proposal: skating: the wrong gate melts and the others stay. Fishing: the fish swims off and the rest stay. Sled and delivery: the same question returns at the next gate set with the wrong answer removed and a hint in the banner. A second-try answer pays 1. Record both tries.
- Effort: M - Affects: questions, dashboard

### C. Sled

### GA-24 Half of every sled run is an empty slope
- Type: UX - Priority: P1
- Evidence: the question is held 10.25 s (grades 1-2) or 8.5 s (3-5) (`sled.js:1161`) and nothing spawns meanwhile (`sled.js:1152`): 43-51 s of ~90 s. See `sled-4-mid.jpg`.
- Problem: fast readers are bored and slow readers are still pushed.
- Proposal: add delivery's "Go! ▶" button (Enter, Up, or tapping a gate). Early Go starts the gate approach at boost speed. Keep gentle scenery and a few flakes on the slope while the question waits.
- Effort: S

### GA-25 Give the sled a skill to master
- Type: new feature - Priority: P2
- Proposal: flakes fill a boost meter; tap or press Up to spend it. Leaning into a turn for 1 s makes a spray trail and a small boost. Jump tricks get three poses, chosen with left, right or tap in the air. All of it feeds score and medals, not coins.
- Evidence: today's only actions are left and right. - Effort: M - Depends on: GA-14, GA-40

### GA-26 Steering on a trackpad needs click-hold-drag
- Type: UX - Priority: P1
- Evidence: moving the pointer without a button does nothing; a tap shifts 2.6 of 10.6 units (`sled.js:989-994`), so crossing the slope takes several taps. Touch taps do work (tested).
- Problem: click-and-drag is hard for young children on a Chromebook trackpad.
- Proposal: for mouse and trackpad, steer toward the pointer without pressing. During a question, tapping a gate steers to that gate, as in delivery and skating. Apply the same to delivery.
- Effort: S

### GA-27 A second finger resets sled steering
- Type: bug - Priority: P3
- Evidence: from code, no pointer id is checked; not tested with two fingers
- Proposal: follow the first pointer id only, in the shared `ctx.onPointer`. - Effort: S

### GA-28 The slope picker starts by itself
- Type: UX - Priority: P2
- Evidence: it auto-starts after 5.2-5.8 s. The banner reads "Avalanche Peak — Pick your slope or tap Go!" and four buttons cover the rider (`sled-1-start.jpg`).
- Problem: a slow reader gets the hardest owned slope without choosing it.
- Proposal: no auto-start. Three picture cards with a trail sign (circle, square, diamond), the medal earned, and a lock with the gear needed. Default to the last slope played.
- Effort: S

### GA-29 One slope with three speeds
- Type: content - Priority: P2
- Evidence: the tiers in `sled.js:35-57` change speed and spawn rates only
- Proposal: tracks as short lists of sections (straight, slalom, jump line, tunnel, frozen creek, village street). Start with 6 tracks across the three tiers. A daily track is made from the date, so the class shares it.
- Effort: M

### GA-30 The answer moment has little impact
- Type: visual, audio - Priority: P2
- Evidence: a right gate shows a banner and boost; the next seconds are an empty slope (`sled-5-right.jpg`)
- Proposal: 60 ms hit-stop at the right gate, the arch bursts into confetti in its colour, a rising note for each streak step, the camera widens 6 degrees and settles. A wrong gate becomes a soft snowbank with a tumble that is over in 1 s. Respect calm mode.
- Effort: S

### D. Snowball fight

### GA-31 White snowballs on white snow are hard to follow
- Type: visual - Priority: P3
- Evidence: the kid stands left of a wide wall with their back to the camera, and nearly half the picture is their own fort (`snow-2-aim.jpg`, `snow-6-bonus.jpg`). White snowballs cross white ground.
- Proposal: raise the camera about 10% and pull back; give each snowball a blue rim and short trail, and rival throws an orange rim with a landing ring 0.4 s ahead.
- Effort: S

### GA-32 Ducking looks unclear and mostly serves ammo
- Type: UX - Priority: P2
- Evidence: ducking refills 6 snowballs at 0.6 s each and repairs a block in 1.15 s
- Proposal: holding Duck shows the child packing snowballs with a ring filling per ball, and a shield icon while covered. Teach it once in the first fight by having one rival throw slowly.
- Effort: S - Depends on: GA-18

### GA-33 Build phase has one right answer
- Type: content - Priority: P2
- Evidence: 14 blocks in 7 columns up to 3 high (`snow-1-build.jpg`)
- Proposal: three block types: snow, ice (stronger, from right answers) and window (throw through it). Two saved fort plans. Let a decoration from the child's yard stand on the fort.
- Effort: M

### GA-34 The question break is a toll booth
- Type: UX - Priority: P2
- Evidence: 3-5 card questions between rounds, unrelated to the fight (`snow-5-quiz.jpg`)
- Proposal: show the bonus clock growing with every right answer (+24 s at 5 questions) and an ice block landing on the fort at the same moment. The link between learning and fun is then visible.
- Effort: S - Depends on: GA-19

### GA-35 Rivals never vary
- Type: content - Priority: P2
- Evidence: 3 AI kids at fixed spots x = -2.6, 0, 2.6 with the same pop-up timing
- Proposal: rival types that read at a glance: the Builder (repairs), the Lobber (high slow throws), the Sneaker (moves between columns), the Snow Cat (steals a ball). Pick 3 per game and change them daily.
- Effort: M

### E. Skating

### GA-36 The child is tiny and the camera is far away
- Type: visual - Priority: P2
- Evidence: camera height 10.9, distance 21; the skater is about 80 px of 768 tall (`skate-1-ask.jpg`)
- Proposal: distance about 14 with a soft follow, widening while a question is up so all gates stay visible. Signs should turn to face the camera; the side ones are tilted now.
- Effort: S

### GA-37 Skating has no skating skill
- Type: new feature - Priority: P2
- Evidence: tap a gate and wait; no tricks, rhythm or path goal
- Proposal: draw-a-path skating: drag a line and the child follows it, leaving a glowing trail. Loops do a spin and crossovers a hop. After question 3 and question 6, a 15 s figure to trace to music. Traced shapes can carry content (letters for grade 1, angles and polygons for grades 4-5).
- Effort: M

### GA-38 Six identical rounds
- Type: content - Priority: P2
- Evidence: same rink, same gates, stars in the same figure eight
- Proposal: change one thing every 2 rounds: evening lights, moving gates, a skating penguin to follow. Finish with a small show where town friends applaud.
- Effort: M

### F. Delivery

### GA-39 The trail is empty between stops
- Type: content - Priority: P2
- Evidence: `del-2-trail.jpg`: a straight road with nothing on it; snowdrifts have no cost or reward
- Proposal: a small choice between stops: a parcel-rich detour or a jump shortcut, a frozen bridge, a deer crossing. Use the real town: real cabins and the names of neighbourhood houses.
- Effort: M

### F2. Fishing

### GA-41 Wrong answers in fishing do not explain
- Type: UX - Priority: P1
- Evidence: the banner says only "The answer is rebuild." (`fish-3-wrong.jpg`). The other games show `q.explain`.
- Proposal: show and speak `q.explain`, and keep it until the child taps Next. - Effort: S

### GA-42 The boot joke delays the answer
- Type: UX - Priority: P2
- Evidence: about 6-7 s from choice to the right answer after a mistake (from code)
- Proposal: reveal the right fish within 1.5 s and play the boot joke beside it. - Effort: S

### GA-43 Missed bites repeat without limit for grades 3-5
- Type: UX - Priority: P3
- Evidence: the 3 s bite window reopens with no change each time
- Proposal: after 2 misses, auto-catch as grades 1-2 do. - Effort: S

### GA-44 Fishing is waiting, not play
- Type: new feature - Priority: P2
- Evidence: steps are choose, Drop line, wait, Reel in; no tension or skill
- Proposal: a gentle reel: hold to pull, let go when the line turns red. It cannot be lost, but a clean reel gives a bigger fish. Fish shadows show size before the choice.
- Effort: M

### GA-45 Nothing is kept from a catch
- Type: new feature - Priority: P2
- Evidence: from code: catches become coins and a results line
- Proposal: a Fish Book with 16 species, sizes and best catch; an aquarium for the yard or the Lodge that shows them. Some species appear only at a time of day.
- Effort: M - Affects: town, save data

### G. Shared by all five

### GA-40 Personal bests are saved but never shown
- Type: UX - Priority: P1
- Evidence: `save.js:657-660` stores `stats.best`; a search finds no screen that reads it
- Proposal: show "Best: 214" at the start and "New best!" at the end. Add bronze, silver and gold medals per track or game with fixed targets. Gold needs at least 4 of 5 right answers.
- Effort: S

### GA-46 Play 10 is the same as play 1
- Type: content - Priority: P1
- Evidence: apart from the three sled slopes, no unlocks, modes, daily goals or changing setup in the five files
- Proposal: a shared "Today's twist" chosen from the date: windy day, night run, giant snowballs, golden parcel. One daily challenge per game ("catch 3 fish in a row") that pays a sticker, not coins. A class-wide goal later, once accounts exist.
- Effort: M

### GA-47 Goals rely on reading
- Type: UX - Priority: P1
- Evidence: instructions are text banners with speech ("Tap the fish with the right answer!"); skating's introduction lasts 1.35 s
- Proposal: on the first play, a 4-6 s ghost demo: an animated hand taps the right gate, throws, ducks or reels. Shown again after two idle rounds. Short voice line; no text needed.
- Effort: M

### GA-48 The same few questions come up again and again
- Type: content - Priority: P1
- Evidence: grade 3 has 5 math and 6 ELA in-world skills. In my grade 3 screenshots to/too/two appeared in sled, snowball, skating and fishing, and "I see ___ birds on the fence" came up in two different games.
- Proposal: do not repeat a skill within one game or an item within the last 40. Allow longer answers on delivery and skating signs, which have room, to unlock more skills. Decision D6's new answer types belong in the snowball break.
- Effort: M - Affects: curriculum

### GA-49 Difficulty follows the grade, not the child
- Type: balance - Priority: P2
- Evidence: only timing and aim assist change, and only between grades 1-2 and 3-5
- Proposal: adjust pace, never content: 3 fast right answers shorten the wait and add moving hazards; 2 misses lengthen it. Content level changes stay with the teacher (D7).
- Effort: M

### GA-50 No "play again" on the results card
- Type: UX - Priority: P2
- Evidence: the only button is "Back outside" (`snow-7-results.jpg`, `sled-6-results.jpg`)
- Proposal: add "Again!" when the teacher's timer allows, and one line on what to try next ("2 more flakes for silver"). List missed questions with the right answers.
- Effort: S

### GA-51 The ending does not match the result
- Type: UX - Priority: P3
- Evidence: a snowball game with 0 hits and 1 of 5 stars shows the child cheering with both arms up
- Proposal: three endings: proud, happy, and "nice try" with a friend's high five. Add a finish line, a rink bow, a campfire at the last cabin. - Effort: M

### GA-52 Game audio is thin at key moments
- Type: audio - Priority: P2
- Evidence: from code only; I had no sound. `audio.js` has music for sled, snowball and fishing; skating and delivery fall back to the general "cozy" music (`audio.js:863`).
- Proposal: a mood for skating and delivery; music layers that build with a streak; distinct sounds for block, dodge and perfect landing; a 0.3 s musical answer to right and wrong. - Effort: M

### GA-53 Animation gaps
- Type: visual - Priority: P2
- Evidence: screenshots and code; motion was judged from stills
- Proposal: sled lean and tumble; snowball wind-up, dodge and laugh; skating push, glide, spin; snowmobile bounce and wave; fishing cast and pull. Squash and stretch on landings and hits.
- Effort: M - Affects: characters and the new Blender set (D22), including wheelchair versions of each ride (D20)

### GA-54 Rides and results do not reach the town
- Type: new feature - Priority: P2
- Evidence: outside coins and achievements nothing returns to town
- Proposal: medals hang on the child's house; a trophy shelf in the Lodge; sled skins and trails from gold medals; the pet rides along and cheers; delivered cabins light up in town. - Effort: M

### GA-55 Session length fits a class block
- Type: UX - Priority: P3
- Evidence: 1-2 minutes for four games, about 4-5 for snowball
- Proposal: keep these lengths. Three short games plus town time fill 5-10 minutes. If the teacher's timer ends mid-game, let the current round finish. - Effort: S

## Bigger proposals

### Multiplayer snowball fight (C4)

**What helps already.** A throw is a fixed curve: origin, target, gravity 14 and a flight time of 0.42-0.75 s. Any computer that knows those numbers draws the same throw, so only throws need to travel, not ball positions. The town also has two facing forts with red and blue flags (`town.js:1221-1231`) and can show remote children with names and emotes (`town.js:4650-4720`), though nothing is networked yet.

**Connection: recommendation.**
| Option | Good | Bad |
|---|---|---|
| **WebSocket relay on a small VPS** (allowed by D1, D2) | 10 updates/s, simple, works on most school networks through port 443 | a server to look after |
| PHP polling on current hosting | nothing new to run | 1-2 updates/s in practice, uses up the 40 PHP workers quickly |
| WebRTC between children | low delay | often blocked by school firewalls, exposes network addresses, still needs a server to connect |

Use the VPS relay. If it is down, the arena offers the solo game with AI rivals. The game is designed so 200-400 ms of delay is not noticeable.

### GA-60 Match flow
- Type: new feature - Priority: P1
- Evidence: requirement C4, decision D29
- Proposal:
  1. **Gather**: up to 45 s, starts early when all tap Ready.
  2. **Build**: 20 s, both teams share a wall.
  3. **Round 1**: 60 s.
  4. **Questions**: 4 each, from the child's own level. At most 30 s per question (D29), so the break is 2 minutes at worst. Early finishers play a small original snow runner. Unanswered counts as not correct.
  5. **Bonus round**: average share correct x 120 s. Example with 4 children: 4/4, 3/4, 2/4, 1/4 = 62.5% = 75 s. The clock fills up as answers arrive, showing the group total only and never who missed.
  6. **Party ending**: both teams together, a group photo pose, coins. No winner, no team score.
- Total: about 4-6 minutes. - Effort: L - Depends on: GA-61, GA-62

### GA-61 Arena and teams
- Type: new feature - Priority: P1
- Evidence: today one child faces 3 AI kids across about 8.4 units
- Proposal: each child keeps today's view from behind their own wall, so no new camera is needed; the other side is mirrored. The wall grows from 7 to 9 columns, and each child owns a zone and can slide within it.

| Players | Teams |
|---|---|
| 2 | 1 against 1, plus one AI friend on each side |
| 3 | 2 against 1 plus an AI friend; the AI plays at the average of the other team |
| 4 | 2 against 2 |

  Teams are picked by the game to balance grades, not by children. Colours are red and blue with matching flags and a shape on each hat for colour-blind players.
- Effort: M

### GA-62 What each computer does
- Type: architecture - Priority: P1
- Evidence: throw code in `snowball.js` (`spawnBall`, line 355) is already deterministic
- Proposal: refactor `snowball.js` into rules, view and input, so a remote child can replace an AI rival.

| Thing | Who decides | Sent |
|---|---|---|
| My aim, movement, ducking | my computer | position and pose 5-10 times/s |
| A throw | the thrower | once: id, start time, origin, target, flight time, mega flag |
| A hit on a child | **the thrower's screen** | once: throw id, target |
| Being hit | the target shows it when told; never disputed | none |
| Wall damage | the wall owner's team host, merged by block id | on change |
| AI friends | the match host (lowest player id) | same as a child |
| Phase, clock, bonus length | the server | on change |
| Answers | each computer; server averages | right count per child |

  Incoming throws start slightly later on the other screens and are drawn 15% faster to catch up. Hits use a generous circle (1.4 x the body). If two screens disagree, both children see something good: the thrower sees a hit, the target sees a splat on their coat. Use server time offsets, not computer clocks. Whole match: about 3-6 KB/s per child (estimate).
- Effort: L

### GA-63 Leaving, losing connection and slow answers
- Type: new feature - Priority: P1
- Evidence: school Wi-Fi drops often; C4 expects 2-4 children
- Proposal:
  - No message for 4 s: the child's character looks sleepy and stops being a target.
  - 10 s: an AI friend takes over the place. The child can come back within 60 s with the same coins and wall.
  - If the match host leaves, the next player id takes over.
  - A child who leaves during questions is dropped from the average, so they cannot shorten the others' bonus round.
  - If only one child is left, the match goes on with AI friends.
  - Coins are paid at the end of each phase, so nobody loses earned coins (see GA-02).
  - Joining late: only while gathering. Others watch from benches and can cheer.
- Effort: M

### GA-64 Finding a match from town
- Type: new feature - Priority: P1
- Evidence: the arena stands at the south-west park, entrance near (-48, 36)
- Proposal: four glowing spots on the snow in front of the forts. Standing on one shows the child's face on a board above the field, so others can see who is waiting from afar. When 2 or more stand there a 15 s countdown starts, and each new child resets it once. "Play with snow friends" starts the AI game at once. No invitations, lists or chat. The teacher can switch it off (`mp_snowball`, file 11).
- Effort: M - Affects: town, neighbourhoods

### GA-65 Kindness and safety rules
- Type: new feature - Priority: P1
- Evidence: C3 allows no chat; C4 no winners
- Proposal: after 3 hits in 5 s on one child, a snow shield covers them for 3 s, so nobody is ganged up on. Your own wall cannot be damaged by a teammate. Names use the approved short form (D4). Only the game's own emotes, at most one every 3 s. The server accepts a throw only at the normal rate and ignores impossible positions. Teachers can remove a child from a match.
- Effort: M

### GA-66 Fair across grades
- Type: balance - Priority: P1
- Evidence: a grade 1 child gets .14 aim assist, an older one .11
- Proposal: keep each child's own aim assist and question level. Each question set should aim at about 75% correct, so every child helps the bonus about equally. Never show grades or question difficulty to others.
- Effort: S

### GA-67 Multiplayer coins
- Type: balance - Priority: P1
- Evidence: C4: both sides earn coins; shared formula in file 06
- Proposal: per child: 2 per right answer (4 questions = 8), finish bonus 8, at most 3 for hits, at most 1 for blocks. About 14-20 for ~5 minutes, or 3-4 a minute, slightly above solo to reward playing together. Both sides use the same formula. The server works out the amount, with a daily limit of 5 paid matches.
- Effort: S - Affects: economy, backend

**Build order:** (1) split `snowball.js` and move AI rivals behind the same interface as remote children; (2) two browsers on one machine through a local relay; (3) relay on the VPS with 300 ms fake delay and 5% message loss; (4) the 3-Chromebook test (D18); (5) town spots. The town presence system in file 12 should share the same relay.

### Which other games could be shared later
| Game | Form | Difficulty | Why |
|---|---|---|---|
| Sled | **race a ghost** of your own best or a friend's | Easy (S-M) | record x and time 5 times a second, about 1-2 KB a run; no live connection |
| Skating | **skate together** and trace one shape with 2-4 trails | Medium | slow movement hides delay; uses town presence |
| Delivery | convoy: each child takes different cabins | Medium | shared goal, little direct contact |
| Fishing | side by side at one pond, shared bucket | Easy to medium | almost no timing |
| Sled | live side-by-side race | Hard | a race has a winner and shows delay; use ghosts |

Recommendation: ghost sled first, then skating together.

### Rebuild or tune?
Tune sled, delivery and fishing; their base is sound. Rebuild snowball's structure (GA-62), because multiplayer needs it. Give skating a new core mechanic (GA-37). Suggested order: section A and B fixes, GA-24, GA-26, GA-40, GA-41, then variety, then multiplayer.

## Things that are good and should be kept
- Answers inside the world: gates, signs and fish are real choices, not pop-ups.
- Delivery's "Deliver!" button and tap-a-sign control; copy them to the sled.
- Skating's keyboard guard, and gate placement: straight taps to the right gate crossed a wrong gate 0% of the time in simulation.
- No fail states and friendly feedback. Trees slow you down but never take coins.
- Snowball's aim preview, build phase and the idea that right answers buy more play.
- Clean layout at 1366x768: no overlaps in the screens I saw, and large buttons.
- Clean exit: geometry and texture counts stayed level over 4 entries each of skating, sled and fishing.
- Friends cheering at the sled finish.

## Open questions for Michael
1. **If everyone gets 0% right, should the bonus round be 0 seconds?** That is what the rule says. I suggest a 15-second "snow party" so nobody feels blamed.
2. **May children race a classmate's sled ghost**, or only their own? It compares speed, although not answers.
3. **Should a child who leaves mid-match be left out of the bonus average?** I assumed yes.

## What I could not check
- Real speed, sound, trackpad feel and two-finger touch: headless Chrome only. Single taps worked in skating, fishing and sled.
- How children really read, answer and aim; bot skills are assumptions and samples are 1-4 runs per row.
- Fishing income is a model, not played runs. Its bonus rounds and delivery's results screen were read in code only.
- Calm mode, switch scan, voice, blind mode and grades 1, 2, 4 and 5 were read in code, not played (only question lengths were sampled for them).
- The cause of the 8 stalled automated runs (GA-13).
- Hosting limits and school firewall behaviour in the multiplayer section are general knowledge, not tested.

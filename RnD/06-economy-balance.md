# Economy and reward balance: audit and improvement plan

All coin numbers are **stored base units** (`player.coins`) unless marked "shown". What the child sees depends on the
grade (`js/core/currency.js:40-59`): grades 1-2 = 1x, grade 3 = 10x, grades 4-5 = $0.25 per unit. So a 25-unit Santa
gift is shown as **+25 coins (G1-2), +250 coins (G3), +$6.25 (G4-5)**.

## Summary
- Michael is right on both counts. **Santa pays 25 every ~77 s in town (measured 20 coins/min); it was 67% of an average child's income** (325 of 484 coins in a 40-minute simulated run at default settings).
- **Sled snowflakes pay about twice what the questions pay**: average rider 15 coins from flakes and jumps vs 7 from answers.
- **Learning currently has no effect on income.** At default settings a bot guessing at 33% earned 13.4 coins/min, a 75% bot 12.1, a 95% bot 12.6 (one run each).
- Three farms need no learning: hopping in and out of a game to reset the 3-minute timer (17.6/min), skating without answering (15.6/min, no limit), and Beat Studio saved instantly (31/min with random guesses).
- Whole shop = **103 items, 6,750 coins**. Today that is about 32 sessions (8 weeks at 4 a week). The Snowmobile ladder falls in 3 sessions.
- Main recommendation: **fix the faucets, keep the prices.** Pay 2 per first-try right answer in every game, cap pickups at 3 a round, make Santa 5 coins twice a day. Result: ~56 a session, ~75% of it from games you answered questions in, first purchase in session 1, Snowmobile in ~3 weeks, full shop in ~30 weeks.
- Repeated Snow Squall rewards never happen at default settings (they need 6.5 minutes in town; the timer sends the child to a game at 3).

## How it works today
| Piece | Where |
|---|---|
| Wallet | `player.coins`, integer, in `localStorage` `snowDay.v1` |
| Grant | `SD.save.addCoins(n)` `js/core/save.js:451`; also adds to the daily `stats.daily[day].coins` |
| In-game grant | `ctx.coins(n)` `js/core/games.js:342`; end of round `ctx.finish({coins})` `games.js:387` |
| Spend | `SD.save.buy(itemId, price)` `save.js:465`. Price is passed in by the UI; nothing checks it against a catalogue |
| Question card / `SD.Q` | grants **no** coins itself (`questions.js`); each game decides |
| Town timer | `settings.roamLimit` default 180 s (`save.js:26`), then a mini-game is required (`main.js:83-108`) |
| Achievements | items only, no coins (`achievements.js`) |
There is no other spendable currency, no XP and no level. Stars are shown per round and never accumulate anywhere the child can see.

### Faucets: complete list
| Source | Amount | Limit | Needs learning? | Code |
|---|---|---|---|---|
| **Santa gift** | **25** | none; first at 45-65 s after entering town, then 15 s flight + 50-75 s wait. Max 2 gifts on the ground, each lasts 90 s | **No** | `town.js:2021`, `:2117`, `:3160` |
| Squall Golden Snowflake | 20 each, 2 per squall | squall every 390 s in one town visit, lasts 50 s (36 calm) | No | `town.js:2252`, `:100` |
| Squall warm-up | 15 | once per squall, in town or via the Lodge | No | `town.js:2267`, `:2289` |
| Daily golden snowflakes | 1 each, 3 fixed spots | 3 a day | No | `town.js:4610`, `:4615` |
| Sled: right gate | Bunny 2, Pine 3, Peak 3 | 5 gates | Yes | `sled.js:1216`, tiers `:35-56` |
| **Sled: snowflakes** | 1 per 5 | none | **No** | `sled.js:1439` |
| **Sled: jump trick** | 1, plus 2 free flakes | none | **No** | `sled.js:1373-1375` |
| Sled: strong run (Peak, 3+ right) | 2 | once | Yes | `sled.js:1506` |
| Delivery: right stop | 3 (+1 on a 3+ streak) | 5 stops | Yes | `delivery.js:1221-1224` |
| Delivery: **wrong** stop | 1 | 5 | **No** | `delivery.js:1246` |
| Delivery: parcels | 1 per 4 | none | No | `delivery.js:1472-1474` |
| Skating: right gate | 2 (+1 on 3+ streak) | 6 gates | Yes | `skating.js:1066` |
| **Skating: Ice Stars** | 1 per 3 | none, and stars respawn as soon as all 4 are taken | **No** | `skating.js:1114-1116`, `:1130` |
| **Snowball: hits** | 1 per 2 hits, paid at the end | none | **No** | `snowball.js:1453` |
| Snowball: bonus target | 1 | none | No | `snowball.js:853` |
| Snowball: right answer | 1 (and 20 s more bonus round) | 5 | Yes | `snowball.js:1453`, `:39` |
| Cocoa: tip | random 2-4 (+1 on 3+ streak) | 8 customers | Yes, amount is luck | `cocoa.js:17`, `:1134-1136` |
| Cocoa: VIP tip | random 4-7 (+1) | 2 of the 8 | Yes, amount is luck | same, VIPs `:687-688` |
| Bakery: boxed cookie | 2 (+1 on 3+ streak) | 5 orders, right only | Yes | `bakery.js:20-21`, `:1668` |
| Fishing: fish | 2, or 3 for Arctic Char (25% chance; guaranteed from round 4 if none yet), +1 on 3+ streak | 6 | Yes | `fishing.js:842-847` |
| Fishing: Golden Trout / Treasure | 3 / 4 | appears only after a right answer; up to 2 a round | Partly | `fishing.js:918` |
| Snowman: decorations | 1 each, max 6; picks = 2 + right answers | 6 | Partly (2 free) | `snowman.js:911`, `:948` |
| Snowman: right answer | 1 | 4 | Yes | `snowman.js:948` |
| Snowman: Style Bonus | 2 | once | No | `snowman.js:22` |
| Studio: right answer | 2 (+2 for 3 of 3) | 3 | Yes | `studio.js:1237` |
| **Studio: saving a jingle** | **4** (1 if nothing new was saved) | none | **No** | `studio.js:918` |
| Blind-mode audio game | 2 per right (delivery 3), +1 on 3+ streak | 3-5 rounds | Yes | `games.js:267` |
| Cheat "snowtest" | 100 | on in the source, **off** in `make_web.py` builds and in `dist/snowday` | No | `main.js:575-585` |

Not present today (searched): coins for achievements, daily login, streaks across games, mastery, improvement, refresher lessons, pets or the Lodge; and no teacher gift tool. The teacher table only displays coins (`ui.js:2589`).

### Sinks: complete price list
Every item is a one-time purchase. Nothing is consumable. Snowmobile paints (7) are free.
| Category | Items | Cost of all | Range | Prices | Defined in |
|---|---|---|---|---|---|
| Rides | 5 | 1,570 | 30-900 | Skates 30, Skis 80, Snowboard 160, Snowmobile 400, Holiday Reindeer 900 (hidden until Snowmobile). Must be bought in order | `rides.js:29-33` |
| Pets | 12 | 890 | 40-150 | Bunny 40, Penguin 45, Kitty 45, Puppy 50, Winter Bird 55, Mini Snowman 65, Polar Cub 70, Fox 75, Owl 90, Mini Rudolph 95, Husky 110, Yeti 150 | `pets.js:36-47` |
| Yard | 9 | 830 | 35-130 | Lantern 35, Snow Puppy 55, Gift Stack 65; inflatables: Snowman 95, Penguin 105, Kitty 110, Bear 115, Rudolph 120, Santa 130 | `town.js:2402-2414` |
| Suits | 12 | 755 | 50-80 | Kitty 50, Puppy 50, Penguin 55, Cardinal 55, Snowman 60, Bunny 60, Fox 65, Owl 65, Husky 70, Bear 70, Reindeer 75, Yeti 80 | `kid.js:86-97` |
| Backpacks | 12 | 570 | 35-65 | Penguin 35, Kitty 35, Cocoa 40, Rocket 45, Present 45, Candy cane 45, Bells 45, Lollipop 50, Gingerbread 50, Tree 55, Snowglobe 60, Wings 65 | `kid.js:138-153` |
| Hats | 11 | 420 | 25-55 | Bear 25, Cat 25, Trapper 30, Antlers 35, Santa 35, Elf 35, Top hat 40, Crown 45, Wizard 45, Halo 50, Ice crown 55 | `kid.js:101-117` |
| Coats | 10 | 415 | 25-60 | Color block 25, Sporty 25, Knit 30, Cape 40, Holiday 40, Gingerbread 45, Candy 45, Elf 50, Santa 55, Starlight 60 | `kid.js:120-135` |
| Icicles | 2 | 305 | 25-280 | Crystal 25, Rainbow 280 | `town.js:2397-2401` |
| Emotes | 5 | 200 | 30-50 | Backflip 30, Waddle 35, Spin 40, Juggle 45, Robot 50 | `kid.js:2827-2831` |
| Trails | 4 | 190 | 25-65 | Frost 25, Starlight 45, Rainbow 55, Aurora 65 | `rides.js:51-54` |
| Front door | 4 | 125 | 20-40 | 20, 30, 35, 40 | `ui.js:483-487` |
| Wreath | 4 | 110 | 15-40 | 15, 25, 30, 40 | `ui.js:490-494` |
| Roof lights | 4 | 95 | 15-30 | 15, 20, 30, 30 | `ui.js:497-501` |
| Mailbox | 3 | 95 | 25-40 | 25, 30, 40 | `ui.js:519-522` |
| Games | 2 | 95 | 40-55 | Beat Studio 40, Bakery 55. Skating and Delivery unlock with Skates / Snowmobile | `studio.js:1292`, `bakery.js:1771` |
| Lantern | 2 | 45 | 20-25 | 20, 25 | `ui.js:509-511` |
| Mat | 2 | 40 | 15-25 | 15, 25 | `ui.js:514-516` |
| **Total** | **103** | **6,750** | 15-900 | median 45 | |

Shape: 63 of 103 items cost 50 or less, 24 cost 51-75, 12 cost 76-150, and only 4 cost more (160, 280, 400, 900).
Plus 5 rewards that cannot be bought, one per achievement group (Aurora Crown, Frost Comet, Golden Snowglobe, Northern Lights Cape, Galaxy Jetpack).

## Measurements
**Method.** I ran a scratch copy of the game in headless Chrome, with drawing switched off and a fast virtual clock, and logged every `addCoins` call with its source. Bots answered at a set accuracy and think time: weak 50% / 14 s, average 75% / 9 s, strong 95% / 5.5 s, guesser 33% / 1 s. Grade 3, sound off.
**Limits.** Think times and accuracies are my assumptions, not classroom data. Snowball aim is the game's own test autoplay. Samples are small (counts given), so treat differences under ~25% as noise. The skating bot often slid through wrong gates while chasing stars, so its accuracy there is lower than its setting.

### One round of each game
"Free" = paid without a right answer. Averages; time includes the results card.
| Game | Average kid: s | coins (min-max) | per min | free part | Weak: coins, /min | Strong: coins, /min | Guesser: coins, /min |
|---|---|---|---|---|---|---|---|
| Sled, Peak | 94 | **34.4** (22-43) | **22.0** | 24.2 | 13.0, 8.2 | **45.0, 29.3** | **32.0, 21.1** |
| Sled, Pine | 94 | 29.0 (24-35) | 18.5 | 19.4 | - | - | - |
| Sled, Bunny | 96 | 22.7 (18-28) | 14.1 | 15.8 | 7.0, 4.4 | 28.3, 17.6 | 19.7, 12.7 |
| Delivery | 111 | 22.9 (14-28) | 12.3 | 9.2 + 1 per wrong | 13.0, 6.9 | 30.7, 16.7 | 20.0, 11.0 |
| Skating | 70 | 10.3 (6-15) | 8.8 | 3.7 | 7.3, 3.8 | 14.7, 18.9 | 3.0, 4.9 |
| Cocoa | 147 | 21.1 (9-31) | 8.6 | 0 | 13.0, 3.9 | 26.0, 13.2 | 7.3, 4.7 |
| Snowball | 239 | 29.8 (17-40) | 7.5 | ~26 | 19.0, 4.5 | 29.0, 7.2 | 18.3, 7.2 |
| Studio | 101 | 9.3 (8-12) | 5.6 | 4 | 6.7, 3.3 | 7.3, 4.9 | 6.0, **30.8** |
| Fishing | 115 | 8.3 (5-11) | 4.3 | 0 | 7.7, 3.1 | 19.7, 12.7 | 6.7, 6.1 |
| Snowman | 113 | 8.0 (6-10) | 4.2 | 2-4 | 8.0, 3.4 | 10.7, 7.2 | 6.7, 10.5 |
| Bakery | 153 | 9.0 (2-13) | 3.5 | 0 | 10.0, 3.3 | 13.0, 5.9 | 2.0, 3.6 |

Rounds: average kid 12 for sled Bunny/Peak, delivery, skating and snowball, 11 cocoa, 6 bakery/studio/snowman, 5 Pine, 3 fishing; the other bots 3 each. Rounds where the bot got stuck behind an open whiteboard were dropped.
A child guessing on the Peak slope earns **6 times more per minute** than an average child working through the Bakery.

### Sled snowflakes (complaint A4)
| Rider | Rounds | Flakes caught | Jumps | Flake + jump coins | Answer coins | Free share |
|---|---|---|---|---|---|---|
| Average, Bunny | 8 | 65 | 2.1 | 14.6 | 7.5 | 66% |
| Strong, Peak | 6 | 116 | 6.2 | 30.8 | 13.0 | 70% |
| Guesser, Peak | 6 | 106 | 5.3 | 26.5 | 6.5 | 80% |

### Town and full play loop
| Run | Minutes | Coins | Per min | Where it came from |
|---|---|---|---|---|
| Free play (timer Off), on foot, chasing gifts | 15 | 413 | **27.5** | Santa 300 (12 gifts), squall flakes 80, warm-up 30, daily 3 |
| Free play, wandering at random | 15 | 0 | 0 | collected nothing: all town income is for chasing |
| **Default settings, average kid** | 40 | 484 | **12.1** | **Santa 325 (67%)**, daily 3, six games 156 |
| Default, guesser | 30 | 403 | **13.4** | Santa 325 (81%), six games 75 |
| Default, strong kid | 30 | 377 | **12.6** | Santa 250 (66%), five games 124 |
| Timer dodge (ECO-04), on Snowmobile | 30 | 528 | **17.6** | Santa 525, ten games entered and left, **no questions answered** |
| Skating without answering (ECO-05) | 5 | 78 | **15.6** | Ice Stars only, 0 right answers |
| Studio, 3 right, saved at once | 0.36 | 12 | **33** | 5 rounds, same each time |

Santa in theory: 25 per 77.5 s = 19.4/min, or 1,160 an hour. In free play that alone buys the entire shop in under 6 hours.

## Pacing model
One session = 17.5 minutes of play (middle of 15-20), shopping time not counted. Re-run with
`sessions = price / coins_per_session` and `weeks = sessions / sessions_per_week`.

| Goal (cumulative cost) | **Today** (12.1/min = 212/session) | **Proposed** (56/session) | Good target |
|---|---|---|---|
| Cheapest item (15) | first Santa gift, ~83 s in | ~5 min | first session |
| Ice Skates (30) | ~3 min | ~9 min | first session |
| Cheapest pet (40) | ~3 min | ~12 min | session 1-2 |
| Hat + coat + pack (120) | 10 min | 2.1 sessions | first week |
| Skates + Skis (110) | 9 min | 1.9 sessions | first week |
| + Snowboard (270) | 1.3 sessions | 4.8 sessions (1.2 wk at 4/wk) | week 2 |
| + Snowmobile (670) | 3.2 sessions | 12 sessions (3 wk) | about a month |
| + Holiday Reindeer (1,570) | 7.4 sessions | 28 sessions (7 wk) | one grading period |
| Everything (6,750) | 32 sessions: 10.6 / 8 / 6.4 wk at 3 / 4 / 5 a week | 120 sessions: 40 / 30 / 24 wk | most of a school year |

At 212 a session a child can buy four or five median items every day, so no single purchase matters. At 56 they can buy one median item (45) most sessions, or save.

Proposed session, average kid: 2.6 games x (2 x 5.2 questions x 75% + 4 finish + 3 pickups) = 38.5; town 13; first game of the day 5. **Total 56.5.**
| Kid | Assumptions | Coins/session |
|---|---|---|
| Weak | 50%, 2.4 games, 2 pickups | 45 |
| Average | 75%, 2.6 games | 56 |
| Strong | 95%, 2.8 games | 65 |
| Guesser | rapid guesses pay 0, no finish bonus | 13 |
Effort is protected: a struggling child still earns about 80% of an average child. Guessing falls from first to last.

## Findings

### ECO-01 Santa gives too many coins (A3)
- Type: balance - Priority: P1
- Evidence: `town.js:2021` (25), `:2117` (50-75 s), `:3160`; measured 12 gifts in 15 min; 66-81% of income at default settings
- Problem: one gift equals 12 right answers in most games. It also teaches children to stand in town and watch the sky.
- Proposal: gift = **5** coins (shown 5 / 50 / $1.25). **Two paying gifts a day**, saved per player per day like `townFound`. First flight 60-90 s after the first town visit of the day, second only after one finished game. Later flights every 5-6 min for show, dropping a collectible ornament (ECO-22) and no coins. Keep the timer across town visits: it restarts on every entry today.
- Alternative, smallest possible change: 25 to 5 and wait 50-75 to 240-300 s. That gives about 1/min.
- Effort: S - Depends on: none

### ECO-02 Sled snowflakes out-earn the questions (A4)
- Type: balance - Priority: P1
- Evidence: `sled.js:1439`, `:1373-1375`; table above
- Problem: 66-80% of sled income is luck and steering. Peak pays most, so owning better rides multiplies free coins.
- Proposal: 1 coin per **20** flakes, **max 3 a run**, and never more than the number of right gates. Jump tricks add to score and flakes, 0 coins. Gates 2 on every slope; harder slopes give +1 / +2 on the finish bonus. Keep the pop and jingle every 5 flakes: the feel is good. Expected: Bunny 22.7 to ~12.5, Peak 34.4 to ~14.
- Effort: S

### ECO-03 Income does not depend on learning
- Type: balance - Priority: P1 (the main problem behind A5)
- Evidence: guesser 13.4/min, average 12.1, strong 12.6 (single 30-40 min runs)
- Problem: the wallet tells children that answering well does not matter.
- Proposal: one shared payout function in `games.js`, used by all nine games (see "Rebalance"). Games report events (`right`, `pickup`, `finish`) and stop choosing amounts.
- Effort: M - Depends on: ECO-10

### ECO-04 Entering and leaving a game resets the 3-minute timer
- Type: bug - Priority: P1
- Evidence: `main.js:492` (`if (!brainBoostPending) resetRoam()`) and the reset after a quit; measured 10 quits in 30 min, no questions, 528 coins
- Problem: a child who leaves any game before the 3-minute prompt gets a fresh 3 minutes, forever. This defeats the teacher's learning timer. Reloading the page resets it too (from code, not run).
- Proposal: reset the timer only when a game is **completed**. On a quit, restore the old value. Save it per player per day.
- Effort: S

### ECO-05 Skating pays without limit if you never answer
- Type: bug - Priority: P1
- Evidence: `skating.js:1130` respawns stars; the gates have no time limit; 78 coins in 5 min with 0 right
- Proposal: max 3 star coins a round, never more than right gates, and at most one respawn per question. Do not add a time limit (it would hurt slow readers).
- Effort: S

### ECO-06 Beat Studio pays 4 coins for nothing
- Type: balance - Priority: P1
- Evidence: `studio.js:918`; guesser 12 s a round = 31/min; 3 right = 12 coins in 22 s
- Proposal: 2 per right answer; jingle bonus 4 only for the **first** saved jingle each day with at least 30 s of composing. Otherwise 0.
- Effort: S

### ECO-07 Snowball pays and awards stars for throwing, not answers
- Type: balance - Priority: P1
- Evidence: `snowball.js:1453`, `:41`; the average round had ~3.5 right answers (3.5 coins) out of 29.8; all 21 average, weak, strong and guesser rounds in the main runs scored 5 of 5 stars, including guessers with 1 of 5 answers right
- Proposal: hits pay 1 per 10, max 3. Answers 2 each. Finish bonus 8, because it is the longest game. Stars from questions right (the shared `starsFor` rule), with a separate "Sharp thrower" ribbon for hits. For the multiplayer version (C4) use the same formula per child, both sides equal, with no bonus for the side with more hits.
- Effort: S

### ECO-08 Payout per minute varies 6x between games
- Type: balance - Priority: P1
- Evidence: 3.5/min (Bakery) to 22/min (Sled Peak), average kid
- Problem: the creative and reading-heavy games are the worst paid, and Bakery costs 55 to unlock.
- Proposal: see the per-game table in "Rebalance": 4.6 to 10 a minute, a 2x spread that loading and walking time will narrow.
- Effort: with ECO-03

### ECO-09 Wrong delivery stops pay 1 coin
- Type: balance - Priority: P2
- Evidence: `delivery.js:1246`
- Proposal: 0 coins, keep the friendly wave. The finish bonus covers effort.
- Effort: S

### ECO-10 Guessing is free
- Type: balance - Priority: P1
- Evidence: guesser results above. Response time is already recorded (`save.js:649`, third value of each skill row)
- Proposal: a first-try answer faster than a "could not have read it" limit pays 0 and does not count toward the finish bonus. Start at 1.5 s for G3-5 and 2 s for G1-2, except for skills marked as quick facts (0.8 s). Three in a row shows a kind "Take your time!" No penalty and no message about cheating. Tune with real response times. Skip it for switch, voice and blind modes.
- Effort: S - Affects: questions, teacher dashboard (a "rushing" flag would be useful)

### ECO-11 The Snow Squall never happens at default settings
- Type: bug - Priority: P2
- Evidence: `SQUALL_INTERVAL = 390` (`town.js:100`) counts seconds in the current town visit and starts at 0 on every entry (`town.js:3161`); the timer ends a visit at 180 s. No squall in 100 minutes of default runs; it appeared with the timer Off. Of the timer choices (0, 120, 180, 300, 480) only 480 and Off can reach it.
- Problem: a finished feature almost nobody in a classroom sees.
- Proposal: count town time across visits, squall every ~8 min of town time, max 2 a day. Pay warm-up 3 and each golden flake 2 (today 55 a squall). If any version reaches 390 s without this rebalance, it adds 7.5/min.
- Effort: S

### ECO-12 In-game messages show the wrong amount in grades 3-5
- Type: bug - Priority: P1
- Evidence: raw units printed: `sled.js:1225`, `:1380`; `cocoa.js:1150`, `:1157`; `fishing.js:857-860`, `:928`; `skating.js:1082`, `:1119`; `snowball.js:855`; `delivery.js:1476`; `snowman.js:366`, `:777`, `:864`, `:913`, `:928`, `:945-946`. Correct already: bakery, studio, delivery stops, town, results card
- Problem: a grade 3 child reads "+3 coins" while the wallet goes up by 30. A grade 5 child reads "+3 coins" while it goes up $0.75. This in a game that teaches money. (Found by reading the code; not screenshotted.)
- Proposal: route every amount through `SD.Currency.formatDelta` / `say`.
- Effort: S

### ECO-13 Money changes size when the grade changes
- Type: UX - Priority: P2
- Evidence: `currency.js:40-59`; mode follows `player.grade`
- Problem: moving G3 to G4 turns "4,000 coins" into "$100.00". Buying power is the same, but it looks like a loss. With C2 the class decides the grade, and two children in one neighborhood would see different prices for the same decoration.
- Proposal: tie display mode to the **class** setting, not the student's question grade (otherwise the display could also reveal question level, which C2 forbids). Default by appearance grade; show a one-time "Your coins are now dollars!" card on a change.
- Effort: S - Affects: accounts, dashboard

### ECO-14 Cocoa and fishing tips are random
- Type: balance - Priority: P3
- Evidence: `cocoa.js:1134`, `fishing.js:842`; cocoa ranged 9-31 for the same bot
- Proposal: fixed 2 per right answer. Keep VIPs and Arctic Char as visual surprises, paid from the 3-coin pickup cap.
- Effort: S

### ECO-15 Doing a refresher lesson pays nothing
- Type: balance - Priority: P1
- Evidence: `remediation.js:418` only marks a goal
- Problem: the child who most needs encouragement gets none for the most valuable action in the game.
- Proposal: +5 for finishing a refresher (max 2 a day), and +5 more when that skill next reaches 4 of 5 right.
- Effort: S

### ECO-16 Several goals can be earned without the skill they name
- Type: bug - Priority: P2
- Evidence in `achievements.js`:
  - "Snowball Master" (`:519`) accepts `score >= 5`, but one hit scores 10, so any hit unlocks it.
  - "Snow Stopping You!" (refresher) unlocks from any perfect-star game (`:532`).
  - "Blizzard Honor Roll" (3 top-star games) can come from three Snowman rounds, whose stars come from decorations (`snowman.js:944`), or from Snowball hits.
  - The answer streak is kept in memory only (`:247`), so a reload loses it. Its id says 10, its target is 5.
- Proposal: base stars and these goals on answers; save the streak; require the refresher itself.
- Effort: S

### ECO-17 Goal progress will vanish when syncing starts
- Type: architecture - Priority: P1 for the server build
- Evidence: `totalTopStars` counts entries in `pendingSync` (`achievements.js:282`), a queue capped at 200 (`save.js:663`)
- Problem: once a server empties the queue, the count drops to 0.
- Proposal: store counters in `stats`; treat `pendingSync` only as a queue.
- Effort: S

### ECO-18 All 20 goals are short
- Type: new feature - Priority: P2
- Evidence: 20 goals in 5 groups; the largest target is 10 right answers
- Problem: most can be done in the first week (estimate, not measured). Nothing lasts a semester.
- Proposal: see "Goals and motivation".
- Effort: M

### ECO-19 Duplicate price lists disagree
- Type: architecture - Priority: P2
- Evidence: yard fallback in `ui.js:524-535` lists Penguin 100 and Santa 110; the live list in `town.js:2409`, `:2413` says 105 and 130. Emotes are priced in three files (`kid.js:2827`, `town.js:4560`, `ui.js:1838`), currently equal. Item ids also differ (`inflatable_santa` / `inf_santa`).
- Proposal: one `catalog.js`/JSON with id, price, tier, category and season, shared by game and server.
- Effort: M - Needed by: server wallet

### ECO-20 Teacher coin totals mix learning and luck
- Type: architecture - Priority: P2
- Evidence: `save.js:455` adds every grant to the day's coins, Santa included
- Proposal: record coins by source (`learn`, `finish`, `pickup`, `town`, `gift`).
- Effort: S

### ECO-21 Two outlier prices
- Type: balance - Priority: P3
- Evidence: Rainbow Icicles 280, next dearest porch item 40; Bakery 55 and Studio 40 lock learning games
- Proposal: Rainbow Icicles 150. Bakery and Studio 25 each, or free after 3 and 6 finished games: a learning game should not compete with a hat.
- Effort: S

### ECO-22 Nothing to spend on after the shop is empty
- Type: new feature - Priority: P2
- Proposal: "New sinks" below.
- Effort: M-L

### ECO-23 The wallet can be edited by any child
- Type: architecture - Priority: P1 for multiplayer, P3 before
- Evidence: plain JSON in `localStorage`; `SD.save.addCoins(9999)` works from the console; `S.buy` trusts the price it is given
- Proposal: "Server wallet" below.
- Effort: L

### ECO-24 The cheat is on in the source
- Type: bug - Priority: P3
- Evidence: `main.js:575`; off in `dist/snowday`
- Problem: hosting the repo folder directly (for example GitHub Pages) ships it switched on.
- Proposal: default false, on only with a localhost check. On the server, replace it with an owner-only grant.
- Effort: S

## Bigger proposals

### Rebalance: one payout rule
```
round = 2 x (first-try right, not rushed)
      + finish bonus          (table; only if at least half the questions were real tries)
      + min(pickups, 3, right answers)
```
Streaks keep their sound and fire but no longer pay: a streak bonus mostly rewards children who are already ahead.

| Game | Questions | Finish | Pickup rule (max 3) | Average kid (75%) today → new | New per min |
|---|---|---|---|---|---|
| Sled | 5 | 2 (Pine 3, Peak 4) | 1 per 20 flakes | 22.7 → 12.5 | 7.8 |
| Skating | 6 | 1 | 1 per 3 stars, max 2 | 10.3 → 12 | 10.3 |
| Delivery | 5 | 3 | 1 per 4 parcels | 22.9 → 13.5 | 7.3 |
| Fishing | 6 | 2 | trout 2, treasure 3 | 8.3 → 14 | 7.3 |
| Cocoa | 8 | 2 | 1 per VIP right, 1 for a perfect shift | 21.1 → 17 | 6.9 |
| Snowman | 4 | 3 | theme match 2, all picks used 1 | 8.0 → 12 | 6.4 |
| Bakery | 5 | 5 | 1 per 2 decorated cookies | 9.0 → 15.5 | 6.1 |
| Studio | 3 | 4, once a day | none | 9.3 → 8.5 | 5.0 |
| Snowball | 5 | 8 | 1 per 10 hits or 2 targets | 29.8 → 18.5 | 4.6 |
New values are calculated from the rule with every pickup earned and today's measured round times; they have not been play-tested.

Learning bonuses, on top. The model counts only 5 a session (the first-game bonus), so skill bonuses are extra:
| Event | Coins | Limit |
|---|---|---|
| Skill mastered: 85%+ over the last 10 tries, on 2 different days | 15 | once per skill per grade |
| Growth: 14-day accuracy on a skill up 10 points (8+ tries) | 5 | 2 a week |
| Refresher finished | 5 | 2 a day |
| First finished game of the day | 5 | 1 a day |

Because skills are set by the child's own question level, a grade 5 child on grade 2 reading earns the same as anyone else.

Town: Santa 5 x 2 a day; daily flakes 1 x 3; squall up to 7, max 2 a day. **Hard cap 20 town coins a day.** The model uses 13.

Daily soft cap, so home play cannot flood a neighborhood: first 60 right answers pay 2, the next 60 pay 1, then 1 per 5. Finish bonuses halve after 12 games a day. Never show it as a punishment: "Your coin jar is nearly full today. Goals and stickers still count!"

### Shop tiers
Keep current prices except ECO-21. Label tiers so saving feels planned:
| Tier | Price | About | Examples |
|---|---|---|---|
| Pocket | 15-30 | under 1 session | mats, wreaths, lights, Frost trail |
| Cozy | 35-65 | 1 session | hats, coats, packs, most suits and emotes |
| Special | 70-160 | 1.5-3 sessions | pets, inflatables, Snowboard |
| Big goal | 300-900 | 1-4 weeks | Snowmobile, Reindeer, house upgrades |
Let a child pin one item as "Saving for...", with a progress bar on the HUD and on results cards. This is the cheapest strong motivator here and it is good money practice.

### New sinks for the neighborhoods (C3)
At 56 x 4 sessions x 36 weeks a child earns ~8,100 a year against 6,750 of shop, so the shop needs roughly 3,000-5,000 more.
| Sink | Price | Notes |
|---|---|---|
| House upgrades: chimney smoke, porch swing, second-floor lights, cabin color, bigger porch | 150 / 200 / 250 / 300 / 500 | visible to all neighbors; the best long goal |
| Second and later copies of a yard item | half price | today one purchase appears to allow placing it in any of the 5 spots (from code, not tested) |
| Jingle extras: 2nd and 3rd saved jingle, extra instruments, a doorbell sound | 40-80 | neighbors hear them |
| Seasonal sets: Fall, Winter, Valentine, Spring | 25-120 each piece | return every year at the same price; no countdown timers |
| Pet care: bandana, bed, bowl, toy | 15-60, one-time | never let a pet get sad, hungry or sick |
| Gift to a classmate | 10, fixed menu of 6 decorations | teacher on/off, default off; 1 sent a day, 2 received; no free text; the receiver can put it away; never coins |
| Class project: light the town tree, build a snow castle | any amount | whole class contributes; shows the total, not who gave what |
Avoid renting, upkeep costs, trading between children and random boxes.

### Teacher bonus coins (C2)
- Buttons for 5, 10, 25; a limit of **50 per student per week** (about 20% of weekly income), adjustable by the owner. Whole-class gifts count toward it.
- Pick a reason from a short list ("Great effort", "Kind helper", "Big improvement"), shown to the child with a small ceremony.
- Recorded as `gift`, kept out of learning reports. Teachers can never take coins away; mistakes can be undone within 5 minutes if unspent.

### A second currency?
**Recommendation: no.** Grade 1 children are still learning what a coin is, and prices already have three display modes. Use badges and stars for progress, never as something to spend. Seasonal ornaments (from extra Santa flights) are a sticker collection, not money.

### Server wallet
1. **The client reports events; the server decides amounts.** Never accept "add N coins".
2. Tables (sketch):
```sql
wallet(student_id PK, balance INT UNSIGNED, version INT, updated_at)
ledger(id PK, student_id, grant_id CHAR(36), type, source_ref, delta INT, balance_after INT,
       client_time, server_time, UNIQUE(student_id, grant_id))
owned(student_id, item_id, price_paid, ledger_id, PRIMARY KEY(student_id, item_id))
daily_caps(student_id, day, source, coins, count, PRIMARY KEY(student_id, day, source))
catalog(item_id PK, price, tier, season, active, version)
```
3. Event types and checks:
| Event | Server pays | Checks |
|---|---|---|
| `round_finish` {game, answers[], pickups, secs} | the payout rule | number of answers ≤ the game's question count; secs ≥ a per-game minimum (start at 60% of a fast real round); pickups capped; max 30 rounds an hour |
| `santa`, `daily_flake`, `squall` | fixed | daily caps by the class's local day |
| `mastery`, `growth`, `refresher`, `first_game` | fixed | **calculated by the server** from stored answers, never claimed by the client |
| `teacher_gift`, `owner_adjust` | chosen amount | role, class membership, weekly limit |
| `purchase` {item_id} | minus catalogue price | one transaction: lock wallet, check balance, season and required item (rides go in order) |
4. **Retries are safe:** the client makes a UUID per event; a repeat returns the first result.
5. **Offline:** queue up to 200 events with client times and update the shown balance at once. On reconnect send them in order; the server replies with the true balance. Accept events up to 7 days old. If a purchase cannot be covered, return the item and explain kindly.
6. **Two devices:** the server balance wins. Show only server-confirmed items to neighbors.
7. Answers themselves are still checked in the browser, so a determined child could fake right answers. Caps limit this to about one good day's income. If it matters, have the server issue question ids and check answers later. Flag odd patterns to the teacher, and never accuse the child.
8. Everything happens in one MySQL transaction; short PHP requests suit the shared host. Send one request per round, not per coin.

### Moving existing saves
- On first sign-in offer "Bring my snow day with me?" once per account and once per local player.
- Keep **all valid owned items, looks, jingles, goals and stats**. Never take away something a child bought.
- Bring over coins **up to 400** (one Snowmobile). Above that, 400 plus a "Founding Snow Friend" badge and hat.
- Why a cap: local wallets are inflated about 4x and can be edited, so there is no reliable way to tell earned from typed coins. `stats.daily` leaves out cheat coins, but it can be edited too.
- Drop unknown item ids. Mark imported local players so they cannot be imported twice.

## Goals and motivation
Principles: reward effort, improvement and finishing; make progress visible; no loot boxes, countdowns, lost streaks, coin leaderboards or real money.
| Horizon | Now | Proposed |
|---|---|---|
| Every answer | sound, confetti | keep; add a short "why" on wrong answers in every game |
| Every round | stars | stars from answers only, plus one specific line: "You got 4 of 5 rounding questions. Last time 2!" |
| Every session | coins | the "Saving for..." bar; one skill moved up a step |
| Every week | nothing | a weekly card of 3 choices ("Try 2 different games", "Finish a refresher", "Answer 30 questions"); 10 coins; an unfinished card simply rolls over |
| Every month | nothing | **Skill Lodge**: a wall with one ornament per skill, wood → silver → gold as mastery grows. Show skill names, never grade levels (C2) |
| Semester | ride ladder | collections (all 12 pets, a full winter set), house upgrades, class project |

- Count **days played**, not consecutive days: "12 snow days!" Missing school must never break anything.
- New goal ideas (cosmetic rewards only): 50 / 250 / 1,000 right answers; 5 / 15 / 30 skills mastered; every game played 5 times; 10 refreshers; first growth bonus; decorated all 5 yard spots; visited every neighbor.
- Titles and badges next to a name should be chosen by the child from ones they earned. Do not show coin totals to classmates.

## Suggested order
1. ECO-01, 02, 04, 05, 06, 07, 09, 12 (small; would remove most of the inflation in about a day).
2. ECO-03, 08, 10, 14, 15 with one shared payout function; then re-run the bots.
3. ECO-16, 17, 19, 20 before accounts are built.
4. "Saving for..." bar, Skill Lodge, weekly card.
5. Server wallet with accounts; new sinks with neighborhoods.
Do steps 1-2 **before** children have account wallets, so nobody sees their income cut later.

## Things that are good and should be kept
- One stored unit with grade-scaled display, and the "50 - 30 = 20 left" checkout line: real math practice.
- Ride order (Skates → Reindeer) and rides that unlock games. A clear goal ladder.
- "Not yet" prices that say how much more is needed.
- Secret group rewards that cannot be bought.
- Coins are never taken away for a wrong answer.
- The price list itself; it fits a 50-60 coin session well.
- Santa, flakes and squalls as moments. Only the payouts are wrong.

## Open questions for Michael
1. Is **about 3 weeks to the Snowmobile** and most of a school year for everything the right speed? Doubling the finish bonus would give ~66 a session.
2. When accounts launch, is a **400-coin limit** on imported coins acceptable, with all owned items kept?
3. Should children be able to **gift decorations to classmates** (fixed menu, teacher switch, off by default), or leave gifting out?

## What I could not check
- Real children. Accuracy, think time and how eagerly children chase Santa are assumptions. Log the first two weeks of real play and adjust.
- Grades 1-2 and 4-5 (only grade 3 was run; sled and delivery give G1-2 more time per question), calm mode, blind mode, and rounds with speech on.
- The default-settings runs are one run each, 30-40 minutes. The guesser/average/strong gap is within noise; the point is that it is not in the right order or anywhere near large enough.
- The proposed values: calculated, not played.
- A weak-kid full loop and the Snowmobile free-play run were prepared but not run.
- Side note for the whiteboard and math-tools audits: during runs the worked multiplication/division animation (`math_tools.js:853` → `whiteboard.js:1079`) opened the whiteboard by itself and paused the ride until it was closed. The bot had to close an open whiteboard 36 times in 90 rounds. It follows repeated × or ÷ misses (`math_tools.js:766-778`); I did not trace the exact trigger, and did not check whether a child understands they must close it.

The bot and its scripts are in `/tmp/claude-1000/s/487352783984/scratchpad/06/` (`bot.js`, `vclock.js`, `build.py`, `run.py`, `model.py`, results in `res/`). That folder is temporary; copy it if the build team wants to re-measure after the rebalance.

# Workstream G: Mini-games, economy and audio

## Goal
- Every game is a small world where **knowing the answer is how you play**, not a toll before the fun. Play 10 has
  something play 1 did not.
- Coins come from learning. A typical 17.5-minute session pays about **100** (today about 212, two thirds of it
  Santa). The 3 complaints (Santa, sled snowflakes, balance) are closed with numbers below and re-measured by bots.
- Most large upgrades take about **6-13 weeks** at 3-5 sessions a week.
- Every child can play all nine games: mouse, touch, trackpad, keyboard, switch, and in a wheelchair.
- The sound is one place: a wooden music box in a snowy cabin, balanced so the reader is always clear.

**Boundaries.** M = multiplayer (snowball GA-60 to 67, waiting mini-game D46, shared activities D48). L = questions,
hints, bank, recorded voice, and all read-aloud items. In "Depends on", *foundation* = F, *platform* and *dashboard*
= P, *world* = W, *art* and *UI* = A (look and feel). Several economy features are **built once, by W, P or M**; here G
owns only the numbers, the rule and the acceptance test. Those packages say "built in" and carry 1-3 hours, so the
master plan does not count the work twice.

## Reward table (final starting values)
All values are stored base units. Display only: grades 1-2 x1, grade 3 x10, grades 4-5 $0.25 each (D37).

**The one rule for a finished round:**
`2 x (right on first try) + 1 x (right on the retry) + finish bonus + min(pickups, 3, right answers)`
- A rushed answer (faster than it could be read; flag from L, QUX-05) pays 0 and is not an honest try.
- Finish bonus needs at least half the questions honestly tried. It rewards effort, so it is paid even if they were wrong.
- Right answers are paid when given. Finish and pickups are paid at the end. Streaks keep sound and sparkle, no coins.

| Source | Today | New | Cap |
|---|---|---|---|
| **Santa: catching him** (A3, D51) | 25, about every 77 s | **5** | at most once per 10-14 min of play (random gap, first at 3-6 min), clock saved across games, reloads and days; 4 paid visits a day |
| **Santa: bonus question** | none | **+20** if right first try, 0 if wrong (the 5 is kept) | one per visit |
| **Sled: snowflakes** (A4) | 1 per 5, no limit (15-23 a run) | **1 per 20** | 3 a run, never more than right gates |
| **Sled: jumps** (A4) | 1 + 2 flakes, no limit | **0** (score and boost only) | - |
| Sled: right gate | 2 Bunny, 3 Pine, 3 Peak | 2 on every slope | 5 gates |
| Sled: finish / Strong Run | 0 / 2 on Peak | 2 Bunny, 3 Pine, 4 Peak / removed | once |
| Skating: right gate | 2, 3 on a streak | 2 | 6 |
| Skating: Ice Stars | 1 per 3, endless | 1 per 3; one star wave per question | 2 |
| Skating: finish | 0 | 1 | once |
| Delivery: right / wrong stop | 3-4 / 1 | 2 / **0** | 5 |
| Delivery: parcels | 1 per 4, no limit | 1 per 4 | 3 |
| Delivery: finish | 0 | 3 | once |
| Fishing: right fish | 2-3, +1 streak, partly luck | 2 | 6 |
| Fishing: Golden Trout / Treasure | 3 / 4, luck | 2 / 3, earned by streaks (G-38) | 3 a game together |
| Fishing: finish | 0 | 2 | once |
| Snowball: right answer | 1 | 2 | 5 |
| Snowball: hits / decoys | 1 per 2 hits, no limit / 1 each | 1 per 10 hits, or per 2 decoys | 3 together |
| Snowball: finish | 0 | 8 (longest game) | once |
| Cocoa: right order | random 2-4, VIP 4-7, +1 streak | 2 | 8 |
| Cocoa: VIP right / perfect shift | in the above | 1 each | 3 together |
| Cocoa: finish | 0 | 2 | once |
| Bakery: right order | 2-3 | 2 | 5 |
| Bakery: decorated cookies | 0 | 1 per 2 | 3 |
| Bakery: finish | 0 | 5 | once |
| Snowman: right answer | 1 | 2 | 4 |
| Snowman: decorations / theme | 1 each up to 6 / 2 | 0 each; all picks used 1 / theme 2 | 3 together |
| Snowman: finish | 0 | 3 | once |
| Studio: right answer | 2, +2 for all | 2 | 3 |
| Studio: saving a jingle | 4 every time | 4, only the first *changed* jingle of the day with 30 s of composing | once a day |
| Blind-mode versions | 2-3, +1 streak | the same rule as the sighted game | same |
| Daily golden snowflakes | 1 each | 1 each | 3 a day |
| Squall: warm-up / golden flake | 15 / 20 each | 3 / 2 each (7 in all) | 2 squalls a day |
| All town finds together (not Santa) | none | - | **10 a day** |
| **Today goal** (D54, D81) | none | **30** for any 2 of the 3 rows; all 3 add a chosen sticker or badge | once a day |
| **Third play day of the week** (D54, D81) | none | **150** | once a week, Sunday to Saturday night |
| Refresher lesson finished | 0 | 5 | 2 a day |
| Skill mastered (dashboard rule) | 0 | 15 | once per skill |
| Growth on a skill (up 10 points, 8+ tries, 14 days) | 0 | 5 | 2 a week |
| Teacher gift (D43) | none | presets 5 / 10 / 25 / 50 | popup at 100; **200 per student per week, hard-coded**, resets Saturday night |
| Student gift (D93, D95) | none | 5 of the giver's own coins, or a small cosmetic bought for a friend | 1 coin gift per classmate and 2 items a week; on by default |
| Multiplayer snowball (M-31) | none | same snowball rule for every child, both sides | the normal daily taper |
| "snowtest" cheat | 100 | off in source; owner grant instead | - |

**Taper (D54):** game-round totals are paid at 60% (rounded up) after 20 active minutes in a day. Santa, Today, weekly
and learning bonuses are never tapered. A student with extended time gets the threshold multiplied by the same
factor. **Server safety net:** 200 coins an hour, 300 a day, gifts and the weekly 150 excluded; normal play never
reaches it. All of it except the 200 gift limit is server configuration, with a slow / normal / fast pace setting.

### What a round pays (typical child)
Typical = 75% right first try and 60% right on the retry. Old values were measured by bots; new ones are calculated.

| Game | Today | New | Largest possible | New per minute |
|---|---|---|---|---|
| Sled Bunny / Pine / Peak | 22.7 / 29.0 / 34.4 | 12.8 / 13.8 / 15.1 | 15 / 16 / 17 | 7.2 / 7.9 / 8.7 |
| Skating | 10.3 (endless farm) | 12.9 | 15 | 9.4 |
| Delivery | 22.9 | 14.2 | 16 | 7.1 |
| Fishing | 8.3 | 13.9 | 17 | 6.6 |
| Cocoa | 21.1 | 16.7 | 21 | 6.1 |
| Snowman | 8.0 | 11.6 | 14 | 5.8 |
| Bakery | 9.0 | 15.2 | 18 | 5.6 |
| Studio | 9.3 | 8.9 | 10 | 5.0 |
| Snowball | 29.8 | 19.2 | 21 | 4.6 |

Spread: 6x today, about 2x after. A strong Peak rider's flakes and jumps go from about 31 coins to at most 3.

## Price table (changes only; every other price stays)
| Item | Today | New | Why |
|---|---|---|---|
| Rainbow Icicles | 280 | 150 | next dearest porch item is 40 |
| Cookie Bakery | 55 | 25 | a learning game should not compete with a hat |
| Beat Studio | 40 | 25 | same |
| Second and later copies of a yard item | free (one purchase fills all spots) | half price | real choice; new sink |
| Giant Penguin / Santa inflatable, in the fallback list | 100 / 110 | 105 / 130 (the live prices) | two lists disagreed |
| House: Porch Lights, Big Porch, Two-Storey, Snow Castle | - | 150 / 400 / 900 / 1,500 + 10 badges | D49, confirmed by the model |
| House: Star Roof | - | 5 skill badges, no coins | D49 |

**"Should the big items cost more?" No.** With the new income the current ride prices plus the house ladder land on
the 6-12 week target. Raise prices only if real play data shows children reaching the basket in under 6 weeks.

## Pacing model, re-run with the final numbers
Assumptions, not classroom data: right first try 60 / 75 / 90% (questions are levelled to the child); 60% of retries
right; 2.4 / 2.6 / 2.8 games per 17.5 minutes (audit 06), an even mix of nine games; 5 town coins a session; 15 learning-bonus
coins a week; 60% of income saved for big items; every Santa visit collected. Santa was simulated: 1.5 visits in 17.5 minutes, 2.0 in 20-25, 2.6 in 30.

| 17.5-minute session | Games | Santa | Town | Today | Total |
|---|---|---|---|---|---|
| Lower skill | 29 | 26 | 5 | 30 | **90** |
| Typical | 36 | 30 | 5 | 30 | **101** |
| Higher skill | 42 | 35 | 5 | 30 | **112** |

For the typical child about 83% needs an answer or an honestly played game; only the Santa catch, pickups and town
finds do not. A rapid guesser gets about 13 a session, all from Santa and town.

"Large upgrades" basket = rides 1,570 + house through Two-Storey 1,450 + Yeti 150 + Rainbow Icicles 150 = **3,320**.

| Weeks to reach (running total) | Lower, 3x20 min | Typical, 3x20 | Typical, 4x25 | Typical, 5x30 | Higher, 5x30 |
|---|---|---|---|---|---|
| Coins a week | 421 | 462 | 606 | 819 | 902 |
| Porch Lights (180) | 0.7 | 0.6 | 0.5 | 0.4 | 0.3 |
| + Skis, Snowboard (420) | 1.7 | 1.5 | 1.2 | 0.9 | 0.8 |
| + Big Porch (820) | 3.2 | 3.0 | 2.3 | 1.7 | 1.5 |
| + Snowmobile (1,220) | 4.8 | 4.4 | 3.4 | 2.5 | 2.3 |
| + Two-Storey (2,120) | 8.4 | 7.7 | 5.8 | 4.3 | 3.9 |
| + Reindeer (3,020) | 12.0 | 10.9 | 8.3 | 6.1 | 5.6 |
| **+ Yeti, Rainbow Icicles (3,320)** | **13.1** | **12.0** | **9.1** | **6.8** | **6.1** |
| + Snow Castle (4,820) | 19.1 | 17.4 | 13.3 | 9.8 | 8.9 |

- **Target met** except the slowest corner (lower skill, 3x20 minutes) at 13 weeks, as D54 accepted. *Most* of the
  basket (through the Reindeer) is reached by week 12 even there.
- **Sensitive to skill level:** L aims questions at about 82% right, between the typical and higher columns.
- **Sensitive to saving:** at 50% saved the range is 7.4-15.8 weeks, at 70% it is 5.3-11.3.
- **Teacher gifts speed it up.** The full 200 every week cuts 13.1 / 9.1 / 6.1 weeks to 8.9 / 6.9 / 5.0. The popup should say so.
- **The shop runs dry sooner than D37 assumed.** The daily and weekly bonuses lift a typical year (36 weeks) to
  about 21,800 coins (lower skill 3x20: 15,100). Shop after price changes 6,575 + ladder 2,950 = 9,525. D37's 7,000 of
  new content (which includes the ladder) is not enough; G-13 plans about 10,700 including the ladder. That fills
  about 28 weeks for a typical child buying *everything* and 41 for the slowest.

**Formula to re-run:** `session = games_per_min x coins_per_round x (min(T,20) + 0.6 x max(0,T-20)) + santa_visits x (5 + 20 x accuracy) + 5 + 30`;
`week = sessions x session + 100 + 15`; `weeks = price / (0.6 x week)`. Coins per round, mean of nine games: 12.3 / 13.9 / 15.0.

## Work packages: economy

### G-01 One payout rule for all nine games
- Stage: S0
- Covers: ECO-02, ECO-03, ECO-05, ECO-06, ECO-07, ECO-08, ECO-09, ECO-14, GA-01, GA-02, GA-14, GA-15, GA-16, GA-20, GC-05, GC-06, GC-07, GC-08, GC-15, GC-16, D37, A3-A5
- What changes:
  - `SD.Games.payout(gameId, {first, retry, honest, pickups})` in `js/core/games.js`, driven by one data table (values above). Games report events and stop choosing amounts.
  - Right answers pay at once, so quitting keeps them and the Leave message becomes true (snowball, snowman).
  - Sled flakes and jumps, skating stars, snowball hits, delivery wrong stops, cocoa tips, studio save: values above. Skating: a new star wave only after an answer.
  - Stars come from the share of first-try answers through the shared `starsFor`, scaled to 3 or 5 (fixes snowman's 3 of 5). Snowball gets a separate "Sharp Thrower" ribbon.
  - Blind-mode rounds (`games.js:267`) use the same function.
- Files touched: `js/core/games.js`, all nine `js/games/*.js`
- Depends on: none (rushed flag: G-05)
- Size: 6 h, Opus
- Done when: a test feeds each game's worst case (0 right with unlimited pickups, all right, quit halfway) and gets the table's numbers; 5 minutes of star-farming on the rink pays 0.

### G-02 Santa: 5 coins and a question worth 20
- Stage: S0. **Built in W-05**; shared flights in M-23 (S5)
- Covers: ECO-01, LOOP-12 (payout and timing), D51, A3
- What changes:
  - Clock counts active play in town *and* in games: first visit 3-6 min in, then a random 10-14 min gap, saved with the player so leaving, reloading or changing scene cannot restart it (`town.js:2021`, `:2117`, `:3160`).
  - If he is due while the child is in a game, he flies about 20 s after they return.
  - Sack: 5 coins at once, then "Bonus question?" on the normal question card at the child's own level, with the teacher's skill switches respected. Right = +20 with a small show. Wrong = explanation and "You keep your 5!".
  - A missed sack waits by the child's door until picked up (one at most), so choosing a learning game never costs a visit.
  - After 4 paid visits in a day he drops an ornament only. `santa` setting on / off, default on.
  - **(D70, D77)** 3 presents per fly-by, one per child. **(D78)** At most 4 paid visits a day, then an ornament; with Santa off a mail plane drops supply packages with the same coins, question, timing and pick-one rule.
- Files touched: `js/core/town.js`, `save.js`, `questions.js` (caller only)
- Depends on: W-04, W-05. W-05 and M-23 should take these timings (W-05 says 3-5 and 10-13 min; M-23 says 10-14).
- Size: 1 h, Sonnet (numbers and test; the build is W-05's 7 h)
- Done when: a 60-minute fast-clock bot run never sees two visits under 10 min apart, including 20 scene changes and 3 reloads; the wallet moves by exactly 5 or 25.

### G-03 Timer and squall faucets
- Stage: S0. **Built in W-03 (timer) and W-04 (squall clock)**
- Covers: ECO-04, ECO-11, LOOP-01, LOOP-13
- What changes:
  - The learning timer resets only after a *counted* round (finished, at least half the questions honestly tried). Quitting restores the old value; saved per player per day (`main.js:492`).
  - Squall counts town time across visits: about every 8 min of town time, at most 2 a day, never within 40 s of Brain Boost. Pays 3 + 2 + 2.
  - Town finds share a 10-a-day cap.
- Files touched: `js/main.js`, `js/core/town.js`, `save.js`
- Depends on: W-03, W-04; G-05 for "honest"
- Size: 1 h, Sonnet (payouts, daily cap, test)
- Done when: ten enter-and-quit cycles leave the timer running; a default-settings bot sees a squall within 12 min of town time.

### G-04 The right money everywhere, and price fixes
- Stage: S0
- Covers: ECO-12, ECO-21, GA-06, GC-04
- What changes:
  - Every shown or spoken amount goes through `SD.Currency.formatDelta` / `say` (line lists in ECO-12, GA-06, GC-04). A lint test rejects raw "+N coins" text.
  - Rainbow Icicles 150, Bakery and Studio 25. (The cheat is F-08, "+10 coin" is W-06.)
- Files touched: nine games, `currency.js`, `town.js`, `ui.js`, `studio.js`, `bakery.js`
- Depends on: none
- Size: 3 h, Sonnet
- Done when: for grades 1, 3 and 5, each message equals the wallet change in every game (automated).

### G-05 Honest-try rule
- Stage: S0
- Covers: ECO-10, GA-22, GC-05
- What changes:
  - One helper `isHonest(answer)`. Rushed = first tap faster than max(0.8 s, 0.12 s x words in the question) (L's QUX-05 formula), counted from when the answers become visible. Never applied to switch, voice or blind play.
  - Rushed answers pay 0. Three in a row show "Take your time!" No blame wording. The flag is stored for the teacher view.
- Files touched: `js/core/games.js`, `questions.js`, four in-world games
- Depends on: L-05 (owns the detector; until it ships, a local copy of the same formula)
- Size: 2 h, Sonnet
- Done when: a 1-second guess bot earns 0 from game rounds in all nine games.

### G-06 Honest goals and counters
- Stage: S0. **Built in W-02**
- Covers: ECO-16, ECO-17, GA-07, GC-19, LOOP-08 (fixes only)
- What changes:
  - "Snowball Master" becomes "all questions right or 10 blocked snowballs"; the refresher goal needs the lesson; yard goal ignores an empty spot; top-star goals use the new answer-based stars.
  - Cocoa and Snowman goals need 6 of 8 orders and a matched theme; Bakery (perfect box) and Studio (first porch jingle) get one each.
  - Counters move from `pendingSync` to `stats`; the answer streak is saved.
- Files touched: `js/core/achievements.js`, `save.js`
- Depends on: G-01, W-02; W-26 replaces the goals wall later
- Size: 1 h, Sonnet (answer-based stars, two new goals, test)
- Done when: emptying the sync queue changes no goal; zero-right rounds unlock none of these.

### G-07 Rewards and catalogue as data
- Stage: S1
- Covers: ECO-19, ECO-20, D37
- What changes:
  - `rewards.json` (table above, caps, taper, pace) and `catalog.json` (id, price, tier, category, season), used by game and server. Duplicate lists in `ui.js:524-535`, `town.js`, `kid.js` go; `inflatable_santa` and `inf_santa` become one id with a mapping.
  - Each grant carries a source: learn, finish, pickup, town, santa, today, weekly, gift. Reports show learning coins apart.
  - The gift limit of 200 is a code constant on the server, not in the file (D43).
- Files touched: new `data/`, `save.js`, `ui.js`, `town.js`, `kid.js`, `rides.js`, `pets.js`
- Depends on: foundation (modules, build)
- Size: 5 h, Opus
- Done when: the build fails on a duplicate id or a price outside the catalogue; changing one number changes game and server together.

### G-08 Today, weekly and learning bonuses, and the taper
- Stage: S1 (local), S2 (server). **Card and mittens built in W-10**
- Covers: D53, D54, ECO-15, LOOP-17 (coins)
- What changes:
  - Today 30 for any two rows (D81); third play day 150 (D81) (a play day = one finished round with half its questions tried, as in W-10); refresher 5; mastery 15; growth 5.
  - No streaks, no "you missed a day"; the week resets quietly on Saturday night.
  - Taper at 20 active minutes. Message: "Your coin jar is filling slowly now. Stickers and badges still count!"
  - **(D81)** Any 2 of the 3 Today rows earn 30 coins; all 3 also earn a sticker or badge the child chooses. The weekly bonus is **150** for three different days. Re-check the 6-12 week pacing for strong daily players (G-14).
- Files touched: `games.js`, `save.js`, HUD
- Depends on: G-01, G-07, W-10 (any two rows pay the 30, D81), P-25 (mastery rule)
- Size: 3 h, Opus
- Done when: a simulated month of 3, 4 and 5 days a week matches the pacing table within 10%.

### G-09 Server wallet rules
- Stage: S2
- Covers: ECO-13, ECO-23, D38, D43 (server side)
- What changes:
  - Give platform the final numbers for PLAT-56 in place of its placeholders (80 per round, 300 an hour, 800 a day). Go straight to its "stage 2": the client sends facts, the server computes coins.
  - Per-game limits: question count, shortest believable round (60% of a fast real one), pickup cap.
  - Fresh start for old saves (D38): coins and items reset, look kept, badge and founder hat granted. ECO's 400-coin import is dropped.
  - Money display follows the *appearance* grade, never the question grade, with a one-time "Your coins are now dollars!" card.
- Files touched: `server/config/rewards.php` (generated), wallet code (platform), `currency.js`
- Depends on: **P-20 builds the wallet**; P-22 the founder reset; G-07
- Size: 3 h, Opus
- Done when: a replayed, edited or oversized claim pays nothing extra; an offline queue reconciles to the server balance.

### G-10 Teacher coin gifts: limits and the child's moment
- Stage: S2
- Covers: D43
- What changes:
  - Presets 5 / 10 / 25 / 50, to one student, a selection or the class. Popup when a gift brings a student to 100 that week: "200 per week is the maximum. It resets Saturday night." Server refuses above 200 from all staff together.
  - Whole-class gifts give each child what still fits and list who was at the limit.
  - The child sees a gift box with a preset reason. Gift coins stay out of learning reports.
- Files touched: gift endpoint and dashboard panel (platform, dashboard), gift moment in the game
- Depends on: **P-21 builds the panel and the limit**; G adds the gift moment in the game
- Size: 2 h, Sonnet
- Done when: tests at 95, 100, 195, 200 and 205 coins, across two staff and across Saturday midnight, all pass.

### G-11 Gifts between classmates
- Stage: S6
- Covers: D44, ECO-22 (gift row)
- What changes:
  - **(D93, D95)** Items: the giver buys a new small cosmetic for the friend at shop price and keeps their own things. No pets, vehicles, house steps or earned items. Coins: 5 of the giver's own, once per classmate per week.
  - 2 item gifts a week per giver, founder-hat share not counted, on by default with a teacher off-switch (D93). Preset wrapping, no text. The receiver can put it away.
- Files touched: gift endpoint, gift dialog
- Depends on: **M-34 and P-47 build it**; G marks which catalogue items can be given and tests the economy side
- Size: 1 h, Sonnet
- Done when: the third item gift and a second coin gift to one classmate are refused kindly; no item or coin is ever duplicated in a two-client test.

### G-12 "Saving for..." and shop tiers
- Stage: S3
- Covers: ECO-18 (short horizon), ECO shop tiers, LOOP-18 (soft "not yet" wording)
- What changes:
  - Pin one item: picture and bar on the HUD, results card and front door. "Save for this" replaces the red "Need 15 more".
  - Four tiers with pictures: Pocket 15-30, Cozy 35-65, Special 70-160, Big goal 300 and up.
- Files touched: shop, HUD, results card
- Depends on: UI design system, G-07
- Size: 4 h, Opus
- Done when: a pinned Snowmobile shows the same progress in all three places and survives a new device.

### G-13 New things to spend on
- Stage: S3 (first set, with W-21's house ladder), S5 (more sets)
- Covers: ECO-22, GC-37, D37, D49
- What changes: content list with prices, about 10,700 coins:

| Set | Pieces | Total |
|---|---|---|
| House ladder (D49) | 4 paid steps | 2,950 |
| Path, fence, garden lights, porch swing, chimney and roof ornaments | 6 at 120-300 | 1,200 |
| Seasonal sets, back every year at the same price | 5 sets of about 8 | 2,500 |
| Stand upgrades: cocoa, bakery, snowman yard, music stage (looks only) | 4 x 5 at 40-200 | 2,000 |
| Skins: sleds, fishing hut, rink lights | about 10 at 60-120 | 900 |
| Pet bandana, bed, bowl, toy (no upkeep, no sad pets) | about 12 at 15-60 | 420 |
| Two more jingle slots, four doorbells | 6 at 40-60 | 280 |
| Second copies of yard items | half price | about 415 |

  - No renting, upkeep, trading, random boxes or timers. ECO's coin-funded class project is dropped: D48's tree grows from right answers.
  - **(D92, D96)** Add the special roof family and the big house themes (W-41, A-57), priced inside the 6-12 week pacing.
- Files touched: `catalog.json`, art packs, stand code
- Depends on: art; W-21 builds the ladder and W-31 the seasonal events; G-07
- Size: 8 h (catalogue and in-game hooks; models are art's), Opus
- Done when: the catalogue totals at least 17,000 and every new item shows in the world and in the shop.

### G-14 Pacing check with bots, then with real play
- Stage: S0 (bots), S2 (pilot data)
- Covers: ECO-08 (verification), GC-41, D53, D54, A5
- What changes:
  - Move audit 06's bots (kept in `RnD/harness/06/`) into `tools/bots/` and re-run weak, average, strong and guesser over all nine games and a full session.
  - After two pilot weeks, compare real coins per minute, accuracy, retry success, Santa catches and games per session with the model; tune `rewards.json`.
  - Watch grade 1 against grade 5 income. If they differ by more than 15%, adjust finish bonuses, not per-question pay.
  - **(D81, D92, D93)** The bot check uses the 150 weekly bonus, theme and roof prices and gift spending.
- Files touched: `tools/bots/`, a small report script
- Depends on: G-01 to G-05; pilot data from platform
- Size: 5 h, Sonnet
- Done when: bot income is within 15% of the round table and the order is strong > average > weak > guesser.

## Work packages: shared by all games

### G-15 Input that never fights the child
- Stage: S0
- Covers: GA-03, GA-13, GA-26, GA-27, A9
- What changes:
  - One key helper in `games.js`: ignores game keys while a question, the board or a text field is open (skating's guard, for all).
  - Pointer steering without holding the button for sled and delivery; tap a gate or sign to steer to it. Only the first finger counts.
  - Watchdog log for "paused over 60 s with no visible window"; the board always shows "Back to game".
- Files touched: `js/core/games.js`, `sled.js`, `delivery.js`, `snowball.js`, `whiteboard.js`
- Depends on: none; L owns the board itself
- Size: 4 h, Opus
- Done when: Space and letters work inside a question in every game; a move-only trackpad script finishes a sled run with 5 of 5.

### G-16 Teacher settings and accommodations reach every game
- Stage: S0
- Covers: GC-14, GC-18, GA-55, GC-42
- What changes:
  - Question count: snowman and studio follow it; cocoa and bakery use short / normal shifts (5 or 8 customers, 3 or 5 cookies).
  - Untimed really is untimed everywhere. Calm mode also hides streak talk and the cocoa queue.
  - When the class timer ends, the current round finishes and saves.
- Files touched: `games.js`, `cocoa.js`, `snowman.js`, `bakery.js`, `studio.js`, `ui.js`
- Depends on: none; dashboard repeats the settings later
- Size: 3 h, Sonnet
- Done when: a settings-by-game matrix test passes for 3 / 4 / 5 questions, calm and untimed.

### G-17 "No answer" is not a wrong answer
- Stage: S0
- Covers: GA-08, GA-09
- What changes:
  - Delivery: no input during a question means stop at the signs and wait for a tap.
  - Sled: gates touch, or snap to the nearest in the last 0.5 s. No steering at all records "no answer".
  - "No answer" is a separate result in the answer record and pays nothing.
- Files touched: `sled.js`, `delivery.js`, `Q.record` caller
- Depends on: L and dashboard: accept the extra result
- Size: 2 h, Sonnet
- Done when: a hands-off bot creates 0 right and 0 wrong records in both games.

### G-18 Choice list: keyboard, switch and voice in every world
- Stage: S1 (number keys in S0 with the game fixes)
- Covers: GA-05, GC-17
- What changes:
  - Games hand the shell `ctx.choices([{label, pick()}])`. The shell gives optional large answer buttons, number keys 1-4, switch scanning and voice, once for all.
  - Cocoa: 1-4 mug, Space marshmallow, Backspace undo, Enter serve. Snowman: arrows roll, Space stacks. Bakery and studio: arrows in their grids.
- Files touched: `games.js`, `access.js`, nine games
- Depends on: G-15
- Size: 7 h, Opus
- Done when: each of the nine games can be finished with keyboard only and with one switch.

### G-19 Second try inside the worlds
- Stage: S1
- Covers: GA-23, D26, GC-24, GC-31 (retry part)
- What changes:
  - Skating: the wrong gate melts. Fishing: that fish swims off. Sled and delivery: the same question returns at the next set with the wrong answer gone and a hint in the banner. Cocoa and bakery: same customer, one more go.
  - Pays 1. Both tries recorded. Santa's question: a retry is offered for learning but adds no coins.
  - Feedback has a Next button after 1.5 s, larger text, and cocoa counts the marshmallows out in the ten-frame.
- Files touched: `games.js`, six games
- Depends on: L-12 (retry core, hints, record), G-01
- Size: 5 h, Opus
- Done when: every game shows a hint after a first miss, never a third try, and the record holds both answers.

### G-20 Fresh questions and a pace that fits
- Stage: S1 (no repeats), S4 (pace, wider pool)
- Covers: GA-48, GA-49, CUR-01 (game side)
- What changes:
  - No skill twice in one game when others are available, no item repeated within the last 40 across all games.
  - Delivery and skating signs grow to carry longer answers, unlocking more skills. New answer types go in snowball's break.
  - Pace adapts, content never does (D7): 3 quick right answers shorten waits; 2 misses lengthen them.
- Files touched: `games.js`, `questions.js` callers, `delivery.js`, `skating.js`
- Depends on: L (selector, item ids, bank)
- Size: 5 h, Opus
- Done when: 20 simulated grade 3 rounds show no item twice in 40 questions; in-world grade 3 skills rise from 11 of 21 to at least 16.

### G-21 Results card: best, medals, again
- Stage: S0 (best, again), S3 (medals)
- Covers: GA-40, GA-12, GA-50, GC-21, ECO motivation rows
- What changes:
  - "Best" at the start, "New best!" at the end, "Again!" when the timer allows, one line on what to try next, missed questions with answers.
  - Scores come from right answers first. Bakery and studio stop counting toppings and notes; delivery passes right x 10 + parcels.
  - Bronze, silver and gold per track or game with fixed targets. Gold needs 80% right.
- Files touched: `games.js`, `save.js`, `bakery.js`, `studio.js`, `delivery.js`
- Depends on: UI (UI-34) for the S3 look
- Size: 4 h, Opus
- Done when: all nine games show a best, and a topping-spam cookie does not beat a careful one.

### G-22 Reasons for the tenth play
- Stage: S3
- Covers: GA-46, GC-28
- What changes:
  - Mastery track per game: prizes at 5, 15, 30, 60 and 100 right answers. Each unlocks one visible thing. The next prize shows as a silhouette.
  - "Today's twist" by date: windy, night, giant snowballs, golden parcel, penguin guest. One small daily challenge per game for a sticker, no coins.
- Files touched: `games.js`, `save.js`, data file, nine games
- Depends on: G-21, world (sticker album)
- Size: 8 h, Opus
- Done when: a 10-play script of any game shows at least 3 different set-ups and 2 unlocks.

### G-23 Wordless how-to
- Stage: S3
- Covers: GA-47, GC-35, GC-26 (teaching part)
- What changes:
  - A 3-6 s ghost-hand demo on the first two plays and after idle time, with a short voice line.
  - Bakery shows the finished cookie on its ticket first. Studio starts with four columns already playing and grows.
- Files touched: `games.js` helper, nine small scripts
- Depends on: art (hand), L (voice lines)
- Size: 6 h, Opus
- Done when: a reviewer with sound off and text hidden can say the goal of each game from a 6-second recording.

### G-24 Adapted play for every body
- Stage: S3 (first checks in S0)
- Covers: D20, CHAR-10, CHAR-11, CHAR-12, CHAR-38 (game side)
- What changes: same speed, rules, unlocks and coins in each game:

| Game | Wheelchair version | Game change |
|---|---|---|
| Sled | same sled, high back and belt; chair waits below | none in handling |
| Skating | sledge with two short sticks | glide, spin and trail anchors |
| Snowmobile | side-transfer seat, belt, hand throttle | hands on real grips for all grades |
| Fishing | chair beside a clear ice hole, no stool | rod height |
| Snowball | lap tray of snowballs; ducks by leaning behind the wall | duck and hit shape same size |
| Snowman | pushes the ball from the chair; reach tool for the head | camera and reach points |
| Cocoa, bakery | lowered counter section | seat height; step stool for small grade 1-2 children |
| Studio | clear space at the instruments | pose anchors |

  - Ladder names adapt (sit-ski, mono-ski) at the same prices.
- Files touched: nine games' pose and prop anchors
- Depends on: art (ART-09, CHAR-P2)
- Size: 8 h, Opus; one Fable look at the animation
- Done when: a sheet of nine games x wheelchair and standing x grades 1 and 5 shows no clipping or hidden child, and bot scores match.

### G-25 Proud endings and results that reach town
- Stage: S3, town links in S5
- Covers: GA-51, GA-54, GC-38
- What changes:
  - Three endings by effort: proud, happy, "nice try" with a friend's high five. Finish line, rink bow, campfire, mug toast, waving snowman, tied ribbon, blinking porch lights.
  - Medals on the house, trophy shelf in the lodge, delivered cabins light up, pet cheers at the side.
- Files touched: `games.js`, nine games, `town.js`, `lodge.js`
- Depends on: art (clips), world
- Size: 8 h, Opus
- Done when: each game has an in-world ending of 5 s or less, skippable, that suits 0%, 50% and 100%.

### G-26 Keep what you make
- Stage: S3 (save and show at home), S5 (neighbors see it)
- Covers: GC-44, GC-45, GC-46, C3
- What changes:
  - `SD.Creations`: save, list, place, build. Ids and numbers only, never pictures or text; formats and limits in audit 05 GC-44 (12 snowmen, 12 boxes, 5 jingles).
  - "Put it in my yard" on the results card; snowman on the lawn, cookie box on the porch, album page in the lodge.
  - Shared cookies use seeded layouts, not raw taps. Parts attach only to fixed points. Server checks every field. Teacher can hide an item or turn sharing off.
  - Snowman drawn as one merged mesh with a simple far version.
- Files touched: new creations module, `snowman.js`, `bakery.js`, `studio.js`, `town.js`, `lodge.js`
- Depends on: platform (storage, checks), W-19 (places them in the yard), dashboard (gallery), M-09
- Size: 10 h, Opus
- Done when: a snowman made on one device appears identically on another from under 200 bytes; edited recipes are refused.

### G-27 Creative games by ear
- Stage: S4
- Covers: GC-43
- What changes:
  - Audio studio: arrows move, each cell plays its note, Enter toggles, P plays, S saves. Snowman and bakery offer spoken part lists. Results save like everyone else's.
- Files touched: `games.js` blind mode, `studio.js`, `snowman.js`, `bakery.js`
- Depends on: G-18, G-26, L (voice lines)
- Size: 6 h, Opus
- Done when: with the screen covered, a reviewer makes and saves a jingle.

## Work packages: the nine games

### G-28 Sled: no more empty slope
- Stage: S0
- Covers: GA-24, GA-28, A4
- What changes:
  - "Go!" button (Enter, Up, or tap a gate) once the question has been read; starts the approach at boost speed. No forced 8.5-10 s wait.
  - Slope picker never starts by itself: three picture cards with trail sign, lock and needed gear; last slope preselected.
  - A few flakes and scenery while the question waits.
- Files touched: `js/games/sled.js`
- Depends on: G-01, G-15
- Size: 3 h, Opus
- Done when: a quick reader's run has under 15 s of empty slope (today 43-51 s) and an idle child is never launched.

### G-29 Sled: feel, skill and tracks
- Stage: S3
- Covers: GA-25, GA-29, GA-30, GA-53 (sled), VIS-26 (play side)
- What changes:
  - Flakes fill a boost meter; Up spends it. Leaning makes spray and a small boost. Three air poses. All feed score and medals, not coins.
  - Tracks from sections (straight, slalom, jump line, tunnel, creek, village). Six at launch, two per slope, plus a daily one.
  - Right gate: 60 ms pause, confetti arch, rising note, slight camera widening. Wrong: soft snowbank, 1 s tumble. Calm mode reduces all.
  - Optional ghost of the child's **own** best run only.
- Files touched: sled module, track data
- Depends on: art, G-21, G-40
- Size: 12 h, Opus
- Done when: six tracks pass bot runs with income within 1 coin of each other per slope; 30 fps on a test Chromebook.

### G-30 Sled: learning on the slope
- Stage: S4
- Covers: GA-48 (sled), requirement "learning as the mechanic"
- What changes:
  - Two track sections where the slope *is* the question: slalom flags in number order or ABC order, and a number-line run where you steer to 3/4 or 350.
  - Flags and items come from L's fixed bank so they are checked and recorded.
- Files touched: sled module
- Depends on: G-29, L (order and number-line items)
- Size: 6 h, Opus
- Done when: both sections record a skill code and a right / wrong result per item.

### G-31 Snowball: honest rules
- Stage: S0
- Covers: GA-17, GA-18, GA-19, D39
- What changes:
  - Space throws where you aim (arrows move the aim, assist helps). Full auto-aim only for switch, calm and grades 1-2, one throw per 0.9 s.
  - Each block charges the Mega Ball meter; 5 blocks give one. A hit means 0.8 s of shaking off snow and the hit run ends. Calm mode unchanged.
  - Bonus round = share right x 120 s, at least 20 s. First round stays 60 s.
- Files touched: `js/games/snowball.js`
- Depends on: G-01, G-15
- Size: 4 h, Opus
- Done when: a hold-Space bot scores under 60% of the aiming bot's hits; 0 / 50 / 100% right give 20 / 60 / 120 s.

### G-32 Snowball: a stage worth fighting on
- Stage: S3
- Covers: GA-31, GA-32, GA-33, GA-34, GA-35, GA-53 (snowball), VIS-27 (play side)
- What changes:
  - Camera about 10% higher and further back. Blue-rimmed own snowballs, orange-rimmed rival ones, landing ring 0.4 s ahead.
  - Duck shows packing with a ring per ball and a shield icon.
  - Snow, ice and window blocks; two saved fort plans; one yard decoration on the fort.
  - Rival types: Builder, Lobber, Sneaker, Snow Cat. Three a day.
  - Break: the bonus clock visibly grows (+24 s of 120 at 5 questions) and an ice block lands on the fort with each right answer. New answer types fit here.
- Files touched: snowball module
- Depends on: **M-08 splits `snowball.js` into rules / view / input first**; art; L-25. The growing clock is solo only: M-28 announces the length at the end so nobody's misses show.
- Size: 10 h, Opus
- Done when: solo and multiplayer run the same rules module, and block types and rivals are picked out in a screenshot by a fresh reviewer.

### G-33 Skating: a rink you skate
- Stage: S3
- Covers: GA-36, GA-37, GA-38, GA-53 (skating), VIS-24 (play side)
- What changes:
  - Camera about 14 units away with a soft follow, widening for questions. Signs face the camera.
  - New core: drag a line and the child skates it, leaving a glowing trail. Loops spin, crossovers hop. Tap-a-gate stays as the simple way.
  - Every two rounds one thing changes: evening lights, slow moving gates, a penguin to follow. Final bow with town friends.
- Files touched: skating module
- Depends on: art, G-18
- Size: 12 h, Fable for the control feel, Opus to build
- Done when: path-skating works with touch, trackpad and arrow keys, and straight taps still cross a wrong gate 0% of the time.

### G-34 Skating: trace what you know
- Stage: S4
- Covers: GA-37 (learning part)
- What changes:
  - After questions 3 and 6, a 15 s figure to trace to music, never failed: letters and numerals for young skaters, angles and polygons for older ones, matched to the hidden question level.
- Files touched: skating module
- Depends on: G-33, L (shape and letter items)
- Size: 5 h, Opus
- Done when: a loose trace succeeds, a scribble gets a friendly second guide line, both record.

### G-35 Delivery: fix the promises
- Stage: S0
- Covers: GA-10, GA-11, GA-12, A9
- What changes:
  - Turbo button (Shift, hold Up, on-screen) spends the fuel between stops.
  - Results lead with "Right answers: 3 of 5" and the cabins to revisit.
- Files touched: `js/games/delivery.js`
- Depends on: G-01, G-17
- Size: 2 h, Sonnet
- Done when: fuel drops when used, and the results match the round.

### G-36 Delivery: a real mail route
- Stage: S3; order and address puzzles in S4
- Covers: GA-39, GA-53 (delivery), VIS-26 (play side)
- What changes:
  - A choice between stops: parcel detour, jump shortcut, frozen bridge, deer crossing. Drifts slow you; no coins lost.
  - Real cabins and house names from the town.
  - S4: some stops are mail puzzles: sort parcels by place value, find the address, read a short note and choose the house.
- Files touched: delivery module
- Depends on: art, world (house names; approved names only), L (items)
- Size: 11 h, Opus
- Done when: three routes differ in screenshots; at least 2 of 5 stops in S4 are mail puzzles.

### G-37 Fishing: playable and clear
- Stage: S0
- Covers: GA-04, GA-41, GA-42, GA-43, VIS-25 (contrast quick fix)
- What changes:
  - Arrows or Tab move between fish, Enter / Space drops and reels, 1-4 pick directly.
  - Wrong answers show and speak the full explanation until Next. The right fish shows within 1.5 s, with the boot joke beside it.
  - After 2 missed bites, auto-catch for all grades. Brighter fish outlines.
- Files touched: `js/games/fishing.js`
- Depends on: none
- Size: 3 h, Sonnet
- Done when: a keyboard-only run finishes; time from a wrong pick to the right answer is 1.5 s or less.

### G-38 Fishing: a gentle reel and a Fish Book
- Stage: S3; measuring in S4
- Covers: GA-21, GA-44, GA-45, GA-53 (fishing)
- What changes:
  - Hold to pull, let go when the line turns red (shape change too). Cannot be lost; a clean reel lands a bigger fish. One-tap version for switch and young grades.
  - 2 right in a row brings a rare fish, 4 the Golden Trout.
  - Fish Book: 16 species, sizes, best catch, some at certain times of day. Aquarium for yard or lodge.
  - S4: measure the catch on a ruler, compare two fish, read a class catch chart.
- Files touched: fishing module, save data, `lodge.js`
- Depends on: art, world, L (measurement and data items)
- Size: 11 h, Opus
- Done when: streak rewards are never random, and the book fills and survives a new device.

### G-39 Cocoa: small fixes, faster queue
- Stage: S0
- Covers: GC-13, GC-23, GC-25, VIS-31 (keep)
- What changes:
  - Count label moves off the mug rim. Marshmallow icon replaces the wrong picture; customer portraits in the queue.
  - Next customer steps up while the last leaves; tap skips. About 5 s between orders, not 9.5.
- Files touched: `js/games/cocoa.js`
- Depends on: L fixes the answers read aloud (GC-02) in the same file: do them together
- Size: 3 h, Sonnet
- Done when: 8 instantly answered orders take under 70 s (today 103).

### G-40 Shared game-feel kit
- Stage: S3
- Covers: GA-30, GA-53, GC-39 (shared parts), UI-32 (in-world part)
- What changes:
  - Small library used by all games: hit-stop, squash, camera nudge, confetti in game colours, answer burst for right, soft puff for wrong, each with a calm-mode version and a sound event.
- Files touched: new feel module
- Depends on: foundation, art (animation system), G-50
- Size: 6 h, Fable
- Done when: a reviewer compares before / after clips in three games; no effect costs over 1 ms a frame at 4x slow-down.

### G-41 Cocoa: orders that are orders
- Stage: S3 (regulars), S4 (orders)
- Covers: GC-29, GC-36, GC-39 (cocoa)
- What changes:
  - At least half the customers give a real order by hidden level: count on and compare; equal cups and change from $1; fill to 3/4 and clock times; recipe for 2 made for 6; fractions and unit price. Table in audit 05 GC-29.
  - ELA customers hand over a recipe card to read and follow in order.
  - About 10 regulars (sharing W-25's cast) with a favourite drink, a small story and a friendship sticker. Pour, steam, sip and face change.
- Files touched: cocoa module, order templates
- Depends on: L. **Orders must be items in the fixed bank (D47)**, tagged and pre-recorded, not random at play time.
- Size: 14 h, Opus (templates reviewed by L's two reviewers)
- Done when: 200 sampled orders per level all read as something a customer could say, and each has a skill code.

### G-42 Snowman: no lock-up, and a full snowman
- Stage: S0 (lock-up, teaching), S3 (parts)
- Covers: GC-01 (P0), GC-26, GC-27, GC-32, GC-22 (snowman), VIS-28 (play side)
- What changes:
  - Bottom ball at least 0.75; upper minimum `min(0.55, below x 0.9)`; Squish sets `below x 0.8` with no floor.
  - Dotted ring shows the size that fits, ball turns green in range, Squish offered at once; unstack a ball.
  - S3: the face is always free; right answers buy special pieces. 14 options become about 50, plus wave and dance poses. Close-up photo and turn-the-snowman.
- Files touched: `js/games/snowman.js`, parts data
- Depends on: art for parts (S3)
- Size: 3 h in S0 (Sonnet) + 9 h in S3 (Opus)
- Done when: for every bottom radius 0.45-1.25 a squished ball stacks (test); 0 of 4 right still gives a complete face.

### G-43 Snowman: building with math and words
- Stage: S4
- Covers: requirement "learning as the mechanic", GC-39 (snowman), audit 05 proposal 2
- What changes:
  - Build cards: "stack from smallest to largest", "the middle ball is half as wide", "use 3 buttons and twice as many pebbles", "read the clues and dress this snowman".
  - Snowball sizes shown on a simple ruler. Free decorating follows. The snowman comes alive for the photo.
- Files touched: snowman module
- Depends on: G-42, L (bank items)
- Size: 8 h, Opus
- Done when: half the questions in a round are build cards with a skill code.

### G-44 Bakery: the cookie on the ticket, and fun for everyone
- Stage: S0
- Covers: GC-09, GC-10, GC-11, GC-12, GC-31, GC-22 (bakery)
- What changes:
  - Each order starts with its own shape. Rainbow sprinkles use all six colours. Badge, swatches and labels fixed; no banner over the showcase; Undo.
  - A wrong answer still gives frosting and one topping; right adds premium toppings.
- Files touched: `js/games/bakery.js`
- Depends on: none
- Size: 3 h, Sonnet
- Done when: five orders show five shapes; a 0 of 5 round still boxes five decorated cookies.

### G-45 Bakery: bake to the recipe
- Stage: S3 (oven, animation and new look), S4 (recipes)
- Covers: GC-30, GC-39 (bakery), VIS-29 (play side)
- What changes:
  - Each order: **measure** (1/4 cup scoops to make 3/4, the graded question), **bake** (stop the dial at the right time, at worst "a bit crispy"), **decorate to the ticket** ("3 rows of 4 pearls", "half pink", "both sides match"), then free decorating.
  - Five orders from about 20, never the same set twice in a row. ELA orders are recipe steps to read and sequence.
  - Dough, cutter, oven glow, piped frosting.
- Files touched: bakery module, order data
- Depends on: L (bank items), art
- Size: 16 h, Opus
- Done when: every order is solvable by measuring, tickets are checked by the game, and rounds stay under 4 minutes.

### G-46 Studio: keep the tune, drop the timer
- Stage: S0
- Covers: GC-03, GC-34, GC-22 (studio), AUD-11 (studio message)
- What changes:
  - Instruments in the saved jingle always stay unlocked; nothing is overwritten unless the pattern changed.
  - No compose timer; the class timer does that job. Undo; Cozy Idea can be undone and clears cells 9-16.
  - "Sound is off - turn on" button when Effects are muted. Stop the loop when the Leave window opens (unverified today).
  - **(D83)** Removing the composing timer is settled; the class session timer still applies.
- Files touched: `js/games/studio.js`
- Depends on: G-01 (save bonus once a day)
- Size: 3 h, Sonnet
- Done when: a saved sleigh jingle survives a 0 of 3 visit.

### G-47 Studio: a real little music maker
- Stage: S3; music questions in S4
- Covers: GC-33, AUD-31, AUD-34, VIS-30 (play side), GC-39 (studio)
- What changes:
  - Instruments unlock for good. The game adds soft bass, chords and an ending in key. A and B parts, a drum row, a second voice, swing, "echo my rhythm". Three saved jingles (more slots in the shop).
  - One-bar count-in, pulsing light instead of tempo numbers for young grades, keyboard play. At most three notes a step.
  - S4: the quiz becomes music: finish the AB / ABB pattern, fill 3/4 of the bar, clap syllables.
  - The child plays the chosen instrument; tiles bounce.
- Files touched: studio module, jingle player
- Depends on: G-50, G-52, L, art
- Size: 13 h, Opus
- Done when: ten random patterns all sound in key and end cleanly, and old jingles still play.

## Work packages: audio

### Audio direction
A wooden music box in a snowy cabin: close, soft, handmade. Real materials (felt, wood, snow, glass, brass bell,
mug). Main theme: eight singable bars, F major, 80 BPM, celesta; its first four notes are the title motif and the
"well done" sting. Nothing sharp above 6 kHz, common sounds under 1.2 s, wrong answers gentle. Melody sits at
500 Hz-4 kHz so small speakers can play it.

### G-48 Audio bugs you can hear
- Stage: S0
- Covers: AUD-01, AUD-09, AUD-10, AUD-11, AUD-12
- What changes:
  - Gain starts at 0 in `nz`, `env` users, `cheer`, the cat sound and `auditionNote` (removes clicks up to 0.84 of full scale).
  - Clap plays once; nine generic emotes get their own sound; other kids' emotes are quiet and voiceless.
  - Jingles get their own bus and voice budget, so muting Effects or busy music no longer kills notes.
  - Sound resumes from any stopped state at the next tap; all clips go through the mixer.
- Files touched: `js/core/audio.js`, `studio.js`, `kid.js`, `town.js`
- Depends on: L-07 edits the same file (AUD-02, 06, 07): one agent or strict order
- Size: 4 h, Opus
- Done when: a test renders every sound at 44.1 and 48 kHz with no isolated spike.

### G-49 Cheap balance pass on today's engine
- Stage: S0
- Covers: AUD-14 (first pass), AUD-20
- What changes:
  - Raise music about 9 dB and footsteps about 6, trim purchase and right sounds, music dips 8 dB under speech instead of 14. Mono 0.7 s reverb, off on the low tier.
- Files touched: `audio.js`
- Depends on: G-48
- Size: 2 h, Sonnet
- Done when: rendered music is -27 LUFS (+/-2) and -35 under speech.

### G-50 New sound engine and mixer
- Stage: S1 (engine and events), S3 (samples)
- Covers: AUD-29, AUD-14, AUD-15, AUD-21
- What changes:
  - Hybrid: 60-80 short mono samples (CC0 or our own, each source logged) + composed music as note data + today's synthesis for engines, wind and glides. About 1-1.5 MB in all, 150 KB first, the rest per game.
  - Buses: reader, character, reward, world, ui, music, ambience, jingle → master → limiter at -2 dBFS.
  - Targets: reader -18 LUFS, characters -21, rewards -22 to -24, common sounds -28 to -32, music -27 (ducked -35), ambience -36, steps peak -26 to -28.
  - Reader ducks music 8 dB and world 4; rewards duck music 3. 32 voices, 12 for jingles.
  - Event API `SD.Audio.play / loop / music.set / speak`. Each event is data: samples, level, variation, cooldown, bus, caption. Unknown names fail the build.
- Files touched: new audio module and data; adapter for old `SD.A` calls
- Depends on: foundation (build, asset loader); L plugs the reader bus in
- Size: 14 h, Opus; Fable for the design
- Done when: an automated render checks every event against its bus target within 2 dB, 685 sources leave no leak, CPU is no higher than today.

### G-51 Music that plays along
- Stage: S3
- Covers: AUD-18, AUD-17 (music), GA-52, GC-40 (music)
- What changes: one theme, nine moods, 2-3 layers each, chosen by `energy` 0-1.

| Place | Lead sound | Follows |
|---|---|---|
| Town day / evening | celesta and plucks / slow felt piano | time of day |
| Lodge | upright bass, brushes | shop open: softer |
| Sled | fiddle-like pluck, sleigh bells | speed, streak |
| Delivery | same family, engine-friendly rhythm | speed, last cabin |
| Skating | waltz, glass bells | trail length, final show |
| Snowball | pizzicato, woodblock | bonus round adds drums |
| Fishing | soft pads, drips | a bite adds a pulse |
| Cocoa | warm swing, clarinet-like lead | length of the queue |
| Bakery | same family, slower, brushes | baking, showcase |
| Snowman | bouncing low reed | one layer per ball |
| Studio | silent; the child's tune is the music | - |

  - Questions drop to one soft layer. Four-note stings for right, streak, finish, badge.
- Files touched: music data, game hooks
- Depends on: G-50; art direction from *art*
- Size: 14 h, Fable to compose, Opus to wire
- Done when: each game's loop runs 60 s without an exact repeat, sits under 30% energy below 300 Hz, and Michael approves the theme.

### G-52 Sounds for every game
- Stage: S3
- Covers: AUD-16, AUD-17, GA-52, GC-40
- What changes: 4-6 variants per common sound, never the same twice running; coins rise in pitch in a quick run.

| Place | New or replaced sounds |
|---|---|
| All | card opens, hint, try again, next, neutral streak end, coin run, "not enough yet" (not the wrong sound), new item, friend arrives |
| Sled | wind by speed, near miss, ramp, two landing sizes, spray, gate burst, finish crowd |
| Snowball | throw by power, hits on snow / ice / wood / kid, block, incoming from left or right, bonus start |
| Skating | edge push, spin by speed, clean gate, stop spray, trail shimmer |
| Delivery | mailbox, a doorbell per cabin, crate, drift, turbo |
| Fishing | cast, line tension, ice creak, bubbles, three splash sizes, book page |
| Cocoa | shop bell, marshmallow notes that count up, ladle, mug, sip, tip jar |
| Snowman | roll pitch falls as the ball grows, stack thump, a sound per part, hat finale |
| Bakery | scoop, dough, cutter, oven door, tray, ding, piping by pressure, sprinkles, ribbon |
| Studio | four drums, metronome |
| Lodge, closet | cloth, hat, boots, pet, room tone |

- Files touched: event data, samples, nine games
- Depends on: G-50, G-40
- Size: 12 h, Opus
- Done when: every row plays in its game, no event breaks its cooldown, and the licence log is complete.

### G-53 A town that breathes
- Stage: S3
- Covers: AUD-19
- What changes:
  - Quiet air bed, occasional birds, far sleigh bells, creek, softer evening. A small positioned loop at each game entrance. Left-right pan and distance volume only. Six step sounds per surface.
- Files touched: town audio
- Depends on: G-50, world (entrances)
- Size: 4 h, Opus
- Done when: 10 s of idle town measures -36 LUFS (+/-3), not silence, and entrances can be found by ear.

### G-54 Porch jingles, done kindly
- Stage: S3 (own porch), S5 (neighbors)
- Covers: AUD-30, AUD-32, AUD-33, D52
- What changes:
  - **Plays only while you stand on that porch** (porch floor plus a step), with a 0.6 s fade in and out. No street radius, no nearest-house contest, no crossfade between houses.
  - Plays twice with an ending, then rests 30 s for that listener; the doorbell replays it. Music dips to about 35%, not 6%.
  - Drifting note and caption "Maya R.'s jingle". Kids can mute others' jingles; teachers can mute for the class; off in Sensory Calm. Silent during questions and read-aloud.
  - Stored packed, 64 bytes at most: version, tempo index, instrument index, step bits. No text. Teacher can clear one.
  - **(D82)** A house with a tune shows small floating notes visible from the road; the tune itself still plays only on the porch.
- Files touched: jingle player, `town.js`, server check
- Depends on: M-11 (neighbors' porches), platform, G-47
- Size: 4 h, Opus
- Done when: standing at the gate or road is silent, on the porch it plays, and a malformed jingle is refused.

### G-55 Sound controls, captions and calm
- Stage: S2 (per-student, class sound), S3 (popover, captions)
- Covers: AUD-22, AUD-23, AUD-24, AUD-25
- What changes:
  - Three picture rows: Music, Sounds, Reader, five steps each, plus one Quiet button. The technical voice list is hidden.
  - Volume saved per student, default 60%. Class sound: all / voice only / silent.
  - Every event has a caption, and critical ones an on-screen sign (bite, buzzer, incoming ball). Spoken lines show as text. The build fails if one is missing.
  - Sensory Calm drops buzzers and crowds, softens starts, holds one music layer, mutes others' jingles.
  - **(D82)** Music, voice volume and voice speed follow the child to any device (with the account save).
- Files touched: audio data, sound popover, `access.js`
- Depends on: G-50, UI, dashboard, platform; L (reader volume and speed)
- Size: 7 h, Opus
- Done when: each game can be played muted with nothing missed, and "voice only" cannot be overridden by a child.

### G-56 Chromebook cost of the games
- Stage: S1
- Covers: GC-20, D35
- What changes:
  - Measure all nine on Michael's Chromebooks. First cuts: shadows only near the stand, fewer background trees in cocoa and snowman (142-149k triangles). Refresh stale header comments.
- Files touched: `cocoa.js`, `snowman.js`, others as measured
- Depends on: foundation (performance readout), owner (devices)
- Size: 3 h, Opus
- Done when: all nine hold 30 fps on the weakest device.

## Effort by stage
Packages that span stages are counted in their first stage; hours are split roughly.

| Stage | Packages starting here | Hours in the stage |
|---|---|---|
| S0 | 21: G-01, G-02, G-03, G-04, G-05, G-06, G-14, G-15, G-16, G-17, G-21, G-28, G-31, G-35, G-37, G-39, G-42, G-44, G-46, G-48, G-49 | 58 |
| S1 | 7: G-07, G-08, G-18, G-19, G-20, G-50, G-56 | 33 |
| S2 | 3: G-09, G-10, G-55 | 11 |
| S3 | 20: G-12, G-13, G-22, G-23, G-24, G-25, G-26, G-29, G-32, G-33, G-36, G-38, G-40, G-41, G-45, G-47, G-51, G-52, G-53, G-54 | 171 |
| S4 | 4: G-27, G-30, G-34, G-43 | 59 |
| S5 | 0: - | 9 |
| S6 | 1: G-11 | 1 |
| **All** | **56** | **about 342** |

## Finding coverage table
| ID | Goes to |
|---|---|
| GA-01 | G-01 |
| GA-02 | G-01 |
| GA-03 | G-15 |
| GA-04 | G-37 |
| GA-05 | G-18 |
| GA-06 | G-04 |
| GA-07 | G-06 |
| GA-08 | G-17 |
| GA-09 | G-17 |
| GA-10 | G-35 |
| GA-11 | G-35 |
| GA-12 | G-21, G-35 |
| GA-13 | G-15 |
| GA-14 | G-01 |
| GA-15 | G-01 |
| GA-16 | G-01 |
| GA-17 | G-31 |
| GA-18 | G-31 |
| GA-19 | G-31 |
| GA-20 | G-01 |
| GA-21 | G-38 |
| GA-22 | G-05 |
| GA-23 | G-19 |
| GA-24 | G-28 |
| GA-25 | G-29 |
| GA-26 | G-15 |
| GA-27 | G-15 |
| GA-28 | G-28 |
| GA-29 | G-29; a friend's ghost dropped; own ghost only |
| GA-30 | G-29, G-40 |
| GA-31 | G-32 |
| GA-32 | G-32 |
| GA-33 | G-32 |
| GA-34 | G-32 |
| GA-35 | G-32 |
| GA-36 | G-33 |
| GA-37 | G-33, G-34 |
| GA-38 | G-33 |
| GA-39 | G-36 |
| GA-40 | G-21 |
| GA-41 | G-37 |
| GA-42 | G-37 |
| GA-43 | G-37 |
| GA-44 | G-38 |
| GA-45 | G-38 |
| GA-46 | G-22; class-wide goal is M's neighborhood tree (D48) |
| GA-47 | G-23 |
| GA-48 | G-20, G-30 |
| GA-49 | G-20 |
| GA-50 | G-21 |
| GA-51 | G-25 |
| GA-52 | G-51, G-52 |
| GA-53 | G-29, G-32, G-33, G-36, G-38, G-40 |
| GA-54 | G-25 |
| GA-55 | G-16 |
| GA-60 | handed to workstream M: match flow (D29, D39, D40 apply) |
| GA-61 | handed to workstream M: arena and teams |
| GA-62 | handed to workstream M: split `snowball.js` into rules, view and input: G-32 waits for this |
| GA-63 | handed to workstream M: leaving and lost connections |
| GA-64 | handed to workstream M: finding a match from town |
| GA-65 | handed to workstream M: kindness and safety rules |
| GA-66 | handed to workstream M: fair across grades |
| GA-67 | handed to workstream M: multiplayer coins, using the reward table above |
| GC-01 | G-42 |
| GC-02 | handed to workstream L (L-07): Cocoa reads answers it must keep silent (one shared `speechFor`) |
| GC-03 | G-46 |
| GC-04 | G-04 |
| GC-05 | G-01, G-05 |
| GC-06 | G-01 |
| GC-07 | G-01 |
| GC-08 | G-01 |
| GC-09 | G-44 |
| GC-10 | G-44 |
| GC-11 | G-44 |
| GC-12 | G-44 |
| GC-13 | G-39 |
| GC-14 | G-16 |
| GC-15 | G-01; different numbers chosen, see Conflicts |
| GC-16 | G-01 |
| GC-17 | G-18 |
| GC-18 | G-16 |
| GC-19 | G-06 |
| GC-20 | G-56 |
| GC-21 | G-21 |
| GC-22 | G-42, G-44, G-46 |
| GC-23 | G-39 |
| GC-24 | G-19 |
| GC-25 | G-39 |
| GC-26 | G-23, G-42 |
| GC-27 | G-42 |
| GC-28 | G-22 |
| GC-29 | G-41 |
| GC-30 | G-45 |
| GC-31 | G-19, G-44 |
| GC-32 | G-42 |
| GC-33 | G-47 |
| GC-34 | G-46 |
| GC-35 | G-23 |
| GC-36 | G-41 |
| GC-37 | G-13 |
| GC-38 | G-25 |
| GC-39 | G-40, G-41, G-43, G-45, G-47 |
| GC-40 | G-51, G-52 |
| GC-41 | G-14; pay-by-skill dropped: it would hint at the hidden level; checked by measurement instead |
| GC-42 | G-16 |
| GC-43 | G-27 |
| GC-44 | G-26 |
| GC-45 | G-26 |
| GC-46 | G-26 |
| GC-47 | handed to workstream M (M-19): kind stamps, now the house stickers of D42 (the owner sees who left them) |
| GC-48 | handed to workstream M (M-36 to M-38): only Jam Session, Co-op Cocoa Stand and Skate Together were chosen (D48) |
| ECO-01 | G-02; two paid visits a day overridden by D51 |
| ECO-02 | G-01 |
| ECO-03 | G-01 |
| ECO-04 | G-03 |
| ECO-05 | G-01 |
| ECO-06 | G-01 |
| ECO-07 | G-01 |
| ECO-08 | G-01, G-14 |
| ECO-09 | G-01 |
| ECO-10 | G-05 |
| ECO-11 | G-03 |
| ECO-12 | G-04 |
| ECO-13 | G-09 |
| ECO-14 | G-01 |
| ECO-15 | G-08 |
| ECO-16 | G-06 |
| ECO-17 | G-06 |
| ECO-18 | G-12; long-term goals, Skill Lodge and album handed to world (LOOP-09, 10) |
| ECO-19 | G-07 |
| ECO-20 | G-07 |
| ECO-21 | G-04 |
| ECO-22 | G-11, G-13; coin-funded class project dropped: D48 |
| ECO-23 | G-09; wallet build is platform's (PLAT-56); 400-coin import overridden by D38 |
| ECO-24 | handed to workstream F (F-08): cheat off by default |
| AUD-01 | G-48 |
| AUD-02 | handed to workstream L (L-07): muting music and effects must not stop read-aloud (coordinate with G-48) |
| AUD-03 | handed to workstream L (L-07, L-16): numbers with commas misread; one `speakable()` |
| AUD-04 | handed to workstream L and F (L-07, F-01): remove the neural model (D47) |
| AUD-05 | handed to workstream L (L-13): speech queue with priorities (G-50 provides the buses) |
| AUD-06 | handed to workstream L (L-07): sled and delivery must wait for any voice, not only the browser one |
| AUD-07 | handed to workstream L (L-07): sled and delivery speak raw answer text |
| AUD-08 | handed to workstream L (L-13): reading speed for recorded clips |
| AUD-09 | G-48 |
| AUD-10 | G-48 |
| AUD-11 | G-46, G-48 |
| AUD-12 | G-48 |
| AUD-13 | handed to workstream L (L-13, F-32): clip cache limit and hashed file names |
| AUD-14 | G-49, G-50 |
| AUD-15 | G-50 |
| AUD-16 | G-52 |
| AUD-17 | G-51, G-52 |
| AUD-18 | G-51 |
| AUD-19 | G-53 |
| AUD-20 | G-49 |
| AUD-21 | G-50; positive result: kept as a test |
| AUD-22 | G-55 |
| AUD-23 | G-55 |
| AUD-24 | G-55 |
| AUD-25 | G-55 |
| AUD-26 | handed to workstream L (L-07): speech input may reach Google; off by default |
| AUD-27 | handed to workstream L and F (L-16, F-01: re-record the 206 clips, remove eSpeak, add LICENSE and NOTICE); G-50 logs the licence of every sound sample |
| AUD-28 | handed to workstream L (L-16, L-27, L-28): the pre-recorded voice system |
| AUD-29 | G-50 |
| AUD-30 | G-54; looping fix kept; the "ten jingles at once" worry is overridden by D52 |
| AUD-31 | G-47 |
| AUD-32 | G-54; one-at-a-time by nearest house and wide radius overridden by D52; the rest kept |
| AUD-33 | G-54 |
| AUD-34 | G-47 |

## Conflicts and choices
| Topic | Positions | Choice |
|---|---|---|
| Santa | ECO-01, LOOP-12, MP-84: two paid visits a day | Overridden by D51. Added by me: 4 paid visits a day, first at 3-6 min |
| Santa's retry | D26 gives a retry for fewer coins; D51 says a wrong answer keeps the 5 | D51: a retry for learning, no coins |
| Cocoa and bakery pay | GC-15: tips 2-3, 4 per bakery order. ECO: 2 everywhere | ECO, one rule. The finish bonus lifts the bakery |
| Paying for effort with 0 right | GC-05: 1 coin at most. ECO: finish bonus for honest tries | ECO: struggling children should not leave with nothing; rushing still pays 0 |
| Pay by expected time (GC-41) | More for slow skills vs one flat rate | Flat. Different pay would hint at the hidden level (C2) |
| Rushed answer limit | ECO 1.5-2 s; QUX-05 by word count | Word count: fair to short and long questions |
| Snowman fixes its own pay | GC-06: 3 per answer. ECO: 2 + finish 3 | ECO |
| Bakery and Studio unlock | 25 coins, or free after 3 and 6 games | 25 coins: a clear first-week goal |
| Imported coins | ECO: keep up to 400 | Overridden by D38: fresh start |
| Teacher gift limit | ECO 50 a week, DASH-13 200, PLAT-56 2,000 a day | D43: 200, hard-coded, popup at 100 |
| Student gifts | ECO: 1 a day, fixed 10-coin menu | D44: 3 a week, something you bought |
| Jingle range | TOWN-02, MP-69, AUD-32: 12-16 units along the street | D52: on the porch only |
| Class project paid in coins | ECO sink vs D48 tree | D48: grows from right answers |
| House steps | TOWN-22's five tiers vs D49 | D49 names and prices |
| Multiplayer pay | GA-67: 1 for blocks, 5 paid matches a day; M-31: solo rule, normal taper | M-31 |
| Town cap against Santa | ECO: 20 town coins a day would block a 25-coin Santa (raised by W, M and P) | Santa is outside the cap; finds and squalls share 10 a day |
| What earns the Today 30 | W-10: all three rows. Here: the Play and Learn rows | Play and Learn: coins come from learning, and a shy child is not forced to share. W-10 to adjust |
| Santa timing | W-05 3-5 and 10-13 min; M-23 10-14; here 3-6 and 10-14 | 3-6 and 10-14, the values the model used |
| Sled and rink speech, shared edits | L-07, G-01 and G-48 touch the same files in S0 | One agent per file, or L-07 first |
| Sled ghosts | GA table: a friend's ghost | Own ghost only: comparing children is what C4 and D48 avoid |
| House ladder in the 7,000 | D37 says about 7,000 more content; D54 raised income after that | About 10,700 needed (G-13) |

## Owner actions needed
- Approve the main theme and about 10 sound samples (15 minutes, before G-51 and G-52 are finished).
- Bring the three Chromebooks for sound (small speakers), trackpad steering and frame rate.
- After two pilot weeks, look at the pacing report and pick slow / normal / fast.

## Open questions for the owner
1. **Settled (D81): the weekly bonus is 150.** Was: a child who plays only 3 short sessions a week and finds questions hard needs about 13 weeks for the whole large set. Fine, or raise the weekly bonus from 100 to 130?
2. The third-session bonus counts three different *days*. Do any of your classes play twice on one day?
3. Remove the Beat Studio composing timer and rely on the class timer? (Plan assumes yes.)
4. May snowmen and cookies appear to classmates automatically, with a teacher hide button? (Plan assumes yes; they cannot contain words or drawings.)

## Bullets for Michael
**Coins and prices**
- Santa now gives 5 coins, plus 20 more for a right answer to his bonus question (new question).
- Santa comes at most once every 10 minutes, at a slightly surprising time, so a 15-20 minute session sees him once or twice.
- If Santa comes while a child is in a game, his sack waits for them (new).
- After four Santa visits in one day he brings an ornament instead of coins.
- Sled snowflakes give at most 3 coins a run instead of 15-20 or more, and jumps give score instead of coins.
- Every game pays the same way: 2 coins for a right answer, 1 for a right second try, a small bonus for finishing, and at most 3 for things picked up.
- Harder sled slopes give a slightly bigger finish bonus, not more free coins.
- Skating can no longer be farmed for endless stars.
- Snowball pays for right answers more than for throwing.
- Beat Studio pays its saving bonus once a day, and only for a tune the child really worked on.
- Tips in Cocoa and fish in Fishing are no longer a matter of luck.
- Wrong delivery stops no longer pay.
- Answers tapped too fast to have been read pay nothing, with a kind "Take your time!"
- Coins for right answers are kept even if a child has to leave mid-game.
- A typical 15-20 minute session earns about 100 coins, mostly from learning.
- Finishing the daily goal gives 30 coins (new).
- The third day of play in a week gives 150 coins (D81), and missing days never costs anything (new).
- After about 20 minutes in a day, game coins slow down gently (new).
- Finishing a refresher lesson, mastering a skill or improving a lot gives bonus coins (new).
- Large upgrades take about 6 to 13 weeks, depending on how often and how long a child plays.
- Big prices stay as they are; Rainbow Icicles drop to 150, and Bakery and Beat Studio cost 25 to open.
- A second copy of a yard decoration costs half price.
- Coin messages always match the child's wallet, in coins or dollars.
- Money is shown by the grade the child appears as, never by question level.
- The learning timer can no longer be dodged by opening and leaving a game.
- The snow squall really happens now, with small rewards, at most twice a day.
- Children can pin one item they are "Saving for" and watch the bar fill (new).
- Shop items are grouped by size of goal, and "not enough coins" becomes "save for this".
- More to buy through the year: house upgrades, seasonal sets, stand upgrades, skins, pet things and jingle extras (new).
- Teachers can give 5, 10, 25 or 50 coins, see a message at 100, and stop at 200 per student per week (new).
- Children can give classmates up to 3 decorations a week if the teacher allows it (new).
- Coins live on the server, so they cannot be edited on the Chromebook.
- When accounts start, everyone starts fresh with coins and items; their look stays, and early players get the founder badge and hat (new).
- Coin rates can be changed without rebuilding the game, with slow, normal and fast settings (new).
- Goals now need the skill they name.
- Test players re-check the coin balance before launch, and real play data is checked after two weeks.

**All games**
- Every game can be played with a keyboard, a touchscreen, a trackpad or one switch.
- Steering works by moving the pointer; no more click-and-hold.
- A second try with a hint, inside every game (new).
- Not answering is no longer counted as a wrong answer in your reports.
- The same questions stop coming back so often.
- Games speed up or slow down a little to fit the child, without changing the question level.
- The number of questions you set, calm mode and untimed mode work in every game.
- When class time ends, the current round finishes and saves.
- Personal bests, an "Again!" button and a review of missed questions on the results screen.
- Bronze, silver and gold medals (new).
- Prizes that unlock with right answers in each game, and a different twist each day (new).
- A short demonstration without words shows how to play (new).
- Children in wheelchairs take part in all nine games with their own rides and tools, at the same speed and pay (new).
- Small first graders are no longer hidden behind counters, and hands sit on the handlebars.
- Happier endings that suit how the round went, never a sad one.
- Medals and trophies show at home and in the lodge, and pets cheer from the side (new).
- Snowmen, cookie boxes and tunes are saved and can be shown in the yard, on the porch and in an album (new).
- Teachers can hide any shown creation or turn sharing off (new).
- Blind children can make tunes, snowmen and cookies by ear (new).
- Games run at a steady speed on the oldest Chromebooks.

**Sled**
- A "Go!" button, so quick readers do not wait on an empty slope.
- Children choose their slope from pictures; it never starts by itself.
- A boost meter, leaning turns and air tricks (new).
- Six different tracks plus a daily one, and a ghost of your own best run (new).
- Slopes where you steer through flags in number or alphabet order (new).

**Snowball fight**
- Aiming matters: holding one key no longer wins.
- Blocking snowballs earns a giant snowball.
- The bonus round is as long as the share of right answers, from 20 seconds to 2 minutes, and children see it grow.
- Snowballs are easier to see, with a warning ring where they will land.
- Clearer ducking, three kinds of blocks and saved fort plans (new).
- Four kinds of rivals that change each day (new).

**Skating**
- A closer camera.
- Draw a path and skate it, with spins, hops and a glowing trail (new).
- The rink changes during the game and ends with a small show (new).
- Trace letters, numbers and shapes on the ice (new).

**Snowmobile delivery**
- The turbo meter finally works.
- Results tell the truth about how many stops were right.
- Shortcuts, detours, bridges and deer on the trail (new).
- Real mail puzzles: sort parcels, find addresses, read notes (new).

**Ice fishing**
- Wrong answers now get a full explanation, without a long wait for the joke.
- Missed bites no longer repeat forever, and fish are easier to see.
- A gentle reeling game that cannot be lost (new).
- Rare fish come from answering well, not luck.
- A Fish Book and an aquarium (new).
- Measure and compare your catch (new).

**Hot cocoa stand**
- Shorter waits between customers, and the marshmallows are no longer hidden.
- Customers place real orders: count, share, measure, make change, follow a recipe (new).
- Regular customers with favourite drinks and little stories (new).

**Snowman workshop**
- The game can no longer get stuck when the first snowball is small.
- A ring shows the right size, and a snowball can be taken back.
- Every snowman gets a face; right answers add special pieces.
- About 50 parts instead of 14, new poses and a close-up photo (new).
- Build cards with sizes, fractions and clues (new).

**Cookie bakery**
- The cookie matches its order, and small picture and colour faults are fixed.
- Children who miss a question still get to decorate.
- Measure, bake and decorate to a recipe, with about 20 different orders (new).

**Beat Studio**
- Instruments stay unlocked, and a saved tune is never made worse.
- No timer while composing, and an undo button.
- Drums, second part, bass and a proper ending, so every tune sounds finished (new).
- Three saved tunes (new).
- Music puzzles with patterns, fractions and rhythm (new).

**Sound and music**
- Loud clicks in some sounds are gone.
- Music, effects and the reading voice are balanced, and music steps back when a question is read.
- Sounds work on small Chromebook speakers.
- Warmer sounds made from real materials: wood, felt, snow, glass and bells (new).
- One main tune for the game, with its own version for every game (new).
- Music follows the action: faster sled, fuller song (new).
- New sounds for every game, varied so they do not become tiring (new).
- A quiet winter town with birds, a creek and faint sounds from each game (new).
- Each emote has its own sound.
- Porch jingles play only on the porch: twice, then a rest, and the doorbell plays them again.
- Children can mute other jingles, and teachers can mute them for the class (new).
- Simple picture controls for Music, Sounds and Reader, saved for each child.
- A class sound setting: everything, voice only, or silent (new).
- Captions for important sounds and spoken lines.
- Calm mode removes sudden sounds.

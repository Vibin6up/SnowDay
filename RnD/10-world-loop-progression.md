# World, core loop and progression: audit and improvement plan

Prefixes: `LOOP-` (flow, goals, onboarding, pets as motivation) and `TOWN-` (town, home, lodge, rides). Game = git HEAD 99478a9.
Coin amounts belong to file 06, networking and the ten-lot street to file 12, teacher screens to file 13. This file does not restate them; it links by ID.

## Summary
- **The town is a good playground with no reason to return.** Strong base: a big walkable map, fast travel, rides, 12 pets, a warm lodge, a house that looks great once decorated (`t01-home-from-road.jpg`).
- **P0 bug: yard decorations bought in the Lodge are never placed.** Coins are taken, the game says "placed in Left Front Lawn!", the yard stays empty (TOWN-01). This breaks the exact motivation Michael is building on.
- **The porch jingle cannot be heard from the road or at the gate** (TOWN-02). It starts at 14 units; the road is 20 away.
- **Brain Boost feels like a wall and is easy to dodge** (LOOP-01 to 03). Entering and leaving any game, or going to the title, resets it. The "you left early" message never appears.
- **The loop ends at "buy".** Nothing says what to do today, nothing is remembered tomorrow, and no session has an ending (LOOP-05, 06, 07).
- **Goals barely touch learning**: 4 of 20 are about answers, and several unlock without the skill they name (LOOP-08).
- Biggest wins, in order: fix TOWN-01/02; Today card and Wrap-up (LOOP-06, 07); Brain Boost as an invitation (LOOP-04); decorate in place with a live view (TOWN-20); house tiers (TOWN-22); sticker album and skill badges (LOOP-09, 10).

## How it works today
| Part | Where | Facts |
|---|---|---|
| Flow | `main.js` | title -> creator (7 pages) -> door scene -> town (`hub`) -> game -> results -> back at that game's entrance |
| Town | `town.js:36-64`, `159-163` | about 224 x 156 units, 9 game entrances, lodge, 9 houses (8 are scenery), 7 ramps, creek, bridge, gazebo bell |
| Movement | `town.js:78`, `2341`, `3535`, `3733` | 5.0 units/s on foot; tap to walk (A*), press and hold to steer, WASD/arrows, Space jump, R camera (3 modes), Q/E tilt, L look up |
| Fast travel | `town.js:3514` | Map or an edge pin; over 54 units it teleports, under 54 the kid walks |
| Entering | `town.js:4106`, `4322` | circle within 1.85 -> Yes/No card |
| Timer | `main.js:83-108`, `save.js:26` | `roamLimit` 0/120/180/300/480 s, default 180 |
| Day cycle | `engine.js:263` | 720 s per full day, but restarts at each scene change (TOWN-11) |
| Porch data | `save.js:35-46` | door, wreath, lights, icicles, lantern, mat, mailbox + 5 spots + 1 jingle |
| Unlocks | `save.js:47-48`, `634` | see below |

**Game unlocks.** Free: Snowball, Snowman, Sled, Fishing, Cocoa. Beat Studio 40, Bakery 55 (paid at the entrance). Skating needs Skates (30). Delivery needs the Snowmobile (400, after Skates, Skis, Snowboard: 670 in total). Sled slopes Pine and Peak come with Skis and Snowboard. The teacher switch `unlockAllGames` opens everything.

### The loop as built
```
Title: tap your card
  -> door scene, about 6 s, every sign-in (tap skips)
  -> front gate. No goal shown. Timer starts: 3:00
     |- walk or map to a game ........ 3-21 s   -> Yes/No -> game 70-240 s (3-8 questions) -> results -> back outside
     |- chase Santa's gift ........... first at 45-65 s, then about every 77 s
     |- lodge ........................ 9 s walk, Yes/No, then 2-6 s walk + Yes/No per shop corner -> buy
     |- yard ......................... step on one of 5 circles -> choose an owned item
     `- 3:00 reached ................. everything stops: "Brain Boost Time!" -> must pick a game
  -> repeat until the bell. No ending, no recap.
```
**Where the time goes (derived).** File 06's 40-minute default run held six games. At its measured 1-4 minutes a game, that is roughly a third of the time in games and two thirds in town. About 30 questions in 40 minutes.

### Walking times
Distance is the game's own path from the front gate. Times are distance / ride speed. Checked by real walks: Cocoa on foot 10.2 s, Snowball on foot 17.0 s, Cocoa by Snowmobile 3.1 s, Snowball by Snowmobile 5.2 s.

| From home to | Units | Boots | Skates | Skis | Board | Snowmobile | Reindeer |
|---|---|---|---|---|---|---|---|
| Lodge | 43 | 9 s | 6 | 5 | 3 | 3 | 2 |
| Cocoa | 51 | 10 | 7 | 5 | 4 | 3 | 2 |
| Beat Studio | 61 | 12 | 8 | 6 | 5 | 4 | 3 |
| Skating | 77 | 15 | 11 | 8 | 6 | 5 | 4 |
| Snowball | 86 | 17 | 12 | 9 | 7 | 5 | 4 |
| Snowman | 87 | 17 | 12 | 9 | 7 | 5 | 4 |
| Fishing | 89 | 18 | 12 | 9 | 7 | 5 | 4 |
| Sled Hill | 91 | 18 | 13 | 10 | 7 | 6 | 4 |
| Delivery | 99 | 20 | 14 | 10 | 8 | 6 | 5 |
| Bakery | 107 | 21 | 15 | 11 | 9 | 6 | 5 |

Between two entrances the mean is 84 units (17 s on foot). 61 of 90 trips are over 54 units, so the map teleports them. Fast travel to the Bakery took 0.6 s of play time. **Walking is not a problem; fast travel being free means rides are toys, not tools** (TOWN-30).

## Findings: loop, timer, goals, onboarding

### LOOP-01 The Brain Boost timer resets if you open and leave any game
- Type: bug | Priority: P1 | Effort: S | Same root as ECO-04
- Evidence: `main.js:492`. Measured: 21 s on the clock, enter Sled Hill, leave at once, clock back to 1.3 s. Leaving to the title resets it too (4.2 -> 0.5), and so does a page reload (from code).
- Problem: a child who learns this never has to answer a question.
- Proposal: only a *counted* game resets the clock: finished, with at least half its questions honestly tried (GC-05's rule). Keep the clock in the save, per day, not in memory.

### LOOP-02 The "you left early" message never shows
- Type: bug | Priority: P2 | Effort: S
- Evidence: quit a Brain Boost game and the title still read "Brain Boost Time!" with `strict: true`. The clock is still at its limit, so the frame loop (`main.js:95`) opens the normal window before `openRoamModal(true)` (`main.js:503`), which then returns because a window is already open (`main.js:33`).
- Proposal: LOOP-04 removes strict mode. If it stays, set `roamPaused = true` before `enterHub`.

### LOOP-03 Brain Boost interrupts in the middle of play
- Type: UX | Priority: P1 | Effort: S
- Evidence: opened at 180.0 s with Santa's sleigh in the air, so that gift is lost (the town is rebuilt on return). It cannot be closed; Escape does nothing; there is no way to finish decorating first. `t07-roam.jpg`. See also UI-29.
- The clock also runs during the door scene: `main.js:91` asks for `SD.Town.isIntro`, which does not exist. It stops while a lodge shop panel is open, so standing in a shop is free time.
- Problem: exploring is cut off as if it were wrong. That is a punishment for the part of the game that shows off what learning earned.
- Proposal: LOOP-04.

### LOOP-04 Make Brain Boost an invitation
- Type: new feature | Priority: P1 | Effort: M | Depends on: LOOP-01, DASH-12, MP-12
- At 45 s left: a friendly guide waves from the edge of the screen and says "Your next game is ready soon!" A snow globe on the HUD fills up; no red countdown.
- At zero: the kid finishes the current act (jump, purchase, decorating, a falling gift), up to 30 s of grace.
- Then a card with **three big pictures**, not all games: one that practises a skill due for review, one not played lately, one favourite. Neighbours' faces show on games they are in (MP-12).
- "One more minute" once per boost.
- First game after a boost gives a sticker, so it reads as a treat. No extra coins (file 06 owns those).
- Leaving early is allowed for a real reason; the clock simply does not reset and the card returns after 30 s in town.
- **Teacher controls** (class and student): Off, or 2 / 3 / 5 / 8 minutes; "learning first" (starts at zero, so a game comes before roaming); pause during class events and Eyes up (DASH-14). Default 3 minutes stays.

### LOOP-05 Nothing carries over to tomorrow
- Type: content | Priority: P1 | Effort: see LOOP-06, 09, 11
- Evidence: the only daily thing is three golden snowflakes worth 1 coin each, at fixed corners 91, 104 and 116 units from home (`town.js:4615`). No hint that they exist. A returning child gets the same door scene, the same line and an empty screen.
- Proposal: Today card, album, events, and a place where yesterday's work is visible (the house).

### LOOP-06 A Today card at the start of every session
- Type: new feature | Priority: P1 | Effort: M | Depends on: PLAT-54, DASH-14
- Shown at the mailbox in the door scene, read aloud, three picture rows:
  1. **Play:** one game picked for a due skill ("Try Ice Fishing").
  2. **Learn:** "Answer 10 questions" as ten empty snowflakes.
  3. **Make or share:** place a decoration, change the jingle, wave to a neighbour.
- Finishing all three gives one sticker and lights the porch star. Unfinished rows vanish at midnight with no message.
- The teacher can replace any row with a class goal from a fixed list, or type nothing and leave it automatic.
- One arrow in the world points at the current row. It replaces the edge pins (UI-25).
- Resume: if the last session ended in the middle of something, row 1 is that ("Finish your snowman").

### LOOP-07 A clean ending
- Type: new feature | Priority: P1 | Effort: M | Depends on: DASH-14
- Problem: a 10-15 minute class slot ends with a closed lid. Leaving a game midway keeps coins but the round is lost, and nobody sees what was learned.
- Proposal: **Wrap-up**, started by the teacher ("3 minutes left", then "Wrap up"), by a class time set in the dashboard, or by the child from the portrait menu.
  - At 3 minutes: a soft bell and an evening sky. No new game starts that is longer than the time left.
  - At wrap-up: the current question finishes, the game pays out and saves.
  - Recap card, 15 seconds, read aloud: skills practised as pictures, coins earned, one sticker, "Tomorrow: Santa visits." Never a percent or a level (D7).
  - The kid walks in the front door, the lights go off. Saved, signed out.

### LOOP-08 Goals do not guide play toward learning
- Type: content | Priority: P1 | Effort: M (replaced by LOOP-09, 10) | Overlaps ECO-16, 17, 18
- All 20 today:

| Group (reward) | Goals | Checked |
|---|---|---|
| Snow Many Firsts (Aurora Crown) | first coin; first emote; pet an animal; change outfit | coin and emote work |
| Ice to Meet You (Frost Comet emote) | ride skis; ride a snowboard; ramp jump; creek jump | skis, ramp, creek work. The snowboard costs 270 in total |
| Sleigh My Name (Golden Snowglobe) | Santa gift; visit Mini Rudolph; decorate yard; save a jingle | gift works. **Yard unlocks when a spot is cleared to empty** through `setPorch` (`achievements.js:565-569`), and when the TOWN-01 bug places nothing. Rudolph needs only standing nearby (`lodge.js:3469-3471`) |
| Freeze the Day (Aurora Cape) | snowball win; cocoa shift; bonus fish; build a snowman | **snowman unlocks with 0 of 5 right** |
| You're Snow Smart (Galaxy Jetpack) | 10 right answers; 5 in a row; refresher; top stars 3 times | **"refresher" unlocks from any perfect game**. Top-star progress went 3 -> 0 when the sync queue was emptied (ECO-17) |

- No goal mentions Skating, Delivery, Bakery or Sled Hill. Titles are puns a grade 1 child cannot read ("Special De-sleigh-very!"). The first two groups can finish in a day or two (estimate).
- Fix now, S: check `v === "none"` inside `spots`; count from `stats`, not `pendingSync`; require the lesson for the lesson goal.
- Keep: the five secret rewards. They are good and should move into LOOP-09.

### LOOP-09 Sticker album instead of a goals list
- Type: new feature | Priority: P1 | Effort: L
- One book, opened from the portrait. Pages: Games (3 per game), Town (secrets, ramps, bell, Santa), Creatures (each fish and pet met), My street, Seasons, Skills (LOOP-10).
- Empty spaces show a soft outline, so a non-reader sees what is missing. Tap one: the world arrow points there.
- A full page gives a yard trophy or wearable, always known in advance. No random packs, no trading, no rarity.
- Existing 20 goals map onto stickers; children keep what they have.

### LOOP-10 Skill badges tied to mastery
- Type: new feature | Priority: P1 | Effort: M | Depends on: DASH-31, CUR-04
- When a skill reaches the dashboard's mastery rule, the child gets a named badge ("Fraction Friend") with a picture, no grade, no level.
- Badges hang as **lights on the house** or a banner in the yard, so neighbours see effort, not scores. The number of badges is never shown to others.
- Badges come from the child's own question level, so every child can earn them equally.
- **Mastery-linked unlocks** should be cosmetic only (a door knocker, a lantern colour). Never lock a game or a slope behind mastery: struggling children would lose the fun first.

### LOOP-11 Events calendar
- Type: new feature | Priority: P2 | Effort: M per event after the first (L) | Depends on: MP-87
- A small data file per class: id, start, end, scenery preset, decoration set, visitor, sticker page. The teacher can turn any event off or start it by hand.

| When | Event | New things |
|---|---|---|
| January | Snow Festival | ice sculptures, blue and white lights, an ice-carver visitor |
| Late January | Kindness Week | wave and sticker page, warm lanterns |
| February | Heart Lights | paper hearts, pink lights, a postal visitor |
| February | 100th day | count-to-100 snowball sculpture (1.NS) |
| March | The Big Melt | puddles, first flowers, a robin pet colour |
| December | Winter Lights | wreaths, candles, stars, Santa as an option |

- Everything returns next year at the same price. No countdown clocks.
- Santa and holiday content: add a class switch "Santa visits: on / off". With it off, the same event is a postal plane. Many families do not celebrate, and Santa fits badly in March.

### LOOP-12 Santa: precise mechanic for the economy agent
- Type: balance | Priority: P1 | Effort: S | Payout change is ECO-01, shared version is MP-84
- First flight 45-65 s after **each** entry to town (`town.js:3160`), so every return from a game or the lodge starts a new wait. Flight 15 s; the gift drops at 47% of it, falls 4.2 s, and lies there for 90 s. Next flight 50-75 s after the last one ends. Two gifts at most on the ground. Pays 25, no daily limit, no learning.
- Measured: 2 gifts, 50 coins in 165 s when each gift was fetched.
- In a 3-minute roam a child gets two flights, and the second is usually cut off by Brain Boost.
- The sleigh itself is not in view: at the same moment as the announcement the normal camera shows only the square (`t05-santa.jpg`). The child must find the Look Up button.
- Proposal: twice a day by the class clock, camera tips up by itself for 2 s, gift holds a sticker or ornament plus file 06's coins.

### LOOP-13 The snow flurry never happens at default settings
- Type: bug | Priority: P2 | Effort: S | Same as ECO-11
- Evidence: it needs 390 s in one town visit (`town.js:100`, `3978`) and the counter restarts on every entry. Only the 8-minute and Off settings can reach it.
- It is a good moment: warm-up bonus and shivering work (tested by hand, `t04-squall.jpg`).
- Proposal: schedule by the class clock, twice a session at most, never within 40 s of Brain Boost.

### LOOP-14 First five minutes
- Type: UX | Priority: P1 | Effort: M | Extends UI-48, D19
- Evidence (played as a new player): 7 creator pages, 12 taps with everything left on default, then the door scene, then a banner "Tap the snow to walk!" and nothing else. Coins 0, no arrow until you move, five "unplayed" badges.
- With the sound off, a six-year-old gets: a red button, letters, numbers 1-5, faces, and one sentence of text. Nothing tells them games exist.
- Proposal: name comes from the account (D4) and grade from the class, so creation is one page: pick a ready-made kid (D19), change colours, go. Then:
  1. Door scene; the guide points at sparkling footprints.
  2. Footprints lead to **Hot Cocoa** (51 units, 10 s, the closest game).
  3. A two-customer version of the game.
  4. First coins and a free decoration in a gift box.
  5. The guide leads home and the child places it. They have done the whole loop in about four minutes.
- Can be skipped by the teacher per class, and never repeats.

### LOOP-15 The door scene plays at every sign-in
- Type: UX | Priority: P3 | Effort: S
- About 6 s (from the script's own timings). A tap skips it, but nothing says so. Use it for the Today card, or shorten it to 2 s after the first time each day.

### LOOP-16 The house button leaves the game
- Type: UX | Priority: P2 | Effort: S
- Evidence: `homeBtn` in town goes straight to the title with no question (`main.js:558`). A house icon in a game about having a house means "my house".
- Proposal: house = travel to my house. Sign-out lives in the portrait menu behind a confirm.

### LOOP-17 Gentle daily bonus
- Type: new feature | Priority: P2 | Effort: S | Depends on: ECO table (first finished game of the day)
- Something in the mailbox each day: a sticker, a note from the teacher, a letter from a town character. No streak counter, no "you missed 3 days", no growing reward. Letters wait; up to three stay in the box.

### LOOP-18 Things to leave out of a school product
- Type: content | Priority: P1 (design rule) | Effort: none
- No streaks that break, countdown sales, random boxes, "your pet misses you", energy or lives, pay-to-skip, rankings, pop-ups that ask to come back, or near-miss effects. Tell the child it is fine to stop.
- Already present and to be softened: the grey "Need 15 more" beside most shop items, and "Need X!" with the wrong-answer sound when a child cannot afford a game (`town.js:4373`). Offer "Save for this" instead.

## Findings: town

### TOWN-01 Yard decorations bought in the Lodge are never placed
- Type: bug | Priority: **P0** | Effort: S
- Evidence: bought the Giant Inflatable Snowman (95) from 500 coins. Result: 405 coins, item owned, toast "added to your yard!", goal unlocked, **all five spots unchanged**. Pressing "Equip in Yard" said "placed in Left Front Lawn!" and again changed nothing.
- Cause: `ui.js:1640-1646` reads `SD.Town.YARD_SPOTS`. The town exports `HOME_SPOTS`. The fallback names are `yardLeft` / `yardRight`, and `save.js:625` ignores any spot it does not know.
- The Golden Snowglobe's "Place" button uses the same function (`ui.js:2146`), so it should fail the same way (from code, not driven).
- Workaround today: walk to a circle in the yard and choose the item. That works (`y2-placed.jpg`).
- Proposal: use `HOME_SPOTS` everywhere; make `setYardSpot` return false loudly and show the success message only when it saved. Then replace the flow with TOWN-20. Add a test: buy, then check the spot.

### TOWN-02 The jingle cannot be heard from the road or the gate
- Type: bug | Priority: P1 | Effort: S | Depends on: MP-69
- Evidence: `town.js:3967-3968` measures 14 units from the middle of the house. The road centre is 20 away and the gate 17. With a saved jingle, no sound call was made at the road (z -31.5) or just inside the gate (z -36.5).
- Problem: Michael's reason for neighbourhoods is hearing each other's porches while walking by. File 12's MP-69 keeps the 14-unit radius measured from the *door*; the road is still about 17 from the door.
- Proposal: measure from the gate; start at 16 units, full at 6. At the ten-lot spacing (17.5) this gives a clean hand-over from house to house. **File 12 should take this number.**

### TOWN-03 Keys still move the kid behind the yard chooser
- Type: bug | Priority: P2 | Effort: S
- Evidence: with "Decorate" open, holding the down arrow moved the kid from (-4.6, -38) to (-1.8, -32.8). Escape did not close it. `yardSpotModal` is missing from `MODAL_IDS` (`town.js:1656`), and nothing pauses the town.
- Proposal: one shared "is a window open" helper for town, lodge and `main.js`, which keep three different lists. Escape closes every window.

### TOWN-04 "+10 coin"
- Type: bug | Priority: P3 | Effort: S
- Evidence: a golden snowflake in grade 3 says "+10 coin (1 of 3)". `town.js:2221` picks the plural from the base number. Use `Currency.formatFull` with a sign.

### TOWN-05 Town is empty of people
- Type: content | Priority: P1 | Effort: M
- Evidence: the only person is the lodge keeper, who waves. Plus Frosty (waves), a bell, six birds, chimney smoke.
- Proposal: six recurring characters with one job each (guide, baker, fisher, mail carrier, music teacher, sled ranger), standing at their game and seen in it. They wave, say one of about ten short recorded lines, and star in word problems. Two neighbours stroll the roads on simple paths. In multiplayer, real children take that role, so cap at two walkers. Budget: MP-52's cheap avatar.

### TOWN-06 Entrances and wayfinding for non-readers
- Type: UX | Priority: P1 | Effort: M | With VIS-18, UI-25, UI-27
- Good: every place has an icon, a colour, a sign and a spoken name; the map speaks and has large targets (78 px or more).
- Weak: from the gate you see the Cocoa stand and the square but no other game. Edge pins are tiny grey dots with no distance or meaning (`n23-tapwalk.jpg`). A locked place shows only a padlock on the map, so a child cannot tell what it is (`m1-map.jpg`).
- Five spots say "New!" at once; the hint arrow shows only on foot, while moving (`town.js:4131`).
- Proposal: one tall landmark per game, visible over the trees (giant mug, sled flag, fish on a pole, music note, cookie chimney, crossed snowballs). Locked map spots keep their icon, greyed, with a small lock. One arrow, one target.

### TOWN-07 Snowflake secrets are invisible work
- Type: content | Priority: P2 | Effort: S
- Three fixed spots, up to 116 units away, 1 coin. After one day it is an errand.
- Proposal: 20 hiding places, 3 chosen each day, with a sparkle sound within 20 units and a sticker for the third. Add small finds a grade 1 child can name: a lost mitten to return, animal tracks to follow, a shape or word hunt set by the teacher (1.G shapes, sight words).

### TOWN-08 Ramps and creek jump
- Type: UX | Priority: P2 | Effort: S
- Seven ramps work only on a ride (`town.js:3865`). On foot nothing happens and nothing explains it. Ramp and creek jumps fired correctly in tests.
- Proposal: a small hop on foot; a spin or flip on tap in the air; a height mark that beats your own best only.

### TOWN-09 Controls
- Type: UX | Priority: P2 | Effort: M
- Good: tap to walk, hold to steer, keys, jump buffering. All worked.
- Gaps: no way to turn the camera by touch or mouse (R, Q, E and L are keyboard only, and nowhere on screen); no two-finger trackpad turn; first-person view turns with left/right keys only. Tapping an edge pin and tapping snow next to it do very different things.
- Proposal: drag with two fingers or right button to turn; camera choice in the sound/settings popover; keep tap to walk as the main control. No on-screen joystick by default: hold-to-steer already does that job; offer it as an accessibility option.

### TOWN-10 Collisions: no serious problem found
- Type: bug | Priority: P3 | Effort: S
- Evidence: 32 s of random key driving on each of boots, skis, snowmobile and reindeer: no teleport snaps, longest standstill 1.0 s, never left the map. All entrances and secrets are reachable by path.
- Not covered: every prop edge by eye. Blocked cells are 1 unit wide, so invisible edges of up to about 1 unit around props are expected (from code).

### TOWN-11 The day restarts at morning after every game, so night never comes
- Type: bug | Priority: P2 | Effort: S
- Evidence: the cycle is 720 s (0 = morning, 0.25 = midday, 0.75 = twilight). `E.clearWorld` sets it back to 0 (`engine.js:926`) on every scene change. Tested: sky set to 0.5, one lodge visit, back in town at 0.002.
- Problem: with the 3-minute timer a child only ever sees morning to midday, which is also the blown-out white look (VIS-02). Twilight, house lights and the aurora, the prettiest part of the town and of a decorated house, are never seen on default settings.
- Proposal: keep the sky time outside the scene. Tie it to session time: morning at sign-in, afternoon in the middle, dusk and lights for the wrap-up (LOOP-07).

### TOWN-12 Two extra taps at every door
- Type: UX | Priority: P2 | Effort: S | With UI-36
- Town entrance, lodge entrance, each lodge corner and the exit all ask Yes/No. Buying one hat: map, lodge, Yes, walk, Yes, Buy, Yes, Save, exit, Yes.
- Proposal: walking in needs one big Play button; lodge corners open directly; leaving the lodge never asks.

## Findings: home, porch and yard

### Every slot today
| Slot | Options | Where chosen |
|---|---|---|
| Door | pine, holly red, sunburst gold, midnight star, peppermint | Lodge or closet, Porch tab |
| Wreath | classic, berry, golden bell, frosted, twinkle | same |
| Roof lights | party, amber, icicle blue, aurora, candy | same |
| Icicles | none, crystal, rainbow (280) | same |
| Lantern | brass, frost, crimson | same |
| Mat | woven, holly, starry | same |
| Mailbox | classic, snowman, cocoa mug, rocket | same |
| 5 spots: porch left and right, lawn left, walkway, lawn right | mini pine (free), lantern, puppy, gifts, 6 inflatables, golden snowglobe (goal reward) | walk onto the circle; the Lodge route is broken |
| Jingle | one saved | Beat Studio |

One purchase can fill several spots (the same snowman was placed twice). See file 06 for the price of copies.

### TOWN-20 Decorate in place, with the house on screen
- Type: UX | Priority: P1 | Effort: L | Depends on: TOWN-01, D25; extends UI-47
- Evidence: the Porch shop shows the **child** on a rug, not the house (`l14-porch.jpg`). Pictures are emoji. 38 cards, 6.4 screens of scrolling. The yard chooser blurs the yard (`y1-chooser.jpg`).
- Proposal: a **Decorate** button at home and in the lodge. Camera frames the whole house from the road. Glowing outlines mark the slots. Tap one: a bottom tray shows owned items, then locked ones with prices. Tapping previews it live. Buying stays a Lodge act (D25): at home, a locked item offers "Save for this" and a trip to the Lodge; in the Lodge, the same screen buys.
- Add rotate, move between slots, "put away", and two saved layouts (everyday, festival).

### TOWN-21 What neighbours can see
- Type: visual | Priority: P1 | Effort: M | With MP-68, VIS-01
- Evidence: from the road (`t01-home-from-road.jpg`): door, roof lights and lawn figures read well. Wreath, mat, lantern style and icicle colour do not. The mailbox stands in front of the right lawn spot and hides what is there. The inflatable snowman nearly repeats Frosty, who is fixed in the yard.
- Proposal: size and glow so each slot changes the silhouette or the colour at 20 units; move the mailbox 1.5 units outwards; let the child swap or remove Frosty and use that place for their own snowman (GC-45).

### TOWN-22 House tiers
- Type: new feature | Priority: P1 | Effort: L | Depends on: D22, MP-68, file 06 prices
- Missing today: colour, shape, roof, path, fence, garage, anything built by the child, anything from the teacher.

| Tier | Name | Adds | How |
|---|---|---|---|
| 0 | Cottage | today's house; **wall colour is free from day one** | start |
| 1 | Cosy | roof colour, path lights, sixth spot, chimney smoke | coins |
| 2 | Family | porch swing, fence style, pet house, display shelf for snowmen and cookies | coins |
| 3 | Grand | second-floor lights, bigger porch, animated roof ornament | coins |
| 4 | Dream | tower or treehouse, rooftop sleigh, light show timed to the jingle | coins; the long goal |

- Also: trophies from full album pages; badge lights (LOOP-10); mailbox notes the teacher picks from a fixed list; seasonal sets that swap in one tap.
- The size on the ground never changes, so a new child's cottage does not look poor beside a tier 4 house, and collision and budgets stay fixed.
- **Interior rooms:** later, P3. They are costly, and neighbours would not see them from the street.

## Findings: lodge

### TOWN-30 Does the lodge earn its place?
- Type: UX | Priority: P1 | Effort: M | Decisions D24, D25
- Yes. It is the best-looking room in the game, and one place to try and buy gives coins a meaning. In multiplayer it is the natural meeting spot.
- Layout: five shop corners plus fireplace and exit. Walks inside, from one shop to the next: 1.7-5.9 s.

| Corner | Cards | Screens of scrolling |
|---|---|---|
| Gear (Suits is a second tab) | 43 | 6.6 |
| Pet Parlor | 13 | 3.4 |
| Emotes | 12 | 1.4 |
| Rides and trails | 10 | 1.9 |
| Home and porch | 38 | 6.4 |

- Proposal: keep the room and halve the work: open corners at once; big picture tiles (UI-15); a shelf at the door with four "You can get this today" picks; a "Saving for" pin; "New" dots; owned items move to the end.
- Price clarity for grade 1 is fair: coin picture and number, and the confirm shows what is left. Show the price as coins to count up to 20.

### TOWN-31 Pet Parlor hides its own pets
- Type: UX | Priority: P2 | Effort: S
- The 12 live pets are lovely (`l20-parlor.jpg`), but tapping one only makes it hop (`lodge.js:3160`). Adopting means walking to a rug and reading cards with three colour chips, a text box, two gender chips and a price each.
- Tap a pet: camera moves in, one Adopt button, colour and name after adoption.

### TOWN-32 Free typing of pet names
- Type: bug (safety) | Priority: P1 before multiplayer | Effort: S
- 16 free characters per pet (`save.js:567`). D4 allows no free typing by students. Offer 60 picked names plus a "surprise" button. Pet names must not be sent to neighbours until then.

### TOWN-33 "Cancel" and "Save" after buying
- Type: UX | Priority: P2 | Effort: S
- Purchases are final at "Yes!", yet the panel still ends in Cancel / Save. Cancel puts the old clothes back and keeps the coins spent (from code). Use one "Done"; autosave.

### TOWN-34 "Go to Lodge" stops at the door
- Type: UX | Priority: P3 | Effort: S
- From the locked Skating arch, "Go to Lodge" lands in the lodge with no shop open. Open the Ride Showroom with Skates highlighted. The names "Winter Lodge" and "Timber Lodge" are both used (VIS-33); D24 settles it.

## Findings: pets and rides

### LOOP-20 Pets follow and hop, and that is all
- Type: new feature | Priority: P2 | Effort: M
- All 12 (40-150 coins, no other rule): follow beside the kid, teleport if over 12 units behind, chirp every 13-25 s, hop or spin when tapped, copy some emotes. Backflip, juggle, waddle, robot and Frost Comet all give the same small hop (`pets.js:1227`). No pet has a speed, skill or need. Movement is smooth, with a good spring.
- Not seen in mini-games.
- Proposal, no guilt and no upkeep:
  1. Three tricks per pet, learned from a treat earned by finishing a game. Shown on tap and to neighbours.
  2. One small job each, cosmetic: the husky points at secrets, the owl reads the question again, the penguin slides on ice, the cardinal sings your jingle.
  3. Pet waits at the side in games and cheers a right answer. It never reacts sadly to a wrong one.
  4. Pet house in the yard (tier 2). Unused pets play there, so all are visible.
  5. Pets are never hungry, sick or lonely.

### LOOP-21 Rides
- Type: new feature | Priority: P2 | Effort: M | Depends on: CHAR-10, D20
- Ladder: Skates 1.45x (30), Skis 1.9x (80), Snowboard 2.5x (160), Snowmobile 3.3x (400), Reindeer 4.3x (900, appears after the Snowmobile). Each needs the one before. Emoting hops you off.
- Strength: rides open games and slopes. Weakness: at 16-21 units/s in a 224-unit town, and with free teleport, extra speed is worth 2-4 s a trip.
- Proposal: air tricks on ramps; three short **trails** round the town against your own ghost; ride-only snow drawings (the trail stays 60 s); a sleigh for two when neighbours arrive.
- **Wheelchair (D20):** free, a real choice with its own push animation. Sit-ski and adapted snowboard at the same ladder steps and prices, hand-controlled snowmobile, a sleigh seat behind the reindeer. Same speeds. Check now for blockers: the home porch step is 0.3 and the lodge porch 0.44 high, so both need ramps in the art.

### LOOP-22 Emotes
- Type: content | Priority: P3 | Effort: S
- Seven free, five to buy (30-50), one secret. All start facing the camera, which is right alone and wrong with a friend: face the nearest child within 4 units. Snow angel is the best one because it leaves a mark; add two more that do (draw a heart, stack a mini snowman, both fade in 2 minutes).

## Bigger proposals

### A. The improved loop
```
LEARN    Today card -> a game whose questions suit the child
EARN     coins from right answers (file 06), a sticker, sometimes a badge
EXPRESS  decorate in place, dress up, write a jingle, place the snowman just built
SHOW     the street sees and hears it; neighbours leave a kind sticker (MP-85)
RETURN   wrap-up recap -> tomorrow's card, an event, a half-full album page, the street tree
```
**Alone:** the same loop. Townsfolk visit, admire one decoration by name, and leave a sticker. The town tree grows from the child's own questions.
**In a neighbourhood:** real visitors, the shared tree (MP-86), class events (MP-87). Nothing in the loop requires others to be online.

### B. Neighbourhood projects
Three a term, each a week long: light the tree, build the snow castle, repair the bridge. Progress comes from questions *finished*, so every level counts the same (MP-86's rule). Show the total only.

### C. Options and recommendation
| Option | For | Against |
|---|---|---|
| Quest log with story chapters | strongest pull | much writing and voice; hard for non-readers |
| **Today card + album + house** | clear, cheap, teacher can steer it, works in 10 minutes | less drama |
| Level and experience bar | familiar | says nothing about learning; compares children |

**Recommended: the second.** A light story comes through visitors and events.

### D. Build order
| Step | Items | Size |
|---|---|---|
| 1. Fix | TOWN-01, 02, 03, 04, 11; LOOP-01, 02, 08 (fixes); TOWN-32 | about a day |
| 2. Shape the session | LOOP-06, 07, 04, 14, 16; TOWN-12 | about a week |
| 3. Make home matter | TOWN-20, 21, 22; TOWN-31; GC-44, GC-45 | about a week, with the art pipeline |
| 4. Collect | LOOP-09, 10, 17; TOWN-07 | about a week |
| 5. Bring it alive | TOWN-05, 06; LOOP-20, 21; LOOP-12, 13 | about a week |
| 6. Season | LOOP-11, projects | ongoing |

Sizes are rough estimates of agent work, not promises.

### E. Cut or simplify
Strict Brain Boost; most Yes/No prompts; edge pins; the goals wall; the extra look-up keys (Q, E, L); the second yard item list in `ui.js:524-535` (dead when the town is loaded); punny goal titles for grades 1-2.

### F. New places and games
Each reuses existing scenery, so the cost is mostly play and questions. Codes are strands of the 2023 Indiana set, to be confirmed against file 08's matrix before building.

| Idea | Pitch | Would carry |
|---|---|---|
| Snow Post Office | sort letters and parcels by place value, address and ABC order | NS, reading foundations |
| Weather Station | read the thermometer and snow gauge, fill in the class graph | data analysis, measurement |
| Ice Block Builder | build rectangles and forts from blocks | geometry, area and volume |
| Frosty Library | short original passages, then find the sentence that proves it | reading comprehension |
| Clock Tower | set the hands to start the town's events | time, elapsed time |
| Winter Market | give change at a stall | money, decimals |
| Star Dome | join stars at coordinates, name shapes | geometry, coordinate plane |
| Animal Tracks trail | follow clues, choose the matching word | vocabulary, inference |

First two: **Post Office** (ELA and math in one, uses the delivery roads) and **Weather Station** (graphs are a gap, CUR-07; it could use the real sky setting).

**Beyond winter.** The engine separates layout from look only in part: snow is in the ground, roofs, particles, footstep sounds, rides and game names. A season pack needs a ground palette, tree and roof variants, a particle type, a ride skin table and music. Make these data when the art is rebuilt (D22). Fall and Spring are then a reskin of the town. Mini-games need more: Cocoa becomes Lemonade easily, but Sled Hill needs a new idea. Do it after the winter version is solid.

## Things that are good and should be kept
- Tap to walk with good path finding, fast travel, hold to steer, coyote-time jumping.
- The decorated house from the road, inflatables that breathe, dripping icicles.
- Lodge room, fireplace, live Pet Parlor.
- Rides that open games and slopes.
- Santa, the flurry, snow angels, the bell, Frosty: right ideas, wrong timing or payout.
- Spoken names everywhere, big map targets, coming back at the entrance of the game you left.
- Purchase confirm with the sum shown ("5,000 - 950 = 4,050 coins left").

## Open questions for Michael
1. **Santa and holidays:** is Santa fine for every class, or should a teacher switch default to off?
2. **House tiers:** may house *upgrades* cost coins only, or do you want one tier tied to learning badges? (Recommended: coins only.)

## What I could not check
- Real children, real Chromebooks, touch and trackpad feel. Input was scripted; the walks and shop visits used the game's own helpers.
- Sound: I checked whether the jingle was *called*, not how it sounds.
- Goals not driven: outfit, pet tap, jingle, fishing bonus, snowball, cocoa, Rudolph (read in code only).
- Every colour variant of pets, suits and trails; pet and ride art is file 02's.
- Collisions by eye at every prop, and the bridge and porch edges on each ride.
- The snow flurry over a real 390 s wait (started by hand).

## Evidence
Screenshots: `snow-day/shots/review/audit-10/` (`n*` new player, `t*` town, `l*` lodge, `y*` yard, `m1` map). Scripts: `/tmp/claude-1000/s/487352783984/scratchpad/10/` (temporary).

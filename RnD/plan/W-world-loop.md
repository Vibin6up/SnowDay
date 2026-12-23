# Workstream W: World and play loop (town, home, lodge, pets, rides, goals, onboarding)

Main source: `10-world-loop-progression.md` (called "file 10" below). Other audits are cited by finding ID.
Hours are rough agent-hours, not measured. Coin values marked "economy" are finalised by the economy workstream.

## Goal
Every session has a clear start, a middle and an end. A child who cannot read knows what to do in the first minute,
sees one thing to aim for today, finishes in about 15-30 minutes with something to show for it, and has a reason to
come back. Coins turn into a house the child is proud of, decorated while looking at the house itself. Learning is the
engine: the game a child is sent to practises a skill they need, badges come from skills, and nothing punishes a
missed day, a wrong answer or a short visit. Everything works alone and gets better with neighbours.

## Work packages

### Stage S0: fix what is broken today

### W-01 Yard decorations bought at the Lodge really appear
- Stage: S0
- Covers: TOWN-01 (P0), D25
- What changes:
  - `ui.js` `getYardSpotsMeta()` reads `SD.Town.YARD_SPOTS`, which does not exist; use `SD.Town.HOME_SPOTS`. Remove the
    `yardLeft` / `yardRight` fallback names and the matching branches in `getYardSpotVal`, `saveYardSpot`,
    `equipYardItemInOpenSpot`.
  - `saveYardSpot` returns whether `save.setYardSpot` accepted the spot (it returns `null` for an unknown one). The
    "placed in ..." message, the sparkle and the goal fire only on success.
  - Same path for the Golden Snowglobe "Place" button (`ui.js` reward code, about line 2146).
  - When all five spots are full, do not silently overwrite the first one: say "Your yard is full. Pick a spot to
    swap" and list the five spots.
  - Repair for children already affected: on the first town entry after the update, if a yard item is owned but in no
    spot and a spot is empty, show once "You have a decoration waiting!" with one Place button. No coins change.
- Files touched: `js/core/ui.js`, `js/core/save.js`, `js/core/achievements.js`
- Depends on: none
- Size: 3 h, Sonnet
- Done when: an automated run buys the Inflatable Snowman (95) from 500 coins, and the save shows it in a spot, 405
  coins left, and a screenshot of the yard shows it. Repeated for the Golden Snowglobe and for a full yard.

### W-02 Goals unlock only for what they say
- Stage: S0
- Covers: LOOP-08 (fixes), ECO-16, ECO-17, GA-07, GC-19 (existing goals only)
- What changes:
  - Yard goal: in the `setPorch` hook, look inside `spots` for a value other than `none`; in the `setYardSpot` hook,
    require a non-null result (file 10 LOOP-08; `achievements.js` 565-569).
  - "Refresher" goal: only from a finished refresher lesson, not from any perfect game.
  - "Snowball Master": from right answers (3 or more), never from `score >= 5`, which one hit satisfies.
  - "Build a snowman" and "cocoa shift": need at least half the questions right.
  - Top-star count and answer streak move from `pendingSync` and memory into saved `stats` counters, seeded once from
    today's values so nobody loses progress.
  - Goals a child has already unlocked are never taken away.
- Files touched: `js/core/achievements.js`, `js/core/save.js`
- Depends on: base stars on answers (economy/games workstreams, ECO-07) for the top-stars goal to be fully honest
- Size: 4 h, Sonnet
- Done when: tests show each of the 20 goals unlocks on its real action and not on the listed false ones; emptying the
  sync queue leaves the top-star count unchanged.

### W-03 Brain Boost clock cannot be dodged
- Stage: S0
- Covers: LOOP-01, LOOP-02, ECO-04, LOOP-03 (door-scene part)
- What changes:
  - `main.js` `startGame` stops calling `resetRoam()` on entry. Only a counted game resets the clock: finished, with
    at least half its questions tried.
  - Quitting a game gives the old clock value back. The value is saved per player per day, so a reload or a trip to
    the title does not reset it.
  - Early exit: set `roamPaused = true` before `enterHub`, so the right message shows instead of the normal window.
    Replace the "Oops! You left early" text with "Pick a game to finish." (UI-29 calls it a scolding).
  - Export `Town.isIntro`, which `main.js:91` asks for and the town never defines, so the door scene does not use up
    free time.
- Files touched: `js/main.js`, `js/core/save.js`, `js/core/town.js`
- Depends on: none. Replaced in look and feel by W-09; the clock rules stay.
- Size: 3 h, Sonnet
- Done when: scripted run: 21 s on the clock, enter Sled Hill, leave, clock still 21 s or more; same after a reload;
  a finished game sets it to 0; the door scene adds 0 s.

### W-04 One world clock: evening comes, the flurry happens
- Stage: S0
- Covers: TOWN-11, LOOP-13, ECO-11
- What changes:
  - A small `worldClock` kept outside the scene (memory plus save): sky time, play seconds today, next flurry, next
    Santa. Town, lodge and `main.js` read it; `E.clearWorld` no longer decides the time of day for the town.
  - Sky: the town restores its last sky time on every entry. First tuning: morning at sign-in, twilight reached after
    about 15 minutes of play, then it stays evening for the rest of the session. W-11 ties it to the wrap-up.
  - Snow flurry: counted across town visits, about every 8 minutes of town time, at most two a day, never within 40 s
    of a Brain Boost. Payout values: economy (ECO-11).
- Files touched: `js/core/engine.js`, `js/core/town.js`, `js/core/save.js`, `js/main.js`
- Depends on: workstream A should fix glowing roads and muddy twilight snow (VIS-07, VIS-08) in the same release,
  because children will now see evening for the first time
- Size: 4 h, Opus
- Done when: sky set to 0.5, one lodge visit and one game later the town is at 0.5 or later, not 0.002; a 20-minute
  scripted session at default settings has at least one flurry and reaches twilight.

### W-05 Santa: 5 coins and a bonus question
- Stage: S0
- Covers: D51, LOOP-12, ECO-01, requirement A3
- What changes:
  - Catching the gift pays **5** coins. Then "Santa has a question for you!" opens one question from the child's own
    skills and level. Right: **20 more**. Wrong: explanation as usual, and the 5 stay. "No thanks" is allowed.
  - Timing on the world clock (W-04), counted in play time and saved: first visit 3-5 minutes into the day's play,
    then 10-13 minutes after the last one (random). Leaving and re-entering never restarts it. If he is due during a
    game he waits until 20-40 s after the child is back outside.
  - Never within 40 s of a Brain Boost, and an open gift or question holds the Brain Boost card back.
  - The camera tips up by itself for 2 s when he appears, so the child sees the sleigh without the Look Up button.
  - The answer is recorded like any other (place = "santa") so it reaches reports. The 20 count as learning coins;
    only the 5 count against any daily limit on found coins.
  - Teacher switch "Santa visits", on by default. Off: a mail plane drops supply packages with the same question (D78), so no
    class earns less.
  - Built so the time, path and drop spot can come from outside (a seed and a start time), for the shared version.
  - **(D70, D77)** Each fly-by drops 3 presents, spread out. A child takes any one; the other two vanish for that child only, never for others. Present spots and the wait follow the map: in the new town (W-38), three fixed clearings per layout and presents wait 2 minutes.
  - **(D78)** Santa pays on at most 4 visits a day; after that an ornament only.
  - **(D78)** With Santa off, the mail plane drops **supply packages**: same coins, question, timing and pick-one rule, with no holiday look or words.
- Files touched: `js/core/town.js`, `js/core/questions.js` (a town caller), `js/core/save.js`, teacher settings
- Depends on: W-04; economy workstream for the ledger entry; M-23 builds the shared version in S5
- Size: 7 h, Opus
- Done when: a 20-minute scripted run gives 1 or 2 visits, 5 coins for a catch and 25 with a right answer; ten quick
  exits and entries give no extra visit; the switch off shows no Santa anywhere.

### W-06 Small bugs and unkind messages in town
- Stage: S0
- Covers: TOWN-03, TOWN-04, TOWN-33, TOWN-34, LOOP-16, LOOP-18 (wording part)
- What changes:
  - One shared "is a window open" helper used by `town.js`, `lodge.js` and `main.js` instead of three lists; it
    includes `yardSpotModal`. Keys stop moving the child behind any window, and Escape closes every window.
  - "+10 coins", not "+10 coin": use `Currency.formatFull` with a sign (`town.js:2221`).
  - Lodge shop panels end in one **Done** button; buying and wearing save at once. No Cancel that keeps the coins spent.
  - House button in town = go to my house. Leaving to the title moves into the portrait menu, with a confirm.
  - "Go to Lodge" from a locked place opens the matching shop with the right item highlighted.
  - "Need X!" with the wrong-answer sound becomes a neutral sound and "10 more coins to go!".
- Files touched: `js/core/town.js`, `js/core/lodge.js`, `js/core/ui.js`, `js/main.js`, `index.html`
- Depends on: none
- Size: 6 h, Sonnet
- Done when: with each window open, holding an arrow key moves the child 0 units and Escape closes it; a scripted buy
  then Done keeps both the item and the outfit.

### W-07 Fewer taps at doors, and one name for the lodge
- Stage: S0
- Covers: TOWN-12, UI-36, D24, VIS-33
- What changes:
  - Town entrances: a compact card with the game's picture and one big Play arrow; walking away dismisses it.
  - Lodge corners open their shop directly, with an easy Back. Leaving the lodge never asks.
  - The lodge is "Rainwater Lodge" everywhere: building sign, map, menus, dialogs, spoken lines. All text comes from
    one `lodgeName()` function that returns "Room N Lodge" when the class has a room number (field arrives in W-15).
  - Spoken lines say "the Lodge", so no recording depends on the room number. Recorded clips that say "Timber Lodge"
    or "Winter Lodge" are re-recorded or fall back to the browser voice until then.
- Files touched: `js/core/town.js`, `js/core/lodge.js`, `js/core/ui.js`, `js/core/hub.js` (sign canvas),
  `js/core/games.js`, `js/main.js`, `index.html`, `assets/audio/voices/manifest.json`
- Depends on: audio workstream for replacement clips
- Size: 5 h, Sonnet
- Done when: a search of game text finds neither old name; buying one hat from the gate takes at most 6 taps (10 today).

### W-08 Pet names from a list
- Stage: S0
- Covers: TOWN-32, D4, PLAT-04 (pet part)
- What changes:
  - Replace the text box with 60 picked names shown as tappable tiles, read aloud, plus "Surprise me".
  - Save the name's number, not text. `setPetName` refuses anything not on the list.
  - Typed names already on a device: matched to the list if equal, otherwise the pet asks for a new name once.
  - Pet names stay unsent to neighbours until this ships everywhere (agrees with PLAT-51).
- Files touched: `js/core/save.js`, `js/core/ui.js`, new small name list file
- Depends on: none
- Size: 3 h, Sonnet
- Done when: no student screen in the pet flow has a text box; calling the save function with any other text fails.

### Stage S1: give each session a shape

### W-09 Brain Boost becomes an invitation
- Stage: S1
- Covers: LOOP-03, LOOP-04, UI-29, MP-12 (single-player part), ECO-04
- What changes (detail: file 10, LOOP-04):
  - At 45 s left the guide character waves from the edge: "Your next game is ready soon!" A snow globe on the screen
    fills up. No red countdown.
  - At zero the child finishes the current act (jump, purchase, decorating, falling gift, open shop), up to 30 s.
  - The card shows **three big pictures**, not nine: one for a skill due for practice, one not played lately, one
    favourite, plus "Surprise me".
  - "One more minute" once per boost. The first game finished after a boost gives a sticker, no extra coins.
  - Leaving a boost game early is allowed; the clock does not reset and the card returns after 30 s in town.
  - The strict mode and its scolding text are deleted. Default stays 3 minutes; choices Off, 2, 3, 5, 8 minutes.
  - Picker rule in one function `nextGames(player)` shared with the Today card (W-10), using today's skill stats first
    and the learner model when it exists.
- Files touched: `js/main.js` (roam code moves to a new `loop/` module), `index.html`, css
- Depends on: W-03, W-04; W-26 for the sticker (until then a sparkle and a cheer)
- Size: 10 h, Opus
- Done when: screenshots at 45 s, 0 s and the card; a scripted purchase in progress at 0 s completes; picker never
  offers a locked game or one whose skills the teacher switched off.

### W-10 The Today card, daily bonus and weekly bonus
- Stage: S1
- Covers: LOOP-05, LOOP-06, LOOP-15, LOOP-17 (daily part), D54, ECO-18 (short-goals part)
- What changes (detail: file 10, LOOP-06):
  - At the door scene's mailbox, read aloud, three picture rows: **Play** (one game for a due skill), **Learn** ("Answer
    10 questions" as ten snowflakes that fill), **Make or share** (place a decoration, change the jingle, wave).
  - Any two rows done: **30 coins**, the porch star lights up (D81). Paid once per local day.
  - **Weekly bonus:** the third play day of the week pays **150 coins** (D81). A play day counts when one
    game is finished with at least half its questions tried, so it does not need the full card. Any three days count.
    The week starts when Saturday ends, the same reset as teacher gifts (D43).
  - No streaks, no "you missed a day", unfinished rows vanish silently at midnight. The weekly progress shows as three
    little mittens that fill.
  - Rapid guesses do not fill snowflakes (GA-22, ECO-10 rule).
  - Row 1 resumes unfinished work ("Finish your snowman") when a game supports it.
  - Door scene: full length on the first sign-in of the day, 2 s after that, with a visible Skip.
  - **(D81)** **Any 2 of the 3 rows** earn the 30 coins and light the porch star. All 3 rows also earn a sticker or badge the child chooses (a short picture choice, never coins).
  - **(D81)** The weekly bonus counts three different days and pays **150** coins.
- Files touched: new `loop/today` module, `js/core/town.js` (intro), `js/core/save.js`
- Depends on: W-03; economy workstream for amounts and the gentle slow-down after 20 minutes; server payout in S2
  (local until then)
- Size: 14 h, Opus
- Done when: a simulated week of three non-consecutive days pays the weekly bonus exactly once; reload, a second
  device clock change of one hour, or replay does not pay twice; the card is usable with the sound off by picture only.

### W-11 Wrap-up: a clean ending
- Stage: S1 (child-started and by class time on the device; the teacher button is in W-15)
- Covers: LOOP-07, TOWN-11 (session sky)
- What changes (detail: file 10, LOOP-07):
  - Portrait menu: "I'm done for today". A local setting can also hold a class end time.
  - At 3 minutes left: soft bell, evening sky. No game starts that is usually longer than the time left; those tiles
    say "Save this one for next time".
  - At wrap-up: the current question finishes, the game pays out what was earned and saves.
  - Recap card, about 15 s, read aloud: skills practised as pictures, coins earned, one sticker, one thing to look
    forward to. Never a percent, a level or a grade.
  - The child walks in at the front door, the house lights go off, the game returns to the title.
- Files touched: new `loop/wrapup` module, `js/main.js`, `js/core/games.js` (a "finish now" call), each game's end hook
- Depends on: W-04; games workstreams give every game a safe early finish (GC-42, GA-02, GC-08)
- Size: 12 h, Opus
- Done when: wrap-up started in the middle of each of the nine games saves the coins earned and shows the recap in
  under 20 s; nothing on the card reveals a level.

### W-12 The first five minutes
- Stage: S1
- Covers: LOOP-14, UI-48, GA-47 (town part)
- What changes (detail: file 10, LOOP-14):
  - A guide character (a friendly snow fox or snowman; design with workstream A) speaks and points. First version uses
    an existing pet model.
  - Door scene, then sparkling footprints to **Hot Cocoa** (51 units, 10 s, the closest game).
  - A two-customer version of Cocoa, first coins, and a gift box with a free yard decoration.
  - The guide leads home and the child places it with one tap. Whole loop in about four minutes.
  - Until it is finished, other entrances show no "New!" badges. It never repeats, and an adult can skip it.
  - Every line is spoken and also shown by pointing, so it works with the sound off.
  - **Added by the owner (D84):** the guide teaches the Map: open it, fast-travel once; then a short look at the lodge,
    the child's own house, the shop and one game door ("this is how you start a game"). Driven by the layout data
    file so it works in all three town layouts. Replayable from the menu.
  - **(D84)** The whole sequence stays under five minutes, shows at least the lodge and how to start a game, and teaches by pointing so a child who cannot read needs no words. Uses today's map until W-38 lands.
- Files touched: new `loop/firstrun` module, `js/core/town.js`, `js/games/cocoa.js` (short mode)
- Depends on: W-01, W-13
- Size: 14 h, Opus
- Done when: an automated new player who only taps where the guide points ends with coins earned and a decoration in
  the yard within 5 minutes; watched run by 2-3 real first graders (owner).

### W-13 One arrow, a readable map, fewer buttons
- Stage: S1
- Covers: TOWN-06, UI-25, UI-27 (behaviour), GA-54 (delivered cabins part), VIS-36 (behaviour)
- What changes:
  - One world arrow to one target: Today row, a pinned item, a tapped map place or an album space. It shows whether
    the child is standing, walking or riding.
  - Remove the edge pins (small dots with no meaning).
  - Keep Map, Emote and Jump as large round buttons. Clothes, ride, album and wrap-up fold into the portrait. The rest
    of the buttons fade while walking.
  - Map: locked places keep their own picture, greyed, with a small lock. "New" on at most two places, until first
    visit. One highlighted suggestion.
  - A landmark per game tall enough to see over the trees is art work: handed to workstream A with VIS-18. W supplies
    the list and positions.
  - **(D74)** The Map picture and the guide arrow are generated from the town layout data file (W-38), so they work in all three layouts.
- Files touched: `js/core/town.js`, `css/town.css`, `index.html`
- Depends on: UI workstream for final styling; works on today's look first
- Size: 9 h, Opus
- Done when: at 1366x650 at most 7 controls are visible in town (about 17 today) and the arrow points at the Today
  target from any of 10 test positions.

### W-14 Camera and touch controls anyone can use
- Stage: S1
- Covers: TOWN-09, TOWN-10
- What changes:
  - Two-finger drag (touch and trackpad) or right-button drag turns the camera. A camera choice (3 modes) appears in
    the settings popover, not only on the R key.
  - Drop the Q, E and L look keys; the camera looks up by itself for Santa, fireworks and the aurora.
  - Tap to walk stays the main control. An on-screen stick is offered only as an accessibility option.
  - First-person view turns by drag as well as by keys.
  - Tapping a map place and tapping the snow next to it behave the same: walk there, or travel if far.
  - Collisions: keep the current grid; add the random-driving test from the audit to the automated tests.
- Files touched: `js/core/town.js`, `js/core/access.js`
- Depends on: none
- Size: 7 h, Opus
- Done when: a full turn is possible with touch only and trackpad only; 32 s of random driving on each ride never
  leaves the map or stands still for more than 1.5 s.

### Stage S2: with accounts and classes

### W-15 The teacher steers the session
- Stage: S2
- Covers: LOOP-04, LOOP-06, LOOP-07, LOOP-11 (switches) teacher controls; D24, D51; supports DASH-12, DASH-14
- What changes (game side; the dashboard workstream builds the screens):
  - **Start wrap-up** button: "3 minutes left" or "Wrap up now", for a class or one student. Optional class end time.
  - Brain Boost per class and student: Off, 2, 3, 5, 8 minutes; "learning first" (a game comes before roaming); paused
    during class events and Eyes up.
  - Today card: replace a row with a class goal picked from a fixed list, or leave it automatic.
  - Switches: Santa visits, first-run guide, each event. Room number field for the lodge sign.
  - Changes apply at the next safe moment, never in the middle of a question.
- Files touched: `loop/` modules, settings reader; dashboard fields listed for the dashboard workstream
- Depends on: accounts, class settings and sync (PLAT-55, PLAT-65), dashboard (DASH-12, DASH-14), W-09, W-10, W-11
- Size: 10 h, Opus
- Done when: on two test devices, "Wrap up now" reaches both within the sync time and each recap appears; room number
  12 changes the sign to "Room 12 Lodge" with no reload of the site.

### W-16 First visit with an account
- Stage: S2
- Covers: LOOP-14 (creation part), D4, D19, UI-24, requirement C1
- What changes:
  - Name comes from the account, grade from the class (asked once only if the student has no class, D33). The creator
    opens on one page: a row of ready-made neutral starter kids, change colours, Go. Everything else is "More".
  - Then straight into W-12. A returning child sees one big Play button on their own portrait.
  - Progress in the creator is kept if the child leaves.
- Files touched: `js/core/ui.js` (creator), `js/main.js`
- Depends on: PLAT-32, PLAT-51; character workstream for the starter looks
- Size: 6 h, Opus
- Done when: a new student goes from sign-in to walking in town in at most 5 taps (12 today) with no typing.

### W-17 Founding Snow Friends
- Stage: S2
- Covers: D38
- What changes:
  - When an old device save is brought to a new account: coins and items reset, the look carries over, and the child
    gets the **Founding Snow Friend badge** (never given any other way) and the **founder hat**.
  - Clicking the hat shoots a small New Year's firework: about 2 s, a wait of a few seconds between, soft sound, no
    flashing, gentler in Sensory Calm.
  - A short welcome scene explains the fresh start kindly, with the hat as the present.
  - The badge shows in the album and as a small plaque by the door. Sharing the hat comes in M-34.
- Files touched: achievements, wearables data, town effects
- Depends on: PLAT-67 (device-save import), character workstream for the hat model
- Size: 6 h, Opus
- Done when: importing a test save gives both, a second account cannot claim the same save, and a new player has no
  route to the badge.

### Stage S3: make home, pets and collecting matter

### W-18 Decorate with the house on screen
- Stage: S3
- Covers: TOWN-20, UI-47, D25; builds on W-01
- What changes (detail: file 10, TOWN-20):
  - A **Decorate** button at home and in the Lodge. The camera frames the whole house from the road; nothing is blurred.
  - Glowing outlines mark each slot. Tap one: a bottom tray shows owned items first, then locked ones with prices.
    Tapping previews live on the house.
  - Buying is a Lodge act: at home a locked item offers "Save for this" and a trip to the Lodge; in the Lodge the same
    screen buys.
  - Rotate, move between slots, put away, undo, and two saved layouts (everyday, festival).
  - Data: slots come from the house's data in house-local positions, so any lot and any ladder step can add slots.
- Files touched: new `home/decorate` module replacing the porch tab and yard chooser in `js/core/ui.js` and
  `js/core/town.js`; `js/core/save.js` (layouts, rotation)
- Depends on: W-01; M-03 (lots built from data: agree the data shape first)
- Size: 20 h, Fable for the camera and tray design, Opus to build
- Done when: every slot can be changed without the house leaving the screen, by touch, trackpad and keyboard, at
  1366x650; switching layouts restores all slots.

### W-19 A yard worth looking at, with things the child made
- Stage: S3
- Covers: TOWN-21, GC-45, GA-45 (display), GA-54 (medals), VIS-20 (behaviour)
- What changes:
  - Rule: each slot must change the outline or the colour of the house at 20 units. Wreath, mat, lantern and icicles
    are resized or given a glow to pass (art by workstream A).
  - Move the mailbox 1.5 units outwards so it no longer hides the right lawn spot.
  - Frosty can be swapped or put away; that place can hold the child's own snowman.
  - "Put it in my yard" on results: own snowman on the lawn, cookie box on the porch table, game medals on the house,
    best fish in a small ice aquarium. Stored as recipes (ids and numbers), never pictures or text.
- Files touched: home module, `js/core/save.js`, results card hook
- Depends on: W-18; creative-games workstream for the saved recipes (GC-44, GC-46); action-games for medals and fish
- Size: 12 h, Opus
- Done when: screenshots from the road centre with each slot empty and filled differ visibly to a reviewer; a snowman
  built in the workshop stands in the yard after a reload.

### W-20 The Lodge shop and the closet
- Stage: S3
- Covers: TOWN-30, TOWN-33, UI-15 (flow), UI-16, CHAR-26 (closet flow), D25, ECO-22 ("Saving for" pin)
- What changes:
  - **Lodge:** try on and buy anything. Big picture tiles; tap shows it on the child (or pet, ride, house) with one
    large Buy or Wear button. Trying never costs; it comes off on leaving if not bought.
  - A shelf at the door with four "You can get this today" picks. "New" dots. Owned items move to the end.
  - **Saving for:** pin one item or house step; a small progress bar shows on the portrait and on results.
  - Prices up to 20 also show as coins to count. Keep the confirm that shows the sum.
  - **Closet:** opens from anywhere on the map, owned items only, plus one "Visit the Lodge" tile. Grouped as Me,
    Clothes, Pets, Rides, Home. Undo, 3-5 saved outfits, and "Surprise" changes only the open group.
- Files touched: `js/core/ui.js` split into `shop/` and `closet/`, `js/core/lodge.js`
- Depends on: UI design system; one catalogue file (ECO-19, economy); character fit system for try-on
- Size: 18 h, Opus
- Done when: any item can be tried in the Lodge with 0 coins; the closet shows no item the child does not own; the
  tallest shop corner is at most 3 screens (6.6 today).

### W-21 The house ladder: coin steps
- Stage: S3 (on the child's own house; neighbours see it in S5)
- Covers: D49, D53, TOWN-22, ECO-22
- What changes:
  - At the front door, a picture ladder: Cozy Cabin (start), Porch Lights (150), Big Porch and Yard (400), Star Roof (5
    skill badges), Two-Storey House (900), Snow Castle Trim (1,500 + 10 badges). Each shows the house, the price or
    badge goal, and a progress bar. The child's own decorations appear on each preview.
  - Saved as a **set of steps owned**, not one tier number, because the badge steps can be earned out of order.
  - This package ships the coin steps. Badge steps show as "coming" until W-30.
  - **The badge steps never block the coin steps:** Two-Storey needs Big Porch, not Star Roof.
  - Big Porch and Yard adds three decoration spots (5 to 8), a fence style and a path style.
  - Wall colour is free for everyone from day one, from a calm set of colours.
  - The house keeps the same ground area at every step, so lots, collisions and performance stay fixed.
  - A short building scene (snow burst, hammering, reveal) and a sticker for each step. Steps are never lost.
  - Bought at the front door, as D49 says; it is the one purchase made outside the Lodge.
  - **(D92)** The Star Roof badge step also unlocks a **small family of special roofs** to buy, not one roof.
  - **(D92)** The Snow Castle step includes a big upgrade: the yard fence becomes **snow-fort walls**.
  - **(D92, D96)** Buying and placing the special roofs and big house themes is W-41; their art is A-57.
- Files touched: new `home/ladder` module, `js/core/save.js`, catalogue
- Depends on: W-18; workstream A for house models per step (Blender); economy for final prices; MP-68 for the
  decoration budget with 8 spots
- Size: 14 h, Opus
- Done when: each coin step can be bought, survives a reload, reads clearly from the road in a screenshot, and stays
  within the draw-call budget set by workstream M.

### W-22 Pets that do something
- Stage: S3
- Covers: LOOP-20, TOWN-31
- What changes (detail: file 10, LOOP-20):
  - Pet Parlor: tap a live pet, the camera moves in, one Adopt button. Colour, collar and name (W-08) come after, as a
    small celebration.
  - Three tricks per pet, learned with a treat earned by finishing a game. Tricks replace today's one shared hop.
  - One small job each, for show: the husky points at hidden finds, the owl repeats the question, the penguin slides
    on ice, the cardinal sings your jingle.
  - The pet waits at the side in games and cheers a right answer. It never looks sad at a wrong one.
  - Pet house in the yard (with Big Porch and Yard): unused pets play there.
  - Pets are never hungry, sick or lonely.
- Files touched: `js/core/pets.js`, `js/core/lodge.js`, home module, one hook in the games shell
- Depends on: workstream A or character workstream for pet models and animations (D22); W-08
- Size: 14 h, Opus
- Done when: each of the 12 pets has 3 different tricks and one job in a contact sheet; adopting takes 2 taps before
  the celebration.

### W-23 Rides worth owning, for everyone
- Stage: S3
- Covers: LOOP-21, TOWN-08, D20, CHAR-10 (needs)
- What changes:
  - Ramps: a small hop on foot; a tap in the air on a ride does a spin or flip; a height mark shows only your own best.
  - Three short **trails** round the town against your own ghost. No rankings.
  - Ride-only snow drawing: tracks stay 60 s.
  - **Wheelchair users:** free wheelchair, always available, with its own push, turn, hop and cheer. At each ladder step
    an equal ride at the same price and speed: sit-ski, adapted snowboard, hand-controlled snowmobile, a sleigh seat
    behind the reindeer. Skating uses a skating sledge or the chair on ice.
  - Emoting no longer throws the child off the ride where a seated version of the emote exists.
- Files touched: `js/core/rides.js`, `js/core/town.js`, small checks in each game that uses a ride
- Depends on: character/art workstreams for models and animations (CHAR-25, ART-09); W-24
- Size: 14 h, Opus
- Done when: a wheelchair character completes a trail, a ramp trick, the creek jump and all nine games in a scripted
  run at the same ride speeds; screenshots show the right pose in each.

### W-24 Ramps and access everywhere
- Stage: S3
- Covers: D20, LOOP-21 (steps: home porch 0.3, lodge porch 0.44)
- What changes:
  - A ramp at every step a child must cross: home porch (every ladder step), lodge porch, gazebo, bridge ends, every
    game entrance and neighbour porches. Ramps are part of the art, not an add-on.
  - Turning room: at least 1.5 units clear at doors, shop corners, yard slots, benches and gift drop spots.
  - Meeting circles are reachable from the side of a chair; shop counters have a low section.
  - Written as rules for workstream A's models and workstream M's lots, plus an automated check that walks a
    wheelchair-sized path to every place.
- Files touched: town and lodge layout data, new test
- Depends on: workstream A (models), workstream M (lots)
- Size: 6 h, Opus
- Done when: the check reports 100% of entrances, porches, slots and secrets reachable without crossing a step.

### W-25 Townsfolk and visitors
- Stage: S3
- Covers: TOWN-05, GC-36 (shared cast), file 10 proposal A ("Alone")
- What changes:
  - Six recurring characters with one job each: guide, baker, fisher, mail carrier, music teacher, sled ranger. They
    stand at their game, wave, and say one of about ten short recorded lines each.
  - The same cast appears in the games and in word problems.
  - Two strollers on simple paths when playing alone; fewer when real children are around.
  - Alone, a visitor stops at your house now and then, admires one decoration by name and leaves a sticker.
- Files touched: new `town/folk` module, line list for the voice recording
- Depends on: cheap character version (MP-52, character workstream); voice recording (audio)
- Size: 12 h, Opus
- Done when: all six appear at their places, frame rate stays inside the town budget on the lowest tier, and no line
  repeats twice in a row.

### W-26 The sticker album
- Stage: S3
- Covers: LOOP-09, LOOP-08 (content), UI-28, ECO-18, GA-45 (fish page), GC-19
- What changes (detail: file 10, LOOP-09):
  - One book opened from the portrait. Pages: Games (3 per game), Town, Creatures (fish and pets met), My street,
    Seasons, Skills (filled by W-30).
  - Empty spaces show a soft outline. Tap: it is read aloud and the arrow points there.
  - A full page gives a trophy or a wearable that is shown in advance. No random packs, trading or rarity.
  - Today's 20 goals map onto stickers; children keep what they have. The five secret rewards stay as page rewards.
  - Long goals for the year: 50, 250 and 1,000 right answers; every game played 5 times; "snow days played" as a plain
    count that never resets.
  - Plain titles with pictures for grades 1-2; the puns stay as flavour for older children.
- Files touched: `js/core/achievements.js` rewritten as data plus a counter engine, new `ui/album`
- Depends on: W-02; UI design system; sticker pictures from workstream A
- Size: 16 h, Opus
- Done when: a save with all 20 goals opens with all matching stickers present; every empty space gives a spoken hint
  and a working arrow.

### W-27 Little finds around town
- Stage: S3
- Covers: TOWN-07
- What changes:
  - 20 hiding places instead of 3, three chosen each day, with a sparkle sound within 20 units and a sticker for the
    third. Coins stay tiny (economy).
  - Finds a first grader can name: a lost mitten to return to a townsperson, animal tracks to follow, a shape or sight
    word hunt the teacher can choose from a list.
  - All spots pass the access check (W-24).
  - **(D74)** Secrets are the same set with the same ids in every layout, in different places (from the layout data file), so no child has to move house to finish a collection.
- Files touched: `js/core/town.js` (secrets), save
- Depends on: W-26, W-25
- Size: 6 h, Sonnet
- Done when: over 30 simulated days every place is used, and three can always be reached on foot or by wheelchair.

### W-28 The mailbox
- Stage: S3
- Covers: LOOP-17, TOWN-22 (teacher notes)
- What changes:
  - Something small each play day: a sticker, a letter from a townsperson, or a note from the teacher picked from a
    fixed list. Read aloud.
  - Letters wait; at most three stay in the box. The flag goes up when there is mail.
  - No streak, no growing reward, no "you missed".
  - Same mailbox later holds stickers from neighbours (MP-85, workstream M) and gifts (D44).
- Files touched: `loop/` module, home module
- Depends on: W-26; dashboard for the teacher's note list
- Size: 6 h, Sonnet
- Done when: after a simulated 10-day break the box holds 3 letters and no message mentions the gap.

### W-29 Emotes that connect
- Stage: S3
- Covers: LOOP-22
- What changes:
  - Emotes face the nearest child or townsperson within 4 units; the camera only when alone.
  - Two new emotes that leave a mark: draw a heart in the snow, stack a mini snowman. Both fade in 2 minutes.
  - Wheelchair versions of every emote.
- Files touched: emote list, town
- Depends on: character animation system; audio for one sound per emote (AUD-09)
- Size: 5 h, Opus
- Done when: a contact sheet shows every emote standing and seated; the facing rule passes with a friend at 3 units.

### W-37 Build the town so seasons can change
- Stage: S3
- Covers: file 10 proposal F ("Beyond winter")
- What changes:
  - A rule for the new art and town code: ground colours, tree and roof variants, falling particles, footstep sounds,
    ride skins and music are data in a "season pack", not built in.
  - Only the winter pack is made now. Fall and spring packs are a later choice.
- Files touched: town data format
- Depends on: workstream A's art rebuild and shared material
- Size: 4 h, Fable (format design)
- Done when: a crude test pack swaps ground, trees and particles with no code change.

### Stage S4: learning you can see

### W-30 Skill badges, and the ladder's badge steps
- Stage: S4
- Covers: LOOP-10, D49 (Star Roof, Snow Castle Trim), D7
- What changes (detail: file 10, LOOP-10):
  - A skill reaching the dashboard's mastery rule (DASH-31) gives a named picture badge ("Fraction Friend"). No grade,
    no level, no percent.
  - **Second way to earn it, by growth:** a clear, lasting improvement on a skill the child found hard. Without this,
    the mastery rule almost shuts out struggling children (see Conflicts). The learning workstream sets the exact rule;
    each badge is earned once per skill, whichever way comes first.
  - Badges appear on the album's Skills page and as lights on the house. Neighbours see lights, never a number.
  - Star Roof opens at 5 badges, Snow Castle Trim at 10 badges plus 1,500 coins. The ladder's progress bar counts them.
  - Mastery unlocks looks only, never a game or a slope.
  - **(D92)** Badges are also earned by clear improvement (settled). The Star Roof unlock opens a family of roofs to buy; the Snow Castle unlock turns the fence into snow-fort walls (W-21, W-41).
- Files touched: album and ladder modules, server badge event
- Depends on: learner model and mastery rule (DASH-31, CUR-05); W-21, W-26
- Size: 9 h, Opus
- Done when: simulation of weak, average and strong children at 3 and 5 sessions a week shows all three reach 5
  badges inside a semester; no student screen shows a level.

### W-31 Events calendar
- Stage: S4
- Covers: LOOP-11
- What changes (list and dates: file 10, LOOP-11):
  - An event is a small data entry: dates, scenery preset, decoration set, visitor, album page. The engine plus two
    events first: Snow Festival and Heart Lights. Then Kindness Week, 100th Day, The Big Melt, Winter Lights.
  - Seasonal decorations return every year at the same price. No countdown clocks.
  - Teachers can switch off any event or start it by hand. Holiday content follows the Santa switch.
- Files touched: new `events/` data and loader
- Depends on: W-26, W-15, workstream A for sets; M-24 for shared starts
- Size: 12 h for the engine and two events, then about 4 h per event; Opus
- Done when: changing the test date shows each event starting and ending cleanly, and a switched-off event leaves no
  trace.

### W-32 The town tree grows with your answers
- Stage: S4 (alone); the street version is MP-86 in S6
- Covers: file 10 proposals A and B, D48 (single-player start)
- What changes:
  - Each question finished adds a light to the plaza tree. Weekly steps: lights, ornaments, star, a light show and a
    small keepsake ornament.
  - Counts questions finished, not questions right, so every level adds the same.
  - One counter and one drawing routine shared with workstream M's street tree (M-33).
- Files touched: town tree, save counter
- Depends on: workstream A's tree (VIS-12); D48 street version by workstream M
- Size: 5 h, Sonnet
- Done when: 20 answered questions add 20 lights that are still there after a reload.

### Stage S5: the same loop on a shared street

### W-33 The loop with neighbours
- Stage: S5
- Covers: D38 (sharing assets), D44 (hook), D49 (visible from the street), LOOP-04, LOOP-06 and LOOP-20 social parts, MP-12
- What changes:
  - Today's third row gains "Wave to a neighbour" and "Leave a sticker"; both have a solo choice, so nobody needs
    others online.
  - Brain Boost pictures show the faces of neighbours already in that game.
  - Ladder steps, badge lights, pet house and own snowmen are included in the house data neighbours receive.
  - Sharing the founder hat (D38) is built once, in M-34 (S6). W supplies the hat, its firework and a small shared
    dance. The badge never spreads, and a share does not use up a weekly gift.
  - Pets show their tricks to neighbours.
  - Porch jingles stay on the porch (D52). W asks for no change.
- Files touched: `loop/` and `home/` modules, message types owned by workstream M
- Depends on: M-03, M-07, M-09, M-13, M-14, M-19, W-17, W-21, W-30
- Size: 10 h, Opus
- Done when: in the three-Chromebook test two children see each other's ladder step and badge lights, and each finishes
  a Today card with the third device switched off.

### Stage S6: later ideas worth keeping

### W-34 Street projects
- Stage: S6
- Covers: file 10 proposal B
- What changes:
  - After the tree: build the snow castle and repair the bridge, one week each, about three projects a term.
  - Progress from questions finished; only the total is shown. Same mechanics as the tree, new scenery.
- Files touched: events data, town scenery
- Depends on: M-33 (street tree), W-31, W-32
- Size: 8 h, Opus
- Done when: a simulated street of mixed levels completes a project in about a week and no screen shows who did how much.

### W-35 New place: Weather Station
- Stage: S6
- Covers: file 10 proposal F; helps CUR-07 (graphs are a gap)
- What changes: read the thermometer and snow gauge, fill in a graph, answer questions about it. Uses the town's real
  sky and flurry. Built on the shared games shell, no rush timer, seated and standing play.
- Files touched: new game module
- Depends on: data and graph questions (learning workstream), new answer types (D6)
- Size: 22 h, Opus
- Done when: it passes the same acceptance list as the nine existing games and its questions match the skill switches.

### W-36 New place: Snow Post Office
- Stage: S6
- Covers: file 10 proposal F
- What changes: sort letters and parcels by place value, address and ABC order. One place for math and reading. Uses
  the mail carrier (W-25) and the delivery roads.
- Files touched: new game module
- Depends on: as W-35
- Size: 22 h, Opus
- Done when: as W-35.

Parked, not planned: Ice Block Builder, Frosty Library, Clock Tower, Winter Market, Star Dome, Animal Tracks trail,
house interiors, fall and spring packs. Pick after children have used the first two new places.

**Totals:** S0 8 packages, 35 h. S1 6, 66 h. S2 3, 22 h. S3 13, 147 h. S4 3, 26 h. S5 1, 10 h. S6 3, 52 h.
Added 12-23 (all after the pilot): W-38 to W-41, about 76 h; the totals here do not include them.
37 packages, about 358 agent-hours (plus about 16 h for the four later events in W-31).

### Added 12-23: town layouts, flying, travel goals and house themes
All four are after the pilot. Hours are first guesses.

### W-38 The new town: one engine, three layouts
- Stage: S3 (design and grey-box first: before M-03, A-34 and any town art)
- Pilot: no, after the pilot
- Covers: D68, D74, D77, D78 (cocoa stand), D75 (same lot number on a new map)
- What changes:
  - **(D74)** One town engine reads a layout data file: roads, lots, doors, ramps, secrets, Santa zones, water, flying edge. Ground, walk grid, Map picture, guide arrows and tests are all generated from that file.
  - **(D74)** Three layouts, one per neighborhood in rotation: Star Wreath, then Sleeping Snowman, then Lantern Street, repeating. Same buildings, houses, props, landmarks, district names, lamp colours, secrets and travel goals; only positions, roads and water differ. Unlucky lots in the second and third are evened out before use.
  - **(D68, D77)** Room for 10 thoughtfully placed houses; about 2.5 times today's area. Drawing distance is limited; on the weakest Chromebooks, houses beyond about 60 m may be a coloured block with lights.
  - **(D77)** Roofs and lawns have landing spots; three fixed present clearings per layout; presents wait 2 minutes.
  - **(D78)** The Hot Cocoa stand moves off the plaza to its own street.
  - **(D74)** The teacher's choice of layout per neighborhood (P-41, P-42) reseats each house on the same lot number.
- Files touched: new `town/layouts/` data and loader, `js/core/town.js` (or its successor modules)
- Depends on: town module split (F-17), F-10 (walk grid); M-03 builds its lots from this file
- Size: 40 h, Fable for design, Opus to build
- Done when: all three layouts load from data alone; every lot, door, secret and clearing is reachable on foot, by ride and by wheelchair; all three are grey-boxed and walked and flown on real Chromebooks before any art, and hold 30 fps.

### W-39 The reindeer flies, and pets ride along
- Stage: S3
- Pilot: no, after the pilot
- Covers: D69, D71, D77
- What changes:
  - **(D69, D77)** The reindeer takes off, flies and lands under a **30 m ceiling**, stopped by the map edge; camera and ground shadow follow.
  - **(D77)** A game door works when the child lands right at it. Children may land on each other's roofs and lawns; a landing never moves, breaks or hides a decoration, and nobody can get stuck or block a door.
  - **(D71)** On the reindeer, snowmobile and other fast rides the pet rides behind or on the shoulders; bird pets fly alongside; it gets off and follows on foot.
  - Publishes the flying state so classmates see the flight (M-22).
- Files touched: `js/core/rides.js`, `js/core/town.js`, `js/core/pets.js`
- Depends on: W-38, W-23; seat and shoulder points from A-31 and A-32
- Size: 16 h, Opus
- Done when: scripted flights in all three layouts never leave the map or end stuck; landing at every door opens its game; a wheelchair user flies with the same controls.

### W-40 Travel goals and stunts
- Stage: S3
- Pilot: no, after the pilot
- Covers: D72
- What changes:
  - **(D72)** A ramp jump with each kind of ride, corners of the map, animal tracks, and the three golden snowflakes improved (daily places, sparkle and sound when near, never collected twice).
  - Each goal shows in the rebuilt album (W-26). Prizes are decorations, wearables and emotes; coins stay tiny.
  - Same goal ids in every layout.
- Files touched: new `town/stunts` module, layout data, `js/core/achievements.js`
- Depends on: W-38, W-26, W-27
- Size: 10 h, Opus
- Done when: each goal completes once, on every ride including the wheelchair equivalents, in all three layouts.

### W-41 Special roofs and big house themes: buy and place
- Stage: S3 (after the ladder), with A-57
- Pilot: no, after the pilot
- Covers: D92, D96
- What changes:
  - **(D92)** Once Star Roof is earned, a small family of special roofs can be bought. Once Snow Castle is earned, the fence becomes snow-fort walls.
  - **(D96)** Big whole-house themes to buy: Gingerbread house, Ice palace, Log cabin lodge, Snow fort castle, Toy workshop, Northern lights observatory, Treehouse in a giant pine, Aquarium house, Cat house, Dog house; one or two more wacky ones only after the owner picks them.
  - **(D96)** A theme changes walls, roof and trim only. It never hides or replaces placed decorations, lights, yard items or the porch jingle. Every theme is animated or has a light show.
  - Owned themes are kept and can be swapped; the choice travels with the house record so neighbours see it.
  - Prices sit inside the 6-12 week pacing (G-13, G-14).
- Files touched: `home/ladder` module, catalogue, `js/core/save.js`
- Depends on: W-21, A-57, G-13; house record in M-03 and P-41
- Size: 10 h, Opus
- Done when: each theme is bought, survives a reload and shows on the street, with a fully decorated yard unchanged and visible.

## Finding coverage table

### File 10 (all 41 findings)
| ID | Where |
|---|---|
| LOOP-01 | W-03 |
| LOOP-02 | W-03 (message), W-09 (strict mode removed) |
| LOOP-03 | W-03 (door scene), W-09 |
| LOOP-04 | W-09, W-15 (teacher controls), W-33 (faces) |
| LOOP-05 | W-10, W-26, W-31 |
| LOOP-06 | W-10, W-15 |
| LOOP-07 | W-11, W-15 (teacher start) |
| LOOP-08 | W-02 (fixes), W-26 (replacement) |
| LOOP-09 | W-26 |
| LOOP-10 | W-30 |
| LOOP-11 | W-31, W-15 (switches) |
| LOOP-12 | W-05; "twice a day" timing overridden by D51 |
| LOOP-13 | W-04 |
| LOOP-14 | W-12, W-16 |
| LOOP-15 | W-10 |
| LOOP-16 | W-06 |
| LOOP-17 | W-10, W-28 |
| LOOP-18 | W-06 (wording); design rule for every package here |
| LOOP-20 | W-22 |
| LOOP-21 | W-23, W-24; the sleigh for two goes to workstream M |
| LOOP-22 | W-29 |
| TOWN-01 | W-01 |
| TOWN-02 | overridden by D52: jingles play only on the porch, as intended |
| TOWN-03 | W-06 |
| TOWN-04 | W-06 |
| TOWN-05 | W-25 |
| TOWN-06 | W-13; landmark models handed to workstream A (with VIS-18) |
| TOWN-07 | W-27 |
| TOWN-08 | W-23 |
| TOWN-09 | W-14 |
| TOWN-10 | W-14 (no serious problem; test added) |
| TOWN-11 | W-04, W-11 |
| TOWN-12 | W-07 |
| TOWN-20 | W-18 |
| TOWN-21 | W-19; decoration models and glow handed to workstream A |
| TOWN-22 | W-21; its tier table is overridden by D49 |
| TOWN-30 | W-20 |
| TOWN-31 | W-22 |
| TOWN-32 | W-08 |
| TOWN-33 | W-06, W-20 |
| TOWN-34 | W-06 |

### Items picked up from other audits
| ID | Where |
|---|---|
| ECO-01 | W-05 (mechanic); its "two paying gifts a day" overridden by D51 |
| ECO-04 | W-03 |
| ECO-11 | W-04 |
| ECO-16, ECO-17 | W-02 |
| ECO-18 | W-10, W-26 |
| ECO-22 | W-20 (Saving for), W-21 (ladder); other new items and prices stay with economy |
| UI-15, UI-16 | W-20 (flow and rules); tile styling stays with the UI workstream |
| UI-24 | W-16; the title's look stays with the UI workstream |
| UI-25, UI-27 | W-13; painted map art stays with workstream A |
| UI-28 | W-26 |
| UI-29 | W-09 |
| UI-36 | W-07 |
| UI-47 | W-18 |
| UI-48 | W-12 |
| VIS-20, VIS-36 | behaviour in W-19 and W-13; art stays with workstream A |
| VIS-33 | W-07; the name "Timber Lodge" it suggests is overridden by D24 |
| CHAR-26 | W-20 (closet flow); buying inside the closet overridden by D25 |
| GA-07 | W-02 |
| GA-45, GA-54 | W-19, W-26 (display); the catch record and medals stay with action games |
| GA-47 | W-12 (town only); in-game demos stay with the games |
| GC-19 | W-02, W-26 |
| GC-36 | W-25 (shared cast) |
| GC-45 | W-19; the saved recipes (GC-44, GC-46) stay with creative games |
| PLAT-04 | W-08 (pet names); player names stay with platform |
| MP-12 | W-09, W-33; "waiting in the lobby does not count" handed to workstream M |

### Named hand-offs
| Item | To |
|---|---|
| Door hidden behind trim (VIS-01): bought doors cannot be seen, so do it beside W-01 | workstream A |
| Twilight and road fixes (VIS-07, VIS-08), needed when W-04 ships | workstream A |
| Tall landmark per game, house model per ladder step, ramps, decoration readability | workstream A |
| Ten lots, houses from data, shared Santa and flurry, house stickers, street tree, doorbell, hat-share message | workstream M |
| House steps stored as a set, not one tier number (M-03) | workstream M |
| 8 decoration spots after Big Porch and Yard (the lot design assumes 5) | workstream M |
| Payouts: Today, weekly, flurry, finds, ladder prices, price of second copies, game unlock prices (ECO-21) | economy |
| Refresher offered after results (QUX-09, CUR-14, ECO-15); growth rule for badges | learning |
| Lines for guide, townsfolk, lodge rename, letters; one sound per emote (AUD-09) | audio |

## Conflicts and choices
1. **Santa.** ECO-01 and file 10 say two gifts a day; MP-44 and MP-84 say a flight every 5-6 minutes with ornaments
   after two. D51 replaces all of these. Workstream M must use D51 for the shared version.
2. **Limit on found coins.** ECO's rebalance caps town coins at 20 a day; D51 can give 50 in a session. Choice: only
   Santa's 5 counts as found; the 20 is for a right answer and counts as learning.
3. **Income check.** Today (30), weekly (100) and Santa (up to 50 a session) may or may not all be inside the D53/D54
   model. The economy workstream must re-run it with all three before W-10 ships. The 6-12 week target wins.
4. **Jingle range.** TOWN-02 wanted it audible from the road; D52 says porch only. No change planned. For workstream M:
   today's code starts the sound 14 units from the middle of the house, which reaches the front yard near the mailbox,
   a little wider than "on the porch". Match D52's words when houses become data.
5. **House tiers.** File 10 has five coin-only tiers, ECO-22 lists separate upgrades, D49 has the six-step ladder. D49
   wins. File 10's extras (wall colour, fence, pet house) become contents of the steps.
6. **Buy at the Lodge or at the door.** D25 says buy at the Lodge; D49 puts the ladder at the front door. Choice: the
   ladder is the single exception, because the child is looking at the house.
7. **Badges and struggling children.** File 10 says every child can earn badges equally. DASH-31's own simulation says
   otherwise: a child right 70% of the time reaches mastery on 3-7% of skills, a 90% child on 67-74%. With Star Roof
   at 5 badges, some children would never get it. Choice: badges also come from growth, and badge steps never block
   coin steps.
8. **How long 5 badges take.** Estimate only: about 13 questions a session spread over about 20 skills gives 15 answers
   per skill after roughly 22 sessions, 4-7 weeks at 5-3 sessions a week. That fits D53, but must be simulated with
   the real skill picker (W-30).
9. **Mastery rule.** ECO's version is 85% over the last 10 tries; DASH-31's is stricter and tested. DASH-31 is used.
10. **Where skills are shown.** ECO suggests an ornament wall in the Lodge; file 10 suggests lights on the house and an
    album page. Choice: house and album, one system.
11. **Weekly goal.** ECO suggests a weekly card of three tasks for 10 coins. D54's third-session bonus replaces it.
12. **Edge pins or one arrow.** File 12 keeps some street buttons; file 10 and UI-25 want one arrow. Choice: one arrow;
    streets live on the map.
13. **Ladder data.** M-03 stores the house as one tier number (0-5). That cannot describe a child who owns the
    Two-Storey House but not the Star Roof (see 7). Choice: a set of owned steps; M-03 to change its record.
14. **Founder hat share.** Planned by both W and M. Choice: M-34 builds it, W supplies the hat and effect.
15. **Ladder stage.** The brief lists the ladder in S5. It works alone, so the coin steps ship in S3, badge steps in S4,
    and S5 only makes them visible to neighbours.

## Owner actions needed
- Watch two or three first graders play the first five minutes (W-12) and say where they get stuck.
- Try camera turning and decorating on a student Chromebook, by touch and trackpad (W-14, W-18).
- In the class pilot, use the wrap-up button at the real end of a lesson and note whether 3 minutes is right.
- Read the list of 60 pet names and the letters and townsfolk lines before they are recorded.
- Enter the class room number and, if wanted, the class end time in the dashboard.

## Open questions for the owner
1. Star Roof and Snow Castle Trim need skill badges. May a child also earn a badge by **clear improvement** on a hard
   skill, not only by mastering it? (Recommended: yes, or some children can never reach those steps.)
2. When Santa is switched off, is a mail plane with the same coins and question right? (Assumed yes.)

## Bullets for Michael

**Fixes you will notice first**
- Yard decorations bought at the Lodge now really appear in the yard; children who already paid get a one-tap way to
  place them.
- If the yard is full, the game asks which decoration to swap instead of replacing one silently.
- Goals unlock only when the child has really done what they say.
- Goal progress is saved properly and cannot drop back to zero; nobody loses a goal they already have.
- Children can no longer dodge Brain Boost by opening and leaving a game, going to the title or reloading.
- The door scene no longer uses up free time.
- Evening finally comes: the sky no longer jumps back to morning after every game, so children see the lights and aurora.
- The snow flurry, which almost nobody ever saw, now happens during normal play.
- Arrow keys no longer move the child behind an open window, and Escape closes every window.
- "+10 coin" now reads "+10 coins".
- The house button takes you to your house; leaving the game is in the portrait menu and asks first.
- Shops end with one "Done" button instead of "Cancel" and "Save".
- "Go to Lodge" opens the right shop with the right item showing.
- "Need more coins" messages are friendly and no longer use the wrong-answer sound.
- Doors take fewer taps: one Play button at a game, Lodge corners open at once, no question on the way out.
- The lodge is called "Rainwater Lodge" everywhere, or "Room N Lodge" when you enter a room number.
- Pet names are picked from a list of 60, or by surprise; no more free typing.

**Santa**
- Santa gives 5 coins, plus a bonus question at the child's own level worth 20 more. A wrong answer keeps the 5. (new)
- He comes about every 10-13 minutes of play, and leaving and coming back does not bring him sooner.
- The view tips up by itself so children see the sleigh.
- You can switch Santa off; a mail plane brings the same gift instead. (new)

**The shape of a session**
- Brain Boost is a friendly invitation: a character waves shortly before, and the child finishes what they are doing.
- It offers three big picture choices plus "Surprise me", including one that practises a skill the child needs.
- "One more minute" is allowed once, and the scolding message is gone.
- The first game finished after a Brain Boost gives a sticker. (new)
- A Today card at the start, read aloud: one game to play, ten questions to answer, one thing to make or share. (new)
- Finishing any two rows of the Today card earns 30 coins and lights the porch star; all three also earn a sticker or badge the child picks. (new) (D81)
- The third play day of a week earns 150 coins, on any three different days. (new) (D81)
- Missing a day costs nothing and is never mentioned.
- The opening door scene is short after the first time each day and shows a Skip button.
- A wrap-up ends each session: soft bell, evening sky, coins saved, a short recap, and the child goes in for the night. (new)
- Near the end of the time, the game does not start anything too long to finish. (new)

**What the teacher controls**
- A wrap-up button for the class or one student, and an optional class end time. (new)
- Brain Boost settings per class and per student, including "learning first". (new)
- Swap a Today row for a class goal from a list. (new)
- Switches for Santa, each event and the first-time guide. (new)
- Room number for the lodge sign. (new)

**First visit**
- A guide character leads new players by sparkling footprints to their first game. (new)
- They play a short Hot Cocoa round, earn coins, get a free decoration and place it, all in about five minutes. (new)
- It works without reading and with the sound off, and never repeats.
- With accounts, making a character takes one page: pick a ready-made kid, change colours, go.
- Returning children see one big Play button on their own picture.

**Getting around**
- One arrow points to one goal; the small dots at the screen edge are gone.
- Far fewer buttons on screen in town.
- Locked places on the map show what they are, and "New" appears on two places at most.
- Children can turn the view by touch, trackpad or mouse, and choose the camera style in settings.
- An on-screen stick is available as an accessibility option. (new)

**Founding players**
- Children who played before accounts get the exclusive Founding Snow Friend badge. (new)
- They also get a hat that shoots a New Year's firework when clicked. (new)
- They can share the hat with a friend nearby; the badge never spreads. (new)

**Home and yard**
- Decorate while looking at the whole house, with a live preview.
- Rotate, move, put away and undo decorations. (new)
- Save two looks for the house, everyday and festival. (new)
- Every decoration is made easy to see from the road, and the mailbox no longer hides the lawn.
- Children can show their own snowmen, cookies, medals and best fish at home. (new)
- Frosty can be swapped or put away. (new)
- Wall colour is free to choose from the start. (new)
- The house ladder at the front door: Cozy Cabin, Porch Lights, Big Porch and Yard, Star Roof, Two-Storey House, Snow
  Castle Trim, each with a picture and a progress bar. (new)
- Big Porch and Yard adds three more decoration spots, plus fence and path styles. (new)
- The two badge steps never block the coin steps.
- A short building scene and a sticker celebrate each step. (new)

**Lodge and closet**
- Try on anything at the Lodge for free, and buy it there.
- Bigger pictures and much less scrolling.
- A shelf by the door shows four things the child can afford today. (new)
- Pin one thing to save for and watch the bar fill. (new)
- The closet opens anywhere on the map and shows only what the child owns.
- Undo and saved outfits in the closet; "Surprise" no longer changes the whole look. (new)

**Pets and rides**
- Tap a live pet in the Pet Parlor to adopt it; colour and name come afterwards.
- Every pet learns three tricks and has one small job. (new)
- Pets cheer right answers in games and never react sadly to wrong ones. (new)
- A pet house in the yard where the other pets play. (new)
- Pets are never hungry, sick or lonely.
- Tricks in the air on rides, and a small hop on foot. (new)
- Three trails to ride against your own best time, with no rankings. (new)
- A free wheelchair with its own movements, and an equal version of every ride at the same price and speed. (new)
- Ramps and turning room at every porch, door, bridge and game. (new)

**Things to collect and find**
- A picture sticker album replaces the goals list; tap an empty space and the arrow shows where to go. (new)
- Full pages give rewards shown in advance; no random boxes.
- Long goals that last the year, such as 1,000 right answers. (new)
- Skill badges with friendly names that light up the house; never a grade or a level. (new)
- Badges can be earned by mastering a skill or by clear improvement. (new)
- Twenty hiding places, three used each day, and finds such as lost mittens, animal tracks and word hunts. (new)
- A mailbox with letters, stickers and notes you pick from a list. (new)

**A livelier town**
- Six townspeople with jobs who also appear in games and word problems. (new)
- When playing alone, visitors admire the house and leave a sticker. (new)
- Emotes face the friend beside you, and two new ones leave a mark in the snow. (new)
- The town tree gains a light for every question finished. (new)
- Events through the year: Snow Festival, Kindness Week, Heart Lights, 100th Day, The Big Melt, Winter Lights. (new)
- Seasonal items come back every year at the same price, with no countdowns.
- The town is rebuilt so other seasons can be added later. (new)

**With neighbours, and later**
- Waving and leaving stickers can count toward the Today card, and there is always a solo choice. (new)
- Brain Boost shows which games neighbours are playing. (new)
- Neighbours see your house steps, badge lights, snowmen and pet tricks, but never your badge count. (new)
- Porch jingles still play only on the porch, as you intended.
- Street projects, such as building a snow castle together. (new)
- Two new places to learn: a Weather Station for graphs and a Snow Post Office for sorting. (new)

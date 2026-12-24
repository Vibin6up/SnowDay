# Phones, tablets and touch Chromebooks: where we stand (12-23)

Every item of the Apple and touch audit, and every screen added since, measured again. **How:** headless Chrome with touch, no hover
and the device's name, at 375x812, 390x844 and 360x640 (phone upright), 812x375 (phone sideways), 768x1024 and 1024x768 (small tablet) and
1366x768 (touch Chromebook). This proves our layout and code. It is not Safari: "device" means only a real iPad or iPhone can tell.

A message that a game shows for a few seconds is part of the check: it is put on the banner in every game and in the town, at every size.

Measure it again: `python3 tools/test_touch.py` (all screens and games), `python3 tools/test_apple.py`, `python3 tools/test_firstrun.py`
(the first-time tour on two phone sizes), `python3 tools/test_workspace.py sizes` (the board).

## The audit's items

| Item | What | Before this package | Now |
|---|---|---|---|
| A1 | No question opens on iOS 16.3 and older | fixed | fixed |
| A2 | No sound after a lock screen | fixed in code | device |
| A3 | First spoken lines silent | fixed in code | device |
| A4 | Map and Jump off the screen, upright | fixed | fixed |
| B1 | Two login pictures out of reach | fixed | fixed |
| B2 | Bakery: "Box It!" off the top, sideways | fixed | fixed |
| B3 | Beat Studio on a phone | partly: squares 29x34 upright, 32 px high on Chromebooks | fixed: 44 px, the note names stay in sight |
| B4 | Cocoa: a mug off the left side, upright | present | fixed: the turn card; and with "Play like this" the view is wider |
| B5 | No "turn your phone" message | present | fixed |
| B6 | Naming a pet zooms the page | present | fixed: names are picked from a list, nothing is typed |
| B7 | Safari deletes saves after 7 days without a visit | present | the page now asks to keep them; whether Safari agrees: device. Guest play on Apple devices is still not a safe place |
| B8 | "Show this to your teacher" too early after Google | present (`account_ui.js`, 1.5 s) | **still present**: being changed by another package |
| B9 | Teacher app on iOS 15: every server call fails | present (`teach/js/backends/http.js`) | **still present**: teacher app, not in this package |
| B10 | "Add to Home Screen" is a separate place | present | **still present**: tell families to use Safari |
| B11 | First tap and sound | partly | fixed in code (lifting the finger and the click count too); device |
| B12 | Ring/silent switch | device | device |
| B13 | Typing on the whiteboard | the new board has its own number keys | device, for the letter keyboard |
| C1 | "Saved on this Chromebook" on an iPad | present (`save.js`, `account_ui.js`) | **still present**: being changed by another package |
| C2 | "Turn (A / D)" | present | fixed: no keys named on a touch screen |
| C3 | Apple's save-image menu on a long press | present | fixed in code; device |
| C4 | Buttons under 44 px | present: 60 kinds of button | fixed: none left in the check |
| C5 | Logo fill missing before Safari 17.4 | present | fixed in code |
| C6 | Map too tall under Safari's address bar | present | fixed in code; device |
| C7 | Low Power Mode may make the picture softer | present | **still present**: harmless; engine speed rule left alone |
| C8 | Title hides a saved player, sideways | present | fixed |
| C9 | Recordings must be mp3 or wav | rule | rule: all clips are mp3 |

Still present before: 17 (with the partly fixed ones). Now: 5.

## Found while measuring

| Where | Fault | Now |
|---|---|---|
| Top bar in all nine games | boxes lay on each other, on the coins or under the sound button: upright phones, sideways phones, small tablets; snowball also at 1024 px | fixed: the bar gets smaller step by step, then takes a second row |
| Question card, upright phone | the question broke into one letter a line | fixed |
| Map, sideways phone | places covered each other and could not be tapped | fixed |
| Results card, sideways phone | "Back outside" partly off the screen | fixed |
| Closet, sideways phone | only a strip about 85 px high to choose from | fixed: about three times as high |
| Closet, turned while open | the child was out of the picture | fixed |
| Closet, upright phone | rides page: names squeezed to a few px; colours 21 px | fixed |
| Ride list, upright phone | partly off the left side | fixed |
| Cocoa | the order lay on the counter, the mugs or the buttons; after a turn it ran off the screen | fixed |
| A question already answered, then the phone turned | the answer words are cut until "Next" (`questions.js`) | **still present**, rare |

## The screens

| Screen | Upright phone | Sideways phone | Tablet both ways | Touch Chromebook |
|---|---|---|---|---|
| Title, player cards, class code, pictures | fits | fits | fits | fits |
| First-time tour | fits | fits | fits | fits |
| Town, map, goals, rides, emotes | fits | fits | fits | fits |
| Lodge, closet, pet names | fits | fits | fits | fits |
| Question card, the board | fits | fits | fits | fits |
| Results | fits | fits | fits | fits |
| Beat Studio, Cookie Bakery | fits | fits | fits | fits |
| Snowball, snowman, sled, fishing, cocoa, skating, delivery | **turn card** | fits | fits; in snowball and skating the outer things are at the very edge upright | fits |

## The "Turn your phone sideways!" card
- Only on a phone (shorter side of the screen under 600 px) held upright, only in the seven games in the last line, and not over the board.
- Never on the title, sign-in, town, closet or results, never on a tablet or a Chromebook, whatever the window's shape, and not because
  a keyboard opened. Not for a child who plays by sound only or with one switch.
- The game stands still behind it: its clock, the play time and the time to think. It goes on by itself when the phone is turned.
- After 8 seconds a small button "Play like this" lets a child go on whose phone is locked upright. The view is then wider.

## Only a real iPad or iPhone can tell
1. Turn the phone upright in a game: does the card come at once, and go at once?
2. With the phone's rotation lock on: does "Play like this" come after 8 seconds, and can the game be played?
3. Name a pet: nothing zooms, no keyboard.
4. Long press on a picture button: no Apple menu.
5. Music, voice and the first tap; sound after a lock screen; the ring/silent switch.
6. A player made as a guest: still there after more than 7 days without a visit?
7. The letter keyboard on the board: does it cover the answers?
8. The notch and the bar at the bottom: is any button under them, on both sides?

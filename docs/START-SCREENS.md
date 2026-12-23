# When the game cannot start: what a child sees, and the code a grown-up reads

`js/boot/check.js` is loaded before everything else (plain ES5, nothing from the game in it). `js/boot/notes.js` follows once the
title is up. No code holds anything about a child, and nothing is sent anywhere. Test: `python3 tools/test_boot.py`.

| Code | What happened | What the child gets | What to do |
|---|---|---|---|
| SD-3D | no 3D graphics, or a school policy blocks them | screen with Try again | close tabs, restart, allow WebGL, or use another device |
| SD-OLD | the browser is too old, or cannot read a game file | screen without a button | update the browser or the device |
| SD-LOAD | a game file did not come, twice, or nothing came for 30 s | screen with Try again | Wi-Fi, web filter |
| SD-NET | the device is offline and files are missing | screen with Try again; starts by itself when online | Wi-Fi |
| SD-START | the files came, but the game did not start, twice | screen with Try again | restart; tell us |
| SD-PAGE | not even check.js came (plain page text, after 12 s) | text with Try again | Wi-Fi, web filter |
| SD-JS | JavaScript is off | text | turn it on for this site |
| SD-SAVE | storage blocked or full | plays; line on the title card | allow site data, make room |
| SD-COOKIE | cookies blocked: signing in would fail | plays as a guest; line on the title card | allow cookies for this site |
| SD-SOUND | the browser still keeps sound off after a tap | plays; "Tap for sound" button; line on the title card | sound setting of the site. Kindergarten needs sound |
| SD-SLOW | under 12 frames a second | plays in the fastest look; line on the title card | graphics acceleration, other tabs |

The second try is one reload, 1.5 s after the failure. A page that was already reloaded is never reloaded by itself again. After
a failure nothing more is loaded or run, so half a game cannot start. While files are still coming, a picture with "Getting the
snow ready…" shows after 1.2 s.

## Why 12 frames a second
Measured 12-23 on the build PC, headless Chrome, 1366x600, middle frame time in ms (the engine's own clock counts at most 100 ms a
frame, so above that the game runs in slow motion):

| | title, auto | town, auto | title, fastest | town, fastest |
|---|---|---|---|---|
| drawn by software only | 167 | 283 | 83 to 100 | 167 to 200 |
| graphics card, processor slowed 4 times | 17 | 17 | 17 | 17 |
| graphics card, processor slowed 6 times | 17 | 17 | 17 | 17 |

The limit (83 ms, two spans of 4 s in a row) lies between the two groups. The fastest look is nearly twice as quick, but on software
drawing alone the town still runs at about half speed. Only "Automatic" is changed, for this visit; a look the teacher chose stays.

## Not covered
Opening the page while fully offline shows the browser's own page (there is no service worker). Whether Google's sign-in window is
blocked cannot be known without asking Google, so only our own cookies are checked. A real Chromebook, iPad and school policy
have not been tried.

# When the game cannot start: what a child sees, and the code a grown-up reads

`js/boot/check.js` is loaded before everything else (plain ES5, nothing from the game in it). `js/boot/notes.js` follows once the
title is up. No code holds anything about a child, and nothing is sent anywhere. Test: `python3 tools/test_boot.py`.

| Code | What happened | What the child gets | What to do |
|---|---|---|---|
| SD-3D | no 3D graphics, or a school policy blocks them | screen with Try again | close tabs, restart, allow WebGL, or use another device |
| SD-OLD | the browser is below Safari 14.1, Chrome 87 or Firefox 77 (we promise and test iOS 15.4 and up) | screen without a button | update the browser or the device |
| SD-LOAD | a file the town needs did not come or was damaged, twice, or nothing came for 30 s | screen with Try again | Wi-Fi, web filter |
| SD-LOAD on the title card | another file did not come, twice | plays; a missing game says "This game can't open right now" | web filter, upload |
| SD-NET | the device is offline and files are missing | screen with Try again; starts by itself when online | Wi-Fi |
| SD-START | the files came, but the game did not start, twice | screen with Try again | restart; tell us |
| SD-PAGE | check.js hangs, or nothing came (plain page text, after 12 s) | text with Try again | Wi-Fi, web filter |
| SD-JS | JavaScript is off | text | turn it on for this site |
| SD-SAVE | storage blocked or full | plays; line on the title card | allow site data, make room |
| SD-COOKIE | cookies blocked: signing in would fail | plays as a guest; line on the title card | allow cookies for this site |
| SD-SOUND | the browser still keeps sound off after a tap | plays; "Tap for sound" button; line on the title card | sound setting of the site. The youngest level needs sound |
| SD-SLOW | under 12 frames a second | plays in the fastest look; line on the title card. Back to the usual look after 12 s at 30 or more, twice a visit at most | graphics acceleration, other tabs |

The second try is one reload, 1.5 s after the failure. A page that was already reloaded is never reloaded by itself again. After
a stop nothing more is loaded or run, so half a game cannot start. The 30 s count only while the page is looked at. While files are still coming, a picture with "Getting the
snow ready…" shows after 1.2 s.

## Which files can stop the start
Only the ones without which there is no title or no town: `css/style.css`, `lib/three.min.js`, `js/main.js` and in `js/core/` util,
diagnostics, audio, save, engine, kid, ui, hub, games, town (`NEED` in check.js). Everything else costs only its own part. Files
that the game loads later never reach these screens: their feature shows its own message. `test_boot.py --only files` takes every
file of `index.html` away in turn and fails when the list is not exactly the files that matter, so a new file is tested by itself.

The styles stand in the body, after check.js, so that neither can leave a blank page by hanging. Styles added later to the head are
moved behind them by check.js, so they win as before.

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

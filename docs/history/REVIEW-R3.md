# Final visual critic R3 (Fable, 12-04 ~17:10). Shots: shots/review/r3/<w>_<quality>_<view>.jpg
Grades: Title A-, Creator B-, Character B-, Town C+, Sled B-, Fishing A-, Snowball B, Snowman B+, Cocoa B-, Question A-, Results B+, Cohesion C+. Overall ~70% to "AAA for a browser".
Not covered: settings (barely), low tier for most games, fishing/cocoa results, cocoa pick-the-mug, closet.
1 [major] town: fishing entrance camera near top-down (1920_high_x_fish_walk, t_card_fishing): clamp pitch <=40 deg, entrances pull back/sideways framing the venue. town.js
2 [major] town: camera rises over cocoa roof when kid north of it (t_far_fishing): orbit sideways / fade occluder, never over roofs. town.js
3 [major] town low contrast: pale snow, grey road, white fog, no sky, empty grey bottom 40% (t_start, t_far_*): bluer shadowed snow, darker packed road w/ kerb banks, fog pushed out + sky-blue, sky+mountains over roofs, camera ~15% lower. town.js + engine.js
4 [major] three lighting looks (title sunny, town foggy white, sled/cocoa grey w/ sharp pyramids, fishing/snowman blue): one shared sky/sun/fog/snow preset for all scenes; sled+cocoa ground use the snow material; one mountain style. engine.js, hub.js, sled.js, cocoa.js
5 [major] entrance signs blocked (arch post covers "Sled Hill", lamp covers "Snowman Workshop"). town.js
6 [major] map pins cut by screen top/behind HUD: clamp below HUD w/ edge arrow, hide within ~8 units. town.js/css
7 [major] random looks: grey hair + "Ready" brows = angry grandparent; grey remotes common: randomLook excludes grey + Ready/Sleepy, soften Ready. kid.js
8 [major] ponytail/buzz/short high hairline reads bald; ponytail invisible from front; afro lumpy: fringe, tail visible, afro of overlapping spheres. kid.js
9 [major] creator face options unreadable (60 px faces, 45 at 1366), nose/brow choices identical, Face tab scrolls at 1366, Boy/Girl thumbs identical/blurry, ~200 px blank at top of tabs: feature-zoomed 2x thumbnails, no scroll. ui.js, kid.js, style.css
10 [major] remotes walk through player; name tags scale with distance (clamp 14-22 px); faceless low figure at 12 units (push LOD out, eye dots); remote on cocoa barrel. town.js, kid.js
11 [major] grade 5 sentence answers wrap 4 lines in 4 narrow columns: answers >16 chars stack full-width; drop body when equal to title. curriculum.css, questions.js
12 [major] sled wrong gate: "Not quite." only; show explain + read aloud, hold 1.5 s on green gate. sled.js
13 [major] cocoa string lights = dark blobs on player's forehead: raise/brighten/additive. cocoa.js
14-25 [minor] town cocoa stand/workshop don't match game venues; snowball +1/Splat stickers white-on-white (yellow fill + navy), ammo rings white; snowman photo pose sad side-on + legs under polaroid in results; flat hard-edged paths/tracks; bare sign backs; over-saturated blue shadows (-40%); intro banner covers snowman during camera move; emote wheel shows 3 of 7 (show locked w/ price?); cocoa next customer cut by right edge, speaker icon looks disabled; sled results sled too big/post cut/grey block at mountain base; fishing tag border colors change between frames; map marker overlaps cocoa pin, tree dots clip frame.
Also queued: sled results "+0 coins" (pass earned).

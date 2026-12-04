# Visual critic R2a (Fable, 12-04 ~16:10): Snowball Fight + Snowman Workshop
Screenshots: shots/review/r2a/ (1920_, 1366_, calm_ = grade 1 calm mode at 1366). Grades mostly C range.
Snowball (js/games/snowball.js):
1 [blocker] hit splat = giant flat white blob at random spot: center on impact, cap ~25% height, navy outline, blue shading, drips, slide+fade 0.6 s, "Splat!" sticker, camera shake.
2 [major] fight framing: kid head/back cover the lane; foes ~57 px at 1366: lower/closer over-shoulder cam, kid bottom-left third ~60% size, foe heads >= 110 px at 1366.
3 [major] arc/reticle too faint: dots 2.5x, white w/ navy rim; reticle 72 px navy outline + pulse; clear ghost reticle.
4 [major] ammo chip unreadable (white on white); "Duck!" chip stays lit during quiz: snowball icons with shading/rim, pop on pack, empty-state pulse on Duck button, hide chips during quiz/results.
5 [major] ducking shows nothing: camera reveals hands + growing ball, "+1" per packed ball, thick yellow progress ring.
12 [major] build phase banner hides enemy fort; kid buried behind wall; "1 blocks" grammar.
13-16,24 [minor] jagged block edges (lump 0.32 -> 0.15, contact line); kid walks through wall after Ready; bonus round needs persistent gold BONUS marker; chips(null) before finish + icon rows; hit count consequence.
Top 3: re-frame + impact juice (hit-stop, shake, burst, +1 sticker, cheer); sticker readouts; round arc (taunts, crumbling forts, gold bonus tint, victory pose).
Snowman (js/games/snowman.js):
6 [major] results crop the snowman: frame snowman + kid in left 45% (finish camera:false option exists).
7 [major] decorations are specks on tall snowmen: decorate camera zooms to the part being edited, min decoration scale ~0.75 of 3-ball size, buttons off surface.
9 [major] too-big ball pushed into bench; kid on the stand.
10 [major] 5-ball question intro: banner hides top balls, empty lower half.
18-22 [minor] picks shown 3x, red badge reads as error, stars 10 px; tray at 1366 too tall, 14 px labels; kid decorate pose glum + bench hat behind head; rolling start ball tiny, empty bottom; track flat stripe -> groove.
Top 3: zoom-to-part decorate camera; snowman stays hero through results; physical rolling (closer cam, groove, spray, size meter ring).
Both: [major 8] stars follow answers so a finished snowman/fight shows 1 star: games pass ctx.finish({stars}) based on play.
Others: [major 11] palest foe skin renders as white face (kid.js, CH); [minor 17] "Snowman Workshop" sign text garbled (hub.js signpost, W2); [minor 23] question-card speaker badge overlaps answer text at 1366 + empty space (curriculum.css, CH).

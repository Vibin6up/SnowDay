# Findings index (generated from the audit files; one line per finding)


## 01-architecture-performance.md

- PERF-01 | P1 | ? | Shader programs: too many variants, compiled synchronously, rebuilt on every game start
- PERF-02 | P1 | ? | Town draw calls: 57 to 212 per frame, driven by material count and small draws
- PERF-03 | P1 | ? | "Fastest (older Chromebooks)" does not reduce draw calls or triangles
- PERF-04 | P1 | ? | The auto-quality governor is slow, blind to the CPU, forgetful, and recompiles shaders when it acts
- PERF-05 | P1 | ? | `buildGrid` costs 675 ms (at 1x) on first town entry
- PERF-06 | P1 | ? | First town entry: about 1.65 s of JS at 1x plus 18 program compiles, with no progress indicator
- PERF-07 | P2 | ? | Portraits and closet thumbnails: synchronous GPU readback + PNG encode on the main thread
- PERF-08 | P1 | ? | Remote avatars: 10 classmates add 51 draw calls and double the frame's JS
- PERF-09 | P2 | ? | Bone textures leak: `E.dispose` never disposes skeletons
- PERF-10 | P1 | ? | Loading: 59 requests, 3.6 MB, 39 blocking scripts, uncompressed models, no minify, no offline
- PERF-11 | P2 | ? | Geometry memory: 20.5 MB of float attributes in town, kept twice
- PERF-12 | P2 | ? | Texture memory: big canvas textures with mipmaps, kept as canvases too
- PERF-13 | P2 | ? | Triangle counts are high for backdrops that never get close
- PERF-14 | P2 | ? | MSAA is forced on for every tier
- PERF-15 | P3 | ? | DOM effects composited over the 3D canvas every frame
- PERF-16 | P2 | ? | Dynamic time step is clamped, so slow devices play in slow motion and timers stretch
- PERF-17 | P2 | S | Scene changes have no loading state and no time budget
- PERF-18 | P2 | ? | Neural voice build must never be the Chromebook default
- PERF-19 | P1 | ? | Frame loop stops drawing if any updater throws
- ARCH-01 | P1 | M | No build step: 39 ordered globals, nothing minified, split, hashed or checked
- ARCH-02 | P2 | ? | File size and coupling
- ARCH-03 | P2 | ? | Game lifecycle contract is thin
- ARCH-04 | P1 | ? | Save format: whole-blob writes, ad hoc migration, silent loss paths
- ARCH-05 | P1 | ? | Errors are swallowed; there is no reporting
- ARCH-06 | P1 | ? | Client-side secrets and test switches
- ARCH-07 | P1 | M | No automated tests, no CI
- ARCH-08 | P2 | ? | The same helpers are re-implemented in most games
- ARCH-09 | P3 | S | Dead and vestigial code
- ARCH-10 | P1 | ? | Multiplayer readiness of the client
- ARCH-11 | P3 | S | Pause, visibility and resume behaviour is implicit
- ARCH-12 | P2 | ? | Asset pipeline is two unconnected Python scripts
- ARCH-13 | P1 | ? | three.js r128 is 5.5 years old; the upgrade has one hard part
- ARCH-14 | P2 | ? | Context loss: recovers, but silently and untested for the heavy paths
- ARCH-15 | P2 | ? | Browser compatibility notes

(34 items)

## 02-character-wearables.md

- CHAR-01 | P1 | ? | Headband hats cut through puffs, buns, afro, high-top, spiky hair (owner item A1)
- CHAR-02 | P2 | S | Headbands float above thin hair
- CHAR-03 | P1 | ? | Top hat, crowns and halo sink into tall hair
- CHAR-04 | P2 | ? | Under a cap every short style looks bald; the afro becomes a ragged skirt
- CHAR-05 | P1 | ? | Holes in the hair: scalp shows through Undercut (back) and Crew cut (nape)
- CHAR-06 | P2 | ? | Beanie cuff covers the eyebrows
- CHAR-07 | P1 | ? | The Hair page previews hair under a hat
- CHAR-08 | P2 | ? | Long hair is sized to the head, not the body: at grade 1 it reaches the hips and buries the backpack
- CHAR-09 | P2 | ? | Backpacks are badge-sized
- CHAR-10 | P2 | ? | Rides and game props are one size for all grades
- CHAR-11 | P1 | ? | Snowmobile Delivery: hands are not on the handlebars
- CHAR-12 | P2 | ? | A 1st grader is hidden behind the bakery counter
- CHAR-13 | P2 | ? | Sitting with a long jacket: thighs pass through the hem; hips sink into seats
- CHAR-14 | P1 | ? | Feet slide: the walk cycle does not match the speed
- CHAR-15 | P1 | ? | All animation is one function with no states or blending
- CHAR-16 | P2 | ? | Faces: mouth-only expressions, no look-at, brows never move
- CHAR-17 | P2 | ? | Secondary motion covers four parts only
- CHAR-18 | P3 | S | Skates idle leans backwards
- CHAR-19 | P3 | M | Several emotes read the same at game distance
- CHAR-20 | P2 | ? | Low-poly, unreadable volume hair and fluff
- CHAR-21 | P2 | S | "Quiff" and "Undercut" look like top knots
- CHAR-22 | P2 | S-M | Half of the suits are white and lose all form
- CHAR-23 | P3 | S | A suit silently removes the hat and hair; goggle strap over the hood
- CHAR-24 | P3 | S | Fur collars poke through long hair
- CHAR-25 | P1 | ? | Inclusivity gaps
- CHAR-26 | P2 | ? | Creator and closet UX on 1366x768 touch
- CHAR-27 | P1 | ? | Cost of a kid, and what ten more cost (requirement C3)
- CHAR-28 | P2 | M | Changing one item rebuilds the head: 22-26 ms hitch
- CHAR-29 | P2 | ? | Stale arm / leg bones when several kids are rendered in one frame
- CHAR-30 | P2 | S | "Appearance grade" has no home of its own
- CHAR-31 | P3 | S | Out-of-date header comment in kid.js
- CHAR-32 | P3 | S | Pets: flying pets hover at a fixed height
- CHAR-33 | P2 | ? | Proportions by grade
- CHAR-34 | P3 | ? | Face readability at play distance
- CHAR-35 | P2 | ? | Shading
- CHAR-36 | P3 | S | Ushanka, Santa hat and bear hat proportions
- CHAR-37 | P2 | ? | One-item slots force combo items
- CHAR-38 | P3 | S | Fishing stool and held props ignore grade
- CHAR-P1 | ? | ? | A fit system so new items cannot break (answers A1 for good)
- CHAR-P2 | ? | ? | Animation system
- CHAR-P3 | ? | ? | Remote avatars for 10 kids + teacher (C3)
- CHAR-P4 | ? | ? | Procedural character or an authored one?

(42 items)

## 03-visual-ui-ux.md

- VIS-01 | P0 | S | The town front door is hidden behind cream trim
- VIS-02 | P1 | ? | Midday snow is blown out to pure white
- VIS-03 | P1 | M | The town camera hides the best art: sky, sun and aurora
- VIS-04 | P1 | M | Pine trees block the player; lamp posts turn ghost-white
- VIS-05 | P1 | M | Props float: weak or missing contact shadows
- VIS-06 | P1 | L | The ground is large, flat and empty
- VIS-07 | P1 | S | Roads glow at night
- VIS-08 | P2 | S | Twilight ground is muddy brown-purple
- VIS-09 | P2 | S | Afternoon is flat
- VIS-10 | P2 | S | The plaza paving is the noisiest thing on screen
- VIS-11 | P2 | M | Road texture looks smeared and repeated
- VIS-12 | P2 | S | The village tree is nearly all white
- VIS-13 | P2 | M | Two different pine styles, and faceted snow clumps on bare trees
- VIS-14 | P3 | S | Bushes look like green rocks
- VIS-15 | P2 | M | Mountains are smooth grey cones
- VIS-16 | P3 | S | Clouds look like cotton worms
- VIS-17 | P2 | M | The creek and ponds are barely visible
- VIS-18 | P1 | L | Game entrances are small and look alike
- VIS-19 | P2 | M | Neighbour houses are near-copies
- VIS-20 | P2 | M | The player's yard is sparse
- VIS-21 | P3 | S | Ramps look like loose orange boards
- VIS-22 | P2 | S | Snowflakes look like grey bubbles
- VIS-23 | P1 | M | Lighting and exposure differ between scenes
- VIS-24 | P1 | M | Skating rink: white ice, no material
- VIS-25 | P1 | S | Fishing: the fish are nearly invisible
- VIS-26 | P2 | L | Sled Hill and Snowmobile Rally: empty slope, far signs
- VIS-27 | P2 | M | Snowball Fight: good light, weak stage
- VIS-28 | P2 | M | Snowman Workshop: large empty foreground
- VIS-29 | P1 | M | Bakery: strong idea, covered by the UI
- VIS-30 | P1 | M | Beat Studio looks unfinished
- VIS-31 | P3 | S | Cocoa Stand is the best game scene
- VIS-32 | P3 | S | Lodge interior: keep, and polish
- VIS-33 | P2 | S | The lodge has two names
- VIS-34 | P2 | M | Materials look the same
- VIS-35 | P3 | S | Exterior roofs are plain slabs
- VIS-36 | P3 | S | Status rings on the ground are thin and pale
- UI-01 | P0 | ? | The Next button and explanation are cut off on a normal Chromebook window
- UI-02 | P1 | S | Portrait tablets lose Map and Jump
- UI-03 | P2 | M | Very small windows break
- UI-04 | P2 | M | Large screens get tiny controls
- UI-05 | P0 | L | The whiteboard gives an 82 px strip
- UI-10 | P1 | L | No real design system
- UI-11 | P1 | M | Text too small for young readers
- UI-12 | P1 | M | Touch targets below 48 px
- UI-13 | P1 | ? | Contrast failures
- UI-14 | P1 | L | Emoji used as icons nearly everywhere
- UI-15 | P1 | L | Shops are dense and text-led
- UI-16 | P2 | S | Closet shows items it cannot sell
- UI-17 | P2 | S | Section labels collide with cards in the creator
- UI-18 | P2 | M | The creator shows two competing navigations
- UI-19 | P2 | S | Creator content is cut without a scroll cue
- UI-20 | P3 | M | Thumbnails do not match the child's outfit
- UI-21 | P3 | S | The turn bar covers the feet, and shows key names
- UI-22 | P3 | S | Boy and Girl cards are almost identical
- UI-23 | P2 | S | No loading screen
- UI-24 | P2 | M | The title's strongest button is "New player"
- UI-25 | P1 | M | Too many controls in town
- UI-26 | P2 | S | Direction pins and modals blur the live 3D canvas
- UI-27 | P2 | M | The map is pale and crowded
- UI-28 | P2 | M | Goals panel is a wall of small text
- UI-29 | P2 | S | Brain Boost is a sudden full stop
- UI-30 | P2 | M | Question card: small numbers in pictures, plain fractions
- UI-31 | P2 | M | Coins do not look like real coins
- UI-32 | P2 | S | Right-answer feedback is quiet
- UI-33 | P3 | S | Wrong-answer feedback is good, but the grey cross repeats
- UI-34 | P2 | M | Results screen is generic
- UI-35 | P2 | M | Rewards elsewhere have no moment
- UI-36 | P3 | S | Extra "Do you want to…?" steps
- UI-37 | P1 | S | Players see their question level
- UI-38 | P2 | M | Refresher lesson is text-heavy and clipped
- UI-39 | P2 | S | Teacher settings is a 3,850 px scroll
- UI-40 | P3 | M | Stacked dialogs
- UI-41 | P3 | S | Dialog buttons and the PIN pad
- UI-42 | P3 | S | Sound popover
- UI-43 | P2 | M | HUD chips need reading and are placed far from the action
- UI-44 | P2 | S | Banner placement hides content
- UI-45 | P2 | M | Motion is thin and inconsistent
- UI-46 | P3 | S | Sled start screen
- UI-47 | P2 | M | Yard decorating uses a list instead of the yard
- UI-48 | P1 | ? | First 60 seconds, as a six-year-old sees it

(80 items)

## 04-games-action.md

- GA-01 | P1 | S | Skating pays forever without answering
- GA-02 | P1 | S | Quitting snowball loses coins the game says you keep
- GA-03 | P1 | S | Snowball blocks the Space key while a question is open
- GA-04 | P1 | S | Fishing cannot be played with a keyboard
- GA-05 | P1 | M | No switch-scan or voice path inside any of the five worlds
- GA-06 | P1 | S | In-game coin messages show the wrong amount in grades 3-5
- GA-07 | P2 | S | One hit or one right answer unlocks the snowball achievement
- GA-08 | P2 | S | Not steering counts as an answer in delivery
- GA-09 | P2 | S | A gap between sled gates is recorded as a wrong answer
- GA-10 | P2 | S | The delivery turbo gauge does nothing
- GA-11 | P3 | S | Delivery always says every cabin was delivered
- GA-12 | P2 | S | Delivery passes no score, so it can never have a personal best
- GA-13 | P2 | S | Possible stall in long automated runs
- GA-14 | P1 | S | Sled flakes and jumps out-earn the questions
- GA-15 | P1 | S | Better sled gear multiplies free coins
- GA-16 | P1 | S | Snowball pays and awards stars for throwing, not learning
- GA-17 | P1 | S | Holding Space plays snowball as well as an expert
- GA-18 | P1 | S | Being hit in snowball costs nothing, so the fort has no purpose
- GA-19 | P2 | S | Bonus round length does not match requirement C4
- GA-20 | P2 | S | Wrong delivery stops pay 1 coin
- GA-21 | P3 | S | Fishing rewards luck
- GA-22 | P1 | S | Fast guessing is free everywhere
- GA-23 | P1 | M | Retry rule is not built into the worlds
- GA-24 | P1 | S | Half of every sled run is an empty slope
- GA-25 | P2 | M | Give the sled a skill to master
- GA-26 | P1 | S | Steering on a trackpad needs click-hold-drag
- GA-27 | P3 | S | A second finger resets sled steering
- GA-28 | P2 | S | The slope picker starts by itself
- GA-29 | P2 | M | One slope with three speeds
- GA-30 | P2 | S | The answer moment has little impact
- GA-31 | P3 | S | White snowballs on white snow are hard to follow
- GA-32 | P2 | S | Ducking looks unclear and mostly serves ammo
- GA-33 | P2 | M | Build phase has one right answer
- GA-34 | P2 | S | The question break is a toll booth
- GA-35 | P2 | M | Rivals never vary
- GA-36 | P2 | S | The child is tiny and the camera is far away
- GA-37 | P2 | M | Skating has no skating skill
- GA-38 | P2 | M | Six identical rounds
- GA-39 | P2 | M | The trail is empty between stops
- GA-41 | P1 | S | Wrong answers in fishing do not explain
- GA-42 | P2 | S | The boot joke delays the answer
- GA-43 | P3 | S | Missed bites repeat without limit for grades 3-5
- GA-44 | P2 | M | Fishing is waiting, not play
- GA-45 | P2 | M | Nothing is kept from a catch
- GA-40 | P1 | S | Personal bests are saved but never shown
- GA-46 | P1 | M | Play 10 is the same as play 1
- GA-47 | P1 | M | Goals rely on reading
- GA-48 | P1 | M | The same few questions come up again and again
- GA-49 | P2 | M | Difficulty follows the grade, not the child
- GA-50 | P2 | S | No "play again" on the results card
- GA-51 | P3 | M | The ending does not match the result
- GA-52 | P2 | M | Game audio is thin at key moments
- GA-53 | P2 | M | Animation gaps
- GA-54 | P2 | M | Rides and results do not reach the town
- GA-55 | P3 | S | Session length fits a class block
- GA-60 | P1 | ? | Match flow
- GA-61 | P1 | ? | Arena and teams
- GA-62 | P1 | ? | What each computer does
- GA-63 | P1 | ? | Leaving, losing connection and slow answers
- GA-64 | P1 | M | Finding a match from town
- GA-65 | P1 | M | Kindness and safety rules
- GA-66 | P1 | S | Fair across grades
- GA-67 | P1 | S | Multiplayer coins

(63 items)

## 05-games-creative.md

- GC-01 | P0 | ? | Snowman soft-lock when the first ball is small
- GC-02 | P1 | S | Cocoa reads the choices aloud when it must not
- GC-03 | P1 | S | Studio downgrades the kid's saved jingle
- GC-04 | P1 | S | Raw coin numbers disagree with the wallet in grades 3-5
- GC-05 | P1 | S | Studio pays 4 coins for no learning, in 20 seconds
- GC-06 | P2 | S | Snowman pays 4 coins for zero right answers
- GC-07 | P1 | S | Grades 3-5 can never get a perfect snowman
- GC-08 | P2 | S | Leaving Snowman loses the coins the dialog says you keep
- GC-09 | P3 | S | "Rainbow" sprinkles use only 3 of 6 colours
- GC-10 | P1 | S | The cookie does not match its order
- GC-11 | P2 | S | The showcase banner covers the title of the showcase
- GC-12 | P3 | S | Small layout faults in Bakery
- GC-13 | P2 | S | The count bubble hides the cocoa
- GC-14 | P1 | S | Studio ignores the Untimed accommodation
- GC-15 | P1 | S | Cocoa pays about three times what its sister games pay
- GC-16 | P3 | S | Tips are random
- GC-17 | P1 | M | No keyboard or switch path in Cocoa and Snowman's roll
- GC-18 | P2 | S | Teacher settings do not reach these games
- GC-19 | P3 | S | "You built it" achievements fire for anything
- GC-20 | P3 | M | Header comments are out of date
- GC-21 | P3 | S | Bakery's score rewards spam-tapping
- GC-22 | P2 | S | Undo is missing where kids need it
- GC-23 | P3 | S | Emoji that show the wrong thing
- GC-24 | P2 | S | Wrong answers cost more time than they teach
- GC-25 | P2 | S | Fixed overhead of about 9.5 s per customer
- GC-26 | P2 | S | Snowman's best control is never taught
- GC-27 | P3 | S | A tall snowman loses its face
- GC-28 | P1 | M | Nothing carries over from one play to the next
- GC-29 | P1 | ? | Cocoa: make the order an order
- GC-30 | P1 | ? | Bakery: bake to the recipe
- GC-31 | P1 | S | A wrong answer in Bakery removes the fun
- GC-32 | P1 | M | Snowman: too few parts, too few picks
- GC-33 | P2 | M | Studio: permanent instruments, real music ideas
- GC-34 | P1 | S | Studio: the timer punishes weaker students
- GC-35 | P1 | M | The goal is not clear in 5 seconds without reading
- GC-36 | P2 | M | Customers have names but no character
- GC-37 | P2 | M | Stand and kitchen upgrades
- GC-38 | P2 | M | Endings are flat
- GC-39 | P2 | ? | Animation list
- GC-40 | P2 | M | Audio list
- GC-41 | P2 | S | Fairness between grade 1 and grade 5
- GC-42 | P3 | S | Session length fits, but there is no clean stop
- GC-43 | P2 | M | Blind-mode versions create nothing
- GC-44 | P1 | ? | Save snowmen, cookies and jingles as recipes
- GC-45 | P1 | M | Show them in the yard, porch and lodge
- GC-46 | P1 | ? | Moderation: safe by design
- GC-47 | P3 | S | Kind reactions without chat
- GC-48 | P3 | ? | Co-op later

(48 items)

## 06-economy-balance.md

- ECO-01 | P1 | S | Santa gives too many coins (A3)
- ECO-02 | P1 | S | Sled snowflakes out-earn the questions (A4)
- ECO-03 | P1 | M | Income does not depend on learning
- ECO-04 | P1 | S | Entering and leaving a game resets the 3-minute timer
- ECO-05 | P1 | S | Skating pays without limit if you never answer
- ECO-06 | P1 | S | Beat Studio pays 4 coins for nothing
- ECO-07 | P1 | S | Snowball pays and awards stars for throwing, not answers
- ECO-08 | P1 | ? | Payout per minute varies 6x between games
- ECO-09 | P2 | S | Wrong delivery stops pay 1 coin
- ECO-10 | P1 | S | Guessing is free
- ECO-11 | P2 | S | The Snow Squall never happens at default settings
- ECO-12 | P1 | S | In-game messages show the wrong amount in grades 3-5
- ECO-13 | P2 | S | Money changes size when the grade changes
- ECO-14 | P3 | S | Cocoa and fishing tips are random
- ECO-15 | P1 | S | Doing a refresher lesson pays nothing
- ECO-16 | P2 | S | Several goals can be earned without the skill they name
- ECO-17 | P1 | S | Goal progress will vanish when syncing starts
- ECO-18 | P2 | M | All 20 goals are short
- ECO-19 | P2 | M | Duplicate price lists disagree
- ECO-20 | P2 | S | Teacher coin totals mix learning and luck
- ECO-21 | P3 | S | Two outlier prices
- ECO-22 | P2 | M-L | Nothing to spend on after the shop is empty
- ECO-23 | P1 | L | The wallet can be edited by any child
- ECO-24 | P3 | S | The cheat is on in the source

(24 items)

## 07-whiteboard-question-ux.md

- WB-01 | P0 | ? | The board is too small to write in on the question card, and at real Chromebook height it covers the question
- WB-02 | P0 | ? | The set-up is guessed from text and is wrong on multi-step problems
- WB-03 | P1 | S | Compare questions are drawn as subtraction; fraction compare as "1 − 1"
- WB-04 | P1 | S | Guided demos and scaffolding counters inherit the wrong parse
- WB-05 | P1 | ? | In the in-world games the board hides the answers; in Cocoa it hides the question
- WB-06 | P1 | ? | Cocoa: three defects around the question bubble
- WB-07 | P1 | ? | No workspace for grade 1 or for ELA
- WB-08 | P0 | ? | Drawing is the only input, and it is weak on a trackpad, with touch and with a stylus
- WB-09 | P2 | S | Whiteboard controls are below touch size
- WB-10 | P2 | ? | Missing basics: redo, undoable clear, highlighter, shapes, line widths
- WB-11 | P1 | ? | The guided multiplication/division demo is unreadable on the card and gives the answer away
- WB-12 | P2 | L | Helper charts are hidden from most children and limited to two
- WB-13 | P2 | ? | Text-only questions get a 2-line header with no picture
- WB-14 | P2 | S | Work is lost on reload and not rescaled when the board changes size
- WB-15 | P2 | S | Timing is counted three different ways across games
- WB-16 | P3 | ? | Dead and duplicated board code
- WB-17 | P2 | ? | Escape closes the board but there is no keyboard way to work in it
- QUX-01 | P1 | ? | One wrong tap ends the question everywhere; there is no second try
- QUX-02 | P1 | M | No hints; help arrives only after 5 misses
- QUX-03 | P1 | ? | The explanation does not respond to the answer the child chose
- QUX-04 | P0 | M | An answer saves almost nothing a teacher needs
- QUX-05 | P1 | S | Guess-spam and accidental taps are accepted
- QUX-06 | P2 | ? | Answer position: even overall, fixed for compare questions
- QUX-07 | P2 | S | Keyboard: focus stays on the page body, 10 tab stops before the first answer, no number keys
- QUX-08 | P2 | M | In-world wrong-answer feedback differs by game
- QUX-09 | P1 | ? | The refresher lesson triggers rarely, cannot be skipped, and its practice is not counted
- QUX-10 | P2 | S | At 1366x650 the question card itself has to scroll for picture questions
- QUX-11 | P2 | S | The speaker button sits inside each answer button
- QUX-12 | P3 | S | Sizes for grade 1 are good; a few small spots remain
- QUX-13 | P2 | M | In-world questions drop the picture and show fraction answers as plain text
- QUX-14 | P3 | S-M | Read-aloud works; add word tracking and a visible speed control
- QUX-15 | P3 | S | Celebration is one note
- QUX-16 | P2 | ? | Time pressure
- QUX-17 | P1 | S | `Q.record` cannot carry what happened
- QUX-18 | P2 | ? | The lesson (and the HUD) show the child their level
- QUX-19 | P2 | ? | Skill choice has no memory beyond "tricky"

(36 items)

## 08-curriculum-question-bank.md

- CUR-01 | P0 | S-M | Teacher skill switches leak in the in-world games
- CUR-02 | P1 | S | Twelve wrong or missing standard codes
- CUR-03 | P1 | S | 2026 math standards start in 2027-28
- CUR-04 | P1 | M | Questions carry no structure
- CUR-05 | P1 | L | No levels and almost no adaptation
- CUR-06 | P1 | L | No word problems beyond one-step sharing
- CUR-07 | P1 | L | No data and graph questions, few passages
- CUR-08 | P1 | M | Answers are not logged in enough detail
- CUR-09 | P1 | S | The child can see the level
- CUR-10 | P1 | S | Items with two defensible answers
- CUR-11 | P2 | S | Grammar and accuracy errors in text
- CUR-12 | P2 | M | Answers that give themselves away
- CUR-13 | P1 | L | ELA banks are small and locked in code
- CUR-14 | P1 | S | Refresher arrives far too late
- CUR-15 | P1 | L | Only multiple choice
- CUR-16 | P2 | S | Decimal rounding drops the zero
- CUR-17 | P2 | S | Fraction answer form is inconsistent
- CUR-18 | P2 | M | Grade range gaps inside existing skills
- CUR-19 | P2 | M | Pictures do the work, and never fade
- CUR-20 | P1 | M | Skill switches are per device and per skill only
- CUR-21 | P3 | S | `Q.next({grade})` mixes two grades
- CUR-22 | P2 | S | Response time includes the read-aloud
- CUR-23 | P2 | M | The checker cannot run here and cannot spot a wrong key
- CUR-24 | P2 | S-M | Comma questions are unusable by ear
- CUR-25 | P3 | S | Tone and mood are mixed

(25 items)

## 09-audio-voice.md

- AUD-01 | P1 | S | Some sounds contain a loud click
- AUD-02 | P1 | S | Muting music and effects also stops questions being read
- AUD-03 | P1 | S | The neural voice misreads numbers with commas
- AUD-04 | P0 | S | The neural voice freezes the game
- AUD-05 | P1 | M | Speech has no priorities; the newest line always wins
- AUD-06 | P1 | S | Sled and Delivery only wait for the browser voice
- AUD-07 | P1 | S | Sled and Delivery speak raw answer text
- AUD-08 | P2 | S-M | The Speed setting does not affect recorded clips
- AUD-09 | P2 | S | Emote sounds are doubled or generic
- AUD-10 | P2 | S | Jingle notes can vanish
- AUD-11 | P1 | S | Muting Effects silences the Beat Studio
- AUD-12 | P2 | S | Browser recovery gaps
- AUD-13 | P2 | S | Clip memory and caching
- AUD-14 | P1 | ? | The mix is far out of balance
- AUD-15 | P1 | M | Much of the sound sits where small speakers cannot play it
- AUD-16 | P1 | L | It reads as pleasant beeps, not a place
- AUD-17 | P1 | M | Repetition fatigue
- AUD-18 | P1 | L | Three of nine games have no music of their own; none adapts
- AUD-19 | P1 | M | The town is silent on a calm day
- AUD-20 | P2 | S | The reverb is the most expensive part
- AUD-21 | P1 | S | No leak found
- AUD-22 | P1 | M | Classroom controls
- AUD-23 | P2 | S-M | Sound settings kids can find
- AUD-24 | P1 | M | Captions cover few sounds
- AUD-25 | P2 | S | Sensory Calm is only quieter effects
- AUD-26 | P1 | S | Voice answers may send a child's speech to Google
- AUD-27 | P1 | S | Licences need cleaning up
- AUD-28 | P1 | L | Build the pre-rendered voice system
- AUD-30 | P1 | S | Jingles loop every two to four seconds, forever
- AUD-31 | P1 | M-L | Make every jingle sound arranged
- AUD-32 | P1 | ? | Jingle rules for a 10-house neighborhood
- AUD-33 | P1 | S | Validate jingles on the server
- AUD-34 | P2 | M | Studio usability
- AUD-29 | P1 | L | Hybrid sound engine (recommended)

(34 items)

## 10-world-loop-progression.md

- LOOP-01 | P1 | S | The Brain Boost timer resets if you open and leave any game
- LOOP-02 | P2 | S | The "you left early" message never shows
- LOOP-03 | P1 | S | Brain Boost interrupts in the middle of play
- LOOP-04 | P1 | M | Make Brain Boost an invitation
- LOOP-05 | P1 | M | Nothing carries over to tomorrow
- LOOP-06 | P1 | M | A Today card at the start of every session
- LOOP-07 | P1 | M | A clean ending
- LOOP-08 | P1 | M | Goals do not guide play toward learning
- LOOP-09 | P1 | L | Sticker album instead of a goals list
- LOOP-10 | P1 | M | Skill badges tied to mastery
- LOOP-11 | P2 | M | Events calendar
- LOOP-12 | P1 | S | Santa: precise mechanic for the economy agent
- LOOP-13 | P2 | S | The snow flurry never happens at default settings
- LOOP-14 | P1 | M | First five minutes
- LOOP-15 | P3 | S | The door scene plays at every sign-in
- LOOP-16 | P2 | S | The house button leaves the game
- LOOP-17 | P2 | S | Gentle daily bonus
- LOOP-18 | P1 | S | Things to leave out of a school product
- TOWN-01 | P0 | S | Yard decorations bought in the Lodge are never placed
- TOWN-02 | P1 | S | The jingle cannot be heard from the road or the gate
- TOWN-03 | P2 | S | Keys still move the kid behind the yard chooser
- TOWN-04 | P3 | S | "+10 coin"
- TOWN-05 | P1 | M | Town is empty of people
- TOWN-06 | P1 | M | Entrances and wayfinding for non-readers
- TOWN-07 | P2 | S | Snowflake secrets are invisible work
- TOWN-08 | P2 | S | Ramps and creek jump
- TOWN-09 | P2 | M | Controls
- TOWN-10 | P3 | S | Collisions: no serious problem found
- TOWN-11 | P2 | S | The day restarts at morning after every game, so night never comes
- TOWN-12 | P2 | S | Two extra taps at every door
- TOWN-20 | P1 | L | Decorate in place, with the house on screen
- TOWN-21 | P1 | M | What neighbours can see
- TOWN-22 | P1 | L | House tiers
- TOWN-30 | P1 | M | Does the lodge earn its place?
- TOWN-31 | P2 | S | Pet Parlor hides its own pets
- TOWN-32 | P1 | S | Free typing of pet names
- TOWN-33 | P2 | S | "Cancel" and "Save" after buying
- TOWN-34 | P3 | S | "Go to Lodge" stops at the door
- LOOP-20 | P2 | M | Pets follow and hop, and that is all
- LOOP-21 | P2 | M | Rides
- LOOP-22 | P3 | S | Emotes

(41 items)

## 11-platform-accounts-backend.md

- PLAT-01 | P1 | S | Teacher PIN is a constant in a public repository
- PLAT-02 | P1 | L | Coins, items and prices are trusted from the browser
- PLAT-03 | P1 | S | The alert webhook sends a student's name to any URL
- PLAT-04 | P1 | M | Free-text names will be seen by other children
- PLAT-05 | P1 | M | Settings are per device, not per student or class
- PLAT-06 | P2 | S | Backup import can overwrite anything
- PLAT-07 | P2 | S | The local player carries `email` and `googleSub` fields
- PLAT-08 | P2 | S | The site sends no security headers
- PLAT-10 | P0 | S | What Hostinger shared hosting can and cannot do
- PLAT-11 | P0 | M | Recommended stack
- PLAT-12 | P1 | M | The boundary to the realtime server (for file 12)
- PLAT-13 | P2 | S | Cost picture
- PLAT-14 | P1 | S | Put the game on its own subdomain
- PLAT-15 | P0 | S | What Michael must check in the hosting panel (hPanel)
- PLAT-16 | P0 | S | Load budget: the API must fit inside 40 PHP workers and one CPU core
- PLAT-20 | P0 | S | Google Cloud set-up (one time, by Michael)
- PLAT-21 | P0 | M | The sign-in handshake, end to end
- PLAT-22 | P1 | S | Button, One Tap, popups and cookies
- PLAT-23 | P0 | S | School reality: Google Workspace for Education and users under 18
- PLAT-24 | P0 | M | Sessions, cookies, CSRF, sign-out, shared Chromebooks
- PLAT-25 | P1 | L | The fallback for schools where Google sign-in is blocked (decided: build it, D3)
- PLAT-30 | P0 | M | Roles and what each can do
- PLAT-31 | P0 | M | Flow A: first sign-in (every branch)
- PLAT-32 | P0 | M | Flow B: a student's first run, and the grade rule
- PLAT-33 | P0 | M | Flow C: joining, leaving, and the hard cases
- PLAT-34 | P0 | M | Flow D: unlocking class codes (teacher code or owner approval)
- PLAT-35 | P1 | M | Flow E: the owner's master dashboard (server side)
- PLAT-40 | P0 | S | Code format
- PLAT-41 | P0 | M | Class lifecycle and teacher actions
- PLAT-50 | P0 | S | Shape decision: hybrid
- PLAT-51 | P0 | M | Name policy (decided, D4): what other children can see
- PLAT-52 | P0 | M | Tables: identity, sessions, roles, codes
- PLAT-53 | P0 | M | Tables: classes, staff, enrollments
- PLAT-54 | P0 | M | Tables: player save (profile, items, achievements, per-game stats, skill state)
- PLAT-55 | P0 | M | Tables: settings and teacher overrides
- PLAT-56 | P0 | L | Tables: coins (server-authoritative ledger) and gifts
- PLAT-57 | P1 | M | Tables: neighborhoods, houses, multiplayer matches (for file 12)
- PLAT-58 | P0 | L | Tables: answer log, daily roll-ups, sessions, alerts, audit, housekeeping
- PLAT-59 | P1 | S | Row counts, storage, and what to archive
- PLAT-60 | P0 | S | Conventions
- PLAT-61 | P0 | M | Endpoints: bootstrap, auth, session
- PLAT-62 | P0 | L | Endpoints: player save, config, shop, class, house
- PLAT-63 | P0 | L | Endpoints: teacher (classes, students, settings, gifts, reports)
- PLAT-64 | P1 | M | Endpoints: owner
- PLAT-65 | P0 | L | The sync protocol (offline-tolerant, idempotent)
- PLAT-66 | P0 | M | What is trusted from the browser, and what is checked
- PLAT-67 | P1 | M | Moving an existing device save into a new account
- PLAT-68 | P0 | L | Client changes this design needs (for the gameplay and UI teams)
- PLAT-70 | P0 | L | Threat model and controls
- PLAT-71 | P1 | S | Rate limits (first values, tune after a pilot)
- PLAT-72 | P0 | S | Secrets on shared hosting, with a public repository
- PLAT-73 | P0 | M | Backups and restore
- PLAT-74 | P1 | M | Headers, logging and dependencies
- PLAT-80 | P0 | M | The laws and policies in play
- PLAT-81 | P0 | S | Data minimization: exactly what is stored
- PLAT-82 | P0 | M | Rights: access, correction, export, deletion
- PLAT-83 | P0 | M | Retention schedule and the jobs that enforce it
- PLAT-84 | P1 | M | Privacy features in the product
- PLAT-85 | P0 | M | Documents and pages Michael needs
- PLAT-90 | P0 | M | Environments
- PLAT-91 | P0 | M | Deployment from GitHub to Hostinger
- PLAT-92 | P0 | S | Database migrations
- PLAT-93 | P0 | S | Feature flags: the no-login game keeps working throughout
- PLAT-94 | P1 | M | Monitoring and error reporting inside hosting limits
- PLAT-95 | P0 | ? | Staged rollout (each milestone ships and is useful alone; no fixed date, decision D9)

(65 items)

## 12-multiplayer-neighborhoods.md

- MP-01 | P0 | M | Remote kids cost a whole frame of script
- MP-02 | P1 | S | Adding and removing remote kids leaks textures
- MP-03 | P1 | M | Name tags collide and float away from their owners
- MP-04 | P1 | M | Rank-based LOD shows box figures next to full kids
- MP-05 | P1 | M | `updateRemote` cannot express what the network will send
- MP-06 | P0 | L | The town has one home, written in world coordinates
- MP-07 | P1 | L | Decorations are built for one house
- MP-08 | P1 | M | One jingle player, tied to the player's own house
- MP-09 | P2 | M | Shared moments are random per device
- MP-10 | P1 | M | The network client must live outside `Town`
- MP-11 | P1 | M | Building a near kid stalls the frame
- MP-12 | P2 | S | The Brain Boost timer and social time pull against each other
- MP-13 | P2 | S | Negative reactions are in the relay path
- MP-20 | P0 | M | Decision: Node WebSocket relay on a small VPS, `wss` on port 443
- MP-21 | P1 | M | Automatic fallback: HTTPS long-poll on the same VPS, then ghost street
- MP-22 | P1 | S | Sizing: the estimate checked
- MP-23 | P0 | S | The VPS
- MP-24 | P1 | S | Things that make it work on a school network
- MP-30 | P0 | M | Rooms
- MP-31 | P0 | M | Authenticating a socket
- MP-32 | P0 | M | Message protocol
- MP-33 | P0 | M | Tick, relay and interest management
- MP-34 | P0 | M | Client: snapshot interpolation and dead reckoning
- MP-35 | P1 | M | Reconnect and resume
- MP-36 | P2 | S | Idle and away
- MP-37 | P1 | M | Presence for the teacher dashboard: "who is online, where"
- MP-38 | P1 | M | Validation and rate limits
- MP-39 | P0 | S | No chat of any kind
- MP-40 | P1 | S | Logging without personal data
- MP-41 | P0 | M | Deployment
- MP-42 | P1 | M | Load-test plan
- MP-43 | P1 | M | Teacher controls through the relay
- MP-44 | P2 | M | Shared event clock
- MP-50 | P0 | M | `SD.Net`: one module that owns the connection
- MP-51 | P0 | L | Remote avatars: create, update, remove
- MP-52 | P0 | M | Avatar budget, default cap, and whether 15 or 30 is realistic
- MP-53 | P1 | M | Name tags
- MP-54 | P2 | S | Footprints and trails
- MP-55 | P1 | S | Collisions between kids: none
- MP-56 | P1 | M | What a child sees when a neighbor goes into a game, the lodge or the closet
- MP-57 | P3 | L | Spectating
- MP-58 | P1 | M | The teacher in the world
- MP-59 | P2 | M | Remote rides and pets
- MP-60 | P0 | L | Ten uniform lots on Maple Crescent
- MP-61 | P2 | L | Scaling the map to 15, 20 and 30 lots
- MP-62 | P1 | S | Empty lots
- MP-63 | P0 | M | Claiming a lot
- MP-64 | P1 | M | Moving house
- MP-65 | P1 | S | When a new neighborhood opens
- MP-66 | P1 | M | Visiting: the Sleigh Stop and the street picker
- MP-67 | P0 | M | Neighbors' houses load from the database, online or not
- MP-68 | P0 | L | Decoration LOD and the light-string budget
- MP-69 | P1 | M | Porch jingles for a whole street
- MP-70 | P2 | M | Things to do at a neighbor's house
- MP-80 | P1 | S | Emotes
- MP-81 | P2 | M | Waving, high fives and the action wheel
- MP-82 | P3 | M | Snowball tossing in town: only in a marked play zone
- MP-83 | P2 | M | Follow the leader
- MP-84 | P1 | M | Shared Santa (and squall): together, never a race
- MP-85 | P2 | M | Stickers for a house: positive only, private
- MP-86 | P2 | M | A shared tree that grows as the street answers questions
- MP-87 | P2 | M | Class events the teacher can start
- MP-88 | P1 | S | Leaderboards: none that rank children
- MP-89 | P0 | M | Anti-bullying safeguards
- MP-100 | P1 | M | Lobby at the arena
- MP-101 | P1 | L | Flow and timing
- MP-102 | P1 | M | Sides and the arena for 2, 3 and 4 players
- MP-103 | P1 | L | What is simulated where
- MP-104 | P1 | M | Match messages
- MP-105 | P1 | L | The question break
- MP-106 | P1 | S | The bonus round length
- MP-107 | P1 | M | Slow, missing and leaving players
- MP-108 | P1 | M | Fairness between grades and bodies
- MP-109 | P1 | S | Rewards
- MP-110 | P2 | M | One session framework for future co-op games
- MP-120 | P0 | M | The game is always fully playable alone
- MP-121 | P1 | S | Quiet reconnecting
- MP-122 | P1 | S | Switches
- MP-M7 | P1 | M | The three-Chromebook test script (D18)
- MP-P1 | ? | ? | Own relay or Cloudflare Durable Objects
- MP-P2 | ? | ? | One big class map or streets of ten (the owner's question)
- MP-P3 | ? | ? | Relay-only or an authoritative game server
- MP-P4 | ? | ? | Friendly sides or everyone against the snow buddies
- MP-P5 | ? | ? | A shared lodge

(84 items)

## 13-dashboards-reporting.md

- DASH-01 | P1 | S | One student passing a refresher marks every student's alert for that skill as passed
- DASH-02 | P2 | S | The alert CSV does not neutralise spreadsheet formulas
- DASH-03 | P1 | ? | Useful data is collected and never shown
- DASH-04 | P0 | M | One `grade` value drives everything, so splitting it can leak the level
- DASH-05 | P0 | S | The webhook sends a child's name and difficulties to any address
- DASH-06 | P0 | M | Three shells, one app
- DASH-07 | P0 | S | Approval and teacher-code flow on screen
- DASH-10 | P0 | M | Class code, joining and login cards
- DASH-11 | P0 | M | Roster
- DASH-12 | P0 | M | "Set all" bar, overrides and bulk edit
- DASH-13 | P1 | M | Gifts of coins, with guard rails
- DASH-14 | P1 | M | Live class controls
- DASH-15 | P1 | M | Neighborhoods
- DASH-16 | P1 | M | Test-play and "try as this student"
- DASH-20 | P0 | L | The picker
- DASH-21 | P0 | S | Making it a five-minute job
- DASH-22 | P1 | M | Prerequisites and level suggestions
- DASH-30 | P0 | S | One dictionary of numbers
- DASH-31 | P0 | M | Mastery, precisely
- DASH-32 | P0 | S | Showing small samples honestly
- DASH-33 | P0 | M | Global filter bar
- DASH-34 | P0 | M | Who needs me today
- DASH-35 | P0 | L | Mastery map (class heat map)
- DASH-36 | P0 | L | Student profile
- DASH-37 | P1 | M | Skill detail
- DASH-38 | P1 | M | Standards and grade-level report
- DASH-39 | P0 | M | Daily and weekly activity
- DASH-40 | P1 | M | Growth
- DASH-41 | P1 | M | Parent-friendly one page
- DASH-42 | P1 | M | Small-group maker
- DASH-43 | P2 | M | Play and learning
- DASH-44 | P2 | S | Compare my classes
- DASH-45 | P1 | M | Owner usage
- DASH-46 | P0 | M | Look, print, export, empty states
- DASH-47 | P1 | M | Tablet and phone
- DASH-50 | P0 | M | What this design relies on, and what must be added
- DASH-51 | P0 | M | What the game must start recording
- DASH-52 | P1 | S | Volumes and cost
- DASH-60 | P0 | M | Accounts and approvals
- DASH-61 | P0 | S | Teacher codes
- DASH-62 | P1 | M | Classes, usage and support view
- DASH-63 | P1 | M | Content flags (D8)
- DASH-64 | P1 | M | System: health, defaults, announcements
- DASH-65 | P0 | M | Data requests and audit log
- DASH-70 | P1 | S | In-dashboard notifications replace the webhook
- DASH-71 | P3 | M | Weekly email digest: optional, later, and without names
- DASH-80 | P0 | M | Stack
- DASH-81 | P0 | M | Charts: hand-written SVG and HTML tables
- DASH-82 | P0 | S | Shared design tokens, calmer use
- DASH-83 | P0 | M | Accessibility
- DASH-84 | P0 | S | Safety of the page itself
- DASH-90 | P0 | ? | Milestones
- DASH-91 | P1 | M | Tests
- DASH-92 | P1 | S | Retiring the in-game screen

(54 items)

## 14-accessibility-compat-qa.md

- A11Y-01 | P0 | L | Switch users are locked out before the first screen ends
- A11Y-02 | P1 | M | Dialogs do not take focus, trap it, or close with Escape
- A11Y-03 | P1 | S | Results card: no focus, Enter and Escape do nothing
- A11Y-04 | P1 | S | Closed question card and hidden content stay in the tab order
- A11Y-05 | P1 | S | Question card does not receive focus and number keys do nothing by default
- A11Y-06 | P2 | S | Town keyboard gaps: direction pins dead, Space steals button presses
- A11Y-07 | P1 | M | Visual questions have no text alternative; blind mode asks unsolvable ones
- A11Y-15 | P2 | M | What is and is not announced
- A11Y-17 | P2 | L | Blind mode is one quiz in nine costumes, and cannot be started by the child
- A11Y-08 | P1 | M | Large Print does not enlarge long answers, in-world signs or the whiteboard
- A11Y-13 | P3 | S | Dyslexia mode is mostly spacing and tint
- A11Y-14 | P2 | M | High contrast barely changes anything
- A11Y-09 | P1 | M | Untimed does not cover every timer
- A11Y-10 | P2 | S | Brain Boost interrupts Untimed and switch users
- A11Y-12 | P2 | S | Sensory Calm and reduced motion miss engine effects
- A11Y-18 | P2 | S | Sound-only information has few captions
- A11Y-19 | P2 | M | Reading load for non-readers
- A11Y-21 | P1 | M | Target size and text size
- A11Y-22 | P2 | M | No way to set accessibility without the teacher; OS text size is ignored
- A11Y-16 | P1 | L | No shared action layer for keyboard, switch, touch, gamepad
- COMPAT-09 | P2 | S | Touch, palm and multi-touch
- COMPAT-01 | P0 | S | No WebGL = blank blue screen
- COMPAT-02 | P1 | S | Context loss is a silent blank; the game keeps running
- COMPAT-03 | P2 | ? | Chrome, Safari and Firefox floors
- COMPAT-04 | P2 | M | Safari / iPad
- COMPAT-05 | P1 | M | Firefox
- COMPAT-06 | P1 | M | Offline, flaky Wi-Fi, filters
- COMPAT-07 | P1 | M | Zoom 125-150% and small windows
- COMPAT-08 | P1 | S | Managed Chromebook restrictions
- COMPAT-10 | P0 | M | Guard the save before anything else (quick fix ahead of the new save layer)
- QA-01 | ? | ? | Device and browser matrix (P1, S)
- QA-02 | ? | ? | Home script for 3 Chromebooks (P0 for the Jan 4 pilot, S)
- QA-03 | ? | ? | Automated tests on `tools/shot.py` (P1, M)
- QA-04 | ? | ? | Automated accessibility checks (P2, M)
- QA-05 | ? | ? | Release checklist (P1, S)
- QA-07 | ? | ? | On-device performance and error readout (P0 before Jan 4, S)

(36 items)

## 15-art-asset-pipeline.md

- ART-01 | P1 | S | Models are probably sent uncompressed
- ART-02 | P1 | S-M | The walking map takes 2.4 s of town loading (4x slowdown)
- ART-03 | ? | M | Production toolkit
- ART-04 | ? | L | Runtime kit loader and avatar assembler
- ART-05 | ? | L | Body, face, proportions
- ART-06 | ? | L | Hair: 24 styles x 4 variants
- ART-07 | ? | L | Wearables: 15 hats, 15 jackets, 14 packs, scarves, 11 face items, 12 suits
- ART-08 | ? | M | Inclusivity set, free always (D20)
- ART-09 | ? | L | Wheelchair, clips and adapted rides
- ART-10 | ? | L | Rides and 12 pets
- ART-11 | ? | L | Props and buildings
- ART-12 | ? | M | Shared material for the chosen look
- ART-13 | ? | M | Regression sheets

(13 items)

Total: 679

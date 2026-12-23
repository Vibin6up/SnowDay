# Snow Day: what Michael asked for (2026-12-22)

This is the owner's brief, restated in order. Every audit and the development plan must answer to it.
The goal: the game should look and play like a professional educational game studio made it, with an expert in each
field. "100x better in every way." It must run well on Chromebooks and weak school hardware while looking as good as
it can. **If that means rebuilding the engine or the generated art/math to look better and run better, propose it.**

## A. Things Michael already noticed (verify each, find the cause, propose the fix)
1. **Wearables vs. hair.** Check every wearable and every character customization combination. Example: headphones
   mess up the hair poofs; they should sit in front of or behind the hair, whichever looks best.
2. **Grade sizes.** Check wearables and animations on each grade 1-5 character size.
3. **Santa drops too many coins.**
4. **Snowflakes in the sledding game give too many bonus coins.**
5. **Balance.** Evaluate targets vs. rewards over time, across all games and the rest of play.
6. **Whiteboard does not open well enough in many places to be used.**
7. **Whiteboard math is often wrong on two-step problems** (the work shown does not match the problem).
8. **Whiteboard is hard to write on with a touchpad.** Ideas: a text box tool to type; open it full screen as a popup
   with the question clearly at the top, plenty of room to work, and **the answer choices on it too**, so the student
   can pick the answer while their work is still visible.
9. That whiteboard change is one example. **Find every other gameplay change that would make the game more functional.**

## B. Areas to audit for improvement (all of them)
Visual design, visual quality, code optimization, browser play optimization, audio, gameplay, animation, the loop of
play, architecture, and anything else.

## C. Platform features to design into the plan
### C1. Accounts and sign-in
- A MySQL database on the website host (6uplabs.com, Hostinger).
- Students and teachers sign in with their Google (Gmail / school Google) accounts. First visit shows a
  "Sign in with Google" button; a normal handshake follows.
- Characters and progress save to the account, so they play from any device.
- **Role on first sign-in:** if the email's domain contains the word "student" (example shape:
  `123456@student.<district>.org`), default to a student account. Otherwise ask "Are you a teacher or a parent?"
  If yes: a teacher/parent account that can see the dashboard and test-play the game, with a message "enter teacher
  code or await approval to unlock class code generation."
- **Owner (master) account:** one specific email (kept in server config, never in client code or public docs) lands
  on a master dashboard where the owner can set any other email to student or teacher, approve teacher/parent
  accounts, and hand out teacher codes.
- A teacher/parent unlocks class-code generation by entering a teacher code (emailed by the owner) or by owner
  approval. Then they can generate **up to 10 class codes** (several class groups; homeschool parents too).
- **Students only ever sign into the game.** They lose the ability to set their own grade after the first sign-in.
  Entering a class code adopts that class's grade level and default settings.

### C2. Teacher dashboard (move teacher controls out of the game's load screen)
- Teachers land on a dashboard by default, and can also hop into the world as a player (no house) to test, monitor
  and demonstrate, in any of their class's neighborhoods.
- Per class: see the code, the students who joined, **full student-by-student controls and overrides**, class
  defaults, and "set all" buttons at the top.
- Reports by student and by class: grade-level reports, student-by-skill progress over time, questions right by
  skill each day vs. totals. More data is better if it is easy to reach and read. **Visual, clear, fast, easy to
  filter. This should drive the dashboard design.**
- Teacher can set, per student: the **appearance grade** (what shows in the neighborhood: the grade chip at the top
  and the character's size) separately from the **question grade per subject**. Example: a 5th grader appears as
  grade 5 while ELA questions are grade 2 and math questions are grade 4, each with standards-level control.
  **The student never sees what level their questions are.**
- Teacher can see each student's coins and gift bonus coins to the whole class or to one student.

### C3. Multiplayer neighborhoods
- Students in a class live in the same game map at the same time, each in a different house.
- Up to 30 kids need a clever way to see each other and interact. Michael's idea: class **neighborhoods**. Each is
  a map instance with **10 house lots**. A student picks a neighborhood to save their house in. They can move to an
  open lot in another neighborhood later (about once per hour) by going to their front door, which offers the move.
  When a neighborhood's 10 lots are full, a new neighborhood opens for that class.
- So up to 10 kids play in a neighborhood at once, plus the teacher dropping in as a player with no house.
- **Why:** kids see each other's decorations and hear each other's porch jingles, which motivates them to play more
  learning games to buy more decorations.
- Earlier decision (STATE.md, 12-04): no chat; kid-friendly buyable emotes. Town code was built "multiplayer-ready"
  (addRemote/updateRemote, LOD) with no networking.

### C4. Multiplayer snowball fight
- Up to 4 kids. Round 1 is 1 minute, then questions, then a bonus round whose length equals the **average share of
  correct answers across the playing students** times a 2-minute maximum (average 50% correct = 1 minute bonus).
- No winning or losing. Each side earns coins and has fun.

## D. Process Michael set
- Phase 1 = find everything, record it in this RnD folder as markdown, then synthesize one comprehensive
  development plan. Phase 2 = build it, after Michael reviews a bullet list of every proposed change.
- Before any Phase 2 work the project must be saved on GitHub (github.com/Vibin6up/SnowDay, public repo).
- The live copy is at https://6uplabs.com/snowday/ (verified 12-22: byte-identical to `dist/snowday`, the
  `make_web.py --browser-voice` build of git HEAD 99478a9; it leaves out the 96 MB neural voice).

## E. Added by Michael during the audit (12-22)
- **Graphics engine verdict:** inspect the engine in use; if something is better for this game, name it as the
  alternative; if not, recommend keeping what we have. One clear recommendation.
- **Voice quality vs. download size:** the live site ships without the 61 MB neural voice model (dropped to save
  download cost), so kids hear recorded clips plus the browser's own voice. Michael wants the "100x" result, so the
  plan must decide how to deliver the best read-aloud voice affordably (smaller/quantized model, pre-rendered audio
  for the fixed text, lazy download after first play, cache once per device, CDN, server-side rendering of clips).

## F. Added by Michael (12-22, after the audits): standalone offline version
- At the very end of the process, when the game is done: a standalone, locally downloadable version that
  homeschool parents and remote schools can use offline. No Google sign-in. It creates its own local database.
  The parent creates a password that hides the dashboard; the child plays offline at home; the parent still has
  full control. (Decision D61.)

## G. Added by Michael (12-22, during the build)
- **Town layout:** improve it "quite a bit": room for 10 houses, set up more thoughtfully; the map can be more spread out since the map lets you fast travel; limited-distance rendering is fine if the map is tough to load on Chromebooks; upgraded vehicles will make it feel smaller anyway. (D68)
- **Reindeer mount flies**, which needs a roof that limits characters in the sky. (D69)
- **Santa in multiplayer drops 3 presents, and each student can only get 1 per fly-by.** (D70)
- **Pets and the flying reindeer:** "your pet should hop on behind you or on your shoulders or fly with you if its a bird - so it can keep up when you fly". (D71)
- **Secrets and achievements:** improve the hidden 3 golden snowflakes and add other secrets hidden in the map that kids can find for more achievements and collections; expand the random things to do when travelling (for example a ramp jump with each vehicle type as an achievement); overhaul the achievement window and clean up its layout; more bonuses to unlock: some decorations, some wearables, some emotes. (D72)
- **Santa's presents (final):** each kid can get a present each drop; 3 presents fall across the map so one is always semi-nearby; once a kid gets 1, the rest disappear for that kid; friendly, not fighting over them. (D70)
- **Pets ride along** on the snowmobile too, and attachment points go into the Blender models. (D71)

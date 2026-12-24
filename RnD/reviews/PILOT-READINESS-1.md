# Pilot readiness 1: the product on `main` as the pilot's people will meet it

Audited: `main` at `406106c`, 2026-12-23, on a private dev copy with the seed data, pretend Google sign-in, picture cards on,
`student_signup pilot`, `accounts_mode optional`, `parent_approval on`. Sizes: 1366x768 with a mouse, 1024x768 with touch, 390x844 with touch.
Nothing in the product was changed. Scripts: `RnD/harness/phase2/pilot-readiness/run1/scripts/`; pictures: `.../run1/shots/` (not committed).

## Verdict

**Not ready to start on main today, and close.** What a child touches is in good shape: a grade 1 child with a picture card got from the
address to the first game in about two minutes on a laptop, a touch tablet and a phone, every screen on that way spoke, the K questions are
pictures with a voice, coins, the shop, the board, the refresher, the locked card, a whole class signing in at once, blocked graphics and
blocked storage all behaved. What is not ready is the grown-ups' side of the bargain: **most of what a teacher sets does nothing in the
game** (measured), **reports stay empty and no paper tells the owner how to switch them on**, and **the pilot fence can refuse every picture
card in a district whose student addresses are not under the staff domain**. Three findings would stop or embarrass the pilot, ten hurt but
can be lived with if the teachers are told, eleven are polish. The account-saves branch is assumed to merge (it carries the K level, skills
off and the voice setting into the game); the first two findings remain after it does.

Not reported, as agreed: account saves and the coin ledger, phone and touch fixes, yard decorations, the sled and skating fixes, solution
steps, the runbook's latest round. Where a finding leans on one of them, it says so.

## A. Would stop or embarrass the pilot

### A1. About thirty class and student settings do nothing in the game
- **Who:** every teacher, from the first setting they change; the owner, who is told by go/no-go lines 8 and 10 to use two of them.
- **Steps:** as the teacher of a class with picture cards: Settings > "Open every game" on, "Questions in a break" 3, "Second try" off,
  "Brain Boost" off, "Calm games" on, "Read aloud" off (I sent the same change the page sends; the server answered "changed: 26 children").
  Sign in as a child of that class and open the Map (`scripts/17_settings_reach.py`).
- **What happens:** the child's browser receives all six values (`/me/config`), and the game uses none: still 5 questions, Brain Boost
  180 s, four games locked, read aloud on. On `main` the game applies only the Grade Level (look), the subjects, the supports and the
  "First-time tour" switch. Also measured: a child set to K in math and reading got grade 1 questions (`e1_rhyme`, `m1_add20`...).
- **What should happen:** every control a teacher can press changes the game, or is not shown.
- **Cause:** `js/core/account.js:123-149` (`A.fit`) reads four things; nothing else in `js/` reads `Account.config`
  (`js/core/town.js:1627` reads the tour switch). The account-saves branch (`js/core/sync.js`, `C.fit`) adds question levels, skills
  switched off and the question voice, and nothing more. `RnD/00-CARRY-FORWARD.md:247` knows it ("P-13 ... all other class settings are
  not"); I found no package with a date before January 4.
- **Not connected, on main or on that branch:** questions in a break, second try, Brain Boost, open every game, calm games, build the
  cocoa, read aloud, read choices, reading speed, the seven math tools, the playing-with-others switches, coin words, time of day, keep
  workspace work, earning speed. The teacher tour teaches several of them.
- **Fix size:** a package to connect them (P-13 remainder); or **hours** to hide every control that is not connected and say "more settings
  come during the pilot". Do one of the two before a teacher sees the page.

### A2. Reports stay at "No answers yet", and nothing tells the owner how to switch them on
- **Who:** every teacher on the afternoon of day one; the owner at go/no-go line 11.
- **Steps:** a child of my class answered 16 questions on main. Teacher > class > Reports.
- **What happens:** "No answers yet. The first numbers show here as soon as students have answered questions in the game." The roster says
  "Last played: Today" beside it. With the seeded eight weeks the reports are rich and good, so the page itself is fine.
- **Cause, two layers:** (1) main's game sends no answers (comes with account saves: known). (2) The switch `answers_upload` is **off by
  default** (`server/src/Core/Flags.php:22`), the runbook's switch step does not name it, no pilot sheet names it, and no branch's runbook
  or sheets contain the word (I searched all local branches). The owner's page shows it as "Answers go to the server: Off. Not changed on
  this page. Ask the person who looks after your server." (`teach/js/owner-site.js:45`): that person is the owner.
- **What should happen:** the runbook's switch step and go/no-go line 11 give the one command
  (`php ~/snowday-app/bin/flags.php answers_upload on`), and the practice days prove a test child's answers arrive.
- **Fix size:** minutes for the words; the proof needs the account-saves merge. If reports will not be on for January 4, say so to
  teachers on paper (sheet 1 line 11 already has the sentence), and A1's "hide what is not connected" should then hide the Reports tab's
  promise too.

### A3. The pilot fence can refuse every picture card in the district
- **Who:** every pilot teacher on day zero, at "Add students"; grade 1 first, because those children have no Google account.
- **Steps:** new teacher from `school.example`, approved by the owner; class > Code and class > Picture cards > Add students > paste 25
  names > Add (`scripts/12_teacher_cards.py`).
- **What happens:** "Snow Day is not set up for your school yet, so no students can be added. Ask the owner of Snow Day to add your
  school." (403 `school_not_open`). It worked only after the owner added a *student* ending that is the teacher's own Google domain or sits
  under it (`student.school.example`).
- **Cause:** `server/src/Auth/RosterTeacher.php:259-270` lets a non-owner teacher add card children only when a student rule satisfies
  `JoinCalls::sameSchool(rule, teacher's domain)` (`server/src/Classes/JoinCalls.php:205-208`: equal, or ending in `.` + the teacher's
  domain). A district whose students are at `students-school.example` while staff are at `school.example` (the shape D87 itself uses as
  its example), or a teacher who signs in with a personal Gmail (no school domain at all), can never pass. I read this in the code and
  measured the refusal and the passing case; I did not run the sibling-domain case.
- **What should happen:** the owner can say "this teacher is in the pilot school" whatever the addresses look like; the refusal tells the
  teacher exactly what to send the owner.
- **Fix size:** hours (an owner switch per teacher, or accept an approved teacher of a staff ending); minutes for a runbook line
  ("add the student ending before any teacher adds children; if the two endings differ, do X"). **The owner must learn the district's two
  endings this week.**

## B. Hurts, but survivable if people are told

### B1. When the server does not answer at the start, the title silently becomes a guest-only game
- **Who:** every child on a device they have not used before (that is everybody on January 4), when the host hiccups at 8:05.
- **Steps:** block `/api/v1/*`, open the address (`scripts/50_unhappy.py api`).
- **What happens:** the title shows "Who's going out to play? No players yet. New player" and nothing else: no "I have a class code", no
  Google button, no word that signing in is not available. A child with a card has nowhere to type it; "New player" asks them to type a
  name and pick a grade (an adult for each non-reader). When the server came back nothing changed in 40 s; only a reload brought the
  sign-in buttons back, and the guest player stays a separate player on that computer.
- **What should happen:** one spoken line and picture ("Signing in is resting. Play now, sign in later." / "Try again"), a retry by itself,
  and a word for the teacher. D109 makes guest play the fallback; the fallback needs to say that it is one.
- **Cause:** `js/core/account.js:231` and `:253` set the state to "off" exactly as when accounts are switched off; `A.retry` (`:259`)
  only retries on a browser that was signed in before.
- **Fix size:** hours.

### B2. A teacher has no help page and no contact
- **Who:** a teacher when anything does not work. **Steps:** teacher page > account menu.
- **What happens:** "Open the game, Tour, Privacy, Sign out." No help, no "what to do when", no way to reach the owner. The start screens
  give codes (SD-3D, SD-SAVE...) whose list is `docs/START-SCREENS.md`, which no teacher can open. The only help is the paper sheet 3.
- **Fix size:** hours (one help page made from sheet 3 and the code list, and the owner's contact as a release value).

### B3. Making the first class never mentions picture cards
- **Who:** the grade 1 teacher on day zero. **Steps:** first sign-in > "Make a class" (3 steps) > "Mitten Room is ready".
- **What happens:** the wizard and the empty class page only say "Students go to (address), sign in, and type this code". Cards are under
  "Code and class" > "How students sign in". A teacher of non-readers will hand out the code and wait for children to "sign in".
- **Fix size:** hours (a fourth step, "How will your students sign in?", or a card on the empty class page). Until then: one line on
  sheet 3.

### B4. "Tap your name" is a wall of 25 written names
- **Who:** every grade 1 child, each day. **Steps:** code pad > Go.
- **What happens:** 25 buttons of text ("Acorn Ad.", "Acorn Am."...); the voice says only "Tap your name. Back." A wrong tap is caught on
  the next screen ("Hi, Acorn Ad." with "Not me"), so nobody gets into another child's game by accident, and it costs time.
- **Fix size:** hours (say the name on the first tap and go on at the second; or print the child's place in the list on the card). Until
  then: plan one adult per six children for the first sign-in.

### B5. Parents are steered into running a home class, against D115
- **Who:** the few pilot parents; the owner. **Steps:** `scripts/40_parent.py`, `41_parent_ok.py`, `42_family_code.py`.
- **What happens:** the page is headed "Snow Day for teachers"; the waiting page says "Enter teacher code or await approval to unlock
  class code generation"; once approved, a tour opens on "Sample class at home" ("your children at home are a small class too") with a
  "New class" button, and the parent can make a class with a code. The fences hold: the parent cannot open a school class or its reports
  (404), a school child who types the parent's code is told "This code is for a family class. Stay in your school class", and the picture
  code pad does not know the code. Nothing lets a parent see another child, or their own.
- Also: for a waiting person with a private Gmail address the owner's card offers **"Approve as teacher"** first and "Approve as parent"
  second: one slip makes a stranger a teacher.
- **What should happen (D115):** look and try: the tour of the game, "Try the game", and a sentence that their child's progress is with
  the teacher.
- **Fix size:** hours (parent wording and no "New class" for pilot parents; order of the two approve buttons).

### B6. The owner cannot see whether Snow Day is well, and six switches send him to "the person who looks after your server"
- **Who:** the owner at 8 am, on his phone. **Steps:** owner's page, every part, laptop and phone (`scripts/30_owner.py`).
- **What works:** Needs you (approve, deny, "it's a student"), teacher codes, People with status "Approved" (go/no-go line 5 can be
  filled), school endings with a good warning before a staff ending, pause, restore, sign out everywhere, remove an empty account. The
  phone layout is clean.
- **What is missing:** nothing on the page says whether the site, last night's jobs or the backup are well (go/no-go line 3 has him read
  `{"nightly":"ok"}` from a raw address); no list of errors; **no "unlikely events" list on main or in any branch's owner pages**;
  Accounts, Guest play, Playing without a class, Picture login, Answers go to the server and Who counts the coins all say "Not changed on
  this page. Ask the person who looks after your server"; deleting a child's data and the guest fallback of D109 are command-line work;
  he cannot open a teacher's class to help (D80 promises that, with a logged reason).
- **Fix size:** a package (a "Health" card: site, night jobs, backup, newest errors; the exact command beside each switch he cannot
  press). Minutes: replace "Ask the person who looks after your server" by "The runbook, step 7, has the command".

### B7. Promises the pages make that main does not keep yet
See the table in "Promises" below: the child's own name goes to the read-aloud voice, signing out keeps the player on the computer, the
reset notice is not in the game, the owner cannot open a class. **Fix size:** minutes each for the words, hours for the game notice.

### B8. Back leaves the game without a word; a refresh without wifi loses the page
- **Who:** children on Chromebooks (the top row has a Back key). **Steps:** in the town, Back; or wifi off, refresh.
- **What happens:** Back goes to whatever page was open before; coming back shows "Hi, (name)! Play" and the coins are there. Playing on
  through a wifi drop works and says "Not connected: your progress is saved on this Chromebook for now"; a second game started offline
  too. A **refresh** while offline gives the browser's "No internet" page until the wifi returns.
- **Fix size:** hours for Back (ask "Leave Snow Day?" in the town); offline start is a package and not needed. Tell teachers: "If the
  wifi drops, keep playing, do not refresh."

### B9. A child with a card who also signs in with Google becomes two students
- **Who:** grades 3 to 5 if Google for children is switched on. **Steps:** card class of 25; a child signs in with the school Google
  account and types the class code (`scripts/24_child_google.py`).
- **What happens:** "Join Mitten Room? Yes, join" works well, and the class now has 26 students, two of them "Birch B."; the class page
  says "1 student has no picture card yet... Make the card", which would give the copy a card. The right way (the teacher adds Google to
  the card child in the private panel) is not suggested there. Only the owner can remove the empty copy.
- **Fix size:** hours (offer "This is the same child as..." on that line). For January 4: cards only, as go/no-go line 14 allows.

### B10. Guest day costs an adult per non-reader
- **Who:** grade 1 on a "GO AS GUESTS" day (D109). **What happens:** "New player" asks for a typed name and a grade before the look.
  The card path asks for neither. A non-reader cannot type a name or choose a grade alone. **Fix size:** hours (a name is optional for a guest), or accept and
  staff the room.

## C. Polish

1. **"Coming soon"** is a column heading in every roster, with a dash in every row (`teach/js/roster.js:64`). Minutes: leave the column out.
2. **"Enter teacher code or await approval to unlock class code generation."** on the waiting page, shown to parents too. Minutes.
3. **Winter Lodge or Timber Lodge:** the Map, the sign and the door say Winter Lodge; the voice inside says "Welcome to Timber Lodge!" and
   15 other texts say Timber (`js/core/ui.js`, `main.js`, `games.js`, `index.html`). Minutes.
4. **"I am a Boy / Girl"** on the dress screen (`js/core/ui.js:447`); D19 decided neutral starter looks. Hours, or with the new kid.
5. Inside the lodge the hint says **"Tap the snow to walk!"** (`js/core/town.js:3828`). Minutes.
6. The lodge door's question is spoken ("Winter Lodge. Do you want to enter?"); a counter's is not ("Do you want to enter Gear & Suits?").
   In the shop "Equip", "Save" and "Cancel" are words only. Minutes to hours.
7. In the first-time tour, Fox's card covers the Map's title "Where to?". Minutes.
8. "Hide names" turns into "Names hidden": the button names a state, the others name an action. Minutes.
9. The K question card shows "1/1" and a "Board" button to a child who cannot read either. Minutes.
10. `legal/data-list.html:16` still says it "was written from the planned database and must be checked against the finished one";
    `legal/check_legal.py` now does that check (507 columns, OK). Minutes.
11. The "can't draw its pictures" and "some of the snow is missing" screens are not spoken. They say "get a grown-up", which is right.

Pictures of the worst ten: `teach-roster.jpg` (C1), `teach-waiting.jpg` and `parent-laptop-waiting.jpg` (C2, B5),
`parent-laptop-home.jpg` (B5), `c-laptop-names.jpg` (B4), `c-laptop-create.jpg` (C4), `u-api-title.jpg` (B1),
`t1-laptop-reports-empty.jpg` (A2), `teach-class-made.jpg` (B3), `owner-laptop-site.jpg` (B6), `c-laptop-tour-05-map.jpg` (C7),
`u-off-reload.jpg` (B8).

## The grade 1 child who cannot read: the count

Card path, laptop, tablet and phone: address > title > code pad > name list > picture pad > "Hi" > dress > tour > Map > cocoa > results >
lodge > shop > buy > change clothes > next day. **Dead ends: none** with the server up. Screens whose text matters and has no voice or
picture: **the title** (until somebody taps "Read it to me"), **the name list**, the counter question in the lodge, the shop's Equip /
Save / Cancel, the start-problem screens, the offline line: six. **An adult is needed** for: typing the address (or a bookmark), the first
tap on the title, finding the name, a locked or lost card, a guest day. At K level every question was a picture card with a voice and
three large picture answers, each with its own speaker; a wrong tap says "Not quite. Try again!" and repeats the question; the second day
opens on "Hi, (name)! (class). Play. Not you? Sign out." Coins: 18 after the first game; a hat costs 25 to 35.

## Promises

| The page says | Main today | Kept? |
|---|---|---|
| privacy: read-aloud words sent to a voice company "can include the name a child picked for a pet" | the voice also says the child's own name: "Hi, Acorn Ad.", "Good morning, Acorn Ad.!" (`js/core/town.js:3810`, the sign-in screens); voices that work over the internet are ranked first (`js/core/audio.js:1320-1323`) | **No.** Say it, or keep names to on-device voices |
| retention: "Signing out sends what is waiting and removes that child's information from the computer" | sign-out "puts the player away" on the computer and brings it back at the next sign-in (`js/core/account.js:156-164`); the screen says so honestly; the save was the same 6 KB after signing out | **No.** Change the sentence |
| D80: the pilot reset is told "in the game and on the pilot hand-out" | sheets 3 and 5 say it; the game has no such line anywhere | **Half** |
| D80: the owner may open any teacher's class, every visit logged and shown with the reason | no such call or page | **Not built** |
| retention: coin details folded after 90 days; totals without names | the runbook says "not built yet"; nothing is 90 days old before April | **Not yet**, no harm in the pilot |
| privacy: a guest's data "are not sent to us" | true: crash notes stay in the browser, no call carries a guest's play | Yes |
| privacy: student accounts do not hold the email; a random number for the browser | true (`snowDay.device.v1`); `check_legal.py` maps all 507 stored columns | Yes |
| security: "Google (sign-in only)" | the title loads Google's sign-in script for every visitor when Google sign-in is configured, also for card children who never use it (`js/core/account_ui.js:207-220`): Google sees that browser's address | **Not mentioned** |
| privacy, terms, security, IT sheet | "DRAFT", yellow blanks, no contact address | owner's sheet 7; the release tool refuses to build without them (good) |
| D115: parents look and try only | see B5 | **No** |
| nobody sees another child | parent, other teacher and a child with a wrong code were all refused; names hidden works; the card printout says "Private: these are passwords" | Yes |

## Not checked, or by reading only

Real Chromebook voices and real Google sign-in (the dev copy has neither); iPad and iPhone Safari; the staff-ending path of D88 end to
end (the page asks the owner to confirm the ending first, which is good; I stopped there); a lid closed for an hour and a wrong clock
(not run); two tabs (by reading: another tab signing in as somebody else reloads the page, `js/core/account.js:267,283`); a fist on the
keyboard during a question (run once, unclear: the card was gone and no answer was recorded; worth one proper test).

## What worked well

1. Picture cards end to end: paste 25 names, a clean printout of 8 cards a page with steps and "these are passwords", a spoken code pad
   and picture pad, five wrong tries lock the card with a kind screen, and the teacher sees "1 student is locked out. The card is still
   good. Unlock".
2. The first-time tour: a card child reached the first game in 27 seconds on a laptop, and also on a touch tablet and a phone; every line
   spoken, every target tappable.
3. K questions, the board, "Not quite. Try again!", and the refresher with "Not now": all as decided, nothing gives the level away.
4. A class of 25 signing in at the same second from one network: all in within half a second, also with five children mistyping.
5. Blocked graphics, blocked or full storage, wifi lost in a game, a refresh in a question: each has a calm screen or simply goes on.

## For the owner: day by day

**This week (before the practice days)**
- Ask the district: what comes after the @ for staff, and for students? Add the student ending on "School emails" before any teacher
  adds children (A3). If the two endings are unrelated, tell the builders today.
- Decide A1: connect the settings, or hide them. Until then tell nobody about the Settings page.
- Decide whether reports are in the pilot; if yes, the switch command goes into the runbook and a practice child proves it (A2).
- Fill sheet 7 and the yellow blanks; change the two sentences in B7.

**Practice days**
- Make one class per pilot grade yourself as a *teacher account from the district*, not as owner: the owner passes the fence, a teacher
  may not.
- Print cards, sign in three children on a Chromebook and a tablet, lock one card on purpose and unlock it.
- Pull the network cable once at the start (B1) so you know the guest-only title when you see it.

**January 2, go/no-go**
- Line 3: the health address must show `"nightly":"ok"` and `"backup":"ok"`; today it is the only place that shows them.
- Line 11: "Yes" only if you saw a practice child's answers in Reports.

**January 4, to have ready**
- Printed cards, cut, one spare sheet; the address as a bookmark or a QR on the board ("Show big" has both).
- One extra adult in each grade 1 room for the first sign-in (name list).
- Your phone with the owner page open on "Needs you", and the runbook open at the switches.

**January 4, tell the teachers**
- Children tap "I have a class code", type the code from the card, tap their name, tap their pictures.
- If the title shows only "New player", the sign-in is resting: wait a minute and refresh; do not let children make new players unless you
  were told it is a guest day.
- If the wifi drops in a game: keep playing, do not refresh. If a child lands on another page: open the bookmark, tap Play.
- A card that says "Ask your teacher": class page, "Unlock". A lost card: the three dots beside the name, "New pictures", print.
- Settings: only Grade Level, subjects, supports and "First-time tour" work this week (plus levels and skills once saves are in). Reports:
  say plainly whether they are on.
- Cards only this week, no Google for children (B9). Coins and bought things start over when the pilot ends (D80).
- Something else is wrong: this is who to call (put your number on sheet 3; the product has no help page yet).

**January 5 and 6**
- Morning: the health address; "Needs you"; People for a teacher who is still "Waiting".
- After school: one teacher's Reports, if on; ask each teacher which setting they tried and whether it did anything.
- Parents who signed up: approve as **parent** (the second button), and tell them it is for looking and trying; their child's progress is
  with the teacher.

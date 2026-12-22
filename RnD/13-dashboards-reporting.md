# Teacher, parent and owner dashboards, reports and analytics: design and build plan

Prefix `DASH-`. Design document; nothing in the game was changed. It builds on `11-platform-accounts-backend.md`
(tables PLAT-52 to 58, endpoints PLAT-63/64), `08-curriculum-question-bank.md` (skills, learner model),
`07-whiteboard-question-ux.md` (answer event) and `03-visual-ui-ux.md` (tokens). Files 06 (economy) and 12
(multiplayer) did not exist when this was written. Items marked *estimate* or *unverified* are exactly that.

## Summary
- Today's "teacher side" is one long PIN-gated scroll in the game (3,991 px measured), per device, with all-time percentages only. The daily data the game already keeps is never shown as a trend.
- Replace it with a separate, light web app at `/teach/` (target under 60 KB of script, no 3D), with three shells: pending adult, approved teacher/parent, owner.
- The home screen answers **"who needs me today?"** in plain sentences with a one-click action. Everything else is two clicks away.
- One filter bar drives every report. Every number has one written definition (section 4.1).
- **Mastery is defined twice on purpose:** a rolling first-try score now, and "expected score on grade-level questions" once adaptive levels ship. Adaptive play aims every child at about 82% right, so raw accuracy would then stop telling children apart (DASH-31).
- Small samples are shown as counts ("3 of 4"), never as a confident percentage.
- File 11's schema carries nearly all of this. Section 5 lists 11 precise additions, two of which are fixes: a key that would merge two question grades in one day, and per-game history that would vanish after 180 days.
- Build order: class code + roster + defaults + login cards first (the classroom pilot), then overrides, then three reports, then the rest.

## How it works today
| Thing | Where | Facts that matter for the move |
|---|---|---|
| Entry | `ui.js:2363-2375` hold the gear 1.4 s; `ui.js:115` PIN `"1225"`, 5-minute grace | The PIN is a constant in a public repository (file 11, PLAT-01). It also guards the grade/subject picker (`ui.js:1974`) |
| Settings screen | `index.html:208-273`, `ui.js:2823-2872` | "These settings apply to every player on this computer." 15 headed sections plus the alert card. No search, no per-student view except grade, subject, lock and accessibility |
| Skill switches | `ui.js:2386-2425` | Grade tabs, then Math/Reading, then strand groups; "All on/off" per grade and per subject. A skill used in two grades switches for both. Good bones: DASH-20 keeps the shape |
| Player table | `ui.js:2566-2623` | Name, grade, subject, lock, access, coins, games played (all time), skills (opens a flat list), delete (tap twice) |
| Skill bands | `ui.js:2613-2614` | Under 4 tries "new" ○; 85% ★; 75% ●; below ▲. All-time first-try totals, so an early bad month never fades |
| Alerts | `remediation.js:9,63-104`; `ui.js:2625-2809` | 5 misses in a row creates an alert; list, mark read, clear, CSV, print; optional webhook |
| Data kept | `save.js:644-670` | Per skill all-time `[right,total]`; per day per skill `[right,total,ms]`; per day games and coins earned; plays and best score per game; last 200 game sessions with seconds, right, total, coins, stars, quit |
| Data shown | same | **Only** all-time skill %, average seconds, coins, total plays and alerts. The daily series, sessions, best scores, stars, 20 achievements and quit flags are stored and never displayed |
| Backup | `save.js:350-355` | JSON download and restore of everything on the device |

The pool of skills a teacher must manage, counted in the running game (math + ELA): grade 1: 7+8, grade 2: 10+13, grade 3: 9+12, grade 4: 15+13, grade 5: 13+16.

## Findings in today's teacher tools
### DASH-01 One student passing a refresher marks every student's alert for that skill as passed
- Type: bug | Priority: P1 while the in-game screen is still in use
- Evidence: `save.js:414-430` and `remediation.js:107-128` match on `a.skillId === skillId` without checking the player. Reproduced: open alerts for two players on `m3_area`, resolve the first player's, and both come back `resolved: true` (`shots/review/audit-13/settings.jpg`).
- Problem: on a shared computer the teacher is told "✓ Refresher Passed" for a child who has not passed.
- Proposal: match on alert id; fall back to `playerId + skillId`. The server version keys alerts by student (`teacher_alerts.user_id`).
- Effort: S

### DASH-02 The alert CSV does not neutralise spreadsheet formulas
- Type: bug (security) | Priority: P2
- Evidence: `ui.js:2636-2639` quotes commas but not a leading `=`, `+`, `-` or `@`; names are typed by children (`save.js:273`, up to 14 characters).
- Proposal: prefix such cells with `'`. The same rule goes into the server's CSV writer (DASH-46).
- Effort: S

### DASH-03 Useful data is collected and never shown
- Type: UX | Priority: P1
- Evidence: the last two data rows of the table above.
- Proposal: covered by the reports in section 4. Imported device saves (file 11, PLAT-67) may seed a "before accounts" total, but have no question grade, so they must not enter mastery.
- Effort: in section 4

### DASH-04 One `grade` value drives everything, so splitting it can leak the level
- Type: architecture | Priority: P0 for requirement C2
- Evidence: `player.grade` sets character size (`main.js:188`), question pool (`questions.js:79`), currency style (`currency.js:28`), maximum stars (3 or 5, `games.js:389-390`), and difficulty in delivery and sled (`delivery.js:256`, `sled.js:329`).
- Problem: if the question grade were used for any of these, a grade 5 child on grade 2 reading would see 3 stars and small coins while classmates see 5 stars and dollars.
- Proposal: rule for the build: **question grade is used only to choose questions**. Size, grade chip, currency, stars, card style, game speed and wording follow the appearance grade (or a reading-support setting). Add a test with appearance 5 / ELA 2 / math 4 comparing the screen against 5/5/5.
- Effort: M | Depends on: UI-37, CUR-09

### DASH-05 The webhook sends a child's name and difficulties to any address
- Type: bug (privacy) | Priority: P0 before accounts
- Evidence: `remediation.js:49-61, 90-101`; sent with `no-cors`, so failure is invisible too. Also PLAT-03.
- Proposal: remove, no replacement webhook. See section 7.
- Effort: S

## Every setting: today's scope → new scope
"Class + student" means a class default with an optional per-student override. "Who" lists who may change it. Students can change only the device rows.

| Setting (code) | Today | New scope | Who | Notes |
|---|---|---|---|---|
| `grade` | per player | **split:** appearance grade; math question grade; ELA question grade. Class + student | teacher | Never shown as a level to the child |
| `subject` (both/math/ela) | per player | subject mix, class + student | teacher | Keep three choices first; a slider (for example 70/30) is DASH-22 |
| `lockedByTeacher` | per player | **removed**; signed-in students can never change grade | nobody | Guest play keeps today's picker |
| `skills` on/off | whole device | auto/focus/review/off, class + student | teacher | DASH-20 |
| `qCount` 3/4/5 | device | class + student | teacher | |
| `fightRound` 60/90/120 s | device | class (single player). Multiplayer round 1 is fixed at 60 s (C4) | teacher | |
| `calmMode` | device | class + student | teacher | |
| `cocoaBuild` | device | class + student | teacher | Rename "Build drinks (math models)" |
| `readAloud`, `readChoices` | device | class + student | teacher; the child keeps a mute button on the device | An override is an accommodation: do not let the child's mute persist to other devices |
| `voiceName` | device | stays on device; owner sets the site default voice | student or adult on that device; owner | Voices differ by computer |
| `speechRate` | device; also changed from the card (`questions.js:377-380`) | class + student default, child can change it for the session | teacher, student (session) | |
| `sound`, `music`, `musicVolume`, `sfxVolume` | device | **stays on device** | anyone at the device | The teacher gets one class action, "Quiet class: start muted" (DASH-14) |
| `quality` (auto/low/high/ultra) | device | **stays on device** | anyone at the device | The dashboard shows each device's tier and fps read-only (D18) |
| `currencyMode` | device | class only | teacher | Follows appearance grade when auto (DASH-04) |
| `unlockAllGames` | device | class + student; later per-game on/off | teacher | |
| `roamLimit` (Brain Boost 0/2/3/5/8 min) | device | class + student | teacher | |
| `timeOfDay` | device | class only | teacher | All children in a neighborhood must share one sky |
| `notifyRemediation` | device | per teacher per class, notification preference | teacher | |
| `teacherWebhookUrl` | device | **removed** | - | DASH-05 |
| `teacherAlerts` | device, last 100 | server, per class | teacher reads | |
| Accessibility: `blind`, `voice`, `dyslexia`, `highContrast`, `colorblind`, `switchScan` (0/1.5/2.5/4 s), `untimed`, `sensoryCalm`, `captions`, `largePrint` | per player | **student** (class default allowed only for `untimed`, `captions`, `largePrint`, `sensoryCalm`) | teacher; child can also turn on captions, large print and contrast | Accommodations are sensitive: shown only inside the student drawer, never on a projectable screen, never in bulk exports |
| `hundredsChart`, `multTable` | per player | class + student, shown under "Math tools" | teacher | WB-12 adds number line, blocks |
| Coins | per player | server wallet; gifts only | teacher gifts; owner adjusts | DASH-13 |
| Delete player | device | remove from class (teacher); delete data (teacher request, class owner) | teacher, owner | |
| Backup / restore | device | guest players only; accounts use export | owner, class owner | |
| Teacher PIN | code constant | **removed** for signed-in play; kept as a "grown-ups" gate for guest play | - | Not a security control |
| *New:* emotes allowed | - | class + student | teacher | DASH-14 |
| *New:* lots per neighborhood, presence cap, house-move cooldown | - | class, within owner's limits (D15, D16) | teacher, owner sets ceiling | `classes` columns exist in PLAT-53 |
| *New:* save whiteboard work | - | class | teacher | Only if B4 in file 07 is approved |
| *New:* `standardsVersion` | - | class, default IN-2023 | owner (D5) | Hidden until 2027 |
| *New:* gift limits, class limit, max students | - | owner-only | owner | |

**Resolution order:** student override → class value → site default (PLAT-55). The dashboard always shows the resolved value and where it came from.

---

## 1. Information architecture
### DASH-06 Three shells, one app
- Type: new feature | Priority: P0 | Effort: M | Depends on: PLAT-30, PLAT-31

```
/teach/                                       signed-out: Google button only
├─ PENDING adult      default: Welcome
│   ├─ Welcome        banner "Enter teacher code or await approval to unlock class code generation."  [code box]
│   ├─ Demo class     the full class area on made-up data, every page marked "Sample", nothing saves
│   ├─ Test-play      opens the game in the sandbox (DASH-16)
│   └─ Account        name, sign out, delete my account, "I'm a student" convert
├─ APPROVED teacher / parent      default: Today, for the last class used
│   ├─ Class switcher (up to 10, plus "New class", plus "All my classes")
│   ├─ Today          who needs me, live strip, eyes up
│   ├─ Students       roster, set-all bar, bulk edit → student drawer → full student profile
│   ├─ Skills         what the class is practising (standards picker)
│   ├─ Reports        Mastery map · Standards · Skill detail · Activity · Growth · Groups · Play & learning · Compare
│   ├─ Neighborhoods  lots, placement, drop in, events
│   ├─ Class setup    code, joining, login cards, defaults, co-teachers, gifts log, history, archive
│   └─ Help · Notifications (bell) · Account
└─ OWNER              default: Overview
    ├─ Overview       approvals waiting, usage, health
    ├─ People         accounts, roles, approvals, pre-assign, domain rules
    ├─ Teacher codes
    ├─ Classes        list, usage, support view
    ├─ Content flags  AI-review list (D8), reported questions, item statistics
    ├─ System         health, flags and defaults, announcements, data requests, audit log
    └─ My classes     the owner is a teacher too: same approved shell
```
- Students, and "No" player accounts (D10), get a redirect to the game from any `/teach/` URL and `403` from its APIs. The page itself contains no data, so nothing leaks if the script is opened directly.
- Teacher and parent are the same shell. A parent's words change ("Your group", "child") and "Print login cards" becomes "Set up my child's login".
- A parent of a child in someone else's class does **not** get access here. They get the printed summary (DASH-41). A linked guardian view needs proof of guardianship and is out of scope (agrees with PLAT-33).
- New approved teacher with no class: Today is replaced by a three-step start: name the class and grade → show the code → "0 of ? students joined" live counter.
- Every screen has a URL including its filters, so Back, bookmarks and a second tab work.
- Navigation: left rail of 7 items with icon and word, 176 px; collapses to a bottom bar of 5 on phones.

### DASH-07 Approval and teacher-code flow on screen
- Type: UX | Priority: P0 | Effort: S | Depends on: PLAT-34
- The code box accepts any case and spacing. Wrong, expired and used-up codes give one message: "That code did not work. Check it, or wait for approval."
- After success the page unlocks in place, says "You can now create up to 10 classes", and opens the three-step start.
- Waiting state shows the date asked and that nothing else is needed. The demo class and test-play stay available after approval, under Help.

## 2. The class view
### DASH-10 Class code, joining and login cards
- Type: new feature | Priority: P0 | Effort: M | Depends on: PLAT-25, PLAT-40, PLAT-41
- **Code tile** on Today and Class setup: `KTM-4R7`, Copy, Show big, Lock joining.
- **Show big** fills the screen: the code at 20 vw, the web address, a QR code, "14 have joined" live, and nothing else. Names are **not** shown by default, since this goes on a projector.
- **Joining:** Open / I approve each one / Locked. When the roster has not grown for 3 days the app suggests locking.
- **New code** asks: "The old code stops working now. Students already in the class are not affected."
- **Login cards (D3):** choose students → preview → print. Eight cards on a Letter page with cut lines: display name, class code, three pictures in order with their words ("star, mitten, owl"), web address, optional QR badge. The pictures print clearly in black and white. A card is a key: the sheet's footer says "Keep these safe. You can reset any card." Reset is per student and the old one dies at once.
- **Add students without Google:** paste a list, one name per line; the app converts "Rivera, Maya" to "Maya R.", shows duplicates and lets the teacher edit before saving.

### DASH-11 Roster
- Type: new feature | Priority: P0 (basic columns) / P1 (all) | Effort: M | Depends on: PLAT-63 `GET students`, `reports/today`

| Column | Content | Detail |
|---|---|---|
| ☐ | Select | Shift-click for a range |
| Student | Portrait, display name | Two "Maya R." → second line shows how they sign in ("Google" / "Picture card") and join date; the teacher renames one (D4) |
| Now | ● In Sled Hill · ◐ Idle 4 min · ○ Off | Word plus shape, not colour alone. "Now" = heard from within 90 s |
| Today | `18 of 24` first try | Count, not a percentage, below 5 answers |
| Time | 21 min learning / 34 min playing | DASH-30 definitions |
| Looks like | Gr 5 | appearance grade |
| Math, ELA | Gr 4 ◆, Gr 2 ◆ | ◆ = differs from class default |
| Coins | 340 | Shown in base coins; hover gives what the child sees ("$85.00") since `currency.js` shows base × 0.25 in dollar mode |
| Flags | "Needs help: Area" | at most one, "+2" for more |
| ⋯ | Open, gift, move, try as this student, remove | |

- Default sort: flags, then name. Click headers to sort. A search box filters as you type.
- **Privacy mode** (eye icon in the top bar, remembered): hides names, coins, levels and flags for projecting; names become "Student 1".
- Row click opens a **side drawer** (420 px) so the list is never lost. Tabs: Overview, Settings, Skills, Support (accessibility), Log.
- **Remove from class:** "Maya keeps their character and coins. Their house lot opens up. You keep reports up to today." Undo for 10 s, then "Re-admit" from the Removed filter.

### DASH-12 "Set all" bar, overrides and bulk edit
- Type: new feature | Priority: P0 | Effort: M | Depends on: PLAT-55, PLAT-63

**The bar** sits above the roster: `Class defaults: Looks like Gr 5 · Math Gr 5 · ELA Gr 5 · Both subjects · 5 questions · Brain Boost 3 min [Edit defaults]`. Editing opens one panel with four groups: *Questions* (grades, mix, count, skills link), *Play* (Brain Boost, games unlocked, calm mode, cocoa building, first round), *Reading and sound* (read aloud, choices, speed, quiet start), *Support* (untimed, captions, large print, sensory calm, math tools).

**The rule that prevents nasty surprises.** Changing a class default normally leaves overrides alone. The Save button says so:
```
Math question grade: Gr 5 → Gr 4
22 students will change.   4 students have their own setting and will stay as they are: Leo, Maya, +2
(•) Keep their own settings      ( ) Reset them too
                                                        [Cancel]  [Save for 22 students]
```
Reset maps to `clear_student_overrides` in PLAT-63.

**Override marker:** ◆ and bold text on any value that differs, everywhere it appears. Hover: "Class default: Gr 5. Set Dec 12 by you." ↺ beside it resets that one; "Reset all to class defaults" is in the drawer. Filter chip "Has own settings (4)".

**Bulk edit:** ticking rows replaces the bar with `6 selected: Set… · Skills… · Move… · Gift… · Reset…`. Each opens a small panel where untouched fields say "No change".

**Every write** is one click with a toast and Undo (10 s), which restores the previous values. No "are you sure" except for remove, regenerate code, archive and delete.

**When it takes effect:** a playing child gets it at the next sync, about 30 s (PLAT-65), applied at the next question break and never mid-question. The row shows "sent" then "in use".

### DASH-13 Gifts of coins, with guard rails
- Type: new feature | Priority: P1 | Effort: M | Depends on: PLAT-56, M6 (server wallet)
- One panel: who (class / selected / one), amount **10 · 25 · 50 · other**, reason (Great effort, Kindness, Goal met, Welcome, Other). The child sees the preset reason only; an optional private note is for the teacher's log.
- Context beside the amount: "Most shop items cost 20 to 75 coins." Shop prices in the code run 15 to 900 with most between 20 and 75, so 50 buys a typical item.
- **Limits proposed** (file 06 should confirm, owner can edit): up to 100 per gift, 200 per student per week from all staff, 20 gift actions per class per day. PLAT-56 allows 500 per gift and 2,000 a day per student, which would buy the most expensive item (900) in one afternoon and end the reason to play. Past the limit: "Maya has had 200 this week. More on Monday."
- **Undo:** for 24 h in the log. It takes back only what is unspent and never goes below zero: "Took back 30 of 50; 20 was already spent." Needs a schema addition (section 5).
- There is no "take coins away" control: fines would make learning coins a punishment tool.
- Gift coins are counted separately from earned coins in every report.

### DASH-14 Live class controls
- Type: new feature | Priority: P1 ("Eyes up" P0 for the pilot if time allows) | Effort: M | Depends on: PLAT-65, file 12

| Control | Behaviour |
|---|---|
| **Eyes up** | Every child's screen dims with "Eyes on your teacher!" (spoken once). Timers, Brain Boost and question clocks stop; an open question returns exactly as it was. Button turns into "Release · 02:14". Auto-release after 10 minutes, or when the teacher signs out, so nobody is left frozen. Shows "Reached 24 of 26" |
| Eyes up, one student | The same from the drawer |
| Mute emotes | Class or student. Others stop seeing them; the child sees the emote play locally, so it is not a public shaming |
| Quiet class | Everyone starts muted today; headphones users can turn sound on |
| Class event | Preset list: group snowman, aurora night, lantern walk, **class goal** ("answer 300 questions together → fireworks"). Start, length, stop. Goals count questions answered, not right answers, and never show who did how much. The event list itself belongs to files 05 and 12 |

- Delivery: through the realtime relay when it is up (about a second); otherwise in the next sync reply. Because the reply can be 30 s away (2 min for an idle child), **while a class session is open** (teacher has Today open, or pressed "Start class") the server should return `next_sync_s: 10` to that class. That is 5 calls a second for 50 children against a plan estimated at 25-40 (PLAT-16): acceptable for one or two classes, not for twenty, so the server keeps the final say.
- A child who is offline keeps playing. The count says so honestly.

### DASH-15 Neighborhoods
- Type: new feature | Priority: P1 | Effort: M | Depends on: PLAT-57, D15-D17, file 12
- One column per neighborhood, a grid of lots with portrait and name, "7 of 10 lots", "4 here now". Students without a house sit in a tray at the left.
- Drag a student onto a lot, or select and use "Move to…" (the keyboard and touch way, same result). Dropping on a taken lot offers a swap. Porch decorations travel with the child.
- "Fill evenly" spreads the tray across neighborhoods; "Keep apart" pairs (two children who should not be neighbours) are respected by it. The pair list is visible to staff only.
- Settings: lots per neighborhood (within the owner's ceiling), most present at once, house-move wait (default 60 min, "teacher only" possible). Raising the cap says "Larger neighborhoods can run slowly on older Chromebooks" until D18 measurements replace the sentence.
- **Drop in** opens the game as the teacher's avatar in that neighborhood: `/?as=teacher&hood=<id>`, a staff ticket, name tag "Teacher", no house, no lot used.

### DASH-16 Test-play and "try as this student"
- Type: new feature | Priority: P1 | Effort: M | Depends on: PLAT-30 staff profile
- From Test-play: pick appearance grade, math grade, ELA grade, skills, accessibility, then open the game in a new tab. From a student's drawer: "Try Maya's settings" copies the settings, never the child's save, name or coins.
- A small bar is shown to the adult only: `TEST · looks Gr 5 · math Gr 4 · ELA Gr 2 · m4_fracEquiv · level 3 · [skip] [next skill]`. It proves the hidden level is hidden: everything below the bar is what a child sees.
- Nothing is recorded in any class, and the wallet is a sandbox.

## 3. Choosing skills and standards
### DASH-20 The picker
- Type: new feature | Priority: P0 (on/off per class) / P1 (four states, per student) | Effort: L | Depends on: CUR-01, CUR-02, CUR-20

Today's switches do not hold: with only Area on, five games serve five switched-off skills (CUR-01). **Fix that first; a prettier picker on a leaking control is worse than none.**

- **Two subjects, separately.** Tabs Math and ELA, each opening at that subject's question grade for the scope chosen. Example from the owner: for Maya, ELA opens at grade 2, Math at grade 4, though Maya looks like grade 5.
- **Scope selector at the top:** Whole class / a group / one student. In student scope, inherited values are grey and changed ones carry ◆.
- **Grade tabs 1-5** show active counts ("Gr 4 · 12 of 15"). Skills from another grade may be added; they get a "from Gr 3" tag.
- **Strand groups** (Number Sense, Computation, Measurement, Geometry; Phonics, Word Analysis, Vocabulary, Literature, Informational, Grammar, Conventions) fold, with a count and group action.
- **Each skill row:** name in plain words · code · class mastery bar · state control · "See a question" (three live examples).

| State | Meaning shown to the teacher | Effect (file 08) |
|---|---|---|
| Auto | "The game decides when" (default) | in the normal rotation |
| Focus | "Practise this most" | the 60% slot. Up to 4 per subject; a fifth asks which to drop |
| Review | "Only now and then" | the 25% slot |
| Off | "Never ask this" | never served |

- **Presets:** *This week: fractions* and other strand weeks, *Everything for this grade*, *Weakest three for this class*, *Get ready for next grade*, *My saved presets*. A focus has an end date (default Friday; then returns to Auto) so last month's focus does not run forever.
- **Copy from** another class of mine or another student (settings only, never results).
- **Search** by word or code ("area", "3.M").
- **Guards:** a subject cannot be saved with fewer than 3 usable skills or with none ("Every math skill is off. Turn on at least 3, or set this class to ELA only"). Typing-only skills are marked when a child's settings make them unusable (CUR-24: comma questions with the blind setting).
- **Honest coverage line:** "Snow Day practises 12 of the 25 grade 4 math standards, fully or partly. See what is not covered." Coverage today is 46 of 107 math standards and 22 of 62 reading comprehension ones (file 08); a teacher must not read an empty column as a child's gap.

### DASH-21 Making it a five-minute job
- Type: UX | Priority: P0 | Effort: S | Depends on: DASH-20
1. Do nothing: Auto at the class grade is a good default.
2. One tap: a preset on the Skills page.
3. Fix one child: from a "needs help" card, "Focus this for Leo", without opening the picker.
4. Full control: the picker.

The page opens with the result, not the controls: "This week math is mostly **Equivalent fractions** and **Compare fractions**, with review of 6 skills. 3 students have their own plan."

### DASH-22 Prerequisites and level suggestions
- Type: new feature | Priority: P1 | Effort: M | Depends on: CUR-05 skill graph, PLAT-58 `level_suggestions`, D7
- **Prerequisites:** a skill row shows "Builds on: Equivalent fractions". Setting Focus on something whose prerequisite is weak for some children says: "5 students are not ready for this. [Give those 5 the earlier skill first]". It never blocks.
- **Suggestions** are cards on Today and in the drawer:
```
▲ Maya looks ready for Grade 5 math
  Last 60 grade 4 math questions: 55 right on the first try, over 6 days and 9 skills.
  [Move to Grade 5]   [Not yet]   [Look closer]
```
- Starting thresholds (tune after the pilot). *Up:* at least 40 counted answers in the subject at the current grade, over 4+ days and 5+ skills, 90% or more first try. With levels live: 70% of on-grade skills mastered. *Support:* at least 40 answers over 3+ skills with under 60%, or placement two steps below. Rapid guesses are excluded; a child with more than 20% rapid guesses gets a "rushing" note instead of either suggestion.
- "Not yet" hides it for 14 days. Accepting writes an override (◆) and is reversible. The child is told nothing.
- Subject mix slider (100/0 to 0/100) belongs here at P3.

---

## 4. Reports
### 4.1 Definitions used everywhere
### DASH-30 One dictionary of numbers
- Type: architecture | Priority: P0 | Effort: S | Depends on: B3 (file 07), PLAT-58

| Term on screen | Definition |
|---|---|
| **Questions** | Counted answers: excludes rapid guesses, the practice item inside a refresher, placement, test-play and implausible events. Each excluded kind is countable on its own |
| **First try** | right on first tap ÷ Questions. Shown as "18 of 24"; as a % only from 5 up |
| **Got there** | right by the final try ÷ Questions (matters once second tries exist, QUX-01) |
| **Rushed** | first tap faster than max(800 ms, 120 ms × words) (QUX-05) |
| **Answer time** | median of response time without read-aloud; from the rollup, the mean, labelled "average". Never coloured as good or bad |
| **Learning time** | sum of active question + workspace time |
| **Play time** | time the game was visible with input in the last 60 s, games and town |
| **Used help** | share of Questions with a hint, and separately with the whiteboard |
| **Active day** | a day with 5+ Questions. Streaks count school days the class was active (at least 20% of students), so weekends and snow days do not break one |
| **Coins earned** | ledger `earn` rows; gifts, spending and adjustments are separate |
| **Day** | the class's time zone (Indiana has two), never UTC |

### DASH-31 Mastery, precisely
- Type: architecture | Priority: P0 | Effort: M | Depends on: DASH-30, CUR-05, PLAT-54 `skill_state`

**Version 1 (from the first pilot, before adaptive levels).** For one student, one skill, one question grade, on each counted answer (x = 1 if right first try):
```
S ← 0.93·S + x          N ← 0.93·N + 1          (an answer's weight halves about every 10 answers)
score = (S + 1.5) / (N + 2)                      (a mild starting guess of 75%, gone after about 10 answers)
```

| Band | Rule | Mark |
|---|---|---|
| No data | 0 answers | blank |
| Just started | 1-4 answers | ○ |
| Needs help | score under 50% | ▲ |
| Getting there | 50-69% | ◐ |
| On track | 70% and up, not yet Mastered | ● |
| Mastered | 85% and up, **and** 15+ answers, **and** 2+ different days | ★ |

- A band changes only when the score passes a line by 3 points, so children do not flicker.
- "Last practised 6 weeks ago" is a clock mark on the cell. The score does not decay by itself: we do not know that the child forgot.
- Changing the question grade starts a new score; the old one is kept and shown in level history.

I checked these rules by simulation (20,000 runs each; the child's true chance of a right answer is constant). Share of children in each band:

| True chance | After 8 answers | After 15 | After 40 |
|---|---|---|---|
| 50% | 35% ▲, 51% ◐, 15% ● | 35 / 56 / 8, 0 ★ | 36 / 61 / 3, 0 ★ |
| 70% | 5 / 39 / 55 | 3 / 42 / 48, **7 ★** | 1 / 44 / 52, 3 ★ |
| 80% | 1 / 19 / 80 | 0 / 15 / 57, 27 ★ | 0 / 10 / 68, 22 ★ |
| 90% | 0 / 4 / 96 | 0 / 1 / 32, 67 ★ | 0 / 0 / 26, 74 ★ |

What that means: ▲ and ★ are rarely confused, but neighbouring bands overlap even at 40 answers. The screen must therefore say what the evidence is, and no alarm should rest on a band edge. Asking for 15 answers instead of 10 cut false ★ for a 70% child from 12% to 7%. A child who jumps from 40% to 90% shows ● after a median of 11 answers (17 at the 90th percentile), so real learning shows quickly.

**Version 2 (when adaptive levels ship).** The question picker will aim at an 82% success rate (file 08). A strong and a weak child will then both sit near 82%, and version 1 would call them equal. So the score becomes the learner model's **expected score on typical grade-level questions**:
```
score = 1 / (1 + e^-(θ - β*))      θ = skill_state.theta_milli/1000,   β* = difficulty of level 4 (file 08: level - 3 = 1)
```
and ★ is `skill_state.state = 'mastered'` (level 4 passed plus one correct review after 7+ days). Same names, colours and marks. Store `mastery_v` with every saved score, mark the switch date on time charts, and never draw one line across it.

**Guessing floor.** With 3-4 choices a blind guesser gets 25-33%. Tooltips below 50% say so. Typed answers (D6) do not have the problem.

### DASH-32 Showing small samples honestly
- Type: UX | Priority: P0 | Effort: S | Depends on: DASH-31
- Fewer than 5: counts only, no %, no colour. 5-14: colour with a dotted edge and "early".
- Hover and table give a plain range: "18 of 24. Likely between 58% and 87%" (Wilson interval, 90%).
- Class averages need 5 students and 30 answers, and state n. Comparisons ("up", "down") appear only when the difference is larger than chance allows (two-proportion z above 1.28); otherwise "about the same so far".
- Absences are gaps in lines, never zeros.
- No ranking of students by score anywhere; the default sort is by need or name.

### DASH-33 Global filter bar
- Type: new feature | Priority: P0 | Effort: M | Depends on: DASH-06
`Class ▾ | Students: All ▾ | Subject: Both ▾ | Question grade: All ▾ | Skills/standards: All ▾ | Dates: Last 2 weeks ▾ | Game: All ▾ | Clear`
- One row above the charts, stays in place when scrolling, applies to every report and carries over between them. State lives in the URL.
- Students: all, a saved group, a hand-picked set, or quick sets (needs help, has own settings, not active this week).
- Dates: Today, This week, Last 2 weeks (default), Last 30 days, This quarter, School year, Custom.
- A filter that cannot apply is disabled with a reason: Game applies to counts by game, but not to mastery, which mixes games.
- Current filters print as a sentence at the top of every PDF and CSV.

### 4.2 The reports
Each lists: question answered · form · metrics · filters beyond the bar · drill-down · export.

### DASH-34 Who needs me today
- Type: new feature | Priority: P0 | Effort: M | Depends on: DASH-31, PLAT-58
- **Question:** in the next five minutes, which children should I sit with, and about what?
- **Form:** not a chart. At most 7 cards, each a sentence, its evidence and one action. Then "Everyone else is fine: 19 active, 2 not in yet."

| Rule (checked in this order) | Card | Action |
|---|---|---|
| Stuck now: 3 misses in the last 4 on a skill, this session | "Leo is stuck on Area (1 of 6 today)" | See the questions · Focus an earlier skill |
| Refresher done and the skill is still missed | "Ana took the Area lesson and still missed 3 of 4" | Small group |
| Needs help band, 8+ answers, focus skill | "Leo: Equivalent fractions, 5 of 14 this week" | Add to group |
| Rushing: 25%+ rushed of 12+ today | "Sam is tapping fast: 9 of 20 answers were under a second" | Talk · Eyes up for Sam |
| Drop: last 5 active days at least 15 points under the 20 days before, 25+ answers each side, passes the chance test | "Maya's math has dipped" | Profile |
| Away: no answers in 3 class-active days | "Kai has not played since Tuesday" | Reset card |
| Ready to move (DASH-22) | "Maya looks ready for Grade 5 math" | Approve |

- Tapping "Done" hides a card until new evidence arrives. Two cards about one child merge.
- Good news is included: "4 students mastered something new" (one line, expandable).
- **Export:** none; printable as a checklist.

### DASH-35 Mastery map (class heat map)
- Type: new feature | Priority: P0 (first report) | Effort: L | Depends on: DASH-31
- **Question:** where is the class strong or weak, and for whom?
- **Form:** a table, students × skills; cell colour = band, mark = band, 1-4 small dots = volume (1-4, 5-14, 15-39, 40+ answers). Skills grouped by strand under vertical headers, one subject at a time. The widest case is grade 5 ELA, 16 columns: 176 px rail + 160 px names + 16 × 62 px = 1,328, which fits 1366.
- Top row: class distribution per skill (stacked bar). Left column: each student's count of ★ ● ◐ ▲.
- **Sort:** by strand (default), "weakest skill first", "students needing most help first".
- **Hover/focus:** "Leo · Equivalent fractions (4.NS.3) · 5 of 14 first try, 4 days · last Tuesday · likely 19-57%".
- **Drill:** cell → that student's questions; column → DASH-37; row → DASH-36. Drag or shift-select cells → "Make a group".
- Date filter: the map shows mastery **as of** the end date; the volume dots count the range. The live state serves "today"; a past date needs the weekly snapshot (section 5).
- **Export:** CSV (long and wide), PDF landscape.

### DASH-36 Student profile
- Type: new feature | Priority: P0 | Effort: L | Depends on: DASH-30, PLAT-63 `reports/students/{sid}`
- **Question:** how is this child doing, is it improving, and what should come next?
- **Sections:**
  1. Three sentences written by rules: "Maya practised 9 of the last 10 school days. Strongest: Place value. Next to work on: Equivalent fractions."
  2. Tiles: Questions, First try, Learning time, Active days; each with the previous equal period.
  3. **Volume by day:** bars, right first try stacked under not-yet. **First try by day:** a separate dot-and-line chart under it with the same dates; dot size by n, days under 5 hollow. Two charts, not one with two scales.
  4. **Skills over time:** one row per skill, a cell per day (requirement: "right by skill each day vs. totals"): each cell reads `4/6`; the right-hand column has the total `31/44` and band. This is the exact view the owner described.
  5. Growth (DASH-40) and **level history:** steps for math and ELA question grade with who changed it and when.
  6. How they work: used help, whiteboard, rushed, average answer time against the child's own past (never against classmates).
  7. Play: games by count and minutes, stars, achievements (20 today), coins earned / gifted / spent by week, day streak.
  8. Recent questions (last 90 days): the question, what they chose, the right answer, the likely mix-up, help used, game.
  9. Private teacher notes (P2): short, staff only, included in data exports.
- **Export:** one-page summary (DASH-41), full PDF, CSV.

### DASH-37 Skill detail
- Type: new feature | Priority: P1 | Effort: M | Depends on: DASH-35; wrong-answer part needs B3 and CUR-04
- **Question:** who is struggling with this skill, and what are they getting wrong?
- **Form:** left, students by band with counts; right, "Common mix-ups", horizontal bars of share of wrong answers by error tag ("Added the tops and the bottoms: 11 of 26 wrong answers, 6 students"). Below, class first-try by week, and three example questions with the most-picked wrong answer.
- Until tags exist, show the most-picked wrong choices as they are. A mix-up is listed only with 5+ wrong answers from 2+ students.
- **Drill:** a mix-up → those students → "Make a group". "Report this question" sends an item to the owner's flag list.
- **Export:** CSV; "Print 5 of these" practice sheet (P3).

### DASH-38 Standards and grade-level report
- Type: new feature | Priority: P1 | Effort: M | Depends on: CUR-02, PLAT-58 `skill_standards`
- **Question:** how is the class doing on grade N standards, strand by strand?
- **Form:** choose question grade and subject. One horizontal 100% bar per standard: Needs help / Getting there / On track / Mastered / no data, with counts of students printed in the segments, grouped by strand. Above: "Working at: 3 in Gr 3, 21 in Gr 4, 2 in Gr 5" per subject.
- A standard made of several skills takes a student's **lowest** band among skills with 5+ answers, and says "2 of 3 skills practised", so a half-tested standard is never called mastered.
- Standards the game does not cover are listed grey as "not in Snow Day", not hidden and not scored.
- Codes follow the class `standardsVersion`; the header prints "Indiana 2023".
- **Drill:** segment → those students. **Export:** PDF for data meetings, CSV with codes.
- Printed footer: "Practice results from a game. Not a test score."

### DASH-39 Daily and weekly activity
- Type: new feature | Priority: P0 | Effort: M | Depends on: `daily_student_stats`
- **Question:** who played, how much, and when?
- **Form:** students × days grid; cell = Questions, single-blue scale by amount; class total bars on top; toggle to learning minutes. Weekly mode sums Mon-Sun.
- A second panel, "By skill by day", is the class version of DASH-36 section 4: rows are skills, cells `right/total`, last column the total.
- **By game:** bars of Questions and first try per game (small multiples).
- **Export:** CSV, PDF (also works as a participation record).

### DASH-40 Growth
- Type: new feature | Priority: P1 | Effort: M | Depends on: DASH-31, weekly snapshots
- **Question:** has practice changed anything since we started?
- **Form:** one line per student (or per skill) from an open dot (start) to a filled dot (now), sorted by change.
- **Formula v1:** start = first 20 counted answers on a skill and question grade; now = the latest 20. Needs 10 on each side with no overlap. Never compares different question grades: a child moved from grade 3 to grade 4 work shows "moved up", not a fall. **v2:** change in expected score.
- Changes smaller than chance: grey, "about the same so far".
- Class line: "Of 61 student-skills with enough answers: 34 up, 22 about the same, 5 down."
- Wording never claims the game caused it.

### DASH-41 Parent-friendly one page
- Type: new feature | Priority: P1 | Effort: M | Depends on: DASH-36
- One Letter page: child's name and character, dates, days played, questions answered, "Going well" (up to 3 skills in plain words), "Working on" (up to 2), one thing to try at home per working-on skill, a teacher comment box, a line on what Snow Day is.
- No codes, grade levels, percentages, coins, comparisons or accommodations by default. A teacher may tick "include question grade level"; it is off because the page goes home **through the child's hands** and D7 says students never see levels.
- Print or save as PDF, singly or for the whole class (one page each). The app does not email it.
- Spanish version at P3.

### DASH-42 Small-group maker
- Type: new feature | Priority: P1 | Effort: M | Depends on: DASH-35, CUR-05 graph
- **Question:** which 3-6 children need the same thing?
- **Method, simple enough to explain on screen:** (1) list student-skill pairs that are ▲ or ◐ with 8+ answers in 30 days; (2) if a prerequisite is also weak, use that skill instead; (3) take the skill with the most children, make a group of up to 6, lowest scores first; (4) take those pairs out and repeat until groups fall under 3; a child is in at most 2 groups. No clustering algorithm: a teacher must be able to see why.
- **Form:** cards: "Equivalent fractions · Leo, Ana, Sam, Kai · most common mix-up: added tops and bottoms". Drag names to adjust, rename, save.
- **Actions:** Set focus for this group until Friday; print names and 5 examples; use as a filter everywhere. "Keep apart" pairs are respected.
- Two weeks later the card reports back: "3 of 4 are now On track."

### DASH-43 Play and learning
- Type: new feature | Priority: P2 | Effort: M | Depends on: play time and ledger sources (section 5)
- **Question:** are children learning, or farming coins?
- **Form:** dots, x = play minutes, y = Questions in the range, one dot per student, with the class median line. Low and to the right means much play, few questions. Names on hover and in the table; two or three outliers labelled.
- Below, coins per student by source, stacked: answering, games, world finds (Santa, snowflakes), gifts. Relevant to owner items A3 and A4: it will show if world coins outweigh learning coins.
- Flag: under 20 Questions per hour of play across 60+ minutes in a week. Suggested action: a shorter Brain Boost timer for this student.
- **Export:** CSV.

### DASH-44 Compare my classes
- Type: new feature | Priority: P2 | Effort: S | Depends on: DASH-38
- Small multiples, one panel per class with the same axes: active students, Questions per active student per week, band distribution. Per-student rates, never totals.
- Shows only classes the person teaches; different grades carry "different grade levels; compare with care".

### DASH-45 Owner usage
- Type: new feature | Priority: P1 | Effort: M | Depends on: `daily_class_stats` (section 5)
- Weekly active students, classes and teachers (three separate small charts); questions per day; new accounts by role; classes gone quiet for 14 days; popular games; share of sign-ins by Google and by picture card; device tiers and fps bands (D18). Counts only, no student names.

### DASH-46 Look, print, export, empty states
- Type: visual, UX | Priority: P0 | Effort: M | Depends on: DASH-31

**Band colours** (white background, dark ink `#1D2B4F` or white text):

| Band | Fill | Text | Contrast |
|---|---|---|---|
| ▲ Needs help | `#A8480C` | white | 5.84 |
| ◐ Getting there | `#F2B277` | ink | 7.55 |
| ● On track | `#9DC8F7` | ink | 7.97 |
| ★ Mastered | `#1B64BE` | white | 5.81 |
| ○ / none | white, outline `#8294B4` | ink | outline 3.07 |

- Orange to blue, not red to green. Checked with a colour-vision simulator: the closest pair keeps ΔE 17.2 under red- or green-blindness and 19.0 under blue-blindness (8 is the usual target). The two pale fills are under 3:1 against white, so every cell also has a mark and an outline.
- Amounts: one blue scale, `#84B9F3 #519CED #2370CD #0F4A96` (passes the ordered-scale check).
- Up to three series: `#257DE0 #F47230 #00B894` in that order (pass on all pairs; the second and third are under 3:1 on white, so they always have direct labels). A fourth becomes "Other" or a second chart.
- Red is only for errors and deletion, never for a child's results.
- Every chart has a title that is its question, a one-line finding, and a "Show as table" switch.

**Print/PDF:** print stylesheets and the browser's "Save as PDF", no server PDF engine. Letter, one topic a page, repeated table heads, filter sentence, date, page number, "Confidential: student information". Marks carry meaning in greyscale; band fills get a print pattern.

**CSV:** UTF-8 with BOM (Excel), ISO dates, both skill id and name, code and standards version, raw `right` and `total` beside any %, formula cells neutralised (DASH-02), file name `snowday_<class>_<report>_<from>_<to>.csv`. Accommodations are never included. Each export is audited.

**First day and empty:**

| Situation | Shows |
|---|---|
| No students | The code, "Waiting for students", a link to the demo class |
| Joined, no answers | Roster works; reports say "Answers appear here within a minute of playing. Mastery needs about 15 answers on a skill, usually a few days." |
| Day one with answers | Activity and counts. The mastery map is mostly ○; the header says "Early days: 212 answers, most skills have fewer than 5 each" |
| Filter gives nothing | "No grade 2 math answers in these dates", with buttons to widen the date or clear the filter |
| Load fails | Last loaded data stays, marked "from 10:42", with Retry |

Expect the slow start: at 30 questions a day over grade 5's 29 skills, a skill gets about one answer a day (file 08), so 15 answers takes about three weeks unless a skill is in Focus. That is a good reason to use Focus, and the page should say so.

## 4.3 Wireframes (1366×768 screen, about 1366×650 of page in Chrome)
**A. Today (teacher landing)**
```
┌────────────┬──────────────────────────────────────────────────────────────────────────────────────────────┐
│ ❄ Snow Day │ Ms. R · Room 12 ▾     Code KTM-4R7 [Copy][Show big]     [ ✋ Eyes up ]   👁 Hide names  🔔2  ◯ │
│            ├──────────────────────────────────────────────────────────────────────────────────────────────┤
│ ▣ Today    │ 24 of 26 here now   ·   412 questions today   ·   318 right first try   ·   19 min learning avg│
│ ☺ Students ├───────────────────────────────────────────────────────────┬──────────────────────────────────┤
│ ✎ Skills   │ WHO NEEDS ME TODAY                                        │ RIGHT NOW                        │
│ ▦ Reports  │ ┌───────────────────────────────────────────────────────┐ │ Maple St    9 here               │
│ ⌂ Neighbor-│ │ ▲ Leo is stuck on Area.          1 of 6 today         │ │ Pine Row    8 here               │
│   hoods    │ │   [See questions] [Practise Arrays first]      [Done] │ │ Elm Lane    7 here               │
│ ⚙ Class    │ ├───────────────────────────────────────────────────────┤ │ ───────────────────────────────  │
│   setup    │ │ ▲ 4 students need Equivalent fractions                │ │ Sled Hill 6 · Cocoa 5 · Town 9   │
│            │ │   Leo, Ana, Sam, Kai     [Make a group]        [Done] │ │ Questions 4                      │
│            │ ├───────────────────────────────────────────────────────┤ │ ───────────────────────────────  │
│            │ │ » Sam is tapping fast.  9 of 20 under a second        │ │ Not in yet: Kai, Ruth            │
│            │ │   [See]                                        [Done] │ │ [Drop in ▾]  [Start event ▾]     │
│            │ ├───────────────────────────────────────────────────────┤ │                                  │
│            │ │ ↑ Maya looks ready for Grade 5 math.  55 of 60        │ │ THIS WEEK'S FOCUS                │
│ ? Help     │ │   [Move up] [Not yet] [Look closer]                   │ │ Equivalent fractions, to Fri     │
│            │ └───────────────────────────────────────────────────────┘ │ [Change]                         │
│            │ ★ 4 students mastered something new ▸   Others are fine   │                                  │
└────────────┴───────────────────────────────────────────────────────────┴──────────────────────────────────┘
```
**B. Students (roster, set-all bar, drawer open)**
```
┌────────────┬───────────────────────────────────────────────────────────────┬──────────────────────────────┐
│ rail       │ Students (26)  [Search…]  Flags ▾  Own settings (4)  [+ Add]   │ Maya R.                    ✕ │
│            │┌─────────────────────────────────────────────────────────────┐│ Overview|Settings|Skills|Sup.│
│            ││CLASS DEFAULTS  Looks Gr5 · Math Gr5 · ELA Gr5 · Both ·      ││ Looks like  Gr 5             │
│            ││5 questions · Brain Boost 3 min · Read aloud on     [Edit]   ││ Math        Gr 4 ◆  ↺        │
│            │└─────────────────────────────────────────────────────────────┘│ ELA         Gr 2 ◆  ↺        │
│            │ ☐ Student    Now          Today   Time  Looks Math ELA  Coins ││ Subjects    Both             │
│            │ ☐ Leo T.   ● Sled Hill    7 of 15  12m   5    5    5     120  ││ Questions   5                │
│            │ ☑ Maya R.  ● Cocoa       18 of 24  21m   5    4◆   2◆    340  ││ Brain Boost 5 min ◆  ↺       │
│            │ ☐ Sam W.   ◐ Idle 4m      9 of 20   9m   5    5    5      85  ││ Read aloud  On               │
│            │ ☐ Kai D.   ○ Off          –         –    5    5    5      40  ││ Games       Earn them        │
│            │ …                                                             ││ [Reset all to class]         │
│            │ 1 selected:  Set… · Skills… · Move… · Gift… · Reset…          ││ [Try Maya's settings]        │
└────────────┴───────────────────────────────────────────────────────────────┴──────────────────────────────┘
```
**C. Skills picker**
```
┌────────────┬──────────────────────────────────────────────────────────────────────────────────────────────┐
│ rail       │ Skills for: ( Whole class ▾ )     [ MATH ] [ ELA ]      Presets ▾   Copy from ▾   [Search…]  │
│            │ This week: mostly Equivalent fractions and Compare fractions, until Fri. 3 have own plans ▸  │
│            │ Gr 1 0/7 │ Gr 2 0/10 │ Gr 3 1/9 │▌Gr 4 13/15▐│ Gr 5 0/13                                      │
│            ├──────────────────────────────────────────────────────────────────────────────────────────────┤
│            │ ▾ NUMBER SENSE  5 of 5 on                                            [All auto] [All off]    │
│            │   Skill                      Code     Class now                State                        │
│            │   Equivalent fractions       4.NS.3   ▲▲▲▲◐◐◐◐◐●●●●●●●★★  [Auto|▌FOCUS▐|Review|Off] See     │
│            │   Compare fractions          4.NS.4   ▲▲◐◐◐◐●●●●●●●●●★★★  [Auto|▌FOCUS▐|Review|Off] See     │
│            │     └ Builds on Equivalent fractions. 4 students are not ready ▸                             │
│            │   Factors and multiples      4.CA.4   ◐◐●●●●●●●●★★★★★★★★  [▌AUTO▐|Focus|Review|Off] See     │
│            │ ▸ COMPUTATION  6 of 6 on      ▸ MEASUREMENT  2 of 3 on      ▸ GEOMETRY  0 of 1               │
│            │ What Snow Day does not cover in Grade 4 ▸                       2 changes   [Undo] [Save]    │
└────────────┴──────────────────────────────────────────────────────────────────────────────────────────────┘
```
**D. Mastery map**
```
┌────────────┬──────────────────────────────────────────────────────────────────────────────────────────────┐
│ rail       │ Reports: ▌Mastery map▐ Standards  Skill  Activity  Growth  Groups  Play  Compare             │
│            │ Students: All ▾ Subject: Math ▾ Grade: 4 ▾ Skills: All ▾ Dates: Last 2 weeks ▾ Clear  [⇩][⎙] │
│            │ Equivalent fractions is the weakest skill: 4 need help, 5 are getting there.                 │
│            │ ▲ Needs help  ◐ Getting there  ● On track  ★ Mastered  ○ Just started   · dots = how many    │
│            ├──────────────┬───────── Number Sense ─────────┬────────── Computation ─────────┬─ Meas. ─────┤
│            │ Sort: Need ▾ │ Equiv  Comp   Fact   Dec   Rnd │ Add    Mult   Div    Frac+  … │ Area  Perim │
│            │ class        │ ▇▅▃▂   ▂▅▇▃   ▁▂▇▇   …         │                                │             │
│            │ Leo T.  5▲   │ ▲···   ◐··    ●···   ○·    ◐·· │ ●···   ◐··    ▲··    ○·        │ ▲··   ◐··   │
│            │ Ana P.  3▲   │ ▲··    ▲··    ◐··    ○·    ●·· │ ★····  ●···   ◐··    ◐··       │ ●··   ●··   │
│            │ Maya R. 0▲   │ ●···   ★···   ★····  ●··   ★···│ ★····  ★····  ●···   ●··       │ ★···  ●··   │
│            │ … 23 more, header and names stay in place while scrolling                                    │
│            │ Selected: 4 cells  [Make a group]                                   [Show as table]          │
└────────────┴──────────────────────────────────────────────────────────────────────────────────────────────┘
```
**E. Student profile**
```
┌────────────┬──────────────────────────────────────────────────────────────────────────────────────────────┐
│ rail       │ ‹ Students   Maya R.   Looks Gr 5 · Math Gr 4 ◆ · ELA Gr 2 ◆      [Settings] [One-page] [⇩]  │
│            │ Practised 9 of the last 10 school days. Strongest: Place value. Next: Equivalent fractions.  │
│            │ ┌ Questions ───┐┌ First try ───┐┌ Learning ────┐┌ Active days ─┐  Dates: Last 2 weeks ▾      │
│            │ │ 286  (241)   ││ 221 of 286   ││ 3 h 10 m     ││ 9 of 10      │  (before) = 2 weeks earlier │
│            │ └──────────────┘└──────────────┘└──────────────┘└──────────────┘                             │
│            │ Questions a day             ▒ not yet  █ right first try                                     │
│            │   ▒    ▒         ▒    ▒                      First try each day   80 ┤   •──•    •──•──•     │
│            │   █ ▒  █  ▒   ▒  █    █                                            60 ┤•─•    gap             │
│            │   █ █  █  █   █  █    █                                               └ M T W T F M T W T F  │
│            │ BY SKILL, EACH DAY   right/total                                                             │
│            │ Skill                   M    T    W    T    F    M    T    W    T    F  │ TOTAL    Now        │
│            │ Equivalent fractions   2/5  3/6   –   4/6  3/5   –   5/6  4/5  6/7  5/6 │ 32/46    ● On track │
│            │ Multiply 2-digit       4/4   –   5/6  6/6   –   5/5   –   6/6   –   4/4 │ 30/31    ★ Mastered │
│            │ [Growth] [Level history] [How they work] [Play & coins] [Recent questions]                   │
└────────────┴──────────────────────────────────────────────────────────────────────────────────────────────┘
```
**F. Owner overview**
```
┌────────────┬──────────────────────────────────────────────────────────────────────────────────────────────┐
│ ❄ Owner    │ Overview                        [Find an account, class or domain…]                          │
│ ▣ Overview ├──────────────────────────────────────────────────────┬───────────────────────────────────────┤
│ ☺ People  3│ WAITING FOR APPROVAL (3)                             │ SYSTEM                                │
│ # Teacher  │ j•••@district.org  teacher  school account  2 h      │ ✓ Website and database   412 MB of 3 GB│
│   codes    │     [Approve] [Deny]                                 │ ✓ Nightly jobs           ran 2:10 am  │
│ ▦ Classes  │ m•••@gmail.com     parent   personal        1 day    │ ✓ Realtime server        46 connected │
│ ⚑ Content 5│     [Approve] [Deny]                                 │ ! Game errors            12 today ▸   │
│ ⚙ System   │ [New teacher code]                                   │ Sync problems 0.2% · slowest 5% 180 ms│
│ ☰ My       ├──────────────────────────────────────────────────────┼───────────────────────────────────────┤
│   classes  │ THIS WEEK                                            │ LOOK AT                               │
│            │ Students 212  ▁▃▅▆▇      Teachers 9  ▃▃▅▅▆           │ 2 classes quiet for 14 days ▸         │
│            │ Questions 31,480         Classes 14                  │ 5 content flags ▸ · 1 data request ▸  │
└────────────┴──────────────────────────────────────────────────────┴───────────────────────────────────────┘
```

### DASH-47 Tablet and phone
- Type: UX | Priority: P1 | Effort: M | Depends on: DASH-06
| Width | Behaviour |
|---|---|
| 1100 px and up | As drawn |
| 700-1099 (tablet) | Rail becomes icons; drawer covers the list; roster drops Time and Looks; map keeps names fixed and scrolls sideways |
| Under 700 (phone) | Bottom bar: Today, Students, Skills, Reports, More. Today is complete, since a teacher walks the room with it: cards, Eyes up fixed at the bottom. Roster is cards. The map becomes "pick a skill → list of students by band". Drag and drop becomes "Move to…". Printing cards and the full picker say "easier on a computer" but still work |

All targets 40 px or more with a mouse, 44 px on touch.

---

## 5. Data needs
### DASH-50 What this design relies on, and what must be added
- Type: architecture | Priority: P0 | Effort: M | Depends on: PLAT-53 to PLAT-58

**Used as designed in file 11:** `classes, class_staff, enrollments, class_settings, class_skill_rules, student_settings, student_skill_rules, roster_credentials, skill_state, answer_events, daily_skill_stats, daily_student_stats, game_sessions, wallets, wallet_ledger, gifts, neighborhoods, houses, teacher_alerts, level_suggestions, audit_log, data_requests`, and endpoints PLAT-63/64.

**Additions requested from file 11** (all are cheap now and awkward later):

| # | Change | Why |
|---|---|---|
| 1 | **Fix:** add `question_grade` to the primary key of `daily_skill_stats` | The key is (user, day, class, skill, level). 34 of 80 skills serve several grades and `level` is 0 before levels ship, so on a day the teacher changes the grade, grade 3 and grade 4 answers merge into one row |
| 2 | **Fix:** new `daily_game_stats (user_id, local_day, class_id, game_id, plays, quits, secs, answers, right_first, coins)` | `game_sessions` is deleted after 180 days, so "games played" for the year would shrink in spring. Raw answers by game last only 90 days |
| 3 | `skill_state`: add `question_grade`, `ew_right`, `ew_total` (×1000), `counted_total`, `band`, `mastery_v`; key (user, skill, question_grade) | Mastery v1 updates in one step per answer; no history scan |
| 4 | New `weekly_skill_snapshot (user_id, week, class_id, skill_key, question_grade, score, band, mastery_v, counted_total)` | "As of" map, growth, "group reported back". Written by the Sunday job only for skills touched that week |
| 5 | `answer_events.flags`: new bit "rapid guess"; `daily_skill_stats.rapid_count`, `got_there`, `help_count`; count rapid rather than dropping them | Rushed is a teaching signal. PLAT-66 today leaves suspect answers (under 300 ms) out of roll-ups altogether |
| 6 | `daily_student_stats`: `active_secs`, `question_secs`, `rapid_count`, `lessons_done` | `play_secs` sums finished games only: no town time, no abandoned games |
| 7 | New `weekly_error_stats (class_id, user_id, week, skill_key, question_grade, error_tag, n)` | Mix-ups for the whole year after raw answers go at 90 days |
| 8 | New `student_live (user_id PK, class_id, seen_at, place, game_id, neighborhood_id, device_tier, fps_band)`, one row per student, overwritten from the `/sync` body | "Now" column before the realtime server exists. File 11 keeps presence out of MySQL; this is not presence for play, just the last sync, and adds one small write to a call already made. Idle children should sync every 60 s rather than 2 min while class is open |
| 9 | `gifts`: `undone_at, undone_by, taken_back`; ledger source `gift_undo`; reason note (staff only) | DASH-13 |
| 10 | New small tables: `level_history (user_id, class_id, subject, from_grade, to_grade, source, changed_by, at)`; `student_groups` + members; `skill_presets`; `keep_apart`; `class_live (freeze_until, emotes_off, event, rev)`; `staff_prefs`; `announcements`; `content_flags`; `daily_class_stats` | Level history could be dug out of `audit_log`, but not quickly. The rest have no home yet |
| 11 | `skill_state` follows the child to a new class while the new teacher sees "data from the join date only" (PLAT-33) | Compatible, but the screen must say so: carried-over bands show "from before this class", with no drill-down |

**Endpoints missing from PLAT-63:** `reports/matrix` (roster × skill state, one call), `reports/today-cards`, `reports/skill/{id}`, `reports/growth`, `groups` (CRUD + suggest), `presets`, `live` (roster status, 304 when unchanged), `live/freeze`, `events`, `gifts/{id}/undo`, `students/bulk` (one transaction, returns previous values for Undo), `placement: keep_apart`. **From PLAT-64:** `announcements`, `content-flags`, `usage`.

### DASH-51 What the game must start recording
- Type: architecture | Priority: P0 | Effort: M (client) | Depends on: B3, WB-15, QUX-17

| Not recorded today | Needed for |
|---|---|
| Which wrong answer, and its error tag | Skill detail, groups |
| The question (item id or seed, and text) | Recent questions |
| Question grade, separate from appearance | Everything (34 multi-grade skills are merged today) |
| Number of tries; rushed; timed out | First try / Got there / Rushed |
| Hints, whiteboard, read-aloud use | How they work |
| Game and context of each answer | By game; the ledger |
| Response time measured one way | WB-15: three clocks today, and read-aloud time is included (CUR-22) |
| Refresher lesson opened, finished, practice result | Triage. The practice answer is not saved at all today (QUX-04) |
| Active and town time | Play and learning |
| Coin source; all spending | Coins report. `addCoins(n)` has no source and `buy` records nothing (`save.js:453-481`) |
| Achievements with a date | Profile (only ids today) |
| Device tier, fps band, build | D18, owner view |

Never recorded: raw keystrokes, location, contacts, audio from voice answers, or free text from a child.

### DASH-52 Volumes and cost
- Type: perf | Priority: P1 | Effort: S | Depends on: PLAT-59

I built a synthetic year in SQLite (25 per class, 30/45/60 questions a day, 7% absence, 29 skills, 60% of questions in 4 focus skills) to size the tables. **SQLite on this PC, not Hostinger's MariaDB:** treat row counts as good and times as a sign of shape only.

| | 30 students × 180 days | 500 students × 180 days |
|---|---|---|
| Answers a year | about 226,000 | about 3.8 M |
| `daily_skill_stats` rows | 77,003 (14.3 per student-day) | 1,289,791 |
| The same, also split by level and game | 169,633 (31.4) | 2,833,998 |
| At file 11's 100 bytes a row | 8 MB | about 130 MB |
| Raw answers kept 90 days, 190 bytes | about 15 MB (*estimate*) | about 255 MB (*estimate*) |

Two results matter. (a) File 11 assumed 6 roll-up rows a student-day; with wide practice it is nearer 14. Still far under the 3 GB limit at 500 students, but the ceiling is lower than its 4,800 students. (b) Splitting the roll-up by game as well saves only about a third over the raw answers, so keep **two narrow roll-ups** (by skill, by game) instead of one wide one.

| Report | Query | Rows read (class of 25-30) | Synthetic time, 500-student table |
|---|---|---|---|
| Mastery map, now | `skill_state` for the roster | about 800 | not timed |
| Map volumes, 30 days | `daily_skill_stats` by class + dates, group student, skill | about 10,000 | 7.5 ms |
| The same, whole year | same | about 64,000 | 43 ms |
| Student profile, year | by user + dates | about 2,500 | 2.5 ms |
| One skill by day, year | class + skill | about 2,000 | 4.9 ms |
| Activity grid | `daily_student_stats` by class | up to 5,400 | not timed |
| Standards | the map joined to `skill_standards` | about 800 | not timed |
| Owner usage, all classes, 30 days | needs `daily_class_stats` | 20 classes × 30 = 600 | **78 ms without it**, growing with every student |
| Triage | `skill_state` + today's rows, computed at most once a minute per class, cached | about 1,500 | not timed |

- The timed runs used a covering index (class, day, skill, student, right, total). File 11's `ix_dss_class` stops at skill, so MariaDB must look up each row. Add the columns if the year view is over 200 ms on staging.
- Budgets: report API under 300 ms at the 95th percentile, reply under 60 KB compressed, at most 2 report calls per page.
- Hostinger's published Premium limits: 3 GB per database, 50 connections per user, 60 s maximum query time; MySQL's own scheduler is not available, and cron runs in UTC. So the nightly job starts at 07:00 UTC (2 or 3 am in Indiana).

**Retention:** file 11's schedule stands. The dashboard states it: "Individual answers are kept 90 days. Daily totals are kept until 30 days after the class is archived." Offer the year-end PDF and CSV before archiving.

---

## 6. Owner master dashboard
### DASH-60 Accounts and approvals
- Type: new feature | Priority: P0 (approve, set role, codes) / P1 | Effort: M | Depends on: PLAT-35, PLAT-64
- **Approval queue** on Overview: who, teacher or parent, school or personal account, domain and how many approved adults already share it, waiting time. Approve and Deny are one click, with Undo for 10 s. Deny offers "it's a student".
- **People list:** search; filters role (student, teacher, parent, player without a class, owner), approval, status, domain, last seen, created. Columns: account, role, status, classes, last seen.
- Student emails are stored only as a keyed hash (PLAT-52), so students are found by **exact** email, class or display name, and the search box says so.
- **Role change** states the effect: "Teacher → student: loses 2 classes. Transfer them first." Choices as the owner named them: student, teacher-parent, pending, suspended.
- **Pre-assign** a role to an address that has not signed in; **domain rules** for a district.
- There is one owner. The screen offers no control to add or demote an owner.

### DASH-61 Teacher codes
- Type: new feature | Priority: P0 | Effort: S | Depends on: PLAT-34
- New code: note ("Lincoln Elementary staff"), single-use or up to N, expiry 7/30/90 days, tied to an address or domain, class limit. Shown once with Copy and "Copy email text".
- List: note, last four characters, used 3 of 20, expires, state. Open one to see who redeemed it and when. Revoke stops new uses and asks separately about people who already used it.

### DASH-62 Classes, usage and support view
- Type: new feature | Priority: P1 | Effort: M | Depends on: `support-access` in PLAT-64
- Class list: name, teacher, grade, students, active this week, questions, last active, orphaned. Counts only.
- **View as teacher:** requires a reason and a fresh sign-in, lasts 60 minutes, **read-only**, with a fixed banner "Viewing Room 12 as support · 54 min · End". Student names start hidden, with a separate "Show names" that is also logged. Every opened page is logged, and the teacher sees "Snow Day support viewed this class, Dec 12" in their class history.
- Never "sign in as": acting as someone else would put false entries in the audit log.

### DASH-63 Content flags (D8)
- Type: new feature | Priority: P1 | Effort: M | Depends on: CUR-13 item status, D8
- One list from four sources: the two AI reviewers disagreed or marked "unsure"; the automatic validators warned; a teacher pressed "Report this question"; play data looks wrong (30+ answers from 10+ students and under 40% or over 98% right, or one wrong choice chosen more than the key).
- Row: the question as a child sees it, source, reason in words, numbers, age. Actions: Looks fine, **Pull now** (a server list of blocked item ids reaches every game at the next sync, no deploy), Send for rewrite.
- Nothing waits on the owner: this is a list Michael *can* read.

### DASH-64 System: health, defaults, announcements
- Type: new feature | Priority: P1 | Effort: M | Depends on: PLAT-93, PLAT-94
- **Health:** database size against 3 GB with a projection, nightly jobs' last run, sync errors, slowest 5%, game errors grouped by build, realtime server up / connected / rooms, last backup and last restore test. Green tick, amber "!" or red "✕" with a word each and what to do.
- **Realtime down:** "Children can still play. They cannot see each other."
- **Defaults and flags:** site defaults for new classes, neighborhood ceiling (D15), gift limits, feature flags with "off / pilot classes / everyone". Shows who changed what last. Turning a flag off names the affected number of classes.
- **Announcements** to teachers: title, short text, link, dates, everyone or pilot. Appear as a dismissible strip on the dashboard, never in the game.

### DASH-65 Data requests and audit log
- Type: new feature | Priority: P0 (export and delete work somehow) / P1 (screen) | Effort: M | Depends on: PLAT-82, PLAT-83
- **Export** one student (JSON plus readable HTML), one class (CSV zip), or one adult. **Delete** one student, class, adult or a school's domain: shows what will go ("1 student, 212 days of totals, 340 coins"), typed confirmation, 30-day hold, then purge. Backups age out after their own rotation, and the screen says so.
- Each request is a row with asked, due and done dates.
- **Audit log:** filter by person, class, action, dates; readable sentences ("Ms. R changed Maya's math grade 5 → 4"). Append-only: no edit or delete in the app, including for the owner. Teachers see their own class's log.

## 7. Alerts and communication
### DASH-70 In-dashboard notifications replace the webhook
- Type: new feature | Priority: P1 | Effort: S | Depends on: `teacher_alerts`, DASH-34
- **Bell:** things that happened (joined, moved out, card locked after 5 tries, name needs a look, gift limit reached, flagged question fixed, support viewed your class). **Today cards:** things about learning. One event goes to one place.
- The refresher alert becomes a Today card; the trigger moves to 3 of the last 4 (CUR-14), so there will be more of them. They group by skill, and never pop up over the teacher's work.
- Each type can be turned off per class. Resolved items stay 30 days.
- No sound, no browser push at first.

### DASH-71 Weekly email digest: optional, later, and without names
- Type: new feature | Priority: P3 | Effort: M | Depends on: DASH-34, owner's mailbox set-up
- **Recommendation: do not build it for the pilot.** File 11 plans no automatic email at first, and I agree.
- **Deliverability:** Hostinger states mail sent by scripts through its built-in mail is limited to 10 a minute and 100 a day, and is often marked as spam. A digest needs an authenticated mailbox (SMTP with SPF, DKIM and DMARC on the domain). School filters may still hold it.
- **Privacy:** email leaves our control, gets forwarded and sits for years. So **no student names, scores or skills**: "Room 12: 24 of 26 played, 1,940 questions. 3 students could use a look. Open Snow Day." Opt-in, one-click unsubscribe, sent only to staff.
- Sent by cron Monday 6-7 am class time in small batches.
- Students and their parents are never emailed. Owner email on "someone is waiting for approval" is the one message worth having early (one a day at most, no names).

## 8. Technical approach
### DASH-80 Stack
- Type: architecture | Priority: P0 | Effort: M | Depends on: PLAT-11, PLAT-14

| Option | For | Against |
|---|---|---|
| Server-rendered PHP + a little JS | Fast first paint, simple | The picker, bulk edit, undo, drawer and live strip become a pile of page scripts |
| **Preact + htm + signals as plain ES modules, no build step (recommended)** | About 3-4 KB compressed for the core (published figure; htm and signals add little, *unverified*); MIT; matches a repo with no Node toolchain; one language for builders | No compile-time checks: use JSDoc types and tests |
| Svelte or Vue with Vite | Pleasant, checked | Adds a build chain the project does not have |
| React + component kit | Familiar | Many times the weight, for a page that must open on the same Chromebooks |

- Lives in `teach/` beside the game on the same origin (`snowday.6uplabs.com/teach/`), sharing the session cookie. **Never loads three.js, voices or models.**
- **Budgets:** first load under 60 KB script, 25 KB CSS, two fonts; usable in 1.5 s on a school Chromebook on 5 Mbit/s; a cached visit under 0.5 s; the map with 30 × 16 cells under 50 ms to draw. Reports load as separate modules.
- Libraries copied into the repo with licence files. No CDN, no analytics, no third-party requests.
- **Skill names, codes and strands** come from the same catalog the game uses (`skills`, `skill_standards`), never typed twice.
- "See a question" loads the game's question modules on demand; file 08's move to standalone generators makes this clean.

### DASH-81 Charts: hand-written SVG and HTML tables
- Type: architecture | Priority: P0 | Effort: M | Depends on: DASH-46
- The reports need seven forms: tile, bar by day, line with gaps, stacked 100% bar, start-to-now, dots, sparkline. That is about 400 lines (*estimate*). The heat maps are real `<table>`s, which gives screen readers, copy-paste and print for free.
- Considered: uPlot (MIT, about 50 KB before compression, fast) draws to canvas, so labels, focus and print need rebuilding, and its strength is large series we do not have. Chart.js and ECharts are heavier with the same canvas issue.
- Shared behaviour in one place: tooltip on hover **and** focus, 2 px gaps between fills, direct labels, one axis per chart, "Show as table".

### DASH-82 Shared design tokens, calmer use
- Type: visual | Priority: P0 | Effort: S | Depends on: UI-10
- One `tokens.css` used by both: the inks, paper, line, go, stop and sun colours, spacing and fonts from file 03.
- **Differences:** Andika for all text (Fredoka only for the page title), body 16/24 (`teacher`), tables 14/20, radius 8-12, 1 px lines instead of 3 px ink outlines, flat buttons, no bounce, motion 120 ms or none, line icons instead of emoji.
- Checked contrast on white: ink 13.9, ink-soft 6.7, go 5.3, stop 5.7, miss 5.7. `line #C4D6EA` is 1.48, so it may divide rows but never be the only edge of a control: use `#8294B4` (3.07) for input borders.
- Light theme only at first.

### DASH-83 Accessibility
- Type: UX | Priority: P0 | Effort: M | Depends on: DASH-81
- Target WCAG 2.2 AA. Real headings, landmarks, tables with row and column headers, labelled controls, visible 2 px focus ring, no keyboard traps, focus returns after a drawer closes.
- The map is one tab stop with arrow keys inside; Enter opens. Cell text for screen readers: "Leo, Equivalent fractions, needs help, 5 of 14".
- Drag always has a button equal. Toasts are announced; Undo is reachable by keyboard and its time is extendable.
- Works at 200% zoom and in forced-colours mode (marks remain). Automated checks in CI plus one manual screen-reader pass per milestone.

### DASH-84 Safety of the page itself
- Type: architecture (security) | Priority: P0 | Effort: S | Depends on: PLAT-24, PLAT-70
- Every permission is checked on the server per class and student; hiding a button is never the control. Tests call each endpoint as student, pending, other class's teacher and viewer, and must be refused.
- Teacher laptops are left open in classrooms: after 20 minutes idle, names and results are covered until a click plus sign-in check; destructive and gift actions need a sign-in from the last 12 hours, owner actions the last 10 minutes.
- Strict content policy (own scripts only), names always escaped, `no-store` on all student data, nothing about students in local storage or URLs beyond opaque ids.
- Public repo: the demo class uses invented names and generated numbers only.

## 9. Build order
### DASH-90 Milestones
- Type: architecture | Priority: P0 | Effort: see table | Depends on: file 11's M0-M8

| # | Contents | Useful because | Needs (real data) | Effort |
|---|---|---|---|---|
| **T0 Fix now** | DASH-01, 05; CUR-01, CUR-02 | Today's screen tells the truth | none | S each |
| **T1 Get in** (with platform M1) | App shell, sign-in, pending page and code box, owner approval queue and codes, tokens | Adults can be approved | accounts | M-L |
| **T2 Pilot class** (with M3, M4) | Create class, code and Show big, joining lock, roster, rename, remove, class defaults incl. three grades, login cards, per-student three grades, last-seen "Now", raw count of questions today. Eyes up if ready | **A real class can run.** Replaces the PIN screen for signed-in play | enrollments, settings, `/sync` | L |
| **T3 Control** | Full set-all, overrides, bulk edit, undo, drawer, accessibility tab, picker with four states and presets, test-play | Different children get different work | fixed CUR-01, skill rules | L |
| **T4 First three reports** (with M5) | Activity, Mastery map, Student profile; filter bar, CSV, print | The heart of the request | full answer events; 1-2 weeks of play | L |
| **T5 Act on it** | Who needs me today, suggestions, bell, groups, skill detail | Data becomes teaching | error tags, skill graph | L |
| **T6 Tell others** | Standards, growth, one-page summary, compare | Data meetings and families | 4+ weeks of play, snapshots | M-L |
| **T7 Play side** (with M6, M7, M8) | Gifts, coins report, neighborhoods, drop in, live controls, events | Motivation and management | server wallet, lots, relay | L |
| **T8 Owner complete** | Usage, support view, content flags, health, announcements, data requests, audit viewer | Safe to widen beyond the pilot | all of it | L |

- **The answer log must start in T2 even though reports arrive in T4.** Events not recorded in January cannot be recovered. If only one piece of M5 can come forward, bring the event and the roll-ups.
- **Jan 4:** the school test is gated by sign-in (D18). The smallest honest pilot is T1 + T2 + event logging. If T2 is not solid, run the pilot with guest play rather than with a half-working roster (D9: quality first).
- Pilot questions to settle with a real teacher: can they set up a class in 5 minutes; do Today cards match who they would have named; are 50/70/85 the right lines; is 90 s right for "here now".
- Use the seed school from PLAT-90 (3 teachers, 6 classes, 150 students, 30 days) for building, plus three hand-made cases: first day, a child moved between grades, a class with one absent week.

### DASH-91 Tests
- Type: architecture | Priority: P1 | Effort: M | Depends on: PLAT-90
- Fixed answer lists with hand-worked scores and bands; roll-up equals raw recount; a day's totals agree across Activity, Profile and CSV; daylight-saving and Central-time classes; the same batch sent twice; late events; grade change mid-day; move mid-week. Screenshot tests at 1366×650, 820×1180 and 390×844.

### DASH-92 Retiring the in-game screen
- Type: architecture | Priority: P1 | Effort: S | Depends on: T2, T3
- Signed in to a class: the gear opens only device settings (sound, graphics, voice). The PIN and grade picker are gone.
- Guest play keeps today's screen, minus webhook and alerts, until guest play itself is reviewed.
- Every row of the settings table above needs a tick before the old screen is hidden for signed-in users.

## Bigger proposals: options and recommendation
| Choice | Options | Recommendation |
|---|---|---|
| Landing page | Roster / heat map / triage | **Triage.** The others describe; this one says what to do |
| Mastery number | All-time % (today) / last-14-day % / recency-weighted / learner model | **Recency-weighted now, learner model later** (DASH-31) |
| Override model | Copy settings to each child / sparse override | **Sparse**, so a class change still reaches everyone |
| Live updates | Constant polling / realtime / sync + realtime | **Sync first, realtime when it exists.** Teacher's Today refreshes every 30 s while visible, with 304 replies |
| PDF | Server engine / browser print | **Browser print** |
| Whiteboard replays | Now / later | **Later**, and only if Michael approves saving it |

## Things that are good and should be kept
- Skills grouped by strand with counts, plain names and codes together (`ui.js:2386-2425`).
- Marks beside colours in the accuracy list (★ ● ▲ ○, `ui.js:2613-2616`): this design keeps those marks.
- First-try-only scoring and per-day, per-skill totals in the class's own day (`save.js:357, 644-653`).
- Accessibility presets with clear one-line descriptions (`ui.js:2476-2484`); they move to the Support tab as they are.
- Alerts that name the child, skill and standard in one sentence, with CSV and print from the start.
- Tap-twice delete; the "no skills are on" warning.

## Open questions for Michael
1. **Coin gifts:** are 100 per gift and 200 per student per week good starting limits? (You can change them on the owner page.)
2. **Class goal events** count questions answered by everyone together. Is a shared goal welcome, given "no winners or losers"?
3. **One-page summary for families:** leave the question grade level off by default, since the page travels home with the child? (Recommended.)
4. **Saving children's whiteboard work** for teachers (also asked in file 07): the dashboard has a place for it, but it is not needed for any report here.

## What I could not check
- No real student data exists. Mastery lines, triage rules and suggestion thresholds are starting values; the simulation assumes a constant chance of success and independent answers, which real children do not have.
- Query times come from SQLite on this PC, with synthetic data. MariaDB on Hostinger must be timed on staging. Table sizes in MB use file 11's bytes-per-row estimates.
- No screen was built, so layouts, the 60 KB budget and the "five-minute" claims are untested. No teacher has seen them.
- Hostinger limits come from its help pages, read 2026-12-22 (hostinger.com/support: articles 6976044 plan limits, 11393648 PHP mail limits, 1583765 cron jobs; the mail, cron and scheduler facts came through search summaries). Your panel is the final word; the shortest cron interval was not stated.
- Sizes of Preact and uPlot are published or reported figures, not measured here. Chart.js and ECharts weights were not looked up.
- COPPA, FERPA and consent points are covered in file 11 (PLAT-80) and need a professional's check.
- Files 06 and 12 were not available: gift limits, coin sources, event types and live-control delivery must be matched to them.

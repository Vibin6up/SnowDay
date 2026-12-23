# Workstream P: Platform (accounts, server, teacher and owner dashboards, reports)

Sources: `11-platform-accounts-backend.md` (PLAT), `13-dashboards-reporting.md` (DASH), MP-31 and the "needs from other
areas" table of `12-multiplayer-neighborhoods.md`, the server parts of 06, 07 and 08. Decisions D1-D54 override all of them.

## Goal
- A child signs in once (Google, or three pictures) and finds the same character, coins and progress on any Chromebook.
- A teacher sets up a class in five minutes, sees in one glance who needs help today, and changes any child's work in
  one or two clicks. No child ever sees a question level.
- The owner approves adults, hands out codes and sees system health from one page.
- Every answer is recorded from the first pilot day, stored for a stated time, and deleted when promised.
- If the server or the school's Wi-Fi fails, children keep playing. The no-login game works throughout.

## How to read the sizes
"Agent-hours" are estimates of one agent's wall-clock time, including writing, running tests and fixing. They are not
human engineer-hours, and do not include review, owner waiting time or real-device testing. If another workstream
sized in human hours, convert before adding.

## The Jan 4 pilot slice (P-02 to P-15): what it is, and what it leaves out
**In:** accounts by Google or picture password, one owner-teacher, class code, joining, roster, class defaults with
three separate grades, per-student grades, cloud saves, every answer logged with roll-ups, deletion and backup.

**Left out on purpose:** teacher codes and approvals (the owner's own account is already an approved teacher, so the
first class does not need them; other adults land on a "waiting" page), reports, skill picker, coin gifts, server-priced
shop, founder gifts, neighborhoods, relay. **No VPS is needed for the pilot.**

| Order | Packages | Can run in parallel |
|---|---|---|
| 1 | P-02 environments and deploy, P-03 server skeleton, P-04 schema, P-14 privacy documents (drafts) | P-14 with everything; P-04 with P-03 |
| 2 | P-05 sign-in, P-06 classes, P-08 settings, P-09 cloud saves | P-06 and P-08 after P-05's session code; P-09 beside them |
| 3 | P-10 answer log, P-12 teacher app, P-13 three grades; then P-07 picture login; then P-11 game screens | first three together; P-07 needs P-12, and P-11 finishes after P-07 |
| 4 | P-15 safety gate and rehearsal on the 3 Chromebooks | last |

The build is about 18.5 agent-hours, and local work on it can start before any owner action. **Owner actions, above all the school's written approval, will decide the date, not
the build** (O-1 to O-9 below). If the gate in P-15 is not green on Jan 4, bring the improved guest game to class and
start accounts later: D9 puts quality before the date.

## Seams with the other workstream files (checked against the drafts in `plan/`)
| Topic | Who does what |
|---|---|
| Checks, release pipeline, page headers, subdomain, old-save hand-off | F-03, F-04, F-05 do the game side. P-02 and P-03 add the server's jobs to the same workflow |
| Save system and on-device queue | F-19 builds it (S1, needed early). P-09 builds the server side and joins them up |
| Answer record | L-09 builds the full client record. P-10 stores it, with a thin stand-in if L-09 is not ready |
| Alert webhook, PIN code, error reports | F-08, F-26 and F-27 change the game. P supplies the server side and the settings checklist |
| Names in code | `SD.Net` = sign-in and sync (this file). `SD.Live` = realtime play (M-01) |
| Founder scene, badge, hat | W's founder package. P-22 supplies the server claim |

**Needed by the pilot from outside this file:** F-03, F-04, F-05, F-07, F-19, and the coin-leak and CUR-01 fixes. Their hours are not in the 18.5.

## Work packages

### P-01 Fix today's alert and export bugs
- Stage: S0
- Covers: DASH-01, DASH-02; requirement C2. (DASH-05 and PLAT-03, the webhook, are done by F-08)
- What changes:
  - Resolve alerts by alert id, falling back to player + skill (`save.js:414-430`, `remediation.js:107-128`).
  - Prefix CSV cells that start with `=`, `+`, `-` or `@` with `'` (`ui.js:2636-2639`).
- Files touched: `js/core/remediation.js`, `js/core/save.js`, `js/core/ui.js`
- Depends on: nothing (land after F-08, which edits the same files)
- Size: 0.5 agent-hours, Sonnet
- Done when: two players with open alerts on one skill, one resolved: the other stays open; a player named `=1+1` exports as text.

### P-02 Environments, tests and deployment — PILOT SLICE
- Stage: S2
- Covers: PLAT-11, PLAT-90, PLAT-91, PLAT-92, PLAT-72 (repo side), PLAT-10, PLAT-15; D2, D14, D31
- What changes:
  - Install PHP 8.3, Composer and MariaDB on the dev PC (none is there now; Node is also missing). Local run is
    `php -S` with `server/dev-router.php`; a seeded fake sign-in works only when the environment is `local`.
  - Layout: `server/` (src, migrations, bin, tests, `config.example.php`), `teach/` (dashboard), API at `/api/v1/`.
  - Add to F-03's checks: PHP tests, and migrations from zero on MySQL 8 and MariaDB. Add to F-04's release: upload `server/`
    outside the web root, run migrations, check health. Same route, same approval click for production.
  - Catalogue export (items, prices, skills, reward table) runs in headless Chrome the way `tools/shot.py` does, so it
    does not need Node locally. Output `catalog.json` goes to the server.
  - `server/bin/seed.php`: the fake school of PLAT-90 plus DASH-90's three hand-made cases.
  - **The old address must not become a plain redirect:** saves belong to one web address and would be stranded. F-05 builds the hand-off.
- Files touched: new `server/`, `teach/`, `tools/export_catalog.py`; jobs in `.github/workflows/`
- Depends on: O-1, O-2, O-3, O-8; F-03, F-04, F-05
- Size: 1 agent-hour, Opus
- Done when: a push puts the game and a green `/api/v1/health` on staging; a planted fake secret fails the build.

### P-03 Server skeleton, flags and headers — PILOT SLICE
- Stage: S2
- Covers: PLAT-08, PLAT-14, PLAT-16 (rules), PLAT-60, PLAT-61 (bootstrap, health), PLAT-72, PLAT-74, PLAT-93, PLAT-94 (basic)
- What changes:
  - One front controller, small router, PDO with real prepared statements, one error format, one `Guard` for ownership
    checks used by every teacher call (PLAT-60, PLAT-70).
  - Config read from above the web root; the API answers a plain 503 if it is missing or inside the web root.
  - `/bootstrap` with `accounts_mode` off / optional / required. **If it fails or takes over 4 s the game is today's game.**
  - API and `/teach/` headers from PLAT-74 (F-04 does the game's own pages). In the content policy leave a slot for the relay host with both `https://` and `wss://` (file 12's request).
  - Table-based rate limits (PLAT-71), logs without names, emails, tokens or raw IP addresses, `/client-errors`.
- Files touched: `server/src/`, `api/index.php`, `api/.htaccess`
- Depends on: P-02
- Size: 1 agent-hour, Opus
- Done when: with the API stopped, the game plays exactly as now; header check passes on staging; the policy report
  lists no blocked item on `/teach/`.

### P-04 One reconciled database schema — PILOT SLICE
- Stage: S2
- Covers: PLAT-50, PLAT-52 to PLAT-58, PLAT-59 (sizes), DASH-50, DASH-52, MP-31 (schema side); D15, D20, D24, D27, D28, D32,
  D37, D38, D42-D44, D49, D51
- What changes: start from the SQL in PLAT-52 to PLAT-58, run it for real for the first time, and fold in:
  - **DASH-50's fixes:** `question_grade` in the key of `daily_skill_stats`; `daily_game_stats`; `skill_state` keyed by
    (user, skill, question grade) with the running mastery counters; `rapid_count`, `got_there`, `help_count`; the new
    `daily_student_stats` columns.
  - **Answer rows that can show the question later.** PLAT-58 keeps an item id but no text, and today's questions are
    random, so a "recent questions" list would be empty. Add `final_correct`, `timed_out`, `second_picked` (D26 records
    both tries), `error_tag2`, `workspace_ms`, a tools field, `rushed` and `no_answer` flags, contexts `santa` and `event` (L-09's list), and `answer_details (answer_id, local_day, question text, choices, right answer)`,
    purged with the raw row at 90 days.
  - **For decisions:** `classes.room_number` (D24, letters and digits, 8 long); founder flag on the profile (D38);
    ledger sources for today bonus, weekly bonus, mastery, Santa catch and Santa question (D51, D54); earn rate in
    `app_kv` (D37); gift `undone_*` fields.
  - `skill_standards` gets question grade in its key: one skill has different codes at different grades (L-workstream request).
  - **From MP-31:** default people-present cap **10**, not 12; lots limited to what the map can hold (10 today).
  - Tables whose features come later (`weekly_skill_snapshot`, `weekly_error_stats`, `student_live`, `level_history`,
    `student_groups`, `skill_presets`, `keep_apart`, `class_live`, `staff_prefs`, `announcements`, `content_flags`,
    `blocked_items`, `daily_class_stats`, `student_gifts`, `house_stickers`, `saved_work`, neighborhoods, matches) are
    **written down in one schema document now** and created by the migration of the package that first uses them.
    `student_live` is needed in the pilot.
  - No column ever holds a student's email address (D32); a database check enforces it for student rows.
- Files touched: `server/migrations/0001_init.sql`, `server/SCHEMA.md`
- Depends on: P-02; O-1 for the real database version
- Size: 1.5 agent-hours, Fable
- Done when: migrations run from zero on both database engines; the seed loads; a day with a mid-day grade change
  gives two separate roll-up rows; an insert of a student with an email is refused.

### P-05 Google sign-in, sessions, roles and names — PILOT SLICE
- Stage: S2
- Covers: PLAT-07 (with F-07), PLAT-20 to PLAT-24, PLAT-30, PLAT-31, PLAT-51, PLAT-04 (names), PLAT-61; D4, D10, D32; C1
- What changes:
  - The checks of PLAT-21 in that order (signature, audience, issuer, expiry, one-time nonce, verified email, trusted
    domain), Google's button only, scopes `openid email profile`.
  - Opaque cookie sessions, CSRF header and origin check, lifetimes of PLAT-24. Nothing about Google is kept in the browser.
  - Roles: owner by private config, then pinned to that Google id; a trusted domain containing "student" → student (D87); everyone else is
    asked "teacher, parent, or here to play?". "No" → a player account that stores identity only until a class code (D10).
  - Pending adults see one page with the exact message of C1. Teacher codes and approval arrive in P-16.
  - Display name = first name + last initial, filtered; "Frosty Fox" style name when Google gives nothing usable.
  - **Pilot fence:** while the privacy pack is unfinished, production accepts new student accounts only from the pilot
    school's domain (a domain rule kept in the database, never in the repo). Others see guest play. D33's solo play with
    cloud saves then opens to all school domains by removing the rule.
  - **(D87)** A trusted (Google-vouched) domain that CONTAINS "student" or "students" in any position means student, never for public mail. The owner types any other school domain himself; none is in code. While new student sign-up is `pilot`, only owner-entered domains make new student accounts.
  - **(D82)** The second owner of the Google project is the owner's own personal account; he adds it himself and it is written in no file.
- Files touched: `server/src/Auth/`, `server/tests/auth/`
- Depends on: P-03, P-04, O-4
- Size: 1.5 agent-hours, Opus
- Done when: tests pass for a forged, expired, replayed and wrong-audience token and for each sign-in branch; a student
  session gets 403 from every teacher and owner call.

### P-06 Classes, codes, joining and roster (server) — PILOT SLICE
- Stage: S2
- Covers: PLAT-32, PLAT-33, PLAT-40, PLAT-41 (create, lock, new code, remove, archive), PLAT-53, PLAT-62 and PLAT-63 (class part);
  D10, D11, D24, D33
- What changes:
  - Up to 10 active classes per teacher, counted under a lock; codes `XXX-XXX` from the 20 safe characters.
  - Join table of PLAT-33: same reply for wrong and archived codes, school lock, full, locked, approve-first, removed.
  - A second code moves the student after a confirm that names both classes (D11).
  - Student grade: chosen once if class-less, then never changeable by the student; a class replaces it.
  - Teacher actions: rename a student, remove and re-admit, lock joining, new code, room number.
  - **(D94)** A child's first class-code entry shows the class's name and asks "Join …'s class?" before joining. A valid code reveals only that name; a wrong one reveals nothing; guess limits apply.
- Files touched: `server/src/Classes/`
- Depends on: P-05
- Size: 1 agent-hour, Opus
- Done when: a test for every row of the PLAT-33 table passes; two simultaneous "create class" calls at 9 classes
  leave exactly 10.

### P-07 Picture-password login and login cards — PILOT SLICE
- Stage: S2
- Covers: PLAT-25, DASH-10 (cards, paste a list), PLAT-61 (roster calls); D3, D50
- What changes:
  - Teacher pastes names ("Rivera, Maya" becomes "Maya R."), each child gets three or four pictures (D79) of twelve. The teacher can
    see and reset them (D50) and print eight cards to a page in clear black and white.
  - Child: class code → tap your name → tap their pictures. Five wrong tries lock that child until the teacher resets.
  - The name list is reachable **before** sign-in by anyone holding a valid class code. So this call gets its own guess limits
    per device and per network, works only for classes with picture login on, and shows names without results or grades.
  - In the pilot slice because the district's Google setting may not be changed by Jan 4 (PLAT-23). It bypasses the Google
    setting only: **it does not replace the school's approval (O-7).** Printed QR badges follow in P-19.
  - **(D79)** The teacher chooses 3 or 4 pictures per class (default 3).
  - **(D89)** Every child has a picture login and card, including children who joined with Google. A class set to picture login still accepts Google sign-in. Tying Google to a child is P-49.
- Files touched: `server/src/Auth/Roster.php`, `teach/` print sheet, picture art from the game's own set
- Depends on: P-06, P-12
- Size: 1 agent-hour, Opus
- Done when: a printed card signs a child in on a fresh Chromebook in under 30 seconds; the sixth wrong try is refused; an
  old card stops working the moment it is reset.

### P-08 Settings that follow the class and the child (server) — PILOT SLICE
- Stage: S2
- Covers: PLAT-05, PLAT-55, PLAT-62 (config), PLAT-63 (settings), PLAT-67 item 8; D24, D27, D37, D44, D45, D51; C2
- What changes:
  - Order: child's own setting → class → site default, resolved on the server; the browser gets one flat result.
  - Implement the "Every setting" table of file 13 as one server list with name, type, scope and who may change it.
    Unknown keys are refused. New keys: Santa on/off (default on), student gifts (default on, D93), porch jingles, town
    snowballs, emotes, allowed helper tools, save workspace work, social on / quiet / solo.
  - Three separate grades: looks like, math questions, reading questions.
  - "Set all" writes the class value and leaves children's own settings alone unless told to clear them; the reply counts both.
  - Graphics and voice choice stay on the device; sound settings follow the child (D82).
  - **(D93)** Student gifts default to **on**; the teacher can turn them off.
  - **(D82)** A child's music volume, voice volume and voice speed are saved to the account and follow the child.
  - **(D81, D85)** Question grade may be K; a level lock per child and subject is a setting.
- Files touched: `server/src/Settings/`, `server/config/settings.php`
- Depends on: P-04, P-06
- Size: 1 agent-hour, Opus
- Done when: appearance 5 / reading 2 / math 4 for one child comes back exactly so while classmates keep 5/5/5; a class change
  reaches a playing browser at its next sync.

### P-09 Cloud saves and the sync client — PILOT SLICE
- Stage: S2
- Covers: PLAT-54, PLAT-62 (save), PLAT-65, PLAT-66, PLAT-68 items 1-2, PLAT-16 rules 1-3, ARCH-04 (account part); C1
- What changes:
  - `SD.Net` (sign-in, sync, config) on top of F-19's stores and queue, plus the server's `/sync`, save and catalogue checks.
  - Things that happen (answers, games, coins, purchases) are events with ids, written to an on-device queue before the
    result shows, sent every 30 s and at each game end. Things chosen (look, porch) are small sections; last save wins.
  - `SD.save` keeps its function names (F-19's adapter). Guest play still uses today's store.
  - Coins in the pilot run in **shadow**: the game shows its own number, the server keeps a ledger from the same events and a
    new device loads the server's balance. Purchases are events too, so the shop code need not change yet.
  - Sign-out sends the queue, then clears the child's data from the device; "Not you? Switch player" is always visible.
  - Play continues offline from the last snapshot; a queue is only ever sent under the account that made it.
- Files touched: new `js/core/net.js`; `js/main.js`; `server/src/Sync/`
- Depends on: P-04, P-05, **F-19** (agree the event shape first). The coin-leak fixes of the economy workstream (Santa, sled, skating, studio) should ship first,
  so no child sees income drop after getting an account
- Size: 2.5 agent-hours, Fable
- Done when: the same batch sent ten times changes totals once; Wi-Fi off for 10 minutes loses nothing; two browsers on one
  account end with the sum of both; two children on one Chromebook never mix.

### P-10 Answer logging from day one — PILOT SLICE
- Stage: S2
- Covers: PLAT-58, DASH-51, DASH-31 (counters), DASH-50 items 4 and 6; QUX-04, QUX-17, CUR-08, WB-15 (receiving side); D26
- What changes:
  - If L-09 has landed, connect it to the sync. If not, `Q.record` (`questions.js:197`) becomes a shim that emits an event in L-09's format: skill, question grade, question text,
    choices, picked answer, right answer, tries, time, game, context, read-aloud, whiteboard used, rushed. The question card
    (`questions.js:424, 452`) and the in-world games pass the picked answer. Fields nobody can fill yet are sent empty.
  - One event format for both plans: file 07's fields, sent through file 11's sync. No second `/api/events` address and no
    `sendBeacon`, which cannot carry the security header.
  - Rushed answers are stored and counted separately, not dropped. Refresher practice answers are logged too.
  - Roll-ups by child, day, skill and question grade, and by game, are written in the same transaction. Mastery counters
    (DASH-31's 0.93 rule) also run from day one, although no screen shows them yet.
  - **Raw answers go after 90 days (D34).** For the pilot that means from about April 4, 2027, so any backfill from
    raw answers must happen before then.
  - Upload can be switched off by a flag; events then wait on the device.
- Files touched: `js/core/questions.js`, `js/games/{sled,delivery,cocoa,fishing,skating,bakery}.js`, `js/core/remediation.js`,
  `server/src/Answers/`
- Depends on: P-09; L-09 (or its agreed field list). Hints, mistake tags and item ids fill in later without a format change
- Size: 1.5 agent-hours, Opus
- Done when: 50 scripted questions across the card and every in-world game give 50 rows, the roll-ups equal a recount, and a
  row shows the question, the choice picked and the right answer.

### P-11 Sign-in, class code and account screens in the game — PILOT SLICE
- Stage: S2
- Covers: PLAT-22, PLAT-23 (in-game help), PLAT-32, PLAT-33 (child's view), PLAT-68 items 4-5, PLAT-84 (what is stored); D10, D11, D33, D36
- What changes:
  - Title screen: Google button, "I have a class code", and the guest grid while guest play is on. When signed in: your
    kid, your name, "Not you?".
  - Code pad with only the 20 allowed keys, spoken; join by link `?join=`; picture pad with spoken picture names.
  - If Google's window closes without signing in: "Your school may need to allow Snow Day. Show this to your teacher", with the
    class-code way in beside it.
  - Accounts skip the name tab; class members skip the grade question; no PIN screen or grade picker while signed in.
  - Before the button, one line says what is saved, with a Privacy link. All screens fit 1366x600 and work by keyboard, touch and
    switch scanning.
  - **(D94)** First class-code entry asks "Join …'s class?" with the class's name.
  - **(D80)** Tell pilot children up front, in the game, that coins and items start fresh when the game opens wider (the look stays; badge and hat are given).
  - **(D89)** A picture-login child can add Google sign-in from their own signed-in session (button built with P-49).
- Files touched: new `js/core/account_ui.js`; `js/core/ui.js`, `js/main.js`, `index.html`, `css/`
- Depends on: P-05 to P-09. The UI redesign restyles these screens later
- Size: 1.5 agent-hours, Opus
- Done when: `tools/shot.py` runs show each branch of PLAT-31 and PLAT-33 at 1366x600; no student screen contains a question
  grade or standard code.

### P-12 Teacher web app, first version — PILOT SLICE
- Stage: S2
- Covers: DASH-06, DASH-10, DASH-11 (basic columns), DASH-12 (defaults), DASH-80, DASH-82, DASH-83 (baseline), DASH-84, PLAT-63 (class part);
  D4, D24; C2
- What changes:
  - A light app at `/teach/` on the same address: Preact + htm copied into the repo, no 3D, no outside requests, under 60 KB of script.
  - Three-step start: name and grade → show the code → students appear as they join. "Show big" for the projector with a QR code
    and a count, no names.
  - Roster: name, here now, questions today, Grade Level, Math grade, ELA grade (D76), coins. Rename, remove, undo.
  - Class defaults panel, plus the three grades per child with a ◆ mark where a child differs from the class.
  - "Here now" comes from the last sync (`student_live`) and says so; it is not live tracking.
  - Hide-names button; names covered after 20 idle minutes; no student data kept in the browser.
  - The owner gets the same class pages ("My classes").
  - **(D76)** Wording: "Grade Level" with hover help "Affects player appearance"; the two question grades sit under the headings "Math" and "ELA" (never "Reading"), in the private panel.
- Files touched: `teach/`, shared `css/tokens.css`
- Depends on: P-05, P-06, P-08. Uses the design tokens (UI-10) when they exist; until then its own copy of file 03's values
- Size: 2 agent-hours, Opus (Fable for a layout pass)
- Done when: someone new to it creates a class and projects the code in under 5 minutes; keyboard-only use works; first load
  is inside the size budget.

### P-13 The hidden question level inside the game — PILOT SLICE
- Stage: S2
- Covers: DASH-04, CUR-09, QUX-18, UI-37 (account part); C2, D7
- What changes:
  - `Q.grade()` takes a subject and uses the question grade. Everything else (size, chip, coins or dollars, star count, card
    style, speed in sled and delivery) uses the appearance grade.
  - With both subjects on, pick the subject first, then its grade. `cocoa.js:884` stops passing its own grade.
  - Refresher lessons drop the standard code and grade band; the pill at the top shows the appearance grade only.
- Files touched: `js/core/questions.js`, `js/core/currency.js`, `js/core/games.js`, `js/core/remediation.js`, `js/games/{cocoa,sled,delivery}.js`
- Depends on: P-08; CUR-01 (switched-off skills leaking) from the learning workstream should land in S0
- Size: 0.75 agent-hours, Opus
- Done when: screenshots of appearance 5 with 2/4 questions and of 5/5/5 differ only in the question itself, in every game.

### P-14 Privacy pages and school paperwork, drafts — PILOT SLICE
- Stage: S2
- Covers: PLAT-23 (IT sheet), PLAT-80, PLAT-81, PLAT-85 items 1-6; D32, D34
- What changes:
  - Drafts for Michael: privacy policy, terms, retention policy, security program, data list, IT admin sheet, and a one-page
    request letter to the school. All say exactly what the build does, including question text and picture passwords.
  - Each states "draft, not legal advice" to Michael until he or the district's reviewer accepts it.
  - Public pages at stable addresses, because Google's form asks for them. A `privacy@` address placeholder; the real one is
    added on the server, not in the repo.
  - **(D79)** Teachers and parents are both in the pilot: the parent wording is checked before parent approval is switched on.
  - **(D80)** The contact is a dedicated privacy address on the project's domain (a marked blank until the owner creates it). The pilot hand-out says the pilot coins and items will reset.
- Files touched: `legal/` page templates, `teach/` footer, title-screen link
- Depends on: P-04 for the exact data list; O-6, O-7
- Size: 0.75 agent-hours, Opus
- Done when: every stored column maps to a line in the data list and the reverse; Michael has approved the text.

### P-15 Pilot safety gate and rehearsal — PILOT SLICE
- Stage: S2
- Covers: PLAT-16 rule 8 (small), PLAT-70, PLAT-71, PLAT-73, PLAT-82 (script), PLAT-83 (nightly jobs), DASH-84 tests, DASH-91 (first tests); D18, D34
- What changes:
  - A test that calls every address as guest, student, pending adult, another teacher and viewer, and expects refusal.
  - Owner-run scripts to export and to delete one student or one class; nightly jobs for sessions, 90-day answers and expired
    accounts; nightly backup and one real restore onto staging.
  - Load test: 60 fake students for 10 minutes on staging, within PLAT-16's time budgets.
  - Rehearsal on the 3 Chromebooks at home: Google sign-in, picture card, two children on one device, Wi-Fi off and on, lid closed.
  - Go / no-go list on one page. **Any "no" on deletion, backup or the refusal test means guest play that day.**
  - **(D79, D80)** The go / no-go list adds: parent wording checked (before parent approval is on), the signed-in game on its own subdomain with the public game untouched, and pilot families and teachers told about the later reset. School approval is not needed for the owner's district (D62).
- Files touched: `server/tests/`, `server/bin/`, `server/RUNBOOK.md`
- Depends on: P-02 to P-14; O-1 to O-9 (O-5 only if students use Google)
- Size: 1.5 agent-hours, Opus; a separate agent reviews security
- Done when: every line of the go / no-go list has evidence beside it.

---

### P-16 Approving adults: teacher codes and the owner page
- Stage: S2
- Covers: PLAT-34, PLAT-35, PLAT-64, DASH-07, DASH-60, DASH-61; C1
- What changes:
  - Teacher code box and waiting page; codes single- or multi-use, expiring, optionally tied to an address or domain, shown once.
  - Owner page: waiting list with Approve / Deny, find an account, set role, suspend, sign out everywhere, pre-set a role for an
    address (stored as a fingerprint), domain rules.
  - Role changes and codes need a Google sign-in from the last 10 minutes. No screen can create or demote an owner.
  - Parents can be approved only once the parent-consent wording has been checked (PLAT-80).
  - **(D79)** Parents are in the pilot: `parent_approval` is an owner switch, on only after the parent wording is checked.
  - **(D87)** The owner types school domains by hand; the generic "contains student" rule works beside them. The page uses plain words (never "rule", "flag" or "fence").
  - **(D88)** The owner can enter a staff domain whose adults become teachers at once: exact domain only, never sub-domains; student endings win; school Workspace domains only; logged and listed as "joined automatically" with one-tap suspend; removing it keeps those already in.
  - **(D94)** When a teachers-and-staff ending is added, adults from it who were already waiting and said "teacher" are approved too, after the owner sees the list and confirms. Parents and denied people stay as they are.
  - **(D80)** The owner may open any teacher's class to help and change things there; every visit and change is logged and shown to that teacher with the reason.
- Files touched: `server/src/Owner/`, `teach/owner/`
- Depends on: P-05, P-12
- Size: 1.5 agent-hours, Opus
- Done when: a second adult goes from "waiting" to a working class by code and by approval; reused, expired and wrong codes all give one message.

### P-17 Full control per student, set-all, bulk edit and undo
- Stage: S2
- Covers: DASH-11 (all), DASH-12, "Every setting" table of file 13, PLAT-63 `students/bulk`, D27; C2
- What changes:
  - The class-defaults bar; saving says how many children change and who keeps their own setting.
  - Student side panel: Overview, Settings, Skills, Support, Log. Reset one setting or all.
  - Tick several children: Set, Skills, Move, Gift, Reset, in one transaction; 10-second Undo on every change.
  - Accessibility per child, kept off projectable screens and out of bulk exports. Helper tools limited per class or child (D27).
  - **(D76)** Uses the labels "Grade Level" ("Affects player appearance"), "Math" and "ELA".
  - **(D81)** A lock on each child's question level, per subject, and a mark when the game has moved a level.
  - **(D85)** Math and ELA question grades offer K.
- Files touched: `teach/students/`, `server/src/Settings/`
- Depends on: P-12, P-08
- Size: 2 agent-hours, Opus
- Done when: every row of the settings table can be set in the app and is seen to act in the game; Undo restores exact earlier values.

### P-18 Skills and standards picker
- Stage: S2
- Covers: DASH-20, DASH-21, CUR-20; D5; C2 (standards-level control)
- What changes:
  - Math and reading separately, each opening at that child's or class's question grade; auto / focus / review / off per skill.
  - Presets, focus with an end date, copy from another class, search by word or code, "See a question".
  - Blocks "everything off"; says plainly which standards the game does not cover.
  - The question picker obeys focus and review in a simple weighted form now; the full learner model comes later.
- Files touched: `teach/skills/`, `js/core/questions.js`, `server/src/Settings/`
- Depends on: CUR-01 and CUR-02 fixed (learning workstream), P-17
- Size: 2 agent-hours, Opus
- Done when: with only one skill on, 100 questions in every game are all that skill; a common change takes under a minute.

### P-19 Class life: co-teachers, moving, archiving, badges
- Stage: S2
- Covers: PLAT-33 (school change), PLAT-41 (rest), PLAT-25 (QR badge), PLAT-83 (July 31); D11, D34
- What changes: co-teacher and viewer invites; transfer; move a child between own classes; archive, restore for 30 days, delete;
  June reminder and July 31 auto-archive unless kept; year-end export offered first; optional QR badges on login cards.
- Files touched: `server/src/Classes/`, `teach/setup/`
- Depends on: P-12, P-07
- Size: 1 agent-hour, Opus
- Done when: a clock-shifted test walks a class through June, July 31 and August 30 and only the promised data remains.

### P-20 Server-held coins and shop
- Stage: S2
- Covers: PLAT-02, PLAT-56, PLAT-62 (purchase), PLAT-68 item 2, PLAT-70 (coin rows), ECO-23 (server part); D37, D49, D51, D53, D54
- What changes:
  - After about two weeks of clean shadow running, switch `wallet_authority` to `server`: the game reports what happened and the
    server works out the coins from the economy workstream's one reward table.
  - Prices, ownership and badge requirements (house ladder steps) are checked on the server; the shop says "needs the internet" when offline.
  - Earn rate is one server number (D37). Today, weekly and mastery bonuses are worked out by the server, never claimed.
  - Santa: 5 for catching him, 20 for a right bonus answer, refused if under 10 minutes since the last one (D51). This replaces
    PLAT-56's 25-coin line and ECO-01's two-a-day limit.
  - Owner-only coin adjustment replaces the cheat word for testing.
- Files touched: `server/src/Wallet/`, `js/core/save.js`, shop calls in `js/core/ui.js` and `js/core/town.js`
- Depends on: P-09 in shadow for two weeks; final reward table from the economy workstream
- Size: 2 agent-hours, Fable
- Done when: editing coins in the browser console changes nothing after a sync; a replayed purchase buys once; shadow differences
  are under 1% before the switch.

### P-21 Coin gifts from the teacher
- Stage: S2
- Covers: DASH-13, PLAT-56 (gifts), DASH-50 item 9; D43; C2
- What changes:
  - Class, ticked group or one child; buttons 5 / 10 / 25 / 50; preset reasons the child sees; private note for the log.
  - When a gift would bring a child to 100 or more that week, a popup says 200 a week is the maximum and that it resets
    Saturday night. **200 per child per week, all staff together, is a constant in server code**, not an owner setting.
  - The week starts at Sunday 00:00 in the class's time zone. Counted under a lock, so two teachers cannot pass it together.
  - A class gift that would push someone over gives that child only what is left, and shows this before sending.
  - Undo for 24 hours takes back unspent coins only, and frees that much of the week's allowance. No "take coins away" button.
- Files touched: `server/src/Wallet/Gifts.php`, `teach/gifts/`; gift notice in the game
- Depends on: P-20, P-17
- Size: 1 agent-hour, Opus
- Done when: tests at 95, 100, 195, 200 and 201 coins, across Saturday midnight, and with two simultaneous gifts all hold the limit.

### P-22 Claiming an old player: look, founder badge and hat
- Stage: S2
- Covers: PLAT-67, PLAT-06; D38
- What changes:
  - F-05 has already brought old players to the new address and marked them `legacy`. This package lets an account claim one.
  - After sign-in: "Is one of these you?" Only the **look** carries over (D38). Coins, bought items and goals start fresh;
    bought clothing in the look falls back to a free piece.
  - Claiming gives the badge (never shareable) and the founder hat, once per old player and once per account. It works even if
    the account already has a save, so pilot children do not miss it.
  - The welcome scene and firework are in the world workstream, the hat model in the character workstream; hat sharing is P-47.
- Files touched: `js/core/account_ui.js`, `server/src/Import/`
- Depends on: P-11, F-05
- Size: 1 agent-hour, Opus
- Done when: a save made at the old address gives the look, badge and hat at the new one; a second claim is refused.

### P-23 Test-play and demo class
- Stage: S2
- Covers: DASH-16, DASH-06 (demo), PLAT-30 (staff profile); C2
- What changes: play as any mix of grades, skills and supports in a sandbox; "Try Maya's settings" copies settings only; a thin
  adult-only bar shows the hidden level; a demo class of invented names. Nothing is recorded in a class.
- Files touched: `teach/testplay/`, `js/core/account_ui.js`
- Depends on: P-17, P-13
- Size: 1 agent-hour, Opus
- Done when: 20 test-play answers leave every class total unchanged.

### P-24 Retire the PIN and the in-game teacher screen
- Stage: S2
- Covers: DASH-92 (checklist), PLAT-01 and PLAT-06 with F-26, which makes the code change
- What changes: walk every row of file 13's settings table, prove its new home works, fix gaps, import a teacher's old device
  settings into their first class, then give F-26 the go-ahead. Until then the old screen stays for guest play.
- Files touched: `teach/`, `server/src/Settings/`
- Depends on: P-17, P-18; F-26 follows it
- Size: 0.5 agent-hours, Sonnet
- Done when: each row of the settings table is ticked with a screenshot.

### P-25 Report numbers and mastery
- Stage: S2
- Covers: DASH-30, DASH-31 (version 1), DASH-32, DASH-52, PLAT-58 (queries), PLAT-59, PLAT-63 (reports), DASH-50 items 3-7, DASH-91
- What changes:
  - One written definition per number, used by every page and export.
  - Bands needs help / getting there / on track / mastered, with counts instead of percentages under 5 answers.
  - Report calls: matrix, today, daily, by skill, one student, answers, CSV. Weekly snapshot, weekly mix-ups and class-day jobs.
  - Fixed answer lists with hand-worked results, including clock changes, Central time, late answers and mid-day grade changes.
- Files touched: `server/src/Reports/`, `server/bin/cron.php`, `server/tests/reports/`
- Depends on: P-10
- Size: 1.5 agent-hours, Fable
- Done when: hand-worked cases match; each report answers in under 300 ms (95th percentile) on staging with a 500-student year.

### P-26 Report look, filters, print and export
- Stage: S2
- Covers: DASH-33, DASH-46, DASH-81, DASH-82, DASH-83, DASH-02 (server CSV)
- What changes: one filter bar kept in the page address; seven small hand-drawn chart types; orange-to-blue bands that always carry a
  mark too; "Show as table"; clean printing; CSV; honest empty and first-day pages.
- Files touched: `teach/charts/`, `teach/filters/`, `teach/print.css`
- Depends on: P-12, P-25
- Size: 1.5 agent-hours, Fable (visual judgement)
- Done when: contrast and colour-vision checks pass; every chart works by keyboard; a printed page is readable in grey.

### P-27 Activity report and mastery map
- Stage: S2
- Covers: DASH-35, DASH-39; C2
- What changes: who played, how much, by day and by game; right out of total by skill by day for the class; students-by-skills map
  with sorting and click-through; select cells to make a group (group page in P-33).
- Files touched: `teach/reports/`
- Depends on: P-25, P-26
- Size: 1.5 agent-hours, Opus
- Done when: 30 students by 16 skills draws in under 50 ms on a Chromebook and fits 1366 wide; totals match the CSV.

### P-28 Student profile
- Stage: S2
- Covers: DASH-36, DASH-03; C2
- What changes: three plain sentences, tiles, questions and first-try charts, **skill by day with totals** (the view Michael
  described), level history, how they work, play and coins, recent questions with the answer chosen; private teacher notes last.
- Files touched: `teach/student/`
- Depends on: P-25, P-26, P-10
- Size: 1.5 agent-hours, Opus
- Done when: every number for a seeded child equals a hand count; both tries show for retried questions.

### P-29 Privacy tools and district pack
- Stage: S2
- Covers: PLAT-82, PLAT-83 (all), PLAT-84, PLAT-85 items 7-13, DASH-65, PLAT-70 (scan), PLAT-73 (drill)
- What changes: export and delete buttons for teachers (their class) and owner; request list with due dates; readable, append-only history of
  who changed what; anonymous totals (cells under 10 students dropped); drafts of the district agreement pack, parent notice, breach plan and
  subprocessor list; security scan and full load test at 500 students.
- Files touched: `server/src/Privacy/`, `teach/owner/requests/`, `legal/`
- Depends on: P-15, P-16, P-25; O-12
- Size: 2 agent-hours, Opus
- Done when: a deleted student is found in no table; retention jobs prove themselves on a clock-shifted copy.
  **Must finish before any use beyond the pilot classes.**

### P-30 Owner health, usage and class support
- Stage: S2
- Covers: PLAT-94, PLAT-35, DASH-45, DASH-62, DASH-64, PLAT-13; D18, D37
- What changes: green / amber / red health page (database size, nightly jobs, sync errors, last backup), device speed tiers from Chromebooks,
  weekly usage as counts, quiet classes, site defaults and flags, announcements to teachers, and a reasoned, logged 60-minute
  support view, in which the owner may change things (D80), that the teacher can see happened.
  - **(D80)** The owner's support view may also **change** things in the teacher's class. Every visit and change is logged and shown to that teacher with the reason.
- Files touched: `teach/owner/`, `server/src/Owner/`
- Depends on: P-16, F-27 (reports sent by the game)
- Size: 1.5 agent-hours, Opus
- Done when: stopping the nightly job on staging turns the page red; a support visit appears in the teacher's class history.

---

### P-31 "Who needs me today" and the bell
- Stage: S4
- Covers: DASH-34, DASH-70, CUR-14 (alert side)
- What changes: the teacher's landing page: up to 7 sentence cards with evidence and one action, by DASH-34's rules; good news line; a bell for
  events (joined, card locked, name needs a look).
- Files touched: `teach/today/`, `server/src/Reports/Triage.php`
- Depends on: P-25, P-27; at least 2 weeks of pilot data to tune
- Size: 1.5 agent-hours, Fable
- Done when: on seeded cases the cards match the expected children; a teacher agrees with most cards in a real week.

### P-32 Level suggestions
- Stage: S4
- Covers: DASH-22, PLAT-58 (`level_suggestions`), DASH-50 item 10 (level history); D7
- What changes: "looks ready for grade 5 math" and "needs support" cards with Move / Not yet / Look closer; for a locked child nothing changes until the teacher clicks; "Not yet" hides it for 14 days; prerequisite hints in the picker; the child is told nothing.
  - **(D81)** The game may already move a child's level by itself, across grades too: the card tells the teacher what moved, offers Undo and Lock, and suggests (not applies) changes for locked children. Reports show every move.
- Files touched: `server/src/Reports/Suggest.php`, `teach/today/`, `teach/skills/`
- Depends on: P-25; skill graph from the learning workstream
- Size: 1 agent-hour, Opus
- Done when: accepting changes one subject for one child, is logged, and can be undone.

### P-33 Skill detail and small groups
- Stage: S4
- Covers: DASH-37, DASH-42, DASH-50 items 7 and 10
- What changes: who struggles with a skill and which wrong answers they pick; suggested groups of 3-6 with the reason shown; "focus this group until
  Friday"; "keep apart" pairs respected; a report back after two weeks.
- Files touched: `teach/reports/skill/`, `teach/groups/`, `server/src/Reports/`
- Depends on: P-27, P-18; error tags from the learning workstream (before then, the raw wrong answers show)
- Size: 1.5 agent-hours, Opus
- Done when: the four-step grouping rule reproduces a hand-worked example.

### P-34 Standards, growth and comparing classes
- Stage: S4
- Covers: DASH-38, DASH-40, DASH-44, PLAT-58 (`skill_standards`); D5
- What changes: grade-level report by Indiana standard with uncovered standards in grey; start-to-now growth that stays quiet when the change is
  within chance; own classes side by side, per student. A standards-version field keeps the 2026 codes a data change.
- Files touched: `teach/reports/`
- Depends on: P-25, P-26, CUR-02; 4+ weeks of play
- Size: 1.5 agent-hours, Opus
- Done when: a standard with an unpractised skill is never shown as mastered.

### P-35 One-page family summary
- Stage: S4
- Covers: DASH-41
- What changes: one printable page per child in plain words: going well, working on, one thing to try at home, teacher comment. No levels, codes,
  percentages or coins unless the teacher ticks the grade level on. Whole class in one print.
  - **(D94, D76)** The family page leaves out the grade level of the child's questions unless the teacher shares it.
- Files touched: `teach/print/`
- Depends on: P-28
- Size: 0.75 agent-hours, Sonnet
- Done when: 26 pages print from one click, one child each.

### P-36 Play and learning report
- Stage: S4
- Covers: DASH-43
- What changes: play time against questions, one dot per child; coins by source; a gentle flag for much play and few questions.
- Files touched: `teach/reports/play/`
- Depends on: P-20, P-25
- Size: 0.75 agent-hours, Opus
- Done when: coin sources add up to the ledger for every seeded child.

### P-37 Server side of the learner model
- Stage: S4
- Covers: PLAT-54 (`skill_state`), DASH-31 (version 2), CUR-05 (storage), D7, D47
- What changes: store level, state and next review date; the server re-checks the client's sums; mastery switches to "expected score on grade-level
  questions", with the switch date marked and never one line across it; item ids of the fixed bank replace stored question text.
- Files touched: `server/src/Learner/`, `teach/charts/`
- Depends on: learner model and bank from the learning workstream; P-25
- Size: 1 agent-hour, Fable
- Done when: client and server agree on 10,000 simulated answers.

### P-38 Saved workspace work
- Stage: S4
- Covers: file 07 B4, DASH-50; D28
- What changes: a compact drawing (6 KB at most) kept for missed math questions plus a small sample of right ones, for 30 days, shown as a still
  picture beside the question. Teacher only, class switch, included in export and delete.
- Files touched: `server/src/Work/`, `teach/student/`
- Depends on: the new workspace (whiteboard workstream), P-28, an updated privacy page (P-14)
- Size: 1 agent-hour, Opus
- Done when: a 31-day-old drawing is gone and no other student can fetch one.

### P-39 Question flags
- Stage: S4
- Covers: DASH-63; D8
- What changes: one list of doubtful questions (reviewers disagreed, teacher reported, odd results); Looks fine, Pull now, Rewrite. "Pull now" reaches
  every game at its next sync.
- Files touched: `teach/owner/flags/`, `server/src/Flags/`, `js/core/questions.js`
- Depends on: fixed bank with item ids; P-30
- Size: 1 agent-hour, Opus
- Done when: a pulled item is never served after the next sync.

### P-40 Dashboard on tablet and phone
- Stage: S4
- Covers: DASH-47, DASH-83 (full pass)
- What changes: Today page complete on a phone for walking the room; roster as cards; "Move to…" instead of dragging; screen-reader pass.
- Files touched: `teach/`
- Depends on: P-31
- Size: 1 agent-hour, Opus
- Done when: Today and Students work one-handed at 390x844 with 44 px targets.

---

### P-41 Neighborhood data: lots, claiming, moving
- Stage: S5
- Covers: PLAT-57, PLAT-62 (house), PLAT-04 (pet names), MP-31 changes 1 and 6; D15, D16, D42 (tables), D49, D52
- What changes:
  - Streets of 10 lots as a class setting; claim settled by the database; a new street opens with the last lot; house moves once an hour; visiting free.
  - Neighborhood data for drawing a street, and a class people list (names, looks, pets) so the relay never needs a name.
  - Pet names are not sent to other children until W-08's picked-name list has replaced typed names. House colour and house-ladder tier travel with the child.
  - **(D74)** Each neighborhood stores its layout; the default rotates Star Wreath, Sleeping Snowman, Lantern Street. A change for a street with houses needs a confirm and reseats each house on the same lot number.
  - **(D75)** A student moves at most once an hour, only into an open lot. A teacher's move needs no wait and does not start the student's hour.
  - **(D92, D96)** The house record also carries the roof and theme.
- Files touched: `server/src/Neighborhoods/`
- Depends on: P-20; town rebuilt for data-driven lots (neighborhood workstream)
- Size: 1.5 agent-hours, Opus
- Done when: 30 simultaneous claims for 10 lots give 10 winners and open the next street; no reply contains a typed pet name.

### P-42 Neighborhoods page for the teacher
- Stage: S5
- Covers: DASH-15, PLAT-57 item 7; D15, D17, D41
- What changes: streets and lots with drag or "Move to…", fill evenly, keep apart, lot count and people-present settings, drop in as a visible
  teacher with a badge and no house.
  - **(D74)** The teacher picks the layout for each neighborhood, or one for all; changing a street that has houses asks to confirm.
  - **(D75)** Teacher moves are free at any time and do not start the child's hour.
- Files touched: `teach/neighborhoods/`
- Depends on: P-41, P-33 (keep apart)
- Size: 1.5 agent-hours, Opus
- Done when: a teacher places 26 children in under 3 minutes; a placement ignores the one-hour wait.

### P-43 Link between the website and the realtime server
- Stage: S5
- Covers: PLAT-12, MP-31 changes 1-5, MP-43 and MP-44 callers, PLAT-13; D1, D2
- What changes:
  - 60-second signed tickets **without the display name**, with social on / quiet / solo; "solo" gets no ticket; no match form; a staff watch ticket.
  - Signed calls to remove, moderate and start events; a receiver for the relay's "I have restarted" notice so "Eyes up" is sent again.
  - The relay stores nothing and never reads the database. If it is down, everything else works.
- Files touched: `server/src/Realtime/`
- Depends on: P-41, O-10; the relay itself is the neighborhood workstream's
- Size: 1.5 agent-hours, Fable
- Done when: forged, expired, reused and wrong-class tickets are refused; a removed child is gone from the street at once, or within 15 minutes if the call fails.

### P-44 Live class controls
- Stage: S5
- Covers: DASH-14, MP-37 (dashboard side), MP-43, DASH-50 items 8 and 10
- What changes: Eyes up (class or one child, auto-release after 10 minutes), mute emotes, quiet class, send home, gather; a true live list of who is where, falling
  back to the last sync. The sync-only form of Eyes up (up to 30 s delay, 10 s with Today open) may be pulled into S2 if pilot teachers ask.
- Files touched: `teach/today/`, `server/src/Live/`; the pause overlay in the game
- Depends on: P-43, P-31
- Size: 1.5 agent-hours, Opus
- Done when: with the relay up, Eyes up reaches 3 Chromebooks in under 2 s; a teacher signing out leaves nobody frozen.

### P-45 Shared-street services: Santa, stickers, tree
- Stage: S5
- Covers: MP-84, MP-85 and MP-86 (server side), D42, D48, D51
- What changes: each child's own Santa coins from one shared visit, checked by a signed event; positive stickers with the giver's name shown to the house owner only,
  one per giver per house per day; street tree counted from finished questions (tree switched on in S6).
- Files touched: `server/src/Street/`
- Depends on: P-41, P-43, P-20
- Size: 1 agent-hour, Opus
- Done when: a third claim of one Santa visit pays nothing; no reply shows sticker totals to anyone but the owner.

---

### P-46 Snowball match results and pay
- Stage: S6
- Covers: PLAT-57 (matches), PLAT-12 step 5, MP-109; D39, D40
- What changes: the relay reports the match with its own match id; the server checks answers against its own log and pays each child once, whichever report comes first;
  the bonus round length uses the 20-second minimum (D39).
- Files touched: `server/src/Matches/`
- Depends on: P-43, P-20; the match itself (neighborhood workstream)
- Size: 0.75 agent-hours, Opus
- Done when: a match reported twice and by both routes pays once.

### P-47 Gifts between students, and sharing the founder hat
- Stage: S6
- Covers: D38, D44
- What changes: two kinds of gift, on by default; the teacher can turn them off (D93).
  - **(D93, D95)** A coin gift of exactly 5 coins out of the giver's own coins (none are created), at most once per classmate per week. Never called a tip.
  - **(D93, D95)** An item gift: the giver BUYS a new small cosmetic at shop price for the friend and keeps their own things. At most 2 a week. No pets or vehicles.
  - Week resets Saturday night. The server enforces both limits; gifts are logged and visible to the teacher; no messages. The owner switch `student_gift_week` is reshaped to these two limits.
  - The founder hat can be shared with a nearby child without counting toward any limit; the badge cannot.
- Files touched: `server/src/Gifts/`, `teach/setup/`; gift screens in the game
- Depends on: P-41, P-20, P-22
- Size: 1 agent-hour, Opus
- Done when: a second coin gift to the same classmate and a third item gift in a week are refused, hat shares are not counted, and the switch acts at the next sync.

### P-48 Class events from the dashboard
- Stage: S6
- Covers: DASH-14 (events), MP-87 (dashboard side); D48
- What changes: start, time and stop events: tree lighting, aurora night, class goal, Class Blizzard review for the projector. Goals count questions answered and never
  show who did how much.
- Files touched: `teach/events/`, `server/src/Live/`
- Depends on: P-44, P-45
- Size: 1 agent-hour, Opus
- Done when: one click starts the same event on every street of the class and Stop ends it.

### P-49 Picture login and Google together
- Stage: S2
- Pilot: yes (needed by January 4)
- Covers: D89
- What changes:
  - **(D89)** Every child has a picture login, with or without Google. A picture-login class still accepts Google sign-in; a child who joined with Google gets pictures and a printed card.
  - **(D89)** A picture-login child can tie a Google account to the SAME child record (same house, coins, progress; no second account), from their own signed-in picture session or from the teacher's student panel.
  - Confirmed by the Google handshake, refused if that Google account already belongs to another child, logged, shown to the teacher (who stays in the loop) and can be undone by the teacher. No student email is stored (D32).
  - Screens: "Add Google sign-in" in the game; teacher page shows Google, pictures or both and any pending link; owner page the same for help.
- Files touched: `server/src/Auth/`, a migration, `js/core/account_ui.js`, `teach/`, `teach/owner/`, `legal/data-columns.csv`
- Depends on: P-05, P-07, P-11, P-16
- Size: 1.5 agent-hours, Opus; Fable security review
- Done when: a child ties Google and signs in both ways to the same house and coins; a Google account already in use is refused; the teacher sees and undoes the link; no address is stored.

### P-50 Guided tour of the teacher and parent dashboard
- Stage: S2
- Pilot: yes (needed by January 4)
- Covers: D90
- What changes:
  - **(D90)** For teachers AND parents; a parent's tour uses home wording ("your child") and skips chapters a one-child home class does not need.
  - A spotlight tour on the real pages: dim the rest, point at one control, one or two plain sentences, Next / Back / Skip.
  - Short chapters: getting around; making a class and the class code; sign-in cards and picture login; class settings and grade level; one student's settings and question levels; coins and gifts; reports and filters; live view and Show big; getting help. About 5-10 minutes in all. A chapter appears only when its feature exists.
  - Runs on a built-in SAMPLE class: no real child's name or data, nothing real is changed.
  - Starts by itself on the first visit, can be skipped, replayable (whole or one chapter) from a Help button; "seen" is remembered on the account.
  - Keyboard and screen-reader usable; loaded only when it runs.
- Files touched: `teach/tour/` (new), `teach/` Help button, `staff_prefs` migration
- Depends on: P-12, P-07, P-16 (the pages it points at)
- Size: 2 agent-hours, Opus
- Done when: a first-time teacher and parent each get it once; it follows them to another device; a test fails if any step points at a control that no longer exists; first-load size is unchanged.

### P-51 Pilot reset when the game opens wider
- Stage: S4 (before the game opens beyond the pilot)
- Pilot: no, after the pilot (the up-front notice is pilot work: P-11, P-14, P-15, Q-22)
- Covers: D80, D38
- What changes:
  - **(D80)** An owner-only, planned step, never automatic: back up, then reset pilot accounts' coins and bought items. The look carries over.
  - **(D80, D38)** Pilot children get the Founding Snow Friend badge and the firework hat, the same as old device saves.
- Files touched: `server/bin/`, `server/RUNBOOK.md`
- Depends on: P-20, P-22, A-18, W-17
- Size: 0.75 agent-hours, Opus; separate review
- Done when: on a copy, the reset leaves looks, classes and answers, clears coins and items, grants badge and hat once, and the backup restores.

## Finding coverage table
| ID | Goes to |
|---|---|
| PLAT-01 | F-26 (code), P-24 (checklist) |
| PLAT-02 | P-20 |
| PLAT-03 | handed to F-08 (webhook removal) |
| PLAT-04 | P-05 (child names); P-41 and W-08 (pet names) |
| PLAT-05 | P-08 |
| PLAT-06 | P-22; F-26 (code) |
| PLAT-07 | F-07 (remove the fields), P-05 (nothing kept in the browser) |
| PLAT-08 | F-04 (game pages), P-03 (API and dashboard) |
| PLAT-10 | P-02 (facts from O-1); D2 settles the plan |
| PLAT-11 | P-02, P-03 |
| PLAT-12 | P-43, P-46; ticket contents changed by MP-31 |
| PLAT-13 | P-30, P-43; owner actions O-10 to O-12 |
| PLAT-14 | F-05, P-02; decided by D31 |
| PLAT-15 | O-1, used by P-02 |
| PLAT-16 | P-03, P-09, P-15 (60 students), P-29 (500 students) |
| PLAT-20 | O-4, P-05 |
| PLAT-21 | P-05 |
| PLAT-22 | P-05, P-11 |
| PLAT-23 | P-11, P-14; O-5 |
| PLAT-24 | P-05 |
| PLAT-25 | P-07; QR badges P-19 |
| PLAT-30 | P-05; staff play profile P-23 |
| PLAT-31 | P-05, P-11 |
| PLAT-32 | P-06, P-11 |
| PLAT-33 | P-06, P-11; leaving and school changes P-19 |
| PLAT-34 | P-16 |
| PLAT-35 | P-16, P-30 |
| PLAT-40 | P-06 |
| PLAT-41 | P-06, P-19 |
| PLAT-50 | P-04 |
| PLAT-51 | P-05, P-06 (rename) |
| PLAT-52 | P-04 |
| PLAT-53 | P-04 |
| PLAT-54 | P-04, P-09, P-37 |
| PLAT-55 | P-04, P-08 |
| PLAT-56 | P-04, P-20, P-21; its gift limits overridden by D43, its Santa line by D51 |
| PLAT-57 | P-41, P-42, P-46 |
| PLAT-58 | P-04, P-10, P-25, P-32, P-34 |
| PLAT-59 | P-04, P-25 |
| PLAT-60 | P-03 |
| PLAT-61 | P-03, P-05, P-07 |
| PLAT-62 | P-06, P-08, P-09, P-20, P-41 |
| PLAT-63 | P-06, P-08, P-12, P-17, P-25 |
| PLAT-64 | P-16, P-30 |
| PLAT-65 | F-19 (device queue), P-09 (server and joining up) |
| PLAT-66 | P-09; its "leave rushed answers out" overridden by DASH-50 item 4 (P-10) |
| PLAT-67 | P-22; carrying over coins, items, goals and stats overridden by D38; class settings import P-08 |
| PLAT-68 | P-09, P-10, P-11, P-20; catalogue export P-02 |
| PLAT-70 | P-03, P-15, P-29 |
| PLAT-71 | P-03, P-15 |
| PLAT-72 | P-02, P-03; O-8 |
| PLAT-73 | P-15, P-29 |
| PLAT-74 | P-03 |
| PLAT-80 | P-14, P-16, P-29; O-7, O-12 |
| PLAT-81 | P-14 |
| PLAT-82 | P-15 (scripts), P-29 (screens) |
| PLAT-83 | P-15, P-19, P-29; approved by D34 |
| PLAT-84 | P-11, P-29 |
| PLAT-85 | P-14 (items 1-6), P-29 (7-13) |
| PLAT-90 | P-02 |
| PLAT-91 | F-04 (game), P-02 (server) |
| PLAT-92 | P-02 |
| PLAT-93 | P-03 |
| PLAT-94 | P-03, P-30 |
| PLAT-95 | replaced by this file's order |
| DASH-01 | P-01 |
| DASH-02 | P-01, P-26 |
| DASH-03 | P-27, P-28 |
| DASH-04 | P-13 |
| DASH-05 | handed to F-08 (webhook removal) |
| DASH-06 | P-12; demo class P-23 |
| DASH-07 | P-16 |
| DASH-10 | P-07, P-12 |
| DASH-11 | P-12, P-17 |
| DASH-12 | P-08, P-12, P-17 |
| DASH-13 | P-21; limits and reset day overridden by D43 |
| DASH-14 | P-44, P-48 |
| DASH-15 | P-42 |
| DASH-16 | P-23 |
| DASH-20 | P-18 |
| DASH-21 | P-18 |
| DASH-22 | P-32; the subject-mix slider dropped for now: P3, three choices cover the need |
| DASH-30 | P-25 |
| DASH-31 | P-10 (counters), P-25 (version 1), P-37 (version 2) |
| DASH-32 | P-25 |
| DASH-33 | P-26 |
| DASH-34 | P-31 |
| DASH-35 | P-27 |
| DASH-36 | P-28 |
| DASH-37 | P-33 |
| DASH-38 | P-34 |
| DASH-39 | P-27 |
| DASH-40 | P-34 |
| DASH-41 | P-35 |
| DASH-42 | P-33 |
| DASH-43 | P-36 |
| DASH-44 | P-34 |
| DASH-45 | P-30 |
| DASH-46 | P-26 |
| DASH-47 | P-40 |
| DASH-50 | P-04, then each package that first uses a table |
| DASH-51 | P-10 (storing); L-09 (full client record); F-27 (device speed) |
| DASH-52 | P-04, P-25 |
| DASH-60 | P-16 |
| DASH-61 | P-16 |
| DASH-62 | P-30 |
| DASH-63 | P-39 |
| DASH-64 | P-30 |
| DASH-65 | P-15 (scripts), P-29 |
| DASH-70 | P-31 |
| DASH-71 | dropped: file 13 itself advises against it before the pilot; look again after S4 |
| DASH-80 | P-12 |
| DASH-81 | P-26 |
| DASH-82 | P-12, P-26 |
| DASH-83 | P-12, P-26, P-40 |
| DASH-84 | P-12, P-15 |
| DASH-90 | replaced by this file's order (T0 = P-01, T1-T2 = pilot slice and P-16) |
| DASH-91 | P-15, P-25 |
| DASH-92 | P-24 (checklist), F-26 (code) |
| MP-31 change 1 (no name in the ticket, class people list) | P-41, P-43 |
| MP-31 change 2 (on / quiet / solo) | P-08, P-43 |
| MP-31 change 3 (staff watch ticket) | P-43, P-44 |
| MP-31 change 4 (no match form) | P-43, P-46 |
| MP-31 change 5 (moderation and event calls, claim rule) | P-43, P-45 |
| MP-31 change 6 (lots limited to the map) | P-04, P-41 |

## Conflicts and choices
| Topic | The two sides | Choice and reason |
|---|---|---|
| Since 12-23 | Lines below that conflict with D62-D96 are out of date | `00-DECISIONS.md` wins |
| Teacher gift limits | PLAT-56: 500 a gift, 2,000 a day. DASH-13: 100 a gift, 200 a week, resets Monday, owner can edit. File 06: 50 a week | **D43:** 5/10/25/50, popup at 100, 200 a week fixed in code, resets Saturday night |
| Old saves | PLAT-67: import items, goals and up to 3,000 coins. File 06: 400 coins and all items | **D38:** look only, plus badge and hat |
| Santa | PLAT-56: 25 coins, 3 a day. ECO-01: 5 coins, 2 a day. File 06's 20-coin daily town cap | **D51:** 5 + 20, at most every 10 minutes. The town cap must exclude the bonus question or it would block the second visit; for the economy workstream to set |
| Picture login: when | PLAT-95: after classes ship. DASH-90: with the pilot | **In the pilot.** The district's Google setting is outside our control |
| Approvals: when | Both files put them in the first milestone | **After the pilot slice.** The pilot teacher is the owner, who is already approved |
| Skill roll-up key | PLAT-58 omits question grade | **DASH-50.** Otherwise a grade change merges two levels |
| Rushed answers | PLAT-66 drops under 300 ms. DASH and QUX-05: count separately, limit by question length | **Count separately**, QUX-05's rule |
| Question text | PLAT-58: id only. File 07 and DASH-51: keep text | **Keep text for 90 days** in a side table, until the fixed bank gives every item an id |
| Answer transport | File 07: own address, 20 s, `sendBeacon`. File 11: one sync, 30 s | **One sync.** Fewer requests, and the security header works |
| Who is here now | PLAT: never in MySQL. DASH: a last-sync row | **Both:** one overwritten row per child for the dashboard; live positions stay in the relay |
| Sync speed | PLAT: 30 s, idle 2 min. DASH: 10 s in an open class, idle 60 s | 30 s normally; 10 s and 60 s only while a teacher has that class open; the server may slow it |
| People on a street | PLAT-53: 12. File 12: 10 | **10** until the Chromebook measurements |
| Name in the relay ticket | PLAT-12: yes. MP-31: no | **No** |
| `SD.Net` | Claimed by files 11 and 12 | Account sync keeps it; the relay client is `SD.Live`, as M-01 chose |
| Dashboard build | DASH-80: no build step. File 01: inside the new build | Start without one so the pilot does not wait for S1; the plain modules can join the build later |
| Idle protection | PLAT-24: sign out after 2 h. DASH-84: cover after 20 min | Both |
| Hours in the plan files | F, W and M use larger, human-like hours; L and this file use an agent's own time | The master plan must convert to one unit before adding |
| Catalogue export | PLAT-68: Node script. This PC has no Node | Headless Chrome through the existing test driver |
| Who may use solo cloud saves | D33: any school-domain student. PLAT-80: data only with a school or parent behind it | D33 stands; the pilot is fenced to the pilot school's domain until the privacy pack is done (P-05) |

## Owner actions needed
Agents will prepare text, commands and screenshots, but cannot type passwords, create accounts, buy things or accept terms for you. Section names
point to `11-platform-accounts-backend.md` in this folder.

| # | Action | Steps | Blocks the pilot? |
|---|---|---|---|
| O-1 | Read facts off the Hostinger panel | hPanel → your site. Note: PHP version (needs 8.2+) and extensions; database type and version; SSH access and whether a key can be added; shortest cron interval; backups (how often, databases included?); whether a folder can sit above `public_html`; what else runs on the domain. Full list: "PLAT-15" | **Yes, first** |
| O-2 | Create the subdomains | hPanel → Domains → Subdomains: one for the game (for example `snowday`) and one for staging. Then SSL: check both have a certificate and Force HTTPS is on. **Leave the old /snowday/ page alone;** F-05 replaces it with the hand-off. "PLAT-14" | **Yes.** Before O-4 |
| O-3 | Create the databases | hPanel → Databases → MySQL: one for production, one for staging, each with an app user and, if the panel allows, a second user for schema changes. Keep Remote MySQL off. Save passwords in your password manager. "PLAT-72" | **Yes** |
| O-4 | Google sign-in project | console.cloud.google.com, with an account you will keep: 1. projects for production and test. 2. Google Auth Platform → Branding: app name, support email, home page, privacy and terms links, authorized domain. 3. Search Console: prove you own the domain. 4. Audience: External, then **publish to production**. 5. Scopes: openid, email, profile only. 6. Clients → Web application: exact game address as JavaScript origin. 7. Send the client id (it is public; there is no secret to share). "PLAT-20" | **Yes for Google sign-in**, not for picture cards. You need it anyway to sign in as the teacher. Google's check of the name and logo can take 1-2 weeks (unverified) |
| O-5 | District Google admin allows the app | Give them the IT sheet (P-14). They either allow sign-in-only apps for under-18 users, or approve Snow Day by its client id with "Limited" access and the parental-consent tick. "PLAT-23" | **Only for students' Google sign-in.** Picture cards work without it |
| O-6 | Privacy policy, terms, retention, security pages | Read and approve the drafts from P-14; set up a monitored `privacy@` mailbox in hPanel → Emails. "PLAT-85" items 1-6 | **Yes** |
| O-7 | **School or district approval in writing** | Ask the principal and the technology or privacy contact, before break if anyone is reachable: may this class use Snow Day with student names and answers stored? Ask which form they need (often the national student data privacy agreement), and whether staff may use a tool they built themselves. Send the data list and IT sheet. "PLAT-80", "PLAT-85" item 7 | **Yes, and the likeliest delay** |
| O-8 | Put secrets on the server and in GitHub | An agent gives you a small command that creates the private config file; you type the database passwords and your owner email into it **on the server**, never in chat or the repo. In GitHub → Settings → Environments create `production` with yourself as approver and add the deploy key; turn on secret scanning. "PLAT-72", "PLAT-91" | **Yes** |
| O-9 | Rehearse on the 3 Chromebooks | Follow the P-15 script at home, then try the school Wi-Fi once. If possible, check that the school filter opens the new address | **Yes** |
| O-10 | Buy the small VPS | Smallest plan, US East or Central, Ubuntu 24.04; add DNS name `rt`. Reported price about $6.50 at first and about $12 on renewal (unverified). File 12, "MP-23" | No. Needed for S5 |
| O-11 | Off-site backup and uptime check | Weekly encrypted copy to a private place you own; a free uptime service on the health page. "PLAT-73", "PLAT-94" | No, but do a first manual copy in the pilot's first week |
| O-12 | Legal review | A lawyer or the district reviews the policy, the parent-consent wording and the 30-day holding of "No" accounts. "PLAT-80" | Not for one school-approved class; **yes before parent-run classes or other schools** |

**Fastest order:** O-7 today, O-1 and O-2 next, then O-3 and O-8, O-6 as soon as drafts arrive, O-4, O-5, O-9.

## Open questions for the owner
1. Is the January class **your own class**, with you as its only teacher? The pilot slice assumes so. If a colleague runs it, P-16 joins the slice.
2. **Settled (D80): no, pilot accounts start fresh; they keep the look and get the badge and hat.**
3. **Settled (D93): gifts start on; the teacher can turn them off.**
4. **Settled (D80): yes, and you may change things; every visit and change is logged and shown to the teacher.**
5. The family page leaves out the question grade level unless a teacher ticks it on, because it goes home with the child. OK?
6. Who is the second owner of the Google sign-in project, in case you lose access?

## Bullets for Michael

**Signing in**
- (new) Students and teachers sign in with their Google account from a "Sign in with Google" button.
- (new) Students can also sign in with a class code, their name and three secret pictures, with no Google account needed.
- (new) Teachers can see each child's three pictures, reset them, and print login cards, eight to a page.
- (new) Login cards can later carry a QR code that signs the child in with the camera.
- (new) School student accounts are recognized as students automatically; everyone else is asked if they are a teacher or parent.
- (new) Someone who answers "No" gets a player account that waits for a class code.
- (new) A clear "Not you? Switch player" button on shared computers, and signing out clears the child's information from that computer.
- (new) If the school blocks Google sign-in, the child sees a friendly message and another way in.
- Playing without an account still works, exactly as today.

**Saving**
- (new) A child's character, coins, items and progress follow them to any device.
- (new) If the Wi-Fi drops, the child keeps playing and everything is sent later.
- (new) A school student without a class code can play alone with cloud saves after picking a grade once.
- Accounts start fresh: coins and items reset, but the character's look comes along.
- (new) Kids who played before accounts get the Founding Snow Friend badge and the firework hat.
- (new) The game moves to its own web address, and the old link still works and brings old players along.

**Names and safety**
- Other kids see first name and last initial; only the teacher can change it.
- Children can no longer type names that others see.
- Student email addresses are never stored.
- The setting that could send a child's name to an outside web address is removed.
- The fixed teacher PIN is removed; grown-ups in guest play set their own.
- (new) Coins, prices and items are checked by the server, so they cannot be edited by a clever student.

**Classes**
- (new) Create up to 10 classes, each with a short code that is easy to read and cannot spell a word.
- (new) Show the code full-screen on the projector with a QR code and a live count of who has joined.
- (new) Join by typing the code, clicking a link or scanning.
- (new) Let anyone with the code in, approve each student, or lock the class.
- (new) Limit a class to accounts from your school, and get a new code if the old one leaks.
- (new) A student is in one class at a time; a new code asks first, then moves them.
- (new) Remove, re-admit or move students; their character and coins stay with them.
- (new) Add a room number and the lodge sign becomes "Room N Lodge".
- (new) Invite co-teachers or view-only helpers, and hand a class to another teacher.
- (new) Classes close on July 31 unless you keep them, with a chance to download everything first.

**Controls for you**
- (new) Teacher controls move out of the game to a fast teacher website.
- (new) Set the grade a child looks like, their math level and their reading level separately.
- Children never see their question level anywhere, including in refresher lessons.
- (new) Set defaults for the whole class, then change any child individually, with a mark showing who is different.
- (new) When you change a class default, you see who will change and who keeps their own setting.
- (new) Change several students at once, and undo any change.
- Accessibility supports are set per child and kept off screens you might project.
- (new) Limit which helper tools are available, by class or by child.
- (new) Choose skills by standard: let the game decide, focus, review now and then, or off.
- (new) Ready-made skill plans, a focus that ends by itself, copying between classes, and a sample of each question.
- (new) The skills page says honestly which standards the game does not cover.
- (new) Turn Santa, student gifts, porch jingles, emotes and town snowballs on or off for a class.
- (new) Try the game as any level or with one child's settings, without affecting any records.
- (new) A practice class with made-up students to explore.

**Coins and gifts**
- (new) See each student's coins and give 5, 10, 25 or 50 to a child, a group or the class, with a reason they see.
- (new) A popup at 100 coins in a week explains the 200-a-week limit, which resets Saturday night.
- (new) Undo a gift within a day, for coins not yet spent.
- (new) How fast coins are earned is one setting you can adjust for everyone.
- (new) Students can give a classmate a decoration they bought, up to 3 gifts a week, if the teacher allows it.
- (new) The founder hat can be shared with a nearby friend; the badge cannot.

**Reports**
- (new) Every answer is recorded from the first day: the question, what the child chose, both tries, time and help used.
- (new) A "Who needs me today" page with short sentences and one-click actions.
- (new) A color map of students and skills showing who needs help and who has mastered what.
- (new) A page for each student with right answers out of total, by skill, for every day.
- (new) Who played, how much, and in which games.
- (new) Suggestions when a child looks ready to move up or needs support; nothing changes until you click.
- (new) For each skill, which mistakes are common and who makes them.
- (new) Suggested small groups, with the reason shown.
- (new) Grade-level reports by Indiana standard.
- (new) Growth since the start, shown only when the change is real enough to trust.
- (new) Compare your own classes side by side.
- (new) A report on play time compared with questions answered, and where coins came from.
- (new) A one-page summary to send home, with no levels or scores unless you choose.
- (new) See a child's saved work on missed questions for about 30 days.
- (new) Private notes on a student.
- (new) One set of filters for every report, with printing and spreadsheet download.
- Few answers are shown as "3 of 4", not as a misleading percentage.
- (new) Reports work on a tablet, and the daily page works on a phone.
- (new) A bell for class news, such as a new student or a locked login card.
- Fixed: one child finishing a lesson no longer marks everyone's alert as done.
- Fixed: spreadsheet downloads are safe to open.

**Neighborhoods and live class**
- (new) See each street and its houses, place or move students, fill streets evenly, and keep certain children apart.
- (new) Visit any street as a teacher everyone can see.
- (new) See who is playing and where right now.
- (new) "Eyes up" pauses every screen in the class, or just one, and lets go by itself after 10 minutes.
- (new) Quiet the class, mute emotes, send a child home, or call everyone together.
- (new) Start class events such as a tree lighting, a shared question goal or a Class Blizzard review.
- (new) When Santa visits a street, every child gets their own coins and question.
- (new) House stickers show the owner who left them.
- (new) Everyone in a snowball match is paid once and fairly, even if the connection drops.

**Your owner page**
- (new) Approve or refuse waiting teachers and parents, and create teacher codes to email.
- (new) Find any account and change its role, pause it or sign it out.
- (new) Set a role ahead of time for someone who has not signed in yet, and set rules for a whole school.
- (new) See at a glance if the site, backups and nightly jobs are healthy.
- (new) See weekly use, quiet classes and how fast school Chromebooks run the game.
- (new) Change site-wide defaults, switch features on for test classes first, and post notes to teachers.
- (new) Look at another teacher's class to help, view-only, with a record the teacher can see.
- (new) A list of questions that may be wrong, with a button to pull one from every game.

**Privacy and care of data**
- (new) Privacy policy, terms and a plain summary for children, linked from the first screen.
- (new) A sheet for the school's technology office and a data list for the district.
- (new) Answers are kept 90 days, daily totals for the school year, and class data is deleted 30 days after a class closes.
- (new) Download or delete a student's or a class's data on request.
- (new) A record of every teacher and owner change.
- (new) Nightly backups, with a tested way to restore them.
- (new) If the server is down, the game still plays.

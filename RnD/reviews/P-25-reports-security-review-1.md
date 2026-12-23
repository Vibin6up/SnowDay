# P-25 to P-28 teacher reports: security and correctness review 1

Date: 2026-12-23. Reviewer: security and correctness (did not build it). Nothing was edited, committed or merged.

**Verdict: PASS WITH FIXES.** One must-fix (the projector form shows one child's numbers), four should-fix, eight small.

Access control is sound: no caller got a report they should not have, in any of the ways tried. Every number that was worked
out again by hand from `answer_events` matched the reports, with one exception that is finding 2.

## What was tested

- One fresh clone of the screens branch `worktree-agent-aa075acca3bb31d76` at `0195c43` (contains the server branch
  `worktree-agent-aed2778eecf3cb303` at `0728a78`), with `origin/main` (`b297e30`) merged in locally. The merge was clean.
  Migrations 0001 to 0010 applied, 0009 (K level) included. All four `tools/export_*.py` run first.
- A dev instance of its own, `seed`, then `seed-reports` (Aurora Room grade 3, Blizzard Room grade 5).
- Scripts: `/run/media/superinodez/SSD1/snow-day/RnD/harness/phase2/P-25-reports/review1/` (`common.py` plus eight scripts).
  Each needs `SNOWDAY_DEV_NAME` and `SNOWDAY_REPO=<clone>`; the two browser scripts also need `MYTMP` and `CHROME`.
  The PHP tests leave accounts switched off, so `common.py` sets the flag `accounts_mode` to `optional` first.

## Commands and exit codes

| Command | Exit | Note |
|---|---|---|
| `php server/tests/run.php` | 0 | every test file passed |
| `python3 server/dev.py check` | 0 | |
| `python3 legal/check_legal.py server/migrations/*.sql` | 0 | 494 columns mapped, 7 pages |
| `python3 tools/test_reports.py` | 0 | 150 checks, graphics launcher |
| `python3 tools/ci/secret_scan.py` | 0 | 0 findings in 1380 files |

Dev instance taken down; `/var/tmp/snowday-dev-1000/p25sr1`, its config folder, and both temp folders deleted.

## Findings

### Must fix before any real child's data

**1. The projector form shows the numbers of a single child.** Owner: server `aed2778eecf3cb303` (screens `aa075acca3bb31d76`
must then show the "too few students" state).

- Where: `server/src/Reports/ClassReports.php`. `summary()` lines 81 to 82: `totals`, `before`, `play`, `students_active` and
  `days_active` never pass through `kept()`. `dailyData()` line 151 exempts `by === 'all'` from the rule of five, and line 158
  exempts the row itself.
- What happens: with `safe=1` and a skill filter that only one child has practised, the reply is that child's work.
  In Aurora Room (grade 3) the skill "Letter names" is practised by one child, who is on level K:
  `summary?safe=1&skills=e0_letters` gives 84 questions, 57 right first, `students_active: 1`; `daily?by=all&safe=1&skills=e0_letters`
  gives that child's 28 days. Same for `e0_first`, `e0_sounds`, and in Blizzard Room for `m3_area`, `e1_synonyms`, `e1_punctuation`.
- On the page: Projector view, skill filter "Letter names". The green line reads "Safe to project: no names and no question
  levels. Whatever fewer than 5 students did is left out", and under it stand "Questions answered 84", "Right first try 68%",
  "Active students 1 of 25". A grade 3 class sees that one of them works on letter names, and how well. No name is shown.
- The same hole without any filter: a day on which fewer than 5 children played (the seed has no such day, so this was read
  from the code, not run), and any class with fewer than 5 children.
- Related, same fix: `put()` line 341 counts a child into `on[day]` for a row with no counted question (rushed or skipped only),
  while `who` (line 335) needs a counted question. A day cell can therefore pass the rule of five with fewer than five children's questions.
- Reproduce: `02_leaks.py` (six FAIL lines "the projector form gives no totals for them"), `06_screens.py` (FAIL "a skill only
  one student has").
- A fix must achieve: in the safe form no number at all (totals, time before, play, active students, a day of `by=all`, a day
  cell) is about fewer than 5 different children with counted questions in the filtered set; the reply says that it withheld;
  the page says so instead of showing tiles; `tools/test_reports.py` and `tests/reports` get this case.

### Should fix

**2. "By game" silently loses everything older than 90 days when a subject, skill or level filter is on.**
Owner: server `aed2778eecf3cb303` (screens for the note on the page).

- Where: `server/src/Reports/Source.php` `gameDays()` lines 74 to 87: with a filter it reads single answers from
  `max(from, rawFrom)` on, but `Filters::show()` (`Filters.php` lines 186 to 193) still reports the full range.
- Measured, Blizzard Room moved 60 days back and old answers deleted as the nightly job will: `summary?subject=math` over 180
  days gives total 4649 questions, `by_game` adds up to 2472; `daily?by=game&subject=math` shows 2472 of 4649 and says its range
  begins on the first asked day; one student with `subject=ela`: games 82, total 196. Nothing in the reply or on the page says so.
- Without a narrowing filter the games add up correctly (they come from `daily_game_stats`).
- Reproduce: `05_numbers.py keep` (three FAIL lines).
- A fix must achieve: a "by game" part never covers fewer days than the reply says. Either the reply names the first day of
  that part and the page prints it (as it already does for `game=` and for "No answer"), or the part is left out for the older days with a note.

**3. The long file is built in memory and can pass a shared host's memory limit.** Owner: server `aed2778eecf3cb303`.

- Where: `server/src/Reports/ExportCall.php` lines 38 to 41 (`$text .=` for every line) and `studentDays()` lines 105 to 128
  (three full copies of the rows). The cap `Source::MOST_ROWS = 250_000` (`Source.php` line 20) does not protect memory.
- Measured with 40 children, 366 days, 12 skills a day (175,680 rows of totals): `export.csv?kind=student_days` for the year is
  a 15.8 MB file in 3.1 s and the PHP worker grows from 70 to 253 MB. For 90 days: 3.9 MB, 59 to 91 MB. The dev server has no
  memory limit; a host with 128 MB would answer 500. A usual class (about 30,000 rows a year) stays near 35 MB.
- `REPORTS.md` tells teachers to take the files before archiving a class, so the year's file is the expected use.
- Reproduce: `03_abuse.py bigonly`.
- A fix must achieve: the year's `student_days` file of a full class works under `memory_limit=128M` (send it line by line, or
  cap this file at a size that fits and say so), with a test that sets that limit.

**4. The safe form carries skill ids that begin with subject and grade, and the page puts them in links and the address.**
Owner: server `aed2778eecf3cb303` and screens `aa075acca3bb31d76`.

- Skill ids are `m0_count`, `e0_letters`, `e2_vowelteams`, `m5_volume`: the digit is the grade, 0 is K. `REPORTS.md` ("The big
  screen") rules out standard codes for exactly this reason ("a code begins with a grade") but the ids do the same.
- Where: `Filters::skill()` (`Filters.php` lines 201 to 206) puts `'skill' => id` into every row, safe or not.
  `teach/js/reports/skills.js` line 18 builds `href` with `skills=<id>`; `address.js` `write()` keeps it in the address.
- Measured: 85 such ids in Aurora's `safe=1` replies, 90 in Blizzard's. In the projector view 7 links on the overview and 19 on
  "Skills by day" carry one; after picking a skill the address bar reads `...?days=90&skills=e0_letters&big=1`.
- It does not point at a child, and a skill's name already hints at its level, so this is below finding 1. It still breaks
  D73 ("never an id, grade or level word") on a screen meant for students' eyes.
- Reproduce: `02_leaks.py` (FAIL "safe=1 replies carry no skill id..."), `06_screens.py` (three FAIL lines).
- A fix must achieve: nothing in a `safe=1` reply, in the projector page's markup, or in its address encodes a grade. The
  scrambled per-skill codes of the settings package (D73) would do, accepted by `skills=` as well.

**5. The projector view keeps the picked students and question levels in the address and in every link.**
Owner: screens `aa075acca3bb31d76`.

- Where: `teach/js/reports/index.js` line 40 (`turn({ big: !a.big })` keeps all filters) and `address.js` `write()` lines 21 to 29.
- Measured: with one student and level K picked, then Projector view: the address is
  `#/c/<class>/reports/class?days=90&levels=K&students=<id>&big=1`, and the student's id is in the page's links.
  The calls themselves are correct (all `safe=1`, no `students=`, no `levels=`). The same holds with "Hide names" on.
- The id is random and maps to no name on screen; `levels=K` beside it is the level word D73 wants kept away.
- Reproduce: `06_screens.py` (FAIL "the address shows no student id and no level").
- A fix must achieve: while the projector view or "Hide names" is on, neither filter is in the address or in any `href`;
  they come back when it is turned off.

### Small

**6. A child whose account is marked deleted is still in the reports.** Owner: server `aed2778eecf3cb303`.
`Filters.php` lines 130 to 131 select active enrollments without `u.status <> 'deleted'`; the roster
(`Classes/RosterCalls.php` line 200) leaves such a child out. With `users.status = 'deleted'` and the enrollment still there:
not in the roster, but in `/options` and their own report answers 200. No code sets that status for a student today (a real
delete removes the rows), so this is a gap for later. Reproduce: `01_access.py` (its one FAIL). Fix: the same rule as the roster.

**7. Report replies stay reachable in the page's memory after signing out.** Owner: screens `aa075acca3bb31d76`.
After opening a student's report and signing out, 51 objects named like students (26 from `/options`, 25 rows of `/students`
with all their numbers) are still alive after a forced garbage collection and 12 seconds; also after going to "My classes".
The reports' own store (`kept` in `data.js`) is empty, nothing is on screen, nothing is in local storage, session storage,
caches or IndexedDB, and Back shows no report. The class page alone leaves 0. So some reference to the last report survives
(not found; `useReport`'s `me` in `data.js` lines 20 to 34 is the first place to look). Reproduce: `07_after_signout.py`.
Fix: nothing named like a student is reachable after sign-out; a real page load on sign-out would guarantee it.

**8. The report's mastery band differs from the game's own for about 3 boxes in 100.** Owner: server `aed2778eecf3cb303` (wording).
All 947 mastery boxes match the day-by-day rule of `REPORTS.md` exactly. Against the answer-by-answer rule in its one sentence
the score is off by 0.4 points on average, 1.2 at the 95th percentile, 2.2 at most. But against `skill_state` (what the game
keeps, and what D92 badges will read) 31 of the 935 boxes that can be compared show another band (20 of 453 in Aurora, 11 of 482 in Blizzard), for
example "On track" on the report and "Getting there" in the game. `REPORTS.md` speaks of "a few points", not of bands.
Reproduce: `05_numbers.py` (note lines). Fix: say it in `REPORTS.md`, and decide which of the two a badge message quotes.

**9. "No answer" in the time before is partial with no word about it.** Owner: server `aed2778eecf3cb303`.
For a 90-day range `totals.no_answer` was 167 and `before.no_answer` 0, because the single answers of the time before are gone.
`range.no_answer_from` covers the range only. The page does not compare the two today. Fix: `before.no_answer` is null when not whole.

**10. The plan test does not cover "by game with a filter".** Owner: server `aed2778eecf3cb303`.
`tests/reports/reports_test.php` lines 277 to 284 check six reads; the single-answer read of `gameDays()` is not one. On the
seed it is a full scan of `answer_events` (47,030 rows), because Blizzard is 22% of the table; for a class that is a small
share the optimizer takes `ix_ans_class_day`. Every other read uses its key, also with hostile filter combinations.
Reproduce: `04_plans.sh`. Fix: add it to the test with a realistic share.

**11. One account can keep about two PHP workers busy.** Owner: server `aed2778eecf3cb303` (note).
The limit is 90 reports a minute per account, fixed window, and it fails closed (503 when its table is missing). With the big
class a year's report takes 1.1 to 1.6 s (90 days: 1.1 s; SCHEMA.md says under 300 ms for a less dense class of 30).
One teacher cannot use up another's limit, but can hold worker time. Eight year files at once took 3.7 s and another teacher
was still answered in 29 ms on this computer. Worth a second look on the real host.

**12. Two things outside these branches that the reports depend on.** No owner in this package.
(a) The nightly delete of old answers is not written yet; its cutoff must never be later than any class's today minus 89 days,
or "No answer" and reports by game will be short at the edge while the reply says they are whole (`Filters::RAW_DAYS`).
(b) `Sync/Who.php` lines 26 to 27 give an event the class the child is in when it is uploaded. Answers given in the old class
but uploaded after a move would count for the new class, on their old days. Read from the code, not run.

**13. A single answer's time of day is shown in the computer's time zone, its day in the class's.** Owner: screens `aa075acca3bb31d76`.
`teach/js/reports/student.js` lines 60 to 62 format `at` with the browser's zone and print it beside `day`, which is the
class's school day. A teacher whose computer is set to another zone than the class sees a day and a time that do not belong
together. Read from the code, not run. Fix: format the time in the class's zone (the server can send it, or the zone's name).

## 1. Who can read (`01_access.py`, `08_safe_refusals.py`)

Twelve calls on Aurora Room as eleven callers:

| Caller | Result |
|---|---|
| The class's teacher, a co-teacher, a look-only colleague | 200 on every call, files included (as `INTERFACE.md` says) |
| Another approved teacher, an approved parent, the owner (not on its staff) | 404 `not_found` |
| A waiting teacher, a revoked teacher, a waiting parent, a student of that class | 403 `forbidden` |
| Nobody | 401 `not_signed_in` |

- **Parents.** A parent reads only a class they made themselves, and in it only what the child did there. D11 allows one class
  at a time, so a child in a school class is in no parent's class: the reports give a parent no way to school data. Naming a
  school child through the parent's own class address is 404; through `students=` it is 422. D94 (3) is about a family page
  that is not part of this package.
- **Ids.** Class and student ids are 12 random characters. Database numbers are never accepted (404). "Not yours" and "does not
  exist" give the same body and headers; median time over 80 calls each, twice: 4.40 and 4.28 ms against 4.29 and 4.21 ms
  (no difference above the noise).
  A student who never existed, one in my other class, one in a stranger's class: the same 404. A student who left this class:
  409 `not_in_class` (the teacher already knows them). `students=` gives the same words for all three.
- **A child who moved.** The seeded child (Aurora, then Blizzard): Blizzard's report has the 176 questions done in Blizzard,
  first day 2026-11-25, and none of the 194 done in Aurora; mastery counts only Blizzard's answers; Aurora gets 409 and its
  class total is 9172 (with those who left it would be 9588). Moved by hand to another teacher's class: the old teacher loses
  the report, the answers, the filter entry and the file lines; the new teacher gets an empty page, no single answer and no
  mastery. This is what "the class at that moment" promises, with the caveat of finding 12 (b).
- **Archived class:** 409 `class_archived` on every call for staff; 404 for a stranger. A class marked deleted: the same 409.
- `safe=1` is refused (422) on every call that names children or levels, and together with `students=` or `levels=`.
- A stranger, a student and nobody are turned away before the limit is counted or any report query runs.
- Cross-origin: no `Access-Control-Allow-Origin`, `Cross-Origin-Resource-Policy: same-origin`, cookie HttpOnly and SameSite=Lax.
  POST, PUT and DELETE on a report address: 404.

## 2. What leaks (`02_leaks.py`)

- **`safe=1`, 12 calls in each class:** no student name, no student id, no `level`, `level_name` or `standard_code` with a
  value, no standard code text, no line about fewer than 5 students, no day cell of `by=skill` with fewer than 5 children.
  The two failures are findings 1 and 4.
- **Fields.** No reply has an address, a Google id, a picture-login picture or a secret, by key or by value. A child is
  `{id, name}`. `/answers` gives the question's words, the choices, the right answer and the child's pick (at most 40
  characters, a choice text or a typed number), to staff of the class only.
- **Headers.** Every reply (200, 401, 404, 422, files): `Cache-Control: no-store`, `nosniff`, no `ETag`, no `Last-Modified`.
  After sign-out a `force-cache` fetch gives 401 and `only-if-cached` finds nothing.
- **Files.** `text/csv; charset=utf-8`, `attachment`, file name from the kind and two validated dates only (no class or
  student name in it; a date carrying CR LF is refused). UTF-8 mark, CR LF, every text quoted, equal cell counts.
  Twenty hostile names and one hostile skill title (`=`, `+`, `-`, `@`, tab, CR, line break, leading blank, quote, apostrophe,
  full-width sign, no-break space, zero-width space, DDE): in all five files no cell begins with a formula sign; all got the
  apostrophe. Every file is written to the audit log (`report.exported`).

## 3. Abuse and cost (`03_abuse.py`, `04_plans.sh`)

- **Limit:** the 91st report in a minute is 429 with `Retry-After`; per account (a co-teacher of the same class and another
  teacher are not slowed); the teacher's other pages still answer; files have their own rule, 30 an hour, refused at the 31st.
- **Hostile values:** 8,640 calls (12 calls, 20 parameter names, 36 values: quotes, SQL fragments, NUL, 2,001 characters,
  non-ASCII, arrays, bad dates): 8,445 refused with 422, 195 answered 200 where the value means "no filter" or a future last
  day; **no 5xx**. Unknown filter names are refused.
- **Query building (read):** every value is bound; `IN (...)` lists are question marks; `by` and `kind` come from fixed lists;
  no column or sort name comes from the request. Skills, students and levels are matched against lists first.
- **Bounds:** 366 days at most (367 refused); 60 skills or students at most; `/answers` 100 a page, cursor of 32 hex digits;
  `/matrix` and `/students` 100 a page, offset to 9999. Paging through 458 answers gave each one once, newest first.
- **Cost:** see findings 3, 10 and 11.

## 4. Are the numbers true (`05_numbers.py`)

213 checks passed, 3 failed (all three are finding 2). Recomputed with the script's own SQL from `answer_events`:

- Totals for five ranges in both classes: questions, right first, right second, wrong, rushed, no answer, first try %, answer
  time, average time, helped, workspace; active students and days; games and time.
- "The time before": its dates and all of its counts, with `students_active`.
- By subject, by question level, by game; day by day for all, subject, level, skill, student and game (30 days and 8 weeks).
- Every student's line: counts, active days (5 or more questions), last day, math and ELA.
- Filters: one game (from single answers), one subject, one level, one skill; their games add up to their totals.
- **The rule of five:** in 2,702 places a percentage stands exactly when there are 5 or more questions (369 have none), and
  equals right first / questions, rounded.
- **Mastery and trend:** score, answers, days, last day, band (3-point rule; "mastered" only from 15 answers on 2 days) and
  trend of all 947 boxes. See finding 8 for the two comparisons that are not exact by design.
- **The children to look at:** `-001` ELA on level K (steady, 76 to 72), math level 1; `-002` six questions, 67%, 0 active
  days, no mastery number and no trend; `-026` ELA level 2 improving (51 to 76); `-027` math slipping (91 to 51); `-029` math
  level 5 steady. Each subject's level and trend recomputed and equal.
- **K:** level 0 is called K; `levels=0`, `K` and `k` are one filter; the filter bar offers K; the file says "K".
- **Days:** a day is the school day in the class's own time zone (`classes.tz`, filled from the school's zone when the class
  is made). "Today" and the default range follow it: a class set to Kiritimati had 2026-12-24 while Pago Pago and Los Angeles
  had 2026-12-23. The reports never work a day out themselves: they read the stored `local_day`, which the sync writes.
  All 10,364 seeded answers of Blizzard carry the local date of their moment, **but none of them lies in the hours where UTC
  is already the next day, so the edge of a day was not exercised by an answer.** That part rests on the sync's own tests.
- **Counted twice:** a second try is one question (`right_second`), never two. The database refuses the same event id of the
  same child (`uq_ans_eid`). An answer the server did not believe (flags 1 or 3) is in no count and not in the child's list.
  Not tested: uploading one event twice through the sync call itself (the sync tests cover that).
- **After 90 days:** totals, the map and the unfiltered games still hold everything (they come from the daily totals).
  "No answer" covers only what is left and the reply says from when. `game=` says where it begins and gives no time before.
  The failures are finding 2; finding 9 is the note.

## 5. Screens (`06_screens.py`, `07_after_signout.py`)

- **Markup in the address:** 78 crafted addresses (class id, view, student id and every filter as `<img onerror>`, `<svg
  onload>`, `javascript:`, script tags): nothing became markup, nothing ran, no console error. A bad filter gives the calm
  "These filters do not fit".
- **Markup in the data:** a student name, a skill title, a question, its choices, the right answer and the child's pick set
  to markup: shown as text on every view, in the map's note and in the print form; nothing ran. No `innerHTML` in the report files.
- **Projector view:** no student name or id in text, attributes, accessible names, page title or print form on any view; the
  students list and the student report stay closed. All calls carry `safe=1`. Failures: findings 1, 4 and 5.
  "Grade 3" beside the class name is the class's own Grade Level, not a question level.
- **Switching class** by the address: the first class's names never stood under the second class's name (sampled every 20 ms).
- **Leaving:** the reports' store is emptied on leaving the Reports tab and on sign-out; browser stores are empty; Back shows
  nothing. Finding 7 is what remains.

### What `tools/test_reports.py` does not cover

- It compares the page with the server's replies, never with the answers themselves.
- Projector view: text only, without a filter. Not attributes, links, the address, or a filter that leaves fewer than 5 children.
- No crafted address, no markup in names or questions.
- No sign-out, no class switch, nothing about memory, storage or caching headers.
- Roles: a look-only colleague, a parent and another teacher. Not a student, co-teacher, owner, waiting or revoked adult.
- No archived class, no moved or departed child, no retention, no time zones.
- 429 is a made-up reply; the real limit is not exercised. No formula check on the files.

## Could not verify

- Peak memory under a real `memory_limit` (the dev server runs without one; measured as process size instead).
- Timing on the real host; all times are from this computer. The 35 MB for a usual class in finding 3 is an estimate from the two measured sizes.
- Per-day counts for an answer given close to midnight (no such answer in the seed; see section 4, Days).
- The two items of finding 12, which belong to other packages.

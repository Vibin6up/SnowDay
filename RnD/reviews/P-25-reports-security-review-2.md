# P-25 to P-28 teacher reports: security and correctness review 2 (fix round)

Reviewed: branch `worktree-agent-aa075acca3bb31d76`, commit `b5f3c80` (fix round `4779cb7` plus `b5f3c80`), in one fresh
clone with `origin/main` (`abbe547`) merged in locally (no conflict; main only adds pilot sheets under `docs/`).
The server branch `worktree-agent-aed2778eecf3cb303` still stands at `0728a78`: **every fix of this round is on the screens
branch only**, so that branch owns everything below.
Nothing in the repository was edited, committed or merged. Scripts: `RnD/harness/phase2/P-25-reports/review1/`
(`09_differencing.py`, `10_midnight_k.py`, `11_two_clicks.py` are new; `02`, `03`, `05`, `06`, `07` updated, see section 4).

## Verdict: PASS WITH FIXES

The must-fix of round 1 is fixed as far as a reply or a page goes: in several thousand projector replies (6,630 calls of `09_differencing.py`, half of them projector replies) and on the pages no figure
**stands** there about fewer than 5 students. It is **partly** fixed as a promise: one student's exact numbers can still be
**worked out by subtracting two projector screens**, in the simplest case after one click of the teacher (N1). I rate
that "should fix, owner decides how far", not a blocker for the merge. Everything else of round 1 is fixed or answered.
Nothing must be fixed before merge.

## 1. Finding 1 attacked again (`09_differencing.py`, `11_two_clicks.py`)

**Straight in a reply: holds.** Compared with the teacher's own reply of the same call, both seeded classes and Blizzard Room
cut down to 6 children:
- `summary?safe=1` with 956 combinations of dates (5 ranges, 21 single days) and filters (none, each subject, each game,
  each of 90 skills): whenever 1 to 4 children have a counted question, `totals`, `students_active`, `days_active`, `play`,
  `by_subject`, `by_game` are null or empty and `few` is true; the time before likewise (`few_before`). 104 such cases in
  Aurora, 175 in the class of 6. No line of fewer than 5.
- `daily?safe=1` by all, subject, game, skill, also inside another filter (by game within a subject, by subject and by
  skill within one game): no day box of fewer than 5 children; in no line is "total minus the days shown" about fewer than 5.
- `summary` lists and `/skills`: "total minus the lines shown" is never about fewer than 5 (the next smallest line is
  withheld too, as the builder says).
- Every skill that only 1 to 4 children practised in 56 days: `daily` four ways and `/skills` answer with no line at all.
- `matrix`, `students`, `daily?by=student|level`, the three student files, `students=`, `levels=` with `safe=1`: 422
  (`08_safe_refusals.py`, 18 checks).
- Files `class_skills` and `class_days` with `safe=1`: accepted, no level, standard, skill id or code, every line and day
  box about 5 or more.
- Pages: "Too few students to show on the board", no tile, chart or table (`06_screens.py`, `tools/test_reports.py`).

**Worked out from two or more replies: 80 cases in the two seeded classes, all exact, all of ONE child.**

| | Combination | Found (25 children) | By looking at the board? |
|---|---|---|---|
| c2 | Skills filter = a skill of one child + a skill of many; then the first taken out. Difference of the two "Questions answered" tiles | 39 (every one-child skill, 14 and 56 days) | **Yes, one subtraction.** `11_two_clicks.py` read it off the page: 621 questions, "25 of 25" active, then 537, "24 of 25": 84 questions of "Letter names", the very figure of round 1. The tile also prints "441 right first try", so that comes out too. Both screens say "Safe to project" |
| c | A subject minus "every other skill" picked | 39 | Only if the teacher picks dozens of skills: no |
| d | Two date ranges that differ by one day (the Saturday one child played alone: 1 question) | 1 | Only with dates typed by hand twice: unlikely |
| e | One page, no filter touched: chart "All together" against "By subject" for 30 days. The second chart shows the day the first withheld as its companion, so the lone day is what is left | 1 | The bars carry their numbers, but about 20 must be added up: hardly |
| a | Whole class minus one subject = the other subject | 0 with 25 children; 3 in the class of 6 (groups of 4) | **Yes**: "All" then "Math", two tiles. Needs a day or range in which fewer than 5 did the other subject |
| b | Whole class minus each game shown alone | 0 | Possible in the same way with the game filter |

In the class of 6 with children absent: 44 cases, among them 13 single days of 3 or 4 children by (d).
The builder's test line "a day on which one child played alone ... nor can it be worked out" (`reports_test.php:336`)
claims more than is true: (d) and (e) work that day out.

**Is it acceptable?** What comes out names nobody; somebody must already know who the one child is. For (a), (b), (d),
(e) I would accept that on a classroom board. (c2) is different in kind: one click, exact, of one child, and the skill's
name on the board ("Letter names" in a third grade) says the rest. It needs a rule. See N1.

Two things stand on the board by design and are **not** covered by "no number about fewer than 5 students" (owner to
decide, see N2): the mastery groups ("Students by mastery", projector map, and 11 and 8 boxes in the two `class_skills`
files) count 1 to 4 students each, such as "1 needs help"; and "Too few students" instead of "No questions" tells the
room that 1 to 4 classmates practise the skill picked.

## 2. The gate test (`server/tests/gate/`, diff against `origin/main`)

Three files changed: `expect/reports.php` (new rows), `expect/README.md` (one line), `refusal_test.php` (13 lines).
- **`content-disposition` in the list of allowed headers (line 90): allowed for every call now.** Not a hole today: header
  values of every reply still go through `World::leaks()` (names, pictures, internal numbers; `World.php:377-379`).
  A later call could add the header without a person being asked. Small (N4).
- **422 on `_method` accepted if the plain GET with the override headers passes (lines 273-277): no real fault gets
  through for other calls.** The branch is taken only when the 422 itself names `_method` in `fields`, which a call does only
  when it refused the name as unknown, so it did not obey it; a call that obeyed it would answer 404, 405 or as the other
  method. The three override headers are still sent and must still give the plain reply.
- **A real slip in the edit: `$once` (lines 346-349) reads `$row['query']` but `$row` is not in its `use (...)` list**, so
  inside it `isset($row['query'])` is always false. For the one row with `query` (the file) step 8 sends
  `export.csv?kind=students?user=...`, gets a 422 about `kind`, and counts that as "refused as a whole": the step tests
  nothing for that row. No other call is affected (no other row has `query`). Small (N3).
- The report rows are for the staff of the class and list every name of every reply, `few`, `few_before`, `withheld_days`,
  `by_game_from`, `games_from`, `code` included. They do not ask the projector form (`projector` is not set): that is left
  to `reports_test.php`, as the file's comment says.

## 3. Findings 4 and 5: nothing that tells a level

- 168 projector replies of the class with a child on K (6 calls, 14 filters, 2 ranges): no skill id, no `level`,
  no "K", no standard code (`10_midnight_k.py`); `02_leaks.py` 137 checks pass.
- Pages (class, skills, map; screen and paper): no skill id, no "Level", no "K", no `levels=` or student id in the text,
  any attribute, the title or the address; links and the address carry the 8-letter code (`06_screens.py` 45 checks,
  `10_midnight_k.py`). A bookmark with `skills=e0_letters&big=1` is rewritten to the code. A student and a level picked
  before the projector is turned on leave the address and come back afterwards.
- Files of the projector view: no id, code, level or standard.
- **The codes are not the codes a child's browser gets.** Settings codes are FNV-1a of `"<skill>:<grade>"`
  (`SkillList.php:72`), report codes FNV-1a of `"report:<skill>"` (`Filters.php:201-204`): 552 settings codes and 90
  report codes, none shared, all 90 different. A child cannot match an own code against the board. Both are plain hashes
  of public ids, so anybody with the game's skill list and a program can make the table; D73 says that is not a concern.
- No skill name or strand contains a grade word. The names themselves ("Letter names") still say what they say.

## 4. The other first-round findings

| # | Round 1 | Now | How checked |
|---|---|---|---|
| 1 | Projector form shows one child's numbers | **Partly**: nothing stands there; still to be worked out (N1) | section 1 |
| 2 | "By game" with a filter silently partial beyond 90 days | **Fixed**: `by_game_from` / `games_from`, `daily?by=game` says its `range.from`, refuses dates all too old; the page prints it | `05_numbers.py keep`: games 2472 = my count from that day on, total 4649 |
| 3 | Year file built in memory | **Fixed**: made on disk, child by child. 15.8 MB file, worker 56 -> 56 MB (was 70 -> 253) | `03_abuse.py bigonly`; builder's `memory_test.php` under 128 MB passes |
| 4 | Skill ids with a grade in projector replies, links, address | **Fixed** | section 3 |
| 5 | Projector address keeps `students=`, `levels=` | **Fixed** | `06_screens.py` |
| 6 | Account marked deleted still in reports | **Fixed** (`Filters.php:133`) | `01_access.py`: 62 checks pass, roster and reports agree |
| 7 | Objects named like students in memory after sign-out | **The builder is right, my count was wrong.** `Runtime.queryObjects` hands back a list that keeps alive whatever it lists, and my scripts counted before signing out. With the list released: 51 while signed in, 0 after sign-out | `07_after_signout.py`, `06_screens.py` (both corrected) |
| 8 | Mastery group differs from the game's own in some boxes | **Answered in words** (`REPORTS.md`: "about 3 of 100"). Measured again: 31 of 935 | `05_numbers.py` |
| 9 | `before.no_answer` partial with no sign | **Fixed**: null when the time before reaches past the 90 days | `05_numbers.py` |
| 10 | No plan test for "by game" of a part | **Fixed by a test** over 10 days. With one class holding a fifth of the table and 90 days the plan is still a full read (`04_plans.sh`); that is the planner's choice on a small table | builder's test, `04_plans.sh` |
| 13 | Hour of an answer in the browser's zone | **Fixed**: class zone | browser set to Kiritimati shows 11:50 PM and 12:10 AM |
| 11, 12 | Worker time per account; purge cutoff and class at upload time | Not part of this round, unchanged | not rerun |

Scripts updated to the new behaviour, where I agree with it: `05` (games from the day they are known; null `no_answer`
of a partial time before), `02` (`few` and nulls; codes), `06`/`07` (release the counted list), `03` (a file may take 10 s;
no time verdict when the computer is busy). `05_numbers.py keep`: **225 checks, all match**, exit 0. `01`, `02`, `06`,
`07`, `08`, `10`: exit 0. `09` and `11` exit 1 for N1. `03 bigonly` exit 1 on times only: the computer ran at load 50 on
32 cores from other work, so I could **not** compare times with round 1 (2.4 to 3.6 s now, 1.1 to 1.6 s then); memory
figures are sound.
I do not disagree with the builder on any of the three scripts.

## 5. New in this round

- **`seed_reports.php` out of the release:** `release.py:19` and `:97` leave `bin/seed_reports.php` out, by reading;
  `test_release.py --browser` passes. Its check (line 98) looks at top-level names only, so it does not itself prove that
  `bin/seed.php` and `bin/seed_reports.php` are absent (N5).
- **The edge of a day (`10_midnight_k.py`):** the answer at 23:50 class time is 04:50 UTC of the next day and is counted on
  the Friday; the one at 00:10 on the Saturday. For each of the two days, **18 calls and files** (summary, daily six ways,
  skills, students, matrix, the student's report, its games, the answer list, five files) count the same as my SQL on
  `answer_events`, the three tables of daily totals agree, and "the day before" of the Sunday is the Saturday. Every call
  reads `local_day`; none works a day out from a time.
- **K:** on the teacher's own screen and files as "K"; in no projector reply, page, attribute, address, paper form or
  file. A parent gets 404 on a school class's reports (`01_access.py`), so a parent sees a level only in a home class
  of their own, where the parent is the staff; the family page (D94) is not part of this package.

## New findings

**N1. Should fix; owner decides how far. One child's numbers by subtracting two projector screens.**
`server/src/Reports/ClassReports.php:87` (`few` looks at the union of all picked values) and `Filters.php:143`.
Reproduce: `11_two_clicks.py` (page), `09_differencing.py` (c2, c, a, d, e).
A fix must achieve, in order of worth:
1. *One click must not isolate a child:* with `safe=1`, a reply is withheld as a whole when **any one picked value by
   itself** (each skill of `skills=`) is about 1 to 4 children. Simplest form: the projector view takes one skill at most.
   This closes (c2) and (c).
2. *Subject and game:* with a subject or a game picked, withhold when the children of the **rest** (same dates, the other
   subject, the other games) are 1 to 4. Closes (a) and (b).
3. Dates (d) and charts (e) cannot be closed by a rule of this kind. Either accept them, or show rounded counts on the
   board. I would accept them and say so.
4. In any case the sentence on the page (`teach/js/reports/index.js:58`) and `REPORTS.md:79` should promise what holds:
   "no line and no total of fewer than 5 students", not "whatever fewer than 5 students did is left out".
   With filters on, "Active students 25 of 25" turning into "24 of 25" tells how many children the removed skill had.

**N2. For the owner. Two things the board shows by design.** (a) Mastery groups and trends count single students
("1 needs help"): `teach/js/reports/skills.js` (`BandBar`), `map.js` (`SafeMap`), file `class_skills`. Accept and reword
the promise, or show groups of 1 to 4 without their number. (b) "Too few students" against "No questions in these dates"
tells that 1 to 4 children practise the picked skill; one shared sentence for both would not.

**N3. Small.** `server/tests/gate/refusal_test.php:346`: add `$row` to the `use` list of `$once`, or step 8 never runs
for a row with `query`.

**N4. Small.** `refusal_test.php:90` and `:275`: allow `content-disposition`, and the 422 on `_method`, only for rows
that say so (for example `'file' => true`), so that the next call to add either is looked at by a person.

**N5. Small.** `tools/test_release.py:98`: also assert that `bin/seed.php` and `bin/seed_reports.php` are not in the
server folder of the release.

**N6. Small.** `server/src/Reports/ExportCall.php:32-43`: `fwrite` results are not checked. With a full or closed temp
folder the file would be cut short and still sent as 200 with its shorter length. A fix must turn a failed write into
the usual error. Read, not run.

**N7. Small.** `server/tests/reports/reports_test.php:336`: the words "nor can it be worked out" are not true (section 1).

## What was run, and exit codes

| Command | Exit |
|---|---|
| `php server/tests/run.php` | 0 (every test file passed) |
| `python3 server/dev.py check` | 0 |
| `python3 legal/check_legal.py server/migrations/*.sql` | 0 |
| `python3 tools/test_reports.py` | 0 (169 checks, graphics launcher) |
| `python3 tools/test_teach.py` | 0 (259 checks) |
| `npm run build` | 0 (first try 127: my shell had no Node on its path; rerun with `PATH=$HOME/.local/bin:$PATH`) |
| `python3 tools/test_release.py --browser` | 0 |
| `python3 tools/ci/secret_scan.py` | 0 |

## Could not verify

- Times of the heavy calls against round 1 (computer busy with other work).
- N6 was read, not provoked.
- `tools/test_reports.py` still does not try any subtraction between two projector views, a subject or game filter with
  few children on the other side, or a class of fewer than 10.

## Cleaning up

Dev copy `p25sr2` is down (web and database stopped, no process of mine left). Deleted by full name:
`/var/tmp/snowday-dev-1000/p25sr2`, its config folder under `~/.local/share/snowday-dev/`,
`/run/media/superinodez/SSD1/snow-day/agent-tmp/p25-secrev2`, `/var/tmp/sd-p25sr2`. The main repository is untouched.
One accident on my side, repaired: a faulty replace of mine blew up my own script `05_numbers.py`; I restored it from
this session's record and applied the edits again (it compiles and ran with 225 checks).

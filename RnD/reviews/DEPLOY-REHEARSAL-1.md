# Deploy rehearsal 1: the release runbook, followed cold

Run on 2026-12-23 against `main` at `49b91bc` (migrations 0001 to 0012), by one reader who did not write any of it.
Scripts and logs: `RnD/harness/phase2/deploy-rehearsal/run1/` (logs in `logs/`).

## Verdict

**Ready after fixes.** The machinery is sound: every build refusal works, no secret could be fetched over HTTP, the
database comes up from nothing and from an older release, a restore re-applies every deletion, the rollback switch
works, and 75 children on one CPU core gave no errors. But the **text**, followed exactly, stops the owner six times
before or during the practice days. Five of the six are fixed by changing words in three files; one needs a small code
change or a sentence. None of the six is a fault in what children or teachers use.

| Severity | Count |
|---|---|
| BLOCKS the practice day | 6 |
| Should fix before the real site | 12 |
| Small | 14 |

## What the stand-in was, and its limits

- A folder tree shaped like the host's account: three sites (`practice.example`, `game.example`, and `upgrade.example`
  for the second-release, failed-migration, deletion and load work), each with `public_html/play` and its app folder.
- In front: the project's own `tools/release/apache_sim.py` (a Python front that applies the `.htaccess` rules, then
  PHP's built-in server). It is **not** Apache or LiteSpeed: the "nothing private can be fetched" result holds for the
  rules as the simulator reads them.
- An own MariaDB **11.8** on a spare port and PHP **8.5.4**. The host has MariaDB 12.3 and PHP 8.3.
- No real Google. The owner's sign-in was exercised only through the local test sign-in (config `env` set to `local`
  for those steps, then set back).
- Nothing was deployed, no outside host was contacted, the tag `v2027.01.1` exists only in the throwaway clone, and
  `git push origin v2027.01.1` (RELEASE.md:47) was **not** run.
- **One thing to know:** `sh switch.sh migrate` with the example config's blanks left in (`host=localhost`) made one
  login attempt to this machine's system MariaDB as `CHANGE_ME_migrate`. It was refused; nothing was read or written.
  Every config after that named the throwaway instance.

## Findings

### BLOCKS the practice day

**B1. A first release can never pass the check the runbook demands.**
`docs/RELEASE.md:153` (3A step 6), `:172` (3B step 4), `docs/testing/pilot/2-practice-days.html:41`;
`server/src/System/Health.php:42-45`.
On a first release `check_site.py` ends `FAIL the server and its database answer [503 … "jobs":{"nightly":"never",
"backup":"never"}]`, exit 1, on both the SSH and the panel path. The text says "ALL GOOD: done. Anything else: go to
part 4 first", which is "go back", and there is nothing to go back to. It turns ALL GOOD only after the first backup
and nightly run, which RUNBOOK puts later (First time setup, step 4).
*Instead:* either health does not fail on `never` until 26 hours after the first migration, or `check_site.py` prints
"first release: the two night jobs have not run yet; do step 4 of First time setup and run this again" and does not
count it as a FAIL. Whichever is chosen, RELEASE 3A.6/3B.4 and the sheet must say it.

**B2. The sheet's test teacher cannot add students.**
`2-practice-days.html:29` ("a second one that plays the teacher"), `:44-48`; RUNBOOK.md:40-46;
`server/src/Auth/RosterTeacher.php:260-271`.
With `student_signup pilot` (what RUNBOOK step 7 sets), "Add students → Next" answers `403 school_not_open`: "Snow Day
is not set up for your school yet, so no students can be added." A personal Google account has no school domain, so
no student rule can ever match it; it stayed refused after a rule was added. Without cards, day 1 step 8 and all of
day 2 cannot be done.
*Instead:* the sheet names the way through. Two worked here: the practice site runs with
`php ~/practice-app/bin/flags.php student_signup open` for the three days (the code lets every class add students
then), or the owner's own account makes the practice class (the owner is always allowed). The first also tests the
teacher path; say to leave the real site at `pilot`.

**B3. First time setup step 4, typed as written on the practice host, breaks the real site's night jobs on December 31.**
RUNBOOK.md:26-33; `2-practice-days.html:42`; `server/bin/link_live.sh:29-34`.
The sheet says to do "First time setup" for the practice site; step 4 names `~/snowday-private/backup.key` and
`~/snowday-app/bin/…`. On a host that has only the practice site, the key is created in the plain folder
`~/snowday-private/` (it exists: it holds `practice.conf`), and both `php ~/snowday-app/bin/…` lines fail with "Could
not open input file". On December 31 `link_live.sh` for the real site then stops: "~/snowday-private is a folder with
things of its own in it. Nothing was changed." No `~/snowday-app` link is made, so both cron lines fail every night,
and the stop is easy to miss in the loop's output.
*Instead:* step 4 gives both forms ("for the practice site type `practice-private` and `practice-app`"), as the sheet
already does for step 7. And `link_live.sh` should say what to do ("move backup.key away: it belongs to no site"), or
refuse less.

**B4. The databases come after the step that needs them.**
`2-practice-days.html:41-42`; `docs/RELEASE.md:14-30`; RUNBOOK.md:17-19.
The sheet's first step is RELEASE parts 1, 2 and 3; its second is RUNBOOK "First time setup", whose step 1 makes the
databases. RELEASE part 1 only says "replace every `CHANGE_ME`" and never mentions a database, `env`, or
`owner_email`. With blanks left, `class_kinds` says `error: "email_pepper" needs 32 or more random characters.`
(readable), and `migrate` says `SQLSTATE[HY000] [1045] Access denied for user 'CHANGE_ME_migrate'` (not readable).
*Instead:* the sheet's step 1 becomes "RUNBOOK, First time setup, steps 1 to 4"; RELEASE part 1 step 6 lists what each
config line is and where its value comes from (database name, the two users, `env` = `staging` for practice and
`production` for the real site, `owner_email`, `origins`, the Google client ID).

**B5. "Google sign-in set up for the practice address" has no instructions anywhere.**
`2-practice-days.html:28`; `docs/RELEASE.md:104` (only "IT sheet: the Google client ID"); `server/config.example.php:21`.
Nothing in `docs/` or `server/` says how to make a Google client ID or that both web addresses must be entered as
allowed origins. `RnD/00-CARRY-FORWARD.md:170` records that the owner has not made the Google project yet. Without it
day 1 stops at step 3 (the owner's first sign-in). There is no other way in: staging and production have no test
sign-in and no script makes an owner.
*Instead:* a short section (RUNBOOK, before step 8): where to click, which two addresses to enter as origins, where the
ID goes in `config.php`, how to tell it worked (the Google button appears and the first sign-in lands on the owner
page), and what the error looks like when the address is not on the list.

**B6. The usual folder shape gives both addresses one app folder, and the text only says "stop and ask".**
`docs/RELEASE.md:16-17`, `:21`, `:32`.
The runbook's own "usually looks like `domains/YOUR-SITE/public_html/NAME`" means that two subdomains made the same
way share the folder that contains `public_html`, which is the case line 32 forbids. Rehearsed without stopping: the
real release installed, `migrate` ran exit 0 against the **practice** database (one shared `config.php`), `live`
exit 0, and only `link_live.sh` objected ("more than one release is live under …/public_html"). Whether the real host
gives this shape is not known from here, but the text expects it.
*Instead:* part 1 says how to get two app folders (for example: add the practice address as its own website in the
panel so that it gets its own `domains/PRACTICE-SITE/` folder), and `switch.sh install` refuses when the web folder's
parent already holds a live release of another address.

### Should fix before the real site

**S1. A migration that fails halfway has no recovery text, and `live` does not refuse.**
`tools/release/switch.sh` (`live`), RELEASE.md part 3 and 4, RUNBOOK "Putting a new version online".
Simulated with a migration failing at its third statement: `switch.sh migrate` exit 1 with a raw
`SQLSTATE[42S02] … doesn't exist`; a second try fails differently (`Duplicate column name`); the database keeps the
half. The site stayed up on the old release throughout. But `sh switch.sh live` then made the half-migrated release
live, exit 0, and health said ok. What worked: `back` (if live was pressed), relink, `restore.sh` with the backup taken
before the release, then `nightly.php --accept-clock-jump` and `maintenance off` (under 10 seconds here).
*Instead:* `live` refuses while `migrate --status` shows a waiting file; `migrate` prints "The site is still running
the old version. Do not go live. …" after an error; RELEASE part 4 gets the recovery steps.

**S2. After "back" across a migration, backups stop.**
RUNBOOK.md:56-58 (relink after every "back").
The old release serves the newer database correctly (teacher, student, owner calls and `/sync` all 200). But after
the relink its `backup.php` exits 1: "The file of the applied change 0010_reports.sql is missing here … no backup was
made." No backup is written until a new release is live; health turns late after 26 hours.
*Instead:* the backup of an older release still writes the file and says the warning, or the runbook says "after a
back, do not relink; keep the links on the newer release until the fixed release is live".

**S3. `back` is a toggle, and `tidy` can keep the bad release and delete the good one.**
RELEASE.md:182, :193; `tools/release/switch.sh`.
A second `back` returns to the release just left, exit 0, no warning. After "live (bad), back", `tidy` kept
`previous: <the bad one>` and deleted the older good release.
*Instead:* `back` says what it is about to leave and return to; `tidy` never deletes the release that was live before
the current one in time order, and names what it will delete before doing it.

**S4. When a night job fails, nobody is told.**
RUNBOOK.md:64-78.
Wrong database password: both jobs exit 1, the raw SQL error is in the log, health 503. A dangling `~/snowday-app`
link (the B3 case, or a forgotten relink): "Could not open input file", **nothing** in the logs, and health stays ok
until 26 hours have passed. "Let an uptime checker look at it" (line 78) has no how-to, and nothing says where the
host shows a cron job's output.
*Instead:* three lines on setting up a free checker on `/api/v1/health`, and "the cron page shows each job's last
output: look there if health says late".

**S5. The practice site gets no cron lines, so it turns red by itself.**
RUNBOOK.md:67-70; `2-practice-days.html:42`, `:79`.
The table has lines for `snowday-app` only. 26 hours after day 1 the practice site's health is 503 "late", and
`check_site.py` fails on any later practice release (the B1 message again).
*Instead:* either two more lines for `practice-app`, or the sheet says to run the two practice jobs by hand each
morning.

**S6. The emergency copy does not do what its line says.**
RELEASE.md:218.
Built and unpacked as written (exit 0, 5.9 MB). The line says "The game then plays without sign-in", but the copy
finds `~/snowday-app` and answers with that release's server: `accounts_mode optional`, picture login on. On the
practice address this is the **real** site's server (its log shows the calls; only the address check refused
changes). There is also no way back written down (which files to delete, put `old-htaccess.txt` back).
*Instead:* add `php ~/snowday-app/bin/flags.php accounts_mode off` to the line if guest play is meant, say "real
address only", and add the way back.

**S7. The safety list cannot be run on the practice site.**
RUNBOOK.md:178-198; `1-go-no-go.html:22`.
All gate commands ran here from the project folder and each ends in a plain line: `refusal_test.php` "all good"
(183 s), `delete_test.php`, `nightly_test.php`, `health_test.php`, `restore_check.py` (275 s), `runbook_check.py`
(52 s) all "all good", `tools/test_release.py` "ALL RELEASE CHECKS PASSED". But none of them is in the release zip;
they need `server/dev.py` and a local config. So every ticked line is evidence from the build computer, which the
table says, and the owner's own lines are things to look at, not commands. Two rows need work: line 192 ("60 children
at once on the practice site, with `/sync`") has no command the owner can run (`load_test.py` signs in with the local
test sign-in only; its own header, `server/tests/gate/load_test.py:8`, asks for "a test sign-in switched on there",
which no config allows); line 184 ("green on the version that goes online") does not say where to look.
*Instead:* drop or reword line 192 (see the load section for a number to put there), and give line 184 the three
clicks.

**S8. The project's own load check fails on `main`.**
`server/tests/gate/load_test.py:21`; RUNBOOK.md:191-192.
`load_test.py --minutes 3 --students 75`: 1,519 calls, 0 errors, p50 14 ms, p95 43 ms, exit **1**: "BUDGET BROKEN:
16.6 queries for one sync, budget 8". Line 191 still says "No `/sync` in it yet". Either the budget is from before
`/sync` carried answers, or sync grew.
*Instead:* decide which, then fix the budget or the code, and line 191.

**S9. "If account saves are switched on" / "If reports are switched on" never say where.**
`2-practice-days.html:66`, `:71`.
Both hang on one switch: owner page → Site → "Answers go to the server" (`answers_upload`), off after setup. With it
off, the day 2 report steps are skipped without anyone deciding so.
*Instead:* name the switch, and say whether the pilot runs with it on.

**S10. Entering the school's addresses asks questions the runbook does not prepare.**
RUNBOOK.md:48.
A student rule on an ending that staff also use answers `409 ending_in_use` ("Grown-ups use this ending too. New
people there would all become students."); a staff ending answers `409 confirm_staff_ending` first. Both are right,
and both stop a reader who was told only "enter the school's student addresses, and the staff domain".
*Instead:* two sentences: which ending is which when students and staff share one, and what the two questions mean.

**S11. "Letting parents in" opens less than it reads.**
RUNBOOK.md:149-153, :194; `server/src/Classes/Agreement.php:19`, `:47`.
`parent_approval on` lets teachers approve parents. The per-child agreement step stays shut on every site that is not
local (`IN_POLICY = false`), and a parent with a personal mail account met `school_not_open` under `pilot`. That may
be intended (the last merge says so); the runbook does not say it, and the go/no-go line "Parents are in the pilot"
can be ticked while that step is shut.
*Instead:* one sentence on what parents can and cannot do in the pilot after the switch.

**S12. Nothing reminds the owner to relink.**
RUNBOOK.md:56-60; `tools/release/switch.sh` (`live`, `back`).
The relink is in RUNBOOK only; RELEASE part 3 ends at the check, and `switch.sh live` / `back` print nothing about
it. Forgetting it gives S4's silent case.
*Instead:* `live` and `back` print the loop as their last line; RELEASE 3A/3B get it as a step.

### Small

1. `docs/RELEASE.md:27`: only the file is set to 600; the `snowday-private` folder came out 775. Add "and the folder
   to 700".
2. `/legal` redirects to `/legal/`, which is 403.
3. `check_site.py` on an address that does not answer prints a Python traceback, not a sentence.
4. `snowday-run.php NAME migrate` with the word NAME left in says "no live release is named in the .htaccess file",
   which points the wrong way; a wrong version says it well.
5. `flags.php acounts_mode off` says `acounts_mode cannot be "off"`; it should say there is no such switch.
6. `restore.sh` prints the same file name twice in "Whoever is in … will be deleted again".
7. While a restore is unfinished, `nightly.php` exits 1 with the raw "Table app_kv doesn't exist"; `backup.php` and
   `restore.sh` say it properly.
8. Backups are pruned by count (14 files), not by day: two runs a day halve the history. "Twice does no harm" is true
   for the data, not for the history.
9. RELEASE 3A step 4 (`:135`) tells the reader to use `class_kinds` "in the command below" before the cron mechanism
   is explained; it does not say the cron kind must take a full command with arguments.
10. RELEASE 3A step 5 does not say what to do when the web folder has no `.htaccess` yet; 3B step 2 does not say how to
    upload a folder.
11. The name of a practice build (`p-…`) is never explained; it is the folder name under `dist/release/`.
12. With neither a tag nor a values file, the legal message comes first; fine, but RELEASE reads as if the tag is
    checked first.
13. `server/tests/gate/load_test.py:8`: the header describes a staging run the code cannot do.
14. `tools/release/apache_sim.py:62`: `Site(env=…)` cannot override `PHP_CLI_SERVER_WORKERS` (TypeError). Test tool
    only.

### What held (so nobody re-checks it)

- **Build:** practice build with the DRAFT banner; all seven refusals exit 1 with a sentence that names the part to
  read (no values file, `--legal-draft` without `--practice`, tag with empty values, blanks filled but not approved,
  pages approved but words not, an uncommitted file). `legal_fill.py` catches "yes" in place of a date and a broken
  comma, with the line number.
- **Nothing private over HTTP:** config, logs, backups, `.git`, migrations, `server/bin`, `snowday-run.php`, folder
  listings and path tricks all 403/404/400, on the practice and the real stand-in. `2-server.zip` unpacked into the
  web folder by mistake is still shut by its own `.htaccess`. Public by design: `/release.json` (commit hash) and
  `/files.sha256`.
- **Database:** from nothing (10 files, both guards active, with one all-rights user and with two users); rerun "0
  applied now"; from an older release with 154 users and 26,345 answers, 0010 to 0012 in 0.34 s while the old release
  kept answering.
- **Defaults after setup:** `parent_approval off`, `student_signup pilot`, `ledger_enforce off` (and the owner page
  refuses to set it: 422), `answers_upload off`, `maintenance off`.
- **Guest fallback (D109):** `accounts_mode off` on the practice site: bootstrap says off, picture sign-in answers
  "Accounts are not switched on yet. You can keep playing.", and `optional` brings it back.
- **Night jobs:** both lines, run twice the way cron runs them (no HOME, from `/`): exit 0, same result.
- **Restore:** after deleting a child by script, a class on the teacher page, a class by script, a 40-day waiting
  adult (nightly) and a parent's take-back, the backup from before all of it was put back: "7 deleted before and back
  again … 1 agreements of parents taken back … Deleted again", `RESTORED`, in 9 s. All of them were gone afterwards,
  the kept child's card still worked, the site answered. A restore killed after 3 s left guest play, a 503 health, and
  a file that names the next command; the same command finished it. The real database asks for its name to be typed.
- **Rollback:** `back` is one step and the old release works on the newer database.

## Load

Tool: `13-load.py` (ours; the project's `load_test.py` cannot do picture logins). 75 children sign in with **picture
cards** (class code, name, pictures) within 60 seconds, then each sends one `/sync` about every 30 seconds (three
answers with coins, and a "still here" beat) and asks `/me/config` again about every 30 seconds; three teachers keep
a class's live view open. Site in `staging` mode, 26,000 answers already in the database, calls straight to PHP.
This machine has 32 cores and was busy with other work (load 25 to 45) during the runs, so the times are, if
anything, pessimistic for this machine; the CPU seconds are the steadier number.

| Run (4 minutes each) | Calls | Per second | p50 | p95 | p99 | Slowest | Errors | CPU per call | One core used |
|---|---|---|---|---|---|---|---|---|---|
| 75 children, **1 PHP worker** | 1,557 | 6.4 | 34 ms | 108 ms | 177 ms | 286 ms | 0 | 28.8 ms | 18 % |
| 75 children, **4 PHP workers** | 1,557 | 6.4 | 28 ms | 86 ms | 148 ms | 270 ms | 0 | 28.0 ms | 18 % |
| 75 children, 4 workers, PHP **and** database pinned to **one core** | 1,539 | 6.3 | 22 ms | 83 ms | 135 ms | 218 ms | 0 | 23.6 ms | 15 % |
| 125 children, same one core | 2,473 | 10.2 | 30 ms | 108 ms | 157 ms | 367 ms | 0 | 23.1 ms | 24 % |
| 75 children all signing in within **5 seconds**, one core (90 s) | 838 | 9.1 | 34 ms | 126 ms | 177 ms | 225 ms | 0 | 19.4 ms | 18 % |

- **Slowest call:** `POST /sync`, p50 48 to 55 ms, p95 119 to 135 ms, worst 367 ms. Then picture sign-in (p50 24 to
  37 ms). From class code to ready (five calls): p50 0.09 to 0.12 s, worst 0.6 s; with everyone inside 5 seconds, p50
  0.22 s, worst 0.67 s.
- **Errors, limits:** none. No 429 although all children came from one address, as a school's would.
- **Database:** 0 lock waits, 0 deadlocks, 0 slow queries. At most 3 or 4 connections at once (one per PHP worker;
  each call opens its own, about 1,800 in 4 minutes), far from any limit. About 22 statements per call on average.
- **Memory:** PHP 25 to 38 MB per worker (125 MB for 4 workers and the parent); the database 180 to 220 MB with stock
  settings.
- **The project's own check** (Google-style test sign-in, 75 children, 3 minutes): 1,519 calls, 8.4 a second, p50
  14 ms, p95 43 ms, 0 errors, but exit 1 on its query budget (S8).

**Is a 1-core, small-memory VPS enough for 50 to 75 at once? Probably yes for the CPU, with room; the memory is the
part to watch. Not a promise.** The reasoning: 75 children cost about 0.15 to 0.18 of one of this machine's cores. A
cheap shared core is perhaps 2 to 4 times slower; that gives 30 % to 70 % of the core for 75 children, and 20 % to
50 % for 50. One worker served all 75 here, so the worker count is not the limit; two to four is right for one core.
For memory, 1 GB holds the database (about 250 to 400 MB), four workers (about 150 MB) and the system; 512 MB would be
tight and would need the database's memory turned down.
**Limits of this answer:** the calls and their rhythm are our model of a lesson, not a recording of one (the game's
real rhythm may be busier); the stand-in used PHP's built-in server, not the host's web server with HTTPS; a rented
core can be much slower at busy hours, and a shared plan may cap processes; the data set was small (154 people). Past
about 5 times slower than this machine, the first minute of a lesson would feel slow (seconds, not errors). The real
answer is ten minutes of the same script against the practice address, which needs a way to sign test children in
there (S7).

## What only the real host can tell us

1. Which folders the panel gives two subdomains: one app folder or two (B6).
2. Whether the database user may create triggers (both guards "active" after `migrate`), and what MariaDB 12.3 does
   differently from 11.8.
3. Whether PHP may start other programs (`backup.php` needs it; RUNBOOK.md:73 has the other way), and whether
   `mariadb-dump`, `openssl`, `gzip`, `unzip` and `sha256sum` are there.
4. The cron form: what "kind PHP" puts in front, whether a command with arguments needs "Custom", and where a job's
   output is shown.
5. Whether the web server honours every `.htaccess` line (rewrite, `Require all denied`, headers), on Apache or
   LiteSpeed; fetch the private paths again with `check_site.py` there.
6. How long PHP keeps an edited `config.php` (here 2 seconds; a host may keep it until a restart).
7. The permissions the File Manager gives unpacked files and new folders.
8. The host's clock (`date`): the cron hours assume UTC.
9. Real Google sign-in: the client ID, both addresses as origins, the first sign-in becoming the owner.
10. The school's network: one public address for a whole class against the sign-in limits, and whether the site opens
    at all there.
11. The real speed: the first sign-in of a class on the practice address, by stopwatch, and `/api/v1/health` during it.
12. Whether a backup made on the host opens in the practice site (go/no-go line 188).

## Every command, with its exit code

`~` is the stand-in's home folder, `~3` the third site's, `PC~` the stand-in for the owner's PC, `PROJECT` the clone,
`SCRATCH` the rehearsal's folder. "cron" in front means: run with an empty environment from `/`, as cron does. Exit 1
is the expected answer for every refusal and failure test (rows 4 to 20, 38, 39, 113 to 118, 126, 127, 141, 156, 157).
The rows where exit 1 was **not** wanted: 23 and 24 (B4), 32, 33 and 40 (first-release check, B1), 43 and 44 (B3),
75 (S2), 80 and 81 (S1), 145 (S8), 153 (B6). Row 83 shows the opposite fault: `live` exit 0 on a half-migrated database (S1).

| # | Exit | Step | Command |
|---|---|---|---|
| 1 | 0 | 2.2 git checkout main | `git checkout main` |
| 2 | 0 | 2.2 git pull | `git pull` |
| 3 | 0 | 2.2 practice build, draft | `python3 tools/release/release.py --practice --legal-draft` |
| 4 | **1** | 2.3 real build, no tag | `python3 tools/release/release.py` |
| 5 | **1** | 2.3 real build --legal-draft | `python3 tools/release/release.py --legal-draft` |
| 6 | **1** | 2.3 practice build, no draft, no values | `python3 tools/release/release.py --practice` |
| 7 | 0 | 2.2 git tag | `git tag v2027.01.1` |
| 8 | **1** | 2.3 real build, tag, no values file | `python3 tools/release/release.py` |
| 9 | 0 | 2A.1 legal_fill start | `python3 tools/release/legal_fill.py start PC~/snowday-private/legal-values.json` |
| 10 | **1** | 2A.3 legal_fill check (empty) | `python3 tools/release/legal_fill.py check PC~/snowday-private/legal-values.json` |
| 11 | **1** | 2.3 real build, tag, EMPTY values | `python3 tools/release/release.py` |
| 12 | **1** | 2A.3 check (blanks only) | `python3 tools/release/legal_fill.py check PC~/snowday-private/legal-values.json` |
| 13 | **1** | 2.3 real build, blanks filled, nothing approved | `python3 tools/release/release.py` |
| 14 | **1** | 2.3 real build, pages approved, words not | `python3 tools/release/release.py` |
| 15 | 0 | 2A.3 check (all site things done) | `python3 tools/release/legal_fill.py check PC~/snowday-private/legal-values.json` |
| 16 | **1** | 2A.3 check (approval typed as yes) | `python3 tools/release/legal_fill.py check PC~/snowday-private/legal-values.json` |
| 17 | **1** | 2A.3 check (comma deleted by mistake) | `python3 tools/release/legal_fill.py check PC~/snowday-private/legal-values.json` |
| 18 | **1** | 2.3 real build with a stray file | `python3 tools/release/release.py` |
| 19 | 0 | 2.2 REAL build v2027.01.1 | `python3 tools/release/release.py` |
| 20 | **1** | 3B.3 install without practice prefix (no release.conf) | `sh switch.sh install` |
| 21 | 0 | 3B.3 practice install | `sh switch.sh install` |
| 22 | 0 | 3B.3 practice install again | `sh switch.sh install` |
| 23 | **1** | 3B.3 class_kinds, config blanks left | `php ~/domains/practice.example/snowday-run.php p-49b91bc40b class_kinds` |
| 24 | **1** | 3B.3 migrate, config blanks left | `sh switch.sh migrate` |
| 25 | 0 | 3B.3 class_kinds on an EMPTY database | `php ~/domains/practice.example/snowday-run.php p-49b91bc40b class_kinds` |
| 26 | 0 | 3B.3 practice migrate (from nothing) | `sh switch.sh migrate` |
| 27 | 0 | 3B.3 class_kinds after migrate | `php ~/domains/practice.example/snowday-run.php p-49b91bc40b class_kinds` |
| 28 | 0 | 3B.3 practice migrate again | `sh switch.sh migrate` |
| 29 | 0 | 3B.3 practice live | `sh switch.sh live` |
| 30 | 0 | 3B.3 practice live again | `sh switch.sh live` |
| 31 | 0 | status | `sh switch.sh status` |
| 32 | **1** | 3B.4 check_site practice (live) | `python3 tools/release/check_site.py http://127.0.0.1:18090 --release dist/release/p-49b91bc40b` |
| 33 | **1** | 3B.4 check_site practice (live) | `python3 tools/release/check_site.py http://127.0.0.1:18090 --release dist/release/p-49b91bc40b` |
| 34 | 0 | 3A.3 check_site real --preview | `python3 tools/release/check_site.py http://127.0.0.1:18091 --release dist/release/v2027.01.1 --preview` |
| 35 | 0 | 3A.4 class_kinds by cron (real, empty) | `cron php ~/domains/game.example/snowday-run.php v2027.01.1 class_kinds` |
| 36 | 0 | 3A.4 migrate by cron (real) | `cron php ~/domains/game.example/snowday-run.php v2027.01.1 migrate` |
| 37 | 0 | 3A.4 guards by cron (real) | `cron php ~/domains/game.example/snowday-run.php v2027.01.1 guards` |
| 38 | **1** | 3A.4 migrate with a wrong version name | `cron php ~/domains/game.example/snowday-run.php v2027.01.9 migrate` |
| 39 | **1** | 3A.4 migrate with NAME left as the word NAME | `cron php ~/domains/game.example/snowday-run.php NAME migrate` |
| 40 | **1** | 3A.6 check_site real (live, first release) | `python3 tools/release/check_site.py http://127.0.0.1:18091 --release dist/release/v2027.01.1` |
| 41 | 0 | RB new-version 3: load_skills (practice) | `php ~/practice-app/bin/load_skills.php` |
| 42 | 0 | RB first-time 4: key as written | `bash -c [ -s ~/snowday-private/backup.key ] // (umask 077; openssl rand -hex 32 > ~/snowday-private/backup.key)` |
| 43 | **1** | RB first-time 4: backup as written | `php ~/snowday-app/bin/backup.php` |
| 44 | **1** | RB first-time 4: nightly as written | `php ~/snowday-app/bin/nightly.php` |
| 45 | 0 | RB first-time 4 (practice names): key | `bash -c [ -s ~/practice-private/backup.key ] // (umask 077; openssl rand -hex 32 > ~/practice-private/backup.key)` |
| 46 | 0 | RB first-time 4 (practice): first backup | `php ~/practice-app/bin/backup.php` |
| 47 | 0 | RB first-time 4 (practice): first nightly | `php ~/practice-app/bin/nightly.php` |
| 48 | 0 | RB 7 flags picture_login on | `php ~/practice-app/bin/flags.php picture_login on` |
| 49 | 0 | RB 7 flags student_signup pilot | `php ~/practice-app/bin/flags.php student_signup pilot` |
| 50 | 0 | RB 7 flags accounts_mode optional | `php ~/practice-app/bin/flags.php accounts_mode optional` |
| 51 | 0 | RB 7 flags (show) | `php ~/practice-app/bin/flags.php` |
| 52 | 0 | check_site practice after first jobs | `python3 tools/release/check_site.py http://127.0.0.1:18090 --release dist/release/p-49b91bc40b` |
| 53 | 0 | old release build (9efb9e7, practice draft) | `python3 tools/release/release.py --practice --legal-draft` |
| 54 | 0 | upg: old install | `sh switch.sh install` |
| 55 | 0 | upg: old migrate | `sh switch.sh migrate` |
| 56 | 0 | upg: old live | `sh switch.sh live` |
| 57 | 0 | upg: seed old data | `php PROJECT-old/server/bin/seed.php` |
| 58 | 0 | upg: link_live (old) | `bash ~/domains/upgrade.example/snowday-app-p-9efb9e7454/bin/link_live.sh` |
| 59 | 0 | upg: load_skills (old) | `php ~3/practice-app/bin/load_skills.php` |
| 60 | 0 | upg: first backup (old release) | `php ~3/practice-app/bin/backup.php` |
| 61 | 0 | upg: first nightly (old release) | `php ~3/practice-app/bin/nightly.php` |
| 62 | 0 | upg RB1: backup before the new version | `bash ~3/practice-app/bin/backup.sh` |
| 63 | 0 | upg 3B: install new | `sh switch.sh install` |
| 64 | 0 | upg 3B: class_kinds (old data, before migrate) | `php ~/domains/upgrade.example/snowday-run.php p-49b91bc40b class_kinds` |
| 65 | 0 | upg 3B: migrate 0009 -> 0012 with data | `sh switch.sh migrate` |
| 66 | 0 | upg 3B: class_kinds after migrate | `php ~/domains/upgrade.example/snowday-run.php p-49b91bc40b class_kinds` |
| 67 | 0 | upg 3B: live (new) | `sh switch.sh live` |
| 68 | 0 | upg RB3: link_live loop | `bash -c for a in ~/domains/upgrade.example/snowday-app-*; do [ -f "$a/bin/link_live.sh" ] && bash "$a/bin/link_live.sh"; done` |
| 69 | 0 | upg RB3: load_skills | `php ~3/practice-app/bin/load_skills.php` |
| 70 | 0 | upg: check_site new live | `python3 tools/release/check_site.py http://127.0.0.1:18092 --release dist/release/p-49b91bc40b` |
| 71 | 0 | upg 4: switch.sh back | `sh switch.sh back` |
| 72 | 0 | upg 4: status | `sh switch.sh status` |
| 73 | 0 | upg 4: link_live after back | `bash ~/domains/upgrade.example/snowday-app-p-9efb9e7454/bin/link_live.sh` |
| 74 | 0 | upg 4: OLD nightly on the 0012 database | `php ~3/practice-app/bin/nightly.php` |
| 75 | **1** | upg 4: OLD backup on the 0012 database | `php ~3/practice-app/bin/backup.php` |
| 76 | 0 | upg 4: back again (toggles forward) | `sh switch.sh back` |
| 77 | 0 | upg: link_live | `bash ~/domains/upgrade.example/snowday-app-p-9efb9e7454/bin/link_live.sh` |
| 78 | 0 | bad RB1: backup first | `bash ~3/practice-app/bin/backup.sh` |
| 79 | 0 | bad: install | `sh switch.sh install` |
| 80 | **1** | bad: migrate (fails half way) | `sh switch.sh migrate` |
| 81 | **1** | bad: migrate again | `sh switch.sh migrate` |
| 82 | 0 | bad: migrate --status via snowday-run | `php ~/domains/upgrade.example/snowday-run.php p-a12590754d migrate --status` |
| 83 | 0 | bad: does 'live' refuse after a failed migrate? | `sh switch.sh live` |
| 84 | 0 | bad: night backup with the half-migrated database (links still at the release before) | `php ~3/practice-app/bin/backup.php` |
| 85 | 0 | bad: back to the good release | `sh switch.sh back` |
| 86 | 0 | bad: link_live | `bash ~/domains/upgrade.example/snowday-app-p-49b91bc40b/bin/link_live.sh` |
| 87 | 0 | restore: list | `bash ~3/practice-app/bin/restore.sh` |
| 88 | 0 | restore: dry (says what it would do) | `bash ~3/practice-app/bin/restore.sh ~3/practice-private/backups/snowday-daily-20261223-202604.sql.gz.enc u000_upg` |
| 89 | 0 | restore: --yes | `bash ~3/practice-app/bin/restore.sh ~3/practice-private/backups/snowday-daily-20261223-202604.sql.gz.enc u000_upg --yes` |
| 90 | 0 | restore: nightly --accept-clock-jump | `php ~3/practice-app/bin/nightly.php --accept-clock-jump` |
| 91 | 0 | restore: maintenance off | `php ~3/practice-app/bin/flags.php maintenance off` |
| 92 | 0 | tidy | `sh switch.sh tidy` |
| 93 | 0 | gate: dev-up (4 s) | `python3 server/dev.py up` |
| 94 | 0 | gate: dev-seed (2 s) | `python3 server/dev.py seed` |
| 95 | 0 | gate: dev-check (0 s) | `python3 server/dev.py check` |
| 96 | 0 | gate: refusal (183 s) | `php server/tests/gate/refusal_test.php` |
| 97 | 0 | gate: delete (4 s) | `php server/tests/gate/delete_test.php` |
| 98 | 0 | gate: nightly (10 s) | `php server/tests/gate/nightly_test.php` |
| 99 | 0 | gate: health (0 s) | `php server/tests/gate/health_test.php` |
| 100 | 0 | real RB3: link_live after moving the stray key | `bash ~/domains/game.example/snowday-app-v2027.01.1/bin/link_live.sh` |
| 101 | 0 | real RB3: load_skills | `php ~/snowday-app/bin/load_skills.php` |
| 102 | 0 | real RB4: key | `bash -c [ -s ~/snowday-private/backup.key ] // (umask 077; openssl rand -hex 32 > ~/snowday-private/backup.key)` |
| 103 | 0 | real RB4: first backup | `php ~/snowday-app/bin/backup.php` |
| 104 | 0 | real RB4: first nightly | `php ~/snowday-app/bin/nightly.php` |
| 105 | 0 | real RB7: flags picture_login on | `php ~/snowday-app/bin/flags.php picture_login on` |
| 106 | 0 | real RB7: flags student_signup pilot | `php ~/snowday-app/bin/flags.php student_signup pilot` |
| 107 | 0 | real RB7: flags accounts_mode optional | `php ~/snowday-app/bin/flags.php accounts_mode optional` |
| 108 | 0 | 3A.6 check_site real after first jobs | `python3 tools/release/check_site.py http://127.0.0.1:18091 --release dist/release/v2027.01.1` |
| 109 | 0 | cron (run 1): nightly.php | `/usr/bin/php ~/snowday-app/bin/nightly.php` |
| 110 | 0 | cron (run 1): backup.php | `/usr/bin/php ~/snowday-app/bin/backup.php` |
| 111 | 0 | cron (run 2): nightly.php | `/usr/bin/php ~/snowday-app/bin/nightly.php` |
| 112 | 0 | cron (run 2): backup.php | `/usr/bin/php ~/snowday-app/bin/backup.php` |
| 113 | **1** | cron (password changed): nightly.php | `/usr/bin/php ~/snowday-app/bin/nightly.php` |
| 114 | **1** | cron (password changed): backup.php | `/usr/bin/php ~/snowday-app/bin/backup.php` |
| 115 | 0 | cron (backups folder not writable): nightly.php | `/usr/bin/php ~/snowday-app/bin/nightly.php` |
| 116 | 0 | cron (backups folder not writable): backup.php | `/usr/bin/php ~/snowday-app/bin/backup.php` |
| 117 | **1** | cron (dangling link): nightly.php | `/usr/bin/php ~/snowday-app/bin/nightly.php` |
| 118 | **1** | cron (dangling link): backup.php | `/usr/bin/php ~/snowday-app/bin/backup.php` |
| 119 | 0 | del: THE backup (night job) | `php ~3/practice-app/bin/backup.php` |
| 120 | 0 | del: delete_student (look) | `php ~3/practice-app/bin/delete_student.php Mitten Room Acorn A.` |
| 121 | 0 | del: delete_student --yes | `php ~3/practice-app/bin/delete_student.php Mitten Room Acorn A. --yes` |
| 122 | 0 | del: delete_class (look) | `php ~3/practice-app/bin/delete_class.php Scarf Room` |
| 123 | 0 | del: delete_class --yes | `php ~3/practice-app/bin/delete_class.php Scarf Room --yes` |
| 124 | 0 | del: nightly | `php ~3/practice-app/bin/nightly.php` |
| 125 | 0 | restore2: list | `bash ~3/practice-app/bin/restore.sh` |
| 126 | **1** | restore2: backup while not finished | `php ~3/practice-app/bin/backup.php` |
| 127 | **1** | restore2: nightly while not finished | `php ~3/practice-app/bin/nightly.php` |
| 128 | 0 | restore2: restore.sh without anything (names the file?) | `bash ~3/practice-app/bin/restore.sh` |
| 129 | 0 | restore2: --yes again | `bash ~3/practice-app/bin/restore.sh ~3/practice-private/backups/snowday-daily-20261223-203225.sql.gz.enc u000_upg --yes` |
| 130 | 0 | restore2: nightly (plain, before accept) | `php ~3/practice-app/bin/nightly.php` |
| 131 | 0 | restore2: nightly --accept-clock-jump | `php ~3/practice-app/bin/nightly.php --accept-clock-jump` |
| 132 | 0 | restore2: maintenance off | `php ~3/practice-app/bin/flags.php maintenance off` |
| 133 | 0 | restore3: again --yes | `bash ~3/practice-app/bin/restore.sh ~3/practice-private/backups/snowday-daily-20261223-203225.sql.gz.enc u000_upg --yes` |
| 134 | 0 | RB6: list the real site's backups from practice | `bash ~/practice-app/bin/restore.sh ~/snowday-private` |
| 135 | 0 | RB6: say what it would do | `bash ~/practice-app/bin/restore.sh ~/snowday-private/backups/snowday-daily-20261223-203110.sql.gz.enc u000_practice` |
| 136 | 0 | RB6: --yes | `bash ~/practice-app/bin/restore.sh ~/snowday-private/backups/snowday-daily-20261223-203110.sql.gz.enc u000_practice --yes` |
| 137 | 0 | RB6: without BACKUP_KEY (forgotten) | `bash ~/practice-app/bin/restore.sh ~/snowday-private/backups/snowday-daily-20261223-203110.sql.gz.enc u000_practice` |
| 138 | 0 | RB6: nightly --accept-clock-jump (practice) | `php ~/practice-app/bin/nightly.php --accept-clock-jump` |
| 139 | 0 | RB6: maintenance off (practice) | `php ~/practice-app/bin/flags.php maintenance off` |
| 140 | 0 | guard: practice backup into the REAL database, no --yes | `bash ~/snowday-app/bin/restore.sh ~/practice-private/backups/snowday-daily-20261223-202245.sql.gz.enc u000_real` |
| 141 | **1** | guard: the same with --yes and nothing typed | `bash ~/snowday-app/bin/restore.sh ~/practice-private/backups/snowday-daily-20261223-202245.sql.gz.enc u000_real --yes` |
| 142 | 0 | gate: restore_check (275 s) | `python3 server/tests/gate/restore_check.py` |
| 143 | 0 | gate: runbook_check (52 s) | `python3 server/tests/gate/runbook_check.py` |
| 144 | 0 | gate: dev-seed2 (5 s) | `python3 server/dev.py reset` |
| 145 | **1** | gate: load_test (187 s) | `python3 server/tests/gate/load_test.py --minutes 3 --students 75 --out SCRATCH/logs/gate-load.json` |
| 146 | 0 | gate: test_release (37 s) | `python3 tools/test_release.py` |
| 147 | 0 | gate: dev-down (2 s) | `python3 server/dev.py down` |
| 148 | 0 | 7: git checkout VERSION | `git checkout -q v2027.01.1` |
| 149 | 0 | 7: make_web.py --legal-values | `python3 tools/make_web.py --legal-values PC~/snowday-private/legal-values.json` |
| 150 | 0 | shared layout: real install | `sh switch.sh install` |
| 151 | 0 | shared layout: real migrate (which database?) | `sh switch.sh migrate` |
| 152 | 0 | shared layout: real live | `sh switch.sh live` |
| 153 | **1** | shared layout: link loop | `bash -c for a in ~/domains/*/snowday-app-*; do [ -f "$a/bin/link_live.sh" ] && bash "$a/bin/link_live.sh"; done` |
| 154 | 0 | sheet day 3: accounts_mode off (practice) | `php ~/practice-app/bin/flags.php accounts_mode off` |
| 155 | 0 | sheet day 3: accounts_mode optional (practice) | `php ~/practice-app/bin/flags.php accounts_mode optional` |
| 156 | **1** | flags: a typing mistake | `php ~/practice-app/bin/flags.php accounts_mode of` |
| 157 | **1** | flags: unknown switch | `php ~/practice-app/bin/flags.php acounts_mode off` |
| 158 | 0 | go/no-go: accounts_mode off (real) | `php ~/snowday-app/bin/flags.php accounts_mode off` |
| 159 | 0 | step 6 without BACKUP_KEY: look | `bash ~/practice-app/bin/restore.sh ~/snowday-private/backups/snowday-daily-20261223-203110.sql.gz.enc u000_practice` |
| 160 | 0 | step 6 without BACKUP_KEY: --yes | `bash ~/practice-app/bin/restore.sh ~/snowday-private/backups/snowday-daily-20261223-203110.sql.gz.enc u000_practice --yes` |
| 161 | 0 | after step 6: nightly --accept-clock-jump (practice) | `php ~/practice-app/bin/nightly.php --accept-clock-jump` |
| 162 | 0 | after step 6: maintenance off (practice) | `php ~/practice-app/bin/flags.php maintenance off` |

Not in the table (run outside the logger, all exit 0): starting and stopping the throwaway database and the three
stand-in web servers; the HTTP probes of `05-probe.sh` (results above); `13-load-setup.py` and the five load runs. The
gate run's steps are the rows marked "gate:".

## Cleaning up

All processes started for the rehearsal were stopped, and both rehearsal folders (the clone and stand-in under
`agent-tmp/deployreh`, and the temporary folder with the throwaway database) and the two `dev.py` copies made by the
gate run were deleted. Nothing in the product or in the owner's working copy was changed.

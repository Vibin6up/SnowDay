# Deploy rehearsal 2

Rehearsed 2026-12-23, as the owner, cold, from the new text only: the practice site, then the real site, on ONE stand-in
hosting account (two websites, two databases, one home folder, one fake crontab).

**What was tested.** Branch `worktree-agent-a5cccde2efd2fea24-r2` at `4e9be9e`, with `origin/main` `f39b9d4` merged in my clone.
**The merge had no conflict** (merge commit `9dccf6c` in the clone only). Two stand-in aids, so that the guide's own lines
could be typed: the clone's local `main` was moved to that merge (so `git checkout main; git pull` builds the merged state),
and the tag `v2027.01.1` exists in the clone only (never pushed). Releases built: `p-9dccf6c37e` (practice, draft banner) and
`v2027.01.1` (real, made-up privacy answers from a file outside the clone).

**Hard limits kept.** Nothing went to a real host, no real name, address or key was used (`*.example` only), nothing in the
product or in the owner's working copy was changed. Every command of this run was typed inside a private user, mount and
network namespace: there `/run/mysqld` is an empty folder of mine and the network is cut off, so `localhost`, the default
socket and port 3306 can only be my throwaway MariaDB. A guard checked namespace, socket owner and port owner before every
command. **The system MariaDB could not be reached and was not touched.**

One exception to "`*.example` only", said plainly: the server treats `gmail.com` in a special way, so to rehearse "a private
account" (B2) and the owner's first sign-in (N9) the pretend Google signed three invented `…@gmail.com` addresses. They
existed only inside the cut-off namespace and my throwaway database, were sent nowhere, and are masked in the kept logs.

## Verdict: ready after fixes

One sheet step cannot be done as written (N1, a one-line fix). Everything else in part 1 ran in order to "ALL GOOD", both
sites, and all six blockers of rehearsal 1 are closed. The two-site guard holds for every script I could turn against it;
two ways around it remain (N2, N3) and should be shut before the real site holds children's names.

## The six blockers

| | Was | Now | Evidence |
|---|---|---|---|
| B1 | health was red on a first release | **closed** | Before any job: `{"ok":true,…"jobs":{"nightly":"new","backup":"new"}}`, 200. `check_site.py` ends ALL GOOD with "note FIRST RELEASE: … Run them once now" and both commands, on both sites. Clock moved forward in SQL: with no job ever, `new` at 25 h, `never` and 503 at 27 h, `check_site.py` FAIL. After step 14 both say `ok`. (What is left: N8) |
| B2 | the sheet's teacher account was fenced out | **closed** | In a browser (pretend Google, see "How the teacher pages were rehearsed"): a school staff account (`hd` school.example, students' ending students.school.example) asked as teacher, was approved by the owner, made Mitten Room, chose Picture cards, added three children, printed three cards; the children signed in with the cards. A private Gmail account, approved the same way, is still refused: "Snow Day is not set up for your school yet, so no students can be added. Ask the owner of Snow Day to add your school." The sheet's fallback (the owner makes the class) works. (What is left: N1, N16) |
| B3 | the night-job links were made by hand | **closed** | `setup` made folder (700), `config.php` (600, three keys, right `env` and address) and `backup.key` for each site; `live` printed both arrow lines. With a real folder `~/snowday-private` in the way, `live` ended with exit 3, the exact `mv` and `link_live.sh` lines and "*** … IS LIVE, BUT THE NIGHT JOBS ARE NOT READY …"; doing what it said mended it. `setup` twice and `live` twice change nothing. A half-finished `setup` completes when typed again |
| B4 | steps were spread over three documents | **closed** | Part 1, steps 1 to 19, typed in order for both sites; `switch.sh check` ends READY, and names each thing TO DO when the config is blank, has a wrong password, a wrong database name or the example address |
| B5 | no steps for Google's client ID | **closed as text** | Part 1B, steps 1 to 8, an error table and "Without Google" are there. Not rehearsable without Google; where a first-timer would still be stuck is N10 |
| B6 | one site could work on the other's data | **closed for every script** | A practice release with a real config, and the reverse, refuse everywhere (`switch.sh check / migrate / live`, flags, nightly, backup, restore list, delete, export, lock, class_kinds), also with `SNOWDAY_CONFIG` pointed at the other site. A config whose `dsn` names the other site's database refuses with "This database belongs to practice.example, but this config is for game.example. Nothing was changed." `restore.sh` of one site refuses the other's database name. The subdomain-inside-a-site shape is refused by `setup`. **Two ways around remain: N2 and N3** |

## New findings

Severity words as in rehearsal 1. Lines are those of the merged state.

### BLOCKS the practice day

**N1. The sheet's switch "Answers go to the server" has no button.** `docs/testing/pilot/2-practice-days.html:42` (day 1,
step 2) and `1-go-no-go.html:35` (line 11) say: Owner > Site, switch "Answers go to the server" on. On that page the row
reads "Not changed on this page. Ask the person who looks after your server." and has no "Change" button:
`server/src/Owner/Switches.php:13-20` does not list `answers_upload`, `teach/js/owner-site.js:24` only shows it. No document
names the command. He is the server person, so he is stuck at the second step of day 1; Reports (day 2, step 13) then show
"No answers yet", and go / no-go line 11 becomes a No for a reason that is only a wrong sentence.
*Must change:* either give the owner page that switch, or write in both sheets and in `docs/RELEASE.md` step 17:
`php ~/practice-app/bin/flags.php answers_upload on` (tried: exit 0, the list shows `answers_upload on`).
It stops this step and the Reports test, not the rest of the day.

### Should fix before the real site

**N2. The website itself does not ask whose database it has.** `server/src/Core/PrivateConfig.php:63-70` checks the release
kind against `env` only; `site.name` is read by the scripts (`server/bin/common.php:71`) and never by the web side. With the
practice config's `dsn` edited to the real database, every script refused, but `https://practice…/api/v1/health` said
`ok` 200 and the practice address served bootstrap and class-code lookups from the real database. The reverse too: the real
address answered from the practice database and wrote 2 rows into its `rate_limits`. *Must change:* the web side compares
`site.name` with its own address (once per process or with the health call is enough) and answers "short break" otherwise;
health must not say `ok`.

**N3. A backup of one site can be put into the other, and nothing says so.** `server/bin/restore.sh:122,164-165`. The
runbook's line with the two names swapped (`BACKUP_KEY=~/practice-private/backup.key bash ~/snowday-app/bin/restore.sh
~/practice-private`) lists the practice backups for `u000_real`. The look says only "*** THIS IS THE LIVE DATABASE …"; with
`--yes` and the database name typed, a practice backup replaced the real database (a marker row proved it) and `site.name`
was rewritten to game.example. A safety copy was kept in `before-restore/`. *Must change:* a backup carries the site it was
made on; `restore.sh` names it in the look ("this is a backup of practice.example") and refuses to put another site's
backup into a production database; real into practice stays allowed.

**N4. `setup` with the wrong address leaves things behind, and says "Nothing has changed".** `tools/release/switch.sh:112-113`
writes the `.conf` file before the check of line 47.
- Real release, `setup practice.example`: exit 1 "belongs to the practice site already … Nothing has changed", but
  `~/snowday-real.conf` was written, so the right `setup game.example` then refuses until that file is deleted.
- Practice release, `setup game.example`: exit 0, a **staging** `config.php` and a `backup.key` in the real site's folder.
  Two days later the real release's `setup game.example` says "already there, left as it is" and "This is the real site";
  `check` and `live` refuse with "… the config beside it belongs to the PRACTICE site … The real site needs its own app
  folder", which is not the cause. The way out (delete `domains/game.example/snowday-private`, run `setup` again) is
  written nowhere.

*Must change:* check first, write afterwards; `setup` refuses when a config that is already there has another `env` or
address than the release, and says which folder to delete; the "somewhere else" refusal gives the `rm` line.

**N5. A database taken by the wrong site has no written way back.** `server/bin/migrate.php:87`, `server/bin/common.php:71`,
`docs/RELEASE.md` step 12. A practice config that names the real site's still empty database passes `check` ("it is new")
and `migrate`, which prints "This database belongs to practice.example from now on" without the database's name. Nothing
can stop that, but later the real site, with its correct `dsn`, is told "this database belongs to practice.example …
correct dbname in dsn": the wrong advice. *Must change:* `check` and `migrate` print the database's name in that line;
part 4's table row "belongs to …" adds: "if the name in `dsn` is right, the other site took this database while it was
empty: delete it in the panel, make it again, type `migrate`" (tried with DROP and CREATE: works).

**N6. After `back` across a database change, the older release cannot delete a child or finish a restore.**
`docs/RELEASE.md:333` ("every release is built so that the one before still works with it"), `server/bin/data/cli.php:172-176`.
A next version added one table (described in its data map, as a builder would). After `sh switch.sh back`: the site, the
night job and the backup work, but `delete_student.php` ends "The database holds something this script does not know, so
it cannot promise to delete everything: table rehearsal_note" (exit 1), and `restore.sh --yes` ends **NOT FINISHED with the
site shut in maintenance**; "Run the same command again" gives the same. What worked: `sh switch.sh live` in the newer
upload, then the same restore command (RESTORED), then the two closing commands. *Must change:* that message and part 4
say so ("made by a newer release: make that release live again, or use its folder's script"), or the older scripts leave
tables of newer migrations alone.

**N7. "The newest file on its list" can be the wrong backup.** `docs/RELEASE.md:349-350`. After a failed `migrate` the site
keeps running, so the night's backup is made of the half-changed database. Read the next morning, way 2 then restores that
file: NOT FINISHED ("table rehearsal_half"), site in maintenance. With the file that `migrate` wrote under "A backup first:
written: …" it ended RESTORED and the site was right again. The list calls both "nightly backup". *Must change:* way 2
says "the file `migrate` printed after *A backup first*"; better, the failed `migrate` prints the whole restore line.

**N8. The first morning's `ok` proves nothing about the timetable, and nobody looks at the practice site's.**
`server/src/System/Health.php:42-43`, `2-practice-days.html` day 3 step 7, `1-go-no-go.html` line 3, `server/RUNBOOK.md`
go / no-go row "Both jobs ran on the host by themselves". With step 14 typed in the evening and a cron line that never
runs, health still said `ok` the next morning (15 h); `late` and 503 came at 39 h. So a broken cron line on the real site
shows on January 2, the morning of the decision. The practice site runs the same two lines from December 29, but no sheet
step looks at its health in the morning. *Must change:* add to day 2 and day 3 "open the practice address's
`/api/v1/health`: both `ok`, and `cron_age_s` is smaller than the seconds since last night's job time"; or let health tell a
run by hand from a run by the timetable.

**N9. Step 18 has no "if not".** `docs/RELEASE.md:186-187`, config table line 116. With a typing mistake in `owner_email`,
or with a Google account on a mailbox that Google does not run (not Gmail, not Workspace: `server/src/Auth/Identity.php:39-43`),
the first sign-in shows "Are you a teacher or a parent?" and no "Owner". He is a teacher, presses "I'm a teacher", and
waits for an owner who does not exist. Tried: correcting `owner_email`, then "Sign out" and signing in again made that
account the owner. *Must change:* a line under step 18 saying exactly that, and "a Gmail or Google Workspace address" in
the table.

### Small

- **N10. Part 1B and the config table, read as a first-timer** (`docs/RELEASE.md:205-245`, `:110-121`):
  step 1: the first visit asks to agree to terms and may offer a paid trial; say "agree; no payment card is needed".
  Step 3: "Menu → Google Auth Platform" has no fallback when the menu looks different; add "or type Auth Platform into
  the search box at the top". Step 6: on December 29 the real address may not exist yet; say that it can be typed anyway.
  Step 7: "the `config.php` of both sites" when the real one is only made on December 31; say "the real one in step 10 on
  that day", and "`sh switch.sh check` no longer prints the note about the Google client ID". The error table has no row for
  "the button is there, I sign in, and I am asked teacher or parent" (N9). Step 8 of part 1: `scp … -P PORT ACCOUNT@HOST` is
  explained by "the SSH page"; a Windows PC is not mentioned.
- **N11. Raw error texts.** A lost quote mark in `config.php` gives `error: syntax error, unexpected identifier "default_tz",
  expecting "]"` with no file and no line (`server/bin/check_setup.php`); a `dsn` cut down to the name gives a raw PDO line;
  `live` with a blank config prints `SQLSTATE[HY000] [1698] Access denied for user 'CHANGE_ME_migrate'@'localhost'` before its
  sentence; an empty `config.php` is called "belongs to the REAL site ("env" is )". *Should say:* "config.php cannot be
  read near line N: a quote mark or comma is missing. Compare with the copy in your password manager."
- **N12. `backup.php` on screen says only "The backup failed (exit code 1)"** (`server/bin/backup.php:17`); the reason is in
  the log. Print the log's last line.
- **N13. `setup`'s example is always `game.example`** (`switch.sh:108`), also for a practice release: it invites the wrong
  address (N4). And the made `config.php` still begins "Production: copy to ~/snowday-private/config.php …"
  (`server/config.example.php:3`).
- **N14. A go-live cut off in the middle is not noticed.** One of my own commands was cut by a pipe (exit 141) after the
  `.htaccess` line and before the links. `switch.sh status` and `check` said nothing; the night jobs would have run the
  older release. `live` typed again mended it. *Should:* `status` and `check` compare the links with the live line.
- **N15. `live` after a failed `migrate` ends "Next: sh switch.sh migrate"** (`switch.sh:159`), against "do not type
  `migrate` again" three lines up in the guide. (A second `migrate` does print STOP HERE again.)
- **N16. Staff and students on sibling endings.** By the code (`server/src/Classes/JoinCalls.php:208`,
  `server/src/Auth/RosterTeacher.php:262-268`) the students' ending must be the staff account's Google domain or lie under
  it. `staff.school.example` beside `students.school.example` is refused, and the sheet's hint at day 1 step 8 ("does not
  fit this teacher's school") names no way out; the owner-account fallback stands only under step 4.
- **N17. `2A`: "Keep a copy beside `config.php` in `snowday-private` on the host"** (`docs/RELEASE.md:264-265`) does not say
  which site's folder; on December 30 the real one does not exist. A folder `~/snowday-private` made for it by hand is
  exactly what stops `live` later (B3's case).
- **N18. The refusal gate no longer sees a number hidden in a well-shaped random value.** See "The refusal gate" below.
- **N19. `server/RUNBOOK.md:152` still says "87 calls … about 7,800 requests"**; the gate now counts 101 calls and 9,771
  requests.
- **N20. Health says `ok` while a restore is NOT FINISHED and the site is shut**, until the jobs are 26 hours late. An uptime
  checker on `/api/v1/health` stays green.
- **N21. `snowday-uploads` is never tidied** (12 MB a release); `tidy` after a `back` also removes the release he just left,
  which is right but worth one sentence ("to return, type `install` in its upload again").

## What ran, in the order of the request

**(1) Breaking B6 and B3 on purpose.** Before `setup`, every verb refuses with "Begin with: sh switch.sh setup ADDRESS".
`setup` with no address, `https://`, capitals, a placeholder word or an address that is no website refuses in one sentence
and lists the websites. Wrong address: N4. Practice config on the real database and the reverse: scripts refuse, the web
side does not (N2); the empty-database case is N5. Real site's night jobs after practice-day leftovers (a `.conf` file, a
stray folder, a staging config): refuse or run rightly, never on the other site's data. `live` twice, `setup` twice: no
change. Half-finished `setup` (only the `.conf`; an empty `config.php`; a lost `backup.key`): typed again it completes;
an empty config is left as it is (N11). `env` changed by hand: the site answers "short break", every script and both
cron lines refuse with one sentence. Restore across sites: N3. **Nothing migrated, deleted or backed up over the other
site's data through a script; the one restore into the other site (N3) I did on purpose, with its `--yes` and typed name.**

**(2) The first release, the first night, the day after.** See B1 and N8. A job that silently never runs is found at 26 h
after the first database step if step 14 was skipped, and at 26 h after the run by hand otherwise.

**(3) The teacher pages** (not rehearsed by the builder). Day 1 of the sheet: step 2 fails (N1); steps 3 to 12 work as
written, word for word ("Approve as teacher", "Yes, let them in", "Mitten Room is ready", "Add 3 students", "Show the 3
cards", "Saved for Acorn A."). Day 2: class code, name, pictures, "Hi, Acorn!" works; five wrong tries give "Ask your teacher
to unlock your card", "Unlock" beside Cedar lets the same card in again; "New pictures" for Birch: the old card is refused
("Not quite … 4 tries left"), the new one works; Reports opens. Day 3 steps 2 and 3 (the emergency switch off and on): the
game shows no sign-in, then shows it again. **Not rehearsed:** playing a game, answers, coins, a second device, Wi-Fi off,
the lid, the tutorial, printing on paper, iPad.

**(4) Part 1B and the config values:** N9 and N10.

**(5) Backup, restore, going back, where the text changed.** Part 3 with a next version: `migrate` made "A backup first",
applied one file, `live` switched. `back` returns to the release before; a second `back` says there is nothing to go back
to; the panel way (the one line under `# LIVE:`) plus `link_live.sh` works. `tidy` lists, `tidy --yes` deletes. A database
step that fails half way: "failed part way", "STOP HERE", the site keeps running the old release, `live` refuses, a backup
made by the older release after `back` is written. Way 2 works with the right file (N7). "Putting a backup of the real site
into the practice site" works as written, ends RESTORED with its two commands; it also works when `BACKUP_KEY=` is
forgotten, because the key beside the backup is found. The emergency copy for guests: rename `.htaccess`, extract
`4-emergency-guests.zip`, the game opens at `/`; the way back restores the site. New: N6.

**(6) The refusal gate.** On the clean code: 101 calls, 22 kinds of caller, 9,771 requests, "all good", including its own
two new lines (a number by chance in a random value is no leak; a real one is caught in 18 places). **My own planted leak
is caught:** a refusal about a child of another class that carries that child's internal number in a field gave 166 FAIL
lines ("the reply (404) has the internal number 7700025 (student_other)") and exit 1. **A second plant is not caught
(N18):** a child's settings fingerprint (`ETag`) that begins with the child's internal number and is filled up to 16 hex
signs is served (seen directly: `ETag: "50680aa474"` for account 5) and the gate says "all good". That is the exemption
working as written: such a value cannot be told from chance by its shape. *Could tighten:* flag an exempt value that
begins or ends with a known number, or ask twice and flag a number that stands in the same place of a value that should
be random each time. `plant_faults.py`, `setup_check.py` and `tools/test_release.py` were not run.

**(7) Load:** skipped as asked. Nothing in this branch changes the calls that the load test measures; the builder leaves
S8 and sync's query count open, so rehearsal 1's numbers and its "do not promise" answer for the 1-core VPS stand.

## How the teacher pages were rehearsed

There is no Google here. On the practice stand-in the config was switched for the length of the test to `env` `local` with
a pretend Google key set (the server honours `google_keys` only with `local`), and a headless Chrome put a stub in place
of Google's button script, so the page's own sign-in code ran and the server checked a signed token as it would Google's.
Limits: the game does not talk to a server at `127.0.0.1`, so the pages were opened as `localhost`; cookies went over
plain http; the address check of `origins` and Google's own screens were not exercised. The owner's config was put back
afterwards, on both stand-ins.

## Only the real host can tell us (updated)

1. Does the panel make each address "a website of its own" with `domains/ADDRESS/public_html`? Everything in B6 rests on it.
2. The practice site's password lines in the same `.htaccess` as our block (my stand-in web server does not know
   `AuthType`): does the panel keep our block, and does `check_site.py --login` pass?
3. The host's web server (LiteSpeed on many shared hosts): our rewrite to `releases/NAME/`, the hidden-file rule, `Options`.
4. One database user with all rights: may it make the two guards (triggers)? MariaDB 12.3 and PHP 8.3 there, 11.8 and 8.5 here.
5. `openssl`, `unzip`, `sha256sum`, `bash` and the database dump program, in the SSH window **and** inside cron.
6. Cron: its clock against the table's times, which PHP it runs, whether a failed job mails anybody, and the "Custom, run
   once" way of part 1 "Without SSH" (not rehearsed).
7. When does an edit of `config.php` count (PHP's code cache)?
8. Links in the home folder (`~/snowday-app`, `~/practice-app`) under the host's rules.
9. The host's page cache or CDN after `live` and `back`.
10. Google for real: the console's words, "In production", hours until a new address counts, a district that blocks the
    app, and which domain Google reports for the staff account (N16).
11. Speed: "Go" to "Hi" under 5 seconds, and 50 to 75 children at once on the small VPS (S8 is open).
12. Do the host's clock and the database's clock agree (the nightly job stops otherwise)?
13. Backup size and the disk limit over 14 days and 8 Sundays.
14. `scp` from the owner's own PC with the panel's port.
15. The school's network: the site and `accounts.google.com` from a student Chromebook.

## Scripts and clean-up

Scripts: `RnD/harness/phase2/deploy-rehearsal/run2/` (`00-env.sh` first; `ns-*.sh` the namespace and its guard; `03-panel.sh`
the stand-in panel; `04-web.sh`; `12-cron.sh`; `20-*` and `21-*` the pretend Google and the browser people; `30-next-release.sh`
the next and the failing version; `40-gate.sh`, `41-plant.py`, `42-etag-look.sh` the gate). Logs: `run2/logs/`.

At the end every program I started had exited (browsers, both web stand-ins, the throwaway MariaDB, the dev copy `dreh2`,
the namespace holder), and my folders were deleted: `agent-tmp/dreh2`, `/var/tmp/sd-dreh2`, and the dev copy's two folders.

## Every command, with its exit code

Typed as the owner unless the label says "break", "gate", "cron" or names a stand-in aid. `~` is the stand-in host's home;
a label that starts with a number is the guide's part and step. Exit 1 on a "break" line is the refusal that was wanted.

| # | Exit | What | Command |
|---|---|---|---|
| 1 | 0 | 1.5 mkdir uploads | `bash -c mkdir -p ~/snowday-uploads && pwd && ls ~` |
| 2 | 0 | 1.7 practice: git checkout main | `git checkout main` |
| 3 | 0 | 1.7 practice: git checkout main | `git checkout main` |
| 4 | 0 | 1.7 practice: git pull | `git pull` |
| 5 | 0 | 1.7 practice: release.py --practice --legal-draft | `python3 tools/release/release.py --practice --legal-draft` |
| 6 | 0 | 1.8 ls uploads | `bash -c ls ~/snowday-uploads/p-9dccf6c37e \| wc -l` |
| 7 | 1 | break: install before setup | `sh switch.sh install` |
| 8 | 1 | break: check before setup | `sh switch.sh check` |
| 9 | 1 | break: migrate before setup | `sh switch.sh migrate` |
| 10 | 1 | break: live before setup | `sh switch.sh live` |
| 11 | 1 | break: setup with no address | `sh switch.sh setup` |
| 12 | 1 | break: setup with https:// | `sh switch.sh setup https://practice.example` |
| 13 | 1 | break: setup with capitals | `sh switch.sh setup Practice.Example` |
| 14 | 1 | break: setup, address that is no website | `sh switch.sh setup practise.example` |
| 15 | 1 | break: setup with the word PRACTICE-ADDRESS | `sh switch.sh setup PRACTICE-ADDRESS` |
| 16 | 1 | break: switch.sh from another folder | `sh ~/snowday-uploads/p-9dccf6c37e/switch.sh status` |
| 17 | 0 | break B6: practice release, setup game.example | `sh switch.sh setup game.example` |
| 18 | 1 | break B6: then setup practice.example | `sh switch.sh setup practice.example` |
| 19 | 0 | break B6: he does what it says: delete that file | `rm ~/snowday-practice.conf` |
| 20 | 0 | 1.9 practice: setup practice.example | `sh switch.sh setup practice.example` |
| 21 | 0 | 1.9 practice: setup again (twice) | `sh switch.sh setup practice.example` |
| 22 | 0 | 1.11 practice: install | `sh switch.sh install` |
| 23 | 1 | 1.11 practice: check, config not filled in yet | `sh switch.sh check` |
| 24 | 1 | break: migrate, config not filled in | `sh switch.sh migrate` |
| 25 | 1 | break: live, config not filled in | `sh switch.sh live` |
| 26 | 1 | 1.11 check: a quote mark lost in config.php | `sh switch.sh check` |
| 27 | 1 | 1.11 check: wrong password for the first user | `sh switch.sh check` |
| 28 | 1 | 1.11 check: database name mistyped | `sh switch.sh check` |
| 29 | 1 | 1.11 check: only the name typed as dsn | `sh switch.sh check` |
| 30 | 1 | 1.11 check: owner_email left as the example | `sh switch.sh check` |
| 31 | 0 | 1.11 practice: check, filled in (no Google ID yet) | `sh switch.sh check` |
| 32 | 0 | break B6: check, practice config -> real (empty) database | `sh switch.sh check` |
| 33 | 0 | break B6: migrate, practice config -> real (empty) database | `sh switch.sh migrate` |
| 34 | 0 | 1.11 practice: check (dsn put right) | `sh switch.sh check` |
| 35 | 1 | break: live before migrate | `sh switch.sh live` |
| 36 | 0 | 1.12 practice: migrate | `sh switch.sh migrate` |
| 37 | 0 | 1.12 practice: migrate again | `sh switch.sh migrate` |
| 38 | 0 | 1.13 practice: live | `sh switch.sh live` |
| 39 | 0 | 1.13 practice: live again (twice) | `sh switch.sh live` |
| 40 | 1 | 1.16 practice: check_site BEFORE step 14 (jobs not run yet) | `python3 tools/release/check_site.py http://127.0.0.1:8090 --release dist/release/p-9dccf6c37e --login practice` |
| 41 | 0 | 1.16 practice: check_site BEFORE step 14 (jobs not run yet) | `python3 tools/release/check_site.py http://127.0.0.1:8090 --release dist/release/p-9dccf6c37e --login practice` |
| 42 | 0 | 1.16 practice: check_site without --login | `python3 tools/release/check_site.py http://127.0.0.1:8090 --release dist/release/p-9dccf6c37e` |
| 43 | 1 | B1 case A: check_site 27 h after setup, no job ever ran | `python3 tools/release/check_site.py http://127.0.0.1:8090 --release dist/release/p-9dccf6c37e --login practice` |
| 44 | 0 | 1.14 practice: first backup | `php ~/practice-app/bin/backup.php` |
| 45 | 0 | 1.14 practice: first nightly | `php ~/practice-app/bin/nightly.php` |
| 46 | 1 | 1.15 the four lines; 39 h since the last run; real site not there yet: cron snowday-app/nightly.php | `cron /usr/bin/php ~/snowday-app/bin/nightly.php` |
| 47 | 1 | 1.15 the four lines; 39 h since the last run; real site not there yet: cron snowday-app/backup.php | `cron /usr/bin/php ~/snowday-app/bin/backup.php` |
| 48 | 0 | 1.15 the four lines; 39 h since the last run; real site not there yet: cron practice-app/nightly.php | `cron /usr/bin/php ~/practice-app/bin/nightly.php` |
| 49 | 0 | 1.15 the four lines; 39 h since the last run; real site not there yet: cron practice-app/backup.php | `cron /usr/bin/php ~/practice-app/bin/backup.php` |
| 50 | 0 | 1.16 practice: check_site after step 14 | `python3 tools/release/check_site.py http://127.0.0.1:8090 --release dist/release/p-9dccf6c37e --login practice` |
| 51 | 0 | 1.17 practice: picture_login on | `php ~/practice-app/bin/flags.php picture_login on` |
| 52 | 0 | 1.17 practice: student_signup pilot | `php ~/practice-app/bin/flags.php student_signup pilot` |
| 53 | 0 | 1.17 practice: accounts_mode optional | `php ~/practice-app/bin/flags.php accounts_mode optional` |
| 54 | 1 | flags: a switch that does not exist | `php ~/practice-app/bin/flags.php acounts_mode off` |
| 55 | 0 | 2A.1 legal_fill start | `python3 tools/release/legal_fill.py start ~/snowday-private/legal-values.json` |
| 56 | 0 | 2A.3 legal_fill check | `python3 tools/release/legal_fill.py check ~/snowday-private/legal-values.json` |
| 57 | 0 | 1.7 real: git checkout main | `git checkout main` |
| 58 | 0 | 1.7 real: git pull | `git pull` |
| 59 | 0 | 1.7 real: git tag v2027.01.1 | `git tag v2027.01.1` |
| 60 | 0 | 1.7 real: release.py | `python3 tools/release/release.py` |
| 61 | 1 | break B6: real release, setup practice.example (the wrong address) | `sh switch.sh setup practice.example` |
| 62 | 1 | 1.9 real: setup game.example (leftover staging config there) | `sh switch.sh setup game.example` |
| 63 | 1 | 1.11 real: install | `sh switch.sh install` |
| 64 | 1 | 1.11 real: check (leftover staging config) | `sh switch.sh check` |
| 65 | 1 | break B6: real migrate on the leftover config | `sh switch.sh migrate` |
| 66 | 1 | break B6: real live on the leftover config | `sh switch.sh live` |
| 67 | 0 | he does what it says: delete that file | `rm ~/snowday-real.conf` |
| 68 | 0 | 1.9 real: setup game.example (leftover staging config there) | `sh switch.sh setup game.example` |
| 69 | 0 | 1.11 real: install | `sh switch.sh install` |
| 70 | 1 | 1.11 real: check (leftover staging config) | `sh switch.sh check` |
| 71 | 1 | break B6: real migrate on the leftover config | `sh switch.sh migrate` |
| 72 | 1 | break B6: real live on the leftover config | `sh switch.sh live` |
| 73 | 0 | way out (not in the text): delete the leftover private folder | `rm -r ~/domains/game.example/snowday-private` |
| 74 | 0 | 1.9 real: setup game.example | `sh switch.sh setup game.example` |
| 75 | 1 | break B6: real check, config -> practice database | `sh switch.sh check` |
| 76 | 1 | break B6: real migrate, config -> practice database | `sh switch.sh migrate` |
| 77 | 1 | break B6: real live, config -> practice database | `sh switch.sh live` |
| 78 | 1 | break B6: real check, own database carries the practice name | `sh switch.sh check` |
| 79 | 1 | break B6: real migrate, own database carries the practice name | `sh switch.sh migrate` |
| 80 | 0 | 1.11 real: check | `sh switch.sh check` |
| 81 | 0 | 1.12 real: migrate | `sh switch.sh migrate` |
| 82 | 0 | 1.13 real: live | `sh switch.sh live` |
| 83 | 0 | 1.13 real: live again | `sh switch.sh live` |
| 84 | 0 | 1.16 real: check_site before step 14 | `python3 tools/release/check_site.py http://127.0.0.1:8091 --release dist/release/v2027.01.1` |
| 85 | 0 | 1.14 real: first backup | `php ~/snowday-app/bin/backup.php` |
| 86 | 0 | 1.14 real: first nightly | `php ~/snowday-app/bin/nightly.php` |
| 87 | 0 | 1.17 real: picture_login on | `php ~/snowday-app/bin/flags.php picture_login on` |
| 88 | 0 | 1.17 real: student_signup pilot | `php ~/snowday-app/bin/flags.php student_signup pilot` |
| 89 | 0 | 1.17 real: accounts_mode optional | `php ~/snowday-app/bin/flags.php accounts_mode optional` |
| 90 | 1 | break B6 (practice config -> real database): flags (look) | `php ~/practice-app/bin/flags.php` |
| 91 | 1 | break B6 (practice config -> real database): flags accounts_mode off | `php ~/practice-app/bin/flags.php accounts_mode off` |
| 92 | 1 | break B6 (practice config -> real database): nightly | `php ~/practice-app/bin/nightly.php` |
| 93 | 1 | break B6 (practice config -> real database): backup | `php ~/practice-app/bin/backup.php` |
| 94 | 1 | break B6 (practice config -> real database): restore (list) | `bash ~/practice-app/bin/restore.sh` |
| 95 | 1 | break B6 (practice config -> real database): delete_class | `php ~/practice-app/bin/delete_class.php 'Icicle Room' --yes` |
| 96 | 1 | break B6 (practice config -> real database): export_class | `php ~/practice-app/bin/export_class.php 'Icicle Room' --yes` |
| 97 | 1 | break B6 (practice config -> real database): lock_account | `php ~/practice-app/bin/lock_account.php teacher1@example.test --yes` |
| 98 | 1 | break B6 (practice config -> real database): class_kinds | `php ~/practice-app/bin/class_kinds.php` |
| 99 | 1 | break B6 (practice config -> real database): switch.sh migrate | `cd ~/snowday-uploads/p-9dccf6c37e && sh switch.sh migrate` |
| 100 | 1 | break B6 (practice config -> real database): switch.sh live | `cd ~/snowday-uploads/p-9dccf6c37e && sh switch.sh live` |
| 101 | 1 | break B6 (real config -> practice database): cron nightly | `php ~/snowday-app/bin/nightly.php` |
| 102 | 1 | break B6 (real config -> practice database): cron backup | `php ~/snowday-app/bin/backup.php` |
| 103 | 3 | break B3: real live with a real folder ~/snowday-private in the way | `sh switch.sh live` |
| 104 | 1 | break B3: night jobs while the link is missing: cron snowday-app/nightly.php | `cron /usr/bin/php ~/snowday-app/bin/nightly.php` |
| 105 | 1 | break B3: night jobs while the link is missing: cron snowday-app/backup.php | `cron /usr/bin/php ~/snowday-app/bin/backup.php` |
| 106 | 0 | break B3: mv the folder away, as told | `mv ~/snowday-private ~/snowday-private-old` |
| 107 | 0 | break B3: the second line it names (link_live.sh) | `bash ~/domains/game.example/snowday-app-v2027.01.1/bin/link_live.sh` |
| 108 | 0 | break B3: live again, as the *** line says | `sh switch.sh live` |
| 109 | 0 | night jobs after the mend: cron snowday-app/nightly.php | `cron /usr/bin/php ~/snowday-app/bin/nightly.php` |
| 110 | 0 | night jobs after the mend: cron snowday-app/backup.php | `cron /usr/bin/php ~/snowday-app/bin/backup.php` |
| 111 | 0 | break B6: restore list, practice backups into the REAL site | `BACKUP_KEY=~/practice-private/backup.key bash ~/snowday-app/bin/restore.sh ~/practice-private` |
| 112 | 0 | break B6: restore look, a practice backup into the REAL site | `BACKUP_KEY=~/practice-private/backup.key bash ~/snowday-app/bin/restore.sh ~/domains/practice.example/snowday-private/backups/snowday-daily-20261223-224206.sql.gz.enc u000_real` |
| 113 | 1 | break B6: the same with --yes, nothing typed | `BACKUP_KEY=~/practice-private/backup.key bash ~/snowday-app/bin/restore.sh ~/domains/practice.example/snowday-private/backups/snowday-daily-20261223-224206.sql.gz.enc u000_real --yes < /dev/null` |
| 114 | 0 | practice: a backup that carries a mark | `php ~/practice-app/bin/backup.php` |
| 115 | 0 | break B6: practice backup into the REAL site, --yes and the name typed | `echo u000_real \| BACKUP_KEY=~/practice-private/backup.key bash ~/snowday-app/bin/restore.sh ~/domains/practice.example/snowday-private/backups/snowday-daily-20261223-224604.sql.gz.enc u000_real --yes` |
| 116 | 0 | after it: nightly --accept-clock-jump (real) | `php ~/snowday-app/bin/nightly.php --accept-clock-jump` |
| 117 | 0 | after it: maintenance off (real) | `php ~/snowday-app/bin/flags.php maintenance off` |
| 118 | 0 | sheet d1.2, the way that works: answers_upload on (practice) | `php ~/practice-app/bin/flags.php answers_upload on` |
| 119 | 0 | sheet d3.2: emergency switch off (practice) | `php ~/practice-app/bin/flags.php accounts_mode off` |
| 120 | 0 | sheet d3.3: emergency switch back (practice) | `php ~/practice-app/bin/flags.php accounts_mode optional` |
| 121 | 0 | 3 next version: install (p-95e71c65b8) | `cd ~/snowday-uploads/p-95e71c65b8 && sh switch.sh install` |
| 122 | 0 | 3 next version: migrate (p-95e71c65b8) | `cd ~/snowday-uploads/p-95e71c65b8 && sh switch.sh migrate` |
| 123 | 0 | 3 next version: live (p-95e71c65b8) | `cd ~/snowday-uploads/p-95e71c65b8 && sh switch.sh live` |
| 124 | 0 | 4 back (first time) | `cd ~/snowday-uploads/p-95e71c65b8 && sh switch.sh back` |
| 125 | 0 | night jobs by the older release after back across a migration: cron practice-app/nightly.php | `cron /usr/bin/php ~/practice-app/bin/nightly.php` |
| 126 | 0 | night jobs by the older release after back across a migration: cron practice-app/backup.php | `cron /usr/bin/php ~/practice-app/bin/backup.php` |
| 127 | 1 | 4 back (second time, nothing older) | `cd ~/snowday-uploads/p-95e71c65b8 && sh switch.sh back` |
| 128 | 0 | 4 status | `cd ~/snowday-uploads/p-95e71c65b8 && sh switch.sh status` |
| 129 | 141 | 4 forward again: live (p-95e71c65b8) | `cd ~/snowday-uploads/p-95e71c65b8 && sh switch.sh live` |
| 130 | 0 | 4 failing version: install (p-6c85146e76) | `cd ~/snowday-uploads/p-6c85146e76 && sh switch.sh install` |
| 131 | 1 | 4 failing version: migrate (p-6c85146e76) | `cd ~/snowday-uploads/p-6c85146e76 && sh switch.sh migrate` |
| 132 | 1 | 4 after failure: live refuses? | `cd ~/snowday-uploads/p-6c85146e76 && sh switch.sh live` |
| 133 | 1 | 4 after failure: migrate again (told not to) | `cd ~/snowday-uploads/p-6c85146e76 && sh switch.sh migrate` |
| 134 | 0 | night jobs while the database is half changed: cron practice-app/nightly.php | `cron /usr/bin/php ~/practice-app/bin/nightly.php` |
| 135 | 0 | night jobs while the database is half changed: cron practice-app/backup.php | `cron /usr/bin/php ~/practice-app/bin/backup.php` |
| 136 | 0 | 4 way 2: restore list (practice) | `bash ~/practice-app/bin/restore.sh` |
| 137 | 0 | 4 way 2 literally: look, newest file on the list | `bash ~/practice-app/bin/restore.sh ~/domains/practice.example/snowday-private/backups/snowday-daily-20261223-231042.sql.gz.enc u000_practice` |
| 138 | 1 | 4 way 2 literally: --yes, newest file on the list | `bash ~/practice-app/bin/restore.sh ~/domains/practice.example/snowday-private/backups/snowday-daily-20261223-231042.sql.gz.enc u000_practice --yes </dev/null` |
| 139 | 0 | half-finished live (my pipe cut it): status | `cd ~/snowday-uploads/p-95e71c65b8 && sh switch.sh status` |
| 140 | 0 | half-finished live: check | `cd ~/snowday-uploads/p-95e71c65b8 && sh switch.sh check` |
| 141 | 0 | half-finished live: live again | `cd ~/snowday-uploads/p-95e71c65b8 && sh switch.sh live` |
| 142 | 0 | clean-up: back to the first release | `cd ~/snowday-uploads/p-95e71c65b8 && sh switch.sh back` |
| 143 | 0 | clean-up: restore the backup from before 0013 (same command again after NOT FINISHED) | `bash ~/practice-app/bin/restore.sh ~/domains/practice.example/snowday-private/backups/snowday-daily-20261223-231009.sql.gz.enc u000_practice --yes </dev/null` |
| 144 | 0 | restore end 1: nightly --accept-clock-jump (practice) | `php ~/practice-app/bin/nightly.php --accept-clock-jump` |
| 145 | 0 | restore end 2: maintenance off (practice) | `php ~/practice-app/bin/flags.php maintenance off` |
| 146 | 0 | 5 tidy (look) | `cd ~/snowday-uploads/p-9dccf6c37e && sh switch.sh tidy` |
| 147 | 0 | 5 tidy --yes | `cd ~/snowday-uploads/p-9dccf6c37e && sh switch.sh tidy --yes` |
| 148 | 0 | 3 next version again: install (p-9462ad5eee) | `cd ~/snowday-uploads/p-9462ad5eee && sh switch.sh install` |
| 149 | 0 | 3 next version again: migrate (p-9462ad5eee) | `cd ~/snowday-uploads/p-9462ad5eee && sh switch.sh migrate` |
| 150 | 0 | 3 next version again: live (p-9462ad5eee) | `cd ~/snowday-uploads/p-9462ad5eee && sh switch.sh live` |
| 151 | 0 | 4 back across a migration | `cd ~/snowday-uploads/p-9462ad5eee && sh switch.sh back` |
| 152 | 1 | after back: delete a child, look (older release, newer database) | `php ~/practice-app/bin/delete_student.php "Owner Room" "Gale G."` |
| 153 | 1 | after back: delete a child --yes | `php ~/practice-app/bin/delete_student.php "Owner Room" "Gale G." --yes` |
| 154 | 0 | after back: export a child | `php ~/practice-app/bin/export_student.php "Owner Room" "Gale G."` |
| 155 | 0 | night jobs after back across a migration: cron practice-app/nightly.php | `cron /usr/bin/php ~/practice-app/bin/nightly.php` |
| 156 | 0 | night jobs after back across a migration: cron practice-app/backup.php | `cron /usr/bin/php ~/practice-app/bin/backup.php` |
| 157 | 1 | after back: restore a backup of the newer database with the older release | `bash ~/practice-app/bin/restore.sh ~/domains/practice.example/snowday-private/backups/snowday-daily-20261223-231247.sql.gz.enc u000_practice --yes </dev/null` |
| 158 | 0 | way out tried: live the newer release while NOT FINISHED | `cd ~/snowday-uploads/p-9462ad5eee && sh switch.sh live` |
| 159 | 0 | way out tried: same restore command, now from the newer release | `bash ~/practice-app/bin/restore.sh ~/domains/practice.example/snowday-private/backups/snowday-daily-20261223-231247.sql.gz.enc u000_practice --yes </dev/null` |
| 160 | 0 | restore end 1 (practice) | `php ~/practice-app/bin/nightly.php --accept-clock-jump` |
| 161 | 0 | restore end 2 (practice) | `php ~/practice-app/bin/flags.php maintenance off` |
| 162 | 0 | 4 failing version: install (p-5bc4e0f493) | `cd ~/snowday-uploads/p-5bc4e0f493 && sh switch.sh install` |
| 163 | 1 | 4 failing version: migrate (p-5bc4e0f493) | `cd ~/snowday-uploads/p-5bc4e0f493 && sh switch.sh migrate` |
| 164 | 1 | 4 after failure: live | `cd ~/snowday-uploads/p-5bc4e0f493 && sh switch.sh live` |
| 165 | 0 | a night passes between the failure and the repair: cron practice-app/nightly.php | `cron /usr/bin/php ~/practice-app/bin/nightly.php` |
| 166 | 0 | a night passes between the failure and the repair: cron practice-app/backup.php | `cron /usr/bin/php ~/practice-app/bin/backup.php` |
| 167 | 1 | 4 way 2 as written after a night: newest file on the list | `bash ~/practice-app/bin/restore.sh ~/domains/practice.example/snowday-private/backups/snowday-daily-20261223-231327.sql.gz.enc u000_practice --yes </dev/null` |
| 168 | 0 | 4 way 2 with the file migrate wrote | `bash ~/practice-app/bin/restore.sh ~/domains/practice.example/snowday-private/backups/snowday-daily-20261223-231316.sql.gz.enc u000_practice --yes </dev/null` |
| 169 | 0 | restore end 1 (practice) | `php ~/practice-app/bin/nightly.php --accept-clock-jump` |
| 170 | 0 | restore end 2 (practice) | `php ~/practice-app/bin/flags.php maintenance off` |
| 171 | 0 | 4 panel way back, then link_live.sh | `bash ~/domains/practice.example/snowday-app-p-9dccf6c37e/bin/link_live.sh` |
| 172 | 0 | 4 panel way: status afterwards | `cd ~/snowday-uploads/p-9462ad5eee && sh switch.sh status` |
| 173 | 0 | real into practice: list | `BACKUP_KEY=~/snowday-private/backup.key bash ~/practice-app/bin/restore.sh ~/snowday-private` |
| 174 | 0 | real into practice: without BACKUP_KEY (forgotten) | `bash ~/practice-app/bin/restore.sh ~/snowday-private/backups/snowday-daily-20261223-224539.sql.gz.enc u000_practice` |
| 175 | 0 | real into practice: look | `BACKUP_KEY=~/snowday-private/backup.key bash ~/practice-app/bin/restore.sh ~/snowday-private/backups/snowday-daily-20261223-224539.sql.gz.enc u000_practice` |
| 176 | 0 | real into practice: --yes | `BACKUP_KEY=~/snowday-private/backup.key bash ~/practice-app/bin/restore.sh ~/snowday-private/backups/snowday-daily-20261223-224539.sql.gz.enc u000_practice --yes </dev/null` |
| 177 | 0 | real into practice: --yes without BACKUP_KEY (forgotten) | `bash ~/practice-app/bin/restore.sh ~/snowday-private/backups/snowday-daily-20261223-224539.sql.gz.enc u000_practice --yes </dev/null` |
| 178 | 0 | restore end 1 (practice) | `php ~/practice-app/bin/nightly.php --accept-clock-jump` |
| 179 | 0 | restore end 2 (practice) | `php ~/practice-app/bin/flags.php maintenance off` |
| 180 | 0 | part 4 emergency guests: rename .htaccess, extract 4-emergency-guests.zip, open / and /guests/ (200), then the way back (File Manager steps, done with mv/unzip/rm) | `mv .htaccess old-htaccess.txt; unzip 4-emergency-guests.zip; ...; rm -r guests index.html; mv old-htaccess.txt .htaccess` |
| 181 | 0 | half setup A: only the .conf file exists; install | `cd ~/snowday-uploads/p-9dccf6c37e && sh switch.sh install` |
| 182 | 1 | half setup A: check | `cd ~/snowday-uploads/p-9dccf6c37e && sh switch.sh check` |
| 183 | 0 | half setup A: setup again | `cd ~/snowday-uploads/p-9dccf6c37e && sh switch.sh setup practice.example` |
| 184 | 0 | half setup B: config.php empty, key gone; setup again | `cd ~/snowday-uploads/p-9dccf6c37e && sh switch.sh setup practice.example` |
| 185 | 1 | half setup B: check | `cd ~/snowday-uploads/p-9dccf6c37e && sh switch.sh check` |
| 186 | 1 | break: real night job told to use the practice config | `SNOWDAY_CONFIG=~/practice-private/config.php php ~/snowday-app/bin/nightly.php` |
| 187 | 1 | break: practice flags told to use the real config | `SNOWDAY_CONFIG=~/snowday-private/config.php php ~/practice-app/bin/flags.php maintenance on` |
| 188 | 1 | break: practice backup told to use the real config | `SNOWDAY_CONFIG=~/snowday-private/config.php php ~/practice-app/bin/backup.php` |
| 189 | 1 | break: mixed line: practice restore.sh on the real private folder with the real database name | `bash ~/practice-app/bin/restore.sh ~/snowday-private/backups/snowday-daily-20261223-224539.sql.gz.enc u000_real --yes </dev/null` |
| 190 | 1 | break: env changed by hand to production in the practice config: check | `cd ~/snowday-uploads/p-9dccf6c37e && sh switch.sh check` |
| 191 | 1 | night jobs with env changed by hand: cron practice-app/nightly.php | `cron /usr/bin/php ~/practice-app/bin/nightly.php` |
| 192 | 1 | night jobs with env changed by hand: cron practice-app/backup.php | `cron /usr/bin/php ~/practice-app/bin/backup.php` |
| 193 | 0 | break: edit env in the practice config to production by hand, and back (File Manager) | `sed env staging -> production in config.php; later restored` |
| 194 | 0 | gate: dev-up (5 s) | `python3 server/dev.py up` |
| 195 | 0 | gate: dev-seed (2 s) | `python3 server/dev.py seed` |
| 196 | 0 | gate: refusal-clean (213 s) | `php server/tests/gate/refusal_test.php` |
| 197 | 1 | gate: refusal-plant-field (186 s) | `php server/tests/gate/refusal_test.php` |
| 198 | 0 | gate: refusal-plant-etag (228 s) | `php server/tests/gate/refusal_test.php` |
| 199 | 0 | gate: a direct look at the planted fingerprint (the child's internal number 5 leads the ETag) | `bash 42-etag-look.sh seed-student-001` |
| 200 | 0 | gate: dev-down (1 s) | `python3 server/dev.py down` |

200 commands. Exit 141 (one line) is my own pipe cutting `live` short: N14. Exit 3 is `live` with a folder in the way of a link: B3.

Not in the table, because they are not commands of the owner: the clicks of the browser people (day 1 to 3 of the sheet, described above), the panel steps done with `mkdir` and SQL on my own throwaway database (`03-panel.sh`), edits of `config.php` "in the File Manager" (`10-config.py`), the pretend Google switch (`20-google-on.sh`), and four builds of next versions in a scratch copy (`30-next-release.sh`, `release.py` exit 0 each time).

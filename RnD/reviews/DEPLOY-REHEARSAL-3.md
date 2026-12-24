# Deploy rehearsal 3: the fixes for N1 to N9, attacked

Branch `worktree-agent-a5cccde2efd2fea24-r2` at `39acb06`, with `origin/main` `406106c` merged in my own clone (no conflict; merge
commit `0064d3c` exists only in my deleted clone). One stand-in hosting account with both sites (`practice.example`, release
`p-0064d3c9ac`; `game.example`, release `v2027.01.2`), my own throwaway MariaDB, a fake crontab file, the project's Apache stand-in in
front. Nothing was deployed anywhere, the product was not edited, the tag was never pushed.

## Verdict

**Ready for the practice day.** I found nothing that blocks it, and part 1 followed again for both sites ran clean.

Before the **real site** goes up: R3-2 and R3-3 (both are text). Before the **first real release that changes the database**: R3-1
(code). The rest is small.

| Count | Severity |
|---|---|
| 0 | BLOCKS the practice day |
| 3 | should fix before the real site (R3-1, R3-2, R3-3) |
| 9 | small (R3-4 to R3-12) |

## N1 to N9: closed or not

| | Claim | Result | Evidence |
|---|---|---|---|
| N1 | The owner page has the "Answers go to the server" switch; `words_check.py` checks names and commands | **closed** | Owner > Site shows "Answers go to the server: Needed for reports. Off: answers stay on each student's computer." with "Change", then "Switch it on"; the row then says On and `flag.answers_upload` is `on`. Default off (`server/src/Core/Flags.php:22`). As the approved teacher, `GET /owner/flags` and three shapes of `PUT /owner/flags` with a good CSRF word: all 403 "You cannot do that here.", the flag unchanged. Gate row: `server/tests/gate/expect/owner.php:11`. `words_check.py`: clean run exit 0 ("128 names and 251 commands"), my planted sheet exit 1 with 6 FAILED. Its limits: R3-10 |
| N2 | The website answers 503 `wrong_site`, logs why, writes nothing, no extra query | **closed** | Below, "N2 in detail" |
| N3 | Backups carry site and kind; restore names both, wants the address typed; only real into practice may cross | **closed** for the refusals. The text about the copy of real data is thin: R3-2 | Below, "N3 in detail" |
| N4, N5 | `setup` checks first; ways back written and tested | **closed** | On a second empty stand-in account: a typo that is no website, no address, and `https://practice.example/` each refused with "Nothing changed"-style lines and the list of sites that exist. A wrong address that is another website of the owner (`blog.example`) is accepted, as it must be; the right address is then refused with a pointer to part 4; the three lines of part 4 ("The wrong address after setup") took it away and `setup practice.example` said "made: ...". The real release refused the practice address and the other way round |
| N6 | After `back`, jobs and scripts stay with the newer release; web-page deletions "should wait: text only" | **half closed.** Jobs, scripts and `tidy`: yes. The web page: no, see R3-1 | `back` printed "~/practice-app -> ...snowday-app-p-0ae4b72563 (not p-0064d3c9ac: the database was changed after it, and only this release knows all of it)"; `status` shows "night jobs: p-0ae4b72563"; both timetable jobs ran (exit 0); `delete_student.php 93CTRX 'Cedar C.' --yes` through the link deleted the child; `tidy` and `tidy --yes` kept both folders; the older version's own script, typed by its folder, refused ("holds something this script does not know: table rehearsal_note") |
| N7 | No backup of a half-changed database; the failed step prints the restore line | **closed** | After a step that failed half way: `backup.sh` typed and `backup.php` by timetable both exit 1 ("The database step 0014_rehearsal_half.sql failed half way, so this is no whole database..."), no file written; `live`, `migrate` (newer upload) and `migrate` (older upload) all refuse and print the whole restore line again; the line worked as printed, asked for the address, ended `RESTORED`, the two closing commands ran, health went `by_hand` then `ok` after the timetable. The site answered 200 all the time |
| N8 | `ok` needs a timetable run; typed runs show `by_hand`, 200 for 26 hours | **closed for SSH**, not for the guide's "Without SSH" way: R3-3 | Typed in an SSH window: `by_hand`/`by_hand`, 200. After the two cron lines (no SSH words, no terminal): `ok`/`ok`. Timetable 3 days old plus a fresh typed run: `by_hand`, 200. Typed run 27 hours old: `late`, 503. After a restore: `by_hand` until the timetable runs |
| N9 | Text | **closed as far as I met it** | Every changed line I followed in part 1 and part 4 matched what the programs said, except the one in R3-3. I did not re-read lines I had no reason to touch |

## N2 in detail (the website and the wrong database)

How I looked: a fingerprint of each database (checksum and row count of every table) before and after; nine API calls with the site's own
`Origin` (health, bootstrap, me, auth/nonce, roster names with a real class code, roster sign-in, auth/google, client-errors, an unknown
call) and four pages; the two logs.

| Case | What happened |
|---|---|
| Both configs right (baseline) | health 200, roster names returns the three children, client-errors 204 **and changes the fingerprint** (so the probe can prove a write) |
| A. Real config names the practice database | all eight calls 503 `wrong_site`; unknown call 404; `/`, `/teach/`, `/legal/privacy.html`, `/release.json` 200; **both fingerprints unchanged**; night jobs by timetable exit 1 ("This database belongs to practice.example, but this config is for game.example. Nothing was changed.") |
| B. Practice config names the real database | the same, the other way round; `switch.sh check` exit 1 with a TO DO line naming the database and its owner site; `migrate`, `live`, `flags.php maintenance on`, `delete_student.php --again --yes` all refuse; real fingerprint unchanged |
| C. The recorded site changed under the running site (to the other address; with capitals; with a space behind it) | refused from the very next request each time. There is no kept verdict: every request reads the name with the switches (`server/src/Core/App.php:107-117`, `Flags::site()`); nothing is stored between requests, so `setup`, `live` and `back` cannot leave a stale answer |
| D. No recorded site at all | **served** as if right, by web and night jobs. See R3-5 |
| The site's address changed in the config (`www.` in front) | 503 for everything until the guide's row "The site got a new address" is followed; that command worked both ways. The log line points at the wrong setting: R3-8 |

What a child sees while refused: the game's start screen as always ("No players yet... New player"), guest play. What a teacher sees on
`/teach/`: "That did not load. This site is not set up rightly. Its owner can read why in the log on the host. You can keep playing as a
guest." and "Try again". No database name, site name or path reaches the browser; those are only in
`snowday-private/logs/php-error.log` ("Snow Day: this database belongs to practice.example, but this config is for game.example. No call
is answered. Look at "dsn" in the private config.", one line per refused call).

Cost: the database's general log shows **1 query for `GET /bootstrap` and 1 for `GET /me`**, the same single
`SELECT k, v FROM app_kv WHERE k LIKE 'flag.%' OR k = 'site.name'` that read the switches before; 11 for roster names, 8 for health. So
no added query on any call. 200 bootstrap calls on the right site: median 2 ms, slowest 16 ms; a refused call: 2 ms. (This machine is
far faster than the host; the point is that nothing was added, not the milliseconds.)

## N3 in detail (restores)

| Try | Result |
|---|---|
| Practice backup into the real site, real site's script, practice key in front | refused: "made on practice.example, the PRACTICE site ... goes into: game.example, the REAL site ... error: this backup is not one of game.example. Nothing was changed." |
| The same with `--site-moved-from=practice.example` | refused (the kind differs) |
| Practice script told the real database's name | refused: "the database of ...config.php is u000_practice, not u000_real" |
| A practice backup copied under a real-looking name into the real site's `backups` | without a key in front: cannot be opened, with a clear line about the key; with the practice key in front: refused by what is written inside it |
| Practice data whose last line was edited to say `site=game.example kind=production`, sealed with the real key | the site check passes (it trusts the line), then it was refused for another reason (made by a newer version). This needs both keys and an editor, so it is no accident; noted, not a finding |
| The site's own backup in the older form (no site, no kind) | refused: R3-6 |
| Typed address `practise.example`, `Practice.Example`, `https://practice.example`, `practice.example/`, `game.example`, the database's name, nothing | all refused, "Nothing was changed" (R3-4). A space in front is accepted |
| Real backup into the practice site (`~/practice-app/bin/restore.sh`) | allowed, asks for the practice address, `RESTORED`. It also worked **without** `BACKUP_KEY=` in front: the script finds the key beside the backup's folder |
| A backup while a database step is half done | none is made (N7) |

Real fingerprint unchanged through all of it.

**Does practice then hold real children's data? Yes.** After the real stand-in (150 made-up "real" children, 26,345 answers) went into
practice: practice held all of them, its recorded site was `practice.example` again, sign-ins were emptied, and the real site's
switches came along. Then:

- I deleted a child on the real site. **The practice copy kept that child and their 189 answers.** The practice night job does not
  remove them.
- The practice site's next night backup held all 150 children (1.3M file, under the practice key). Practice keeps 14 daily and 8
  weekly files like the real site.
- `php ~/practice-app/bin/delete_student.php --again --list=$HOME/snowday-private/deletions.log --yes` did remove the child from the
  copy. The tool exists; no page tells the owner to use it.

**What the guide tells the owner about that copy, in full:** `server/RUNBOOK.md:66`: "The practice site then holds real names: keep its
password on." And the sheet (`docs/testing/pilot/2-practice-days.html:21, 85`): do it as the last step, it wipes the test class. Nothing
else: not who may know the practice password from then on (step 3 of the guide and the sheet's "Have ready" say every test device
asks for it), not when the copy must go, not that practice's own backups now carry real names, not that later deletions on the real
site do not reach it. See R3-2.

## New findings

### R3-1. After `back`, a deletion on the web page is done by the older version, which leaves rows it does not know: should fix before the real site (in time: before the first real release that changes the database)

`server/src/Classes/ClassCalls.php:238` (`ClassData::purge`), `server/src/Classes/AgreementCalls.php:143` (`ChildData::delete`);
the scripts have the check (`server/bin/data/cli.php:172`, `sd_refuse_unmapped`), the web calls do not. `docs/RELEASE.md:346`,
`server/bin/link_live.sh:45`.

What I did: practice live on a next version with one more table (0013), a second and third class made, `back` to the older version.
Then as the teacher on the older web pages:

- "Take out of the class" and "Archive": work, nothing is deleted, as the dialogs say.
- "Delete for good", class name typed: the page says **"Oak Room was deleted."** The class and its three picture-card children are
  gone, `deletions.log` has four new lines, the record of changes has `class.deleted` and three `student.deleted`.
- I had put a table there as a later version would have made it, with one row about each of the three children and no foreign key
  (`rehearsal_kid_note`, standing for a "by hand" table). **All three rows were still there afterwards**, with the children's numbers
  and my words about them.

So the deletion is not lost, not queued and not refused: it is **done in part, and reported as done**. Nothing finds the rest later:
`delete_student.php --again` only looks for accounts that exist again (`server/bin/delete_student.php:29-34`), and I found no
sweep for rows without an account in the night job. The 30-day promise for archived classes itself is kept, because the night job runs from the newer
version. The parent take-back call has the same path.

Limits, honestly: a later table that hangs on the account by a cascading foreign key is emptied by the database itself, whatever
version runs; 32 of today's 39 tables with child data are of that kind, 7 are not ("by hand" 4, "emptied", "dated", "note"). The
hole is real only when all of these meet: a later release adds such a table, the owner goes `back` across it, and a teacher or parent
deletes before the owner goes forward again. On release 1 there is nothing to go back to, so **the practice day and the December 31
site are not touched by it.**

Is "should wait: text only" acceptable? For release 1, yes. As the standing answer, no: the person the text tells is the owner, in the
guide, and the person who presses "Delete for good" is a teacher who never reads it; `back` itself does not print the sentence; and
the page says "was deleted" over a deletion that is not whole.

What must change: the two web calls (and anything else that reaches `ChildData::delete` or `ClassData::purge` from the web) refuse
while the database is newer than the running version, with plain words ("Deleting is paused for a short while. Nothing was deleted.
Try again tomorrow, or ask the owner of the site."). Comparing the newest applied step with the newest file in the version's own
`migrations` folder is one query on a rare call. A gate test with a later table planted. And `back` prints the sentence of
`docs/RELEASE.md:346` when it keeps the links with the newer version.

### R3-2. The copy of the real site in the practice site has one sentence of guidance: should fix before the real site (text, and two legal pages)

`server/RUNBOOK.md:60-66` and `:142`, `docs/testing/pilot/2-practice-days.html:21, 27, 85`, `docs/RELEASE.md:44`,
`legal/security.html:34, 41`, `legal/retention.html:43, 51`.

Evidence above ("Does practice then hold real children's data?"). On December 31 the copy holds only what the real site holds that
evening (the owner, and any teacher or class list typed in early). But `legal/security.html:41` promises a practice restore each term,
and then it is every child.

What the text must say, in "Putting a backup of the real site into the practice site":

1. **Before** it: change the practice site's password in the panel, and from then on only the owner knows it. The testers' devices had
   the old one.
2. **After** you have looked (the same day): empty the practice site again, with the exact command. The safety copy that the restore
   itself keeps (`before-restore`, 7 days) is the practice site as it was; putting that back is one way, and the list of
   `restore.sh` already shows it.
3. The practice site's night backups made while the copy was in it hold real names: say which files to delete, or stop the practice
   backup line for that day.
4. If the copy must stay longer: after every deletion on the real site, the line that worked here
   (`php ~/practice-app/bin/delete_student.php --again --list=$HOME/snowday-private/deletions.log --yes`).

For the privacy pages, plainly: `legal/retention.html` counts the real site and its backups ("up to about 60 days") and says "If we
ever restore a backup, we repeat the deletion." A practice copy that is not emptied is a second place where a deleted child stays,
with its own 60 days of backups on top, and the pages do not name it. Either rule 2 makes that copy last a day (then the pages are
true as written, and one clause "a test copy is deleted the same day" would make it exact), or the pages must name it.

### R3-3. Step 14 done the "Without SSH" way counts as the timetable: should fix before the real site (text, or one word in the command)

`docs/RELEASE.md:158-159` ("Today it says `by_hand`, because you typed step 14 yourself. If a job still says `by_hand` or `new`
tomorrow, its line on the cron page is wrong."), `docs/RELEASE.md:210-212` ("Without SSH"), `server/bin/common.php:8-11`
(`sd_by_hand()`), `docs/testing/pilot/2-practice-days.html` ("First, in the morning").

What happened: on the real stand-in I ran step 14 as the panel's "Cron Jobs, Custom, run once" would (no SSH words, no terminal).
Health said `"nightly":"ok","backup":"ok"` at once, with no timetable line run yet. A typed run was taken for cron.

Why it matters: an owner without SSH sees `ok` on the evening of the set-up and on the first morning (26 hours) even when the cron
lines are wrong. The sheet's first-morning check ("`by_hand` or `new` means that the timetable did not run: look at the cron page
today") says nothing is wrong. The go / no-go row 3 still catches it, but only on the second morning, the day of the decision.

Other ways a typed run could pass for cron: none found. By the code, `ssh host 'command'`, output sent to a file and `nohup`
all stay `by_hand`, because the SSH words are still there (read, not run one by one). `SD_BY_HAND=0` typed on purpose counts as the
timetable (run); nobody is told to type it.

What must change: in "Without SSH", put `SD_BY_HAND=1` in front of every command run that way (I checked: with it a run without SSH
words leaves the timetable mark alone), or say there that on this path health shows `ok` at once and only the second morning
counts. For the real host's list: what cron itself sets there (if it gives jobs a terminal or SSH words, `ok` never comes).

### Small

- **R3-4.** `server/bin/restore.sh` (the address prompt). `Practice.Example`, `https://practice.example` and `practice.example/` are
  refused with "that is not practice.example". Safe, but a phone or a pasted address trips it. Say "in small letters, without
  https://" in the prompt, as `setup` does.
- **R3-5.** `server/src/Core/App.php:110-115`, `server/bin/check_setup.php`, `tools/release/switch.sh:159-160`. A database with tables
  and children but no recorded site is served by any config; `check` calls it "new" ("It is new: "migrate" will give it to
  practice.example"); the night jobs run and back it up; and `sh switch.sh migrate` does **not** give it a name when no step waits
  (only `php ~/domains/ADDRESS/snowday-run.php NAME migrate` did). No step of the guide makes such a database today (a restore writes
  the name again: checked). `check` should say "has data but no site" and `migrate` should name it even when nothing waits.
- **R3-6.** `server/bin/restore.sh` (the site check). A backup in the older form, without site and kind, is refused as "not one of
  practice.example", with "made on ?, nobody knows which site" and no way in. No such backup exists on a first install. Say "made by an
  earlier version" and offer a way.
- **R3-7.** `server/src/System/Health.php`. After a database step failed half way, health keeps saying `ok`, 200, until the last good
  backup is 26 hours old. The owner knows from `migrate` itself, and the cron backup fails loudly (exit 1) but only into cron's own
  output. One word in health would do.
- **R3-8.** `server/src/Core/App.php:115`. The log line always ends "Look at "dsn" in the private config", also when the cause is a
  changed address (`origins`). Add: "or, if the address changed: docs/RELEASE.md, part 4, "The site got a new address"". Also: one line
  per refused call goes into `php-error.log`; a class of clients retrying fills it quickly.
- **R3-9.** `tools/release/switch.sh` (`back`, the banner after a failed link). When the links cannot be made, `back` ends with exit 3
  and "...run this command again", and `back` again answers "no release before it is noted, so there is nothing to go back to". I
  caused the link failure myself (my stand-in's pretend Google sets `env` to `local`), so the owner will meet this only if the links
  fail for another reason; the sentence is still wrong for `back`.
- **R3-10.** `server/tests/gate/words_check.py`. On my planted sheet it found a made-up button, a mistyped switch name, a script that
  does not exist, a wrong value, and two wrong options. It did not find: a link spelled wrong (`php ~/practise-app/bin/nightly.php`),
  a script that is not ours (`sh tidy-everything.sh`), a button name in bold without quote marks, and a real button named under the
  wrong page ("Print the cards" under Owner > Site).
- **R3-11.** `server/bin/restore.sh` (the "newer version" refusal) names the running version as "snowday-app" (the link's name), not
  the version.
- **R3-12.** `server/bin/restore.sh` (the list). The real site's script listing the practice folder ends with "To put one back: bash
  ~/snowday-app/bin/restore.sh <one of these files> u000_real", though every file in that list would be refused.

Also seen, no finding: `BACKUP_KEY=` in front of the practice restore is not needed (harmless, the guide asks for it); the header
of a backup is trusted once the file opens (needs the keys to forge).

## How it was done, and its limits

- **The system MariaDB was not reachable and not touched.** Every command ran inside a private user, mount and network namespace:
  `/run/mysqld` was an empty folder of mine, the network was cut off, and a guard checked namespace, socket owner and port owner before
  each command (exit 97 otherwise).
- **Sign-in:** there is no real Google here. For the browser steps (owner, teacher) a site's config was switched to `env` `local`
  with a pretend Google of mine, and switched back after. With `env` `local` the wrong-site check is off by design, so **all N2
  probes ran with the owner's own `staging` and `production` configs.** One stand-in effect of that switch is R3-9.
- **Stand-in aids that are not owner steps:** the "real children" were the project's fake school (`server/bin/seed.php` from my clone;
  the release rightly does not ship it); the later table in R3-1 was made by SQL, not by a built release; the next versions (one good
  step, one failing step) were built in a scratch copy; the local tag `v2027.01.2` and the moved local `main` existed only in my clone.
- All addresses were `*.example`; no `gmail.com` address was used this time. Made-up database passwords are masked in the kept logs.
- Not in the table below: browser presses, the probes with `curl` (`50-wrong-site.sh`), SQL typed as the panel would, config edits,
  the pretend-Google switch, the scratch builds.
- Scripts: `RnD/harness/phase2/deploy-rehearsal/run3/` (command log: `logs/commands.tsv`).

## What only the real host can tell (added by this round)

1. What the host's cron gives a job: SSH words or a terminal (then never `ok`), and whether the panel's "run once" looks like cron (R3-3).
2. How quickly a changed `config.php` is seen (PHP's code cache). Here it was at once; N2's "from the next request" depends on it.
3. Whether `snowday-private/logs/php-error.log` is where PHP's errors really go on the host, since the `wrong_site` message sends the
   owner there.
4. That the panel can change the practice password and that the old one stops working on devices that saved it (R3-2).

## Every command, with its exit code

Paths: `~` is the stand-in account's home, `~2` the second empty account, `SCRATCH` my work folder. "cron" in front means: run as the
fake crontab line, with no SSH words and no terminal. Exit 1 on a line that tests a refusal is the wanted answer.

| # | exit | what | command |
|---|---|---|---|
| 1 | 0 | 1.7 practice: release.py --practice --legal-draft | `python3 tools/release/release.py --practice --legal-draft` |
| 2 | 0 | 2A.1 legal_fill start | `python3 tools/release/legal_fill.py start ~/snowday-private/legal-values.json` |
| 3 | 0 | 2A.3 legal_fill check | `python3 tools/release/legal_fill.py check ~/snowday-private/legal-values.json` |
| 4 | 0 | 1.7 real: release.py | `python3 tools/release/release.py` |
| 5 | 0 | 1.9 practice: setup | `cd ~/snowday-uploads/p-0064d3c9ac && sh switch.sh setup practice.example` |
| 6 | 0 | 1.11 practice: install | `cd ~/snowday-uploads/p-0064d3c9ac && sh switch.sh install` |
| 7 | 0 | 1.11 practice: check | `cd ~/snowday-uploads/p-0064d3c9ac && sh switch.sh check` |
| 8 | 0 | 1.12 practice: migrate | `cd ~/snowday-uploads/p-0064d3c9ac && sh switch.sh migrate` |
| 9 | 0 | 1.13 practice: live | `cd ~/snowday-uploads/p-0064d3c9ac && sh switch.sh live` |
| 10 | 0 | 1.14 practice: first backup (SSH window) | `php ~/practice-app/bin/backup.php` |
| 11 | 0 | 1.14 practice: first nightly (SSH window) | `php ~/practice-app/bin/nightly.php` |
| 12 | 0 | 1.16 practice: check_site after step 14 | `python3 tools/release/check_site.py http://127.0.0.1:8090 --release dist/release/p-0064d3c9ac` |
| 13 | 0 | the night after: cron practice-app/nightly.php | `cron /usr/bin/php ~/practice-app/bin/nightly.php` |
| 14 | 0 | the night after: cron practice-app/backup.php | `cron /usr/bin/php ~/practice-app/bin/backup.php` |
| 15 | 0 | 1.9 real: setup | `cd ~/snowday-uploads/v2027.01.2 && sh switch.sh setup game.example` |
| 16 | 0 | 1.11-13 real: install | `cd ~/snowday-uploads/v2027.01.2 && sh switch.sh install` |
| 17 | 0 | 1.11-13 real: check | `cd ~/snowday-uploads/v2027.01.2 && sh switch.sh check` |
| 18 | 0 | 1.11-13 real: migrate | `cd ~/snowday-uploads/v2027.01.2 && sh switch.sh migrate` |
| 19 | 0 | 1.11-13 real: live | `cd ~/snowday-uploads/v2027.01.2 && sh switch.sh live` |
| 20 | 0 | 1.14 real, WITHOUT SSH (panel: Cron, Custom, run once): backup | `php ~/snowday-app/bin/backup.php </dev/null >SCRATCH/logs/once.out 2>&1` |
| 21 | 0 | 1.14 real, WITHOUT SSH (panel: Cron, Custom, run once): nightly | `php ~/snowday-app/bin/nightly.php </dev/null >SCRATCH/logs/once.out 2>&1` |
| 22 | 0 | 1.17 real: picture_login on | `php ~/snowday-app/bin/flags.php picture_login on` |
| 23 | 0 | 1.17 practice: picture_login on | `php ~/practice-app/bin/flags.php picture_login on` |
| 24 | 0 | 1.17 real: student_signup pilot | `php ~/snowday-app/bin/flags.php student_signup pilot` |
| 25 | 0 | 1.17 practice: student_signup pilot | `php ~/practice-app/bin/flags.php student_signup pilot` |
| 26 | 0 | 1.17 real: accounts_mode optional | `php ~/snowday-app/bin/flags.php accounts_mode optional` |
| 27 | 0 | 1.17 practice: accounts_mode optional | `php ~/practice-app/bin/flags.php accounts_mode optional` |
| 28 | 0 | N1 words_check.py (clean) | `python3 server/tests/gate/words_check.py` |
| 29 | 0 | N1 words_check.py --selftest | `python3 server/tests/gate/words_check.py --selftest` |
| 30 | 1 | N1 words_check.py on a sheet with made-up names and commands (scratch copy) | `python3 51-words-plant.py SCRATCH; python3 server/tests/gate/words_check.py` |
| 31 | 1 | N2-A: the real site's night jobs while its config names the practice database: cron snowday-app/nightly.php | `cron /usr/bin/php ~/snowday-app/bin/nightly.php` |
| 32 | 1 | N2-A: the real site's night jobs while its config names the practice database: cron snowday-app/backup.php | `cron /usr/bin/php ~/snowday-app/bin/backup.php` |
| 33 | 1 | N2-B: the practice site's night jobs while its config names the real database: cron practice-app/nightly.php | `cron /usr/bin/php ~/practice-app/bin/nightly.php` |
| 34 | 1 | N2-B: the practice site's night jobs while its config names the real database: cron practice-app/backup.php | `cron /usr/bin/php ~/practice-app/bin/backup.php` |
| 35 | 1 | N2-B: switch.sh check says | `cd ~/snowday-uploads/p-0064d3c9ac && sh switch.sh check` |
| 36 | 0 | N2-D: check, the practice database has no recorded site | `cd ~/snowday-uploads/p-0064d3c9ac && sh switch.sh check` |
| 37 | 0 | N2-D: night jobs, no recorded site: cron practice-app/nightly.php | `cron /usr/bin/php ~/practice-app/bin/nightly.php` |
| 38 | 0 | N2-D: night jobs, no recorded site: cron practice-app/backup.php | `cron /usr/bin/php ~/practice-app/bin/backup.php` |
| 39 | 0 | N2-D: migrate on a full database with no recorded site | `cd ~/snowday-uploads/p-0064d3c9ac && sh switch.sh migrate` |
| 40 | 0 | N2-D: the migrate job itself, to record the site again | `php ~/domains/practice.example/snowday-run.php p-0064d3c9ac migrate` |
| 41 | 0 | N6: next version install (p-0ae4b72563) | `cd ~/snowday-uploads/p-0ae4b72563 && sh switch.sh install` |
| 42 | 0 | N6: next version migrate (p-0ae4b72563) | `cd ~/snowday-uploads/p-0ae4b72563 && sh switch.sh migrate` |
| 43 | 0 | N6: next version live (p-0ae4b72563) | `cd ~/snowday-uploads/p-0ae4b72563 && sh switch.sh live` |
| 44 | 3 | N6: back across the database change | `cd ~/snowday-uploads/p-0ae4b72563 && sh switch.sh back` |
| 45 | 0 | N6: status after back | `cd ~/snowday-uploads/p-0ae4b72563 && sh switch.sh status` |
| 46 | 1 | N6: 'run this command again' after back ended with exit 3 | `cd ~/snowday-uploads/p-0ae4b72563 && sh switch.sh back` |
| 47 | 0 | N6: status | `cd ~/snowday-uploads/p-0ae4b72563 && sh switch.sh status` |
| 48 | 0 | N6: forward again (live p-0ae4b72563) | `cd ~/snowday-uploads/p-0ae4b72563 && sh switch.sh live` |
| 49 | 0 | N6: back across the database change, the owner's config | `cd ~/snowday-uploads/p-0ae4b72563 && sh switch.sh back` |
| 50 | 0 | N6: status | `cd ~/snowday-uploads/p-0ae4b72563 && sh switch.sh status` |
| 51 | 1 | N6: script deletion while a later table is not in the map (my simulated table) | `php ~/practice-app/bin/delete_student.php 5` |
| 52 | 1 | N6: after back, delete a child with the runbook's script (dry) | `php ~/practice-app/bin/delete_student.php 5` |
| 53 | 1 | N6: after back, delete a child with the runbook's script | `php ~/practice-app/bin/delete_student.php 5 --yes` |
| 54 | 0 | N6: night jobs after back: cron practice-app/nightly.php | `cron /usr/bin/php ~/practice-app/bin/nightly.php` |
| 55 | 0 | N6: night jobs after back: cron practice-app/backup.php | `cron /usr/bin/php ~/practice-app/bin/backup.php` |
| 56 | 0 | N6: tidy after back | `cd ~/snowday-uploads/p-0ae4b72563 && sh switch.sh tidy` |
| 57 | 0 | N6: tidy --yes after back | `cd ~/snowday-uploads/p-0ae4b72563 && sh switch.sh tidy --yes` |
| 58 | 0 | N6: after back, delete a child with the runbook's script (says what it would do) | `php ~/practice-app/bin/delete_student.php 93CTRX 'Cedar C.'` |
| 59 | 0 | N6: after back, delete a child with the runbook's script, --yes | `php ~/practice-app/bin/delete_student.php 93CTRX 'Cedar C.' --yes` |
| 60 | 1 | N6: the OLDER version's deletion script typed by its folder | `php ~/domains/practice.example/snowday-app-p-0064d3c9ac/bin/delete_student.php 93CTRX 'Birch B.'` |
| 61 | 1 | stand-in aid: fake school into the REAL stand-in (stands for real children) | `php ~/snowday-app/bin/seed.php` |
| 62 | 0 | the real site's backup, as the timetable makes it | `/bin/bash ~/snowday-app/bin/backup.sh` |
| 63 | 0 | the real site's backup, as the timetable makes it | `/bin/bash ~/snowday-app/bin/backup.sh` |
| 64 | 0 | N7: install the version whose database step fails (p-496b68932e) | `cd ~/snowday-uploads/p-496b68932e && sh switch.sh install` |
| 65 | 1 | N7: migrate, the step fails half way | `cd ~/snowday-uploads/p-496b68932e && sh switch.sh migrate` |
| 66 | 1 | N7: backup typed after the failed step | `/bin/bash ~/practice-app/bin/backup.sh` |
| 67 | 0 | N7: night jobs after the failed step: cron practice-app/nightly.php | `cron /usr/bin/php ~/practice-app/bin/nightly.php` |
| 68 | 1 | N7: night jobs after the failed step: cron practice-app/backup.php | `cron /usr/bin/php ~/practice-app/bin/backup.php` |
| 69 | 1 | N7: live after the failed step | `cd ~/snowday-uploads/p-496b68932e && sh switch.sh live` |
| 70 | 1 | N7: migrate again after the failed step | `cd ~/snowday-uploads/p-496b68932e && sh switch.sh migrate` |
| 71 | 0 | N7: check after the failed step | `cd ~/snowday-uploads/p-496b68932e && sh switch.sh check` |
| 72 | 1 | N7: the OLDER live version's migrate (its own upload) after the failed step | `cd ~/snowday-uploads/p-0064d3c9ac && sh switch.sh migrate` |
| 73 | 1 | N7: backup typed after the failed step (whole answer) | `/bin/bash ~/practice-app/bin/backup.sh` |
| 74 | 1 | N7: the printed restore line, typing 'practise.example' | `printf '%s\n' 'practise.example' \| bash ~/domains/practice.example/snowday-app-p-0ae4b72563/bin/restore.sh ~/domains/practice.example/snowday-private/backups/snowday-daily-20261224-012132.sql.gz.enc u000_practice --yes` |
| 75 | 1 | N7: the printed restore line, typing 'Practice.Example' | `printf '%s\n' 'Practice.Example' \| bash ~/domains/practice.example/snowday-app-p-0ae4b72563/bin/restore.sh ~/domains/practice.example/snowday-private/backups/snowday-daily-20261224-012132.sql.gz.enc u000_practice --yes` |
| 76 | 1 | N7: the printed restore line, typing 'https://practice.example' | `printf '%s\n' 'https://practice.example' \| bash ~/domains/practice.example/snowday-app-p-0ae4b72563/bin/restore.sh ~/domains/practice.example/snowday-private/backups/snowday-daily-20261224-012132.sql.gz.enc u000_practice --yes` |
| 77 | 1 | N7: the printed restore line, typing 'practice.example/' | `printf '%s\n' 'practice.example/' \| bash ~/domains/practice.example/snowday-app-p-0ae4b72563/bin/restore.sh ~/domains/practice.example/snowday-private/backups/snowday-daily-20261224-012132.sql.gz.enc u000_practice --yes` |
| 78 | 0 | N7: the printed restore line, typing ' practice.example' | `printf '%s\n' ' practice.example' \| bash ~/domains/practice.example/snowday-app-p-0ae4b72563/bin/restore.sh ~/domains/practice.example/snowday-private/backups/snowday-daily-20261224-012132.sql.gz.enc u000_practice --yes` |
| 79 | 1 | N7: the printed restore line, typing 'game.example' | `printf '%s\n' 'game.example' \| bash ~/domains/practice.example/snowday-app-p-0ae4b72563/bin/restore.sh ~/domains/practice.example/snowday-private/backups/snowday-daily-20261224-012132.sql.gz.enc u000_practice --yes` |
| 80 | 1 | N7: the printed restore line, typing 'u000_practice' | `printf '%s\n' 'u000_practice' \| bash ~/domains/practice.example/snowday-app-p-0ae4b72563/bin/restore.sh ~/domains/practice.example/snowday-private/backups/snowday-daily-20261224-012132.sql.gz.enc u000_practice --yes` |
| 81 | 1 | N7: the printed restore line, typing '' | `printf '%s\n' '' \| bash ~/domains/practice.example/snowday-app-p-0ae4b72563/bin/restore.sh ~/domains/practice.example/snowday-private/backups/snowday-daily-20261224-012132.sql.gz.enc u000_practice --yes` |
| 82 | 0 | N7: after the restore, nightly --accept-clock-jump | `php ~/practice-app/bin/nightly.php --accept-clock-jump` |
| 83 | 0 | N7: after the restore, maintenance off | `php ~/practice-app/bin/flags.php maintenance off` |
| 84 | 0 | N7: status after the way back | `cd ~/snowday-uploads/p-0064d3c9ac && sh switch.sh status` |
| 85 | 0 | N7: night jobs after the way back: cron practice-app/nightly.php | `cron /usr/bin/php ~/practice-app/bin/nightly.php` |
| 86 | 0 | N7: night jobs after the way back: cron practice-app/backup.php | `cron /usr/bin/php ~/practice-app/bin/backup.php` |
| 87 | 1 | N3-1: practice backup into the REAL site, the real site's script (key of practice in front) | `printf 'game.example\n' \| BACKUP_KEY=~/practice-private/backup.key bash ~/snowday-app/bin/restore.sh ~/practice-private/backups/snowday-daily-20261224-012240.sql.gz.enc u000_real --yes` |
| 88 | 1 | N3-2: the same with --site-moved-from=practice.example | `printf 'game.example\n' \| BACKUP_KEY=~/practice-private/backup.key bash ~/snowday-app/bin/restore.sh ~/practice-private/backups/snowday-daily-20261224-012240.sql.gz.enc u000_real --yes --site-moved-from=practice.example` |
| 89 | 1 | N3-3: the practice script, told the real database's name | `printf 'practice.example\n' \| bash ~/practice-app/bin/restore.sh ~/practice-private/backups/snowday-daily-20261224-012240.sql.gz.enc u000_real --yes` |
| 90 | 0 | N3-4: the real site's script on the practice folder, no file (list) | `BACKUP_KEY=~/practice-private/backup.key bash ~/snowday-app/bin/restore.sh ~/practice-private` |
| 91 | 0 | N3-5: the real backup into practice WITHOUT the real key in front | `printf 'practice.example\n' \| bash ~/practice-app/bin/restore.sh ~/snowday-private/backups/snowday-daily-20261224-012102.sql.gz.enc u000_practice --yes` |
| 92 | 0 | N3: after real-into-practice, the two commands for the end | `php ~/practice-app/bin/nightly.php --accept-clock-jump && php ~/practice-app/bin/flags.php maintenance off` |
| 93 | 0 | N3: on the REAL site a child is deleted after the copy was made | `php ~/snowday-app/bin/delete_student.php isfcfrem7cqh --yes` |
| 94 | 0 | N3: the practice site's night jobs with the copy in it: cron practice-app/nightly.php | `cron /usr/bin/php ~/practice-app/bin/nightly.php` |
| 95 | 0 | N3: the practice site's night jobs with the copy in it: cron practice-app/backup.php | `cron /usr/bin/php ~/practice-app/bin/backup.php` |
| 96 | 0 | N3: the deletion list of the real site, applied to the practice copy (says what it would do) | `php ~/practice-app/bin/delete_student.php --again --list=$HOME/snowday-private/deletions.log` |
| 97 | 0 | N3: the same with --yes | `php ~/practice-app/bin/delete_student.php --again --list=$HOME/snowday-private/deletions.log --yes` |
| 98 | 1 | N3-6: a practice backup renamed into the real site's backups folder | `printf 'game.example\n' \| bash ~/snowday-app/bin/restore.sh ~/snowday-private/backups/snowday-daily-20261224-013000.sql.gz.enc u000_real --yes` |
| 99 | 1 | N3-7: the same, with the practice key in front | `printf 'game.example\n' \| BACKUP_KEY=~/practice-private/backup.key bash ~/snowday-app/bin/restore.sh ~/snowday-private/backups/snowday-daily-20261224-013000.sql.gz.enc u000_real --yes` |
| 100 | 1 | N3-8: practice data whose last line was edited to name the real site (wrong address typed, so nothing changes) | `printf 'no\n' \| bash ~/snowday-app/bin/restore.sh ~/snowday-private/backups/snowday-daily-20261224-013100.sql.gz.enc u000_real --yes` |
| 101 | 1 | N3-9: the practice site's own backup in the older form, without site and kind | `printf 'practice.example\n' \| bash ~/practice-app/bin/restore.sh ~/practice-private/backups/snowday-daily-20261224-010000.sql.gz.enc u000_practice --yes` |
| 102 | 1 | N2: check with the practice config on the real database | `cd ~/snowday-uploads/p-0ae4b72563 && sh switch.sh check` |
| 103 | 1 | N2: migrate with the practice config on the real database | `cd ~/snowday-uploads/p-0ae4b72563 && sh switch.sh migrate` |
| 104 | 1 | N2: live with the practice config on the real database | `cd ~/snowday-uploads/p-0ae4b72563 && sh switch.sh live` |
| 105 | 1 | N2: back with the practice config on the real database | `cd ~/snowday-uploads/p-0ae4b72563 && sh switch.sh back` |
| 106 | 0 | N2: status | `cd ~/snowday-uploads/p-0ae4b72563 && sh switch.sh status` |
| 107 | 1 | N2: flags.php with the practice config on the real database | `php ~/practice-app/bin/flags.php maintenance on` |
| 108 | 1 | N2: delete_student.php with the practice config on the real database | `php ~/practice-app/bin/delete_student.php --again --yes` |
| 109 | 0 | N8: SD_BY_HAND=1 from a timetable-like run | `SD_BY_HAND=1 php ~/snowday-app/bin/nightly.php` |
| 110 | 0 | N8: SD_BY_HAND=0 typed in an SSH window | `SD_BY_HAND=0 php ~/snowday-app/bin/nightly.php` |
| 111 | 1 | N4: setup with a typing mistake that is no site (second account) | `cd ~/snowday-uploads/p-0064d3c9ac && sh switch.sh setup practise.example` |
| 112 | 1 | N4: setup with no address | `cd ~/snowday-uploads/p-0064d3c9ac && sh switch.sh setup` |
| 113 | 1 | N4: setup https://practice.example/ (as copied from the browser) | `cd ~/snowday-uploads/p-0064d3c9ac && sh switch.sh setup https://practice.example/` |
| 114 | 0 | N5: practice release, setup with the address of another website of the owner | `cd ~/snowday-uploads/p-0064d3c9ac && sh switch.sh setup blog.example` |
| 115 | 1 | N5: now the right address, before taking anything away | `cd ~/snowday-uploads/p-0064d3c9ac && sh switch.sh setup practice.example` |
| 116 | 0 | N5: part 4: ls the wrong private folder | `ls ~/domains/blog.example/snowday-private` |
| 117 | 0 | N5: part 4: rm -r the wrong private folder | `rm -r ~/domains/blog.example/snowday-private` |
| 118 | 0 | N5: part 4: rm the note | `rm ~/snowday-practice.conf` |
| 119 | 0 | N5: setup with the right address | `cd ~/snowday-uploads/p-0064d3c9ac && sh switch.sh setup practice.example` |
| 120 | 1 | N5: real release, setup with the PRACTICE address | `cd ~/snowday-uploads/v2027.01.2 && sh switch.sh setup practice.example` |
| 121 | 1 | N5: practice release, a second setup with the real address | `cd ~/snowday-uploads/p-0064d3c9ac && sh switch.sh setup game.example` |
| 122 | 0 | N2: the row of the table: the site got a new address (www added in front) | `php ~/domains/practice.example/snowday-run.php p-0064d3c9ac migrate --site-moved-from=practice.example` |
| 123 | 0 | N2: and back to the first address | `php ~/domains/practice.example/snowday-run.php p-0064d3c9ac migrate --site-moved-from=www.practice.example` |

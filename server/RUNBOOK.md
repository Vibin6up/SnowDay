# Running Snow Day: what to do, and when

For the owner. Every command is typed on the host, in the SSH window, in the home folder. On the host the contents of `server/` are in
`~/snowday-app/`, the private config is `~/snowday-private/config.php`. Scripts that change something say first what they will do and act
only with `--yes`. To try them at home: `python3 server/dev.py up`, `seed`, then put
`SNOWDAY_CONFIG=~/.local/share/snowday-dev/default/config.php` in front and use `server/bin/` instead of `snowday-app/bin/`.

## Putting a new version online
1. `bash snowday-app/bin/backup.sh`: a backup first, every time.
2. Upload: the contents of `server/` to `~/snowday-app/`; `api/`, `teach/` and the built game to the web root.
3. ```
   php snowday-app/bin/migrate.php        # changes to the database
   php snowday-app/bin/guards.php         # the guards of the coins; "missing" is allowed, see SCHEMA.md
   php snowday-app/bin/load_skills.php    # the list of skills and standard codes
   php snowday-app/bin/teach_htaccess.php > <web root>/teach/.htaccess
   ```
4. Open `/api/v1/health`: `"ok":true`. Sign in once as yourself.

## Every night (hPanel → Cron Jobs, two lines; the times are the host's clock, so check that it is night in Indiana)
```
15 7 * * *   php $HOME/snowday-app/bin/nightly.php >> $HOME/snowday-private/logs/nightly.log 2>&1
45 7 * * *   bash $HOME/snowday-app/bin/backup.sh  >> $HOME/snowday-private/logs/backup.log 2>&1
```
`/api/v1/health` turns to `"ok":false` when either had no good run for 26 hours. Let the uptime checker watch it. By hand:
`php snowday-app/bin/nightly.php --dry-run` only counts; without it, it works; running it twice does no harm.
Encrypt the backups: `openssl rand -hex 32 > ~/snowday-private/backup.key && chmod 600 ~/snowday-private/backup.key`, and keep the key in your
password manager. Without the key nobody can open them. Once a week download the newest file from `~/snowday-private/backups/`.

## A parent or the school asks for a child's data
Check with the school that the request is genuine. Answer within 10 business days.
```
php snowday-app/bin/export_student.php "Pinecone Room" "Acorn A."         # who it finds, and how much there is
php snowday-app/bin/export_student.php "Pinecone Room" "Acorn A." --yes   # writes two files to ~/snowday-private/exports/
```
The `.txt` is a summary to read, the `.json` is everything. Hand both over in a safe way, not by plain email, then delete them there. If two
children have the name it lists their ids; use the id instead: `export_student.php abc234def567`. A whole class: `export_class.php "Pinecone Room" --yes`.

## A parent or the school asks to delete a child's data
Export first if somebody may want a copy: deleting cannot be undone. Within 30 days of the request.
```
php snowday-app/bin/delete_student.php "Pinecone Room" "Acorn A."         # shows whom and how much
php snowday-app/bin/delete_student.php "Pinecone Room" "Acorn A." --yes   # deletes, then searches the database for the child
```
Tell the school in writing when it is done. **What stays, on purpose:** a note that account number so-and-so was deleted, with no name (to prove it, and to
delete again after a restore); that something changed in the class, without whom it was about; how many coins a class was given; the server's log
lines with the number, for 14 days; and backups made before, for about 60 days. The browser the child used keeps its copy until somebody signs out there.
A whole class: `delete_class.php "Pinecone Room" --yes`. Children with a Google account keep theirs: delete them one by one if they must go too.

## A teacher's account was taken over
1. `php snowday-app/bin/lock_account.php teacher@school.example --yes`: signed out everywhere, no way back in, and the class codes let nobody in. Nothing is lost.
2. The teacher changes the Google password and signs out other devices at Google.
3. Look at what was done: `SELECT created_at, action, class_id, target_id FROM audit_log WHERE actor_id = ... ORDER BY id DESC` in phpMyAdmin.
4. `lock_account.php teacher@school.example --open --yes`. The teacher makes a new class code on the class page. Children's data seen by a stranger: tell the school within 72 hours.

## Something is wrong during a lesson: guest play for everybody
```
php snowday-app/bin/flags.php accounts_mode off      # nobody is signed in, everybody plays as before; nothing is deleted
php snowday-app/bin/flags.php accounts_mode optional # back again
```

## Putting a backup back
Practise with staging first. A restore **replaces** the database, so everything since that night is lost.
```
php snowday-app/bin/flags.php maintenance on
bash snowday-app/bin/backup.sh ~/snowday-private/before-restore                       # today's state, whatever it is
bash snowday-app/bin/restore.sh ~/snowday-private/backups/<file> <database> --replace        # says what it would do
bash snowday-app/bin/restore.sh ~/snowday-private/backups/<file> <database> --yes --replace
php snowday-app/bin/migrate.php && php snowday-app/bin/guards.php
php snowday-app/bin/delete_student.php --again --yes     # children deleted since that backup are deleted again: we promised that
php snowday-app/bin/flags.php maintenance off
```
Into staging: put `SNOWDAY_CONFIG=<staging's config.php>` in front of `restore.sh` and name staging's database. Keep `deletions.log` (beside the config) with the
backups: without it the last step does not know whom.

## Go or no-go for January 4
**A "no" on any line marked ● means guest play that day** (`accounts_mode off`). Tested on December 22 on the build computer unless it says otherwise.

| | | Line | Evidence |
|---|---|---|---|
| [x] | ● | Nobody reaches what they should not | `php server/tests/gate/refusal_test.php`: 53 calls, 22 kinds of caller, 3,381 requests, 0 failures. 10 planted faults, 10 caught (`plant_faults.py`). Run again after every merge |
| [ ] | ● | The same, green on the version that goes online | the run of GitHub's "server" check on that commit: ______ |
| [x] | ● | A deleted child is gone | `delete_test.php`: a child with rows in all 31 tables that can hold one; nothing found afterwards in any column. Not yet tried on the host |
| [x] | ● | A backup comes back | `restore_check.py`: 42 tables, 31,005 rows, equal in a second database; also encrypted |
| [ ] | ● | A backup of the host comes back into staging | **owner**: date ______ file ______ |
| [x] | | The nightly job does its work | `nightly_test.php`: every step, twice, and with one step broken |
| [ ] | ● | The nightly job and the backup ran on the host | **owner**: `/api/v1/health` shows `cron_age_s` under 93,600 on two mornings: ______ |
| [x] | | 60 children at once | `load_test.py`, 10 minutes on the build computer: 2,564 calls, 0 errors, p50 7 ms, p95 17 ms, p99 26 ms (budget 60 / 250). No `/sync` in it yet |
| [ ] | | 60 children at once on staging, with `/sync` | p95 ______ ms, errors ______, queries for one sync ______ (8 at most) |
| [ ] | ● | Real Google sign-in: one teacher, one student account | **owner**: ______ (or picture cards, if the district blocks Google) |
| [ ] | ● | The first teacher is approved and the school has a `student` rule | **owner**: a child of the school can join with the code: ______ |
| [ ] | ● | 3 Chromebooks at home: sign-in, two children one after the other on one device, Wi-Fi off and on, lid closed | **owner**: ______ |
| [ ] | | The school's Wi-Fi opens the site | **owner**: ______ |
| [ ] | ● | Privacy, terms and retention pages are online, with a mailbox somebody reads | **owner**: ______ |

School approval in writing is not on the list: the district does not ask for it (decision D62).

**Not built yet:** the job that folds coin details after 90 days (first needed in early April) and the totals without names. Both are promised in `legal/retention.html`.

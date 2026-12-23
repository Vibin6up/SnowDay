# Running Snow Day: what to do, and when

For the owner. Commands are typed in the SSH window (hPanel → Advanced → SSH Access; switch it on, and off again afterwards). They can be copied as
they stand, from any folder: `~` is your home folder there. Names such as `"Pinecone Room"`, `"Acorn A."` and `teacher1@example.test` are examples: put the real ones between the
quotes. Scripts that change something first say what they will do, and act only with `--yes`. The host has PHP 8.3 and MariaDB 12.3.

| On the host | Holds |
|---|---|
| `~/snowday-app/` | the contents of the project's `server/` folder |
| `~/snowday-private/` | `config.php` (passwords), `backups/`, `logs/`, `deletions.log`. **Child data, never to be shared:** `backups/`, `exports/` (gone after 30 days), `before-restore/` (gone after 7 days) |
| the site's own folder | the game, `api/`, `teach/` |

## Putting a new version online
1. A backup first, every time:
```
bash ~/snowday-app/bin/backup.sh
```
2. Upload: the contents of `server/` to `~/snowday-app/`; `api/`, `teach/` and the built game to the site's own folder.
3. The database, the skills and the dashboard's headers. The first line finds the site's folder by itself and shows it; if it shows nothing, `teach/` is not uploaded yet.
```
for d in ~/domains/*/public_html ~/domains/*/public_html/*; do [ -d "$d/teach" ] && SITE="$d"; done; echo "$SITE"
php ~/snowday-app/bin/migrate.php
php ~/snowday-app/bin/guards.php
php ~/snowday-app/bin/load_skills.php
php ~/snowday-app/bin/teach_htaccess.php > "$SITE/teach/.htaccess"
```
   `guards.php` may say "missing": the host does not allow that kind of guard, and the server works without.
4. The first time: the two jobs below. Then open `/api/v1/health` on the site: `"ok":true`. Sign in once as yourself.

## Every night: two jobs
hPanel → Advanced → Cron Jobs. Choose the kind **PHP**. The form has `/usr/bin/php /home/<your account>/` in front already; type only the rest, exactly, with nothing after it:

| Type this | Minute | Hour | Day, month, weekday |
|---|---|---|---|
| `snowday-app/bin/nightly.php` | 15 | 7 | every |
| `snowday-app/bin/backup.php` | 45 | 7 | every |

7:15 is 2:15 or 3:15 at night in Indiana when the host's clock is UTC; `date` in the SSH window shows its clock. Both write what they did to `~/snowday-private/logs/`.
If the second one says that PHP may not start other programs, use the kind **Custom** for it, and let this line print what to type there:
```
echo "/bin/bash $(cd ~/snowday-app/bin && pwd)/backup.sh"
```

**`/api/v1/health` watches both.** Let an uptime checker look at it.

| It says | Meaning |
|---|---|
| `"jobs":{"nightly":"ok","backup":"ok"}` | both ran well in the last 26 hours |
| `"never"` | that job has never ended well. **Right after the first upload this is normal**: run both by hand (below) and it turns `ok`. The next day it must still be `ok`, or the cron form is wrong |
| `"late"` | no good run for 26 hours. Read its log in `~/snowday-private/logs/` |

```
php ~/snowday-app/bin/nightly.php --dry-run
php ~/snowday-app/bin/nightly.php
php ~/snowday-app/bin/backup.php
```
The first only counts. Twice does no harm. **"Nothing was removed, because with a wrong clock..."**: the job stops when more than 36 hours have passed since its last run. Type `date`. Is the
date right (the job was off for some days, or a backup was put back)? Then once: `php ~/snowday-app/bin/nightly.php --accept-clock-jump`. Is it wrong? Tell the host, and do not use that option.

Encrypt the backups, once. Then show the key and keep it in your password manager: without it nobody can open them.
```
[ -s ~/snowday-private/backup.key ] || (umask 077; openssl rand -hex 32 > ~/snowday-private/backup.key)
cat ~/snowday-private/backup.key
```
Once a week download the newest file of `~/snowday-private/backups/` to a private place.

## A parent or the school asks for a child's data
Check with the school that the request is genuine. Answer within 10 business days. The first line shows whom it finds, the second writes two files and says where.
```
php ~/snowday-app/bin/export_student.php "Pinecone Room" "Acorn A."
php ~/snowday-app/bin/export_student.php "Pinecone Room" "Acorn A." --yes
```
The `.txt` is a summary to read, the `.json` is everything. Hand both over in a safe way, not by plain email, then delete them there. If two children have the name it lists their ids: put the id in place of
class and name. A whole class:
```
php ~/snowday-app/bin/export_class.php "Pinecone Room" --yes
```

## A parent or the school asks to delete a child's data
Export first if somebody may want a copy: deleting cannot be undone. Within 30 days of the request.
```
php ~/snowday-app/bin/delete_student.php "Pinecone Room" "Acorn A."
php ~/snowday-app/bin/delete_student.php "Pinecone Room" "Acorn A." --yes
```
It also removes exports with that child in them, and then searches the database for the child. Delete copies you downloaded or handed on yourself. Tell the school in writing when it is done.
**What stays, on purpose:** a note that account number so-and-so was deleted, with no name (to prove it, and to delete again after a restore); that something changed in the class, without whom it was about; how many
coins a class was given; the server's log lines with the number, for 14 days; and backups made before, for about 60 days. The browser the child used keeps its copy until somebody signs out there.
A whole class (a teacher can do the same on the class page, after archiving it). Children with a Google account keep theirs: delete them one by one if they must go too.
```
php ~/snowday-app/bin/delete_class.php "Icicle Room"
php ~/snowday-app/bin/delete_class.php "Icicle Room" --yes
```

## A teacher's account was taken over
1. Signed out everywhere, no way back in, and the class codes let nobody in. Nothing is lost. It also lists the last 30 things the account did:
```
php ~/snowday-app/bin/lock_account.php teacher1@example.test --yes
```
2. The teacher changes the Google password and signs out other devices at Google.
3. Read the list: classes changed, children moved or removed. If a stranger may have seen children's data, tell the school within 72 hours.
4. Open the account again; then the teacher makes a new class code on the class page.
```
php ~/snowday-app/bin/lock_account.php teacher1@example.test --open --yes
```

## Something is wrong during a lesson: guest play for everybody
Nobody is signed in, everybody plays as before, nothing is deleted. The second line switches accounts on again.
```
php ~/snowday-app/bin/flags.php accounts_mode off
php ~/snowday-app/bin/flags.php accounts_mode optional
```

## Letting parents in
They can sign up and wait. Approving them stays shut until the parent wording on the privacy pages is checked; then:
```
php ~/snowday-app/bin/flags.php parent_approval on
```

## Putting a backup back
Practise with staging first. Everything since that backup is lost. This lists the backups, and its last line is the command:
```
bash ~/snowday-app/bin/restore.sh
```
1. Copy that last line, put the file you want in it, and run it: it says what it would do. Run it again with ` --yes` at the end. For the live database it asks you to type the database's name.
2. By itself it then keeps a copy of what was there (7 days), shuts the site (maintenance), puts the backup in, and **deletes again every child and class deleted since**. If it says NOT FINISHED, the site stays shut: run it again or ask the developer.
3. Look: it must end with `RESTORED`. Then the last two steps, which nobody does for you:
```
php ~/snowday-app/bin/nightly.php --accept-clock-jump
php ~/snowday-app/bin/flags.php maintenance off
```
Staging has a folder of its own with its own `snowday-app/` and `snowday-private/`: use the `restore.sh` in there, with the full path of the live site's backup file. It also reads the `deletions.log` that lies one folder above
the backup file, so leave the file where it is. **Whenever you copy backups somewhere else, copy `deletions.log` with them:** without it nobody knows whom to delete again.

## Go or no-go for January 4
**A "no" on any line marked ● means guest play that day** (`accounts_mode off`). Tested on December 23 on the build computer unless it says otherwise.

| | | Line | Evidence |
|---|---|---|---|
| [x] | ● | Nobody reaches what they should not | `php server/tests/gate/refusal_test.php`: 63 calls, 22 kinds of caller, 5,078 requests, 0 failures. 15 planted faults, 15 caught (`plant_faults.py`) |
| [ ] | ● | The same, green on the version that goes online | the run of GitHub's "server" check on that commit: ______ |
| [x] | ● | A deleted child is gone | `delete_test.php`: rows in all 31 tables that can hold a child; nothing found afterwards in any column or export. Not yet tried on the host |
| [x] | ● | A backup comes back, and deleted children do not | `restore_check.py`: 43 tables, about 31,400 rows equal in a second database; a class deleted on the web page stays deleted after the restore |
| [ ] | ● | A backup of the host comes back into staging | **owner**: date ______ file ______ |
| [x] | | The nightly job does its work | `nightly_test.php`: every step, twice, with one step broken, and with a wrong clock |
| [ ] | ● | Both jobs ran on the host by themselves | **owner**: `/api/v1/health` says `ok` for both on two mornings: ______ |
| [x] | | Every command on this page runs as written | `runbook_check.py`, in a copy of the host's folders, from `/`, with no HOME |
| [x] | | 60 children at once | `load_test.py`, 10 minutes on the build computer: 2,564 calls, 0 errors, p50 7 ms, p95 17 ms, p99 26 ms (budget 60 / 250). No `/sync` in it yet |
| [ ] | | 60 children at once on staging, with `/sync` | p95 ______ ms, errors ______, queries for one sync ______ (8 at most) |
| [ ] | ● | Real Google sign-in: one teacher, one student account | **owner**: ______ (or picture cards, if the district blocks Google) |
| [ ] | ● | The school's **student addresses** are entered on the owner page, and the **staff domain** if its teachers should get in without waiting | **owner**: entered on ______. Never write a school's name into the project: it is public |
| [ ] | ● | The first teacher is approved, and a child of the school can join with the class code | **owner**: ______ |
| [ ] | ● | **Parents are in the pilot:** the parent wording on the privacy pages is checked, **before** `parent_approval` is switched on | **owner**: checked by ______ on ______. A "no" here keeps parents waiting; teachers and children can still go |
| [ ] | ● | 3 Chromebooks at home: sign-in, two children one after the other on one device, Wi-Fi off and on, lid closed | **owner**: ______ |
| [ ] | | The school's Wi-Fi opens the site | **owner**: ______ |
| [ ] | ● | Privacy, terms and retention pages are online, with a mailbox somebody reads | **owner**: ______ |

School approval in writing is not on the list: the district does not ask for it (decision D62).

**Not built yet:** the job that folds coin details after 90 days (first needed in early April) and the totals without names. Both are promised in `legal/retention.html`.

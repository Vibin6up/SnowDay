# Running Snow Day: what to do, and when

For the owner. Commands are typed in the SSH window (hPanel → Advanced → SSH Access; switch it on, and off again afterwards). They can be copied as
they stand, from any folder: `~` is your home folder there. Names such as `"Pinecone Room"`, `"Acorn A."` and `teacher1@example.test` are examples: put the real ones between the
quotes. Scripts that change something first say what they will do, and act only with `--yes`. The host has PHP 8.3 and MariaDB 12.3.

| On the host | Holds |
|---|---|
| `~/snowday-app/` | the server part of the release that is live. It is a link; see "Putting a new version online" |
| `~/snowday-private/` | `config.php` (passwords), `backups/`, `logs/`, `deletions.log`. Also a link. **Child data, never to be shared:** `backups/`, `exports/` (gone after 30 days), `before-restore/` (gone after 7 days) |
| `~/practice-app/`, `~/practice-private/` | the same two for the practice site (its config says `staging`) |

Uploading, going live and going back are in `docs/RELEASE.md`. This page is everything after that.

## First time setup
In this order. Addresses, names and passwords go into `config.php` on the host and into your password manager, never into the project or a chat: the project is public.
1. **Two databases** (hPanel → Databases): one for the real site, one for the practice site. Each with a user that may only read and write rows, and a second user that may also change tables if the panel allows
   it (otherwise the same one twice). Remote access stays off.
2. **Web folders, `snowday-private` and `config.php`** for both sites: part 1 of `docs/RELEASE.md`. Three random keys for a config:
```
for k in email_pepper ip_pepper csrf_key; do echo "$k  $(openssl rand -hex 32)"; done
```
   Each site gets its own database and its own keys. `env` is `production` on the real site and `staging` on the practice site; `owner_email` is your own address. Keep the keys in your password manager: a new `email_pepper` loses
   the stored fingerprints, a new `csrf_key` makes every picture card useless, and what children earned without a network and could not send yet is thrown away on their computers.
3. **The first release**, on the practice site and then on the real one: parts 2 and 3 of `docs/RELEASE.md`, and then "Putting a new version online" below.
4. **The backup key**, then **the first backup and the first nightly run**, by hand:
```
[ -s ~/snowday-private/backup.key ] || (umask 077; openssl rand -hex 32 > ~/snowday-private/backup.key)
cat ~/snowday-private/backup.key
php ~/snowday-app/bin/backup.php
php ~/snowday-app/bin/nightly.php
```
   Keep the key in your password manager: without it nobody can open a backup.
5. **The two nightly jobs:** "Every night".
6. **Put that backup into the practice site, once, before any child plays.** This lists the real site's backups; its last line is the command. They open with the **real** site's key, so `BACKUP_KEY=` stands in front of both:
```
BACKUP_KEY=~/snowday-private/backup.key bash ~/practice-app/bin/restore.sh ~/snowday-private
```
   See "Putting a backup back" for the rest. The practice site then holds real names: keep its password on.
7. **Switch things on.** Everything is off at first, and the game plays as before. Picture login, who may sign up, and last of all accounts:
```
php ~/snowday-app/bin/flags.php picture_login on
php ~/snowday-app/bin/flags.php student_signup pilot
php ~/snowday-app/bin/flags.php accounts_mode optional
php ~/snowday-app/bin/flags.php
```
   `student_signup pilot` lets in children of schools whose student addresses you entered on the owner page, and nobody else; `open` lets in every student address. The last line shows all switches.
8. Sign in as yourself with Google; the first sign-in with the address in `owner_email` becomes the owner. Enter the school's student addresses, and the staff domain if you want it, on the owner page.

## Putting a new version online
1. A backup first, every time (not the very first time: there is nothing yet):
```
bash ~/snowday-app/bin/backup.sh
```
2. `docs/RELEASE.md`: upload, `migrate`, `live`.
3. **After every "live" and every "back"**: point the two links at the release that is live now, and load its list of skills. Without this the nightly jobs still run the old version, or none.
```
for a in ~/domains/*/snowday-app-*; do [ -f "$a/bin/link_live.sh" ] && bash "$a/bin/link_live.sh"; done
php ~/snowday-app/bin/load_skills.php
```
   For the practice site the last line is `php ~/practice-app/bin/load_skills.php`.
4. Open `/api/v1/health` on the site: `"ok":true`. Sign in once as yourself.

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
| `"stopped"` | the nightly job did not believe the clock, or a restore is not finished. It removed nothing. Run it by hand and read what it says |

```
php ~/snowday-app/bin/nightly.php --dry-run
php ~/snowday-app/bin/nightly.php
php ~/snowday-app/bin/backup.php
```
The first only counts. Twice does no harm. **"STOPPED ... with a wrong clock everything would look old"**: it does that when more than 36 hours have passed since its last good run, when the time went backwards, and when the
computer and its database do not agree. Nothing is lost, however often it happens. Type `date`. Is the date right (the job was off for some days, or a backup was put back)? Then once:
`php ~/snowday-app/bin/nightly.php --accept-clock-jump`. Is it wrong? Tell the host, and do not use that option.

**Once a week download two files** to a private place: the newest one of `~/snowday-private/backups/`, and `~/snowday-private/deletions.log`. The second is the list of whom you deleted, and which parents took their agreement back: without it a backup brings
deleted children back. (The key is in your password manager.)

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
**One child can only be deleted here, with this script.** There is no button for it: not on the owner page and not on the teacher's ("Remove" there takes a child out of a class and keeps the account).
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
Nobody is signed in, everybody plays as before, nothing is deleted.
```
php ~/snowday-app/bin/flags.php accounts_mode off
```
When it is mended, accounts go on again:
```
php ~/snowday-app/bin/flags.php accounts_mode optional
```

## Letting parents in
They can sign up and wait. Approving them stays shut until the parent wording on the privacy pages is checked; then:
```
php ~/snowday-app/bin/flags.php parent_approval on
```

## Putting a backup back
Practise with the practice site first. Everything since that backup is lost. This lists the backups with what each one is; the last line is the command:
```
bash ~/snowday-app/bin/restore.sh
```
**Which file?** The newest "nightly backup" from *before* the trouble began: they stand at the top. A "safety copy" is what was there before an earlier restore: only to undo that restore. "INCOMPLETE" is never the right one, and the script refuses it.
1. Copy the last line, put the file you chose in it, and run it: it says what it would do. Run it again with ` --yes` at the end. For the live database it asks you to type the database's name.
2. By itself it then keeps a copy of what was there (7 days), shuts the site (maintenance), puts the backup in, and **deletes again every child and class deleted since**.
3. Look: it must end with `RESTORED`. Then the last two steps, which nobody does for you:
```
php ~/snowday-app/bin/nightly.php --accept-clock-jump
php ~/snowday-app/bin/flags.php maintenance off
```
**It says NOT FINISHED, or the SSH window closed in the middle?** The site stays shut, and nothing is lost: open a new window and **run the same command again**, with the same file. It starts from the beginning. If you do not remember the file, `restore.sh` without anything
names it in its first line. Until it says `RESTORED` no backup is made, the nightly job stands still, and maintenance must stay on.

**Into the practice site:** use `~/practice-app/bin/restore.sh`, as in step 6 of "First time setup". An encrypted backup needs the key of the site it comes from: `BACKUP_KEY=~/snowday-private/backup.key` in front of the command, with ` --yes` too. It also reads the `deletions.log` that lies one
folder above the backup file, so leave the file where it is. **Whenever you copy backups somewhere else, copy `deletions.log` with them.**

## A class of the wrong kind
A class is a **school class** or a **family class** (a parent's, at home) from the day it is made. If somebody was approved with the wrong role, put the role right **before their first class**: afterwards the role cannot be changed until they have archived and deleted their classes, with
everything those collected. `php ~/snowday-app/bin/class_kinds.php` lists classes worth a look; with `--school=<id> --yes` a class becomes a school class. Never put a parent's address into the config as `owner_email`: the children of their family class would have to wait.

## Go or no-go for January 4
**A "no" on any line marked ● means guest play that day** (`accounts_mode off`). Tested on December 23 on the build computer unless it says otherwise.

| | | Line | Evidence |
|---|---|---|---|
| [x] | ● | Nobody reaches what they should not | `php server/tests/gate/refusal_test.php`: 87 calls, 22 kinds of caller, about 7,800 requests, 0 failures. 25 planted faults in the calls, scripts and jobs, 25 caught (`plant_faults.py`) |
| [ ] | ● | The same, green on the version that goes online | the run of GitHub's "server" check on that commit: ______ |
| [x] | ● | A deleted child is gone | `delete_test.php`: rows in every table that can hold a child; nothing found afterwards in any column or export. Not yet tried on the host |
| [x] | ● | A backup comes back, and deleted children do not | `restore_check.py`: 51 tables, about 31,400 rows equal in a second database; a class deleted on the web page stays deleted after the restore; a restore broken off in the middle never passes for a backup, and goes through when run again |
| [ ] | ● | A backup of the host comes back into the practice site | **owner**: date ______ file ______ |
| [x] | | The nightly job does its work | `nightly_test.php`: every step, twice, with one step broken; ten runs in a row with wrong clocks lost nothing |
| [ ] | ● | Both jobs ran on the host by themselves | **owner**: `/api/v1/health` says `ok` for both on two mornings: ______ |
| [x] | | Every command on this page runs as written | `runbook_check.py`, in a copy of the host's folders, from `/`, with no HOME |
| [x] | | 60 children at once | `load_test.py`, 10 minutes on the build computer: 2,564 calls, 0 errors, p50 7 ms, p95 17 ms, p99 26 ms (budget 60 / 250). No `/sync` in it yet |
| [ ] | | 60 children at once on the practice site, with `/sync` | p95 ______ ms, errors ______, queries for one sync ______ (8 at most) |
| [ ] | ● | Real Google sign-in: one teacher, one student account | **owner**: ______ (or picture cards, if the district blocks Google) |
| [ ] | ● | The school's **student addresses** are entered on the owner page, and the **staff domain** if its teachers should get in without waiting | **owner**: entered on ______. Never write a school's name into the project: it is public |
| [ ] | ● | The first teacher is approved, and a child of the school can join with the class code | **owner**: ______ |
| [ ] | ● | **Parents are in the pilot:** the parent wording on the privacy pages is checked, **before** `parent_approval` is switched on | **owner**: checked by ______ on ______. A "no" here keeps parents waiting; teachers and children can still go |
| [ ] | ● | 3 Chromebooks at home: sign-in, two children one after the other on one device, Wi-Fi off and on, lid closed | **owner**: ______ |
| [ ] | | The school's Wi-Fi opens the site | **owner**: ______ |
| [ ] | ● | Privacy, terms and retention pages are online, with a mailbox somebody reads | **owner**: ______ |

School approval in writing is not on the list: the district does not ask for it (decision D62).

**Not built yet:** the job that folds coin details after 90 days (first needed in early April) and the totals without names. Both are promised in `legal/retention.html`.

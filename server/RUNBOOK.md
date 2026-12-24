# Running Snow Day: what to do, and when

For the owner. Commands are typed in the SSH window (hPanel → Advanced → SSH Access; switch it on, and off again afterwards). They can be copied as
they stand, from any folder: `~` is your home folder there. Names such as `"Pinecone Room"`, `"Acorn A."` and `teacher1@example.test` are examples: put the real ones between the
quotes. Scripts that change something first say what they will do, and act only with `--yes`. The host has PHP 8.3 and MariaDB 12.3.

| On the host | Holds |
|---|---|
| `~/snowday-app/` | the server part of the release that is live. It is a link, which `sh switch.sh live` and `back` set |
| `~/snowday-private/` | `config.php` (passwords), `backups/`, `logs/`, `deletions.log`. Also a link. **Child data, never to be shared:** `backups/`, `exports/` (gone after 30 days), `before-restore/` (gone after 7 days) |
| `~/practice-app/`, `~/practice-private/` | the same two for the practice site (its config says `staging`). Every command below works there too, with these names in place of the first two |

Uploading, going live and going back are in `docs/RELEASE.md`. This page is everything after that.

## First time setup, and new versions
**`docs/RELEASE.md`** has both, step by step: part 1 for the first time (databases, config, Google, the first backup, the switches), part 3 for every version after it. Do it for the practice site first, then for the real one.
Each site has its own folder, its own `config.php`, its own database and its own backup key. Every script looks whether they belong together and stops when they do not: a practice release never works with the real site's config or database, or the other way round.

## Every night: two jobs
hPanel → Advanced → Cron Jobs. Choose the kind **PHP**. The form has `/usr/bin/php /home/<your account>/` in front already; type only the rest, exactly, with nothing after it:

| Type this | Minute | Hour | Day, month, weekday |
|---|---|---|---|
| `snowday-app/bin/nightly.php` | 15 | 7 | every |
| `snowday-app/bin/backup.php` | 45 | 7 | every |
| `practice-app/bin/nightly.php` | 15 | 8 | every |
| `practice-app/bin/backup.php` | 45 | 8 | every |

The first two are the real site, the last two the practice site: without them its health turns red after a day. 7:15 is 2:15 or 3:15 at night in Indiana when the host's clock is UTC; `date` in the SSH window shows its clock. All write what they did to the `logs/` of their site: `~/snowday-private/logs/`, `~/practice-private/logs/`.
If a backup job says that PHP may not start other programs, use the kind **Custom** for it, and let this line print what to type there:
```
echo "/bin/bash $(cd ~/snowday-app/bin && pwd)/backup.sh"
```

**`/api/v1/health` watches both.** Nobody is told when a job fails, so let a machine look: make an account at any free uptime checker, add a check of the kind "HTTP" for `https://GAME-ADDRESS/api/v1/health`, every 30 minutes or so, with an
email to you when the answer is not 200. *It worked:* it shows "up". When it warns: the logs named above, and the cron page of the panel, which shows what each job printed last. **Nothing in the logs, and "Could not open input file" there** means that the link
`~/snowday-app` leads nowhere: `sh switch.sh links` in the folder of any upload mends it.

| It says | Meaning |
|---|---|
| `"jobs":{"nightly":"ok","backup":"ok"}` | the timetable ran both well in the last 26 hours |
| `"by_hand"` | it ran in the last 26 hours, but only because somebody typed it. The timetable has not run it. Fine on the first day; the next morning it must say `ok`, or the cron line is wrong |
| `"new"` | the site was set up less than 26 hours ago and that job has not run yet. Normal; run both by hand (below) and it says `by_hand` |
| `"never"` | the first night is over and that job has never ended well: the cron form is wrong |
| `"late"` | no good run for 26 hours. Read its log in `~/snowday-private/logs/` |
| `"stopped"` | the nightly job did not believe the clock, or a restore is not finished. It removed nothing. Run it by hand and read what it says. For `backup`: a database step failed half way, and no backup is made of that (`docs/RELEASE.md`, part 4) |
| `"sweep_due"` | somebody went back to an older version, and it was not yet looked whether that one leaves behind anything of deleted children. `sh switch.sh links` does it, and so does the next night |

```
php ~/snowday-app/bin/nightly.php --dry-run
php ~/snowday-app/bin/nightly.php
php ~/snowday-app/bin/backup.php
```
The first only counts. Twice does no harm; backups are kept by day (14 days, 8 Sundays), so a second one pushes no older day out. **"STOPPED ... with a wrong clock everything would look old"**: it does that when more than 36 hours have passed since its last good run, when the time went backwards, and when the
computer and its database do not agree. Nothing is lost, however often it happens. Type `date`. Is the date right (the job was off for some days, or a backup was put back)? Then once:
`php ~/snowday-app/bin/nightly.php --accept-clock-jump`. Is it wrong? Tell the host, and do not use that option.

**Once a week download two files** to a private place: the newest one of `~/snowday-private/backups/`, and `~/snowday-private/deletions.log`. The second is the list of whom you deleted, and which parents took their agreement back: without it a backup brings
deleted children back. (The key is in your password manager.)

## Trying whether a backup comes back
**Once on the evening the real site goes online, before the first child is in it:** put its own newest backup back into the real site itself. Only you are in it, so nothing can be lost. "Putting a backup back" below says how. *It worked:* it ends with `RESTORED`, and after the two closing
commands the site opens and you can sign in.
**Later, each school term,** when children are in it: do the same on the **practice site**, with a backup of the practice site. And let the real site's script *read* its newest backup, without ` --yes`: it opens the file with the key, looks whether it is whole, and changes nothing.

**A backup of the real site never goes into the practice site, or onto anybody's computer.** `restore.sh` refuses. Real children's data is in these places and in no other: the real site's database, its `backups/` and `before-restore/`, `exports/`, and what you downloaded yourself. So a
deletion on the real site reaches all of it (the backups by their age). The practice site holds made-up children only.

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
They can sign up and wait. Approving them stays shut until the parent wording on the privacy pages is checked. After this switch **you** can approve a parent; the parent can then look at the teacher page and try the game, and nothing more: a
class at home cannot take children yet, because the step in which a parent agrees for each child stays shut on every real site. Children go on playing in their school class.
```
php ~/snowday-app/bin/flags.php parent_approval on
```

## Putting a backup back
Practise with the practice site first. Everything since that backup is lost. This lists the backups with what each one is; the last line is the command:
```
bash ~/snowday-app/bin/restore.sh
```
**Which file?** The newest "nightly backup" from *before* the trouble began: they stand at the top. A "safety copy" is what was there before an earlier restore: only to undo that restore. Files that are not a whole database are only counted, never listed, and the script refuses them. So it does with a backup of
another site.
1. Copy the last line, put the file you chose in it, and run it: it says what it would do. Run it again with ` --yes` at the end. It says whose backup it is and which site is overwritten, and asks you to type the address of that site.
2. By itself it then keeps a copy of what was there (7 days), shuts the site (maintenance), puts the backup in, and **deletes again every child and class deleted since**.
3. Look: it must end with `RESTORED`. Then the last two steps, which nobody does for you:
```
php ~/snowday-app/bin/nightly.php --accept-clock-jump
php ~/snowday-app/bin/flags.php maintenance off
```
**It says NOT FINISHED, or the SSH window closed in the middle?** The site stays shut, and nothing is lost: open a new window and **run the same command again**, with the same file. It starts from the beginning. If you do not remember the file, `restore.sh` without anything
names it in its first line. Until it says `RESTORED` no backup is made, the nightly job stands still, and maintenance must stay on.

**The key.** An encrypted backup opens with the `backup.key` of its site. If that file is lost, put the copy from your password manager into a file and name it in front of the command, with ` --yes` too: `BACKUP_KEY=~/my.key bash ~/snowday-app/bin/restore.sh ...` The script also reads the
`deletions.log` that lies one folder above the backup file. **Whenever you copy backups somewhere else, copy `deletions.log` with them.**

## A class of the wrong kind
A class is a **school class** or a **family class** (a parent's, at home) from the day it is made. If somebody was approved with the wrong role, put the role right **before their first class**: afterwards the role cannot be changed until they have archived and deleted their classes, with
everything those collected. `php ~/snowday-app/bin/class_kinds.php` lists classes worth a look; with `--school=<id> --yes` a class becomes a school class. Never put a parent's address into the config as `owner_email`: the children of their family class would have to wait.

## Go or no-go for January 4
**A "no" on any line marked ● means guest play that day** (`accounts_mode off`). Tested on December 23 on the build computer unless it says otherwise.

| | | Line | Evidence |
|---|---|---|---|
| [x] | ● | Nobody reaches what they should not | `php server/tests/gate/refusal_test.php`: 101 calls, 22 kinds of caller, about 9,800 requests, 0 failures. 25 planted faults in the calls, scripts and jobs, 25 caught (`plant_faults.py`) |
| [ ] | ● | The same, green on the version that goes online | GitHub → Actions → "checks" → the run of that commit (its first ten signs are in `https://GAME-ADDRESS/release.json`) → all "server on ..." lines are green: ______ |
| [x] | ● | A deleted child is gone | `delete_test.php`: rows in every table that can hold a child; nothing found afterwards in any column or export. Not yet tried on the host |
| [x] | ● | A backup comes back, and deleted children do not | `restore_check.py`: 51 tables, about 31,400 rows equal in a second database; a class deleted on the web page stays deleted after the restore; a restore broken off in the middle never passes for a backup, and goes through when run again |
| [ ] | ● | A backup of the real site comes back into the real site, before the first child is in it | **owner**: date ______ file ______ |
| [x] | | The nightly job does its work | `nightly_test.php`: every step, twice, with one step broken; ten runs in a row with wrong clocks lost nothing |
| [ ] | ● | Both jobs ran on the host by themselves | **owner**: `/api/v1/health` says `ok` for both on two mornings: ______ |
| [x] | | Every command on this page runs as written | `runbook_check.py`, in a copy of the host's folders, from `/`, with no HOME |
| [x] | | A whole school at once | on the build computer, 75 children with picture cards who play and save for 4 minutes: 1,557 calls, 0 errors, half under 34 ms, 95 of 100 under 108 ms, on one processor core. The builders' own `load_test.py` still says "BUDGET BROKEN: 16.6 queries for one sync, budget 8": known, it costs speed and not safety |
| [ ] | | The host is quick enough | **owner**: on the practice site, from "Go" on the card screen to "Hi": ______ seconds (under 5 is fine) |
| [ ] | ● | Real Google sign-in: one teacher, one student account | **owner**: ______ (or picture cards, if the district blocks Google) |
| [ ] | ● | The school's **student addresses** are entered on the owner page, and the **staff domain** if its teachers should get in without waiting | **owner**: entered on ______. Never write a school's name into the project: it is public |
| [ ] | ● | The first teacher is approved, and a child of the school can join with the class code | **owner**: ______ |
| [ ] | ● | **Parents are in the pilot:** the parent wording on the privacy pages is checked, **before** `parent_approval` is switched on | **owner**: checked by ______ on ______. A "no" here keeps parents waiting; teachers and children can still go |
| [ ] | ● | 3 Chromebooks at home: sign-in, two children one after the other on one device, Wi-Fi off and on, lid closed | **owner**: ______ |
| [ ] | | The school's Wi-Fi opens the site | **owner**: ______ |
| [ ] | ● | Privacy, terms and retention pages are online, with a mailbox somebody reads | **owner**: ______ |

School approval in writing is not on the list: the district does not ask for it (decision D62).

**Not built yet:** the job that folds coin details after 90 days (first needed in early April) and the totals without names. Both are promised in `legal/retention.html`.

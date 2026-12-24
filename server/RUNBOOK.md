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

**You see both on the first page of Owner:** the card says "Snow Day is well", or what is wrong and what to do. **`/api/v1/health` watches both.** Nobody is told when a job fails, so let a machine look: make an account at any free uptime checker, add a check of the kind "HTTP" for `https://GAME-ADDRESS/api/v1/health`, every 30 minutes or so, with an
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

## The switches of the site
This shows all of them with what they are now:
```
php ~/snowday-app/bin/flags.php
```
To change one, copy its command from below. (Practice site: `practice-app` in place of `snowday-app`.) It counts at once; a page that is open sees it after a reload. *It worked:* the list that the command prints has the new word behind the name.
Where it says "also on the owner page", Owner > Site does the same with a button. For the others that page shows the value, and under "How to change it" the same command to copy.

### Accounts
`accounts_mode`. Starts as: `off`. In the pilot: optional. Off: nobody can sign in, everybody plays as a guest. `optional`: people sign in or play as a guest. `required`: everybody signs in.
Command: `php ~/snowday-app/bin/flags.php accounts_mode optional`. *You see it:* the game's first page shows "I have a class code".

### The school day (no switch: a line in the config)
`default_tz` in `config.php`: the time zone of the school. Everything that happens once a day goes from midnight to midnight there, for all classes and for play at home in the evening. No teacher, class or computer chooses it, and a computer with a wrong clock changes nothing.
The owner page shows it under the numbers ("School day: ..."). Leave it as it is once children play: moving it moves the days in Reports from then on. A name that is no time zone stops the server, and `sh switch.sh check` says so.

### New students
`student_signup`. Starts as: `pilot`. In the pilot: pilot. `pilot`: only children of the schools whose endings you entered. `open`: every student address. Change it only when Snow Day opens to other schools. Also on the owner page.
Command: `php ~/snowday-app/bin/flags.php student_signup pilot`. *You see it:* Owner > School emails says "only my school".

### Parents can be approved
`parent_approval`. Starts as: `off`. In the pilot: off until the parent wording on the privacy pages is checked, then on (go / no-go, line 13). You can approve parents who wait. More under "Letting parents in". Also on the owner page.
Command: `php ~/snowday-app/bin/flags.php parent_approval on`. *You see it:* "Approve as parent" under Owner can be pressed.

### Guest play
`guest_play`. Starts as: `on`. In the pilot: on. The first page offers playing without signing in. It is the way out when signing in fails, so leave it on.
Command: `php ~/snowday-app/bin/flags.php guest_play on`. *You see it:* the first page offers "Play on this computer".

### Playing without a class
`allow_classless_students`. Starts as: `on`. In the pilot: on. A student who signs in with Google may play before typing a class code. No effect on picture cards.
Command: `php ~/snowday-app/bin/flags.php allow_classless_students on`. *You see it:* a new Google student is not asked for a code at once.

### Picture login
`picture_login`. Starts as: `off`. In the pilot: on. Teachers can add children without a Google account, and print cards.
Command: `php ~/snowday-app/bin/flags.php picture_login on`. *You see it:* "Picture cards" can be picked under "How students sign in".

### Answers go to the server
`answers_upload`. Starts as: `off`. In the pilot: on, if reports are in the pilot (go / no-go, line 11). The server keeps each answer for 90 days, and Reports show them. Off: Reports stay at "No answers yet", whatever the children do. The proof before the first morning: on the practice site a practice child answers a few questions, and the teacher sees them under Reports (practice days, day 2, last step). Answers from before it was on are not in the reports. Also on the owner page.
Command: `php ~/snowday-app/bin/flags.php answers_upload on`. *You see it:* a child answers a few questions, and after some minutes they count under Reports.

### Who counts the coins
`wallet_authority`. Starts as: `device`. In the pilot: device. Nothing uses this yet. Leave it.
Command: `php ~/snowday-app/bin/flags.php wallet_authority device`

### Earning speed
`earn_rate`. Starts as: `100`. In the pilot: 100. Percent of the normal speed; on the owner page 100 is written as 1. Also on the owner page.
Command: `php ~/snowday-app/bin/flags.php earn_rate 100`

### Gifts from teachers
`teacher_gift_week`. Starts as: `200`. In the pilot: 200. The most coins one student can get from teachers in a week. 0 switches it off. Also on the owner page.
Command: `php ~/snowday-app/bin/flags.php teacher_gift_week 200`

### Coins a child can share with each classmate each week
`student_coin_gift`. Starts as: `5`. In the pilot: 5. Gifts between children are not in the game yet. Also on the owner page.
Command: `php ~/snowday-app/bin/flags.php student_coin_gift 5`

### Small items a child can give each week
`student_item_gifts_week`. Starts as: `2`. In the pilot: 2. The same. Also on the owner page.
Command: `php ~/snowday-app/bin/flags.php student_item_gifts_week 2`

### Refuse unlikely coins
`ledger_enforce`. Starts as: `off`. In the pilot: off. Off: a coin report that looks unlikely counts, and you see it on the first page of Owner, under "Unlikely events". On: it is refused. Switch it on only when the builder and you have looked at a few weeks of them and found honest children in none.
Command: `php ~/snowday-app/bin/flags.php ledger_enforce off`

### Neighborhoods
`neighborhoods`. Starts as: `off`. In the pilot: off. Houses of classmates on the same streets. Not built yet: leave it off.
Command: `php ~/snowday-app/bin/flags.php neighborhoods off`

### Snowball fights together
`mp_snowball`. Starts as: `off`. In the pilot: off. Not built yet: leave it off.
Command: `php ~/snowday-app/bin/flags.php mp_snowball off`

### Closed for repairs
`maintenance`. Starts as: `off`. In the pilot: off. On: the site answers "Snow Day is taking a short break", and everybody plays as a guest. A restore switches it on by itself; you switch it off at the end.
Command: `php ~/snowday-app/bin/flags.php maintenance off`. *You see it:* signing in works again.

### A start without wifi (no flag: a command of the release)
Starts as: on. In the pilot: on. A device that has played opens the game also when the site gives no answer. Off for everybody now: `sh switch.sh offline off`, in the folder of the release you uploaded last. *You see it:* `sh switch.sh status` there says "start without wifi: switched off". Children notice nothing while the wifi works; without it, a reload shows the browser's own "no internet" page. More: `docs/RELEASE.md`, part 5.
Such a start asks "Are you (name)?" for the child who was signed in last, as an open page does, for as long as that sign-in is good. On a shared device children sign out at the end; "sign out everywhere" reaches a device when it has a network again.

### The notice that the pilot starts over (no switch)
Each device shows it once. There is no reminder in the last week, because the server is not told the last day: tell the classes yourself.

### Switches that no page shows
| Switch | Starts as | In the pilot | What it does |
|---|---|---|---|
| `maintenance` | `off` | off | On: the site answers "Snow Day is taking a short break", and everybody plays as a guest. A restore switches it on by itself; you switch it off at the end. |
| `ledger_enforce` | `off` | off | Every coin is written down at the server either way. Off: a coin report that looks unlikely counts, and you get a note of it. On: it is refused. This one is your decision, and no release changes it. Switch it on only when the builder and you have looked at a few weeks of notes and found honest children in none of them. |
| `min_build` | `(none)` | (none) | The oldest version of the game that may play. Nothing uses this yet. |
| `default_lots` | `10` | 10 | Houses in a neighborhood. For later. |
| `default_presence_cap` | `10` | 10 | Children seen together in one place. For later. |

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
They can sign up and wait. Approving them stays shut until the parent wording on the privacy pages is checked. After this switch **you** can approve a parent; the parent can then look around and try the game, and nothing more: a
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

## One child was two students
A teacher pressed "This is the same child", and it was wrong? **Within 30 days:** Owner > People > the child > "Take them apart". Both games come back, each with its own way to sign in. Nothing else brings the put-away game back, and after 30 days the night job has removed it.
**Only the Google account is wrong:** the teacher presses "Undo Google" in the child's private panel, at any time, also after the 30 days. The game and the picture card stay. Within the 30 days that Google account then waits with the put-away game and cannot be used for anything else.
Deleting the child deletes the put-away game too. When their class is deleted, the put-away game goes at once, not after 30 days: take the two apart first if it should stay.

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
| [ ] | ● | The school is on the owner page with its **student ending** and its **staff ending** (`docs/RELEASE.md`, step 19), and a teacher of the district has added a child | **owner**: entered on ______. Never write a school's name into the project: it is public |
| [ ] | ● | The first teacher is approved, and a child of the school can join with the class code | **owner**: ______ |
| [ ] | ● | **Parents are in the pilot:** the parent wording on the privacy pages is checked, **before** `parent_approval` is switched on | **owner**: checked by ______ on ______. A "no" here keeps parents waiting; teachers and children can still go |
| [ ] | ● | 3 Chromebooks at home: sign-in, two children one after the other on one device, Wi-Fi off and on, lid closed | **owner**: ______ |
| [ ] | | The school's Wi-Fi opens the site | **owner**: ______ |
| [ ] | ● | Privacy, terms and retention pages are online, with a mailbox somebody reads | **owner**: ______ |

School approval in writing is not on the list: the district does not ask for it (decision D62).

**Not built yet:** the job that folds coin details after 90 days (first needed in early April) and the totals without names. Both are promised in `legal/retention.html`.

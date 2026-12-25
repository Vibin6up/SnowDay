# Putting Snow Day online: what to do, step by step

There are two sites. On the **practice site** you try everything; the **real site** is for children. They never share a
folder, a database or a password. Always do the practice site first, then the same steps again for the real one.

Words in CAPITALS are blanks you fill in. **Never write the real values into this project: it is public.**

| Blank | What it is |
|---|---|
| `PRACTICE-ADDRESS`, `GAME-ADDRESS` | the two web addresses, without `https://`, such as `practice.example` and `game.example` |
| `ACCOUNT` | the name of your account at the host; the panel shows it under SSH Access |
| `NAME` | the name of a release. A practice one is called `p-` and ten signs, a real one is your version, such as `v2027.01.1`. It is also the name of its folder in `dist/release/` |

Grey boxes are commands. "On the PC" means in the project folder on your computer; "on the host" means in the SSH window.
Every step says **how you know it worked**. If you see something else, stop there: nothing later will work better.

| When | Do |
|---|---|
| December 29 | Part 1 for the practice site, all steps |
| December 30 | Part 2A, the privacy pages |
| December 31 | Part 1 for the real site, all steps |
| Later, for every new version | Part 3 |

---

## 1. The first time, for each of the two sites

### In the host's panel

**Step 1. Two websites.** Add each address as **a website of its own** (Websites → Add website). Do **not** make it a
"subdomain" inside a site you have: then both would share one folder, and one database.
*It worked:* the File Manager shows exactly this, two folders beside each other:
```
domains/
  PRACTICE-ADDRESS/public_html/
  GAME-ADDRESS/public_html/
```
If one address lies inside another site's `public_html`, delete it and add it as a website. If the panel does not offer
that, stop and ask the builder. (The tools refuse such folders too.)

**Step 2. The lock in the address bar.** For the site: switch on the free SSL certificate, then "Force HTTPS". Choose PHP **8.3**.
*It worked:* `https://` and the address opens some page of the host, without a warning.

**Step 3. Practice site only: a password.** Panel: "Password protect directories", for its `public_html`. Write the name and
password down; every device asks for them.
*It worked:* the address asks for a password.

**Step 4. A database.** Panel → Databases. Make one for this site, with one user and a long password of letters and digits
only. Leave remote access off. Write down three things: the name of the database, the name of the user, the password.
*It worked:* the panel lists the database. The practice site and the real site each have their own.

**Step 5. SSH.** Panel → SSH Access → on. The page shows the line to type on your PC to get in.
*It worked:* you type it on the PC, and then `pwd` answers `/home/ACCOUNT`.
Then type this once:
```sh host
mkdir -p ~/snowday-uploads
```
(No SSH? See "Without SSH" at the end of this part.)

**Step 6. Google's sign-in.** Part 1B, once for both sites. It may wait, but until then no grown-up can sign in.

### Build and upload

**Step 7. On the PC: make the release.** All checks on GitHub must be green.

For the practice site:
```sh pc-practice
git checkout main
git pull
python3 tools/release/release.py --practice --legal-draft
```
For the real site, first fill in the privacy pages (part 2A), then give the version a name (year, month, number):
```sh pc-real
git checkout main
git pull
git tag v2027.01.1
python3 tools/release/release.py
git push origin v2027.01.1
```
*It worked:* the last lines say "release NAME is ready in dist/release/NAME/". Write the NAME down.

**Step 8. Upload the folder** `dist/release/NAME` into `snowday-uploads` on the host. On the PC, with the host and port that the
panel's SSH page shows:
```
scp -r -P PORT dist/release/NAME ACCOUNT@HOST:snowday-uploads/
```
(Or in the File Manager: make the folder `snowday-uploads/NAME` in your home folder and upload the files into it.)
*It worked:* on the host, `ls ~/snowday-uploads/NAME` lists nine files, `switch.sh` among them.

### On the host

Type this first, in every new SSH window. All `switch.sh` commands are typed in that folder:
```sh host
cd ~/snowday-uploads/NAME
```

**Step 9. The private folder of the site.** For the practice site:
```sh practice
sh switch.sh setup PRACTICE-ADDRESS
```
For the real site:
```sh real
sh switch.sh setup GAME-ADDRESS
```
It makes `domains/ADDRESS/snowday-private/`, which only you can open, with `config.php` and `backup.key` in it.
*It worked:* it says "made: ..." and "This is the practice site" (or "the real site") with the **right address** behind it. Another
address? Part 4, "The wrong address after setup", before you go on.

**Step 10. Fill in `config.php`.** File Manager → `domains/ADDRESS/snowday-private/config.php` → Edit. Only these lines; leave the
quote marks where they are:

| Line | What it is | Where you get it | Example |
|---|---|---|---|
| `dsn` | which database. Change only the word after `dbname=` | step 4, the database's name | `dbname=u000_practice` |
| `user` and `password` | the login that reads and writes | step 4 | `u000_practice` |
| `migrate_user` and `migrate_password` | the login that may change tables. The same one again, unless the panel lets you make a second user with more rights | step 4 | `u000_practice` |
| `owner_email` | the address **you** sign in with at Google: a Gmail or Google Workspace address. It becomes the owner. Never a parent's address | your own account | `owner@owner.example` |
| `google_client_id` | tells Google which site is asking. Not a secret | part 1B | `1234-abc.apps.googleusercontent.com` |
| `default_tz` | the school's time zone. A new school day begins at midnight there, for every class and for play at home: Santa's visits, the finds, daily limits and the days in Reports all go by it | leave it for Indiana; else the name on a list of time zones | `America/Indiana/Indianapolis` |
| `help_contact` | how teachers reach you: a phone number, an email address, or both. The Help page shows it to teachers and parents you have approved, and to nobody else | you choose | `help@owner.example` |

Leave the rest as it is. Choose `default_tz` before the first child plays and do not change it later. `env` says `staging` on the practice site and `production` on the real one, `origins` is the address, and
the three long keys were made for this site. **Copy the whole text of `config.php` and of `backup.key` into your password
manager now:** without that key nobody can open a backup, and with new keys every picture card would be useless. A new `csrf_key` also throws away the coins
and answers that wait on children's computers because there was no network: they are sealed with it.

**Step 11. Unpack the release and check.** Visitors notice nothing yet:
```sh host
sh switch.sh install
sh switch.sh check
```
*It worked:* the last word is **READY**. If a line says that the database is new, look whether it is the one you made for *this* site:
the next step gives it to this site for good. A line that begins with TO DO says what is missing; mend it and type the second line again.

**Step 12. The tables of the database:**
```sh host
sh switch.sh migrate
```
*It worked:* it ends with "The database is ready for NAME", and says "The database ... belongs to ..." with this site's database and address.

**Step 13. Go live:**
```sh host
sh switch.sh live
```
*It worked:* "release NAME is live", and two lines with an arrow, for `practice-app` and `practice-private` (real site: `snowday-app` and
`snowday-private`). Lines with `***` mean that the night jobs are not ready: do what they say.

**Step 14. The first backup and the first nightly run,** by hand:
```sh host
sh switch.sh jobs
```
*It worked:* it says "written: ...", then lines that begin with `ok`, and at the end "Both night jobs ran well, by hand".

**Step 15. The same two jobs, every night:** the table in `server/RUNBOOK.md`, "Every night: two jobs". Two lines for this site.
*It worked:* tomorrow morning `https://ADDRESS/api/v1/health` says `"nightly":"ok","backup":"ok"`. Today it says `by_hand`, because step 14 was no work of
the timetable, however you ran it. If a job still says `by_hand` or `new` tomorrow, its line on the cron page is wrong.

**Step 16. On the PC: check the site from outside.** Practice site (it asks for the password of step 3):
```sh pc-practice
python3 tools/release/check_site.py https://PRACTICE-ADDRESS --release dist/release/NAME --login YOUR-PRACTICE-LOGIN
```
Real site:
```sh pc-real
python3 tools/release/check_site.py https://GAME-ADDRESS --release dist/release/NAME
```
*It worked:* it ends with **ALL GOOD**. A line "note" costs speed, not safety. "FIRST RELEASE" means step 14 is not done yet.

### Switch things on

**Step 17.** Everything is off at first, and the game plays for guests. Picture cards, who may sign up, and last of all accounts. For
the practice site:
```sh practice
php ~/practice-app/bin/flags.php picture_login on
php ~/practice-app/bin/flags.php student_signup pilot
php ~/practice-app/bin/flags.php accounts_mode optional
```
For the real site:
```sh real
php ~/snowday-app/bin/flags.php picture_login on
php ~/snowday-app/bin/flags.php student_signup pilot
php ~/snowday-app/bin/flags.php accounts_mode optional
```
*It worked:* the list it prints says `picture_login on`, `student_signup pilot` and `accounts_mode optional`. (`pilot` lets in only children of
the schools you enter in step 19. Leave it like that on both sites.) 
**And the answers, or every teacher's Reports stay at "No answers yet".** This switch lets the server keep what children answer. On the practice site, now:
```sh practice
php ~/practice-app/bin/flags.php answers_upload on
```
On the real site type it when the practice days have shown that Reports work (go / no-go sheet, line 11):
```sh real
php ~/snowday-app/bin/flags.php answers_upload on
```
*It worked:* the list says `answers_upload on`, and Owner > Site shows On beside "Answers go to the server". (The button there does the same.)
Every other switch, what it starts as and what the pilot needs: `server/RUNBOOK.md`, "The switches of the site".

**Step 18. Sign in as the owner.** Open `https://ADDRESS/teach/` and sign in with the address you typed at `owner_email`.
*It worked:* "Owner" stands in the list on the left. The very first sign-in with that address becomes the owner.
*If not*, and it asks "Are you a teacher or a parent?": press nothing there. `owner_email` is not the address you signed in with, or that address is
no Gmail or Google Workspace one. Correct the line in `config.php` (step 10), press "Not you? Sign out", and sign in again.

**Step 19. Your school, before any teacher adds children.** Ask the district this week: **what comes after the @ for staff, and what for
students?** Then: Owner → School emails. Everything you type there belongs to **one school**, its teachers and its students together, also when the two
endings look nothing alike.
1. At "What is your school or district called?" type the name. Only you see it.
2. Type the students' ending under "After the @ for students", answer "No, only students", and press "Add student addresses".
3. Type the staff ending under "After the @ for teachers" and press "Add teacher addresses". It asks "Everybody who signs in with ... gets in at once": that is
   right for staff, so press "Yes, let them in".

- *They share one ending, and students have only numbers before the @:* in 2 pick "Yes, but students have numbers", and leave the teachers' box
  empty. Approve teachers by hand when they wait.
- *They share one ending and look alike:* first open "Before they sign in" and enter each pilot teacher as a teacher. Then type the
  ending as the students' one, answer "Yes", and press "Save it anyway".
- *A teacher signs in with a private address,* or with one that is not on your list: approve that teacher by hand. Then Owner → People → press the name →
  the line "In the pilot" → pick the school. Until then that teacher cannot add children, and the page tells them the sentence to send you.
- *Two schools:* "Add another school", and give each its own endings. A teacher of one cannot take in children of the other. When an ending fits both, the page
  asks which one it belongs to.

*It worked:* the page shows the school's name with both endings below it, **and a teacher account of the district** (not your owner account: the owner may always) can press "Add students" in
a class, type a name and see it. Try that on the practice site before any real teacher does. If the page says "Ask the owner of Snow Day", do what the sentence behind it says.

Then switch SSH off again if you like.

### Without SSH
Every command "on the host" can also be run by the panel: Cron Jobs → kind **Custom**, let it run **once**, read its output on the same page,
delete the job. Write full folder names in place of `cd` and `~`. (`switch.sh` counts as typed by hand here too, so health says `ok` only after the
timetable of step 15 has run. In front of any other command that is run this way, write `SD_BY_HAND=1` and a space.)
```
/bin/sh /home/ACCOUNT/snowday-uploads/NAME/switch.sh install
```

## 1B. Google's sign-in, step by step

Once, for both sites. It costs nothing, and there is no password or secret in it. Google moves its buttons around; the words may
differ a little.

1. Go to `console.cloud.google.com` and sign in with your own Google account, not a school account: many schools do not allow this.
   The first visit asks you to agree to Google's terms. It may offer a trial with a payment card: you do not need that.
2. At the top: the project list → New project. Name: Snow Day. Create, then choose it at the top.
3. Menu → **Google Auth Platform** (or type that into the search box at the top) → Get started. App name: Snow Day. Support email: your address (people who sign in can see it).
   Audience: **External** ("Internal" is only for people of one company, "Personal" only for you). Contact: your address. Create.
4. **Audience** → **Publish app**, so that it says "In production". Snow Day asks Google only for name and email address; for that
   Google wants no examination.
5. **Data access**: add nothing.
6. **Clients** → Create client → **Web application**. Name: Snow Day. Under "Authorized JavaScript origins" add **both** addresses,
   with `https://` and nothing after the name. The real one may be typed now, also when that site is not there yet:
   ```
   https://PRACTICE-ADDRESS
   https://GAME-ADDRESS
   ```
   Leave "redirect URIs" empty. Create.
7. Copy the **Client ID**; it ends in `.apps.googleusercontent.com`. Put it at `google_client_id` in the `config.php` of the practice site now, and
   of the real one when you come to its step 10. `sh switch.sh check` then says "the Google client ID looks right". Google also shows a "client secret": Snow Day does not use it. Do not copy it anywhere.
8. When the real site is online: **Branding** → home page `https://GAME-ADDRESS`, privacy policy
   `https://GAME-ADDRESS/legal/privacy.html`, terms `https://GAME-ADDRESS/legal/terms.html`. Leave the logo empty: a logo makes Google examine
   the app first.

*It worked:* `https://ADDRESS/teach/` shows Google's button, and signing in leads back to Snow Day.

| You see | It means |
|---|---|
| The button works, and then "Are you a teacher or a parent?" | you are signed in, but not as the owner: part 1, step 18, "If not" |
| No button | `google_client_id` is still blank, or the school's network blocks `accounts.google.com` |
| "origin_mismatch" or "origin is not allowed" | that address is not on the list of step 6, or has a `/` or `http` in it. A change can take some hours |
| "org_internal" | the audience is Internal: choose External |
| "access blocked" for a school account | the district has to allow the app: hand its IT person the IT sheet (part 2A) |
| Google says "verification" or "in review" | it is about showing the name and logo. Signing in works meanwhile |

**Without Google** (not made yet, or it fails on the day): grown-ups sign in only with Google, so no class and no cards can be made, and the
pilot starts with guest play. **Children never need it:** once a class is there they sign in with picture cards. If only
*school* accounts are blocked, sign in with your own owner account, make the classes yourself and print the cards.

## 2A. Fill the blanks in the privacy pages

The yellow blanks (your name, the privacy mailbox, dates) and your approvals go into **one private file on your PC, outside
the project**. The release puts them on the pages it builds. The pages in the project stay yellow: the project is public.

1. Make the file. In the project folder:
   ```
   python3 tools/release/legal_fill.py start ~/snowday-private/legal-values.json
   ```
2. Open that file in a text editor. Type each answer between the empty quote marks `""`. Behind each page and each
   paragraph you approve (sheet 7, same order) type the date, like `"2026-12-30"`. Save.
3. Ask what is still missing, until it says that everything is filled in and approved:
   ```
   python3 tools/release/legal_fill.py check ~/snowday-private/legal-values.json
   ```

Then make the release (part 1, step 7). It finds the file by itself. (Kept somewhere else: add `--legal-values FILE`.) Keep a
copy in your password manager. Never mail it, never put it in the project or a chat.
`legal/values.example.json` shows a filled one with made-up answers.

| Name in the file | What to type |
|---|---|
| `date_on_pages` | The date shown on every page, such as January 2, 2027 |
| `operator_name` | Who runs Snow Day: your name or your company's legal name |
| `operator_address` | Your mailing address, on one line |
| `operator_phone` | A phone number families may call |
| `privacy_email` | The privacy mailbox. Make it first and send it a test email |
| `parents_agree` | Ends the sentence "How parents are told, or asked, for the pilot classes: ..." No full stop at the end |
| `backup_place` | Where the weekly backup copy is kept, or: none yet |
| `state` | The state whose laws count |
| `licence_words` | One more sentence about copying the game, such as: All rights reserved. Or `-` to add nothing |
| `limits_words` | One more sentence about limits of responsibility. Or `-` to leave the paragraph as it is. (To take the paragraph out, ask the builder) |
| `teacher_code_record_kept` | How long the record of a used teacher code is kept (suggested: 2 years) |
| `invitations_kept` | How long invitations to other adults are kept (suggested: Until the class is deleted) |
| `request_notes_kept` | How long notes of copy and deletion requests are kept (suggested: 2 years) |
| `second_contact` | A second person who can act when you are away |
| `host_encrypts_data` | What the hosting company answered: is stored data encrypted? |
| `host_logs` | What the hosting company answered: what do its visitor logs keep, and for how long? |

These are only for the two sheets on paper. Leave them empty if you do not hand those out; that never stops a release.
Finished sheets are put in `dist/paper/NAME/`, ready to print.

| Name in the file | What to type |
|---|---|
| `google_client_id` | IT sheet: the Google client ID |
| `game_address` | IT sheet: the game's web address |
| `letter_principal` | Letter: the principal's name |
| `letter_school` | Letter: the school's name |
| `letter_district_contact` | Letter: the district's technology or privacy person |
| `letter_district` | Letter: the district's name |
| `letter_start` | Letter: the first day |
| `letter_end` | Letter: the last day |
| `letter_classes` | Letter: teachers, classes and grades |
| `letter_your_name` | Letter: your name |
| `letter_your_role` | Letter: your role at the school |
| `letter_your_contact` | Letter: your phone or email |

If a builder changes words you approved, or adds a blank, the release refuses and names them. Run step 1 again (it keeps
what you typed and adds the new lines), then steps 2 and 3. Changed an answer after a release? Make a new version: a
release that is on the host never changes.

## 3. Every new version after the first

On the PC make the release and upload it: part 1, steps 7 and 8. (It refuses, on purpose, when something is not committed, when the real one
has no version tag, or when a privacy page is not finished.) Then on the host:
```sh host
cd ~/snowday-uploads/NAME
sh switch.sh install
sh switch.sh migrate
sh switch.sh live
```
`migrate` makes a backup first, and lists classes that could be a parent's or a teacher's, if there are any to look at. Each step says what
it did, or stops and says "Nothing has changed". Then check from the PC (part 1, step 16), and sign in once as yourself.

To see the new version before anybody else does, stop after `install` and open `https://ADDRESS/releases/NAME/`. (Signing in does not
work there; that is right.) `check_site.py` looks at it there when you add `--preview`.

## 4. When something went wrong

### Go back to the release before
Takes under a minute and loses no one's progress. In the folder of the release you uploaded last:
```
sh switch.sh back
```
It says which release it leaves and which one it returns to. The copies that devices keep for a start without wifi are replaced or deleted by themselves. Typed again it goes back one more; it never returns to the bad one.
The database is *not* turned back: every release is built so that the one before still works with it. **When the version you leave had changed
the database,** the night jobs, the backups and every command of `server/RUNBOOK.md` stay with that newer version, because only it knows all tables: so a child can still
be deleted and a backup put back. `back` says so. Do not delete the newer version's folder (`tidy` keeps it), and put a mended version online soon. While the older one is
live, a class or a player that somebody deletes on the web page is closed at once, and the page says that the rest is deleted tonight: the night job of the newer version does it.
`back` also looks at once for anything that was left of somebody deleted before; until it has, health says `sweep_due`.

To return to a version you left: `sh switch.sh install` and `sh switch.sh live` in its upload. (`tidy` may have removed its folder; the upload is still there.)

Without the SSH window: File Manager → `domains/ADDRESS/public_html/.htaccess` (settings → show hidden files). Under `# LIVE:` change the
version name in that one line, and save. Afterwards the night jobs must be told, on the host, in the folder of any upload:
```
sh switch.sh links
```

If the release you left had a **security** mistake, delete its two folders (`public_html/releases/NAME` and `snowday-app-NAME`): its pages can
still be opened by someone who knows the name. Never change or delete single files inside a release: make a new version.

### The database step failed
`migrate` said "failed part way", "STOP HERE" and "THE DATABASE STEP FAILED". The site still runs the old version and is fine. **Do not type `live`**, and
do not type `migrate` again: both refuse now, and say the same. No night backup is made either, until this is done, because half a change is no whole database.
1. *It was the very first release of this site:* nothing is lost. Delete the database in the panel, make it again with the same name, user
   and password, and type `sh switch.sh migrate` once more. If it fails again, send the output to the builder.
2. *The site had a release before:* put back the backup that `migrate` made just before. It printed the whole line for that, "To put back the backup
   from just before it"; `sh switch.sh migrate` prints it again. Type that line, then the address of the site when it asks. It takes a
   minute, ends with `RESTORED`, and names two commands: type them too. What was played since that backup is lost, so do it soon.
3. Send the whole output to the builder. The next try needs a new version.

### The wrong address after setup
You typed the practice address with the real release, or the other way round, or made a typing mistake that is a website of yours. As long as that
site was **never live**, take away what `setup` made and begin again. In these lines, ADDRESS is the wrong one you typed. If `ls` shows a folder `backups`, stop
and ask the builder: then the folder is in use.
```
ls ~/domains/ADDRESS/snowday-private
rm -r ~/domains/ADDRESS/snowday-private
```
Then the note of which site is where. After a wrong `setup` with the **practice** release the first line, with the **real** release the second:
```
rm ~/snowday-practice.conf
rm ~/snowday-real.conf
```
*It worked:* `sh switch.sh setup` with the right address says "made: ...". (When `setup` itself said "Nothing has changed", there is nothing to take away.)

### Other things

| You see | Do this |
|---|---|
| "500 Internal Server Error" on every page | The host does not accept a line in an `.htaccess` file. Go back. First release ever: take our block out of `.htaccess`. Send the host's error log line to the builder |
| "403 Forbidden" or an empty folder list | Nothing is live yet (step 13), or the host lacks **mod_rewrite** (ask its support) |
| The game opens but sign-in says "short break" | On the host: `sh switch.sh check`. The game itself keeps working |
| "belongs to the practice site", "belongs to ..." | A tool found that a release, a folder or a database is the other site's, and did nothing. Look at `dbname=` in the config of this site. **If the name there is right,** the other site took this database while it was empty: correct `dbname=` in the *other* site's config first, then delete this database in the panel, make it again with the same name, user and password, and type `sh switch.sh migrate` |
| "No site is written in this database", or `check` says "It HAS DATA, but no site is written in it" | A database that did not come from these steps. Is it surely the one of this site? Then `sh switch.sh migrate` writes the address in it. If not, correct `dbname=` |
| "This site is not set up rightly" on the teacher page, `wrong_site` in health | One of the two rows above, found by the website: it answers no call, and the game plays for guests. The log `snowday-private/logs/php-error.log` says which |
| `sh switch.sh status` says "night jobs: NONE" | A `live` was cut off in the middle. Type `sh switch.sh links` |
| The old version still shows | Reload once. Then clear the host's cache in the panel (and its CDN, if on) |
| The site got a new address | Change `origins` in `config.php`, then on the host `php ~/domains/ADDRESS/snowday-run.php NAME migrate --site-moved-from=OLD-ADDRESS` |

### Nothing works and class starts in five minutes
For the **real** address: a copy of the game for guests, which needs neither the server nor the rewriting. Nobody can sign in there.
1. File Manager → `domains/GAME-ADDRESS/public_html`. Rename `.htaccess` to `old-htaccess.txt`.
2. Upload `4-emergency-guests.zip` from `dist/release/NAME/` and extract it here. The game opens at the usual address.
3. *The way back, later:* delete the folder `guests` and the file `index.html`, and rename `old-htaccess.txt` to `.htaccess`.

(If only signing in is broken, do not do this: `server/RUNBOOK.md`, "Something is wrong during a lesson".)

## 5. Now and then

- **Old releases.** Keep the live one and the one before. This says which others can go; with `--yes` behind it, it deletes them:
  ```
  sh switch.sh tidy
  ```
- **Old uploads.** `~/snowday-uploads` keeps every upload, about 18 MB each. Delete the folders of versions you will not return to.
- **"3D models are sent uncompressed"** in the check: the game works, but each first visit costs 1.7 MB more. Make the
  release again with `--packed-models` added, first for the practice site.
- **A start without wifi.** A device that has played keeps a copy of the game's own files (no name, no coins, no reply of the server), and opens it
  when the site gives **no answer at all**. The copy follows the site by itself: at each start with a network the device asks which release is live, and
  a copy of any other release is deleted, also after `back`. When the site answers with an error page (closed, not found), that is shown, and the
  copy is deleted. A device that was without the site for 14 days no longer uses its copy. To switch it off for everybody now, on the host, in the folder of the release you uploaded last:
  ```
  sh switch.sh offline off
  ```
  Each device deletes its copy the next time it opens the site. A device that has no network cannot hear of it: its copy ends after the 14 days. What
  children see: nothing changes while the wifi works; without wifi, opening or reloading the game shows the browser's own "no internet" page.
  It stays off for every later release until you type:
  ```
  sh switch.sh offline on
  ```
  `sh switch.sh status` says when it is off. A release can also be made without it (`--no-offline`). Never use one version name for two different releases: devices would keep the first.
- **The content policy** blocks: a page can load scripts, pictures and data only from the site itself, and Google's sign-in.
  Nothing collects reports; what is blocked shows as a "Content Security Policy" line in the browser's console. Look there
  after a release: title, sign-in with Google and with pictures, a game, the shop, the teacher page. If something is blocked
  that should not be, make the release again with `--report-only-csp`, but **only with accounts switched off**.

## 6. Later: let GitHub do it

`tools/release/deploy.yml.txt` is a ready workflow: every change on `main` goes to the practice site, and a version tag
goes to the real one after you press Approve. It needs SSH to stay on, and part 1 done by hand for both. In GitHub → Settings → Environments make
`practice` and `production`; in `production` switch on "Required reviewers" with yourself. Type the secrets listed at the
top of that file into both (for `production` also the text of your private file from part 2A). Then save the file as `.github/workflows/deploy.yml`.

## 7. What the host needs

| Apache module | If it is missing |
|---|---|
| mod_rewrite | **The site does not open** (403), and neither does the server part. The way out is "class starts in five minutes" above |
| mod_headers | The site works, without the long caching and without the safety headers on the game and `/teach/`. Do not use it with children like that |
| mod_deflate, mod_filter | The site works; first visits are about 5 MB bigger |
| mod_mime | The site works; models are not compressed |

The host must also allow `Options`, `DirectoryIndex` and these rules in `.htaccess` (usual on shared hosting).

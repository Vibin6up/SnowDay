# Releasing Snow Day: what to do, step by step

Everything in CAPITALS is a blank you fill in (`ACCOUNT`, `GAME-ADDRESS`). **Never write the real values in this project:
it is public.**

How it works: every release is unpacked into its own folder on the host, beside the one that is live. Going live, and
going back, changes **one line in one small file**. Until you change it, visitors notice nothing.

Always do the whole thing on the **practice address** first, then on the real one.

---

## 1. Once only: get the host ready

In the host's panel:

1. Create the web address for the game (a subdomain). Write down which **folder** the panel gives it. This guide calls
   it the **web folder**. It usually looks like `domains/YOUR-SITE/public_html/NAME`.
2. Switch on the free SSL certificate for that address, then **Force HTTPS**.
3. Choose PHP **8.3** for it.
4. Do 1 to 3 again for the practice address, and put a password on that one (panel: "Password protect directories").

Next, the private settings of the server. The folder that contains `public_html` is called the **app folder** here.

5. In the app folder make a folder `snowday-private`. (Not inside `public_html`!)
6. Copy `server/config.example.php` into it, rename it to `config.php`, open it and replace every `CHANGE_ME`. For the
   three long random values use a password maker, 40 characters each, and keep a copy in your password manager.
   At `origins` type the address exactly: `https://GAME-ADDRESS`, nothing after it.
7. Set that file's permissions to `600`.
8. Upload `tools/release/snowday-run.php` to the app folder, beside `snowday-private`. It starts the server's jobs.

If the practice address has the **same** app folder as the real one, stop and ask: they would share one database.

## 2. Make the release (on your PC)

1. Make sure all checks are green on GitHub. For the real address, the privacy pages must be filled in: part 2A.
2. In the project folder:
   ```
   git checkout main
   git pull
   python3 tools/release/release.py --practice --legal-draft       # for the practice address
   ```
   For the real address, give the version a name first (year, month, number):
   ```
   git tag v2027.01.1
   python3 tools/release/release.py
   git push origin v2027.01.1
   ```
   (`--legal-draft` lets the practice site show unfinished privacy pages, under a banner "DRAFT: not yet approved".
   Without it, practice needs finished pages too. The real site always does.)
3. It refuses when something is not committed, has no tag, or when a privacy page is not finished. That is on purpose.
4. The result is in `dist/release/NAME/`, where NAME is the version. You need three things from it:

| File | What it is |
|---|---|
| `1-site.zip` | the game, `/teach/`, the policy pages |
| `2-server.zip` | the server code |
| `3-htaccess.txt` | the small file that says which release is live |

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

Then make the release as in part 2. It finds the file by itself. (Kept somewhere else: add `--legal-values FILE`.) Keep a
copy beside `config.php` in `snowday-private` on the host. Never mail it, never put it in the project or a chat.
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

## 3A. Put it on the host with the panel only (no SSH)

1. **File Manager → web folder.** Upload `1-site.zip`, then Extract **here**. You now have `releases/NAME`.
   Delete the zip.
2. **File Manager → app folder** (the one *containing* `public_html`). Upload `2-server.zip`, Extract here. You now have
   `snowday-app-NAME`. Delete the zip.
3. **Check it before anyone sees it.** On your PC:
   ```
   python3 tools/release/check_site.py https://GAME-ADDRESS --release dist/release/NAME --preview
   ```
   (Practice address: add `--login YOUR-PRACTICE-LOGIN`; it asks for the password.)
   It must end with **ALL GOOD**. If it does not, delete `releases/NAME`, upload again. Nothing has changed for visitors.
   Also look yourself: `https://GAME-ADDRESS/releases/NAME/` opens the new game. (Signing in does not work there; that is
   right.)
4. **Bring the database up to date.** First run the word `class_kinds` in place of `migrate` in the command below: it lists the classes that
   could be a parent's or a teacher's, and says what to do. (On the first release there are none: "No class to decide about".) Then: Panel → Cron Jobs → add a job with this command, let it run **once**, read its
   output, then delete the job. Do the same again with the word `guards` in place of `migrate`.
   ```
   php /home/ACCOUNT/domains/YOUR-SITE/snowday-run.php NAME migrate
   ```
5. **Go live.** In the web folder open the file `.htaccess` (File Manager → settings → show hidden files).
   - *First time ever:* paste everything from `3-htaccess.txt` **below** whatever is there. Save.
   - *Every later time:* find the line under `# LIVE:` and change only the version name in it. Change the
     `# previous:` line to the version that was live. Save.
     ```
     # LIVE:
     RewriteRule ^(.*)$ releases/NAME/$1 [L]
     ```
6. **Check again**, now the real thing (without `--preview`):
   ```
   python3 tools/release/check_site.py https://GAME-ADDRESS --release dist/release/NAME
   ```
   **ALL GOOD**: done. Anything else: go to part 4 first, then read the FAIL lines.

## 3B. The same with SSH (quicker, and it checks more)

1. Once only: make the file `snowday-private/release.conf` in your home folder on the host, with two lines:
   ```
   WEB=/home/ACCOUNT/domains/YOUR-SITE/public_html/NAME-OF-WEB-FOLDER
   APP=/home/ACCOUNT/domains/YOUR-SITE
   ```
2. Switch SSH on in the panel. Upload the whole folder `dist/release/NAME` to `snowday-uploads/` in your home folder.
3. On the host:
   ```
   cd ~/snowday-uploads/NAME
   sh switch.sh install       # checks every file; visitors notice nothing
   php /home/ACCOUNT/domains/YOUR-SITE/snowday-run.php NAME class_kinds   # lists classes to look at first; none on the first release
   sh switch.sh migrate       # the database
   sh switch.sh live          # the switch
   ```
   Each step says what it did, or stops and says "Nothing has changed".
4. On your PC: `check_site.py` as in 3A step 6. Then switch SSH off again if you like.

For the practice address use a second file, and put its name in front of each command:
`SNOWDAY_RELEASE_CONF=~/snowday-private/practice.conf sh switch.sh install`

## 4. Go back to the release before

Takes under a minute, and loses no one's progress.

- **Panel:** open `.htaccess` in the web folder, put the old version name back in the line under `# LIVE:`, save.
- **SSH:** `sh switch.sh back` in the folder of any uploaded release.

Then reload the game. The database is *not* turned back: every release is built so that the one before still works with it.

Never change or delete single files inside a release folder. To repair something, make a new version.

If the release you left had a **security** mistake, delete its two folders (`releases/NAME`, `snowday-app-NAME`) after
going back or after the repair is live: its pages can still be opened by someone who knows the folder name.

## 5. Now and then

- Keep the live release and the one before. Delete older ones: both folders, or `sh switch.sh tidy`.
- **Scheduled jobs:** two, once a night: `nightly.php` (removes what may not be kept) and `backup.php`. Exactly what to type, and what the site's
  `/api/v1/health` says about them, is in `server/RUNBOOK.md`, "Every night: two jobs". They run the release that a link in your home folder points at:
  after **every** "live" and "back" do step 3 of "Putting a new version online" there.
- **"3D models are sent uncompressed"** in the check: the game works, but each first visit costs 1.7 MB more. Make the
  release again with `--packed-models` added, first for the practice address.
- **A start without wifi:** each device keeps a copy of the game's own files (`sw.js` at the top of the site, from
  `tools/release/sw.js`) and uses it only when the network or the site's files do not answer. It holds no name, no coins and no
  reply of the server, and changes by itself with each release. If it is ever suspected of a fault, make the release again with
  `--no-offline`: every device then deletes its copy at its next visit. Never just delete `sw.js` from the site.
- **The content policy** blocks: a page can load scripts, pictures and data only from the site itself, and Google's sign-in.
  Nothing collects reports; what is blocked shows as a "Content Security Policy" line in the browser's console. Look there
  after a release: title, sign-in with Google and with pictures, a game, the shop, the teacher page. If something is blocked
  that should not be, make the release again with `--report-only-csp`, but **only with accounts switched off**.

## 6. Later: let GitHub do it

`tools/release/deploy.yml.txt` is a ready workflow: every change on `main` goes to the practice address, and a version tag
goes to the real one after you press Approve. It needs SSH to stay on. In GitHub → Settings → Environments make
`practice` and `production`; in `production` switch on "Required reviewers" with yourself. Type the secrets listed at the
top of that file into both (for `production` also the text of your private file from part 2A). Then save the file as `.github/workflows/deploy.yml`.

## 7. If something is wrong

| You see | Do this |
|---|---|
| "500 Internal Server Error" on every page | The host does not accept a line in an `.htaccess` file. Go back (part 4). First release ever: take our block out of `.htaccess`. Then send the host's error log line to the builder |
| "403 Forbidden" or an empty folder list | The LIVE line is missing or names a version that is not in `releases/`, or the host lacks **mod_rewrite** (ask its support) |
| The game opens but sign-in says "short break" | `snowday-app-NAME` is not in the app folder, or `config.php` has a blank or a typing mistake. The game itself keeps working |
| The old version still shows | Reload once. Then clear the host's cache in the panel (and its CDN, if on) |
| Nothing works and class starts in five minutes | On the PC run `git checkout VERSION` and `python3 tools/make_web.py --legal-values ~/snowday-private/legal-values.json`. Rename the web folder's `.htaccess` to `old-htaccess.txt`, unpack `dist/snowday-web.zip` straight into the web folder. The game then plays without sign-in |

### What the host needs

| Apache module | If it is missing |
|---|---|
| mod_rewrite | **The site does not open** (403), and neither does the server part. The last row of the table above is the way out: the game alone does not need it |
| mod_headers | The site works, without the long caching and without the safety headers on the game and `/teach/`. Do not use it with children like that |
| mod_deflate, mod_filter | The site works; first visits are about 5 MB bigger |
| mod_mime | The site works; models are not compressed |

The host must also allow `Options`, `DirectoryIndex` and these rules in `.htaccess` (usual on shared hosting).

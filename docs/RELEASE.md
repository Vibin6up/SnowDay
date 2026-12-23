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

1. Make sure all checks are green on GitHub and the pages in `legal/` have no yellow blanks left.
2. In the project folder:
   ```
   git checkout main
   git pull
   python3 tools/release/release.py --practice       # for the practice address
   ```
   For the real address, give the version a name first (year, month, number):
   ```
   git tag v2027.01.1
   python3 tools/release/release.py
   git push origin v2027.01.1
   ```
3. It refuses when something is not committed or has no tag. That is on purpose.
4. The result is in `dist/release/NAME/`, where NAME is the version. You need three things from it:

| File | What it is |
|---|---|
| `1-site.zip` | the game, `/teach/`, the policy pages |
| `2-server.zip` | the server code |
| `3-htaccess.txt` | the small file that says which release is live |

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
4. **Bring the database up to date.** Panel → Cron Jobs → add a job with this command, let it run **once**, read its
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
- **The content policy** blocks: a page can load scripts, pictures and data only from the site itself, and Google's sign-in.
  Nothing collects reports; what is blocked shows as a "Content Security Policy" line in the browser's console. Look there
  after a release: title, sign-in with Google and with pictures, a game, the shop, the teacher page. If something is blocked
  that should not be, make the release again with `--report-only-csp`, but **only with accounts switched off**.

## 6. Later: let GitHub do it

`tools/release/deploy.yml.txt` is a ready workflow: every change on `main` goes to the practice address, and a version tag
goes to the real one after you press Approve. It needs SSH to stay on. In GitHub → Settings → Environments make
`practice` and `production`; in `production` switch on "Required reviewers" with yourself. Type the secrets listed at the
top of that file into both. Then save the file as `.github/workflows/deploy.yml`.

## 7. If something is wrong

| You see | Do this |
|---|---|
| "500 Internal Server Error" on every page | The host does not accept a line in an `.htaccess` file. Go back (part 4). First release ever: take our block out of `.htaccess`. Then send the host's error log line to the builder |
| "403 Forbidden" or an empty folder list | The LIVE line is missing or names a version that is not in `releases/`, or the host lacks **mod_rewrite** (ask its support) |
| The game opens but sign-in says "short break" | `snowday-app-NAME` is not in the app folder, or `config.php` has a blank or a typing mistake. The game itself keeps working |
| The old version still shows | Reload once. Then clear the host's cache in the panel (and its CDN, if on) |
| Nothing works and class starts in five minutes | On the PC run `git checkout VERSION` and `python3 tools/make_web.py`. Rename the web folder's `.htaccess` to `old-htaccess.txt`, unpack `dist/snowday-web.zip` straight into the web folder. The game then plays without sign-in |

### What the host needs

| Apache module | If it is missing |
|---|---|
| mod_rewrite | **The site does not open** (403), and neither does the server part. The last row of the table above is the way out: the game alone does not need it |
| mod_headers | The site works, without the long caching and without the safety headers on the game and `/teach/`. Do not use it with children like that |
| mod_deflate, mod_filter | The site works; first visits are about 5 MB bigger |
| mod_mime | The site works; models are not compressed |

The host must also allow `Options`, `DirectoryIndex` and these rules in `.htaccess` (usual on shared hosting).

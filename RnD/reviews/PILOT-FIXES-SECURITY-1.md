# Pilot fixes: security and privacy review 1

**Branch 1, grown-ups' side (`worktree-agent-a52793b1410726574`, `c5b5bd7`): MERGE AFTER FIXES.** No blocker. Two things to fix before real children (B1-1, B1-2), five small (B1-3 to B1-7).
**Branch 2, game side (`worktree-agent-a02c8794102d0ddd2`, `17b54b4`): MERGE AFTER FIXES.** No blocker. Two things to fix before real children (B2-1, B2-2: both in the release tools and the runbook, not in the game), three small (B2-3 to B2-5).

Reviewed 2026-12-24. Nothing in the product was changed. Each branch was read as its builder's own commits (`a0af663..c5b5bd7`, 108 files; `6f5fba1..17b54b4`, 17 files): the diff against `f93efa2` that the task names also holds merges from main, which are not these builders' work. Account saves were not reviewed again.

"Measured" = a script of this review did it against a private local server or a real browser. "Read" = seen in the code only.

Scripts: `RnD/harness/phase2/pilot-fixes-security/run1/` (`fence.php`, `merge.php`, `doors.php`, `premigrate.php` + `migrated.php`, `sw_attack.py`, `guest_mix.py`). How to run each is in its first lines. `merge.php` and `doors.php` end with exit 1 on purpose: each has exactly one FAIL line, and it is a finding below (B1-1, B1-2). `sw_attack.py releases` prints one FAIL line for B2-1 and still ends with 0. Last runs, in lines marked "ok": `fence.php` 62, `merge.php` 46 + the finding, `doors.php` 33 + the finding, `migrated.php` 24, `sw_attack.py` 18 (kept), 13 (releases) + the finding, 9 (switch), 6 (server), `guest_mix.py` 21.

---

## Branch 1: findings

### B1-1. SHOULD FIX. A merge can only be undone by the owner's "take apart", and after 30 days by nobody

- **Steps (measured, `merge.php` part 3):** a teacher merges a card child and a Google child ("same child"), the card child is kept, the Google sign-in moves onto it. Then the teacher's "Undo Google" (`DELETE /teacher/classes/{cid}/students/{sid}/google-link`) and the owner's (`DELETE /owner/google-links/{uid}`) are called.
- **What happened:** both answer `409 not_linked`. The only way back is the owner's `POST /owner/users/{uid}/take-apart`. That works for 30 days (measured: at 29 days yes; at 31 days the night job has removed the put-away account and take-apart answers `409 not_merged`). It also stops working at once when the put-away account alone is deleted on request (measured).
- **Why it matters:** the teacher picks the two children by name. If the wrong pair is merged and nobody tells the owner within 30 days, one child's Google sign-in opens another child's game for good, and no page can take it off again: only a change by hand in the database. Nothing can be taken over by a stranger through this (see "held"); it needs a teacher's mistake.
- **Where:** `server/src/Auth/SameChild.php:88` (`moveGoogle` writes no `google_links` row), `server/src/Auth/GoogleLinkTeacher.php:195` (`cut` wants such a row). The comment at `SameChild.php:162` ("A teacher's Undo Google may have taken it off since") describes something that cannot happen.
- **Fix:** let `cut` also take a Google sign-in off a card child that got it by a merge (or write the `linked` row at the merge), so that teacher and owner can always get back to "card only". Then the 30 days limit only what it should: the return of the put-away game.

### B1-2. SHOULD FIX. Anybody with any Google account can read the owner's contact

- **Steps (measured, `doors.php` part 3):** a private config with `help_contact` set to a made-up phone number and address. `GET /teacher/help-contact` as six people.
- **What happened:** an approved teacher, an approved parent, **a teacher who only waits, a parent who only waits, and a teacher who was denied** all get the contact. A child gets 403, nobody 401, a paused account 401. It is not in `/bootstrap`.
- **Why it matters:** "waits" means: signed in once with any Google account and tapped "teacher" or "parent". So the owner's phone number or address is one sign-in away for the whole internet, and stays readable for somebody the owner turned away. `config.example.php:16` suggests "a phone number, an email address, or both".
- **Where:** `server/src/System/routes.php:11` (access `staff`), `server/src/System/HelpContact.php:16`.
- **Fix:** access `staff+` (approved only). A person who waits already has a page that says "the owner has been told". If the owner wants waiting people to reach them, that is a decision to write down, with the advice to put a contact there that is not private (an address made for the pilot).

### B1-3. Small. A teacher without a staff ending can be of two schools at once

- **Measured (`fence.php` parts 2 and 3):** a teacher whose Google domain is `rev.example`, with no staff ending of their own, is of school A (students at `a.rev.example`) and of school B (`b.rev.example`); a child of B joined their class (200). The same with a school whose only ending is a student ending, when another school's student ending lies below it.
- **Where:** `server/src/Classes/Schools.php:66` ("the old habit": every student ending equal to or below the teacher's domain).
- **For the pilot** this is the district office case: one domain above several schools. Such a person must still be approved by the owner. **Fix:** when the old habit finds more than one school, take none and ask for the owner's mark; or say so on the owner's school card.

### B1-4. Small. An ending added without naming a school goes into the first school that fits, without a word

- **Measured (`fence.php` part 2):** with schools "Rev A" (`a.rev.example`) and "Rev B" (`b.rev.example`), the owner adds the ending `rev.example` and names no school: it is put into "Rev A". The answer does not say that a choice was made.
- **Where:** `server/src/Owner/DomainRules.php:47` (`school()`).
- **Fix:** when more than one school fits, answer 422 "which school?".

### B1-5. Small. The Health card puts children's names, and text from anybody, on the owner's first screen

- **Measured (`doors.php` part 5) and read:** `GET /owner/health` is for the owner only (teacher, parent, child: 403). Its "unlikely events" hold the child's name as shown in class and the class name (`server/src/Owner/HealthCard.php:28,41`). The owner page is the one most likely to be open on a phone or shown to somebody who helps.
- A crash report can be sent by anybody without signing in. Its text (300 signs, addresses, home folders and names of known children taken out: measured) stands on the card next to "Send this line to the builder". It is shown as text, not as markup (read: `teach/js/owner-health.js` draws it as text). So a stranger can put a sentence in front of the owner ("call this number"), not more.
- Server faults show the call, the kind of fault and `folder/file:line` only: no message, no SQL, no path of the computer, no address (measured with a planted log line).
- **Fix:** show the unlikely events as "a child in (class)" until tapped; put "sent by a browser, not checked" beside crash lines.

### B1-6. Small. Who gets "Approve as teacher" first

- **Read (`teach/js/owner-home.js:37,44`):** the order of the two buttons depends only on whether the account is a Google Workspace account. A private address gets "Approve as parent" first, and "teacher" asks again (good, finding B6 of the readiness review). A stranger with a Workspace domain of their own still gets "Approve as teacher" first, in one tap, with no second question. A waiting person cannot change the order or the question's words otherwise: the shown name is drawn as text (read).
- **Measured (`fence.php` part 1):** a staff ending written with `xn--` is refused for "teachers at once" (422) but taken as a plain staff ending (201).
- **What limits it (measured):** an approved teacher of no school can add nobody, and no child of a school can join them. **Fix:** ask again for every ending that is not a staff ending of a school.

### B1-7. Small, three notes

- **A class deleted after a merge (read):** the kept card child goes with the class, the merge row goes with it (`0013_pilot_schools.sql:93`), and the put-away Google account stays closed for up to 30 days with no way to open it. Nothing wrong is shown to anybody; say it in the runbook.
- **A Google child of no school joins a class of a teacher of no school** when that class is set to "any address" (measured, 200). As before this branch; the fence does not cover two people who both have no school.
- **The builder's tests name a real mail provider's domain** (`server/tests/roster/schools_test.php:29`, `server/tests/owner/schools_test.php:42,44`: the domain only, no address). The house rule says `.example` only.

---

## Branch 1: attacked, and it held

**The fence and schools (`fence.php`, measured).**
- `sa.rev.example` is not `a.rev.example`: teacher and children of one are refused by the other (`403 wrong_school`).
- Upper case, a trailing dot, a leading `@`, spaces: the same ending (`409 rule_exists`). Cyrillic look-alike letters, hidden signs, two dots, no dot: 422.
- A public mail provider's ending (the first four of the list, and a name below each): refused as staff, as "teachers at once" and as student. The owner is stopped, not only warned.
- A teacher of school A against school B's class: list, cards, one child, admit, move, badge, same-child: 404 or refused. A helper planted by hand in B's class cannot move B's children out (`403 owner_must_move`). A planted waiting request and a re-admit across schools: `403 other_school`. B's card child typing A's code: `403 wrong_school`.
- A parent: no class (`403 home_not_open`). A waiting teacher: `403`. A teacher of no school: adds nobody (`403 school_not_open`).
- The per-teacher mark: set → children can be added; taken away → no more adds, the children already there stay visible to that teacher and still sign in, nobody else gains them.
- A school with endings or children cannot be deleted (`409 school_in_use`), also not after its endings are removed while card children carry its mark. School ids that are not ids (0, -1, text with SQL in it, lists): 422, never 500. A school name with markup is stored as typed and shown as text.

**The migration (`premigrate.php`, then `dev.py migrate`, then `migrated.php`, measured).** A database at migration 12 with eight endings, four teachers, five classes, six card children, two Google children and two parents. After 0013: every teacher who could add children still can; every card signs in, has a badge, and both badges in a class differ; a child may move within its teacher's classes and is refused by another school's; the parent who had a class may still make one, the parent without one looks and tries. One meaning changed, on purpose: a teacher at a staff ending that had no student ending below it could add nobody before and can now (their ending became a school of its own). Two endings of one district that do not look alike (`north-staff.example`, `students-north.example`) become two schools until the owner puts them together: that is finding A3, and the owner's school card is where it is mended.

**Backup and deletion (measured).** `server/tests/gate/restore_check.py` with rows planted in all six new tables: 59 tables equal after restore, also from the encrypted file; all its 60 checks pass. `server/tests/gate/delete_test.php`: all good. `legal/check_legal.py`: OK. All 22 new columns are in `legal/data-columns.csv` (lines 509-530). The delete map has each new table (`server/bin/data/map.php:29-34,89-91`).

**Merging two students (`merge.php`, measured).**
- Who: only the class's own teacher; another teacher 404, a viewer 403, a child 403. Two Google children, two card children, a child of another class, a removed or paused child, an adult's id: refused.
- Taking over: coins are not added together (40 stays 40; the put-away 9 stay put away). A card child that got a Google sign-in by a merge cannot be given another one (`409 has_google`), so a second merge cannot hand a put-away game to somebody else. One Google child merged with two card children at the same moment: one 200, one 409, one row.
- D32: no email in either row after the merge. The record of changes says `student.same_child {"kept":"pictures"}`: no name, no Google id.
- The undo: owner only, and only with a sign-in from the last ten minutes (`403 sign_in_again` otherwise). It gives back both accounts as they were. Twice at once: one 200, one 409.
- The 30-day copy: the put-away account itself (closed), and one row with ids, which part moved, the old shown name and when. Removed by the night job after 30 days (measured at 29 and 31). A deletion request for the kept child removes both at once, both are written to the deletions list (so a restored backup deletes them again), and take-apart then answers 404: a deleted child does not come back.
- Races: a merge against three sign-ins of the same child, six rounds: the account was closed every time. Once a session row of the closed account was left; it is refused at its next call, because the account's state is read on every request.

**Parents and waiting people (`doors.php` part 1 and 2, measured).** Every call of the interface was made as an approved look-and-try parent, a waiting parent and a waiting teacher, with the real ids of a school class and its child. Only these answered with anything but 403/404: `/me`, `/me/save`, `/me/tour`, `/sync`, `/me/class/join` and `look`, `/teacher/approval`, `/teacher/redeem-code`, `/teacher/classes` (an empty list and `may_create: false`), and the help contact (B1-2). The switch for one parent: only the owner can set it; open → the parent makes a class; closed → no second class, the first stays theirs, and no child can be added by name in it (`403 school_not_open`). A school child, card or Google, who types a parent's code stays at school (`403 family_code`).

**The owner's switches (`doors.php` part 4, measured).** `PUT /owner/flags` changes only `student_signup`, `parent_approval`, `answers_upload` and the four gift numbers. `ledger_enforce`, `accounts_mode`, `wallet_authority`, `guest_play`, `maintenance`, `picture_login`, `neighborhoods`, `mp_snowball`, `allow_classless_students` and misspelt names: 422, nothing changed; a good name together with a forbidden one: nothing changed. `answers_upload` takes only "on"/"off". Older sign-in than ten minutes: `403 sign_in_again`. The owner's cookie from another site, or without the token: 403. A GET changes nothing. Each change is in the record of changes with who, from, to. Defaults in `Flags.php` are untouched by this branch: `student_signup pilot`, `parent_approval off`, `answers_upload off`, `ledger_enforce off`. **For the owner to know:** `student_signup` and `parent_approval` are switchable on the page, and were before this branch; this branch added only `answers_upload`. `ledger_enforce` is shown, not switchable.

**The copyable commands (read).** Built from fixed lists only (`teach/js/owner-parts.js`, `flagCommand`, `RUN`): no name of a person, class or school goes into a line the owner pastes.

**"Tap your name" (`doors.php` part 6, measured).** The class code alone gives, per card child: a handle, the name as on the card, the badge; plus the number of taps. Google children of the class are not in it. New against before: the badge. Limits: 300 asks from one network, then 429, for right and for wrong codes. The badge is not made from the pictures: new pictures leave it as it is; over 50 new cards the first picture matched the badge's shape or colour 11 times where chance gives about 12. A badge on a projected screen says which row is whose, which the name already says; it is no part of the secret.

**The help contact (read and measured).** Read from the private config only (`help_contact`); "CHANGE_ME" or empty gives none. No address that does not end in `.example`, and no phone-like number, is in the added lines of either branch.

**The builder's own tests on this branch (measured):** `tools/test_pilot.py` 73 checks pass; `tools/test_owner.py budget` 8 pass (the first-screen size claim is the builder's check; not measured separately); `server/tests/roster/schools_test.php`, `same_child_test.php`, `owner/schools_test.php`: all good.

---

## Branch 2: findings

### B2-1. SHOULD FIX. Going back to a release without `sw.js` leaves the taken-back release on the devices

- **Steps (measured three times, twice with `sw_attack.py releases`):** a device visits release "two" (with the worker); the copy is kept. The site goes back to a release that has no `sw.js` (every release from before this branch is one). The device visits: it gets the old release from the site, as it should. Then the site cannot be reached (no wifi, or it answers 404 or 503).
- **What happened:** the device opens release "two" again, from the copy. Worker and copy are still there after the visit: the old page does not know about them, and a browser that finds no `sw.js` keeps the worker it has.
- **Why it matters:** the first release with the worker is the one most likely to be taken back, and `switch.sh back` then goes to exactly such a release. If it was taken back for something children must not see or do, every device shows it again whenever the school's wifi stumbles, with no end date.
- **Going back to a release that has the worker is fine (measured):** a device that reaches the site gets the older release at once and its copy is replaced within a minute. A device that has not reached the site since cannot know; that is the price of any copy.
- **Where:** `tools/release/switch.sh:101` (`back` does nothing about `sw.js`), `docs/RELEASE.md:199-202`.
- **Fix:** `switch.sh live` and `back`: if the release that goes online has no `sw.js`, put the off-file there (the eight lines of `SW_OFF`, `tools/make_web.py:136`) and say so. Add one line to "Going back" in `docs/RELEASE.md`.

### B2-2. SHOULD FIX. Closing the site with an error page does not close the game; the fast off-switch is not written down

- **Measured (`sw_attack.py kept`):** with the site answering 404, or 503, or switched off, the address of the game opens the kept copy on every device that has one (`tools/release/sw.js:21`: any answer that is not "ok" is replaced by the copy). Only a page answered with 200, or a release made with `--no-offline`, replaces it. An owner who "takes the site down" in a hurry will find that children's devices still start the game (as guests: the server is away).
- **Measured (`sw_attack.py releases`):** the switch that the runbook names, a release made with `--no-offline`, works: copy and worker are gone at the next visit, and nothing opens without the site.
- **Measured (`sw_attack.py switch`, with one tab and with a second tab that stays open):** it also works without a new release. Only `sw.js` on the host is replaced by hand with the eight lines of the off-file: at the next visit the copy is deleted, nothing opens without the site in either tab, and when the release's own `sw.js` is put back the copy returns. `check_site.py` will then say that `sw.js` is not the release's file (read: it compares every file), which is true and can be said in the runbook.
- **Fix (runbook only):** in `docs/RELEASE.md`, under "A start without wifi": (1) to close the site, answer with a page (200), not with an error; (2) the emergency switch: the off-file, by hand or `switch.sh offline-off`, no build needed.

### B2-3. Small. A page opened without wifi asks "Are you (name)?" for the last child

- **Measured (`sw_attack.py server`):** a child is signed in, the device loses the site and the server, the page is opened anew: the copy starts and the title shows "Are you Ivy?", and "Yes" plays on with what is saved on the device. Before this branch that could happen only in a tab that was still open (open item of the accounts review: an open tab is that child for 12 hours); now also after the page was closed, as long as the sign-in is still good and the browser was not closed.
- After signing out there is nothing: the next child sees no name and no player (measured). A teacher's "sign out everywhere", a merge or a deletion cannot reach a device that is offline; they take hold at its first contact.
- **Fix:** none needed for the pilot; note it beside the open item.

### B2-4. Small. Whether the game speaks by itself follows the child's level

- **Read and measured (`guest_mix.py words`):** none of the 137 new sentences names a grade or a level, and nothing in the new parts of the page carries one, also not as a hidden mark (D60/D73 hold to the letter). But `SD.Notices.young()` (`js/core/notices.js:26`) lets the notices speak by themselves only for a child of grade 1 or on the easiest questions. In a room, "the computer talks to that child" is a hint the others can see.
- **Fix:** speak for everybody when "read aloud" is on, or make it a setting the teacher gives, not something worked out from the level.

### B2-5. Small. What the copy trusts (read)

- A copy is named after the build. A release made again under the same name is never refreshed in a copy that is complete (`tools/release/sw.js:40`). The browser's own cache has the same habit for `?v=<build>` files; never re-make a name.
- Only `.js` and `.css` are checked for their type before they are kept (`sw.js:37`). A web filter's page answered with 200 in place of a 3D model or a font would be kept as that file. It is used only when the site does not answer.

---

## Branch 2: attacked, and it held

**What the copy can answer (`sw_attack.py kept`, measured in Chrome).** The made-up server answered every `/api/` call with a secret and "may be cached for a year". The kept copy: 63 entries, 6.6 MB, the game's page and its `?v=` files only. Then 22 requests, online and with the site at 404, at 503 and switched off:
- answered from the copy: only `GET` of a kept `js/...?v=` file, with exactly its address;
- not answered: `/api/v1/me` with and without `?v=`, `/api/index.php?v=`, `/teach/`, `/teach/index.html?v=`, `/teach/js/main.js?v=`, `/legal/...?v=`, `/index.html` asked as a file, `/sw.js?v=`, three ways of climbing out of `js/` (`..`, `%2e%2e`, `..%2f`), a redirect from `js/` to `/api/`, the kept file with another `v`, with a second parameter, as POST, as HEAD, and as a part of a file (Range);
- no secret of the made-up server was ever in an answer or in the copy;
- pushing the same addresses at the worker in messages (as a page script could), an address of another site, a made-up build name, and broken messages: nothing is added, no second copy stays;
- as a page: the game's address opens the copy, also with a class code in it; `/teach/`, `/teach/owner/`, `/legal/...`, `/api/...` and a file's own address open nothing.
- A web filter that answers everything with its own page: the page is shown as without the copy, and nothing of it is kept.
- Scope: the whole site (`/`), because the file lies at the top. Teacher pages are therefore "in scope", but the worker answers nothing for them (read `sw.js:11-12,20`, and measured above). Nothing from another site can be kept: the address must start with the site's own (`sw.js:11`), and answers that were redirected are refused (`sw.js:37,42`).

**Two releases (`sw_attack.py releases`, measured).** A tab stays open on release one; release two goes online; a second tab gets two at once, keeps it, and one's copy is deleted only when two's is complete. The old tab, watched for 140 s in two runs: a copy named "one" showed up in 0 and in 1 of 140 looks, with at most 4 files, and 2 requests to the site; it was gone again each time. No growth. The old tab refreshed without the site: release two, whole, 0 files of one in it. Back to one: a device that reaches the site gets one at once and keeps one.

**With the real server behind the worker (`sw_attack.py server`, measured).** Sign-in, the save and coins go through; with a signed-in child the copy still holds no reply of the server, and no kept file holds the child's name or sign-in. Coins earned while the server was away arrived once.

**The release tools (measured).** `tools/test_release.py --browser`: 140 checks pass, with `sw.js` in the release. `tools/test_offline.py`: 249 checks pass. `sw.js` lies at the top of the site and gets `Cache-Control: no-cache` from the release's `.htaccess`; the page asks for it with `updateViaCache: "none"`.

**Storage blocked or full (read).** Registering, opening the copy and reading from it are each caught (`js/core/notices.js:161`, `sw.js:21,28,46`): the game then needs the net to start, as before. A copy that cannot be completed is deleted whole (`sw.js:46`). Not driven in a browser with storage switched off.

**Google sign-in and picture login (read; sign-in through the worker measured with the test door).** The worker answers only same-site `GET` of the page and of versioned files. Calls to Google and every `/api/` call pass untouched.

**The server away and back (`guest_mix.py`, measured).**
- A child has 20 coins at the server and 7 not sent yet; the page is refreshed without the server; "Are you Kit?" → "No, I'm not". Within 3 s the title shows nobody. A guest plays and earns 3. The server comes back: nobody is signed in behind the guest. Another child signs in on the device: 0 coins, earns 2, has 2 at the server. Kit signs in again: 27, at the server 27, every coin once. The guest still has 3.
- Two tabs: the child plays in one without the server (16 on the device, 10 at the server); in the other somebody says "No, I'm not" and plays as a guest. The first tab is sent to the title within seconds, so nobody goes on earning as the child. After the server is back and the child signs in again: 16, every coin once. The guest's 4 stayed the guest's.
- With the builder's `start` and `held` parts (measured, pass): a guest's coins never reach an account, and an account is opened only from the title. There is no path in the pages that carries a guest's player into an account (read `js/core/account_ui.js`).
- The notices keep one entry on the device, `snowDay.notices.v1`, with "shown once" and the pilot's last day: nothing about a person (read `js/core/account_ui.js`, `testNotice`). The can't-reach notice keeps nothing.

**Back (read; the builder's `back` part passes).** "Leave" goes to the page before the game after saving; no name or address is put into the history entries (`history.pushState({sd: n}, "")`).

---

## Not checked

- **One thing seen and not explained.** In the long sequence of an earlier form of `sw_attack.py releases` (a second tab left on an old page the whole time; releases one, two, one without `sw.js`, then `--no-offline`), a normal release that followed the `--no-offline` one did not get its copy back within 150 s: three runs of three. In shorter sequences, with one tab and with two, it did (and so in `sw_attack.py switch`). If it is real, the effect is that such a device has no copy until its tabs are closed; nothing is shown or kept that should not be. The step is no longer in the script.

- **A real host.** Everything ran on localhost with made-up hosts: no Apache or LiteSpeed, no CDN in front of `sw.js`, no real `switch.sh` against a hosting account. B2-1 was measured with a release folder without `sw.js`, not by running `switch.sh back`.
- **Other browsers.** Chrome only (the GPU launcher; no check failed only there, so nothing was run a second time without it). Safari on iPad and Firefox keep and drop worker copies by their own rules, which may differ from what was measured here.
- **Storage blocked or full**, and Google's real sign-in window with the worker on: read only.
- **The pages of branch 1 in a browser of my own:** markup in school names and long display names were checked in the stored data and in the code (the pages draw text, not markup); the builder's `tools/test_pilot.py` drives them. No separate look at the owner page on a phone.
- **The first-screen size** of the owner page: the builder's check only.
- **The other page files of branch 1** (`teach/js/family.js`, `door.js`, `start.js`, `classes.js`, `roster.js`, `pictures-*.js`, `shell.js`, `ui.js`): searched for places that write markup or leave the site (one new: the badge picture on the game's sign-in screen, built from the site's own `teach/img/badges.json` and escaped), not read line by line. The owner pages, `help.js`, `same.js`, `badges.js` and all server files were read in full.
- **`server/INTERFACE.md`, `legal/*.md` texts** of branch 1: not read line by line; the column list and `check_legal.py` were run.
- **A class deleted after a merge** (B1-7): read, not measured.
- **Account saves, the sealed leftovers and the sync queue themselves:** reviewed before (`F-19-accounts-security-review-2.md`); here only what the two branches add around them.

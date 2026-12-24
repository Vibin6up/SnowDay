# D89 / D94 Google-link teacher screens: review 1

- Branch `worktree-agent-a6ad210df357a485e`, head `29c241a`, against `origin/main` (`abbe547`). Independent reviewer; nothing in the product was changed.
- Screenshots: `harness/phase2/links-screens/review1/`. All names in them are made up.
- **Verdict: PASS WITH FIXES.** 1 must fix, 6 should fix, 5 small.

## Findings

### Must fix before merge

**1. The approve window gives no warning in the one case where two children share a name.** `teach/js/links.js:37` (`other`), used at `:157`; list rows at `:57`.
- Reproduce: a class with "Maya R." and "Maya R. 2". A request for "Maya R. 2" arrives from a Google account named "Maya R.". The window shows no warning at all (`second-maya-1366.png`, `second-maya-768.png`), because `other()` drops the number and calls the names equal. It is just as likely that this account belongs to the other child.
- Two children can also hold exactly the same name (the second "Save" in Rename allows it, and `INTERFACE.md` says a move can cause it; made with SQL here). The list then has two identical rows, "Maya R." and "Maya R.", and the window has the same title for both (`same-name-list-1366.png`, `same-name-approve-1366.png`). The class list below says "Same name as another student"; the request rows and the window do not.
- When the Google name is that of a different classmate ("Leo K." asking for "Maya R."), the window says only "The names are not the same". It does not say that Leo K. is in this class, which is the strongest sign of a wrong account.
- "Maya" and "Maya Ri." asked by "Maya R." always get "The names are not the same" (`twins-Maya-1366.png`, `twins-MayaRi-1366.png`). Those are the forms the class list itself makes, so teachers learn to ignore the warning.
- A fix must achieve: the window compares the Google name with every active child of the class, and names the other child or children it could belong to ("Another student here is called Maya R. Which one asked?"). Children with the same shown name can be told apart, or are at least marked, in the row and in the window. "Maya" / "Maya Ri." against "Maya R." gets a softer sentence than a really different name. The classmate's name stays inside the window, not on the class page. Add these cases to `tools/test_links.py`.

### Should fix

**2. After Undo the page can say something untrue: "Maya R. can sign in again with pictures" while the card is locked.** `links.js:187` and `:192`. Reproduce: approve a link, five wrong picture tries, Undo. The window promises sign-in (`undo-locked-card-1366.png`, with "Locked" visible behind it), but the right pictures get `423 locked`. `can_sign_in` only means that picture login is on. This goes together in real life: somebody who guessed the pictures is why the link was wrong. Must achieve: when `S.room.cards` says the card is locked, say so and offer Unlock or New pictures.

**3. The note for a restore can outlive a removal that was rolled back.** `server/src/Auth/EmptyPlayer.php:67-71`, called from `GoogleLinkTeacher::tie()`. The comment says "Last, and inside the transaction". It is last in `remove()`, but not in the transaction: after it come the update of the child, the update of the link and the audit line.
- Reproduce: a temporary trigger that makes `UPDATE google_links` fail, then approve with `confirm: true`. The answer is 500, the player is still there, the request still waits, and `deletions.log` has a new line for that player. After that player earned coins, `delete_student.php --again --dry-run` lists it. So a later restore would delete a child's player in use. A database tie (error 1213, which `Work::run` repeats) opens the same gap.
- So: a failure to write the note rolls back the removal (tested by the builder, confirmed), but a failure after the note does not take the line back.
- Must achieve: the note is written after every other statement of the approve transaction. Only the commit itself then remains, as in `ChildData::delete`. Add a test for a failure after the removal.

**4. "Only Undo does", but Undo cannot be reached for a child who was taken out or whose class is archived, and nothing says so.** `teach/js/pictures-class.js` (`note`, "remove"), `teach/js/setup.js` (archive window).
- Reproduce: approve a wrong account, then take the child out. The window says "Their picture card stops working now" and nothing about Google (`take-out-linked-1366.png`, `archive-linked-1366.png`). The wrong account still opens the same child (checked with `/me`), also after archiving. The teacher's undo answers `409 not_in_class` or `409 class_archived`. "Taken out" offers only "Bring back" (`taken-out-1366.png`). The owner has a call for it (`DELETE /owner/google-links/{uid}`), but no owner screen uses it.
- Must achieve: for a child with an added Google account, both windows say that the account can still sign in, and to press Undo first if it was a mistake.

**5. A child with no way in, and the page says nothing.** `links.js:81-85`. In a class set to "Google" that has picture children, the class page says nothing and the private panel ends with "Google. Not added." (`google-only-picture-child-1366.png`). That child cannot sign in at all. The warnings when switching cards off, when moving a child and in Undo are good, but they are said once, perhaps to a colleague. Must achieve: the panel says that this student cannot sign in until picture cards are on.

**6. "Link" is still a word on the page.** `links.js:75, 151, 190, 194`: "Undo the Google link", "Undo the link", "Remove it and link", "The Google link is undone". The same page has "Copy link" for the class code, which is a different thing. Must achieve: plain words, for example "Undo Google for Leo K.", "Remove it and add Google", "Google is taken off again". Update the test's sentences with it. Everything else reads plainly.

**7. Merging with the tour and the reports branches.** Not a fault in this branch alone, but whoever merges second must do it.
- Tour (`worktree-agent-a5ca4169fed5f1a4c`) merges without a conflict, but by reading its `teach/tour/backend.js`: it has no answer for `GET .../google-links`, `POST .../roster/give-all`, and no `linked` in the replies of `reset` and `reset-all`. In the tour every private panel would then end with "This did not load. Try again", and "New pictures for everyone" would fail on `r.linked.length` (`pictures-kit.js:164`). Not run in a browser.
- Reports (`worktree-agent-aa075acca3bb31d76`) has a text conflict in `teach/js/classpage.js`.
- Must achieve: the tour's sample server answers these calls; `test_teach.py`, `test_pictures.py` and the tour's own test run on the merged tree.

### Small

**8.** An open Undo window does not notice that the link was replaced. A colleague undid the wrong account and approved the right one; 18 seconds later the window still named the old account, and its button took the right one off (`undo-stale-1366.png`, `links.js:183-187`). Approve and Refuse do watch for this. Undo should close or show the new account when `approved_at` changes. Nothing is lost: the child can ask again.

**9.** "Gale G. joined with Google and signs in with it" also stands there when the child has a card too (`google-and-card-1366.png`, `links.js:85`). Say "or with pictures".

**10.** When the answer to "New pictures" is lost, the message afterwards leaves out that an added Google account can still sign in (`pictures-kit.js:154` passes `held = false`). The window before it did say so.

**11.** `firstCards()` says "It never touches a card that is there", but for one student it calls `reset`. If the list failed to load (`cardsLost`), or a colleague made the card in that moment, `reset` replaces a good card and signs the child out (`pictures-kit.js:63-68`). By reading, not reproduced. Do not send when the list did not load.

**12.** `links.js` (17.8 KB, 5.95 KB gzip) is in no size check: the picture limit counts only `pictures-*`. Opening a private panel in a Google-only class now also fetches `links.js` and `pictures-kit.js`, about 11 KB gzip. Give it a limit of its own.

## What was checked and is right

- **The wrong click.** Double clicks with a real mouse 100, 150, 250 and 400 ms apart: Approve never runs on into "Remove it and link", nor does a double click on the list's Approve button approve anything (1366 and 768). Three clicks send one call. Enter twice does not approve. Stale, replaced and taken-back requests, and approve against a colleague's approve or undo, end quietly and correctly.
- **"Used" player.** Leaving out Approve is right, since the server refuses it anyway, and the text is clear. The empty-player step is clear, and Cancel changes nothing.
- **D32.** The teacher sees a first name with an initial, from the name in the Google profile, and one of three kinds of account. No address, domain or id, in the windows or in the reply. That is enough to decide with once finding 1 is fixed.
- **Projector.** The class page shows only names from the class list and the time. Google details come only in a window or the private panel; "Hide names" covers them. No login picture or picture word on a class-level screen or in its replies.
- **"Only Undo does"** stands in the approved window, the private panel, the Undo window, and both "New pictures" windows when somebody has an added account. It is understandable.
- **Roles.** Order of calls: list, cards, approve, refuse, undo, new pictures, give-all.

| Caller | Answers | Page |
|---|---|---|
| Look-only colleague | 200, then 403 for all six | No buttons, one line saying who decides (`role-vi-768.png`) |
| Teacher of another class | 404 for all | not opened in a browser |
| Parent account | 404 for all | sees nothing of the class (builder's test) |
| Waiting adult, denied adult | 403 for all | waiting page (`role-wa-768.png`); denied not opened |
| Owner, on another teacher's class | 404 for all; owner's own list 200 | not opened in a browser |

  A look-only colleague can read the Google name in the private panel. That follows the server's design; noted only.
- **Undo.** The wrong account is signed out, the Google id and fingerprint are gone from the child's row, the child's row and coins are the same as before. The pictures work, except when locked (finding 2). A child who joined with Google has no Undo, rightly.
- **Missing cards.** Class page and panel say who has none and make them in one press; the site-wide switch-off is said on the page. A look-only colleague sees it only in the panel. The gap left is finding 5.
- **`EmptyPlayer::remove` log line:** time, kind, account number, date made, a hash. No name, address or public id: the same fields as before.
- **Reply shapes:** none changed. The safety gate runs inside `run.php` and passed with no new rows.
- **`WaitingCleanup::remove` on `origin/main` has the same gap.** It deletes waiting or denied adults, with their stored address, and writes no line to `deletions.log` (run twice: 0 new lines). After a restore they are back. It mostly heals itself: a row put back with its old date was removed by the next run of the job. Until that run the address is back in the database, against the promise in `legal/retention.html` to repeat deletions. The job is given no config folder, so a fix must also set `Deletions::$folder`. Should fix, in a package of its own; it does not block this one.
- **Size limit raise: justified.** 18,497 to 19,049 bytes gzip, for making first cards and the warning beside "New pictures". The refusal code was taken out, and I found no dead code.
- **Keyboard:** the window opens on its title; Tab goes Close, Not this child, Approve; Escape returns to the button that opened it. The tour's `data-tour` controls are all still there.

## Runs (graphics launcher)

| Command | Exit |
|---|---|
| `php server/tests/run.php` (fresh database, before the browser tools) | 0 |
| `python3 server/dev.py check` | 0 |
| `tools/test_links.py`, first and second run | 0, 0 (123 checks each) |
| `tools/test_pictures.py` | 0 |
| `tools/test_teach.py` | 0 |
| `npm run build` | npm is not on this PC; the command it runs, `python3 tools/make_web.py`: 0 |
| `python3 tools/test_release.py --browser` | 0 |
| `tools/ci/secret_scan.py --selftest`, then the scan | 0, 0 |
| `server/tests/gate/restore_check.py promise` (extra) | 0 |

The full `restore_check.py` was stopped by my own time limit after 14 good checks; its changed part is the `promise` run above.

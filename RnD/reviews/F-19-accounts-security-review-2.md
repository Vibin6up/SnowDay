# F-19 game-side accounts: security and data-safety review 2 (the fix rounds)

Reviewed: branch `worktree-agent-ab276a578c1f0f8cf`, head `441c159` (contains main `35b9199`), fresh clone, against review 1
(`F-19-accounts-security-review-1.md`, at `447bcd0`). Narrow: my own findings and the new code only. Nothing in the repository was
changed. Scripts: `RnD/harness/phase2/F-19/review2/` (the six of review 1, copied, plus `seal.py`, `santa.py`, `rate.py`).
Reviewer: Fable (I did not build it). 2026-12-23.

## Verdict

**May accounts be switched on for the pilot once this is merged: YES.** No must-fix is left. The one must-fix of review 1 (a sign-out
without a network left the adult's sign-in alive) is closed and I could not get past it with the game's own pages. Three things
should be fixed soon after, none of which lets one child become another or loses an honest child's coins in ordinary use:
N1 (the seal can be walked around with a whole save file), N4 (a server test that now fails for about one random seed in four)
and N5 (the first morning: a class nobody has entered yet at that address can be told to wait).

Two owner decisions still shape what "safe" means on January 4, and I state them, I do not re-raise them:
coins are forgeable while `ledger_enforce` is off (finding 8), and a tab left open is that child for up to 12 hours (finding 3).

## The findings of review 1

| # | Was | Now | Proof |
|---|---|---|---|
| 1 | MUST: offline or failed sign-out left the session alive; `/teach/` opened for the next person | **Closed** | `probes.py teacher`: after the offline sign-out the title says "You are NOT signed out yet"; network back, page untouched: `GET /me` = `not_signed_in` within 8 s; `/teach/` shows the sign-in page. `seal.py teacher`: tab killed 0.3 s after the press (mark `{"on":1,"out":2}`), network back, `/teach/` opened directly: signed out before anything is shown. No new sign-in is possible before the old one is over (`account.js:100`). Left over, and inherent: somebody who deletes the one storage key `snowDay.account.v1` by hand before the network is back opens `/teach/` signed in (`seal.py teacher`, second part); the red notice tells the adult exactly this risk. |
| 2 | SHOULD: the intent to sign out was written only after the last send | **Closed** | `halfout.py`, both cases: the mark is `{"on":1,"out":1}` at the moment the tab dies; the next start shows nobody signed in. |
| 3 | SHOULD (owner): closed tab = that child for 12 h | **Changed by decision; what is left is below** | `seal.py who`, `seal.py tour`, `shared_device.py s3` |
| 4 | SHOULD: waiting events could be edited by the next child | **Closed for the waiting rows; one way around remains: N1.** Small rest: N2 | `plant.py`, ledger off and on: planted purchases and flipped answers never reach A; A's two honest coins arrive (9 → 11). `seal.py replay`: A's sealed rows copied under B give B nothing, and A still gets them once. |
| 5 | SHOULD: 14-day clean-up trusted the device clock and ran before the owner's own sign-in | **Closed** | `probes.py clock`: 6 of 6 answers and the coins arrive (was 0 of 6). Now by the server's clock only, and never for the account that is open (`sync.js:710`). |
| 6 | SHOULD: readable levels, standards and the name in an alert in the account's save | **Closed** | `shared_device.py s1`: in `snowDay.acct.<id>` 0 skill ids, 0 standards, 0 grades; the refresher is `{"code":"ab011015"}`; no alert is stored. Skill ids in the counts are codes too. (The codes can still be read back with the game's own function, 3 → "3": `probes.py forge`. As in review 1: that meets D73's stated goal, a child does not *see* a level; it does not stop a child who looks for it.) |
| 7 | SHOULD: the game's content policy only reported | **Closed** | `make_web.py:294` blocks by default; `--report-only-csp` exists "never with accounts on"; `check_site.py` now demands the blocking header. Build and release test: see the gates. |
| 8 | SHOULD (owner): shadow-mode coins | **Open by decision; the proof asked for exists** | Below, "Coins". |
| 9 | small: `sd_here` cookie | **Closed** | Gone after sign-out (`s1`: cookie `''`); `Secure` on https (`account.js:49`, not provable on the dev copy: plain http). |
| 10 | small: an item written into the local list stayed usable | **Closed** | `probes.py forge`: 99,999 coins and a reindeer written into the save are 12 and `[]` after the next sync. |
| 11 | small: answer texts are stored as sent | **Open by decision (wording only)** | Below, "What a child can store". |
| 12 | small: no-IndexedDB browser kept sealed text for ever | **Closed, by reading and the builder's test** (`sync.js:712-716`; `test_sync.py` "a browser without IndexedDB" passes). Not re-attacked by me. |
| 13 | small: Google's script for every signed-out visitor | **Closed, by reading** (`account_ui.js:214`: our own button first, Google's script only after it is tapped). The dev copy has no client id, so the real site must show it: no request to Google before the tap. |
| 14 | small: `?join=` in the history | **As before**: taken out of the address at once (`account.js:40-41`); Chrome's own history list is unproven. |

### Finding 3: what is still exposed at home, plainly

Asked at every fresh start, with the first name read aloud on request, two buttons of one size. Tested: while the question is open
only three things can be pressed ("Read it to me", "Yes", "No"), keys do not start the town, a class link waits behind it;
"No, I'm not" ends the sign-in at the server and nothing of A stays on the device; without a network it shows the red "NOT signed
out yet" notice and ends the sign-in first thing at the next start. A new child's tab closed in the middle of the first-time tour:
the next start asks "Are you ...?" before any tour or town, so **the next child does not inherit the session through that order**.

What the question does not cover:
1. **A tab left open** (town or title): no question, the brother or sister is that child until the sign-in ends (12 hours at most).
   This is the removed idle check; the owner decided.
2. **It is a question, not a lock.** Anybody may press "Yes, I'm ...". It prevents mistakes, not a sibling who wants the coins.
   With shadow-mode coins that sibling can spend or change them; nothing worse (no other child's data, no class page).
3. **While the question is open** the child's first name is on the screen, and the save (name, coins, look, question history) and
   the seal key are in the browser's storage for anyone with the browser's tools. Unavoidable while the save is on the device.
4. "Back" into a page the browser kept alive is the same as an open tab (no fresh start, no question).

Sign-out covers all four (online: nothing left, session ended; offline: the notice, and the session is ended before anything else).
For a home device that is enough **if the privacy page and the parents' sheet say "press Sign out on a shared device"**. They should.

## New findings

**N1. Should fix. The seal can be walked around: the next child writes a whole save file for A instead of editing the waiting rows.**
`js/core/sync.js:794-796`. At a sign-in `sweep(id)` leaves A's own file alone and `S.use(id)` opens whatever
`snowDay.acct.<A>` is there; the events in its `box` carry no seal and are sent. A's account id is readable in the waiting rows.
`seal.py file`: A signs out offline (9 coins at the server, 2 waiting). B, at the title with nobody signed in, copies B's own save,
swaps the id, puts in two made-up events, writes it as A's file. A signs in on that page: **balance 411** instead of 11 (ledger
off; rows flagged `over_event_max,over_minute`, counted). If the page is loaded again in between, the game's start sweeps the file
with no key and the events are thrown away (same script, third part: ok), so it needs the same tab. Same person as finding 4
(browser tools, a few minutes); managed Chromebooks usually switch those tools off.
*A fix must achieve:* a save file that is already on the device when its account signs in through a card (the mark did not name
that account at this page's start) is not trusted: its box and unsent choices are dropped, or the file is. An honest left-behind
file has always been swept at the page's start before a card can be used.

**N2. Small. Where A's save is, A's key is.** `snowDay.acct.<id>.key` lies beside the save for as long as the save is on the device:
a tab that was closed without signing out, also after the sign-in ran out, until the game next starts. `seal.py ended`: such a save
edited from any other address of the site before the game runs is sealed with A's own key at the sweep (3 → 403 coins). The key is
the same for ever (`Me.php:41`), so whoever read it once can seal for that account on any device. This cannot be closed on a
device that must also work offline. *Do:* say in `INTERFACE.md` that the seal protects what waits **after a sign-out**, nothing else.

**N3. Small. An honest event without a good seal is thrown away, coins included, and only a number tells.** By design; `seal.py old`
(seals taken off: 7 honest coins gone, child sees 3). The ways an honest event can lack one:
(a) **the server's `csrf_key` is changed**: every waiting event on every device is dropped at its next start (`Me.php:41`).
`RUNBOOK.md:24` warns about picture cards only: add this. (b) The key could not be stored (storage full) and the page starts again
offline: events are queued without a seal (`sync.js:116`). Rare. (c) A later release that changes the sealed text (`wire`, the
field order) drops what the release before left waiting: the format in `INTERFACE.md` is now frozen; say so there.
(d) Saves from before this change: none exist with real children, **provided this build is the first with accounts on**.
Guest → account: nothing of a guest is ever sent, so nothing can be dropped; the K level and the tour flag are in the choices,
which carry their own seal: dropped, the server's copy wins and the child may see the tour again. Harmless.
*Do:* watch "no good seal N" in the client errors during the pilot; any number above zero on a device nobody tampered with is a bug.

**N4. Should fix (a test, not the product). `php server/tests/run.php` fails for about one random seed in four.**
`server/tests/sync/model_test.php:311` demands that every flag comes up three times in its random stretches; with the looser Santa
rule `santa_soon` often does not. Second full run: exit 1 (seed 173232). Alone: `SYNC_SEED=173232` fails again, of five more random
seeds one failed (222570). In every run model and server agreed on every verdict. *Fix:* make the stretches produce a third
present inside six minutes on purpose.

**N5. Should fix before the first morning, by a sentence to teachers rather than code. "Let's wait a minute" for a class nobody
has entered yet.** `rate.py`: 25 right codes from one address: all served (and 100 requests: all served). But after 20 codes that
do not work from one address in ten minutes of the clock (a building of K-2 children typing codes), a class **new to that address**
gets `slow_down` for its right code until those ten minutes end; a class used there once goes on. This is the server's stated
design (`INTERFACE.md:420`), and its own cure is there too: **the teacher opens the class page at school once before the children
start.** That sentence belongs on the teacher's first-day sheet. The same counter makes a later typing mistake read "Let's wait a
minute" instead of "That code did not work" (the child may simply type again).
Per account (codes typed by a signed-in child): five wrong in a quarter-hour of the clock, then also the right code waits, up to
15 minutes (`rate.py`: `slow_down retry 33`); the child beside is not affected.

**N6. Small. With accounts switched off at the server, a device with an unfinished sign-out shows the red notice for ever, with the
wrong reason.** `GET /me` and `POST /auth/logout` both answer `503 accounts_off`, which `finishOut` (`account.js:86`) reads as "no
internet". Keeping the mark is right (the sign-in could come back to life); the words are not.

**N7. Small (a test, not the product). `tools/test_account.py` can fail at the wrong-code loop with "waited in vain for
'Let's wait a minute'": a timing fault of the test, not a limit a classroom meets.** The rule it tests counts wrong class codes
**per account**, five in a quarter-hour **of the clock** (`RateLimiter.php:24`), so 25 children on one address never share it
(`rate.py`: the child beside is not held up). The loop types six wrong codes in 13 seconds (seconds 43 to 56 of the part); when
the quarter-hour turns inside those 13 seconds the count starts new and the words never come. Reproduced on purpose: a run
started 851 s into the quarter fails with exactly those words; four runs elsewhere in the quarter and three full runs pass.
That is 13 s in 900, about one run in 70. The same failure comes every time when another tool on the same dev instance
empties `rate_limits` meanwhile (`test_sync.py` and `test_ledger.py` do so at every send; tried with a loop: same words, and
"changed classes three times today" fails too). **A failure once in two runs points to tools run side by side on one
instance, not to the clock.** *Fix:* hold the limiter's clock for this part (`SNOWDAY_LIMIT_CLOCK` exists for the PHP tests),
and give each tool run in parallel its own `SNOWDAY_DEV_NAME`. What a real class can meet is N5, a different counter.

## The seal (`me.seal`), question by question

- **Where the key lives:** `localStorage["snowDay.acct.<id>.key"]`, 64 hex digits, and in the page's memory. Readable by anybody at
  that browser while the save is there (`seal.py key`). Not in a cookie, not sent back, opens nothing at the server (it is
  `HMAC(csrf_key, "seal|<id>")`; the other uses of that key have other prefixes, so no call hands it out).
- **Does it survive a sign-out:** no. Online and offline sign-out, "No, I'm not", and a sign-in that ran out (at the next start):
  the key is nowhere on the device afterwards. It does survive a closed tab (N2).
- **Replay under another account:** dropped (the account is under the seal) and the server would answer `wrong_account` anyway.
  **Replay of A's own:** the server counts an id once. **After the key rotates:** it never rotates per account; a changed
  `csrf_key` drops everything that waits (N3a).
- **Losing honest progress:** N3. In ordinary use (sign-out with or without a network, two tabs, reload, a browser without
  IndexedDB: the builder's `test_sync.py`, 71 ok twice) nothing honest was dropped.
- **Downgrade:** rows with the seal taken off are dropped; the check is skipped only when the server sends no key, which nobody at
  the device controls, and a sign-in needs the server. **Timing:** the comparison is not constant-time, and it does not matter:
  it only ever runs with the right key already on the device.
- **Not sealed:** the order number `n` (the order is `seq`, which is), `hold` (cleared at sign-in, so nobody can make a wait
  endless), and the time of the sign-out (set to 1, it makes the next child's page delete A's answers and choices after "14 days";
  coins stay; deleting needs no trick anyway).

## Santa's rule

- **Honest sequences:** a fly-by's presents live 180 s of play, the next fly-by is at least 600 s of play later, one present waits
  at the door and must be opened first. So three paid presents span at least seven minutes; the rule refuses a third inside six.
  `santa.py`: door + 20 s + 7 min + 17 min: all four paid; three with exactly six minutes: paid. `test_ledger.py` plays the five
  visits of a day, the door and "taken at the last moment" with enforcement on: nothing refused. Not covered: two devices played at
  once, a shared street, a device clock that jumps: there a third could be refused. Rare; the present's 5 coins are lost, no more.
- **A forger, enforcement on:** 12 catches in 12 seconds: two paid, ten `santa_soon`. Two more six minutes later, then
  `santa_limit` for good, also for events dated yesterday. With the four bonus questions: **100 coins, all of them inside the first
  seven minutes, and that is the day's total: at most 100 an hour, on one hour of the day.** They count inside the day's ceiling
  for everything: 999 made-up coins of any kind were taken in an hour (333 answers of 3 coins), then `over_day`.
- **Enforcement off (the default):** nothing is refused; the same events are counted and listed for the owner.

## Coins (finding 8)

`test_ledger.py`: exit 0, 58 ok. One made-up child plays all nine games to the end twice (all right; every third wrong), the
town's finds, a flurry, five Santa visits, the shop and the door, with `ledger_enforce` on: nothing refused, nothing held, no row
on the owner's list, both sides equal. That is the proof that honest single-device play passes the strict ledger. It does not
prove two devices, a wrong clock or real children's odd patterns: the pilot's shadow list is for that.
**Today, default off:** one line in the console still makes 100,012 coins at the server and takes a 0-coin reindeer
(`probes.py forge`), flagged, not refused. Before coins are worth anything to another child (gifts, a leaderboard), enforcement on.

## What a child can store (finding 11)

With the browser's tools a signed-in child can send, as an "answer": 200 characters of any text as the question, any choices, any
"right answer" and "picked", marked right or wrong. The server keeps it 90 days (`answer_details`). **Who reads it:** on main,
nobody. On the reports branch `worktree-agent-aa075acca3bb31d76` the child's **teachers** (and whoever shares the class) read it
under "Recent questions" on the student's page, as if the game had asked it. **Other children: never** (no call returns another
child's answers, and `GET /me/save` returns none). **Escaped everywhere it is shown:** yes: `teach/js/reports/student.js:62-64`
puts it into the page as text (no `innerHTML` anywhere in `teach/js/reports/`), and the CSV files carry no question text and
guard formula cells (`ExportCall.php:64-70`). So: rude or misleading words to the own teacher, and a made-up answer history; no
markup, no other child. When reports ship, a line "as sent by the child's device" under that heading would be honest; P-37 ends it.

## Gates (fresh clone at `441c159`, own dev instances)

All with the graphics launcher (`CHROME=…/chrome-gpu`); nothing needed a second run without it.

| Check | Exit | Note |
|---|---|---|
| `php server/tests/run.php`, run 1, fresh database | 0 | 2,872 ok, "every test file passed" |
| `php server/tests/run.php`, run 2, same database | **1** | `sync/model_test.php` only: N4 (the test, not the product) |
| `python3 server/dev.py check` | 0 | |
| `tools/test_sync.py`, twice | 0, 0 | 71 ok each |
| `tools/test_ledger.py` | 0 | 58 ok, enforcement on |
| `tools/test_account.py`, three times | 0, 0, 0 | 372 ok each; the "Let's wait a minute" failure: N7 |
| `tools/test_teach.py` | 0 | 259 ok |
| `npm run build` | 0 | build 441c159341, 380 files; `dist/snowday/.htaccess:29` sets `Content-Security-Policy` (blocking) |
| `python3 tools/test_release.py --browser` | 0 | "ALL RELEASE CHECKS PASSED"; "game page: no-cache, the policy blocks" |
| `python3 tools/ci/secret_scan.py` | 0 | 0 findings in 1,470 files |
| `node --test tests/*.test.mjs` (extra) | 0 | 253 pass |

My own scripts (`review2/`): `plant.py` 0; `halfout.py` 0; `probes.py teacher clock` 0; `probes.py forge xss` 0;
`shared_device.py s1 s2 s3 s4` 0; `santa.py` 0; `seal.py`: `key`, `replay`, `who`, `tour`, `teacher` ok, `file` FAIL (N1),
`ended` FAIL (N2), `old` FAIL (N3, by design); `rate.py` 1 FAIL (N5, the server's stated design).

Clean-up: both dev instances (`f19s2g` for the gates, `f19s2p` for my scripts) are down and their folders deleted, with
`agent-tmp/f19-secrev2` and `/var/tmp/sd-f19s2`. No process of mine is left.

## What a real Chromebook and a real iPad must still prove

1. Chromebook, signed-out offline in class: the red notice is read by a K-2 child or the teacher, "Try again" works when Wi-Fi is back.
2. "Are you ...?" with real K-1 children: do they tap "Yes" for another child's name? (Two equal buttons, "Yes" first.)
3. Chrome's history and omnibox after a `?join=` link: is the code offered to the next child? (14)
4. On the real site: no request to Google before the Google button is tapped (13); `sd_here` has `Secure` (9); the blocking
   content policy lets Google sign-in, picture login, every game and the teacher page through (7).
5. iPad Safari: storage evicted after seven days without a visit takes the key with the save: what waited there is gone at the
   next sign-in, as before; private mode (no IndexedDB) signs out cleanly offline.
6. The first morning: one class new to the school's address, children typing the code, the teacher having opened the class page first (N5).

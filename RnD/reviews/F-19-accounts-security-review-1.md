# F-19 game-side accounts: security and data-safety review 1

Reviewer: Fable (security). Date: 2026-12-23. Report only: nothing edited, committed or merged.
Reviewed: branch `worktree-agent-ab276a578c1f0f8cf` at `447bcd0`, in one fresh clone with `origin/main` (`a498c37`) merged in
locally. Scope: everything it adds on top of main (`js/core/save.js`, `net.js`, `sync.js`, the hooks in `account.js`,
`account_ui.js`, the small server change to the sync contract, the pet-name list), plus the sign-in screens that reached main
earlier today without a security review (`js/core/account.js`, `js/core/account_ui.js`, `css/account.css`, their callers). The
server was treated as the trust boundary and attacked only through what this client can send.

## Verdict: PASS WITH FIXES

**May accounts be switched on for real children once the must-fixes are done? Yes: with finding 1 fixed, and the two owner
decisions in "Decisions the owner must make" taken knowingly, accounts may be switched on for the January 4 pilot; findings 2 to
8 should be in before the pilot starts, or accepted in writing.**

What held up, in one paragraph: one child cannot become another through this client. The server refuses a queue sent under
another child's sign-in (`409 wrong_account`), a request without the proof, with another child's proof, or from a foreign
origin (`403`); the client never sends one child's waiting events under another's sign-in, never merges a guest save into an
account or the reverse, keeps no token in storage, puts nothing about a child in an address, a console line or
`/client-errors`, and shows every server-supplied name as text. After an ordinary (online) sign-out nothing of the child is left
on the device. Coins, purchases and answers were not lost or doubled in any crash, replay, reorder, two-device or wrong-clock
case I tried, with the two exceptions in findings 5 and 6 (answers, never coins).

## Scripts and how to run them

All in `RnD/harness/phase2/F-19/review1/`, against a dev instance (`SNOWDAY_DEV_NAME=<name> python3 server/dev.py up`, `seed`),
with `F19_ROOT=<the clone>`:

| Script | What it does |
|---|---|
| `forge_http.py` | A signed-in child's console over plain HTTP: other account ids, proofs, origins, made-up coins, purchases, achievements, answers, replays, dates, sizes, sections. `ledger_enforce` off, then on |
| `shared_device.py s1 s2 s3 s4` | Real browser. Child A plays; signs out online / offline / closes the tab / the sign-in runs out; child B sits down. Dumps localStorage, sessionStorage, IndexedDB, caches, cookies, the address and the page's memory at each step |
| `probes.py forge xss teacher again devices clock` | Real browser. Console forging in the game itself; markup in names; an adult's offline sign-out; another child signing in from the "sign in again" card; a sealed purchase after play elsewhere; a clock that was behind |
| `halfout.py` | The tab is closed while "Yes, sign out" is still sending |
| `plant.py` | The next child edits the first child's waiting events with the browser's tools |

A line that starts `FAIL` in these scripts is a finding below; `NOTE` lines are the facts quoted here.

## Findings

Severity: **must** = fix before any real child; **should** = fix before the pilot (January 4) or accept in writing; **small**.

### 1. MUST. "Sign out" with no network leaves the sign-in alive, silently; the teacher page then opens for the next person
- Where: `js/core/account.js:283-293` (`A.signOut`), `:195` (the only place the postponed sign-out is carried out: the start of
  a page), `js/core/account_ui.js:525` (the card's words). `teach/js/*` never reads the `out` mark.
- What happens: when `POST /auth/logout` gets no answer (no network), or any answer other than `not_signed_in` (`slow_down`,
  `maintenance`, a 5xx, a filter's page), the game writes `out: true` in `snowDay.account.v1`, shows the signed-out title, and
  does **not** reload. The server session and its cookie stay good. Nothing tries again until some page of the game is
  *started* afresh while online. The card says only "Not connected. What is not sent yet stays locked on this computer...".
- Reproduce: `probes.py teacher`. A teacher signs out of the game with the relay down; the network comes back; 8 seconds later
  `GET /me` still answers `"role":"teacher"`; opening `/teach/` in that browser shows "My classes ... Test Teacher", signed in.
  (`shared_device.py s2` shows the same for a child: `GET /me` 200 after the offline sign-out, 1 live session at the server.)
- Why it matters: a teacher who tried the game on a classroom computer and pressed "Sign out" during a Wi-Fi drop has left the
  class dashboard open to the next child for up to 2 hours of use: names, question levels (D60, D73), picture-login cards,
  coin gifts, settings. For a child's own session the harm is small (no screen offers it), but the session is also never
  ended at the server if another child signs in on that page first: the `out` mark is then cleared (`account.js:101`).
- A fix must achieve: (a) while `out` is set, the game keeps trying the sign-out by itself (on `online`, on a timer, on
  `visibilitychange`), and reloads when it is done; (b) every page that uses the session, the teacher and owner pages
  included, looks at the mark first and ends the session before doing anything else; (c) when the server could not be told,
  the card says so in plain words to an adult ("You are NOT signed out yet. Reconnect, or close this browser"); (d) a new
  sign-in on the same page still ends the old session. A test: `probes.py teacher` passes.

### 2. SHOULD. "Yes, sign out" is not remembered until the last coins have been sent: a tab closed in that time leaves the child signed in
- Where: `js/core/account.js:284-285`: `await away()` (up to 8 seconds of sending, and it first waits out the 5-second gap
  after the last sync, `js/core/sync.js:677-682`) runs **before** the mark is written and before the server is told.
- Reproduce: `halfout.py`. With a slow server, and also with no hold-up at all when the tab dies 0.15 s after the press: the
  mark still says signed in, and the next page shows "Hi, Zinnia! Play / Not you?".
- A fix must achieve: the wish to sign out is on the device before anything slow starts (for example a `leaving` mark and
  `sd_here` removed at once), and the next start of the page finishes it: seal what is unsent, end the session, show nobody.
  The final send may still run first when the page stays open.

### 3. SHOULD (owner decision). A tab closed without signing out: the next child is that child, for the rest of the session
- Where: by design of P-11 and the server's sessions (a student's sign-in has no end without use: 12 hours, or the class's
  `student_session_days`). `shared_device.py s3`: a new tab, online or with no network at all, says "Hi, Zinnia! ... Play ...
  Not you?"; one press on Play and the next child plays, earns and spends as Zinnia. The same when child A simply walks
  away from a running town.
- Say plainly: this is the largest real shared-device risk, and it is the one a five-year-old will actually hit, above all with
  picture login on shared iPads, where nobody "closes the browser". "Not you?" is there and is read aloud, but it asks the
  wrong child to notice.
- A fix must achieve one of: an end without use for sign-ins on shared devices (for example a picture-login session ends
  after 30 to 45 minutes with no heartbeat; the game already handles "ran out" well: it seals the unsent work and asks again);
  or the title asks "Are you Zinnia?" with two equal buttons before Play after any fresh page start; and never
  `student_session_days` above 1 for a class that uses picture login. This is partly a server setting; it is listed here
  because the client is where it shows.

### 4. SHOULD. The waiting events of a signed-out child can be changed by the next child, and are then sent under the first child's own sign-in
- Where: `js/core/sync.js:617-627` (`seal`), `:645-662` (`settle`), `:735-756` (`open`): what waits after an offline sign-out
  or a sign-in that ran out is plain JSON in IndexedDB `snowDay.sync` (or `snowDay.sealed.<id>`), under the account id, with
  nothing that proves who wrote it.
- Reproduce: `plant.py`. A (9 coins at the server) signs out offline with 2 coins and 4 right answers waiting. The next
  child, signed in as nobody, opens the browser's tools, adds two purchases to A's rows and flips A's answers. A signs in
  again: with `ledger_enforce` off A's balance is **0**, A owns two things A never bought, and the teacher's record has 4
  wrong answers; with `ledger_enforce` on the coins survive (a correctly priced thing A can afford would still be bought) and
  the 4 answers are still wrong. Deleting the rows (or the site's data) loses A's unsent coins: nothing in a browser can stop
  that.
- Needs: the browser's tools on a browser profile that two children share, and A's rows being there. Not possible where each
  child has their own Chromebook login, or where the school has switched the tools off.
- A fix must achieve: A's sign-in sends only what A's own session wrote. For example the server hands each session a key for
  its account (kept in memory only), the seal carries a keyed check over its events and sections, and at the next sign-in
  anything without a good check is not sent (and reported to `/client-errors` as a code). Or accept in writing for the pilot,
  with the two conditions in "Decisions" below.

### 5. SHOULD. A child who comes back to their own queue after 14 days, or after a clock jump, loses the answers and choices that were about to be sent
- Where: `js/core/sync.js:731` calls `settle()` before `S.use(id)` at `:732`, so the guard `s.a === S.account` at `:658` never
  protects the account that is signing in; and `:658` trusts `Date.now()` against the stored `at`.
- Reproduce: `probes.py clock`. The clock is 30 days behind at an offline sign-out and right at the next sign-in (the same as
  really coming back after 30 days, for example after a winter break): the 9 coins arrive, **0 of the 6 answers** do, and the
  unsent choices (look, porch, the skill counts) are gone too.
- Against `server/INTERFACE.md`, "A wrong clock": no event is dropped for its time. Coins are safe either way.
- A fix must achieve: the 14-day clean-up never touches the account being opened (pass its id to `settle`), and a stored `at`
  that lies in the future, or a clock that went backwards, restarts the 14 days instead of ending them.

### 6. SHOULD. Readable question levels, standards and the child's name in the account's save (the builder's "older code, not fixed")
- What is there (`shared_device.py s1`, signed in, after five misses): in `snowDay.acct.<id>`:
  `"pendingRemediation":{"skillId":"m4_mult","grade":4,"standard":"4.CA.1",...}` (`js/core/remediation.js:182-187`,
  `js/core/save.js:233-242`, and written again from the server's copy at `js/core/sync.js:271`); a `teacherAlerts` entry with
  the child's full display name, the skill's name, `"standard":"IN 4.CA.1"`, `"grade":4` and a sentence
  (`remediation.js:86-102`, `save.js:1185-1190`); skill ids as keys of `stats.skills` and `stats.daily` (`m4_mult`; `m0_...`
  says K).
- Judged against D60/D73 and January 4: **not a blocker, but fix the alert and the refresher before the pilot.** Nothing of it
  is shown (the local teacher panel is closed to a signed-in player, `js/core/ui.js:121`; the refresher shows only the skill's
  name), nothing of it is sent (the builder's search of every `/sync` body passes, and mine found no name), and it leaves the device at sign-out. A child needs the
  browser's tools to see it, and with those the "scrambled" codes fall too: `probes.py forge` reads the child's own level back
  from `player.qs` in one line with the game's own `SD.Q.code`. D73 says a child reading the source is not a concern, and this
  is the same child. But D73 also says, word for word, that what is stored in the browser uses the codes and "never an id,
  grade or level word", and the alert is the worst kind of leftover: a full name next to a level, kept for nobody (no screen
  of a signed-in game can show it), and still on a shared device when a tab is closed without signing out.
- The smallest fix: (a) for an account, do not store teacher alerts at all (`addTeacherAlert` returns early when
  `SD.save.account` is set; the server has the answers); (b) store the waiting refresher as its code only (`sync.js:239`
  already makes `token(skillId, grade)`, and `sync.js:271` already finds the way back) and drop `standard`; (c) leave the skill
  ids in `stats` for a later package: codes there would be a larger change and gain little.
- Are the level codes trivially reversible? Yes: FNV-1a of `"<id>:<grade>"`, 126 pairs, table built by the shipped JS;
  `SD.Sync.token` and `SD.Q.code` are public. Given D73's stated goal (traffic and screen, not the source) it does not matter.
- Can a child change their own level, switched-off skills or teacher-set supports? From the console, yes, for a few minutes:
  `probes.py forge` sets levels to 1 and `untimed` on; the game's next check with the server (`A.fit`, within about five minutes) puts
  both back. Offline it lasts until the network returns. The answers sent meanwhile carry the real skill codes, so the teacher
  sees what was asked. Acceptable.

### 7. SHOULD. The game's content policy only reports; with accounts on it must block
- Where: `tools/make_web.py:227` (`Content-Security-Policy-Report-Only` unless `--enforce-csp`), `docs/RELEASE.md:134` ("only
  reports for now"). The dev instance sends no policy for the game page at all, so I could not test it live.
- With sign-ins on this origin, the policy is the backstop if markup ever gets into a page. Today none does (finding list
  below), and `X-Frame-Options: DENY` is set apart from it.
- A fix must achieve: the practice deploy (December 29 to 31) is built with `--enforce-csp`, signed in with Google and with
  pictures, played, and its console read; the pilot release is built the same way. The new files need nothing extra: `net.js`,
  `sync.js`, `account_ui.js` and `pet_names.js` are same-origin scripts, no inline script, no `eval`.

### 8. SHOULD (owner decision, no code). Coins in "shadow mode": what a child with the console gets today
- Today (`ledger_enforce` off, the default; `wallet_authority` is not read by `sync.js` at all: it always shows the server's
  balance plus what is unsent, `sync.js:306`):
  - Editing the stored save mints nothing: 99999 coins written into `snowDay.acct.<id>` are 12 again after the next sync
    (`probes.py forge`). (A thing added to `owned` there stays usable on that one device: finding 10.)
  - **One line in the console mints for good:** `SD.save.addCoins(100000)` became 100,012 coins at the server in one sync
    (201 ledger rows, 200 rows on the owner's list of unlikely events, none refused). Over HTTP: 200 events of 500 in one
    request were all `ok` (`forge_http.py`). The ceilings are the event's 500, 2000 events a day and the wallet's 1,000,000.
  - Any item for nothing: the dearest thing (900), a prize and a locked thing were all taken at price 0 by a child with 0
    coins. All 25 once-for-good keys (every achievement and its 5 prize items) were taken without playing. 50 made-up right
    answers with made-up words went into the teacher's record. A game with a score of 2,000,000,000 was taken.
  - Because the game takes the server's number as the truth, these coins are real on every device until the pilot reset (D80).
- With `ledger_enforce` on: the made-up coins and the price-0 and prize purchases are refused; plausible amounts still count up
  to 1000 a day; **achievements, their prizes, answers and scores are still taken in any mode** (the server cannot know).
- What must be true before the pilot, one of:
  (a) the owner accepts it for the pilot, knowing the above, with: the browser's tools switched off for students by the
  school's device policy (to be confirmed for the pilot classes), the owner's list of unlikely events read each school day,
  coins buying nothing that touches another child, and children told the pilot is reset (D80); or
  (b) `ledger_enforce` is switched on, **after** the practice site has shown that an honest session of every one of the nine
  games, the town finds, Santa and the weekly bonus produces no flag. That proof exists today for one game only
  (`tools/test_sync.py`, the cocoa round). It matters because the game shows the server's number: a wrong refusal takes real
  coins off a child's screen.
- Either way: made-up answers reach the teacher's reports. A later package that pays, ranks or gives anything for answers or
  achievements must not trust them as they are.

### 9. SMALL. The 12-hour marker cookie is not removed at sign-out and has no `Secure`
`js/core/account.js:49`. `sd_here=1` is still there after an online sign-out (`shared_device.py s1`). It says nothing by
itself (`fromMemory` also needs the mark's `id`), so no harm today. Remove it in `nobody()` and add `; Secure` on https.

### 10. SMALL. A thing written into `owned` in the stored save stays usable on that device
`js/core/sync.js:310` adds the server's inventory to the local list and never takes away what only the device has (unless the
owner reset the account). `probes.py forge`: a reindeer the server does not know stays in the game after the sync. One device,
one child, nothing sent. When the queue is readable, make the list the server's plus what is still waiting.

### 11. SMALL. The answers' words are whatever the device says
`q`, `choices` and `right` are stored as sent (`forge_http.py`: `<img src=x onerror=alert(1)> your teacher is silly` is in
`answer_details`). `server/INTERFACE.md` says nothing a child makes up is stored; for these three texts that holds only for an
honest game. The teacher page does not show them yet and builds its pages without `innerHTML` (0 uses in `teach/js`), so no
markup can run today. The package that shows answers must keep it that way, and may want to show only questions the
server can match to its bank.

### 12. SMALL. A browser without IndexedDB keeps a signed-out child's unsent answers with no end
`js/core/sync.js:646`: `settle()` returns at once without a store, so the 14 days never apply to `snowDay.sealed.<id>`. No
name is in it. Give that text the same 14 days.

### 13. SMALL. Google's script is fetched for every signed-out visitor
`js/core/account_ui.js:572` draws Google's button on the signed-out title at once, so every child who opens the page, a guest
or a picture-login child too, makes a request to `accounts.google.com` (address, browser, the site's name). It is the one
third party of the live site and is expected by D89/D104; drawing it after a tap on the game's own button would keep it away
from children who never use Google. (The raw repository's `index.html:373` also names cdnjs for three.js; `tools/make_web.py:278`
takes that out of every release, so the live site does not.)

### 14. SMALL. A class code from a `?join=` link may stay in the browser's own history
`js/core/account.js:36-43` takes it out of the address bar at once, which is right. Whether Chrome's history list still has the
first address is for the real Chromebook to show. A code alone opens nothing but the class's name, and with picture login the
list of first names (by design, D89/D94).

## What I tried, by the six questions

**1. The shared Chromebook.** What B can see, use or send of A:

| A did | Left on the device | On B's screen | Sent as B |
|---|---|---|---|
| Signed out online | `snowDay.account.v1` = `{"on":1}`, the device's sound file, the sync timer, the guests' file; IndexedDB empty; cookie `sd_here=1`. No name, id, question, skill | The guests' title | Nothing of A (`s1`) |
| Signed out offline, or the sign-in ran out and the title was reached | The above, plus in IndexedDB, under A's account id and **no name**: unsent coin amounts, purchases, plays, and for each unsent answer the question's words, choices and picks; unsent choices (look, porch, counts by code). 14 days, coins and purchases until sent | The guests' title. No screen shows any of it | Nothing: the client reads only the open account's rows, and the server refuses (`409`) (`s2`, `s4`, `probes.py again`) |
| Closed the tab, or walked away | Everything: the whole save with name, coins, look, levels | **"Hi, Zinnia! Play"** | B plays as A (finding 3) |
| The sign-in ran out while the tab was closed, then no network | The whole save, until the game next reaches the server | Guests' title: an ended sign-in is never offered offline (`s4`) | Nothing |

- Is the sealed remainder acceptable on a classroom device? Yes for reading: no name, nothing on any screen, 14 days. Not yet
  for writing: finding 4. The older "put-away player" of P-11 (a nameless player kept among the guests) is gone: F-19 removes
  the save and keeps only what the server does not have.
- Guest saves: never merged into an account, never sent (no `/sync` body held the guest's id or name), untouched by sign-in and
  sign-out; no alert, setting or name of A reached the guests' file or B's file (`s1`, `s2`).
- B signing in over A's still-running town from the "sign in again" card: coins paid during the switch went to nobody of B's;
  A lost nothing (`probes.py again`).
- Picture login: `account_ui.js` writes nothing to any storage (0 uses); names and picked pictures live only in the open card.
  Class codes are typed on the game's own pad, so no autofill; the sign-in address never changes.
- Google on a shared browser profile: Google's own chooser will offer the last child's account. `disableAutoSelect()` is
  called at sign-out; the rest is Google's and is one more reason for each child's own Chromebook login.

**2. Becoming someone else, forging.** Another account id: `409`, nothing stored. No proof, another's proof, a foreign
`Origin`: `403`. An account in the address of `GET /me/save` or `/me/config`: ignored. A class the child is not in: `/sync` has
no class field; the class is the server's. Replayed, reversed, doubled in one batch, the same id in capitals: counted once.
Two different events under one id: the first counts. Dated a year back, a year ahead, 1970: taken with a note, never refused.
Amounts below 1, above 500, fractions, text: refused. Over 256 KB, 201 events: `413`. One answer over 2048 bytes: refused
alone. Sections with markup, a `grade`, a skill id, a level, a made-up name: `bad_section` / `unknown_section`, and nothing of it
comes back in `GET /me/save`. Coins, items, achievements, answers: finding 8.

**3. Losing or duplicating.** I read the builder's node tests (`tests/sync_queue.test.mjs`, `tests/save_account.test.mjs`) and the seven browser parts of `tools/test_sync.py`, and tried what they skip: another
child signing in mid-town; a sealed purchase after the coins were spent on a second computer (both sides agree, balance 0,
both things owned, flagged `cannot_afford`: nobody is charged twice and nothing goes negative); a clock a month off at sign-out
(finding 5); the tab killed during sign-out (finding 2, no coin lost); the next child editing the queue (finding 4). Not lost
or doubled in any of them: coins and purchases. Lost: answers and choices in finding 5; anything unsent if somebody clears the
site's data, which no browser game can prevent. The 6,000 cap against 2,000 a day, a full storage, no IndexedDB and a hanging
server at sign-out are covered by the builder's tests, which pass (below); I found no gap in them by reading.
Safari: storage that the browser clears after days without a visit takes unsent events with it; only a child who played
offline and never came back online in between is touched. To be shown on a real iPad.

**4. Injection and leakage.** Names, class names, notices, pet names, messages: every one goes in as text
(`textContent`, or `esc`) in `account_ui.js`; `probes.py xss` signs in a child whose server name is `<svg onload=1>`, puts the
same into a tampered save's player name and an old typed pet name, and walks the title, the town and its menus: no element was
made from it, and the title reads `Hi, <svg!`. Requests: constant paths, bodies only, `credentials: same-origin`,
`cache: no-store`; the session cookie is `HttpOnly; SameSite=Lax` (`__Host-` and `Secure` on https: for the practice site to
show); the proof lives in memory only; `/client-errors` got nothing in any run and can carry only codes (`net.js:49-52`).
Google sign-in is Google's own button with a nonce, no redirect address of ours; outside links open with `rel="noopener"`.

**5. Readable levels on the device.** Finding 6.

**6. Gates.** All run in the clone with `origin/main` merged, graphics launcher on.

| Check | Exit |
|---|---|
| node tests (`node --test tests/*.test.mjs`) | 0 |
| `php server/tests/run.php` | 0 |
| `python3 server/dev.py check` | 0 |
| `tools/test_sync.py` | 0 |
| `tools/test_account.py` | 0 |
| `npm run verify` | 0 |
| secret scan (`tools/ci/secret_scan.py`) | 0 |

Details: the PHP run ended "every test file passed"; `tools/test_sync.py` 62 checks and `tools/test_account.py` 333 checks, no FAIL; the secret
scan read 1415 files, 0 findings; `npm run verify` "ok all". The dev instance was taken down and its folders deleted afterwards.
My own scripts end non-zero where a finding is shown: `shared_device.py` 0 failures, `forge_http.py` 0, `probes.py` 2 (findings 1
and 5), `halfout.py` 2 (finding 2), `plant.py` 1 (finding 4).

## Decisions the owner must make (no code)

1. Coins in the pilot: accept that a child with the browser's tools can mint coins and things (finding 8, option a), or
   switch `ledger_enforce` on after the proof in option b.
2. Shared devices: are the pilot's Chromebooks one login per child, with the browser's tools off for students? If any class
   shares one browser profile (iPads, a shared login), findings 3 and 4 move up to "before that class starts".

## What a real Chromebook and a real iPad must still prove

1. Managed Chromebook, student login: the browser's tools are really off (Ctrl+Shift+I, `view-source:`, `chrome://inspect`),
   and each child has their own ChromeOS profile.
2. Chromebook: close the lid during "Yes, sign out", open it as the next child: who is on the title? Also with the Wi-Fi off.
3. Chromebook with "continue where you left off": after a restart, is the 12-hour sign-in back, and does the title say so?
4. Chromebook: after a `?join=` link, does the class code show in History or in the address bar's suggestions?
5. Practice site over https: the cookie is `__Host-sd; Secure; HttpOnly; SameSite=Lax`; the content policy blocks (finding 7)
   and the console is clean through Google sign-in, picture login, a game, the shop and sign-out.
6. Google sign-in with one real student account: the window opens under the school's rules, FedCM or popup, and after
   "Not you?" Google does not sign the same child in again by itself.
7. iPad Safari: picture login end to end; the tab left in the background for an hour, then the next child; storage after
   seven days without a visit (unsent events of an offline session); private browsing (no IndexedDB: the 2,000 fallback).
8. Both: Wi-Fi off in the middle of a game, play 10 minutes, sign out, Wi-Fi on, sign in: coins and answers arrive once.
9. Both: the clock set a day ahead and a month back while events wait: coins arrive (and, after finding 5, answers).

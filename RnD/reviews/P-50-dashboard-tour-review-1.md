# P-50 Guided tour of the dashboard: review 1

Branch `worktree-agent-a5ca4169fed5f1a4c`, commit `32f8abc`, compared with `main` at `f930093`. Reviewed 12-23 in a fresh clone.

## Verdict: PASS WITH FIXES

The tour is solid. All 36 teacher and 24 parent steps point at the right control. At 1366x768, 768 and 390 wide every lit control is
fully visible and never under the card. Nothing from the sample class reached the server. One owner decision is not met (finding 1).
The other findings are smaller: two sentences that are wrong or contradict each other, one privacy side effect, and small screens / 200% zoom.

## Must fix before the pilot

**1. The tour does not start by itself on the first visit.** `teach/js/classes.js:28-33` (`Offer`).
D90 says it "starts by itself on a teacher's or parent's first visit, can be skipped", and the owner's words are "It should show them the first time".
- See it: sign in as a new teacher or parent and open `/teach/`. After 3 seconds there is no tour, only a strip: "New here? ... Not now / Show me around".
- The strip exists only on "My classes" (not on `#/new`). A waiting adult gets no offer at all, only a plain "Tour" button between "Try the game" and "Sign out".
- `tools/test_tour.py` (`seen`) locks this in: "without standing in the way".
- A fix should: open the first card by itself on the first visit, once per account, with an obvious way out. Or the owner agrees to the strip and D90 is changed. The strip is a defensible design, but it is the owner's call.

## Should fix

**2. "Show names" inside the tour uncovers the REAL names afterwards.** `teach/js/state.js:91` (`remember`), used by the tour too.
- Reproduce: on the real page press "Hide names". Open Tour, look around the sample class, press "Names hidden" to show the made-up names, press "Leave the tour".
  The real dashboard is now un-hidden (`localStorage` went from `hide:true` to `hide:false`). On a projector, opening a class then shows real names.
- It also breaks the promise "Nothing here is saved". The other direction (hiding in the tour) carries over too, but is harmless.
- A fix should: keep the hide choice made in the tour inside the tour, and leave the real one as it was.

**3. Two steps contradict each other about projecting the student list.** `teach/tour/steps.js:52` and `:64`.
Chapter 4, step 8 says "so the list is fine on the board". Chapter 6, step 1 says "Press this before you project a page with your list on it".
A teacher who stops after chapter 4 has been told to project real names.
- A fix should: say in step 52 only that the mark does not give away which settings, and point to "Hide names" before projecting.

**4. "Grade Level affects the player's appearance, and nothing else" is not true.** `teach/tour/steps.js:47` (teacher and parent).
The tour's own Coins step (`:58`) says "Automatic follows the Grade Level", and so does the settings page (`teach/js/words.js`, `currencyMode`).
With the default setting, changing a child's Grade Level can change how their coins are written.
- A fix should: say it is about looks (and how coins are written), and that it does not change the questions.

**5. "Skip for now" leaves the whole tour; there is no way to skip a chapter.** `teach/tour/engine.js:107`.
The button reloads to "My classes". To go on with the next chapter a teacher must find Tour, then press Start on that chapter ("Go on" returns to the one just skipped).
- A fix should: have two clear choices on a card, for example "Skip chapter" and "Leave the tour".

**6. The tour never says how a child uses a picture card.** `teach/tour/steps.js:26, 39-42`.
The class code step says "Students go to the game, sign in, and type it once", which is the Google way only. The cards steps cover the list and printing, but not what the child does:
open the game, type the class code, pick their name, tap their pictures. That is what a pilot teacher must explain to children on January 4.
- For parents: "Your child opens the game, signs in" does not say that a Google account is needed. A parent's class starts as Google only, and in my test
  a parent outside an approved school was refused when adding a picture-card child (`school_not_open`). The tour should say what a child needs.
- A fix should: add one sentence to each.

**7. The "help" chapter has no help.** `teach/tour/steps.js:63-66`.
Its steps are Hide names, archiving, and the menu. It does not say whom to ask when something goes wrong or where the privacy page is.
The signed-in dashboard has no help or privacy link either (the privacy link appears only at sign-up), so this needs a decision and a real control to point at.
- A fix should: name one place for help and one for privacy, or drop "help" from the chapter title until there is one.

**8. At 200% zoom and on short windows the card covers what it explains.** `teach/tour/engine.js:113-126` (`place`, last fallback).
- 200% zoom on a 1366x768 screen (683x384): 8 of 36 teacher steps and 5 of 24 parent steps. Example: the class code step hides the code itself.
  On "Show big" the lit code is entirely off the screen (bottom edge at -4).
- 1366x640, 1366x600 and 1024x600: "Paste your class list" is partly under the card (fine at 680 and taller). A Chromebook window with its bars is about this tall.
- 320 wide: 7 steps; in two of them ("Print the cards", "Change a name") the light falls on the yellow Sample strip because the control is behind it.
- Next, Back and Skip stay reachable in all of these. `tools/test_tour.py` tests only 1366x768 and 390x844, so it does not see this.
- A fix should: keep the lit control readable (smaller card, or cover only an empty part of it), allow for the sticky strip, and add one short and one zoomed size to the test.

**9. Unsaved class settings are lost without a word when the tour starts.** `teach/tour/home.js:10-13` (`location.assign`).
- Reproduce: change "Questions in a break" on a real class, do not press "Set all", press Tour, Start, then leave. The change is gone.
  Moving around inside the dashboard keeps such changes; the tour is a new page load.
- A fix should: warn first, or keep the draft.

**10. Refresh in the middle of a chapter loses the place.** `teach/tour/engine.js:170-171`.
The comment says a reload "shows the list of chapters". It really shows the sample class page with a small bar "Look around / Chapters / Leave the tour", and no card.
The browser's Back after leaving does the same. Nothing is harmed, but a teacher will think the tour broke.
- A fix should: show the chapter list, or the same chapter again.

## Small

**11. Class list step is not true below 1180 px wide.** `steps.js:17`: "A number beside a class means that students are waiting". There the list is a drop-down, and its entries have no number (`shell.js`, `.jump`).

**12. Screen reader text runs together.** `engine.js:26` (`nameOf`) reads `textContent`: "Grade 3 · Room 12Sample class8 studentsSAM-PLE", "Grade12345Everyone starts here".
On "Change a name, move, take out" the name is empty, so the whole sentence (what is lit, arrow keys, Escape) is missing.

**13. The Undo step can light a greyed-out button.** `steps.js:61`. Whoever presses Next instead of "Set all" sees a disabled Undo. Also "shows up after each change" is too strong: a new class code has no undo.

**14. The tour keeps the processor busy while nothing moves.** `engine.js:131-143` (`frame`) measures on every frame. With the processor slowed 4x and the graphics launcher:
109 ms of work per second standing still, against 0.6 ms on the same dashboard without the tour. Checking a few times a second, or on scroll and resize, would do.

**15. Data list line A9 leaves out one stored fact.** `legal/data-list.html` A9 says "which chapters were finished, and when". The table also keeps a row `offered` with a time, for people who finished nothing.
Add "that the tour was offered".

**16. Focus after leaving goes to the top of the page** (`BODY`), because leaving loads the page again. Moving it to the main heading would be kinder to keyboard users.

**17. Wording.** "Under your name you can ..." (`steps.js:20`): on a phone there is only an icon. "The buttons beside it show ... whom you took out" (`:34`): that button is not there until somebody was taken out, and the sample has nobody.
With "Hide names" on, the step "press the student's name" shows "Student 1".

**18. Little room left.** "My classes" now loads 58,904 of the 60,000 bytes allowed. The next package that adds to it will hit the limit.

## What a first-time teacher sees

- **Length, measured** at 1366x768 with 170 words a minute plus 5 seconds a step and real page changes: teacher **9.7 minutes**, parent **6.5 minutes**. "About 9" and "about 6" are honest, and both are inside 5-10.
  Waiting for pages was 15 s and 10 s of that. I found no padding worth cutting.
- Covered well: making a class, the code, Show big, pasting a list, printing cards, question levels, class settings, Set all, Undo, Hide names.
- Back works within a chapter; the first card of a chapter has no Back. Replay is in the side menu ("Tour") and in the menu under the name. Below 1180 px it is only in that menu.
- Leaving half-way: finished chapters keep their tick, and "Go on" starts the first unfinished chapter from its beginning. Sensible.
- Parents: no projector, picture-card or archive steps, and "your child" wording. The pages behind still say "students" and "for teachers" (older than this package).
- A waiting adult: can take the whole tour, gets one extra first card about the wait in the right words, and returns to the waiting page. Approved meanwhile: leaving leads to the real dashboard.

## Security and privacy

- **Requests.** Five full walks (teacher at 3 widths, parent at 2): the only API calls were `GET /bootstrap`, `GET /me`, `GET /me/tour`, `PUT /me/tour` and the test sign-in. No other host.
- **Real class from inside the tour.** With a real class's id: change settings, rename and delete all answered `not_found` from the page's memory; teacher code and approval calls answered `sample`. None was sent, and the class was unchanged.
  A real class address typed into the tour is pulled back to the sample. A draft made in the sample does not reach the real settings page.
- **Address `?tour=`.** Signed out: the normal sign-in page. Student: the "Hi there" page, tour dropped. Empty, script-like, `__proto__`, 3,000 characters, together with `backend=sample`: the chapter list or a sample page, no errors.
- **Sign-in ended mid-tour:** the "Please sign in again" window appears over a covered page.
- **`/me/tour`.** Student 403, signed out 401 (server test). 413 for an oversize body. 422 for unknown chapters, `offered` by name, wrong types and any `user_id` or `id`. 403 from another origin. `?user_id=` is ignored and `/me/tour/1` is 404.
- **Table.** Only `user_id`, `chapter`, `seen_at`; removed with the account. Only finding 15 differs from A9.
- **Sample names** are plant and animal words with an initial, codes hold letters no real code has, and there is no address or school domain in the sample.

## QA

- Keyboard: Tab stays in the card (and the lit control on "Try it" steps), arrows and Escape work, 60 fast arrow presses and quick back-and-forth caused no fault.
- Reduced motion: the glow runs once in 0.01 ms, so it is still.
- Open and leave 20 times: 41 listeners after the first round, 41 after the twentieth; memory steady at about 1.6 MB; one row in the table; no console errors.
- Slow network (600 ms delay, 50 KB/s, no cache): first card after 9.2 s with "Loading…" shown, later steps up to 2.2 s. With the network cut, steps whose page part was not loaded yet show the card in the middle with nothing lit, and the tour goes on.
- Renaming `data-tour="undo"` in a copy: `test_tour.py walk` exits 1 and says "“Changed your mind?”: the control “undo” is gone" for both roles and both sizes. Clear. Restored.
- Lazy loading confirmed. First load of "My classes": 57,616 bytes on main, 58,904 here: **+1,288**, as the builder said.

## Commands and exit codes

| Command | Exit |
|---|---|
| `php server/tests/run.php` | 0 |
| `python3 tools/test_tour.py`, twice | 0, 0 (105 checks each) |
| `python3 tools/test_teach.py` | 0 |
| `python3 tools/test_pictures.py` | 1 here and 1 on main: the same two checks ("Picture card not available yet for this student", "in the window too") |
| `python3 server/dev.py check` | 0 |
| `npm run verify` | 0 (a first try gave 127 because `npm` was not on my path) |
| `python3 tools/ci/secret_scan.py` | 0 |
| `python3 legal/check_legal.py server/migrations/*.sql` | 0 |

All browser runs used the graphics launcher. Not checked: a real screen reader, a real Chromebook, Firefox or Safari.

Screenshots of every step at each width, the 200% and short windows and the edge cases:
`/run/media/superinodez/SSD1/snow-day/snow-day/.claude/worktrees/agent-a5ca4169fed5f1a4c/shots/review/P-50-review/`

# P-16 owner page: review 1 (Opus, 2026-12-23): PASS WITH FIXES

Branch reviewed: `worktree-agent-a72307d756fad6cc6` (page builder `a72307d756fad6cc6`). Merges cleanly into `main`;
on the merge `test_owner` 197/197, `test_teach` 242/242. Server calls the fixes need: `plan/P-16-owner-server-contract.md`
(server builder `aaa30762138d64a95`, started 12-23).

## Must fix
1. **Teacher lock-out with no warning** (`owner-school.js:56-65`). A student rule for the owner's own ending saved
   silently; the next new teacher there became a student. `dangers()` ignores the owner and reads only the newest 50
   accounts (55 students hid a teacher). It also warns wrongly for "Only numbers". Fix: use the server's overlap
   answer (contract section 4); always ask "Do teachers use this ending too?"
2. **Failed rule edit.** With the connection lost after the delete, no rule remains; after Cancel the list still shows
   the old rule, even once online. Fix: use the one-step server edit (`PATCH`), and never show a rule that is gone.
3. **Wording (the owner did not understand "student rule is missing").**
   - Banner: "Students can't sign in yet. Tell Snow Day which email addresses belong to your students."
     [Add student addresses]
   - Empty state, two questions: "What comes after the @ in your students' school email? (example:
     student.myschool.org)" / "New people with this ending become students."; "…for your teachers and staff?" /
     "They become teachers without waiting for you."
   - D88 needs: the new outcome, exact school domain, a "Joined automatically" list with Pause, student-overlap check.
   - Menu: "School emails". Replace "rule" throughout; "scrambled fingerprint" → "scrambled form"; hide "regular
     expression" and "Order"; the accounts-off page must not show `flags.php`.
   - Parents: "switched on from Site settings" is untrue today; once the server job lands it becomes a real switch
     (`parent_approval`), so wire the switch instead of the sentence.
4. **Confirm dialogs** (Pause, Take back, Sign out, Role; "It's a student" by reading) omit the email and role.

## Should fix
5. 500 people / anyone / 90 days teacher code: only a mild hint. Warn clearly.
6. Counting fetched 9 pages (112 KB, 300+ people's records), again after every approval; shows "300+" but "0+ signed
   in today". Use `GET /owner/summary`.
7. Planted faults: an email in the address bar was MISSED; a teacher-visible owner link was MISSED (both suites); a
   used code shown on return was caught, kept only in memory was missed. Add address-bar and link checks to the tests.
8. "Needs you" is 76 KB raw (31 gzip): lazy-load the sign-in-again dialog and the numbers (target under 60 KB).
9. (Orchestrator) Test addresses in screenshots and seeds must be obviously fake (`*.example`). The copy/paste email
   text already uses the page's own origin: keep that.

## Held up well
Pending actions ran at most once and never under a teacher; Back, failed sign-in and reload were safe; denied adults
can be found and approved later; privacy, idle cover, hostile text, keyboard and layouts held (about 35 screenshots).

## Not tested
Real Google sign-in; screen reader.

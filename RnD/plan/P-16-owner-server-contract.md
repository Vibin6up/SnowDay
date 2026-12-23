# P-16 owner page: server calls still to build (contract)

Written by the orchestrator on 2026-12-23 from the owner-page builder's requests, the page review, and decisions
D79, D87 and D88. The server builder implements this; the page builder codes against it. If the server builder must
deviate, it says so in its final report and updates this file in its branch (`RnD/plan/` copy).

All routes are under `/api/v1`, owner role only. Reads use the `owner` guard; every change uses `owner!`
(Google sign-in in the last 10 minutes), is written to the audit log, and follows the existing error shape.
No route returns a student's email address (D32). Adult addresses are shown only where today's owner routes
already show them.

## 1. Site switches: `GET /owner/flags`, `PUT /owner/flags`
Add to what exists (`student_signup: pilot|open`, …):
- `parent_approval`: `on|off` (NEEDED FOR THE PILOT, D79: parents are in it).
- `earn_rate`: number, bounds checked on the server (suggest 0.5 to 2.0, step 0.05).
- `teacher_gift_week`, `student_gift_week`: whole numbers, bounds checked on the server.
`GET` returns every switch with its current value AND its allowed values or bounds, so the page never hard-codes them.
`PUT` takes any subset; unknown keys and out-of-range values are refused with a field-level error.

## 2. Counts: `GET /owner/summary`
One cheap call (indexed counts only, no row lists) for the home screen:
`{ people: {students, teachers, parents, waiting, paused}, signed_in_today: {students, adults}, classes: {active,
archived}, codes: {unused, used, refused_last_7_days}, as_of }`. Exact names are the builder's choice; keep them plain.

## 3. Refused teacher codes: `GET /owner/teacher-codes/refused`
The most recent refused tries (wrong, used, expired or revoked code), newest first, capped at 50: when, which reason,
which adult account (uid and display name as other owner routes show them), never the code that was typed if it was
not a real code.

## 4. School email endings (called "domain rules" in code, never on the page)
- `PATCH /owner/domain-rules/{rule}`: change a rule's ending or outcome in ONE step (one transaction), so a lost
  connection can never leave the owner with no rule.
- **Overlap check on create and edit of a STUDENT ending** (page review, must-fix 1): the server counts existing
  accounts whose address has that ending, separately for owner, teachers, parents and waiting adults, over ALL
  accounts (not the newest 50). If any exist, or the ending is the owner's own, it answers `409` with those counts and
  a machine-readable reason unless the request carries `confirm: true`. The page then asks "Do teachers use this
  ending too?" in plain words. The owner's own account is never turned into a student by any rule.
- **Generic student rule widened (D87):** a Google-vouched (Workspace) domain that CONTAINS `student` (so also
  `students`) anywhere means student. Never for consumer mail domains (gmail.com etc.). No school's domain in code.
  Tests: `students-school.example`, `k12student.school.example`, `student.school.example`, and non-matches
  (`school.example`, a consumer domain with "student" in the local part only).
- **Staff endings that approve teachers automatically (D88):** a new outcome, entered by the owner, for an EXACT
  domain (no sub-domain matching, no wildcard, no pattern). A first-time adult from that domain who says they are a
  teacher is approved at once, without a code and without waiting. Rules:
  - student endings win over staff endings when both could match;
  - Workspace (Google-vouched `hd`) domains only; consumer mail domains are refused when the rule is created;
  - every automatic approval is written to the audit log with the rule that caused it;
  - `GET /owner/auto-joined` lists adults approved this way (newest first, paged) so the page can show
    "Joined automatically" with a Pause button (pause = the existing account suspend call);
  - removing the staff ending does not un-approve people already in; it only stops new ones;
  - a parent is NOT auto-approved by a staff ending unless they pick "teacher" (parents keep the `parent_approval`
    path).
- `GET /owner/domain-rules` returns, per rule, the outcome in plain machine words the page can map to its two
  questions (students / teachers and staff), plus counts of accounts it has matched.

## 5. Small fixes in the same job
- `server/dev-router.php`: serve `/teach/owner/` and `/legal/*` locally.
- `tools/make_web.py`: ship `teach/` (and `legal/` if present) in the web build.
- Accept old time-zone names (aliases such as `US/Eastern`) wherever a class time zone is validated.
- The focus-limit message says "ELA skills", not "reading skills" (D76).
- The "accounts are off" answer must not name a server script (`flags.php`) in text a browser can show.

## 6. Not in this job
The safety gate (`server/gate/…`, P-15) is being changed by another builder: do NOT edit it. List the gate
expectation rows your new routes need in your final report.

## 7. As built (server builder, 2026-12-23)
`server/INTERFACE.md` between the P-16 marks has every field. What differs from the text above, or goes further:
- The outcome for D88 is the word `staff_approved`; `staff` stays "asked, and waits". Both are refused for public mail.
- The `409` codes are `ending_in_use` (student ending) and, added here, `students_use_ending`: a `staff_approved` ending that
  existing students use also needs `confirm: true`, because a new child there could answer "teacher".
- The counts come in `error.fields`: `owner, teachers, parents, waiting, denied, students`. `denied` is an addition.
- An ending that contains `student`, or an `xn--` one, cannot be `staff_approved`.
- A student rule that matches only through the Workspace name also beats a staff ending. So with a student rule for
  `school.example`, staff at `staff.school.example` need a rule with a pattern or a role set beforehand.
- A new Google account on an address that already belongs to a student, or to a paused, closed or denied account, waits.
  The clean-up keeps a denied account while its ending is `staff_approved`.
- Adults already waiting when a staff ending is made go on waiting.
- `GET /owner/flags` now says `"on"/"off"` for `parent_approval` (it was true/false) and gives `earn_rate` as a factor.
- The server's "accounts are off" answer never named a script. The words are in the page: `teach/js/owner-main.js`, `owner-site.js`.
- `tools/make_web.py` leaves out `it-sheet.html`, `school-letter-optional.html` and `data-columns.csv` of `legal/`.

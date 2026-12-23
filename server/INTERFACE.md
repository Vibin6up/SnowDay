# The Snow Day interface

The game and the dashboard reach accounts, saves and reports **only** through these calls (decision D61). The server
answers them today. A local database can answer the same calls in the offline edition, so nothing above this line may
know which one it is talking to. P-03 owns this file from now on: add each call here when it is built.

## Shape of a back end
One function: `send({ method, path, body })` resolves to `{ status, body }`. It rejects only when no answer came at all.

| Caller | Its one adapter file | Back ends |
|---|---|---|
| Dashboard | `teach/js/backend.js` | `teach/js/backends/http.js` (server), `sample.js` (made-up data) |
| Game | `js/core/net.js` (`SD.Net`), built by P-09 | the server; later a local one |

Screens call named functions of the adapter, such as `api.health()`. They never call `fetch` and never build a path.

## Rules for every call
- Paths start at `/api/v1`. JSON in and out, UTF-8. Times are unix milliseconds. Ids are the public ids.
- Every reply is `Cache-Control: no-store`. The dashboard has no server-made pages: static files plus these calls.
- One error shape: `{"error": {"code": "class_full", "message": "This class is full.", "retry_after": 30, "fields": {}}}`.
  `message` is plain English that a child may read. `retry_after` and `fields` are optional.
- Codes any call may give, with their status: `bad_request` 400 (not JSON, or not a JSON object), `not_signed_in` 401,
  `forbidden` 403, `sign_in_again` 403 (the owner must sign in afresh first), `not_found` 404 (also a known address with the
  wrong method, and anything that is not yours to see), `too_large` 413, `invalid` 422 (`fields` says what is wrong with
  each), `slow_down` 429, `server_error` 500, `maintenance` 503 (also when the database is away), `accounts_off` 503.
  Codes of one call only are listed with that call.
- A call that changes something is POST, PUT, PATCH or DELETE with a JSON object as its body (`{}` when there is nothing to
  say) and `Content-Type: application/json`. Over the web it must come from the site's own pages, and after sign-in it
  carries `X-SD-CSRF`, the `csrf` value of the last sign-in reply or `GET /me`. A body is 256 KB at most, less where a call says so.
- Optional: `X-SD-Build`, the version of the game or dashboard, for the log. Every web reply has an `X-Request-Id` to find it
  there.
- Being signed out, switched off, broken or slow never stops the game: any answer but a good one means "play as today".

The calls that need no sign-in are also written as data in `server/tests/contract.json`. Every back end must pass it.

## Calls
| Call | Sign-in | Send | Reply |
|---|---|---|---|
| `GET /health` | none | | `200 {ok, db, migration, cron_age_s}`; the same shape with `ok: false` and `503` when the database is down or a nightly job is over 26 hours late. `cron_age_s` is null until a job has run |
| `GET /bootstrap` | none | | `{accounts_mode: "off"/"optional"/"required", google_client_id, guest_play, picture_login, min_build, server_time, flags: {allow_classless_students, answers_upload, wallet_authority: "device"/"shadow"/"server", neighborhoods: "off"/"saved"/"live", mp_snowball}}`. The rest are true/false; `google_client_id` and `min_build` may be null. No good answer within 4 seconds means `off` |
| `POST /client-errors` | none | `{build, message, stack?, device?}`, 16 KB at most | `204`. `device` is the random id the game made for this browser; 60 reports a day each. Without it, 200 a day for the whole network. Send no names |
| `POST /auth/nonce` | none | `{}` | `{nonce}` and a cookie, good for 5 minutes and one sign-in. Ask for a new one each time Google's button is drawn |
| `POST /auth/google` | none | `{credential, keep?}`: what Google's button gave back; `keep: true` = "Keep me signed in on this computer" (teachers and parents only) | `{state: "signed_in", me}`, `me` as in `GET /me`; or `{state: "needs_role", display_name, answers, csrf, expires_at}`. Errors below |
| `POST /auth/role` | role question open | `{answer, adult?, consent_version?}`. `answer` is one of `answers`. Teacher and parent need `adult: true` and the number of the terms they accepted | `{state: "signed_in", me}`. `domain_blocked` when "no" is closed during the pilot |
| `POST /auth/cancel` | role question open | `{}` | `204`; everything about the person is removed |
| `POST /auth/logout` | any | `{}` | `204`. The page then also calls Google's `disableAutoSelect()` |
| `POST /auth/logout-all` | any | `{}` | `204`; ends the sessions on every device |
| `GET /me` | any | | `{user: {id, role, approval, display_name, needs_code, email?}, notice, class: {id, name} or null, csrf, session: {expires_at, idle_expires_at, elevated_until}, flags}` |
| `POST /me/class/join` | any | `{code, confirm_move?, i_am_student?}`; `confirm_move` is the token of the question | `200 {state: "joined", class: {id, name, room_number}, config_rev, needs_house}` or `202 {state: "waiting", class}`. See "Classes" |
| `POST /me/class/look` | any | `{code, i_am_student?}` as for `join` | `{class: {name}}`, for the question "Join Pine Room?". Joins nobody. See "Asking first" |
| `PATCH /me` | student | `{grade}`, 1 to 5: the one grade question of a child with no class | As `GET /me`. `409 grade_locked` once it was answered or after any class, `403 needs_class_code` |
| `GET /teacher/classes` | teacher, parent, owner | | `{classes: [class], may_create, limit, used}`. An adult who waits for approval gets `may_create: false` and no classes. Archived classes are in the list |
| `POST /teacher/classes` | approved | `{name, grade}` and anything `PATCH` takes | `201` the class. `409 class_limit_reached` |
| `GET /teacher/classes/{cid}` | class staff | | The class and `turned_away: {wrong_school, class_full}`: children in the last 30 days |
| `PATCH /teacher/classes/{cid}` | class, not a viewer | Any of the fields marked * below | The class |
| `POST /teacher/classes/{cid}/regenerate-code` | class, not a viewer | `{}` | `{code}`. The old code stops at once; nobody leaves |
| `POST /teacher/classes/{cid}/archive` | class owner | `{}` | The class, now without a code or children. All its children are signed out. Requests wait, and nobody can answer them until it is back |
| `POST /teacher/classes/{cid}/restore` | class owner | `{}` | The class with a new code. `409 restore_window_passed`, `class_limit_reached` |
| `DELETE /teacher/classes/{cid}` | class owner | `{confirm}`: the class name, typed exactly | `202 {deleted: true, finished}`; for good. `409 archive_first` |
| `GET /teacher/classes/{cid}/students` | class staff | `?status=active` (default), `pending`, `removed`, `left`, `all` | `{students: [student]}` |
| `PATCH /teacher/classes/{cid}/students/{sid}` | class, not a viewer | `{display_name?, appearance_grade?}`; grade `null` = as the class | `{student}`. `409 not_in_class` |
| `POST /teacher/classes/{cid}/students/{sid}/admit` | class, not a viewer | `{}` | `{student}`. `409 class_full`, `in_another_class`, `code_needed`, `request_expired`. See "Who may do what" |
| `POST /teacher/classes/{cid}/students/{sid}/remove` | class, not a viewer | `{}` | `{student}`. The child is signed out everywhere. Also the "no" to a request, which signs nobody out. `409 not_in_class` |
| `POST /teacher/classes/{cid}/students/{sid}/move` | class, not a viewer | `{to_class}`, another class of the caller | `{student}`, as in the new class. `409 class_full`, `not_in_class`, `403 owner_must_move` |
| `POST /auth/test` | none | `{google_id, keep?}`, such as `seed-teacher-1` | As a sign-in. **Local copy only**: elsewhere the address does not exist. See below |

<!-- P-16: start -->
## Approving adults, and the owner's controls
Everything here but the first two calls is the owner's alone: anybody else gets `forbidden`, signed out `not_signed_in`. **Fresh** = the
owner signed in within the last 10 minutes; see "The 10 minutes". Every change writes an audit line. A field that is not listed is refused (`invalid`). None of
these calls can change, pause, sign out or make an owner (`is_owner`).

| Call | Sign-in | Send | Reply |
|---|---|---|---|
| `GET /teacher/approval` | teacher, parent, owner | | **standing** |
| `POST /teacher/redeem-code` | teacher, parent | `{code}` as typed | `200` **standing**, now approved. Then ask `GET /me` again. `code_invalid`, `already_approved`, `parents_closed`, `slow_down` |
| `GET /owner/summary` | owner | | The numbers of the first page, see below |
| `GET /owner/auto-joined` | owner | `?after=` an account id | `{accounts: [account + {ending, joined_at}], next}`: adults a staff ending approved, newest first, 50 at a time; also those paused or denied since |
| `GET /owner/pending` | owner | | `{pending: [waiting], more, parents_open}`, the longest wait first, 200 at most; `more`: there are others |
| `POST /owner/pending/{uid}/approve` | owner, fresh | `{class_limit?}`, 1 to 10 (10) | `{account, classes}`. `not_waiting`, `parents_closed`, `account_paused` |
| `POST /owner/pending/{uid}/deny` | owner, fresh | `{}` | `{account, classes}`. `not_waiting` |
| `POST /owner/users/find` | owner | Any of `{q, class, domain, role, approval, status, after}`; `{}` = everybody | `{accounts: [account], next}`, newest first, 50 at a time. Send `next` as `after` for more; null = the end |
| `GET /owner/users/{uid}` | owner | | `{account, classes: [{id, name, status, staff_role}]}`: classes this adult owns or helps in |
| `PATCH /owner/users/{uid}` | owner, fresh | Any of `{role, approval, status, class_limit}` | `{account, classes}`. See "Changing an account" |
| `POST /owner/users/{uid}/logout-all` | owner, fresh | `{}` | `204` |
| `GET /owner/teacher-codes` | owner | | `{teacher_codes: [teacher_code]}`, newest first, the last 500 |
| `POST /owner/teacher-codes` | owner, fresh | See "Teacher codes" | `201 {code, teacher_code}`. **`code` is shown this once** and cannot be asked for again |
| `GET /owner/teacher-codes/refused` | owner | | `{refused: [{at, reason, account, code}]}`, the newest 50. See "Teacher codes" |
| `GET /owner/teacher-codes/{code}` | owner | `{code}` is the `id`, not the code itself | `{teacher_code, used_by: [{id, display_name, email, approval, at}]}` |
| `POST /owner/teacher-codes/{code}/revoke` | owner, fresh | `{}` | `{teacher_code}`. No new uses; whoever used it stays approved (`PATCH` each one with `approval: "revoked"` to change that). Twice is fine |
| `GET /owner/preassignments` | owner | | `{preassignments: [preset]}`, those still in force |
| `POST /owner/preassignments` | owner, fresh | `{email, role, approval?}` | `201 {preassignment: preset}`. `account_exists` |
| `DELETE /owner/preassignments/{preset}` | owner, fresh | `{}` | `204` |
| `GET /owner/domain-rules` | owner | | `{rules: [rule]}` |
| `POST /owner/domain-rules` | owner, fresh | `{domain, outcome, local_pattern?, priority?, note?, confirm?}` | `201 {rule, waiting_teachers, more}`. `rule_exists`, `ending_is_both`, and the three questions `ending_in_use`, `confirm_staff_ending`, `rules_overlap` |
| `PATCH /owner/domain-rules/{rule}` | owner, fresh | Any of the same fields; `local_pattern: null` takes a pattern away | `{rule, waiting_teachers, more}`, same `id`. One step: the old rule or the new one, never none. Refusals as for `POST` |
| `GET /owner/domain-rules/{rule}/waiting-teachers` | owner | | `{waiting_teachers: [{id, display_name, email, asked_at}], more}`. See "Teachers who waited already" |
| `POST /owner/domain-rules/{rule}/waiting-teachers/approve` | owner, fresh | `{accounts: [id]}`, 1 to 200 ids from that list | `{approved: [id], skipped: [id], waiting_teachers, more}`: the last two are who is left. `not_staff_ending` |
| `DELETE /owner/domain-rules/{rule}` | owner, fresh | `{}` | `204`. Accounts that exist stay |
| `GET /owner/flags` | owner | | `{flags, allowed}`, see "Site switches" |
| `PUT /owner/flags` | owner, fresh | Any of the switches | As `GET`. All of it or, with one bad value, nothing |

| Code | Status | When |
|---|---|---|
| `code_invalid` | 404 | "That code did not work. Check it, or wait for approval." **The same reply, letter for letter, for every reason:** wrong, used up, expired, revoked, somebody else's, for the other kind of adult, used before by this person, or the account was denied. The audit log has the reason |
| `already_approved` | 409 | No code is needed. Nothing was used up |
| `parents_closed` | 409 | Parents cannot be approved yet (below). Said before the code is looked at |
| `account_paused` | 409 | A paused account cannot be approved. Lift the pause first, or send `status: "active"` in the same `PATCH` |
| `not_waiting` | 409 | A code or another tab was first. Load the list again |
| `is_owner` | 403 | The owner's own account or address |
| `has_classes` | 409 | Teacher to student: the teacher still owns classes, archived ones too. Hand them over or delete them first |
| `in_class` | 409 | Student to adult: the child is in a class, or waits to be let into one. The teacher removes them first |
| `picture_account` | 409 | A picture-password account can only be a student |
| `account_exists` | 409 | Somebody signed in with this address already. `error.fields.account` is the id. Only for adults whose address is stored: for the address of a student, or of an adult who was a student and has not signed in since, the reply is an ordinary `201`, so nobody learns whose it is |
| `rule_exists` | 409 | There is another rule for the same domain and pattern: `error.fields.rules[0]` |
| `ending_is_both` | 409 | `student` (also with a pattern) and `staff_approved` on one ending. Never, `confirm` or not; `error.fields.rules[0]` is the other rule. Offer `staff`: they are asked and wait for a yes |
| `ending_in_use` | 409 | A question: a `student` rule on an ending that grown-ups use, or the owner |
| `confirm_staff_ending` | 409 | A question, **always** asked when a rule becomes `staff_approved` or such a rule gets another ending |
| `rules_overlap` | 409 | A question: this rule and another one reach the same people, and only the nearer one counts for them |
| `not_staff_ending` | 409 | The rule is not `staff_approved` any more. Load the list again |

**The three questions** carry everything there is to confirm at once: `error.fields` is `{reasons: [code], counts: {owner, teachers, parents, waiting, denied, students, picture_students}, rules: [{id, domain, outcome,
local_pattern, priority, wins}], says_student}`. `error.code` is the first of `reasons`; show all of them. `wins` is `this` (the rule being saved counts) or `other`. `picture_students` are children without a Google
account in classes of that school. `says_student`: a staff ending with the word "student" in it. After a yes send the same call with `confirm: true`; the audit log keeps that, the reasons and the numbers.

### Site switches
`flags`: `{student_signup: "pilot"/"open", parent_approval: "on"/"off", earn_rate, teacher_gift_week, student_coin_gift, student_item_gifts_week}`. `allowed` has the same names: a list of the words that may be sent, or
`{min, max, step}` for a number. `earn_rate` is a factor, 1 = the normal pace (the flag behind it holds percent). `student_coin_gift`
(0 to 10, 5): coins in a gift from a child to a classmate, 0 = no coin gifts. `student_item_gifts_week` (0 to 5, 2): small items a child may give away in a week (D93, D95). A bad value or an unknown name is `invalid` with the name in `error.fields`.

### The numbers of the first page
`GET /owner/summary`: `{people: {students, teachers, parents, waiting, paused}, signed_in_today: {students, adults}, classes: {active, archived}, codes: {unused, used, refused_last_7_days}, as_of}`.
`teachers` and `parents` are approved; `paused` is anybody paused and in no other number; denied accounts and the owner are in none. `signed_in_today` is everybody who was here, in the site's time zone.
`unused`: nobody used it and it still works. `used`: used at least once.

### The 10 minutes
They start with the owner's sign-in and are **fixed: working does not extend them** (the session itself lives on, so looking still works). `session.elevated_until` of `GET /me` is the
end, null when it has passed. After it every "fresh" call changes nothing and answers `403`:
```
{"error":{"code":"sign_in_again","message":"Please sign in again to do that."}}
```
The page then keeps the call it wanted to make (address and body), says "Sign in once more to go on", and does steps 3 and 5 of "Signing in". That reply brings a **new `csrf`** and
new 10 minutes; the page sends the kept call again with it, without asking the owner to press the button twice. So approving a row of teachers takes one sign-in, or one
more in the middle. It helps to ask before the first change when less than a minute is left.

### The waiting adult
**standing**: `{role, approval, may_create_classes, class_limit, message, note, can_enter_code, asked_at, removed_after, approved_at}`.
- `message`: the owner's exact words while waiting, "Enter teacher code or await approval to unlock class code generation."; another sentence
  after a "no"; null when approved.
- `can_enter_code`: show the code box. False for a parent while parents are held; `note` is then a sentence to show under `message`, otherwise null.
- `asked_at`: when they signed up. `removed_after`: from then on the nightly job may remove the account; null when it never will (see "For the nightly job"). Both null unless waiting.
- `class_limit` is 0 until approved. After a good code: "You can now create up to {class_limit} classes".
- The box takes any case, spaces and dashes, with or without the `T`. On `slow_down` `retry_after` is the wait: 5 wrong tries an hour or 20 a day for one
  account, 300 wrong ones an hour for one network, which is sixty people of one school using up all of theirs. A right code never counts, nor does a try that `slow_down` refused.

### Waiting list and accounts
**waiting**: `{id, role, display_name, email, domain, workspace, approved_from_domain, asked_at, removed_after, can_approve}`. `workspace` is the school's
Google Workspace, null for a personal account. **`domain` null: Google does not vouch for the address**, so ask the person another way. `approved_from_domain`:
how many approved adults share the domain. `email` can be null for somebody who was a student until now: it comes with their next sign-in.
`can_approve` is false for parents while they are held.

**account**: `{id, role, approval, approved_via: "code"/"owner"/"staff_ending"/null, approved_at, status: "active"/"suspended", display_name, email, domain, workspace, login: "google"/"roster",
class: {id, name} or null, classes_owned, class_limit, created_at, last_login_at, last_active_day, can_change}`. For a student `email` and `class_limit` are null;
`class` is for students. `can_change` is false for the owner: offer no controls. `last_active_day` is a day, `2027-01-31`.

**Finding.** It is a POST because names and addresses in a web address would be written to the host's access log. All filters given must fit.
- `q` without `@`: part of a name, or the start of an adult's address. With `@`: an adult's address, whole or its beginning.
  **Students are never found by address**, and the answer is just empty. The search box should say: "Students: search by name, class or school."
- `class`: part of a class name, or a class id; children in it or waiting, and its teachers. `domain`: exactly the domain or the Workspace.
- `role` student, teacher, parent, owner; `approval` none, pending, approved, revoked; `status` active, suspended.

**Changing an account.** One call may hold several fields. Fields that are the same already change nothing.
- `role`: `student`, `teacher`, `parent`. To student: the address and the approval are deleted and helping in others' classes ends. From student: the
  account waits, unless `approval` is sent too, and the nightly job never removes it. A new role or status ends every session of the account.
- `approval`: `pending`, `approved` (not while paused), `revoked`; adults only. Also the **Undo** of approve and deny: send `pending`.
- `status`: `suspended` signs the person out everywhere and keeps them out; a paused teacher's class codes let nobody in. `active` lifts it.
- `class_limit`: 1 to 10; adults only.
- "It's a student" beside Deny is `{role: "student"}`.

**Parents are held** by the flag `parent_approval`, off until the parent-consent wording is checked (PLAT-80). Until then nobody can approve one, by code or by click, and a
preset never does. They may sign up and wait. The owner switches it with `PUT /owner/flags`.

### Teacher codes
To make one, all optional: `{label, grants, class_limit, max_uses, expires_in_days, bound_email, bound_domain}`.
- `label`: a note for the owner, 80 letters, no `@`, one line without control or direction signs (as the `note` of a rule, 120). `grants`: `teacher` (the default), `parent`, `any`. `class_limit` 1 to 10 (10). `max_uses` 1 to 500 (1).
  `expires_in_days` 1 to 90 (30); offer 7, 30 and 90.
- `bound_email` or `bound_domain`, not both. The address is kept as a fingerprint only and never shown again, so suggest a `label`; it takes one use.
  A tied code works only for a Google Workspace or Gmail address. `bound_domain` fits the domain or the Workspace, exactly.

**teacher_code**: `{id, label, ends_with, state: "open"/"used_up"/"expired"/"revoked", grants, class_limit, max_uses, uses, bound: "address"/"domain"/null, bound_domain,
created_at, expires_at, revoked_at}`. `ends_with` is the last four signs.
**A refused try**: `reason` `unknown` (no such code), `used_up`, `expired`, `revoked`, `wrong_kind`, `wrong_person`, `used_before` (by the same person) or `not_waiting`; `account` `{id, role, display_name, email}` or
null when it is gone, `email` null for a student; `code` `{id, label, ends_with}` or null when there is no such code. What was typed is never kept. `code` looks like `T-7KQM-X4RP`: eight signs of `A-Z 2-9` without `I L O`.

"Copy email text" is made by the page, which knows its own address: "Here is your Snow Day teacher code: {code}. Sign in with your Google account at {address of /teach/},
choose Teacher, and enter the code. It works until {expires_at}."

### Roles set beforehand, and school rules
**preset**: `{id, hint, role, approval, created_at, expires_at}`. `role` student, teacher, parent; `approval` `approved` (the default for teachers), `pending` (always for parents: `approved` is `invalid`), or `none` for students. Used at
the first sign-in, for Workspace and Gmail addresses only, or gone after 90 days. The same address again replaces it. `hint` is `da…@school.example`, for a student `@school.example`.

**rule**: `{id, domain, outcome, local_pattern, priority, note, created_at, accounts}`. `outcome` `student`, `staff` (asked "teacher or parent?", no "No"; they wait), `staff_approved` (asked the same; a teacher
is approved at once, a parent waits), `blocked`. `accounts` `{owner, teachers, parents, waiting, denied, students, picture_students}`: how many accounts there are on this ending; null for a rule with a pattern. `local_pattern`: a regular expression
for the part before the `@`, such as `\d+` for addresses that are numbers; without `@`. `priority` -100 to 100 (0): the highest is tried first, then the one with a pattern.
A `student` rule is what lets the pilot school's children in while `student_signup` is `pilot`; it is refused for gmail.com and other public mail, and so are both kinds
of `staff` rule. The ending is tidied: capitals, spaces around it, an `@` before and a dot after it.

**Staff endings** (`staff_approved`, D88). Only for the exact domain of the address (not a name below it, nor the Workspace around it), only for Workspace accounts, and without a pattern. An ending in
letters of another alphabet (`xn--`) is refused. It never approves somebody whose address already belongs to a student, or to a paused, closed or denied account. The rule is asked again when the person answers
"teacher", so one removed meanwhile approves nobody. Removing the rule changes nobody.

**Which rule counts.** 1. A rule for the address's own domain comes before one for the Workspace around it (`staff` on `staff.school.example` before `student` on `school.example`). 2. Equally near: the highest `priority`, then
the one with a pattern; but where a student and a staff rule meet it is a student, and `blocked`, a `student` rule and a "wait" pattern always count before a staff ending, whatever its priority. 3. Last of all the word "student"
in the domain: any rule for exactly that domain counts before it; a `staff` rule for the school around it does not. A pattern that has a mistake or takes too long approves nobody.

**Teachers who waited already** (D94). `waiting_teachers` are those who said "teacher" themselves, wait, and would be let in by this very rule if they came now: no parents, nobody denied, paused or a student, nobody a "wait" pattern
names. They are listed, never approved by saving the rule. After the owner has seen them, send their ids. Whoever does not fit any more is in `skipped`. The approved ones are under `auto-joined` too, with `approved_via` `owner`.
200 at a time; `more`: there are others.

### For the nightly job
`php server/bin/clean_waiting.php` (or `Owner\WaitingCleanup::run($db, time())`) removes, with the stored address, adults who signed up 30 days ago or more and were never approved: still
waiting, or denied, and requests to add a Google account that ran out ("Adding Google to a picture child"). What the owner does meanwhile does not restart the 30 days. It also removes presets that ran out, or whose address belongs to an adult's account by now. **Skipped and counted** in its output, whatever their age: anybody
approved now or ever (also when set back to waiting or denied since), anybody whose role the owner set (so every former student), paused accounts, denied ones whose ending is a staff ending now, and anybody with a class, a part in
one as helper or student, a wallet, coins or answers. The address of a skipped account stays until the owner decides. It exits 1 when something went wrong or time ran out; run it again.
<!-- P-16: end -->

## Signing in
1. `GET /bootstrap`. With `accounts_mode` `off`, stop: today's game.
2. `GET /me`. `200`: signed in. `401`: show the sign-in screen.
3. `POST /auth/nonce`, draw Google's button with that `nonce` and `google_client_id`, then `POST /auth/google` with the
   `credential`. Without a `google_client_id` in the server's config both calls answer `accounts_off`.
4. `needs_role`: ask "Are you a teacher or a parent?" and offer only what `answers` lists: `teacher`, `parent`, and usually `no`
   ("No, I'm here to play"). Send the reply's `csrf` with `/auth/role` or `/auth/cancel`. After 15 minutes
   (`token_expired` or `not_signed_in`), or a reload of the page, start again at 3; no account has been made yet.
5. `signed_in`: students go to the game, teachers, parents and the owner to the dashboard.

`me` in detail:
- `role` is `student`, `teacher`, `parent` or `owner`; `approval` is `none` (students), `pending`, `approved` or `revoked`.
- `notice` is a sentence to show, or null. A waiting adult gets "Enter teacher code or await approval to unlock class code
  generation."; a player who needs a class code (`needs_code`) gets "Ask your teacher or grown-up for a class code." Until that
  code is entered the server keeps who they are and nothing else: calls that save anything must refuse them.
- Times are unix milliseconds. `idle_expires_at` is null when there is no idle limit; `elevated_until` is the end of the owner's
  10 minutes for `owner!` calls, or null. After `sign_in_again`, sign in with Google once more.
- `email` is there for adults only, their own address. A student's is never sent, nor stored. There is no Google id or grade for anybody. Later packages add their own keys (house, wallet, save).

| Code | Status | When |
|---|---|---|
| `bad_token` | 400 | Not a token of Google's for this site |
| `token_expired` | 401 | Too old; from `/auth/role`: the sealed address cookie is gone or over 15 minutes old |
| `nonce_mismatch` | 409 | Used before, over 5 minutes, or another browser. Get a new nonce and draw the button again |
| `email_unverified` | 403 | Google has not checked the address |
| `account_suspended`, `account_closed` | 403 | Paused by the owner; deleted and not yet removed |
| `domain_blocked` | 403 | This school, or this new player, is not let in. Offer guest play |
| `slow_down` | 429 | From one network in 10 minutes: more than 600 good sign-ins, or more than 60 broken ones. Each counter refuses only its own kind. **For the sign-in screen (P-11):** while somebody on the network floods it, a child's own failed try also gets this, with a long `retry_after`. Do not show the wait or lock the button: a good sign-in still works, so let the child try again at once with a new nonce and a fresh token |

### Who becomes what (first match counts)
Known Google id: that account. Then, for a new one: `owner_email` of the private config: the owner, pinned from then on to that
Google id (`app_kv` `owner_sub`). A row in `role_preassignments`. The highest rule in `domain_rules`. A Workspace
domain with `student` anywhere in it (`students.school.example`, `k12student.example`): a student (D87). See "Which rule counts". Everybody else is asked. All but the first need a domain that Google itself vouches for: a Workspace account
(`hd`) or Gmail. So `owner_email` must be one of those two.

**The pilot fence** is the flag `student_signup`, and it is closed by default. `pilot`: a new student or player account is made only when a
`student` rule in `domain_rules` matches the address, or the owner set the role beforehand; everybody else gets `domain_blocked` and guest
play. `open`: every student domain, and "no" to the role question (D10, D33). Accounts that exist, and adults, are not affected. **So the
pilot needs one `domain_rules` row for the school before the first child signs in.**

**Email addresses.** An adult's is kept in `users.email`, so that the owner knows whom he approves, and follows a change at Google. A student's
is never written down: only a keyed fingerprint and the domain. While the role question is open the address is in no table either; the
browser carries it encrypted in the cookie `__Secure-sd_mail` (`Path=/api/v1/auth`; `sd_mail` on a local copy) for 15 minutes.

### Sessions
| Who | Without use | At most |
|---|---|---|
| Student | no limit | 12 hours, or the days set for the class (`student_session_days`) |
| Teacher, parent | 2 hours | 12 hours |
| The same with "keep me signed in" | no limit | 14 days |
| Owner | 30 minutes | 12 hours |

The cookie is `__Host-sd` (`sd` on a local copy): HttpOnly, Secure, SameSite=Lax. It goes when the browser closes, unless the session is
longer than 12 hours.

### For the packages that build on this
- Another way to sign in (P-07): check the person, then `return SignIn::finish($call, ['id' => ..., 'role' => ...])`.
- Names typed by a teacher (P-07): `Names::clean($text)` gives the tidy name, or null when it may not be used.
- Finding an account or presetting a role by an address (P-16): `Identity::fingerprintOf($email, $config)`; a preset stores no address. A
  changed role ends that account's sessions by itself. `CookieSessions::revokeAll($userId)` ends them at once.
- A child who tapped "teacher" (P-16; `POST /me/class/join` does it already): `Accounts::becomeStudent()` changes the role and deletes the address.
- Nightly job (P-15): call `php server/bin/clean_waiting.php`, which removes adults never approved, with their addresses (see "For the nightly job"). **Nothing removes them until it is called every night.** Also remove `app_kv` rows `nonce.%` older than 10 minutes and ended `sessions`. Sign-ins already clear some.

### Signing in on a local copy
Switch accounts on (`flags.php accounts_mode optional`, see README.md), then from a page of the site:
```
fetch('/api/v1/auth/test', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{"google_id": "seed-teacher-1"}'})
```
`seed-owner`, `seed-teacher-1` to `-3` and `seed-student-001` to `-150` work. The tests for Google's own way bring a pretend Google:
`server/tests/auth/helpers.php`.

## Classes
**class**: `{id, name*, grade*, room_number*, status: "active"/"archived", my_role: "owner"/"coteacher"/"viewer", code, students, waiting, school, join_mode*, domain_lock*,
login_mode*, pin_length*, pictures_locked, pictures_attention, pictures_other_length, google_waiting, max_students*, max_students_cap, student_session_days*, lots_per_neighborhood*, presence_cap*, move_cooldown_min*, allow_guest*, keep_next_year*, tz*, school_year,
created_at, archived_at, restore_until}`. `PATCH` changes the ones marked *; any other name is refused (`invalid`).
- `name`: 40 letters, numbers, spaces and `. ' - &`, through the name filter, which also reads `sh1t`, `sh-it`, `shi t` and `f u c k`.
  `room_number`: up to 8 letters and numbers, same filter, or null (the sign says "Room 12 Lodge", D24).
- `code` is shown as `KTM-4R7`, null when archived. The page makes the link itself: `/?join=KTM-4R7`.
- `join_mode`: `open`, `approve` (children wait for a yes), `locked`. `domain_lock`: `org` (only `school`, the teacher's Google school) or `any`. It starts as
  `org`, or as `any` for parents and for a Google account without a school. A class of `school.example` also takes `student.school.example`
  and every other name inside it, never a name above it (`k12.in.us` is not in `msd.k12.in.us`).
- `max_students` 1 to `max_students_cap` (40). The cap is the owner's, for every class: `max_class_size` in the private config, 60 when it is not set. A teacher sets any limit up to it
  (PLAT-33), and a cap that is lowered later counts at once.
- `lots_per_neighborhood` 1 to 30 (D15), `presence_cap` 1 to 30, `move_cooldown_min` 0 to 1440, `student_session_days` 0 to 30 (0 = one school day).
- A new `grade` moves the class's three grades with it, except one that was set apart. Children's own settings stay.
- `restore_until` is a day, `2027-01-31`: 30 days after archiving. Restoring brings back the children that this archiving sent out,
  except those who are in another class by then.

**student**: `{id, display_name, status, last_active_day, appearance_grade, own_settings}`, in the roster and as the answer of the calls for one child. A roster may stand on a
projector, and no student may see the level of their questions (D60): so no question grade, and `own_settings` only counts what is set for this child alone, without
saying what. The per-child settings call has the detail. For a child who is not `active` here the last three are null: they are not this teacher's any more, or not yet.

### Entering a code
Send what was typed; capitals, spaces and the dash do not matter. The signs are `C D F H J K M N P R T V W X 2 3 4 6 7 9`.

| Reply | When |
|---|---|
| `200 joined` | In, also when the child was in already. `needs_house`: neighborhoods are on, offer a lot |
| `202 waiting` | The teacher must say yes. The child plays on as before, in the old class if there is one |
| `404 code_not_found` | Wrong, archived, deleted, or the teacher is paused: the same reply for all |
| `403 wrong_school`, `409 class_full`, `403 joining_locked` | As they say |
| `403 removed` | The teacher took this child out, or said no |
| `409 confirm_move` | The child is in another class (D11). `error.fields` is `{from, to, token}`: the two class names, and the "yes". Ask, then send the code again with `confirm_move: token`. The token is good once, for 10 minutes, for this child and these two classes; with any other value the question comes again. Also asked before waiting |
| `403 not_a_student` | A grown-up's account. While its `approval` is `pending`, offer "I'm a student, I have a class code" and send `i_am_student: true`: the account becomes a student's, its address is deleted, and the reply also has `me` with a new `csrf`. The owner's `domain_rules` decide as at sign-in: `staff` or `blocked` for this address is refused (`domain_blocked`), and in the pilot it must be `student` |
| `429 slow_down` | Five wrong codes in 15 minutes or 20 in a day, per account; or a fourth move in a day. Right codes do not count |

Joining gives the child the class's grades. The child is never told one, and `PATCH /me` is closed from then on, also after leaving. A teacher's `appearance_grade` for one
child holds until that child comes in by code again (D60).

### Asking first (D94)
Before a child's first join: `POST /me/class/look` with the code, ask "Join {class.name}?", and on yes send the same code to `POST /me/class/join`. The reply is the class's name and nothing else: no teacher's name (the game shows
none today), room, school, or whether the class is full or closed; joining says that.
- `404 code_not_found`: the same reply as from `join`, for the same reasons. `403 not_a_student` as there; a child who tapped "teacher" sends `i_am_student: true` here too, which changes nothing yet.
- It is no better for guessing than what there is. A wrong code uses up one of the account's five tries in 15 minutes, **shared with `join`**, and one of the network's twenty, **shared with `POST /auth/roster/names`**; the flood and class ceilings are the same too.
  A right code uses up nothing.
- `slow_down` can come because of others in the same network, for a class that is new to it. `join` is not held up by that: ask "Join this class?" without the name and send the code there. When the child's own tries are used up, `join` says `slow_down` as well.
- Nobody signed out may ask: a picture child sees the names of the class instead.

### Who may do what
- **Viewer**: looks. **Co-teacher**: everything but archive, restore and delete. **Owner**: everything.
- **Moving** a child needs edit rights in both classes, the child in the first one now, and the *owner of the first class* on the staff of the new one (owner or co-teacher). So a
  co-teacher moves children between classes they share with the owner, never into a class of their own (`owner_must_move`).
- **Admitting** works for a request (`pending`) and for a child who was in this class and whom its teacher took out. Everybody else comes back only
  with the code (`code_needed`): who moved away, was elsewhere when the class was restored, or only asked and was turned down. A `removed` child who was turned down, or is in another
  class now, is only unblocked: they become `left`, and the code works again.
- **A request** lasts 14 days (`join_request_days` in the private config). After that it is not listed or counted and cannot be admitted (`request_expired`) or turned down (`not_in_class`); the child may ask again.

### For the packages that build on this
- Whoever puts a child in a class or takes one out (P-07, P-17, P-19) does it with `Enrollments::enter()` and `end()` inside `Work::run()`, which says in what order to lock.
- `Classes\Purge::run($db, $classId, $seconds)` deletes a class marked `deleted` and can be stopped and started. The nightly job (P-15) calls it for every class still marked so,
  and marks archived ones whose `purge_after` has passed. A job that archives classes writes the `class.archived` line of the log as `ClassCalls::archive()` does: `restore` reads
  from its `sent_out` who comes back. It also removes `app_kv` rows `move.%` older than 10 minutes.
- A teacher's question grades and other settings per child are P-08's, at addresses of their own.

<!-- P-07: start -->
## Picture login
**Every child can have one, also those who use Google (D89)**, so a Google sign-in that fails locks nobody out. A child types the class code, taps their name and taps three or four pictures. **Off by default, twice:** the owner's flag `picture_login`
(`php server/bin/flags.php picture_login on`, off = off for every class) and the class's own `login_mode`, `roster` or `both`, set with `PATCH /teacher/classes/{cid}`.

| Call | Sign-in | Send | Reply |
|---|---|---|---|
| `POST /auth/roster/names` | none | `{code}` as typed | `{taps, names: [{handle, display_name}]}`. `taps`: how many places the pad draws, 3 or 4. Nothing else about the children. `code_not_found`, `slow_down` |
| `POST /auth/roster/sign-in` | none | `{code, handle, pictures: ["fox", "sled", "fox"]}`, in order, three or four | `{state: "signed_in", me}`, exactly as after Google. Errors below |
| `GET /teacher/classes/{cid}/roster` | class staff | | `{picture_login, allowed, alert_at, students: [{id, locked, wrong_tries, last_wrong_at, attention}], no_card: [id]}`: the children with pictures, and those who have none yet; `id` as in `/students`. `allowed: false`: the owner has it off. See "What the class page shows" |
| `POST /teacher/classes/{cid}/roster/paste` | class, not a viewer | `{names, dry_run: true}`, then `{names, students}` | See "The list". `200` the preview, `201 {students: [{id, display_name}], seats_left}` |
| `GET /teacher/classes/{cid}/roster/cards` | class, not a viewer | | `{code, cards: [card]}`, by name. **Shows the pictures**: only on the print sheet and when the teacher asks, never on a page that may be on a projector |
| `POST /teacher/classes/{cid}/roster/give-all` | class, not a viewer | `{}` | `{code, made: [id], cards}`: a card for everybody who has none. `cards` is the whole class. Nobody else's pictures change and nobody is signed out |
| `POST /teacher/classes/{cid}/students/{sid}/roster/reset` | class, not a viewer | `{}` | `{code, card, linked}`: new pictures, as many as the class has now (`pin_length`). The old ones, the lock and all sessions of the child end at once. For a child without pictures: the first ones, and nothing ends |
| `POST /teacher/classes/{cid}/roster/reset-all` | class, not a viewer | `{}` | `{code, linked: [id], cards}`: the same for everybody in the class, with or without pictures. `linked`: see "Adding Google" |
| `POST /teacher/classes/{cid}/roster/{sid}/unlock` | class, not a viewer | `{}` | `{unlocked: 1}`, or 0 when there was nothing to clear. The child may try again with **the same pictures**; sessions and `wrong_tries` stay |
| `POST /teacher/classes/{cid}/roster/unlock-all` | class, not a viewer | `{}` | `{unlocked: 30}`: the same for the whole class |
| `DELETE /teacher/classes/{cid}/students/{sid}/roster` | class, not a viewer | `{}` | `204`. As `/remove`; for children with pictures only. `/admit` takes them back, with the same pictures |

**card**: `{id, display_name, pictures: [three or four ids], locked}`. `pictures` is null when the server cannot read them (its `csrf_key` was changed): offer a reset.

| Code | Status | When |
|---|---|---|
| `code_not_found` | 404 | A wrong code, a class without picture login, an archived one, a paused teacher: the same reply for all, so the pad cannot say which |
| `names_again` | 409 | The handle is over 15 minutes old, or the child is not in the class now. Ask for the names again |
| `wrong_pictures` | 401 | `error.fields.tries_left` is `"4"` to `"1"`. It does not mean "signed out" |
| `locked` | 423 | "Ask your teacher." The fifth wrong try gives this too, and every try after it, right or wrong, on any device, until the teacher unlocks or resets |
| `picture_login_off` | 409 | Paste, cards and reset while it is off. Unlocking and removing work |
| `school_not_open` | 403 | Paste, while the pilot fence is closed (below) |
| `roster_changed` | 409 | `students` is not the number of children in the class now: preview again |
| `not_picture_child` | 409 | Unlock or `DELETE` for a child who has no pictures yet |
| `class_full`, `not_in_class`, `class_archived` | 409 | As under "Classes" |

### The twelve pictures
The game draws them and says the word. The ids and their order are fixed (`Auth\Pictures::LIST`).

| id | say and print | id | say and print | id | say and print |
|---|---|---|---|---|---|
| `snowman` | snowman | `penguin` | penguin | `cookie` | cookie |
| `sled` | sled | `fox` | fox | `cocoa` | cup of cocoa |
| `mitten` | mitten | `owl` | owl | `gift` | present |
| `star` | star | `fish` | fish | `tree` | tree |

The server picks them at random, in order; the same one may come twice.

**Three or four** is the teacher's choice for each class: `pin_length` in `PATCH` and in every reply about the class, 3 when nothing was chosen. Three make 12 x 12 x 12 = **1,728**, four **20,736**. It counts for *new* cards.
Cards that exist keep their own number and go on working until they are reset; `pictures_other_length` in the class says how many those are (offer `reset-all`). `taps` is 4 when the class has four, or while any card of it still has four.
**The pad:** draw `taps` places. With 4, show a "Go" button from the third picture on, because an older card may have three; with 3, send after the third. Let a picture be tapped twice. The wrong number of pictures is one wrong try, with the same words as any other.

### Who can be kept out, and by whom
**What refuses right pictures is the child's own lock:** five wrong tries, on all devices together. A right try sets that count back. Five guesses at one child: 5 in 1,728 (0.3%), or 5 in 20,736 (0.02%).
No number of wrong pictures refuses anybody else. When a class has had 30 in 10 minutes, or a network 150, the class page is told (`alert_at`), and the log.

**What a nuisance can do:** whoever has the class code can lock its children, all 30 in seconds. `unlock-all` is the one-tap cure, and all cards stay good; a new class code (`regenerate-code`) keeps an outsider from doing it again.

**Class codes that do not work** are counted per network (an IPv4 address, an IPv6 /48): 20 in 10 minutes of the clock. After that, until those 10 minutes end, `slow_down` for every code **except of a class that was used in that network in the last 30 days**: its names were
asked for, a child signed in, or its staff opened the class page (`GET .../roster`) or the cards there. Such a class goes on, whatever other codes anybody in the network tries. Only a class that is quite new to the network can have to wait, 10 minutes at most: opening the class page at school once prevents that.
Its memory is one row in `rate_limits` for each class and network, a keyed hash of the two, with no address in it.

**What somebody who tries out codes learns:**
- Within the limit: whether a code is a class with picture login. 20 tries in 10 minutes, **2,880 a day** for each network, among 64 million codes: with 1,000 such classes, one found in about 22 days. A hit shows a list of first names with an initial.
- Over the limit: `slow_down` for wrong codes and for real classes new to that network, the same reply. A class already used **in the guesser's own network** still answers. So for those few classes the number of tries has no limit but the server's speed: at 100 a second, 8.6 million
  a day; with ten classes in the building, one or two found a day. That is the price of never shutting a class out, and it is open only to somebody inside the school's network, where the code is on the board. From anywhere else such classes are like all others.

**One class** has a ceiling of 300 requests a minute from one network, names and sign-ins together (35 children with three tries each make 210). Over it: `slow_down` with a `retry_after` under 60 seconds, for that class in that network only; a machine that keeps it up
can hold up new sign-ins of the class for as long as it goes on. The teacher sees it: `alert_at`, one more in `pictures_attention` for a day, and `roster.flood` in the log.

**A flood:** over 1,200 requests a minute from one network, everything gets `slow_down` but the names of a class known there, and a sign-in with such a class's code and a good handle. A class of 35 makes some 200 in two minutes. These counters protect
children from each other, not the server from a flood of requests: that is the host's part.

**Slow guessing** shows: `wrong_tries` counts since the pictures were last set, and only new pictures set it back; not a good sign-in, and not `unlock`. No reply to a child has any of it.

A handle says nothing about the child, is new in every reply, and works for 15 minutes with this class only. Nothing is stored in the browser before the sign-in.

### What the class page shows
- **Locked** beside a child with `locked`, with **Unlock** (`.../unlock`) as the first choice and "New pictures" (`reset`) as the second. When `pictures_locked` of the class is 2 or more: **Unlock all**.
- For a child with `attention` (10 or more wrong tries in 7 days): "12 wrong tries, the last one today at 10:14. Somebody may be guessing. Give new pictures?" with `wrong_tries` and `last_wrong_at`. Without `attention` the number is only in the child's own panel: a few are normal.
- `alert_at` (null, or a time within the last day): "Many wrong pictures at once. If children cannot get in, tap Unlock all."
- `pictures_locked` and `pictures_attention` (children with `attention`, and one more after a flood) in the class, also in the list of classes, for a badge. The lines about guessing name a child, so not on a projector.
- The choice of 3 or 4, and with `pictures_other_length` above 0: "8 children still have cards with 3 pictures. They work. Make new cards for everybody?"

### The list
`names` is the pasted text, one name on each line, 300 lines at most: `Rivera, Maya`, `Maya Rivera` or `Maya`. Numbers in front, quotes and "Jr." are dropped; every name goes through the name filter.
1. `dry_run: true` makes nothing and answers `{dry_run, students, seats_left, fits, names: [{line, display_name, changed, problem}]}`. `problem` is a sentence for the teacher (`display_name` is null then);
   `changed`: a namesake is in the class or the list, so this one is `Maya Ri.` or `Maya R. 2`. Show it, let the teacher edit the text, preview again.
2. The same text with `students` from the preview makes all of them or none. A second press gives `roster_changed`, so nobody is made twice. With a problem left: `invalid`, `fields` has `line_7`.

**Stored for a child:** the short name, the domain of the teacher's school (null when there is none), the class, the pictures. The rest of the line, so the last name, is not stored, logged or sent back; a name in a line of its own is kept as it is, so a teacher who writes
`Maya` gets `Maya`. Second letters are used only for last names of three letters or more. The pictures are encrypted (AES-256-GCM, a key made from `csrf_key`), because the teacher must be able to read them (D50).
**Changing `csrf_key` makes every card useless.**

**The pilot fence** (`student_signup` = `pilot`): a list can be pasted only when the *class owner's* school has a `student` rule in `domain_rules` (its own domain or a name inside it, such as `student.school.example`), or when the class belongs
to the site's owner. So the pilot school needs that row for picture login too. With `open`, every approved teacher may. **The school lock:** the child gets the teacher's school, and enters a code of another school's class as little as a Google child does.

### Children who came with Google
They are on the class's list from their first card on (`give-all`, `reset-all` or `reset`), and sign in with either to **the same account**: house, coins, progress. Offer `give-all` while `no_card` is not empty, also after a new child joined.
The class's `login_mode` must be `both` or `roster`; neither keeps Google out.

**The name on the list** is the child's `display_name`, as everywhere: made at the first Google sign-in from the profile's first name and the initial of the last, through the name filter (`Names::fromGoogle`), or a made-up snow name (also when the profile's first name is just what stands before the @, such as "krivera"), or what the teacher typed. Never
an address or a part of one. When a classmate has the same name, the first card makes it `Maya R. 2`, as the pasted list does, and that is the child's name from then on; the teacher can rename. (Two of a name can still meet through a later move or rename.)

### What happens to a picture child when...
| | |
|---|---|
| removed with `DELETE .../roster` | Out of the class, signed out, not in the names or on a card. Account, coins and pictures stay for `/admit` |
| removed with `/remove` | The same |
| moved to another class | Same pictures, also when the new class has another `pin_length`; the new class's code: print a new card. When the new class has picture login off, the child cannot sign in there until it is on: warn the teacher |
| the child enters another class's code while signed in | As for any student, with the same trap |
| renamed, or the class code changes | The pictures stay; the card shows the old name or code |
| picture login is switched off | Nobody new gets in; who is signed in stays so until the session ends. Switched on again: the same pictures |
| the class is archived | Code and names are gone, everybody is signed out. Restored: same children, same pictures, a new code |
| the class is deleted | The account, coins and pictures go too, unless the child was ever in another class that still exists |
| the child asked to join another class | The request ends after 14 days like any other; the child stays where they are. The nightly clean-up of adults never touches picture children |
| in no class for 90 days | Removed with the unused accounts, once the nightly job for those exists (SCHEMA.md) |
| the owner pauses the account | Not in the names, no sign-in, sessions end |

### Adding Google to a picture child (D89)
A child who began with pictures can add a Google account to the **same** account. Google proves who holds the Google account, not that it is this child's: a classmate may know the pictures. **So nothing changes before a teacher of the child's class says yes.**

| Call | Sign-in | Send | Reply |
|---|---|---|---|
| `GET /me/google-link` | student | | `{google, waiting: {asked_at, expires_at, google_name, own_player} or null, can_ask}`. `google`: has Google already. Show the button when `can_ask` |
| `POST /me/google-link` | student | `{credential}`: what Google's button gave back, as for `/auth/google`, after `POST /auth/nonce` | `202 {state: "waiting", asked_at, expires_at, google_name, own_player}` |
| `DELETE /me/google-link` | student | `{}` | `204`. Takes a waiting request back, also when there is none. Not an approved link |
| `GET /teacher/classes/{cid}/google-links` | class staff | | `{picture_login, students: [{id, display_name, google, pictures, linked: {approved_at, google_name, google_account} or null, request: request or null}]}`: everybody in the class |
| `POST /teacher/classes/{cid}/students/{sid}/google-link` | class, not a viewer | `{credential}` | `202 {state: "waiting", request}`. The child signs in to Google on the teacher's screen; the teacher stays signed in. The yes is still a step of its own |
| `POST /teacher/classes/{cid}/students/{sid}/google-link/{request}/approve` | class, not a viewer | `{confirm?}` | `{google: true, removed_empty_player, linked}`, `linked` as in the list. `409 google_has_empty_player`: a question, see below |
| `POST /teacher/classes/{cid}/students/{sid}/google-link/{request}/refuse` | class, not a viewer | `{}` | `{google: false}`; the request is deleted |
| `DELETE /teacher/classes/{cid}/students/{sid}/google-link` | class, not a viewer | `{}` | `{google: false, can_sign_in}`: undoes an approved link. `can_sign_in: false`: the pictures do not work now, because picture login is off or the child is in no class |
| `GET /owner/google-links` | owner | | `{requests: [request and {student: {id, display_name}, class: {id, name} or null}], more}`, the longest wait first, 200 at most |
| `POST /owner/google-links/{request}/approve`, `.../refuse` | owner, fresh | `{}` | As the teacher's |
| `DELETE /owner/google-links/{uid}` | owner, fresh | `{}` | As the teacher's; `{uid}` is the student's id. Also for a child who is in no class |
| `POST /owner/users/{uid}/remove-empty` | owner, fresh | `{}` | `{removed: true}`: deletes an **empty** Google player for good. `409 player_not_empty` for anybody else |

**request**: `{id, asked_at, expires_at, started_by: "child"/"teacher", google_name, google_account, own_player: "empty"/"used"/null}`. `google_waiting` in the class is how many wait, for a badge.
- `google_name`: the Google profile's name as the game would write it ("Leo K."); null when it cannot be used, or when it is just the name of the mailbox. Anybody can choose the name of a private account.
- `google_account`: `student` (the owner's rules say so, or it is a student ending inside this class's own school), `school` (some school's or company's account; also one with "student" in a name nobody here knows), `personal`. The address and its domain are never shown.
- **What the page says**, with the child's name big: "Maya R. asks to add Google. Google account: Leo K., personal account, today at 10:14. Ask Maya: did you do this?" When the names differ, or the child did not ask: Refuse, and offer new pictures, because somebody knows them.

| Code | Status | When |
|---|---|---|
| `has_google` | 409 | The child signs in with Google already: one Google account for a child |
| `google_has_player` | 409 | This Google account has a player of its own that is **in use**. `error.fields`: `{own_player: "used", what_to_do: "ask_teacher"}`. Also with the yes, when something was saved meanwhile; the request is deleted then |
| `google_has_empty_player` | 409 | Only with the teacher's or owner's yes. `error.fields`: `{own_player: "empty", confirm: "remove_and_link"}`. Ask, and send the same call with `confirm: true` |
| `google_taken` | 409 | The Google account is a grown-up's, waiting or denied too, or paused or closed, or another child waits for it. The same words for all. Nothing is changed; when it comes with the yes, the request is deleted |
| `google_not_for_players` | 403 | A staff or blocked ending, the owner's address, or an address the owner or a teacher named beforehand for a grown-up |
| `link_waiting` | 409 | One request at a time. A new one never takes the place of another: take the first back |
| `no_class` | 409 | The child is in no class, so nobody could say yes |
| `link_gone` | 409 | Answered, taken back or run out: load the list again |
| `not_linked` | 409 | Undo for a child whose Google account was not added this way. A child who joined with Google keeps it |
| `google_waiting` | 403 | **From `POST /auth/google` and `/auth/role`**: this Google account waits for the yes. Say so and offer the pictures |
| `slow_down` | 429 | More than 5 tries in 15 minutes or 20 in a day for one child, good and bad together, whoever started them. The network's Google counters count as well |
| `not_in_class` | 409 | Moved: the request goes along, and the new class's teacher sees it. Or taken out: the request is over |

And those of `/auth/google` for a bad, old or used token.

- **After the yes** the child is a Google child with pictures, in every call. The Google id, the fingerprint and the domain are in the child's own row in `users`, so sign-in looks in one place and the database refuses a second owner. The name, and the school the teacher's list gave, stay.
  When the class is deleted for good, the account stays, as every Google child's does.
- **After undo** nothing of the Google account is kept, every session of the child ends, and the pictures go on. With `picture_login: false` the child has no way in until it is switched on: say so first. The Google account is then a stranger: at its next sign-in the usual rules decide, so a school's student account
  becomes a new, empty player.
- **Google on the title page first** makes a second, empty player. The child can still ask: `own_player` is `"empty"`, and the game says "This Google account has an empty player of its own. Your teacher can clear it with the yes." The teacher's `approve` then answers
  `google_has_empty_player`: "This Google account has an empty Snow Day account. Remove it and link?" With `confirm: true` both happen in one step. **Empty** is proven, not guessed: no class now or ever, no coins, no thing, save, game, answer or picture; any table that
  points at the account counts, but sessions and "here now". It is asked again while the account is held. Once something is in it, it stays (`google_has_player`): two histories are never added together, and somebody has to choose.
- **A link that was approved by mistake: Undo, not new pictures.** `linked` is set (in the list, in the reply of `approve`, of `roster/reset`, and as a list of ids in `roster/reset-all`) while a Google account that was added here still gets in. Beside "New pictures" say then: "A Google account (Leo K.) can still sign in. Undo it?"
- A request lasts 14 days. It ends at once when the child is taken out or the class is archived. No, taken back, run out or ended, it leaves no row, and the nightly job (`WaitingCleanup`) clears up. A teacher who had the child, and the owner, can say no also in an archived class or for a child in no class.
- The owner's rules read the address when the child asks, and only the verdict is kept. With the yes they are asked again only when no rule of that domain has a pattern, which could not be read without the address.
- The log: `google_link.asked`, `.approved`, `.refused`, `.cancelled`, `.undone`, `.blocked` (why), `.closed` (the child left the class), `user.removed_empty`, and `roster.given` for a first card. Never a name, a domain or a Google id.

### For the packages that build on this
- The game's pad (P-11): show it only when `GET /bootstrap` says `picture_login`. Never keep the pictures or the names on the device.
- The session is a student's like any other: `student_session_days`, `/me`, `/me/config` and the sync need nothing special. `GET /me` does not say how the child signed in.
- Somebody who changes `roster_credentials` holds the child's `users` row, as `Roster::attempt()` does.
- `wrong_tries` is counted from the lines `roster.wrong_pictures` after the last `roster.reset`: a job that shortens `audit_log` shortens it too. The nightly clean-up of `rate_limits` must go by `window_start`: rows `roster_seen:` have the day they end there.
- The log of changes: `roster.pasted` (how many), `roster.reset`, `roster.unlocked`, `roster.wrong_pictures`, `roster.locked`, `roster.many_wrong`, `roster.many_wrong_net`, `roster.flood`, besides `user.created` and `student.removed`. Never the pictures.
<!-- P-07: end -->

<!-- P-08: start -->
## Settings
The one list is `server/config/settings.php`: name, type, allowed values, default, scope, who may change it. A key that is not there does not exist. A value counts in this order:
**the child's own, then the class's, then the site's**. The server works it out; a browser gets only the result.

| Call | Sign-in | Send | Reply |
|---|---|---|---|
| `GET /me/config` | student | Optional `If-None-Match`: the last `ETag` | `200 {version, settings, skills}` and an `ETag`, or `304` with no body when nothing changed |
| `GET /teacher/classes/{cid}/settings` | class staff | | `{settings: {key: {value, from}}, skills: [skill], children_with_own, list}` |
| `PATCH /teacher/classes/{cid}/settings` | class, not a viewer | `{set?, skills?, standards?, clear_children?}` | As `GET`, and `children: {changed, left_alone, cleared, over_focus_limit}`. This is "Set all" |
| `GET /teacher/classes/{cid}/students/{sid}/settings` | class staff | | `{student, settings: {key: {value, from, own, class_value}}, skills: [skill]}`. `409 not_in_class` |
| `PATCH /teacher/classes/{cid}/students/{sid}/settings` | class, not a viewer | `{set?, skills?, standards?, extra?}`; `null` takes one own value away | As `GET` |
| `DELETE /teacher/classes/{cid}/students/{sid}/settings` | class, not a viewer | `{}` | As `GET`: everything as the class has it |

`GET /me` also gives `class.room_number` (or null), for the lodge sign (D24).

### What the child's browser gets, and why
```
{"version": "0f3a...", "settings": {"appearance_grade": 5, "qCount": 5, "santa": true, ...}, "skills": {"math": [{"t": "1c0e93b2"}, {"t": "ab011015", "r": 1}], "ela": [...]}}
```
- **No question grade, level, skill id, standard code, or where a value came from** (D60). `appearance_grade` is the looks-like grade: character size, coins and stars need it. It is null for a child
  without a class who has not picked a grade yet; then `skills` is `{}` and the game asks (`PATCH /me`).
- `skills` is the whole list of what may be asked. A subject that is not there is not asked. `t` stands for one skill at one question grade; the list is sorted by `t`, byte by byte (in JS plain `<` on the strings, never as numbers: `298707e5` comes before `61847998`), which says nothing. `r` is there only for a skill
  to ask often (`1`) or only now and then (`2`).
- **How the game reads `t`.** Once, at the start, it makes a table of every pair of a skill and a grade that it has: `SD.Q.realSkills()` and each skill's `grades`, 116 pairs today (114 with a standard code). The key is
  FNV-1a, 32 bits, of `"<skill id>:<grade>"`, as 8 small hex digits. `m4_mult` at 4 is `ab011015`.
  ```
  function token(id, grade) {
    let h = 0x811c9dc5;
    for (const c of id + ":" + grade) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
    return (h >>> 0).toString(16).padStart(8, "0");
  }
  ```
  A `t` that is not in the table is skipped: an older copy of the game does not have that skill.
- **The sync and the answer log (P-09, P-10) send this same `t`** for a question, never a skill id with a question grade, and no reply to a child may hold those. The server finds the way back with `Settings\SkillList::fromToken()`.
- **The limit.** This stops anybody reading the level off the network traffic. It is no secret: a child who reads the game's source can make the same table. Only choosing the questions on the server, a later package, closes that. Two children
  can also see that their lists differ, or are longer or shorter, but not which is higher. The game never shows a `t`, a skill id or a grade.
- `version` is made from the rest. It changes when, and only when, something in the config does. A playing browser asks again at each sync, sends the `ETag` by hand (replies are
  `no-store`), and applies a change at the next question break, never in the middle of a question.
- Volumes, music, effects and graphics stay on the device. There is no voice to choose. The child may change `speechRate` for the session, and turn on `captions`, `largePrint` and `highContrast` for themselves; the server does not
  store that here.

### Changing
- `set` is `{key: value}` with the exact type: `"5"` is not `5`. In a class, `null` goes back to the site's value; the three grades and `subject_mode` cannot be null there. One wrong key and nothing is saved; `error.fields` names each.
- `skills` is `{skill id: "auto" / "focus" / "review" / "off" / null}`, `standards` is `{"3.CA.6": rule}` and means every skill with that code at the question grade of this class or child. A skill named by itself
  wins. An id or code the game does not know is refused (`skills.<id>`, `standards.<code>` in `fields`). So is switching on a skill that has no questions at the question grade; `off` and `null` are fine at any grade. A new
  question grade in the same call counts first.
- `extra` (one child only) is `{skill id: grade}` and adds a skill from another grade on top, such as `{"m3_area": 3}` for a child at grade 5; `null` takes it off. It must be a skill and grade that the game has. The class's "off" does
  not stop it, the child's own does.
- Focus: four skills in a subject at most, for a class and for a child (`fields.skills`). When a later class change would bring a child above four, the child's own come first and the last ones of the class count as auto for that child:
  the reply counts such children in `children.over_focus_limit`, and in the child's own call those skills have `over_limit: true`, `rule: "auto"`, `from: "class"`.
- `422 all_skills_off`: a subject in use would have no skill left. A child can still end there through a new class or grade: then the other subject is asked, or, with nothing left at all, every skill of the grade.
- **Set all** leaves children's own values alone. With `clear_children: true` it takes away the ones for the keys and skills that were sent, and no others. `changed`: children for whom the game now plays differently.
  `left_alone`: children who keep an own value for something that was sent. `cleared`: children who lost one. With several keys in one call a child can be in two of them.
- `children_with_own` is `[{id, own: 3}]`: who has settings of their own, and how many. Which ones, and the question grades, are only in the child's own call: the class page and the roster (`own_settings`, the same count) may be on a projector.
- A child's `value` is what really counts, `from` says why, and `own` is what was set for this child (null: nothing). They differ for `voice` while the class has `voiceAnswers` off.
- `skill` is `{id, subject, name, strand, grades, available, extra_grade, standard_code, rule, from, over_limit}`. `standard_code` is the one at the question grade that counts here (or at `extra_grade`), null when there is none (D65). `list` has what the controls need: `{key, label,
  group, type, allowed, default, scope, who, support}`.
- The owner, on the staff of a class, also gets `site`: `[{key, flag, value, label, ...}]`, the numbers for the whole site that only the owner changes (`SettingsList::site()`).
- The three grades: the child's `appearance_grade` can be set here or with the roster's `PATCH`; it is one value. A class code still takes it away (D60).
- "Start this class with the settings from this computer" (PLAT-67): the page sends the device's `qCount`, `fightRound`, `calmMode`, `cocoaBuild`, `roamLimit`, `unlockAllGames`, `currencyMode`, `timeOfDay`, `speechRate`, `readAloud` and `readChoices` as `set`, and
  each skill that is `false` there as `"off"`, right after making the class.

### For the packages that build on this
- The sync (P-09): `Settings\Resolver::forStudent($app, $userId)` gives the config; put its `version` in every sync reply, and the config when the browser's version differs.
- A server check of a switch (gifts, emotes, `social` for the ticket) reads `Resolver::values(Store::ofClass(...), Store::ofChildren(...)[$userId])`.
- A new setting is one entry in the list, and nothing else. Whoever writes settings does it with `Store::save()` inside `Work::run()`, holding the class: it writes the log.
- The owner's numbers are flags: `teacher_gift_week` (coins, 0 to 200; the database refuses more), `student_coin_gift` (coins, 0 to 10) and `student_item_gifts_week` (0 to 5) (D93, D95). Once a week for each classmate is a rule of the gifts package.
  P-47 and the gifts package read them with `$app->flags->get()`. `earnRate` in the config is the flag `earn_rate`, percent, 25 to 400, 100 = the normal pace (D37).
- The log: `settings.class` and `settings.child`, one line for each change, `{key, old, new}`; null = not set, `skill:<id>` for a rule, `extra:<id>` for a skill from another grade.
<!-- P-08: end -->

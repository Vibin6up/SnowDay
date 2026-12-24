# The Snow Day interface

The game and the dashboard reach accounts, saves and reports **only** through these calls (decision D61). The server
answers them today. A local database can answer the same calls in the offline edition, so nothing above this line may
know which one it is talking to. P-03 owns this file from now on: add each call here when it is built.

## Shape of a back end
One function: `send({ method, path, body })` resolves to `{ status, body }`. It rejects only when no answer came at all.

| Caller | Its one adapter file | Back ends |
|---|---|---|
| Dashboard | `teach/js/backend.js` | `teach/js/backends/http.js` (server), `sample.js` (made-up data); `teach/tour/backend.js` (the guided tour: made-up classes, the adult's own account from the server) |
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
  each), `slow_down` 429, `server_error` 500, `maintenance` 503 (also when the database is away), `wrong_site` 503 (the database belongs to the other site of this hosting account: nothing is read or written), `accounts_off` 503.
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
| `GET /health` | none | | `200 {ok, db, migration, cron_age_s, jobs: {nightly, backup}}`; the same shape with `ok: false` and `503` when the database is down (`jobs` is null then) or one of the two jobs is `late` (its timetable has not run it well for 26 hours) or `never`. `ok` means that the timetable ran it; `by_hand` that only a person did, in the last 26 hours. In the first 26 hours after the first migration a job that has not run is `new`. Both are fine for a day; `nightly` also `stopped`: it did not believe the clock, or a restore was not finished, and removed nothing; or `sweep_due`: after going back to an older release nobody has yet looked for what that one may leave behind. `backup` also `stopped`: a database step failed half way, and no backup is made of that. All of these are 503. On a local copy `never` is fine. `cron_age_s` is the age of the older one, null until both have run |
| `GET /bootstrap` | none | | `{accounts_mode: "off"/"optional"/"required", google_client_id, guest_play, picture_login, min_build, server_time, flags: {allow_classless_students, answers_upload, wallet_authority: "device"/"shadow"/"server", neighborhoods: "off"/"saved"/"live", mp_snowball}}`. The rest are true/false; `google_client_id` and `min_build` may be null. No good answer within 4 seconds means `off` |
| `POST /client-errors` | none | `{build, message, stack?, device?}`, 16 KB at most | `204`. `device` is the random id the game made for this browser; 60 reports a day each. Without it, 200 a day for the whole network. Send no names |
| `POST /auth/nonce` | none | `{}` | `{nonce}` and a cookie, good for 5 minutes and one sign-in. Ask for a new one each time Google's button is drawn |
| `POST /auth/google` | none | `{credential, keep?}`: what Google's button gave back; `keep: true` = "Keep me signed in on this computer" (teachers and parents only) | `{state: "signed_in", me}`, `me` as in `GET /me`; or `{state: "needs_role", display_name, answers, csrf, expires_at}`. Errors below |
| `POST /auth/role` | role question open | `{answer, adult?, consent_version?}`. `answer` is one of `answers`. Teacher and parent need `adult: true` and the number of the terms they accepted | `{state: "signed_in", me}`. `domain_blocked` when "no" is closed during the pilot |
| `POST /auth/cancel` | role question open | `{}` | `204`; everything about the person is removed |
| `POST /auth/logout` | any | `{}` | `204`. The page then also calls Google's `disableAutoSelect()` |
| `POST /auth/logout-all` | any | `{}` | `204`; ends the sessions on every device |
| `GET /me` | any | | `{server_time, day: {id, left_s}, user: {id, role, approval, display_name, needs_code, email?}, notice, class: {id, name} or null, csrf, session: {expires_at, idle_expires_at, elevated_until}, flags}` |
| `POST /me/class/join` | any | `{code, confirm_move?, i_am_student?}`; `confirm_move` is the token of the question | `200 {state: "joined", class: {id, name, room_number}, config_rev, needs_house}` or `202 {state: "waiting", class}`. See "Classes" |
| `POST /me/class/look` | any | `{code, i_am_student?}` as for `join` | `{class: {name}}`, for the question "Join Pine Room?". Joins nobody. See "Asking first" |
| `PATCH /me` | student | `{grade}`, 1 to 5: the one grade question of a child with no class | As `GET /me`. `409 grade_locked` once it was answered or after any class, `403 needs_class_code` |
| `GET /teacher/classes` | teacher, parent, owner | | `{classes: [class], may_create, limit, used}`. An adult who waits for approval gets `may_create: false` and no classes. Archived classes are in the list |
| `POST /teacher/classes` | approved | `{name, grade}` and anything `PATCH` takes | `201` the class. `409 class_limit_reached` |
| `GET /teacher/classes/{cid}` | class staff | | The class and `turned_away: {wrong_school, class_full, in_school_class}`: children in the last 30 days |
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
| `GET /teacher/classes/{cid}/agreements` | class staff | | `{needed, open, can_agree, can_add, version, students: [{id, display_name, status, agreement: {version, agreed_at} or null}], withdrawn: [{version, agreed_at, withdrawn_at}]}`. See "The parent's agreement" |
| `POST /teacher/classes/{cid}/students/{sid}/agreement` | class owner | `{version, guardian: true}` | `{agreement: {version, agreed_at}}`. Lets nobody in: that is `/admit`. `409 policy_changed`, `home_closed`, `not_a_home_class`, `not_in_class`, `in_school_class` |
| `DELETE /teacher/classes/{cid}/students/{sid}/agreement` | class owner | `{confirm}`: the child's name as shown | `{withdrawn: true, deleted: "player"/"class"/"nothing", finished}`. `409 no_agreement` |
| `POST /auth/test` | none | `{google_id, keep?}`, such as `seed-teacher-1` | As a sign-in. **Local copy only**: elsewhere the address does not exist. See below |
| `GET /me/tour` | teacher, parent, owner | | `{offered, done: [chapter]}`: what this adult has seen of the dashboard's guided tour, on any computer. Also while waiting for approval |
| `PUT /me/tour` | teacher, parent, owner | `{done?: [chapter], clear?: true}` | As `GET`. Adds ticks; `clear` takes all of them away first. Any call, also `{}`, sets `offered` for good: the page sends `{}` before the tour opens by itself on the first visit of an approved teacher or parent (never the owner, never while waiting), and opens it only after a good reply. Chapters: `start`, `class`, `students`, `child`, `settings`, `help` (the list in `src/Tour/TourCalls.php` and in `teach/tour/steps.js` must be the same) |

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
| `GET /teacher/help-contact` | approved teacher or parent | | `{contact}` from the private config (`help_contact`), null when it is not filled in. Nobody who waits or was denied: anybody with a Google account can do that |
| `GET /owner/health` | owner | | `{as_of, local, accounts_mode, jobs: [{job, state, at, failed?}], server_errors: [{route, error, at, seen, last_at}], crashes: [{build, message, browser, seen, first_at, last_at}], more_crashes, unlikely: [{at, kind, reasons, counted, amount, student}], more_unlikely, days}`: is Snow Day well? `state`: `ok`, `late`, `never`, `stopped`. `unlikely` is `sync_flags`. Facts only; `teach/js/owner-health-more.js` has the words |
| `GET /owner/pending` | owner | | `{pending: [waiting], more, parents_open}`, the longest wait first, 200 at most; `more`: there are others |
| `POST /owner/pending/{uid}/approve` | owner, fresh | `{class_limit?}`, 1 to 10 (10) | `{account, classes}`. `not_waiting`, `parents_closed`, `account_paused` |
| `POST /owner/pending/{uid}/deny` | owner, fresh | `{}` | `{account, classes}`. `not_waiting` |
| `POST /owner/users/find` | owner | Any of `{q, class, domain, role, approval, status, after}`; `{}` = everybody | `{accounts: [account], next}`, newest first, 50 at a time. Send `next` as `after` for more; null = the end |
| `GET /owner/users/{uid}` | owner | | `{account, classes: [{id, name, status, staff_role}], can_remove, merged}`: `merged`: `{at, until, display_name}` when a teacher made two accounts of one child this one, and they can still be taken apart; classes this adult owns or helps in. `can_remove`: this is an empty Google player, which `remove-empty` takes away. So in every reply with `{account, classes}` |
| `PATCH /owner/users/{uid}` | owner, fresh | Any of `{role, approval, status, class_limit, school, home_classes}`. `school`: a school's id marks a teacher as belonging to it ("In the pilot"), null takes the mark away. `home_classes`: true lets this one parent make classes (D108) | `{account, classes}`. See "Changing an account" |
| `POST /owner/users/{uid}/logout-all` | owner, fresh | `{}` | `204` |
| `POST /owner/users/{uid}/take-apart` | owner, fresh | `{}` | `{apart: true, other: id}`: undoes the last "same child", for 30 days. `not_merged` |
| `GET /owner/teacher-codes` | owner | | `{teacher_codes: [teacher_code]}`, newest first, the last 500 |
| `POST /owner/teacher-codes` | owner, fresh | See "Teacher codes" | `201 {code, teacher_code}`. **`code` is shown this once** and cannot be asked for again |
| `GET /owner/teacher-codes/refused` | owner | | `{refused: [{at, reason, account, code}]}`, the newest 50. See "Teacher codes" |
| `GET /owner/teacher-codes/{code}` | owner | `{code}` is the `id`, not the code itself | `{teacher_code, used_by: [{id, display_name, email, approval, at}]}` |
| `POST /owner/teacher-codes/{code}/revoke` | owner, fresh | `{}` | `{teacher_code}`. No new uses; whoever used it stays approved (`PATCH` each one with `approval: "revoked"` to change that). Twice is fine |
| `GET /owner/preassignments` | owner | | `{preassignments: [preset]}`, those still in force |
| `POST /owner/preassignments` | owner, fresh | `{email, role, approval?}` | `201 {preassignment: preset}`. `account_exists` |
| `DELETE /owner/preassignments/{preset}` | owner, fresh | `{}` | `204` |
| `GET /owner/schools` | owner | | `{schools: [{id, name, endings, teachers, children}]}`. `teachers`: marked by hand; `children`: with a picture card made there. See "Schools, and the pilot fence" |
| `POST /owner/schools`, `PATCH /owner/schools/{school}` | owner, fresh | `{name}` | `201` or `200 {school}` |
| `DELETE /owner/schools/{school}` | owner, fresh | `{}` | `204`, for an empty one. `school_in_use` |
| `GET /owner/domain-rules` | owner | | `{rules: [rule]}`; `rule.school`: `{id, name}`, null for a blocked one |
| `POST /owner/domain-rules` | owner, fresh | `{domain, outcome, local_pattern?, priority?, note?, confirm?, school?}`. Without `school` it goes beside the endings of the same family of names (two schools fit: `422` on `school`), else into a school of its own | `201 {rule, waiting_teachers, more}`. `rule_exists`, `ending_is_both`, and the three questions `ending_in_use`, `confirm_staff_ending`, `rules_overlap` |
| `PATCH /owner/domain-rules/{rule}` | owner, fresh | Any of the same fields; `local_pattern: null` takes a pattern away | `{rule, waiting_teachers, more}`, same `id`. One step: the old rule or the new one, never none. Refusals as for `POST` |
| `GET /owner/domain-rules/{rule}/waiting-teachers` | owner | | `{waiting_teachers: [{id, display_name, email, asked_at}], more}`. See "Teachers who waited already" |
| `POST /owner/domain-rules/{rule}/waiting-teachers/approve` | owner, fresh | `{accounts: [id]}`, 1 to 200 ids from that list | `{approved: [id], skipped: [id], waiting_teachers, more}`: the last two are who is left. `not_staff_ending` |
| `DELETE /owner/domain-rules/{rule}` | owner, fresh | `{}` | `204`. Accounts that exist stay |
| `GET /owner/flags` | owner | | `{flags, allowed, others}`; `others`: switches to look at only, changed with `bin/flags.php`. See "Site switches" |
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
`flags`: `{student_signup: "pilot"/"open", parent_approval: "on"/"off", answers_upload: "on"/"off", earn_rate, teacher_gift_week, student_coin_gift, student_item_gifts_week}`. `allowed` has the same names: a list of the words that may be sent, or
`{min, max, step}` for a number. `earn_rate` is a factor, 1 = the normal pace (the flag behind it holds percent). `student_coin_gift`
(0 to 10, 5): coins in a gift from a child to a classmate, 0 = no coin gifts. `student_item_gifts_week` (0 to 5, 2): small items a child may give away in a week (D93, D95). A bad value or an unknown name is `invalid` with the name in `error.fields`.

### The numbers of the first page
`GET /owner/summary`: `{people: {students, teachers, parents, waiting, paused}, signed_in_today: {students, adults}, classes: {active, archived}, codes: {unused, used, refused_last_7_days}, school_day: {today, tz}, as_of}`.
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
- `message`: the owner's exact words while a teacher waits, "Enter teacher code or await approval to unlock class code generation."; for a parent one about looking and trying (D115); another sentence
  after a "no"; null when approved.
- `can_enter_code`: show the code box. False for a parent while parents are held; `note` is then a sentence to show under `message`, otherwise null.
- `asked_at`: when they signed up. `removed_after`: from then on the nightly job may remove the account; null when it never will (see "For the nightly job"). Both null unless waiting.
- `class_limit` is 0 until approved. After a good code: "You can now create up to {class_limit} classes".
- The box takes any case, spaces and dashes, with or without the `T`. On `slow_down` `retry_after` is the wait: 5 wrong tries an hour or 20 a day for one
  account, 300 wrong ones an hour for one network, which is sixty people of one school using up all of theirs. A right code never counts, nor does a try that `slow_down` refused.

### Waiting list and accounts
**waiting**: `{id, role, display_name, email, domain, workspace, staff_ending, approved_from_domain, asked_at, removed_after, can_approve}`. `workspace` is the school's
Google Workspace, null for a personal account. **`domain` null: Google does not vouch for the address**, so ask the person another way. `approved_from_domain`:
how many approved adults share the domain. `email` can be null for somebody who was a student until now: it comes with their next sign-in.
`staff_ending`: the address is exactly one of the staff endings the owner typed; for everybody else the page asks once more before "teacher". `can_approve` is false for parents while they are held.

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
`php server/bin/clean_waiting.php` (or `Owner\WaitingCleanup::run($db, time())`, with `Deletions::$folder` set: each removal is noted in `deletions.log`) removes, with the stored address, adults who signed up 30 days ago or more and were never approved: still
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
- `seal` is 64 hex digits: a key that is the same at each sign-in of this account and is given to nobody else. The game puts a keyed check on what waits on the device ("What waits is sealed"). It is kept while the account's save is open there,
  leaves with it, is never sent back, and opens nothing at the server.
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

**Schools, and the pilot fence.** A **school** is a name the owner typed (`schools`) with its staff endings and its student endings (`school_endings`), which need not look alike.
`Classes\Schools` says who belongs to which:
- an approved **teacher**: the school the owner marked on their row (`school_people`); else the one whose staff ending is exactly their Google Workspace address's; else, as before schools, the one school whose student ending equals their domain or lies below it; when two schools fit, none. A parent has none.
- a **child**: the school of the class where the picture card was made; else the one whose student ending fits the Google account; else none, as for a child the owner let in by address.

While the flag is `pilot`: children with picture cards are made only in a class of a teacher who has a school (`school_not_open`, whose message is the sentence to send to the owner), and a child whose school is known
comes only into a class of that school: by code (`wrong_school`), by a teacher's yes or a move (`other_school`). `domain_lock: "org"` lets the children of the teacher's school in, also when their ending looks different.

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
login_mode*, pin_length*, pictures_locked, pictures_attention, pictures_other_length, google_waiting, max_students*, max_students_cap, student_session_days*, lots_per_neighborhood*, presence_cap*, move_cooldown_min*, allow_guest*, keep_next_year*, tz, school_year,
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
| `403 family_code` | The child is in a school class, and the code is a family class's (below). Nothing is asked or stored |
| `403 removed` | The teacher took this child out, or said no |
| `409 confirm_move` | The child is in another class (D11). `error.fields` is `{from, to, token}`: the two class names, and the "yes". Ask, then send the code again with `confirm_move: token`. The token is good once, for 10 minutes, for this child and these two classes; with any other value the question comes again. Also asked before waiting |
| `403 not_a_student` | A grown-up's account. While its `approval` is `pending`, offer "I'm a student, I have a class code" and send `i_am_student: true`: the account becomes a student's, its address is deleted, and the reply also has `me` with a new `csrf`. The owner's `domain_rules` decide as at sign-in: `staff` or `blocked` for this address is refused (`domain_blocked`), and in the pilot it must be `student` |
| `429 slow_down` | Five wrong codes in 15 minutes or 20 in a day, per account; or a fourth move in a day. Right codes do not count |

Joining gives the child the class's grades. The child is never told one, and `PATCH /me` is closed from then on, also after leaving. A teacher's `appearance_grade` for one
child holds until that child comes in by code again (D60).

**Family classes** (D115). A class that a parent makes is a family class, every other one is a school class, **for good**: it is written down when the class is made (`family_classes`) and does not follow the owner's role.
So `PATCH /owner/users/{uid}` changes nobody from teacher to parent or back while they have a class, archived ones too (`409 role_needs_no_classes`).
- A child who is in a school class cannot go into a family class: not with the code (`403 family_code`), not by `/admit` of an older request, nor by `/move` (`409 in_school_class`, in words for the grown-up). The school class stays as it is. `Enrollments::enter()`
  refuses it too, so a new way in cannot forget it. Nothing about the try is stored but one line a day in the record of changes (numbers and time), which the parent sees as a count in `turned_away.in_school_class`: how many, never who.
  `POST /me/class/look` still tells the child the family class's name, as for every code (D94).
- The other way is an ordinary move: a child of a family class who enters a school class's code is asked `confirm_move` and goes. A child in no class may join a family class. **For teachers:** that is also a child you took out, or whose
  class you archived. Restoring the class does not bring back who joined another one meanwhile.
- No Google account can be added to a child in a family class (`403 family_class`), whoever asks and whoever says yes: a school's Google account must not end up with a player at home.
- What makes an account a parent's is the owner's eye alone: somebody approved as a teacher has school classes.

### The parent's agreement (PLAT-80)
In a family class the parent who owns it agrees for each child, with the version of the privacy policy that was on the screen. Without an agreement of **that parent**, still a parent, for **that child**:
- `POST .../roster/paste` needs `agreement: {version, guardian: true, lines: [1, 2]}` with every line of the list ticked, else `409 agreement_needed` (`fields`: `line_2`) and nobody is made. The preview works without it and stores nothing. `403 only_the_parent` for a co-teacher.
- the class code gives `202 waiting` whatever `join_mode` says. Stored is the request, as in a class that takes children by approval.
- every call about that child (`{sid}`) answers `409 agreement_needed`, but agreeing, `/admit` (which needs the agreement), `/remove` and `DELETE .../roster`. A new call is refused too unless its `Route` says `beforeAgreement`. The list shows the name and the status, nothing more; the live view, the settings page,
  `google-links`, `cards`, `give-all` and `reset-all` leave the child out. The reports leave the child out too (`Reports\Filters`): numbers, files and the view for the board.
- a child who is in the class all the same, because `OLDEST` was raised, waits: sessions answer `401`, sign-in `403 grown_up_first`, and the name is not on the picture pad. Nothing is changed or deleted; the agreement brings everything back.

**Open or closed** (`open`). Open needs both: the privacy page has its part for classes at home (`Agreement::IN_POLICY`; `legal/check_legal.py` keeps page and server the same), and the switch `parent_approval`. Closed: no agreement, nobody added or let in (`409 home_closed`), and a class code
gives `joining_locked` and stores nothing. Who is in plays on, and taking back works. On a developer's computer `'home_classes' => true` in the private config acts as if the page had the part. `can_add`: a list of names would be taken (the pilot fence is the same as for a teacher). `needed: false`: a school class, where none of this applies.

**Taking back** ends the child's sessions and place in all family classes of this parent at once. `deleted: "player"`: the whole account goes, as with `bin/delete_student.php`. Only for a player this very agreement made (a name the parent added) who was never in anybody else's class; entering a school class
ends that for good, also when that class is deleted later. `"class"`: only what this parent's family classes collected goes (answers, games, totals, settings, alerts). The player stays, with its name, character, saved game, grade and coins, also those from home; a child who is in a school class plays on there, and one with a
school's Google account can sign in and play in no class, as before any class. `"nothing"`: never was in. `agreement.deletes` says beforehand which it will be. Every take-back is noted in `deletions.log` and done again after a restore (`bin/data/TakenBack.php`). `finished: false`: the nightly job does the rest tonight.

**An agreement also ends** when the request it was made for ends (taken back by the child, turned down, run out), when the child is in no class of the parent's any more because the class was deleted, and when the parent's account is gone or no parent's. A child who moves to a school class keeps it on record, and the
parent can still take it back; while the parent's class is archived, restore it first.

`Agreement::VERSION` is raised together with the page. `Agreement::OLDEST` only when every parent must agree again: until then their children wait.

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
| `POST /auth/roster/names` | none | `{code}` as typed | `{taps, names: [{handle, display_name, badge}]}`. `badge`: see "The badge". `taps`: how many places the pad draws, 3 or 4. Nothing else about the children. `code_not_found`, `slow_down` |
| `POST /auth/roster/sign-in` | none | `{code, handle, pictures: ["fox", "sled", "fox"]}`, in order, three or four | `{state: "signed_in", me}`, exactly as after Google. Errors below |
| `GET /teacher/classes/{cid}/roster` | class staff | | `{picture_login, allowed, alert_at, students: [{id, locked, wrong_tries, last_wrong_at, attention, badge}], no_card: [id]}`: the children with pictures, and those who have none yet; `id` as in `/students`. `allowed: false`: the owner has it off. See "What the class page shows" |
| `POST /teacher/classes/{cid}/roster/paste` | class, not a viewer | `{names, dry_run: true}`, then `{names, students}` | See "The list". `200` the preview, `201 {students: [{id, display_name}], seats_left}` |
| `GET /teacher/classes/{cid}/roster/cards` | class, not a viewer | | `{code, cards: [card]}`, by name. **Shows the pictures**: only on the print sheet and when the teacher asks, never on a page that may be on a projector |
| `POST /teacher/classes/{cid}/roster/give-all` | class, not a viewer | `{}` | `{code, made: [id], cards}`: a card for everybody who has none. `cards` is the whole class. Nobody else's pictures change and nobody is signed out |
| `POST /teacher/classes/{cid}/students/{sid}/roster/reset` | class, not a viewer | `{}` | `{code, card, linked}`: new pictures, as many as the class has now (`pin_length`). The old ones, the lock and all sessions of the child end at once. For a child without pictures: the first ones, and nothing ends |
| `POST /teacher/classes/{cid}/roster/reset-all` | class, not a viewer | `{}` | `{code, linked: [id], cards}`: the same for everybody in the class, with or without pictures. `linked`: see "Adding Google" |
| `POST /teacher/classes/{cid}/roster/{sid}/unlock` | class, not a viewer | `{}` | `{unlocked: 1}`, or 0 when there was nothing to clear. The child may try again with **the same pictures**; sessions and `wrong_tries` stay |
| `POST /teacher/classes/{cid}/roster/unlock-all` | class, not a viewer | `{}` | `{unlocked: 30}`: the same for the whole class |
| `PUT /teacher/classes/{cid}/roster/{sid}/badge` | class, not a viewer | `{badge}`, 0 to 71 | `{badge, swapped_with}`: the id of the classmate who had it and now has this child's old one, or null |
| `POST /teacher/classes/{cid}/students/{sid}/same-child` | class, not a viewer | `{child: id, dry_run?}`: the other one | `{done, keeps, kept, put_away, until, print_card}`. The Google account then counts as added (`linked`), so `DELETE .../google-link` takes it off at any time; while the other account is there (`apart_until` in `google-links`) it waits in that one for `take-apart`. One of the two has a card, the other Google. The game that began first is kept and gets both sign-ins; the other account is closed, and removed after 30 days. `print_card`: the kept one had a card of its own, the other card is dead. `same_needs_both`, `not_in_class`, `family_class` |
| `DELETE /teacher/classes/{cid}/students/{sid}/roster` | class, not a viewer | `{}` | `204`. As `/remove`; for children with pictures only. `/admit` takes them back, with the same pictures |

**card**: `{id, display_name, pictures: [three or four ids], locked, badge}`. `pictures` is null when the server cannot read them (its `csrf_key` was changed): offer a reset.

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

### The badge
A shape in a color beside each name, on the pad and on the card, for a child who cannot read. `badge` = shape * 6 + color, as listed in `teach/img/badges.json`. **It is no secret:** drawn by chance or picked by the teacher, never worked out
from the pictures, and no shape is one of them. Different for everybody in a class (up to 72). It stays when the pictures are reset. Show 12 names a page.

### The twelve pictures
The game draws them and says the word. The ids and their order are fixed (`Auth\Pictures::LIST`). `gift` shows a snow shovel: the id stays, because cards that are made already hold it.

| id | say and print | id | say and print | id | say and print |
|---|---|---|---|---|---|
| `snowman` | snowman | `penguin` | penguin | `cookie` | cookie |
| `sled` | sled | `fox` | fox | `cocoa` | cup of cocoa |
| `mitten` | mitten | `owl` | owl | `gift` | shovel |
| `star` | star | `fish` | fish | `tree` | tree |

The server picks them at random, in order; the same one may come twice.

**Three or four** is the teacher's choice for each class: `pin_length` in `PATCH` and in every reply about the class, 3 when nothing was chosen. Three make 12 x 12 x 12 = **1,728**, four **20,736**. It counts for *new* cards.
Cards that exist keep their own number and go on working until they are reset; `pictures_other_length` in the class says how many those are (offer `reset-all`). `taps` is 4 when the class has four, or while any card of it still has four.
**The pad:** draw `taps` places. With 4, show a "Go" button from the third picture on, because an older card may have three; with 3, send after the third. Let a picture be tapped twice. The wrong number of pictures is one wrong try, with the same words as any other.

### Who can be kept out, and by whom
**What refuses right pictures is the child's own lock:** five wrong tries, on all devices together. A right try sets that count back. Five guesses at one child: 5 in 1,728 (0.3%), or 5 in 20,736 (0.02%).
No number of wrong pictures refuses anybody else. When a class has had 30 in 10 minutes, or a network 150, the class page is told (`alert_at`), and the log.

**What a nuisance can do:** whoever has the class code can lock its children, all 30 in seconds. `unlock-all` is the one-tap cure, and all cards stay good; a new class code (`regenerate-code`) keeps an outsider from doing it again.

**Class codes that do not work** are counted per network (an IPv4 address, an IPv6 /48): 300 in 10 minutes of the clock, which is 150 children who each mistype twice. Nothing an ordinary school does reaches it, so on the first morning no right code is held up. After that, until those 10 minutes end, `slow_down` for every code **except of a class that was used in that network in the last 30 days**: its names were
asked for, a child signed in, or its staff opened the class page (`GET .../roster`) or the cards there. Such a class goes on, whatever other codes anybody in the network tries. Only a class that is quite new to the network can have to wait, 10 minutes at most: opening the class page at school once prevents that.
Its memory is one row in `rate_limits` for each class and network, a keyed hash of the two, with no address in it.

**What somebody who tries out codes learns:**
- Within the limit: whether a code is a class with picture login. 300 tries in 10 minutes, **43,200 a day** for each network, among 64 million codes: with the pilot's 20 classes, one found in about 74 days of trying without a pause; with 1,000, about two in three days. A hit shows a list of first names with an initial.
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
| `POST /owner/users/{uid}/remove-empty` | owner, fresh | `{}` | `{removed: true}`: deletes an **empty** Google player for good. Noted in `deletions.log` beside the private config, as every deletion, so that a restored backup does not bring it back. `409 player_not_empty` for anybody else |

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
{"version": "0f3a...", "settings": {"appearance_grade": 5, "qCount": 5, "santa": true, ...}, "qs": {"math": "b5b0d72c", "ela": "e7d0c637"}, "skills": {"math": [{"t": "1c0e93b2"}, {"t": "ab011015", "r": 1}], "ela": [...]}}
```
- **No question grade, level, skill id, standard code, or where a value came from** (D60). `appearance_grade` is the looks-like grade: character size, coins and stars need it. It is null for a child
  without a class who has not picked a grade yet; then `skills` is `{}` and the game asks (`PATCH /me`).
- `skills` is the whole list of what may be asked. A subject that is not there is not asked. `t` stands for one skill at one question grade; the list is sorted by `t`, byte by byte (in JS plain `<` on the strings, never as numbers: `298707e5` comes before `61847998`), which says nothing. `r` is there only for a skill
  to ask often (`1`) or only now and then (`2`).
- `qs` is the question level of each subject that is in `skills`, as a code and never in words: `token("math", level)` and `token("ela", level)` with the function below, where level is `1` to `5` or the text `"K"`. It is what the game keeps in
  `player.qs`: copy it there as it is, or look up which of the six levels has that code and call `SD.Q.setLevels({math: "K", ela: 2})`. Apply it with `skills`, at a question break. Never show it, and never put it in a section or an event.
- **The level K** (D85: spoken questions with picture answers, for a child who cannot read yet) is `0` in the database and in the teacher's calls, and the letter `K` in every code: `m0_count` at K is `token("m0_count", "K")`. For a subject at K,
  `skills` holds the ten K skills' codes (seven in math, three in ELA) less those switched off, and an added skill of grade 1 to 5 if the teacher added one. No other child ever gets a K code. `appearance_grade` is never K.
- `firstRunTutorial` (true / false, `true` by default, for a class): may the first-time tour start for a child who has not had it (D84, D97). `questionVoice` (`"auto"` by default / `"tap"`, for a class or one child): do spoken questions
  play by themselves or wait for a tap (D105). Both are in `settings`.
- **How the game reads `t`.** Once, at the start, it makes a table of every pair of a skill and a grade that it has: `SD.Q.realSkills()` and each skill's `grades`, and `SD.Q.PIC_SKILLS` at `"K"`: 126 pairs today (124 with a standard code). The key is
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
  store that here. The game has no switch for those three yet, so what the teacher set counts. `voiceAnswers` off means that the game never opens the microphone, for nobody in the class.

### Changing
- `set` is `{key: value}` with the exact type: `"5"` is not `5`. In a class, `null` goes back to the site's value; the three grades and `subject_mode` cannot be null there. `q_grade_math` and `q_grade_ela` are 0 (the level K) to 5, `appearance_grade` 1 to 5. One wrong key and nothing is saved; `error.fields` names each.
- `skills` is `{skill id: "auto" / "focus" / "review" / "off" / null}`, `standards` is `{"3.CA.6": rule}` and means every skill with that code at the question grade of this class or child. A skill named by itself
  wins. An id or code the game does not know is refused (`skills.<id>`, `standards.<code>` in `fields`). So is switching on a skill that has no questions at the question grade; `off` and `null` are fine at any grade, and so is every rule for
  the ten K skills (`server/config/k_skills.php`) and the kindergarten codes: a grade 1 class can hold one child at K. At another level than K they count for nothing. A new
  question grade in the same call counts first.
- `extra` (one child only) is `{skill id: grade}` and adds a skill from another grade on top, such as `{"m3_area": 3}` for a child at grade 5; `null` takes it off. It must be a skill and grade that the game has; K skills cannot be added this way (set the level to K). The class's "off" does
  not stop it, the child's own does.
- Focus: four skills in a subject at most, for a class and for a child (`fields.skills`). When a later class change would bring a child above four, the child's own come first and the last ones of the class count as auto for that child:
  the reply counts such children in `children.over_focus_limit`, and in the child's own call those skills have `over_limit: true`, `rule: "auto"`, `from: "class"`.
- `422 all_skills_off`: a subject in use would have no skill left. A child can still end there through a new class or grade: then the other subject is asked, or, with nothing left at all, every skill of the grade.
- **Set all** leaves children's own values alone. With `clear_children: true` it takes away the ones for the keys and skills that were sent, and no others. `changed`: children for whom the game now plays differently.
  `left_alone`: children who keep an own value for something that was sent. `cleared`: children who lost one. With several keys in one call a child can be in two of them.
- `children_with_own` is `[{id, own: 3}]`: who has settings of their own, and how many. Which ones, and the question grades, are only in the child's own call: the class page and the roster (`own_settings`, the same count) may be on a projector.
- A child's `value` is what really counts, `from` says why, and `own` is what was set for this child (null: nothing). They differ for `voice` while the class has `voiceAnswers` off.
- `skill` is `{id, subject, name, strand, grades, available, extra_grade, standard_code, rule, from, over_limit}`. `standard_code` is the one at the question grade that counts here (or at `extra_grade`), null when there is none (D65); a K skill always has its own, and `grades: [0]`. `list` has what the controls need: `{key, label,
  group, type, allowed, default, scope, who, support}`. A setting that the game cannot obey yet is not in `list` (`hidden` in `server/config/settings.php`, with the reason), so no page shows it.
- The owner, on the staff of a class, also gets `site`: `[{key, flag, value, label, ...}]`, the numbers for the whole site that only the owner changes (`SettingsList::site()`).
- The three grades: the child's `appearance_grade` can be set here or with the roster's `PATCH`; it is one value. A class code still takes it away (D60).
- "Start this class with the settings from this computer" (PLAT-67): the page sends the device's `qCount`, `fightRound`, `calmMode`, `cocoaBuild`, `roamLimit`, `unlockAllGames`, `currencyMode`, `timeOfDay`, `speechRate`, `readAloud` and `readChoices` as `set`, and
  each skill that is `false` there as `"off"`, right after making the class.

### For the packages that build on this
- The sync (P-09): `Settings\Resolver::forStudent($app, $userId)` gives the config; put its `version` in every sync reply, and the config when the browser's version differs.
- A server check of a switch (gifts, emotes, `social` for the ticket) reads `Resolver::values(Store::ofClass(...), Store::ofChildren(...)[$userId])`.
- A new setting is one entry in the list and one line in `C.TABLE` of `js/core/sync.js`, which says where the game keeps it (or `hidden` in the list, until the game can obey it). `tools/test_settings_reach.py` changes every one and watches the game. Whoever writes settings does it with `Store::save()` inside `Work::run()`, holding the class: it writes the log.
- The owner's numbers are flags: `teacher_gift_week` (coins, 0 to 200; the database refuses more), `student_coin_gift` (coins, 0 to 10) and `student_item_gifts_week` (0 to 5) (D93, D95). Once a week for each classmate is a rule of the gifts package.
  P-47 and the gifts package read them with `$app->flags->get()`. `earnRate` in the config is the flag `earn_rate`, percent, 25 to 400, 100 = the normal pace (D37).
- The log: `settings.class` and `settings.child`, one line for each change, `{key, old, new}`; null = not set, `skill:<id>` for a rule, `extra:<id>` for a skill from another grade.
<!-- P-08: end -->

<!-- P-09: start -->
## Sync: saves that follow the account, and what a child did
The game plays from its own save, as today. Signed in, it also tells the server what happened and what was chosen, about every 30 seconds, and a device that has never seen the child starts from the
server's copy (C1). Three calls. The game-side client (`js/core/net.js` and the save adapter) is built from this section alone.

| Call | Sign-in | Send | Reply |
|---|---|---|---|
| `POST /sync` | any, not waiting for a class code or for approval | A batch, below. 256 KB and 200 events at most | `200`, below. `409 wrong_account`, `413 too_many_events`, `413 too_many_sections`, `413 too_large`, `400 bad_request`, `422 invalid`, `429 slow_down`, `403 needs_class_code`, `503` |
| `GET /me/save` | the same | | `{server_time, account, wallet, inventory, sections: {name: {rev, value}}, once, gifts, games: {<game id>: {plays, best}}}`: all five sections, the rest as in a sync reply |
| `GET /teacher/classes/{cid}/live` | class staff | | `{server_time, day, students: [{id, here_now, place, game, questions_today, coins, last_seen}]}`, and `cut: true` should the list ever be too long for one reply |

Adults may play too: an approved teacher, parent or the owner syncs like a child, into a wallet marked as test play, and is in no class total.

### The batch
```
POST /api/v1/sync
{"account": "k3v9x2m4p7q1", "client_time": 1798992000123, "build": "2027.01.3", "config_version": "0f3a...",
 "events": [
   {"id": "0193f6a2-7c1e-7b3a-9d2e-4f5a6b7c8d9e", "seq": 41, "t": 1798991990000, "type": "answer",
    "d": {"skill": "ab011015", "q": "7 x 8 = ?", "choices": ["54", "56", "64"], "picked": "56", "right": "56", "ok": true, "tries": 1, "ms": 4200, "game": "sled", "ctx": "card"}},
   {"id": "0193f6a2-7c20-7111-8a00-1b2c3d4e5f60", "seq": 42, "t": 1798991990050, "type": "coins", "d": {"amount": 3, "reason": "answer", "place": "sled"}}],
 "sections": {"look": {"rev": 4, "value": {"hairStyle": "ponytail", "hat": "hat:bear"}}, "porch": {"rev": 2}}}
```
| Field | Type | Meaning |
|---|---|---|
| `account` | text, required | `user.id` of `GET /me` **as it was when the queue was made**. Kept with the queue on the device. Another account signed in = `409 wrong_account`, nothing read |
| `client_time` | whole number, required | The device's clock **at the moment of sending**, unix ms, read from the same clock as every `t`. The server dates an event by its own clock less `client_time - t`: see "A wrong clock" |
| `build` | optional | The game's version, **16 letters at most**: one to four numbers with dots, then if wanted `-` and one of `a`, `b`, `rc`, `dev`, `pilot`, `test` with up to three digits (`2027.01.3`, `2027.01.15-rc1`). It is for the owner's report and **never a reason to refuse**: anything else, of any length or type, is kept as `other` |
| `config_version` | text, optional | The `version` of the config the device has. The reply then has the whole config only when it differs |
| `events` | list, optional, 200 at most | Things that happened. Order does not matter |
| `sections` | object, optional, 8 names at most | Things chosen, by section name. More names: `413 too_many_sections`, nothing stored |

**An event** is `{id, seq, t, type, d}`:
- `id`: a **UUID** (36 letters with hyphens; capitals and small letters are the same id), made by the device when the thing happens and stored with it. `crypto.randomUUID()` is fine; a version 7 id
  (time first) is kinder to the server's index and is what the examples show. The server knows an event by (account, `id`) and by nothing else, and **reads nothing out of an id**: no id is too old or too new.
- `seq`: whole number from 0, optional. A counter of this tab or device that only goes up. It orders events with the same `t`; nothing more.
- `t`: the device's unix ms when it happened. Required.
- `type` and `d`: an object, as JSON at most **2048 bytes for an `answer` and 512 for every other type** (`event_too_big`). A field that is not listed below is dropped before anything is stored, in every table; its bytes still count against the day's budget ("Limits").

| `type` | `d` | What the server does |
|---|---|---|
| `coins` | `amount` 1 to 500; `reason`: `answer` (learning coins: a right answer), `play` (in a game, not for an answer), `finish` (end-of-game bonus), `found` (lying about in town or a game), `bonus` (weekly bonus and the like); `place`: a game id of `tests/payouts.json`, or `town` | One ledger row; the balance goes up. Base coins, before any grade scaling (D37). A place the server does not know is flagged and stands in the ledger as `other` |
| `purchase` | `item`: an id of `server/catalog.json` (an old alias is fine), **else `unknown_item`**; `price` 0 to 100000: base coins the device charged | One ledger row, the balance goes down, the item is owned |
| `collect` | `key`: **a key of `server/once.json`, else `unknown_key`**: `flake1`, `flake2`, `flake3` (the golden snowflakes of the town: once each school day, 1 coin), `ach:<achievement id>` and `reward:<achievement group>` (once for good). `coins` 0 to 500, optional. `day`: the game's school day then, optional. `scope` and `item` may be sent and decide nothing | Takes the key. Pays `coins` as found coins, at most what the list has for the key. **The prize is the server's:** `reward:<group>` gives the item `server/once.json` names for that group, whatever the device says |
| `santa` | `flyby`: the id of this fly-by, the same in every tab and on every device: **`d<school day as 8 digits>-<number of the visit>`, such as `d20270104-2`**. That form is stored and comes back in `once.today` as it is. Any other id of 1 to 24 of `a-z 0-9 _ -` is taken too and still counts once, but is kept only as a digest (`x` and 12 hex digits), which is what `once.today` then shows: a word a device made up is stored nowhere; `present` 0 to 2: which one; `part`: `catch` (default) or `bonus` (the bonus question); `coins` 0 to 500 (0: an ornament, no coins) | Takes the fly-by (or its bonus) once, pays `coins`. One present for each child and fly-by (D70). **Santa pays on four visits a school day: 5 for the present and 20 for its bonus question, 100 a day at most; the bonus question pays only when the present of the same visit paid, and an ornament visit pays nothing** ("Every code"). Twelve fly-bys a school day at most (`claim_limit`) |
| `game_end` | `sid`: a UUID made when the game starts; `game`: a game id of `server/catalog.json`, **else `unknown_game`**; `secs` 0 to 14400; `score`, `right`, `total`, `coins`, `quit`: optional | One play: plays, best score, time. The coins of the game travel as `coins` events; `coins` here is only for the record |
| `session` | `kind`: `start`, `beat` (every sync while playing), `end`; `place`: `town`, `lodge`, `home`, `game`, `shop` or `menu`; `game`: a game id; `secs` 0 to 600: active seconds since the last one; `tier`: `low`, `mid` or `high`; `fps`: optional. **A `place`, `game` or `tier` that is none of these is left out** (the event still counts): the live view shows ids of these lists and nothing a child could type | "Here now" for the teacher, and active minutes |
| `gift_received` | `gift`: the `id` of a gift in `gifts` | The child has seen it: it is not sent again |
| `answer` | Below | One answer row, with the question's words, and the totals |

**An answer.** `skill` is the 8-letter token `t` of "Settings" and of `SD.Q`'s table: **never a skill id, a grade or a standard code**, in this call or any other from a child's browser (D60, D73).
| Field | Type | |
|---|---|---|
| `skill` | 8 hex letters, required | A token this server does not know is kept as "unknown" (`ok`, flag `unknown_skill`), in no total |
| `ok` | true/false, required | Right at the first try |
| `game` | word, required | Where: a game id of `server/catalog.json`, or `town`, `lodge`, `home`. Any other word is kept as `other` |
| `q`, `choices`, `right` | text 200; list of 12 texts of 40 at most; text 40 | The question as the game made it, its choices, the right answer. Longer text is cut. Kept 90 days (D34), for the child's teacher. These three are the only free text the sync stores at all. Half an emoji or a broken byte in any of them: `bad_text` |
| `picked`, `picked2` | text 40 | The first and the second pick. **Kept only when it is one of `choices`, or a number** (digits with `. , : / % $ + - * = < >` and spaces: a time, a price, a fraction). Anything else a child typed is stored as `other`: typed words are in no table |
| `final_ok`, `tries` | true/false; 1 to 50 (default 1) | Right in the end, how many tries |
| `ms`, `wms` | 0 to 600000 | Time to the first answer; time the whiteboard was open |
| `ctx` | `card` (default), `inworld`, `santa`, `refresher`, `placement`, `review`, `mp`, `event` | Where the question came up. `refresher` and `placement` are stored and in no total |
| `rt` | `choice` (default), `typed`, `order`, `build`, `numline`, `tiles`, `inworld`, `voice` | How it was answered |
| `ra`, `wb`, `rushed`, `no_answer`, `timed_out` | true/false, default false | Read-aloud used, whiteboard used, answered too fast to have read it, no answer given, time ran out. A rushed answer is stored and counted apart; one with no answer is stored and in no total |
| `hints`, `sid` | 0 to 50; the `sid` of the game | Optional: hints used, the play it belongs to |
| `item` | digits, in up to three groups of 12 joined by `.`, `:` or `-` (`417`, `12.99812`) | Optional: the question's number in its bank, or the seed it was made from. Never a skill id (D73). Anything else is stored as `other` |
| `err`, `err2` | a word of the server's list of mistakes (`Sync\Catalog::MISTAKES`; the question bank adds its tags there) | Optional: the kind of mistake. A word that is not on the list is stored as `other` |

### The reply
```
{"server_time": 1798992000456, "day": {"id": "2027-01-04", "left_s": 31200}, "next_sync_s": 30, "account": "k3v9x2m4p7q1",
 "results": [{"id": "0193f6a2-7c1e-7b3a-9d2e-4f5a6b7c8d9e", "r": "ok"}, {"id": "0193f6a2-7c20-7111-8a00-1b2c3d4e5f60", "r": "ok"}],
 "wallet": {"balance": 128, "rev": 57}, "inventory": ["hat:bear", "ride:skates"],
 "sections": {"look": {"r": "ok", "rev": 5}, "porch": {"r": "take", "rev": 3, "value": {"door": "red"}}},
 "config": {"version": "0f3a..."},
 "once": {"day": "2027-01-04", "today": ["collect:flake3", "santa:d20270104-2"], "ever": ["collect:ach:first_coin"]},
 "gifts": [{"id": "g4be0c1d2e3f4a5b6", "coins": 25, "reason": "great_effort", "at": 1798990000000}]}
```
- **`results` is always there and always complete**, whatever else is: one entry for each event, **in the order sent**. `id` is null when the event's id was not one. `r` is:

| `r` | Means | The device |
|---|---|---|
| `ok` | It counts now. `flags`, when there, lists what was unlikely about it (pilot: counted and reported) | Removes it from the queue |
| `dup` | The server had it already; nothing changed. `was`: `ok` or `refused`, the first verdict | Removes it |
| `refused` | It will never count, however often it is sent. `code` says why. **Never for the device's clock, and never for anything the device cannot help**: a refusal means a bug in the game or a made-up event | **Drop**: removes it and never sends it again. Takes `wallet` and `inventory` of this reply as the truth when the server decides (see "Coins") |
| `held` | Not stored, and not the event's fault. `code`: `answers_off` (answer storage is switched off), `daily_limit` (the account's budget for today is used up), `try_later`; and only with `ledger_enforce` on: `day_full` (today's coins are full), `coins_held` (a purchase whose coins wait), `clock_wait` (its time is a guess). Always with `retry_after`: seconds | **Hold**: keeps it, with the same `id`, and sends it again after `retry_after` seconds (for `daily_limit`, `day_full` and `coins_held` that is the start of the next school day). Held is never dropped by the server; a device may drop an event that was held on 30 days in a row, and reports that to `/client-errors` |

- **`partial: true`** (rare): the verdicts are complete, but a part of the rest could not be read or would not fit, and is **missing** from this reply: any of `wallet`, `inventory`, `sections`, `config`, `once`, `gifts`. The device
  takes `results` as always, changes nothing for a part that is missing, and gets it with the next sync (a section it tried to save has no answer: it sends that section again) or from `GET /me/save`. Once events are stored the
  server always answers 200 with their verdicts: no fault after that point can turn a stored batch into an error the device would send again for ever.

- `wallet.balance` is the sum of the ledger: base coins. `inventory`: every item id the account owns, sorted.
- `sections`: an answer for each name that was sent, below.
- `config`: `{version}` when `config_version` matched, else the whole config of `GET /me/config` (`version`, `settings`, `skills`): a teacher's change arrives with the next sync. Apply it at the next question break.
- **`day` is today, for everything that happens once a day**: `id`, and `left_s` seconds until the next one begins. There is one school day for the whole site, midnight to midnight in the time zone of the config value `default_tz`; no class (`tz` of a class only
  shows it), child or device chooses it. `GET /me` and `GET /me/save` carry it too. The game counts on from it with a clock nobody can set and keeps it with the save, so a device clock that is wrong, or in another zone, changes nothing; a guest has the device's own day.
  Close to midnight (10 minutes) the server takes the day an event names: `flyby` does, and `collect` in the optional `day` (`2027-01-04`). Paid presents that arrive late, after days without a network, count for their own day: four for each of the last 14.
- `once`: `day` is the school day. `today`: keys taken on that day, `collect:<key>` and `santa:<flyby>` (`santa:<flyby>:q` for its bonus). `ever`: `collect:<key>` taken for good.
  **Before paying for a once-only thing the game looks here**, so a second tab or device does not offer it again.
- `gifts`: coin gifts not yet shown. The coins are in `balance` already. Show each, then send `gift_received`. `reason` is the code of a fixed sentence (D43).
- `next_sync_s`: wait this long before the next sync. At least 5 seconds between two, whatever happens.

### Every code
**What the device does with each code** is one of three things, and every code below says which. **Drop**: take the event out of the queue and never send it again. **Hold**: keep it, with the same `id`, and send it again after
`retry_after`. **Retry**: nothing was looked at; send again as the row says. No code leaves a queue that can never empty: one bad event is dropped by itself and never blocks the events beside it.

Whole batch (the usual error shape, nothing stored):
| Code | Status | The device |
|---|---|---|
| `wrong_account` | 409 | **Hold, under its own account: never sends this queue under this sign-in.** Keeps it for the account that made it and tells nobody. 14 days after the sign-out, by the server's clock and only while another account is signed in there, answers, plays, heartbeats and choices go; coins, purchases and finds (numbers under a random id) stay until they are sent |
| `too_many_events` | 413 | **Retry in pieces**: `fields.max_events` says how many fit |
| `too_many_sections` | 413 | **Retry without the extra names**: `fields.max_sections` says how many names fit (there are five) |
| `too_large` | 413 | **Retry in halves** |
| `bad_request` | 400 | The body could not be read at all (cut off, not JSON). **Retry in halves, never the same bytes twice**; sections go in a request of their own. A batch of ONE event that still gets this: **Drop** that event and report it to `/client-errors`. So a broken event is found and dropped in a few steps, and the rest of the queue goes through. (Half an emoji or a broken byte in a text does not get this: see `bad_text`) |
| `invalid` | 422 | A bug: `fields` names `account`, `client_time`, `events` or `config_version`. The same rule as `bad_request`: **Retry in halves**; a batch of one that still gets it is **dropped** and reported |
| `needs_class_code` | 403 | **Hold**: shows "enter your class code"; keeps the queue |
| `forbidden` | 403 | **Hold**: an adult who waits for approval plays on the device only |
| `slow_down`, `maintenance` | 429, 503 | **Retry** the same queue after `retry_after` seconds (and at least 30). Keeps playing |
| `not_signed_in`, `accounts_off` | 401, 503 | **Hold**: plays on the device; keeps the queue for the next sign-in of the same account |

One event, `refused`, always. **The device: Drop, every one of them.** The first nine are found when the event is read: nothing of it is kept, sending it again gets the same answer, and `sync_days.dropped` counts it for the owner.
| Code | Why |
|---|---|
| `bad_event` | A field is missing, of the wrong type or out of range; or the event is not an object |
| `bad_text` | A text of an answer (`q`, a choice, `picked`, `picked2`, `right`) holds half an emoji (a lone `\ud83d`, which is what `JSON.stringify` writes for a text that was cut in the middle of one) or a byte that is no UTF-8. Only this event is refused: the others of the batch count. Cut texts by whole characters (`Array.from(text).slice(0, n).join("")`) and it never happens |
| `bad_id` | `id` is not a UUID |
| `bad_amount` | `amount`, `coins` or `price` is not a whole number in its range (below zero, a fraction, text, too big) |
| `unknown_type` | `type` is not one of the eight |
| `event_too_big` | `d` is over 2048 bytes (an answer) or 512 (any other type) |
| `unknown_item`, `unknown_key`, `unknown_game` | A purchase of an item that is not in `server/catalog.json`; a `collect` whose key is not in `server/once.json`; a `game_end` for a game the catalogue does not have. In every mode, and nothing of the event is kept |
| `claim_limit` | A thirteenth fly-by (or thirteenth bonus) on one school day |
| `already_owned` | A purchase of an item the account has. Nothing is paid: the other device's purchase stands |
| `session_seen` | A `game_end` with a `sid` that is stored already |
| `unknown_gift` | A `gift_received` for a gift that is not this account's, or is over ten weeks old |
| `wallet_full` | The balance would pass 1,000,000 |

One event, unlikely. **During the pilot (`ledger_enforce` off) these come as `flags` on an `ok` event: it counts, and the owner gets a report.** With `ledger_enforce` on, a `coins`, `purchase`, `collect`
or `santa` event with a flag is `refused` (**Drop**), `code` is its first flag, and nothing changes. In every mode the notes `late`, `future`, `clock` and `unknown_skill` never refuse anything, and an answer, a play or a heartbeat is
never refused for a flag. And three cases are not refused but `held` (**Hold**), because the event may be honest and the server cannot tell yet:
- `day_full`: its only flag is `over_today`. It counts on a later day.
- `clock_wait`: its time is a guess (note `future` or `clock`) and all that is wrong is `over_minute` or `over_day`. A rate judged on a guessed time takes no coins away; it comes again in ten minutes.
- `coins_held`: a purchase whose only flag is `cannot_afford`, while coins of this account wait for tomorrow (today's coins are full, or coin events of the same batch were held). It is paid when they are in.

| Flag | Why |
|---|---|
| `over_event_max` | More than this place pays at once. In a game: twice the figure of `tests/payouts.json` (`answer`: its highest for one answer; `play` and `found`: 1; `finish`: the top bonus). 25 for `town`, 150 for `bonus` (the weekly bonus), what `server/once.json` has for a `collect` key, 5 for a Santa present, 20 for its bonus question. A raised `earn_rate` raises them |
| `over_minute`, `over_day` | With this event, over 200 base coins in one clock minute or 1000 on one school day, by the time the event names (at `earn_rate` 100; both move with it) |
| `over_today` | With this event, over 1000 base coins have **arrived** from this account on this school day, whatever days the events name. A made-up date gets around `over_day`, not around this. Enforced, it holds the event until tomorrow (`day_full`) and refuses nothing: a child who played a week without a network gets a day's worth each day |
| `santa_limit`, `santa_soon` | A paid present (`part: catch`, `coins` over 0) when four were paid already on that school day, or more have arrived than four for each of the last 14 days of the account (D78: Santa pays on four visits a day, after that an ornament); or the third paid one within 6 minutes. Two close together are honest: one may wait at the child's door (never two, D100) while the next lies on the ground, and fly-bys are 10 minutes apart (D51) |
| `unknown_place` | `place` is no game of the payout table and not `town` |
| `not_for_sale`, `wrong_price`, `locked_item`, `cannot_afford` | A purchase: the item is a prize or free, costs something else, needs an item the account does not have, costs more than the balance (pilot: the item is kept and the coins that are there go) |
| `not_a_prize` | A `collect` that names an `item` other than the one `server/once.json` gives for its key. The list's prize is what is given |
| `once_taken` | The key, the fly-by or its bonus was taken already, on any device |
| `no_catch` | A Santa bonus without the present of the same fly-by |
| `unpaid_visit` | A Santa bonus with coins for a fly-by whose present paid nothing: an ornament visit (the fifth of a day and later) pays no bonus either. So a day of Santa is 4 x (5 + 20) = 100 base coins at most |
| `late`, `future`, `clock` | Notes, never a refusal. After the correction by `client_time` it happened over 7 days ago (believed); over 2 minutes ahead of now, or over 60 days ago (not believed: its time is a guess, see "A wrong clock"). An answer's verdict does not carry these: its row has the mark |
| `unknown_skill` | An answer whose token this server does not know. Never refused |

One section (in `sections` of the reply; a section is no queue, so none of these can hold anything up):
| Code | Why | The device |
|---|---|---|
| `bad_section` | The value is no object, is over 8 levels deep, names a skill, a standard or a question grade, has no whole `rev`; or the sections could not be read at all (then under the name `other`) | **Drop this save**: keeps its own copy, reports to `/client-errors`, and sends the section again only when the child changes it |
| `section_too_big` | Over the bytes of its section | The same |
| `unknown_section` | A name that is none of the five. Answered once for all such names, under `other`, with `n`: how many | **Drop**: stops sending that name |
| `conflict`, `take` | Not refusals: the server has another revision | Takes the server's `value` and `rev` |

### Sections
`look` (2048 bytes), `equip` (4096), `porch` (8192: porch, yard and house), `prefs` (2048: what the child may change for themselves), `progress` (16384: tutorial steps, places seen, which games are open). The game decides what is
inside. Coins and items are never in a section.
- `{"rev": n, "value": {...}}` is a save: "I had revision n and changed it to this". The server has n: stored, answer `{"r": "ok", "rev": n + 1}`. The server has another: **nothing is stored**, answer
  `{"r": "conflict", "rev", "value"}` with the server's copy. The device takes that copy; the last save the server accepted wins, section by section. The same `value` again (a reply was lost) is `ok` with the revision it has.
- `{"rev": n}` with no value is "this is what I have". The answer is there only when the server has another revision: `{"r": "take", "rev", "value"}`. A new section starts at `rev` 0 and `{}`.
- Send a section only when it changed, and `{"rev": n}` for the others at the start of a session and every few minutes.
- `value` is an object, 8 levels deep at most. No skill id, no standard code, no key `grade` and none that starts with `q_grade` or `question_grade` (D73). Else `{"r": "refused", "code": "bad_section"}`; over its bytes
  `section_too_big`. The other sections of the request are not held up.
- **A section holds the game's own ids, numbers and switches, and nothing a child typed** (D60, D73). A text, and the name of a field, is stored only when it is one of: a word of `server/words.json` (every id word of the game's scripts: `ponytail`,
  `mini_pine`, `hairStyle`, `porchLeft`; made by `python3 tools/export_words.py`), an id of `server/catalog.json` or a key of `server/once.json`, a colour (`#f2c9a0`), a number or a date as text, or empty. **Any other text is stored as `other`,
  and a field with any other name is left out.** The save is still `ok`, and `cleaned` in its answer says how many texts and fields that were: `{"r": "ok", "rev": 5, "cleaned": 2}`. The device keeps its own copy as it is; another device gets
  the cleaned one, and the game's own "is this a known id" checks turn `other` into the default. So: a pet's name the child typed, the name of a system voice, a sentence hidden in dots (`you.are.silly`) do not travel. `practice` and `history` are the fields with a shape of their own, below. A new look, item or save
  field in the game needs `export_words.py` run in the same commit; `server/tests/sync/` fails until then.
- **`progress.practice`** is `player.practice`, what a child still has to practise at the K questions (D106): `{"n": 41, "at": {"12": [3, 1, 2, 44]}}`, numbers only. `at` has spots 0 to 51, each `[right, wrong, need, due]`, at most 9999, 9999, 9
  and 1000000000. Bigger numbers are cut to that, and any other spot, field or shape is left out (counted in `cleaned`), so it stays under 1,700 bytes. **`progress.history`** is how the child does in each skill, so that a sign-out or another
  computer loses nothing: `{"at": {"<code>": [right, answers, right in the last two weeks, answers in the last two weeks, the last four tries]}, "next": "<t>"}`. A code is `token(skill id, "*")` with the function of "Settings"; `next`, when there, is the `t` of the
  refresher lesson that waits. "The last four tries" is one number of the game (`js/core/remediation.js`): 16, + 1, 2, 4, 8 for a miss at the last try, the one before..., + 32 while the skill's lesson stands in line behind `next`; under 16 = misses in a row, from an older game. The server only keeps it. Only codes of skills this server has, five numbers of at most 99999 each: anything else is left out and counted in `cleaned`; about 4,000 bytes at most. The counts of two devices add up: a device takes a `take` or `conflict` as
  "what the server has above what we had in common last", and sends the sum. **`progress.mathScaffold`** is `player.mathScaffold` (when the helper charts open by themselves): numbers and switches. **`progress.townSeen`** is `player.townSeen`, with the first-time tour in `tour: {v, step, done}`.
- A request names 8 sections at most (`413 too_many_sections`). A name that is none of the five is never said back: all of them together get one answer, `"other": {"r": "refused", "code": "unknown_section", "n": 3}`.

### The promise: every event counts once
The same batch sent ten times, in any order, in pieces, at the same moment from two devices, or again a week later, changes coins, items, answers and totals **once**. All that one event does is stored together or not at all. One broken event
does not stop the others of its batch. Two devices of one account end with the sum of what both did. So:
- **When in doubt, send again.** No reply, a timeout, a 5xx, a closed tab: the event stays in the queue with the same `id`, and goes out with the next sync. Never make a new id for an old event.
- Remove an event only on `ok`, `dup` or `refused`.
- The server keeps every event id it has stored for **400 days** (the bare id and its verdict; the flagged payloads, the day's keys and counters go after 90 days, raw answers too, D34). An event may arrive any time: no queue is ever too old to send.
  What is not covered, said plainly: an event the server stored, whose reply was lost, and which the same device sends again for the first time over 400 days later would count a second time. A device that syncs once in 400 days cannot get there; a made-up
  event gains nothing by it that a new id would not give, and the ceilings hold either way. Keys taken for good (`ach:`, `reward:`) are kept for ever.

### A wrong clock
A Chromebook's clock may be days ahead or a year behind, and no child can mend it. **No event is refused, held or dropped for its time or for the time in its id.**
- The device sends `t` (its clock when it happened) and `client_time` (its clock when it sends). The server takes `client_time - t`, how long ago it was, which is right whatever the clock shows, and counts that back from **its own** clock. A device
  that is three days ahead, 61 days behind or at the year 1970 gets every event taken, counted once and dated right (`tests/sync/attacks_test.php`, part 5).
- Only a clock that was **set between** the event and the sending makes that sum wrong. Then: a result over 7 days back is believed (`late`: a real week offline looks the same). A result over 2 minutes ahead of now (`future`) or over 60 days
  back (`clock`) is not believed, and its time is a **guess**: the newest such event of the batch is taken to have happened now, and each other one as long before it as the device's own clock says they were apart, which is right whatever the
  clock showed. So forty minutes of play stay forty minutes and no ceiling sees them as one moment. All three are notes on an `ok`.
- **A corrected clock costs no coins.** With `ledger_enforce` on, an event whose time is such a guess is never refused for `over_minute` or `over_day`: it is `held` with `clock_wait` and looked at again. (`tests/sync/round2_test.php`, part 5:
  40 minutes of play on a clock a year behind, set right before the sync, keeps all its coins.)
- So the device must read `t` and `client_time` from the same clock (`Date.now()`), and need not know the right time.
- Ceilings hold against made-up dates because they count twice: by the day an event names and by the day it arrives (`over_today`, `santa_limit`). A guess cannot be used to get around them either: `over_today` counts what arrives, whatever its time.

### Offline, and two children on one Chromebook
- The queue belongs to the account that made it: store it under `account` (`sd.queue.<account>`), and send it only while `GET /me` gives that same id. A guest's play has no account and is never sent; whether a guest's save is taken into a new account is the game's
  question to the child, and then goes as new events made at that moment.
- **What waits is sealed.** After a sign-out without a network the queue lies on a shared computer, where the next child could change it with the browser's tools. So each event there has `m` = HMAC-SHA-256 (hex, key = the bytes of `seal`) of the text
  `["<account>",{"d":...,"id":...,"seq":...,"t":...,"type":...}]`, its fields in the order of the alphabet at every depth, without spaces; the unsent sections have one of the same kind. At the account's next sign-in, whatever has no good one is thrown away,
  never sent, and reported as a number (`sync: no good seal 7` in the client errors: on a computer nobody has tampered with that is a fault to look into). A whole save that lies on the computer for an account is believed only when the page started with that account
  signed in. The seal guards what waits **after a sign-out** and nothing else: beside an open save, also one of a tab that was only closed, lies its key. The text above is fixed now: a release that writes it another way throws away what waits from before. The order of events is their `seq`, which is under the check. The server needs to do nothing: it cannot tell a forged event of a signed-in child from a real one in any case ("Coins").
- **A sign-out is over when the server has said so.** The device marks it before it sends anything (`out` in `snowDay.account.v1`). While that mark is there, no page of the site (game, `/teach/`, `/teach/owner/`) treats the browser as signed in, and the
  first thing any of them sends is `POST /auth/logout` (with the `csrf` of `GET /me`; `401` means it is over already); only then anything else, a new sign-in included.
- Signing out does not delete a queue. Another child signing in sees and sends nothing of it. The server checks again: `wrong_account`.
- On sign-in on a device with no save of that account: `GET /me/save`, start from it, then sync. With a save of the same account: sync; take `wallet`, `inventory` and every `take` and `conflict`.
- Cap the queue at 6000 events (about two busy weeks without a network); beyond that drop the oldest `session` events first, then nothing: stop queueing answers and keep coins, purchases, finds and plays. The server takes 2000 a school day from one
  account (`daily_limit`, "Limits"), so a full queue is in after three days, coins first. A browser without IndexedDB keeps 2000.

### Coins (shadow mode for the pilot)
Every change of coins is a ledger row, and the balance is their sum. During the pilot (`wallet_authority` is `device` or `shadow`) the game shows its own number and the server keeps the ledger from the same events; a **new** device loads the server's
`balance` and `inventory`. When `wallet_authority` is `server`, the game shows `wallet.balance` of each reply plus what is still in its queue. Ledger sources, so found coins and learning coins stay apart in every report:
`learn` (reason `answer`), `play`, `finish`, `found` (reason `found`, and every `collect`), `bonus`, `santa_catch`, `santa_question`, `shop` (purchases), `teacher_gift` (the gifts package).

### What the save system of the game must provide
1. **An event id made before the result shows.** The id and the event are written to the device's queue first; then the coin flies. A crash in between gives an event that is sent later, never a payment without one.
2. **A UUID** for each event (`crypto.randomUUID()`, or version 7 from `Date.now()` and `crypto.getRandomValues`), and a counter `seq` for each tab that only goes up.
3. **The once-only keys**, the same on every device: `collect` keys **from `server/once.json`** (made from the game's own tables by `python3 tools/export_once.py`; a new find in the game means running it, and the tests fail until then), and the fly-by id from the school day and its number. This is the home of the once-only claim for each Santa fly-by across tabs and devices (asked
   for by the Santa package): the first `santa` event of a fly-by takes it, a second one is `once_taken`, and `once.today` tells every tab.
4. Coins as separate `coins` events with their `reason` and `place`: this is the home of the ledger types for found coins and learning coins (asked for by the economy package).
5. The queue under its account id, kept through sign-out, reload and offline days; sections with their revisions; `config_version`.
6. One sync at a time for each device (wait for the reply or 20 seconds), `next_sync_s` apart, one more on `pagehide` with `fetch(..., {keepalive: true})` and at most 60 KB.
7. Nothing in a section or an event that says a skill id, a question grade or a standard code.
8. Texts cut by whole characters (`Array.from(text).slice(0, n).join("")`), never in the middle of an emoji (`bad_text`). Nothing a child typed in a section: a pet's name and the like stay on the device, or become a pick from a list of the game's.
9. What to do with each code: "Every code" says Drop, Hold or Retry for every one. An event that gets a code this list does not have is held and reported to `/client-errors`.

### Limits
- One batch: 200 events, 8 section names, 256 KB. One event's `d`: 2048 bytes for an answer, 512 for the others. One event: 500 coins, a price of 100000 at most. One wallet: 1,000,000. `build`: 16 letters.
  Every stored field is tried at its longest in `tests/sync/round2_test.php`, part 1.
- One account, on one school day (counted by the day things **arrive**, in `sync_days`): **2000 stored events and 1.5 MB** (1,572,864 bytes) of `d` as sent; over either, the rest is `held: daily_limit` with `retry_after` to the next school day.
  12 syncs a minute for all its devices together, 20 `GET /me/save` a minute, and 40 a minute of the live view for one teacher (`429 slow_down`). 200 rows a day on the owner's list of unlikely events (later ones still carry their flags
  in the reply). One network (a school): 3000 syncs a minute.
- **What one account can hold has an end**, because every list comes from the server's own tables: items of `server/catalog.json` (145 today; a reply lists 400 at most), keys of `server/once.json` (3 a day, 25 for good), 12 fly-bys and
  12 bonus questions a school day, 9 games, 5 sections of 32,768 bytes together, 20 waiting gifts in one reply. Measured on an account that holds all of it (`tests/sync/attacks_test.php`, which fails when a number is passed):

| Reply | Largest, a hard ceiling | Measured |
|---|---|---|
| `GET /me/save` | **48 KB** | 38.4 KB |
| `POST /sync`, 200 flagged events from a device with no section and no config | **96 KB** | 64.5 KB |
| `POST /sync` with nothing to send and nothing new to get | **12 KB** (stated, not a ceiling of its own) | 5.5 KB |
| `GET /teacher/classes/{cid}/live` | **64 KB** | 35.2 KB for a class of 255, the most seats a class has |

- **The ceilings are checked on the way out of every call** (`Sync\Reply`), not only measured. A sync reply that would pass 96 KB leaves parts out, in this order, until it fits, and says `partial: true`: `sections`, `config`,
  `inventory`, `gifts`, `once`; the verdicts always stay. A live list that would pass 64 KB is cut and says `cut: true`. A reply that is still too big is not sent (500, with its size in the log). A made-up section name is
  never said back, so no request can make its own reply big: 12,000 made-up names get `413` in 67 bytes.
- One sync is one transaction of a bounded number of statements, whatever the batch: 42 at most for a full batch of every kind with a section saved (52 with the sign-in check, the flags and both limits around it), 13 with nothing to send;
  one more when the batch had events that were refused at reading (the day's count of them). Which kinds of events a batch has moves that by one or two; how many it has moves nothing. `tests/sync/limits_test.php` measures it and fails when 200
  events take more than 10. For its ceilings a batch reads the ledger only in the stretches of time its events are in: 12 stretches and 5,000 rows at most, however far apart the events are.
- A day's total of coins in the report tables (`daily_student_stats.coins_earned`, `coins_spent`, `daily_game_stats.coins`) stops at 65,535, the most its column holds; the wallet and the ledger are exact beyond that.
- A database that is away or held up gives `503 maintenance` with `Retry-After` within 5 seconds, and nothing half done.

### Live facts for the teacher
`GET /teacher/classes/{cid}/live`: one row for each child of the class, in the roster's order. `here_now`: a sync in the last 2 minutes. `place` and `game`: where, while here: **only** `town`, `lodge`, `home`, `game`, `shop`, `menu` and the game ids of
`server/catalog.json`, or null. The page has its own label for each id and shows no other text from this call. `questions_today`: answers on the class's school day,
rushed ones included. `coins`: the balance. `last_seen`: unix ms, or null. No name (the roster has it), **no skill, grade or level**: it may stand on a projector. Ask every 30 seconds at most.

### For the packages that build on this
- The nightly job (P-15) calls `Sync\Retention::purge($db)` until every number it returns is under 5000: event ids go after 400 days; flagged events, a day's keys and a day's counters after 90. It takes no time from its caller: it reads the
  **database's** clock, notes each run in `app_kv` (`sync.purged_at`), and when that clock is more than 36 hours past the last run, or behind it, it deletes nothing and returns `held: clock_jumped` until a person has looked and calls
  `purge($db, true)`. The first run ever only notes the time (`held: first_run`). **A held clean-up is not silent:** every run that was not held writes `cron.sync_purge` (unix seconds) to `app_kv`, the mark `GET /health` reads for a
  nightly job, so the site turns unwell 26 hours after the last good run; a held run writes a line to the error log and `sync.purge_held` (since when; `Sync\Retention::held($db)` reads it). The nightly job should treat `held: clock_jumped` as a failed step.
- **Where a child's rows are** (for the deletion scripts and the export; every one has `user_id` with `ON DELETE CASCADE`, except where said): `sync_events`, `sync_flags`, `sync_days`, `once_claims`, `wallets`, `wallet_ledger`, `inventory`,
  `player_profiles`, `game_sessions`, `game_stats`, `answer_events`, `answer_details` (through `answer_id`), `daily_student_stats`, `daily_skill_stats`, `daily_game_stats`, `skill_state`, `student_live`; read here and written by the gifts
  package: `gift_recipients`; and `users.last_active_day`. In `rate_limits` three bucket names carry an account's number: **`sync:60:u<user id>`**, **`save:60:u<user id>`** and **`live:60:u<user id>`** (the row is gone a minute later). `sync_ip:60:<keyed hash>` is a network, not a
  person. The day's count of events is in `sync_days`, not in `rate_limits`.
- The owner's page reads `sync_flags` (SCHEMA.md) for unlikely events; `enforced = 1` were refused. Its `payload` holds numbers, switches and words of the server's own lists only (a game, a place, an item, a find; a fly-by by day and number
  or as a digest): never a question, an answer, or any other text a device sent. `sync_days.dropped` counts, for each account and day, the events that were refused at reading and left no other trace.
- **Nothing a child types into the game is stored by this package** (D60, D73; `tests/sync/round2_test.php`, part 4, sends a marked word in every field and searches every table). The one free text kept is the question as the game made it
  (`answer_details`: its words, its choices, its right answer), which D34 keeps for 90 days for the child's teacher.
- Gifts: the giving call writes `gifts`, `gift_recipients`, the wallet and a ledger row `gift:<id>` in one piece of work; the child's side (waiting gifts, "seen") is here.
- The payout table the rules read is `server/payouts.json`, a copy of `tests/payouts.json` made by `python3 tools/export_payouts.py`; the once-only finds are `server/once.json`, made by `python3 tools/export_once.py` from `js/core/town.js`
  (`Town.addSecret`) and the achievements of `server/catalog.json`. The words a save section may hold are `server/words.json`, made by `python3 tools/export_words.py` from the game's scripts. `--check` of all three runs in the tests and fails when a copy is stale. The weekly bonus (150), a town payment (25) and Santa's numbers are not in a table yet: they are in `Sync/Rules.php`.
- `Sync\SyncCall::sync($app, $userId, $batch, $sections)` is the whole sync without the web around it, for tests and for a local back end.
<!-- P-09: end -->

<!-- P-25: begin -->
## Reports
What the numbers mean, in words for a teacher: `server/REPORTS.md`. An example reply of every call: `server/tests/contract.json`, `reports`. All are `GET` under `/teacher/classes/{cid}/reports`, for the staff of the class
(viewers too; a parent for a class of their own). Never for a student's session (`forbidden`); another class is `not_found`.

| Call | Beside the filters | What comes back |
|---|---|---|
| `/options` | | What the filter bar offers: `today`, `first_day` with anything in it (or null), `answers_from`, `subjects`, `skills` with their `levels` and standard codes, `levels`, `games`, `students` (id, name), and the numbers of the `rules` |
| `/summary` | `safe` | `totals`; `before`: the same for the equally long time just before, with its own `students_active` (`no_answer` null when that time is not whole); `students`, `students_active`, `days_active`; `play` (games, seconds); `by_subject`, `by_level`, `by_game`, `by_game_from`; `few`, `few_why`, `few_before` (see `safe`) |
| `/daily` | `by`, `safe` | By day beside the total. `by`: `all` (default), `student`, `subject`, `skill`, `level`, `game`. A row has its name, `students`, `total`, and `cells`: `[place in "days", questions, right_first, right_second, wrong, rushed, no_answer]` in the order of `columns`. By student: paged, everybody is in it |
| `/skills` | `safe` | A row for each skill and level: counts, `students`, `bands` and `trends` (how many students in each), `trend` of the class |
| `/students` | paged | A row for each student: counts, `active_days`, `last_day`, `bands` (how many skills in each), and `math` and `ela` with the `level` they work at and the trend there |
| `/matrix` | paged | The mastery map: `skills` across; `rows` of students with `cells` `{skill, level, questions, right_first, first_try, band, score, answers, days, last_day, trend}`. A skill at two levels is two cells. No cell = never practised |
| `/students/{sid}` | | One student: `totals`, `before`, `active_days`, `play` (games, seconds, coins), `subjects` with every level worked at and when, `strongest` and `next_steps` (three skills at most), `skills` with mastery, trend and `days` (cells as in `/daily`, with the date itself), `days`, `games` |
| `/students/{sid}/answers` | `limit` 1 to 100 (50), `after` | The single questions, newest first: `question`, `choices`, `picked`, `second_picked`, `right_answer`, `result` (`right_first`, `right_second`, `wrong`, `no_answer`), `rushed`, `counts` (false: in no total), `hints`, `whiteboard`, `game`... `next`: send it as `after`; null = the end |
| `/export.csv` | `kind`, `safe` | A CSV file, made on disk and sent whole, so a year of a full class fits a host with 128 MB. `kind`: `students`, `student_skills`, `student_days` (day by skill), `class_skills`, `class_days`. `safe` for the last two. 30 an hour; the log notes each. A plain link works: `<a href download>` |

**Filters**, the same for all, all optional: `from`, `to` (`2027-01-15`; default the last 14 days, a year at most; a day to come becomes today), `students` (ids, with commas), `subject` (`math`, `ela`), `skills` (ids), `levels`
(`K,1,2`; `0` is K too), `game`. 60 ids at most in one list. `limit` (1 to 100, default 60) and `offset` where it says "paged"; `next` is the next offset or null. A filter that is unknown or wrong: `422 invalid`, `fields` names it.
Every reply repeats them: `range` `{from, to, asked_from, today, no_answer_from}` and `filters`.

- **Counts** are always `questions`, `right_first`, `right_second`, `wrong`, `rushed`, `no_answer`, `first_try` (percent), `answer_s`, `average_s`, `helped` (with a hint), `whiteboard`. `questions` = the next three added up; `rushed` and `no_answer` stand beside
  them. **`first_try` is null below 5 questions: write "3 of 4", or "not enough answers yet".** Never work out a percentage in the page.
- **Mastery** is `{band, score, answers, days, last_day}`: `band` is `none`, `not_enough`, `help`, `getting`, `ontrack` or `mastered`; `score` is null for the first two. It stands on the last day of the range, whatever the first day is.
- **Trend** is `{trend, before, now}`: `improving`, `steady`, `slipping`, `not_enough`; the two percentages of the halves, or null.
- **Levels** are numbers, 0 is K: show `level_name`. The list may grow; read it from `/options`.
- **One game** (`game=`): from the single answers, so 90 days back at most (`range.from` is then later than `asked_from`; show that). No mastery and no trend (null), `before` is null when its time is not whole, and `/matrix` refuses it.
  **"By game" with a filter on skills, subject or level** is from single answers as well: `by_game_from` (one student: `games_from`) is the first day it knows, null when all of it is too old; `/daily?by=game` then says
  so in `range.from`, and refuses dates that are all too old. Print it when it is later than `range.from`.
  `by=game` with no filter on skills, subject or levels knows questions and right first tries only: the other cells are null. With such a filter `by_game` goes 90 days back at most and has no `plays`.
- `play` is null with a filter on subject, skills, levels or game: time in games belongs to a whole day.
- `no_answer` is known from `range.no_answer_from` on. When that is later than `from`, say so.
- **Days without anything are not in `days`.** Leave a gap; do not draw a zero.
- **A skill** has an `id` (`skill`) and a `code` (8 letters, `/options` gives both). `skills=` takes either. Put only the code into an address: an id begins with its level (D73).
- **`safe=1`: the form for a projector.** No student, no level (`by_level` null), no standard code, the code in place of a skill's id, and **no number about fewer than 5 students** with a counted question. Lines: `withheld` says how many are
  missing; days: `withheld_days`; `/summary` as a whole: `few` true, and `totals`, `students_active`, `days_active`, `play` null, the lists empty; the time before: `few_before` true and `before` null.
  A whole reply is withheld as well (`few` true, in all of them) when the filter would let somebody subtract: when one picked skill by itself, or everything a filter on skills, subject or game leaves
  out, is about 1 to 4 students in these dates. `few_why` then names the kind of filter: `skills`, `subject`, `game`. **Not closed, and accepted:** two date ranges typed by hand that differ by a day,
  and two charts compared box by box. In `bands` and `trends` a group of 1 to 4 is null, and so is the next smallest when the number could be worked out from the others: write "some". Everything else about reports is for the teacher's own screen: with "Hide names"
  or "Show big" on, ask with `safe=1`. A call without that form answers `422`.
- **Who is in it:** students active in the class now, with what they did while in this class (`REPORTS.md`). A student who left: `409 not_in_class`; in the filter `students`: `422`, in the same words as an id that never was. An archived class: `409 class_archived`.
- `429 slow_down` after 90 reports in a minute. Wait until the teacher stops moving a filter before you ask.

### For the packages that build on this
- `Reports\Source` has every query, `Filters` decides whose numbers may be read, `Counts` and `Progress` hold the rules. A new report uses these four; it does not write a second definition.
- For the tests and the screens: `python3 server/dev.py seed-reports` adds two classes with 8 weeks of play. `server/README.md` names the students to look at.
<!-- P-25: end -->

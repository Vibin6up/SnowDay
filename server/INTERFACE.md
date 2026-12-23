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
| `GET /health` | none | | `200 {ok, db, migration, cron_age_s, jobs: {nightly, backup}}`; the same shape with `ok: false` and `503` when the database is down (`jobs` is null then) or one of the two jobs is not `ok`: each is `ok`, `late` (no good run for 26 hours) or `never`. On a local copy `never` is fine. `cron_age_s` is the age of the older one, null until both have run |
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
| `PATCH /me` | student | `{grade}`, 1 to 5: the one grade question of a child with no class | As `GET /me`. `409 grade_locked` once it was answered or after any class, `403 needs_class_code` |
| `GET /teacher/classes` | teacher, parent, owner | | `{classes: [class], may_create, limit, used}`. An adult who waits for approval gets `may_create: false` and no classes. Archived classes are in the list |
| `POST /teacher/classes` | approved | `{name, grade}` and anything `PATCH` takes | `201` the class. `409 class_limit_reached` |
| `GET /teacher/classes/{cid}` | class staff | | The class and `turned_away: {wrong_school, class_full}`: children in the last 30 days |
| `PATCH /teacher/classes/{cid}` | class, not a viewer | Any of the fields marked * below | The class |
| `POST /teacher/classes/{cid}/regenerate-code` | class, not a viewer | `{}` | `{code}`. The old code stops at once; nobody leaves |
| `POST /teacher/classes/{cid}/archive` | class owner | `{}` | The class, now without a code or children. Requests wait, and nobody can answer them until it is back |
| `POST /teacher/classes/{cid}/restore` | class owner | `{}` | The class with a new code. `409 restore_window_passed`, `class_limit_reached` |
| `DELETE /teacher/classes/{cid}` | class owner | `{confirm}`: the class name, typed exactly | `202 {deleted: true, finished}`; for good. `409 archive_first` |
| `GET /teacher/classes/{cid}/students` | class staff | `?status=active` (default), `pending`, `removed`, `left`, `all` | `{students: [student]}` |
| `PATCH /teacher/classes/{cid}/students/{sid}` | class, not a viewer | `{display_name?, appearance_grade?}`; grade `null` = as the class | `{student}`. `409 not_in_class` |
| `POST /teacher/classes/{cid}/students/{sid}/admit` | class, not a viewer | `{}` | `{student}`. `409 class_full`, `in_another_class`, `code_needed`, `request_expired`. See "Who may do what" |
| `POST /teacher/classes/{cid}/students/{sid}/remove` | class, not a viewer | `{}` | `{student}`. Also the "no" to a request. `409 not_in_class` |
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
| `GET /owner/pending` | owner | | `{pending: [waiting], more, parents_open}`, the longest wait first, 200 at most; `more`: there are others |
| `POST /owner/pending/{uid}/approve` | owner, fresh | `{class_limit?}`, 1 to 10 (10) | `{account, classes}`. `not_waiting`, `parents_closed`, `account_paused` |
| `POST /owner/pending/{uid}/deny` | owner, fresh | `{}` | `{account, classes}`. `not_waiting` |
| `POST /owner/users/find` | owner | Any of `{q, class, domain, role, approval, status, after}`; `{}` = everybody | `{accounts: [account], next}`, newest first, 50 at a time. Send `next` as `after` for more; null = the end |
| `GET /owner/users/{uid}` | owner | | `{account, classes: [{id, name, status, staff_role}]}`: classes this adult owns or helps in |
| `PATCH /owner/users/{uid}` | owner, fresh | Any of `{role, approval, status, class_limit}` | `{account, classes}`. See "Changing an account" |
| `POST /owner/users/{uid}/logout-all` | owner, fresh | `{}` | `204` |
| `GET /owner/teacher-codes` | owner | | `{teacher_codes: [teacher_code]}`, newest first, the last 500 |
| `POST /owner/teacher-codes` | owner, fresh | See "Teacher codes" | `201 {code, teacher_code}`. **`code` is shown this once** and cannot be asked for again |
| `GET /owner/teacher-codes/{code}` | owner | `{code}` is the `id`, not the code itself | `{teacher_code, used_by: [{id, display_name, email, approval, at}]}` |
| `POST /owner/teacher-codes/{code}/revoke` | owner, fresh | `{}` | `{teacher_code}`. No new uses; whoever used it stays approved (`PATCH` each one with `approval: "revoked"` to change that). Twice is fine |
| `GET /owner/preassignments` | owner | | `{preassignments: [preset]}`, those still in force |
| `POST /owner/preassignments` | owner, fresh | `{email, role, approval?}` | `201 {preassignment: preset}`. `account_exists` |
| `DELETE /owner/preassignments/{preset}` | owner, fresh | `{}` | `204` |
| `GET /owner/domain-rules` | owner | | `{rules: [rule]}` |
| `POST /owner/domain-rules` | owner, fresh | `{domain, outcome, local_pattern?, priority?, note?}` | `201 {rule}`. `rule_exists` |
| `DELETE /owner/domain-rules/{rule}` | owner, fresh | `{}` | `204`. Accounts that exist stay |
| `GET /owner/flags` | owner | | `{flags: {student_signup: "pilot"/"open", parent_approval: true/false}}` |
| `PUT /owner/flags` | owner, fresh | `{student_signup}` | As `GET`. `parent_approval` cannot be changed here |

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
| `rule_exists` | 409 | The same domain and pattern: remove the old rule first |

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

**account**: `{id, role, approval, approved_via: "code"/"owner"/null, approved_at, status: "active"/"suspended", display_name, email, domain, workspace, login: "google"/"roster",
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
preset never does. They may sign up and wait. It is switched with `php server/bin/flags.php parent_approval on`, not from a screen.

### Teacher codes
To make one, all optional: `{label, grants, class_limit, max_uses, expires_in_days, bound_email, bound_domain}`.
- `label`: a note for the owner, 80 letters, no `@`. `grants`: `teacher` (the default), `parent`, `any`. `class_limit` 1 to 10 (10). `max_uses` 1 to 500 (1).
  `expires_in_days` 1 to 90 (30); offer 7, 30 and 90.
- `bound_email` or `bound_domain`, not both. The address is kept as a fingerprint only and never shown again, so suggest a `label`; it takes one use.
  A tied code works only for a Google Workspace or Gmail address. `bound_domain` fits the domain or the Workspace, exactly.

**teacher_code**: `{id, label, ends_with, state: "open"/"used_up"/"expired"/"revoked", grants, class_limit, max_uses, uses, bound: "address"/"domain"/null, bound_domain,
created_at, expires_at, revoked_at}`. `ends_with` is the last four signs. `code` looks like `T-7KQM-X4RP`: eight signs of `A-Z 2-9` without `I L O`.

"Copy email text" is made by the page, which knows its own address: "Here is your Snow Day teacher code: {code}. Sign in with your Google account at {address of /teach/},
choose Teacher, and enter the code. It works until {expires_at}."

### Roles set beforehand, and school rules
**preset**: `{id, hint, role, approval, created_at, expires_at}`. `role` student, teacher, parent; `approval` `approved` (the default for teachers), `pending` (always for parents: `approved` is `invalid`), or `none` for students. Used at
the first sign-in, for Workspace and Gmail addresses only, or gone after 90 days. The same address again replaces it. `hint` is `da…@school.example`, for a student `@school.example`.

**rule**: `{id, domain, outcome, local_pattern, priority, note, created_at}`. `outcome` `student`, `staff` (asked "teacher or parent?", no "No"), `blocked`. `local_pattern`: a regular expression
for the part before the `@`, such as `\d+` for addresses that are numbers; without `@`. `priority` -100 to 100 (0): the highest is tried first, then the one with a pattern.
A `student` rule is what lets the pilot school's children in while `student_signup` is `pilot`; it is refused for gmail.com.

### For the nightly job
`php server/bin/clean_waiting.php` (or `Owner\WaitingCleanup::run($db, time())`) removes, with the stored address, adults who signed up 30 days ago or more and were never approved: still
waiting, or denied. What the owner does meanwhile does not restart the 30 days. It also removes presets that ran out, or whose address belongs to an adult's account by now. **Skipped and counted** in its output, whatever their age: anybody
approved now or ever (also when set back to waiting or denied since), anybody whose role the owner set (so every former student), paused accounts, and anybody with a class, a part in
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
Google id (`app_kv` `owner_sub`). A row in `role_preassignments`. The highest rule in `domain_rules`. A domain
with `student` or `students` as a whole word between two dots (`student.school.example`): a student. Everybody else is asked. All but the first need a domain that Google itself vouches for: a Workspace account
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
login_mode*, max_students*, max_students_cap, student_session_days*, lots_per_neighborhood*, presence_cap*, move_cooldown_min*, allow_guest*, keep_next_year*, tz*, school_year,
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
- The owner's numbers are flags: `teacher_gift_week` (coins, 0 to 200) and `student_gift_week` (gifts, 0 to 3), which can go below what D43 and D44 say and never above, because the database refuses it.
  P-47 and the gifts package read them with `$app->flags->get()`. `earnRate` in the config is the flag `earn_rate`, percent, 25 to 400, 100 = the normal pace (D37).
- The log: `settings.class` and `settings.child`, one line for each change, `{key, old, new}`; null = not set, `skill:<id>` for a rule, `extra:<id>` for a skill from another grade.
<!-- P-08: end -->

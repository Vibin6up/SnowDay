# The Snow Day database

One schema for accounts, classes, saves, coins, answers and reports. It is made by the files in `server/migrations/`:

| File | Makes |
|---|---|
| `0001_init.sql` | 40 tables. Plain SQL that MySQL 8, MariaDB 10.6+ and a local SQLite database can all hold |
| `0002_ledger_append_only.sql` | One trigger: a coin ledger row can never be changed |
| (`bin/migrate.php`) | `schema_migrations`, the runner's own list of applied files |

This page reconciles audit 11 (PLAT-52 to PLAT-59), the dashboard additions (DASH-50), the multiplayer changes (MP-31),
the answer record (L-09 and P-10 share it), rulings X12 and R16, and decisions D1-D63. Where they disagreed, the
decision won, and the difference is listed under "What changed from audit 11".

**Before you change anything:** a merged migration file is never edited. Add `0003_<what>.sql`. Keep the rules in the
next section, add your table to the lists on this page, and run the three checks at the end.

## Rules every table keeps

| Rule | Why |
|---|---|
| `ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci` on every table, written out | MySQL 8 and MariaDB have different defaults |
| Ids, codes and other machine text are `CHARACTER SET ascii COLLATE ascii_bin`: one byte a character, upper and lower case differ. The API upper-cases a class code before it looks it up | Small indexes; no surprises between engines |
| Names and other text people read use the table's `utf8mb4_unicode_ci` | Accents and any alphabet |
| Every time is a `DATETIME` in UTC, every day a `DATE`. **The database never reads the clock:** no `TIMESTAMP`, no `DEFAULT CURRENT_TIMESTAMP`, no `ON UPDATE`. The server code passes the time in | Tests can shift the date (the retention tests need that), and a local database behaves the same |
| `local_day` is the school day in the class's time zone (`classes.tz`); for a child with no class, the site's zone. `week_start` is the Sunday of the week in that zone | "Today" on the dashboard is the school day. A week that starts on Sunday is the "resets Saturday night" of D43 and D44 |
| Numeric ids never leave the server. Browsers see `public_id` (12 random characters) | Ids cannot be guessed or counted |
| JSON columns are only stored and read whole. No query looks inside one, nothing is indexed or generated from one, and none has a default | The three engines store JSON differently (MariaDB as checked text) |
| Closed lists are `ENUM`. Lists that will grow (`wallet_ledger.source`, `teacher_alerts.type`, ids from the catalogue) are short ascii text | An `ENUM` refuses a wrong value; a growing list needs no migration |
| A `CHECK` compares columns of its own row only, and never sits on a column that a foreign key may change | MySQL 8 refuses the second; SQLite has no functions such as `REGEXP` |
| One column, key or constraint per line; no line inside a table starts with `)` | `legal/check_legal.py` and the SQLite converter read the file line by line |
| Index and constraint names are unique in the whole database | MySQL needs it for constraints, SQLite for indexes |
| Every foreign key has an index that the migration names | InnoDB would otherwise make a hidden one |

### The two meanings of `class_id`
- **A real link** (`enrollments`, settings, alerts, gifts ...): a foreign key. Deleting the class deletes the row.
- **"The class at that moment"**, in the five tables of events and totals (`answer_events`, `game_sessions`,
  `daily_skill_stats`, `daily_student_stats`, `daily_game_stats`): `INT UNSIGNED NOT NULL DEFAULT 0`, **0 = no class**,
  and no foreign key, because it is part of the primary key of the totals and a class-less child still has totals.
  Deleting a class deletes these rows by five extra statements (below). `schema_test.php` fails if a sixth table
  appears without being added to that list.

`user_id` is always a real foreign key. `skill_key` points at `skills` by a foreign key only from the rule tables;
events and totals carry it bare, because a skill row is never deleted (`skills.retired` instead).

## The tables

Rows and bytes are per student and school year unless said. Measured = on the fake school in this repo
(`dev.py seed`, 26,345 answers); the rest are estimates from audit 11 (PLAT-59) and audit 13 (DASH-52).

### Identity
| Table | What it holds | Key | When its parent goes |
|---|---|---|---|
| `users` | One row per account: student, teacher, parent, owner. Google id, display name (D4), role and approval (D10, D59), the keyed fingerprint of the email (D32) | `id`; unique `public_id`, `google_sub` | `approved_by` → NULL |
| `sessions` | Signed-in browsers. Only the hash of the cookie | `id`; unique `token_hash` | user deleted → row deleted |
| `role_preassignments` | Owner: "when this email first signs in, give it this role". Fingerprint and a masked hint | `id`; unique `email_hmac` | `created_by` → NULL |
| `domain_rules` | Owner: how a school's email domain is treated. Also the pilot fence | `id` | `created_by` → NULL |
| `teacher_codes`, `teacher_code_redemptions` | Codes that approve an adult, hashed; who used which | `id`; (`code_id`, `user_id`) | code or user deleted → redemption deleted |
| `roster_credentials` | Picture-password sign-in (D3). `pin_pictures` is readable on purpose (D50) | `user_id` | user or class deleted → row deleted |

### Classes
| Table | What it holds | Key | When its parent goes |
|---|---|---|---|
| `classes` | Name, grade, `room_number` (D24), join code, limits, lots and people-present caps (D15, MP-31), time zone, school year, `keep_next_year` (D34), status | `id`; unique `public_id`, `join_code` | **owner cannot be deleted while the class exists** |
| `class_staff` | Which adults belong to a class and as what. The API's `Guard` reads it on every teacher call | (`class_id`, `user_id`) | class or user deleted → row deleted |
| `class_invites` | Co-teacher invitations, by fingerprint | `id`; unique `token_hash` | class or inviter deleted → row deleted |
| `enrollments` | Which class a student is in, and was in. One row per class and student for ever; rejoining revives it | (`class_id`, `user_id`); unique `live_user` | class or user deleted → row deleted |

`enrollments.live_user` is a stored generated column: the student's id while the row is `pending` or `active`, else
NULL. Its unique index is the whole of D11, "one class at a time". A move is one transaction: old row to `left` with
reason `moved`, new row in.

### Settings
| Table | What it holds | Key | When its parent goes |
|---|---|---|---|
| `class_settings` | The class's three grades (looks-like, math, reading), subject mix, standards set, and `game_json` | `class_id` | class deleted → row deleted |
| `student_settings` | One child's differences from the class. NULL = use the class value. `access_json` = support settings | (`class_id`, `user_id`) | class or user deleted → row deleted |
| `class_skill_rules`, `student_skill_rules` | auto / focus / review / off per skill, with `until_day` for a focus that ends | (`class_id`, [`user_id`,] `skill_key`) | class or user deleted → row deleted |

Order: the child's own value, then the class, then the site default. `game_json` holds every switch that is not a
column, as keys that P-08's one settings list allows and nothing else. Reserved now so nobody invents a second home:
Santa on or off (D51), voice answers (D57), gifts between students (D44, off until the teacher turns it on), snowball
meadow (D45), porch jingles, emotes, allowed helper tools (D27), save workspace work (D28), social on / quiet / solo
(MP-31), read aloud and reading speed (D63). Volume stays on the Chromebook (R15); there is no voice to choose (D63).

D60: the looks-like grade is `class_settings.appearance_grade`, changed per child only in
`student_settings.appearance_grade`. Joining with a code leaves the child's column NULL, which is the class default.
`users.self_grade` is the one-time pick of a child with no class and is ignored from the moment they join.

### The player's save (belongs to the child, follows them from class to class)
| Table | What it holds | Key | Rows |
|---|---|---|---|
| `player_profiles` | Five small JSON sections with their own revision numbers (look, equip, porch, prefs, progress), the founder mark (D38), the old-save claim | `user_id` | 1, about 6 KB |
| `inventory` | Everything owned, **including the house steps** (below) | (`user_id`, `item_id`) | tens |
| `achievements_unlocked` | Badges with their date | (`user_id`, `ach_id`) | tens |
| `game_stats` | Plays, best score and time per game | (`user_id`, `game_id`) | 9 |
| `skill_state` | Progress per skill **and question grade**: the mastery counters of DASH-31 (`ew_right`, `ew_total`, `counted_total`, `band`, `mastery_v`) and the learner model's fields | (`user_id`, `skill_key`, `question_grade`) | up to about 100 |

All five go when the user goes. None of them names a class.

### Coins
| Table | What it holds | Key | Rows |
|---|---|---|---|
| `wallets` | The balance. Also the row every grant locks | `user_id` | 1 |
| `wallet_ledger` | Every time coins were earned, spent, given or adjusted. Append-only | `id`; unique (`user_id`, `grant_id`) | about 1,000 a year, folded after 90 days |
| `gifts` | One row per teacher gift action, with undo | `id` | per class |
| `gift_recipients` | One row per child per gift, with the week it counts in | (`gift_id`, `user_id`) | per gift |

### What happened: games and answers
| Table | What it holds | Key | Rows, bytes |
|---|---|---|---|
| `game_sessions` | One row per game played | `id`; unique (`user_id`, `client_sid`) | 660 a year, kept 180 days; 202 bytes measured |
| `answer_events` | One row per question answered | `id`; unique (`user_id`, `eid`) | 5,000 a year, **kept 90 days** (about 1,670 at a time); 321 bytes measured, indexes included |
| `answer_details` | The question's words, choices and right answer | `answer_id` | one per answer, about 300 bytes; goes with its answer |
| `daily_skill_stats` | Totals per child, day, class, skill, **question grade** and level | all six | about 14 a day (DASH-52), about 100 bytes |
| `daily_student_stats` | Totals per child, day and class | all three | 165 a year |
| `daily_game_stats` | Totals per child, day, class and game | all four | about 3 a day |
| `student_live` | One row per child, overwritten at each sync: the dashboard's "here now" | `user_id` | 1 |

### For the teacher, and records
| Table | What it holds | Key | When its parent goes |
|---|---|---|---|
| `teacher_alerts` | Alerts for a class, about a child or not | `id` | class or child deleted → row deleted |
| `level_suggestions` | "Looks ready for grade 5 math": the numbers and the teacher's answer (D7) | `id` | class or child deleted → row deleted; `decided_by` → NULL |
| `audit_log` | Who changed what. Numbers only, **no foreign keys on purpose**: the entry outlives what it names. Kept 2 years | `id` | nothing |
| `data_requests` | Export and deletion requests and their result | `id` | `requested_by` → NULL |
| `skills`, `skill_standards` | The catalogue's skills; the standard code per skill, standards set **and question grade** (D5) | `skill_key`; (`skill_key`, `standards_version`, `question_grade`) | codes go with their skill; skills are never deleted |
| `rate_limits`, `app_kv`, `client_errors` | Counters, small server state, crash reports. **Read by `server/src/Core` (P-03) exactly as PLAT-58 wrote them: do not rename** | as PLAT-58 | nothing |

`app_kv` keys in use: `flag.<name>` (the feature flags of `Core/Flags.php`, among them `default_lots` and
`default_presence_cap`, both 10: this is where D15's "a server setting, not hard-coded" lives) and `cron.<job>` (unix
seconds of the last run). The earn rate of D37 belongs here as one more flag when P-20 adds it. The migration inserts
no rows: a missing key means the default in the code's one list.

## Every index, and the query that needs it

The queries are in `server/tests/migrations/queries.txt` by these names. `schema_test.php --plans` prints their plans.

| Index | Query |
|---|---|
| `users.uq_users_sub` | `sign_in_by_google`: every Google sign-in |
| `users.uq_users_public` | Every call that names a person by public id (`Guard::studentInClass`) |
| `users.ix_users_hmac` | Owner finds an account by typing an email; a pre-set role is matched at first sign-in |
| `users.ix_users_role` (role, approval, status) | Owner's list of adults waiting for approval |
| `users.ix_users_domain` | "Delete this school"; owner search by domain |
| `users.ix_users_idle` (status, last_active_day) | Nightly: accounts with no class idle 90 days; soft-deleted accounts due for removal |
| `sessions.uq_sessions_token` | `session_by_token`: every signed-in request |
| `sessions.ix_sessions_user` | Sign out everywhere; suspend |
| `sessions.ix_sessions_expiry` | Nightly: expired sessions |
| `role_preassignments.uq_preassign_email`, `teacher_codes.uq_teacher_codes_hash`, `class_invites.uq_invite_token`, `roster_credentials.uq_roster_badge` | The lookup by fingerprint or hashed code, and one of each |
| `domain_rules.ix_domain_rules` (domain, priority) | Rule for a domain at first sign-in, highest priority first |
| `teacher_code_redemptions.ix_tcr_user` | Which code approved this teacher |
| `classes.uq_classes_code` | Joining with a class code |
| `classes.uq_classes_public` | `Guard::classStaff`: every teacher call on a class |
| `classes.ix_classes_owner` (owner, status) | Counting a teacher's active classes under a lock (limit 10) |
| `classes.ix_classes_purge` (status, purge_after) | Nightly: archived classes whose 30 days are over; July 31 |
| `class_staff.ix_class_staff_user` | "My classes" |
| `class_invites.ix_invite_email`, `ix_invite_class` | Invitations waiting for the person signing in; invitations of a class |
| `enrollments` primary key (class, user) | `roster_for_class`, `needs_me_bands`: the roster is one read of neighbouring rows |
| `enrollments.uq_enr_one_live` | `current_class`; and it refuses a second live class |
| `enrollments.ix_enr_user` | A student's class history |
| `roster_credentials.ix_roster_class` | Login cards of a class |
| `skill_standards.ix_skill_standards_code` | Report by state standard |
| `student_settings.ix_student_settings_user`, `student_skill_rules.ix_student_skill_rules_user` | A child's settings wherever they are; the foreign key |
| `class_skill_rules.ix_class_skill_rules_skill`, `student_skill_rules.ix_student_skill_rules_skill` | The foreign key to `skills` (a skill in use cannot be deleted) |
| `player_profiles.uq_profile_import` | One old device save can be claimed by one account only (D38) |
| `wallet_ledger.uq_ledger_grant` (user, grant_id) | **Idempotency.** Also `coin_balance_check` and a child's coin history |
| `wallet_ledger.ix_ledger_user_source` (user, source, occurred_at) | `coins_from_source_since`: daily limits per source, Santa's ten minutes, coins by source in reports |
| `gifts.ix_gifts_class` (class, created_at) | The class's gift log, newest first |
| `gift_recipients.ix_gift_recipients_week` (user, week_start) | `teacher_gifts_this_week`: the 200-a-week limit |
| `game_sessions.uq_gs_client` (user, client_sid) | A game sent twice is stored once; a coin grant finds its game |
| `game_sessions.ix_gs_class_day` | Rebuild of `daily_game_stats`; deleting a class |
| `game_sessions.ix_gs_day` | `purge_old_sessions` |
| `answer_events.uq_ans_eid` (user, eid) | An answer sent twice is stored once; `student_recent_answers` |
| `answer_events.ix_ans_class_day` (class, day, skill) | `needs_me_answers_today`, `rollup_build_class_day`, a skill's wrong answers in a class, deleting a class |
| `answer_events.ix_ans_day` | `purge_old_answers`; the nightly de-identified totals |
| `daily_skill_stats` primary key | `rollup_add_answer`, `student_skill_by_day` |
| `daily_skill_stats.ix_dss_class` (class, day, skill) | `needs_me_skill_rows_today`, `class_skill_report`, `rollup_clear_class_day`, deleting a class |
| `daily_student_stats.ix_dst_class` (class, day) | `needs_me_recent_days`; who played today; deleting a class |
| `daily_game_stats.ix_dgs_class` (class, day) | Activity by game; deleting a class |
| `teacher_alerts.ix_alerts_class` (class, resolved_at, created_at) | Open alerts of a class, newest first |
| `teacher_alerts.ix_alerts_user` | The foreign key: alerts go with the child |
| `level_suggestions.ix_sugg_class`, `ix_sugg_user` | Open suggestions of a class; "one open per child and subject, not again for 14 days" |
| `audit_log.ix_audit_class`, `ix_audit_actor`, `ix_audit_target` | A class's history; what one person did; what happened to one thing |
| `data_requests.ix_requests_status` | Open requests, oldest first |
| `client_errors.uq_client_errors` | The same crash counts up instead of adding rows |
| every `..._by`, `ix_gifts_from` | The foreign key that sets the column to NULL when that adult's account is deleted |

Indexes audit 11 had and this schema does not, with the reason:
- `answer_events (user_id, occurred_at)`: event ids are UUID v7, which begin with the time, so `uq_ans_eid` already
  lists a child's answers in time order. One index fewer on the busiest table.
- `wallet_ledger (user_id, id)` and `(class_id, created_at)`: a child has about 1,000 ledger rows; the two indexes above
  reach them. Class coin reports go through the roster.
- `skill_state (user_id, due_on)`: a child's skill rows are always read all at once by primary key.
- `game_sessions (user_id, local_day)`: `daily_game_stats` answers that question.
- `enrollments.id` and `(class_id, status)`: the primary key is now (class, user), so a roster is stored together.

DASH-52 measured its year-long class report with a wider index (class, day, skill, student, right, total).
`ix_dss_class` stops at skill, because every answer updates those totals and a wide index would double that write. Add
the columns only if the year view is over 200 ms on staging.

## Answers

`answer_events` is the record L-09 builds and P-10 stores: **one format**. The sync event (PLAT-65) maps like this:

| L-09 says | Column | Note |
|---|---|---|
| event id, time | `eid`, `occurred_at`, `local_day`, `received_at` | `eid` is the idempotency key. The server corrects the clock and works out the day |
| skill, question grade, level, item id | `skill_key`, `standard_code`, `subject`, `question_grade`, `level`, `item_id` | The server looks up key, code and subject; the browser sends the skill's id |
| first try right, final right, tries | `correct_first`, `final_correct`, `attempts` | `final_correct` NULL = not reported by an older copy of the game: count it as `correct_first` |
| both picks, both mistake tags | `picked`, `second_picked`, `error_tag`, `error_tag2` | D26. A pick is the choice text cut to 40 characters, or the number typed. Never free text |
| times | `response_ms`, `workspace_ms` | Active time to the first answer with read-aloud taken out; time in the workspace |
| rushed, timed out, no answer | `rushed`, `timed_out`, `no_answer` | Stored, never dropped |
| hints, workspace opened, read aloud, tools | `hints_used`, `whiteboard`, `read_aloud`, `tools` | `tools` is a bit set; L-17's catalogue export names the bits |
| input type | `response_type` | choice, typed, order, build, numline, tiles, inworld, voice (D6, D57) |
| game, context, game session | `game_id`, `ctx`, `client_sid` | `ctx`: break, inworld, lesson, placement, review, mp, santa, event |
| question text, choices, right answer | `answer_details` | Until the fixed bank's item ids replace stored text (P-37) |
| build | `student_live.build` | Once per sync, not once per answer |

`flags` bits: 1 = implausible (left out of every total), 2 = late (the clock had to be clamped).

**Totals.** An answer is in the daily totals unless it is "no answer", refresher practice (`ctx = lesson`), placement
or implausible. Of those a rushed one adds to `rapid_count` only; every other one is a counted question: `total`,
`right_first`, `got_there` (right by the last try), `attempts_sum`, `ms_sum` / `ms_count`, `hints_sum`, `help_count`
(questions with a hint), `wb_count`. P-25 owns the dictionary of report numbers; if it changes this rule, change
`rollup_build_class_day` and the test with it.

**Cost of one answer:** one row in `answer_events` (primary key plus three indexes), one in `answer_details`, one
primary-key upsert in each of the three totals, one primary-key update of `skill_state`. All in the sync's one
transaction. A duplicate `eid` fails the unique key first and touches no total.

**The nightly check** rebuilds a class's day from the raw rows (`rollup_clear_class_day`, `rollup_build_class_day`)
and compares. `schema_test.php` proves the per-answer write and the rebuild give the same rows, and that a child whose
grade changed at midday has separate rows for each grade.

## Coins

- **Append-only.** A ledger row is written once. `0002` makes the database refuse any `UPDATE` of it. A mistake is
  corrected by a new row (`adjust`, `refund`, or source `gift_undo`).
- **Idempotent.** Every grant, purchase and gift carries a `grant_id`, and (`user_id`, `grant_id`) is unique. One
  transaction: lock the wallet row (`SELECT ... FOR UPDATE`), check the rules, insert the ledger row, update the wallet.
  A retry hits the unique key: answer with the first result and change nothing.
- `grant_id` is made the same way every time, so the key does the work:

| Grant | `grant_id` | `source` |
|---|---|---|
| Something the game reports (a finished game, a town find) | `ev:<event uuid>` | `game_result`, `town_find`, `flake`, `squall`, ... |
| A purchase | `buy:<event uuid>` | `shop` |
| Today bonus, weekly bonus (D54) | `today:<local_day>`, `week:<week_start>` | `today_bonus`, `weekly_bonus` |
| Mastery bonus | `mastery:<skill_key>:<question_grade>` | `mastery` |
| Santa: caught, bonus question right (D51) | `santa:<visit id>:catch`, `santa:<visit id>:q` | `santa_catch`, `santa_question` |
| Teacher gift, its undo (D43) | `gift:<gift id>`, `gift_undo:<gift id>` | `teacher_gift`, `gift_undo` |
| Snowball match | `match:<match id>` | `mp_snowball` |
| Owner adjustment | `adjust:<audit id>` | `owner_adjust` |

- `kind`: earn, spend, gift, adjust, refund. `amount` is signed. `flags`: 1 capped, 2 suspect, 4 late, 8 a summary row.
  There is no "import" kind: D38 starts coins and bought items fresh.
- **Teacher gifts (D43).** `gift_recipients` has one row per child per gift with its `week_start`. With the child's
  wallet row locked, `teacher_gifts_this_week` gives the week's sum for all staff together; the server refuses or trims
  what would pass 200. The 200 is a constant in server code; the table's own check (`amount` 1 to 200) is the backstop.
  Undo raises `taken_back`, which frees that much of the gift's own week.
- **Folding old rows (PLAT-83).** After 90 days the nightly job replaces a child's `earn` rows of one month and source
  with one summary row of the same total, in one transaction, so the sum never changes. Two cautions: never fold a row
  younger than the oldest event the sync still accepts (or a late retry could be paid again), and gifts, purchases and
  adjustments are never folded.
- **Self-check:** `coin_balance_check` must equal `wallets.balance` for every child.
- Staff test play uses a wallet with `sandbox = 1`.

## The house record (ruling X12)

Not one "tier" number anywhere. Three pieces:

| Piece | Where | Why there |
|---|---|---|
| **Which steps of the house ladder are owned** (D49) | `inventory` rows `house:<step>`: `house:porch_lights`, `house:big_porch`, `house:star_roof`, `house:two_storey`, `house:snow_castle` | A set, so badge steps can arrive out of order. Coin steps come by the normal purchase (ledger row + inventory row, both idempotent); badge steps with source `achievement`. Travels with the child. The catalogue must list the steps as items |
| **Colour and decorations** | `player_profiles.porch_json` (house colour, up to 8 spots after Big Porch) | Chosen things are a save section. 8 spots fit the 8 KB section limit |
| **Which lot** | `houses` (later, P-41): the child's lot in the class's neighborhood | Belongs to the class: deleted on leaving, and the lot opens |

A street's reply reads the residents' `house:%` rows with their profiles: a short range of the inventory's primary key.

## Keeping and deleting (D34, PLAT-83)

| Data | Kept | How it goes |
|---|---|---|
| Raw answers and their question text | 90 days | `purge_old_answers`, nightly, 5,000 at a time |
| Saved workspace work (D28, later) | 30 days | Its own nightly delete by day |
| Finished games | 180 days | `purge_old_sessions` |
| Ledger detail | 90 days, then folded | See Coins |
| Daily totals, settings, alerts, suggestions, gifts | The school year | With the class: archived July 31 unless `classes.keep_next_year`, deleted 30 days later (`ix_classes_purge`) |
| The child's save, coins, skill progress | While the account lives | With the account |
| A "No" account with no class code (D10) | 30 days | Nightly, `ix_users_idle` |
| A student with no class | 90 days after last activity | Nightly, `ix_users_idle` |
| Sessions, rate limits, crash reports | Hours to 30 days | Nightly |
| Audit log | 2 years | Nightly, oldest ids first |

### Deleting one student
```
DELETE FROM users WHERE id = ? AND role = 'student'        -- query delete_student
```
One statement. The foreign keys remove the child from 21 tables: sessions, picture password, enrollments, both
settings tables, profile, inventory, badges, game stats, skill progress, wallet, ledger, gift rows, games, answers
(and through them the question texts), the three totals, here-now, alerts, suggestions. Measured on the fake school:
about 480 rows and the question texts gone, and afterwards the id is found in no column of any table except the audit
entry that says it was deleted. For a very large account the job may first delete the answers in chunks; the result is the same.

"Delete this student's data in my class" (a teacher's request for a child who stays in the system) is the same list
limited to one class: the five event and total tables `WHERE user_id = ? AND class_id = ?`, then the enrollment,
`student_settings`, `student_skill_rules`, alerts and suggestions for that pair.

### Deleting one class
Seven named statements, in order, each LIMIT step repeated until it deletes nothing:

| Step | Statement | Why |
|---|---|---|
| 1 | `delete_class_1_roster_accounts` | Picture-password children exist only inside their class |
| 2-6 | `delete_class_2_answers` ... `delete_class_6_game_totals` | The five "class at that moment" tables, 5,000 rows at a time so no statement runs long on shared hosting |
| 7 | `delete_class_7_the_class` | The foreign keys take staff, invites, enrollments, settings, skill rules, picture passwords, alerts, suggestions, gifts and their recipients |

Measured on the fake school (a class of 25 with 30 days of play): about 11,600 rows gone; afterwards the class id is
in no column except its audit entry. The 25 Google students keep their accounts, coins, coin history and skill progress.

What is left on purpose after either: the `audit_log` entry (numbers only) and `data_requests.target_id`.

A teacher's account cannot be deleted while it owns a class (`fk_classes_owner`): hand the class over or delete it
first. Deleting an adult sets every "who changed this" column that named them to NULL.

## Sizes

| | One class (25) | One school (500) |
|---|---|---|
| Answers kept 90 days, 321 bytes measured | 13 MB | 270 MB |
| Their question texts, about 300 bytes (estimate) | 12 MB | 250 MB |
| Daily totals by skill, 14 rows a day, about 100 bytes | 6 MB | 115 MB |
| Everything else | under 5 MB | under 100 MB |
| **Total** | **about 36 MB** | **about 0.7 GB** |

The plan's database limit is 3 GB, so the ceiling is near 2,000 students, not audit 11's 4,800: question text and the
wider totals cost more than it assumed. The first lever is P-37 (item ids replace stored question text); the second is
shorter raw retention. Past about 50 million answer rows, partition `answer_events` by month; the idempotency key
then needs `local_day` in it (PLAT-59).

Widths: the longest indexed text is `users.google_sub` (255 ascii bytes) and `email_domain` (190 characters, 760
bytes), well inside InnoDB's 3,072. No row can outgrow a page: the long columns are JSON or text stored off the row.

## What is specific to one database engine, and where it is fenced

| Feature | Used for | In a local database |
|---|---|---|
| `ENUM`, `UNSIGNED`, `AUTO_INCREMENT`, `JSON`, `BINARY(n)`, sized text types, `KEY` inside `CREATE TABLE`, the table options | Table definitions | Converted line by line: `mt_to_sqlite()` in `server/tests/migrations/helpers.php` is the whole rule list (lists become `CHECK (x IN ...)`, unsigned becomes `CHECK (x >= 0)`, JSON becomes checked text) |
| Stored generated column (`enrollments.live_user`) | One class at a time | The same words work in SQLite 3.31+ (`CASE`, not `IF()`) |
| Trigger with `SIGNAL` (`0002`) | Append-only ledger | The trigger below |
| `INSERT ... ON DUPLICATE KEY UPDATE` | Totals, rate limits, flags | `INSERT ... ON CONFLICT (...) DO UPDATE`. Queries marked `engine: mysql` in `queries.txt` |
| `DELETE ... LIMIT` | Chunked deletes | Not needed: a family's data is small, delete without LIMIT |
| `SELECT ... FOR UPDATE` | Locking a wallet or a teacher's row | One writer at a time: `BEGIN IMMEDIATE` |
| `GET_LOCK` | The migration runner | Not needed |

Nothing else may be used without adding a row here (R16). In particular: no stored procedures, events, views,
full-text indexes, partitions, `REGEXP` in a check, or JSON functions in SQL.

## The local database

D61: the offline edition makes this same schema in a local database, with a parent password in place of Google.
`server/tests/migrations/local_db_test.php` converts `0001_init.sql`, loads the fake school into SQLite unchanged, and
checks that the same rules hold there: no student email, one class at a time, a retry never pays twice, the ledger
cannot be rewritten, the roll-up query gives the same totals, and deleting a student leaves nothing behind.
The ledger trigger in SQLite's words:

```sql
CREATE TRIGGER wallet_ledger_no_update BEFORE UPDATE ON wallet_ledger
BEGIN SELECT RAISE(ABORT, 'wallet_ledger is append-only: add a new row instead'); END;
```

Stage S7 will add, in its own migration: a parent-password table and a third `users.auth_type`. Nothing in the 40
tables needs to change for it. It will simply leave some of them empty: teacher codes, domain rules, invitations.

## Tables for later packages

Not created yet. The package named makes its table in its own migration, from this text, and moves the entry up into
the lists above. `schema_test.php` creates and drops all of them against the real tables on every run, so they stay
valid. Each must also be added to `legal/data-columns.csv` when it is created.

```sql
-- P-41 (S5). Streets and lots: D15-D17, PLAT-57. Lots per street is copied from classes.lots_per_neighborhood, which
-- the API limits to what the map can hold (10 today; MP-31 change 6). Who is walking where is never stored.
CREATE TABLE neighborhoods (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  class_id   INT UNSIGNED NOT NULL,
  seq        SMALLINT UNSIGNED NOT NULL,
  name_key   VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  lots       TINYINT UNSIGNED NOT NULL DEFAULT 10,
  created_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_nbhd_class_seq (class_id, seq),
  CONSTRAINT fk_nbhd_class FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The home lot only. uq_house_lot settles two children claiming one lot. The steps owned are inventory rows (X12).
CREATE TABLE houses (
  user_id         INT UNSIGNED NOT NULL,
  class_id        INT UNSIGNED NOT NULL,
  neighborhood_id INT UNSIGNED NOT NULL,
  lot_no          TINYINT UNSIGNED NOT NULL,
  claimed_at      DATETIME NOT NULL,
  moved_at        DATETIME NULL,
  PRIMARY KEY (user_id),
  UNIQUE KEY uq_house_lot (neighborhood_id, lot_no),
  KEY ix_house_class (class_id),
  CONSTRAINT fk_house_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_house_class FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE,
  CONSTRAINT fk_house_nbhd FOREIGN KEY (neighborhood_id) REFERENCES neighborhoods (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- P-45 (S5). D42: positive stickers; only the house's owner sees who left each one. One per giver, house and day.
CREATE TABLE house_stickers (
  giver_id   INT UNSIGNED NOT NULL,
  owner_id   INT UNSIGNED NOT NULL,
  local_day  DATE NOT NULL,
  sticker    VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at DATETIME NOT NULL,
  PRIMARY KEY (giver_id, owner_id, local_day),
  KEY ix_stickers_owner (owner_id, local_day),
  CONSTRAINT fk_stickers_giver FOREIGN KEY (giver_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_stickers_owner FOREIGN KEY (owner_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- P-46 (S6). The relay makes the match id (MP-31 change 4); its unique key is why a result reported twice pays once.
CREATE TABLE matches (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  relay_match_id  VARCHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  class_id        INT UNSIGNED NOT NULL,
  neighborhood_id INT UNSIGNED NULL,
  game_id         VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'snowball',
  started_at      DATETIME NOT NULL,
  ended_at        DATETIME NULL,
  round1_s        SMALLINT UNSIGNED NOT NULL,
  avg_correct_pct TINYINT UNSIGNED NULL,
  bonus_s         SMALLINT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_match_relay (relay_match_id),
  KEY ix_match_class (class_id, started_at),
  KEY ix_match_nbhd (neighborhood_id),
  CONSTRAINT fk_match_class FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE,
  CONSTRAINT fk_match_nbhd FOREIGN KEY (neighborhood_id) REFERENCES neighborhoods (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE match_players (
  match_id    BIGINT UNSIGNED NOT NULL,
  user_id     INT UNSIGNED NOT NULL,
  side        TINYINT UNSIGNED NOT NULL,
  hits        SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  right_first TINYINT UNSIGNED NOT NULL DEFAULT 0,
  total_q     TINYINT UNSIGNED NOT NULL DEFAULT 0,
  coins       SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (match_id, user_id),
  KEY ix_match_players_user (user_id),
  CONSTRAINT fk_match_players_match FOREIGN KEY (match_id) REFERENCES matches (id) ON DELETE CASCADE,
  CONSTRAINT fk_match_players_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- P-47 (S6). D44: at most 3 item gifts a week per giver, counted by ix_student_gifts_week under the giver's wallet
-- lock; a founder-hat share (D38) is a row of kind 'founder_hat' and is not counted. The class switch is a setting.
CREATE TABLE student_gifts (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  class_id     INT UNSIGNED NOT NULL,
  from_user_id INT UNSIGNED NOT NULL,
  to_user_id   INT UNSIGNED NOT NULL,
  kind         ENUM('item','founder_hat') NOT NULL,
  item_id      VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  week_start   DATE NOT NULL,
  state        ENUM('wrapped','opened','put_away') NOT NULL DEFAULT 'wrapped',
  created_at   DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY ix_student_gifts_week (from_user_id, week_start, kind),
  KEY ix_student_gifts_to (to_user_id, state),
  KEY ix_student_gifts_class (class_id, created_at),
  CONSTRAINT fk_student_gifts_class FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE,
  CONSTRAINT fk_student_gifts_from FOREIGN KEY (from_user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_student_gifts_to FOREIGN KEY (to_user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- P-38 (S4). D28: a compact drawing (6 KB at most) for missed questions and a small sample of right ones, 30 days.
-- It hangs off its answer, so deleting the answer, the child or the class removes it too.
CREATE TABLE saved_work (
  answer_id BIGINT UNSIGNED NOT NULL,
  local_day DATE NOT NULL,
  kind      ENUM('missed','sample') NOT NULL,
  strokes   VARBINARY(6144) NOT NULL,
  PRIMARY KEY (answer_id),
  KEY ix_saved_work_day (local_day),
  CONSTRAINT fk_saved_work_answer FOREIGN KEY (answer_id) REFERENCES answer_events (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- P-25 (S2). DASH-50 items 4, 7 and 10. The two weekly tables hold "the class at that moment" (0 = none), so P-25
-- adds them to the delete-class steps and to the list in schema_test.php.
CREATE TABLE weekly_skill_snapshot (
  user_id        INT UNSIGNED NOT NULL,
  week_start     DATE NOT NULL,
  class_id       INT UNSIGNED NOT NULL DEFAULT 0,
  skill_key      SMALLINT UNSIGNED NOT NULL,
  question_grade TINYINT UNSIGNED NOT NULL,
  score_milli    SMALLINT UNSIGNED NOT NULL,
  band           ENUM('none','started','help','getting','ontrack','mastered') NOT NULL,
  mastery_v      TINYINT UNSIGNED NOT NULL,
  counted_total  INT UNSIGNED NOT NULL,
  PRIMARY KEY (user_id, week_start, class_id, skill_key, question_grade),
  KEY ix_wss_class (class_id, week_start),
  CONSTRAINT fk_wss_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE weekly_error_stats (
  user_id        INT UNSIGNED NOT NULL,
  week_start     DATE NOT NULL,
  class_id       INT UNSIGNED NOT NULL DEFAULT 0,
  skill_key      SMALLINT UNSIGNED NOT NULL,
  question_grade TINYINT UNSIGNED NOT NULL,
  error_tag      VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  n              SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, week_start, class_id, skill_key, question_grade, error_tag),
  KEY ix_wes_class (class_id, skill_key, week_start),
  CONSTRAINT fk_wes_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per class and day, so the owner's usage page never adds up students.
CREATE TABLE daily_class_stats (
  class_id        INT UNSIGNED NOT NULL,
  local_day       DATE NOT NULL,
  active_students SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  answers         INT UNSIGNED NOT NULL DEFAULT 0,
  right_first     INT UNSIGNED NOT NULL DEFAULT 0,
  play_secs       INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (class_id, local_day),
  KEY ix_dcs_day (local_day),
  CONSTRAINT fk_dcs_class FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- P-32 (S4). Every change of a child's question grade, for the profile's level history.
CREATE TABLE level_history (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id    INT UNSIGNED NOT NULL,
  class_id   INT UNSIGNED NOT NULL,
  subject    ENUM('math','ela') NOT NULL,
  from_grade TINYINT UNSIGNED NOT NULL,
  to_grade   TINYINT UNSIGNED NOT NULL,
  source     ENUM('teacher','suggestion','class_default','joined','bulk') NOT NULL,
  changed_by INT UNSIGNED NULL,
  changed_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY ix_level_history_user (user_id, changed_at),
  KEY ix_level_history_class (class_id),
  KEY ix_level_history_changed_by (changed_by),
  CONSTRAINT fk_level_history_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_level_history_class FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE,
  CONSTRAINT fk_level_history_changed_by FOREIGN KEY (changed_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- P-33 (S4). Small groups, and pairs who should not be neighbours (the API stores the smaller id first).
CREATE TABLE student_groups (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  class_id    INT UNSIGNED NOT NULL,
  name        VARCHAR(40) NOT NULL,
  skill_key   SMALLINT UNSIGNED NULL,
  focus_until DATE NULL,
  created_by  INT UNSIGNED NULL,
  created_at  DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY ix_student_groups_class (class_id),
  KEY ix_student_groups_created_by (created_by),
  CONSTRAINT fk_student_groups_class FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE,
  CONSTRAINT fk_student_groups_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE student_group_members (
  group_id INT UNSIGNED NOT NULL,
  user_id  INT UNSIGNED NOT NULL,
  PRIMARY KEY (group_id, user_id),
  KEY ix_group_members_user (user_id),
  CONSTRAINT fk_group_members_group FOREIGN KEY (group_id) REFERENCES student_groups (id) ON DELETE CASCADE,
  CONSTRAINT fk_group_members_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE keep_apart (
  class_id  INT UNSIGNED NOT NULL,
  user_a_id INT UNSIGNED NOT NULL,
  user_b_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (class_id, user_a_id, user_b_id),
  KEY ix_keep_apart_a (user_a_id),
  KEY ix_keep_apart_b (user_b_id),
  CONSTRAINT fk_keep_apart_class FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE,
  CONSTRAINT fk_keep_apart_a FOREIGN KEY (user_a_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_keep_apart_b FOREIGN KEY (user_b_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- P-18 (S2). A teacher's saved sets of skill rules.
CREATE TABLE skill_presets (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  owner_user_id INT UNSIGNED NOT NULL,
  name          VARCHAR(40) NOT NULL,
  rules_json    JSON NOT NULL,
  created_at    DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY ix_skill_presets_owner (owner_user_id),
  CONSTRAINT fk_skill_presets_owner FOREIGN KEY (owner_user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- P-44 (S5). "Eyes up" and the other live controls, so the server can send them again after the relay restarts.
CREATE TABLE class_live (
  class_id     INT UNSIGNED NOT NULL,
  freeze_until DATETIME NULL,
  emotes_off   TINYINT(1) NOT NULL DEFAULT 0,
  event_json   JSON NULL,
  rev          INT UNSIGNED NOT NULL DEFAULT 0,
  updated_by   INT UNSIGNED NULL,
  updated_at   DATETIME NOT NULL,
  PRIMARY KEY (class_id),
  KEY ix_class_live_updated_by (updated_by),
  CONSTRAINT fk_class_live_class FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE,
  CONSTRAINT fk_class_live_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- P-31 (S4). A teacher's own choices per class, such as which alerts ring the bell.
CREATE TABLE staff_prefs (
  user_id    INT UNSIGNED NOT NULL,
  class_id   INT UNSIGNED NOT NULL,
  prefs_json JSON NOT NULL,
  updated_at DATETIME NOT NULL,
  PRIMARY KEY (user_id, class_id),
  KEY ix_staff_prefs_class (class_id),
  CONSTRAINT fk_staff_prefs_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_staff_prefs_class FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- P-30 (S2). Notes from the owner to teachers. Never shown in the game.
CREATE TABLE announcements (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  title      VARCHAR(80) NOT NULL,
  body       VARCHAR(400) NOT NULL,
  link       VARCHAR(190) NULL,
  audience   ENUM('everyone','pilot') NOT NULL DEFAULT 'everyone',
  starts_at  DATETIME NOT NULL,
  ends_at    DATETIME NULL,
  created_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY ix_announcements_dates (starts_at, ends_at),
  KEY ix_announcements_created_by (created_by),
  CONSTRAINT fk_announcements_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- P-39 (S4). D8: doubtful questions, and the list of pulled item ids that every game reads at its next sync.
CREATE TABLE content_flags (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  item_id     VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  source      ENUM('reviewer','validator','teacher','data') NOT NULL,
  reason      VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  numbers     JSON NULL,
  reported_by INT UNSIGNED NULL,
  status      ENUM('open','fine','pulled','rewrite') NOT NULL DEFAULT 'open',
  created_at  DATETIME NOT NULL,
  decided_at  DATETIME NULL,
  PRIMARY KEY (id),
  KEY ix_content_flags_status (status, created_at),
  KEY ix_content_flags_item (item_id),
  KEY ix_content_flags_reported_by (reported_by),
  CONSTRAINT fk_content_flags_reported_by FOREIGN KEY (reported_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE blocked_items (
  item_id    VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  flag_id    INT UNSIGNED NULL,
  blocked_at DATETIME NOT NULL,
  PRIMARY KEY (item_id),
  KEY ix_blocked_items_flag (flag_id),
  CONSTRAINT fk_blocked_items_flag FOREIGN KEY (flag_id) REFERENCES content_flags (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

When P-41 creates `neighborhoods` it also gives `student_live.neighborhood_id` its foreign key (`ON DELETE SET NULL`)
and index; until then that column is a bare number that nothing writes.

## What changed from audit 11, and why

| Change | Why |
|---|---|
| Foreign keys are written out, with the delete rule of each | PLAT-52 left them "for space". Deleting has to work by itself |
| `enrollments`: primary key (class, user); `id` dropped; `live_user` uses `CASE` | A roster is stored together; `IF()` does not exist in SQLite |
| `classes`: `room_number` (D24), `keep_next_year` (D34), `presence_cap` default 10 (MP-31) | Decisions |
| `class_skill_rules`, `student_skill_rules`: `until_day` | A focus ends (DASH-20, P-18) |
| Every "who changed this" column can be NULL and is a foreign key | An adult's account can be deleted without leaving its number behind |
| `player_profiles.founder` (D38) | Decision |
| `inventory.source`: purchase, achievement, gift, founder, share, grant. No `import` | D38: bought items start fresh; the founder hat is claimed or shared |
| `skill_state`: key gains `question_grade`; mastery counters added; due-date index dropped | DASH-50 item 3 |
| `skill_standards`: key gains `question_grade` | One skill has different codes at different grades |
| `skills.strand` 48 characters of normal text | The catalogue's strand names are longer than 24 and contain "&" |
| `wallet_ledger`: no `class_id`; kind `import` dropped; summary flag; update-proof | The ledger is the child's, not a class's: a class can be deleted without rewriting rows that may not be rewritten. D38 |
| `gifts`: `note`, `undone_at`, `undone_by`, `taken_back`, target `group`; `target_user_id` dropped. New `gift_recipients` | D43's weekly limit and DASH-13's undo need the amount per child and the week it counts in |
| `game_sessions.quit`; `daily_game_stats` | DASH-50 item 2: quits must be countable after the raw rows go |
| `answer_events`: `final_correct`, `timed_out`, `rushed`, `no_answer`, `second_picked`, `error_tag2`, `workspace_ms`, `tools`; more answer types and contexts; picks 40 long; (user, time) index dropped | L-09, D6, D26, D57 |
| `answer_details`, without `local_day` | It is deleted through its answer's foreign key, so it needs no date of its own |
| `daily_skill_stats`: `question_grade` in the key; `got_there`, `rapid_count`, `help_count`. `daily_student_stats`: `active_secs`, `question_secs`, `rapid_count`, `lessons_done` | DASH-50 items 1, 5, 6 |
| `student_live` (no `class_id`; adds `build`) | DASH-50 item 8. A child is in one class, so the roster join already knows which |
| `teacher_alerts.type` is short text, not a fixed list | New alert kinds need no migration |
| `schema_migrations` is made by `bin/migrate.php` (version, name, sha256, applied_at) | P-02's runner |

Kept exactly as audit 11 wrote them because P-03's code reads them: `app_kv`, `rate_limits`, `client_errors`,
`classes.id / public_id / flags_json`, `class_staff.class_id / user_id / staff_role`, `enrollments.class_id / user_id /
status`, `users.id / public_id / role / google_sub`, `sessions.kind`.

## Checks to run after any change

```
SNOWDAY_DEV_NAME=<name> python3 server/dev.py reset                      # migrations from empty, then the fake school
SNOWDAY_DEV_NAME=<name> php server/tests/migrations/schema_test.php      # add --plans to see the query plans
php server/tests/migrations/local_db_test.php                            # the same schema in SQLite
python3 legal/check_legal.py server/migrations/*.sql                     # every stored column is in the published data list
```

## Not yet proven
- **MySQL 8.** Only MariaDB (11.8) is installed on the build computer. The files avoid what the two differ on (this
  page's rules), but nobody has run them on MySQL 8. P-02's release job should run the two tests on both.
- **The host.** Whether the hosting plan's database user may create a trigger is not known (owner action O-1). If it
  may not, `0002` fails cleanly and the tables of `0001` are still there; the guard then has to live in code.
  A backup made with `mysqldump` names the trigger's creator; restoring into a database with another user name needs
  that name stripped from the dump first.
- Sizes other than the two marked "measured" are estimates.

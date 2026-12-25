# The Snow Day database

One schema for accounts, classes, saves, coins, answers and reports.

| Made by | What |
|---|---|
| `server/migrations/0001_init.sql` | 42 tables, and nothing but tables. Plain SQL that MySQL 8, MariaDB 10.6+ and a local SQLite database can all hold |
| `server/migrations/0002_sync.sql` | 4 tables of the sync (P-09): `sync_events`, `sync_flags`, `once_claims`, `sync_days`. See "The sync" |
| `server/bin/guards.php` | Three triggers, added **after** the migrations and only where the database allows it. See "Guards" |
| `server/bin/migrate.php` | `schema_migrations`, the runner's own list of applied files |

This page reconciles audit 11 (PLAT-52 to PLAT-59), the dashboard additions (DASH-50), the multiplayer changes (MP-31),
the answer record (L-09 and P-10 share it), L-04's standards, rulings X12 and R16, and decisions D1-D63. Where they
disagreed the decision won; the differences are under "What changed from audit 11".

**Before you change anything:** a merged migration file is never edited. Add `0002_<what>.sql`. Keep the rules in the
next section, add your table to the lists on this page and to `legal/data-columns.csv`, and run the checks at the end.

## Rules every table keeps

| Rule | Why |
|---|---|
| `ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci` on every table, written out | MySQL 8 and MariaDB have different defaults |
| Ids, codes and other machine text are `CHARACTER SET ascii COLLATE ascii_bin`: one byte a character, upper and lower case differ. The API upper-cases a class code before it looks it up | Small indexes; no surprises between engines |
| **Check for ASCII before you query an ascii column.** `WHERE join_code = 'ÄBC123'` is not "no rows": it is error 1267 (illegal mix of collations). Anything typed or sent by a browser (class code, teacher code, public id, item id, skill id) must pass `preg_match('/^[\x20-\x7E]*$/', $x)` first, and a value that fails is simply "not found" | Otherwise one odd letter turns a wrong code into a 500 |
| Names and other text people read use the table's `utf8mb4_unicode_ci` | Accents and any alphabet |
| Every time is a `DATETIME` in UTC, every day a `DATE`. **The database never reads the clock:** no `TIMESTAMP`, no `DEFAULT CURRENT_TIMESTAMP`, no `ON UPDATE`. The server code passes the time in | Tests can shift the date (the retention tests need that), and a local database behaves the same |
| `local_day` is the school day: one for the whole site, in the time zone of the config value `default_tz` (`Core\SchoolDay`). No class, child or device chooses it. The server works it out in PHP (`Sync\Clock::day`), never in SQL: a shared host may have no time zone tables | "Today" on the dashboard is the school day |
| `week_start` is the Sunday on or before that local day, and comes from **one** place: the query `week_start_of_day`, given the `local_day` above. Every table with a `week_start` has a check that refuses any other weekday | The week then turns over at Saturday midnight, class time: the "resets Saturday night" of D43 and D44. One rule, so two pieces of code cannot disagree about which week a gift is in |
| `classes.tz` has no default in SQL and may not be empty (a check). Making a class fills it from the config value `default_tz` (`server/config.example.php`; the pilot school's zone). It is a note of the zone at that time: only the day an archived or deleted class is cleared (30 days) still reads it | A zone written into the SQL would be wrong for the next school, silently |
| Numeric ids never leave the server. Browsers see `public_id` (12 random characters) | Ids cannot be guessed or counted |
| JSON columns are only stored and read whole. No query looks inside one, nothing is indexed or generated from one, and none has a default | The three engines store JSON differently (MariaDB as checked text) |
| Closed lists are `ENUM`. Lists that will grow (`wallet_ledger.source`, `teacher_alerts.type`, ids from the catalogue) are short ascii text | An `ENUM` refuses a wrong value; a growing list needs no migration |
| A `CHECK` compares columns of its own row only, uses no function but `LIKE` and `DAYOFWEEK` (which the SQLite converter rewrites), and never sits on a column that a foreign key may set to NULL | MySQL 8 refuses the last; SQLite has no `REGEXP` and other date functions |
| A limit that two people can reach at once is a `CHECK` on a counter that one statement adds to, never "read, compare, write" | See "Coins" |
| One column, key or constraint per line; no line inside a table starts with `)` | `legal/check_legal.py` and the SQLite converter read the file line by line |
| Index and constraint names are unique in the whole database | MySQL needs it for constraints, SQLite for indexes |
| Every foreign key has an index that the migration names | InnoDB would otherwise make a hidden one |
| Migrations make tables and nothing else: no trigger, procedure, event or view | A host may refuse them, and one failed file stops every later migration |

### The two meanings of `class_id`
- **A real link** (`enrollments`, settings, alerts, gifts ...): a foreign key. Deleting the class deletes the row.
- **"The class at that moment"**, in the five tables of events and totals (`answer_events`, `game_sessions`,
  `daily_skill_stats`, `daily_student_stats`, `daily_game_stats`): `INT UNSIGNED NOT NULL DEFAULT 0`, **0 = no class**,
  and no foreign key, because it is part of the primary key of the totals and a class-less child still has totals.

So a class is deleted **only** by the seven `delete_class_*` statements in order ("Keeping and deleting"). A bare
`DELETE FROM classes` would leave answers and totals behind; where triggers are allowed the database refuses it.
`schema_test.php` finds every table that holds a class number without a foreign key and fails unless it has its own
`delete_class_*` step and is named in the class guard.

`user_id` is always a real foreign key. `skill_key` points at `skills` by a foreign key only from the rule tables and
`skill_standards`; events and totals carry it bare, because a skill row is never deleted (`skills.retired` instead).

## The tables

Rows and bytes are per student and school year unless said.

### Identity
| Table | What it holds | Key | When its parent goes |
|---|---|---|---|
| `users` | One row per account: student, teacher, parent, owner. Google id, display name (D4), role and approval (D10, D59), the keyed fingerprint of the email (D32). A check refuses an email address on a student row | `id`; unique `public_id`, `google_sub` | `approved_by` → NULL |
| `sessions` | Signed-in browsers. Only the hash of the cookie. A check: only a `pre` session has no user | `id`; unique `token_hash` | user deleted → row deleted |
| `role_preassignments` | Owner: "when this email first signs in, give it this role". The fingerprint, and a hint: masked for an adult, **the bare domain for a student** (a check: one `@`, at the start, a dot after it, no `*`, `…` or space, so `@jo***@school.example` is refused) | `id`; unique `email_hmac` | deleted with the account by `delete_student_1_preassignment`; `created_by` → NULL |
| `domain_rules` | Owner: how a school's email domain is treated. Also the pilot fence | `id` | `created_by` → NULL |
| `domain_rule_approves` (`0006_owner_domains.sql`) | A `staff` rule with a row here is a **staff ending**: a new teacher on exactly that domain is approved at once (D88). No row = asked, and waits | `rule_id` | rule deleted → row deleted |
| `auto_approvals` (`0006_owner_domains.sql`) | Who was approved that way: the domain, when, and the number of the rule (which may be gone). The list "joined automatically" | `user_id` | user deleted, or made a student → row deleted |
| `google_links` (`0007_link_google.sql`) | "Add Google" to a picture child (D89): one row per child, a request that waits for the teacher (`pending`, 14 days) or a link that was approved and can be undone (`linked`). While it waits: the Google id, the keyed fingerprint and the domains, as `users` has them, never the address (D32); with the yes they move to `users` and are emptied here. No, taking back, running out or leaving the class deletes the row | `user_id`; unique `public_id`, `google_sub` | child deleted → row deleted; `approved_by` → NULL |
| `parent_agreements` (`0012_parent_agreements.sql`) | A family class (PLAT-80): that a parent agreed for a child. The two account numbers, the version of the privacy policy, when, whether the player was made with it (`made_player`: then it goes with it), and when it ended; nothing else about the child. Agreeing again is a new row. Numbers only, **no foreign keys on purpose**, as in `audit_log`: the proof outlives the child's account | `id` | child deleted → row stays, `keep_until` = two years on; a row with `keep_until` counts for nobody; parent gone → `withdrawn_at` |
| `teacher_codes`, `teacher_code_redemptions` | Codes that approve an adult, hashed; who used which | `id`; (`code_id`, `user_id`) | code or user deleted → redemption deleted |
| `roster_credentials` | Picture-password sign-in (D3). `pin_pictures` is encrypted, not hashed, so that the teacher can read it (D50; `src/Auth/Pictures.php`). `failed_count` 5 = locked until the teacher resets; `locked_until` is not used. It names no class: the child's class is their enrollment | `user_id` | user deleted → row deleted |
| `staff_tour` (`0008_tour_seen.sql`) | The dashboard's guided tour: one row for each chapter an adult has finished, and the row `offered` once it opened by itself. Adults only; the chapters are a closed list (`src/Tour/TourCalls.php`) | (`user_id`, `chapter`) | user deleted → row deleted |

### Classes
| Table | What it holds | Key | When its parent goes |
|---|---|---|---|
| `classes` | Name, grade, `room_number` (D24), join code, limits, lots and people-present caps (D15, MP-31), time zone, school year, `keep_next_year` (D34), status | `id`; unique `public_id`, `join_code` | **owner cannot be deleted while the class exists** |
| `schools`, `school_endings` (`0013_pilot_schools.sql`) | A school: a name, and which `domain_rules` are its staff's and its students'. A rule without a row counts as a school of its own | `id`; `rule_id` | rule or school deleted → row deleted |
| `school_people` (`0013`) | The school the owner marked on a teacher's row, or the one where a child's picture card was made | `user_id` | account deleted → row deleted |
| `home_openings` (`0013`) | The owner let this one parent make classes at home (D108) | `user_id` | account deleted → row deleted |
| `roster_badges` (`0013`) | The shape in a color beside a child's name. Not a secret | `user_id` | account deleted → row deleted |
| `student_merges` (`0013`) | Two accounts that a teacher said are the same child: `gone_user_id` is closed (`users.status = 'deleted'`) and goes after 30 days, and this row with it. Deleting `user_id` deletes both (`ChildData`) | `gone_user_id` | either account deleted → row deleted |
| `family_classes` (`0011_family_classes.sql`) | A row = a family class, made by a parent (D115). No row = a school class. Written once, when the class is made; the owner's role later says nothing about it | `class_id` | class deleted → row deleted |
| `class_staff` | Which adults belong to a class and as what. The API's `Guard` reads it on every teacher call. `owner_class` makes two owners impossible | (`class_id`, `user_id`); unique `owner_class` | class or user deleted → row deleted |
| `class_invites` | Co-teacher invitations, by fingerprint | `id`; unique `token_hash` | class or inviter deleted → row deleted |
| `enrollments` | Which class a student is in, was in, or has asked to join. One row per class and student for ever; rejoining revives it | (`class_id`, `user_id`); unique `live_user` | class or user deleted → row deleted |

**One class at a time (D11).** `enrollments.live_user` is a stored generated column: the student's id on the `active`
row, else NULL, with a unique index. So a child is active in at most one class.
- Typing a new class code **moves** the child (file 11, PLAT-33), in one transaction: the old row becomes `left` with
  reason `moved`, the new row becomes `active`. Update the old row first.
- When the new class admits by approval, the new row is `pending`. A pending row does not count as "in": the child
  stays active in the old class and keeps playing there. Letting the child in is the same move transaction.
- `class_staff.owner_class` is the same trick for "one owner per class". Handing a class over is one transaction:
  old owner to `coteacher` first, then the new one to `owner`, and `classes.owner_user_id` with it.

### Settings
| Table | What it holds | Key | When its parent goes |
|---|---|---|---|
| `class_settings` | The class's three grades (looks-like, math, reading), subject mix, standards set, and `game_json` | `class_id` | class deleted → row deleted |
| `student_settings` | One child's differences from the class. NULL = use the class value. `access_json` = support settings | (`class_id`, `user_id`) | class or user deleted → row deleted |
| `class_pictures` (`0003_roster.sql`) | How many pictures a new picture-password card of the class has, 3 or 4. No row = 3 | `class_id` | class deleted → row deleted |
| `class_skill_rules`, `student_skill_rules` | auto / focus / review / off per skill, with `until_day` for a focus that ends | (`class_id`, [`user_id`,] `skill_key`) | class or user deleted → row deleted |

Order: the child's own value, then the class, then the site default. `game_json` holds every switch that is not a
column, as keys that P-08's one settings list allows and nothing else. Reserved now so nobody invents a second home:
Santa on or off (D51), voice answers (D57), gifts between students (D44, off until the teacher turns it on), snowball
meadow (D45), porch jingles, emotes, allowed helper tools (D27), save workspace work (D28), social on / quiet / solo
(MP-31), read aloud and reading speed (D63). Volume stays on the Chromebook (R15); there is no voice to choose (D63).

D60: the looks-like grade is `class_settings.appearance_grade`, changed per child only in
`student_settings.appearance_grade`. Joining with a code leaves the child's column NULL, which is the class default.
`users.self_grade` is the one-time pick of a child with no class and is ignored from the moment they join.
The looks-like grade and the grade of a class are checked to be 1 to 5. A **question** grade is checked to be 0 to 5, where
**0 is the level "K"** (D85, `0009_k_level.sql`): `users.frozen_q_*`, `q_grade_math`, `q_grade_ela`, and every `question_grade`,
`from_grade` and `to_grade`. The ten K skills have `grade_lo` = `grade_hi` = 0.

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
| `wallets` | The balance. One row per student **from the moment the account exists** (the seed does this too) | `user_id` | 1 |
| `wallet_ledger` | Every time coins were earned, spent, given or adjusted. Append-only | `id`; unique (`user_id`, `grant_id`) | about 1,000 a year, folded after 90 days |
| `gifts` | One row per teacher gift action: amount, a preset reason code (no free text), undo | `id` | per class |
| `gift_recipients` | One row per child per gift, with the week it counts in | (`gift_id`, `user_id`) | per gift |
| `gift_week_totals` | Coins all staff have given one child in one week, with the check `given <= 200` (D43) | (`user_id`, `week_start`) | one a week at most |
| `student_gift_week_totals` | Gifts one child has sent to classmates in one week, with the check `given <= 3` (D44; D93 changes the limits, see below). Empty until P-47 switches gifts on | (`user_id`, `week_start`) | one a week at most |

### What happened: games and answers
| Table | What it holds | Key | Rows, bytes |
|---|---|---|---|
| `game_sessions` | One row per game played, finished or quit | `id`; unique (`user_id`, `client_sid`) | 660 a year, kept 180 days |
| `answer_events` | One row per question answered | `id`; unique (`user_id`, `eid`) | 5,000 a year, **kept 90 days** (about 1,670 at a time) |
| `answer_details` | The question's words, choices and right answer | `answer_id` | one per answer; goes with its answer |
| `daily_skill_stats` | Totals per child, day, class, skill, **question grade** and level | all six | about 14 a day (DASH-52) |
| `daily_student_stats` | Totals per child, day and class | all three | 165 a year |
| `daily_game_stats` | Totals per child, day, class and game | all four | about 3 a day |
| `student_live` | One row per child, overwritten at each sync: the dashboard's "here now" | `user_id` | 1 |

### The sync (P-09, migration 0002)
| Table | What it holds | Key | Rows |
|---|---|---|---|
| `sync_events` | Every event id the server has taken from a device, with its verdict (`ok` or `refused` and why). **This is what makes an event count once**: all that an event does is written in the same transaction as its row here | (`user_id`, `eid`) | about 60 a play day, 2,000 a day at most, **kept 400 days** (a row is an id and a verdict) |
| `sync_flags` | The events that looked unlikely (INTERFACE.md, "Every code"), for the owner: kind, reasons, amount, the event in `payload` **as numbers, switches and words of the server's own lists** (a game, a place, an item, a find, a fly-by by day and number or as a digest; never a question, an answer or any other text a device sent: D60, D73), and whether it was refused (`enforced`). Also an answer whose skill token this server does not know (where and how it was answered, not its words). A note about a device's clock alone (`late`, `future`, `clock`) makes no row | `id` | few, 200 a day from one account at most; kept 90 days |
| `once_claims` | Once-only keys: `c:<school day>:<key>` a find of that day, `c:*:<key>` a find for ever (`forever = 1`: achievements), `s:<fly-by>` a Santa present (`coins`: what it paid, for the four-paid-visits rule and for "the bonus pays only when the present paid"), `s:<fly-by>:q` its bonus question (a fly-by is `d<day>-<number>` as the game makes it; any other id a device sends is kept as a digest, `x` and 12 hex digits, never as its word), `g:<gift id>` a gift the child has seen | (`user_id`, `claim_key`) | a few a day; day keys kept 90 days, `forever` with the account |
| `sync_days` | What arrived from one account on one school day, **by the day it arrived**: stored events, bytes of event data as sent, coins earned, paid Santa presents, rows put on the owner's list, and `dropped`: events refused at reading (a broken text, a made-up item), which leave no other trace. The day's budget (2,000 events, 1.5 MB) and the ceilings that a made-up date cannot get around (`over_today`, `santa_limit`) read it | (`user_id`, `day`) | one a play day; kept 90 days |

All four go when the user goes, and none names a class. Nothing is read out of an event id (any UUID), and no event is refused for its age: that is why the bare ids are kept 400 days, far longer than anything they point at
(`Sync\Retention`; INTERFACE.md, "A wrong clock", says what that leaves open). The ledger's own key (`ev:<id>`, `buy:<id>`, `santa:<fly-by>:catch`) is a second lock for coins.
What the sync writes elsewhere, all inside the one transaction of a batch: `wallets` and `wallet_ledger` (sources `learn`, `play`, `finish`, `found`, `bonus`, `santa_catch`, `santa_question`, `shop`; `flags` 1 = paid less than asked, 2 = unlikely,
4 = its time is in doubt (`late`, `future`, `clock`); `ref_id` = the place (`other` for one the server does not know), the item or the key), `inventory`, `game_sessions`, `game_stats`, `answer_events` (`flags` 2 = late), `answer_details`, the three daily totals, `skill_state`, and after it `player_profiles`, `student_live`, `users.last_active_day`.

### For the teacher, and records
| Table | What it holds | Key | When its parent goes |
|---|---|---|---|
| `teacher_alerts` | Alerts for a class, about a child or not | `id` | class or child deleted → row deleted |
| `level_suggestions` | "Looks ready for grade 5 math": the numbers and the teacher's answer (D7) | `id` | class or child deleted → row deleted; `decided_by` → NULL |
| `audit_log` | Who changed what. Numbers only, **no foreign keys on purpose**: the entry outlives what it names. Kept 2 years | `id` | nothing |
| `data_requests` | Export and deletion requests and their result | `id` | `requested_by` → NULL |
| `skills` | The catalogue's skills. No standard code here | `skill_key`; unique `skill_id` | never deleted |
| `skill_standards` | **The only home of standard codes** (L-04): one row per skill, question grade and standards set. `standard_code` NULL = that set has no code for it (two skills in the 2023 set) | (`skill_key`, `question_grade`, `standards_version`) | goes with its skill |
| `rate_limits`, `app_kv`, `client_errors` | Counters, small server state, crash reports. **Read by `server/src/Core` (P-03) exactly as PLAT-58 wrote them: do not rename** | as PLAT-58 | nothing |

`app_kv` keys in use: `flag.<name>` (the feature flags of `Core/Flags.php`, among them `default_lots` and
`default_presence_cap`, both 10: this is where D15's "a server setting, not hard-coded" lives), `cron.<job>` (unix
seconds of the last run; do not put anything else under `cron.`, the health call reads them all as numbers), `timetable.<job>` (the last
run that nobody typed), `migrate.open` (the migration that is being applied, or that failed half way), `sweep.due` (after "back": `bin/sweep.php` has to run) and
`guard.<name>` (written by `bin/guards.php`), and `site.name` (the address of the site this database belongs to, written by the first
`bin/migrate.php`; the scripts refuse a database that carries another one). The earn rate of D37 belongs here as one more flag when P-20 adds it.
The migration inserts no rows: a missing key means the default in the code's one list.

## Every index, and the query that needs it

The queries are in `server/tests/migrations/queries.txt` by these names. `schema_test.php --plans` prints their plans.

| Index | Query |
|---|---|
| `users.uq_users_sub` | `sign_in_by_google`: every Google sign-in |
| `users.uq_users_public` | Every call that names a person by public id (`Guard::studentInClass`) |
| `users.ix_users_hmac` | Owner finds an account by typing an email; a pre-set role is matched at first sign-in |
| `users.ix_users_role` (role, approval, status) | Owner's list of adults waiting for approval |
| `users.ix_users_domain` | "Delete this school"; owner search by domain |
| `users.ix_users_ending`, `users.ix_users_workspace`, `users.ix_users_here`, `audit_log.ix_audit_action` (`0006_owner_domains.sql`) | The owner's numbers: accounts on each email ending, who was here today, refused codes. All read from the index alone |
| `users.ix_users_idle` (status, last_active_day) | Nightly: accounts with no class idle 90 days; soft-deleted accounts due for removal |
| `sessions.uq_sessions_token` | `session_by_token`: every signed-in request |
| `sessions.ix_sessions_user` | Sign out everywhere; suspend |
| `sessions.ix_sessions_expiry` | Nightly: expired sessions |
| `role_preassignments.uq_preassign_email`, `teacher_codes.uq_teacher_codes_hash`, `class_invites.uq_invite_token`, `roster_credentials.uq_roster_badge` | The lookup by fingerprint or hashed code, and one of each |
| `domain_rules.ix_domain_rules` (domain, priority) | Rule for a domain at first sign-in, highest priority first |
| `parent_agreements.ix_agreements_child` (child, parent) | Every request of a child, every sign-in and every way into a class: has this parent agreed for this child? (`Classes\Agreement`) |
| `parent_agreements.ix_agreements_parent`, `ix_agreements_keep` | The parent's list of agreements taken back; nightly: rows past their day |
| `teacher_code_redemptions.ix_tcr_user` | Which code approved this teacher |
| `classes.uq_classes_code` | Joining with a class code |
| `classes.uq_classes_public` | `Guard::classStaff`: every teacher call on a class |
| `classes.ix_classes_owner` (owner, status) | Counting a teacher's active classes under a lock (limit 10) |
| `classes.ix_classes_purge` (status, purge_after) | Nightly: archived classes whose 30 days are over; July 31 |
| `class_staff.uq_class_staff_one_owner` | Refuses a second owner |
| `class_staff.ix_class_staff_user` | "My classes" |
| `class_invites.ix_invite_email`, `ix_invite_class` | Invitations waiting for the person signing in; invitations of a class |
| `enrollments` primary key (class, user) | `roster_for_class`, `needs_me_bands`, login cards of a class: the roster is one read of neighbouring rows |
| `enrollments.uq_enr_one_live` | `current_class`; and it refuses a second active class |
| `enrollments.ix_enr_user` | A student's class history; `delete_class_1_roster_accounts` |
| `enrollments` primary key, `roster_credentials` primary key | `login_cards_for_class` |
| `skill_standards.ix_skill_standards_code` | Report by state standard |
| `student_settings.ix_student_settings_user`, `student_skill_rules.ix_student_skill_rules_user` | A child's settings wherever they are; the foreign key |
| `class_skill_rules.ix_class_skill_rules_skill`, `student_skill_rules.ix_student_skill_rules_skill` | The foreign key to `skills` (a skill in use cannot be deleted) |
| `player_profiles.uq_profile_import` | One old device save can be claimed by one account only (D38) |
| `wallet_ledger.uq_ledger_grant` (user, grant_id) | **Idempotency.** Also `coin_balance_check`, `fold_ledger_2_mark`, `fold_ledger_3_remove`, the delete guard's look for the summary row, and a child's coin history |
| `wallet_ledger.ix_ledger_user_source` (user, source, occurred_at) | `coins_from_source_since`: daily limits per source, Santa's ten minutes; `fold_ledger_1_summary`; coins by source in reports |
| `gifts.ix_gifts_class` (class, created_at) | The class's gift log, newest first |
| `gift_recipients.ix_gift_recipients_week` (user, week_start) | A child's gifts of a week (the undo); the foreign key |
| `gift_week_totals` primary key | `gift_week_add`, `teacher_gifts_this_week`: the 200-a-week limit |
| `student_gift_week_totals` primary key | `student_gift_week_add`, `student_gifts_this_week`: the 3-a-week limit |
| `game_sessions.uq_gs_client` (user, client_sid) | A game sent twice is stored once; a coin grant finds its game |
| `game_sessions.ix_gs_class_day` | Rebuild of `daily_game_stats`; deleting a class |
| `game_sessions.ix_gs_day` | `purge_old_sessions` |
| `answer_events.uq_ans_eid` (user, eid) | An answer sent twice is stored once; `student_recent_answers` |
| `answer_events.ix_ans_class_day` (class, day, skill) | `needs_me_answers_today`, `rollup_build_class_day`, a skill's wrong answers in a class, deleting a class |
| `answer_events.ix_ans_day` | `purge_old_answers`; the nightly de-identified totals |
| `daily_skill_stats` primary key | `rollup_add_answer`, `student_skill_by_day` |
| `daily_skill_stats.ix_dss_class` (class, day, skill) | `needs_me_skill_rows_today`, `class_skill_report`, `rollup_clear_class_day`, `purge_classless_skill_totals`, deleting a class |
| `daily_student_stats.ix_dst_class` (class, day) | `needs_me_recent_days`; who played today; `purge_classless_student_totals`; deleting a class |
| `daily_game_stats.ix_dgs_class` (class, day) | Activity by game; `purge_classless_game_totals`; deleting a class |
| `teacher_alerts.ix_alerts_class` (class, resolved_at, created_at) | Open alerts of a class, newest first |
| `teacher_alerts.ix_alerts_user` | The foreign key: alerts go with the child |
| `level_suggestions.ix_sugg_class`, `ix_sugg_user` | Open suggestions of a class; "one open per child and subject, not again for 14 days" |
| `audit_log.ix_audit_class`, `ix_audit_actor`, `ix_audit_target` | A class's history; what one person did; what happened to one thing |
| `data_requests.ix_requests_status` | Open requests, oldest first |
| `client_errors.uq_client_errors` | The same crash counts up instead of adding rows |
| every `..._by`, `ix_gifts_from` | The foreign key that sets the column to NULL when that adult's account is deleted |
| `sync_events` primary key (`user_id`, `eid`) | The sync: "which of these 200 ids have I seen?", one read by key for a batch |
| `sync_events.ix_sync_events_received`, `sync_flags.ix_sync_flags_received`, `once_claims.ix_once_claims_day`, `sync_days.ix_sync_days_day` | The nightly clean-up: ids after 400 days, the others after 90 |
| `sync_flags.ix_sync_flags_user` | The owner's page: the flagged events of one account, newest first |
| `once_claims` primary key (`user_id`, `claim_key`) | The sync: the keys a batch asks for; the Santa claims of a day (`s:` prefix); and all keys of one child for a save (a child has few: 52 at most) |
| `sync_days` primary key (`user_id`, `day`) | The sync: today's row, read once and written once for a batch |

Indexes audit 11 had and this schema does not, with the reason:
- `answer_events (user_id, occurred_at)`: event ids are UUID v7, which begin with the time, so `uq_ans_eid` already
  lists a child's answers in time order. One index fewer on the busiest table.
- `wallet_ledger (user_id, id)` and `(class_id, created_at)`: a child has about 1,000 ledger rows; the two indexes above
  reach them. Class coin reports go through the roster.
- `skill_state (user_id, due_on)`: a child's skill rows are always read all at once by primary key.
- `game_sessions (user_id, local_day)`: `daily_game_stats` answers that question.
- `enrollments.id` and `(class_id, status)`: the primary key is now (class, user), so a roster is stored together.
- `roster_credentials (class_id)`: the column is gone. A class's login cards are `login_cards_for_class`: the
  enrollments that are `active` now, joined to the credentials. Never list cards from `roster_credentials` alone, or by
  any enrollment row: a child who moved or was removed keeps a row, and their pictures must not show.

DASH-52 measured its year-long class report with a wider index (class, day, skill, student, right, total).
`ix_dss_class` stops at skill, because every answer updates those totals and a wide index would double that write. Add
the columns only if the year view is over 200 ms on staging.

## Answers

`answer_events` is the record L-09 builds and P-10 stores: **one format**. The sync event (PLAT-65) maps like this:

| L-09 says | Column | Note |
|---|---|---|
| event id, time | `eid`, `occurred_at`, `local_day`, `received_at` | `eid` is the idempotency key. The server corrects the clock and works out the day |
| skill, question grade, level, item id | `skill_key`, `subject`, `question_grade`, `level`, `item_id` | The browser sends the skill's id; the server looks up key and subject. Grade must be 0 (K) to 5 |
| (standard) | `standard_code` | The server copies it from `skill_standards` for this skill, **the question grade of this answer** and the class's standards set. Never the skill's lowest-grade code. NULL when that row's code is NULL |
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
and compares. Both statements take `:raw_kept_from`, the oldest day whose raw answers are all still there, and do
nothing for an older day: its raw rows are purged, and a rebuild would erase totals that are kept for the year.
`schema_test.php` proves that, proves the per-answer write and the rebuild give the same rows, and that a child whose
grade changed at midday has separate rows for each grade.

## Coins

**Idempotent.** Every grant, purchase and gift carries a `grant_id`, and (`user_id`, `grant_id`) is unique. A retry
hits the unique key: roll back, answer with the first result.

**Atomic, without trusting a read.** Every change is one transaction of two statements from `queries.txt`:
1. change the wallet in one statement: `wallet_earn` (adds, and makes the row if it is missing) or `wallet_spend`
   (`UPDATE ... SET balance = balance - :cost WHERE user_id = :u AND balance >= :cost`; 0 rows changed = not enough);
2. `ledger_add`, which copies `balance_after` from the wallet row the transaction has just changed and still locks.

Never "read the balance, compare in PHP, write it back": on MySQL and on MariaDB before 11.6.2 (and wherever
`innodb_snapshot_isolation` is OFF) two requests both read the old balance, and a plain `SELECT ... FOR UPDATE` on a
row that does not exist locks nothing. The reviewer saw wallet 14 against ledger −26 that way. The test runs two
connections against these statements with that setting ON and OFF: one purchase is paid, the other waits and is refused.
With it ON the loser may instead get error 1020 "record has changed since last read": roll back and run the
transaction again.

**Append-only.** A ledger row is written once. A mistake is corrected by a new row (`adjust`, `refund`, or source
`gift_undo`). Where the database allows triggers it refuses UPDATE, DELETE and REPLACE itself (see "Guards").

`grant_id` is made the same way every time, so the key does the work:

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
| A folded month | `fold:<yyyy-mm>:<source>` | the source it sums |

`kind`: earn, spend, gift, adjust, refund. `amount` is signed. `flags`: 1 capped, 2 suspect, 4 late, 8 a summary row
(its `balance_after` means nothing), 16 marked by the fold, about to be removed (never seen outside the fold's own
transaction). There is no "import" kind: D38 starts coins and bought items fresh.

**Teacher gifts: 200 a week per child, all staff together (D43).** The limit is the check on
`gift_week_totals.given`. A gift runs `gift_week_add` for each child first: one statement that adds to the week's
count, and that the database refuses (error 4025 on MariaDB, 3819 on MySQL, naming `ck_gift_week_totals_cap`) when the
week would pass 200. Two teachers at the same instant: the second statement waits for the first, then is refused. Only
after it succeeds are the coins granted (`wallet_earn`, `ledger_add`) and the `gift_recipients` row written, all in the
same transaction. For a class gift, read `teacher_gifts_this_week` to offer each child what is left, and treat a
refusal as "someone else just gave": read again. Undo runs `gift_week_take_back` for the gift's own `week_start` and
raises `gift_recipients.taken_back`. The 200 stays a constant; there is no setting.

**Gifts between students.** D93 and D95 replaced the 3 a week: a coin gift once a week for each classmate (`student_coin_gift` coins) and `student_item_gifts_week` items, 0 to 5. The gifts package must
reshape this table for it: its check still stops at 3. What is there now: the same pattern, already built: `student_gift_week_add` adds 1
to `student_gift_week_totals.given` and `ck_student_gift_week_cap` refuses the fourth, also when two arrive at once
(tested with two connections). Run it first in the gift's transaction, so a refused gift rolls everything back. A
founder-hat share (D38) does not run it. Whether a class allows gifts at all is the `game_json` switch, off until the
teacher turns it on; the gifts themselves are P-47's table.

**The week** of both limits is `week_start` from `week_start_of_day` ("Rules every table keeps").

**Folding old rows (PLAT-83).** After 90 days the nightly job replaces a child's `earn` rows of one calendar month
(UTC, by `occurred_at`) with one summary row per source. One transaction of three statements, in this order, on a
connection that has run `SET @snowday_ledger_fold = 1`:

| Step | Statement | What it does |
|---|---|---|
| 1 | `fold_ledger_1_summary` | Adds the summary row: flag 8, grant id `fold:<yyyy-mm>:<source>` |
| 2 | `fold_ledger_2_mark` | Sets flag 16 on the rows the summary replaces. The only UPDATE of the ledger there is |
| 3 | `fold_ledger_3_remove` | Deletes the marked rows |

The sum never changes. Fold only months older than the oldest event the sync still accepts, or a late retry could be
paid again. Gifts, purchases and adjustments are never folded. **The fold job is the only code allowed to set
`@snowday_ledger_fold`**, and it must be a job run from the command line, never a web request.

**Self-check:** `coin_balance_check` must equal `wallets.balance` for every child. Staff test play uses a wallet
with `sandbox = 1`.

## Guards

Three triggers make the database itself refuse what the server code must never do:

| Guard (`app_kv` key) | Trigger | Refuses |
|---|---|---|
| `guard.ledger` | `wallet_ledger_no_update` | Every UPDATE of a ledger row. One exception: with the fold variable exactly 1, setting flag 16 on an unmarked `earn` row that is not a summary, with every other column unchanged (the trigger compares them all; a test fails if a new column is not added to it) |
| | `wallet_ledger_no_delete` | Every DELETE, and so **every REPLACE of an existing row**. One exception: with the fold variable exactly 1, an `earn` row that carries flag 16 and whose summary row (`fold:<its month>:<its source>`, flag 8) is there. A foreign key's cascade does not fire triggers, so deleting an account still removes its rows |
| `guard.class_delete` | `classes_no_orphans` | Deleting a class while one of the five "class at that moment" tables still has its rows |

So the fold variable alone opens nothing. Tested as the API's database user with the variable unset, 0 and 1: UPDATE,
DELETE, REPLACE and "mark and change the amount" are refused every time; rows marked by hand with no summary row still
cannot be deleted or replaced; a summary row can be neither marked, deleted nor replaced; a purchase can be neither
marked nor deleted. What the database cannot check is that a summary row's amount is the true sum: someone who runs
all three fold statements with a false summary gets past it. That takes INSERT on the ledger, and anyone with INSERT
can also just add a false row; the nightly `coin_balance_check` against `wallets.balance` is what shows either.

**They are not migrations.** A shared host may refuse `CREATE TRIGGER` (nobody has yet checked ours: owner action
O-1), and a numbered migration that fails stops every later one. So:
- `php server/bin/guards.php` runs after `bin/migrate.php` (`dev.py migrate` does both). It adds or repairs the
  triggers, can be run any number of times, and when the database refuses it says so, records `missing` and still
  exits 0. `--status` only looks; `--require` exits 1 when one is missing.
- It records `guard.ledger` and `guard.class_delete` = `active` or `missing` in `app_kv`. The API's database user is
  not allowed to see triggers, so that record is what the health call should read: query `ledger_guard_state`.
- `python3 server/dev.py check` asks the database itself and prints `ledger guard: active` or `missing`.
- Tested by taking the trigger right away from the migrate user: migrations still apply, the guards step reports
  `missing (the database refused: 1142 ...)`, and the check shows it.
- A database user without the TRIGGER right cannot see triggers either. If the right is taken away after the guards
  were made, `guards.php` records `missing`, meaning "cannot be confirmed"; `dev.py check` then shows both facts.

### When a guard is `missing`
Then **UPDATE, REPLACE and DELETE of a ledger row succeed at the database level**, for any connection that has those
rights, and a bare `DELETE FROM classes` leaves answers and totals behind. What still protects the ledger:

| Protection | What it stops | What it does not stop |
|---|---|---|
| `uq_ledger_grant`, unique (`user_id`, `grant_id`) | A retry or a replayed request paying twice. This never depended on the triggers | Changing or removing a row that exists |
| The API's database user has no DROP, ALTER, CREATE or TRIGGER right | The API emptying or reshaping the table (`TRUNCATE` needs DROP), or removing a guard | Row-by-row UPDATE and DELETE |
| The server's ledger code is insert-only: the statements in `queries.txt` are the only ones it may run on `wallet_ledger`, and P-10's review must check that no other exists | A bug rewriting history, as long as the rule is kept | Nothing, if the rule is broken |
| The nightly `coin_balance_check` | Nothing; it reports a wallet that no longer equals its ledger | |

Ask the host for exactly these grants (the names are the plan's two database users):

```
GRANT SELECT, INSERT, UPDATE, DELETE ON <database>.* TO '<prefix>_app'@'localhost';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES, TRIGGER, LOCK TABLES
      ON <database>.* TO '<prefix>_migrate'@'localhost';
```

and, if the control panel can set rights for one table (many shared hosts cannot), the grant that gives the triggers'
protection without triggers: instead of the first line, grant the API user the four rights on every table but
`wallet_ledger`, and on that one only

```
GRANT SELECT, INSERT ON <database>.wallet_ledger TO '<prefix>_app'@'localhost';
```

The fold then runs as the migrate user. Never give the API user ALL PRIVILEGES, which is what most panels offer first.
If `CREATE TRIGGER` is refused with error 1419 the host has binary logging on and would have to set
`log_bin_trust_function_creators`; a shared host will probably say no, and the grants above are then the answer.
A backup made with `mysqldump` names each trigger's creator; restore with that name stripped from the dump, or with
`--skip-triggers` and then run `guards.php`.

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
| Daily totals, settings, alerts, suggestions, gifts of a class | The school year | With the class: archived July 31 unless `classes.keep_next_year`, deleted 30 days later (`ix_classes_purge`) by the seven steps below |
| Daily totals of a child with no class (class 0) | The school year | `purge_classless_skill_totals`, `..._student_totals`, `..._game_totals`, on the same date as the classes |
| The child's save, coins, skill progress | While the account lives | With the account |
| A "No" account with no class code (D10) | 30 days | Nightly, `ix_users_idle` |
| A student with no class, picture-password accounts included | 90 days after last activity | Nightly, `ix_users_idle` |
| Sessions, rate limits, crash reports | Hours to 30 days | Nightly |
| Seen event ids (migration 0002) | **400 days**, never less: it is what keeps an old event from counting twice | `Sync\Retention::purge($db)`, 5,000 at a time, by `ix_sync_events_received`. By the database's clock; deletes nothing when that clock has jumped over 36 hours since the last run, until a person overrides. To be called by the nightly job (P-15) |
| Flagged events, once-only keys of a day, a day's counters (migration 0002) | 90 days | The same call, by `ix_sync_flags_received`, `ix_once_claims_day`, `ix_sync_days_day` |
| A parent's agreement for a child (PLAT-80) | Until the child's account is deleted, then 2 years (`docs/legal-home-class.html` suggests it; the owner confirms) | `ChildData::delete()` sets `keep_until`; `Nightly::agreements()` also for a child who went another way, and removes the row after that day |
| Audit log | 2 years | Nightly, oldest ids first |

### Deleting one account: two statements, in this order
| Step | Statement | Why |
|---|---|---|
| 1 | `delete_student_1_preassignment` | A role the owner pre-set for this person's email is found by the same fingerprint. Without this the fingerprint would outlive the account (D32) |
| 2 | `delete_student_2_account` | The foreign keys remove the child from 27 tables: the four of the sync (seen events, flagged events, once-only keys, the day's counters), sessions, picture password, request or link to Google, enrollments, both settings tables, profile, inventory, badges, game stats, skill progress, wallet, ledger, gift rows and week counts, games, answers (and through them the question texts), the three totals, here-now, alerts, suggestions |

Tested: the student has rows in every column tied to a student before, and afterwards the id is found in no column of
any table except the audit entry that says it was deleted. For a very large account the job may first delete the
answers in chunks; the result is the same.

"Delete this student's data in my class" (a teacher's request for a child who stays in the system) is the same list
limited to one class: the five event and total tables `WHERE user_id = ? AND class_id = ?`, then the enrollment,
`student_settings`, `student_skill_rules`, alerts and suggestions for that pair.

### Deleting one class: seven statements, the only supported way
In order, each LIMIT step repeated until it deletes nothing:

| Step | Statement | Why |
|---|---|---|
| 1 | `delete_class_1_roster_accounts` | A picture-password child exists only inside a class, so the account goes with the class, **unless the child has ever been in another class that still exists**. A child who moved to another class keeps account, coins and pictures; so does one who came from another class (that account goes with its last class, or by the 90-day rule). Having only *asked* to join another class (a pending row) does not count: the account goes, and the request with it |
| 2-6 | `delete_class_2_answers` ... `delete_class_6_game_totals` | The five "class at that moment" tables, 5,000 rows at a time so no statement runs long on shared hosting |
| 7 | `delete_class_7_the_class` | The foreign keys take staff, invites, enrollments, settings, skill rules, alerts, suggestions, gifts and their recipients. Refused by the class guard while a row of steps 2-6 is left |

Tested on the fake school: the class has rows in every column that holds a class before, and afterwards the class id
is in no column except its audit entry. The Google students keep their accounts, coins, coin history and skill
progress.

What is left on purpose after either: the `audit_log` entry (numbers only) and `data_requests.target_id`.

A teacher's account cannot be deleted while it owns a class (`fk_classes_owner`): hand the class over or delete it
first. Deleting an adult sets every "who changed this" column that named them to NULL.

## Sizes, and the limit

**About 1.5 MB per student per school year at 5,000 answers** (measured by the reviewer on ten times the fake school:
raw answers kept 90 days with their question texts, the daily totals for the year, the ledger, everything else).
The hosting plan allows 3 GB per database:

| Answers per student per year | Students that fit in 3 GB |
|---|---|
| 5,000 (audit 08's assumption) | about 2,000 |
| 7,500 | about 1,500 |

That is well under audit 11's 4,800, because question texts and totals split by question grade cost more than it
assumed. The pilot (under 100 students) uses about 5% of the limit. Before the limit:
1. Watch it: the owner's health page (P-30) shows the database size against 3 GB with a projection. Act at half.
2. P-37 replaces stored question text by item ids: about a third of the raw-answer space.
3. Shorten raw answers from 90 to 60 days (a change to D34 and the published retention page, so the owner decides).
4. Move the database to a VPS or a managed database. The code does not change.
5. Past about 50 million answer rows, partition `answer_events` by month; the idempotency key then needs `local_day`
   in it (PLAT-59).

Widths: the longest indexed text is `users.google_sub` (255 ascii bytes) and `email_domain` (190 characters, 760
bytes), well inside InnoDB's 3,072. No row can outgrow a page: the long columns are JSON or text stored off the row.

## What is specific to one database engine, and where it is fenced

| Feature | Used for | In a local database |
|---|---|---|
| `ENUM`, `UNSIGNED`, `AUTO_INCREMENT`, `JSON`, `BINARY(n)`, sized text types, `KEY` inside `CREATE TABLE`, the table options | Table definitions | Converted line by line: `mt_to_sqlite()` in `server/tests/migrations/helpers.php` is the whole rule list (lists become `CHECK (x IN ...)`, unsigned becomes `CHECK (x >= 0)`, JSON becomes checked text) |
| Stored generated columns (`enrollments.live_user`, `class_staff.owner_class`) | One class at a time; one owner | The same words work in SQLite 3.31+ (`CASE`, not `IF()`) |
| Triggers with `SIGNAL` and a session variable (`bin/guards.php`, outside the migrations) | Guards | The update guard below, with no exception: the local edition does not fold (a family's ledger is small). The delete guards are not copied: SQLite fires triggers on a cascade, which would block deleting an account, and a family's file has one user |
| `INSERT ... ON DUPLICATE KEY UPDATE` | Totals, wallet, week counts, rate limits, flags | `INSERT ... ON CONFLICT (...) DO UPDATE`. Queries marked `engine: mysql` in `queries.txt` |
| `DELETE ... LIMIT` | Chunked deletes | Not needed: a family's data is small, delete without LIMIT |
| Row locks between connections | Two requests at once | One writer at a time: `BEGIN IMMEDIATE`. The single-statement wallet and week-count writes are right either way |
| `DAYOFWEEK(x) = 1` in a check; `DATE_SUB` in `week_start_of_day` | The week starts on Sunday | `strftime('%w', x) = '0'` (the converter does it); `date(:d, '-' \|\| strftime('%w', :d) \|\| ' days')` |
| `CONCAT` (the fold) | Folding the ledger | Not needed: no fold |
| `GET_LOCK` | The migration runner | Not needed |

Nothing else may be used without adding a row here (R16). In particular: no stored procedures, events, views,
full-text indexes, partitions, `REGEXP` in a check, or JSON functions in SQL.

## The local database

D61: the offline edition makes this same schema in a local database, with a parent password in place of Google.
`server/tests/migrations/local_db_test.php` converts the migrations, loads the fake school into SQLite unchanged, and
checks that the same rules hold there: no student email, one class at a time, one owner, grades in their range, a retry never
pays twice, both weekly gift limits, weeks that start on Sunday, a time zone that is not empty, the ledger cannot be
rewritten, the roll-up query gives the same totals, and deleting a student leaves nothing behind. The converter knows `CREATE TABLE`, an added index, and
`ALTER TABLE t DROP CONSTRAINT a, ADD CONSTRAINT b CHECK (...);` on one line; the test fails as soon as a migration alters a table in another way, so that the rule gets written. The ledger's update guard in SQLite's words:

```sql
CREATE TRIGGER wallet_ledger_no_update BEFORE UPDATE ON wallet_ledger
BEGIN SELECT RAISE(ABORT, 'wallet_ledger is append-only: add a new row instead'); END;
```

Stage S7 will add, in its own migration: a parent-password table and a third `users.auth_type`. Nothing in the 42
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

-- P-47 (S6). D44: gifts between students. A founder-hat share (D38) is a row of kind 'founder_hat' and is not
-- counted. The class switch is a setting. The limit of 3 a week is student_gift_week_totals (already made, with its
-- query student_gift_week_add), not a count of these rows.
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
  CONSTRAINT fk_student_gifts_to FOREIGN KEY (to_user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT ck_student_gifts_week CHECK (DAYOFWEEK(week_start) = 1)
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
-- must give each a delete_class step in queries.txt (schema_test.php fails without one) and add both to the class
-- guard in bin/guards.php.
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
  CONSTRAINT fk_wss_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT ck_wss_week CHECK (DAYOFWEEK(week_start) = 1)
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
  CONSTRAINT fk_wes_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT ck_wes_week CHECK (DAYOFWEEK(week_start) = 1)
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
| `enrollments`: primary key (class, user); `id` dropped; `live_user` uses `CASE` and counts the `active` row only | A roster is stored together; `IF()` does not exist in SQLite; a pending request must not block, and must not move, a child who is active elsewhere (D11) |
| `class_staff.owner_class` | The database accepted two owners for one class |
| `sessions`: a check that only `pre` has no user | It accepted an `owner` session with nobody behind it |
| `role_preassignments`: a student's hint is the bare domain; the row is deleted with the account | D32: part of a child's email name is not kept, in any form |
| `roster_credentials.class_id` dropped | It said where the picture password was made, not where the child is. Deleting that class destroyed a child who had moved |
| `classes`: `room_number` (D24), `keep_next_year` (D34), `presence_cap` default 10 (MP-31); `tz` has no default in SQL and may not be empty | Decisions. The default zone is the config value `default_tz` |
| `class_skill_rules`, `student_skill_rules`: `until_day` | A focus ends (DASH-20, P-18) |
| Every "who changed this" column can be NULL and is a foreign key | An adult's account can be deleted without leaving its number behind |
| `player_profiles.founder` (D38) | Decision |
| `inventory.source`: purchase, achievement, gift, founder, share, grant. No `import` | D38: bought items start fresh; the founder hat is claimed or shared |
| `skill_state`: key gains `question_grade`; mastery counters added; due-date index dropped | DASH-50 item 3 |
| `skills` has no `standard_code` or `standards_version`; `skill_standards` is keyed by skill, question grade and standards set and its code may be NULL; `answer_events.standard_code` may be NULL | L-04: a code belongs to a skill at a grade, and two skills have none in the 2023 set. One home, so the lowest-grade code cannot be copied by mistake |
| `skills.strand` 48 characters of normal text | The catalogue's strand names are longer than 24 and contain "&" |
| Question grades are checked to be 0 (K, since `0009_k_level.sql`) to 5 in answers, totals, skill progress, standards and suggestions | 9 and 200 were accepted |
| `wallet_ledger`: no `class_id`; kind `import` dropped; summary flag; guarded against UPDATE, DELETE and REPLACE | The ledger is the child's, not a class's: a class can be deleted without rewriting rows that may not be rewritten. D38 |
| `gifts`: `undone_at`, `undone_by`, `taken_back`, target `group`; `target_user_id` dropped; **no free-text note**. New `gift_recipients`, `gift_week_totals` and `student_gift_week_totals`, each `week_start` checked to be a Sunday | D43's and D44's weekly limits have to hold when two requests arrive at once; DASH-13's undo needs the amount per child and its week. A reason is a preset code, so no typed text sits beside a child's record |
| `game_sessions.quit`; `daily_game_stats` | DASH-50 item 2: quits must be countable after the raw rows go |
| `answer_events`: `final_correct`, `timed_out`, `rushed`, `no_answer`, `second_picked`, `error_tag2`, `workspace_ms`, `tools`; more answer types and contexts; picks 40 long; (user, time) index dropped | L-09, D6, D26, D57 |
| `answer_details`, without `local_day` | It is deleted through its answer's foreign key, so it needs no date of its own |
| `daily_skill_stats`: `question_grade` in the key; `got_there`, `rapid_count`, `help_count`. `daily_student_stats`: `active_secs`, `question_secs`, `rapid_count`, `lessons_done` | DASH-50 items 1, 5, 6 |
| `student_live` (no `class_id`; adds `build`) | DASH-50 item 8. A child is in one class, so the roster join already knows which |
| `teacher_alerts.type` is short text, not a fixed list | New alert kinds need no migration |
| `schema_migrations` is made by `bin/migrate.php` (version, name, sha256, applied_at) | P-02's runner. `legal/check_legal.py` knows it |

Kept exactly as audit 11 wrote them because P-03's code reads them: `app_kv`, `rate_limits`, `client_errors`,
`classes.id / public_id / flags_json`, `class_staff.class_id / user_id / staff_role`, `enrollments.class_id / user_id /
status`, `users.id / public_id / role / google_sub`, `sessions.kind`.

## Checks to run after any change

```
SNOWDAY_DEV_NAME=<name> python3 server/dev.py reset                      # migrations from empty, guards, the fake school
SNOWDAY_DEV_NAME=<name> python3 server/dev.py check                      # ends with "ledger guard: active"
SNOWDAY_DEV_NAME=<name> php server/tests/migrations/schema_test.php      # add --plans to see the query plans
php server/tests/migrations/local_db_test.php                            # the same schema in SQLite
python3 -B legal/check_legal.py server/migrations/*.sql                  # every stored column is in the published data list
```

## Not yet proven
- **MySQL 8.** Only MariaDB (11.8) is installed on the build computer. The files avoid what the two differ on (this
  page's rules), but nobody has run them on MySQL 8. The one line to watch there is `ck_sessions_user`: it checks a
  column whose foreign key deletes on cascade, which MySQL's manual allows (it forbids only SET NULL and the like) but
  which has not been tried. Also untried there: `DAYOFWEEK` in a check, and the delete guard reading its own table
  for the summary row (reading is allowed in a trigger; only writing the same table is not). The release job should
  run both tests on both engines.
- **The host.** Whether the hosting plan's database user may create a trigger (owner action O-1). The design no
  longer depends on the answer: see "Guards".
- The two-connection tests ran on MariaDB 11.8 with `innodb_snapshot_isolation` ON and OFF. OFF is how MySQL and
  MariaDB before 11.6.2 behave, but those versions themselves were not run.

## Reports (P-25, migration 0010)
`0010_reports.sql` adds no table and no column, only two indexes on `answer_events`:

| Index | The query that needs it |
|---|---|
| `ix_ans_missed` (class_id, no_answer, local_day) | `Reports\Source::missedSql`: questions left without an answer. They are in no daily total; about 1 answer in 30, so the index finds a few hundred rows instead of reading every answer of the class |
| `ix_ans_class_game` (class_id, game_id, local_day) | `Reports\Source::gameSql`: a report about one game, by skill. The totals by skill do not know the game |

Everything else reads the three daily totals **by their primary keys**: a report names the children of the class, and the rows of one child for a range of days lie side
by side. That is why the wider index on `daily_skill_stats` (see "Every index") was not needed. Every query also has `class_id = ?`: a total belongs to the class the
child was in at that moment. `tests/reports/reports_test.php` fails when one of them stops using its key (`--plans` prints the plans).

Measured with 540 children in 18 classes and a whole school year (1.3 million rows in `daily_skill_stats`), a class of 30, on a busy computer with a buffer pool of 64 MB:
every report over 90 days answers in under 300 ms (the slowest, by skill, 293; the map 280; one child 34), over a year in under 500.

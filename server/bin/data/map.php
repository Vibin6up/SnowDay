<?php
/* Where a child's data is: every table of the database, and how to find the rows about one child in it.
   delete_student.php, export_student.php and the test all read this one list. A table that is not here makes
   tests/gate/delete_test.php fail, so a new package has to say here what its table holds.

   table => ['who'  => how to find the child's rows (:id is users.id), or null when the table holds nothing about a child,
             'goes' => 'cascade'  the row goes with the account, by its foreign key
                       'by hand'  ChildData::delete() removes it itself
                       'emptied'  the row stays without saying whom it was about
                       'dated'    the row stays as a proof, as numbers, and gets the day on which the nightly job removes it
                       'note'     the note that a request was carried out: a number, no name
                       'swept'    no foreign key: ChildData::delete() takes the rows that 'who' finds
             'left' => conditions that find rows whose child, class or grown-up is not there any more. The night job deletes them
                       (Nightly::orphans), and so does every "back" to an older release (sweep.php). {t} is the table itself
             'blank' => [condition, what to set]: the same for a row that stays, but must not say whom it was about
             'stays' => why such rows need no 'left': one of the three is wanted for every table with child data, and for every column that names
                       an account or a class without a foreign key. tests/gate/delete_test.php fails otherwise
             'hide' => columns the export leaves out, because they are internal numbers or say something about somebody else
             'secret' => columns that are never exported, whoever asks: they sign somebody in, or could be worked back. The test wants
                       every column with such a name here
             'coming' => the package that will make the table: until then it may be missing
             'why'  => for a table without child data: what it holds instead] */
declare(strict_types=1);

$nobody = '{t}.user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM users o WHERE o.id = {t}.user_id)';
$noClass = '{t}.class_id <> 0 AND NOT EXISTS (SELECT 1 FROM classes k WHERE k.id = {t}.class_id)';      // 0 = there was no class
$mine = fn (string ...$hide): array => ['who' => 'user_id = :id', 'goes' => 'cascade', 'hide' => ['user_id', ...$hide], 'left' => [$nobody]];
$there = fn (string ...$hide): array => ['left' => [$nobody, $noClass]] + $mine(...$hide);              // with "the class at that moment"
$stays = fn (string $why): array => ['stays' => $why];
$secret = fn (string ...$columns): array => ['secret' => $columns];
$none = fn (string $why): array => ['who' => null, 'why' => $why];

return [
    // ---- who they are
    'users' => ['who' => 'id = :id', 'goes' => 'by hand', 'hide' => ['id', 'approved_by']] + $secret('email_hmac', 'google_sub') + $stays('the account itself'),
    'google_links' => $mine('public_id', 'approved_by') + $secret('google_sub', 'email_hmac'),      // a Google account a child asked to add
    'sessions' => $mine('id') + $secret('token_hash', 'csrf_secret', 'ip_hmac', 'pre_claims'),
    'roster_credentials' => $mine() + $secret('badge_hash', 'pin_pictures'),
    'roster_badges' => $mine(),                             // the shape beside the name; no secret
    'role_preassignments' => ['who' => 'email_hmac = (SELECT email_hmac FROM users WHERE id = :id)', 'goes' => 'by hand', 'hide' => ['id', 'created_by']] + $secret('email_hmac') + $stays('made before there is an account; the night job ends it by its own date'),
    'teacher_code_redemptions' => $mine('code_id'),          // a grown-up's account that became a student's

    'school_people' => $mine('set_by'),                      // the school of a child with a picture card, or a teacher's
    'student_merges' => ['who' => '(user_id = :id OR gone_user_id = :id)', 'goes' => 'cascade', 'hide' => ['user_id', 'gone_user_id', 'merged_by'], 'left' => [$nobody, 'NOT EXISTS (SELECT 1 FROM users g WHERE g.id = {t}.gone_user_id)']],      // two accounts of one child

    // ---- classes and settings
    'enrollments' => $mine('live_user', 'ended_by'),
    'student_settings' => $mine('updated_by'),
    'student_skill_rules' => $mine('updated_by'),
    'teacher_alerts' => $mine('id'),
    'level_suggestions' => $mine('id', 'decided_by'),

    // ---- the save and the coins
    'player_profiles' => $mine() + $secret('import_fingerprint'),
    'inventory' => $mine('ledger_id'),
    'achievements_unlocked' => $mine(),
    'game_stats' => $mine(),
    'skill_state' => $mine(),
    'wallets' => $mine(),
    'wallet_ledger' => $mine('id', 'grant_id', 'ref_id')      /* made of numbers of gifts and matches; "source" says it in words */,
    'gift_recipients' => $mine('gift_id'),
    'gift_week_totals' => $mine(),
    'student_gift_week_totals' => $mine(),

    // ---- what happened
    'game_sessions' => $there('id', 'client_sid', 'match_id'),
    'answer_events' => $there('eid', 'client_sid'),           // its id stays in the export: answer_details points at it
    'answer_details' => ['who' => 'answer_id IN (SELECT id FROM answer_events WHERE user_id = :id)', 'goes' => 'cascade', 'hide' => [], 'left' => ['NOT EXISTS (SELECT 1 FROM answer_events a WHERE a.id = {t}.answer_id)']],
    'daily_skill_stats' => $there(),
    'daily_student_stats' => $there(),
    'daily_game_stats' => $there(),
    'student_live' => $mine(),

    // ---- neighborhoods and houses (0014)
    'neighborhoods' => $none('class streets and shared tree light counts; no child is named in this table'),
    'houses' => $mine('id', 'neighborhood_id'),
    'house_stickers' => [
        'who' => '(giver_user_id = :id OR house_id IN (SELECT id FROM houses WHERE user_id = :id))',
        'goes' => 'cascade',
        'hide' => ['id', 'house_id', 'giver_user_id'],
        'left' => [
            'NOT EXISTS (SELECT 1 FROM houses h WHERE h.id = {t}.house_id)',
            'NOT EXISTS (SELECT 1 FROM users o WHERE o.id = {t}.giver_user_id)',
        ],
    ],

    // ---- the sync (P-09)
    'sync_events' => $mine('eid'),
    'sync_flags' => $mine('id', 'eid'),
    'once_claims' => $mine('eid'),
    'sync_days' => $mine(),

    // ---- records and small state
    'audit_log' => ['who' => "((target_type = 'user' AND target_id = :id) OR actor_id = :id)", 'goes' => 'emptied', 'hide' => ['id', 'actor_id', 'target_id'],
        'blank' => ["target_type = 'user' AND action NOT IN ('student.deleted', 'user.deleted', 'student.exported', 'user.removed_empty', 'user.removed_waiting') AND target_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM users o WHERE o.id = audit_log.target_id)", 'target_id = NULL, details = NULL, ip_hmac = NULL']]
        + $secret('ip_hmac') + $stays('actor_id and class_id: numbers in the record of changes, which goes after two years'),
    // The proof that a parent agreed (docs/legal-home-class.html): kept two years after the child, as account numbers only.
    'parent_agreements' => ['who' => 'child_no = :id', 'goes' => 'dated', 'hide' => ['id', 'child_no', 'parent_no', 'keep_until']] + $stays('a proof kept on purpose; Nightly::agreements gives it its last day (child_no, parent_no)'),
    'data_requests' => ['who' => "target_type = 'user' AND target_id = :id", 'goes' => 'note', 'hide' => ['id', 'requested_by', 'target_id']] + $stays('the note that a deletion was done: its number is wanted after a restore (target_id)'),
    'app_kv' => ['who' => "k = 'move.:id'", 'goes' => 'by hand', 'hide' => ['k', 'v'], 'left' => ["k REGEXP '^move[.][0-9]+$' AND NOT EXISTS (SELECT 1 FROM users o WHERE o.id = CAST(SUBSTRING({t}.k, 6) AS UNSIGNED))"]],
    'rate_limits' => ['who' => "bucket LIKE '%:u:id'", 'goes' => 'by hand', 'hide' => []] + $stays('counts tries for a day at most'),

    // ---- nothing about a child
    'classes' => $none('the class, and the grown-up who owns it'),
    'class_staff' => $none('the grown-ups of a class'),
    'class_invites' => $none('invitations for grown-ups'),
    'class_settings' => $none('settings of a whole class'),
    'class_pictures' => $none('how many pictures a class\'s cards have'),
    'family_classes' => $none('which classes a parent made'),
    'class_skill_rules' => $none('skill rules of a whole class'),
    'gifts' => $none('how much was given to a class or to how many children; who got it is in gift_recipients'),
    'domain_rules' => $none('school domains'),
    'domain_rule_approves' => $none('which school domains let teachers in without waiting'),
    'schools' => $none('the names of the schools'),
    'school_endings' => $none('which school a school domain belongs to'),
    'home_openings' => $mine('opened_by'),         // a parent's account that became a student's
    'auto_approvals' => $mine('rule_id'),          // a grown-up's account that became a student's
    'staff_tour' => $mine(),                       // the same: which chapters of the dashboard's tour they had seen as a grown-up
    'teacher_codes' => $none('codes for grown-ups'),
    'skills' => $none('the list of skills'),
    'skill_standards' => $none('the state\'s standard codes'),
    'client_errors' => $none('crash reports, grouped; the server takes names of folders, addresses and long codes out'),
    'schema_migrations' => $none('which database changes were applied'),
];

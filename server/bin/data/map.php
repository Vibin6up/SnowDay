<?php
/* Where a child's data is: every table of the database, and how to find the rows about one child in it.
   delete_student.php, export_student.php and the test all read this one list. A table that is not here makes
   tests/gate/delete_test.php fail, so a new package has to say here what its table holds.

   table => ['who'  => how to find the child's rows (:id is users.id), or null when the table holds nothing about a child,
             'goes' => 'cascade'  the row goes with the account, by its foreign key
                       'by hand'  ChildData::delete() removes it itself
                       'emptied'  the row stays without saying whom it was about
                       'note'     the note that a request was carried out: a number, no name
             'hide' => columns the export leaves out, because they are keys or say something about somebody else
             'why'  => for a table without child data: what it holds instead] */
declare(strict_types=1);

$mine = fn (string ...$hide): array => ['who' => 'user_id = :id', 'goes' => 'cascade', 'hide' => ['user_id', ...$hide]];
$none = fn (string $why): array => ['who' => null, 'why' => $why];

return [
    // ---- who they are
    'users' => ['who' => 'id = :id', 'goes' => 'by hand', 'hide' => ['id', 'email_hmac', 'approved_by']],
    'sessions' => $mine('id', 'token_hash', 'csrf_secret', 'ip_hmac'),
    'roster_credentials' => $mine('badge_hash'),
    'role_preassignments' => ['who' => 'email_hmac = (SELECT email_hmac FROM users WHERE id = :id)', 'goes' => 'by hand', 'hide' => ['id', 'email_hmac', 'created_by']],
    'teacher_code_redemptions' => $mine('code_id'),          // a grown-up's account that became a student's

    // ---- classes and settings
    'enrollments' => $mine('live_user', 'ended_by'),
    'student_settings' => $mine('updated_by'),
    'student_skill_rules' => $mine('updated_by'),
    'teacher_alerts' => $mine('id'),
    'level_suggestions' => $mine('id', 'decided_by'),

    // ---- the save and the coins
    'player_profiles' => $mine('import_fingerprint'),
    'inventory' => $mine('ledger_id'),
    'achievements_unlocked' => $mine(),
    'game_stats' => $mine(),
    'skill_state' => $mine(),
    'wallets' => $mine(),
    'wallet_ledger' => $mine('id'),
    'gift_recipients' => $mine('gift_id'),
    'gift_week_totals' => $mine(),
    'student_gift_week_totals' => $mine(),

    // ---- what happened
    'game_sessions' => $mine('id', 'client_sid', 'match_id'),
    'answer_events' => $mine('eid', 'client_sid'),           // its id stays in the export: answer_details points at it
    'answer_details' => ['who' => 'answer_id IN (SELECT id FROM answer_events WHERE user_id = :id)', 'goes' => 'cascade', 'hide' => []],
    'daily_skill_stats' => $mine(),
    'daily_student_stats' => $mine(),
    'daily_game_stats' => $mine(),
    'student_live' => $mine(),

    // ---- records and small state
    'audit_log' => ['who' => "((target_type = 'user' AND target_id = :id) OR actor_id = :id)", 'goes' => 'emptied', 'hide' => ['id', 'actor_id', 'target_id', 'ip_hmac']],
    'data_requests' => ['who' => "target_type = 'user' AND target_id = :id", 'goes' => 'note', 'hide' => ['id', 'requested_by', 'target_id']],
    'app_kv' => ['who' => "k = 'move.:id'", 'goes' => 'by hand', 'hide' => ['k', 'v']],
    'rate_limits' => ['who' => "bucket LIKE '%:u:id'", 'goes' => 'by hand', 'hide' => []],

    // ---- nothing about a child
    'classes' => $none('the class, and the grown-up who owns it'),
    'class_staff' => $none('the grown-ups of a class'),
    'class_invites' => $none('invitations for grown-ups'),
    'class_settings' => $none('settings of a whole class'),
    'class_skill_rules' => $none('skill rules of a whole class'),
    'gifts' => $none('how much was given to a class or to how many children; who got it is in gift_recipients'),
    'domain_rules' => $none('school domains'),
    'teacher_codes' => $none('codes for grown-ups'),
    'skills' => $none('the list of skills'),
    'skill_standards' => $none('the state\'s standard codes'),
    'client_errors' => $none('crash reports, grouped; the server takes names of folders, addresses and long codes out'),
    'schema_migrations' => $none('which database changes were applied'),
];

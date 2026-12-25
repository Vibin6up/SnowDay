<?php
declare(strict_types=1);

$in = fn (string $before, string $keys): string => preg_replace('/(\S+)/', "$before.$1", $keys);
$account = 'id role approval approved_via approved_at status display_name email domain workspace login class class.id class.name classes_owned class_limit created_at last_login_at last_active_day can_change school school.id school.names school.names.[] home_classes';
$one = 'account ' . $in('account', $account) . ' classes classes.[] classes.[].id classes.[].name classes.[].status classes.[].staff_role can_remove merged merged.at merged.until merged.display_name';
$code = 'id label ends_with state grants class_limit max_uses uses bound bound_domain created_at expires_at revoked_at';
$preset = 'id hint role approval created_at expires_at';
$rule = 'id domain outcome local_pattern priority note created_at accounts accounts.owner accounts.teachers accounts.parents accounts.waiting accounts.denied accounts.students accounts.picture_students school school.id school.name';
$waited = 'waiting_teachers waiting_teachers.[] ' . $in('waiting_teachers.[]', 'id display_name email asked_at') . ' more';
$flags = 'flags flags.answers_upload flags.student_signup flags.parent_approval flags.earn_rate flags.teacher_gift_week flags.student_coin_gift flags.student_item_gifts_week allowed allowed.* others others.*';
$standing = 'role approval may_create_classes class_limit message note can_enter_code asked_at removed_after approved_at';

$school = 'school ' . $in('school', 'id name endings teachers children');
$aSchool = function (World $w): void {
    $w->db->exec("REPLACE INTO schools (id, name, created_at) VALUES (" . World::ROW . ", 'Gate School', '2026-12-01 08:00:00')");
};

// The owner's page, second half.
$page = [
    'GET /owner/health' => ['for' => 'site owner', 'keys' => 'as_of local accounts_mode jobs jobs.[] ' . $in('jobs.[]', 'job state at failed failed.[]') . ' server_errors server_errors.[] ' . $in('server_errors.[]', 'route error at seen last_at')
        . ' crashes crashes.[] ' . $in('crashes.[]', 'build message browser seen first_at last_at') . ' more_crashes unlikely unlikely.[] '
        . $in('unlikely.[]', 'at kind reasons reasons.[] counted amount student student.id student.display_name student.class') . ' more_unlikely days'],
    'GET /owner/schools' => ['for' => 'site owner', 'before' => $aSchool, 'keys' => 'schools schools.[] ' . $in('schools.[]', 'id name endings teachers children')],
    'POST /owner/schools' => ['for' => 'site owner, fresh', 'body' => ['name' => 'Gate New School'], 'ok' => 201, 'keys' => $school,
        'before' => fn (World $w) => $w->db->exec("DELETE FROM schools WHERE name = 'Gate New School'")],
    'PATCH /owner/schools/{school}' => ['for' => 'site owner, fresh', 'before' => $aSchool, 'body' => ['name' => 'Gate School Two'], 'keys' => $school],
    'DELETE /owner/schools/{school}' => ['for' => 'site owner, fresh', 'before' => $aSchool, 'body' => [], 'ok' => 204, 'keys' => ''],
    'GET /owner/summary' => ['for' => 'site owner', 'keys' => 'people people.students people.teachers people.parents people.waiting people.paused signed_in_today signed_in_today.students signed_in_today.adults
        classes classes.active classes.archived codes codes.unused codes.used codes.refused_last_7_days school_day school_day.today school_day.tz as_of'],
    'GET /owner/auto-joined' => ['for' => 'site owner', 'keys' => 'accounts accounts.[] ' . $in('accounts.[]', "$account ending joined_at") . ' next'],
    'GET /owner/teacher-codes/refused' => ['for' => 'site owner', 'keys' => 'refused refused.[] refused.[].at refused.[].reason refused.[].account refused.[].account.* refused.[].code refused.[].code.*'],
    'PATCH /owner/domain-rules/{rule}' => ['for' => 'site owner, fresh', 'body' => ['note' => 'gate two'],
        'keys' => 'rule ' . $in('rule', $rule) . " $waited"],
    'GET /owner/domain-rules/{rule}/waiting-teachers' => ['for' => 'site owner', 'keys' => $waited],
    'POST /owner/domain-rules/{rule}/waiting-teachers/approve' => ['for' => 'site owner, fresh', 'body' => ['accounts' => ['{waiting}']], 'keys' => "approved approved.[] skipped skipped.[] $waited",
        'before' => function (World $w): void {
            $w->db->exec("UPDATE domain_rules SET domain = 'gate-school.example', outcome = 'staff' WHERE id = " . World::ROW);
            $w->db->exec('REPLACE INTO domain_rule_approves (rule_id, created_at) VALUES (' . World::ROW . ", '2026-12-01 08:00:00')");
        }],
];

return $page + [
    // The waiting adult's own two. A good code after a "no" is answered like a wrong one.
    'GET /teacher/approval' => ['for' => 'adult', 'keys' => $standing],
    'POST /teacher/redeem-code' => ['for' => 'adult', 'body' => ['code' => World::TEACHER_CODE], 'keys' => $standing,
        'but' => ['refused' => 404] + array_fill_keys([...Audience::TEACHERS, ...Audience::OWNER], 409)],

    'GET /owner/pending' => ['for' => 'site owner', 'keys' => 'pending pending.[] ' . $in('pending.[]', 'id role display_name email domain workspace staff_ending approved_from_domain asked_at removed_after can_approve') . ' more parents_open'],
    'POST /owner/pending/{uid}/approve' => ['for' => 'site owner, fresh', 'body' => ['class_limit' => 3], 'keys' => $one],
    'POST /owner/pending/{uid}/deny' => ['for' => 'site owner, fresh', 'body' => [], 'keys' => $one],
    'POST /owner/users/find' => ['for' => 'site owner', 'body' => ['q' => 'Zibbet'], 'keys' => 'accounts accounts.[] ' . $in('accounts.[]', $account) . ' next'],
    'GET /owner/users/{uid}' => ['for' => 'site owner', 'ids' => ['uid' => '{student}'], 'keys' => $one],
    'PATCH /owner/users/{uid}' => ['for' => 'site owner, fresh', 'ids' => ['uid' => '{teacher_other}'], 'body' => ['status' => 'suspended'], 'keys' => $one],
    'POST /owner/users/{uid}/logout-all' => ['for' => 'site owner, fresh', 'body' => [], 'ok' => 204, 'keys' => ''],

    'GET /owner/teacher-codes' => ['for' => 'site owner', 'keys' => 'teacher_codes teacher_codes.[] ' . $in('teacher_codes.[]', $code)],
    'POST /owner/teacher-codes' => ['for' => 'site owner, fresh', 'body' => ['max_uses' => 2], 'ok' => 201, 'keys' => 'code teacher_code ' . $in('teacher_code', $code)],
    'GET /owner/teacher-codes/{code}' => ['for' => 'site owner', 'keys' => 'teacher_code ' . $in('teacher_code', $code) . ' used_by used_by.[] ' . $in('used_by.[]', 'id display_name email approval at')],
    'POST /owner/teacher-codes/{code}/revoke' => ['for' => 'site owner, fresh', 'body' => [], 'keys' => 'teacher_code ' . $in('teacher_code', $code)],

    'GET /owner/preassignments' => ['for' => 'site owner', 'keys' => 'preassignments preassignments.[] ' . $in('preassignments.[]', $preset)],
    'POST /owner/preassignments' => ['for' => 'site owner, fresh', 'body' => ['email' => 'new.teacher@gate-school.example', 'role' => 'teacher'], 'ok' => 201, 'keys' => 'preassignment ' . $in('preassignment', $preset)],
    'DELETE /owner/preassignments/{preset}' => ['for' => 'site owner, fresh', 'body' => [], 'ok' => 204, 'keys' => ''],

    'GET /owner/domain-rules' => ['for' => 'site owner', 'keys' => 'rules rules.[] ' . $in('rules.[]', $rule)],
    'POST /owner/domain-rules' => ['for' => 'site owner, fresh', 'body' => ['domain' => 'gate-new.example', 'outcome' => 'student'], 'ok' => 201, 'keys' => 'rule ' . $in('rule', $rule) . " $waited"],
    'DELETE /owner/domain-rules/{rule}' => ['for' => 'site owner, fresh', 'body' => [], 'ok' => 204, 'keys' => ''],

    'GET /owner/flags' => ['for' => 'site owner', 'keys' => $flags],
    'PUT /owner/flags' => ['for' => 'site owner, fresh', 'body' => ['student_signup' => 'open'], 'keys' => $flags],
];

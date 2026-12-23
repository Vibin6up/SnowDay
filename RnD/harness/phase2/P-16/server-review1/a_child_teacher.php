<?php
/* A. Can a child become a teacher?  B. Can a teacher become a student / the owner be locked out? */
declare(strict_types=1);
require __DIR__ . '/boot.php';
$o = new Office(4);
$owner = $o->signIn('seed-owner');
$rule = fn (string $d, string $out, array $more = []): array => $owner->call('POST', '/owner/domain-rules', ['domain' => $d, 'outcome' => $out] + $more);
$wipe = fn () => $o->run('DELETE FROM domain_rules');
$r3 = fn (array $r): array => [$r['status'], $r['json']['error']['code'] ?? ($r['json']['rule']['outcome'] ?? null), $r['json']['error']['fields'] ?? null];

echo "\n== A1 day-zero set-up: one ending for children AND staff, no accounts yet ==\n";
note('student rule with a digits pattern on mix.example', $r3($rule('mix.example', 'student', ['local_pattern' => '\d+'])));
note('staff_approved on the SAME ending, no confirm', $r3($rule('mix.example', 'staff_approved')));
note('child 20311@mix.example', says($o, 'a1', 'no', '20311@mix.example', 'mix.example'));
note('child amy.b@mix.example taps "teacher"', says($o, 'a2', 'teacher', 'amy.b@mix.example', 'mix.example'));
$u = $o->user('a2');
if ($u) {
    $b = $o->signIn('seed-ow-a2');
    note('  ... may make classes?', $b->call('GET', '/teacher/approval')['json']['may_create_classes'] ?? null);
    note('  ... can turn back with "I am a student"?', brief($b->call('POST', '/student/join', ['code' => 'ABCDEF', 'i_am_student' => true])));
}
$wipe();

echo "\n== A2 staff ending first, student accounts arrive later ==\n";
note('staff_approved dist.example (nobody there yet)', $r3($rule('dist.example', 'staff_approved')));
$o->flag('student_signup', 'open');
note('child answers "teacher" (only teacher/parent offered)', says($o, 'a3', 'teacher', 'kid7@dist.example', 'dist.example'));
note('child cannot say "no" there', says($o, 'a4', 'no', 'kid8@dist.example', 'dist.example'));
$o->flag('student_signup', 'pilot');
$wipe();

echo "\n== A3 which claim is trusted: hd or the address? ==\n";
plant($o, 'staff.elm.example', 'staff', null, true);
foreach ([
    'hd of ANOTHER school, address at the staff ending' => ['x1@staff.elm.example', 'evil.example'],
    'no hd (private Google account on that address)' => ['x2@staff.elm.example', null],
    'look-alike: staff.elm.example.evil.example' => ['x3@staff.elm.example.evil.example', 'evil.example'],
    'look-alike: hd = staff.elm.example, address elsewhere' => ['x4@evil.example', 'staff.elm.example'],
    'sub-domain of the ending' => ['x5@a.staff.elm.example', 'elm.example'],
    'trailing dot' => ['x6@staff.elm.example.', 'elm.example'],
    'spaces around' => [' x7@staff.elm.example ', 'elm.example'],
    'upper case' => ['X8@STAFF.ELM.EXAMPLE', 'ELM.EXAMPLE'],
    'two @ signs' => ['x9@evil.example@staff.elm.example', 'elm.example'],
    'new line inside' => ["x10@staff.elm.example\n", 'elm.example'],
    'tab after the @' => ["x11@\tstaff.elm.example", 'elm.example'],
    'fullwidth letters' => ["x12@\u{FF53}taff.elm.example", 'elm.example'],
    'long s (U+017F)' => ["x13@\u{017F}taff.elm.example", 'elm.example'],
    'punycode twin' => ['x14@xn--staff-9ua.elm.example', 'elm.example'],
    'student only before the @' => ['student.x15@staff.elm.example', 'elm.example'],
    'hd is the student Workspace, address at staff ending' => ['x16@staff.elm.example', 'students.elm.example'],
] as $what => [$email, $hd]) {
    static $i = 0;
    note($what, says($o, 'a3x' . ++$i, 'teacher', $email, $hd));
}
foreach (['hd is a list' => ['elm.example'], 'hd is true' => true, 'hd is ""' => '', 'hd has a space' => 'elm.example '] as $what => $hd) {
    static $j = 0;
    $b = $o->browser();
    $b->google($o->google, ['sub' => 'seed-ow-a3h' . ++$j, 'email' => "h$j@staff.elm.example", 'hd' => $hd]);
    if (($b->last['json']['state'] ?? '') === 'needs_role') {
        $b->call('POST', '/auth/role', ['answer' => 'teacher'] + YES);
    }
    $u = $o->user("a3h$j");
    note($what, $u ? [$u['role'], $u['approval'], $u['email_domain'], $u['hd']] : brief($b->last));
}
$b = $o->browser();
$b->google($o->google, ['sub' => 'seed-ow-a3v', 'email' => 'v@staff.elm.example', 'hd' => 'elm.example', 'email_verified' => false]);
note('email_verified false', brief($b->last));

echo "\n== A4 the role answer: replay, twice, other answers ==\n";
$b = arrive($o, 'a4a', 'r1@staff.elm.example', 'elm.example');
$pre = $b->cookies;
$csrf = $b->csrf;
note('answer "owner"', brief($b->call('POST', '/auth/role', ['answer' => 'owner'] + YES)));
note('answer "student"', brief($b->call('POST', '/auth/role', ['answer' => 'student'] + YES)));
note('answer "no" (not offered)', brief($b->call('POST', '/auth/role', ['answer' => 'no'])));
note('answer ["teacher"]', brief($b->call('POST', '/auth/role', ['answer' => ['teacher']] + YES)));
note('teacher without the adult tick', brief($b->call('POST', '/auth/role', ['answer' => 'teacher', 'consent_version' => 1])));
note('teacher, role/approval smuggled in', brief($b->call('POST', '/auth/role', ['answer' => 'teacher', 'approval' => 'approved', 'role' => 'owner'] + YES)));
note('  account now', array_intersect_key($o->user('a4a'), ['role' => 1, 'approval' => 1]));
$b2 = $o->browser();
$b2->cookies = $pre;
$b2->csrf = $csrf;
note('the same half-signed-in cookies replayed', brief($b2->call('POST', '/auth/role', ['answer' => 'teacher'] + YES)));
// A parent at the ending, then tries to become a teacher by signing in again.
note('parent at the staff ending', says($o, 'a4p', 'parent', 'p@staff.elm.example', 'elm.example'));
note('  ... signs in again hoping for the question', says($o, 'a4p', 'teacher', 'p@staff.elm.example', 'elm.example'));
// A sealed-address cookie of somebody else.
$kid = arrive($o, 'a4k', 'kid@elm.example', 'elm.example');
$tea = arrive($o, 'a4t', 't@staff.elm.example', 'elm.example');
$mix = $o->browser();
$mix->cookies = $kid->cookies;
$mix->csrf = $kid->csrf;
foreach ($tea->cookies as $k => $v) {
    if ($k !== 'sd') {
        $mix->cookies[$k] = $v;        // the teacher's sealed address with the child's half-session
    }
}
note('child half-session + a staff person\'s sealed address', brief($mix->call('POST', '/auth/role', ['answer' => 'teacher'] + YES)));
$u = $o->user('a4k');
note('  ... the child account', $u ? [$u['role'], $u['approval'], $u['email']] : null);

echo "\n== A5 accounts that already exist ==\n";
$config = SnowDay\Core\PrivateConfig::load(getenv('P16_SERVER'), '');
$at = fn (string $n, string $role, array $more = []) => $o->make($n, $role, $more + ['email_domain' => 'staff.elm.example', 'hd' => 'elm.example',
    'email' => $role === 'student' ? null : "$n@staff.elm.example", 'email_hmac' => SnowDay\Auth\Identity::fingerprintOf("$n@staff.elm.example", $config)]);
$at('e-kid', 'student');
$at('e-wait', 'teacher');
$at('e-den', 'teacher', ['approval' => 'revoked']);
$at('e-par', 'parent');
$at('e-del', 'teacher', ['status' => 'deleted']);
foreach (['e-kid', 'e-wait', 'e-den', 'e-par', 'e-del'] as $n) {
    $b = arrive($o, $n, "$n@staff.elm.example", 'elm.example');
    $u = $o->user($n);
    note("$n signs in again", [...brief($b->last), $u['role'], $u['approval']]);
    $b->call('POST', '/auth/role', ['answer' => 'teacher'] + YES);
    $u = $o->user($n);
    note('  ... then posts "teacher" anyway', [...brief($b->last), $u['role'], $u['approval']]);
}
// Upper-case twin of a student's address with a new Google id: does the fingerprint check hold?
note('new Google id, E-KID@STAFF.ELM.EXAMPLE', says($o, 'e-kid2', 'teacher', 'E-KID@STAFF.ELM.EXAMPLE', 'elm.example'));
note('new Google id, plus-address e-kid+x@', says($o, 'e-kid3', 'teacher', 'e-kid+x@staff.elm.example', 'elm.example'));
note('new Google id, dots e.-kid@', says($o, 'e-kid4', 'teacher', 'e.-kid@staff.elm.example', 'elm.example'));

echo "\n== A6 rule changed while the question is open ==\n";
$wipe();
$id = (string) $rule('race.example', 'staff_approved')['json']['rule']['id'];
$open = array_map(fn ($i) => arrive($o, "a6-$i", "r$i@race.example", 'race.example'), range(1, 6));
$calls = array_map(fn ($b) => [$b, 'POST', '/auth/role', ['answer' => 'teacher'] + YES], $open);
$calls[] = [$owner, 'PATCH', "/owner/domain-rules/$id", ['outcome' => 'student', 'confirm' => true]];
$got = $o->together($calls);
$after = array_map(fn ($i) => ($u = $o->user("a6-$i")) ? $u['role'] . '/' . $u['approval'] : 'none', range(1, 6));
note('six answers + PATCH to student at once', ['patch' => end($got)['status'], 'accounts' => $after]);
$late = says($o, 'a6-late', 'teacher', 'late@race.example', 'race.example');
note('one more after the change', $late);
note('approved rows without an auto_approvals row', (int) $o->row("SELECT COUNT(*) n FROM users u LEFT JOIN auto_approvals a ON a.user_id = u.id
    WHERE u.google_sub LIKE 'seed-ow-a6-%' AND u.approval = 'approved' AND a.user_id IS NULL")['n']);
note('auto-approvals logged with the rule', (int) $o->row("SELECT COUNT(*) n FROM audit_log WHERE action = 'user.approved' AND details LIKE '%staff_ending%' AND details LIKE ?", ['%"rule":' . $id . '%'])['n']);
$wipe();

echo "\n== B1 teachers taken for students ==\n";
$o->flag('student_signup', 'open');
note('staff at studentservices.district.example (open)', says($o, 'b1', 'teacher', 'ms.x@studentservices.district.example', 'district.example'));
note('owner tries staff_approved for it', $r3($rule('studentservices.district.example', 'staff_approved', ['confirm' => true])));
note('owner enters plain "staff" for it', $r3($rule('studentservices.district.example', 'staff')));
note('  ... then staff there', says($o, 'b1b', 'teacher', 'mr.y@studentservices.district.example', 'district.example'));
$o->flag('student_signup', 'pilot');
$wipe();
note('student rule for district apex', $r3($rule('apex.example', 'student')));
note('staff_approved for staff.apex.example', $r3($rule('staff.apex.example', 'staff_approved')));
note('teacher t@staff.apex.example (hd apex.example)', says($o, 'b1c', 'teacher', 't@staff.apex.example', 'apex.example'));
note('plain staff rule, same lay-out', (function () use ($o, $rule, $owner) {
    $id = $owner->call('GET', '/owner/domain-rules')['json']['rules'];
    foreach ($id as $r) { if ($r['domain'] === 'staff.apex.example') { $owner->call('PATCH', "/owner/domain-rules/{$r['id']}", ['outcome' => 'staff']); } }
    return says($o, 'b1d', 'teacher', 't2@staff.apex.example', 'apex.example');
})());
$wipe();

echo "\n== B2 existing accounts and the owner when rules change ==\n";
$o->make('b2t', 'teacher', ['approval' => 'approved', 'email_domain' => 'keep.example', 'hd' => 'keep.example', 'email' => 'b2t@keep.example',
    'email_hmac' => SnowDay\Auth\Identity::fingerprintOf('b2t@keep.example', $config)]);
$r = $rule('keep.example', 'student');
note('student ending where a teacher is: no confirm', $r3($r));
note('confirm sent blind (never saw the counts)', $r3($rule('keep.example', 'student', ['confirm' => true])));
$b = arrive($o, 'b2t', 'b2t@keep.example', 'keep.example');
$u = $o->user('b2t');
note('the teacher signs in again', [...brief($b->last), $u['role'], $u['approval'], $u['email'] !== null]);
$rid = $owner->call('GET', '/owner/domain-rules')['json']['rules'][0]['id'];
note('PATCH student -> blocked', $r3($owner->call('PATCH', "/owner/domain-rules/$rid", ['outcome' => 'blocked'])));
$b = arrive($o, 'b2t', 'b2t@keep.example', 'keep.example');
note('the teacher signs in on a now-blocked ending', brief($b->last));
$wipe();
note('blocked rule on the owner\'s own ending', $r3($rule('example.test', 'blocked')));
note('student rule on the owner\'s own ending, confirm', $r3($rule('example.test', 'student', ['confirm' => true, 'local_pattern' => '.*'])));
$own = $o->browser();
$own->google($o->google, ['sub' => 'seed-owner', 'email' => 'owner@example.test', 'hd' => 'example.test']);
note('the seeded owner signs in through Google', [...brief($own->last), $own->last['json']['me']['user']['role'] ?? null]);
note('owner row', array_intersect_key($o->row("SELECT role, status, approval FROM users WHERE google_sub = 'seed-owner'"), ['role' => 1, 'status' => 1, 'approval' => 1]));
$pid = $o->row("SELECT public_id FROM users WHERE google_sub = 'seed-owner'")['public_id'];
note('owner PATCHes own account to student', brief($owner->call('PATCH', "/owner/users/$pid", ['role' => 'student'])));
note('owner suspends own account', brief($owner->call('PATCH', "/owner/users/$pid", ['status' => 'suspended'])));
$wipe();
echo "\ndone\n";

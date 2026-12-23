<?php
/* School email endings (D87, D88): who becomes a student, who is let in as a teacher at once, changing a rule in one step, and the
   warning before grown-ups become students. Schools here end in .example; real names appear only for mail that anybody can have. */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

use SnowDay\Auth\SchoolDomain;
use SnowDay\Core\{Db, PrivateConfig};
use SnowDay\Owner\WaitingCleanup;

const GMAIL = 'gmail.com';
$o = new Office(4);
$owner = $o->signIn('seed-owner');
$ask = fn (string $domain, string $outcome, array $more = []): array => $owner->call('POST', '/owner/domain-rules', ['domain' => $domain, 'outcome' => $outcome] + $more);
// A staff ending always has to be confirmed. That is tested below; here it is only made.
$rule = fn (string $domain, string $outcome, array $more = []): array => $ask($domain, $outcome, $more + ($outcome === 'staff_approved' ? ['confirm' => true] : []));
$edit = fn (string|int $id, array $part): array => $owner->call('PATCH', "/owner/domain-rules/$id", $part);
$wipe = fn () => $o->run('DELETE FROM domain_rules');
$plant = function (string $domain, string $outcome, ?string $pattern = null, bool $approves = false, int $priority = 0) use ($o): int {
    $o->run('INSERT INTO domain_rules (domain, local_pattern, outcome, priority, created_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP())', [$domain, $pattern, $outcome, $priority]);
    $id = (int) $o->admin->lastInsertId();
    $approves && $o->run('INSERT INTO domain_rule_approves VALUES (?, UTC_TIMESTAMP())', [$id]);
    return $id;
};
$n = 0;
/** Google's answer for a new person. */
$arrive = function (string $email, ?string $hd, ?string $name = null) use ($o, &$n): array {
    $name ??= 'e' . ++$n;
    $b = $o->browser();
    $b->google($o->google, ['sub' => "seed-ow-$name", 'email' => $email, 'hd' => $hd]);
    return [$b, $name];
};
$yes = ['adult' => true, 'consent_version' => 1];
/** The same person says what they are: [role, approval], or the refusal. */
$says = function (string $answer, string $email, ?string $hd, ?string $name = null) use ($arrive, $o, $yes): array {
    [$b, $name] = $arrive($email, $hd, $name);
    if (brief($b->last) !== [200, 'needs_role']) {
        return brief($b->last);
    }
    $b->call('POST', '/auth/role', ['answer' => $answer] + ($answer === 'no' ? [] : $yes));
    $u = $o->user($name);
    return $u ? [$u['role'], $u['approval']] : brief($b->last);
};
/** Without being asked: "student", "asked" or the refusal. */
$kind = function (string $email, ?string $hd) use ($arrive, $o): string {
    [$b, $name] = $arrive($email, $hd);
    return $o->user($name)['role'] ?? ($b->last['json']['state'] ?? $b->last['json']['error']['code'] ?? '?');
};
$fields = fn (array $r): array => array_keys($r['json']['error']['fields'] ?? []);

echo "- the word \"student\" anywhere in the ending (D87)\n";
$o->flag('student_signup', 'open');
foreach (['student.school.example', 'students.school.example', 'students-school.example', 'k12student.school.example', 'nonstudents.example'] as $domain) {
    same('student', $kind("a@$domain", 'school.example'), $domain);
}
same('student', $kind('a@STUDENTS-School.example', 'School.EXAMPLE'), 'capital letters change nothing');
same(['needs_role', 'needs_role', 'needs_role'], [$kind('a@school.example', 'school.example'), $kind('student.maya@school.example', 'school.example'), $kind('a@school.example', 'students.example')],
    'not: an ordinary ending, "student" before the @, "student" only in the name of the Workspace');
same(['needs_role', 'needs_role', 'needs_role'], [$kind('student.maya@' . GMAIL, null), $kind('a@students-school.example', null), $kind('a@student.' . GMAIL, 'student.' . GMAIL)],
    'nor gmail, an address Google does not vouch for, or a public mail name with the word in it');
// A name that only becomes plain letters when it is made small (U+212A, the Kelvin sign) is not vouched for.
same('needs_role', $kind("a@\u{212A}12student.example", 'k12student.example'), 'nor a look-alike letter');
$o->flag('student_signup', 'pilot');
same('domain_blocked', $kind('a@students-school.example', 'school.example'), 'in the pilot the word alone lets nobody in');
$rule('students-school.example', 'student');
same('student', $kind('a@students-school.example', 'school.example'), 'the owner\'s entry does');
$wipe();

echo "- a staff ending lets teachers in at once (D88)\n";
$r = $rule(' @Staff.Elm.example. ', 'staff_approved', ['note' => 'district']);
same([201, 'staff.elm.example', 'staff_approved'], [$r['status'], $r['json']['rule']['domain'] ?? null, $r['json']['rule']['outcome'] ?? null], 'made: capitals, spaces, an @ and a last dot are tidied');
$elm = (int) $r['json']['rule']['id'];
[$b, $name] = $arrive('ms.hill@staff.elm.example', 'elm.example', 'hill');
same(['teacher', 'parent'], $b->last['json']['answers'], 'still asked: teacher or parent');
same([], $o->user('hill'), 'and nothing is made before the answer');
$r = $b->call('POST', '/auth/role', ['answer' => 'teacher'] + $yes);
same([200, 'approved', null], [$r['status'], $r['json']['me']['user']['approval'], $r['json']['me']['notice']], 'a teacher: approved, no code, no waiting');
same([true, 10], [($s = $b->call('GET', '/teacher/approval')['json'])['may_create_classes'], $s['class_limit']], 'may make classes');
$u = $o->user('hill');
same(['via' => 'staff_ending', 'rule' => $elm], json_decode($o->row("SELECT details FROM audit_log WHERE action = 'user.approved' AND target_id = ?", [$u['id']])['details'] ?? '', true), 'the audit log names the rule');
same(['parent', 'pending'], $says('parent', 'dad@staff.elm.example', 'elm.example'), 'a parent waits');
same(['teacher', 'pending'], $says('teacher', 'x@elm.example', 'elm.example'), 'the school around it: not this ending, so waits');
same(['teacher', 'pending'], $says('teacher', 'x@more.staff.elm.example', 'elm.example'), 'a name below it: waits');
same(['teacher', 'pending'], $says('teacher', 'x@otherstaff.elm.example', 'staff.elm.example'), 'another ending of a Workspace of that name: waits');
same(['teacher', 'pending'], $says('teacher', 'x@staff.elm.example', null), 'the same ending on a private Google account: waits');
same(['teacher', 'approved'], $says('teacher', 'Y@STAFF.elm.example', 'ELM.example'), 'capital letters: the same ending');
same([422, 422], [$b->call('POST', '/auth/role', ['answer' => 'owner'])['status'] === 401 ? 422 : 0, $rule('*.elm.example', 'staff_approved')['status']], 'nothing else gets through');

echo "- what a staff ending cannot be\n";
foreach (['gmail.com', 'GMail.com', 'googlemail.com', 'outlook.com', 'hotmail.co.uk', 'yahoo.com', 'yahoo.com.br', 'icloud.com', 'x.gmail.com', 'comcast.net'] as $domain) {
    foreach (['staff_approved', 'staff', 'student'] as $outcome) {
        same([422, ['domain']], [($r = $rule($domain, $outcome, ['confirm' => true]))['status'], $fields($r)], "$domain as $outcome");
    }
}
foreach (['*.elm.example', '%.elm.example', '.elm.example', 'elm..example', '-elm.example', 'elm', 'a@elm.example', "elm.example\u{200B}", "\u{A0}elm.example", 'elm .example', "\u{0435}lm.example", 'schöol.example', 'elm.example/x', ''] as $domain) {
    same([422, ['domain']], [($r = $rule($domain, 'staff_approved'))['status'], $fields($r)], 'not an ending: ' . json_encode($domain));
}
same([422, ['local_pattern']], [($r = $rule('fir.example', 'staff_approved', ['local_pattern' => 'staff.*']))['status'], $fields($r)], 'no pattern');
same([422, ['domain']], [($r = $rule('xn--elm-abc.example', 'staff_approved'))['status'], $fields($r)], 'nor one that hides letters of another alphabet');
same([422, ['confirm']], [($r = $rule('fir.example', 'student', ['confirm' => 'yes']))['status'], $fields($r)], 'confirm is true or false');
same([409, 'rule_exists', $elm], [...brief($r = $rule('STAFF.elm.example.', 'student', ['confirm' => true])), (int) ($r['json']['error']['fields']['rules'][0]['id'] ?? 0)], 'one rule for one ending, however it is typed; the refusal names the other');

echo "- which rule counts\n";
$wipe();
// (a) The address's own domain before the Workspace around it, whatever the priorities.
$plant('elm.example', 'student', null, false, 100);
$at = $plant('staff.elm.example', 'staff', null, true, -100);
same(['teacher', 'approved'], $says('teacher', 'ms.a@staff.elm.example', 'elm.example'), 'the students\' ending of the district, and a staff ending of its own below it: let in');
$o->run('DELETE FROM domain_rule_approves WHERE rule_id = ?', [$at]);
same(['teacher', 'pending'], $says('teacher', 'ms.b@staff.elm.example', 'elm.example'), 'a plain staff rule there: asked, and waits');
same('student', $kind('kid1@office.elm.example', 'elm.example'), 'other names of the district follow the district');
$o->run("UPDATE domain_rules SET outcome = 'student' WHERE id = ?", [$at]);
$o->run("UPDATE domain_rules SET outcome = 'staff' WHERE domain = 'elm.example'");
same('student', $kind('kid2@staff.elm.example', 'elm.example'), 'and the other way round');
$wipe();
$plant('elm.example', 'blocked', null, false, 100);
$plant('staff.elm.example', 'staff', null, true);
same(['teacher', 'approved'], $says('teacher', 'ms.c@staff.elm.example', 'elm.example'), 'a blocked district, less near than the staff ending');
$wipe();
// (b) Equally near: a student, whatever the priorities.
$plant('elm.example', 'staff', null, false, 100);
$plant('elm.example', 'student', null, false, -100);
same('student', $kind('kid3@elm.example', 'elm.example'), 'two whole endings that disagree');
$wipe();
$plant('elm.example', 'staff', null, false, 100);
$plant('elm.example', 'student', '\d+', false, -100);
same(['student', ['teacher', 'pending']], [$kind('20311@elm.example', 'elm.example'), $says('teacher', 'mr.oak@elm.example', 'elm.example')], 'a pattern for students under a staff ending');
$plant('elm.example', 'staff', '2.*', false, 50);
same('student', $kind('20312@elm.example', 'elm.example'), 'two patterns that both fit');
$wipe();
$plant('staff.elm.example', 'staff', null, true, 100);
$plant('staff.elm.example', 'student', '\d+', false, -100);
same(['student', ['teacher', 'pending']], [$kind('20313@staff.elm.example', 'elm.example'), $says('teacher', 'ms.d@staff.elm.example', 'elm.example')], 'both kinds on one ending, by hand in the table: nobody is let in at once');
$wipe();
$plant('staff.elm.example', 'staff', null, true);
$plant('staff.elm.example', 'student', '(\d+)+x');
same(['teacher', 'pending'], $says('teacher', str_repeat('1', 40) . 'y@staff.elm.example', 'elm.example'), 'nor when a pattern takes too long to tell');
$wipe();
$plant('staff.elm.example', 'staff', null, true);
$plant('staff.elm.example', 'blocked', '([');
same(['teacher', 'pending'], $says('teacher', 'ms.e@staff.elm.example', 'elm.example'), 'or has a mistake in it');
$wipe();
// (c) Blocked and "wait" are not beaten by a staff ending.
$plant('birch.example', 'staff', null, true, 100);
$plant('birch.example', 'blocked', 'bad\..*', false, -100);
$plant('birch.example', 'staff', 'sub\..*', false, -100);
same([[403, 'domain_blocked'], ['teacher', 'pending'], ['teacher', 'approved']], [$says('teacher', 'bad.guy@birch.example', 'birch.example'), $says('teacher', 'sub.amy@birch.example', 'birch.example'),
    $says('teacher', 'ms.f@birch.example', 'birch.example')], 'blocked and "wait" for some addresses, under a staff ending of the highest priority');
$o->run('DELETE FROM domain_rule_approves');
same([403, 'domain_blocked'], $says('teacher', 'bad.girl@birch.example', 'birch.example'), 'a plain staff ending does not beat them either');
$wipe();
// (d) The word "student" is the least of all.
$o->flag('student_signup', 'open');
$plant('studentservices.birch.example', 'staff');
same(['teacher', 'pending'], $says('teacher', 'ms.g@studentservices.birch.example', 'birch.example'), 'the owner\'s own entry for an ending with "student" in it: staff, asked');
$o->run('INSERT INTO domain_rule_approves SELECT id, UTC_TIMESTAMP() FROM domain_rules');
same(['teacher', 'approved'], $says('teacher', 'ms.h@studentservices.birch.example', 'birch.example'), 'or let in');
same('student', $kind('kid4@students.birch.example', 'birch.example'), 'only for that ending');
$wipe();
$plant('birch.example', 'staff');
same('student', $kind('kid5@student.birch.example', 'birch.example'), 'a staff rule of the district is no entry for its student names');
$wipe();
$plant('birch.example', 'staff', null, true);
$o->flag('student_signup', 'pilot');
same('domain_blocked', $kind('kid6@student.birch.example', 'birch.example'), 'in the pilot they are kept out, never asked "teacher?"');
$wipe();
// Rows no call would write.
$plant('gmail.com', 'staff', null, true);
$plant('ash.example', 'staff', '.*', true);
$plant('yew.example', 'student', null, true);
same([['teacher', 'pending'], ['teacher', 'pending']], [$says('teacher', 'any.body@' . GMAIL, null), $says('teacher', 'a@ash.example', 'ash.example')], 'written into the table by hand: still nobody is approved');
same([403, 'domain_blocked'], $says('no', 'b@yew.example', 'yew.example'), 'nor by a marked rule of another kind');
$wipe();

echo "- a staff ending is always confirmed, and is never a student ending too\n";
$r = $ask('mix.example', 'staff_approved');
$f = $r['json']['error']['fields'] ?? [];
same([409, 'confirm_staff_ending', ['confirm_staff_ending'], 0, [], false], [...brief($r), $f['reasons'] ?? null, array_sum($f['counts'] ?? [1]), $f['rules'] ?? null, $f['says_student'] ?? null], 'with nobody there yet: asked all the same');
same(true, $ask('studentservices.mix.example', 'staff_approved')['json']['error']['fields']['says_student'] ?? null, 'and told when the ending has the word in it');
// The review's reproduction.
same(201, $ask('mix.example', 'student', ['local_pattern' => '\d+'])['status'], 'students with numbers on an ending');
foreach ([[], ['confirm' => true]] as $more) {
    $r = $ask('mix.example', 'staff_approved', $more);
    same([409, 'ending_is_both', '\d+'], [...brief($r), $r['json']['error']['fields']['rules'][0]['local_pattern'] ?? null], 'the same ending for teachers at once: never' . ($more ? ', confirmed or not' : ''));
}
same(['teacher', 'pending'], $says('teacher', 'amy.b@mix.example', 'mix.example'), 'a child without numbers who says "teacher" waits');
$staff = $ask('mix.example', 'staff');
same([201, 409, 'ending_is_both'], [$staff['status'], ...brief($edit($staff['json']['rule']['id'], ['outcome' => 'staff_approved', 'confirm' => true]))], 'plain staff beside it is fine; changing that one is refused too');
$wipe();
$rule('mix.example', 'staff_approved');
same([409, 'ending_is_both'], brief($ask('mix.example', 'student', ['local_pattern' => '\d+', 'confirm' => true])), 'nor the students\' pattern after the staff ending');
$wipe();
$o->run("INSERT INTO users (public_id, auth_type, role, role_source, hd, display_name, created_at) VALUES ('owpicsxxxxxx', 'roster', 'student', 'roster', 'pics.example', 'Ow Pics', UTC_TIMESTAMP())");
same([1, 0], array_map(fn ($k) => $ask('pics.example', 'staff_approved')['json']['error']['fields']['counts'][$k] ?? null, ['picture_students', 'students']), 'children with picture passwords are counted too');

echo "- rules that reach the same people\n";
$named = fn (array $r): array => [...brief($r), array_map(fn ($x) => [$x['domain'], $x['outcome'], $x['wins'] ?? null], $r['json']['error']['fields']['rules'] ?? [])];
$apex = $ask('apex.example', 'student')['json']['rule']['id'];
same([409, 'rules_overlap', [['apex.example', 'student', 'this']]], $named($ask('staff.apex.example', 'staff')), 'staff below a student ending');
$r = $ask('staff.apex.example', 'staff_approved');
same([409, 'confirm_staff_ending', [['apex.example', 'student', 'this']]], $named($r), 'a staff ending there');
same(['confirm_staff_ending', 'rules_overlap'], $r['json']['error']['fields']['reasons'], 'says both things at once, so that one "yes" covers what was told');
same([$apex, 1], [$r['json']['error']['fields']['rules'][0]['id'], (int) $o->row('SELECT COUNT(*) AS n FROM domain_rules')['n']], 'with its number; and nothing was saved');
same([201, ['teacher', 'approved']], [$rule('staff.apex.example', 'staff_approved')['status'], $says('teacher', 't@staff.apex.example', 'apex.example')], 'confirmed: its teachers are let in');
$wipe();
$ask('staff.peak.example', 'staff');
same([409, 'rules_overlap', [['staff.peak.example', 'staff', 'other']]], $named($ask('peak.example', 'student')), 'the student ending second');
same([201, ['teacher', 'pending']], [$ask('peak.example', 'student', ['confirm' => true])['status'], $says('teacher', 't2@staff.peak.example', 'peak.example')], 'confirmed: the staff are still asked');
$wipe();
$rule('crest.example', 'staff_approved');
same(201, $ask('student.crest.example', 'student')['status'], 'a staff ending reaches no names below it: no question');
$wipe();
$id = $ask('crest.example', 'blocked', ['local_pattern' => 'x.*'])['json']['rule']['id'];
same(201, $ask('crest.example', 'student')['status'], 'a pattern and the whole ending, the pattern first: no question');
same([409, 'rules_overlap', [['crest.example', 'student', 'other']]], $named($edit($id, ['priority' => -1])), 'the pattern put behind it would never count');
same([200, 200], [$edit($id, ['priority' => 1])['status'], $edit($id, ['priority' => -1, 'confirm' => true])['status']], 'before it is fine; confirmed too');
same(201, $ask('notcrest.example', 'staff')['status'], 'an ending that only looks alike is another school');
$wipe();

echo "- who it never applies to\n";
$plant('staff.elm.example', 'staff', null, true);
$person = fn (string $name, string $role, array $more): array => $o->make($name, $role, $more + ['email_domain' => 'staff.elm.example', 'hd' => 'elm.example',
    'email' => $role === 'student' ? null : "$name@staff.elm.example", 'email_hmac' => SnowDay\Auth\Identity::fingerprintOf("$name@staff.elm.example", PrivateConfig::load(dirname(__DIR__, 2), ''))]);
$person('kid', 'student', []);
$person('paused', 'teacher', ['status' => 'suspended']);
$person('denied', 'teacher', ['approval' => 'revoked']);
$person('waits', 'teacher', []);
$back = fn (string $name): array => brief($arrive("$name@staff.elm.example", 'elm.example', $name)[0]->last);
same([[200, 'signed_in'], [403, 'account_suspended'], [200, 'signed_in'], [200, 'signed_in']], array_map($back, ['kid', 'paused', 'denied', 'waits']), 'they come back');
same([['student', 'none'], ['teacher', 'pending'], ['teacher', 'revoked'], ['teacher', 'pending']], array_map(fn ($x) => [$o->user($x)['role'], $o->user($x)['approval']], ['kid', 'paused', 'denied', 'waits']),
    'a student, a paused, a denied and a waiting account stay what they are');
foreach (['kid', 'paused', 'denied'] as $x) {
    same(['teacher', 'pending'], $says('teacher', "$x@staff.elm.example", 'elm.example', "again-$x"), "a new Google account on the address of the $x one waits");
}
$db = new Db(PrivateConfig::load(dirname(__DIR__, 2), ''));
$person('denied-other', 'teacher', ['approval' => 'revoked', 'email_domain' => 'pine.example']);
require_once dirname(__DIR__, 2) . '/bin/data/Deletions.php';
SnowDay\Bin\Deletions::$folder = sys_get_temp_dir() . '/snowday-endings-' . bin2hex(random_bytes(6));
mkdir(SnowDay\Bin\Deletions::$folder, 0700);
register_shutdown_function(fn () => exec('rm -rf ' . escapeshellarg((string) SnowDay\Bin\Deletions::$folder)));
WaitingCleanup::run($db, time() + 31 * 86400);
same([true, false], [$o->user('denied') !== [], $o->user('denied-other') !== []], 'the clean-up keeps a denied account while its ending lets people in: starting over would undo the "no"');

echo "- the rule goes while somebody is being asked\n";
[$b] = $arrive('slow@staff.elm.example', 'elm.example', 'slow');
$wipe();
$b->call('POST', '/auth/role', ['answer' => 'teacher'] + $yes);
same(['teacher', 'pending'], [$o->user('slow')['role'], $o->user('slow')['approval']], 'gone before the answer: waits');
$id = $plant('staff.elm.example', 'staff', null, true);
[$b] = $arrive('slow2@staff.elm.example', 'elm.example', 'slow2');
$plant('staff.elm.example', 'student', null, false, -5);
$b->call('POST', '/auth/role', ['answer' => 'teacher'] + $yes);
same('pending', $o->user('slow2')['approval'], 'a student rule came before the answer: not approved');
$o->run("DELETE FROM domain_rules WHERE outcome = 'student'");
// The removal has started and is not through: the answer waits for it, then sees it.
[$b] = $arrive('slow3@staff.elm.example', 'elm.example', 'slow3');
$o->admin->beginTransaction();
$o->run('DELETE FROM domain_rules WHERE id = ?', [$id]);
$r = $o->together([[$b, 'POST', '/auth/role', ['answer' => 'teacher'] + $yes]], fn () => $o->admin->commit())[0];
same([200, 'pending'], [$r['status'], $o->user('slow3')['approval'] ?? null], 'removed at the same moment: not approved');
$plant('staff.elm.example', 'staff', null, true);
// One person in several tabs, and several people at once.
$tabs = array_map(fn () => $arrive('tabs@staff.elm.example', 'elm.example', 'tabs')[0], range(1, 4));
$got = array_column($o->together(array_map(fn ($b) => [$b, 'POST', '/auth/role', ['answer' => 'teacher'] + $yes], $tabs)), 'status');
same([[200, 200, 200, 200], 1, 1], [$got, (int) $o->row("SELECT COUNT(*) AS n FROM users WHERE google_sub = 'seed-ow-tabs'")['n'], (int) $o->row('SELECT COUNT(*) AS n FROM auto_approvals WHERE user_id = ?', [$o->user('tabs')['id']])['n']],
    'one person in four tabs: one account, approved once');
$mixed = [$arrive('mix@staff.elm.example', 'elm.example', 'mix')[0], $arrive('mix@staff.elm.example', 'elm.example', 'mix')[0]];
$o->together([[$mixed[0], 'POST', '/auth/role', ['answer' => 'teacher'] + $yes], [$mixed[1], 'POST', '/auth/role', ['answer' => 'parent'] + $yes]]);
$m = $o->user('mix');
same($m['role'] === 'teacher' ? 'approved' : 'pending', $m['approval'], '"teacher" and "parent" at once: whichever was first, never an approved parent');

echo "- joined automatically\n";
$r = $owner->call('GET', '/owner/auto-joined');
$first = $r['json']['accounts'][0];
$mine = $o->row("SELECT public_id FROM users u JOIN auto_approvals a ON a.user_id = u.id ORDER BY u.id DESC LIMIT 1")['public_id'];
same([200, $mine, 'staff_ending', 'staff.elm.example', null], [$r['status'], $first['id'], $first['approved_via'], $first['ending'], $r['json']['next']], 'the newest first');
ok($first['joined_at'] > (time() - 600) * 1000 && in_array($o->user('hill')['public_id'], array_column($r['json']['accounts'], 'id'), true), 'with the time; also those whose rule is long gone');
$hill = $o->user('hill')['public_id'];
$show = fn (): array => array_column($owner->call('GET', '/owner/auto-joined')['json']['accounts'], null, 'id')[$hill] ?? [];
same([200, 'suspended'], [$owner->call('PATCH', "/owner/users/$hill", ['status' => 'suspended'])['status'], $show()['status'] ?? null], 'Pause: the call there is already');
$owner->call('PATCH', "/owner/users/$hill", ['status' => 'active', 'approval' => 'pending']);
$owner->call('POST', "/owner/pending/$hill/approve", []);
same('owner', $show()['approved_via'], 'approved by hand later: the owner\'s own yes');
$owner->call('PATCH', "/owner/users/$hill", ['role' => 'student']);
same([[], []], [$show(), $o->row('SELECT * FROM auto_approvals WHERE user_id = ?', [$o->user('hill')['id']])], 'made a student: gone from the list, and nothing about it is kept');
for ($i = 0; $i < 55; $i++) {
    $o->make("many$i", 'teacher', ['approval' => 'approved', 'approved_via' => 'owner', 'approved_at' => gmdate('Y-m-d H:i:s')]);
    $o->run("INSERT INTO auto_approvals VALUES (?, 1, 'school.example', UTC_TIMESTAMP())", [$o->user("many$i")['id']]);
}
$one = $owner->call('GET', '/owner/auto-joined')['json'];
$two = $owner->call('GET', "/owner/auto-joined?after={$one['next']}")['json'];
same([50, [], null], [count($one['accounts']), array_intersect(array_column($one['accounts'], 'id'), array_column($two['accounts'], 'id')), $two['next']], '50 at a time');
ok(count($two['accounts']) >= 5, 'and the rest after them');
same([200, []], [($r = $owner->call('GET', '/owner/auto-joined?after=%27x'))['status'], $r['json']['accounts']], 'a made-up place in the list: empty');
$o->run("DELETE FROM users WHERE google_sub LIKE 'seed-ow-many%'");
$wipe();

echo "- grown-ups on a student ending\n";
$at = fn (string $name, string $role, array $more = []) => $o->make($name, $role, $more + ['email_domain' => 'larch.example', 'hd' => 'larch.example', 'email' => $role === 'student' ? null : "$name@larch.example"]);
$at('l1', 'teacher', ['approval' => 'approved']);
$at('l2', 'teacher', ['approval' => 'approved', 'status' => 'suspended']);
$at('l3', 'parent', ['approval' => 'approved']);
$at('l4', 'teacher');
$at('l5', 'parent', ['email_domain' => null, 'hd' => null]);
$at('l6', 'teacher', ['approval' => 'revoked']);
$at('l7', 'teacher', ['approval' => 'approved', 'email' => 'l7@office.larch.example', 'email_domain' => 'office.larch.example']);
$at('l8', 'student');
$at('l9', 'teacher', ['approval' => 'approved', 'email' => 'l9@tamarack.example', 'email_domain' => 'tamarack.example', 'hd' => 'tamarack.example']);
for ($i = 0; $i < 60; $i++) {
    $at("lots$i", 'student');           // newer than all the grown-ups: a check of the newest 50 accounts would see no teacher
}
$want = ['owner' => 0, 'teachers' => 3, 'parents' => 1, 'waiting' => 2, 'denied' => 1, 'students' => 61, 'picture_students' => 0];
$r = $rule('larch.example', 'student');
same([409, 'ending_in_use', $want], [...brief($r), $r['json']['error']['fields']['counts'] ?? null], 'counted over all accounts, by kind, with the school around the address and unvouched ones');
same(0, (int) $o->row('SELECT COUNT(*) AS n FROM domain_rules')['n'], 'nothing was saved');
same([409, 409], [$rule('larch.example', 'student', ['confirm' => false])['status'], $rule('LARCH.example.', 'student')['status']], 'nor with confirm: false, or typed another way');
same([201, $want], [($r = $rule('larch.example', 'student', ['confirm' => true]))['status'], $r['json']['rule']['accounts']], 'with confirm it is; the rule carries the same counts');
same(['teacher', 'approved'], [$o->user('l1')['role'], $o->user('l1')['approval']], 'people who are here keep what they are');
$wipe();
same(201, $rule('larch.example', 'student', ['local_pattern' => '\d+'])['status'], 'numbers only: no grown-up has such an address, so no question');
$r = $rule('larch.example', 'student', ['local_pattern' => 'l[13]']);
same([409, 1, 1], [$r['status'], $r['json']['error']['fields']['counts']['teachers'], $r['json']['error']['fields']['counts']['parents']], 'a pattern that fits some of them');
$wipe();
$r = $ask('larch.example', 'staff_approved');
same([409, 'confirm_staff_ending', 61], [...brief($r), $r['json']['error']['fields']['counts']['students'] ?? null], 'a staff ending that students use: the number is in the question');
same(201, $rule('larch.example', 'staff_approved')['status'], 'with confirm');
$wipe();
$r = $rule('example.test', 'student');
same([409, 'ending_in_use', 1], [...brief($r), $r['json']['error']['fields']['counts']['owner'] ?? null], 'the owner\'s own ending');

echo "- the owner stays the owner\n";
$rule('example.test', 'student', ['confirm' => true]);
$wasSub = $o->row("SELECT v FROM app_kv WHERE k = 'owner_sub'")['v'] ?? null;
$o->run("DELETE FROM app_kv WHERE k = 'owner_sub'");
[$b] = $arrive('The.Boss@example.test', 'example.test', 'boss');
same('owner', $b->last['json']['me']['user']['role'] ?? null, 'a first sign-in on an ending that is a student ending');
$b->call('POST', '/auth/logout', []);
$b->google($o->google, ['sub' => 'seed-ow-boss', 'email' => 'the.boss@example.test', 'hd' => 'example.test']);
same(['owner', 'approved'], [$o->user('boss')['role'], $o->user('boss')['approval']], 'and the next one');
(new SnowDay\Auth\Accounts(new SnowDay\Core\App(PrivateConfig::load(dirname(__DIR__, 2), ''), new SnowDay\Core\Router([]), new SnowDay\Core\NoSessions()), '127.0.0.1'))->becomeStudent((int) $o->user('boss')['id'], 'owner');
same('owner', $o->user('boss')['role'], 'the step that makes a student passes over an owner');
$o->run("DELETE FROM users WHERE google_sub = 'seed-ow-boss'");
$o->run("DELETE FROM app_kv WHERE k = 'owner_sub'");
$wasSub !== null && $o->run("INSERT INTO app_kv VALUES ('owner_sub', ?, UTC_TIMESTAMP())", [$wasSub]);
$wipe();

echo "- changing a rule in one step\n";
$id = $rule('cedar.example', 'staff', ['note' => 'first'])['json']['rule']['id'];
same([409, 'confirm_staff_ending'], brief($edit($id, ['outcome' => 'staff_approved'])), 'changing to a staff ending has to be confirmed too');
$r = $edit($id, ['outcome' => 'staff_approved', 'confirm' => true]);
same([200, $id, 'cedar.example', 'staff_approved', 'first'], [$r['status'], ...array_map(fn ($k) => $r['json']['rule'][$k], ['id', 'domain', 'outcome', 'note'])], 'the outcome: same number, the rest stays');
same(['teacher', 'approved'], $says('teacher', 'a@cedar.example', 'cedar.example'), 'and it works');
same([200, ['teacher', 'pending']], [$edit($id, ['domain' => 'Spruce.example', 'confirm' => true])['status'], $says('teacher', 'b@cedar.example', 'cedar.example')], 'the ending: the old one is over');
same(['teacher', 'approved'], $says('teacher', 'b@spruce.example', 'spruce.example'), 'the new one counts');
same([200, ['teacher', 'pending']], [$edit($id, ['outcome' => 'staff'])['status'], $says('teacher', 'c@spruce.example', 'spruce.example')], 'back to asking: new people wait');
same('approved', $o->user($o->row("SELECT SUBSTRING(google_sub, 9) AS s FROM users WHERE email = 'b@spruce.example'")['s'])['approval'], 'and those let in stay in');
$r = $edit($id, ['outcome' => 'student']);
same([409, 'ending_in_use', 1, 1], [...brief($r), $r['json']['error']['fields']['counts']['teachers'], $r['json']['error']['fields']['counts']['waiting']], 'to a student ending: the same warning');
same('staff', $owner->call('GET', '/owner/domain-rules')['json']['rules'][0]['outcome'], 'the old rule is still there');
same([200, 'student'], [($r = $edit($id, ['outcome' => 'student', 'confirm' => true]))['status'], $r['json']['rule']['outcome']], 'with confirm');
same(200, $edit($id, ['note' => 'second'])['status'], 'another note asks nothing');
$audits = $o->audits('owner.rule_changed');
same([200, $audits], [$edit($id, ['note' => 'second', 'outcome' => 'student'])['status'], $o->audits('owner.rule_changed')], 'nothing new: nothing written');
$rule('holly.example', 'blocked');
same([409, 'rule_exists'], brief($edit($id, ['domain' => 'holly.example', 'confirm' => true])), 'not onto another rule');
foreach (['gmail' => ['domain' => 'gmail.com'], 'a line break in the note' => ['note' => "a\nb"], 'one in the pattern' => ['local_pattern' => "a\nb"], 'a pattern for staff' => ['outcome' => 'staff_approved', 'local_pattern' => 'x'],
    'an unknown field' => ['role' => 'owner'], 'an unknown outcome' => ['outcome' => 'owner'], 'nothing' => [], 'confirm alone' => ['confirm' => true]] as $what => $part) {
    same(422, $edit($id, $part)['status'], "refused: $what");
}
same([404, 404], [$edit(999999999, ['note' => 'x'])['status'], $edit('1x', ['note' => 'x'])['status']], 'a rule that is not there');
same(['spruce.example', 'student', 'second'], array_map(fn ($k) => $o->row('SELECT * FROM domain_rules WHERE id = ?', [$id])[$k], ['domain', 'outcome', 'note']), 'after all that the rule is as it was');
$wipe();
$a = $rule('a.example', 'staff')['json']['rule']['id'];
$b = $rule('b.example', 'staff')['json']['rule']['id'];
$got = array_column($o->together([[$owner, 'PATCH', "/owner/domain-rules/$a", ['domain' => 'c.example']], [$owner, 'PATCH', "/owner/domain-rules/$b", ['domain' => 'c.example']]]), 'status');
sort($got);
same([[200, 409], 1], [$got, (int) $o->row("SELECT COUNT(*) AS n FROM domain_rules WHERE domain = 'c.example'")['n']], 'two rules to one ending at the same moment: one');
$id = $rule('d.example', 'staff')['json']['rule']['id'];
$got = $o->together([[$owner, 'PATCH', "/owner/domain-rules/$id", ['outcome' => 'staff_approved', 'confirm' => true]], [$owner, 'DELETE', "/owner/domain-rules/$id", []]]);
same([204, true, 0], [$got[1]['status'], in_array($got[0]['status'], [200, 404], true), (int) $o->row('SELECT COUNT(*) AS n FROM domain_rule_approves WHERE rule_id = ?', [$id])['n']], 'changed and removed at the same moment: removed');

$wipe();

echo "- the record of a rule\n";
$last = fn (string $action): array => json_decode($o->row('SELECT details FROM audit_log WHERE action = ? ORDER BY id DESC LIMIT 1', [$action])['details'], true);
$id = $ask('larch.example', 'student', ['local_pattern' => 'l[13]', 'confirm' => true])['json']['rule']['id'];
$d = $last('owner.rule_created');
same(['larch.example', 'student', 'l[13]', 0, true, ['ending_in_use'], 1, []], [$d['domain'], $d['outcome'], $d['local_pattern'], $d['priority'], $d['confirm'], $d['reasons'], $d['counts']['teachers'], $d['rules']], 'made: all of it, that it was confirmed, and the numbers shown');
$edit($id, ['domain' => 'alder.example', 'outcome' => 'staff', 'local_pattern' => null, 'note' => 'private words']);
same(['domain' => ['larch.example', 'alder.example'], 'outcome' => ['student', 'staff'], 'local_pattern' => ['l[13]', null], 'priority' => [0, 0], 'note' => 'changed'], $last('owner.rule_changed'), 'changed: old and new, no "confirm" where nothing was asked, and not the note\'s words');
$ask('oldalder.example', 'staff', ['confirm' => true]);
same(false, isset($last('owner.rule_created')['confirm']), 'a "confirm" that answered nothing is not written as one');
$wipe();

echo "- notes\n";
foreach (['NUL' => "a\u{0}b", 'a line break' => "a\nb", 'a tab' => "a\tb", 'DEL' => "a\u{7F}b", 'a C1 sign' => "a\u{85}b", 'a direction override' => "a\u{202E}b", 'an isolate' => "a\u{2066}b", 'a line separator' => "a\u{2028}b", 'too long' => str_repeat('x', 121)] as $what => $note) {
    same([422, ['note']], [($r = $ask('note.example', 'staff', ['note' => $note]))['status'], $fields($r)], "refused: $what");
}
same([422, ['label']], [($r = $owner->call('POST', '/owner/teacher-codes', ['label' => "a\u{202E}b"]))['status'], $fields($r)], 'the label of a teacher code follows the same rule');
$words = "Année 3 – מורים – 先生 – शिक्षक – می\u{200C}خواهم – <b>&</b> 👩\u{200D}🏫";
same([201, $words], [($r = $ask('note.example', 'staff', ['note' => $words]))['status'], $r['json']['rule']['note'] ?? null], 'any language, and what looks like HTML is only text');
$wipe();

echo "- teachers who waited already (D94)\n";
$wait = fn (string $name, string $role = 'teacher', array $more = []) => $o->make($name, $role, $more + ['email_domain' => 'willow.example', 'hd' => 'willow.example', 'email' => $role === 'student' ? null : "$name@willow.example",
    'email_hmac' => SnowDay\Auth\Identity::fingerprintOf("$name@willow.example", PrivateConfig::load(dirname(__DIR__, 2), ''))]);
$pid = fn (string $name): string => $o->user($name)['public_id'];
$wait('wt1', 'teacher', ['created_at' => gmdate('Y-m-d H:i:s', time() - 86400)]);
$wait('wt2');
$wait('wt3');
$no = ['wparent' => ['parent', []], 'wdenied' => ['teacher', ['approval' => 'revoked']], 'wpaused' => ['teacher', ['status' => 'suspended']], 'wkid' => ['student', []], 'wrole' => ['teacher', ['role_source' => 'owner']],
    'wsub' => ['teacher', ['email_domain' => 'sub.willow.example']], 'wprivate' => ['teacher', ['hd' => null]], 'welse' => ['teacher', ['email_domain' => 'other.example', 'hd' => 'other.example']]];
foreach ($no as $name => [$role, $more]) {
    $wait($name, $role, $more);
}
$twin = $o->user('wkid');
$wait('wtwin', 'teacher', ['email_hmac' => $twin['email_hmac']]);
$no['wtwin'] = 1;
$plant('willow.example', 'staff', 'wt3');
$r = $rule('willow.example', 'staff_approved');
$will = $r['json']['rule']['id'];
same([201, [$pid('wt1'), $pid('wt2')], false], [$r['status'], array_column($r['json']['waiting_teachers'], 'id'), $r['json']['more']], 'the reply lists those who said "teacher" on this very ending, the longest wait first');
same(['id', 'display_name', 'email', 'asked_at'], array_keys($r['json']['waiting_teachers'][0]), 'with who they are');
$list = "/owner/domain-rules/$will/waiting-teachers";
same([200, $r['json']['waiting_teachers']], [($g = $owner->call('GET', $list))['status'], $g['json']['waiting_teachers']], 'and so does the call for it');
same(['pending', 'pending'], [$o->user('wt1')['approval'], $o->user('wt2')['approval']], 'nobody is approved by that');
$go = fn (mixed $ids, ?string $at = null): array => $owner->call('POST', $at ?? "$list/approve", ['accounts' => $ids]);
$wait('wlate');
$r = $go([$pid('wt1'), $pid('wt2'), $pid('wt1'), ...array_map($pid, array_keys(array_diff_key($no, ['x' => 1]))), $pid('wt3'), 'nobodyxxxxx2']);
same([200, 2, count($no) + 2, [$pid('wlate')]], [$r['status'], count($r['json']['approved']), count($r['json']['skipped']), array_column($r['json']['waiting_teachers'], 'id')], 'approved: the two; everybody else sent along is passed over; who came later still waits');
same(array_fill(0, 2, ['approved', 'owner']), array_map(fn ($x) => [$o->user($x)['approval'], $o->user($x)['approved_via']], ['wt1', 'wt2']), 'as the owner\'s own yes');
same([['parent', 'pending'], ['teacher', 'revoked'], ['teacher', 'pending'], ['student', 'none'], ['teacher', 'pending'], ['teacher', 'pending']], array_map(fn ($x) => [$o->user($x)['role'], $o->user($x)['approval']], ['wparent', 'wdenied', 'wpaused', 'wkid', 'wt3', 'wlate']),
    'a parent, a denied, a paused and a student account, one a "wait" pattern names, and the late one are as before');
same(['via' => 'staff_ending', 'rule' => (int) $will, 'waited' => true], json_decode($o->row("SELECT details FROM audit_log WHERE action = 'user.approved' AND target_id = ? AND actor_role = 'owner'", [$o->user('wt1')['id']])['details'] ?? '', true), 'each in the audit log, with the rule');
$both = [$pid('wt1'), $pid('wt2')];
sort($both);
$joined = array_slice(array_column($owner->call('GET', '/owner/auto-joined')['json']['accounts'], 'id'), 0, 2);
sort($joined);
same($both, $joined, 'and first under "joined automatically", although their accounts are older');
same([200, [], 1], [($r = $go([$pid('wt1')]))['status'], $r['json']['approved'], count($r['json']['skipped'])], 'twice: nothing more');
foreach (['none' => [], 'no list' => 'x', 'an object' => ['a' => $pid('wlate')], 'a number' => [5], 'a strange id' => ["x' OR 1=1"], 'too many' => array_fill(0, 201, 'abcdefghijkm')] as $what => $ids) {
    same(422, $go($ids)['status'], "refused: $what");
}
same([404, 404], [$go([$pid('wlate')], '/owner/domain-rules/999999999/waiting-teachers/approve')['status'], $owner->call('GET', '/owner/domain-rules/999999999/waiting-teachers')['status']], 'a rule that is not there');
$got = $o->together([[$owner, 'POST', "$list/approve", ['accounts' => [$pid('wlate')]]], [$owner, 'PATCH', "/owner/domain-rules/$will", ['outcome' => 'staff']]]);
$late = $o->user('wlate')['approval'];
ok($got[1]['status'] === 200 && [$got[0]['status'], $late] === ($late === 'approved' ? [200, 'approved'] : [409, 'pending']), 'the rule changed at the same moment: approved before it, or refused after it', [$got[0]['text'], $late]);
$wait('wlast');
same([409, 'not_staff_ending', [], 'pending'], [...brief($go([$pid('wlast')])), $owner->call('GET', $list)['json']['waiting_teachers'], $o->user('wlast')['approval']], 'an ending that lets nobody in approves nobody');
same([], $ask('oak9.example', 'student')['json']['waiting_teachers'] ?? null, 'other rules have no such list');

echo "- the names we know\n";
same([true, false, false], [SchoolDomain::isPublicMail('yahoo.co.uk'), SchoolDomain::isPublicMail('yahoo.school.example'), SchoolDomain::isPublicMail('notgmail.example')], 'public mail, and what only looks like it');
$seen = $o->auditText() . $o->logText();
ok(!str_contains($seen, '@') && !str_contains($o->logText(), '.example') && !str_contains($seen, '"error"'), 'no address in the audit or the log, and no crash');

finish();

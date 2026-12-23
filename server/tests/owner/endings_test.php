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
$rule = fn (string $domain, string $outcome, array $more = []): array => $owner->call('POST', '/owner/domain-rules', ['domain' => $domain, 'outcome' => $outcome] + $more);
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
same([422, ['domain']], [($r = $rule('student.fir.example', 'staff_approved', ['confirm' => true]))['status'], $fields($r)], 'not an ending with "student" in it');
same([422, ['domain']], [($r = $rule('xn--elm-abc.example', 'staff_approved'))['status'], $fields($r)], 'nor one that hides letters of another alphabet');
same([422, ['confirm']], [($r = $rule('fir.example', 'student', ['confirm' => 'yes']))['status'], $fields($r)], 'confirm is true or false');
same([409, 'rule_exists'], brief($rule('STAFF.elm.example.', 'student', ['confirm' => true])), 'one rule for one ending, however it is typed');

echo "- a student ending always wins\n";
$plant('elm.example', 'student', null, false, -100);
same('student', $kind('ms.late@staff.elm.example', 'elm.example'), 'the student ending of the school, even at the lowest order');
$o->run("DELETE FROM domain_rules WHERE domain = 'elm.example'");
$plant('staff.elm.example', 'student', '\d+', false, -100);
same(['student', ['teacher', 'approved']], [$kind('20311@staff.elm.example', 'elm.example'), $says('teacher', 'mr.oak@staff.elm.example', 'elm.example')], 'numbers are students, the others are let in');
$wipe();
$plant('birch.example', 'staff', null, true);
$plant('student.birch.example', 'student');
same(['student', ['teacher', 'approved']], [$kind('a@student.birch.example', 'birch.example'), $says('teacher', 'a@birch.example', 'birch.example')], 'the student names below a staff ending stay students');
$o->run("DELETE FROM domain_rules WHERE domain = 'student.birch.example'");
same('domain_blocked', $kind('b@student.birch.example', 'birch.example'), 'also without an entry: never asked "teacher?", only kept out in the pilot');
$plant('birch.example', 'staff', 'sub.*');
same(['teacher', 'pending'], $says('teacher', 'sub.may@birch.example', 'birch.example'), 'a narrower rule that says "ask": waits');
$wipe();
$o->flag('student_signup', 'open');
$plant('oak.example', 'staff');
same('student', $kind('c@student.oak.example', 'oak.example'), 'a plain staff rule of the district does not turn its students into grown-ups either');
$wipe();
$o->flag('student_signup', 'pilot');
// Rows no call would write.
$plant('students.ash.example', 'staff', null, true);
$plant('gmail.com', 'staff', null, true);
$plant('ash.example', 'staff', '.*', true);
$plant('yew.example', 'student', null, true);
same(['domain_blocked', ['teacher', 'pending'], ['teacher', 'pending']], [$kind('a@students.ash.example', 'ash.example'), $says('teacher', 'any.body@' . GMAIL, null), $says('teacher', 'a@ash.example', 'ash.example')],
    'written into the table by hand: still nobody is approved');
same([403, 'domain_blocked'], $says('no', 'b@yew.example', 'yew.example'), 'nor by a marked rule of another kind');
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
$want = ['owner' => 0, 'teachers' => 3, 'parents' => 1, 'waiting' => 2, 'denied' => 1, 'students' => 61];
$r = $rule('larch.example', 'student');
same([409, 'ending_in_use', $want], [...brief($r), $r['json']['error']['fields'] ?? null], 'counted over all accounts, by kind, with the school around the address and unvouched ones');
same(0, (int) $o->row('SELECT COUNT(*) AS n FROM domain_rules')['n'], 'nothing was saved');
same([409, 409], [$rule('larch.example', 'student', ['confirm' => false])['status'], $rule('LARCH.example.', 'student')['status']], 'nor with confirm: false, or typed another way');
same([201, $want], [($r = $rule('larch.example', 'student', ['confirm' => true]))['status'], $r['json']['rule']['accounts']], 'with confirm it is; the rule carries the same counts');
same(['teacher', 'approved'], [$o->user('l1')['role'], $o->user('l1')['approval']], 'people who are here keep what they are');
$wipe();
same(201, $rule('larch.example', 'student', ['local_pattern' => '\d+'])['status'], 'numbers only: no grown-up has such an address, so no question');
$r = $rule('larch.example', 'student', ['local_pattern' => 'l[13]']);
same([409, 1, 1], [$r['status'], $r['json']['error']['fields']['teachers'], $r['json']['error']['fields']['parents']], 'a pattern that fits some of them');
$wipe();
$r = $rule('larch.example', 'staff_approved');
same([409, 'students_use_ending', 61], [...brief($r), $r['json']['error']['fields']['students'] ?? null], 'a staff ending that students use: asked first too, as a new child could say "teacher"');
same([201, 201], [$rule('larch.example', 'staff_approved', ['confirm' => true])['status'], $rule('hazel.example', 'staff_approved')['status']], 'with confirm; and without it where there is nobody');
$wipe();
$r = $rule('example.test', 'student');
same([409, 'ending_in_use', 1], [...brief($r), $r['json']['error']['fields']['owner'] ?? null], 'the owner\'s own ending');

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
$r = $edit($id, ['outcome' => 'staff_approved']);
same([200, $id, 'cedar.example', 'staff_approved', 'first'], [$r['status'], ...array_map(fn ($k) => $r['json']['rule'][$k], ['id', 'domain', 'outcome', 'note'])], 'the outcome: same number, the rest stays');
same(['teacher', 'approved'], $says('teacher', 'a@cedar.example', 'cedar.example'), 'and it works');
same([200, ['teacher', 'pending']], [$edit($id, ['domain' => 'Spruce.example'])['status'], $says('teacher', 'b@cedar.example', 'cedar.example')], 'the ending: the old one is over');
same(['teacher', 'approved'], $says('teacher', 'b@spruce.example', 'spruce.example'), 'the new one counts');
same([200, ['teacher', 'pending']], [$edit($id, ['outcome' => 'staff'])['status'], $says('teacher', 'c@spruce.example', 'spruce.example')], 'back to asking: new people wait');
same('approved', $o->user($o->row("SELECT SUBSTRING(google_sub, 9) AS s FROM users WHERE email = 'b@spruce.example'")['s'])['approval'], 'and those let in stay in');
$r = $edit($id, ['outcome' => 'student']);
same([409, 'ending_in_use', 1, 1], [...brief($r), $r['json']['error']['fields']['teachers'], $r['json']['error']['fields']['waiting']], 'to a student ending: the same warning');
same('staff', $owner->call('GET', '/owner/domain-rules')['json']['rules'][0]['outcome'], 'the old rule is still there');
same([200, 'student'], [($r = $edit($id, ['outcome' => 'student', 'confirm' => true]))['status'], $r['json']['rule']['outcome']], 'with confirm');
same(200, $edit($id, ['note' => 'second'])['status'], 'another note asks nothing');
$audits = $o->audits('owner.rule_changed');
same([200, $audits], [$edit($id, ['note' => 'second', 'outcome' => 'student'])['status'], $o->audits('owner.rule_changed')], 'nothing new: nothing written');
$rule('holly.example', 'blocked');
same([409, 'rule_exists'], brief($edit($id, ['domain' => 'holly.example', 'confirm' => true])), 'not onto another rule');
foreach (['gmail' => ['domain' => 'gmail.com'], 'a student name for staff' => ['domain' => 'students.fir.example', 'outcome' => 'staff_approved'], 'a pattern for staff' => ['outcome' => 'staff_approved', 'local_pattern' => 'x'],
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
$got = $o->together([[$owner, 'PATCH', "/owner/domain-rules/$id", ['outcome' => 'staff_approved']], [$owner, 'DELETE', "/owner/domain-rules/$id", []]]);
same([204, true, 0], [$got[1]['status'], in_array($got[0]['status'], [200, 404], true), (int) $o->row('SELECT COUNT(*) AS n FROM domain_rule_approves WHERE rule_id = ?', [$id])['n']], 'changed and removed at the same moment: removed');

echo "- the names we know\n";
same([true, false, false], [SchoolDomain::isPublicMail('yahoo.co.uk'), SchoolDomain::isPublicMail('yahoo.school.example'), SchoolDomain::isPublicMail('notgmail.example')], 'public mail, and what only looks like it');
$seen = $o->auditText() . $o->logText();
ok(!str_contains($seen, '@') && !str_contains($o->logText(), '.example') && !str_contains($seen, '"error"'), 'no address in the audit or the log, and no crash');

finish();

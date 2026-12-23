<?php
/* More of A and B: what an auto-approved account can do at once, turning back, PATCH tricks, and races between the owner's own calls. */
declare(strict_types=1);
require __DIR__ . '/boot.php';
$o = new Office(4);
$owner = $o->signIn('seed-owner');
$rule = fn (string $d, string $out, array $more = []): array => $owner->call('POST', '/owner/domain-rules', ['domain' => $d, 'outcome' => $out] + $more);
$edit = fn (string|int $id, array $part): array => $owner->call('PATCH', "/owner/domain-rules/$id", $part);
$r3 = fn (array $r): array => [$r['status'], $r['json']['error']['code'] ?? ($r['json']['rule']['outcome'] ?? null), $r['json']['error']['fields'] ?? null];
$wipe = fn () => $o->run('DELETE FROM domain_rules');

echo "\n== a child let in as a teacher: what can they do, and can they undo it? ==\n";
$sid = (string) $rule('one.example', 'staff_approved')['json']['rule']['id'];
$b = arrive($o, 'm-kid', 'kid@one.example', 'one.example');
$b->call('POST', '/auth/role', ['answer' => 'teacher'] + YES);
$u = $o->user('m-kid');
note('account', [$u['role'], $u['approval'], 'address kept: ' . ($u['email'] ?? 'no')]);
$c = $b->call('POST', '/teacher/classes', ['name' => 'Kid Room', 'grade' => 3]);
note('makes a class and gets a join code', [$c['status'], isset($c['json']['code'])]);
note('"I am a student" with a class code', brief($b->call('POST', '/me/class/join', ['code' => $c['json']['code'] ?? 'ABCDEF', 'i_am_student' => true])));
$list = $owner->call('GET', '/owner/auto-joined')['json']['accounts'];
$mine = array_values(array_filter($list, fn ($a) => $a['id'] === $u['public_id']))[0] ?? null;
note('owner sees them under "joined automatically"', $mine ? array_intersect_key($mine, array_flip(['role', 'approved_via', 'ending', 'workspace', 'email', 'classes_owned'])) : null);
note('owner pauses', [$owner->call('PATCH', "/owner/users/{$u['public_id']}", ['status' => 'suspended'])['status'], $b->call('GET', '/teacher/classes')['status']]);
note('owner makes them a student while they own a class', brief($owner->call('PATCH', "/owner/users/{$u['public_id']}", ['role' => 'student'])));
$a = $o->row("SELECT details FROM audit_log WHERE action = 'user.approved' AND target_id = ?", [$u['id']]);
note('audit line of the approval', $a['details'] ?? null);
$owner->call('DELETE', "/owner/domain-rules/$sid", []);
note('rule removed: the account', array_intersect_key($o->user('m-kid'), ['role' => 1, 'approval' => 1, 'status' => 1]));
note('  still listed', count(array_filter($owner->call('GET', '/owner/auto-joined')['json']['accounts'], fn ($a) => $a['id'] === $u['public_id'])));
$o->run("DELETE c FROM classes c JOIN users u ON u.id = c.owner_user_id WHERE u.google_sub = 'seed-ow-m-kid'");
$wipe();

echo "\n== PATCH tricks ==\n";
$o->make('m-t', 'teacher', ['approval' => 'approved', 'email_domain' => 'two.example', 'hd' => 'two.example', 'email' => 'm-t@two.example']);
$o->make('m-s', 'student', ['email_domain' => 'three.example', 'hd' => 'three.example']);
$id = (string) $rule('empty.example', 'student')['json']['rule']['id'];
note('student rule moved onto an ending teachers use (domain only)', $r3($edit($id, ['domain' => 'two.example'])));
note('  ... confirm as a string', $r3($edit($id, ['domain' => 'two.example', 'confirm' => 'true'])));
note('  ... confirm 1', $r3($edit($id, ['domain' => 'two.example', 'confirm' => 1])));
$id2 = (string) $rule('two.example', 'student', ['local_pattern' => '\d+'])['json']['rule']['id'];
note('digits-only student rule there: no question', $owner->last['status']);
note('  ... pattern taken off (null): now everybody', $r3($edit($id2, ['local_pattern' => null])));
note('  ... pattern widened to .*', $r3($edit($id2, ['local_pattern' => '.*'])));
$id3 = (string) $rule('empty2.example', 'staff_approved')['json']['rule']['id'];
note('staff ending moved onto an ending students use', $r3($edit($id3, ['domain' => 'three.example'])));
note('staff ending given a student-word ending', $r3($edit($id3, ['domain' => 'students.three.example', 'confirm' => true])));
note('staff ending moved to public mail', $r3($edit($id3, ['domain' => 'gmail.com', 'confirm' => true])));
note('plain staff -> staff_approved where students are', $r3($edit((string) $rule('three.example', 'staff')['json']['rule']['id'], ['outcome' => 'staff_approved'])));
note('id tricks', array_map(fn ($x) => $owner->call('PATCH', "/owner/domain-rules/$x", ['note' => 'x'])['status'], ['0', '-1', '1e1', '01', "$id%20", '99999999999', "$id/../$id2"]));
$wipe();

echo "\n== the owner's own calls at the same moment ==\n";
$got = $o->together(array_map(fn () => [$owner, 'POST', '/owner/domain-rules', ['domain' => 'same.example', 'outcome' => 'staff_approved']], range(1, 6)));
note('six POSTs of one staff ending', [array_count_values(array_column($got, 'status')), (int) $o->row("SELECT COUNT(*) n FROM domain_rules WHERE domain = 'same.example'")['n']]);
$got = $o->together([[$owner, 'POST', '/owner/domain-rules', ['domain' => 'both.example', 'outcome' => 'staff_approved']], [$owner, 'POST', '/owner/domain-rules', ['domain' => 'both.example', 'outcome' => 'student']]]);
note('student and staff_approved for one ending at once', [array_column($got, 'status'), array_column($o->admin->query("SELECT outcome FROM domain_rules WHERE domain = 'both.example'")->fetchAll(), 'outcome')]);
// A student account appears while the owner makes the staff ending (the check and the insert are not one lock).
$wipe();
$calls = [[$owner, 'POST', '/owner/domain-rules', ['domain' => 'late.example', 'outcome' => 'staff_approved']]];
$got = $o->together($calls, fn () => null);
note('staff ending made (nobody there)', $got[0]['status']);
$wipe();

echo "\n== order of rules ==\n";
plant($o, 'dist.example', 'blocked');
plant($o, 'staff.dist.example', 'staff', null, true);
note('district blocked, its staff ending lets in', says($o, 'm-o1', 'teacher', 't@staff.dist.example', 'dist.example'));
$o->run("UPDATE domain_rules SET priority = 10 WHERE outcome = 'blocked'");
note('  ... the block given a higher order', says($o, 'm-o2', 'teacher', 't2@staff.dist.example', 'dist.example'));
$wipe();
plant($o, 'x.example', 'staff', null, true, 100);
plant($o, 'x.example', 'blocked', 'bad\..*');
plant($o, 'x.example', 'staff', 'sub\..*');
note('one address blocked by pattern under a staff ending of higher order', says($o, 'm-o3', 'teacher', 'bad.guy@x.example', 'x.example'));
note('a "wait" pattern under a staff ending of higher order', says($o, 'm-o4', 'teacher', 'sub.amy@x.example', 'x.example'));
$wipe();
plant($o, 'y.example', 'staff', null, true);
plant($o, 'y.example', 'student', '(\d+)+x');           // a slow pattern: when it gives up, who is the child?
note('student pattern that the matcher gives up on', says($o, 'm-o5', 'teacher', str_repeat('1', 40) . 'y@y.example', 'y.example'));
$wipe();
echo "\ndone\n";

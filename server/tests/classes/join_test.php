<?php
/* Entering a class code: every row of PLAT-33's table, the grade rule, guessing, and many children at the same moment. */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

use SnowDay\Classes\{Codes, JoinCalls};

$s = new School(6);
$t = $s->person('t1', 'teacher');
$t2 = $s->person('t2', 'teacher', ['hd' => 'school.example']);
$make = function (Browser $who, string $name, array $more = []): array {
    $r = $who->call('POST', '/teacher/classes', $more + ['name' => $name, 'grade' => 3]);
    $r['status'] === 201 || throw new RuntimeException($r['text']);
    return $r['json'];
};
$join = fn (Browser $b, string $code, array $more = []) => $b->call('POST', '/me/class/join', ['code' => $code] + $more);
$set = fn (Browser $who, array $class, array $change) => $who->call('PATCH', "/teacher/classes/{$class['id']}", $change);
$sid = fn (string $name) => $s->user($name)['public_id'];
$fresh = fn () => $s->run("DELETE FROM rate_limits WHERE bucket LIKE 'join:%' OR bucket LIKE 'class_move:%'");

echo "- codes\n";
$wrong = 0;
for ($i = 0; $i < 5000; $i++) {
    $c = Codes::make();
    $wrong += (int) (!preg_match('/^[CDFHJKMNPRTVWX234679]{6}$/D', $c) || Codes::isUgly($c));
}
same(0, $wrong, '5,000 codes: six of the 20 signs, none on the ugly list');
same(['KTM4R7', 'KTM4R7', 'KTM4R7', null, null, null, null], array_map(Codes::tidy(...), ['ktm-4r7', ' KTM 4R7 ', "KTM\u{2013}4R7", 'KTM-4R', 'KTM-4R8', "\u{C4}TM4R7", 'KTM4R77']), 'typed any way; nothing else is a code');

$a = $make($t, "Ms. K's Room", ['room_number' => '12']);
ok(preg_match('/^[A-Z0-9]{3}-[A-Z0-9]{3}$/D', $a['code']) === 1, 'a new class has a code like KTM-4R7', $a['code']);
same(['org', 'school.example', 'open'], [$a['domain_lock'], $a['school'], $a['join_mode']], 'locked to the school of its teacher, open to join');

echo "- a good code\n";
$kid = $s->person('kid', 'student', ['self_grade' => 5, 'grade_locked_at' => '2026-12-01 08:00:00']);
$r = $join($kid, strtolower($a['code']));
same([200, 'joined'], said($r), 'the child is in');
same(['id' => $a['id'], 'name' => "Ms. K's Room", 'room_number' => '12'], $r['json']['class'], 'and hears the class and its room (the lodge sign)');
same([1, false], [$r['json']['config_rev'], $r['json']['needs_house']], 'no house while neighborhoods are off');
ok(!str_contains($r['text'], 'grade'), 'nothing about a grade', $r['text']);
same($a['id'], $kid->call('GET', '/me')['json']['class']['id'], 'GET /me agrees');
same(1, (int) $s->row('SELECT COUNT(*) AS n FROM wallets WHERE user_id = ?', [$s->user('kid')['id']])['n'], 'the wallet row is there');
$see = fn (string $name, Browser $who, array $class, string $status = 'all') => array_column($who->call('GET', "/teacher/classes/{$class['id']}/students?status=$status")['json']['students'], null, 'id')[$sid($name)] ?? null;
same([3, [], ['math' => 3, 'ela' => 3]], [($k = $see('kid', $t, $a))['appearance_grade'], $k['overrides'], $k['q_grade']], 'D60: the class grade 3 counts, not the 5 the child had picked');
$s->flag('neighborhoods', 'saved');
$r = $join($kid, $a['code']);
same([200, 'joined', true], [...said($r), $r['json']['needs_house']], 'already in this class: straight in, no change (and a house, once neighborhoods are on)');
$s->flag('neighborhoods', 'off');

echo "- a wrong, an archived and a deleted code: one reply\n";
$b = $make($t, 'Old Room');
$gone = $make($t, 'Gone Room');
foreach ([$b, $gone] as $c) {
    $t->call('POST', "/teacher/classes/{$c['id']}/archive", []);
}
$t->call('DELETE', "/teacher/classes/{$gone['id']}", ['confirm' => 'Gone Room']);
$paused = $s->person('t3', 'teacher');
$p = $make($paused, 'Paused Room');
$s->run("UPDATE users SET status = 'suspended' WHERE google_sub = 'seed-tc-t3'");
$new = $s->person('new');
$texts = [];
foreach (['never made' => 'CCC-CCD', 'archived' => $b['code'], 'deleted' => $gone['code'], 'of a paused teacher' => $p['code'], 'not a code' => 'HELLO', 'with a letter that is not ASCII' => "\u{C4}BC123",
    'another alphabet' => "\u{41A}\u{422}\u{41C}-4R7"] as $what => $code) {
    $fresh();
    $r = $join($new, $code);
    same([404, 'code_not_found'], said($r), "a code $what");
    $texts[] = $r['text'];
}
same(1, count(array_unique($texts)), 'word for word the same');
$fresh();
same([422, 422], [$new->call('POST', '/me/class/join', [])['status'], $join($new, $a['code'], ['confirm_move' => 'yes'])['status']], 'no code, or a confirm that is not true or false');

echo "- another school\n";
$far = $s->person('far', 'student', ['hd' => 'other.example']);
$gmail = $s->person('gmail', 'student', ['hd' => null]);
same([[403, 'wrong_school'], [403, 'wrong_school']], [said($join($far, $a['code'])), said($join($gmail, $a['code']))], 'another school, or none');
$join($far, $a['code']);
same(['wrong_school' => 2, 'class_full' => 0], $t->call('GET', "/teacher/classes/{$a['id']}")['json']['turned_away'], 'the teacher sees how many children, not how many tries');
same([true, true, true, false, false, false, false], [JoinCalls::sameSchool('school.example', 'school.example'), JoinCalls::sameSchool('student.school.example', 'school.example'),
    JoinCalls::sameSchool('school.example', 'staff.school.example'), JoinCalls::sameSchool('myschool.example', 'school.example'), JoinCalls::sameSchool('example', 'school.example'),
    JoinCalls::sameSchool(null, null), JoinCalls::sameSchool('a.school.example', 'b.school.example')], 'student.school.example belongs to school.example; look-alikes do not');
$set($t, $a, ['domain_lock' => 'any']);
same([200, 'joined'], said($join($far, $a['code'])), 'the teacher can open the lock');
$set($t, $a, ['domain_lock' => 'org']);

echo "- full, and locked\n";
$set($t, $a, ['max_students' => 2]);
same([409, 'class_full'], said($join($new, $a['code'])), 'full');
$set($t, $a, ['max_students' => 40, 'join_mode' => 'locked']);
same([403, 'joining_locked'], said($join($new, $a['code'])), 'closed by the teacher');
same([200, 'joined'], said($join($kid, $a['code'])), 'who is in stays in');
same(0, $s->live('new'), 'nobody slipped in');

echo "- the teacher lets children in\n";
$set($t, $a, ['join_mode' => 'approve']);
$r = $join($new, $a['code']);
same([202, 'waiting', $a['name']], [...said($r), $r['json']['class']['name']], 'waiting');
same([202, 'waiting'], said($join($new, $a['code'])), 'asking twice is the same');
same([null, 0], [$new->call('GET', '/me')['json']['class'], $s->live('new')], 'not in yet');
same(1, $t->call('GET', "/teacher/classes/{$a['id']}")['json']['waiting'], 'the teacher sees one waiting');
$row = $see('new', $t, $a, 'pending');
same(['pending', null, null], [$row['status'], $row['coins'], $row['appearance_grade']], 'in the list of requests, without coins or grades');
$r = $t->call('POST', "/teacher/classes/{$a['id']}/students/{$sid('new')}/admit", []);
same([200, 'active', 3], [$r['status'], $r['json']['student']['status'], $r['json']['student']['appearance_grade']], 'let in');
same($a['id'], $new->call('GET', '/me')['json']['class']['id'], 'and the child is in');
$no = $s->person('no');
$join($no, $a['code']);
same('removed', $t->call('POST', "/teacher/classes/{$a['id']}/students/{$sid('no')}/remove", [])['json']['student']['status'], 'or turned down');
same([403, 'removed'], said($join($no, $a['code'])), 'and then the code is no use');
$set($t, $a, ['join_mode' => 'open']);

echo "- removed by the teacher\n";
$t->call('POST', "/teacher/classes/{$a['id']}/students/{$sid('new')}/remove", []);
same([403, 'removed'], said($join($new, $a['code'])), 'the code does not bring the child back');
same(null, $new->call('GET', '/me')['json']['class'], 'out');
$u = $s->user('new');
same([3, 3, 3], [$u['self_grade'], $u['frozen_q_math'], $u['frozen_q_ela']], 'the grades that applied stay');
same([200, 'active'], [($r = $t->call('POST', "/teacher/classes/{$a['id']}/students/{$sid('new')}/admit", []))['status'], $r['json']['student']['status']], 'the teacher takes the child back');

echo "- from one class to another (D11)\n";
$c = $make($t2, 'Room & Board', ['grade' => 5]);
$t->call('PATCH', "/teacher/classes/{$a['id']}/students/{$sid('kid')}", ['appearance_grade' => 2]);
$s->run('UPDATE wallets SET balance = 70 WHERE user_id = ?', [$s->user('kid')['id']]);
$r = $join($kid, $c['code']);
same([409, 'confirm_move', ['from' => "Ms. K's Room", 'to' => 'Room & Board']], [...said($r), $r['json']['error']['fields']], 'first the question, with both names');
ok(str_contains($r['json']['error']['message'], "Ms. K's Room") && str_contains($r['json']['error']['message'], 'Room & Board'), 'also in the sentence');
same($a['id'], $kid->call('GET', '/me')['json']['class']['id'], 'nothing has changed yet');
$set($t2, $c, ['join_mode' => 'locked']);
same([403, 'joining_locked'], said($join($kid, $c['code'], ['confirm_move' => true])), "the new class's own rules count: locked");
$set($t2, $c, ['join_mode' => 'approve']);
same([409, 'confirm_move'], said($join($kid, $c['code'])), 'in approve mode the question comes first too');
same([202, 'waiting'], said($join($kid, $c['code'], ['confirm_move' => true])), 'then waiting');
same($a['id'], $kid->call('GET', '/me')['json']['class']['id'], 'and still in the old class');
same('active', $t2->call('POST', "/teacher/classes/{$c['id']}/students/{$sid('kid')}/admit", [])['json']['student']['status'], 'the new teacher says yes');
same([$c['id'], 1], [$kid->call('GET', '/me')['json']['class']['id'], $s->live('kid')], 'moved, in one class');
same(['left', 'moved'], [($e = $s->enrollment($a, 'kid'))['status'], $e['end_reason']], 'the old teacher sees "moved"');
$old = $see('kid', $t, $a, 'left');
ok($old !== null && $old['ended_at'] !== null && $old['coins'] === null && $old['q_grade'] === null, 'with the date, and nothing about the child now', $old);
same([5, 70], [($k = $see('kid', $t2, $c))['appearance_grade'], $k['coins']], "the new class's grade; the coins came along");
$set($t2, $c, ['join_mode' => 'open']);
same([200, 'joined'], said($join($kid, $a['code'], ['confirm_move' => true])), 'and back');
same([3, []], [($k = $see('kid', $t, $a))['appearance_grade'], $k['overrides']], 'D60: a code gives the class grade again, not the 2 of last time');

echo "- a forgotten request does not pull a child away\n";
$lost = $s->person('lost');
$set($t, $a, ['join_mode' => 'approve']);
$join($lost, $a['code']);
same([200, 'joined'], said($join($lost, $c['code'])), 'asked in one class, then joined another');
same([], $s->enrollment($a, 'lost'), 'the request is gone');
same(404, $t->call('POST', "/teacher/classes/{$a['id']}/students/{$sid('lost')}/admit", [])['status'], 'and cannot be accepted any more');
$set($t, $a, ['join_mode' => 'open']);

echo "- three moves a day\n";
$mover = $s->person('mover');
$got = [];
foreach ([$a, $c, $a, $c, $a] as $to) {
    $got[] = said($join($mover, $to['code'], ['confirm_move' => true]));
}
same([[200, 'joined'], [200, 'joined'], [200, 'joined'], [200, 'joined'], [429, 'slow_down']], $got, 'the first join is no move; the fourth move waits until tomorrow');
same([1, 'active'], [$s->live('mover'), $s->enrollment($c, 'mover')['status']], 'still in the last class');

echo "- the grade is asked once, and never again after a class (C1, D60)\n";
$solo = $s->person('solo');
same([422, 422, 422], [$solo->call('PATCH', '/me', ['grade' => 6])['status'], $solo->call('PATCH', '/me', [])['status'], $solo->call('PATCH', '/me', ['grade' => 2, 'display_name' => 'Boss'])['status']], 'only a grade from 1 to 5');
$r = $solo->call('PATCH', '/me', ['grade' => 2]);
same([200, 2], [$r['status'], $s->user('solo')['self_grade']], 'a child with no class picks one');
ok(!str_contains($r['text'], 'grade'), 'and it is not sent back');
same([409, 'grade_locked'], said($solo->call('PATCH', '/me', ['grade' => 3])), 'once');
$k2 = $s->person('k2');
$join($k2, $a['code']);
same([409, 'grade_locked'], said($k2->call('PATCH', '/me', ['grade' => 1])), 'not in a class');
$t->call('POST', "/teacher/classes/{$a['id']}/students/{$sid('k2')}/remove", []);
same([409, 'grade_locked'], said($k2->call('PATCH', '/me', ['grade' => 1])), 'and not after one');
$waits = $s->person('waits', 'student', ['needs_code' => 1, 'role_source' => 'question']);
same([403, 'needs_class_code'], said($waits->call('PATCH', '/me', ['grade' => 1])), 'a player who needs a code stores nothing (D10)');
same([200, 'joined', 0], [...said($join($waits, $c['code'])), $s->user('waits')['needs_code']], 'until the code');
same([null, false], [($m = $waits->call('GET', '/me')['json'])['notice'], $m['user']['needs_code']], 'then the door is open');

echo "- grown-ups\n";
same([403, 'not_a_student'], said($join($t, $c['code'], ['i_am_student' => true])), 'an approved teacher is no student');
$tapped = $s->person('tapped', 'teacher', ['approval' => 'pending']);
same([403, 'not_a_student'], said($join($tapped, $c['code'])), 'nor one who waits, unless they say so');
$yes = ['i_am_student' => true];
same([404, 'code_not_found'], said($join($tapped, 'CCC-CCD', $yes)), 'a wrong code changes nothing');
same([403, 'domain_blocked'], said($join($tapped, $c['code'], $yes)), 'the pilot fence holds here too');
same('teacher', $s->user('tapped')['role'], 'still what they were');
$s->run("INSERT INTO domain_rules (domain, outcome, note, created_at) VALUES ('school.example', 'student', 'classes-test', UTC_TIMESTAMP())");
$r = $join($tapped, $c['code'], $yes);
same([200, 'joined', 'student', $c['id']], [...said($r), $r['json']['me']['user']['role'], $r['json']['me']['class']['id']], 'a child who tapped "teacher" becomes a student and is in');
same(['student', null, 'none', 0], [($u = $s->user('tapped'))['role'], $u['email'], $u['approval'], $u['needs_code']], 'the address is gone (D32)');
same(200, $tapped->call('GET', '/me')['status'], 'and signed in with the new session');

echo "- guessing\n";
$fresh();
$spy = $s->person('spy');
$got = [];
for ($i = 0; $i < 6; $i++) {
    $got[] = $join($spy, 'CCC-CC' . 'DFHJKM'[$i])['status'];
}
same([404, 404, 404, 404, 404, 429], $got, 'five wrong codes, then a wait');
$r = $join($spy, $c['code']);
same([429, 'slow_down', true], [...said($r), $r['json']['error']['retry_after'] > 0], 'then even a right one waits');
$fresh();
$many = $s->together(array_fill(0, 24, [$spy, 'POST', '/me/class/join', ['code' => 'CCC-CCD']]));
ok(count(array_filter($many, fn ($r) => $r['status'] === 404)) <= 5, '24 guesses at the same moment: five are answered at most', array_count_values(array_column($many, 'status')));

echo "- a class of 30 in one minute, from one address, and the last seats\n";
$fresh();
$big = $make($t, 'Big Room', ['max_students' => 30]);
$kids = [];
for ($i = 1; $i <= 33; $i++) {
    $kids[$i] = $s->person("many-$i");
}
$at = microtime(true);
$got = $s->together(array_map(fn ($b) => [$b, 'POST', '/me/class/join', ['code' => $big['code']]], array_values(array_slice($kids, 0, 29))));
same([200 => 29], array_count_values(array_column($got, 'status')), sprintf('29 children at once, all in (%.1f s)', microtime(true) - $at));
$got = $s->together(array_map(fn ($b) => [$b, 'POST', '/me/class/join', ['code' => $big['code']]], array_values(array_slice($kids, 29))));
$codes = array_count_values(array_map(fn ($r) => implode(' ', said($r)), $got));
ksort($codes);
same(['200 joined' => 1, '409 class_full' => 3], $codes, 'four for the last seat: one gets it');
same(30, $t->call('GET', "/teacher/classes/{$big['id']}")['json']['students'], 'exactly full');
$full = [];
for ($round = 0; $round < 6; $round++) {
    $s->run("DELETE FROM enrollments WHERE class_id = ? AND user_id = ?", [$s->idOf($big), $s->row("SELECT user_id FROM enrollments WHERE class_id = ? AND status = 'active' LIMIT 1", [$s->idOf($big)])['user_id']]);
    $out = array_values(array_filter($kids, fn ($i) => $s->live("many-$i") === 0, ARRAY_FILTER_USE_KEY));
    $s->together(array_map(fn ($b) => [$b, 'POST', '/me/class/join', ['code' => $big['code']]], array_slice($out, 0, 2)));
    $full[] = (int) $s->row("SELECT COUNT(*) AS n FROM enrollments WHERE class_id = ? AND status = 'active'", [$s->idOf($big)])['n'];
}
same(array_fill(0, 6, 30), $full, 'two for the last seat, six times over: exactly full each time');

echo "- one child, two classes, the same moment\n";
$twin = $s->person('twin');
$left = [];
for ($round = 0; $round < 5; $round++) {
    $fresh();
    $got = $s->together([[$twin, 'POST', '/me/class/join', ['code' => $a['code'], 'confirm_move' => true]], [$twin, 'POST', '/me/class/join', ['code' => $c['code'], 'confirm_move' => true]]]);
    $left[] = [$s->live('twin'), max(array_column($got, 'status'))];
}
same(array_fill(0, 5, [1, 200]), $left, 'always in exactly one, and no error');

echo "- the log\n";
$log = $s->admin->query("SELECT GROUP_CONCAT(DISTINCT action ORDER BY action) AS a, GROUP_CONCAT(details) AS d FROM audit_log WHERE class_id = {$s->idOf($a)}")->fetch();
ok(!array_diff(['class.changed', 'class.created', 'class.join_asked', 'class.joined', 'class.moved_out', 'join.wrong_school', 'student.admitted', 'student.removed'], explode(',', $log['a'])), 'every change is in it', $log['a']);
ok(!preg_match('/Maya|Room|@|example/', (string) $log['d']), 'without a name, a code or an address');

finish();

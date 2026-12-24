<?php
/* A teacher's classes: making, changing, the limit of ten, archive, restore, delete, the roster, and who may touch what. */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

use SnowDay\Classes\{ClassCalls, Purge};
use SnowDay\Core\Router;

$s = new School(4);
putenv("SNOWDAY_CONFIG=$s->config");
$t = $s->person('t1', 'teacher');
$x = $s->person('t2', 'teacher');
$sid = fn (string $name) => $s->user($name)['public_id'];
$make = fn (Browser $who, array $more = []) => $who->call('POST', '/teacher/classes', $more + ['name' => 'Pine Room', 'grade' => 3]);

echo "- making a class\n";
$r = $make($t, ['name' => '  Ms.  K’s 3rd-Grade & Co.  ', 'room_number' => 'B-204']);
$a = $r['json'];
same([201, "Ms. K's 3rd-Grade & Co.", 3, 'B-204', 'active', 'owner', 0, 0, 40, 10, 10, 60], [$r['status'], $a['name'], $a['grade'], $a['room_number'], $a['status'], $a['my_role'], $a['students'], $a['waiting'],
    $a['max_students'], $a['lots_per_neighborhood'], $a['presence_cap'], $a['move_cooldown_min']], 'with its defaults');
same((require $s->config)['default_tz'], $a['tz'], "the config's time zone");
$day = new DateTimeImmutable('now', new DateTimeZone($a['tz']));
same((int) $day->format('Y') - ($day->format('n') < 7 ? 1 : 0), $a['school_year'], 'the school year');
$set = $s->row('SELECT appearance_grade, q_grade_math, q_grade_ela, game_json, rev FROM class_settings WHERE class_id = ?', [$s->idOf($a)]);
same([3, 3, 3, '{}', 1], array_values($set), 'the settings row');
ok(!str_contains($r['text'], '"' . $s->idOf($a) . '"') && !isset($a['owner_user_id'], $a['public_id']), 'no inner numbers');
$s->flag('default_lots', '15');
same(15, ($b = $make($t, ['domain_lock' => 'any'])['json'])['lots_per_neighborhood'], 'lots follow the site default (D15)');
same('any', $b['domain_lock'], 'open to any school');
same([422, 'This cannot be changed here.'], [($r = $t->call('PATCH', "/teacher/classes/{$b['id']}", ['tz' => 'America/New_York']))['status'], $r['json']['error']['fields']['tz'] ?? null], 'no class picks a time zone: the school day is the site\'s');
same(['America/New_York', 'America/Indiana/Indianapolis', 'America/Indiana/Indianapolis', null, null], array_map([SnowDay\Classes\ZoneNames::class, 'tidy'],
    ['US/Eastern', 'US/East-Indiana', 'America/Indianapolis', 'Mars/Base', ['UTC']]), 'an old name of a zone is read as the name of today');
foreach (['no name' => ['name' => ''], 'a long name' => ['name' => str_repeat('a', 41)], 'a rude name' => ['name' => 'Shit Room'], 'rude in bits' => ['name' => 'f u c k'], 'rude with numbers' => ['name' => 'Class of sh1t'], 'rude with a dash' => ['name' => 'sh-it'], 'rude in two' => ['name' => 'sh it'],
    'a rude room in numbers' => ['room_number' => 'P00P'], 'a rude room with one number' => ['room_number' => 'SH1T'], 'a rude room in bits' => ['room_number' => 's h-i t'], 'an unseen letter' => ['name' => "Ro\u{3164}om"], 'markup' => ['name' => '<b>Room</b>'], 'only dots' => ['name' => '...'],
    'an emoji' => ['name' => "Room \u{1F600}"], 'hidden signs' => ['name' => "Ro\u{200B}om"], 'grade 6' => ['grade' => 6], 'grade "3"' => ['grade' => '3'], 'a zone' => ['tz' => 'America/Chicago'],
    'a long room' => ['room_number' => '123456789'], 'a rude room' => ['room_number' => 'POOP'], 'a room with signs' => ['room_number' => '1<2'], 'a word nobody knows' => ['owner_user_id' => 1], 'too many children' => ['max_students' => 61]] as $what => $wrong) {
    $r = $make($t, $wrong);
    same([422, array_keys($wrong)], [$r['status'], array_keys($r['json']['error']['fields'] ?? [])], "refused: $what");
}
$home = $s->person('home', 'parent', ['hd' => null, 'email_domain' => 'gmail.com']);
same('any', $make($home)['json']['domain_lock'], "a parent's class is open to any school");
$own = $make($home)['json'];
same([422, 422], [$make($home, ['domain_lock' => 'org'])['status'], $home->call('PATCH', "/teacher/classes/{$own['id']}", ['domain_lock' => 'org'])['status']], 'and without a school there is nothing to lock to');
same('any', $make($s->person('mum', 'parent'))['json']['domain_lock'], 'also for a parent with a school account');
foreach (['Kids Who Read', 'Kids-Who-Read', 'K-5 STEM', '1st Period', 'Room 455', 'Open Island', 'Ms. Do It All', '10-12 A', 'Class 4 Unit 2', "Mrs. Shi's Tigers", 'Grade 4 SS', 'A55', 'Room A55', 'B-204'] as $good) {
    same($good, ClassCalls::className($good), "a good name: $good");
}
foreach (['f uck', 'shi t', 'sh1 t', 'f ucking', 'sh 17', 's h17', 'who re', 'A55 Kids', 'Room SH17'] as $rude) {
    same(null, ClassCalls::className($rude), "refused: $rude");
}
same(["Fr\u{E9}d\u{E9}ric's Room", null], [ClassCalls::className("Fr\u{E9}d\u{E9}ric's Room"), ClassCalls::className("a\u{300}\u{300}\u{300}\u{300}")], 'accents, but no towers of them');

echo "- who may make one\n";
$waiting = $s->person('waiting', 'teacher', ['approval' => 'pending']);
same([403, 'forbidden'], said($make($waiting)), 'a teacher who waits for approval: no');
same([200, [], false], [($r = $waiting->call('GET', '/teacher/classes'))['status'], $r['json']['classes'], $r['json']['may_create']], 'but may ask, and is told');
$s->run("UPDATE users SET approval = 'approved' WHERE google_sub = 'seed-tc-waiting'");
same(201, $make($waiting)['status'], 'approved: yes, at once');
$s->run("UPDATE users SET approval = 'revoked' WHERE google_sub = 'seed-tc-waiting'");
same([[], 403], [$waiting->call('GET', '/teacher/classes')['json']['classes'], $make($waiting)['status']], 'approval taken back: no classes shown, none made');

echo "- ten at most\n";
$ten = $s->person('ten', 'teacher');
for ($i = 1; $i <= 9; $i++) {
    $made = $make($ten, ['name' => "Room $i"])['json'];
}
$got = $s->together(array_fill(0, 2, [$ten, 'POST', '/teacher/classes', ['name' => 'Last Room', 'grade' => 1]]));
$codes = array_map(fn ($r) => implode(' ', array_filter(said($r))), $got);
sort($codes);
same(['201', '409 class_limit_reached'], $codes, 'two at the same moment with nine: one goes through');
$r = $ten->call('GET', '/teacher/classes')['json'];
same([10, 10, 10], [count($r['classes']), $r['used'], $r['limit']], 'exactly ten');
$rounds = [];
for ($i = 0; $i < 5; $i++) {
    $s->run("DELETE FROM classes WHERE name = 'Last Room' AND owner_user_id = ?", [$s->user('ten')['id']]);
    $s->together(array_fill(0, 4, [$ten, 'POST', '/teacher/classes', ['name' => 'Last Room', 'grade' => 1]]));
    $rounds[] = $ten->call('GET', '/teacher/classes')['json']['used'];
}
same(array_fill(0, 5, 10), $rounds, 'four at a time, five times over: always ten');
$ten->call('POST', "/teacher/classes/{$made['id']}/archive", []);
same(201, $make($ten, ['name' => 'Instead'])['status'], 'an archived class does not count');
same([409, 'class_limit_reached'], said($ten->call('POST', "/teacher/classes/{$made['id']}/restore", [])), 'but it cannot come back over the limit');
$s->run("UPDATE users SET class_limit = 3 WHERE google_sub = 'seed-tc-t2'");
$xc = $make($x, ['name' => 'Other Room'])['json'];
$make($x);
$make($x);
same([409, 'class_limit_reached'], said($make($x)), "the owner's own limit for one teacher counts");

echo "- changing a class\n";
$at = "/teacher/classes/{$a['id']}";
$r = $t->call('PATCH', $at, ['name' => 'Fir Room', 'room_number' => 7, 'join_mode' => 'locked', 'max_students' => 25, 'lots_per_neighborhood' => 30, 'presence_cap' => 12, 'move_cooldown_min' => 0,
    'student_session_days' => 5, 'allow_guest' => false, 'keep_next_year' => true, 'login_mode' => 'both']);
same([200, 'Fir Room', '7', 'locked', 25, 30, 12, 0, 5, false, true, 'both'], [$r['status'], ...array_map(fn ($k) => $r['json'][$k], ['name', 'room_number', 'join_mode', 'max_students',
    'lots_per_neighborhood', 'presence_cap', 'move_cooldown_min', 'student_session_days', 'allow_guest', 'keep_next_year', 'login_mode'])], 'everything a teacher may set');
same(null, $t->call('PATCH', $at, ['room_number' => null])['json']['room_number'], 'the room number can go again');
same([422, ['status', 'join_code', 'name']], [($r = $t->call('PATCH', $at, ['status' => 'deleted', 'join_code' => 'AAAAAA', 'name' => null]))['status'], array_keys($r['json']['error']['fields'])], 'and nothing else');
$s->run('UPDATE class_settings SET q_grade_math = 1 WHERE class_id = ?', [$s->idOf($a)]);
$t->call('PATCH', $at, ['grade' => 4, 'join_mode' => 'open']);
same([4, 1, 4], array_values($s->row('SELECT appearance_grade, q_grade_math, q_grade_ela FROM class_settings WHERE class_id = ?', [$s->idOf($a)])), 'a new grade moves the defaults, but not one the teacher had set apart');
$kid = $s->person('kid');
$kid->call('POST', '/me/class/join', ['code' => $a['code']]);
$new = $t->call('POST', "$at/regenerate-code", [])['json']['code'];
ok($new !== $a['code'] && preg_match('/^\w{3}-\w{3}$/D', $new) === 1, 'a new code');
$late = $s->person('late');
same([[404, 'code_not_found'], [200, 'joined']], [said($late->call('POST', '/me/class/join', ['code' => $a['code']])), said($late->call('POST', '/me/class/join', ['code' => $new]))], 'the old one stops at once');
same(2, $t->call('GET', $at)['json']['students'], 'who was in is still in');

foreach (['A55', 'B-204', '12', '204B', 'A 55', 'B204A', 'Library', 'Gym 2'] as $room) {
    same([200, $room], [($r = $t->call('PATCH', $at, ['room_number' => $room]))['status'], $r['json']['room_number'] ?? null], "a room: $room");
}

foreach (['SH17', 'T175', 'TW47', 'B0085', '8008S', '717S'] as $room) {
    same(422, $t->call('PATCH', $at, ['room_number' => $room])['status'], "no room: $room");
}
same('Gym 2', $t->call('GET', $at)['json']['room_number'], 'the last good one stands');

echo "- the children\n";
$one = fn (string $name) => "$at/students/{$sid($name)}";
$r = $t->call('PATCH', $one('kid'), ['display_name' => 'mIKKEL jensen']);
same([200, 'mIKKEL jensen'], [$r['status'], $r['json']['student']['display_name']], 'a new name (D4)');
same('teacher', $s->user('kid')['name_source'], 'noted as the teacher\'s');
foreach (['Poop', 'Maya2', '', str_repeat('a', 25), "\u{202E}Maya", '<i>'] as $wrong) {
    $r = $t->call('PATCH', $one('kid'), ['display_name' => $wrong]);
    $wrong === "\u{202E}Maya" ? same('Maya', $r['json']['student']['display_name'] ?? null, 'hidden signs are taken out') : same(422, $r['status'], 'not as a name: ' . json_encode($wrong));
}
same([5, 1], [($r = $t->call('PATCH', $one('kid'), ['appearance_grade' => 5])['json']['student'])['appearance_grade'], $r['own_settings']], 'the looks-like grade of one child (D60)');
same([4, 0], [($r = $t->call('PATCH', $one('kid'), ['appearance_grade' => null])['json']['student'])['appearance_grade'], $r['own_settings']], 'and back to the class');
same([422, 422, 422], [$t->call('PATCH', $one('kid'), ['appearance_grade' => 0])['status'], $t->call('PATCH', $one('kid'), ['q_grade_math' => 2])['status'], $t->call('GET', "$at/students?status=x")['status']], 'nothing else');
same(422, $t->call('GET', "$at/students?status[]=active")['status'], 'a list as status');

echo "- a roster on a projector (D60)\n";
$kidId = $s->user('kid')['id'];
$skill = $s->row('SELECT skill_key, skill_id, name FROM skills ORDER BY skill_key LIMIT 1');
$s->run("REPLACE INTO student_settings (class_id, user_id, appearance_grade, q_grade_math, subject_mode, game_json, access_json, updated_at)
    VALUES (?, ?, 5, 2, 'math', '{\"santa\": false, \"gone\": null}', '{\"secret_support\": true, \"slow\": 2}', UTC_TIMESTAMP())", [$s->idOf($a), $kidId]);
$s->run("INSERT INTO student_skill_rules (class_id, user_id, skill_key, rule, updated_at) VALUES (?, ?, ?, 'off', UTC_TIMESTAMP())", [$s->idOf($a), $kidId, $skill['skill_key']]);
$list = $t->call('GET', "$at/students");
$row = array_column($list['json']['students'], null, 'id')[$sid('kid')];
same(['id', 'display_name', 'status', 'last_active_day', 'appearance_grade', 'own_settings'], array_keys($row), 'these six and nothing else');
same([5, 7], [$row['appearance_grade'], $row['own_settings']], 'the looks-like grade, and how many settings are the child\'s own');
$kid->call('GET', '/me');
$replies = ['the roster' => $list, 'every state' => $t->call('GET', "$at/students?status=all"), 'the class' => $t->call('GET', $at), 'the classes' => $t->call('GET', '/teacher/classes'),
    'a changed class' => $t->call('PATCH', $at, ['name' => 'Fir Room']), 'a renamed child' => $t->call('PATCH', $one('kid'), ['display_name' => 'Maya']), 'an admitted child' => $t->call('POST', $one('kid') . '/admit', []),
    'the child\'s own /me' => $kid->last, 'joining again' => $kid->call('POST', '/me/class/join', ['code' => $new]), 'the question before a move' => $kid->call('POST', '/me/class/join', ['code' => $xc['code']]),
    'the grade question' => $kid->call('PATCH', '/me', ['grade' => 1])];
$secret = '/q_grade|question|subject_mode|secret_support|santa|overrides|skill|' . preg_quote($skill['skill_id'], '/') . '/i';
foreach ($replies as $what => $r) {
    ok($r['status'] < 500 && $r['json'] !== null && !preg_match($secret, $r['text']), "no question grade and no setting by name: $what", $r['text']);
}
foreach (["the child's own /me", 'joining again', 'the question before a move'] as $what) {
    ok(!preg_match('/grade"|own_settings/', $replies[$what]['text']), "and no grade at all: $what", $replies[$what]['text']);
}
$s->run('DELETE FROM student_settings WHERE user_id = ?', [$kidId]);
$s->run('DELETE FROM student_skill_rules WHERE user_id = ?', [$kidId]);

echo "- seats: the teacher's limit under the owner's\n";
same([60, 60, 422], [$t->call('GET', $at)['json']['max_students_cap'], $t->call('PATCH', $at, ['max_students' => 60])['json']['max_students'], $t->call('PATCH', $at, ['max_students' => 61])['status']], 'up to 60 while the owner says nothing');
$small = sys_get_temp_dir() . '/snowday-classes-' . bin2hex(random_bytes(6));
mkdir($small, 0700);
register_shutdown_function(static fn () => exec('rm -rf ' . escapeshellarg($small)));
file_put_contents("$small/config.php", '<?php return ' . var_export(['max_class_size' => 3] + require $s->config, true) . ';');
$site = test_server("$small/config.php") . '/api/v1';
$there = function (string $sub) use ($site): Browser {
    $b = new Browser($site);
    $b->call('POST', '/auth/test', ['google_id' => $sub]);
    return $b;
};
$t3 = $there('seed-tc-t1');
same([3, 3], [($r = $t3->call('GET', $at)['json'])['max_students_cap'], $r['max_students']], 'the owner says 3: the 60 of before is worth 3');
same([422, 422, 200, 200], [$t3->call('PATCH', $at, ['max_students' => 4])['status'], $make($t3, ['max_students' => 4])['status'], $t3->call('PATCH', $at, ['max_students' => 2])['status'], $t3->call('PATCH', $at, ['max_students' => 3])['status']],
    'a teacher cannot go past it, also with a new class, but may go below');
$m = $make($t3, ['name' => 'Small Room'])['json'];
same(3, $m['max_students'], 'a new class starts at the limit');
$s->run('UPDATE classes SET max_students = 60 WHERE id = ?', [$s->idOf($m)]);
$got = [];
for ($i = 1; $i <= 4; $i++) {
    $s->person("seat$i");
    $got[] = said($there("seed-tc-seat$i")->call('POST', '/me/class/join', ['code' => $m['code']]))[1];
}
same(['joined', 'joined', 'joined', 'class_full'], $got, 'and joining stops there, whatever the row says');

echo "- a child who left belongs to another teacher\n";
$s->run("UPDATE users SET last_active_day = '2026-12-01' WHERE google_sub = 'seed-tc-kid'");
same('2026-12-01', array_column($t->call('GET', "$at/students")['json']['students'], 'last_active_day', 'id')[$sid('kid')], 'while in: with the last day');
move($kid, $xc['code']);
same([null, null], [($gone = array_column($t->call('GET', "$at/students?status=left")['json']['students'], null, 'id')[$sid('kid')])['last_active_day'], $gone['own_settings']], 'gone: without it');
same($xc['id'], $kid->call('GET', '/me')['json']['class']['id'], 'the child has moved');
same([[409, 'not_in_class'], [409, 'not_in_class'], [409, 'code_needed'], [409, 'not_in_class']], [said($t->call('PATCH', $one('kid'), ['display_name' => 'Gone'])), said($t->call('POST', $one('kid') . '/remove', [])),
    said($t->call('POST', $one('kid') . '/admit', [])), said($t->call('POST', $one('kid') . '/move', ['to_class' => $b['id']]))], 'the old teacher cannot rename, remove, take back or move them');
same(['Maya', $xc['id']], [$s->user('kid')['display_name'], $kid->call('GET', '/me')['json']['class']['id']], 'nothing changed');
$t->call('POST', $one('late') . '/remove', []);
$s->again($late, 'late');
$late->call('POST', '/me/class/join', ['code' => $xc['code']]);
same([200, 'left'], [($r = $t->call('POST', $one('late') . '/admit', []))['status'], $r['json']['student']['status']], 'admitting a removed child who is elsewhere only lifts the block');
same($xc['id'], $late->call('GET', '/me')['json']['class']['id'], 'the child stays where they are');
same([409, 'in_another_class'], said($t->call('POST', $one('late') . '/admit', [])), 'asking again does not fetch them');
same([200, 'joined'], said(move($late, $new)), 'and can come back with the code');
$closed = $s->person('closed');
$closed->call('POST', '/me/class/join', ['code' => $new]);
$seen = fn () => in_array($sid('closed'), array_column($t->call('GET', "$at/students?status=all")['json']['students'], 'id'), true);
$was = $seen();
$s->run("UPDATE users SET status = 'deleted' WHERE google_sub = 'seed-tc-closed'");
same([true, false], [$was, $seen()], 'a deleted account is in no list');
$s->run("DELETE FROM users WHERE google_sub = 'seed-tc-closed'");

echo "- between two classes of one teacher\n";
$r = $t->call('POST', $one('late') . '/move', ['to_class' => $b['id']]);
same([200, 'active', $b['id']], [$r['status'], $r['json']['student']['status'], $late->call('GET', '/me')['json']['class']['id']], 'moved');
$back = "/teacher/classes/{$b['id']}/students/{$sid('late')}/move";
same([404, 404, 404, 422, 422], [$t->call('POST', $back, ['to_class' => $xc['id']])['status'], $t->call('POST', $back, ['to_class' => 'nosuchclass1'])['status'], $t->call('POST', $back, ['to_class' => "\u{C4}bc"])['status'],
    $t->call('POST', $back, ['to_class' => $b['id']])['status'], $t->call('POST', $back, [])['status']], "not into another teacher's class, or one that is not there");
$t->call('POST', $back, ['to_class' => $a['id']]);

echo "- every call as somebody else\n";
$routes = array_filter(Router::fromFolders(dirname(__DIR__, 2) . '/src')->all(), fn ($r) => is_array($r->handler) && str_starts_with($r->handler[0], 'SnowDay\\Classes\\') && str_contains($r->pattern, '{cid}'));
same(14, count($routes), 'the 14 calls on a class');
$state = fn () => [$s->row('SELECT * FROM classes WHERE id = ?', [$s->idOf($a)]), $s->admin->query("SELECT * FROM enrollments WHERE class_id = {$s->idOf($a)} ORDER BY user_id")->fetchAll(),
    $s->row('SELECT display_name, role FROM users WHERE google_sub = ?', ['seed-tc-late']), $s->admin->query("SELECT * FROM student_settings WHERE class_id = {$s->idOf($a)}")->fetchAll()];
$before = $state();
$bodies = ['PATCH /teacher/classes/{cid}' => ['name' => 'Mine Now'], 'DELETE /teacher/classes/{cid}' => ['confirm' => 'Fir Room'], 'PATCH /teacher/classes/{cid}/students/{sid}' => ['display_name' => 'Mine'],
    'POST /teacher/classes/{cid}/students/{sid}/move' => ['to_class' => $xc['id']]];
$boss = $s->signIn('seed-owner');
$out = new Browser($s->sites[0] . '/api/v1');
$stuck = $s->person('stuck', 'teacher', ['approval' => 'pending']);
foreach (['another teacher' => [$x, 404], 'a student of the class' => [$late, 403], 'a teacher who waits' => [$stuck, 403], 'the owner, who is not on its staff' => [$boss, 404], 'nobody' => [$out, 401]] as $who => [$b1, $want]) {
    $got = [];
    foreach ($routes as $name => $route) {
        $r = $b1->call($route->method, strtr($route->pattern, ['{cid}' => $a['id'], '{sid}' => $sid('late')]), $route->method === 'GET' ? null : $bodies[$name] ?? []);
        $got[$name] = $r['status'];
    }
    same(array_fill_keys(array_keys($routes), $want), $got, "$who: $want for all " . count($routes));
}
// The other teacher through their own class: a child who never was in it is not there.
$got = [];
foreach (array_filter($routes, fn ($r) => str_contains($r->pattern, '{sid}')) as $name => $route) {
    $solo ??= $s->person('solo');
    $got[] = $x->call($route->method, strtr($route->pattern, ['{cid}' => $xc['id'], '{sid}' => $sid('solo')]), $bodies[$name] ?? [])['status'];
}
same([404, 404, 404, 404, 404, 404], $got, "a child of nobody's, through a class of one's own");
ok($before == $state(), 'not one thing has changed');
same([[403, 'forbidden'], [403, 'forbidden'], [403, 'forbidden']], [said($late->call('GET', '/teacher/classes')), said($make($late)), said($t->call('PATCH', '/me', ['grade' => 2]))], 'a student has no teacher calls, a teacher no player calls');
$staff = fn (string $role) => $s->run('INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES (?, ?, ?, UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE staff_role = ?', [$s->idOf($a), $s->user('ten')['id'], $role, $role]);
$staff('viewer');
same([200, 200, 403, 403, 403], [$ten->call('GET', $at)['status'], $ten->call('GET', "$at/students")['status'], $ten->call('PATCH', $at, ['name' => 'No'])['status'], $ten->call('POST', "$at/regenerate-code", [])['status'],
    $ten->call('POST', $one('late') . '/remove', [])['status']], 'a viewer only looks');
same([403, 403, 403], [$ten->call('PATCH', $one('late'), ['display_name' => 'Nope'])['status'], $ten->call('POST', $one('late') . '/admit', [])['status'], $ten->call('POST', $one('late') . '/move', ['to_class' => $b['id']])['status']], 'and renames, admits and moves nobody');
same(404, $t->call('POST', $one('late') . '/move', ['to_class' => $xc['id']])['status'], 'and a teacher cannot push a child into a class that is not theirs');
$staff('coteacher');
same([200, 403, 403, 403], [$ten->call('PATCH', $at, ['name' => 'Fir Room'])['status'], $ten->call('POST', "$at/archive", [])['status'], $ten->call('POST', "$at/restore", [])['status'], $ten->call('DELETE', $at, ['confirm' => 'Fir Room'])['status']],
    'a co-teacher edits, but does not archive or delete');
$tens = $ten->call('GET', '/teacher/classes')['json']['classes'];
$tens = array_values(array_filter($tens, fn ($c) => $c['my_role'] === 'owner' && $c['status'] === 'active'))[0];
same([403, 'owner_must_move'], said($ten->call('POST', $one('late') . '/move', ['to_class' => $tens['id']])), "nor takes a child into a class that is theirs alone");
same($a['id'], $late->call('GET', '/me')['json']['class']['id'], 'the child stayed');
$s->run("INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES (?, ?, 'coteacher', UTC_TIMESTAMP())", [$s->idOf($b), $s->user('ten')['id']]);
same([200, 200], [$ten->call('POST', $one('late') . '/move', ['to_class' => $b['id']])['status'], $t->call('POST', $back, ['to_class' => $a['id']])['status']], "between two of the owner's classes that they share: yes");

echo "- archive and restore\n";
$stay = $s->person('stay');
$stay->call('POST', '/me/class/join', ['code' => $new]);
$t->call('PATCH', $at, ['join_mode' => 'approve']);
$ask = $s->person('ask');
$ask->call('POST', '/me/class/join', ['code' => $new]);
// A member until an earlier archiving, elsewhere when the class came back, and now only asking.
$once = $s->person('once');
$s->run("INSERT INTO enrollments (class_id, user_id, status, joined_at, ended_at, end_reason) VALUES (?, ?, 'left', '2026-09-01 12:00:00', '2026-10-01 12:00:00', 'class_archived')", [$s->idOf($a), $s->user('once')['id']]);
same([409, 'code_needed'], said($t->call('POST', $one('once') . '/admit', [])), 'who did not come back with an earlier restore needs the code');
$once->call('POST', '/me/class/join', ['code' => $new]);
$left = $s->person('left');
$s->run("INSERT INTO enrollments (class_id, user_id, status, joined_at, ended_at, end_reason) VALUES (?, ?, 'left', '2026-09-01 12:00:00', '2026-10-01 12:00:00', 'class_archived')", [$s->idOf($a), $s->user('left')['id']]);
same([409, 'archive_first'], said($t->call('DELETE', $at, ['confirm' => 'Fir Room'])), 'a running class is not deleted');
$r = $t->call('POST', "$at/archive", []);
same([200, 'archived', null, 0, 2], [$r['status'], $r['json']['status'], $r['json']['code'], $r['json']['students'], $r['json']['waiting']], 'archived: no code and no children; the two requests wait');
$s->again($stay, 'stay');
$s->again($late, 'late');
same((new DateTimeImmutable('now', new DateTimeZone('America/New_York')))->modify('+30 days')->format('Y-m-d'), $r['json']['restore_until'], 'for 30 days');
same([null, 4, 1, 'class_archived'], [$stay->call('GET', '/me')['json']['class'], ($u = $s->user('stay'))['self_grade'], $u['frozen_q_math'], $s->enrollment($a, 'stay')['end_reason']], 'the children keep the grades they had');
same([409, 409, 409, 409], [$t->call('PATCH', $at, ['name' => 'Y'])['status'], $t->call('POST', "$at/regenerate-code", [])['status'], $t->call('POST', $one('stay') . '/admit', [])['status'], $t->call('POST', "$at/archive", [])['status']], 'nothing changes in an archived class');
$late->call('POST', '/me/class/join', ['code' => $xc['code']]);
$s->run("UPDATE classes SET purge_after = '2020-01-01' WHERE id = ?", [$s->idOf($a)]);
same([409, 'restore_window_passed'], said($t->call('POST', "$at/restore", [])), 'after 30 days: too late');
$s->run('UPDATE classes SET purge_after = ? WHERE id = ?', [$r['json']['restore_until'], $s->idOf($a)]);
$r = $t->call('POST', "$at/restore", []);
same([200, 'active', 1, true], [$r['status'], $r['json']['status'], $r['json']['students'], !in_array($r['json']['code'], [null, $new], true)], 'back with a new code and the child who has no other class');
same(['pending', 'pending', 'left', 0, 0], [$s->enrollment($a, 'ask')['status'], $s->enrollment($a, 'once')['status'], $s->enrollment($a, 'left')['status'], $s->live('once'), $s->live('left')], 'who only asked still only asks, and who left before stays out');
same([$a['id'], $xc['id']], [$stay->call('GET', '/me')['json']['class']['id'], $late->call('GET', '/me')['json']['class']['id']], 'who went elsewhere stays there');

echo "- two archivings in one second\n";
$quick = $s->person('quick');
$q = $make($s->person('t4', 'teacher'), ['name' => 'Quick Room'])['json'];
$t4 = $s->signIn('seed-tc-t4');
$qa = "/teacher/classes/{$q['id']}";
$quick->call('POST', '/me/class/join', ['code' => $q['code']]);
$first = $s->person('first');
$first->call('POST', '/me/class/join', ['code' => $q['code']]);
$t4->call('POST', "$qa/archive", []);
$s->again($quick, 'quick');
$quick->call('POST', '/me/class/join', ['code' => $xc['code']]);
same(1, $t4->call('POST', "$qa/restore", [])['json']['students'], 'one comes back, one has joined another class');
$x->call('POST', "/teacher/classes/{$xc['id']}/students/{$sid('quick')}/remove", []);
$t4->call('POST', "$qa/archive", []);
$s->run('UPDATE enrollments e JOIN classes c ON c.id = e.class_id SET e.ended_at = c.archived_at WHERE c.id = ?', [$s->idOf($q)]);
same([1, 1, 0], [$t4->call('POST', "$qa/restore", [])['json']['students'], $s->live('first'), $s->live('quick')], 'the second restore brings back only whom the second archiving sent out');

echo "- delete\n";
// The statements are the schema's own.
$text = (string) file_get_contents(dirname(__DIR__) . '/migrations/queries.txt');
preg_match_all('/^-- name: (delete_class_\w+)\n((?:.*\n)*?)(?=\n|\z)/m', $text, $m, PREG_SET_ORDER);
$want = [];
foreach ($m as [, $name, $body]) {
    $want[$name] = rtrim(trim((string) preg_replace('/^--.*\n/m', '', $body)), ';');
}
same($want, Purge::STEPS, 'the seven steps are word for word those of queries.txt');
$id = $s->idOf($a);
$uid = $s->user('stay')['id'];
$s->run("INSERT INTO users (public_id, auth_type, role, role_source, display_name, created_at) VALUES ('tcrosterkid1', 'roster', 'student', 'roster', 'Tc Only', UTC_TIMESTAMP())");
$only = $s->row("SELECT id FROM users WHERE public_id = 'tcrosterkid1'")['id'];
$s->run("INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES (?, ?, 'active', UTC_TIMESTAMP())", [$id, $only]);
// Copies of seeded answers and games: enough that the 5,000 a step takes are not all of them.
foreach (['answer_events', 'game_sessions'] as $table) {
    $cols = array_column($s->admin->query("SELECT column_name AS c FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = '$table' AND extra NOT LIKE '%auto_increment%' AND extra NOT LIKE '%GENERATED%' ORDER BY ordinal_position")->fetchAll(), 'c');
    $pick = array_map(fn ($c) => ['class_id' => (string) $id, 'user_id' => (string) $uid][$c] ?? $c, $cols);
    $s->admin->exec("INSERT INTO $table (" . implode(', ', $cols) . ') SELECT ' . implode(', ', $pick) . " FROM $table WHERE class_id <> $id LIMIT 6000");
}
$s->run("INSERT INTO daily_student_stats (user_id, local_day, class_id) VALUES (?, '2026-12-01', ?)", [$uid, $id]);
ok((int) $s->row('SELECT COUNT(*) AS n FROM answer_events WHERE class_id = ?', [$id])['n'] > 5000, 'over 5,000 answers in the class');
$t->call('POST', "$at/archive", []);
same([422, ['confirm']], [($r = $t->call('DELETE', $at, ['confirm' => 'fir room']))['status'], array_keys($r['json']['error']['fields'])], 'the name must be typed exactly');
$r = $t->call('DELETE', $at, ['confirm' => 'Fir Room']);
same([202, ['deleted' => true, 'finished' => true]], [$r['status'], $r['json']], 'deleted');
$n = 0;
foreach (['answer_events', 'game_sessions', 'daily_skill_stats', 'daily_student_stats', 'daily_game_stats', 'enrollments', 'class_settings', 'class_staff', 'student_settings'] as $table) {
    $n += (int) $s->row("SELECT COUNT(*) AS n FROM $table WHERE class_id = ?", [$id])['n'];
}
same([0, []], [$n, $s->row('SELECT id FROM classes WHERE id = ?', [$id])], 'nothing of it is left');
same([[], $uid], [$s->row('SELECT id FROM users WHERE id = ?', [$only]), $s->user('stay')['id'] ?? null], 'a picture-password child goes with the class, a Google student stays');
same([404, 404], [$t->call('GET', $at)['status'], $t->call('POST', "$at/restore", [])['status']], 'and it is not there any more');
try {
    Purge::run((new SnowDay\Core\App(SnowDay\Core\PrivateConfig::load(dirname(__DIR__, 2), ''), new Router([]), new SnowDay\Core\NoSessions()))->db, $s->idOf($xc), 5);
    ok(false, 'a class that is not marked is never purged');
} catch (LogicException) {
    ok(true, 'a class that is not marked is never purged');
}

finish();

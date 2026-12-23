<?php
/* "Join Pine Room?" (D94): what a code tells before the first join, to whom, and that it is no better for guessing than joining and
   asking for the names. */
declare(strict_types=1);
require __DIR__ . '/../roster/helpers.php';

$s = roster_school();
$t = $s->person('t1', 'teacher');
$class = $t->call('POST', '/teacher/classes', ['name' => 'Pine Room', 'grade' => 3, 'room_number' => '12'])['json'];
$pics = picture_class($t, ['name' => 'Fir Room']);
$look = fn (Browser|Pad $who, string $code, array $more = []) => $who->call('POST', '/me/class/look', ['code' => $code] + $more);
$join = fn (Browser|Pad $who, string $code) => $who->call('POST', '/me/class/join', ['code' => $code]);
$clean = function () use ($s): void {
    steady();
    no_limits($s);
    $s->run("DELETE FROM rate_limits WHERE bucket LIKE 'join:%'");
};

echo "- the name, and only the name\n";
$clean();
$kid = as_pad($s->person('kid'));
$r = $look($kid, strtolower($class['code']));
same([200, ['class' => ['name' => 'Pine Room']]], [$r['status'], $r['json']], 'a class where children use Google');
same(['class' => ['name' => 'Fir Room']], $look($kid, $pics['code'])['json'], 'and one with pictures');
same([0, 0], [$s->live('kid'), (int) $s->row("SELECT COUNT(*) AS n FROM audit_log WHERE action LIKE 'class.join%' AND actor_id = ?", [$s->user('kid')['id']])['n']], 'nobody joined');
same([200, 'joined'], said($join($kid, $class['code'])), 'then the child joins as always');

echo "- the same refusal as joining gives\n";
$old = $t->call('POST', '/teacher/classes', ['name' => 'Old Room', 'grade' => 3])['json'];
$t->call('POST', "/teacher/classes/{$old['id']}/archive", []);
$new = $t->call('POST', '/teacher/classes', ['name' => 'New Room', 'grade' => 3])['json'];
$t->call('POST', "/teacher/classes/{$new['id']}/regenerate-code", []);
$t3 = $s->person('t3', 'teacher');
$paused = $t3->call('POST', '/teacher/classes', ['name' => 'Elm Room', 'grade' => 3])['json'];
$s->run("UPDATE users SET status = 'suspended' WHERE google_sub = 'seed-tc-t3'");
foreach (['wrong' => 'CCC-CCD', 'archived' => $old['code'], 'replaced' => $new['code'], 'of a paused teacher' => $paused['code'], 'no code at all' => 'hello!'] as $what => $code) {
    $clean();
    [$a, $b] = [$look($kid, $code), $join($kid, $code)];
    same([404, $b['text']], [$a['status'], $a['text']], "a code that is $what");
}
$clean();
$s->run("UPDATE classes SET join_mode = 'locked' WHERE public_id = ?", [$class['id']]);
$new = as_pad($s->person('new', 'student', ['hd' => 'other.example']));
same(['class' => ['name' => 'Pine Room']], $look($new, $class['code'])['json'], 'a closed class of another school: the name; joining says the rest');

echo "- who may ask\n";
same([401, 'not_signed_in'], said($look(new Pad(), $class['code'])), 'nobody who is signed out');
same([403, 'not_a_student'], said($look(as_pad($t), $class['code'])), 'no teacher');
$late = as_pad($s->person('late', 'teacher', ['approval' => 'pending']));
same([[403, 'not_a_student'], 200], [said($look($late, $class['code'])), $look($late, $class['code'], ['i_am_student' => true])['status']], 'a child who tapped "teacher" and turns back');
same('teacher', $s->user('late')['role'], 'which looking does not do yet');

echo "- guessing\n";
$clean();
$got = [];
for ($i = 0; $i < 6; $i++) {
    $got[] = said($i % 2 ? $join($new, 'CCC-CCD') : $look($new, 'CCC-CCD'))[1];
}
same([...array_fill(0, 5, 'code_not_found'), 'slow_down'], $got, 'looking and joining share the five wrong tries of an account');
$clean();
for ($i = 0; $i < 25; $i++) {
    $last = $look($new, $class['code'])['status'];
}
same(200, $last, 'a right code uses up none');
$clean();
$look($new, $class['code']);
$pad = new Pad();
for ($i = 0; $i < 18; $i++) {
    $pad->call('POST', '/auth/roster/names', ['code' => 'CCC-CCD']);
}
same([404, 404, 429], [$look($new, 'CCC-CCD')['status'], $look($new, 'CCC-CCD')['status'], $look($new, 'CCC-CCD')['status']], 'the twenty wrong codes of a network are shared with the call for the names');
$unseen = $t->call('POST', '/teacher/classes', ['name' => 'Ash Room', 'grade' => 3])['json'];
same([[429, 'slow_down'], 200], [said($look($new, $unseen['code'])), $look($new, $class['code'])['status']], 'then a class new to the network waits like a wrong code; one that is used there does not');
same([200, 'joined'], said($join($new2 = as_pad($s->person('new2')), $unseen['code'])), 'and joining still works');
$tries = (int) $s->row("SELECT COALESCE(SUM(hits), 0) AS n FROM rate_limits WHERE bucket LIKE CONCAT('join:900:u', ?)", [$s->user('new')['id']])['n'];
same(2, $tries, 'a "slow down" of the network uses up no try of the child');

finish();

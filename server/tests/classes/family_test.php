<?php
/* A parent's class must not take a child out of a school class (D115): by code, by letting in, by a move or by a list of names. The other
   way round is an ordinary move.   Usage: SNOWDAY_DEV_NAME=<name> php server/tests/classes/family_test.php */
declare(strict_types=1);
require __DIR__ . '/../roster/helpers.php';

$s = roster_school();
$s->flag('parent_approval', 'on');
$tess = $s->person('tess', 'teacher');
$pat = $s->person('pat', 'parent');
$make = fn (Browser $who, string $name, array $more = []): array => $who->call('POST', '/teacher/classes', $more + ['name' => $name, 'grade' => 2, 'login_mode' => 'both'])['json'];
$pine = $make($tess, 'Pine Room');
$den = $make($pat, 'Den Room');
$join = fn (Browser $b, array $c, array $more = []): array => $b->call('POST', '/me/class/join', ['code' => $c['code']] + $more);
$sid = fn (string $name): string => (string) $s->user($name)['public_id'];
$at = fn (array $c, string $name, string $what): string => "/teacher/classes/{$c['id']}/students/{$sid($name)}/$what";
/** Everything the school class and the child have, to compare. */
$school = fn (string $name): array => [$s->row('SELECT * FROM enrollments WHERE user_id = ? AND class_id = ?', [$s->user($name)['id'], $s->idOf($pine)]), $s->row('SELECT self_grade, frozen_q_math, frozen_q_ela, needs_code, status FROM users WHERE google_sub = ?', ["seed-tc-$name"])];

echo "- with the code\n";
$kid = $s->person('kid');
same([200, 'joined'], said($join($kid, $pine)), 'a child joins the class of a teacher');
$before = $school('kid');
foreach (['open', 'approve', 'locked'] as $mode) {
    $pat->call('PATCH', "/teacher/classes/{$den['id']}", ['join_mode' => $mode]);
    $r = $join($kid, $den);
    same([403, 'family_code'], said($r), "a parent's code ($mode) is refused");
}
same('This code is for a family class. Stay in your school class.', $r['json']['error']['message'], 'in words a child can read');
ok(!isset($r['json']['error']['fields']) && !str_contains($r['text'], 'Den Room'), 'no question about moving, no "yes" to send back, and no name', $r['text']);
$token = SnowDay\Classes\MoveToken::make(new SnowDay\Core\Db(SnowDay\Core\PrivateConfig::load(dirname(__DIR__, 2), '')), (int) $s->user('kid')['id'], $s->idOf($pine), $s->idOf($den));
same([403, 'family_code'], said($join($kid, $den, ['confirm_move' => $token])), 'an old "yes, move me" does not help');
same([$before, [], 200], [$school('kid'), $s->enrollment($den, 'kid'), $kid->call('GET', '/me')['status']], 'the school class is as it was, nothing is stored about the other one, and the child plays on');
same(0, (int) ($s->row("SELECT hits AS n FROM rate_limits WHERE bucket LIKE 'join:%:u{$s->user('kid')['id']}'")['n'] ?? 0), 'and it did not use up a try');
$pat->call('PATCH', "/teacher/classes/{$den['id']}", ['join_mode' => 'open']);
same(['wrong_school' => 0, 'class_full' => 0, 'in_school_class' => 1], $pat->call('GET', "/teacher/classes/{$den['id']}")['json']['turned_away'], 'the parent sees that one child was turned away, and why');

echo "- letting in a request from before\n";
$s->run("INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES (?, ?, 'pending', UTC_TIMESTAMP())", [$s->idOf($den), $s->user('kid')['id']]);
$r = $pat->call('POST', $at($den, 'kid', 'admit'), []);
same([409, 'in_school_class'], said($r), 'the parent cannot let the child in');
ok(str_contains($r['json']['error']['message'], "teacher's class at school"), 'and reads why', $r['json']['error']['message']);
same([$before, 'pending'], [$school('kid'), $s->enrollment($den, 'kid')['status']], 'nothing changed');
same(200, $pat->call('POST', $at($den, 'kid', 'remove'), [])['status'], 'saying no works');
same($before, $school('kid'), 'and changes nothing at school');
// Taken out by the parent once, in a school class since.
$back = $s->person('back');
$join($back, $den);
$pat->call('POST', $at($den, 'back', 'remove'), []);
$s->again($back, 'back');
$join($back, $pine);
$r = $pat->call('POST', $at($den, 'back', 'admit'), []);
same([200, 'active', 'left'], [$r['status'], $s->enrollment($pine, 'back')['status'], $s->enrollment($den, 'back')['status']], 'a former child of the family class is only unblocked, and stays at school');

echo "- moved by a teacher who helps in both\n";
$s->run("INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES (?, ?, 'coteacher', UTC_TIMESTAMP())", [$s->idOf($den), $s->user('tess')['id']]);
same([409, 'in_school_class'], said($tess->call('POST', $at($pine, 'kid', 'move'), ['to_class' => $den['id']])), 'refused too');
same($before, $school('kid'), 'and the child is where they were');
$s->run("DELETE FROM class_staff WHERE class_id = ? AND staff_role = 'coteacher'", [$s->idOf($den)]);

echo "- by a list of names\n";
$many = (int) $s->row('SELECT COUNT(*) AS n FROM users')['n'];
$cards = pasted($pat, "/teacher/classes/{$den['id']}", 'Maya R.');
same([1, $many + 1, true, $before], [count($cards), (int) $s->row('SELECT COUNT(*) AS n FROM users')['n'], $cards['Maya R.']['id'] !== $sid('kid'), $school('kid')], 'the same name on a parent\'s list is a new player, never the child from school');

echo "- the other way round\n";
$free = $s->person('free');
same([200, 'joined'], said($join($free, $den)), 'a child in no class may join a family class');
$r = $join($free, $pine);
same([409, 'confirm_move', 'Den Room', 'Pine Room'], [...said($r), $r['json']['error']['fields']['from'], $r['json']['error']['fields']['to']], 'a school class\'s code asks, as always');
same([200, 'joined'], said($join($free, $pine, ['confirm_move' => $r['json']['error']['fields']['token']])), 'and the child moves to school');
same(['left', 'active'], [$s->enrollment($den, 'free')['status'], $s->enrollment($pine, 'free')['status']], 'out of the family class');
same([403, 'family_code'], said($join($free, $den)), 'from then on they stay');
$loft = $make($pat, 'Loft Room');
$two = $s->person('two');
$join($two, $den);
same([200, 'joined'], said(move($two, $loft['code'])), 'between two family classes nothing has changed');

echo "- the owner changes a role\n";
$s->run("DELETE FROM enrollments WHERE class_id = ? AND user_id = ?", [$s->idOf($den), $s->user('kid')['id']]);        // the parent's "no" from above
$s->run("UPDATE users SET role = 'teacher' WHERE google_sub = 'seed-tc-pat'");
same([409, 'confirm_move'], said($join($kid, $den)), 'a parent who is a teacher now has school classes');
$s->run("UPDATE users SET role = 'parent' WHERE google_sub IN ('seed-tc-pat', 'seed-tc-tess')");
same([409, 'confirm_move'], said($join($kid, $den)), 'a teacher who is a parent now has family classes, so that child may move between them');
$s->run("UPDATE users SET role = 'owner', approval = 'approved' WHERE google_sub = 'seed-tc-tess'");
same([403, 'family_code'], said($join($kid, $den)), "a class of the site's owner is a school class");
$tess = $s->signIn('seed-tc-tess');
$tess->call('POST', "/teacher/classes/{$pine['id']}/archive", []);
$s->again($kid, 'kid');
same([200, 'joined'], said($join($kid, $den)), 'when the school class is over, the child is free');
finish();

<?php
/* A parent's class must not take a child out of a school class (D115): by code, by letting in, by a move or by a list of names. The other
   way round is an ordinary move.   Usage: SNOWDAY_DEV_NAME=<name> php server/tests/classes/family_test.php */
declare(strict_types=1);
require __DIR__ . '/../roster/helpers.php';

// As if the privacy page had its part for classes at home (Agreement::isOpen), so that only the school class speaks here.
$folder = sys_get_temp_dir() . '/snowday-fam-' . bin2hex(random_bytes(6));
mkdir($folder, 0700);
register_shutdown_function(fn () => exec('rm -rf ' . escapeshellarg($folder)));
file_put_contents("$folder/config.php", '<?php return ' . var_export(['home_classes' => true] + (require test_config_path()), true) . ';');
putenv("SNOWDAY_CONFIG=$folder/config.php");
$s = roster_school();
$s->flag('parent_approval', 'on');
$tess = $s->person('tess', 'teacher');
$pat = $s->person('pat', 'parent');
$make = fn (Browser $who, string $name, array $more = []): array => $who->call('POST', '/teacher/classes', $more + ['name' => $name, 'grade' => 2, 'login_mode' => 'both'])['json'];
$pine = $make($tess, 'Pine Room');
$den = $make($pat, 'Den Room');
// In a family class the parent must have agreed (agreement_test.php). Here everybody has, so that only the school class speaks.
$last = (int) $s->row('SELECT COALESCE(MAX(id), 0) AS n FROM parent_agreements')['n'];
register_shutdown_function(fn () => $s->run("DELETE FROM parent_agreements WHERE id > $last"));
$agree = fn (string $parent, string $child) => $s->run('INSERT INTO parent_agreements (parent_no, child_no, policy_version, made_player, agreed_at) VALUES (?, ?, 2, 0, UTC_TIMESTAMP())', [$s->user($parent)['id'], $s->user($child)['id']]);
$join = fn (Browser $b, array $c, array $more = []): array => $b->call('POST', '/me/class/join', ['code' => $c['code']] + $more);
$sid = fn (string $name): string => (string) $s->user($name)['public_id'];
$at = fn (array $c, string $name, string $what): string => "/teacher/classes/{$c['id']}/students/{$sid($name)}/$what";
/** Everything the school class and the child have, to compare. */
$school = fn (string $name): array => [$s->row('SELECT * FROM enrollments WHERE user_id = ? AND class_id = ?', [$s->user($name)['id'], $s->idOf($pine)]), $s->row('SELECT self_grade, frozen_q_math, frozen_q_ela, needs_code, status FROM users WHERE google_sub = ?', ["seed-tc-$name"])];

echo "- with the code\n";
$kid = $s->person('kid');
same([200, 'joined'], said($join($kid, $pine)), 'a child joins the class of a teacher');
$before = $school('kid');
$agree('pat', 'kid');
$agree('tess', 'kid');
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
$agree('pat', 'back');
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
$n = $pat->call('POST', "/teacher/classes/{$den['id']}/roster/paste", ['names' => 'Maya R.', 'dry_run' => true])['json']['students'];
$pat->call('POST', "/teacher/classes/{$den['id']}/roster/paste", ['names' => 'Maya R.', 'students' => $n, 'agreement' => ['version' => 2, 'guardian' => true, 'lines' => [1]]]);
$cards = cards($pat, "/teacher/classes/{$den['id']}");
same([1, $many + 1, true, $before], [count($cards), (int) $s->row('SELECT COUNT(*) AS n FROM users')['n'], $cards['Maya R.']['id'] !== $sid('kid'), $school('kid')], 'the same name on a parent\'s list is a new player, never the child from school');

echo "- the other way round\n";
$free = $s->person('free');
$agree('pat', 'free');
same([200, 'joined'], said($join($free, $den)), 'a child in no class may join a family class');
$r = $join($free, $pine);
same([409, 'confirm_move', 'Den Room', 'Pine Room'], [...said($r), $r['json']['error']['fields']['from'], $r['json']['error']['fields']['to']], 'a school class\'s code asks, as always');
same([200, 'joined'], said($join($free, $pine, ['confirm_move' => $r['json']['error']['fields']['token']])), 'and the child moves to school');
same(['left', 'active'], [$s->enrollment($den, 'free')['status'], $s->enrollment($pine, 'free')['status']], 'out of the family class');
same([403, 'family_code'], said($join($free, $den)), 'from then on they stay');
$loft = $make($pat, 'Loft Room');
$two = $s->person('two');
$agree('pat', 'two');
$join($two, $den);
same([200, 'joined'], said(move($two, $loft['code'])), 'between two family classes nothing has changed');

echo "- no Google in a family class\n";
$google = new PretendGoogle('k1');
file_put_contents("$folder/config.php", '<?php return ' . var_export(['google_client_id' => CLIENT_ID, 'google_keys' => $google->keySet()] + (require $s->config), true) . ';');
putenv("SNOWDAY_CONFIG=$folder/config.php");
$parent = as_pad($pat);
$card = $cards['Maya R.'];
$atHome = new Pad();
same(200, $atHome->signIn($den['code'], 'Maya R.', $card['pictures'])['status'], 'the player at home signs in with pictures');
same(false, $atHome->call('GET', '/me/google-link')['json']['can_ask'], 'and is not offered to add Google');
$once = ['sub' => 'seed-tc-once', 'email' => 'nia@student.school.example', 'hd' => 'student.school.example', 'given_name' => 'Nia', 'family_name' => 'Stone'];
$token = fn (Pad $b, array $who): array => ['credential' => $google->token($b->call('POST', '/auth/nonce', [])['json']['nonce'], $who)];
$atSchool = new Pad();
same(200, $atSchool->call('POST', '/auth/google', $token($atSchool, $once))['status'], 'a school\'s Google account has signed in once');
$link = "/teacher/classes/{$den['id']}/students/$card[id]/google-link";
same([[403, 'family_class'], [403, 'family_class']], [said($atHome->call('POST', '/me/google-link', $token($atHome, $once))), said($parent->call('POST', $link, $token($parent, $once)))], 'neither the child nor the parent can add it');
$cardId = (int) $s->row('SELECT id FROM users WHERE public_id = ?', [$card['id']])['id'];
$s->run("INSERT INTO google_links (user_id, public_id, state, started, google_sub, email_hmac, google_account, asked_at, expires_at) VALUES (?, 'famlinkaaaaa', 'pending', 'child', 'seed-tc-once', ?, 'student', UTC_TIMESTAMP(), '2099-01-01')", [$cardId, random_bytes(32)]);
same([403, 'family_class'], said($parent->call('POST', "$link/famlinkaaaaa/approve", ['confirm' => true])), 'nor say yes to a request from before');
same([1, null], [(int) $s->row("SELECT COUNT(*) AS n FROM users WHERE google_sub = 'seed-tc-once'")['n'], $s->row('SELECT google_sub FROM users WHERE id = ?', [$cardId])['google_sub']], 'the school\'s player is there, and the one at home has no Google');
same(200, $parent->call('POST', "$link/famlinkaaaaa/refuse", [])['status'], 'saying no works');

echo "- the owner changes a role\n";
$s->run("DELETE FROM enrollments WHERE class_id = ? AND user_id = ?", [$s->idOf($den), $s->user('kid')['id']]);        // the parent's "no" from above
$s->person('boss', 'owner', ['approval' => 'approved']);
$boss = $s->signIn('seed-tc-boss');
$s->run('UPDATE sessions SET elevated_until = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 10 MINUTE) WHERE user_id = ?', [$s->user('boss')['id']]);
$role = fn (string $who, string $to): array => $boss->call('PATCH', "/owner/users/{$sid($who)}", ['role' => $to]);
$r = $role('tess', 'parent');
same([[409, 'role_needs_no_classes'], 'teacher', 200], [said($r), $s->user('tess')['role'], $kid->call('GET', '/me')['status']], 'a teacher with a class cannot be made a parent, and the children play on');
ok(str_contains($r['json']['error']['message'], 'delete their classes first'), 'the owner reads why, and what to do', $r['json']['error']['message']);
same([[409, 'role_needs_no_classes'], 'parent'], [said($role('pat', 'teacher')), $s->user('pat')['role']], 'nor a parent with a class a teacher');
$new = $s->person('new', 'teacher');
$elm = $make($new, 'Elm Room');
same([409, 'role_needs_no_classes'], said($role('new', 'parent')), 'an empty class counts too: its code may be on a board');
$new->call('POST', "/teacher/classes/{$elm['id']}/archive", []);
same([409, 'role_needs_no_classes'], said($role('new', 'parent')), 'and an archived one: its children can come back');
$new->call('DELETE', "/teacher/classes/{$elm['id']}", ['confirm' => 'Elm Room']);
same([200, 'parent'], [$role('new', 'parent')['status'], $s->user('new')['role']], 'without a class it goes');
same([200, 'teacher'], [$role('new', 'teacher')['status'], $s->user('new')['role']], 'in both directions');
// Whatever writes the role: the classes stay what they are.
$s->run("UPDATE users SET role = 'teacher' WHERE google_sub = 'seed-tc-pat'");
same([403, 'family_code'], said($join($kid, $den)), 'the class a parent made is a family class, whatever its owner is called now');
$s->run("UPDATE users SET role = 'parent' WHERE google_sub IN ('seed-tc-pat', 'seed-tc-tess')");
same([[403, 'family_code'], 200], [said($join($kid, $den)), $kid->call('GET', '/me')['status']], 'and the class a teacher made is a school class: the child stays, and plays');
$s->run("UPDATE users SET role = 'teacher' WHERE google_sub = 'seed-tc-tess'");
$tess = $s->signIn('seed-tc-tess');
$tess->call('POST', "/teacher/classes/{$pine['id']}/archive", []);
$s->again($kid, 'kid');
$agree('pat', 'kid');
same([200, 'joined'], said($join($kid, $den)), 'when the school class is over, the child is free');
finish();

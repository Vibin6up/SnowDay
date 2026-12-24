<?php
/* PLAT-80 security review 2 (head 64fda77), adapted from review 1: the guard (9fac7ab), every door.
   Usage: SD_CLONE=<checkout> SNOWDAY_DEV_NAME=<name> php guard_doors.php      (needs dev.py up + seed for <name>)
   "ok"/"FAIL" = what a safe system must do; "note" = a fact that was looked at and written down. Made-up names only. */
declare(strict_types=1);
$clone = getenv('SD_CLONE') ?: exit("SD_CLONE=<checkout> is needed\n");
require "$clone/server/tests/auth/helpers.php";
$google = new PretendGoogle('k1');
$dir = sys_get_temp_dir() . '/sd-rev-guard-' . bin2hex(random_bytes(4));
mkdir($dir, 0700);
register_shutdown_function(fn () => exec('rm -rf ' . escapeshellarg($dir)));
file_put_contents("$dir/config.php", '<?php return ' . var_export(['google_client_id' => CLIENT_ID, 'google_keys' => $google->keySet(), 'owner_email' => 'boss@example.test', 'home_classes' => true] + require test_config_path(), true) . ';');
putenv("SNOWDAY_CONFIG=$dir/config.php");
require "$clone/server/tests/roster/helpers.php";

function note(string $what, mixed $got = null): void
{
    echo 'note  ' . $what . ($got === null ? '' : '   ' . json_encode($got)) . "\n";
}

$s = roster_school(2);
$wipe = function () use ($s): void {
    $s->admin->exec("DELETE FROM users WHERE google_sub LIKE 'test-link-%'");
    $s->admin->exec("DELETE FROM app_kv WHERE k LIKE 'nonce.%'");
    $s->admin->exec("DELETE FROM rate_limits WHERE bucket LIKE 'auth_google%' OR bucket LIKE 'join:%'");
};
$wipe();
$last = (int) $s->row('SELECT COALESCE(MAX(id), 0) AS n FROM parent_agreements')['n'];
register_shutdown_function(function () use ($s, $wipe, $last): void { $wipe(); $s->run("DELETE FROM parent_agreements WHERE id > $last"); });
$s->flag('parent_approval', 'on');
$tick = ['version' => 2, 'guardian' => true];
$make = fn (Browser $who, string $name, array $more = []): array => $who->call('POST', '/teacher/classes', $more + ['name' => $name, 'grade' => 2, 'login_mode' => 'both'])['json'];
$join = fn (Browser $b, array $c, array $more = []): array => $b->call('POST', '/me/class/join', ['code' => $c['code']] + $more);
$sid = fn (string $name): string => (string) $s->user($name)['public_id'];
$at = fn (array $c, string $name, string $what = ''): string => "/teacher/classes/{$c['id']}/students/{$sid($name)}" . ($what === '' ? '' : "/$what");
$agree = fn (string $parent, string $child) => $s->run('INSERT INTO parent_agreements (parent_no, child_no, policy_version, agreed_at) VALUES (?, ?, 2, UTC_TIMESTAMP())', [$s->user($parent)['id'], $s->user($child)['id']]);
$inSchool = fn (string $name, array $class): bool => ($s->enrollment($class, $name)['status'] ?? '') === 'active' && $s->live($name) === 1;

$tess = $s->person('tess', 'teacher', ['display_name' => 'Tess T.']);
$pat = $s->person('pat', 'parent', ['display_name' => 'Pat H.']);
$pine = $make($tess, 'Pine Room');
$den = $make($pat, 'Den Room');

echo "== 1. code, look, admit, move: a child in a school class\n";
$kid = $s->person('kid', 'student', ['display_name' => 'Kim L.']);
same([200, 'joined'], said($join($kid, $pine)), 'the child is in the school class');
$r = $kid->call('POST', '/me/class/look', ['code' => $den['code']]);
note('POST /me/class/look with the parent\'s code, as a school-class child, answers', [$r['status'], $r['json']]);
foreach (['open', 'approve', 'locked'] as $mode) {
    $pat->call('PATCH', "/teacher/classes/{$den['id']}", ['join_mode' => $mode]);
    same([403, 'family_code'], said($join($kid, $den)), "code refused ($mode), no agreement");
}
$agree('pat', 'kid');
same([403, 'family_code'], said($join($kid, $den)), 'code refused with an agreement by that parent too');
$pat->call('PATCH', "/teacher/classes/{$den['id']}", ['join_mode' => 'open']);
ok($inSchool('kid', $pine) && $s->enrollment($den, 'kid') === [], 'still at school, no row in the family class');
// what the parent can read about the refused child
$all = json_encode([$pat->call('GET', "/teacher/classes/{$den['id']}")['json'], $pat->call('GET', "/teacher/classes/{$den['id']}/students?status=all")['json'], $pat->call('GET', "/teacher/classes/{$den['id']}/agreements")['json'],
    $pat->call('GET', "/teacher/classes/{$den['id']}/google-links")['json'], $pat->call('GET', "/teacher/classes/{$den['id']}/live")['json'], $pat->call('GET', "/teacher/classes/{$den['id']}/roster")['json']]);
ok(!str_contains($all, 'Kim L.') && !str_contains($all, $sid('kid')) && !str_contains($all, 'Pine Room'), 'no call of the parent names the child, the child\'s id or the school class', $all);
note('the parent\'s class page says', $pat->call('GET', "/teacher/classes/{$den['id']}")['json']['turned_away']);
foreach (['', 'admit', 'remove', 'move', 'agreement', 'roster/reset', 'google-link'] as $what) {
    $m = $what === '' ? 'PATCH' : 'POST';
    $got[] = $pat->call($m, $at($den, 'kid', $what), $what === 'agreement' ? $tick : ($what === 'move' ? ['to_class' => $den['id']] : ($what === '' ? ['display_name' => 'Zed'] : ($what === 'google-link' ? ['credential' => 'x'] : []))))['status'];
}
same([404, 404, 404, 404, 404, 404, 404], $got, 'every per-child call of the parent on the school child: 404');
$got = [];
foreach (['', 'settings'] as $what) {
    $got[] = $pat->call('GET', "/teacher/classes/{$pine['id']}" . ($what ? "/$what" : ''))['status'];
}
$got[] = $pat->call('POST', "/teacher/classes/{$pine['id']}/students/{$sid('kid')}/move", ['to_class' => $den['id']])['status'];
same([404, 404, 404], $got, 'the parent cannot open the school class or move out of it');

echo "== 2. a parent who helps in the school class (rows put into class_staff by hand: there is no call that makes them)\n";
foreach (['coteacher', 'viewer'] as $as) {
    $s->run("INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES (?, ?, ?, UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE staff_role = ?", [$s->idOf($pine), $s->user('pat')['id'], $as, $as]);
    $r = $pat->call('POST', "/teacher/classes/{$pine['id']}/students/{$sid('kid')}/move", ['to_class' => $den['id']]);
    ok(in_array($r['status'], [403, 409], true) && $inSchool('kid', $pine), "as $as: move school -> own family class refused", said($r));
    note("  answered", said($r));
}
$s->run("DELETE FROM class_staff WHERE class_id = ? AND staff_role <> 'owner'", [$s->idOf($pine)]);
// the teacher helps in the family class and moves
$s->run("INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES (?, ?, 'coteacher', UTC_TIMESTAMP())", [$s->idOf($den), $s->user('tess')['id']]);
same([409, 'in_school_class'], said($tess->call('POST', "/teacher/classes/{$pine['id']}/students/{$sid('kid')}/move", ['to_class' => $den['id']])), 'the teacher as co-teacher of the family class cannot move the child there');
$s->run("DELETE FROM class_staff WHERE class_id = ? AND staff_role <> 'owner'", [$s->idOf($den)]);
note('calls that write class_staff besides "create"', trim((string) shell_exec('grep -rn "INTO class_staff\|class_invites" ' . escapeshellarg("$clone/server/src") . ' | grep -v "^.*://" | cut -c1-160')));

echo "== 3. a request from before the school class; a request made at school\n";
$ann = $s->person('ann', 'student', ['display_name' => 'Ann B.']);
same([202, 'waiting'], said($join($ann, $den)), 'a child in no class asks the family class and waits (no agreement)');
note('what the waiting row holds', $s->row('SELECT * FROM enrollments WHERE user_id = ?', [$s->user('ann')['id']]));
note('and the account', $s->row('SELECT role, needs_code, self_grade, grade_locked_at, frozen_q_math, status FROM users WHERE id = ?', [$s->user('ann')['id']]));
note('the parent reads about the waiting child', array_values(array_filter($pat->call('GET', "/teacher/classes/{$den['id']}/students?status=all")['json']['students'], fn ($x) => $x['display_name'] === 'Ann B.')));
foreach ([['GET', 'settings', null], ['PATCH', '', ['display_name' => 'Zed Q']], ['POST', 'roster/reset', []], ['PATCH', 'settings', ['settings' => ['q_grade_math' => 1]]]] as [$m, $what, $body]) {
    $r = $pat->call($m, $at($den, 'ann', $what), $body);
    note("  $m " . ($what ?: '(student)') . ' on the waiting child', [$r['status'], $r['json']['error']['code'] ?? array_keys((array) $r['json'])]);
}
same([200, 'joined'], said($join($ann, $pine)), 'then she joins the school class');
same([], $s->enrollment($den, 'ann'), 'and the request in the family class is gone');
$pat->call('POST', $at($den, 'ann', 'agreement'), $tick);
same(404, $pat->call('POST', $at($den, 'ann', 'admit'), [])['status'], 'the parent cannot let her in afterwards');

echo "== 4. the school class ends for the child: removed, archived, restored\n";
$bob = $s->person('bob', 'student', ['display_name' => 'Bob C.']);
$join($bob, $pine);
$tess->call('POST', $at($pine, 'bob', 'remove'), []);
$s->again($bob, 'bob');
$r = $join($bob, $den);
note('a child the teacher took out types the parent\'s code', said($r));
$cy = $s->person('cy', 'student', ['display_name' => 'Cy D.']);
$oak = $make($tess, 'Oak Room');
$join($cy, $oak);
$agree('pat', 'cy');
$tess->call('POST', "/teacher/classes/{$oak['id']}/archive", []);
$s->again($cy, 'cy');
same([200, 'joined'], said($join($cy, $den)), 'school class archived: the child (agreed for) joins the family class');
$tess->call('POST', "/teacher/classes/{$oak['id']}/restore", []);
note('after the teacher restores the school class, the child is in', [$s->enrollment($oak, 'cy')['status'] ?? null, $s->enrollment($den, 'cy')['status'] ?? null]);
// family class archived and restored while the child went to school
$di = $s->person('di', 'student', ['display_name' => 'Di E.']);
$agree('pat', 'di');
$join($di, $den);
$pat->call('POST', "/teacher/classes/{$den['id']}/archive", []);
$s->again($di, 'di');
$join($di, $pine);
$pat->call('POST', "/teacher/classes/{$den['id']}/restore", []);
$den = $pat->call('GET', "/teacher/classes/{$den['id']}")['json'];
ok($inSchool('di', $pine), 'restoring the family class does not pull a child back out of school', [$s->enrollment($pine, 'di'), $s->enrollment($den, 'di')]);

echo "== 5. what is a school class? roles that change with children inside\n";
$eve = $s->person('eve', 'student', ['display_name' => 'Eve F.']);
$join($eve, $pine);
$s->run("UPDATE users SET role = 'parent' WHERE google_sub = 'seed-tc-tess'");
$r = $eve->call('GET', '/me');
note('teacher turned into a parent: a child of her class asks GET /me', $r['status']);
$r = move($eve, $den['code']);
note('  and types the other parent\'s code (after signing in again if needed)', said($r));
$tess2 = $s->signIn('seed-tc-tess');
$l = $tess2->call('GET', "/teacher/classes/{$pine['id']}/agreements")['json'];
note('  the ex-teacher\'s page: needed/can_agree and children waiting', [$l['needed'], $l['can_agree'], count($l['students'])]);
$r = $tess2->call('POST', $at($pine, 'eve', 'agreement'), $tick);
note('  the ex-teacher ticks "I am the parent or legal guardian" for a school child', [$r['status'], $r['json']['error']['code'] ?? 'agreed']);
$had = (int) $s->row('SELECT COUNT(*) AS n FROM users WHERE id = ?', [$s->user('eve')['id']])['n'];
$eveId = (int) $s->user('eve')['id'];
$r = $tess2->call('DELETE', $at($pine, 'eve', 'agreement'), ['confirm' => 'Eve F.']);
note('  and takes it back', [$r['status'], $r['json']]);
note('  the school child\'s account exists before/after', [$had, (int) $s->row('SELECT COUNT(*) AS n FROM users WHERE id = ?', [$eveId])['n']]);
$s->run("UPDATE users SET role = 'teacher' WHERE google_sub = 'seed-tc-tess'");
// parent turned teacher: the family class becomes a school class
$s->run("UPDATE users SET role = 'teacher' WHERE google_sub = 'seed-tc-pat'");
$fay = $s->person('fay', 'student', ['display_name' => 'Fay G.']);
$join($fay, $pine);
$r = move($fay, $den['code']);
note('parent turned into a teacher: a school child moves into the former family class', said($r));
$s->run("UPDATE users SET role = 'parent' WHERE google_sub = 'seed-tc-pat'");
note('  and when the role is put back the child is in', [$s->enrollment($den, 'fay')['status'] ?? null, 'session', $fay->call('GET', '/me')['status']]);
// through the owner's own call: is a role change with classes refused?
$s->run("UPDATE users SET role = 'owner', approval = 'approved' WHERE google_sub = 'seed-tc-tess'");
$boss = $s->signIn('seed-tc-tess');
$s->run('UPDATE sessions SET elevated_until = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 10 MINUTE) WHERE user_id = ?', [$s->user('tess')['id']]);
$gus = $s->person('gus', 'teacher', ['display_name' => 'Gus T.']);
$elm = $make($gus, 'Elm Room');
$hal = $s->person('hal', 'student', ['display_name' => 'Hal I.']);
$join($hal, $elm);
$r = $boss->call('PATCH', "/owner/users/{$sid('gus')}", ['role' => 'parent']);
note('owner PATCH role teacher -> parent, for a teacher with a class of children', [$r['status'], $r['json']['error']['code'] ?? $r['json']['account']['role'] ?? null]);
note('  the child of that class now gets', $hal->call('GET', '/me')['status']);
$r = $boss->call('PATCH', "/owner/users/{$sid('pat')}", ['role' => 'teacher']);
note('owner PATCH role parent -> teacher, for a parent with a class', [$r['status'], $r['json']['error']['code'] ?? $r['json']['account']['role'] ?? null]);
$s->run("UPDATE users SET role = 'parent' WHERE google_sub = 'seed-tc-pat'");
$s->run("UPDATE users SET role = 'teacher' WHERE google_sub IN ('seed-tc-tess', 'seed-tc-gus')");
$tess = $s->signIn('seed-tc-tess');
$pat = $s->signIn('seed-tc-pat');

echo "== 6. the duplicate: a pasted name like the real child's\n";
$real = $s->person('real', 'student', ['display_name' => 'Maya R.']);
$join($real, $pine);
$s->run('UPDATE wallets SET balance = 55 WHERE user_id = ?', [$s->user('real')['id']]);
$n = $pat->call('POST', "/teacher/classes/{$den['id']}/roster/paste", ['names' => 'Maya R.', 'dry_run' => true])['json']['students'];
$r = $pat->call('POST', "/teacher/classes/{$den['id']}/roster/paste", ['names' => 'Maya R.', 'students' => $n, 'agreement' => $tick + ['lines' => [1]]]);
same(201, $r['status'], 'the parent pastes the same name (with a tick)');
$dupPublic = $r['json']['students'][0]['id'];
$dup = $s->row('SELECT * FROM users WHERE public_id = ?', [$dupPublic]);
ok((int) $dup['id'] !== (int) $s->user('real')['id'] && $dup['google_sub'] === null && (int) ($s->row('SELECT balance FROM wallets WHERE user_id = ?', [$dup['id']])['balance'] ?? 0) === 0, 'a separate, empty player: no Google id, no coins');
$cards = cards($pat, "/teacher/classes/{$den['id']}");
$home = new Pad('203.0.113.9');
same(200, $home->signIn($den['code'], 'Maya R.', $cards['Maya R.']['pictures'])['status'], 'the duplicate signs in at home with its card');
$token = fn (Browser|Pad $b, array $who) => $google->token($b->call('POST', '/auth/nonce', [])['json']['nonce'], $who);
// (a) the real child's Google account, which has a player in use at school
$realG = ['sub' => 'seed-tc-real', 'email' => 'maya@student.school.example', 'hd' => 'student.school.example', 'given_name' => 'Maya', 'family_name' => 'Rivera'];
$r = $home->call('POST', '/me/google-link', ['credential' => $token($home, $realG)]);
note('(a) duplicate asks to add the real child\'s Google account (player in use at school)', [$r['status'], $r['json']['error']['code'] ?? $r['json']['state'] ?? null, $r['json']['error']['fields'] ?? null]);
same('seed-tc-real', $s->row('SELECT google_sub FROM users WHERE id = ?', [$s->user('real')['id']])['google_sub'], '    the real child keeps the Google account');
// (b) a school Google account that signed in once but joined no class yet (an empty player)
$newG = ['sub' => 'test-link-fresh', 'email' => 'nia@student.school.example', 'hd' => 'student.school.example', 'given_name' => 'Nia', 'family_name' => 'Stone'];
$fresh = new Pad('198.51.100.7');
$r = $fresh->call('POST', '/auth/google', ['credential' => $token($fresh, $newG)]);
note('(b) a school Google account signs in for the first time (no class yet)', [$r['status'], $r['json']['me']['user']['role'] ?? $r['json']['state'] ?? $r['json']['error']['code'] ?? null]);
$freshId = (int) ($s->row("SELECT id FROM users WHERE google_sub = 'test-link-fresh'")['id'] ?? 0);
$r = $home->call('POST', '/me/google-link', ['credential' => $token($home, $newG)]);
note('    the duplicate asks to add that account', [$r['status'], $r['json']['state'] ?? $r['json']['error']['code'] ?? null, $r['json']['own_player'] ?? null]);
$req = $pat->call('GET', "/teacher/classes/{$den['id']}/google-links")['json']['students'] ?? [];
$req = array_values(array_filter($req, fn ($x) => $x['id'] === $dupPublic))[0]['request'] ?? null;
note('    the parent sees the request', $req);
if ($req !== null) {
    $r = $pat->call('POST', "/teacher/classes/{$den['id']}/students/$dupPublic/google-link/{$req['id']}/approve", ['confirm' => true]);
    note('    the parent says yes (confirm: remove the empty player)', [$r['status'], $r['json']]);
    $now = $s->row('SELECT auth_type, google_sub, hd FROM users WHERE id = ?', [$dup['id']]);
    note('    the duplicate now', $now);
    note('    the school account\'s own (empty) player still exists', (int) $s->row('SELECT COUNT(*) AS n FROM users WHERE id = ?', [$freshId])['n']);
    $p = new Pad('198.51.100.7');
    $r = $p->call('POST', '/auth/google', ['credential' => $token($p, $newG)]);
    $me = $r['json']['me']['user']['id'] ?? null;
    note('    at school the child signs in with Google and is', [$r['status'], $me === $dupPublic ? 'THE FAMILY-CLASS PLAYER' : $me, 'class' => $r['json']['me']['class']['name'] ?? ($r['json']['me']['user']['class']['name'] ?? null)]);
    $r = $p->call('POST', '/me/class/join', ['code' => $pine['code']]);
    note('    and types the teacher\'s code', [$r['status'], $r['json']['error']['code'] ?? $r['json']['state'] ?? null, $r['json']['error']['fields']['from'] ?? null]);
}
// (c) a Google account that has no player at all, while the school has a picture child of that name
$third = ['sub' => 'test-link-none', 'email' => 'omar@student.school.example', 'hd' => 'student.school.example', 'given_name' => 'Omar', 'family_name' => 'Reed'];
$tcards = pasted($tess, "/teacher/classes/{$pine['id']}", 'Omar Reed');
$n = $pat->call('POST', "/teacher/classes/{$den['id']}/roster/paste", ['names' => 'Omar Reed', 'dry_run' => true])['json']['students'];
$r = $pat->call('POST', "/teacher/classes/{$den['id']}/roster/paste", ['names' => 'Omar Reed', 'students' => $n, 'agreement' => $tick + ['lines' => [1]]]);
$dup2 = $r['json']['students'][0]['id'] ?? null;
$r = $pat->call('POST', "/teacher/classes/{$den['id']}/students/$dup2/google-link", ['credential' => $token($pat, $third)]);
note('(c) the parent starts "add Google" for a second duplicate with a school Google account that has no player', [$r['status'], $r['json']['state'] ?? $r['json']['error']['code'] ?? null, $r['json']['request']['google_account'] ?? null]);
if (isset($r['json']['request']['id'])) {
    $r = $pat->call('POST', "/teacher/classes/{$den['id']}/students/$dup2/google-link/{$r['json']['request']['id']}/approve", []);
    note('    and says yes', [$r['status'], $r['json']['google'] ?? $r['json']['error']['code'] ?? null]);
    $schoolOmar = $tcards['Omar R.']['id'];
    $r = $tess->call('POST', "/teacher/classes/{$pine['id']}/students/$schoolOmar/google-link", ['credential' => $token($tess, $third)]);
    note('    the teacher then tries to add the same Google account to the school\'s picture child', [$r['status'], $r['json']['error']['code'] ?? $r['json']['state'] ?? null]);
}

echo "== 7. races: the join against a role change, and against leaving the school class\n";
$s->run("DELETE FROM rate_limits WHERE bucket LIKE 'join:%' OR bucket LIKE 'class_move:%'");
$bad = 0;
for ($i = 0; $i < 12; $i++) {
    $name = "r$i";
    $b = $s->person($name, 'student', ['display_name' => 'Race R.']);
    $join($b, $pine);
    $agree('pat', $name);
    // the parent is a teacher for an instant (as an owner's click would make them), the child joins at the same moment
    $s->run("UPDATE users SET role = 'teacher' WHERE google_sub = 'seed-tc-pat'");
    $ask = $join($b, $den);
    $tok = $ask['json']['error']['fields']['token'] ?? '';
    $s->run("UPDATE users SET role = 'parent' WHERE google_sub = 'seed-tc-pat'");
    $r = $join($b, $den, ['confirm_move' => $tok]);
    $bad += (int) !($r['status'] === 403 && $inSchool($name, $pine));
}
same(0, $bad, 'a "yes, move me" got while the parent was a teacher is worth nothing once they are a parent again (12 tries)');
$moved = 0;
for ($i = 0; $i < 10; $i++) {
    $name = "q$i";
    $b = $s->person($name, 'student', ['display_name' => 'Quin Q.']);
    $join($b, $pine);
    $agree('pat', $name);
    // at the same moment: the teacher takes the child out, the child types the parent's code
    $out = $s->together([[$tess, 'POST', $at($pine, $name, 'remove'), []], [$b, 'POST', '/me/class/join', ['code' => $den['code']]], [$b, 'POST', '/me/class/join', ['code' => $den['code']]]]);
    $st = [$s->enrollment($pine, $name)['status'] ?? null, $s->enrollment($den, $name)['status'] ?? null];
    $moved += (int) ($st[1] === 'active');
    if ($st[0] === 'active' && $st[1] === 'active') {
        ok(false, 'in two classes at once', $st);
    }
}
note("teacher removes / child types the parent's code at the same moment, 10 times: in the family class afterwards", $moved);
$live = (int) $s->row("SELECT COUNT(*) AS n FROM (SELECT user_id FROM enrollments WHERE status = 'active' GROUP BY user_id HAVING COUNT(*) > 1) x")['n'];
same(0, $live, 'nobody is in two classes');
finish();

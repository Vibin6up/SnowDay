<?php
/* PLAT-80 security review 2 (head 64fda77): the new rules, attacked. A class is a family class or a school class for good; no role change
   while there is a class; the step is closed on the server; a take-back deletes only a player it made; no Google links in family classes.
   Usage: SD_CLONE=<checkout> SNOWDAY_DEV_NAME=<name> php recheck.php      (needs dev.py up + seed for <name>)
   "ok"/"FAIL" = what a safe system must do; "note" = a fact that was looked at and written down. Made-up names only. */
declare(strict_types=1);
$clone = getenv('SD_CLONE') ?: exit("SD_CLONE=<checkout> is needed\n");
require "$clone/server/tests/auth/helpers.php";
$google = new PretendGoogle('k1');
$dir = sys_get_temp_dir() . '/sd-rev-re-' . bin2hex(random_bytes(4));
mkdir($dir, 0700);
register_shutdown_function(fn () => exec('rm -rf ' . escapeshellarg($dir)));
$base = ['google_client_id' => CLIENT_ID, 'google_keys' => $google->keySet()] + require test_config_path();
// open.php: as the builder's tests open the step on a local copy. closed.php: what every real site has today.
file_put_contents("$dir/open.php", '<?php return ' . var_export(['home_classes' => true] + $base, true) . ';');
file_put_contents("$dir/closed.php", '<?php return ' . var_export(array_diff_key($base, ['home_classes' => 1]), true) . ';');
file_put_contents("$dir/staging.php", '<?php return ' . var_export(['home_classes' => true, 'env' => 'staging', 'cookie' => ['secure' => true] + ($base['cookie'] ?? []), 'origins' => ['https://staging.example.test']] + $base, true) . ';');
putenv("SNOWDAY_CONFIG=$dir/open.php");
require "$clone/server/tests/roster/helpers.php";

function note(string $what, mixed $got = null): void
{
    echo 'note  ' . $what . ($got === null ? '' : '   ' . json_encode($got)) . "\n";
}

$s = roster_school(2);
$last = (int) $s->row('SELECT COALESCE(MAX(id), 0) AS n FROM parent_agreements')['n'];
register_shutdown_function(function () use ($s, $last): void {
    $s->run("DELETE FROM users WHERE auth_type = 'roster' AND id IN (SELECT child_no FROM parent_agreements WHERE id > $last)");
    $s->run("DELETE FROM parent_agreements WHERE id > $last");
});
$s->flag('parent_approval', 'on');
$tick = ['version' => 2, 'guardian' => true];
$make = fn (Browser $who, string $name, array $more = []): array => $who->call('POST', '/teacher/classes', $more + ['name' => $name, 'grade' => 2, 'login_mode' => 'both'])['json'];
$join = fn (Browser $b, array $c, array $more = []): array => $b->call('POST', '/me/class/join', ['code' => $c['code']] + $more);
$sid = fn (string $name): string => (string) $s->user($name)['public_id'];
$uid = fn (string $name): int => (int) $s->user($name)['id'];
$at = fn (array $c, string $name, string $what = ''): string => "/teacher/classes/{$c['id']}/students/{$sid($name)}" . ($what === '' ? '' : "/$what");
$agreeSql = fn (string $parent, string $child, int $version = 2, int $made = 0) => $s->run('INSERT INTO parent_agreements (parent_no, child_no, policy_version, made_player, agreed_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP())', [$uid($parent), $uid($child), $version, $made]);
$family = fn (array $c): bool => (int) $s->admin->query('SELECT COUNT(*) FROM family_classes WHERE class_id = ' . $s->idOf($c))->fetchColumn() === 1;
/** One call in a process of its own, with another config: the server as it is on a real site (closed), or on staging. */
$with = function (string $config, Browser $b, string $method, string $path, array $body = []) use ($clone, $dir): array {
    $code = 'require ' . var_export("$clone/server/tests/roster/helpers.php", true) . '; [$c, $t] = json_decode($argv[1], true); $p = new Pad(); [$p->cookies, $p->csrf] = [$c, $t];'
        . ' echo json_encode(array_intersect_key($p->call($argv[2], $argv[3], json_decode($argv[4], true)), ["status" => 1, "json" => 1]));';
    exec('SNOWDAY_CONFIG=' . escapeshellarg("$dir/$config.php") . ' ' . implode(' ', array_map(escapeshellarg(...), [PHP_BINARY, '-r', $code, '--', json_encode([$b->cookies, $b->csrf]), $method, $path, json_encode($body)])), $out);
    return json_decode(implode('', $out), true) ?? ['status' => 0, 'json' => $out];
};
/** The site owner, for the calls of the owner page. */
$s->person('boss', 'teacher', ['display_name' => 'Boss O.']);
$s->run("UPDATE users SET role = 'owner', approval = 'approved' WHERE google_sub = 'seed-tc-boss'");
$boss = $s->signIn('seed-tc-boss');
$s->run('UPDATE sessions SET elevated_until = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 30 MINUTE) WHERE user_id = ?', [$uid('boss')]);
$role = fn (string $who, string $to): array => said($boss->call('PATCH', "/owner/users/{$sid($who)}", ['role' => $to])) + [2 => $s->user($who)['role']];

$tess = $s->person('tess', 'teacher', ['display_name' => 'Tess T.']);
$pat = $s->person('pat', 'parent', ['display_name' => 'Pat H.']);
$pine = $make($tess, 'Pine Room');
$den = $make($pat, 'Den Room');

echo "== 1. closed on the server (the config of a real site; \"parents can be approved\" is on)\n";
$l = $with('closed', $pat, 'GET', "/teacher/classes/{$den['id']}/agreements")['json'];
same([true, false, false, 2], [$l['needed'], $l['open'], $l['can_add'], $l['version']], 'the page is told: needed, not open, nobody can be added, version 2');
$ann = $s->person('ann', 'student', ['display_name' => 'Ann B.']);
same([403, 'joining_locked'], said($with('closed', $ann, 'POST', '/me/class/join', ['code' => $den['code']])), 'a child in no class types the code: refused');
same([], $s->enrollment($den, 'ann'), '  and no row is stored');
$s->run("INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES (?, ?, 'pending', UTC_TIMESTAMP())", [$s->idOf($den), $uid('ann')]);
foreach ([2, 1, 3] as $v) {
    same([409, 'home_closed'], said($with('closed', $pat, 'POST', $at($den, 'ann', 'agreement'), ['version' => $v, 'guardian' => true])), "agreement, version $v, for a child who waits (row put in by hand): refused");
}
same([409, 'home_closed'], said($with('closed', $pat, 'POST', $at($den, 'ann', 'admit'))), 'letting in: refused');
same([409, 'home_closed'], said($with('closed', $pat, 'POST', "/teacher/classes/{$den['id']}/roster/paste", ['names' => 'Ivy Fox', 'students' => 0, 'agreement' => $tick + ['lines' => [1]]])), 'a name with a tick: refused');
note('"home_classes" in a config counts only when env is local (Agreement::isOpen, read in the code; a site that is not a developer\'s copy refuses this helper at its origin check)');
// rows as an older build, or somebody at the database, could have left them
foreach ([1 => 'version 1 (the pilot page)', 2 => 'version 2'] as $v => $what) {
    $agreeSql('pat', 'ann', $v);
    same([[409, 'home_closed'], [403, 'joining_locked']], [said($with('closed', $pat, 'POST', $at($den, 'ann', 'admit'))), said($with('closed', $ann, 'POST', '/me/class/join', ['code' => $den['code']]))], "an agreement row of $what in the table: still nobody is let in, and the code is refused");
    $s->run('DELETE FROM parent_agreements WHERE parent_no = ? AND child_no = ?', [$uid('pat'), $uid('ann')]);
}
same(0, (int) $s->row("SELECT COUNT(*) AS n FROM parent_agreements WHERE id > $last")['n'], 'nothing was recorded while closed');
// open (a developer's copy): the versions
same([409, 'policy_changed'], said($pat->call('POST', $at($den, 'ann', 'agreement'), ['version' => 1, 'guardian' => true])), 'open: version 1 is not taken');
same([409, 'policy_changed'], said($pat->call('POST', $at($den, 'ann', 'agreement'), ['version' => 3, 'guardian' => true])), 'open: nor a version that does not exist yet');
$agreeSql('pat', 'ann', 1);
$r = $pat->call('POST', $at($den, 'ann', 'admit'), []);
same([409, 'agreement_needed'], said($r), 'open: a version 1 row lets nobody in');
$r['status'] === 409 || note('  it said', $r['json']);
$s->run('DELETE FROM parent_agreements WHERE parent_no = ? AND child_no = ?', [$uid('pat'), $uid('ann')]);
$s->run('DELETE FROM enrollments WHERE user_id = ?', [$uid('ann')]);

echo "== 2. classes from before migration 0011: its own statement, run again for classes put in by hand\n";
$backfill = "INSERT IGNORE INTO family_classes (class_id, made_at) SELECT c.id, c.created_at FROM classes c JOIN users u ON u.id = c.owner_user_id WHERE u.role = 'parent' AND c.id = ?";
// (a) a teacher whom the owner had made a parent on the old build, with her class of children
$gus = $s->person('gus', 'teacher', ['display_name' => 'Gus T.']);
$elm = $make($gus, 'Elm Room');
$hal = $s->person('hal', 'student', ['display_name' => 'Hal I.']);
$join($hal, $elm);
$s->run("UPDATE users SET role = 'parent' WHERE google_sub = 'seed-tc-gus'");      // as the old owner page allowed
$s->run($backfill, [$s->idOf($elm)]);
note('(a) a school class whose owner was a parent on the day of the migration: family class?', $family($elm));
note('    its child: GET /me, and a new sign-in', [$hal->call('GET', '/me')['status'], said((new Browser($s->sites[0] . '/api/v1'))->call('POST', '/auth/test', ['google_id' => 'seed-tc-hal']))]);
$gus2 = $s->signIn('seed-tc-gus');
note('    the owner of the class agrees (site closed / open)', [said($with('closed', $gus2, 'POST', $at($elm, 'hal', 'agreement'), $tick)), 'open: not tried, it would work']);
note('    the site owner puts the role right', $role('gus', 'teacher'));
note('    the child of that class can be let out by: remove', said($with('closed', $gus2, 'POST', $at($elm, 'hal', 'remove'))));
$s->run('DELETE FROM family_classes WHERE class_id = ?', [$s->idOf($elm)]);
$s->run("UPDATE users SET role = 'teacher' WHERE google_sub = 'seed-tc-gus'");
// (b) a parent who had been made a teacher before the migration: the class is a school class for good
$ora = $s->person('ora', 'parent', ['display_name' => 'Ora P.']);
$nook = $make($ora, 'Nook Room');
$s->run('DELETE FROM family_classes WHERE class_id = ?', [$s->idOf($nook)]);
$s->run("UPDATE users SET role = 'teacher' WHERE google_sub = 'seed-tc-ora'");
$s->run($backfill, [$s->idOf($nook)]);
$kid = $s->person('kid', 'student', ['display_name' => 'Kim L.']);
$join($kid, $pine);
note('(b) a parent\'s class whose owner was a teacher on the day of the migration: family class? / a school child moves in with the code', [$family($nook), said(move($kid, $nook['code']))]);
move($kid, $pine['code']);
$s->run("UPDATE users SET role = 'parent' WHERE google_sub = 'seed-tc-ora'");

echo "== 3. every way a role changes\n";
same([409, 'role_needs_no_classes', 'parent'], $role('pat', 'teacher'), 'parent -> teacher with a class: refused');
same([409, 'role_needs_no_classes', 'teacher'], $role('tess', 'parent'), 'teacher -> parent with a class: refused');
$r = $boss->call('PATCH', "/owner/users/{$sid('tess')}", ['role' => 'parent']);
note('  the words the owner reads', $r['json']['error']['message'] ?? null);
$uma = $s->person('uma', 'parent', ['display_name' => 'Uma P.']);
$loft = $make($uma, 'Loft Room');
$uma->call('POST', "/teacher/classes/{$loft['id']}/archive", []);
same([409, 'role_needs_no_classes', 'parent'], $role('uma', 'teacher'), 'with an archived class only: refused');
$uma->call('DELETE', "/teacher/classes/{$loft['id']}", ['confirm' => 'Loft Room']);
$bea = $s->person('bea', 'student', ['display_name' => 'Bea C.']);
$agreeSql('uma', 'bea');
same([200, null, 'teacher'], $role('uma', 'teacher'), 'the class deleted: the role changes');
same(0, (int) $s->row('SELECT COUNT(*) AS n FROM parent_agreements WHERE parent_no = ? AND withdrawn_at IS NULL', [$uid('uma')])['n'], '  and that account\'s agreements end with it');
$uma = $s->signIn('seed-tc-uma');
$loft2 = $make($uma, 'Loft Two');
ok(!$family($loft2), '  the class she makes now is a school class');
same([409, 'role_needs_no_classes', 'teacher'], $role('uma', 'parent'), '  and back is refused again');
// a parent and a class at the same moment as the role change
$vic = $s->person('vic', 'parent', ['display_name' => 'Vic P.']);
$out = $s->together([[$boss, 'PATCH', "/owner/users/{$sid('vic')}", ['role' => 'teacher']], [$vic, 'POST', '/teacher/classes', ['name' => 'Race Room', 'grade' => 2]], [$vic, 'POST', '/teacher/classes', ['name' => 'Race Two', 'grade' => 2]]]);
$wrongKind = $s->admin->query("SELECT c.name, u.role, f.class_id IS NOT NULL AS family FROM classes c JOIN users u ON u.id = c.owner_user_id LEFT JOIN family_classes f ON f.class_id = c.id WHERE u.google_sub = 'seed-tc-vic' AND ((u.role = 'parent') <> (f.class_id IS NOT NULL))")->fetchAll();
same([], $wrongKind, 'role change against "make a class" at the same moment: no class of the wrong kind');
note('  the three answers', array_column($out, 'status'));
// the site owner's address: the one change that is not the owner page's
note('other places that write users.role: Accounts::enter (the configured owner address becomes "owner", also with a family class: its children then wait), Accounts::becomeStudent (refused while the account has a class or helps in one), and the owner page');

echo "== 4. taking back: which player goes\n";
$n = $pat->call('POST', "/teacher/classes/{$den['id']}/roster/paste", ['names' => "Ivy Fox\nMax Fox\nZoe Fox", 'students' => 0, 'agreement' => $tick + ['lines' => [1, 2, 3]]]);
same(201, $n['status'], 'three names with a tick each');
$made = array_column($n['json']['students'], 'id', 'display_name');
$idOf = fn (string $public): int => (int) ($s->row('SELECT id FROM users WHERE public_id = ?', [$public])['id'] ?? 0);
[$ivy, $max, $zoe] = [$idOf($made['Ivy F.']), $idOf($made['Max F.']), $idOf($made['Zoe F.'])];
$back = fn (Browser $p, array $c, string $public, string $name): array => ($r = $p->call('DELETE', "/teacher/classes/{$c['id']}/students/$public/agreement", ['confirm' => $name]))['status'] === 200 ? [200, $r['json']['deleted']] : said($r);
// Max goes to the school class the one real way: signed in with his pictures, the teacher's code is sent from his pad
$padMax = new Pad('203.0.113.21');
$cardsDen = cards($pat, "/teacher/classes/{$den['id']}");
same(200, $padMax->signIn($den['code'], 'Max F.', $cardsDen['Max F.']['pictures'])['status'], 'Max signs in with his pictures');
$r = $padMax->call('POST', '/me/class/join', ['code' => $pine['code']]);
$r = isset($r['json']['error']['fields']['token']) ? $padMax->call('POST', '/me/class/join', ['code' => $pine['code'], 'confirm_move' => $r['json']['error']['fields']['token']]) : $r;
note('  Max sends the teacher\'s code from his pad', said($r));
note('  made_player afterwards', (int) $s->row('SELECT made_player FROM parent_agreements WHERE child_no = ?', [$max])['made_player']);
// Zoe goes the real way: a Google child cannot be pasted, so the real way for a pasted child is the parent's own second class
$den2 = $make($pat, 'Den Two');
same([200, null], said($pat->call('POST', "/teacher/classes/{$den['id']}/students/{$made['Zoe F.']}/move", ['to_class' => $den2['id']])), 'Zoe is moved to the parent\'s second family class');
same(1, (int) $s->row('SELECT made_player FROM parent_agreements WHERE child_no = ?', [$zoe])['made_player'], '  the player is still that parent\'s alone');
same([200, 'player'], $back($pat, $den2, $made['Zoe F.'], 'Zoe F.'), '  taken back from there: the player goes');
same([200, 'player'], $back($pat, $den, $made['Ivy F.'], 'Ivy F.'), 'Ivy, never anywhere else: the player goes');
same([0, 0], [(int) $s->row('SELECT COUNT(*) AS n FROM users WHERE id IN (?, ?)', [$ivy, $zoe])['n'], (int) $s->row('SELECT COUNT(*) AS n FROM enrollments WHERE user_id IN (?, ?)', [$ivy, $zoe])['n']], '  both are gone');
note('Max, taken back by the parent', [$back($pat, $den, $made['Max F.'], 'Max F.'), 'account' => $s->row('SELECT status FROM users WHERE id = ?', [$max])['status'] ?? 'GONE', 'in the school class' => (int) $s->row("SELECT COUNT(*) AS n FROM enrollments WHERE user_id = ? AND class_id = ? AND status = 'active'", [$max, $s->idOf($pine)])['n']]);
// the same, when a row reaches a school class without the one call that clears made_player (the database by hand: no call does this)
$n = $pat->call('POST', "/teacher/classes/{$den['id']}/roster/paste", ['names' => 'Lou Fox', 'students' => $pat->call('POST', "/teacher/classes/{$den['id']}/roster/paste", ['names' => 'Lou Fox', 'dry_run' => true])['json']['students'], 'agreement' => $tick + ['lines' => [1]]]);
$louPublic = $n['json']['students'][0]['id'] ?? '';
$lou = $idOf($louPublic);
$s->run("UPDATE enrollments SET status = 'left', ended_at = UTC_TIMESTAMP(), end_reason = 'moved' WHERE user_id = ? AND class_id = ?", [$lou, $s->idOf($den)]);
$s->run("INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES (?, ?, 'active', UTC_TIMESTAMP())", [$s->idOf($pine), $lou]);
note('a player whose row was put into a school class at the database, taken back: the take-back trusts made_player alone', [$back($pat, $den, $louPublic, 'Lou F.'), 'account' => $s->row('SELECT status FROM users WHERE id = ?', [$lou])['status'] ?? 'GONE']);
// a Google child who came with the code and moves on to school with the teacher's code
$cy = $s->person('cy', 'student', ['display_name' => 'Cy D.']);
$join($cy, $den);
$pat->call('POST', $at($den, 'cy', 'agreement'), $tick);
same([200, null], [$pat->call('POST', $at($den, 'cy', 'admit'), [])['status'], null], 'a child with a Google account is agreed for and let in');
$agreeSql('pat', 'cy', 2, 1);          // the worst row: as if this agreement had made the player
$s->run('UPDATE parent_agreements SET withdrawn_at = UTC_TIMESTAMP() WHERE child_no = ? AND made_player = 0', [$uid('cy')]);
same([200, 'joined'], said(move($cy, $pine['code'])), '  the child moves to the school class with the teacher\'s code');
same(0, (int) $s->row('SELECT MAX(made_player) AS m FROM parent_agreements WHERE child_no = ?', [$uid('cy')])['m'], '  entering a school class ends "the parent\'s alone" for good');
same([200, 'class'], $back($pat, $den, $sid('cy'), 'Cy D.'), '  taken back: only the family class\'s part');
same(['active', 200, 'active'], [$s->user('cy')['status'], $cy->call('GET', '/me')['status'], $s->enrollment($pine, 'cy')['status'] ?? null], '  the child is at school, signed in, untouched');
same([404, 'not_found'], $back($pat, $den, $sid('cy'), 'Cy D.'), '  a second take-back finds nothing');
same([404, 'not_found'], said($pat->call('POST', $at($den, 'cy', 'agreement'), $tick)), '  and the parent cannot agree again for a child who is at school');
same([404, 'not_found'], said($pat->call('POST', $at($den, 'cy', 'move'), ['to_class' => $den2['id']])), '  nor move them back');

echo "== 5. archived classes, both ways\n";
$dee = $s->person('dee', 'student', ['display_name' => 'Dee E.']);
$join($dee, $den);
$pat->call('POST', $at($den, 'dee', 'agreement'), $tick);
$pat->call('POST', $at($den, 'dee', 'admit'), []);
same('active', $s->enrollment($den, 'dee')['status'] ?? null, 'a child is in the family class');
$pat->call('POST', "/teacher/classes/{$den['id']}/archive", []);
same([404, 'code_not_found'], said($join($kid, $den)), 'the code of an archived family class, typed by a school child');
$s->again($dee, 'dee');
same([200, 'joined'], said($join($dee, $pine)), 'the child of the archived family class joins the school class');
$pat->call('POST', "/teacher/classes/{$den['id']}/restore", []);
$den['code'] = $pat->call('GET', "/teacher/classes/{$den['id']}")['json']['code'];          // restored with a new code
same(['active', 'left'], [$s->enrollment($pine, 'dee')['status'] ?? null, $s->enrollment($den, 'dee')['status'] ?? null], 'the family class is restored: the child stays at school');
$tries = [said($pat->call('POST', $at($den, 'dee', 'admit'), [])), said($pat->call('POST', $at($den, 'dee', 'move'), ['to_class' => $den2['id']]))];
ok($tries[0][0] === 409 && $tries[1][0] === 409 && ($s->enrollment($pine, 'dee')['status'] ?? '') === 'active', '  and neither "let in" nor a move brings them back', $tries);
note('    they answered', $tries);
same([403, 'family_code'], said($join($dee, $den)), '  nor the code, with the agreement still on record');
// a family class restored while the site is closed
$eli = $s->person('eli', 'student', ['display_name' => 'Eli F.']);
$join($eli, $den2);
$pat->call('POST', $at($den2, 'eli', 'agreement'), $tick);
$pat->call('POST', $at($den2, 'eli', 'admit'), []);
$pat->call('POST', "/teacher/classes/{$den2['id']}/archive", []);
$s->run('UPDATE parent_agreements SET withdrawn_at = UTC_TIMESTAMP() WHERE child_no = ?', [$uid('eli')]);
$r = $with('closed', $pat, 'POST', "/teacher/classes/{$den2['id']}/restore");
note('a family class restored while the site is closed, its child without an agreement by now: the child\'s row', [$r['status'], $s->enrollment($den2, 'eli')['status'] ?? null, 'GET /me' => $s->signIn('seed-tc-eli')->call('GET', '/me')['status']]);

echo "== 6. Google links in a family class: every call\n";
$n = $pat->call('POST', "/teacher/classes/{$den['id']}/roster/paste", ['names' => 'Nia Stone', 'students' => $pat->call('POST', "/teacher/classes/{$den['id']}/roster/paste", ['names' => 'Nia Stone', 'dry_run' => true])['json']['students'], 'agreement' => $tick + ['lines' => [1]]]);
$nia = $n['json']['students'][0]['id'] ?? '';
$niaId = $idOf($nia);
$cards = cards($pat, "/teacher/classes/{$den['id']}");
$home = new Pad('203.0.113.9');
same(200, $home->signIn($den['code'], 'Nia S.', $cards['Nia S.']['pictures'])['status'], 'a picture child of the family class signs in');
$token = fn (Browser|Pad $b, array $who) => $google->token($b->call('POST', '/auth/nonce', [])['json']['nonce'], $who);
$g = ['sub' => 'test-link-nia', 'email' => 'nia@student.school.example', 'hd' => 'student.school.example', 'given_name' => 'Nia', 'family_name' => 'Stone'];
same(false, $home->call('GET', '/me/google-link')['json']['can_ask'] ?? null, 'the child is told: cannot ask');
same([403, 'family_class'], said($home->call('POST', '/me/google-link', ['credential' => $token($home, $g)])), 'the child asks all the same: refused');
same([403, 'family_class'], said($pat->call('POST', "/teacher/classes/{$den['id']}/students/$nia/google-link", ['credential' => $token($pat, $g)])), 'the parent starts it: refused');
// a request that waits already (from the old build, or put in by hand): the parent's yes, and the site owner's
$s->run("INSERT INTO google_links (user_id, public_id, state, started, google_sub, email_hmac, google_account, asked_at, expires_at) VALUES (?, 'revlink00001', 'pending', 'child', 'test-link-nia', UNHEX(REPEAT('ab', 32)), 'student', UTC_TIMESTAMP(), DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 DAY))", [$niaId]);
same([403, 'family_class'], said($pat->call('POST', "/teacher/classes/{$den['id']}/students/$nia/google-link/revlink00001/approve", ['confirm' => true])), 'a request that waits already: the parent\'s yes is refused');
$r = $boss->call('POST', '/owner/google-links/revlink00001/approve', ['confirm' => true]);
same([403, 'family_class'], said($r), '  and the site owner\'s');
same(['roster', null], array_values($s->row('SELECT auth_type, google_sub FROM users WHERE id = ?', [$niaId])), '  the player has no Google account');
$s->run("DELETE FROM google_links WHERE public_id = 'revlink00001'");

echo "== 7. a child for whom no agreement counts any more: what the grown-ups still read\n";
$s->run('UPDATE parent_agreements SET withdrawn_at = UTC_TIMESTAMP() WHERE child_no = ?', [$niaId]);
$all = [];
foreach (['students?status=all', 'live', 'roster', 'roster/cards', 'google-links', 'settings'] as $call) {
    $r = $pat->call('GET', "/teacher/classes/{$den['id']}/$call");
    $all[$call] = [$r['status'], str_contains(json_encode($r['json']), $nia) ? 'NAMES THE CHILD' : 'not in it'];
}
note('  the calls about the class', $all);
foreach (['students?status=all' => 'students', 'roster' => 'students'] as $call => $key) {
    $rows = $pat->call('GET', "/teacher/classes/{$den['id']}/$call")['json'][$key] ?? [];
    note("    what \"$call\" says about that child", array_values(array_filter($rows, fn ($x) => ($x['id'] ?? '') === $nia))[0] ?? null);
}
$one = [];
foreach ([['GET', 'settings'], ['PATCH', ''], ['POST', 'roster/reset'], ['GET', 'google-link']] as [$m, $what]) {
    $one["$m $what"] = said($pat->call($m, "/teacher/classes/{$den['id']}/students/$nia" . ($what === '' ? '' : "/$what"), $m === 'PATCH' ? ['display_name' => 'Nia Home'] : []));
}
note('  the calls about that child', $one);
same([200, null], [$pat->call('POST', "/teacher/classes/{$den['id']}/students/$nia/remove", [])['status'], null], '  taking the child out still works');
finish();

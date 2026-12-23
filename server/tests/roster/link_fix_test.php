<?php
/* Adding Google to a picture child, after the security review of 12-23: undo against a sign-in in flight, schools that tell students by a
   pattern, what "student" on the teacher's page means, requests nobody could answer, the empty second player, and names that are addresses. */
declare(strict_types=1);
require __DIR__ . '/../auth/helpers.php';

$google = new PretendGoogle('k1');
$dir = sys_get_temp_dir() . '/snowday-link-' . bin2hex(random_bytes(6));
mkdir($dir, 0700);
register_shutdown_function(fn () => exec('rm -rf ' . escapeshellarg($dir)));
file_put_contents("$dir/config.php", '<?php return ' . var_export(['google_client_id' => CLIENT_ID, 'google_keys' => $google->keySet(), 'owner_email' => 'boss@example.test'] + require test_config_path(), true) . ';');
putenv("SNOWDAY_CONFIG=$dir/config.php");
require __DIR__ . '/helpers.php';

use SnowDay\Auth\{Accounts, EmptyPlayer, GoogleLink, Identity, Names};
use SnowDay\Bin\Deletions;
use SnowDay\Owner\WaitingCleanup;

$s = roster_school(4);
$wipe = function () use ($s): void {
    $s->admin->exec("DELETE FROM users WHERE google_sub LIKE 'test-link-%'");
    $s->admin->exec("DELETE FROM app_kv WHERE k LIKE 'nonce.%'");
    $s->admin->exec("DELETE FROM rate_limits WHERE bucket LIKE 'auth_google%'");
};
$wipe();
register_shutdown_function($wipe);
$clean = function () use ($s): void {
    hold_limits();
    no_limits($s);
    $s->run("DELETE FROM rate_limits WHERE bucket LIKE 'join:%' OR bucket LIKE 'auth_google%'");
};
$clean();
$t = $s->person('t1', 'teacher');
$owner = $s->person('boss', 'owner');
$s->run("UPDATE users SET class_limit = 30 WHERE google_sub = 'seed-tc-t1'");
['at' => $at, 'code' => $code, 'class' => $class] = picture_class($t, ['login_mode' => 'both']);
$cards = pasted($t, $at, "Maya Rowe\nLeo Kim\nZoe Ash\nBen Fox");
[$mid, $lid, $zid, $bid] = array_map(fn ($n) => $cards[$n]['id'], ['Maya R.', 'Leo K.', 'Zoe A.', 'Ben F.']);
$at_ = fn (string $public) => $s->row('SELECT * FROM users WHERE public_id = ?', [$public]);
$link = fn (string $public) => $s->row('SELECT l.* FROM google_links l JOIN users u ON u.id = l.user_id WHERE u.public_id = ?', [$public]);
$person = fn (string $n, ?string $hd = null, ?string $email = null, string $given = 'Maya', string $family = 'Rowe') =>
    ['sub' => "test-link-$n", 'email' => $email ?? "private-$n@" . ($hd ?? 'gmail.com'), 'hd' => $hd, 'given_name' => $given, 'family_name' => $family];
$token = fn (Browser|Pad $b, array $who) => $google->token($b->call('POST', '/auth/nonce', [])['json']['nonce'], $who);
$ask = fn (Browser|Pad $b, array $who) => $b->call('POST', '/me/google-link', ['credential' => $token($b, $who)]);
$enter = function (array $who) use ($token): array {
    $p = new Pad();
    $r = $p->call('POST', '/auth/google', ['credential' => $token($p, $who)]);
    return [$r['status'], $r['json']['me']['user']['id'] ?? $r['json']['error']['code'] ?? $r['json']['state'] ?? null, $p, $r['json']];
};
$sit = function (string $name) use ($code, &$cards): Pad {
    $p = new Pad();
    $p->signIn($code, $name, $cards[$name]['pictures']);
    return $p;
};
$yes = fn (string $public, array $body = [], ?string $in = null) => $t->call('POST', ($in ?? $at) . "/students/$public/google-link/" . ($link($public)['public_id'] ?? 'none') . '/approve', $body);
$drop = function (string $public) use ($s, $clean): void {
    $clean();
    $s->run("UPDATE users SET auth_type = 'roster', google_sub = NULL, email_hmac = NULL, email_domain = NULL WHERE public_id = ?", [$public]);
    $s->run('DELETE FROM google_links WHERE user_id = (SELECT id FROM users WHERE public_id = ?)', [$public]);
};
$rule = fn (string $domain, string $outcome, ?string $pattern = null, int $priority = 0) =>
    $s->run("INSERT INTO domain_rules (domain, local_pattern, outcome, priority, note, created_at) VALUES (?, ?, ?, ?, 'classes-test', UTC_TIMESTAMP())", [$domain, $pattern, $outcome, $priority]);
$request = fn (string $public) => array_column($t->call('GET', "$at/google-links")['json']['students'], null, 'id')[$public]['request'];

echo "- the undo and a sign-in at the same moment\n";
$m = $sit('Maya R.');
$ghosts = $undone = $made = 0;
$uid = (int) $at_($mid)['id'];
for ($round = 0; $round < 40; $round++) {
    $drop($mid);
    $s->run('DELETE FROM sessions WHERE user_id = ?', [$uid]);
    $m = $sit('Maya R.');
    $who = $person("race$round");
    $ask($m, $who);
    $made += (int) ($yes($mid)['status'] === 200);
    $calls = [];
    for ($i = 0, $each = $round % 2 ? 7 : 1; $i < $each; $i++) {
        $b = new Browser($s->sites[$i % 4] . '/api/v1');
        $b->cookies = ['sd' => 'none'];
        $calls[] = [$b, 'POST', '/auth/google', ['credential' => $token($b, $who)]];
    }
    array_splice($calls, intdiv($each, 2) + 1, 0, [[$t, 'DELETE', "$at/students/$mid/google-link", []]]);
    $s->together($calls);
    $undone += (int) ($at_($mid)['google_sub'] === null);
    $ghosts += (int) $s->row('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ? AND revoked_at IS NULL', [$uid])['n'];
}
same([40, 40, 0], [$made, $undone, $ghosts], 'forty undos with one and with seven sign-ins of the Google account beside them: no session of the child is left');

echo "- a school that tells students by a pattern\n";
$rule('mixed.example', 'student', '[0-9]+', 10);
$rule('mixed.example', 'staff');
$drop($mid);
$m = $sit('Maya R.');
same([403, 'google_not_for_players'], said($ask($m, $person('mix1', 'mixed.example', 'ann.lee@mixed.example'))), 'its staff cannot be added');
$r = $ask($m, $kid = $person('mix2', 'mixed.example', '204455@mixed.example'));
same([202, 'student', 200], [$r['status'], $request($mid)['google_account'], $yes($mid)['status']], 'its student can, and the yes goes through');
same([200, $mid], array_slice($enter($kid), 0, 2), 'and it leads to the child');
$drop($mid);
$m = $sit('Maya R.');
$ask($m, $person('turn', 'turns.example'));
$rule('turns.example', 'staff');
same([403, 'google_not_for_players'], said($yes($mid)), 'a whole ending that became staff while the request waited is still seen');

echo "- what \"student\" means\n";
$rule('told.example', 'student');
$accounts = new Accounts(roster_app(), '');
foreach ([
    'an ending the owner named' => [$person('k1', 'told.example'), 'student', 'rule'],
    "a student ending inside the class's school" => [$person('k2', 'school.example', '1@student.lower.school.example'), 'student', 'domain'],
    "the class's school without a student ending" => [$person('k3', 'school.example', 'someone@school.example'), 'school', null],
    'a Workspace anybody can buy, on a student name' => [$person('k4', 'evil.example', 'maya@student.evil.example'), 'school', 'domain'],
    'the same as a whole name' => [$person('k5', 'students.evil.example'), 'school', 'domain'],
    'a student ending Google does not vouch for' => [$person('k6', null, '5@student.school.example'), 'personal', null],
    'a private account' => [$person('k7'), 'personal', null],
] as $what => [$who, $kind, $says]) {
    $drop($mid);
    $m = $sit('Maya R.');
    $ask($m, $who);
    same([$kind, $says], [$request($mid)['google_account'] ?? null, $accounts->studentBy(Identity::fromClaims(['email_verified' => true] + $who, roster_app()->config))], $what);
}
$s->flag('student_signup', 'open');
$drop($mid);
$m = $sit('Maya R.');
$ask($m, $person('k8', 'evil.example', 'maya@student.evil.example'));
same('school', $request($mid)['google_account'], 'also while the pilot fence is open');
$s->flag('student_signup', 'pilot');
$drop($mid);

echo "- requests that nobody could answer\n";
$z = $sit('Zoe A.');
$zg = $person('zoe', 'school.example', '777001@student.school.example');
$ask($z, $zg);
$t->call('POST', "$at/students/$zid/remove", []);
same([[], 200], [$link($zid), $enter($zg)[0]], 'taken out of the class: the request ends, and the Google account is not held back');
$s->run("DELETE FROM users WHERE google_sub = 'test-link-zoe'");
$t->call('POST', "$at/students/$zid/admit", []);
$plant = function (string $public, string $id) use ($s, $at_): void {        // one from before, or from a path that forgot to close it
    $s->run("INSERT INTO google_links (user_id, public_id, state, started, google_sub, email_hmac, google_account, asked_at, expires_at) VALUES (?, ?, 'pending', 'child', ?, ?, 'personal', UTC_TIMESTAMP(), '2099-01-01')",
        [$at_($public)['id'], $id, "test-link-$id", str_repeat('x', 32)]);
};
$t->call('POST', "$at/students/$zid/remove", []);
$plant($zid, 'planted00001');
same('needs_role', $enter($person('planted00001'))[1], 'should one be left all the same, it holds nobody back');
$r = array_column($owner->call('GET', '/owner/google-links')['json']['requests'], null, 'id')['planted00001'];
same([null, $zid], [$r['class'], $r['student']['id']], 'the owner sees it, without a class');
same([[409, 'not_in_class'], 200], [said($owner->call('POST', '/owner/google-links/planted00001/approve', [])), $owner->call('POST', '/owner/google-links/planted00001/refuse', [])['status']], 'and can say no, not yes');
$plant($zid, 'planted00002');
same(200, $t->call('POST', "$at/students/$zid/google-link/planted00002/refuse", [])['status'], 'so can the teacher who had the child');
$plant($zid, 'planted00003');
same([1, []], [GoogleLink::tidy(roster_app()->db), $link($zid)], 'and the clean-up takes it');
$t->call('POST', "$at/students/$zid/admit", []);
['at' => $oat, 'code' => $ocode] = picture_class($t, ['login_mode' => 'both', 'name' => 'Oak Room']);
$oak = pasted($t, $oat, "Tim Oak\nLiv Ash");
$tim = new Pad();
$tim->signIn($ocode, 'Tim O.', $oak['Tim O.']['pictures']);
$ask($tim, $tg = $person('tim', 'school.example', '777002@student.school.example'));
$t->call('POST', "$oat/archive", []);
same([[], 200], [$link($oak['Tim O.']['id']), $enter($tg)[0]], 'the class archived: the same');
$plant($oak['Tim O.']['id'], 'planted00004');
same([[409, 'class_archived'], 200], [said($t->call('POST', "$oat/students/{$oak['Tim O.']['id']}/google-link/planted00004/approve", [])), $t->call('POST', "$oat/students/{$oak['Tim O.']['id']}/google-link/planted00004/refuse", [])['status']], 'in an archived class: no, but not yes');
['at' => $fat] = picture_class($x = $s->person('t2', 'teacher'));
$plant($oak['Liv A.']['id'], 'planted00005');
same(404, $x->call('POST', "$fat/students/{$oak['Liv A.']['id']}/google-link/planted00005/refuse", [])['status'], 'another teacher cannot say no');

echo "- the empty second player\n";
$drop($lid);
$leo = $sit('Leo K.');
$first = $person('leo', 'school.example', '777003@student.school.example', 'Leo', 'Kim');
[$st, $own] = $enter($first);
same([200, true], [$st, $own !== $lid], 'Google on the front page first: a player of its own');
$r = $ask($leo, $first);
same([202, 'waiting', 'empty', 'empty'], [$r['status'], $r['json']['state'], $r['json']['own_player'], $leo->call('GET', '/me/google-link')['json']['waiting']['own_player']], 'asking works, and says that it has an empty one');
same('empty', $request($lid)['own_player'], 'the teacher sees it too');
$r = $yes($lid);
same([[409, 'google_has_empty_player'], ['own_player' => 'empty', 'confirm' => 'remove_and_link'], $own, 'pending'], [said($r), $r['json']['error']['fields'], $at_($own)['public_id'], $link($lid)['state']], 'the yes asks first; nothing has changed');
same(422, $yes($lid, ['confirm' => 'yes'])['status'], 'confirm is true or false');
$noted = function (array $was) use ($dir): array {             // the lines of deletions.log for this account; a restore deletes by them
    $lines = is_file("$dir/deletions.log") ? array_map(fn ($l) => json_decode($l, true), file("$dir/deletions.log")) : [];
    return array_values(array_map(fn ($l) => [$l['kind'], $l['made']], array_filter($lines, fn ($l) => $l['kind'] !== 'kept' && $l['id'] === (int) $was['id'] && $l['mark'] === hash('sha256', $was['public_id']))));
};
$was = $at_($own);
mkdir("$dir/deletions.log");                                     // it cannot be written
same([500, $own, 'pending'], [$yes($lid, ['confirm' => true])['status'], $at_($own)['public_id'] ?? null, $link($lid)['state']], 'without the note for a restore nothing is removed or linked');
rmdir("$dir/deletions.log");
$s->admin->exec("CREATE TRIGGER links_test_fail BEFORE UPDATE ON google_links FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'test'");
try {
    same([500, $own, 'pending', []], [$yes($lid, ['confirm' => true])['status'], $at_($own)['public_id'] ?? null, $link($lid)['state'], $noted($was)], 'something fails after the removal: nothing is removed, and nothing is noted');
} finally {
    $s->admin->exec('DROP TRIGGER links_test_fail');
}
require_once dirname(__DIR__, 2) . '/bin/data/Deletions.php';
Deletions::$folder = $dir;
$marks = fn (): array => array_column(Deletions::all(), 'mark');
$try = function (?Throwable $end) use ($s, $was): void {          // the commit itself fails, or the second run of a transaction ends otherwise
    try {
        Deletions::settled(roster_app()->db, function () use ($was, $end): void {
            Deletions::note('student', (int) $was['id'], $was['public_id'], $was['created_at'], time());
            $end === null || throw $end;
        });
    } catch (RuntimeException) {
    }
};
$try(new RuntimeException('commit'));
same([1, []], [count($noted($was)), $marks()], 'noted, and then not deleted after all: the line is there, and does not count');
$try(null);
same([], $marks(), 'the same when the work ends well without the deletion');
unlink("$dir/deletions.log");
$r = $yes($lid, ['confirm' => true]);
same([200, true, []], [$r['status'], $r['json']['removed_empty_player'], $at_($own)], 'confirmed: the empty one goes, and the link is made');
same([['student', $was['created_at']]], $noted($was), 'and is noted beside the config, so that a restored backup does not bring it back');
ok(!str_contains((string) @file_get_contents("$dir/deletions.log"), $own), 'without its public id');
same([hash('sha256', $was['public_id'])], $marks(), 'and it counts');
same([200, $lid], array_slice($enter($first), 0, 2), 'in one step');
same(1, (int) $s->row("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'user.removed_empty' AND id > $s->lastAudit")['n'], 'with a line in the log');

echo "- a player that is not empty stays, whatever is in it\n";
$drop($bid);
$ben = $sit('Ben F.');
$mine = $person('ben', 'school.example', '777004@student.school.example', 'Ben', 'Fox');
$own = $enter($mine)[1];
$oid = (int) $at_($own)['id'];
$db = roster_app()->db;
same(true, EmptyPlayer::isEmpty($db, $oid), 'empty at first');
$now = gmdate('Y-m-d H:i:s');
$cid = $s->idOf($class);
$skill = (int) $s->row('SELECT skill_key FROM skills LIMIT 1')['skill_key'];
$things = [
    'coins' => ["INSERT INTO wallets (user_id, balance, updated_at) VALUES ($oid, 1, '$now')", "DELETE FROM wallets WHERE user_id = $oid"],
    'coins that were spent' => ["INSERT INTO wallets (user_id, lifetime_earned, lifetime_spent, updated_at) VALUES ($oid, 5, 5, '$now')", "DELETE FROM wallets WHERE user_id = $oid"],
    'a class now' => ["INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES ($cid, $oid, 'active', '$now')", "DELETE FROM enrollments WHERE user_id = $oid"],
    'a class once' => ["INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES ($cid, $oid, 'left', '$now')", "DELETE FROM enrollments WHERE user_id = $oid"],
    'a class that is gone' => ["UPDATE users SET frozen_q_math = 3 WHERE id = $oid", "UPDATE users SET frozen_q_math = NULL WHERE id = $oid"],
    'a wish to join' => ["INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES ($cid, $oid, 'pending', '$now')", "DELETE FROM enrollments WHERE user_id = $oid"],
    'a thing' => ["INSERT INTO inventory (user_id, item_id, source, acquired_at) VALUES ($oid, 'house:porch_lights', 'purchase', '$now')", "DELETE FROM inventory WHERE user_id = $oid"],
    'a save' => ["INSERT INTO player_profiles (user_id, look_json, equip_json, porch_json, prefs_json, progress_json, created_at, updated_at) VALUES ($oid, '{}', '{}', '{}', '{}', '{}', '$now', '$now')", "DELETE FROM player_profiles WHERE user_id = $oid"],
    'progress' => ["INSERT INTO skill_state (user_id, skill_key, question_grade, updated_at) VALUES ($oid, $skill, 3, '$now')", "DELETE FROM skill_state WHERE user_id = $oid"],
    'a game' => ["INSERT INTO game_stats (user_id, game_id, plays) VALUES ($oid, 'sled', 1)", "DELETE FROM game_stats WHERE user_id = $oid"],
    'pictures' => ["INSERT INTO roster_credentials (user_id, rotated_at) VALUES ($oid, '$now')", "DELETE FROM roster_credentials WHERE user_id = $oid"],
    'a pause' => ["UPDATE users SET status = 'suspended' WHERE id = $oid", "UPDATE users SET status = 'active' WHERE id = $oid"],
];
$kept = [];
foreach ($things as $what => [$put, $take]) {
    $s->run($put);
    $kept[$what] = [EmptyPlayer::isEmpty($db, $oid), said($owner->call('POST', "/owner/users/$own/remove-empty", [])), $owner->call('GET', "/owner/users/$own")['json']['can_remove']];
    $s->run($take);
}
same(array_fill_keys(array_keys($things), [false, [409, 'player_not_empty'], false]), $kept, implode(', ', array_keys($things)) . ': the owner cannot remove it either');
$s->run($things['coins'][0]);
$r = $ask($ben, $mine);
same([[409, 'google_has_player'], ['own_player' => 'used', 'what_to_do' => 'ask_teacher'], []], [said($r), $r['json']['error']['fields'], $link($bid)], 'a child who asks is told what happened and what to do');
ok(str_contains($r['json']['error']['message'], 'ask your teacher'), 'in plain words');
$s->run($things['coins'][1]);
$clean();
$ask($ben, $mine);
$s->run($things['a save'][0]);
same([[409, 'google_has_player'], [], $own, null], [said($yes($bid, ['confirm' => true])), $link($bid), $at_($own)['public_id'] ?? null, $at_($bid)['google_sub']], 'something was saved while it waited: the yes removes nothing, even confirmed');
$s->run($things['a save'][1]);
$adult = $s->user('t1')['public_id'];
same([[409, 'player_not_empty'], [409, 'player_not_empty'], 404], [said($owner->call('POST', "/owner/users/$adult/remove-empty", [])), said($owner->call('POST', "/owner/users/$bid/remove-empty", [])), $owner->call('POST', '/owner/users/nosuchperson/remove-empty', [])['status']],
    'never a grown-up, nor a picture child');
same([403, 403], [$t->call('POST', "/owner/users/$own/remove-empty", [])['status'], $ben->call('POST', "/owner/users/$own/remove-empty", [])['status']], 'and only the owner may');
same([true, false, false], array_map(fn ($u) => $owner->call('GET', "/owner/users/$u")['json']['can_remove'], [$own, $adult, $bid]), 'and the account says beforehand whether it can go');
$was = $at_($own);
same([200, ['removed' => true], []], [($r = $owner->call('POST', "/owner/users/$own/remove-empty", []))['status'], $r['json'], $at_($own)], 'an empty one goes');
same([['student', $was['created_at']]], $noted($was), 'noted too when the owner removes it');
$clean();
same([202, null], [($r = $ask($ben, $mine))['status'], $r['json']['own_player']], 'then the way is free');
// Joining a class and being removed at the same moment: one or the other, never a class member who is gone.
$odds = [];
for ($i = 0; $i < 6; $i++) {
    $clean();
    [, $own, $p] = $enter($person("rm$i", 'school.example', "88$i@student.school.example"));
    $b = new Browser($s->sites[0] . '/api/v1');
    [$b->cookies, $b->csrf] = [$p->cookies, $p->csrf];
    $r = $s->together([[$b, 'POST', '/me/class/join', ['code' => $code]], [$owner, 'POST', "/owner/users/$own/remove-empty", []]]);
    $there = $at_($own) !== [];
    $there === ($r[1]['status'] === 409) && $there === ($r[0]['status'] === 200) || $odds[] = [array_column($r, 'status'), $there];
}
same([], $odds, 'joining a class while the owner removes it, six times: one or the other');

echo "- undo for a child in no class, and what the page needs to say \"undo\"\n";
$drop($mid);
$m = $sit('Maya R.');
$ask($m, $wrong = $person('wrong', null, null, 'Leo', 'Kim'));
$yes($mid);
$r = $t->call('POST', "$at/students/$mid/roster/reset", [])['json'];
same(['Leo K.', 'personal'], [$r['linked']['google_name'], $r['linked']['google_account']], 'new pictures: the reply says that a Google account is still added');
ok(in_array($mid, $t->call('POST', "$at/roster/reset-all", [])['json']['linked'], true), 'for the whole class too');
same(null, $t->call('POST', "$at/students/$zid/roster/reset", [])['json']['linked'], 'null for a child without one');
same(200, $enter($wrong)[0], 'which is true: it still leads to the child');
$t->call('POST', "$at/students/$mid/remove", []);
same([409, 'not_in_class'], said($t->call('DELETE', "$at/students/$mid/google-link", [])), 'taken out of the class: not the teacher\'s any more');
$owner = $s->signIn('seed-tc-boss');
same([200, ['google' => false, 'can_sign_in' => false], null], [($r = $owner->call('DELETE', "/owner/google-links/$mid", []))['status'], $r['json'], $at_($mid)['google_sub']], 'the owner can undo it, and hears that the child has no way in');
$t->call('POST', "$at/students/$mid/admit", []);
$cards = cards($t, $at);

echo "- names that are addresses\n";
foreach ([['krivera', '', 'krivera@s.example', true], ['Krivera', 'Rivera', 'krivera@s.example', true], ['K.Rivera', '', 'k.rivera@s.example', true], ['krivera', '', 'krivera27@s.example', true], ['maya', 'Rivera', 'maya@s.example', true],
    ['Maya', 'Rivera', 'mrivera@s.example', false], ['Maya', 'Rivera', 'maya27@s.example', false], ['Maya', '', '204455@s.example', false], ['', '', 'x@s.example', false]] as [$given, $family, $email, $is]) {
    same($is, Names::isMailName($given, $family, $email), "\"$given $family\" at $email");
}
$clean();
[, $nid] = $enter($person('mail', 'school.example', 'krivera@student.school.example', 'krivera', ''));
$row = $at_($nid);
same(['auto', false], [$row['name_source'], stripos($row['display_name'], 'krivera') !== false], 'a child gets a made-up name instead');
$drop($zid);
$z = $sit('Zoe A.');
$ask($z, $person('mail2', 'school.example', 'zash@student.school.example', 'zash', ''));
same(['student', null], [$request($zid)['google_account'], $request($zid)['google_name']], 'the teacher is not shown it');
$yes($zid);
same('Zoe A.', $at_($zid)['display_name'], 'and the name of the picture login stays');
$turn = $s->person('turner', 'teacher', ['approval' => 'pending', 'display_name' => 'Turner', 'hd' => 'student.school.example', 'email_domain' => 'student.school.example']);
$s->run("UPDATE users SET email = 'turner@student.school.example' WHERE google_sub = 'seed-tc-turner'");
$turn->call('POST', '/me/class/join', ['code' => $code, 'i_am_student' => true]);
same(['student', 'auto'], [$s->user('turner')['role'], $s->user('turner')['name_source']], 'nor does one who tapped "teacher" first bring it along');

echo "- every night\n";
$drop($mid);
$drop($bid);
$ask($sit('Maya R.'), $person('night1'));
$ask($sit('Ben F.'), $person('night2'));
$s->run("UPDATE google_links SET expires_at = '2026-01-01 00:00:00' WHERE google_sub = 'test-link-night1'");
exec(escapeshellarg(PHP_BINARY) . ' ' . escapeshellarg(dirname(__DIR__, 2) . '/bin/clean_waiting.php') . ' 2>&1', $said, $exit);
same([0, [], 'pending'], [$exit, $link($mid), $link($bid)['state']], 'the job removes a request that ran out, and no other');
ok(str_ends_with($said[0], ' and 1 old requests to add Google'), 'and counts it', $said);
same('needs_role', $enter($person('night1'))[1], 'the Google account is free again');

finish();

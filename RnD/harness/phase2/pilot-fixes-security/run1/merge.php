<?php
/* Pilot fixes, security review 1, branch 1 (c5b5bd7): "This is the same child" and the owner's way back, attacked.
   Usage: SD_CLONE=<checkout> SNOWDAY_DEV_NAME=<name> php merge.php      (needs dev.py up + seed for <name>)
   "ok"/"FAIL" = what a safe system must do; "note" = a fact that was looked at and written down. Made-up names and .example endings only. */
declare(strict_types=1);
$clone = getenv('SD_CLONE') ?: exit("SD_CLONE=<checkout> is needed\n");
require "$clone/server/tests/auth/helpers.php";
$google = new PretendGoogle('k1');
$dir = sys_get_temp_dir() . '/sd-rev-merge-' . bin2hex(random_bytes(4));
mkdir($dir, 0700);
register_shutdown_function(fn () => exec('rm -rf ' . escapeshellarg($dir)));
file_put_contents("$dir/config.php", '<?php return ' . var_export(['google_client_id' => CLIENT_ID, 'google_keys' => $google->keySet()] + require test_config_path(), true) . ';');
putenv("SNOWDAY_CONFIG=$dir/config.php");
require "$clone/server/tests/roster/helpers.php";
require "$clone/server/bin/data/load.php";

use SnowDay\Bin\{ChildData, Deletions, Nightly};
use SnowDay\Core\{Db, PrivateConfig};

function note(string $what, mixed $got = null): void
{
    echo 'note  ' . $what . ($got === null ? '' : '   ' . json_encode($got)) . "\n";
}

$s = roster_school(4);
$wipe = function () use ($s): void {
    $s->admin->exec("DELETE FROM users WHERE google_sub LIKE 'test-link-%'");
    $s->admin->exec("DELETE FROM app_kv WHERE k LIKE 'nonce.%'");
    $s->admin->exec("DELETE FROM rate_limits WHERE bucket LIKE 'auth_google%' OR bucket LIKE 'join:%'");
};
$wipe();
register_shutdown_function($wipe);
hold_limits();
no_limits($s);
$boss = $s->signIn('seed-owner');
$s->run("UPDATE sessions SET elevated_until = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 30 MINUTE) WHERE user_id = (SELECT id FROM users WHERE google_sub = 'seed-owner')");
$t = $s->person('t1', 'teacher');
$x = $s->person('t2', 'teacher');
$s->run("UPDATE users SET class_limit = 10 WHERE google_sub LIKE 'seed-tc-t_'");
['at' => $at, 'code' => $code, 'class' => $class] = picture_class($t, ['login_mode' => 'both', 'name' => 'Twin Room', 'max_students' => 60]);
$cards = pasted($t, $at, "Tc Ann\nTc Bob\nTc Cid\nTc Dot\nTc Eve\nTc Fay\nTc Gus\nTc Hal\nTc Ian\nTc Joy\nTc Kit\nTc Lea");
$of = fn (string $public) => $s->row('SELECT * FROM users WHERE public_id = ?', [$public]);
$byId = fn (int $id) => $s->row('SELECT * FROM users WHERE id = ?', [$id]);
$game = function (int $id, string $began, int $coins) use ($s): void {
    $s->run("REPLACE INTO player_profiles (user_id, look_json, equip_json, porch_json, prefs_json, progress_json, created_at, updated_at) VALUES (?, '{}', '{}', '{}', '{}', '{}', ?, ?)", [$id, $began, $began]);
    $s->run('UPDATE wallets SET balance = ?, lifetime_earned = ? WHERE user_id = ?', [$coins, $coins, $id]);
};
$coins = fn (int $id): ?int => ($w = $s->row('SELECT balance FROM wallets WHERE user_id = ?', [$id])) ? (int) $w['balance'] : null;
/** A child who signed in with Google and typed a code. */
$googleKid = function (string $who, string $name, ?string $withCode = null) use ($s, $code): array {
    $b = $s->person($who, 'student', ['display_name' => $name, 'hd' => 'student.school.example', 'email_domain' => 'student.school.example', 'email_hmac' => hash('sha256', $who, true)]);
    $b->call('POST', '/me/class/join', ['code' => $withCode ?? $code])['status'] === 200 || throw new RuntimeException($b->last['text']);
    return [$b, $s->user($who)];
};
$merge = fn (string $sid, string $child, array $more = [], Browser|Pad|null $by = null, ?string $in = null) => ($by ?? $t)->call('POST', ($in ?? $at) . "/students/$sid/same-child", ['child' => $child] + $more);
$apart = fn (string $public, ?Browser $by = null) => ($by ?? $boss)->call('POST', "/owner/users/$public/take-apart", []);
$token = fn (Browser|Pad $b, array $who) => $google->token($b->call('POST', '/auth/nonce', [])['json']['nonce'], $who);
$person = fn (string $n) => ['sub' => "test-link-$n", 'email' => "pupil-$n@student.school.example", 'hd' => 'student.school.example', 'given_name' => 'Ann', 'family_name' => 'Rowe'];
$enter = function (array $who) use ($token): array {
    $p = new Pad();
    $r = $p->call('POST', '/auth/google', ['credential' => $token($p, $who)]);
    return [$r['status'], $r['json']['me']['user']['id'] ?? $r['json']['error']['code'] ?? $r['json']['state'] ?? null, $p];
};
$cid = fn (string $name): string => $cards[$name]['id'];

echo "== 1. who may make two children one\n";
[$g1b, $g1] = $googleKid('g1', 'Ann G.');
[$g2b, $g2] = $googleKid('g2', 'Bob G.');
same(404, $merge($g1['public_id'], $cid('Tc A.'), ['dry_run' => true], $x)['status'], 'another teacher: the class is not there for them');
same(403, $merge($g1['public_id'], $cid('Tc A.'), ['dry_run' => true], $g1b)['status'], 'the child itself');
same([409, 'same_needs_both'], said($merge($g1['public_id'], $g2['public_id'], ['dry_run' => true])), 'two Google children');
same([409, 'same_needs_both'], said($merge($cid('Tc A.'), $cid('Tc B.'), ['dry_run' => true])), 'two card children');
// a helper who may only look
$look = $s->person('look', 'teacher');
$s->run("INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES (?, ?, 'viewer', UTC_TIMESTAMP())", [$s->idOf($class), $s->user('look')['id']]);
$r = $merge($g1['public_id'], $cid('Tc A.'), ['dry_run' => true], $look);
same(403, $r['status'], 'a helper who may only look');
// a child of another class of the same teacher, and of another teacher
['at' => $at2, 'code' => $code2, 'class' => $class2] = picture_class($t, ['login_mode' => 'both', 'name' => 'Second Room']);
[$farb, $far] = $googleKid('far', 'Far F.', $code2);
same([409, 'not_in_class'], said($merge($cid('Tc A.'), $far['public_id'], ['dry_run' => true])), 'the other one is in another class of the same teacher');
same(404, $merge($far['public_id'], $cid('Tc A.'), ['dry_run' => true])['status'], '  and the same the other way round: not a student of this class');
same([409, 'not_in_class'], said($merge($far['public_id'], $cid('Tc A.'), ['dry_run' => true], null, $at2)), '  nor through the other class');
// a child who was taken out
$t->call('POST', "$at/students/{$g2['public_id']}/remove", []);
same([409, 'not_in_class'], said($merge($g2['public_id'], $cid('Tc B.'), ['dry_run' => true])), 'a child the teacher took out');
same([409, 'not_in_class'], said($merge($cid('Tc B.'), $g2['public_id'], ['dry_run' => true])), '  also as the other one');
// a paused child
$s->run("UPDATE users SET status = 'suspended' WHERE id = ?", [$g1['id']]);
same([409, 'not_in_class'], said($merge($g1['public_id'], $cid('Tc A.'), ['dry_run' => true])), 'a child the owner paused');
$s->run("UPDATE users SET status = 'active' WHERE id = ?", [$g1['id']]);
// an adult's id as the other one
same([409, 'not_in_class'], said($merge($cid('Tc A.'), $s->user('t2')['public_id'], ['dry_run' => true])), 'a teacher\'s id as the other one');
foreach (['', 'x', str_repeat('a', 13), "aaaaaaaaaaa'", ['a'], 12, null] as $junk) {
    $r = $merge($cid('Tc A.'), 'x', ['child' => $junk] + ['dry_run' => true]);
    in_array($r['status'], [409, 422], true) || ok(false, 'junk as the other child is refused', [$junk, $r['status'], $r['text']]);
}
ok(true, 'junk as the other child is refused each time (409 or 422, never 500)');

echo "== 2. what moves, and what is written down\n";
$ann = $of($cid('Tc A.'));
$game((int) $ann['id'], '2027-01-04 14:00:00', 40);
$game((int) $g1['id'], '2027-01-05 14:00:00', 9);
$lastAudit = (int) $s->row('SELECT COALESCE(MAX(id), 0) AS n FROM audit_log')['n'];
$r = $merge($g1['public_id'], $ann['public_id']);
same([200, true, 'pictures'], [$r['status'], $r['json']['done'], $r['json']['keeps']], 'the card child is kept (older game), the Google account goes to it');
$k = $of($ann['public_id']);
$g = $of($g1['public_id']);
same([null, null], [$k['email'], $g['email']], 'no address in either row (D32)');
same([40, 9], [$coins((int) $k['id']), $coins((int) $g['id'])], 'the coins are not added together: 40 stays 40, the 9 stay with the account that was put away');
$m = $s->row('SELECT * FROM student_merges WHERE gone_user_id = ?', [$g['id']]);
same(['gone_user_id', 'user_id', 'class_id', 'moved', 'old_name', 'merged_by', 'merged_at'], array_keys($m), 'the row about it holds two numbers, the class, what moved, the kept one\'s name before, who and when');
$lines = $s->admin->query("SELECT action, details FROM audit_log WHERE id > $lastAudit")->fetchAll();
$text = json_encode($lines);
same(false, str_contains($text, 'Ann') || str_contains($text, 'seed-tc-g1') || str_contains($text, '@'), 'the record of changes has no name, Google id or address about it');
note('  its lines', array_column($lines, 'details', 'action'));
same(401, $g1b->call('GET', '/me')['status'], 'the put-away account is signed out');
$b = $s->signIn('seed-tc-g1');
same($ann['public_id'], $b->call('GET', '/me')['json']['user']['id'], 'the Google account opens the card child\'s game now');
$stale = $s->signIn('seed-owner');
$s->run("UPDATE sessions SET elevated_until = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 MINUTE) WHERE id = (SELECT m FROM (SELECT MAX(id) AS m FROM sessions) q)");
same([403, 'sign_in_again'], [($r = $apart($ann['public_id'], $stale))['status'], $r['json']['error']['code'] ?? null], 'the way back needs the owner\'s sign-in of the last ten minutes');
same(403, $t->call('POST', "/owner/users/{$ann['public_id']}/take-apart", [])['status'], 'a teacher cannot take them apart');
same(403, $b->call('POST', "/owner/users/{$ann['public_id']}/take-apart", [])['status'], 'nor the child');

echo "== 3. can the Google account be taken off the kept child again, other than by the owner's way back?\n";
// SameChild::takeApart says in a comment: "A teacher's Undo Google may have taken it off since". Measured:
$r = $t->call('DELETE', "$at/students/{$ann['public_id']}/google-link", []);
note('the teacher presses "Undo Google" for the card child who got the Google account by a merge', said($r));
$r2 = $boss->call('DELETE', "/owner/google-links/{$ann['public_id']}", []);
note('the owner\'s own "Undo Google" for the same child', said($r2));
ok($r['status'] === 200 || $r2['status'] === 200, 'FINDING B1-3: after a merge, somebody other than "take apart" can take the Google account off the card child (after 30 days nobody can)', [said($r), said($r2)]);
$pad = new Pad();
same(200, $pad->signIn($code, 'Tc A.', $cards['Tc A.']['pictures'])['status'], 'the card child signs in with the card');
$other = $person('other');
$r = $pad->call('POST', '/me/google-link', ['credential' => $token($pad, $other)]);
same([409, 'has_google'], [$r['status'], $r['json']['error']['code'] ?? null], 'so the Google account on the kept child cannot be swapped for another one before the way back (no wrong account can be handed the put-away game)');
$r = $apart($ann['public_id']);
same(200, $r['status'], 'the owner takes the two apart');
$k = $of($ann['public_id']);
$g = $of($g1['public_id']);
same([[null, 'roster'], ['seed-tc-g1', 'active', 9]], [[$k['google_sub'], $k['auth_type']], [$g['google_sub'], $g['status'], $coins((int) $g['id'])]], 'each is what it was: the card child without Google, the Google child with its own game and 9 coins');

echo "== 4. the way back: twice, by the night job, after a deletion\n";
[$g3b, $g3] = $googleKid('g3', 'Cid G.');
$cidRow = $of($cid('Tc C.'));
$game((int) $cidRow['id'], '2027-01-04 14:00:00', 11);
$game((int) $g3['id'], '2027-01-05 14:00:00', 22);
same(200, $merge($g3['public_id'], $cidRow['public_id'])['status'], 'merged: Cid');
$two = $s->together([[$boss, 'POST', "/owner/users/{$cidRow['public_id']}/take-apart", []], [$boss, 'POST', "/owner/users/{$cidRow['public_id']}/take-apart", []]]);
$codes = array_map(fn ($r) => $r['status'], $two);
sort($codes);
same([200, 409], $codes, 'two presses at the same moment: one works, one finds nothing');
same(['active', 'seed-tc-g3', null], [$of($g3['public_id'])['status'], $of($g3['public_id'])['google_sub'], $of($cidRow['public_id'])['google_sub']], '  and both are what they were');
// 31 days later
same(200, $merge($g3['public_id'], $cidRow['public_id'])['status'], 'merged again');
Deletions::$folder = $dir;
$db = new Db(PrivateConfig::load("$clone/server", ''));
$s->run("UPDATE users SET deleted_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 31 DAY) WHERE id = ?", [$g3['id']]);
$night = new Nightly(PrivateConfig::load("$clone/server", ''), $db, time(), false, 120.0, true);
$done = $night->accounts();
note('the night job, with the put-away account closed 31 days ago', $done);
same([[], []], [$byId((int) $g3['id']), $s->row('SELECT * FROM student_merges WHERE gone_user_id = ?', [$g3['id']])], 'the put-away account and the row about the merge are gone');
same(['active', 'seed-tc-g3', 11], [$of($cidRow['public_id'])['status'], $of($cidRow['public_id'])['google_sub'], $coins((int) $cidRow['id'])], 'the kept child is untouched');
same([409, 'not_merged'], said($apart($cidRow['public_id'])), 'and there is no way back any more');
same(null, $boss->call('GET', "/owner/users/{$cidRow['public_id']}")['json']['merged'], '  the owner\'s page offers none');
$leftG3 = ChildData::leftovers($s->admin, (int) $g3['id'], [$g3['public_id'], 'Cid G.']);
same([], $leftG3, 'nothing of the put-away child is left anywhere in the database');
// 29 days: still there
[$g4b, $g4] = $googleKid('g4', 'Dot G.');
$dot = $of($cid('Tc D.'));
$game((int) $dot['id'], '2027-01-04 14:00:00', 5);
$game((int) $g4['id'], '2027-01-05 14:00:00', 6);
$merge($g4['public_id'], $dot['public_id']);
$s->run("UPDATE users SET deleted_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 29 DAY) WHERE id = ?", [$g4['id']]);
$night->accounts();
same('deleted', $byId((int) $g4['id'])['status'] ?? null, 'after 29 days the put-away account is still kept');
// a deletion request for the kept child, then the way back
ChildData::delete($db, (int) $dot['id'], 'request', time());
same([[], []], [$of($dot['public_id']), $byId((int) $g4['id'])], 'a deletion request for the kept child removes both at once');
same(404, $apart($dot['public_id'])['status'], '  and no way back brings either of them again');
$log = implode('', array_map(fn ($f) => is_file($f) ? (string) file_get_contents($f) : '', glob("$dir/*") ?: []));
ok(str_contains($log, hash('sha256', $g4['public_id'])) && str_contains($log, hash('sha256', $dot['public_id'])), '  both are in that list, so a backup put back loses them again', array_map('basename', glob("$dir/*") ?: []));
// a deletion request for the put-away one alone (the other child's parent asks)
[$g5b, $g5] = $googleKid('g5', 'Eve G.');
$eve = $of($cid('Tc E.'));
$game((int) $eve['id'], '2027-01-04 14:00:00', 5);
$game((int) $g5['id'], '2027-01-05 14:00:00', 6);
$merge($g5['public_id'], $eve['public_id']);
ChildData::delete($db, (int) $g5['id'], 'request', time());
same([[], 'active', 'seed-tc-g5'], [$byId((int) $g5['id']), $of($eve['public_id'])['status'], $of($eve['public_id'])['google_sub']], 'the put-away account deleted alone: the kept child stays, and keeps the Google account that came from it');
same([409, 'not_merged'], said($apart($eve['public_id'])), '  and there is nothing to take apart');
note('  -> a parent who asks to delete "my child\'s Google account" after a wrong merge: the Google sign-in still opens the other child\'s game until a teacher presses Undo Google');

echo "== 5. at the same moment\n";
[$g6b, $g6] = $googleKid('g6', 'Fay G.');
$fay = $of($cid('Tc F.'));
$gus = $of($cid('Tc G.'));
foreach ([$fay, $gus] as $c) {
    $game((int) $c['id'], '2027-01-04 14:00:00', 1);
}
$game((int) $g6['id'], '2027-01-05 14:00:00', 2);
$two = $s->together([[$t, 'POST', "$at/students/{$g6['public_id']}/same-child", ['child' => $fay['public_id']]], [$t, 'POST', "$at/students/{$g6['public_id']}/same-child", ['child' => $gus['public_id']]]]);
$codes = array_map(fn ($r) => $r['status'], $two);
sort($codes);
same([200, 409], $codes, 'one Google child merged with two card children at once: one wins');
same(1, (int) $s->row("SELECT COUNT(*) AS n FROM users WHERE google_sub = 'seed-tc-g6'")['n'], '  the Google id is in one row');
same(1, (int) $s->row('SELECT COUNT(*) AS n FROM student_merges WHERE gone_user_id = ?', [$g6['id']])['n'], '  and one merge is written down');
// a merge against sign-ins of the account that is put away
$off = 0;
for ($i = 0; $i < 6; $i++) {
    [, $gx] = $googleKid("r$i", "Race $i");
    $card = $of($cid(['Tc H.', 'Tc I.', 'Tc J.', 'Tc K.', 'Tc L.', 'Tc B.'][$i]));
    $game((int) $card['id'], '2027-01-04 14:00:00', 1);
    $game((int) $gx['id'], '2027-01-05 14:00:00', 2);
    $fresh = [];
    for ($n = 0; $n < 3; $n++) {
        $fresh[] = new Browser($s->sites[0] . '/api/v1');
    }
    $calls = [[$t, 'POST', "$at/students/{$gx['public_id']}/same-child", ['child' => $card['public_id']]]];
    foreach ($fresh as $f) {
        $calls[] = [$f, 'POST', '/auth/test', ['google_id' => "seed-tc-r$i"]];
    }
    $out = $s->together($calls);
    // whoever holds a session now: is it for an account that is closed?
    $live = (int) $s->row("SELECT COUNT(*) AS n FROM sessions x JOIN users u ON u.id = x.user_id WHERE u.id = ? AND x.revoked_at IS NULL", [$gx['id']])['n'];
    $goneNow = $byId((int) $gx['id']);
    if ($out[0]['status'] !== 200 || $goneNow['status'] !== 'deleted') {
        $off++;
        note("round $i: the merge", [$out[0]['status'], $out[0]['json']['error']['code'] ?? null, array_map(fn ($r) => $r['status'], array_slice($out, 1))]);
    }
    $live === 0 || note("round $i: sessions of the put-away account that were not ended (they are refused at the next call all the same: the account is closed)", $live);
}
same(0, $off, 'a merge against three sign-ins of the Google child, six rounds: the merge always goes through, and the account is closed');
finish();

<?php
/* "This is the same child" (finding B9): a card and a Google account that became two students of one class are one again, with the older game
   and both ways to sign in, and the owner can take them apart for 30 days.
   Usage: SNOWDAY_DEV_NAME=<name> php server/tests/roster/same_child_test.php */
declare(strict_types=1);
require __DIR__ . '/helpers.php';
require __DIR__ . '/../../bin/data/load.php';

use SnowDay\Bin\{ChildData, Deletions};
use SnowDay\Core\{Db, PrivateConfig};

$s = roster_school();
hold_limits();
$s->run("DELETE FROM rate_limits WHERE bucket LIKE 'join:%'");
$owner = $s->signIn('seed-owner');
$t = $s->person('t1', 'teacher');
$x = $s->person('t2', 'teacher');
['at' => $at, 'code' => $code, 'class' => $class] = picture_class($t, ['login_mode' => 'both', 'name' => 'Twin Room']);
$cards = pasted($t, $at, "Tc Ann\nTc Bob\nTc Cid\nTc Dot\nTc Eve");
$of = fn (string $public) => $s->row('SELECT * FROM users WHERE public_id = ?', [$public]);
$game = function (int $id, string $began, int $coins) use ($s): void {
    $s->run("INSERT INTO player_profiles (user_id, look_json, equip_json, porch_json, prefs_json, progress_json, created_at, updated_at) VALUES (?, '{}', '{}', '{}', '{}', '{}', ?, ?)", [$id, $began, $began]);
    $s->run('UPDATE wallets SET balance = ?, lifetime_earned = ? WHERE user_id = ?', [$coins, $coins, $id]);
};
/** A child who signed in with Google and typed the code. */
$google = function (string $who, string $name) use ($s, $code): array {
    $b = $s->person($who, 'student', ['display_name' => $name, 'hd' => 'student.school.example', 'email_domain' => 'student.school.example', 'email_hmac' => hash('sha256', $who, true)]);
    $b->call('POST', '/me/class/join', ['code' => $code])['status'] === 200 || throw new RuntimeException($b->last['text']);
    return [$b, $s->user($who)];
};
$merge = fn (string $sid, string $child, array $more = [], ?Browser $by = null) => ($by ?? $t)->call('POST', "$at/students/$sid/same-child", ['child' => $child] + $more);
$inClass = fn (): array => array_column(array_filter($t->call('GET', "$at/students?status=all")['json']['students'], fn ($c) => $c['status'] === 'active'), 'id');

echo "- the card's game is older: the Google account goes to it\n";
[$ga, $g] = $google('ga', 'Ann G.');
$ann = $of($cards['Tc A.']['id']);
$game((int) $ann['id'], '2027-01-04 14:00:00', 40);
$game((int) $g['id'], '2027-01-05 14:00:00', 9);
same(6, count($inClass()), 'the class has her twice');
$r = $merge($g['public_id'], $ann['public_id'], ['dry_run' => true]);
same([200, false, 'pictures', $ann['public_id'], 40, $g['public_id'], 9], [$r['status'], $r['json']['done'], $r['json']['keeps'], $r['json']['kept']['id'], $r['json']['kept']['coins'], $r['json']['put_away']['id'], $r['json']['put_away']['coins']], 'asked first: which game is kept');
same([6, 'seed-tc-ga'], [count($inClass()), $of($g['public_id'])['google_sub']], 'and nothing was done');
$r = $merge($g['public_id'], $ann['public_id']);
same([200, true, false], [$r['status'], $r['json']['done'], $r['json']['print_card']], 'done, and the printed card stays good');
$now = $of($ann['public_id']);
same(['google', 'seed-tc-ga', bin2hex($g['email_hmac']), null, 'Tc A.'], [$now['auth_type'], $now['google_sub'], bin2hex($now['email_hmac']), $now['email'], $now['display_name']], 'one child with the Google account, in its sealed form only, and the name of the card');
same([5, false], [count($inClass()), in_array($g['public_id'], $inClass(), true)], 'the class has her once');
$b = $s->signIn('seed-tc-ga');
same([200, $ann['public_id']], [($r = $b->call('GET', '/me'))['status'], $r['json']['user']['id']], 'Google signs her in');
$pad = new Pad();
same([200, $ann['public_id']], [($r = $pad->signIn($code, 'Tc A.', $cards['Tc A.']['pictures']))['status'], $r['json']['me']['user']['id'] ?? null], 'and so does the card: the same player');
same(401, $ga->call('GET', '/me')['status'], 'the other account is signed out');
same(['deleted', null, 'roster'], [($o = $of($g['public_id']))['status'], $o['google_sub'], $o['auth_type']], 'and closed, with nothing of Google left in it');

echo "- the owner takes them apart\n";
$r = $owner->call('GET', "/owner/users/{$ann['public_id']}");
ok($r['json']['merged']['display_name'] === 'Ann G.' && $r['json']['merged']['until'] - $r['json']['merged']['at'] === 30 * 86400000, 'the page of the child says so, for 30 days', $r['json']['merged']);
$r = $owner->call('POST', "/owner/users/{$ann['public_id']}/take-apart", []);
same([200, $g['public_id']], [$r['status'], $r['json']['other']], 'done');
$now = $of($ann['public_id']);
$o = $of($g['public_id']);
same([['roster', null, null], ['google', 'seed-tc-ga', 'active']], [[$now['auth_type'], $now['google_sub'], $now['email_hmac']], [$o['auth_type'], $o['google_sub'], $o['status']]], 'both are what they were');
same([6, 9, 40], [count($inClass()), (int) $s->row('SELECT balance FROM wallets WHERE user_id = ?', [$g['id']])['balance'], (int) $s->row('SELECT balance FROM wallets WHERE user_id = ?', [$ann['id']])['balance']], 'both in the class, each with its own coins');
same(401, $pad->call('GET', '/me')['status'], 'and both signed out');
same([409, 'not_merged'], said($owner->call('POST', "/owner/users/{$ann['public_id']}/take-apart", [])), 'a second press finds nothing');

echo "- the Google account's game is older: the card goes to it\n";
[$gb, $h] = $google('gb', 'Robert');
$bob = $of($cards['Tc B.']['id']);
$game((int) $h['id'], '2027-01-04 09:00:00', 70);
$game((int) $bob['id'], '2027-01-06 09:00:00', 3);
$t->call('PATCH', "$at/students/{$bob['public_id']}/settings", ['set' => ['q_grade_math' => 0]]);
$badge = $cards['Tc B.']['badge'];
$r = $merge($bob['public_id'], $h['public_id']);
same(['google', $h['public_id'], false], [$r['json']['keeps'], $r['json']['kept']['id'], $r['json']['print_card']], 'whichever of the two was opened');
$k = cards($t, $at)['Tc B.'] ?? null;
same([$h['public_id'], $cards['Tc B.']['pictures'], $badge], [$k['id'] ?? null, $k['pictures'] ?? null, $k['badge'] ?? null], 'the printed card is good: the same name, pictures and badge');
same(0, (int) $s->row('SELECT q_grade_math FROM student_settings WHERE user_id = ?', [$h['id']])['q_grade_math'], 'and what the teacher had set for him stays: level K');
$pad = new Pad();
same([200, $h['public_id']], [($r = $pad->signIn($code, 'Tc B.', $cards['Tc B.']['pictures']))['status'], $r['json']['me']['user']['id'] ?? null], 'the card opens the older game');
$owner->call('POST', "/owner/users/{$h['public_id']}/take-apart", []);
same(['Robert', 'Tc B.', 200], [$of($h['public_id'])['display_name'], $of($bob['public_id'])['display_name'], (new Pad())->signIn($code, 'Tc B.', $cards['Tc B.']['pictures'])['status']], 'apart again: each has its name, and the card is back');
same($bob['public_id'], cards($t, $at)['Tc B.']['id'] ?? null, 'with its first owner');

echo "- both have a card\n";
[$gc, $i] = $google('gc', 'Cid Goog');
$t->call('POST', "$at/students/{$i['public_id']}/roster/reset", []);
$game((int) $i['id'], '2027-01-04 09:00:00', 5);
$cid = $of($cards['Tc C.']['id']);
$r = $merge($i['public_id'], $cid['public_id']);
same(['google', true], [$r['json']['keeps'], $r['json']['print_card']], 'the kept one has a card of its own: print that');
same([409, 'names_again'], said((new Pad())->signIn($code, 'Tc C.', $cards['Tc C.']['pictures'])), 'the old card is out');

echo "- the Google account alone can be taken off again, by the teacher and by the owner, at any time\n";
$undo = fn (string $sid, ?Browser $by = null) => ($by ?? $t)->call('DELETE', "$at/students/$sid/google-link", []);
$apart = fn (string $sid) => $owner->call('POST', "/owner/users/$sid/take-apart", []);
$face = fn (string $public): array => [($u = $of($public))['auth_type'] ?? null, $u['google_sub'] ?? null, $u['status'] ?? null];
$night = function () use ($s): void {          // what the nightly job does with a closed account after its 30 days
    $db = new Db(PrivateConfig::load(dirname(__DIR__, 2), ''));
    require_once __DIR__ . '/../../bin/data/load.php';
    Deletions::$folder = sys_get_temp_dir();
    foreach ($s->admin->query("SELECT u.id FROM users u JOIN student_merges m ON m.gone_user_id = u.id WHERE m.merged_at < UTC_TIMESTAMP() - INTERVAL 30 DAY")->fetchAll() as $r) {
        ChildData::delete($db, (int) $r['id'], 'closed', time(), 'system');
    }
    @unlink(sys_get_temp_dir() . '/deletions.log');
};
/** A card child and a Google child, whose games began on these days, made one. @return array{array, array, array} card child, Google child, reply */
$pair = function (string $who, string $name, string $cardDay, string $googleDay) use ($t, $at, $google, $game, $merge, $of): array {
    $card = pasted($t, $at, $name);
    $card = $card[explode(' ', $name)[0] . ' ' . explode(' ', $name)[1][0] . '.'];
    [, $g] = $google($who, "$who Goog");
    $game((int) $of($card['id'])['id'], $cardDay, 11);
    $game((int) $g['id'], $googleDay, 22);
    $r = $merge($g['public_id'], $card['id']);
    $r['status'] === 200 || throw new RuntimeException($r['text']);
    return [$card, $g, $r['json']];
};
$longAgo = function (array $g) use ($s): void {          // the merge and the link it made have the same time
    $old = $s->row('SELECT user_id, merged_at, merged_at - INTERVAL 31 DAY AS long_ago FROM student_merges WHERE gone_user_id = ?', [$g['id']]);
    $s->run('UPDATE google_links SET approved_at = ? WHERE user_id = ? AND approved_at = ?', [$old['long_ago'], $old['user_id'], $old['merged_at']]);
    $s->run('UPDATE student_merges SET merged_at = ? WHERE gone_user_id = ?', [$old['long_ago'], $g['id']]);
};
$enter = fn (array $card, string $name) => (new Pad())->signIn($code, $name, $card['pictures'])['status'];
$rows = fn (): array => array_column($t->call('GET', "$at/google-links")['json']['students'], null, 'id');

[$c1, $g1] = $pair('m1', 'Uno Xa', '2027-01-04 09:00:00', '2027-01-05 09:00:00');
$row = $rows()[$c1['id']];
same([true, 'm1 Goog', 'student'], [$row['linked'] !== null, $row['linked']['google_name'], $row['linked']['google_account']], 'merged: the panel shows the Google account as added, with Undo');
ok(abs($row['apart_until'] - (time() + 30 * 86400) * 1000) < 60000, 'and until when the owner can take the two apart');
same(200, $undo($c1['id'])['status'], 'before the 30 days: Undo Google works');
same([['roster', null, 'active'], 200, 11], [$face($c1['id']), $enter($c1, 'Uno X.'), (int) $s->row('SELECT balance FROM wallets WHERE user_id = ?', [$of($c1['id'])['id']])['balance']], 'the card and the game stay');
same([['google', 'seed-tc-m1', 'deleted'], false], [$face($g1['public_id']), str_contains($s->person('nobody')->call('GET', '/me')['text'], 'm1 Goog')], 'the Google account waits with the put-away game');
same([409, 'not_linked'], said($undo($c1['id'])), 'a second press');
same([null, null], [$rows()[$c1['id']]['linked'], $rows()[$c1['id']]['apart_until']], 'card only: nothing to undo');
same(200, $apart($c1['id'])['status'], 'the owner can still take them apart');
same([['roster', null, 'active'], ['google', 'seed-tc-m1', 'active'], 200, $g1['public_id'], 22], [$face($c1['id']), $face($g1['public_id']), $enter($c1, 'Uno X.'), $s->signIn('seed-tc-m1')->call('GET', '/me')['json']['user']['id'],
    (int) $s->row('SELECT balance FROM wallets WHERE user_id = ?', [$g1['id']])['balance']], 'two students, each with their own game and way in');
same([[409, 'not_linked'], [409, 'not_linked']], [said($undo($c1['id'])), said($undo($g1['public_id']))], 'taken apart: neither the card child nor the Google child has anything to undo');

[$c2, $g2] = $pair('m2', 'Dos Xa', '2027-01-05 09:00:00', '2027-01-04 09:00:00');
same([['google', 'seed-tc-m2', 'active'], 200], [$face($g2['public_id']), $enter($c2, 'Dos X.')], 'the older game was the one of Google: it has the card now');
same([200, ['roster', null, 'active'], 200, 22], [$undo($g2['public_id'])['status'], $face($g2['public_id']), $enter($c2, 'Dos X.'), (int) $s->row('SELECT balance FROM wallets WHERE user_id = ?', [$g2['id']])['balance']], 'Undo Google: the card opens the older game all the same');
same([200, ['google', 'seed-tc-m2', 'active'], ['roster', null, 'active'], 200], [$apart($g2['public_id'])['status'], $face($g2['public_id']), $face($c2['id']), $enter($c2, 'Dos X.')], 'taken apart after it: the Google account is back with its own game, and the card with its own');
same([409, 'not_linked'], said($undo($g2['public_id'])), 'and it is not undone then: it is that child\'s only way in');

[$c3, $g3] = $pair('m3', 'Tres Xa', '2027-01-04 09:00:00', '2027-01-05 09:00:00');
$longAgo($g3);
$night();
same([[], null, true, null], [$of($g3['public_id']), ($r = $rows()[$c3['id']])['apart_until'], $r['linked'] !== null, $r['linked']['google_name']], 'after 30 days the put-away game is gone, and the name it had');
same([[409, 'not_merged'], 200, ['roster', null, 'active'], 200], [said($apart($c3['id'])), $owner->call('DELETE', "/owner/google-links/{$c3['id']}", [])['status'], $face($c3['id']), $enter($c3, 'Tres X.')], 'no taking apart, but the Google account still comes off, here by the owner; card and game stay');
same([], $s->row("SELECT id FROM users WHERE google_sub = 'seed-tc-m3'"), 'nothing of it is kept');

[$c4, $g4] = $pair('m4', 'Four Xa', '2027-01-04 09:00:00', '2027-01-05 09:00:00');
$undo($c4['id']);
$longAgo($g4);
$night();
same([[], [409, 'not_merged'], ['roster', null, 'active']], [$s->row("SELECT id FROM users WHERE google_sub = 'seed-tc-m4'"), said($apart($c4['id'])), $face($c4['id'])], 'taken off, then 30 days: the waiting Google account goes with the put-away game');

[$c5, $g5] = $pair('m5', 'Five Xa', '2027-01-04 09:00:00', '2027-01-05 09:00:00');
$undo($c5['id']);
$s->run("UPDATE users SET auth_type = 'google', google_sub = 'seed-tc-later', email_hmac = UNHEX(SHA2('later', 256)) WHERE public_id = ?", [$c5['id']]);           // a teacher said yes to another Google account since
$apart($c5['id']);
same([['google', 'seed-tc-later', 'active'], ['google', 'seed-tc-m5', 'active']], [$face($c5['id']), $face($g5['public_id'])], 'another Google account added after the undo stays with the card child; the put-away game gets its own back, never that one');
$s->run("UPDATE users SET auth_type = 'roster', google_sub = NULL, email_hmac = NULL WHERE public_id = ?", [$c5['id']]);

echo "- a class deleted after a merge\n";
['at' => $da, 'code' => $dc, 'class' => $dclass] = picture_class($t, ['login_mode' => 'both', 'name' => 'Gone Room']);
$two = pasted($t, $da, "Tc Kay\nTc Lou");
$gids = [];
foreach (['Tc K.' => 'k1', 'Tc L.' => 'l1'] as $name => $who) {
    $b = $s->person($who, 'student', ['display_name' => $who, 'hd' => 'student.school.example', 'email_domain' => 'student.school.example', 'email_hmac' => hash('sha256', $who, true)]);
    $b->call('POST', '/me/class/join', ['code' => $dc]);
    $game((int) $of($two[$name]['id'])['id'], '2027-01-04 09:00:00', 1);
    $gids[$name] = $s->user($who)['public_id'];
    $t->call('POST', "$da/students/{$gids[$name]}/same-child", ['child' => $two[$name]['id']])['status'] === 200 || throw new RuntimeException($t->last['text']);
}
$t->call('DELETE', "$da/students/{$two['Tc L.']['id']}/google-link", []);
$t->call('POST', "$da/archive", []);
$t->call('DELETE', $da, ['confirm' => 'Gone Room']);
same([['google', 'seed-tc-k1', 'active'], []], [$face($two['Tc K.']['id']), $of($gids['Tc K.'])], 'a merged child with Google keeps the account; the put-away game goes with the class');
same([[], []], [$of($two['Tc L.']['id']), $of($gids['Tc L.'])], 'a child with only the card goes with the class, and the put-away game too: nobody is left closed for ever');
same([409, 'not_merged'], said($apart($two['Tc K.']['id'])), 'so there is nothing left to take apart');

echo "- refusals\n";
$dot = $cards['Tc D.']['id'];
$eve = $cards['Tc E.']['id'];
same([409, 'same_needs_both'], said($merge($dot, $eve)), 'two cards are two children');
same([409, 'not_in_class'], said($merge($dot, $dot)), 'not with itself');
same([409, 'not_in_class'], said($merge($dot, 'zzzzzzzzzzzz')), 'nobody');
['at' => $xa, 'code' => $xc] = picture_class($x, ['login_mode' => 'both']);
$far = $s->person('far', 'student', ['hd' => 'student.school.example', 'email_domain' => 'student.school.example']);
$far->call('POST', '/me/class/join', ['code' => $xc]);
same([409, 'not_in_class'], said($merge($dot, $s->user('far')['public_id'])), 'a child of another class, who is not told apart from nobody');
same(404, $merge($dot, $eve, [], $x)['status'], 'another teacher');
same(422, $merge($dot, $eve, ['keep' => 'x'])['status'], 'a field nobody knows');

echo "- deleting the child takes the account that was put away along\n";
[$gd, $j] = $google('gd', 'Dot G.');
$merge($j['public_id'], $dot);
$dir = sys_get_temp_dir() . '/sd-same-' . bin2hex(random_bytes(4));
mkdir($dir, 0700);
Deletions::$folder = $dir;
$db = new Db(PrivateConfig::load(dirname(__DIR__, 2), ''));
$undo($dot);                      // its Google account waits in the other one now
ChildData::delete($db, (int) $of($dot)['id'], 'request', time());
same([[], []], [$of($dot), $of($j['public_id'])], 'both are gone, not one of them in 30 days');
same([[404, 'not_found'], 404, []], [said($apart($dot)), $undo($dot)['status'], $s->row("SELECT id FROM users WHERE google_sub = 'seed-tc-gd'")], 'no button brings anything of them back');
exec('rm -rf ' . escapeshellarg($dir));
finish();

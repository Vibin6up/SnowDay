<?php
/* Pictures for children who came with Google, and Google for children who came with pictures (D89): asking, the teacher's yes and no,
   undo, who may do what, takeover, and many at the same moment. */
declare(strict_types=1);
require __DIR__ . '/../auth/helpers.php';

// A config of its own, with the pretend Google in it. Set before the school is made, which takes it from here.
$google = new PretendGoogle('k1');
$dir = sys_get_temp_dir() . '/snowday-link-' . bin2hex(random_bytes(6));
mkdir($dir, 0700);
register_shutdown_function(fn () => exec('rm -rf ' . escapeshellarg($dir)));
file_put_contents("$dir/config.php", '<?php return ' . var_export(['google_client_id' => CLIENT_ID, 'google_keys' => $google->keySet(), 'owner_email' => 'boss@example.test'] + require test_config_path(), true) . ';');
putenv("SNOWDAY_CONFIG=$dir/config.php");
require __DIR__ . '/helpers.php';

use SnowDay\Auth\{GoogleLink, Identity, RosterNames};
use SnowDay\Classes\Work;

$s = roster_school(4);
$wipe = function () use ($s): void {
    $s->admin->exec("DELETE FROM users WHERE google_sub LIKE 'test-link-%'");
    $s->admin->exec("DELETE FROM role_preassignments WHERE email_hint = 'li…@link-test.example'");
    $s->admin->exec("DELETE FROM app_kv WHERE k LIKE 'nonce.%'");
    $s->admin->exec("DELETE FROM rate_limits WHERE bucket LIKE 'auth_google%'");
};
$wipe();
register_shutdown_function($wipe);
$t = $s->person('t1', 'teacher');
$x = $s->person('t2', 'teacher');
$s->run("UPDATE users SET class_limit = 30 WHERE google_sub = 'seed-tc-t1'");
$clean = function () use ($s): void {
    hold_limits();
    no_limits($s);
    $s->run("DELETE FROM rate_limits WHERE bucket LIKE 'join:%' OR bucket LIKE 'auth_google%'");
};
$clean();
$at_ = fn (string $public) => $s->row('SELECT * FROM users WHERE public_id = ?', [$public]);
$link = fn (string $public) => $s->row('SELECT l.* FROM google_links l JOIN users u ON u.id = l.user_id WHERE u.public_id = ?', [$public]);
$acts = fn (string $public) => array_column($s->admin->query("SELECT action FROM audit_log WHERE action LIKE 'google_link.%' AND target_id = " . (int) $at_($public)['id'] . ' ORDER BY id')->fetchAll(), 'action');
/** A Google account. Gmail unless said otherwise. */
$person = fn (string $n, string $given = 'Maya', string $family = 'Rivera', ?string $hd = null, ?string $email = null) =>
    ['sub' => "test-link-$n", 'email' => $email ?? "private-$n@" . ($hd ?? 'gmail.com'), 'hd' => $hd, 'given_name' => $given, 'family_name' => $family];
$token = fn (Browser|Pad $b, array $who) => $google->token($b->call('POST', '/auth/nonce', [])['json']['nonce'], $who);
$ask = fn (Browser|Pad $b, array $who) => $b->call('POST', '/me/google-link', ['credential' => $token($b, $who)]);
$enter = function (array $who) use ($token): array {
    $p = new Pad();
    $r = $p->call('POST', '/auth/google', ['credential' => $token($p, $who)]);
    return [$r['status'], $r['json']['me']['user']['id'] ?? $r['json']['error']['code'] ?? $r['json']['state'] ?? null, $p];
};
$rows = fn (Browser|Pad $who, string $at) => array_column($who->call('GET', "$at/google-links")['json']['students'], null, 'id');

echo "- pictures for a child who came with Google\n";
['at' => $at, 'code' => $code, 'class' => $class] = picture_class($t, ['login_mode' => 'both']);
$cards = pasted($t, $at, "Maya Rowe\nLeo Kim\nZoe Ash\nBen Fox\nAda Orr\nSam Pine");
$g = as_pad($s->person('g1'));                          // "Maya R." too
$g->call('POST', '/me/class/join', ['code' => $code]);
$gid = $s->user('g1')['public_id'];
$s->run('UPDATE wallets SET balance = 77 WHERE user_id = ?', [$s->user('g1')['id']]);
same([1, [$gid]], [count(array_filter((new Pad())->names($code), fn ($h, $n) => $n === 'Maya R.', ARRAY_FILTER_USE_BOTH)), $t->call('GET', "$at/roster")['json']['no_card']], 'not on the pad yet, and the class page knows');
$before = cards($t, $at);
$leo = new Pad();
$leo->signIn($code, 'Leo K.', $cards['Leo K.']['pictures']);
$r = $t->call('POST', "$at/roster/give-all", []);
$all = array_column($r['json']['cards'], null, 'display_name');
same([200, $code, [$gid], 7], [$r['status'], $r['json']['code'], $r['json']['made'], count($all)], 'a card for everybody who has none');
same([$gid, false, 3], [$all['Maya R. 2']['id'], $all['Maya R. 2']['locked'], count($all['Maya R. 2']['pictures'])], 'a namesake is in the class: "Maya R. 2", as in a pasted list');
same($before, array_diff_key($all, ['Maya R. 2' => 0]), 'all other cards are as they were');
same([200, 200], [$leo->call('GET', '/me')['status'], $g->call('GET', '/me')['status']], 'and nobody is signed out');
same([200, []], [($r = $t->call('POST', "$at/roster/give-all", []))['status'], $r['json']['made']], 'pressed again: nothing to do');
$p = new Pad();
$r = $p->signIn($code, 'Maya R. 2', $all['Maya R. 2']['pictures']);
same([200, $gid, 77], [$r['status'], $r['json']['me']['user']['id'], (int) $s->row('SELECT balance FROM wallets WHERE user_id = ?', [$at_($r['json']['me']['user']['id'])['id']])['balance']], 'the pictures lead to the same account, with its coins');
same($gid, $s->signIn('seed-tc-g1')->call('GET', '/me')['json']['user']['id'], 'and so does Google');
$row = $at_($gid);
same(['google', 'seed-tc-g1', null], [$row['auth_type'], $row['google_sub'], $row['email']], 'which it still is');
for ($i = 0; $i < 5; $i++) {
    $r = $p->signIn($code, 'Maya R. 2', wrong($all['Maya R. 2']['pictures']));
}
same([423, 'locked'], said($r), 'five wrong tries lock these pictures as well');
same([['unlocked' => 1], 200], [$t->call('POST', "$at/roster/$gid/unlock", [])['json'], $p->signIn($code, 'Maya R. 2', $all['Maya R. 2']['pictures'])['status']], 'unlock');
$card = $t->call('POST', "$at/students/$gid/roster/reset", [])['json']['card'];
same([401, 401, 200], [$p->call('GET', '/me')['status'], $p->signIn($code, 'Maya R. 2', $all['Maya R. 2']['pictures'])['status'], $p->signIn($code, 'Maya R. 2', $card['pictures'])['status']], 'new pictures end the old ones and the sessions');
$g2 = as_pad($s->person('g2', 'student', ['display_name' => 'Frosty Fox']));
$g2->call('POST', '/me/class/join', ['code' => $code]);
$r = $t->call('POST', "$at/students/{$s->user('g2')['public_id']}/roster/reset", []);
same([200, 'Frosty Fox', 200], [$r['status'], $r['json']['card']['display_name'], $g2->call('GET', '/me')['status']], 'for one child: the first pictures sign nobody out');
$g3 = as_pad($s->person('g3', 'student', ['display_name' => 'Ivy J.']));
$g3->call('POST', '/me/class/join', ['code' => $code]);
same(9, count($t->call('POST', "$at/roster/reset-all", [])['json']['cards']), 'new cards for all: also for the one without');
same([['Maya R. 3', 'Ivy J.', 'Abcdefghijklmn Opqrst 10'], 24], [[RosterNames::free('Maya R.', ['maya r.', 'Maya R. 2']), RosterNames::free('Ivy J.', []),
    RosterNames::free('Abcdefghijklmn Opqrstu', ['Abcdefghijklmn Opqrstu', ...array_map(fn ($n) => "Abcdefghijklmn Opqrstu $n", range(2, 9))])],
    mb_strlen(RosterNames::free('Abcdefghijklmnopqrstuvwx', ['abcdefghijklmnopqrstuvwx']))], 'the next free number, 24 letters at most');
$cards = cards($t, $at);
$s->run("UPDATE users SET role = 'teacher', approval = 'pending' WHERE google_sub = 'seed-tc-g3'");
ok(!isset((new Pad())->names($code)['Ivy J.']) && !isset(cards($t, $at)['Ivy J.']), 'an account that is no student is on no list, whatever is left of it');
$s->run("UPDATE users SET role = 'student', approval = 'none' WHERE google_sub = 'seed-tc-g3'");

echo "- a child asks, the teacher says yes\n";
$clean();
$maya = $cards['Maya R.'];
$mid = $maya['id'];
$m = new Pad();
$m->signIn($code, 'Maya R.', $maya['pictures']);
$s->run('UPDATE wallets SET balance = 55 WHERE user_id = ?', [$at_($mid)['id']]);
same(['google' => false, 'waiting' => null, 'can_ask' => true], $m->call('GET', '/me/google-link')['json'], 'she may ask');
$mine = $person('maya', 'Maya', 'Rowe', 'school.example', '123456@student.school.example');
$r = $ask($m, $mine);
same([202, ['state', 'asked_at', 'expires_at', 'google_name', 'own_player'], 'waiting', 'Maya R.'], [$r['status'], array_keys($r['json']), $r['json']['state'], $r['json']['google_name']], 'asked');
$askReply = $r['text'];
ok(abs($r['json']['expires_at'] - (time() + 14 * 86400) * 1000) < 60000, 'for 14 days');
same([null, null, 'roster'], [$at_($mid)['google_sub'], $at_($mid)['email_hmac'], $at_($mid)['auth_type']], 'nothing about the child has changed');
$l = $link($mid);
same(['pending', 'test-link-maya', 'student.school.example', 'school.example', 'student', 'child'], [$l['state'], $l['google_sub'], $l['email_domain'], $l['hd'], $l['google_account'], $l['started']], 'the request holds what an account holds of Google');
ok($l['email_hmac'] === Identity::fingerprintOf($mine['email'], roster_app()->config), 'the address as a keyed fingerprint only');
same([403, 'google_waiting'], array_slice($enter($mine), 0, 2), 'signing in with it has to wait, and makes no account of its own');
same([], $s->row("SELECT id FROM users WHERE google_sub = 'test-link-maya'"), 'none');
same([false, true], [$m->call('GET', '/me/google-link')['json']['can_ask'], $m->call('GET', '/me/google-link')['json']['waiting'] !== null], 'the child sees that it waits');
same([409, 'link_waiting'], said($ask($m, $person('other'))), 'a second request does not take the place of the first');
$see = $rows($t, $at)[$mid];
$req = $see['request'];
same([false, true, null, ['id', 'asked_at', 'expires_at', 'started_by', 'google_name', 'google_account', 'own_player'], 'child', 'Maya R.', 'student'], [$see['google'], $see['pictures'], $see['linked'], array_keys($req), $req['started_by'], $req['google_name'],
    $req['google_account']], 'the teacher sees for whom, when, the profile name, and that it is a student ending');
same(1, $t->call('GET', $at)['json']['google_waiting'], 'and a number on the class');
$r = $t->call('POST', "$at/students/$mid/google-link/{$req['id']}/approve", []);
same([200, true, false, 'Maya R.'], [$r['status'], $r['json']['google'], $r['json']['removed_empty_player'], $r['json']['linked']['google_name']], 'yes, and what can be undone');
same(200, $m->call('GET', '/me')['status'], 'the child plays on');
$in = $enter($mine);
same([200, $mid, 55], [$in[0], $in[1], (int) $s->row('SELECT balance FROM wallets WHERE user_id = ?', [$at_($mid)['id']])['balance']], 'Google now leads to the same child, with the coins');
same(200, (new Pad())->signIn($code, 'Maya R.', $maya['pictures'])['status'], 'the pictures work as before');
$row = $at_($mid);
same(['google', 'test-link-maya', null, 'school.example', 'Maya R.'], [$row['auth_type'], $row['google_sub'], $row['email'], $row['hd'], $row['display_name']], 'one account; no address; the name stays');
$l = $link($mid);
same(['linked', null, null, null, null, (int) $s->user('t1')['id']], [$l['state'], $l['google_sub'], $l['email_hmac'], $l['email_domain'], $l['hd'], (int) $l['approved_by']], 'the request keeps nothing twice');
$see = $rows($t, $at)[$mid];
same([true, null, 'Maya R.', 0], [$see['google'], $see['request'], $see['linked']['google_name'], $t->call('GET', $at)['json']['google_waiting']], 'the page shows the link');
same([409, 'has_google'], said($ask($m, $person('second'))), 'one Google account for a child');
same([409, 'link_gone'], said($t->call('POST', "$at/students/$mid/google-link/{$req['id']}/approve", [])), 'the same yes twice');
same(['google_link.asked', 'google_link.approved'], $acts($mid), 'both are in the log');

echo "- undo\n";
same([200, ['google' => false, 'can_sign_in' => true]], [($r = $t->call('DELETE', "$at/students/$mid/google-link", []))['status'], $r['json']], 'undone');
same([401, 401], [$m->call('GET', '/me')['status'], $in[2]->call('GET', '/me')['status']], 'every session of the child ends');
$row = $at_($mid);
same(['roster', null, null, null, 'school.example', []], [$row['auth_type'], $row['google_sub'], $row['email_hmac'], $row['email_domain'], $row['hd'], $link($mid)], 'nothing of the Google account is left');
same([], $s->row("SELECT id FROM users WHERE google_sub = 'test-link-maya'"), 'and no account stands there for it');
$again = $enter($mine);
ok($again[0] === 200 && $again[1] !== $mid, 'that school account is a new player now, like any other of the school, and never this child');
same(200, $m->signIn($code, 'Maya R.', $maya['pictures'])['status'], 'the pictures still lead to her');
$r = $ask($m, $mine);
same([202, 'empty'], [$r['status'], $r['json']['own_player']], 'and it can still be added again: that player is empty');
$m->call('DELETE', '/me/google-link', []);
$s->run("DELETE FROM users WHERE google_sub = 'test-link-maya'");
same([409, 'not_linked'], said($t->call('DELETE', "$at/students/$mid/google-link", [])), 'twice');
same([409, 'not_linked'], said($t->call('DELETE', "$at/students/$gid/google-link", [])), 'a child who joined with Google cannot lose the account that way');
same('seed-tc-g1', $at_($gid)['google_sub'], 'and has not');

echo "- no, and taking it back\n";
$clean();
$ask($m, $mine);
$req = $rows($t, $at)[$mid]['request'];
same([200, ['google' => false], []], [($r = $t->call('POST', "$at/students/$mid/google-link/{$req['id']}/refuse", []))['status'], $r['json'], $link($mid)], 'refused: nothing is kept');
same(409, $t->call('POST', "$at/students/$mid/google-link/{$req['id']}/approve", [])['status'], 'and cannot be approved after');
$ask($m, $mine);
$old = $rows($t, $at)[$mid]['request']['id'];
same([204, null], [$m->call('DELETE', '/me/google-link', [])['status'], $rows($t, $at)[$mid]['request']], 'the child takes it back');
$ask($m, $person('leo', 'Leo', 'Kim'));
$new = $rows($t, $at)[$mid]['request'];
same(['Leo K.', 'personal'], [$new['google_name'], $new['google_account']], "a classmate with her pictures asks with his own: the teacher sees whose it is");
same([409, 'link_gone'], said($t->call('POST', "$at/students/$mid/google-link/$old/approve", [])), 'and a yes meant for the first request does not fall on this one');
same([409, 'link_gone'], said($t->call('POST', "$at/students/{$cards['Zoe A.']['id']}/google-link/{$new['id']}/approve", [])), 'nor does one at another child');
$s->run("UPDATE google_links SET expires_at = '2026-01-01 00:00:00' WHERE public_id = ?", [$new['id']]);
same([null, 0, 409, null], [$rows($t, $at)[$mid]['request'], $t->call('GET', $at)['json']['google_waiting'], $t->call('POST', "$at/students/$mid/google-link/{$new['id']}/approve", [])['status'],
    $m->call('GET', '/me/google-link')['json']['waiting']], 'after 14 days: as if never asked');
same('needs_role', $enter($person('leo', 'Leo', 'Kim'))[1], 'nor does it hold back that Google account');
same([1, []], [GoogleLink::tidy(roster_app()->db), $link($mid)], 'and it is cleared away');
$odd = $person('odd', 'shit', '123');
$ask($m, $odd);
same(null, $rows($t, $at)[$mid]['request']['google_name'], 'a profile name that cannot be used is not shown');
$m->call('DELETE', '/me/google-link', []);
same(['google_link.asked', 'google_link.approved', 'google_link.undone', 'google_link.asked', 'google_link.cancelled', 'google_link.asked', 'google_link.refused', 'google_link.asked', 'google_link.cancelled', 'google_link.asked', 'google_link.asked', 'google_link.cancelled'], $acts($mid), 'every step is in the log');

echo "- Google accounts that belong to somebody\n";
$zoe = new Pad();
$zoe->signIn($code, 'Zoe A.', $cards['Zoe A.']['pictures']);
$zid = $cards['Zoe A.']['id'];
$plain = $at_($zid);
$make = function (string $n, string $role, array $more) use ($s, $person): array {
    $who = $person($n);
    $row = $more + ['public_id' => SnowDay\Auth\Accounts::publicId(), 'google_sub' => $who['sub'], 'role' => $role, 'role_source' => 'question', 'display_name' => 'Maya R.', 'email_hmac' => Identity::fingerprintOf($who['email'], roster_app()->config),
        'email' => $role === 'student' ? null : $who['email'], 'approval' => $role === 'student' ? 'none' : 'approved', 'created_at' => gmdate('Y-m-d H:i:s')];
    $s->run('INSERT INTO users (' . implode(', ', array_keys($row)) . ') VALUES (' . implode(', ', array_fill(0, count($row), '?')) . ')', array_values($row));
    return $who;
};
$texts = [];
foreach (['a teacher' => ['teacher', []], 'a waiting adult' => ['parent', ['approval' => 'pending']], 'a denied adult' => ['teacher', ['approval' => 'revoked']],
    'a paused student' => ['student', ['status' => 'suspended']], 'a closed account' => ['student', ['status' => 'deleted']], 'a paused adult' => ['parent', ['status' => 'suspended']]] as $what => [$role, $more]) {
    $clean();
    $who = $make('has' . count($texts), $role, $more);
    $had = $s->row('SELECT * FROM users WHERE google_sub = ?', [$who['sub']]);
    $r = $ask($zoe, $who);
    $texts[] = $r['text'];
    same([[409, 'google_taken'], [], $had], [said($r), $link($zid), $s->row('SELECT * FROM users WHERE google_sub = ?', [$who['sub']])], "of $what: refused, nothing changed");
}
same(1, count(array_unique($texts)), 'with the same words for each');
$clean();
$who = $person('has0');
same([409, 'google_taken'], said($ask($zoe, ['sub' => 'test-link-new-number'] + $who)), "a grown-up's address with another Google id");
$ask($m, $person('wanted'));
same([409, 'google_taken'], said($ask($zoe, $person('wanted'))), 'one that another child waits for');
$m->call('DELETE', '/me/google-link', []);
$rule = fn (string $domain, string $outcome) => $s->run("INSERT INTO domain_rules (domain, outcome, priority, note, created_at) VALUES (?, ?, 0, 'classes-test', UTC_TIMESTAMP())", [$domain, $outcome]);
$rule('staff.school.example', 'staff');
$rule('shut.example', 'blocked');
$s->run("INSERT INTO role_preassignments (email_hmac, email_hint, role, approval, created_at, expires_at) VALUES (?, 'li…@link-test.example', 'teacher', 'approved', UTC_TIMESTAMP(), '2099-01-01')", [Identity::fingerprintOf($person('soon')['email'], roster_app()->config)]);
foreach (['a staff ending' => $person('st', hd: 'school.example', email: 'ann@staff.school.example'), 'a staff ending Google does not vouch for' => $person('st2', email: 'ann@staff.school.example'), 'a blocked school' => $person('bl', hd: 'shut.example'),
    'a teacher named beforehand' => $person('soon'), "the owner's address" => $person('boss', hd: 'example.test', email: 'Boss@example.test')] as $what => $who) {
    $clean();
    same([[403, 'google_not_for_players'], []], [said($ask($zoe, $who)), $link($zid)], $what);
}
same($plain['google_sub'], $at_($zid)['google_sub'], 'Zoe is as she was');
$clean();
$later = $person('later');
$ask($zoe, $later);
$make('later', 'student', []);
$req = $rows($t, $at)[$zid]['request'];
$s->run("UPDATE users SET role = 'teacher', approval = 'pending' WHERE google_sub = 'test-link-later'");
same([[409, 'google_taken'], [], null], [said($t->call('POST', "$at/students/$zid/google-link/{$req['id']}/approve", [])), $link($zid), $at_($zid)['google_sub']], 'it became a grown-up\'s while it waited: the yes is refused and the request goes');
$clean();
$ask($zoe, $two = $person('two', hd: 'turned.example'));
$rule('turned.example', 'staff');
$req = $rows($t, $at)[$zid]['request'];
same([403, 'google_not_for_players'], said($t->call('POST', "$at/students/$zid/google-link/{$req['id']}/approve", [])), 'its ending became a staff ending while it waited');

echo "- Google's own checks, and trying without end\n";
$clean();
same([400, 'bad_token'], said($r = $zoe->call('POST', '/me/google-link', ['credential' => 'a.b.c'])), 'a token that is none');
$tk = $token($zoe, $person('nn'));
$jar = $zoe->cookies;
same(202, $zoe->call('POST', '/me/google-link', ['credential' => $tk])['status'], 'a good one');
$zoe->call('DELETE', '/me/google-link', []);
$zoe->cookies = $jar;
same([409, 'nonce_mismatch'], said($zoe->call('POST', '/me/google-link', ['credential' => $tk])), 'works once');
ok(!isset($zoe->cookies['sd_nonce']), 'and its cookie goes');
same(422, $zoe->call('POST', '/me/google-link', [])['status'], 'nothing sent');
$clean();
$got = [];
for ($i = 0; $i < 6; $i++) {
    $got[] = said($ask($zoe, $person('has0')))[1];
}
same([...array_fill(0, 5, 'google_taken'), 'slow_down'], $got, 'five tries in a quarter of an hour for one child');
same([429, 200], [$t->call('POST', "$at/students/$zid/google-link", ['credential' => $token($t, $person('has0'))])['status'], $zoe->call('POST', '/me/class/look', ['code' => $code])['status']], "the teacher's screen shares them; class codes are counted apart");
$lonely = as_pad($s->person('g4', 'student', ['google_sub' => 'seed-tc-g4']));
$s->run("UPDATE users SET auth_type = 'roster', google_sub = NULL, display_name = 'Tc Lone' WHERE google_sub = 'seed-tc-g4'");
same([[409, 'no_class'], false], [said($ask($lonely, $person('lone'))), $lonely->call('GET', '/me/google-link')['json']['can_ask']], 'a child without a class has nobody who could say yes');

echo "- from the teacher's screen\n";
$clean();
$ben = $cards['Ben F.']['id'];
$r = $t->call('POST', "$at/students/$ben/google-link", ['credential' => $token($t, $person('ben', 'Ben', 'Fox'))]);
same([202, 'waiting', 'teacher', 'Ben F.'], [$r['status'], $r['json']['state'], $r['json']['request']['started_by'], $r['json']['request']['google_name']], 'the child signs in there: a request like any other');
same([null, 200], [$at_($ben)['google_sub'], $t->call('GET', '/me')['status']], 'which still needs the yes; the teacher stays signed in');
same(200, $t->call('POST', "$at/students/$ben/google-link/{$r['json']['request']['id']}/approve", [])['status'], 'yes');
same([200, $ben], array_slice($enter($person('ben', 'Ben', 'Fox')), 0, 2), 'and Ben is in');
$make('teach', 'teacher', []);
same([409, 'google_taken'], said($t->call('POST', "$at/students/{$cards['Ada O.']['id']}/google-link", ['credential' => $token($t, $person('teach'))])), 'a grown-up picks their own account by mistake');

echo "- who may do what\n";
$clean();
$ada = $cards['Ada O.']['id'];
$a = new Pad();
$a->signIn($code, 'Ada O.', $cards['Ada O.']['pictures']);
$owner = $s->person('boss', 'owner');
$viewer = $s->person('viewer', 'teacher');
$co = $s->person('co', 'teacher');
$wait = $s->person('waiting', 'teacher', ['approval' => 'pending']);
foreach (['viewer' => 'viewer', 'co' => 'coteacher'] as $name => $role) {
    $s->run('INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [$s->idOf($class), $s->user($name)['id'], $role]);
}
$out = new Browser($s->sites[0] . '/api/v1');
$people = [$out, $s->signIn('seed-tc-g2'), $wait, $x, $viewer, $co, $t, $owner];
$who = 'signed out, student, waiting adult, another teacher, viewer, co-teacher, class teacher, owner';
$fresh = function () use ($s, $ask, $clean, $a, $ada, $person, $link): string {
    $clean();
    $s->run("UPDATE users SET auth_type = 'roster', google_sub = NULL, email_hmac = NULL, email_domain = NULL WHERE public_id = ?", [$ada]);
    $s->run('DELETE FROM google_links WHERE user_id = (SELECT id FROM users WHERE public_id = ?)', [$ada]);
    $ask($a, $person('ada', 'Ada', 'Orr'));
    return $link($ada)['public_id'];
};
$linked = function () use ($fresh, $s, $t, $at, $ada): string {
    $t->call('POST', "$at/students/$ada/google-link/{$fresh()}/approve", []);
    return $ada;
};
$back = function () use ($a, $code, $cards): void {
    $a->signIn($code, 'Ada O.', $cards['Ada O.']['pictures']);
};
foreach ([
    'the list' => ['GET', fn () => "$at/google-links", [401, 403, 403, 404, 200, 200, 200, 404]],
    'yes' => ['POST', fn () => "$at/students/$ada/google-link/{$fresh()}/approve", [401, 403, 403, 404, 403, 200, 200, 404]],
    'no' => ['POST', fn () => "$at/students/$ada/google-link/{$fresh()}/refuse", [401, 403, 403, 404, 403, 200, 200, 404]],
    'undo' => ['DELETE', fn () => "$at/students/{$linked()}/google-link", [401, 403, 403, 404, 403, 200, 200, 404]],
    "the owner's list" => ['GET', fn () => '/owner/google-links', [401, 403, 403, 403, 403, 403, 403, 200]],
    "the owner's yes" => ['POST', fn () => "/owner/google-links/{$fresh()}/approve", [401, 403, 403, 403, 403, 403, 403, 200]],
    "the owner's no" => ['POST', fn () => "/owner/google-links/{$fresh()}/refuse", [401, 403, 403, 403, 403, 403, 403, 200]],
    "the owner's undo" => ['DELETE', fn () => "/owner/google-links/{$linked()}", [401, 403, 403, 403, 403, 403, 403, 200]],
] as $what => [$method, $path, $want]) {
    $got = [];
    foreach ($people as $one) {
        $url = $path();
        $csrf = $one->csrf;
        $got[] = $one->call($method, $url, $method === 'GET' ? null : [])['status'];
        $one->csrf = $csrf;
        str_contains($what, 'undo') && $back();          // undoing signed the child out
    }
    same($want, $got, "$what: $who");
}
$fresh();
$r = $owner->call('GET', '/owner/google-links')['json'];
same([1, $ada, $class['id'], false], [count($r['requests']), $r['requests'][0]['student']['id'], $r['requests'][0]['class']['id'], $r['more']], 'the owner sees whose it is and in which class');
$s->run('UPDATE sessions SET elevated_until = NULL WHERE user_id = ?', [$s->user('boss')['id']]);
same([403, 'sign_in_again'], said($owner->call('POST', "/owner/google-links/{$link($ada)['public_id']}/approve", [])), 'the owner needs a fresh sign-in to change something');
same(403, $t->call('POST', '/me/google-link', ['credential' => 'x'])['status'], 'a grown-up has no link of their own');
$keep = $a->csrf;
$a->csrf = 'x';
same([403, 'forbidden'], said($a->call('DELETE', '/me/google-link', [])), 'not without the CSRF value');
$a->csrf = $keep;
['at' => $xa] = picture_class($x);
same(404, $x->call('POST', "$xa/students/$ada/google-link/{$link($ada)['public_id']}/approve", [])['status'], "a child of this class through the other teacher's own class");

echo "- children who move or go while a request waits\n";
$id = $fresh();
['at' => $bt, 'class' => $b] = picture_class($t);
$t->call('POST', "$at/students/$ada/move", ['to_class' => $b['id']]);
same([[409, 'not_in_class'], true], [said($t->call('POST', "$at/students/$ada/google-link/$id/approve", [])), $rows($t, $bt)[$ada]['request']['id'] === $id], 'moved: the old class cannot say yes any more, the new one sees the request');
same(200, $t->call('POST', "$bt/students/$ada/google-link/$id/approve", [])['status'], 'and says yes');
$t->call('POST', "$bt/students/$ada/move", ['to_class' => $class['id']]);
$id = $fresh();
$t->call('POST', "$at/students/$ada/remove", []);
same([[409, 'not_in_class'], [409, 'link_gone'], 0], [said($t->call('POST', "$at/students/$ada/google-link/$id/approve", [])), said($s->signIn('seed-tc-boss')->call('POST', "/owner/google-links/$id/approve", [])),
    $t->call('GET', $at)['json']['google_waiting']], 'taken out: nobody can say yes');
same([[], 'google_link.closed'], [$link($ada), array_slice($acts($ada), -1)[0]], 'and the request is over, with a line in the log');
$t->call('POST', "$at/students/$ada/admit", []);
$back();
$fresh();
$uid = (int) $at_($ada)['id'];
$s->run('DELETE FROM users WHERE id = ?', [$uid]);
same([], $s->row('SELECT * FROM google_links WHERE user_id = ?', [$uid]), 'a deleted child leaves no request');
['at' => $da, 'code' => $dc, 'class' => $d] = picture_class($t);
$dk = pasted($t, $da, "Tim Oak\nLiv Ash");
$ids = [];
foreach (['Tim O.', 'Liv A.'] as $i => $name) {
    $p = new Pad();
    $p->signIn($dc, $name, $dk[$name]['pictures']);
    $ask($p, $person("gone$i"));
    $ids[] = (int) $at_($dk[$name]['id'])['id'];
}
$t->call('POST', "$da/students/{$dk['Liv A.']['id']}/google-link/{$link($dk['Liv A.']['id'])['public_id']}/approve", []);
$t->call('POST', "$da/archive", []);
$t->call('DELETE', $da, ['confirm' => 'Pine Room']);
same([[], 0, 200], [$at_($dk['Tim O.']['id']), (int) $s->row("SELECT COUNT(*) AS n FROM google_links WHERE user_id = $ids[0]")['n'], $enter($person('gone1'))[0]],
    'a deleted class takes picture children and their requests; one with Google keeps the account, as every Google child does');

echo "- the same moment\n";
$browser = function (string $name, string $c, array $card) use ($s): Browser {
    $b = new Browser($s->sites[0] . '/api/v1');
    $h = array_column($b->call('POST', '/auth/roster/names', ['code' => $c])['json']['names'], 'handle', 'display_name')[$name];
    $b->call('POST', '/auth/roster/sign-in', ['code' => $c, 'handle' => $h, 'pictures' => $card['pictures']]);
    return $b;
};
$call = fn (Browser $b, array $who) => [$b, 'POST', '/me/google-link', ['credential' => $token($b, $who)]];
$sam = $cards['Sam P.']['id'];
$codes = function (array $rs): array {
    $all = array_map(fn ($r) => $r['json']['error']['code'] ?? $r['status'], $rs);
    sort($all);
    return $all;
};
$odds = [];
for ($round = 0; $round < 6; $round++) {
    $clean();
    [$b1, $b2, $b3] = [$browser('Sam P.', $code, $cards['Sam P.']), $browser('Sam P.', $code, $cards['Sam P.']), $browser('Zoe A.', $code, $cards['Zoe A.'])];
    $got = $codes($s->together([$call($b1, $person("r1$round")), $call($b2, $person("r2$round"))]));
    $got === [202, 'link_waiting'] || $odds[] = ['two requests for one child', $got];
    $b1->call('DELETE', '/me/google-link', []);
    $got = $codes($s->together([$call($b1, $person("r3$round")), $call($b3, $person("r3$round"))]));
    $got === [202, 'google_taken'] || $odds[] = ['one Google account for two children', $got];
    $b1->call('DELETE', '/me/google-link', []);
    $b3->call('DELETE', '/me/google-link', []);
}
same([], $odds, 'two requests for one child, and one Google account for two children, six times each: always one');
$odds = [];
$whole = function () use ($s, $sam, $at_, $link): string {
    $u = $at_($sam);
    $l = $link($sam);
    return match (true) {
        $u['google_sub'] === null && $u['auth_type'] === 'roster' && $u['email_hmac'] === null => $l === [] ? 'none' : ($l['state'] === 'pending' ? 'waiting' : 'BROKEN'),
        $u['google_sub'] !== null && $u['auth_type'] === 'google' && ($l['state'] ?? '') === 'linked' => 'linked',
        default => 'BROKEN',
    };
};
$reset = function () use ($s, $sam): void {
    $s->run("UPDATE users SET auth_type = 'roster', google_sub = NULL, email_hmac = NULL, email_domain = NULL WHERE public_id = ?", [$sam]);
    $s->run('DELETE FROM google_links WHERE user_id = (SELECT id FROM users WHERE public_id = ?)', [$sam]);
};
$seen = [];
for ($round = 0; $round < 8; $round++) {
    $clean();
    $reset();
    $b1 = $browser('Sam P.', $code, $cards['Sam P.']);
    $b1->call('POST', '/me/google-link', ['credential' => $token($b1, $person("s$round"))]);
    $l = $link($sam)['public_id'];
    $one = "$at/students/$sam/google-link";
    $r = $s->together([[$t, 'POST', "$one/$l/approve", []], [$t, 'DELETE', $one, []]]);
    $state = $whole();
    $want = $r[1]['status'] === 200 ? 'none' : 'linked';
    $r[0]['status'] === 200 && $state === $want || $odds[] = ['yes and undo', $r[0]['status'], $r[1]['status'], $state];
    $seen["undo $state"] = true;

    $reset();
    $clean();
    $b1 = $browser('Sam P.', $code, $cards['Sam P.']);
    $b1->call('POST', '/me/google-link', ['credential' => $token($b1, $person("u$round"))]);
    $l = $link($sam)['public_id'];
    $r = $s->together([[$t, 'POST', "$one/$l/approve", []], [$co, 'POST', "$one/$l/refuse", []], [$b1, 'DELETE', '/me/google-link', []]]);
    $state = $whole();
    $yes = $r[0]['status'] === 200;
    $state === ($yes ? 'linked' : 'none') && !($yes && $r[1]['status'] === 200) || $odds[] = ['yes, no and taking back', array_column($r, 'status'), $state];

    // A yes while the child is on the way to another class: either this teacher was first, or it is not theirs any more.
    $reset();
    $clean();
    $b1 = $browser('Sam P.', $code, $cards['Sam P.']);
    $b1->call('POST', '/me/google-link', ['credential' => $token($b1, $person("v$round"))]);
    $l = $link($sam)['public_id'];
    $r = $s->together([[$t, 'POST', "$one/$l/approve", []], [$t, 'POST', "$at/students/$sam/move", ['to_class' => $b['id']]]]);
    $state = $whole();
    $r[1]['status'] === 200 && [$r[0]['status'], $state] === ($r[0]['status'] === 200 ? [200, 'linked'] : [409, 'waiting']) || $odds[] = ['yes and move', array_column($r, 'status'), $state];
    $seen["move $state"] = true;
    $t->call('POST', "$bt/students/$sam/move", ['to_class' => $class['id']]);

    // Asking while being taken out, and a yes while the Google account signs up for itself.
    $reset();
    $clean();
    $b1 = $browser('Sam P.', $code, $cards['Sam P.']);
    $r = $s->together([$call($b1, $person("w$round")), [$t, 'POST', "$at/students/$sam/remove", []]]);
    $state = $whole();
    $r[1]['status'] === 200 && $state === 'none' && in_array($r[0]['status'], [202, 401, 409], true) || $odds[] = ['asking and removing', array_column($r, 'status'), $state];
    $t->call('POST', "$at/students/$sam/admit", []);
}
same([], $odds, 'yes with undo, with no, with taking back, with a move, and asking while being taken out, eight times each: always one or the other, never half');
echo '      seen: ' . implode(', ', array_keys($seen)) . "\n";
$odds = [];
$s->flag('student_signup', 'open');
for ($round = 0; $round < 6; $round++) {
    $clean();
    $reset();
    $b1 = $browser('Sam P.', $code, $cards['Sam P.']);
    $new = new Browser($s->sites[0] . '/api/v1');
    $new->cookies = ['sd' => 'none'];
    $who = $person("y$round", hd: 'student.school.example');
    $s->together([$call($b1, $who), [$new, 'POST', '/auth/google', ['credential' => $token($new, $who)]]]);
    $l = $link($sam)['public_id'] ?? '';
    $r = $l === '' ? null : $t->call('POST', "$at/students/$sam/google-link/$l/approve", []);
    $n = (int) $s->row('SELECT COUNT(*) AS n FROM users WHERE google_sub = ?', [$who['sub']])['n'];
    $n === 1 && $whole() !== 'BROKEN' && ($r === null || in_array($r['status'], [200, 409], true)) || $odds[] = [$n, $whole(), $r['status'] ?? null];
}
$s->flag('student_signup', 'pilot');
same([], $odds, 'asking while the same Google account signs up: it is one account in the end, the child or its own');

echo "- nothing shows what it should not\n";
$dump = json_encode([$s->admin->query('SELECT * FROM google_links')->fetchAll(), $s->admin->query("SELECT * FROM users WHERE role = 'student'")->fetchAll(), $s->admin->query('SELECT * FROM audit_log')->fetchAll(),
    $s->admin->query('SELECT * FROM app_kv')->fetchAll(), $s->admin->query("SELECT pre_claims FROM sessions WHERE pre_claims IS NOT NULL")->fetchAll()], JSON_INVALID_UTF8_SUBSTITUTE | JSON_UNESCAPED_UNICODE);
ok(!preg_match('/private-|123456@|Rivera|Rowe/', $dump), 'no address and no last name in the database');
$clean();
$b1 = $browser('Sam P.', $code, $cards['Sam P.']);
$reset();
$b1->call('POST', '/me/google-link', ['credential' => $token($b1, $person('last', hd: 'far.example'))]);
foreach (['the child' => $askReply . $b1->call('GET', '/me/google-link')['text'], 'the teacher' => $t->call('GET', "$at/google-links")['text'], 'the owner' => $s->signIn('seed-tc-boss')->call('GET', '/owner/google-links')['text']] as $what => $text) {
    ok(!preg_match('/@|test-link|far\.example|school\.example|gmail|hmac|"pictures":\[|mitten|penguin/', $text), "$what: no address, domain, Google id or pictures");
}
$log = '';
foreach ([...glob("$dir/*.log"), ...glob("$dir/logs/*")] as $file) {
    $log .= file_get_contents($file);
}
ok(str_contains($log, 'google-link/{request}/approve') && !preg_match('/private-|test-link|Rivera|Maya|gmail/', $log), 'nor in the log');
$said = array_unique(array_column($s->admin->query("SELECT details FROM audit_log WHERE action LIKE 'google_link.%' AND details IS NOT NULL AND id > $s->lastAudit")->fetchAll(), 'details'));
ok($said && !array_filter($said, fn ($d) => !preg_match('/^\{("(started|account|why)":"(child|teacher|student|school|personal|google_taken|google_has_player|google_not_for_players)",?)+\}$/D', $d)), 'the audit log has words from our own lists only', $said);

finish();

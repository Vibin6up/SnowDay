<?php
/* Picture login from the pasted list to the child's session: cards, wrong tries, the lock, reset, limits, who may call what,
   and what never shows. */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

use SnowDay\Auth\{Pictures, RosterNames};

$s = roster_school();
$t = $s->person('t1', 'teacher');
$x = $s->person('t2', 'teacher');
$s->run("UPDATE users SET class_limit = 30 WHERE google_sub = 'seed-tc-t1'");       // this test makes more classes than a teacher may
$secrets = [];                                  // every set of pictures seen, to look for in the logs at the end

echo "- switched off until the teacher and the owner want it\n";
$g = $t->call('POST', '/teacher/classes', ['name' => 'Fir Room', 'grade' => 1])['json'];
$ga = "/teacher/classes/{$g['id']}";
same('google', $g['login_mode'], 'a new class has it off');
same([409, 'picture_login_off'], said($t->call('POST', "$ga/roster/paste", ['names' => 'Maya', 'dry_run' => true])), 'no names');
same([409, 'picture_login_off'], said($t->call('GET', "$ga/roster/cards")), 'no cards');
same(['picture_login' => false, 'allowed' => true, 'alert_at' => null, 'students' => [], 'no_card' => []], $t->call('GET', "$ga/roster")['json'], 'and the page can say why');
['at' => $at, 'code' => $code, 'class' => $class] = picture_class($t);
$s->flag('picture_login', 'off');
same([[409, 'picture_login_off'], [404, 'code_not_found']], [said($t->call('POST', "$at/roster/paste", ['names' => 'Maya', 'dry_run' => true])), said((new Pad())->call('POST', '/auth/roster/names', ['code' => $code]))], 'the owner switches it off for all');
$s->run("UPDATE classes SET flags_json = '{\"picture_login\": \"on\"}' WHERE public_id = ?", [$class['id']]);
same([404, 'code_not_found'], said((new Pad())->call('POST', '/auth/roster/names', ['code' => $code])), 'also for a class with a flag of its own');
$s->run('UPDATE classes SET flags_json = NULL WHERE public_id = ?', [$class['id']]);
$s->flag('picture_login', 'on');

echo "- thirty names\n";
$list = "Rivera, Maya\nLeo Kim\nZoe\nO'Neil, Sean\nAna de la Cruz\nSmith-Jones, Anne-Marie\n\nNúñez, José\nMaya Rowe\nGRACE HOPPER\nada lovelace\n12. Ben Carter\n\"Diaz, Eva\"\nFinn O.\nGus Hall\nHana Ito\nIvy Jones\nJack King\nKai Long\nLily Moss\nMax Nolan\nNora Owens\nOmar Price\nPia Quinn\nQuinn Reed\nRosa Stone\nSam Tate Jr.\nTia Underwood\nUma Vance\nVic West\nWren Young";
$r = $t->call('POST', "$at/roster/paste", ['names' => $list, 'dry_run' => true]);
$got = array_column($r['json']['names'], 'display_name');
$want = ['Maya Ri.', 'Leo K.', 'Zoe', 'Sean O.', 'Ana C.', 'Anne-Marie S.', 'José N.', 'Maya Ro.', 'Grace H.', 'Ada L.', 'Ben C.', 'Eva D.', 'Finn O.', 'Gus H.', 'Hana I.', 'Ivy J.', 'Jack K.', 'Kai L.',
    'Lily M.', 'Max N.', 'Nora O.', 'Omar P.', 'Pia Q.', 'Quinn R.', 'Rosa S.', 'Sam T.', 'Tia U.', 'Uma V.', 'Vic W.', 'Wren Y.'];
same([200, $want], [$r['status'], $got], 'the preview');
same([0, 40, true], [$r['json']['students'], $r['json']['seats_left'], $r['json']['fits']], 'with the seats');
same(0, $t->call('GET', $at)['json']['students'], 'which makes nobody');
$r = $t->call('POST', "$at/roster/paste", ['names' => $list, 'students' => 0]);
same([201, $want, 10], [$r['status'], array_column($r['json']['students'], 'display_name'), $r['json']['seats_left']], 'thirty children');
$pasteReply = $r['text'];
same([409, 'roster_changed'], said($t->call('POST', "$at/roster/paste", ['names' => $list, 'students' => 0])), 'pressed twice: not made twice');
$roster = $t->call('GET', "$at/students");
same(30, count($roster['json']['students']), 'they are on the roster like anybody else');
$row = $s->row("SELECT u.* FROM users u WHERE u.auth_type = 'roster' AND u.display_name = 'Maya Ri.' ORDER BY id DESC LIMIT 1");
same(['roster', null, null, null, null, 'student', 'none', 'school.example', 'teacher', 0], [$row['auth_type'], $row['google_sub'], $row['email'], $row['email_hmac'], $row['email_domain'], $row['role'], $row['approval'], $row['hd'],
    $row['name_source'], $row['needs_code']], 'stored: the short name and the school, nothing else about the child');
$dump = json_encode([$s->admin->query('SELECT * FROM users')->fetchAll(), $s->admin->query('SELECT * FROM audit_log')->fetchAll()], JSON_INVALID_UTF8_SUBSTITUTE | JSON_UNESCAPED_UNICODE);
ok(!str_contains($dump, 'Rivera') && !str_contains($dump, 'Underwood') && !str_contains($dump, 'Hopper'), 'no last name anywhere');
$cards = cards($t, $at);
same([30, $code], [count($cards), $t->call('GET', "$at/roster/cards")['json']['code']], 'thirty cards and the code');
ok(!array_filter($cards, fn ($c) => !Pictures::areValid($c['pictures']) || array_keys($c) !== ['id', 'display_name', 'pictures', 'locked', 'badge']), 'three pictures on each, and a badge');
foreach ($cards as $c) {
    $secrets[] = $c['pictures'];
}

echo "- lists that are refused, whole\n";
$r = $t->call('POST', "$at/roster/paste", ['names' => "Tom Ash\nShit Rivera\ntom@school.example", 'students' => 30]);
same([422, ['line_2', 'line_3']], [$r['status'], array_keys($r['json']['error']['fields'])], 'a rude name and an address: which lines');
$r = $t->call('POST', "$at/roster/paste", ['names' => implode("\n", array_fill(0, 11, 'Tom Ash')), 'dry_run' => true])['json'];
same([10, false], [$r['seats_left'], $r['fits']], 'eleven for ten seats: the preview says so');
same([409, 'class_full'], said($t->call('POST', "$at/roster/paste", ['names' => implode("\n", array_fill(0, 11, 'Tom Ash')), 'students' => 30])), 'and none is made');
$s->run('UPDATE classes SET max_students = 200 WHERE public_id = ?', [$class['id']]);
same(30, $t->call('POST', "$at/roster/paste", ['names' => 'Tom', 'dry_run' => true])['json']['seats_left'], "the owner's limit of 60 counts before the class's own");
$s->run('UPDATE classes SET max_students = 40 WHERE public_id = ?', [$class['id']]);
foreach (['nothing' => [], 'only spaces' => ['names' => " \n "], 'a list' => ['names' => ['Maya']], 'no count' => ['names' => 'Maya'], 'dry_run in words' => ['names' => 'Maya', 'dry_run' => 'yes', 'students' => 30],
    'something else' => ['names' => 'Maya', 'students' => 30, 'pictures' => ['fox', 'fox', 'fox']], 'too many lines' => ['names' => str_repeat("Maya\n", RosterNames::MAX_LINES) . 'Maya', 'students' => 30]] as $what => $body) {
    same(422, $t->call('POST', "$at/roster/paste", $body)['status'], "refused: $what");
}
same(30, $t->call('GET', $at)['json']['students'], 'still thirty');

echo "- the pilot fence and the school\n";
$far = $s->person('far', 'teacher', ['hd' => 'other.example', 'email_domain' => 'other.example']);
['at' => $fa] = picture_class($far);
same([403, 'school_not_open'], said($far->call('POST', "$fa/roster/paste", ['names' => 'Maya', 'dry_run' => true])), 'a school the owner has not let in');
$home = $s->person('home', 'parent', ['hd' => null, 'email_domain' => 'gmail.com']);
['at' => $ha] = picture_class($home);
same([403, 'school_not_open'], said($home->call('POST', "$ha/roster/paste", ['names' => 'Maya', 'dry_run' => true])), 'a parent, while the fence is closed');
$s->flag('student_signup', 'open');
same([200, 409], [$far->call('POST', "$fa/roster/paste", ['names' => 'Maya', 'dry_run' => true])['status'], $home->call('POST', "$ha/roster/paste", ['names' => 'Maya', 'dry_run' => true])['status']], 'open: the teacher; a family class has rules of its own (tests/classes/agreement_test.php)');
$s->flag('student_signup', 'pilot');

echo "- a child signs in\n";
$maya = $cards['Maya Ri.'];
$pad = new Pad();
$r = $pad->call('POST', '/auth/roster/names', ['code' => strtolower($code)]);
same([200, ['taps', 'names'], 3], [$r['status'], array_keys($r['json']), $r['json']['taps']], 'the names, also for a code in small letters');
ok(!array_filter($r['json']['names'], fn ($n) => array_keys($n) !== ['handle', 'display_name', 'badge'] || !preg_match('/^[\w-]{24}$/D', $n['handle'])), 'a name, a badge and a handle each, nothing else');
$sorted = $want;
$shown = array_column($r['json']['names'], 'display_name');
sort($sorted);
sort($shown);
same($sorted, $shown, 'all thirty');
$namesReply = $r['text'];
$first = array_column($r['json']['names'], 'handle', 'display_name');
ok(!array_intersect($first, $pad->names($code)), 'new handles every time');
ok(!array_filter($cards, fn ($c) => str_contains($namesReply, $c['id'])), "no child's id");
ok(!isset($r['headers']['Set-Cookie']), 'and no cookie before the sign-in');
$r = $pad->call('POST', '/auth/roster/sign-in', ['code' => $code, 'handle' => $first['Maya Ri.'], 'pictures' => $maya['pictures']]);
$signReply = $r['text'];
same([200, 'signed_in', $maya['id'], 'student', 'Maya Ri.', $class['id']], [$r['status'], $r['json']['state'], $r['json']['me']['user']['id'], $r['json']['me']['user']['role'], $r['json']['me']['user']['display_name'], $r['json']['me']['class']['id']],
    'her card signs her in');
ok(preg_match('/^sd=[0-9a-f]{64}; Path=\/; HttpOnly; SameSite=Lax$/D', ((array) $r['headers']['Set-Cookie'])[0]) === 1, 'the same cookie as with Google');
same([200, 200], [$pad->call('GET', '/me')['status'], $pad->call('GET', '/me/config')['status']], 'a full student: /me and the settings');
$config = $pad->call('GET', '/me/config')['text'];
same([403, 'forbidden'], said($pad->call('GET', "$at/roster/cards")), 'who sees no cards');
same(24, strlen($first['Leo K.']), 'a handle is 24 signs');
foreach (['another class' => [$pad, picture_class($t)['code']]] as $what => [$p, $c]) {
    same([409, 'names_again'], said($p->call('POST', '/auth/roster/sign-in', ['code' => $c, 'handle' => $first['Maya Ri.'], 'pictures' => $maya['pictures']])), "a handle does not work in $what");
}
foreach (['none' => null, 'two' => ['fox', 'fox'], 'five' => ['fox', 'fox', 'fox', 'fox', 'fox'], 'an unknown one' => ['fox', 'fox', 'cat'], 'numbers' => [1, 2, 3], 'a word' => 'fox'] as $what => $p) {
    same([422, ['pictures']], [($r = $pad->call('POST', '/auth/roster/sign-in', ['code' => $code, 'handle' => $first['Leo K.'], 'pictures' => $p]))['status'], array_keys($r['json']['error']['fields'])], "pictures: $what");
}
same(0, (int) $s->row('SELECT SUM(failed_count) AS n FROM roster_credentials')['n'], 'none of that counts as a wrong try');

echo "- five wrong tries\n";
$leo = $cards['Leo K.'];
$tries = [];
for ($i = 1; $i <= 5; $i++) {
    $r = $pad->signIn($code, 'Leo K.', wrong($leo['pictures']));
    $tries[] = [$r['status'], $r['json']['error']['code'], $r['json']['error']['fields']['tries_left']];
}
same([[401, 'wrong_pictures', '4'], [401, 'wrong_pictures', '3'], [401, 'wrong_pictures', '2'], [401, 'wrong_pictures', '1'], [423, 'locked', '0']], $tries, 'four times "not quite", then locked');
same([423, 'locked'], said($pad->signIn($code, 'Leo K.', $leo['pictures'])), 'the sixth try is refused, with the right pictures');
$other = new Pad('203.0.113.50');
same([423, 'locked'], said($r = $other->signIn($code, 'Leo K.', $leo['pictures'])), 'and from a new device in another network');
ok(str_contains($r['json']['error']['message'], 'Ask your teacher'), 'kindly');
same([true, 1], [cards($t, $at)['Leo K.']['locked'], count(array_filter($t->call('GET', "$at/roster")['json']['students'], fn ($c) => $c['locked']))], 'the teacher sees who');
same(200, $pad->signIn($code, 'Maya Ri.', $maya['pictures'])['status'], 'nobody else is locked');
for ($i = 0; $i < 4; $i++) {
    $other->signIn($code, 'Zoe', wrong($cards['Zoe']['pictures']));
}
same([200, 0], [$other->signIn($code, 'Zoe', $cards['Zoe']['pictures'])['status'], (int) $s->row('SELECT failed_count FROM roster_credentials r JOIN users u ON u.id = r.user_id WHERE u.public_id = ?', [$cards['Zoe']['id']])['failed_count']],
    'four wrong, then right: in, and the count begins again');

echo "- new pictures\n";
$s->run('UPDATE roster_credentials r JOIN users u ON u.id = r.user_id SET r.failed_count = 5 WHERE u.public_id = ?', [$maya['id']]);
$r = $t->call('POST', "$at/students/{$maya['id']}/roster/reset", []);
$new = $r['json']['card'];
$secrets[] = $new['pictures'];
same([200, $maya['id'], false, $code], [$r['status'], $new['id'], $new['locked'], $r['json']['code']], 'one new card, unlocked');
ok($new['pictures'] !== $maya['pictures'], 'with other pictures');
same([401, 'not_signed_in'], said($pad->call('GET', '/me')), 'her sessions end at once');
same([401, 'wrong_pictures'], said($pad->signIn($code, 'Maya Ri.', $maya['pictures'])), 'the old card fails');
same(200, $pad->signIn($code, 'Maya Ri.', $new['pictures'])['status'], 'the new one works');
$kid = $s->person('gkid', 'student', ['hd' => 'school.example']);
$t->call('PATCH', $at, ['login_mode' => 'both']);
same([200, 'joined'], said($kid->call('POST', '/me/class/join', ['code' => $code])), 'a class may have both kinds of children');
$gid = $s->user('gkid')['public_id'];
same([[409, 'not_picture_child'], [$gid]], [said($t->call('POST', "$at/roster/$gid/unlock", [])), $t->call('GET', "$at/roster")['json']['no_card']], 'a Google child has no pictures yet, and the class page says so');
same([409, 'not_picture_child'], said($t->call('DELETE', "$at/students/$gid/roster", [])), 'nor to remove here');
ok(!isset((new Pad())->names($code)['Maya R.']) && !isset(cards($t, $at)['Maya R.']), 'and is not in the list of names, nor on a card');

echo "- three answers nobody can tell apart\n";
no_limits($s);
['at' => $oa, 'code' => $old] = picture_class($t);
pasted($t, $oa, 'Tim');
$t->call('POST', "$oa/archive", []);
$cases = ['a wrong code' => 'CCC-CCD', 'a Google class' => $g['code'], 'an archived class' => $old, 'not a code at all' => 'hello!'];
$paused = $s->person('t3', 'teacher');
$cases['a paused teacher'] = picture_class($paused)['code'];
$s->run("UPDATE users SET status = 'suspended' WHERE google_sub = 'seed-tc-t3'");
$answers = $times = [];
for ($i = 0; $i < 40; $i++) {
    foreach ($cases as $what => $c) {
        no_limits($s);
        $p = new Pad();
        $start = hrtime(true);
        $r = $p->call('POST', '/auth/roster/names', ['code' => $c]);
        $times[$what][] = (hrtime(true) - $start) / 1e6;
        $h = array_keys($r['headers']);
        sort($h);
        $answers[$what] = json_encode([$r['status'], $r['text'], $h]);
    }
}
same(1, count(array_unique($answers)), 'the same status, text and headers for ' . implode(', ', array_keys($cases)));
$median = array_map(function (array $a): float {
    sort($a);
    return $a[intdiv(count($a), 2)];
}, $times);
echo '      median ms: ' . json_encode(array_map(fn ($m) => round($m, 2), $median)) . "\n";
ok(max($median) - min($median) < max(5.0, min($median) * 0.5), 'and about the same time', $median);
no_limits($s);
$h = $pad->names($code)['Maya Ri.'];
same(1, count(array_unique(array_map(fn ($c) => $pad->call('POST', '/auth/roster/sign-in', ['code' => $c, 'handle' => $h, 'pictures' => ['fox', 'fox', 'fox']])['text'], $cases))), 'the sign-in call says the same for each as well');

echo "- the first morning: 30 children behind one address, a class nobody here has used yet\n";
no_limits($s);
$first = picture_class($t);
pasted($t, $first['at'], 'Una Fern');
$got = [];
foreach (range(1, 30) as $i) {
    $kid = new Pad();
    foreach (['CCC-CCD', 'CCC-CCF', $first['code']] as $typed) {
        $got[] = said($kid->call('POST', '/auth/roster/names', ['code' => $typed]))[1] ?? 'names';
    }
}
same(['code_not_found' => 60, 'names' => 30], array_count_values(array_map(fn ($x) => $x === 'code_not_found' ? $x : 'names', $got)), 'each mistypes twice, is told so, and gets in with the third');

echo "- wrong codes\n";
$clean = function () use ($s): void {
    hold_limits();
    no_limits($s);
    $s->run('UPDATE roster_credentials SET failed_count = 0');
};
$ask = fn (string $c, string $ip = SCHOOL_IP) => (new Pad($ip))->call('POST', '/auth/roster/names', ['code' => $c]);
['at' => $na, 'code' => $nc] = picture_class($t);
pasted($t, $na, 'Una Fern')['Una F.'];
$clean();
$ask($code);                                    // the school has used this class before
for ($n = 0; said($ask('CCC-CCD'))[1] === 'code_not_found';) {
    $n++;
}
same(300, $n, 'one network: 300 codes that do not work in 10 minutes');
$r = $ask('CCC-CCD');
$unseen = $ask($nc);
same([429, 'slow_down'], said($r), 'then "slow down"');
ok($unseen['text'] === $r['text'] || abs($unseen['json']['error']['retry_after'] - $r['json']['error']['retry_after']) <= 1 && $unseen['json']['error']['code'] === 'slow_down',
    'letter for letter the same for a real class that was never used in this network');
same([200, 200], [$ask($code)['status'], $ask($nc, '203.0.113.9')['status']], 'a class that was used here goes on, and another network is not touched');
same([429, 200], [$ask('CCC-CCD')['status'], (new Pad())->signIn($code, 'Maya Ri.', $new['pictures'])['status']], 'as does signing in');
// The same work for both, or the time it takes would tell a real code from a wrong one.
$work = function (string $c): array {
    $app = roster_app();
    $r = $app->handle(new SnowDay\Core\Request('POST', '/auth/roster/names', ['Host' => 'localhost', 'Sec-Fetch-Site' => 'same-origin', 'Content-Type' => 'application/json'], [], json_encode(['code' => $c]), SCHOOL_IP));
    $n = array_column($app->db->all("SHOW SESSION STATUS WHERE Variable_name IN ('Com_select', 'Com_insert', 'Com_update', 'Com_delete', 'Com_replace', 'Com_stmt_execute')"), 'Value', 'Variable_name');
    return [$r->status, $n];
};
$one = $work('CCC-CCD');
same($one, $work($nc), 'over the limit a wrong code and a real one take the same queries and writes');
same([429, '1', '0'], [$one[0], $one[1]['Com_insert'], $one[1]['Com_update']], 'one write, the count of all requests');
$t2pad = as_pad($t);
$fresh = picture_class($t);
$t2pad->call('GET', "{$fresh['at']}/roster");
same(200, $ask($fresh['code'])['status'], 'a teacher who opens the class page in that network opens it for the class');
$t2pad->call('GET', "$na/roster/cards");
same(200, $ask($nc)['status'], 'a teacher who opens the cards in that network opens it for the class');
$row = $s->admin->query("SELECT bucket, window_start FROM rate_limits WHERE bucket LIKE 'roster\\_seen%'")->fetchAll();
ok(count($row) === 4 && !array_filter($row, fn ($x) => !preg_match('/^roster_seen:s[0-9a-f]{16}$/D', $x['bucket']) || abs($x['window_start'] - time() - 29.5 * 86400) > 86400), 'remembered as a hash, for 30 days', $row);
$s->run("UPDATE rate_limits SET window_start = ? WHERE bucket LIKE 'roster\\_seen%'", [time() - 1]);
same(429, $ask($code)['status'], 'and no longer');
$clean();
foreach (range(0, 300) as $i) {
    $last = $ask('CCC-CCD', sprintf('2001:db8:7:%x::1', $i));
}
same([429, 404], [$last['status'], $ask('CCC-CCD', '2001:db8:8::1')['status']], 'an IPv6 /48 is one network');

echo "- the review's attacks\n";
$clean();
$ask($g2 = picture_class($t)['code']);
for ($i = 0; $i < 305; $i++) {
    $ask('CCC-CCD');
}
same([200, 200], [$ask($g2)['status'], $ask($nc, '203.0.113.9')['status']], "305 wrong lookups, then another class's right code: in");
['at' => $la, 'code' => $lc] = picture_class($t);
$lk = pasted($t, $la, implode("\n", array_map(fn ($i) => ['Ada', 'Ben', 'Cal', 'Dee', 'Eli', 'Fay', 'Gil', 'Hal', 'Ida', 'Joe'][$i % 10] . ' ' . 'XYZ'[intdiv($i, 10)] . '.', range(0, 29))));
$clean();
$p = new Pad();
$got = [];
foreach (array_slice(array_keys($lk), 0, 6) as $name) {
    for ($i = 0; $i < 5; $i++) {
        $got[] = $p->signIn($lc, $name, wrong($lk[$name]['pictures']))['status'];
    }
}
$last = array_keys($lk)[29];
same([[401 => 24, 423 => 6], 200], [array_count_values($got), $p->signIn($lc, $last, $lk[$last]['pictures'])['status']], '30 wrong sign-ins, then a right one: in');
ok(abs($t->call('GET', "$la/roster")['json']['alert_at'] - time() * 1000) < 60000, 'the teacher is told of many wrong tries');
same(1, (int) $s->row("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'roster.many_wrong' AND class_id = (SELECT id FROM classes WHERE join_code = ?)", [str_replace('-', '', $lc)])['n'], 'once');
$clean();
$in = new Pad();
$in->signIn($lc, $last, $lk[$last]['pictures']);
$got = [];
$k = 0;
foreach ($lk as $name => $card) {
    for ($i = 0; $i < 5; $i++) {
        $got[] = (new Pad('192.0.2.' . (1 + $k++ % 5)))->signIn($lc, $name, wrong($card['pictures']))['status'];
    }
}
same([401 => 120, 423 => 30], array_count_values($got), '150 wrong tries from five addresses: all 30 locked');
$c = $t->call('GET', $la)['json'];
same([30, 6], [$c['pictures_locked'], $c['pictures_attention']], 'the class says how many are locked, and that six have had ten wrong tries by now');
same([423, ['unlocked' => 30]], [$in->signIn($lc, $last, $lk[$last]['pictures'])['status'], $t->call('POST', "$la/roster/unlock-all", [])['json']], 'one tap');
$ok = array_map(fn ($name) => (new Pad())->signIn($lc, $name, $lk[$name]['pictures'])['status'], array_keys($lk));
same([200 => 30], array_count_values($ok), 'and all thirty old cards work, same pictures');
same([200, ['unlocked' => 0]], [$in->call('GET', '/me')['status'], $t->call('POST', "$la/roster/unlock-all", [])['json']], 'who was signed in stayed in; nothing left to unlock');
same(30, (int) $s->row("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'roster.unlocked' AND id > $s->lastAudit")['n'], 'a line in the log for each');
$slow = $lk[$last];
for ($i = 0; $i < 7; $i++) {
    $in->signIn($lc, $last, wrong($slow['pictures']));
    $i % 3 === 2 && $in->signIn($lc, $last, $slow['pictures']);
}
$see1 = fn () => array_column($t->call('GET', "$la/roster")['json']['students'], null, 'id')[$slow['id']];
$c = $see1();
same([false, 12, true], [$c['locked'], $c['wrong_tries'], $c['attention']], '12 wrong tries, a few at a time between good sign-ins: never locked, and seen');
ok(abs($c['last_wrong_at'] - time() * 1000) < 60000, 'with the time of the last');
same([0, 7], [($c = $t->call('GET', $la)['json'])['pictures_locked'], $c['pictures_attention']], 'also in the class');
$s->run("UPDATE audit_log SET created_at = created_at - INTERVAL 8 DAY WHERE action = 'roster.wrong_pictures' AND target_id = (SELECT id FROM users WHERE public_id = ?)", [$slow['id']]);
same([12, false], [($c = $see1())['wrong_tries'], $c['attention']], 'eight days later the number stands, the mark goes');
$t->call('POST', "$la/roster/{$slow['id']}/unlock", []);
same(12, $see1()['wrong_tries'], 'unlocking does not hide it');
$slow = $t->call('POST', "$la/students/{$slow['id']}/roster/reset", [])['json']['card'];
same([0, null], [($c = $see1())['wrong_tries'], $c['last_wrong_at']], 'new pictures: from nothing again');
for ($i = 0; $i < 5; $i++) {
    $in->signIn($lc, $last, wrong($slow['pictures']));
}
same([['unlocked' => 1], 200, 5], [$t->call('POST', "$la/roster/{$slow['id']}/unlock", [])['json'], $in->signIn($lc, $last, $slow['pictures'])['status'], $see1()['wrong_tries']], 'unlocking one child');

echo "- a class of 35 in two minutes, one address\n";
['at' => $ba, 'code' => $bc] = picture_class($t);
$bk = pasted($t, $ba, implode("\n", array_map(fn ($i) => 'Kid ' . chr(65 + $i % 26) . chr(97 + intdiv($i, 26)) . 'x', range(0, 34))));
$clean();
$start = microtime(true);
$got = [];
foreach ($bk as $name => $card) {
    $p = new Pad();
    foreach ([wrong($card['pictures']), wrong($card['pictures']), $card['pictures']] as $try) {
        $r = $p->call('POST', '/auth/roster/names', ['code' => $bc]);
        $got[] = $r['status'];
        $got[] = $p->call('POST', '/auth/roster/sign-in', ['code' => $bc, 'handle' => array_column($r['json']['names'] ?? [], 'handle', 'display_name')[$name] ?? 'none', 'pictures' => $try])['status'];
    }
}
$count = array_count_values($got);
ksort($count);
same([35, [200 => 140, 401 => 70]], [count($bk), $count], '35 children, three tries each, the names asked for each time: no 429');
ok(microtime(true) - $start < 120, 'in ' . round(microtime(true) - $start) . ' s');
$s->run("UPDATE rate_limits SET hits = 1200 WHERE bucket LIKE 'roster\\_flood%'");
$s->run("INSERT IGNORE INTO rate_limits (bucket, window_start, hits) VALUES (?, ?, 1200)", ['roster_flood:60:' . roster_app()->limits->site(SCHOOL_IP), intdiv(hold_limits(), 60) * 60]);
$first = array_key_first($bk);
same([200, 200, 429], [$ask($bc)['status'], (new Pad())->signIn($bc, $first, $bk[$first]['pictures'])['status'], $ask('CCC-CCD')['status']], 'even in a flood of requests a class of this school gets in; an unknown code does not');

echo "- a machine that asks for one class without end\n";
$clean();
$quiet = $t->call('GET', $ba)['json']['pictures_attention'];
for ($n = 0; ($r = $ask($bc))['status'] === 200 && $n < 400;) {
    $n++;
}
$wait = $r['json']['error']['retry_after'] ?? 0;
same([300, 429, true], [$n, $r['status'], $wait >= 1 && $wait < 60], '300 requests a minute for a class, then under a minute of "slow down"');
same([429, 200, 200], [(new Pad())->signIn($bc, $first, $bk[$first]['pictures'])['status'] === 200 ? 200 : 429, $ask($code)['status'], $ask($bc, '203.0.113.9')['status']], 'names and sign-in together; other classes and other networks go on');
same(1, (int) $s->row("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'roster.flood' AND class_id = (SELECT id FROM classes WHERE join_code = ?)", [str_replace('-', '', $bc)])['n'], 'one line in the log');
same([$quiet + 1, true], [$t->call('GET', $ba)['json']['pictures_attention'], $t->call('GET', "$ba/roster")['json']['alert_at'] !== null], 'and the teacher sees it');

echo "- three pictures or four, as the teacher likes\n";
$clean();
['at' => $pa, 'code' => $pc, 'class' => $pcl] = picture_class($t);
same([3, 0], [$pcl['pin_length'], $pcl['pictures_other_length']], 'three at first');
$tim = pasted($t, $pa, 'Tim Oak')['Tim O.'];
foreach ([2, 5, '4', null] as $wrongLength) {
    same(422, $t->call('PATCH', $pa, ['pin_length' => $wrongLength])['status'], 'not ' . json_encode($wrongLength));
}
$r = $t->call('PATCH', $pa, ['pin_length' => 4, 'name' => 'Four Room'])['json'];
same([4, 1, 'Four Room'], [$r['pin_length'], $r['pictures_other_length'], $r['name']], 'four from now on, and one child has an old card');
$liv = pasted($t, $pa, 'Liv Ash')['Liv A.'];
same([3, 4], [count(cards($t, $pa)['Tim O.']['pictures']), count($liv['pictures'])], 'the old card has three, a new one four');
same([200, 200, 4], [(new Pad())->signIn($pc, 'Tim O.', $tim['pictures'])['status'], (new Pad())->signIn($pc, 'Liv A.', $liv['pictures'])['status'], $ask($pc)['json']['taps']], 'both work, and the pad has four places');
$three = array_slice($liv['pictures'], 0, 3);
$a1 = (new Pad())->signIn($pc, 'Liv A.', $three);
$a2 = (new Pad())->signIn($pc, 'Liv A.', wrong($liv['pictures']));
same([401, '4', '3'], [$a1['status'], $a1['json']['error']['fields']['tries_left'], $a2['json']['error']['fields']['tries_left']], 'three against four is one wrong try like any other');
same(str_replace('"4"', '"3"', $a1['text']), $a2['text'], 'with the same words');
same([401, 401], [(new Pad())->signIn($pc, 'Tim O.', [...$tim['pictures'], 'fox'])['status'], (new Pad())->signIn($pc, 'Tim O.', ['snowman', ...$tim['pictures']])['status']], 'and four against three');
$t->call('PATCH', $pa, ['pin_length' => 3]);
same([4, 1], [$ask($pc)['json']['taps'], $t->call('GET', $pa)['json']['pictures_other_length']], 'back to three: four places while one card still has four');
$t->call('PATCH', $pa, ['pin_length' => 4]);
$p = new Pad();
$p->signIn($pc, 'Tim O.', $tim['pictures']);
$r = $t->call('POST', "$pa/roster/reset-all", [])['json'];
same([$pc, [4, 4]], [$r['code'], array_map(fn ($c) => count($c['pictures']), $r['cards'])], 'new cards for all: four on each');
same([401, 401, 0], [$p->call('GET', '/me')['status'], $p->signIn($pc, 'Tim O.', $tim['pictures'])['status'], $t->call('GET', $pa)['json']['pictures_other_length']], 'the old card and the sessions are over');
foreach ([$liv, ...$r['cards']] as $c) {
    $secrets[] = $c['pictures'];
}

echo "- who may call what\n";
$clean();
$owner = $s->person('boss', 'owner');
$wait = $s->person('waiting', 'teacher', ['approval' => 'pending']);
$see = $s->person('viewer', 'teacher');
$co = $s->person('co', 'teacher');
no_limits($s);
$cid = $s->idOf($class);
['at' => $ea, 'class' => $empty] = picture_class($t);
foreach (['viewer' => 'viewer', 'co' => 'coteacher'] as $name => $role) {
    foreach ([$cid, $s->idOf($empty)] as $one) {
        $s->run('INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [$one, $s->user($name)['id'], $role]);
    }
}
$out = new Browser($s->sites[0] . '/api/v1');
$child = $s->signIn('seed-tc-gkid');
$people = ['signed out' => $out, 'student' => $child, 'waiting adult' => $wait, 'another teacher' => $x, 'viewer' => $see, 'co-teacher' => $co, 'class teacher' => $t, "the site's owner, not on the staff" => $owner];
$zoe = "$at/students/{$cards['Zoe']['id']}/roster";
foreach ([
    'GET /roster' => ['GET', "$at/roster", null, [401, 403, 403, 404, 200, 200, 200, 404]],
    'POST /roster/paste' => ['POST', "$at/roster/paste", ['names' => 'Tom', 'dry_run' => true], [401, 403, 403, 404, 403, 200, 200, 404]],
    'GET /roster/cards' => ['GET', "$at/roster/cards", null, [401, 403, 403, 404, 403, 200, 200, 404]],
    'POST /roster/reset' => ['POST', "$zoe/reset", [], [401, 403, 403, 404, 403, 200, 200, 404]],
    'POST /roster/{sid}/unlock' => ['POST', "$at/roster/{$cards['Zoe']['id']}/unlock", [], [401, 403, 403, 404, 403, 200, 200, 404]],
    'POST /roster/unlock-all' => ['POST', "$at/roster/unlock-all", [], [401, 403, 403, 404, 403, 200, 200, 404]],
    'POST /roster/give-all' => ['POST', "$ea/roster/give-all", [], [401, 403, 403, 404, 403, 200, 200, 404]],
    'POST /roster/reset-all' => ['POST', "$ea/roster/reset-all", [], [401, 403, 403, 404, 403, 200, 200, 404]],
    'POST /auth/roster/names' => ['POST', '/auth/roster/names', ['code' => $code], array_fill(0, 8, 200)],
    'POST /auth/roster/sign-in' => ['POST', '/auth/roster/sign-in', ['code' => $code, 'handle' => 'x', 'pictures' => ['fox', 'fox', 'fox']], array_fill(0, 8, 409)],
] as $what => [$method, $path, $body, $expect]) {
    $got = [];
    foreach ($people as $who) {
        $csrf = $who->csrf;
        $got[] = ($r = $who->call($method, $path, $body))['status'];
        $who->csrf = $csrf;
        if ($r['status'] >= 400 && preg_match('/' . implode('|', array_keys(Pictures::LIST)) . '/', $r['text'])) {
            ok(false, "$what: a refusal names pictures", $r['text']);
        }
    }
    same($expect, $got, "$what: " . implode(', ', array_keys($people)));
}
$got = [];
foreach ($people as $name => $who) {
    if ($name === 'class teacher') {
        $t->call('POST', "$at/students/{$cards['Zoe']['id']}/admit", []);           // the co-teacher took her out just now
    }
    $got[] = $who->call('DELETE', $zoe, [])['status'];
}
same([401, 403, 403, 404, 403, 204, 204, 404], $got, 'DELETE /roster');
$t->csrf = ($keep = $t->csrf) . 'x';
same([403, 'forbidden'], said($t->call('POST', "$at/students/{$leo['id']}/roster/reset", [])), 'no reset without the CSRF value');
$t->csrf = $keep;
same(403, http('POST', $s->sites[0] . '/api/v1/auth/roster/names', ['code' => $code], ['Origin: https://evil.test'])['status'], 'nor a list of names for another site');
['at' => $xa, 'code' => $xa_code] = picture_class($x);
same(404, $x->call('POST', "$xa/students/{$leo['id']}/roster/reset", [])['status'], "a child of this class through the other teacher's own class");
$cards = cards($t, $at);
foreach ($cards as $c) {
    $secrets[] = $c['pictures'];
}

echo "- children who go, move and come back\n";
$clean();
$s->flag('student_signup', 'open');
$far->call('PATCH', $fa, ['domain_lock' => 'org', 'login_mode' => 'both']);
$p = new Pad();
$p->signIn($code, 'Gus H.', $cards['Gus H.']['pictures']);
same([[403, 'wrong_school'], [409, 'confirm_move']], [said($p->call('POST', '/me/class/join', ['code' => $far->call('GET', $fa)['json']['code']])), said($p->call('POST', '/me/class/join', ['code' => $xa_code]))],
    "the school lock: no way into another school's class with its code; into one of the own school as any student");
$s->flag('student_signup', 'pilot');
$sean = $cards['Sean O.'];
$p = new Pad();
$p->signIn($code, 'Sean O.', $sean['pictures']);
same(204, $t->call('DELETE', "$at/students/{$sean['id']}/roster", [])['status'], 'taken out');
same([401, false, false], [$p->call('GET', '/me')['status'], isset($p->names($code)['Sean O.']), isset(cards($t, $at)['Sean O.'])], 'signed out, not among the names, no card');
same([409, 'not_in_class'], said($t->call('POST', "$at/students/{$sean['id']}/roster/reset", [])), 'no reset');
same(200, $t->call('POST', "$at/students/{$sean['id']}/admit", [])['status'], 'taken back');
same(200, $p->signIn($code, 'Sean O.', $sean['pictures'])['status'], 'with the same card');
$t->call('POST', "$at/students/{$sean['id']}/remove", []);
same([401, 409], [$p->call('GET', '/me')['status'], $p->signIn($code, 'Sean O.', $sean['pictures'])['status']], 'with /remove as well: signed out at once, and no way in');
['at' => $ma, 'code' => $mc, 'class' => $mcl] = picture_class($t);
$ana = $cards['Ana C.'];
$h = ($p = new Pad())->names($code)['Ana C.'];
$t->call('POST', "$at/students/{$ana['id']}/move", ['to_class' => $mcl['id']]);
same([409, 'names_again'], said($p->call('POST', '/auth/roster/sign-in', ['code' => $code, 'handle' => $h, 'pictures' => $ana['pictures']])), 'moved away while choosing the pictures');
same(200, $p->signIn($mc, 'Ana C.', $ana['pictures'])['status'], 'the same pictures with the code of the new class');
$t->call('PATCH', $ma, ['login_mode' => 'google']);
same([[404, 'code_not_found'], 200, [409, 'picture_login_off'], false], [said($p->call('POST', '/auth/roster/names', ['code' => $mc])), $p->call('GET', '/me')['status'], said($t->call('GET', "$ma/roster/cards")), $t->call('GET', "$ma/roster")['json']['picture_login']],
    'switched off: no new sign-in, no cards; who is in plays on');
$t->call('PATCH', $ma, ['login_mode' => 'roster']);
$t->call('POST', "$ma/archive", []);
same([401, 'not_signed_in'], said($p->call('GET', '/me')), 'archived: the child is signed out at once');
same([409, 'class_archived'], said($t->call('GET', "$ma/roster/cards")), 'and there are no cards');
$back = $t->call('POST', "$ma/restore", [])['json']['code'];
same(200, $p->signIn($back, 'Ana C.', $ana['pictures'])['status'], 'restored: the same pictures, a new code');
$t->call('POST', "$ma/archive", []);
$t->call('DELETE', $ma, ['confirm' => 'Pine Room']);
same([401, 'not_signed_in'], said($p->call('GET', '/me')), 'deleted: signed out');
['at' => $ma, 'code' => $back] = picture_class($t);
$t->call('POST', "$ma/regenerate-code", []);
same([404, 'code_not_found'], said($p->call('POST', '/auth/roster/names', ['code' => $back])), 'a new class code ends the one on the cards');
$ben = $cards['Ben C.'];
$t->call('PATCH', "$at/students/{$ben['id']}", ['display_name' => 'Benny C.']);
same(200, $p->signIn($code, 'Benny C.', $ben['pictures'])['status'], 'a new name, the same pictures');
$s->run("UPDATE users SET status = 'suspended' WHERE public_id = ?", [$ben['id']]);
same(false, isset($p->names($code)['Benny C.']), 'a paused child is not in the list');
$s->run("UPDATE roster_credentials r JOIN users u ON u.id = r.user_id SET r.pin_pictures = 'AAAAAAAAAAAA' WHERE u.public_id = ?", [$cards['Eva D.']['id']]);
same([[423, 'locked'], null], [said($p->signIn($code, 'Eva D.', $cards['Eva D.']['pictures'])), cards($t, $at)['Eva D.']['pictures']], 'pictures that cannot be read: "ask your teacher", and an empty card');
same(3, count($t->call('POST', "$at/students/{$cards['Eva D.']['id']}/roster/reset", [])['json']['card']['pictures']), 'which a reset mends');

echo "- nothing shows what it should not\n";
$status = $t->call('GET', "$at/roster")['text'];
foreach (['the names before sign-in' => $namesReply, 'the sign-in' => $signReply, "the child's settings" => $config, 'the paste' => $pasteReply, 'the class page' => $status, 'the roster' => $t->call('GET', "$at/students")['text']] as $what => $text) {
    ok(!preg_match('/"(?:' . implode('|', array_keys(Pictures::LIST)) . ')"|pictures"|pin_|q_grade|question_grade|"grade"|"level"/', $text), "$what: no pictures, no question grade");
}
foreach ([$namesReply, $signReply, $config] as $text) {
    ok(!preg_match('/wrong_tries|last_wrong|attention|locked|pin_length|alert/', $text), 'and to a child nothing about wrong tries');
}
$plain = $s->admin->query("SELECT r.user_id, r.pin_pictures FROM roster_credentials r JOIN users u ON u.id = r.user_id WHERE u.auth_type = 'roster'")->fetchAll();
$key = roster_app()->config;
ok(count($plain) > 50 && !array_filter($plain, fn ($r) => Pictures::open($r['pin_pictures'], $r['user_id'], $key) === null || Pictures::open($r['pin_pictures'], $r['user_id'] + 1, $key) !== null
    || preg_match('/^\d+-\d+-\d+$/D', $r['pin_pictures'])), 'in the database they are encrypted, each for its own child');
$log = '';
foreach ([dirname($s->config) . '/logs', dirname($s->config)] as $folder) {
    foreach (glob("$folder/*.log") as $file) {
        $log .= basename($file) === 'web.log' ? '' : file_get_contents($file);
    }
}
$audit = json_encode($s->admin->query("SELECT actor_role, action, target_type, details FROM audit_log WHERE id > $s->lastAudit AND (action LIKE 'roster.%' OR details LIKE '%roster%')")->fetchAll());
ok(str_contains($log, 'POST /auth/roster/sign-in'), 'the log has the calls');
foreach (['log' => $log, 'audit log' => $audit] as $what => $text) {
    $found = array_filter($secrets, fn ($p) => str_contains($text, implode('","', $p)) || str_contains($text, implode('-', $p)) || str_contains($text, implode(',', $p)));
    ok(!$found && !preg_match('/mitten|penguin|snowman|Maya|Rivera|' . str_replace('-', '-?', $code) . '/', $text), "the $what has no pictures, names or class codes");
}
$kinds = array_column($s->admin->query("SELECT DISTINCT action FROM audit_log WHERE action LIKE 'roster.%' AND id > $s->lastAudit ORDER BY action")->fetchAll(), 'action');
same(['roster.flood', 'roster.locked', 'roster.many_wrong', 'roster.pasted', 'roster.reset', 'roster.unlocked', 'roster.wrong_pictures'], $kinds, 'the audit log has each kind of event');

finish();

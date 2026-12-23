<?php
/* Picture login from the pasted list to the child's session: cards, wrong tries, the lock, reset, limits, who may call what,
   and what never shows. */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

use SnowDay\Auth\{Pictures, RosterNames};

$s = roster_school();
$t = $s->person('t1', 'teacher');
$x = $s->person('t2', 'teacher');
$secrets = [];                                  // every set of pictures seen, to look for in the logs at the end

echo "- switched off until the teacher and the owner want it\n";
$g = $t->call('POST', '/teacher/classes', ['name' => 'Fir Room', 'grade' => 1])['json'];
$ga = "/teacher/classes/{$g['id']}";
same('google', $g['login_mode'], 'a new class has it off');
same([409, 'picture_login_off'], said($t->call('POST', "$ga/roster/paste", ['names' => 'Maya', 'dry_run' => true])), 'no names');
same([409, 'picture_login_off'], said($t->call('GET', "$ga/roster/cards")), 'no cards');
same(['picture_login' => false, 'allowed' => true, 'students' => []], $t->call('GET', "$ga/roster")['json'], 'and the page can say why');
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
ok(!array_filter($cards, fn ($c) => !Pictures::areValid($c['pictures']) || array_keys($c) !== ['id', 'display_name', 'pictures', 'locked']), 'three pictures on each');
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
same([200, 200], [$far->call('POST', "$fa/roster/paste", ['names' => 'Maya', 'dry_run' => true])['status'], $home->call('POST', "$ha/roster/paste", ['names' => 'Maya', 'dry_run' => true])['status']], 'open: both');
$s->flag('student_signup', 'pilot');

echo "- a child signs in\n";
$maya = $cards['Maya Ri.'];
$pad = new Pad();
$r = $pad->call('POST', '/auth/roster/names', ['code' => strtolower($code)]);
same([200, ['names']], [$r['status'], array_keys($r['json'])], 'the names, also for a code in small letters');
ok(!array_filter($r['json']['names'], fn ($n) => array_keys($n) !== ['handle', 'display_name'] || !preg_match('/^[\w-]{24}$/D', $n['handle'])), 'a name and a handle each, nothing else');
$sorted = $want;
$shown = array_column($r['json']['names'], 'display_name');
sort($sorted);
sort($shown);
same($sorted, $shown, 'all thirty');
$namesReply = $r['text'];
$first = array_column($r['json']['names'], 'handle', 'display_name');
ok(!array_intersect($first, $pad->names($code)), 'new handles every time');
ok(!array_filter($cards, fn ($c) => str_contains($namesReply, $c['id'])), "no child's id");
ok(preg_match('/^sd_pad=[0-9a-f]{32}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=86400$/D', $r['headers']['Set-Cookie']) === 1, 'the cookie of the browser');
$r = $pad->call('POST', '/auth/roster/sign-in', ['code' => $code, 'handle' => $first['Maya Ri.'], 'pictures' => $maya['pictures']]);
$signReply = $r['text'];
same([200, 'signed_in', $maya['id'], 'student', 'Maya Ri.', $class['id']], [$r['status'], $r['json']['state'], $r['json']['me']['user']['id'], $r['json']['me']['user']['role'], $r['json']['me']['user']['display_name'], $r['json']['me']['class']['id']],
    'her card signs her in');
ok(preg_match('/^sd=[0-9a-f]{64}; Path=\/; HttpOnly; SameSite=Lax$/D', ((array) $r['headers']['Set-Cookie'])[0]) === 1, 'the same cookie as with Google');
same([200, 200], [$pad->call('GET', '/me')['status'], $pad->call('GET', '/me/config')['status']], 'a full student: /me and the settings');
$config = $pad->call('GET', '/me/config')['text'];
same([403, 'forbidden'], said($pad->call('GET', "$at/roster/cards")), 'who sees no cards');
same(24, strlen($first['Leo K.']), 'a handle is 24 signs');
foreach (['another browser' => [new Pad(), $code], 'another class' => [$pad, picture_class($t)['code']]] as $what => [$p, $c]) {
    same([409, 'names_again'], said($p->call('POST', '/auth/roster/sign-in', ['code' => $c, 'handle' => $first['Maya Ri.'], 'pictures' => $maya['pictures']])), "a handle does not work in $what");
}
foreach (['none' => null, 'two' => ['fox', 'fox'], 'an unknown one' => ['fox', 'fox', 'cat'], 'numbers' => [1, 2, 3], 'a word' => 'fox'] as $what => $p) {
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
same([409, 'not_picture_child'], said($t->call('POST', "$at/students/$gid/roster/reset", [])), 'a Google child has no pictures to reset');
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
        if ($i % 5 === 0) {
            no_limits($s);
        }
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
$h = $pad->names($code)['Maya Ri.'];
same(1, count(array_unique(array_map(fn ($c) => $pad->call('POST', '/auth/roster/sign-in', ['code' => $c, 'handle' => $h, 'pictures' => ['fox', 'fox', 'fox']])['text'], $cases))), 'the sign-in call says the same for each as well');

echo "- limits on codes\n";
steady(30);
no_limits($s);
$p = new Pad();
$p->names($code);
$n = 0;
while (said($p->call('POST', '/auth/roster/names', ['code' => 'CCC-CCD']))[1] === 'code_not_found') {
    $n++;
}
same(10, $n, 'one browser: 10 wrong codes in 15 minutes');
same([429, 200], [$p->call('POST', '/auth/roster/names', ['code' => $code])['status'], (new Pad())->call('POST', '/auth/roster/names', ['code' => $code])['status']], 'then it waits, and the browser beside it does not');
no_limits($s);
for ($n = 0; said((new Pad())->call('POST', '/auth/roster/names', ['code' => 'CCC-CCD']))[1] === 'code_not_found';) {
    $n++;
}
same(120, $n, 'one network, a new browser each time: 120 in 10 minutes');
same([429, 200], [(new Pad())->call('POST', '/auth/roster/names', ['code' => $code])['status'], (new Pad('203.0.113.9'))->call('POST', '/auth/roster/names', ['code' => $code])['status']], 'another network is not touched');
no_limits($s);
$p = new Pad();
for ($n = 0; $p->call('POST', '/auth/roster/names', ['code' => $code])['status'] === 200;) {
    $n++;
}
same(60, $n, 'one browser sees 60 lists in 10 minutes');

echo "- limits on pictures: how many children can one device lock?\n";
['at' => $la, 'code' => $lc] = picture_class($t);
$lk = pasted($t, $la, implode("\n", array_map(fn ($i) => 'Kid ' . chr(65 + $i) . '.', range(0, 25))));
$attack = function (bool $newBrowser, string $ip) use ($s, $lc, $lk): int {
    $p = new Pad($ip);
    $refused = 0;
    foreach ($lk as $name => $card) {
        for ($i = 0; $i < 5; $i++) {
            if ($newBrowser) {
                $p = new Pad($ip);
            }
            $r = $p->signIn($lc, $name, wrong($card['pictures']));
            if ($r['status'] === 429 && ++$refused > 3) {
                break 2;
            }
        }
    }
    return (int) $s->row('SELECT COUNT(*) AS n FROM roster_credentials r JOIN enrollments e ON e.user_id = r.user_id JOIN classes c ON c.id = e.class_id WHERE c.join_code = ? AND r.failed_count >= 5', [str_replace('-', '', $lc)])['n'];
};
$clean = function () use ($s): void {
    steady();
    no_limits($s);
    $s->run('UPDATE roster_credentials SET failed_count = 0');
};
// Ten minutes go by: only the counters of ten minutes start again.
$later = fn () => $s->admin->exec("DELETE FROM rate_limits WHERE bucket LIKE 'roster%:600:%'");
$clean();
same(2, $attack(false, SCHOOL_IP), 'one browser in 10 minutes: 10 wrong tries, 2 children');
$clean();
same(6, $attack(true, SCHOOL_IP), 'the same device, throwing away its cookie each time: 30 wrong tries in the class, 6 children');
same([429, 200], [(new Pad())->signIn($lc, 'Kid Z.', $lk['Kid Z.']['pictures'])['status'], (new Pad('203.0.113.9'))->signIn($lc, 'Kid Z.', $lk['Kid Z.']['pictures'])['status']],
    'the class then waits in that network, and only there');
same(200, (new Pad())->signIn($code, 'Maya Ri.', $new['pictures'])['status'], 'the class next door goes on');
$later();
$attack(true, SCHOOL_IP);
$later();
same(12, $attack(true, SCHOOL_IP), 'in a whole hour: 60 wrong tries, 12 children');
$clean();
$p = new Pad();
$n = 0;
foreach (range(1, 4) as $round) {
    foreach ($lk as $name => $card) {
        $r = $p->signIn($lc, $name, wrong($card['pictures']));
        if ($r['status'] === 429) {
            break;
        }
        $n++;
    }
    $later();
}
same(20, $n, 'one browser that keeps its cookie: 20 wrong tries an hour, so 4 children at most');
$clean();
$p = new Pad();
for ($i = 0; $i < 25; $i++) {
    $last = $p->signIn($lc, 'Kid A.', $lk['Kid A.']['pictures']);
}
same(200, $last['status'], 'right pictures are never counted: 25 times on one shared computer');
$rules = $s->admin->query("SELECT bucket, hits FROM rate_limits WHERE bucket LIKE 'roster\\_try%' AND hits > 0")->fetchAll();
same([], $rules, 'and leave nothing in the counters');

echo "- who may call what\n";
$clean();
$owner = $s->person('boss', 'owner');
$wait = $s->person('waiting', 'teacher', ['approval' => 'pending']);
$see = $s->person('viewer', 'teacher');
$co = $s->person('co', 'teacher');
$cid = $s->idOf($class);
foreach (['viewer' => 'viewer', 'co' => 'coteacher'] as $name => $role) {
    $s->run('INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [$cid, $s->user($name)['id'], $role]);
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
same([200, null, 409], [($r = $p->call('GET', '/me'))['status'], $r['json']['class'], $p->signIn($code, 'Sean O.', $sean['pictures'])['status']], "the older /remove works too: the session lasts out its day without a class, a new sign-in is not possible");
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
same([409, 'class_archived'], said($t->call('GET', "$ma/roster/cards")), 'archived: no cards');
$back = $t->call('POST', "$ma/restore", [])['json']['code'];
same(200, $p->signIn($back, 'Ana C.', $ana['pictures'])['status'], 'restored: the same pictures, a new code');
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
    ok(!preg_match('/"(?:' . implode('|', array_keys(Pictures::LIST)) . ')"|pictures|pin_|q_grade|question_grade|"grade"|"level"/', $text), "$what: no pictures, no question grade");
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
$audit = json_encode($s->admin->query("SELECT actor_role, action, target_type, details FROM audit_log WHERE action LIKE 'roster.%' OR details LIKE '%roster%'")->fetchAll());
ok(str_contains($log, 'POST /auth/roster/sign-in'), 'the log has the calls');
foreach (['log' => $log, 'audit log' => $audit] as $what => $text) {
    $found = array_filter($secrets, fn ($p) => str_contains($text, implode('","', $p)) || str_contains($text, implode('-', $p)) || str_contains($text, implode(',', $p)));
    ok(!$found && !preg_match('/mitten|penguin|snowman|Maya|Rivera|' . str_replace('-', '-?', $code) . '/', $text), "the $what has no pictures, names or class codes");
}
$kinds = array_column($s->admin->query("SELECT DISTINCT action FROM audit_log WHERE action LIKE 'roster.%' ORDER BY action")->fetchAll(), 'action');
same(['roster.locked', 'roster.pasted', 'roster.reset', 'roster.wrong_pictures'], $kinds, 'the audit log has each kind of event');

finish();

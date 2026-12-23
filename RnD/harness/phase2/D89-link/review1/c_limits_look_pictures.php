<?php
/* C, D, E, F. The limits on asking, POST /me/class/look, pictures for children who came with Google, and what is left behind. */
declare(strict_types=1);
require __DIR__ . '/common.php';

$t = $s->person('t1', 'teacher');
$x = $s->person('t2', 'teacher');
$s->run("UPDATE users SET class_limit = 30 WHERE google_sub IN ('seed-tc-t1', 'seed-tc-t2')");
['at' => $at, 'code' => $code, 'class' => $class] = picture_class($t, ['login_mode' => 'both']);
$cards = pasted($t, $at, "Maya Rowe\nLeo Kim\nZoe Ash");
$sit = function (string $name) use ($code, &$cards): Pad {
    $p = new Pad();
    $p->signIn($code, $name, $cards[$name]['pictures']);
    return $p;
};
$mid = $cards['Maya R.']['id'];
$uid = (int) $at_($mid)['id'];

echo "- C: the limits on asking\n";
$clean();
$m = $sit('Maya R.');
$m2 = $sit('Maya R.');                                              // a second session of the same child
$got = [];
foreach ([$m, $m2, $m, $m2, $m] as $i => $b) {                      // ask, take back, ask again, from two sessions
    $got[] = $ask($b, $person("lim$i"))['status'];
    $b->call('DELETE', '/me/google-link', []);
}
$r = $ask($m2, $person('lim5'));
$got[] = $r['status'];
note('five good requests, each taken back, from two sessions; then the sixth', [$got, 'wait' => $r['headers']['Retry-After'] ?? $r['json']['error']['retry_after'] ?? null]);
finding($r['status'] !== 429, 'taking back and asking again, or a second session, gets around five tries in 15 minutes');
$r = $t->call('POST', "$at/students/$mid/google-link", ['credential' => $token($t, $person('lim6'))]);
note("the teacher's screen for the same child, and for another child", [$r['status'], $t->call('POST', "$at/students/{$cards['Leo K.']['id']}/google-link", ['credential' => $token($t, $person('lim7'))])['status']]);
$t->call('POST', "$at/students/{$cards['Leo K.']['id']}/google-link/{$link($cards['Leo K.']['id'])['public_id']}/refuse", []);
// The day: empty the quarter-hour counter each time and count how many a day allows.
$n = 0;
do {
    $s->run("DELETE FROM rate_limits WHERE bucket LIKE 'join:900:g%'");
    $st = $m->call('POST', '/me/google-link', ['credential' => 'a.b.c'])['status'];
    $n++;
} while ($st !== 429 && $n < 40);
$day = (int) $s->row("SELECT MAX(hits) AS n FROM rate_limits WHERE bucket LIKE 'join:86400:g%'")['n'];
note('with the quarter hour emptied each time, the day refuses at try number (this run started at 6 used)', [$n + 6, 'counted' => $day]);
finding($day < 20 || $n + 6 > 21, 'the limit of twenty a day does not hold');
$bad = (int) $s->row("SELECT COALESCE(SUM(hits), 0) AS n FROM rate_limits WHERE bucket LIKE 'auth_google_bad:%'")['n'];
note("junk tokens of one child that reached the network's counter for bad Google tokens (60 in 10 minutes lock Google sign-in for the school)", $bad);
// Can the reply tell whether a Google account is known? Only the holder of a valid token gets any of these.
$clean();
$s->run('DELETE FROM rate_limits');
note('replies for a known and an unknown account need a token signed by Google for that very account; without one', $m->call('POST', '/me/google-link', ['credential' => 'a.b.c'])['json']['error']['code']);

echo "- D: POST /me/class/look\n";
$clean();
$s->flag('student_signup', 'open');
$plain = $t->call('POST', '/teacher/classes', ['name' => 'Pine Room', 'grade' => 3, 'room_number' => '12'])['json'];
$look = fn (Browser|Pad $who, string $c, array $more = []) => $who->call('POST', '/me/class/look', ['code' => $c] + $more);
// A brand-new Google child, before any class.
$new = new Pad();
$r = $new->call('POST', '/auth/google', ['credential' => $token($new, $person('newkid', 'Nia', 'Lund', 'school.example', '909001@student.school.example'))]);
$who = ['a new Google child with no class' => $new, 'a picture child' => $sit('Leo K.'), 'an approved teacher' => as_pad($x), 'a waiting parent' => as_pad($s->person('wp', 'parent', ['approval' => 'pending'])),
    'a denied teacher' => as_pad($s->person('dt', 'teacher', ['approval' => 'revoked'])), 'nobody' => new Pad()];
$pre = new Pad();
$r0 = $pre->call('POST', '/auth/google', ['credential' => $token($pre, $person('half'))]);
$pre->csrf = $r0['json']['csrf'] ?? '';
$who['half signed in (role question open)'] = $pre;
$got = [];
foreach ($who as $what => $b) {
    $a = $look($b, $plain['code']);
    $c = $look($b, $plain['code'], ['i_am_student' => true]);
    $got[$what] = [$a['json']['error']['code'] ?? $a['status'], $c['json']['error']['code'] ?? $c['status']];
}
note('[plain, with i_am_student]', $got);
note('roles after', [$s->user('wp')['role'], $s->user('wp')['approval'], $s->user('dt')['role'], $s->user('dt')['approval']]);
finding($s->user('wp')['role'] !== 'parent' || $s->user('dt')['role'] !== 'teacher' || $got['a denied teacher'][1] === 200 || $got['half signed in (role question open)'][0] === 200, 'looking changed a role, or let in somebody it should not');
$r = $look($new, $plain['code']);
note('the whole reply', $r['json']);
finding(array_keys($r['json']) !== ['class'] || array_keys($r['json']['class']) !== ['name'], 'the reply holds more than the name');
$keep = $new->csrf;
$new->csrf = 'x';
note('without the CSRF value', $look($new, $plain['code'])['status']);
$new->csrf = $keep;
// A class of another school with the school lock: joining tells nothing about it, looking gives its name.
$lockedClass = $t->call('POST', '/teacher/classes', ['name' => 'Elm Room', 'grade' => 3, 'domain_lock' => 'org'])['json'];
$far = new Pad();
$far->call('POST', '/auth/google', ['credential' => $token($far, $person('far', 'Odd', 'Bird', 'students.far.example'))]);
note("a child of another school, a class with the school lock: [look, join]", [$look($far, $lockedClass['code'])['json'], $far->call('POST', '/me/class/join', ['code' => $lockedClass['code']])['json']['error']['code'] ?? 'joined']);
// Guessing: one account, then many accounts on one network.
$clean();
$got = [];
for ($i = 0; $i < 7; $i++) {
    $got[] = $look($new, 'ZZZ-ZZ' . chr(66 + $i))['json']['error']['code'] ?? 200;
}
note('seven wrong codes from one account', $got);
finding(array_search('slow_down', $got, true) !== 5, 'the sixth wrong code is not refused');
$afterOwn = [$look($new, $plain['code'])['json']['error']['code'] ?? 200, $new->call('POST', '/me/class/join', ['code' => $plain['code']])['json']['error']['code'] ?? 'joined'];
note('with its tries used up: [looks at a right code, joins with a right code]', $afterOwn);
finding($afterOwn[1] !== 'joined' && $afterOwn[1] !== 'slow_down', 'unexpected', $afterOwn);
$clean();
$kids = [];
for ($i = 0; $i < 6; $i++) {
    $kids[$i] = as_pad($s->person("lk$i"));
}
$n = 0;
$codes = [];
foreach ($kids as $i => $k) {
    for ($j = 0; $j < 5; $j++) {
        $c = $look($k, 'YY' . chr(65 + $i) . '-ZZ' . chr(66 + $j))['json']['error']['code'] ?? 200;
        $codes[] = $c;
        $n += (int) ($c === 'code_not_found');
    }
}
note('six accounts on one network, five wrong codes each: how many were answered "code_not_found" before "slow_down"', [$n, array_count_values($codes)]);
finding($n > 20, 'many accounts on one network get more than twenty guesses in ten minutes');
$s->flag('student_signup', 'pilot');

echo "- E: pictures for children who came with Google\n";
$clean();
$s->flag('student_signup', 'open');
$gk = $person('gkid', 'Maya', 'Rowe', 'school.example', 'mrowe27@student.school.example');     // a namesake of the pasted Maya R.
[$st, $gid, $gpad] = $enter($gk);
$gpad->call('POST', '/me/class/join', ['code' => $code]);
$mail = $person('mailname', 'krivera', '', 'school.example', 'krivera@student.school.example');   // Google gives the mail name as the first name
[, $nid, $npad] = $enter($mail);
$npad->call('POST', '/me/class/join', ['code' => $code]);
['at' => $xat] = picture_class($x, ['login_mode' => 'both']);
$viewer = $s->person('vw', 'teacher');
$s->run('INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [$s->idOf($class), $s->user('vw')['id'], 'viewer']);
$iso = [];
foreach (['another teacher, this class' => [$x, $at], 'another teacher, through their own class' => [$x, $xat], 'a viewer' => [$viewer, $at], 'the child' => [$gpad, $at]] as $what => [$b, $base]) {
    $keep = $b->csrf;
    $iso[$what] = [$b->call('POST', "$base/roster/give-all", [])['status'], $b->call('POST', "$base/students/$gid/roster/reset", [])['status'], $b->call('GET', "$base/roster/cards")['status'],
        $b->call('POST', "$base/roster/$gid/unlock", [])['status']];
    $b->csrf = $keep;
}
note('[give-all, reset, cards, unlock] of this class\'s Google child', $iso);
$cardsOfX = $x->call('GET', "$xat/roster/cards")['json']['cards'] ?? [];
finding($s->row('SELECT user_id FROM roster_credentials WHERE user_id = ?', [$at_($gid)['id']]) !== [] || $cardsOfX !== [], 'somebody outside the class gave or saw a card');
$r = $t->call('POST', "$at/roster/give-all", []);
$all = array_column($r['json']['cards'], null, 'id');
note('give-all', [$r['status'], 'made' => count($r['json']['made']), 'names' => array_column($r['json']['cards'], 'display_name')]);
$names = (new Pad())->call('POST', '/auth/roster/names', ['code' => $code])['text'];
finding(str_contains($names, '@') || stripos($names, 'mrowe27') !== false || stripos($names, 'student.school') !== false, 'the list of names holds an address or a part of one');
finding(stripos($names, 'Krivera') !== false, 'when Google gives the mail name as the first name ("krivera"), that part of the address is the child\'s name, and with a card it is now on the list anybody with the class code can read (the name itself is older than this branch)');
$p = new Pad();
$r = $p->signIn($code, $all[$gid]['display_name'], $all[$gid]['pictures']);
note('pictures lead to', [$r['status'], ($r['json']['me']['user']['id'] ?? null) === $gid ? 'the same account' : 'ANOTHER', $at_($gid)['auth_type'], $at_($gid)['google_sub']]);
finding(($r['json']['me']['user']['id'] ?? null) !== $gid || $at_($gid)['google_sub'] !== 'rev-gkid', 'the pictures of a Google child lead elsewhere, or the Google id changed');
for ($i = 0; $i < 6; $i++) {
    $r = (new Pad())->signIn($code, $all[$gid]['display_name'], wrong($all[$gid]['pictures']));
}
$locked = [$r['json']['error']['code'] ?? $r['status'], (new Pad())->signIn($code, $all[$gid]['display_name'], $all[$gid]['pictures'])['json']['error']['code'] ?? 200, $enter($gk)[0], $gpad->call('GET', '/me')['status']];
note('six wrong tries: [the last answer, the right pictures now, Google sign-in, the session that was open]', $locked);
finding($locked[0] !== 'locked' || $locked[1] !== 'locked', 'wrong tries do not lock a Google child\'s pictures');
finding($locked[2] !== 200, 'a classmate who locks the pictures also locks the Google sign-in');
$t->call('POST', "$at/roster/$gid/unlock", []);
// The ceiling of a class (300 a minute) with right pictures of a Google child, in a network that never saw the class.
$clean();
$ip = '203.0.113.99';
$flood = new Pad($ip);
$last = null;
for ($i = 0; $i < 305; $i++) {
    $last = $flood->call('POST', '/auth/roster/names', ['code' => $code])['status'];
}
$after = (new Pad($ip))->signIn($code, $all[$gid]['display_name'], $all[$gid]['pictures']);
note('305 calls for the names from one network, then right pictures from there / from the school', [$last, $after['json']['error']['code'] ?? $after['status'],
    (new Pad())->signIn($code, $all[$gid]['display_name'], $all[$gid]['pictures'])['status']]);
// A big class: 60 Google children get their cards in one go.
$clean();
['at' => $bat, 'code' => $bcode, 'class' => $big] = picture_class($t, ['login_mode' => 'both', 'name' => 'Big Room', 'max_students' => 60]);
$bid = $s->idOf($big);
for ($i = 0; $i < 60; $i++) {
    $s->run("INSERT INTO users (public_id, google_sub, role, role_source, hd, email_domain, display_name, created_at) VALUES (?, ?, 'student', 'domain', 'school.example', 'student.school.example', ?, UTC_TIMESTAMP())",
        [SnowDay\Auth\Accounts::publicId(), "seed-tc-big$i", $i % 3 === 0 ? 'Maya R.' : 'Kid ' . chr(65 + intdiv($i, 26)) . chr(65 + $i % 26) . '.']);
    $s->run("INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES (?, (SELECT id FROM users WHERE google_sub = ?), 'active', UTC_TIMESTAMP())", [$bid, "seed-tc-big$i"]);
}
$t0 = microtime(true);
$r = $t->call('POST', "$bat/roster/give-all", []);
$ms = (int) ((microtime(true) - $t0) * 1000);
$dn = array_column($r['json']['cards'] ?? [], 'display_name');
note('give-all for 60 Google children, 20 of them called "Maya R."', [$r['status'], 'ms' => $ms, 'made' => count($r['json']['made'] ?? []), 'different names' => count(array_unique(array_map('mb_strtolower', $dn)))]);
finding($r['status'] !== 200 || count(array_unique(array_map('mb_strtolower', $dn))) !== 60 || $ms > 10000, 'give-all on a class of 60 fails, is slow, or leaves two of a name');
$s->flag('student_signup', 'pilot');

echo "- F: what is left when a class is deleted for good\n";
$clean();
['at' => $dat, 'code' => $dcode, 'class' => $dclass] = picture_class($t, ['login_mode' => 'both', 'name' => 'Gone Room']);
$dk = pasted($t, $dat, "Tim Oak\nLiv Ash");
$liv = new Pad();
$liv->signIn($dcode, 'Liv A.', $dk['Liv A.']['pictures']);
$lg = $person('liv', 'Liv', 'Ash', 'school.example', '808001@student.school.example');
$ask($liv, $lg);
$t->call('POST', "$dat/students/{$dk['Liv A.']['id']}/google-link/{$link($dk['Liv A.']['id'])['public_id']}/approve", []);
$lid = (int) $at_($dk['Liv A.']['id'])['id'];
$t->call('POST', "$dat/archive", []);
$r = $t->call('DELETE', $dat, ['confirm' => 'Gone Room']);
$u = $at_($dk['Liv A.']['id']);
$left = ['class row' => $s->row('SELECT status FROM classes WHERE public_id = ?', [$dclass['id']])['status'] ?? 'gone', 'account' => [$u['auth_type'] ?? null, $u['status'] ?? null, $u['hd'] ?? null],
    'pictures kept' => $s->row('SELECT user_id FROM roster_credentials WHERE user_id = ?', [$lid]) !== [], 'link row' => $s->row('SELECT state, approved_by IS NOT NULL AS by_known, google_name FROM google_links WHERE user_id = ?', [$lid]),
    'enrollments' => (int) $s->row('SELECT COUNT(*) AS n FROM enrollments WHERE user_id = ?', [$lid])['n'], 'the other child' => $at_($dk['Tim O.']['id']) === [] ? 'gone' : 'STILL THERE'];
note('deleted: ' . $r['status'], $left);
$in = $enter($lg);
$names = (new Pad())->call('POST', '/auth/roster/names', ['code' => $dcode]);
note('the linked child: [Google sign-in, is the same account, the old code on the pad]', [$in[0], $in[1] === $dk['Liv A.']['id'], $names['json']['error']['code'] ?? $names['status']]);
$owner = $s->person('boss', 'owner');
note('undo by the owner for a linked child with no class', $owner->call('DELETE', "/owner/google-links/{$dk['Liv A.']['id']}", [])['json']['error']['code'] ?? 'OK');
// Does the old card work again when this account joins another class by code?
$in[2]->call('POST', '/me/class/join', ['code' => $code]);
$r = (new Pad())->signIn($code, 'Liv A.', $dk['Liv A.']['pictures']);
note('the old card of the deleted class, after the account joined another class with Google', [$r['status'], ($r['json']['me']['user']['id'] ?? null) === $dk['Liv A.']['id']]);
$s->run('DELETE FROM users WHERE id = ?', [$lid]);
$stores = $s->admin->query("SELECT COUNT(*) FROM audit_log WHERE action LIKE 'google_link.%' AND (details LIKE '%@%' OR details LIKE '%rev-%' OR details LIKE '%example%')")->fetchColumn();
finding((int) $stores > 0, 'the audit log of the link holds an address, a Google id or a domain');

echo "\ndone\n";

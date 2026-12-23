<?php
/* B. Identity rules: tokens, identities that belong to somebody, the hold on a waiting Google account, what is left after no / expiry /
   undo, the owner's pattern rules at the moment of the yes, and many at the same moment. */
declare(strict_types=1);
require __DIR__ . '/common.php';

$t = $s->person('t1', 'teacher');
$s->run("UPDATE users SET class_limit = 30 WHERE google_sub = 'seed-tc-t1'");
['at' => $at, 'code' => $code, 'class' => $class] = picture_class($t, ['login_mode' => 'both']);
$cards = pasted($t, $at, "Maya Rowe\nLeo Kim\nZoe Ash\nBen Fox\nAda Orr\nSam Pine\nIda Elm\nJoe Ray");
$sit = function (string $name) use ($code, &$cards): Pad {
    $p = new Pad();
    $p->signIn($code, $name, $cards[$name]['pictures']);
    return $p;
};
$drop = function (string $public) use ($s): void {
    $s->run("UPDATE users SET auth_type = 'roster', google_sub = NULL, email_hmac = NULL, email_domain = NULL WHERE public_id = ?", [$public]);
    $s->run('DELETE FROM google_links WHERE user_id = (SELECT id FROM users WHERE public_id = ?)', [$public]);
};
$mid = $cards['Maya R.']['id'];
$m = $sit('Maya R.');
$count = fn () => [(int) $s->row('SELECT COUNT(*) AS n FROM google_links')['n'], (int) $s->row("SELECT COUNT(*) AS n FROM users WHERE google_sub LIKE 'rev-%'")['n']];

echo "- tokens Google would not have given\n";
$bad = [
    'another audience' => ['aud' => 'someone-else.apps.googleusercontent.com'],
    'another app of the family (azp)' => ['azp' => 'someone-else.apps.googleusercontent.com'],
    'expired' => ['exp' => time() - 10, 'iat' => time() - 4000],
    'from the future' => ['iat' => time() + 600],
    'another issuer' => ['iss' => 'https://accounts.google.com.evil.example'],
    'address not verified' => ['email_verified' => false],
    'address verified as the text "true"' => ['email_verified' => 'true'],
    'no address' => ['email' => null],
    'no sub' => ['sub' => null],
    'sub with a space' => ['sub' => 'rev bad'],
];
$got = [];
foreach ($bad as $what => $change) {
    $clean();
    $who = $change + $person('tok');
    $r = $m->call('POST', '/me/google-link', ['credential' => $google->token($m->call('POST', '/auth/nonce', [])['json']['nonce'], $who)]);
    $got[$what] = $r['json']['error']['code'] ?? $r['status'];
}
note('refusals', $got);
finding(in_array(202, $got, true) || $link($mid) !== [], 'a token Google would not have given made a request', $got);
$clean();
$nonce = $m->call('POST', '/auth/nonce', [])['json']['nonce'];
$good = $google->token($nonce, $person('tok'));
[$h, $p, $sig] = explode('.', $good);
$none = PretendGoogle::b64(json_encode(['alg' => 'none', 'kid' => 'k1', 'typ' => 'JWT'])) . ".$p.";
$hs = PretendGoogle::b64(json_encode(['alg' => 'HS256', 'kid' => 'k1', 'typ' => 'JWT'])) . ".$p." . PretendGoogle::b64(hash_hmac('sha256', 'x', 'y', true));
$other = new PretendGoogle('k1');                                   // a key of the attacker's with the same key id
$forged = $other->token($nonce, $person('tok'));
$swapped = "$h." . PretendGoogle::b64(json_encode(['sub' => 'rev-swapped'] + json_decode(base64_decode(strtr($p, '-_', '+/')), true))) . ".$sig";
$r = [];
foreach (['alg none' => $none, 'HS256' => $hs, "signed with somebody else's key" => $forged, 'claims swapped under a real signature' => $swapped] as $what => $tk) {
    $jar = $m->cookies;
    $r[$what] = $m->call('POST', '/me/google-link', ['credential' => $tk])['json']['error']['code'] ?? 'ACCEPTED';
    $m->cookies = $jar;                                             // the nonce cookie again, so that only the signature can be the reason
}
note('unsigned and forged', $r);
finding(in_array('ACCEPTED', $r, true), 'an unsigned or forged token was accepted', $r);
// Replays: the same token twice; a token whose nonce belongs to another browser; a token already used to sign in.
$clean();
$other = new Pad();
$tk = $google->token($other->call('POST', '/auth/nonce', [])['json']['nonce'], $person('rep'));
$r = ['nonce of another browser' => $m->call('POST', '/me/google-link', ['credential' => $tk])['json']['error']['code'] ?? 'ACCEPTED'];
$tk = $token($m, $person('rep'));
$jar = $m->cookies;
$first = $m->call('POST', '/me/google-link', ['credential' => $tk])['status'];
$m->call('DELETE', '/me/google-link', []);
$m->cookies = $jar;
$r['the same token again'] = $m->call('POST', '/me/google-link', ['credential' => $tk])['json']['error']['code'] ?? 'ACCEPTED';
$z = $sit('Zoe A.');
$z->cookies['sd_nonce'] = $jar['sd_nonce'] ?? '';
$r['the same token by another child with the cookie copied'] = $z->call('POST', '/me/google-link', ['credential' => $tk])['json']['error']['code'] ?? 'ACCEPTED';
note("first use $first, then", $r);
finding(in_array('ACCEPTED', $r, true), 'a token was used twice', $r);

echo "- school addresses with and without Google's word for them\n";
$rule('staffonly.example', 'staff');
foreach ([
    'student ending, Workspace says so' => [$person('h1', hd: 'school.example', email: '555001@student.school.example'), 202],
    'student ending, no hd at all (anybody can make such a Google account)' => [$person('h2', email: '555002@student.school.example'), 202],
    'staff ending, no hd' => [$person('h3', email: 'ann@staffonly.example'), 403],
    'staff ending inside another Workspace' => [$person('h4', hd: 'evil.example', email: 'ann@staffonly.example'), 403],
    'Workspace is the staff ending, address elsewhere' => [$person('h5', hd: 'staffonly.example', email: 'kid@pupils.staffonly.example'), 403],
] as $what => [$who, $want]) {
    $clean();
    $drop($mid);
    $r = $ask($m, $who);
    $l = $link($mid);
    note($what, [$r['status'], $r['json']['error']['code'] ?? null, 'kind' => $l['google_account'] ?? null, 'domain kept' => $l['email_domain'] ?? null]);
    finding($r['status'] !== $want, "$what: wanted $want");
}
$drop($mid);

echo "- the owner's rules with a pattern, at the moment of the yes\n";
// One ending for children and staff, told apart by the part before the @: numbers are students, the rest is staff.
$rule('mixed.example', 'student', '[0-9]+', 10);
$rule('mixed.example', 'staff', null, 0);
$clean();
$kid = $person('mix1', 'Maya', 'Rowe', 'mixed.example', '204455@mixed.example');
$staff = $person('mix2', 'Ann', 'Lee', 'mixed.example', 'ann.lee@mixed.example');
note('the staff address asks', $ask($m, $staff)['json']['error']['code'] ?? 'ACCEPTED');
$r = $ask($m, $kid);
note('the student address asks', [$r['status'], $link($mid)['google_account'] ?? null]);
$req = $link($mid)['public_id'] ?? 'none';
$r = $t->call('POST', "$at/students/$mid/google-link/$req/approve", []);
note('the teacher says yes', [$r['status'], $r['json']['error']['code'] ?? null, 'request left' => $link($mid) !== [], 'linked' => $at_($mid)['google_sub'] !== null]);
finding($r['status'] !== 200, 'a student whose school tells students from staff by a pattern can ask but can never be approved: the yes answers "google_not_for_players" and deletes the request (the pattern is read without the address)');
$s->flag('student_signup', 'open');
note('the same account signing in by itself', array_slice($enter($kid), 0, 2));
$s->flag('student_signup', 'pilot');
$s->run("DELETE FROM users WHERE google_sub = 'rev-mix1'");
$drop($mid);
// The other way round: staff by pattern, the rest students. The rule is added while the request waits.
$s->run("DELETE FROM domain_rules WHERE note = 'rev-test'");
$rule('late.example', 'student', null, 0);
$clean();
$who = $person('late1', 'Tom', 'Lee', 'late.example', 't.lee@late.example');
$ask($m, $who);
$rule('late.example', 'staff', 't\..*', 10);
$req = $link($mid)['public_id'];
$r = $t->call('POST', "$at/students/$mid/google-link/$req/approve", []);
note('a staff pattern added while the request waited, then yes', [$r['status'], $r['json']['error']['code'] ?? null]);
finding($r['status'] === 200, 'a staff rule with a pattern, added while a request waits, is not seen at the yes (low: asked with the rules of that day; the owner can undo)');
$drop($mid);
$s->run("DELETE FROM domain_rules WHERE note = 'rev-test'");

echo "- the hold on a waiting Google account\n";
$s->flag('student_signup', 'open');
$clean();
$who = $person('hold1', 'Maya', 'Rowe');                            // private account: it would get the role question
$pre = new Pad();
$r0 = $pre->call('POST', '/auth/google', ['credential' => $token($pre, $who)]);          // the question is open in another tab
$pre->csrf = $r0['json']['csrf'] ?? '';
$ask($m, $who);
$before = $count();
$r = [$enter($who)[1], $pre->call('POST', '/auth/role', ['answer' => 'no'])['json']['error']['code'] ?? 'ACCEPTED'];
note('waiting: [signs in again, answers an open role question "I am a student"]', [$r, 'rows before and after' => [$before, $count()]]);
finding($r !== ['google_waiting', 'google_waiting'] || $count()[1] !== 0, 'a waiting Google account got an account of its own', $r);
// An open role question, then the yes, then the answer "teacher".
$pre = new Pad();
$r0 = $pre->call('POST', '/auth/google', ['credential' => $token($pre, $who)]);
note('a new sign-in while waiting', [$r0['status'], $r0['json']['error']['code'] ?? $r0['json']['state'] ?? null]);
$m->call('DELETE', '/me/google-link', []);
$pre = new Pad();
$r0 = $pre->call('POST', '/auth/google', ['credential' => $token($pre, $who)]);
$pre->csrf = $r0['json']['csrf'] ?? '';
$ask($m, $who);
$t->call('POST', "$at/students/$mid/google-link/{$link($mid)['public_id']}/approve", []);
$r = $pre->call('POST', '/auth/role', ['answer' => 'teacher', 'adult' => true, 'consent_version' => 1]);
$row = $s->row("SELECT role, approval, email, public_id FROM users WHERE google_sub = 'rev-hold1'");
note('role question opened before, answered "teacher" after the yes', [$r['status'], $r['json']['me']['user']['role'] ?? $r['json']['error']['code'] ?? null, $row['role'] ?? null, 'address stored' => ($row['email'] ?? null) !== null,
    'is Maya' => ($row['public_id'] ?? '') === $mid]);
finding(($row['role'] ?? '') !== 'student' || ($row['email'] ?? null) !== null, 'an open role question turned the linked child into a grown-up or stored an address', $row);
$t->call('DELETE', "$at/students/$mid/google-link", []);
$m = $sit('Maya R.');

echo "- after no, taking back, running out, undo: is the Google account free, is anything left\n";
foreach (['no' => fn ($req) => $t->call('POST', "$at/students/$mid/google-link/$req/refuse", []), 'taken back' => fn ($req) => $m->call('DELETE', '/me/google-link', []),
    'run out' => fn ($req) => $s->run("UPDATE google_links SET expires_at = '2026-01-01 00:00:00' WHERE public_id = ?", [$req]),
    'undo' => function ($req) use ($t, $at, $mid) { $t->call('POST', "$at/students/$mid/google-link/$req/approve", []); $t->call('DELETE', "$at/students/$mid/google-link", []); }] as $what => $end) {
    $clean();
    $drop($mid);
    $m = $sit('Maya R.');
    $who = $person('free' . substr(md5($what), 0, 4), 'Maya', 'Rowe', 'school.example', '55' . random_int(1000, 9999) . '@student.school.example');
    $ask($m, $who);
    $end($link($mid)['public_id']);
    $left = $link($mid);
    $u = $at_($mid);
    $z = $sit('Zoe A.');
    $second = $ask($z, $who);                                      // can another child ask for it now?
    $z->call('DELETE', '/me/google-link', []);
    $in = $enter($who);
    $own = $s->row('SELECT public_id, role, needs_code FROM users WHERE google_sub = ?', [$who['sub']]);
    note($what, ['row left' => $left === [] ? null : $left['state'], 'child' => [$u['auth_type'], $u['google_sub'], $u['email_hmac'] === null], 'another child asks' => $second['json']['error']['code'] ?? $second['status'],
        'signs in' => [$in[0], $in[1] === $mid ? 'AS MAYA' : (is_string($in[1]) && strlen($in[1]) === 12 ? 'a new player' : $in[1])], 'its own account' => $own === [] ? null : [$own['role'], (int) $own['needs_code']]]);
    finding($in[1] === $mid || $u['google_sub'] !== null || $second['status'] !== 202 && $what !== 'run out', "after \"$what\" the Google account is not cleanly free");
    if ($what === 'run out') {
        finding($left !== [] && $left['google_sub'] !== null, 'a request that ran out keeps the Google id and the fingerprint until somebody, anywhere, asks again (GoogleLink::tidy is called by no nightly job)',
            ['still there after the account signed in by itself' => $link($mid) !== []]);
        finding($second['status'] !== 202, 'a run-out request of one child still blocks another child from asking with that account', $second['json']['error']['code'] ?? null);
    }
    $s->run('DELETE FROM users WHERE google_sub = ?', [$who['sub']]);
}
$s->flag('student_signup', 'pilot');

echo "- the trap: the school account signed in on the title page first\n";
$clean();
$drop($mid);
$m = $sit('Maya R.');
$who = $person('trap', 'Maya', 'Rowe', 'school.example', '556677@student.school.example');
$in = $enter($who);
$r = $ask($m, $who);
note('signs in first (a new empty player), then asks from the picture account', [$in[0], $r['status'], $r['json']['error']['code'] ?? null, $r['json']['error']['message'] ?? null]);
$empty = $s->row("SELECT id, needs_code FROM users WHERE google_sub = 'rev-trap'");
$s->run("DELETE FROM users WHERE google_sub = 'rev-trap'");

echo "- many at the same moment (four web servers)\n";
$browser = function (string $name) use ($s, $code, &$cards): Browser {
    $b = new Browser($s->sites[0] . '/api/v1');
    $h = array_column($b->call('POST', '/auth/roster/names', ['code' => $code])['json']['names'], 'handle', 'display_name')[$name];
    $b->call('POST', '/auth/roster/sign-in', ['code' => $code, 'handle' => $h, 'pictures' => $cards[$name]['pictures']]);
    return $b;
};
$call = fn (Browser $b, array $who) => [$b, 'POST', '/me/google-link', ['credential' => $token($b, $who)]];
$names = ['Maya R.', 'Leo K.', 'Zoe A.', 'Ben F.', 'Ada O.', 'Sam P.', 'Ida E.', 'Joe R.'];
$odd = [];
$s->flag('student_signup', 'open');
for ($round = 0; $round < 5; $round++) {
    $clean();
    foreach ($names as $n) {
        $drop($cards[$n]['id']);
    }
    // Eight children ask with the SAME Google account at once.
    $bs = array_map($browser, $names);
    $who = $person("same$round", hd: 'student.school.example');
    $rs = $s->together(array_map(fn ($b) => $call($b, $who), $bs));
    $n = (int) $s->row('SELECT COUNT(*) AS n FROM google_links WHERE google_sub = ?', [$who['sub']])['n'];
    $ok = count(array_filter($rs, fn ($r) => $r['status'] === 202));
    $n === 1 && $ok === 1 || $odd[] = ['eight for one account', $n, array_column($rs, 'status')];
    // All eight teachers' yes for that one request, and the account signing in by itself, all at once.
    $l = $s->row('SELECT l.public_id, u.public_id AS child FROM google_links l JOIN users u ON u.id = l.user_id WHERE l.google_sub = ?', [$who['sub']]);
    $new = new Browser($s->sites[0] . '/api/v1');
    $new->cookies = ['sd' => 'none'];
    $rs = $s->together([...array_fill(0, 6, [$t, 'POST', "$at/students/{$l['child']}/google-link/{$l['public_id']}/approve", []]), [$new, 'POST', '/auth/google', ['credential' => $token($new, $who)]],
        [$t, 'DELETE', "$at/students/{$l['child']}/google-link", []]]);
    $users = (int) $s->row('SELECT COUNT(*) AS n FROM users WHERE google_sub = ?', [$who['sub']])['n'];
    $u = $at_($l['child']);
    $lk = $link($l['child']);
    $whole = ($u['google_sub'] === null && $u['auth_type'] === 'roster' && ($lk === [] || $lk['state'] === 'pending')) || ($u['google_sub'] !== null && $u['auth_type'] === 'google' && ($lk['state'] ?? '') === 'linked');
    $users <= 1 && $whole && count(array_filter(array_slice($rs, 0, 6), fn ($r) => $r['status'] === 200)) <= 1 || $odd[] = ['six yeses, a sign-in and an undo', $users, array_column($rs, 'status'), $u['auth_type'], $lk['state'] ?? null];
    $s->run('DELETE FROM users WHERE google_sub = ? AND public_id <> ?', [$who['sub'], $l['child']]);
    // One child, eight different Google accounts at once (eight sessions of the same child).
    $drop($cards['Maya R.']['id']);
    $s->run("DELETE FROM rate_limits WHERE bucket LIKE 'join:%'");
    $bs = array_map(fn () => $browser('Maya R.'), range(1, 5));
    $rs = $s->together(array_map(fn ($b, $i) => $call($b, $person("many$round-$i")), $bs, array_keys($bs)));
    $n = (int) $s->row('SELECT COUNT(*) AS n FROM google_links l JOIN users u ON u.id = l.user_id WHERE u.public_id = ?', [$cards['Maya R.']['id']])['n'];
    $n === 1 && count(array_filter($rs, fn ($r) => $r['status'] === 202)) === 1 || $odd[] = ['five accounts for one child', $n, array_column($rs, 'status')];
    // Two children wait, each with an account; both yeses at once, and each child's account tries to sign in.
    $drop($cards['Maya R.']['id']);
    $drop($cards['Leo K.']['id']);
    $s->run("DELETE FROM rate_limits WHERE bucket LIKE 'join:%'");
    [$b1, $b2] = [$browser('Maya R.'), $browser('Leo K.')];
    [$w1, $w2] = [$person("pa$round", hd: 'student.school.example'), $person("pb$round", hd: 'student.school.example')];
    $b1->call('POST', '/me/google-link', ['credential' => $token($b1, $w1)]);
    $b2->call('POST', '/me/google-link', ['credential' => $token($b2, $w2)]);
    [$l1, $l2] = [$link($cards['Maya R.']['id'])['public_id'], $link($cards['Leo K.']['id'])['public_id']];
    $rs = $s->together([[$t, 'POST', "$at/students/{$cards['Maya R.']['id']}/google-link/$l1/approve", []], [$t, 'POST', "$at/students/{$cards['Leo K.']['id']}/google-link/$l2/approve", []],
        [$t, 'POST', "$at/students/{$cards['Maya R.']['id']}/google-link/$l2/approve", []], [$t, 'POST', "$at/students/{$cards['Leo K.']['id']}/google-link/$l1/approve", []]]);
    [$at_($cards['Maya R.']['id'])['google_sub'], $at_($cards['Leo K.']['id'])['google_sub']] === [$w1['sub'], $w2['sub']] || $odd[] = ['crossed yeses', array_column($rs, 'status')];
}
$s->flag('student_signup', 'pilot');
finding($odd !== [], 'under many requests at once the one-to-one rule broke', $odd);
$dupes = $s->admin->query('SELECT google_sub, COUNT(*) AS n FROM users WHERE google_sub IS NOT NULL GROUP BY google_sub HAVING n > 1')->fetchAll();
finding($dupes !== [], 'two accounts share a Google id', $dupes);

echo "\ndone\n";

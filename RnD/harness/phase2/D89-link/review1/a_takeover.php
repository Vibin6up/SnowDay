<?php
/* A. Taking over a child: what the teacher is shown about the Google account, who can say yes, and requests that get stuck. */
declare(strict_types=1);
require __DIR__ . '/common.php';

$t = $s->person('t1', 'teacher');
$x = $s->person('t2', 'teacher');
$s->run("UPDATE users SET class_limit = 30 WHERE google_sub IN ('seed-tc-t1', 'seed-tc-t2')");
['at' => $at, 'code' => $code, 'class' => $class] = picture_class($t, ['login_mode' => 'both']);
$cards = pasted($t, $at, "Maya Rowe\nLeo Kim\nZoe Ash\nBen Fox\nAda Orr\nSam Pine");
$mid = $cards['Maya R.']['id'];
$sit = function (string $name) use ($code, &$cards): Pad {
    $p = new Pad();
    $p->signIn($code, $name, $cards[$name]['pictures']);
    return $p;
};
$drop = function (string $public) use ($s): void {
    $s->run("UPDATE users SET auth_type = 'roster', google_sub = NULL, email_hmac = NULL, email_domain = NULL WHERE public_id = ?", [$public]);
    $s->run('DELETE FROM google_links WHERE user_id = (SELECT id FROM users WHERE public_id = ?)', [$public]);
};

echo "- what the teacher sees when a classmate who knows Maya's pictures asks with an account of their own\n";
$thief = $sit('Maya R.');                                   // the classmate, with Maya's printed card
foreach ([
    'a private account that calls itself Maya Rowe' => $person('thief1', 'Maya', 'Rowe'),
    'a Workspace anybody can register, on a "student." name, while the pilot fence is closed' => $person('thief2', 'Maya', 'Rowe', 'evil.example', 'maya@student.evil.example'),
    'the same on "students.evil.example"' => $person('thief3', 'Maya', 'Rowe', 'students.evil.example'),
    'another school the owner never let in' => $person('thief4', 'Maya', 'Rowe', 'otherschool.example'),
] as $what => $who) {
    $clean();
    $drop($mid);
    $r = $ask($thief, $who);
    $see = $rows($t, $at)[$mid]['request'] ?? null;
    note($what, [$r['status'], $see === null ? null : ['google_name' => $see['google_name'], 'google_account' => $see['google_account']]]);
    if (str_contains($what, 'student')) {
        finding(($see['google_account'] ?? '') === 'student', "google_account says \"student\" for $what (sign-in itself: " . $enter($who)[1] . ' before the request, see below)');
    }
}
$clean();
$drop($mid);
same('pilot', roster_app()->flags->get('student_signup'), 'the fence is closed in this run');
$who = $person('thief5', 'Maya', 'Rowe', 'evil.example', 'maya@student.evil.example');
note('that Workspace account signing in by itself, fence closed', array_slice($enter($who), 0, 2));

echo "- hostile profile names\n";
foreach ([
    'html' => ['<img src=x onerror=alert(1)>', '<b>x</b>'],
    'direction override' => ["Maya\u{202E}ayaM", "R\u{202E}owe"],
    'zero width' => ["Ma\u{200B}ya", 'Rowe'],
    'look-alike Cyrillic' => ["Mаyа", 'Rowe'],                        // Cyrillic a
    'teacher-like words' => ['Approved by', 'Teacher'],
    'very long' => [str_repeat('Maya', 40), str_repeat('Rowe', 40)],
    'emoji and quotes' => ["Maya\"'🙂", "Ro'we"],
    'name is the mail name' => ['mrowe', ''],
] as $what => [$given, $family]) {
    $clean();
    $drop($mid);
    $who = $person('n' . substr(md5($what), 0, 6), $given, $family);
    $r = $ask($thief, $who);
    $see = $rows($t, $at)[$mid]['request'] ?? null;
    note($what, [$r['status'], $see['google_name'] ?? null, 'bytes' => $see === null || $see['google_name'] === null ? null : bin2hex($see['google_name'])]);
    $bad = $see !== null && $see['google_name'] !== null && preg_match('/[<>"&\x{200B}-\x{200F}\x{202A}-\x{202E}\x{2066}-\x{2069}]|.{25,}/u', $see['google_name']) === 1;
    finding($bad, "profile name \"$what\" reaches the teacher's page unfiltered");
}

echo "- who can say yes\n";
$clean();
$drop($mid);
$ask($thief, $person('thief9', 'Leo', 'Kim'));
$req = $link($mid)['public_id'];
$parent = $s->person('par', 'parent');
$waiting = $s->person('wt', 'teacher', ['approval' => 'pending']);
$paused = $s->person('pz', 'teacher');
$s->run('INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [$s->idOf($class), $s->user('pz')['id'], 'coteacher']);
$s->run("UPDATE users SET status = 'suspended' WHERE google_sub = 'seed-tc-pz'");
$denied = $s->person('dn', 'teacher');
$s->run('INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [$s->idOf($class), $s->user('dn')['id'], 'coteacher']);
$s->run("UPDATE users SET approval = 'revoked' WHERE google_sub = 'seed-tc-dn'");
$parentStaff = $s->person('ps', 'parent');
$s->run('INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [$s->idOf($class), $s->user('ps')['id'], 'viewer']);
['at' => $xat, 'class' => $xclass] = picture_class($x, ['login_mode' => 'both']);
$leo = $sit('Leo K.');
$got = [];
foreach (['the child herself' => $thief, 'a classmate' => $leo, 'a parent' => $parent, 'a waiting teacher' => $waiting, 'a paused co-teacher' => $paused, 'a denied co-teacher' => $denied,
    'a parent who is a viewer' => $parentStaff, 'another class\'s teacher' => $x] as $what => $one) {
    $keep = $one->csrf;
    $got[$what] = [$one->call('POST', "$at/students/$mid/google-link/$req/approve", [])['status'], $one->call('POST', "$xat/students/$mid/google-link/$req/approve", [])['status'],
        $one->call('POST', "/owner/google-links/$req/approve", [])['status'], $one->call('GET', "$at/google-links")['status']];
    $one->csrf = $keep;
}
note('[own class address, other class address, owner address, the list]', $got);
finding(count(array_filter($got, fn ($g) => in_array(200, $g, true) && $g !== [403, 404, 403, 200])) > 0 || $at_($mid)['google_sub'] !== null, 'somebody who is not staff of the class with edit rights said yes', $at_($mid)['google_sub']);
// A request id that belongs to another child, and guessed ids.
$ask($leo, $person('leo1', 'Leo', 'Kim'));
$other = $link($cards['Leo K.']['id'])['public_id'];
$r = [$t->call('POST', "$at/students/$mid/google-link/$other/approve", [])['json']['error']['code'] ?? 'OK', $t->call('POST', "$at/students/$mid/google-link/aaaaaaaaaaaa/approve", [])['json']['error']['code'] ?? 'OK',
    $t->call('POST', "$at/students/$mid/google-link/" . strtoupper($req) . '/approve', [])['json']['error']['code'] ?? 'OK'];
note("another child's request id, a guessed one, the right one in capitals", $r);
finding($at_($mid)['google_sub'] !== null, 'a yes with a wrong request id linked the child');
$drop($cards['Leo K.']['id']);

echo "- after the yes: what the Google account reaches\n";
$clean();
$t->call('POST', "$at/students/$mid/google-link/$req/approve", []);
[$st, $id, $g] = $enter($person('thief9', 'Leo', 'Kim'));
note('signs in as', [$st, $id === $mid ? 'Maya' : $id]);
$reach = [];
foreach ([['GET', '/teacher/classes'], ['GET', "$at/google-links"], ['GET', "$at/roster/cards"], ['GET', '/owner/google-links'], ['POST', "$at/students/$mid/google-link/$req/approve"],
    ['DELETE', "$at/students/$mid/google-link"], ['GET', '/me/google-link']] as [$m, $p]) {
    $reach["$m $p"] = $g->call($m, $p, $m === 'GET' ? null : [])['status'];
}
note('statuses', array_values($reach));
finding(count(array_filter(array_slice($reach, 0, 6), fn ($c) => $c === 200)) > 0, 'the linked Google account reaches a grown-up call');
note('new pictures by the teacher: does the Google session end, does Google still get in', [$t->call('POST', "$at/students/$mid/roster/reset", [])['status'], $g->call('GET', '/me')['status'], $enter($person('thief9', 'Leo', 'Kim'))[0]]);
finding(true, 'new pictures alone do not put a wrongly approved Google account out: only "undo" does (by design; the page must say so)');
// The linked account moves the child to another class by code: can the first teacher still undo?
$xcode = $x->call('GET', $xat)['json']['code'] ?? $xclass['code'];
[, , $g] = $enter($person('thief9', 'Leo', 'Kim'));
$r = $g->call('POST', '/me/class/join', ['code' => $xcode]);
if (isset($r['json']['error']['fields']['token'])) {
    $r = $g->call('POST', '/me/class/join', ['code' => $xcode, 'confirm_move' => $r['json']['error']['fields']['token']]);
}
note('the Google session moves the child to another class by its code', [$r['status'], $r['json']['state'] ?? $r['json']['error']['code'] ?? null]);
note('undo by the first teacher / by the new one', [$t->call('DELETE', "$at/students/$mid/google-link", [])['json']['error']['code'] ?? 'OK', $x->call('DELETE', "$xat/students/$mid/google-link", [])['status']]);
$x->call('POST', "$xat/students/$mid/move", ['to_class' => $class['id']]);
$s->run('UPDATE enrollments SET status = ?, ended_at = NULL, end_reason = NULL, ended_by = NULL WHERE user_id = ? AND class_id = ?', ['left', $at_($mid)['id'], $s->idOf($xclass)]);
$s->run("INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES (?, ?, 'active', UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE status = 'active', ended_at = NULL, end_reason = NULL, ended_by = NULL", [$s->idOf($class), $at_($mid)['id']]);
$drop($mid);

echo "- requests that nobody can answer\n";
$clean();
$cards = cards($t, $at);
$zid = $cards['Zoe A.']['id'];
$zoe = $sit('Zoe A.');
$zg = $person('zoe', 'Zoe', 'Ash', 'school.example', '777001@student.school.example');
$ask($zoe, $zg);
$zreq = $link($zid)['public_id'];
$t->call('POST', "$at/students/$zid/remove", []);
$owner = $s->person('boss', 'owner');
$r = [$t->call('POST', "$at/students/$zid/google-link/$zreq/refuse", [])['json']['error']['code'] ?? 'OK', $owner->call('POST', "/owner/google-links/$zreq/refuse", [])['json']['error']['code'] ?? 'OK',
    count($owner->call('GET', '/owner/google-links')['json']['requests'] ?? []), $enter($zg)[1], $link($zid)['state'] ?? null];
note('child taken out of the class with a request waiting: [teacher refuses, owner refuses, owner\'s list, her school account signs in, the row]', $r);
finding($r[3] === 'google_waiting' && $r[4] === 'pending', 'a child taken out of the class leaves a request nobody can refuse or see; her own school Google account is turned away ("google_waiting") for up to 14 days, and her pictures do not work either');
$t->call('POST', "$at/students/$zid/admit", []);
$t->call('POST', "$at/students/$zid/google-link/$zreq/refuse", []);

['at' => $ar, 'code' => $acode, 'class' => $aclass] = picture_class($t, ['login_mode' => 'both', 'name' => 'Oak Room']);
$acards = pasted($t, $ar, "Tim Oak\nLiv Ash");
$tim = new Pad();
$tim->signIn($acode, 'Tim O.', $acards['Tim O.']['pictures']);
$tg = $person('tim', 'Tim', 'Oak', 'school.example', '777002@student.school.example');
$ask($tim, $tg);
$treq = $link($acards['Tim O.']['id'])['public_id'];
$t->call('POST', "$ar/archive", []);
$owner = $s->signIn('seed-tc-boss');
$r = [$t->call('POST', "$ar/students/{$acards['Tim O.']['id']}/google-link/$treq/refuse", [])['json']['error']['code'] ?? 'OK', $owner->call('POST', "/owner/google-links/$treq/refuse", [])['json']['error']['code'] ?? 'OK',
    $t->call('POST', "$ar/students/{$acards['Tim O.']['id']}/google-link/$treq/approve", [])['json']['error']['code'] ?? 'OK', $enter($tg)[1], $tim->call('DELETE', '/me/google-link', [])['status'],
    count($owner->call('GET', '/owner/google-links')['json']['requests'] ?? []), $t->call('GET', "$ar/google-links")['json']['students'][0]['request']['id'] ?? null];
note('class archived with a request waiting: [teacher refuses, owner refuses, teacher approves, the account signs in, the child takes it back, owner\'s list, teacher\'s list shows it]', $r);
finding($r[0] !== 'OK' && $r[1] !== 'OK' && $r[3] === 'google_waiting', 'in an archived class a waiting request can be neither refused nor approved (teacher or owner), while the Google account is turned away');

echo "\ndone\n";

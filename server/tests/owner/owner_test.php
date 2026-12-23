<?php
/* The owner's controls: who may call, the waiting list, finding and changing accounts, presets, domain rules, the flag. */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

use SnowDay\Auth\Identity;
use SnowDay\Core\{PrivateConfig, Router};

$o = new Office(4);
$owner = $o->signIn('seed-owner');
$ownerRow = fn () => $o->row("SELECT role, approval, status, email, class_limit, role_source FROM users WHERE google_sub = 'seed-owner'");
$ownerWas = $ownerRow();
$ownerId = $o->row("SELECT public_id FROM users WHERE google_sub = 'seed-owner'")['public_id'];
$id = fn (string $name): string => $o->user($name)['public_id'];
$change = fn (string $name, array $body): array => $owner->call('PATCH', "/owner/users/{$id($name)}", $body);
$find = fn (array $body): array => array_column($owner->call('POST', '/owner/users/find', $body)['json']['accounts'] ?? [], 'id');

echo "- who may call\n";
$target = $o->make('target');
$callers = ['a teacher' => $o->person('ok', 'teacher', ['approval' => 'approved', 'approved_at' => gmdate('Y-m-d H:i:s')]), 'a waiting adult' => $o->person('wait'),
    'a denied one' => $o->person('no', 'teacher', ['approval' => 'revoked']), 'a parent' => $o->person('mum', 'parent', ['approval' => 'approved']),
    'a student' => $o->person('kid', 'student')];
$stale = $o->signIn('seed-owner');
$o->run('UPDATE sessions SET elevated_until = UTC_TIMESTAMP() WHERE token_hash = ?', [hash('sha256', $stale->cookies['sd'], true)]);
$fill = ['{uid}' => $target['public_id'], '{code}' => '1', '{rule}' => '1', '{preset}' => '1', '{request}' => '1'];
$routes = array_filter(Router::fromFolders(__DIR__ . '/../../src')->all(), fn ($r) => str_starts_with($r->pattern, '/owner/'));
ok(count($routes) >= 19, count($routes) . ' calls under /owner/');
$before = $o->auditText();
$wrong = [];
foreach ($routes as $name => $route) {
    $at = strtr($route->pattern, $fill);
    $body = $route->method === 'GET' ? null : ['role' => 'teacher', 'approval' => 'approved', 'student_signup' => 'open', 'domain' => 'x.example', 'outcome' => 'student', 'email' => 'x@y.example'];
    foreach ($callers as $who => $b) {
        [403, 'forbidden'] === brief($b->call($route->method, $at, $body)) || $wrong[] = "$name as $who";
    }
    [401, 'not_signed_in'] === brief($o->browser()->call($route->method, $at, $body)) || $wrong[] = "$name signed out";
    if ($route->access !== 'owner') {
        [403, 'sign_in_again'] === brief($stale->call($route->method, $at, $body)) || $wrong[] = "$name with an old sign-in";
        [403, 'forbidden'] === brief($owner->call($route->method, $at, $body, [])) || $wrong[] = "$name without the CSRF header";
    }
    $changes = $route->method !== 'GET' && $name !== 'POST /owner/users/find';
    ($route->access === 'owner!') === $changes || $wrong[] = "$name: a change needs owner!, looking needs owner";
}
same([], $wrong, 'refused: teacher, waiting, denied, parent, student, signed out, an old sign-in and no CSRF header, on every call');
same([$before, 'pending'], [$o->auditText(), $o->user('target')['approval']], 'and nothing changed');
same(200, $stale->call('GET', '/owner/pending')['status'], 'looking needs no fresh sign-in');

echo "- the ten minutes\n";
$until = fn (Browser $b): ?int => $b->call('GET', '/me')['json']['session']['elevated_until'];
$o->run('UPDATE sessions SET elevated_until = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 200 SECOND), last_seen_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 5 MINUTE) WHERE token_hash = ?', [hash('sha256', $owner->cookies['sd'], true)]);
$ends = $until($owner);
$owner->call('POST', '/owner/teacher-codes', []);
same([201, $ends], [$owner->last['status'], $until($owner)], 'work does not make them longer');
$r = $stale->call('POST', '/owner/teacher-codes', ['label' => 'kept']);
same([403, '{"error":{"code":"sign_in_again","message":"Please sign in again to do that."}}'], [$r['status'], $r['text']], 'the refusal, word for word as in INTERFACE.md');
$stale->call('POST', '/auth/test', ['google_id' => 'seed-owner']);
same(201, $stale->call('POST', '/owner/teacher-codes', ['label' => 'kept'])['status'], 'signed in once more, the same call goes through');
$stale->call('POST', '/auth/logout', []);
$owner = $o->signIn('seed-owner');

echo "- the waiting list\n";
$o->make('early', 'teacher', ['created_at' => gmdate('Y-m-d H:i:s', time() - 5 * 86400)]);
$o->make('dad', 'parent', ['email_domain' => null, 'hd' => null]);
$r = $owner->call('GET', '/owner/pending')['json'];
$list = array_column($r['pending'], null, 'id');
same([$id('early'), false, 4], [$r['pending'][0]['id'], $r['parents_open'], count($list)], 'the longest wait first');
same(['teacher', 'early@school.example', 'school.example', 'school.example', 2, true], array_map(fn ($k) => $list[$id('early')][$k], ['role', 'email', 'domain', 'workspace', 'approved_from_domain', 'can_approve']), 'address, domain, and how many of it are approved');
same([null, null, false], array_map(fn ($k) => $list[$id('dad')][$k], ['domain', 'workspace', 'can_approve']), 'a parent, on an address Google does not vouch for');
$w = $o->signIn('seed-ow-wait');
$r = $owner->call('POST', "/owner/pending/{$id('wait')}/approve", ['class_limit' => 3]);
same([200, 'approved', 'owner', 3], [$r['status'], $r['json']['account']['approval'], $r['json']['account']['approved_via'], $r['json']['account']['class_limit']], 'approve');
same([true, 3], [($s = $w->call('GET', '/teacher/approval')['json'])['may_create_classes'], $s['class_limit']], 'the session that waited is in');
if (isset(Router::fromFolders(__DIR__ . '/../../src')->all()['POST /teacher/classes'])) {
    same(201, $w->call('POST', '/teacher/classes', ['name' => 'Fir Room', 'grade' => 2])['status'], 'and makes a class');
}
same([409, 'not_waiting'], brief($owner->call('POST', "/owner/pending/{$id('wait')}/deny", [])), 'no second answer');
same([200, 'revoked'], [($r = $owner->call('POST', "/owner/pending/{$id('early')}/deny", []))['status'], $r['json']['account']['approval']], 'deny');
same([200, 'pending'], [($r = $change('early', ['approval' => 'pending']))['status'], $r['json']['account']['approval']], 'and undo');
$o->make('idle', 'teacher', ['status' => 'suspended']);
ok(!in_array($id('idle'), array_column($owner->call('GET', '/owner/pending')['json']['pending'], 'id'), true), 'a paused adult is not in the list');
same([[409, 'account_paused'], [409, 'account_paused'], 'pending'], [brief($owner->call('POST', "/owner/pending/{$id('idle')}/approve", [])), brief($change('idle', ['approval' => 'approved'])), $o->user('idle')['approval']], 'nor approved, either way');
same([409, 'account_paused'], brief($change('early', ['approval' => 'approved', 'status' => 'suspended'])), 'nor approved and paused in one call');
same([200, 'approved', 'active'], [($r = $change('idle', ['approval' => 'approved', 'status' => 'active']))['status'], $r['json']['account']['approval'], $r['json']['account']['status']], 'until the pause is lifted');
$asked = $list[$id('early')]['asked_at'];
$now = array_column($owner->call('GET', '/owner/pending')['json']['pending'], null, 'id')[$id('early')];
same([$asked, $asked + 30 * 86400000], [$now['asked_at'], $now['removed_after']], 'what the owner does does not restart the 30 days');
same([409, 'parents_closed'], brief($owner->call('POST', "/owner/pending/{$id('dad')}/approve", [])), 'a parent is held');
same([409, 'parents_closed'], brief($change('dad', ['approval' => 'approved'])), 'also the other way round');
same([409, 'parents_closed'], brief($change('ok', ['role' => 'parent'])), 'and by turning an approved teacher into one');
$o->flag('parent_approval', 'on');
same(200, $owner->call('POST', "/owner/pending/{$id('dad')}/approve", [])['status'], 'until the flag is on');
$o->flag('parent_approval', 'off');

echo "- finding\n";
$o->make('zoe', 'teacher', ['display_name' => 'Zoe_Q.']);
$o->make('zed', 'student', ['display_name' => 'Zoe K.']);
$class = $o->classOf('ok', 'Owl Nest 100%');
$o->run("INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES (?, ?, 'active', UTC_TIMESTAMP())", [$class, $o->user('zed')['id']]);
same([$id('zed'), $id('zoe')], $find(['q' => 'zoe']), 'by name');
same([$id('zoe')], $find(['q' => 'e_q']), 'a "_" is only a "_"');
same([$id('zoe')], $find(['q' => 'Zoe@School.example']), 'an adult by address');
same([$id('zoe')], $find(['q' => 'zoe@sch']), 'or its beginning');
same([], $find(['q' => 'zed@school.example']), 'a student never by address');
same([], $find(['q' => 'zed@school.example', 'role' => 'student']), 'not even when asked');
same([$id('zed'), $id('ok')], $find(['class' => 'owl nest 100%']), 'by class: children and teacher');
same([$id('zed')], $find(['class' => $o->row('SELECT public_id FROM classes WHERE id = ?', [$class])['public_id'], 'role' => 'student']), 'by class id');
$o->make('gone', 'teacher', ['status' => 'deleted', 'display_name' => 'Gone G.']);
same([[], 404, 404], [$find(['q' => 'Gone G']), $owner->call('GET', "/owner/users/{$id('gone')}")['status'], $change('gone', ['status' => 'active'])['status']], 'a deleted account is not there');
same([], $find(['class' => 'Ωwl', 'after' => 'é']), 'odd letters find nothing and break nothing');
ok(!array_diff([$id('zoe'), $id('zed')], $found = $find(['domain' => 'school.example'])) && !in_array($id('dad'), $found, true), 'by school domain');
$r = $owner->call('POST', '/owner/users/find', ['q' => 'Zoe K'])['json']['accounts'][0];
same([null, ['Owl Nest 100%'], 'school.example', null], [$r['email'], [$r['class']['name']], $r['domain'], $r['class_limit']], 'a student: class and domain, no address');
ok(!str_contains($owner->last['text'], '@') && !str_contains($owner->last['text'], 'seed-ow'), 'nor a Google id');
$all = [];
$after = null;
do {
    $r = $owner->call('POST', '/owner/users/find', ['role' => 'student'] + ($after ? ['after' => $after] : []))['json'];
    array_push($all, ...array_column($r['accounts'], 'id'));
} while (($after = $r['next']) !== null && count($all) < 9999);
same([(int) $o->row("SELECT COUNT(*) AS n FROM users WHERE role = 'student' AND status <> 'deleted'")['n'], count($all)], [count(array_unique($all)), count($all)], 'page by page, everybody once');
same(422, $owner->call('POST', '/owner/users/find', ['email' => 'x'])['status'], 'an unknown filter is refused');
same(404, $owner->call('GET', '/owner/users/nobody')['status'], 'an unknown account');

echo "- roles\n";
same([409, 'has_classes'], brief($change('ok', ['role' => 'student'])), 'a teacher with a class stays one');
same('approved', $o->user('ok')['approval'], 'untouched');
$z = $o->signIn('seed-ow-zoe');
$o->run("INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES (?, ?, 'viewer', UTC_TIMESTAMP())", [$class, $o->user('zoe')['id']]);
$r = $change('zoe', ['role' => 'student']);
$u = $o->user('zoe');
same([200, 'student', 'none', null, null, 'owner', 0], [$r['status'], $u['role'], $u['approval'], $u['email'], $r['json']['account']['email'], $u['role_source'],
    (int) $o->row('SELECT COUNT(*) AS n FROM class_staff WHERE user_id = ?', [$u['id']])['n']], 'teacher to student: the address is deleted, helping in a class ends');
same(401, $z->call('GET', '/me')['status'], 'the old session is over');
$r = $change('zoe', ['role' => 'teacher']);
same([200, 'teacher', 'pending', null], [$r['status'], ...array_map(fn ($k) => $r['json']['account'][$k], ['role', 'approval', 'email'])], 'student to teacher: waits');
same(401, $z->call('GET', '/me')['status'], 'and the first session does not wake up again');
same('Zoe@School.example', (function () use ($o) { $o->arrive('zoe', 'Zoe@School.example', 'school.example'); return ucfirst(str_replace('school', 'School', $o->user('zoe')['email'])); })(), 'the address is back after the next sign-in');
same([200, 'approved'], [($r = $change('kid', ['role' => 'teacher', 'approval' => 'approved', 'class_limit' => 2]))['status'], $r['json']['account']['approval']], 'or approved at once');
same([409, 'in_class'], brief($change('zed', ['role' => 'teacher'])), 'not while the player is in a class');
$o->make('asks', 'student');
$o->run("INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES (?, ?, 'pending', UTC_TIMESTAMP())", [$class, $o->user('asks')['id']]);
same([[409, 'in_class'], 'student'], [brief($change('asks', ['role' => 'teacher'])), $o->user('asks')['role']], 'nor while they wait to be let into one');
$o->run("INSERT INTO users (public_id, auth_type, role, role_source, display_name, created_at) VALUES ('owrosterxxxx', 'roster', 'student', 'roster', 'Ow Pics', UTC_TIMESTAMP())");
same([409, 'picture_account'], brief($owner->call('PATCH', '/owner/users/owrosterxxxx', ['role' => 'teacher'])), 'a picture-password child stays a student');
same([422, ['approval', 'class_limit']], [($r = $change('zed', ['approval' => 'approved', 'class_limit' => 3]))['status'], array_keys($r['json']['error']['fields'])], 'a student has no approval');
same([422, ['role']], [($r = $change('zed', []))['status'], array_keys($r['json']['error']['fields'])], 'nothing to change');
$n = $o->audits('owner.account_changed');
same([200, $n], [$change('zed', ['status' => 'active'])['status'], $o->audits('owner.account_changed')], 'no change, no audit line');

echo "- pause and sign out\n";
$k = $o->signIn('seed-ow-zed');
same('suspended', $change('zed', ['status' => 'suspended'])['json']['account']['status'], 'suspend');
same([401, [403, 'account_suspended']], [$k->call('GET', '/me')['status'], brief($o->browser()->call('POST', '/auth/test', ['google_id' => 'seed-ow-zed']))], 'out at once, and no way in');
$change('zed', ['status' => 'active']);
same(401, $k->call('GET', '/me')['status'], 'back: old sessions stay ended');
[$k, $k2] = [$o->signIn('seed-ow-zed'), $o->signIn('seed-ow-zed')];
same([204, 401, 401], [$owner->call('POST', "/owner/users/{$id('zed')}/logout-all", [])['status'], $k->call('GET', '/me')['status'], $k2->call('GET', '/me')['status']], 'sign out everywhere');

echo "- the owner is out of reach\n";
$tries = [
    ['PATCH', "/owner/users/$ownerId", ['role' => 'student']], ['PATCH', "/owner/users/$ownerId", ['role' => 'teacher', 'approval' => 'pending']],
    ['PATCH', "/owner/users/$ownerId", ['status' => 'suspended']], ['PATCH', "/owner/users/$ownerId", ['approval' => 'revoked']], ['PATCH', "/owner/users/$ownerId", ['class_limit' => 1]],
    ['POST', "/owner/users/$ownerId/logout-all", []], ['POST', "/owner/pending/$ownerId/deny", []], ['POST', "/owner/pending/$ownerId/approve", []],
    ['POST', '/owner/preassignments', ['email' => 'The.Boss@example.test', 'role' => 'student']],
];
$got = array_map(fn ($t) => brief($owner->call(...$t)), $tries);
same([[403, 'is_owner']], array_values(array_unique($got, SORT_REGULAR)), count($tries) . ' tries, all refused');
$makes = [$change('zoe', ['role' => 'owner']), $change('zoe', ['approval' => 'approved', 'role_source' => 'owner']), $change('zoe', ['status' => 'deleted']),
    $owner->call('POST', '/owner/preassignments', ['email' => 'n@school.example', 'role' => 'owner']), $owner->call('PUT', '/owner/flags', ['owner_sub' => 'x', 'student_signup' => 'open']),
    $owner->call('POST', "/owner/pending/{$id('zoe')}/approve", ['role' => 'owner']), $o->signIn('seed-ow-zoe')->call('POST', '/teacher/redeem-code', ['code' => 'T-AAAA-AAAA', 'role' => 'owner', 'approval' => 'approved'])];
same([422, 422, 422, 422, 422, 422, 404], array_column($makes, 'status'), 'no body field makes a second one');
same([$ownerWas, 1, 200], [$ownerRow(), (int) $o->row("SELECT COUNT(*) AS n FROM users WHERE role = 'owner'")['n'], $owner->call('GET', '/me')['status']], 'the owner is as before, alone, and signed in');

echo "- a role set beforehand\n";
$config = PrivateConfig::load(dirname(__DIR__, 2), '');
$r = $owner->call('POST', '/owner/preassignments', ['email' => 'Newbie.Hill@Pine.example', 'role' => 'teacher']);
same([201, 'ne…@pine.example', 'approved'], [$r['status'], $r['json']['preassignment']['hint'], $r['json']['preassignment']['approval']], 'a teacher');
$r = $owner->call('POST', '/owner/preassignments', ['email' => '123456@student.pine.example', 'role' => 'student']);
same([201, '@student.pine.example', 'none'], [$r['status'], $r['json']['preassignment']['hint'], $r['json']['preassignment']['approval']], 'a student: the hint is the domain alone');
$row = $o->row('SELECT * FROM role_preassignments WHERE id = ?', [$r['json']['preassignment']['id']]);
ok($row['email_hmac'] === Identity::fingerprintOf('123456@student.pine.example', $config) && !str_contains(serialize($row), '123456'), 'stored as a fingerprint');
same(201, $owner->call('POST', '/owner/preassignments', ['email' => 'a@' . str_repeat('long-school-name.', 8) . 'example', 'role' => 'student'])['status'], 'a very long domain fits');
$twice = $owner->call('POST', '/owner/preassignments', ['email' => '123456@student.pine.example', 'role' => 'student'])['json']['preassignment']['id'];
same((string) $row['id'], $twice, 'again: replaced, not doubled');
$r = $o->arrive('newbie', 'newbie.hill@pine.example', 'pine.example');
same(['teacher', 'approved'], [$r['json']['me']['user']['role'] ?? null, $r['json']['me']['user']['approval'] ?? null], 'the teacher signs in, approved');
same('student', $o->arrive('newkid', '123456@student.pine.example', 'pine.example')['json']['me']['user']['role'] ?? null, 'the student gets through the closed fence');
same([409, 'account_exists', ['account' => $id('newbie')]], [...brief($r = $owner->call('POST', '/owner/preassignments', ['email' => 'newbie.hill@pine.example', 'role' => 'student'])), $r['json']['error']['fields'] ?? null], 'an address with an account: change that one');
// D32: "is there a student with this address?" must not be answered. Everything but the address itself is alike.
$alike = function (string $email, string $role) use ($owner): array {
    $r = $owner->call('POST', '/owner/preassignments', ['email' => $email, 'role' => $role]);
    $p = $r['json']['preassignment'] ?? [];
    return [$r['status'], array_keys($r['json']), array_diff_key($p, ['id' => 1, 'created_at' => 1, 'expires_at' => 1]), array_map(get_debug_type(...), $p), $p['expires_at'] - $p['created_at'],
        array_keys(array_diff_key($r['headers'], ['set-cookie' => 1])), in_array($p, $owner->call('GET', '/owner/preassignments')['json']['preassignments'], true)];
};
foreach (['teacher', 'parent', 'student'] as $role) {
    $held = $alike('123456@student.pine.example', $role);
    same([$held, 201, true], [$alike('123457@student.pine.example', $role), $held[0], $held[6]], "$role: a student's address and an unknown one get the same reply");
}
$alike('123456@student.pine.example', 'teacher');
$o->arrive('newkid', '123456@student.pine.example', 'pine.example');
same(['student', 'none', null], [($u = $o->user('newkid'))['role'], $u['approval'], $u['email']], 'and the student stays one at the next sign-in');
// A student made a teacher is an adult by role, but the fingerprint is still a student's until they sign in again.
$o->run("INSERT INTO domain_rules (domain, outcome, created_at) VALUES ('student.pine.example', 'student', UTC_TIMESTAMP())");
$o->arrive('exkid', '123458@student.pine.example', 'pine.example');
same([200, 'teacher', null], [$change('exkid', ['role' => 'teacher'])['status'], $o->user('exkid')['role'], $o->user('exkid')['email']], 'a student made a teacher');
same($alike('123459@student.pine.example', 'teacher'), $alike('123458@student.pine.example', 'teacher'), 'a guess at their address is not confirmed by a preset');
same([], $find(['q' => '123458@student.pine.example']), 'nor by a search');
$hint = fn (): int => (int) $o->row('SELECT COUNT(*) AS n FROM role_preassignments WHERE email_hmac = ?', [Identity::fingerprintOf('123458@student.pine.example', $config)])['n'];
$owner->call('GET', '/owner/preassignments');
same(1, $hint(), 'and the preset does not vanish either');
$o->arrive('exkid', '123458@student.pine.example', 'pine.example');
$owner->call('GET', '/owner/preassignments');
same([0, [$id('exkid')]], [$hint(), $find(['q' => '123458@student.pine.example'])], 'once the adult has signed in the address is an adult\'s: found, and the preset, which can never apply, is gone');
$o->run("DELETE FROM domain_rules WHERE domain = 'student.pine.example'");
$plant = fn () => $o->run("REPLACE INTO role_preassignments (email_hmac, email_hint, role, approval, created_at, expires_at) VALUES (?, 'planted', 'parent', 'approved', UTC_TIMESTAMP(), '2099-01-01')",
    [Identity::fingerprintOf('planted@pine.example', $config)]);
$planted = fn () => array_column($owner->call('GET', '/owner/preassignments')['json']['preassignments'], 'approval', 'hint')['planted'] ?? null;
$plant();
same(['pending', 'pending'], [$planted(), $o->row("SELECT approval FROM role_preassignments WHERE email_hint = 'planted'")['approval']], 'an approved parent written into the table by hand waits after all');
$o->flag('parent_approval', 'on');
$plant();
same('approved', $planted(), 'with the flag on it is left alone');
// Straight to the sign-in, without the list that would have put the row right.
$o->flag('parent_approval', 'off');
$standing = fn (array $r): array => [$r['json']['me']['user']['role'] ?? null, $r['json']['me']['user']['approval'] ?? null];
$plant();
same([['parent', 'pending'], null], [$standing($o->arrive('planted1', 'planted@pine.example', 'pine.example')), $o->user('planted1')['approved_at']], 'signing in on such a row with the flag off: the parent waits');
$o->run("DELETE FROM users WHERE google_sub = 'seed-ow-planted1'");
$o->flag('parent_approval', 'on');
$plant();
same(['parent', 'approved'], $standing($o->arrive('planted2', 'planted@pine.example', 'pine.example')), 'with the flag on it applies');
$o->run("DELETE FROM role_preassignments WHERE email_hint = 'planted'");
same([422, ['approval']], [($r = $owner->call('POST', '/owner/preassignments', ['email' => 'm@pine.example', 'role' => 'parent', 'approval' => 'approved']))['status'], array_keys($r['json']['error']['fields'])], 'a parent is never approved beforehand');
same([201, 'pending'], [($r = $owner->call('POST', '/owner/preassignments', ['email' => 'm@pine.example', 'role' => 'parent']))['status'], $r['json']['preassignment']['approval']], 'also with the flag on: waits');
$o->flag('parent_approval', 'off');
same(['parent', 'pending'], [($r = $o->arrive('mpine', 'm@pine.example', 'pine.example'))['json']['me']['user']['role'] ?? null, $r['json']['me']['user']['approval'] ?? null], 'so with the flag off again nobody slips in');
$o->run("INSERT INTO role_preassignments (email_hmac, email_hint, role, approval, created_at, expires_at) VALUES (?, 'ran-out', 'teacher', 'approved', UTC_TIMESTAMP(), UTC_TIMESTAMP())", [str_repeat('y', 32)]);
ok(!in_array('ran-out', array_column($owner->call('GET', '/owner/preassignments')['json']['preassignments'], 'hint'), true), 'one that ran out is not in the list');
$rows = $owner->call('GET', '/owner/preassignments')['json']['preassignments'];
same([204, 404, count($rows) - 1], [$owner->call('DELETE', "/owner/preassignments/{$rows[0]['id']}", [])['status'], $owner->call('DELETE', "/owner/preassignments/{$rows[0]['id']}", [])['status'],
    count($owner->call('GET', '/owner/preassignments')['json']['preassignments'])], 'removed');

echo "- domain rules and the fence\n";
$fence = fn (string $name) => brief($o->arrive($name, "$name@student.oak.example", 'oak.example'));
same([403, 'domain_blocked'], $fence('oak1'), 'fence closed');
$r = $owner->call('POST', '/owner/domain-rules', ['domain' => ' @Student.Oak.example', 'outcome' => 'student', 'note' => 'pilot']);
same([201, 'student.oak.example', 'student', null], [$r['status'], ...array_map(fn ($k) => $r['json']['rule'][$k], ['domain', 'outcome', 'local_pattern'])], 'the rule of the pilot school');
same([200, 'signed_in'], $fence('oak1'), 'its students get in');
same([409, 'rule_exists'], brief($owner->call('POST', '/owner/domain-rules', ['domain' => 'student.oak.example', 'outcome' => 'blocked'])), 'one rule for one thing');
same(201, $owner->call('POST', '/owner/domain-rules', ['domain' => 'elm.example', 'outcome' => 'student', 'local_pattern' => '\d+', 'priority' => 5])['status'], 'digits only');
same([[200, 'signed_in'], [200, 'needs_role']], [brief($o->arrive('elm1', '2031@elm.example', 'elm.example')), brief($o->arrive('elm2', 'ms.hill@elm.example', 'elm.example'))], 'works in sign-in');
foreach (['a broken pattern' => ['domain' => 'x.example', 'outcome' => 'student', 'local_pattern' => '(['], 'a pattern with an @' => ['domain' => 'x.example', 'outcome' => 'student', 'local_pattern' => '\d+@x'], 'gmail as a school' => ['domain' => 'gmail.com', 'outcome' => 'student'],
    'no domain' => ['domain' => 'school', 'outcome' => 'staff'], 'an address in the note' => ['domain' => 'x.example', 'outcome' => 'staff', 'note' => 'a@b.example']] as $what => $body) {
    same(422, $owner->call('POST', '/owner/domain-rules', $body)['status'], "refused: $what");
}
$got = array_count_values(array_column($o->together(array_fill(0, 8, [$owner, 'POST', '/owner/domain-rules', ['domain' => 'ash.example', 'outcome' => 'staff']])), 'status'));
ksort($got);
same([[201 => 1, 409 => 7], 1], [$got, (int) $o->row("SELECT COUNT(*) AS n FROM domain_rules WHERE domain = 'ash.example'")['n']], 'the same rule eight times at the same moment: one');
$o->run("DELETE FROM domain_rules WHERE domain = 'ash.example'");
// Not left to luck: another request has written the rule but is not through yet. Ours must wait for it, then see it.
$o->admin->beginTransaction();
$o->run("SELECT id FROM users WHERE google_sub = 'seed-owner' FOR UPDATE");
$o->run("INSERT INTO domain_rules (domain, outcome, created_at) VALUES ('ash.example', 'staff', UTC_TIMESTAMP())");
same([409, 'rule_exists'], brief($o->together([[$owner, 'POST', '/owner/domain-rules', ['domain' => 'ash.example', 'outcome' => 'staff']]], fn () => $o->admin->commit())[0]), 'one that crosses another waits for it');
$o->run("DELETE FROM domain_rules WHERE domain = 'ash.example'");
$rules = $owner->call('GET', '/owner/domain-rules')['json']['rules'];
same(['elm.example', 'student.oak.example'], array_column($rules, 'domain'), 'the list');
same([204, [403, 'domain_blocked']], [$owner->call('DELETE', "/owner/domain-rules/{$rules[1]['id']}", [])['status'], $fence('oak2')], 'removed: closed again');
same([404, 404], [$owner->call('DELETE', "/owner/domain-rules/{$rules[1]['id']}", [])['status'], $owner->call('DELETE', '/owner/domain-rules/1x', [])['status']], 'only once');
same(['flags' => ['student_signup' => 'pilot', 'parent_approval' => false]], $owner->call('GET', '/owner/flags')['json'], 'the flags');
same([200, 'open', [200, 'signed_in']], [($r = $owner->call('PUT', '/owner/flags', ['student_signup' => 'open']))['status'], $r['json']['flags']['student_signup'], $fence('oak3')], 'open: every student domain');
same([200, 422, 422], [$owner->call('PUT', '/owner/flags', ['student_signup' => 'pilot'])['status'], $owner->call('PUT', '/owner/flags', ['student_signup' => 'all'])['status'],
    $owner->call('PUT', '/owner/flags', ['student_signup' => 'pilot', 'parent_approval' => true])['status']], 'and back; parents are not a click');

echo "- the record\n";
$text = $o->auditText();
foreach (['owner.approved', 'owner.denied', 'owner.account_changed', 'owner.signed_out', 'owner.preset_created', 'owner.preset_deleted', 'owner.rule_created', 'owner.rule_deleted', 'owner.flag_changed'] as $a) {
    ok($o->audits($a) > 0, "$a is written down");
}
$others = $o->row("SELECT COUNT(*) AS n FROM audit_log WHERE action LIKE 'owner.%' AND (actor_role <> 'owner' OR actor_id <> (SELECT id FROM users WHERE google_sub = 'seed-owner') OR ip_hmac IS NULL)");
same(0, (int) $others['n'], 'always with the owner as the one who did it');
same(['role' => ['teacher', 'student'], 'approval' => ['pending', 'none']], json_decode($o->row("SELECT details FROM audit_log WHERE action = 'owner.account_changed' AND target_id = ? AND details LIKE '%student%' ORDER BY id LIMIT 1", [$o->user('zoe')['id']])['details'], true), 'from and to');
$seen = $text . $o->logText();
ok(!str_contains($seen, '@') && !str_contains($seen, '123456') && !str_contains($seen, 'Zoe') && !str_contains($o->logText(), 'example') && !str_contains($seen, '"error"'), 'no address or name in the audit or the log, and no crash');
same(0, (int) $o->row("SELECT COUNT(*) AS n FROM users WHERE role = 'student' AND email IS NOT NULL")['n'], 'and no student has an address');

finish();

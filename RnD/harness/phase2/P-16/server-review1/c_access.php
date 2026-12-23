<?php
/* C. Owner-only really is owner-only: every new/changed owner route against every kind of caller, CSRF, method tricks, body
      limits, and what the audit log keeps.   D. What the replies show.   E. The switches. */
declare(strict_types=1);
require __DIR__ . '/boot.php';
$o = new Office(1);
$site = $o->sites[0];
$owner = $o->signIn('seed-owner');
$id = (string) $owner->call('POST', '/owner/domain-rules', ['domain' => 'gate.example', 'outcome' => 'staff'])['json']['rule']['id'];

/** A request exactly as given: no header is added for you. */
function raw(string $method, string $url, ?string $body, array $headers): array
{
    $c = curl_init($url);
    curl_setopt_array($c, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 15, CURLOPT_HEADER => true,
        CURLOPT_HTTPHEADER => [...$headers, 'Expect:']] + ($body === null ? [] : [CURLOPT_POSTFIELDS => $body]));
    $text = (string) curl_exec($c);
    $cut = curl_getinfo($c, CURLINFO_HEADER_SIZE);
    $json = json_decode(substr($text, $cut), true);
    return ['status' => curl_getinfo($c, CURLINFO_RESPONSE_CODE), 'head' => substr($text, 0, $cut), 'json' => $json, 'code' => $json['error']['code'] ?? null];
}
$cookie = fn (Browser $b): string => 'Cookie: ' . implode('; ', array_map(fn ($k, $v) => "$k=$v", array_keys($b->cookies), $b->cookies));

$routes = [
    ['GET', '/owner/summary', null], ['GET', '/owner/auto-joined', null], ['GET', '/owner/flags', null], ['GET', '/owner/teacher-codes/refused', null],
    ['GET', '/owner/domain-rules', null], ['GET', '/owner/pending', null],
    ['PUT', '/owner/flags', ['student_gift_week' => 2]],
    ['POST', '/owner/domain-rules', ['domain' => 'sneak.example', 'outcome' => 'staff_approved']],
    ['PATCH', "/owner/domain-rules/$id", ['outcome' => 'staff_approved']],
    ['DELETE', "/owner/domain-rules/$id", []],
];
$state = fn (): array => [$o->row("SELECT v FROM app_kv WHERE k = 'flag.student_gift_week'")['v'] ?? 'unset',
    (int) $o->row('SELECT COUNT(*) n FROM domain_rules')['n'], (int) $o->row('SELECT COUNT(*) n FROM domain_rule_approves')['n']];
$before = $state();

echo "\n== C1 who may call ==\n";
$pre = arrive($o, 'c-pre', 'new@nowhere.example', 'nowhere.example');
$stale = $o->signIn('seed-owner');
$o->run('UPDATE sessions SET elevated_until = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 MINUTE) WHERE id = (SELECT MAX(id) FROM (SELECT id FROM sessions) s)');
$callers = [
    'nobody' => $o->browser(),
    'half signed in' => $pre,
    'student' => $o->person('c-kid', 'student'),
    'teacher waiting' => $o->person('c-wait'),
    'teacher approved' => $o->person('c-tea', 'teacher', ['approval' => 'approved', 'approved_via' => 'owner', 'approved_at' => gmdate('Y-m-d H:i:s')]),
    'parent approved' => $o->person('c-par', 'parent', ['approval' => 'approved', 'approved_via' => 'owner', 'approved_at' => gmdate('Y-m-d H:i:s')]),
    'owner, Google sign-in 11 min old' => $stale,
];
foreach ($callers as $who => $b) {
    $line = [];
    foreach ($routes as [$m, $path, $body]) {
        $r = $b->call($m, $path, $body);
        $line[] = "$m " . substr($path, 7, 14) . ':' . $r['status'] . ($r['status'] < 300 ? '(!)' : '');
    }
    note($who, implode(' ', $line));
}
note('nothing changed by any of them', $state() === $before);

// A paused owner (only the database can do that): the session must die with it.
$paused = $o->signIn('seed-owner');
$o->run("UPDATE users SET status = 'suspended' WHERE google_sub = 'seed-owner'");
try {
    $line = [];
    foreach ($routes as [$m, $path, $body]) {
        $line[] = $paused->call($m, $path, $body)['status'];
    }
    note('a paused owner, session from before', $line);
} finally {
    $o->run("UPDATE users SET status = 'active' WHERE google_sub = 'seed-owner'");
}
note('nothing changed', $state() === $before);
// A teacher whose session says "owner" kind? role comes from users on every request: make a teacher, flip sessions.kind.
$fake = $o->person('c-fake', 'teacher', ['approval' => 'approved', 'approved_via' => 'owner', 'approved_at' => gmdate('Y-m-d H:i:s')]);
$o->run("UPDATE sessions SET kind = 'owner', elevated_until = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 10 MINUTE) WHERE user_id = ?", [$o->user('c-fake')['id']]);
note('teacher row with a session marked "owner" by hand', [$fake->call('GET', '/owner/summary')['status'], $fake->call('PUT', '/owner/flags', ['student_gift_week' => 2])['status']]);

echo "\n== C2 CSRF and request shape (fresh owner, PUT /owner/flags) ==\n";
$owner = $o->signIn('seed-owner');
$url = "$site/api/v1/owner/flags";
$good = ['Content-Type: application/json', "Origin: $site", "X-SD-CSRF: $owner->csrf", $cookie($owner)];
$body = json_encode(['student_gift_week' => 2]);
$swap = function (array $drop, array $add) use ($good): array {
    return [...array_values(array_filter($good, fn ($h) => !array_filter($drop, fn ($d) => stripos($h, "$d:") === 0))), ...$add];
};
$tries = [
    'no CSRF header' => ['PUT', $url, $body, $swap(['X-SD-CSRF'], [])],
    'wrong CSRF value' => ['PUT', $url, $body, $swap(['X-SD-CSRF'], ['X-SD-CSRF: ' . str_repeat('a', strlen($owner->csrf))])],
    'CSRF of another session' => ['PUT', $url, $body, $swap(['X-SD-CSRF'], ['X-SD-CSRF: ' . $callers['teacher approved']->csrf])],
    'Origin of another site' => ['PUT', $url, $body, $swap(['Origin'], ['Origin: http://evil.example'])],
    'Origin null' => ['PUT', $url, $body, $swap(['Origin'], ['Origin: null'])],
    'Origin look-alike host' => ['PUT', $url, $body, $swap(['Origin'], ["Origin: $site.evil.example"])],
    'no Origin, no Sec-Fetch-Site' => ['PUT', $url, $body, $swap(['Origin'], [])],
    'no Origin, Sec-Fetch-Site cross-site' => ['PUT', $url, $body, $swap(['Origin'], ['Sec-Fetch-Site: cross-site'])],
    'good Origin, Sec-Fetch-Site cross-site' => ['PUT', $url, $body, [...$good, 'Sec-Fetch-Site: cross-site']],
    'good Origin, Sec-Fetch-Site same-site' => ['PUT', $url, $body, [...$good, 'Sec-Fetch-Site: same-site']],
    'text/plain body (a cross-site form can send this)' => ['PUT', $url, $body, $swap(['Content-Type'], ['Content-Type: text/plain'])],
    'form body' => ['POST', $url, 'student_gift_week=2', $swap(['Content-Type'], ['Content-Type: application/x-www-form-urlencoded'])],
    'no content type' => ['PUT', $url, $body, $swap(['Content-Type'], ['Content-Type:'])],
    'POST + X-HTTP-Method-Override: PUT' => ['POST', $url, $body, [...$good, 'X-HTTP-Method-Override: PUT', 'X-Method-Override: PUT', 'X-HTTP-Method: PUT']],
    'POST ?_method=PUT' => ['POST', "$url?_method=PUT", $body, $good],
    'GET with a body' => ['GET', $url, $body, $good],
    'GET ?student_gift_week=2' => ['GET', "$url?student_gift_week=2", null, [$cookie($owner)]],
    'body over the limit (1 KB)' => ['PUT', $url, json_encode(['student_gift_week' => 2, 'x' => str_repeat('a', 1100)]), $good],
    'a JSON list' => ['PUT', $url, '[{"student_gift_week":2}]', $good],
    'a key twice (bad then good)' => ['PUT', $url, '{"student_gift_week":99,"student_gift_week":2}', $good],
    'a key twice (good then bad)' => ['PUT', $url, '{"student_gift_week":2,"student_gift_week":99}', $good],
    'PATCH instead of PUT' => ['PATCH', $url, $body, $good],
    'DELETE /owner/flags' => ['DELETE', $url, '{}', $good],
];
foreach ($tries as $what => [$m, $u, $b, $h]) {
    $r = raw($m, $u, $b, $h);
    note($what, [$r['status'], $r['code'], 'gift=' . $state()[0]]);
    if ($state()[0] !== $before[0]) {
        $o->run("DELETE FROM app_kv WHERE k = 'flag.student_gift_week'");
    }
}
$r = raw('GET', "$site/api/v1/owner/summary", null, [$cookie($owner), 'Origin: http://evil.example']);
note('cross-site GET: any Access-Control header?', [$r['status'], (bool) preg_match('/^access-control-/mi', $r['head'])]);
preg_match_all('/^(x-frame-options|content-security-policy|x-content-type-options|cache-control|content-type):.*$/mi', $r['head'], $m);
note('  headers on an owner reply', array_map('trim', $m[0]));
$o->signIn('seed-owner');
note('  cookie flags', preg_replace('/sd=[^;]+/', 'sd=…', cookie_line($o->browser()->call('POST', '/auth/test', ['google_id' => 'seed-owner']), 'sd')));

echo "\n== C3 the audit log ==\n";
$owner = $o->signIn('seed-owner');
$mark = (int) $o->row('SELECT COALESCE(MAX(id), 0) n FROM audit_log')['n'];
$owner->call('PUT', '/owner/flags', ['student_gift_week' => 1, 'earn_rate' => 1.5, 'student_signup' => 'open', 'parent_approval' => 'on']);
$hostile = '<img src=x onerror=alert(1)>"\'</script>';
$r = $owner->call('POST', '/owner/domain-rules', ['domain' => 'audit.example', 'outcome' => 'staff', 'note' => $hostile, 'local_pattern' => '<b>.*']);
$rid = (string) ($r['json']['rule']['id'] ?? '0');
note('rule with hostile note and pattern', [$r['status'], $r['json']['rule']['note'] ?? null, $r['json']['rule']['local_pattern'] ?? null]);
$owner->call('PATCH', "/owner/domain-rules/$rid", ['note' => "$hostile 2", 'priority' => 5, 'outcome' => 'blocked']);
$owner->call('DELETE', "/owner/domain-rules/$rid", []);
foreach ($o->admin->query("SELECT actor_id, actor_role, action, target_type, target_id, details, HEX(ip_hmac) ip FROM audit_log WHERE id > $mark ORDER BY id")->fetchAll() as $a) {
    echo '   ', json_encode([$a['actor_role'], $a['action'], $a['target_type'], $a['target_id'], $a['details']], JSON_UNESCAPED_SLASHES), "\n";
}
$all = json_encode($o->admin->query("SELECT details FROM audit_log WHERE id > $mark")->fetchAll());
note('hostile text reached the audit log', str_contains($all, 'onerror') || str_contains($all, '<'));
foreach (["a\u{0000}b", "line\nbreak", "\u{202E}rtl", str_repeat('x', 121), 'mail a@b.example', ['a'], 5] as $n) {
    $r = $owner->call('POST', '/owner/domain-rules', ['domain' => 'note' . crc32(json_encode($n)) . '.example', 'outcome' => 'staff', 'note' => $n]);
    note('note ' . json_encode($n), [$r['status'], $r['json']['rule']['note'] ?? array_keys($r['json']['error']['fields'] ?? [])]);
}
foreach (['(a+)+$', '(?R)', '(?{x})', '\K', str_repeat('(', 40), '.*~i', '~', '(?i)x|.*', "a\nb"] as $p) {
    $r = $owner->call('POST', '/owner/domain-rules', ['domain' => 'pat' . crc32($p) . '.example', 'outcome' => 'student', 'local_pattern' => $p]);
    note('pattern ' . json_encode($p), [$r['status'], array_keys($r['json']['error']['fields'] ?? [])]);
}
$o->run('DELETE FROM domain_rules');
$o->run("DELETE FROM app_kv WHERE k LIKE 'flag.%'");
$o->flag('accounts_mode', 'optional');

echo "\n== D what the replies show ==\n";
$owner = $o->signIn('seed-owner');
$kid = $o->person('d-kid');                       // a child who tapped "teacher": waiting, address stored as an adult's
$typed = ['T-ZZZZ-QQQQ', 'kid.secret@home.example', '<script>alert(9)</script>', "T-AAAA-AAAA' OR 1=1 --"];
foreach ($typed as $t) {
    $kid->call('POST', '/teacher/redeem-code', ['code' => $t]);
}
$o->forgive();
$real = $owner->call('POST', '/owner/teacher-codes', ['label' => 'for Oak'])['json'];
$owner->call('POST', "/owner/teacher-codes/{$real['teacher_code']['id']}/revoke", []);
$kid->call('POST', '/teacher/redeem-code', ['code' => $real['code']]);
$r = $owner->call('GET', '/owner/teacher-codes/refused');
note('refused: reasons', array_column($r['json']['refused'], 'reason'));
note('refused: anything that was typed is in the reply', array_values(array_filter([...$typed, $real['code'], substr($real['code'], 2, 4)], fn ($t) => str_contains($r['text'], $t) || str_contains($r['text'], 'ZZZZ'))));
note('refused: while still "teacher", the address shows', $r['json']['refused'][0]['account']['email'] ?? null);
$owner->call('PATCH', '/owner/users/' . $o->user('d-kid')['public_id'], ['role' => 'student']);
$replies = '';
foreach (['/owner/teacher-codes/refused', '/owner/summary', '/owner/auto-joined', '/owner/domain-rules', '/owner/flags', '/owner/pending'] as $path) {
    $replies .= $owner->call('GET', $path)['text'];
}
note('after the owner made them a student: "d-kid@" anywhere', str_contains($replies, 'd-kid@'));
note('  the row', array_intersect_key($o->user('d-kid'), ['role' => 1, 'email' => 1, 'approval' => 1]));
// A student as an actor of a refused code, with an address forced into the row: does the database even allow it?
try {
    $o->run("UPDATE users SET email = 'x@y.example' WHERE google_sub = 'seed-ow-d-kid'");
    note('database let a student row hold an address', true);
} catch (Throwable $e) {
    note('database refuses an address on a student row', substr($e->getMessage(), 0, 70));
}
$o->make('d-s1', 'student', ['email_domain' => 'tiny.example', 'hd' => 'tiny.example']);
$r = $owner->call('POST', '/owner/domain-rules', ['domain' => 'tiny.example', 'outcome' => 'student']);
note('rule counts for an ending with one child', $r['json']['rule']['accounts'] ?? brief($r));
note('summary keys', array_map('array_keys', array_filter($owner->call('GET', '/owner/summary')['json'], 'is_array')));
$o->run('DELETE FROM domain_rules');

echo "\n== E the switches ==\n";
$owner = $o->signIn('seed-owner');
$put = fn (mixed $part) => $owner->call('PUT', '/owner/flags', $part);
$f = fn () => $owner->call('GET', '/owner/flags')['json']['flags'];
note('start', $f());
foreach ([
    ['earn_rate' => 2.0000001], ['earn_rate' => 1.9999999999], ['earn_rate' => 0.5000000001], ['earn_rate' => 0.49999999], ['earn_rate' => 0], ['earn_rate' => -1], ['earn_rate' => 400],
    ['earn_rate' => 100], ['earn_rate' => '2'], ['earn_rate' => [2]], ['earn_rate' => ['min' => 1]], ['earn_rate' => false],
    ['teacher_gift_week' => 200.0], ['teacher_gift_week' => 1e2], ['teacher_gift_week' => '200'], ['teacher_gift_week' => 2147483648], ['teacher_gift_week' => -0],
    ['student_gift_week' => 3.0], ['student_gift_week' => true], ['student_signup' => 'OPEN'], ['student_signup' => ' open'], ['student_signup' => ['open']],
    ['parent_approval' => true], ['parent_approval' => false], ['parent_approval' => 1], ['parent_approval' => 'ON'], ['parent_approval' => 'true'],
    ['maintenance' => 'on'], ['allow_classless_students' => 'off'], ['flags' => ['earn_rate' => 2]], ['EARN_RATE' => 2], ['earn_rate ' => 2], ['' => 1],
] as $part) {
    $r = $put($part);
    note('PUT ' . json_encode($part), [$r['status'], array_keys($r['json']['error']['fields'] ?? []), $r['status'] === 200 ? $r['json']['flags'] : null]);
}
note('after all that', $f());
note('one good + one bad: nothing kept', [$put(['student_signup' => 'open', 'earn_rate' => 9])['status'], $f()['student_signup']]);
note('one good + one unknown: nothing kept', [$put(['student_signup' => 'open', 'role' => 'owner'])['status'], $f()['student_signup']]);
// Stored values of the old kind, or junk put there by hand.
foreach (['parent_approval' => ['true', '1', 'on', 'On', ''], 'earn_rate' => ['400', '25', '0', '999999', '-5', '150.5', 'fast'], 'teacher_gift_week' => ['201', '100000'], 'student_gift_week' => ['4', '99']] as $name => $values) {
    foreach ($values as $v) {
        $o->flag($name, $v);
        $r = $owner->call('GET', '/owner/flags');
        note("stored $name = " . json_encode($v) . ' reads as', [$r['status'], $r['json']['flags'][$name] ?? null]);
    }
    $o->run('DELETE FROM app_kv WHERE k = ?', ["flag.$name"]);
}
// earn_rate stored outside the owner's range by the script (allowed 25..400 there): can the page move it at all?
$o->flag('earn_rate', '400');
note('stored 400% by the script, then PUT student_gift_week only', [($r = $put(['student_gift_week' => 2]))['status'], $r['json']['flags']['earn_rate'] ?? null]);
$o->run("DELETE FROM app_kv WHERE k LIKE 'flag.%'");
$o->flag('accounts_mode', 'optional');
// parent_approval on/off and the sign-in of a pre-set parent
$put(['parent_approval' => 'on']);
$owner->call('POST', '/owner/preassignments', ['email' => 'pa@home.example', 'role' => 'parent', 'approval' => 'approved']);
note('preset made while parents are on', brief($owner->last));
$put(['parent_approval' => 'off']);
$b = arrive($o, 'e-pa', 'pa@home.example', 'home.example');
$u = $o->user('e-pa');
note('switched off, then that parent arrives', $u ? [$u['role'], $u['approval']] : brief($b->last));
// student_signup open: the generic rule and "no"
$put(['student_signup' => 'open']);
note('open: child at students-x.example', says($o, 'e-k1', 'no', 'k@students-x.example', 'x.example'));
note('open: anybody with a Workspace says "no"', says($o, 'e-k2', 'no', 'k@anything.example', 'anything.example'));
// k@gmail.com cannot exist (Gmail names have 6+ signs): nobody's real address.
note('open: a private Gmail says "no"', says($o, 'e-k3', 'no', 'k@gmail.com', null));
$put(['student_signup' => 'pilot']);
note('pilot: the same', says($o, 'e-k4', 'no', 'k2@anything.example', 'anything.example'));
echo "\ndone\n";

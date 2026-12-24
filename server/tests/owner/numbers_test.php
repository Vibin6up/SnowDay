<?php
/* The switches with their bounds, the numbers of the first page, and the list of refused teacher codes. */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

use SnowDay\Core\ApiError;

$o = new Office(1);
$owner = $o->signIn('seed-owner');
$put = fn (array $part): array => $owner->call('PUT', '/owner/flags', $part);
$fields = fn (array $r): array => array_keys($r['json']['error']['fields'] ?? []);

echo "- the switches\n";
$r = $owner->call('GET', '/owner/flags')['json'];
same(['student_signup' => 'pilot', 'parent_approval' => 'off', 'answers_upload' => 'off', 'earn_rate' => 1, 'teacher_gift_week' => 200, 'student_coin_gift' => 5, 'student_item_gifts_week' => 2], $r['flags'], 'their values');
same(['student_signup' => ['pilot', 'open'], 'parent_approval' => ['on', 'off'], 'answers_upload' => ['on', 'off'], 'earn_rate' => ['min' => 0.5, 'max' => 2, 'step' => 0.05], 'teacher_gift_week' => ['min' => 0, 'max' => 200, 'step' => 1],
    'student_coin_gift' => ['min' => 0, 'max' => 10, 'step' => 1], 'student_item_gifts_week' => ['min' => 0, 'max' => 5, 'step' => 1]], json_decode(json_encode($r['allowed'], JSON_PRESERVE_ZERO_FRACTION & 0), true), 'and what they may be');
$r = $put(['earn_rate' => 1.15, 'parent_approval' => 'on']);
same([200, 1.15, 'on', 200], [$r['status'], $r['json']['flags']['earn_rate'], $r['json']['flags']['parent_approval'], $r['json']['flags']['teacher_gift_week']], 'any part of them');
same(['115', 'on'], array_map(fn ($k) => $o->row('SELECT v FROM app_kv WHERE k = ?', ["flag.$k"])['v'], ['earn_rate', 'parent_approval']), 'stored as the game reads them: percent');
same(2, $o->audits('owner.flag_changed'), 'a line for each');
$r = $put(['answers_upload' => 'on']);
same([200, 'on', true, 3], [$r['status'], $r['json']['flags']['answers_upload'], $owner->call('GET', '/bootstrap')['json']['flags']['answers_upload'], $o->audits('owner.flag_changed')], 'answers go to the server: the game hears of it, and it is written down');
$put(['answers_upload' => 'off']);
$put(['earn_rate' => 1.15]);
same(4, $o->audits('owner.flag_changed'), 'none for what stays the same');
$o->make('mum', 'parent');
same(true, $owner->call('GET', '/owner/pending')['json']['pending'][0]['can_approve'] ?? null, 'parents can be approved now');
foreach ([['earn_rate' => 0.45], ['earn_rate' => 2.05], ['earn_rate' => 1.01], ['earn_rate' => '1'], ['earn_rate' => true], ['earn_rate' => null], ['earn_rate' => []], ['earn_rate' => 1e300], ['parent_approval' => true],
    ['parent_approval' => 'yes'], ['answers_upload' => 'yes'], ['answers_upload' => true], ['teacher_gift_week' => 201], ['teacher_gift_week' => -1], ['teacher_gift_week' => 1.5], ['student_coin_gift' => 11], ['student_coin_gift' => '5'], ['student_item_gifts_week' => 6], ['student_item_gifts_week' => -1], ['student_gift_week' => 2], ['student_signup' => 'all'],
    ['accounts_mode' => 'off'], ['wallet_authority' => 'server']] as $part) {
    same([422, array_keys($part)], [($r = $put($part))['status'], $fields($r)], 'refused: ' . json_encode($part));
}
same([422, 422], [$put([])['status'], $put(['student_coin_gift' => 1, 'teacher_gift_week' => 999])['status']], 'nothing, or one good and one bad');
same(5, $owner->call('GET', '/owner/flags')['json']['flags']['student_coin_gift'], 'then the good one is not kept either');
foreach ([['earn_rate' => 0.5], ['earn_rate' => 2], ['teacher_gift_week' => 0], ['teacher_gift_week' => 200], ['student_coin_gift' => 0], ['student_coin_gift' => 10], ['student_item_gifts_week' => 0], ['student_item_gifts_week' => 5], ['parent_approval' => 'off']] as $part) {
    same([200, $part[key($part)] == ($r = $put($part))['json']['flags'][key($part)]], [$r['status'], true], 'both ends: ' . json_encode($part));
}

echo "- a stored value of the old gift switch\n";
$sql = implode("\n", array_filter(explode(";\n", preg_replace('/--[^\n]*/', '', (string) file_get_contents(__DIR__ . '/../../migrations/0006_owner_domains.sql'))), fn ($one) => str_contains($one, 'app_kv')));
$steps = array_map('trim', preg_split('/\n(?=INSERT|DELETE)/', trim($sql)));
same(3, count($steps), 'the three statements of the migration');
foreach (['0' => [0, 0], '1' => [5, 1], '2' => [5, 2], '3' => [5, 2]] as $was => $want) {
    $o->run("DELETE FROM app_kv WHERE k LIKE 'flag.student_%gift%'");
    $o->flag('student_gift_week', (string) $was);
    foreach ($steps as $one) {
        $o->run(rtrim($one, ';'));
    }
    $f = $owner->call('GET', '/owner/flags')['json']['flags'];
    same([...$want, []], [$f['student_coin_gift'], $f['student_item_gifts_week'], $o->row("SELECT * FROM app_kv WHERE k = 'flag.student_gift_week'")], "$was a week");
}
$o->run("DELETE FROM app_kv WHERE k LIKE 'flag.student_%gift%'");

echo "- refused codes\n";
$o->run('DELETE FROM audit_log WHERE action = ?', ['teacher_code.refused']);
$code = $owner->call('POST', '/owner/teacher-codes', ['label' => 'for Fir'])['json'];
$other = $owner->call('POST', '/owner/teacher-codes', [])['json'];
$t = $o->person('typer');
$try = fn (Browser $b, string $typed) => $b->call('POST', '/teacher/redeem-code', ['code' => $typed])['status'];
same(404, $try($t, 'T-WRQN-GCDE'), 'a made-up code');
$owner->call('POST', "/owner/teacher-codes/{$code['teacher_code']['id']}/revoke", []);
same(404, $try($t, $code['code']), 'one taken back');
$o->run('UPDATE teacher_codes SET expires_at = UTC_TIMESTAMP() WHERE id = ?', [$other['teacher_code']['id']]);
same(404, $try($t, $other['code']), 'one that ran out');
$r = $owner->call('GET', '/owner/teacher-codes/refused');
$me = ['id' => $o->user('typer')['public_id'], 'role' => 'teacher', 'display_name' => 'Maya R.', 'email' => 'typer@school.example'];
same([200, ['expired', 'revoked', 'unknown'], $me], [$r['status'], array_column($r['json']['refused'], 'reason'), $r['json']['refused'][0]['account']], 'newest first, why, and who');
same([['id' => $code['teacher_code']['id'], 'label' => 'for Fir', 'ends_with' => substr($code['code'], -4)], null], [$r['json']['refused'][1]['code'], $r['json']['refused'][2]['code']], 'a real code as in the list, a made-up one not at all');
ok(!str_contains($r['text'], 'WRQN') && !str_contains($r['text'], 'GCDE') && !str_contains($r['text'], substr($code['code'], 2, 4)), 'what was typed is nowhere');
$owner->call('PATCH', "/owner/users/{$me['id']}", ['role' => 'student']);
$o->run('UPDATE users SET email_hmac = ? WHERE google_sub = ?', [str_repeat('z', 32), 'seed-ow-typer']);
$got = $owner->call('GET', '/owner/teacher-codes/refused');
same(['student', null, false], [$got['json']['refused'][0]['account']['role'], $got['json']['refused'][0]['account']['email'], str_contains($got['text'], '@')], 'a child who typed one: no address');
$o->run("DELETE FROM users WHERE google_sub = 'seed-ow-typer'");
same([null, 3], [($got = $owner->call('GET', '/owner/teacher-codes/refused')['json']['refused'])[0]['account'], count($got)], 'an account that is gone');
$o->run("INSERT INTO audit_log (actor_role, action, target_type, details, created_at) SELECT 'teacher', 'teacher_code.refused', 'teacher_code', '{\"why\":\"unknown\"}', UTC_TIMESTAMP() FROM users LIMIT 60");
same(50, count($owner->call('GET', '/owner/teacher-codes/refused')['json']['refused']), '50 at most');

echo "- the numbers\n";
$sum = fn (): array => $owner->call('GET', '/owner/summary')['json'];
$was = $sum();
$o->make('s1', 'student', ['last_active_day' => (new DateTimeImmutable('now', new DateTimeZone((require $o->config)['default_tz'])))->format('Y-m-d')]);
$o->make('t1', 'teacher', ['approval' => 'approved']);
$o->make('p1', 'parent', ['approval' => 'approved']);
$o->make('w1');
$o->make('w2', 'parent');
$o->make('x1', 'teacher', ['approval' => 'approved', 'status' => 'suspended']);
$o->make('x2', 'student', ['status' => 'suspended']);
$o->make('d1', 'teacher', ['approval' => 'revoked']);
$o->make('g1', 'student', ['status' => 'deleted']);
$o->classOf('t1', 'Fir Room');
$o->run("UPDATE classes SET status = 'archived' WHERE id = ?", [$o->classOf('t1', 'Old Room')]);
$owner->call('POST', '/owner/teacher-codes', []);
$o->run("INSERT INTO teacher_codes (code_hash, code_hint, uses, created_at) VALUES (?, 'AAAA', 1, UTC_TIMESTAMP())", [random_bytes(32)]);
$o->run("INSERT INTO audit_log (actor_role, action, target_type, created_at) VALUES ('teacher', 'teacher_code.refused', 'teacher_code', DATE_SUB(UTC_TIMESTAMP(), INTERVAL 8 DAY))");
$is = $sum();
$more = fn (string $part): array => array_map(fn ($a, $b) => $a - $b, $is[$part], $was[$part]);
same(['people', 'signed_in_today', 'classes', 'codes', 'school_day', 'as_of'], array_keys($is), 'the parts');
same([(new DateTimeImmutable('now', new DateTimeZone($is['school_day']['tz'])))->format('Y-m-d'), (require $o->config)['default_tz']], array_values($is['school_day']), 'the owner sees which day the site is in, and by which zone');
same([['students', 'teachers', 'parents', 'waiting', 'paused'], [1, 1, 1, 2, 2]], [array_keys($is['people']), $more('people')], 'people: the owner, denied and deleted accounts are in none');
same([['students', 'adults'], [1, 0]], [array_keys($is['signed_in_today']), $more('signed_in_today')], 'here today');
ok($was['signed_in_today']['adults'] >= 1, 'the owner is one of them');
same([['active', 'archived'], [1, 1]], [array_keys($is['classes']), $more('classes')], 'classes');
same([['unused', 'used', 'refused_last_7_days'], [1, 1, 0], 63], [array_keys($is['codes']), $more('codes'), $is['codes']['refused_last_7_days']], 'codes; older refusals do not count');
ok(abs($is['as_of'] - time() * 1000) < 60_000, 'and when');

echo "- words for the browser\n";
$words = json_encode([(new ReflectionClass(ApiError::class))->getConstants(), (new ReflectionClass(SnowDay\Owner\OwnerError::class))->getConstants(), (new ReflectionClass(SnowDay\Auth\AuthError::class))->getConstants()]);
$o->flag('accounts_mode', 'off');
$r = $owner->call('GET', '/owner/summary');
same([503, 'accounts_off', 0], [...brief($r), preg_match('/\.php|server\W+bin|_mode/', $r['text'] . $words)], 'accounts off: no refusal names a file of the server');

finish();

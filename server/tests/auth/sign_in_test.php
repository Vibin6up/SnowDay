<?php
/* Signing in over real web requests, with a pretend Google (see helpers.php). Needs the local copy running and seeded.
   It uses its own config, so its logs are its own, and removes every row it made. */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

use SnowDay\Auth\{Accounts, CookieSessions, Identity, Me, TestSignIn};
use SnowDay\Core\{App, Call, PrivateConfig, Request, Response, Route, Router};

$values = require test_config_path();
$admin = sd_pdo($values, 'migrate');
$google = new PretendGoogle('k1');
$odd = sys_get_temp_dir() . '/snowday-auth-' . bin2hex(random_bytes(6));
mkdir($odd, 0700);
$write = function (string $name, array $change) use ($odd, $values): string {
    mkdir("$odd/$name", 0700);
    file_put_contents("$odd/$name/config.php", '<?php return ' . var_export($change + $values, true) . ';');
    return "$odd/$name/config.php";
};
$path = $write('local', ['google_client_id' => CLIENT_ID, 'google_keys' => $google->keySet(), 'owner_email' => 'The.Boss@example.test']);
putenv("SNOWDAY_CONFIG=$path");
$config = PrivateConfig::load(dirname(__DIR__, 2), '');

// Only what this test makes is removed; what was there comes back.
$kept = $admin->query("SELECT * FROM app_kv WHERE k LIKE 'flag.%' OR k IN ('owner_sub', 'google.certs')")->fetchAll();
$rules = $admin->query('SELECT * FROM domain_rules')->fetchAll();
$lastAudit = (int) $admin->query('SELECT COALESCE(MAX(id), 0) FROM audit_log')->fetchColumn();
$lastSession = (int) $admin->query('SELECT COALESCE(MAX(id), 0) FROM sessions')->fetchColumn();
$clear = function () use ($admin, $lastAudit, $lastSession): void {
    $admin->exec("DELETE FROM app_kv WHERE k LIKE 'flag.%' OR k LIKE 'nonce.%' OR k IN ('owner_sub', 'google.certs')");
    $admin->exec('DELETE FROM domain_rules');
    $admin->exec("DELETE FROM users WHERE google_sub LIKE 'test-%'");
    $admin->exec("DELETE FROM role_preassignments WHERE email_hint LIKE '%preset-test%'");
    $admin->exec("DELETE FROM sessions WHERE id > $lastSession");
    $admin->exec("DELETE FROM audit_log WHERE id > $lastAudit");
    $admin->exec("DELETE FROM rate_limits WHERE bucket LIKE 'auth_google%'");
};
$clear();
register_shutdown_function(function () use ($admin, $kept, $rules, $clear, $odd): void {
    $clear();
    foreach (['app_kv' => $kept, 'domain_rules' => $rules] as $table => $rows) {
        foreach ($rows as $row) {
            $admin->prepare("INSERT INTO $table (" . implode(', ', array_keys($row)) . ') VALUES (' . implode(', ', array_fill(0, count($row), '?')) . ')')
                ->execute(array_values($row));
        }
    }
    exec('rm -rf ' . escapeshellarg($odd));
});
$flag = fn (string $name, string $v) => $admin->prepare('REPLACE INTO app_kv VALUES (?, ?, UTC_TIMESTAMP())')->execute(["flag.$name", $v]);
$rule = fn (string $domain, string $outcome, ?string $pattern = null, int $priority = 0) => $admin->prepare(
    'INSERT INTO domain_rules (domain, local_pattern, outcome, priority, created_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP())')->execute([$domain, $pattern, $outcome, $priority]);
$row = function (string $sql, array $v = []) use ($admin): array {
    $st = $admin->prepare($sql);
    $st->execute($v);
    return $st->fetch() ?: [];
};
$user = fn (string $sub) => $row('SELECT * FROM users WHERE google_sub = ?', [$sub]);

/** Every place in the database where an email address stands: table.column => how many rows. */
$addresses = function () use ($admin): array {
    $found = [];
    foreach ($admin->query("SELECT table_name AS t, column_name AS c FROM information_schema.columns WHERE table_schema = DATABASE()
        AND data_type IN ('char', 'varchar', 'text', 'mediumtext', 'longtext', 'json')")->fetchAll() as $at) {
        $n = (int) $admin->query("SELECT COUNT(*) FROM `{$at['t']}` WHERE `{$at['c']}` LIKE '%_@_%'")->fetchColumn();
        if ($n) {
            $found["{$at['t']}.{$at['c']}"] = $n;
        }
    }
    return $found;
};
$before = $addresses();

$api = test_server($path) . '/api/v1';
$new = fn () => new Browser($api);

echo "- while accounts are off\n";
same([503, 'accounts_off'], brief($new()->call('POST', '/auth/nonce', [])), 'no sign-in');
$flag('accounts_mode', 'optional');
$gone = fn (string $name): string => "$name=; Path=" . ($name === 'sd_mail' ? '/api/v1/auth' : '/') . '; HttpOnly; SameSite=Lax; Max-Age=0';

echo "- the contract, with accounts on\n";
$fits = function (mixed $got, mixed $want) use (&$fits): bool {
    if (is_array($want)) {
        return is_array($got) && !array_diff_key($want, $got) && !array_filter(array_keys($want), fn ($k) => !$fits($got[$k], $want[$k]));
    }
    if ($want[0] === '=') {
        return in_array($got, explode('|', substr($want, 1)), true);
    }
    return ($want[0] === '?' && $got === null) || get_debug_type($got) === ltrim($want, '?');
};
foreach (json_decode((string) file_get_contents(dirname(__DIR__) . '/contract.json'), true)['accounts_on_cases'] as $case) {
    $r = $new()->call($case['method'], $case['path'], $case['body'] ?? null);
    ok($r['status'] === $case['status'] && (!isset($case['shape']) || $fits($r['json'], $case['shape']))
        && ($r['json']['error']['code'] ?? null) === ($case['code'] ?? null)
        && (!isset($case['fields']) || array_keys($r['json']['error']['fields'] ?? []) === $case['fields']), "{$case['name']}: {$case['status']}", [$r['status'], $r['text']]);
}

echo "- the pilot fence is closed until the owner opens it\n";
$from = fn (string $sub, string $email, ?string $hd) => $new()->google($google, ['sub' => $sub, 'email' => $email, 'hd' => $hd]);
same(0, (int) $row('SELECT COUNT(*) AS n FROM domain_rules')['n'], 'no rule and no setting at all');
same([403, 'domain_blocked'], brief($from('test-f1', 'x@student.anywhere.example', 'anywhere.example')), 'a student of any school: guest play');
$f = $new();
same('needs_role', $f->google($google, ['sub' => 'test-f2', 'email' => 'f2@grownups.example', 'hd' => 'grownups.example'])['json']['state'], 'adults are asked');
same([403, 'domain_blocked'], brief($r = $f->call('POST', '/auth/role', ['answer' => 'no'])), 'and "no" makes no account');
same([[], []], [$user('test-f1'), $user('test-f2')], 'nothing is stored');
same([$gone('sd'), $gone('sd_mail')], [cookie_line($r, 'sd'), cookie_line($r, 'sd_mail')], 'and the browser keeps nothing');
$flag('student_signup', 'nonsense');
same([403, 'domain_blocked'], brief($from('test-f1', 'x@student.anywhere.example', 'anywhere.example')), 'a damaged setting keeps it closed');
$rule('pilot.example', 'student');
same('signed_in', $from('test-f3', 'a@pilot.example', 'pilot.example')['json']['state'], 'a school with a "student" rule gets in');
$admin->exec('DELETE FROM domain_rules');
$flag('student_signup', 'open');

echo "- a student of a student domain\n";
$kidIs = ['sub' => 'test-kid', 'email' => '123456@Student.school.example', 'hd' => 'school.example'];
$kid = $new();
$r = $kid->call('POST', '/auth/nonce', []);
ok(preg_match('/^sd_nonce=\d+\.[0-9a-f]{64}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=300$/D', $r['headers']['set-cookie']) === 1, 'the nonce cookie', $r['headers']['set-cookie']);
$token = $google->token($r['json']['nonce'], $kidIs);
$jar = $kid->cookies;
$r = $kid->call('POST', '/auth/google', ['credential' => $token]);
same([200, 'signed_in'], brief($r), 'is signed in at once');
$me = $r['json']['me'];
same(['student', 'none', 'Maya R.', false, null, null], [$me['user']['role'], $me['user']['approval'], $me['user']['display_name'], $me['user']['needs_code'], $me['notice'], $me['class']],
    'as a student who may play solo (D33)');
same($gone('sd_nonce'), cookie_line($r, 'sd_nonce'), 'the nonce cookie is cleared after use');
ok(preg_match('/^sd=[0-9a-f]{64}; Path=\/; HttpOnly; SameSite=Lax$/D', cookie_line($r, 'sd')) === 1, 'cookie: HttpOnly, SameSite, gone when the browser closes');
$u = $user('test-kid');
same([null, 'domain', 'student.school.example', 'school.example', 'google'], [$u['email'], $u['role_source'], $u['email_domain'], $u['hd'], $u['name_source']], 'the row: no email');
ok($u['email_hmac'] === Identity::fingerprintOf('123456@student.school.example', $config), 'the fingerprint of the address is there');
ok(!array_intersect(['email', 'grade', 'self_grade', 'google_sub', 'hd'], array_keys($me['user'])) && !str_contains($r['text'], 'school.example') && !str_contains($r['text'], 'test-kid'),
    'the reply has no email, domain, Google id or grade');
$s = $row('SELECT * FROM sessions WHERE user_id = ?', [$u['id']]);
ok($s['token_hash'] === hash('sha256', $kid->cookies['sd'], true), 'the table has the hash of the cookie, not the cookie');
same([43200, 43200, 'student'], [strtotime($s['abs_expires_at']) - strtotime($s['created_at']), strtotime($s['idle_expires_at']) - strtotime($s['created_at']), $s['kind']], '12 hours, no idle limit');
$now = $kid->call('GET', '/me')['json'];
ok(abs($now['server_time'] - time() * 1000) < 60000 && $now['day']['left_s'] > 0 && $now['day']['left_s'] <= 90000, 'with the clock, and how much is left of the school day', $now['day']);
same(array_diff_key($me, ['server_time' => 1, 'day' => 1]), array_diff_key($now, ['server_time' => 1, 'day' => 1]), 'GET /me says the same');
$log = $row("SELECT action, actor_role, target_type, target_id, details FROM audit_log WHERE actor_id = ?", [$u['id']]);
same(['user.created', 'student', 'user', $u['id'], ['role' => 'student', 'source' => 'domain']], [$log['action'], $log['actor_role'], $log['target_type'], $log['target_id'], json_decode($log['details'], true)], 'an audit line without personal data');

echo "- the same token again\n";
$thief = $new();
$thief->cookies = $jar;
same([409, 'nonce_mismatch'], brief($thief->call('POST', '/auth/google', ['credential' => $token])), 'even with the copied cookie');
same([409, 'nonce_mismatch'], brief($new()->call('POST', '/auth/google', ['credential' => $token])), 'and without it');

echo "- coming back\n";
$again = $new();
$r = $again->google($google, ['given_name' => 'Other', 'email' => 'new.address@moved.example', 'hd' => null] + $kidIs);
same([$me['user'], 1], [$r['json']['me']['user'], (int) $row("SELECT COUNT(*) AS n FROM users WHERE google_sub = 'test-kid'")['n']], 'the same account by Google id, with the name it had');
same(200, $kid->call('GET', '/me')['status'], 'the first device stays signed in');

echo "- refused tokens\n";
foreach ([
    'another audience' => [['aud' => 'x.apps.googleusercontent.com'], 400, 'bad_token'],
    'an expired one' => [['exp' => time() - 5], 401, 'token_expired'],
    'an unverified email' => [['email_verified' => false], 403, 'email_unverified'],
] as $what => [$claims, $status, $code]) {
    same([$status, $code], brief($new()->google($google, $claims + ['sub' => 'test-no'])), "$what: $status $code");
}
$b = $new();
$t = $google->token($b->nonce(), ['sub' => 'test-no']);
$t[-20] = $t[-20] === 'A' ? 'B' : 'A';
same([400, 'bad_token'], brief($b->call('POST', '/auth/google', ['credential' => $t])), 'a tampered signature: 400 bad_token');
same($gone('sd_nonce'), cookie_line($b->last, 'sd_nonce'), 'a refusal clears the nonce cookie too');
same([], $user('test-no'), 'none of them made an account');

echo "- somebody else: the role question\n";
$ask = fn (string $sub, array $more = [], array $body = []) => [($b = $new()), $b->google($google, $more + ['sub' => $sub, 'email' => "$sub@grownups.example", 'hd' => 'grownups.example'], $body)];
[$t, $r] = $ask('test-teacher', ['given_name' => 'Dana', 'family_name' => 'Hill']);
same([200, 'needs_role', 'Dana H.', ['teacher', 'parent', 'no']], [...brief($r), $r['json']['display_name'], $r['json']['answers']], 'is asked');
same([], $user('test-teacher'), 'and has no account yet');
$pre = $row("SELECT * FROM sessions WHERE kind = 'pre' ORDER BY id DESC LIMIT 1");
ok(!str_contains($pre['pre_claims'], '@') && !str_contains($pre['pre_claims'], 'Hill') && str_contains($pre['pre_claims'], 'grownups.example'), 'what is kept meanwhile: no address, no last name', $pre['pre_claims']);
$sealed = $t->cookies['sd_mail'] ?? '';
ok(preg_match('/^sd_mail=\d{10}\.[A-Za-z0-9_-]+; Path=\/api\/v1\/auth; HttpOnly; SameSite=Lax; Max-Age=900$/D', cookie_line($r, 'sd_mail')) === 1
    && !str_contains($sealed, '@') && !str_contains((string) base64_decode(strtr(substr($sealed, 11), '-_', '+/')), 'test-teacher'), 'the address waits in the browser, sealed');
same(900, strtotime($pre['abs_expires_at']) - strtotime($pre['created_at']), 'for 15 minutes');
same([401, 'not_signed_in'], brief($t->call('GET', '/me')), 'half signed in is not signed in');
same([403, 'forbidden'], brief($t->call('POST', '/auth/role', ['answer' => 'no'], [])), 'an answer without the CSRF header');
same([422, ['consent_version', 'adult']], [($r = $t->call('POST', '/auth/role', ['answer' => 'teacher']))['status'], array_keys($r['json']['error']['fields'])], 'a teacher must accept the terms and be an adult');
same(422, $t->call('POST', '/auth/role', ['answer' => 'owner'])['status'], '"owner" is no answer');
$yes = ['answer' => 'teacher', 'adult' => true, 'consent_version' => 1];
foreach (['' => 'missing', substr($sealed, 0, -3) . 'AAA' => 'changed', (time() + 9999) . substr($sealed, 10) => 'given a later end'] as $cookie => $what) {
    $t->cookies['sd_mail'] = (string) $cookie;
    same([401, 'token_expired'], brief($t->call('POST', '/auth/role', $yes)), "sealed address $what: start again");
}
[$other] = $ask('test-other');
$t->cookies['sd_mail'] = $other->cookies['sd_mail'];
same([401, 'token_expired'], brief($t->call('POST', '/auth/role', $yes)), "somebody else's sealed address");
same([], $user('test-teacher'), 'no account came of it');
$t->cookies['sd_mail'] = $sealed;
$r = $t->call('POST', '/auth/role', $yes);
same($gone('sd_mail'), cookie_line($r, 'sd_mail'), 'the sealed address is cleared after use');
same([200, 'signed_in', 'teacher', 'pending'], [...brief($r), $r['json']['me']['user']['role'], $r['json']['me']['user']['approval']], 'teacher: waits for approval');
same('Enter teacher code or await approval to unlock class code generation.', $r['json']['me']['notice'], 'with the exact message of C1');
$u = $user('test-teacher');
same(['test-teacher@grownups.example', 'question', 1, true], [$u['email'], $u['role_source'], $u['consent_version'], $u['consent_at'] !== null], 'the row: consent, and the address, so that the owner knows whom he approves');
same('test-teacher@grownups.example', $r['json']['me']['user']['email'], 'an adult sees their own address');
$ask('test-teacher', ['email' => 'dana.new@grownups.example']);
$u2 = $user('test-teacher');
same(['dana.new@grownups.example', true], [$u2['email'], $u2['email_hmac'] === Identity::fingerprintOf('dana.new@grownups.example', $config)], 'a new address is taken over at the next sign-in');
$ask('test-teacher');
same(0, (int) $row("SELECT COUNT(*) AS n FROM sessions WHERE pre_claims LIKE '%test-teacher%'")['n'], 'the 15-minute record is gone');
$s = $row('SELECT * FROM sessions WHERE user_id = ?', [$u['id']]);
same([43200, 7200], [strtotime($s['abs_expires_at']) - strtotime($s['created_at']), strtotime($s['idle_expires_at']) - strtotime($s['created_at'])], '12 hours, 2 without use');

[$p] = $ask('test-parent');
$r = $p->call('POST', '/auth/role', ['answer' => 'parent', 'adult' => true, 'consent_version' => 1]);
same(['parent', 'pending', Me::PARENT_WAITING], [$r['json']['me']['user']['role'], $r['json']['me']['user']['approval'], $r['json']['me']['notice']], 'parent: waits as well, and is not told about class codes (D115)');
[$n] = $ask('test-no-one');
$twin = clone $n;
$r = $n->call('POST', '/auth/role', ['answer' => 'no']);
same(['student', 'none', true, Me::NEEDS_CODE], [$r['json']['me']['user']['role'], $r['json']['me']['user']['approval'], $r['json']['me']['user']['needs_code'], $r['json']['me']['notice']], '"No": a player who needs a class code (D10)');
same(['question', null], [($u = $user('test-no-one'))['role_source'], $u['email']], 'noted as the answer to the question, without an address');
ok(!isset($r['json']['me']['user']['email']) && cookie_line($r, 'sd_mail') === $gone('sd_mail'), 'and the sealed address is gone');
same([401, 'not_signed_in'], brief($twin->call('POST', '/auth/role', ['answer' => 'teacher', 'adult' => true, 'consent_version' => 1])), 'a second answer comes too late');
[$c] = $ask('test-cancel');
same(204, $c->call('POST', '/auth/cancel', [])['status'], 'closing the question');
same([[], [], 0], [array_intersect_key($c->cookies, ['sd' => 1, 'sd_mail' => 1]), $user('test-cancel'), (int) $row("SELECT COUNT(*) AS n FROM sessions WHERE pre_claims LIKE '%test-cancel%'")['n']], 'leaves nothing behind');
[$a] = $ask('test-tabs');
[$b2] = $ask('test-tabs');
$a->call('POST', '/auth/role', ['answer' => 'no']);
same(['signed_in', 'student'], [($r = $b2->call('POST', '/auth/role', ['answer' => 'teacher', 'adult' => true, 'consent_version' => 1]))['json']['state'], $r['json']['me']['user']['role']], 'two tabs: the first answer counts');
[, $r] = $ask('test-fake', ['email' => 'x@student.school.example', 'hd' => null]);
same('needs_role', $r['json']['state'], 'a student address that Google does not vouch for (no Workspace) is asked too');
[, $r] = $ask('test-alumni', ['email' => 'x@nonstudent-alumni.example', 'hd' => 'nonstudent-alumni.example']);
same('student', $r['json']['me']['user']['role'] ?? null, '"student" inside a longer word is a student domain too (D87)');
[, $r] = $ask('test-plural', ['email' => 'x@students.school.example', 'hd' => 'school.example']);
same('student', $r['json']['me']['user']['role'] ?? null, 'and so is "students"');

echo "- a child who tapped teacher\n";
[$c] = $ask('test-oops');
$c->call('POST', '/auth/role', $yes);
$app = new App($config, new Router([]), new CookieSessions($config));
(new Accounts($app, '127.0.0.1'))->becomeStudent($user('test-oops')['id'], 'question');
$u = $user('test-oops');
same(['student', 'none', null, null], [$u['role'], $u['approval'], $u['email'], $u['consent_at']], 'becomes a student: the address is deleted');
same(401, $c->call('GET', '/me')['status'], 'and the teacher session is over');
[, $r] = $ask('test-oops');
same(['student', null], [$r['json']['me']['user']['role'], $user('test-oops')['email']], 'the next sign-in does not bring it back');

echo "- the owner\n";
$bossIs = ['sub' => 'test-boss', 'email' => 'the.boss@example.test', 'hd' => 'example.test'];
[, $r] = $ask('test-false-boss', ['email' => 'the.boss@example.test', 'hd' => null]);
same('needs_role', $r['json']['state'], 'the address without a Workspace behind it is not enough');
$boss = $new();
$r = $boss->google($google, $bossIs, ['keep' => true]);
same(['signed_in', 'owner', 'approved', null], [$r['json']['state'], $r['json']['me']['user']['role'], $r['json']['me']['user']['approval'], $r['json']['me']['notice']], 'is recognised by the address in the private config');
same('the.boss@example.test', $user('test-boss')['email'], 'with the address');
same('test-boss', $row("SELECT v FROM app_kv WHERE k = 'owner_sub'")['v'] ?? null, 'and pinned to that Google id');
$s = $row('SELECT * FROM sessions WHERE user_id = ?', [$user('test-boss')['id']]);
same([43200, 1800, 600], array_map(fn ($k) => strtotime($s[$k]) - strtotime($s['created_at']), ['abs_expires_at', 'idle_expires_at', 'elevated_until']), '12 hours, 30 minutes without use, 10 for dangerous things; "keep" does nothing');
same('needs_role', $new()->google($google, ['sub' => 'test-heir'] + $bossIs)['json']['state'], 'the same address on another Google account is an ordinary visitor');
same('owner', $new()->google($google, ['email' => 'renamed@example.test'] + $bossIs)['json']['me']['user']['role'], 'the pinned account stays the owner after a rename');
$admin->exec("DELETE FROM app_kv WHERE k = 'owner_sub'");
$admin->exec("DELETE FROM users WHERE google_sub = 'test-boss'");
[$early] = $ask('test-boss', ['email' => 'early@example.test', 'hd' => 'example.test']);
$early->call('POST', '/auth/role', ['answer' => 'teacher', 'adult' => true, 'consent_version' => 1]);
same(['owner', 'the.boss@example.test'], [$new()->google($google, $bossIs)['json']['me']['user']['role'], $user('test-boss')['email']], 'an owner who was first taken for a teacher becomes the owner');
same(401, $early->call('GET', '/me')['status'], 'and the old teacher session has ended');
$admin->exec("DELETE FROM app_kv WHERE k = 'owner_sub'");
$admin->exec("DELETE FROM users WHERE google_sub = 'test-boss'");
[$early] = $ask('test-boss', ['email' => 'early@example.test', 'hd' => 'example.test']);
$early->call('POST', '/auth/role', ['answer' => 'no']);
same(['owner', 'the.boss@example.test'], [$new()->google($google, $bossIs)['json']['me']['user']['role'], $user('test-boss')['email']], 'so does one first taken for a player, now with an address');

echo "- roles set by the owner before the first sign-in\n";
$preset = fn (string $email, string $role, string $approval, string $ends = '2099-01-01') => $admin->prepare('INSERT INTO role_preassignments
    (email_hmac, email_hint, role, approval, created_at, expires_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP(), ?)')
    ->execute([Identity::fingerprintOf($email, $config), '@preset-test.example', $role, $approval, $ends]);
$preset('test-pre-t@grownups.example', 'teacher', 'approved');
$preset('test-pre-s@grownups.example', 'student', 'none');
$preset('test-pre-old@grownups.example', 'teacher', 'approved', '2020-01-01');
[, $r] = $ask('test-pre-t');
same(['teacher', 'approved', null], [$r['json']['me']['user']['role'], $r['json']['me']['user']['approval'], $r['json']['me']['notice']], 'a teacher, approved');
[, $r] = $ask('test-pre-s');
same(['student', false], [$r['json']['me']['user']['role'], $r['json']['me']['user']['needs_code']], 'a student');
[, $r] = $ask('test-pre-old');
same('needs_role', $r['json']['state'], 'one that has run out does nothing');
same(1, (int) $row("SELECT COUNT(*) AS n FROM role_preassignments WHERE email_hint = '@preset-test.example'")['n'], 'used ones are gone');

echo "- domain rules, and the fence beside them\n";
$at = fn (string $sub, string $email, string $hd) => $new()->google($google, ['sub' => $sub, 'email' => $email, 'hd' => $hd]);
$rule('closed.example', 'blocked');
$rule('pilot.example', 'staff');
$rule('pilot.example', 'student', '[0-9]+', 5);
$rule('broken.example', 'blocked', '([');
same([403, 'domain_blocked'], brief($at('test-r1', 'a@closed.example', 'closed.example')), 'a blocked school');
same(['teacher', 'parent'], $at('test-r2', 'ms.hill@pilot.example', 'pilot.example')['json']['answers'], 'a staff domain: no "No"');
same('rule', [$at('test-r3', '20311@pilot.example', 'pilot.example'), $user('test-r3')['role_source'] ?? null][1], 'numbers before the @: a student');
same('needs_role', $at('test-r4', 'a@broken.example', 'broken.example')['json']['state'], 'a rule with a mistake in it matches nobody');
$flag('student_signup', 'pilot');
same('signed_in', $at('test-r6', '20312@pilot.example', 'pilot.example')['json']['state'], 'fence closed: a student of the pilot school gets in');
same([403, 'domain_blocked'], brief($at('test-r5', '1@student.far.example', 'far.example')), 'one of another school does not');
$preset('test-pre-in@grownups.example', 'student', 'none');
[, $r] = $ask('test-pre-in');
same('student', $r['json']['me']['user']['role'] ?? null, 'a child the owner named does');
same('signed_in', $new()->google($google, $kidIs)['json']['state'], 'and one who already has an account');
$flag('student_signup', 'open');
$admin->exec('DELETE FROM domain_rules');
$flag('allow_classless_students', 'off');
same(true, $at('test-r8', '1@student.far.example', 'far.example')['json']['me']['user']['needs_code'], 'solo play switched off: a school student needs a code first');

echo "- keep me signed in, and running out\n";
[$k] = $ask('test-teacher', [], ['keep' => true]);
ok(str_contains(cookie_line($k->last, 'sd'), 'Max-Age=1209600'), 'a teacher who asks: the cookie stays 14 days');
$tid = $user('test-teacher')['id'];
$s = $row('SELECT * FROM sessions WHERE user_id = ? ORDER BY id DESC LIMIT 1', [$tid]);
same([1209600, 1209600], [strtotime($s['abs_expires_at']) - strtotime($s['created_at']), strtotime($s['idle_expires_at']) - strtotime($s['created_at'])], '14 days, without the two-hour rule');
$shift = fn (array $s, int $seconds) => $admin->exec("UPDATE sessions SET created_at = created_at - INTERVAL $seconds SECOND, last_seen_at = last_seen_at - INTERVAL $seconds SECOND,
    idle_expires_at = idle_expires_at - INTERVAL $seconds SECOND, abs_expires_at = abs_expires_at - INTERVAL $seconds SECOND,
    elevated_until = elevated_until - INTERVAL $seconds SECOND WHERE id = {$s['id']}");
$shift($s, 13 * 86400);
same(200, $k->call('GET', '/me')['status'], 'still in on day 13');
$shift($s, 86400);
same([401, 'not_signed_in'], brief($k->call('GET', '/me')), 'out after day 14');
$newest = fn (string $sub) => $row('SELECT s.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.google_sub = ? ORDER BY s.id DESC LIMIT 1', [$sub]);
[$k] = $ask('test-teacher');
$shift($newest('test-teacher'), 7000);
same(200, $k->call('GET', '/me')['status'], 'a teacher without "keep", 7000 s idle');
$shift($newest('test-teacher'), 7000);
same(200, $k->call('GET', '/me')['status'], 'that visit started the two hours again');
$shift($newest('test-teacher'), 7201);
same(401, $k->call('GET', '/me')['status'], 'two hours without use: out');
[$k] = $ask('test-teacher');
for ($i = 0, $in = true; $i < 7; $i++) {
    $shift($newest('test-teacher'), 6000);
    $in = $in && $k->call('GET', '/me')['status'] === 200;
}
$shift($newest('test-teacher'), 1300);
same([true, 401], [$in, $k->call('GET', '/me')['status']], 'busy all day: in, until 12 hours are over');
$kid = $new();
$kid->google($google, $kidIs, ['keep' => true]);
$shift($newest('test-kid'), 43000);
same(200, $kid->call('GET', '/me')['status'], 'a student is not signed out for being idle');
$shift($newest('test-kid'), 300);
same(401, $kid->call('GET', '/me')['status'], 'but after 12 hours, whatever "keep" said');
$boss = $new();
$boss->google($google, $bossIs);
$shift($newest('test-boss'), 700);
same([200, null], [($r = $boss->call('GET', '/me'))['status'], $r['json']['session']['elevated_until']], 'the owner after 700 s: in, but dangerous things ask again');
$shift($newest('test-boss'), 1801);
same(401, $boss->call('GET', '/me')['status'], 'the owner after 30 idle minutes: out');
// Any child of the fake school who is in a class now: somebody may have moved the first one.
$class = $row("SELECT c.id, u.google_sub AS child, c.student_session_days AS days FROM classes c JOIN enrollments e ON e.class_id = c.id AND e.status = 'active' JOIN users u ON u.id = e.user_id
    WHERE c.status = 'active' AND u.status = 'active' AND u.google_sub LIKE 'seed-student-%' ORDER BY u.id LIMIT 1");
$admin->exec("UPDATE classes SET student_session_days = 30 WHERE id = {$class['id']}");
$r = $new()->call('POST', '/auth/test', ['google_id' => $class['child']]);
$admin->exec("UPDATE classes SET student_session_days = {$class['days']} WHERE id = {$class['id']}");
ok(str_contains(cookie_line($r, 'sd'), 'Max-Age=2592000'), 'a class can choose 30 days for its students');
for ($i = 0; $i < 12; $i++) {
    $ask('test-parent');
}
same(10, (int) $row('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?', [$user('test-parent')['id']])['n'], 'an account keeps its ten newest sessions');

echo "- signing out\n";
$a = $new();
$a->google($google, $kidIs);
$b = $new();
$b->google($google, $kidIs);
$old = $a->cookies;
same([403, 403, 403], [$a->call('POST', '/auth/logout', [], [])['status'], $a->call('POST', '/auth/logout', [], ['X-SD-CSRF: ' . $b->csrf])['status'],
    $a->call('POST', '/auth/logout', [], ["X-SD-CSRF: $a->csrf", 'Origin: https://evil.test'])['status']], 'not without the CSRF header, with that of another session, or from another site');
same(200, $a->call('GET', '/me')['status'], 'still in');
$r = $a->call('POST', '/auth/logout', []);
same([204, 'sd=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'], [$r['status'], $r['headers']['set-cookie']], 'out, and the cookie is cleared');
$a->cookies = $old;
same([401, 200], [$a->call('GET', '/me')['status'], $b->call('GET', '/me')['status']], 'the old cookie is worthless; the other device stays');
$a->google($google, $kidIs);
same(204, $a->call('POST', '/auth/logout-all', [])['status'], 'everywhere');
same(401, $b->call('GET', '/me')['status'], 'ends the other device too');
$a->google($google, $kidIs);
$old = $a->cookies;
$a->google($google, ['sub' => 'test-parent', 'email' => 'test-parent@grownups.example', 'hd' => 'grownups.example']);
$back = $new();
$back->cookies = $old;
same(['parent', 401], [$a->call('GET', '/me')['json']['user']['role'], $back->call('GET', '/me')['status']], 'somebody else on the same computer: the first session ends');
same([403, 403], [$new()->call('POST', '/auth/nonce', [], ['Origin: https://evil.test'])['status'],
    $new()->call('POST', '/auth/google', ['credential' => 'x'], ['Origin: https://evil.test'])['status']], 'another site cannot start a sign-in');

echo "- paused and closed accounts\n";
$kid = $new();
$kid->google($google, $kidIs);
$admin->exec("UPDATE users SET status = 'suspended' WHERE google_sub = 'test-kid'");
same([401, [403, 'account_suspended']], [$kid->call('GET', '/me')['status'], brief($new()->google($google, $kidIs))], 'paused: out at once, and not in again');
$admin->exec("UPDATE users SET status = 'deleted' WHERE google_sub = 'test-kid'");
same([403, 'account_closed'], brief($new()->google($google, $kidIs)), 'closed');
$admin->exec("UPDATE users SET status = 'active' WHERE google_sub = 'test-kid'");

echo "- the local test sign-in\n";
$people = [];
foreach (['seed-owner' => 'owner', 'seed-teacher-1' => 'teacher', $class['child'] => 'student'] as $id => $role) {
    $people[$role] = $new();
    $r = $people[$role]->call('POST', '/auth/test', ['google_id' => $id]);
    same(['signed_in', $role], [$r['json']['state'], $r['json']['me']['user']['role']], $id);
}
ok(is_string($people['student']->last['json']['me']['class']['name']), 'a student in a class sees its name');
same([404, 404], [$new()->call('POST', '/auth/test', ['google_id' => 'seed-nobody'])['status'], $new()->call('POST', '/auth/test', ['google_id' => 'test-kid'])['status']], 'only accounts of the fake school');

echo "- a real session at every kind of call\n";
$class = $row("SELECT c.public_id FROM classes c JOIN users u ON u.id = c.owner_user_id WHERE u.google_sub = 'seed-teacher-1' AND c.status = 'active' LIMIT 1")['public_id'];
$fine = fn () => Response::json(['fine' => true]);
$guarded = ['/t/staff' => 'staff', '/t/approved' => 'staff+', '/t/classes/{cid}' => 'class', '/t/owner' => 'owner', '/t/danger' => 'owner!'];
$routes = [new Route('GET', '/t/student', 'student', $fine), new Route('GET', '/t/pre', 'pre', $fine)];
foreach ($guarded as $address => $access) {
    $routes[] = new Route('GET', $address, $access, $fine);
}
$sessions = new CookieSessions($config);
$app = new App($config, new Router($routes), $sessions);
$sessions->connect($app->db);
$try = fn (Browser $who, string $address) => $app->handle(new Request('GET', str_replace('{cid}', $class, $address), ['Cookie' => 'sd=' . ($who->cookies['sd'] ?? '')]))->status;
same([403, 403, 403, 403, 403], array_map(fn ($a) => $try($people['student'], $a), array_keys($guarded)), 'a student gets 403 from every teacher and owner call');
same([200, 200, 200, 403, 403], array_map(fn ($a) => $try($people['teacher'], $a), array_keys($guarded)), 'an approved teacher');
[$waiting] = $ask('test-teacher');
same([200, 403, 403, 403, 403], array_map(fn ($a) => $try($waiting, $a), array_keys($guarded)), 'a waiting teacher');
same([200, 200, 404, 200, 200], array_map(fn ($a) => $try($people['owner'], $a), array_keys($guarded)), 'the owner, just signed in');
same([200, 401, 401], [$try($people['student'], '/t/student'), $try($people['student'], '/t/pre'), $try($new(), '/t/staff')], 'and the rest');

echo "- production\n";
$admin->exec("REPLACE INTO app_kv (k, v, updated_at) VALUES ('site.name', 'game.example.test', UTC_TIMESTAMP())");       // as the first migrate on the host leaves it
register_shutdown_function(static fn () => $admin->exec("DELETE FROM app_kv WHERE k = 'site.name'"));
$prod = $write('prod', ['env' => 'production', 'origins' => ['https://game.example.test'], 'cookie' => ['secure' => true], 'google_client_id' => CLIENT_ID,
    'google_keys' => $google->keySet()]);
$live = test_server($prod) . '/api/v1';
$from = ['Origin: https://game.example.test'];
$p = new Browser($live, $from);
same([404, 'not_found'], brief($p->call('POST', '/auth/test', ['google_id' => 'seed-owner'])), 'the test sign-in is not there');
same([404, 'not_found'], brief($p->call('POST', '/no-such-thing', [])), 'the same answer as any unknown address');
$n = $p->nonce();
ok(preg_match('/^__Host-sd_nonce=.*; Path=\/; HttpOnly; SameSite=Lax; Secure; Max-Age=300$/D', $p->last['headers']['set-cookie']) === 1, 'cookies: __Host-, Secure', $p->last['headers']['set-cookie']);
// Google's real place in the key cache is taken by another key, so nothing here goes out to the internet.
$cache = fn (PretendGoogle $g) => $admin->prepare("REPLACE INTO app_kv VALUES ('google.certs', ?, UTC_TIMESTAMP())")->execute([json_encode(
    ['fetched' => time(), 'expires' => time() + 3600, 'keys' => SnowDay\Auth\FixedKeys::pems($g->keySet())])]);
$real = new PretendGoogle('real');
$cache($real);
same([400, 'bad_token'], brief($p->call('POST', '/auth/google', ['credential' => $google->token($n, $kidIs)])), 'keys written in the config count for nothing');
$r = $p->call('POST', '/auth/google', ['credential' => $real->token($p->nonce(), $kidIs, [], 'real')]);
ok($r['status'] === 200 && preg_match('/^__Host-sd=[0-9a-f]{64}; Path=\/; HttpOnly; SameSite=Lax; Secure$/D', cookie_line($r, '__Host-sd')) === 1, 'the cached key does, and the session cookie is Secure', $r['text']);
same(200, $p->call('GET', '/me')['status'], 'and works');
$q = new Browser($live, $from);
$r = $q->call('POST', '/auth/google', ['credential' => $real->token($q->nonce(), ['sub' => 'test-live', 'email' => 'live@grownups.example', 'hd' => 'grownups.example'], [], 'real')]);
ok(preg_match('/^__Secure-sd_mail=[^;]+; Path=\/api\/v1\/auth; HttpOnly; SameSite=Lax; Secure; Max-Age=900$/D', cookie_line($r, '__Secure-sd_mail')) === 1, 'the sealed address goes to the /auth/ calls only', $r['headers']['set-cookie']);
$r = $q->call('POST', '/auth/role', $yes);
same(['signed_in', '__Secure-sd_mail=; Path=/api/v1/auth; HttpOnly; SameSite=Lax; Secure; Max-Age=0'], [$r['json']['state'], cookie_line($r, '__Secure-sd_mail')], 'opens there, and is removed under the same name and path');
same(403, $p->call('POST', '/auth/logout', [], ["X-SD-CSRF: $p->csrf", 'Sec-Fetch-Site: cross-site'])['status'], 'not from another site');

// Each half of the gate alone. The address is there on a local copy only ...
$envOf = function (string $path, callable $work): mixed {
    $was = getenv('SNOWDAY_CONFIG');
    putenv("SNOWDAY_CONFIG=$path");
    try {
        return $work(PrivateConfig::load(dirname(__DIR__, 2), ''));
    } finally {
        putenv("SNOWDAY_CONFIG=$was");
    }
};
$staging = $write('staging', ['env' => 'staging', 'origins' => ['https://test.example.test'], 'cookie' => ['secure' => true]]);
same([1, 0, 0], array_map(fn ($p) => $envOf($p, fn () => count(TestSignIn::routes())), [$path, $prod, $staging]), 'gate 1: the route exists locally only');
// ... and the handler, called without the route, asks again: the kind of server, then the caller's computer.
$knock = fn (string $path, string $ip): string => $envOf($path, function (PrivateConfig $c) use ($ip): string {
    $sessions = new CookieSessions($c);
    $app = new App($c, new Router([]), $sessions);
    $sessions->connect($app->db);
    return refusal(fn () => TestSignIn::post(new Call($app, new Request('POST', '/auth/test', [], [], '', $ip), [], ['google_id' => 'seed-owner'], null, null, null)));
});
same(['', 'not_found', 'not_found', 'not_found'], [$knock($path, '127.0.0.1'), $knock($path, '192.0.2.7'), $knock($prod, '127.0.0.1'), $knock($staging, '127.0.0.1')],
    'gate 2: only this computer, and only on a local copy');

echo "- too many broken tries\n";
hold_limits();
$admin->exec("DELETE FROM rate_limits WHERE bucket LIKE 'auth_google%'");
$b = $new();
for ($i = 1; $i <= 61; $i++) {
    $r = $b->call('POST', '/auth/google', ['credential' => 'x']);
    if ($i === 60) {
        same(400, $r['status'], 'the 60th in ten minutes');
    }
}
same([429, 'slow_down'], brief($r), 'the 61st waits');
for ($i = 1; $i <= 600; $i++) {
    $b->call('POST', '/auth/google', ['credential' => 'x.y.z']);
}
same(429, $b->last['status'], '600 more from one computer wait as well');
same('signed_in', $new()->google($google, $kidIs)['json']['state'], 'a good sign-in from the same school still works');
$admin->exec("UPDATE rate_limits SET hits = 600 WHERE bucket LIKE 'auth_google:%'");
same([429, 'slow_down'], brief($new()->google($google, $kidIs)), 'good ones have their own limit, 600');

echo "- where an email address stands\n";
$after = $addresses();
$adults = (int) $row("SELECT COUNT(*) AS n FROM users WHERE google_sub LIKE 'test-%' AND role <> 'student'")['n'];
ok($adults > 2 && $after === ['users.email' => $before['users.email'] + $adults] + $before, 'one for each adult, in users.email, and nowhere else', [$before, $after, $adults]);
same(0, (int) $row("SELECT COUNT(*) AS n FROM users WHERE role = 'student' AND email IS NOT NULL")['n'], 'none for a student');
$logs = implode('', array_map('file_get_contents', [...glob("$odd/*/logs/*") ?: [], ...glob("$odd/*/*.log") ?: []]));
ok(strlen($logs) > 5000 && !str_contains($logs, '@'), 'no log has an @', strlen($logs));
ok(!str_contains($logs, 'Maya') && !str_contains($logs, 'test-kid') && !str_contains($logs, 'example') && !str_contains($logs, 'eyJ'), 'nor a name, a Google id, a domain or a token');
ok(!str_contains($logs, '"error"'), 'and no crash was logged', array_slice(preg_grep('/"error"/', explode("\n", $logs)), 0, 3));

finish();

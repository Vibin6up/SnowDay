<?php
/* The API over real web requests: contract.json, headers, refusals, limits, and what happens when parts are missing.
   Needs the local copy running and seeded. Puts back every row it changes. */
declare(strict_types=1);
require __DIR__ . '/lib.php';

use SnowDay\Core\{App, Caller, NoSessions, PrivateConfig, Request, Response, Route, Router, Sessions};

$path = test_config_path();
$values = require $path;
putenv("SNOWDAY_CONFIG=$path");
$admin = sd_pdo($values, 'migrate');

// Until the first migration makes these tables, borrow them for this run (PLAT-58's shape) and drop them after.
$borrowed = [];
foreach ([
    'app_kv' => 'k VARCHAR(48) CHARACTER SET ascii NOT NULL PRIMARY KEY, v MEDIUMTEXT NOT NULL, updated_at DATETIME NOT NULL',
    'rate_limits' => 'bucket VARBINARY(40) NOT NULL, window_start INT UNSIGNED NOT NULL, hits SMALLINT UNSIGNED NOT NULL DEFAULT 1, PRIMARY KEY (bucket, window_start)',
    'client_errors' => 'id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, build VARCHAR(16) CHARACTER SET ascii NOT NULL, sig BINARY(8) NOT NULL,
        message VARCHAR(300) NOT NULL, stack VARCHAR(1500) NULL, ua_family VARCHAR(40) NULL, seen INT UNSIGNED NOT NULL DEFAULT 1,
        first_at DATETIME NOT NULL, last_at DATETIME NOT NULL, UNIQUE KEY uq_client_errors (build, sig)',
] as $table => $columns) {
    if (!$admin->query("SHOW TABLES LIKE '$table'")->fetch()) {
        $borrowed[] = $table;
        $missing[$table] = "CREATE TABLE $table ($columns) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci";
    }
}
$site = test_server($path);
$api = "$site/api/v1";

if (in_array('app_kv', $borrowed, true)) {
    echo "- before the first migration\n";
    same([200, true], [($r = http('GET', "$api/health"))['status'], $r['json']['ok']], 'health works without the tables');
    same('off', http('GET', "$api/bootstrap")['json']['accounts_mode'] ?? null, 'bootstrap says accounts are off');
}
array_map($admin->exec(...), $missing ?? []);
$kept = $admin->query("SELECT * FROM app_kv WHERE k LIKE 'flag.%' OR k LIKE 'cron.%'")->fetchAll();
$clear = fn () => $admin->exec("DELETE FROM app_kv WHERE k LIKE 'flag.%' OR k LIKE 'cron.%'");
$clear();
register_shutdown_function(function () use ($admin, $borrowed, $kept, $clear): void {
    $clear();
    foreach ($kept as $row) {
        $admin->prepare('INSERT INTO app_kv (k, v, updated_at) VALUES (?, ?, ?)')->execute(array_values($row));
    }
    $admin->exec("DELETE FROM client_errors WHERE build IN ('contract-test', 'api-test')");
    $admin->exec("DELETE FROM rate_limits WHERE bucket LIKE 'client_error%'");
    foreach ($borrowed as $table) {
        $admin->exec("DROP TABLE $table");
    }
});

echo "- the contract\n";
$fits = function (mixed $got, mixed $want) use (&$fits): bool {
    if (is_array($want)) {
        return is_array($got) && !array_diff_key($want, $got) && !array_filter(array_keys($want), fn ($k) => !$fits($got[$k], $want[$k]));
    }
    if ($want[0] === '=') {
        return in_array($got, explode('|', substr($want, 1)), true);
    }
    return ($want[0] === '?' && $got === null) || get_debug_type($got) === ltrim($want, '?');
};
foreach (json_decode((string) file_get_contents(__DIR__ . '/contract.json'), true)['cases'] as $case) {
    $r = http($case['method'], $api . $case['path'], $case['body'] ?? null);
    $good = $r['status'] === $case['status']
        && (!isset($case['shape']) || $fits($r['json'], $case['shape']))
        && (!isset($case['code']) || ($r['json']['error']['code'] ?? '') === $case['code'] && is_string($r['json']['error']['message']))
        && (!isset($case['fields']) || array_keys($r['json']['error']['fields'] ?? []) === $case['fields'])
        && ($case['status'] !== 204 || $r['text'] === '');
    ok($good, "{$case['name']}: {$case['status']}", [$r['status'], $r['text']]);
}

echo "- headers\n";
foreach (['/health' => 200, '/nothing' => 404] as $at => $status) {
    $h = http('GET', $api . $at)['headers'];
    same('same-origin', $h['cross-origin-resource-policy'] ?? null, "$at may not be loaded by other sites");
    same(['no-store', 'nosniff', 'DENY', "default-src 'none'; frame-ancestors 'none'", 'application/json; charset=utf-8'],
        [$h['cache-control'], $h['x-content-type-options'], $h['x-frame-options'], $h['content-security-policy'], $h['content-type']], "$at ($status) carries them");
    ok(!isset($h['x-powered-by']) && !isset($h['set-cookie']) && !isset($h['access-control-allow-origin']), "$at shows no PHP version, cookie or cross-site permission");
}
$h = http('GET', "$site/teach/")['headers'];
ok(str_contains($h['content-security-policy'] ?? '', "frame-ancestors 'none'") && $h['x-frame-options'] === 'DENY', '/teach/ has a content policy');
same('text/javascript; charset=utf-8', http('GET', "$site/teach/js/main.js")['headers']['content-type'], '/teach/ scripts keep their type');
$r = http('HEAD', "$api/health");
same([200, ''], [$r['status'], $r['text']], 'HEAD works for uptime checkers');

echo "- bad requests\n";
$post = fn (string $body, array $h = []) => http('POST', "$api/client-errors", $body, $h);
foreach (['malformed JSON' => ['{"build": ', [], 400, 'bad_request'], 'a list' => ['[]', [], 400, 'bad_request'],
    'an oversized body' => ['{"message": "' . str_repeat('x', 20000) . '"}', [], 413, 'too_large'],
    'a huge body' => ['{"message": "' . str_repeat('x', 3_000_000) . '"}', [], 413, 'too_large'],
    'an oversized body of unknown length' => ['{"message": "' . str_repeat('x', 20000) . '"}', ['Transfer-Encoding: chunked'], 413, 'too_large'],
    'another site' => ['{}', ['Origin: https://evil.test'], 403, 'forbidden'],
    'another site with its own Host' => ['{}', ['Host: evil.test', 'Origin: http://evil.test'], 403, 'forbidden']] as $what => [$body, $head, $status, $code]) {
    $r = $post($body, $head);
    if ($what === 'an oversized body of unknown length' && $r['status'] === 0) {
        echo "skip  $what: PHP's own web server does not take chunked bodies\n";
        continue;
    }
    same([$status, $code], [$r['status'], $r['json']['error']['code'] ?? null], "$what: $status $code");
}

echo "- flags\n";
$flags = (new App(PrivateConfig::load(dirname(__DIR__), ''), new Router([]), new NoSessions()))->flags;
$boot = fn () => http('GET', "$api/bootstrap")['json'];
same(['off', true, 'device'], [($b = $boot())['accounts_mode'], $b['guest_play'], $b['flags']['wallet_authority']], 'defaults are today\'s game');
$flags->set('accounts_mode', 'optional');
$flags->set('neighborhoods', 'saved');
$flags->set('min_build', '2027.01.3');
same(['optional', 'saved', '2027.01.3'], [($b = $boot())['accounts_mode'], $b['flags']['neighborhoods'], $b['min_build']], 'a change shows at the next call');
try {
    $flags->set('accounts_mode', 'maybe');
    ok(false, 'an unknown value is refused');
} catch (InvalidArgumentException) {
    ok(true, 'an unknown value is refused');
}
$admin->exec("UPDATE app_kv SET v = 'junk' WHERE k = 'flag.accounts_mode'");
same('off', $boot()['accounts_mode'], 'a damaged row counts as the default');
$one = $flags->forClass('{"neighborhoods": "live", "answers_upload": true, "maintenance": "on", "mp_snowball": 5}');
same(['live', true, false, false], [$one['neighborhoods'], $one['answers_upload'], $one['maintenance'], $one['mp_snowball']], 'a class changes only what it may');
$flags->set('maintenance', 'on');
same([503, 'maintenance'], [($r = http('GET', "$api/bootstrap"))['status'], $r['json']['error']['code']], 'maintenance stops bootstrap');
same(200, http('GET', "$api/health")['status'], 'but not health');
$clear();

echo "- nightly jobs\n";
$cron = fn (string $job, int $ago) => $admin->exec("REPLACE INTO app_kv VALUES ('cron.$job', '" . (time() - $ago) . "', UTC_TIMESTAMP())");
$cron('nightly', 3600);
$cron('backup', 60);
$r = http('GET', "$api/health");
ok($r['status'] === 200 && abs($r['json']['cron_age_s'] - 3600) < 5, 'both jobs in the last hour: fine, and the older one\'s age', $r['json']);
$cron('backup', 27 * 3600);
$r = http('GET', "$api/health");
same([503, false, true, ['nightly' => 'ok', 'backup' => 'late']], [$r['status'], $r['json']['ok'], $r['json']['db'], $r['json']['jobs']], 'one of them 27 hours ago is not, and it says which');
$cron('backup', -7200);
same('late', http('GET', "$api/health")['json']['jobs']['backup'], 'a time in the future is no proof that it ran');
$clear();

echo "- crash reports\n";
$crash = ['build' => 'api-test', 'message' => 'Boom for kid@school.example.test', 'stack' => "Error: Boom\n at f (https://h.test/js/a.js:1:2)"];
foreach ([1, 2] as $_) {
    http('POST', "$api/client-errors", $crash);
}
$row = $admin->query("SELECT message, stack, seen FROM client_errors WHERE build = 'api-test'")->fetchAll();
same([['message' => 'Boom for [email]', 'stack' => "Error: Boom\n at f (a.js:1:2)", 'seen' => 2]], $row, 'two alike make one row, without the email');
$device = bin2hex(random_bytes(8));
$last = [];
for ($i = 1; $i <= 61; $i++) {
    $last = http('POST', "$api/client-errors", ['device' => $device] + $crash);
    if ($i === 60) {
        same(204, $last['status'], 'the 60th report of a device goes in');
    }
}
same([429, 'slow_down'], [$last['status'], $last['json']['error']['code']], 'the 61st does not');
ok($last['json']['error']['retry_after'] > 0 && $last['headers']['retry-after'] === (string) $last['json']['error']['retry_after'], 'and says how long to wait');
$admin->exec("DELETE FROM rate_limits WHERE bucket LIKE 'client_error_no:%'");
for ($i = 1; $i <= 201; $i++) {
    $last = http('POST', "$api/client-errors", $crash);
    if ($i === 200) {
        same(204, $last['status'], 'without a device id: the 200th report of a network goes in');
    }
}
same(429, $last['status'], 'and the 201st does not');
$raw = implode(' ', array_column($admin->query('SELECT bucket FROM rate_limits')->fetchAll(), 'bucket'));
ok(!str_contains($raw, '127.0.0.1') && !str_contains($raw, $device), 'the counters hold no address or device id');

echo "- who may call what (made-up sessions, the fake school)\n";
if (!$admin->query("SHOW TABLES LIKE 'enrollments'")->fetch() || !$admin->query("SELECT 1 FROM users WHERE google_sub = 'seed-owner'")->fetch()) {
    ok(false, 'the fake school is loaded (python3 server/dev.py seed)');
    finish();
}
$user = function (string $sub) use ($admin): array {
    $st = $admin->prepare('SELECT * FROM users WHERE google_sub = ?');
    $st->execute([$sub]);
    return $st->fetch();
};
$classOf = fn (array $u) => $admin->query("SELECT c.id, c.public_id FROM classes c JOIN class_staff s ON s.class_id = c.id
    WHERE s.user_id = {$u['id']} AND s.staff_role = 'owner' ORDER BY c.id LIMIT 1")->fetch();
$t1 = $user('seed-teacher-1');
$t2 = $user('seed-teacher-2');
$mine = $classOf($t1);
$theirs = $classOf($t2);
$pupil = fn (array $class) => $admin->query("SELECT u.* FROM users u JOIN enrollments e ON e.user_id = u.id WHERE e.class_id = {$class['id']} LIMIT 1")->fetch();
$kid = $pupil($mine);
$other = $pupil($theirs);
$as = fn (array $u, string $kind, string $approval = 'approved', bool $elevated = false) => new Caller($kind, 1, (int) $u['id'], $u['role'], $approval, $elevated);

$fine = fn () => Response::json(['fine' => true]);
$routes = [];
foreach (['none', 'pre', 'any', 'student', 'staff', 'staff+', 'owner', 'owner!'] as $access) {
    $routes[] = new Route('GET', '/t/' . rtrim($access, '+!') . (str_ends_with($access, '+') || str_ends_with($access, '!') ? '-more' : ''), $access, $fine);
}
foreach (['class' => 'GET', 'class:edit' => 'POST', 'class:owner' => 'DELETE'] as $access => $method) {
    $routes[] = new Route($method, '/teacher/classes/{cid}', $access, $fine);
}
$routes[] = new Route('GET', '/teacher/classes/{cid}/students/{sid}', 'class', fn ($call) => Response::json(['enrollment' => $call->student['enrollment']]));
$routes[] = new Route('GET', '/t/warning', 'none', fn () => Response::json([$undefined]));
$routes[] = new Route('GET', '/t/sql', 'none', fn ($call) => Response::json($call->app->db->all('SELEC secret_word')));
$ask = function (string $method, string $at, ?Caller $caller, bool $csrf = true) use ($routes): string {
    $sessions = new class ($caller, $csrf) implements Sessions {
        public function __construct(private ?Caller $caller, private bool $csrf)
        {
        }
        public function current(Request $request): ?Caller
        {
            return $this->caller;
        }
        public function csrfIsGood(Request $request, Caller $caller): bool
        {
            return $this->csrf;
        }
    };
    $app = new App(PrivateConfig::load(dirname(__DIR__), ''), new Router($routes), $sessions);
    $r = $app->handle(new Request($method, $at, ['Host' => 'localhost', 'Sec-Fetch-Site' => 'same-origin', 'Content-Type' => 'application/json'], [], '{}'));
    return $r->status . ' ' . (json_decode($r->body, true)['error']['code'] ?? '');
};
same('503 accounts_off', $ask('GET', '/t/any', null), 'while accounts are off every account call says so');
$flags->set('accounts_mode', 'optional');

$people = ['nobody' => null, 'half signed in' => new Caller('pre', 1, null), 'student' => $as($kid, 'student', 'none'),
    'waiting teacher' => $as($t1, 'staff', 'pending'), 'removed teacher' => $as($t1, 'staff', 'revoked'), 'teacher' => $as($t1, 'staff'),
    'owner' => $as($user('seed-owner'), 'owner'), 'owner, just signed in' => $as($user('seed-owner'), 'owner', 'approved', true)];
$Y = '200 ';
$in = '401 not_signed_in';
$no = '403 forbidden';
$again = '403 sign_in_again';
foreach ([
    //                nobody half  student waiting removed teacher owner fresh owner
    '/t/none' =>       [$Y,  $Y,  $Y,  $Y,  $Y,  $Y,  $Y,  $Y],
    '/t/pre' =>        [$in, $Y,  $in, $in, $in, $in, $in, $in],
    '/t/any' =>        [$in, $in, $Y,  $Y,  $Y,  $Y,  $Y,  $Y],
    '/t/student' =>    [$in, $in, $Y,  $no, $no, $no, $no, $no],
    '/t/staff' =>      [$in, $in, $no, $Y,  $Y,  $Y,  $Y,  $Y],
    '/t/staff-more' => [$in, $in, $no, $no, $no, $Y,  $Y,  $Y],
    '/t/owner' =>      [$in, $in, $no, $no, $no, $no, $Y,  $Y],
    '/t/owner-more' => [$in, $in, $no, $no, $no, $no, $again, $Y],
    "/teacher/classes/{$mine['public_id']}" => [$in, $in, $no, $no, $no, $Y, '404 not_found', '404 not_found'],
] as $at => $wants) {
    $got = array_map(fn ($who) => $ask('GET', $at, $who), array_values($people));
    same($wants, $got, preg_replace('~classes/.*~', 'classes/{mine}', $at) . ' for ' . count($people) . ' kinds of caller');
}
$teacher = $people['teacher'];
$guard = (new App(PrivateConfig::load(dirname(__DIR__), ''), new Router([]), new NoSessions()))->guard;
$row = $guard->classStaff($teacher, $mine['public_id']);
same(['id', 'public_id', 'owner_user_id', 'name', 'grade', 'tz', 'my_role'], array_keys($row), 'a handler gets only these columns of a class');
same(['id', 'public_id', 'display_name', 'enrollment'], array_keys($guard->studentInClass($kid['public_id'], $row)), 'and these of a student');
$c = "/teacher/classes/{$mine['public_id']}";
$x = "/teacher/classes/{$theirs['public_id']}";
same('404 not_found', $ask('GET', $x, $teacher), "another teacher's class looks as if it is not there");
same('404 not_found', $ask('GET', '/teacher/classes/nosuchclass1', $teacher), 'the same answer as a class that does not exist');
same('200 ', $ask('GET', "$c/students/{$kid['public_id']}", $teacher), 'own student');
same('404 not_found', $ask('GET', "$c/students/{$other['public_id']}", $teacher), 'a student of another class');
same('404 not_found', $ask('GET', "$x/students/{$other['public_id']}", $teacher), "another teacher's student");
same($no, $ask('POST', $c, $teacher, false), 'a change without the CSRF header');
$role = fn (string $r) => $admin->exec("UPDATE class_staff SET staff_role = '$r' WHERE class_id = {$mine['id']} AND user_id = {$t1['id']}");
try {
    $role('viewer');
    same(['200 ', $no, $no], [$ask('GET', $c, $teacher), $ask('POST', $c, $teacher), $ask('DELETE', $c, $teacher)], 'a viewer only looks');
    $role('coteacher');
    same(['200 ', '200 ', $no], [$ask('GET', $c, $teacher), $ask('POST', $c, $teacher), $ask('DELETE', $c, $teacher)], 'a co-teacher also edits');
} finally {
    $role('owner');
}
same('200 ', $ask('DELETE', $c, $teacher), 'the class owner does everything');

echo "- our own mistakes\n";
set_error_handler(fn ($l, $m, $f, $n) => throw new ErrorException($m, 0, $l, $f, $n));
same('500 server_error', $ask('GET', '/t/warning', null), 'a PHP warning');
restore_error_handler();
same('500 server_error', $ask('GET', '/t/sql', null), 'broken SQL');
$app = new App(PrivateConfig::load(dirname(__DIR__), ''), new Router($routes), new NoSessions());
foreach (['/t/warning', '/t/sql'] as $at) {
    set_error_handler(fn ($l, $m, $f, $n) => throw new ErrorException($m, 0, $l, $f, $n));      // as App::run() does
    $r = $app->handle(new Request('GET', $at));
    restore_error_handler();
    same(['{"error":{"code":"server_error","message":"Something went wrong. Try again in a moment."}}', 1, []],
        [$r->body, preg_match('/^[0-9a-f]{12}$/D', $r->headers['X-Request-Id'] ?? ''), array_values(array_diff(array_keys($r->headers), ['Content-Type', 'X-Request-Id']))],
        "$at: the reply is one plain sentence: no SQL, no path, no stack trace, no number in a header");
}
$log = (string) file_get_contents(dirname($path) . '/logs/api-' . gmdate('Y-m-d') . '.log');
ok(str_contains($log, '"sql_state":"42000"') && !str_contains($log, 'secret_word'), 'the log has the kind of error, not its text');
ok(str_contains($log, '"route":"GET /teacher/classes/{cid}"') && !str_contains($log, $mine['public_id']) && !str_contains($log, 'school.example') && !str_contains($log, '127.0.0.1'),
    'the log has the route, not ids, emails or addresses');
same('0600', substr(sprintf('%o', fileperms(dirname($path) . '/logs/api-' . gmdate('Y-m-d') . '.log')), -4), 'the log is private');

echo "- parts missing\n";
$odd = sys_get_temp_dir() . '/snowday-api-' . bin2hex(random_bytes(6));
mkdir($odd, 0700);
file_put_contents("$odd/config.php", '<?php return ' . var_export(['db' => ['dsn' => 'mysql:host=127.0.0.1;port=1;dbname=x'] + $values['db']] + $values, true) . ';');
$down = test_server("$odd/config.php");
same([503, ['ok' => false, 'db' => false, 'migration' => null, 'cron_age_s' => null, 'jobs' => null]],
    [($r = http('GET', "$down/api/v1/health"))['status'], $r['json']], 'database away: health is red in its usual shape');
same([503, 'maintenance'], [($r = http('GET', "$down/api/v1/bootstrap"))['status'], $r['json']['error']['code']], 'database away: bootstrap 503');
same(404, http('GET', "$down/api/v1/nothing")['status'], 'database away: an unknown address needs none');
$none = test_server("$odd/not-there.php");
$r = http('GET', "$none/api/v1/health");
same([503, 'maintenance', 'no-store'], [$r['status'], $r['json']['error']['code'], $r['headers']['cache-control']], 'no config: a plain 503');
ok(!str_contains($r['text'], 'config') && !str_contains($r['text'], '/'), 'that says nothing about why');
same(200, http('GET', "$none/")['status'], 'and the game page is still served');
file_put_contents("$odd/config.php", "\n\n<?php return " . var_export($values, true) . ';');
$r = http('GET', test_server("$odd/config.php") . '/api/v1/health');
same([200, true, 'application/json; charset=utf-8', 'no-store'], [$r['status'], $r['json']['ok'] ?? null, $r['headers']['content-type'], $r['headers']['cache-control'] ?? null],
    'an empty line above the config changes nothing');
file_put_contents("$odd/config.php", "\n<p>hello</p>");
$r = http('GET', test_server("$odd/config.php") . '/api/v1/health');
same([503, 'maintenance'], [$r['status'], $r['json']['error']['code'] ?? null], 'a config that is not one: 503');

foreach (['exit;', 'die("secret words");', 'echo "secret words"; ob_flush(); exit(0);'] as $end) {
    file_put_contents("$odd/config.php", "<?php $end");
    $r = http('GET', test_server("$odd/config.php") . '/api/v1/health');
    same([503, ''], [$r['status'], $r['text']], "a config that stops the program ($end): an empty 503");
}

echo "- the host's folders\n";
$root = dirname(__DIR__, 2);
$prod = '<?php return ' . var_export(['env' => 'production', 'origins' => ['https://game.example.test'], 'cookie' => ['secure' => true]] + $values, true) . ';';
$host = function (string $app) use ($odd, $root, $prod): array {
    static $n = 0;
    $top = "$odd/h" . ++$n;
    mkdir("$top/home/kid/domains/site/public_html", 0700, true);
    exec('cp -r ' . escapeshellarg("$root/api") . ' ' . escapeshellarg("$top/home/kid/domains/site/public_html/"));
    is_dir(dirname("$top/$app")) || mkdir(dirname("$top/$app"), 0700, true);
    exec('cp -r ' . escapeshellarg("$root/server") . ' ' . escapeshellarg("$top/$app"));
    mkdir(dirname("$top/$app") . '/snowday-private', 0700);
    file_put_contents(dirname("$top/$app") . '/snowday-private/config.php', $prod);
    file_put_contents("$top/router.php", '<?php require __DIR__ . "/home/kid/domains/site/public_html/api/index.php";');
    return ["$top/router.php", "$top/home/kid"];
};
$cron('nightly', 60);
$cron('backup', 60);                                 // on the real site health is green only when both ran
foreach (['home/kid/snowday-app' => 200, 'home/kid/domains/site/snowday-app' => 200, 'home/snowday-app' => 503, 'snowday-app' => 503] as $app => $want) {
    [$router, $home] = $host($app);
    $at = test_server("$home/none", $router, ['SNOWDAY_CONFIG' => '', 'HOME' => $home]);
    $r = http('GET', "$at/api/v1/health");
    same($want, $r['status'], "code in $app: " . ($want === 200 ? 'found' : 'outside the account, not used'));
    if ($want === 200) {
        $admin->exec("DELETE FROM app_kv WHERE k = 'cron.backup'");
        same([503, false, ['nightly' => 'ok', 'backup' => 'never']], [($h = http('GET', "$at/api/v1/health"))['status'], $h['json']['ok'], $h['json']['jobs']], 'on the real site a job that never ran is a fault, and it says which');
        $cron('backup', 60);
        ok(isset($r['headers']['strict-transport-security']), 'with https headers');
        same([403, 422], [http('POST', "$at/api/v1/client-errors", '{}')['status'], http('POST', "$at/api/v1/client-errors", '{}', ['Origin: https://game.example.test'])['status']],
            'only the listed site address may post, whatever the Host says');
    }
}
register_shutdown_function(static fn () => exec('rm -rf ' . escapeshellarg($odd)));

finish();

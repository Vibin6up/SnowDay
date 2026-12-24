<?php
/* Does /health tell the truth? The uptime checker looks at nothing else, so a health call that is always "ok" hides a nightly job that
   never ran and a backup that was never made. As the real site answers it (production), and as a local copy does.
   Usage: SNOWDAY_DEV_NAME=<name> php server/tests/gate/health_test.php */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

$d = new Desk();
$values = require "$d->folder/config.php";
mkdir("$d->folder/live", 0700);
file_put_contents("$d->folder/live/config.php", '<?php return ' . var_export(['env' => 'production', 'origins' => ['https://game.example.test'], 'cookie' => ['secure' => true]] + $values, true) . ';');
$d->insert('app_kv', ['k' => 'site.name', 'v' => 'game.example.test', 'updated_at' => gmdate('Y-m-d H:i:s')]);        // as the first migrate leaves it
$live = test_server("$d->folder/live/config.php") . '/api/v1/health';
$local = test_server("$d->folder/config.php") . '/api/v1/health';
/** A job that ran so long ago, by its timetable unless $hand; null = never */
$job = function (string $job, ?int $ago, bool $hand = false) use (&$set): void {
    $set("cron.$job", $ago);
    $set("timetable.$job", $hand ? null : $ago);
};
$set = function (string $k, ?int $ago) use ($d): void {
    $d->pdo->exec("DELETE FROM app_kv WHERE k = '$k'");
    $ago === null || $d->insert('app_kv', ['k' => $k, 'v' => (string) (time() - $ago), 'updated_at' => gmdate('Y-m-d H:i:s')]);
};
$ask = function (string $url): array {
    $r = http('GET', $url);
    return [$r['status'], $r['json']['ok'] ?? null, $r['json']['jobs']['nightly'] ?? null, $r['json']['jobs']['backup'] ?? null];
};
$hour = 3600;
$was = $d->pdo->query('SELECT version, applied_at FROM schema_migrations')->fetchAll(PDO::FETCH_KEY_PAIR);
$put = $d->pdo->prepare('UPDATE schema_migrations SET applied_at = ? WHERE version = ?');
$setUp = function (int $ago) use ($was, $put): void {
    foreach ($was as $version => $_) {
        $put->execute([gmdate('Y-m-d H:i:s', time() - $ago), $version]);
    }
};
register_shutdown_function(function () use ($was, $put): void {
    foreach ($was as $version => $at) {
        $put->execute([$at, $version]);
    }
});
$job('nightly', null);
$job('backup', null);
$setUp(60);
same([200, true, 'new', 'new'], $ask($live), 'a site set up a minute ago, whose jobs had no night yet: ok, and it says new');
$set('cron.backup', 27 * $hour);
same([503, false, 'new', 'late'], $ask($live), 'but a late job is late there too');
$setUp(27 * $hour);
foreach ([
    // nightly, backup: seconds ago, null = never                                       the real site
    'neither job ever ran' => [null, null, [503, false, 'never', 'never']],
    'no backup was ever made' => [$hour, null, [503, false, 'ok', 'never']],
    'the nightly job never ran' => [null, $hour, [503, false, 'never', 'ok']],
    'both ran an hour ago' => [$hour, $hour, [200, true, 'ok', 'ok']],
    '25 hours ago' => [25 * $hour, 25 * $hour, [200, true, 'ok', 'ok']],
    'the backup 27 hours ago' => [$hour, 27 * $hour, [503, false, 'ok', 'late']],
    'the nightly job 27 hours ago' => [27 * $hour, $hour, [503, false, 'late', 'ok']],
    'a time in the future' => [-2 * $hour, $hour, [503, false, 'late', 'ok']],
] as $what => [$nightly, $backup, $want]) {
    $job('nightly', $nightly);
    $job('backup', $backup);
    same($want, $ask($live), "$what: " . ($want[1] ? 'ok' : 'not ok, and it says which'));
}
foreach ([
    'the first evening: both by hand' => [[$hour, null], [$hour, null], [200, true, 'by_hand', 'by_hand']],
    'the next morning, the timetable ran one of them' => [[$hour, $hour], [12 * $hour, null], [200, true, 'ok', 'by_hand']],
    'by hand yesterday and never by the timetable: a day later it is red' => [[27 * $hour, null], [$hour, $hour], [503, false, 'late', 'ok']],
    'the timetable stopped two days ago, somebody ran it by hand today' => [[$hour, 48 * $hour], [$hour, $hour], [200, true, 'by_hand', 'ok']],
] as $what => [$nightly, $backup, $want]) {
    foreach (['nightly' => $nightly, 'backup' => $backup] as $name => [$any, $table]) {
        $set("cron.$name", $any);
        $set("timetable.$name", $table);
    }
    same($want, $ask($live), $what);
}
$job('nightly', $hour);
$job('backup', $hour);
$d->insert('app_kv', ['k' => 'nightly.stopped', 'v' => 'This computer says it is 2037', 'updated_at' => gmdate('Y-m-d H:i:s')]);
same([503, false, 'stopped', 'ok'], $ask($live), 'the nightly job did not believe the clock: not ok at once, not after a day');
$r = http('GET', $live);
ok(!str_contains($r['text'], '2037') && array_keys($r['json']) === ['ok', 'db', 'migration', 'cron_age_s', 'jobs'], 'and strangers do not read why', $r['text']);
$d->script('nightly.php');
same([200, true, 'ok', 'ok'], $ask($live), 'a good run ends that');
touch("$d->folder/live/RESTORE-NOT-FINISHED");
same([503, false, 'stopped', 'ok'], $ask($live), 'a restore that is not finished: red, and not only after a day');
unlink("$d->folder/live/RESTORE-NOT-FINISHED");
foreach (['sweep.due' => [503, false, 'sweep_due', 'ok'], 'migrate.open' => [503, false, 'ok', 'stopped']] as $k => $want) {
    $d->insert('app_kv', ['k' => $k, 'v' => 'x', 'updated_at' => gmdate('Y-m-d H:i:s')]);
    same($want, $ask($live), "$k: health says so");
    $d->pdo->exec("DELETE FROM app_kv WHERE k = '$k'");
}
[$code, $text] = $d->script('nightly.php', '--now=2037-01-01T07:15:00', '--db-now=same', '--up=hidden');
same([1, [503, false, 'stopped', 'ok']], [$code, $ask($live)], 'and a real run with a wrong clock begins it');
$set('nightly.stopped', null);
same($hour, 60 * intdiv(http('GET', $live)['json']['cron_age_s'] + 30, 60), 'cron_age_s is the age of the older one');
$set('cron.nightly', null);
$set('cron.backup', null);
same([200, true, 'never', 'never'], $ask($local), 'on a local copy nobody sets the jobs up, so "never" is fine there');
$set('cron.backup', 27 * $hour);
same([503, false, 'never', 'late'], $ask($local), 'but "late" is not');

// ---------- the other site's database: no call is answered, and nothing is written ----------
$job('nightly', $hour);
$job('backup', $hour);
$d->pdo->exec("UPDATE app_kv SET v = 'practice.example' WHERE k = 'site.name'");
$site = dirname($live, 3);
$before = $d->value('SELECT COUNT(*) FROM rate_limits') . '|' . $d->value('SELECT COUNT(*) FROM client_errors');
$post = fn (string $path, array $body): array => http('POST', "$site/api/v1$path", $body, ['Origin: https://game.example.test']);
same([[503, 'wrong_site'], [503, 'wrong_site'], [503, 'wrong_site'], [503, 'wrong_site'], [503, 'wrong_site']], array_map(fn (array $r): array => [$r['status'], $r['json']['error']['code'] ?? null],
    [http('GET', $live), http('GET', "$site/api/v1/bootstrap"), http('GET', "$site/api/v1/me"), $post('/auth/roster/names', ['code' => 'CCCCCC']), $post('/client-errors', ['build' => 'x', 'message' => 'y'])]),
    'a config with the database of the other site: health, the game, sign-in and reports of errors are all refused');
same($before, $d->value('SELECT COUNT(*) FROM rate_limits') . '|' . $d->value('SELECT COUNT(*) FROM client_errors'), 'and no row was written');
$log = (string) @file_get_contents("$d->folder/live/logs/php-error.log");
ok(str_contains($log, 'belongs to practice.example, but this config is for game.example.test') && !str_contains(http('GET', $live)['text'], 'practice'), 'the log on the host says why, the reply does not', substr($log, -300));
ok(substr_count($log, 'No call is answered') === 1, 'once, and not for every call', substr_count($log, 'No call is answered'));
$d->pdo->exec("DELETE FROM app_kv WHERE k = 'site.name'");
@unlink("$d->folder/live/logs/wrong-site");
same([503, 'wrong_site'], [($r = http('GET', $live))['status'], $r['json']['error']['code'] ?? null], 'a database in which no site is written: refused too');
ok(str_contains((string) @file_get_contents("$d->folder/live/logs/php-error.log"), 'has no site written in it'), 'and the log says which of the two it is');
$d->insert('app_kv', ['k' => 'site.name', 'v' => 'game.example.test', 'updated_at' => gmdate('Y-m-d H:i:s')]);
$d->pdo->exec("UPDATE app_kv SET v = 'game.example.test' WHERE k = 'site.name'");
same([200, true, 'ok', 'ok'], $ask($live), 'its own database: as always');
// One query for the flags and the name together: what a call costs with the check is what it cost without.
$count = fn (): int => (int) $d->pdo->query("SHOW GLOBAL STATUS LIKE 'Com_select'")->fetchAll()[0]['Value'];
$cost = function (string $url) use ($count): int {
    $a = $count();
    for ($i = 0; $i < 20; $i++) {
        http('GET', $url);
    }
    return $count() - $a;
};
same($cost(dirname($local, 1) . '/bootstrap'), $cost("$site/api/v1/bootstrap"), 'and the check costs /bootstrap no query (a local copy has no check)');
finish();

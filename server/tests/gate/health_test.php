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
$live = test_server("$d->folder/live/config.php") . '/api/v1/health';
$local = test_server("$d->folder/config.php") . '/api/v1/health';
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
$set('cron.nightly', null);
$set('cron.backup', null);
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
    $set('cron.nightly', $nightly);
    $set('cron.backup', $backup);
    same($want, $ask($live), "$what: " . ($want[1] ? 'ok' : 'not ok, and it says which'));
}
$set('cron.nightly', $hour);
$d->insert('app_kv', ['k' => 'nightly.stopped', 'v' => 'This computer says it is 2037', 'updated_at' => gmdate('Y-m-d H:i:s')]);
same([503, false, 'stopped', 'ok'], $ask($live), 'the nightly job did not believe the clock: not ok at once, not after a day');
$r = http('GET', $live);
ok(!str_contains($r['text'], '2037') && array_keys($r['json']) === ['ok', 'db', 'migration', 'cron_age_s', 'jobs'], 'and strangers do not read why', $r['text']);
$d->script('nightly.php');
same([200, true, 'ok', 'ok'], $ask($live), 'a good run ends that');
[$code, $text] = $d->script('nightly.php', '--now=2037-01-01T07:15:00', '--db-now=same', '--up=hidden');
same([1, [503, false, 'stopped', 'ok']], [$code, $ask($live)], 'and a real run with a wrong clock begins it');
$set('nightly.stopped', null);
same($hour, 60 * intdiv(http('GET', $live)['json']['cron_age_s'] + 30, 60), 'cron_age_s is the age of the older one');
$set('cron.nightly', null);
$set('cron.backup', null);
same([200, true, 'never', 'never'], $ask($local), 'on a local copy nobody sets the jobs up, so "never" is fine there');
$set('cron.backup', 27 * $hour);
same([503, false, 'never', 'late'], $ask($local), 'but "late" is not');
finish();

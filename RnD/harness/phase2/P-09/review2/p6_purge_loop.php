<?php
/* P-09 second review: the nightly clean-up running again and again while children sync (r3_concurrent.py in another
   shell). Old rows are planted first so that each run has something to delete. Prints what was removed and any error.
   Run on a private dev instance: SNOWDAY_DEV_NAME=<instance> SD_CLONE=<checkout> php p6_purge_loop.php <seconds> */
declare(strict_types=1);
require getenv('SD_CLONE') . '/server/tests/auth/helpers.php';
use SnowDay\Core\{App, NoSessions, PrivateConfig, Router};
use SnowDay\Sync\Retention;
$config = test_config_path(); putenv("SNOWDAY_CONFIG=$config");
$app = new App(PrivateConfig::load(getenv('SD_CLONE') . '/server', ''), new Router([]), new NoSessions());
$admin = sd_pdo(require $config, 'migrate');
$u = (int) $admin->query("SELECT id FROM users WHERE google_sub = 'seed-student-011'")->fetchColumn();
$admin->exec("INSERT IGNORE INTO sync_events (user_id, eid, result, received_at) SELECT $u, UNHEX(MD5(CONCAT('old', seq))), 'ok', DATE_SUB(UTC_TIMESTAMP(), INTERVAL 500 DAY) FROM seq_1_to_60000");
$end = microtime(true) + (float) ($argv[1] ?? 15); $runs = 0; $gone = 0; $errors = [];
while (microtime(true) < $end) {
    try { $r = Retention::purge($app->db, true); $gone += $r['sync_events']; $runs++; } catch (\Throwable $e) { $errors[get_class($e) . ':' . ($e->errorInfo[1] ?? '')] = ($errors[get_class($e) . ':' . ($e->errorInfo[1] ?? '')] ?? 0) + 1; }
}
$admin->exec("DELETE FROM app_kv WHERE k = 'sync.purged_at'");
echo "purge runs $runs, old ids removed $gone of 60000, errors " . json_encode($errors) . "\n";

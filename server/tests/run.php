<?php
/* Run every test: SNOWDAY_DEV_NAME=<name> php server/tests/run.php   (needs "python3 server/dev.py up" and "seed") */
declare(strict_types=1);

require __DIR__ . '/lib.php';
// Said here once, or it would show as a dozen unrelated failures. Data that other tests left in the copy does no harm.
$seeded = false;
try {
    $seeded = (bool) sd_pdo(require test_config_path(), 'migrate')->query("SELECT 1 FROM users WHERE google_sub = 'seed-owner'")->fetchColumn();
} catch (PDOException) {
    // no database, or no tables: the same advice
}
if (!$seeded) {
    fwrite(STDERR, "These tests need the fake school: python3 server/dev.py up, then python3 server/dev.py seed\n");
    exit(1);
}

// A copy that is used again: browser tests and people trying things leave lines about accounts that are gone, and the tests give those numbers out
// again. The night job's own sweep takes them away, so that every run begins like the first.
require_once __DIR__ . '/../bin/data/load.php';
$config = getenv('SNOWDAY_CONFIG');
putenv('SNOWDAY_CONFIG=' . test_config_path());
$left = SnowDay\Bin\ChildData::sweep(new SnowDay\Core\Db(SnowDay\Core\PrivateConfig::load(dirname(__DIR__), '')), false);
putenv($config === false ? 'SNOWDAY_CONFIG' : "SNOWDAY_CONFIG=$config");
$left && print('      (rows about accounts that are gone, from earlier runs, are taken away: ' . json_encode($left) . ")\n");

$bad = [];
foreach (glob(__DIR__ . '/{*,*/*}_test.php', GLOB_BRACE) ?: [] as $file) {
    $name = substr($file, strlen(__DIR__) + 1);
    echo "\n== $name\n";
    passthru(escapeshellarg(PHP_BINARY) . ' ' . escapeshellarg($file), $code);
    $code === 0 || $bad[] = $name;
}
echo "\n" . ($bad ? 'FAILED: ' . implode(', ', $bad) : 'every test file passed') . "\n";
exit($bad ? 1 : 0);

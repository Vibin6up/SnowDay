<?php
/* Run every test: SNOWDAY_DEV_NAME=<name> php server/tests/run.php   (needs "python3 server/dev.py up" and "seed") */
declare(strict_types=1);

$bad = [];
foreach (glob(__DIR__ . '/{*,*/*}_test.php', GLOB_BRACE) ?: [] as $file) {
    $name = substr($file, strlen(__DIR__) + 1);
    echo "\n== $name\n";
    passthru(escapeshellarg(PHP_BINARY) . ' ' . escapeshellarg($file), $code);
    $code === 0 || $bad[] = $name;
}
echo "\n" . ($bad ? 'FAILED: ' . implode(', ', $bad) : 'every test file passed') . "\n";
exit($bad ? 1 : 0);

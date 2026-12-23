<?php
/* Nightly: removes adults nobody approved within 30 days, with their stored address (src/Owner/WaitingCleanup.php).
   Usage: php server/bin/clean_waiting.php      exits 0 when it is done, 1 when something went wrong or time ran out
   Locally: SNOWDAY_CONFIG=~/.local/share/snowday-dev/<name>/config.php php server/bin/clean_waiting.php */
declare(strict_types=1);
require __DIR__ . '/common.php';
require __DIR__ . '/../src/autoload.php';

sd_cli(function (): void {
    $db = new SnowDay\Core\Db(SnowDay\Core\PrivateConfig::load(dirname(__DIR__), ''));
    $done = SnowDay\Owner\WaitingCleanup::run($db, time());
    echo "removed {$done['accounts']} waiting accounts and {$done['presets']} old presets\n";
    if (!$done['finished']) {
        throw new RuntimeException('Time ran out. The next run goes on from here.');
    }
});

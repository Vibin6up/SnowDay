<?php
/* Nightly: removes adults who signed up 30 days ago and were never approved, with their stored address, and requests to add a Google account that ran out (src/Owner/WaitingCleanup.php).
   Usage: php server/bin/clean_waiting.php      exits 0 when it is done, 1 when something went wrong or time ran out
   Locally: SNOWDAY_CONFIG=~/.local/share/snowday-dev/<name>/config.php php server/bin/clean_waiting.php */
declare(strict_types=1);
require __DIR__ . '/common.php';
require __DIR__ . '/../src/autoload.php';

sd_cli(function (): void {
    require_once __DIR__ . '/data/Deletions.php';
    $config = SnowDay\Core\PrivateConfig::load(dirname(__DIR__), '');
    SnowDay\Bin\Deletions::$folder = $config->dir;
    $db = new SnowDay\Core\Db($config);
    $done = SnowDay\Owner\WaitingCleanup::run($db, time());
    echo "removed {$done['accounts']} waiting accounts, kept {$done['skipped']} that are not for this job, removed {$done['presets']} old presets and {$done['links']} old requests to add Google\n";
    if (!$done['finished']) {
        throw new RuntimeException('Time ran out. The next run goes on from here.');
    }
});

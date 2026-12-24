<?php
/* Deletes what belongs to a child, a class or a grown-up who is not there any more, in every table, by data/map.php. The nightly job does the same;
   this is for right after "back" and "live" (sh switch.sh runs it). An ordinary deletion leaves nothing to find.
   Usage: php server/bin/sweep.php             do it
          php server/bin/sweep.php --dry-run   only count
          php server/bin/sweep.php --due       only note that it has to be done: /health is red until it was ("back" begins with this) */
declare(strict_types=1);
require __DIR__ . '/data/cli.php';

use SnowDay\Bin\ChildData;

sd_cli(function (): void {
    [$words, $on] = sd_args(['dry-run', 'due'], [], $usage = 'Usage: sweep.php [--dry-run | --due]');
    $words === [] || throw new RuntimeException($usage);
    [$config, $db] = sd_open();
    if (isset($on['due'])) {
        $db->run("INSERT INTO app_kv (k, v, updated_at) VALUES ('sweep.due', ?, UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE updated_at = UTC_TIMESTAMP()", [(string) time()]);
        return;
    }
    if (is_file("$config->dir/" . SD_RESTORE_OPEN)) {
        throw new RuntimeException('A backup is being put back, or that was broken off. Run restore.sh again until it says RESTORED.');
    }
    $found = ChildData::sweep($db, isset($on['dry-run']));
    foreach ($found as $table => $n) {
        echo "left behind in $table: $n" . (isset($on['dry-run']) ? '' : ', deleted now') . "\n";
    }
    isset($on['dry-run']) || $db->run("DELETE FROM app_kv WHERE k = 'sweep.due'");
    echo $found ? "Done.\n" : "Nothing was left behind of anybody who was deleted.\n";
});

<?php
/* Print the .htaccess for the dashboard folder, from the one list in src/Core/Headers.php. The release writes it:
     php server/bin/teach_htaccess.php [--relay=live.example.test] [--report-only] > <web root>/teach/.htaccess
   --relay is the live-play server, once there is one. --report-only logs what the content policy would block. */
declare(strict_types=1);
require __DIR__ . '/common.php';
require __DIR__ . '/../src/autoload.php';

sd_cli(function (): void {
    global $argv;
    $relay = '';
    $reportOnly = false;
    foreach (array_slice($argv, 1) as $arg) {
        if (str_starts_with($arg, '--relay=')) {
            $relay = substr($arg, 8);
        } elseif ($arg === '--report-only') {
            $reportOnly = true;
        } else {
            throw new RuntimeException("Unknown option $arg");
        }
    }
    echo "# Made by server/bin/teach_htaccess.php. Change server/src/Core/Headers.php, not this file.\nOptions -Indexes\n<IfModule mod_headers.c>\n";
    foreach (SnowDay\Core\Headers::teach($relay, true, $reportOnly) as $name => $value) {
        echo "  Header always set $name \"$value\"\n";
    }
    echo "</IfModule>\n";
});

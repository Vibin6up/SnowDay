<?php
/* bin/backup.sh for the host's cron form, whose kind "PHP" takes a PHP file and nothing else.
   Usage: php server/bin/backup.php */
declare(strict_types=1);
require __DIR__ . '/data/cli.php';

sd_logged('backup', function (): void {
    if (!function_exists('proc_open')) {
        throw new RuntimeException('This PHP may not start other programs. Use the cron kind "Custom" with: bash ' . __DIR__ . '/backup.sh');
    }
    $p = proc_open(['bash', __DIR__ . '/backup.sh'], [['file', '/dev/null', 'r'], ['pipe', 'w'], ['redirect', 1]], $pipes, null, ['SD_BY_HAND' => sd_by_hand() ? '1' : '0', 'PHP' => PHP_BINARY, 'PATH' => getenv('PATH') ?: '/usr/local/bin:/usr/bin:/bin'] + getenv());
    is_resource($p) || throw new RuntimeException('bash did not start');
    $last = '';
    while (($text = fgets($pipes[1])) !== false) {
        echo $text;
        $last = trim($text) === '' ? $last : trim($text);
    }
    $code = proc_close($p);
    $code === 0 || throw new RuntimeException("The backup failed (exit code $code): " . preg_replace('/^error: /', '', $last));
});

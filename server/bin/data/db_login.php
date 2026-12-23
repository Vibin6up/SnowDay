<?php
/* For backup.sh and restore.sh: writes the "migrate" user's login where only this account can read it, in the form the database's own
   programs take, and prints: the folder of the private config, the database's name, then local, staging or production. The password is never on a command line.
   Usage: php db_login.php <file to write>
          php db_login.php --ran=<job>     notes in the database that a job ended well, for /health */
declare(strict_types=1);
require __DIR__ . '/cli.php';

sd_cli(function (): void {
    global $argv;
    [$config, $db] = sd_open();
    if (preg_match('/^--ran=([a-z]{1,20})$/D', $argv[1] ?? '', $m)) {
        $db->run('INSERT INTO app_kv (k, v, updated_at) VALUES (?, ?, UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE v = ?, updated_at = UTC_TIMESTAMP()', ["cron.$m[1]", time(), time()]);
        return;
    }
    $dsn = [];
    foreach (explode(';', substr((string) $config->get('db', 'dsn'), strlen('mysql:'))) as $part) {
        [$k, $v] = explode('=', $part, 2) + [1 => ''];
        $dsn[$k] = $v;
    }
    $quote = fn (string $v): string => '"' . addcslashes($v, "\\\"") . '"';
    $lines = ['[client]'];
    foreach (['user', 'password'] as $option) {
        $lines[] = "$option=" . $quote($config->get('db', "migrate_$option"));
    }
    foreach (['host' => 'host', 'port' => 'port', 'unix_socket' => 'socket'] as $k => $option) {
        isset($dsn[$k]) && $lines[] = "$option=" . $quote($dsn[$k]);
    }
    umask(0077);
    file_put_contents($argv[1] ?? throw new RuntimeException('which file?'), implode("\n", $lines) . "\n") || throw new RuntimeException("cannot write $argv[1]");
    echo $config->dir . "\n" . $dsn['dbname'] . "\n" . $config->env . "\n";
});

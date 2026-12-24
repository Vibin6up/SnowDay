<?php
/* For backup.sh and restore.sh: writes the "migrate" user's login where only this account can read it, in the form the database's own
   programs take, and prints: the folder of the private config, the database's name, then local, staging or production, then the site's name (empty for a local copy). The password is never on a command line.
   Usage: php db_login.php <file to write>
          php db_login.php --ran=<job>     notes in the database that a job ended well, for /health
          php db_login.php --clock         exits 1 when this computer and its database do not agree on the time
          php db_login.php --rows=before|after <file>   for backup.sh: every table and how many rows it has. Exits 1 when a table is missing
                                           that the applied migrations made: then this is half a database and no backup of it is one
          php db_login.php --compare <before> <after> <in the dump>   exits 1 when the dump lacks a table or rows; prints "tables=44 rows=31000" */
declare(strict_types=1);
require __DIR__ . '/cli.php';

sd_cli(function (): void {
    global $argv;
    [$config, $db] = sd_open(true);          // a restore begins with an empty database
    if (preg_match('/^--ran=([a-z]{1,20})$/D', $argv[1] ?? '', $m)) {
        foreach (sd_by_hand() ? ['cron'] : ['cron', 'timetable'] as $who) {
            $db->run('INSERT INTO app_kv (k, v, updated_at) VALUES (?, ?, UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE v = ?, updated_at = UTC_TIMESTAMP()', ["$who.$m[1]", time(), time()]);
        }
        return;
    }
    if (($argv[1] ?? '') === '--clock') {
        $c = SnowDay\Bin\Nightly::readClocks($db);
        abs($c['php'] - $c['db']) <= 600 || throw new RuntimeException('This computer says it is ' . gmdate('Y-m-d H:i', $c['php']) . ' UTC, but its database says ' . gmdate('Y-m-d H:i', $c['db']) . ' UTC.');
        return;
    }
    if (preg_match('/^--rows=(before|after)$/D', $argv[1] ?? '', $m)) {
        $have = array_column($db->all("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' ORDER BY 1"), 't');
        if ($m[1] === 'before' && !getenv('SD_ALLOW_INCOMPLETE')) {
            // migrate.php notes the file it is working on, and forgets it when that went well.
            $half = in_array('app_kv', $have, true) ? $db->one("SELECT v FROM app_kv WHERE k = 'migrate.open'")['v'] ?? null : null;
            $half === null || throw new RuntimeException("The database step $half failed half way, so this is no whole database. Put the backup from before it back: docs/RELEASE.md, part 4.");
            in_array('schema_migrations', $have, true) || throw new RuntimeException('This is not a complete database: the list of its versions is missing.');
            $made = [];
            $newest = basename((string) max(glob(__DIR__ . '/../../migrations/*.sql') ?: ['']));
            foreach ($db->all('SELECT name FROM schema_migrations ORDER BY version') as $done) {
                if ($done['name'] > $newest) {
                    // After "back" the older release makes the backups of a database that a newer one has changed. A backup is still wanted.
                    fwrite(STDERR, "NOTE  the database was changed by a newer release ({$done['name']}). This older one keeps all of it, but cannot check that change.\n");
                    continue;
                }
                $sql = (string) @file_get_contents(__DIR__ . '/../../migrations/' . $done['name']);
                $sql !== '' || throw new RuntimeException("The file of the applied change {$done['name']} is missing here, so nobody can say whether the database is complete.");
                preg_match_all('/^CREATE TABLE (?:IF NOT EXISTS )?`?(\w+)/m', $sql, $t);
                preg_match_all('/^DROP TABLE (?:IF EXISTS )?`?(\w+)/m', $sql, $gone);
                $made = array_diff([...$made, ...$t[1]], $gone[1]);
            }
            $missing = array_diff($made, $have);
            $made && !$missing || throw new RuntimeException('This is not a complete database. Missing: ' . (implode(', ', $missing) ?: 'every table'));
        }
        $lines = array_map(fn (string $t): string => "$t " . $db->one("SELECT COUNT(*) AS n FROM `$t`")['n'], $have);
        file_put_contents($argv[2], implode("\n", $lines) . "\n") || throw new RuntimeException("cannot write $argv[2]");
        return;
    }
    if (($argv[1] ?? '') === '--compare') {
        $read = function (string $file): array {
            $out = [];
            foreach (file($file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
                [$table, $n] = explode(' ', $line);
                $out[$table] = (int) $n;
            }
            return $out;
        };
        [$a, $b, $dump] = array_map($read, array_slice($argv, 2, 3));
        foreach ($a as $table => $n) {
            isset($dump[$table]) || throw new RuntimeException("The table $table is not in the dump.");
            // Children may play meanwhile: a few rows more or less than before and after are fine.
            $slack = max(20, intdiv(max($n, $b[$table] ?? 0), 100));
            $low = min($n, $b[$table] ?? 0) - $slack;
            $high = max($n, $b[$table] ?? 0) + $slack;
            ($dump[$table] >= $low && $dump[$table] <= $high) || throw new RuntimeException("The table $table has $n rows, but {$dump[$table]} are in the dump.");
        }
        echo 'tables=' . count($dump) . ' rows=' . array_sum($dump) . "\n";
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
    echo $config->dir . "\n" . $dsn['dbname'] . "\n" . $config->env . "\n" . sd_site(['env' => $config->env, 'origins' => $config->origins]) . "\n";
});

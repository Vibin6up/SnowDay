<?php
/* Apply server/migrations/NNNN_name.sql in order, once each.
   Usage: php server/bin/migrate.php [--status]
   Files are never edited after they are merged: a changed file stops the run. MySQL cannot undo table changes, so a
   file that fails half way is not recorded and needs a person to look (locally: python3 server/dev.py reset). */
declare(strict_types=1);
require __DIR__ . '/common.php';

sd_cli(function (): void {
    global $argv;
    $pdo = sd_pdo(sd_config(), 'migrate');
    // One deploy at a time. The lock goes when the connection closes.
    if ((int) $pdo->query("SELECT GET_LOCK('snowday_migrate', 30)")->fetchColumn() !== 1) {
        throw new RuntimeException('Another migration is running.');
    }
    $pdo->exec('CREATE TABLE IF NOT EXISTS schema_migrations (
        version    CHAR(4) CHARACTER SET ascii NOT NULL,
        name       VARCHAR(120) CHARACTER SET ascii NOT NULL,
        sha256     CHAR(64) CHARACTER SET ascii NOT NULL,
        applied_at DATETIME NOT NULL,
        PRIMARY KEY (version)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci');
    $done = $pdo->query('SELECT version, sha256 FROM schema_migrations')->fetchAll(PDO::FETCH_KEY_PAIR);

    $seen = [];
    $ran = 0;
    $files = glob(__DIR__ . '/../migrations/*.sql') ?: [];
    sort($files);
    foreach ($files as $file) {
        $name = basename($file);
        if (!preg_match('/^(\d{4})_[a-z0-9_]+\.sql$/', $name, $m)) {
            throw new RuntimeException("$name: name migrations like 0002_add_gifts.sql");
        }
        $version = $m[1];
        if (isset($seen[$version])) {
            throw new RuntimeException("$name and {$seen[$version]} have the same number.");
        }
        $seen[$version] = $name;
        $sha = hash_file('sha256', $file);
        if (isset($done[$version])) {
            if ($done[$version] !== $sha) {
                throw new RuntimeException("$name changed after it was applied. Put the change in a new migration.");
            }
            continue;
        }
        if (in_array('--status', $argv, true)) {
            echo "waiting: $name\n";
            continue;
        }
        try {
            sd_run_sql_file($pdo, $file);
        } catch (PDOException $e) {
            throw new RuntimeException("$name failed part way: " . $e->getMessage());
        }
        $pdo->prepare('INSERT INTO schema_migrations (version, name, sha256, applied_at) VALUES (?, ?, ?, UTC_TIMESTAMP())')
            ->execute([$version, $name, $sha]);
        echo "applied: $name\n";
        $ran++;
    }
    echo count($files) . " migration file(s), $ran applied now\n";
});

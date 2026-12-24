<?php
/* Apply server/migrations/NNNN_name.sql in order, once each.
   Usage: php server/bin/migrate.php             do it
          php server/bin/migrate.php --status    only say which files are waiting; changes nothing
          php server/bin/migrate.php --site-moved-from=<old address>    the site got a new address: the database takes the new name
   The first run writes the name of the site into the database, so that no other site can use it by mistake (common.php).
   Files are never edited after they are merged: a changed file stops the run. MySQL cannot undo table changes, so a
   file that fails half way is not recorded and needs a person to look (locally: python3 server/dev.py reset). */
declare(strict_types=1);
require __DIR__ . '/common.php';

sd_cli(function (): void {
    global $argv;
    $config = sd_config();
    $status = in_array('--status', $argv, true);
    $moved = null;
    foreach (array_slice($argv, 1) as $arg) {
        if (preg_match('/^--site-moved-from=(.+)$/D', $arg, $m)) {
            $moved = $m[1];
        } elseif ($arg !== '--status') {
            throw new RuntimeException("Unknown option $arg");
        }
    }
    $pdo = sd_pdo($config, 'migrate');
    $site = sd_site($config);
    if ($moved !== null && !$status && $site !== '' && sd_database_site($pdo) === $moved) {
        $pdo->prepare("UPDATE app_kv SET v = ?, updated_at = UTC_TIMESTAMP() WHERE k = 'site.name'")->execute([$site]);
        echo "This database belonged to $moved. It belongs to $site now.\n";
    }
    sd_own_database($pdo, $site);
    // One deploy at a time. The lock goes when the connection closes.
    if ((int) $pdo->query("SELECT GET_LOCK('snowday_migrate', 30)")->fetchColumn() !== 1) {
        throw new RuntimeException('Another migration is running.');
    }
    $status || $pdo->exec('CREATE TABLE IF NOT EXISTS schema_migrations (
        version    CHAR(4) CHARACTER SET ascii NOT NULL,
        name       VARCHAR(120) CHARACTER SET ascii NOT NULL,
        sha256     CHAR(64) CHARACTER SET ascii NOT NULL,
        applied_at DATETIME NOT NULL,
        PRIMARY KEY (version)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci');
    try {
        $done = $pdo->query('SELECT version, sha256 FROM schema_migrations')->fetchAll(PDO::FETCH_KEY_PAIR);
    } catch (PDOException $e) {
        $done = $status && $e->getCode() === '42S02' ? [] : throw $e;
    }

    $table = $pdo->query("SELECT 1 FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'app_kv'")->fetchColumn() !== false;
    $open = $table ? $pdo->query("SELECT v FROM app_kv WHERE k = 'migrate.open'")->fetchColumn() : false;
    $stop = "\nSTOP HERE. Do not make this release live, and do not try again. A release that is live already keeps working."
        . "\nWhat to do now: docs/RELEASE.md, part 4, \"The database step failed\".";
    if ($open !== false) {
        if ($status) {
            echo "failed: $open\n";
            return;
        }
        throw new RuntimeException("$open failed part way before, and the database is still as it was left then. Nothing was changed now.$stop");
    }
    if ($status && $site !== '' && $table && sd_database_site($pdo) === null) {
        echo "waiting: the name of this site, which is not written in the database yet\n";
    }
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
        if ($status) {
            echo "waiting: $name\n";
            continue;
        }
        // Noted while it works, so that a half-changed database is known as one: no backup of it, and no second try.
        $table = $table || $pdo->query("SELECT 1 FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'app_kv'")->fetchColumn() !== false;
        $table && $pdo->prepare("INSERT INTO app_kv (k, v, updated_at) VALUES ('migrate.open', ?, UTC_TIMESTAMP())")->execute([$name]);
        try {
            sd_run_sql_file($pdo, $file);
        } catch (PDOException $e) {
            throw new RuntimeException("$name failed part way: " . $e->getMessage()
                . $stop);
        }
        $pdo->prepare('INSERT INTO schema_migrations (version, name, sha256, applied_at) VALUES (?, ?, ?, UTC_TIMESTAMP())')
            ->execute([$version, $name, $sha]);
        $table && $pdo->exec("DELETE FROM app_kv WHERE k = 'migrate.open'");
        echo "applied: $name\n";
        $ran++;
    }
    if (!$status && $site !== '' && sd_database_site($pdo) === null) {
        $pdo->prepare("INSERT INTO app_kv (k, v, updated_at) VALUES ('site.name', ?, UTC_TIMESTAMP())")->execute([$site]);
        echo 'The database ' . $pdo->query('SELECT DATABASE()')->fetchColumn() . " belongs to $site from now on.\n";
    }
    echo count($files) . " migration file(s), $ran applied now\n";
});

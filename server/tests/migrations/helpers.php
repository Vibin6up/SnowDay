<?php
/* Shared by the two schema tests in this folder. They are plain scripts that print ok / FAIL lines and exit 1 on a
   failure, like the other tests, and need nothing from server/src. */
declare(strict_types=1);

require_once __DIR__ . '/../../bin/common.php';

const MT_MIGRATIONS = __DIR__ . '/../../migrations';

$GLOBALS['mt_bad'] = 0;

function mt_ok(bool $good, string $what, mixed $got = null): void
{
    $GLOBALS['mt_bad'] += (int) !$good;
    echo ($good ? 'ok    ' : 'FAIL  ') . $what . ($good || $got === null ? '' : '   got: ' . json_encode($got)) . "\n";
}

function mt_same(mixed $want, mixed $got, string $what): void
{
    mt_ok($want == $got, $what, $got);
}

function mt_finish(): never
{
    echo $GLOBALS['mt_bad'] ? "\n{$GLOBALS['mt_bad']} FAILED\n" : "\nall good\n";
    exit($GLOBALS['mt_bad'] ? 1 : 0);
}

/** Every migration file, in order, as one text. */
function mt_migrations(): string
{
    $files = glob(MT_MIGRATIONS . '/*.sql') ?: [];
    sort($files);
    return implode("\n", array_map('file_get_contents', $files));
}

/** The database's own words when it refuses $work, or "" when it let it through. */
function mt_refused(callable $work): string
{
    try {
        $work();
        return '';
    } catch (PDOException $e) {
        return $e->getMessage();
    }
}

/** The local copy's database, as the user who may change tables. Never anything but a config that says "local". */
function mt_server_db(): PDO
{
    $path = getenv('SNOWDAY_CONFIG')
        ?: getenv('HOME') . '/.local/share/snowday-dev/' . (getenv('SNOWDAY_DEV_NAME') ?: 'default') . '/config.php';
    if (!is_file($path) || ($config = require $path)['env'] !== 'local') {
        fwrite(STDERR, "This test needs a local copy: python3 server/dev.py up, then seed\n");
        exit(1);
    }
    $pdo = sd_pdo($config, 'migrate');
    // The same strictness the API asks for (server/src/Core/Db.php), so the test sees what the server will see.
    $pdo->exec("SET sql_mode = 'STRICT_TRANS_TABLES,ONLY_FULL_GROUP_BY,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION'");
    return $pdo;
}

/** @return array<string, array{sql: string, mysql_only: bool}> the named queries of queries.txt */
function mt_queries(): array
{
    $out = [];
    $name = null;
    foreach (file(__DIR__ . '/queries.txt', FILE_IGNORE_NEW_LINES) as $line) {
        if (preg_match('/^-- name: (\w+)$/', $line, $m)) {
            $name = $m[1];
            $out[$name] = ['sql' => '', 'mysql_only' => false];
        } elseif (str_starts_with($line, '-- ----')) {
            $name = null;
        } elseif ($name !== null && $line === '-- engine: mysql') {
            $out[$name]['mysql_only'] = true;
        } elseif ($name !== null && !str_starts_with($line, '--')) {
            $out[$name]['sql'] .= $line . "\n";
        }
    }
    return array_map(fn ($q) => ['sql' => rtrim(trim($q['sql']), ';')] + $q, $out);
}

/** Run one named query. A SELECT gives its rows; anything else gives how many rows it touched. */
function mt_run(PDO $pdo, string $name, array $values = [], string $before = ''): array|int
{
    static $all = null;
    $all ??= mt_queries();
    $st = $pdo->prepare($before . $all[$name]['sql']);
    $st->execute($values);
    return $st->columnCount() ? $st->fetchAll(PDO::FETCH_ASSOC) : $st->rowCount();
}

/** The ```sql blocks under one "## heading" of server/SCHEMA.md, as one text. */
function mt_doc_sql(string $heading): string
{
    $doc = (string) file_get_contents(__DIR__ . '/../../SCHEMA.md');
    if (!preg_match('/^## ' . preg_quote($heading, '/') . '.*?$(.*?)(?=^## |\z)/ms', $doc, $m)) {
        throw new RuntimeException("SCHEMA.md has no section \"$heading\"");
    }
    preg_match_all('/```sql\n(.*?)```/s', $m[1], $blocks);
    return implode("\n", $blocks[1]);
}

/**
 * The migration's CREATE TABLE statements in SQLite's dialect, for the offline edition (D61). The rules are the whole
 * list of what differs, and they work because the migration keeps one column, key or constraint per line.
 * @return list<string> statements, tables first and their indexes after
 */
function mt_to_sqlite(string $mysql): array
{
    $mysql = preg_replace('/--[^\n]*/', '', $mysql);
    // A check that a later file replaced: the table is made with the new one.
    preg_match_all('/ALTER TABLE (\w+) DROP CONSTRAINT (\w+), ADD (CONSTRAINT \w+ CHECK \(.*\));/', $mysql, $m, PREG_SET_ORDER);
    $newer = [];
    foreach ($m as [, $table, $old, $check]) {
        $newer[$table][$old] = $check;
    }
    preg_match_all('/CREATE TABLE (\w+) \((.*?)\n\) ENGINE=InnoDB[^;]*;/s', $mysql, $tables, PREG_SET_ORDER);
    $out = $after = [];
    foreach ($tables as [, $table, $body]) {
        $lines = [];
        $auto = preg_match('/^\s*(\w+)\s.*AUTO_INCREMENT/m', $body, $m) ? $m[1] : null;
        foreach (explode("\n", $body) as $line) {
            $line = rtrim(trim($line), ',');
            if ($line === '') {
                continue;
            }
            if (preg_match('/^(UNIQUE )?KEY (\w+) (\(.*\))$/', $line, $m)) {
                $after[] = 'CREATE ' . $m[1] . "INDEX $m[2] ON $table $m[3]";
            } elseif (str_starts_with($line, 'PRIMARY KEY')) {
                $auto === null && $lines[] = $line;              // the counting column carries its own PRIMARY KEY
            } elseif (str_starts_with($line, 'CONSTRAINT')) {
                $line = $newer[$table][explode(' ', $line)[1]] ?? $line;
                // Foreign keys and checks read the same, but for the one date function a check may use: Sunday.
                $lines[] = preg_replace('/DAYOFWEEK\((\w+)\) = 1/', "strftime('%w', $1) = '0'", $line);
            } else {
                [$name, $rest] = explode(' ', preg_replace('/\s+/', ' ', $line), 2);
                $rest = preg_replace('/ CHARACTER SET \w+ COLLATE \w+/', '', $rest);
                if ($name === $auto) {
                    $lines[] = "$name INTEGER PRIMARY KEY AUTOINCREMENT";
                    continue;
                }
                $made = str_contains($rest, 'GENERATED ALWAYS');
                $rest = preg_replace_callback(
                    '/^(?:(ENUM)\((.*?)\)|(JSON)|((?:TINY|SMALL|MEDIUM|BIG)?INT(?:\(\d+\))?( UNSIGNED)?)|((?:VAR)?BINARY\(\d+\))|(?:VAR)?CHAR\(\d+\)|MEDIUMTEXT|DATETIME|DATE)/',
                    fn ($t) => match (true) {
                        ($t[1] ?? '') !== '' => "TEXT CHECK ($name IN ($t[2]))",
                        ($t[3] ?? '') !== '' => "TEXT CHECK ($name IS NULL OR json_valid($name))",
                        ($t[4] ?? '') !== '' => 'INTEGER' . (($t[5] ?? '') !== '' && !$made ? " CHECK ($name >= 0)" : ''),
                        ($t[6] ?? '') !== '' => 'BLOB',
                        default => 'TEXT',
                    },
                    $rest,
                    1,
                    $count
                );
                if ($count !== 1) {
                    throw new RuntimeException("$table.$name: a column type the local database has no rule for");
                }
                $lines[] = "$name $rest";
            }
        }
        $out[] = "CREATE TABLE $table (\n  " . implode(",\n  ", $lines) . "\n)";
    }
    // The other change to a table there is so far: an index added later.
    preg_match_all('/ALTER TABLE (\w+) ADD (UNIQUE )?KEY (\w+) (\([^)]*\));/', $mysql, $keys, PREG_SET_ORDER);
    foreach ($keys as [, $table, $unique, $name, $columns]) {
        $after[] = "CREATE {$unique}INDEX $name ON $table $columns";
    }
    return array_merge($out, $after);
}

<?php
/* Shared by the scripts that touch children's data: options, the config, "say what will happen, then --yes". */
declare(strict_types=1);
require_once __DIR__ . '/../common.php';
require_once __DIR__ . '/../../src/autoload.php';
require_once __DIR__ . '/load.php';

use SnowDay\Bin\Deletions;
use SnowDay\Core\{Db, PrivateConfig};

/**
 * Splits the command line. An option nobody knows stops everything: a mistyped --dry-run must not delete.
 * @param list<string> $flags options without a value @param list<string> $named options with one
 * @return array{list<string>, array<string,string|bool>}
 */
function sd_args(array $flags, array $named, string $usage): array
{
    $words = $on = [];
    foreach (array_slice($GLOBALS['argv'], 1) as $arg) {
        if (!str_starts_with($arg, '--')) {
            $words[] = $arg;
            continue;
        }
        [$name, $value] = explode('=', substr($arg, 2), 2) + [1 => null];
        if ($value === null && in_array($name, $flags, true)) {
            $on[$name] = true;
        } elseif ($value !== null && $value !== '' && in_array($name, $named, true)) {
            $on[$name] = $value;
        } else {
            throw new RuntimeException("Unknown option $arg\n$usage");
        }
    }
    return [$words, $on];
}

/** @return array{PrivateConfig, Db} the API's own database user is enough: rows only. $newToo: also a database in which no site is written yet */
function sd_open(bool $newToo = false): array
{
    $config = PrivateConfig::load(dirname(__DIR__, 2), '');
    Deletions::$folder = $config->dir;
    $db = new Db($config);
    $config->env === 'local' || sd_own_database($db->pdo(), sd_site(['env' => $config->env, 'origins' => $config->origins]), $newToo);
    return [$config, $db];
}

/** True when the script may act. Without --yes it only told the plan. */
function sd_may_act(array $on): bool
{
    if (isset($on['yes']) && !isset($on['dry-run'])) {
        return true;
    }
    echo "\nNothing was done" . (isset($on['dry-run']) ? ' (--dry-run).' : '. Add --yes to do it.') . "\n";
    return false;
}

/** Lies beside the private config while a restore is not finished: restore.sh makes it before it touches anything. */
const SD_RESTORE_OPEN = 'RESTORE-NOT-FINISHED';

/**
 * What the clocks say. Only on a local copy a test may move them: --now= this computer's, --db-now= the database's (or "same"), --up= the
 * seconds the machine has been running ("hidden": the host does not say).
 */
function sd_clocks(PrivateConfig $config, array $on, Db $db): array
{
    $clock = SnowDay\Bin\Nightly::readClocks($db);
    if (array_intersect_key($on, ['now' => 1, 'db-now' => 1, 'up' => 1]) && $config->env !== 'local') {
        throw new RuntimeException('--now, --db-now and --up are only for a local copy.');
    }
    $read = fn (string $text): int => strtotime("$text UTC") ?: throw new RuntimeException('A time looks like 2027-08-01T03:00:00.');
    if (isset($on['now'])) {
        $clock['php'] = $read($on['now']);
    }
    if (isset($on['db-now'])) {
        $clock['db'] = $on['db-now'] === 'same' ? $clock['php'] : $read($on['db-now']);
    }
    if (isset($on['up'])) {
        $clock = ['up' => $on['up'] === 'hidden' ? null : (int) $on['up'], 'boot' => $on['up'] === 'hidden' ? null : 'test'] + $clock;
    }
    return $clock;
}

/** A new file that only this user can read, in "exports" beside the private config or in --out. Never where the web or the repository could show it. */
function sd_export_file(PrivateConfig $config, array $on, string $name, string $text): string
{
    $dir = (string) ($on['out'] ?? "$config->dir/exports");
    if (!is_dir($dir) && !@mkdir($dir, 0700, true)) {
        throw new RuntimeException("Cannot make the folder $dir");
    }
    $dir = (string) realpath($dir);
    for ($up = $dir; $up !== dirname($up); $up = dirname($up)) {
        if (basename($up) === 'public_html' || file_exists("$up/.git")) {
            throw new RuntimeException("$dir is where the web or the public repository could show it. Choose another --out.");
        }
    }
    $file = "$dir/$name";
    $old = umask(0077);
    try {
        $h = @fopen($file, 'x') ?: throw new RuntimeException("Cannot make $file (is it there already?)");
        if (fwrite($h, $text) !== strlen($text) || !fclose($h)) {
            throw new RuntimeException("Could not write all of $file");
        }
    } finally {
        umask($old);
    }
    return $file;
}

/**
 * For the host's cron, which has no way to say where the output goes: everything printed also lands in logs/<name>-<day>.log beside
 * the private config, for 30 days. An error too, whatever it was.
 */
function sd_logged(string $name, callable $main): never
{
    sd_cli(function () use ($name, $main): void {
        global $argv;
        $dir = PrivateConfig::load(dirname(__DIR__, 2), '')->dir . '/logs';
        is_dir($dir) || @mkdir($dir, 0700, true) || is_dir($dir) || throw new RuntimeException("Cannot make the folder $dir");
        $file = "$dir/$name-" . gmdate('Y-m-d') . '.log';
        $write = function (string $text) use ($file): void {
            $old = umask(0077);
            @file_put_contents($file, $text, FILE_APPEND | LOCK_EX);
            umask($old);
        };
        $write('--- ' . gmdate('Y-m-d H:i:s') . ' UTC ' . implode(' ', array_slice($argv, 1)) . "\n");
        ob_start(function (string $text) use ($write): string {
            $write($text);
            return $text;
        }, 1);
        try {
            $main();
            foreach (glob("$dir/$name-*.log") ?: [] as $old) {        // only after a good run: with a wrong clock every log looks old
                filemtime($old) < time() - 30 * 86400 && @unlink($old);
            }
        } catch (Throwable $e) {
            $write('error: ' . $e->getMessage() . "\n");
            throw $e;
        } finally {
            ob_end_flush();
        }
    });
}

/** The note that a request was carried out: numbers and no names (legal/retention.html). */
function sd_note_request(Db $db, string $kind, string $type, int $id, int $now): void
{
    $at = gmdate('Y-m-d H:i:s', $now);
    $db->run("INSERT INTO data_requests (kind, target_type, target_id, status, created_at, done_at) VALUES (?, ?, ?, 'done', ?, ?)", [$kind, $type, $id, $at, $at]);
}

function sd_json(array $data): string
{
    return json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE | JSON_THROW_ON_ERROR) . "\n";
}

/** @param array<string,int> $counts */
function sd_print_counts(array $counts): void
{
    foreach ($counts as $table => $n) {
        printf("  %-28s %6d\n", $table, $n);
    }
}

/** @param list<string> $files exports that went with the child or the class */
function sd_print_removed(array $files): void
{
    foreach (array_unique($files) as $file) {
        echo "removed the export $file\n";
    }
}

/** Throws when the database holds a table nobody has described: then no script can promise to delete everything. */
function sd_refuse_unmapped(Db $db): void
{
    $bad = SnowDay\Bin\ChildData::unmapped($db->pdo());
    if ($bad) {
        throw new RuntimeException("The database holds something this script does not know, so it cannot promise to delete everything:\n  " . implode("\n  ", $bad));
    }
}

/** What still names this child, or an empty list. */
function sd_left(Db $db, int $id, string $publicId): array
{
    return [...array_map(fn ($t) => "table $t", array_keys(array_diff_key(SnowDay\Bin\ChildData::count($db, $id), ['audit_log' => 1, 'data_requests' => 1, 'parent_agreements' => 1]))),
        ...SnowDay\Bin\ChildData::leftovers($db->pdo(), $id, [$publicId])];
}

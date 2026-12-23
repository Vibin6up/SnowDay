<?php
/* Shared by the scripts that touch children's data: options, the config, "say what will happen, then --yes". */
declare(strict_types=1);
require_once __DIR__ . '/../common.php';
require_once __DIR__ . '/../../src/autoload.php';
foreach (['Deletions', 'ClassData', 'ChildData', 'Nightly'] as $sd_file) {
    require_once __DIR__ . "/$sd_file.php";
}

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

/** @return array{PrivateConfig, Db} the API's own database user is enough: rows only */
function sd_open(): array
{
    $config = PrivateConfig::load(dirname(__DIR__, 2), '');
    Deletions::$folder = $config->dir;
    return [$config, new Db($config)];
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

/** Tests move the clock with --now=; anywhere else the time is the time. */
function sd_now(PrivateConfig $config, array $on): int
{
    if (!isset($on['now'])) {
        return time();
    }
    if ($config->env !== 'local') {
        throw new RuntimeException('--now is only for a local copy.');
    }
    return strtotime($on['now'] . ' UTC') ?: throw new RuntimeException('--now looks like 2027-08-01T03:00:00.');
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

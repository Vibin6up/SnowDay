<?php
/* The nightly housekeeping, one line in the host's cron (see RUNBOOK.md):
     php server/bin/nightly.php              do it
     php server/bin/nightly.php --dry-run    only count what is due
   Safe to run twice, also at the same time. One step that fails does not stop the others; the exit code is then 1.
   What it did is kept in app_kv under "nightly.runs" (the last 30 runs, newest first) for the owner's page:
     [{"at": unix seconds, "ms": 812, "ok": true, "steps": {"old answers": {"ok": true, "answers": 120}, ...}}]
   and "cron.nightly" gets the time only when all went well, so /health turns red after 26 hours without a good run. */
declare(strict_types=1);
require __DIR__ . '/data/cli.php';

use SnowDay\Bin\Nightly;
use SnowDay\Core\Db;

const SD_KEEP_RUNS = 30;

sd_cli(function (): void {
    [$words, $on] = sd_args(['dry-run'], ['now', 'seconds'], 'Usage: nightly.php [--dry-run]');
    $words === [] || throw new RuntimeException('Usage: nightly.php [--dry-run]');
    [$config, $db] = sd_open();
    $now = sd_now($config, $on);
    $dry = isset($on['dry-run']);
    $start = microtime(true);
    // The lock goes when the connection closes, so a run that crashed locks nobody out.
    if ((int) $db->one("SELECT GET_LOCK('snowday_nightly', 0) AS y")['y'] !== 1) {
        echo "Another nightly run is still working. Nothing to do.\n";
        return;
    }
    $seconds = (float) ($on['seconds'] ?? 300);
    $steps = [];
    foreach (Nightly::steps() as $name => $method) {
        try {
            // A connection of its own for each: one that broke does not take the rest along.
            $did = ['ok' => true] + (new Nightly($config, new Db($config), $now, $dry, $seconds))->$method();
        } catch (Throwable $e) {
            // The message of a database error can quote a row; the kind and the place are enough.
            $did = ['ok' => false, 'error' => $e instanceof RuntimeException && !$e instanceof PDOException ? $e->getMessage()
                : implode(' ', SnowDay\Core\Log::describe($e))];
        }
        $steps[$name] = $did;
        $say = implode(', ', array_map(fn ($k, $v) => str_replace('_', ' ', $k) . " $v", array_keys(array_diff_key($did, ['ok' => 1, 'error' => 1])), array_diff_key($did, ['ok' => 1, 'error' => 1])));
        printf("%-5s %-28s %s\n", $did['ok'] ? 'ok' : 'FAIL', $name, $did['ok'] ? $say : $did['error']);
    }
    $failed = array_keys(array_filter($steps, fn ($s) => !$s['ok']));
    if (($steps['coin check']['wallets_that_do_not_add_up'] ?? 0) > 0) {
        echo "NOTE  some wallets are not the sum of their coin history. Nothing was changed; tell the developer.\n";
    }
    if ($dry) {
        echo "Nothing was done (--dry-run).\n";
    } else {
        $put = function (string $k, string $v) use ($db, $now): void {
            $at = gmdate('Y-m-d H:i:s', $now);
            $db->run('INSERT INTO app_kv (k, v, updated_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE v = ?, updated_at = ?', [$k, $v, $at, $v, $at]);
        };
        $runs = json_decode($db->one("SELECT v FROM app_kv WHERE k = 'nightly.runs'")['v'] ?? '[]', true) ?: [];
        array_unshift($runs, ['at' => $now, 'ms' => (int) round(1000 * (microtime(true) - $start)), 'ok' => !$failed, 'steps' => $steps]);
        $put('nightly.runs', json_encode(array_slice($runs, 0, SD_KEEP_RUNS), JSON_THROW_ON_ERROR | JSON_INVALID_UTF8_SUBSTITUTE));
        $failed || $put('cron.nightly', (string) $now);
    }
    if ($failed) {
        throw new RuntimeException('These steps failed: ' . implode(', ', $failed));
    }
});

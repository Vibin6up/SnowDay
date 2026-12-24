<?php
/* The nightly housekeeping, one line in the host's cron (see RUNBOOK.md):
     php server/bin/nightly.php              do it
     php server/bin/nightly.php --dry-run    only count what is due
     php server/bin/nightly.php --accept-clock-jump    after a pause of more than 36 hours or a restore: the clock is right, go on
   It removes nothing and exits with 1 when it does not believe the clock (Nightly::clock() says when), and after a restore that was not
   finished. Such a run changes "nightly.stopped" and the list of runs and nothing else, so the next one is measured against the
   same good time, however many follow each other. /health is red at once, until a run goes well.
   Safe to run twice, also at the same time. One step that fails does not stop the others; the exit code is then 1.
   In app_kv: "nightly.runs", the last 30 runs for the owner's page, newest first:
     [{"at": unix seconds, "ms": 812, "ok": true, "steps": {"old answers": {"ok": true, "answers": 120}, ...}}, {"at": ..., "ok": false, "stopped": "why"}]
   "nightly.good": the clocks of the last run that was believed, also when one of its steps failed: a broken step proves nothing about the clock.
   "cron.nightly": the time, only when all went well; /health turns red after 26 hours without. */
declare(strict_types=1);
require __DIR__ . '/data/cli.php';

use SnowDay\Bin\Nightly;
use SnowDay\Core\Db;

const SD_KEEP_RUNS = 30;

sd_logged('nightly', function (): void {
    [$words, $on] = sd_args(['dry-run', 'accept-clock-jump'], ['now', 'db-now', 'up', 'seconds'], 'Usage: nightly.php [--dry-run]');
    $words === [] || throw new RuntimeException('Usage: nightly.php [--dry-run]');
    [$config, $db] = sd_open();
    // Half a database has no place to note anything in.
    if (is_file("$config->dir/" . SD_RESTORE_OPEN) && $db->one("SELECT 1 AS y FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'app_kv'") === null) {
        throw new RuntimeException('STOPPED. A backup is being put back, or that was broken off. Run restore.sh again until it says RESTORED.');
    }
    $dry = isset($on['dry-run']);
    $start = microtime(true);
    // The lock goes when the connection closes, so a run that crashed locks nobody out.
    if ((int) $db->one("SELECT GET_LOCK('snowday_nightly', 0) AS y")['y'] !== 1) {
        echo "Another nightly run is still working. Nothing to do.\n";
        return;
    }
    $kv = fn (string $k): ?string => $db->one('SELECT v FROM app_kv WHERE k = ?', [$k])['v'] ?? null;
    $clock = sd_clocks($config, $on, $db);
    $put = function (string $k, string $v) use ($db): void {
        $db->run('INSERT INTO app_kv (k, v, updated_at) VALUES (?, ?, UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE v = VALUES(v), updated_at = VALUES(updated_at)', [$k, $v]);
    };
    $note = function (array $run) use ($kv, $put, $clock): void {
        $runs = json_decode($kv('nightly.runs') ?? '[]', true) ?: [];
        array_unshift($runs, ['at' => $clock['db']] + $run);
        $put('nightly.runs', json_encode(array_slice($runs, 0, SD_KEEP_RUNS), JSON_THROW_ON_ERROR | JSON_INVALID_UTF8_SUBSTITUTE));
    };
    $accept = isset($on['accept-clock-jump']);
    [$time, $wrong] = Nightly::clock($clock, json_decode($kv('nightly.good') ?? 'null', true), Nightly::newest($db), $accept);
    $why = '';
    if (is_file("$config->dir/" . SD_RESTORE_OPEN)) {
        $why = 'A backup is being put back, or that was broken off. Run restore.sh again until it says RESTORED.';
    } elseif ($wrong !== '') {
        $why = "$wrong\nNothing was removed, because with a wrong clock everything would look old." . (str_contains($wrong, 'no option helps') ? ''
            : " Type: date\nIf the date is right (the job had been off, or a backup was put back), run it once by hand:\n  php " . __FILE__ . ' --accept-clock-jump');
    }
    if ($why !== '') {
        if (!$dry) {
            $put('nightly.stopped', $why);              // /health reads that it is there, and never shows what it says
            $note(['ok' => false, 'stopped' => $why]);
        }
        throw new RuntimeException("STOPPED. $why");
    }
    if ($time < $clock['db'] - 3600) {
        echo 'NOTE  Working as if it were ' . gmdate('Y-m-d H:i', $time) . " UTC: so much time has surely passed, the clock alone is no proof.\n";
    }
    $seconds = (float) ($on['seconds'] ?? 300);
    $steps = [];
    foreach (Nightly::steps() as $name => $method) {
        try {
            // A connection of its own for each: one that broke does not take the rest along.
            $did = ['ok' => true] + (new Nightly($config, new Db($config), $time, $dry, $seconds, $accept))->$method();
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
        // The time it worked with, never a later one, and never that of a clock that was not believed.
        $put('nightly.good', json_encode(Nightly::note($clock, $time)));
        $db->run("DELETE FROM app_kv WHERE k = 'nightly.stopped'");
        $note(['ms' => (int) round(1000 * (microtime(true) - $start)), 'ok' => !$failed, 'steps' => $steps]);
        $failed || $put('cron.nightly', (string) $clock['db']);
        $failed || sd_by_hand() || $put('timetable.nightly', (string) $clock['db']);
    }
    if ($failed) {
        throw new RuntimeException('These steps failed: ' . implode(', ', $failed));
    }
});

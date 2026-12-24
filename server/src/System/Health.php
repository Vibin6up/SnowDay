<?php
declare(strict_types=1);

namespace SnowDay\System;

use SnowDay\Core\{App, Call, Db, Response};

/** For the uptime checker and the deploy: is the database there, which migration, do both nightly jobs run? */
final class Health
{
    private const CRON_LATE_S = 26 * 3600;

    /** A site that was set up less than a night ago is well although no job has run: "new". After that it is "never", and red. */
    private const NEW_S = 26 * 3600;

    /** Each writes "cron.<job>" = unix seconds when it ended well, and "timetable.<job>" too unless a person ran it: bin/nightly.php and
     *  bin/backup.sh. Both are wanted, and both from the timetable: a run by hand proves nothing about the next night. */
    private const JOBS = ['nightly', 'backup'];

    public static function get(Call $call): Response
    {
        $db = $call->app->db;
        try {
            $db->pdo();
            $migration = self::value($db, 'SELECT MAX(version) AS x FROM schema_migrations');
            $found = self::jobs($call->app);
        } catch (\PDOException $e) {
            error_log('Snow Day health: database error ' . $e->getCode());
            return Response::json(['ok' => false, 'db' => false, 'migration' => null, 'cron_age_s' => null, 'jobs' => null], 503);
        }
        $jobs = array_map(fn (array $j): string => $j['state'], $found);
        $ages = array_map(fn (array $j): ?int => $j['at'] === null ? null : max(0, time() - $j['at']), $found);
        // Nobody sets up a nightly job on a developer's computer. Anywhere else one that never ran is a fault after the first night.
        // "by_hand" is fine for the day of that run; the sheets ask for "ok".
        $fine = $call->app->config->env === 'local' ? ['ok', 'never'] : ['ok', 'new', 'by_hand'];
        $ok = !array_diff($jobs, $fine);
        return Response::json(['ok' => $ok, 'db' => true, 'migration' => $migration, 'cron_age_s' => in_array(null, $ages, true) ? null : max($ages), 'jobs' => $jobs], $ok ? 200 : 503);
    }

    /** Also for the owner's page. @return array<string, array{state: string, at: ?int}> at: unix seconds of the last run that went well */
    public static function jobs(App $app): array
    {
        $db = $app->db;
        $since = self::value($db, 'SELECT TIMESTAMPDIFF(SECOND, MIN(applied_at), UTC_TIMESTAMP()) AS x FROM schema_migrations');
        $new = $since !== null && $since >= 0 && $since <= self::NEW_S;
        $fresh = fn (?string $at): bool => $at !== null && time() - (int) $at <= self::CRON_LATE_S && time() - (int) $at >= -3600;       // a time in the future is no proof
        $local = $app->config->env === 'local';
        $due = self::value($db, "SELECT 1 AS x FROM app_kv WHERE k = 'sweep.due'") !== null;
        $half = self::value($db, "SELECT 1 AS x FROM app_kv WHERE k = 'migrate.open'") !== null;
        $stopped = is_file($app->config->dir . '/RESTORE-NOT-FINISHED') || self::value($db, "SELECT 1 AS x FROM app_kv WHERE k = 'nightly.stopped'") !== null;      // it did not believe the clock, or a restore is open
        $out = [];
        foreach (self::JOBS as $job) {
            $at = self::value($db, "SELECT v AS x FROM app_kv WHERE k = 'cron.$job'");
            $byTable = self::value($db, "SELECT v AS x FROM app_kv WHERE k = 'timetable.$job'");
            $out[$job] = ['state' => match (true) {
                $stopped && $job === 'nightly' => 'stopped',
                $due && $job === 'nightly' => 'sweep_due',              // after "back": bin/sweep.php has not run yet
                $half && $job === 'backup' => 'stopped',                // a database step failed half way: no backup is made until that is mended
                $at === null => $new && !$local ? 'new' : 'never',
                !$fresh($at) => 'late',
                $local || $fresh($byTable) => 'ok',
                default => 'by_hand',
            }, 'at' => $at === null ? null : (int) $at];
        }
        return $out;
    }

    /** One value; null when there is none, or its table has not been made yet. */
    private static function value(Db $db, string $sql): mixed
    {
        try {
            return $db->one($sql)['x'] ?? null;
        } catch (\PDOException $e) {
            return Db::isMissingTable($e) ? null : throw $e;
        }
    }
}

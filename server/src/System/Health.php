<?php
declare(strict_types=1);

namespace SnowDay\System;

use SnowDay\Core\{Call, Db, Response};

/** For the uptime checker and the deploy: is the database there, which migration, do both nightly jobs run? */
final class Health
{
    private const CRON_LATE_S = 26 * 3600;

    /** Each writes "cron.<job>" = unix seconds when it ended well: bin/nightly.php and bin/backup.sh. Both are wanted. */
    private const JOBS = ['nightly', 'backup'];

    public static function get(Call $call): Response
    {
        $db = $call->app->db;
        try {
            $db->pdo();
            $migration = self::value($db, 'SELECT MAX(version) AS x FROM schema_migrations');
            $found = self::jobs($db);
        } catch (\PDOException $e) {
            error_log('Snow Day health: database error ' . $e->getCode());
            return Response::json(['ok' => false, 'db' => false, 'migration' => null, 'cron_age_s' => null, 'jobs' => null], 503);
        }
        $jobs = array_map(fn (array $j): string => $j['state'], $found);
        $ages = array_map(fn (array $j): ?int => $j['at'] === null ? null : max(0, time() - $j['at']), $found);
        // Nobody sets up a nightly job on a developer's computer. Anywhere else one that never ran is a fault, from the first minute.
        $fine = $call->app->config->env === 'local' ? ['ok', 'never'] : ['ok'];
        $ok = !array_diff($jobs, $fine);
        return Response::json(['ok' => $ok, 'db' => true, 'migration' => $migration, 'cron_age_s' => in_array(null, $ages, true) ? null : max($ages), 'jobs' => $jobs], $ok ? 200 : 503);
    }

    /** Also for the owner's page. @return array<string, array{state: string, at: ?int}> at: unix seconds of the last run that went well */
    public static function jobs(Db $db): array
    {
        $out = [];
        $stopped = self::value($db, "SELECT 1 AS x FROM app_kv WHERE k = 'nightly.stopped'") !== null;      // it did not believe the clock, or a restore is open
        foreach (self::JOBS as $job) {
            $at = self::value($db, "SELECT v AS x FROM app_kv WHERE k = 'cron.$job'");
            $age = $at === null ? null : time() - (int) $at;
            $out[$job] = ['state' => match (true) {
                $stopped && $job === 'nightly' => 'stopped',
                $age === null => 'never',
                $age > self::CRON_LATE_S || $age < -3600 => 'late',        // a time in the future is no proof either
                default => 'ok',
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

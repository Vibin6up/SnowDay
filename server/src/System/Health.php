<?php
declare(strict_types=1);

namespace SnowDay\System;

use SnowDay\Core\{Call, Db, Response};

/** For the uptime checker and the deploy: is the database there, which migration, do both nightly jobs run? */
final class Health
{
    private const CRON_LATE_S = 26 * 3600;

    /** A site that was set up less than a night ago is well although no job has run: "new". After that it is "never", and red. */
    private const NEW_S = 26 * 3600;

    /** Each writes "cron.<job>" = unix seconds when it ended well: bin/nightly.php and bin/backup.sh. Both are wanted. */
    private const JOBS = ['nightly', 'backup'];

    public static function get(Call $call): Response
    {
        $db = $call->app->db;
        $jobs = array_fill_keys(self::JOBS, null);
        try {
            $db->pdo();
            $migration = self::value($db, 'SELECT MAX(version) AS x FROM schema_migrations');
            foreach (self::JOBS as $job) {
                $jobs[$job] = self::value($db, "SELECT v AS x FROM app_kv WHERE k = 'cron.$job'");
            }
        } catch (\PDOException $e) {
            error_log('Snow Day health: database error ' . $e->getCode());
            return Response::json(['ok' => false, 'db' => false, 'migration' => null, 'cron_age_s' => null, 'jobs' => null], 503);
        }
        $since = self::value($db, 'SELECT TIMESTAMPDIFF(SECOND, MIN(applied_at), UTC_TIMESTAMP()) AS x FROM schema_migrations');
        $new = $since !== null && $since >= 0 && $since <= self::NEW_S;
        $ages = [];
        $stopped = self::value($db, "SELECT 1 AS x FROM app_kv WHERE k = 'nightly.stopped'") !== null;      // it did not believe the clock, or a restore is open
        foreach ($jobs as $job => $at) {
            $age = $at === null ? null : time() - (int) $at;
            $ages[$job] = $age === null ? null : max(0, $age);
            $jobs[$job] = match (true) {
                $stopped && $job === 'nightly' => 'stopped',
                $age === null => $new && $call->app->config->env !== 'local' ? 'new' : 'never',
                $age > self::CRON_LATE_S || $age < -3600 => 'late',        // a time in the future is no proof either
                default => 'ok',
            };
        }
        // Nobody sets up a nightly job on a developer's computer. Anywhere else one that never ran is a fault after the first night.
        $fine = $call->app->config->env === 'local' ? ['ok', 'never'] : ['ok', 'new'];
        $ok = !array_diff($jobs, $fine);
        return Response::json(['ok' => $ok, 'db' => true, 'migration' => $migration, 'cron_age_s' => in_array(null, $ages, true) ? null : max($ages), 'jobs' => $jobs], $ok ? 200 : 503);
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

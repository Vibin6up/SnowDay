<?php
declare(strict_types=1);

namespace SnowDay\System;

use SnowDay\Core\{Call, Db, Response};

/** For the uptime checker and the deploy: is the database there, which migration, are the nightly jobs running? */
final class Health
{
    private const CRON_LATE_S = 26 * 3600;

    public static function get(Call $call): Response
    {
        $db = $call->app->db;
        try {
            $db->pdo();
            $migration = self::value($db, 'SELECT MAX(version) AS x FROM schema_migrations');
            // Each job writes "cron.<job>" = unix seconds when it finishes. The one that is furthest behind counts.
            $oldest = self::value($db, "SELECT MIN(CAST(v AS UNSIGNED)) AS x FROM app_kv WHERE k LIKE 'cron.%'");
        } catch (\PDOException $e) {
            error_log('Snow Day health: database error ' . $e->getCode());
            return Response::json(['ok' => false, 'db' => false, 'migration' => null, 'cron_age_s' => null], 503);
        }
        $age = $oldest === null ? null : max(0, time() - (int) $oldest);
        $ok = $age === null || $age <= self::CRON_LATE_S;
        return Response::json(['ok' => $ok, 'db' => true, 'migration' => $migration, 'cron_age_s' => $age], $ok ? 200 : 503);
    }

    /** One value; null when its table has not been made yet. */
    private static function value(Db $db, string $sql): mixed
    {
        try {
            return $db->one($sql)['x'];
        } catch (\PDOException $e) {
            return Db::isMissingTable($e) ? null : throw $e;
        }
    }
}

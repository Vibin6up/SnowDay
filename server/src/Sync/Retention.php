<?php
declare(strict_types=1);

namespace SnowDay\Sync;

use SnowDay\Core\Db;

/**
 * For the nightly job (P-15): the sync's own rows that have done their work.
 *
 * The list of seen event ids (sync_events) is what keeps an old event from counting a second time, so it is kept far
 * longer than anything else: 400 days. A row is 16 bytes of id and a verdict. Flagged events with their payloads, the
 * once-only keys of a day and the daily counters go after 90 days, like raw answers (D34).
 *
 * The clock is the database's own, never the caller's: a web server whose clock is a year ahead must not be able to
 * empty the list. And the database's clock is not believed blindly either. Each run notes its time; a run that finds
 * the clock more than 36 hours past the last one, or behind it, deletes nothing until a person has looked and calls it
 * with $override. The very first run only notes the time.
 *
 * A held clean-up must not stay silent. Every run that was not held writes "cron.sync_purge" (GET /health calls the
 * site unwell when a job has not run for 26 hours), and a held one writes a line to the error log and "sync.purge_held".
 */
final class Retention
{
    public const KEEP_IDS_DAYS = 400;
    public const KEEP_DAYS = 90;
    public const MAX_STEP_S = 36 * 3600;
    public const MARK = 'sync.purged_at';       // app_kv: unix seconds of the last run, by the database's clock
    public const RAN = 'cron.sync_purge';       // app_kv: the same, for GET /health
    public const HELD = 'sync.purge_held';      // app_kv: unix seconds since when the clean-up is held; gone when it runs again

    /**
     * @return array<string,int|string> rows removed per table; call it again while a number is 5000. With 'held' =>
     *         why, nothing was removed.
     */
    public static function purge(Db $db, bool $override = false): array
    {
        $now = (int) $db->one('SELECT UNIX_TIMESTAMP(UTC_TIMESTAMP()) AS t')['t'];
        $last = $db->one('SELECT v FROM app_kv WHERE k = ?', [self::MARK])['v'] ?? null;
        $none = ['sync_events' => 0, 'sync_flags' => 0, 'once_claims' => 0, 'sync_days' => 0];
        if (!$override) {
            if ($last === null) {
                self::note($db, $now);
                return $none + ['held' => 'first_run'];
            }
            if ($now < (int) $last || $now - (int) $last > self::MAX_STEP_S) {
                // The mark stays: every later run is held too, until somebody looks. /health turns unwell 26 hours after the last good run.
                $db->run('INSERT INTO app_kv (k, v, updated_at) VALUES (?, ?, UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE k = k', [self::HELD, (string) $now]);
                error_log('Snow Day sync: the nightly clean-up of the sync is HELD: the database clock is ' . ($now - (int) $last) . ' seconds from the last run. '
                    . 'Nothing is removed until a person has looked and runs Retention::purge with the override.');
                return $none + ['held' => 'clock_jumped'];
            }
        }
        $ids = gmdate('Y-m-d H:i:s', $now - self::KEEP_IDS_DAYS * 86400);
        $rest = gmdate('Y-m-d H:i:s', $now - self::KEEP_DAYS * 86400);
        $gone = [
            'sync_events' => $db->run('DELETE FROM sync_events WHERE received_at < ? LIMIT 5000', [$ids]),
            'sync_flags' => $db->run('DELETE FROM sync_flags WHERE received_at < ? LIMIT 5000', [$rest]),
            'once_claims' => $db->run('DELETE FROM once_claims WHERE forever = 0 AND local_day < ? LIMIT 5000', [substr($rest, 0, 10)]),
            'sync_days' => $db->run('DELETE FROM sync_days WHERE day < ? LIMIT 5000', [substr($rest, 0, 10)]),
        ];
        self::note($db, $now);
        return $gone;
    }

    /** Why the clean-up is held, for a status page: null when it is not. @return array{since:int}|null */
    public static function held(Db $db): ?array
    {
        $since = $db->one('SELECT v FROM app_kv WHERE k = ?', [self::HELD])['v'] ?? null;
        return $since === null ? null : ['since' => (int) $since];
    }

    private static function note(Db $db, int $now): void
    {
        $db->run('INSERT INTO app_kv (k, v, updated_at) VALUES (?, ?, UTC_TIMESTAMP()), (?, ?, UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE v = VALUES(v), updated_at = VALUES(updated_at)',
            [self::MARK, (string) $now, self::RAN, (string) $now]);
        $db->run('DELETE FROM app_kv WHERE k = ?', [self::HELD]);
    }
}

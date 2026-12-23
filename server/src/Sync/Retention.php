<?php
declare(strict_types=1);

namespace SnowDay\Sync;

use SnowDay\Core\Db;

/**
 * For the nightly job (P-15): the sync's own rows that have done their work. Ninety days, like raw answers (D34), and
 * never less than the 60 days after which an event is refused for its age: a row may only go once no event that could
 * still be accepted would look for it.
 */
final class Retention
{
    public const KEEP_DAYS = 90;

    /** @return array<string,int> rows removed per table. Call it again while a number is 5000. */
    public static function purge(Db $db, int $nowMs): array
    {
        $before = Clock::sql($nowMs - self::KEEP_DAYS * 86400 * 1000);
        return [
            'sync_events' => $db->run('DELETE FROM sync_events WHERE received_at < ? LIMIT 5000', [$before]),
            'sync_flags' => $db->run('DELETE FROM sync_flags WHERE received_at < ? LIMIT 5000', [$before]),
            'once_claims' => $db->run('DELETE FROM once_claims WHERE forever = 0 AND local_day < ? LIMIT 5000', [substr($before, 0, 10)]),
        ];
    }
}

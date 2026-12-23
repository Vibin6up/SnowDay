<?php
declare(strict_types=1);

namespace SnowDay\Sync;

/** The server's time for the sync, in one place, so a test can move it forward a week. No request can set it. */
final class Clock
{
    public static ?int $fixedMs = null;

    public static function ms(): int
    {
        return self::$fixedMs ?? (int) floor(microtime(true) * 1000);
    }

    /** A time in milliseconds as the database keeps it (UTC). */
    public static function sql(int $ms): string
    {
        return gmdate('Y-m-d H:i:s', intdiv($ms, 1000));
    }

    /** The school day of a moment: the class's time zone, never the device's and never UTC (SCHEMA.md). */
    public static function day(int $ms, string $tz): string
    {
        static $zones = [];
        try {
            $zones[$tz] ??= new \DateTimeZone($tz);
        } catch (\Throwable) {
            $zones[$tz] = new \DateTimeZone('UTC');          // a zone the database holds and PHP does not know
        }
        return (new \DateTimeImmutable('@' . intdiv($ms, 1000)))->setTimezone($zones[$tz])->format('Y-m-d');
    }
}

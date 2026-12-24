<?php
declare(strict_types=1);

namespace SnowDay\Sync;

/** The server's time for the sync, in one place, so a test can move it forward a week. No request can set it. */
final class Clock
{
    public static ?int $fixedMs = null;
    /** A local copy only (App): a file with how many milliseconds this server's clock is to be off, so a browser test can move both clocks. */
    public static ?string $shiftFile = null;

    public static function ms(): int
    {
        return self::$fixedMs ?? (int) floor(microtime(true) * 1000) + (self::$shiftFile !== null && is_file(self::$shiftFile) ? (int) file_get_contents(self::$shiftFile) : 0);
    }

    /** A time in milliseconds as the database keeps it (UTC). */
    public static function sql(int $ms): string
    {
        return gmdate('Y-m-d H:i:s', intdiv($ms, 1000));
    }

    /** The school day of a moment. $tz is SchoolDay::zone(), the site's: never a class's, a device's or UTC (SCHEMA.md). */
    public static function day(int $ms, string $tz): string
    {
        return (new \DateTimeImmutable('@' . intdiv($ms, 1000)))->setTimezone(self::zone($tz))->format('Y-m-d');
    }

    /** Seconds from a moment to the start of the next school day there, 1 at least. */
    public static function untilNextDay(int $ms, string $tz): int
    {
        $now = (new \DateTimeImmutable('@' . intdiv($ms, 1000)))->setTimezone(self::zone($tz));
        return max(1, $now->modify('tomorrow')->getTimestamp() - $now->getTimestamp());
    }

    private static function zone(string $tz): \DateTimeZone
    {
        static $zones = [];
        try {
            return $zones[$tz] ??= new \DateTimeZone($tz);
        } catch (\Throwable) {
            return $zones[$tz] = new \DateTimeZone('UTC');          // a zone the database holds and PHP does not know
        }
    }
}

<?php
declare(strict_types=1);

namespace SnowDay\Core;

use SnowDay\Classes\ZoneNames;
use SnowDay\Sync\Clock;

/**
 * "Today", in one place. The whole site has one school day: midnight to midnight in the time zone of the config value default_tz.
 * Everything that happens once a day, is counted by the day or is shown by the day goes by it, for every class, for children without
 * a class and for home play in the evening. No class, child or device chooses it. The game is told it with every sync ("day").
 */
final class SchoolDay
{
    /** For a config from before the setting, or one without it: the pilot school's zone. */
    public const ZONE = 'America/Indiana/Indianapolis';

    public static function zone(PrivateConfig $config): string
    {
        return ZoneNames::tidy($config->get('default_tz')) ?? self::ZONE;
    }

    /** "2027-01-04" */
    public static function today(PrivateConfig $config): string
    {
        return Clock::day(Clock::ms(), self::zone($config));
    }

    /** What a device needs to keep the same day, whatever its own clock and zone say. */
    public static function told(int $ms, string $tz): array
    {
        return ['id' => Clock::day($ms, $tz), 'left_s' => Clock::untilNextDay($ms, $tz)];
    }
}

<?php
declare(strict_types=1);

namespace SnowDay\Sync;

/**
 * Is this coin event likely? Numbers only: what happens to an unlikely one (reported, or refused when the flag
 * ledger_enforce is on) is decided in Apply. Coins are base coins; what a grade sees is the game's business (D37).
 *
 * The table of the game's payments is for its easiest course, so one payment may be HEADROOM times that before it is
 * called unlikely. The ceilings come from D37 (about 100 base coins in a session of 15 to 20 minutes) and move with
 * the owner's earn_rate. They are first guesses for the pilot's report, to be set from what the report shows.
 */
final class Rules
{
    public const HEADROOM = 2;
    public const TOWN_MAX = 25;             // the biggest find in town today (a gift under a tree)
    public const BONUS_MAX = 100;           // D54: the weekly bonus
    public const COLLECT_MAX = 25;
    public const SANTA_CATCH = 5;           // D51
    public const SANTA_BONUS = 20;
    public const MINUTE_BASE = 200;         // two sessions' worth in one minute
    public const DAY_BASE = 1000;           // ten sessions' worth in one school day
    public const LATE_MS = 7 * 86400 * 1000;
    public const FUTURE_MS = 120 * 1000;

    public function __construct(private readonly int $earnRate)
    {
    }

    /** The most one "coins" event may bring, or null when nothing is known to pay there. */
    public function eventMax(string $place, string $reason): ?int
    {
        if ($reason === 'bonus') {
            return $this->up(self::BONUS_MAX);
        }
        if ($place === 'town') {
            return $this->up(self::TOWN_MAX);
        }
        $game = Catalog::payouts()[$place] ?? null;
        $key = ['answer' => 'answer', 'play' => 'play', 'finish' => 'finish', 'found' => 'play'][$reason];
        return $game === null ? null : $this->up($game[$key] * self::HEADROOM);
    }

    /** A raised earn rate raises what one event may pay; a lowered one does not make an honest payment unlikely. */
    public function up(int $coins): int
    {
        return intdiv($coins * max(100, $this->earnRate) + 99, 100);
    }

    public function minuteMax(): int
    {
        return intdiv(self::MINUTE_BASE * $this->earnRate + 99, 100);
    }

    public function dayMax(): int
    {
        return intdiv(self::DAY_BASE * $this->earnRate + 99, 100);
    }
}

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
    public const BONUS_MAX = 150;           // D54: the weekly bonus (the owner's last word on its size: 150)
    public const SANTA_CATCH = 5;           // D51, D70: a present
    public const SANTA_BONUS = 20;          // its bonus question
    public const DAY_EDGE_MS = 600000;      // this close to midnight the day an event names is taken: two clocks are never quite the same
    public const SANTA_BANK_DAYS = 14;      // paid visits may arrive late, from days without a network: four for each of the last so many days
    public const SANTA_PAID_A_DAY = 4;      // D78: Santa pays on four visits a day; after that an ornament only
    // Fly-bys are ten minutes apart (D51), but one present may wait at the child's door (never two, D100) and be opened beside the
    // next one on the ground. So this many paid presents may come within the time below; one more is called too soon.
    public const SANTA_GAP_MS = 6 * 60 * 1000;
    public const SANTA_TOGETHER = 2;
    public const SANTA_CLAIMS_A_DAY = 12;   // fly-bys one account can take in a day at all, paid or not: beyond it they are refused in every mode
    public const MINUTE_BASE = 200;         // two sessions' worth in one minute
    public const DAY_BASE = 1000;           // ten sessions' worth in one school day
    public const LATE_MS = 7 * 86400 * 1000;
    public const FUTURE_MS = 120 * 1000;
    public const CLOCK_MS = 60 * 86400 * 1000;      // "it happened over 60 days ago" is a clock that was wrong, not a date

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

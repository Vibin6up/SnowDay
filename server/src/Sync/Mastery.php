<?php
declare(strict_types=1);

namespace SnowDay\Sync;

/**
 * Mastery, version 1 (DASH-31): one score per child, skill and question grade, from first-try results.
 *   S = 0.93 S + x,  N = 0.93 N + 1,  score = (S + 1.5) / (N + 2)
 * S and N are kept times 1000 as whole numbers (skill_state.ew_right, ew_total). No screen shows it yet.
 */
final class Mastery
{
    private const ORDER = ['help', 'getting', 'ontrack', 'mastered'];
    private const FROM = ['help' => 0.0, 'getting' => 50.0, 'ontrack' => 70.0, 'mastered' => 85.0];

    /** One counted answer more. @param array{ew_right:int, ew_total:int, counted_total:int, band:string, days_seen:int} $s */
    public static function add(array $s, bool $right): array
    {
        $s['ew_right'] = (int) round(0.93 * $s['ew_right'] + ($right ? 1000 : 0));
        $s['ew_total'] = (int) round(0.93 * $s['ew_total'] + 1000);
        $s['counted_total']++;
        $s['band'] = self::band($s['band'], self::score($s), $s['counted_total'], $s['days_seen']);
        return $s;
    }

    /** 0 to 100. */
    public static function score(array $s): float
    {
        return 100 * ($s['ew_right'] / 1000 + 1.5) / ($s['ew_total'] / 1000 + 2);
    }

    /** A band changes only when the score is 3 points past the line, so a child does not flicker between two. */
    public static function band(string $was, float $score, int $answers, int $days): string
    {
        if ($answers === 0) {
            return 'none';
        }
        if ($answers < 5) {
            return 'started';
        }
        $may = fn (string $band): bool => $band !== 'mastered' || ($answers >= 15 && $days >= 2);
        $at = array_search($was, self::ORDER, true);
        if ($at === false) {                 // the first band: where the score stands, no line to cross yet
            $at = 0;
            foreach (self::ORDER as $n => $band) {
                if ($score >= self::FROM[$band] && $may($band)) {
                    $at = $n;
                }
            }
            return self::ORDER[$at];
        }
        while ($at < 3 && $score >= self::FROM[self::ORDER[$at + 1]] + 3 && $may(self::ORDER[$at + 1])) {
            $at++;
        }
        while ($at > 0 && $score < self::FROM[self::ORDER[$at]] - 3) {
            $at--;
        }
        return self::ORDER[$at];
    }
}

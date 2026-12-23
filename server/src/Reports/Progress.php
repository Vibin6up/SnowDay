<?php
declare(strict_types=1);

namespace SnowDay\Reports;

use SnowDay\Sync\Mastery;

/**
 * Mastery and trend of one child in one skill at one question level, from first tries. server/REPORTS.md says both rules in
 * words a teacher can be told; change them there too.
 *
 * Mastery is version 1 of DASH-31, the rule Sync\Mastery keeps for each child: every answer weighs 7% less than the next one.
 * Here it is worked out again from the daily totals of THIS class, for two reasons: skill_state goes with a child from class to
 * class, and a new teacher sees only what was done here; and a report can end on an earlier day. The totals do not know the
 * order inside a day, so a day's right answers count as spread evenly over it.
 */
final class Progress
{
    /** The words of the interface for the bands of Sync\Mastery. */
    private const BANDS = ['none' => 'none', 'started' => 'not_enough', 'help' => 'help', 'getting' => 'getting', 'ontrack' => 'ontrack', 'mastered' => 'mastered'];
    public const NO_BANDS = ['not_enough' => 0, 'help' => 0, 'getting' => 0, 'ontrack' => 0, 'mastered' => 0];
    public const NO_TRENDS = ['improving' => 0, 'steady' => 0, 'slipping' => 0, 'not_enough' => 0];

    /** Of a trend: answers needed in each half, points it must move, and how much more than luck (z, one side, 90%). */
    public const HALF = 10;
    public const POINTS = 10;
    private const LUCK = 1.28;

    private const KEEP = 0.93;

    /** @return array{ew_right:float, ew_total:float, answers:int, days:int, band:string, last:?string} */
    public static function start(): array
    {
        return ['ew_right' => 0.0, 'ew_total' => 0.0, 'answers' => 0, 'days' => 0, 'band' => 'none', 'last' => null];
    }

    /** One day more. Days must come in order; a day may come in parts. */
    public static function day(array &$m, string $day, int $questions, int $right): void
    {
        if ($questions === 0) {
            return;
        }
        static $kept = [];                                   // a long report asks for the same few powers thousands of times
        $keep = $kept[$questions] ??= self::KEEP ** $questions;
        $weight = 1000 * (1 - $keep) / (1 - self::KEEP);
        $m['ew_right'] = $m['ew_right'] * $keep + $weight * $right / $questions;
        $m['ew_total'] = $m['ew_total'] * $keep + $weight;
        $m['answers'] += $questions;
        if ($m['last'] !== $day) {
            $m['days']++;
            $m['last'] = $day;
        }
        $m['band'] = Mastery::band($m['band'], Mastery::score($m), $m['answers'], $m['days']);
    }

    /** score is null while there are too few answers. */
    public static function show(array $m): array
    {
        return ['band' => self::BANDS[$m['band']], 'score' => $m['answers'] < Counts::ENOUGH ? null : (int) round(Mastery::score($m)),
            'answers' => $m['answers'], 'days' => $m['days'], 'last_day' => $m['last']];
    }

    /**
     * The newer half of the answers against the older half. The halves are cut between two days, where they come out most even.
     * @param list<array{int,int}> $days questions and right first tries, the oldest day first
     * @return array{trend:string, before:?int, now:?int} the two shares, null when there is not enough to compare
     */
    public static function trend(array $days): array
    {
        $all = array_sum(array_column($days, 0));
        $right = array_sum(array_column($days, 1));
        $n = $r = 0;
        $best = null;
        foreach ($days as [$q, $ok]) {
            $n += $q;
            $r += $ok;
            if ($best === null || abs(2 * $n - $all) < abs(2 * $best[0] - $all)) {
                $best = [$n, $r];
            }
        }
        [$n1, $r1] = $best ?? [0, 0];
        [$n2, $r2] = [$all - $n1, $right - $r1];
        if ($n1 < self::HALF || $n2 < self::HALF) {
            return ['trend' => 'not_enough', 'before' => null, 'now' => null];
        }
        $moved = $r2 / $n2 - $r1 / $n1;
        $p = $right / $all;
        $luck = self::LUCK * sqrt($p * (1 - $p) * (1 / $n1 + 1 / $n2));
        $real = abs($moved) * 100 >= self::POINTS - 1e-9 && abs($moved) > $luck;
        return ['trend' => !$real ? 'steady' : ($moved > 0 ? 'improving' : 'slipping'), 'before' => (int) round(100 * $r1 / $n1), 'now' => (int) round(100 * $r2 / $n2)];
    }

    /**
     * The level a child works at in a subject and the trend there. A trend never mixes levels: a child who moves up to harder
     * questions gets fewer right and is not slipping. @param array<int,array<string,array{int,int}>> $levels level => day => [questions, right first]
     * @return array{level:?int, level_name:?string, trend:string, before:?int, now:?int}
     */
    public static function subject(array $levels): array
    {
        $level = null;
        $newest = ['', 0];
        foreach ($levels as $l => $days) {
            $last = max(array_keys($days));
            if ([$last, $days[$last][0]] > $newest) {        // on the newest day: where most of the questions were
                $newest = [$last, $days[$last][0]];
                $level = $l;
            }
        }
        if ($level === null) {
            return ['level' => null, 'level_name' => null] + self::trend([]);
        }
        ksort($levels[$level]);
        return ['level' => $level, 'level_name' => Filters::levelName($level)] + self::trend(array_values($levels[$level]));
    }
}

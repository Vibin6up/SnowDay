<?php
declare(strict_types=1);

namespace SnowDay\Reports;

/**
 * The one definition of each number of the reports (server/REPORTS.md). A sum is a plain list, because a long report adds up
 * tens of thousands of rows: [questions, right first, right by the last try, rushed, ms, answers with a time, with a hint, with the whiteboard, no answer].
 */
final class Counts
{
    public const NONE = [0, 0, 0, 0, 0, 0, 0, 0, 0];

    /** Below this a share is chance, so the reply has counts only (P-25). */
    public const ENOUGH = 5;

    /** @param list<int> $sum @param list<int|string> $row of Source::skillDays() */
    public static function add(array &$sum, array $row): void
    {
        for ($i = 0; $i < 9; $i++) {
            $sum[$i] += $row[$i + Source::TOTAL];
        }
    }

    /** Is there anything at all: a question, a rushed one, or one left without an answer? */
    public static function any(array $sum): bool
    {
        return $sum[0] + $sum[3] + $sum[8] > 0;
    }

    /** As the interface sends it. first_try is null while there are too few answers for a percentage. */
    public static function show(array $sum): array
    {
        [$questions, $first, $got, $rushed, $ms, $timed, $helped, $board, $none] = $sum;
        return ['questions' => $questions, 'right_first' => $first, 'right_second' => $got - $first, 'wrong' => $questions - $got, 'rushed' => $rushed, 'no_answer' => $none,
            'first_try' => self::percent($first, $questions), 'answer_s' => intdiv($ms + 500, 1000), 'average_s' => $timed ? round($ms / $timed / 1000, 1) : null,
            'helped' => $helped, 'whiteboard' => $board];
    }

    /** The short form for one day: what COLUMNS names. */
    public static function brief(array $sum): array
    {
        return [$sum[0], $sum[1], $sum[2] - $sum[1], $sum[0] - $sum[2], $sum[3], $sum[8]];
    }

    public const COLUMNS = ['questions', 'right_first', 'right_second', 'wrong', 'rushed', 'no_answer'];

    public static function percent(int $right, int $of): ?int
    {
        return $of < self::ENOUGH ? null : (int) round(100 * $right / $of);
    }
}

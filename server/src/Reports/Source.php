<?php
declare(strict_types=1);

namespace SnowDay\Reports;

use SnowDay\Core\{ApiError, Db};

/**
 * Every query of the reports, and nothing but queries (R16: plain SQL a local database can run too). Each one names the class
 * AND the children: the class, because a total belongs to the class the child was in at that moment (SCHEMA.md, "The two
 * meanings of class_id"), so a new teacher never sees what was done elsewhere; the children, because one who left is not this
 * teacher's any more. Naming the children also makes the reads short: the totals are stored child by child, day by day.
 */
final class Source
{
    /** A row of skillDays(): who, when, which skill and level, then the counts that Counts adds up. */
    public const USER = 0, DAY = 1, SKILL = 2, LEVEL = 3, TOTAL = 4, FIRST = 5, GOT = 6, RUSHED = 7, MS = 8, MS_N = 9, HELPED = 10, BOARD = 11, NONE = 12;

    /** A class of 40 with a whole year of play is about half of this. */
    public const MOST_ROWS = 250_000;

    /** What counts as a question (SCHEMA.md, "Totals"), for the reads of single answers. */
    private const COUNTED = "a.no_answer = 0 AND a.ctx NOT IN ('lesson', 'placement') AND a.flags % 2 = 0";

    /**
     * One row for each child, day, skill and level, a child's days in order.
     * @return \Generator<list<int|string>>
     */
    public static function skillDays(Db $db, Filters $f, string $from, string $to, bool $unanswered = true): \Generator
    {
        if (!$f->students || $f->skillKeys === []) {
            return;
        }
        yield from $f->game === null ? self::stream($db, self::totalsSql($f), [...self::values($f, $from, $to), ...self::narrowing($f)])
            : self::stream($db, self::gameSql($f), [$f->classId, $f->game, $from, $to, ...self::picks($f)], true);
        if ($unanswered && $to >= $f->rawFrom) {
            foreach (self::stream($db, self::missedSql($f), [$f->classId, max($from, $f->rawFrom), $to, ...self::picks($f), ...($f->game === null ? [] : [$f->game])], true) as $r) {
                yield [$r[0], $r[1], $r[2], $r[3], 0, 0, 0, 0, 0, 0, 0, 0, $r[4]];
            }
        }
    }

    /** The primary key of daily_skill_stats: child, day, class, skill, level. */
    public static function totalsSql(Filters $f): string
    {
        return 'SELECT user_id, local_day, skill_key, question_grade, total, right_first, got_there, rapid_count, ms_sum, ms_count, help_count, wb_count, 0
            FROM daily_skill_stats WHERE user_id IN (' . self::marks($f->students) . ') AND local_day BETWEEN ? AND ? AND class_id = ?' . self::narrow($f, '')
            . ' ORDER BY user_id, local_day LIMIT ' . (self::MOST_ROWS + 1);
    }

    /** One game only: from the answers themselves. ix_ans_class_game. */
    public static function gameSql(Filters $f): string
    {
        $sum = fn (string $what, string $when = '1 = 1'): string => "SUM(CASE WHEN a.rushed = 0 AND $when THEN $what ELSE 0 END)";
        return "SELECT a.user_id, a.local_day, a.skill_key, a.question_grade, {$sum('1')}, {$sum('a.correct_first')}, {$sum('COALESCE(a.final_correct, a.correct_first)')},
            SUM(a.rushed), {$sum('COALESCE(a.response_ms, 0)')}, {$sum('1', 'a.response_ms IS NOT NULL')}, {$sum('1', 'a.hints_used > 0')}, {$sum('a.whiteboard')}, 0
            FROM answer_events a WHERE a.class_id = ? AND a.game_id = ? AND a.local_day BETWEEN ? AND ? AND a.user_id IN (" . self::marks($f->students) . ')' . self::narrow($f)
            . ' AND ' . self::COUNTED . ' GROUP BY a.user_id, a.local_day, a.skill_key, a.question_grade ORDER BY a.user_id, a.local_day LIMIT ' . (self::MOST_ROWS + 1);
    }

    /** Questions left without an answer: skipped, or the time ran out first. They are in no total. ix_ans_missed. */
    public static function missedSql(Filters $f): string
    {
        return 'SELECT a.user_id, a.local_day, a.skill_key, a.question_grade, COUNT(*) FROM answer_events a
            WHERE a.class_id = ? AND a.no_answer = 1 AND a.local_day BETWEEN ? AND ? AND a.user_id IN (' . self::marks($f->students) . ')' . self::narrow($f)
            . ($f->game === null ? '' : ' AND a.game_id = ?') . " AND a.ctx NOT IN ('lesson', 'placement') AND a.flags % 2 = 0
            GROUP BY a.user_id, a.local_day, a.skill_key, a.question_grade LIMIT " . (self::MOST_ROWS + 1);
    }

    /**
     * One row for each child, day and game: [child, day, game, questions, right first, plays, seconds]. With a filter on skills,
     * subject or level it comes from the single answers, which know no plays (-1), and only as far back as they are kept.
     */
    public static function gameDays(Db $db, Filters $f): \Generator
    {
        if (!$f->students || $f->skillKeys === []) {
            return;
        }
        if ($f->skillKeys === null && !$f->levels) {
            yield from self::stream($db, self::gameTotalsSql($f), [...self::values($f, $f->from, $f->to), ...($f->game === null ? [] : [$f->game])]);
        } elseif ($f->to >= $f->rawFrom) {
            yield from self::stream($db, self::gamePartsSql($f), [$f->classId, max($f->from, $f->rawFrom), $f->to, ...self::picks($f), ...($f->game === null ? [] : [$f->game])], true);
        }
    }

    /** The games of a part of the questions: from the answers themselves. ix_ans_class_day. */
    public static function gamePartsSql(Filters $f): string
    {
        return 'SELECT a.user_id, a.local_day, a.game_id, COUNT(*), SUM(a.correct_first), -1, -1 FROM answer_events a
            WHERE a.class_id = ? AND a.local_day BETWEEN ? AND ? AND a.user_id IN (' . self::marks($f->students) . ')' . self::narrow($f) . ($f->game === null ? '' : ' AND a.game_id = ?')
            . ' AND a.rushed = 0 AND ' . self::COUNTED . ' GROUP BY a.user_id, a.local_day, a.game_id LIMIT ' . (self::MOST_ROWS + 1);
    }

    /** The primary key of daily_game_stats. */
    public static function gameTotalsSql(Filters $f): string
    {
        return 'SELECT user_id, local_day, game_id, answers, right_first, plays, secs FROM daily_game_stats
            WHERE user_id IN (' . self::marks($f->students) . ') AND local_day BETWEEN ? AND ? AND class_id = ?' . ($f->game === null ? '' : ' AND game_id = ?')
            . ' ORDER BY user_id, local_day LIMIT ' . (self::MOST_ROWS + 1);
    }

    /** What is kept for a child's whole day: [child, day, games, seconds in games, active seconds, coins earned, spent, given]. */
    public static function studentDays(Db $db, Filters $f): \Generator
    {
        if ($f->students) {
            yield from self::stream($db, self::studentDaysSql($f), self::values($f, $f->from, $f->to));
        }
    }

    /** The primary key of daily_student_stats. */
    public static function studentDaysSql(Filters $f): string
    {
        return 'SELECT user_id, local_day, games, play_secs, active_secs, coins_earned, coins_spent, coins_gifted FROM daily_student_stats
            WHERE user_id IN (' . self::marks($f->students) . ') AND local_day BETWEEN ? AND ? AND class_id = ? ORDER BY user_id, local_day LIMIT ' . (self::MOST_ROWS + 1);
    }

    /** One child's single answers in this class, newest first. uq_ans_eid: an event id begins with its time. */
    public static function answersSql(Filters $f, bool $after): string
    {
        return 'SELECT a.eid, a.occurred_at, a.local_day, a.skill_key, a.question_grade, a.correct_first, COALESCE(a.final_correct, a.correct_first) AS final, a.attempts, a.rushed,
            a.no_answer, a.timed_out, a.response_ms, a.hints_used, a.whiteboard, a.read_aloud, a.picked, a.second_picked, a.error_tag, a.error_tag2, a.game_id, a.ctx,
            d.question_text, d.choices, d.right_answer
            FROM answer_events a LEFT JOIN answer_details d ON d.answer_id = a.id
            WHERE a.user_id = ? AND a.class_id = ? AND a.local_day BETWEEN ? AND ? AND a.flags % 2 = 0' . ($after ? ' AND a.eid < ?' : '')
            . self::narrow($f) . ($f->game === null ? '' : ' AND a.game_id = ?') . ' ORDER BY a.eid DESC LIMIT ?';
    }

    /** @return list<int> the values for narrow() */
    public static function narrowing(Filters $f): array
    {
        return [...($f->skillKeys ?? []), ...$f->levels];
    }

    // ---------- shared ----------

    /** @return list<int|string> children, days, class */
    private static function values(Filters $f, string $from, string $to): array
    {
        return [...array_keys($f->students), $from, $to, $f->classId];
    }

    /** @return list<int> children, then what narrow() asks for */
    private static function picks(Filters $f): array
    {
        return [...array_keys($f->students), ...self::narrowing($f)];
    }

    private static function narrow(Filters $f, string $of = 'a.'): string
    {
        return ($f->skillKeys === null ? '' : " AND {$of}skill_key IN (" . self::marks($f->skillKeys) . ')')
            . ($f->levels ? " AND {$of}question_grade IN (" . self::marks($f->levels) . ')' : '');
    }

    private static function marks(array $of): string
    {
        return implode(',', array_fill(0, max(1, count($of)), '?'));
    }

    /** Row by row, so a year of a large class never stands in memory as arrays. Sums arrive as text: $sums makes them numbers. */
    private static function stream(Db $db, string $sql, array $values, bool $sums = false): \Generator
    {
        $st = $db->pdo()->prepare($sql);
        $st->execute($values);
        $n = 0;
        while ($row = $st->fetch(\PDO::FETCH_NUM)) {
            if (++$n > self::MOST_ROWS) {
                $st->closeCursor();
                throw ApiError::of('invalid', null, ['from' => 'That is too much for one report. Pick fewer days or fewer students.']);
            }
            if ($sums) {
                for ($i = 2, $last = count($row); $i < $last; $i++) {
                    $row[$i] = is_string($row[$i]) && ctype_digit($row[$i]) ? (int) $row[$i] : $row[$i];      // a game's id stays text
                }
            }
            yield $row;
        }
    }
}

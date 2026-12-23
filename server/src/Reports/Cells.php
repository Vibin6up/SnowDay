<?php
declare(strict_types=1);

namespace SnowDay\Reports;

use SnowDay\Core\Db;

/**
 * One pass over a report's rows that fills a cell for each child, skill and level: what was done in the range, mastery as of the
 * last day, and the trend within the range. The map, the lists by child and by skill, the profile and the files all read these
 * cells, so a number is the same wherever it stands.
 */
final class Cells
{
    /** Mastery reads this many days up to the last day of the range, however long the range is: the same day, the same mastery. */
    public const MASTERY_DAYS = 180;

    /** @var array<string,array{user:int, skill:int, level:int, sum:list<int>, mastery:array, days:list<array{int,int}>, seen:?string}> */
    public array $cells = [];
    /** @var array<int,array<string,array<int,array<string,array{int,int}>>>> child => subject => level => day => [questions, right first] */
    public array $subjects = [];
    /** @var array<int,array<string,int>> child => day => questions */
    public array $active = [];

    /** @param (callable(list<int|string>):void)|null $each is given every row of the range as well */
    public function __construct(private readonly Db $db, public readonly Filters $f, ?callable $each = null)
    {
        // Mastery mixes games, so with a filter on one game there is none, and nothing older is read.
        $since = $f->game === null ? Filters::plus($f->to, 1 - self::MASTERY_DAYS) : '9999';
        $from = min($f->from, $since);
        $subject = array_map(fn ($s) => $s['subject'], $f->skillRows);
        foreach (Source::skillDays($db, $f, $from, $f->to) as $r) {
            [$user, $day, $skill, $level, $questions, $right] = $r;
            $in = $day >= $f->from;
            if (!$in && $questions === 0) {
                continue;
            }
            $c = &$this->cells["$user:$skill:$level"];
            $c ??= ['user' => $user, 'skill' => $skill, 'level' => $level, 'sum' => Counts::NONE, 'mastery' => Progress::start(), 'days' => []];
            if ($questions > 0 && $day >= $since) {
                Progress::day($c['mastery'], $day, $questions, $right);
            }
            if (!$in) {
                continue;
            }
            Counts::add($c['sum'], $r);
            if ($questions > 0) {
                $c['days'][] = [$questions, $right];
                $s = &$this->subjects[$user][$subject[$skill] ?? 'math'][$level][$day];
                $s = [($s[0] ?? 0) + $questions, ($s[1] ?? 0) + $right];
                unset($s);
                $this->active[$user][$day] = ($this->active[$user][$day] ?? 0) + $questions;
            }
            $each === null || $each($r);
        }
        unset($c);
    }

    /** Mastery and trend of a cell, or nulls where a report by game has none. */
    public function progress(array $cell): array
    {
        return $this->f->game === null ? ['mastery' => Progress::show($cell['mastery']), 'trend' => Progress::trend($cell['days'])] : ['mastery' => null, 'trend' => null];
    }

    /** A cell as the interface sends it. */
    public function show(array $cell): array
    {
        return $this->f->skill($cell['skill'], $cell['level']) + Counts::show($cell['sum']) + $this->progress($cell);
    }

    /** @return array<int,list<array>> the cells of each child */
    public function byStudent(): array
    {
        $out = [];
        foreach ($this->cells as $c) {
            $out[$c['user']][] = $c;
        }
        return $out;
    }

    /** Days with 5 or more questions. */
    public function activeDays(int $user): int
    {
        return count(array_filter($this->active[$user] ?? [], fn ($n) => $n >= Counts::ENOUGH));
    }

    /** A child in one subject. */
    public function subject(int $user, string $subject): array
    {
        return Progress::subject($this->subjects[$user][$subject] ?? []);
    }
}

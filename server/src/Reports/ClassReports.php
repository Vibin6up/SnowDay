<?php
declare(strict_types=1);

namespace SnowDay\Reports;

use SnowDay\Core\{ApiError, Call, Db, Fields, Response};
use SnowDay\Settings\SkillList;

/**
 * The reports about a class (server/INTERFACE.md, "Reports"). App has checked that the caller is on its staff.
 * safe=1 is the form for a projector: no child, no question level, no standard code (it names a grade), and a line about fewer
 * than FEW children is left out, because the class would know who is meant.
 */
final class ClassReports
{
    public const FEW = 5;
    /** Where a question can come up outside the games (Sync\Catalog::ASKED_AT). */
    private const PLACES = ['town' => 'In town', 'lodge' => 'The lodge', 'home' => 'The own house', 'other' => 'Elsewhere'];
    private const BY = ['all', 'student', 'subject', 'skill', 'level', 'game'];

    /** All that a filter bar offers. */
    public static function options(Call $call): Response
    {
        $f = self::open($call);
        $skills = $levels = [];
        foreach (SkillList::all() as $id => $s) {
            $at = [];
            foreach ($s['codes'] as $level => $code) {
                $levels[$level] = ['level' => $level, 'level_name' => Filters::levelName($level)];
                $at[] = $levels[$level] + ['standard_code' => $code];
            }
            $skills[] = ['skill' => $id, 'code' => Filters::code($id), 'name' => $s['name'], 'subject' => $s['subject'], 'strand' => $s['strand'], 'levels' => $at];
        }
        ksort($levels);
        $first = $call->app->db->one('SELECT MIN(local_day) AS d FROM daily_student_stats WHERE class_id = ?', [$f->classId])['d'];
        return Response::json(['today' => $f->today, 'first_day' => $first, 'answers_from' => $f->rawFrom,
            'subjects' => [['subject' => 'math', 'name' => 'Math'], ['subject' => 'ela', 'name' => 'ELA']], 'skills' => $skills, 'levels' => array_values($levels),
            'games' => array_map(fn ($id) => ['game' => $id, 'name' => self::gameName($id)], array_keys(self::gameNames())), 'students' => array_values($f->students),
            'rules' => ['enough' => Counts::ENOUGH, 'trend_half' => Progress::HALF, 'trend_points' => Progress::POINTS, 'few_students' => self::FEW, 'mastery_days' => Cells::MASTERY_DAYS]]);
    }

    /** The totals, beside the equally long time before. */
    public static function summary(Call $call): Response
    {
        $f = self::open($call, maySafe: true);
        $db = $call->app->db;
        [$bFrom, $bTo] = $f->before();
        // One game: single answers. A time before that is not whole any more would look like a rise.
        $compare = $f->game === null || $bFrom >= $f->rawFrom;
        $total = $before = Counts::NONE;
        $subjects = $levels = $who = $whoBefore = $days = [];
        foreach (Source::skillDays($db, $f, $compare ? $bFrom : $f->from, $f->to) as $r) {
            if ($r[Source::DAY] < $f->from) {
                Counts::add($before, $r);
                if ($r[Source::TOTAL] > 0) {
                    $whoBefore[$r[Source::USER]] = true;
                }
                continue;
            }
            Counts::add($total, $r);
            self::put($subjects, $f->skillRows[$r[Source::SKILL]]['subject'] ?? 'math', $r);
            self::put($levels, $r[Source::LEVEL], $r);
            if ($r[Source::TOTAL] > 0) {
                $who[$r[Source::USER]] = true;
                $days[$r[Source::DAY]][$r[Source::USER]] = true;
            }
        }
        $play = null;
        if (!$f->narrows()) {
            $play = ['games' => 0, 'play_s' => 0, 'active_s' => 0];
            $played = [];
            foreach (Source::studentDays($db, $f) as $d) {
                $play['games'] += $d[2];
                $play['play_s'] += $d[3];
                $play['active_s'] += $d[4];
                if ($d[2] + $d[3] + $d[4] > 0) {
                    $played[$d[0]] = true;
                }
            }
            $play = $f->safe && self::few($played, $play) ? null : $play;
        }
        krsort($subjects);                                              // math, then ELA
        ksort($levels);
        $lines = fn (array $of, callable $name): array => array_values(array_map(fn ($k, $g) => $name($k) + ['students' => count($g['who'])] + Counts::show($g['sum']),
            array_keys($of), $of));
        // For the big screen: nothing at all about fewer than FEW children, the totals and the time before included.
        [$why, $whyBefore] = self::tellsOn($db, $f);
        $few = $why !== null || $f->safe && self::few($who, $total);
        $fewBefore = $whyBefore !== null || $f->safe && self::few($whoBefore, $before);
        $was = $compare && !$fewBefore && !$few ? ['from' => $bFrom, 'to' => $bTo, 'students_active' => count($whoBefore)] + Counts::show($before) : null;
        if ($was !== null && $f->rawFrom > $bFrom) {
            $was['no_answer'] = null;                                   // those of the older days are not known any more
        }
        $days = $f->safe ? array_filter($days, fn ($on) => count($on) >= self::FEW) : $days;
        return Response::json($f->show() + ['students' => count($f->students), 'students_active' => $few ? null : count($who), 'days_active' => $few ? null : count($days),
            'few' => $few, 'few_why' => $why, 'few_before' => $fewBefore, 'totals' => $few ? null : Counts::show($total), 'before' => $was, 'play' => $play,
            'by_subject' => $few ? [] : $lines($f->safe ? self::kept($subjects) : $subjects, fn ($s) => ['subject' => $s]),
            'by_level' => $f->safe ? null : $lines($levels, fn ($l) => ['level' => $l, 'level_name' => Filters::levelName($l)]),
            'by_game' => $few ? [] : self::games($db, $f), 'by_game_from' => $f->gamesFrom()]);
    }

    /** Day by day beside the total: for the class, or a line for each child, subject, skill, level or game. */
    public static function daily(Call $call): Response
    {
        $by = $call->request->query['by'] ?? 'all';
        if (!in_array($by, self::BY, true)) {
            throw ApiError::of('invalid', null, ['by' => 'Pick one of: ' . implode(', ', self::BY) . '.']);
        }
        $f = self::open($call, ['by'], $by === 'student', true);
        if ($f->safe && in_array($by, ['student', 'level'], true)) {
            throw ApiError::of('invalid', null, ['by' => 'The form for the big screen shows no single child and no question level.']);
        }
        if ($by === 'game' && $f->narrows()) {
            // The lines come from single answers then: the reply says from which day on, as with a filter on one game.
            $bad = new Fields([]);
            $f->fromAnswers($bad);
            $bad->done();
        }
        return Response::json($f->show() + ['by' => $by] + self::dailyData($call->app->db, $f, $by) + ($by === 'student' ? ['next' => $f->next] : []));
    }

    /** @return array{days:list<string>, columns:list<string>, rows:list<array>, withheld:int, withheld_days:int, few:bool, few_why:?string} */
    public static function dailyData(Db $db, Filters $f, string $by): array
    {
        $rows = [];         // key => ['sum', 'days' => day => sum, 'who' => child => true, 'on' => day => child => true]
        $all = [];
        if ($by === 'game') {
            foreach (Source::gameDays($db, $f) as [$user, $day, $game, $questions, $right]) {
                if ($questions > 0) {
                    self::put($rows, $game, [$user, $day, 0, 0, $questions, $right, 0, 0, 0, 0, 0, 0, 0], true);
                    $all[$day] = true;
                }
            }
        } else {
            foreach (Source::skillDays($db, $f, $f->from, $f->to) as $r) {
                self::put($rows, match ($by) {
                    'all' => 0,
                    'student' => $r[Source::USER],
                    'subject' => $f->skillRows[$r[Source::SKILL]]['subject'] ?? 'math',
                    'skill' => $r[Source::SKILL],
                    'level' => $r[Source::LEVEL],
                }, $r, true);
                $all[$r[Source::DAY]] = true;
            }
        }
        [$why] = self::tellsOn($db, $f);
        $gone = $f->safe ? count($rows) - count($rows = $why === null ? self::kept($rows) : []) : 0;
        $goneDays = [];
        if ($f->safe) {
            $all = [];
            foreach ($rows as &$g) {
                $whole = count($g['days']);
                $g['days'] = array_intersect_key($g['days'], self::kept($g['on'], $g['days']));
                $all += array_fill_keys(array_keys($g['days']), true);
                $goneDays[] = $whole - count($g['days']);
            }
            unset($g);
        }
        ksort($all);
        $days = array_keys($all);
        $at = array_flip($days);
        $name = fn (int|string $k): array => match ($by) {
            'all' => [],
            'student' => ['id' => $f->students[$k]['id'], 'name' => $f->students[$k]['name']],
            'subject' => ['subject' => $k],
            'skill' => $f->skill($k),
            'level' => ['level' => $k, 'level_name' => Filters::levelName($k)],
            'game' => ['game' => $k, 'name' => self::gameName($k)],
        };
        $keys = match ($by) {
            'student' => array_keys($f->students),              // also who did nothing, in the roster's order
            'subject' => array_values(array_intersect(['math', 'ela'], array_keys($rows))),
            default => array_keys($rows),
        };
        $by === 'subject' || $by === 'student' || sort($keys);
        // The totals by game do not say what a second try brought: null, not 0.
        $gap = fn (array $cell): array => $by === 'game' ? [$cell[0], $cell[1], null, null, null, null] : $cell;
        $out = [];
        foreach ($keys as $k) {
            $g = $rows[$k] ?? ['sum' => Counts::NONE, 'days' => [], 'who' => [], 'on' => []];
            ksort($g['days']);
            $cells = [];
            foreach ($g['days'] as $day => $sum) {
                $cells[] = [$at[$day], ...$gap(Counts::brief($sum))];
            }
            $total = Counts::show($g['sum']);
            $out[] = $name($k) + ['students' => count($g['who']), 'total' => $by === 'game' ? self::gameCounts($total) : $total, 'cells' => $cells];
        }
        return ['days' => $days, 'columns' => ['day', ...Counts::COLUMNS]] + ['rows' => $out, 'withheld' => $gone, 'withheld_days' => array_sum($goneDays), 'few' => $why !== null || !$rows && $gone > 0, 'few_why' => $why];
    }

    /** A line for each skill and level: how the class does, and how many children stand where. */
    public static function skills(Call $call): Response
    {
        $f = self::open($call, maySafe: true);
        return Response::json($f->show() + self::skillsData(new Cells($call->app->db, $f, self::perDay($perDay)), $perDay));
    }

    /** Collects the class's days of each skill and level, for the class's own trend. */
    public static function perDay(?array &$to): callable
    {
        $to = [];
        return function (array $r) use (&$to): void {
            if ($r[Source::TOTAL] > 0) {
                $d = &$to[$r[Source::SKILL]][$r[Source::LEVEL]][$r[Source::DAY]];
                $d = [($d[0] ?? 0) + $r[Source::TOTAL], ($d[1] ?? 0) + $r[Source::FIRST]];
            }
        };
    }

    /** @return array{rows:list<array>, withheld:int, few:bool, few_why:?string} */
    public static function skillsData(Cells $cells, array $perDay): array
    {
        $f = $cells->f;
        $rows = [];
        foreach ($cells->cells as $c) {
            if (!Counts::any($c['sum'])) {
                continue;                                    // older than the range: it only counts for the map
            }
            $k = $f->safe ? "{$c['skill']}" : sprintf('%05d:%02d', $c['skill'], $c['level']);
            $g = &$rows[$k];
            $g ??= ['skill' => $c['skill'], 'level' => $c['level'], 'sum' => Counts::NONE, 'who' => []];
            for ($i = 0; $i < 9; $i++) {
                $g['sum'][$i] += $c['sum'][$i];
            }
            // A child with this skill at two levels counts once in the safe form: where they worked last.
            if ($f->safe && $c['sum'][0] === 0) {
                continue;                                    // hurried or skipped only: not a child this line may count on
            }
            $was = $g['who'][$c['user']] ?? null;
            if ($was === null || $was['mastery']['last'] < $c['mastery']['last']) {
                $g['who'][$c['user']] = $c;
            }
            unset($g);
        }
        unset($g);
        ksort($rows, SORT_NATURAL);
        $all = count($rows);
        [$why] = self::tellsOn($cells->db, $f);
        $rows = $why !== null ? [] : ($f->safe ? self::kept($rows) : $rows);
        $out = [];
        foreach ($rows as $g) {
            $bands = Progress::NO_BANDS;
            $trends = Progress::NO_TRENDS;
            foreach ($f->game === null ? $g['who'] : [] as $c) {
                $p = $cells->progress($c);
                isset($bands[$p['mastery']['band']]) && $bands[$p['mastery']['band']]++;
                $trends[$p['trend']['trend']]++;
            }
            if ($f->safe) {
                [$bands, $trends] = [self::covered($bands), self::covered($trends)];
            }
            $days = $perDay[$g['skill']][$g['level']] ?? [];
            ksort($days);
            $out[] = $f->skill($g['skill'], $f->safe ? null : $g['level']) + ['students' => count($g['who'])] + Counts::show($g['sum'])
                + ($f->game === null ? ['bands' => $bands, 'trends' => $trends] : ['bands' => null, 'trends' => null])
                + ($f->safe ? [] : ['trend' => $f->game === null ? Progress::trend(array_values($days)) : null]);
        }
        return ['rows' => $out, 'withheld' => $all - count($rows), 'few' => $why !== null || $f->safe && !$rows && $all > 0, 'few_why' => $why];
    }

    /** A line for each child, also for one who did nothing. */
    public static function students(Call $call): Response
    {
        $f = self::open($call, [], true);
        return Response::json($f->show() + ['rows' => self::studentsData(new Cells($call->app->db, $f)), 'next' => $f->next]);
    }

    /** @return list<array> */
    public static function studentsData(Cells $cells): array
    {
        $f = $cells->f;
        $mine = $cells->byStudent();
        $out = [];
        foreach ($f->students as $user => $s) {
            $sum = ['all' => Counts::NONE, 'math' => Counts::NONE, 'ela' => Counts::NONE];
            $bands = Progress::NO_BANDS;
            foreach ($mine[$user] ?? [] as $c) {
                foreach (['all', $f->skillRows[$c['skill']]['subject'] ?? 'math'] as $part) {
                    for ($i = 0; $i < 9; $i++) {
                        $sum[$part][$i] += $c['sum'][$i];
                    }
                }
                $band = Progress::show($c['mastery'])['band'];
                isset($bands[$band]) && $bands[$band]++;
            }
            $row = $s + Counts::show($sum['all']) + ['active_days' => $cells->activeDays($user), 'last_day' => ($cells->active[$user] ?? []) ? max(array_keys($cells->active[$user])) : null,
                'bands' => $f->game === null ? $bands : null];
            foreach (['math', 'ela'] as $subject) {
                $row[$subject] = $f->subject !== null && $f->subject !== $subject ? null
                    : ['questions' => $sum[$subject][0], 'right_first' => $sum[$subject][1], 'first_try' => Counts::percent($sum[$subject][1], $sum[$subject][0])] + $cells->subject($user, $subject);
            }
            $out[] = $row;
        }
        return $out;
    }

    /** The mastery map: children down, skills across. */
    public static function matrix(Call $call): Response
    {
        $f = self::open($call, [], true);
        if ($f->game !== null) {
            throw ApiError::of('invalid', null, ['game' => 'Mastery mixes all games. Take the game filter off for this report.']);
        }
        $cells = new Cells($call->app->db, $f);
        $mine = $cells->byStudent();
        $skills = $rows = [];
        foreach ($f->students as $user => $s) {
            $line = [];
            foreach ($mine[$user] ?? [] as $c) {
                $m = Progress::show($c['mastery']);
                if ($m['band'] === 'none' && !Counts::any($c['sum'])) {
                    continue;
                }
                $skills[$c['skill']] ??= $f->skill($c['skill']);
                $line[] = ['skill' => $skills[$c['skill']]['skill'], 'level' => $c['level'], 'questions' => $c['sum'][0], 'right_first' => $c['sum'][1],
                    'first_try' => Counts::percent($c['sum'][1], $c['sum'][0])] + $m + ['trend' => Progress::trend($c['days'])['trend']];
            }
            $rows[] = $s + ['cells' => $line];
        }
        ksort($skills);
        return Response::json($f->show() + ['skills' => array_values($skills), 'rows' => $rows, 'next' => $f->next]);
    }

    // ---------- shared ----------

    /** Counts the call, then reads the filters. */
    public static function open(Call $call, array $more = [], bool $paged = false, bool $maySafe = false): Filters
    {
        $call->app->limits->hit('report', $call->app->limits->user($call->caller->userId));
        return Filters::read($call, $more, $paged, $maySafe);
    }

    /** A line for each game. */
    public static function games(Db $db, Filters $f): array
    {
        $games = [];
        foreach (Source::gameDays($db, $f) as [$user, , $game, $questions, $right, $plays, $secs]) {
            $g = &$games[$game];
            $g ??= ['who' => [], 'questions' => 0, 'right' => 0, 'plays' => 0, 'secs' => 0];
            if ($questions > 0 || !$f->safe) {
                $g['who'][$user] = true;
            }
            $g['questions'] += $questions;
            $g['right'] += $right;
            $g['plays'] = $plays < 0 ? null : $g['plays'] + $plays;
            $g['secs'] = $secs < 0 ? null : $g['secs'] + $secs;
            unset($g);
        }
        $games = $f->safe ? self::kept($games) : $games;
        ksort($games);
        return array_map(fn ($id, $g) => ['game' => (string) $id, 'name' => self::gameName((string) $id), 'students' => count($g['who']), 'questions' => $g['questions'],
            'right_first' => $g['right'], 'first_try' => Counts::percent($g['right'], $g['questions']), 'plays' => $g['plays'], 'play_s' => $g['secs']], array_keys($games), $games);
    }

    /** Only what the totals by game know. */
    private static function gameCounts(array $total): array
    {
        return array_intersect_key($total, ['questions' => 0, 'right_first' => 0, 'first_try' => 0]);
    }

    public static function gameName(string $id): string
    {
        return self::gameNames()[$id] ?? 'Elsewhere';
    }

    /** @return array<string,string> every place a question can be asked: the games, then the rest */
    public static function gameNames(): array
    {
        static $names = null;
        return $names ??= array_column(json_decode((string) file_get_contents(__DIR__ . '/../../catalog.json'), true, 16, JSON_THROW_ON_ERROR)['games'], 'name', 'id') + self::PLACES;
    }

    private static function put(array &$groups, int|string $key, array $r, bool $days = false): void
    {
        $g = &$groups[$key];
        $g ??= ['sum' => Counts::NONE, 'days' => [], 'who' => [], 'on' => []];
        Counts::add($g['sum'], $r);
        if ($r[Source::TOTAL] > 0) {
            $g['who'][$r[Source::USER]] = true;
        }
        if ($days) {
            $g['days'][$r[Source::DAY]] ??= Counts::NONE;
            Counts::add($g['days'][$r[Source::DAY]], $r);
            $g['on'][$r[Source::DAY]] ??= [];
            if ($r[Source::TOTAL] > 0) {
                $g['on'][$r[Source::DAY]][$r[Source::USER]] = true;
            }
        }
    }

    /** Is this about somebody, but about too few to be shown on a wall? $who: the children with counted questions. */
    private static function few(array $who, array $numbers): bool
    {
        return count($who) < self::FEW && ($who || array_sum($numbers) > 0);
    }

    /**
     * For the big screen: would this filter let the class subtract its way to a few children? "Letter names and Main idea" minus "Main idea"
     * is the one child who does letter names, although both are about enough children. So the whole report is withheld when a picked skill
     * by itself, or all that a filter on skills, subject or game leaves out, is about 1 to FEW - 1 children in the same days.
     * Accepted, because no rule of this kind closes them (review 2): two date ranges typed by hand that differ by a day; and two charts, or
     * the same day in the charts of two filters, compared box by box. Whoever does that still finds no name.
     * @return array{?string, ?string} what kind of filter does it, "skills", "subject" or "game", or null: now, and in the time before
     */
    private static function tellsOn(Db $db, Filters $f): array
    {
        if (!$f->safe || $f->skillKeys === null && $f->game === null) {
            return [null, null];
        }
        [$bFrom] = $f->before();
        $from = $f->game === null || $bFrom >= $f->rawFrom ? $bFrom : $f->from;
        $groups = [[], []];                 // now, before => kind => which => ['who', 'sum']
        $add = function (string $day, string $kind, string $which, int $user, array $counts) use (&$groups, $f): void {
            $g = &$groups[$day < $f->from ? 1 : 0][$kind][$which];
            $g ??= ['who' => [], 'sum' => 0];
            $g['sum'] += array_sum($counts);
            if ($counts[0] > 0) {
                $g['who'][$user] = true;
            }
        };
        if ($f->skillKeys !== null) {
            $wide = clone $f;
            $wide->skillKeys = null;
            $picked = array_flip($f->skillKeys);
            $kind = $f->skills ? 'skills' : 'subject';
            foreach (Source::skillDays($db, $wide, $from, $f->to) as $r) {
                $counts = [$r[Source::TOTAL], $r[Source::RUSHED], $r[Source::NONE]];
                if (isset($picked[$r[Source::SKILL]])) {
                    $kind === 'skills' && $add($r[Source::DAY], $kind, (string) $r[Source::SKILL], $r[Source::USER], $counts);
                    continue;
                }
                $add($r[Source::DAY], $kind, 'the rest', $r[Source::USER], $counts);
                if ($kind === 'skills' && $f->subject !== null && ($f->skillRows[$r[Source::SKILL]]['subject'] ?? 'math') === $f->subject) {
                    $add($r[Source::DAY], $kind, 'the rest of the subject', $r[Source::USER], $counts);
                }
            }
        }
        if ($f->game !== null) {
            $wide = clone $f;
            $wide->game = null;
            $wide->from = $from;
            foreach (Source::gameDays($db, $wide) as [$user, $day, $game, $questions]) {
                $game === $f->game || $add($day, 'game', 'the rest', $user, [$questions]);
            }
        }
        $why = function (array $kinds): ?string {
            foreach ($kinds as $kind => $list) {
                foreach ($list as $g) {
                    if (self::few($g['who'], [$g['sum']])) {
                        return $kind;
                    }
                }
            }
            return null;
        };
        return [$why($groups[0]), $why($groups[1])];
    }

    /**
     * For the big screen: groups of children ("3 need help") without the number of a small one: null. So that it is not "all minus the
     * others", at least two groups lose their number, and together they are about FEW children or more: the next smallest goes too.
     * @param array<string,int> $groups
     * @return array<string,?int> 0 stays 0
     */
    private static function covered(array $groups): array
    {
        $size = array_filter($groups);
        uksort($size, fn ($a, $b) => $size[$a] <=> $size[$b] ?: strcmp($a, $b));
        $n = $sum = 0;
        foreach ($size as $key => $count) {
            if ($count >= self::FEW && ($n === 0 || $n >= 2 && $sum >= self::FEW)) {
                break;
            }
            $groups[$key] = null;
            $n++;
            $sum += $count;
        }
        return $groups;
    }

    /**
     * For the big screen: the lines that may stand there. Without those of fewer than FEW children; and when all that is left out
     * together is still about fewer than FEW, the smallest others go too, or "total minus the rest" would be those few.
     * @param array $groups key => ['who' => child => true, ...], or key => (child => true) with $of the same keys
     */
    private static function kept(array $groups, ?array $of = null): array
    {
        $who = $of === null ? array_map(fn ($g) => $g['who'], $groups) : $groups;
        $size = array_map('count', $who);
        uksort($size, fn ($a, $b) => $size[$a] <=> $size[$b] ?: strcmp((string) $a, (string) $b));      // the same in every report
        $out = [];
        $them = [];
        foreach ($size as $key => $n) {
            if ($n >= self::FEW && (!$out || count($them) >= self::FEW)) {
                break;
            }
            $out[$key] = true;
            $them += $who[$key];
        }
        return array_diff_key($groups, $out);
    }
}

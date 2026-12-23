<?php
declare(strict_types=1);

namespace SnowDay\Reports;

use SnowDay\Classes\{ClassError, Work};
use SnowDay\Core\{ApiError, Call, Response};

/**
 * The reports about one child: what was done in this class, nothing from another. App has found the child in the class; a child
 * who is not in it now is refused here (Filters::only), whatever they did before they left.
 */
final class StudentReports
{
    private const PAGE = 50;

    public static function student(Call $call): Response
    {
        $f = self::open($call);
        $db = $call->app->db;
        $user = (int) $call->student['id'];
        $bySkill = $byDay = [];
        $cells = new Cells($db, $f, function (array $r) use (&$bySkill, &$byDay, $f): void {
            $cell = &$bySkill["{$r[Source::SKILL]}:{$r[Source::LEVEL]}"][$r[Source::DAY]];
            $cell ??= Counts::NONE;
            Counts::add($cell, $r);
            foreach (['all', $f->skillRows[$r[Source::SKILL]]['subject'] ?? 'math'] as $part) {
                $byDay[$r[Source::DAY]][$part] ??= Counts::NONE;
                Counts::add($byDay[$r[Source::DAY]][$part], $r);
            }
        });

        // Skills, each with its days.
        $total = Counts::NONE;
        $skills = $levels = [];
        foreach ($cells->cells as $c) {
            for ($i = 0; $i < 9; $i++) {
                $total[$i] += $c['sum'][$i];
            }
            $days = $bySkill["{$c['skill']}:{$c['level']}"] ?? [];
            ksort($days);
            // A skill from before the range is in the list too, with no questions: its mastery still stands.
            $skills[] = $cells->show($c) + ['days' => array_map(fn ($d, $sum) => [$d, ...Counts::brief($sum)], array_keys($days), array_values($days))];
        }
        usort($skills, fn ($a, $b) => [$b['subject'], $a['strand'], $a['skill'], $a['level']] <=> [$a['subject'], $b['strand'], $b['skill'], $b['level']]);

        // Days, with what is kept for a whole day unless the report is about a part of it.
        $play = null;
        if (!$f->narrows()) {
            $play = array_fill_keys(['games', 'play_s', 'active_s', 'coins_earned', 'coins_spent', 'coins_given'], 0);
            foreach (Source::studentDays($db, $f) as $d) {
                $one = array_combine(array_keys($play), array_slice($d, 2));
                if (array_sum($one) > 0) {
                    $byDay[$d[1]]['play'] = $one;
                }
                foreach ($one as $k => $n) {
                    $play[$k] += $n;
                }
            }
        }
        ksort($byDay);
        $short = fn (array $sum): array => ['questions' => $sum[0], 'right_first' => $sum[1], 'first_try' => Counts::percent($sum[1], $sum[0])];
        $days = [];
        foreach ($byDay as $day => $d) {
            $days[] = ['day' => $day] + Counts::show($d['all'] ?? Counts::NONE) + ['math' => $short($d['math'] ?? Counts::NONE), 'ela' => $short($d['ela'] ?? Counts::NONE),
                'play' => $f->narrows() ? null : $d['play'] ?? array_fill_keys(array_keys($play), 0)];
        }

        $subjects = [];
        foreach ($f->subject === null ? ['math', 'ela'] : [$f->subject] as $subject) {
            $steps = [];
            foreach ($cells->subjects[$user][$subject] ?? [] as $level => $on) {
                $steps[] = ['level' => $level, 'level_name' => Filters::levelName($level), 'first_day' => min(array_keys($on)), 'last_day' => max(array_keys($on)),
                    'questions' => $q = array_sum(array_column($on, 0)), 'right_first' => $r = array_sum(array_column($on, 1)), 'first_try' => Counts::percent($r, $q)];
            }
            usort($steps, fn ($a, $b) => [$a['first_day'], $a['level']] <=> [$b['first_day'], $b['level']]);
            $subjects[] = ['subject' => $subject] + $cells->subject($user, $subject) + ['levels' => $steps];
        }

        $before = null;
        [$bFrom, $bTo] = $f->before();
        if ($f->game === null || $bFrom >= $f->rawFrom) {
            $sum = Counts::NONE;
            foreach (Source::skillDays($db, $f, $bFrom, $bTo) as $r) {
                Counts::add($sum, $r);
            }
            $before = ['from' => $bFrom, 'to' => $bTo] + Counts::show($sum);
            $before['no_answer'] = $f->rawFrom > $bFrom ? null : $before['no_answer'];      // those of the older days are not known any more
        }
        return Response::json(['student' => $f->students[$user]] + $f->show() + ['totals' => Counts::show($total), 'before' => $before, 'active_days' => $cells->activeDays($user),
            'play' => $play, 'subjects' => $subjects, 'strongest' => self::pick($skills, true), 'next_steps' => self::pick($skills, false), 'columns' => ['day', ...Counts::COLUMNS],
            'skills' => $skills, 'days' => $days, 'games' => array_map(fn ($g) => array_diff_key($g, ['students' => 0]), ClassReports::games($db, $f)), 'games_from' => $f->gamesFrom()]);
    }

    /** The single questions, newest first: what was asked, what the child chose, what was right. As long as they are kept. */
    public static function answers(Call $call): Response
    {
        $q = $call->request->query;
        $f = self::open($call, ['after', 'limit']);
        $after = $q['after'] ?? '';
        $limit = $q['limit'] ?? (string) self::PAGE;
        if (!is_string($after) || !preg_match('/^([0-9a-f]{32})?$/D', $after)) {
            throw ApiError::of('invalid', null, ['after' => 'Send "next" of the page before.']);
        }
        if (!is_string($limit) || !preg_match('/^\d{1,3}$/D', $limit) || $limit < 1 || $limit > 100) {
            throw ApiError::of('invalid', null, ['limit' => 'This must be a whole number from 1 to 100.']);
        }
        $rows = $f->skillKeys === [] ? [] : $call->app->db->all(Source::answersSql($f, $after !== ''), [(int) $call->student['id'], $f->classId, $f->from, $f->to,
            ...($after === '' ? [] : [hex2bin($after)]), ...Source::narrowing($f), ...($f->game === null ? [] : [$f->game]), (int) $limit + 1]);
        $more = count($rows) > (int) $limit;
        $rows = array_slice($rows, 0, (int) $limit);
        return Response::json(['student' => $f->students[(int) $call->student['id']]] + $f->show() + ['answers' => array_map(fn ($a) => self::answer($f, $a), $rows),
            'next' => $more ? bin2hex(end($rows)['eid']) : null]);
    }

    private static function answer(Filters $f, array $a): array
    {
        return ['at' => Work::ms($a['occurred_at']), 'day' => $a['local_day']] + $f->skill((int) $a['skill_key'], (int) $a['question_grade']) + [
            'question' => $a['question_text'], 'choices' => $a['choices'] === null ? null : json_decode($a['choices'], true), 'right_answer' => $a['right_answer'],
            'picked' => $a['picked'], 'second_picked' => $a['second_picked'], 'mistakes' => array_values(array_filter([$a['error_tag'], $a['error_tag2']])),
            'result' => match (true) {
                (bool) $a['no_answer'] => 'no_answer',
                (bool) $a['correct_first'] => 'right_first',
                (bool) $a['final'] => 'right_second',
                default => 'wrong',
            },
            'tries' => $a['attempts'], 'rushed' => (bool) $a['rushed'], 'timed_out' => (bool) $a['timed_out'],
            // In no total: practice inside a lesson, and finding a child's level.
            'counts' => !$a['no_answer'] && !$a['rushed'] && !in_array($a['ctx'], ['lesson', 'placement'], true), 'kind' => $a['ctx'],
            'answer_s' => $a['response_ms'] === null ? null : round($a['response_ms'] / 1000, 1), 'hints' => $a['hints_used'], 'whiteboard' => (bool) $a['whiteboard'],
            'read_aloud' => (bool) $a['read_aloud'], 'game' => $a['game_id'], 'game_name' => ClassReports::gameName($a['game_id'])];
    }

    private static function open(Call $call, array $more = []): Filters
    {
        if ($call->student['enrollment'] !== 'active') {
            throw ClassError::of('not_in_class');
        }
        if (isset($call->request->query['students'])) {
            throw ApiError::of('invalid', null, ['students' => 'This report is about one child already.']);
        }
        return ClassReports::open($call, $more)->only((int) $call->student['id']);
    }

    /** Up to three skills to say something about: the best of those that go well, or the weakest of those that do not. */
    private static function pick(array $skills, bool $best): array
    {
        $of = array_filter($skills, fn ($s) => in_array($s['mastery']['band'] ?? '', $best ? ['ontrack', 'mastered'] : ['help', 'getting'], true));
        usort($of, fn ($a, $b) => $best ? $b['mastery']['score'] <=> $a['mastery']['score'] : $a['mastery']['score'] <=> $b['mastery']['score']);
        return array_map(fn ($s) => ['skill' => $s['skill'], 'name' => $s['name'], 'level' => $s['level'], 'level_name' => $s['level_name'], 'band' => $s['mastery']['band']], array_slice($of, 0, 3));
    }
}

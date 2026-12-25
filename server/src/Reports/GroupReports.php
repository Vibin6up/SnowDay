<?php
declare(strict_types=1);

namespace SnowDay\Reports;

use SnowDay\Core\{ApiError, Call, Db, Response};
use SnowDay\Settings\SkillList;
use SnowDay\Sync\Catalog;

/**
 * 2-minute teacher small-group recommendations (Plan 3.3, D116).
 * Clusters students by skill and dominant non-null error_tag over the last 14 days (respecting Filters::RAW_DAYS),
 * excluding rushed, unanswered, odd-flagged, lesson, and placement rows.
 * safe=1 enforces strict projector privacy: no student names/ids, no level/level_name/standard_code,
 * raw skill ids replaced with Filters::code(), groups < ClassReports::FEW (5) suppressed, and complement
 * suppression applied so remaining groups cannot subtract down to 1-4 children.
 */
final class GroupReports
{
    public const CLUSTER_DAYS = 14;
    public const MIN_STUDENTS = 2;
    public const MAX_GROUPS = 5;

    /**
     * Plain-English misconception labels, step focus cues, and 2-minute mini-lesson prompts
     * covering Catalog::MISTAKES plus L-08/L-19 solution-step tags and the "other" fallback.
     * @var array<string,array{label:string, step_focus:string, prompt:string}>
     */
    private const TAG_SCRIPTS = [
        'near_fact' => [
            'label' => 'Close math fact',
            'step_focus' => 'Check the anchor fact first',
            'prompt' => 'Anchor on one known fact (like x5 or doubles), then adjust up or down by one group before choosing.',
        ],
        'no_regroup' => [
            'label' => 'Skipped regrouping',
            'step_focus' => 'Bundle tens before adding',
            'prompt' => 'Model one problem with tens and ones: trade 10 ones for 1 ten (or borrow 1 ten) before writing the total.',
        ],
        'added_before_dividing' => [
            'label' => 'Wrong order of steps',
            'step_focus' => 'Divide or multiply before adding',
            'prompt' => 'Circle the grouping or x/÷ part first. Read the sentence aloud to check which action happens first.',
        ],
        'off_by_one' => [
            'label' => 'Off by one',
            'step_focus' => 'Count each jump, not the tick marks',
            'prompt' => 'Touch-count jumps on a quick number line starting at 0, then ask whether the starting spot got counted twice.',
        ],
        'place_value' => [
            'label' => 'Place value mix-up',
            'step_focus' => 'Line up ones, tens, and hundreds',
            'prompt' => 'Draw three quick columns (H | T | O) and place each digit before solving. Ask what each digit is worth.',
        ],
        'reversed' => [
            'label' => 'Swapped numbers or order',
            'step_focus' => 'Check which number starts',
            'prompt' => 'Read the problem left to right and point to the starting amount. Compare the order of digits or operands aloud.',
        ],
        'wrong_operation' => [
            'label' => 'Picked the wrong operation',
            'step_focus' => 'Match the story action to +, -, x, or ÷',
            'prompt' => 'Cover the numbers and act out the story: joining, taking away, equal groups, or fair sharing? Then pick the symbol.',
        ],
        'guess' => [
            'label' => 'Quick guess',
            'step_focus' => 'Show one quick step before answering',
            'prompt' => 'Have students whisper or jot one reason their choice makes sense and cross out one choice that cannot fit.',
        ],
        'extra_number' => [
            'label' => 'Used an extra number',
            'step_focus' => 'Cross out unused info first',
            'prompt' => 'Model separating the extra number first: underline the question, list only the facts it needs, and cross out the rest.',
        ],
        'missed_step' => [
            'label' => 'Stopped one step early',
            'step_focus' => 'Finish the second step',
            'prompt' => 'Mark the final question with a dot. After Step 1, reread and ask: "Does this number answer what they asked?"',
        ],
        'unit_mismatch' => [
            'label' => 'Mixed up units',
            'step_focus' => 'Match units before solving',
            'prompt' => 'Circle the unit word after each number (inches/feet, minutes/hours). Convert so both numbers match before operating.',
        ],
        'remainder_drop' => [
            'label' => 'Dropped the remainder',
            'step_focus' => 'Check what is left over',
            'prompt' => 'Draw fair shares and circle the leftovers. Ask: "What happens to the extra items in this story?"',
        ],
        'remainder_ignore' => [
            'label' => 'Ignored the remainder',
            'step_focus' => 'Decide to round up, keep, or drop',
            'prompt' => 'Read the final question with the leftover in hand: do we need one more container, full groups only, or the extra amount?',
        ],
        'other' => [
            'label' => 'Common slip on this skill',
            'step_focus' => 'Walk through one worked step',
            'prompt' => 'Work one example together aloud, pausing at each step so students explain how they got the next number.',
        ],
    ];

    /** Allowed tags beyond Catalog::MISTAKES (from Branch 5 L-08/L-19 solution steps). */
    private const STEP_TAGS = ['extra_number', 'missed_step', 'unit_mismatch', 'remainder_drop', 'remainder_ignore'];

    /** GET /teacher/classes/{cid}/reports/groups */
    public static function groups(Call $call): Response
    {
        $f = ClassReports::open($call, [], false, true);
        return Response::json($f->show() + self::groupsData($call->app->db, $f));
    }

    /**
     * Plain-English metadata for a mistake tag. Unknown values always normalize to "other".
     * @return array{tag:string, label:string, step_focus:string, prompt:string}
     */
    public static function describeTag(?string $tag): array
    {
        $norm = self::normalizeTag($tag);
        return ['tag' => $norm] + self::TAG_SCRIPTS[$norm];
    }

    /** @return array<string,mixed> */
    public static function groupsData(Db $db, Filters $f): array
    {
        $clusterTo = $f->to;
        $clusterFrom = max($f->from, $f->rawFrom, Filters::plus($clusterTo, 1 - self::CLUSTER_DAYS));
        $gamesFrom = $f->gamesFrom();

        if (!$f->students || $f->skillKeys === [] || $clusterFrom > $clusterTo) {
            return [
                'window' => ['from' => $clusterFrom, 'to' => $clusterTo, 'days' => self::CLUSTER_DAYS],
                'active_students' => 0,
                'min_students' => $f->safe ? ClassReports::FEW : self::MIN_STUDENTS,
                'rows' => [],
                'withheld' => 0,
                'few' => false,
                'few_why' => null,
                'games_from' => $gamesFrom,
            ];
        }

        // 1. Active cohort from daily_student_stats (14-day window).
        $activeUsers = [];
        $dailySql = 'SELECT user_id, local_day, answers, right_first FROM daily_student_stats
            WHERE user_id IN (' . self::marks($f->students) . ') AND local_day BETWEEN ? AND ? AND class_id = ?
            ORDER BY user_id, local_day LIMIT ' . (Source::MOST_ROWS + 1);
        $dailyVals = [...array_keys($f->students), $clusterFrom, $clusterTo, $f->classId];
        foreach (self::stream($db, $dailySql, $dailyVals) as [$user, , $answers]) {
            if ((int) $answers > 0) {
                $activeUsers[(int) $user] = true;
            }
        }

        // 2. Counted answer_events aggregated per (user, skill, level, error_tag).
        //    Includes error_tag IS NULL rows so firstTryRate reflects all counted attempts on the skill.
        $ansSql = 'SELECT a.user_id, a.skill_key, a.question_grade, a.error_tag, COUNT(*), SUM(a.correct_first)
            FROM answer_events a
            WHERE a.class_id = ? AND a.local_day BETWEEN ? AND ?
              AND a.user_id IN (' . self::marks($f->students) . ')'
            . self::narrow($f)
            . ($f->game === null ? '' : ' AND a.game_id = ?')
            . " AND a.no_answer = 0 AND a.rushed = 0 AND a.ctx NOT IN ('lesson', 'placement') AND a.flags % 2 = 0"
            . ' GROUP BY a.user_id, a.skill_key, a.question_grade, a.error_tag'
            . ' LIMIT ' . (Source::MOST_ROWS + 1);
        $ansVals = [$f->classId, $clusterFrom, $clusterTo, ...array_keys($f->students), ...Source::narrowing($f), ...($f->game === null ? [] : [$f->game])];

        /** @var array<int,array<int,array{questions:int, right:int, levels:array<int,int>, tags:array<string,int>}>> */
        $perUserSkill = [];
        foreach (self::stream($db, $ansSql, $ansVals) as [$user, $skillKey, $level, $rawTag, $cnt, $rf]) {
            $u = (int) $user;
            $sk = (int) $skillKey;
            $lv = (int) $level;
            $n = (int) $cnt;
            $right = (int) $rf;
            $activeUsers[$u] = true;

            $cell = &$perUserSkill[$u][$sk];
            $cell ??= ['questions' => 0, 'right' => 0, 'levels' => [], 'tags' => []];
            $cell['questions'] += $n;
            $cell['right'] += $right;
            $cell['levels'][$lv] = ($cell['levels'][$lv] ?? 0) + $n;
            if ($rawTag !== null && trim((string) $rawTag) !== '') {
                $norm = self::normalizeTag((string) $rawTag);
                $cell['tags'][$norm] = ($cell['tags'][$norm] ?? 0) + $n;
            }
            unset($cell);
        }

        // 3. Assign each student to their dominant error_tag per skill (deterministic tie-break: tag asc).
        /** @var array<string,array{skill:int, tag:string, who:array<int,true>, questions:int, right:int, levels:array<int,int>}> */
        $clusters = [];
        foreach ($perUserSkill as $u => $skills) {
            foreach ($skills as $sk => $cell) {
                if (!$cell['tags']) {
                    continue;
                }
                $domTag = self::dominantTag($cell['tags']);
                $key = "$sk:$domTag";
                $g = &$clusters[$key];
                $g ??= ['skill' => $sk, 'tag' => $domTag, 'who' => [], 'questions' => 0, 'right' => 0, 'levels' => []];
                $g['who'][$u] = true;
                $g['questions'] += $cell['questions'];
                $g['right'] += $cell['right'];
                foreach ($cell['levels'] as $lv => $n) {
                    $g['levels'][$lv] = ($g['levels'][$lv] ?? 0) + $n;
                }
                unset($g);
            }
        }

        // 4. Privacy suppression (D116):
        //    - safe=1 checks filter complement (tellsOn), total active cohort < FEW, and kept() complement suppression
        //      across all clusters (including size 1..4) so remaining groups never subtract down to 1..4 children.
        //    - safe=0 keeps actionable groups with >= MIN_STUDENTS (2).
        $why = $f->safe ? self::tellsOn($db, $f, $clusterFrom, $clusterTo) : null;
        $activeFew = $f->safe && $activeUsers && count($activeUsers) < ClassReports::FEW;
        $allCount = $f->safe ? count($clusters) : count(array_filter($clusters, fn (array $g): bool => count($g['who']) >= self::MIN_STUDENTS));
        if ($why !== null || $activeFew) {
            $kept = [];
        } elseif ($f->safe) {
            $kept = self::kept($clusters);
        } else {
            $kept = array_filter($clusters, fn (array $g): bool => count($g['who']) >= self::MIN_STUDENTS);
        }
        $withheld = $f->safe ? ($allCount - count($kept)) : 0;
        $few = $why !== null || $activeFew || ($f->safe && !$kept && $allCount > 0);

        // 5. Rank by impact = studentCount * (1 - firstTryRate), then studentCount, questions, name, tag.
        $ranked = [];
        $allSkills = SkillList::all();
        foreach ($kept as $g) {
            $studentCount = count($g['who']);
            $questions = $g['questions'];
            $right = $g['right'];
            $firstTryRate = $questions > 0 ? ($right / $questions) : 0.0;
            $impact = $studentCount * (1.0 - $firstTryRate);
            $rawSkill = $f->skillRows[$g['skill']] ?? ['id' => 'unknown', 'subject' => 'math', 'name' => 'Unknown skill', 'strand' => null];
            $ranked[] = [
                'g' => $g,
                'raw_id' => $rawSkill['id'],
                'name' => $rawSkill['name'],
                'student_count' => $studentCount,
                'questions' => $questions,
                'right' => $right,
                'impact' => $impact,
            ];
        }
        usort($ranked, static function (array $a, array $b): int {
            $cmp = $b['impact'] <=> $a['impact'];
            if ($cmp !== 0 && abs($b['impact'] - $a['impact']) > 1e-9) {
                return $cmp;
            }
            return [$b['student_count'], $b['questions'], $a['name'], $a['g']['tag']]
                <=> [$a['student_count'], $a['questions'], $b['name'], $b['g']['tag']];
        });
        $ranked = array_slice($ranked, 0, self::MAX_GROUPS);

        // 6. Shape output cards (strictly stripping PII & grade-identifying metadata when safe=1).
        $out = [];
        foreach ($ranked as $item) {
            $g = $item['g'];
            $meta = self::describeTag($g['tag']);
            $skillInfo = $f->skill($g['skill']);
            $card = [
                'id' => $f->safe ? hash('fnv1a32', "group:{$item['raw_id']}:{$g['tag']}") : "{$item['raw_id']}:{$g['tag']}",
                'skill' => $skillInfo['skill'],
                'name' => $skillInfo['name'],
                'subject' => $skillInfo['subject'],
                'strand' => $skillInfo['strand'],
                'error_tag' => $meta['tag'],
                'label' => $meta['label'],
                'step_focus' => $meta['step_focus'],
                'two_min_prompt' => $meta['prompt'],
                'students' => null,
                'student_count' => $item['student_count'],
                'questions' => $item['questions'],
                'right_first' => $item['right'],
                'first_try' => Counts::percent($item['right'], $item['questions']),
                'games_from' => $gamesFrom,
            ];
            if (!$f->safe) {
                $domLevel = self::dominantLevel($g['levels']);
                $students = array_values(array_intersect_key($f->students, $g['who']));
                usort($students, fn (array $a, array $b): int => strcasecmp($a['name'], $b['name']) ?: strcmp($a['id'], $b['id']));
                $card['level'] = $domLevel;
                $card['level_name'] = Filters::levelName($domLevel);
                $card['standard_code'] = $allSkills[$item['raw_id']]['codes'][$domLevel] ?? null;
                $card['students'] = $students;
                $card['impact'] = round($item['impact'], 2);
            }
            $out[] = $card;
        }

        return [
            'window' => ['from' => $clusterFrom, 'to' => $clusterTo, 'days' => self::CLUSTER_DAYS],
            'active_students' => ($f->safe && $few) ? null : count($activeUsers),
            'min_students' => $f->safe ? ClassReports::FEW : self::MIN_STUDENTS,
            'rows' => $out,
            'withheld' => $withheld,
            'few' => $few,
            'few_why' => $why,
            'games_from' => $gamesFrom,
        ];
    }

    private static function normalizeTag(?string $tag): string
    {
        if ($tag === null) {
            return 'other';
        }
        $clean = trim($tag);
        if (in_array($clean, Catalog::MISTAKES, true) || in_array($clean, self::STEP_TAGS, true)) {
            return $clean;
        }
        return 'other';
    }

    /** @param array<string,int> $tags */
    private static function dominantTag(array $tags): string
    {
        uksort($tags, fn (string $a, string $b): int => $tags[$b] <=> $tags[$a] ?: strcmp($a, $b));
        return (string) array_key_first($tags);
    }

    /** @param array<int,int> $levels */
    private static function dominantLevel(array $levels): int
    {
        uksort($levels, fn (int $a, int $b): int => $levels[$b] <=> $levels[$a] ?: $a <=> $b);
        return (int) array_key_first($levels);
    }

    /**
     * Exact mirror of ClassReports::kept() (private in ClassReports.php, kept unedited here):
     * suppresses every group < ClassReports::FEW (5) and any smallest remaining group(s) while
     * the union of suppressed students is still 1..FEW-1.
     * @param array<string,array{who:array<int,true>}> $groups
     * @return array<string,array{who:array<int,true>}>
     */
    private static function kept(array $groups): array
    {
        $who = array_map(fn (array $g): array => $g['who'], $groups);
        $size = array_map('count', $who);
        uksort($size, fn ($a, $b): int => $size[$a] <=> $size[$b] ?: strcmp((string) $a, (string) $b));
        $out = [];
        $them = [];
        foreach ($size as $key => $n) {
            if ($n >= ClassReports::FEW && (!$out || count($them) >= ClassReports::FEW)) {
                break;
            }
            $out[$key] = true;
            $them += $who[$key];
        }
        return array_diff_key($groups, $out);
    }

    /**
     * Projector filter-complement guard (mirrors ClassReports::tellsOn): if filtering by subject,
     * skills, or game leaves 1..FEW-1 students in any picked or excluded bucket over the same window,
     * withhold the entire report so subtraction cannot isolate a small group.
     */
    private static function tellsOn(Db $db, Filters $f, string $from, string $to): ?string
    {
        if (!$f->safe || ($f->skillKeys === null && $f->game === null) || !$f->students || $from > $to) {
            return null;
        }
        $buckets = [];
        $add = function (string $kind, string $which, int $user) use (&$buckets): void {
            $buckets[$kind][$which][$user] = true;
        };
        if ($f->skillKeys !== null) {
            $picked = array_flip($f->skillKeys);
            $kind = $f->skills ? 'skills' : 'subject';
            $sql = 'SELECT DISTINCT a.user_id, a.skill_key FROM answer_events a
                WHERE a.class_id = ? AND a.local_day BETWEEN ? AND ?
                  AND a.user_id IN (' . self::marks($f->students) . ')'
                . ($f->game === null ? '' : ' AND a.game_id = ?')
                . " AND a.no_answer = 0 AND a.rushed = 0 AND a.ctx NOT IN ('lesson', 'placement') AND a.flags % 2 = 0"
                . ' LIMIT ' . (Source::MOST_ROWS + 1);
            $vals = [$f->classId, $from, $to, ...array_keys($f->students), ...($f->game === null ? [] : [$f->game])];
            foreach (self::stream($db, $sql, $vals) as [$user, $skillKey]) {
                $u = (int) $user;
                $sk = (int) $skillKey;
                if (isset($picked[$sk])) {
                    if ($kind === 'skills') {
                        $add($kind, (string) $sk, $u);
                    }
                    continue;
                }
                $add($kind, 'the rest', $u);
                if ($kind === 'skills' && $f->subject !== null && ($f->skillRows[$sk]['subject'] ?? 'math') === $f->subject) {
                    $add($kind, 'the rest of the subject', $u);
                }
            }
        }
        if ($f->game !== null) {
            $sql = 'SELECT DISTINCT a.user_id, a.game_id FROM answer_events a
                WHERE a.class_id = ? AND a.local_day BETWEEN ? AND ?
                  AND a.user_id IN (' . self::marks($f->students) . ')'
                . " AND a.no_answer = 0 AND a.rushed = 0 AND a.ctx NOT IN ('lesson', 'placement') AND a.flags % 2 = 0"
                . ' LIMIT ' . (Source::MOST_ROWS + 1);
            $vals = [$f->classId, $from, $to, ...array_keys($f->students)];
            foreach (self::stream($db, $sql, $vals) as [$user, $game]) {
                if ((string) $game !== $f->game) {
                    $add('game', 'the rest', (int) $user);
                }
            }
        }
        foreach ($buckets as $kind => $list) {
            foreach ($list as $who) {
                $n = count($who);
                if ($n > 0 && $n < ClassReports::FEW) {
                    return $kind;
                }
            }
        }
        return null;
    }

    private static function narrow(Filters $f): string
    {
        return ($f->skillKeys === null ? '' : ' AND a.skill_key IN (' . self::marks($f->skillKeys) . ')')
            . ($f->levels ? ' AND a.question_grade IN (' . self::marks($f->levels) . ')' : '');
    }

    private static function marks(array $of): string
    {
        return implode(',', array_fill(0, max(1, count($of)), '?'));
    }

    /** @return \Generator<list<mixed>> */
    private static function stream(Db $db, string $sql, array $values): \Generator
    {
        $st = $db->pdo()->prepare($sql);
        $st->execute($values);
        $n = 0;
        while ($row = $st->fetch(\PDO::FETCH_NUM)) {
            if (++$n > Source::MOST_ROWS) {
                $st->closeCursor();
                throw ApiError::of('invalid', null, ['from' => 'That is too much for one report. Pick fewer days or fewer students.']);
            }
            yield $row;
        }
    }
}

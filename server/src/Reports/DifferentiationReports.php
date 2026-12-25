<?php
declare(strict_types=1);

namespace SnowDay\Reports;

use SnowDay\Core\{ApiError, Call, Db, Response};
use SnowDay\Settings\SkillList;
use SnowDay\Sync\Catalog;

/**
 * Teacher Differentiation Hub (Wave 3 #10, D116 projector privacy).
 * Classifies active students from daily_student_stats + answer_events over a 14-day window
 * (clamped to Filters::RAW_DAYS and excluding lesson/placement ctx, unanswered, and odd-flagged rows)
 * into 4 actionable buckets: reteach, enrichment, rushing, and growing.
 *
 * safe=1 enforces strict projector privacy:
 *   - strips all student names, IDs, levels, level_names, standard_codes, and raw skill IDs
 *   - suppresses any bucket < ClassReports::FEW (5) plus complement suppression (matching ClassReports::covered())
 *   - suppresses filter-slice complements via tellsOn() and masks sparse (<5) per-day trend points
 *   - nulls active_students and actions whenever safe=1 hides any bucket so counts cannot be subtracted
 */
final class DifferentiationReports
{
    public const WINDOW_DAYS = 14;
    public const BUCKETS = ['reteach', 'enrichment', 'rushing', 'growing'];

    public const RETEACH_MIN_TRIES = 6;
    public const RETEACH_MAX_FIRST_TRY = 60;
    public const RETEACH_REPEAT_TAG_COUNT = 2;
    public const DECLINE_MIN_HALF = 3;

    public const ENRICH_MIN_TRIES = 12;
    public const ENRICH_MIN_FIRST_TRY = 92;
    public const ENRICH_MAX_RUSHED_PCT = 15;
    public const ENRICH_MAX_AVG_MS = 12_000;

    public const RUSHING_MIN_TRIES = 8;
    public const RUSHING_MIN_SHARE = 35;

    private const TREND_MIN_HALF = 5;
    private const TREND_MOVE_POINTS = 10;
    private const STEP_TAGS = ['extra_number', 'missed_step', 'unit_mismatch', 'remainder_drop', 'remainder_ignore'];

    /** @var array<string,string> */
    private const TAG_LABELS = [
        'near_fact' => 'Close math fact',
        'no_regroup' => 'Skipped regrouping',
        'added_before_dividing' => 'Wrong order of steps',
        'off_by_one' => 'Off by one',
        'place_value' => 'Place value mix-up',
        'reversed' => 'Swapped numbers or order',
        'wrong_operation' => 'Picked the wrong operation',
        'guess' => 'Quick guess',
        'extra_number' => 'Used an extra number',
        'missed_step' => 'Stopped one step early',
        'unit_mismatch' => 'Mixed up units',
        'remainder_drop' => 'Dropped the remainder',
        'remainder_ignore' => 'Ignored the remainder',
        'other' => 'Common slip on this skill',
    ];

    /** @var array<string,array{label:string, why:string, next_step:string}> */
    private const BUCKET_META = [
        'reteach' => [
            'label' => 'Needs Reteach',
            'why' => 'Missed the same kind of step a few times, or got fewer than 3 out of 5 right on the first try over 6+ questions.',
            'next_step' => 'Set this skill to Focus or Review for these students and walk through one example together.',
        ],
        'enrichment' => [
            'label' => 'Ready for Enrichment',
            'why' => 'Got nearly every question right on the first try at a comfortable, unhurried pace over 12+ questions.',
            'next_step' => 'Add a stretch skill or move these students up one step.',
        ],
        'rushing' => [
            'label' => 'Rushing Check-in',
            'why' => 'Answered quickly before reading carefully on more than a third of recent questions (8+ tries).',
            'next_step' => 'Check in on pacing and ask students to explain one quick step before answering.',
        ],
        'growing' => [
            'label' => 'Steady Growth',
            'why' => 'Making steady progress with a comfortable pace and no repeated mix-ups.',
            'next_step' => 'Keep the current routine going and celebrate consistent effort.',
        ],
    ];

    /** GET /teacher/classes/{cid}/reports/differentiation */
    public static function differentiation(Call $call): Response
    {
        $f = ClassReports::open($call, [], false, true);
        return Response::json($f->show() + self::differentiationData($call->app->db, $f));
    }

    /** @return array<string,mixed> */
    public static function differentiationData(Db $db, Filters $f): array
    {
        $windowTo = $f->to;
        $windowFrom = max($f->from, $f->rawFrom, Filters::plus($windowTo, 1 - self::WINDOW_DAYS));
        $gamesFrom = $f->gamesFrom();

        if (!$f->students || $f->skillKeys === [] || $windowFrom > $windowTo) {
            return [
                'window' => ['from' => $windowFrom, 'to' => $windowTo, 'days' => self::WINDOW_DAYS],
                'active_students' => 0,
                'min_students' => $f->safe ? ClassReports::FEW : 1,
                'counts' => array_fill_keys(self::BUCKETS, 0),
                'buckets' => array_map(fn (string $b): array => self::emptyBucket($b, $f->safe), self::BUCKETS),
                'trend' => [],
                'withheld' => 0,
                'few' => false,
                'few_why' => null,
                'games_from' => $gamesFrom,
            ];
        }

        $dayList = self::dayList($windowFrom, $windowTo);
        $midIndex = intdiv(count($dayList), 2);
        $midDay = $dayList[$midIndex] ?? $windowFrom;

        // 1. Active cohort from daily_student_stats (14-day window).
        $activeUsers = [];
        $dailySql = 'SELECT user_id, local_day, answers, right_first FROM daily_student_stats
            WHERE user_id IN (' . self::marks($f->students) . ') AND local_day BETWEEN ? AND ? AND class_id = ?
            ORDER BY user_id, local_day LIMIT ' . (Source::MOST_ROWS + 1);
        $dailyVals = [...array_keys($f->students), $windowFrom, $windowTo, $f->classId];
        foreach (self::stream($db, $dailySql, $dailyVals) as [$user, , $answers]) {
            if ((int) $answers > 0) {
                $activeUsers[(int) $user] = true;
            }
        }

        // 2. Raw answer_events (respecting 90-day retention, excluding lesson/placement ctx, unanswered, odd-flagged).
        //    Includes rushed rows so rushed share is computed accurately against total attempts (counted + rushed).
        $ansSql = 'SELECT a.user_id, a.local_day, a.skill_key, a.question_grade, a.correct_first, a.rushed, a.response_ms, a.error_tag
            FROM answer_events a
            WHERE a.class_id = ? AND a.local_day BETWEEN ? AND ?
              AND a.user_id IN (' . self::marks($f->students) . ')'
            . self::narrow($f)
            . ($f->game === null ? '' : ' AND a.game_id = ?')
            . " AND a.no_answer = 0 AND a.ctx NOT IN ('lesson', 'placement') AND a.flags % 2 = 0"
            . ' ORDER BY a.user_id, a.local_day LIMIT ' . (Source::MOST_ROWS + 1);
        $ansVals = [$f->classId, $windowFrom, $windowTo, ...array_keys($f->students), ...Source::narrowing($f), ...($f->game === null ? [] : [$f->game])];

        /** @var array<int,array<string,mixed>> */
        $perUser = [];
        foreach (self::stream($db, $ansSql, $ansVals) as [$user, $day, $skillKey, $grade, $okFirst, $rushed, $respMs, $rawTag]) {
            $u = (int) $user;
            $d = (string) $day;
            $sk = (int) $skillKey;
            $lv = (int) $grade;
            $ok = (int) $okFirst === 1;
            $isRushed = (int) $rushed === 1;
            $ms = $respMs === null ? null : max(0, (int) $respMs);

            $activeUsers[$u] = true;
            $st = &$perUser[$u];
            $st ??= [
                'counted' => 0,
                'right' => 0,
                'rushed' => 0,
                'timed_ms' => 0,
                'timed_count' => 0,
                'recent_counted' => 0,
                'recent_right' => 0,
                'earlier_counted' => 0,
                'earlier_right' => 0,
                'days' => [],
                'skills' => [],
                'levels' => [],
                'tag_pairs' => [],
            ];
            $st['days'][$d] ??= ['q' => 0, 'r' => 0, 'rush' => 0];
            if ($isRushed) {
                $st['rushed']++;
                $st['days'][$d]['rush']++;
                unset($st);
                continue;
            }

            $st['counted']++;
            $st['days'][$d]['q']++;
            if ($ok) {
                $st['right']++;
                $st['days'][$d]['r']++;
            }
            if ($d >= $midDay) {
                $st['recent_counted']++;
                if ($ok) {
                    $st['recent_right']++;
                }
            } else {
                $st['earlier_counted']++;
                if ($ok) {
                    $st['earlier_right']++;
                }
            }
            if ($ms !== null) {
                $st['timed_ms'] += $ms;
                $st['timed_count']++;
            }

            $st['levels'][$lv] = ($st['levels'][$lv] ?? 0) + 1;
            $sc = &$st['skills'][$sk];
            $sc ??= ['q' => 0, 'r' => 0, 'levels' => [], 'tags' => []];
            $sc['q']++;
            if ($ok) {
                $sc['r']++;
            }
            $sc['levels'][$lv] = ($sc['levels'][$lv] ?? 0) + 1;

            if (!$ok && $rawTag !== null && trim((string) $rawTag) !== '') {
                $norm = self::normalizeTag((string) $rawTag);
                $sc['tags'][$norm] = ($sc['tags'][$norm] ?? 0) + 1;
                $pairKey = "$sk:$norm";
                $st['tag_pairs'][$pairKey] = ($st['tag_pairs'][$pairKey] ?? 0) + 1;
            }
            unset($sc, $st);
        }

        // 3. Classify every active student into exactly one bucket.
        /** @var array<string,array<int,array<string,mixed>>> */
        $grouped = array_fill_keys(self::BUCKETS, []);
        $allSkills = SkillList::all();
        foreach (array_keys($activeUsers) as $u) {
            if (!isset($f->students[$u])) {
                continue;
            }
            $st = $perUser[$u] ?? [
                'counted' => 0,
                'right' => 0,
                'rushed' => 0,
                'timed_ms' => 0,
                'timed_count' => 0,
                'recent_counted' => 0,
                'recent_right' => 0,
                'earlier_counted' => 0,
                'earlier_right' => 0,
                'days' => [],
                'skills' => [],
                'levels' => [],
                'tag_pairs' => [],
            ];
            $info = self::classify($u, $st, $f, $allSkills, $dayList);
            $grouped[$info['bucket']][$u] = $info;
        }

        // 4. Privacy suppression (D116):
        //    - tellsOn guard on subject/skills/game filters
        //    - total active cohort < ClassReports::FEW (5)
        //    - complement suppression across the 4 buckets (matching ClassReports::covered())
        $why = $f->safe ? self::tellsOn($db, $f, $windowFrom, $windowTo) : null;
        $rawCounts = [];
        foreach (self::BUCKETS as $b) {
            $rawCounts[$b] = count($grouped[$b]);
        }
        $totalActive = array_sum($rawCounts);
        $activeFew = $f->safe && $totalActive > 0 && $totalActive < ClassReports::FEW;

        if ($why !== null || $activeFew) {
            $shownCounts = array_fill_keys(self::BUCKETS, null);
        } elseif ($f->safe) {
            $shownCounts = self::covered($rawCounts);
        } else {
            $shownCounts = $rawCounts;
        }

        $withheld = 0;
        $nonZeroBuckets = 0;
        foreach (self::BUCKETS as $b) {
            if ($rawCounts[$b] > 0) {
                $nonZeroBuckets++;
            }
            if ($shownCounts[$b] === null && $rawCounts[$b] > 0) {
                $withheld++;
            }
        }
        $few = $why !== null || $activeFew || ($f->safe && $nonZeroBuckets > 0 && $withheld === $nonZeroBuckets);

        // 5. Build per-bucket summaries and per-day trends (with safe=1 day-level subtraction guard).
        $bucketRows = [];
        $unmaskedDayUsersByDay = array_fill_keys($dayList, 0);
        $allDayTotals = [];
        foreach ($dayList as $d) {
            $allDayTotals[$d] = ['q' => 0, 'r' => 0, 'rush' => 0, 'who' => []];
        }
        foreach ($grouped as $members) {
            foreach ($members as $u => $info) {
                foreach ($dayList as $d) {
                    $cell = $info['days'][$d] ?? null;
                    if ($cell !== null && ($cell['q'] > 0 || $cell['rush'] > 0)) {
                        $allDayTotals[$d]['q'] += $cell['q'];
                        $allDayTotals[$d]['r'] += $cell['r'];
                        $allDayTotals[$d]['rush'] += $cell['rush'];
                        $allDayTotals[$d]['who'][$u] = true;
                    }
                }
            }
        }

        foreach (self::BUCKETS as $b) {
            $members = $grouped[$b];
            $suppressed = $f->safe && ($few || $shownCounts[$b] === null);
            $meta = self::BUCKET_META[$b];

            if ($suppressed) {
                $bucketRows[] = [
                    'bucket' => $b,
                    'label' => $meta['label'],
                    'student_count' => null,
                    'suppressed' => true,
                    'first_try' => null,
                    'questions' => null,
                    'rushed' => null,
                    'rushed_pct' => null,
                    'average_s' => null,
                    'trend_direction' => 'not_enough',
                    'delta_pct' => null,
                    'why' => 'Too few students to show on the board',
                    'next_step' => 'Pick more days or turn projector view off on your own screen.',
                    'trend' => [],
                    'actions' => [],
                    'students' => null,
                ];
                continue;
            }

            $aggQ = $aggR = $aggRush = $aggMs = $aggTimed = 0;
            $aggEarQ = $aggEarR = $aggRecQ = $aggRecR = 0;
            $bDays = [];
            foreach ($dayList as $d) {
                $bDays[$d] = ['q' => 0, 'r' => 0, 'rush' => 0, 'who' => []];
            }
            foreach ($members as $u => $info) {
                $aggQ += $info['questions'];
                $aggR += $info['right_first'];
                $aggRush += $info['rushed'];
                $aggMs += $info['timed_ms'];
                $aggTimed += $info['timed_count'];
                $aggEarQ += $info['earlier_counted'];
                $aggEarR += $info['earlier_right'];
                $aggRecQ += $info['recent_counted'];
                $aggRecR += $info['recent_right'];
                foreach ($dayList as $d) {
                    $cell = $info['days'][$d] ?? null;
                    if ($cell !== null && ($cell['q'] > 0 || $cell['rush'] > 0)) {
                        $bDays[$d]['q'] += $cell['q'];
                        $bDays[$d]['r'] += $cell['r'];
                        $bDays[$d]['rush'] += $cell['rush'];
                        $bDays[$d]['who'][$u] = true;
                    }
                }
            }

            $bTrend = [];
            foreach ($dayList as $d) {
                $cell = $bDays[$d];
                $dayWho = count($cell['who']);
                if ($f->safe && $dayWho > 0 && $dayWho < ClassReports::FEW) {
                    $bTrend[] = [
                        'day' => $d,
                        'questions' => null,
                        'right_first' => null,
                        'first_try' => null,
                        'rushed' => null,
                        'suppressed' => true,
                    ];
                } else {
                    if ($dayWho > 0) {
                        $unmaskedDayUsersByDay[$d] += $dayWho;
                    }
                    $bTrend[] = [
                        'day' => $d,
                        'questions' => $cell['q'],
                        'right_first' => $cell['r'],
                        'first_try' => $cell['q'] > 0 ? (int) round(100 * $cell['r'] / $cell['q']) : null,
                        'rushed' => $cell['rush'],
                        'suppressed' => false,
                    ];
                }
            }

            $aggTotal = $aggQ + $aggRush;
            [$dir, $delta] = self::trendSummary($aggEarQ, $aggEarR, $aggRecQ, $aggRecR);

            $row = [
                'bucket' => $b,
                'label' => $meta['label'],
                'student_count' => count($members),
                'suppressed' => false,
                'first_try' => Counts::percent($aggR, $aggQ),
                'questions' => $aggQ,
                'rushed' => $aggRush,
                'rushed_pct' => $aggTotal > 0 ? (int) round(100 * $aggRush / $aggTotal) : null,
                'average_s' => $aggTimed > 0 ? round($aggMs / $aggTimed / 1000, 1) : null,
                'trend_direction' => $dir,
                'delta_pct' => $delta,
                'why' => $meta['why'],
                'next_step' => $meta['next_step'],
                'trend' => $bTrend,
                'actions' => $f->safe ? [] : self::bucketActions($b, $members, $allSkills),
                'students' => null,
            ];

            if (!$f->safe) {
                $studentsOut = array_values(array_map(fn (array $info): array => $info['row'], $members));
                usort($studentsOut, fn (array $a, array $b): int => strcasecmp($a['name'], $b['name']) ?: strcmp($a['id'], $b['id']));
                $row['students'] = $studentsOut;
            }
            $bucketRows[] = $row;
        }

        // 6. Top-level 14-day trend (day-level masking prevents subtracting visible buckets from class totals).
        $overallTrend = [];
        if (!$f->safe || !$few) {
            foreach ($dayList as $d) {
                $cell = $allDayTotals[$d];
                $dayTotalUsers = count($cell['who']);
                $hiddenOnDay = $dayTotalUsers - $unmaskedDayUsersByDay[$d];
                if ($f->safe && (
                    ($dayTotalUsers > 0 && $dayTotalUsers < ClassReports::FEW)
                    || ($hiddenOnDay > 0 && $hiddenOnDay < ClassReports::FEW)
                )) {
                    $overallTrend[] = [
                        'day' => $d,
                        'questions' => null,
                        'right_first' => null,
                        'first_try' => null,
                        'rushed' => null,
                        'suppressed' => true,
                    ];
                } else {
                    $overallTrend[] = [
                        'day' => $d,
                        'questions' => $cell['q'],
                        'right_first' => $cell['r'],
                        'first_try' => $cell['q'] > 0 ? (int) round(100 * $cell['r'] / $cell['q']) : null,
                        'rushed' => $cell['rush'],
                        'suppressed' => false,
                    ];
                }
            }
        }

        $finalCounts = [];
        foreach (self::BUCKETS as $b) {
            $finalCounts[$b] = $f->safe && $few ? null : $shownCounts[$b];
        }

        return [
            'window' => ['from' => $windowFrom, 'to' => $windowTo, 'days' => self::WINDOW_DAYS],
            'active_students' => ($f->safe && ($few || $withheld > 0)) ? null : $totalActive,
            'min_students' => $f->safe ? ClassReports::FEW : 1,
            'counts' => $finalCounts,
            'buckets' => $bucketRows,
            'trend' => $overallTrend,
            'withheld' => $withheld,
            'few' => $few,
            'few_why' => $why,
            'games_from' => $gamesFrom,
        ];
    }

    /**
     * @param array<string,mixed> $st
     * @param array<string,array<string,mixed>> $allSkills
     * @param list<string> $dayList
     * @return array<string,mixed>
     */
    private static function classify(int $userId, array $st, Filters $f, array $allSkills, array $dayList): array
    {
        $counted = (int) $st['counted'];
        $right = (int) $st['right'];
        $rushed = (int) $st['rushed'];
        $totalTries = $counted + $rushed;
        $timedMs = (int) $st['timed_ms'];
        $timedCount = (int) $st['timed_count'];
        $avgMs = $timedCount > 0 ? ($timedMs / $timedCount) : null;
        $avgS = $avgMs !== null ? round($avgMs / 1000, 1) : null;
        $firstTry = Counts::percent($right, $counted);
        $recentCounted = (int) $st['recent_counted'];
        $recentRight = (int) $st['recent_right'];
        $earlierCounted = (int) $st['earlier_counted'];
        $earlierRight = (int) $st['earlier_right'];
        $rushedPct = $totalTries > 0 ? (int) round(100 * $rushed / $totalTries) : 0;

        // Top repeated misconception pair (skill_key:tag) across wrong counted answers.
        $topPairKey = null;
        $topPairCount = 0;
        if ($st['tag_pairs']) {
            $pairs = $st['tag_pairs'];
            uksort($pairs, fn (string $a, string $b): int => $pairs[$b] <=> $pairs[$a] ?: strcmp($a, $b));
            $topPairKey = (string) array_key_first($pairs);
            $topPairCount = (int) $pairs[$topPairKey];
        }
        $hasRepeatedTag = $topPairCount >= self::RETEACH_REPEAT_TAG_COUNT;

        // Recent accuracy (<60% over >=6 tries) or declining across halves into <60%.
        $recentLow = $recentCounted >= self::RETEACH_MIN_TRIES
            && ($recentRight * 100 < self::RETEACH_MAX_FIRST_TRY * $recentCounted);
        $decliningLow = $earlierCounted >= self::DECLINE_MIN_HALF
            && $recentCounted >= self::DECLINE_MIN_HALF
            && $counted >= self::RETEACH_MIN_TRIES
            && ($recentRight * 100 < self::RETEACH_MAX_FIRST_TRY * $recentCounted)
            && (($recentRight / $recentCounted) < ($earlierRight / $earlierCounted));

        // High rushed share (>=35% over >=8 total tries).
        $isRushing = $totalTries >= self::RUSHING_MIN_TRIES
            && ($rushed * 100 >= self::RUSHING_MIN_SHARE * $totalTries);

        // Enrichment: >=92% first-try & fluent non-rushed pace over >=12 tries.
        $fluent = $avgMs === null || $avgMs <= self::ENRICH_MAX_AVG_MS;
        $nonRushed = $totalTries > 0 && ($rushed * 100 < self::ENRICH_MAX_RUSHED_PCT * $totalTries);
        $isEnrichment = $counted >= self::ENRICH_MIN_TRIES
            && ($right * 100 >= self::ENRICH_MIN_FIRST_TRY * $counted)
            && $nonRushed
            && $fluent;

        $bucket = match (true) {
            $hasRepeatedTag || $recentLow || $decliningLow => 'reteach',
            $isRushing => 'rushing',
            $isEnrichment => 'enrichment',
            default => 'growing',
        };

        // Pick target skill (for reteach: skill with repeated tag if present, else weakest/most practised skill).
        $targetSkillKey = self::pickTargetSkill($st['skills'], $bucket, $hasRepeatedTag ? $topPairKey : null);
        $topTag = null;
        if ($topPairKey !== null && str_contains($topPairKey, ':')) {
            [, $topTag] = explode(':', $topPairKey, 2);
        }

        $domLevel = $st['levels'] ? self::dominantIntKey($st['levels']) : null;
        $topSkillInfo = null;
        $rawSkillId = null;
        $subject = null;
        if ($targetSkillKey !== null) {
            $rawSkill = $f->skillRows[$targetSkillKey] ?? ['id' => 'unknown', 'subject' => 'math', 'name' => 'Unknown skill', 'strand' => null];
            $rawSkillId = $rawSkill['id'];
            $subject = $rawSkill['subject'];
            $skillLevel = $st['skills'][$targetSkillKey]['levels'] ? self::dominantIntKey($st['skills'][$targetSkillKey]['levels']) : $domLevel;
            $topSkillInfo = [
                'skill' => $rawSkillId,
                'code' => Filters::code($rawSkillId),
                'name' => $rawSkill['name'],
                'subject' => $subject,
                'level' => $skillLevel,
                'level_name' => $skillLevel === null ? null : Filters::levelName($skillLevel),
                'standard_code' => $skillLevel === null ? null : ($allSkills[$rawSkillId]['codes'][$skillLevel] ?? null),
            ];
            if ($skillLevel !== null) {
                $domLevel = $skillLevel;
            }
        }

        [$trendDir, $deltaPct] = self::trendSummary($earlierCounted, $earlierRight, $recentCounted, $recentRight);
        $sparkline = [];
        foreach ($dayList as $d) {
            $cell = $st['days'][$d] ?? ['q' => 0, 'r' => 0, 'rush' => 0];
            $sparkline[] = [
                'day' => $d,
                'questions' => $cell['q'],
                'right_first' => $cell['r'],
                'first_try' => $cell['q'] > 0 ? (int) round(100 * $cell['r'] / $cell['q']) : null,
                'rushed' => $cell['rush'],
            ];
        }

        $student = $f->students[$userId];
        $skillName = $topSkillInfo['name'] ?? 'the current skill';
        $why = self::studentWhy($bucket, $hasRepeatedTag, $topTag, $topPairCount, $skillName, $counted, $right, $recentCounted, $recentRight, $earlierCounted, $earlierRight, $rushed, $totalTries, $avgS, $firstTry, $rushedPct);
        $nextStep = self::studentNextStep($bucket, $skillName, $subject);
        $actions = self::studentActions($bucket, $student['id'], $rawSkillId, $skillName, $subject, $domLevel, $allSkills);

        return [
            'bucket' => $bucket,
            'questions' => $counted,
            'right_first' => $right,
            'rushed' => $rushed,
            'timed_ms' => $timedMs,
            'timed_count' => $timedCount,
            'recent_counted' => $recentCounted,
            'recent_right' => $recentRight,
            'earlier_counted' => $earlierCounted,
            'earlier_right' => $earlierRight,
            'days' => $st['days'],
            'top_skill_id' => $rawSkillId,
            'top_skill_name' => $topSkillInfo['name'] ?? null,
            'subject' => $subject,
            'level' => $domLevel,
            'row' => [
                'id' => $student['id'],
                'name' => $student['name'],
                'bucket' => $bucket,
                'bucket_label' => self::BUCKET_META[$bucket]['label'],
                'questions' => $counted,
                'right_first' => $right,
                'first_try' => $firstTry,
                'rushed' => $rushed,
                'rushed_pct' => $rushedPct,
                'average_s' => $avgS,
                'recent_first_try' => Counts::percent($recentRight, $recentCounted),
                'delta_pct' => $deltaPct,
                'trend_direction' => $trendDir,
                'sparkline' => $sparkline,
                'level' => $domLevel,
                'level_name' => $domLevel === null ? null : Filters::levelName($domLevel),
                'subject' => $subject,
                'top_skill' => $topSkillInfo,
                'top_error_tag' => $topTag,
                'why' => $why,
                'next_step' => $nextStep,
                'actions' => $actions,
            ],
        ];
    }

    /**
     * @param array<int,array{q:int, r:int, levels:array<int,int>, tags:array<string,int>}> $skills
     */
    private static function pickTargetSkill(array $skills, string $bucket, ?string $repeatPairKey): ?int
    {
        if (!$skills) {
            return null;
        }
        if ($repeatPairKey !== null && str_contains($repeatPairKey, ':')) {
            [$sk] = explode(':', $repeatPairKey, 2);
            $key = (int) $sk;
            if (isset($skills[$key])) {
                return $key;
            }
        }
        $keys = array_keys($skills);
        if ($bucket === 'reteach') {
            usort($keys, function (int $a, int $b) use ($skills): int {
                $ra = $skills[$a]['q'] > 0 ? $skills[$a]['r'] / $skills[$a]['q'] : 1.0;
                $rb = $skills[$b]['q'] > 0 ? $skills[$b]['r'] / $skills[$b]['q'] : 1.0;
                return $ra <=> $rb ?: $skills[$b]['q'] <=> $skills[$a]['q'] ?: $a <=> $b;
            });
            return $keys[0];
        }
        usort($keys, fn (int $a, int $b): int => $skills[$b]['q'] <=> $skills[$a]['q'] ?: $a <=> $b);
        return $keys[0];
    }

    private static function studentWhy(
        string $bucket,
        bool $hasRepeatedTag,
        ?string $topTag,
        int $topPairCount,
        string $skillName,
        int $counted,
        int $right,
        int $recentCounted,
        int $recentRight,
        int $earlierCounted,
        int $earlierRight,
        int $rushed,
        int $totalTries,
        ?float $avgS,
        ?int $firstTry,
        int $rushedPct,
    ): string {
        if ($bucket === 'reteach') {
            if ($hasRepeatedTag && $topTag !== null) {
                $tagLabel = self::TAG_LABELS[$topTag] ?? self::TAG_LABELS['other'];
                return "Repeated \"{$tagLabel}\" on {$skillName} ({$topPairCount} times).";
            }
            $recentPct = $recentCounted > 0 ? (int) round(100 * $recentRight / $recentCounted) : 0;
            if ($earlierCounted >= self::DECLINE_MIN_HALF && $recentCounted >= self::DECLINE_MIN_HALF) {
                $earlierPct = (int) round(100 * $earlierRight / $earlierCounted);
                return "Recent first-try accuracy dipped to {$recentPct}% over {$recentCounted} tries (down from {$earlierPct}%).";
            }
            return "Recent first-try accuracy is {$recentPct}% over {$recentCounted} tries.";
        }
        if ($bucket === 'rushing') {
            return "{$rushedPct}% of recent tries were flagged as rushed ({$rushed} of {$totalTries} tries).";
        }
        if ($bucket === 'enrichment') {
            $pct = $counted > 0 ? (int) round(100 * $right / $counted) : 100;
            $pace = $avgS !== null ? "{$avgS}s avg, " : '';
            return "{$pct}% first-try across {$counted} tries at a fluent pace ({$pace}{$rushedPct}% rushed).";
        }
        if ($counted < Counts::ENOUGH) {
            return 'Active recently — building enough answers for a steady trend.';
        }
        return "{$firstTry}% first-try across {$counted} tries — steady progress.";
    }

    private static function studentNextStep(string $bucket, string $skillName, ?string $subject): string
    {
        return match ($bucket) {
            'reteach' => "Set {$skillName} as Focus or Review and walk through one worked step together.",
            'enrichment' => 'Assign a stretch skill or nudge ' . ($subject === 'ela' ? 'ELA' : 'Math') . ' up one question level.',
            'rushing' => 'Check in on pacing and try pausing for one quick step before picking an answer.',
            default => 'Keep the current routine going.',
        };
    }

    /**
     * @param array<string,array<string,mixed>> $allSkills
     * @return list<array<string,mixed>>
     */
    private static function studentActions(
        string $bucket,
        string $studentId,
        ?string $skillId,
        string $skillName,
        ?string $subject,
        ?int $level,
        array $allSkills,
    ): array {
        $actions = [];
        if ($bucket === 'reteach') {
            if ($skillId !== null) {
                $actions[] = [
                    'type' => 'focus',
                    'label' => 'Set as Focus',
                    'student_id' => $studentId,
                    'skill' => $skillId,
                    'skill_name' => $skillName,
                    'subject' => $subject,
                    'rule' => 'focus',
                    'payload' => ['skills' => [$skillId => 'focus']],
                ];
                $actions[] = [
                    'type' => 'review',
                    'label' => 'Assign Review',
                    'student_id' => $studentId,
                    'skill' => $skillId,
                    'skill_name' => $skillName,
                    'subject' => $subject,
                    'rule' => 'review',
                    'payload' => ['skills' => [$skillId => 'review']],
                ];
            }
            return $actions;
        }
        if ($bucket === 'enrichment') {
            $nextLevel = min(5, max(1, ($level ?? 1) + 1));
            $stretchSkill = self::pickStretchSkill($skillId, $subject, $nextLevel, $allSkills);
            if ($stretchSkill !== null) {
                $actions[] = [
                    'type' => 'extra',
                    'label' => 'Add Stretch Skill',
                    'student_id' => $studentId,
                    'skill' => $stretchSkill['id'],
                    'skill_name' => $stretchSkill['name'],
                    'subject' => $stretchSkill['subject'],
                    'target_level' => $stretchSkill['level'],
                    'payload' => ['extra' => [$stretchSkill['id'] => $stretchSkill['level']]],
                ];
            }
            if ($level !== null && $level < 5) {
                $settingKey = $subject === 'ela' ? 'q_grade_ela' : 'q_grade_math';
                $actions[] = [
                    'type' => 'level_nudge',
                    'label' => 'Nudge Level Up',
                    'student_id' => $studentId,
                    'subject' => $subject ?? 'math',
                    'setting_key' => $settingKey,
                    'from_level' => $level,
                    'target_level' => $nextLevel,
                    'payload' => ['set' => [$settingKey => $nextLevel]],
                ];
            }
            return $actions;
        }
        if ($bucket === 'rushing' && $skillId !== null) {
            $actions[] = [
                'type' => 'review',
                'label' => 'Assign Paced Review',
                'student_id' => $studentId,
                'skill' => $skillId,
                'skill_name' => $skillName,
                'subject' => $subject,
                'rule' => 'review',
                'payload' => ['skills' => [$skillId => 'review']],
            ];
            return $actions;
        }
        if ($skillId !== null) {
            $actions[] = [
                'type' => 'focus',
                'label' => 'Keep Focus',
                'student_id' => $studentId,
                'skill' => $skillId,
                'skill_name' => $skillName,
                'subject' => $subject,
                'rule' => 'focus',
                'payload' => ['skills' => [$skillId => 'focus']],
            ];
        }
        return $actions;
    }

    /**
     * @param array<int,array<string,mixed>> $members
     * @param array<string,array<string,mixed>> $allSkills
     * @return list<array<string,mixed>>
     */
    private static function bucketActions(string $bucket, array $members, array $allSkills): array
    {
        if (!$members) {
            return [];
        }
        $studentIds = [];
        $skillCounts = [];
        $levelsBySkill = [];
        $subjectBySkill = [];
        $nameBySkill = [];
        foreach ($members as $info) {
            $studentIds[] = $info['row']['id'];
            $sid = $info['top_skill_id'];
            if ($sid !== null) {
                $skillCounts[$sid] = ($skillCounts[$sid] ?? 0) + 1;
                $subjectBySkill[$sid] = $info['subject'] ?? 'math';
                $nameBySkill[$sid] = $info['top_skill_name'] ?? $sid;
                if ($info['level'] !== null) {
                    $levelsBySkill[$sid][$info['level']] = ($levelsBySkill[$sid][$info['level']] ?? 0) + 1;
                }
            }
        }
        sort($studentIds);
        if (!$skillCounts) {
            return [];
        }
        uksort($skillCounts, fn (string $a, string $b): int => $skillCounts[$b] <=> $skillCounts[$a] ?: strcmp($a, $b));
        $topSkillId = (string) array_key_first($skillCounts);
        $topName = $nameBySkill[$topSkillId];
        $topSubject = $subjectBySkill[$topSkillId];
        $topLevel = isset($levelsBySkill[$topSkillId]) ? self::dominantIntKey($levelsBySkill[$topSkillId]) : null;

        if ($bucket === 'reteach') {
            return [
                [
                    'type' => 'focus',
                    'label' => 'Set as Focus',
                    'student_ids' => $studentIds,
                    'skill' => $topSkillId,
                    'skill_name' => $topName,
                    'subject' => $topSubject,
                    'rule' => 'focus',
                    'payload' => ['skills' => [$topSkillId => 'focus']],
                ],
                [
                    'type' => 'review',
                    'label' => 'Assign Review',
                    'student_ids' => $studentIds,
                    'skill' => $topSkillId,
                    'skill_name' => $topName,
                    'subject' => $topSubject,
                    'rule' => 'review',
                    'payload' => ['skills' => [$topSkillId => 'review']],
                ],
            ];
        }
        if ($bucket === 'enrichment') {
            $nextLevel = min(5, max(1, ($topLevel ?? 1) + 1));
            $stretch = self::pickStretchSkill($topSkillId, $topSubject, $nextLevel, $allSkills);
            $out = [];
            if ($stretch !== null) {
                $out[] = [
                    'type' => 'extra',
                    'label' => 'Add Stretch Skill',
                    'student_ids' => $studentIds,
                    'skill' => $stretch['id'],
                    'skill_name' => $stretch['name'],
                    'subject' => $stretch['subject'],
                    'target_level' => $stretch['level'],
                    'payload' => ['extra' => [$stretch['id'] => $stretch['level']]],
                ];
            }
            if ($topLevel !== null && $topLevel < 5) {
                $settingKey = $topSubject === 'ela' ? 'q_grade_ela' : 'q_grade_math';
                $out[] = [
                    'type' => 'level_nudge',
                    'label' => 'Nudge Level Up',
                    'student_ids' => $studentIds,
                    'subject' => $topSubject,
                    'setting_key' => $settingKey,
                    'from_level' => $topLevel,
                    'target_level' => $nextLevel,
                    'payload' => ['set' => [$settingKey => $nextLevel]],
                ];
            }
            return $out;
        }
        if ($bucket === 'rushing') {
            return [[
                'type' => 'review',
                'label' => 'Assign Paced Review',
                'student_ids' => $studentIds,
                'skill' => $topSkillId,
                'skill_name' => $topName,
                'subject' => $topSubject,
                'rule' => 'review',
                'payload' => ['skills' => [$topSkillId => 'review']],
            ]];
        }
        return [[
            'type' => 'focus',
            'label' => 'Keep Focus',
            'student_ids' => $studentIds,
            'skill' => $topSkillId,
            'skill_name' => $topName,
            'subject' => $topSubject,
            'rule' => 'focus',
            'payload' => ['skills' => [$topSkillId => 'focus']],
        ]];
    }

    /**
     * @param array<string,array<string,mixed>> $allSkills
     * @return array{id:string, name:string, subject:string, level:int}|null
     */
    private static function pickStretchSkill(?string $skillId, ?string $subject, int $targetLevel, array $allSkills): ?array
    {
        if ($skillId !== null && isset($allSkills[$skillId]) && SkillList::has($skillId, $targetLevel)) {
            $s = $allSkills[$skillId];
            return ['id' => $skillId, 'name' => $s['name'], 'subject' => $s['subject'], 'level' => $targetLevel];
        }
        $wantSubject = $subject ?? 'math';
        foreach ($allSkills as $candId => $s) {
            if ($candId !== $skillId && $s['subject'] === $wantSubject && SkillList::has($candId, $targetLevel)) {
                return ['id' => $candId, 'name' => $s['name'], 'subject' => $s['subject'], 'level' => $targetLevel];
            }
        }
        if ($skillId !== null) {
            $fallback = $allSkills[$skillId] ?? ['name' => $skillId, 'subject' => $wantSubject];
            return ['id' => $skillId, 'name' => $fallback['name'], 'subject' => $fallback['subject'], 'level' => $targetLevel];
        }
        return null;
    }

    /** @return array{string, ?int} */
    private static function trendSummary(int $earlierQ, int $earlierR, int $recentQ, int $recentR): array
    {
        if ($earlierQ < self::TREND_MIN_HALF || $recentQ < self::TREND_MIN_HALF) {
            return ['not_enough', null];
        }
        $earlierPct = (int) round(100 * $earlierR / $earlierQ);
        $recentPct = (int) round(100 * $recentR / $recentQ);
        $delta = $recentPct - $earlierPct;
        $dir = $delta >= self::TREND_MOVE_POINTS ? 'improving' : ($delta <= -self::TREND_MOVE_POINTS ? 'slipping' : 'steady');
        return [$dir, $delta];
    }

    /** @return array<string,mixed> */
    private static function emptyBucket(string $bucket, bool $safe): array
    {
        $meta = self::BUCKET_META[$bucket];
        return [
            'bucket' => $bucket,
            'label' => $meta['label'],
            'student_count' => 0,
            'suppressed' => false,
            'first_try' => null,
            'questions' => 0,
            'rushed' => 0,
            'rushed_pct' => null,
            'average_s' => null,
            'trend_direction' => 'not_enough',
            'delta_pct' => null,
            'why' => $meta['why'],
            'next_step' => $meta['next_step'],
            'trend' => [],
            'actions' => [],
            'students' => $safe ? null : [],
        ];
    }

    /** @return list<string> */
    private static function dayList(string $from, string $to): array
    {
        $days = [];
        for ($d = $from; $d <= $to; $d = Filters::plus($d, 1)) {
            $days[] = $d;
        }
        return $days;
    }

    private static function normalizeTag(string $tag): string
    {
        $clean = trim($tag);
        if (in_array($clean, Catalog::MISTAKES, true) || in_array($clean, self::STEP_TAGS, true)) {
            return $clean;
        }
        return 'other';
    }

    /** @param array<int,int> $counts */
    private static function dominantIntKey(array $counts): int
    {
        uksort($counts, fn (int $a, int $b): int => $counts[$b] <=> $counts[$a] ?: $a <=> $b);
        return (int) array_key_first($counts);
    }

    /**
     * Exact mirror of ClassReports::covered() for complement suppression across buckets:
     * suppresses every non-zero bucket < ClassReports::FEW (5), and continues suppressing the
     * smallest remaining non-zero buckets until at least 2 buckets totaling >= FEW are hidden.
     * @param array<string,int> $groups
     * @return array<string,?int>
     */
    private static function covered(array $groups): array
    {
        $size = array_filter($groups);
        uksort($size, fn (string $a, string $b): int => $size[$a] <=> $size[$b] ?: strcmp($a, $b));
        $n = $sum = 0;
        foreach ($size as $key => $count) {
            if ($count >= ClassReports::FEW && ($n === 0 || ($n >= 2 && $sum >= ClassReports::FEW))) {
                break;
            }
            $groups[$key] = null;
            $n++;
            $sum += $count;
        }
        return $groups;
    }

    /**
     * Mirror of GroupReports::tellsOn(): withholds the whole report in safe=1 when filtering by
     * subject, skills, or game leaves 1..FEW-1 active students in any picked or excluded slice.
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
                . " AND a.no_answer = 0 AND a.ctx NOT IN ('lesson', 'placement') AND a.flags % 2 = 0"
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
                . " AND a.no_answer = 0 AND a.ctx NOT IN ('lesson', 'placement') AND a.flags % 2 = 0"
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

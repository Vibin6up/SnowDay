<?php
declare(strict_types=1);

namespace SnowDay\Reports;

use SnowDay\Core\{Call, Db, Response};

/**
 * Positive Family Progress Note (one student) & Weekly Class Pulse (whole class).
 *
 * SQLite- and MySQL-safe ANSI SQL only. Enforces strict D116 privacy rules:
 * - Family Progress Note: strengths-based, print-ready, zero peer comparisons, zero rankings,
 *   zero shaming words, zero internal error codes, and zero grade/level labels.
 * - Weekly Class Pulse: when safe=1 (projector view), strips all student names, raw skill IDs,
 *   question levels, and standard codes, suppresses any group of 1..FEW-1 students, and applies
 *   complement suppression so small groups cannot be deduced by subtraction.
 */
final class FamilyDigest
{
    public const FEW = 5;
    private const MAX_DAYS = 366;
    private const MAX_STRENGTHS = 3;
    private const MAX_PULSE_SKILLS = 5;

    /** Home activity prompts keyed by normalized strand prefix. Screen-free, low-prep, joyful. */
    private const ACTIVITIES = [
        'math:computation' => [
            'title' => 'Kitchen-Table Number Story',
            'prompt' => 'Invent two playful math stories using snacks, spoons, or socks—take turns asking each other how you figured out the answer!',
            'minutes' => '5–10 minutes',
            'subject' => 'math',
        ],
        'math:number sense' => [
            'title' => 'Everyday Number Hunt',
            'prompt' => 'Spot three interesting numbers around the house (on a clock, book, or package) and talk about which one is biggest and why.',
            'minutes' => '5 minutes',
            'subject' => 'math',
        ],
        'math:measurement' => [
            'title' => 'Measure & Estimate Challenge',
            'prompt' => 'Guess how many hand-spans wide a table or pillow is, then measure it together and celebrate how close your estimate was.',
            'minutes' => '5–10 minutes',
            'subject' => 'math',
        ],
        'math:geometry' => [
            'title' => 'Shape Detective Walk',
            'prompt' => 'Look around one room to find three shapes hiding in everyday things, like rectangles in doors or circles in mugs.',
            'minutes' => '5 minutes',
            'subject' => 'math',
        ],
        'ela:reading comprehension' => [
            'title' => 'Favorite Part Chat',
            'prompt' => 'Read a short page or picture together and share one detail you noticed, one question you wondered, and your favorite moment.',
            'minutes' => '10 minutes',
            'subject' => 'ela',
        ],
        'ela:reading foundations' => [
            'title' => 'Sound & Word Spark',
            'prompt' => 'Pick a cozy object in the room and brainstorm three rhyming words or words that start with the same sound.',
            'minutes' => '5 minutes',
            'subject' => 'ela',
        ],
        'ela:writing' => [
            'title' => 'Three-Sentence Postcard',
            'prompt' => 'Tell or jot down a mini three-sentence postcard to a favorite animal describing a fun snow-day adventure.',
            'minutes' => '5–10 minutes',
            'subject' => 'ela',
        ],
        'default' => [
            'title' => 'Cozy Snow-Day Story & Count',
            'prompt' => 'Share one thing that made you smile today, then pick a favorite book page to read together or count something fun around the room.',
            'minutes' => '5–10 minutes',
            'subject' => 'any',
        ],
    ];

    /** HTTP wrapper for a single student's Family Progress Note. */
    public static function student(Call $call): Response
    {
        $f = ClassReports::open($call)->only((int) $call->student['id']);
        return Response::json(self::familyNote($call->app->db, $f->classId, (int) $call->student['id'], $f->from, $f->to, [
            'roster_user_ids' => array_keys($f->students),
        ]));
    }

    /** HTTP wrapper for the teacher's Weekly Class Pulse. */
    public static function pulse(Call $call): Response
    {
        $f = ClassReports::open($call, maySafe: true);
        return Response::json(self::classPulse($call->app->db, $f->classId, $f->from, $f->to, $f->safe, [
            'roster_user_ids' => array_keys($f->students),
        ]));
    }

    /**
     * Builds a warm, print-ready Family Progress Note for ONE active student in ONE active class.
     *
     * @param \PDO|Db $db
     * @param array{roster_user_ids?:list<int>} $options
     * @return array<string,mixed>
     */
    public static function familyNote(\PDO|Db $db, int $classId, int $userId, string $from, string $to, array $options = []): array
    {
        self::assertDateRange($from, $to);

        $class = self::one($db, 'SELECT id, public_id, name, status FROM classes WHERE id = ?', [$classId]);
        if ($class === null || ($class['status'] ?? '') !== 'active') {
            throw new \RuntimeException('This class is not active.');
        }

        if (isset($options['roster_user_ids']) && !in_array($userId, $options['roster_user_ids'], true)) {
            throw new \RuntimeException('This student is not active in this class.');
        }

        $student = self::one(
            $db,
            "SELECT u.id, u.public_id, u.display_name
             FROM enrollments e
             JOIN users u ON u.id = e.user_id
             WHERE e.class_id = ? AND e.user_id = ? AND e.status = 'active'
               AND u.role = 'student' AND u.status <> 'deleted'",
            [$classId, $userId]
        );
        if ($student === null) {
            throw new \RuntimeException('This student is not active in this class.');
        }

        // Aggregate across all question_grade/level values so no level split or label ever leaks.
        $skillRows = self::all(
            $db,
            'SELECT s.skill_key, s.skill_id, s.subject, s.name, s.strand,
                    SUM(d.total) AS total,
                    SUM(d.right_first) AS right_first,
                    SUM(d.got_there) AS got_there,
                    SUM(d.help_count) AS help_count,
                    SUM(d.wb_count) AS wb_count,
                    COUNT(DISTINCT CASE WHEN d.total > 0 THEN d.local_day END) AS active_days
             FROM daily_skill_stats d
             JOIN skills s ON s.skill_key = d.skill_key
             WHERE d.user_id = ? AND d.class_id = ? AND d.local_day BETWEEN ? AND ?
             GROUP BY s.skill_key, s.skill_id, s.subject, s.name, s.strand',
            [$userId, $classId, $from, $to]
        );

        $skillDayRows = self::all(
            $db,
            'SELECT local_day, SUM(total) AS total
             FROM daily_skill_stats
             WHERE user_id = ? AND class_id = ? AND local_day BETWEEN ? AND ? AND total > 0
             GROUP BY local_day
             ORDER BY local_day',
            [$userId, $classId, $from, $to]
        );

        $studentDayRows = self::all(
            $db,
            'SELECT local_day, games, play_secs, active_secs, lessons_done
             FROM daily_student_stats
             WHERE user_id = ? AND class_id = ? AND local_day BETWEEN ? AND ?
             ORDER BY local_day',
            [$userId, $classId, $from, $to]
        );

        $practiced = [];
        $questionsTotal = 0;
        $gotThereTotal = 0;
        $hintsTotal = 0;
        $workspaceTotal = 0;

        foreach ($skillRows as $row) {
            $total = (int) ($row['total'] ?? 0);
            if ($total <= 0) {
                continue;
            }
            $rightFirst = (int) ($row['right_first'] ?? 0);
            $gotThere = (int) ($row['got_there'] ?? 0);
            $hints = (int) ($row['help_count'] ?? 0);
            $wb = (int) ($row['wb_count'] ?? 0);
            $days = (int) ($row['active_days'] ?? 0);
            $subject = ($row['subject'] ?? 'math') === 'ela' ? 'ela' : 'math';
            $name = self::cleanDisplayText((string) ($row['name'] ?? 'Practice skill'));

            $questionsTotal += $total;
            $gotThereTotal += $gotThere;
            $hintsTotal += $hints;
            $workspaceTotal += $wb;

            $practiced[] = [
                'skill_id' => (string) $row['skill_id'],
                'skill' => self::skillCode((string) $row['skill_id']),
                'name' => $name,
                'subject' => $subject,
                'strand' => self::cleanDisplayText((string) ($row['strand'] ?? '')),
                'questions' => $total,
                'right_first' => $rightFirst,
                'got_there' => $gotThere,
                'help_count' => $hints,
                'wb_count' => $wb,
                'active_days' => $days,
            ];
        }

        usort($practiced, static fn (array $a, array $b): int => [
            $b['subject'],
            $b['questions'],
            $a['name'],
        ] <=> [
            $a['subject'],
            $a['questions'],
            $b['name'],
        ]);

        $activeDaySet = [];
        foreach ($skillDayRows as $row) {
            if ((int) ($row['total'] ?? 0) > 0) {
                $activeDaySet[(string) $row['local_day']] = true;
            }
        }

        $gamesPlayed = 0;
        $lessonsCompleted = 0;
        $activeSecs = 0;
        foreach ($studentDayRows as $row) {
            $g = (int) ($row['games'] ?? 0);
            $l = (int) ($row['lessons_done'] ?? 0);
            $s = (int) ($row['active_secs'] ?? 0);
            $gamesPlayed += $g;
            $lessonsCompleted += $l;
            $activeSecs += $s;
            if ($g > 0 || $l > 0) {
                $activeDaySet[(string) $row['local_day']] = true;
            }
        }

        $activeDaysList = array_keys($activeDaySet);
        sort($activeDaysList);
        $activeDays = count($activeDaysList);
        $longestStreak = self::longestStreak($activeDaysList);
        $minutesPracticing = $activeSecs > 0 ? max(1, (int) round($activeSecs / 60)) : 0;

        $studentName = self::cleanDisplayText((string) ($student['display_name'] ?? 'Learner'));
        $className = self::cleanDisplayText((string) ($class['name'] ?? 'Class'));
        $isEmpty = $questionsTotal === 0 && $gamesPlayed === 0 && $lessonsCompleted === 0;

        if ($isEmpty) {
            return [
                'note_type' => 'family_progress_note',
                'print_ready' => true,
                'is_empty' => true,
                'student' => ['id' => (string) $student['public_id'], 'name' => $studentName],
                'class' => ['id' => (string) $class['public_id'], 'name' => $className],
                'range' => ['from' => $from, 'to' => $to],
                'greeting' => "Hello, {$studentName}'s family!",
                'summary' => "This was a quiet learning week in {$className}, and every learning journey has restful stretches. Whenever {$studentName} feels ready to jump back in, a few curious minutes is a wonderful start.",
                'effort' => [
                    'active_days' => 0,
                    'longest_streak_days' => 0,
                    'questions_practiced' => 0,
                    'games_played' => 0,
                    'lessons_completed' => 0,
                    'minutes_practicing' => 0,
                    'workspace_uses' => 0,
                    'helpful_hints_used' => 0,
                    'effort_highlights' => [
                        'Ready for a fresh, joyful start whenever the next session begins.',
                    ],
                ],
                'strengths' => [],
                'skills_practiced' => [],
                'home_activity' => self::ACTIVITIES['default'],
                'closing' => "Thank you for cheering {$studentName} on every day. Warm wishes from {$className}!",
            ];
        }

        // Strengths: highlight bright effort and moments where ideas clicked (never shaming or punitive).
        $strengthCandidates = $practiced;
        usort($strengthCandidates, static function (array $a, array $b): int {
            $aGotRate = $a['questions'] > 0 ? $a['got_there'] / $a['questions'] : 0.0;
            $bGotRate = $b['questions'] > 0 ? $b['got_there'] / $b['questions'] : 0.0;
            $aBright = ($a['active_days'] >= 2 ? 1 : 0) + ($a['got_there'] > 0 ? 1 : 0) + ($a['wb_count'] > 0 ? 0.5 : 0);
            $bBright = ($b['active_days'] >= 2 ? 1 : 0) + ($b['got_there'] > 0 ? 1 : 0) + ($b['wb_count'] > 0 ? 0.5 : 0);
            return [$bGotRate > 0 ? 1 : 0, $bGotRate, $bBright, $b['questions'], $a['name']]
                <=> [$aGotRate > 0 ? 1 : 0, $aGotRate, $aBright, $a['questions'], $b['name']];
        });

        $strengths = [];
        foreach (array_slice($strengthCandidates, 0, self::MAX_STRENGTHS) as $item) {
            $strengths[] = [
                'skill' => $item['skill'],
                'name' => $item['name'],
                'subject' => $item['subject'],
                'highlight' => self::strengthLine($item),
            ];
        }

        $skillsOut = [];
        foreach ($practiced as $item) {
            $skillsOut[] = [
                'skill' => $item['skill'],
                'name' => $item['name'],
                'subject' => $item['subject'],
                'questions' => $item['questions'],
                'active_days' => $item['active_days'],
                'note' => self::practiceNote($item),
            ];
        }

        $highlights = self::effortHighlights(
            $studentName,
            $activeDays,
            $longestStreak,
            $questionsTotal,
            $gamesPlayed,
            $lessonsCompleted,
            $workspaceTotal,
            $hintsTotal,
            $gotThereTotal
        );

        $topSkill = $practiced[0] ?? null;
        $homeActivity = self::pickActivity($topSkill);

        $skillPhrase = match (count($practiced)) {
            0 => 'fun learning activities',
            1 => $practiced[0]['name'],
            2 => "{$practiced[0]['name']} and {$practiced[1]['name']}",
            default => "{$practiced[0]['name']}, {$practiced[1]['name']}, and more",
        };
        $dayWord = $activeDays === 1 ? 'day' : 'days';
        $summary = "{$studentName} showed wonderful curiosity in {$className} across {$activeDays} {$dayWord}, exploring {$skillPhrase}.";
        if ($longestStreak >= 2) {
            $summary .= " Keeping a {$longestStreak}-day practice streak going takes real steady effort!";
        }

        return [
            'note_type' => 'family_progress_note',
            'print_ready' => true,
            'is_empty' => false,
            'student' => ['id' => (string) $student['public_id'], 'name' => $studentName],
            'class' => ['id' => (string) $class['public_id'], 'name' => $className],
            'range' => ['from' => $from, 'to' => $to],
            'greeting' => "Hello, {$studentName}'s family!",
            'summary' => $summary,
            'effort' => [
                'active_days' => $activeDays,
                'longest_streak_days' => $longestStreak,
                'questions_practiced' => $questionsTotal,
                'games_played' => $gamesPlayed,
                'lessons_completed' => $lessonsCompleted,
                'minutes_practicing' => $minutesPracticing,
                'workspace_uses' => $workspaceTotal,
                'helpful_hints_used' => $hintsTotal,
                'effort_highlights' => $highlights,
            ],
            'strengths' => $strengths,
            'skills_practiced' => $skillsOut,
            'home_activity' => $homeActivity,
            'closing' => "Thank you for celebrating {$studentName}'s effort and curiosity. Warm wishes from {$className}!",
        ];
    }

    /**
     * Builds a Weekly Class Pulse for the teacher.
     *
     * When $safe is true (projector view, D116):
     * - Strips all student names, raw skill IDs, question levels, and standard codes.
     * - Suppresses the whole pulse when 1..FEW-1 distinct students practiced.
     * - Suppresses individual days with 1..FEW-1 distinct students.
     * - Suppresses individual skills with 1..FEW-1 distinct students, PLUS complement
     *   suppression until the union of suppressed students is >= FEW (or no skill remains).
     * - Picks gentle_focus_note strictly from kept (unsuppressed) skills only.
     *
     * @param \PDO|Db $db
     * @param array{roster_user_ids?:list<int>} $options
     * @return array<string,mixed>
     */
    public static function classPulse(\PDO|Db $db, int $classId, string $from, string $to, bool $safe = false, array $options = []): array
    {
        self::assertDateRange($from, $to);

        $class = self::one($db, 'SELECT id, public_id, name, status FROM classes WHERE id = ?', [$classId]);
        if ($class === null || ($class['status'] ?? '') !== 'active') {
            throw new \RuntimeException('This class is not active.');
        }

        $roster = self::all(
            $db,
            "SELECT u.id
             FROM enrollments e
             JOIN users u ON u.id = e.user_id
             WHERE e.class_id = ? AND e.status = 'active'
               AND u.role = 'student' AND u.status <> 'deleted'",
            [$classId]
        );
        $rosterIds = array_map(static fn (array $r): int => (int) $r['id'], $roster);
        if (isset($options['roster_user_ids'])) {
            $allowed = array_flip(array_map('intval', $options['roster_user_ids']));
            $rosterIds = array_values(array_filter($rosterIds, static fn (int $id): bool => isset($allowed[$id])));
        }

        $base = [
            'note_type' => 'weekly_class_pulse',
            'print_ready' => true,
            'safe' => $safe,
            'class' => ['id' => (string) $class['public_id'], 'name' => self::cleanDisplayText((string) ($class['name'] ?? 'Class'))],
            'range' => ['from' => $from, 'to' => $to],
        ];

        if ($rosterIds === []) {
            return $base + [
                'is_empty' => true,
                'few' => false,
                'suppressed' => false,
                'active_days' => 0,
                'active_day_list' => [],
                'students_active' => 0,
                'total_students' => 0,
                'questions_practiced' => 0,
                'top_celebrated_skills' => [],
                'gentle_focus_note' => 'A quiet week so far — whenever the class is ready, a quick warm-up question is a gentle way to begin.',
                'withheld_skills' => 0,
                'withheld_days' => 0,
            ];
        }

        $marks = implode(',', array_fill(0, count($rosterIds), '?'));
        $rows = self::all(
            $db,
            "SELECT d.user_id, d.local_day, d.question_grade,
                    s.skill_id, s.subject, s.name,
                    d.total, d.right_first, d.got_there, d.help_count
             FROM daily_skill_stats d
             JOIN skills s ON s.skill_key = d.skill_key
             WHERE d.class_id = ? AND d.local_day BETWEEN ? AND ?
               AND d.user_id IN ({$marks}) AND d.total > 0
             ORDER BY d.local_day, s.skill_id, d.user_id",
            [$classId, $from, $to, ...$rosterIds]
        );

        $whoAll = [];
        $dayWho = [];
        $skills = [];
        $questionsTotal = 0;

        foreach ($rows as $row) {
            $uid = (int) $row['user_id'];
            $day = (string) $row['local_day'];
            $skillId = (string) $row['skill_id'];
            $total = (int) ($row['total'] ?? 0);
            if ($total <= 0) {
                continue;
            }
            $whoAll[$uid] = true;
            $dayWho[$day][$uid] = true;
            $questionsTotal += $total;

            if (!isset($skills[$skillId])) {
                $skills[$skillId] = [
                    'skill_id' => $skillId,
                    'name' => self::cleanDisplayText((string) ($row['name'] ?? 'Practice skill')),
                    'subject' => ($row['subject'] ?? 'math') === 'ela' ? 'ela' : 'math',
                    'who' => [],
                    'questions' => 0,
                    'right_first' => 0,
                    'got_there' => 0,
                    'help_count' => 0,
                    'levels' => [],
                ];
            }
            // Unique student per skill across all question levels so multi-level practice counts once.
            $skills[$skillId]['who'][$uid] = true;
            $skills[$skillId]['questions'] += $total;
            $skills[$skillId]['right_first'] += (int) ($row['right_first'] ?? 0);
            $skills[$skillId]['got_there'] += (int) ($row['got_there'] ?? 0);
            $skills[$skillId]['help_count'] += (int) ($row['help_count'] ?? 0);
            if (!$safe) {
                $grade = (int) ($row['question_grade'] ?? 0);
                $skills[$skillId]['levels'][$grade] = $grade === 0 ? 'K' : (string) $grade;
            }
        }

        if ($whoAll === []) {
            return $base + [
                'is_empty' => true,
                'few' => false,
                'suppressed' => false,
                'active_days' => 0,
                'active_day_list' => [],
                'students_active' => 0,
                'total_students' => $safe ? null : count($rosterIds),
                'questions_practiced' => 0,
                'top_celebrated_skills' => [],
                'gentle_focus_note' => 'A quiet week so far — whenever the class is ready, a quick warm-up question is a gentle way to begin.',
                'withheld_skills' => 0,
                'withheld_days' => 0,
            ];
        }

        // Strict D116: if 1..FEW-1 distinct students practiced, withhold the entire pulse.
        if ($safe && count($whoAll) < self::FEW) {
            return $base + [
                'is_empty' => false,
                'few' => true,
                'suppressed' => true,
                'active_days' => null,
                'active_day_list' => [],
                'students_active' => null,
                'total_students' => null,
                'questions_practiced' => null,
                'top_celebrated_skills' => [],
                'gentle_focus_note' => 'Too few students practiced to share class pulse details on the board.',
                'safe_message' => 'Too few students to show on the board',
                'withheld_skills' => count($skills),
                'withheld_days' => count($dayWho),
            ];
        }

        ksort($dayWho);
        $keptDays = $safe ? array_filter($dayWho, static fn (array $who): bool => count($who) >= self::FEW) : $dayWho;
        $withheldDays = count($dayWho) - count($keptDays);

        $allSkillCount = count($skills);
        $keptSkills = $safe ? self::suppressSmallGroups($skills) : $skills;
        $withheldSkills = $allSkillCount - count($keptSkills);
        $skillsAllSuppressed = $safe && $allSkillCount > 0 && $keptSkills === [];

        $ranked = array_values($keptSkills);
        usort($ranked, static function (array $a, array $b): int {
            $aGot = $a['questions'] > 0 ? $a['got_there'] / $a['questions'] : 0.0;
            $bGot = $b['questions'] > 0 ? $b['got_there'] / $b['questions'] : 0.0;
            return [count($b['who']), $bGot, $b['questions'], $a['name']]
                <=> [count($a['who']), $aGot, $a['questions'], $b['name']];
        });

        $topCelebrated = [];
        foreach (array_slice($ranked, 0, self::MAX_PULSE_SKILLS) as $s) {
            $entry = [
                'skill' => $safe ? self::skillCode($s['skill_id']) : $s['skill_id'],
                'name' => $s['name'],
                'subject' => $s['subject'],
                'students' => count($s['who']),
                'questions' => $s['questions'],
                'celebration_note' => self::celebrationNote($s['name'], count($s['who']), $s['questions']),
            ];
            if (!$safe) {
                ksort($s['levels']);
                $entry['levels'] = array_values($s['levels']);
            }
            $topCelebrated[] = $entry;
        }

        $gentleFocus = self::pickGentleFocusNote($keptSkills, $skillsAllSuppressed);

        return $base + [
            'is_empty' => false,
            'few' => $skillsAllSuppressed,
            'suppressed' => $withheldSkills > 0 || $withheldDays > 0,
            'active_days' => count($keptDays),
            'active_day_list' => array_keys($keptDays),
            'students_active' => count($whoAll),
            'total_students' => $safe ? null : count($rosterIds),
            'questions_practiced' => $questionsTotal,
            'top_celebrated_skills' => $topCelebrated,
            'gentle_focus_note' => $gentleFocus,
            'withheld_skills' => $withheldSkills,
            'withheld_days' => $withheldDays,
        ];
    }

    /**
     * D116 complement suppression matching ClassReports::kept():
     * Drops any group with fewer than FEW distinct students, and keeps dropping the
     * next smallest group until the union of dropped students has at least FEW people
     * (so subtraction from the class total cannot isolate a small group).
     *
     * @param array<string,array{who:array<int,bool>,...}> $groups
     * @return array<string,array{who:array<int,bool>,...}>
     */
    private static function suppressSmallGroups(array $groups): array
    {
        $who = array_map(static fn (array $g): array => $g['who'], $groups);
        $sizes = array_map('count', $who);
        uksort($sizes, static fn (string $a, string $b): int => $sizes[$a] <=> $sizes[$b] ?: strcmp($a, $b));

        $dropped = [];
        $droppedWho = [];
        foreach ($sizes as $key => $n) {
            if ($n >= self::FEW && ($dropped === [] || count($droppedWho) >= self::FEW)) {
                break;
            }
            $dropped[$key] = true;
            $droppedWho += $who[$key];
        }

        return array_diff_key($groups, $dropped);
    }

    /** @param array<string,array<string,mixed>> $keptSkills */
    private static function pickGentleFocusNote(array $keptSkills, bool $skillsAllSuppressed): string
    {
        if ($skillsAllSuppressed) {
            return 'Several skills were practiced by small groups this week, so individual skill highlights are tucked away on the board to protect student privacy.';
        }

        $candidates = array_filter($keptSkills, static fn (array $s): bool => $s['questions'] >= self::FEW);
        if ($candidates === []) {
            return 'Steady momentum across the class! Keep celebrating curiosity and short, joyful practice sessions.';
        }

        // Choose a skill from keptSkills only (never a suppressed skill!) where extra warm-up time could help.
        usort($candidates, static function (array $a, array $b): int {
            $aFirst = $a['questions'] > 0 ? $a['right_first'] / $a['questions'] : 1.0;
            $bFirst = $b['questions'] > 0 ? $b['right_first'] / $b['questions'] : 1.0;
            return [$aFirst, $b['help_count'], $b['questions'], $a['name']]
                <=> [$bFirst, $a['help_count'], $a['questions'], $b['name']];
        });

        $focus = $candidates[0];
        $rate = $focus['questions'] > 0 ? $focus['right_first'] / $focus['questions'] : 1.0;
        if ($rate < 0.7 || $focus['help_count'] > 0) {
            return "A warm five-minute group review of {$focus['name']} together could help the whole class feel even more confident.";
        }

        return "The class is cruising right along—a quick celebratory share-out about {$focus['name']} could build even more momentum!";
    }

    private static function strengthLine(array $item): string
    {
        if ($item['active_days'] >= 2) {
            return "Showed steady stick-to-itiveness across {$item['active_days']} days!";
        }
        if ($item['wb_count'] > 0) {
            return 'Used the workspace thoughtfully to work out ideas!';
        }
        if ($item['got_there'] > 0 && $item['right_first'] < $item['got_there']) {
            return 'Kept thinking through tricky spots until it clicked!';
        }
        return 'Dove right in with curiosity and great focus!';
    }

    private static function practiceNote(array $item): string
    {
        $dayWord = $item['active_days'] === 1 ? 'day' : 'days';
        $qWord = $item['questions'] === 1 ? 'question' : 'questions';
        if ($item['got_there'] > $item['right_first']) {
            return "Explored {$item['questions']} {$qWord} over {$item['active_days']} {$dayWord} and kept trying until ideas clicked.";
        }
        return "Explored {$item['questions']} {$qWord} over {$item['active_days']} {$dayWord}.";
    }

    /** @return list<string> */
    private static function effortHighlights(
        string $name,
        int $activeDays,
        int $longestStreak,
        int $questions,
        int $games,
        int $lessons,
        int $workspace,
        int $hints,
        int $gotThere
    ): array {
        $items = [];
        if ($activeDays > 0) {
            $dayWord = $activeDays === 1 ? 'day' : 'days';
            $items[] = "Practiced on {$activeDays} {$dayWord}.";
        }
        if ($longestStreak >= 2) {
            $items[] = "Kept a {$longestStreak}-day learning streak going!";
        }
        if ($questions > 0) {
            $qWord = $questions === 1 ? 'question' : 'questions';
            $items[] = "Worked through {$questions} practice {$qWord}.";
        }
        if ($lessons > 0) {
            $lWord = $lessons === 1 ? 'lesson' : 'lessons';
            $items[] = "Completed {$lessons} {$lWord}.";
        }
        if ($games > 0) {
            $gWord = $games === 1 ? 'game' : 'games';
            $items[] = "Played {$games} learning {$gWord}.";
        }
        if ($workspace > 0) {
            $items[] = "{$name} used the workspace to sketch out thinking!";
        }
        if ($hints > 0 && $gotThere > 0) {
            $items[] = 'Used helpful hints to stick with new ideas until they clicked!';
        }
        return $items !== [] ? $items : ['Showed up with curiosity and effort this week!'];
    }

    private static function celebrationNote(string $name, int $students, int $questions): string
    {
        $sWord = $students === 1 ? 'student' : 'students';
        $qWord = $questions === 1 ? 'question' : 'questions';
        return "{$students} {$sWord} explored {$questions} {$qWord} in {$name}.";
    }

    /** @param array<string,mixed>|null $topSkill @return array{title:string, prompt:string, minutes:string, subject:string} */
    private static function pickActivity(?array $topSkill): array
    {
        if ($topSkill === null) {
            return self::ACTIVITIES['default'];
        }
        $subject = $topSkill['subject'] === 'ela' ? 'ela' : 'math';
        $strand = strtolower((string) ($topSkill['strand'] ?? ''));
        foreach (self::ACTIVITIES as $key => $activity) {
            if ($key !== 'default' && str_starts_with("{$subject}:{$strand}", $key)) {
                return $activity;
            }
        }
        return $subject === 'ela' ? self::ACTIVITIES['ela:reading comprehension'] : self::ACTIVITIES['math:number sense'];
    }

    /** @param list<string> $sortedDays */
    private static function longestStreak(array $sortedDays): int
    {
        $best = 0;
        $run = 0;
        $prev = null;
        foreach ($sortedDays as $day) {
            $current = new \DateTimeImmutable($day, new \DateTimeZone('UTC'));
            if ($prev !== null && $prev->modify('+1 day')->format('Y-m-d') === $day) {
                $run++;
            } else {
                $run = 1;
            }
            if ($run > $best) {
                $best = $run;
            }
            $prev = $current;
        }
        return $best;
    }

    private static function skillCode(string $skillId): string
    {
        return hash('fnv1a32', "digest:{$skillId}");
    }

    /** Strips accidental trailing grade labels, bracketed standard codes, or internal error tags from display strings. */
    private static function cleanDisplayText(string $text): string
    {
        $cleaned = preg_replace('/\s*\((?:grade|level)\s*(?:k|\d+)\)\s*/i', ' ', $text) ?? $text;
        $cleaned = preg_replace('/\s*\[[A-Za-z0-9._-]+\]\s*/', ' ', $cleaned) ?? $cleaned;
        $cleaned = preg_replace('/\bERR_[A-Z0-9_]+\b/', '', $cleaned) ?? $cleaned;
        $cleaned = trim((string) (preg_replace('/\s+/', ' ', $cleaned) ?? $cleaned));
        return $cleaned !== '' ? $cleaned : 'Practice skill';
    }

    private static function assertDateRange(string $from, string $to): void
    {
        foreach ([$from, $to] as $day) {
            if (!preg_match('/^(20\d\d)-(\d\d)-(\d\d)$/D', $day, $m) || !checkdate((int) $m[2], (int) $m[3], (int) $m[1])) {
                throw new \InvalidArgumentException('Dates must use YYYY-MM-DD format.');
            }
        }
        if ($from > $to) {
            throw new \InvalidArgumentException('Start date must not be after end date.');
        }
        $days = (int) (new \DateTimeImmutable($from, new \DateTimeZone('UTC')))
            ->diff(new \DateTimeImmutable($to, new \DateTimeZone('UTC')))->days + 1;
        if ($days > self::MAX_DAYS) {
            throw new \InvalidArgumentException('Date range must be at most 366 days.');
        }
    }

    /** @return list<array<string,mixed>> */
    private static function all(\PDO|Db $db, string $sql, array $params = []): array
    {
        $pdo = $db instanceof Db ? $db->pdo() : $db;
        $st = $pdo->prepare($sql);
        $st->execute($params);
        $rows = $st->fetchAll(\PDO::FETCH_ASSOC);
        $st->closeCursor();
        return $rows;
    }

    /** @return array<string,mixed>|null */
    private static function one(\PDO|Db $db, string $sql, array $params = []): ?array
    {
        $rows = self::all($db, $sql, $params);
        return $rows[0] ?? null;
    }
}

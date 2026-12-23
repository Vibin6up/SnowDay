<?php
/* The fake school: 1 owner, 3 teachers, 6 classes, 150 students, 30 days of answers (PLAT-90), with DASH-90's three
   special cases placed inside it:
     class 1: one child (seed-student-005) moves from grade 3 to grade 4 math at midday, 10 school days ago
     class 5: nobody plays for one whole Monday-Friday week
     class 6: its first day is today
   Everything is invented, and the same date and seed always give the same rows. */
declare(strict_types=1);

const SEED_TZ = 'America/Indiana/Indianapolis';
const SEED_CLASS_SIZE = 25;
// name, grade, teacher (1-3)
const SEED_CLASSES = [
    ['Pinecone Room', 3, 1], ['Icicle Room', 3, 1], ['Mitten Room', 1, 2],
    ['Glacier Room', 5, 2], ['Cocoa Room', 2, 3], ['Snowdrift Room', 4, 3],
];
const SEED_ABSENT_CLASS = 5;
const SEED_NEW_CLASS = 6;
const SEED_MOVED_STUDENT = 5;
// Winter words and made-up words, so nobody can be mistaken for a real child.
const SEED_NAMES = ['Acorn', 'Badger', 'Birch', 'Bramble', 'Comet', 'Cricket', 'Frostle', 'Snizzle', 'Mibbet', 'Flurry', 'Frost',
    'Gosling', 'Heron', 'Wuffin', 'Pobbin', 'Toffle', 'Marten', 'Nutmeg', 'Otter', 'Pebble', 'Pine', 'Plover', 'Sparrow', 'Tundra', 'Zibble'];
const SEED_CODE_CHARS = 'CDFHJKMNPRTVWX234679';   // PLAT-40: no vowels or look-alikes

/** @return array<string, list<array<string, mixed>>> table name => rows, parents before children */
function seed_school(array $catalog, DateTimeImmutable $now, int $seed): array
{
    $rnd = new Random\Randomizer(new Random\Engine\Mt19937($seed));
    $tz = new DateTimeZone(SEED_TZ);
    $utc = new DateTimeZone('UTC');
    $now = $now->setTimezone($tz);
    $today = $now->setTime(0, 0);
    $sql = fn (DateTimeImmutable $t): string => $t->setTimezone($utc)->format('Y-m-d H:i:s');
    $chance = fn (float $p): bool => $rnd->getInt(1, 1000) <= $p * 1000;
    $letters = function (string $from, int $n) use ($rnd): string {
        $out = '';
        while (strlen($out) < $n) {
            $out .= $from[$rnd->getInt(0, strlen($from) - 1)];
        }
        return $out;
    };
    $publicId = fn (): string => $letters('abcdefghijkmnpqrstuvwxyz23456789', 12);
    // UUID v7: the time in front, random behind, as the game will make them.
    $uuid = function (DateTimeImmutable $t) use ($rnd): string {
        $b = substr(pack('J', (int) $t->format('Uv')), 2) . $rnd->getBytes(10);
        $b[6] = chr(ord($b[6]) & 0x0f | 0x70);
        $b[8] = chr(ord($b[8]) & 0x3f | 0x80);
        return $b;
    };

    $schoolDays = [];
    for ($back = 30; $back >= 1; $back--) {
        $day = $today->modify("-$back days");
        if ((int) $day->format('N') <= 5) {
            $schoolDays[] = $day;
        }
    }
    $start = $schoolDays[0]->setTime(8, 0);
    $movedAt = $schoolDays[count($schoolDays) - 10]->setTime(12, 0);
    $absentFrom = $today->modify('monday this week')->modify('-7 days');
    $absentTo = $absentFrom->modify('+4 days');

    $out = array_fill_keys(['skills', 'skill_standards', 'users', 'staff_tour', 'classes', 'class_staff', 'class_settings', 'enrollments',
        'student_settings', 'wallets', 'game_sessions', 'answer_events'], []);

    foreach ($catalog['skills'] as $i => $s) {
        $out['skills'][] = ['skill_key' => $i + 1, 'skill_id' => $s['id'], 'subject' => $s['subject'], 'name' => $s['name'],
            'strand' => $s['strand'], 'grade_lo' => $s['grade_lo'], 'grade_hi' => $s['grade_hi']];
    }
    // The standard code belongs to a skill AND a question grade (some skills change code from grade to grade, and
    // two have none in the 2023 set). An answer copies the code of the grade it was asked at.
    $keyOf = array_column($out['skills'], 'skill_key', 'skill_id');
    $codeOf = [];
    foreach ($catalog['skill_standards'] as $c) {
        $out['skill_standards'][] = ['skill_key' => $keyOf[$c['skill_id']], 'question_grade' => $c['question_grade'],
            'standards_version' => $c['standards_version'], 'standard_code' => $c['standard_code']];
        $codeOf[$keyOf[$c['skill_id']]][$c['question_grade']] = $c['standard_code'];
    }
    $poolFor = function (string $subject, int $grade) use ($out): array {
        static $made = [];
        return $made["$subject$grade"] ??= array_values(array_filter($out['skills'],
            fn ($s) => $s['subject'] === $subject && $s['grade_lo'] <= $grade && $grade <= $s['grade_hi']));
    };
    $games = array_column($catalog['games'], 'id');

    $user = function (int $id, string $role, string $name, string $sub, ?string $email, DateTimeImmutable $made) use ($publicId, $sql, $today): array {
        $staff = $role !== 'student';
        return ['id' => $id, 'public_id' => $publicId(), 'auth_type' => 'google', 'google_sub' => $sub, 'email' => $email,
            'role' => $role, 'role_source' => $staff ? 'owner' : 'domain', 'approval' => $staff ? 'approved' : 'none',
            'approved_via' => $staff ? 'owner' : null, 'approved_at' => $staff ? $sql($made) : null,
            'display_name' => $name, 'created_at' => $sql($made), 'last_active_day' => $staff ? $today->format('Y-m-d') : null];
    };
    $out['users'][] = $user(1, 'owner', 'Owner S.', 'seed-owner', 'owner@example.test', $start);
    foreach ([1, 2, 3] as $t) {
        $out['users'][] = $user(1 + $t, 'teacher', "Teacher $t", "seed-teacher-$t", "teacher$t@example.test", $start);
    }
    // They have been here for a month: the dashboard's guided tour does not open by itself for them (P-50).
    foreach ([1, 2, 3, 4] as $adult) {
        $out['staff_tour'][] = ['user_id' => $adult, 'chapter' => 'offered', 'seen_at' => $sql($start)];
    }

    foreach (SEED_CLASSES as $c => [$className, $grade, $teacher]) {
        $classId = $c + 1;
        $teacherId = 1 + $teacher;
        $isNew = $classId === SEED_NEW_CLASS;
        $opened = $isNew ? $now->modify('-50 minutes') : $start;
        $out['classes'][] = ['id' => $classId, 'public_id' => $publicId(), 'owner_user_id' => $teacherId, 'name' => $className,
            'grade' => $grade, 'join_code' => $letters(SEED_CODE_CHARS, 6), 'domain_lock' => 'any', 'tz' => SEED_TZ,
            'school_year' => (int) $today->format('Y') - ((int) $today->format('n') < 7 ? 1 : 0),
            'created_at' => $sql($opened), 'updated_at' => $sql($opened)];
        $out['class_staff'][] = ['class_id' => $classId, 'user_id' => $teacherId, 'staff_role' => 'owner',
            'added_by' => $teacherId, 'added_at' => $sql($opened)];
        $out['class_settings'][] = ['class_id' => $classId, 'appearance_grade' => $grade, 'q_grade_math' => $grade,
            'q_grade_ela' => $grade, 'game_json' => '{}', 'updated_by' => $teacherId, 'updated_at' => $sql($opened)];

        for ($k = 0; $k < SEED_CLASS_SIZE; $k++) {
            $n = $c * SEED_CLASS_SIZE + $k + 1;
            $id = 4 + $n;
            $moved = $n === SEED_MOVED_STUDENT;
            $student = $user($id, 'student', SEED_NAMES[$k] . ' ' . chr(65 + $c) . '.', sprintf('seed-student-%03d', $n), null, $opened);
            $out['enrollments'][] = ['class_id' => $classId, 'user_id' => $id, 'status' => 'active', 'joined_at' => $sql($opened)];
            // Every student has a wallet row from the start: it is the row that coin grants lock and add to.
            $out['wallets'][] = ['user_id' => $id, 'balance' => 0, 'updated_at' => $sql($opened)];
            if ($moved) {
                $out['student_settings'][] = ['class_id' => $classId, 'user_id' => $id, 'appearance_grade' => null,
                    'q_grade_math' => $grade + 1, 'q_grade_ela' => null, 'updated_by' => $teacherId, 'updated_at' => $sql($movedAt)];
            }

            // When this child plays: a few games on most school days.
            $starts = [];
            if ($isNew) {
                $starts = [$now->modify('-40 minutes'), $now->modify('-20 minutes')];
            } else {
                foreach ($schoolDays as $day) {
                    if ($moved && $day == $movedAt->setTime(0, 0)) {
                        $starts[] = $day->setTime(9, 30);     // both sides of the move, on the same day
                        $starts[] = $day->setTime(13, 0);
                    } elseif (!($classId === SEED_ABSENT_CLASS && $day >= $absentFrom && $day <= $absentTo) && $chance(0.85)) {
                        for ($g = $rnd->getInt(1, 3), $hour = 9; $g > 0; $g--, $hour += 2) {
                            $starts[] = $day->setTime($hour, $rnd->getInt(0, 45));
                        }
                    }
                }
            }

            $ability = ['math' => $rnd->getInt(45, 92) / 100, 'ela' => $rnd->getInt(45, 92) / 100];
            foreach ($starts as $at) {
                $sid = $uuid($at);
                $game = $games[$rnd->getInt(0, count($games) - 1)];
                $day = $at->format('Y-m-d');
                $total = $rnd->getInt(4, 8);
                $right = 0;
                $moveDay = $moved && $day === $movedAt->format('Y-m-d');     // math only, so both grades surely show
                $t = $at;
                for ($q = 0; $q < $total; $q++) {
                    $subject = $moveDay || $chance(0.5) ? 'math' : 'ela';
                    $qGrade = $moved && $subject === 'math' && $at >= $movedAt ? $grade + 1 : $grade;
                    $pool = $poolFor($subject, $qGrade);
                    $skill = $pool[$rnd->getInt(0, count($pool) - 1)];
                    $ok = $chance($ability[$subject]);
                    $right += (int) $ok;
                    $ms = $rnd->getInt(2500, 24000);
                    $t = $t->modify('+' . ($rnd->getInt(20, 50) + intdiv($ms, 1000)) . ' seconds');
                    $out['answer_events'][] = ['user_id' => $id, 'eid' => $uuid($t), 'class_id' => $classId,
                        'occurred_at' => $sql($t), 'local_day' => $day, 'skill_key' => $skill['skill_key'],
                        'standard_code' => $codeOf[$skill['skill_key']][$qGrade], 'subject' => $subject, 'question_grade' => $qGrade,
                        'correct_first' => (int) $ok, 'attempts' => $ok ? 1 : 2, 'response_ms' => $ms, 'game_id' => $game,
                        'client_sid' => $sid, 'received_at' => $sql($t->modify('+5 seconds'))];
                }
                $out['game_sessions'][] = ['user_id' => $id, 'class_id' => $classId, 'client_sid' => $sid, 'game_id' => $game,
                    'started_at' => $sql($at), 'local_day' => $day, 'duration_s' => $t->getTimestamp() - $at->getTimestamp(),
                    'right_first' => $right, 'total_q' => $total];
                $student['last_active_day'] = $day;
            }
            $out['users'][] = $student;
        }
    }
    return $out;
}

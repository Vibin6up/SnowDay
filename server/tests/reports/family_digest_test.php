<?php
/* Standalone SQLite in-memory tests for SnowDay\Reports\FamilyDigest (D116 privacy + positive family notes). */
declare(strict_types=1);

require dirname(__DIR__, 2) . '/src/autoload.php';

use SnowDay\Reports\FamilyDigest;

$assertions = 0;

function ok(bool $cond, string $message): void
{
    global $assertions;
    $assertions++;
    if (!$cond) {
        fwrite(STDERR, "FAIL: {$message}\n");
        exit(1);
    }
}

function eq(mixed $expected, mixed $actual, string $message): void
{
    global $assertions;
    $assertions++;
    if ($expected !== $actual) {
        fwrite(
            STDERR,
            "FAIL: {$message}\n  expected: " . json_encode($expected) . "\n  actual:   " . json_encode($actual) . "\n"
        );
        exit(1);
    }
}

function throws(callable $fn, string $message): void
{
    global $assertions;
    $assertions++;
    try {
        $fn();
    } catch (\Throwable) {
        return;
    }
    fwrite(STDERR, "FAIL: expected exception — {$message}\n");
    exit(1);
}

/** @return list<string> */
function collectStrings(mixed $value): array
{
    if (is_string($value)) {
        return [$value];
    }
    if (!is_array($value)) {
        return [];
    }
    $out = [];
    foreach ($value as $v) {
        foreach (collectStrings($v) as $s) {
            $out[] = $s;
        }
    }
    return $out;
}

/** @return list<string> */
function collectKeys(mixed $value): array
{
    if (!is_array($value)) {
        return [];
    }
    $out = [];
    foreach ($value as $k => $v) {
        if (is_string($k)) {
            $out[] = $k;
        }
        foreach (collectKeys($v) as $child) {
            $out[] = $child;
        }
    }
    return $out;
}

function assertPositiveTone(array $payload, string $label): void
{
    $forbiddenKeys = [
        'level', 'levels', 'level_name', 'question_grade', 'standard_code',
        'skill_id', 'error_tag', 'error_tag2', 'wrong', 'rushed',
        'rapid_count', 'no_answer', 'score', 'band', 'rank', 'percentile',
    ];
    $keys = collectKeys($payload);
    foreach ($forbiddenKeys as $fk) {
        ok(!in_array($fk, $keys, true), "{$label}: forbidden key '{$fk}' must not appear");
    }

    $forbiddenPatterns = [
        '/\b(?:rank|ranking|ranked|percentile|peer|peers|classmate|classmates|other students?|top \d+|bottom \d+)\b/i',
        '/\b(?:ahead of|behind|compared to|class average|outperformed|highest in|lowest in)\b/i',
        '/\b(?:fail|failed|failing|failure|wrong|incorrect|mistake|mistakes|bad|poor|weak|weakest|lazy|slow|rushed|absent|inactive|missed|missing|struggl\w*|deficit|needs help|slipping|low score)\b/i',
        '/\b(?:grade|level)\s*(?:k|\d+)\b/i',
        '/\b[me][0-5]_[a-z0-9_]+\b/',
        '/\b\d+\.[A-Z]{2,3}\.[A-Z0-9.]+\b/',
        '/\b(?:ERR_[A-Z0-9_]+|rapid_count|no_answer|error_tag|question_grade)\b/',
    ];

    foreach (collectStrings($payload) as $text) {
        foreach ($forbiddenPatterns as $pattern) {
            ok(
                preg_match($pattern, $text) !== 1,
                "{$label}: forbidden wording matching {$pattern} found in: {$text}"
            );
        }
    }
}

function makeDb(): \PDO
{
    $pdo = new \PDO('sqlite::memory:');
    $pdo->setAttribute(\PDO::ATTR_ERRMODE, \PDO::ERRMODE_EXCEPTION);
    $pdo->setAttribute(\PDO::ATTR_DEFAULT_FETCH_MODE, \PDO::FETCH_ASSOC);

    $pdo->exec('
        CREATE TABLE users (
            id INTEGER PRIMARY KEY,
            public_id TEXT NOT NULL,
            display_name TEXT NOT NULL,
            role TEXT NOT NULL,
            status TEXT NOT NULL
        );
        CREATE TABLE classes (
            id INTEGER PRIMARY KEY,
            public_id TEXT NOT NULL,
            name TEXT NOT NULL,
            status TEXT NOT NULL
        );
        CREATE TABLE enrollments (
            class_id INTEGER NOT NULL,
            user_id INTEGER NOT NULL,
            status TEXT NOT NULL,
            PRIMARY KEY (class_id, user_id)
        );
        CREATE TABLE skills (
            skill_key INTEGER PRIMARY KEY,
            skill_id TEXT NOT NULL,
            subject TEXT NOT NULL,
            name TEXT NOT NULL,
            strand TEXT
        );
        CREATE TABLE daily_skill_stats (
            user_id INTEGER NOT NULL,
            local_day TEXT NOT NULL,
            class_id INTEGER NOT NULL,
            skill_key INTEGER NOT NULL,
            question_grade INTEGER NOT NULL,
            level INTEGER NOT NULL DEFAULT 0,
            total INTEGER NOT NULL DEFAULT 0,
            right_first INTEGER NOT NULL DEFAULT 0,
            got_there INTEGER NOT NULL DEFAULT 0,
            rapid_count INTEGER NOT NULL DEFAULT 0,
            attempts_sum INTEGER NOT NULL DEFAULT 0,
            ms_sum INTEGER NOT NULL DEFAULT 0,
            ms_count INTEGER NOT NULL DEFAULT 0,
            hints_sum INTEGER NOT NULL DEFAULT 0,
            help_count INTEGER NOT NULL DEFAULT 0,
            wb_count INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (user_id, local_day, class_id, skill_key, question_grade, level)
        );
        CREATE TABLE daily_student_stats (
            user_id INTEGER NOT NULL,
            local_day TEXT NOT NULL,
            class_id INTEGER NOT NULL,
            answers INTEGER NOT NULL DEFAULT 0,
            right_first INTEGER NOT NULL DEFAULT 0,
            math_total INTEGER NOT NULL DEFAULT 0,
            math_right INTEGER NOT NULL DEFAULT 0,
            ela_total INTEGER NOT NULL DEFAULT 0,
            ela_right INTEGER NOT NULL DEFAULT 0,
            rapid_count INTEGER NOT NULL DEFAULT 0,
            lessons_done INTEGER NOT NULL DEFAULT 0,
            games INTEGER NOT NULL DEFAULT 0,
            play_secs INTEGER NOT NULL DEFAULT 0,
            active_secs INTEGER NOT NULL DEFAULT 0,
            question_secs INTEGER NOT NULL DEFAULT 0,
            coins_earned INTEGER NOT NULL DEFAULT 0,
            coins_spent INTEGER NOT NULL DEFAULT 0,
            coins_gifted INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (user_id, local_day, class_id)
        );
    ');

    $classStmt = $pdo->prepare('INSERT INTO classes (id, public_id, name, status) VALUES (?, ?, ?, ?)');
    $classStmt->execute([1, 'cls_alpha001', 'Sample Class A', 'active']);
    $classStmt->execute([2, 'cls_other002', 'Sample Class B', 'active']);
    $classStmt->execute([3, 'cls_archv003', 'Archived Class', 'archived']);

    $skillStmt = $pdo->prepare('INSERT INTO skills (skill_key, skill_id, subject, name, strand) VALUES (?, ?, ?, ?, ?)');
    $skillStmt->execute([1, 'm3_addfrac', 'math', 'Add Fractions', 'Number Sense']);
    $skillStmt->execute([2, 'm3_shapes', 'math', 'Compare Shapes', 'Geometry']);
    $skillStmt->execute([3, 'e3_mainidea', 'ela', 'Main Idea', 'Reading Comprehension: Informational']);
    $skillStmt->execute([4, 'e0_letters', 'ela', 'Letter Sounds', 'Reading Foundations: Phonics']);
    $skillStmt->execute([5, 'm2_measure', 'math', 'Estimate Lengths', 'Measurement']);

    $userStmt = $pdo->prepare('INSERT INTO users (id, public_id, display_name, role, status) VALUES (?, ?, ?, ?, ?)');
    $enrStmt = $pdo->prepare('INSERT INTO enrollments (class_id, user_id, status) VALUES (?, ?, ?)');
    for ($i = 1; $i <= 14; $i++) {
        $label = sprintf('Learner%02d', $i);
        $userStmt->execute([$i, sprintf('stu_%08d', $i), $label, 'student', 'active']);
        if ($i <= 12) {
            $enrStmt->execute([1, $i, 'active']);
        }
    }
    // Student 13 left Class 1; student 14 is in Class 2 only.
    $enrStmt->execute([1, 13, 'left']);
    $enrStmt->execute([2, 14, 'active']);

    return $pdo;
}

function addSkillStat(\PDO $pdo, int $uid, string $day, int $cid, int $sk, int $grade, int $total, int $first, int $got, int $hints = 0, int $wb = 0, int $rapid = 0): void
{
    $stmt = $pdo->prepare(
        'INSERT INTO daily_skill_stats (user_id, local_day, class_id, skill_key, question_grade, level, total, right_first, got_there, rapid_count, help_count, wb_count)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    $stmt->execute([$uid, $day, $cid, $sk, $grade, $grade, $total, $first, $got, $rapid, $hints, $wb]);
}

function addStudentStat(\PDO $pdo, int $uid, string $day, int $cid, int $games, int $activeSecs, int $lessons): void
{
    $stmt = $pdo->prepare(
        'INSERT INTO daily_student_stats (user_id, local_day, class_id, games, active_secs, lessons_done)
         VALUES (?, ?, ?, ?, ?, ?)'
    );
    $stmt->execute([$uid, $day, $cid, $games, $activeSecs, $lessons]);
}

echo "- Family Progress Note (active week + cross-class/student isolation)\n";
$pdo = makeDb();
// Learner01 practiced across two levels of Add Fractions (must merge into one skill entry with zero level labels).
addSkillStat($pdo, 1, '2026-12-07', 1, 1, 3, 6, 4, 6, 1, 2);
addSkillStat($pdo, 1, '2026-12-08', 1, 1, 4, 4, 3, 4, 0, 1);
addSkillStat($pdo, 1, '2026-12-09', 1, 3, 3, 5, 3, 5, 1, 0);
// Data from another class (class 2) and another student (user 2) must NOT leak into Learner01's Class 1 note.
addSkillStat($pdo, 1, '2026-12-10', 2, 2, 3, 99, 99, 99);
addSkillStat($pdo, 2, '2026-12-10', 1, 2, 3, 50, 50, 50);
// Earlier-week data outside range must not count.
addSkillStat($pdo, 1, '2026-11-30', 1, 5, 2, 20, 20, 20);
addStudentStat($pdo, 1, '2026-12-07', 1, 2, 420, 1);
addStudentStat($pdo, 1, '2026-12-08', 1, 1, 300, 0);

$note = FamilyDigest::familyNote($pdo, 1, 1, '2026-12-07', '2026-12-13');
eq('family_progress_note', $note['note_type'], 'note_type');
eq(true, $note['print_ready'], 'print_ready');
eq(false, $note['is_empty'], 'is_empty false');
eq('Learner01', $note['student']['name'], 'student name');
eq(3, $note['effort']['active_days'], 'active_days isolated to class 1 and range');
eq(3, $note['effort']['longest_streak_days'], 'longest_streak_days across Mon-Tue-Wed');
eq(15, $note['effort']['questions_practiced'], 'questions summed across levels only in class 1');
eq(3, $note['effort']['games_played'], 'games_played');
eq(1, $note['effort']['lessons_completed'], 'lessons_completed');
eq(3, $note['effort']['workspace_uses'], 'workspace_uses');
eq(2, $note['effort']['helpful_hints_used'], 'helpful_hints_used');
eq(2, count($note['skills_practiced']), 'multi-level skill merged into one entry');
eq(2, count($note['strengths']), 'strengths populated');
ok(!empty($note['home_activity']['prompt']), 'home activity prompt present');
assertPositiveTone($note, 'active family note');

echo "- Family Progress Note (tough week still 100% warm & non-shaming)\n";
addSkillStat($pdo, 4, '2026-12-07', 1, 4, 0, 10, 0, 0, 3, 2, 6);
$tough = FamilyDigest::familyNote($pdo, 1, 4, '2026-12-07', '2026-12-13');
eq(false, $tough['is_empty'], 'tough week is not empty');
eq(10, $tough['effort']['questions_practiced'], 'tough week questions counted');
assertPositiveTone($tough, 'tough-week family note');

echo "- Family Progress Note (empty week graceful note)\n";
addSkillStat($pdo, 3, '2026-11-20', 1, 1, 3, 8, 8, 8);
$empty = FamilyDigest::familyNote($pdo, 1, 3, '2026-12-07', '2026-12-13');
eq(true, $empty['is_empty'], 'empty week flag');
eq(0, $empty['effort']['active_days'], 'empty week active_days');
eq(0, $empty['effort']['longest_streak_days'], 'empty week streak');
eq([], $empty['strengths'], 'empty week strengths');
eq([], $empty['skills_practiced'], 'empty week skills_practiced');
ok(!empty($empty['home_activity']['prompt']), 'empty week includes home activity prompt');
assertPositiveTone($empty, 'empty-week family note');

echo "- Family Progress Note access & input guards\n";
throws(fn () => FamilyDigest::familyNote($pdo, 1, 13, '2026-12-07', '2026-12-13'), 'removed student refused');
throws(fn () => FamilyDigest::familyNote($pdo, 1, 14, '2026-12-07', '2026-12-13'), 'student in another class refused');
throws(fn () => FamilyDigest::familyNote($pdo, 3, 1, '2026-12-07', '2026-12-13'), 'archived class refused');
throws(fn () => FamilyDigest::familyNote($pdo, 1, 1, '2026-12-14', '2026-12-13'), 'reversed date range refused');

echo "- Weekly Class Pulse (safe=1 whole-class <5 suppression)\n";
$pdoSmall = makeDb();
for ($u = 1; $u <= 4; $u++) {
    addSkillStat($pdoSmall, $u, '2026-12-07', 1, 1, 3, 5, 4, 5);
}
$pulsePrivate = FamilyDigest::classPulse($pdoSmall, 1, '2026-12-07', '2026-12-13', false);
eq(4, $pulsePrivate['students_active'], 'teacher private view shows exact 4');
eq(1, count($pulsePrivate['top_celebrated_skills']), 'private view shows skill');
eq(['3'], $pulsePrivate['top_celebrated_skills'][0]['levels'], 'private view includes level');

$pulseSafe = FamilyDigest::classPulse($pdoSmall, 1, '2026-12-07', '2026-12-13', true);
eq(true, $pulseSafe['safe'], 'safe flag');
eq(true, $pulseSafe['few'], 'few flag when 4 active');
eq(true, $pulseSafe['suppressed'], 'suppressed flag');
eq(null, $pulseSafe['active_days'], 'active_days hidden when <5');
eq(null, $pulseSafe['students_active'], 'students_active hidden when <5');
eq(null, $pulseSafe['questions_practiced'], 'questions_practiced hidden when <5');
eq([], $pulseSafe['active_day_list'], 'active_day_list hidden when <5');
eq([], $pulseSafe['top_celebrated_skills'], 'skills hidden when <5');
foreach (collectStrings($pulseSafe) as $s) {
    ok(!str_contains($s, 'Learner'), "safe pulse strips student names: {$s}");
    ok(!str_contains($s, 'm3_addfrac'), "safe pulse strips raw skill_id: {$s}");
}

echo "- Weekly Class Pulse (safe=1 empty class)\n";
$pdoEmpty = makeDb();
$pulseEmpty = FamilyDigest::classPulse($pdoEmpty, 1, '2026-12-07', '2026-12-13', true);
eq(true, $pulseEmpty['is_empty'], 'empty class is_empty');
eq(false, $pulseEmpty['few'], 'empty class is not few');
eq(0, $pulseEmpty['active_days'], 'empty class active_days = 0');
eq([], $pulseEmpty['top_celebrated_skills'], 'empty class skills empty');

echo "- Weekly Class Pulse (safe=1 complement suppression: [2, 10 subset] -> both suppressed)\n";
$pdoComp1 = makeDb();
// Skill 4 (Letter Sounds): learners 1, 2 (<5).
addSkillStat($pdoComp1, 1, '2026-12-07', 1, 4, 0, 5, 2, 3, 2);
addSkillStat($pdoComp1, 2, '2026-12-07', 1, 4, 0, 5, 2, 3, 2);
// Skill 1 (Add Fractions): learners 1..10 (union with skill 4 is still 10; dropping skill 4 leaves union size 2 < 5, so skill 1 must also drop!).
for ($u = 1; $u <= 10; $u++) {
    addSkillStat($pdoComp1, $u, '2026-12-08', 1, 1, 3, 6, 5, 6);
}
$comp1 = FamilyDigest::classPulse($pdoComp1, 1, '2026-12-07', '2026-12-13', true);
eq(true, $comp1['suppressed'], 'complement suppressed flag');
eq(true, $comp1['few'], 'all skills withheld -> few true');
eq([], $comp1['top_celebrated_skills'], 'both skill 4 and complement skill 1 dropped');
eq(2, $comp1['withheld_skills'], 'withheld_skills = 2');
ok(!str_contains($comp1['gentle_focus_note'], 'Letter Sounds'), 'focus note must not mention suppressed skill 4');
ok(!str_contains($comp1['gentle_focus_note'], 'Add Fractions'), 'focus note must not mention complement-suppressed skill 1');

echo "- Weekly Class Pulse (safe=1 complement suppression: [2, 5 union=5, 7] -> only 7 kept)\n";
$pdoComp2 = makeDb();
// Skill 4 (Letter Sounds): learners 1, 2 (size 2).
addSkillStat($pdoComp2, 1, '2026-12-07', 1, 4, 0, 4, 1, 2, 2);
addSkillStat($pdoComp2, 2, '2026-12-07', 1, 4, 0, 4, 1, 2, 2);
// Skill 2 (Compare Shapes): learners 1..5 (size 5; dropped so union of dropped = {1..5}, size 5 >= 5).
for ($u = 1; $u <= 5; $u++) {
    addSkillStat($pdoComp2, $u, '2026-12-08', 1, 2, 3, 5, 4, 5);
}
// Skill 1 (Add Fractions): learners 6..12 (size 7; kept!).
for ($u = 6; $u <= 12; $u++) {
    addSkillStat($pdoComp2, $u, '2026-12-08', 1, 1, 3, 6, 5, 6);
}
// Removed learner 13 and class 2 learner 14 must be excluded.
addSkillStat($pdoComp2, 13, '2026-12-09', 1, 5, 2, 10, 10, 10);
addSkillStat($pdoComp2, 14, '2026-12-09', 2, 5, 2, 10, 10, 10);
// Add 1 more day with 4 active learners (Thu) and 1 day with 5 active learners (Wed).
for ($u = 6; $u <= 9; $u++) {
    addSkillStat($pdoComp2, $u, '2026-12-10', 1, 1, 4, 3, 2, 3);
}
for ($u = 6; $u <= 10; $u++) {
    addSkillStat($pdoComp2, $u, '2026-12-09', 1, 1, 4, 3, 2, 3);
}
// Multi-level small skill: 3 unique learners each at 2 levels = 3 students (NOT 6!), must be dropped!
// Wait: put learners 1, 2, 3 on skill 3 at levels 3 and 4.
for ($u = 1; $u <= 3; $u++) {
    addSkillStat($pdoComp2, $u, '2026-12-08', 1, 3, 3, 2, 2, 2);
    addSkillStat($pdoComp2, $u, '2026-12-08', 1, 3, 4, 2, 2, 2);
}

$comp2Priv = FamilyDigest::classPulse($pdoComp2, 1, '2026-12-07', '2026-12-13', false);
eq(4, $comp2Priv['active_days'], 'private pulse sees 4 active days (Mon-Thu), excluding removed/other-class');
eq(12, $comp2Priv['students_active'], 'private pulse counts 12 active students');

$comp2Safe = FamilyDigest::classPulse($pdoComp2, 1, '2026-12-07', '2026-12-13', true);
eq(2, $comp2Safe['active_days'], 'safe pulse keeps only days with >=5 students (Tue, Wed)');
eq(['2026-12-08', '2026-12-09'], $comp2Safe['active_day_list'], 'safe active_day_list exact');
eq(2, $comp2Safe['withheld_days'], 'Mon (2) and Thu (4) withheld');
eq(1, count($comp2Safe['top_celebrated_skills']), 'only skill 1 (7 students) kept after dropping skills 4(2), 3(3), 2(5)');
eq('Add Fractions', $comp2Safe['top_celebrated_skills'][0]['name'], 'kept skill is Add Fractions');
eq(7, $comp2Safe['top_celebrated_skills'][0]['students'], 'multi-level skill 1 counts unique students');
eq(3, $comp2Safe['withheld_skills'], 'skills 4, 3, and 2 withheld');
ok(!str_contains($comp2Safe['gentle_focus_note'], 'Letter Sounds'), 'no suppressed skill 4 in focus note');
ok(!str_contains($comp2Safe['gentle_focus_note'], 'Main Idea'), 'no suppressed multi-level skill 3 in focus note');
ok(!str_contains($comp2Safe['gentle_focus_note'], 'Compare Shapes'), 'no complement-suppressed skill 2 in focus note');

// Verify no levels, raw skill IDs, or student names anywhere in safe output.
$safeKeys = collectKeys($comp2Safe);
foreach (['level', 'levels', 'level_name', 'question_grade', 'standard_code', 'skill_id'] as $fk) {
    ok(!in_array($fk, $safeKeys, true), "safe pulse must not include key '{$fk}'");
}
foreach (collectStrings($comp2Safe) as $s) {
    ok(!str_contains($s, 'Learner'), "safe pulse must not contain student names: {$s}");
    ok(preg_match('/\b[me][0-5]_[a-z0-9_]+\b/', $s) !== 1, "safe pulse must not contain raw skill_id: {$s}");
    ok(preg_match('/\b(?:grade|level)\s*(?:k|\d+)\b/i', $s) !== 1, "safe pulse must not contain grade/level label: {$s}");
}

echo "- Weekly Class Pulse (safe=1 disjoint small skills [2, 3] union=5 -> 6 kept)\n";
$pdoComp3 = makeDb();
// Skill 4: {1,2} (2), Skill 3: {3,4,5} (3 disjoint), Skill 1: {5..10} (6).
addSkillStat($pdoComp3, 1, '2026-12-08', 1, 4, 0, 5, 3, 4);
addSkillStat($pdoComp3, 2, '2026-12-08', 1, 4, 0, 5, 3, 4);
addSkillStat($pdoComp3, 3, '2026-12-08', 1, 3, 3, 5, 3, 4);
addSkillStat($pdoComp3, 4, '2026-12-08', 1, 3, 3, 5, 3, 4);
addSkillStat($pdoComp3, 5, '2026-12-08', 1, 3, 3, 5, 3, 4);
for ($u = 5; $u <= 10; $u++) {
    addSkillStat($pdoComp3, $u, '2026-12-08', 1, 1, 3, 5, 4, 5);
}
$comp3 = FamilyDigest::classPulse($pdoComp3, 1, '2026-12-07', '2026-12-13', true);
eq(1, count($comp3['top_celebrated_skills']), 'disjoint 2+3 union reaches 5 so skill 1 (6) stays visible');
eq('Add Fractions', $comp3['top_celebrated_skills'][0]['name'], 'Add Fractions kept');
eq(2, $comp3['withheld_skills'], 'skills 4 and 3 withheld');

echo "PASS: {$assertions} assertions\n";

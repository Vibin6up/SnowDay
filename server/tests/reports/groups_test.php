<?php
/* Standalone test for GroupReports (Plan 3.3, D116 projector privacy).
   Runs completely in-memory against SQLite — no MariaDB server or external network required. */
declare(strict_types=1);

require __DIR__ . '/../lib.php';

use SnowDay\Core\{App, Call, Caller, Db, NoSessions, PrivateConfig, Request, Router, SchoolDay};
use SnowDay\Reports\{ClassReports, Counts, GroupReports};
use SnowDay\Sync\{Catalog, Clock};

/** Tiny SQLite PDO subclass that only translates RateLimiter's MySQL upsert syntax. */
final class GroupTestPdo extends \PDO
{
    public function prepare(string $query, array $options = []): \PDOStatement|false
    {
        if (str_contains($query, 'INTO rate_limits') && str_contains($query, 'ON DUPLICATE KEY UPDATE')) {
            $query = 'INSERT INTO rate_limits (bucket, window_start, hits) VALUES (?, ?, 1)'
                . ' ON CONFLICT(bucket, window_start) DO UPDATE SET hits = MIN(hits + 1, 60000)';
        }
        return parent::prepare($query, $options);
    }
}

function make_app(): array
{
    $tmp = tempnam(sys_get_temp_dir(), 'sd-grp-cfg-');
    register_shutdown_function(static function () use ($tmp): void {
        @unlink($tmp);
    });
    $p1 = bin2hex(random_bytes(24));
    $p2 = bin2hex(random_bytes(24));
    $p3 = bin2hex(random_bytes(24));
    $cfg = [
        'env' => 'local',
        'email_pepper' => $p1,
        'ip_pepper' => $p2,
        'csrf_key' => $p3,
        'default_tz' => 'America/Indiana/Indianapolis',
        'cookie' => ['secure' => false],
        'db' => ['dsn' => 'sqlite::memory:', 'user' => 'test', 'password' => getenv('SD_TEST_DB_PASS') ?: 'placeholder'],
    ];
    file_put_contents($tmp, '<?php return ' . var_export($cfg, true) . ";\n");
    putenv("SNOWDAY_CONFIG=$tmp");
    $config = PrivateConfig::load(dirname(__DIR__, 2), '');
    $app = new App($config, new Router([]), new NoSessions());

    $pdo = new GroupTestPdo('sqlite::memory:', null, null, [
        \PDO::ATTR_ERRMODE => \PDO::ERRMODE_EXCEPTION,
        \PDO::ATTR_DEFAULT_FETCH_MODE => \PDO::FETCH_ASSOC,
    ]);
    $ref = new \ReflectionProperty(Db::class, 'pdo');
    $ref->setValue($app->db, $pdo);

    init_schema($pdo);
    return [$app, $pdo, $config];
}

function init_schema(\PDO $pdo): void
{
    $pdo->exec('
        CREATE TABLE flags (name TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE rate_limits (bucket BLOB NOT NULL, window_start INTEGER NOT NULL, hits INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (bucket, window_start));
        CREATE TABLE users (id INTEGER PRIMARY KEY, public_id TEXT NOT NULL, role TEXT NOT NULL, status TEXT NOT NULL, display_name TEXT NOT NULL);
        CREATE TABLE classes (id INTEGER PRIMARY KEY, public_id TEXT NOT NULL, owner_user_id INTEGER NOT NULL, status TEXT NOT NULL);
        CREATE TABLE family_classes (class_id INTEGER PRIMARY KEY);
        CREATE TABLE parent_agreements (id INTEGER PRIMARY KEY, parent_no INTEGER NOT NULL, child_no INTEGER NOT NULL, policy_version INTEGER NOT NULL, withdrawn_at TEXT NULL, keep_until TEXT NULL);
        CREATE TABLE enrollments (class_id INTEGER NOT NULL, user_id INTEGER NOT NULL, status TEXT NOT NULL, live_user INTEGER NULL, PRIMARY KEY (class_id, user_id));
        CREATE TABLE skills (skill_key INTEGER PRIMARY KEY, skill_id TEXT NOT NULL, subject TEXT NOT NULL, name TEXT NOT NULL, strand TEXT NULL);
        CREATE TABLE daily_student_stats (user_id INTEGER NOT NULL, local_day TEXT NOT NULL, class_id INTEGER NOT NULL, answers INTEGER NOT NULL DEFAULT 0, right_first INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, local_day, class_id));
        CREATE TABLE answer_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            class_id INTEGER NOT NULL,
            local_day TEXT NOT NULL,
            skill_key INTEGER NOT NULL,
            question_grade INTEGER NOT NULL,
            correct_first INTEGER NOT NULL,
            rushed INTEGER NOT NULL DEFAULT 0,
            no_answer INTEGER NOT NULL DEFAULT 0,
            error_tag TEXT NULL,
            game_id TEXT NOT NULL DEFAULT "sled",
            ctx TEXT NOT NULL DEFAULT "break",
            flags INTEGER NOT NULL DEFAULT 0
        );
    ');
}

function reset_data(\PDO $pdo): void
{
    foreach (['rate_limits', 'answer_events', 'daily_student_stats', 'enrollments', 'parent_agreements', 'family_classes', 'skills', 'classes', 'users'] as $t) {
        $pdo->exec("DELETE FROM $t");
    }
    $pdo->exec("INSERT INTO users (id, public_id, role, status, display_name) VALUES (1, 't00000000001', 'teacher', 'approved', 'Teacher One')");
    $pdo->exec("INSERT INTO classes (id, public_id, owner_user_id, status) VALUES (1, 'c00000000001', 1, 'active')");
    $skills = [
        [1, 'm2_add100', 'math', 'Add within 100', 'Computation & Algebraic Thinking'],
        [2, 'm2_sub100', 'math', 'Subtract within 100', 'Computation & Algebraic Thinking'],
        [3, 'm3_mult', 'math', 'Multiplication facts 0-10', 'Computation & Algebraic Thinking'],
        [4, 'm3_div', 'math', 'Division facts', 'Computation & Algebraic Thinking'],
        [5, 'e3_mainidea', 'ela', 'Main idea', 'Reading Comprehension: Informational'],
        [6, 'm1_add20', 'math', 'Add within 20', 'Computation & Algebraic Thinking'],
        [7, 'm1_sub20', 'math', 'Subtract within 20', 'Computation & Algebraic Thinking'],
        [8, 'm1_compare', 'math', 'Compare numbers < > =', 'Number Sense'],
    ];
    $st = $pdo->prepare('INSERT INTO skills (skill_key, skill_id, subject, name, strand) VALUES (?, ?, ?, ?, ?)');
    foreach ($skills as $row) {
        $st->execute($row);
    }
}

function add_students(\PDO $pdo, int $count, int $classId = 1, string $status = 'active'): void
{
    $u = $pdo->prepare('INSERT INTO users (id, public_id, role, status, display_name) VALUES (?, ?, "student", "active", ?)');
    $e = $pdo->prepare('INSERT INTO enrollments (class_id, user_id, status, live_user) VALUES (?, ?, ?, ?)');
    for ($i = 1; $i <= $count; $i++) {
        $uid = 100 + $i;
        $pub = sprintf('s%011d', $i);
        $name = sprintf('Pupil %02d', $i);
        $u->execute([$uid, $pub, $name]);
        $e->execute([$classId, $uid, $status, $status === 'active' ? $uid : null]);
    }
}

function add_stat(\PDO $pdo, int $studentNo, string $day, int $answers, int $right, int $classId = 1): void
{
    $st = $pdo->prepare('INSERT INTO daily_student_stats (user_id, local_day, class_id, answers, right_first) VALUES (?, ?, ?, ?, ?)');
    $st->execute([100 + $studentNo, $day, $classId, $answers, $right]);
}

function add_ans(\PDO $pdo, int $studentNo, int $skillKey, int $grade, int $okFirst, ?string $errTag, string $day, array $opts = []): void
{
    $st = $pdo->prepare('INSERT INTO answer_events (user_id, class_id, local_day, skill_key, question_grade, correct_first, rushed, no_answer, error_tag, game_id, ctx, flags) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    $st->execute([
        100 + $studentNo,
        $opts['class_id'] ?? 1,
        $day,
        $skillKey,
        $grade,
        $okFirst,
        $opts['rushed'] ?? 0,
        $opts['no_answer'] ?? 0,
        $errTag,
        $opts['game_id'] ?? 'sled',
        $opts['ctx'] ?? 'break',
        $opts['flags'] ?? 0,
    ]);
}

function call_groups(App $app, array $query = []): array
{
    $call = new Call($app, new Request('GET', '/teacher/classes/c00000000001/reports/groups', [], $query), ['cid' => 'c00000000001'], [], new Caller('staff', 1, 1, 'teacher', 'approved'), ['id' => 1], null);
    $res = GroupReports::groups($call);
    return json_decode($res->body, true, 32, JSON_THROW_ON_ERROR);
}

/** Recursively collect every key name in a JSON payload. */
function collect_keys(mixed $node, array &$out = []): array
{
    if (is_array($node)) {
        foreach ($node as $k => $v) {
            if (is_string($k)) {
                $out[$k] = true;
            }
            collect_keys($v, $out);
        }
    }
    return $out;
}

function assert_zero_leak(array $payload, int $studentCount, array $rawSkillIds, string $label): void
{
    $json = json_encode($payload, JSON_THROW_ON_ERROR);
    $keys = collect_keys($payload);
    foreach (['level', 'level_name', 'question_grade', 'standard_code', 'impact'] as $forbidden) {
        ok(!isset($keys[$forbidden]), "$label: key '$forbidden' stripped in safe=1");
    }
    for ($i = 1; $i <= $studentCount; $i++) {
        $name = sprintf('Pupil %02d', $i);
        $pub = sprintf('s%011d', $i);
        ok(!str_contains($json, $name), "$label: student name $name absent");
        ok(!str_contains($json, $pub), "$label: student public_id $pub absent");
    }
    foreach ($rawSkillIds as $sid) {
        ok(!str_contains($json, $sid), "$label: raw skill id '$sid' absent");
    }
    foreach ($payload['rows'] as $row) {
        same(null, $row['students'], "$label: row students is null");
        ok($row['student_count'] >= ClassReports::FEW, "$label: row student_count >= FEW (5)", $row['student_count']);
    }
}

Clock::$fixedMs = strtotime('2027-01-15 17:00:00 UTC') * 1000;
[$app, $pdo, $config] = make_app();
$today = SchoolDay::today($config);
$oldDay = '2026-12-20'; // 26 days earlier (outside 14-day clustering window, inside 90-day retention)
$rawSkillIds = ['m2_add100', 'm2_sub100', 'm3_mult', 'm3_div', 'e3_mainidea', 'm1_add20', 'm1_sub20', 'm1_compare'];

echo "- misconception tag script coverage\n";
$other = GroupReports::describeTag('other');
$expectedTags = [...Catalog::MISTAKES, 'extra_number', 'missed_step', 'unit_mismatch', 'remainder_drop', 'remainder_ignore'];
foreach ($expectedTags as $tag) {
    $meta = GroupReports::describeTag($tag);
    same($tag, $meta['tag'], "tag $tag stays intact");
    ok($meta['label'] !== '' && $meta['step_focus'] !== '' && $meta['prompt'] !== '', "tag $tag has non-empty label/step_focus/prompt");
    ok($meta['label'] !== $other['label'], "tag $tag has dedicated label (not fallback)");
}
same('other', GroupReports::describeTag('unlisted_tag')['tag'], 'unknown tag normalizes to other');

echo "- clustering, exclusions, ranking, and safe=0 output\n";
reset_data($pdo);
add_students($pdo, 12);
// Add 1 removed student who must never show up in reports.
$pdo->exec("INSERT INTO users (id, public_id, role, status, display_name) VALUES (200, 's99999999999', 'student', 'active', 'Removed Kid')");
$pdo->exec("INSERT INTO enrollments (class_id, user_id, status, live_user) VALUES (1, 200, 'removed', NULL)");
for ($i = 1; $i <= 12; $i++) {
    add_stat($pdo, $i, $today, 5, 2);
}

// Group A: m3_mult (skill 3), near_fact, 5 students (S07..S11), 2 wrong each => 10q, 0% first_try, impact = 5 * 1.0 = 5.0
for ($i = 7; $i <= 11; $i++) {
    add_ans($pdo, $i, 3, 3, 0, 'near_fact', $today);
    add_ans($pdo, $i, 3, 3, 0, 'near_fact', $today);
}
// Group B: m2_add100 (skill 1), no_regroup, 6 students (S01..S06), 1 wrong + 1 right each => 12q, 50% first_try, impact = 6 * 0.5 = 3.0
// S01 also has 1 off_by_one and 2 no_regroup so S01's dominant tag on skill 1 is no_regroup (no double counting).
for ($i = 1; $i <= 6; $i++) {
    add_ans($pdo, $i, 1, 2, 0, 'no_regroup', $today);
    add_ans($pdo, $i, 1, 2, 1, null, $today);
}
add_ans($pdo, 1, 1, 2, 0, 'no_regroup', $today);
add_ans($pdo, 1, 1, 2, 0, 'off_by_one', $today);

// Group C: m2_sub100 (skill 2), extra_number (L-08/L-19), 3 students (S01..S03), 1 wrong each => 3q (< ENOUGH=5 => first_try null), impact = 3 * 1.0 = 3.0
for ($i = 1; $i <= 3; $i++) {
    add_ans($pdo, $i, 2, 2, 0, 'extra_number', $today);
}
// Group D: e3_mainidea (skill 5), missed_step (L-08/L-19), 2 students (S04..S05), 2 wrong + 1 right each => 6q, 33% first_try, impact = 2 * 0.6667 = 1.33
for ($i = 4; $i <= 5; $i++) {
    add_ans($pdo, $i, 5, 3, 0, 'missed_step', $today);
    add_ans($pdo, $i, 5, 3, 0, 'missed_step', $today);
    add_ans($pdo, $i, 5, 3, 1, null, $today);
}
// Noise rows that MUST be excluded:
add_ans($pdo, 12, 4, 3, 0, 'guess', $today, ['rushed' => 1]);
add_ans($pdo, 12, 4, 3, 0, 'wrong_operation', $today, ['ctx' => 'lesson']);
add_ans($pdo, 12, 4, 3, 0, 'reversed', $today, ['ctx' => 'placement']);
add_ans($pdo, 12, 4, 3, 0, 'off_by_one', $today, ['no_answer' => 1]);
add_ans($pdo, 12, 4, 3, 0, 'place_value', $today, ['flags' => 1]);
for ($i = 1; $i <= 6; $i++) {
    add_ans($pdo, $i, 4, 3, 0, 'remainder_drop', $oldDay);
    add_ans($pdo, $i, 4, 3, 0, 'unit_mismatch', $today, ['class_id' => 99]);
}
$pdo->exec("INSERT INTO answer_events (user_id, class_id, local_day, skill_key, question_grade, correct_first, error_tag, ctx) VALUES (200, 1, '$today', 4, 3, 0, 'remainder_ignore', 'break')");

$unsafe = call_groups($app, ['safe' => '0']);
same(false, $unsafe['few'], 'safe=0 few is false');
same(2, $unsafe['min_students'], 'safe=0 min_students is 2');
same(12, $unsafe['active_students'], 'safe=0 active_students from daily_student_stats is 12');
same(
    ['m3_mult:near_fact', 'm2_add100:no_regroup', 'm2_sub100:extra_number', 'e3_mainidea:missed_step'],
    array_column($unsafe['rows'], 'id'),
    'safe=0 ranks by impact desc then student_count desc, excluding noise/stale/other-class/removed'
);
same([5, 6, 3, 2], array_column($unsafe['rows'], 'student_count'), 'safe=0 exact student counts');
same([0, 43, null, 33], array_column($unsafe['rows'], 'first_try'), 'safe=0 first_try honors ENOUGH=5 (group B has 6 right / 14 counted = 43%, group C has 3q => null)');
same(3, $unsafe['rows'][0]['level'], 'safe=0 exposes level');
same('3.CA.6', $unsafe['rows'][0]['standard_code'], 'safe=0 exposes standard_code');
same(['Pupil 07', 'Pupil 08', 'Pupil 09', 'Pupil 10', 'Pupil 11'], array_column($unsafe['rows'][0]['students'], 'name'), 'safe=0 exposes sorted student names');
same('Used an extra number', $unsafe['rows'][2]['label'], 'L-08/L-19 extra_number label mapped');
same('Stopped one step early', $unsafe['rows'][3]['label'], 'L-08/L-19 missed_step label mapped');
same(true, in_array('Pupil 01', array_column($unsafe['rows'][1]['students'], 'name'), true), 'S01 landed in dominant tag no_regroup');

echo "- safe=1 suppresses <5 groups and keeps remaining when withheld union >= 5\n";
$safe1 = call_groups($app, ['safe' => '1']);
// Group D {S04,S05} + Group C {S01,S02,S03} are both < 5; their union is 5 (>= FEW), so Groups A (5) and B (6) stay!
same(2, count($safe1['rows']), 'safe=1 keeps both >=5 groups because withheld union is 5');
same(2, $safe1['withheld'], 'safe=1 reports 2 withheld groups');
same(false, $safe1['few'], 'safe=1 few is false when 2 groups remain');
same(ClassReports::FEW, $safe1['min_students'], 'safe=1 min_students is ClassReports::FEW');
assert_zero_leak($safe1, 12, $rawSkillIds, 'safe=1 union=5');

echo "- safe=1 dominant sub-clustering within one skill\n";
reset_data($pdo);
add_students($pdo, 10);
for ($i = 1; $i <= 10; $i++) {
    add_stat($pdo, $i, $today, 3, 0);
}
for ($i = 1; $i <= 5; $i++) {
    add_ans($pdo, $i, 1, 2, 0, 'no_regroup', $today);
}
for ($i = 6; $i <= 10; $i++) {
    add_ans($pdo, $i, 1, 2, 0, 'wrong_operation', $today);
}
$sub = call_groups($app, ['safe' => '0']);
same(['m2_add100:no_regroup', 'm2_add100:wrong_operation'], array_column($sub['rows'], 'id'), 'same skill splits cleanly into two misconception clusters');

echo "- top-5 cap (MAX_GROUPS=5)\n";
reset_data($pdo);
add_students($pdo, 6);
for ($i = 1; $i <= 6; $i++) {
    add_stat($pdo, $i, $today, 6, 0);
}
foreach ([1, 2, 3, 4, 5, 6] as $sk) {
    $n = $sk === 6 ? 2 : 3; // skill 6 has lowest impact (2 vs 3)
    for ($i = 1; $i <= $n; $i++) {
        add_ans($pdo, $i, $sk, 2, 0, 'off_by_one', $today);
    }
}
$capped = call_groups($app, ['safe' => '0']);
same(GroupReports::MAX_GROUPS, count($capped['rows']), 'safe=0 caps output at MAX_GROUPS (5)');
ok(!in_array('m1_add20:off_by_one', array_column($capped['rows'], 'id'), true), 'lowest-impact 6th group dropped');

echo "- safe=1 complement suppression (single small group pulls next smallest >=5 group)\n";
reset_data($pdo);
add_students($pdo, 13);
for ($i = 1; $i <= 13; $i++) {
    add_stat($pdo, $i, $today, 2, 0);
}
for ($i = 1; $i <= 6; $i++) {
    add_ans($pdo, $i, 1, 2, 0, 'no_regroup', $today); // Group A: 6
}
for ($i = 7; $i <= 11; $i++) {
    add_ans($pdo, $i, 3, 3, 0, 'near_fact', $today); // Group B: 5
}
for ($i = 12; $i <= 13; $i++) {
    add_ans($pdo, $i, 2, 2, 0, 'off_by_one', $today); // Group C: 2 (<5 => union=2 <5 => pulls Group B too!)
}
$comp = call_groups($app, ['safe' => '1']);
same(1, count($comp['rows']), 'complement suppression leaves only Group A (6), suppressing both C (2) and B (5)');
same(2, $comp['withheld'], 'complement suppression reports 2 withheld groups');
same(6, $comp['rows'][0]['student_count'], 'surviving group is the largest (6 students)');
assert_zero_leak($comp, 13, $rawSkillIds, 'safe=1 complement');

echo "- safe=1 overlapping <5 groups whose union is still 4 (< FEW) pull next smallest >=5 group\n";
reset_data($pdo);
add_students($pdo, 15);
for ($i = 1; $i <= 15; $i++) {
    add_stat($pdo, $i, $today, 2, 0);
}
for ($i = 1; $i <= 6; $i++) {
    add_ans($pdo, $i, 1, 2, 0, 'no_regroup', $today); // Group A: 6
}
for ($i = 7; $i <= 11; $i++) {
    add_ans($pdo, $i, 3, 3, 0, 'near_fact', $today); // Group B: 5
}
foreach ([12, 13, 14] as $i) {
    add_ans($pdo, $i, 2, 2, 0, 'off_by_one', $today); // Group C: 3
}
foreach ([13, 14, 15] as $i) {
    add_ans($pdo, $i, 4, 3, 0, 'place_value', $today); // Group D: 3; C U D = {12,13,14,15} = 4 < 5!
}
$ov = call_groups($app, ['safe' => '1']);
same(1, count($ov['rows']), 'overlapping small groups (union=4 < 5) also suppress Group B (5)');
same(3, $ov['withheld'], 'reports 3 withheld groups (C, D, and B)');
assert_zero_leak($ov, 15, $rawSkillIds, 'safe=1 overlap');

echo "- safe=1 all small groups -> empty + few=true\n";
reset_data($pdo);
add_students($pdo, 4);
for ($i = 1; $i <= 4; $i++) {
    add_stat($pdo, $i, $today, 2, 0);
    add_ans($pdo, $i, 1, 2, 0, 'no_regroup', $today);
}
$allSmall = call_groups($app, ['safe' => '1']);
same([], $allSmall['rows'], 'all-small class returns no rows in safe=1');
same(true, $allSmall['few'], 'all-small class sets few=true');
same(null, $allSmall['active_students'], 'all-small class hides active_students');
assert_zero_leak($allSmall, 4, $rawSkillIds, 'safe=1 all-small');

echo "- safe=1 filter tellsOn complement guard\n";
reset_data($pdo);
add_students($pdo, 8);
for ($i = 1; $i <= 8; $i++) {
    add_stat($pdo, $i, $today, 2, 0);
}
for ($i = 1; $i <= 6; $i++) {
    add_ans($pdo, $i, 1, 2, 0, 'no_regroup', $today); // 6 math students
}
for ($i = 7; $i <= 8; $i++) {
    add_ans($pdo, $i, 5, 3, 0, 'missed_step', $today); // 2 ELA students -> subject=math would isolate 2!
}
$filtered = call_groups($app, ['safe' => '1', 'subject' => 'math']);
same([], $filtered['rows'], 'safe=1&subject=math withheld when excluded subject has 2 students');
same(true, $filtered['few'], 'tellsOn sets few=true');
same('subject', $filtered['few_why'], 'tellsOn sets few_why=subject');
assert_zero_leak($filtered, 8, $rawSkillIds, 'safe=1 tellsOn');

echo "- unknown error_tag normalizes to other in DB rows\n";
reset_data($pdo);
add_students($pdo, 3);
for ($i = 1; $i <= 3; $i++) {
    add_stat($pdo, $i, $today, 1, 0);
    add_ans($pdo, $i, 1, 2, 0, 'bogus_custom_tag', $today);
}
$norm = call_groups($app, ['safe' => '0']);
same('other', $norm['rows'][0]['error_tag'], 'unknown DB error_tag normalizes to other');

Clock::$fixedMs = null;
finish();

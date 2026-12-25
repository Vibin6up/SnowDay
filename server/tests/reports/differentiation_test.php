<?php
/* Standalone test for DifferentiationReports (Wave 3 #10, D116 projector privacy).
   Runs completely in-memory against SQLite — no MariaDB server or external network required. */
declare(strict_types=1);

require __DIR__ . '/../lib.php';

use SnowDay\Core\{App, Call, Caller, Db, NoSessions, PrivateConfig, Request, Router, SchoolDay};
use SnowDay\Reports\{ClassReports, DifferentiationReports, Filters};
use SnowDay\Sync\Clock;

/** SQLite PDO subclass that translates RateLimiter's MySQL upsert syntax. */
final class DiffTestPdo extends \PDO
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
    $tmp = tempnam(sys_get_temp_dir(), 'sd-diff-cfg-');
    register_shutdown_function(static function () use ($tmp): void {
        @unlink($tmp);
    });
    $cfg = [
        'env' => 'local',
        'email_pepper' => bin2hex(random_bytes(24)),
        'ip_pepper' => bin2hex(random_bytes(24)),
        'csrf_key' => bin2hex(random_bytes(24)),
        'default_tz' => 'America/Indiana/Indianapolis',
        'cookie' => ['secure' => false],
        'db' => ['dsn' => 'sqlite::memory:', 'user' => 'test', 'password' => getenv('SD_TEST_DB_PASS') ?: 'placeholder'],
    ];
    file_put_contents($tmp, '<?php return ' . var_export($cfg, true) . ";\n");
    putenv("SNOWDAY_CONFIG=$tmp");
    $config = PrivateConfig::load(dirname(__DIR__, 2), '');
    $app = new App($config, new Router([]), new NoSessions());

    $pdo = new DiffTestPdo('sqlite::memory:', null, null, [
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
            response_ms INTEGER NULL,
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
    ];
    $st = $pdo->prepare('INSERT INTO skills (skill_key, skill_id, subject, name, strand) VALUES (?, ?, ?, ?, ?)');
    foreach ($skills as $row) {
        $st->execute($row);
    }
}

function add_students(\PDO $pdo, int $count): void
{
    $u = $pdo->prepare('INSERT INTO users (id, public_id, role, status, display_name) VALUES (?, ?, "student", "active", ?)');
    $e = $pdo->prepare('INSERT INTO enrollments (class_id, user_id, status, live_user) VALUES (1, ?, "active", ?)');
    for ($i = 1; $i <= $count; $i++) {
        $uid = 100 + $i;
        $u->execute([$uid, sprintf('s%011d', $i), sprintf('Learner %02d', $i)]);
        $e->execute([$uid, $uid]);
    }
}

function add_stat(\PDO $pdo, int $studentNo, string $day, int $answers, int $right, int $classId = 1): void
{
    $st = $pdo->prepare('INSERT OR REPLACE INTO daily_student_stats (user_id, local_day, class_id, answers, right_first) VALUES (?, ?, ?, ?, ?)');
    $st->execute([100 + $studentNo, $day, $classId, $answers, $right]);
}

function add_ans(\PDO $pdo, int $studentNo, int $skillKey, int $grade, int $okFirst, ?string $errTag, string $day, array $opts = []): void
{
    $st = $pdo->prepare('INSERT INTO answer_events (user_id, class_id, local_day, skill_key, question_grade, correct_first, rushed, no_answer, response_ms, error_tag, game_id, ctx, flags) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    $st->execute([
        100 + $studentNo,
        $opts['class_id'] ?? 1,
        $day,
        $skillKey,
        $grade,
        $okFirst,
        $opts['rushed'] ?? 0,
        $opts['no_answer'] ?? 0,
        array_key_exists('response_ms', $opts) ? $opts['response_ms'] : 4500,
        $errTag,
        $opts['game_id'] ?? 'sled',
        $opts['ctx'] ?? 'break',
        $opts['flags'] ?? 0,
    ]);
}

function call_diff(App $app, array $query = []): array
{
    $call = new Call(
        $app,
        new Request('GET', '/teacher/classes/c00000000001/reports/differentiation', [], $query),
        ['cid' => 'c00000000001'],
        [],
        new Caller('staff', 1, 1, 'teacher', 'approved'),
        ['id' => 1],
        null
    );
    $res = DifferentiationReports::differentiation($call);
    return json_decode($res->body, true, 32, JSON_THROW_ON_ERROR);
}

function bucket_of(array $payload, string $key): array
{
    foreach ($payload['buckets'] as $b) {
        if ($b['bucket'] === $key) {
            return $b;
        }
    }
    throw new \RuntimeException("Missing bucket $key");
}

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
    foreach (['level', 'level_name', 'question_grade', 'standard_code', 'student_id', 'student_ids', 'top_skill'] as $forbidden) {
        ok(!isset($keys[$forbidden]), "$label: key '$forbidden' absent in safe=1");
    }
    for ($i = 1; $i <= $studentCount; $i++) {
        $name = sprintf('Learner %02d', $i);
        $pub = sprintf('s%011d', $i);
        ok(!str_contains($json, $name), "$label: student name $name absent");
        ok(!str_contains($json, $pub), "$label: student public_id $pub absent");
    }
    foreach ($rawSkillIds as $sid) {
        ok(!str_contains($json, $sid), "$label: raw skill id '$sid' absent");
    }
    foreach ($payload['buckets'] as $b) {
        same(null, $b['students'], "$label: bucket {$b['bucket']} students is null");
        same([], $b['actions'], "$label: bucket {$b['bucket']} actions is empty");
        if (!$b['suppressed'] && $b['student_count'] !== null && $b['student_count'] > 0) {
            ok($b['student_count'] >= ClassReports::FEW, "$label: visible bucket {$b['bucket']} >= FEW (5)", $b['student_count']);
        }
        if ($b['suppressed']) {
            same(null, $b['student_count'], "$label: suppressed bucket {$b['bucket']} count is null");
            same([], $b['trend'], "$label: suppressed bucket {$b['bucket']} trend is empty");
            same('Too few students to show on the board', $b['why'], "$label: suppressed bucket {$b['bucket']} shows projector message");
        }
    }
}

Clock::$fixedMs = strtotime('2027-01-15 17:00:00 UTC') * 1000;
[$app, $pdo, $config] = make_app();
$today = SchoolDay::today($config);
$earlyDay = Filters::plus($today, -10);
$recentDay = Filters::plus($today, -2);
$outside14 = Filters::plus($today, -25);
$expired90 = Filters::plus($today, -120);
$rawSkillIds = ['m2_add100', 'm2_sub100', 'm3_mult', 'm3_div', 'e3_mainidea'];

echo "- classifies all 4 buckets, excludes lesson/placement/noise/stale, builds 14-day trend and safe=0 roster actions\n";
reset_data($pdo);
add_students($pdo, 6);

// S01: reteach via repeated misconception tag (no_regroup x2 on m2_add100).
add_stat($pdo, 1, $recentDay, 4, 2);
add_ans($pdo, 1, 1, 2, 0, 'no_regroup', $recentDay);
add_ans($pdo, 1, 1, 2, 0, 'no_regroup', $recentDay);
add_ans($pdo, 1, 1, 2, 1, null, $recentDay);
add_ans($pdo, 1, 1, 2, 1, null, $recentDay);

// S02: reteach via declining 14-day accuracy (<60% recent over >=6 tries, dropped from 100% earlier).
add_stat($pdo, 2, $earlyDay, 6, 6);
add_stat($pdo, 2, $recentDay, 8, 3);
for ($k = 0; $k < 6; $k++) {
    add_ans($pdo, 2, 2, 2, 1, null, $earlyDay);
}
for ($k = 0; $k < 8; $k++) {
    add_ans($pdo, 2, 2, 2, $k < 3 ? 1 : 0, null, $recentDay); // 3/8 = 38% recent
}

// S03: enrichment (>=92% first-try & fluent non-rushed pace over >=12 tries: 14/15 = 93%, 4.0s avg, 0 rushed).
add_stat($pdo, 3, $recentDay, 15, 14);
for ($k = 0; $k < 15; $k++) {
    add_ans($pdo, 3, 3, 3, $k < 14 ? 1 : 0, null, $recentDay, ['response_ms' => 4000]);
}

// S04: rushing (>=35% rushed over >=8 tries: 4 rushed + 6 counted = 40% rushed).
add_stat($pdo, 4, $recentDay, 6, 5);
for ($k = 0; $k < 6; $k++) {
    add_ans($pdo, 4, 1, 2, $k < 5 ? 1 : 0, null, $recentDay);
}
for ($k = 0; $k < 4; $k++) {
    add_ans($pdo, 4, 1, 2, 0, null, $recentDay, ['rushed' => 1]);
}

// S05: growing (steady progress: 8/10 = 80% first-try, 0 rushed, 5 early + 5 recent).
add_stat($pdo, 5, $earlyDay, 5, 4);
add_stat($pdo, 5, $recentDay, 5, 4);
for ($k = 0; $k < 5; $k++) {
    add_ans($pdo, 5, 5, 3, $k < 4 ? 1 : 0, null, $earlyDay);
    add_ans($pdo, 5, 5, 3, $k < 4 ? 1 : 0, null, $recentDay);
}

// S06: enrichment-level accuracy (13/13 = 100%) BUT slow pace (18s avg > 12s) -> stays growing (not fluent).
// Also receives lesson/placement/unanswered/flagged/stale/expired rows that MUST be ignored.
add_stat($pdo, 6, $recentDay, 13, 13);
for ($k = 0; $k < 13; $k++) {
    add_ans($pdo, 6, 4, 3, 1, null, $recentDay, ['response_ms' => 18000]);
}
for ($k = 0; $k < 10; $k++) {
    add_ans($pdo, 6, 4, 3, 0, 'wrong_operation', $recentDay, ['ctx' => 'lesson']);
    add_ans($pdo, 6, 4, 3, 0, 'wrong_operation', $recentDay, ['ctx' => 'placement']);
    add_ans($pdo, 6, 4, 3, 0, 'wrong_operation', $recentDay, ['no_answer' => 1]);
    add_ans($pdo, 6, 4, 3, 0, 'wrong_operation', $recentDay, ['flags' => 1]);
    add_ans($pdo, 6, 4, 3, 0, 'wrong_operation', $outside14);
    add_ans($pdo, 6, 4, 3, 0, 'wrong_operation', $expired90);
}

$res = call_diff($app, ['safe' => '0']);
same(false, $res['few'], 'safe=0 few is false');
same(6, $res['active_students'], 'safe=0 active_students is 6');
same(['reteach' => 2, 'enrichment' => 1, 'rushing' => 1, 'growing' => 2], $res['counts'], 'exact bucket counts');
same(14, count($res['trend']), 'top-level trend has 14 days');

$reteach = bucket_of($res, 'reteach');
same(['Learner 01', 'Learner 02'], array_column($reteach['students'], 'name'), 'reteach contains S01 and S02');
same('no_regroup', $reteach['students'][0]['top_error_tag'], 'S01 repeated tag recorded');
ok(str_contains($reteach['students'][0]['why'], 'Skipped regrouping'), 'S01 why mentions Skipped regrouping');
same(['focus', 'review'], array_column($reteach['students'][0]['actions'], 'type'), 'S01 has focus and review action descriptors');
same(['skills' => ['m2_add100' => 'focus']], $reteach['students'][0]['actions'][0]['payload'], 'S01 focus payload matches TeacherCalls format');
same(['skills' => ['m2_add100' => 'review']], $reteach['students'][0]['actions'][1]['payload'], 'S01 review payload matches TeacherCalls format');
same('slipping', $reteach['students'][1]['trend_direction'], 'S02 14-day trend is slipping');
ok($reteach['students'][1]['delta_pct'] < -50, 'S02 delta_pct captures drop from 100% to 38%', $reteach['students'][1]['delta_pct']);
same(14, count($reteach['students'][1]['sparkline']), 'S02 sparkline has 14 points');
same(100, $reteach['students'][1]['sparkline'][3]['first_try'], 'S02 earlyDay point is 100%');
same(38, $reteach['students'][1]['sparkline'][11]['first_try'], 'S02 recentDay point is 38%');
same(['focus', 'review'], array_column($reteach['actions'], 'type'), 'reteach bucket exposes focus + review');

$enrich = bucket_of($res, 'enrichment');
same(['Learner 03'], array_column($enrich['students'], 'name'), 'enrichment contains S03 only');
same(['extra', 'level_nudge'], array_column($enrich['students'][0]['actions'], 'type'), 'S03 has extra + level_nudge descriptors');
same(4, $enrich['students'][0]['actions'][0]['target_level'], 'S03 stretch skill targets grade 4');
same(['set' => ['q_grade_math' => 4]], $enrich['students'][0]['actions'][1]['payload'], 'S03 level_nudge payload sets q_grade_math=4');
same(3, $enrich['students'][0]['level'], 'safe=0 exposes student level');
same('3.CA.6', $enrich['students'][0]['top_skill']['standard_code'], 'safe=0 exposes standard_code');

$rushing = bucket_of($res, 'rushing');
same(['Learner 04'], array_column($rushing['students'], 'name'), 'rushing contains S04');
same(40, $rushing['students'][0]['rushed_pct'], 'S04 rushed_pct is 40%');
same(['review'], array_column($rushing['students'][0]['actions'], 'type'), 'S04 has paced review action');

$growing = bucket_of($res, 'growing');
same(['Learner 05', 'Learner 06'], array_column($growing['students'], 'name'), 'growing contains S05 and non-fluent S06 (lesson/placement/stale excluded)');
same('steady', $growing['students'][0]['trend_direction'], 'S05 trend is steady (80% -> 80%)');
same(0, $growing['students'][0]['delta_pct'], 'S05 delta_pct is 0');
same(13, $growing['students'][1]['questions'], 'S06 counted excludes lesson/placement/unanswered/flagged/stale/expired');

echo "- retention clamping: range entirely older than 90 days returns empty\n";
$old = call_diff($app, ['from' => Filters::plus($today, -140), 'to' => Filters::plus($today, -100)]);
same(0, $old['active_students'], 'expired 90-day range yields 0 active_students');
same([], $old['trend'], 'expired 90-day range yields empty trend');

echo "- safe=1 suppresses <5 bucket + complement suppression (single small bucket pulls next smallest >=5)\n";
reset_data($pdo);
add_students($pdo, 13);
// 6 growing (S01..S06), 5 enrichment (S07..S11), 2 reteach (S12..S13), 0 rushing.
for ($i = 1; $i <= 6; $i++) {
    add_stat($pdo, $i, $recentDay, 8, 6);
    for ($k = 0; $k < 8; $k++) {
        add_ans($pdo, $i, 1, 2, $k < 6 ? 1 : 0, null, $recentDay);
    }
}
for ($i = 7; $i <= 11; $i++) {
    add_stat($pdo, $i, $recentDay, 12, 12);
    for ($k = 0; $k < 12; $k++) {
        add_ans($pdo, $i, 3, 3, 1, null, $recentDay, ['response_ms' => 3500]);
    }
}
for ($i = 12; $i <= 13; $i++) {
    add_stat($pdo, $i, $recentDay, 6, 1);
    for ($k = 0; $k < 6; $k++) {
        add_ans($pdo, $i, 2, 2, $k === 0 ? 1 : 0, 'no_regroup', $recentDay);
    }
}
$comp = call_diff($app, ['safe' => '1']);
same(false, $comp['few'], 'complement case keeps largest bucket visible (few=false)');
same(null, $comp['active_students'], 'active_students hidden when any bucket is suppressed');
same(2, $comp['withheld'], '2 buckets withheld (reteach=2 + enrichment=5 complement)');
same(['reteach' => null, 'enrichment' => null, 'rushing' => 0, 'growing' => 6], $comp['counts'], 'complement masks both reteach and enrichment');
// Check top-level trend on recentDay: 13 total, 6 shown (growing), 7 hidden (2+5 >= 5) -> allowed; check visible bucket trend allowed.
assert_zero_leak($comp, 13, $rawSkillIds, 'safe=1 complement');

echo "- safe=1 keeps >=5 buckets when 2 small buckets together sum >=5\n";
reset_data($pdo);
add_students($pdo, 16);
// 6 growing, 5 enrichment, 2 reteach, 3 rushing => reteach+rushing=5 >= FEW!
for ($i = 1; $i <= 6; $i++) {
    add_stat($pdo, $i, $recentDay, 8, 6);
    for ($k = 0; $k < 8; $k++) {
        add_ans($pdo, $i, 1, 2, $k < 6 ? 1 : 0, null, $recentDay);
    }
}
for ($i = 7; $i <= 11; $i++) {
    add_stat($pdo, $i, $recentDay, 12, 12);
    for ($k = 0; $k < 12; $k++) {
        add_ans($pdo, $i, 3, 3, 1, null, $recentDay, ['response_ms' => 3500]);
    }
}
for ($i = 12; $i <= 13; $i++) {
    add_stat($pdo, $i, $recentDay, 6, 1);
    for ($k = 0; $k < 6; $k++) {
        add_ans($pdo, $i, 2, 2, $k === 0 ? 1 : 0, 'no_regroup', $recentDay);
    }
}
for ($i = 14; $i <= 16; $i++) {
    add_stat($pdo, $i, $recentDay, 4, 3);
    for ($k = 0; $k < 4; $k++) {
        add_ans($pdo, $i, 1, 2, $k < 3 ? 1 : 0, null, $recentDay);
        add_ans($pdo, $i, 1, 2, 0, null, $recentDay, ['rushed' => 1]);
    }
}
$pair = call_diff($app, ['safe' => '1']);
same(['reteach' => null, 'enrichment' => 5, 'rushing' => null, 'growing' => 6], $pair['counts'], 'reteach+rushing (2+3=5) masked while enrichment (5) and growing (6) stay visible');
same(2, $pair['withheld'], '2 buckets withheld');
same(null, $pair['active_students'], 'active_students null when buckets withheld');
assert_zero_leak($pair, 16, $rawSkillIds, 'safe=1 two-small-sum-5');

echo "- safe=1 day-level sparse subtraction guard masks days with 1..4 hidden students\n";
reset_data($pdo);
add_students($pdo, 13);
for ($i = 1; $i <= 6; $i++) {
    add_stat($pdo, $i, $recentDay, 8, 6);
    for ($k = 0; $k < 8; $k++) {
        add_ans($pdo, $i, 1, 2, $k < 6 ? 1 : 0, null, $recentDay);
    }
}
for ($i = 7; $i <= 11; $i++) {
    add_stat($pdo, $i, $recentDay, 12, 12);
    for ($k = 0; $k < 12; $k++) {
        add_ans($pdo, $i, 3, 3, 1, null, $recentDay, ['response_ms' => 3500]);
    }
}
// Put the 2 reteach students on earlyDay as well, where 6 growing also played -> total=8, shown=6, hidden=2 -> MUST mask earlyDay!
for ($i = 1; $i <= 6; $i++) {
    add_stat($pdo, $i, $earlyDay, 2, 1);
    add_ans($pdo, $i, 1, 2, 1, null, $earlyDay);
    add_ans($pdo, $i, 1, 2, 0, null, $earlyDay);
}
for ($i = 12; $i <= 13; $i++) {
    add_stat($pdo, $i, $earlyDay, 6, 1);
    for ($k = 0; $k < 6; $k++) {
        add_ans($pdo, $i, 2, 2, $k === 0 ? 1 : 0, 'no_regroup', $earlyDay);
    }
}
$dayGuard = call_diff($app, ['safe' => '1']);
$earlyPoint = array_values(array_filter($dayGuard['trend'], fn (array $p): bool => $p['day'] === $earlyDay))[0];
same(true, $earlyPoint['suppressed'], 'top-level earlyDay masked because hiddenOnDay=2 (<5)');
same(null, $earlyPoint['questions'], 'masked day questions is null');
same(null, $earlyPoint['first_try'], 'masked day first_try is null');
assert_zero_leak($dayGuard, 13, $rawSkillIds, 'safe=1 day-guard');

echo "- safe=1 all-small class (<5 active) sets few=true and strips everything\n";
reset_data($pdo);
add_students($pdo, 4);
for ($i = 1; $i <= 4; $i++) {
    add_stat($pdo, $i, $recentDay, 6, 5);
    for ($k = 0; $k < 6; $k++) {
        add_ans($pdo, $i, 1, 2, $k < 5 ? 1 : 0, null, $recentDay);
    }
}
$allSmall = call_diff($app, ['safe' => '1']);
same(true, $allSmall['few'], 'all-small class sets few=true');
same(null, $allSmall['active_students'], 'all-small class hides active_students');
same([], $allSmall['trend'], 'all-small class returns empty trend');
assert_zero_leak($allSmall, 4, $rawSkillIds, 'safe=1 all-small');

echo "- safe=1 tellsOn complement guard blocks subject filter leaving 2 students outside\n";
reset_data($pdo);
add_students($pdo, 8);
for ($i = 1; $i <= 6; $i++) {
    add_stat($pdo, $i, $recentDay, 6, 5);
    for ($k = 0; $k < 6; $k++) {
        add_ans($pdo, $i, 1, 2, $k < 5 ? 1 : 0, null, $recentDay);
    }
}
for ($i = 7; $i <= 8; $i++) {
    add_stat($pdo, $i, $recentDay, 6, 5);
    for ($k = 0; $k < 6; $k++) {
        add_ans($pdo, $i, 5, 3, $k < 5 ? 1 : 0, null, $recentDay);
    }
}
$told = call_diff($app, ['safe' => '1', 'subject' => 'math']);
same(true, $told['few'], 'tellsOn sets few=true');
same('subject', $told['few_why'], 'tellsOn sets few_why=subject');
same([], $told['trend'], 'tellsOn clears trend');
assert_zero_leak($told, 8, $rawSkillIds, 'safe=1 tellsOn');

Clock::$fixedMs = null;
finish();

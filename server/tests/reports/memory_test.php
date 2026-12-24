<?php
/* The files and reports of a full class with a whole year of play, on a web server that has 128 MB, as a shared host gives.
   Usage: SNOWDAY_DEV_NAME=<name> php server/tests/reports/memory_test.php. Needs "dev.py up" and "seed". Takes its class out again. */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

const BIG = 'seed-report-big';
$s = new School();
report_school($s);
$out = function () use ($s): void {
    $class = $s->row("SELECT id FROM classes WHERE public_id = 'bigbigbigbig'")['id'] ?? null;
    if ($class !== null) {
        foreach (['daily_skill_stats', 'daily_student_stats', 'classes'] as $table) {
            $table === 'classes' && $s->run("DELETE FROM users WHERE google_sub LIKE '" . BIG . "-%'");
            $s->run("DELETE FROM $table WHERE " . ($table === 'classes' ? 'id' : 'class_id') . ' = ?', [$class]);
        }
    }
};
$out();
register_shutdown_function($out);
$db = $s->admin;
$teacher = $s->row("SELECT id FROM users WHERE google_sub = 'seed-report-teacher'")['id'];
$now = '2026-01-01 00:00:00';
$today = (new DateTimeImmutable('now', new DateTimeZone(SEED_TZ)))->format('Y-m-d');
$s->run("INSERT INTO classes (public_id, owner_user_id, name, grade, join_code, domain_lock, tz, school_year, created_at, updated_at)
    VALUES ('bigbigbigbig', ?, 'Drift Room', 3, 'BBBBBB', 'any', ?, 2026, ?, ?)", [$teacher, SEED_TZ, $now, $now]);
$class = (int) $db->lastInsertId();
$s->run("INSERT INTO class_staff (class_id, user_id, staff_role, added_by, added_at) VALUES (?, ?, 'owner', ?, ?)", [$class, $teacher, $teacher, $now]);
for ($i = 0; $i < 40; $i++) {
    $s->run("INSERT INTO users (public_id, google_sub, role, role_source, approval, display_name, created_at) VALUES (?, ?, 'student', 'domain', 'none', ?, ?)",
        [sprintf('bigkid%06d', $i), BIG . sprintf('-%02d', $i), sprintf('Drift %02d', $i), $now]);
    $s->run("INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES (?, ?, 'active', ?)", [$class, $db->lastInsertId(), $now]);
}
$kids = "users u WHERE u.google_sub LIKE '" . BIG . "-%'";
$skills = implode(',', $db->query("SELECT skill_key FROM skills WHERE skill_id LIKE 'm3%' OR skill_id LIKE 'e3%' ORDER BY skill_key LIMIT 12")->fetchAll(PDO::FETCH_COLUMN));
$s->run("INSERT INTO daily_skill_stats (user_id, local_day, class_id, skill_key, question_grade, total, right_first, got_there, rapid_count, attempts_sum, ms_sum, ms_count, help_count, wb_count)
    SELECT u.id, DATE_SUB(?, INTERVAL d.seq DAY), ?, k.skill_key, 3, 6, 4, 5, 1, 8, 30000, 6, 1, 0 FROM seq_0_to_365 d JOIN (SELECT skill_key FROM skills WHERE skill_key IN ($skills)) k JOIN $kids", [$today, $class]);
$many = (int) $s->row('SELECT COUNT(*) n FROM daily_skill_stats WHERE class_id = ?', [$class])['n'];

$free = stream_socket_server('tcp://127.0.0.1:0');              // a port that is free now, from the system
$port = (int) substr(stream_socket_get_name($free, false), 10);
fclose($free);
$root = dirname(__DIR__, 3);
$web = proc_open(['bash', "$root/server/tests/while_open.sh", PHP_BINARY, '-d', 'memory_limit=128M', '-d', 'output_buffering=4096', '-S', "127.0.0.1:$port", '-t', $root, "$root/server/dev-router.php"],
    [['pipe', 'r'], ['file', '/dev/null', 'w'], ['file', '/dev/null', 'w']], $pipes, $root, ['SNOWDAY_CONFIG' => $s->config] + getenv());
register_shutdown_function(function () use ($web, $pipes): void {
    fclose($pipes[0]);
    proc_close($web);
});
for ($i = 0; $i < 600 && !@fsockopen('127.0.0.1', $port); $i++) {
    usleep(50_000);
}
ok($i < 600, 'the small web server is up');
$teacherHere = $s->signIn('seed-report-teacher');
$small = new Browser("http://127.0.0.1:$port/api/v1");
$small->cookies = $teacherHere->cookies;
$from = (new DateTimeImmutable($today))->modify('-365 days')->format('Y-m-d');
echo "- 40 children, a year, $many rows of totals, 128 MB\n";
ini_set('memory_limit', '1G');              // this side reads the whole file
foreach (['student_days' => 40 * 366 * 12, 'student_skills' => 40 * 12, 'students' => 40, 'class_skills' => 12, 'class_days' => 366 * 12] as $kind => $lines) {
    report_forget_limits($s);
    $t = hrtime(true);
    $got = $small->call('GET', "/teacher/classes/bigbigbigbig/reports/export.csv?kind=$kind&from=$from");
    same([200, $lines + 1, (string) strlen($got['text'])], [$got['status'], substr_count($got['text'], "\r\n"), $got['headers']['content-length'] ?? ''],
        sprintf('%s: all of it, %.1f MB in %d ms', $kind, strlen($got['text']) / 1e6, intdiv(hrtime(true) - $t, 1_000_000)));
    if ($kind === 'student_days') {
        $names = [];
        foreach (explode("\r\n", $got['text']) as $i => $line) {
            $i > 0 && $line !== '' && $names[] = substr($line, 14, 8) . substr($line, 1, 10);
        }
        $sorted = $names;
        sort($sorted);
        ok($names === $sorted, 'student by student, day by day');
        unset($names, $sorted);
    }
    unset($got);
}
foreach (['summary', 'daily?by=skill', 'daily?by=student', 'skills', 'students', 'matrix', 'students/bigkid000001'] as $what) {
    report_forget_limits($s);
    same(200, $small->call('GET', "/teacher/classes/bigbigbigbig/reports/$what" . (str_contains($what, '?') ? '&' : '?') . "from=$from")['status'], "$what of the year");
}
report_forget_limits($s);
finish();

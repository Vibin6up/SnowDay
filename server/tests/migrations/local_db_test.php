<?php
/* D61: the offline edition makes its own local database. This proves the schema can live in one: it turns
   the migrations' tables into SQLite by the rules in helpers.php, loads the fake school, and tries the rules that matter.
   Needs no server:  php server/tests/migrations/local_db_test.php */
declare(strict_types=1);
require __DIR__ . '/helpers.php';
require __DIR__ . '/../../src/autoload.php';
require __DIR__ . '/../../seed/school.php';

$db = new PDO('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
$db->exec('PRAGMA foreign_keys = ON');
echo '- SQLite ' . $db->query('SELECT sqlite_version()')->fetchColumn() . "\n";

// The converter knows CREATE TABLE, an added index and a check put in the place of another. A migration that changes a table in another way needs a rule there before the offline edition can follow it.
mt_ok(!preg_match('/^\s*(ALTER(?! TABLE \w+ ADD (UNIQUE )?KEY | TABLE \w+ DROP CONSTRAINT \w+, ADD CONSTRAINT \w+ CHECK )|DROP|RENAME) /mi', mt_migrations()), 'no migration changes a table but by adding an index or replacing a check');
$statements = mt_to_sqlite(mt_migrations());
$wrong = '';
try {
    foreach ($statements as $one) {
        $db->exec($one);
    }
    $db->exec(mt_doc_sql('The local database'));          // the append-only trigger, in SQLite's words
} catch (PDOException $e) {
    $wrong = $e->getMessage() . "\n" . ($one ?? '');
}
$made = (int) $db->query("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")->fetchColumn();
$want = preg_match_all('/^CREATE TABLE /m', mt_migrations());
mt_ok($wrong === '' && $made === $want, "all $want tables, their keys and the ledger trigger are made", $wrong ?: $made);
mt_same([], $db->query('PRAGMA foreign_key_check')->fetchAll(), 'every foreign key points at a real key');

echo "- the fake school loads unchanged\n";
$catalog = SnowDay\Settings\SkillList::withK(json_decode((string) file_get_contents(__DIR__ . '/../../catalog.json'), true, 32, JSON_THROW_ON_ERROR));
$data = seed_school($catalog, new DateTimeImmutable('2027-01-15 15:00', new DateTimeZone(SEED_TZ)), 1225);
$db->beginTransaction();
foreach ($data as $table => $rows) {
    $columns = array_keys($rows[0]);
    $st = $db->prepare("INSERT INTO $table (" . implode(',', $columns) . ') VALUES (' . implode(',', array_fill(0, count($columns), '?')) . ')');
    foreach ($rows as $row) {
        $st->execute(array_values($row));
    }
}
$db->commit();
$count = fn (string $sql, array $v = []) => (int) (($st = $db->prepare($sql))->execute($v) ? $st->fetchColumn() : 0);
mt_same(count($data['answer_events']), $count('SELECT COUNT(*) FROM answer_events'), count($data['answer_events']) . ' answers are in');

$queries = mt_queries();
echo "- the same rules hold\n";
$student = (int) $db->query("SELECT id FROM users WHERE google_sub = 'seed-student-001'")->fetchColumn();
$teacher = (int) $db->query("SELECT id FROM users WHERE google_sub = 'seed-teacher-1'")->fetchColumn();
$try = fn (string $sql, array $v = []) => mt_refused(fn () => $db->prepare($sql)->execute($v));
mt_ok($try("UPDATE users SET email = 'someone@example.test' WHERE id = ?", [$student]) !== '', 'a student row with an email address is refused (D32)');
mt_ok($try("UPDATE users SET email = 'someone@example.test' WHERE id = ?", [$teacher]) === '', 'a teacher row may hold one');
mt_ok($try("INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES (2, ?, 'active', '2027-01-15 15:00:00')", [$student]) !== '', 'being active in a second class is refused (D11)');
mt_ok($try("INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES (2, ?, 'pending', '2027-01-15 15:00:00')", [$student]) === '', 'asking to join it is allowed');
$db->exec("UPDATE enrollments SET status = 'left' WHERE class_id = 1 AND user_id = $student");
mt_ok($try("UPDATE enrollments SET status = 'active' WHERE class_id = 2 AND user_id = ?", [$student]) === '', 'after leaving the first class, the second becomes active');
mt_ok($try("INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES (1, ?, 'owner', '2027-01-15 15:00:00')", [$teacher + 1]) !== '', 'a class cannot have two owners');
mt_ok($try("INSERT INTO role_preassignments (email_hmac, email_hint, role, created_at, expires_at) VALUES (x'01', 'ma…@school.example', 'student', '2027-01-15', '2027-01-15')") !== '', 'a role pre-set for a student cannot keep part of the name (D32)');
mt_ok($try("UPDATE answer_events SET question_grade = 9 WHERE user_id = ? AND local_day = '2027-01-14'", [$student]) !== '', 'question grade 9 is refused');
mt_ok($try('UPDATE class_settings SET q_grade_math = 0, q_grade_ela = 0 WHERE class_id = 1') === '' && $try('UPDATE class_settings SET q_grade_math = 6 WHERE class_id = 1') !== ''
    && $try('UPDATE class_settings SET appearance_grade = 0 WHERE class_id = 1') !== '', 'the question level K (0) is allowed, a looks-like grade of 0 is not');
mt_ok($try("INSERT INTO gift_week_totals (user_id, week_start, given) VALUES (?, '2027-01-10', 150) ON CONFLICT (user_id, week_start) DO UPDATE SET given = given + 150", [$student]) === ''
    && $try("INSERT INTO gift_week_totals (user_id, week_start, given) VALUES (?, '2027-01-10', 150) ON CONFLICT (user_id, week_start) DO UPDATE SET given = given + 150", [$student]) !== '',
    'the second teacher gift of 150 in a week is refused (D43)');
$sent = "INSERT INTO student_gift_week_totals (user_id, week_start, given) VALUES (?, '2027-01-10', 1) ON CONFLICT (user_id, week_start) DO UPDATE SET given = given + 1";
mt_ok($try($sent, [$student]) === '' && $try($sent, [$student]) === '' && $try($sent, [$student]) === '' && $try($sent, [$student]) !== '', "a child's fourth gift of the week is refused (D44)");
mt_ok($try("INSERT INTO gift_week_totals (user_id, week_start, given) VALUES (?, '2027-01-11', 1)", [$student]) !== ''
    && $try("INSERT INTO student_gift_week_totals (user_id, week_start, given) VALUES (?, '2027-01-16', 1)", [$student]) !== '', 'a week that does not start on a Sunday is refused');
mt_same('2027-01-10', $db->query("SELECT date('2027-01-16', '-' || strftime('%w', '2027-01-16') || ' days')")->fetchColumn(), "week_start_of_day in SQLite's words gives the same Sunday");
mt_ok($try("UPDATE classes SET tz = '' WHERE id = 1") !== '', 'a class with an empty time zone is refused');
mt_ok($try("INSERT INTO role_preassignments (email_hmac, email_hint, role, created_at, expires_at) VALUES (x'02', '@jo***@school.example', 'student', '2027-01-15', '2027-01-15')") !== ''
    && $try("INSERT INTO role_preassignments (email_hmac, email_hint, role, created_at, expires_at) VALUES (x'03', '@school.example', 'student', '2027-01-15', '2027-01-15')") === '',
    "a student's hint must be the bare domain");
mt_ok($try("INSERT INTO class_settings (class_id, appearance_grade, q_grade_math, q_grade_ela, game_json, updated_at) VALUES (1, 3, 3, 3, 'not json', '2027-01-15 15:00:00')") !== '', 'text that is not JSON is refused');
mt_ok($try('UPDATE wallets SET balance = balance - 1 WHERE user_id = ?', [$student]) !== '', 'a balance below zero is refused');
$spend = $db->prepare($queries['wallet_spend']['sql']);
$spend->execute(['user_id' => $student, 'cost' => 5, 'cost2' => 5, 'cost3' => 5, 'now' => '2027-01-15 15:00:00']);
mt_same(0, $spend->rowCount(), 'the spend statement takes nothing from an empty wallet');

$grant = "INSERT INTO wallet_ledger (user_id, grant_id, kind, source, amount, balance_after, occurred_at, created_at) VALUES (?, ?, 'earn', 'game_result', 12, 12, '2027-01-15 15:00:00', '2027-01-15 15:00:00')";
mt_ok($try($grant, [$student, 'ev:one']) === '', 'a coin grant goes in');
mt_ok($try($grant, [$student, 'ev:one']) !== '', 'the same grant again is refused: a retry cannot pay twice');
mt_ok(str_contains($try('UPDATE wallet_ledger SET amount = 500 WHERE user_id = ?', [$student]), 'append-only'), 'changing a ledger row is refused');

echo "- the roll-up and the delete rules are the same SQL\n";
$day = $db->query("SELECT local_day FROM answer_events WHERE user_id = (SELECT id FROM users WHERE google_sub = 'seed-student-005') AND question_grade = 4 ORDER BY local_day LIMIT 1")->fetchColumn();
$db->prepare($queries['rollup_build_class_day']['sql'])->execute(['class_id' => 1, 'day' => $day, 'raw_kept_from' => '2026-12-01']);
mt_same($count('SELECT COUNT(*) FROM answer_events WHERE class_id = 1 AND local_day = ?', [$day]), $count('SELECT SUM(total) FROM daily_skill_stats WHERE local_day = ?', [$day]), "one class's day of totals adds up to its answers");
mt_same(2, $count("SELECT COUNT(DISTINCT question_grade) FROM daily_skill_stats WHERE local_day = ? AND user_id = (SELECT id FROM users WHERE google_sub = 'seed-student-005')", [$day]),
    'the child who changed grade at midday has totals for both grades');
$db->prepare($queries['delete_student_1_preassignment']['sql'])->execute(['user_id' => $student]);
$db->prepare($queries['delete_student_2_account']['sql'])->execute(['user_id' => $student]);
$left = 0;
foreach ($db->query("SELECT m.name AS t, c.name AS c FROM sqlite_master m JOIN pragma_table_info(m.name) c WHERE m.type = 'table' AND c.name IN ('user_id', 'live_user')") as $r) {
    $left += $count("SELECT COUNT(*) FROM {$r['t']} WHERE {$r['c']} = ?", [$student]);
}
mt_same(0, $left, 'deleting a student leaves no row behind in any table');

mt_finish();

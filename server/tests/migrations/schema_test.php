<?php
/* The schema on the real server database: its shape, its rules, the roll-up, both delete paths and the query plans.
   Usage: SNOWDAY_DEV_NAME=<name> php server/tests/migrations/schema_test.php [--plans]
   Needs "python3 server/dev.py up" and "seed". Everything it writes is undone before it ends. */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

$db = mt_server_db();
$col = fn (string $sql, array $v = []) => ($st = $db->prepare($sql))->execute($v) ? $st->fetchAll(PDO::FETCH_COLUMN) : [];
$one = fn (string $sql, array $v = []) => $col($sql, $v)[0] ?? null;
$try = fn (string $sql, array $v = []) => mt_refused(fn () => $db->prepare($sql)->execute($v));
$now = '2027-01-15 20:00:00';
echo '- ' . $one('SELECT VERSION()') . "\n";

// ---------------------------------------------------------------- shape
echo "- shape\n";
$migrated = preg_match_all('/^CREATE TABLE (\w+)/m', mt_migrations(), $m) ? $m[1] : [];
$have = $col("SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name <> 'schema_migrations'");
sort($migrated);
sort($have);
mt_same($migrated, $have, count($migrated) . ' tables, the ones the migration makes and no others');
mt_same([], $col("SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name <> 'schema_migrations'
    AND (engine <> 'InnoDB' OR table_collation <> 'utf8mb4_unicode_ci')"), 'every table is InnoDB, utf8mb4, utf8mb4_unicode_ci');
mt_same([], $col("SELECT CONCAT(table_name, '.', column_name) FROM information_schema.columns WHERE table_schema = DATABASE()
    AND collation_name IS NOT NULL AND collation_name NOT IN ('utf8mb4_unicode_ci', 'utf8mb4_bin', 'ascii_bin', 'ascii_general_ci')"), 'no column has a stray collation');
mt_same([], $col("SELECT CONCAT(table_name, '.', column_name) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name <> 'schema_migrations'
    AND (data_type = 'timestamp' OR column_default LIKE '%current_timestamp%' OR extra LIKE '%on update%')"), 'the database never reads the clock');
mt_same([], $col("SELECT CONCAT(table_name, '.', index_name) FROM information_schema.statistics WHERE table_schema = DATABASE() AND index_name LIKE 'fk\\_%'"),
    'every foreign key has an index the migration named (none made silently)');
mt_same([], $col("SELECT index_name FROM information_schema.statistics WHERE table_schema = DATABASE() AND index_name <> 'PRIMARY'
    GROUP BY index_name HAVING COUNT(DISTINCT table_name) > 1"), 'index names are unique across tables (the local database needs that)');
mt_same(1, (int) $one("SELECT COUNT(*) FROM information_schema.triggers WHERE trigger_schema = DATABASE()"), 'one trigger: the ledger guard');

// Who is tied to users and classes, and how. This is the list SCHEMA.md gives; a new table must pick a side.
$fk = [];
foreach ($db->query("SELECT k.table_name AS t, k.column_name AS c, k.referenced_table_name AS p, r.delete_rule AS d
    FROM information_schema.key_column_usage k JOIN information_schema.referential_constraints r
      ON r.constraint_schema = k.constraint_schema AND r.constraint_name = k.constraint_name AND r.table_name = k.table_name
    WHERE k.table_schema = DATABASE() AND k.referenced_table_name IS NOT NULL") as $r) {
    $fk[$r['t'] . '.' . $r['c']] = $r['p'] . ' ' . $r['d'];
}
$loose = fn (string $like) => array_values(array_filter(
    $col("SELECT CONCAT(table_name, '.', column_name) FROM information_schema.columns WHERE table_schema = DATABASE() AND column_name LIKE ? ORDER BY 1", [$like]),
    fn ($c) => !isset($fk[$c])
));
mt_same(['answer_events.class_id', 'audit_log.class_id', 'daily_game_stats.class_id', 'daily_skill_stats.class_id', 'daily_student_stats.class_id', 'game_sessions.class_id'],
    $loose('class\\_id'), 'class_id is a foreign key everywhere except the five "class at that moment" tables and the audit log');
mt_same(['enrollments.live_user'], array_values(array_diff(array_merge($loose('%user%'), $loose('%\\_by')), ['audit_log.actor_id'])),
    'every column that names an account is a foreign key (live_user is made from one)');
mt_same([], array_keys(array_filter($fk, fn ($rule, $c) => str_starts_with($rule, 'users ') && $rule !== 'users CASCADE' && !preg_match('/_by$|\.from_user_id$|\.owner_user_id$/', $c), ARRAY_FILTER_USE_BOTH)),
    'a row about a person goes when the person goes');
mt_same('users RESTRICT', $fk['classes.owner_user_id'], 'a class cannot lose its owner');

// ---------------------------------------------------------------- rules
if (!$one("SELECT 1 FROM users WHERE google_sub = 'seed-owner'")) {
    echo "\nThe fake school is not loaded (python3 server/dev.py seed): the rest is skipped.\n";
    mt_ok(false, 'seed data present');
    mt_finish();
}
$id = fn (string $sub) => (int) $one('SELECT id FROM users WHERE google_sub = ?', [$sub]);
[$student, $moved, $teacher, $owner] = [$id('seed-student-001'), $id('seed-student-005'), $id('seed-teacher-1'), $id('seed-owner')];
$class = (int) $one('SELECT class_id FROM enrollments WHERE user_id = ?', [$student]);
$other = (int) $one('SELECT id FROM classes WHERE id <> ? ORDER BY id LIMIT 1', [$class]);
$today = $one('SELECT MAX(local_day) FROM answer_events WHERE class_id = ?', [$class]);

echo "- rules the database keeps by itself\n";
$db->beginTransaction();
mt_ok(str_contains($try("UPDATE users SET email = 'someone@example.test' WHERE id = ?", [$student]), 'ck_users_no_student_email'), 'a student row with an email address is refused (D32)');
mt_ok(str_contains($try("INSERT INTO users (public_id, google_sub, email, role, role_source, display_name, created_at) VALUES ('testtesttest', 't-1', 'kid@example.test', 'student', 'domain', 'Test T.', ?)", [$now]), 'ck_users_no_student_email'),
    'and so is a new student with one');
mt_same('', $try("UPDATE users SET email = 'other@example.test' WHERE id = ?", [$teacher]), 'a teacher row may hold one');
mt_ok($try("INSERT INTO users (public_id, auth_type, google_sub, role, role_source, display_name, created_at) VALUES ('testtesttes2', 'roster', 't-2', 'student', 'roster', 'Test T.', ?)", [$now]) !== '',
    'a picture-password account cannot carry a Google id');
mt_ok(str_contains($try("INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES (?, ?, 'active', ?)", [$other, $student, $now]), 'uq_enr_one_live'), 'a second live class is refused (D11)');
$db->exec("UPDATE enrollments SET status = 'left', ended_at = '$now', end_reason = 'moved' WHERE class_id = $class AND user_id = $student");
mt_same('', $try("INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES (?, ?, 'active', ?)", [$other, $student, $now]), 'after leaving, the move to another class goes through');
mt_ok($try('UPDATE class_settings SET q_grade_math = 6 WHERE class_id = ?', [$class]) !== '', 'grade 6 is refused');
mt_ok($try('DELETE FROM users WHERE id = ?', [$teacher]) !== '', 'a teacher who still owns a class cannot be deleted');
$eid = $one('SELECT eid FROM answer_events WHERE user_id = ? LIMIT 1', [$student]);
mt_ok(str_contains($try("INSERT INTO answer_events (user_id, eid, occurred_at, local_day, skill_key, standard_code, subject, question_grade, correct_first, game_id, received_at)
    VALUES (?, ?, '$now', '2027-01-15', 1, '1.CA.1', 'math', 3, 1, 'sled', '$now')", [$student, $eid]), 'uq_ans_eid'), 'an answer sent twice is stored once');

echo "- coins\n";
$db->exec("INSERT INTO wallets (user_id, balance, lifetime_earned, rev, updated_at) VALUES ($student, 12, 12, 1, '$now')");
$grant = "INSERT INTO wallet_ledger (user_id, grant_id, kind, source, amount, balance_after, occurred_at, created_at) VALUES (?, ?, 'earn', 'game_result', 12, 12, '$now', '$now')";
mt_same('', $try($grant, [$student, 'ev:0193f1e2-7c1c']), 'a coin grant goes in');
mt_ok(str_contains($try($grant, [$student, 'ev:0193f1e2-7c1c']), 'uq_ledger_grant'), 'the same grant again is refused: a retry cannot pay twice');
mt_same('', $try($grant, [$moved, 'ev:0193f1e2-7c1c']), 'the same id from another child is a different grant');
mt_ok(str_contains($try('UPDATE wallet_ledger SET amount = 500 WHERE user_id = ?', [$student]), 'append-only'), 'changing a ledger row is refused');
mt_same(12, (int) mt_run($db, 'coin_balance_check', ['user_id' => $student])[0]['ledger_sum'], 'the ledger still adds up to the balance');
mt_ok($try('UPDATE wallets SET balance = balance - 13 WHERE user_id = ?', [$student]) !== '', 'a spend larger than the balance is refused');
$db->exec("INSERT INTO gifts (id, class_id, from_user_id, target, amount, reason_code, recipients, created_at) VALUES (900001, $class, $teacher, 'student', 50, 'great_effort', 1, '$now')");
mt_same('', $try("INSERT INTO gift_recipients (gift_id, user_id, week_start, amount) VALUES (900001, ?, '2027-01-10', 150)", [$student]), 'a teacher gift row goes in');
mt_same(150, (int) mt_run($db, 'teacher_gifts_this_week', ['user_id' => $student, 'week_start' => '2027-01-10'])[0]['given'], 'and the week adds up (D43)');
$db->exec("INSERT INTO gifts (id, class_id, from_user_id, target, amount, reason_code, recipients, created_at) VALUES (900002, $class, $teacher, 'student', 50, 'great_effort', 1, '$now')");
mt_ok($try("INSERT INTO gift_recipients (gift_id, user_id, week_start, amount) VALUES (900002, ?, '2027-01-10', 201)", [$student]) !== '', 'no single gift row can pass 200');
$db->rollBack();

// ---------------------------------------------------------------- roll-up
echo "- daily totals from answers\n";
$db->beginTransaction();
$days = $col('SELECT DISTINCT local_day FROM answer_events ORDER BY 1');
foreach ($db->query('SELECT DISTINCT class_id, local_day AS day FROM answer_events')->fetchAll() as $classDay) {
    mt_run($db, 'rollup_clear_class_day', $classDay);
    mt_run($db, 'rollup_build_class_day', $classDay);
}
[$answers, $right] = array_map('intval', $db->query('SELECT COUNT(*), SUM(correct_first) FROM answer_events')->fetch(PDO::FETCH_NUM));
mt_same([$answers, $right], array_map('intval', $db->query('SELECT SUM(total), SUM(right_first) FROM daily_skill_stats')->fetch(PDO::FETCH_NUM)),
    count($days) . " days rebuilt: $answers answers, $right right first try, the same in the totals");
$moveDay = $one('SELECT MIN(local_day) FROM answer_events WHERE user_id = ? AND question_grade = 4', [$moved]);
$rows = $db->query("SELECT question_grade, SUM(total) AS n FROM daily_skill_stats WHERE user_id = $moved AND local_day = '$moveDay' GROUP BY question_grade ORDER BY 1")->fetchAll(PDO::FETCH_KEY_PAIR);
$raw = $db->query("SELECT question_grade, COUNT(*) AS n FROM answer_events WHERE user_id = $moved AND local_day = '$moveDay' GROUP BY question_grade ORDER BY 1")->fetchAll(PDO::FETCH_KEY_PAIR);
mt_ok(array_keys($rows) == [3, 4] && $rows == $raw, "the child moved from grade 3 to 4 at midday on $moveDay: separate totals for each grade", $rows);
$skill = (int) $one("SELECT skill_key FROM skills WHERE grade_lo <= 3 AND grade_hi >= 4 LIMIT 1");
$two = "INSERT INTO daily_skill_stats (user_id, local_day, class_id, skill_key, question_grade, total) VALUES ($moved, '2027-02-01', $class, $skill, ?, 1)";
mt_ok($try($two, [3]) === '' && $try($two, [4]) === '' && $try($two, [4]) !== '', 'one skill, one day, two grades: two rows, and a third is refused');

// The per-answer write must give what the rebuild gives.
$before = $db->query("SELECT * FROM daily_skill_stats WHERE class_id = $class AND local_day = '$today' ORDER BY user_id, skill_key, question_grade, level")->fetchAll();
$db->exec("DELETE FROM daily_skill_stats WHERE class_id = $class AND local_day = '$today'");
foreach ($db->query("SELECT * FROM answer_events WHERE class_id = $class AND local_day = '$today'")->fetchAll() as $a) {
    if ($a['no_answer'] || in_array($a['ctx'], ['lesson', 'placement'], true) || ($a['flags'] & 1)) {
        continue;
    }
    $n = (int) !$a['rushed'];
    $add = ['total' => $n, 'right_first' => $n * $a['correct_first'], 'got_there' => $n * ($a['final_correct'] ?? $a['correct_first']), 'rapid_count' => (int) $a['rushed'],
        'attempts_sum' => $n * $a['attempts'], 'ms_sum' => $n * (int) $a['response_ms'], 'ms_count' => $n * (int) ($a['response_ms'] !== null),
        'hints_sum' => $n * $a['hints_used'], 'help_count' => $n * (int) ($a['hints_used'] > 0), 'wb_count' => $n * $a['whiteboard']];
    $again = array_combine(array_map(fn ($k) => $k . '2', array_keys($add)), $add);
    mt_run($db, 'rollup_add_answer', array_intersect_key($a, array_flip(['user_id', 'local_day', 'class_id', 'skill_key', 'question_grade', 'level'])) + $add + $again);
}
mt_ok($before == $db->query("SELECT * FROM daily_skill_stats WHERE class_id = $class AND local_day = '$today' ORDER BY user_id, skill_key, question_grade, level")->fetchAll(),
    'writing one answer at a time gives the same ' . count($before) . ' rows as the rebuild');

// ---------------------------------------------------------------- data for the plans and the delete paths (still inside the transaction)
$db->exec("INSERT INTO wallets (user_id, balance, lifetime_earned, rev, updated_at) SELECT id, 40, 40, 4, '$now' FROM users WHERE role = 'student'");
$db->exec("INSERT INTO wallet_ledger (user_id, grant_id, kind, source, amount, balance_after, occurred_at, created_at)
    SELECT g.user_id, CONCAT('ev:', HEX(g.client_sid)), 'earn', 'game_result', 10, 0, g.started_at, g.started_at FROM game_sessions g");
$db->exec("INSERT INTO student_live (user_id, seen_at, place, device_tier, fps_band, build) SELECT id, '$now', 'town', 'low', 30, '2027.01.3' FROM users WHERE role = 'student'");
$db->exec("INSERT INTO skill_state (user_id, skill_key, question_grade, counted_total, ew_right, ew_total, band, updated_at)
    SELECT user_id, skill_key, question_grade, COUNT(*), 5000, 7000, 'getting', '$now' FROM answer_events GROUP BY user_id, skill_key, question_grade");
$db->exec("INSERT INTO daily_student_stats (user_id, local_day, class_id, answers, right_first) SELECT user_id, local_day, class_id, COUNT(*), SUM(correct_first) FROM answer_events GROUP BY user_id, local_day, class_id");
$db->exec("INSERT INTO daily_game_stats (user_id, local_day, class_id, game_id, plays, secs) SELECT user_id, local_day, class_id, game_id, COUNT(*), SUM(duration_s) FROM game_sessions GROUP BY user_id, local_day, class_id, game_id");
$db->exec("INSERT INTO answer_details (answer_id, question_text, choices, right_answer) SELECT id, 'What is 7 x 8?', '[\"54\",\"56\",\"63\"]', '56' FROM answer_events WHERE user_id IN ($student, $moved)");
$db->exec("INSERT INTO sessions (token_hash, user_id, kind, csrf_secret, created_at, last_seen_at, idle_expires_at, abs_expires_at)
    SELECT UNHEX(SHA2(CONCAT('t', id), 256)), id, 'student', UNHEX(MD5(id)), '$now', '$now', '$now', '$now' FROM users");
$db->exec("INSERT INTO player_profiles (user_id, look_json, equip_json, porch_json, prefs_json, progress_json, created_at, updated_at) SELECT id, '{}', '{}', '{}', '{}', '{}', '$now', '$now' FROM users WHERE role = 'student'");
$db->exec("INSERT INTO inventory (user_id, item_id, source, acquired_at) SELECT id, 'house:porch_lights', 'purchase', '$now' FROM users WHERE role = 'student'");
$db->exec("INSERT INTO achievements_unlocked (user_id, ach_id, unlocked_at) VALUES ($student, 'first_coin', '$now')");
$db->exec("INSERT INTO game_stats (user_id, game_id, plays) VALUES ($student, 'sled', 3)");
$db->exec("INSERT INTO teacher_alerts (class_id, user_id, type, created_at) VALUES ($class, $student, 'remediation', '$now')");
$db->exec("INSERT INTO level_suggestions (class_id, user_id, subject, direction, from_grade, to_grade, evidence, created_at) VALUES ($class, $student, 'math', 'up', 3, 4, '{}', '$now')");
$db->exec("INSERT INTO student_skill_rules (class_id, user_id, skill_key, rule, updated_by, updated_at) VALUES ($class, $student, $skill, 'focus', $teacher, '$now')");
$db->exec("INSERT INTO class_skill_rules (class_id, skill_key, rule, updated_by, updated_at) VALUES ($class, $skill, 'focus', $teacher, '$now')");
$db->exec("INSERT INTO student_settings (class_id, user_id, q_grade_ela, updated_by, updated_at) VALUES ($class, $student, 2, $teacher, '$now')");
$db->exec("INSERT INTO gifts (id, class_id, from_user_id, target, amount, reason_code, recipients, created_at) VALUES (900001, $class, $teacher, 'class', 10, 'kindness', 25, '$now')");
$db->exec("INSERT INTO gift_recipients (gift_id, user_id, week_start, amount) SELECT 900001, user_id, '2027-01-10', 10 FROM enrollments WHERE class_id = $class");
$db->exec("INSERT INTO users (id, public_id, auth_type, role, role_source, display_name, created_at) VALUES (900001, 'rosterkid001', 'roster', 'student', 'roster', 'Pebble Z.', '$now')");
$db->exec("INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES ($class, 900001, 'active', '$now')");
$db->exec("INSERT INTO roster_credentials (user_id, class_id, pin_pictures, rotated_at) VALUES (900001, $class, '3-11-7', '$now')");
$db->exec("INSERT INTO class_invites (class_id, email_hmac, staff_role, token_hash, invited_by, created_at, expires_at) VALUES ($class, UNHEX(SHA2('a', 256)), 'viewer', UNHEX(SHA2('b', 256)), $teacher, '$now', '$now')");
$db->exec("INSERT INTO audit_log (actor_id, actor_role, action, class_id, target_type, target_id, created_at) VALUES ($teacher, 'teacher', 'student.override', $class, 'user', $student, '$now')");

// ---------------------------------------------------------------- plans
// Date ranges are one school week. Over every day of this six-class school the optimiser rightly prefers to read the
// whole small table for a class report; with more classes the same range is a thin slice and the index wins.
echo "- query plans: no query reads a whole table of events, totals, coins or accounts\n";
$values = ['sub' => 'seed-student-042', 'token_hash' => hash('sha256', "t$student", true), 'user_id' => $student, 'class_id' => $class, 'today' => $today,
    'day' => $today, 'day_from' => $days[count($days) - 6], 'day_to' => $today, 'source' => 'game_result', 'since' => "$today 00:00:00", 'week_start' => '2027-01-10', 'cutoff' => $days[3]];
$big = ['answer_events', 'answer_details', 'daily_skill_stats', 'daily_student_stats', 'daily_game_stats', 'game_sessions', 'wallet_ledger', 'wallets', 'users', 'sessions', 'skill_state', 'student_live', 'enrollments'];
$plans = '';
foreach (mt_queries() as $name => $q) {
    if (str_starts_with($name, 'delete_') || $name === 'rollup_add_answer') {
        continue;                                   // the delete paths run for real below; the add is one primary-key write
    }
    preg_match_all('/:(\w+)/', $q['sql'], $used);
    $rows = mt_run($db, $name, array_intersect_key($values, array_flip($used[1])), 'EXPLAIN ');
    $scans = array_filter($rows, fn ($r) => $r['type'] === 'ALL' && in_array($r['table'], $big, true));
    mt_ok(!$scans, $name, array_column($scans, 'table'));
    $plans .= "\n$name\n";
    foreach ($rows as $r) {
        $plans .= sprintf("  %-22s %-7s key=%-24s rows=%-6s %s\n", $r['table'], $r['type'], $r['key'] ?? '-', $r['rows'] ?? '-', $r['Extra'] ?? '');
    }
}
if (in_array('--plans', $argv, true)) {
    echo $plans;
}

// ---------------------------------------------------------------- delete paths
/** How many rows anywhere still name this account or class, by table.column. */
$traces = function (string $kind, int $id) use ($db, $col, $one): array {
    $like = $kind === 'user' ? ['%user%', '%\\_by', 'actor_id', 'target_id'] : ['class\\_id'];
    $found = [];
    foreach ($like as $pattern) {
        foreach ($col("SELECT CONCAT(table_name, '.', column_name) FROM information_schema.columns WHERE table_schema = DATABASE() AND column_name LIKE ?", [$pattern]) as $c) {
            [$t, $name] = explode('.', $c);
            ($n = (int) $one("SELECT COUNT(*) FROM `$t` WHERE `$name` = ?", [$id])) && $found[$c] = $n;
        }
    }
    ksort($found);
    return $found;
};

echo "- deleting one student\n";
$had = $traces('user', $student);
mt_ok(count($had) >= 20, 'before: the student is named in ' . count($had) . ' columns, ' . array_sum($had) . ' rows');
$db->exec('SAVEPOINT before_student');
mt_same(1, mt_run($db, 'delete_student', ['user_id' => $student]), 'one DELETE on users');
mt_same(['audit_log.target_id' => 1], $traces('user', $student), 'after: only the audit entry still holds the number');
mt_same(0, (int) $one("SELECT COUNT(*) FROM answer_details d LEFT JOIN answer_events a ON a.id = d.answer_id WHERE a.id IS NULL"), 'the question texts went with the answers');
mt_same(0, mt_run($db, 'delete_student', ['user_id' => $teacher]), 'the same statement never deletes a teacher');
$db->exec('ROLLBACK TO SAVEPOINT before_student');

echo "- deleting one class\n";
$had = $traces('class', $class);
$googleKids = (int) $one("SELECT COUNT(*) FROM enrollments e JOIN users u ON u.id = e.user_id WHERE e.class_id = $class AND u.auth_type = 'google'");
mt_ok(count($had) >= 15, 'before: the class is named in ' . count($had) . ' columns, ' . array_sum($had) . ' rows');
$kids = $col("SELECT user_id FROM enrollments WHERE class_id = $class AND user_id <> 900001");
foreach (['delete_class_1_roster_accounts', 'delete_class_2_answers', 'delete_class_3_sessions', 'delete_class_4_skill_totals', 'delete_class_5_student_totals',
    'delete_class_6_game_totals', 'delete_class_7_the_class'] as $step) {
    $deleted = 0;
    do {
        $deleted += $n = mt_run($db, $step, ['class_id' => $class]);
    } while ($n === 5000);
    echo "      $step: $deleted\n";
}
mt_same(['audit_log.class_id' => 1], $traces('class', $class), 'after: only the audit entry still holds the number');
mt_same(null, $one('SELECT 1 FROM users WHERE id = 900001'), 'the picture-password account went with its class');
$in = implode(',', $kids);
mt_same([$googleKids, $googleKids, $googleKids], [(int) $one("SELECT COUNT(*) FROM users WHERE id IN ($in)"), (int) $one("SELECT COUNT(*) FROM wallets WHERE user_id IN ($in)"),
    (int) $one("SELECT COUNT(DISTINCT user_id) FROM skill_state WHERE user_id IN ($in)")], "the $googleKids Google students keep their account, coins and skill progress");
mt_ok((int) $one("SELECT COUNT(*) FROM wallet_ledger WHERE user_id IN ($in)") > 0 && (int) $one("SELECT COUNT(*) FROM answer_events WHERE user_id IN ($in)") === 0,
    'their coin history stays, their answers in that class are gone');
mt_same((int) $one('SELECT COUNT(*) FROM classes'), 5, 'the other five classes are untouched');
$db->rollBack();
mt_same([0, 0, 150], [(int) $one('SELECT COUNT(*) FROM wallets'), (int) $one('SELECT COUNT(*) FROM daily_skill_stats'), (int) $one("SELECT COUNT(*) FROM users WHERE role = 'student'")],
    'everything this test wrote is undone');

// ---------------------------------------------------------------- tables that come later
echo "- the tables SCHEMA.md plans for later packages are valid SQL\n";
$later = mt_doc_sql('Tables for later packages');
preg_match_all('/^CREATE TABLE (\w+)/m', $later, $m);
$wrong = '';
try {
    $db->exec('SET FOREIGN_KEY_CHECKS = 1');
    foreach (array_filter(array_map('trim', explode(';', preg_replace('/--[^\n]*/', '', $later)))) as $statement) {
        $db->exec($statement);
    }
} catch (PDOException $e) {
    $wrong = $e->getMessage();
} finally {
    $db->exec('SET FOREIGN_KEY_CHECKS = 0');
    foreach (array_reverse($m[1]) as $t) {
        $db->exec("DROP TABLE IF EXISTS `$t`");
    }
    $db->exec('SET FOREIGN_KEY_CHECKS = 1');
}
mt_same('', $wrong, count($m[1]) . ' planned tables create against the real ones, then are dropped again');
mt_ok(!array_intersect($m[1], $migrated), 'none of them is already made by a migration');

mt_finish();

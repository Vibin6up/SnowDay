<?php
/* The schema on the real server database: its shape, its rules, coins under two connections, the roll-up, both delete
   paths and the query plans.
   Usage: SNOWDAY_DEV_NAME=<name> php server/tests/migrations/schema_test.php [--plans]
   Needs "python3 server/dev.py up" and "seed". Everything it writes is undone before it ends. */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

$db = mt_server_db();
$col = fn (string $sql, array $v = []) => ($st = $db->prepare($sql))->execute($v) ? $st->fetchAll(PDO::FETCH_COLUMN) : [];
$one = fn (string $sql, array $v = []) => $col($sql, $v)[0] ?? null;
$try = fn (string $sql, array $v = [], ?PDO $on = null) => mt_refused(fn () => ($on ?? $db)->prepare($sql)->execute($v));
$now = '2027-01-15 20:00:00';
// What was there before: other tests, a browser or a person may have used this copy, so only what this test changes is counted.
$counts = fn () => array_map(intval(...), $db->query("SELECT 'classes', COUNT(*) FROM classes UNION ALL SELECT 'wallets', COUNT(*) FROM wallets UNION ALL SELECT 'coins', COALESCE(SUM(balance), 0) FROM wallets
    UNION ALL SELECT 'totals', COUNT(*) FROM daily_skill_stats UNION ALL SELECT 'students', COUNT(*) FROM users WHERE role = 'student' UNION ALL SELECT 'enrollments', COUNT(*) FROM enrollments
    UNION ALL SELECT 'audit', COUNT(*) FROM audit_log")->fetchAll(PDO::FETCH_KEY_PAIR));
$queries = mt_queries();
echo '- ' . $one('SELECT VERSION()') . "\n";

// The numbers below are those of the fake school alone. The two report classes (dev.py seed-reports) step out and come back at the end.
if ($one("SELECT 1 FROM users WHERE google_sub = 'seed-report-teacher'")) {
    require_once __DIR__ . '/../../seed/reports.php';
    seed_reports_remove($db);
    register_shutdown_function(function (): void {
        ini_set('memory_limit', '512M');
        seed_reports(mt_server_db(), new DateTimeImmutable());
    });
}

// ---------------------------------------------------------------- shape
echo "- shape\n";
$migrated = preg_match_all('/^CREATE TABLE (\w+)/m', mt_migrations(), $m) ? $m[1] : [];
$have = $col("SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name <> 'schema_migrations'");
sort($migrated);
sort($have);
mt_same($migrated, $have, count($migrated) . ' tables, the ones the migrations make and no others');
mt_ok(!preg_match('/\bCREATE\s+(?!TABLE\b)/i', preg_replace('/--[^\n]*/', '', mt_migrations())), 'the migrations make tables only: nothing a host might refuse');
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

// Who is tied to users and classes, and how. A new table must pick a side.
$fk = [];
foreach ($db->query("SELECT k.table_name AS t, k.column_name AS c, k.referenced_table_name AS p, r.delete_rule AS d
    FROM information_schema.key_column_usage k JOIN information_schema.referential_constraints r
      ON r.constraint_schema = k.constraint_schema AND r.constraint_name = k.constraint_name AND r.table_name = k.table_name
    WHERE k.table_schema = DATABASE() AND k.referenced_table_name IS NOT NULL") as $r) {
    $fk[$r['t'] . '.' . $r['c']] = $r['p'] . ' ' . $r['d'];
}
$columns = fn (string $like) => $col("SELECT CONCAT(table_name, '.', column_name) FROM information_schema.columns WHERE table_schema = DATABASE() AND column_name LIKE ? ORDER BY 1", [$like]);
$loose = fn (string $like) => array_values(array_filter($columns($like), fn ($c) => !isset($fk[$c])));
mt_same(['enrollments.live_user'], array_values(array_diff(array_merge($loose('%user%'), $loose('%\\_by')), ['audit_log.actor_id'])),
    'every column that names an account is a foreign key (live_user is made from one)');
mt_same([], array_keys(array_filter($fk, fn ($rule, $c) => str_starts_with($rule, 'users ') && $rule !== 'users CASCADE' && !preg_match('/_by$|\.from_user_id$|\.owner_user_id$/', $c), ARRAY_FILTER_USE_BOTH)),
    'a row about a person goes when the person goes');
mt_same('users RESTRICT', $fk['classes.owner_user_id'], 'a class cannot lose its owner');

// "The class at that moment" tables have no foreign key, so each needs its own step in the delete path, and the guard.
$momentTables = array_values(array_diff(array_map(fn ($c) => explode('.', $c)[0], $loose('class\\_id')), ['audit_log']));
$steps = [];
foreach ($queries as $name => $q) {
    if (preg_match('/^delete_class_\d/', $name) && preg_match('/^DELETE FROM (\w+) WHERE class_id = :class_id/', $q['sql'], $m)) {
        $steps[$m[1]] = $name;
    }
}
$guards = $db->query('SELECT trigger_name, action_statement FROM information_schema.triggers WHERE trigger_schema = DATABASE()')->fetchAll(PDO::FETCH_KEY_PAIR);
mt_same([], array_values(array_diff($momentTables, array_keys($steps))), count($momentTables) . ' tables hold a class number with no foreign key, and each has its delete_class step');
mt_same(['classes_no_orphans', 'wallet_ledger_no_delete', 'wallet_ledger_no_update'], array_keys($guards) ? (function ($k) { sort($k); return $k; })(array_keys($guards)) : [],
    'the three guard triggers are there (php server/bin/guards.php)');
mt_same([], array_values(array_filter($momentTables, fn ($t) => !str_contains($guards['classes_no_orphans'] ?? '', $t))), 'the class guard looks at every one of those tables');
$ledgerColumns = $col("SELECT column_name FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'wallet_ledger'");
mt_same([], array_values(array_filter($ledgerColumns, fn ($c) => !str_contains($guards['wallet_ledger_no_update'] ?? '', "NEW.$c "))),
    'the ledger guard compares all ' . count($ledgerColumns) . ' columns of a row: a new column must be added to it');
mt_same(['active', 'active'], $col("SELECT v FROM app_kv WHERE k IN ('guard.ledger', 'guard.class_delete') ORDER BY k"), 'and app_kv says so, where the API can read it');

// ---------------------------------------------------------------- rules
if (!$one("SELECT 1 FROM users WHERE google_sub = 'seed-owner'")) {
    echo "\nThe fake school is not loaded (python3 server/dev.py seed): the rest is skipped.\n";
    mt_ok(false, 'seed data present');
    mt_finish();
}
$id = fn (string $sub) => (int) $one('SELECT id FROM users WHERE google_sub = ?', [$sub]);
[$moved, $teacher, $teacher2] = [$id('seed-student-005'), $id('seed-teacher-1'), $id('seed-teacher-2')];
// Any seeded child who is in a class of teacher 1 now and has only ever been there: somebody may have moved the first one.
[$student, $class] = $db->query("SELECT u.id, e.class_id FROM users u JOIN enrollments e ON e.live_user = u.id JOIN classes c ON c.id = e.class_id
    WHERE u.google_sub LIKE 'seed-student-%' AND u.id <> $moved AND c.owner_user_id = $teacher AND c.status = 'active' AND (SELECT COUNT(*) FROM enrollments o WHERE o.user_id = u.id) = 1
    AND EXISTS (SELECT 1 FROM answer_events a WHERE a.user_id = u.id AND a.class_id = c.id) ORDER BY u.id LIMIT 1")->fetch(PDO::FETCH_NUM) ?: [0, 0];
$other = (int) $one("SELECT id FROM classes WHERE owner_user_id = ? AND status = 'active' ORDER BY id LIMIT 1", [$teacher2]);
$was = $counts();
$today = $one('SELECT MAX(local_day) FROM answer_events WHERE class_id = ?', [$class]);
$days = $col('SELECT DISTINCT local_day FROM answer_events ORDER BY 1');
$skill = (int) $one('SELECT skill_key FROM skills WHERE grade_lo <= 3 AND grade_hi >= 4 LIMIT 1');

echo "- rules the database keeps by itself\n";
$db->beginTransaction();
mt_ok(str_contains($try("UPDATE users SET email = 'someone@example.test' WHERE id = ?", [$student]), 'ck_users_no_student_email'), 'a student row with an email address is refused (D32)');
mt_ok(str_contains($try("INSERT INTO users (public_id, google_sub, email, role, role_source, display_name, created_at) VALUES ('testtesttest', 't-1', 'kid@example.test', 'student', 'domain', 'Test T.', ?)", [$now]), 'ck_users_no_student_email'),
    'and so is a new student with one');
mt_same('', $try("UPDATE users SET email = 'other@example.test' WHERE id = ?", [$teacher]), 'a teacher row may hold one');
$hint = "INSERT INTO role_preassignments (email_hmac, email_hint, role, created_at, expires_at) VALUES (UNHEX(SHA2(?, 256)), ?, ?, '$now', '$now')";
mt_ok(str_contains($try($hint, ['a', 'ma…@school.example', 'student']), 'ck_preassign_student_hint'), 'a role pre-set for a student cannot keep part of the name before the @ (D32)');
foreach (['@jo***@school.example', '@jo@school.example', 'jo@school.example', '@', '@school', '@jo…school.example', '@jo school.example', ''] as $n => $bad) {
    $refused[$bad] = str_contains($try($hint, ["bad$n", $bad, 'student']), 'ck_preassign_student_hint');
}
mt_same([], array_keys(array_filter($refused, fn ($r) => !$r)), 'nor a second @, a masked name after the @, or anything that is not a bare domain: ' . count($refused) . ' forms refused');
mt_ok($try($hint, ['b', '@school.example', 'student']) === '' && $try($hint, ['c', 'ma…@school.example', 'teacher']) === '', 'the domain alone is fine; a teacher may have the masked name');
mt_ok($try("INSERT INTO users (public_id, auth_type, google_sub, role, role_source, display_name, created_at) VALUES ('testtesttes2', 'roster', 't-2', 'student', 'roster', 'Test T.', ?)", [$now]) !== '',
    'a picture-password account cannot carry a Google id');
$session = "INSERT INTO sessions (token_hash, user_id, kind, csrf_secret, created_at, last_seen_at, idle_expires_at, abs_expires_at) VALUES (UNHEX(SHA2(?, 256)), ?, ?, UNHEX(MD5('x')), '$now', '$now', '$now', '$now')";
mt_ok($try($session, ['s1', null, 'owner']) !== '' && $try($session, ['s2', $student, 'pre']) !== '', 'a session with nobody behind it must be "pre", and a "pre" session has nobody');
mt_ok($try($session, ['s3', null, 'pre']) === '' && $try($session, ['s4', $student, 'student']) === '', 'the two proper kinds go in');
mt_ok(str_contains($try("INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES (?, ?, 'owner', '$now')", [$class, $teacher2]), 'uq_class_staff_one_owner'), 'a class cannot have two owners');
mt_same('', $try("INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES (?, ?, 'coteacher', '$now')", [$class, $teacher2]), 'a co-teacher is fine');

$join = "INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES (?, ?, ?, '$now')";
mt_same('', $try($join, [$other, $student, 'pending']), 'D11: asking to join another class while active in one is allowed (the child waits in the old class)');
mt_ok(str_contains($try("UPDATE enrollments SET status = 'active' WHERE class_id = ? AND user_id = ?", [$other, $student]), 'uq_enr_one_live'), 'but being active in two classes is refused');
$db->exec("UPDATE enrollments SET status = 'left', ended_at = '$now', end_reason = 'moved' WHERE class_id = $class AND user_id = $student");
mt_same('', $try("UPDATE enrollments SET status = 'active' WHERE class_id = ? AND user_id = ?", [$other, $student]), 'letting the child in is a move: the old row ends, the new one becomes active');
mt_same([['class_id' => $other, 'status' => 'active']], mt_run($db, 'current_class', ['user_id' => $student]), 'and the child is in exactly one class');

mt_ok($try('UPDATE class_settings SET q_grade_math = 6 WHERE class_id = ?', [$class]) !== '', 'a class question grade of 6 is refused');
$db->exec('SAVEPOINT level_k');
mt_same('', $try('UPDATE class_settings SET q_grade_math = 0, q_grade_ela = 0 WHERE class_id = ?', [$class]) . $try('UPDATE users SET frozen_q_math = 0, frozen_q_ela = 0 WHERE id = ?', [$student])
    . $try("INSERT INTO skill_state (user_id, skill_key, question_grade, band, updated_at) VALUES (?, (SELECT skill_key FROM skills WHERE skill_id = 'm0_count'), 0, 'started', '$now')", [$student])
    . $try("UPDATE answer_events SET question_grade = 0 WHERE user_id = ? LIMIT 1", [$student]) . $try("UPDATE daily_skill_stats SET question_grade = 0 WHERE user_id = ? LIMIT 1", [$student]), 'the question level K is 0, for a class, a child, an answer and its totals (0009)');
$db->exec('ROLLBACK TO SAVEPOINT level_k');
mt_ok($try('UPDATE class_settings SET appearance_grade = 0 WHERE class_id = ?', [$class]) !== '' && $try('UPDATE users SET self_grade = 0 WHERE id = ?', [$student]) !== '', 'but nobody looks like K');
$newClass = "INSERT INTO classes (public_id, owner_user_id, name, grade, join_code, school_year, created_at, updated_at%s) VALUES ('tzclass00001', $teacher, 'Room', 3, 'TZTZTZ', 2026, '$now', '$now'%s)";
mt_ok(str_contains($try("UPDATE classes SET tz = '' WHERE id = ?", [$class]), 'ck_classes_tz') && str_contains($try(sprintf($newClass, '', '')), "'tz'") && $try(sprintf($newClass, ', tz', ", 'America/Chicago'")) === '',
    'a class with an empty time zone is refused, and so is one made without naming a zone (the default is a config value, not SQL)');
$weekTables = ['gift_week_totals' => "(user_id, week_start, given) VALUES ($student, ?, 1)", 'student_gift_week_totals' => "(user_id, week_start, given) VALUES ($student, ?, 1)"];
$wrongDay = [];
foreach ($weekTables as $t => $rest) {
    foreach (['2027-01-09', '2027-01-11', '2027-01-13'] as $d) {
        $try("INSERT INTO $t $rest", [$d]) === '' && $wrongDay[] = "$t $d";
    }
    $try("INSERT INTO $t $rest", ['2027-01-10']) === '' || $wrongDay[] = "$t refused a Sunday";
}
mt_same([], $wrongDay, 'a week that does not start on a Sunday is refused in both week-count tables');
$sundays = [];
foreach (['2027-01-09' => '2027-01-03', '2027-01-10' => '2027-01-10', '2027-01-11' => '2027-01-10', '2027-01-16' => '2027-01-10', '2027-01-17' => '2027-01-17', '2028-02-29' => '2028-02-27', '2027-01-01' => '2026-12-27'] as $d => $want) {
    $sundays[$d] = [$want, mt_run($db, 'week_start_of_day', ['local_day' => $d, 'local_day2' => $d])[0]['week_start']];
}
mt_same([], array_filter($sundays, fn ($s) => $s[0] !== $s[1]), 'week_start_of_day gives the Sunday on or before a day (Saturday, Sunday, Monday, a leap day, across a new year)');
// The Saturday-night reset, start to end: the same instant is a different week in two classes' time zones.
$weekOf = fn (string $utc, string $tz) => mt_run($db, 'week_start_of_day', array_fill_keys(['local_day', 'local_day2'],
    (new DateTimeImmutable($utc, new DateTimeZone('UTC')))->setTimezone(new DateTimeZone($tz))->format('Y-m-d')))[0]['week_start'];
$zone = (require __DIR__ . '/../../config.example.php')['default_tz'];
mt_same(['2027-01-10', '2027-01-17', '2027-01-10'], [$weekOf('2027-01-17 04:59:59', $zone), $weekOf('2027-01-17 05:00:00', $zone), $weekOf('2027-01-17 05:00:00', 'America/Chicago')],
    "the week turns over at Saturday midnight in the class's zone ($zone from the config; an hour later in Chicago)");
$answer = "INSERT INTO answer_events (user_id, eid, occurred_at, local_day, skill_key, subject, question_grade, correct_first, game_id, received_at)
    VALUES (?, ?, '$now', '2027-01-15', $skill, 'math', ?, 1, 'sled', '$now')";
mt_ok($try($answer, [$student, 'grade-six--eid-0', 6]) !== '' && $try($answer, [$student, 'grade-nine-eid-0', 9]) !== '' && $try($answer, [$student, 'grade-200-eid-00', 200]) !== '',
    'an answer at question grade 6, 9 or 200 is refused');
mt_ok($try("INSERT INTO daily_skill_stats (user_id, local_day, class_id, skill_key, question_grade) VALUES ($student, '2027-01-15', 0, $skill, 6)") !== ''
    && $try("INSERT INTO skill_state (user_id, skill_key, question_grade, updated_at) VALUES ($student, $skill, 9, '$now')") !== '', 'and so are totals and skill progress at such a grade');
mt_same('', $try($answer, [$student, 'grade-four-eid-0', 4]), 'an answer with no standard code goes in (two skills have none)');
$eid = $one('SELECT eid FROM answer_events WHERE user_id = ? LIMIT 1', [$student]);
mt_ok(str_contains($try($answer, [$student, $eid, 3]), 'uq_ans_eid'), 'an answer sent twice is stored once');
mt_ok($try('DELETE FROM users WHERE id = ?', [$teacher]) !== '', 'a teacher who still owns a class cannot be deleted');
$odd = $try("SELECT id FROM classes WHERE join_code = 'ÄBC123'");
mt_ok($odd === '' || str_contains($odd, '1267'), 'a class code with a letter outside ASCII: ' . ($odd === '' ? 'finds nothing' : 'error 1267, so the API must check for ASCII first (SCHEMA.md)'));
$db->rollBack();

// ---------------------------------------------------------------- coins, with two connections
echo "- coins: the ledger cannot be rewritten\n";
$config = require(getenv('SNOWDAY_CONFIG') ?: getenv('HOME') . '/.local/share/snowday-dev/' . (getenv('SNOWDAY_DEV_NAME') ?: 'default') . '/config.php');
$app = sd_pdo($config, 'app');                     // the API's own database user: rows only, no rights over tables
$kid = 900010;
$wipe = fn () => $db->exec('DELETE FROM users WHERE id BETWEEN 900000 AND 900099');      // the account path: the cascade takes the ledger rows
$wipe();
try {
    $db->exec("INSERT INTO users (id, public_id, google_sub, role, role_source, display_name, created_at) VALUES ($kid, 'coinkid00001', 'test-coin-kid', 'student', 'domain', 'Pebble Z.', '$now')");
    $earn = fn (PDO $on, int $who, int $n, string $grant, string $source = 'game_result') => [
        mt_run($on, 'wallet_earn', ['user_id' => $who, 'amount' => $n, 'amount2' => $n, 'amount3' => $n, 'amount4' => $n, 'now' => $now, 'now2' => $now]),
        mt_run($on, 'ledger_add', ['user_id' => $who, 'grant_id' => $grant, 'kind' => 'earn', 'source' => $source, 'amount' => $n, 'requested' => null, 'flags' => 0, 'ref_id' => null, 'occurred_at' => $now, 'now' => $now]),
    ];
    $spend = function (PDO $on, int $who, int $n, string $grant) use ($now): int {
        $paid = mt_run($on, 'wallet_spend', ['user_id' => $who, 'cost' => $n, 'cost2' => $n, 'cost3' => $n, 'now' => $now]);
        $paid && mt_run($on, 'ledger_add', ['user_id' => $who, 'grant_id' => $grant, 'kind' => 'spend', 'source' => 'shop', 'amount' => -$n, 'requested' => null, 'flags' => 0, 'ref_id' => 'ride:skis', 'occurred_at' => $now, 'now' => $now]);
        return $paid;
    };
    $books = fn (int $who) => [(int) $one('SELECT balance FROM wallets WHERE user_id = ?', [$who]), (int) mt_run($db, 'coin_balance_check', ['user_id' => $who])[0]['ledger_sum']];

    $earn($app, $kid, 12, 'ev:first');                    // no wallet row yet: the earn makes it
    $earn($app, $kid, 28, 'ev:second');
    mt_same([40, 40], $books($kid), 'two grants: wallet 40, ledger 40 (the first one made the wallet row)');
    $app->beginTransaction();
    $dup = mt_refused(fn () => $earn($app, $kid, 28, 'ev:second'));
    $app->rollBack();
    mt_ok(str_contains($dup, 'uq_ledger_grant') && $books($kid) === [40, 40], 'the same grant again is refused and rolled back: a retry cannot pay twice');
    $asApp = fn (string $sql) => $try($sql, [], $app);
    $replace = "REPLACE INTO wallet_ledger (user_id, grant_id, kind, source, amount, balance_after, occurred_at, created_at) VALUES ($kid, 'ev:first', 'earn', 'game_result', 9999, 9999, '$now', '$now')";
    // The same four attacks with the fold variable unset, set to 0, and set to 1: the variable alone must open nothing.
    foreach (['NULL', '0', '1'] as $set) {
        $app->exec("SET @snowday_ledger_fold = $set");
        $got = [$asApp("UPDATE wallet_ledger SET amount = 500 WHERE user_id = $kid"), $asApp("DELETE FROM wallet_ledger WHERE user_id = $kid"), $asApp($replace),
            $asApp("UPDATE wallet_ledger SET flags = flags | 16, amount = amount + 1 WHERE user_id = $kid")];
        mt_ok(count(array_filter($got, fn ($g) => str_contains($g, 'append-only'))) === 4 && $books($kid) === [40, 40],
            "fold variable $set, as the API user: UPDATE, DELETE, REPLACE and \"mark and change\" are all refused; wallet 40, ledger 40", $got);
    }
    // Marking is all the variable allows, and a marked row still cannot go while no summary row stands for it.
    $app->beginTransaction();
    $marked = $app->exec("UPDATE wallet_ledger SET flags = flags | 16 WHERE user_id = $kid");
    $got = [$asApp("DELETE FROM wallet_ledger WHERE user_id = $kid"), $asApp($replace)];
    $app->rollBack();
    mt_ok($marked === 2 && count(array_filter($got, fn ($g) => str_contains($g, 'append-only'))) === 2, 'rows marked by hand, with no summary row: DELETE and REPLACE are still refused', $got);
    $app->exec('SET @snowday_ledger_fold = NULL');
    mt_same(1, $spend($app, $kid, 26, 'buy:one'), 'a purchase of 26 is paid');
    mt_same(0, $spend($app, $kid, 26, 'buy:two'), 'a second one of 26 is not: 14 left');
    mt_same([14, 14], $books($kid), 'wallet 14, ledger 14');

    // The fold: only with the fold mark, only "earn" rows, and the sum stays.
    $fold = ['user_id' => $kid, 'month_from' => '2027-01-01 00:00:00', 'month_to' => '2027-02-01 00:00:00'];
    $app->exec('SET @snowday_ledger_fold = 1');
    mt_ok(str_contains($asApp("UPDATE wallet_ledger SET flags = flags | 16 WHERE user_id = $kid AND kind = 'spend'"), 'append-only')
        && str_contains($asApp("DELETE FROM wallet_ledger WHERE user_id = $kid AND kind = 'spend'"), 'append-only'), 'even the fold can neither mark nor delete a purchase');
    $app->beginTransaction();
    mt_run($app, 'fold_ledger_1_summary', $fold + ['month' => '2027-01', 'now' => $now]);
    $marked = mt_run($app, 'fold_ledger_2_mark', $fold);
    $gone = mt_run($app, 'fold_ledger_3_remove', $fold);
    $app->commit();
    mt_ok($marked === 2 && $gone === 2 && $books($kid) === [14, 14] && (int) $one("SELECT COUNT(*) FROM wallet_ledger WHERE user_id = $kid") === 2,
        'the fold (summary, mark, remove) replaced 2 earn rows by 1 summary row; wallet 14, ledger still 14');
    $got = [$asApp("DELETE FROM wallet_ledger WHERE user_id = $kid AND (flags & 8) <> 0"), $asApp("UPDATE wallet_ledger SET flags = flags | 16 WHERE user_id = $kid AND (flags & 8) <> 0"),
        $asApp("REPLACE INTO wallet_ledger (user_id, grant_id, kind, source, amount, balance_after, flags, occurred_at, created_at) VALUES ($kid, 'fold:2027-01:game_result', 'earn', 'game_result', 9999, 0, 8, '$now', '$now')")];
    $app->exec('SET @snowday_ledger_fold = NULL');
    mt_ok(count(array_filter($got, fn ($g) => str_contains($g, 'append-only'))) === 3 && $books($kid) === [14, 14],
        'a summary row can be neither deleted, marked nor replaced, even with the fold variable set', $got);

    echo "- coins: two connections at once\n";
    $a = mt_server_db();
    $b = mt_server_db();
    $modes = $one("SHOW VARIABLES LIKE 'innodb_snapshot_isolation'") ? ['ON', 'OFF'] : ['(this server has no such setting)'];
    foreach ($modes as $n => $mode) {
        foreach ([$a, $b] as $c) {
            $c->exec('SET SESSION innodb_lock_wait_timeout = 1');
            strlen($mode) < 4 && $c->exec("SET SESSION innodb_snapshot_isolation = $mode");
        }
        [$p, $q] = [900020 + $n, 900030 + $n];
        $db->exec("INSERT INTO users (id, public_id, google_sub, role, role_source, display_name, created_at) VALUES ($p, 'twokid00000$n', 'test-two-$n', 'student', 'domain', 'Pebble Y.', '$now'),
            ($q, 'giftkid0000$n', 'test-gift-$n', 'student', 'domain', 'Pebble X.', '$now')");
        $earn($db, $p, 40, 'ev:start');

        // Two devices buy a 26-coin item at the same moment with 40 in the wallet. Both have read "40".
        $a->beginTransaction();
        $b->beginTransaction();
        $seen = [$a->query("SELECT balance FROM wallets WHERE user_id = $p")->fetchColumn(), $b->query("SELECT balance FROM wallets WHERE user_id = $p")->fetchColumn()];
        $first = $spend($a, $p, 26, 'buy:a');
        $waited = mt_refused(fn () => $spend($b, $p, 26, 'buy:b'));          // a has not committed: b has to wait, and gives up after a second
        $a->commit();
        $second = mt_refused(function () use ($spend, $b, $p, &$paid) { $paid = $spend($b, $p, 26, 'buy:b'); });
        $second === '' ? $b->commit() : $b->rollBack();                      // "record has changed": start again, as the server would
        if ($second !== '') {
            $paid = $spend($b, $p, 26, 'buy:b');
        }
        mt_ok($seen == [40, 40] && $first === 1 && str_contains($waited, 'Lock wait') && $paid === 0 && $books($p) === [14, 14],
            "snapshot isolation $mode: both saw 40, one purchase is paid, the other waits and is then refused" . ($second === '' ? '' : ' (after "record has changed")') . '; wallet 14, ledger 14',
            [$seen, $first, $waited, $second, $paid, $books($p)]);

        // D43: two teachers each give 150 to one child in one week. Both have read "0 so far".
        $week = ['user_id' => $q, 'week_start' => '2027-01-10'];
        $give = fn (PDO $on, int $n) => mt_refused(fn () => mt_run($on, 'gift_week_add', $week + ['amount' => $n, 'amount2' => $n]));
        $a->beginTransaction();
        $b->beginTransaction();
        $seen = [mt_run($a, 'teacher_gifts_this_week', $week), mt_run($b, 'teacher_gifts_this_week', $week)];
        $first = $give($a, 150);
        $waited = $give($b, 150);
        $a->commit();
        $second = $give($b, 150);
        $b->rollBack();
        $third = $give($b, 150);                                             // a fresh try: still refused
        $rest = $give($b, 50);                                               // what is left goes through

        // D44: the child has sent 2 gifts this week and sends two more from two devices at once. Both have read "2".
        $sent = ['user_id' => $p, 'week_start' => '2027-01-10'];
        $send = fn (PDO $on) => mt_refused(fn () => mt_run($on, 'student_gift_week_add', $sent));
        $send($db);
        $send($db);
        $a->beginTransaction();
        $b->beginTransaction();
        $seenSent = [mt_run($a, 'student_gifts_this_week', $sent)[0]['given'], mt_run($b, 'student_gifts_this_week', $sent)[0]['given']];
        $sendFirst = $send($a);
        $sendWaited = $send($b);
        $a->commit();
        $sendSecond = $send($b);
        $b->rollBack();
        $sendThird = $send($b);
        mt_ok($seenSent == [2, 2] && $sendFirst === '' && str_contains($sendWaited, 'Lock wait') && $sendSecond !== '' && str_contains($sendThird, 'ck_student_gift_week_cap')
            && (int) mt_run($db, 'student_gifts_this_week', $sent)[0]['given'] === 3,
            "snapshot isolation $mode: a child's third and fourth gift at once: one is sent, the fourth is refused by the database; the week stands at 3",
            [$seenSent, $sendFirst, $sendWaited, $sendSecond, $sendThird]);
        mt_ok($seen == [[], []] && $first === '' && str_contains($waited, 'Lock wait') && $second !== '' && str_contains($third, 'ck_gift_week_totals_cap') && $rest === ''
            && (int) mt_run($db, 'teacher_gifts_this_week', $week)[0]['given'] === 200,
            "snapshot isolation $mode: two gifts of 150 at once: the second is refused by the database; 50 more is the most; the week stands at 200",
            [$seen, $first, $waited, $second, $third, $rest]);
    }
    mt_ok(str_contains(mt_refused(fn () => mt_run($db, 'gift_week_add', ['user_id' => $kid, 'week_start' => '2027-01-10', 'amount' => 201, 'amount2' => 201])), 'ck_gift_week_totals_cap'), 'one gift of 201 is refused too');
} finally {
    $wipe();
}
mt_same([0, 0, 0], [(int) $one('SELECT COUNT(*) FROM wallet_ledger WHERE user_id BETWEEN 900000 AND 900099'), (int) $one('SELECT COUNT(*) FROM gift_week_totals WHERE user_id BETWEEN 900000 AND 900099'), (int) $one('SELECT COUNT(*) FROM student_gift_week_totals WHERE user_id BETWEEN 900000 AND 900099')], 'deleting the test accounts took their ledger rows with them (the account path still works under the guard)');

// ---------------------------------------------------------------- roll-up
echo "- daily totals from answers\n";
$db->beginTransaction();
// Only the fake school as it was loaded, whatever a person or another test has added since. All of it comes back with the rollback.
$extra = ["SELECT id FROM users WHERE google_sub IS NULL OR google_sub NOT REGEXP '^seed-(owner|teacher-[123]|student-[0-9]{3})$'",
    "SELECT id FROM classes WHERE owner_user_id NOT IN (SELECT id FROM users WHERE google_sub REGEXP '^seed-teacher-[123]$') OR id > 6"];
[$people, $rooms] = array_map(fn ($sql) => implode(',', $col($sql)) ?: '0', $extra);
foreach (['answer_events', 'game_sessions', 'daily_skill_stats', 'daily_student_stats', 'daily_game_stats'] as $t) {
    $db->exec("DELETE FROM $t WHERE user_id IN ($people) OR class_id IN ($rooms)" . (str_starts_with($t, 'daily') ? ' OR 1 = 1' : ''));
}
$db->exec("DELETE FROM classes WHERE id IN ($rooms)");
$db->exec("DELETE FROM users WHERE id IN ($people)");
foreach (['answer_details', 'sessions', 'role_preassignments', 'audit_log', 'data_requests', 'student_live', 'skill_state', 'player_profiles', 'inventory', 'achievements_unlocked', 'game_stats', 'student_skill_rules',
    'class_skill_rules', 'student_settings', 'gifts', 'gift_week_totals', 'student_gift_week_totals', 'class_invites', 'teacher_alerts', 'level_suggestions'] as $t) {
    $db->exec("DELETE FROM $t");
}
$inside = (int) $one('SELECT COUNT(*) FROM classes');
$days = $col('SELECT DISTINCT local_day FROM answer_events ORDER BY 1');
foreach ($db->query('SELECT DISTINCT class_id, local_day AS day FROM answer_events')->fetchAll() as $classDay) {
    mt_run($db, 'rollup_clear_class_day', $classDay + ['raw_kept_from' => $days[0]]);
    mt_run($db, 'rollup_build_class_day', $classDay + ['raw_kept_from' => $days[0]]);
}
[$answers, $right] = array_map('intval', $db->query('SELECT COUNT(*), SUM(correct_first) FROM answer_events')->fetch(PDO::FETCH_NUM));
mt_same([$answers, $right], array_map('intval', $db->query('SELECT SUM(total), SUM(right_first) FROM daily_skill_stats')->fetch(PDO::FETCH_NUM)),
    count($days) . " days rebuilt: $answers answers, $right right first try, the same in the totals");
$moveDay = $one('SELECT MIN(local_day) FROM answer_events WHERE user_id = ? AND question_grade = 4', [$moved]);
$rows = $db->query("SELECT question_grade, SUM(total) AS n FROM daily_skill_stats WHERE user_id = $moved AND local_day = '$moveDay' GROUP BY question_grade ORDER BY 1")->fetchAll(PDO::FETCH_KEY_PAIR);
$raw = $db->query("SELECT question_grade, COUNT(*) AS n FROM answer_events WHERE user_id = $moved AND local_day = '$moveDay' GROUP BY question_grade ORDER BY 1")->fetchAll(PDO::FETCH_KEY_PAIR);
mt_ok(array_keys($rows) == [3, 4] && $rows == $raw, "the child moved from grade 3 to 4 at midday on $moveDay: separate totals for each grade", $rows);
$two = "INSERT INTO daily_skill_stats (user_id, local_day, class_id, skill_key, question_grade, total) VALUES ($moved, '2027-02-01', $class, $skill, ?, 1)";
mt_ok($try($two, [3]) === '' && $try($two, [4]) === '' && $try($two, [4]) !== '', 'one skill, one day, two grades: two rows, and a third is refused');
mt_same(0, (int) $one("SELECT COUNT(*) FROM answer_events a LEFT JOIN skill_standards s ON s.skill_key = a.skill_key AND s.question_grade = a.question_grade AND s.standards_version = 'IN-2023'
    WHERE s.skill_key IS NULL OR NOT (a.standard_code <=> s.standard_code)"), "every seeded answer carries the code of its skill at its QUESTION grade (L-04)");

// A day whose raw answers are gone (older than 90 days) must survive a rebuild.
$old = ['class_id' => $class, 'day' => $days[0]];
$kept = (int) $one("SELECT SUM(total) FROM daily_skill_stats WHERE class_id = $class AND local_day = '{$days[0]}'");
$db->exec("DELETE FROM answer_events WHERE class_id = $class AND local_day = '{$days[0]}'");
$cleared = mt_run($db, 'rollup_clear_class_day', $old + ['raw_kept_from' => $days[1]]);
mt_run($db, 'rollup_build_class_day', $old + ['raw_kept_from' => $days[1]]);
mt_ok($kept > 0 && $cleared === 0 && $kept === (int) $one("SELECT SUM(total) FROM daily_skill_stats WHERE class_id = $class AND local_day = '{$days[0]}'"),
    "a rebuild of a day whose raw answers are already purged changes nothing: its $kept counted answers stay");

// The per-answer write must give what the rebuild gives.
$before = $db->query("SELECT * FROM daily_skill_stats WHERE class_id = $class AND local_day = '$today' ORDER BY user_id, skill_key, question_grade, level")->fetchAll();
$db->exec("DELETE FROM daily_skill_stats WHERE class_id = $class AND local_day = '$today'");
foreach ($db->query("SELECT * FROM answer_events WHERE class_id = $class AND local_day = '$today'")->fetchAll() as $r) {
    if ($r['no_answer'] || in_array($r['ctx'], ['lesson', 'placement'], true) || ($r['flags'] & 1)) {
        continue;
    }
    $n = (int) !$r['rushed'];
    $add = ['total' => $n, 'right_first' => $n * $r['correct_first'], 'got_there' => $n * ($r['final_correct'] ?? $r['correct_first']), 'rapid_count' => (int) $r['rushed'],
        'attempts_sum' => $n * $r['attempts'], 'ms_sum' => $n * (int) $r['response_ms'], 'ms_count' => $n * (int) ($r['response_ms'] !== null),
        'hints_sum' => $n * $r['hints_used'], 'help_count' => $n * (int) ($r['hints_used'] > 0), 'wb_count' => $n * $r['whiteboard']];
    $again = array_combine(array_map(fn ($k) => $k . '2', array_keys($add)), $add);
    mt_run($db, 'rollup_add_answer', array_intersect_key($r, array_flip(['user_id', 'local_day', 'class_id', 'skill_key', 'question_grade', 'level'])) + $add + $again);
}
mt_ok($before == $db->query("SELECT * FROM daily_skill_stats WHERE class_id = $class AND local_day = '$today' ORDER BY user_id, skill_key, question_grade, level")->fetchAll(),
    'writing one answer at a time gives the same ' . count($before) . ' rows as the rebuild');

// ---------------------------------------------------------------- data for the plans and the delete paths (still inside the transaction)
$db->exec('UPDATE wallets SET balance = 40, lifetime_earned = 40, rev = 4');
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
// P-09 (migration 0002): what the sync keeps beside the events themselves.
$db->exec("INSERT INTO sync_events (user_id, eid, result, received_at) SELECT user_id, eid, 'ok', '$now' FROM answer_events WHERE user_id = $student");
$db->exec("INSERT INTO sync_flags (user_id, eid, kind, reasons, enforced, amount, occurred_at, received_at) VALUES ($student, UNHEX(REPEAT('ab', 16)), 'coins', 'over_event_max', 0, 500, '$now', '$now')");
$db->exec("INSERT INTO once_claims (user_id, claim_key, local_day, forever, eid, claimed_at) VALUES ($student, 'c:*:ach:first_coin', '$today', 1, UNHEX(REPEAT('ab', 16)), '$now')");
$db->exec("INSERT INTO sync_days (user_id, day, events, bytes, coins) VALUES ($student, '$today', 12, 900, 30)");
$db->exec("INSERT INTO level_suggestions (class_id, user_id, subject, direction, from_grade, to_grade, evidence, created_at) VALUES ($class, $student, 'math', 'up', 3, 4, '{}', '$now')");
$db->exec("INSERT INTO student_skill_rules (class_id, user_id, skill_key, rule, updated_by, updated_at) VALUES ($class, $student, $skill, 'focus', $teacher, '$now')");
$db->exec("INSERT INTO class_skill_rules (class_id, skill_key, rule, updated_by, updated_at) VALUES ($class, $skill, 'focus', $teacher, '$now')");
$db->exec("INSERT INTO class_pictures (class_id, pin_length, updated_at) VALUES ($class, 4, '$now')");
$db->exec("INSERT INTO family_classes (class_id, made_at) VALUES ($class, '$now')");
// 0013: the school, the opened home, the badge, and two accounts of one child. Student 2 is the one that was put away.
$db->exec("INSERT INTO schools (id, name, created_by, created_at) VALUES (900001, 'Mt School', $teacher, '$now')");
$db->exec("INSERT INTO school_people (user_id, school_id, set_by, set_at) VALUES ($student, 900001, $teacher, '$now')");
$db->exec("INSERT INTO roster_badges (user_id, badge) VALUES ($student, 7)");
$db->exec("INSERT INTO student_merges (gone_user_id, user_id, class_id, moved, old_name, merged_by, merged_at) SELECT MAX(id), $student, $class, 'google', 'Pebble W.', $teacher, '$now' FROM users WHERE role = 'student' AND id <> $student");
$db->exec("INSERT INTO google_links (user_id, public_id, state, started, google_account, asked_at, expires_at, approved_by, approved_at) VALUES ($student, 'linktest0001', 'linked', 'child', 'student', '$now', '$now', $teacher, '$now')");
$db->exec("INSERT INTO student_settings (class_id, user_id, q_grade_ela, updated_by, updated_at) VALUES ($class, $student, 2, $teacher, '$now')");
$db->exec("INSERT INTO gifts (id, class_id, from_user_id, target, amount, reason_code, recipients, created_at) VALUES (900001, $class, $teacher, 'class', 10, 'kindness', 25, '$now')");
$db->exec("INSERT INTO gift_recipients (gift_id, user_id, week_start, amount) SELECT 900001, user_id, '2027-01-10', 10 FROM enrollments WHERE class_id = $class");
$db->exec("INSERT INTO gift_week_totals (user_id, week_start, given) SELECT user_id, '2027-01-10', 10 FROM enrollments WHERE class_id = $class");
$db->exec("INSERT INTO student_gift_week_totals (user_id, week_start, given) VALUES ($student, '2027-01-10', 2)");
$db->exec("INSERT INTO class_invites (class_id, email_hmac, staff_role, token_hash, invited_by, created_at, expires_at) VALUES ($class, UNHEX(SHA2('a', 256)), 'viewer', UNHEX(SHA2('b', 256)), $teacher, '$now', '$now')");
// 0014: neighborhoods, houses, and porch stickers (delete rules: CASCADE).
$db->exec("INSERT INTO neighborhoods (id, class_id, seq, layout_idx, name_key, tree_lights, tree_goal, created_at) VALUES (900001, $class, 1, 1, 'street_1', 0, 20, '$now')");
$db->exec("INSERT INTO houses (id, neighborhood_id, lot_no, user_id, tier, updated_at) VALUES (900001, 900001, 1, $student, 0, '$now')");
$db->exec("INSERT INTO house_stickers (house_id, giver_user_id, sticker, local_day, created_at) VALUES (900001, $student, 'snowflake', '$today', '$now')");
$db->exec("INSERT INTO audit_log (actor_id, actor_role, action, class_id, target_type, target_id, created_at) VALUES ($teacher, 'teacher', 'student.override', $class, 'user', $student, '$now')");
// The owner pre-set a role for this child's address after the account existed: the same fingerprint in two places.
$db->exec("UPDATE users SET email_hmac = UNHEX(SHA2('kid-one', 256)), email_domain = 'school.example' WHERE id = $student");
$db->exec("INSERT INTO role_preassignments (email_hmac, email_hint, role, created_at, expires_at) VALUES (UNHEX(SHA2('kid-one', 256)), '@school.example', 'student', '$now', '$now')");
// Four picture-password children: one only ever in this class; one who MOVED to another class and is active there;
// one who came from another class; one who is here and has only ASKED to join another class.
foreach ([[900001, 'left', null], [900002, 'left', 'active'], [900003, 'active', 'left'], [900004, 'active', 'pending']] as [$r, $here, $there]) {
    $db->exec("INSERT INTO users (id, public_id, auth_type, role, role_source, display_name, created_at) VALUES ($r, 'rosterkid" . ($r - 900000 + 100) . "', 'roster', 'student', 'roster', 'Pebble W.', '$now')");
    $db->exec("INSERT INTO roster_credentials (user_id, pin_pictures, rotated_at) VALUES ($r, '3-11-7', '$now')");
    $db->exec("INSERT INTO wallets (user_id, balance, updated_at) VALUES ($r, 7, '$now')");
    $db->exec("INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES ($class, $r, '$here', '$now')");
    $there && $db->exec("INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES ($other, $r, '$there', '$now')");
}

// ---------------------------------------------------------------- plans
// Date ranges are one school week. Over every day of this six-class school the optimiser rightly prefers to read the
// whole small table for a class report; with more classes the same range is a thin slice and the index wins.
echo "- query plans: no query reads a whole table of events, totals, coins or accounts\n";
$cards = fn (int $c) => array_values(array_filter(array_column(mt_run($db, 'login_cards_for_class', ['class_id' => $c]), 'public_id'), fn ($p) => str_starts_with($p, 'rosterkid')));
mt_same([['rosterkid103', 'rosterkid104'], ['rosterkid102']], [$cards($class), $cards($other)],
    "login cards: this class shows its two children who are here now, not the one who left nor the one who moved; the moved child's card is in the new class only");
$values = ['sub' => 'seed-student-042', 'local_day' => $today, 'local_day2' => $today, 'token_hash' => hash('sha256', "t$student", true), 'user_id' => $student, 'class_id' => $class, 'class_id2' => $class, 'today' => $today,
    'day' => $today, 'day_from' => $days[count($days) - 6], 'day_to' => $today, 'raw_kept_from' => $days[0], 'source' => 'game_result', 'since' => "$today 00:00:00",
    'week_start' => '2027-01-10', 'cutoff' => $days[3], 'now' => $now, 'cost' => 5, 'cost2' => 5, 'cost3' => 5, 'amount' => 5, 'amount2' => 5,
    'grant_id' => 'ev:plan', 'kind' => 'earn', 'requested' => null, 'flags' => 0, 'ref_id' => null, 'occurred_at' => $now,
    'month' => '2027-01', 'month_from' => '2027-01-01 00:00:00', 'month_to' => '2027-02-01 00:00:00'];
$big = ['answer_events', 'answer_details', 'daily_skill_stats', 'daily_student_stats', 'daily_game_stats', 'game_sessions', 'wallet_ledger', 'wallets', 'users', 'sessions', 'skill_state', 'student_live', 'enrollments', 'gift_week_totals'];
$plans = '';
foreach ($queries as $name => $q) {
    if (str_starts_with($name, 'delete_') || preg_match('/^INSERT INTO \w+\s*\([^)]*\)\s*VALUES/', $q['sql'])) {
        continue;                                   // the delete paths run for real below; a plain INSERT is one primary-key write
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
$traces = function (string $kind, int $id) use ($columns, $one): array {
    $found = [];
    foreach ($kind === 'user' ? ['%user%', '%\\_by', 'actor_id', 'target_id'] : ['class\\_id', 'owner\\_class'] as $pattern) {
        foreach ($columns($pattern) as $c) {
            [$t, $name] = explode('.', $c);
            ($n = (int) $one("SELECT COUNT(*) FROM `$t` WHERE `$name` = ?", [$id])) && $found[$c] = $n;
        }
    }
    ksort($found);
    return $found;
};

echo "- deleting one student\n";
// Every column that ties a row to a student must have had a row, or the test proves nothing about it.
$staffOnly = ['class_staff.user_id', 'class_invites.invited_by', 'teacher_code_redemptions.user_id', 'auto_approvals.user_id', 'roster_credentials.user_id', 'staff_tour.user_id', 'home_openings.user_id', 'student_merges.gone_user_id'];
$tied = array_values(array_diff(array_keys(array_filter($fk, fn ($rule) => $rule === 'users CASCADE')), $staffOnly));
// Lines that other test scripts left about these two would be counted as ours. Undone with the rest at the end.
$db->exec("DELETE FROM audit_log WHERE created_at <> '$now' AND ($student IN (actor_id, target_id) OR class_id = $class)");
$had = $traces('user', $student);
mt_same([], array_values(array_diff($tied, array_keys($had))), 'before: the student has rows in all ' . count($tied) . ' columns tied to a student (' . array_sum($had) . ' rows)');
$db->exec('SAVEPOINT before_student');
mt_same([1, 1], [mt_run($db, 'delete_student_1_preassignment', ['user_id' => $student]), mt_run($db, 'delete_student_2_account', ['user_id' => $student])], 'two statements: the pre-set role, then the account');
mt_same(['audit_log.target_id' => 1], $traces('user', $student), 'after: only the audit entry still holds the number');
mt_same([0, 0], [(int) $one("SELECT COUNT(*) FROM role_preassignments WHERE email_hmac = UNHEX(SHA2('kid-one', 256))"), (int) $one("SELECT COUNT(*) FROM users WHERE email_hmac = UNHEX(SHA2('kid-one', 256))")],
    "the fingerprint of the child's email is nowhere, the pre-set role included (D32)");
mt_same(0, (int) $one("SELECT COUNT(*) FROM answer_details d LEFT JOIN answer_events a ON a.id = d.answer_id WHERE a.id IS NULL"), 'the question texts went with the answers');
mt_same(0, mt_run($db, 'delete_student_2_account', ['user_id' => $teacher]), 'the same statement never deletes a teacher');
$db->exec('ROLLBACK TO SAVEPOINT before_student');

echo "- deleting one class\n";
$classColumns = array_values(array_diff(array_merge($columns('class\\_id'), ['class_staff.owner_class']), ['audit_log.class_id']));
$had = $traces('class', $class);
mt_same([], array_values(array_diff($classColumns, array_keys($had))), 'before: the class has rows in all ' . count($classColumns) . ' columns that hold a class (' . array_sum($had) . ' rows)');
mt_ok(str_contains($try('DELETE FROM classes WHERE id = ?', [$class]), 'delete_class steps'), 'a bare DELETE FROM classes is refused while answers or totals are left');
$kids = $col("SELECT user_id FROM enrollments WHERE class_id = $class AND user_id < 900000");
$deleteClass = function (int $which) use ($db, $queries): string {
    $said = '';
    foreach (array_keys($queries) as $step) {
        if (!str_starts_with($step, 'delete_class_')) {
            continue;
        }
        $deleted = 0;
        do {
            $deleted += $n = mt_run($db, $step, str_contains($queries[$step]['sql'], ':class_id2') ? ['class_id' => $which, 'class_id2' => $which] : ['class_id' => $which]);
        } while ($n === 5000);
        $said .= "      $step: $deleted\n";
    }
    return $said;
};
echo $deleteClass($class);
mt_same(['audit_log.class_id' => 1], $traces('class', $class), 'after: only the audit entry still holds the number');
mt_same([null, 7, 7], [$one('SELECT 1 FROM users WHERE id = 900001'), (int) $one('SELECT balance FROM wallets WHERE user_id = 900002'), (int) $one('SELECT balance FROM wallets WHERE user_id = 900003')],
    'the picture-password child of this class only is gone; the one who MOVED to another class and the one who came from one keep account and coins');
mt_same([null, null, 0], [$one('SELECT 1 FROM users WHERE id = 900004'), $one('SELECT 1 FROM roster_credentials WHERE user_id = 900004'), (int) $one('SELECT COUNT(*) FROM enrollments WHERE user_id = 900004')],
    'the child who had only ASKED to join another class is gone too: account, pictures and the pending request');
$in = implode(',', $kids);
mt_same([count($kids), count($kids), count($kids)], [(int) $one("SELECT COUNT(*) FROM users WHERE id IN ($in)"), (int) $one("SELECT COUNT(*) FROM wallets WHERE user_id IN ($in)"),
    (int) $one("SELECT COUNT(DISTINCT user_id) FROM skill_state WHERE user_id IN ($in)")], 'the ' . count($kids) . ' Google students keep their account, coins and skill progress');
mt_ok((int) $one("SELECT COUNT(*) FROM wallet_ledger WHERE user_id IN ($in)") > 0 && (int) $one("SELECT COUNT(*) FROM answer_events WHERE user_id IN ($in)") === 0,
    'their coin history stays, their answers in that class are gone');
$deleteClass($other);
mt_same([null, null, -2], [$one('SELECT 1 FROM users WHERE id = 900002'), $one('SELECT 1 FROM users WHERE id = 900003'), (int) $one('SELECT COUNT(*) FROM classes') - $inside],
    'deleting their last class takes those two accounts as well; no third class is touched');
$db->rollBack();
mt_same($was, $counts(), 'everything this test wrote is undone');
mt_same(0, (int) $one("SELECT COUNT(*) FROM users WHERE id >= 900000"), 'and no test account is left');

// ---------------------------------------------------------------- tables that come later
echo "- the tables SCHEMA.md plans for later packages are valid SQL\n";
$later = mt_doc_sql('Tables for later packages');
preg_match_all('/^CREATE TABLE (\w+)/m', $later, $m);
$wrong = '';
$already = array_values(array_intersect($m[1], $have));       // never create over, and so never drop, a table that is real
try {
    foreach ($already ? [] : array_filter(array_map('trim', explode(';', preg_replace('/--[^\n]*/', '', $later)))) as $statement) {
        $db->exec($statement);
    }
} catch (PDOException $e) {
    $wrong = $e->getMessage();
} finally {
    $db->exec('SET FOREIGN_KEY_CHECKS = 0');
    foreach ($already ? [] : array_reverse($m[1]) as $t) {
        $db->exec("DROP TABLE IF EXISTS `$t`");
    }
    $db->exec('SET FOREIGN_KEY_CHECKS = 1');
}
mt_same('', $wrong, count($m[1]) . ' planned tables create against the real ones, then are dropped again');
mt_same([], $already, 'none of them is already made by a migration');

mt_finish();

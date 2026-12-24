<?php
/* The nightly job: every step removes what is due and nothing that is one day too young; twice gives the same state; a step that breaks
   does not stop the others. Also load_skills.php and lock_account.php. The clock is moved with --now=, only possible on a local copy.
   Usage: SNOWDAY_DEV_NAME=<name> php server/tests/gate/nightly_test.php */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

use SnowDay\Bin\{ChildData, Deletions, Nightly};

$d = new Desk();
putenv('SD_BY_HAND=1');          // runs by hand, but for the one below that shows the difference
$now = time();
$ago = fn (float $days): string => gmdate('Y-m-d H:i:s', $now - (int) ($days * 86400));
$day = fn (int $days): string => (new DateTimeImmutable("@$now"))->setTimezone(new DateTimeZone('America/Indiana/Indianapolis'))->modify("-$days days")->format('Y-m-d');
$there = fn (string $table, int $n): bool => (bool) $d->value("SELECT COUNT(*) FROM $table WHERE id = ?", [MARK + $n]);
$skill = (int) $d->value('SELECT MIN(skill_key) FROM skills');
// Something to break one step with, and what it found. The seeded school is young, so nothing of it is due.
$at = fn (int $t, string ...$more): array => $d->script('nightly.php', '--now=' . gmdate('Y-m-d\TH:i:s', $t), '--db-now=same', '--up=hidden', ...$more);
$run = fn (string ...$args): array => $at($now, ...$args);
/** Every table as text, without the notes of the job itself. */
$state = function () use ($d): string {
    $out = [];
    foreach ($d->pdo->query("SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE()")->fetchAll(PDO::FETCH_COLUMN) as $t) {
        $rows = $d->pdo->query("SELECT * FROM $t" . ($t === 'app_kv' ? " WHERE k NOT LIKE 'nightly.%' AND k NOT LIKE 'cron.%' AND k NOT LIKE 'sync.%'" : ''))->fetchAll();
        $out[$t] = hash('sha256', serialize($rows));
    }
    return json_encode($out);
};

echo "- what is due, and what is a day too young\n";
$teacher = $d->user(1, 'teacher');
$d->insert('app_kv', ['k' => 'flag.student_signup', 'v' => 'pilot', 'updated_at' => $ago(400)]);

// Sessions: [number of account, kind, ended how, days ago]
$session = function (string $key, ?int $user, string $kind, array $times) use ($d, $ago): void {
    $d->insert('sessions', $times + ['token_hash' => hash('sha256', $key, true), 'user_id' => $user, 'kind' => $kind, 'csrf_secret' => random_bytes(16), 'ip_hmac' => random_bytes(8), 'created_at' => $ago(9),
        'last_seen_at' => $ago(9), 'idle_expires_at' => $ago(-1), 'abs_expires_at' => $ago(-1)]);
};
$hasSession = fn (string $key): bool => (bool) $d->value('SELECT COUNT(*) FROM sessions WHERE token_hash = ?', [hash('sha256', $key, true)]);
$session('live', $teacher, 'staff', []);
$session('ended 6', $teacher, 'staff', ['abs_expires_at' => $ago(6), 'idle_expires_at' => $ago(6)]);
$session('ended 8', $teacher, 'staff', ['abs_expires_at' => $ago(8), 'idle_expires_at' => $ago(8)]);
$session('out 8', $teacher, 'staff', ['revoked_at' => $ago(8)]);
$session('pre old', null, 'pre', ['abs_expires_at' => $ago(0.01), 'idle_expires_at' => $ago(0.01), 'pre_claims' => '{"name":"x"}']);
$session('pre new', null, 'pre', ['pre_claims' => '{}']);
$session('network 31', $teacher, 'staff', ['created_at' => $ago(31)]);

// Adults who wait.
$d->user(10, 'teacher', ['approval' => 'pending', 'created_at' => $ago(31)]);
$d->user(11, 'teacher', ['approval' => 'pending', 'created_at' => $ago(29)]);
$d->insert('role_preassignments', ['id' => MARK + 12, 'email_hmac' => random_bytes(32), 'email_hint' => 'x', 'role' => 'teacher', 'created_at' => $ago(91), 'expires_at' => $ago(1)]);

// Children without a class.
$d->user(20, 'student', ['last_active_day' => $day(91), 'last_login_at' => $ago(91), 'created_at' => $ago(200)]);
$d->user(21, 'student', ['last_active_day' => $day(89), 'last_login_at' => $ago(89), 'created_at' => $ago(200)]);
$d->user(22, 'student', ['needs_code' => 1, 'created_at' => $ago(31)]);
$d->user(23, 'student', ['needs_code' => 1, 'created_at' => $ago(29)]);
$d->user(24, 'student', ['last_active_day' => $day(200), 'last_login_at' => $ago(200), 'created_at' => $ago(200)]);       // in a class: idle does not matter
$d->user(25, 'student', ['last_active_day' => $day(200), 'last_login_at' => $ago(200), 'created_at' => $ago(200)]);       // the class can still come back
$d->user(26, 'student', ['status' => 'deleted', 'deleted_at' => $ago(31)]);
$d->user(27, 'teacher', ['status' => 'deleted', 'deleted_at' => $ago(29)]);
$d->user(28, 'student', ['last_active_day' => null, 'last_login_at' => null, 'created_at' => $ago(95)]);
$d->user(29, 'student', ['needs_code' => 1, 'role_source' => 'owner', 'created_at' => $ago(300)]);                        // was an adult until today

// Classes.
$school = (int) gmdate('Y', $now) - ((int) gmdate('n', $now) < 8 ? 1 : 0);
$live = $d->class(30, $teacher, ['school_year' => $school, 'join_code' => 'DDDCCF']);
$over = $d->class(31, $teacher, ['school_year' => $school - 1, 'join_code' => 'DDDCCH']);
$kept = $d->class(32, $teacher, ['school_year' => $school - 1, 'keep_next_year' => 1]);
$past = $d->class(33, $teacher, ['status' => 'archived', 'archived_at' => $ago(32), 'purge_after' => $day(1)]);
$last = $d->class(34, $teacher, ['status' => 'archived', 'archived_at' => $ago(30), 'purge_after' => $day(0)]);
$half = $d->class(35, $teacher, ['status' => 'deleted', 'purge_after' => $day(5)]);
$d->enroll($live, MARK + 24);
$d->enroll($last, MARK + 25, 'left', ['end_reason' => 'class_archived', 'ended_at' => $ago(30)]);
$d->user(36);
$d->enroll($over, MARK + 36);
$d->insert('student_settings', ['class_id' => $over, 'user_id' => MARK + 36, 'q_grade_math' => 5, 'updated_at' => $ago(5)]);
$d->user(37);
$d->enroll($past, MARK + 37, 'left', ['end_reason' => 'class_archived', 'ended_at' => $ago(32)]);
$d->plant('answer_events', MARK + 37, 'x', 'x', ['class_id' => $past, 'skill_key' => $skill]);
$d->plant('daily_skill_stats', MARK + 37, 'x', 'x', ['class_id' => $half, 'skill_key' => $skill]);

// Requests to join: 15 and 13 days old, and one of a former member.
$d->user(40);
$d->enroll($live, MARK + 40, 'pending', ['joined_at' => $ago(15)]);
$d->user(41);
$d->enroll($live, MARK + 41, 'pending', ['joined_at' => $ago(13)]);
$d->user(42);
$d->enroll($live, MARK + 42, 'pending', ['joined_at' => $ago(15), 'ended_at' => $ago(40), 'end_reason' => 'moved']);

// Answers, games, totals.
$kid = MARK + 24;
foreach ([89, 90, 91] as $n) {
    $d->plant('answer_events', $kid, 'x', 'x', ['class_id' => $live, 'skill_key' => $skill, 'local_day' => $day($n), 'item_id' => "gate-$n"]);
}
$d->insert('answer_details', ['answer_id' => $d->value("SELECT id FROM answer_events WHERE item_id = 'gate-91'"), 'question_text' => 'gate']);
foreach ([179, 181] as $n) {
    $d->plant('game_sessions', $kid, 'x', 'x', ['class_id' => $live, 'local_day' => $day($n), 'game_id' => "gate$n"]);
}
$cut = (int) substr($day(30), 0, 4) - (substr($day(30), 5) > '07-31' ? 0 : 1);
foreach (["$cut-07-31", "$cut-08-01"] as $of) {
    $d->plant('daily_student_stats', $kid, 'x', 'x', ['class_id' => 0, 'local_day' => $of]);
    $d->plant('daily_student_stats', $kid, 'x', 'x', ['class_id' => $live, 'local_day' => $of]);
}

// Agreements of parents (PLAT-80): a player whose deletion was begun, one whose child is gone, one on its last day and one after it.
$d->user(80, 'student', ['status' => 'deleted', 'deleted_at' => $ago(1)]);
foreach ([80 => [$ago(1), null], 81 => [null, null], 82 => [null, gmdate('Y-m-d', $now)], 83 => [null, gmdate('Y-m-d', $now - 86400)], 24 => [null, null]] as $n => [$back, $keep]) {
    $d->insert('parent_agreements', ['parent_no' => $teacher, 'child_no' => MARK + $n, 'policy_version' => 2, 'made_player' => 0, 'agreed_at' => $ago(9), 'withdrawn_at' => $back, 'keep_until' => $keep]);
}

// Reports, small state, counters, the record.
foreach ([50 => 31, 51 => 29] as $n => $days) {
    $d->insert('client_errors', ['id' => MARK + $n, 'build' => 'gate', 'sig' => random_bytes(8), 'message' => 'x', 'first_at' => $ago(60), 'last_at' => $ago($days)]);
}
foreach (['move.1' => 700, 'move.2' => 300, 'nonce.a' => 700, 'nonce.b' => 300, 'google.certs' => 90000] as $k => $s) {
    $d->insert('app_kv', ['k' => $k, 'v' => 'x', 'updated_at' => gmdate('Y-m-d H:i:s', $now - $s)]);
}
$d->insert('rate_limits', ['bucket' => 'desk:old', 'window_start' => $now - 86401]);
$d->insert('rate_limits', ['bucket' => 'desk:new', 'window_start' => $now - 86000]);
foreach (['gate.old' => 732, 'gate.young' => 700, 'gate.month' => 31, 'gate.now' => 29] as $action => $days) {
    $d->insert('audit_log', ['actor_role' => 'system', 'action' => $action, 'ip_hmac' => random_bytes(8), 'created_at' => $ago($days)]);
}
foreach (['exports/old.json' => 31, 'exports/new.json' => 29, 'before-restore/old.sql.gz' => 8, 'before-restore/new.sql.gz' => 6] as $file => $days) {
    is_dir(dirname("$d->folder/$file")) || mkdir(dirname("$d->folder/$file"), 0700);
    touch("$d->folder/$file", $now - $days * 86400);
}
Deletions::note('student', 1, 'x', 'x', $now - 4000 * 86400);
Deletions::note('student', 2, 'x', 'x', $now - 99 * 86400);

$before = $state();
[$code, $text] = $run('--dry-run');
ok($code === 0 && $state() === $before && str_contains($text, 'Nothing was done'), '--dry-run changes nothing', $text);
$numbers = fn (string $text): array => array_values(array_filter(array_map(fn ($l) => preg_replace(['/\s+/', '/, left alone \d+/'], [' ', ''], $l), explode("\n", $text)), fn ($l) => str_starts_with($l, 'ok') && !str_starts_with($l, 'ok seen events')));      // the sync counts by its own clock
$promised = $numbers($text);
[$code, $text] = $run();
ok($code === 0, 'the job ends well', $text);
same($promised, $numbers($text), 'and did exactly what the dry run had counted');
$after = $state();

same([true, true, false, false, false, true], array_map($hasSession, ['live', 'ended 6', 'ended 8', 'out 8', 'pre old', 'pre new']), 'sessions: 7 days after their end; the half signed in at once');
same([false, true, false], [$there('users', 10), $there('users', 11), $there('role_preassignments', 12)], 'waiting adults after 30 days, presets that ran out');
same(['left' => 0, 'pending' => 1], ['left' => (int) $d->value('SELECT COUNT(*) FROM enrollments WHERE user_id = ?', [MARK + 40]), 'pending' => (int) $d->value('SELECT COUNT(*) FROM enrollments WHERE user_id = ?', [MARK + 41])], 'requests after 14 days');
same('left', $d->value('SELECT status FROM enrollments WHERE user_id = ?', [MARK + 42]), 'a former member whose request ran out is a former member again');
same([20 => false, 21 => true, 22 => false, 23 => true, 24 => true, 25 => true, 26 => false, 27 => true, 28 => false, 29 => true],
    array_combine(range(20, 29), array_map(fn ($n) => $there('users', $n), range(20, 29))), 'accounts: 90 days unused without a class, 30 without a code, 30 closed; not one in a class, nor one whose class can come back');
$c = fn (int $id) => $d->db->one('SELECT status, join_code, school_year, keep_next_year, purge_after FROM classes WHERE id = ?', [$id]);
same(['active', 'archived', 'active', null, 'archived', null], [$c($live)['status'], $c($over)['status'], $c($kept)['status'], $c($past)['status'] ?? null, $c($last)['status'], $c($half)['status'] ?? null],
    'classes: last year\'s is archived, a kept one goes on, 30 days past is gone, on its last day it is still there, a half deleted one is finished');
same([$school, 0], [$c($kept)['school_year'], $c($kept)['keep_next_year']], 'a kept class starts its new year, and the question is open again');
$sent = json_decode((string) $d->value("SELECT details FROM audit_log WHERE action = 'class.archived' AND class_id = ?", [$over]), true);
same([[MARK + 36], 'left', 5], [$sent['sent_out'] ?? null, $d->value('SELECT status FROM enrollments WHERE user_id = ?', [MARK + 36]), $d->value('SELECT frozen_q_math FROM users WHERE id = ?', [MARK + 36])],
    'archived by the job: the record has "sent_out", the child is out and keeps the grades');
$keep = Nightly::keepAgreement($now);
same([false, [MARK + 24 => null, MARK + 80 => $keep, MARK + 81 => $keep, MARK + 82 => gmdate('Y-m-d', $now)]], [$there('users', 80), $d->pdo->query('SELECT child_no, keep_until FROM parent_agreements WHERE child_no BETWEEN ' . MARK . ' AND ' . MARK_END . ' ORDER BY child_no')->fetchAll(PDO::FETCH_KEY_PAIR)],
    'agreements: a deletion that was begun is finished, an agreement without its child gets two more years, one past its day goes, the others stay');
same(['gate-89', 'gate-90'], $d->pdo->query("SELECT item_id FROM answer_events WHERE item_id LIKE 'gate-%' ORDER BY item_id")->fetchAll(PDO::FETCH_COLUMN), 'answers after 90 days');
same(0, (int) $d->value("SELECT COUNT(*) FROM answer_details WHERE question_text = 'gate'"), 'with the text of the question');
same(['gate179'], $d->pdo->query("SELECT game_id FROM game_sessions WHERE game_id LIKE 'gate%'")->fetchAll(PDO::FETCH_COLUMN), 'games after 180 days');
same([1, 2], [(int) $d->value("SELECT COUNT(*) FROM daily_student_stats WHERE user_id = $kid AND class_id = 0"), (int) $d->value("SELECT COUNT(*) FROM daily_student_stats WHERE user_id = $kid AND class_id = $live")], 'totals without a class: last year\'s; those of a class stay with the class');
same([false, true], [$there('client_errors', 50), $there('client_errors', 51)], 'crash reports after 30 days');
same(['flag.student_signup', 'google.certs', 'move.2', 'nonce.b'], $d->pdo->query("SELECT k FROM app_kv WHERE k NOT LIKE 'cron.%' AND k NOT LIKE 'nightly.%' AND k NOT LIKE 'sync.%' ORDER BY k")->fetchAll(PDO::FETCH_COLUMN), 'open questions and nonces after 10 minutes, nothing else in app_kv');
same(['desk:new'], $d->pdo->query("SELECT bucket FROM rate_limits WHERE bucket LIKE 'desk:%'")->fetchAll(PDO::FETCH_COLUMN), 'counters after a day');
same(['gate.month' => 0, 'gate.now' => 1, 'gate.young' => 0], array_map(intval(...), $d->pdo->query("SELECT action, ip_hmac IS NOT NULL FROM audit_log WHERE action LIKE 'gate.%' ORDER BY action")->fetchAll(PDO::FETCH_KEY_PAIR)),
    'the record after 2 years; network addresses in it after 30 days');
same(0, (int) $d->value('SELECT COUNT(*) FROM sessions WHERE token_hash = ? AND ip_hmac IS NOT NULL', [hash('sha256', 'network 31', true)]), 'and in sessions');
ok(in_array(1, array_column(Deletions::all(), 'id'), true) && in_array(2, array_column(Deletions::all(), 'id'), true), 'the deletion list is never shortened, however old a line is');
same([['new.json'], ['new.sql.gz']], array_map(fn ($dir) => array_map(basename(...), glob("$d->folder/$dir/*")), ['exports', 'before-restore']), 'exports after 30 days, the copies a restore makes after 7');
same([], ChildData::leftovers($d->pdo, MARK + 20, ['deskxxxxxx20'], true), 'an unused account goes as completely as one deleted by hand');
same('archived', $d->value('SELECT status FROM classes WHERE id = ?', [$last]), 'the class on its last day');

echo "- again, and what it leaves for the owner's page\n";
[$code, $text] = $run();
ok($code === 0 && $state() === $after, 'a second run changes nothing', $text);
$runs = json_decode((string) $d->value("SELECT v FROM app_kv WHERE k = 'nightly.runs'"), true);
same(['sessions', 'waiting adults', 'join requests', 'agreements', 'unused accounts', 'end of the school year', 'classes past their 30 days', 'rows of nobody', 'old answers', 'old games', 'totals without a class', 'crash reports',
    'small state', 'try counters', 'network addresses', 'record of changes', 'files with children\'s data', 'seen events', 'coin check'], array_keys($runs[0]['steps']), 'every step ran, and each is written down');
ok(count($runs) === 2 && $runs[0]['ok'] === true && $runs[1]['steps']['old answers'] === ['ok' => true, 'answers' => 1] && $runs[0]['steps']['old answers']['answers'] === 0, 'nightly.runs has both, the newest first', $runs);
same((string) $now, $d->value("SELECT v FROM app_kv WHERE k = 'cron.nightly'"), 'cron.nightly has the time, for /health');
same(false, $d->value("SELECT v FROM app_kv WHERE k = 'timetable.nightly'"), 'and it is not taken for a run of the timetable');
putenv('SD_BY_HAND=0');
$d->script('nightly.php');
ok((int) $d->value("SELECT v FROM app_kv WHERE k = 'timetable.nightly'") > 0, 'a run of the timetable is noted as one');
$d->pdo->exec("DELETE FROM app_kv WHERE k = 'timetable.nightly'");
putenv('SD_BY_HAND=1');

ok(str_contains((string) @file_get_contents("$d->folder/logs/nightly-" . gmdate('Y-m-d') . '.log'), 'old answers'), 'it writes its own log, and made the folder for it');

echo "- a wrong clock\n";
$is = $state();
$list = (string) file_get_contents(Deletions::file());
$good = $d->value("SELECT v FROM app_kv WHERE k = 'nightly.good'");
$day = 86400;
$wrongRuns = ['ten years on' => $now + 3650 * $day, 'and a minute' => $now + 3650 * $day + 60, 'and a day' => $now + 3651 * $day, '37 hours on' => $now + 37 * 3600, 'an hour back' => $now - 3600, 'ten years back' => $now - 3650 * $day,
    '37 hours on again' => $now + 37 * 3600, '74 hours on' => $now + 74 * 3600, 'forward' => $now + 400 * $day, 'back' => $now - 400 * $day];
$n = 0;
foreach ($wrongRuns as $what => $t) {
    if (++$n === 4) {
        $d->pdo->exec('RENAME TABLE game_sessions TO game_sessions_away');          // a broken step in between must not help
    }
    [$code, $text] = $at($t);
    if ($n === 4) {
        $d->pdo->exec('RENAME TABLE game_sessions_away TO game_sessions');
    }
    ok($code === 1 && str_contains($text, 'STOPPED') && str_contains($text, 'Nothing was removed') && $state() === $is && (string) file_get_contents(Deletions::file()) === $list
        && $d->value("SELECT v FROM app_kv WHERE k = 'nightly.good'") === $good && is_file("$d->folder/exports/new.json") && is_file("$d->folder/before-restore/new.sql.gz"),
        "wrong run $n in a row, $what: stopped, exit 1, nothing gone, the good time not moved", $text);
}
$is0 = json_decode((string) $d->value("SELECT v FROM app_kv WHERE k = 'nightly.runs'"), true)[0];
ok($is0['ok'] === false && str_contains($is0['stopped'], 'This computer says') && $d->value("SELECT COUNT(*) FROM app_kv WHERE k = 'nightly.stopped'") == 1, 'the owner\'s list says so, and /health is red at once', $is0);
[$code, $text] = $d->script('nightly.php', '--now=' . gmdate('Y-m-d\TH:i:s', $now + 3650 * $day), '--accept-clock-jump');
ok($code === 1 && str_contains($text, 'its database says') && $state() === $is, 'only this computer is wrong, not its database: stopped, whatever option is given', $text);
[$code, $text] = $run();
ok($code === 0 && $state() === $is && $d->value("SELECT COUNT(*) FROM app_kv WHERE k = 'nightly.stopped'") == 0, 'then a run with the right clock: goes well, nothing lost, and the warning is gone', $text);
[$code, $text] = $at($now + 35 * 3600, '--dry-run');
ok($code === 0, '35 hours on is believed', $text);
[$code, $text] = $at($now + 37 * 3600, '--accept-clock-jump', '--dry-run');
ok($code === 0, '--accept-clock-jump goes on', $text);

// The first run ever.
$first = fn () => $d->pdo->exec("DELETE FROM app_kv WHERE k = 'cron.nightly' OR k LIKE 'nightly.%'");
$first();
foreach ([$now + 3650 * $day, $now + 3650 * $day + 60, $now + 3651 * $day] as $t) {
    [$code, $text] = $at($t);
    ok($code === 1 && $state() === $is && str_contains($text, 'first run'), 'the very first runs with the clock ten years ahead: stopped, nothing gone', $text);
}
[$code, $text] = $at($now + 30 * 3600);
ok($code === 0 && $state() === $is && json_decode($d->value("SELECT v FROM app_kv WHERE k = 'nightly.good'"), true)['at'] <= time(), 'a first run 30 hours ahead works as if it were the moment of the newest row, and notes that moment', $text);
[$code, $text] = $at($now + 3650 * $day);
ok($code === 1 && $state() === $is, 'and the run after it with a wrong clock is stopped', $text);
$first();
touch("$d->folder/" . SD_RESTORE_OPEN);
[$code, $text] = $run();
unlink("$d->folder/" . SD_RESTORE_OPEN);
ok($code === 1 && str_contains($text, 'restore.sh') && $state() === $is, 'while a restore is not finished it stands still', $text);
$run();

echo "- any order of wrong clocks\n";
// The rule alone, a million seconds at a time: a true time that goes on, and clocks that lie in every way. Whatever is believed must never
// be later than the true time, or something would be removed early.
mt_srand(20270104);
[$early, $believed, $refused, $held] = [0, 0, 0, 0];
for ($life = 0; $life < 400; $life++) {
    $true = 1_800_000_000;
    $up = 5000;
    $boot = 0;
    $good = null;
    $newest = $true - mt_rand(0, 100000);
    for ($step = 0; $step < 40; $step++) {
        $on = [60, 3600, $day, $day, $day, 2 * $day][mt_rand(0, 5)];
        $true += $on;
        $up += $on;
        mt_rand(0, 2) && $newest = $true - mt_rand(0, 80000);                             // somebody played
        $lie = [0, 0, 0, 35 * 3600, 70 * 3600, $day, 3650 * $day, -$day, -3600, $step * 35 * 3600, 500][mt_rand(0, 10)];
        $c = ['php' => $true + $lie, 'db' => $true + (mt_rand(0, 4) ? $lie : 0), 'boot' => "b$boot", 'up' => $up];
        [$time, $why] = Nightly::clock($c, $good, $newest);
        if ($why !== '') {
            $refused++;
            if ($lie !== 0 || $c['db'] !== $true || mt_rand(0, 1)) {
                continue;
            }
            $held++;                                                                       // the owner looks at the date, which is right, and says go on
            [$time] = Nightly::clock($c, $good, $newest, true);
        }
        $believed++;
        $early += (int) ($time > $true + 1300);                                            // twice ten minutes: clocks are never equal to the second
        $good = Nightly::note($c, $time);
    }
}
ok($early === 0 && $believed > 3000 && $refused > 3000 && $held > 500, "16,000 nights: $believed believed, $refused stopped, none of the believed ones ahead of the true time", [$early, $believed, $refused, $held]);
$c = fn (int $t): array => ['php' => $t, 'db' => $t, 'boot' => null, 'up' => null];
same('', Nightly::clock($c(2_000_000), ['at' => 2_000_000 - 86400, 'boot' => null, 'up' => null, 'exact' => true], 1_900_000)[1], 'an ordinary night');
same('', Nightly::clock($c(2_000_000), null, null)[1], 'a first night in an empty database');

echo "- one step breaks\n";
$d->pdo->exec("UPDATE app_kv SET v = '1' WHERE k = 'cron.nightly'");
$d->insert('client_errors', ['id' => MARK + 52, 'build' => 'gate', 'sig' => random_bytes(8), 'message' => 'x', 'first_at' => $ago(60), 'last_at' => $ago(40)]);
$d->pdo->exec('RENAME TABLE game_sessions TO game_sessions_away');
try {
    [$code, $text] = $run();
} finally {
    $d->pdo->exec('RENAME TABLE game_sessions_away TO game_sessions');
}
ok($code === 1 && preg_match('/^FAIL\s+old games/m', $text) && str_contains($text, 'These steps failed: rows of nobody, old games'), 'it says which, and exits 1 (nobody can look for rows of nobody in a database that lacks a table)', $text);
ok(!$there('client_errors', 52), 'the steps after it were done all the same');
same(['1', false], [$d->value("SELECT v FROM app_kv WHERE k = 'cron.nightly'"), json_decode((string) $d->value("SELECT v FROM app_kv WHERE k = 'nightly.runs'"), true)[0]['ok']], 'and it does not count as a good run, so /health turns red after 26 hours');
[$code, $text] = $run('--seconds=0');
ok($code === 1 && str_contains($text, 'Time ran out'), 'no time left: says so and goes on the next night', $text);
$d->pdo->query("SELECT GET_LOCK('snowday_nightly', 0)")->fetch();
[$code, $text] = $run();
ok($code === 0 && str_contains($text, 'still working'), 'two at the same time: the second one leaves', $text);
$d->pdo->query("SELECT RELEASE_LOCK('snowday_nightly')")->fetch();

echo "- the other scripts\n";
$was = $d->value('SELECT COUNT(*) FROM skills');
$d->pdo->exec("INSERT INTO skills (skill_id, subject, name, grade_lo, grade_hi) VALUES ('gate_gone', 'math', 'Gone', 1, 1)");
$d->pdo->exec("UPDATE skills SET name = 'Wrong' WHERE skill_id = 'm1_add20'");
[$code, $text] = $d->script('load_skills.php', '--dry-run');
ok($code === 0 && str_contains($text, 'changed 1, retired 1') && $d->value("SELECT name FROM skills WHERE skill_id = 'm1_add20'") === 'Wrong', 'load_skills.php --dry-run', $text);
[$code, $text] = $d->script('load_skills.php');
same([0, 'Add within 20', 1], [$code, $d->value("SELECT name FROM skills WHERE skill_id = 'm1_add20'"), (int) $d->value("SELECT retired FROM skills WHERE skill_id = 'gate_gone'")], 'load_skills.php puts names right and retires what the game no longer has');
[$code, $text] = $d->script('load_skills.php');
ok($code === 0 && str_contains($text, 'new 0, changed 0, retired 0, codes written 0'), 'a second time there is nothing to do', $text);
$d->pdo->exec("DELETE FROM skills WHERE skill_id = 'gate_gone'");
same($was, $d->value('SELECT COUNT(*) FROM skills'), 'the list is as before');

$session('taken over', $teacher, 'staff', []);
[$code, $text] = $d->script('lock_account.php', 'desk1@desk.example');
ok($code === 0 && str_contains($text, 'Nothing was done') && $d->value('SELECT status FROM users WHERE id = ?', [$teacher]) === 'active', 'lock_account.php without --yes only tells', $text);
[$code] = $d->script('lock_account.php', 'desk1@desk.example', '--yes');
same([0, 'suspended', 0], [$code, $d->value('SELECT status FROM users WHERE id = ?', [$teacher]), (int) $d->value('SELECT COUNT(*) FROM sessions WHERE user_id = ? AND revoked_at IS NULL', [$teacher])], 'lock_account.php shuts the account and ends every session');
[$code] = $d->script('lock_account.php', 'desk1@desk.example', '--open', '--yes');
same([0, 'active'], [$code, $d->value('SELECT status FROM users WHERE id = ?', [$teacher])], '--open lets them in again');
[$code, $text] = $d->script('lock_account.php', 'owner@example.test', '--yes');
ok($code === 1, "the owner's account cannot be shut this way", $text);

echo "- one place for the days\n";
$policy = (string) file_get_contents(dirname(__DIR__, 3) . '/legal/retention.html');
$says = fn (string $what, string $how): bool => preg_match("~<td>$what.*?$how~", $policy) === 1;
ok($says('Individual answers', Nightly::ANSWER_DAYS . ' days') && $says('Record of each game', Nightly::GAME_DAYS . ' days') && $says('Error reports', Nightly::ERROR_DAYS . ' days')
    && $says('Student account', Nightly::IDLE_DAYS . ' days') && $says('Waiting player account', Nightly::NO_CODE_DAYS . ' days') && $says('Scrambled internet address', Nightly::NETWORK_DAYS . ' days')
    && $says('Record of changes', Nightly::AUDIT_YEARS . ' years') && $says('Sign-in sessions', Nightly::SESSION_DAYS . ' days after it ends'), 'legal/retention.html has the days of the job');
finish();

<?php
/* Is a deleted child really gone? A child with a row in every table that can hold one, delete_student.php, then a search through every
   column of the whole database for the number, the id and the name. The same for a class. And: a table that nobody has described
   in bin/data/map.php turns this test red, and the script refuses to work.
   Usage: SNOWDAY_DEV_NAME=<name> php server/tests/gate/delete_test.php */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

use SnowDay\Auth\Pictures;
use SnowDay\Bin\{ChildData, Deletions};
use SnowDay\Core\PrivateConfig;

$d = new Desk();
$config = PrivateConfig::load(dirname(__DIR__, 2), '');

/**
 * Secrets by their value, wherever and under whatever name they stand in an export: every byte of every file is searched, for the value as
 * it is, as hex, as base64 and as JSON writes it. @param array<string,string|list<string>> $planted a list = login pictures, in order
 * @return list<string> what was found
 */
function secrets_in(string $folder, array $planted): array
{
    $found = [];
    foreach (glob("$folder/*") ?: [] as $file) {
        $text = (string) file_get_contents($file);
        foreach ($planted as $what => $value) {
            if (is_array($value)) {
                $hit = preg_match('/' . implode('[^a-z]{1,40}', $value) . '/i', $text) === 1;
            } else {
                $hit = false;
                foreach ([$value, bin2hex($value), base64_encode($value), rtrim(strtr(base64_encode($value), '+/', '-_'), '='), trim((string) json_encode($value, JSON_INVALID_UTF8_SUBSTITUTE), '"')] as $form) {
                    $hit = $hit || ($form !== '' && stripos($text, $form) !== false);
                }
            }
            $hit && $found[] = "$what in " . basename($file);
        }
    }
    return $found;
}
$map = ChildData::here($d->db);

echo "- the list of tables\n";
same([], ChildData::unmapped($d->pdo), 'bin/data/map.php describes every table of the database');
foreach (['wallet_ledger', 'answer_events', 'audit_log'] as $table) {
    same(["table $table"], ChildData::unmapped($d->pdo, array_diff_key($map, [$table => 1])), "leaving out $table is noticed");
}
try {
    $d->pdo->exec('CREATE TABLE gate_new_package (id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, user_id INT UNSIGNED NOT NULL, note VARCHAR(40) NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci');
    same(['table gate_new_package'], ChildData::unmapped($d->pdo), 'a table of a new package is noticed');
    $d->user(90);
    $d->pdo->exec('INSERT INTO gate_new_package (user_id, note) VALUES (' . (MARK + 90) . ", 'x')");
    [$code, $text] = $d->script('delete_student.php', 'deskxxxxxx90', '--yes');
    ok($code === 1 && str_contains($text, 'table gate_new_package') && $d->value('SELECT COUNT(*) FROM users WHERE id = ?', [MARK + 90]) == 1, 'and the script refuses to promise anything then', $text);
    ChildData::delete($d->db, MARK + 90, 'request', time());
    same(['gate_new_package.user_id: 1'], ChildData::leftovers($d->pdo, MARK + 90, ['deskxxxxxx90']), 'the search through the database finds what was forgotten');
} finally {
    $d->pdo->exec('DROP TABLE IF EXISTS gate_new_package');
}

echo "- rows whose child, class or grown-up is gone\n";
same([], ChildData::unswept($d->pdo), 'every table and every link without a foreign key has a rule in map.php that finds what is left');
same(['wallets: how is a row found whose child is gone? (left, blank or stays)'], ChildData::unswept($d->pdo, ['wallets' => ['who' => 'user_id = :id', 'goes' => 'cascade', 'hide' => []]]), 'a table without a rule is noticed');
try {
    $d->pdo->exec('CREATE TABLE gate_later (id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, user_id INT UNSIGNED NOT NULL, class_id INT UNSIGNED NOT NULL DEFAULT 0, seen_by INT UNSIGNED NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci');
    same(['gate_later.class_id', 'gate_later.seen_by'], ChildData::unswept($d->pdo, ['gate_later' => ['who' => 'user_id = :id', 'goes' => 'swept', 'hide' => [], 'left' => ['{t}.user_id > 0']]]), 'and a link that no rule names');
} finally {
    $d->pdo->exec('DROP TABLE IF EXISTS gate_later');
}
same([], ChildData::sweep($d->db, true), 'in an ordinary database there is nothing to find');
$gone = MARK + 9000;                                          // nobody has this number
$here = $d->user(80);
$room = $d->class(81, $d->user(82, 'teacher'));
$skill = (int) $d->value('SELECT MIN(skill_key) FROM skills');
$planted = ['sessions', 'wallets', 'inventory', 'game_sessions', 'answer_events', 'daily_student_stats', 'sync_events', 'student_live', 'staff_tour'];
$d->pdo->exec('SET FOREIGN_KEY_CHECKS = 0');
foreach ([[$gone, $room], [$here, $room]] as [$who, $class]) {
    foreach ($planted as $table) {
        $d->plant($table, $who, "sweep$who", 'Left Behind', ['class_id' => $class, 'skill_key' => $skill] + ($table === 'sessions' ? ['kind' => 'student', 'pre_claims' => null] : []));
    }
}
$d->plant('daily_game_stats', $here, "sweep$here", 'Left Behind', ['class_id' => $gone, 'skill_key' => $skill]);          // the child is there, the class is not
$d->insert('app_kv', ['k' => "move.$gone", 'v' => 'x', 'updated_at' => gmdate('Y-m-d H:i:s')]);
$d->insert('app_kv', ['k' => "move.$here", 'v' => 'x', 'updated_at' => gmdate('Y-m-d H:i:s')]);
$d->insert('app_kv', ['k' => 'sweep.due', 'v' => '1', 'updated_at' => gmdate('Y-m-d H:i:s')]);
$d->insert('audit_log', ['actor_role' => 'teacher', 'action' => 'settings.child', 'target_type' => 'user', 'target_id' => $gone, 'details' => '{"q_grade_math": 1}', 'created_at' => gmdate('Y-m-d H:i:s')]);
$d->pdo->exec('SET FOREIGN_KEY_CHECKS = 1');
$want = [...array_fill_keys($planted, 1), 'daily_game_stats' => 1, 'app_kv' => 1, 'audit_log' => 1];
ksort($want);
$dry = ChildData::sweep($d->db, true);
ksort($dry);
same($want, $dry, 'planted in ' . count($want) . ' tables: each is found, and only those of nobody');
[$code, $text] = $d->script('sweep.php');
same([0, [], false], [$code, ChildData::sweep($d->db, true), $d->value("SELECT v FROM app_kv WHERE k = 'sweep.due'")], 'sweep.php deletes them, and notes that it was done');
same(count($planted) + 1, array_sum(array_map(fn (string $t): int => (int) $d->value("SELECT COUNT(*) FROM $t WHERE user_id = ?", [$here]), $planted)) + (int) $d->value('SELECT COUNT(*) FROM app_kv WHERE k = ?', ["move.$here"]), 'nothing of a child who is there was touched');
same([null, null], array_values($d->pdo->query("SELECT target_id, details FROM audit_log WHERE action = 'settings.child' ORDER BY id DESC LIMIT 1")->fetch()), 'the line in the record of changes stays, without saying about whom');

echo "- one child with a row in every table\n";
$d->clean();
$name = 'Zanzibar Qx';
$public = 'zanzi2345678';
$child = MARK + 1;
$teacher = $d->user(2, 'teacher');
$friend = $d->user(3);
$d->user(1, 'student', ['public_id' => $public, 'display_name' => $name, 'google_sub' => 'seed-zanzi']);
$class = $d->class(4, $teacher);
$old = $d->class(5, $teacher);
$d->enroll($class, $friend);
$skill = (int) $d->value('SELECT MIN(skill_key) FROM skills');
$d->insert('gifts', ['id' => MARK + 6, 'class_id' => $class, 'from_user_id' => $teacher, 'target' => 'student', 'amount' => 5, 'reason_code' => 'kind', 'recipients' => 1, 'created_at' => gmdate('Y-m-d H:i:s')]);
$d->insert('teacher_codes', ['id' => MARK + 7, 'code_hash' => random_bytes(32), 'code_hint' => 'ABCD', 'created_at' => gmdate('Y-m-d H:i:s')]);
$d->insert('schools', ['id' => MARK + 9, 'name' => 'Desk School', 'created_at' => gmdate('Y-m-d H:i:s')]);
$d->insert('neighborhoods', ['id' => MARK + 10, 'class_id' => $class, 'seq' => 1, 'layout_idx' => 1, 'name_key' => 'street_1', 'tree_lights' => 0, 'tree_goal' => 20, 'created_at' => gmdate('Y-m-d H:i:s')]);
$special = [
    'users' => null,                                          // there already
    'sessions' => ['kind' => 'student', 'pre_claims' => null],
    'role_preassignments' => ['id' => MARK + 8, 'email_hmac' => $d->value('SELECT email_hmac FROM users WHERE id = ?', [$child]), 'email_hint' => '@desk.example', 'role' => 'student'],
    'teacher_code_redemptions' => ['code_id' => MARK + 7],
    'enrollments' => ['class_id' => $class, 'status' => 'active'],
    'auto_approvals' => ['rule_id' => 1],
    'school_people' => ['school_id' => MARK + 9],
    'houses' => ['neighborhood_id' => MARK + 10, 'lot_no' => 1, 'user_id' => $child, 'tier' => 0],
    'house_stickers' => 'its house',
    'student_merges' => ['user_id' => $friend, 'gone_user_id' => $child, 'moved' => 'google', 'old_name' => 'Zed'],
    'gift_recipients' => ['gift_id' => MARK + 6, 'taken_back' => 0],
    'parent_agreements' => ['parent_no' => $teacher, 'child_no' => $child, 'withdrawn_at' => null, 'keep_until' => null],
    'answer_details' => 'its answer',
    'audit_log' => ['target_type' => 'user', 'target_id' => $child, 'actor_id' => $child, 'action' => 'settings.child'],
    'data_requests' => ['kind' => 'export', 'target_type' => 'user', 'target_id' => $child],
    'app_kv' => ['k' => "move.$child"],
    'rate_limits' => ['bucket' => "join:900:u$child"],
];
$holds = array_keys(array_filter($map, fn ($how) => $how['who'] !== null));
foreach ($holds as $table) {
    if (!array_key_exists($table, $special) || is_array($special[$table])) {
        $d->plant($table, $child, $public, $name, ($special[$table] ?? []) + ['class_id' => $class, 'skill_key' => $skill]);
    }
}
$d->insert('answer_details', ['answer_id' => $d->value('SELECT id FROM answer_events WHERE user_id = ?', [$child]), 'question_text' => "How many has $name?", 'choices' => json_encode([$name])]);
$d->plant('house_stickers', $child, $public, $name, ['house_id' => $d->value('SELECT id FROM houses WHERE user_id = ?', [$child]), 'giver_user_id' => $child, 'sticker' => 'snowflake']);
$d->enroll($old, $child, 'left');
$d->insert('audit_log', ['actor_id' => $teacher, 'actor_role' => 'teacher', 'action' => 'class.archived', 'class_id' => $old, 'target_type' => 'class', 'target_id' => $old,
    'details' => json_encode(['sent_out' => [$friend, $child]]), 'created_at' => gmdate('Y-m-d H:i:s')]);
// Keys and secrets with values we know.
$token = bin2hex(random_bytes(32));
$row = ['owl', 'owl', 'tree', 'fish'];
$sealed = Pictures::seal($row, $child, $config);
$d->pdo->prepare("UPDATE sessions SET token_hash = ? WHERE user_id = $child")->execute([hash('sha256', $token, true)]);
$d->pdo->prepare("UPDATE roster_credentials SET pin_pictures = ? WHERE user_id = $child")->execute([$sealed]);
$d->pdo->exec("UPDATE classes SET join_code = 'KTM4R7' WHERE id = $class");
$bytes = fn (string $table, string $column): string => (string) $d->value("SELECT $column FROM $table WHERE user_id = $child");
$planted = ['the Google id' => 'seed-zanzi', 'the login pictures' => $row, 'the stored pictures' => $sealed, 'the badge' => $bytes('roster_credentials', 'badge_hash'), 'a session' => $token,
    'the stored session' => hash('sha256', $token, true), 'its anti-forgery key' => $bytes('sessions', 'csrf_secret'), 'the fingerprint of the address' => (string) $d->value("SELECT email_hmac FROM users WHERE id = $child"),
    'the class code' => 'KTM4R7', 'the class code as shown' => 'KTM-4R7', 'an address' => 'desk2@desk.example', 'the network' => $bytes('sessions', 'ip_hmac'), 'the old save' => $bytes('player_profiles', 'import_fingerprint')];
$count = ChildData::count($d->db, $child);
same([], array_values(array_diff($holds, array_keys($count))), 'the child has rows in all ' . count($holds) . ' tables that can hold one');
$all = ChildData::leftovers($d->pdo, $child, [$public, $name], true);
ok(count($all) > 60, 'the search finds the child in ' . count($all) . ' columns before');

echo "- export first\n";
[$code, $text] = $d->script('export_student.php', $public);
ok($code === 0 && str_contains($text, 'Nothing was done') && !is_dir("$d->folder/exports"), 'without --yes the export only says what it would do', $text);
[$code, $text] = $d->script('export_student.php', 'Desk Room 4', $name, '--yes');
$files = glob("$d->folder/exports/*") ?: [];
ok($code === 0 && count($files) === 2, 'found by class and name, one JSON and one text', $text);
$json = json_decode((string) @file_get_contents($files[0] ?? ''), true);
same([], array_values(array_diff($holds, ['app_kv', 'rate_limits'], array_keys($json['data'] ?? []))), 'every table is in it (but the two that only count tries)');
$raw = (string) file_get_contents($files[0]);
ok(!str_contains($raw, (string) $friend) && !str_contains($raw, (string) $child) && !preg_match('/token_hash|csrf_secret|badge_hash|email_hmac/', $raw), 'no classmate, no internal account number and no key in it');
ok(str_contains($raw, "How many has $name?") && str_contains($raw, 'Desk Room 4'), 'the questions and the name of the class are');
ok(array_reduce($files, fn ($ok, $f) => $ok && (fileperms($f) & 0777) === 0600 && !str_contains(basename($f), 'Zanz'), true) && (fileperms("$d->folder/exports") & 0777) === 0700, 'only this account can read the files, and their names tell no name');
ok(str_contains((string) file_get_contents($files[1]), "Name in the game: $name"), 'the summary is plain words');
mkdir("$d->folder/checkout/.git", 0700, true);
[$code, $text] = $d->script('export_student.php', $public, '--yes', "--out=$d->folder/checkout/files");
ok($code === 1 && str_contains($text, 'public repository'), 'it refuses to write inside the repository', $text);

echo "- nothing secret and nobody else in it\n";
same([], secrets_in("$d->folder/exports", $planted), 'no key, code, address or login picture of ' . count($planted) . ' planted ones is in the files, under any name');
$d->script('export_class.php', 'Desk Room 4', '--yes');
ok(count(glob("$d->folder/exports/class-*")) === 1 && str_contains(implode('', array_map(file_get_contents(...), glob("$d->folder/exports/class-*"))), $public), "the class's export has the child in it");
same([], secrets_in("$d->folder/exports", $planted), 'nor in the export of the class');
file_put_contents("$d->folder/exports/zz-control", json_encode(['x' => ['card' => $row], 'y' => bin2hex($planted['the badge'])]));
same(['the login pictures in zz-control', 'the badge in zz-control'], secrets_in("$d->folder/exports", $planted), 'the search finds them when they are there');
unlink("$d->folder/exports/zz-control");
array_map(unlink(...), glob("$d->folder/exports/class-*"));
$secret = [];
foreach ($map as $table => $how) {
    foreach ($how['who'] === null ? [] : $d->pdo->query("SELECT column_name FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = '$table'")->fetchAll(PDO::FETCH_COLUMN) as $column) {
        if (preg_match('/hash|secret|hmac|token|fingerprint|^pin|password|pre_claims/', $column) && !in_array($column, $how['secret'] ?? [], true)) {
            $secret[] = "$table.$column";
        }
    }
}
same([], $secret, 'every column that looks like a key is marked secret in map.php');
$inside = [];
foreach ($json['data'] as $table => $rows) {
    foreach ($rows as $one) {
        array_push($inside, ...array_map(fn ($c) => "$table.$c", array_intersect(array_keys($one), $map[$table]['secret'] ?? [])));
    }
}
same([], $inside, 'and none of them is in the export: not the three pictures either');
// Somebody else's id wherever there is room for one.
$them = 'deskxxxxxxx3';
$d->pdo->exec("INSERT INTO wallet_ledger (user_id, grant_id, kind, source, amount, balance_after, ref_id, occurred_at, created_at) VALUES ($child, 'gift:$them', 'gift', 'teacher_gift', 1, 1, '$them', NOW(), NOW())");
$d->pdo->exec("UPDATE teacher_alerts SET payload = '{\"with\":\"$them\",\"with_user_id\":$friend,\"list\":[\"$them\"]}' WHERE user_id = $child");
$d->pdo->exec("UPDATE level_suggestions SET evidence = '{\"$them\":1,\"beside\":\"like $them\"}' WHERE user_id = $child");
array_map(unlink(...), glob("$d->folder/exports/*"));
$d->script('export_student.php', $public, '--yes');
$raw = implode('', array_map(file_get_contents(...), glob("$d->folder/exports/*")));
ok(str_contains($raw, $public) && !str_contains($raw, $them) && !str_contains($raw, (string) $friend) && str_contains($raw, '[somebody else]'), "no id and no number but the child's own, in references, alerts and evidence");
file_put_contents("$d->folder/exports/class-deskcxxxxxx4-1.json", '{"children":[{"id":"' . $public . '"}]}');
file_put_contents("$d->folder/exports/class-other-1.json", '{"children":[{"id":"' . $them . '"}]}');

echo "- crash reports\n";
$report = fn (int $n, string $text) => $d->insert('client_errors', ['id' => MARK + $n, 'build' => 'gate', 'sig' => random_bytes(8), 'message' => $text, 'stack' => 'at town.js:1:2', 'first_at' => gmdate('Y-m-d H:i:s'), 'last_at' => gmdate('Y-m-d H:i:s')]);
$report(60, "cannot draw the sign of $name");
$report(61, 'zanzibar is undefined');
$report(62, 'nothing about anybody');
$clean = fn (string $text): string => SnowDay\System\CrashReports::withoutNames($d->db, $text);
same(['no sign for [name] here', '[name] is undefined', 'x of [name] at a.js:3:4', 'TypeError: Cannot read properties of null (reading "position")'],
    [$clean("no sign for $name here"), $clean('zanzibar is undefined'), $clean('x of Quorin B. at a.js:3:4'), $clean('TypeError: Cannot read properties of null (reading "position")')],
    'a new report is written without names: of anybody here, the first name alone, and whatever looks like one');

echo "- delete\n";
$others = fn (): array => [$d->value('SELECT COUNT(*) FROM users'), $d->value('SELECT COUNT(*) FROM answer_events'), $d->value('SELECT COUNT(*) FROM enrollments')];
$was = $others();
foreach ([[], ['--dry-run'], ['--yes', '--dry-run']] as $how) {
    [$code, $text] = $d->script('delete_student.php', $public, ...$how);
    ok($code === 0 && str_contains($text, 'Nothing was done') && ChildData::count($d->db, $child)['users'] === 1, 'nothing happens with ' . (implode(' ', $how) ?: 'no option'), $text);
}
[$code, $text] = $d->script('delete_student.php', $public, '--yse');
ok($code === 1 && str_contains($text, 'Unknown option'), 'a mistyped option stops it');
[$code, $text] = $d->script('delete_student.php', 'Desk Room 4', 'Nobody Here', '--yes');
ok($code === 1 && str_contains($text, 'Nobody called'), 'a name nobody has', $text);
[$code, $text] = $d->script('delete_student.php', 'deskxxxxxxx2', '--yes');
ok($code === 1 && str_contains($text, 'grown-up') && $d->value('SELECT COUNT(*) FROM users WHERE id = ?', [$teacher]) == 1, "a teacher's account is refused", $text);
$twin = $d->user(9, 'student', ['display_name' => $name, 'public_id' => 'zanzitwin234']);
$d->enroll($class, $twin);
[$code, $text] = $d->script('delete_student.php', 'Desk Room 4', $name, '--yes');
ok($code === 1 && str_contains($text, $public) && str_contains($text, 'zanzitwin234'), 'two children of one name: it asks for the id', $text);
$d->pdo->exec("DELETE FROM users WHERE id = $twin");

[$code, $text] = $d->script('delete_student.php', $public, '--yes');
ok($code === 0 && str_contains($text, 'nothing is left but'), 'delete_student.php --yes', $text);
same([false, false, true], array_map(fn ($n) => (bool) $d->value('SELECT COUNT(*) FROM client_errors WHERE id = ?', [MARK + $n]), [60, 61, 62]), 'the crash reports with the name in them went with the child');
ok(array_map(basename(...), glob("$d->folder/exports/*")) === ['class-other-1.json'] && substr_count($text, 'removed the export') === 3, "the exports with the child in them are gone too, the class's file as well, and it says so", $text);
$left = ChildData::leftovers($d->pdo, $child, [$public, $name], true);
same([], $left, 'searched every column of every table for the number, the id and the name: nothing');
// What may stay, exactly.
same(1, (int) $d->value("SELECT COUNT(*) FROM audit_log WHERE target_id = $child OR actor_id = $child"), 'one line in the record: "student.deleted" with the number');
same([1, (new DateTimeImmutable('+2 years', new DateTimeZone('UTC')))->format('Y-m-d')], [(int) $d->value("SELECT COUNT(*) FROM parent_agreements WHERE child_no = $child"), $d->value("SELECT keep_until FROM parent_agreements WHERE child_no = $child")],
    'and the proof that a parent agreed: numbers only, with the day it goes');
$note = $d->db->all('SELECT action, details FROM audit_log WHERE target_id = ?', [$child])[0];
same(['student.deleted', '{"why":"request"}'], [$note['action'], str_replace(' ', '', $note['details'])], 'and it says nothing more');
same([4, 0], [(int) $d->value("SELECT COUNT(*) FROM data_requests WHERE target_id = $child"), (int) $d->value("SELECT COUNT(*) FROM data_requests WHERE target_id = $child AND target_note IS NOT NULL")], 'the notes of the requests (an old one, two exports, this one) have the number and no words');
same("[$friend]", json_encode(json_decode((string) $d->value("SELECT details FROM audit_log WHERE action = 'class.archived' AND class_id = $old"), true)['sent_out']), 'the number is out of the list of an archived class, the classmate is still in it');
same([$was[0] - 1, $was[1] - 1, $was[2] - 2], $others(), 'and nobody else lost anything');
ok((int) $d->value('SELECT COUNT(*) FROM gifts WHERE id = ?', [MARK + 6]) === 1, "the class's gift stays, without whom it was for");
[$code, $text] = $d->script('delete_student.php', $public, '--yes');
ok($code === 1 && str_contains($text, 'no account'), 'a second time: no such account', $text);

echo "- after a backup is put back\n";
$log = Deletions::all();
ok(count($log) === 2 && !str_contains((string) file_get_contents(Deletions::file()), $public) && (fileperms(Deletions::file()) & 0777) === 0600, 'deletions.log beside the config has the numbers and no id', $log);
$made = $log[1]['made'];
$d->user(1, 'student', ['public_id' => $public, 'created_at' => $made]);                 // the child is back
$d->user(90, 'student', ['public_id' => 'somebodynew2']);                                    // somebody new got a deleted child's number
[$code, $text] = $d->script('delete_student.php', '--again');
ok($code === 0 && str_contains($text, "1 deleted before") && str_contains($text, 'Nothing was done'), '--again finds the child who came back, and not the new one with an old number', $text);
[$code] = $d->script('delete_student.php', '--again', '--yes');
same([0, 0, 1], [$code, (int) $d->value('SELECT COUNT(*) FROM users WHERE id = ?', [$child]), (int) $d->value('SELECT COUNT(*) FROM users WHERE id = ?', [MARK + 90])], 'and deletes again');

echo "- one class\n";
$d->clean();
$teacher = $d->user(2, 'teacher');
$class = $d->class(4, $teacher, ['public_id' => 'zanziclass23', 'name' => 'Zanzibar Room']);
$other = $d->class(5, $teacher);
$google = $d->user(11);
$roster = fn (int $n) => $d->user($n, 'student', ['auth_type' => 'roster', 'google_sub' => null, 'email_hmac' => null, 'role_source' => 'roster']);
[$pictures, $wasElsewhere] = [$roster(12), $roster(13)];
$d->enroll($other, $wasElsewhere, 'left');
foreach ([$google, $pictures, $wasElsewhere] as $who) {
    $d->enroll($class, $who);
    foreach (['answer_events', 'game_sessions', 'daily_skill_stats', 'daily_student_stats', 'daily_game_stats', 'student_settings', 'student_skill_rules', 'teacher_alerts', 'level_suggestions', 'skill_state', 'wallets'] as $table) {
        $d->plant($table, $who, 'zanzikid', 'Zanzikid', ['class_id' => $class, 'skill_key' => $skill]);
    }
}
$d->insert('audit_log', ['actor_id' => $teacher, 'actor_role' => 'teacher', 'action' => 'settings.child', 'class_id' => $class, 'target_type' => 'user', 'target_id' => $google,
    'details' => '{"key":"q_grade_math","old":3,"new":2}', 'created_at' => gmdate('Y-m-d H:i:s')]);
array_map(unlink(...), glob("$d->folder/exports/*"));
$d->insert('client_errors', ['id' => MARK + 63, 'build' => 'gate', 'sig' => random_bytes(8), 'message' => 'lost Desk 11 in Zanzibar Room', 'first_at' => gmdate('Y-m-d H:i:s'), 'last_at' => gmdate('Y-m-d H:i:s')]);
[$code, $text] = $d->script('export_class.php', 'zanziclass23', '--yes');
$json = json_decode((string) @file_get_contents((glob("$d->folder/exports/class-*") ?: [''])[0]), true);
ok($code === 0 && count($json['children'] ?? []) === 3 && ($json['staff'] ?? []) === ['Desk 2 (owner)'] && isset($json['children'][0]['data']['answer_events']), 'export_class.php: the class, its staff and three children', $text);
[$code, $text] = $d->script('delete_class.php', 'Zanzibar Room');
ok($code === 0 && str_contains($text, 'Nothing was done') && str_contains($text, 'accounts that go with it') && $d->value('SELECT status FROM classes WHERE id = ?', [$class]) === 'active', 'delete_class.php without --yes only tells', $text);
[$code, $text] = $d->script('delete_class.php', 'Zanzibar Room', '--yes');
ok($code === 0, 'delete_class.php --yes', $text);
same(0, (int) $d->value('SELECT COUNT(*) FROM client_errors WHERE id = ?', [MARK + 63]), 'and a crash report with the class or one of its children in it');
$found = [];
foreach ($d->pdo->query("SELECT table_name AS t, column_name AS c FROM information_schema.columns WHERE table_schema = DATABASE() AND column_name IN ('class_id', 'owner_class', 'id') AND (column_name <> 'id' OR table_name = 'classes')") as $r) {
    $n = $d->value("SELECT COUNT(*) FROM {$r['t']} WHERE {$r['c']} = $class");
    $n && $found[] = "{$r['t']}.{$r['c']}";
}
same(['audit_log.class_id'], $found, 'the class is in no table but the record of changes');
same(0, (int) $d->value("SELECT COUNT(*) FROM audit_log WHERE class_id = $class AND details LIKE '%q_grade%'"), "and there without its children's grades");
same([1, 0, 1], array_map(fn ($id) => (int) $d->value('SELECT COUNT(*) FROM users WHERE id = ?', [$id]), [$google, $pictures, $wasElsewhere]),
    'the Google child and the one who was in another class keep their account; the picture child is gone with the class');
same([], ChildData::leftovers($d->pdo, $pictures, [(string) 'deskxxxxxx12'], true), 'and the picture child is gone as completely as one deleted alone');
same([3, 1], [(int) $d->value('SELECT frozen_q_math FROM users WHERE id = ?', [$google]), (int) $d->value('SELECT COUNT(*) FROM skill_state WHERE user_id = ?', [$google])], 'who stays keeps the last grades and the progress');
finish();

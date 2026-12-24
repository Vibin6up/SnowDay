<?php
/* PLAT-80 security review 2 (head 64fda77), adapted from review 1: does a backup that is put back bring a taken-back agreement, and the child, to life again?
   Usage: SD_CLONE=<checkout> SNOWDAY_DEV_NAME=<name> php restore_sim.php      (needs dev.py up + seed for <name>; uses mariadb-dump on that copy only)
   Dumps the local copy, takes three agreements back over the web server, loads the dump again and runs what restore.sh runs
   afterwards: delete_student.php --again --yes. Made-up names only. */
declare(strict_types=1);
$clone = getenv('SD_CLONE') ?: exit("SD_CLONE=<checkout> is needed\n");
require "$clone/server/tests/roster/helpers.php";

function note(string $what, mixed $got = null): void
{
    echo 'note  ' . $what . ($got === null ? '' : '   ' . json_encode($got)) . "\n";
}

$name = getenv('SNOWDAY_DEV_NAME');
$sock = "/var/tmp/snowday-dev-" . posix_getuid() . "/$name/db.sock";
$login = '--no-defaults --socket=' . escapeshellarg($sock) . ' --user=' . escapeshellarg(posix_getpwuid(posix_getuid())['name']);
$dump = sys_get_temp_dir() . '/sd-rev-restore-' . bin2hex(random_bytes(4)) . '.sql';
register_shutdown_function(fn () => @unlink($dump));

// As if the privacy page had its part (Agreement::isOpen), and a private folder so that deletions.log is this script's own.
$folder = sys_get_temp_dir() . '/sd-rev-restore-' . bin2hex(random_bytes(4));
mkdir($folder, 0700);
file_put_contents("$folder/config.php", '<?php return ' . var_export(['home_classes' => true] + (require test_config_path()), true) . ';');
putenv("SNOWDAY_CONFIG=$folder/config.php");
register_shutdown_function(fn () => exec('rm -rf ' . escapeshellarg($folder)));
$s = roster_school(1);
$last = (int) $s->row('SELECT COALESCE(MAX(id), 0) AS n FROM parent_agreements')['n'];
register_shutdown_function(fn () => $s->run("DELETE FROM parent_agreements WHERE id > $last"));
$s->flag('parent_approval', 'on');
$tick = ['version' => 2, 'guardian' => true];
$pat = $s->person('pat', 'parent', ['display_name' => 'Pat H.']);
$tess = $s->person('tess', 'teacher', ['display_name' => 'Tess T.']);
$den = $pat->call('POST', '/teacher/classes', ['name' => 'Den Room', 'grade' => 1, 'login_mode' => 'both'])['json'];
$pine = $tess->call('POST', '/teacher/classes', ['name' => 'Pine Room', 'grade' => 1, 'login_mode' => 'both'])['json'];
$at = fn (array $c) => "/teacher/classes/{$c['id']}";
$answer = fn (int $child, array $c, string $x) => $s->run("INSERT INTO answer_events (user_id, eid, occurred_at, local_day, class_id, skill_key, subject, question_grade, correct_first, game_id, received_at)
    SELECT ?, UNHEX(MD5(?)), UTC_TIMESTAMP(), UTC_DATE(), ?, MIN(skill_key), 'math', 3, 1, 'sled', UTC_TIMESTAMP() FROM skills", [$child, $x, $s->idOf($c)]);

// A: a picture child of the family class only (the whole player goes).
$r = $pat->call('POST', $at($den) . '/roster/paste', ['names' => 'Ivy Fox', 'students' => 0, 'agreement' => $tick + ['lines' => [1]]]);
$ivy = $r['json']['students'][0]['id'];
$ivyId = (int) $s->row('SELECT id FROM users WHERE public_id = ?', [$ivy])['id'];
$answer($ivyId, $den, 'ivy');
// B: at school before, at home now (only the class's rows go, and the child is out).
$bo = $s->person('bo', 'student', ['display_name' => 'Bo C.']);
$boId = (int) $s->user('bo')['id'];
$bo->call('POST', '/me/class/join', ['code' => $pine['code']]);
$tess->call('POST', $at($pine) . "/students/{$s->user('bo')['public_id']}/remove", []);
$s->again($bo, 'bo');
$bo->call('POST', '/me/class/join', ['code' => $den['code']]);
$boAt = $at($den) . "/students/{$s->user('bo')['public_id']}";
$pat->call('POST', "$boAt/agreement", $tick);
$pat->call('POST', "$boAt/admit", []);
$answer($boId, $den, 'bo');

$state = fn (): array => [
    'Ivy: account' => (int) $s->row('SELECT COUNT(*) AS n FROM users WHERE id = ?', [$ivyId])['n'],
    'Ivy: agreement counts' => (int) $s->row('SELECT COUNT(*) AS n FROM parent_agreements WHERE child_no = ? AND withdrawn_at IS NULL AND keep_until IS NULL', [$ivyId])['n'],
    'Ivy: agreement row' => $s->row('SELECT withdrawn_at IS NOT NULL AS taken_back, keep_until FROM parent_agreements WHERE child_no = ?', [$ivyId]),
    'Bo: in the family class' => $s->row('SELECT status FROM enrollments WHERE user_id = ? AND class_id = ?', [$boId, $s->idOf($den)])['status'] ?? null,
    'Bo: agreement counts' => (int) $s->row('SELECT COUNT(*) AS n FROM parent_agreements WHERE child_no = ? AND withdrawn_at IS NULL AND keep_until IS NULL', [$boId])['n'],
    'Bo: answers kept by the family class' => (int) $s->row('SELECT COUNT(*) AS n FROM answer_events WHERE user_id = ? AND class_id = ?', [$boId, $s->idOf($den)])['n'],
];
note('before', $state());
exec("mariadb-dump $login --single-transaction --triggers --routines snowday_local > " . escapeshellarg($dump), $o, $code);
same(0, $code, 'the backup is made');

same('player', $pat->call('DELETE', $at($den) . "/students/$ivy/agreement", ['confirm' => 'Ivy F.'])['json']['deleted'] ?? null, 'Ivy: taken back, the whole player');
same('class', $pat->call('DELETE', "$boAt/agreement", ['confirm' => 'Bo C.'])['json']['deleted'] ?? null, 'Bo: taken back, the class\'s rows');
note('after taking back', $state());

exec("mariadb $login snowday_local < " . escapeshellarg($dump), $o, $code);
same(0, $code, 'the backup is put back');
$out = [];
exec('SNOWDAY_CONFIG=' . escapeshellarg("$folder/config.php") . ' php ' . escapeshellarg("$clone/server/bin/delete_student.php") . ' --again --yes 2>&1', $out, $code);
note('delete_student.php --again --yes', [$code, array_slice($out, 0, 3)]);
$after = $state();
note('after the restore and "delete again"', $after);
same(0, $after['Ivy: account'], 'Ivy is deleted again');
same([null, 0, 0], [$after['Bo: in the family class'], $after['Bo: agreement counts'], $after['Bo: answers kept by the family class']], 'Bo is out of the family class again, the agreement is taken back again, the class\'s rows are gone again');
$bo2 = $s->signIn('seed-tc-bo');
note('Bo signs in after the restore: GET /me', [$bo2->call('GET', '/me')['status'], $bo2->call('GET', '/me')['json']['class']['name'] ?? ($bo2->call('GET', '/me')['json']['user']['class']['name'] ?? null)]);
finish();

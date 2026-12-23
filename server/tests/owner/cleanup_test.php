<?php
/* Adults who were never approved go 30 days after signing up, with their address. The clock is moved, not the rows. */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

use SnowDay\Bin\Deletions;
use SnowDay\Core\{Db, PrivateConfig};
use SnowDay\Owner\WaitingCleanup;

$o = new Office(1);
$db = new Db(PrivateConfig::load(dirname(__DIR__, 2), ''));
require_once dirname(__DIR__, 2) . '/bin/data/Deletions.php';
$list = Deletions::$folder = sys_get_temp_dir() . '/snowday-clean-' . bin2hex(random_bytes(6));          // not the real list of the local copy
mkdir($list, 0700);
register_shutdown_function(fn () => exec('rm -rf ' . escapeshellarg($list)));
$day = 86400;
$now = time();
$at = fn (int $days): string => gmdate('Y-m-d H:i:s', $now + $days * $day);
$left = function () use ($o): array {
    $names = array_map(fn ($s) => substr($s, 8), array_column($o->admin->query("SELECT google_sub FROM users WHERE google_sub LIKE 'seed-ow-%'")->fetchAll(), 'google_sub'));
    sort($names);
    return $names;
};
$seeded = fn (): int => (int) $o->row("SELECT COUNT(*) AS n FROM users WHERE google_sub LIKE 'seed-%' AND google_sub NOT LIKE 'seed-ow-%'")['n'];
$seedWas = $seeded();
$idOf = fn (string $name): int => (int) $o->user($name)['id'];

echo "- who goes\n";
$o->make('go-waits');
$o->make('go-parent', 'parent');
$o->make('go-denied', 'teacher', ['approval' => 'revoked']);
$o->make('go-preset-waits', 'teacher', ['role_source' => 'preassigned']);
$o->make('go-owner-looked');
$o->make('go-no-address', 'teacher', ['email' => null]);
foreach (['owner.denied', 'owner.account_changed', 'owner.signed_out'] as $what) {
    $o->run("INSERT INTO audit_log (actor_role, action, target_type, target_id, created_at) VALUES ('owner', ?, 'user', ?, ?)", [$what, $idOf('go-owner-looked'), $at(28)]);
}
$goes = $left();
$o->make('later', 'teacher', ['created_at' => $at(2)]);

echo "- who stays, each for one reason only\n";
$o->make('stay-approved', 'teacher', ['approval' => 'approved', 'approved_via' => 'code', 'approved_at' => $at(0)]);
$o->make('stay-approved-no-date', 'teacher', ['approval' => 'approved']);
$o->make('stay-was-approved', 'teacher', ['approval' => 'revoked', 'approved_at' => $at(0)]);
$o->make('stay-used-a-code');
$o->run("INSERT INTO teacher_codes (code_hash, code_hint, created_at) VALUES (?, 'AAAA', ?)", [random_bytes(32), $at(0)]);
$o->run('INSERT INTO teacher_code_redemptions (code_id, user_id, redeemed_at) VALUES (?, ?, ?)', [$o->admin->lastInsertId(), $idOf('stay-used-a-code'), $at(0)]);
$o->make('stay-role-by-owner', 'teacher', ['role_source' => 'owner']);
$o->make('stay-paused', 'teacher', ['status' => 'suspended']);
$o->make('stay-student', 'student');
$o->make('stay-owns-class');
$class = $o->classOf('stay-owns-class', 'Fir Room');
$o->run('DELETE FROM class_staff WHERE class_id = ?', [$class]);             // the class alone must be enough
$o->make('stay-helper');
$o->run("INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES (?, ?, 'viewer', ?)", [$class, $idOf('stay-helper'), $at(0)]);
$o->make('stay-wallet');
$o->run('INSERT INTO wallets (user_id, updated_at) VALUES (?, ?)', [$idOf('stay-wallet'), $at(0)]);
$o->make('stay-ledger');
$o->run("INSERT INTO wallet_ledger (user_id, grant_id, kind, source, amount, balance_after, occurred_at, created_at) VALUES (?, 'ow-test', 'earn', 'game', 1, 1, ?, ?)", [$idOf('stay-ledger'), $at(0), $at(0)]);
$o->make('stay-enrolled');
$o->run("INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES (?, ?, 'left', ?)", [$class, $idOf('stay-enrolled'), $at(0)]);
$o->make('stay-answers');
$o->run("INSERT INTO answer_events (user_id, eid, class_id, occurred_at, local_day, skill_key, subject, question_grade, correct_first, attempts, game_id, received_at)
    SELECT ?, ?, 0, ?, ?, skill_key, subject, question_grade, 1, 1, game_id, ? FROM answer_events LIMIT 1", [$idOf('stay-answers'), random_bytes(16), $at(0), substr($at(0), 0, 10), $at(0)]);

// The same through the owner's own calls: approved, then put back; a student made an adult.
$owner = $o->signIn('seed-owner');
$change = fn (string $name, array $body): int => $owner->call('PATCH', "/owner/users/{$o->user($name)['public_id']}", $body)['status'];
$back = $o->person('stay-code-then-back');
$code = $owner->call('POST', '/owner/teacher-codes', [])['json']['code'];
same([200, 200], [$back->call('POST', '/teacher/redeem-code', ['code' => $code])['status'], $change('stay-code-then-back', ['approval' => 'pending'])], 'approved by code, then back to waiting');
$o->run('DELETE FROM teacher_code_redemptions WHERE user_id = ?', [$idOf('stay-code-then-back')]);      // also when the code itself was deleted
ok($o->user('stay-code-then-back')['approved_at'] !== null, 'it still says "was approved once"');
same([null, null], [($s = $back->call('GET', '/teacher/approval')['json'])['removed_after'], $s['approved_at']], 'the page says that it will not be removed, and nothing of an approval');
$o->make('stay-yes-then-back');
same([200, 200], [$owner->call('POST', "/owner/pending/{$o->user('stay-yes-then-back')['public_id']}/approve", [])['status'], $change('stay-yes-then-back', ['approval' => 'pending'])], 'approved by a click, then back');
$o->make('stay-was-student', 'student');
same(200, $change('stay-was-student', ['role' => 'teacher']), 'a student made a waiting teacher');

$all = $left();
$stays = array_values(array_filter($all, fn ($n) => str_starts_with($n, 'stay-')));
$notApproved = array_diff($stays, ['stay-approved', 'stay-approved-no-date', 'stay-student']);

echo "- the clock\n";
$print = $o->user('go-no-address')['email_hmac'];
$taken = $o->user('stay-approved')['email_hmac'];
$preset = fn (string $hmac, int $ends) => $o->run("INSERT INTO role_preassignments (email_hmac, email_hint, role, approval, created_at, expires_at) VALUES (?, 'x', 'teacher', 'approved', ?, ?)", [$hmac, $at($ends - 90), $at($ends)]);
$presetThere = fn (string $hmac): bool => $o->row('SELECT id FROM role_preassignments WHERE email_hmac = ?', [$hmac]) !== [];
$preset($print, 90);
$preset($taken, 90);
$o->run("INSERT INTO role_preassignments (email_hmac, email_hint, role, approval, created_at, expires_at) VALUES (?, 'x', 'parent', 'approved', ?, ?)", [str_repeat('c', 32), $at(0), $at(90)]);
$preset(str_repeat('a', 32), 25);
$preset(str_repeat('b', 32), 32);
$goneId = $idOf('go-waits');
$gone = $o->user('go-waits');

$done = WaitingCleanup::run($db, $now + 29 * $day);
same([0, 0, $all], [$done['accounts'], $done['skipped'], $left()], 'after 29 days nobody goes');
same([2, false, false, true, true], [$done['presets'], $presetThere(str_repeat('a', 32)), $presetThere($taken), $presetThere($print), $presetThere(str_repeat('b', 32))], 'a preset that ran out does, and one whose address is an approved adult\'s; one with three days left does not');
same('pending', $o->row('SELECT approval FROM role_preassignments WHERE email_hmac = ?', [str_repeat('c', 32)])['approval'], 'a parent approved beforehand by hand waits after all');
$done = WaitingCleanup::run($db, $now + 31 * $day);
same(['accounts' => count($goes), 'skipped' => count($notApproved), 'presets' => 0, 'links' => 0, 'finished' => true], $done, 'after 31 days: the six who only waited; the others are counted');
same(array_values(array_diff($all, $goes)), $left(), 'exactly those: ' . implode(', ', $goes));
same([true, false], [$presetThere(str_repeat('b', 32)), $presetThere($print)], 'the preset of a removed account goes with it, no other');
same(0, (int) $o->row("SELECT COUNT(*) AS n FROM users WHERE email LIKE 'go-%'")['n'], 'the addresses are gone');
foreach (['wallets' => 'stay-wallet', 'wallet_ledger' => 'stay-ledger', 'enrollments' => 'stay-enrolled', 'answer_events' => 'stay-answers'] as $table => $name) {
    same(1, (int) $o->row("SELECT COUNT(*) AS n FROM $table WHERE user_id = ?", [$idOf($name)])['n'], "nothing left $table");
}
$log = $o->row("SELECT actor_role, actor_id, details FROM audit_log WHERE action = 'user.removed_waiting' AND target_id = ?", [$goneId]);
same(['actor_role' => 'system', 'actor_id' => null, 'details' => null], $log, 'one audit line, a number only');
$noted = array_column(Deletions::all(), null, 'id');
same([count($goes), ['student', $gone['created_at'], hash('sha256', $gone['public_id'])]], [count($noted), [$noted[$goneId]['kind'], $noted[$goneId]['made'], $noted[$goneId]['mark']]], 'each is noted beside the config, so that a restored backup does not bring the address back');
ok(!str_contains((string) file_get_contents(Deletions::file()), '@'), 'without the address');
same(0, WaitingCleanup::run($db, $now + 31 * $day)['accounts'], 'again: nothing');
same(1, WaitingCleanup::run($db, $now + 33 * $day)['accounts'], 'two days on, the later one');
WaitingCleanup::run($db, $now + 400 * $day);
same([$stays, $seedWas], [$left(), $seeded()], 'a year on, all who stay are there, and nobody else is touched');

echo "- the note cannot be written\n";
$o->make('no-note');
Deletions::$folder = "$list/nowhere";
try {
    WaitingCleanup::run($db, $now + 31 * $day);
    ok(false, 'it stops');
} catch (SnowDay\Bin\NoteError) {
    ok($o->user('no-note') !== [], 'it stops, and the account is still there');
}
Deletions::$folder = $list;
$o->run("DELETE FROM users WHERE google_sub = 'seed-ow-no-note'");

echo "- in pieces\n";
$o->make('m1');
$o->make('m2');
same([0, false], [($r = WaitingCleanup::run($db, $now + 31 * $day, 0))['accounts'], $r['finished']], 'no time: says so');
same(2, WaitingCleanup::run($db, $now + 31 * $day)['accounts'], 'the next run goes on');

echo "- approved while the job is at work\n";
$o->make('stay-just-now', 'teacher', ['created_at' => $at(-31)]);
$o->admin->beginTransaction();
$o->run("UPDATE users SET approval = 'approved', approved_at = UTC_TIMESTAMP() WHERE google_sub = 'seed-ow-stay-just-now'");
$bin = dirname(__DIR__, 2) . '/bin/clean_waiting.php';
$job = proc_open([PHP_BINARY, $bin], [['file', '/dev/null', 'r'], ['pipe', 'w'], ['pipe', 'w']], $pipes);
// It has seen the account as it was before, and now waits for our lock.
for ($i = 0, $waits = false; $i < 400 && !$waits; $i++) {
    usleep(25_000);
    // Asked as the job's own database user, who may see its own connections.
    $waits = (int) $db->one("SELECT COUNT(*) AS n FROM information_schema.processlist WHERE info LIKE 'SELECT id FROM users WHERE id = % FOR UPDATE' AND id <> CONNECTION_ID()")['n'] > 0;
}
$o->admin->commit();
$said = stream_get_contents($pipes[1]);
same([true, 0], [$waits, proc_close($job)], 'the job waits its turn');
same('approved', $o->user('stay-just-now')['approval'] ?? 'gone', 'asks again, and leaves the account');
ok(str_starts_with((string) $said, 'removed 0 waiting accounts'), 'and says so', $said);

echo "- the command line\n";
$o->make('n-old', 'teacher', ['created_at' => $at(-31)]);
$o->make('n-young', 'teacher', ['created_at' => $at(-29)]);
$o->run('UPDATE users SET created_at = ? WHERE google_sub = ?', [$at(-31), 'seed-ow-stay-paused']);
exec(escapeshellarg(PHP_BINARY) . ' ' . escapeshellarg($bin) . ' 2>&1', $out, $code);
same([0, ['removed 1 waiting accounts, kept 1 that are not for this job, removed 0 old presets and 0 old requests to add Google'], [], true], [$code, $out, $o->user('n-old'), $o->user('n-young') !== []], 'php server/bin/clean_waiting.php');

finish();

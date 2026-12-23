<?php
/* Adults nobody approved go after 30 days, with their address. The clock is moved, not the rows. */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

use SnowDay\Core\{Db, PrivateConfig};
use SnowDay\Owner\WaitingCleanup;

$o = new Office(1);
$db = new Db(PrivateConfig::load(dirname(__DIR__, 2), ''));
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

// Made today, or two days later. The clock then stands 31 days after the first.
$o->make('a-waits');
$o->make('b-parent', 'parent');
$o->make('c-two-days-later', 'teacher', ['created_at' => $at(2)]);
$o->make('d-approved', 'teacher', ['approval' => 'approved', 'approved_via' => 'code', 'approved_at' => $at(0)]);
$o->make('e-by-owner', 'parent', ['approval' => 'approved', 'approved_via' => 'owner', 'approved_at' => $at(0)]);
$o->make('f-was-approved', 'teacher', ['approval' => 'revoked', 'approved_at' => $at(0)]);
$o->make('g-paused', 'teacher', ['status' => 'suspended']);
$o->make('h-student', 'student');
$o->make('i-denied', 'teacher', ['approval' => 'revoked']);
$o->make('j-has-class');
$o->classOf('j-has-class', 'Fir Room');
$o->make('k-was-student', 'teacher');
$o->make('l-denied-late', 'teacher', ['approval' => 'revoked']);
foreach (['k-was-student' => 'owner.account_changed', 'l-denied-late' => 'owner.denied'] as $name => $what) {
    $o->run("INSERT INTO audit_log (actor_role, action, target_type, target_id, created_at) VALUES ('owner', ?, 'user', ?, ?)", [$what, $o->user($name)['id'], $at(20)]);
}
$all = $left();
$print = $o->user('a-waits')['email_hmac'];
$o->run("INSERT INTO role_preassignments (email_hmac, email_hint, role, approval, created_at, expires_at) VALUES (?, 'x', 'teacher', 'approved', ?, ?)", [$print, $at(0), $at(90)]);
$o->run("INSERT INTO role_preassignments (email_hmac, email_hint, role, approval, created_at, expires_at) VALUES (?, 'x', 'teacher', 'approved', ?, ?)", [str_repeat('x', 32), $at(-65), $at(25)]);
$goneId = (int) $o->user('a-waits')['id'];

$done = WaitingCleanup::run($db, $now + 29 * $day);
same([0, $all], [$done['accounts'], $left()], 'after 29 days nobody goes');
same(1, $done['presets'], 'a preset that ran out does');
$done = WaitingCleanup::run($db, $now + 31 * $day);
same(['accounts' => 3, 'presets' => 0, 'finished' => true], $done, 'after 31 days: three');
same(array_values(array_diff($all, ['a-waits', 'b-parent', 'i-denied'])), $left(), 'the waiting teacher, the waiting parent and the denied one; not the one of 29 days, nor any approved adult');
same(0, (int) $o->row("SELECT COUNT(*) AS n FROM users WHERE email LIKE 'a-waits@%'")['n'] + (int) $o->row('SELECT COUNT(*) AS n FROM role_preassignments WHERE email_hmac = ?', [$print])['n'], 'address and fingerprint are gone');
$log = $o->row("SELECT actor_role, actor_id, details FROM audit_log WHERE action = 'user.removed_waiting' AND target_id = ?", [$goneId]);
same(['actor_role' => 'system', 'actor_id' => null, 'details' => null], $log, 'one audit line, a number only');
same(['accounts' => 0, 'presets' => 0, 'finished' => true], WaitingCleanup::run($db, $now + 31 * $day), 'again: nothing');
same(1, WaitingCleanup::run($db, $now + 33 * $day)['accounts'], 'two days on, the later one');
same(2, WaitingCleanup::run($db, $now + 51 * $day)['accounts'], 'the clock starts again when the owner changes or denies an account');
same(['d-approved', 'e-by-owner', 'f-was-approved', 'g-paused', 'h-student', 'j-has-class'], $left(), 'approved now or before, paused, student, with a class: never');
same($seedWas, $seeded(), 'nobody else is touched');

echo "- in pieces\n";
$o->make('m1');
$o->make('m2');
same([0, false], [($r = WaitingCleanup::run($db, $now + 31 * $day, 0))['accounts'], $r['finished']], 'no time: says so');
same(2, WaitingCleanup::run($db, $now + 31 * $day)['accounts'], 'the next run goes on');

echo "- the command line\n";
$o->make('n-old', 'teacher', ['created_at' => $at(-31)]);
$o->make('n-young', 'teacher', ['created_at' => $at(-29)]);
exec(escapeshellarg(PHP_BINARY) . ' ' . escapeshellarg(dirname(__DIR__, 2) . '/bin/clean_waiting.php') . ' 2>&1', $out, $code);
same([0, ['removed 1 waiting accounts and 0 old presets'], [], true], [$code, $out, $o->user('n-old'), $o->user('n-young') !== []], 'php server/bin/clean_waiting.php');

finish();

<?php
/* Classes from before migration 0011 (review 2 of PLAT-80, N1): in doubt a school class, and every doubt is listed by bin/class_kinds.php.
   Usage: SNOWDAY_DEV_NAME=<name> php server/tests/classes/class_kinds_test.php */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

$s = new School();
$run = function (string ...$args) use ($s): array {
    exec('SNOWDAY_CONFIG=' . escapeshellarg($s->config) . ' ' . implode(' ', array_map(escapeshellarg(...), [PHP_BINARY, dirname(__DIR__, 2) . '/bin/class_kinds.php', ...$args])) . ' 2>&1', $out, $code);
    return [$code, implode("\n", $out)];
};
$sql = (string) file_get_contents(dirname(__DIR__, 2) . '/migrations/0011_family_classes.sql');
preg_match('/^INSERT INTO family_classes \(class_id, made_at\)\s+(SELECT .*?);/ms', $sql, $m) ?: throw new LogicException('the statement is not there');
$family = fn (): array => array_column($s->admin->query($m[1])->fetchAll(), 'id');
same(['No class to decide about.', []], [$run()[1], $family()], 'the fake school: teachers only, nothing to decide');

/** A class as from before: without a row in family_classes. */
$class = function (string $owner, string $role, string $name, array $children = []) use ($s): array {
    $b = $s->person($owner, $role);
    // The database gives a number again after its last account is gone: a line about an earlier owner of it is not about this one.
    $s->run("DELETE FROM audit_log WHERE target_type = 'user' AND target_id = ?", [$s->user($owner)['id']]);
    $c = $b->call('POST', '/teacher/classes', ['name' => $name, 'grade' => 2])['json'];
    $s->run('DELETE FROM family_classes WHERE class_id = ?', [$s->idOf($c)]);
    foreach ($children as $child => $more) {
        $s->person($child, 'student', $more);
        $s->run("INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES (?, ?, 'active', UTC_TIMESTAMP())", [$s->idOf($c), $s->user($child)['id']]);
    }
    return $c + ['n' => $s->idOf($c)];
};
$changed = fn (string $who, string $details) => $s->run("INSERT INTO audit_log (actor_role, action, target_type, target_id, details, created_at) VALUES ('owner', 'owner.account_changed', 'user', ?, ?, UTC_TIMESTAMP())", [$s->user($who)['id'], $details]);
$plain = $class('p1', 'parent', 'Plain Den');
$google = $class('p2', 'parent', 'Google Den', ['g1' => []]);
$both = $class('p3', 'parent', 'Shared Den', ['g2' => ['hd' => null, 'email_domain' => null]]);
$s->run("UPDATE users SET auth_type = 'roster', google_sub = NULL, email_hmac = NULL, display_name = 'Tc Kid' WHERE google_sub = 'seed-tc-g2'");
$kid = (int) $s->row('SELECT user_id FROM enrollments WHERE class_id = ?', [$both['n']])['user_id'];
$was = $class('p4', 'parent', 'Was A School');
$changed('p4', '{"role": ["teacher", "parent"]}');
$now = $class('t4', 'teacher', 'Was A Den');
$changed('t4', '{"role": ["parent", "teacher"]}');
$teacher = $class('t5', 'teacher', 'Pine Room', ['g3' => []]);
$changed('t5', '{"class_limit": [2, 5]}');
$paused = $class('p6', 'parent', 'Approved Den');
$changed('p6', '{"approval": ["pending", "approved"]}');

echo "- what the migration decides\n";
same([$plain['n'], $both['n'], $paused['n']], $family(), 'family: a parent\'s class nobody ever renamed the owner of, empty or with children who have nothing of a school');
$s->run("INSERT INTO enrollments (class_id, user_id, status, joined_at, ended_at, end_reason) VALUES (?, ?, 'left', UTC_TIMESTAMP(), UTC_TIMESTAMP(), 'moved')", [$teacher['n'], $kid]);
same([$plain['n'], $paused['n']], $family(), 'a child who was in a teacher\'s class once: a school class');
echo "- what the owner is told\n";
$listed = function () use ($run): array {
    preg_match_all('/^  [a-z0-9]{12}  (\w+)\s+"([^"]+)"/m', $run()[1], $x);
    return array_combine($x[2], $x[1]);
};
// The table is there in this copy, so the script reads it: as the migration would have filled it.
$s->run('INSERT INTO family_classes (class_id, made_at) SELECT id, created_at FROM classes WHERE id IN (?, ?)', [$plain['n'], $paused['n']]);
same(['Google Den' => 'SCHOOL', 'Shared Den' => 'SCHOOL', 'Was A School' => 'SCHOOL', 'Was A Den' => 'SCHOOL'], $listed(), 'after it: a parent\'s classes that became school classes, and every class of somebody whose role was changed');
[$code, $text] = $run();
ok($code === 0 && str_contains($text, 'the role was changed on') && !str_contains($text, 'Pine Room') && !str_contains($text, '@'), 'with the day of the change, no teacher\'s class and no address', $text);
$s->admin->exec('RENAME TABLE family_classes TO family_classes_away');           // as before the migration
try {
    same(['Plain Den' => 'FAMILY', 'Google Den' => 'SCHOOL', 'Shared Den' => 'SCHOOL', 'Was A School' => 'SCHOOL', 'Was A Den' => 'SCHOOL', 'Approved Den' => 'FAMILY'], $listed(), 'before it: also those it would make family classes');
    same([1, true], [$run("--family={$plain['id']}", '--yes')[0], str_contains($run()[1], 'before you migrate')], 'and nothing can be written yet');
} finally {
    $s->admin->exec('RENAME TABLE family_classes_away TO family_classes');
}

echo "- putting one right\n";
$is = fn (array $c): bool => $s->row('SELECT class_id FROM family_classes WHERE class_id = ?', [$c['n']]) !== [];
same([0, false], [$run("--family={$was['id']}")[0], $is($was)], 'without --yes it only says');
same([0, true], [$run("--family={$was['id']}", '--yes')[0], $is($was)], 'an empty class of a parent becomes a family class');
foreach (['with a child in it' => $google, 'of a teacher' => $now] as $what => $c) {
    same([1, false], [$run("--family={$c['id']}", '--yes')[0], $is($c)], "a class $what never does");
}
same([0, false, 1], [$run("--school={$plain['id']}", '--yes')[0], $is($plain), (int) $s->row("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'class.kind_changed' AND target_id = ?", [$plain['n']])['n']], 'a family class becomes a school class, and it is written down');
same([1, 1], [$run('--school=nosuchclass1', '--yes')[0], $run('--school=x', '--family=y')[0]], 'an unknown class, and both at once: refused');
finish();

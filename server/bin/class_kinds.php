<?php
/* Which classes are family classes (a parent's, at home), where the owner's role alone would not tell for sure. For before migration
   0011_family_classes.sql, on a site that has classes already, and for putting one right by hand afterwards.
   Usage: php server/bin/class_kinds.php                             lists every class whose kind is worth a look. Changes nothing
          php server/bin/class_kinds.php --school=<class id> [--yes] it is a school class (also a way out when a school class was taken for a family's)
          php server/bin/class_kinds.php --family=<class id> [--yes] it is a family class. Only a parent's, with nobody in it: a class with children never becomes one
   A class made since 0011 has its kind from the start and is not listed, unless its owner's role was changed.
   Needs: the private config (server/bin/common.php says where). */
declare(strict_types=1);
require __DIR__ . '/data/cli.php';

use SnowDay\Classes\Work;
use SnowDay\Core\Db;

sd_cli(function (): void {
    [$words, $on] = sd_args(['yes', 'dry-run'], ['school', 'family'], $usage = 'Usage: class_kinds.php [--school=<class id> | --family=<class id>] [--yes]');
    [, $db] = sd_open(true);                 // it runs before the first migration too
    if ($words || (isset($on['school']) && isset($on['family']))) {
        throw new RuntimeException($usage);
    }
    $has = fn (string $table): bool => $db->one('SELECT 1 AS y FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?', [$table]) !== null;
    if (!$has('classes')) {
        echo "No class to decide about: the database is empty.\n";
        return;
    }
    $done = $has('family_classes');

    if (isset($on['school']) || isset($on['family'])) {
        $done || throw new RuntimeException('Run the migrations first (migrate). A kind is written down only after that.');
        $toFamily = isset($on['family']);
        $which = (string) ($on['family'] ?? $on['school']);
        $change = function (Db $db, bool $act) use ($which, $toFamily): string {
            $c = preg_match('/^[a-z0-9]{12}$/D', $which) ? $db->one('SELECT id FROM classes WHERE public_id = ?', [$which]) : null;
            $c = $c === null ? null : Work::lockClass($db, (int) $c['id']);
            $c ?? throw new RuntimeException("There is no class $which. Give the 12 signs of its id, as in the list.");
            $is = $db->one('SELECT class_id FROM family_classes WHERE class_id = ?', [$c['id']]) !== null;
            if ($is === $toFamily) {
                return "\"{$c['name']}\" is a " . ($is ? 'family' : 'school') . ' class already.';
            }
            if ($toFamily) {
                $db->one("SELECT id FROM users WHERE id = ? AND role = 'parent'", [$c['owner_user_id']]) ?? throw new RuntimeException("The owner of \"{$c['name']}\" is no parent, so it stays a school class.");
                $db->one('SELECT user_id FROM enrollments WHERE class_id = ? LIMIT 1', [$c['id']]) === null
                    || throw new RuntimeException("\"{$c['name']}\" has or had children, or a child asks to join. Such a class never becomes a family class. The parent makes a new one and deletes this one.");
            }
            if ($act) {
                $toFamily ? $db->run('INSERT INTO family_classes (class_id, made_at) VALUES (?, ?)', [$c['id'], Work::now()]) : $db->run('DELETE FROM family_classes WHERE class_id = ?', [$c['id']]);
                $db->run("INSERT INTO audit_log (actor_role, action, class_id, target_type, target_id, details, created_at) VALUES ('owner', 'class.kind_changed', ?, 'class', ?, ?, ?)",
                    [$c['id'], $c['id'], json_encode(['kind' => $toFamily ? 'family' : 'school']), Work::now()]);
            }
            return "\"{$c['name']}\" " . ($act ? 'is now' : 'would become') . ' a ' . ($toFamily ? 'family' : 'school') . ' class.';
        };
        echo Work::run($db, fn (Db $db): string => $change($db, false)) . "\n";
        if (sd_may_act($on)) {
            echo Work::run($db, fn (Db $db): string => $change($db, true)) . "\n";
        }
        return;
    }

    // What the migration would write: its own statement, so the two can never differ.
    $sql = (string) file_get_contents(__DIR__ . '/../migrations/0011_family_classes.sql');
    preg_match('/^INSERT INTO family_classes \(class_id, made_at\)\s+(SELECT .*?);/ms', $sql, $m) ?: throw new LogicException('0011_family_classes.sql does not look as expected');
    $family = array_flip(array_map(intval(...), $done ? array_column($db->all('SELECT class_id FROM family_classes'), 'class_id') : array_column($db->all($m[1]), 'id')));
    $rows = $db->all("SELECT c.id, c.public_id, c.name, c.status, c.created_at, u.role, u.display_name,
            (SELECT COUNT(*) FROM enrollments e WHERE e.class_id = c.id AND e.status = 'active') AS children,
            (SELECT MAX(l.created_at) FROM audit_log l WHERE l.target_type = 'user' AND l.target_id = u.id
                AND (l.action = 'user.role_changed' OR (l.action = 'owner.account_changed' AND l.details LIKE '%\"role\"%'))) AS changed
        FROM classes c JOIN users u ON u.id = c.owner_user_id WHERE c.status <> 'deleted' ORDER BY c.id");
    $n = 0;
    foreach ($rows as $c) {
        $is = isset($family[(int) $c['id']]);
        // A parent's class before the migration, a kind that does not fit the owner's role, or an owner whose role was changed at any time.
        if ($c['changed'] === null && ($done ? $is === ($c['role'] === 'parent') : $c['role'] !== 'parent')) {
            continue;
        }
        $n++ === 0 && print($done ? "Look at these classes. Each has its kind already:\n" : "Look at these classes before you migrate. The migration would make them:\n");
        echo sprintf("  %s  %-6s  \"%s\", %s, made %s UTC, %d children in it. Owner: %s, a %s%s\n", $c['public_id'], $is ? 'FAMILY' : 'SCHOOL', $c['name'], $c['status'], $c['created_at'], $c['children'], $c['display_name'], $c['role'],
            $c['changed'] === null ? '' : "; the role was changed on {$c['changed']} UTC");
    }
    if ($n === 0) {
        echo "No class to decide about.\n";
        return;
    }
    echo "In doubt a class is a SCHOOL class: its children play on as before. If a kind is wrong, change it after the migration:\n"
        . "  class_kinds --school=<id> --yes    or    class_kinds --family=<id> --yes (only with nobody in it)\n";
});

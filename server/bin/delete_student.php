<?php
/* Deletes one child for good: the account and every row about them. There is no undo; export first if somebody may want a copy.
   Usage: php server/bin/delete_student.php <child's id> [--yes] [--dry-run]
          php server/bin/delete_student.php <class id, code or name> "<the child's name in the game>" [--yes] [--dry-run]
          php server/bin/delete_student.php --again [--yes]     after a backup was put back (restore.sh does it): deletes everybody who had been deleted since
                                                                [--list=<another site's deletions.log>]
   Without --yes it only says what it would do. What stays, and why, is printed at the end (and in data/ChildData.php). */
declare(strict_types=1);
require __DIR__ . '/data/cli.php';

use SnowDay\Bin\{ChildData, ClassData, Deletions};

sd_cli(function (): void {
    $usage = 'Usage: delete_student.php <child id | class "name"> [--yes] [--dry-run], or --again [--yes]';
    [$words, $on] = sd_args(['yes', 'dry-run', 'again'], ['list'], $usage);
    [, $db] = sd_open();

    if (isset($on['again'])) {
        $words === [] || throw new RuntimeException($usage);
        sd_refuse_unmapped($db);
        if (isset($on['list']) && !is_file((string) $on['list'])) {
            throw new RuntimeException("There is no file {$on['list']}");
        }
        $due = [];
        foreach (Deletions::all(isset($on['list']) ? [(string) $on['list']] : []) as $line) {
            $table = $line['kind'] === 'class' ? 'classes' : 'users';
            $row = $db->one("SELECT id, public_id, created_at FROM $table WHERE id = ?", [$line['id']]);
            // After a restore the database counts on from an older number, so somebody new can have it. The mark tells them apart.
            if ($row !== null && hash_equals($line['mark'], hash('sha256', $row['public_id']))) {
                $due["{$line['kind']} {$row['public_id']}"] = $line + ['public_id' => $row['public_id']];
            }
        }
        echo count($due) . " deleted before and back again:\n" . implode('', array_map(fn ($k) => "  $k\n", array_keys($due)));
        if (!$due || !sd_may_act($on)) {
            return;
        }
        $left = [];
        foreach ($due as $what => $line) {
            if ($line['kind'] === 'class') {
                ClassData::archive($db, $line['id'], time(), 'owner');
                ClassData::markDeleted($db, $line['id'], time(), 'owner');
                ClassData::purge($db, $line['id'], 600, time(), 'owner') || throw new RuntimeException('Time ran out. Run it again.');
                $db->one('SELECT id FROM classes WHERE id = ?', [$line['id']]) === null || $left[] = $what;
                continue;
            }
            if ($db->one('SELECT id FROM users WHERE id = ?', [$line['id']]) !== null) {          // not gone with their class just now
                sd_print_removed(ChildData::delete($db, $line['id'], 'after_restore', time()));
            }
            $left = [...$left, ...array_map(fn ($l) => "$what: $l", sd_left($db, $line['id'], $line['public_id']))];
        }
        if ($left) {
            throw new RuntimeException("Deleted again, but something still names them. Tell the developer:\n  " . implode("\n  ", $left));
        }
        echo "Deleted again, and nothing is left of them.\n";
        return;
    }

    if (count($words) < 1 || count($words) > 2) {
        throw new RuntimeException($usage);
    }
    $child = ChildData::find($db, ...$words);
    $id = (int) $child['id'];
    echo 'DELETE FOR GOOD: ' . ChildData::describe($db, $child) . "\nRows about this child:\n";
    sd_print_counts(ChildData::count($db, $id));
    sd_refuse_unmapped($db);
    if (!sd_may_act($on)) {
        return;
    }
    sd_print_removed(ChildData::delete($db, $id, 'request', time()));
    sd_note_request($db, 'delete_student', 'user', $id, time());
    $left = sd_left($db, $id, $child['public_id']);
    if ($left) {
        throw new RuntimeException("Deleted, but something still names this child. Tell the developer:\n  " . implode("\n  ", $left));
    }
    echo "\nDeleted, and looked for in every table: nothing is left but\n"
        . "  - the note that number $id was deleted (audit_log, data_requests, deletions.log), with no name: needed to delete again after a restore\n"
        . "  - the server's own log files, which say that number $id made calls; they go after 14 days\n"
        . "  - backups made before now; the oldest goes after about 60 days\n"
        . "  - copies you made yourself outside " . Deletions::folder() . "/exports\n"
        . "The game in the child's browser keeps its copy until somebody signs out there.\n";
});

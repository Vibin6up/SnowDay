<?php
/* Deletes one class for good, now, without the 30 days in which it could come back.
   Usage: php server/bin/delete_class.php <class id, code or name> [--yes] [--dry-run]
   Children with a Google account keep account, coins and character, and are in no class then; use delete_student.php for them.
   Children who sign in with pictures exist only in their class and are deleted with it, unless they were in another one. */
declare(strict_types=1);
require __DIR__ . '/data/cli.php';

use SnowDay\Bin\ClassData;

sd_cli(function (): void {
    $usage = 'Usage: delete_class.php <class id, code or name> [--yes] [--dry-run]';
    [$words, $on] = sd_args(['yes', 'dry-run'], [], $usage);
    count($words) === 1 || throw new RuntimeException($usage);
    [, $db] = sd_open();
    $class = ClassData::find($db, $words[0]);
    $id = (int) $class['id'];
    echo "DELETE FOR GOOD: the class \"{$class['name']}\" (id {$class['public_id']}, {$class['status']})\n";
    $n = fn (string $sql): int => (int) $db->one("SELECT COUNT(*) AS n FROM $sql", [$id])['n'];
    sd_print_counts(['children in it now' => $n("enrollments WHERE class_id = ? AND status = 'active'"), 'accounts that go with it' => count(ClassData::goesWith($db, $id)),
        'answers' => $n('answer_events WHERE class_id = ?'), 'games' => $n('game_sessions WHERE class_id = ?'), 'daily totals' => $n('daily_skill_stats WHERE class_id = ?')]);
    if (!sd_may_act($on)) {
        return;
    }
    $now = time();
    ClassData::archive($db, $id, $now, 'owner');            // sends the children out properly; nothing when it is archived already
    ClassData::markDeleted($db, $id, $now, 'owner');
    if (!ClassData::purge($db, $id, 600, $now, 'owner')) {
        throw new RuntimeException('Time ran out. The class is closed for everybody; run this again, or leave the rest to the nightly job.');
    }
    sd_note_request($db, 'delete_class', 'class', $id, $now);
    sd_print_removed(ClassData::$files);
    echo "\nDeleted. What stays: lines in the record of changes with the class's number and no name, and backups made before now (about 60 days).\n";
});

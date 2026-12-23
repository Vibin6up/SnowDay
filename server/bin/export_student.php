<?php
/* Everything stored about one child, for a parent or a school that asks: one JSON file and a summary in plain words.
   Usage: php server/bin/export_student.php <child's id> [--yes] [--dry-run] [--out=<folder>]
          php server/bin/export_student.php <class id, code or name> "<the child's name in the game>" [--yes] ...
   Without --yes it only says what it would do. The files go to exports/ beside the private config. Give them to the school in
   a safe way and delete them afterwards. */
declare(strict_types=1);
require __DIR__ . '/data/cli.php';

use SnowDay\Bin\ChildData;

sd_cli(function (): void {
    $usage = 'Usage: export_student.php <child id | class "name"> [--yes] [--dry-run] [--out=folder]';
    [$words, $on] = sd_args(['yes', 'dry-run'], ['out'], $usage);
    if (count($words) < 1 || count($words) > 2) {
        throw new RuntimeException($usage);
    }
    [$config, $db] = sd_open();
    $child = ChildData::find($db, ...$words);
    $id = (int) $child['id'];
    echo 'Export everything about ' . ChildData::describe($db, $child) . ":\n";
    sd_print_counts(ChildData::count($db, $id));
    if (!sd_may_act($on)) {
        return;
    }
    $all = ChildData::collect($db, $id);
    $name = 'student-' . $child['public_id'] . '-' . gmdate('Ymd-His');
    $about = ['what' => 'Everything Snow Day stores about one child', 'made_at' => gmdate('Y-m-d H:i:s') . ' UTC', 'times' => 'All times are UTC',
        'left_out' => 'Sign-in keys and fingerprints (they are secrets, not information), internal numbers, who among the staff made a change, and counters of recent tries'];
    $files = [sd_export_file($config, $on, "$name.json", sd_json(['about' => $about, 'data' => $all])),
        sd_export_file($config, $on, "$name.txt", "What Snow Day stores about one child\nMade {$about['made_at']}\n\n" . ChildData::summary($all) . "\nThe file $name.json has every entry.\n")];
    $db->run("INSERT INTO audit_log (actor_role, action, target_type, target_id, created_at) VALUES ('owner', 'student.exported', 'user', ?, ?)", [$id, gmdate('Y-m-d H:i:s')]);
    sd_note_request($db, 'export', 'user', $id, time());
    echo "\nWritten:\n  " . implode("\n  ", $files) . "\nHand them over and delete them. The nightly job removes them after " . SnowDay\Bin\Exports::KEEP_DAYS . " days; deleting the child removes them at once.\n";
});

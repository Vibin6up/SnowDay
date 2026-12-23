<?php
/* Everything stored about one class and its children, as one JSON file.
   Usage: php server/bin/export_class.php <class id, code or name> [--yes] [--dry-run] [--out=<folder>]
   Children who are in the class now come with everything; children who left with what belongs to this class only. */
declare(strict_types=1);
require __DIR__ . '/data/cli.php';

use SnowDay\Bin\ClassData;

sd_cli(function (): void {
    ini_set('memory_limit', '512M');
    $usage = 'Usage: export_class.php <class id, code or name> [--yes] [--dry-run] [--out=folder]';
    [$words, $on] = sd_args(['yes', 'dry-run'], ['out'], $usage);
    count($words) === 1 || throw new RuntimeException($usage);
    [$config, $db] = sd_open();
    $class = ClassData::find($db, $words[0]);
    $id = (int) $class['id'];
    echo "Export the class \"{$class['name']}\" (id {$class['public_id']}, {$class['status']}):\n";
    sd_print_counts(array_column($db->all("SELECT CONCAT('children: ', status) AS what, COUNT(*) AS n FROM enrollments WHERE class_id = ? GROUP BY status", [$id]), 'n', 'what'));
    if (!sd_may_act($on)) {
        return;
    }
    $file = sd_export_file($config, $on, 'class-' . $class['public_id'] . '-' . gmdate('Ymd-His') . '.json',
        sd_json(['about' => ['what' => 'Everything Snow Day stores about one class', 'made_at' => gmdate('Y-m-d H:i:s') . ' UTC']] + ClassData::collect($db, $class)));
    ClassData::log($db, 'owner', 'class.exported', $id, time());
    sd_note_request($db, 'export', 'class', $id, time());
    echo "\nWritten:\n  $file\nHand it over and delete it. The nightly job removes it after " . SnowDay\Bin\Exports::KEEP_DAYS . " days; deleting the class, or a child in it, removes it at once.\n";
});

<?php
/* Fill the LOCAL database with the fake school of server/seed/school.php. Replaces what is in the tables it fills.
   Usage: php server/bin/seed.php [--today=2027-01-15] [--seed=1225]
   --today pins the date (the clock then reads 15:00), so two runs give the same rows. */
declare(strict_types=1);
require __DIR__ . '/common.php';
require __DIR__ . '/../src/autoload.php';
require __DIR__ . '/../seed/school.php';

sd_cli(function (): void {
    ini_set('memory_limit', '512M');
    $config = sd_config();
    if ($config['env'] !== 'local') {
        throw new RuntimeException('Seed data replaces real rows, so it only loads when the config says env = local.');
    }
    $opt = getopt('', ['today:', 'seed:']);
    $now = new DateTimeImmutable(isset($opt['today']) ? $opt['today'] . ' 15:00' : 'now', new DateTimeZone(SEED_TZ));
    $catalog = SnowDay\Settings\SkillList::withK(json_decode((string) file_get_contents(__DIR__ . '/../catalog.json'), true, 32, JSON_THROW_ON_ERROR));
    $data = seed_school($catalog, $now, (int) ($opt['seed'] ?? 1225));

    $pdo = sd_pdo($config, 'migrate');
    $have = [];
    foreach ($pdo->query('SELECT table_name AS t, column_name AS c FROM information_schema.columns WHERE table_schema = DATABASE()') as $r) {
        $have[$r['t']][$r['c']] = true;
    }
    if (!isset($have['users'])) {
        throw new RuntimeException('The database has no tables yet. Run the migrations first (python3 server/dev.py migrate).');
    }
    // Name every mismatch at once, so a schema change shows exactly what to fix in seed/school.php.
    $wrong = [];
    foreach ($data as $table => $rows) {
        if (!isset($have[$table])) {
            $wrong[] = "table $table";
            continue;
        }
        foreach (array_keys($rows[0]) as $column) {
            if (!isset($have[$table][$column])) {
                $wrong[] = "$table.$column";
            }
        }
    }
    if ($wrong) {
        throw new RuntimeException('The database has no ' . implode(', ', $wrong) . '. Update server/seed/school.php to the schema.');
    }

    $pdo->exec('SET FOREIGN_KEY_CHECKS = 0');       // only so the old rows can go in any order; back on for the inserts
    // The totals too: account numbers begin again, and a new child must not find an old one's.
    foreach ([...array_keys($data), 'answer_details', 'daily_skill_stats', 'daily_student_stats', 'daily_game_stats', 'skill_state'] as $table) {
        $pdo->exec("TRUNCATE TABLE `$table`");
    }
    $pdo->exec('SET FOREIGN_KEY_CHECKS = 1');
    $pdo->beginTransaction();
    foreach ($data as $table => $rows) {
        $columns = array_keys($rows[0]);
        $one = '(' . implode(',', array_fill(0, count($columns), '?')) . ')';
        foreach (array_chunk($rows, 500) as $chunk) {
            $pdo->prepare("INSERT INTO `$table` (`" . implode('`,`', $columns) . '`) VALUES ' . implode(',', array_fill(0, count($chunk), $one)))
                ->execute(array_merge(...array_map('array_values', $chunk)));
        }
        printf("%-17s %6d rows\n", $table, $pdo->query("SELECT COUNT(*) FROM `$table`")->fetchColumn());
    }
    $pdo->commit();
});

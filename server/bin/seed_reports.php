<?php
/* Add the two report classes of server/seed/reports.php to the LOCAL database, or make them anew. Touches nothing else.
   Usage: php server/bin/seed_reports.php [--today=2027-01-15] [--seed=1225] [--remove] */
declare(strict_types=1);
require __DIR__ . '/common.php';
require __DIR__ . '/../seed/reports.php';

sd_cli(function (): void {
    ini_set('memory_limit', '512M');
    $config = sd_config();
    if ($config['env'] !== 'local') {
        throw new RuntimeException('Made-up classes only load when the config says env = local.');
    }
    $opt = getopt('', ['today:', 'seed:', 'remove']);
    $pdo = sd_pdo($config, 'migrate');
    if (isset($opt['remove'])) {
        seed_reports_remove($pdo);
        echo "the two report classes are gone\n";
        return;
    }
    $got = seed_reports($pdo, new DateTimeImmutable(isset($opt['today']) ? $opt['today'] . ' 15:00' : 'now', new DateTimeZone(SEED_TZ)), (int) ($opt['seed'] ?? 1225));
    echo "2 classes, 51 children, {$got['answers']} answers. Sign in as seed-report-teacher.\n"
        . ($got['k'] ? '' : "This copy has no question level K yet, so seed-report-001 is on grade 1 ELA. Run it again when it has.\n");
});

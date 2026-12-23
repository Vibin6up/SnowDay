<?php
/* See or change the site-wide feature flags, until the owner's console can (server/src/Core/Flags.php lists them).
   Usage: php server/bin/flags.php                          show all
          php server/bin/flags.php accounts_mode optional   change one
   Locally: SNOWDAY_CONFIG=~/.local/share/snowday-dev/<name>/config.php php server/bin/flags.php */
declare(strict_types=1);
require __DIR__ . '/data/cli.php';

sd_cli(function (): void {
    global $argv;
    $flags = new SnowDay\Core\Flags(sd_open()[1]);
    if (count($argv) === 3) {
        if (!array_key_exists($argv[1], $flags->all())) {
            throw new RuntimeException("There is no switch called \"$argv[1]\". Nothing was changed. The switches: " . implode(', ', array_keys($flags->all())));
        }
        try {
            $flags->set($argv[1], $argv[2]);
        } catch (PDOException $e) {
            throw SnowDay\Core\Db::isMissingTable($e) ? new RuntimeException('Run the migrations first (server/bin/migrate.php).') : $e;
        }
    } elseif (count($argv) !== 1) {
        throw new RuntimeException('Give a flag and a value, or nothing to see them all.');
    }
    foreach ($flags->all() as $name => $value) {
        printf("%-26s %s\n", $name, is_bool($value) ? ($value ? 'on' : 'off') : ($value === '' ? '(none)' : $value));
    }
});

<?php
/* Is this site set up rightly? Looks at the private config, the database and the host's programs, and says in plain words what is still to do.
   Changes nothing and never prints a password or a key. "sh switch.sh check" and "sh switch.sh migrate" run it.
   Usage: php server/bin/check_setup.php            exits 1 while something is to do
          php server/bin/check_setup.php --newest   only: the newest change the database has had, or nothing (for link_live.sh)
          php server/bin/check_setup.php --site     only: does the release fit the config? Prints its env (for link_live.sh) */
declare(strict_types=1);
require __DIR__ . '/common.php';

sd_cli(function (): void {
    global $argv;
    $todo = 0;
    $say = function (string $kind, string $text) use (&$todo): void {
        $todo += (int) ($kind === 'TO DO');
        printf("%-6s %s\n", $kind, $text);
    };
    $c = sd_config();                        // stops when the release and the config do not belong together
    $env = (string) ($c['env'] ?? '');
    if (($argv[1] ?? '') === '--site') {
        echo "$env\n";
        return;
    }
    if (($argv[1] ?? '') === '--newest') {
        $pdo = sd_pdo($c);
        sd_own_database($pdo, sd_site($c));
        try {
            echo $pdo->query('SELECT name FROM schema_migrations ORDER BY version DESC LIMIT 1')->fetchColumn() ?: '', "\n";
        } catch (PDOException $e) {
            $e->getCode() === '42S02' ? print "\n" : throw $e;
        }
        return;
    }
    $file = (string) realpath(getenv('SNOWDAY_CONFIG') ?: dirname(__DIR__, 2) . '/snowday-private/config.php');
    $open = fn (mixed $v): bool => !is_string($v) || trim($v) === '' || str_contains($v, 'CHANGE_ME') || str_contains($v, 'example.test');
    in_array($env, ['staging', 'production'], true) ? $say('ok', "this is the " . ($env === 'staging' ? 'PRACTICE' : 'REAL') . " site (env: $env)") : $say('TO DO', '"env" must be staging (practice) or production (the real site)');
    $site = sd_site($c);
    preg_match('~^https://[a-z0-9-]+(\.[a-z0-9-]+)+$~D', (string) ($c['origins'][0] ?? '')) && !$open($c['origins'][0])
        ? $say('ok', "its address is https://$site") : $say('TO DO', '"origins": type the address of this site, like https://game.example, with nothing after it');
    if ($file !== '') {
        foreach ([[dirname($file), 0700, '700'], [$file, 0600, '600']] as [$path, $want, $text]) {
            (fileperms($path) & 0777 & ~$want) === 0 ? $say('ok', "only you can open $path") : $say('TO DO', "others could open $path. Type: chmod $text $path");
        }
    }
    $keys = array_filter(['email_pepper', 'ip_pepper', 'csrf_key'], fn (string $k): bool => $open($c[$k] ?? null) || strlen($c[$k]) < 32);
    $keys ? $say('TO DO', implode(', ', $keys) . ': 32 or more random characters each') : $say('ok', 'the three random keys are there');
    $mail = (string) ($c['owner_email'] ?? '');
    !$open($mail) && preg_match('/^[^@\s]+@[^@\s]+\.[^@\s]+$/D', $mail) ? $say('ok', 'the owner\'s address is filled in') : $say('TO DO', '"owner_email": the Google address you sign in with');
    require_once __DIR__ . '/../src/Classes/ZoneNames.php';
    $zone = SnowDay\Classes\ZoneNames::tidy($c['default_tz'] ?? 'America/Indiana/Indianapolis');
    $zone !== null ? $say('ok', "a new school day begins at midnight in $zone") : $say('TO DO', '"default_tz" must be the name of a time zone, such as America/New_York');
    // The database, as both users.
    $db = is_array($c['db'] ?? null) ? $c['db'] : [];
    $blank = array_filter(['dsn', 'user', 'password', 'migrate_user', 'migrate_password'], fn (string $k): bool => $open($db[$k] ?? null));
    if ($blank) {
        $say('TO DO', 'the database: fill in ' . implode(', ', $blank) . '. With one database user, type the same name and password twice');
    } elseif (!preg_match('/^mysql:(?:[a-z_]+=[^;]*;)*dbname=([^;]+)/', $db['dsn'], $named)) {
        $say('TO DO', '"dsn" must look like mysql:host=localhost;dbname=NAME;charset=utf8mb4. Change only the word after dbname=');
    } else {
        foreach (['app' => 'user / password', 'migrate' => 'migrate_user / migrate_password'] as $as => $words) {
            try {
                $pdo = sd_pdo($c, $as);
                $there = sd_database_site($pdo);
                if ($there !== null && $there !== $site) {
                    $say('TO DO', "the database $named[1] belongs to $there. Each site has its own: correct dbname= in \"dsn\". If $named[1] is the right name, $there took it while it was empty: docs/RELEASE.md, part 4, \"belongs to\"");
                    break;
                }
                $say('ok', "the database $named[1] opens with $words" . ($there === null && $pdo->query("SELECT 1 FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'users'")->fetchColumn() ? ". It HAS DATA, but no site is written in it: \"migrate\" will give it to $site. Is $named[1] really the one of $site?"
                    : ($there === null ? ". It is new: \"migrate\" will give it to $site. Is $named[1] the one you made for $site?" : '')));
            } catch (PDOException $e) {
                $say('TO DO', match ((int) ($e->errorInfo[1] ?? $e->getCode())) {
                    1045, 1698 => "the database refuses $words: the name or the password is not right",
                    1044, 1049 => "there is no database with that name for $words: look at dbname= in \"dsn\"",
                    2002, 2005, 2006 => 'no database answers at the place that "dsn" names: leave host=localhost unless the panel shows another',
                    default => "the database does not open with $words: " . $e->getMessage(),
                });
            }
        }
    }
    $id = (string) ($c['google_client_id'] ?? '');
    preg_match('/^\d+-[\w-]+\.apps\.googleusercontent\.com$/D', $id) ? $say('ok', 'the Google client ID looks right')
        : $say('note', 'there is no Google client ID yet. The game works, but no grown-up can sign in, so no class can be made: docs/RELEASE.md, part 1B');
    // What the night jobs need of the host.
    $found = fn (string ...$names): bool => array_filter($names, function (string $n): bool {
        foreach (explode(':', (getenv('PATH') ?: '/usr/local/bin:/usr/bin:/bin')) as $dir) {
            if ($dir !== '' && @is_executable("$dir/$n")) {
                return true;
            }
        }
        return false;
    }) !== [];
    $gone = array_keys(array_filter(['mysqldump' => !$found('mariadb-dump', 'mysqldump'), 'mysql' => !$found('mariadb', 'mysql'), 'openssl' => !$found('openssl'), 'gzip' => !$found('gzip'), 'bash' => !$found('bash')]));
    $gone ? $say('TO DO', 'backups need these programs, and the host does not show them: ' . implode(', ', $gone) . '. Ask its support') : $say('ok', 'the programs for backups are there');
    function_exists('proc_open') || $say('note', 'PHP may not start other programs here: use the cron kind "Custom" for the backup (server/RUNBOOK.md, "Every night")');
    is_file(dirname($file) . '/backup.key') ? $say('ok', 'there is a backup key. Keep a copy in your password manager') : $say('note', 'there is no backup.key: backups will not be encrypted. "sh switch.sh setup" makes one');
    // The links of the night jobs, and what is live: a "live" that was cut off in the middle leaves them apart.
    $home = getenv('SNOWDAY_HOME') ?: (getenv('HOME') ?: '');
    $link = $home . '/' . ($env === 'staging' ? 'practice' : 'snowday') . '-app';
    $live = '';
    foreach (glob(dirname(__DIR__, 2) . '/public_html/{,*/,*/*/}.htaccess', GLOB_BRACE) ?: [] as $rules) {
        preg_match('~^\s*RewriteRule \^\(\.\*\)\$ releases/([\w.-]+)/\$1 \[L\]~m', (string) @file_get_contents($rules), $m) && $live = $m[1];
    }
    if ($home !== '' && $live !== '') {
        $to = (string) realpath($link);
        dirname($to) === dirname(__DIR__, 2) && ($to === dirname(__DIR__, 2) . "/snowday-app-$live" || is_file("$to/bin/link_live.sh") && !array_diff(array_map('basename', glob(dirname(__DIR__, 2) . "/snowday-app-$live/migrations/*.sql") ?: []), array_map('basename', glob("$to/migrations/*.sql") ?: [])))
            ? $say('ok', "the night jobs run $to") : $say('note', "$live is live, but the night jobs do not run it. Type: sh switch.sh links");
    }
    echo $todo ? "\n$todo thing(s) TO DO in $file, then run this again.\n" : "\nREADY\n";
    if ($todo) {
        exit(1);
    }
});

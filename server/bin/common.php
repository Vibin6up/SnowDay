<?php
/* Shared by the command-line tools (and, for the config guard, the API): find the private config, open the database. */
declare(strict_types=1);

/** Is this config file somewhere it could be published? $server is the folder holding bin/, whatever it is called. */
function sd_config_is_exposed(string $config, string $server): bool
{
    $inside = fn (string $folder): bool => str_starts_with($config, rtrim($folder, '/') . '/');
    // On the host the parent folder is the home folder, where the config belongs. It is only a danger in a checkout.
    // (.git is a file, not a folder, in a git worktree.)
    $parent = dirname($server);
    return $inside($server) || (file_exists($parent . '/.git') && $inside($parent));
}

/** The private config. SNOWDAY_CONFIG wins; otherwise the production place, above the web root: beside the code, or in the home folder. */
function sd_config(): array
{
    // The same places in the same order as Core\PrivateConfig: cron may have no HOME, so beside the code comes first.
    $path = getenv('SNOWDAY_CONFIG') ?: dirname(__DIR__, 2) . '/snowday-private/config.php';
    if (!getenv('SNOWDAY_CONFIG') && !is_file($path)) {
        $path = (getenv('HOME') ?: '') . '/snowday-private/config.php';
    }
    $real = realpath($path);
    if ($real === false) {
        throw new RuntimeException('No config file. Local: run "python3 server/dev.py up". Host: see server/README.md.');
    }
    if (sd_config_is_exposed($real, dirname(__DIR__))) {
        throw new RuntimeException('The config file is inside the server or project folder. Move it out: this repository is public.');
    }
    return require $real;
}

/** Open the database as the "app" user (data only) or the "migrate" user (may change tables). */
function sd_pdo(array $config, string $as = 'app'): PDO
{
    $db = $config['db'];
    [$user, $password] = $as === 'migrate'
        ? [$db['migrate_user'], $db['migrate_password']]
        : [$db['user'], $db['password']];
    $pdo = new PDO($db['dsn'], $user, $password, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::ATTR_TIMEOUT => 5,
    ]);
    $pdo->exec("SET time_zone = '+00:00'");
    return $pdo;
}

/** Run a file of several SQL statements. Every result is read, because an error in a later statement only shows there. */
function sd_run_sql_file(PDO $pdo, string $file): void
{
    // A real prepared statement holds one statement only, so this one call goes out as plain text.
    $pdo->setAttribute(PDO::ATTR_EMULATE_PREPARES, true);
    try {
        $st = $pdo->query((string) file_get_contents($file));
        while ($st->nextRowset()) {
        }
        $st->closeCursor();
    } finally {
        $pdo->setAttribute(PDO::ATTR_EMULATE_PREPARES, false);
    }
}

/** Command-line entry: run $main, print a plain message and exit 1 when it fails. */
function sd_cli(callable $main): never
{
    if (PHP_SAPI !== 'cli') {
        http_response_code(404);
        exit;
    }
    try {
        $main();
        exit(0);
    } catch (Throwable $e) {
        fwrite(STDERR, 'error: ' . $e->getMessage() . "\n");
        exit(1);
    }
}

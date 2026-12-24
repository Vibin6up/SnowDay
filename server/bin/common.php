<?php
/* Shared by the command-line tools (and, for the config guard, the API): find the private config, open the database. */
declare(strict_types=1);

/** Did a person start this, in an SSH window or at a screen? The timetable has neither. (backup.sh asks the same and passes it on.) */
function sd_by_hand(): bool
{
    if (getenv('SD_BY_HAND') !== false) {
        return getenv('SD_BY_HAND') === '1';
    }
    return getenv('SSH_CONNECTION') || getenv('SSH_TTY') || (defined('STDIN') && @stream_isatty(STDIN)) || (defined('STDOUT') && @stream_isatty(STDOUT));
}

/** Is this config file somewhere it could be published? $server is the folder holding bin/, whatever it is called. */
function sd_config_is_exposed(string $config, string $server): bool
{
    $inside = fn (string $folder): bool => str_starts_with($config, rtrim($folder, '/') . '/');
    // On the host the parent folder is the home folder, where the config belongs. It is only a danger in a checkout.
    // (.git is a file, not a folder, in a git worktree.)
    $parent = dirname($server);
    return $inside($server) || (file_exists($parent . '/.git') && $inside($parent));
}

/*
 * Two sites live in one hosting account: the practice site and the real one. Nothing may work on the other one's data, so three things
 * must agree, whoever starts a script and from wherever:
 *   - the release (release.json beside src/, written by tools/release/release.py) is a practice release or a real one;
 *   - "env" in the private config is staging or production. A release never uses a config that does not lie beside it;
 *   - the database carries the name of its site, the address in "origins": migrate.php writes it down the first time (app_kv, "site.name").
 * A local copy ("env" local) has no name and is not checked.
 */

/** Is this server folder a release, and which kind? null in a checkout. @return array{release:string, practice:bool}|null */
function sd_release(string $server): ?array
{
    if (!is_file("$server/release.json")) {
        return null;
    }
    $r = json_decode((string) file_get_contents("$server/release.json"), true);
    if (!is_array($r) || !isset($r['release'], $r['practice'])) {
        throw new RuntimeException("$server/release.json cannot be read, so nobody can say whose release this is. Install it again.");
    }
    return ['release' => (string) $r['release'], 'practice' => (bool) $r['practice']];
}

/** Why this release may not work with a config of this kind, or null. */
function sd_wrong_env(string $server, string $env): ?string
{
    $r = sd_release($server);
    if ($r === null || $env === 'local' || $env === ($r['practice'] ? 'staging' : 'production')) {
        return null;
    }
    return $r['practice']
        ? "{$r['release']} is a PRACTICE release, but the config beside it belongs to the REAL site (\"env\" is $env). Nothing was changed. The practice site needs its own app folder: docs/RELEASE.md, part 1."
        : "{$r['release']} is a release for the REAL site, but the config beside it belongs to the PRACTICE site (\"env\" is $env). Nothing was changed. The real site needs its own app folder: docs/RELEASE.md, part 1.";
}

/** The name of the site: its address without https://. "" for a local copy. */
function sd_site(array $config): string
{
    return ($config['env'] ?? '') === 'local' ? '' : (string) preg_replace('~^https?://~', '', (string) ($config['origins'][0] ?? ''));
}

/** The name written in the database, or null: a new one, a local one, or one from before names were written. */
function sd_database_site(PDO $pdo): ?string
{
    try {
        $name = $pdo->query("SELECT v FROM app_kv WHERE k = 'site.name'")->fetchColumn();
        return $name === false ? null : (string) $name;
    } catch (PDOException $e) {
        return $e->getCode() === '42S02' ? null : throw $e;
    }
}

/** Stops when the database belongs to another site, or, unless $newToo, when no site is written in it. */
function sd_own_database(PDO $pdo, string $site, bool $newToo = true): void
{
    $there = $site === '' ? null : sd_database_site($pdo);
    if ($there === null && $site !== '' && !$newToo) {
        throw new RuntimeException("No site is written in this database, so nobody can say that it is the one of $site. Nothing was changed. Type: sh switch.sh migrate (docs/RELEASE.md, part 4, \"belongs to\")");
    }
    if ($there !== null && $there !== $site) {
        throw new RuntimeException("This database belongs to $there, but this config is for $site. Nothing was changed. Look at dbname= in \"dsn\" in the private config: each site has a database of its own."
            . " If the name there is right, $there took this database while it was empty: docs/RELEASE.md, part 4, \"belongs to\".");
    }
}

/** The private config. SNOWDAY_CONFIG wins; otherwise the production place, above the web root: beside the code, or in the home folder. */
function sd_config(): array
{
    // The same places in the same order as Core\PrivateConfig: cron may have no HOME, so beside the code comes first.
    $path = getenv('SNOWDAY_CONFIG') ?: dirname(__DIR__, 2) . '/snowday-private/config.php';
    $release = sd_release(dirname(__DIR__)) !== null;       // the home folder's config may be the other site's
    if (!getenv('SNOWDAY_CONFIG') && !is_file($path) && !$release) {
        $path = (getenv('HOME') ?: '') . '/snowday-private/config.php';
    }
    $real = realpath($path);
    if ($real === false) {
        throw new RuntimeException($release ? "There is no config for this site: $path. docs/RELEASE.md, part 1, makes it." : 'No config file. Local: run "python3 server/dev.py up". Host: see server/README.md.');
    }
    if (sd_config_is_exposed($real, dirname(__DIR__))) {
        throw new RuntimeException('The config file is inside the server or project folder. Move it out: this repository is public.');
    }
    try {
        $config = require $real;
    } catch (ParseError $e) {
        throw new RuntimeException("$real cannot be read: a quote mark or a comma is missing near line {$e->getLine()}, or in the line above it. Compare it with the copy in your password manager.");
    }
    if (!is_array($config)) {
        throw new RuntimeException("$real is empty or no config. Put back the copy from your password manager, or delete the file and type: sh switch.sh setup ADDRESS");
    }
    $wrong = sd_wrong_env(dirname(__DIR__), (string) ($config['env'] ?? ''));
    return $wrong === null ? $config : throw new RuntimeException($wrong);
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

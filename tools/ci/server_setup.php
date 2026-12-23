<?php
/* For the automatic checks only: make the database and its two users on a throwaway server, and write a private config.
   Usage: php tools/ci/server_setup.php <config file to write, outside the checkout>
   It does what server/dev.py does with "make_users" and "write_config", for a database that is already running.
   The database admin comes from CI_DB_PORT (3306), CI_DB_ADMIN_DSN, CI_DB_ADMIN_USER (root) and CI_DB_ADMIN_PASSWORD
   (empty, as on the throwaway server). Every password and key it writes is random and lasts for one run. */
declare(strict_types=1);

$out = $argv[1] ?? '';
if ($out === '') {
    fwrite(STDERR, "usage: php tools/ci/server_setup.php <config file>\n");
    exit(2);
}
$port = (int) (getenv('CI_DB_PORT') ?: 3306);
$dsn = getenv('CI_DB_ADMIN_DSN') ?: "mysql:host=127.0.0.1;port=$port";
$admin = new PDO($dsn, getenv('CI_DB_ADMIN_USER') ?: 'root', getenv('CI_DB_ADMIN_PASSWORD') ?: '',
    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);

// The same server settings dev.py starts its database with.
$admin->exec("SET GLOBAL time_zone = '+00:00'");
$admin->exec('SET GLOBAL character_set_server = utf8mb4');
$admin->exec('SET GLOBAL collation_server = utf8mb4_unicode_ci');
// MySQL keeps a binary log and then lets only a super user make triggers (the guards). MariaDB has no log here.
if (stripos((string) $admin->query('SELECT VERSION()')->fetchColumn(), 'mariadb') === false) {
    $admin->exec('SET GLOBAL log_bin_trust_function_creators = 1');
}

$name = 'snowday_ci';
$admin->exec("CREATE DATABASE IF NOT EXISTS $name CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
$passwords = [];
// '%' and not 127.0.0.1: to a database in a container, this computer is another address.
foreach (['ci_app' => 'SELECT, INSERT, UPDATE, DELETE', 'ci_migrate' => 'ALL PRIVILEGES'] as $user => $rights) {
    $passwords[$user] = bin2hex(random_bytes(16));
    $who = "'$user'@'%'";
    $admin->exec("CREATE USER IF NOT EXISTS $who");
    $admin->exec("ALTER USER $who IDENTIFIED BY '{$passwords[$user]}'");
    $admin->exec("GRANT $rights ON $name.* TO $who");
}

$config = array_replace_recursive(require __DIR__ . '/../../server/config.example.php', [
    'env' => 'local',
    'db' => ['dsn' => "mysql:host=127.0.0.1;port=$port;dbname=$name;charset=utf8mb4",
        'user' => 'ci_app', 'password' => $passwords['ci_app'],
        'migrate_user' => 'ci_migrate', 'migrate_password' => $passwords['ci_migrate']],
    'email_pepper' => bin2hex(random_bytes(32)),
    'ip_pepper' => bin2hex(random_bytes(32)),
    'csrf_key' => bin2hex(random_bytes(32)),
    'cookie' => ['secure' => false],
]);
is_dir(dirname($out)) || mkdir(dirname($out), 0700, true);
umask(0077);
file_put_contents($out, "<?php\n// Written by tools/ci/server_setup.php for one run.\nreturn " . var_export($config, true) . ";\n");
echo "database $name ready, config written\n";

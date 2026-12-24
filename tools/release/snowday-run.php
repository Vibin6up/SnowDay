<?php
/* Runs a server job of whichever release is live, so a scheduled job in the host's panel never has to be changed:
     php snowday-run.php <web folder> <job> [options]      <job> is a file in the server's bin/ folder, without .php
   A version name in place of the web folder runs the job of that release, live or not (for "migrate" before the switch):
     php snowday-run.php v2027.01.1 migrate
   Keep this file beside the snowday-app-... folders. The private config beside them is used, and no other. */
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
$file = (static function (array $args): string {
    $fail = static function (string $why): never {
        fwrite(STDERR, "snowday-run: $why\n");
        exit(1);
    };
    [$web, $job] = [$args[1] ?? '', $args[2] ?? ''];
    if ($web === '' || !preg_match('/^[a-z][a-z_]*$/D', $job)) {
        $fail('usage: php snowday-run.php <web folder or version> <job>');
    }
    $here = array_map(static fn (string $d): string => substr(basename($d), strlen('snowday-app-')), glob(__DIR__ . '/snowday-app-*', GLOB_ONLYDIR) ?: []);
    $list = $here ? 'Here are: ' . implode(', ', $here) . '.' : 'No release is unpacked here yet.';
    if (preg_match('/^(?:v\d|p-[0-9a-f])[\w.-]*$/D', $web)) {
        $name = $web;
    } elseif (!str_contains($web, '/')) {
        $fail("\"$web\" is no version. Put the name of the release there, such as v2027.01.1. $list");
    } else {
        $rules = (string) @file_get_contents(rtrim($web, '/') . '/.htaccess');
        preg_match('~^\s*RewriteRule \^\(\.\*\)\$ releases/([\w.-]+)/\$1 \[L\]~m', $rules, $m) || $fail('no live release is named in the .htaccess file of the web folder.');
        $name = $m[1];
    }
    $file = __DIR__ . "/snowday-app-$name/bin/$job.php";
    if (!is_dir(dirname($file))) {
        $fail("release $name is not here. $list");
    }
    if (!is_file($file)) {
        $fail("release $name has no job called $job.");
    }
    $config = __DIR__ . '/snowday-private/config.php';
    if (!getenv('SNOWDAY_CONFIG') && is_file($config)) {
        putenv("SNOWDAY_CONFIG=$config");
    }
    $GLOBALS['argv'] = [$file, ...array_slice($args, 3)];
    $GLOBALS['argc'] = $_SERVER['argc'] = count($GLOBALS['argv']);
    $_SERVER['argv'] = $GLOBALS['argv'];
    return $file;
})($argv);
require $file;

<?php
/* Runs a server job of whichever release is live, so a scheduled job in the host's panel never has to be changed:
     php snowday-run.php <web folder> <job> [options]      <job> is a file in the server's bin/ folder, without .php
   A version name in place of the web folder runs the job of that release, live or not (for "migrate" before the switch):
     php snowday-run.php v2027.01.1 migrate
   Keep this file beside the snowday-app-... folders. The private config beside them is used when there is one. */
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
    $named = preg_match('/^(?:v\d|p-[0-9a-f])[\w.-]*$/D', $web) === 1;
    $rules = $named ? "RewriteRule ^(.*)$ releases/$web/$1 [L]" : (string) @file_get_contents(rtrim($web, '/') . '/.htaccess');
    if (!preg_match('~^\s*RewriteRule \^\(\.\*\)\$ releases/([\w.-]+)/\$1 \[L\]~m', $rules, $m)) {
        $fail('no live release is named in the .htaccess file of the web folder.');
    }
    $file = __DIR__ . "/snowday-app-{$m[1]}/bin/$job.php";
    if (!is_file($file)) {
        $fail("release {$m[1]} has no job called $job.");
    }
    $config = __DIR__ . '/snowday-private/config.php';
    if (!getenv('SNOWDAY_CONFIG') && is_file($config)) {
        putenv("SNOWDAY_CONFIG=$config");   // migrate and guards would look in the home folder only
    }
    $GLOBALS['argv'] = [$file, ...array_slice($args, 3)];
    $GLOBALS['argc'] = $_SERVER['argc'] = count($GLOBALS['argv']);
    $_SERVER['argv'] = $GLOBALS['argv'];
    return $file;
})($argv);
require $file;

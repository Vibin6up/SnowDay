<?php
/* Runs a server job of whichever release is live, so a scheduled job in the host's panel never has to be changed:
     php snowday-run.php <web folder> <job> [options]      <job> is a file in the server's bin/ folder, without .php
   Keep this file beside the snowday-app-... folders. */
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
        $fail('usage: php snowday-run.php <web folder> <job>');
    }
    $rules = (string) @file_get_contents(rtrim($web, '/') . '/.htaccess');
    if (!preg_match('~^\s*RewriteRule \^\(\.\*\)\$ releases/([\w.-]+)/\$1 \[L\]~m', $rules, $m)) {
        $fail('no live release is named in the .htaccess file of the web folder.');
    }
    $file = __DIR__ . "/snowday-app-{$m[1]}/bin/$job.php";
    if (!is_file($file)) {
        $fail("release {$m[1]} has no job called $job.");
    }
    $GLOBALS['argv'] = [$file, ...array_slice($args, 3)];
    $GLOBALS['argc'] = $_SERVER['argc'] = count($GLOBALS['argv']);
    $_SERVER['argv'] = $GLOBALS['argv'];
    return $file;
})($argv);
require $file;

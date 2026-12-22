<?php
/* The only public PHP file. It finds the server code, which lives outside the web root on the host, and hands over. */
declare(strict_types=1);

ini_set('display_errors', '0');
ini_set('log_errors', '1');
ini_set('zend.exception_ignore_args', '1');   // no passwords or names in a logged stack trace
header_remove('X-Powered-By');
umask(0077);                                  // logs are for this account only

(static function (): void {
    // A checkout has server/ beside api/. On the host the nearest snowday-app/ above the web root wins, so a staging
    // site and the real one can each have their own. The search ends at this account's home folder: what lies above it
    // may belong to somebody else.
    $places = [dirname(__DIR__) . '/server'];
    $user = function_exists('posix_getpwuid') ? posix_getpwuid(posix_geteuid()) : false;
    $homes = [$user['dir'] ?? '', (string) getenv('HOME'), preg_match('~^/home\d*/[^/]+~', __DIR__, $m) ? $m[0] : ''];
    foreach ($homes as $home) {
        $home = $home === '' ? '' : rtrim((string) realpath($home), '/');
        if (substr_count($home, '/') >= 2 && str_starts_with(__DIR__, "$home/")) {
            for ($dir = dirname(__DIR__); $dir !== $home && str_starts_with($dir, "$home/"); ) {
                $dir = dirname($dir);
                $places[] = "$dir/snowday-app";
            }
            break;
        }
    }
    foreach ($places as $app) {
        if (@is_file("$app/src/autoload.php")) {
            require "$app/src/autoload.php";
            SnowDay\Core\App::serve($app);
            return;
        }
    }
    error_log('Snow Day API: the snowday-app folder was not found between the web root and the home folder.');
    http_response_code(503);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo '{"error":{"code":"maintenance","message":"Snow Day is taking a short break. You can keep playing.","retry_after":60}}';
})();

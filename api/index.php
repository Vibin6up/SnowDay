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
    // site and the real one can each have their own.
    $places = [dirname(__DIR__) . '/server'];
    for ($dir = dirname(__DIR__); dirname($dir) !== $dir; $dir = dirname($dir)) {
        $places[] = dirname($dir) . '/snowday-app';
    }
    foreach ($places as $app) {
        if (@is_file("$app/src/autoload.php")) {
            require "$app/src/autoload.php";
            SnowDay\Core\App::serve($app);
            return;
        }
    }
    error_log('Snow Day API: the snowday-app folder was not found above the web root.');
    http_response_code(503);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo '{"error":{"code":"maintenance","message":"Snow Day is taking a short break. You can keep playing.","retry_after":60}}';
})();

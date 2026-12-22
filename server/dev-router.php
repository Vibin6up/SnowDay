<?php
/* Local web server: php -S 127.0.0.1:8080 -t . server/dev-router.php   (server/dev.py starts it for you)
   Serves the game, the dashboard and /api/ on one address, as the real site does. The project folder also holds the
   server code and the .git folder, so only the public folders below are ever served. */
declare(strict_types=1);

$root = dirname(__DIR__);
$path = rawurldecode((string) parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH));

if ($path === '/api' || str_starts_with($path, '/api/')) {
    // P-03 adds api/index.php; until then a small stand-in answers /health.
    $front = $root . '/api/index.php';
    require is_file($front) ? $front : __DIR__ . '/dev/stub-api.php';
    return true;
}

if ($path === '/teach') {
    header('Location: /teach/', true, 302);
    return true;
}

$file = match ($path) {
    '/' => '/index.html',
    '/teach/' => '/teach/index.html',
    default => $path,
};
$public = preg_match('#^/(index\.html|(css|js|lib|assets|teach)/.+)$#', $file)
    && !preg_match('#(^|/)\.|\\\\|\.(php|py|md|log)$#i', $file)
    && is_file($root . $file);
if (!$public) {
    http_response_code(404);
    header('Content-Type: text/plain; charset=utf-8');
    echo "Not found\n";
    return true;
}
return false;   // PHP sends the file itself, with the right type

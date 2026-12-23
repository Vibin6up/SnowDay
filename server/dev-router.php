<?php
/* Local web server: php -S 127.0.0.1:8080 -t . server/dev-router.php   (server/dev.py starts it for you)
   Serves the game, the dashboard and /api/ on one address, as the real site does. The project folder also holds the
   server code and the .git folder, so only the public folders below are ever served. */
declare(strict_types=1);

$root = dirname(__DIR__);
$path = rawurldecode((string) parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH));

if ($path === '/api' || str_starts_with($path, '/api/')) {
    require $root . '/api/index.php';
    return true;
}

if (in_array($path, ['/teach', '/teach/owner'], true)) {
    header("Location: $path/", true, 302);
    return true;
}

$file = match ($path) {
    '/' => '/index.html',
    '/teach/', '/teach/owner/' => $path . 'index.html',
    default => $path,
};
$public = preg_match('#^/(index\.html|(css|js|lib|assets|teach)/.+|legal/[\w-]+\.(html|css))$#', $file)
    && !preg_match('#(^|/)\.|\\\\|\.(php|py|md|log)$#i', $file)
    && is_file($root . $file);
if (!$public) {
    http_response_code(404);
    header('Content-Type: text/plain; charset=utf-8');
    echo "Not found\n";
    return true;
}
if (str_starts_with($file, '/teach/')) {
    // The dashboard gets the real site's headers here too, so something the content policy blocks shows up on day one.
    require __DIR__ . '/src/autoload.php';
    foreach (SnowDay\Core\Headers::teach('', false) as $name => $value) {
        header("$name: $value");
    }
    $types = ['html' => 'text/html; charset=utf-8', 'css' => 'text/css; charset=utf-8', 'js' => 'text/javascript; charset=utf-8',
        'json' => 'application/json', 'svg' => 'image/svg+xml', 'png' => 'image/png', 'jpg' => 'image/jpeg', 'webp' => 'image/webp',
        'woff2' => 'font/woff2', 'mp3' => 'audio/mpeg', 'ogg' => 'audio/ogg'];
    header('Content-Type: ' . ($types[strtolower(pathinfo($file, PATHINFO_EXTENSION))] ?? 'application/octet-stream'));
    readfile($root . $file);
    return true;
}
return false;   // PHP sends the file itself, with the right type

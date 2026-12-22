<?php
/* The parts of src/Core that need no database and no web server. */
declare(strict_types=1);
require __DIR__ . '/lib.php';

use SnowDay\Core\{ApiError, Config, ConfigError, Fields, Headers, Request, Response, Route, Router};
use SnowDay\System\ClientErrors;

echo "- addresses\n";
foreach (['/api/v1/health' => '/health', '/api/v1/health?x=1' => '/health', '/snowday/api/v1/me' => '/me', '/api/v2/health' => '',
    '/api/index.php' => '', '/api/v1' => '', '/a/b/api/v1/x' => ''] as $uri => $want) {
    same($want, Request::apiPath($uri), "$uri is \"$want\"");
}

echo "- routes\n";
$say = fn (string $s) => fn () => Response::json([$s]);
$router = new Router([
    new Route('GET', '/teacher/classes', 'staff', $say('list')),
    new Route('GET', '/teacher/classes/{cid}/students/{sid}', 'class', $say('one')),
]);
same(['cid' => 'abc', 'sid' => 'd-_9'], $router->find('GET', '/teacher/classes/abc/students/d-_9')[1], 'ids come out by name');
same(null, $router->find('POST', '/teacher/classes'), 'another method is not found');
same(null, $router->find('GET', '/teacher/classes/'), 'a trailing slash is not found');
same(null, $router->find('GET', "/teacher/classes/a%2Fb/students/x"), 'odd letters in an id are not found');
$refuse = function (string $what, string $path, string $access) use ($say): void {
    try {
        new Route('GET', $path, $access, $say('x'));
        ok(false, $what);
    } catch (LogicException) {
        ok(true, $what);
    }
};
$refuse('a teacher call on a class cannot skip the class check', '/teacher/classes/{cid}/gifts', 'staff+');
$refuse('a call on a student cannot skip the class check', '/students/{sid}', 'any');
$refuse('a class check needs a class in the address', '/teacher/today', 'class');
$refuse('an unknown access word is refused', '/x', 'teacher');
$real = Router::fromFolders(__DIR__ . '/../src')->all();
ok(count($real) >= 3, 'the real route table loads');
foreach ($real as $name => $route) {
    ok(is_callable($route->handler), "$name has a handler");
}

echo "- same origin\n";
$from = fn (array $h) => (new Request('POST', '/x', $h + ['Host' => 'game.test']))->isSameOrigin(true);
ok($from(['Origin' => 'https://game.test']), 'own page');
ok(!$from(['Origin' => 'https://evil.test']), 'another site');
ok(!$from(['Origin' => 'http://game.test']), 'the same name without https');
ok(!$from(['Origin' => 'https://game.test.evil.test']), 'a name that only starts the same');
ok(!$from(['Origin' => 'null']), 'a sandboxed page');
ok(!$from([]), 'no sign of where it came from');
ok($from(['Sec-Fetch-Site' => 'same-origin']), 'the browser vouches');
ok(!$from(['Origin' => 'https://game.test', 'Sec-Fetch-Site' => 'cross-site']), 'the browser says cross-site');

echo "- bodies\n";
$json = fn (string $body, string $type = 'application/json', array $h = []) =>
    refusal(fn () => (new Request('POST', '/x', ['Content-Type' => $type] + $h, [], $body))->json(100));
same('', $json('{}'), 'an empty object is fine');
same('', $json(' {"a": 1}', 'application/json; charset=utf-8'), 'a charset is fine');
same('bad_request', $json('{"a": '), 'broken JSON');
same('bad_request', $json(''), 'no body');
same('bad_request', $json('[1]'), 'a list');
same('bad_request', $json("{\"a\": \"\xff\"}"), 'not UTF-8');
same('bad_request', $json('{"a":' . str_repeat('[', 40) . str_repeat(']', 40) . '}'), 'nested too deep');
same('bad_request', $json('{}', 'text/plain'), 'a plain form cannot send JSON');
same('too_large', $json('{"a": "' . str_repeat('x', 100) . '"}'), 'too long');
same('too_large', $json('{}', 'application/json', ['Content-Length' => '101']), 'said to be too long');

echo "- fields\n";
$f = new Fields(['name' => ' Ann ', 'long' => 'abcdef', 'n' => 7, 's' => '7', 'pick' => 'b']);
same('Ann', $f->text('name', 5), 'text is trimmed');
same('abc', $f->text('long', 3, cut: true), 'text is cut when asked');
same(7, $f->number('n', 1, 9), 'number');
same('b', $f->choice('pick', ['a', 'b']), 'choice');
same(null, $f->number('gone', 1, 9, false), 'an optional field may be missing');
$f->done();
$f->text('long', 3);
$f->number('s', 1, 9);
$f->choice('gone', ['a']);
try {
    $f->done();
    ok(false, 'problems are reported');
} catch (ApiError $e) {
    same([422, ['long', 's', 'gone']], [$e->status, array_keys($e->fields)], 'all problems at once');
}

echo "- headers\n";
$csp = Headers::teach('live.example.test', true)['Content-Security-Policy'];
ok(str_contains($csp, 'https://live.example.test wss://live.example.test'), 'the live-play server is let in with both');
ok(isset(Headers::teach('', true, true)['Content-Security-Policy-Report-Only']), 'report-only form');
ok(isset(Headers::api(true)['Strict-Transport-Security']) && !isset(Headers::api(false)['Strict-Transport-Security']), 'HSTS on https only');

echo "- crash reports lose personal details\n";
same('[email] at main.js:10:5 [code]', ClientErrors::scrub('kid.name@school.example.test at https://host.test/a/main.js?u=kid:10:5 ' . str_repeat('ab1', 12)), 'email, address, code');
same('open notes.txt', ClientErrors::scrub('open C:\\Users\\Some Kid\\notes.txt'), 'Windows folder');
same('at x.js:3', ClientErrors::scrub('at file:///home/somekid/x.js:3'), 'file address');
same("Cannot read 'x'\nat f (a.js:1:2)", ClientErrors::scrub("Cannot read 'x'\nat f (https://h.test/js/a.js:1:2)"), 'the useful part stays');
same('ChromeOS Chrome 142', ClientErrors::browser('Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36'), 'browser name');

echo "- where the config may live\n";
$top = sys_get_temp_dir() . '/snowday-core-' . bin2hex(random_bytes(6));
$good = ['env' => 'production', 'db' => ['dsn' => 'x', 'user' => 'x', 'password' => 'x'],
    'email_pepper' => str_repeat('a', 32), 'ip_pepper' => str_repeat('b', 32), 'csrf_key' => str_repeat('c', 32)];
$try = function (string $what, string $place, array $values, bool $want, string $raw = '') use ($top): void {
    static $n = 0;
    $home = "$top/" . ++$n;
    mkdir("$home/domains/site/public_html/api", 0700, true);
    mkdir("$home/snowday-app/src", 0700, true);
    is_dir(dirname("$home/$place")) || mkdir(dirname("$home/$place"), 0700, true);
    file_put_contents("$home/$place", $raw ?: '<?php return ' . var_export($values, true) . ';');
    putenv('SNOWDAY_CONFIG' . (str_starts_with($place, 'snowday-private/') ? '' : "=$home/$place"));
    try {
        Config::load("$home/snowday-app", "$home/domains/site/public_html");
        $got = 'accepted';
    } catch (ConfigError $e) {
        $got = 'refused: ' . $e->getMessage();
    }
    ok(str_starts_with($got, $want ? 'accepted' : 'refused'), "$what ($got)");
    ok(!str_contains($got, 'SECRET'), 'and says nothing from inside the file');
};
$place = 'snowday-private/config.php';
$try('beside the server code', $place, $good, true);
$try('in the web root', 'domains/site/public_html/private/config.php', $good, false);
$try("in another site's web root", 'public_html/config.php', $good, false);
$try('inside the server code', 'snowday-app/config.php', $good, false);
$try('a key left as in the example', $place, ['csrf_key' => 'CHANGE_ME'] + $good, false);
$try('a short key', $place, ['ip_pepper' => 'SECRET'] + $good, false);
$try('an unknown environment', $place, ['env' => 'test'] + $good, false);
$try('cookies without https in production', $place, ['cookie' => ['secure' => false]] + $good, false);
$try('a typing mistake in the file', $place, [], false, "<?php return ['SECRET' 'x'];");
$try('not a config at all', $place, [], false, '<?php echo "";');
putenv('SNOWDAY_CONFIG=' . __DIR__ . '/../config.example.php');
try {
    Config::load(dirname(__DIR__), dirname(__DIR__, 2));
    ok(false, 'the example file is refused');
} catch (ConfigError) {
    ok(true, 'the example file is refused');
}
foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($top, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::CHILD_FIRST) as $x) {
    $x->isDir() ? rmdir($x->getPathname()) : unlink($x->getPathname());
}
rmdir($top);

finish();

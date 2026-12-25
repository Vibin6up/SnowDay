<?php
/* The parts of src/Core that need no running database and no web server. */
declare(strict_types=1);
require __DIR__ . '/lib.php';
putenv('SNOWDAY_CONFIG=' . test_config_path());

use SnowDay\Core\{ApiError, ConfigError, Db, Fields, Headers, PrivateConfig, RateLimiter, Request, Response, Route, Router};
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
$refuse = function (string $what, string $path, string $access, mixed $ownCheck = '') use ($say): void {
    try {
        new Route('GET', $path, $access, $say('x'), $ownCheck);
        ok(false, "refused: $what");
    } catch (LogicException $e) {
        ok(true, "refused: $what (" . $e->getMessage() . ')');
    }
};
$refuse('a class under another name', '/teacher/classes/{id}', 'staff+');
$refuse('a class under the name of something else', '/teacher/classes/{uid}', 'staff+', 'a reason that is long enough to count');
$refuse('a class outside /teacher/ with no class check', '/classes/{cid}/students', 'staff+');
$refuse('the same for plain staff', '/classes/{cid}', 'staff');
$refuse('a reason cannot replace the class check', '/teacher/classes/{cid}/gifts', 'staff+', 'a reason that is long enough to count');
$refuse('a student without the class check', '/students/{sid}', 'any', 'a reason that is long enough to count');
$refuse('a student for the owner without a class', '/owner/students/{sid}', 'owner');
$refuse('any id under /teacher/ without a reason', '/teacher/codes/{code}', 'staff+');
$refuse('any id elsewhere without a reason', '/neighborhoods/{nid}', 'student');
$refuse('an account inside a class without a reason', '/teacher/classes/{cid}/people/{uid}', 'class');
$refuse('an account for the owner without a reason', '/owner/users/{uid}', 'owner');
foreach (['x', '0', true, 1, null, ['a list of some words here'], 'averylongsinglewordreason', '                      x'] as $no) {
    $refuse('as a reason: ' . json_encode($no), '/teacher/classes/{cid}/people/{uid}', 'class', $no);
}
$refuse('a name nobody listed', '/owner/things/{thing}', 'owner');
$refuse('the same id twice', '/teacher/classes/{cid}/x/{cid}', 'class');
$refuse('half an id', '/teacher/classes/x{cid}', 'class');
$refuse('a broken bracket', '/teacher/classes/{cid', 'class');
$refuse('capitals', '/Teacher/classes', 'staff');
$refuse('a class check with no class', '/teacher/today', 'class');
$refuse('an unknown access word', '/x', 'teacher');
foreach ([['/owner/classes/{cid}', 'owner', ''], ['/neighborhoods/{nid}', 'student', 'looks for the caller in the class of the neighborhood'],
    ['/teacher/classes/{cid}/alerts/{alert}', 'class', 'the alert is looked up by id and class together'], ['/teacher/classes/{cid}/students/{sid}', 'class', '']] as [$at, $access, $why]) {
    ok((new Route('GET', $at, $access, $say('x'), $why))->pattern === $at, "allowed: $at for $access");
}
$real = Router::fromFolders(__DIR__ . '/../src')->all();
ok(count($real) >= 3, 'the real route table loads');
foreach ($real as $name => $route) {
    ok(is_callable($route->handler), "$name has a handler");
}

echo "- same origin\n";
$site = ['https://game.test'];
$from = fn (array $h, ?array $origins = null) => (new Request('POST', '/x', $h + ['Host' => 'game.test']))->isSameOrigin($origins ?? $site);
ok($from(['Origin' => 'https://game.test']), 'own page');
ok(!$from(['Origin' => 'https://evil.test']), 'another site');
ok(!$from(['Origin' => 'https://evil.test', 'Host' => 'evil.test']), 'another site that also sends its own Host');
ok(!$from(['Sec-Fetch-Site' => 'same-origin', 'Host' => 'evil.test']), 'the browser vouches for another Host');
ok(!$from(['Origin' => 'http://game.test']), 'the same name without https');
ok(!$from(['Origin' => 'https://game.test.evil.test']), 'a name that only starts the same');
ok(!$from(['Origin' => 'null']), 'a sandboxed page');
ok(!$from([]), 'no sign of where it came from');
ok($from(['Sec-Fetch-Site' => 'same-origin']), 'the browser vouches');
ok(!$from(['Origin' => 'https://game.test', 'Sec-Fetch-Site' => 'cross-site']), 'the browser says cross-site');
$local = fn (string $host, string $origin) => (new Request('POST', '/x', ['Host' => $host, 'Origin' => $origin]))->isSameOrigin(null);
ok($local('localhost:8080', 'http://localhost:8080') && $local('127.0.0.1:9', 'http://127.0.0.1:9'), 'locally: this computer on any port');
ok(!$local('localhost:8080', 'http://localhost:9090'), 'locally: another port is another site');
ok(!$local('evil.test', 'http://evil.test'), 'locally: any other name is refused');
$lan = ['http://192.168.1.42:8088', 'http://localhost:8088'];
ok((new Request('POST', '/x', ['Host' => '192.168.1.42:8088', 'Origin' => 'http://192.168.1.42:8088']))->isSameOrigin($lan), 'local LAN: matching origin');
ok((new Request('POST', '/x', ['Host' => '192.168.1.42:8088', 'Sec-Fetch-Site' => 'same-origin']))->isSameOrigin($lan), 'local LAN: same-origin without Origin header');
ok(!(new Request('POST', '/x', ['Host' => 'evil.test', 'Origin' => 'http://evil.test']))->isSameOrigin($lan), 'local LAN: other host refused');

echo "- networks\n";
$limits = new RateLimiter(new Db(PrivateConfig::load(dirname(__DIR__), '')), str_repeat('p', 32));
$net = fn (string $ip) => $limits->network($ip);
ok($net('::ffff:1.2.3.4') === $net('1.2.3.4'), 'an IPv4 address written as IPv6 is the same network');
ok(count(array_unique(array_map($net, ['::ffff:1.2.3.4', '::ffff:9.9.9.9', '::1', '2001:db8::1']))) === 4, 'four networks, four counters');
ok($net('2001:db8:0:1::5') === $net('2001:db8:0:1:ffff::9') && $net('2001:db8:0:1::5') !== $net('2001:db8:0:2::5'), 'an IPv6 /64 is one network');

echo "- no source file is git-ignored\n";
$top = dirname(__DIR__, 2);
if (!file_exists("$top/.git")) {
    echo "skip  not a git checkout\n";
} else {
    $files = [];
    foreach (['api', 'server/src', 'server/bin', 'server/tests'] as $folder) {
        foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator("$top/$folder", FilesystemIterator::SKIP_DOTS)) as $file) {
            $files[] = substr($file->getPathname(), strlen($top) + 1);
        }
    }
    // As on a drive that does not tell capitals apart, where Config.php is config.php. --no-index looks at the rules alone.
    $git = fn (array $names) => (function () use ($top, $names): array {
        exec('git -C ' . escapeshellarg($top) . ' -c core.ignorecase=true check-ignore --no-index -- ' . implode(' ', array_map(escapeshellarg(...), $names)) . ' 2>&1', $out, $code);
        return [$code, $out];
    })();
    same([1, []], $git($files), count($files) . ' files, none ignored');
    same(0, $git(['server/src/Core/Config.php'])[0], 'the check does catch a Config.php');
}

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
$good = ['env' => 'production', 'origins' => ['https://game.example.test'], 'db' => ['dsn' => 'x', 'user' => 'x', 'password' => 'x'],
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
        PrivateConfig::load("$home/snowday-app", "$home/domains/site/public_html");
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
$try('a time zone that is none', $place, ['default_tz' => 'Mars/Base'] + $good, false);
$try('an old name of a time zone', $place, ['default_tz' => 'US/Eastern'] + $good, true);
$try('a short key', $place, ['ip_pepper' => 'SECRET'] + $good, false);
$try('an unknown environment', $place, ['env' => 'test'] + $good, false);
$try('cookies without https in production', $place, ['cookie' => ['secure' => false]] + $good, false);
$try('a typing mistake in the file', $place, [], false, "<?php return ['SECRET' 'x'];");
$try('no site address in production', $place, array_diff_key($good, ['origins' => 1]), false);
$try('a site address without https', $place, ['origins' => ['http://game.example.test']] + $good, false);
$try('a site address left as in the example', $place, ['origins' => ['https://CHANGE_ME']] + $good, false);
$try('an empty line above the config', $place, [], true, "\n\n<?php return " . var_export($good, true) . ';');
$try('not a config at all', $place, [], false, '<?php echo "";');
putenv('SNOWDAY_CONFIG=' . __DIR__ . '/../config.example.php');
try {
    PrivateConfig::load(dirname(__DIR__), dirname(__DIR__, 2));
    ok(false, 'the example file is refused');
} catch (ConfigError) {
    ok(true, 'the example file is refused');
}
foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($top, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::CHILD_FIRST) as $x) {
    $x->isDir() ? rmdir($x->getPathname()) : unlink($x->getPathname());
}
rmdir($top);

finish();

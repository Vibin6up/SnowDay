<?php
/* Small helpers for the tests. Each test file is a plain script that prints ok / FAIL lines and exits 1 on a failure. */
declare(strict_types=1);

require_once __DIR__ . '/../bin/common.php';
require_once __DIR__ . '/../src/autoload.php';

$GLOBALS['bad'] = 0;
putenv('SNOWDAY_LIMIT_CLOCK=' . sys_get_temp_dir() . '/sd-limit-clock-' . getmypid());         // the web servers of a test inherit it
register_shutdown_function('let_limits_run');

/**
 * Holds the clock of the limits (Core/RateLimiter.php) still, here and in this test's web servers. They count by windows of the
 * clock, so a count that runs into the next minute, hour or day starts again at 0 half way. Call it before counting, together
 * with deleting the old counts. The held time is half a minute into the five minutes of now: the same ten minutes, hour and day.
 */
function hold_limits(?int $at = null): int
{
    $at ??= intdiv(time(), 300) * 300 + 30;
    $file = (string) getenv('SNOWDAY_LIMIT_CLOCK');
    file_put_contents("$file.new", (string) $at);
    rename("$file.new", $file);              // never half written, also for a server that reads it right now
    return $at;
}

function let_limits_run(): void
{
    @unlink((string) getenv('SNOWDAY_LIMIT_CLOCK'));
}

function ok(bool $good, string $what, mixed $got = null): void
{
    $GLOBALS['bad'] += (int) !$good;
    echo ($good ? 'ok    ' : 'FAIL  ') . $what . ($good || $got === null ? '' : '   got: ' . json_encode($got)) . "\n";
}

function same(mixed $want, mixed $got, string $what): void
{
    ok($want === $got, $what, $got);
}

/** Runs $work and gives back the error code it was refused with, or "" when it went through. */
function refusal(callable $work): string
{
    try {
        $work();
        return '';
    } catch (SnowDay\Core\ApiError $e) {
        return $e->errorCode;
    }
}

function finish(): never
{
    echo $GLOBALS['bad'] ? "\n{$GLOBALS['bad']} FAILED\n" : "\nall good\n";
    exit($GLOBALS['bad'] ? 1 : 0);
}

/** The private config of the local copy in use (SNOWDAY_CONFIG, else SNOWDAY_DEV_NAME). Never anything but "local". */
function test_config_path(): string
{
    $path = getenv('SNOWDAY_CONFIG')
        ?: getenv('HOME') . '/.local/share/snowday-dev/' . (getenv('SNOWDAY_DEV_NAME') ?: 'default') . '/config.php';
    if (!is_file($path) || (require $path)['env'] !== 'local') {
        fwrite(STDERR, "These tests need a local copy: python3 server/dev.py up\n");
        exit(1);
    }
    return $path;
}

/** Starts a web server of its own on a free port with this config, and stops it when the test ends. Returns its address. */
function test_server(string $config, string $router = '', array $env = []): string
{
    $s = stream_socket_server('tcp://127.0.0.1:0');
    $at = stream_socket_get_name($s, false);
    fclose($s);
    $root = dirname(__DIR__, 2);
    $p = proc_open(['bash', __DIR__ . '/while_open.sh', PHP_BINARY, '-d', 'display_errors=0', '-d', 'expose_php=0', '-d', 'output_buffering=0', '-d', 'log_errors=1', '-d', 'error_log=' . dirname($config) . '/php-error.log',
        '-S', $at, '-t', $router === '' ? $root : dirname($router) . '/home/kid/domains/site/public_html', $router ?: "$root/server/dev-router.php"],
        [['pipe', 'r'], ['file', '/dev/null', 'w'], ['file', '/dev/null', 'w']], $pipes, $root, $env + ['SNOWDAY_CONFIG' => $config] + getenv());
    register_shutdown_function(static function () use ($p, $pipes): void {
        fclose($pipes[0]);           // while_open.sh stops the server; also when this never runs, because then the system closes it
        proc_close($p);
    });
    for ($i = 0; $i < 100 && !@fsockopen('127.0.0.1', (int) substr($at, 10)); $i++) {
        usleep(50000);
    }
    return "http://$at";
}

/**
 * One web request. $headers as "Name: value" lines. A body that is an array goes as JSON from the site's own page.
 * @return array{status:int, headers:array<string,string>, text:string, json:mixed}
 */
function http(string $method, string $url, array|string|null $body = null, array $headers = []): array
{
    if ($body !== null) {
        $origin = preg_replace('~^(https?://[^/]+).*~', '$1', $url);
        $headers = [...$headers, 'Content-Type: application/json'];
        if (!preg_grep('/^(Origin|Sec-Fetch-Site):/i', $headers)) {
            $headers[] = "Origin: $origin";
        }
        $body = is_array($body) ? json_encode($body ?: new stdClass()) : $body;
    }
    $got = [];
    $c = curl_init($url);
    curl_setopt_array($c, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 15,
        CURLOPT_HTTPHEADER => [...$headers, 'Expect:'], CURLOPT_NOBODY => $method === 'HEAD',
        CURLOPT_HEADERFUNCTION => static function ($c, string $line) use (&$got): int {
            if (str_contains($line, ':')) {
                [$k, $v] = explode(':', $line, 2);
                $k = strtolower($k);
                $got[$k] = ($k === 'set-cookie' && isset($got[$k]) ? $got[$k] . "\n" : '') . trim($v);     // one line for each cookie
            }
            return strlen($line);
        }] + ($body === null ? [] : [CURLOPT_POSTFIELDS => $body]));
    $text = (string) curl_exec($c);
    return ['status' => curl_getinfo($c, CURLINFO_RESPONSE_CODE), 'headers' => $got, 'text' => $text, 'json' => json_decode($text, true)];
}

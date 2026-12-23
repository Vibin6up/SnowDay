<?php
/* For the tests of picture login: browsers that sit in any network. The requests go through the whole App in this process, so
   that a test can choose the caller's IP address, which over real web requests would always be this computer's. */
declare(strict_types=1);
require_once __DIR__ . '/../classes/helpers.php';

use SnowDay\Auth\CookieSessions;
use SnowDay\Core\{App, PrivateConfig, Request, Router};

const SCHOOL_IP = '198.51.100.7';

/** One school with its own cleaning up: picture children first, because School knows only the ones with a Google id. */
function roster_school(int $servers = 1): School
{
    $admin = sd_pdo(require test_config_path(), 'migrate');
    $clear = function () use ($admin): void {
        $admin->exec("DELETE FROM users WHERE auth_type = 'roster' AND id IN (SELECT x.user_id FROM (SELECT e.user_id FROM enrollments e JOIN classes c ON c.id = e.class_id
            JOIN users o ON o.id = c.owner_user_id WHERE o.google_sub LIKE 'seed-tc-%') x)");
        $admin->exec("DELETE FROM rate_limits WHERE bucket LIKE 'roster\\_%'");
    };
    $clear();
    register_shutdown_function($clear);
    $s = new School($servers);
    putenv("SNOWDAY_CONFIG=$s->config");
    $s->flag('picture_login', 'on');
    $s->run("INSERT INTO domain_rules (domain, outcome, priority, note, created_at) VALUES ('student.school.example', 'student', 0, 'classes-test', UTC_TIMESTAMP())");
    return $s;
}

function no_limits(School $s): void
{
    $s->admin->exec("DELETE FROM rate_limits WHERE bucket LIKE 'roster\\_%'");
}

/** The counters begin again at every five minutes of the clock or a multiple of it. Do not start counting just before. */
function steady(int $seconds = 15): void
{
    $left = 300 - time() % 300;
    if ($left < $seconds) {
        sleep($left);
    }
}

function roster_app(): App
{
    static $config = null, $router = null;
    $config ??= PrivateConfig::load(dirname(__DIR__, 2), '');
    $router ??= Router::fromFolders(dirname(__DIR__, 2) . '/src');
    $sessions = new CookieSessions($config);
    $app = new App($config, $router, $sessions);
    $sessions->connect($app->db);
    return $app;
}

/** A computer with a cookie jar, somewhere. */
final class Pad
{
    /** @var array<string,string> */
    public array $cookies = [];
    public string $csrf = '';

    public function __construct(public string $ip = SCHOOL_IP)
    {
    }

    /** @return array{status: int, json: mixed, text: string, headers: array} */
    public function call(string $method, string $path, ?array $body = null): array
    {
        $r = roster_app()->handle(new Request($method, $path, ['Host' => 'localhost', 'Sec-Fetch-Site' => 'same-origin', 'Content-Type' => 'application/json', 'X-SD-CSRF' => $this->csrf,
            'Cookie' => implode('; ', array_map(fn ($k, $v) => "$k=$v", array_keys($this->cookies), $this->cookies))], [], json_encode($body ?: new stdClass()), $this->ip));
        foreach ((array) ($r->headers['Set-Cookie'] ?? []) as $line) {
            preg_match('/^([^=]+)=([^;]*)/', $line, $m);
            if ($m[2] === '') {
                unset($this->cookies[$m[1]]);
            } else {
                $this->cookies[$m[1]] = $m[2];
            }
        }
        $json = json_decode($r->body, true);
        $this->csrf = $json['me']['csrf'] ?? $this->csrf;
        return ['status' => $r->status, 'json' => $json, 'text' => $r->body, 'headers' => $r->headers];
    }

    /** @return array<string,string> name => handle */
    public function names(string $code): array
    {
        return array_column($this->call('POST', '/auth/roster/names', ['code' => $code])['json']['names'] ?? [], 'handle', 'display_name');
    }

    /** The child's way: code, own name, three pictures. */
    public function signIn(string $code, string $name, array $pictures): array
    {
        return $this->call('POST', '/auth/roster/sign-in', ['code' => $code, 'handle' => $this->names($code)[$name] ?? 'none', 'pictures' => $pictures]);
    }
}

/** Three pictures that are not these. */
function wrong(array $pictures): array
{
    return [$pictures[0] === 'fox' ? 'owl' : 'fox', $pictures[1], $pictures[2]];
}

/** @return array{class: array, at: string, code: string} a class with picture login */
function picture_class(Browser $teacher, array $more = []): array
{
    $class = $teacher->call('POST', '/teacher/classes', $more + ['name' => 'Pine Room', 'grade' => 1, 'login_mode' => 'roster'])['json'];
    return ['class' => $class, 'at' => "/teacher/classes/{$class['id']}", 'code' => $class['code']];
}

/** The same person as in $b, without the web server in between. */
function as_pad(Browser $b): Pad
{
    $p = new Pad();
    [$p->cookies, $p->csrf] = [$b->cookies, $b->csrf];
    return $p;
}

/** Pastes names and gives back the cards by name. */
function pasted(Browser|Pad $teacher, string $at, string $names): array
{
    $n = $teacher->call('POST', "$at/roster/paste", ['names' => $names, 'dry_run' => true])['json']['students'];
    $r = $teacher->call('POST', "$at/roster/paste", ['names' => $names, 'students' => $n]);
    $r['status'] === 201 || throw new RuntimeException($r['text']);
    return cards($teacher, $at);
}

function cards(Browser|Pad $teacher, string $at): array
{
    return array_column($teacher->call('GET', "$at/roster/cards")['json']['cards'], null, 'display_name');
}

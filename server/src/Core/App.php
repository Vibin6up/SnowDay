<?php
declare(strict_types=1);

namespace SnowDay\Core;

use SnowDay\Classes\{Agreement, AgreementError};
use SnowDay\Sync\Clock;

/** The front controller: takes a Request, runs every shared check in one fixed order, and gives back a Response. */
final class App
{
    public readonly Db $db;
    public readonly Flags $flags;
    public readonly RateLimiter $limits;
    public readonly Guard $guard;
    private readonly Log $log;

    public function __construct(public readonly PrivateConfig $config, private readonly Router $router, private readonly Sessions $sessions)
    {
        Clock::$shiftFile = $config->env === 'local' ? $config->dir . '/clock-shift' : null;
        $this->db = new Db($config);
        $this->flags = new Flags($this->db);
        $this->limits = new RateLimiter($this->db, $config->get('ip_pepper'), RateLimiter::testClock($config->env), SchoolDay::zone($config));
        $this->guard = new Guard($this->db);
        $this->log = new Log($config->dir . '/logs');
    }

    /** Answer the current web request. $folder holds src/ and bin/. */
    public static function serve(string $folder): void
    {
        $https = true;
        try {
            $config = PrivateConfig::load($folder, (string) ($_SERVER['DOCUMENT_ROOT'] ?? ''));
            $https = $config->https;
            $sessions = new \SnowDay\Auth\CookieSessions($config);
            $app = new self($config, Router::fromFolders("$folder/src"), $sessions);
            $sessions->connect($app->db);        // one database connection for both
        } catch (\Throwable $e) {
            // A plain 503 that says nothing. The reason is in PHP's own error log.
            error_log('Snow Day API: cannot start: ' . ($e instanceof ConfigError ? $e->getMessage() : json_encode(Log::describe($e))));
            ApiError::of('maintenance', 60)->response()->send(Headers::api($https));
            return;
        }
        $app->run();
    }

    private function run(): void
    {
        if ($this->config->env !== 'local') {
            ini_set('error_log', $this->config->dir . '/logs/php-error.log');
        }
        set_time_limit(30);
        // A warning means our code did something wrong: stop there and answer 500. Notes about old PHP features are only logged.
        set_error_handler(static function (int $level, string $message, string $file, int $line): bool {
            if (!(error_reporting() & $level) || ($level & (E_DEPRECATED | E_USER_DEPRECATED))) {
                return false;
            }
            throw new \ErrorException($message, 0, $level, $file, $line);
        });
        $headers = Headers::api($this->config->https);
        // Running out of memory or time skips every catch block; the caller still gets the one error shape.
        register_shutdown_function(static function () use ($headers): void {
            $e = error_get_last();
            if ($e && ($e['type'] & (E_ERROR | E_PARSE | E_CORE_ERROR | E_COMPILE_ERROR)) && !headers_sent()) {
                ApiError::of('server_error')->response()->send($headers);
            }
        });
        $this->handle(Request::fromGlobals())->send($headers, $_SERVER['REQUEST_METHOD'] !== 'HEAD');
    }

    /** Never throws. Writes one log line. */
    public function handle(Request $request): Response
    {
        $start = hrtime(true);
        $id = bin2hex(random_bytes(6));
        $line = ['id' => $id, 'route' => 'none'];
        try {
            $response = $this->answer($request, $line);
        } catch (ApiError $e) {
            $response = $e->response();
            $line['code'] = $e->errorCode;
        } catch (\Throwable $e) {
            $away = $e instanceof \PDOException && (Db::isUnavailable($e) || Db::isMissingTable($e));
            $response = ($away ? ApiError::of('maintenance', 30) : ApiError::of('server_error'))->response();
            $line += Log::describe($e);
        }
        $ms = intdiv(hrtime(true) - $start, 1_000_000);
        $build = $request->header('X-SD-Build');
        $this->log->write($line + ['status' => $response->status, 'ms' => $ms]
            + ($ms > 500 ? ['slow' => true] : [])
            + (preg_match('/^[\w.-]{1,16}$/D', $build) ? ['build' => $build] : []));
        return new Response($response->status, $response->body, $response->headers + ['X-Request-Id' => $id], $response->file);
    }

    /** @param array<string,int|string|bool|null> $line the log line, filled in as more is known */
    private function answer(Request $request, array &$line): Response
    {
        [$route, $ids] = $this->router->find($request->method, $request->path) ?? throw ApiError::of('not_found');
        $line['route'] = "$route->method $route->pattern";

        // Cheap refusals first: they need no database.
        $body = [];
        if ($route->changesThings()) {
            if (!$request->isSameOrigin($this->config->origins)) {
                throw ApiError::of('forbidden');
            }
            $body = $request->json($route->maxBody, $route->mendText);
        }
        // Two sites can live in one hosting account. A config that names the other one's database must not read or write a row there.
        $mine = \sd_site(['env' => $this->config->env, 'origins' => $this->config->origins]);
        $theirs = null;
        $away = false;
        try {
            $theirs = $mine === '' ? null : $this->flags->site();
        } catch (\PDOException $e) {
            $route->duringMaintenance || throw $e;           // /health says in its own words that the database is away
            $away = true;
        }
        if ($mine !== '' && $theirs !== $mine && !$away) {
            $this->noteWrongSite($theirs, $mine);
            throw ApiError::of('wrong_site', 60);
        }
        if (!$route->duringMaintenance && $this->flags->get('maintenance')) {
            throw ApiError::of('maintenance', 60);
        }
        if (!$route->always && $this->flags->get('accounts_mode') === 'off') {
            throw ApiError::of('accounts_off');
        }

        $caller = $class = $student = null;
        if ($route->access !== 'none') {
            $caller = $this->sessions->current($request) ?? throw ApiError::of('not_signed_in');
            $line['user'] = $caller->userId;
            self::checkAccess($route->access, $caller);
            if ($route->changesThings() && !$this->sessions->csrfIsGood($request, $caller)) {
                throw ApiError::of('forbidden');
            }
            if (str_starts_with($route->access, 'class')) {
                $class = $this->guard->classStaff($caller, $ids['cid'], explode(':', $route->access)[1] ?? 'any');
                $line['class'] = (int) $class['id'];
                if (isset($ids['sid'])) {
                    $student = $this->guard->studentInClass($ids['sid'], $class);
                    if (!$route->beforeAgreement && Agreement::lacks($this->db, (int) $class['id'], (int) $student['id'])) {
                        throw AgreementError::of('agreement_needed');
                    }
                }
            }
        }
        return ($route->handler)(new Call($this, $request, $ids, $body, $caller, $class, $student));
    }

    /** The reason, for the owner alone, and at most once in ten minutes: a class that tries again and again must not fill the log. */
    private function noteWrongSite(?string $theirs, string $mine): void
    {
        $mark = $this->config->dir . '/logs/wrong-site';
        if (is_file($mark) && time() - (int) @filemtime($mark) < 600) {
            return;
        }
        is_dir(dirname($mark)) || @mkdir(dirname($mark), 0700, true);
        @touch($mark);
        error_log($theirs === null
            ? "Snow Day: this database has no site written in it, so nobody can say that it is the one of $mine. No call is answered. Type: sh switch.sh migrate (docs/RELEASE.md, part 4, \"belongs to\")"
            : "Snow Day: this database belongs to $theirs, but this config is for $mine. No call is answered. Look at dbname= in \"dsn\" in the private config. Or did the address change? docs/RELEASE.md, part 4, \"The site got a new address\"");
    }

    private static function checkAccess(string $access, Caller $caller): void
    {
        // Half signed in (the role question is still open) counts as signed in for the "pre" calls only, and the reverse.
        if (($caller->kind === 'pre') !== ($access === 'pre')) {
            throw ApiError::of('not_signed_in');
        }
        $may = match ($access) {
            'pre', 'any' => true,
            'student' => $caller->role === 'student',
            'staff' => $caller->isStaff(),
            'staff+', 'class', 'class:edit', 'class:owner' => $caller->isApproved(),
            'owner', 'owner!' => $caller->role === 'owner',
        };
        if (!$may) {
            throw ApiError::of('forbidden');
        }
        if ($access === 'owner!' && !$caller->elevated) {
            throw ApiError::of('sign_in_again');
        }
    }
}

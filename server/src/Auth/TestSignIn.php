<?php
declare(strict_types=1);

namespace SnowDay\Auth;

use SnowDay\Core\{ApiError, Call, PrivateConfig, Response, Route};

/**
 * Sign in as somebody of the fake school without Google, on a developer's own computer only. On staging and production the
 * address does not exist: routes() gives nothing there. Should it ever be reached all the same, the handler refuses too.
 */
final class TestSignIn
{
    /** @return list<Route> */
    public static function routes(): array
    {
        try {
            $env = PrivateConfig::load(dirname(__DIR__, 2), (string) ($_SERVER['DOCUMENT_ROOT'] ?? ''))->env;
        } catch (\Throwable) {
            return [];                       // no good config: App::serve() says so itself
        }
        return $env === 'local' ? [new Route('POST', '/auth/test', 'none', [self::class, 'post'], maxBody: 1024)] : [];
    }

    public static function post(Call $call): Response
    {
        if ($call->app->config->env !== 'local' || !in_array($call->request->ip, ['127.0.0.1', '::1'], true)) {
            throw ApiError::of('not_found');
        }
        $f = $call->fields();
        $id = $f->text('google_id', 40);
        $f->done();
        // Only the seeded ids: real accounts on this computer are reached through Google like anywhere else.
        $user = preg_match('/^seed-[a-z0-9-]+$/D', $id) ? (new Accounts($call->app, $call->request->ip))->find($id) : null;
        return $user === null ? throw ApiError::of('not_found') : SignIn::finish($call, $user, ($call->body['keep'] ?? false) === true);
    }
}

<?php
declare(strict_types=1);

namespace SnowDay\Auth;

use SnowDay\Core\{ApiError, Call, Response};

/** The calls under /auth/. */
final class SignIn
{
    public static function sessions(Call $call): CookieSessions
    {
        return new CookieSessions($call->app->config, $call->app->db);
    }

    /** The number that goes into Google's button. */
    public static function nonce(Call $call): Response
    {
        self::clientId($call);
        [$nonce, $cookie] = (new Nonce($call->app->config, $call->app->db))->make(time());
        return Response::json(['nonce' => $nonce], 200, ['Set-Cookie' => self::sessions($call)->setCookie('sd_nonce', $cookie, Nonce::LIFE_S)]);
    }

    /** Google's reply, brought by the browser. The token itself is not kept or logged. */
    public static function google(Call $call): Response
    {
        $clientId = self::clientId($call);
        $f = $call->fields();
        $token = $f->text('credential', 8192);
        $f->done();
        $limits = $call->app->limits;
        $network = $limits->network($call->request->ip);
        $limits->hit('auth_google', $network);

        $sessions = self::sessions($call);
        $nonce = new Nonce($call->app->config, $call->app->db);
        try {
            $claims = IdToken::check($token, $clientId, self::keys($call),
                fn (string $n): bool => $nonce->spend($n, $sessions->cookie($call->request, 'sd_nonce'), time()), time());
        } catch (ApiError $e) {
            // Counted after the check, not before: a token cannot be guessed, and one child's broken browser must not
            // lock out the school that shares its address. Only the broken tries themselves are slowed down.
            if ($e->errorCode !== 'maintenance') {          // Google's keys are away: nobody's fault
                $limits->hit('auth_google_bad', $network);
            }
            throw $e;
        }
        $who = Identity::fromClaims($claims, $call->app->config);
        $keep = ($call->body['keep'] ?? false) === true;
        $user = (new Accounts($call->app, $call->request->ip))->enter($who, $ask);
        if ($user !== null) {
            return self::finish($call, $user, $keep);
        }
        $made = $sessions->startPre(['who' => $who->toArray(), 'ask' => $ask, 'keep' => $keep], $call->request,
            Accounts::network($call->app, $call->request->ip));
        return Response::json(['state' => 'needs_role', 'display_name' => $who->name, 'answers' => $ask['answers'],
            'csrf' => $made['session']['csrf'], 'expires_at' => $made['session']['expires_at']], 200, ['Set-Cookie' => $made['cookie']]);
    }

    /** "Are you a teacher or a parent?" */
    public static function role(Call $call): Response
    {
        $sessions = self::sessions($call);
        $f = $call->fields();
        $answer = $f->choice('answer', $sessions->peekPre($call->caller)['ask']['answers']);
        $version = null;
        if ($answer !== null && $answer !== 'no') {
            $version = $f->number('consent_version', 1, 65535);
            if (($call->body['adult'] ?? null) !== true) {
                $f->problem('adult', 'Please tick that you are an adult.');
            }
        }
        $f->done();
        $kept = $sessions->takePre($call->caller);
        $user = (new Accounts($call->app, $call->request->ip))->answer(Identity::fromArray($kept['who']), $kept['ask'], $answer, $version);
        return self::finish($call, $user, $kept['keep']);
    }

    /** The role question was closed: nothing about the person stays. */
    public static function cancel(Call $call): Response
    {
        $sessions = self::sessions($call);
        $sessions->takePre($call->caller);
        return new Response(204, '', ['Set-Cookie' => $sessions->setCookie('sd', '')]);
    }

    public static function logout(Call $call): Response
    {
        $sessions = self::sessions($call);
        $sessions->revoke($call->caller);
        return new Response(204, '', ['Set-Cookie' => $sessions->setCookie('sd', '')]);
    }

    public static function logoutAll(Call $call): Response
    {
        $sessions = self::sessions($call);
        $sessions->revokeAll($call->caller->userId);
        return new Response(204, '', ['Set-Cookie' => $sessions->setCookie('sd', '')]);
    }

    /**
     * The end of every way to sign in: P-07's picture password calls this too, once the pictures are right.
     * @param array<string,mixed> $user id and role, from Accounts
     */
    public static function finish(Call $call, array $user, bool $keep = false): Response
    {
        $sessions = self::sessions($call);
        $made = $sessions->start($user, $keep, $call->request, Accounts::network($call->app, $call->request->ip));
        $call->app->db->run('UPDATE users SET last_login_at = ? WHERE id = ?', [gmdate('Y-m-d H:i:s'), $user['id']]);
        $sessions->markDay((int) $user['id']);
        return Response::json(['state' => 'signed_in', 'me' => Me::data($call->app, (int) $user['id'], $made['session'])], 200,
            ['Set-Cookie' => $made['cookie']]);
    }

    private static function clientId(Call $call): string
    {
        return $call->app->config->googleClientId ?? throw ApiError::of('accounts_off');
    }

    /** Google's keys. Only on a developer's computer may the config bring its own ("google_keys"), for the tests. */
    private static function keys(Call $call): KeySource
    {
        $own = $call->app->config->env === 'local' ? $call->app->config->get('google_keys') : null;
        return is_array($own) ? new FixedKeys($own) : new GoogleKeys($call->app->db);
    }
}

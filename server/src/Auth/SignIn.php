<?php
declare(strict_types=1);

namespace SnowDay\Auth;

use SnowDay\Classes\{Agreement, AgreementError, Work};
use SnowDay\Core\{ApiError, Call, Db, Response};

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
        self::clientId($call);
        $f = $call->fields();
        $token = $f->text('credential', 8192);
        $f->done();
        try {
            return self::googleReply($call, $token);
        } catch (ApiError $e) {
            $e->headers['Set-Cookie'] = self::gone($call, 'sd_nonce');      // every try starts with a new number
            throw $e;
        }
    }

    /** Who Google says it is, with every check and counter. For signing in, and for adding Google to a child (GoogleLink). */
    public static function person(Call $call, string $token): Identity
    {
        $clientId = self::clientId($call);
        $limits = $call->app->limits;
        $network = $limits->network($call->request->ip);
        $sessions = self::sessions($call);
        $nonce = new Nonce($call->app->config, $call->app->db);
        try {
            $claims = IdToken::check($token, $clientId, self::keys($call),
                fn (string $n): bool => $nonce->spend($n, $sessions->cookie($call->request, 'sd_nonce'), time()), time());
        } catch (ApiError $e) {
            // Junk has a counter of its own, and only junk is refused by it: a token cannot be guessed, and one computer
            // that sends rubbish must not lock out the school that shares its address.
            if ($e->errorCode !== 'maintenance') {          // Google's keys are away: nobody's fault
                $limits->hit('auth_google_bad', $network);
            }
            throw $e;
        }
        $limits->hit('auth_google', $network);
        return Identity::fromClaims($claims, $call->app->config);
    }

    private static function googleReply(Call $call, string $token): Response
    {
        $who = self::person($call, $token);
        GoogleLink::holdBack($call->app, $who);
        $sessions = self::sessions($call);
        $keep = ($call->body['keep'] ?? false) === true;
        $accounts = new Accounts($call->app, $call->request->ip);
        for ($try = 1; ($user = $accounts->enter($who, $ask)) !== null; $try++) {
            $done = self::finishAs($call, $who, $user, $keep, ['sd_nonce']);
            if ($done !== null) {
                return $done;
            }
            if ($try === 3) {
                throw AuthError::of('token_expired');
            }
        }
        $made = $sessions->startPre(['who' => $who->toArray(), 'ask' => $ask, 'keep' => $keep], $call->request,
            Accounts::network($call->app, $call->request->ip));
        return Response::json(['state' => 'needs_role', 'display_name' => $who->name, 'answers' => $ask['answers'],
            'csrf' => $made['session']['csrf'], 'expires_at' => $made['session']['expires_at']], 200, ['Set-Cookie' => [
                $made['cookie'],
                $sessions->setCookie(SealedAddress::COOKIE, SealedAddress::seal($who, $call->app->config, time()), SealedAddress::LIFE_S),
                ...self::gone($call, 'sd_nonce'),
            ]]);
    }

    /** "Are you a teacher or a parent?" */
    public static function role(Call $call): Response
    {
        $sessions = self::sessions($call);
        $open = $sessions->peekPre($call->caller);
        $f = $call->fields();
        $answer = $f->choice('answer', $open['ask']['answers']);
        $version = null;
        $email = '';
        if ($answer !== null && $answer !== 'no') {
            $version = $f->number('consent_version', 1, 65535);
            if (($call->body['adult'] ?? null) !== true) {
                $f->problem('adult', 'Please tick that you are an adult.');
            }
        }
        $f->done();
        if ($answer !== 'no') {
            $email = SealedAddress::open($sessions->cookie($call->request, SealedAddress::COOKIE), Identity::fromArray($open['who']), $call->app->config, time())
                ?? throw AuthError::of('token_expired');
        }
        $kept = $sessions->takePre($call->caller);
        try {
            GoogleLink::holdBack($call->app, Identity::fromArray($kept['who']));
            $who = Identity::fromArray($kept['who'], $email);
            $user = (new Accounts($call->app, $call->request->ip))->answer($who, $answer, $version);
            return self::finishAs($call, $who, $user, $kept['keep'], [SealedAddress::COOKIE]) ?? throw AuthError::of('token_expired');
        } catch (ApiError $e) {
            $e->headers['Set-Cookie'] = self::gone($call, 'sd', SealedAddress::COOKIE);
            throw $e;
        }
    }

    /**
     * The end of a sign-in with Google: makes the session while holding the account's row, and only if the row still has this Google
     * id. A teacher who undoes a link holds the same row, so the undo comes wholly before, or it sees this session and ends it. Null: the
     * account is not this Google account's any more (or was paused): the caller looks again.
     */
    private static function finishAs(Call $call, Identity $who, array $user, bool $keep, array $clear): ?Response
    {
        return Work::run($call->app->db, function (Db $db) use ($call, $who, $user, $keep, $clear): ?Response {
            $now = $db->one("SELECT id, role FROM users WHERE id = ? AND google_sub = ? AND status = 'active' FOR UPDATE", [$user['id'], $who->sub]);
            return $now === null ? null : self::finish($call, $now, $keep, $clear);
        });
    }

    /** The role question was closed: nothing about the person stays. */
    public static function cancel(Call $call): Response
    {
        $sessions = self::sessions($call);
        $sessions->takePre($call->caller);
        return new Response(204, '', ['Set-Cookie' => self::gone($call, 'sd', SealedAddress::COOKIE)]);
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
     * @param list<string> $clear cookies that have done their work
     */
    public static function finish(Call $call, array $user, bool $keep = false, array $clear = []): Response
    {
        if ($user['role'] === 'student' && Agreement::isBlocked($call->app->db, (int) $user['id'])) {
            throw AgreementError::of('grown_up_first');
        }
        $sessions = self::sessions($call);
        $made = $sessions->start($user, $keep, $call->request, Accounts::network($call->app, $call->request->ip));
        $call->app->db->run('UPDATE users SET last_login_at = ? WHERE id = ?', [gmdate('Y-m-d H:i:s'), $user['id']]);
        $sessions->markDay((int) $user['id']);
        return Response::json(['state' => 'signed_in', 'me' => Me::data($call->app, (int) $user['id'], $made['session'])], 200,
            ['Set-Cookie' => [$made['cookie'], ...self::gone($call, ...$clear)]]);
    }

    /** @return list<string> the Set-Cookie lines that remove these */
    private static function gone(Call $call, string ...$names): array
    {
        return array_map(fn (string $name): string => self::sessions($call)->setCookie($name, ''), $names);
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

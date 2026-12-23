<?php
declare(strict_types=1);

namespace SnowDay\Auth;

use SnowDay\Classes\{ClassError, Codes, Work};
use SnowDay\Core\{ApiError, App, Call, Db, Response};

/**
 * Signing in with a class code, a name and three pictures (PLAT-25). Both calls come from somebody nobody knows yet, so every
 * guess is counted before it is looked at: for the browser, for the class on this network, and for the network.
 */
final class Roster
{
    /** Wrong tries that lock a child, on whatever device, until the teacher gives new pictures. */
    public const TRIES = 5;
    /** Names the browser for the limits. Dropping it helps little: the class and the network are counted too. */
    private const COOKIE = 'sd_pad';
    private const COOKIE_S = 86400;
    private const HANDLE_S = 900;

    /** The children of a class who sign in with pictures: their names, and a handle for each that is good for 15 minutes, here only. */
    public static function names(Call $call): Response
    {
        $sessions = SignIn::sessions($call);
        $device = $sessions->cookie($call->request, self::COOKIE);
        $headers = [];
        if (!preg_match('/^[0-9a-f]{32}$/D', $device)) {
            $device = bin2hex(random_bytes(16));
            $headers = ['Set-Cookie' => $sessions->setCookie(self::COOKIE, $device, self::COOKIE_S)];
        }
        try {
            $f = $call->fields();
            $typed = $f->text('code', 40);
            $f->done();
            $classId = self::classOf($call, $typed, $device);
            $limits = $call->app->limits;
            $limits->hit('roster_names', $limits->secret('d', $device));
            $limits->hit('roster_names_ip', $limits->network($call->request->ip));
        } catch (ApiError $e) {
            $e->headers += $headers;             // also after a wrong code, or the next one would come from "another" browser
            throw $e;
        }
        $front = pack('N', time() + self::HANDLE_S) . random_bytes(6);
        return Response::json(['names' => array_map(fn (array $child): array => ['handle' => self::handle($call->app, $front, $classId, $child['id'], $device),
            'display_name' => $child['display_name']], self::children($call->app->db, $classId))], 200, $headers);
    }

    public static function signIn(Call $call): Response
    {
        $f = $call->fields();
        $typed = $f->text('code', 40);
        $handle = $f->text('handle', 40);
        $pictures = $call->body['pictures'] ?? null;
        if (!Pictures::areValid($pictures)) {
            $f->problem('pictures', 'Tap three pictures.');
        }
        $f->done();
        $device = SignIn::sessions($call)->cookie($call->request, self::COOKIE);
        $classId = self::classOf($call, $typed, $device);
        $userId = self::childOf($call->app, $handle, $classId, $device) ?? throw RosterError::of('names_again');

        // Counted before looking, so that many guesses sent at the same moment cannot slip through.
        $limits = $call->app->limits;
        $network = $limits->network($call->request->ip);
        $who = ['roster_try_dev' => $limits->secret('d', $device), 'roster_try_cls' => $limits->secret('k', "$classId|$network"), 'roster_try_net' => $network];
        self::count($call->app, $who);
        $answer = Work::run($call->app->db, fn (Db $db): Response|ApiError => self::attempt($call, $db, $classId, $userId, $pictures));
        if ($answer instanceof Response) {
            self::uncount($call->app, $who);
            return $answer;
        }
        // Only pictures that were really compared use up tries. The last wrong one says "locked" already, and carries this mark.
        if ($answer->errorCode === 'names_again' || ($answer->errorCode === 'locked' && !isset($answer->fields['tries_left']))) {
            self::uncount($call->app, $who);
        }
        throw $answer;
    }

    /**
     * One try, holding the child's row: two at the same moment are counted one after the other, and a reset by the teacher
     * comes wholly before or wholly after. The session is made in here as well, so old pictures never outlive a reset.
     * A refusal is returned, not thrown: thrown, it would undo the count.
     * @param list<string> $pictures
     */
    private static function attempt(Call $call, Db $db, int $classId, int $userId, array $pictures): Response|ApiError
    {
        $user = $db->one("SELECT id, role FROM users WHERE id = ? AND status = 'active' AND auth_type = 'roster' FOR UPDATE", [$userId]);
        $row = $db->one("SELECT r.pin_pictures, r.failed_count FROM roster_credentials r JOIN enrollments e ON e.user_id = r.user_id
            WHERE r.user_id = ? AND e.class_id = ? AND e.status = 'active'", [$userId, $classId]);
        if ($user === null || $row === null) {
            return RosterError::of('names_again');
        }
        $right = Pictures::open($row['pin_pictures'], $userId, $call->app->config);
        if ((int) $row['failed_count'] >= self::TRIES || $right === null) {
            return RosterError::of('locked');
        }
        if (Pictures::same($right, $pictures)) {
            $db->run('UPDATE roster_credentials SET failed_count = 0 WHERE user_id = ?', [$userId]);
            return SignIn::finish($call, $user);
        }
        $db->run('UPDATE roster_credentials SET failed_count = failed_count + 1 WHERE user_id = ?', [$userId]);
        $left = self::TRIES - 1 - (int) $row['failed_count'];
        self::audit($call, 'roster.wrong_pictures', $classId, $userId);
        if ($left === 0) {
            self::audit($call, 'roster.locked', $classId, $userId);
        }
        return RosterError::of($left === 0 ? 'locked' : 'wrong_pictures', ['tries_left' => (string) $left]);
    }

    /** May this class use picture login now? Its teacher switched it on, and the owner has not switched it off. */
    public static function isOn(App $app, array $class): bool
    {
        return $class['login_mode'] !== 'google' && self::isAllowed($app, $class['flags_json']);
    }

    /** The owner's switch. "Off" for the site is off everywhere: a class's own flag can only take it away. */
    public static function isAllowed(App $app, ?string $classFlags): bool
    {
        return $app->flags->get('picture_login') === true && $app->flags->forClass($classFlags)['picture_login'] === true;
    }

    /**
     * The class of a typed code, or code_not_found: the same words, after the same one query, for a wrong code, a class without
     * picture login, an archived class and a paused teacher. A right code is not counted.
     */
    private static function classOf(Call $call, string $typed, string $device): int
    {
        $limits = $call->app->limits;
        $who = ['roster_code_dev' => $limits->secret('d', $device), 'roster_code_net' => $limits->network($call->request->ip)];
        self::count($call->app, $who);
        // "------" is no code, but it is asked for all the same: a typing mistake takes as long as a wrong code.
        $class = $call->app->db->one("SELECT c.id, c.login_mode, c.flags_json FROM classes c JOIN users t ON t.id = c.owner_user_id
            WHERE c.join_code = ? AND c.status = 'active' AND c.login_mode <> 'google' AND t.status = 'active' AND (t.role = 'owner' OR t.approval = 'approved')",
            [Codes::tidy($typed) ?? '------']);
        if ($class === null || !self::isOn($call->app, $class)) {
            throw ClassError::of('code_not_found');
        }
        self::uncount($call->app, $who);
        return (int) $class['id'];
    }

    /** @return list<array{id: int, display_name: string}> */
    private static function children(Db $db, int $classId): array
    {
        return $db->all("SELECT u.id, u.display_name FROM enrollments e JOIN users u ON u.id = e.user_id JOIN roster_credentials r ON r.user_id = u.id
            WHERE e.class_id = ? AND e.status = 'active' AND u.status = 'active' AND u.auth_type = 'roster' ORDER BY u.display_name, u.id", [$classId]);
    }

    /** Says nothing about the child, and fits only this class, this browser and the next 15 minutes. $front: the end, and 6 random bytes. */
    private static function handle(App $app, string $front, int $classId, int $userId, string $device): string
    {
        $key = hash_hkdf('sha256', $app->config->get('csrf_key'), 32, 'snowday roster handle');
        return strtr(base64_encode($front . substr(hash_hmac('sha256', "$front|$classId|$userId|$device", $key, true), 0, 8)), '+/', '-_');
    }

    private static function childOf(App $app, string $handle, int $classId, string $device): ?int
    {
        $raw = base64_decode(strtr($handle, '-_', '+/'), true);
        if ($raw === false || strlen($raw) !== 18 || unpack('N', $raw)[1] <= time()) {
            return null;
        }
        $found = null;
        foreach (self::children($app->db, $classId) as $child) {
            if (hash_equals(self::handle($app, substr($raw, 0, 10), $classId, $child['id'], $device), $handle)) {
                $found = $child['id'];
            }
        }
        return $found;
    }

    /** Count one try everywhere, or, when one of the limits is reached, nowhere. @param array<string,string> $who rule => whom */
    private static function count(App $app, array $who): void
    {
        $done = [];
        foreach ($who as $rule => $one) {
            $done[$rule] = $one;
            try {
                $app->limits->hit($rule, $one);
            } catch (ApiError $e) {
                self::uncount($app, $done);
                throw $e;
            }
        }
    }

    /** @param array<string,string> $who */
    private static function uncount(App $app, array $who): void
    {
        foreach ($who as $rule => $one) {
            $app->limits->refund($rule, $one);
        }
    }

    /** Nobody is signed in here, so there is no actor. That it went wrong, never with what. */
    private static function audit(Call $call, string $action, int $classId, int $userId): void
    {
        $call->app->db->run("INSERT INTO audit_log (actor_id, actor_role, action, class_id, target_type, target_id, ip_hmac, created_at)
            VALUES (NULL, 'system', ?, ?, 'user', ?, ?, ?)", [$action, $classId, $userId, Accounts::network($call->app, $call->request->ip), Work::now()]);
    }
}

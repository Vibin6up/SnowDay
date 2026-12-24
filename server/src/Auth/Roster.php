<?php
declare(strict_types=1);

namespace SnowDay\Auth;

use SnowDay\Classes\{Agreement, ClassError, Codes, Work};
use SnowDay\Core\{ApiError, App, Call, Db, Response};

/**
 * Signing in with a class code, a name and pictures (PLAT-25). Both calls come from somebody nobody knows yet, and a whole school
 * shares one address. So what refuses pictures is the child's own lock, what refuses class codes leaves alone every
 * class that was used on that network before, and the ceiling of a class is far above what children do.
 */
final class Roster
{
    /** Wrong tries that lock a child, on whatever device, until the teacher unlocks them or gives new pictures. */
    public const TRIES = 5;
    private const HANDLE_S = 900;
    private const SEEN_DAYS = 30;
    /** So many wrong pictures in one class in ten minutes, and its teacher is told. */
    private const MANY = 30;

    /** The children of a class who sign in with pictures: their names and badges, and a handle for each that is good for 15 minutes. */
    public static function names(Call $call): Response
    {
        $f = $call->fields();
        $typed = $f->text('code', 40);
        $f->done();
        $classId = self::classOf($call, $typed, self::isFlood($call));
        $front = pack('N', time() + self::HANDLE_S) . random_bytes(6);
        return Response::json(['taps' => self::taps($call->app, $classId), 'names' => array_map(fn (array $child): array => ['handle' => self::handle($call->app, $front, $classId, $child['id']),
            'display_name' => $child['display_name'], 'badge' => $child['badge'] === null ? null : (int) $child['badge']], self::children($call->app->db, $classId))]);
    }

    public static function signIn(Call $call): Response
    {
        $f = $call->fields();
        $typed = $f->text('code', 40);
        $handle = $f->text('handle', 40);
        $pictures = $call->body['pictures'] ?? null;
        if (!Pictures::areValid($pictures)) {
            $f->problem('pictures', 'Tap your pictures.');
        }
        $f->done();
        $flood = self::isFlood($call);
        $classId = self::classOf($call, $typed, $flood);
        $userId = self::childOf($call->app, $handle, $classId) ?? throw ($flood ? ApiError::of('slow_down', 60) : RosterError::of('names_again'));
        $answer = Work::run($call->app->db, fn (Db $db): Response|ApiError => self::attempt($call, $db, $classId, $userId, $pictures));
        if ($answer instanceof Response) {
            return $answer;
        }
        if (isset($answer->fields['tries_left'])) {          // the pictures were compared, and wrong
            self::tellTeacher($call, $classId);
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
        $user = $db->one("SELECT id, role FROM users WHERE id = ? AND status = 'active' AND role = 'student' FOR UPDATE", [$userId]);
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
        self::audit($call, 'roster.wrong_pictures', $classId, 'user', $userId);
        if ($left === 0) {
            self::audit($call, 'roster.locked', $classId, 'user', $userId);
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

    /** How many places the pad draws: 4 when new cards of the class have four, or while somebody's older card still has. */
    private static function taps(App $app, int $classId): int
    {
        $lengths = RosterWatch::lengths($app, $classId);
        return max([self::length($app->db, $classId), ...array_keys($lengths)]);
    }

    /** How many pictures a new card of this class has. */
    public static function length(Db $db, int $classId): int
    {
        return (int) ($db->one('SELECT pin_length FROM class_pictures WHERE class_id = ?', [$classId])['pin_length'] ?? Pictures::LENGTH);
    }

    /** Far more requests than a school can make. Then only what names a class of this network and a child in it is still answered. */
    private static function isFlood(Call $call): bool
    {
        $limits = $call->app->limits;
        return $limits->tally('roster_flood', $limits->site($call->request->ip)) > $limits->most('roster_flood');
    }

    /**
     * The class of a typed code, or code_not_found: the same words, after the same one query, for a wrong code, a class without
     * picture login, an archived class and a paused teacher. Codes that do not work are counted for the network. Over the limit
     * a right code that was never used there gets the same slow_down as a wrong one, or the limit would tell which are right.
     */
    private static function classOf(Call $call, string $typed, bool $flood, bool $anyLogin = false): int
    {
        // "------" is no code, but it is asked for all the same: a typing mistake takes as long as a wrong code.
        $class = $call->app->db->one("SELECT c.id, c.login_mode, c.flags_json FROM classes c JOIN users t ON t.id = c.owner_user_id
            WHERE c.join_code = ? AND c.status = 'active' AND t.status = 'active' AND (t.role = 'owner' OR t.approval = 'approved')" . ($anyLogin ? '' : " AND c.login_mode <> 'google'"),
            [Codes::tidy($typed) ?? '------']);
        $limits = $call->app->limits;
        $site = $limits->site($call->request->ip);
        $good = $class !== null && ($anyLogin || self::isOn($call->app, $class));
        // Asked for a wrong code as well, about class 0, so that both take the same steps.
        $seen = $limits->remembers('roster_seen', self::seenAs($call, $good ? (int) $class['id'] : 0));
        if (!$seen) {
            if ($flood) {
                throw ApiError::of('slow_down', 60);
            }
            // First, and for both: over the limit a real code takes the same steps as a wrong one, or the time would tell.
            $limits->check('roster_code', $site);
            if (!$good) {
                $limits->hit('roster_code', $site);
                throw ClassError::of('code_not_found');
            }
        }
        $classId = (int) $class['id'];
        self::holdBack($call, $classId);
        self::remember($call, $classId);
        return $classId;
    }

    /**
     * For the question "Join this class?" (Classes\JoinCalls::look): the class of a code, whichever way its children sign in. The
     * same steps and the same counters as for the names, so asking here gives nobody one guess more.
     */
    public static function lookUp(Call $call, string $typed): int
    {
        return self::classOf($call, $typed, self::isFlood($call), anyLogin: true);
    }

    /** One class on one network has a ceiling, for a machine that asks without end. It lasts for the rest of the minute, and the teacher sees it. */
    private static function holdBack(Call $call, int $classId): void
    {
        $limits = $call->app->limits;
        $who = $limits->secret('k', "$classId|" . $limits->site($call->request->ip));
        if ($limits->tally('roster_class', $who) <= $limits->most('roster_class')) {
            return;
        }
        if ($limits->first('roster_told', $who)) {
            self::audit($call, 'roster.flood', $classId, 'class', $classId);
        }
        throw ApiError::of('slow_down', max(1, 59 - time() % 60));
    }

    /** This class is used on this network. Kept 30 days from the last use, as one keyed hash of the two. */
    public static function remember(Call $call, int $classId): void
    {
        $call->app->limits->remember('roster_seen', self::seenAs($call, $classId), self::SEEN_DAYS);
    }

    private static function seenAs(Call $call, int $classId): string
    {
        $limits = $call->app->limits;
        return $limits->secret('s', "$classId|" . $limits->site($call->request->ip));
    }

    /**
     * Many wrong pictures in a class, or in a network, are written down once in ten minutes for the class page. Nobody is refused.
     * The class is counted in the log itself, which has a line for each wrong try.
     */
    private static function tellTeacher(Call $call, int $classId): void
    {
        $limits = $call->app->limits;
        $many = $limits->tally('roster_net', $limits->site($call->request->ip)) === $limits->most('roster_net') ? 'roster.many_wrong_net' : null;
        $n = $call->app->db->one("SELECT SUM(action = 'roster.wrong_pictures') AS wrong, SUM(action = 'roster.many_wrong') AS told FROM audit_log WHERE class_id = ? AND created_at > ?",
            [$classId, gmdate('Y-m-d H:i:s', time() - 600)]);
        if ((int) $n['wrong'] >= self::MANY && (int) $n['told'] === 0) {
            self::audit($call, 'roster.many_wrong', $classId, 'class', $classId);
        }
        if ($many !== null) {
            self::audit($call, $many, $classId, 'class', $classId);
        }
    }

    /** Everybody in the class with pictures, also children who came with Google (D89). @return list<array{id: int, display_name: string, badge: ?int}> */
    private static function children(Db $db, int $classId): array
    {
        return $db->all("SELECT u.id, u.display_name, b.badge FROM enrollments e JOIN users u ON u.id = e.user_id JOIN roster_credentials r ON r.user_id = u.id
            LEFT JOIN roster_badges b ON b.user_id = u.id WHERE e.class_id = ? AND e.status = 'active' AND u.status = 'active' AND u.role = 'student' AND NOT " . Agreement::BLOCKED . ' ORDER BY u.display_name, u.id', [$classId]);
    }

    /** Says nothing about the child, and fits only this class and the next 15 minutes. $front: the end, and 6 random bytes. */
    private static function handle(App $app, string $front, int $classId, int $userId): string
    {
        $key = hash_hkdf('sha256', $app->config->get('csrf_key'), 32, 'snowday roster handle');
        return strtr(base64_encode($front . substr(hash_hmac('sha256', "$front|$classId|$userId", $key, true), 0, 8)), '+/', '-_');
    }

    private static function childOf(App $app, string $handle, int $classId): ?int
    {
        $raw = base64_decode(strtr($handle, '-_', '+/'), true);
        if ($raw === false || strlen($raw) !== 18 || unpack('N', $raw)[1] <= time()) {
            return null;
        }
        $found = null;
        foreach (self::children($app->db, $classId) as $child) {
            if (hash_equals(self::handle($app, substr($raw, 0, 10), $classId, $child['id']), $handle)) {
                $found = $child['id'];
            }
        }
        return $found;
    }

    /** Nobody is signed in here, so there is no actor. That it went wrong, never with what. */
    private static function audit(Call $call, string $action, int $classId, string $type, int $targetId): void
    {
        $call->app->db->run("INSERT INTO audit_log (actor_id, actor_role, action, class_id, target_type, target_id, ip_hmac, created_at)
            VALUES (NULL, 'system', ?, ?, ?, ?, ?, ?)", [$action, $classId, $type, $targetId, Accounts::network($call->app, $call->request->ip), Work::now()]);
    }
}

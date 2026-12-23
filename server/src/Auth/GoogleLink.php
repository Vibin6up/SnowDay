<?php
declare(strict_types=1);

namespace SnowDay\Auth;

use SnowDay\Classes\{ClassError, Enrollments, JoinCalls, Work};
use SnowDay\Core\{ApiError, App, Call, Db, Response};

/**
 * "Add Google sign-in" to a child who has pictures (D89): the asking. Google proves who holds the Google account, but not that it
 * is this child's: a classmate may know the pictures. So asking changes nothing about the child until a teacher of the child's
 * class says yes (GoogleLinkTeacher). With the yes the Google id goes into the child's own row in "users", where every other
 * child's is, so signing in needs no second place to look, and one Google account can never belong to two.
 */
final class GoogleLink
{
    /** A request nobody answered counts as never made after this. */
    public const DAYS = 14;

    // ---------- the child ----------

    /** For the button in the game: may I ask, am I waiting, do I have it. The name is shown so that a child can see it is not theirs. */
    public static function mine(Call $call): Response
    {
        $db = $call->app->db;
        $me = $call->caller->userId;
        $google = $db->one('SELECT google_sub FROM users WHERE id = ?', [$me])['google_sub'] !== null;
        $row = $db->one("SELECT asked_at, expires_at, google_name, google_sub FROM google_links WHERE user_id = ? AND state = 'pending' AND expires_at > ?", [$me, Work::now()]);
        return Response::json(['google' => $google,
            'waiting' => $row === null ? null : self::forChild($db, $row),
            'can_ask' => !$google && $row === null && $call->app->config->googleClientId !== null && ($class = Enrollments::current($db, $me)) !== null && !Enrollments::isFamily($db, (int) $class['id'])]);
    }

    private static function forChild(Db $db, array $row): array
    {
        return ['asked_at' => Work::ms($row['asked_at']), 'expires_at' => Work::ms($row['expires_at']), 'google_name' => $row['google_name'], 'own_player' => EmptyPlayer::state($db, $row['google_sub'])];
    }

    public static function ask(Call $call): Response
    {
        return self::request($call, $call->caller->userId, null);
    }

    /** The wrong Google account was picked, or the request is not this child's doing. */
    public static function cancel(Call $call): Response
    {
        $me = $call->caller->userId;
        Work::run($call->app->db, function (Db $db) use ($call, $me): void {
            Work::lockUser($db, $me);
            if ($db->run("DELETE FROM google_links WHERE user_id = ? AND state = 'pending'", [$me]) === 1) {
                self::audit($call, 'google_link.cancelled', (int) (Enrollments::current($db, $me)['id'] ?? 0), $me);
            }
        });
        return Response::none();
    }

    // ---------- the teacher, with the child beside them ----------

    /** The child signs in to Google on the teacher's screen. It is a request like any other: the teacher still looks at it and says yes. */
    public static function askFor(Call $call): Response
    {
        return self::request($call, (int) $call->student['id'], (int) $call->class['id']);
    }

    // ---------- shared ----------

    /** @param int|null $classId the teacher's class; null when the child asks */
    private static function request(Call $call, int $childId, ?int $classId): Response
    {
        $f = $call->fields();
        $token = $f->text('credential', 8192);
        $f->done();
        $used = ['Set-Cookie' => SignIn::sessions($call)->setCookie('sd_nonce', '')];         // every try starts with a new number
        try {
            // Every try counts, good or bad, for the child: 5 in 15 minutes and 20 a day, the numbers of the class codes, in a counter
            // of its own. Google's sign-in counters for the network count as well, in person().
            $limits = $call->app->limits;
            $limits->hit('join', $limits->secret('g', "google link|$childId"));
            $who = SignIn::person($call, $token);
            self::tidy($call->app->db);
            $row = Work::run($call->app->db, fn (Db $db): array => self::write($call, $db, $who, $childId, $classId));
        } catch (ApiError $e) {
            if (in_array($e->errorCode, ['google_taken', 'google_not_for_players', 'google_has_player'], true)) {
                self::audit($call, 'google_link.blocked', $classId ?? (int) (Enrollments::current($call->app->db, $childId)['id'] ?? 0), $childId, ['why' => $e->errorCode]);
            }
            $e->headers += $used;
            throw $e;
        }
        return Response::json(['state' => 'waiting'] + ($classId === null
            ? self::forChild($call->app->db, $row) : ['request' => GoogleLinkTeacher::show($call->app->db, $row)]), 202, $used);
    }

    /** Holds the child's row: whoever changes the child's class, pictures or link holds it too. */
    private static function write(Call $call, Db $db, Identity $who, int $childId, ?int $classId): array
    {
        $user = Work::lockUser($db, $childId);
        if ($user['role'] !== 'student' || $user['status'] !== 'active') {
            throw ApiError::of('not_found');
        }
        $class = (int) (Enrollments::current($db, $childId)['id'] ?? 0);
        if ($classId !== null && $class !== $classId) {
            throw ClassError::of('not_in_class');
        }
        if ($class === 0) {
            throw GoogleLinkError::of('no_class');              // nobody there who could say yes
        }
        // A Google account of a school could end up with a player at home, on a parent's word alone (D115). So: no links here at all.
        if (Enrollments::isFamily($db, $class)) {
            throw GoogleLinkError::of('family_class');
        }
        if ($user['google_sub'] !== null) {
            throw GoogleLinkError::of('has_google');
        }
        $now = Work::now();
        $db->run("DELETE FROM google_links WHERE user_id = ? AND state = 'pending' AND expires_at <= ?", [$childId, $now]);
        // Never replaced: the teacher could be looking at the first one while a second takes its place.
        if ($db->one('SELECT user_id FROM google_links WHERE user_id = ?', [$childId]) !== null) {
            throw GoogleLinkError::of('link_waiting');
        }
        // An empty player of the Google account's own is no reason to refuse: the teacher is asked about it with the yes.
        $why = self::problem($call->app, $who);
        if ($why !== null) {
            throw self::no($why);
        }
        $row = ['user_id' => $childId, 'public_id' => Accounts::publicId(), 'state' => 'pending', 'started' => $classId === null ? 'child' : 'teacher', 'google_sub' => $who->sub,
            'email_hmac' => $who->fingerprint, 'email_domain' => $who->domain, 'hd' => $who->hd, 'google_name' => $who->nameSource === 'google' && !$who->nameIsMail ? $who->name : null,
            'google_account' => self::kind($call, $who, $class), 'asked_at' => $now, 'expires_at' => gmdate('Y-m-d H:i:s', time() + self::DAYS * 86400)];
        try {
            $db->run('INSERT INTO google_links (' . implode(', ', array_keys($row)) . ') VALUES (' . implode(', ', array_fill(0, count($row), '?')) . ')', array_values($row));
        } catch (\PDOException $e) {
            throw self::isTwice($e) ? GoogleLinkError::of('google_taken') : $e;         // another child waits for this Google account
        }
        self::audit($call, 'google_link.asked', $class, $childId, ['started' => $row['started'], 'account' => $row['google_account']]);
        return $row;
    }

    /**
     * Why this Google account may not become a child's, or null. Asked when the child asks and again with the yes. "Taken" does not say
     * by whom: a grown-up's, waiting, denied, paused or closed. Only a player in use is told apart, because a child who began on the front
     * page has to understand it; whoever holds the Google account could see that by signing in.
     *
     * The owner's rules are asked with the address in hand, when the child asks. The address is not kept (D32), so with the yes they are
     * asked again only where no pattern has a say: a new staff ending still counts, and a student told by a pattern is not judged blind.
     */
    public static function problem(App $app, Identity $who): ?string
    {
        $db = $app->db;
        $now = Work::now();
        $own = EmptyPlayer::of($db, $who->sub);
        // An adult's address counts too, whatever its Google id: two accounts must not share it.
        if (($own !== null && ($own['role'] !== 'student' || $own['status'] !== 'active'))
            || $db->one("SELECT id FROM users WHERE email_hmac = ? AND role <> 'student' LIMIT 1", [$who->fingerprint]) !== null) {
            return 'google_taken';
        }
        $owner = $app->config->get('owner_email');
        $isAdults = (is_string($owner) && hash_equals(Identity::fingerprintOf($owner, $app->config), $who->fingerprint))
            || ($db->one("SELECT v FROM app_kv WHERE k = 'owner_sub'")['v'] ?? null) === $who->sub
            || $db->one("SELECT id FROM role_preassignments WHERE email_hmac = ? AND role <> 'student' AND expires_at > ?", [$who->fingerprint, $now]) !== null
            || $db->one('SELECT id FROM class_invites WHERE email_hmac = ? AND expires_at > ? LIMIT 1', [$who->fingerprint, $now]) !== null
            || $db->one('SELECT id FROM teacher_codes WHERE bound_email_hmac = ? LIMIT 1', [$who->fingerprint]) !== null;
        // Google does not vouch for this address, so no rule reads its ending. One that looks like a school's staff is refused all the same.
        if ($who->domain === null && $who->email !== '') {
            $isAdults = $isAdults || $db->one("SELECT id FROM domain_rules WHERE domain = ? AND outcome = 'staff' AND local_pattern IS NULL LIMIT 1", [substr((string) strrchr($who->email, '@'), 1)]) !== null;
        }
        // "staff", whatever kind of it the owner's rules know, and "blocked".
        $accounts = new Accounts($app, '');
        $rule = $who->email === '' && $accounts->needsAddress($who) ? '' : (string) $accounts->rule($who);
        if ($isAdults || str_starts_with($rule, 'staff') || $rule === 'blocked') {
            return 'google_not_for_players';
        }
        return $own !== null && !EmptyPlayer::isEmpty($db, (int) $own['id']) ? 'google_has_player' : null;
    }

    /** The refusal, with what a screen needs to say what happened and what to do. */
    public static function no(string $why): ApiError
    {
        return GoogleLinkError::of($why, $why === 'google_has_player' ? ['own_player' => 'used', 'what_to_do' => 'ask_teacher'] : []);
    }

    /**
     * What the teacher is told in place of the address: "student" only when the owner's rules say so, or when it is a student ending inside
     * this class's own school. "student" in some other Workspace's name proves nothing: anybody can buy one, so that is "school"
     * (any school or company), and "personal" is anybody's own account.
     */
    private static function kind(Call $call, Identity $who, int $classId): string
    {
        $says = (new Accounts($call->app, $call->request->ip))->studentBy($who);
        if ($says === 'domain') {
            $school = $call->app->db->one('SELECT COALESCE(c.org_hd, t.hd) AS hd FROM classes c JOIN users t ON t.id = c.owner_user_id WHERE c.id = ?', [$classId])['hd'] ?? null;
            $says = JoinCalls::sameSchool($who->hd, $school) ? $says : null;
        }
        return $says !== null ? 'student' : ($who->hd !== null ? 'school' : 'personal');
    }

    /**
     * At the sign-in: this Google account waits for a teacher's yes. Signing in now would make it an account of its own, which would be in
     * the way. Only while there is a teacher who can answer: the child must be in a class.
     */
    public static function holdBack(App $app, Identity $who): void
    {
        if ($app->db->one("SELECT l.user_id FROM google_links l JOIN enrollments e ON e.live_user = l.user_id LEFT JOIN users u ON u.google_sub = l.google_sub
            WHERE l.google_sub = ? AND l.state = 'pending' AND l.expires_at > ? AND u.id IS NULL", [$who->sub, Work::now()]) !== null) {
            throw GoogleLinkError::of('google_waiting');
        }
    }

    /** Nobody is there to answer any more: the child was taken out, or the class was archived. For Enrollments::end(), which holds the child's row. */
    public static function close(Db $db, int $userId, int $classId): void
    {
        if ($db->run("DELETE FROM google_links WHERE user_id = ? AND state = 'pending'", [$userId]) === 1) {
            $db->run("INSERT INTO audit_log (actor_id, actor_role, action, class_id, target_type, target_id, created_at) VALUES (NULL, 'system', 'google_link.closed', ?, 'user', ?, ?)",
                [$classId, $userId, Work::now()]);
        }
    }

    /**
     * Requests that ran out, or whose child is in no class, keep nothing of the Google account. Owner\WaitingCleanup calls this every
     * night; when somebody asks, a few go at a time. One by one, by key, so nobody waits long.
     */
    public static function tidy(Db $db, int $most = 20, ?int $now = null): int
    {
        $now = gmdate('Y-m-d H:i:s', $now ?? time());
        $due = "state = 'pending' AND (expires_at <= ? OR NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.live_user = google_links.user_id))";
        $gone = 0;
        foreach ($db->all("SELECT user_id FROM google_links WHERE $due LIMIT $most", [$now]) as $old) {
            $gone += $db->run("DELETE FROM google_links WHERE user_id = ? AND $due", [$old['user_id'], $now]);
        }
        return $gone;
    }

    /** Did the database refuse a second one of the same? */
    public static function isTwice(\PDOException $e): bool
    {
        return ($e->errorInfo[1] ?? 0) === 1062;
    }

    /** Never a name, a domain or a Google id. */
    public static function audit(Call $call, string $action, int $classId, int $childId, array $details = []): void
    {
        Work::audit($call, $action, $classId, 'user', $childId, $details);
    }
}

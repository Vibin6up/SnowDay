<?php
declare(strict_types=1);

namespace SnowDay\Auth;

use SnowDay\Classes\{ClassError, Enrollments, Work};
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
        $row = $db->one("SELECT asked_at, expires_at, google_name FROM google_links WHERE user_id = ? AND state = 'pending' AND expires_at > ?", [$me, Work::now()]);
        return Response::json(['google' => $google,
            'waiting' => $row === null ? null : ['asked_at' => Work::ms($row['asked_at']), 'expires_at' => Work::ms($row['expires_at']), 'google_name' => $row['google_name']],
            'can_ask' => !$google && $row === null && $call->app->config->googleClientId !== null && Enrollments::current($db, $me) !== null]);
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
            if (in_array($e->errorCode, ['google_taken', 'google_not_for_players'], true)) {
                self::audit($call, 'google_link.blocked', $classId ?? (int) (Enrollments::current($call->app->db, $childId)['id'] ?? 0), $childId, ['why' => $e->errorCode]);
            }
            $e->headers += $used;
            throw $e;
        }
        return Response::json(['state' => 'waiting'] + ($classId === null
            ? ['asked_at' => Work::ms($row['asked_at']), 'expires_at' => Work::ms($row['expires_at']), 'google_name' => $row['google_name']]
            : ['request' => GoogleLinkTeacher::show($row)]), 202, $used);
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
        if ($user['google_sub'] !== null) {
            throw GoogleLinkError::of('has_google');
        }
        $now = Work::now();
        $db->run("DELETE FROM google_links WHERE user_id = ? AND state = 'pending' AND expires_at <= ?", [$childId, $now]);
        // Never replaced: the teacher could be looking at the first one while a second takes its place.
        if ($db->one('SELECT user_id FROM google_links WHERE user_id = ?', [$childId]) !== null) {
            throw GoogleLinkError::of('link_waiting');
        }
        $why = self::problem($call->app, $who);
        if ($why !== null) {
            throw GoogleLinkError::of($why);
        }
        $row = ['user_id' => $childId, 'public_id' => Accounts::publicId(), 'state' => 'pending', 'started' => $classId === null ? 'child' : 'teacher', 'google_sub' => $who->sub,
            'email_hmac' => $who->fingerprint, 'email_domain' => $who->domain, 'hd' => $who->hd, 'google_name' => $who->nameSource === 'google' ? $who->name : null,
            'google_account' => self::kind($call, $who), 'asked_at' => $now, 'expires_at' => gmdate('Y-m-d H:i:s', time() + self::DAYS * 86400)];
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
     * by whom, nor whether that account is a child's, a grown-up's, waiting, denied or paused.
     */
    public static function problem(App $app, Identity $who): ?string
    {
        $db = $app->db;
        $now = Work::now();
        // An adult's address counts too, whatever its Google id: two accounts must not share it.
        if ($db->one('SELECT id FROM users WHERE google_sub = ?', [$who->sub]) !== null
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
        $rule = (string) (new Accounts($app, ''))->rule($who);
        return $isAdults || str_starts_with($rule, 'staff') || $rule === 'blocked' ? 'google_not_for_players' : null;
    }

    /** What the teacher is told in place of the address: a student ending of a school, another school or company, or anybody's own account. */
    private static function kind(Call $call, Identity $who): string
    {
        if ((new Accounts($call->app, $call->request->ip))->rule($who) === 'student' || ($who->hd !== null && preg_match('/(^|\.)students?(\.|$)/D', $who->domain ?? '') === 1)) {
            return 'student';
        }
        return $who->hd !== null ? 'school' : 'personal';
    }

    /**
     * At the sign-in: this Google account waits for a teacher's yes. Signing in now would make it an account of its own, and then it
     * could never be added to the child.
     */
    public static function holdBack(App $app, Identity $who): void
    {
        if ($app->db->one("SELECT l.user_id FROM google_links l LEFT JOIN users u ON u.google_sub = l.google_sub
            WHERE l.google_sub = ? AND l.state = 'pending' AND l.expires_at > ? AND u.id IS NULL", [$who->sub, Work::now()]) !== null) {
            throw GoogleLinkError::of('google_waiting');
        }
    }

    /** Requests that ran out keep nothing of the Google account. The nightly job calls this too; here a few go at a time, one by one. */
    public static function tidy(Db $db, int $most = 20): int
    {
        $gone = 0;
        foreach ($db->all("SELECT user_id FROM google_links WHERE state = 'pending' AND expires_at <= ? LIMIT $most", [$now = Work::now()]) as $old) {
            $gone += $db->run("DELETE FROM google_links WHERE user_id = ? AND state = 'pending' AND expires_at <= ?", [$old['user_id'], $now]);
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

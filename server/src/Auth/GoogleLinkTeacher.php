<?php
declare(strict_types=1);

namespace SnowDay\Auth;

use SnowDay\Classes\{Agreement, ClassError, Enrollments, Work};
use SnowDay\Core\{ApiError, Call, Db, Response};

/**
 * "Add Google sign-in", the grown-ups' side (D89): who asks, yes, no, and undo. For staff who may edit the child's class, and for the
 * site's owner. The yes names the request that was on the screen, so it can never fall on another one.
 */
final class GoogleLinkTeacher
{
    private const WAITS = "l.state = 'pending' AND l.expires_at > ?";

    /**
     * The children of the class: who has Google, who has pictures, who waits for a yes. With picture_login false, undoing a link
     * leaves the child no way in until it is on again: the page says so.
     */
    public static function list(Call $call): Response
    {
        $rows = $call->app->db->all("SELECT u.public_id AS child, u.display_name, u.google_sub IS NOT NULL AS google, r.pin_pictures IS NOT NULL AS pictures, l.*
            FROM enrollments e JOIN users u ON u.id = e.user_id LEFT JOIN roster_credentials r ON r.user_id = u.id
            LEFT JOIN google_links l ON l.user_id = u.id AND (l.state = 'linked' OR " . self::WAITS . ")
            WHERE e.class_id = ? AND e.status = 'active' AND u.status = 'active' AND u.role = 'student' AND NOT " . Agreement::BLOCKED . ' ORDER BY u.display_name, u.id', [Work::now(), $call->class['id']]);
        $class = $call->app->db->one('SELECT login_mode, flags_json FROM classes WHERE id = ?', [$call->class['id']]);
        return Response::json(['picture_login' => Roster::isOn($call->app, $class), 'students' => array_map(function (array $r) use ($call): array {
            $linked = $r['google'] ? self::linked($r) : null;
            return ['id' => $r['child'], 'display_name' => $r['display_name'], 'google' => (bool) $r['google'], 'pictures' => (bool) $r['pictures'],
                'linked' => $linked,
                // Two accounts became this one: until then the owner can take them apart. Undo Google is another thing, and is always there.
                'apart_until' => $linked === null ? null : SameChild::until($call->app->db, (int) $r['user_id']), 'request' => $r['state'] === 'pending' ? self::show($call->app->db, $r) : null];
        }, $rows)]);
    }

    /** An approved link that can be undone, or null. */
    private static function linked(array $r): ?array
    {
        return $r['state'] === 'linked' ? ['approved_at' => Work::ms($r['approved_at']), 'google_name' => $r['google_name'], 'google_account' => $r['google_account']] : null;
    }

    /** The same for one child, beside new pictures: those alone do not put a wrongly approved Google account out, only the undo does. */
    public static function linkOf(Db $db, int $childId): ?array
    {
        $r = $db->one("SELECT l.* FROM google_links l JOIN users u ON u.id = l.user_id WHERE l.user_id = ? AND l.state = 'linked' AND u.google_sub IS NOT NULL", [$childId]);
        return $r === null ? null : self::linked($r);
    }

    /** @return list<string> the children of the class whose Google account was added here */
    public static function linkedIn(Db $db, int $classId): array
    {
        return array_column($db->all("SELECT u.public_id FROM google_links l JOIN enrollments e ON e.live_user = l.user_id JOIN users u ON u.id = l.user_id
            WHERE e.class_id = ? AND l.state = 'linked' AND u.google_sub IS NOT NULL ORDER BY u.display_name, u.id", [$classId]), 'public_id');
    }

    /** What there is to judge by: never the address or its domain. "own_player": the Google account has a player of its own, "empty" or "used". */
    public static function show(Db $db, array $r): array
    {
        return ['id' => $r['public_id'], 'asked_at' => Work::ms($r['asked_at']), 'expires_at' => Work::ms($r['expires_at']), 'started_by' => $r['started'],
            'google_name' => $r['google_name'], 'google_account' => $r['google_account'], 'own_player' => EmptyPlayer::state($db, $r['google_sub'])];
    }

    /** For the badge on the class. */
    public static function waiting(Db $db, int $classId): int
    {
        return (int) $db->one('SELECT COUNT(*) AS n FROM google_links l JOIN enrollments e ON e.live_user = l.user_id WHERE e.class_id = ? AND ' . self::WAITS, [$classId, Work::now()])['n'];
    }

    public static function approve(Call $call): Response
    {
        return self::decide($call, (int) $call->class['id'], (int) $call->student['id'], true);
    }

    public static function refuse(Call $call): Response
    {
        return self::decide($call, (int) $call->class['id'], (int) $call->student['id'], false);
    }

    public static function undo(Call $call): Response
    {
        return self::cut($call, (int) $call->class['id'], (int) $call->student['id']);
    }

    // ---------- the site's owner: the same, for every class ----------

    public static function ownerList(Call $call): Response
    {
        $rows = $call->app->db->all('SELECT l.*, u.public_id AS child, u.display_name, c.public_id AS class, c.name FROM google_links l JOIN users u ON u.id = l.user_id
            LEFT JOIN enrollments e ON e.live_user = l.user_id LEFT JOIN classes c ON c.id = e.class_id WHERE ' . self::WAITS . ' ORDER BY l.asked_at, l.user_id LIMIT 201', [Work::now()]);
        return Response::json(['requests' => array_map(fn (array $r): array => self::show($call->app->db, $r) + ['student' => ['id' => $r['child'], 'display_name' => $r['display_name']],
            'class' => $r['class'] === null ? null : ['id' => $r['class'], 'name' => $r['name']]], array_slice($rows, 0, 200)), 'more' => count($rows) > 200]);
    }

    public static function ownerApprove(Call $call): Response
    {
        return self::decide($call, ...self::ofRequest($call), yes: true);
    }

    public static function ownerRefuse(Call $call): Response
    {
        return self::decide($call, ...self::ofRequest($call), yes: false);
    }

    public static function ownerUndo(Call $call): Response
    {
        $at = $call->app->db->one("SELECT e.class_id, u.id FROM users u LEFT JOIN enrollments e ON e.live_user = u.id WHERE u.public_id = ? AND u.role = 'student'", [$call->ids['uid']])
            ?? throw ApiError::of('not_found');
        return self::cut($call, $at['class_id'] === null ? null : (int) $at['class_id'], (int) $at['id']);
    }

    /** @return array{?int, int} the class the child of the request is in now, and the child */
    private static function ofRequest(Call $call): array
    {
        $at = $call->app->db->one('SELECT e.class_id, l.user_id FROM google_links l LEFT JOIN enrollments e ON e.live_user = l.user_id WHERE l.public_id = ?', [$call->ids['request']])
            ?? throw GoogleLinkError::of('link_gone');
        return [$at['class_id'] === null ? null : (int) $at['class_id'], (int) $at['user_id']];
    }

    // ---------- the changes ----------

    private static function decide(Call $call, ?int $classId, int $childId, bool $yes): Response
    {
        $f = $call->fields();
        $confirm = $call->body['confirm'] ?? false;
        is_bool($confirm) || $f->problem('confirm', 'This must be true or false.');
        $f->done();
        $removed = null;
        $why = EmptyPlayer::noting($call, function (Db $db) use ($call, $classId, $childId, $yes, $confirm, &$removed): ?string {
            $removed = null;                    // the transaction may run twice
            $user = $yes ? self::lock($db, $classId, $childId) : self::lockLoosely($db, $classId, $childId);
            // Looked up by the request and the child together, and only now, under the lock.
            $row = $db->one('SELECT l.* FROM google_links l WHERE l.user_id = ? AND l.public_id = ? AND ' . self::WAITS, [$childId, $call->ids['request'], Work::now()])
                ?? throw GoogleLinkError::of('link_gone');
            if (!$yes) {
                $db->run('DELETE FROM google_links WHERE user_id = ?', [$childId]);
                GoogleLink::audit($call, 'google_link.refused', (int) $classId, $childId);
                return null;
            }
            // Asked in a school class, and the child is in a family class by now: also not with the site owner's yes.
            if (Enrollments::isFamily($db, (int) $classId)) {
                throw GoogleLinkError::of('family_class');
            }
            if ($user['google_sub'] !== null) {
                throw GoogleLinkError::of('has_google');
            }
            $why = self::tie($call, $db, $row, $confirm, $removed);
            if ($why !== null) {
                // It can never come true now, so it goes. Said after the transaction: thrown in here, it would bring the request back.
                $db->run('DELETE FROM google_links WHERE user_id = ?', [$childId]);
                GoogleLink::audit($call, 'google_link.blocked', $classId, $childId, ['why' => $why]);
                $removed === null || EmptyPlayer::note($removed);
                return $why;
            }
            $db->run("UPDATE google_links SET state = 'linked', google_sub = NULL, email_hmac = NULL, email_domain = NULL, hd = NULL, approved_by = ?, approved_at = ? WHERE user_id = ?",
                [$call->caller->userId, Work::now(), $childId]);
            GoogleLink::audit($call, 'google_link.approved', $classId, $childId, ['account' => $row['google_account']]);
            $removed === null || EmptyPlayer::note($removed);          // after everything that can still fail
            return null;
        });
        return $why !== null ? throw GoogleLink::no($why)
            : Response::json(['google' => $yes] + ($yes ? ['removed_empty_player' => $removed !== null, 'linked' => self::linkOf($call->app->db, $childId)] : []));
    }

    /**
     * The Google id moves into the child's row. From then on the child is a Google child like any other, with pictures. "hd" stays the
     * school the teacher's list gave: a private account must not lock the child out of the own school's classes.
     */
    private static function tie(Call $call, Db $db, array $row, bool $confirm, ?array &$removed): ?string
    {
        $who = Identity::fromArray(['sub' => $row['google_sub'], 'fp' => bin2hex($row['email_hmac']), 'domain' => $row['email_domain'], 'hd' => $row['hd'], 'name' => '', 'name_source' => 'auto']);
        $own = EmptyPlayer::of($db, $who->sub, lock: true);          // held, so that nothing can be saved in it between the look and the end
        $why = GoogleLink::problem($call->app, $who);
        if ($why !== null) {
            return $why;
        }
        if ($own !== null) {
            if (!$confirm) {
                throw GoogleLinkError::of('google_has_empty_player', ['own_player' => 'empty', 'confirm' => 'remove_and_link']);        // the request goes on waiting
            }
            $removed = EmptyPlayer::remove($call, $db, (int) $own['id']);
        }
        try {
            $db->run("UPDATE users SET auth_type = 'google', google_sub = ?, email_hmac = ?, email_domain = ? WHERE id = ?", [$who->sub, $who->fingerprint, $who->domain, $row['user_id']]);
            return null;
        } catch (\PDOException $e) {
            return GoogleLink::isTwice($e) ? 'google_taken' : throw $e;         // it became somebody's account in this very moment
        }
    }

    /** Back to pictures only. Nothing of the Google account stays, and every session ends: one of them may have come through it. */
    private static function cut(Call $call, ?int $classId, int $childId): Response
    {
        Work::run($call->app->db, function (Db $db) use ($call, $classId, $childId): void {
            $user = $classId === null ? self::lockLoosely($db, null, $childId) : self::lock($db, $classId, $childId);
            // Only what was added here. For a child who joined with Google, the Google account is the account.
            if ($user['google_sub'] === null || $db->run("DELETE FROM google_links WHERE user_id = ? AND state = 'linked'", [$childId]) !== 1) {
                throw GoogleLinkError::of('not_linked');
            }
            SameChild::park($db, $user) || $db->run("UPDATE users SET auth_type = 'roster', google_sub = NULL, email_hmac = NULL, email_domain = NULL WHERE id = ?", [$childId]);
            SignIn::sessions($call)->revokeAll($childId);
            GoogleLink::audit($call, 'google_link.undone', (int) $classId, $childId);
        });
        $class = $classId === null ? null : $call->app->db->one('SELECT login_mode, flags_json FROM classes WHERE id = ?', [$classId]);
        return Response::json(['google' => false, 'can_sign_in' => $class !== null && Roster::isOn($call->app, $class)]);
    }

    /** The class and then the child, as Work says. The child must be in it at this moment: after a move it is the new teacher's to say. */
    private static function lock(Db $db, ?int $classId, int $childId): array
    {
        if ($classId === null) {
            throw ClassError::of('not_in_class');
        }
        Work::lockActive($db, $classId);
        $user = Work::lockUser($db, $childId);
        if ($user['role'] !== 'student' || $user['status'] !== 'active' || (Enrollments::find($db, $classId, $childId)['status'] ?? '') !== 'active') {
            throw ClassError::of('not_in_class');
        }
        return $user;
    }

    /**
     * For a "no", and for the owner's undo: also when the child is in no class now, or the class is archived. A teacher then must have had
     * the child in this class; while the child is in another one, it is that teacher's to say.
     */
    private static function lockLoosely(Db $db, ?int $classId, int $childId): array
    {
        if ($classId !== null && (Work::lockClass($db, $classId)['status'] ?? 'deleted') === 'deleted') {
            throw ApiError::of('not_found');
        }
        $user = Work::lockUser($db, $childId);
        $now = Enrollments::current($db, $childId);
        $was = $classId === null ? null : Enrollments::find($db, $classId, $childId);
        if ($user['role'] !== 'student' || ($now === null ? $classId !== null && ($was['ended_at'] ?? null) === null : (int) $now['id'] !== $classId)) {
            throw ClassError::of('not_in_class');
        }
        return $user;
    }
}

<?php
declare(strict_types=1);

namespace SnowDay\Auth;

use SnowDay\Core\{App, Db};

/**
 * Who tries a child's pictures, for the teacher only. The lock is forgotten when the child signs in; this is not: it counts the
 * lines of the log since the pictures were last set, so somebody who tries a few now and then shows as well.
 */
final class RosterWatch
{
    private const MANY = 10;                 // in the last 7 days: worth a look

    /** @return array<int, array{public_id: string, locked: bool, wrong_tries: int, last_wrong_at: ?string, attention: bool, badge: ?int}> by the child's number, sorted by name */
    public static function children(Db $db, int $classId): array
    {
        $out = [];
        foreach ($db->all("SELECT r.user_id, u.public_id, r.failed_count, b.badge, COUNT(a.id) AS wrong, COALESCE(SUM(a.created_at > ?), 0) AS lately, MAX(a.created_at) AS last_at
            FROM enrollments e JOIN roster_credentials r ON r.user_id = e.user_id JOIN users u ON u.id = e.user_id LEFT JOIN roster_badges b ON b.user_id = e.user_id
            LEFT JOIN audit_log a ON a.target_type = 'user' AND a.target_id = r.user_id AND a.action = 'roster.wrong_pictures'
                AND a.id > COALESCE((SELECT MAX(z.id) FROM audit_log z WHERE z.target_type = 'user' AND z.target_id = r.user_id AND z.action = 'roster.reset'), 0)
            WHERE e.class_id = ? AND e.status = 'active' AND u.status = 'active' AND u.role = 'student'
            GROUP BY r.user_id, u.public_id, r.failed_count, b.badge, u.display_name, u.id ORDER BY u.display_name, u.id", [gmdate('Y-m-d H:i:s', time() - 7 * 86400), $classId]) as $r) {
            $out[(int) $r['user_id']] = ['public_id' => $r['public_id'], 'locked' => (int) $r['failed_count'] >= Roster::TRIES, 'wrong_tries' => (int) $r['wrong'],
                'last_wrong_at' => $r['last_at'], 'attention' => (int) $r['lately'] >= self::MANY, 'badge' => $r['badge'] === null ? null : (int) $r['badge']];
        }
        return $out;
    }

    /** @return array<int, int> how many children have a card of three pictures, and of four */
    public static function lengths(App $app, int $classId): array
    {
        $out = [];
        foreach ($app->db->all("SELECT r.user_id, r.pin_pictures FROM enrollments e JOIN roster_credentials r ON r.user_id = e.user_id JOIN users u ON u.id = e.user_id
            WHERE e.class_id = ? AND e.status = 'active' AND u.status = 'active' AND u.role = 'student'", [$classId]) as $r) {
            $set = Pictures::open($r['pin_pictures'], (int) $r['user_id'], $app->config);
            if ($set !== null) {
                $out[count($set)] = ($out[count($set)] ?? 0) + 1;
            }
        }
        return $out;
    }

    /** For the class itself. pictures_other_length: cards made before the teacher changed the number, which still work. */
    public static function counts(App $app, int $classId): array
    {
        $all = self::children($app->db, $classId);
        $length = Roster::length($app->db, $classId);
        return ['pin_length' => $length, 'pictures_other_length' => array_sum(array_diff_key(self::lengths($app, $classId), [$length => 0])),
            'pictures_locked' => count(array_filter($all, fn (array $c): bool => $c['locked'])), 'pictures_attention' => count(array_filter($all, fn (array $c): bool => $c['attention'])) + (int) self::wasFlooded($app->db, $classId),
            'google_waiting' => GoogleLinkTeacher::waiting($app->db, $classId)];
    }

    /** Did a machine ask for this class without end, within a day? Counts as one more thing to look at. */
    private static function wasFlooded(Db $db, int $classId): bool
    {
        return $db->one("SELECT id FROM audit_log WHERE class_id = ? AND created_at > ? AND action = 'roster.flood' LIMIT 1", [$classId, gmdate('Y-m-d H:i:s', time() - 86400)]) !== null;
    }

    /** When the class, or its network, last had very many wrong tries at once, within a day. */
    public static function lastAlert(Db $db, int $classId): ?string
    {
        return $db->one("SELECT MAX(created_at) AS at FROM audit_log WHERE class_id = ? AND created_at > ? AND action IN ('roster.many_wrong', 'roster.many_wrong_net', 'roster.flood')",
            [$classId, gmdate('Y-m-d H:i:s', time() - 86400)])['at'];
    }
}

<?php
declare(strict_types=1);

namespace SnowDay\Auth;

use SnowDay\Classes\Work;
use SnowDay\Core\{Call, Db, Response};

/**
 * A shape in a colour beside each name on "Tap your name", and on the printed card: a child who cannot read finds it by looking (finding B4).
 *
 * It is not a secret and says nothing about one. It is drawn by chance, or picked by the teacher, never worked out from the pictures, and
 * no shape is one of the twelve login pictures. So it may stand where the names stand.
 */
final class Badges
{
    /** teach/img/badges.json lists the shapes and the colours; the number is shape * COLOURS + colour. The order there and these two never change. */
    public const SHAPES = 12;
    public const COLOURS = 6;
    public const ALL = self::SHAPES * self::COLOURS;

    /**
     * Everybody in the class with a card gets one, and no two the same: also after a move from another class. The one who was here first keeps it.
     * Enrollments::enter() asks for it, and whoever makes a first card.
     * Shapes are used up evenly, so that on a black and white card the shape alone is nearly enough. The caller holds the class.
     */
    public static function give(Db $db, int $classId, int $newcomer = 0): void
    {
        $used = $lack = [];
        foreach ($db->all("SELECT r.user_id, b.badge FROM enrollments e JOIN roster_credentials r ON r.user_id = e.user_id LEFT JOIN roster_badges b ON b.user_id = r.user_id
            WHERE e.class_id = ? AND e.status = 'active' ORDER BY r.user_id = ?, e.joined_at, r.user_id", [$classId, $newcomer]) as $r) {
            if ($r['badge'] === null || isset($used[(int) $r['badge']])) {
                $lack[] = (int) $r['user_id'];
            } else {
                $used[(int) $r['badge']] = true;
            }
        }
        foreach ($lack as $userId) {
            $new = self::free($used);
            $used[$new] = true;
            self::put($db, $userId, $new);
        }
    }

    private static function put(Db $db, int $userId, int $badge): void
    {
        $db->run('REPLACE INTO roster_badges (user_id, badge) VALUES (?, ?)', [$userId, $badge]);
    }

    /** @param array<int,true> $used */
    private static function free(array $used): int
    {
        if (count($used) >= self::ALL) {
            return random_int(0, self::ALL - 1);            // more children than badges: some share one, and the name tells them apart
        }
        $times = array_fill(0, self::SHAPES, 0);
        foreach (array_keys($used) as $badge) {
            $times[intdiv($badge, self::COLOURS)]++;
        }
        $free = array_values(array_filter(range(0, self::ALL - 1), fn (int $b): bool => !isset($used[$b]) && $times[intdiv($b, self::COLOURS)] === min($times)));
        return $free[random_int(0, count($free) - 1)];
    }

    /** The teacher picks one for a child. If a classmate has it, the two swap, so no card is without. */
    public static function pick(Call $call): Response
    {
        $f = $call->fields();
        $badge = $f->number('badge', 0, self::ALL - 1);
        $f->done();
        $swapped = Work::run($call->app->db, function (Db $db) use ($call, $badge): ?string {
            [$classId, $userId] = RosterTeacher::holdCard($call, $db);
            self::give($db, $classId);
            $old = (int) $db->one('SELECT badge FROM roster_badges WHERE user_id = ?', [$userId])['badge'];
            $other = $db->one("SELECT r.user_id, u.public_id FROM roster_badges r JOIN enrollments e ON e.live_user = r.user_id JOIN users u ON u.id = r.user_id
                WHERE e.class_id = ? AND r.badge = ? AND r.user_id <> ? LIMIT 1", [$classId, $badge, $userId]);
            self::put($db, $userId, $badge);
            $other === null || self::put($db, (int) $other['user_id'], $old);
            Work::audit($call, 'roster.badge', $classId, 'user', $userId);
            return $other['public_id'] ?? null;
        });
        return Response::json(['badge' => $badge, 'swapped_with' => $swapped]);
    }
}

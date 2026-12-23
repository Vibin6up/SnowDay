<?php
declare(strict_types=1);

namespace SnowDay\Classes;

use SnowDay\Core\Db;

/**
 * Removes one class for good, by the seven steps of SCHEMA.md, the only supported way. The statements are those of
 * tests/migrations/queries.txt word for word (a test compares them). The class must be marked "deleted" before.
 * It can stop at any point and be started again: the nightly job calls it for classes that are due or half done.
 */
final class Purge
{
    /** @var array<string,string> name => statement. A LIMIT step is repeated until it finds nothing. */
    public const STEPS = [
        'delete_class_1_roster_accounts' => "DELETE FROM users
WHERE auth_type = 'roster'
  AND id IN (SELECT user_id FROM enrollments WHERE class_id = :class_id)
  AND id NOT IN (SELECT user_id FROM enrollments WHERE class_id <> :class_id2 AND status <> 'pending')",
        'delete_class_2_answers' => 'DELETE FROM answer_events WHERE class_id = :class_id LIMIT 5000',
        'delete_class_3_sessions' => 'DELETE FROM game_sessions WHERE class_id = :class_id LIMIT 5000',
        'delete_class_4_skill_totals' => 'DELETE FROM daily_skill_stats WHERE class_id = :class_id LIMIT 5000',
        'delete_class_5_student_totals' => 'DELETE FROM daily_student_stats WHERE class_id = :class_id LIMIT 5000',
        'delete_class_6_game_totals' => 'DELETE FROM daily_game_stats WHERE class_id = :class_id LIMIT 5000',
        'delete_class_7_the_class' => 'DELETE FROM classes WHERE id = :class_id',
    ];

    /** True when the class is gone, false when $seconds were not enough. */
    public static function run(Db $db, int $classId, float $seconds): bool
    {
        if (($db->one('SELECT status FROM classes WHERE id = ?', [$classId])['status'] ?? 'gone') !== 'deleted') {
            throw new \LogicException('only a class marked "deleted" is purged');
        }
        $end = microtime(true) + $seconds;
        foreach (self::STEPS as $sql) {
            $values = ['class_id' => $classId] + (str_contains($sql, ':class_id2') ? ['class_id2' => $classId] : []);
            do {
                if (microtime(true) > $end) {
                    return false;
                }
                $gone = $db->run($sql, $values);
            } while ($gone === 5000 && str_contains($sql, 'LIMIT'));
        }
        return true;
    }
}

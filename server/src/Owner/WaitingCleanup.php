<?php
declare(strict_types=1);

namespace SnowDay\Owner;

use SnowDay\Core\Db;

/**
 * Nightly: an adult nobody approved within 30 days goes, and the stored address with them. Also one the owner denied, 30 days
 * after that. They may sign in again and start over. Never touched: anybody who is or was approved, who has a class or helps in one, and
 * paused accounts, because the pause must hold. Presets that ran out go too: a fingerprint is not kept longer than promised.
 * Can be stopped at any point and started again. Command line: server/bin/clean_waiting.php.
 */
final class WaitingCleanup
{
    public const DAYS = 30;
    private const BATCH = 200;

    private const DUE = "u.role IN ('teacher', 'parent') AND u.approval IN ('pending', 'revoked') AND u.approved_at IS NULL AND u.status = 'active'
        AND u.created_at < ? AND NOT EXISTS (SELECT 1 FROM classes c WHERE c.owner_user_id = u.id)
        AND NOT EXISTS (SELECT 1 FROM class_staff s WHERE s.user_id = u.id) AND " . Waiting::SINCE . ' < ?';

    /** @return array{accounts: int, presets: int, finished: bool} */
    public static function run(Db $db, int $now, float $seconds = 60): array
    {
        $end = microtime(true) + $seconds;
        $before = gmdate('Y-m-d H:i:s', $now - self::DAYS * 86400);
        $done = ['accounts' => 0, 'presets' => $db->run('DELETE FROM role_preassignments WHERE expires_at <= ?', [gmdate('Y-m-d H:i:s', $now)]), 'finished' => true];
        $after = 0;
        do {
            $due = $db->all('SELECT u.id FROM users u WHERE u.id > ? AND ' . self::DUE . ' ORDER BY u.id LIMIT ' . self::BATCH, [$after, $before, $before]);
            foreach ($due as $user) {
                if (microtime(true) > $end) {
                    return ['finished' => false] + $done;
                }
                $after = (int) $user['id'];
                $done['accounts'] += (int) Work::run($db, fn (Db $db): bool => self::remove($db, $after, $before, $now));
            }
        } while (count($due) === self::BATCH);
        return $done;
    }

    private static function remove(Db $db, int $id, string $before, int $now): bool
    {
        // Approving, a code and making a class all lock this row first. Then everything is asked again.
        if ($db->one('SELECT id FROM users WHERE id = ? FOR UPDATE', [$id]) === null
            || $db->one('SELECT u.id FROM users u WHERE u.id = ? AND ' . self::DUE, [$id, $before, $before]) === null) {
            return false;
        }
        // The two steps of SCHEMA.md, "Deleting one account".
        $db->run('DELETE FROM role_preassignments WHERE email_hmac = (SELECT email_hmac FROM users WHERE id = ?)', [$id]);
        $db->run('DELETE FROM users WHERE id = ?', [$id]);
        $db->run("INSERT INTO audit_log (actor_role, action, target_type, target_id, created_at) VALUES ('system', 'user.removed_waiting', 'user', ?, ?)",
            [$id, gmdate('Y-m-d H:i:s', $now)]);
        return true;
    }
}

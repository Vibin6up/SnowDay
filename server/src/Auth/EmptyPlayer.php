<?php
declare(strict_types=1);

namespace SnowDay\Auth;

use SnowDay\Bin\Deletions;
use SnowDay\Classes\Work;
use SnowDay\Core\{ApiError, Call, Db, Response};

/**
 * A child who pressed the Google button on the front page before adding Google to their pictures has a second player with nothing in it,
 * and it is in the way. Only such a one can be removed here: by the owner, or with the teacher's yes (GoogleLinkTeacher).
 */
final class EmptyPlayer
{
    /**
     * Rows every signed-in player has, whatever they did: they prove nothing. Any other table that points at the account counts as
     * something, also one that is added later, so a new package can make this refuse too often but never remove a child's things.
     */
    private const NOTHING = ['sessions', 'student_live'];

    /** The account of this Google id, or null. */
    public static function of(Db $db, string $sub, bool $lock = false): ?array
    {
        return $db->one('SELECT id, role, status FROM users WHERE google_sub = ?' . ($lock ? ' FOR UPDATE' : ''), [$sub]);
    }

    /** For the screens: null when the Google account has no player of its own, else "empty" or "used". */
    public static function state(Db $db, ?string $sub): ?string
    {
        $own = $sub === null ? null : self::of($db, $sub);
        return $own === null ? null : (self::isEmpty($db, (int) $own['id']) ? 'empty' : 'used');
    }

    /** No class now or ever, no coins, nothing saved, nothing answered. To act on it, hold the account's row: every new row about it waits for that. */
    public static function isEmpty(Db $db, int $userId): bool
    {
        // The frozen grades stay with a child who left a class, also when the class itself is gone by now.
        if ($db->one("SELECT id FROM users WHERE id = ? AND role = 'student' AND status = 'active' AND auth_type = 'google' AND frozen_q_math IS NULL AND frozen_q_ela IS NULL", [$userId]) === null) {
            return false;
        }
        $columns = $db->all("SELECT table_name AS t, column_name AS c FROM information_schema.key_column_usage
            WHERE table_schema = DATABASE() AND referenced_table_schema = DATABASE() AND referenced_table_name = 'users'");
        if (!in_array('enrollments', array_column($columns, 't'), true)) {
            return false;                    // the database does not say what points at an account: then nothing is proven
        }
        foreach ($columns as ['t' => $table, 'c' => $column]) {
            if (in_array($table, self::NOTHING, true)) {
                continue;
            }
            // A wallet nothing ever went into is made in passing.
            $but = $table === 'wallets' ? ' AND (balance <> 0 OR lifetime_earned <> 0 OR lifetime_spent <> 0)' : '';
            if ($db->one("SELECT 1 AS x FROM `$table` WHERE `$column` = ?$but LIMIT 1", [$userId]) !== null) {
                return false;
            }
        }
        return true;
    }

    /** The caller holds the row and has asked isEmpty(). The two steps of SCHEMA.md, "Deleting one account"; the sessions go with it. */
    public static function remove(Call $call, Db $db, int $userId): void
    {
        $user = $db->one('SELECT public_id, created_at FROM users WHERE id = ?', [$userId]);
        $db->run('DELETE FROM role_preassignments WHERE email_hmac = (SELECT email_hmac FROM users WHERE id = ?)', [$userId]);
        $db->run('DELETE FROM users WHERE id = ?', [$userId]);
        Work::audit($call, 'user.removed_empty', 0, 'user', $userId);
        // As every other deletion (P-15): outside the database, so that it is done again after a backup is restored. Last, and inside the
        // transaction: when the note cannot be written, nothing was deleted.
        require_once __DIR__ . '/../../bin/data/Deletions.php';
        Deletions::$folder = $call->app->config->dir;
        Deletions::note('student', $userId, $user['public_id'], $user['created_at'], time());
    }

    public static function ownerRemove(Call $call): Response
    {
        Work::run($call->app->db, function (Db $db) use ($call): void {
            $user = $db->one("SELECT id FROM users WHERE public_id = ? AND status <> 'deleted' FOR UPDATE", [$call->ids['uid']]) ?? throw ApiError::of('not_found');
            if (!self::isEmpty($db, (int) $user['id'])) {
                throw GoogleLinkError::of('player_not_empty');
            }
            self::remove($call, $db, (int) $user['id']);
        });
        return Response::json(['removed' => true]);
    }
}

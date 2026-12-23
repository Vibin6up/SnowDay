<?php
declare(strict_types=1);

namespace SnowDay\Classes;

use SnowDay\Auth\Accounts;
use SnowDay\Core\{Call, Db};

/**
 * What every change here shares: a transaction that is safe when many children join at the same moment, and the audit line.
 *
 * Locks are always taken in this order: classes (lowest id first), then accounts (lowest id first), then enrollments. All
 * changes of a class's members hold the class row, and all changes of a child's class hold the child's row. READ COMMITTED,
 * so that whatever is read after a lock is what the one before us left behind.
 */
final class Work
{
    public static function run(Db $db, callable $work): mixed
    {
        for ($try = 1; ; $try++) {
            $db->pdo()->exec('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
            try {
                return $db->transaction($work);
            } catch (\PDOException $e) {
                // 1213: the database broke a tie between two transactions and undid ours. Doing it again is the cure.
                if (($e->errorInfo[1] ?? 0) !== 1213 || $try === 4) {
                    throw $e;
                }
                usleep(random_int(5_000, 40_000) * $try);
            }
        }
    }

    /** The class row, locked, or null. */
    public static function lockClass(Db $db, int $id): ?array
    {
        return $db->one('SELECT * FROM classes WHERE id = ? FOR UPDATE', [$id]);
    }

    /** The class of an address, locked, for a change that only an active class takes. */
    public static function lockActive(Db $db, int $id): array
    {
        $class = self::lockClass($db, $id);
        return match ($class['status'] ?? 'deleted') {
            'active' => $class,
            'archived' => throw ClassError::of('class_archived'),
            default => throw \SnowDay\Core\ApiError::of('not_found'),
        };
    }

    public static function lockUser(Db $db, int $id): array
    {
        return $db->one('SELECT * FROM users WHERE id = ? FOR UPDATE', [$id]) ?? throw \SnowDay\Core\ApiError::of('not_found');
    }

    /** Numbers and words from our own lists only: never a name or a code. */
    public static function audit(Call $call, string $action, int $classId, string $type, int $targetId, array $details = []): void
    {
        $call->app->db->run('INSERT INTO audit_log (actor_id, actor_role, action, class_id, target_type, target_id, details, ip_hmac, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', [$call->caller->userId, $call->caller->role, $action, $classId, $type, $targetId,
            $details ? json_encode($details, JSON_THROW_ON_ERROR) : null, Accounts::network($call->app, $call->request->ip), self::now()]);
    }

    public static function now(): string
    {
        return gmdate('Y-m-d H:i:s');
    }

    /** A stored UTC time as the interface sends it. */
    public static function ms(?string $sql): ?int
    {
        return $sql === null ? null : strtotime("$sql UTC") * 1000;
    }
}

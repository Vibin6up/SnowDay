<?php
declare(strict_types=1);

namespace SnowDay\Classes;

use SnowDay\Core\Db;

/**
 * The child's "yes" to a move (D11). The server gives it out with the question that names both classes, and takes it once, for
 * ten minutes, from the same child and for the same two classes. So a move without the question is not possible.
 * One row for each child in app_kv, "move.<number>", with only the hash; a new question replaces the old one.
 */
final class MoveToken
{
    public const LIFE_S = 600;

    public static function make(Db $db, int $userId, int $from, int $to): string
    {
        $token = bin2hex(random_bytes(16));
        $value = self::value($token, $from, $to) . '|' . (time() + self::LIFE_S);
        $db->run('INSERT INTO app_kv (k, v, updated_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE v = ?, updated_at = ?',
            ["move.$userId", $value, Work::now(), $value, Work::now()]);
        return $token;
    }

    /** Is this the "yes" for exactly this move? It is used up. Call it inside Work::run() with the child locked. */
    public static function spend(Db $db, string $token, int $userId, int $from, int $to): bool
    {
        [$hash, $end] = explode('|', $db->one('SELECT v FROM app_kv WHERE k = ?', ["move.$userId"])['v'] ?? '|0') + [1 => '0'];
        if ($token === '' || !hash_equals($hash, self::value($token, $from, $to)) || (int) $end <= time()) {
            return false;
        }
        return $db->run('DELETE FROM app_kv WHERE k = ?', ["move.$userId"]) === 1;
    }

    private static function value(string $token, int $from, int $to): string
    {
        return hash('sha256', "$token.$from.$to");
    }
}

<?php
declare(strict_types=1);

namespace SnowDay\Auth;

use SnowDay\Core\{Db, PrivateConfig};

/**
 * The one-time number that ties Google's reply to this browser and this moment. The browser gets the number, for Google, and
 * a cookie that only this server can write and that fits this number alone. Asking for one stores nothing, so it cannot be
 * used to fill the database. A used one is written to app_kv ("nonce.<hash>"): the same token never works twice, even from
 * somebody who copied the cookie as well.
 */
final class Nonce
{
    public const LIFE_S = 300;

    public function __construct(private readonly PrivateConfig $config, private readonly Db $db)
    {
    }

    /** @return array{string, string} the number and the cookie's value */
    public function make(int $now): array
    {
        $nonce = bin2hex(random_bytes(16));
        $end = $now + self::LIFE_S;
        return [$nonce, "$end." . $this->seal($nonce, $end)];
    }

    /** True once, for the number that belongs to the cookie, within five minutes. */
    public function spend(string $nonce, string $cookie, int $now): bool
    {
        if (!preg_match('/^(\d{10})\.([0-9a-f]{64})$/D', $cookie, $m) || (int) $m[1] <= $now
            || !hash_equals($this->seal($nonce, (int) $m[1]), $m[2])) {
            return false;
        }
        // Two tries at the same moment: the primary key lets one of them in.
        $first = $this->db->run('INSERT IGNORE INTO app_kv (k, v, updated_at) VALUES (?, ?, ?)',
            ['nonce.' . substr(hash('sha256', $nonce), 0, 40), 'used', gmdate('Y-m-d H:i:s', $now)]) === 1;
        // One row at a time, by key: a range delete could lock out the other children of a class signing in together.
        foreach ($this->db->all("SELECT k FROM app_kv WHERE k LIKE 'nonce.%' AND updated_at < ? LIMIT 20",
            [gmdate('Y-m-d H:i:s', $now - 2 * self::LIFE_S)]) as $old) {
            $this->db->run('DELETE FROM app_kv WHERE k = ?', [$old['k']]);
        }
        return $first;
    }

    private function seal(string $nonce, int $end): string
    {
        return hash_hmac('sha256', "nonce|$end|$nonce", $this->config->get('csrf_key'));
    }
}

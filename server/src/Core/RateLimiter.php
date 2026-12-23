<?php
declare(strict_types=1);

namespace SnowDay\Core;

/**
 * Counts tries per time window in the rate_limits table (PLAT-71). Rows older than a day are for the nightly clean-up.
 * Call it outside a transaction: a rollback would take the count back too.
 * Guarding a code or a password: hit() BEFORE looking, refund() when it was right. Looking first and counting after lets
 * many guesses sent at the same moment slip through.
 */
final class RateLimiter
{
    /** rule => list of [most tries, seconds]. A name is at most 15 letters: the bucket column holds 40. */
    private const RULES = [
        'auth_google' => [[600, 600]],              // per network: a whole school shares one address
        'auth_google_bad' => [[60, 600]],
        'join' => [[5, 900], [20, 86400]],          // wrong class codes, per account
        'class_move' => [[3, 86400]],
        'teacher_code' => [[5, 3600], [20, 86400]],
        'teacher_code_ip' => [[300, 3600]],         // per network: sixty people of one school with all their tries wrong
        // Picture login (Auth/Roster.php, INTERFACE.md). Wrong class codes and wrong pictures; right ones are taken back.
        'roster_code_dev' => [[10, 900], [30, 86400]],              // per browser
        'roster_code_net' => [[120, 600], [1000, 86400]],
        'roster_names' => [[60, 600]],                              // name lists shown, per browser
        'roster_names_ip' => [[900, 600]],                          // the same, per network
        'roster_try_dev' => [[10, 600], [20, 3600], [40, 86400]],
        'roster_try_cls' => [[30, 600], [60, 3600], [100, 86400]],  // per class and network
        'roster_try_net' => [[150, 600], [600, 3600]],
        'sync' => [[12, 60]],                       // per session
        'purchase' => [[30, 60]],
        'house_move' => [[6, 86400]],
        'rt_ticket' => [[30, 600]],
        'gift' => [[20, 86400]],                    // per class
        'export' => [[30, 3600]],
        'client_error' => [[60, 86400]],            // per device
        'client_error_no' => [[200, 86400]],        // per network, reports that name no device
        'client_error_ip' => [[3000, 86400]],       // per network
    ];

    public function __construct(private readonly Db $db, private readonly string $pepper)
    {
    }

    /** Count one try. Throws 429 slow_down when it is one too many. $who: see user(), network() and secret(). */
    public function hit(string $rule, string $who): void
    {
        $wait = 0;
        foreach (self::RULES[$rule] as [$most, $seconds]) {
            [$bucket, $start] = self::slot($rule, $who, $seconds);
            $this->db->run('INSERT INTO rate_limits (bucket, window_start, hits) VALUES (?, ?, 1)
                ON DUPLICATE KEY UPDATE hits = LEAST(hits + 1, 60000)', [$bucket, $start]);
            $hits = $this->db->one('SELECT hits FROM rate_limits WHERE bucket = ? AND window_start = ?', [$bucket, $start])['hits'];
            if ($hits > $most) {
                $wait = max($wait, $start + $seconds - time(), 1);
            }
        }
        if ($wait > 0) {
            throw ApiError::of('slow_down', $wait);
        }
    }

    /** Take back one try, because it was a good one. */
    public function refund(string $rule, string $who): void
    {
        foreach (self::RULES[$rule] as [, $seconds]) {
            $this->db->run('UPDATE rate_limits SET hits = hits - 1 WHERE bucket = ? AND window_start = ? AND hits > 0',
                self::slot($rule, $who, $seconds));
        }
    }

    public function user(int $id): string
    {
        return "u$id";
    }

    /** The caller's network as a keyed hash: the address itself is never stored. */
    public function network(string $ip): string
    {
        $raw = (string) @inet_pton($ip);
        if (strlen($raw) === 16 && str_starts_with($raw, "\0\0\0\0\0\0\0\0\0\0\xff\xff")) {
            $raw = substr($raw, 12);         // ::ffff:1.2.3.4 is the IPv4 address 1.2.3.4
        }
        // One home or school owns a whole IPv6 /64 and can change the rest at will.
        return $this->secret('n', strlen($raw) === 16 ? substr($raw, 0, 8) : $raw);
    }

    /** Any other thing to count by, hashed. $kind is one letter. */
    public function secret(string $kind, string $value): string
    {
        return $kind . substr(hash_hmac('sha256', "$kind:$value", $this->pepper), 0, 16);
    }

    private static function slot(string $rule, string $who, int $seconds): array
    {
        return ["$rule:$seconds:$who", intdiv(time(), $seconds) * $seconds];
    }
}

<?php
declare(strict_types=1);

namespace SnowDay\Core;

use SnowDay\Sync\Clock;

/**
 * Counts tries per time window in the rate_limits table (PLAT-71). Rows older than a day are for the nightly clean-up.
 * Call it outside a transaction: a rollback would take the count back too.
 * Guarding a code or a password: hit() BEFORE looking, refund() when it was right. Looking first and counting after lets
 * many guesses sent at the same moment slip through.
 *
 * What a rule promises: at most N in each window of the CLOCK (12:00:00 to 12:00:59; a day is the school day), not in any 60 seconds. Somebody who uses up
 * one window at its very end and the next at its start gets 2 x N close together, and never more than that. That is fine for all
 * the rules below: those for load have far more room than a factor of two; class and teacher codes typed by an account also count
 * by the day; and for the others (300 unknown class codes in ten minutes) twice as many at one moment is no more over a longer time.
 * One row per window, no list of times: keep it that way unless a rule appears for which twice the number is too many.
 */
final class RateLimiter
{
    private const DAY = 86400;
    /** rule => list of [most tries, seconds]. A name is at most 15 letters: the bucket column holds 40. */
    private const RULES = [
        'auth_google' => [[600, 600]],              // per network: a whole school shares one address
        'auth_google_bad' => [[60, 600]],
        'join' => [[5, 900], [20, 86400]],          // wrong class codes, per account
        'class_move' => [[3, 86400]],
        'teacher_code' => [[5, 3600], [20, 86400]],
        'teacher_code_ip' => [[300, 3600]],         // per network: sixty people of one school with all their tries wrong
        // Picture login (Auth/Roster.php and INTERFACE.md). Only roster_class can refuse a class seen on that network, for less than a minute.
        'roster_code' => [[300, 600]],              // class codes that do not work, per site(): 150 children who each mistype twice in ten minutes
        'roster_class' => [[300, 60]],              // names and sign-ins of one class, per site(): far above a class of 35
        'roster_told' => [[1, 600]],                // the class page hears of that once in ten minutes
        'roster_flood' => [[1200, 60]],             // every request, per site()
        'roster_net' => [[150, 600]],               // wrong pictures per site(): at the last one the teacher is told, nobody is refused
        'sync' => [[12, 60]],                       // per account, all its devices together
        'sync_ip' => [[3000, 60]],                  // per network: a whole school shares one address
        'save' => [[20, 60]],                       // GET /me/save, per account: a game asks once when it starts
        'live' => [[40, 60]],                       // the teacher's "here now", per account: the page asks every few seconds
        'purchase' => [[30, 60]],
        'house_move' => [[6, 86400]],
        'rt_ticket' => [[30, 600]],
        'gift' => [[20, 86400]],                    // per class
        'export' => [[30, 3600]],
        'report' => [[90, 60]],                     // the teacher's reports, per account: a filter that is moved asks again
        'client_error' => [[60, 86400]],            // per device
        'client_error_no' => [[200, 86400]],        // per network, reports that name no device
        'client_error_ip' => [[3000, 86400]],       // per network
    ];

    public function __construct(private readonly Db $db, private readonly string $pepper, private readonly ?string $testClock = null, private readonly string $zone = 'UTC')
    {
    }

    /**
     * A file in which a test can hold the clock of the windows still, or null. Only a local copy looks for one: on staging and in
     * production the setting does nothing. No request can set it.
     */
    public static function testClock(string $env): ?string
    {
        return $env === 'local' ? (getenv('SNOWDAY_LIMIT_CLOCK') ?: null) : null;
    }

    private function now(): int
    {
        return $this->testClock !== null && is_file($this->testClock) ? (int) file_get_contents($this->testClock) : time();
    }

    /** Count one try. Throws 429 slow_down when it is one too many. $who: see user(), network() and secret(). */
    public function hit(string $rule, string $who): void
    {
        $wait = 0;
        foreach (self::RULES[$rule] as [$most, $seconds]) {
            [$bucket, $start] = $this->slot($rule, $who, $seconds);
            $this->db->run('INSERT INTO rate_limits (bucket, window_start, hits) VALUES (?, ?, 1)
                ON DUPLICATE KEY UPDATE hits = LEAST(hits + 1, 60000)', [$bucket, $start]);
            $hits = $this->db->one('SELECT hits FROM rate_limits WHERE bucket = ? AND window_start = ?', [$bucket, $start])['hits'];
            if ($hits > $most) {
                $wait = max($wait, $start + $seconds - $this->now(), 1);
            }
        }
        if ($wait > 0) {
            throw ApiError::of('slow_down', $wait);
        }
    }

    /** Count one and give back how many there are now in the rule's first window. Never refuses: for alerts, or when the caller decides. */
    public function tally(string $rule, string $who): int
    {
        $seconds = self::RULES[$rule][0][1];
        [$bucket, $start] = $this->slot($rule, $who, $seconds);
        $this->db->run('INSERT INTO rate_limits (bucket, window_start, hits) VALUES (?, ?, 1)
            ON DUPLICATE KEY UPDATE hits = LEAST(hits + 1, 60000)', [$bucket, $start]);
        return (int) $this->db->one('SELECT hits FROM rate_limits WHERE bucket = ? AND window_start = ?', [$bucket, $start])['hits'];
    }

    /** Is this the first in the rule's window? True for exactly one of many at the same moment. */
    public function first(string $rule, string $who): bool
    {
        return $this->db->run('INSERT IGNORE INTO rate_limits (bucket, window_start, hits) VALUES (?, ?, 1)', $this->slot($rule, $who, self::RULES[$rule][0][1])) === 1;
    }

    /** Refuse, as hit() would refuse the next try, but without counting one. */
    public function check(string $rule, string $who): void
    {
        foreach (self::RULES[$rule] as [$most, $seconds]) {
            [$bucket, $start] = $this->slot($rule, $who, $seconds);
            if (($this->db->one('SELECT hits FROM rate_limits WHERE bucket = ? AND window_start = ?', [$bucket, $start])['hits'] ?? 0) >= $most) {
                throw ApiError::of('slow_down', max($start + $seconds - $this->now(), 1));
            }
        }
    }

    public function most(string $rule): int
    {
        return self::RULES[$rule][0][0];
    }

    /** Take back one try, because it was a good one. */
    public function refund(string $rule, string $who): void
    {
        foreach (self::RULES[$rule] as [, $seconds]) {
            $this->db->run('UPDATE rate_limits SET hits = hits - 1 WHERE bucket = ? AND window_start = ? AND hits > 0',
                $this->slot($rule, $who, $seconds));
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

    /** As network(), but a whole IPv6 /48, which is what one school or home connection can be given. */
    public function site(string $ip): string
    {
        $raw = (string) @inet_pton($ip);
        return strlen($raw) === 16 && !str_starts_with($raw, "\0\0\0\0\0\0\0\0\0\0\xff\xff") ? $this->secret('v', substr($raw, 0, 6)) : $this->network($ip);
    }

    // "This was here before": a row whose window_start is the day it runs out. So the nightly clean-up, which goes by
    // window_start, leaves it alone until then. The bucket is a keyed hash like all the others.

    public function remember(string $rule, string $what, int $days): void
    {
        $end = intdiv(time() + $days * 86400, 86400) * 86400;
        $this->db->run('INSERT IGNORE INTO rate_limits (bucket, window_start, hits) VALUES (?, ?, 1)', ["$rule:$what", $end]);
    }

    public function remembers(string $rule, string $what): bool
    {
        return $this->db->one('SELECT hits FROM rate_limits WHERE bucket = ? AND window_start > ? LIMIT 1', ["$rule:$what", time()]) !== null;
    }

    /** Any other thing to count by, hashed. $kind is one letter. */
    public function secret(string $kind, string $value): string
    {
        return $kind . substr(hash_hmac('sha256', "$kind:$value", $this->pepper), 0, 16);
    }

    private function slot(string $rule, string $who, int $seconds): array
    {
        // A limit "a day" is one of the school day, like everything else a child has once or so many times a day (SchoolDay).
        $now = $this->now();
        return ["$rule:$seconds:$who", $seconds === self::DAY ? $now + Clock::untilNextDay($now * 1000, $this->zone) - $seconds : intdiv($now, $seconds) * $seconds];
    }
}

<?php
declare(strict_types=1);

namespace SnowDay\Auth;

use SnowDay\Classes\Agreement;
use SnowDay\Core\{ApiError, Caller, Db, PrivateConfig, Request, SchoolDay, Sessions};

/**
 * Sessions as rows (PLAT-24). The cookie is 32 random bytes; the table holds only their hash, so a copy of the database
 * signs nobody in, and a row can be ended at once. Role and status come from the users table on every request.
 */
final class CookieSessions implements Sessions
{
    private const HOUR = 3600;
    private const DAY = 86400;
    private const HARD_S = 12 * self::HOUR;              // everybody: one school day
    private const KEEP_S = 14 * self::DAY;               // teacher or parent with "Keep me signed in on this computer"
    private const PRE_S = 15 * 60;                       // the role question is open
    private const IDLE_S = ['staff' => 2 * self::HOUR, 'owner' => 30 * 60];     // students: none
    private const ELEVATED_S = 10 * 60;                  // the owner's window for deletes, roles and codes
    private const TOUCH_S = 60;                          // write "still here" at most this often
    private const MOST = 10;                             // live sessions of one account

    /** @var array<string,mixed>|null the row current() found */
    private ?array $row = null;

    /** App opens the one database connection after it is given its sessions: then connect() follows. */
    public function __construct(private readonly PrivateConfig $config, private ?Db $db = null)
    {
    }

    public function connect(Db $db): void
    {
        $this->db = $db;
    }

    public function current(Request $request): ?Caller
    {
        $token = $this->cookie($request, 'sd');
        if (!preg_match('/^[0-9a-f]{64}$/D', $token)) {
            return null;
        }
        $row = $this->db->one('SELECT s.id, s.user_id, s.kind, s.csrf_secret, s.pre_claims, s.last_seen_at, s.idle_expires_at, s.abs_expires_at,
            s.elevated_until, s.revoked_at, u.role, u.approval, u.status, (u.role = \'student\' AND ' . Agreement::BLOCKED . ') AS blocked FROM sessions s LEFT JOIN users u ON u.id = s.user_id
            WHERE s.token_hash = ?', [self::hash($token)]);
        $now = self::now();
        if ($row === null || $row['revoked_at'] !== null || self::unix($row['idle_expires_at']) <= $now || self::unix($row['abs_expires_at']) <= $now) {
            return null;
        }
        if ($row['kind'] === 'pre') {
            $this->row = $row;
            return new Caller('pre', (int) $row['id'], null);
        }
        // A role that changed since then needs a new sign-in: the old session has the other kind's lifetime.
        if ($row['status'] !== 'active' || $row['kind'] !== self::kind($row['role'])) {
            return null;
        }
        // In a class at home without the parent's agreement (PLAT-80): not taken back, but dead until there is one.
        if ($row['blocked']) {
            return null;
        }
        $this->touch($row, $now);
        $this->row = $row;
        return new Caller($row['kind'], (int) $row['id'], (int) $row['user_id'], $row['role'], $row['approval'],
            $row['kind'] === 'owner' && $row['elevated_until'] !== null && self::unix($row['elevated_until']) > $now);
    }

    public function csrfIsGood(Request $request, Caller $caller): bool
    {
        return $this->row !== null && (int) $this->row['id'] === $caller->sessionId
            && hash_equals($this->csrf($caller->sessionId, $this->row['csrf_secret']), $request->header('X-SD-CSRF'));
    }

    /**
     * Sign this account in, whichever way it proved itself (Google, pictures, later a parent's password). Ends the session
     * this browser had before. Call it after the account is checked: it asks nothing.
     * @param array<string,mixed> $user id and role
     * @return array{cookie: string, session: array<string,mixed>}
     */
    public function start(array $user, bool $keep, Request $request, string $network): array
    {
        $kind = self::kind($user['role']);
        $life = self::HARD_S;
        if ($kind === 'staff' && $keep) {
            $life = self::KEEP_S;
        } elseif ($kind === 'student') {
            $days = $this->db->one("SELECT c.student_session_days AS d FROM enrollments e JOIN classes c ON c.id = e.class_id
                WHERE e.live_user = ? AND c.status = 'active'", [$user['id']])['d'] ?? 0;
            $life = max($life, min((int) $days, 30) * self::DAY);
        }
        // "Keep me signed in" also lifts the two-hour rule. Otherwise it would end over lunch and mean nothing.
        $idle = $kind === 'student' || $life > self::HARD_S ? $life : self::IDLE_S[$kind];
        $this->end($request);
        $made = $this->insert((int) $user['id'], $kind, null, $life, $idle, $kind === 'owner' ? self::ELEVATED_S : null, $network);
        $this->tidy((int) $user['id']);
        return $made;
    }

    /** Half signed in: Google said who, the role question is open. No account exists yet. */
    public function startPre(array $claims, Request $request, string $network): array
    {
        $this->end($request);
        // The claims of people who walked away from the question do not wait for the nightly job.
        foreach ($this->db->all("SELECT id FROM sessions WHERE abs_expires_at < ? AND kind = 'pre' LIMIT 20", [self::sql(self::now())]) as $old) {
            $this->db->run('DELETE FROM sessions WHERE id = ?', [$old['id']]);
        }
        return $this->insert(null, 'pre', $claims, self::PRE_S, self::PRE_S, null, $network);
    }

    /** Hands over what startPre() kept and removes it, once: two answers at the same moment make one account. */
    public function takePre(Caller $caller): array
    {
        $claims = $this->peekPre($caller);
        return $this->db->run('DELETE FROM sessions WHERE id = ?', [$caller->sessionId]) === 1 ? $claims : throw ApiError::of('not_signed_in');
    }

    /** Look at what startPre() kept. */
    public function peekPre(Caller $caller): array
    {
        $row = $this->db->one("SELECT pre_claims FROM sessions WHERE id = ? AND kind = 'pre'", [$caller->sessionId]);
        return $row === null ? throw ApiError::of('not_signed_in') : json_decode($row['pre_claims'], true, 8, JSON_THROW_ON_ERROR);
    }

    /** What GET /me says about the session. */
    public function describe(int $sessionId): array
    {
        $row = $this->db->one('SELECT id, csrf_secret, idle_expires_at, abs_expires_at, elevated_until FROM sessions WHERE id = ?', [$sessionId])
            ?? throw ApiError::of('not_signed_in');
        $end = self::unix($row['abs_expires_at']);
        $idle = self::unix($row['idle_expires_at']);
        $fresh = $row['elevated_until'] === null ? 0 : self::unix($row['elevated_until']);
        return ['csrf' => $this->csrf((int) $row['id'], $row['csrf_secret']), 'expires_at' => $end * 1000,
            'idle_expires_at' => $idle < $end ? $idle * 1000 : null, 'elevated_until' => $fresh > self::now() ? $fresh * 1000 : null];
    }

    public function revoke(Caller $caller): void
    {
        $this->db->run('UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL', [self::sql(self::now()), $caller->sessionId]);
    }

    /** Also for suspending an account and for changing its role. */
    public function revokeAll(int $userId): void
    {
        $this->db->run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', [self::sql(self::now()), $userId]);
    }

    // ---------- cookies ----------

    /** One of our cookies: "sd" (the session), "sd_nonce" or "sd_mail". */
    public function cookie(Request $request, string $name): string
    {
        foreach (explode(';', $request->header('Cookie')) as $pair) {
            [$k, $v] = explode('=', trim($pair), 2) + [1 => ''];
            if ($k === $this->cookieName($name)) {
                return $v;
            }
        }
        return '';
    }

    /**
     * The Set-Cookie line. Without $maxAge it goes when the browser closes, which is right on a shared computer. "" clears it.
     * With __Host- the browser itself insists on Secure, on this exact host, and on the whole site as its path. The sealed
     * address is wanted by the /auth/ calls only, so it gives up __Host- for a narrow path and travels nowhere else.
     */
    public function setCookie(string $name, string $value, ?int $maxAge = null): string
    {
        return $this->cookieName($name) . "=$value; Path=" . ($name === SealedAddress::COOKIE ? SealedAddress::PATH : '/') . '; HttpOnly; SameSite=Lax' . ($this->config->https ? '; Secure' : '')
            . ($value === '' ? '; Max-Age=0' : ($maxAge === null ? '' : "; Max-Age=$maxAge"));
    }

    private function cookieName(string $name): string
    {
        if (!$this->config->https) {
            return $name;                    // plain http on this computer cannot use the prefixes
        }
        return ($name === SealedAddress::COOKIE ? '__Secure-' : '__Host-') . $name;
    }

    // ---------- rows ----------

    private function insert(?int $userId, string $kind, ?array $claims, int $life, int $idle, ?int $elevated, string $network): array
    {
        $token = bin2hex(random_bytes(32));
        $now = self::now();
        $this->db->run('INSERT INTO sessions (token_hash, user_id, kind, csrf_secret, pre_claims, ip_hmac, created_at, last_seen_at,
            idle_expires_at, abs_expires_at, elevated_until) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [self::hash($token), $userId, $kind,
            random_bytes(16), $claims === null ? null : json_encode($claims, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE), $network, self::sql($now),
            self::sql($now), self::sql($now + $idle), self::sql($now + $life), $elevated === null ? null : self::sql($now + $elevated)]);
        $id = (int) $this->db->pdo()->lastInsertId();
        return ['cookie' => $this->setCookie('sd', $token, $life > self::HARD_S ? $life : null), 'session' => $this->describe($id)];
    }

    /** The session of this browser ends when somebody signs in over it. */
    private function end(Request $request): void
    {
        $token = $this->cookie($request, 'sd');
        if (preg_match('/^[0-9a-f]{64}$/D', $token)) {
            $this->db->run('UPDATE sessions SET revoked_at = ?, pre_claims = NULL WHERE token_hash = ? AND revoked_at IS NULL',
                [self::sql(self::now()), self::hash($token)]);
        }
    }

    /** Keep the newest ten live sessions of an account; the ended ones go. */
    private function tidy(int $userId): void
    {
        $now = self::sql(self::now());
        $live = 0;
        foreach ($this->db->all('SELECT id, revoked_at IS NULL AND idle_expires_at > ? AND abs_expires_at > ? AS live FROM sessions
            WHERE user_id = ? ORDER BY id DESC', [$now, $now, $userId]) as $row) {
            if (!$row['live'] || ++$live > self::MOST) {
                $this->db->run('DELETE FROM sessions WHERE id = ?', [$row['id']]);
            }
        }
    }

    private function touch(array $row, int $now): void
    {
        if (self::unix($row['last_seen_at']) > $now - self::TOUCH_S) {
            return;
        }
        $end = self::unix($row['abs_expires_at']);
        $idle = self::unix($row['idle_expires_at']);
        // An idle limit equal to the hard limit means there is none (students, "keep me signed in").
        $idle = $idle < $end ? min($now + self::IDLE_S[$row['kind']], $end) : $end;
        $this->db->run('UPDATE sessions SET last_seen_at = ?, idle_expires_at = ? WHERE id = ? AND revoked_at IS NULL',
            [self::sql($now), self::sql($idle), $row['id']]);
        $this->markDay((int) $row['user_id']);
    }

    private static function now(): int
    {
        return intdiv(\SnowDay\Sync\Clock::ms(), 1000);
    }

    /** users.last_active_day, which the clean-up of unused accounts reads. */
    public function markDay(int $userId): void
    {
        $day = SchoolDay::today($this->config);
        $this->db->run('UPDATE users SET last_active_day = ? WHERE id = ? AND (last_active_day IS NULL OR last_active_day < ?)', [$day, $userId, $day]);
    }

    private function csrf(int $sessionId, string $secret): string
    {
        return hash_hmac('sha256', "csrf|$sessionId|$secret", $this->config->get('csrf_key'));
    }

    private static function kind(string $role): string
    {
        return match ($role) {
            'student' => 'student',
            'owner' => 'owner',
            default => 'staff',
        };
    }

    private static function hash(string $token): string
    {
        return hash('sha256', $token, true);
    }

    private static function sql(int $unix): string
    {
        return gmdate('Y-m-d H:i:s', $unix);
    }

    private static function unix(string $sql): int
    {
        return (int) strtotime("$sql UTC");
    }
}

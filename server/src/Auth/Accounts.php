<?php
declare(strict_types=1);

namespace SnowDay\Auth;

use SnowDay\Core\App;

/** Finds the account of a person, or decides which kind a new person gets (PLAT-31). */
final class Accounts
{
    private const ID_LETTERS = 'abcdefghijkmnpqrstuvwxyz23456789';

    public function __construct(private readonly App $app, private readonly string $ip)
    {
    }

    /** The account of this Google id, or null. Throws when it is paused or closed. */
    public function find(string $sub): ?array
    {
        $user = $this->app->db->one('SELECT id, role, status FROM users WHERE google_sub = ?', [$sub]);
        // A closed account is removed by the nightly job after 30 days. Until then the Google id is taken.
        return match ($user['status'] ?? '') {
            'suspended' => throw AuthError::of('account_suspended'),
            'deleted' => throw AuthError::of('account_closed'),
            default => $user,
        };
    }

    /** The account to sign in, or null with $ask filled: this person must answer the role question first. */
    public function enter(Identity $who, ?array &$ask): ?array
    {
        $user = $this->find($who->sub);
        if ($user !== null) {
            if ($user['role'] !== 'student') {
                $this->refreshAddress((int) $user['id'], $who);
            }
            // Signed in once before the address in the config was right: without this the owner could never get in.
            if ($user['role'] !== 'owner' && $this->isOwner($who)) {
                $this->app->db->transaction(function ($db) use ($user, $who): void {
                    $db->run("UPDATE users SET role = 'owner', role_source = 'owner', approval = 'approved', approved_via = 'owner',
                        approved_at = ?, needs_code = 0 WHERE id = ?", [self::now(), $user['id']]);
                    $this->refreshAddress((int) $user['id'], $who);
                    $this->audit('user.role_changed', (int) $user['id'], 'owner', 'owner');
                });
                $user['role'] = 'owner';
            }
            return $user;
        }
        if ($this->isOwner($who)) {
            return $this->create($who, 'owner', 'owner', ['approval' => 'approved', 'approved_via' => 'owner', 'approved_at' => self::now()]);
        }
        $preset = $who->domain === null ? null : $this->app->db->one(
            'SELECT id, role, approval, created_by FROM role_preassignments WHERE email_hmac = ? AND expires_at > ?', [$who->fingerprint, self::now()]);
        if ($preset !== null) {
            $more = match (true) {
                $preset['role'] === 'student' => [],
                // Parents are held until the consent wording is checked (PLAT-80), whatever the row says.
                $preset['approval'] === 'approved' && ($preset['role'] !== 'parent' || $this->app->flags->get('parent_approval') === true) => ['approval' => 'approved', 'approved_via' => 'owner', 'approved_at' => self::now(),
                    'approved_by' => $preset['created_by']],
                default => ['approval' => 'pending'],
            };
            return $this->create($who, $preset['role'], 'preassigned', $more, (int) $preset['id']);
        }

        $rule = $this->rule($who);
        if ($rule === 'blocked') {
            throw AuthError::of('domain_blocked');
        }
        // The whole word between two dots: "nonstudent-alumni.example" is no student domain.
        $school = $rule === null && preg_match('/(^|\.)students?(\.|$)/D', $who->domain ?? '') === 1;
        if ($rule === 'student' || $school) {
            if ($school && !$this->isOpen()) {
                throw AuthError::of('domain_blocked');
            }
            return $this->create($who, 'student', $school ? 'domain' : 'rule',
                ['needs_code' => (int) !$this->app->flags->get('allow_classless_students')]);
        }
        $ask = ['answers' => $rule === 'staff' ? ['teacher', 'parent'] : ['teacher', 'parent', 'no']];
        return null;
    }

    /** The pilot fence (P-05, D59). Closed unless the owner opened it: a forgotten setting must not let the world in. */
    private function isOpen(): bool
    {
        return $this->app->flags->get('student_signup') === 'open';
    }

    /** The answer to the role question becomes an account. */
    public function answer(Identity $who, string $answer, ?int $consentVersion): array
    {
        if ($answer === 'no') {
            if (!$this->isOpen()) {
                throw AuthError::of('domain_blocked');
            }
            return $this->create($who, 'student', 'question', ['needs_code' => 1]);
        }
        return $this->create($who, $answer, 'question', ['approval' => 'pending', 'consent_version' => $consentVersion, 'consent_at' => self::now()]);
    }

    /**
     * A teacher or parent account becomes a student's: a child who tapped "teacher" (PLAT-31). For P-06 and P-16. The address
     * goes with the role, and the old session ends by itself. The caller makes sure the account owns no class.
     */
    public function becomeStudent(int $userId, string $source, int $needsCode = 0): void
    {
        $this->app->db->transaction(function ($db) use ($userId, $source, $needsCode): void {
            $changed = $db->run("UPDATE users SET role = 'student', role_source = ?, email = NULL, approval = 'none', approved_via = NULL, approved_at = NULL,
                approved_by = NULL, consent_version = NULL, consent_at = NULL, needs_code = ? WHERE id = ? AND role IN ('teacher', 'parent')",
                [$source, $needsCode, $userId]);
            if ($changed === 1) {
                $this->audit('user.role_changed', $userId, 'student', $source);
            }
        });
    }

    /** Adults only: the owner must see whom he approves. People get a new address and keep the account. */
    private function refreshAddress(int $userId, Identity $who): void
    {
        $this->app->db->run("UPDATE users SET email = ?, email_hmac = ?, email_domain = ?, hd = ? WHERE id = ? AND role <> 'student'",
            [$who->email, $who->fingerprint, $who->domain, $who->hd, $userId]);
    }

    /**
     * Is this the owner in the private config? The first sign-in with that address pins its Google id for good
     * (app_kv.owner_sub), so somebody who gets the address later is an ordinary visitor.
     */
    private function isOwner(Identity $who): bool
    {
        $email = $this->app->config->get('owner_email');
        if (!is_string($email) || !str_contains($email, '@') || $who->domain === null
            || !hash_equals(Identity::fingerprintOf($email, $this->app->config), $who->fingerprint)) {
            return false;
        }
        $this->app->db->run("INSERT IGNORE INTO app_kv (k, v, updated_at) VALUES ('owner_sub', ?, ?)", [$who->sub, self::now()]);
        return $this->app->db->one("SELECT v FROM app_kv WHERE k = 'owner_sub'")['v'] === $who->sub;
    }

    /** What the owner's rules say about this address: student, staff, blocked, or null. Highest priority first, then the narrower rule. */
    // Public because joining a class with "I am a student" relies on it (Classes\JoinCalls).
    public function rule(Identity $who): ?string
    {
        if ($who->domain === null) {
            return null;
        }
        foreach ($this->app->db->all('SELECT local_pattern, outcome FROM domain_rules WHERE domain IN (?, ?)
            ORDER BY priority DESC, local_pattern IS NULL, domain = ? DESC, id', [$who->domain, $who->hd ?? $who->domain, $who->domain]) as $rule) {
            // A pattern with a mistake in it matches nobody.
            if ($rule['local_pattern'] === null
                || @preg_match('~^(?:' . str_replace('~', '\~', $rule['local_pattern']) . ')$~Di', substr($who->email, 0, (int) strrpos($who->email, '@'))) === 1) {
                return $rule['outcome'];
            }
        }
        return null;
    }

    /** @param array<string,mixed> $more columns of users */
    private function create(Identity $who, string $role, string $source, array $more, ?int $preset = null): array
    {
        if ($role !== 'student' && $who->email === '') {
            throw new \LogicException('an adult account needs its address');
        }
        $row = $more + ['google_sub' => $who->sub, 'email' => $role === 'student' ? null : $who->email, 'email_hmac' => $who->fingerprint, 'email_domain' => $who->domain,
            'hd' => $who->hd, 'role' => $role, 'role_source' => $source, 'display_name' => $who->name, 'name_source' => $who->nameSource,
            'public_id' => self::publicId(), 'created_at' => self::now()];
        try {
            return $this->app->db->transaction(function ($db) use ($row, $role, $source, $preset): array {
                $db->run('INSERT INTO users (' . implode(', ', array_keys($row)) . ') VALUES (' . implode(', ', array_fill(0, count($row), '?')) . ')',
                    array_values($row));
                $id = (int) $db->pdo()->lastInsertId();
                if ($preset !== null) {
                    $db->run('DELETE FROM role_preassignments WHERE id = ?', [$preset]);
                }
                $this->audit('user.created', $id, $role, $source);
                return ['id' => $id, 'role' => $role, 'status' => 'active'];
            });
        } catch (\PDOException $e) {
            // The same person in two tabs at once: the other tab was first, and its account is the one.
            return (($e->errorInfo[1] ?? 0) === 1062 ? $this->find($who->sub) : null) ?? throw $e;
        }
    }

    /** Numbers and words from our own lists only: never a name, an address or a domain. */
    private function audit(string $action, int $userId, string $role, string $source): void
    {
        $this->app->db->run("INSERT INTO audit_log (actor_id, actor_role, action, target_type, target_id, details, ip_hmac, created_at)
            VALUES (?, ?, ?, 'user', ?, ?, ?, ?)",
            [$userId, $role, $action, $userId, json_encode(['role' => $role, 'source' => $source]), self::network($this->app, $this->ip), self::now()]);
    }

    /** The 8 bytes of sessions.ip_hmac and audit_log.ip_hmac. */
    public static function network(App $app, string $ip): string
    {
        return (string) hex2bin(substr($app->limits->network($ip), 1));
    }

    public static function publicId(): string
    {
        $id = '';
        while (strlen($id) < 12) {
            $id .= self::ID_LETTERS[random_int(0, strlen(self::ID_LETTERS) - 1)];
        }
        return $id;
    }

    private static function now(): string
    {
        return gmdate('Y-m-d H:i:s');
    }
}

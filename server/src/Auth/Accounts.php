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
        $says = $this->studentBy($who);
        if ($says !== null) {
            $school = $says === 'domain';
            if ($school && !$this->isOpen()) {
                throw AuthError::of('domain_blocked');
            }
            return $this->create($who, 'student', $says,
                ['needs_code' => (int) !$this->app->flags->get('allow_classless_students')]);
        }
        $ask = ['answers' => in_array($rule, ['staff', 'staff_approved'], true) ? ['teacher', 'parent'] : ['teacher', 'parent', 'no']];
        return null;
    }

    /**
     * What makes this address a student's: "rule" (the owner's), "domain" (the ending has "student" in it and no rule speaks), or null.
     * Signing in and adding Google to a picture child (GoogleLink) both ask here, so they cannot disagree. "domain" alone proves
     * little: anybody can own such a name. Signing in takes it only without the pilot fence.
     */
    public function studentBy(Identity $who): ?string
    {
        $rule = $this->rule($who);
        return $rule === 'student' ? 'rule' : ($rule === null && SchoolDomain::isStudent($who) ? 'domain' : null);
    }

    /** Has a rule with a pattern a say about these domains? Then nobody can be judged without the address. */
    public function needsAddress(Identity $who): bool
    {
        return $who->domain !== null && $this->app->db->one('SELECT id FROM domain_rules WHERE domain IN (?, ?) AND local_pattern IS NOT NULL LIMIT 1',
            [$who->domain, $who->hd ?? $who->domain]) !== null;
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
        return $this->create($who, $answer, 'question', ['approval' => 'pending', 'consent_version' => $consentVersion, 'consent_at' => self::now()],
            mayBeApproved: $answer === 'teacher');
    }

    /**
     * A teacher or parent account becomes a student's: a child who tapped "teacher" (PLAT-31). For P-06 and P-16. The address
     * goes with the role, and the old session ends by itself. The caller makes sure the account owns no class.
     */
    public function becomeStudent(int $userId, string $source, int $needsCode = 0): void
    {
        $this->app->db->transaction(function ($db) use ($userId, $source, $needsCode): void {
            $was = $db->one("SELECT email, display_name FROM users WHERE id = ? AND role IN ('teacher', 'parent') FOR UPDATE", [$userId]);
            if ($was !== null && Names::isMailName($was['display_name'], '', (string) $was['email'])) {
                $db->run("UPDATE users SET display_name = ?, name_source = 'auto' WHERE id = ?", [Names::snowName(), $userId]);      // other children see it from now on
            }
            $changed = $db->run("UPDATE users SET role = 'student', role_source = ?, email = NULL, approval = 'none', approved_via = NULL, approved_at = NULL,
                approved_by = NULL, consent_version = NULL, consent_at = NULL, needs_code = ? WHERE id = ? AND role IN ('teacher', 'parent')",
                [$source, $needsCode, $userId]);
            if ($changed === 1) {
                $db->run('DELETE FROM auto_approvals WHERE user_id = ?', [$userId]);
                $db->run('DELETE FROM school_people WHERE user_id = ?', [$userId]);          // that was a teacher's school
                $db->run('DELETE FROM home_openings WHERE user_id = ?', [$userId]);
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

    /** What the owner's rules say about this address: student, staff, staff_approved, blocked, or null. */
    // Public because joining a class with "I am a student" relies on it (Classes\JoinCalls).
    public function rule(Identity $who): ?string
    {
        return $this->ruling($who)['outcome'] ?? null;
    }

    /**
     * The rule that counts. A rule for the address's own domain comes before one that only fits the Workspace around it. Among
     * rules that are equally near, highest priority first, then the narrower one; but see nearest().
     * @param bool $hold nobody can change or remove these rules until the transaction ends
     * @return array{id: int, outcome: string}|null
     */
    private function ruling(Identity $who, bool $hold = false): ?array
    {
        if ($who->domain === null) {
            return null;
        }
        $own = $around = [];
        $sure = true;            // is there nothing about children on this very domain that the pattern matcher could not settle?
        foreach ($this->app->db->all('SELECT r.id, r.domain, r.local_pattern, r.outcome, a.rule_id FROM domain_rules r LEFT JOIN domain_rule_approves a ON a.rule_id = r.id
            WHERE r.domain IN (?, ?) ORDER BY r.priority DESC, r.local_pattern IS NULL, r.id' . ($hold ? ' LOCK IN SHARE MODE' : ''), [$who->domain, $who->hd ?? $who->domain]) as $rule) {
            $exact = $rule['domain'] === $who->domain;
            $ending = $rule['local_pattern'] === null;
            $approves = $rule['rule_id'] !== null;
            $fits = $ending ? 1 : self::match($rule['local_pattern'], $who->email);
            // One ending is never both students and approved teachers. The owner's calls refuse that; rows written by hand must not approve either.
            $sure = $sure && !($exact && ($fits === false || $rule['outcome'] === 'student'));
            if ($fits !== 1 || ($approves && (!$ending || !$exact || $who->hd === null || $rule['outcome'] !== 'staff' || SchoolDomain::isPublicMail($who->domain)))) {
                continue;
            }
            if ($rule['outcome'] === 'staff' && $ending && !$exact && SchoolDomain::isStudent($who)) {
                continue;               // a rule for the district says nothing about its student.… names
            }
            $rule = ['id' => (int) $rule['id'], 'outcome' => $approves ? 'staff_approved' : $rule['outcome'], 'ending' => $ending];
            $exact ? $own[] = $rule : $around[] = $rule;
        }
        $rule = self::nearest($own ?: $around);
        return $rule !== null && $rule['outcome'] === 'staff_approved' && !$sure ? ['outcome' => 'staff'] + $rule : $rule;
    }

    /**
     * Among equally near rules, in their order: a staff ending gives way to everything else whatever its priority (D88), and
     * where a student and a staff pattern both fit, it is a student. A grown-up taken for a child is a nuisance, a child taken
     * for a teacher is not. Letting in at once comes last of all.
     * @param list<array{id: int, outcome: string, ending: bool}> $rules
     */
    private static function nearest(array $rules): ?array
    {
        $staffEnding = fn (array $r): bool => $r['ending'] && in_array($r['outcome'], ['staff', 'staff_approved'], true);
        $others = array_values(array_filter($rules, fn (array $r): bool => !$staffEnding($r)));
        if ($others) {
            $students = $others[0]['outcome'] !== 'staff' ? [] : array_values(array_filter($others, fn (array $r): bool => $r['outcome'] === 'student' && !$r['ending']));
            return $students[0] ?? $others[0];
        }
        $asks = array_values(array_filter($rules, fn (array $r): bool => $r['outcome'] === 'staff'));
        return $asks[0] ?? $rules[0] ?? null;
    }

    /** Does the part before the @ fit a rule's pattern? One with a mistake in it fits nobody. */
    public static function fits(string $pattern, string $email): bool
    {
        return self::match($pattern, $email) === 1;
    }

    /** 1, 0, or false when the pattern has a mistake in it or takes too long. */
    private static function match(string $pattern, string $email): int|false
    {
        return @preg_match('~^(?:' . str_replace('~', '\~', $pattern) . ')$~Di', substr($email, 0, (int) strrpos($email, '@')));
    }

    /**
     * The rule that approves this new teacher at once, or null: they wait like everybody. Asked again here, inside the
     * transaction that makes the account, because up to 15 minutes passed since the role question. A new Google account on an
     * address that already belongs to a student, or to somebody paused, closed or denied, does not get around that. Only inside a transaction: the rules are held until it ends. Owner\WaitingTeachers asks it too.
     */
    public function approvingRule(Identity $who): ?int
    {
        $rule = $this->ruling($who, hold: true);
        if (($rule['outcome'] ?? '') !== 'staff_approved') {
            return null;
        }
        return $this->app->db->one("SELECT id FROM users WHERE email_hmac = ? AND (role = 'student' OR status <> 'active' OR approval = 'revoked') LIMIT 1",
            [$who->fingerprint]) === null ? $rule['id'] : null;
    }

    /** @param array<string,mixed> $more columns of users */
    private function create(Identity $who, string $role, string $source, array $more, ?int $preset = null, bool $mayBeApproved = false): array
    {
        if ($role !== 'student' && $who->email === '') {
            throw new \LogicException('an adult account needs its address');
        }
        // What other children see may not be the name of the mailbox (D32). A grown-up's address is known to the owner anyway.
        [$name, $nameSource] = $role === 'student' && $who->nameIsMail ? [Names::snowName(), 'auto'] : [$who->name, $who->nameSource];
        $row = $more + ['google_sub' => $who->sub, 'email' => $role === 'student' ? null : $who->email, 'email_hmac' => $who->fingerprint, 'email_domain' => $who->domain,
            'hd' => $who->hd, 'role' => $role, 'role_source' => $source, 'display_name' => $name, 'name_source' => $nameSource,
            'public_id' => self::publicId(), 'created_at' => self::now()];
        try {
            return $this->app->db->transaction(function ($db) use ($who, $row, $role, $source, $preset, $mayBeApproved): array {
                $rule = $mayBeApproved ? $this->approvingRule($who) : null;
                if ($rule !== null) {
                    // approved_by stays empty: nobody looked at this person. AccountCalls::show() goes by that.
                    $row = ['approval' => 'approved', 'approved_via' => 'owner', 'approved_at' => self::now()] + $row;
                }
                $db->run('INSERT INTO users (' . implode(', ', array_keys($row)) . ') VALUES (' . implode(', ', array_fill(0, count($row), '?')) . ')',
                    array_values($row));
                $id = (int) $db->pdo()->lastInsertId();
                if ($preset !== null) {
                    $db->run('DELETE FROM role_preassignments WHERE id = ?', [$preset]);
                }
                $this->audit('user.created', $id, $role, $source);
                if ($rule !== null) {
                    $db->run('INSERT INTO auto_approvals (user_id, rule_id, domain, joined_at) VALUES (?, ?, ?, ?)', [$id, $rule, $who->domain, self::now()]);
                    $this->audit('user.approved', $id, $role, $source, ['via' => 'staff_ending', 'rule' => $rule]);
                }
                return ['id' => $id, 'role' => $role, 'status' => 'active'];
            });
        } catch (\PDOException $e) {
            // The same person in two tabs at once: the other tab was first, and its account is the one.
            return (($e->errorInfo[1] ?? 0) === 1062 ? $this->find($who->sub) : null) ?? throw $e;
        }
    }

    /** Numbers and words from our own lists only: never a name, an address or a domain. */
    private function audit(string $action, int $userId, string $role, string $source, ?array $details = null): void
    {
        $this->app->db->run("INSERT INTO audit_log (actor_id, actor_role, action, target_type, target_id, details, ip_hmac, created_at)
            VALUES (?, ?, ?, 'user', ?, ?, ?, ?)",
            [$userId, $role, $action, $userId, json_encode($details ?? ['role' => $role, 'source' => $source]), self::network($this->app, $this->ip), self::now()]);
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

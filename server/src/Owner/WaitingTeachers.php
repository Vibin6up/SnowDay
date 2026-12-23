<?php
declare(strict_types=1);

namespace SnowDay\Owner;

use SnowDay\Auth\{Accounts, Identity};
use SnowDay\Core\{ApiError, Call, Db, Response};

/**
 * D94: teachers who waited already when their ending became a staff ending. The owner sees the list and approves exactly the
 * people on it, so nobody who arrived in between is swept in.
 */
final class WaitingTeachers
{
    private const MOST = 200;

    public static function list(Call $call): Response
    {
        $db = $call->app->db;
        return Response::json(Work::run($db, fn (Db $db): array => self::of($call, $db, Work::rowId($call, 'rule'))));
    }

    /** For the replies that carry the list. Inside a transaction. */
    public static function of(Call $call, Db $db, int $ruleId): array
    {
        $domain = self::ending($db, $ruleId);
        $rows = $domain === null ? [] : $db->all(self::SELECT . ' ORDER BY created_at, id LIMIT ' . self::MOST + 1, [$domain]);
        $accounts = new Accounts($call->app, $call->request->ip);
        $fit = array_filter(array_slice($rows, 0, self::MOST), fn (array $u): bool => self::mayEnter($accounts, $u, $ruleId));
        return ['waiting_teachers' => array_map(fn (array $u): array => ['id' => $u['public_id'], 'display_name' => $u['display_name'], 'email' => $u['email'],
            'asked_at' => Work::ms($u['created_at'])], array_values($fit)), 'more' => count($rows) > self::MOST];
    }

    public static function approve(Call $call): Response
    {
        $ruleId = Work::rowId($call, 'rule');
        $f = $call->fields();
        Work::only($call, $f, 'accounts');
        $ids = $call->body['accounts'] ?? null;
        if (!is_array($ids) || !array_is_list($ids) || !$ids || count($ids) > self::MOST
            || array_filter($ids, fn ($id): bool => !is_string($id) || !preg_match('/^[a-z0-9]{12}$/D', $id))) {
            $f->problem('accounts', 'Send the ids of the people on the list, ' . self::MOST . ' at most.');
        }
        $f->done();
        $ids = array_values(array_unique($ids));
        sort($ids);                              // two calls at once lock the people in the same order
        return Response::json(Work::run($call->app->db, function (Db $db) use ($call, $ruleId, $ids): array {
            DomainRules::queue($db, $call);      // no change of the rules in between
            $domain = self::ending($db, $ruleId) ?? throw OwnerError::of('not_staff_ending');
            $accounts = new Accounts($call->app, $call->request->ip);
            $approved = $skipped = [];
            foreach ($ids as $public) {
                $id = $db->one('SELECT id FROM users WHERE public_id = ? FOR UPDATE', [$public])['id'] ?? null;
                // Asked again after the lock: a code, a "no" or "I am a student" may have been first.
                $user = $id === null ? null : $db->one(self::SELECT . ' AND id = ?', [$domain, $id]);
                if ($user === null || !self::mayEnter($accounts, $user, $ruleId)) {
                    $skipped[] = $public;
                    continue;
                }
                $db->run("UPDATE users SET approval = 'approved', approved_via = 'owner', approved_at = ?, approved_by = ? WHERE id = ?", [Work::now(), $call->caller->userId, $id]);
                $db->run('INSERT INTO auto_approvals (user_id, rule_id, domain, joined_at) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE rule_id = ?, domain = ?, joined_at = ?',
                    [$id, $ruleId, $domain, Work::now(), $ruleId, $domain, Work::now()]);
                Work::audit($call, 'user.approved', 'user', (int) $id, ['via' => 'staff_ending', 'rule' => $ruleId, 'waited' => true]);
                $approved[] = $public;
            }
            return ['approved' => $approved, 'skipped' => $skipped] + self::of($call, $db, $ruleId);
        }));
    }

    /** They answered "teacher" themselves and wait: no parent, nobody denied, paused or a student, nobody the owner gave a role. */
    private const SELECT = "SELECT id, public_id, google_sub, email, email_hmac, email_domain, hd, display_name, name_source, created_at FROM users
        WHERE email_domain = ? AND hd IS NOT NULL AND role = 'teacher' AND role_source = 'question' AND approval = 'pending' AND status = 'active' AND email IS NOT NULL";

    /** The domain of a staff ending; null for a rule of another kind. */
    private static function ending(Db $db, int $ruleId): ?string
    {
        $rule = $db->one('SELECT r.domain, a.rule_id FROM domain_rules r LEFT JOIN domain_rule_approves a ON a.rule_id = r.id WHERE r.id = ?', [$ruleId]) ?? throw ApiError::of('not_found');
        return $rule['rule_id'] === null ? null : $rule['domain'];
    }

    /** Would this very rule let them in if they signed in for the first time now? A pattern that says "wait" or "blocked" holds here too. */
    private static function mayEnter(Accounts $accounts, array $u, int $ruleId): bool
    {
        return $accounts->approvingRule(Identity::fromArray(['sub' => $u['google_sub'], 'fp' => bin2hex((string) $u['email_hmac']), 'domain' => $u['email_domain'], 'hd' => $u['hd'],
            'name' => $u['display_name'], 'name_source' => $u['name_source']], $u['email'])) === $ruleId;
    }
}

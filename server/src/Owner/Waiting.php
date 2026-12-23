<?php
declare(strict_types=1);

namespace SnowDay\Owner;

use SnowDay\Core\{Call, Db, Response};

/** The owner's waiting list (DASH-60): adults who asked for approval, the longest wait first. */
final class Waiting
{
    private const MOST = 200;

    /** Since when users "u" has waited: since the account was made, or since the owner last did something with it. */
    public const SINCE = "GREATEST(u.created_at, COALESCE((SELECT MAX(a.created_at) FROM audit_log a
        WHERE a.target_type = 'user' AND a.target_id = u.id AND a.action LIKE 'owner.%'), u.created_at))";

    public static function list(Call $call): Response
    {
        $rows = $call->app->db->all('SELECT u.public_id, u.role, u.display_name, u.email, u.email_domain, u.hd, ' . self::SINCE . " AS since,
            (SELECT COUNT(*) FROM users o WHERE o.email_domain = u.email_domain AND o.role IN ('teacher', 'parent', 'owner') AND o.approval = 'approved') AS colleagues
            FROM users u WHERE u.role IN ('teacher', 'parent') AND u.approval = 'pending' AND u.status = 'active'
            ORDER BY since, u.id LIMIT " . self::MOST + 1);
        $open = Approval::parentsOpen($call);
        return Response::json([
            'pending' => array_map(fn (array $u): array => ['id' => $u['public_id'], 'role' => $u['role'], 'display_name' => $u['display_name'],
                'email' => $u['email'], 'domain' => $u['email_domain'], 'workspace' => $u['hd'], 'approved_from_domain' => (int) $u['colleagues'],
                'asked_at' => Work::ms($u['since']), 'removed_after' => Work::ms($u['since']) + WaitingCleanup::DAYS * 86_400_000,
                'can_approve' => $open || $u['role'] !== 'parent'], array_slice($rows, 0, self::MOST)),
            'more' => count($rows) > self::MOST,
            'parents_open' => $open,
        ]);
    }

    public static function approve(Call $call): Response
    {
        $f = $call->fields();
        Work::only($call, $f, 'class_limit');
        $limit = $f->number('class_limit', 1, 10, false) ?? 10;
        $f->done();
        return self::decide($call, function (Db $db, array $user) use ($call, $limit): void {
            if ($user['role'] === 'parent' && !Approval::parentsOpen($call)) {
                throw OwnerError::of('parents_closed');
            }
            $db->run("UPDATE users SET approval = 'approved', approved_via = 'owner', approved_at = ?, approved_by = ?, class_limit = ? WHERE id = ?",
                [Work::now(), $call->caller->userId, $limit, $user['id']]);
            Work::audit($call, 'owner.approved', 'user', (int) $user['id'], ['role' => $user['role'], 'class_limit' => $limit]);
        });
    }

    public static function deny(Call $call): Response
    {
        $f = $call->fields();
        Work::only($call, $f);
        $f->done();
        return self::decide($call, function (Db $db, array $user) use ($call): void {
            $db->run("UPDATE users SET approval = 'revoked' WHERE id = ?", [$user['id']]);
            Work::audit($call, 'owner.denied', 'user', (int) $user['id'], ['role' => $user['role']]);
        });
    }

    private static function decide(Call $call, callable $work): Response
    {
        Work::run($call->app->db, function (Db $db) use ($call, $work): void {
            $user = AccountCalls::lock($call);
            // A code or another tab was first.
            if ($user['approval'] !== 'pending' || !in_array($user['role'], ['teacher', 'parent'], true)) {
                throw OwnerError::of('not_waiting');
            }
            $work($db, $user);
        });
        return AccountCalls::get($call);
    }
}

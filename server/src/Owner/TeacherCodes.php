<?php
declare(strict_types=1);

namespace SnowDay\Owner;

use SnowDay\Auth\Identity;
use SnowDay\Core\{ApiError, Call, Db, PrivateConfig, Response};

/**
 * The codes the owner hands to teachers (PLAT-34): T-XXXX-XXXX. Shown once, when made. The table has a keyed hash: a plain
 * one of eight signs could be worked back from a copy of the database.
 */
final class TeacherCodes
{
    public const SIGNS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';      // no 0 O 1 I L
    private const DAY = 86400;

    /** What somebody typed or pasted, as the eight signs; null when it cannot be a code. */
    public static function tidy(string $typed): ?string
    {
        $code = strtoupper((string) preg_replace('/[\p{Z}\p{C}\p{Pd}\x{2212}]+/u', '', $typed));
        $code = strlen($code) === 9 && $code[0] === 'T' ? substr($code, 1) : $code;
        return preg_match('/^[' . self::SIGNS . ']{8}$/D', $code) ? $code : null;
    }

    public static function hash(string $code, PrivateConfig $config): string
    {
        return hash_hmac('sha256', "teacher code|$code", $config->get('email_pepper'), true);
    }

    public static function list(Call $call): Response
    {
        $rows = $call->app->db->all('SELECT * FROM teacher_codes ORDER BY id DESC LIMIT 500');
        return Response::json(['teacher_codes' => array_map(self::show(...), $rows)]);
    }

    /** One code and who used it. */
    public static function get(Call $call): Response
    {
        $row = self::row($call->app->db, Work::rowId($call, 'code'));
        $used = $call->app->db->all('SELECT u.public_id, u.display_name, u.email, u.approval, r.redeemed_at FROM teacher_code_redemptions r
            JOIN users u ON u.id = r.user_id WHERE r.code_id = ? ORDER BY r.redeemed_at, u.id', [$row['id']]);
        return Response::json(['teacher_code' => self::show($row), 'used_by' => array_map(fn (array $u): array => ['id' => $u['public_id'],
            'display_name' => $u['display_name'], 'email' => $u['email'], 'approval' => $u['approval'], 'at' => Work::ms($u['redeemed_at'])], $used)]);
    }

    /** The newest tries that did not work. What was typed is not kept anywhere; a real code shows as in the list. */
    public static function refused(Call $call): Response
    {
        $rows = $call->app->db->all("SELECT a.details, a.created_at, u.public_id, u.role, u.display_name, IF(u.role = 'student', NULL, u.email) AS email,
            t.id AS code_id, t.label, t.code_hint FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id AND u.status <> 'deleted' LEFT JOIN teacher_codes t ON t.id = a.target_id
            WHERE a.target_type = 'teacher_code' AND a.action = 'teacher_code.refused' ORDER BY a.id DESC LIMIT 50");
        return Response::json(['refused' => array_map(fn (array $r): array => [
            'at' => Work::ms($r['created_at']),
            'reason' => json_decode((string) $r['details'], true)['why'] ?? 'unknown',
            'account' => $r['public_id'] === null ? null : ['id' => $r['public_id'], 'role' => $r['role'], 'display_name' => $r['display_name'], 'email' => $r['email']],
            'code' => $r['code_id'] === null ? null : ['id' => (string) $r['code_id'], 'label' => $r['label'], 'ends_with' => $r['code_hint']],
        ], $rows)]);
    }

    public static function create(Call $call): Response
    {
        $f = $call->fields();
        Work::only($call, $f, 'label', 'grants', 'class_limit', 'max_uses', 'expires_in_days', 'bound_email', 'bound_domain');
        $label = Work::note($f, 'label', 80);
        $grants = $f->choice('grants', ['teacher', 'parent', 'any'], false) ?? 'teacher';
        $limit = $f->number('class_limit', 1, 10, false) ?? 10;
        $uses = $f->number('max_uses', 1, 500, false) ?? 1;
        $days = $f->number('expires_in_days', 1, 90, false) ?? 30;
        $email = isset($call->body['bound_email']) ? Work::address($f, 'bound_email') : null;
        $domain = isset($call->body['bound_domain']) ? Work::domain($f, 'bound_domain') : null;
        if (isset($call->body['bound_email'], $call->body['bound_domain'])) {
            $f->problem('bound_domain', 'Pick one: an address or a school.');
        }
        if (isset($call->body['bound_email']) && $uses > 1) {
            $f->problem('max_uses', 'A code for one address has one use.');
        }
        $f->done();
        if ($grants === 'parent' && !Approval::parentsOpen($call)) {
            throw OwnerError::of('parents_closed');
        }
        $code = '';
        while (strlen($code) < 8) {
            $code .= self::SIGNS[random_int(0, strlen(self::SIGNS) - 1)];
        }
        $row = Work::run($call->app->db, function (Db $db) use ($call, $code, $label, $grants, $limit, $uses, $days, $email, $domain): array {
            $db->run('INSERT INTO teacher_codes (code_hash, code_hint, label, grants_kind, class_limit, max_uses, bound_email_hmac, bound_domain, expires_at,
                created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [self::hash($code, $call->app->config), substr($code, 4), $label, $grants, $limit,
                $uses, $email === null ? null : Identity::fingerprintOf($email, $call->app->config), $domain, Work::now($days * self::DAY),
                $call->caller->userId, Work::now()]);
            $id = (int) $db->pdo()->lastInsertId();
            Work::audit($call, 'owner.code_created', 'teacher_code', $id, ['grants' => $grants, 'class_limit' => $limit, 'max_uses' => $uses, 'days' => $days,
                'bound' => $email !== null ? 'address' : ($domain !== null ? 'domain' : null)]);
            return self::row($db, $id);
        });
        return Response::json(['code' => 'T-' . substr($code, 0, 4) . '-' . substr($code, 4), 'teacher_code' => self::show($row)], 201);
    }

    /** No new uses. Who used it already stays approved: that is a question of its own, for each account. */
    public static function revoke(Call $call): Response
    {
        $id = Work::rowId($call, 'code');
        $row = Work::run($call->app->db, function (Db $db) use ($call, $id): array {
            if ($db->run('UPDATE teacher_codes SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL', [Work::now(), $id]) === 1) {
                Work::audit($call, 'owner.code_revoked', 'teacher_code', $id);
            }
            return self::row($db, $id);
        });
        return Response::json(['teacher_code' => self::show($row)]);
    }

    private static function row(Db $db, int $id): array
    {
        return $db->one('SELECT * FROM teacher_codes WHERE id = ?', [$id]) ?? throw ApiError::of('not_found');
    }

    private static function show(array $c): array
    {
        return ['id' => (string) $c['id'], 'label' => $c['label'], 'ends_with' => $c['code_hint'], 'state' => self::fault($c) ?? 'open',
            'grants' => $c['grants_kind'], 'class_limit' => (int) $c['class_limit'], 'max_uses' => (int) $c['max_uses'], 'uses' => (int) $c['uses'],
            'bound' => $c['bound_email_hmac'] !== null ? 'address' : ($c['bound_domain'] !== null ? 'domain' : null), 'bound_domain' => $c['bound_domain'],
            'created_at' => Work::ms($c['created_at']), 'expires_at' => Work::ms($c['expires_at']), 'revoked_at' => Work::ms($c['revoked_at'])];
    }

    /** Why nobody can use this code any more, or null. */
    public static function fault(array $c): ?string
    {
        return match (true) {
            $c['revoked_at'] !== null => 'revoked',
            $c['uses'] >= $c['max_uses'] => 'used_up',
            $c['expires_at'] !== null && $c['expires_at'] <= Work::now() => 'expired',
            default => null,
        };
    }
}

<?php
declare(strict_types=1);

namespace SnowDay\Owner;

use SnowDay\Auth\Me;
use SnowDay\Classes\ClassCalls;
use SnowDay\Core\{ApiError, Call, Db, Response};

/** The waiting adult's side (C1, PLAT-34): "where do I stand?" and the box for a teacher code. */
final class Approval
{
    /** Parents wait until the parent-consent wording is checked (PLAT-80). */
    public static function parentsOpen(Call $call): bool
    {
        return $call->app->flags->get('parent_approval') === true;
    }

    public static function status(Call $call): Response
    {
        $u = $call->app->db->one('SELECT u.role, u.approval, u.approved_at, u.class_limit, u.created_at, ' . WaitingCleanup::KEPT . ' AS kept
            FROM users u WHERE u.id = ?', [$call->caller->userId]);
        $waits = $u['approval'] === 'pending';
        $held = $waits && $u['role'] === 'parent' && !self::parentsOpen($call);
        $approved = $call->caller->isApproved();
        $makes = $approved && ($u['role'] !== 'parent' || ClassCalls::homeIsOpen($call->app->db, $call->caller->userId));
        return Response::json([
            'role' => $u['role'],
            'approval' => $u['approval'],
            'may_create_classes' => $makes,
            'class_limit' => $makes ? (int) $u['class_limit'] : 0,
            'message' => match ($u['approval']) {
                'pending' => Me::waiting($u['role']),
                'revoked' => 'This account cannot create classes. If that is a mistake, write to the person who runs Snow Day.',
                default => null,
            },
            'note' => $held ? 'Parent accounts are not open yet. There is nothing else you need to do.' : null,
            'can_enter_code' => $waits && !$held,
            'asked_at' => $waits ? Work::ms($u['created_at']) : null,
            'removed_after' => $waits ? WaitingCleanup::removedAfter($u) : null,
            'approved_at' => $approved ? Work::ms($u['approved_at']) : null,
        ]);
    }

    public static function redeem(Call $call): Response
    {
        $f = $call->fields();
        $typed = $f->text('code', 80);
        $f->done();
        // These two answers come before the code is looked at, so they say nothing about it.
        if ($call->caller->isApproved()) {
            throw OwnerError::of('already_approved');
        }
        if ($call->caller->role === 'parent' && !self::parentsOpen($call)) {
            throw OwnerError::of('parents_closed');
        }

        // Counted before looking, taken back when the code was right: guesses sent at the same moment all count, and only wrong
        // ones stay counted. A try that a limit stops was not looked at and is taken back too: pressing on for an hour must not use up the day.
        $limits = $call->app->limits;
        $who = $limits->user($call->caller->userId);
        $network = $limits->network($call->request->ip);
        try {
            $limits->hit('teacher_code', $who);
        } catch (ApiError $e) {
            $limits->refund('teacher_code', $who);
            throw $e;
        }
        $takeBack = function () use ($limits, $who, $network): void {
            $limits->refund('teacher_code', $who);
            $limits->refund('teacher_code_ip', $network);
        };
        try {
            $limits->hit('teacher_code_ip', $network);
        } catch (ApiError $e) {
            $takeBack();
            throw $e;
        }

        $code = TeacherCodes::tidy($typed);
        $codeId = null;
        try {
            $fault = $code === null ? 'unknown' : Work::run($call->app->db, function (Db $db) use ($call, $code, &$codeId): ?string {
                return self::enter($db, $call, TeacherCodes::hash($code, $call->app->config), $codeId);
            });
        } catch (\Throwable $e) {
            $takeBack();                             // our trouble, or approved a moment ago: not a wrong code
            throw $e;
        }
        if ($fault !== null) {
            // The owner can see why in the audit log. The caller is never told.
            Work::audit($call, 'teacher_code.refused', 'teacher_code', $codeId, ['why' => $fault]);
            throw OwnerError::of('code_invalid');
        }
        $takeBack();
        // The approval is read afresh for every request, so this session can make classes at once. $call->caller is from before.
        return self::status(new Call($call->app, $call->request, $call->ids, [], AccountCalls::callerNow($call), null, null));
    }

    /** Inside the transaction. Null: approved. Otherwise why not, and nothing was changed. */
    private static function enter(Db $db, Call $call, string $hash, ?int &$codeId): ?string
    {
        $user = $db->one('SELECT id, role, approval, status, email_hmac, email_domain, hd FROM users WHERE id = ? FOR UPDATE', [$call->caller->userId]);
        if ($user['approval'] === 'approved') {
            throw OwnerError::of('already_approved');        // pressed twice: the first one is through
        }
        // Everybody with this code queues here: the last use is given out once.
        $code = $db->one('SELECT * FROM teacher_codes WHERE code_hash = ? FOR UPDATE', [$hash]);
        $codeId = $code === null ? null : (int) $code['id'];
        $fault = match (true) {
            // Denied, paused, or no adult any more. "Denied" stays denied, or one leaked code would undo it.
            $user['approval'] !== 'pending' || $user['status'] !== 'active' || !in_array($user['role'], ['teacher', 'parent'], true) => 'not_waiting',
            $code === null => 'unknown',
            default => TeacherCodes::fault($code),
        };
        $fault ??= match (true) {
            $user['role'] === 'parent' && !self::parentsOpen($call), !in_array($code['grants_kind'], ['any', $user['role']], true) => 'wrong_kind',
            !self::isFor($code, $user) => 'wrong_person',
            // Approved with it once, then put back to waiting by the owner: the same code does not undo that.
            $db->one('SELECT user_id FROM teacher_code_redemptions WHERE code_id = ? AND user_id = ?', [$codeId, $user['id']]) !== null => 'used_before',
            default => null,
        };
        if ($fault !== null) {
            return $fault;
        }
        $db->run('UPDATE teacher_codes SET uses = uses + 1 WHERE id = ?', [$codeId]);
        $db->run('INSERT INTO teacher_code_redemptions (code_id, user_id, redeemed_at) VALUES (?, ?, ?)', [$codeId, $user['id'], Work::now()]);
        $db->run("UPDATE users SET approval = 'approved', approved_via = 'code', approved_at = ?, approved_by = NULL, class_limit = ? WHERE id = ?",
            [Work::now(), $code['class_limit'], $user['id']]);
        Work::audit($call, 'user.approved', 'user', (int) $user['id'], ['via' => 'code', 'code' => $codeId]);
        return null;
    }

    /** A tied code needs a mailbox that Google itself runs (email_domain is null otherwise): for others the address proves little. */
    private static function isFor(array $code, array $user): bool
    {
        if ($code['bound_email_hmac'] !== null) {
            return $user['email_domain'] !== null && hash_equals($code['bound_email_hmac'], (string) $user['email_hmac']);
        }
        return $code['bound_domain'] === null || in_array($code['bound_domain'], [$user['email_domain'], $user['hd']], true);
    }
}

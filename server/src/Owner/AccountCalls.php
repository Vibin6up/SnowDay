<?php
declare(strict_types=1);

namespace SnowDay\Owner;

use SnowDay\Auth\{Accounts, EmptyPlayer, Identity, SignIn};
use SnowDay\Classes\Agreement;
use SnowDay\Core\{ApiError, Call, Caller, Db, Response};

/** The owner finds an account and changes what it may do (PLAT-35, DASH-60). The owner's own account is out of reach of all of it. */
final class AccountCalls
{
    private const PAGE = 50;

    // ---------- looking ----------

    public static function find(Call $call): Response
    {
        $f = $call->fields();
        Work::only($call, $f, 'q', 'class', 'domain', 'role', 'approval', 'status', 'after');
        $q = $f->text('q', 254, false);
        $class = $f->text('class', 64, false);
        $domain = isset($call->body['domain']) ? Work::domain($f, 'domain') : null;
        $role = $f->choice('role', ['student', 'teacher', 'parent', 'owner'], false);
        $approval = $f->choice('approval', ['none', 'pending', 'approved', 'revoked'], false);
        $status = $f->choice('status', ['active', 'suspended'], false);
        $after = $f->text('after', 12, false);
        $f->done();

        $where = ["u.status <> 'deleted'"];
        $values = [];
        $and = function (string $sql, mixed ...$v) use (&$where, &$values): void {
            $where[] = $sql;
            array_push($values, ...$v);
        };
        $like = fn (string $text): string => addcslashes($text, '\\%_');
        if (str_contains($q, '@')) {
            // Adults with a stored address only: a student is never looked up by address, nor one who was until now, whose fingerprint is
            // still a student's. An empty answer does not say that one exists.
            $and("u.role <> 'student' AND u.email IS NOT NULL AND (u.email_hmac = ? OR u.email LIKE ?)", Identity::fingerprintOf($q, $call->app->config), $like($q) . '%');
        } elseif ($q !== '') {
            $and("(u.display_name LIKE ? OR (u.role <> 'student' AND u.email LIKE ?))", '%' . $like($q) . '%', $like($q) . '%');
        }
        if ($class !== '') {
            $match = "c.status <> 'deleted' AND (c.name LIKE ? OR c.public_id = ?)";
            // Only plain letters may be compared with an id (error 1267).
            $v = ['%' . $like($class) . '%', preg_match('/^[a-z0-9]{12}$/D', $class) ? $class : ''];
            $and("(u.id IN (SELECT e.user_id FROM enrollments e JOIN classes c ON c.id = e.class_id WHERE e.status IN ('active', 'pending') AND $match)
                OR u.id IN (SELECT s.user_id FROM class_staff s JOIN classes c ON c.id = s.class_id WHERE $match))", ...$v, ...$v);
        }
        if ($domain !== null) {
            $and('(u.email_domain = ? OR u.hd = ?)', $domain, $domain);
        }
        foreach (['role' => $role, 'approval' => $approval, 'status' => $status] as $column => $v) {
            if ($v !== null) {
                $and("u.$column = ?", $v);
            }
        }
        if ($after !== '') {
            $and('u.id < (SELECT p.id FROM users p WHERE p.public_id = ?)', preg_match('/^[a-z0-9]{12}$/D', $after) ? $after : '');
        }
        $rows = $call->app->db->all(self::SELECT . ' WHERE ' . implode(' AND ', $where) . ' ORDER BY u.id DESC LIMIT ' . self::PAGE + 1, $values);
        $page = array_slice($rows, 0, self::PAGE);
        return Response::json(['accounts' => array_map(self::show(...), $page), 'next' => count($rows) > self::PAGE ? end($page)['public_id'] : null]);
    }

    /** Adults a staff ending approved (D88), the newest first, also those paused or denied since. "?after=" goes on from an id. */
    public static function autoJoined(Call $call): Response
    {
        $after = $call->request->query['after'] ?? '';
        [$more, $v] = is_string($after) && $after !== '' ? [' AND (j.joined_at < p.joined_at OR (j.joined_at = p.joined_at AND j.user_id < p.user_id))', [preg_match('/^[a-z0-9]{12}$/D', $after) ? $after : '']] : ['', []];
        $from = $more === '' ? '' : ' JOIN (SELECT a.user_id, a.joined_at FROM auto_approvals a JOIN users o ON o.id = a.user_id WHERE o.public_id = ?) p';
        $rows = $call->app->db->all(self::SELECT . "$from WHERE j.user_id IS NOT NULL AND u.role <> 'student' AND u.status <> 'deleted'$more ORDER BY j.joined_at DESC, j.user_id DESC LIMIT " . self::PAGE + 1, $v);
        $page = array_slice($rows, 0, self::PAGE);
        return Response::json(['accounts' => array_map(fn (array $u): array => self::show($u) + ['ending' => $u['joined_domain'], 'joined_at' => Work::ms($u['joined_at'])], $page),
            'next' => count($rows) > self::PAGE ? end($page)['public_id'] : null]);
    }

    public static function get(Call $call): Response
    {
        $db = $call->app->db;
        $row = $db->one(self::SELECT . " WHERE u.public_id = ? AND u.status <> 'deleted'", [$call->ids['uid']]) ?? throw ApiError::of('not_found');
        $classes = $db->all("SELECT c.public_id, c.name, c.status, s.staff_role FROM class_staff s JOIN classes c ON c.id = s.class_id
            WHERE s.user_id = ? AND c.status <> 'deleted' ORDER BY c.status, c.name, c.id", [$row['id']]);
        return Response::json(['account' => self::show($row), 'classes' => array_map(
            fn (array $c): array => ['id' => $c['public_id'], 'name' => $c['name'], 'status' => $c['status'], 'staff_role' => $c['staff_role']], $classes),
            // What "remove-empty" would answer now, so that the page offers it only then.
            'can_remove' => EmptyPlayer::isEmpty($db, (int) $row['id'])]);
    }

    private const SELECT = "SELECT u.id, u.public_id, u.auth_type, u.role, u.approval, u.approved_via, u.approved_at, u.approved_by, u.status, u.display_name, u.email, u.email_domain,
        u.hd, u.class_limit, u.created_at, u.last_login_at, u.last_active_day, c.public_id AS class_id, c.name AS class_name,
        (SELECT COUNT(*) FROM classes o WHERE o.owner_user_id = u.id AND o.status <> 'deleted') AS owned,
        j.user_id AS joined, j.domain AS joined_domain, j.joined_at
        FROM users u LEFT JOIN auto_approvals j ON j.user_id = u.id LEFT JOIN enrollments e ON e.live_user = u.id LEFT JOIN classes c ON c.id = e.class_id";

    /** A student has no address to show: the database refuses to hold one. */
    private static function show(array $u): array
    {
        $adult = $u['role'] !== 'student';
        $approved = $adult && $u['approval'] === 'approved';
        // Nobody's name on the approval: the ending did it. Once the owner approves by hand, it is the owner's.
        $via = $u['joined'] !== null && $u['approved_via'] === 'owner' && $u['approved_by'] === null ? 'staff_ending' : $u['approved_via'];
        return ['id' => $u['public_id'], 'role' => $u['role'], 'approval' => $u['approval'], 'approved_via' => $approved ? $via : null,
            'approved_at' => $approved ? Work::ms($u['approved_at']) : null, 'status' => $u['status'], 'display_name' => $u['display_name'],
            'email' => $adult ? $u['email'] : null, 'domain' => $u['email_domain'], 'workspace' => $u['hd'], 'login' => $u['auth_type'],
            'class' => $adult || $u['class_id'] === null ? null : ['id' => $u['class_id'], 'name' => $u['class_name']],
            'classes_owned' => (int) $u['owned'], 'class_limit' => $adult ? (int) $u['class_limit'] : null, 'created_at' => Work::ms($u['created_at']),
            'last_login_at' => Work::ms($u['last_login_at']), 'last_active_day' => $u['last_active_day'], 'can_change' => $u['role'] !== 'owner'];
    }

    // ---------- changing ----------

    /** The account of the address, locked, inside Work::run(). Every change goes through here, so none can touch the owner. */
    public static function lock(Call $call): array
    {
        $user = $call->app->db->one("SELECT * FROM users WHERE public_id = ? AND status <> 'deleted' FOR UPDATE", [$call->ids['uid']]) ?? throw ApiError::of('not_found');
        return $user['role'] === 'owner' ? throw OwnerError::of('is_owner') : $user;
    }

    public static function change(Call $call): Response
    {
        $f = $call->fields();
        Work::only($call, $f, 'role', 'approval', 'status', 'class_limit');
        $want = array_filter([
            'role' => $f->choice('role', ['student', 'teacher', 'parent'], false),
            'approval' => $f->choice('approval', ['pending', 'approved', 'revoked'], false),
            'status' => $f->choice('status', ['active', 'suspended'], false),
            'class_limit' => $f->number('class_limit', 1, 10, false),
        ], fn ($v) => $v !== null);
        if (($want['role'] ?? '') === 'student') {
            self::adultsOnly($f, $want);
        }
        $f->done();
        if (!$want) {
            throw ApiError::of('invalid', null, ['role' => 'Say what to change.']);
        }
        $toStudent = Work::run($call->app->db, fn (Db $db): ?int => self::apply($db, $call, $want));
        if ($toStudent !== null) {
            // It has a transaction of its own. Until it is through the account is an adult's with no rights, so nothing can slip in between,
            // and should it fail, the owner sees that and does it again.
            (new Accounts($call->app, $call->request->ip))->becomeStudent($toStudent, 'owner', (int) !$call->app->flags->get('allow_classless_students'));
        }
        return self::get($call);
    }

    /** @return int|null the account that must still become a student's */
    private static function apply(Db $db, Call $call, array $want): ?int
    {
        $user = self::lock($call);
        $id = (int) $user['id'];
        $role = $want['role'] ?? $user['role'];
        $newRole = $role !== $user['role'];
        $set = array_filter($want, fn ($v, $k) => $v !== $user[$k], ARRAY_FILTER_USE_BOTH);

        if ($role === 'student') {
            $f = $call->fields();
            self::adultsOnly($f, $want);
            $f->done();
            if ($newRole) {
                // Classes are the reason to stop; helping in somebody else's simply ends.
                if ($db->one("SELECT id FROM classes WHERE owner_user_id = ? AND status <> 'deleted' LIMIT 1", [$id]) !== null) {
                    throw OwnerError::of('has_classes');
                }
                $db->run("DELETE FROM class_staff WHERE user_id = ? AND staff_role <> 'owner'", [$id]);
                unset($set['role']);
                $set['approval'] = 'revoked';
            }
        } else {
            if ($user['role'] === 'student') {
                if ($user['auth_type'] !== 'google') {
                    throw OwnerError::of('picture_account');
                }
                if ($db->one("SELECT class_id FROM enrollments WHERE user_id = ? AND status IN ('active', 'pending') LIMIT 1", [$id]) !== null) {
                    throw OwnerError::of('in_class');
                }
                // The address is not known here. It is written down when they next sign in (Accounts::enter).
                $set += ['approval' => 'pending'];
                $set['needs_code'] = 0;
            }
            $approval = $set['approval'] ?? $user['approval'];
            if ($role === 'parent' && $approval === 'approved' && ($newRole || isset($set['approval'])) && !Approval::parentsOpen($call)) {
                throw OwnerError::of('parents_closed');
            }
            if (($set['approval'] ?? '') === 'approved' && ($set['status'] ?? $user['status']) !== 'active') {
                throw OwnerError::of('account_paused');
            }
            // A teacher's class is a school class and a parent's a family class (D115). Whoever has one stays what they are: also an archived
            // one, whose children can come back, and an empty one, whose code is known. ClassCalls::create() holds this row too.
            if ($newRole && $user['role'] !== 'student' && $db->one("SELECT id FROM classes WHERE owner_user_id = ? AND status <> 'deleted' LIMIT 1", [$id]) !== null) {
                throw OwnerError::of('role_needs_no_classes');
            }
            $newRole && Agreement::endOfParent($db, $id, Work::now());
            if ($newRole) {
                $set['role_source'] = 'owner';
            }
            // Back to "pending" or "revoked" keeps the date: approved_at says "was approved once", and WaitingCleanup goes by it.
            if (($set['approval'] ?? '') === 'approved') {
                $set += ['approved_via' => 'owner', 'approved_at' => Work::now(), 'approved_by' => $call->caller->userId];
            }
        }
        if (!$set && !$newRole) {
            return null;
        }
        if ($set) {
            $db->run('UPDATE users SET ' . implode(', ', array_map(fn ($k) => "$k = ?", array_keys($set))) . ' WHERE id = ?', [...array_values($set), $id]);
        }
        if ($newRole || isset($set['status'])) {
            // Also when an account comes back: a session from before must not wake up again.
            SignIn::sessions($call)->revokeAll($id);
        }
        $said = [];
        foreach (['role', 'approval', 'status', 'class_limit'] as $k) {
            $to = $k === 'role' ? $role : ($k === 'approval' && $role === 'student' ? 'none' : $set[$k] ?? $user[$k]);
            if ($to !== $user[$k]) {
                $said[$k] = [$user[$k], $to];
            }
        }
        Work::audit($call, 'owner.account_changed', 'user', $id, $said);
        return $newRole && $role === 'student' ? $id : null;
    }

    /** @param array<string,mixed> $want */
    private static function adultsOnly(\SnowDay\Core\Fields $f, array $want): void
    {
        foreach (array_intersect(['approval', 'class_limit'], array_keys($want)) as $name) {
            $f->problem($name, 'Only for teachers and parents.');
        }
    }

    public static function logoutAll(Call $call): Response
    {
        Work::run($call->app->db, function () use ($call): void {
            $id = (int) self::lock($call)['id'];
            SignIn::sessions($call)->revokeAll($id);
            Work::audit($call, 'owner.signed_out', 'user', $id);
        });
        return Response::none();
    }

    /** The caller as the database has them now, after a change to their own account. */
    public static function callerNow(Call $call): Caller
    {
        $c = $call->caller;
        $u = $call->app->db->one('SELECT role, approval FROM users WHERE id = ?', [$c->userId]);
        return new Caller($c->kind, $c->sessionId, $c->userId, $u['role'], $u['approval']);
    }
}

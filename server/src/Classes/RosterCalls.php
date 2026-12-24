<?php
declare(strict_types=1);

namespace SnowDay\Classes;

use SnowDay\Auth\{Names, SignIn};
use SnowDay\Core\{ApiError, Call, Db, Response};

/**
 * The children of a class. App has checked that {cid} is the caller's class and that {sid} is or was in it. "Was" is why every
 * change here looks at the enrollment again under a lock: a child who moved away belongs to another teacher now.
 */
final class RosterCalls
{
    public static function list(Call $call): Response
    {
        $status = $call->request->query['status'] ?? 'active';
        if (!in_array($status, ['active', 'pending', 'removed', 'left', 'all'], true)) {
            throw ApiError::of('invalid', null, ['status' => 'Pick one of the choices.']);
        }
        return Response::json(['students' => self::rows($call->app->db, (int) $call->class['id'],
            "AND (e.status <> 'pending' OR e.joined_at > ?)" . ($status === 'all' ? '' : ' AND e.status = ?'),
            [Enrollments::requestsSince($call->app->config), ...($status === 'all' ? [] : [$status])])]);
    }

    /** Rename (D4), and the looks-like grade (D60). Question grades are P-08's. */
    public static function change(Call $call): Response
    {
        $f = $call->fields();
        foreach (array_diff(array_keys($call->body), ['display_name', 'appearance_grade']) as $other) {
            $f->problem((string) $other, 'This cannot be changed here.');
        }
        $name = null;
        if (array_key_exists('display_name', $call->body)) {
            $name = Names::clean($f->text('display_name', 100)) ?? $f->problem('display_name', "Use letters, spaces, ' and - only, " . Names::MAX . ' at most, and no rude words.');
        }
        $setsLook = array_key_exists('appearance_grade', $call->body);
        $look = $f->number('appearance_grade', 1, 5, false);        // null = as the class
        $f->done();
        return self::act($call, function (Db $db, int $classId, int $userId, string $status) use ($call, $name, $setsLook, $look): void {
            if ($status !== 'active') {
                throw ClassError::of('not_in_class');
            }
            $now = Work::now();
            if ($name !== null) {
                $db->run("UPDATE users SET display_name = ?, name_source = 'teacher' WHERE id = ?", [$name, $userId]);
                Work::audit($call, 'student.renamed', $classId, 'user', $userId);
            }
            if ($setsLook) {
                $by = $call->caller->userId;
                $db->run('INSERT INTO student_settings (class_id, user_id, appearance_grade, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)
                    ON DUPLICATE KEY UPDATE appearance_grade = ?, rev = rev + 1, updated_by = ?, updated_at = ?', [$classId, $userId, $look, $by, $now, $look, $by, $now]);
                Work::audit($call, 'student.look_grade', $classId, 'user', $userId, ['grade' => $look]);
            }
        });
    }

    /** Let in a child who asked, or take back one whom this class's teacher had removed. */
    public static function admit(Call $call): Response
    {
        return self::act($call, function (Db $db, int $classId, int $userId, string $status, array $class, array $user) use ($call): void {
            if ($status === 'active') {
                return;
            }
            if ($user['status'] === 'deleted') {
                throw ApiError::of('not_found');
            }
            $row = Enrollments::find($db, $classId, $userId);
            if ($status === 'pending' && $row['joined_at'] <= Enrollments::requestsSince($call->app->config)) {
                throw ClassError::of('request_expired');
            }
            // The one rule: without the code a teacher takes back only a child they themselves had taken out of this class
            // (see Enrollments::refuse). Not one who moved away, nor one who only ever asked.
            $tookOut = $row['end_reason'] === 'teacher_removed';
            $elsewhere = Enrollments::current($db, $userId) !== null;
            if ($status === 'removed' && (!$tookOut || $elsewhere)) {
                // This only lifts the block: the class code works for them again.
                $db->run("UPDATE enrollments SET status = 'left' WHERE class_id = ? AND user_id = ?", [$classId, $userId]);
                Work::audit($call, 'student.unblocked', $classId, 'user', $userId);
                return;
            }
            if ($status === 'left' && (!$tookOut || $elsewhere)) {
                throw ClassError::of($tookOut ? 'in_another_class' : 'code_needed');
            }
            if (Enrollments::staysInSchool($db, $classId, $userId)) {
                throw ClassError::of('in_school_class');           // the reason that will not change
            }
            if (Enrollments::isFamily($db, $classId) && !Agreement::isOpen($call->app)) {
                throw AgreementError::of('home_closed');
            }
            self::sameSchool($call, $db, $class, $user);
            if (Enrollments::isFull($db, $class, $call->app->config)) {
                throw ClassError::of('class_full');
            }
            $from = Enrollments::enter($db, $classId, $userId, $call->caller->userId);
            Work::audit($call, 'student.admitted', $classId, 'user', $userId, $from === null ? [] : ['from_class' => $from]);
            if ($from !== null) {
                Work::audit($call, 'class.moved_out', $from, 'user', $userId);
            }
        });
    }

    /** Out of the class, or "no" to a request. The code does not work for this child until the teacher admits them. */
    public static function remove(Call $call): Response
    {
        $ranOut = false;
        return self::act($call, function (Db $db, int $classId, int $userId, string $status) use ($call, &$ranOut): void {
            $ranOut = false;                 // the transaction may run twice
            if ($status === 'removed') {
                return;
            }
            if ($status === 'left') {
                throw ClassError::of('not_in_class');
            }
            if ($status === 'pending') {
                $ranOut = Enrollments::find($db, $classId, $userId)['joined_at'] <= Enrollments::requestsSince($call->app->config);
                if ($ranOut) {
                    Enrollments::dropRequest($db, $classId, $userId);
                } else {
                    Enrollments::refuse($db, $classId, $userId);
                    Work::audit($call, 'student.refused', $classId, 'user', $userId);
                }
                return;
            }
            Enrollments::end($db, $classId, $userId, 'removed', 'teacher_removed', $call->caller->userId);
            SignIn::sessions($call)->revokeAll($userId);
            Work::audit($call, 'student.removed', $classId, 'user', $userId);
        }, $ranOut);
    }

    /**
     * To another class the caller may edit. The owner of the class the child leaves must be able to edit the new one too: so a
     * co-teacher may move children between classes they share with the owner, but not into a class of their own.
     */
    public static function move(Call $call): Response
    {
        $f = $call->fields();
        $to = $f->text('to_class', 64);
        $f->done();
        // An id from a body: same check as for one in an address, and only plain letters may reach the database.
        $target = preg_match('/^[A-Za-z0-9_-]+$/D', $to) ? $call->app->guard->classStaff($call->caller, $to, 'edit') : throw ApiError::of('not_found');
        $fromId = (int) $call->class['id'];
        $toId = (int) $target['id'];
        $userId = (int) $call->student['id'];
        if ($toId === $fromId) {
            throw ApiError::of('invalid', null, ['to_class' => 'The student is in this class already.']);
        }
        Work::run($call->app->db, function (Db $db) use ($call, $fromId, $toId, $userId): void {
            $ids = [$fromId, $toId];
            sort($ids);
            $class = [];
            foreach ($ids as $id) {
                $class[$id] = Work::lockActive($db, $id);
            }
            $user = Work::lockUser($db, $userId);
            if ((Enrollments::find($db, $fromId, $userId)['status'] ?? '') !== 'active') {
                throw ClassError::of('not_in_class');
            }
            if ($db->one("SELECT user_id FROM class_staff WHERE class_id = ? AND user_id = ? AND staff_role IN ('owner', 'coteacher')",
                [$toId, $class[$fromId]['owner_user_id']]) === null) {
                throw ClassError::of('owner_must_move');
            }
            self::sameSchool($call, $db, $class[$toId], $user);
            if (Enrollments::isFull($db, $class[$toId], $call->app->config)) {
                throw ClassError::of('class_full');
            }
            Enrollments::enter($db, $toId, $userId, $call->caller->userId);
            Work::audit($call, 'student.moved', $toId, 'user', $userId, ['from_class' => $fromId]);
            Work::audit($call, 'class.moved_out', $fromId, 'user', $userId);
        });
        return Response::json(['student' => self::row($call->app->db, $toId, $userId)]);
    }

    /** The pilot fence: a child of one school does not come into a class of another, by whichever way (JoinCalls asks the same). */
    private static function sameSchool(Call $call, Db $db, array $class, array $child): void
    {
        $owner = $db->one('SELECT id, role, approval, status, hd, email_domain FROM users WHERE id = ?', [$class['owner_user_id']]);
        (new Schools($db))->mayTake($call->app, $owner, $child) || throw ClassError::of('other_school');
    }

    /** Locks the class and the child, reads the enrollment as it is now, runs $work and answers with the child's row, or "not in your class" when $work set $notHere. */
    private static function act(Call $call, callable $work, bool &$notHere = false): Response
    {
        $classId = (int) $call->class['id'];
        $userId = (int) $call->student['id'];
        Work::run($call->app->db, function (Db $db) use ($classId, $userId, $work): void {
            $class = Work::lockActive($db, $classId);
            $user = Work::lockUser($db, $userId);
            $status = Enrollments::find($db, $classId, $userId)['status'] ?? throw ApiError::of('not_found');
            $work($db, $classId, $userId, $status, $class, $user);
        });
        if ($notHere) {
            throw ClassError::of('not_in_class');       // only now: thrown inside, it would undo the clearing up
        }
        return Response::json(['student' => self::row($call->app->db, $classId, $userId)]);
    }

    private static function row(Db $db, int $classId, int $userId): array
    {
        return self::rows($db, $classId, 'AND e.user_id = ?', [$userId])[0] ?? throw ApiError::of('not_found');
    }

    /**
     * The roster may stand on a projector (D60): no question grade, and of a child's own settings only how many there are, never
     * which. The settings calls for one child have the rest. The same row answers the calls above. A child who is not in the
     * class now shows no day, grade or number: that is not this teacher's to see.
     */
    private static function rows(Db $db, int $classId, string $where, array $values): array
    {
        $rows = $db->all("SELECT u.public_id, u.display_name, u.last_active_day, e.status, COALESCE(s.appearance_grade, c.appearance_grade) AS looks,
            (s.appearance_grade IS NOT NULL) + (s.q_grade_math IS NOT NULL) + (s.q_grade_ela IS NOT NULL) + (s.subject_mode IS NOT NULL) AS own, s.game_json, s.access_json," . '
            ' . Agreement::BLOCKED . " AS blocked, (SELECT COUNT(*) FROM student_skill_rules k WHERE k.class_id = e.class_id AND k.user_id = e.user_id) AS skills
            FROM enrollments e JOIN users u ON u.id = e.user_id JOIN class_settings c ON c.class_id = e.class_id
            LEFT JOIN student_settings s ON s.class_id = e.class_id AND s.user_id = e.user_id
            WHERE e.class_id = ? AND u.status <> 'deleted' $where ORDER BY u.display_name, u.id", [$classId, ...$values]);
        return array_map(function (array $r): array {
            $in = $r['status'] === 'active' && !$r['blocked'];          // before a parent's agreement: who it is, and nothing more (PLAT-80)
            $keys = fn (?string $json): int => count(array_filter((array) json_decode($json ?? '', true), fn ($v) => $v !== null));
            return ['id' => $r['public_id'], 'display_name' => $r['display_name'], 'status' => $r['status'],
                'last_active_day' => $in ? $r['last_active_day'] : null, 'appearance_grade' => $in ? $r['looks'] : null,
                'own_settings' => $in ? (int) $r['own'] + $r['skills'] + $keys($r['game_json']) + $keys($r['access_json']) : null];
        }, $rows);
    }
}

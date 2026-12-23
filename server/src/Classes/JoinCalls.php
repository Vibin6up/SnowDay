<?php
declare(strict_types=1);

namespace SnowDay\Classes;

use SnowDay\Auth\{Accounts, AuthError, Me, SignIn};
use SnowDay\Core\{ApiError, Call, Response};

/** What a player does about classes: enter a code (PLAT-33), and pick a grade once while there is no class (PLAT-32). */
final class JoinCalls
{
    public static function join(Call $call): Response
    {
        $limits = $call->app->limits;
        $me = $call->caller->userId;
        $who = $limits->user($me);
        $f = $call->fields();
        $code = Codes::tidy($f->text('code', 40));
        $sure = self::yes($call, $f, 'confirm_move');
        $child = self::yes($call, $f, 'i_am_student');
        $f->done();

        $isStudent = $call->caller->role === 'student';
        // A child who tapped "teacher" by mistake may turn back, as long as nobody approved the account.
        if (!$isStudent && !($child && $call->caller->approval === 'pending' && in_array($call->caller->role, ['teacher', 'parent'], true))) {
            throw ClassError::of('not_a_student');
        }

        // Counted before looking, taken back when the code exists: only wrong codes use up tries, and they are counted for the
        // account, so a class of 30 behind one address cannot lock itself out.
        $limits->hit('join', $who);
        $class = $code === null ? null : $call->app->db->one("SELECT id FROM classes WHERE join_code = ? AND status = 'active'", [$code]);
        if ($class === null) {
            throw ClassError::of('code_not_found');
        }
        $moving = false;
        try {
            if (!$isStudent) {
                self::becomeStudent($call, $code);
            } elseif ($sure && ($now = Enrollments::current($call->app->db, $me)) !== null && $now['id'] !== $class['id']) {
                $limits->hit('class_move', $who);           // three moves a day
                $moving = true;
            }
            $done = Work::run($call->app->db, fn () => self::enter($call, $code, $sure));
        } catch (ApiError $e) {
            if ($moving) {
                $limits->refund('class_move', $who);
            }
            if ($e->errorCode !== 'code_not_found') {
                $limits->refund('join', $who);
            }
            self::noteBlocked($call, (int) $class['id'], $e->errorCode);
            throw $e;
        }
        $limits->refund('join', $who);
        if ($moving && !$done['moved']) {
            $limits->refund('class_move', $who);
        }

        $reply = $done['reply'];
        $headers = [];
        if (!$isStudent) {
            // The old session was a grown-up's and has ended with the role.
            $in = SignIn::finish($call, ['id' => $me, 'role' => 'student']);
            $reply['me'] = json_decode($in->body, true)['me'];
            $headers = ['Set-Cookie' => $in->headers['Set-Cookie']];
        }
        return Response::json($reply, $reply['state'] === 'waiting' ? 202 : 200, $headers);
    }

    /**
     * One try, inside the transaction: every row of PLAT-33's table, then the change. With $look nothing is changed.
     * @return array{reply: array<string,mixed>, moved: bool}
     */
    private static function enter(Call $call, string $code, bool $sure, bool $look = false): array
    {
        $db = $call->app->db;
        $class = $db->one("SELECT * FROM classes WHERE join_code = ? AND status = 'active' FOR UPDATE", [$code]) ?? throw ClassError::of('code_not_found');
        $classId = (int) $class['id'];
        $user = Work::lockUser($db, $call->caller->userId);
        $me = (int) $user['id'];
        // The codes of a teacher who is paused or no longer approved let nobody in, and do not say why.
        $teacher = $db->one('SELECT role, approval, status FROM users WHERE id = ?', [$class['owner_user_id']]);
        if ($teacher['status'] !== 'active' || ($teacher['approval'] !== 'approved' && $teacher['role'] !== 'owner')) {
            throw ClassError::of('code_not_found');
        }
        if ($user['role'] !== 'student' && !$look) {
            throw ClassError::of('not_a_student');
        }
        $row = Enrollments::find($db, $classId, $me);
        $status = $row['status'] ?? '';
        if ($status === 'active') {
            return ['reply' => self::joined($call, $class), 'moved' => false];
        }
        if ($status === 'removed') {
            throw ClassError::of('removed');
        }
        if ($class['domain_lock'] === 'org' && !self::sameSchool($user['hd'], $class['org_hd'])) {
            throw ClassError::of('wrong_school');
        }
        $waiting = ['reply' => ['state' => 'waiting', 'class' => self::classOf($class)], 'moved' => false];
        if ($status === 'pending' && $class['join_mode'] !== 'open') {
            return $waiting;
        }
        if ($class['join_mode'] === 'locked') {
            throw ClassError::of('joining_locked');
        }
        if (Enrollments::isFull($db, $class)) {
            throw ClassError::of('class_full');
        }
        // Asked in "approve" mode as well: the teacher's yes will move the child later, without another question.
        $old = Enrollments::current($db, $me);
        if ($old !== null && !$sure) {
            throw ClassError::confirmMove($old['name'], $class['name']);
        }
        if ($look) {
            return $waiting;
        }
        Enrollments::forceClassLook($db, $classId, $me);
        if ($class['join_mode'] === 'approve') {
            Enrollments::request($db, $classId, $me);
            Work::audit($call, 'class.join_asked', $classId, 'user', $me);
            return $waiting;
        }
        $from = Enrollments::enter($db, $classId, $me, $me);
        Work::audit($call, 'class.joined', $classId, 'user', $me, $from === null ? [] : ['from_class' => $from]);
        if ($from !== null) {
            Work::audit($call, 'class.moved_out', $from, 'user', $me);
        }
        return ['reply' => self::joined($call, $class), 'moved' => $from !== null];
    }

    /** Checks everything first, so that a refused code leaves the account as it was. */
    private static function becomeStudent(Call $call, string $code): void
    {
        $db = $call->app->db;
        $me = $call->caller->userId;
        Work::run($db, fn () => self::enter($call, $code, false, look: true));
        // The pilot fence (INTERFACE.md) also stands here: this makes a new student account.
        if ($call->app->flags->get('student_signup') !== 'open' && $db->one("SELECT r.id FROM users u JOIN domain_rules r
            ON r.domain IN (u.email_domain, u.hd) WHERE u.id = ? AND r.outcome = 'student' LIMIT 1", [$me]) === null) {
            throw AuthError::of('domain_blocked');
        }
        if ($db->one('SELECT id FROM classes WHERE owner_user_id = ? LIMIT 1', [$me]) !== null
            || $db->one('SELECT class_id FROM class_staff WHERE user_id = ? LIMIT 1', [$me]) !== null) {
            throw ClassError::of('not_a_student');
        }
        (new Accounts($call->app, $call->request->ip))->becomeStudent($me, 'code', 1);
    }

    /**
     * Is the child's Google school the class's school? Districts often put students one name down (student.school.example), so
     * a name and one inside it count as the same: whoever runs school.example also hands out what stands before it.
     */
    public static function sameSchool(?string $child, ?string $class): bool
    {
        if ($child === null || $class === null || !str_contains($child, '.') || !str_contains($class, '.')) {
            return false;
        }
        return $child === $class || str_ends_with($child, ".$class") || str_ends_with($class, ".$child");
    }

    /** The class page tells the teacher how many were turned away. One line a day for each child. */
    private static function noteBlocked(Call $call, int $classId, string $why): void
    {
        if (!in_array($why, ['wrong_school', 'class_full'], true)) {
            return;
        }
        $me = $call->caller->userId;
        if ($call->app->db->one("SELECT id FROM audit_log WHERE target_type = 'user' AND target_id = ? AND created_at > ? AND class_id = ? AND action = ? LIMIT 1",
            [$me, gmdate('Y-m-d H:i:s', time() - 86400), $classId, "join.$why"]) === null) {
            Work::audit($call, "join.$why", $classId, 'user', $me);
        }
    }

    /** Never a grade: the child is told the class and nothing else (C2, D60). */
    private static function joined(Call $call, array $class): array
    {
        $flags = $call->app->flags->forClass($class['flags_json']);
        return ['state' => 'joined', 'class' => self::classOf($class),
            'config_rev' => (int) ($call->app->db->one('SELECT rev FROM class_settings WHERE class_id = ?', [$class['id']])['rev'] ?? 0),
            'needs_house' => $flags['neighborhoods'] !== 'off'];
    }

    private static function classOf(array $class): array
    {
        return ['id' => $class['public_id'], 'name' => $class['name'], 'room_number' => $class['room_number']];
    }

    /** The one grade question of a child with no class. Asked once, for good. */
    public static function pickGrade(Call $call): Response
    {
        $f = $call->fields();
        foreach (array_diff(array_keys($call->body), ['grade']) as $name) {
            $f->problem((string) $name, 'Your teacher can change this.');
        }
        $grade = $f->number('grade', 1, 5);
        $f->done();
        Work::run($call->app->db, function ($db) use ($call, $grade): void {
            $user = Work::lockUser($db, $call->caller->userId);
            if ($user['self_grade'] !== null || $user['grade_locked_at'] !== null || Enrollments::current($db, (int) $user['id']) !== null) {
                throw ClassError::of('grade_locked');
            }
            if ($user['needs_code']) {
                throw ClassError::of('needs_class_code');       // until then the server keeps who they are and nothing else (D10)
            }
            $db->run('UPDATE users SET self_grade = ?, grade_locked_at = ? WHERE id = ?', [$grade, Work::now(), $user['id']]);
        });
        return Me::get($call);
    }

    private static function yes(Call $call, \SnowDay\Core\Fields $f, string $name): bool
    {
        $v = $call->body[$name] ?? false;
        return is_bool($v) ? $v : $f->problem($name, 'This must be true or false.', false);
    }
}

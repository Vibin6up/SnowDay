<?php
declare(strict_types=1);

namespace SnowDay\Classes;

use SnowDay\Auth\{Accounts, AuthError, Identity, Me, Roster, SignIn};
use SnowDay\Core\{ApiError, Call, Response};

/** What a player does about classes: enter a code (PLAT-33), and pick a grade once while there is no class (PLAT-32). */
final class JoinCalls
{
    /**
     * "Join Pine Room?" (D94): the name of a code's class before the first join, and nothing else about it. A code that does not work
     * uses up one of the account's tries as in join(), and is counted for the network as in the call for the names.
     */
    public static function look(Call $call): Response
    {
        $limits = $call->app->limits;
        $who = $limits->user($call->caller->userId);
        $f = $call->fields();
        $typed = $f->text('code', 40);
        $child = self::yes($call, $f, 'i_am_student');
        $f->done();
        self::onlyPlayers($call, $child);
        $limits->hit('join', $who);
        try {
            $classId = Roster::lookUp($call, $typed);
        } catch (ApiError $e) {
            if ($e->errorCode !== 'code_not_found') {
                $limits->refund('join', $who);
            }
            throw $e;
        }
        $limits->refund('join', $who);
        return Response::json(['class' => ['name' => $call->app->db->one('SELECT name FROM classes WHERE id = ?', [$classId])['name']]]);
    }

    /** A child who tapped "teacher" by mistake may turn back, as long as nobody approved the account. */
    private static function onlyPlayers(Call $call, bool $turnsBack): void
    {
        $c = $call->caller;
        if ($c->role !== 'student' && !($turnsBack && $c->approval === 'pending' && in_array($c->role, ['teacher', 'parent'], true))) {
            throw ClassError::of('not_a_student');
        }
    }

    public static function join(Call $call): Response
    {
        $limits = $call->app->limits;
        $me = $call->caller->userId;
        $who = $limits->user($me);
        $f = $call->fields();
        $code = Codes::tidy($f->text('code', 40));
        $token = is_string($call->body['confirm_move'] ?? null) ? $call->body['confirm_move'] : '';     // anything else is no "yes": the question comes
        $child = self::yes($call, $f, 'i_am_student');
        $f->done();

        $isStudent = $call->caller->role === 'student';
        self::onlyPlayers($call, $child);

        // Counted before looking, taken back when the code exists: only wrong codes use up tries, and they are counted for the
        // account, so a class of 30 behind one address cannot lock itself out.
        $limits->hit('join', $who);
        $class = $code === null ? null : $call->app->db->one("SELECT id FROM classes WHERE join_code = ? AND status = 'active'", [$code]);
        if ($class === null) {
            throw ClassError::of('code_not_found');
        }
        try {
            if (!$isStudent) {
                self::becomeStudent($call, $code);
            }
            $reply = Work::run($call->app->db, fn () => self::enter($call, $code, $token));
            if (isset($reply['ask'])) {
                [$from, $to] = $reply['ask'];
                throw ClassError::confirmMove($from['name'], $to['name'], MoveToken::make($call->app->db, $me, (int) $from['id'], (int) $to['id']));
            }
        } catch (ApiError $e) {
            if ($e->errorCode !== 'code_not_found') {
                $limits->refund('join', $who);
            }
            self::noteBlocked($call, (int) $class['id'], $e->errorCode);
            throw $e;
        }
        $limits->refund('join', $who);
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
     * @return array<string,mixed> the reply, or {ask: [the old class, the new one]} when the child must say yes first
     */
    private static function enter(Call $call, string $code, string $token, bool $look = false): array
    {
        $db = $call->app->db;
        $class = $db->one("SELECT * FROM classes WHERE join_code = ? AND status = 'active' FOR UPDATE", [$code]) ?? throw ClassError::of('code_not_found');
        $classId = (int) $class['id'];
        $user = Work::lockUser($db, $call->caller->userId);
        $me = (int) $user['id'];
        if ($user['status'] === 'deleted') {
            throw ApiError::of('not_found');                // closed while we waited for the lock
        }
        // The codes of a teacher who is paused or no longer approved let nobody in, and do not say why.
        $teacher = $db->one('SELECT id, role, approval, status, hd, email_domain FROM users WHERE id = ?', [$class['owner_user_id']]);
        if ($teacher['status'] !== 'active' || ($teacher['approval'] !== 'approved' && $teacher['role'] !== 'owner')) {
            throw ClassError::of('code_not_found');
        }
        if ($user['role'] !== 'student' && !$look) {
            throw ClassError::of('not_a_student');
        }
        $row = Enrollments::find($db, $classId, $me);
        $status = $row['status'] ?? '';
        if ($status === 'active') {
            return self::joined($call, $class);
        }
        if ($status === 'removed') {
            throw ClassError::of('removed');
        }
        // Before anything is asked or stored: the school class is not even mentioned as something to leave.
        if (Enrollments::staysInSchool($db, $classId, $me)) {
            throw ClassError::of('family_code');
        }
        // The pilot fence, and the class's own lock. Staff and students of one school may have endings that do not look alike.
        $schools = new Schools($db);
        if (!$schools->mayTake($call->app, $teacher, $user)
            || ($class['domain_lock'] === 'org' && !self::sameSchool($user['hd'], $class['org_hd']) && !$schools->share($teacher, $user))) {
            throw ClassError::of('wrong_school');
        }
        $waiting = ['state' => 'waiting', 'class' => self::classOf($class)];
        // A class at home: the child waits for the parent's agreement, however the class takes others (PLAT-80). Only the request is stored.
        $lacks = Agreement::lacks($db, $classId, $me);
        $closed = Enrollments::isFamily($db, $classId) && !Agreement::isOpen($call->app);
        if ($status === 'pending' && ($class['join_mode'] !== 'open' || $lacks) && !$closed && $row['joined_at'] > Enrollments::requestsSince($call->app->config)) {
            return $waiting;
        }
        if ($class['join_mode'] === 'locked' || $closed) {                 // closed family classes take nobody, and then nothing is stored
            throw ClassError::of('joining_locked');
        }
        if (Enrollments::isFull($db, $class, $call->app->config)) {
            throw ClassError::of('class_full');
        }
        // Asked in "approve" mode as well: the teacher's yes will move the child later, without another question.
        $old = Enrollments::current($db, $me);
        if ($old !== null && !MoveToken::spend($db, $token, $me, (int) $old['id'], $classId)) {
            return ['ask' => [$old, $class]];
        }
        if ($look) {
            return $waiting;
        }
        if ($old !== null && $class['join_mode'] === 'open' && !$lacks) {
            // Three moves a day. Counted inside the transaction on purpose: the count stays only when the move does, and the
            // limit speaks last, so that it tells nothing about a code.
            $call->app->limits->hit('class_move', $call->app->limits->user($me));
        }
        Enrollments::forceClassLook($db, $classId, $me);
        if ($class['join_mode'] === 'approve' || $lacks) {
            Enrollments::request($db, $classId, $me);
            Work::audit($call, 'class.join_asked', $classId, 'user', $me);
            return $waiting;
        }
        $from = Enrollments::enter($db, $classId, $me, $me);
        Work::audit($call, 'class.joined', $classId, 'user', $me, $from === null ? [] : ['from_class' => $from]);
        if ($from !== null) {
            Work::audit($call, 'class.moved_out', $from, 'user', $me);
        }
        return self::joined($call, $class);
    }

    /** Checks everything first, so that a refused code leaves the account as it was. */
    private static function becomeStudent(Call $call, string $code): void
    {
        $db = $call->app->db;
        $me = $call->caller->userId;
        Work::run($db, fn () => self::enter($call, $code, '', look: true));
        $accounts = new Accounts($call->app, $call->request->ip);
        if (!self::mayBeStudent($call, $accounts)) {
            throw AuthError::of('domain_blocked');
        }
        if ($db->one('SELECT id FROM classes WHERE owner_user_id = ? LIMIT 1', [$me]) !== null
            || $db->one('SELECT class_id FROM class_staff WHERE user_id = ? LIMIT 1', [$me]) !== null) {
            throw ClassError::of('not_a_student');
        }
        $accounts->becomeStudent($me, 'code', 1);
    }

    /**
     * This makes a new student account, so the owner's rules decide as they do at sign-in: the first rule that fits the address
     * counts. In the pilot it must say "student" (the fence, INTERFACE.md); later "staff" and "blocked" still say no.
     */
    private static function mayBeStudent(Call $call, Accounts $accounts): bool
    {
        $u = $call->app->db->one('SELECT google_sub, email, email_hmac, email_domain, hd, display_name, name_source FROM users WHERE id = ?', [$call->caller->userId]);
        $says = $accounts->rule(Identity::fromArray(['sub' => $u['google_sub'], 'fp' => bin2hex((string) $u['email_hmac']), 'domain' => $u['email_domain'],
            'hd' => $u['hd'], 'name' => $u['display_name'], 'name_source' => $u['name_source']], (string) $u['email']));
        return $says === 'student' || ($says === null && $call->app->flags->get('student_signup') === 'open');
    }

    /**
     * Is the child's Google school the class's school? Districts often put students one name down (student.school.example), so
     * names inside the class's own count too: whoever runs school.example hands those out. Never the other way round, or
     * everybody in k12.in.us would be in every school below it.
     */
    public static function sameSchool(?string $child, ?string $class): bool
    {
        return $child !== null && $class !== null && str_contains($class, '.') && ($child === $class || str_ends_with($child, ".$class"));
    }

    /** The class page tells the teacher how many were turned away. One line a day for each child. */
    private static function noteBlocked(Call $call, int $classId, string $why): void
    {
        if (!in_array($why, ['wrong_school', 'class_full', 'family_code'], true)) {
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

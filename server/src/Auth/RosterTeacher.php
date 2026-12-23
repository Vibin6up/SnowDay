<?php
declare(strict_types=1);

namespace SnowDay\Auth;

use SnowDay\Classes\{ClassError, Codes, Enrollments, JoinCalls, Work};
use SnowDay\Core\{ApiError, App, Call, Db, Response};

/** Picture login, the teacher's side (PLAT-25, DASH-10, D50). App has checked that the caller may edit {cid}. */
final class RosterTeacher
{
    /** For the class page: is it on, who has pictures, who is locked. No pictures, so it may be on a projector. */
    public static function status(Call $call): Response
    {
        $db = $call->app->db;
        $id = (int) $call->class['id'];
        $class = $db->one('SELECT login_mode, flags_json FROM classes WHERE id = ?', [$id]);
        return Response::json(['picture_login' => Roster::isOn($call->app, $class), 'allowed' => Roster::isAllowed($call->app, $class['flags_json']),
            'students' => array_map(fn (array $r): array => ['id' => $r['public_id'], 'locked' => (int) $r['failed_count'] >= Roster::TRIES], self::rows($db, $id))]);
    }

    /** A list of names becomes children with pictures: all of them, or none. With "dry_run" nothing is made. */
    public static function paste(Call $call): Response
    {
        $f = $call->fields();
        foreach (array_diff(array_keys($call->body), ['names', 'dry_run', 'students']) as $other) {
            $f->problem((string) $other, 'This cannot be changed here.');
        }
        $text = $call->body['names'] ?? null;           // not text(): that trims, and the line numbers would be off
        if (!is_string($text) || trim($text) === '') {
            $f->problem('names', 'Paste one name on each line.');
        } elseif (preg_match_all('/\r\n|\r|\n/', trim($text)) >= RosterNames::MAX_LINES) {
            $f->problem('names', 'Paste ' . RosterNames::MAX_LINES . ' lines at most.');
        }
        $dry = $call->body['dry_run'] ?? false;
        is_bool($dry) || $f->problem('dry_run', 'This must be true or false.');
        $seen = $f->number('students', 0, 255, $dry !== true);
        $f->done();

        $reply = Work::run($call->app->db, function (Db $db) use ($call, $text, $dry, $seen): array {
            $class = self::lockOn($call, $db);
            $id = (int) $class['id'];
            $owner = $db->one('SELECT role, status, hd FROM users WHERE id = ?', [$class['owner_user_id']]);
            self::checkSchool($call, $db, $owner);
            $here = array_column($db->all("SELECT u.display_name FROM enrollments e JOIN users u ON u.id = e.user_id WHERE e.class_id = ? AND e.status = 'active'", [$id]), 'display_name');
            $rows = RosterNames::read($text, $here);
            $free = max(0, min((int) $class['max_students'], Enrollments::seatCap($call->app->config)) - count($here));
            if ($dry) {
                return ['dry_run' => true, 'students' => count($here), 'seats_left' => $free, 'fits' => count($rows) <= $free, 'names' => $rows];
            }
            // The second press of the button, or a list pasted twice: the class is not what the teacher saw in the preview.
            if ($seen !== count($here)) {
                throw RosterError::of('roster_changed');
            }
            $wrong = array_filter($rows, fn (array $r): bool => $r['problem'] !== null);
            if ($wrong) {
                throw ApiError::of('invalid', null, array_combine(array_map(fn (array $r): string => "line_$r[line]", $wrong), array_column($wrong, 'problem')));
            }
            if (count($rows) > $free) {
                throw ClassError::of('class_full');
            }
            $made = array_map(fn (array $r): array => self::create($call, $db, $id, $r['display_name'], $owner['hd']), $rows);
            Work::audit($call, 'roster.pasted', $id, 'class', $id, ['made' => count($made)]);
            return ['students' => $made, 'seats_left' => $free - count($made)];
        });
        return Response::json($reply, $dry ? 200 : 201);
    }

    /** What the print sheet needs. The one call that shows the pictures of a whole class, to staff who may edit it. */
    public static function cards(Call $call): Response
    {
        return Response::json(Work::run($call->app->db, function (Db $db) use ($call): array {
            $class = self::lockOn($call, $db);
            return ['code' => Codes::show($class['join_code']), 'cards' => array_map(fn (array $r): array => self::card($call->app, $r), self::rows($db, (int) $class['id']))];
        }));
    }

    /** New pictures. The old ones, the lock and every session of the child end in the same moment. */
    public static function reset(Call $call): Response
    {
        return Response::json(Work::run($call->app->db, function (Db $db) use ($call): array {
            $class = self::lockOn($call, $db);
            $userId = self::lockChild($call, $db, (int) $class['id']);
            $now = Pictures::open($db->one('SELECT pin_pictures FROM roster_credentials WHERE user_id = ?', [$userId])['pin_pictures'], $userId, $call->app->config);
            do {
                $new = Pictures::pick();
            } while ($now !== null && Pictures::same($new, $now));      // "new" must not mean the same three by chance
            $db->run('UPDATE roster_credentials SET pin_pictures = ?, failed_count = 0, locked_until = NULL, rotated_at = ? WHERE user_id = ?',
                [Pictures::seal($new, $userId, $call->app->config), Work::now(), $userId]);
            SignIn::sessions($call)->revokeAll($userId);
            Work::audit($call, 'roster.reset', (int) $class['id'], 'user', $userId);
            return ['code' => Codes::show($class['join_code']), 'card' => self::card($call->app, self::rows($db, (int) $class['id'], $userId)[0])];
        }));
    }

    /** Out of the class, as with /remove, and signed out as well. Works with picture login switched off too. */
    public static function remove(Call $call): Response
    {
        Work::run($call->app->db, function (Db $db) use ($call): void {
            $id = (int) Work::lockActive($db, (int) $call->class['id'])['id'];
            $userId = self::lockChild($call, $db, $id);
            Enrollments::end($db, $id, $userId, 'removed', 'teacher_removed', $call->caller->userId);
            SignIn::sessions($call)->revokeAll($userId);
            Work::audit($call, 'student.removed', $id, 'user', $userId);
        });
        return Response::none();
    }

    // ---------- shared ----------

    private static function lockOn(Call $call, Db $db): array
    {
        $class = Work::lockActive($db, (int) $call->class['id']);
        return Roster::isOn($call->app, $class) ? $class : throw RosterError::of('picture_login_off');
    }

    /** The child of the address, locked: in this class now, and with pictures. */
    private static function lockChild(Call $call, Db $db, int $classId): int
    {
        $user = Work::lockUser($db, (int) $call->student['id']);
        if ((Enrollments::find($db, $classId, (int) $user['id'])['status'] ?? '') !== 'active') {
            throw ClassError::of('not_in_class');
        }
        if ($user['auth_type'] !== 'roster' || $db->one('SELECT user_id FROM roster_credentials WHERE user_id = ?', [$user['id']]) === null) {
            throw RosterError::of('not_picture_child');
        }
        return (int) $user['id'];
    }

    /**
     * The pilot fence (INTERFACE.md): while it is closed, new student accounts are for schools the owner let in. A child on a
     * list has no address of their own, so the school is that of the class's owner. The site's owner needs no rule.
     */
    private static function checkSchool(Call $call, Db $db, array $owner): void
    {
        if ($call->app->flags->get('student_signup') === 'open' || $owner['role'] === 'owner') {
            return;
        }
        foreach ($db->all("SELECT domain FROM domain_rules WHERE outcome = 'student'") as $rule) {
            if (JoinCalls::sameSchool($rule['domain'], $owner['hd'])) {      // the school's own name, or its students' (student.school.example)
                return;
            }
        }
        throw RosterError::of('school_not_open');
    }

    /** Stored about the child: the short name, the school's domain (for the school lock), the class and the encrypted pictures. */
    private static function create(Call $call, Db $db, int $classId, string $name, ?string $school): array
    {
        $public = Accounts::publicId();
        $now = Work::now();
        $db->run("INSERT INTO users (public_id, auth_type, role, role_source, hd, display_name, name_source, created_at) VALUES (?, 'roster', 'student', 'roster', ?, ?, 'teacher', ?)",
            [$public, $school, $name, $now]);
        $userId = (int) $db->pdo()->lastInsertId();
        $db->run('INSERT INTO roster_credentials (user_id, pin_pictures, rotated_at) VALUES (?, ?, ?)',
            [$userId, Pictures::seal(Pictures::pick(), $userId, $call->app->config), $now]);
        Enrollments::enter($db, $classId, $userId, $call->caller->userId);
        Work::audit($call, 'user.created', $classId, 'user', $userId, ['role' => 'student', 'source' => 'roster']);
        return ['id' => $public, 'display_name' => $name];
    }

    private static function card(App $app, array $r): array
    {
        return ['id' => $r['public_id'], 'display_name' => $r['display_name'], 'pictures' => Pictures::open($r['pin_pictures'], (int) $r['user_id'], $app->config),
            'locked' => (int) $r['failed_count'] >= Roster::TRIES];
    }

    /** login_cards_for_class of tests/migrations/queries.txt: only children who are in the class now. */
    private static function rows(Db $db, int $classId, ?int $userId = null): array
    {
        return $db->all("SELECT r.user_id, u.public_id, u.display_name, r.pin_pictures, r.failed_count FROM enrollments e
            JOIN roster_credentials r ON r.user_id = e.user_id JOIN users u ON u.id = e.user_id
            WHERE e.class_id = ? AND e.status = 'active' AND u.status = 'active' AND u.auth_type = 'roster'" . ($userId === null ? '' : ' AND u.id = ?') . '
            ORDER BY u.display_name, u.id', $userId === null ? [$classId] : [$classId, $userId]);
    }
}

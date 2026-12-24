<?php
declare(strict_types=1);

namespace SnowDay\Classes;

use SnowDay\Auth\{Roster, RosterWatch, SignIn};
use SnowDay\Bin\{ClassData, Deletions, NoteError};
use SnowDay\Core\{ApiError, Call, Db, Response};

/** A teacher's classes (PLAT-41, PLAT-63). App has checked already that the caller is on the staff of {cid}. */
final class ClassCalls
{
    private const SEATS = 40;                // of a new class
    private const RESTORE_DAYS = 30;

    /** What PATCH and POST take besides name, grade, room_number and tz: column => [least, most] or the words allowed. */
    private const SIMPLE = [
        'join_mode' => ['open', 'approve', 'locked'],
        'domain_lock' => ['org', 'any'],
        'login_mode' => ['google', 'roster', 'both'],
        'max_students' => [1, 255],          // and never past the owner's limit, see read()
        'student_session_days' => [0, 30],
        'lots_per_neighborhood' => [1, 30],
        'presence_cap' => [1, 30],
        'move_cooldown_min' => [0, 1440],
    ];
    private const YES_NO = ['allow_guest', 'keep_next_year'];

    /** A waiting adult may ask too: no classes, and may_create says that the button stays grey (C1). */
    public static function list(Call $call): Response
    {
        $me = $call->caller->userId;
        $approved = $call->caller->isApproved();
        // D115: a parent looks and tries, until the owner has opened classes at home for this very parent (D108).
        $may = $approved && ($call->caller->role !== 'parent' || self::homeIsOpen($call->app->db, $me));
        $rows = !$approved ? [] : $call->app->db->all(self::select($call) . " WHERE s.user_id = ? AND c.status <> 'deleted' ORDER BY c.status, c.name, c.id", [$me]);
        return Response::json(['classes' => array_map(fn (array $c): array => self::show($call, $c), $rows), 'may_create' => $may,
            'limit' => (int) $call->app->db->one('SELECT class_limit FROM users WHERE id = ?', [$me])['class_limit'],
            'used' => self::used($call->app->db, $me)]);
    }

    public static function create(Call $call): Response
    {
        $in = self::read($call, true);
        $db = $call->app->db;
        $me = $call->caller->userId;
        $id = Work::run($db, function (Db $db) use ($call, $in, $me): int {
            // This teacher's row is the lock: a second "create" waits here and then counts the first one's class.
            $teacher = Work::lockUser($db, $me);
            // Asked again under the lock: the approval may have been taken back a moment ago.
            if ($teacher['status'] !== 'active' || ($teacher['role'] !== 'owner' && $teacher['approval'] !== 'approved')) {
                throw ApiError::of('forbidden');
            }
            if ($teacher['role'] === 'parent' && !self::homeIsOpen($db, $me)) {
                throw ClassError::of('home_not_open');
            }
            if (self::used($db, $me) >= (int) $teacher['class_limit']) {
                throw ClassError::of('class_limit_reached');
            }
            // A parent's group mixes schools (PLAT-30); a teacher's class is locked to the teacher's school until they open it.
            $lock = $in['domain_lock'] ?? ($teacher['hd'] === null || $teacher['role'] === 'parent' ? 'any' : 'org');
            if ($lock === 'org' && $teacher['hd'] === null) {
                throw self::noSchool();
            }
            $tz = $in['tz'] ?? $call->app->config->get('default_tz') ?? 'UTC';
            $today = new \DateTimeImmutable('now', new \DateTimeZone($tz));
            $now = Work::now();
            $pictures = $in['pin_length'] ?? null;          // has a table of its own
            unset($in['pin_length']);
            $row = $in + ['owner_user_id' => $me, 'join_mode' => 'open', 'max_students' => min(self::SEATS, Enrollments::seatCap($call->app->config)),
                'lots_per_neighborhood' => $call->app->flags->get('default_lots'), 'presence_cap' => $call->app->flags->get('default_presence_cap'),
                'school_year' => (int) $today->format('Y') - ((int) $today->format('n') < 7 ? 1 : 0), 'created_at' => $now, 'updated_at' => $now];
            $row = ['domain_lock' => $lock, 'org_hd' => $teacher['hd'], 'tz' => $tz] + $row;
            $id = self::withNewCode(function (string $code) use ($db, $row): int {
                $row += ['join_code' => $code, 'public_id' => \SnowDay\Auth\Accounts::publicId()];
                $db->run('INSERT INTO classes (' . implode(', ', array_keys($row)) . ') VALUES (' . implode(', ', array_fill(0, count($row), '?')) . ')', array_values($row));
                return (int) $db->pdo()->lastInsertId();
            });
            $db->run("INSERT INTO class_staff (class_id, user_id, staff_role, added_by, added_at) VALUES (?, ?, 'owner', ?, ?)", [$id, $me, $me, $now]);
            $db->run("INSERT INTO class_settings (class_id, appearance_grade, q_grade_math, q_grade_ela, game_json, updated_by, updated_at)
                VALUES (?, ?, ?, ?, '{}', ?, ?)", [$id, $in['grade'], $in['grade'], $in['grade'], $me, $now]);
            $pictures === null || self::setPictures($db, $id, $pictures);
            $teacher['role'] === 'parent' && $db->run('INSERT INTO family_classes (class_id, made_at) VALUES (?, ?)', [$id, $now]);
            Work::audit($call, 'class.created', $id, 'class', $id);
            return $id;
        });
        return Response::json(self::one($call, $id), 201);
    }

    public static function get(Call $call): Response
    {
        $id = (int) $call->class['id'];
        $blocked = array_column($call->app->db->all("SELECT action, COUNT(DISTINCT target_id) AS n FROM audit_log
            WHERE class_id = ? AND created_at > ? AND action IN ('join.wrong_school', 'join.class_full', 'join.family_code') GROUP BY action",
            [$id, gmdate('Y-m-d H:i:s', time() - 30 * 86400)]), 'n', 'action');
        return Response::json(self::one($call, $id) + ['turned_away' => [
            'wrong_school' => (int) ($blocked['join.wrong_school'] ?? 0), 'class_full' => (int) ($blocked['join.class_full'] ?? 0),
            'in_school_class' => (int) ($blocked['join.family_code'] ?? 0)]]);
    }

    public static function change(Call $call): Response
    {
        $in = self::read($call, false);
        $id = (int) $call->class['id'];
        Work::run($call->app->db, function (Db $db) use ($call, $in, $id): void {
            $class = Work::lockActive($db, $id);
            if (($in['domain_lock'] ?? '') === 'org' && $class['org_hd'] === null) {
                $in['org_hd'] = $db->one('SELECT hd FROM users WHERE id = ?', [$class['owner_user_id']])['hd'] ?? throw self::noSchool();
            }
            $class['pin_length'] = Roster::length($db, $id);
            $changed = array_filter($in, fn ($v, $k) => $class[$k] !== $v, ARRAY_FILTER_USE_BOTH);
            if (!$changed) {
                return;
            }
            if (isset($changed['pin_length'])) {
                self::setPictures($db, $id, $changed['pin_length']);        // for new cards: those that exist go on working
            }
            $columns = array_diff_key($changed, ['pin_length' => 0]);
            $db->run('UPDATE classes SET ' . implode('', array_map(fn ($k) => "$k = ?, ", array_keys($columns))) . 'updated_at = ? WHERE id = ?',
                [...array_values($columns), Work::now(), $id]);
            if (isset($changed['grade'])) {
                // The class's defaults follow, but not one the teacher has set apart (math questions of another grade). Children's
                // own settings stay as they are.
                foreach (['appearance_grade', 'q_grade_math', 'q_grade_ela'] as $which) {
                    $db->run("UPDATE class_settings SET $which = ? WHERE class_id = ? AND $which = ?", [$changed['grade'], $id, $class['grade']]);
                }
                $db->run('UPDATE class_settings SET rev = rev + 1, updated_by = ?, updated_at = ? WHERE class_id = ?', [$call->caller->userId, Work::now(), $id]);
            }
            Work::audit($call, 'class.changed', $id, 'class', $id, ['fields' => array_keys($changed)]);
        });
        return Response::json(self::one($call, $id));
    }

    /** The old code stops at once; children who are in stay in. */
    public static function newCode(Call $call): Response
    {
        $id = (int) $call->class['id'];
        $code = Work::run($call->app->db, function (Db $db) use ($call, $id): string {
            Work::lockActive($db, $id);
            Work::audit($call, 'class.new_code', $id, 'class', $id);
            return self::giveCode($db, $id);
        });
        return Response::json(['code' => Codes::show($code)]);
    }

    /** The normal end of a class: the code stops, the children leave with the grades they had. For 30 days it can come back. */
    public static function archive(Call $call): Response
    {
        $id = (int) $call->class['id'];
        Work::run($call->app->db, function (Db $db) use ($call, $id): void {
            $class = Work::lockActive($db, $id);
            $members = fn (): array => array_column($db->all("SELECT user_id FROM enrollments WHERE class_id = ? AND status = 'active' ORDER BY user_id", [$id]), 'user_id');
            foreach ($members() as $userId) {
                Work::lockUser($db, $userId);
            }
            $now = Work::now();
            $out = $members();
            foreach ($out as $userId) {                    // read again: one may have moved away while we waited for the locks
                Enrollments::end($db, $id, $userId, 'left', 'class_archived', $call->caller->userId, $now);
                SignIn::sessions($call)->revokeAll((int) $userId);
            }
            // Requests stay as they are: nobody can answer one while the class is archived.
            $db->run("UPDATE classes SET status = 'archived', join_code = NULL, archived_at = ?, purge_after = ?, updated_at = ? WHERE id = ?",
                [$now, self::day($class['tz'], self::RESTORE_DAYS), $now, $id]);
            Work::audit($call, 'class.archived', $id, 'class', $id, ['sent_out' => $out]);      // restore() reads it
        });
        return Response::json(self::one($call, $id));
    }

    /** Back with a new code, and with the children this archiving sent out, except those who joined another class since. */
    public static function restore(Call $call): Response
    {
        $id = (int) $call->class['id'];
        Work::run($call->app->db, function (Db $db) use ($call, $id): void {
            $class = Work::lockClass($db, $id);
            if ($class === null || $class['status'] === 'deleted') {
                throw ApiError::of('not_found');
            }
            if ($class['status'] === 'active') {
                return;
            }
            if ($class['purge_after'] !== null && $class['purge_after'] < self::day($class['tz'])) {
                throw ClassError::of('restore_window_passed');
            }
            $owner = Work::lockUser($db, (int) $class['owner_user_id']);
            if (self::used($db, (int) $owner['id']) >= (int) $owner['class_limit']) {
                throw ClassError::of('class_limit_reached');
            }
            $db->run("UPDATE classes SET status = 'active', archived_at = NULL, purge_after = NULL, updated_at = ? WHERE id = ?", [Work::now(), $id]);
            self::giveCode($db, $id);
            // Whom THIS archiving sent out is in its line of the log. A date would not do: two archivings can share a second.
            $event = $db->one("SELECT details FROM audit_log WHERE class_id = ? AND action = 'class.archived' ORDER BY id DESC LIMIT 1", [$id]);
            $out = json_decode($event['details'] ?? '', true)['sent_out'] ?? [];
            foreach ($db->all("SELECT user_id, joined_at FROM enrollments WHERE class_id = ? AND status = 'left' AND end_reason = 'class_archived' ORDER BY user_id", [$id]) as $row) {
                if (!in_array($row['user_id'], $out, true)) {
                    continue;
                }
                $user = Work::lockUser($db, $row['user_id']);
                if ($user['status'] !== 'deleted' && $user['role'] === 'student' && Enrollments::current($db, $row['user_id']) === null) {
                    if (Agreement::lacks($db, $id, (int) $row['user_id'])) {
                        // A family class: the parent agrees first. While those are closed nobody could, and nothing is stored.
                        Agreement::isOpen($call->app) && Enrollments::request($db, $id, (int) $row['user_id']);
                        continue;
                    }
                    Enrollments::enter($db, $id, $row['user_id'], $call->caller->userId);
                    $db->run('UPDATE enrollments SET joined_at = ? WHERE class_id = ? AND user_id = ?', [$row['joined_at'], $id, $row['user_id']]);
                }
            }
            Work::audit($call, 'class.restored', $id, 'class', $id);
        });
        return Response::json(self::one($call, $id));
    }

    /** For good, without waiting for the 30 days. The name must be typed, and the class must be archived. */
    public static function delete(Call $call): Response
    {
        $f = $call->fields();
        $typed = $f->text('confirm', 40);
        $f->done();
        $db = $call->app->db;
        $id = (int) $call->class['id'];
        Work::run($db, function (Db $db) use ($call, $id, $typed): void {
            $class = Work::lockClass($db, $id);
            if ($class === null || $class['status'] === 'deleted') {
                throw ApiError::of('not_found');
            }
            if ($class['status'] === 'active') {
                throw ClassError::of('archive_first');
            }
            if ($typed !== $class['name']) {
                throw ApiError::of('invalid', null, ['confirm' => 'Type the name of the class exactly.']);
            }
            $db->run("UPDATE classes SET status = 'deleted', purge_after = ?, updated_at = ? WHERE id = ?", [self::day($class['tz']), Work::now(), $id]);
            Work::audit($call, 'class.deleted', $id, 'class', $id);
            // Without staff the class is gone for every call at once, also while its answers are still being removed.
            $db->run('DELETE FROM class_staff WHERE class_id = ?', [$id]);
        });
        try {
            // The one way to delete children's data, shared with bin/delete_class.php: also out of the record of changes, and with the note
            // that lets a restored backup be cleaned again.
            require_once __DIR__ . '/../../bin/data/load.php';
            Deletions::$folder = $call->app->config->dir;
            $finished = !$db->isNewerThanCode() && ClassData::purge($db, $id, 10, time(), $call->caller->role);
        } catch (NoteError $e) {
            error_log('Snow Day: ' . $e->getMessage());          // a path, no name. The nightly job tries again and says so
            $finished = false;
        } catch (\PDOException $e) {
            // It is marked, so the nightly job finishes it. The teacher's part is done.
            $finished = Db::isUnavailable($e) ? false : throw $e;
        }
        return Response::json(['deleted' => true, 'finished' => $finished], 202);
    }

    // ---------- shared ----------

    private static function select(Call $call): string
    {
        $since = Enrollments::requestsSince($call->app->config);         // our own clock, never something that was sent
        return "SELECT c.*, s.staff_role AS my_role,
        (SELECT COUNT(*) FROM enrollments e WHERE e.class_id = c.id AND e.status = 'active') AS students,
        (SELECT COUNT(*) FROM enrollments w WHERE w.class_id = c.id AND w.status = 'pending' AND w.joined_at > '$since') AS waiting
        FROM class_staff s JOIN classes c ON c.id = s.class_id";
    }

    private static function one(Call $call, int $id): array
    {
        return self::show($call, $call->app->db->one(self::select($call) . ' WHERE s.user_id = ? AND c.id = ?', [$call->caller->userId, $id]) ?? throw ApiError::of('not_found'));
    }

    private static function show(Call $call, array $c): array
    {
        $out = ['id' => $c['public_id'], 'name' => $c['name'], 'grade' => $c['grade'], 'room_number' => $c['room_number'], 'status' => $c['status'],
            'my_role' => $c['my_role'], 'code' => Codes::show($c['join_code']), 'students' => $c['students'], 'waiting' => $c['waiting'], 'school' => $c['org_hd']];
        foreach (array_keys(self::SIMPLE) as $name) {
            $out[$name] = $c[$name];
        }
        $out['max_students_cap'] = Enrollments::seatCap($call->app->config);
        $out['max_students'] = min($c['max_students'], $out['max_students_cap']);
        foreach (self::YES_NO as $name) {
            $out[$name] = (bool) $c[$name];
        }
        return $out + RosterWatch::counts($call->app, (int) $c['id']) + ['tz' => $c['tz'], 'school_year' => $c['school_year'], 'created_at' => Work::ms($c['created_at']),
            'archived_at' => Work::ms($c['archived_at']), 'restore_until' => $c['status'] === 'archived' ? $c['purge_after'] : null];
    }

    /** @return array<string,int|string|null> column => value, only what was sent */
    private static function read(Call $call, bool $new): array
    {
        $f = $call->fields();
        $sent = $call->body;
        $out = [];
        foreach (array_diff(array_keys($sent), ['name', 'grade', 'room_number', 'tz', 'pin_length'], array_keys(self::SIMPLE), self::YES_NO) as $name) {
            $f->problem((string) $name, 'This cannot be changed here.');
        }
        if ($new || array_key_exists('name', $sent)) {
            $out['name'] = self::className($f->text('name', 40)) ?? $f->problem('name', "Use letters, numbers, spaces and . ' - & only, and no rude words.", '');
        }
        if ($new || array_key_exists('grade', $sent)) {
            $out['grade'] = $f->number('grade', 1, 5);
        }
        if (array_key_exists('room_number', $sent)) {
            $room = is_int($sent['room_number']) ? (string) $sent['room_number'] : $sent['room_number'];
            $room = is_string($room) ? trim($room) : $room;
            // It stands on the lodge as "Room 12 Lodge" (D24). null or "" takes it away.
            $out['room_number'] = $room === null || $room === '' ? null : (is_string($room) && preg_match('/^[A-Za-z0-9](?:[A-Za-z0-9 -]{0,6}[A-Za-z0-9])?$/D', $room)
                && self::className($room) !== null ? $room : $f->problem('room_number', 'Use up to 8 letters and numbers, such as 12 or B-204, and no rude words.'));
        }
        if (array_key_exists('tz', $sent)) {
            $out['tz'] = ZoneNames::tidy($sent['tz']) ?? $f->problem('tz', 'Pick a time zone from the list.');
        }
        foreach (['max_students' => [1, Enrollments::seatCap($call->app->config)]] + self::SIMPLE as $name => $allowed) {
            if (array_key_exists($name, $sent)) {
                $out[$name] = is_int($allowed[0]) ? $f->number($name, $allowed[0], $allowed[1]) : $f->choice($name, $allowed);
            }
        }
        if (array_key_exists('pin_length', $sent)) {
            $out['pin_length'] = $f->number('pin_length', 3, 4);
        }
        foreach (self::YES_NO as $name) {
            if (array_key_exists($name, $sent)) {
                $out[$name] = is_bool($sent[$name]) ? (int) $sent[$name] : $f->problem($name, 'This must be true or false.');
            }
        }
        $f->done();
        return $out;
    }

    /** Class names and room numbers, which children see: tidied, or null when they may not be used. SeenText has the filter. */
    public static function className(string $text): ?string
    {
        return SeenText::clean($text);
    }

    /** Has the owner opened classes at home for this parent, on their row under "People"? */
    public static function homeIsOpen(Db $db, int $userId): bool
    {
        return $db->one('SELECT user_id FROM home_openings WHERE user_id = ?', [$userId]) !== null;
    }

    private static function used(Db $db, int $userId): int
    {
        return (int) $db->one("SELECT COUNT(*) AS n FROM classes WHERE owner_user_id = ? AND status = 'active'", [$userId])['n'];
    }

    private static function setPictures(Db $db, int $id, int $length): void
    {
        $db->run('INSERT INTO class_pictures (class_id, pin_length, updated_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE pin_length = ?, updated_at = ?',
            [$id, $length, Work::now(), $length, Work::now()]);
    }

    private static function giveCode(Db $db, int $id): string
    {
        return self::withNewCode(function (string $code) use ($db, $id): string {
            $db->run('UPDATE classes SET join_code = ?, code_rotated_at = ?, updated_at = ? WHERE id = ?', [$code, Work::now(), Work::now(), $id]);
            return $code;
        });
    }

    /** Runs $use with a fresh code, again with another one when that code is taken. */
    private static function withNewCode(callable $use): mixed
    {
        for ($try = 1; ; $try++) {
            try {
                return $use(Codes::make());
            } catch (\PDOException $e) {
                if (($e->errorInfo[1] ?? 0) !== 1062 || $try === 5) {
                    throw $e;
                }
            }
        }
    }

    private static function noSchool(): ApiError
    {
        return ApiError::of('invalid', null, ['domain_lock' => 'Your Google account belongs to no school, so the class cannot be locked to one.']);
    }

    /** The class's own day, $plus days from now. */
    private static function day(string $tz, int $plus = 0): string
    {
        return (new \DateTimeImmutable('now', new \DateTimeZone($tz)))->modify("+$plus days")->format('Y-m-d');
    }
}

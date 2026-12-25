<?php
declare(strict_types=1);

namespace SnowDay\Classes;

use SnowDay\Auth\{Badges, GoogleLink};
use SnowDay\Core\Db;

/** Who is in which class. Every method runs inside Work::run() with the class and the child locked. */
final class Enrollments
{
    public static function find(Db $db, int $classId, int $userId): ?array
    {
        return $db->one('SELECT status, joined_at, ended_at, end_reason FROM enrollments WHERE class_id = ? AND user_id = ?', [$classId, $userId]);
    }

    /** A request the teacher did not answer in time (config "join_request_days", 14 when it is not set) counts as never made. */
    public static function requestsSince(\SnowDay\Core\PrivateConfig $config): string
    {
        $days = $config->get('join_request_days');
        return gmdate('Y-m-d H:i:s', time() - (is_int($days) && $days > 0 ? $days : 14) * 86400);
    }

    /** The class this child is in now, or null. A pending request does not count. */
    public static function current(Db $db, int $userId): ?array
    {
        return $db->one('SELECT c.id, c.name FROM enrollments e JOIN classes c ON c.id = e.class_id WHERE e.live_user = ?', [$userId]);
    }

    /**
     * A class that a parent made. Written down when the class is made (family_classes) and never asked from the owner's role, so that no
     * change of an account can turn the children of a school class into those of a family, or the reverse.
     */
    public static function isFamily(Db $db, int $classId): bool
    {
        return $db->one('SELECT class_id FROM family_classes WHERE class_id = ?', [$classId]) !== null;
    }

    /**
     * Is this child in a school class now, and $classId a family class? Then the child stays where they are (D115): a parent's code must
     * not take a child away from their teacher. The other way round is an ordinary move.
     */
    public static function staysInSchool(Db $db, int $classId, int $userId): bool
    {
        $now = self::isFamily($db, $classId) ? self::current($db, $userId) : null;
        return $now !== null && !self::isFamily($db, (int) $now['id']);
    }

    /** The owner's limit for every class: "max_class_size" in the private config, 60 when it is not set (PLAT-33). */
    public static function seatCap(\SnowDay\Core\PrivateConfig $config): int
    {
        $cap = $config->get('max_class_size');
        return is_int($cap) && $cap >= 1 && $cap <= 255 ? $cap : 60;
    }

    /** The teacher's limit for this class counts, but never past the owner's, also when the owner lowered theirs later. */
    public static function isFull(Db $db, array $class, \SnowDay\Core\PrivateConfig $config): bool
    {
        return (int) $db->one("SELECT COUNT(*) AS n FROM enrollments WHERE class_id = ? AND status = 'active'", [$class['id']])['n'] >= min((int) $class['max_students'], self::seatCap($config));
    }

    /**
     * Put the child in this class, out of any other (D11). Gives back the id of the class they left, or null.
     * $by: the account that did it. All checks are the caller's, but two, which no way into a class may forget: nobody goes from a school
     * class into a family class (D115), and a family class takes nobody without that parent's agreement (PLAT-80, Agreement).
     */
    public static function enter(Db $db, int $classId, int $userId, int $by): ?int
    {
        $old = self::current($db, $userId);
        if ($old !== null && (int) $old['id'] === $classId) {
            return null;
        }
        if (self::staysInSchool($db, $classId, $userId)) {
            throw ClassError::of('in_school_class');
        }
        if (Agreement::lacks($db, $classId, $userId)) {
            throw AgreementError::of('agreement_needed');
        }
        if ($old !== null) {
            self::end($db, (int) $old['id'], $userId, 'left', 'moved', $by);        // first: only one active row may exist
        }
        self::cancelRequests($db, $userId, $classId);
        $now = Work::now();
        $db->run("INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES (?, ?, 'active', ?)
            ON DUPLICATE KEY UPDATE status = 'active', joined_at = ?, ended_at = NULL, ended_by = NULL, end_reason = NULL", [$classId, $userId, $now, $now]);
        // From here on the grade is the teacher's (C1, D60), also after the child has left the class.
        $db->run('UPDATE users SET needs_code = 0, grade_locked_at = COALESCE(grade_locked_at, ?) WHERE id = ?', [$now, $userId]);
        // Coin grants lock this row, so it must be there.
        $db->run('INSERT INTO wallets (user_id, updated_at) VALUES (?, ?) ON DUPLICATE KEY UPDATE user_id = user_id', [$userId, $now]);
        Agreement::entered($db, $classId, $userId);
        Badges::give($db, $classId, $userId);
        Agreement::endLoose($db, $userId, $now);
        return $old === null ? null : (int) $old['id'];
    }

    /** Ask to be let in. An earlier membership keeps its end date, so that cancelRequests() knows it was one. */
    public static function request(Db $db, int $classId, int $userId): void
    {
        self::cancelRequests($db, $userId, $classId);
        $now = Work::now();
        $db->run("INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES (?, ?, 'pending', ?)
            ON DUPLICATE KEY UPDATE status = 'pending', joined_at = ?", [$classId, $userId, $now, $now]);
        Agreement::endLoose($db, $userId, $now);
    }

    /**
     * Requests in other classes end when the child joins or asks somewhere else: otherwise a forgotten one could pull the
     * child out of the new class weeks later. A child who never was in that class leaves no row behind.
     */
    public static function cancelRequests(Db $db, int $userId, int $butClass): void
    {
        $db->run("DELETE FROM enrollments WHERE user_id = ? AND class_id <> ? AND status = 'pending' AND ended_at IS NULL", [$userId, $butClass]);
        $db->run("UPDATE enrollments SET status = 'left' WHERE user_id = ? AND class_id <> ? AND status = 'pending'", [$userId, $butClass]);
    }

    /**
     * The teacher's "no" to a request: the code stops working for this child. ended_at and end_reason stay as they were, because
     * no membership ended. So one rule holds everywhere: end_reason = "teacher_removed" means that this class's teacher took out
     * a child who was in the class, and only such a child may be taken back without the code.
     */
    public static function refuse(Db $db, int $classId, int $userId): void
    {
        $db->run("UPDATE enrollments SET status = 'removed' WHERE class_id = ? AND user_id = ? AND status = 'pending'", [$classId, $userId]);
        Agreement::endLoose($db, $userId, Work::now());
    }

    /** A request that ran out: as if it had never been made. An earlier member is "left" again. */
    public static function dropRequest(Db $db, int $classId, int $userId): void
    {
        $db->run("DELETE FROM enrollments WHERE class_id = ? AND user_id = ? AND status = 'pending' AND ended_at IS NULL", [$classId, $userId]);
        $db->run("UPDATE enrollments SET status = 'left' WHERE class_id = ? AND user_id = ? AND status = 'pending'", [$classId, $userId]);
        Agreement::endLoose($db, $userId, Work::now());
    }

    /** The child leaves. Coins, things and the player's save stay with the child; the class's settings for them stop counting. */
    public static function end(Db $db, int $classId, int $userId, string $status, string $reason, int $by, ?string $now = null): void
    {
        $now ??= Work::now();
        $db->run('UPDATE enrollments SET status = ?, ended_at = ?, ended_by = ?, end_reason = ? WHERE class_id = ? AND user_id = ?',
            [$status, $now, $by, $reason, $classId, $userId]);
        self::freezeGrades($db, $classId, $userId);
        if ($reason !== 'moved') {
            GoogleLink::close($db, $userId, $classId);          // after a move the new class's teacher can answer it
        }
        $db->run('UPDATE teacher_alerts SET resolved_at = ? WHERE class_id = ? AND user_id = ? AND resolved_at IS NULL', [$now, $classId, $userId]);
    }

    /** The grades that applied stay with a child who has no class now, so nothing jumps (PLAT-32). */
    private static function freezeGrades(Db $db, int $classId, int $userId): void
    {
        $g = $db->one('SELECT COALESCE(s.appearance_grade, c.appearance_grade) AS looks, COALESCE(s.q_grade_math, c.q_grade_math) AS math,
            COALESCE(s.q_grade_ela, c.q_grade_ela) AS ela FROM class_settings c
            LEFT JOIN student_settings s ON s.class_id = c.class_id AND s.user_id = ? WHERE c.class_id = ?', [$userId, $classId]);
        if ($g !== null) {
            $db->run('UPDATE users SET self_grade = ?, frozen_q_math = ?, frozen_q_ela = ? WHERE id = ?', [$g['looks'], $g['math'], $g['ela'], $userId]);
        }
    }

    /** D60: a code always gives the class's own looks-like grade, also to a child who was here before with another one. */
    public static function forceClassLook(Db $db, int $classId, int $userId): void
    {
        $db->run('UPDATE student_settings SET appearance_grade = NULL, rev = rev + 1, updated_at = ? WHERE class_id = ? AND user_id = ? AND appearance_grade IS NOT NULL',
            [Work::now(), $classId, $userId]);
    }
}

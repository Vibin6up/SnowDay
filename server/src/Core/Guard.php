<?php
declare(strict_types=1);

namespace SnowDay\Core;

/**
 * The one place that decides whether a teacher may touch a class or a student (PLAT-60, PLAT-70). App calls it for every
 * address with {cid} and {sid}. Only a student or class named somewhere else (?student=, a body field) needs a call by hand.
 * "Not yours" and "does not exist" give the same 404, so ids cannot be tried out.
 */
final class Guard
{
    public function __construct(private readonly Db $db)
    {
    }

    /**
     * The class row plus my_role, when $caller is on its staff.
     * @param string $need any = also a viewer | edit = owner or co-teacher | owner
     */
    public function classStaff(Caller $caller, string $cid, string $need = 'any'): array
    {
        if (!$caller->isApproved()) {
            throw ApiError::of('forbidden');
        }
        $class = $this->db->one('SELECT c.*, s.staff_role AS my_role FROM classes c
            JOIN class_staff s ON s.class_id = c.id AND s.user_id = ? WHERE c.public_id = ?', [$caller->userId, $cid]);
        if ($class === null) {
            throw ApiError::of('not_found');
        }
        $may = match ($need) {
            'any' => true,
            'edit' => in_array($class['my_role'], ['owner', 'coteacher'], true),
            'owner' => $class['my_role'] === 'owner',
        };
        if (!$may) {
            throw ApiError::of('forbidden');
        }
        return $class;
    }

    /**
     * The student's user row plus enrollment ("active", "removed", ...). Students who left are found too, because a
     * teacher can take them back: a call about current students checks the status.
     */
    public function studentInClass(string $sid, array $class): array
    {
        $student = $this->db->one("SELECT u.*, e.status AS enrollment FROM users u
            JOIN enrollments e ON e.user_id = u.id AND e.class_id = ?
            WHERE u.public_id = ? AND u.role = 'student'", [$class['id'], $sid]);
        return $student ?? throw ApiError::of('not_found');
    }
}

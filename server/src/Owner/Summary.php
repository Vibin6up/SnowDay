<?php
declare(strict_types=1);

namespace SnowDay\Owner;

use SnowDay\Core\{Call, Response};

/** The numbers of the owner's first page. Counted by index, no lists and nobody's name. */
final class Summary
{
    public static function get(Call $call): Response
    {
        $db = $call->app->db;
        $people = ['students' => 0, 'teachers' => 0, 'parents' => 0, 'waiting' => 0, 'paused' => 0];
        foreach ($db->all("SELECT role, approval, status, COUNT(*) AS n FROM users WHERE role <> 'owner' AND status <> 'deleted' GROUP BY role, approval, status") as $u) {
            $kind = match (true) {
                $u['status'] === 'suspended' => 'paused',
                $u['role'] === 'student' => 'students',
                $u['approval'] === 'approved' => $u['role'] . 's',
                $u['approval'] === 'pending' => 'waiting',
                default => null,                        // denied
            };
            if ($kind !== null) {
                $people[$kind] += (int) $u['n'];
            }
        }
        // The day as CookieSessions::markDay() writes it.
        $today = (new \DateTimeImmutable('now', new \DateTimeZone($call->app->config->get('default_tz') ?? 'UTC')))->format('Y-m-d');
        $here = ['students' => 0, 'adults' => 0];
        foreach ($db->all("SELECT role, COUNT(*) AS n FROM users WHERE status = 'active' AND last_active_day = ? GROUP BY role", [$today]) as $u) {
            $here[$u['role'] === 'student' ? 'students' : 'adults'] += (int) $u['n'];
        }
        $classes = array_column($db->all("SELECT status, COUNT(*) AS n FROM classes WHERE status IN ('active', 'archived') GROUP BY status"), 'n', 'status');
        $codes = $db->one('SELECT COALESCE(SUM(uses = 0 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?)), 0) AS unused, COALESCE(SUM(uses > 0), 0) AS used
            FROM teacher_codes', [Work::now()]);
        return Response::json([
            'people' => $people,
            'signed_in_today' => $here,
            'classes' => ['active' => (int) ($classes['active'] ?? 0), 'archived' => (int) ($classes['archived'] ?? 0)],
            'codes' => ['unused' => (int) $codes['unused'], 'used' => (int) $codes['used'], 'refused_last_7_days' => (int) $db->one(
                "SELECT COUNT(*) AS n FROM audit_log WHERE target_type = 'teacher_code' AND action = 'teacher_code.refused' AND created_at > ?", [Work::now(-7 * 86400)])['n']],
            'as_of' => Work::ms(Work::now()),
        ]);
    }
}

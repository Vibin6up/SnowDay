<?php
declare(strict_types=1);

namespace SnowDay\Sync;

use SnowDay\Classes\ClassError;
use SnowDay\Core\{ApiError, App};

/** The account a sync or a save is for, always the one of the session, with what the sync needs to know about it. */
final class Who
{
    /**
     * @return array{id:int, public_id:string, role:string, class_id:int, tz:string, answers:bool, enforce:bool, earn_rate:int, last_active_day:?string}
     */
    public static function of(App $app, int $userId): array
    {
        $u = $app->db->one('SELECT public_id, role, approval, needs_code, last_active_day FROM users WHERE id = ?', [$userId]);
        if ($u['needs_code']) {
            throw ClassError::of('needs_class_code');       // until the code is entered the server keeps who they are and nothing else (D10)
        }
        // An adult may try the game once approved. One who still waits keeps nothing here: the nightly job that removes
        // adults never approved skips anybody with coins or answers, so a save would keep such an account for ever.
        if ($u['role'] !== 'student' && $u['approval'] !== 'approved' && $u['role'] !== 'owner') {
            throw ApiError::of('forbidden');
        }
        $class = $app->db->one("SELECT c.id, c.tz, c.flags_json FROM enrollments e JOIN classes c ON c.id = e.class_id
            WHERE e.live_user = ? AND c.status = 'active'", [$userId]);
        $flags = $app->flags->forClass($class['flags_json'] ?? null);
        $zone = $app->config->get('default_tz');
        return [
            'id' => $userId,
            'public_id' => $u['public_id'],
            'role' => $u['role'],
            'class_id' => (int) ($class['id'] ?? 0),
            'tz' => $class['tz'] ?? (is_string($zone) && $zone !== '' ? $zone : 'UTC'),
            'answers' => (bool) $flags['answers_upload'],
            'enforce' => (bool) $flags['ledger_enforce'],
            'earn_rate' => (int) $flags['earn_rate'],
            'last_active_day' => $u['last_active_day'],
        ];
    }
}

<?php
declare(strict_types=1);

namespace SnowDay\Auth;

use SnowDay\Core\{App, Call, Response, SchoolDay};
use SnowDay\Sync\Clock;

/** "Who am I?" The first call after the page loads. Never a grade or a Google id. An email address only for an adult, their own. */
final class Me
{
    /** The owner's own words (C1). The dashboard shows this line to an adult who waits for approval. */
    public const WAITING = 'Enter teacher code or await approval to unlock class code generation.';
    public const NEEDS_CODE = 'Ask your teacher or grown-up for a class code.';

    public static function get(Call $call): Response
    {
        $session = SignIn::sessions($call)->describe($call->caller->sessionId);
        return Response::json(self::data($call->app, $call->caller->userId, $session));
    }

    /** @param array<string,mixed> $session from CookieSessions::describe() */
    public static function data(App $app, int $userId, array $session): array
    {
        $user = $app->db->one('SELECT public_id, role, approval, email, display_name, needs_code FROM users WHERE id = ?', [$userId]);
        $class = $user['role'] !== 'student' ? null : $app->db->one("SELECT c.public_id, c.name, c.room_number, c.flags_json FROM enrollments e
            JOIN classes c ON c.id = e.class_id WHERE e.live_user = ? AND c.status = 'active'", [$userId]);
        $csrf = $session['csrf'];
        unset($session['csrf']);
        $now = Clock::ms();
        return [
            // The clock and the day everything daily goes by: a device's own may be wrong (SchoolDay).
            'server_time' => $now,
            'day' => SchoolDay::told($now, SchoolDay::zone($app->config)),
            'user' => ['id' => $user['public_id'], 'role' => $user['role'], 'approval' => $user['approval'],
                'display_name' => $user['display_name'], 'needs_code' => (bool) $user['needs_code']]
                + ($user['role'] === 'student' ? [] : ['email' => $user['email']]),
            'notice' => match (true) {
                $user['approval'] === 'pending' => self::WAITING,
                (bool) $user['needs_code'] => self::NEEDS_CODE,
                default => null,
            },
            'class' => $class === null ? null : ['id' => $class['public_id'], 'name' => $class['name'], 'room_number' => $class['room_number']],
            'csrf' => $csrf,
            // For the waiting events of this account on a shared computer (INTERFACE.md, "What waits is sealed"): the same at each sign-in, for nobody else.
            'seal' => hash_hmac('sha256', "seal|{$user['public_id']}", $app->config->get('csrf_key')),
            'session' => $session,
            'flags' => array_intersect_key($app->flags->forClass($class['flags_json'] ?? null), array_flip(
                ['guest_play', 'allow_classless_students', 'answers_upload', 'wallet_authority', 'neighborhoods', 'mp_snowball'])),
        ];
    }
}

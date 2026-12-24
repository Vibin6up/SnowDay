<?php
declare(strict_types=1);

$me = 'server_time day day.id day.left_s user user.id user.role user.approval user.display_name user.needs_code notice class class.id class.name class.room_number csrf seal session session.expires_at session.idle_expires_at
    session.elevated_until flags flags.guest_play flags.allow_classless_students flags.answers_upload flags.wallet_authority flags.neighborhoods flags.mp_snowball';
$inside = fn (string $keys): string => 'state me ' . preg_replace('/(^|\s+)(\S)/', ' me.$2', trim($keys));

return [
    'POST /auth/nonce' => ['for' => 'everybody', 'body' => [], 'keys' => 'nonce'],
    // Signs in the student: whoever asks holds Google's word for it.
    'POST /auth/google' => ['for' => 'everybody', 'keys' => $inside($me), 'also' => ['student', 'class a'],
        'body' => function (World $w, string $caller): array {
            $r = $w->send('POST', '/auth/nonce', $caller, []);
            return ['body' => ['credential' => $w->google->token($r['json']['nonce'], ['sub' => 'seed-gate-student', 'email' => 'student@gate-school.example', 'hd' => 'gate-school.example'])],
                'cookie' => explode(';', $r['headers']['set-cookie'])[0]];
        }],
    'POST /auth/role' => ['for' => 'role question open', 'body' => ['answer' => 'teacher', 'adult' => true, 'consent_version' => 1], 'keys' => $inside("$me user.email")],
    'POST /auth/cancel' => ['for' => 'role question open', 'body' => [], 'ok' => 204, 'keys' => ''],
    'POST /auth/logout' => ['for' => 'signed in', 'body' => [], 'ok' => 204, 'keys' => ''],
    'POST /auth/logout-all' => ['for' => 'signed in', 'body' => [], 'ok' => 204, 'keys' => ''],
    'GET /me' => ['for' => 'signed in', 'keys' => $me, 'keys_adult' => 'user.email'],
    // Exists on a developer's computer only; refusal_test.php checks that too.
    'POST /auth/test' => ['for' => 'everybody', 'body' => ['google_id' => 'seed-gate-student'], 'keys' => $inside($me), 'also' => ['student', 'class a']],
];

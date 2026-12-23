<?php
/* Picture login (P-07). */
declare(strict_types=1);

// The classmate signs in with pictures, class A takes both kinds, and the owner has it switched on.
$pictures = function (World $w): void {
    $kid = World::id('classmate');
    $w->db->exec("UPDATE users SET auth_type = 'roster', role_source = 'roster', google_sub = NULL, email_hmac = NULL WHERE id = $kid");
    $w->db->exec("REPLACE INTO roster_credentials (user_id, pin_pictures, rotated_at) VALUES ($kid, NULL, '2026-12-01 08:00:00')");
    $w->db->exec("UPDATE classes SET login_mode = 'both' WHERE id = " . World::id('class a'));
    $w->db->exec("REPLACE INTO app_kv VALUES ('flag.picture_login', 'on', '2026-12-01 08:00:00'), ('flag.student_signup', 'open', '2026-12-01 08:00:00')");
};
$card = 'card card.id card.display_name card.pictures card.pictures.[] card.locked';
$me = '';
foreach (['user.id', 'user.role', 'user.approval', 'user.display_name', 'user.needs_code', 'user', 'notice', 'class', 'class.id', 'class.name', 'class.room_number', 'csrf', 'session', 'session.expires_at',
    'session.idle_expires_at', 'session.elevated_until', 'flags', 'flags.guest_play', 'flags.allow_classless_students', 'flags.answers_upload', 'flags.wallet_authority', 'flags.neighborhoods', 'flags.mp_snowball'] as $name) {
    $me .= " me.$name";
}

return array_map(fn (array $row): array => $row + ['before' => $pictures], [
    // Whoever has the class code sees the names of the picture children, and of nobody else in the class. No ids.
    'POST /auth/roster/names' => ['for' => 'everybody', 'body' => ['code' => 'CCC-DDF'], 'also' => ['classmate'], 'keys' => 'taps names names.[] names.[].handle names.[].display_name'],
    // New pictures from the teacher, the names, and then the child's own three taps.
    'POST /auth/roster/sign-in' => ['for' => 'everybody', 'also' => ['classmate', 'class a'], 'keys' => "state me$me",
        'body' => function (World $w, string $caller): array {
            $new = $w->send('POST', '/teacher/classes/' . World::pid('class a') . '/students/' . World::pid('classmate') . '/roster/reset', 'teacher', []);
            $names = $w->send('POST', '/auth/roster/names', $caller, ['code' => 'CCC-DDF']);
            return ['body' => ['code' => 'CCC-DDF', 'handle' => $names['json']['names'][0]['handle'] ?? 'none', 'pictures' => $new['json']['card']['pictures'] ?? []],
                'cookie' => explode(';', $names['headers']['set-cookie'] ?? 'none=1')[0]];
        }],
    'GET /teacher/classes/{cid}/roster' => ['for' => 'class', 'projector' => true, 'keys' => 'picture_login allowed students students.[] students.[].id students.[].locked
        students.[].wrong_tries students.[].last_wrong_at students.[].attention alert_at'],
    'POST /teacher/classes/{cid}/roster/paste' => ['for' => 'class, not a viewer', 'body' => ['names' => 'Berry, Blue', 'students' => 2], 'ok' => 201,
        'keys' => 'students students.[] students.[].id students.[].display_name seats_left'],
    'GET /teacher/classes/{cid}/roster/cards' => ['for' => 'class, not a viewer', 'keys' => 'code cards cards.[] ' . str_replace('card.', 'cards.[].', substr($card, 5))],
    'POST /teacher/classes/{cid}/students/{sid}/roster/reset' => ['for' => 'class, not a viewer', 'ids' => ['sid' => '{classmate}'], 'body' => [], 'keys' => "code $card"],
    'POST /teacher/classes/{cid}/roster/reset-all' => ['for' => 'class, not a viewer', 'body' => [], 'keys' => 'code cards cards.[] ' . str_replace('card.', 'cards.[].', substr($card, 5))],
    'POST /teacher/classes/{cid}/roster/{sid}/unlock' => ['for' => 'class, not a viewer', 'ids' => ['sid' => '{classmate}'], 'body' => [], 'keys' => 'unlocked'],
    'POST /teacher/classes/{cid}/roster/unlock-all' => ['for' => 'class, not a viewer', 'body' => [], 'keys' => 'unlocked'],
    'DELETE /teacher/classes/{cid}/students/{sid}/roster' => ['for' => 'class, not a viewer', 'ids' => ['sid' => '{classmate}'], 'body' => [], 'ok' => 204, 'keys' => ''],
]);

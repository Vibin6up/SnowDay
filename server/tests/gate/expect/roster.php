<?php
/* Picture login (P-07). */
declare(strict_types=1);

$card = 'card card.id card.badge card.display_name card.pictures card.pictures.[] card.locked';
$me = '';
foreach (['server_time', 'day', 'day.id', 'day.left_s', 'user.id', 'user.role', 'user.approval', 'user.display_name', 'user.needs_code', 'user', 'notice', 'class', 'class.id', 'class.name', 'class.room_number', 'csrf', 'seal', 'session', 'session.expires_at',
    'session.idle_expires_at', 'session.elevated_until', 'flags', 'flags.guest_play', 'flags.allow_classless_students', 'flags.answers_upload', 'flags.wallet_authority', 'flags.neighborhoods', 'flags.mp_snowball'] as $name) {
    $me .= " me.$name";
}

$open = function (World $w): void {
    $w->db->exec("REPLACE INTO app_kv VALUES ('flag.student_signup', 'open', '2026-12-01 08:00:00')");
};

return array_map(fn (array $row): array => $row + ['before' => $open], [
    // Whoever has the class code sees the names of the picture children, and of nobody else in the class. No ids.
    'POST /auth/roster/names' => ['for' => 'everybody', 'body' => ['code' => 'CCC-DDF'], 'also' => ['pictures_a'], 'keys' => 'taps names names.[] names.[].handle names.[].display_name names.[].badge'],
    // New pictures from the teacher, the names, and then the child's own three taps.
    'POST /auth/roster/sign-in' => ['for' => 'everybody', 'also' => ['pictures_a', 'class a'], 'keys' => "state me$me",
        'body' => function (World $w, string $caller): array {
            $new = $w->send('POST', '/teacher/classes/' . World::pid('class a') . '/students/' . World::pid('pictures_a') . '/roster/reset', 'teacher', []);
            $names = $w->send('POST', '/auth/roster/names', $caller, ['code' => 'CCC-DDF']);
            return ['body' => ['code' => 'CCC-DDF', 'handle' => $names['json']['names'][0]['handle'] ?? 'none', 'pictures' => $new['json']['card']['pictures'] ?? []],
                'cookie' => explode(';', $names['headers']['set-cookie'] ?? 'none=1')[0]];
        }],
    'GET /teacher/classes/{cid}/roster' => ['for' => 'class', 'has' => ['pictures_a'], 'projector' => true, 'keys' => 'picture_login allowed students students.[] students.[].id students.[].locked
        students.[].wrong_tries students.[].last_wrong_at students.[].attention students.[].badge alert_at no_card no_card.[]'],
    'POST /teacher/classes/{cid}/roster/paste' => ['for' => 'class, not a viewer', 'body' => ['names' => 'Berry, Blue', 'students' => 3], 'ok' => 201,
        'keys' => 'students students.[] students.[].id students.[].display_name seats_left'],
    'GET /teacher/classes/{cid}/roster/cards' => ['for' => 'class, not a viewer', 'pictures' => true, 'has' => ['pictures_a'], 'keys' => 'code cards cards.[] ' . str_replace('card.', 'cards.[].', substr($card, 5))],
    'POST /teacher/classes/{cid}/students/{sid}/roster/reset' => ['for' => 'class, not a viewer', 'pictures' => true, 'has' => ['pictures_a'], 'ids' => ['sid' => '{pictures_a}'], 'body' => [], 'keys' => "code $card linked linked.approved_at linked.google_name linked.google_account"],
    'POST /teacher/classes/{cid}/roster/reset-all' => ['for' => 'class, not a viewer', 'pictures' => true, 'has' => ['pictures_a'], 'body' => [], 'keys' => 'code linked linked.[] cards cards.[] ' . str_replace('card.', 'cards.[].', substr($card, 5))],
    'POST /teacher/classes/{cid}/roster/give-all' => ['for' => 'class, not a viewer', 'pictures' => true, 'has' => ['pictures_a'], 'body' => [], 'keys' => 'code made made.[] cards cards.[] ' . str_replace('card.', 'cards.[].', substr($card, 5))],
    'POST /teacher/classes/{cid}/roster/{sid}/unlock' => ['for' => 'class, not a viewer', 'ids' => ['sid' => '{pictures_a}'], 'body' => [], 'keys' => 'unlocked'],
    'POST /teacher/classes/{cid}/roster/unlock-all' => ['for' => 'class, not a viewer', 'body' => [], 'keys' => 'unlocked'],
    'PUT /teacher/classes/{cid}/roster/{sid}/badge' => ['for' => 'class, not a viewer', 'ids' => ['sid' => '{pictures_a}'], 'body' => ['badge' => 7], 'keys' => 'badge swapped_with'],
    'DELETE /teacher/classes/{cid}/students/{sid}/roster' => ['for' => 'class, not a viewer', 'ids' => ['sid' => '{pictures_a}'], 'body' => [], 'ok' => 204, 'keys' => ''],
]);

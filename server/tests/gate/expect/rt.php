<?php
/* Multiplayer neighborhoods, houses, closed-set porch stickers, realtime tickets, and teacher live moderation (0014).
   Every call is gated behind flag.neighborhoods (defaults to 'off' -> 503 neighborhoods_off).
   Zero emails, zero numeric user DB IDs, zero question grades/levels (only appearance_grade on class people). */
declare(strict_types=1);

$streetId = 9101;
$otherHouseId = 9102;
$studentHouseId = 9103;

$street = 'id seq layout_idx name_key tree_lights tree_goal created_at';
$streetFull = "$street lot_count occupied_lots free_lots";
$lotHouse = 'lots.[].house.id lots.[].house.lot_no lots.[].house.owner_id lots.[].house.tier lots.[].house.colour lots.[].house.roof lots.[].house.theme lots.[].house.porch lots.[].house.jingle lots.[].house.moved_at lots.[].house.updated_at';
$houseSummary = 'house.house_id house.neighborhood_id house.lot house.owner_id house.look house.look.tier house.look.colour house.look.roof house.look.theme house.porch house.jingle house.moved_at house.updated_at';
$houseBasic = 'house.id house.neighborhood_id house.lot_no house.tier house.colour house.roof house.theme house.moved_at house.updated_at';
$openedStreet = 'opened_street opened_street.id opened_street.seq opened_street.layout_idx opened_street.name_key opened_street.tree_lights opened_street.tree_goal opened_street.created_at';
$counts = 'counts counts.snowflake counts.heart counts.star counts.cocoa counts.snowman counts.mitten counts.bell counts.sparkle';

$seed = function (World $w, string $mode) use ($streetId, $otherHouseId, $studentHouseId): void {
    $now = '2026-12-01 08:00:00';
    $w->db->exec("REPLACE INTO app_kv (k, v, updated_at) VALUES ('flag.neighborhoods', '$mode', '$now')");
    $classA = World::id('class a');
    $student = World::id('student');
    $classmate = World::id('classmate');
    $w->insert('neighborhoods', [[
        'id' => $streetId, 'class_id' => $classA, 'seq' => 1, 'layout_idx' => 1,
        'name_key' => 'street_1', 'tree_lights' => 0, 'tree_goal' => 20, 'created_at' => $now,
    ]]);
    $w->insert('houses', [
        ['id' => $otherHouseId, 'neighborhood_id' => $streetId, 'lot_no' => 1, 'user_id' => $classmate, 'tier' => 0, 'updated_at' => $now],
        ['id' => $studentHouseId, 'neighborhood_id' => $streetId, 'lot_no' => 2, 'user_id' => $student, 'tier' => 0, 'updated_at' => $now],
    ]);
};
$live = fn (World $w) => $seed($w, 'live');
$saved = fn (World $w) => $seed($w, 'saved');

$classStaffOnly = [
    'waiting' => 403, 'refused' => 403,
    'teacher' => 404, 'coteacher' => 404, 'viewer' => 404, 'teacher_other' => 404, 'owner' => 404, 'owner_stale' => 404,
];
$studentInClass = ['student_new' => 404, 'student_other' => 404] + $classStaffOnly;
$noClass = ['student_new' => 404] + $classStaffOnly;

return [
    // Student calls use active enrollment; staff calls pass ?class={cid}. World seeds an ephemeral Ed25519 keypair for rt.
    'POST /rt/ticket' => ['for' => 'signed in', 'projector' => true, 'before' => $live, 'own' => 'class',
        'body' => ['neighborhood_id' => $streetId, 'vis' => 0],
        'but' => ['student_new' => 404, 'student_other' => 404, 'waiting' => 403, 'refused' => 403,
            'teacher' => 404, 'coteacher' => 404, 'viewer' => 404, 'teacher_other' => 404, 'owner' => 404, 'owner_stale' => 404],
        'keys' => 'url ticket nid vis expires_in'],

    'GET /me/class/people' => ['for' => 'signed in', 'projector' => true, 'before' => $saved, 'own' => 'class',
        'also' => ['classmate', 'pictures_a', 'teacher', 'coteacher', 'viewer'],
        'also_for' => ['student_other' => ['teacher_other', 'pictures_b']],
        'but' => $noClass,
        'keys' => 'class_id people people.[] people.[].id people.[].display_name people.[].appearance_grade people.[].role people.[].look people.[].pet people.[].ride people.[].trail people.[].revs people.[].revs.look people.[].revs.equip people.[].revs.porch'],

    'GET /neighborhoods' => ['for' => 'signed in', 'projector' => true, 'before' => $saved, 'own' => 'class',
        'but' => $noClass,
        'keys' => 'streets streets.[] ' . preg_replace('/(\S+)/', 'streets.[].$1', $streetFull)],

    'GET /neighborhoods/{nid}' => ['for' => 'signed in', 'projector' => true, 'before' => $saved, 'own' => 'class',
        'ids' => ['nid' => (string) $streetId],
        'also' => ['classmate'],
        'but' => $studentInClass,
        'keys' => "$streetFull lots lots.[] lots.[].lot_no lots.[].occupied lots.[].house $lotHouse"],

    'GET /neighborhoods/{nid}/houses' => ['for' => 'signed in', 'projector' => true, 'before' => $saved, 'own' => 'class',
        'ids' => ['nid' => (string) $streetId],
        'also' => ['classmate'],
        'but' => $studentInClass,
        'keys' => "neighborhood_id seq layout_idx name_key tree_lights tree_goal lot_count occupied_lots free_lots lots lots.[] lots.[].lot lots.[].occupied lots.[].house lots.[].house.house_id lots.[].house.lot lots.[].house.owner_id lots.[].house.look lots.[].house.look.tier lots.[].house.look.colour lots.[].house.look.roof lots.[].house.look.theme lots.[].house.porch lots.[].house.jingle lots.[].house.is_mine lots.[].house.moved_at lots.[].house.updated_at lots.[].house.stickers lots.[].house.stickers.total lots.[].house.stickers.counts lots.[].house.stickers.counts.*",
    ],

    'POST /neighborhoods/{nid}/claim' => ['for' => 'signed in', 'projector' => true, 'before' => $saved, 'own' => 'class',
        'ids' => ['nid' => (string) $streetId],
        'body' => ['lot' => 5],
        'ok' => 200,
        'but' => $studentInClass,
        'keys' => "house $houseSummary moved $openedStreet free_lots"],

    'POST /houses/move' => ['for' => 'student', 'projector' => true, 'before' => $saved,
        'body' => ['neighborhood_id' => $streetId, 'lot_no' => 6],
        'but' => ['student_new' => 404, 'student_other' => 404],
        'keys' => "house $houseBasic $openedStreet"],

    'POST /houses/{house}/sticker' => ['for' => 'signed in', 'projector' => true, 'before' => $saved, 'own' => 'class',
        'ids' => ['house' => (string) $otherHouseId],
        'body' => ['sticker' => 'star'],
        'ok' => 201,
        'but' => $studentInClass,
        'keys' => 'ok sticker utc_day'],

    'GET /me/house/stickers' => ['for' => 'student', 'projector' => true, 'before' => $saved,
        'but' => ['student_new' => 404],
        'keys' => "house_id total $counts stickers stickers.[] stickers.[].sticker stickers.[].local_day stickers.[].from_id stickers.[].created_at"],

    'POST /teacher/classes/{cid}/neighborhoods' => ['for' => 'class, not a viewer', 'projector' => true, 'before' => $saved,
        'body' => [], 'ok' => 201,
        'keys' => $street],

    'PATCH /teacher/classes/{cid}/neighborhoods/{nid}/layout' => ['for' => 'class, not a viewer', 'projector' => true, 'before' => $saved,
        'ids' => ['nid' => (string) $streetId],
        'body' => ['layout_idx' => 2],
        'keys' => $street],

    'POST /teacher/classes/{cid}/students/{sid}/house/move' => ['for' => 'class, not a viewer', 'projector' => true, 'before' => $saved,
        'body' => ['neighborhood_id' => $streetId, 'lot_no' => 7],
        'keys' => "house $houseBasic $openedStreet"],

    'POST /teacher/classes/{cid}/mod' => ['for' => 'class, not a viewer', 'projector' => true, 'before' => $live,
        'body' => ['all' => true, 'act' => 'eyes_up', 'ttl' => 300],
        'ok' => 503,
        'keys' => 'error error.code error.message'],
];

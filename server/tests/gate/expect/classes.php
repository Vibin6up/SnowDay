<?php
declare(strict_types=1);

$class = 'id name grade room_number status my_role code students waiting school join_mode domain_lock login_mode max_students student_session_days lots_per_neighborhood presence_cap
    move_cooldown_min max_students_cap allow_guest keep_next_year tz school_year created_at archived_at restore_until
    pin_length pictures_other_length pictures_locked pictures_attention google_waiting';          // counts for the class page, no child named
$child = 'student student.id student.display_name student.status student.last_active_day student.appearance_grade student.own_settings';
$archive = function (World $w): void {
    $w->db->exec("UPDATE classes SET status = 'archived', join_code = NULL, archived_at = '2026-12-01 08:00:00', purge_after = '2099-01-01' WHERE id = " . World::id('class a'));
};

return [
    // A child in another class is asked first; an adult is no student.
    'POST /me/class/join' => ['for' => 'signed in', 'body' => ['code' => 'CCC-DDF'], 'also' => ['class a'],
        'keys' => 'state class class.id class.name class.room_number config_rev needs_house',
        'but' => ['student_other' => 409] + array_fill_keys([...Audience::WAITING, ...Audience::TEACHERS, ...Audience::OWNER], 403)],
    // The class's name for the question "Join ...?", and nothing else.
    'POST /me/class/look' => ['for' => 'signed in', 'body' => ['code' => 'CCC-DDF'], 'also' => ['class a'], 'keys' => 'class class.name',
        'but' => array_fill_keys([...Audience::WAITING, ...Audience::TEACHERS, ...Audience::OWNER], 403)],
    'PATCH /me' => ['for' => 'student', 'body' => ['grade' => 3], 'picks_grade' => true, 'but' => ['student' => 409, 'student_other' => 409],
        'keys' => 'server_time day day.id day.left_s user user.id user.role user.approval user.display_name user.needs_code notice class csrf seal session session.expires_at session.idle_expires_at session.elevated_until flags
            flags.guest_play flags.allow_classless_students flags.answers_upload flags.wallet_authority flags.neighborhoods flags.mp_snowball'],

    'GET /teacher/classes' => ['for' => 'adult', 'keys' => 'classes classes.[] ' . preg_replace('/(\S+)/', 'classes.[].$1', $class) . ' may_create limit used'],
    'POST /teacher/classes' => ['for' => 'approved adult', 'body' => ['name' => 'Fresh Snow', 'grade' => 3], 'ok' => 201, 'keys' => $class],
    'GET /teacher/classes/{cid}' => ['for' => 'class', 'keys' => "$class turned_away turned_away.wrong_school turned_away.class_full turned_away.in_school_class"],
    'PATCH /teacher/classes/{cid}' => ['for' => 'class, not a viewer', 'body' => ['room_number' => '12'], 'keys' => $class],
    'POST /teacher/classes/{cid}/regenerate-code' => ['for' => 'class, not a viewer', 'body' => [], 'keys' => 'code'],
    'POST /teacher/classes/{cid}/archive' => ['for' => 'class owner', 'body' => [], 'keys' => $class],
    'POST /teacher/classes/{cid}/restore' => ['for' => 'class owner', 'body' => [], 'before' => $archive, 'keys' => $class],
    'DELETE /teacher/classes/{cid}' => ['for' => 'class owner', 'body' => ['confirm' => 'Quill Ash Room'], 'before' => $archive, 'ok' => 202, 'keys' => 'deleted finished'],

    'GET /teacher/classes/{cid}/students' => ['for' => 'class', 'projector' => true, 'has' => ['student', 'pictures_a'],
        'keys' => 'students students.[] students.[].id students.[].display_name students.[].status students.[].last_active_day students.[].appearance_grade students.[].own_settings'],
    'PATCH /teacher/classes/{cid}/students/{sid}' => ['for' => 'class, not a viewer', 'body' => ['appearance_grade' => 2], 'keys' => $child, 'projector' => true],
    'POST /teacher/classes/{cid}/students/{sid}/admit' => ['for' => 'class, not a viewer', 'ids' => ['sid' => '{asking}'], 'body' => [], 'keys' => $child, 'projector' => true],
    'POST /teacher/classes/{cid}/students/{sid}/remove' => ['for' => 'class, not a viewer', 'body' => [], 'keys' => $child, 'projector' => true],
    'POST /teacher/classes/{cid}/students/{sid}/move' => ['for' => 'class, not a viewer', 'body' => ['to_class' => '{a2}'], 'keys' => $child, 'projector' => true,
        'swap' => [[['to_class' => '{b}'], 404], [['to_class' => '7700003'], 404], [['to_class' => '{student}'], 404], [['to_class' => "' OR 1=1"], 404]]],
];

<?php
/* A class at home (PLAT-80): class A belongs to a parent here, who agrees for each child. A co-teacher and a viewer may look, never agree. */
declare(strict_types=1);

$home = function (World $w): void {
    $w->db->exec("UPDATE users SET role = 'parent' WHERE id = " . World::id('teacher'));
    $w->db->exec('INSERT IGNORE INTO family_classes (class_id, made_at) VALUES (' . World::id('class a') . ", '2026-12-01 08:00:00')");
    $w->db->exec("REPLACE INTO app_kv VALUES ('flag.parent_approval', 'on', '2026-12-01 08:00:00')");
    // Two are agreed for, one agreement was taken back; "asking" waits.
    foreach (['student' => 'NULL', 'classmate' => 'NULL', 'taken_out' => "'2026-12-02 08:00:00'"] as $who => $back) {
        $w->db->exec('INSERT INTO parent_agreements (id, parent_no, child_no, policy_version, made_player, agreed_at, withdrawn_at) VALUES (' . World::id($who) . ', ' . World::id('teacher') . ', ' . World::id($who) . ", 2, 0, '2026-12-01 08:00:00', $back)");
    }
};

return [
    'GET /teacher/classes/{cid}/agreements' => ['for' => 'class', 'before' => $home, 'projector' => true, 'has' => ['student', 'asking'], 'keys' => 'needed open can_agree can_add version students students.[] students.[].id
        students.[].display_name students.[].status students.[].agreement students.[].agreement.version students.[].agreement.agreed_at students.[].agreement.deletes withdrawn withdrawn.[] withdrawn.[].version withdrawn.[].agreed_at withdrawn.[].withdrawn_at'],
    'POST /teacher/classes/{cid}/students/{sid}/agreement' => ['for' => 'class owner', 'before' => $home, 'ids' => ['sid' => '{asking}'], 'body' => ['version' => 2, 'guardian' => true], 'keys' => 'agreement agreement.version agreement.agreed_at'],
    'DELETE /teacher/classes/{cid}/students/{sid}/agreement' => ['for' => 'class owner', 'before' => $home, 'body' => ['confirm' => 'Zibbet Ash'], 'keys' => 'withdrawn deleted finished'],
];

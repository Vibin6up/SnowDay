<?php
/* A Google account added to a child who has pictures (D89): the child asks, a teacher of the class says yes. */
declare(strict_types=1);

const GATE_LINK = 'gatelinkaaaa';

/** The picture child of class A waits for a yes, and so does the one of class B. */
$asked = function (World $w): void {
    foreach (['pictures_a' => GATE_LINK, 'pictures_b' => 'gatelinkbbbb'] as $who => $id) {
        $w->db->prepare("INSERT INTO google_links (user_id, public_id, state, started, google_sub, email_hmac, email_domain, hd, google_name, google_account, asked_at, expires_at)
            VALUES (?, ?, 'pending', 'child', ?, ?, 'gate-kids.example', 'gate-kids.example', NULL, 'student', '2026-12-01 08:00:00', '2099-01-01 00:00:00')")
            ->execute([World::id($who), $id, "gate-link-$who", hash('sha256', "gate link $who", true)]);
    }
};
/** Approved already. */
$linked = function (World $w): void {
    $id = World::id('pictures_a');
    $w->db->exec("UPDATE users SET auth_type = 'google', google_sub = 'gate-linked', email_hmac = UNHEX(SHA2('gate linked', 256)) WHERE id = $id");
    $w->db->exec("INSERT INTO google_links (user_id, public_id, state, started, google_account, asked_at, expires_at, approved_at) VALUES ($id, '" . GATE_LINK . "', 'linked', 'child', 'student', '2026-12-01 08:00:00', '2099-01-01 00:00:00', '2026-12-01 09:00:00')");
};
$credential = function (World $w, string $caller): array {
    $r = $w->send('POST', '/auth/nonce', $caller, []);
    return ['body' => ['credential' => $w->google->token($r['json']['nonce'], ['sub' => 'gate-new-google', 'email' => 'somebody@gate-kids.example', 'hd' => 'gate-kids.example'])],
        'cookie' => explode(';', $r['headers']['set-cookie'])[0]];
};
$in = fn (string $before, string $keys): string => preg_replace('/(\S+)/', "$before.$1", $keys);
$request = 'id asked_at expires_at started_by google_name google_account own_player';
$yes = 'google removed_empty_player linked linked.approved_at linked.google_name linked.google_account';
$edit = 'class, not a viewer';
$child = ['sid' => '{pictures_a}'];
$one = $child + ['request' => GATE_LINK];
// A request that was answered or ran out is "gone" (409), and so is one that never was, or another class's: nobody can tell which.
$gone = ['gone' => ['request' => 409]];
$goneOrTheirs = $gone + ['theirs' => ['request' => ['gatelinkbbbb']]];

return [
    'GET /me/google-link' => ['for' => 'student', 'keys' => 'google waiting waiting.asked_at waiting.expires_at waiting.google_name waiting.own_player can_ask'],
    // The student has pictures only for this one; the others have Google already, or no class.
    'POST /me/google-link' => ['for' => 'student', 'body' => $credential, 'ok' => 202, 'but' => ['student_other' => 409, 'student_new' => 409], 'keys' => 'state asked_at expires_at google_name own_player',
        'before' => function (World $w): void {
            $w->db->exec("UPDATE users SET auth_type = 'roster', google_sub = NULL, email_hmac = NULL WHERE id = " . World::id('student'));
        }],
    'DELETE /me/google-link' => ['for' => 'student', 'body' => [], 'ok' => 204, 'keys' => ''],

    'GET /teacher/classes/{cid}/google-links' => ['for' => 'class', 'before' => $asked, 'has' => ['student', 'pictures_a'], 'keys' => 'picture_login students students.[] '
        . $in('students.[]', 'id display_name google pictures linked linked.approved_at linked.google_name linked.google_account apart_until request ' . $in('request', $request))],
    'POST /teacher/classes/{cid}/students/{sid}/google-link' => ['for' => $edit, 'ids' => $child, 'body' => $credential, 'ok' => 202, 'keys' => 'state request ' . $in('request', $request)],
    'POST /teacher/classes/{cid}/students/{sid}/google-link/{request}/approve' => $goneOrTheirs + ['for' => $edit, 'ids' => $one, 'before' => $asked, 'body' => [], 'keys' => $yes],
    'POST /teacher/classes/{cid}/students/{sid}/google-link/{request}/refuse' => $goneOrTheirs + ['for' => $edit, 'ids' => $one, 'before' => $asked, 'body' => [], 'keys' => 'google'],
    'DELETE /teacher/classes/{cid}/students/{sid}/google-link' => ['for' => $edit, 'ids' => $child, 'before' => $linked, 'body' => [], 'keys' => 'google can_sign_in'],

    'GET /owner/google-links' => ['for' => 'site owner', 'before' => $asked, 'keys' => 'requests requests.[] ' . $in('requests.[]', "$request student student.id student.display_name class class.id class.name") . ' more'],
    'POST /owner/google-links/{request}/approve' => $gone + ['for' => 'site owner, fresh', 'ids' => $one, 'before' => $asked, 'body' => [], 'keys' => $yes],
    'POST /owner/google-links/{request}/refuse' => $gone + ['for' => 'site owner, fresh', 'ids' => $one, 'before' => $asked, 'body' => [], 'keys' => 'google'],
    'DELETE /owner/google-links/{uid}' => ['for' => 'site owner, fresh', 'ids' => ['uid' => '{pictures_a}'], 'before' => $linked, 'body' => [], 'keys' => 'google can_sign_in'],
    // The Google child of class A and the picture child of class A are one.
    'POST /teacher/classes/{cid}/students/{sid}/same-child' => ['for' => $edit, 'body' => ['child' => '{pictures_a}'], 'swap' => [[['child' => '{pictures_b}'], 409]], 'also' => ['pictures_a'],
        'keys' => 'done print_card keeps kept put_away until ' . $in('kept', 'id display_name began_at coins') . ' ' . $in('put_away', 'id display_name began_at coins')],
    'POST /owner/users/{uid}/take-apart' => ['for' => 'site owner, fresh', 'ids' => ['uid' => '{student}'], 'body' => [], 'keys' => 'apart other', 'before' => function (World $w): void {
        [$kept, $gone] = [World::id('student'), World::id('pictures_a')];
        $w->db->exec("UPDATE users SET status = 'deleted', deleted_at = UTC_TIMESTAMP() WHERE id = $gone");
        $w->db->exec("REPLACE INTO student_merges (gone_user_id, user_id, moved, old_name, merged_at) VALUES ($gone, $kept, 'pictures', 'Zibbet', UTC_TIMESTAMP())");
    }],
    'POST /owner/users/{uid}/remove-empty' => ['for' => 'site owner, fresh', 'ids' => ['uid' => '{student_new}'], 'body' => [], 'keys' => 'removed'],
];

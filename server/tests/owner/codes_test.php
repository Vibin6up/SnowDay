<?php
/* Teacher codes: from "waiting" to being able to make a class, every code that does not work, guessing, and two at once. */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

use SnowDay\Auth\Me;
use SnowDay\Core\Router;
use SnowDay\Owner\TeacherCodes;

$o = new Office(4);
$owner = $o->signIn('seed-owner');
$make = function (array $more = []) use ($owner): array {
    $r = $owner->call('POST', '/owner/teacher-codes', $more);
    return $r['status'] === 201 ? $r['json'] : throw new RuntimeException("no code: {$r['text']}");
};
$redeem = fn (Browser $who, string $code): array => $who->call('POST', '/teacher/redeem-code', ['code' => $code]);
/** Can this teacher make a class? With the class calls (P-06) on this branch: by making one. */
$canTeach = function (Browser $who, string $name) use ($o): bool {
    $u = $o->user($name);
    $ready = $u['approval'] === 'approved' && $u['class_limit'] >= 1 && $u['role'] === 'teacher' && $u['status'] === 'active';
    if (!isset(Router::fromFolders(__DIR__ . '/../../src')->all()['POST /teacher/classes'])) {
        echo "note  the class calls are not on this branch: approval and class_limit are checked instead\n";
        return $ready;
    }
    return $ready && $who->call('POST', '/teacher/classes', ['name' => 'Pine Room', 'grade' => 3])['status'] === 201;
};

echo "- making one\n";
$c = $make(['label' => 'Pine School staff', 'max_uses' => 3, 'expires_in_days' => 7, 'class_limit' => 4]);
ok(preg_match('/^T-[' . TeacherCodes::SIGNS . ']{4}-[' . TeacherCodes::SIGNS . ']{4}$/D', $c['code']) === 1, 'looks like T-XXXX-XXXX');
$plain = str_replace('-', '', substr($c['code'], 2));
$row = $o->row('SELECT * FROM teacher_codes WHERE id = ?', [$c['teacher_code']['id']]);
ok(strlen($row['code_hash']) === 32 && $row['code_hash'] !== hash('sha256', $plain, true) && !str_contains(serialize($row), $plain), 'the table has a keyed hash only');
same([substr($plain, 4), 'open', 0, 3, 'teacher', 4, null], array_map(fn ($k) => $c['teacher_code'][$k], ['ends_with', 'state', 'uses', 'max_uses', 'grants', 'class_limit', 'bound']), 'the row for the list');
ok(!str_contains($owner->call('GET', '/owner/teacher-codes')['text'], substr($plain, 0, 4) . '-') && !str_contains($owner->last['text'], $plain), 'the list never shows it again');
same($c['teacher_code'], $owner->last['json']['teacher_codes'][0], 'but has the row');
$r = $owner->call('POST', '/owner/teacher-codes', ['label' => 'for dana@school.example', 'max_uses' => 501, 'class_limit' => 11, 'expires_in_days' => 91, 'grants' => 'owner', 'uses' => 0]);
same([422, ['uses', 'label', 'grants', 'class_limit', 'max_uses', 'expires_in_days']], [$r['status'], array_keys($r['json']['error']['fields'])], 'bad fields, an address in the note, and a field nobody knows');
same(422, $owner->call('POST', '/owner/teacher-codes', ['bound_email' => 'a@b.example', 'bound_domain' => 'b.example'])['status'], 'tied to one thing only');
same(409, $owner->call('POST', '/owner/teacher-codes', ['grants' => 'parent'])['status'], 'none for parents while they are held');

echo "- from waiting to a class\n";
$t = $o->person('dana');
$s = $t->call('GET', '/teacher/approval')['json'];
same(['pending', false, 0, Me::WAITING, null, true], array_map(fn ($k) => $s[$k], ['approval', 'may_create_classes', 'class_limit', 'message', 'note', 'can_enter_code']), 'waits, with the words of C1');
same(30 * 86400000, $s['removed_after'] - $s['asked_at'], 'and is told until when');
$r = $redeem($t, ' t ' . strtolower(substr($plain, 0, 3)) . ' ' . substr($plain, 3, 2) . "–" . substr($plain, 5) . "\u{200B}");
same([200, 'approved', true, 4, null, false], [$r['status'], ...array_map(fn ($k) => $r['json'][$k], ['approval', 'may_create_classes', 'class_limit', 'message', 'can_enter_code'])], 'any case, spaces and dashes: approved');
$u = $o->user('dana');
same(['approved', 'code', 4, null], [$u['approval'], $u['approved_via'], $u['class_limit'], $u['approved_by']], 'the account');
ok($canTeach($t, 'dana'), 'the same session can make a class');
same([409, 'already_approved'], brief($redeem($t, $c['code'])), 'nothing is used up by an approved teacher');
same([409, 'already_approved'], brief($redeem($owner, 'T-AAAA-AAAA')), 'nor by the owner');
$r = $owner->call('GET', "/owner/teacher-codes/{$c['teacher_code']['id']}")['json'];
same([1, [$u['public_id']]], [$r['teacher_code']['uses'], array_column($r['used_by'], 'id')], 'the owner sees who used it');

echo "- codes that do not work: one reply\n";
$once = $make();
$redeem($o->person('first'), $once['code']);
$old = $make();
$o->run('UPDATE teacher_codes SET expires_at = UTC_TIMESTAMP() WHERE id = ?', [$old['teacher_code']['id']]);
$gone = $make();
$r = $owner->call('POST', "/owner/teacher-codes/{$gone['teacher_code']['id']}/revoke", []);
same([200, 'revoked'], [$r['status'], $r['json']['teacher_code']['state']], 'revoking');
$owner->call('POST', "/owner/teacher-codes/{$gone['teacher_code']['id']}/revoke", []);
same(1, $o->audits('owner.code_revoked'), 'twice is once');
$ben = $make(['bound_email' => ' Ben@School.example ']);
$far = $make(['bound_domain' => '@Far.example']);
ok(!str_contains(serialize($o->row('SELECT * FROM teacher_codes WHERE id = ?', [$ben['teacher_code']['id']])), 'chool.example'), 'the address of a tied code is not stored');
$again = $make(['max_uses' => 5]);
$o->flag('parent_approval', 'on');
$forParents = $make(['grants' => 'parent']);
$o->flag('parent_approval', 'off');
$sam = $o->person('sam');
$redeem($sam, $again['code']);
$samId = $o->user('sam')['public_id'];
$owner->call('PATCH', "/owner/users/$samId", ['approval' => 'pending']);
$replies = [];
foreach (['reused' => $once['code'], 'expired' => $old['code'], 'revoked' => $gone['code'], 'wrong' => 'T-AAAA-AAAA', 'not a code' => 'hello', 'other letters' => 'Ω≈ç√∫˜µ≤',
    'for another address' => $ben['code'], 'for another school' => $far['code'], 'for parents' => $forParents['code'], 'used before by this person' => $again['code']] as $what => $code) {
    $o->forgive();
    $r = $redeem($sam, $code);
    $replies[$what] = $r['status'] . "\n" . $r['text'];
    $headers = array_diff_key($r['headers'], ['x-request-id' => 1, 'date' => 1]);
    $replies["$what, headers"] = json_encode($headers);
}
$bodies = array_filter($replies, fn ($k) => !str_ends_with($k, 'headers'), ARRAY_FILTER_USE_KEY);
$heads = array_diff_key($replies, $bodies);
same(["404\n" . '{"error":{"code":"code_invalid","message":"That code did not work. Check it, or wait for approval."}}'], array_values(array_unique($bodies)), 'ten kinds of bad code, byte for byte one reply');
same(1, count(array_unique($heads)), 'with the same headers');
$why = array_column($o->admin->query("SELECT JSON_VALUE(details, '$.why') AS w FROM audit_log WHERE action = 'teacher_code.refused' ORDER BY id DESC LIMIT 10")->fetchAll(), 'w');
same(['used_before', 'wrong_kind', 'wrong_person', 'wrong_person', 'unknown', 'unknown', 'unknown', 'revoked', 'expired', 'used_up'], $why, 'only the audit log knows why');
same('pending', $o->user('sam')['approval'], 'none let the account in');
same([1, 0, 0, 0, 0], array_map(fn ($c) => (int) $o->row('SELECT uses FROM teacher_codes WHERE id = ?', [$c['teacher_code']['id']])['uses'], [$once, $old, $gone, $ben, $far]), 'and none was used up');

echo "- tied codes, for the right person\n";
$b = $o->person('ben');
same(200, $redeem($b, $ben['code'])['status'], 'the address');
$f = $o->person('fay', 'teacher', ['email_domain' => 'staff.far.example', 'hd' => 'far.example']);
same(200, $redeem($f, $far['code'])['status'], 'the school, by its Google Workspace');
$ben2 = $make(['bound_email' => 'loose@school.example']);
same(404, $redeem($o->person('loose', 'teacher', ['email_domain' => null, 'hd' => null]), $ben2['code'])['status'], 'the same address on an account Google does not vouch for');

echo "- denied, parents, students\n";
$many = $make(['max_uses' => 50, 'grants' => 'any']);
$no = $o->person('denied', 'teacher', ['approval' => 'revoked']);
same(404, $redeem($no, $many['code'])['status'], 'a denied adult cannot undo it with a code');
$s = $no->call('GET', '/teacher/approval')['json'];
ok($s['approval'] === 'revoked' && !$s['can_enter_code'] && $s['message'] !== null, 'and is told where they stand');
$p = $o->person('pat', 'parent');
same([Me::WAITING, false, true], [($s = $p->call('GET', '/teacher/approval')['json'])['message'], $s['can_enter_code'], $s['note'] !== null], 'a parent waits, with a note');
same([$redeem($p, $many['code'])['text'], 409], [$redeem($p, 'T-AAAA-AAAA')['text'], $p->last['status']], 'held whatever the code is');
$o->flag('parent_approval', 'on');
same(200, $redeem($p, $many['code'])['status'], 'and let in once the flag is on');
$o->flag('parent_approval', 'off');
$kid = $o->person('kid', 'student');
same([403, 403], [$redeem($kid, $many['code'])['status'], $kid->call('GET', '/teacher/approval')['status']], 'students: not theirs');
same([401, 401], [$redeem($o->browser(), $many['code'])['status'], $o->browser()->call('GET', '/teacher/approval')['status']], 'signed out: no');
same(422, $sam->call('POST', '/teacher/redeem-code', [])['status'], 'no code at all');

echo "- guessing\n";
$o->forgive();
$g = $o->person('guess');
$codes = [];
for ($i = 0; $i < 6; $i++) {
    $codes[] = $redeem($g, 'T-AAAA-AAA' . TeacherCodes::SIGNS[$i])['status'];
}
same([404, 404, 404, 404, 404, 429], $codes, 'five an hour for one account');
same([429, true], [$redeem($g, $many['code'])['status'], $g->last['json']['error']['retry_after'] > 0], 'then a right one waits too');
$o->run("UPDATE rate_limits SET hits = 50 WHERE bucket LIKE 'teacher_code_ip:%'");
same(429, $redeem($o->person('neighbor'), $many['code'])['status'], 'fifty an hour for one network');
$o->forgive();
$rush = $o->together(array_fill(0, 24, [$g, 'POST', '/teacher/redeem-code', ['code' => 'T-AAAA-AAAA']]));
same(['404' => 5, '429' => 19], (function ($n) { ksort($n); return $n; })(array_count_values(array_column($rush, 'status'))), '24 at the same moment: five are answered');
$o->forgive();
for ($i = 0; $i < 7; $i++) {
    same(200, $redeem($o->person("ok$i"), $many['code'])['status'], 'a right one, person ' . $i + 1);
}
same(0, (int) $o->row("SELECT COALESCE(SUM(hits), 0) AS n FROM rate_limits WHERE bucket LIKE 'teacher_code%'")['n'], 'right codes use up no tries');

echo "- the last use, at the same moment\n";
for ($round = 1; $round <= 5; $round++) {
    $one = $make();
    $calls = [];
    foreach (range(1, 4) as $i) {
        $calls[] = [$o->person("race$round-$i"), 'POST', '/teacher/redeem-code', ['code' => $one['code']]];
    }
    $got = array_count_values(array_column($o->together($calls), 'status'));
    ksort($got);
    $in = (int) $o->row("SELECT COUNT(*) AS n FROM users WHERE google_sub LIKE 'seed-ow-race$round-%' AND approval = 'approved'")['n'];
    $row = $o->row('SELECT uses, (SELECT COUNT(*) FROM teacher_code_redemptions WHERE code_id = c.id) AS r FROM teacher_codes c WHERE id = ?', [$one['teacher_code']['id']]);
    same([[200 => 1, 404 => 3], 1, 1, 1], [$got, $in, $row['uses'], $row['r']], "round $round: four try, exactly one is approved");
}
$same = $make(['max_uses' => 5]);
$w = $o->person('twice');
$got = array_column($o->together([[$w, 'POST', '/teacher/redeem-code', ['code' => $same['code']]], [$w, 'POST', '/teacher/redeem-code', ['code' => $same['code']]]]), 'status');
same([true, 1], [in_array(200, $got, true), (int) $o->row('SELECT uses FROM teacher_codes WHERE id = ?', [$same['teacher_code']['id']])['uses']], 'one person pressing twice uses it once');

echo "- what is written down\n";
$seen = $o->logText() . $o->auditText();
ok(strlen($seen) > 3000 && !str_contains($seen, '@') && !str_contains($seen, $plain) && !str_contains($seen, $c['code']) && !str_contains($seen, '"error"'), 'no code and no address in the log or the audit, and no crash');

finish();

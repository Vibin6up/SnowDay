<?php
/* Teacher codes: from "waiting" to being able to make a class, every code that does not work, guessing, and two at once. */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

use SnowDay\Auth\Me;
use SnowDay\Core\{PrivateConfig, Router};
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
$config = PrivateConfig::load(dirname(__DIR__, 2), '');
$otherKey = "$o->folder/other-key.php";
file_put_contents($otherKey, '<?php return ' . var_export(['email_pepper' => str_repeat('k', 40)] + require $o->config, true) . ';');
putenv("SNOWDAY_CONFIG=$otherKey");
$other = PrivateConfig::load(dirname(__DIR__, 2), '');
putenv("SNOWDAY_CONFIG=$o->config");
$unkeyed = [];
foreach (['', 'teacher code|', 'T', 'T-'] as $front) {
    foreach ([$plain, substr($c['code'], 2)] as $text) {
        array_push($unkeyed, hash('sha256', $front . $text, true), hash_hmac('sha256', $front . $text, '', true));
    }
}
ok(strlen($row['code_hash']) === 32 && !str_contains(serialize($row), $plain) && !in_array($row['code_hash'], $unkeyed, true), 'the table has a hash, and not one that a copy of the table is enough to try out');
same([true, false], [$row['code_hash'] === TeacherCodes::hash($plain, $config), $row['code_hash'] === TeacherCodes::hash($plain, $other)], 'another key gives another hash');
same([31, 31, ''], [strlen(TeacherCodes::SIGNS), count(array_unique(str_split(TeacherCodes::SIGNS))), implode('', array_intersect(str_split(TeacherCodes::SIGNS), str_split('01ILO')))], '31 signs, none of them easy to mix up');
same([substr($plain, 4), 'open', 0, 3, 'teacher', 4, null], array_map(fn ($k) => $c['teacher_code'][$k], ['ends_with', 'state', 'uses', 'max_uses', 'grants', 'class_limit', 'bound']), 'the row for the list');
ok(!str_contains($owner->call('GET', '/owner/teacher-codes')['text'], substr($plain, 0, 4) . '-') && !str_contains($owner->last['text'], $plain), 'the list never shows it again');
same($c['teacher_code'], $owner->last['json']['teacher_codes'][0], 'but has the row');
$drawn = [];
for ($i = 0; $i < 60; $i++) {
    $drawn[] = str_replace('-', '', substr($make()['code'], 2));
}
ok(count(array_unique($drawn)) === 60 && array_unique(array_map(strlen(...), $drawn)) === [8], '60 codes: eight signs each, no two alike');
// 480 draws from 31 signs: missing more than three of them happens less than once in a million runs.
ok(count(array_unique(str_split(implode('', $drawn)))) >= 28, 'drawn from the whole alphabet: 31^8, about 8.5 * 10^11 codes');
$r = $owner->call('POST', '/owner/teacher-codes', ['label' => 'for dana@school.example', 'max_uses' => 501, 'class_limit' => 11, 'expires_in_days' => 91, 'grants' => 'owner', 'uses' => 0]);
same([422, ['uses', 'label', 'grants', 'class_limit', 'max_uses', 'expires_in_days']], [$r['status'], array_keys($r['json']['error']['fields'])], 'bad fields, an address in the note, and a field nobody knows');
same(422, $owner->call('POST', '/owner/teacher-codes', ['bound_email' => 'a@b.example', 'bound_domain' => 'b.example'])['status'], 'tied to one thing only');
same([422, ['max_uses']], [($r = $owner->call('POST', '/owner/teacher-codes', ['bound_email' => 'a@b.example', 'max_uses' => 2]))['status'], array_keys($r['json']['error']['fields'])], 'an address has one use');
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
same([Me::PARENT_WAITING, false, true], [($s = $p->call('GET', '/teacher/approval')['json'])['message'], $s['can_enter_code'], $s['note'] !== null], 'a parent waits, with a note');
same([$redeem($p, $many['code'])['text'], 409], [$redeem($p, 'T-AAAA-AAAA')['text'], $p->last['status']], 'held whatever the code is');
$o->flag('parent_approval', 'on');
same(200, $redeem($p, $many['code'])['status'], 'and let in once the flag is on');
$o->flag('parent_approval', 'off');
$kid = $o->person('kid', 'student');
same([403, 403], [$redeem($kid, $many['code'])['status'], $kid->call('GET', '/teacher/approval')['status']], 'students: not theirs');
same([401, 401], [$redeem($o->browser(), $many['code'])['status'], $o->browser()->call('GET', '/teacher/approval')['status']], 'signed out: no');
same(422, $sam->call('POST', '/teacher/redeem-code', [])['status'], 'no code at all');

echo "- guessing\n";
hold_limits();
$o->forgive();
$g = $o->person('guess');
$codes = [];
for ($i = 0; $i < 6; $i++) {
    $codes[] = $redeem($g, 'T-AAAA-AAA' . TeacherCodes::SIGNS[$i])['status'];
}
same([404, 404, 404, 404, 404, 429], $codes, 'five an hour for one account');
same([429, true], [$redeem($g, $many['code'])['status'], $g->last['json']['error']['retry_after'] > 0], 'then a right one waits too');
$counted = fn (int $seconds): int => (int) ($o->row('SELECT hits FROM rate_limits WHERE bucket = ?', ["teacher_code:$seconds:u{$o->user('guess')['id']}"])['hits'] ?? 0);
for ($i = 0; $i < 20; $i++) {
    $redeem($g, 'T-AAAA-AAAA');
}
same([429, 5, 5], [$g->last['status'], $counted(3600), $counted(86400)], '20 more in the same hour are refused, and count for neither the hour nor the day');
$o->run("DELETE FROM rate_limits WHERE bucket LIKE 'teacher_code:3600:%'");
same(200, $redeem($g, $many['code'])['status'], 'so an hour later the right code works');
$g = $o->person('guess2');
$redeem($g, 'T-AAAA-AAAA');
$o->run("UPDATE rate_limits SET hits = 20 WHERE bucket = ?", ["teacher_code:86400:u{$o->user('guess2')['id']}"]);
same(429, $redeem($g, $many['code'])['status'], 'twenty examined and wrong in a day: wait until tomorrow');
$o->run("UPDATE rate_limits SET hits = 299 WHERE bucket LIKE 'teacher_code_ip:%'");
$tries = fn (string $name): int => (int) $o->row('SELECT COALESCE(SUM(hits), 0) AS n FROM rate_limits WHERE bucket LIKE ?', ["teacher_code:%:u{$o->user($name)['id']}"])['n'];
same(200, $redeem($o->person('neighbor1'), $many['code'])['status'], 'one network: the 300th in an hour is answered');
same(404, $redeem($o->person('neighbor2'), 'T-AAAA-AAAA')['status'], 'and as the right one did not count, so is the next');
same([429, 0], [$redeem($o->person('neighbor3'), $many['code'])['status'], $tries('neighbor3')], 'then the network waits, and that costs the account no try');
$o->forgive();
foreach (range(1, 10) as $i) {
    $b = $o->person("clumsy$i");
    foreach (range(1, 5) as $j) {
        $redeem($b, 'T-AAAA-AAAA');
    }
}
same(200, $redeem($o->person('calm'), $many['code'])['status'], 'ten people with five wrong tries each do not stop a teacher beside them');
same([0, 50], [$tries('calm'), (int) $o->row("SELECT SUM(hits) AS n FROM rate_limits WHERE bucket LIKE 'teacher_code_ip:%'")['n']], 'whose right code is counted nowhere');
$o->forgive();
$rush = $o->together(array_fill(0, 24, [$g, 'POST', '/teacher/redeem-code', ['code' => 'T-AAAA-AAAA']]));
// The limiter adds first and reads after, so tries that cross each other may count one another: fewer than five, never more.
$n = array_count_values(array_column($rush, 'status'));
$answered = $n[404] ?? 0;
ok($answered >= 1 && $answered <= 5 && ($n[429] ?? 0) === 24 - $answered, '24 at the same moment: at most five are answered, the rest wait', $n);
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
sort($got);
same([[200, 409], 0], [$got, $tries('twice')], 'the second press hears "approved already", and neither is a wrong try');
same(401, $redeem((function () use ($o): Browser { $b = $o->person('pausing'); $o->run("UPDATE users SET status = 'suspended' WHERE google_sub = 'seed-ow-pausing'"); return $b; })(), $many['code'])['status'], 'a paused adult has no session to enter one with');

echo "- what is written down\n";
$seen = $o->logText() . $o->auditText();
ok(strlen($seen) > 3000 && !str_contains($seen, '@') && !str_contains($seen, $plain) && !str_contains($seen, $c['code']) && !str_contains($seen, '"error"'), 'no code and no address in the log or the audit, and no crash');

finish();

<?php
/* The owner's schools (finding A3), the marks on a person's row, and the Health card (B6).
   Usage: SNOWDAY_DEV_NAME=<name> php server/tests/owner/schools_test.php */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

$o = new Office();
$owner = $o->signIn('seed-owner');
$book = fn (): array => array_column($owner->call('GET', '/owner/schools')['json']['schools'], null, 'name');
$rules = fn (): array => array_column($owner->call('GET', '/owner/domain-rules')['json']['rules'], null, 'domain');
$text = fn (array $r): array => [$r['status'], $r['json']['error']['code'] ?? null];

echo "- a school with two endings that look nothing alike\n";
$r = $owner->call('POST', '/owner/schools', ['name' => ' Pine Valley ']);
same([201, 'Pine Valley', 0], [$r['status'], $r['json']['school']['name'], $r['json']['school']['endings']], 'made');
$pine = $r['json']['school']['id'];
same([[422, 'invalid'], [422, 'invalid'], [422, 'invalid'], [422, 'invalid']], array_map(fn ($b) => $text($owner->call('POST', '/owner/schools', $b)), [['name' => 'pine valley'], ['name' => ' '], ['name' => 'a@b.example'], ['name' => 'X', 'id' => 4]]), 'twice, without a name, with an address, with more');
$r = $owner->call('POST', '/owner/domain-rules', ['domain' => 'pv-staff.example', 'outcome' => 'staff_approved', 'school' => $pine, 'confirm' => true]);
same([201, ['id' => $pine, 'name' => 'Pine Valley']], [$r['status'], $r['json']['rule']['school'] ?? null], 'the staff ending');
$owner->call('POST', '/owner/domain-rules', ['domain' => 'students-pv.example', 'outcome' => 'student', 'school' => $pine, 'confirm' => true]);
same(2, $book()['Pine Valley']['endings'], 'and the students’: one school');
same(422, $owner->call('POST', '/owner/domain-rules', ['domain' => 'y.example', 'outcome' => 'student', 'school' => '999999'])['status'], 'a school that is not there');

echo "- without a school named\n";
$owner->call('POST', '/owner/domain-rules', ['domain' => 'oak.example', 'outcome' => 'staff', 'confirm' => true]);
$owner->call('POST', '/owner/domain-rules', ['domain' => 'student.oak.example', 'outcome' => 'student', 'confirm' => true]);
same(['oak.example', 'oak.example'], [$rules()['oak.example']['school']['name'], $rules()['student.oak.example']['school']['name']], 'endings of one family of names find each other');
$owner->call('POST', '/owner/domain-rules', ['domain' => 'bad.example', 'outcome' => 'blocked', 'confirm' => true]);
same(null, $rules()['bad.example']['school'], 'a blocked one is in no school');
$oak = $book()['oak.example']['id'];
$r = $owner->call('PATCH', "/owner/schools/$oak", ['name' => 'Oak Hill']);
same([200, 'Oak Hill', 'Oak Hill'], [$r['status'], $r['json']['school']['name'], $rules()['oak.example']['school']['name']], 'given its real name');
$r = $owner->call('PATCH', '/owner/domain-rules/' . $rules()['student.oak.example']['id'], ['school' => $pine]);
same([200, 'Pine Valley'], [$r['status'], $r['json']['rule']['school']['name']], 'an ending moves to another school, without a question');
$owner->call('PATCH', '/owner/domain-rules/' . $rules()['student.oak.example']['id'], ['note' => 'moved', 'outcome' => 'blocked', 'confirm' => true]);
same(null, $rules()['student.oak.example']['school'], 'and leaves it when it is blocked');
same([409, 'school_in_use'], $text($owner->call('DELETE', "/owner/schools/$oak", [])), 'a school with an ending stays');
$owner->call('DELETE', '/owner/domain-rules/' . $rules()['oak.example']['id'], []);
same([204, false], [$owner->call('DELETE', "/owner/schools/$oak", [])['status'], isset($book()['Oak Hill'])], 'an empty one can go');

foreach (['Rev A' => 'a.rev.example', 'Rev B' => 'b.rev.example'] as $name => $domain) {
    $id = $owner->call('POST', '/owner/schools', ['name' => $name])['json']['school']['id'];
    $owner->call('POST', '/owner/domain-rules', ['domain' => $domain, 'outcome' => 'student', 'school' => $id, 'confirm' => true]);
}
$r = $owner->call('POST', '/owner/domain-rules', ['domain' => 'rev.example', 'outcome' => 'staff', 'confirm' => true]);
same([422, ['school'], false], [$r['status'], array_keys($r['json']['error']['fields']), isset($rules()['rev.example'])], 'an ending that fits two schools: which one? Nothing is saved');
same('Rev B', $owner->call('POST', '/owner/domain-rules', ['domain' => 'rev.example', 'outcome' => 'staff', 'confirm' => true, 'school' => $id])['json']['rule']['school']['name'], 'said: that one');

echo "- who waits: is the address one of the owner's staff endings?\n";
$o->person('w1', 'teacher', ['approval' => 'pending', 'hd' => 'pv-staff.example', 'email_domain' => 'pv-staff.example']);
$o->person('w2', 'teacher', ['approval' => 'pending', 'hd' => 'stranger.example', 'email_domain' => 'stranger.example']);
$o->person('w3', 'teacher', ['approval' => 'pending', 'hd' => null, 'email_domain' => 'pv-staff.example']);
$waits = array_column($owner->call('GET', '/owner/pending')['json']['pending'], 'staff_ending', 'id');
same([true, false, false], array_map(fn ($w) => $waits[$o->user($w)['public_id']], ['w1', 'w2', 'w3']), 'only a school account on exactly that ending');

echo "- the mark on a teacher's row\n";
$o->person('priv', 'teacher', ['approval' => 'approved', 'hd' => null, 'email_domain' => 'home.example']);
$o->person('staff', 'teacher', ['approval' => 'approved', 'hd' => 'pv-staff.example', 'email_domain' => 'pv-staff.example']);
$o->person('mum', 'parent', ['approval' => 'approved', 'hd' => null, 'email_domain' => 'home.example']);
$id = fn (string $who): string => '/owner/users/' . $o->user($who)['public_id'];
$acc = fn (string $who): array => $owner->call('GET', $id($who))['json']['account'];
same([['id' => null, 'names' => []], ['id' => null, 'names' => ['Pine Valley']], null], [$acc('priv')['school'], $acc('staff')['school'], $acc('mum')['school']], 'nobody said; through the ending; a parent has none');
$r = $owner->call('PATCH', $id('priv'), ['school' => $pine]);
same([200, ['id' => $pine, 'names' => ['Pine Valley']]], [$r['status'], $r['json']['account']['school']], 'marked');
same(1, $book()['Pine Valley']['teachers'], 'the school counts one marked teacher');
$found = array_column($owner->call('POST', '/owner/users/find', ['role' => 'teacher'])['json']['accounts'], null, 'id');
same(['Pine Valley'], $found[$o->user('priv')['public_id']]['school']['names'] ?? null, 'the list shows it too');
same([[422, 'invalid'], [422, 'invalid'], [422, 'invalid'], [422, 'invalid']], [$text($owner->call('PATCH', $id('mum'), ['school' => $pine])), $text($owner->call('PATCH', $id('priv'), ['home_classes' => true])),
    $text($owner->call('PATCH', $id('priv'), ['school' => 7])), $text($owner->call('PATCH', $id('priv'), ['role' => 'student', 'school' => $pine]))], 'not a parent, no home for a teacher, no other kinds of value, not on the way to a student');
$r = $owner->call('PATCH', $id('priv'), ['school' => null]);
same(['id' => null, 'names' => []], $r['json']['account']['school'], 'taken away');
$owner->call('PATCH', $id('priv'), ['school' => $pine]);
$owner->call('PATCH', $id('priv'), ['role' => 'parent', 'approval' => 'pending']);
same([], $o->row('SELECT * FROM school_people WHERE user_id = ?', [$o->user('priv')['id']]), 'a new role takes the mark along');
$r = $owner->call('PATCH', $id('priv'), ['role' => 'teacher', 'approval' => 'approved', 'school' => $pine]);
same([200, 'approved', 'Pine Valley'], [$r['status'], $r['json']['account']['approval'], $r['json']['account']['school']['names'][0] ?? null], 'approve and mark in one step, as the waiting list does');

echo "- a parent's classes at home\n";
same(false, $acc('mum')['home_classes'], 'closed');
same(true, $owner->call('PATCH', $id('mum'), ['home_classes' => true])['json']['account']['home_classes'], 'opened for this one');
same(false, $owner->call('PATCH', $id('mum'), ['home_classes' => false])['json']['account']['home_classes'], 'and closed again');
same(4, (int) $o->row("SELECT COUNT(*) AS n FROM audit_log WHERE action IN ('owner.school_marked', 'owner.home_classes') AND target_id IN (?, ?) AND id > 0", [$o->user('mum')['id'], $o->user('priv')['id']])['n'] - 2, 'every change of a mark is in the log');

echo "- the endings that were there before migration 0013\n";
$o->run('DELETE FROM domain_rules');
$o->run('DELETE FROM schools');
foreach ([['elm.example', 'staff', null], ['student.elm.example', 'student', null], ['elm.example', 'student', '\d+'], ['students-ash.example', 'student', null], ['no.example', 'blocked', null], ['welm.example', 'student', null]] as $r) {
    $o->run('INSERT INTO domain_rules (domain, outcome, local_pattern, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', $r);
}
preg_match_all('/^INSERT INTO school(?:s|_endings) .*?;/ms', (string) file_get_contents(dirname(__DIR__, 2) . '/migrations/0013_pilot_schools.sql'), $m);
same(2, count($m[0]), 'its two statements');
array_map($o->run(...), $m[0]);
$got = array_map(fn ($r) => "$r[domain] $r[outcome]: " . ($r['school']['name'] ?? '-'), $owner->call('GET', '/owner/domain-rules')['json']['rules']);
sort($got);
same(['elm.example staff: elm.example', 'elm.example student: elm.example', 'no.example blocked: -', 'student.elm.example student: elm.example', 'students-ash.example student: students-ash.example', 'welm.example student: welm.example'], $got, 'none lost: one family of names is one school, the others are their own');

echo "- the Health card\n";
$kv = fn (string $k, string $v) => $o->run('REPLACE INTO app_kv VALUES (?, ?, UTC_TIMESTAMP())', [$k, $v]);
$kept = $o->admin->query("SELECT * FROM app_kv WHERE k LIKE 'cron.%' OR k LIKE 'nightly.%'")->fetchAll();
$o->run("DELETE FROM app_kv WHERE k LIKE 'cron.%' OR k LIKE 'nightly.%'");
$h = $owner->call('GET', '/owner/health')['json'];
same([['nightly', 'never', null], ['backup', 'never', null]], array_map(fn ($j) => [$j['job'], $j['state'], $j['at']], $h['jobs']), 'before the first night');
$kv('cron.nightly', (string) (time() - 40 * 3600));
$kv('cron.backup', (string) (time() - 3600));
$kv('nightly.runs', json_encode([['at' => time() - 7200, 'ok' => false, 'steps' => ['old answers' => ['ok' => true, 'answers' => 3], 'coin check' => ['ok' => false, 'error' => 'secret words']]]]));
$r = $owner->call('GET', '/owner/health');
same([['nightly', 'late'], ['backup', 'ok']], array_map(fn ($j) => [$j['job'], $j['state']], $r['json']['jobs']), 'one is late, one is well');
same(['coin check'], $r['json']['jobs'][0]['failed'], 'which part failed');
ok(!str_contains($r['text'], 'secret words'), 'and never the text of its error');
$kid = $o->person('kid', 'student');
$o->run("INSERT INTO sync_flags (user_id, eid, kind, reasons, enforced, amount, occurred_at, received_at) VALUES (?, UNHEX(REPEAT('cd', 16)), 'coins', 'over_minute,over_day', 0, 400, UTC_TIMESTAMP(), UTC_TIMESTAMP())", [$o->user('kid')['id']]);
$o->run("INSERT INTO client_errors (build, sig, message, ua_family, seen, first_at, last_at) VALUES ('ow-test', 'owowowow', 'TypeError: x is not a function', 'ChromeOS Chrome 142', 3, UTC_TIMESTAMP(), UTC_TIMESTAMP())");
$h = $owner->call('GET', '/owner/health')['json'];
$u = array_values(array_filter($h['unlikely'], fn ($x) => $x['student']['id'] === $o->user('kid')['public_id']))[0] ?? null;
same(['coins', ['over_minute', 'over_day'], true, 400], [$u['kind'] ?? null, $u['reasons'] ?? null, $u['counted'] ?? null, $u['amount'] ?? null], 'an unlikely event: what, why, and that it counted all the same');
same([3, 'ChromeOS Chrome 142'], [($c = array_values(array_filter($h['crashes'], fn ($c) => $c['build'] === 'ow-test'))[0] ?? [])['seen'] ?? null, $c['browser'] ?? null], 'a fault of the game');
$o->run("DELETE FROM client_errors WHERE build = 'ow-test'");
$o->run("DELETE FROM app_kv WHERE k LIKE 'cron.%' OR k LIKE 'nightly.%'");
foreach ($kept as $row) {
    $kv($row['k'], $row['v']);
}
finish();

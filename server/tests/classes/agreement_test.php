<?php
/* A class at home (PLAT-80): nobody is let in, gets pictures or plays there without the parent's agreement, and taking it back ends the
   playing and removes what was collected. School classes are as they were.
   Usage: SNOWDAY_DEV_NAME=<name> php server/tests/classes/agreement_test.php */
declare(strict_types=1);
require __DIR__ . '/../roster/helpers.php';
require_once __DIR__ . '/../../bin/data/load.php';

use SnowDay\Bin\{ChildData, Deletions, Nightly};
use SnowDay\Classes\Agreement;
use SnowDay\Core\{Db, PrivateConfig};

$s = roster_school();
$folder = sys_get_temp_dir() . '/snowday-agree-' . bin2hex(random_bytes(6));
mkdir($folder, 0700);
// A private folder of its own, so that deletions.log of this copy stays as it is. "home_classes": as if the privacy page had its part (Agreement::isOpen).
$google = new PretendGoogle('k1');
file_put_contents("$folder/config.php", '<?php return ' . var_export(['google_client_id' => CLIENT_ID, 'google_keys' => $google->keySet(), 'home_classes' => true] + (require $s->config), true) . ';');
putenv("SNOWDAY_CONFIG=$folder/config.php");
$last = (int) $s->row('SELECT COALESCE(MAX(id), 0) AS n FROM parent_agreements')['n'];
register_shutdown_function(function () use ($s, $folder, $last): void {
    // A picture child whose agreement was taken back is in no class, so nobody else finds them.
    $s->run("DELETE FROM users WHERE auth_type = 'roster' AND id IN (SELECT child_no FROM parent_agreements WHERE id > $last)");
    $s->run("DELETE FROM parent_agreements WHERE id > $last");
    exec('rm -rf ' . escapeshellarg($folder));
});
$db = new Db(PrivateConfig::load(dirname(__DIR__, 2), ''));
$s->flag('parent_approval', 'on');

$tick = ['version' => Agreement::VERSION, 'guardian' => true];
/** The web calls go through the App in this process, with the config above. */
$in = fn (string $who): Pad => as_pad($s->signIn("seed-tc-$who"));
$parent = function (string $who, array $more = []) use ($s, $in): Pad {
    $s->person($who, 'parent', $more + ['display_name' => 'Pat H.']);
    return $in($who);
};
$class = function (Pad $p, string $name, array $more = []): array {
    $c = $p->call('POST', '/teacher/classes', $more + ['name' => $name, 'grade' => 1, 'login_mode' => 'both'])['json'];
    return $c + ['at' => "/teacher/classes/{$c['id']}"];
};
$add = fn (Pad $p, array $c, string $names, ?array $lines): array => $p->call('POST', "$c[at]/roster/paste", ['names' => $names,
    'students' => $p->call('GET', "$c[at]/students")['json']['students'] ? count($p->call('GET', "$c[at]/students")['json']['students']) : 0] + ($lines === null ? [] : ['agreement' => $tick + ['lines' => $lines]]));
$list = fn (Pad $p, array $c): array => $p->call('GET', "$c[at]/agreements")['json'];
$rows = fn (int $child): array => array_map(fn ($r) => [(bool) $r['withdrawn_at'], (bool) $r['keep_until']], $s->admin->query("SELECT withdrawn_at, keep_until FROM parent_agreements WHERE child_no = $child ORDER BY id")->fetchAll());
$users = fn (): int => (int) $s->row('SELECT COUNT(*) AS n FROM users')['n'];
$idOf = fn (string $public): int => (int) ($s->row('SELECT id FROM users WHERE public_id = ?', [$public])['id'] ?? 0);

echo "- closed until the privacy page speaks of classes at home\n";
$config = "$folder/config.php";
$as = function (bool $open) use ($config): void {
    putenv('SNOWDAY_CONFIG=' . ($open ? $config : dirname($config) . '/closed.php'));
};
file_put_contents("$folder/closed.php", '<?php return ' . var_export(array_diff_key(require $config, ['home_classes' => 1]), true) . ';');
/** The App of the test keeps its config, so each side is asked in a process of its own. */
$ask = function (bool $open, string $who, string $method, string $path, array $body = []) use ($config): array {
    $code = 'require ' . var_export(dirname(__DIR__) . '/roster/helpers.php', true) . '; [$c, $s] = json_decode($argv[1], true); $p = new Pad(); [$p->cookies, $p->csrf] = [$c, $s]; echo json_encode(array_intersect_key($p->call($argv[2], $argv[3], json_decode($argv[4], true)), ["status" => 1, "json" => 1]));';
    global $s, $in;
    $p = $in($who);
    exec('SNOWDAY_CONFIG=' . escapeshellarg($open ? $config : dirname($config) . '/closed.php') . ' ' . implode(' ', array_map(escapeshellarg(...), [PHP_BINARY, '-r', $code, '--', json_encode([$p->cookies, $p->csrf]), $method, $path, json_encode($body)])), $out);
    return json_decode(implode('', $out), true) ?? ['status' => 0, 'json' => $out];
};
$pat = $parent('shut');
$shut = $class($pat, 'Shut Room');
$s->person('sid', 'student', ['display_name' => 'Sid B.']);
$s->run("INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES (?, ?, 'pending', UTC_TIMESTAMP())", [$s->idOf($shut), $s->user('sid')['id']]);
$sidAt = "$shut[at]/students/{$s->user('sid')['public_id']}";
$paste = ['names' => 'Ivy Fox', 'students' => 0, 'agreement' => $tick + ['lines' => [1]]];
$was = $users();
$r = $ask(false, 'shut', 'GET', "$shut[at]/agreements")['json'];
same([true, false, false], [$r['needed'], $r['open'], $r['can_add']], 'closed, with "parents can be approved" on: the page is told');
same([[409, 'home_closed'], [409, 'home_closed'], [409, 'home_closed']], [said($ask(false, 'shut', 'POST', "$sidAt/agreement", $tick)), said($ask(false, 'shut', 'POST', "$sidAt/admit")), said($ask(false, 'shut', 'POST', "$shut[at]/roster/paste", $paste))],
    'no agreement, nobody let in, nobody added');
$s->person('typer', 'student', ['display_name' => 'Tia B.']);
same([[403, 'joining_locked'], []], [said($ask(false, 'typer', 'POST', '/me/class/join', ['code' => $shut['code']])), $s->enrollment($shut, 'typer')], 'and a class code stores nothing');
same([$was + 1, 0], [$users(), (int) $s->row("SELECT COUNT(*) AS n FROM parent_agreements WHERE id > $last")['n']], 'no child and no agreement came of it');
$s->run('INSERT INTO parent_agreements (parent_no, child_no, policy_version, made_player, agreed_at) VALUES (?, ?, 1, 0, UTC_TIMESTAMP())', [$s->user('shut')['id'], $s->user('sid')['id']]);
same([null, [409, 'agreement_needed']], [array_column($ask(true, 'shut', 'GET', "$shut[at]/agreements")['json']['students'], 'agreement')[0], said($ask(true, 'shut', 'POST', "$sidAt/admit"))], 'an agreement to version 1, the page without the part, counts for nothing when it opens');
same([409, 'policy_changed'], said($ask(true, 'shut', 'POST', "$sidAt/agreement", ['version' => 1, 'guardian' => true])), 'and none can be given to it');
same([200, 200], [$ask(true, 'shut', 'POST', "$sidAt/agreement", $tick)['status'], $ask(true, 'shut', 'POST', "$sidAt/admit")['status']], 'open: the same calls go through');
same([200, 'active'], [$ask(false, 'sid', 'GET', '/me')['status'], $s->enrollment($shut, 'sid')['status']], 'closed again: who is in plays on');
$staging = ['env' => 'staging', 'origins' => ['https://x.example'], 'cookie' => ['secure' => true]] + require $config;
file_put_contents("$folder/staging.php", '<?php return ' . var_export($staging, true) . ';');
exec('SNOWDAY_CONFIG=' . escapeshellarg("$folder/staging.php") . ' ' . escapeshellarg(PHP_BINARY) . ' -r ' . escapeshellarg('require ' . var_export(dirname(__DIR__) . '/roster/helpers.php', true) . '; var_export(SnowDay\Classes\Agreement::isOpen(roster_app()));'), $said);
same(['false'], $said, 'the setting of the tests opens nothing on a real site');
$as(true);

$before = (int) $s->row('SELECT MAX(id) AS n FROM parent_agreements')['n'];
echo "- a list of names, in a class at home\n";
$pat = $parent('pat');
$den = $class($pat, 'Den Room');
same(['needed' => true, 'open' => true, 'can_agree' => true, 'can_add' => true, 'version' => Agreement::VERSION, 'students' => [], 'withdrawn' => []], $list($pat, $den), 'nobody has been agreed for');
$was = $users();
$r = $pat->call('POST', "$den[at]/roster/paste", ['names' => "Ivy Fox\nMax Fox", 'dry_run' => true]);
same([200, ['Ivy F.', 'Max F.'], $was], [$r['status'], array_column($r['json']['names'], 'display_name'), $users()], 'the preview works, and stores nothing');
$r = $add($pat, $den, "Ivy Fox\nMax Fox", null);
same([409, 'agreement_needed', ['line_1', 'line_2']], [...said($r), array_keys($r['json']['error']['fields'])], 'no agreement: refused, for each child');
$r = $add($pat, $den, "Ivy Fox\nMax Fox", [1]);
same([409, 'agreement_needed', ['line_2']], [...said($r), array_keys($r['json']['error']['fields'])], 'agreed for one of two: none is made');
foreach (['another version' => [['version' => 99] + $tick, 409, 'policy_changed'], 'no version' => [['guardian' => true], 422, 'invalid'], 'not the guardian' => [['guardian' => false] + $tick, 422, 'invalid'], 'the guardian in words' => [['guardian' => 'yes'] + $tick, 422, 'invalid'],
    'a version in words' => [['version' => '1'] + $tick, 422, 'invalid']] as $what => [$sent, $status, $code]) {
    same([$status, $code], said($pat->call('POST', "$den[at]/roster/paste", ['names' => 'Ivy Fox', 'students' => 0, 'agreement' => $sent + ['lines' => [1]]])), "refused: $what");
}
same([409, 'agreement_needed'], said($pat->call('POST', "$den[at]/roster/paste", ['names' => 'Ivy Fox', 'students' => 0, 'agreement' => $tick + ['lines' => ['1', true, null]]])), 'a line in words is no tick');
same([$was, 0], [$users(), (int) $s->row("SELECT COUNT(*) AS n FROM parent_agreements WHERE id > $before")['n']], 'and after all that nothing is stored: no child, no agreement');
$r = $add($pat, $den, "Ivy Fox\nMax Fox", [1, 2]);
same([201, $was + 2], [$r['status'], $users()], 'agreed for both: both are made');
$l = $list($pat, $den);
same([['Ivy F.', 'active', Agreement::VERSION], ['Max F.', 'active', Agreement::VERSION]], array_map(fn ($x) => [$x['display_name'], $x['status'], $x['agreement']['version']], $l['students']), 'the list has an agreement for each');
$ivy = $idOf($l['students'][0]['id']);
$record = $s->row('SELECT * FROM parent_agreements WHERE child_no = ?', [$ivy]);
same(['id', 'parent_no', 'child_no', 'policy_version', 'made_player', 'agreed_at', 'withdrawn_at', 'keep_until'], array_keys($record), 'what is stored: two account numbers, the version, the times, and that the player was made with it');
same([(int) $s->user('pat')['id'], $ivy, Agreement::VERSION, 1, null, null], [$record['parent_no'], $record['child_no'], $record['policy_version'], $record['made_player'], $record['withdrawn_at'], $record['keep_until']], 'who, for whom, which version');
$cards = cards($pat, $den['at']);
$kid = new Pad();
same(200, $kid->signIn($den['code'], 'Ivy F.', $cards['Ivy F.']['pictures'])['status'], 'she signs in with her card');

echo "- the pilot fence is as it was\n";
$out = $parent('out', ['hd' => null, 'email_domain' => 'gmail.com']);
$oc = $class($out, 'Out Room');
same([[403, 'school_not_open'], false, true], [said($add($out, $oc, 'Kit Fox', [1])), $list($out, $oc)['can_add'], $list($out, $oc)['needed']], 'a parent with an outside account adds nobody, also with an agreement, and the page knows it');
$far = as_pad($s->person('far', 'teacher', ['hd' => 'other.example', 'email_domain' => 'other.example']));

echo "- a child who types the class code\n";
$s->person('sam', 'student', ['display_name' => 'Sam O.']);
$sam = $in('sam');
$r = $sam->call('POST', '/me/class/join', ['code' => $den['code']]);
same([202, 'waiting'], said($r), 'the class is open to everybody with the code, but the child waits');
same([202, 'waiting'], said($sam->call('POST', '/me/class/join', ['code' => $den['code']])), 'also the second time');
$samId = (int) $s->user('sam')['id'];
same([['class_id' => $s->idOf($den), 'status' => 'pending']], $s->admin->query("SELECT class_id, status FROM enrollments WHERE user_id = $samId")->fetchAll(), 'stored: the request, nothing else');
same([], $rows($samId), 'no agreement yet');
$samAt = "$den[at]/students/{$s->user('sam')['public_id']}";
same([[409, 'agreement_needed'], [409, 'agreement_needed'], [409, 'agreement_needed'], [409, 'agreement_needed']], [said($pat->call('GET', "$samAt/settings")), said($pat->call('PATCH', "$samAt/settings", ['set' => ['qCount' => 4]])), said($pat->call('PATCH', $samAt, ['display_name' => 'Sam X.'])), said($pat->call('POST', "$samAt/move", ['to_class' => 'x']))],
    'and the parent reads and changes nothing about him before');
$who = array_values(array_filter($list($pat, $den)['students'], fn ($x) => $x['display_name'] === 'Sam O.'))[0];
same(['pending', null], [$who['status'], $who['agreement']], 'the parent sees who waits');
$sid = "$den[at]/students/{$who['id']}";
same([409, 'agreement_needed'], said($pat->call('POST', "$sid/admit", [])), 'letting in without an agreement is refused');
same('pending', $s->enrollment($den, 'sam')['status'], 'and changes nothing');
foreach (['nothing' => [], 'no tick' => ['version' => 2], 'something else' => $tick + ['name' => 'x']] as $what => $body) {
    same([422, 'invalid'], said($pat->call('POST', "$sid/agreement", $body)), "an agreement with $what is refused");
}
same([409, 'policy_changed'], said($pat->call('POST', "$sid/agreement", ['version' => 3, 'guardian' => true])), 'nor to a version that is not the one of now');
same([200, Agreement::VERSION], [($r = $pat->call('POST', "$sid/agreement", $tick))['status'], $r['json']['agreement']['version']], 'the parent agrees');
$pat->call('POST', "$sid/agreement", $tick);
same([[false, false]], $rows($samId), 'pressed twice: one row');
same('pending', $s->enrollment($den, 'sam')['status'], 'agreeing lets nobody in');
same([200, 'active'], [($r = $pat->call('POST', "$sid/admit", []))['status'], $r['json']['student']['status']], 'now letting in works');
same(200, $sam->call('GET', '/me')['status'], 'and he plays');

echo "- who may agree\n";
$s->person('helper', 'parent');
$s->person('looker', 'teacher');
$helper = $in('helper');
$looker = $in('looker');
foreach (['helper' => 'coteacher', 'looker' => 'viewer'] as $name => $as) {
    $s->run("INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES (?, ?, ?, UTC_TIMESTAMP())", [$s->idOf($den), $s->user($name)['id'], $as]);
}
$s->person('kim', 'student', ['display_name' => 'Kim L.']);
$kim = $in('kim');
$kim->call('POST', '/me/class/join', ['code' => $den['code']]);
$kimId = (int) $s->user('kim')['id'];
$kimAt = "$den[at]/students/{$s->user('kim')['public_id']}";
foreach (['a co-teacher, a parent as well' => $helper, 'a colleague who may look' => $looker] as $what => $p) {
    same([200, true, false, []], [$p->call('GET', "$den[at]/agreements")['status'], ($x = $list($p, $den))['needed'], $x['can_agree'], $x['withdrawn']], "$what sees the list and may not agree");
    same([[403, 'forbidden'], [403, 'forbidden']], [said($p->call('POST', "$kimAt/agreement", $tick)), said($p->call('DELETE', "$sid/agreement", ['confirm' => 'Sam O.']))], 'neither give nor take back');
}
same([403, 'only_the_parent'], said($add($helper, $den, 'Zed Oak', [1])), 'a co-teacher adds no child, with a tick of their own either');
same([409, 'agreement_needed'], said($helper->call('POST', "$kimAt/admit", [])), 'and lets nobody in');
same([], $rows($kimId), 'nothing was written');
same([404, 'not_found'], said($far->call('POST', "$kimAt/agreement", $tick)), 'a stranger finds no such class');
$s->run('DELETE FROM class_staff WHERE class_id = ? AND staff_role <> ?', [$s->idOf($den), 'owner']);

echo "- an agreement whose request ended\n";
$ask3 = function (string $name, callable $end) use ($s, $in, $den, $pat, $tick, $rows): array {
    $s->person($name, 'student', ['display_name' => 'Eve F.']);
    $child = $in($name);
    $child->call('POST', '/me/class/join', ['code' => $den['code']]);
    $at = "$den[at]/students/{$s->user($name)['public_id']}";
    $pat->call('POST', "$at/agreement", $tick);
    $end($child, $at);
    return $rows((int) $s->user($name)['id']);
};
$elm = as_pad($s->person('elma', 'teacher'));
$ec = $class($elm, 'Elm Room');
same([[true, false]], $ask3('went', fn (Pad $c) => $c->call('POST', '/me/class/join', ['code' => $ec['code']])), 'the child joined a school class instead: it ends, and cannot let the child in later');
same([[true, false]], $ask3('nono', fn (Pad $c, string $at) => $pat->call('POST', "$at/remove", [])), 'the parent said no after all: the same');
same([[true, false]], $ask3('late', function (Pad $c, string $at) use ($s, $db, $den): void {
    $s->run("UPDATE enrollments SET joined_at = '2026-01-01' WHERE user_id = ?", [$s->user('late')['id']]);
    SnowDay\Classes\Work::run($db, fn ($db) => SnowDay\Classes\Enrollments::dropRequest($db, $s->idOf($den), (int) $s->user('late')['id']));
}), 'and when nobody answered in time');

echo "- moving between classes\n";
$tess = as_pad($s->person('tess', 'teacher'));
$pine = $class($tess, 'Pine Room', ['login_mode' => 'both']);
same(['needed' => false, 'open' => false, 'can_agree' => false, 'can_add' => false, 'version' => Agreement::VERSION, 'students' => [], 'withdrawn' => []], $list($tess, $pine), 'a school class needs no agreement');
same([[422, 'invalid'], 201], [said($tess->call('POST', "$pine[at]/roster/paste", ['names' => 'Lou Elm', 'students' => 0, 'agreement' => $tick + ['lines' => [1]]])), $tess->call('POST', "$pine[at]/roster/paste", ['names' => 'Lou Elm', 'students' => 0])['status']], 'and its list is pasted as always');
same([409, 'not_a_home_class'], said($tess->call('POST', "$pine[at]/students/{$tess->call('GET', "$pine[at]/students")['json']['students'][0]['id']}/agreement", $tick)), 'nor can one be given there');
$s->person('ned', 'student', ['display_name' => 'Ned P.']);
$ned = $in('ned');
same([200, 'joined'], said($ned->call('POST', '/me/class/join', ['code' => $pine['code']])), 'a child joins a school class at once');
$nedId = (int) $s->user('ned')['id'];
$s->run("INSERT INTO answer_events (user_id, eid, occurred_at, local_day, class_id, skill_key, subject, question_grade, correct_first, game_id, received_at)
    SELECT ?, UNHEX(MD5('pine')), UTC_TIMESTAMP(), UTC_DATE(), ?, MIN(skill_key), 'math', 3, 1, 'sled', UTC_TIMESTAMP() FROM skills", [$nedId, $s->idOf($pine)]);
$move = fn (Pad $b, string $code): array => isset(($r = $b->call('POST', '/me/class/join', ['code' => $code]))['json']['error']['fields']['token'])
    ? $b->call('POST', '/me/class/join', ['code' => $code, 'confirm_move' => $r['json']['error']['fields']['token']]) : $r;
same([403, 'family_code'], said($move($ned, $den['code'])), 'and stays there (family_test.php)');
$tess->call('POST', "$pine[at]/students/{$s->user('ned')['public_id']}/remove", []);
$ned = $in('ned');
same([202, 'waiting'], said($move($ned, $den['code'])), 'taken out by the teacher, he asks to go home');
$nedAt = "$den[at]/students/{$s->user('ned')['public_id']}";
$pat->call('POST', "$nedAt/agreement", $tick);
same([200, 'removed', 'active'], [$pat->call('POST', "$nedAt/admit", [])['status'], $s->enrollment($pine, 'ned')['status'], $s->enrollment($den, 'ned')['status']], 'agreed and let in');
// A teacher who shares the class at home as a helper cannot carry a child over either.
$s->run("INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES (?, ?, 'coteacher', UTC_TIMESTAMP())", [$s->idOf($den), $s->user('tess')['id']]);
$lou = $tess->call('GET', "$pine[at]/students")['json']['students'][0]['id'];
same([[409, 'in_school_class'], 'active'], [said($tess->call('POST', "$pine[at]/students/$lou/move", ['to_class' => $den['id']])), $s->row('SELECT status FROM enrollments WHERE user_id = ?', [$idOf($lou)])['status']], "a teacher's own move into it is refused, and the child stays");
$s->run('DELETE FROM class_staff WHERE class_id = ? AND staff_role <> ?', [$s->idOf($den), 'owner']);
$loft = $class($pat, 'Loft Room');
same(200, $pat->call('POST', "$den[at]/students/{$l['students'][1]['id']}/move", ['to_class' => $loft['id']])['status'], "between two classes of the same parent the agreement holds");

echo "- taking it back\n";
$answer = fn (int $child, array $c, string $x) => $s->run("INSERT INTO answer_events (user_id, eid, occurred_at, local_day, class_id, skill_key, subject, question_grade, correct_first, game_id, received_at)
    SELECT ?, UNHEX(MD5(?)), UTC_TIMESTAMP(), UTC_DATE(), ?, MIN(skill_key), 'math', 3, 1, 'sled', UTC_TIMESTAMP() FROM skills", [$child, $x, $s->idOf($c)]);
$answer($ivy, $den, 'ivy');
$answer($nedId, $den, 'ned');
$ivyAt = "$den[at]/students/{$l['students'][0]['id']}";
same([422, 'invalid'], said($pat->call('DELETE', "$ivyAt/agreement", ['confirm' => 'Ivy'])), 'the name must be typed');
same([409, 'no_agreement'], said($pat->call('DELETE', "$kimAt/agreement", ['confirm' => 'Kim L.'])), 'nothing to take back for a child nobody agreed for');
same(200, $kid->call('GET', '/me')['status'], 'she still plays');
same([200, ['withdrawn' => true, 'deleted' => 'player', 'finished' => true]], [($r = $pat->call('DELETE', "$ivyAt/agreement", ['confirm' => 'Ivy F.']))['status'], $r['json']], 'taken back');
same([401, 401], [$kid->call('GET', '/me')['status'], $kid->call('POST', '/sync', [])['status']], 'her session is over');
same([[], []], [$s->row('SELECT id FROM users WHERE id = ?', [$ivy]), ChildData::leftovers($s->admin, $ivy, [$l['students'][0]['id'], 'Ivy F.'])], 'the player is gone from every table');
same([[true, true]], $rows($ivy), 'the record stays: taken back, and with the day it goes');
same((new DateTimeImmutable('+2 years'))->format('Y-m'), substr($s->row('SELECT keep_until FROM parent_agreements WHERE child_no = ?', [$ivy])['keep_until'], 0, 7), 'two years from now');
$log = (string) file_get_contents("$folder/deletions.log");
ok(preg_match("/\"kind\":\"agreement\",\"id\":$ivy,.*\"parent\":{$s->user('pat')['id']}}/", $log) === 1 && str_contains($log, "\"kind\":\"student\",\"id\":$ivy,"), 'both noted outside the database, so that a restored backup is put right again', $log);
same([404, 'not_found'], said($pat->call('DELETE', "$ivyAt/agreement", ['confirm' => 'Ivy F.'])), 'a second time: nobody there');
same([4, ['version', 'agreed_at', 'withdrawn_at']], [count($list($pat, $den)['withdrawn']), array_keys($list($pat, $den)['withdrawn'][0])], "the parent's own list still says so, without the child (three more ended with their requests)");
$r = $pat->call('DELETE', "$nedAt/agreement", ['confirm' => 'Ned P.']);
same(['withdrawn' => true, 'deleted' => 'class', 'finished' => true], $r['json'], 'a child who was in a school class before: only what this parent\'s classes collected goes');
same([1, 0, 0], array_map(fn ($c) => (int) $s->row('SELECT COUNT(*) AS n FROM answer_events WHERE user_id = ? AND class_id = ?', [$nedId, $s->idOf($c)])['n'], [$pine, $den, $loft]), 'the answers of the school class stay');
same([401, [], 'removed'], [$ned->call('GET', '/me')['status'], $s->enrollment($den, 'ned'), $s->enrollment($pine, 'ned')['status']], 'he is signed out and out of the class');
// The player a parent made goes with the agreement, but not once it has been in a school class, also when that class is gone since.
$gil = $add($pat, $den, 'Gil Fox', [1])['json']['students'][0]['id'];
$gilId = $idOf($gil);
$gilPad = new Pad();
$gilPad->signIn($den['code'], 'Gil F.', cards($pat, $den['at'])['Gil F.']['pictures']);
$brief = $class($tess, 'Brief Room', ['domain_lock' => 'any']);
same(['player', [200, 'joined'], 'class'], [array_column($list($pat, $den)['students'], 'agreement', 'id')[$gil]['deletes'], said($move($gilPad, $brief['code'])), array_column($list($pat, $den)['students'], 'agreement', 'id')[$gil]['deletes']], 'before the school class "player", from then on "class", and the list says so');
$tess->call('POST', "$brief[at]/students/$gil/remove", []);
$tess->call('POST', "$brief[at]/archive", []);
$tess->call('DELETE', $brief['at'], ['confirm' => 'Brief Room']);
same([], $s->row("SELECT id FROM classes WHERE name = 'Brief Room'"), 'the school class is deleted for good');
$r = $pat->call('DELETE', "$den[at]/students/$gil/agreement", ['confirm' => 'Gil F.']);
same(['class', 'active'], [$r['json']['deleted'], $s->row('SELECT status FROM users WHERE id = ?', [$gilId])['status'] ?? 'gone'], 'and still the player is not deleted');
$s->person('own', 'student', ['display_name' => 'Cy D.', 'needs_code' => 0]);
$own = $in('own');
$ownId = (int) $s->user('own')['id'];
$s->run('INSERT INTO wallets (user_id, balance, lifetime_earned, updated_at) VALUES (?, 40, 40, UTC_TIMESTAMP())', [$ownId]);
$own->call('POST', '/me/class/join', ['code' => $den['code']]);
$ownAt = "$den[at]/students/{$s->user('own')['public_id']}";
$pat->call('POST', "$ownAt/agreement", $tick);
$pat->call('POST', "$ownAt/admit", []);
same(['class', 40, 401], [$pat->call('DELETE', "$ownAt/agreement", ['confirm' => 'Cy D.'])['json']['deleted'], (int) $s->row('SELECT balance FROM wallets WHERE user_id = ?', [$ownId])['balance'], $own->call('GET', '/me')['status']], 'a child who came with an account of their own keeps it, with what it had before');
$ned = $in('ned');
same([202, 'waiting'], said($move($ned, $den['code'])), 'the code only makes him wait again');
same([409, 'agreement_needed'], said($pat->call('POST', "$nedAt/admit", [])), 'the old agreement counts no more');
$pat->call('POST', "$nedAt/agreement", $tick);
same([[true, false], [false, false]], $rows($nedId), 'agreeing again is a new row');
same([200, 'joined'], said($move($sam, $pine['code'])), 'a child who was let in goes over to a school class');
same([true, [[false, false]]], [in_array('Sam O.', array_column($list($pat, $den)['students'], 'display_name'), true), $rows($samId)], 'the agreement stays, and can still be taken back');
same(['withdrawn' => true, 'deleted' => 'class', 'finished' => true], $pat->call('DELETE', "$sid/agreement", ['confirm' => 'Sam O.'])['json'], 'taking it back then removes what the class at home has');
same([200, 'active'], [$sam->call('GET', '/me')['status'], $s->enrollment($pine, 'sam')['status']], 'and does not touch his playing at school');

$hand = $add($pat, $den, 'Hand Fox', [1])['json']['students'][0]['id'];
$s->run("INSERT INTO enrollments (class_id, user_id, status, joined_at, ended_at, end_reason) VALUES (?, ?, 'left', UTC_TIMESTAMP(), UTC_TIMESTAMP(), 'moved')", [$s->idOf($pine), $idOf($hand)]);
same('class', $pat->call('DELETE', "$den[at]/students/$hand/agreement", ['confirm' => 'Hand F.'])['json']['deleted'], 'a place in a school class that somebody wrote into the table by hand: the player is not deleted either');
$s->run('DELETE FROM users WHERE id = ?', [$idOf($hand)]);

echo "- a deletion that could not be finished\n";
$r = $add($pat, $den, 'Joy Fox', [1]);
$joy = $r['json']['students'][0]['id'];
$joyId = $idOf($joy);
rename("$folder/deletions.log", "$folder/kept.log");
mkdir("$folder/deletions.log");               // it cannot be written now
$r = $pat->call('DELETE', "$den[at]/students/$joy/agreement", ['confirm' => 'Joy F.']);
same(['withdrawn' => true, 'deleted' => 'player', 'finished' => false], $r['json'], 'it says that it is not finished');
same(['deleted', 401], [$s->row('SELECT status FROM users WHERE id = ?', [$joyId])['status'], (new Pad())->signIn($den['code'], 'Joy F.', ['fox', 'fox', 'fox'])['status'] === 409 ? 401 : 0], 'the player is closed at once');
same([], array_filter($list($pat, $den)['students'], fn ($x) => $x['display_name'] === 'Joy F.'), 'and in no list');
rmdir("$folder/deletions.log");
rename("$folder/kept.log", "$folder/deletions.log");
Deletions::$folder = $folder;
$night = fn (int $t, bool $dry = false): array => (new Nightly(PrivateConfig::load(dirname(__DIR__, 2), ''), $db, $t, $dry, 60))->agreements();
same([1, 1], [$night(time(), true)['players'], (int) $s->row('SELECT COUNT(*) AS n FROM users WHERE id = ?', [$joyId])['n']], 'the nightly job counts it');
same([1, [], [[true, true]]], [$night(time())['players'], $s->row('SELECT id FROM users WHERE id = ?', [$joyId]), $rows($joyId)], 'and finishes it the same night');
$s->run('INSERT INTO parent_agreements (parent_no, child_no, policy_version, made_player, agreed_at) VALUES (1, 4000000001, 2, 0, UTC_TIMESTAMP())');
same([1, [[true, true]]], [$night(time())['without_a_child'], $rows(4000000001)], 'an agreement whose child is gone some other way ends, and gets its last day');
$s->person('mum', 'parent');
$s->run('INSERT INTO parent_agreements (parent_no, child_no, policy_version, made_player, agreed_at) VALUES (4000000003, ?, 2, 0, UTC_TIMESTAMP())', [$samId]);
$n = $night(time(), true)['ended'];
same([1, 1, 0], [$n, $night(time())['ended'], (int) $s->row('SELECT COUNT(*) AS n FROM parent_agreements WHERE parent_no = 4000000003 AND withdrawn_at IS NULL')['n']], 'one whose parent\'s account is gone ends');
$years = fn (string $t): int => (new DateTimeImmutable($t))->getTimestamp();
same([0, 1], [$night($years('+2 years -1 day'))['old'], count($rows($ivy))], 'a day before the two years it is there');
ok($night($years('+2 years +2 days'))['old'] >= 2 && $rows($ivy) === [], 'after them it is gone');

echo "- the switch is turned off after agreements exist\n";
$kidLee = $add($pat, $den, 'Lee Fox', [1])['json']['students'][0]['id'];
$lee = new Pad();
$lee->signIn($den['code'], 'Lee F.', cards($pat, $den['at'])['Lee F.']['pictures']);
$s->flag('parent_approval', 'off');
same([200, 200], [$lee->call('GET', '/me')['status'], (new Pad())->signIn($den['code'], 'Lee F.', cards($pat, $den['at'])['Lee F.']['pictures'])['status']], 'a child who is in plays on, and signs in again');
same([true, false], [$list($pat, $den)['needed'], $list($pat, $den)['open']], 'the page can say that no new children come in');
same([409, 'home_closed'], said($add($pat, $den, 'New Fox', [1])), 'no new child from a list');
same([409, 'home_closed'], said($pat->call('POST', "$kimAt/agreement", $tick)), 'none who asked before');
$s->person('una', 'student', ['display_name' => 'Una V.']);
same([[403, 'joining_locked'], []], [said($in('una')->call('POST', '/me/class/join', ['code' => $den['code']])), $s->enrollment($den, 'una')], 'none with the code, and the request is not even stored');
same(200, $pat->call('DELETE', "$den[at]/students/$kidLee/agreement", ['confirm' => 'Lee F.'])['status'], 'taking back always works');
$s->flag('parent_approval', 'on');

echo "- when every parent must agree again, or the account is no parent's\n";
$una = $in('una');
$una->call('POST', '/me/class/join', ['code' => $den['code']]);
$unaAt = "$den[at]/students/{$s->user('una')['public_id']}";
$unaId = (int) $s->user('una')['id'];
$pat->call('POST', "$unaAt/agreement", $tick);
$pat->call('POST', "$unaAt/admit", []);
$pat->call('POST', "$unaAt/roster/reset", []);
$unaCard = cards($pat, $den['at'])['Una V.']['pictures'];
$pat->call('PATCH', "$unaAt/settings", ['set' => ['qCount' => 3]]);
same(200, $una->call('GET', '/me')['status'], 'she plays');
$answer($unaId, $den, 'una');
$s->run('INSERT INTO daily_skill_stats (user_id, local_day, class_id, skill_key, question_grade, total, right_first) SELECT ?, ?, ?, MIN(skill_key), 2, 641, 641 FROM skills', [$unaId, (new DateTimeImmutable('now', new DateTimeZone($den['tz'])))->format('Y-m-d'), $s->idOf($den)]);
$reports = function () use ($pat, $den, $s): array {
    $out = [];
    foreach (['options', 'summary', 'daily', 'skills', 'students', 'matrix', 'summary?safe=1', 'daily?safe=1', 'export.csv?kind=students', 'export.csv?kind=student_skills', 'export.csv?kind=student_days', 'export.csv?kind=class_skills', 'export.csv?kind=class_days', 'export.csv?kind=class_days&safe=1'] as $what) {
        [$path, $query] = explode('?', $what) + [1 => ''];
        parse_str($query, $q);
        $r = roster_app()->handle(new SnowDay\Core\Request('GET', "$den[at]/reports/$path", ['Host' => 'localhost', 'Sec-Fetch-Site' => 'same-origin', 'X-SD-CSRF' => $pat->csrf,
            'Cookie' => implode('; ', array_map(fn ($k, $v) => "$k=$v", array_keys($pat->cookies), $pat->cookies))], $q, '', SCHOOL_IP));
        $out[$what] = [$r->status, $r->body . ($r->file === null ? '' : (rewind($r->file) ? stream_get_contents($r->file) : ''))];
    }
    return $out;
};
$sees = fn (array $all): array => array_keys(array_filter($all, fn ($r) => str_contains($r[1], 'Una V.') || str_contains($r[1], $s->user('una')['public_id']) || str_contains($r[1], '641')));
$with = $reports();
ok(array_diff(['options', 'summary', 'daily', 'skills', 'students', 'matrix', 'export.csv?kind=students', 'export.csv?kind=student_skills', 'export.csv?kind=class_skills', 'export.csv?kind=class_days'], $sees($with)) === [], 'the reports know her while the agreement counts', $sees($with));
$s->run('UPDATE parent_agreements SET policy_version = 1 WHERE child_no = ?', [$unaId]);             // as if OLDEST had been raised
same(401, $una->call('GET', '/me')['status'], 'from that moment she does not');
$r = (new Browser($s->sites[0] . '/api/v1'))->call('POST', '/auth/test', ['google_id' => 'seed-tc-una']);
same([403, 'grown_up_first'], said($r), 'nor can she sign in with Google');
ok(str_contains($r['json']['error']['message'], 'Ask your grown-up'), 'and is told whom to ask');
$p = new Pad();
same([false], [isset($p->names($den['code'])['Una V.'])], 'her name is not on the picture pad');
same([409, 'names_again'], said($p->signIn($den['code'], 'Una V.', $unaCard)), 'so her card does not work');
$public = $s->user('una')['public_id'];
same([[409, 'agreement_needed'], false, []], [said($pat->call('POST', "$unaAt/roster/reset", [])), isset(cards($pat, $den['at'])['Una V.']), $pat->call('POST', "$den[at]/roster/give-all", [])['json']['made']], 'no card is made or shown for her');
ok(!in_array($public, array_column($pat->call('POST', "$den[at]/roster/reset-all", [])['json']['cards'], 'id'), true), 'nor with "new pictures for everyone"');
same([[409, 'agreement_needed'], [409, 'agreement_needed'], [409, 'agreement_needed']], [said($pat->call('GET', "$unaAt/settings")), said($pat->call('PATCH', "$unaAt/settings", ['set' => ['qCount' => 4]])), said($pat->call('PATCH', $unaAt, ['display_name' => 'Una X.']))], 'her settings and name are out of reach');
$without = $reports();
same([[], array_map(fn ($r) => $r[0], $with)], [$sees($without), array_map(fn ($r) => $r[0], $without)], 'no report, no view for the board and no file has her or her numbers, and each still answers');
same([[409, 'agreement_needed'], [409, 'agreement_needed']], [said($pat->call('GET', "$den[at]/reports/students/$public")), said($pat->call('GET', "$den[at]/reports/students/$public/answers"))], 'nor the report about one child');
$there = fn (string $path, string $what): array => array_values(array_filter($pat->call('GET', "$den[at]$path")['json'][$what], fn ($x) => $x['id'] === $public));
same([[], [], [], ['id' => $public, 'display_name' => 'Una V.', 'status' => 'active', 'last_active_day' => null, 'appearance_grade' => null, 'own_settings' => null]],
    [$there('/live', 'students'), $there('/settings', 'children_with_own'), $there('/google-links', 'students'), $there('/students', 'students')[0]], 'not in the live view, the settings or the Google list, and in the list by name only');
same(200, $pat->call('POST', "$unaAt/agreement", $tick)['status'], 'the parent agrees again');
same([200, 200], [$in('una')->call('GET', '/me')['status'], $pat->call('GET', "$unaAt/settings")['status']], 'and she is back, with everything she had');
$s->run("UPDATE users SET role = 'teacher' WHERE google_sub = 'seed-tc-pat'");            // no call of ours does that while there is a class (family_test.php)
$notParent = $in('pat');
same([[409, 'no_agreement'], [403, 'only_the_parent']], [said($notParent->call('DELETE', "$unaAt/agreement", ['confirm' => 'Una V.'])), said($notParent->call('POST', "$den[at]/roster/paste", ['names' => 'Zed Fox', 'dry_run' => true]))], 'whoever is no parent any more takes nothing back and adds nobody');
$s->run("UPDATE users SET role = 'parent' WHERE google_sub = 'seed-tc-pat'");
$pat = $in('pat');

echo "- a school class never becomes one\n";
$s->person('hal', 'student', ['display_name' => 'Hal I.']);
$hal = $in('hal');
$hal->call('POST', '/me/class/join', ['code' => $pine['code']]);
$s->run("UPDATE users SET role = 'parent' WHERE google_sub = 'seed-tc-tess'");
$ex = $in('tess');
$halAt = "$pine[at]/students/{$s->user('hal')['public_id']}";
same([[409, 'not_a_home_class'], [409, 'no_agreement'], 200, false], [said($ex->call('POST', "$halAt/agreement", $tick)), said($ex->call('DELETE', "$halAt/agreement", ['confirm' => 'Hal I.'])), $hal->call('GET', '/me')['status'], $list($ex, $pine)['needed']],
    'even if a teacher\'s account were called a parent\'s: no agreement, nothing to take back, and the children play on');
$s->run("INSERT INTO parent_agreements (parent_no, child_no, policy_version, made_player, agreed_at) VALUES (?, ?, 2, 0, UTC_TIMESTAMP())", [$s->user('tess')['id'], $s->user('hal')['id']]);
$r = $ex->call('DELETE', "$halAt/agreement", ['confirm' => 'Hal I.']);
same(['nothing', 'active', 'active', 200], [$r['json']['deleted'], $s->user('hal')['status'], $s->enrollment($pine, 'hal')['status'], $hal->call('GET', '/me')['status']], 'and with an agreement written by hand: taking it back touches nothing of the school class');
$s->run("UPDATE users SET role = 'teacher' WHERE google_sub = 'seed-tc-tess'");

echo "- an archived class comes back\n";
$pat->call('POST', "$loft[at]/archive", []);
$s->run('UPDATE parent_agreements SET policy_version = 1 WHERE child_no = ?', [$unaId]);
$pat->call('POST', "$den[at]/archive", []);
same(200, $pat->call('POST', "$den[at]/restore", [])['status'], 'restored');
same('pending', $s->enrollment($den, 'una')['status'], 'a child without an agreement that counts waits for it');
$pat->call('POST', "$den[at]/archive", []);
$before = $s->enrollment($den, 'una')['status'];
same([200, $before], [$ask(false, 'pat', 'POST', "$den[at]/restore")['status'], $s->enrollment($den, 'una')['status']], 'while family classes are closed, restoring stores no request');
finish();

<?php
/* The sync from outside, over the web: who may call each of the three new addresses, what an oversize or hostile body
   gets, the limits per account and per network, how many statements one sync takes whatever its size, how long it takes,
   and what happens while the database is held up or away. */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

use SnowDay\Sync\Clock;

$s = new School(2);
$s->flag('answers_upload', 'on');
sync_forget_limits($s);
$api = $s->sites[0] . '/api/v1';
$owner = $s->person('t1', 'teacher');
$room = $owner->call('POST', '/teacher/classes', ['name' => 'Pine Room', 'grade' => 3])['json'];
$other = $s->person('t2', 'teacher');
$elsewhere = $other->call('POST', '/teacher/classes', ['name' => 'Fir Room', 'grade' => 4])['json'];
$maya = $s->person('maya');
$maya->call('POST', '/me/class/join', ['code' => $room['code']]);
$leo = $s->person('leo');
$leo->call('POST', '/me/class/join', ['code' => $room['code']]);
$ana = $s->person('ana');
$ana->call('POST', '/me/class/join', ['code' => $elsewhere['code']]);
$people = [
    'nobody' => new Browser($api),
    'student of the class' => $maya,
    'student of another class' => $ana,
    'student with no class' => $s->person('solo'),
    'player who must enter a code first' => $s->person('nocode', 'student', ['needs_code' => 1]),
    'teacher of the class' => $owner,
    'co-teacher' => $s->person('co', 'teacher'),
    'viewer' => $s->person('view', 'teacher'),
    'teacher of another class' => $other,
    'teacher who waits for approval' => $s->person('wait', 'teacher', ['approval' => 'pending']),
    'approved parent' => $s->person('pa', 'parent'),
    'owner of the site' => $s->person('boss', 'owner'),
];
$uid = fn (string $name) => (int) $s->user($name)['id'];
foreach (['co' => 'coteacher', 'view' => 'viewer'] as $name => $role) {
    $s->run('INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [$s->idOf($room), $uid($name), $role]);
}
$account = fn (Browser $b) => $b->call('GET', '/me')['json']['user']['id'] ?? 'nobody000000';
$said = fn (array $r) => $r['status'] . (isset($r['json']['error']['code']) ? ' ' . $r['json']['error']['code'] : '');
$batch = fn (Browser $b, array $events = [], array $more = []) => $more + ['account' => $account($b), 'client_time' => Clock::ms(), 'events' => $events];
$dev = new Device(sync_app($s), $uid('maya'), $s->user('maya')['public_id']);
$count = fn (string $sql, array $v = []) => (int) array_values($s->row($sql, $v))[0];

// ---------------------------------------------------------------- who may call
echo "- every new address, as every kind of caller\n";
$want = [
    //                                      POST /sync              GET /me/save            GET .../live
    'nobody' =>                             ['401 not_signed_in',   '401 not_signed_in',    '401 not_signed_in'],
    'student of the class' =>               ['200',                 '200',                  '403 forbidden'],
    'student of another class' =>           ['200',                 '200',                  '403 forbidden'],
    'student with no class' =>              ['200',                 '200',                  '403 forbidden'],
    'player who must enter a code first' => ['403 needs_class_code', '403 needs_class_code', '403 forbidden'],
    'teacher of the class' =>               ['200',                 '200',                  '200'],
    'co-teacher' =>                         ['200',                 '200',                  '200'],
    'viewer' =>                             ['200',                 '200',                  '200'],
    'teacher of another class' =>           ['200',                 '200',                  '404 not_found'],
    'teacher who waits for approval' =>     ['403 forbidden',       '403 forbidden',        '403 forbidden'],
    'approved parent' =>                    ['200',                 '200',                  '404 not_found'],
    'owner of the site' =>                  ['200',                 '200',                  '404 not_found'],
];
$got = [];
foreach ($people as $who => $b) {
    $got[$who] = [$said($b->call('POST', '/sync', $batch($b))), $said($b->call('GET', '/me/save')), $said($b->call('GET', "/teacher/classes/{$room['id']}/live"))];
}
same($want, $got, count($people) . ' callers times 3 addresses: each as the table in this test says');
same(['404 not_found', '404 not_found'], [$said($owner->call('GET', '/teacher/classes/nosuchclass1/live')), $said($owner->call('GET', "/teacher/classes/{$elsewhere['id']}/live"))],
    'a teacher cannot read the live facts of a class that is not theirs: the same answer as for a class that does not exist');
same([0, 0], [$count('SELECT COUNT(*) FROM wallets WHERE user_id IN (?, ?)', [$uid('nocode'), $uid('wait')]), $count('SELECT COUNT(*) FROM student_live WHERE user_id IN (?, ?)', [$uid('nocode'), $uid('wait')])],
    'for the two who were refused the server kept nothing');
$coins = [$dev->ev('coins', ['amount' => 2, 'reason' => 'answer', 'place' => 'sled'])];
same(['409 wrong_account', 0], [$said($leo->call('POST', '/sync', ['account' => $s->user('maya')['public_id'], 'client_time' => Clock::ms(), 'events' => $coins])),
    $count('SELECT COUNT(*) FROM wallet_ledger WHERE user_id IN (?, ?)', [$uid('maya'), $uid('leo')])], 'a student cannot sync for another: there is no id but the session\'s, and a batch that names someone else is refused');
same(['403 forbidden', '403 forbidden', '400 bad_request', '404 not_found', '404 not_found'], [
    $said($maya->call('POST', '/sync', $batch($maya, $coins), [])),
    $said($maya->call('POST', '/sync', $batch($maya, $coins), ["X-SD-CSRF: $maya->csrf", 'Origin: https://evil.example'])),
    $said(http('POST', "$api/sync", json_encode($batch($maya, $coins)), ["X-SD-CSRF: $maya->csrf", 'Cookie: sd=' . $maya->cookies['sd'], 'Content-Type: text/plain'])),
    $said($maya->call('GET', '/sync')),
    $said($maya->call('POST', '/me/save', [])),
], 'without the CSRF header, from another site, as a web form, with the wrong method: refused');
same(0, $count('SELECT COUNT(*) FROM wallet_ledger WHERE user_id = ?', [$uid('maya')]), 'and none of those tries earned a coin');
$s->flag('accounts_mode', 'off');
same(['503 accounts_off', '503 accounts_off', '503 accounts_off'], [$said($maya->call('POST', '/sync', $batch($maya))), $said($maya->call('GET', '/me/save')), $said($owner->call('GET', "/teacher/classes/{$room['id']}/live"))],
    'accounts switched off: all three say so, and the game plays on as before');
$s->flag('accounts_mode', 'optional');
$s->flag('maintenance', 'on');
$r = $maya->call('POST', '/sync', $batch($maya, $coins));
same(['503 maintenance', true], [$said($r), (int) ($r['headers']['retry-after'] ?? 0) > 0], 'maintenance: 503 with Retry-After, so the queue waits');
$s->flag('maintenance', 'off');
same(['200', ['ok']], [$said($r = $maya->call('POST', '/sync', $batch($maya, $coins))), array_column($r['json']['results'], 'r')], 'the same batch afterwards counts');
$adult = new Device(sync_app($s), $uid('t1'), $s->user('t1')['public_id']);
$owner->call('POST', '/sync', $batch($owner, [$adult->ev('coins', ['amount' => 2, 'reason' => 'answer', 'place' => 'sled'])]));
same([['sandbox' => 1, 'balance' => 2], ['sandbox' => 0, 'balance' => 2]], [array_map('intval', $s->row('SELECT sandbox, balance FROM wallets WHERE user_id = ?', [$uid('t1')])),
    array_map('intval', $s->row('SELECT sandbox, balance FROM wallets WHERE user_id = ?', [$uid('maya')]))], 'an adult who tries the game gets a wallet marked as test play; a child\'s is not');
sync_forget_limits($s);

// ---------------------------------------------------------------- too big, or hostile
echo "- oversize and hostile bodies\n";
$raw = fn (string $body) => http('POST', "$api/sync", $body, ["X-SD-CSRF: $maya->csrf", 'Cookie: sd=' . $maya->cookies['sd']]);
$before = sync_totals($s, $uid('maya'));
$start = microtime(true);
$big = $raw('{"account":"' . $s->user('maya')['public_id'] . '","pad":"' . str_repeat('x', 10 * 1024 * 1024) . '"}');
ok($said($big) === '413 too_large' && microtime(true) - $start < 5, 'a body of 10 MB: 413 too_large, quickly', [$said($big), round(microtime(true) - $start, 2)]);
$many = [];
for ($i = 0; $i < 10000; $i++) {
    $many[] = ['id' => uuid7(), 't' => Clock::ms(), 'type' => 'coins', 'd' => ['amount' => 1, 'reason' => 'play', 'place' => 'sled']];
}
same(['413 too_large', '413 too_many_events', '200'], [
    $said($maya->call('POST', '/sync', $batch($maya, $many))),
    $said($r = $maya->call('POST', '/sync', $batch($maya, array_slice($many, 0, 201)))),
    $said($maya->call('POST', '/sync', $batch($maya, array_slice($many, 0, 200)))),
], '10,000 events: too large. 201: too_many_events. 200: taken');
same(['max_events' => '200'], $r['json']['error']['fields'], 'the refusal says how many fit, so the game can cut its batch');
same($before['balance'] + 200, sync_totals($s, $uid('maya'))['balance'], 'only the batch of 200 counted');
$deep = str_repeat('{"a":', 40) . '1' . str_repeat('}', 40);
same(['400 bad_request', '409 wrong_account', '400 bad_request', '400 bad_request', '422 invalid', '422 invalid'], [
    $said($raw('{"account":"x","client_time":1,"events":[],"deep":' . $deep . '}')),
    $said($raw("{\"account\":\"x\xff\xfe\",\"client_time\":1,\"events\":[]}")),
    $said($raw('[1,2,3]')),
    $said($raw('{"account":')),
    $said($maya->call('POST', '/sync', ['account' => ['$ne' => null], 'client_time' => Clock::ms(), 'events' => []])),
    $said($maya->call('POST', '/sync', $batch($maya, [], ['client_time' => -5]))),
], 'JSON 40 levels deep, bytes that are not UTF-8 in the account (mended, and then it is nobody\'s account), a list, half a body, an object where the account belongs, a time below zero');
$evil = ["'); DROP TABLE answer_events; --", '<script>alert(1)</script>', "line one\nline\ttwo\x07", 'snow ⛄ and 😀 a pile of them', str_repeat('ж', 400)];
$events = array_map(fn ($q) => $dev->answer(['q' => $q, 'choices' => [mb_substr($q, 0, 40), 'b'], 'picked' => mb_substr($q, 0, 60), 'right' => "1' OR '1'='1"]), $evil);
$r = $maya->call('POST', '/sync', $batch($maya, [...$events, $dev->answer(['game' => "sled' --"]), $dev->answer(['ctx' => "card' OR 1=1"]),
    ['id' => uuid7(), 't' => 1e30, 'type' => 'coins', 'd' => ['amount' => 1, 'reason' => 'play', 'place' => 'sled']]]));
same(['ok', 'ok', 'ok', 'ok', 'ok', 'refused', 'refused', 'refused'], array_column($r['json']['results'] ?? [], 'r') ?: [$r['status'], $r['text']],
    'answers whose text is SQL, a script, control characters, emoji and 400 long letters are stored; a quote in a field that must be a plain word, or a time of 1e30, is not');
$stored = array_column($s->admin->query('SELECT d.question_text, d.right_answer, a.picked FROM answer_details d JOIN answer_events a ON a.id = d.answer_id WHERE a.user_id = ' . $uid('maya') . ' ORDER BY a.id')->fetchAll(), null, 'question_text');
same([$evil[0], $evil[1], 'line one line two', $evil[3], str_repeat('ж', 200)], array_keys($stored), 'as plain text, word for word, cut at 200 letters, control characters turned into spaces');
same(["1' OR '1'='1", mb_substr($evil[0], 0, 40)], [$stored[$evil[0]]['right_answer'], $stored[$evil[0]]['picked']], 'the same for the picked and the right answer, cut at 40');
ok($count('SELECT COUNT(*) FROM answer_events') > 0, 'the answers table is still there');
sync_forget_limits($s);

// ---------------------------------------------------------------- limits
echo "- limits: per account and per network\n";
if ((int) date('s') >= 55) {
    sleep(6);           // the limit counts by the clock's minute: do not start a count that the minute would cut in two
}
$codes = [];
for ($i = 0; $i < 13; $i++) {
    $codes[] = $said($r = $maya->call('POST', '/sync', $batch($maya)));
}
same([...array_fill(0, 12, '200'), '429 slow_down'], $codes, 'twelve syncs in a minute for one account, the thirteenth is told to slow down');
ok((int) ($r['headers']['retry-after'] ?? 0) >= 1 && (int) $r['headers']['retry-after'] <= 60, 'with Retry-After, at most a minute', $r['headers']['retry-after'] ?? null);
same('200', $said($leo->call('POST', '/sync', $batch($leo))), 'a classmate on the same network is not held up by it');
if ((int) date('s') >= 57) {
    sleep(4);
}
$s->run("UPDATE rate_limits SET hits = 3000 WHERE bucket LIKE 'sync_ip:%'");
same(['429 slow_down', '200'], [$said($leo->call('POST', '/sync', $batch($leo))), $said($leo->call('GET', '/me/save'))], 'three thousand a minute from one network: the next is refused, whoever it is. Reading a save is not counted');
sync_forget_limits($s);

// ---------------------------------------------------------------- the budget
echo "- one sync takes the same number of statements whatever its size\n";
$status = fn (string $name) => (int) $s->row("SHOW GLOBAL STATUS LIKE '$name'")['Value'];
$mix = function (int $n) use ($dev): array {
    $out = [];
    for ($i = 0; $i < $n; $i++) {
        $out[] = match ($i % 10) {
            0, 1, 2 => $dev->answer(['ok' => (bool) ($i % 3), 'game' => ['sled', 'cocoa'][$i % 2]]),
            3, 4 => $dev->ev('coins', ['amount' => 1, 'reason' => 'answer', 'place' => 'sled']),
            5 => $dev->ev('session', ['kind' => 'beat', 'place' => 'game', 'game' => 'sled', 'secs' => 20]),
            6 => $dev->ev('collect', ['key' => ['flake1', 'flake2', 'flake3', 'ach:first_coin', 'reward:starter'][intdiv($i, 10) % 5], 'coins' => 1]),
            7 => $dev->ev('game_end', ['sid' => uuid7(), 'game' => 'sled', 'secs' => 60, 'score' => $i]),
            8 => $dev->ev('santa', ['flyby' => 'v' . bin2hex(random_bytes(3)), 'present' => 1, 'coins' => 5]),
            9 => $dev->ev('purchase', ['item' => ['ride:skates', 'ride:skis', 'hat:aurora_crown'][intdiv($i, 10) % 3], 'price' => 30]),
        };
    }
    return $out;
};
// Each sync also saves one section (a real write, on the revision the server has) and asks after another.
$rev = (int) ($dev->send($mix(10), ['sections' => ['look' => ['rev' => 0, 'value' => ['hair' => 'c0']]]])['sections']->look['rev'] ?? -1);     // the first sync of an account makes rows that later ones find
$sections = function (int $n) use (&$rev): array {
    return ['look' => ['rev' => $rev++, 'value' => ['hair' => "c$n$rev"]], 'porch' => ['rev' => 0]];
};
$inside = $web = [];
foreach ([10, 40, 120, 200] as $n) {
    sync_new_day($s);
    $s->run('DELETE FROM once_claims WHERE user_id = ?', [$uid('maya')]);
    $from = $status('Com_stmt_execute');
    $reply = $dev->send($mix($n), ['sections' => $sections($n)]);
    $inside[$n] = $status('Com_stmt_execute') - $from;
    $reply['sections']->look['r'] === 'ok' || $inside[$n] = $reply['sections'];
    sync_forget_limits($s);
    $from = $status('Com_stmt_execute');
    $r = $maya->call('POST', '/sync', $batch($maya, $mix($n), ['sections' => $sections($n)]));
    $web[$n] = ($r['json']['sections']['look']['r'] ?? '') === 'ok' ? $status('Com_stmt_execute') - $from : $said($r);
}
// Which tables a batch touches decides a statement or two (a prize won, an item bought); how many events it has decides nothing.
$flat = fn (array $n) => !array_filter($n, fn ($x) => !is_int($x)) && max($n) - min($n) <= 2 && $n[200] <= $n[10] + 1;
ok($flat($inside) && max($inside) <= 44, 'the sync itself: ' . json_encode(max($inside)) . ' statements at most for 10, 40, 120 and 200 events of every kind, with a section saved; 200 events take no more than 10', $inside);
ok($flat($web) && max($web) <= 56, 'the whole request with sign-in check, flags and both limits: ' . json_encode(max($web)), $web);
$from = $status('Com_stmt_execute');
$dev->send([]);
$idle = $status('Com_stmt_execute') - $from;
ok($idle <= 16, "a sync with nothing to send (it only fetches what is new): $idle", $idle);

echo "- how long a batch of 30 takes\n";
$times = [];
for ($i = 0; $i < 60; $i++) {
    $i % 10 === 0 && sync_forget_limits($s);
    $events = $mix(30);
    $start = hrtime(true);
    $r = $maya->call('POST', '/sync', $batch($maya, $events));
    $times[] = (hrtime(true) - $start) / 1e6;
    $r['status'] === 200 || $times[] = 99999;
}
sort($times);
$p = fn (float $q) => $times[(int) floor($q * (count($times) - 1))];
$inProcess = [];
for ($i = 0; $i < 60; $i++) {
    $events = $mix(30);
    $start = hrtime(true);
    $dev->send($events);
    $inProcess[] = (hrtime(true) - $start) / 1e6;
}
sort($inProcess);
printf("      over the web (PHP's own one-request server, a fresh process state each time): median %.0f ms, 95th percentile %.0f ms, slowest %.0f ms\n", $p(0.5), $p(0.95), end($times));
printf("      the handler alone: median %.0f ms, 95th percentile %.0f ms\n", $inProcess[29], $inProcess[56]);
ok($p(0.95) < 1500, 'the 95th percentile is under a second and a half even on a busy test machine (the budget on the host is 250 ms)', $p(0.95));
sync_forget_limits($s);

// ---------------------------------------------------------------- the database held up, and away
echo "- the database is slow, or away\n";
sync_new_day($s);
$held = [$dev->ev('coins', ['amount' => 3, 'reason' => 'answer', 'place' => 'sled']), $dev->answer()];
$before = sync_totals($s, $uid('maya'));
$s->admin->beginTransaction();
$s->admin->query('SELECT balance FROM wallets WHERE user_id = ' . $uid('maya') . ' FOR UPDATE')->fetchAll();     // somebody holds the child's coins
$start = microtime(true);
$r = $maya->call('POST', '/sync', $batch($maya, $held));
$took = microtime(true) - $start;
$s->admin->rollBack();
ok($said($r) === '503 maintenance' && (int) ($r['headers']['retry-after'] ?? 0) > 0 && $took < 9, 'a sync that cannot get at the wallet gives up after five seconds: 503 with Retry-After', [$said($r), round($took, 1)]);
same($before, sync_totals($s, $uid('maya')), 'nothing was half done');
$r = $maya->call('POST', '/sync', $batch($maya, $held));
same([['ok', 'ok'], $before['balance'] + 3], [array_column($r['json']['results'], 'r'), sync_totals($s, $uid('maya'))['balance']], 'the game sends the same batch again later, and it counts once');
$values = require $s->config;
$odd = sys_get_temp_dir() . '/snowday-sync-' . bin2hex(random_bytes(6));
mkdir($odd, 0700);
file_put_contents("$odd/config.php", '<?php return ' . var_export(['db' => ['dsn' => 'mysql:host=127.0.0.1;port=1;dbname=x'] + $values['db']] + $values, true) . ';');
register_shutdown_function(function () use ($odd): void {
    array_map('unlink', array_filter(glob("$odd/{,logs/}*", GLOB_BRACE) ?: [], 'is_file'));
    @rmdir("$odd/logs");
    @rmdir($odd);
});
$down = test_server("$odd/config.php");
$start = microtime(true);
$replies = [
    http('POST', "$down/api/v1/sync", $batch($maya, $held), ["X-SD-CSRF: $maya->csrf", 'Cookie: sd=' . $maya->cookies['sd']]),
    http('GET', "$down/api/v1/me/save", null, ['Cookie: sd=' . $maya->cookies['sd']]),
    http('GET', "$down/api/v1/teacher/classes/{$room['id']}/live", null, ['Cookie: sd=' . $owner->cookies['sd']]),
];
same(['503 maintenance', '503 maintenance', '503 maintenance'], array_map($said, $replies), 'the database away: all three answer 503');
ok(microtime(true) - $start < 5 && !array_filter($replies, fn ($r) => (int) ($r['headers']['retry-after'] ?? 0) < 1), 'at once, each with Retry-After: the game keeps playing from its queue',
    round(microtime(true) - $start, 2));

finish();

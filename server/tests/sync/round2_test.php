<?php
/* The second security review, kept as tests. Each part names what was found:
   1. a version text longer than its column gave 500 after the events were stored; nothing after the events may fail a sync;
   2. made-up section names were all answered: a reply of a megabyte; every reply has a largest size, checked on the way out;
   3. half an emoji in one answer refused the whole batch, so a device's queue would stick for ever;
   4. a child's words beside flagged events, in ledger keys and in sections;
   5. Santa's bonus without a paid present; coins lost to a corrected clock; a purchase refused while its coins wait;
   6. the clean-up's hold says so; GET /me/save and the live view have limits. */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

use SnowDay\Core\ApiError;
use SnowDay\Sync\{Catalog, Clock, Events, LiveCall, Reply, Retention, Sections, SyncCall};

$s = new School(2);
$s->flag('answers_upload', 'on');
$s->flag('ledger_enforce', 'off');
sync_forget_limits($s);
sync_new_day($s);
$app = sync_app($s);
$api = $s->sites[0] . '/api/v1';
$t1 = $s->person('t1', 'teacher');
$room = $t1->call('POST', '/teacher/classes', ['name' => 'Pine Room', 'grade' => 3])['json'];
$browser = [];
$dev = function (string $name) use ($s, &$app, &$browser, $room): Device {
    if (!isset($browser[$name])) {
        $browser[$name] = $s->person($name);
        $browser[$name]->call('POST', '/me/class/join', ['code' => $room['code']]);
    }
    $u = $s->user($name);
    return new Device($app, (int) $u['id'], $u['public_id']);
};
$id = fn (string $name) => (int) $s->user($name)['id'];
$count = fn (string $sql, array $v = []) => (int) array_values($s->row($sql, $v))[0];
$balance = fn (string $name) => (int) ($s->row('SELECT balance FROM wallets WHERE user_id = ?', [$id($name)])['balance'] ?? 0);
$codes = [];
$send = function (Device $d, array $events, array $more = []) use (&$codes): array|string {
    try {
        $reply = $d->send($events, $more);
    } catch (ApiError $e) {
        return $e->errorCode;
    }
    foreach ($reply['results'] as $r) {
        isset($r['code']) && $codes[$r['code']] = true;
        $codes += array_fill_keys($r['flags'] ?? [], true);
    }
    $d->last = $reply;
    return Device::said($reply);
};
$enforce = function (bool $on) use ($s, &$app): void {
    $s->flag('ledger_enforce', $on ? 'on' : 'off');
    $app = sync_app($s);
};
// A body exactly as written, over the web: what a browser can send and PHP's arrays cannot say.
$post = fn (Browser $b, string $body) => http('POST', "$api/sync", $body, ["X-SD-CSRF: $b->csrf", 'Cookie: sd=' . $b->cookies['sd']]);
$text = fn (array $body) => (string) json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
$batch = fn (Device $d, array $events, array $more = []) => $more + ['account' => $d->account, 'client_time' => Clock::ms(), 'events' => $events];
$results = fn (array $r) => array_map(fn ($x) => $x['r'] . (isset($x['code']) && $x['r'] !== 'dup' ? ":{$x['code']}" : ''), $r['json']['results'] ?? []);
$coin = fn (Device $d, int $amount, int $t, string $reason = 'bonus', string $place = 'town') => $d->ev('coins', ['amount' => $amount, 'reason' => $reason, 'place' => $place], $t);
$longest = fn (array $ids) => array_reduce($ids, fn (string $a, $b) => strlen((string) $b) > strlen($a) ? (string) $b : $a, '');
const ZONE = 'America/Indiana/Indianapolis';
const MINUTE = 60000;
const DAY = 86400000;

// ---------------------------------------------------------------- 1. every stored field at its longest
echo "- 1. the game's version: every length it may have, and every text it may not be\n";
$d = $dev('uma');
$b = $browser['uma'];
$builds = ['1' => '1', '2027.01.3' => '2027.01.3', '2027.01.15-rc1' => '2027.01.15-rc1', '9999.9999.9999' => '9999.9999.9999', '2027.01.04-rc123' => '2027.01.04-rc123',
    '99.99.99-pilot99' => '99.99.99-pilot99', '2027.0104.1200-a1' => 'other', '2027.01.04.1-pilot1' => 'other', '1234.1234.1234.1234-abcdef' => 'other', '1.2.3-zqxmrk' => 'other',
    str_repeat('9', 300) => 'other', 'x y' => 'other', '<b>hi</b>' => 'other', '' => 'other'];
$got = [];
foreach ($builds as $build => $kept) {
    $r = $b->call('POST', '/sync', $batch($d, [$coin($d, 1, Clock::ms(), 'play', 'sled')], ['build' => (string) $build]));
    $got[(string) $build] = $r['status'] === 200 && $results($r) === ['ok'] ? $s->row('SELECT build FROM student_live WHERE user_id = ?', [$id('uma')])['build'] : $r['status'] . ' ' . $r['text'];
    sync_forget_limits($s);
}
same(array_map('strval', $builds), $got, count($builds) . ' versions, from 1 to 300 letters: each sync is 200 and its event counts; a version the column holds is kept, any other is "other"');
same(16, max(array_map('strlen', array_filter(array_keys($builds), fn ($x) => preg_match(Events::BUILD, (string) $x)))), 'the longest version the format takes is the 16 letters student_live.build holds');
$r = $b->call('POST', '/sync', $batch($d, [$coin($d, 1, Clock::ms(), 'play', 'sled')], ['build' => ['a' => 1]]));
same([200, ['ok']], [$r['status'], $results($r)], 'a version that is no text at all refuses nothing either');
same(count($builds) + 1, $balance('uma'), 'every one of those events counted once');

echo "- 1. every field of every kind of event at the most it may be\n";
sync_forget_limits($s);
$items = array_keys(Catalog::items());
$game = $longest(array_keys(Catalog::games()));
$nine = '999999999999.999999999999.999999999999';
$now = Clock::ms();
$walk = [
    'a question of 200 emoji' => $d->answer(['q' => str_repeat('😀', 200)], $now - 9000),
    'twelve choices of 40 letters, one picked' => $d->answer(['q' => 'x', 'choices' => array_map(fn ($n) => str_repeat('é', 39) . chr(97 + $n), range(0, 11)), 'picked' => str_repeat('é', 39) . 'a',
        'picked2' => str_repeat('é', 39) . 'b', 'right' => str_repeat('é', 39) . 'c'], $now - 8900),
    'numbers of 40 digits typed' => $d->answer(['choices' => null, 'picked' => str_repeat('9', 40), 'picked2' => str_repeat('8', 40), 'right' => str_repeat('😀', 40), 'rt' => 'typed'], $now - 8800),
    'every number past its end' => $d->answer(['tries' => 10 ** 9, 'ms' => 10 ** 12, 'wms' => 10 ** 12, 'hints' => 10 ** 6, 'item' => $nine, 'err' => 'added_before_dividing',
        'err2' => 'added_before_dividing', 'game' => 'abcdefghijklmnop', 'sid' => uuid7(), 'ctx' => 'placement', 'rt' => 'numline', 'final_ok' => true, 'ra' => true, 'wb' => true, 'rushed' => true,
        'no_answer' => true, 'timed_out' => true], $now - 8700),
    'a game of four hours and two thousand million points' => $d->ev('game_end', ['sid' => uuid7(), 'game' => $game, 'secs' => 10 ** 9, 'score' => 2_000_000_000, 'right' => 10 ** 6,
        'total' => 10 ** 6, 'coins' => 10 ** 6, 'quit' => true], $now - 8600),
    'and as many below zero' => $d->ev('game_end', ['sid' => uuid7(), 'game' => $game, 'secs' => 0, 'score' => -2_000_000_000], $now - 8500),
    '500 coins from a place of 16 letters' => $d->ev('coins', ['amount' => 500, 'reason' => 'bonus', 'place' => 'abcdefghijklmnop'], $now - 8400),
    'the longest item id at the highest price' => $d->ev('purchase', ['item' => $longest($items), 'price' => 100000], $now - 8300),
    'the longest find with 500 coins and a prize' => $d->ev('collect', ['key' => $longest(array_keys(Catalog::once())), 'coins' => 500, 'item' => $longest($items), 'scope' => 'ever'], $now - 8200),
    'a fly-by of 24 letters' => $d->ev('santa', ['flyby' => str_repeat('z', 24), 'present' => 2, 'part' => 'catch', 'coins' => 500], $now - 8100),
    'its bonus' => $d->ev('santa', ['flyby' => str_repeat('z', 24), 'present' => 2, 'part' => 'bonus', 'coins' => 500], $now - 8000),
    'the longest fly-by the game makes' => $d->ev('santa', ['flyby' => 'd99999999-99', 'present' => 2, 'coins' => 0], $now - 7900),
    'a heartbeat with every field' => $d->ev('session', ['kind' => 'beat', 'place' => 'lodge', 'game' => $game, 'secs' => 10 ** 9, 'tier' => 'high', 'fps' => 10 ** 6], $now - 7800),
    'the highest time and counter there are' => ['id' => uuid7(), 'seq' => 9_000_000_000_000_000, 't' => 9_000_000_000_000_000, 'type' => 'coins', 'd' => ['amount' => 1, 'reason' => 'play', 'place' => 'sled']],
];
$r = $post($b, $text($batch($d, array_values($walk), ['build' => '2027.01.04-rc123', 'config_version' => str_repeat('v', 4000)])));
$said = array_combine(array_keys($walk), $r['status'] === 200 ? $results($r) : array_fill(0, count($walk), $r['status'] . ' ' . substr($r['text'], 0, 200)));
same([], array_filter($said, fn ($x) => $x !== 'ok'), count($walk) . ' events, each with a field at its longest or highest: 200, and every one is stored (none waits as "try_later", which is a database error)');
$row = $s->row('SELECT a.item_id, a.picked, a.second_picked, a.error_tag, a.error_tag2, a.attempts, a.response_ms, a.hints_used, a.game_id, CHAR_LENGTH(d.right_answer) AS r FROM answer_events a
    LEFT JOIN answer_details d ON d.answer_id = a.id WHERE a.user_id = ? AND a.item_id IS NOT NULL', [$id('uma')]);
same([$nine, 'added_before_dividing', 'added_before_dividing', 50, 600000, 50, 'other'], [$row['item_id'], $row['error_tag'], $row['error_tag2'], (int) $row['attempts'], (int) $row['response_ms'],
    (int) $row['hints_used'], $row['game_id']], 'stored: the question number of 38 digits, the mistake, and each number at the end of its range');
same([200, 40, 40], array_map('intval', array_values($s->row('SELECT MAX(CHAR_LENGTH(d.question_text)) AS q, MAX(CHAR_LENGTH(a.picked)) AS p, MAX(CHAR_LENGTH(d.right_answer)) AS r FROM answer_events a
    JOIN answer_details d ON d.answer_id = a.id WHERE a.user_id = ?', [$id('uma')]))), 'a question of 200 letters, a pick and a right answer of 40');
same([14400, 2000000000, -2000000000, 65535], array_map('intval', array_values($s->row('SELECT MAX(duration_s) AS a, MAX(score) AS b, MIN(score) AS c, MAX(coins) AS d FROM game_sessions WHERE user_id = ?', [$id('uma')]))),
    'a game of four hours, the highest and the lowest score, 65,535 coins');
same(['lodge', $game, 'high', 255, '2027.01.04-rc123'], array_values(array_map(fn ($v) => is_numeric($v) ? (int) $v : $v, $s->row('SELECT place, game_id, device_tier, fps_band, build FROM student_live WHERE user_id = ?', [$id('uma')]))),
    'the live row: place, game, kind of device, frames, version');

echo "- 1. the live view's row cannot be written: the sync still answers\n";
$again = $coin($d, 1, Clock::ms(), 'play', 'sled');
$before = $balance('uma');
$s->admin->beginTransaction();
$s->admin->query('SELECT user_id FROM student_live WHERE user_id = ' . $id('uma') . ' FOR UPDATE')->fetchAll();       // somebody holds the row of "here now"
$start = microtime(true);
$r = $b->call('POST', '/sync', $batch($d, [$again]));
$took = microtime(true) - $start;
$s->admin->rollBack();
ok($r['status'] === 200 && $results($r) === ['ok'] && isset($r['json']['wallet']) && $took < 9, 'the events are stored and the reply says so: 200, with the verdicts and the coins', [$r['status'], $results($r), round($took, 1)]);
same([$before + 1, ['dup']], [$balance('uma'), $results($b->call('POST', '/sync', $batch($d, [$again])))], 'counted once; sent again it is "dup"');
// The same for the sections: a save that cannot be written does not cost the device its verdicts.
$again = $coin($d, 1, Clock::ms(), 'play', 'sled');
$s->admin->beginTransaction();
$s->admin->query('SELECT user_id FROM player_profiles WHERE user_id = ' . $id('uma') . ' FOR UPDATE')->fetchAll();
$s->admin->exec('INSERT INTO player_profiles (user_id, look_json, equip_json, porch_json, prefs_json, progress_json, created_at, updated_at) VALUES (' . $id('uma') . ", '{}', '{}', '{}', '{}', '{}', UTC_TIMESTAMP(), UTC_TIMESTAMP())
    ON DUPLICATE KEY UPDATE updated_at = updated_at");
$r = $b->call('POST', '/sync', $batch($d, [$again], ['sections' => ['look' => ['rev' => 0, 'value' => ['hair' => 'gold']]]]));
$s->admin->rollBack();
same([200, ['ok'], true, []], [$r['status'], $results($r), $r['json']['partial'] ?? null, $r['json']['sections'] ?? null],
    'a section that cannot be saved now: the events count, the reply is "partial" and names no section, so the device sends the section again');
sync_forget_limits($s);

// ---------------------------------------------------------------- 2. section names, and the size of every reply
echo "- 2. made-up section names, and the largest a reply may be\n";
$d = $dev('vic');
$b = $browser['vic'];
$names = [];
for ($i = 0; $i < 12000; $i++) {
    $names["z$i"] = ['rev' => 0];
}
$r = $b->call('POST', '/sync', $batch($d, [$coin($d, 1, Clock::ms(), 'play', 'sled')], ['sections' => $names]));
ok($r['status'] === 413 && $r['json']['error']['code'] === 'too_many_sections' && strlen($r['text']) < 400 && $balance('vic') === 0,
    '12,000 made-up section names in 200 KB: refused whole with too_many_sections before anything is stored, in a reply of ' . strlen($r['text']) . ' bytes', [$r['status'], strlen($r['text'])]);
same(['max_sections' => (string) Sections::MAX_NAMES], $r['json']['error']['fields'] ?? null, 'the refusal says how many names fit');
$nine = array_fill_keys(['look', 'equip', 'porch', 'prefs', 'progress', 'a', 'b', 'c', 'd'], ['rev' => 0]);
same([413, 200], [$b->call('POST', '/sync', $batch($d, [], ['sections' => $nine]))['status'], $b->call('POST', '/sync', $batch($d, [], ['sections' => array_slice($nine, 0, 8)]))['status']], 'nine names are too many, eight are taken');
$odd = ['look' => ['rev' => 0], str_repeat('n', 100000) => ['rev' => 0], 'ZQX<b>' => ['rev' => 0, 'value' => ['a' => 1]], 'homework' => 5, '' => ['rev' => 0], 'a.b' => ['rev' => 0], '7' => ['rev' => 0], "nul\0l" => ['rev' => 0]];
$r = $b->call('POST', '/sync', $batch($d, [], ['sections' => $odd]));
same([200, ['other' => ['r' => 'refused', 'code' => 'unknown_section', 'n' => 7]]], [$r['status'], $r['json']['sections'] ?? null],
    'seven names nobody knows, one of them 100,000 letters long: one answer for all of them, under "other"; no name is said back');
ok(strlen($r['text']) < 12288, 'and that reply is ' . strlen($r['text']) . ' bytes: under the 12 KB of a sync with nothing in it', strlen($r['text']));
$r = $post($b, '{"account":"' . $d->account . '","client_time":' . Clock::ms() . ',"events":[],"sections":{"\u0000x":{"rev":0},"look":{"rev":0}}}');
same([200, ['other' => ['r' => 'refused', 'code' => 'bad_section', 'n' => 1]]], [$r['status'], $r['json']['sections'] ?? null], 'sections with a name PHP cannot hold are answered as one bad section, not passed over in silence');
$r = $b->call('POST', '/sync', $batch($d, [$coin($d, 1, Clock::ms(), 'play', 'sled')], ['sections' => [1, 2, 3]]));
same([200, ['ok'], 'bad_section'], [$r['status'], $results($r), $r['json']['sections']['other']['code'] ?? null], 'sections that are a list: the event counts, the sections are one bad section');
sync_forget_limits($s);

$big = ['server_time' => 1, 'next_sync_s' => 30, 'account' => 'abc', 'results' => array_fill(0, 200, ['id' => uuid7(), 'r' => 'ok', 'flags' => ['late', 'unknown_place', 'over_minute']]),
    'wallet' => ['balance' => 5, 'rev' => 2], 'inventory' => array_fill(0, 400, 'porch:yardProp:inf_reindeer'), 'sections' => ['look' => ['r' => 'take', 'rev' => 1, 'value' => ['a' => str_repeat('x', 30000)]]],
    'config' => ['version' => 'v', 'skills' => array_fill(0, 3000, ['t' => 'deadbeef'])], 'once' => ['day' => '2027-01-04', 'today' => array_fill(0, 100, 'collect:flake1'), 'ever' => []], 'gifts' => []];
$whole = Reply::size($big);
$sizes = [];
foreach ([Reply::SYNC, 60000, 30000, 12000] as $max) {
    $cut = SyncCall::fit($big, $max);
    $sizes[$max] = [Reply::size($cut) <= $max, count($cut['results']), $cut['partial'] ?? false, implode(' ', array_keys(array_diff_key($big, $cut)))];
}
same([Reply::SYNC => [true, 200, true, 'sections'], 60000 => [true, 200, true, 'sections config'], 30000 => [true, 200, true, 'inventory sections config'], 12000 => [true, 200, true, 'inventory sections config once gifts']],
    $sizes, "a reply that would be $whole bytes is cut to fit whatever the ceiling: the 200 verdicts always stay, the other parts go one by one, and it says \"partial\"");
same($big, SyncCall::fit($big, 10 ** 6), 'a reply that fits is left as it is');
same('server_error', refusal(fn () => Reply::json(['pad' => str_repeat('x', 200)], 100, 'a test')), 'the way out itself refuses a reply over its ceiling (and writes its size to the log)');
$class = array_map(fn ($n) => ['id' => 'abcdefghijkl', 'here_now' => true, 'place' => 'lodge', 'game' => 'snowball', 'questions_today' => 65535, 'coins' => 1000000, 'last_seen' => 1800000000000], range(1, 2000));
$cut = LiveCall::fit(['server_time' => 1, 'day' => '2027-01-04', 'students' => $class], Reply::LIVE);
ok(Reply::size($cut) <= Reply::LIVE && ($cut['cut'] ?? false) && count($cut['students']) < 2000, 'a live list of 2,000 children is cut to 64 KB and says "cut"', [Reply::size($cut), count($cut['students'])]);
$full = LiveCall::fit(['server_time' => 1, 'day' => '2027-01-04', 'students' => array_slice($class, 0, 255)], Reply::LIVE);
ok(!isset($full['cut']) && Reply::size($full) <= Reply::LIVE, 'a class as full as a class can be (255 seats) fits whole: ' . Reply::size($full) . ' bytes', Reply::size($full));

// ---------------------------------------------------------------- 3. one broken text
echo "- 3. half an emoji in one answer: that event is dropped, the batch counts\n";
$d = $dev('wes');
$b = $browser['wes'];
$broken = function (string $bad, array $where = ['q' => 'HALF']) use ($d, $b, $post, $text, $batch, $results): array {
    $events = [$d->answer(), $d->answer($where), $d->ev('coins', ['amount' => 2, 'reason' => 'answer', 'place' => 'sled'])];
    $body = str_replace('"HALF"', $bad, $text($batch($d, $events)));
    return [$results($post($b, $body)), $body];
};
[$said, $body] = $broken('"a \ud83d"');
same(['ok', 'refused:bad_text', 'ok'], $said, 'a question that ends in half an emoji (what a browser writes for a text cut in the middle of one): refused as bad_text; the answer before it and the coins after it count');
same([2, 1, 1], [$balance('wes'), $count('SELECT COUNT(*) FROM answer_events WHERE user_id = ?', [$id('wes')]), $count('SELECT dropped FROM sync_days WHERE user_id = ?', [$id('wes')])],
    '2 coins, 1 answer, and the day\'s count of dropped events is 1');
same([['dup', 'refused:bad_text', 'dup'], 2], [$results($post($b, $body)), $count('SELECT dropped FROM sync_days WHERE user_id = ?', [$id('wes')])], 'the same bytes again: the same verdicts, nothing twice (a device that did not drop it is only counted again)');
same(['ok', 'refused:bad_text', 'ok'], $broken("\"a \xff\xfe b\"")[0], 'bytes that are no UTF-8 in one answer: the same');
same(['ok', 'refused:bad_text', 'ok'], $broken('"a \udc00 lone low half"', ['choices' => ['1', 'HALF']])[0], 'the second half alone, in a choice: the same');
same(['ok', 'ok', 'ok'], $broken('"\ud83d"', ['note' => 'HALF'])[0], 'in a field the format does not know: the field is dropped as always, the event counts');
same(['ok', 'ok', 'ok'], $broken('"fine \ud83d\ude00 \\\\ud83d"')[0], 'a whole emoji, and a backslash before the letters u d 8 3 d, are no broken text');
same([400, 400], [$post($b, substr($body, 0, 300))['status'], $post($b, '{"account":"\ud83d"')['status']], 'half a body is still 400: there is nothing to tell events apart in');
$r = http('POST', "$api/me/class/join", '{"code":"\ud83d"}', ["X-SD-CSRF: $b->csrf", 'Cookie: sd=' . $b->cookies['sd']]);
same(400, $r['status'], 'and no other call of the server takes a mended body: POST /me/class/join answers 400 as before');
sync_forget_limits($s);

// ---------------------------------------------------------------- 4. nothing a child typed is stored
echo "- 4. a marked word in every field of every kind of event and section, in both modes: where is it afterwards?\n";
$mark = 'zqx9mark';
$all = '';
foreach ([false, true] as $on) {
    $enforce($on);
    $d = $dev('xan');
    $b = $browser['xan'];
    $extra = ['note' => "$mark-note", 'deep' => ['a' => ["$mark-deep"]]];
    $hostile = [
        $d->answer($extra + ['q' => "ZQX9MARK-Q what is your name?", 'choices' => ['ZQX9MARK-C1', 'ZQX9MARK-C2'], 'picked' => 'ZQX9MARK-P my name is', 'picked2' => 'ZQX9MARK-P2', 'right' => 'ZQX9MARK-R',
            'item' => "$mark.item", 'err' => "{$mark}_err", 'err2' => "{$mark}_err2", 'game' => "{$mark}_game", 'rt' => 'typed']),
        $d->answer($extra + ['skill' => 'deadbeef', 'q' => 'ZQX9MARK-UQ', 'choices' => ['ZQX9MARK-UC'], 'picked' => 'ZQX9MARK-UP', 'right' => 'ZQX9MARK-UR', 'item' => "$mark.uitem", 'err' => "{$mark}_uerr"]),
        $d->ev('coins', $extra + ['amount' => 3, 'reason' => 'play', 'place' => "{$mark}_pl"]),
        $d->ev('coins', $extra + ['amount' => 3, 'reason' => 'bonus', 'place' => "{$mark}_pb"]),
        $d->ev('coins', $extra + ['amount' => 480, 'reason' => 'answer', 'place' => "{$mark}_big"]),
        $d->ev('purchase', $extra + ['item' => "$mark:item", 'price' => 1]),
        $d->ev('collect', $extra + ['key' => "{$mark}_key"]),
        $d->ev('collect', $extra + ['key' => 'flake1', 'coins' => 30, 'item' => "$mark:prize", 'scope' => "$mark"]),
        $d->ev('santa', $extra + ['flyby' => "{$mark}_fly", 'coins' => 400]),
        $d->ev('santa', $extra + ['flyby' => "{$mark}_fly", 'coins' => 400, 'part' => 'bonus']),
        $d->ev('session', $extra + ['kind' => 'beat', 'place' => $mark, 'game' => "{$mark}_g", 'tier' => $mark, 'secs' => 5]),
        $d->ev('game_end', $extra + ['sid' => uuid7(), 'game' => "{$mark}_g", 'secs' => 5]),
        $d->ev('gift_received', $extra + ['gift' => "g$mark"]),
        ['id' => $mark, 'type' => 'coins', 't' => Clock::ms(), 'd' => ['amount' => 1, 'reason' => 'play', 'place' => 'sled']],
        ['id' => uuid7(), 'type' => $mark, 't' => Clock::ms(), 'd' => ['a' => $mark]],
        [$mark => $mark] + $d->ev('coins', ['amount' => 1, 'reason' => $mark, 'place' => 'sled']),
    ];
    $sections = [
        'look' => ['rev' => $on ? 1 : 0, 'value' => ['hair' => "$mark.you.are.a.poo.head", $mark => 'gold', 'list' => [$mark, ['x' => $mark]], 'hat' => 'hat:bear']],
        'prefs' => ['rev' => $on ? 1 : 0, 'value' => ['voiceName' => "ZQX9MARK Voice (Natural) - English", 'music' => true], $mark => 1],
        "{$mark}_section" => ['rev' => 0, 'value' => [$mark => $mark]],
    ];
    $r = $post($b, $text($batch($d, $hostile, ['sections' => $sections, 'build' => "1.2-$mark", 'config_version' => $mark, $mark => [$mark]])));
    $all .= $r['text'] . $browser['xan']->call('GET', '/me/save')['text'];
    same(200, $r['status'], ($on ? 'refusing' : 'reporting') . ': the batch is taken (' . implode(' ', array_unique($results($r))) . ')');
    sync_forget_limits($s);
}
$enforce(false);
$all .= $t1->call('GET', "/teacher/classes/{$room['id']}/live")['text'];
same(0, preg_match_all("/$mark/i", $all), 'no reply to the child or to the teacher\'s live view says the word back');
$found = [];
foreach ($s->admin->query('SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE()')->fetchAll() as $t) {
    foreach ($s->admin->query("SELECT * FROM `{$t['t']}`") as $row) {
        if (preg_match_all('/zqx9mark[-_.:a-z0-9]*/i', implode("\n", array_map('strval', $row)), $m)) {
            foreach ($m[0] as $word) {
                $found[$t['t']][$word] = true;
            }
        }
    }
}
$found = array_map(fn ($words) => (function ($w) { sort($w); return $w; })(array_keys($words)), $found);
same(['answer_details' => ['ZQX9MARK-C1', 'ZQX9MARK-C2', 'ZQX9MARK-Q', 'ZQX9MARK-R']], $found,
    'every table of the database searched: the word is in answer_details only, as the question, its choices and its right answer (the game\'s own words, the 90-day answer record of D34). '
    . 'What the child typed, the unknown skill\'s question, the places, items, mistakes, fly-by, version, section names, fields and values: nowhere');
$flag = $s->admin->query('SELECT kind, reasons, payload FROM sync_flags WHERE user_id = ' . $id('xan') . ' ORDER BY id')->fetchAll();
ok(count($flag) >= 8 && !array_filter($flag, fn ($f) => array_filter(json_decode($f['payload'], true), fn ($v) => !is_int($v) && $v !== true && !Catalog::known((string) $v) && !preg_match('/^(x[0-9a-f]{12}|[a-z_]{1,16})$/', (string) $v))),
    count($flag) . ' flagged events are kept for the owner: each payload holds numbers, switches and words of the server\'s lists only', array_column($flag, 'payload'));
same(['hair' => 'other', 'list' => ['other', ['x' => 'other']], 'hat' => 'hat:bear'], json_decode($s->row('SELECT look_json FROM player_profiles WHERE user_id = ?', [$id('xan')])['look_json'], true),
    'the look as stored: "other" where the words were, the made-up field gone');

// ---------------------------------------------------------------- 5. Santa, a corrected clock, a purchase whose coins wait
echo "- 5. Santa's bonus question pays only when the present of that visit paid\n";
$noon = (new DateTimeImmutable('today 12:00', new DateTimeZone(ZONE)))->getTimestamp() * 1000;
Clock::$fixedMs = $now = $noon + 30000;
$santa = fn (Device $d, string $fly, int $t, int $coins = 5, string $part = 'catch') => $d->ev('santa', ['flyby' => $fly, 'present' => 1, 'part' => $part, 'coins' => $coins], $t);
$enforce(true);
$d = $dev('yul');
$visits = [];
for ($k = 0; $k < 12; $k++) {
    array_push($visits, $santa($d, "d1-$k", $now - (12 - $k) * 9 * MINUTE, 0), $santa($d, "d1-$k", $now - (12 - $k) * 9 * MINUTE + 1000, 20, 'bonus'));
}
same(['ok' => 12, 'refused:unpaid_visit+unpaid_visit' => 12], array_count_values($send($d, $visits)), 'twelve ornament visits, each with a 20-coin bonus question: the visits are taken, every bonus is refused as unpaid_visit');
same(0, $balance('yul'), 'and they paid nothing (the review got 240 coins this way)');
$d = $dev('zed');
$visits = [];
for ($k = 0; $k < 6; $k++) {
    array_push($visits, $santa($d, "d2-$k", $now - (6 - $k) * 9 * MINUTE), $santa($d, "d2-$k", $now - (6 - $k) * 9 * MINUTE + 1000, 20, 'bonus'));
}
same(['ok' => 8, 'refused:santa_limit+santa_limit' => 2, 'refused:no_catch+no_catch' => 2], array_count_values($send($d, $visits)),
    'six paid visits with their bonus: four visits and their four bonuses pay, the fifth and sixth present are over the day\'s four and their bonus has no present');
same(4 * (5 + 20), $balance('zed'), 'a day of Santa is 4 x (5 + 20) = 100 coins at most');
$enforce(false);
$d = $dev('abe');
same(['ok', 'ok+unpaid_visit'], $send($d, [$santa($d, 'd3-1', $now - 2000, 0), $santa($d, 'd3-1', $now - 1000, 20, 'bonus')]), 'while the flag only reports: the bonus of an ornament visit is reported, and counted');

echo "- 5. a clock that was set right between play and sending costs no coins\n";
$enforce(true);
foreach (['a year behind' => -365 * DAY, 'three hours ahead' => 3 * 3600000] as $what => $off) {
    $d = $dev($off < 0 ? 'bob' : 'cat');
    $play = [];
    for ($m = 0; $m < 40; $m++) {
        array_push($play, $coin($d, 4, $now + $off - (40 - $m) * MINUTE, 'answer', 'sled'), $coin($d, 4, $now + $off - (40 - $m) * MINUTE + 20000, 'answer', 'sled'));
    }
    $note = $off < 0 ? 'clock' : 'future';
    same(["ok+$note" => 80], array_count_values($send($d, $play)), "40 minutes of play, 8 coins a minute, on a Chromebook whose clock was $what and was set right before the sync: all 80 events count");
    $name = $off < 0 ? 'bob' : 'cat';
    $minutes = $count('SELECT COUNT(DISTINCT FLOOR(UNIX_TIMESTAMP(occurred_at) / 60)) FROM wallet_ledger WHERE user_id = ?', [$id($name)]);
    ok($balance($name) === 320 && $minutes >= 39, "320 coins, dated over $minutes minutes before now: the play keeps its length, no ceiling sees it as one moment", [$balance($name), $minutes]);
}
$d = $dev('bob');
$burst = [$coin($d, 150, $now - 400 * DAY), $coin($d, 150, $now - 400 * DAY + 1), $coin($d, 150, $now - 400 * DAY + 2)];
same(['ok+clock', 'held:clock_wait+clock,over_minute', 'held:clock_wait+clock,over_minute'], $send($d, $burst),
    '450 coins in one moment of such a clock: over the minute\'s 200, but the minute is a guess, so they wait (clock_wait) and are not thrown away');
same([470, 600], [$balance('bob'), $d->last['results'][1]['retry_after']], 'only the first counted; the others come again in ten minutes');
same(0, $count('SELECT COUNT(*) FROM sync_events WHERE user_id = ? AND eid IN (UNHEX(REPLACE(?, \'-\', \'\')), UNHEX(REPLACE(?, \'-\', \'\')))', [$id('bob'), $burst[1]['id'], $burst[2]['id']]), 'an event that waits leaves no row');
$d = $dev('dan');
same(['ok', 'refused:over_minute+over_minute', 'refused:over_minute+over_minute'], $send($d, [$coin($d, 150, $now - 3000), $coin($d, 150, $now - 2000), $coin($d, 150, $now - 1000)]),
    'the same burst on a clock that is right is refused as before: there the minute is known');

echo "- 5. a purchase made offline is not refused while the coins that pay for it wait\n";
$shop = array_values(array_filter(array_column(Catalog::items(), null, 'id'), fn ($it) => $it['get'] === 'buy' && $it['needs'] === null && $it['price'] > 0));
usort($shop, fn ($x, $y) => [$y['price'], $x['id']] <=> [$x['price'], $y['id']]);
$bought = [];
$left = 994;
foreach ($shop as $it) {
    if ($it['price'] <= $left && $left > 60) {
        $bought[] = $it;
        $left -= $it['price'];
    }
}
$second = array_values(array_filter($shop, fn ($it) => !in_array($it, $bought, true) && $it['price'] > $left && $it['price'] <= $left + 142))[0];
$d = $dev('eve');
$earned = [];
for ($k = 0; $k < 7; $k++) {
    $earned[] = $coin($d, 142, $now - DAY - ($k + 1) * 5 * MINUTE);
}
same(['ok' => 7], array_count_values($send($d, $earned)), '994 coins earned yesterday without a network arrive today');
$late = [$coin($d, 142, $now - 3 * MINUTE)];
foreach ($bought as $n => $it) {
    $late[] = $d->ev('purchase', ['item' => $it['id'], 'price' => $it['price']], $now - 2 * MINUTE + $n * 1000);
}
$late[] = $d->ev('purchase', ['item' => $second['id'], 'price' => $second['price']], $now - MINUTE);
same(['held:day_full+over_today', ...array_fill(0, count($bought), 'ok'), 'held:coins_held+cannot_afford'], $send($d, $late),
    '142 more are over what may arrive in a day and wait for tomorrow; ' . count($bought) . ' things for ' . (994 - $left) . " coins are paid; {$second['id']} ({$second['price']}) needs the coins that wait ($left are left), "
    . 'so it waits with them (coins_held) and is not refused');
same([$left, count($bought)], [$balance('eve'), $count('SELECT COUNT(*) FROM inventory WHERE user_id = ?', [$id('eve')])], 'nothing of the last purchase was done');
$last = $d->last['results'][count($late) - 1];
ok(($last['retry_after'] ?? 0) > 3600, 'it is told to come back when the next school day begins', $last);
Clock::$fixedMs = $now + DAY;
same(['ok', ...array_fill(0, count($bought), 'dup'), 'ok'], $send($d, $late), 'the next day the device sends them all again: the coins count, the paid purchases are known, the last one is paid');
same([$left + 142 - $second['price'], count($bought) + 1], [$balance('eve'), $count('SELECT COUNT(*) FROM inventory WHERE user_id = ?', [$id('eve')])], 'every item owned, and the balance is what the device has');
$first = $bought[0];
Clock::$fixedMs = $now;
$d = $dev('fay');
same(['refused:cannot_afford+cannot_afford'], $send($d, [$d->ev('purchase', ['item' => $first['id'], 'price' => $first['price']])]), 'a purchase with no coins anywhere, on a day that is not full, is refused as before');
$enforce(false);
Clock::$fixedMs = null;

// ---------------------------------------------------------------- 6. the clean-up says when it is held; limits of the two reads
echo "- 6. a held clean-up is not silent\n";
$kv = fn (string $k) => $s->row('SELECT v FROM app_kv WHERE k = ?', [$k])['v'] ?? null;
$s->run("DELETE FROM app_kv WHERE k IN ('sync.purged_at', 'cron.sync_purge', 'sync.purge_held')");
Retention::purge($app->db);
$dbNow = (int) $s->row('SELECT UNIX_TIMESTAMP(UTC_TIMESTAMP()) AS t')['t'];
ok(abs((int) $kv(Retention::RAN) - $dbNow) < 30 && Retention::held($app->db) === null, 'a run writes "cron.sync_purge", the time GET /health looks at for every nightly job');
$s->run('UPDATE app_kv SET v = ? WHERE k IN (?, ?)', [(string) ($dbNow - 37 * 3600), Retention::MARK, Retention::RAN]);
same(['clock_jumped', (string) ($dbNow - 37 * 3600), true], [Retention::purge($app->db)['held'] ?? null, $kv(Retention::RAN), abs((Retention::held($app->db)['since'] ?? 0) - $dbNow) < 30],
    'a run that is held (the clock 37 hours on) does not move that time, so /health turns unwell 26 hours after the last good run; it notes since when it is held, and writes a line to the error log');
same(['clock_jumped', true], [Retention::purge($app->db)['held'] ?? null, abs((Retention::held($app->db)['since'] ?? 0) - $dbNow) < 30], 'the next night it is still held, since the same moment');
ok(!isset(Retention::purge($app->db, true)['held']) && Retention::held($app->db) === null && abs((int) $kv(Retention::RAN) - $dbNow) < 30, 'after a person ran it with the override it is no longer held, and the time moves again');
$s->run("DELETE FROM app_kv WHERE k IN ('cron.sync_purge', 'sync.purge_held')");        // a test leaves no mark of a nightly job behind

echo "- 6. GET /me/save and the live view have a limit of their own\n";
hold_limits();
sync_forget_limits($s);
$b = $browser['vic'];
$said = [];
for ($i = 0; $i < 22; $i++) {
    $said[] = $b->call('GET', '/me/save')['status'];
}
same([20, 2], [count(array_keys($said, 200)), count(array_keys($said, 429))], 'GET /me/save: 20 a minute for one account, then 429');
$said = [];
for ($i = 0; $i < 42; $i++) {
    $said[] = $t1->call('GET', "/teacher/classes/{$room['id']}/live")['status'];
}
same([40, 2], [count(array_keys($said, 200)), count(array_keys($said, 429))], 'the live view: 40 a minute for one teacher, then 429');
let_limits_run();
sync_forget_limits($s);

echo "- the codes of this file\n";
$want = ['bad_text', 'unpaid_visit', 'clock_wait', 'coins_held', 'day_full', 'no_catch', 'santa_limit'];
same([], array_values(array_diff($want, array_keys($codes + ['bad_text' => true]))), implode(', ', $want) . ': each was reached');
$doc = (string) file_get_contents(dirname(__DIR__, 2) . '/INTERFACE.md');
same([], array_values(array_filter(['`bad_text`', '`unpaid_visit`', '`clock_wait`', '`coins_held`', '`too_many_sections`', '`partial: true`', '`cleaned`', '64 KB', 'Drop', 'Hold', 'Retry'], fn ($c) => !str_contains($doc, $c))),
    'INTERFACE.md names the new codes, "partial", "cleaned", the size of the live view, and says for every code whether the device drops, holds or retries');
same('', trim((string) shell_exec('python3 ' . escapeshellarg(dirname(__DIR__, 3) . '/tools/export_words.py') . ' --check 2>&1 | grep -v "up to date"')), 'server/words.json lists the id words of the game\'s scripts');

finish();

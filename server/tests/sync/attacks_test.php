<?php
/* The attacks of the security review, kept as tests. Each part names what was tried:
   1. a save and a reply that grow without end (made-up items, finds and games);
   2. free text kept beside a flagged event, and megabytes of it in a day;
   3. a child's own words on the teacher's projectable live view;
   4. coin ceilings dodged with made-up dates; prizes and Santa's presents named by the device;
   5. a Chromebook whose clock is wrong losing a child's work;
   6. (the clean-up and its clock are in sync_test.php, "the nightly clean-up").
   The largest sizes that INTERFACE.md states are measured here, on an account that holds everything an account can hold. */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

use SnowDay\Core\{ApiError, Call, Request};
use SnowDay\Sync\{Apply, Catalog, Clock, Events, LiveCall, Retention, Sections, State};

$s = new School(2);
$s->flag('answers_upload', 'on');
$s->flag('ledger_enforce', 'off');
sync_forget_limits($s);
sync_new_day($s);
$app = sync_app($s);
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
$totals = fn (string $name) => sync_totals($s, $id($name));
$count = fn (string $sql, array $v = []) => (int) array_values($s->row($sql, $v))[0];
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
const ZONE = 'America/Indiana/Indianapolis';
$noon = (new DateTimeImmutable('today 12:00', new DateTimeZone(ZONE)))->getTimestamp() * 1000;
Clock::$fixedMs = $noon;
$now = $noon;
$coin = fn (Device $d, int $amount, int $t, string $reason = 'bonus', string $place = 'town') => $d->ev('coins', ['amount' => $amount, 'reason' => $reason, 'place' => $place], $t);

// ---------------------------------------------------------------- 1. a save without end
echo "- 1. made-up items, finds and games: nothing of them is kept, in any mode\n";
$d = $dev('gus');
$send($d, [$coin($d, 1, $now - 60000, 'play', 'sled')]);
$size = fn (string $name) => [strlen($browser[$name]->call('GET', '/me/save')['text']), strlen((string) json_encode($dev($name)->send([], ['config_version' => 'x'])))];
$before = [$totals('gus'), $size('gus')];
foreach ([false, true] as $on) {
    $enforce($on);
    $d = $dev('gus');
    $junk = [];
    for ($i = 0; $i < 66; $i++) {
        $junk[] = $d->ev('purchase', ['item' => sprintf('i%015d', $i), 'price' => 0]);
        $junk[] = $d->ev('collect', ['key' => sprintf('c%015d', $i), 'scope' => 'ever', 'item' => 'hat:aurora_crown']);
        $junk[] = $d->ev('game_end', ['sid' => uuid7(), 'game' => sprintf('g%015d', $i), 'secs' => 5, 'score' => 9]);
    }
    same(['refused:unknown_item' => 66, 'refused:unknown_key' => 66, 'refused:unknown_game' => 66], array_count_values($send($d, $junk)),
        '198 of them with ledger_enforce ' . ($on ? 'on' : 'off') . ': each refused with its code');
    same(array_fill(0, 198, 'refused'), array_map(fn ($x) => $x['r'], $d->send($junk)['results']), 'and refused again when sent again: no row was made to remember them by');
}
$enforce(false);
same($before, [$totals('gus'), $size('gus')], 'no event id, item, find, game or total was stored, and the save and an empty sync are byte for byte as long as before');
same([0, 1], [$count('SELECT COUNT(*) FROM sync_flags WHERE user_id = ?', [$id('gus')]), (int) ($s->row('SELECT events FROM sync_days WHERE user_id = ?', [$id('gus')])['events'] ?? 0)],
    'they are not on the owner\'s list and not in the day\'s count (which has the one real event): a refusal that keeps nothing costs the server nothing');

echo "- 1. the largest save there can be\n";
// An account that owns the whole catalogue, has made every find, met Santa twelve times today, played every game,
// filled every section to its last byte and has more gifts waiting than one reply shows.
$d = $dev('max');
$items = array_values(array_unique(array_map(fn ($i) => $i['id'], Catalog::items())));
$finds = Catalog::once();
$all = [];
foreach ($items as $n => $item) {
    $all[] = $d->ev('purchase', ['item' => $item, 'price' => Catalog::items()[$item]['price'] ?? 0], $now - 7200000 - $n * 1000);
}
foreach (array_keys($finds) as $n => $key) {
    $all[] = $d->ev('collect', ['key' => (string) $key], $now - 7000000 - $n * 1000);
}
$flyby = fn (int $i) => sprintf('f%s-%02d-abcdefghijk', date('Ymd'), $i);       // 24 letters: as long as the id of a fly-by may be
for ($i = 0; $i < 12; $i++) {
    $all[] = $d->ev('santa', ['flyby' => $flyby($i), 'present' => $i % 3, 'coins' => 5], $now - (13 - $i) * 900000);
    $all[] = $d->ev('santa', ['flyby' => $flyby($i), 'present' => $i % 3, 'part' => 'bonus', 'coins' => 20], $now - (13 - $i) * 900000 + 5000);
}
foreach (array_keys(Catalog::games()) as $n => $game) {
    $all[] = $d->ev('game_end', ['sid' => uuid7(), 'game' => (string) $game, 'secs' => 3000, 'score' => 999999], $now - 3600000 + $n * 1000);
}
$said = [];
foreach (array_chunk($all, 200) as $piece) {
    $said = [...$said, ...$send($d, $piece)];
}
same([], array_values(array_filter($said, fn ($x) => !str_starts_with((string) $x, 'ok'))), count($all) . ' events: the whole catalogue (' . count($items) . ' items), ' . count($finds) . ' finds, 12 fly-bys with their bonus, '
    . count(Catalog::games()) . ' games: all taken while the flag only reports');
// Filled with what a section may hold, so nothing of it is cleaned away: numbers as names, the longest item id as the text.
$longest = array_reduce(array_keys(Catalog::items()), fn (string $a, $b) => strlen((string) $b) > strlen($a) ? (string) $b : $a, '');
$full = function (int $limit) use ($longest): stdClass {
    $v = [];
    for ($n = 100000000000000; strlen((string) json_encode((object) ($v + ["$n" => $longest]))) <= $limit; $n++) {
        $v["$n"] = $longest;
    }
    return (object) $v;
};
$sections = [];
foreach (Sections::LIMITS as $name => $limit) {
    $sections[$name] = ['rev' => 0, 'value' => $full($limit)];
}
$d->send([], ['sections' => $sections]);
$stored = array_map(fn ($n) => strlen($s->row("SELECT {$n}_json AS j FROM player_profiles WHERE user_id = ?", [$id('max')])['j']), array_keys(Sections::LIMITS));
ok(!array_filter(array_map(fn ($have, $limit) => $have > $limit || $have < $limit - 80, $stored, array_values(Sections::LIMITS))),
    'every section is as long as a section may be, to within one entry: ' . array_sum($stored) . ' of ' . array_sum(Sections::LIMITS) . ' bytes together', $stored);
for ($g = 0; $g < 25; $g++) {
    $s->run('INSERT INTO gifts (id, class_id, from_user_id, target, amount, reason_code, recipients, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)',
        [980000 + $g, $s->idOf($room), $id('t1'), 'student', 5, 'great_effort', Clock::sql($now)]);
    $s->run('INSERT INTO gift_recipients (gift_id, user_id, week_start, amount) VALUES (?, ?, DATE_SUB(?, INTERVAL DAYOFWEEK(?) - 1 DAY), 5)', [980000 + $g, $id('max'), date('Y-m-d'), date('Y-m-d')]);
}
Clock::$fixedMs = null;
$save = $browser['max']->call('GET', '/me/save');
$j = $save['json'];
$ofDay = count(array_filter($finds, fn ($f) => $f['scope'] === 'day'));
same([count($items), $ofDay + 24, count($finds) - $ofDay, State::MAX_GIFTS, count(Catalog::games())],
    [count($j['inventory']), count($j['once']['today']), count($j['once']['ever']), count($j['gifts']), count($j['games'])], 'it holds all of that, and 20 of the 25 gifts');
printf("      GET /me/save of that account: %d bytes\n", strlen($save['text']));
ok(strlen($save['text']) <= 49152, 'GET /me/save is at most 48 KB (INTERFACE.md, "Limits")', strlen($save['text']));
// The largest reply to a sync: 200 events with every flag an event can carry, every section newer than the device's, the whole config.
$d = $dev('max');
$worst = [];
for ($i = 0; $i < 200; $i++) {
    $worst[] = $d->ev('coins', ['amount' => 500, 'reason' => 'answer', 'place' => 'moonbase'], Clock::ms() - 8 * 86400000);
}
$body = ['account' => $d->account, 'client_time' => Clock::ms(), 'events' => $worst, 'sections' => array_map(fn () => ['rev' => 0], Sections::LIMITS)];
$reply = $browser['max']->call('POST', '/sync', $body);
same([200, 200, 5, true], [$reply['status'], count($reply['json']['results'] ?? []), count($reply['json']['sections'] ?? []), count($reply['json']['config'] ?? []) > 1],
    'a sync of 200 flagged events from a device that has no section and no config yet');
printf("      that reply: %d bytes (%d of them the five sections; flags of one event: %s)\n", strlen($reply['text']), array_sum(Sections::LIMITS), implode(',', $reply['json']['results'][199]['flags'] ?? []));
ok(strlen($reply['text']) <= 98304, 'the reply to a sync is at most 96 KB', strlen($reply['text']));
$idle = $browser['max']->call('POST', '/sync', ['account' => $d->account, 'client_time' => Clock::ms(), 'events' => [], 'config_version' => $reply['json']['config']['version'] ?? '']);
printf("      a sync with nothing to send and nothing new to get, same account: %d bytes\n", strlen($idle['text']));
ok($idle['status'] === 200 && strlen($idle['text']) <= 12288, 'and at most 12 KB when the device is up to date', [$idle['status'], strlen($idle['text'])]);
Clock::$fixedMs = $noon;
$more = $dev('max');
same(['refused:claim_limit', 'refused:already_owned', 'ok+once_taken'], $send($more, [$more->ev('santa', ['flyby' => 'one-more', 'coins' => 0], $now - 60000), $more->ev('purchase', ['item' => $items[0], 'price' => 0]),
    $more->ev('collect', ['key' => 'ach:first_coin'])]), 'nothing can be added to it: a thirteenth fly-by, an item again, a find again');
same(count($items) + count($finds) + 24, $totals('max')['items'] + $totals('max')['claims'], 'the tables hold as many rows as the lists have entries');

// ---------------------------------------------------------------- 2. free text beside an event
echo "- 2. a field the format does not know is kept nowhere\n";
$d = $dev('nell');
$note = 'NELL-WAS-HERE-' . str_repeat('z', 380);
$sent = [
    $d->ev('coins', ['amount' => 2, 'reason' => 'play', 'place' => 'moonbase', 'note' => $note], $now - 60000),
    $d->ev('purchase', ['item' => 'ride:skates', 'price' => 1, 'note' => $note, 'why' => ['a' => 'NELL-WAS-HERE-too']], $now - 50000),
    $d->ev('collect', ['key' => 'flake1', 'coins' => 30, 'note' => $note], $now - 40000),
    $d->ev('santa', ['flyby' => 'n1', 'part' => 'bonus', 'coins' => 20, 'note' => $note], $now - 30000),
    $d->answer(['skill' => 'ffffffff', 'note' => $note], $now - 20000),
];
same(['ok+unknown_place', 'ok+wrong_price', 'ok+over_event_max', 'ok+no_catch', 'ok+unknown_skill'], $send($d, $sent), 'five flagged events, each with 394 letters in a field called "note"');
$kept = array_column($s->admin->query('SELECT kind, payload FROM sync_flags WHERE user_id = ' . $id('nell') . ' ORDER BY id')->fetchAll(), 'payload', 'kind');
$fields = array_map(function ($p) { $p = array_keys(json_decode($p, true)); sort($p); return implode(' ', $p); }, $kept);
same(['coins' => 'amount place reason', 'purchase' => 'item price', 'collect' => 'coins key scope', 'santa' => 'coins flyby part present'], array_diff_key($fields, ['answer' => 1]),
    'the owner\'s list keeps the fields of the format, checked and typed, and no other', );
$dump = '';
foreach (['sync_flags', 'sync_events', 'wallet_ledger', 'once_claims', 'answer_events', 'student_live', 'inventory', 'sync_days'] as $table) {
    $dump .= json_encode($s->admin->query("SELECT * FROM $table WHERE user_id = " . $id('nell'))->fetchAll(PDO::FETCH_ASSOC), JSON_INVALID_UTF8_SUBSTITUTE | JSON_PARTIAL_OUTPUT_ON_ERROR);
}
$dump .= json_encode($s->admin->query('SELECT d.* FROM answer_details d JOIN answer_events a ON a.id = d.answer_id WHERE a.user_id = ' . $id('nell'))->fetchAll(PDO::FETCH_ASSOC));
ok(strlen($dump) > 500 && !str_contains($dump, 'NELL-WAS') && !str_contains($dump, 'zzzz'), 'the note is in no row of hers in any table');
ok(count($kept) === 5 && max(array_map('strlen', $kept)) <= 1024, 'the longest of those payloads is ' . max(array_map('strlen', $kept)) . ' bytes', $fields);
same(array_sum(array_map(fn ($e) => strlen((string) json_encode($e['d'], JSON_UNESCAPED_UNICODE)), $sent)), (int) $s->row('SELECT bytes FROM sync_days WHERE user_id = ?', [$id('nell')])['bytes'],
    'but its bytes count against the day: padding is not free');

echo "- 2. a day's budget of bytes, events and flagged rows\n";
same([2048, 512, 1572864, 2000, 200], [Events::MAX_BYTES['answer'], Events::MAX_BYTES['coins'], Apply::DAY_BYTES, Apply::DAY_EVENTS, Apply::DAY_FLAGS], 'the numbers INTERFACE.md states');
$d = $dev('olaf');
$long = fn () => $d->answer(['q' => str_repeat('What is seven times eight? ', 7) . str_repeat('.', 11), 'choices' => array_fill(0, 12, str_repeat('c', 40)), 'picked' => str_repeat('p', 60), 'right' => str_repeat('r', 40),
    'item' => str_repeat('i', 40), 'note' => str_repeat('n', 1040)], $now - 60000);
$sizeOf = strlen((string) json_encode($long()['d']));
ok($sizeOf > 1900 && $sizeOf <= 2048, "answers of $sizeOf bytes each, as long as an answer may be");
$stored = 0;
$first = null;
for ($b = 0; $b < 6 && $first === null; $b++) {
    $pile = array_map(fn () => $long(), range(1, 200));
    foreach ($send($d, $pile) as $n => $verdict) {
        if ($verdict === 'ok') {
            $stored++;
        } elseif ($first === null) {
            $first = [$verdict, $d->last['results'][$n]['retry_after'] ?? null, $pile[$n]];
        }
    }
}
same([intdiv(Apply::DAY_BYTES, $sizeOf), 'held:daily_limit', 12 * 3600], [$stored, $first[0], $first[1]], 'after 1.5 MB in one day the next answer waits on the device, and is told until when: the next school day');
ok((int) $s->row('SELECT bytes FROM sync_days WHERE user_id = ?', [$id('olaf')])['bytes'] <= Apply::DAY_BYTES, 'the day\'s count never passes the budget');
sync_new_day($s);
same(['ok'], $send($d, [$first[2]]), 'the same event the next day: taken. Held is never dropped');
sync_new_day($s);
$d = $dev('pia');
$flagged = [];
for ($i = 0; $i < 250; $i++) {
    $flagged[] = $coin($d, 1, $now - 3600000 - $i * 1000, 'play', 'moonbase');
}
same(['ok+unknown_place' => 250], array_count_values([...$send($d, array_slice($flagged, 0, 150)), ...$send($d, array_slice($flagged, 150))]), '250 flagged events in a day are all counted and all told to the device');
same([200, 250, true], [$count('SELECT COUNT(*) FROM sync_flags WHERE user_id = ?', [$id('pia')]), $count("SELECT COUNT(*) FROM sync_events WHERE user_id = ? AND reason = 'unknown_place'", [$id('pia')]),
    $count('SELECT COALESCE(SUM(LENGTH(payload)), 0) FROM sync_flags WHERE user_id = ?', [$id('pia')]) < 200 * 1024], 'the owner\'s list takes 200 rows a day from one account; the verdicts keep the flag of all 250');

// ---------------------------------------------------------------- 3. the live view
echo "- 3. the live view shows ids of the server's lists and never a child's words\n";
$d = $dev('quin');
// The web's sync first: it writes the real time, and this file's clock stands at noon, so the heartbeat after it is what "here now" reads.
same(['200', 'ok'], [(string) $browser['quin']->call('POST', '/sync', ['account' => $d->account, 'client_time' => time() * 1000, 'events' => [], 'build' => 'u.r.all.losers'])['status'],
    $send($d, [$d->ev('session', ['kind' => 'beat', 'place' => 'poop', 'game' => 'ms_lee_stinks', 'tier' => 'lol', 'secs' => 20])])[0]],
    'a heartbeat from a made-up place, in a made-up game, on a made-up kind of device is taken as a heartbeat; a build that is no version number refuses nothing');
same([null, null, null, 'other'], array_values($s->row('SELECT place, game_id, device_tier, build FROM student_live WHERE user_id = ?', [$id('quin')])), 'none of the words is stored: the build is "other"');
// Should such a row ever exist (an older version wrote it, or another program), the view still shows none of it.
$s->run("UPDATE student_live SET place = 'poop', game_id = 'ms_lee_stinks' WHERE user_id = ?", [$id('quin')]);
$class = $s->row('SELECT id, public_id, tz FROM classes WHERE public_id = ?', [$room['id']]);
$live = LiveCall::get(new Call($app, new Request('GET', '/x'), [], [], new \SnowDay\Core\Caller('staff', 0, 1, 'teacher'), $class, null))->body;
$row = array_column(json_decode($live, true)['students'], null, 'id')[$s->user('quin')['public_id']];
same([true, null, null, false], [$row['here_now'], $row['place'], $row['game'], str_contains($live, 'poop') || str_contains($live, 'stinks') || str_contains($live, 'lol')], 'and the teacher\'s page gets "here now" and nothing to read out');
$send($d, [$d->ev('session', ['kind' => 'beat', 'place' => 'game', 'game' => 'cocoa', 'tier' => 'mid'])]);
$live = json_decode(LiveCall::get(new Call($app, new Request('GET', '/x'), [], [], new \SnowDay\Core\Caller('staff', 0, 1, 'teacher'), $class, null))->body, true);
$shown = [];
foreach ($live['students'] as $st) {
    $shown[] = [$st['place'], $st['game']];
}
ok(in_array(['game', 'cocoa'], $shown, true) && !array_filter($shown, fn ($p) => ($p[0] !== null && !in_array($p[0], Catalog::PLACES, true)) || ($p[1] !== null && !isset(Catalog::games()[$p[1]]))),
    'a real place and a real game are shown; every value on the page is one of ' . count(Catalog::PLACES) . ' places and ' . count(Catalog::games()) . ' games', $shown);

// ---------------------------------------------------------------- 4. ceilings and made-up dates
echo "- 4. a made-up date does not get around the day's ceiling\n";
// Five days "ago", a thousand coins on each: every one of those days is under its ceiling. They all arrive today.
$week = function (Device $d) use ($coin, $now): array {
    $events = [];
    for ($day = 1; $day <= 5; $day++) {
        for ($i = 0; $i < 10; $i++) {
            $events[] = $coin($d, 100, $now - $day * 86400000 - $i * 120000);
        }
    }
    return $events;
};
$d = $dev('rolf');
$got = $send($d, $week($d));
$tally = function (array $said): array { $n = array_count_values($said); ksort($n); return $n; };
same(['ok' => 10, 'ok+over_today' => 40], $tally($got), 'reported: the first thousand is fine, the other four thousand carry "over_today"');
same(40, $count("SELECT COUNT(*) FROM sync_flags WHERE user_id = ? AND reasons = 'over_today'", [$id('rolf')]), 'and the owner sees each of them');
$enforce(true);
$d = $dev('sara');
$queue = $week($d);
$got = $send($d, $queue);
same([['held:day_full+over_today' => 40, 'ok' => 10], 1000, 12 * 3600], [$tally($got), $totals('sara')['balance'], $d->last['results'][0]['retry_after'] ?? null],
    'enforced: a thousand coins count today; the rest is not refused but waits, and is told until when');
$days = 1;
while (in_array('held:day_full+over_today', $got, true) && $days < 9) {
    sync_new_day($s);
    $got = $send($d, $queue);
    $days++;
}
same([5, 5000, 50], [$days, $totals('sara')['balance'], $totals('sara')['ledger_rows']], 'a child who really played five days without a network has all 5000 coins after five days: a thousand a day, none lost, none twice');
sync_new_day($s);

echo "- 4. prizes and Santa's presents come from the server's lists\n";
$enforce(false);
$d = $dev('tess');
same(['ok', 'ok+over_event_max', 'ok+not_a_prize', 'ok', 'ok+not_a_prize'], $send($d, [
    $d->ev('collect', ['key' => 'flake1', 'coins' => 1], $now - 500000),
    $d->ev('collect', ['key' => 'flake2', 'coins' => 2], $now - 400000),
    $d->ev('collect', ['key' => 'ach:ans_10', 'item' => 'ride:snowboard'], $now - 300000),
    $d->ev('collect', ['key' => 'reward:games'], $now - 200000),
    $d->ev('collect', ['key' => 'reward:scholar', 'item' => 'hat:aurora_crown'], $now - 100000),
]), 'a golden snowflake pays 1; an achievement gives no item; the prize of a group is the one the list has, whatever the device names');
same(['jacket:aurora_cape', 'pack:galaxy_pack'], $d->last['inventory'], 'she owns the two prizes of those two groups, and neither the snowboard nor the crown');
$enforce(true);
$d = $dev('tess');
same(['refused:over_event_max+over_event_max', 'refused:not_a_prize+not_a_prize', 'refused:unknown_key'], $send($d, [$d->ev('collect', ['key' => 'flake3', 'coins' => 30], $now - 90000),
    $d->ev('collect', ['key' => 'reward:starter', 'item' => 'ride:snowboard'], $now - 80000), $d->ev('collect', ['key' => 'reward:everything'], $now - 70000)]), 'enforced, those are refused');
$enforce(false);
// Santa (D51, D70, D78): 5 coins a present and one bonus of 20; paid on four visits a day; the paid visits minutes apart.
$visit = fn (Device $d, string $flyby, int $t, int $coins = 5, bool $bonus = false) => $d->ev('santa', ['flyby' => $flyby, 'present' => 1, 'coins' => $coins] + ($bonus ? ['part' => 'bonus'] : []), $t);
$d = $dev('uma');
$got = $send($d, [
    $visit($d, 'a1', $now - 6 * 900000), $visit($d, 'a1', $now - 6 * 900000 + 9000, 20, true),
    $visit($d, 'a2', $now - 5 * 900000, 6), $visit($d, 'a2', $now - 5 * 900000 + 9000, 21, true),
    $visit($d, 'a3', $now - 5 * 900000 + 60000), $visit($d, 'a4', $now - 5 * 900000 + 180000),
    $visit($d, 'a5', $now - 2 * 900000), $visit($d, 'a5', $now - 2 * 900000 + 9000, 20, true),
    $visit($d, 'a6', $now - 900000, 0),
]);
same(['ok', 'ok', 'ok+over_event_max', 'ok+over_event_max', 'ok', 'ok+santa_soon', 'ok+santa_limit', 'ok', 'ok'], $got,
    'a present of 6 and a bonus of 21 are over the most; one from the door a minute after one from the ground is fine (D100), a third within six minutes is too soon; the fifth paid visit of a day is one too many; an unpaid one (an ornament) is always fine');
$d = $dev('vera');
$back = [];
for ($day = 0; $day < 3; $day++) {
    for ($i = 0; $i < 4; $i++) {
        $back[] = $visit($d, "b$day-$i", $now - $day * 86400000 - (5 - $i) * 900000);
    }
}
same(['ok' => 4, 'ok+santa_limit' => 8], $tally($send($d, $back)), 'four paid visits today, and four each on two made-up days before: four are paid for, whatever days they name. The limit is also of the day they ARRIVE');
$enforce(true);
$d = $dev('walt');
$got = $send($d, [$visit($d, 'c1', $now - 5 * 900000), $visit($d, 'c2', $now - 5 * 900000 + 60000), $visit($d, 'c3', $now - 5 * 900000 + 300000), $visit($d, 'c4', $now - 3 * 900000), $visit($d, 'c5', $now - 2 * 900000),
    $visit($d, 'c6', $now - 900000), $visit($d, 'c6', $now - 900000 + 5000, 20, true), $visit($d, 'c7', $now - 400000, 5, true)]);
same(['ok', 'ok', 'refused:santa_soon+santa_soon', 'ok', 'ok', 'refused:santa_limit+santa_limit', 'refused:no_catch+no_catch', 'refused:no_catch+no_catch'], $got,
    'enforced: the third within six minutes, the fifth, and a bonus for a present that was not caught are refused');
same(20, $totals('walt')['balance'], 'four presents of 5: twenty coins');
$enforce(false);
same([500, 1000000], [Events::MAX_COINS, Apply::WALLET_MAX], 'one event carries at most 500 coins and a wallet at most a million (their refusals are in sync_test.php)');

// ---------------------------------------------------------------- 5. a wrong clock
echo "- 5. a Chromebook with a wrong clock loses nothing\n";
$day = 86400000;
$skews = ['3 days ahead' => 3 * $day, '47 hours ahead' => 47 * 3600000, '10 minutes ahead' => 600000, '61 days behind' => -61 * $day, 'a year behind' => -365 * $day, 'at the year 1970' => 1000000 - $now];
$utc = fn (string $sql, array $v) => (int) (new DateTimeImmutable((string) array_values($s->row($sql, $v))[0], new DateTimeZone('UTC')))->getTimestamp();
foreach ([false, true] as $on) {
    $enforce($on);
    $wrong = [];
    foreach (array_keys($skews) as $n => $what) {
        $skew = $skews[$what];
        $name = 'clock' . $n . ($on ? 'e' : 'r');
        $d = $dev($name);
        // The device's clock is off by $skew the whole time: when the child played (two minutes ago) and when it sends.
        $events = [$coin($d, 2, $now - 120000 + $skew, 'answer', 'sled'), $d->answer([], $now - 110000 + $skew), $d->ev('game_end', ['sid' => uuid7(), 'game' => 'sled', 'secs' => 60], $now - 100000 + $skew),
            $d->ev('collect', ['key' => 'flake1', 'coins' => 1], $now - 90000 + $skew), $d->ev('santa', ['flyby' => 'k1', 'coins' => 5], $now - 80000 + $skew)];
        $first = $send($d, $events, ['client_time' => $now + $skew]);
        $again = $send($d, array_reverse($events), ['client_time' => $now + $skew + 5000]);
        $t = $totals($name);
        $at = $utc('SELECT MIN(occurred_at) FROM wallet_ledger WHERE user_id = ?', [$id($name)]);
        $onDay = $s->row('SELECT MIN(local_day) AS d FROM answer_events WHERE user_id = ?', [$id($name)])['d'];
        $fine = $first === array_fill(0, 5, 'ok') && $again === array_fill(0, 5, 'dup') && [$t['balance'], $t['answers'], $t['plays'], $t['claims']] === [8, 1, 1, 2]
            && $onDay === Clock::day($now, ZONE) && abs($at - intdiv($now - 120000, 1000)) <= 1;
        $fine || $wrong[$what] = [$first, $again, $t['balance'], $onDay, $at - intdiv($now - 120000, 1000)];
    }
    same([], $wrong, count($skews) . ' clocks (' . implode(', ', array_keys($skews)) . ') with ledger_enforce ' . ($on ? 'on' : 'off')
        . ': every event is taken without a flag, counted once, dated two minutes ago by the server\'s clock, on today\'s school day');
}
// The clock was set between playing and sending: now the device's own sum is wrong, and the server can see it.
foreach ([false, true] as $on) {
    $enforce($on);
    $name = 'reset' . ($on ? 'e' : 'r');
    $d = $dev($name);
    $events = [$coin($d, 2, $now - 400 * $day, 'answer', 'sled'), $d->answer([], $now - 61 * $day), $coin($d, 2, $now + 3 * $day, 'answer', 'sled'), $d->answer([], $now + 30 * $day), $coin($d, 2, $now - 30 * $day, 'answer', 'sled')];
    $got = $send($d, $events);
    $at = array_map(fn ($r) => (new DateTimeImmutable($r['occurred_at'], new DateTimeZone('UTC')))->getTimestamp(), $s->admin->query('SELECT occurred_at FROM wallet_ledger WHERE user_id = ' . $id($name) . ' ORDER BY id')->fetchAll());
    sort($at);
    $answered = array_map(fn ($r) => (new DateTimeImmutable($r['occurred_at'], new DateTimeZone('UTC')))->getTimestamp(), $s->admin->query('SELECT occurred_at FROM answer_events WHERE user_id = ' . $id($name))->fetchAll());
    // (An answer's verdict carries no note: its row has the mark, SCHEMA.md "flags".)
    same([['ok+clock', 'ok', 'ok+future', 'ok', 'ok+late'], 6, 2, [intdiv($now - 30 * $day, 1000), intdiv($now, 1000), intdiv($now, 1000)], [intdiv($now, 1000), intdiv($now, 1000)]],
        [$got, $totals($name)['balance'], $totals($name)['answers'], $at, $answered],
        'events that seem 400 and 61 days old, or 3 and 30 days ahead' . ($on ? ', enforced' : '') . ': taken, noted "clock" or "future" and dated now; 30 days old is believed and noted "late". None is refused');
    $send($d, $events);
    same([array_fill(0, 5, 'dup'), 6], [array_column($d->last['results'], 'r'), $totals($name)['balance']], 'and each counts once');
}
$enforce(false);
ok(!array_intersect(['too_old', 'id_in_future'], array_keys($codes)) && !defined(Events::class . '::TOO_OLD_MS'), 'no event in this file was refused for its time: there is no such code any more');
// Ninety days on, the payloads and the day's keys are gone. The ids are not: the same events still count once.
$name = 'clock0r';
$u = $id($name);
$d = $dev($name);
$events = [$coin($d, 2, $now - 120000, 'answer', 'sled'), $d->answer([], $now - 110000), $d->ev('game_end', ['sid' => uuid7(), 'game' => 'sled', 'secs' => 60], $now - 100000)];
$send($d, $events);
$t = $totals($name);
foreach (['sync_events SET received_at = received_at', 'sync_flags SET received_at = received_at', 'once_claims SET local_day = local_day', 'sync_days SET day = day'] as $what) {
    $s->run("UPDATE $what - INTERVAL 95 DAY WHERE user_id = $u");
}
$s->run("DELETE FROM app_kv WHERE k = 'sync.purged_at'");
Retention::purge($app->db);
$gone = Retention::purge($app->db);
$after = $totals($name);
same([true, $t['events'], 0, 'dup,dup,dup', $t['balance'], $t['answers'], $t['plays']], [$gone['once_claims'] >= 2 && $gone['sync_days'] >= 1, $after['events'], $after['claims'], implode(',', $send($d, $events)), $totals($name)['balance'],
    $totals($name)['answers'], $totals($name)['plays']], 'after the 90-day clean-up the day\'s finds and counters are gone and every event id is still there: the replay is "dup", nothing is paid twice');

echo "- the codes of this file\n";
$mine = ['over_today', 'day_full', 'santa_limit', 'santa_soon', 'clock', 'claim_limit', 'unknown_item', 'unknown_key', 'unknown_game', 'daily_limit'];
same([], array_values(array_diff($mine, array_keys($codes))), 'each of ' . implode(', ', $mine) . ' was reached');
$doc = (string) file_get_contents(dirname(__DIR__, 2) . '/INTERFACE.md');
same([], array_values(array_filter(['48 KB', '96 KB', '12 KB', '1.5 MB', '400 days', 'sync_days', 'sync:60:u'], fn ($w) => !str_contains($doc, $w))), 'INTERFACE.md states the sizes, the budget, how long ids are kept and the tables that hold a child\'s rows');
Clock::$fixedMs = null;
$s->flag('ledger_enforce', 'off');
sync_new_day($s);
$s->run("DELETE FROM app_kv WHERE k = 'sync.purged_at'");

finish();

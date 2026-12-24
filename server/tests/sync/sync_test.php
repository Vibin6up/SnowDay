<?php
/* The sync: every event counts once however often and in whatever order it arrives; one bad event never blocks the
   rest; a queue is only taken from the account that made it; sections; the coin rules, reported and enforced; answers
   and their totals; what a new device gets; gifts; and that nothing a child can read says a question level.
   Every refusal code of server/INTERFACE.md is reached here or in limits_test.php: the last check counts them. */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

use SnowDay\Core\{ApiError, Call, Request};
use SnowDay\Sync\{Clock, LiveCall, Mastery, Retention};

$s = new School(2);
$s->flag('answers_upload', 'on');
sync_forget_limits($s);
$s->run("DELETE FROM app_kv WHERE k = 'sync.purged_at'");
$s->admin->exec('DROP TRIGGER IF EXISTS sync_test_poison');
$app = sync_app($s);
$t1 = $s->person('t1', 'teacher');
$roomA = $t1->call('POST', '/teacher/classes', ['name' => 'Pine Room', 'grade' => 3])['json'];
$browser = [];
$dev = function (string $name, bool $class = true) use ($s, &$app, &$browser, $roomA): Device {
    if (!isset($browser[$name])) {
        $browser[$name] = $s->person($name);
        $class && $browser[$name]->call('POST', '/me/class/join', ['code' => $roomA['code']]);
    }
    $u = $s->user($name);
    return new Device($app, (int) $u['id'], $u['public_id']);
};
$id = fn (string $name) => (int) $s->user($name)['id'];
$totals = fn (string $name) => sync_totals($s, $id($name));
$texts = [];        // every reply a child got, for the last check
$codes = [];        // every refusal code seen
/** Sends, and gives the verdicts back. A refusal of the whole batch comes back as its code. */
$send = function (Device $d, array $events, array $more = []) use (&$texts, &$codes): array|string {
    try {
        $reply = $d->send($events, $more);
    } catch (ApiError $e) {
        $codes[$e->errorCode] = true;
        return $e->errorCode;
    }
    $texts[] = json_encode($reply);
    foreach ([...$reply['results'], ...array_values((array) $reply['sections'])] as $r) {
        isset($r['code']) && $r['r'] !== 'dup' && $codes[$r['code']] = true;
        $codes += array_fill_keys($r['flags'] ?? [], true);
    }
    $d->last = $reply;
    return Device::said($reply);
};
$count = fn (string $sql, array $v = []) => (int) array_values($s->row($sql, $v))[0];
// Noon of today's school day, so that a few hours back is still today wherever and whenever the test runs.
const ZONE = 'America/Indiana/Indianapolis';
Clock::$fixedMs = (new DateTimeImmutable('today 12:00', new DateTimeZone(ZONE)))->getTimestamp() * 1000;
/** Section replies with their keys in one order (MySQL stores an object with its keys sorted). */
$sorted = function (mixed $v) use (&$sorted): mixed {
    if (is_array($v)) {
        $v = array_map($sorted, $v);
        array_is_list($v) || ksort($v);
    }
    return $v;
};

// ---------------------------------------------------------------- exactly once
echo "- the same batch ten times\n";
$d = $dev('maya');
$batch = [
    $d->answer(),
    $d->ev('coins', ['amount' => 3, 'reason' => 'answer', 'place' => 'sled']),
    $d->ev('coins', ['amount' => 1, 'reason' => 'play', 'place' => 'sled']),
    $d->ev('game_end', ['sid' => uuid7(), 'game' => 'sled', 'secs' => 90, 'score' => 14, 'right' => 4, 'total' => 5, 'coins' => 4]),
    $d->ev('session', ['kind' => 'beat', 'place' => 'game', 'game' => 'sled', 'secs' => 30]),
    $d->ev('collect', ['key' => 'flake1', 'coins' => 1]),
    $d->ev('santa', ['flyby' => 'd1-1', 'present' => 2, 'coins' => 5]),
    $d->ev('santa', ['flyby' => 'd1-1', 'present' => 2, 'part' => 'bonus', 'coins' => 20]),
    $d->ev('purchase', ['item' => 'ride:skates', 'price' => 30]),
];
same(array_fill(0, 9, 'ok'), $send($d, $batch), 'first time: all nine events count, one of each kind');
$once = $totals('maya');
same(['balance' => 0, 'ledger' => 0, 'ledger_rows' => 6, 'events' => 9, 'answers' => 1, 'details' => 1, 'items' => 1, 'games' => 1, 'plays' => 1, 'claims' => 3,
    'day_answers' => 1, 'day_coins' => 30, 'day_secs' => 120, 'skill_total' => 1, 'mastery' => 1], $once, 'earned 30, spent 30 on skates: the totals after once');
$again = [];
for ($n = 2; $n <= 10; $n++) {
    $again[] = $send($d, $batch) === array_fill(0, 9, 'dup') && $totals('maya') === $once;
}
same(array_fill(0, 9, true), $again, 'times two to ten: every event is "dup" and no total moves');
same(['ok', 'refused'], [$d->last['results'][0]['was'], $send($d, [$batch[8], $d->ev('purchase', ['item' => 'ride:skates', 'price' => 30])])[1] === 'refused:already_owned' ? 'refused' : '?'],
    'a "dup" says what the first verdict was; buying the same thing with a new id is refused, not paid twice');

echo "- two devices, one account\n";
[$a, $b] = [$dev('leo'), $dev('leo')];
$fromA = [$a->ev('coins', ['amount' => 2, 'reason' => 'answer', 'place' => 'sled']), $a->answer(), $a->ev('coins', ['amount' => 2, 'reason' => 'answer', 'place' => 'sled'])];
$fromB = [$b->ev('coins', ['amount' => 3, 'reason' => 'answer', 'place' => 'cocoa']), $b->answer(['game' => 'cocoa']), $b->answer(['game' => 'cocoa', 'ok' => false])];
$send($a, [$fromA[0]]);
$send($b, $fromB);
$send($a, $fromA);
$send($b, [$fromB[2], $fromB[0]]);
$leo = $totals('leo');
same([7, 7, 3, 3], [$leo['balance'], $leo['ledger'], $leo['answers'], $leo['ledger_rows']], 'both play, pieces cross: the end is the sum of both, 2 + 2 + 3 coins and 3 answers');
// The same, really at the same moment, through two web servers.
$http = fn (string $name, array $events) => [$browser[$name], 'POST', '/sync', ['account' => $s->user($name)['public_id'], 'client_time' => Clock::ms(), 'events' => $events]];
$more = [$a->ev('coins', ['amount' => 1, 'reason' => 'play', 'place' => 'sled']), $a->answer(), $b->ev('coins', ['amount' => 4, 'reason' => 'answer', 'place' => 'cocoa']), $b->answer()];
$replies = $s->together([$http('leo', $more), $http('leo', $more), $http('leo', array_reverse($more)), $http('leo', [$more[0], $more[2]]), $http('leo', $more), $http('leo', $more)]);
$leo = $totals('leo');
same([[200, 200, 200, 200, 200, 200], 12, 12, 5], [array_column($replies, 'status'), $leo['balance'], $leo['ledger'], $leo['answers']], 'six requests with the same four events at one moment: 5 more coins and 2 more answers, once');
$verdicts = array_merge(...array_map(fn ($r) => array_column($r['json']['results'], 'r'), $replies));
same(['dup' => 18, 'ok' => 4], (function ($v) { ksort($v); return $v; })(array_count_values($verdicts)), 'four "ok" among the 22 verdicts, the others "dup"');
foreach ($replies as $r) {
    $texts[] = json_encode($r['json']);
}

// ---------------------------------------------------------------- one bad event, and one batch too many
echo "- one bad event does not block the rest\n";
$d = $dev('ana');
$now = Clock::ms();
$good1 = $d->ev('coins', ['amount' => 2, 'reason' => 'answer', 'place' => 'sled']);
$good2 = $d->answer();
$coin = fn (mixed $amount) => $d->ev('coins', ['amount' => $amount, 'reason' => 'answer', 'place' => 'sled']);
$broken = [
    'bad_event: not an object' => 'coins',
    'bad_id: no id' => ['type' => 'coins', 't' => $now, 'd' => ['amount' => 1, 'reason' => 'play', 'place' => 'sled']],
    'bad_id: a number' => ['id' => 12345] + $coin(1),
    'bad_id: SQL in the id' => ['id' => "' OR 1=1 --"] + $coin(1),
    'unknown_type' => ['type' => 'grant'] + $coin(1),
    'bad_amount: negative' => $coin(-5),
    'bad_amount: zero' => $coin(0),
    'bad_amount: huge' => $coin(1000000000000),
    'bad_amount: one more than an event may carry' => $coin(501),
    'bad_amount: text' => $coin('5'),
    'bad_amount: a fraction' => $coin(5.5),
    'bad_amount: a price below zero' => $d->ev('purchase', ['item' => 'ride:skates', 'price' => -1]),
    'bad_amount: a price beyond any' => $d->ev('purchase', ['item' => 'ride:skates', 'price' => 100001]),
    'bad_event: no reason' => $d->ev('coins', ['amount' => 1, 'place' => 'sled']),
    'bad_event: a place that is no word' => $d->ev('coins', ['amount' => 1, 'reason' => 'play', 'place' => "sled'; DROP TABLE wallets; --"]),
    'bad_event: an item with a letter that is not ASCII' => $d->ev('purchase', ['item' => 'ride:skätes', 'price' => 30]),
    'bad_event: d is a list' => ['d' => [1, 2, 3]] + $coin(1),
    'bad_event: no time' => array_diff_key($coin(1), ['t' => 0]),
    'bad_event: a skill id where a token belongs' => $d->answer(['skill' => 'm3_mult']),
    'bad_event: a choice that is an object' => $d->answer(['choices' => [['x' => 1]]]),
    'bad_event: an answer without right or wrong' => array_replace_recursive($d->answer(), ['d' => ['ok' => null]]),
    'bad_event: a fly-by with a colon' => $d->ev('santa', ['flyby' => 'd1-1:q', 'coins' => 5]),
    'event_too_big: an answer over 2048 bytes' => $d->answer(['q' => str_repeat('long ', 450)]),
    'event_too_big: coins with 600 bytes beside them' => $d->ev('coins', ['amount' => 1, 'reason' => 'play', 'place' => 'sled', 'note' => str_repeat('x', 600)]),
    // Only what the server's own lists hold can be bought, found or played: in every mode, and nothing of it is kept.
    'unknown_item' => $d->ev('purchase', ['item' => 'hat:nothing_such', 'price' => 0]),
    'unknown_key' => $d->ev('collect', ['key' => 'flake:77', 'scope' => 'ever']),
    'unknown_game' => $d->ev('game_end', ['sid' => uuid7(), 'game' => 'g000000000000001', 'secs' => 1]),
];
$sent = [$good1, ...array_values($broken), $good2];
$got = $send($d, $sent);
same(['ok', ...array_map(fn ($k) => 'refused:' . explode(':', $k)[0], array_keys($broken)), 'ok'], $got, count($broken) . ' broken events between two good ones: each refused with its code, the good ones count');
same([2, 2, 1, null, count($broken), 0, 0, 0], [$totals('ana')['events'], $totals('ana')['balance'], $totals('ana')['answers'], $d->last['results'][2]['id'], count(array_filter($d->last['results'], fn ($r) => $r['r'] === 'refused')),
    $totals('ana')['items'], $totals('ana')['claims'], $totals('ana')['games']], 'nothing of a broken event is stored: no item, no find, no game; and an id that is not one is not said back');
same(['ok', 'dup'], [...$send($d, [$v4 = ['id' => '2f1e4b7a-9c3d-4e5f-8a1b-0c2d3e4f5a6b'] + $coin(1)]), ...$send($d, [['id' => '2F1E4B7A-9C3D-4E5F-8A1B-0C2D3E4F5A6B'] + $v4])],
    'an id of any UUID version is taken (nothing is read out of an id), and capital letters make no second event');
ok($count('SELECT COUNT(*) FROM wallets') > 0, 'the wallets table is still there');

echo "- an event the database cannot store waits; the others count\n";
// A fault put in on purpose: the database refuses one question text. No such thing exists outside this test.
$s->admin->exec("CREATE TRIGGER sync_test_poison BEFORE INSERT ON answer_details FOR EACH ROW BEGIN IF NEW.question_text = 'poison' THEN SIGNAL SQLSTATE '45000'; END IF; END");
register_shutdown_function(fn () => $s->admin->exec('DROP TRIGGER IF EXISTS sync_test_poison'));
$before = $totals('ana');
$pile = [$d->answer(), $d->ev('coins', ['amount' => 1, 'reason' => 'play', 'place' => 'sled']), $d->answer(['q' => 'poison']), $d->answer(), $d->ev('coins', ['amount' => 2, 'reason' => 'answer', 'place' => 'sled']),
    $d->answer(), $d->answer()];
$log = ini_set('error_log', '/dev/null');
same(['ok', 'ok', 'held:try_later', 'ok', 'ok', 'ok', 'ok'], $send($d, $pile), 'six of seven are stored, the seventh is "held"');
ini_set('error_log', (string) $log);
same([$before['answers'] + 4, $before['balance'] + 3, $before['events'] + 6], [$totals('ana')['answers'], $totals('ana')['balance'], $totals('ana')['events']], 'four answers and 3 coins more');
$s->admin->exec('DROP TRIGGER sync_test_poison');
same(['dup', 'dup', 'ok', 'dup', 'dup', 'dup', 'dup'], $send($d, $pile), 'sent again once the fault is gone: the held one counts now, the others are known');
// A ledger row that is older than the list of seen events: the ledger's own key still says "paid".
$twin = $d->ev('coins', ['amount' => 9, 'reason' => 'finish', 'place' => 'snowball']);
$s->run('UPDATE wallets SET balance = balance + 9, lifetime_earned = lifetime_earned + 9 WHERE user_id = ?', [$id('ana')]);
$s->run("INSERT INTO wallet_ledger (user_id, grant_id, kind, source, amount, balance_after, occurred_at, created_at) SELECT user_id, ?, 'earn', 'finish', 9, balance, ?, ? FROM wallets WHERE user_id = ?",
    ["ev:{$twin['id']}", Clock::sql($now), Clock::sql($now), $id('ana')]);
$before = $totals('ana');
$log = ini_set('error_log', '/dev/null');
same(['dup', 'ok'], $send($d, [$twin, $d->ev('coins', ['amount' => 1, 'reason' => 'play', 'place' => 'snowball'])]), 'an event the ledger has already paid is "dup", the one beside it counts');
ini_set('error_log', (string) $log);
same([$before['balance'] + 1, $before['ledger'] + 1], [$totals('ana')['balance'], $totals('ana')['ledger']], 'and nothing is paid twice');

echo "- a queue made under one account, sent under another\n";
[$maya, $leoDev] = [$dev('maya'), $dev('leo')];
$queue = [$maya->ev('coins', ['amount' => 4, 'reason' => 'answer', 'place' => 'sled']), $maya->answer()];
$before = [$totals('maya'), $totals('leo')];
$asLeo = new Device($app, $leoDev->userId, $maya->account);          // Leo's session, Maya's queue
same('wrong_account', $send($asLeo, $queue), 'refused whole: wrong_account');
same($before, [$totals('maya'), $totals('leo')], 'neither child changed');
$r = $browser['leo']->call('POST', '/sync', ['account' => $maya->account, 'client_time' => Clock::ms(), 'events' => $queue]);
same([409, 'wrong_account'], [$r['status'], $r['json']['error']['code']], 'over the web: 409');
$r = $browser['leo']->call('POST', '/sync', ['client_time' => Clock::ms(), 'events' => $queue]);
same([422, ['account']], [$r['status'], array_keys($r['json']['error']['fields'] ?? [])], 'a batch that names no account is not taken either');
same($before, [$totals('maya'), $totals('leo')], 'still nothing');
same(['ok', 'ok'], $send($maya, $queue), 'under Maya it counts');
same(['invalid', 'invalid', 'too_many_events', 'too_many_sections'], [$send($maya, [], ['client_time' => 'now']), $send($maya, [], ['events' => ['a' => 1]]),
    $send($maya, array_fill(0, 201, $queue[0])), $send($maya, [], ['sections' => array_fill_keys(['look', 'equip', 'porch', 'prefs', 'progress', 's6', 's7', 's8', 's9'], ['rev' => 0])])],
    'a batch with a wrong field, 201 events or nine section names is refused whole');
same([[], 'other'], [$send($maya, [], ['build' => 'x y']), $s->row('SELECT build FROM student_live WHERE user_id = ?', [$id('maya')])['build']],
    'a version that is not written the known way refuses nothing: it is kept as "other"');
$codes['invalid'] = true;

// ---------------------------------------------------------------- sections
echo "- sections: the last accepted write wins, an older device is told\n";
$d = $dev('noel', false);
$sec = fn (array $sections) => ($send($d, [], ['sections' => $sections]) ?: 1) ? $sorted(json_decode(json_encode($d->last['sections']), true)) : null;
same($sorted(['look' => ['r' => 'ok', 'rev' => 1], 'porch' => ['r' => 'ok', 'rev' => 1]]),
    $sec(['look' => ['rev' => 0, 'value' => ['hair' => 'gold', 'skin' => '#f2c9a0', 'hat' => 'hat:bear']], 'porch' => ['rev' => 0, 'value' => ['door' => 'red', 'spots' => new stdClass(), 'steps' => [1, 0, 3]]]]),
    'two sections saved, revision 1 each');
same(['look' => ['r' => 'ok', 'rev' => 2]], $sec(['look' => ['rev' => 1, 'value' => ['hair' => 'black', 'hat' => 'hat:bear']]]), 'a change on top of revision 1 gives 2');
same($sorted(['look' => ['r' => 'conflict', 'rev' => 2, 'value' => ['hair' => 'black', 'hat' => 'hat:bear']]]), $sec(['look' => ['rev' => 1, 'value' => ['hair' => 'green']]]),
    'another device that still has revision 1 is refused and gets the server\'s copy');
same(['look' => ['r' => 'ok', 'rev' => 2]], $sec(['look' => ['rev' => 1, 'value' => ['hat' => 'hat:bear', 'hair' => 'black']]]), 'the same document again after a lost reply is fine, in any key order');
same($sorted(['porch' => ['r' => 'ok', 'rev' => 2], 'look' => ['r' => 'conflict', 'rev' => 2, 'value' => ['hair' => 'black', 'hat' => 'hat:bear']]]),
    $sec(['look' => ['rev' => 0, 'value' => ['hair' => 'pink']], 'porch' => ['rev' => 1, 'value' => ['door' => 'blue', 'spots' => new stdClass()]]]),
    'a porch change and a stale look in one request: the porch is saved, the look is not (sections are separate)');
same(['look' => 2, 'porch' => 2, 'prefs' => 0], array_map(fn ($x) => $x['rev'] ?? 0, $sec(['look' => ['rev' => 1], 'porch' => ['rev' => 0], 'equip' => ['rev' => 0], 'prefs' => ['rev' => 5]])),
    'saying only what it has, a device gets every section where the server has another revision, and no other');
same('take', $d->last['sections']->look['r'] ?? null, 'marked "take"');
ok(str_contains(json_encode($d->last), '"spots":{}'), 'an empty object comes back as {} and not as []', json_encode($d->last['sections']));
$refused = $sec([
    'look' => ['rev' => 2, 'value' => 'my name is Maya and I live on Elm Street'],
    'equip' => ['rev' => 0, 'value' => ['pet' => 'pet:fox', 'practice' => ['m3_mult' => 2]]],
    'porch' => ['rev' => 2, 'value' => ['big' => array_fill(0, 3000, 'porch:door:gold')]],
    'prefs' => ['rev' => 0, 'value' => [1, 2]],
    'progress' => ['rev' => 0, 'value' => ['seen' => ['2.CA.2']]],
    'homework' => ['rev' => 0, 'value' => ['a' => 1]],
]);
same($sorted(['look' => 'bad_section', 'equip' => 'bad_section', 'porch' => 'section_too_big', 'prefs' => 'bad_section', 'progress' => 'bad_section', 'other' => 'unknown_section']),
    array_map(fn ($x) => $x['code'] ?? $x['r'], $refused), 'refused: a text where a document belongs, a skill id, 30 KB, a list, a standard code, a section nobody knows');
ok(!str_contains(json_encode($d->last['sections']), 'homework') && $d->last['sections']->other['n'] === 1, 'the name nobody knows is not said back: it is counted under "other"');
same(['bad_section', 'bad_section', 'bad_section'], [$sec(['look' => ['rev' => 2, 'value' => ['q_grade_math' => 2]]])['look']['code'], $sec(['look' => ['value' => ['a' => 1]]])['look']['code'],
    $sec(['look' => ['rev' => 2, 'value' => ['a' => ['b' => ['c' => ['d' => ['e' => ['f' => ['g' => ['h' => ['i' => 1]]]]]]]]]]])['look']['code']], 'and a question grade, a write with no revision, nine levels deep');
same([2, 2], [(int) $s->row('SELECT look_rev FROM player_profiles WHERE user_id = ?', [$id('noel')])['look_rev'], (int) $s->row('SELECT porch_rev FROM player_profiles WHERE user_id = ?', [$id('noel')])['porch_rev']],
    'none of that changed a stored section');
// Words a child made up: the section is saved, the words are not (D60, D73).
$pet = $dev('olga', false);
$sec2 = fn (array $sections) => ($send($pet, [], ['sections' => $sections]) ?: 1) ? json_decode(json_encode($pet->last['sections']), true) : null;
$typed = ['pet' => 'pet:fox', 'petMeta' => ['fox' => ['name' => 'Maya of Elm Street', 'gender' => 'girl']], 'petColors' => ['fox' => '#ff8800', 'cat' => 'zz.you.are.a.poo.head'],
    'my_secret_note' => 'gold', 'steps' => [1, 'celesta', 'meet.me.at.4', 2.5, true, null]];
same(['equip' => ['r' => 'ok', 'rev' => 1, 'cleaned' => 4]], $sec2(['equip' => ['rev' => 0, 'value' => $typed]]), 'a pet\'s name, a sentence with dots and a made-up field: saved, and the answer says 4 things were cleaned');
$stored = $s->row('SELECT equip_json FROM player_profiles WHERE user_id = ?', [$id('olga')])['equip_json'];
same(['pet' => 'pet:fox', 'petMeta' => ['fox' => ['name' => 'other', 'gender' => 'girl']], 'petColors' => ['fox' => '#ff8800', 'cat' => 'other'], 'steps' => [1, 'celesta', 'other', 2.5, true, null]],
    json_decode($stored, true), 'stored: the ids, colours and numbers as they were, "other" for each made-up text, the made-up field gone');
ok(!preg_match('/Maya|Elm|poo|secret|meet/i', $stored . json_encode($browser['olga']->call('GET', '/me/save')['json'])), 'none of those words is in the table or in the save');
same(['equip' => ['r' => 'ok', 'rev' => 1, 'cleaned' => 4]], $sec2(['equip' => ['rev' => 1, 'value' => $typed]]), 'the same document again changes nothing: it is the stored one once cleaned');
$listed = ['petMeta' => ['fox' => ['name' => 'Frosty', 'gender' => 'girl'], 'cat' => ['name' => 'Zinnia']]];
$sec2(['equip' => ['rev' => 1, 'value' => $listed]]);
same($listed, json_decode($s->row('SELECT equip_json FROM player_profiles WHERE user_id = ?', [$id('olga')])['equip_json'], true), 'pet names picked from the list (js/core/pet_names.js) are kept as they are');

// The practice record of the K questions (D106) and the first-time tour: kept, as numbers, and never bigger than its limits.
$practice = ['n' => 41, 'at' => ['0' => [3, 1, 2, 44], '51' => [1, 0, 0, 0]]];
$tour = ['tour' => ['v' => 1, 'step' => 4, 'done' => 1]];
same(['progress' => ['r' => 'ok', 'rev' => 1]], $sec2(['progress' => ['rev' => 0, 'value' => ['practice' => $practice, 'townSeen' => $tour]]]), 'practice and the tour are saved, nothing cleaned');
$kept = fn () => json_decode($s->row('SELECT progress_json FROM player_profiles WHERE user_id = ?', [$id('olga')])['progress_json'], true);
same([$sorted($practice), $sorted($tour)], [$sorted($kept()['practice']), $sorted($kept()['townSeen'])], 'as they were');
$big = ['n' => 5e12, 'at' => array_fill(0, 400, [99999, -3, 77, 2e10]) + ['m' => [1, 1, 1, 1]], 'note' => 'hi'];
same(['r' => 'ok', 'rev' => 2], array_diff_key($sec2(['progress' => ['rev' => 1, 'value' => ['practice' => $big]]])['progress'], ['cleaned' => 1]), 'a record that is far too big is cut');
same([52, [9999, 0, 9, 1000000000], ['at', 'n'], true], [count(($p = $kept()['practice'])['at']), $p['at'][7], array_keys($sorted($p)), strlen(json_encode($p)) < 1700], '52 spots, each number within its limit, no other field');
foreach (['a sentence', ['at' => 'x'], ['n' => 3, 'at' => ['4' => 'text', '9' => [1, 2]]]] as $i => $odd) {
    $sec2(['progress' => ['rev' => 2 + $i, 'value' => ['practice' => $odd, 'steps' => $i]]]);
    ok(!isset($kept()['practice']) && $kept()['steps'] === $i, 'a practice record that is none is left out, the rest is saved');
}
// How the child does in each skill: codes and numbers, only for skills there are, never bigger than its limits.
$codeOf = fn (string $id): string => hash('fnv1a32', "$id:*");
$history = ['at' => [$codeOf('m3_mult') => [31, 40, 8, 10, 63], $codeOf('m4_mult') => [3, 9, 1, 4, 2], $codeOf('e0_first') => [1, 1, 1, 1, 0]], 'next' => skill_token('m3_area', 3)];
$rev = (int) $s->row('SELECT progress_rev FROM player_profiles WHERE user_id = ?', [$id('olga')])['progress_rev'];
same(['progress' => ['r' => 'ok', 'rev' => $rev + 1]], $sec2(['progress' => ['rev' => $rev, 'value' => ['history' => $history]]]), 'the history of the skills is saved, nothing cleaned');
same($sorted($history), $sorted($kept()['history']), 'as it was');
$every = array_fill_keys(array_map($codeOf, array_keys(SnowDay\Settings\SkillList::all())), [5e9, -4, 'x', 1.5, 200000]);
$r = $sec2(['progress' => ['rev' => $rev + 1, 'value' => ['history' => ['at' => $every + array_fill_keys(array_map(fn ($i) => sprintf('%08x', $i), range(1, 150)), [1, 1, 1, 1, 1]), 'next' => 'deadbeef', 'note' => 'my name']]]])['progress'];
same(['ok', true], [$r['r'], $r['cleaned'] > 150], 'made-up codes, numbers and fields are cleaned away');
same([count($every), [99999, 0, 0, 1, 99999], ['at'], true], [count(($h = $kept()['history'])['at']), $h['at'][$codeOf('m3_mult')], array_keys($h), strlen(json_encode($h)) < 5000], 'one entry for each skill there is, each number within its limit');
foreach (['m3_mult', ['at' => ['m3_mult' => [1, 1, 1, 1, 1]]], ['at' => [$codeOf('m3_mult') => [1, 2]]]] as $i => $odd) {
    $r = $sec2(['progress' => ['rev' => $rev + 2, 'value' => ['steps' => $i, 'history' => $odd]]])['progress'];
    ok(($r['r'] === 'refused' && $r['code'] === 'bad_section') || !str_contains(json_encode($kept()), 'm3_mult'), 'a skill id never gets in');
}

// Two devices save the same section at the same moment: one wins, the other is told.
$body = fn (string $hair) => ['account' => $d->account, 'client_time' => Clock::ms(), 'events' => [], 'sections' => ['look' => ['rev' => 2, 'value' => ['hair' => $hair]]]];
$replies = $s->together([[$browser['noel'], 'POST', '/sync', $body('red')], [$browser['noel'], 'POST', '/sync', $body('blue')]]);
$r = array_map(fn ($x) => $x['json']['sections']['look']['r'] ?? $x['status'], $replies);
sort($r);
same(['conflict', 'ok'], $r, 'two writes on revision 2 at one moment: one is saved, the other gets "conflict"');
$winner = json_decode($s->row('SELECT look_json FROM player_profiles WHERE user_id = ?', [$id('noel')])['look_json'], true)['hair'];
$loser = array_values(array_filter($replies, fn ($x) => $x['json']['sections']['look']['r'] === 'conflict'))[0]['json']['sections']['look'];
same([3, $winner], [$loser['rev'], $loser['value']['hair']], "and its reply carries the winner's document ($winner), revision 3");

// ---------------------------------------------------------------- the coin rules, reported (the pilot)
echo "- unlikely coin events: reported, and they count (ledger_enforce off)\n";
$now = Clock::ms();
// Each in a minute of its own, so that one flag stands alone. [events, what the balance does when it counts (null: all coins go)]
$cases = function (Device $d, Device $other) use ($now): array {
    $at = fn (int $n) => $now - $n * 180000;
    return [
        'over_event_max' => [[$d->ev('coins', ['amount' => 50, 'reason' => 'answer', 'place' => 'sled'], $at(1))], 50],
        'unknown_place' => [[$d->ev('coins', ['amount' => 2, 'reason' => 'play', 'place' => 'moonbase'], $at(2))], 2],
        'locked_item' => [[$d->ev('purchase', ['item' => 'ride:skis', 'price' => 80], $at(4))], -80],
        'wrong_price' => [[$d->ev('purchase', ['item' => 'ride:skates', 'price' => 0], $at(5))], 0],
        'not_for_sale' => [[$d->ev('purchase', ['item' => 'hat:aurora_crown', 'price' => 0], $at(6))], 0],
        'cannot_afford' => [[$d->ev('purchase', ['item' => 'porch:yard:inf_reindeer', 'price' => SnowDay\Sync\Catalog::items()['porch:yard:inf_reindeer']['price']], $at(7))], null],
        'once_taken' => [[$d->ev('collect', ['key' => 'flake2', 'coins' => 1], $at(9)), $other->ev('collect', ['key' => 'flake2', 'coins' => 1], $at(8))], 2],
        'no_catch' => [[$d->ev('santa', ['flyby' => 'd1-9', 'part' => 'bonus', 'coins' => 20], $at(10))], 20],
        'not_a_prize' => [[$d->ev('collect', ['key' => 'ach:first_coin', 'scope' => 'ever', 'item' => 'ride:snowboard'], $at(11))], 0],
        'late' => [[$d->ev('coins', ['amount' => 2, 'reason' => 'answer', 'place' => 'sled'], $now - 8 * 86400000)], 2],
        'future' => [[$d->ev('coins', ['amount' => 2, 'reason' => 'answer', 'place' => 'sled'], $now + 600000)], 2],
    ];
};
[$d, $d2] = [$dev('rita'), $dev('rita')];
$send($d, [$d->ev('coins', ['amount' => 100, 'reason' => 'bonus', 'place' => 'town'])]);
$wrongs = [];
foreach ($cases($d, $d2) as $flag => [$events, $change]) {
    $before = $totals('rita')['balance'];
    $got = $send($d, $events);
    $want = $change ?? -$before;
    (str_ends_with(end($got), "ok+$flag") && $totals('rita')['balance'] === $before + $want) || $wrongs[$flag] = [$got, $totals('rita')['balance'] - $before];
}
same([], $wrongs, '11 kinds, each "ok" with its flag, and the balance moved as the device said (a purchase takes what coins there are)');
$r = $totals('rita');
same([$r['balance'], 9, 0], [$r['ledger'], $count('SELECT COUNT(*) FROM sync_flags WHERE user_id = ?', [$id('rita')]), $count('SELECT COUNT(*) FROM sync_flags WHERE user_id = ? AND enforced = 1', [$id('rita')])],
    'the ledger still adds up to the wallet, and the owner has 9 flagged events to look at, none of them refused (a note about a clock, "late" or "future", is no such row)');
$flag = $s->row("SELECT kind, reasons, amount, payload FROM sync_flags WHERE user_id = ? AND reasons LIKE 'over_event_max%'", [$id('rita')]);
same(['coins', 50, ['amount' => 50, 'place' => 'sled', 'reason' => 'answer']], [$flag['kind'], (int) $flag['amount'], $sorted(json_decode($flag['payload'], true))], 'each with its reason, the amount and the event as it was sent');
ok(in_array('ride:skis', $d->last['inventory'], true) && !in_array('ride:snowboard', $d->last['inventory'], true),
    'an item of the shop that the device says it bought is kept, so a new device shows the same things; a prize the server\'s list does not give for that find is not', $d->last['inventory']);
same([2, 4], [(int) $s->row("SELECT flags FROM wallet_ledger WHERE user_id = ? AND grant_id LIKE 'ev:%' AND amount = 50", [$id('rita')])['flags'],
    (int) $s->row("SELECT flags FROM wallet_ledger WHERE user_id = ? AND amount = 2 AND occurred_at < ?", [$id('rita'), Clock::sql($now - 7 * 86400000)])['flags']],
    'the ledger rows are marked too: 2 = unlikely, 4 = its time is in doubt');
// The ceilings: 200 base coins in one minute, 1000 in one school day, at earn_rate 100.
$d = $dev('cleo');
$minute = [];
for ($i = 0; $i < 60; $i++) {
    $minute[] = $d->ev('coins', ['amount' => 4, 'reason' => 'answer', 'place' => 'sled'], $now - 3600000);
}
$got = $send($d, $minute);
same([50, 10], [count(array_keys($got, 'ok')), count(array_keys($got, 'ok+over_minute'))], '60 payments of 4 in one minute: 50 are fine (200 coins), the last 10 are over the minute');
$d = $dev('dora');
$day = [];
for ($i = 0; $i < 260; $i++) {
    $day[] = $d->ev('coins', ['amount' => 4, 'reason' => 'answer', 'place' => 'sled'], $now - 600000 - $i * 61000);      // the clock of this test stands at noon: all of it is today
}
$got = [...$send($d, array_slice($day, 0, 130)), ...$send($d, array_slice($day, 130))];
same(['ok' => 250, 'ok+over_day,over_today' => 10], array_count_values($got), 'spread over the morning instead, the day\'s 1000 is what stops being fine: by the day the events name, and by the day they arrive');
$d = $dev('cleo');
$s->flag('earn_rate', '200');
$fast = new Device(sync_app($s), $d->userId, $d->account);
same(['ok', 'ok+over_event_max'], $send($fast, [$fast->ev('coins', ['amount' => 8, 'reason' => 'answer', 'place' => 'bakery'], $now - 86400000 * 3),
    $fast->ev('coins', ['amount' => 13, 'reason' => 'answer', 'place' => 'bakery'], $now - 86400000 * 3)]), 'with earn_rate 200 one payment may be twice as big (bakery: 3, doubled for harder courses, doubled again)');
$s->flag('earn_rate', '100');

echo "- the same events with ledger_enforce on: refused, and nothing changes\n";
$s->flag('ledger_enforce', 'on');
$app = sync_app($s);
[$d, $d2] = [$dev('enzo'), $dev('enzo')];
$send($d, [$d->ev('coins', ['amount' => 100, 'reason' => 'bonus', 'place' => 'town'])]);
$wrongs = [];
foreach ($cases($d, $d2) as $flag => [$events, $_]) {
    count($events) === 1 || $send($d, [array_shift($events)]);
    $before = $totals('enzo');
    $got = $send($d, $events);
    $after = $totals('enzo');
    unset($before['events'], $after['events']);
    // A note about the time is never a reason to refuse: a child cannot mend a Chromebook's clock.
    $fine = in_array($flag, ['late', 'future'], true) ? $got === ["ok+$flag"] && $after['balance'] === $before['balance'] + 2 : $got === ["refused:$flag+$flag"] && $after === $before;
    $fine || $wrongs[$flag] = [$got, array_diff_assoc($after, $before)];
}
same([], $wrongs, '9 kinds, each refused with its code: no coin, item, claim or total moved. "late" and "future" count as before');
same([9, 105, ['ride:skates' => false, 'ride:skis' => false]], [$count('SELECT COUNT(*) FROM sync_flags WHERE user_id = ? AND enforced = 1', [$id('enzo')]), $totals('enzo')['balance'],
    ['ride:skates' => in_array('ride:skates', $d->last['inventory'], true), 'ride:skis' => in_array('ride:skis', $d->last['inventory'], true)]], 'the owner sees them as refused; the child has 100 + 1 + 2 + 2 coins and no unpaid item');
same(['ok', 'refused:cannot_afford+cannot_afford', 'ok'], $send($d, [$d->ev('purchase', ['item' => 'ride:skates', 'price' => 30]), $d->ev('purchase', ['item' => 'ride:skis', 'price' => 80]), $d->answer([], $now - 9 * 86400000)]),
    'a real purchase goes through, the next one is refused for lack of coins, and an answer nine days old is still stored (the flag guards coins, not answers)');
same([75, 2], [$totals('enzo')['balance'], (int) $s->row('SELECT flags FROM answer_events WHERE user_id = ? ORDER BY id DESC LIMIT 1', [$id('enzo')])['flags']], '75 coins left; the old answer carries the "late" mark');
$minute = [];
for ($i = 0; $i < 60; $i++) {
    $minute[] = $d->ev('coins', ['amount' => 4, 'reason' => 'answer', 'place' => 'sled'], $now - 3600000);
}
$got = $send($d, $minute);
same([50, 10, 275], [count(array_keys($got, 'ok')), count(array_keys($got, 'refused:over_minute+over_minute')), $totals('enzo')['balance']], 'the minute\'s ceiling now stops at 200: 50 payments count, 10 are refused');
$s->flag('ledger_enforce', 'off');
$app = sync_app($s);

echo "- refusals that do not wait for the flag\n";
$d = $dev('rita');
$sid = uuid7();
same(['ok', 'refused:session_seen'], $send($d, [$d->ev('game_end', ['sid' => $sid, 'game' => 'cocoa', 'secs' => 60]), $d->ev('game_end', ['sid' => $sid, 'game' => 'cocoa', 'secs' => 60])]),
    'one play of a game reported under two ids is one play');
$s->run('UPDATE wallets SET balance = 999999 WHERE user_id = ?', [$id('rita')]);
same(['refused:wallet_full', 'ok', 'refused:wallet_full'], $send($d, [$d->ev('coins', ['amount' => 2, 'reason' => 'answer', 'place' => 'sled'], $now - 3 * 3600000), $d->ev('coins', ['amount' => 1, 'reason' => 'play', 'place' => 'sled'], $now - 2 * 3600000),
    $d->ev('coins', ['amount' => 1, 'reason' => 'play', 'place' => 'sled'], $now - 3600000)]), 'a wallet at one million takes no more: no number column can ever overflow');
$today = (new DateTimeImmutable('now', new DateTimeZone(ZONE)))->format('Y-m-d');
$s->run('UPDATE sync_days SET events = 1998 WHERE user_id = ? AND day = ?', [$id('leo'), $today]);
$d = $dev('leo');
$pile = [$d->answer(), $d->answer(), $d->answer(), $d->answer()];
same(['ok', 'ok', 'held:daily_limit', 'held:daily_limit'], $send($d, $pile), 'after 2000 events in a day the rest waits on the device');
same(12 * 3600, $d->last['results'][3]['retry_after'], 'and is told for how long: until the next school day begins (it is noon here)');
sync_new_day($s);
same(['dup', 'dup', 'ok', 'ok'], $send($d, $pile), 'and counts the next day');
$d = $dev('sven');
$visits = [];
for ($i = 1; $i <= 13; $i++) {
    $visits[] = $d->ev('santa', ['flyby' => "d7-$i", 'coins' => 0], $now - (14 - $i) * 900000);
}
same([...array_fill(0, 12, 'ok'), 'refused:claim_limit'], $send($d, $visits), 'twelve fly-bys in one day can be taken, paid or not; a thirteenth is refused in every mode, so the list of a day cannot grow without end');

// ---------------------------------------------------------------- answers
echo "- answers\n";
$d = $dev('ivy');
$t0 = Clock::ms() - 600000;
$answers = [
    $d->answer(['q' => 'Which is a noun?', 'choices' => ['run', 'dog', 'blue'], 'picked' => 'run', 'right' => 'dog', 'ok' => false, 'final_ok' => true, 'tries' => 2, 'ms' => 9100,
        'skill' => skill_token('e3_partsofspeech', 3), 'game' => 'cocoa', 'ctx' => 'card', 'ra' => true, 'wb' => false, 'hints' => 1, 'err' => 'near_fact', 'err2' => 'you_are_silly', 'item' => 'ms.lee.stinks', 'picked2' => 'dog'], $t0),
    $d->answer(['ok' => true, 'ms' => 250, 'rushed' => true], $t0 + 1000),
    $d->answer(['ok' => true, 'wb' => true, 'ms' => 6400], $t0 + 2000),
    $d->answer(['ok' => false, 'ctx' => 'refresher'], $t0 + 3000),
    $d->answer(['ok' => true, 'ctx' => 'santa', 'ms' => null], $t0 + 4000),
    $d->answer(['skill' => 'ffffffff', 'q' => 'From a newer game'], $t0 + 5000),
    $d->answer(['ok' => false, 'no_answer' => true, 'timed_out' => true, 'picked' => null], $t0 + 6000),
];
same(['ok', 'ok', 'ok', 'ok', 'ok', 'ok+unknown_skill', 'ok'], $send($d, $answers), 'seven answers: a second try, a rushed one, the whiteboard, a refresher, Santa, a skill this server does not know, no answer');
$row = $s->row('SELECT a.*, d.question_text, d.choices, d.right_answer, k.skill_id FROM answer_events a JOIN answer_details d ON d.answer_id = a.id JOIN skills k ON k.skill_key = a.skill_key
    WHERE a.user_id = ? ORDER BY a.id LIMIT 1', [$id('ivy')]);
same(['Which is a noun?', ['run', 'dog', 'blue'], 'run', 'dog', 'dog', 0, 1, 2, 9100, 'cocoa', 'break', 1, 0, 1, 'near_fact', 'other', 'other', $s->idOf($roomA)],
    [$row['question_text'], json_decode($row['choices'], true), $row['picked'], $row['second_picked'], $row['right_answer'], (int) $row['correct_first'], (int) $row['final_correct'], (int) $row['attempts'],
        (int) $row['response_ms'], $row['game_id'], $row['ctx'], (int) $row['read_aloud'], (int) $row['whiteboard'], (int) $row['hints_used'], $row['error_tag'], $row['error_tag2'], $row['item_id'], (int) $row['class_id']],
    'a row shows the question, the choices, what was picked first and then, the right answer, tries, time, game, read-aloud, the kind of mistake when the server knows it ("other" when not), and the class of the moment');
same(['e3_partsofspeech', 3, '3.W.7', 'ela', (new DateTimeImmutable('now', new DateTimeZone(ZONE)))->format('Y-m-d')], [$row['skill_id'], (int) $row['question_grade'], $row['standard_code'], $row['subject'], $row['local_day']],
    'the token became the skill, its question grade and that grade\'s standard, on the school day of the class');
$tot = $totals('ivy');
same([6, 6], [$tot['answers'], $tot['details']], 'six rows with their texts; the unknown skill is not among them');
$kept = $s->row("SELECT kind, reasons, payload FROM sync_flags WHERE user_id = ?", [$id('ivy')]);
same(['answer', 'unknown_skill', ['game' => 'sled', 'ctx' => 'inworld', 'how' => 'inworld', 'ok' => true, 'tries' => 1]], [$kept['kind'], $kept['reasons'], array_intersect_key(json_decode($kept['payload'], true), array_flip(['game', 'ctx', 'how', 'ok', 'tries']))],
    'it is noted beside them, as unknown: where and how it was answered');
same(['ok'], $send($pet, [$pet->answer(['skill' => skill_token('e0_first', 'K'), 'q' => 'Which one starts like sun?', 'ok' => true], $t0)]), 'an answer to a K question');
same([['e0_first', 0, 'K.RF.6', 'ela', 0, 0]], $s->admin->query('SELECT k.skill_id, a.question_grade, a.standard_code, a.subject, t.question_grade, d.question_grade FROM answer_events a JOIN skills k ON k.skill_key = a.skill_key
    JOIN skill_state t ON t.user_id = a.user_id AND t.skill_key = a.skill_key JOIN daily_skill_stats d ON d.user_id = a.user_id AND d.skill_key = a.skill_key WHERE a.user_id = ' . $id('olga'))->fetchAll(PDO::FETCH_NUM),
    'is kept with its kindergarten code at question grade 0, in the progress and in the totals of the day');
ok(!str_contains($kept['payload'], 'newer') && !isset(json_decode($kept['payload'], true)['q']), 'the note holds no word of the question or of the answer', $kept['payload']);
$sum = $s->row('SELECT SUM(total) AS total, SUM(right_first) AS right_first, SUM(got_there) AS got_there, SUM(rapid_count) AS rapid, SUM(wb_count) AS wb, SUM(help_count) AS help, SUM(ms_count) AS timed
    FROM daily_skill_stats WHERE user_id = ?', [$id('ivy')]);
same([3, 2, 3, 1, 1, 1, 2], array_map('intval', array_values($sum)), 'totals: 3 counted (2 right at once, 3 in the end), 1 rushed counted apart; the refresher and the unanswered one in none');
$dayRow = $s->row('SELECT answers, right_first, rapid_count, question_secs, first_seen_at, last_seen_at FROM daily_student_stats WHERE user_id = ?', [$id('ivy')]);
same([3, 2, 1, 15, Clock::sql($t0), Clock::sql($t0 + 6000)], [(int) $dayRow['answers'], (int) $dayRow['right_first'], (int) $dayRow['rapid_count'], (int) $dayRow['question_secs'], $dayRow['first_seen_at'], $dayRow['last_seen_at']],
    'the day: 3 answers, 1 rushed, 15 seconds on questions, first and last seen');
same([['cocoa', 1, 0], ['sled', 2, 2]], array_map(fn ($r) => [$r['game_id'], (int) $r['answers'], (int) $r['right_first']],
    $s->admin->query('SELECT game_id, answers, right_first FROM daily_game_stats WHERE user_id = ' . $id('ivy') . ' ORDER BY game_id')->fetchAll()), 'and by game');
$state = $s->admin->query('SELECT counted_total, right_total, ew_right, ew_total, band, days_seen FROM skill_state WHERE user_id = ' . $id('ivy') . ' ORDER BY counted_total')->fetchAll();
same([[1, 0, 0, 1000, 'started', 1], [2, 2, 1930, 1930, 'started', 1]], array_map(fn ($r) => [(int) $r['counted_total'], (int) $r['right_total'], (int) $r['ew_right'], (int) $r['ew_total'], $r['band'], (int) $r['days_seen']], $state),
    'mastery counters from day one: S and N of the 0.93 rule, times 1000');
same(['started', 'help', 'getting', 'ontrack', 'ontrack', 'mastered', 'ontrack', 'ontrack', 'getting'], [Mastery::band('none', 90, 4, 1), Mastery::band('started', 40, 5, 1), Mastery::band('started', 60, 5, 1),
    Mastery::band('getting', 73, 9, 1), Mastery::band('ontrack', 90, 20, 1), Mastery::band('ontrack', 88, 15, 2), Mastery::band('ontrack', 86, 15, 2), Mastery::band('ontrack', 68, 9, 1),
    Mastery::band('ontrack', 66.9, 9, 1)], 'the bands of DASH-31: five answers before any, three points past a line to change, fifteen answers on two days for the star');

echo "- answer storage switched off: the events wait on the device\n";
$s->flag('answers_upload', 'off');
$off = new Device(sync_app($s), $d->userId, $d->account);
$wait = [$off->answer(), $off->ev('coins', ['amount' => 2, 'reason' => 'answer', 'place' => 'sled']), $off->answer()];
same(['held:answers_off', 'ok', 'held:answers_off'], $send($off, $wait), 'answers are "held", coins still count');
same($tot['answers'], $totals('ivy')['answers'], 'no answer row was written');
$s->flag('answers_upload', 'on');
$app = sync_app($s);
same(['ok', 'dup', 'ok'], $send($dev('ivy'), $wait), 'switched on again, the same events are taken');

// ---------------------------------------------------------------- gifts
echo "- gifts that wait\n";
$d = $dev('maya');
$give = function (int $gift, int $amount, string $who, bool $pay = true) use ($s, $id, $roomA): void {
    // As the gift call will do it (SCHEMA.md, "Coins"): the wallet, the ledger row, the recipient.
    $now = Clock::sql(Clock::ms());
    $s->run('INSERT INTO gifts (id, class_id, from_user_id, target, amount, reason_code, recipients, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)',
        [$gift, $s->idOf($roomA), $id('t1'), 'student', $amount, 'great_effort', $now]);
    $s->run("INSERT INTO gift_recipients (gift_id, user_id, week_start, amount) VALUES (?, ?, DATE_SUB(?, INTERVAL DAYOFWEEK(?) - 1 DAY), ?)", [$gift, $id($who), substr($now, 0, 10), substr($now, 0, 10), $amount]);
    if (!$pay) {
        return;
    }
    $s->run('UPDATE wallets SET balance = balance + ?, lifetime_earned = lifetime_earned + ?, rev = rev + 1 WHERE user_id = ?', [$amount, $amount, $id($who)]);
    $s->run("INSERT INTO wallet_ledger (user_id, grant_id, kind, source, amount, balance_after, occurred_at, created_at) SELECT user_id, ?, 'gift', 'teacher_gift', ?, balance, ?, ? FROM wallets WHERE user_id = ?",
        ["gift:$gift", $amount, $now, $now, $id($who)]);
};
$give(990001, 25, 'maya');
$give(990002, 10, 'maya', false);
$give(990003, 5, 'leo');
$s->run("UPDATE gifts SET undone_at = created_at WHERE id = 990002");
$send($d, []);
$gifts = $d->last['gifts'];
same([1, 25, 'great_effort', 25], [count($gifts), $gifts[0]['coins'], $gifts[0]['reason'], $d->last['wallet']['balance'] - 4], 'the next sync brings the gift of 25 (the one taken back is not shown), and the balance has it already');
ok(preg_match('/^g[0-9a-f]{16}$/', $gifts[0]['id']) === 1 && !str_contains(json_encode($d->last), '990001'), 'under a token: the number of a gift never leaves the server');
same(['refused:unknown_gift', 'ok'], $send($d, [$d->ev('gift_received', ['gift' => 'g0123456789abcdef']), $ack = $d->ev('gift_received', ['gift' => $gifts[0]['id']])]),
    'a token that is not hers is refused, her own is taken');
$save = $browser['leo']->call('GET', '/me/save');
$texts[] = $save['text'];
same('refused:unknown_gift', $send($d, [$d->ev('gift_received', ['gift' => $save['json']['gifts'][0]['id']])])[0], "Leo's token does not work for Maya");
same([[], ['ok'], []], [$d->last['gifts'], $send($d, [$d->ev('gift_received', ['gift' => $gifts[0]['id']])]), $d->last['gifts']], 'once seen it is not brought again; saying so twice is fine');
same(1, count($save['json']['gifts']), 'Leo still has his to see');

// ---------------------------------------------------------------- a new device, and two children on one
echo "- a new device\n";
$save = $browser['maya']->call('GET', '/me/save');
$texts[] = $save['text'];
$j = $save['json'];
same([200, ['server_time', 'day', 'account', 'wallet', 'inventory', 'sections', 'once', 'gifts', 'games']], [$save['status'], array_keys($j)], 'GET /me/save');
same([$totals('maya')['balance'], ['ride:skates'], ['collect:flake1', 'santa:d1-1', 'santa:d1-1:q'], ['plays' => 1, 'best' => 14], [], $s->user('maya')['public_id']],
    [$j['wallet']['balance'], $j['inventory'], (function ($x) { sort($x); return $x; })($j['once']['today']), $j['games']['sled'], $j['gifts'], $j['account']],
    'the balance, the skates, today\'s once-only keys, the best score: what the first device did');
same(['look', 'equip', 'porch', 'prefs', 'progress'], array_keys($j['sections']), 'and all five sections');
$d = $dev('maya');
$send($d, [$d->ev('collect', ['key' => 'ach:first_coin']), $d->ev('collect', ['key' => 'reward:starter'])]);
$j2 = $browser['maya']->call('GET', '/me/save')['json'];
same([['collect:ach:first_coin', 'collect:reward:starter'], true], [$j2['once']['ever'], in_array('hat:aurora_crown', $j2['inventory'], true)],
    'an achievement and the prize of its group are there for good; the prize is the one the server\'s list has for that group');
$noel = $browser['noel']->call('GET', '/me/save');
$texts[] = $noel['text'];
same([0, [], [], [], $winner], [$noel['json']['wallet']['balance'], $noel['json']['inventory'], $noel['json']['once']['today'], $noel['json']['gifts'], $noel['json']['sections']['look']['value']['hair']], 'another child on the same Chromebook gets their own save and nothing of Maya\'s');
$fresh = $s->person('zed');
$empty = $fresh->call('GET', '/me/save')['json'];
same([0, 0, [], 0, []], [$empty['wallet']['balance'], $empty['wallet']['rev'], $empty['inventory'], $empty['sections']['look']['rev'], (array) $empty['sections']['look']['value']], 'an account that never played: zeros and empty sections');

// ---------------------------------------------------------------- live facts
echo "- live facts for the teacher\n";
$d = $dev('ivy');
$send($d, [$d->ev('session', ['kind' => 'beat', 'place' => 'game', 'game' => 'cocoa', 'secs' => 20, 'tier' => 'mid', 'fps' => 48])], ['build' => '2027.01.3']);
$live = function () use ($app, $s, $roomA, $id): array {
    $class = $s->row('SELECT id, public_id, tz FROM classes WHERE public_id = ?', [$roomA['id']]);
    return json_decode(LiveCall::get(new Call($app, new Request('GET', '/x'), [], [], new \SnowDay\Core\Caller('staff', 0, 1, 'teacher'), $class, null))->body, true);
};
$row = fn (string $name) => array_column($live()['students'], null, 'id')[$s->user($name)['public_id']];
same(['id', 'here_now', 'place', 'game', 'questions_today', 'coins', 'last_seen'], array_keys($row('ivy')), 'one row per child of the class');
// Six rows from the first batch, less the refresher and the unanswered one, and two taken after the switch was on again.
same([true, 'game', 'cocoa', 6, $totals('ivy')['balance'], Clock::ms() - Clock::ms() % 1000], array_values(array_slice($row('ivy'), 1)), 'here now, in the cocoa stand, 6 questions today, coins, last seen');
same(['2027.01.3', 'mid', 48], array_values($s->row('SELECT build, device_tier, fps_band FROM student_live WHERE user_id = ?', [$id('ivy')])), 'the build and how the device runs are kept for the owner');
$send($d, [$d->ev('session', ['kind' => 'end'])]);
same([true, null, null], [$row('ivy')['here_now'], $row('ivy')['place'], $row('ivy')['game']], 'after "end": seen just now, in no game');
ok(!array_key_exists($s->user('noel')['public_id'], array_column($live()['students'], null, 'id')), 'a child of no class is not in it');
$http = $t1->call('GET', "/teacher/classes/{$roomA['id']}/live");
same([200, ['server_time', 'day', 'students']], [$http['status'], array_keys($http['json'])], 'over the web for the teacher of the class');
ok(!preg_match('/grade|skill|level|standard|[me]\d_[a-z]|\d\.(CA|NS|RF|RC|W|M|G)\.\d/i', $http['text']), 'nothing in it says what a child is asked: fit for a projector', $http['text']);
same(Clock::day(Clock::ms(), ZONE), $s->user('ivy')['last_active_day'], 'the account\'s last active day follows the sync');

// ---------------------------------------------------------------- shuffled, split, a week late, and after the rows have gone
echo "- shuffled, in pieces, from two devices, a week late\n";
[$a, $b] = [$dev('otto'), $dev('otto')];
$now = Clock::ms();
$all = [];
$want = ['coins' => 0, 'answers' => 0, 'plays' => 0, 'secs' => 0];
for ($i = 0; $i < 60; $i++) {
    $on = $i % 3 ? $a : $b;
    $t = $now - random_int(0, 7000) * 1000;
    $all[] = match ($i % 5) {
        0, 1 => $on->ev('coins', ['amount' => $c = random_int(1, 4), 'reason' => 'answer', 'place' => 'sled'], $t),
        2, 3 => $on->answer(['ok' => (bool) random_int(0, 1)], $t),
        4 => $on->ev('game_end', ['sid' => uuid7($t), 'game' => 'sled', 'secs' => $c = random_int(30, 200)], $t),
    };
    $want[['coins', 'coins', 'answers', 'answers', 'plays'][$i % 5]] += $i % 5 < 2 ? $c : 1;
    $want['secs'] += $i % 5 === 4 ? $c : 0;
}
$deliver = function (array $events, Device $d) use ($send): array {
    shuffle($events);
    $said = [];
    foreach (array_chunk($events, 7) as $n => $piece) {
        $said = [...$said, ...$send($d, $piece)];
        $n % 3 === 0 && $send($d, $piece);
    }
    return array_count_values($said);
};
same(['ok' => 60], $deliver($all, $a), '60 events in pieces of 7, in any order, some pieces twice');
$t = $totals('otto');
same([$want['coins'], $want['coins'], $want['answers'], $want['plays'], $want['secs']], [$t['balance'], $t['ledger'], $t['answers'], $t['plays'], $t['day_secs']], 'coins, answers, plays and seconds are the sums');
$send($a, [$a->ev('collect', ['key' => 'flake3', 'coins' => 1]), $a->ev('coins', ['amount' => 3, 'reason' => 'play', 'place' => 'moonbase'])]);       // a find of the day and a flagged event, to see them go
$t = $totals('otto');
Clock::$fixedMs += 7 * 86400000;
same([['dup' => 60], $t], [$deliver($all, $b), $totals('otto')], 'the whole lot again a week later, from the other device: 60 times "dup", not one total moved');

echo "- the nightly clean-up, and the same lot after it\n";
// The clean-up goes by the database's own clock, so this test makes rows old instead of moving a clock.
$age = function (int $days) use ($s, $id): void {
    $u = $id('otto');
    foreach (['sync_events SET received_at = received_at', 'sync_flags SET received_at = received_at', 'once_claims SET local_day = local_day', 'sync_days SET day = day'] as $what) {
        $s->run("UPDATE $what - INTERVAL $days DAY WHERE user_id = $u");
    }
};
$kept = fn () => array_map('intval', $s->row('SELECT (SELECT COUNT(*) FROM sync_events WHERE user_id = ?) AS ids, (SELECT COUNT(*) FROM sync_days WHERE user_id = ?) AS days', [$id('otto'), $id('otto')]));
same(['first_run', 0], [($first = Retention::purge($app->db))['held'] ?? null, $first['sync_events']], 'the first run ever only notes the time');
same(['sync_events' => 0, 'sync_flags' => 0, 'once_claims' => 0, 'sync_days' => 0], Retention::purge($app->db), 'the next one runs, and takes nothing that is fresh');
$age(91);
$gone = Retention::purge($app->db);
ok($gone['sync_events'] === 0 && $gone['sync_flags'] >= 1 && $gone['once_claims'] >= 1 && $gone['sync_days'] >= 1 && $kept() === ['ids' => 62, 'days' => 0],
    'after 91 days the flagged events, the finds of that day and the day\'s counters go; every one of the 62 event ids stays', [$gone, $kept()]);
same([['dup' => 60], $t['balance'], $t['ledger'], $t['answers'], $t['plays']], [$deliver($all, $a), $totals('otto')['balance'], $totals('otto')['ledger'], $totals('otto')['answers'], $totals('otto')['plays']],
    'the same lot after that clean-up: 60 times "dup", nothing paid or counted twice');
$age(308);
same([0, 62], [Retention::purge($app->db)['sync_events'], $kept()['ids']], 'at 399 days the ids are still there');
$age(2);
same([62, 0], [Retention::purge($app->db)['sync_events'], $kept()['ids']], 'at 401 days they go: 400 days is how long a device may hold an event back (INTERFACE.md says so)');
// A clock that jumped: the reviewer's attack was a clean-up run with a clock a year ahead, which emptied the list.
$mark = fn () => (int) $s->row("SELECT v FROM app_kv WHERE k = 'sync.purged_at'")['v'];
$dbNow = (int) $s->row('SELECT UNIX_TIMESTAMP(UTC_TIMESTAMP()) AS t')['t'];
$s->run("UPDATE sync_events SET received_at = received_at - INTERVAL 500 DAY WHERE user_id = ?", [$id('maya')]);
$mayaIds = $count('SELECT COUNT(*) FROM sync_events WHERE user_id = ?', [$id('maya')]);
$s->run("UPDATE app_kv SET v = ? WHERE k = 'sync.purged_at'", [(string) ($dbNow - 37 * 3600)]);
same(['clock_jumped', $mayaIds, $dbNow - 37 * 3600], [Retention::purge($app->db)['held'] ?? null, $count('SELECT COUNT(*) FROM sync_events WHERE user_id = ?', [$id('maya')]), $mark()],
    'a run that finds the clock 37 hours past the last run deletes nothing, and goes on refusing until somebody has looked');
$s->run("UPDATE app_kv SET v = ? WHERE k = 'sync.purged_at'", [(string) ($dbNow + 7200)]);
same('clock_jumped', Retention::purge($app->db)['held'] ?? null, 'the same when the clock is behind the last run');
$s->run("UPDATE sync_events SET received_at = received_at + INTERVAL 500 DAY WHERE user_id = ?", [$id('maya')]);
ok(!isset(($forced = Retention::purge($app->db, true))['held']) && abs($mark() - $dbNow) < 30 && $count('SELECT COUNT(*) FROM sync_events WHERE user_id = ?', [$id('maya')]) === $mayaIds,
    'with the override it runs and notes the time again; the time it goes by is the database\'s, there is none to pass in', $forced);
ok((new ReflectionMethod(Retention::class, 'purge'))->getNumberOfParameters() === 2 && (string) (new ReflectionMethod(Retention::class, 'purge'))->getParameters()[1]->getType() === 'bool',
    'purge() takes no time from its caller');
$j = json_decode(json_encode(State_of_maya($app, $s)), true);
same([['collect:ach:first_coin', 'collect:reward:starter'], []], [$j['once']['ever'], $j['once']['today']], 'a find for good is still there a week on; the finds of that old day are not today\'s');
Clock::$fixedMs = null;
// A test leaves no mark of a nightly job behind: GET /health would call this copy unwell a day later.
$s->run("DELETE FROM app_kv WHERE k IN ('cron.sync_purge', 'sync.purge_held')");

// ---------------------------------------------------------------- nothing a child can read says a level
echo "- no skill, grade or standard in anything a child gets or reads back\n";
$catalog = json_decode((string) file_get_contents(dirname(__DIR__, 2) . '/catalog.json'), true);
$tells = function (string $text) use ($catalog): array {
    $found = [];
    foreach ($catalog['skills'] as $skill) {
        str_contains($text, $skill['id']) && $found[] = $skill['id'];
    }
    foreach ($catalog['skill_standards'] as $row) {
        $row['standard_code'] !== null && str_contains($text, '"' . $row['standard_code'] . '"') && $found[] = $row['standard_code'];
    }
    preg_match_all('/"[^"]*(question_grade|q_grade|skill_key|skill_id|standard|subject|level|band|mastery)[^"]*"/i', $text, $m) && array_push($found, ...$m[0]);
    preg_match_all('/grade/i', str_replace('appearance_grade', '', $text), $m) && array_push($found, ...$m[0]);
    return array_values(array_unique($found));
};
same(['m3_mult', '"question_grade"', 'grade'], $tells('{"skill":"m3_mult","question_grade":3}'), '(the check itself finds a skill id and a grade)');
$all = implode("\n", $texts);
ok(count($texts) > 80 && $tells($all) === [], count($texts) . ' replies to children (sync and save): none says a skill id, a standard code, a question grade or a level', $tells($all));
$stored = '';
foreach (['player_profiles', 'inventory', 'once_claims', 'wallets', 'game_stats'] as $table) {
    $stored .= json_encode($s->admin->query("SELECT t.* FROM $table t JOIN users u ON u.id = t.user_id WHERE u.google_sub LIKE 'seed-tc-%'")->fetchAll(), JSON_INVALID_UTF8_SUBSTITUTE);
}
same([], $tells($stored), 'nor does any stored row that a child reads back: sections, items, once-only keys, wallet, game scores');

// ---------------------------------------------------------------- every code
echo "- every refusal code of the interface was reached\n";
// The codes this file does not reach are reached in attacks_test.php (over_today, day_full, santa_limit, santa_soon, clock)
// and in round2_test.php (bad_text, unpaid_visit, coins_held, clock_wait).
$listed = ['bad_event', 'bad_id', 'bad_amount', 'unknown_type', 'event_too_big', 'unknown_item', 'unknown_key', 'unknown_game', 'already_owned', 'session_seen', 'unknown_gift', 'wallet_full', 'claim_limit',
    'over_event_max', 'over_minute', 'over_day', 'over_today', 'unknown_place', 'not_for_sale', 'wrong_price', 'cannot_afford', 'locked_item', 'once_taken', 'no_catch', 'not_a_prize', 'late', 'future',
    'answers_off', 'daily_limit', 'try_later', 'unknown_skill', 'unknown_section', 'bad_section', 'section_too_big', 'wrong_account', 'too_many_events', 'too_many_sections', 'invalid'];
same([[], []], [array_values(array_diff($listed, array_keys($codes))), array_values(array_diff(array_keys($codes), $listed))], count($listed) . ' codes, each seen in this file; none seen that is not listed');
$doc = (string) file_get_contents(dirname(__DIR__, 2) . '/INTERFACE.md');
same([], array_values(array_filter([...$listed, 'day_full', 'santa_limit', 'santa_soon', 'clock', 'needs_class_code', 'too_large', 'slow_down', 'take', 'conflict', 'bad_text', 'unpaid_visit', 'coins_held', 'clock_wait', 'bad_request'], fn ($c) => !str_contains($doc, "`$c`"))), 'and INTERFACE.md names every one');
same([], array_values(array_filter(['too_old', 'id_in_future'], fn ($c) => str_contains($doc, "`$c`"))), 'and no code that refused an event for its clock is left');
foreach (['export_payouts.py' => 'server/payouts.json is the copy of tests/payouts.json that the rules read', 'export_once.py' => 'server/once.json lists the finds of js/core/town.js and the achievements of server/catalog.json',
    'export_words.py' => 'server/words.json lists the id words of the game\'s scripts'] as $tool => $what) {
    same('', trim((string) shell_exec('python3 ' . escapeshellarg(dirname(__DIR__, 3) . "/tools/$tool") . ' --check 2>&1 | grep -v "up to date"')), $what);
}

finish();

/** Maya's state as the sync gives it, at the moved clock. */
function State_of_maya(SnowDay\Core\App $app, School $s): array
{
    $id = (int) $s->user('maya')['id'];
    return SnowDay\Sync\State::of($app, SnowDay\Sync\Who::of($app, $id), Clock::ms());
}

<?php
/* Two thousand random stretches of play, each delivered the way a bad network would: cut in pieces, pieces out of order,
   pieces twice, two devices mixed. Beside the server runs a small model of the rules, written here from INTERFACE.md.
   After every stretch: each event got the verdict the model gave it, the wallet equals the model, and the ledger adds up
   to the wallet. At the end the daily totals are counted again from the raw rows and must be the same.
   The first half runs with unlikely coin events reported (the pilot), the second half with them refused. */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

use SnowDay\Sync\Clock;

const STRETCHES = 2000;

$s = new School(1);
$s->flag('answers_upload', 'on');
sync_forget_limits($s);
$zone = (require $s->config)['default_tz'];
mt_srand($seed = (int) (getenv('SYNC_SEED') ?: random_int(1, 999999)));
echo "- seed $seed (SYNC_SEED=$seed runs the same stretches again)\n";

$teacher = $s->person('mt', 'teacher');
$class = $teacher->call('POST', '/teacher/classes', ['name' => 'Model Room', 'grade' => 3])['json'];
$catalog = json_decode((string) file_get_contents(dirname(__DIR__, 2) . '/catalog.json'), true);
$items = [];
foreach ($catalog['items'] as $it) {
    foreach ([$it['id'], ...($it['aliases'] ?? [])] as $id) {
        $items[$id] = $it;
    }
}
$buyable = array_values(array_filter(array_keys($items), fn ($id) => $items[$id]['get'] === 'buy' && $items[$id]['price'] <= 120));
$prize = 'hat:aurora_crown';
$found = json_decode((string) file_get_contents(dirname(__DIR__, 2) . '/once.json'), true);
$once = array_map(fn ($f) => $f + ['scope' => 'day'], $found['day']) + array_map(fn ($f) => $f + ['scope' => 'ever'], $found['ever']);
$keys = ['flake1', 'flake2', 'flake3', 'flake1', 'flake2', 'ach:first_coin', 'ach:ans_10', 'reward:starter', 'reward:games', 'flake:9'];
$pairs = array_slice(array_map(fn ($r) => [$r['skill_id'], $r['question_grade']], $catalog['skill_standards']), 0, 12);

/** The model of one child: what INTERFACE.md says the server holds after each event. */
final class Model
{
    public int $balance = 0;
    public array $owned = [], $seen = [], $claims = [], $sids = [], $minute = [], $day = [], $arrived = [], $santa = [], $santaArrived = [];
    public int $answers = 0, $plays = 0;
    public int $waits = 0;          // coin events of the batch in hand that must wait; the test sets it to 0 before each batch

    public function __construct(private readonly array $items, private readonly array $once, private readonly string $zone, private readonly string $born)
    {
    }

    /** Paid visits that may still arrive: four for each of the last 14 days this account was there. */
    private function santaDue(string $today): int
    {
        $n = 0;
        for ($i = 0; $i < 14; $i++) {
            $day = (new DateTimeImmutable($today))->modify("-$i days")->format('Y-m-d');
            $n += ($day >= $this->born ? 4 : 0) - ($this->santaArrived[$day] ?? 0);
        }
        return $n;
    }

    private function dayOf(int $ms): string
    {
        return (new DateTimeImmutable('@' . intdiv($ms, 1000)))->setTimezone(new DateTimeZone($this->zone))->format('Y-m-d');
    }

    /**
     * @param ?int $soon the newest time among the events of this batch that lie ahead of now
     * @return string the verdict: "ok", "ok+flag,flag", "refused:code", "refused:code+flag,flag", "held:code+flag" or "dup"
     */
    public function take(array $e, int $now, bool $enforce, ?int $soon = null): string
    {
        $d = $e['d'];
        // Not on the server's lists: refused before anything is looked up or kept, every time it is sent.
        if ($e['type'] === 'purchase' && !isset($this->items[$d['item']])) {
            return 'refused:unknown_item';
        }
        if ($e['type'] === 'collect' && !isset($this->once[$d['key']])) {
            return 'refused:unknown_key';
        }
        if (isset($this->seen[$e['id']])) {
            return 'dup';
        }
        $at = $e['t'];              // these devices' clocks are right: client_time is the server's now
        $flags = [];
        if ($at > $now + 120000) {
            // A guess: the newest of them happened now, the others as long before it as the device says.
            [$at, $flags] = [$now - max(0, ($soon ?? $at) - $at), ['future']];
        } elseif ($at < $now - 7 * 86400000) {
            $flags = ['late'];
        }
        $day = $this->dayOf($at);
        $today = $this->dayOf($now);
        $minute = intdiv($at, 60000);
        $coins = 0;
        $earns = function (int $n, int $most) use (&$flags, &$coins, $minute, $day, $today): void {
            $coins = $n;
            $n <= $most || $flags[] = 'over_event_max';
            ($this->minute[$minute] ?? 0) + $n <= 200 || $flags[] = 'over_minute';
            ($this->day[$day] ?? 0) + $n <= 1000 || $flags[] = 'over_day';
            ($this->arrived[$today] ?? 0) + $n <= 1000 || $flags[] = 'over_today';
        };
        $then = fn () => null;
        // Refused only with ledger_enforce on, and never for a note about the time. Too much arriving in one day waits for the next.
        $verdict = function () use (&$flags, $enforce, $e): ?string {
            $unlikely = array_values(array_diff($flags, ['late', 'future']));
            if (!$unlikely || !$enforce) {
                return null;
            }
            $wrong = array_values(array_diff($unlikely, ['over_today']));
            // Its time is a guess and only a rate is wrong: it waits. So does a purchase whose coins wait.
            $code = match (true) {
                !$wrong => 'held:day_full',
                in_array('future', $flags, true) && !array_diff($wrong, ['over_minute', 'over_day']) => 'held:clock_wait',
                $e['type'] === 'purchase' && $wrong === ['cannot_afford'] && ($this->waits > 0 || ($this->arrived[$this->dayOf($now)] ?? 0) >= 1000) => 'held:coins_held',
                default => "refused:$wrong[0]",
            };
            return $code . '+' . implode(',', $flags);
        };
        switch ($e['type']) {
            case 'answer':
                $this->seen[$e['id']] = true;
                $this->answers++;
                return 'ok';
            case 'session':
                $this->seen[$e['id']] = true;
                return 'ok';
            case 'game_end':
                $this->seen[$e['id']] = true;
                if (isset($this->sids[$d['sid']])) {
                    return 'refused:session_seen';
                }
                $this->sids[$d['sid']] = true;
                $this->plays++;
                return 'ok';
            case 'coins':
                // sled pays 2 for an answer on the easiest hill and may pay twice that; a bonus 150; town 25
                $most = match (true) { $d['reason'] === 'bonus' => 150, $d['place'] === 'town' => 25, $d['place'] === 'sled' => 4, default => null };
                $most !== null || $flags[] = 'unknown_place';
                $earns($d['amount'], $most ?? PHP_INT_MAX);
                break;
            case 'collect':
                $find = $this->once[$d['key']] + ['coins' => 0, 'item' => null];
                $key = ($find['scope'] === 'ever' ? 'ever' : $day) . ":{$d['key']}";
                isset($this->claims[$key]) && $flags[] = 'once_taken';
                isset($d['item']) && ($this->items[$d['item']]['id'] ?? $d['item']) !== $find['item'] && $flags[] = 'not_a_prize';
                ($d['coins'] ?? 0) > 0 && $earns($d['coins'], $find['coins']);
                $then = function () use ($key, $find): void {
                    $this->claims[$key] = true;
                    $find['item'] === null || $this->owned[$find['item']] = true;
                };
                break;
            case 'santa':
                $bonus = ($d['part'] ?? 'catch') === 'bonus';
                $key = "santa:{$d['flyby']}" . ($bonus ? ':q' : '');
                $first = !isset($this->claims[$key]);
                $first || $flags[] = 'once_taken';
                $ofDay = array_values(array_filter($this->santa[$day] ?? [], fn ($c) => $c[0] === $bonus));
                if ($first && count($ofDay) >= 12) {
                    $this->seen[$e['id']] = true;
                    return 'refused:claim_limit';
                }
                // The bonus needs the present of the same visit, and pays only when that present paid.
                $catch = $this->claims["santa:{$d['flyby']}"] ?? null;
                $bonus && $catch === null && $flags[] = 'no_catch';
                $bonus && $catch === 0 && $d['coins'] > 0 && $flags[] = 'unpaid_visit';
                $paid = !$bonus && $d['coins'] > 0;
                if ($paid) {
                    $before = array_filter($ofDay, fn ($c) => $c[1]);
                    (count($before) >= 4 || $this->santaDue($today) <= 0) && $flags[] = 'santa_limit';
                    // Any three paid presents, this one among them, within six minutes (D100: one at the door and one on the ground are fine).
                    $t = array_column($before, 2);
                    foreach ($t as $i => $a) {
                        foreach (array_slice($t, $i + 1) as $b) {
                            if (max($a, $b, $at) - min($a, $b, $at) < 360000) {
                                $flags[] = 'santa_soon';
                                break 2;
                            }
                        }
                    }
                }
                $d['coins'] > 0 && $earns($d['coins'], $bonus ? 20 : 5);
                $then = function () use ($key, $first, $bonus, $paid, $d, $day, $today, $at): void {
                    $first && $this->claims[$key] = $d['coins'];
                    $paid && $this->santaArrived[$today] = ($this->santaArrived[$today] ?? 0) + 1;
                    $first && $this->santa[$day][] = [$bonus, $d['coins'] > 0, intdiv($at, 1000) * 1000];      // the database keeps whole seconds
                };
                break;
            case 'purchase':
                $it = $this->items[$d['item']];
                $id = $it['id'];
                if (isset($this->owned[$id])) {
                    $this->seen[$e['id']] = true;
                    return 'refused:already_owned';
                }
                $it['get'] === 'buy' || $flags[] = 'not_for_sale';
                $it['price'] === $d['price'] || $flags[] = 'wrong_price';
                ($it['needs'] ?? null) === null || isset($this->owned[$it['needs']]) || $flags[] = 'locked_item';
                $d['price'] <= $this->balance || $flags[] = 'cannot_afford';
                if (($no = $verdict()) !== null) {
                    str_starts_with($no, 'held') || $this->seen[$e['id']] = true;
                    return $no;
                }
                $this->seen[$e['id']] = true;
                $this->balance -= min($d['price'], $this->balance);
                $this->owned[$id] = true;
                return 'ok' . ($flags ? '+' . implode(',', $flags) : '');
        }
        if (($no = $verdict()) !== null) {
            str_starts_with($no, 'held') ? $this->waits++ : $this->seen[$e['id']] = true;       // an event that waits is not kept: it comes again
            return $no;
        }
        $this->seen[$e['id']] = true;
        $this->balance += $coins;
        $this->minute[$minute] = ($this->minute[$minute] ?? 0) + $coins;
        $this->day[$day] = ($this->day[$day] ?? 0) + $coins;
        $this->arrived[$today] = ($this->arrived[$today] ?? 0) + $coins;
        $then();
        return 'ok' . ($flags ? '+' . implode(',', $flags) : '');
    }
}

// Twelve children: six in a class, six with none. Each has two devices.
$kids = [];
foreach (range(1, 12) as $n) {
    $b = $s->person("m$n");
    $n <= 6 && $b->call('POST', '/me/class/join', ['code' => $class['code']]);
    $u = $s->user("m$n");
    $kids[] = ['id' => (int) $u['id'], 'account' => $u['public_id'], 'model' => new Model($items, $once, $zone, (new DateTimeImmutable($u['created_at'] . ' UTC'))->setTimezone(new DateTimeZone($zone))->format('Y-m-d')), 'devices' => [], 'flyby' => 0];
}

Clock::$fixedMs = (int) floor(microtime(true) * 1000);
$wrong = $met = [];
$sent = $batches = 0;
$start = microtime(true);
foreach ([false, true] as $enforce) {
    $wrong = [];
    $s->flag('ledger_enforce', $enforce ? 'on' : 'off');
    $app = sync_app($s);
    foreach ($kids as &$k) {
        $k['devices'] = [new Device($app, $k['id'], $k['account']), new Device($app, $k['id'], $k['account'])];
    }
    unset($k);
    for ($n = 0; $n < STRETCHES / 2; $n++) {
        Clock::$fixedMs += mt_rand(1, 600) * 1000;
        $now = Clock::$fixedMs;
        $k = &$kids[$n % count($kids)];
        $events = [];
        for ($i = mt_rand(3, 22); $i > 0; $i--) {
            $dev = $k['devices'][mt_rand(0, 1)];
            $roll = mt_rand(1, 100);
            $t = match (true) { $roll === 1 => $now - 8 * 86400000, $roll === 2 => $now + 600000, default => $now - mt_rand(0, 7200) * 1000 };
            $pick = mt_rand(1, 100);
            $e = match (true) {
                $pick <= 30 => $dev->ev('coins', mt_rand(1, 40) === 1 ? ['amount' => 450, 'reason' => 'answer', 'place' => 'sled']
                    : (mt_rand(1, 30) === 1 ? ['amount' => 3, 'reason' => 'play', 'place' => 'nowhere']
                    : ['amount' => mt_rand(1, 4), 'reason' => 'answer', 'place' => 'sled']), $t),
                $pick <= 34 => $dev->ev('coins', ['amount' => mt_rand(20, 170), 'reason' => 'bonus', 'place' => 'town'], $t),
                $pick <= 62 => $dev->answer(['skill' => skill_token(...$pairs[mt_rand(0, 11)]), 'ok' => (bool) mt_rand(0, 1), 'tries' => mt_rand(1, 3), 'rushed' => mt_rand(1, 8) === 1,
                    'ms' => mt_rand(0, 4) ? mt_rand(300, 20000) : null, 'hints' => mt_rand(0, 5) ? 0 : mt_rand(1, 3), 'wb' => (bool) mt_rand(0, 1),
                    'game' => ['sled', 'cocoa', 'bakery'][mt_rand(0, 2)], 'ctx' => ['card', 'inworld', 'santa', 'refresher', 'placement'][mt_rand(0, 4)],
                    'no_answer' => mt_rand(1, 15) === 1] + (mt_rand(0, 1) ? ['final_ok' => (bool) mt_rand(0, 1)] : []), $t),
                $pick <= 72 => $dev->ev('purchase', mt_rand(1, 6) === 1 ? ['item' => ['hat:nothing', $prize, 'ride:skis', 'emote:frostcomet'][mt_rand(0, 3)], 'price' => mt_rand(0, 80)]
                    : ['item' => $id = $buyable[mt_rand(0, count($buyable) - 1)], 'price' => mt_rand(1, 8) === 1 ? 0 : $items[$id]['price']], $t),
                $pick <= 80 => $dev->ev('collect', ['key' => $keys[mt_rand(0, 9)], 'scope' => mt_rand(0, 3) ? 'day' : 'ever', 'coins' => [0, 0, 1, 1, 30][mt_rand(0, 4)]]
                    + (mt_rand(1, 4) === 1 ? ['item' => [$prize, 'ride:skates', 'hat:nothing'][mt_rand(0, 2)]] : []), $t),
                $pick <= 90 => $dev->ev('santa', ['flyby' => 'f' . ($k['flyby'] += mt_rand(0, 1)), 'present' => mt_rand(0, 2), 'part' => mt_rand(0, 2) ? 'catch' : 'bonus',
                    'coins' => [5, 5, 5, 0, 20][mt_rand(0, 4)]], $t),
                $pick <= 95 => $dev->ev('game_end', ['sid' => mt_rand(1, 10) === 1 && $k['model']->sids ? array_rand($k['model']->sids) : uuid7($t), 'game' => 'sled',
                    'secs' => mt_rand(20, 300), 'score' => mt_rand(0, 50), 'right' => 3, 'total' => 5, 'coins' => 9, 'quit' => mt_rand(1, 5) === 1], $t),
                default => $dev->ev('session', ['kind' => ['start', 'beat', 'end'][mt_rand(0, 2)], 'place' => 'town', 'secs' => mt_rand(0, 60)], $t),
            };
            $events[] = $e;
        }
        // Three fresh visits within a minute, for each child once in each half: chance alone brings that up too seldom to count on.
        for ($i = 0; $n < count($kids) && $i < 3; $i++) {
            $events[] = $k['devices'][0]->ev('santa', ['flyby' => 'f' . ++$k['flyby'], 'present' => $i, 'coins' => 5], $now - $i * 20000);
        }
        // The network: pieces, out of order, some twice.
        shuffle($events);
        $pieces = array_chunk($events, (int) ceil(count($events) / mt_rand(1, 3)));
        foreach ($pieces as $piece) {
            mt_rand(1, 5) === 1 && $pieces[] = $piece;
        }
        mt_rand(1, 6) === 1 && $pieces[] = array_slice($events, mt_rand(0, 3), mt_rand(1, count($events)));
        shuffle($pieces);
        foreach ($pieces as $piece) {
            $reply = $k['devices'][0]->send($piece);
            $batches++;
            $got = array_map(fn ($r) => $r['r'] === 'dup' ? 'dup' : $r['r'] . (isset($r['code']) ? ":{$r['code']}" : '') . (isset($r['flags']) ? '+' . implode(',', $r['flags']) : ''), $reply['results']);
            // The server takes a batch in the device's own order: time, then its counter, then place in the batch.
            $order = array_keys($piece);
            usort($order, fn ($a, $b) => [$piece[$a]['t'], $piece[$a]['seq'], $a] <=> [$piece[$b]['t'], $piece[$b]['seq'], $b]);
            $want = [];
            $k['model']->waits = 0;
            $ahead = array_filter(array_column($piece, 't'), fn ($t) => $t > $now + 120000);
            foreach ($order as $i) {
                $want[$i] = $k['model']->take($piece[$i], $now, $enforce, $ahead ? max($ahead) : null);
            }
            ksort($want);
            foreach ($got as $verdict) {
                foreach (preg_split('/[+,]/', $verdict) as $word) {
                    $met[$word] = ($met[$word] ?? 0) + 1;
                }
            }
            if ($want !== $got && count($wrong) < 5) {
                $wrong[] = ['stretch' => $n, 'enforce' => $enforce, 'want' => array_diff_assoc($want, $got), 'got' => array_diff_assoc($got, $want)];
            }
            $reply['wallet']['balance'] === $k['model']->balance || count($wrong) >= 5 || $wrong[] = ['stretch' => $n, 'reply balance' => $reply['wallet']['balance'], 'model' => $k['model']->balance];
            $sent += count($piece);
        }
        $m = $k['model'];
        $have = array_map('intval', array_values($s->row("SELECT (SELECT balance FROM wallets WHERE user_id = {$k['id']}) AS a,
            (SELECT COALESCE(SUM(amount), 0) FROM wallet_ledger WHERE user_id = {$k['id']}) AS b, (SELECT COUNT(*) FROM answer_events WHERE user_id = {$k['id']}) AS c,
            (SELECT COUNT(*) FROM game_sessions WHERE user_id = {$k['id']}) AS d, (SELECT COALESCE(SUM(plays), 0) FROM game_stats WHERE user_id = {$k['id']}) AS e")));
        if ($have !== [$m->balance, $m->balance, $m->answers, $m->plays, $m->plays] && count($wrong) < 5) {
            $wrong[] = ['stretch' => $n, 'enforce' => $enforce, 'tables' => $have, 'model' => [$m->balance, $m->balance, $m->answers, $m->plays, $m->plays]];
        }
        unset($k);
    }
    same([], $wrong, STRETCHES / 2 . ' stretches with unlikely coin events ' . ($enforce ? 'refused' : 'reported') . ': every verdict, the wallet, the ledger, the answers and the games as the model has them');
}
printf("      %d events in %d batches, %.0f s\n", $sent, $batches, microtime(true) - $start);
$rules = ['ok', 'dup', 'refused:unknown_item', 'refused:unknown_key', 'refused:already_owned', 'refused:session_seen', 'refused:claim_limit', 'held:day_full',
    'unpaid_visit', 'refused:unpaid_visit', 'late', 'future', 'unknown_place',
    'over_event_max', 'over_minute', 'over_day', 'over_today', 'once_taken', 'no_catch', 'santa_limit', 'santa_soon', 'not_a_prize', 'not_for_sale', 'wrong_price', 'locked_item', 'cannot_afford',
    'refused:over_event_max', 'refused:santa_limit', 'refused:once_taken', 'refused:wrong_price'];
same([], array_values(array_filter($rules, fn ($r) => ($met[$r] ?? 0) < 3)), count($rules) . ' kinds of verdicts and flags of the rules each came up at least three times in those stretches');

echo "- the tables against the model, child by child\n";
$off = [];
foreach ($kids as $k) {
    $m = $k['model'];
    $owned = array_column($s->admin->query("SELECT item_id FROM inventory WHERE user_id = {$k['id']} ORDER BY item_id")->fetchAll(), 'item_id');
    $want = array_map('strval', array_keys($m->owned));
    sort($want);
    $t = sync_totals($s, $k['id']);
    $ok = $owned === $want && $t['claims'] === count($m->claims) && $t['events'] === count($m->seen) && $t['balance'] === $m->balance && $t['ledger'] === $m->balance;
    $ok || $off[] = [$k['id'], $owned, $want, $t, count($m->claims), count($m->seen)];
}
same([], $off, 'items owned, once-only claims, events seen, wallet and ledger sum');
same([], $s->admin->query('SELECT w.user_id FROM wallets w JOIN users u ON u.id = w.user_id WHERE u.google_sub LIKE \'seed-tc-m%\'
    AND w.balance <> (SELECT COALESCE(SUM(amount), 0) FROM wallet_ledger l WHERE l.user_id = w.user_id)')->fetchAll(), 'coin_balance_check: no wallet differs from its ledger');
same([], $s->admin->query('SELECT l.id FROM wallet_ledger l JOIN users u ON u.id = l.user_id WHERE u.google_sub LIKE \'seed-tc-m%\' AND l.balance_after <>
    (SELECT SUM(x.amount) FROM wallet_ledger x WHERE x.user_id = l.user_id AND x.id <= l.id) LIMIT 5')->fetchAll(), 'every ledger row carries the balance after it');

echo "- the totals against a recount of the raw rows\n";
$ids = implode(',', array_column($kids, 'id'));
$rows = fn (string $sql) => $s->admin->query($sql)->fetchAll(PDO::FETCH_NUM);
$counted = "no_answer = 0 AND ctx NOT IN ('lesson', 'placement') AND (flags & 1) = 0";
// The words of rollup_build_class_day (queries.txt), for these children.
$recount = $rows("SELECT user_id, local_day, class_id, skill_key, question_grade, SUM(1 - rushed), SUM((1 - rushed) * correct_first),
    SUM((1 - rushed) * COALESCE(final_correct, correct_first)), SUM(rushed), SUM((1 - rushed) * attempts), SUM((1 - rushed) * COALESCE(response_ms, 0)),
    SUM(CASE WHEN rushed = 0 AND response_ms IS NOT NULL THEN 1 ELSE 0 END), SUM((1 - rushed) * hints_used), SUM(CASE WHEN rushed = 0 AND hints_used > 0 THEN 1 ELSE 0 END),
    SUM((1 - rushed) * whiteboard) FROM answer_events WHERE user_id IN ($ids) AND $counted GROUP BY user_id, local_day, class_id, skill_key, question_grade ORDER BY 1, 2, 3, 4, 5");
$kept = $rows("SELECT user_id, local_day, class_id, skill_key, question_grade, total, right_first, got_there, rapid_count, attempts_sum, ms_sum, ms_count, hints_sum, help_count, wb_count
    FROM daily_skill_stats WHERE user_id IN ($ids) ORDER BY 1, 2, 3, 4, 5");
$plain = fn (array $r) => array_map(fn ($row) => implode('|', array_map(fn ($v) => is_numeric($v) ? (string) (int) $v : (string) $v, $row)), $r);
ok(count($kept) > 200 && $plain($recount) === $plain($kept), count($kept) . ' rows by child, day, skill and question grade equal the recount', [count($recount), count($kept)]);

$recount = $rows("SELECT a.user_id, a.local_day, a.class_id, SUM(1 - a.rushed), SUM((1 - a.rushed) * a.correct_first), SUM(CASE WHEN a.subject = 'math' THEN 1 - a.rushed ELSE 0 END),
    SUM(CASE WHEN a.subject = 'math' THEN (1 - a.rushed) * a.correct_first ELSE 0 END), SUM(CASE WHEN a.subject = 'ela' THEN 1 - a.rushed ELSE 0 END),
    SUM(CASE WHEN a.subject = 'ela' THEN (1 - a.rushed) * a.correct_first ELSE 0 END), SUM(a.rushed), SUM((1 - a.rushed) * FLOOR((COALESCE(a.response_ms, 0) + 500) / 1000))
    FROM answer_events a WHERE a.user_id IN ($ids) AND $counted GROUP BY a.user_id, a.local_day, a.class_id ORDER BY 1, 2, 3");
$kept = $rows("SELECT user_id, local_day, class_id, answers, right_first, math_total, math_right, ela_total, ela_right, rapid_count, question_secs FROM daily_student_stats
    WHERE user_id IN ($ids) AND (answers > 0 OR rapid_count > 0) ORDER BY 1, 2, 3");
ok(count($kept) > 20 && $plain($recount) === $plain($kept), count($kept) . ' rows by child and day equal the recount (answers, right, by subject, rushed, seconds on questions)', [count($recount), count($kept)]);

$recount = $rows("SELECT user_id, local_day, class_id, game_id, SUM(1 - rushed), SUM((1 - rushed) * correct_first) FROM answer_events
    WHERE user_id IN ($ids) AND $counted GROUP BY user_id, local_day, class_id, game_id HAVING SUM(1 - rushed) > 0 ORDER BY 1, 2, 3, 4");
$kept = $rows("SELECT user_id, local_day, class_id, game_id, answers, right_first FROM daily_game_stats WHERE user_id IN ($ids) AND answers > 0 ORDER BY 1, 2, 3, 4");
ok(count($kept) > 20 && $plain($recount) === $plain($kept), count($kept) . ' rows by child, day and game equal the recount of answers');
$recount = $rows("SELECT user_id, local_day, class_id, game_id, COUNT(*), SUM(quit), SUM(duration_s) FROM game_sessions WHERE user_id IN ($ids) GROUP BY user_id, local_day, class_id, game_id ORDER BY 1, 2, 3, 4");
$kept = $rows("SELECT user_id, local_day, class_id, game_id, plays, quits, secs FROM daily_game_stats WHERE user_id IN ($ids) AND plays > 0 ORDER BY 1, 2, 3, 4");
ok(count($kept) > 20 && $plain($recount) === $plain($kept), 'and of the games played: plays, quits, seconds');
$recount = $rows("SELECT user_id, game_id, COUNT(*), GREATEST(MAX(COALESCE(score, 0)), 0), SUM(duration_s) FROM game_sessions WHERE user_id IN ($ids) GROUP BY user_id, game_id ORDER BY 1, 2");
$kept = $rows("SELECT user_id, game_id, plays, best_score, total_secs FROM game_stats WHERE user_id IN ($ids) ORDER BY 1, 2");
same($plain($recount), $plain($kept), 'plays, best score and time of each game (game_stats)');

// Coins by school day: the ledger has no day of its own, so each row's time is turned into the child's day here.
$perDay = [];
foreach ($rows("SELECT l.user_id, l.occurred_at, l.amount, l.kind, COALESCE(c.tz, '') FROM wallet_ledger l LEFT JOIN enrollments e ON e.live_user = l.user_id
    LEFT JOIN classes c ON c.id = e.class_id WHERE l.user_id IN ($ids)") as [$u, $at, $amount, $kind, $tz]) {
    $day = (new DateTimeImmutable("$at UTC"))->setTimezone(new DateTimeZone($tz ?: $zone))->format('Y-m-d');
    $perDay["$u|$day"] ??= [0, 0];
    $perDay["$u|$day"][$kind === 'earn' ? 0 : 1] += abs((int) $amount);
}
$differ = [];
foreach ($rows("SELECT user_id, local_day, SUM(coins_earned), SUM(coins_spent) FROM daily_student_stats WHERE user_id IN ($ids) GROUP BY user_id, local_day") as [$u, $day, $earned, $spent]) {
    $want = $perDay["$u|$day"] ?? [0, 0];
    // A small counter stops at 65535 and says so by standing there.
    [min($want[0], 65535), min($want[1], 65535)] === [(int) $earned, (int) $spent] || $differ[] = [$u, $day, $want, $earned, $spent];
    unset($perDay["$u|$day"]);
}
same([[], []], [$differ, array_filter($perDay, fn ($p) => $p !== [0, 0])], 'coins earned and spent on each school day equal the ledger (the day is the class\'s, or the site\'s for a child without one)');

$recount = $rows("SELECT user_id, skill_key, question_grade, SUM(1 - rushed), SUM((1 - rushed) * correct_first) FROM answer_events WHERE user_id IN ($ids) AND $counted
    GROUP BY user_id, skill_key, question_grade HAVING SUM(1 - rushed) > 0 ORDER BY 1, 2, 3");
$kept = $rows("SELECT user_id, skill_key, question_grade, counted_total, right_total FROM skill_state WHERE user_id IN ($ids) ORDER BY 1, 2, 3");
ok(count($kept) > 50 && $plain($recount) === $plain($kept), count($kept) . ' mastery rows count the same answers (skill_state)');
same([], $rows("SELECT user_id FROM skill_state WHERE user_id IN ($ids) AND (total_total <> counted_total OR ew_total < 1000 OR ew_right > ew_total OR band = 'none') LIMIT 3"), 'and each has a score and a band');
same(count($kids), (int) $rows("SELECT COUNT(DISTINCT user_id) FROM answer_details d JOIN answer_events a ON a.id = d.answer_id WHERE a.user_id IN ($ids)")[0][0],
    'every child has question texts beside the answers');
same(0, (int) $rows("SELECT COUNT(*) FROM answer_events a LEFT JOIN answer_details d ON d.answer_id = a.id WHERE a.user_id IN ($ids) AND d.answer_id IS NULL")[0][0], 'and no answer is without its text');

finish();

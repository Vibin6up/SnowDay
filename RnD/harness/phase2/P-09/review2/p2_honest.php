<?php
/* P-09 second review: honest children. A wrong clock, a clock mended between playing and sending, a week offline,
   midnight, daylight-saving, zones east and west. Run: SNOWDAY_DEV_NAME=<instance> SD_CLONE=<checkout> php p2_honest.php */
declare(strict_types=1);
require getenv('SD_CLONE') . '/server/tests/sync/helpers.php';
use SnowDay\Core\ApiError;
use SnowDay\Sync\{Apply, Clock, Rules};

$s = new School(1);
$s->flag('answers_upload', 'on');
$app = sync_app($s);
sync_forget_limits($s); sync_new_day($s);
$t1 = $s->person('rrt2', 'teacher');
$rooms = [];
$mk = function (string $name, string $zone = 'America/Indiana/Indianapolis') use ($s, &$app, &$rooms, $t1): Device {
    if (!isset($rooms[$zone])) {
        $rooms[$zone] = $t1->call('POST', '/teacher/classes', ['name' => 'Room ' . count($rooms), 'grade' => 3])['json'];
        $s->run('UPDATE classes SET tz = ? WHERE public_id = ?', [$zone, $rooms[$zone]['id']]);
    }
    $b = $s->person($name); $b->call('POST', '/me/class/join', ['code' => $rooms[$zone]['code']]);
    $u = $s->user($name); return new Device($app, (int) $u['id'], $u['public_id']);
};
$bal = fn (Device $d) => (int) $s->row('SELECT balance AS x FROM wallets WHERE user_id = ?', [$d->userId])['x'];
$enforce = function (bool $on) use ($s, &$app): void { $s->flag('ledger_enforce', $on ? 'on' : 'off'); $app = sync_app($s); };
$reply = null;
$sendAt = function (Device $d, array $events, int $clientTime, array $more = []) use (&$app, &$reply) {
    $d->app = $app;
    try { $reply = $d->send($events, $more + ['client_time' => $clientTime]); return Device::said($reply); } catch (ApiError $e) { return [$e->errorCode]; }
};
$tally = fn (array $said) => array_count_values($said);
$at = fn (string $when, string $zone = 'America/Indiana/Indianapolis') => (new DateTimeImmutable($when, new DateTimeZone($zone)))->getTimestamp() * 1000;
$D = 86400_000; $M = 60_000;
$days = fn (Device $d) => json_encode(array_column($s->admin->query("SELECT local_day, coins_earned, answers FROM daily_student_stats WHERE user_id = {$d->userId} ORDER BY local_day")->fetchAll(PDO::FETCH_ASSOC), null, 'local_day'));
/** One honest session of $minutes minutes starting at device time $t0: per minute 2 answers with 3 coins each, a beat each 30 s, a game end every 5 minutes with a finish bonus. */
$session = function (Device $d, int $t0, int $minutes) {
    $evs = [];
    for ($m = 0; $m < $minutes; $m++) {
        $t = $t0 + $m * 60_000;
        for ($k = 0; $k < 2; $k++) {
            $evs[] = $d->answer([], $t + $k * 20_000);
            $evs[] = $d->ev('coins', ['amount' => 3, 'reason' => 'answer', 'place' => 'sled'], $t + $k * 20_000 + 50);
            $evs[] = $d->ev('session', ['kind' => 'beat', 'place' => 'game', 'game' => 'sled', 'secs' => 30], $t + $k * 30_000 + 100);
        }
        if ($m % 5 === 4) {
            $evs[] = $d->ev('game_end', ['sid' => uuid7($t), 'game' => 'snowman', 'secs' => 280, 'score' => 40, 'right' => 9, 'total' => 10, 'coins' => 30], $t + 50_000);
            $evs[] = $d->ev('coins', ['amount' => 8, 'reason' => 'finish', 'place' => 'snowman'], $t + 50_100);
        }
    }
    return $evs;
};
$deliver = function (Device $d, array $queue, int $clientNow) use ($sendAt, &$reply) {       // the device's loop: batches of 200, keep what is held
    $kept = []; $all = [];
    foreach (array_chunk($queue, 200) as $batch) {
        $said = $sendAt($d, $batch, $clientNow);
        foreach ($said as $i => $r) { $key = preg_replace('/\+.*/', '', $r); $all[$key] = ($all[$key] ?? 0) + 1; if (str_starts_with($r, 'held')) { $kept[] = $batch[$i]; } }
        foreach ($said as $r) { if (str_contains($r, '+')) { $all['flag:' . explode('+', $r)[1]] = ($all['flag:' . explode('+', $r)[1]] ?? 0) + 1; } }
    }
    return [$kept, $all];
};

foreach ([false, true] as $on) {
    $enforce($on); $mode = $on ? 'ENFORCE' : 'shadow';
    echo "\n######## $mode\n";
    $now = $at('2027-02-02 10:00'); Clock::$fixedMs = $now;
    echo "== B1. a Chromebook a year behind / a year ahead / at 1970+1 day, clock steady: 20 minutes of play, sent at once\n";
    foreach (['behind' => -365 * $D, 'ahead' => 365 * $D, 'epoch' => 86400_000 - $now] as $name => $skew) {
        $c = $mk("rrb1$name" . (int) $on);
        [$kept, $all] = $deliver($c, $session($c, $now + $skew - 25 * $M, 20), $now + $skew);
        echo "  $name: " . json_encode($all) . ' kept ' . count($kept) . ' balance ' . $bal($c) . ' (expect 152) days ' . $days($c) . "\n";
    }
    echo "== B2. the clock was a year behind while playing 40 minutes offline, then Wi-Fi came back and set it right before the sync\n";
    $c = $mk('rrb2' . (int) $on);
    $q = $session($c, $now - 365 * $D - 50 * $M, 40);
    [$kept, $all] = $deliver($c, $q, $now);
    echo '  ' . json_encode($all) . ' kept ' . count($kept) . ' balance ' . $bal($c) . ' (honest total 304) days ' . $days($c) . "\n";
    echo "== B2b. the clock was 3 hours AHEAD while playing 40 minutes, then set right (events look like the future)\n";
    $c = $mk('rrb2b' . (int) $on);
    [$kept, $all] = $deliver($c, $session($c, $now + 180 * $M - 50 * $M, 40), $now);
    echo '  ' . json_encode($all) . ' kept ' . count($kept) . ' balance ' . $bal($c) . ' (honest total 304) days ' . $days($c) . "\n";
    echo "== B3. a week offline, one hour a day, then one upload; the next two school days\n";
    $c = $mk('rrb3' . (int) $on);
    $q = [];
    for ($day = 7; $day >= 1; $day--) { $q = [...$q, ...$session($c, $now - $day * $D - 3 * 3600_000, 60)]; }
    $honest = 7 * (60 * 2 * 3 + 12 * 8);
    echo '  queue ' . count($q) . " events, honest coins $honest\n";
    for ($d = 0; $d < 4 && $q; $d++) {
        Clock::$fixedMs = $now + $d * $D; sync_forget_limits($s);
        [$q, $all] = $deliver($c, $q, $now + $d * $D);
        echo "  school day +$d: " . json_encode($all) . ' still on the device ' . count($q) . ' balance ' . $bal($c) . ' retry_after ' . json_encode(array_values(array_unique(array_column(array_filter($reply['results'], fn ($r) => $r['r'] === 'held'), 'retry_after')))) . "\n";
    }
    echo '  days ' . $days($c) . "\n";
    Clock::$fixedMs = $now;
    echo "== B4. a purchase made offline with coins earned offline (over a day's worth), one upload\n";
    $c = $mk('rrb4' . (int) $on);
    $q = [];
    for ($day = 3; $day >= 1; $day--) { $q = [...$q, ...$session($c, $now - $day * $D - 3 * 3600_000, 60)]; }
    $want = ['porch:icicles:rainbow' => 280, 'pet:yeti' => 150, 'porch:yard:inf_santa' => 130, 'porch:yard:inf_reindeer' => 120, 'porch:yard:inf_bear' => 115, 'ride:skates' => 30, 'ride:skis' => 80, 'ride:snowboard' => 160];
    $k = 0; foreach ($want as $item => $price) { $q[] = $c->ev('purchase', ['item' => $item, 'price' => $price], $now - 30 * $M + $k++ * 1000); }
    $buy = ['id' => implode(',', array_keys($want)), 'price' => array_sum($want)];
    [$kept, $all] = $deliver($c, $q, $now);
    $has = (int) $s->row('SELECT COUNT(*) AS x FROM inventory WHERE user_id = ?', [$c->userId])['x'];
    echo "  8 items for {$buy['price']} coins: " . json_encode($all) . ' kept ' . count($kept) . ' balance ' . $bal($c) . " items owned on the server: $has of 8\n";
}
$enforce(false);
echo "\n== B5. midnight, daylight-saving, zones (shadow)\n";
foreach ([['America/Indiana/Indianapolis', '2027-03-13 23:50'], ['America/Indiana/Indianapolis', '2027-03-14 01:50'], ['America/Indiana/Indianapolis', '2027-11-07 00:50'],
          ['America/Indiana/Indianapolis', '2027-11-07 01:30'], ['Pacific/Honolulu', '2027-02-02 23:50'], ['Asia/Tokyo', '2027-02-02 23:50'], ['Pacific/Kiritimati', '2027-02-02 23:50'], ['America/Los_Angeles', '2027-03-14 01:55']] as $i => [$zone, $start]) {
    $c = $mk("rrb5x$i", $zone);
    $t0 = $at($start, $zone);
    $end = $t0 + 25 * $M; Clock::$fixedMs = $end;
    $q = $session($c, $t0, 20);
    $q[] = $c->ev('collect', ['key' => 'flake1', 'coins' => 1], $t0 + 1 * $M);
    $q[] = $c->ev('collect', ['key' => 'flake1', 'coins' => 1], $t0 + 19 * $M);
    [$kept, $all] = $deliver($c, $q, $end);
    echo "  $zone from $start for 20 min: " . json_encode($all) . ' kept ' . count($kept) . ' days ' . $days($c) . ' once.day ' . $reply['once']['day'] . ' today ' . json_encode($reply['once']['today'])
        . ' untilNextDay ' . Clock::untilNextDay($end, $zone) . "s\n";
}
echo "done\n";

<?php
/* P-09 second review, clock attacks. Runs the sync in this process so the SERVER's clock can be moved (Sync\Clock::$fixedMs).
   Run: SNOWDAY_DEV_NAME=<instance> SD_CLONE=<checkout> php p1_clock.php
   Uses the test plumbing of the checkout (School, Device) for accounts only; every scenario below is the review's own. */
declare(strict_types=1);
require getenv('SD_CLONE') . '/server/tests/sync/helpers.php';
use SnowDay\Core\ApiError;
use SnowDay\Sync\{Apply, Clock, Rules};

$s = new School(1);
$s->flag('answers_upload', 'on');
$app = sync_app($s);
sync_forget_limits($s); sync_new_day($s);
$t1 = $s->person('rrt1', 'teacher');
$room = $t1->call('POST', '/teacher/classes', ['name' => 'Clock Room', 'grade' => 3])['json'];
$mk = function (string $name) use ($s, &$app, $room): Device {
    $b = $s->person($name); $b->call('POST', '/me/class/join', ['code' => $room['code']]);
    $u = $s->user($name); return new Device($app, (int) $u['id'], $u['public_id']);
};
$bal = fn (Device $d) => (int) $s->row('SELECT balance AS x FROM wallets WHERE user_id = ?', [$d->userId])['x'];
$enforce = function (bool $on) use ($s, &$app): void { $s->flag('ledger_enforce', $on ? 'on' : 'off'); $app = sync_app($s); };
$sendAt = function (Device $d, array $events, int $clientTime, array $more = []) use (&$app) {
    $d->app = $app;
    try { return Device::said($d->send($events, $more + ['client_time' => $clientTime])); } catch (ApiError $e) { return $e->errorCode; }
};
$tally = fn (array $said) => array_count_values(is_array($said) ? $said : [$said]);
$coin = fn (Device $d, int $amount, int $t, string $reason = 'bonus', string $place = 'town') => $d->ev('coins', ['amount' => $amount, 'reason' => $reason, 'place' => $place], $t);
const ZONE = 'America/Indiana/Indianapolis';
$s->run('UPDATE classes SET tz = ? WHERE public_id = ?', [ZONE, $room['id']]);
$at = fn (string $when, string $zone = ZONE) => (new DateTimeImmutable($when, new DateTimeZone($zone)))->getTimestamp() * 1000;
$D = 86400_000; $M = 60_000;

echo "== A1. enforce ON: one real day, events named on many days (back-dating): how many coins get in?\n";
$enforce(true);
$now = $at('2027-01-12 12:00'); Clock::$fixedMs = $now;
$c = $mk('rra1');
$total = 0;
for ($back = 0; $back < 12; $back++) {                    // 12 named days x 1000 coins, 7 events of 143 (under bonus max 150), minutes apart
    $evs = [];
    for ($k = 0; $k < 7; $k++) { $evs[] = $coin($c, 142, $now - $back * $D - $k * 5 * $M); }
    $r = $sendAt($c, $evs, $now); echo "  named day -$back: " . json_encode($tally($r)) . "\n";
}
echo "  balance after one real day of back-dating: " . $bal($c) . " (ceiling 1000)\n";
echo "== A2. forward-dating: t ahead of client_time (tomorrow, next week)\n";
$r = $sendAt($c, [$coin($c, 100, $now + $D), $coin($c, 100, $now + 7 * $D)], $now); echo "  " . json_encode($r) . " balance " . $bal($c) . "\n";
echo "== A3. client_time tricks: client_time far in the past/future with t to match (named day = any), huge and tiny values\n";
$c2 = $mk('rra3');
foreach (['ct=1,t=1' => [1, 1], 'ct=maxint,t=9e15' => [PHP_INT_MAX, 9_000_000_000_000_000], 'ct=maxint,t=1' => [PHP_INT_MAX, 1], 'ct=1,t=9e15' => [1, 9_000_000_000_000_000],
          'ct=now+1y,t=now+1y-3d' => [$now + 365 * $D, $now + 362 * $D], 'ct=now-1y,t=now-1y-59d' => [$now - 365 * $D, $now - 424 * $D]] as $name => [$ct, $t]) {
    try { $r = $sendAt($c2, [$coin($c2, 10, $t)], $ct); } catch (\Throwable $e) { $r = 'THROWN ' . get_class($e) . ': ' . $e->getMessage(); }
    $row = $s->row('SELECT occurred_at, flags FROM wallet_ledger WHERE user_id = ? ORDER BY id DESC LIMIT 1', [$c2->userId]);
    echo "  $name: " . json_encode($r) . ' ledger ' . json_encode($row) . "\n";
}
echo "== A4. the arrival ceiling across the midnight of the class: 1000 at 23:58, 1000 at 00:01 (two arrival days in three minutes, by design?)\n";
$c3 = $mk('rra4');
$n1 = $at('2027-01-12 23:58'); Clock::$fixedMs = $n1;
$evs = []; for ($k = 0; $k < 7; $k++) { $evs[] = $coin($c3, 142, $n1 - $k * 5 * $M); }
echo '  23:58 ' . json_encode($tally($sendAt($c3, $evs, $n1)));
$n2 = $at('2027-01-13 00:01'); Clock::$fixedMs = $n2;
$evs = []; for ($k = 0; $k < 7; $k++) { $evs[] = $coin($c3, 142, $n2 - 3 * $D - $k * 5 * $M); }     // named three days back
echo ' 00:01 ' . json_encode($tally($sendAt($c3, $evs, $n2))) . ' balance ' . $bal($c3) . "\n";

echo "== A5. Santa, enforce ON: more than 4 paid in a real day? closer than 8 minutes?\n";
Clock::$fixedMs = $now = $at('2027-01-14 12:00');
$c4 = $mk('rra5');
$sa = fn (Device $d, string $fly, int $t, int $coins = 5, string $part = 'catch') => $d->ev('santa', ['flyby' => $fly, 'present' => 1, 'part' => $part, 'coins' => $coins], $t);
$evs = []; for ($k = 0; $k < 6; $k++) { $evs[] = $sa($c4, "a$k", $now - $k * 9 * $M); }
echo '  6 paid, 9 min apart by their own word, one batch: ' . json_encode($sendAt($c4, $evs, $now)) . "\n";
$evs = []; for ($k = 0; $k < 6; $k++) { $evs[] = $sa($c4, "b$k", $now - $D - $k * 9 * $M); }
echo '  6 more named yesterday: ' . json_encode($sendAt($c4, $evs, $now)) . "\n";
$evs = []; for ($k = 0; $k < 4; $k++) { $evs[] = $sa($c4, "c$k", $now - 2 * $D - $k * 9 * $M, 0); }
for ($k = 0; $k < 4; $k++) { $evs[] = $sa($c4, "c$k", $now - 2 * $D - $k * 9 * $M + 1000, 20, 'bonus'); }
for ($k = 0; $k < 4; $k++) { $evs[] = $sa($c4, "a$k", $now - $k * 9 * $M + 1000, 20, 'bonus'); }
echo '  ornaments (0 coins) then their bonus questions, and bonus of the paid ones: ' . json_encode($sendAt($c4, $evs, $now)) . "\n";
$evs = []; for ($k = 0; $k < 12; $k++) { $evs[] = $sa($c4, "d$k", $now - 3 * $D - $k * 9 * $M, 0); $evs[] = $sa($c4, "d$k", $now - 3 * $D - $k * 9 * $M + 1000, 20, 'bonus'); }
echo '  12 ornament fly-bys named 3 days back, each with a 20-coin bonus: ' . json_encode($tally($sendAt($c4, $evs, $now))) . "\n";
echo '  Santa coins that got in on this one real day: ' . $bal($c4) . " (D78 intends 4 x (5 + 20) = 100)\n";
$c5 = $mk('rra5b');
$r = $sendAt($c5, [$sa($c5, 'x1', $now - 20 * $M), $sa($c5, 'x2', $now - 10 * $M), $sa($c5, 'x3', $now - 1 * $M), $sa($c5, 'x4', $now)], $now);
echo '  4 paid sent in one second, times 10/9/1 minutes apart by their own word: ' . json_encode($r) . "\n";
$c6 = $mk('rra5c');
$n1 = $at('2027-01-14 23:59'); $n2 = $at('2027-01-15 00:01'); Clock::$fixedMs = $n2;
echo '  23:59 and 00:01 (two minutes apart, two named days): ' . json_encode($sendAt($c6, [$sa($c6, 'm1', $n1), $sa($c6, 'm2', $n2)], $n2)) . "\n";

echo "== A6. shadow mode (the pilot): the same back-dating is counted and flagged; what does the ledger hold?\n";
$enforce(false);
Clock::$fixedMs = $now = $at('2027-01-16 12:00');
$c7 = $mk('rra6');
$evs = []; for ($k = 0; $k < 14; $k++) { $evs[] = $coin($c7, 142, $now - intdiv($k, 7) * $D - $k * 5 * $M); }
echo '  ' . json_encode($tally($sendAt($c7, $evs, $now))) . ' balance ' . $bal($c7) . "\n";
echo "done\n";

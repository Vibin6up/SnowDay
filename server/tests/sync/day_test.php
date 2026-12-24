<?php
/* One school day for everybody (Core\SchoolDay): both clocks pinned half an hour on either side of the site's midnight and of UTC's, for a
   site west of UTC and one east of it, with a device whose clock is right, a day ahead and a day behind. Honest play is paid exactly the
   day's limit, nothing is flagged or refused, and the switch ledger_enforce is on. */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

use SnowDay\Core\SchoolDay;
use SnowDay\Sync\{Clock, SyncCall};

$s = new School(1);
$s->flag('ledger_enforce', 'on');
$t = $s->person('dt', 'teacher');
$class = $t->call('POST', '/teacher/classes', ['name' => 'Pine Room', 'grade' => 3])['json'];
// A config of this test's own beside the copy's, so nobody else's day moves.
$was = require $s->config;
$config = dirname($s->config) . '/day-test-' . getmypid() . '.php';
register_shutdown_function(fn () => @unlink($config));
$app_in = function (string $tz) use ($config, $was): SnowDay\Core\App {
    file_put_contents($config, '<?php return ' . var_export(['default_tz' => $tz] + $was, true) . ';');
    chmod($config, 0600);
    function_exists('opcache_invalidate') && opcache_invalidate($config, true);
    putenv("SNOWDAY_CONFIG=$config");
    return new SnowDay\Core\App(SnowDay\Core\PrivateConfig::load(dirname(__DIR__, 2), ''), new SnowDay\Core\Router([]), new SnowDay\Core\NoSessions());
};
$who = 0;
const MIN = 60000;
foreach (['America/Los_Angeles', 'Asia/Tokyo'] as $tz) {
    $app = $app_in($tz);
    same($tz, SchoolDay::zone($app->config), "== the site's zone is $tz");
    foreach (['local' => $tz, 'UTC' => 'UTC'] as $whose => $midnightOf) {
        // in the future, so that every account is older than the days it plays on
        $midnight = (new DateTimeImmutable('today +3 days', new DateTimeZone($midnightOf)))->getTimestamp() * 1000;
        foreach (['right' => 0, 'a day ahead' => 86400000, 'a day behind' => -86400000] as $clock => $wrong) {
            $name = 'd' . ++$who;
            $kid = $s->person($name);
            $who % 2 && $kid->call('POST', '/me/class/join', ['code' => $class['code']]);           // in a class or in none: the same day
            $u = $s->user($name);
            $d = new Device($app, (int) $u['id'], $u['public_id']);
            $day = fn (int $ms): string => Clock::day($ms, $tz);
            $n = [];
            // Two evenings of play: four paid visits and the three finds on each school day, sent every half hour.
            $play = function (int $from, int $to) use ($d, $day, $wrong, &$n, $app): array {
                $odd = [];
                $events = [];
                for ($at = $from; $at <= $to; $at += 5 * MIN) {
                    Clock::$fixedMs = $at;
                    $today = $day($at);
                    $k = $n[$today] = ($n[$today] ?? 0) + 1;
                    if ($k % 2 === 1 && $k < 8) {
                        $fly = 'd' . str_replace('-', '', $today) . '-' . ($k + 1) / 2;
                        $events[] = $d->ev('santa', ['flyby' => $fly, 'coins' => 5], $at - 4000 + $wrong);
                        $events[] = $d->ev('santa', ['flyby' => $fly, 'part' => 'bonus', 'coins' => 20], $at - 1000 + $wrong);
                    }
                    if ($k <= 3) {
                        $events[] = $d->ev('collect', ['key' => "flake$k", 'coins' => 1, 'day' => $today], $at + $wrong);
                    }
                    if (($at - $from) % (30 * MIN) === 25 * MIN || $at + 5 * MIN > $to) {
                        $reply = $d->send($events, ['client_time' => $at + $wrong]);
                        same(['id' => $today, 'left_s' => Clock::untilNextDay($at, SchoolDay::zone($app->config))], (array) $reply['day'], "told: it is $today");
                        array_push($odd, ...array_filter($reply['results'], fn ($r) => $r['r'] !== 'ok' || isset($r['flags'])));
                        $events = [];
                    }
                }
                return $odd;
            };
            $odd = $play($midnight - 90 * MIN, $midnight + 90 * MIN);
            $days = count($n);
            same([[], $days * 103], [$odd, sync_totals($s, (int) $u['id'])['balance']],
                "$whose midnight, the device's clock $clock: $days school day" . ($days > 1 ? 's' : '') . ' of four visits and three finds, paid in full, nothing flagged');
            // The fifth of the day the site is in now is one too many, whatever the device calls the day.
            Clock::$fixedMs = $midnight + 100 * MIN;
            $fifth = $d->ev('santa', ['flyby' => 'd' . str_replace('-', '', $day($midnight + 100 * MIN)) . '-9', 'coins' => 5], $midnight + 100 * MIN + $wrong);
            same('refused:santa_limit', implode(':', array_intersect_key($d->send([$fifth], ['client_time' => $midnight + 100 * MIN + $wrong])['results'][0], ['r' => 1, 'code' => 1])), 'and a fifth is not');
        }
    }
}

echo "- around midnight the day that is named counts, ten minutes and no more; and what was earned without a network arrives late in full\n";
$app = $app_in('America/Los_Angeles');
$make = function (string $name) use ($s, $app): Device { $s->person($name); $u = $s->user($name); return new Device($app, (int) $u['id'], $u['public_id']); };
$midnight = (new DateTimeImmutable('today +3 days', new DateTimeZone('America/Los_Angeles')))->getTimestamp() * 1000;
$name = fn (int $ms): string => 'd' . str_replace('-', '', Clock::day($ms, 'America/Los_Angeles'));
[$old, $new] = [$name($midnight - 1), $name($midnight)];
$say = fn (array $reply): array => array_map(fn ($r) => $r['r'] . (isset($r['code']) ? ":{$r['code']}" : ''), $reply['results']);
$d = $make('edge');
Clock::$fixedMs = $midnight + 20 * MIN;
$oldDay = Clock::day($midnight - 1, 'America/Los_Angeles');
$newDay = Clock::day($midnight, 'America/Los_Angeles');
same(array_fill(0, 7, 'ok'), $say($d->send([
    ...array_map(fn ($i) => $d->ev('santa', ['flyby' => "$old-$i", 'coins' => 5], $midnight - (4 - $i) * 7 * MIN + 2000), [1, 2, 3, 4]),       // the fourth 2 s after midnight, by the server
    $d->ev('collect', ['key' => 'flake1', 'coins' => 1, 'day' => $oldDay], $midnight + 1000),
    $d->ev('collect', ['key' => 'flake1', 'coins' => 1, 'day' => $newDay], $midnight + 3000),
    $d->ev('santa', ['flyby' => "$new-1", 'coins' => 5], $midnight + 15 * MIN),
], ['client_time' => $midnight + 20 * MIN])), 'four of the old day, the last two seconds late, and the first of the new one');
same(['refused:once_taken', 'ok'], $say($d->send([$d->ev('collect', ['key' => 'flake1', 'coins' => 1, 'day' => $oldDay], $midnight + 11 * MIN), $d->ev('collect', ['key' => 'flake2', 'coins' => 1, 'day' => 'yesterday'], $midnight + 12 * MIN)],
    ['client_time' => $midnight + 20 * MIN])), 'eleven minutes after midnight the name of the old day helps nobody; one that is no day is not looked at');
$d = $make('away');
$events = [];
for ($k = 2; $k >= 0; $k--) {
    for ($i = 1; $i <= 4; $i++) {
        $at = $midnight - $k * 86400000 - (5 - $i) * 15 * MIN;
        $events[] = $d->ev('santa', ['flyby' => $name($at) . "-$i", 'coins' => 5], $at);
    }
}
same(array_fill(0, 12, 'ok'), $say($d->send($events, ['client_time' => $midnight + 20 * MIN])), 'three days without a network: twelve visits arrive on one day, and all are paid');
Clock::$fixedMs = null;

echo "- a day's limit is one of the school day\n";
$db = $app->db;
$midnight = (new DateTimeImmutable('today', new DateTimeZone('America/Los_Angeles')))->getTimestamp();
$count = function (int $at) use ($app): int {
    hold_limits($at);
    for ($n = 0; $n < 9; $n++) {
        try { $app->limits->hit('class_move', 'day-test'); } catch (SnowDay\Core\ApiError) { break; }
    }
    return $n;
};
same([3, 0, 3], [$count($midnight - 8 * 3600 - 60), $count($midnight - 60), $count($midnight + 60)], 'three moves until midnight here, not until UTC\'s');
let_limits_run();
$db->run("DELETE FROM rate_limits WHERE bucket LIKE '%day-test'");
finish();

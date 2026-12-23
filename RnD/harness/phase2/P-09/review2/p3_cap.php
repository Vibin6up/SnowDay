<?php
/* P-09 second review: the edges. The wallet's 1,000,000; the day's 2,000 events and 1.5 MB; the 200 rows a day on the
   owner's list; and whether anything gets around the day's budget (dup, refused, held, another device, a made-up date).
   Run on a private dev instance: SNOWDAY_DEV_NAME=<instance> SD_CLONE=<checkout> php p3_cap.php */
declare(strict_types=1);
require getenv('SD_CLONE') . '/server/tests/sync/helpers.php';
use SnowDay\Core\ApiError;
use SnowDay\Sync\{Apply, Clock};

$s = new School(1);
$s->flag('answers_upload', 'on');
$app = sync_app($s);
sync_forget_limits($s); sync_new_day($s);
$t1 = $s->person('rrc-t1', 'teacher');
$room = $t1->call('POST', '/teacher/classes', ['name' => 'Cap Room', 'grade' => 3])['json'];
$mk = function (string $name) use ($s, &$app, $room): Device {
    $b = $s->person($name); $b->call('POST', '/me/class/join', ['code' => $room['code']]);
    $u = $s->user($name); return new Device($app, (int) $u['id'], $u['public_id']);
};
$n = fn (string $sql, array $v = []) => (int) array_values($s->row($sql, $v))[0];
$said = function (Device $d, array $events, array $more = []) use (&$app) { $d->app = $app; try { return Device::said($d->send($events, $more)); } catch (ApiError $e) { return [$e->errorCode]; } };
$tally = fn (array $x) => array_count_values(array_map(fn ($r) => preg_replace('/\+.*/', '', $r), $x));
$coin = fn (Device $d, int $amount, ?int $t = null) => $d->ev('coins', ['amount' => $amount, 'reason' => 'bonus', 'place' => 'town'], $t);

foreach (['off', 'on'] as $mode) {
    $s->flag('ledger_enforce', $mode); $app = sync_app($s);
    echo "== wallet cap, ledger_enforce $mode\n";
    $c = $mk("rrc1$mode"); $u = $c->userId;
    $said($c, [$coin($c, 1)]);
    // lift the balance by one adjust row and the wallet together (the test's own shortcut; the ledger only takes INSERTs)
    $s->run("INSERT INTO wallet_ledger (user_id, grant_id, kind, source, amount, balance_after, flags, occurred_at, created_at) VALUES (?, 'rr:lift', 'adjust', 'owner', 999898, 999899, 0, UTC_TIMESTAMP(), UTC_TIMESTAMP())", [$u]);
    $s->run('UPDATE wallets SET balance = 999899 WHERE user_id = ?', [$u]);
    $s->run('DELETE FROM sync_days WHERE user_id = ?', [$u]);
    $r = $said($c, [$coin($c, 100), $coin($c, 1), $coin($c, 1), $coin($c, 500)]);
    echo '  at 999,899: +100, +1, +1, +500 -> ' . json_encode($r) . ' balance ' . $n('SELECT balance FROM wallets WHERE user_id = ?', [$u]) . ' ledger sum ' . $n('SELECT SUM(amount) FROM wallet_ledger WHERE user_id = ?', [$u]) . "\n";
    $r = $said($c, [$c->ev('purchase', ['item' => 'ride:skates', 'price' => 30]), $coin($c, 30), $coin($c, 1)]);
    echo '  buy for 30, then +30, +1 -> ' . json_encode($r) . ' balance ' . $n('SELECT balance FROM wallets WHERE user_id = ?', [$u]) . "\n";
}
$s->flag('ledger_enforce', 'off'); $app = sync_app($s);
echo "== the day's 2,000 events\n";
$c = $mk('rrc2'); $u = $c->userId;
$sent = [];
for ($i = 0; $i < 10; $i++) { $b = []; for ($k = 0; $k < 200; $k++) { $b[] = $c->ev('session', ['kind' => 'beat', 'place' => 'town', 'secs' => 1]); } $sent[] = $b; $r = $said($c, $b); }
echo '  ten batches of 200: last ' . json_encode($tally($r)) . ' stored today ' . $n('SELECT events FROM sync_days WHERE user_id = ?', [$u]) . "\n";
$extra = [$c->ev('session', ['kind' => 'beat', 'place' => 'town', 'secs' => 1]), $coin($c, 1), $c->answer()];
echo '  one more of each kind: ' . json_encode($said($c, $extra)) . "\n";
echo '  an old batch again (dup is free): ' . json_encode($tally($said($c, $sent[3]))) . "\n";
echo '  broken events (never stored) are free: ' . json_encode($tally($said($c, [['id' => 'x'], $coin($c, -1), $c->ev('purchase', ['item' => 'no:thing', 'price' => 1])]))) . "\n";
echo '  made-up dates, yesterday and 30 days back: ' . json_encode($said($c, [$coin($c, 1, Clock::ms() - 86400_000), $coin($c, 1, Clock::ms() - 30 * 86400_000)])) . "\n";
$c2 = new Device($app, $c->userId, $c->account);
echo '  a second device of the same child: ' . json_encode($said($c2, [$coin($c2, 1)])) . "\n";
$other = $mk('rrc3');
echo '  another child is not held: ' . json_encode($said($other, [$coin($other, 1)])) . "\n";
Clock::$fixedMs = Clock::ms() + 86400_000;
echo '  the next school day, the held ones again: ' . json_encode($said($c, $extra)) . "\n";
Clock::$fixedMs = null;
echo "== the day's 1.5 MB\n";
$c = $mk('rrc4'); $u = $c->userId;
$big = fn () => $c->answer(['q' => str_repeat('w', 200), 'choices' => array_fill(0, 12, str_repeat('c', 40)), 'pad' => str_repeat('x', 1100)]);
$held = 0; $ok = 0;
for ($i = 0; $i < 9 && !$held; $i++) { $b = []; for ($k = 0; $k < 100; $k++) { $b[] = $big(); } $r = $tally($said($c, $b)); $ok += $r['ok'] ?? 0; $held += $r['held:daily_limit'] ?? 0; }
$row = $s->row('SELECT events, bytes FROM sync_days WHERE user_id = ?', [$u]);
echo "  answers of about 2 KB each: $ok stored, then held; the day's row " . json_encode($row) . ' (limit ' . Apply::DAY_BYTES . ")\n";
echo "== 200 rows a day on the owner's list\n";
$c = $mk('rrc5'); $u = $c->userId;
for ($i = 0; $i < 2; $i++) { $b = []; for ($k = 0; $k < 150; $k++) { $b[] = $coin($c, 500); } $r = $said($c, $b); }
echo '  300 flagged events: rows on the list ' . $n('SELECT COUNT(*) FROM sync_flags WHERE user_id = ?', [$u]) . ', last verdicts ' . json_encode($tally($r)) . ', balance ' . $n('SELECT balance FROM wallets WHERE user_id = ?', [$u]) . "\n";
echo "done\n";

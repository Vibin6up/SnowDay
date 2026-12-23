<?php
/* P-09 second review, part F: the nightly clean-up and the 400-day list of seen ids; deleting a child.
   Run on a private dev instance: SNOWDAY_DEV_NAME=<instance> SD_CLONE=<checkout> php p5_retention.php */
declare(strict_types=1);
require getenv('SD_CLONE') . '/server/tests/sync/helpers.php';
use SnowDay\Core\ApiError;
use SnowDay\Sync\{Clock, Retention};

$s = new School(1);
$s->flag('answers_upload', 'on');
$app = sync_app($s);
sync_forget_limits($s); sync_new_day($s);
$t1 = $s->person('rrf-t1', 'teacher');
$room = $t1->call('POST', '/teacher/classes', ['name' => 'Purge Room', 'grade' => 3])['json'];
$mk = function (string $name) use ($s, &$app, $room): Device {
    $b = $s->person($name); $b->call('POST', '/me/class/join', ['code' => $room['code']]);
    $u = $s->user($name); return new Device($app, (int) $u['id'], $u['public_id']);
};
$n = fn (string $sql, array $v = []) => (int) array_values($s->row($sql, $v))[0];
$said = function (Device $d, array $events) { try { return Device::said($d->send($events)); } catch (ApiError $e) { return [$e->errorCode]; } };
$mark = fn () => $s->row("SELECT v FROM app_kv WHERE k = 'sync.purged_at'")['v'] ?? null;
$kept = $mark();
$s->run("DELETE FROM app_kv WHERE k = 'sync.purged_at'");
register_shutdown_function(function () use ($s, $kept) { $s->run("DELETE FROM app_kv WHERE k = 'sync.purged_at'"); $kept === null || $s->run("INSERT INTO app_kv (k, v, updated_at) VALUES ('sync.purged_at', ?, UTC_TIMESTAMP())", [$kept]); });

$c = $mk('rrf1'); $u = $c->userId;
$now = Clock::ms();
$mine = "user_id = $u";
// a full set of events, stored now
$fly = 'rrf-' . substr((string) $now, -6);
$batch = [$c->ev('coins', ['amount' => 3, 'reason' => 'answer', 'place' => 'sled']), $c->answer(), $c->ev('game_end', ['sid' => uuid7(), 'game' => 'sled', 'secs' => 30, 'score' => 3]),
    $c->ev('purchase', ['item' => 'ride:skates', 'price' => 30]), $c->ev('collect', ['key' => 'flake1', 'coins' => 1]), $c->ev('collect', ['key' => 'ach:first_coin']),
    $c->ev('santa', ['flyby' => $fly, 'present' => 1, 'coins' => 5]), $c->ev('santa', ['flyby' => $fly, 'part' => 'bonus', 'coins' => 20]), $c->ev('session', ['kind' => 'beat', 'place' => 'town', 'secs' => 30]),
    $c->ev('coins', ['amount' => 400, 'reason' => 'bonus', 'place' => 'town'])];
echo 'stored: ' . json_encode($said($c, $batch)) . "\n";
$t0 = sync_totals($s, $u);

echo "== F1. the first run ever only notes the time, even with rows two years old\n";
$s->run("UPDATE sync_events SET received_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 800 DAY) WHERE $mine");
$r = Retention::purge($app->db); echo '  ' . json_encode($r) . ' ids left ' . $n("SELECT COUNT(*) FROM sync_events WHERE $mine") . "\n";
echo "== F2. the caller's clock is two years ahead (the web server's, not the database's)\n";
$s->run("UPDATE sync_events SET received_at = UTC_TIMESTAMP() WHERE $mine");
Clock::$fixedMs = $now + 800 * 86400_000;
$r = Retention::purge($app->db); echo '  ' . json_encode($r) . ' ids left ' . $n("SELECT COUNT(*) FROM sync_events WHERE $mine") . " of 10\n";
Clock::$fixedMs = null;
echo "== F3. the edges: 399 days 23 hours stays, 400 days and a minute goes; 89 days 23 h / 90 days 1 min for the rest\n";
$ids = array_column($s->admin->query("SELECT HEX(eid) AS e FROM sync_events WHERE $mine ORDER BY eid")->fetchAll(), 'e');
$s->run("UPDATE sync_events SET received_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 575940 MINUTE) WHERE $mine AND eid = UNHEX(?)", [$ids[0]]);
$s->run("UPDATE sync_events SET received_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 576001 MINUTE) WHERE $mine AND eid = UNHEX(?)", [$ids[1]]);
$r = Retention::purge($app->db); echo '  ' . json_encode($r) . ' the younger one is there: ' . $n("SELECT COUNT(*) FROM sync_events WHERE $mine AND eid = UNHEX(?)", [$ids[0]]) . ', the older: ' . $n("SELECT COUNT(*) FROM sync_events WHERE $mine AND eid = UNHEX(?)", [$ids[1]]) . "\n";
echo "== F4. a jump of the database's clock, as the mark sees it: 37 hours since the last run; then the mark in the future\n";
$s->run("UPDATE app_kv SET v = v - 37 * 3600 WHERE k = 'sync.purged_at'"); $m = $mark();
$s->run("UPDATE sync_events SET received_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 500 DAY) WHERE $mine AND eid = UNHEX(?)", [$ids[2]]);
$r = Retention::purge($app->db); echo '  37 h: ' . json_encode($r) . ' mark moved: ' . json_encode($mark() !== $m) . "\n";
$r = Retention::purge($app->db); echo '  the night after: ' . json_encode($r) . "  (it stays held until a person calls it with override)\n";
$s->run("UPDATE app_kv SET v = v + 40 * 3600 WHERE k = 'sync.purged_at'");
$r = Retention::purge($app->db); echo '  mark 3 h in the future: ' . json_encode($r) . "\n";
$s->run("UPDATE app_kv SET v = 'garbage' WHERE k = 'sync.purged_at'");
try { $r = Retention::purge($app->db); echo '  mark is not a number: ' . json_encode($r) . "\n"; } catch (\Throwable $e) { echo '  mark is not a number: THROWN ' . get_class($e) . "\n"; }
$r = Retention::purge($app->db, true); echo '  override: ' . json_encode($r) . "\n";
$r = Retention::purge($app->db); echo '  and the next ordinary run: ' . json_encode($r) . "\n";

echo "== F5. the open point: stored, reply lost, sent again after the id is gone (over 400 days)\n";
$s->run("UPDATE sync_events SET received_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 401 DAY) WHERE $mine");
$s->run("UPDATE once_claims SET local_day = DATE_SUB(local_day, INTERVAL 401 DAY) WHERE $mine AND forever = 0");
$s->run("UPDATE sync_days SET day = DATE_SUB(day, INTERVAL 401 DAY) WHERE $mine");
$r = Retention::purge($app->db); echo '  purge: ' . json_encode($r) . ' ids left ' . $n("SELECT COUNT(*) FROM sync_events WHERE $mine") . "\n";
$before = sync_totals($s, $u);
$again = $said($c, $batch); echo '  sent again: ' . json_encode($again) . "\n";
$after = sync_totals($s, $u);
echo '  what changed: ' . json_encode(array_filter(array_map(fn ($k) => $after[$k] - $before[$k], array_combine(array_keys($after), array_keys($after))))) . "\n";
echo '  a third time: ' . json_encode($said($c, $batch)) . ' changed again: ' . json_encode(sync_totals($s, $u) != $after) . "\n";

echo "== F6. deleting the child: is the number left in any column of any table?\n";
$c2 = $mk('rrf2'); $u2 = $c2->userId;
$said($c2, [$c2->ev('coins', ['amount' => 400, 'reason' => 'bonus', 'place' => 'town']), $c2->answer(), $c2->answer(['skill' => 'deadbeef']), $c2->ev('game_end', ['sid' => uuid7(), 'game' => 'sled', 'secs' => 30]),
    $c2->ev('purchase', ['item' => 'ride:skates', 'price' => 30]), $c2->ev('collect', ['key' => 'flake1', 'coins' => 1]), $c2->ev('santa', ['flyby' => 'del1', 'coins' => 5]), $c2->ev('session', ['kind' => 'beat', 'place' => 'town'])]);
$c2->send([], ['sections' => ['look' => ['rev' => 0, 'value' => ['hair' => 'red']]]]);
$cols = $s->admin->query("SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND (COLUMN_NAME LIKE '%user%' OR COLUMN_NAME LIKE '%\\_by' OR COLUMN_NAME IN ('actor_id', 'target_id', 'student_id', 'teacher_id'))")->fetchAll(PDO::FETCH_NUM);
$where = function () use ($s, $cols, $u2) { $out = []; foreach ($cols as [$t, $col]) { $k = (int) $s->admin->query("SELECT COUNT(*) FROM `$t` WHERE `$col` = $u2")->fetchColumn(); $k && $out["$t.$col"] = $k; } return $out; };
$had = $where(); echo '  before: ' . json_encode($had) . "\n";
$syncTables = ['sync_events', 'sync_flags', 'sync_days', 'once_claims'];
echo '  the four sync tables all hold the child before: ' . json_encode(!array_diff(array_map(fn ($t) => "$t.user_id", $syncTables), array_keys($had))) . "\n";
$s->run('DELETE FROM role_preassignments WHERE email_hmac = (SELECT email_hmac FROM users WHERE id = ?)', [$u2]);
$s->run("DELETE FROM users WHERE id = ? AND role = 'student'", [$u2]);
echo '  after: ' . json_encode($where()) . ' rate limits that name it: ' . $n("SELECT COUNT(*) FROM rate_limits WHERE bucket LIKE ?", ["%:u$u2"]) . "\n";
$bucket = $s->admin->query("SELECT bucket FROM rate_limits WHERE bucket LIKE 'sync%' LIMIT 3")->fetchAll(PDO::FETCH_COLUMN); echo '  (sync buckets look like: ' . json_encode($bucket) . ")\n";
echo "done\n";

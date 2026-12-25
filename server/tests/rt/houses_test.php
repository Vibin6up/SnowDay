<?php
/* Standalone test for server/src/Rt/HouseCalls.php.
   Usage: php server/tests/rt/houses_test.php */
declare(strict_types=1);

require __DIR__ . '/../migrations/helpers.php';
require __DIR__ . '/../../src/autoload.php';

use SnowDay\Core\{ApiError, App, Call, Caller, Db, PrivateConfig, Request, Router, Sessions};
use SnowDay\Rt\HouseCalls;

function hc_config(): PrivateConfig
{
    $values = [
        'env' => 'local',
        'email_pepper' => str_repeat('a', 32),
        'ip_pepper' => str_repeat('b', 32),
        'csrf_key' => str_repeat('c', 32),
        'db' => ['dsn' => 'sqlite::memory:', 'user' => 'sqlite', 'password' => ''],
        'default_tz' => 'America/Indiana/Indianapolis',
    ];
    $ref = new ReflectionClass(PrivateConfig::class);
    $cfg = $ref->newInstanceWithoutConstructor();
    foreach (['values' => $values, 'dir' => sys_get_temp_dir(), 'env' => 'local', 'https' => false, 'googleClientId' => null, 'origins' => null] as $prop => $val) {
        $ref->getProperty($prop)->setValue($cfg, $val);
    }
    return $cfg;
}

function hc_app(PDO $pdo, PrivateConfig $cfg): App
{
    $sessions = new class implements Sessions {
        public function current(Request $request): ?Caller { return null; }
        public function csrfIsGood(Request $request, Caller $caller): bool { return true; }
    };
    $app = new App($cfg, new Router([]), $sessions);
    (new ReflectionProperty(Db::class, 'pdo'))->setValue($app->db, $pdo);
    return $app;
}

function hc_catch(callable $fn): ?ApiError
{
    try {
        $fn();
        return null;
    } catch (ApiError $e) {
        return $e;
    }
}

echo "- schema setup in SQLite in-memory\n";
$pdo = new PDO('sqlite::memory:', null, null, [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
]);
$pdo->exec('PRAGMA foreign_keys = ON');
foreach (mt_to_sqlite(mt_migrations()) as $stmt) {
    $pdo->exec($stmt);
}
// Create neighborhoods/houses/house_stickers matching 0014_neighborhoods.sql with the 8-sticker closed whitelist.
$pdo->exec("
CREATE TABLE neighborhoods (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  class_id INTEGER NOT NULL,
  seq INTEGER NOT NULL CHECK (seq >= 1),
  layout_idx INTEGER NOT NULL DEFAULT 0 CHECK (layout_idx BETWEEN 0 AND 2),
  name_key TEXT NOT NULL,
  tree_lights INTEGER NOT NULL DEFAULT 0,
  tree_goal INTEGER NOT NULL DEFAULT 20,
  created_at TEXT NOT NULL,
  UNIQUE (class_id, seq),
  FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE
)");
$pdo->exec("
CREATE TABLE houses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  neighborhood_id INTEGER NOT NULL,
  lot_no INTEGER NOT NULL CHECK (lot_no BETWEEN 1 AND 30),
  user_id INTEGER NOT NULL,
  tier INTEGER NOT NULL DEFAULT 0,
  colour TEXT NULL,
  roof TEXT NULL,
  theme TEXT NULL,
  porch_json TEXT NULL CHECK (porch_json IS NULL OR json_valid(porch_json)),
  jingle_json TEXT NULL CHECK (jingle_json IS NULL OR json_valid(jingle_json)),
  moved_at TEXT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (neighborhood_id, lot_no),
  UNIQUE (user_id),
  FOREIGN KEY (neighborhood_id) REFERENCES neighborhoods (id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
)");
$pdo->exec("
CREATE TABLE house_stickers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  house_id INTEGER NOT NULL,
  giver_user_id INTEGER NOT NULL,
  sticker TEXT NOT NULL CHECK (sticker IN ('snowflake','heart','star','cocoa','snowman','mitten','bell','sparkle')),
  local_day TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (house_id, giver_user_id, local_day),
  FOREIGN KEY (house_id) REFERENCES houses (id) ON DELETE CASCADE,
  FOREIGN KEY (giver_user_id) REFERENCES users (id) ON DELETE CASCADE
)");

$now = '2027-01-15 15:00:00';
$pdo->prepare("INSERT INTO users (id, public_id, google_sub, role, role_source, approval, display_name, email_hmac, created_at) VALUES (1, 'teacher00001', 'sub-t1', 'teacher', 'domain', 'approved', 'Teacher Example', ?, ?)")->execute([str_repeat('t', 32), $now]);
$pdo->prepare("INSERT INTO classes (id, public_id, owner_user_id, name, grade, join_code, lots_per_neighborhood, presence_cap, move_cooldown_min, tz, school_year, created_at, updated_at) VALUES (1, 'class0000001', 1, 'Room Example', 3, 'SNOW01', 10, 10, 60, 'America/Indiana/Indianapolis', 2026, ?, ?)")->execute([$now, $now]);
$pdo->prepare("INSERT INTO class_staff (class_id, user_id, staff_role, added_by, added_at) VALUES (1, 1, 'owner', 1, ?)")->execute([$now]);
$pdo->prepare("INSERT INTO class_settings (class_id, appearance_grade, q_grade_math, q_grade_ela, game_json, updated_by, updated_at) VALUES (1, 3, 2, 4, '{}', 1, ?)")->execute([$now]);

$insUser = $pdo->prepare("INSERT INTO users (id, public_id, auth_type, role, role_source, display_name, created_at) VALUES (?, ?, 'roster', 'student', 'roster', ?, ?)");
$insEnr = $pdo->prepare("INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES (1, ?, 'active', ?)");
for ($i = 1; $i <= 32; $i++) {
    $uid = 100 + $i;
    $pub = sprintf('kid%09d', $i);
    $insUser->execute([$uid, $pub, "KidExample $i", $now]);
    $insEnr->execute([$uid, $now]);
}

$cfg = hc_config();
$appOff = hc_app($pdo, $cfg);
$db = $appOff->db;
$stu1 = new Caller('student', 1, 101, 'student');
$stu2 = new Caller('student', 2, 102, 'student');
$teacher = new Caller('staff', 9, 1, 'teacher', 'approved');

$s1 = HouseCalls::ensureDefaultStreet($db, 1, $now);
mt_same([1, 1], [$s1['seq'], $s1['layout_idx']], 'street 1 uses seq=1 and layout_idx=seq%3=1');

echo "- feature flag gating (neighborhoods !== off)\n";
$e1 = hc_catch(fn () => HouseCalls::houses(new Call($appOff, new Request('GET', '/neighborhoods/' . $s1['id'] . '/houses'), ['nid' => (string) $s1['id']], [], $stu1, null, null)));
mt_ok($e1 !== null && $e1->status === 503 && $e1->errorCode === 'neighborhoods_off', 'GET houses blocked when neighborhoods=off');
$e2 = hc_catch(fn () => HouseCalls::claim(new Call($appOff, new Request('POST', '/neighborhoods/' . $s1['id'] . '/claim'), ['nid' => (string) $s1['id']], ['lot' => 0], $stu1, null, null)));
mt_ok($e2 !== null && $e2->status === 503 && $e2->errorCode === 'neighborhoods_off', 'POST claim blocked when neighborhoods=off');
$e3 = hc_catch(fn () => HouseCalls::sticker(new Call($appOff, new Request('POST', '/houses/1/sticker'), ['hid' => '1'], ['sticker' => 'star'], $stu1, null, null)));
mt_ok($e3 !== null && $e3->status === 503 && $e3->errorCode === 'neighborhoods_off', 'POST sticker blocked when neighborhoods=off');

// saved mode is !== 'off' so reads/writes work for ghost-street saves and porch visits.
$pdo->prepare("INSERT INTO app_kv (k, v, updated_at) VALUES ('flag.neighborhoods', 'saved', ?)")->execute([$now]);
$appSaved = hc_app($pdo, $cfg);
$emptyRes = HouseCalls::houses(new Call($appSaved, new Request('GET', '/neighborhoods/' . $s1['id'] . '/houses'), ['nid' => (string) $s1['id']], [], $stu1, null, null));
mt_same(200, $emptyRes->status, 'GET houses allowed when neighborhoods=saved');
mt_same('private, no-store', $emptyRes->headers['Cache-Control'] ?? '', 'GET houses sends private no-store header');
$emptyBody = json_decode($emptyRes->body, true);
mt_same(range(0, 9), array_column($emptyBody['lots'], 'lot'), 'returns lots 0..9');

$pdo->prepare("UPDATE app_kv SET v = 'live' WHERE k = 'flag.neighborhoods'")->execute();
$app = hc_app($pdo, $cfg);

echo "- atomic claim race (409 lot_taken) & 10th-lot auto-rotation across layouts 0/1/2\n";
for ($lot = 0; $lot <= 8; $lot++) {
    $res = HouseCalls::claimLot($db, 1, $s1['id'], $lot, 101 + $lot, false, $now);
    mt_same(201, $res['status'], "claim street 1 lot $lot returns 201");
    mt_same(null, $res['body']['opened_street'], "lot $lot does not prematurely open street 2");
}
// Race on occupied lot 4 via controller & core
$raceCore = hc_catch(fn () => HouseCalls::claimLot($db, 1, $s1['id'], 4, 110, false, $now));
mt_ok($raceCore !== null && $raceCore->status === 409 && $raceCore->errorCode === 'lot_taken', 'occupied lot returns 409 lot_taken');
$stu10 = new Caller('student', 10, 110, 'student');
$raceCtrl = hc_catch(fn () => HouseCalls::claim(new Call($app, new Request('POST', '/neighborhoods/' . $s1['id'] . '/claim'), ['nid' => (string) $s1['id']], ['lot' => 4], $stu10, null, null)));
mt_ok($raceCtrl !== null && $raceCtrl->status === 409 && $raceCtrl->errorCode === 'lot_taken', 'controller claim returns 409 lot_taken');

// 10th lot on street 1 opens street 2 (seq=2, layout_idx=2)
$last1 = HouseCalls::claimLot($db, 1, $s1['id'], 9, 110, false, $now);
$s2 = $last1['body']['opened_street'];
mt_ok($s2 !== null && $s2['seq'] === 2 && $s2['layout_idx'] === 2, '10th lot opens street 2 with layout_idx = 2 % 3 = 2');

// Fill street 2 lots 0..9 -> opens street 3 (seq=3, layout_idx=0)
$last2 = null;
for ($lot = 0; $lot <= 9; $lot++) {
    $last2 = HouseCalls::claimLot($db, 1, $s2['id'], $lot, 111 + $lot, false, $now);
}
$s3 = $last2['body']['opened_street'];
mt_ok($s3 !== null && $s3['seq'] === 3 && $s3['layout_idx'] === 0, '20th lot opens street 3 with layout_idx = 3 % 3 = 0');

// Fill street 3 lots 0..9 -> opens street 4 (seq=4, layout_idx=1)
$last3 = null;
for ($lot = 0; $lot <= 9; $lot++) {
    $last3 = HouseCalls::claimLot($db, 1, $s3['id'], $lot, 121 + $lot, false, $now);
}
$s4 = $last3['body']['opened_street'];
mt_ok($s4 !== null && $s4['seq'] === 4 && $s4['layout_idx'] === 1, '30th lot opens street 4 with layout_idx = 4 % 3 = 1');

$seenLayouts = [$s2['layout_idx'], $s3['layout_idx'], $s4['layout_idx']];
sort($seenLayouts);
mt_same([0, 1, 2], $seenLayouts, 'auto-rotation covers all three layouts 0/1/2');

echo "- 60-min move cooldown (429) & teacher bypass\n";
$m1 = HouseCalls::claimLot($db, 1, $s4['id'], 0, 101, false, '2027-01-15 15:10:00');
mt_same([200, $s4['id'], 0], [$m1['status'], $m1['body']['house']['neighborhood_id'], $m1['body']['house']['lot']], 'first move to street 4 lot 0 succeeds');
$cd1 = hc_catch(fn () => HouseCalls::claimLot($db, 1, $s4['id'], 1, 101, false, '2027-01-15 15:30:00'));
mt_ok($cd1 !== null && $cd1->status === 429 && $cd1->errorCode === 'move_cooldown' && $cd1->retryAfter === 2400, 'move inside 60 min returns 429 move_cooldown retry_after=2400');
$cdEdge = hc_catch(fn () => HouseCalls::claimLot($db, 1, $s4['id'], 1, 101, false, '2027-01-15 16:09:59'));
mt_ok($cdEdge !== null && $cdEdge->status === 429 && $cdEdge->retryAfter === 1, 'move at 59m59s still returns 429 retry_after=1');

// Teacher bypasses cooldown (both via core with explicit clock and via controller with $call->student)
$tBypassCore = HouseCalls::claimLot($db, 1, $s4['id'], 1, 101, true, '2027-01-15 15:31:00');
mt_same([200, 1], [$tBypassCore['status'], $tBypassCore['body']['house']['lot']], 'teacher bypasses student 60-min cooldown via core');
$tBypass = HouseCalls::claim(new Call(
    $app,
    new Request('POST', '/neighborhoods/' . $s4['id'] . '/claim'),
    ['nid' => (string) $s4['id']],
    ['lot' => 3],
    $teacher,
    ['id' => 1],
    ['id' => 101]
));
mt_same(200, $tBypass->status, 'teacher bypasses student 60-min cooldown via controller');
$tOwn1 = HouseCalls::claim(new Call($app, new Request('POST', '/neighborhoods/' . $s4['id'] . '/claim'), ['nid' => (string) $s4['id']], ['lot' => 8], $teacher, ['id' => 1], null));
$tOwn2 = HouseCalls::claim(new Call($app, new Request('POST', '/neighborhoods/' . $s4['id'] . '/claim'), ['nid' => (string) $s4['id']], ['lot' => 9], $teacher, ['id' => 1], null));
$tOwn3 = HouseCalls::claim(new Call($app, new Request('POST', '/neighborhoods/' . $s4['id'] . '/claim'), ['nid' => (string) $s4['id']], ['lot' => 7], $teacher, ['id' => 1], null));
mt_same([201, 200, 200], [$tOwn1->status, $tOwn2->status, $tOwn3->status], 'teacher own house moves ignore cooldown');

// Exact 60-min boundary test on student 101 with explicit timestamps (set moved_at to 15:10:00 then move at 16:10:00)
$pdo->prepare("UPDATE houses SET moved_at = '2027-01-15 15:10:00' WHERE user_id = 101")->execute();
$mAfter = HouseCalls::claimLot($db, 1, $s4['id'], 2, 101, false, '2027-01-15 16:10:00');
mt_same([200, 2], [$mAfter['status'], $mAfter['body']['house']['lot']], 'student move succeeds at exact 60-min cooldown boundary');
$mSame = HouseCalls::claimLot($db, 1, $s4['id'], 2, 101, false, '2027-01-15 16:11:00');
mt_same([200, false], [$mSame['status'], $mSame['body']['moved']], 'claiming own current lot is idempotent');
$badExtraClaim = hc_catch(fn () => HouseCalls::claim(new Call($app, new Request('POST', '/neighborhoods/' . $s4['id'] . '/claim'), ['nid' => (string) $s4['id']], ['lot' => 4, 'note' => 'hi'], $stu1, null, null)));
mt_ok($badExtraClaim !== null && $badExtraClaim->status === 422, 'claim rejects extra/free-text fields');

echo "- closed 8-sticker whitelist, 1/giver/house/UTC-day, zero free text\n";
$targetHouseId = $mAfter['body']['house']['house_id'];
$pdo->prepare("UPDATE houses SET colour = 'ice', roof = 'pine', theme = 'classic', porch_json = ?, jingle_json = ? WHERE id = ?")
    ->execute(['{"spots":{"porchLeft":"lantern"}}', '{"notes":[60,64,67]}', $targetHouseId]);

$badStickers = ['poop', 'fire', 'tree', '', 'SNOWFLAKE', 'custom_svg'];
foreach ($badStickers as $bad) {
    $err = hc_catch(fn () => HouseCalls::sticker(new Call($app, new Request('POST', "/houses/$targetHouseId/sticker"), ['hid' => (string) $targetHouseId], ['sticker' => $bad], $stu2, null, null)));
    mt_ok($err !== null && $err->status === 422, "rejects non-whitelisted sticker '$bad'");
}
$freeTextErr = hc_catch(fn () => HouseCalls::sticker(new Call($app, new Request('POST', "/houses/$targetHouseId/sticker"), ['hid' => (string) $targetHouseId], ['sticker' => 'star', 'text' => 'hello'], $stu2, null, null)));
mt_ok($freeTextErr !== null && $freeTextErr->status === 422, 'rejects free-text fields on sticker POST');
$ownErr = hc_catch(fn () => HouseCalls::leaveSticker($db, 1, $targetHouseId, 101, 'star', '2027-01-15 17:05:00'));
mt_ok($ownErr !== null && $ownErr->status === 422 && $ownErr->errorCode === 'own_house', 'rejects self-sticker');

// All 8 whitelisted stickers from 8 distinct givers on UTC day 2027-01-15
foreach (HouseCalls::STICKERS as $idx => $icon) {
    $giverId = 102 + $idx;
    $sr = HouseCalls::leaveSticker($db, 1, $targetHouseId, $giverId, $icon, '2027-01-15 17:10:00');
    mt_same(['ok' => true, 'sticker' => $icon, 'utc_day' => '2027-01-15'], $sr, "accepts whitelisted sticker '$icon' without leaking totals");
}

// Same giver, same house, same UTC day (23:59:59 UTC) -> 429 sticker_limit
$dupDay = hc_catch(fn () => HouseCalls::leaveSticker($db, 1, $targetHouseId, 102, 'heart', '2027-01-15 23:59:59'));
mt_ok($dupDay !== null && $dupDay->status === 429 && $dupDay->errorCode === 'sticker_limit', 'second sticker same giver/house/UTC day returns 429');

// Same giver, same house, next UTC day (00:00:00 UTC) -> allowed
$nextDay = HouseCalls::leaveSticker($db, 1, $targetHouseId, 102, 'sparkle', '2027-01-16 00:00:00');
mt_same('2027-01-16', $nextDay['utc_day'], 'same giver can leave sticker on next UTC day');

// Same giver, different house, same UTC day -> allowed
$otherHouseId = (int) $pdo->query("SELECT id FROM houses WHERE user_id = 111")->fetchColumn();
$diffHouse = HouseCalls::leaveSticker($db, 1, $otherHouseId, 102, 'cocoa', '2027-01-15 18:00:00');
mt_same('cocoa', $diffHouse['sticker'], 'same giver can sticker a different house same UTC day');

// Verify controller sticker POST omits counts/totals
$ctrlSticker = HouseCalls::sticker(new Call($app, new Request('POST', "/houses/$targetHouseId/sticker"), ['hid' => (string) $targetHouseId], ['sticker' => 'bell'], new Caller('student', 31, 131, 'student'), null, null));
mt_same(201, $ctrlSticker->status, 'controller sticker returns 201');
$csBody = json_decode($ctrlSticker->body, true);
mt_ok(!array_key_exists('total', $csBody) && !array_key_exists('counts', $csBody), 'sticker POST response omits totals/counts');

echo "- private sticker counts & zero-PII GET /neighborhoods/{nid}/houses\n";
$ownerRes = HouseCalls::houses(new Call($app, new Request('GET', '/neighborhoods/' . $s4['id'] . '/houses'), ['nid' => (string) $s4['id']], [], $stu1, null, null));
$neighborRes = HouseCalls::houses(new Call($app, new Request('GET', '/neighborhoods/' . $s4['id'] . '/houses'), ['nid' => (string) $s4['id']], [], $stu2, null, null));
$ownerJson = json_decode($ownerRes->body, true);
$neighborJson = json_decode($neighborRes->body, true);

$ownerHouse = $ownerJson['lots'][2]['house'];
mt_same(true, $ownerHouse['is_mine'], 'owner sees is_mine=true');
mt_same('kid000000001', $ownerHouse['owner_id'], 'owner_id is public_id string');
mt_same(['tier' => 0, 'colour' => 'ice', 'roof' => 'pine', 'theme' => 'classic'], $ownerHouse['look'], 'house look returned');
mt_same(['spots' => ['porchLeft' => 'lantern']], $ownerHouse['porch'], 'house porch returned');
mt_same(['notes' => [60, 64, 67]], $ownerHouse['jingle'], 'house jingle returned');
mt_same(10, $ownerHouse['stickers']['total'], 'owner sees all 10 private stickers (8 + 1 next day + 1 controller)');
mt_same(2, $ownerHouse['stickers']['counts']['sparkle'], 'owner sparkle count = 2');
mt_same(2, $ownerHouse['stickers']['counts']['bell'], 'owner bell count = 2');

$neighborViewOfOwner = $neighborJson['lots'][2]['house'];
mt_same(false, $neighborViewOfOwner['is_mine'], 'neighbor sees is_mine=false');
mt_ok(!array_key_exists('stickers', $neighborViewOfOwner), 'neighbor cannot see owner sticker counts');

// Zero PII scan across both responses
foreach (['owner' => $ownerRes->body, 'neighbor' => $neighborRes->body] as $label => $raw) {
    foreach (['user_id', 'db_id', 'email', 'google_sub', 'display_name', 'KidExample', 'Teacher Example', 'q_grade', 'question_level', 'grade_level'] as $banned) {
        mt_ok(!str_contains($raw, $banned), "$label response omits '$banned'");
    }
}
mt_ok($ownerHouse['owner_id'] !== '101' && $ownerHouse['owner_id'] !== 101, 'owner_id never leaks numeric DB user id');

mt_finish();

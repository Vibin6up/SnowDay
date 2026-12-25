<?php
/* Standalone test for server/migrations/0014_neighborhoods.sql and server/src/Rt/*.php.
   Usage: php server/tests/rt/rt_test.php */
declare(strict_types=1);

require __DIR__ . '/../migrations/helpers.php';
require __DIR__ . '/../../src/autoload.php';

use SnowDay\Core\{ApiError, App, Call, Caller, Db, PrivateConfig, Request, Router, Sessions};
use SnowDay\Rt\{Neighborhoods, RtCalls, TicketSigner};

// Construct PrivateConfig via reflection to avoid touching PrivateConfig.php or writing temp config files.
function make_config(array $extra = []): PrivateConfig
{
    $values = array_replace_recursive([
        'env' => 'local',
        'email_pepper' => str_repeat('a', 32),
        'ip_pepper' => str_repeat('b', 32),
        'csrf_key' => str_repeat('c', 32),
        'db' => ['dsn' => 'sqlite::memory:', 'user' => 'sqlite', 'password' => ''],
        'default_tz' => 'America/Indiana/Indianapolis',
    ], $extra);
    $ref = new ReflectionClass(PrivateConfig::class);
    $cfg = $ref->newInstanceWithoutConstructor();
    foreach (['values' => $values, 'dir' => sys_get_temp_dir(), 'env' => 'local', 'https' => false, 'googleClientId' => null, 'origins' => null] as $prop => $val) {
        $p = $ref->getProperty($prop);
        $p->setValue($cfg, $val);
    }
    return $cfg;
}

function make_db(PDO $pdo, PrivateConfig $cfg): Db
{
    $db = new Db($cfg);
    (new ReflectionProperty(Db::class, 'pdo'))->setValue($db, $pdo);
    return $db;
}

function make_app(PDO $pdo, PrivateConfig $cfg): App
{
    $sessions = new class implements Sessions {
        public function current(Request $request): ?Caller { return null; }
        public function csrfIsGood(Request $request, Caller $caller): bool { return true; }
    };
    $app = new App($cfg, new Router([]), $sessions);
    (new ReflectionProperty(Db::class, 'pdo'))->setValue($app->db, $pdo);
    return $app;
}

function caught_api(callable $fn): ?ApiError
{
    try {
        $fn();
        return null;
    } catch (ApiError $e) {
        return $e;
    }
}

echo "- migration loads cleanly in SQLite\n";
$pdo = new PDO('sqlite::memory:', null, null, [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
]);
$pdo->exec('PRAGMA foreign_keys = ON');
$migErr = '';
try {
    foreach (mt_to_sqlite(mt_migrations()) as $stmt) {
        $pdo->exec($stmt);
    }
} catch (PDOException $e) {
    $migErr = $e->getMessage();
}
mt_same('', $migErr, 'all migrations including 0014_neighborhoods.sql load in SQLite');
mt_same([], $pdo->query('PRAGMA foreign_key_check')->fetchAll(), 'foreign keys valid after migration');

$tables = $pdo->query("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('neighborhoods','houses','house_stickers') ORDER BY name")->fetchAll(PDO::FETCH_COLUMN);
mt_same(['house_stickers', 'houses', 'neighborhoods'], $tables, 'new tables exist');
$idx = $pdo->query("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'ix_student_live_nbhd'")->fetchColumn();
mt_same('ix_student_live_nbhd', $idx, 'student_live.neighborhood_id index exists');

echo "- seed minimal class, staff, and 25 students\n";
$now = '2027-01-15 15:00:00';
$pdo->prepare("INSERT INTO users (id, public_id, google_sub, role, role_source, approval, display_name, created_at) VALUES (1, 'teacher00001', 'sub-t1', 'teacher', 'domain', 'approved', 'Ms. Frost', ?)")->execute([$now]);
$pdo->prepare("INSERT INTO classes (id, public_id, owner_user_id, name, grade, join_code, lots_per_neighborhood, presence_cap, move_cooldown_min, tz, school_year, created_at, updated_at) VALUES (1, 'class0000001', 1, 'Room 101', 3, 'SNOW01', 10, 10, 60, 'America/Indiana/Indianapolis', 2026, ?, ?)")->execute([$now, $now]);
$pdo->prepare("INSERT INTO class_staff (class_id, user_id, staff_role, added_by, added_at) VALUES (1, 1, 'owner', 1, ?)")->execute([$now]);
$pdo->prepare("INSERT INTO class_settings (class_id, appearance_grade, q_grade_math, q_grade_ela, game_json, updated_by, updated_at) VALUES (1, 3, 3, 3, '{}', 1, ?)")->execute([$now]);

$insUser = $pdo->prepare("INSERT INTO users (id, public_id, auth_type, role, role_source, display_name, created_at) VALUES (?, ?, 'roster', 'student', 'roster', ?, ?)");
$insEnr = $pdo->prepare("INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES (1, ?, 'active', ?)");
for ($i = 1; $i <= 25; $i++) {
    $uid = 100 + $i;
    $pub = sprintf('kid%09d', $i);
    $insUser->execute([$uid, $pub, "Kid $i", $now]);
    $insEnr->execute([$uid, $now]);
}

$kp = TicketSigner::generateKeypair();
$cfg = make_config(['rt' => ['url' => 'wss://rt.example.test', 'kid' => 'k1', 'private_key' => TicketSigner::b64UrlEncode($kp['secret']), 'ttl_s' => 60]]);
$db = make_db($pdo, $cfg);

echo "- Ed25519 ticket signer, vis clamping, zero PII, and cross-verify vs node ticket.js\n";
$signer = TicketSigner::fromConfig($cfg);
$tNow = 1798153900;
$studentTicket = $signer->sign([
    'uid' => 'kid000000001',
    'cid' => 'class0000001',
    'nid' => 1,
    'home_lot' => 3,
    'cap' => 10,
    'role' => 'student',
    'vis' => 1,          // must be clamped to 0 for student
    'social' => 'on',
    'watch' => true,     // must be clamped to false for student
    'resident' => true,
    'calm' => false,
], $tNow);
$ver = TicketSigner::verify($studentTicket, ['k1' => $kp['public']], 1, $tNow + 5);
mt_ok($ver['ok'] === true, 'PHP verifies student Ed25519 ticket');
mt_same(0, $ver['claims']['vis'], 'student vis clamped to 0 (visible)');
mt_same(false, $ver['claims']['watch'], 'student watch clamped to false');
mt_same(true, $ver['visForced'], 'verifier flags visForced on student vis=1 attempt');

$decodedPayload = json_decode((string) TicketSigner::b64UrlDecode(explode('.', $studentTicket)[0]), true);
$forbidden = ['display_name', 'displayName', 'name', 'first_name', 'last_name', 'email', 'ip', 'db_id', 'user_id', 'question_level', 'grade_level'];
mt_same([], array_values(array_intersect($forbidden, array_keys($decodedPayload))), 'zero forbidden PII keys in ticket');
mt_same(0, $decodedPayload['vis'], 'wire payload itself stores vis=0 for student');

$piiRejected = false;
try {
    $signer->sign(['uid' => 'kid000000001', 'cid' => 'class0000001', 'nid' => 1, 'display_name' => 'Secret Kid'], $tNow);
} catch (InvalidArgumentException) {
    $piiRejected = true;
}
mt_ok($piiRejected, 'signer refuses forbidden PII keys');

$staffTicket = $signer->sign([
    'uid' => 'teacher00001',
    'cid' => 'class0000001',
    'nid' => 1,
    'home_lot' => 0,
    'cap' => 10,
    'role' => 'staff',
    'vis' => 1,
    'social' => 'on',
    'watch' => true,
], $tNow);
$verStaff = TicketSigner::verify($staffTicket, ['k1' => $kp['public']], 1, $tNow + 5);
mt_ok($verStaff['ok'] === true && $verStaff['claims']['vis'] === 1 && $verStaff['claims']['watch'] === true, 'staff invisible ticket verified and preserved');
mt_same(false, TicketSigner::verify($staffTicket, ['k1' => $kp['public']], 1, $tNow + 61)['ok'], 'ticket rejected after 60s expiry');
mt_same(false, TicketSigner::verify($staffTicket . 'x', ['k1' => $kp['public']], 1, $tNow + 5)['ok'], 'tampered ticket rejected');

// Cross-verify PHP-signed ticket using Node + wt-mp-relay/server/rt/ticket.js (read-only).
$ticketJsPath = dirname(__DIR__, 4) . '/wt-mp-relay/server/rt/ticket.js';
if (is_file($ticketJsPath)) {
    $spki = TicketSigner::publicKeySpkiBase64($kp['public']);
    $nodeScript = 'import { createTicketVerifier } from ' . json_encode($ticketJsPath) . ';'
        . 'const v = createTicketVerifier({ publicKeys: { k1: process.env.SD_PUB }, nowFn: () => Number(process.env.SD_NOW) * 1000 });'
        . 'const s = v.verify(Buffer.from(process.env.SD_T_STU, "ascii"), 1);'
        . 'const t = v.verify(Buffer.from(process.env.SD_T_STAFF, "ascii"), 1);'
        . 'const r = v.verify(Buffer.from(process.env.SD_T_STAFF, "ascii"), 1);'
        . 'console.log(JSON.stringify({ s, t, r }));';
    $env = array_merge($_ENV, [
        'PATH' => getenv('PATH') ?: '/usr/bin:/bin',
        'SD_PUB' => $spki,
        'SD_NOW' => (string) ($tNow + 5),
        'SD_T_STU' => $studentTicket,
        'SD_T_STAFF' => $staffTicket,
    ]);
    $proc = proc_open(['node', '--input-type=module', '-e', $nodeScript], [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes, null, $env);
    $stdout = stream_get_contents($pipes[1]);
    $stderr = stream_get_contents($pipes[2]);
    fclose($pipes[1]);
    fclose($pipes[2]);
    $exit = proc_close($proc);
    mt_same(0, $exit, 'node cross-verify script exited 0' . ($stderr ? " ($stderr)" : ''));
    $res = json_decode($stdout, true);
    mt_ok(($res['s']['ok'] ?? false) === true && ($res['s']['claims']['vis'] ?? -1) === 0 && ($res['s']['claims']['watch'] ?? true) === false, 'node ticket.js accepts PHP student ticket and clamps vis=0');
    mt_ok(($res['t']['ok'] ?? false) === true && ($res['t']['claims']['vis'] ?? -1) === 1 && ($res['t']['claims']['watch'] ?? false) === true, 'node ticket.js accepts PHP staff invisible ticket');
    mt_same('replayed_jti', $res['r']['reason'] ?? '', 'node ticket.js blocks replayed jti');
} else {
    mt_ok(false, "wt-mp-relay ticket.js found at $ticketJsPath");
}

echo "- 10-lot auto-rotation across 3 layouts & 409 claim race\n";
$s1 = Neighborhoods::ensureDefaultStreet($db, 1, $now);
mt_same([1, 1], [$s1['seq'], $s1['layout_idx']], 'street 1 starts at layout_idx = 1 % 3 = 1');

// Fill street 1 lots 1..9 (no street 2 yet)
for ($lot = 1; $lot <= 9; $lot++) {
    $res = Neighborhoods::claimLot($db, 1, $s1['id'], $lot, 100 + $lot, $now);
    mt_same(null, $res['opened_street'], "lot $lot claimed without opening street 2");
}
// Race on lot 5 before lot 10
$raceErr = caught_api(fn () => Neighborhoods::claimLot($db, 1, $s1['id'], 5, 110, $now));
mt_ok($raceErr !== null && $raceErr->status === 409 && $raceErr->errorCode === 'lot_taken', 'duplicate lot claim returns 409 lot_taken');

// Claim lot 10 -> auto-opens street 2 (layout_idx = 2 % 3 = 2)
$last1 = Neighborhoods::claimLot($db, 1, $s1['id'], 10, 110, $now);
mt_ok($last1['opened_street'] !== null && $last1['opened_street']['seq'] === 2 && $last1['opened_street']['layout_idx'] === 2, '10th lot opens street 2 at layout_idx 2');
$s2 = $last1['opened_street'];

// Fill street 2 lots 1..10 -> auto-opens street 3 (layout_idx = 3 % 3 = 0)
for ($lot = 1; $lot <= 10; $lot++) {
    $last2 = Neighborhoods::claimLot($db, 1, $s2['id'], $lot, 110 + $lot, $now);
}
mt_ok($last2['opened_street'] !== null && $last2['opened_street']['seq'] === 3 && $last2['opened_street']['layout_idx'] === 0, '20th lot opens street 3 at layout_idx 0');
$s3 = $last2['opened_street'];

// Teacher early-open street 4 rotates to layout_idx = 4 % 3 = 1
$s4 = Neighborhoods::openExtraStreet($db, 1, $now);
mt_same([4, 1], [$s4['seq'], $s4['layout_idx']], 'teacher early-open street 4 rotates to layout_idx 1');

// Teacher switches layout of street 1 while residents keep their lot_no
$before = Neighborhoods::getStreet($db, 1, $s1['id']);
Neighborhoods::setLayout($db, 1, $s1['id'], 2);
$after = Neighborhoods::getStreet($db, 1, $s1['id']);
mt_same(2, $after['street']['layout_idx'], 'teacher switched street 1 layout_idx to 2');
mt_same(
    array_map(fn ($l) => $l['house']['owner_id'] ?? null, $before['street']['lots']),
    array_map(fn ($l) => $l['house']['owner_id'] ?? null, $after['street']['lots']),
    'residents keep exact lot_no after layout switch'
);
mt_ok($before['etag'] !== $after['etag'], 'street ETag updates when layout changes');

echo "- 60-min move cooldown + teacher bypass\n";
$m1 = Neighborhoods::moveHouse($db, 1, 101, $s3['id'], 1, false, '2027-01-15 15:10:00');
mt_same([$s3['id'], 1], [$m1['house']['neighborhood_id'], $m1['house']['lot_no']], 'student moved to street 3 lot 1');
$cdErr = caught_api(fn () => Neighborhoods::moveHouse($db, 1, 101, $s3['id'], 2, false, '2027-01-15 15:30:00'));
mt_ok($cdErr !== null && $cdErr->status === 429 && $cdErr->errorCode === 'move_cooldown' && $cdErr->retryAfter === 2400, 'second move inside 60 min returns 429 with retry_after=2400');
$tm = Neighborhoods::moveHouse($db, 1, 101, $s3['id'], 2, true, '2027-01-15 15:31:00');
mt_same([$s3['id'], 2], [$tm['house']['neighborhood_id'], $tm['house']['lot_no']], 'teacher move bypasses 60-min cooldown');
$m2 = Neighborhoods::moveHouse($db, 1, 101, $s3['id'], 3, false, '2027-01-15 16:32:00');
mt_same([$s3['id'], 3], [$m2['house']['neighborhood_id'], $m2['house']['lot_no']], 'student move succeeds after 60-min cooldown');

echo "- 1/day sticker cap, closed list, no self-sticker, private to owner\n";
$h1 = $m2['house']['id'];
$ownErr = caught_api(fn () => Neighborhoods::leaveSticker($db, 1, $h1, 101, 'star', '2027-01-15', $now));
mt_ok($ownErr !== null && $ownErr->status === 422 && $ownErr->errorCode === 'own_house', 'cannot leave sticker on own house');
$badErr = caught_api(fn () => Neighborhoods::leaveSticker($db, 1, $h1, 102, 'poop', '2027-01-15', $now));
mt_ok($badErr !== null && $badErr->status === 422, 'rejects sticker outside closed 8-sticker list');
$treeErr = caught_api(fn () => Neighborhoods::leaveSticker($db, 1, $h1, 102, 'tree', '2027-01-15', $now));
mt_ok($treeErr !== null && $treeErr->status === 422, 'rejects removed tree sticker');
$st1 = Neighborhoods::leaveSticker($db, 1, $h1, 102, 'snowflake', '2027-01-15', $now);
mt_same('snowflake', $st1['sticker'], 'neighbor leaves snowflake sticker');
$capErr = caught_api(fn () => Neighborhoods::leaveSticker($db, 1, $h1, 102, 'star', '2027-01-15', $now));
mt_ok($capErr !== null && $capErr->status === 429 && $capErr->errorCode === 'sticker_limit', 'second sticker same giver/house/day returns 429');
$st2 = Neighborhoods::leaveSticker($db, 1, $h1, 102, 'star', '2027-01-16', $now);
mt_same('star', $st2['sticker'], 'same giver can leave sticker next school day');
$st3 = Neighborhoods::leaveSticker($db, 1, $h1, 103, 'heart', '2027-01-15', $now);
$ownerView = Neighborhoods::listStickersForOwner($db, 1, 101);
mt_same(3, $ownerView['total'], 'owner sees all 3 stickers');
mt_same(
    ['snowflake' => 1, 'heart' => 1, 'star' => 1, 'cocoa' => 0, 'snowman' => 0, 'mitten' => 0, 'bell' => 0, 'sparkle' => 0],
    $ownerView['counts'],
    'owner counts match'
);
mt_ok(!isset($after['street']['lots'][0]['house']['sticker_count']), 'public street payload omits private sticker counts');

$phpSig = TicketSigner::signEventSig('test_only_hmac_placeholder_0123456789', 7, 3, 42, 1337, 1700000000, 180, 2);
mt_same(16, strlen($phpSig), 'TicketSigner::signEventSig emits 16-byte truncated HMAC-SHA256');
mt_same(15, TicketSigner::EVENT_KIND['KICK'], 'TicketSigner::EVENT_KIND matches canonical 1..15 table');

echo "- RtCalls flag gating, routes table, and controller responses\n";
$router = SnowDay\Core\Router::fromFolders(dirname(__DIR__, 2) . '/src');
$allRoutes = $router->all();
$expectedRtRoutes = [
    'POST /rt/ticket',
    'GET /me/class/people',
    'GET /neighborhoods',
    'GET /neighborhoods/{nid}',
    'GET /neighborhoods/{nid}/houses',
    'POST /neighborhoods/{nid}/claim',
    'POST /houses/move',
    'POST /houses/{house}/sticker',
    'GET /me/house/stickers',
    'POST /teacher/classes/{cid}/neighborhoods',
    'PATCH /teacher/classes/{cid}/neighborhoods/{nid}/layout',
    'POST /teacher/classes/{cid}/students/{sid}/house/move',
    'POST /teacher/classes/{cid}/mod',
];
foreach ($expectedRtRoutes as $rtName) {
    mt_ok(isset($allRoutes[$rtName]) && is_callable($allRoutes[$rtName]->handler), "route mounted: $rtName");
}
mt_ok(!method_exists(RtCalls::class, 'claimLot') && !method_exists(RtCalls::class, 'leaveSticker'), 'duplicate RtCalls claimLot/leaveSticker removed');

// Verify accounts_mode=off refuses mounted Rt routes before flag check (default config).
$app = make_app($pdo, $cfg);
$stuCaller = new Caller('student', 1, 101, 'student');
$offErr = caught_api(fn () => RtCalls::ticket(new Call($app, new Request('POST', '/rt/ticket'), [], [], $stuCaller, null, null)));
mt_ok($offErr !== null && $offErr->status === 503 && $offErr->errorCode === 'neighborhoods_off', 'neighborhoods=off blocks ticket');
$modOffErr = caught_api(fn () => RtCalls::mod(new Call($app, new Request('POST', '/teacher/classes/class0000001/mod'), ['cid' => 'class0000001'], ['all' => true, 'act' => 'eyes_up'], new Caller('staff', 2, 1, 'teacher', 'approved'), ['id' => 1], null)));
mt_ok($modOffErr !== null && $modOffErr->status === 503 && $modOffErr->errorCode === 'neighborhoods_off', 'neighborhoods=off blocks mod');
$peopleOffErr = caught_api(fn () => RtCalls::classPeople(new Call($app, new Request('GET', '/me/class/people'), [], [], $stuCaller, null, null)));
mt_ok($peopleOffErr !== null && $peopleOffErr->status === 503 && $peopleOffErr->errorCode === 'neighborhoods_off', 'neighborhoods=off blocks classPeople');

// Enable saved mode -> ticket and mod return 503 neighborhoods_saved; reads work.
$pdo->prepare("INSERT INTO app_kv (k, v, updated_at) VALUES ('flag.neighborhoods', 'saved', ?)")->execute([$now]);
$appSaved = make_app($pdo, $cfg);
$savedErr = caught_api(fn () => RtCalls::ticket(new Call($appSaved, new Request('POST', '/rt/ticket'), [], [], $stuCaller, null, null)));
mt_ok($savedErr !== null && $savedErr->status === 503 && $savedErr->errorCode === 'neighborhoods_saved', 'neighborhoods=saved blocks ticket with neighborhoods_saved');
$modSavedErr = caught_api(fn () => RtCalls::mod(new Call($appSaved, new Request('POST', '/teacher/classes/class0000001/mod'), ['cid' => 'class0000001'], ['all' => true, 'act' => 'eyes_up'], new Caller('staff', 2, 1, 'teacher', 'approved'), ['id' => 1], null)));
mt_ok($modSavedErr !== null && $modSavedErr->status === 503 && $modSavedErr->errorCode === 'neighborhoods_saved', 'neighborhoods=saved blocks mod with neighborhoods_saved');

// Enable live mode directly in SQLite app_kv
$pdo->prepare("UPDATE app_kv SET v = 'live' WHERE k = 'flag.neighborhoods'")->execute();
// Reset Flags cached rows via a fresh App instance
$appLive = make_app($pdo, $cfg);
$ticketRes = RtCalls::ticket(new Call($appLive, new Request('POST', '/rt/ticket'), [], ['neighborhood_id' => $s3['id'], 'vis' => 1], $stuCaller, null, null));
mt_same(200, $ticketRes->status, 'RtCalls::ticket succeeds when neighborhoods=live');
$tBody = json_decode($ticketRes->body, true);
mt_same(0, $tBody['vis'], 'RtCalls::ticket clamps student vis to 0');
$swapErr = caught_api(fn () => RtCalls::listStreets(new Call($appLive, new Request('GET', '/neighborhoods', [], ['class' => 'class0000001']), [], [], $stuCaller, null, null)));
mt_ok($swapErr !== null && $swapErr->status === 403, 'student cannot pass ?class= to switch classes');
$waitingErr = caught_api(fn () => RtCalls::listStreets(new Call($appLive, new Request('GET', '/neighborhoods'), [], [], new Caller('staff', 99, 1, 'teacher', 'pending'), null, null)));
mt_ok($waitingErr !== null && $waitingErr->status === 403, 'unapproved staff rejected with 403');
$peopleRes = RtCalls::classPeople(new Call($appLive, new Request('GET', '/me/class/people'), [], [], $stuCaller, null, null));
mt_same(200, $peopleRes->status, 'RtCalls::classPeople returns 200');
$pBody = json_decode($peopleRes->body, true);
mt_same(26, count($pBody['people']), 'classPeople returns 25 students + 1 staff');
mt_ok(!str_contains($peopleRes->body, 'q_grade') && !str_contains($peopleRes->body, 'email'), 'classPeople omits q_grade and email');
$people304 = RtCalls::classPeople(new Call($appLive, new Request('GET', '/me/class/people', ['If-None-Match' => $peopleRes->headers['ETag']]), [], [], $stuCaller, null, null));
mt_same(304, $people304->status, 'classPeople returns 304 on matching ETag');
$streetRes = RtCalls::getStreet(new Call($appLive, new Request('GET', '/neighborhoods/' . $s1['id']), ['nid' => (string) $s1['id']], [], $stuCaller, null, null));
mt_same(200, $streetRes->status, 'getStreet returns 200 with ETag');
$streetJson = json_decode($streetRes->body, true);
mt_ok(!array_key_exists('moved_at', $streetJson['lots'][1]['house']) && !array_key_exists('updated_at', $streetJson['lots'][1]['house']), 'getStreet omits other residents timestamps');
$street304 = RtCalls::getStreet(new Call($appLive, new Request('GET', '/neighborhoods/' . $s1['id'], ['If-None-Match' => $streetRes->headers['ETag']]), ['nid' => (string) $s1['id']], [], $stuCaller, null, null));
mt_same(304, $street304->status, 'getStreet returns 304 on matching ETag');
$staffCaller = new Caller('staff', 2, 1, 'teacher', 'approved');
$staffTicketRes = RtCalls::ticket(new Call($appLive, new Request('POST', '/rt/ticket'), [], ['neighborhood_id' => $s1['id'], 'vis' => 1], $staffCaller, ['id' => 1], null));
mt_same(200, $staffTicketRes->status, 'RtCalls::ticket succeeds for staff');
mt_same(1, json_decode($staffTicketRes->body, true)['vis'], 'RtCalls::ticket preserves vis=1 for approved class staff');
$layoutRes = RtCalls::setLayout(new Call($appLive, new Request('PATCH', '/teacher/classes/class0000001/neighborhoods/' . $s1['id'] . '/layout'), ['cid' => 'class0000001', 'nid' => (string) $s1['id']], ['layout_idx' => 1], $staffCaller, ['id' => 1], null));
mt_same(1, json_decode($layoutRes->body, true)['layout_idx'], 'RtCalls::setLayout switches layout');
$openRes = RtCalls::openStreet(new Call($appLive, new Request('POST', '/teacher/classes/class0000001/neighborhoods'), ['cid' => 'class0000001'], [], $staffCaller, ['id' => 1], null));
mt_same(201, $openRes->status, 'RtCalls::openStreet returns 201');
mt_same([5, 2], [json_decode($openRes->body, true)['seq'], json_decode($openRes->body, true)['layout_idx']], 'RtCalls::openStreet rotates street 5 to layout 5 % 3 = 2');
$modBadAct = caught_api(fn () => RtCalls::mod(new Call($appLive, new Request('POST', '/teacher/classes/class0000001/mod'), ['cid' => 'class0000001'], ['all' => true, 'act' => 'ban_forever'], $staffCaller, ['id' => 1, 'public_id' => 'class0000001'], null)));
mt_ok($modBadAct !== null && $modBadAct->status === 422, 'RtCalls::mod rejects unknown action');
$modAllFalseNoTarget = caught_api(fn () => RtCalls::mod(new Call($appLive, new Request('POST', '/teacher/classes/class0000001/mod'), ['cid' => 'class0000001'], ['all' => false, 'act' => 'kick'], $staffCaller, ['id' => 1, 'public_id' => 'class0000001'], null)));
mt_ok($modAllFalseNoTarget !== null && $modAllFalseNoTarget->status === 422, 'RtCalls::mod rejects all=false without student target');
$modAllFalseAllTarget = caught_api(fn () => RtCalls::mod(new Call($appLive, new Request('POST', '/teacher/classes/class0000001/mod'), ['cid' => 'class0000001'], ['all' => false, 'target' => 'all', 'act' => 'kick'], $staffCaller, ['id' => 1, 'public_id' => 'class0000001'], null)));
mt_ok($modAllFalseAllTarget !== null && $modAllFalseAllTarget->status === 422, 'RtCalls::mod rejects all=false with target=all');
$modAllTrueWithTarget = caught_api(fn () => RtCalls::mod(new Call($appLive, new Request('POST', '/teacher/classes/class0000001/mod'), ['cid' => 'class0000001'], ['all' => true, 'target' => 'stu000000001', 'act' => 'kick'], $staffCaller, ['id' => 1, 'public_id' => 'class0000001'], null)));
mt_ok($modAllTrueWithTarget !== null && $modAllTrueWithTarget->status === 422, 'RtCalls::mod rejects conflicting all=true with student target');
$modNoCfg = caught_api(fn () => RtCalls::mod(new Call($appLive, new Request('POST', '/teacher/classes/class0000001/mod'), ['cid' => 'class0000001'], ['cid' => 'class0000001', 'all' => true, 'act' => 'eyes_up', 'ttl' => 300], $staffCaller, ['id' => 1, 'public_id' => 'class0000001'], null)));
mt_ok($modNoCfg !== null && $modNoCfg->status === 503 && $modNoCfg->errorCode === 'rt_not_configured', 'RtCalls::mod fails closed with 503 rt_not_configured when relay internal URL/secret absent');

// Also verify App returns 503 accounts_off on default config before touching neighborhoods flag.
$appOff = new SnowDay\Core\App($cfg, $router, new class implements SnowDay\Core\Sessions {
    public function current(Request $request): ?Caller { return null; }
    public function csrfIsGood(Request $request, Caller $caller): bool { return true; }
});
(new ReflectionProperty(Db::class, 'pdo'))->setValue($appOff->db, $pdo);
$pdo->prepare("INSERT INTO app_kv (k, v, updated_at) VALUES ('flag.accounts_mode', 'off', ?)")->execute([$now]);
$rAccountsOff = $appOff->handle(new Request('GET', '/neighborhoods'));
mt_same(503, $rAccountsOff->status, 'App refuses GET /neighborhoods with 503 when accounts_mode=off');
mt_same('accounts_off', json_decode($rAccountsOff->body, true)['error']['code'] ?? '', 'error code is accounts_off');

mt_finish();

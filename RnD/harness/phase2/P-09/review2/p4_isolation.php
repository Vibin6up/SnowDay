<?php
/* P-09 second review: who may read and change what. Every route of the branch (POST /sync, GET /me/save,
   GET /teacher/classes/{cid}/live) x every kind of caller and state, through the whole App (routing, sessions, guards).
   Run: SNOWDAY_DEV_NAME=<instance> SD_CLONE=<checkout> php p4_isolation.php */
declare(strict_types=1);
require getenv('SD_CLONE') . '/server/tests/roster/helpers.php';
require_once getenv('SD_CLONE') . '/server/tests/sync/helpers.php';

$s = roster_school(1);
$s->flag('answers_upload', 'on');
sync_forget_limits($s);
$bad = 0;
$expect = function (string $what, $got, $want) use (&$bad): void {
    $ok = is_callable($want) ? $want($got) : $got === $want;
    $ok || $bad++;
    echo ($ok ? '  ok   ' : '  FAIL ') . $what . ': ' . json_encode($got) . ($ok ? '' : '   WANTED ' . (is_callable($want) ? '(a rule)' : json_encode($want))) . "\n";
};
$code = fn (array $r) => [$r['status'], $r['json']['error']['code'] ?? null];
$t1 = as_pad($s->person('rri-t1', 'teacher')); $t2 = as_pad($s->person('rri-t2', 'teacher'));
$ac = $t1->call('POST', '/teacher/classes', ['name' => 'Pine Room', 'grade' => 1, 'login_mode' => 'roster'])['json'];
$a = ['class' => $ac, 'at' => "/teacher/classes/{$ac['id']}", 'code' => $ac['code']]; $b = $t2->call('POST', '/teacher/classes', ['name' => 'Other Room', 'grade' => 3])['json'];
$cards = pasted($t1, $a['at'], "Ana Bee\nBen Cee");
echo 'cards: ' . json_encode(array_keys($cards)) . ' class ' . json_encode($ac['error'] ?? array_intersect_key($ac, ['id' => 1, 'code' => 1, 'login_mode' => 1])) . "\n";
$ana = array_values(array_filter(array_keys($cards), fn ($n) => str_starts_with($n, 'Ana')))[0]; $ben = array_values(array_filter(array_keys($cards), fn ($n) => str_starts_with($n, 'Ben')))[0];
$pic = new Pad(); $r = $pic->signIn($a['code'], $ana, $cards[$ana]['pictures']);
echo 'picture sign-in: ' . $r['status'] . ' ' . json_encode($r['json']['me']['user'] ?? $r['json']) . "\n";
$picId = $r['json']['me']['user']['id'] ?? null;
$g1 = as_pad($s->person('rri-s1')); $r = $g1->call('POST', '/me/class/join', ['code' => $a['code']]); echo 'google child joins the picture class: ' . json_encode($code($r)) . "\n";
if ($r['status'] !== 200) { $a2 = $t1->call('POST', '/teacher/classes', ['name' => 'Google Room', 'grade' => 3])['json']; $g1->call('POST', '/me/class/join', ['code' => $a2['code']]); }
$g2 = as_pad($s->person('rri-s2')); $g2->call('POST', '/me/class/join', ['code' => $b['code']]);
$me = fn (Pad $p) => $p->call('GET', '/me')['json'];
$idOf = fn (Pad $p) => $me($p)['user']['id'];
$now = fn () => (int) floor(microtime(true) * 1000);
$sync = function (Pad $p, ?string $account, array $events = [], array $more = []) use ($now) {
    return $p->call('POST', '/sync', $more + ['account' => $account, 'client_time' => $now(), 'events' => $events]);
};
$coin = fn (int $n = 3) => ['id' => uuid7(), 'seq' => 1, 't' => $now(), 'type' => 'coins', 'd' => ['amount' => $n, 'reason' => 'answer', 'place' => 'sled']];
$beat = fn (string $place = 'game', ?string $game = 'sled') => ['id' => uuid7(), 'seq' => 1, 't' => $now(), 'type' => 'session', 'd' => ['kind' => 'beat', 'place' => $place, 'game' => $game, 'secs' => 30]];
$ids = ['pic' => $picId, 'g1' => $idOf($g1), 'g2' => $idOf($g2)];
$uid = fn (string $pub) => (int) $s->row('SELECT id FROM users WHERE public_id = ?', [$pub])['id'];
$snapshot = fn (string $pub) => json_encode([$s->row('SELECT balance, rev FROM wallets WHERE user_id = ?', [$uid($pub)]), $s->row('SELECT COUNT(*) AS n FROM sync_events WHERE user_id = ?', [$uid($pub)]),
    $s->row('SELECT rev, look_json, porch_json FROM player_profiles WHERE user_id = ?', [$uid($pub)]), $s->row('SELECT COUNT(*) AS n FROM wallet_ledger WHERE user_id = ?', [$uid($pub)])]);

echo "== 1. each child syncs as itself (picture session and Google session)\n";
foreach (['pic' => $pic, 'g1' => $g1, 'g2' => $g2] as $n => $p) {
    $r = $sync($p, $ids[$n], [$coin(), $beat()], ['sections' => ['look' => ['rev' => 0, 'value' => ['hair' => $n]]]]);
    $expect("$n syncs", [$r['status'], $r['json']['account'] ?? null, $r['json']['wallet']['balance'] ?? null], [200, $ids[$n], 3]);
}
echo "== 2. a child names another child's account, in every place an id could go\n";
$before = [$snapshot($ids['g2']), $snapshot($ids['pic'])];
$expect('g1 sends with account = g2', $code($sync($g1, $ids['g2'], [$coin(50)])), [409, 'wrong_account']);
$expect('picture child sends with account = g1 (same class)', $code($sync($pic, $ids['g1'], [$coin(50)])), [409, 'wrong_account']);
$expect('g1 sends with account = picture child', $code($sync($g1, $ids['pic'], [$coin(50)])), [409, 'wrong_account']);
$r = $sync($g1, $ids['g1'], [$coin(7) + ['user_id' => $uid($ids['g2']), 'account' => $ids['g2']]], ['user' => $ids['g2'], 'user_id' => $uid($ids['g2']), 'uid' => $ids['g2'], 'sid' => $ids['g2'],
    'sections' => ['look' => ['rev' => 1, 'value' => ['hair' => 'x'], 'account' => $ids['g2'], 'user_id' => $uid($ids['g2'])]]]);
$expect('extra id fields are ignored; the reply is g1\'s own', [$r['status'], $r['json']['account'] ?? null], [200, $ids['g1']]);
$r = roster_app()->handle(new \SnowDay\Core\Request('GET', '/me/save', ['Host' => 'localhost', 'Cookie' => implode('; ', array_map(fn ($k, $v) => "$k=$v", array_keys($g1->cookies), $g1->cookies))], ['account' => $ids['g2'], 'user' => $ids['g2'], 'uid' => (string) $uid($ids['g2'])]));
$r = ['json' => json_decode($r->body, true)];      // with ?account=<g2>&user=<g2>&uid=<number> in the address
$expect('GET /me/save is the caller\'s own', $r['json']['account'] ?? null, $ids['g1']);
$expect('g2 and the picture child are untouched', [$snapshot($ids['g2']), $snapshot($ids['pic'])], $before);
$expect('account missing', $code($sync($g1, null)), [422, 'invalid']);
$expect('account empty text', $code($sync($g1, '')), [409, 'wrong_account']);
$expect('account in capitals', $code($sync($g1, strtoupper($ids['g1']))), [409, 'wrong_account']);

echo "== 3. the live view\n";
$liveA = $a['at'] . '/live'; $liveB = "/teacher/classes/{$b['id']}/live";
$r = $t1->call('GET', $liveA);
$expect('teacher 1, own class: status', $r['status'], 200);
$keys = []; foreach ($r['json']['students'] ?? [] as $row) { $keys = array_unique([...$keys, ...array_keys($row)]); }
$expect('  fields of a row', array_values($keys), fn ($k) => !array_diff($k, ['id', 'here_now', 'place', 'game', 'questions_today', 'coins', 'last_seen']));
$expect('  no name, no grade, no skill in the text', (bool) preg_match('/Ana|Bee|grade|level|skill|standard|display/i', $r['text']), false);
echo '    ' . substr($r['text'], 0, 400) . "\n";
$expect('teacher 1, the other class', $code($t1->call('GET', $liveB)), [404, 'not_found']);
$expect('teacher 2, class of teacher 1', $code($t2->call('GET', $liveA)), [404, 'not_found']);
$expect('teacher 1, the class by its inner number', $code($t1->call('GET', '/teacher/classes/' . $s->idOf($a['class']) . '/live')), [404, 'not_found']);
foreach (['g1' => $g1, 'pic' => $pic, 'g2' => $g2] as $n => $p) {
    $expect("child $n asks for live of class A", $code($p->call('GET', $liveA)), [403, 'forbidden']);
    $expect("child $n asks for live of class B", $code($p->call('GET', $liveB)), [403, 'forbidden']);
}
$expect('nobody signed in: live', $code((new Pad())->call('GET', $liveA)), [401, 'not_signed_in']);
$expect('nobody signed in: save', $code((new Pad())->call('GET', '/me/save')), [401, 'not_signed_in']);
$expect('nobody signed in: sync', $code($sync(new Pad(), $ids['g1'])), [401, 'not_signed_in']);
$parent = as_pad($s->person('rri-par', 'parent')); $pending = as_pad($s->person('rri-pend', 'teacher', ['approval' => 'pending']));
$expect('an approved parent: live of class A', $code($parent->call('GET', $liveA)), [404, 'not_found']);
$expect('a teacher who waits for approval: live', $code($pending->call('GET', $liveA)), [403, 'forbidden']);
$expect('a teacher who waits for approval: sync', $code($sync($pending, $idOf($pending))), [403, 'forbidden']);
$expect('a teacher who waits for approval: save', $code($pending->call('GET', '/me/save')), [403, 'forbidden']);
$owner = as_pad($s->person('rri-own', 'owner'));
echo '  (for the record) the owner asks for live of class A: ' . json_encode($code($owner->call('GET', $liveA))) . "\n";
// what a row shows when an old row of student_live holds words of the child's own
$s->run("UPDATE student_live SET place = 'my secret words', game_id = '<b>hi</b>' WHERE user_id = ?", [$uid($ids['pic'])]);
$r = $t1->call('GET', $liveA); $row = array_values(array_filter($r['json']['students'], fn ($x) => $x['id'] === $ids['pic']))[0] ?? null;
$expect('a stored place and game that are no ids come out as null', [array_key_exists('place', (array) $row) ? $row['place'] : 'missing', array_key_exists('game', (array) $row) ? $row['game'] : 'missing', $row['here_now'] ?? null], [null, null, true]);

echo "== 4. states\n";
// CSRF and cross-site
$p = new Pad(); [$p->cookies, $p->csrf] = [$g1->cookies, 'wrong'];
$expect('sync with a wrong CSRF value', $code($sync($p, $ids['g1'])), [403, 'forbidden']);
[$p->cookies, $p->csrf] = [$g1->cookies, $g2->csrf];
$expect('sync with another child\'s CSRF value', $code($sync($p, $ids['g1'])), [403, 'forbidden']);
// signed out
$old = new Pad(); [$old->cookies, $old->csrf] = [$g2->cookies, $g2->csrf];
$g2->call('POST', '/auth/logout', []);
$expect('g2 signed out: the old cookie, sync', $code($sync($old, $ids['g2'], [$coin()])), [401, 'not_signed_in']);
$expect('g2 signed out: the old cookie, save', $code($old->call('GET', '/me/save')), [401, 'not_signed_in']);
// suspended
$s->run("UPDATE users SET status = 'suspended' WHERE public_id = ?", [$ids['g1']]);
$r1 = $code($sync($g1, $ids['g1'], [$coin()])); $r2 = $code($g1->call('GET', '/me/save'));
$expect('a suspended child: sync and save', [$r1[0] >= 400, $r2[0] >= 400, $r1, $r2], fn ($g) => $g[0] && $g[1]);
$s->run("UPDATE users SET status = 'active' WHERE public_id = ?", [$ids['g1']]);
// a teacher whose approval was taken back
$s->run("UPDATE users SET approval = 'revoked' WHERE google_sub = 'seed-tc-rri-t2'");
$expect('a teacher whose approval was taken back: live of the own class', $code($t2->call('GET', $liveB))[0] >= 400, true);
$expect('... and sync', $code($sync($t2, $idOf($t2) ?? 'x'))[0] >= 400, true);
$s->run("UPDATE users SET approval = 'approved' WHERE google_sub = 'seed-tc-rri-t2'");
// removed child
$benPad = new Pad(); $r = $benPad->signIn($a['code'], $ben, $cards[$ben]['pictures']); $benId = $r['json']['me']['user']['id'];
$sync($benPad, $benId, [$coin(), $beat()]);
$r = $t1->call('POST', $a['at'] . "/students/$benId/remove", []); echo '  teacher removes Ben: ' . json_encode($code($r)) . "\n";
$r = $sync($benPad, $benId, [$coin()]);
$expect('the removed child sends with the old session', $r['status'] >= 400, true); echo '    ' . json_encode($code($r)) . "\n";
$r = $t1->call('GET', $liveA);
$expect('the removed child is not on the live view', in_array($benId, array_column($r['json']['students'] ?? [], 'id'), true), false);
// archived class
$r = $t1->call('POST', $a['at'] . '/archive', []); echo '  teacher archives class A: ' . json_encode($code($r)) . "\n";
$r = $t1->call('GET', $liveA); echo '  live of the archived class for its own teacher: ' . $r['status'] . ' rows ' . count($r['json']['students'] ?? []) . ' ' . json_encode($r['json']['error']['code'] ?? null) . "\n";
$expect('teacher 2 still cannot see it', $code($t2->call('GET', $liveA)), [404, 'not_found']);
$r = $sync($pic, $ids['pic'], [$coin()]); echo '  the picture child of the archived class sends: ' . json_encode($code($r)) . "\n";
$r = $t1->call('DELETE', $a['at'], []); echo '  teacher deletes class A: ' . json_encode($code($r)) . "\n";
$r = $t1->call('GET', $liveA); echo '  live of the deleted class for its own teacher: ' . $r['status'] . ' ' . json_encode($r['json']['error']['code'] ?? count($r['json']['students'] ?? [])) . "\n";
echo "\n" . ($bad ? "FAILED: $bad" : 'every isolation check held') . "\n";

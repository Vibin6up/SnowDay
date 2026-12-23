<?php
/* Many at the same moment, and 1,000 random sequences of paste, reset, sign-in, remove, take back and move against a small
   model of what should be true. */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

$s = roster_school(4);
$teacher = $s->person('t1', 'teacher');
$t = as_pad($teacher);
[$a, $b] = [picture_class($teacher), picture_class($teacher)];
$failed = fn (string $public) => (int) $s->row('SELECT r.failed_count FROM roster_credentials r JOIN users u ON u.id = r.user_id WHERE u.public_id = ?', [$public])['failed_count'];

echo "- the same moment\n";
$card = pasted($t, $a['at'], 'Tia Moon')['Tia M.'];
hold_limits();
$right = $wrong = 0;
for ($round = 0; $round < 5; $round++) {
    no_limits($s);
    $s->run('UPDATE roster_credentials SET failed_count = 0');
    $calls = [];
    for ($i = 0; $i < 12; $i++) {
        $p = new Browser($s->sites[0] . '/api/v1');
        $handle = $p->call('POST', '/auth/roster/names', ['code' => $a['code']])['json']['names'][0]['handle'];
        $p->cookies = ['sd' => 'none'];
        $calls[] = [$p, 'POST', '/auth/roster/sign-in', ['code' => $a['code'], 'handle' => $handle, 'pictures' => wrong($card['pictures'])]];
    }
    $got = array_count_values(array_map(fn ($r) => $r['status'], $s->together($calls)));
    $wrong += (int) ($got === [401 => 4, 423 => 8] || $got === [423 => 8, 401 => 4]);
    $right += (int) ($failed($card['id']) === 5);
}
same([5, 5], [$wrong, $right], 'twelve wrong tries at once from twelve browsers, five times over: always five looked at, then locked');
$n = $t->call('GET', $a['at'])['json']['students'];
$got = array_count_values(array_map(fn ($r) => $r['status'], $s->together(array_fill(0, 4, [$teacher, 'POST', "{$a['at']}/roster/paste", ['names' => "Ben Low\nAda Poe", 'students' => $n]]))));
ksort($got);
same([[201 => 1, 409 => 3], $n + 2], [$got, $t->call('GET', $a['at'])['json']['students']], 'the paste button pressed four times at once: one list');
$leaks = 0;
for ($round = 0; $round < 10; $round++) {
    no_limits($s);
    $card = cards($t, $a['at'])['Tia M.'];
    $t->call('POST', "{$a['at']}/students/{$card['id']}/roster/reset", []);
    $card = cards($t, $a['at'])['Tia M.'];
    $calls = [];
    for ($i = 0; $i < 3; $i++) {
        $p = new Browser($s->sites[0] . '/api/v1');
        $names = array_column($p->call('POST', '/auth/roster/names', ['code' => $a['code']])['json']['names'], 'handle', 'display_name');
        $p->cookies = ['sd' => 'none'];
        $calls[] = [$p, 'POST', '/auth/roster/sign-in', ['code' => $a['code'], 'handle' => $names['Tia M.'], 'pictures' => $card['pictures']]];
    }
    array_splice($calls, 1, 0, [[$teacher, 'POST', "{$a['at']}/students/{$card['id']}/roster/reset", []]]);
    $s->together($calls);
    $leaks += (int) $s->row('SELECT COUNT(*) AS n FROM sessions x JOIN users u ON u.id = x.user_id WHERE u.public_id = ? AND x.revoked_at IS NULL', [$card['id']])['n'];
}
same(0, $leaks, 'signing in with the old card during a reset, ten times: no session outlives it');

echo "- 1,000 random sequences\n";
$seed = (int) (getenv('ROSTER_SEED') ?: random_int(1, 1_000_000));
echo "      ROSTER_SEED=$seed\n";
mt_srand($seed);
$s->run("DELETE u FROM users u JOIN enrollments e ON e.user_id = u.id JOIN classes c ON c.id = e.class_id WHERE u.auth_type = 'roster' AND c.public_id IN (?, ?)", [$a['class']['id'], $b['class']['id']]);
$classes = [$a, $b];
$kids = [];                                     // public id => name, class (0, 1, or null = taken out of "last"), last, pictures, old, wrong
$wrongs = [];
$mistake = function (string $what, mixed $got) use (&$wrongs): void {
    $wrongs[] = $what . ': ' . substr((string) json_encode($got), 0, 200);
};
$expect = function (array $r, int $status, string $what) use ($mistake): array {
    $r['status'] === $status || $mistake("$what, wanted $status", [$r['status'], $r['text']]);
    return $r;
};
$did = [];
$length = [3, 3];
for ($i = 0; $i < 1000 && count($wrongs) < 5; $i++) {
    no_limits($s);
    for ($step = mt_rand(2, 4); $step > 0; $step--) {
        $in = array_keys(array_filter($kids, fn ($k) => $k['class'] !== null));
        $outside = array_keys(array_filter($kids, fn ($k) => $k['class'] === null));
        if (mt_rand(0, 9) === 0) {           // the teacher changes the number of pictures: only new cards follow
            $which = mt_rand(0, 1);
            $expect($t->call('PATCH', $classes[$which]['at'], ['pin_length' => $length[$which] = mt_rand(3, 4)]), 200, 'pin_length');
        }
        $act = count($in) < 5 ? 'paste' : ['paste', 'reset', 'right', 'right', 'wrong', 'wrong', 'wrong', 'old', 'remove', 'admit', 'move'][mt_rand(0, 10)];
        $c = mt_rand(0, 1);
        $here = count(array_filter($kids, fn ($k) => $k['class'] === $c));
        if (($act === 'paste' && $here >= 12) || ($act === 'admit' && !$outside)) {
            $act = 'remove';
        }
        $did[$act] = ($did[$act] ?? 0) + 1;
        if ($act === 'paste') {
            $names = implode("\n", array_map(fn () => ['Rivera, Maya', 'Rowe, Maya', 'Maya', 'Leo Kim', 'Zoe', 'Ana Diaz'][mt_rand(0, 5)], range(1, mt_rand(1, 3))));
            $r = $expect($t->call('POST', "{$classes[$c]['at']}/roster/paste", ['names' => $names, 'students' => $here]), 201, 'paste');
            $cards = array_column($t->call('GET', "{$classes[$c]['at']}/roster/cards")['json']['cards'], null, 'id');
            foreach ($r['json']['students'] ?? [] as $one) {
                $kids[$one['id']] = ['name' => $one['display_name'], 'class' => $c, 'last' => $c, 'pictures' => $cards[$one['id']]['pictures'], 'old' => null, 'wrong' => 0];
            }
            continue;
        }
        $id = $act === 'admit' ? $outside[mt_rand(0, count($outside) - 1)] : $in[mt_rand(0, count($in) - 1)];
        $k = &$kids[$id];
        $at = $classes[$k['last']]['at'] . "/students/$id";
        if ($act === 'reset') {
            $card = $expect($t->call('POST', "$at/roster/reset", []), 200, 'reset')['json']['card'];
            count($card['pictures']) === $length[$k['class']] || $mistake('a new card of the wrong length', $card);
            [$k['old'], $k['pictures'], $k['wrong']] = [$k['pictures'], $card['pictures'], 0];
            $s->row('SELECT s.id FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.public_id = ? AND s.revoked_at IS NULL LIMIT 1', [$id]) === [] || $mistake('a session after a reset', $id);
        } elseif ($act === 'remove') {
            $expect($t->call('DELETE', "$at/roster", []), 204, 'remove');
            $k['class'] = null;
        } elseif ($act === 'admit') {
            $expect($t->call('POST', "$at/admit", []), 200, 'admit');
            $k['class'] = $k['last'];
        } elseif ($act === 'move') {
            $expect($t->call('POST', "$at/move", ['to_class' => $classes[1 - $k['class']]['class']['id']]), 200, 'move');
            $k['class'] = $k['last'] = 1 - $k['class'];
        } else {
            $try = match ($act) {
                'right' => $k['pictures'],
                'old' => $k['old'] ?? $k['pictures'],
                'wrong' => wrong($k['pictures']),
            };
            // After moves two children of a class can have one name: find the handle by its place, as the list is sorted.
            $p = new Pad('10.0.' . mt_rand(0, 255) . '.' . mt_rand(1, 254));
            $list = $p->call('POST', '/auth/roster/names', ['code' => $classes[$k['class']]['code']])['json']['names'];
            $ids = array_column($t->call('GET', "{$classes[$k['class']]['at']}/roster")['json']['students'], 'id');
            count($list) === count($ids) || $mistake('the names are not the children of the class', [count($list), count($ids)]);
            $r = $p->call('POST', '/auth/roster/sign-in', ['code' => $classes[$k['class']]['code'], 'handle' => $list[array_search($id, $ids, true)]['handle'], 'pictures' => $try]);
            $good = $try === $k['pictures'];
            if ($k['wrong'] >= 5) {
                $expect($r, 423, 'a locked child');
            } elseif ($good) {
                $expect($r, 200, $act)['json']['me']['user']['id'] === $id || $mistake('signed in as somebody else', $r['text']);
                $k['wrong'] = 0;
            } else {
                $expect($r, ++$k['wrong'] === 5 ? 423 : 401, $act);
            }
        }
        unset($k);
    }
}
same([], $wrongs, 'every reply as the model says');
echo '      ' . json_encode($did) . ', ' . count($kids) . " children\n";
$rows = $s->admin->prepare("SELECT u.public_id, u.display_name, r.failed_count, r.pin_pictures, (SELECT COUNT(*) FROM wallets w WHERE w.user_id = u.id) AS wallets,
    (SELECT GROUP_CONCAT(c.public_id) FROM enrollments l JOIN classes c ON c.id = l.class_id WHERE l.user_id = u.id AND l.status = 'active') AS live
    FROM users u LEFT JOIN roster_credentials r ON r.user_id = u.id WHERE u.auth_type = 'roster' AND u.id IN (SELECT e.user_id FROM enrollments e JOIN classes c ON c.id = e.class_id WHERE c.public_id IN (?, ?))");
$rows->execute([$a['class']['id'], $b['class']['id']]);
$have = [];
foreach ($rows->fetchAll() as $r) {
    $have[$r['public_id']] = [$r['display_name'], $r['live'], (int) $r['failed_count'], $r['pin_pictures'] !== null, (int) $r['wallets']];
}
$want = array_map(fn ($k) => [$k['name'], $k['class'] === null ? null : $classes[$k['class']]['class']['id'], $k['wrong'], true, 1], $kids);
ksort($have);
ksort($want);
ok($have === $want, 'the tables hold what the model holds: one wallet, one set of pictures, one class at most', array_slice(array_diff_assoc(array_map(json_encode(...), $have), array_map(json_encode(...), $want)), 0, 3));
$now = [];
foreach ($classes as $c) {
    $now += array_column($t->call('GET', "{$c['at']}/roster/cards")['json']['cards'], 'pictures', 'id');
}
$should = array_map(fn ($k) => $k['pictures'], array_filter($kids, fn ($k) => $k['class'] !== null));
ksort($now);
ksort($should);
ok($now === $should, 'and every card shows the pictures the child has');
same(0, (int) $s->row('SELECT COUNT(*) AS n FROM roster_credentials r LEFT JOIN users u ON u.id = r.user_id WHERE u.id IS NULL OR u.role <> \'student\'')['n'], 'no pictures without a child');

echo "- a class deleted for good\n";
$t->call('POST', "{$a['at']}/archive", []);
$t->call('DELETE', $a['at'], ['confirm' => 'Pine Room']);
$left = fn () => (int) $s->row("SELECT COUNT(*) AS n FROM users u JOIN roster_credentials r ON r.user_id = u.id WHERE u.auth_type = 'roster' AND u.public_id IN ('" . implode("','", array_keys($kids)) . "')")['n'];
$been = (int) $s->row('SELECT COUNT(*) AS n FROM enrollments e JOIN classes c ON c.id = e.class_id WHERE c.public_id = ?', [$b['class']['id']])['n'];
same($been, $left(), 'takes its children with it, except those who have been in the other class');
$t->call('POST', "{$b['at']}/archive", []);
$t->call('DELETE', $b['at'], ['confirm' => 'Pine Room']);
same(0, $left(), 'and the other class takes the rest: no account, no pictures');

finish();

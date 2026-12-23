<?php
/* Undo at the same moment as sign-ins with the linked Google account: does a session of that account outlive the undo?
   The sign-in finds the child by the Google id without holding the child's row, and makes its session afterwards
   (SignIn::googleReply -> Accounts::enter -> SignIn::finish), while the undo holds the row, ends the sessions it can see and lets go.

   ROUNDS=60 EACH=7 php d_undo_race.php      EACH: sign-ins of the Google account sent together with each undo (1 = one at a time) */
declare(strict_types=1);
require __DIR__ . '/common.php';

$t = $s->person('t1', 'teacher');
['at' => $at, 'code' => $code] = picture_class($t, ['login_mode' => 'both']);
$cards = pasted($t, $at, "Maya Rowe\nLeo Kim");
$mid = $cards['Maya R.']['id'];
$uid = (int) $at_($mid)['id'];
$rounds = (int) (getenv('ROUNDS') ?: 60);
$each = (int) (getenv('EACH') ?: 7);

/** All at the same moment, spread over the web servers, keeping the session cookie each reply sets. */
$together = function (array $calls) use ($s): array {
    $multi = curl_multi_init();
    $all = [];
    foreach ($calls as $i => [$who, $method, $path, $body]) {
        $site = $s->sites[$i % count($s->sites)];
        $c = curl_init("$site/api/v1$path");
        curl_setopt_array($c, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_HEADER => true, CURLOPT_TIMEOUT => 60, CURLOPT_POSTFIELDS => json_encode($body ?: new stdClass()),
            CURLOPT_HTTPHEADER => ['Content-Type: application/json', "Origin: $site", "X-SD-CSRF: $who->csrf", 'Cookie: ' . implode('; ', array_map(fn ($k, $v) => "$k=$v", array_keys($who->cookies), $who->cookies)), 'Expect:']]);
        curl_multi_add_handle($multi, $c);
        $all[] = $c;
    }
    do {
        curl_multi_exec($multi, $running);
        curl_multi_select($multi, 0.1);
    } while ($running);
    return array_map(function ($c): array {
        $text = (string) curl_multi_getcontent($c);
        preg_match('/^Set-Cookie: sd=([0-9a-f]{64})/mi', $text, $m);
        return ['status' => curl_getinfo($c, CURLINFO_RESPONSE_CODE), 'sd' => $m[1] ?? null];
    }, $all);
};

$outlived = 0;
$shown = 0;
$seen = [];
for ($round = 0; $round < $rounds; $round++) {
    $s->run("DELETE FROM rate_limits WHERE bucket LIKE 'join:%' OR bucket LIKE 'auth_google%'");
    $s->run("UPDATE users SET auth_type = 'roster', google_sub = NULL, email_hmac = NULL, email_domain = NULL WHERE id = ?", [$uid]);
    $s->run('DELETE FROM google_links WHERE user_id = ?', [$uid]);
    $s->run('DELETE FROM sessions WHERE user_id = ?', [$uid]);
    $m = new Pad();
    $m->signIn($code, 'Maya R.', $cards['Maya R.']['pictures']);
    $who = $person("race$round", 'Leo', 'Kim');
    $ask($m, $who);
    $t->call('POST', "$at/students/$mid/google-link/{$link($mid)['public_id']}/approve", []);
    $calls = [];
    for ($i = 0; $i < $each; $i++) {
        $b = new Browser($s->sites[$i % count($s->sites)] . '/api/v1');
        $b->cookies = ['sd' => 'none'];
        $calls[] = [$b, 'POST', '/auth/google', ['credential' => $token($b, $who)]];
        if ($i === intdiv($each, 2)) {
            $calls[] = [$t, 'DELETE', "$at/students/$mid/google-link", []];
        }
    }
    $rs = $together($calls);
    $undone = $at_($mid)['google_sub'] === null && $link($mid) === [];
    // Which of the Google account's sessions still reads the child's account, now that the undo is through?
    $alive = 0;
    $can = null;
    foreach ($rs as $r) {
        if ($r['sd'] === null) {
            continue;
        }
        $b = new Browser($s->sites[0] . '/api/v1');
        $b->cookies = ['sd' => $r['sd']];
        $me = $b->call('GET', '/me');
        if ($me['status'] === 200 && ($me['json']['user']['id'] ?? '') === $mid) {
            $alive++;
            $can ??= [$me['json']['user']['display_name'], 'class' => $me['json']['class']['name'] ?? null, 'asks for the link state' => $b->call('GET', '/me/google-link')['json']];
        }
    }
    $key = ($undone ? 'undone' : 'not undone') . ", $alive of the Google account's sessions alive";
    $seen[$key] = ($seen[$key] ?? 0) + 1;
    if ($undone && $alive > 0) {
        $outlived++;
        $shown++ < 2 && note("round $round: after the undo a session of the Google account is signed in as", [$can, "the teacher's list says google" => $rows($t, $at)[$mid]['google'],
            'the pictures session from before' => $m->call('GET', '/me')['status']]);
    }
    $s->run('DELETE FROM users WHERE google_sub = ? AND id <> ?', [$who['sub'], $uid]);
}
note('what was seen', $seen);
finding($outlived > 0, "in $outlived of $rounds rounds a session made by the Google account was still signed in as the child after the teacher's undo");
echo "\ndone\n";

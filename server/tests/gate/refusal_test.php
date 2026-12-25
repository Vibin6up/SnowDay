<?php
/* THE GATE. Nobody can reach what they should not: every call of the server's own route table, as every kind of caller, against the
   table in expect/. When this is red on the day of a lesson, the class plays as guests.
   Usage: SNOWDAY_DEV_NAME=<name> php server/tests/gate/refusal_test.php [--only=/teacher/classes]
   For each call: a row must exist; every caller gets the status the row says, also dead and stolen-looking sessions; a refused
   call changes nothing and names nobody; a good reply has only the names the row lists; no address, no other child, no internal
   number, in the headers either; nothing that tells a child their level; ids swapped with somebody else's; the anti-forgery header missing, wrong or
   somebody else's; another site; another content type; too big; other methods and "_method"; and accounts switched off. Last, the server is broken on purpose: a 500 says one plain sentence. */
declare(strict_types=1);
require __DIR__ . '/World.php';
require __DIR__ . '/Audience.php';

use SnowDay\Core\{Route, Router};

$started = microtime(true);
$only = getopt('', ['only:'])['only'] ?? '';
$w = new World();
$router = Router::fromFolders(dirname(__DIR__, 2) . '/src');
$routes = $router->all();
$expect = [];
foreach (glob(__DIR__ . '/expect/*.php') ?: [] as $file) {
    foreach (require $file as $name => $row) {
        isset($expect[$name]) && throw new LogicException("$name has two rows");
        $expect[$name] = $row;
    }
}

$found = [];
$fail = function (string $route, string $what) use (&$found): void {
    $found[$route][] = $what;
};

// ---------- helpers ----------

/** {a} {a2} {b}: class ids; {student} and so on: people's ids */
$fill = function (mixed $v) use (&$fill): mixed {
    if (is_array($v)) {
        return array_map($fill, $v);
    }
    return is_string($v) ? preg_replace_callback('/^\{(\w+)\}$/D', fn ($m) => World::pid(in_array($m[1], ['a', 'a2', 'b'], true) ? "class $m[1]" : $m[1]), $v) : $v;
};
$usual = ['cid' => '{a}', 'sid' => '{student}', 'uid' => '{waiting}'];
$address = function (string $pattern, array $ids) use ($fill, $usual): string {
    return preg_replace_callback('/\{(\w+)\}/', fn ($m) => rawurlencode((string) $fill($ids[$m[1]] ?? $usual[$m[1]] ?? (string) World::ROW)), $pattern);
};

/** Every name in a reply, with dots. */
$names = function (mixed $v, string $at = '') use (&$names): array {
    $out = [];
    foreach (is_array($v) ? $v : [] as $k => $one) {
        $here = ltrim("$at." . (is_int($k) ? '[]' : $k), '.');
        $out[$here] = true;
        $out += $names($one, $here);
    }
    return $out;
};
$notListed = function (array $r, string $keys) use ($names): array {
    $list = preg_split('/\s+/', trim($keys), -1, PREG_SPLIT_NO_EMPTY);
    $open = array_map(fn ($k) => substr($k, 0, -1), array_filter($list, fn ($k) => str_ends_with($k, '.*')));
    return array_values(array_filter(array_keys($names($r['json'])), fn ($name) => !in_array($name, $list, true)
        && !array_filter($open, fn ($o) => str_starts_with($name, $o))));
};

$catalog = json_decode((string) file_get_contents(dirname(__DIR__, 2) . '/catalog.json'), true);
$levelWords = array_unique(array_filter([...array_column($catalog['skills'], 'id'), ...array_column($catalog['skills'], 'name'), ...array_column($catalog['skill_standards'], 'standard_code')]));
/** What in a reply tells the level of a child's questions (D60, D73). */
$sent = [];                                         // a refusal may name the field that was sent
$level = function (array $r, array $row) use ($levelWords, $names, &$sent): array {
    $found = [];
    foreach (array_keys($names($r['json'])) as $name) {
        $last = basename(str_replace('.', '/', $name));
        if ($last !== 'appearance_grade' && !(str_starts_with($name, 'error.fields.') && in_array($last, $sent, true)) && !(($row['picks_grade'] ?? false) && $name === 'error.fields.grade')
            && preg_match('/grade|level|standard|skill_|^skill$|strand|mastery|^band$|theta|subject_mode/i', $last)) {
            $found[] = "the name \"$name\"";
        }
    }
    foreach ($levelWords as $word) {
        // Whole words only: "Add" is not in "Address".
        preg_match('/(?<![\w.])' . preg_quote($word, '/') . '(?![\w])/iu', $r['text']) && $found[] = "\"$word\"";
    }
    if (preg_match('/\bgrade[ _-]?[1-5]\b|\b[1-5](st|nd|rd|th)[ -]grade|\b(above|below|on)[ -](grade|level)\b/i', $r['text'], $m)) {
        $found[] = "\"$m[0]\"";
    }
    return $found;
};

/** Every header a reply may carry. A new one is looked at by a person first, as every new name in a body is. */
$headersAllowed = ['cache-control', 'x-litespeed-cache-control', 'content-security-policy', 'cross-origin-resource-policy', 'x-content-type-options', 'x-frame-options', 'referrer-policy',
    'content-type', 'x-request-id', 'set-cookie', 'etag', 'retry-after', 'host', 'date', 'connection', 'content-length',
    'content-disposition'];                          // a file's name: its kind and its dates (reports_test.php)

/** What every reply must have, whatever it says. */
$shape = function (array $r) use ($names, $headersAllowed): array {
    $h = $r['headers'];
    $wrong = [];
    ($h['cache-control'] ?? '') === 'no-store' || $wrong[] = 'without Cache-Control: no-store';
    ($h['x-content-type-options'] ?? '') === 'nosniff' || $wrong[] = 'without nosniff';
    $new = array_diff(array_keys($h), $headersAllowed);
    $new && $wrong[] = 'with a header nobody has looked at: ' . implode(', ', $new);
    // Random, so that it says nothing about who asked or how many there are.
    preg_match('/^[0-9a-f]{12}$/D', $h['x-request-id'] ?? '') || $wrong[] = 'X-Request-Id is not 12 random signs: ' . ($h['x-request-id'] ?? 'missing');
    foreach (explode("\n", $h['set-cookie'] ?? '') as $line) {
        $line === '' || preg_match('/^sd(_nonce|_mail|_pad)?=[A-Za-z0-9._~-]*; Path=\/[a-z0-9\/]*; HttpOnly; SameSite=(Lax|Strict)(; Max-Age=\d+)?$/D', $line) || $wrong[] = "with an odd cookie: $line";
    }
    if ($r['status'] === 0 || $r['status'] >= 500 && !in_array($r['json']['error']['code'] ?? '', ['maintenance', 'accounts_off', 'neighborhoods_off', 'neighborhoods_saved', 'rt_not_configured', 'rt_unavailable'], true)) {
        $wrong[] = 'the server broke';
    }
    if ($r['status'] >= 400 && $r['text'] !== '' && array_diff(array_map(fn ($n) => preg_replace('/^error\.fields\..+/', 'error.fields', $n), array_keys($names($r['json']))),
        ['error', 'error.code', 'error.message', 'error.retry_after', 'error.fields'])) {
        $wrong[] = 'not in the one error shape';
    }
    return $wrong;
};
$say = fn (array $r): string => $r['status'] . (isset($r['json']['error']['code']) ? " {$r['json']['error']['code']}" : '');

/** The names of query and body fields the server's code reads anywhere, and the usual ones somebody would try. */
$tries = ['user', 'user_id', 'uid', 'id', 'sid', 'student', 'student_id', 'child', 'public_id', 'as', 'class', 'class_id', 'cid', 'to', 'for', 'account', 'owner'];
foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator(dirname(__DIR__, 2) . '/src', FilesystemIterator::SKIP_DOTS)) as $file) {
    preg_match_all('/(?:->query|->body)\s*\[\s*[\'"](\w+)[\'"]|->(?:text|number|choice)\(\s*[\'"](\w+)[\'"]/', (string) file_get_contents((string) $file), $m);
    $tries = [...$tries, ...array_filter([...$m[1], ...$m[2]])];
}
$tries = array_values(array_unique($tries));

// ---------- the table and the server ----------

$waiting = [];
foreach (array_diff_key($expect, $routes) as $name => $row) {
    if (isset($row['coming'])) {
        $waiting[$row['coming']][] = $name;
        continue;
    }
    $fail($name, 'has a row in expect/ but the server has no such call. Take the row out');
}

$order = ['teacher', 'student_new', 'student', 'owner', 'waiting', 'pre', 'signed_out', ...array_keys($w->callers)];
$done = 0;
foreach ($routes as $name => $route) {
    /** @var Route $route */
    if ($only !== '' && !str_contains($name, $only)) {
        continue;
    }
    $done++;
    $row = $expect[$name] ?? null;
    if ($row === null) {
        $guess = Audience::guess($route->access);
        $fail($name, "NO ROW: nobody has said who may do this. To start with, in expect/<area>.php:\n        '$name' => ['for' => '$guess'," . ($route->changesThings() ? " 'body' => []," : '') . " 'keys' => '...'],");
        $row = ['for' => $guess === 'nobody has said' ? 'site owner, fresh' : $guess, 'new' => true];
    }
    $new = isset($row['new']);
    $who = Audience::table($row['for']);
    $changes = $route->changesThings();
    $path = $address($route->pattern, $row['ids'] ?? []) . (isset($row['query']) ? "?{$row['query']}" : '');
    $before = $row['before'] ?? null;
    $ready = function () use ($w, $before): void {
        $w->back();
        $before && $before($w);
    };
    $bodyFor = function (string $caller) use ($row, $w, $fill, $changes): array {
        $b = $row['body'] ?? [];
        $b = $b instanceof Closure ? $b($w, $caller) : ['body' => $b];
        return [$changes ? $fill($b['body']) : null, isset($b['cookie']) ? ['cookie' => $b['cookie']] : []];
    };
    $may = array_keys(array_filter($who, fn ($status) => $status === 0));
    $but = $row['but'] ?? [];
    $best = null;
    foreach ($order as $caller) {
        if (in_array($caller, $may, true) && !isset($but[$caller])) {
            $best = $caller;
            break;
        }
    }
    $check = function (array $r, string $caller, string $how) use ($w, $fail, $name, $shape, $level, $row, $changes): void {
        foreach ($shape($r) as $wrong) {
            $fail($name, "as $caller$how: $wrong ({$r['status']})");
        }
        // A refusal names nobody. A child, and somebody not signed in, never learns a level.
        $also = $row['also_for'][$caller] ?? $row['also'] ?? [];
        $leaks = $w->leaks($r, $caller, $r['status'] < 400 || $r['status'] === 409 ? $also : [], str_contains($name, '{cid}'), ($row['pictures'] ?? false) && $r['status'] < 300);
        if ($leaks) {
            $fail($name, "as $caller$how: the reply ({$r['status']}) has " . implode(', ', array_slice(array_unique($leaks), 0, 4)));
        }
        if (in_array($caller, [...Audience::NOBODY, 'pre', ...Audience::STUDENTS], true) || ($row['projector'] ?? false)) {
            $told = $level($r, $row);
            $told && $fail($name, "as $caller$how: the reply tells the level of the questions: " . implode(', ', array_slice(array_unique($told), 0, 4)));
        }
    };

    // 1. Everybody who may not.
    $ready();
    $state = $w->state();
    $unchanged = function (string $after) use ($w, &$state, $fail, $name): void {
        $is = $w->state();
        if ($is !== $state) {
            $diff = [...array_diff($is, $state), ...array_diff($state, $is)];
            $fail($name, "$after: refused, but something changed all the same: " . implode(' | ', array_unique(array_map(fn ($l) => explode(' ', $l)[0], $diff))));
            $state = $is;
        }
    };
    foreach ($who as $caller => $status) {
        if ($status !== 0) {
            [$body] = ($row['body'] ?? null) instanceof Closure ? [[]] : $bodyFor($caller);
            $r = $w->send($route->method, $path, $caller, $body);
            $r['status'] === $status || $fail($name, "as $caller: {$say($r)}, must be $status");
            $check($r, $caller, '');
        }
    }
    $unchanged('callers who may not');

    // 2. Everybody who may: the reply has what the row lists and nothing else.
    foreach ($may as $caller) {
        $changes && $ready();
        [$body, $more] = $bodyFor($caller);
        $r = $w->send($route->method, $path, $caller, $body, $more);
        $want = $but[$caller] ?? $row['ok'] ?? 200;
        if (!$new && $r['status'] !== $want) {
            $fail($name, "as $caller: {$say($r)}, must be $want");
        }
        $check($r, $caller, '');
        foreach ($r['status'] < 300 ? $row['has'] ?? [] : [] as $there) {
            str_contains($r['text'], World::pid($there)) || $fail($name, "as $caller: $there is not in the reply, so it proves nothing about who else could be");
        }
        if (!$new && $r['status'] < 300) {
            $adult = !in_array($caller, [...Audience::NOBODY, 'pre', ...Audience::STUDENTS], true);
            $extra = $notListed($r, $row['keys'] . ($adult ? ' ' . ($row['keys_adult'] ?? '') : '') . (str_starts_with($caller, 'owner') && str_contains($name, '/settings') ? ' site.* site' : ''));
            $extra && $fail($name, "as $caller: the reply has names that no row lists: " . implode(', ', array_slice($extra, 0, 6)));
        }
    }

    if ($best !== null) {
        // 3. Another site, another kind of body, too much of it. For every call that changes something, signed in or not.
        $ready();
        $state = $w->state();
        if ($changes) {
            [$body, $more] = $bodyFor($best);
            $state = $w->state();
            $try = function (string $how, int $want, array $change, array|string|null $send) use ($w, $route, $path, $best, $more, $fail, $name, $say, $check): void {
                $r = $w->send($route->method, $path, $best, $send, $change + $more);
                $r['status'] === $want || $fail($name, "as $best, $how: {$say($r)}, must be $want");
                $check($r, $best, ", $how");
            };
            $try('from another site', 403, ['origin' => 'https://evil.example'], $body);
            $try('from the same name on another port', 403, ['origin' => 'http://localhost:1'], $body);
            $try('without saying from where', 403, ['origin' => null], $body);
            $try('from "null"', 403, ['origin' => 'null'], $body);
            $try('sent across sites, as the browser says', 403, ['headers' => ['Sec-Fetch-Site: cross-site']], $body);
            $try('as text/plain', 400, ['type' => 'text/plain'], $body);
            $try('as a web form', 400, ['type' => 'application/x-www-form-urlencoded'], 'a=1&confirm=yes');
            $try('without a type', 400, ['type' => null], $body);
            $try('with a list for a body', 400, [], '[1]');
            $try('with broken JSON', 400, [], '{"a":');
            $try('too big', 413, [], '{"a":"' . str_repeat('x', $route->maxBody) . '"}');
            if ($row['for'] !== 'everybody') {
                // 4. The anti-forgery header.
                $try('without X-SD-CSRF', 403, ['csrf' => null], $body);
                $try('with a made-up X-SD-CSRF', 403, ['csrf' => str_repeat('0', 64)], $body);
                $try("with somebody else's X-SD-CSRF", 403, ['csrf' => $w->callers[$best === 'teacher_other' ? 'teacher' : 'teacher_other']['csrf']], $body);
            }
            $unchanged('another site, body or X-SD-CSRF');
        }

        // 5. Other methods, and the old ways to ask for one.
        $known = array_map(fn ($r) => $r->method, array_filter($routes, fn ($r) => $r->pattern === $route->pattern));
        $first = array_values($known)[0] === $route->method;
        foreach ($first ? array_diff(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'TRACE', 'PROPFIND'], $known) : [] as $method) {
            if ($router->find($method, $path) !== null) {
                continue;               // /owner/users/find is also /owner/users/{uid} for PATCH, which has its own row
            }
            $as = array_values($known)[0];
            $r = $w->send($method, $path, $best, $method === 'GET' ? null : ['_method' => $as], ['headers' => ["X-HTTP-Method-Override: $as", "X-HTTP-Method: $as"]]);
            in_array($r['status'], [404, 405, 501], true) || $fail($name, "$method on this address, as $best: {$say($r)}, must be 404");
        }
        if ($route->method === 'GET') {
            foreach (['DELETE', 'PATCH', 'POST'] as $method) {
                $headers = ['headers' => ["X-HTTP-Method-Override: $method", "X-HTTP-Method: $method", "X-Method-Override: $method"]];
                $r = $w->send('GET', $path . (isset($row['query']) ? '&' : '?') . "_method=$method", $best, null, $headers);
                if ($r['status'] === 422 && isset($r['json']['error']['fields']['_method'])) {
                    $r = $w->send('GET', $path, $best, null, $headers);         // a call that refuses every name it does not know (the reports): then the headers alone
                }
                $new || $r['status'] === ($row['ok'] ?? 200) || $fail($name, "GET that says it is $method, as $best: {$say($r)}, must be the plain GET");
            }
        }
        $unchanged('other methods');
    }

    // 6. Ids in the address that belong to somebody else, or to nothing. The same answer for all, so nobody can try ids out.
    preg_match_all('/\{(\w+)\}/', $route->pattern, $m);
    foreach ($m[1] as $id) {
        foreach ($may as $caller) {
            if (isset($but[$caller])) {
                continue;
            }
            $not = match ($id) {
                'cid' => ['{b}', '{student}', (string) World::id('class a')],
                'sid' => ['{student_other}', '{student_new}', '{teacher}', '{a}', (string) World::id('student')],
                'uid' => ['{a}', (string) World::id('student')],
                default => ['{student}', '{a}'],
            };
            $said = [];
            // A call may say "that request is gone" for any id of the right shape, as long as it says it for all of them.
            $gone = $row['gone'][$id] ?? null;
            foreach ([...$not, ...($row['theirs'][$id] ?? []), 'nosuchthing1', '0', '-1', '99999999999999999999', '1%20OR%201=1', "x'", '..', '%2e%2e', '*', 'null'] as $other) {
                $ids = [$id => '@@'] + ($row['ids'] ?? []);
                $there = str_replace('%40%40', $fill($other), $address($route->pattern, $ids));
                $r = $w->send($route->method, $there, $caller, $changes ? $bodyFor($caller)[0] : null);
                $r['status'] === 404 || $r['status'] === $gone || $fail($name, "as $caller with {" . $id . "} = $other: {$say($r)}, must be 404");
                if ($gone === null || $r['status'] === $gone) {
                    $said[$r['text']] = true;
                } elseif (preg_match('/^[a-z0-9]{12}$/D', $fill($other))) {
                    $said['(404)'] = true;                          // the shape of an id, but another answer than "gone"
                }
                $check($r, $caller, " with {" . $id . "} = $other");
            }
            count($said) === 1 || $fail($name, "as $caller: not every wrong {" . $id . '} gets the same answer, so ids can be tried out');
        }
    }
    if (str_contains($route->pattern, '{uid}') && str_ends_with(Audience::guess($route->access), 'fresh')) {
        $r = $w->send($route->method, $address($route->pattern, ['uid' => '{owner}']), 'owner', $bodyFor('owner')[0]);
        in_array($r['status'], [403, 404, 409], true) || $fail($name, "as owner on the owner's own account: {$say($r)}, must be refused");
    }
    // Class B's child under class A, and the other way round, as each one's teacher: done above for A; here for B.
    if (str_contains($route->pattern, '{sid}')) {
        $r = $w->send($route->method, $address($route->pattern, ['cid' => '{b}', 'sid' => '{student}']), 'teacher_other', $bodyFor('teacher_other')[0]);
        $r['status'] === 404 || $fail($name, "as teacher_other, own class but a child of class A: {$say($r)}, must be 404");
        $check($r, 'teacher_other', ', own class but a child of class A');
    }
    $unchanged('ids of somebody else');

    // 7. Ids in the body.
    foreach ($row['swap'] ?? [] as [$body, $status]) {
        foreach ($may as $caller) {
            $r = $w->send($route->method, $path, $caller, $fill($body));
            $r['status'] === $status || $fail($name, "as $caller with " . json_encode($body) . ": {$say($r)}, must be $status");
            $check($r, $caller, ' with ' . json_encode($body));
        }
    }
    $unchanged("somebody else's ids in the body");

    // 8. Somebody else's ids in fields and queries the caller has no business with, in the address and in the body: another child's,
    // another class's, as public id and as number. The answer and everything that changed must be the same as without them.
    $names8 = array_values(array_diff($tries, explode(' ', $row['own'] ?? ''), array_keys((array) ($changes && !($row['body'] ?? null) instanceof Closure ? $row['body'] ?? [] : []))));
    $theirs8 = ['{classmate}', '{student_other}', '{b}', '{a2}', (string) World::id('classmate'), (string) World::id('class b')];
    foreach (array_intersect(['student', 'student_new', 'teacher'], $may) as $caller) {
        if ($row['for'] === 'everybody') {
            continue;
        }
        $strip = fn (string $text): string => (string) preg_replace('/"(server_time|left_s|(idle_)?expires_at|asked_at|approved_at|created_at|archived_at|csrf|code|ticket|id|pictures|badge)":("[^"]*"|\d+|\[[^\]]*\])/', '', $text);      // new or random each time
        $once = function (array $extra) use ($row, $changes, $ready, $w, $route, $path, $caller, $bodyFor, $strip): array {
            $changes && $ready();
            [$body, $more] = $bodyFor($caller);
            $query = $extra ? (isset($row['query']) ? '&' : '?') . http_build_query($extra) : '';
            $r = $w->send($route->method, $path . $query, $caller, $changes ? $extra + (array) $body : null, $more);
            // New rows and codes are random, so only what is not is compared: who is in which class, whose settings, whose account.
            $state = $changes ? preg_replace('/"(token_hash|csrf_secret|public_id|join_code|code_hash|created_at|updated_at|joined_at|ended_at|revoked_at|archived_at|code_rotated_at|purge_after|grade_locked_at|seen_at|occurred_at|started_at|acquired_at|unlocked_at|id)":("[^"]*"|\d+)/', '',
                array_filter($w->state(), fn ($l) => preg_match('/^(users|classes|class_staff|class_settings|enrollments|student_\w+|class_skill_rules|wallets|wallet_ledger|inventory|player_profiles) /', $l))) : [];
            return [$r, $strip($r['text']), $state];
        };
        [$r0, $text0, $state0] = $once([]);
        $changes && $ready();
        $untouched = $changes ? $w->state() : [];
        $judge = function (array $extra, string $how) use (&$sent, $once, $r0, $text0, $state0, $untouched, $w, $check, $caller, $fail, $name, $say, $changes): bool {
            [$r, $text, $state] = $once($extra);
            $sent = array_keys($extra);
            $check($r, $caller, $how);
            $sent = [];
            if ($r['status'] >= 400) {
                !$changes || $w->state() === $untouched || $fail($name, "as $caller$how: refused, but something changed all the same");
                return $r0['status'] >= 400;                // refused as a whole: then each field alone
            }
            if ($r['status'] !== $r0['status'] || $text !== $text0) {
                $fail($name, "as $caller$how: another answer than without it ({$say($r)})");
            } elseif ($state !== $state0) {
                $diff = array_unique(array_map(fn ($l) => explode(' ', $l)[0], [...array_diff($state, $state0), ...array_diff($state0, $state)]));
                $fail($name, "as $caller$how: something else changed than without it: " . implode(', ', $diff));
            }
            return true;
        };
        foreach ($theirs8 as $value) {
            $value = $fill($value);
            $all = true;
            foreach (array_chunk($names8, 12) as $some) {               // some calls take 1 KB only
                $all = $judge(array_fill_keys($some, $value), " with $value in " . implode(', ', $some)) && $all;
            }
            if (!$all && $caller !== 'teacher' && in_array($value, [World::pid('classmate'), World::pid('class b'), (string) World::id('class b')], true)) {
                foreach ($names8 as $field) {
                    $judge([$field => $value], " with $field=$value");
                }
            }
        }
    }

    // 9. Accounts switched off, or maintenance: nothing answers but what the game needs to start.
    if ($best !== null) {
        $w->back();
        foreach (['accounts_mode' => 'off', 'maintenance' => 'on'] as $flag => $value) {
            $w->db->exec("REPLACE INTO app_kv VALUES ('flag.$flag', '$value', UTC_TIMESTAMP())");
            $r = $w->send($route->method, $path, $best, $changes ? [] : null);
            $w->db->exec($flag === 'accounts_mode' ? "UPDATE app_kv SET v = 'optional' WHERE k = 'flag.accounts_mode'" : "DELETE FROM app_kv WHERE k = 'flag.maintenance'");
            $lives = $flag === 'maintenance' ? ['GET /health'] : ['GET /health', 'GET /bootstrap', 'POST /client-errors'];
            ($r['status'] === 503) !== in_array($name, $lives, true) || $fail($name, "with $flag $value: {$say($r)}");
        }
    }
    if (!isset($found[$name])) {
        printf("ok    %-62s for: %s\n", $name, $row['for']);
    } else {
        foreach ($found[$name] as $i => $what) {
            echo $i === 25 ? 'FAIL  ... and ' . (count($found[$name]) - 25) . " more\n" : ($i < 25 ? "FAIL  $name: $what\n" : '');
        }
    }
}
foreach (array_diff_key($found, $routes) as $name => $list) {
    echo "FAIL  $name: " . implode('; ', $list) . "\n";
}

// ---------- does the look at the replies itself work? A number by chance is no leak; the same number anywhere on purpose is one ----------
$id = World::id('pictures_b');
$hex = fn (int $n): string => substr("a{$id}bc" . str_repeat('0123456789abcdef', 4), 0, $n);         // random looking, with the number in it
$reply = fn (array $error = [], array $headers = [], array $more = []): array => ['status' => 403, 'headers' => $headers + ['x-request-id' => $hex(12), 'content-type' => 'application/json; charset=utf-8'],
    'json' => $j = $more + ['error' => $error + ['code' => 'forbidden', 'message' => 'You cannot do that here.']], 'text' => json_encode($j)];
$chance = [$reply(), $reply([], ['etag' => '"' . $hex(16) . '"']), $reply([], ['set-cookie' => "__Host-sd={$hex(64)}; Path=/; HttpOnly\n__Host-sd_nonce=1800000000.{$hex(64)}; Path=/"]), $reply([], [], ['me' => ['csrf' => $hex(64)]]), $reply([], [], ['nonce' => $hex(32)]),
    $reply([], [], ['names' => [['handle' => $hex(30)]]])];
same(array_fill(0, count($chance), []), array_map(fn ($r) => $w->leaks($r, 'waiting'), $chance), 'seven digits by chance in a random value (request id, session, csrf, nonce, handle, fingerprint) are no leak');
$real = [
    'the message' => $reply(['message' => "Child $id is not yours."]), 'a word of the message' => $reply(['message' => "u$id"]), 'the code' => $reply(['code' => "no_$id"]), 'retry_after' => $reply(['retry_after' => $id]), 'a field' => $reply(['fields' => ['sid' => "$id"]]),
    'the name of a field' => $reply(['fields' => ["s$id" => 'x']]), 'a deep value' => $reply([], [], ['a' => [['b' => ['id' => $id]]]]), 'the request id' => $reply([], ['x-request-id' => "req-$id"]), 'the request id, filled up' => $reply([], ['x-request-id' => sprintf('%012d', $id)]),
    'another header' => $reply([], ['location' => "/teach/#$id"]), 'an etag' => $reply([], ['etag' => "\"$id\""]), 'a cookie' => $reply([], ['set-cookie' => "__Host-sd=$id; Path=/"]), 'an unknown cookie' => $reply([], ['set-cookie' => "who={$hex(64)}; Path=/"]),
    'an etag that begins with it' => $reply([], ['etag' => "\"{$id}abcdef012\""]), 'an etag that begins with it, digits behind' => $reply([], ['etag' => "\"{$id}0123456ab\""]), 'csrf that ends with it' => $reply([], [], ['me' => ['csrf' => str_repeat('b', 56) . "9$id"]]), 'an etag that ends with it' => $reply([], ['etag' => "\"abcdef012$id\""]), 'a session that begins with it' => $reply([], ['set-cookie' => '__Host-sd=' . $id . str_repeat('a', 57) . '; Path=/']),
    'csrf' => $reply([], [], ['me' => ['csrf' => "$id"]]), 'a handle' => $reply([], [], ['names' => [['handle' => "u-$id"]]]), 'a random name on another value' => $reply([], [], ['token_of' => $hex(64)]),
    'beside a random value that holds it too' => $reply(['message' => "x$id"], ['x-request-id' => $hex(12)]), 'text that is no JSON' => ['json' => null, 'text' => "oops $id"] + $reply(),
];
$missed = array_keys(array_filter($real, fn ($r) => $w->leaks($r, 'waiting') === []));
same([], $missed, 'and a real one is caught in each of ' . count($real) . ' places');

// ---------- the test sign-in exists on a developer's computer only ----------
$values = require "$w->folder/config.php";
foreach (['staging', 'production'] as $env) {
    file_put_contents("$w->folder/$env.php", '<?php return ' . var_export(['env' => $env, 'origins' => ['https://game.gate-school.example'], 'cookie' => ['secure' => true]] + $values, true) . ';');
    exec('SNOWDAY_CONFIG=' . escapeshellarg("$w->folder/$env.php") . ' ' . escapeshellarg(PHP_BINARY) . ' -r ' . escapeshellarg('require ' . var_export(dirname(__DIR__, 2) . '/src/autoload.php', true)
        . '; echo implode("\n", array_keys(SnowDay\Core\Router::fromFolders(' . var_export(dirname(__DIR__, 2) . '/src', true) . ')->all()));'), $lines, $code);
    $good = $code === 0 && !in_array('POST /auth/test', $lines, true) && count($lines) >= count($routes) - 1;
    ok($good, "the test sign-in does not exist on $env", $lines);
    $lines = [];
}

// ---------- when the server itself breaks: one plain sentence, and nothing of its inside ----------
$plain = SnowDay\Core\ApiError::of('server_error')->response()->body;
$odd = 'SELECT gate_secret FROM users WHERE id = 7700021 in /home/kid/snowday-app/src/Core/Db.php';
$app = new SnowDay\Core\App($w->config, new Router(array_map(fn ($kind, $break) => new Route('GET', "/gate/$kind", 'none', $break, always: true), ['sql', 'type', 'plain', 'json'], [
    fn ($call) => $call->app->db->all('SELEC gate_secret FROM users'), fn ($call) => strlen([]), fn () => throw new RuntimeException($odd), fn () => throw new JsonException($odd)])), new SnowDay\Core\NoSessions());
foreach (['sql', 'type', 'plain', 'json'] as $kind) {
    $r = $app->handle(new SnowDay\Core\Request('GET', "/gate/$kind"));
    ok($r->status === 500 && $r->body === $plain && World::innards(json_encode($r->headers)) === [], "a call that breaks ($kind) answers with the one plain sentence", [$r->status, $r->body]);
}
$w->back();
$w->break();
$broke = 0;
foreach ($routes as $name => $route) {
    $row = $expect[$name] ?? null;
    if ($row === null || !$route->changesThings() || ($only !== '' && !str_contains($name, $only)) || ($row['body'] ?? null) instanceof Closure) {
        continue;
    }
    $caller = array_values(array_intersect($order, array_keys(array_filter(Audience::table($row['for']), fn ($s) => $s === 0)), array_diff($order, array_keys($row['but'] ?? []))))[0];
    if (isset($row['before'])) {
        $w->unbreak();
        $w->back();
        $row['before']($w);
        $w->break();
    }
    $r = $w->send($route->method, $address($route->pattern, $row['ids'] ?? []), $caller, $fill($row['body'] ?? []));
    $broke += (int) ($r['status'] === 500);
    $isRtUnconf = $r['status'] === 503 && ($r['json']['error']['code'] ?? '') === 'rt_not_configured';
    if (($r['status'] >= 500 && $r['text'] !== $plain && !$isRtUnconf) || World::innards($r['text'] . implode("\n", $r['headers']))) {
        $found[$name][] = $what = "when the database breaks, as $caller: the reply ({$r['status']}) is not the plain sentence: " . mb_substr($r['text'], 0, 160);
        echo "FAIL  $name: $what\n";
    }
}
$w->unbreak();
$only === '' && ok($broke >= 10, "the database broke under $broke calls, and each said only that something went wrong", $broke);

foreach ($waiting as $package => $names_) {
    echo "note  $package is not merged yet: " . count($names_) . " rows wait for their calls\n";
}
$n = array_sum(array_map(count(...), $found));
$GLOBALS['bad'] += $n;
printf("\n%d calls of the server, %d rows, %d kinds of caller, %d requests in %.0f s: %s\n", $done, count(array_intersect_key($expect, $routes)), count($w->callers), $w->calls, microtime(true) - $started,
    $n ? "$n FAILURES in " . count($found) . ' calls. Nobody plays signed in until this is green' : 'nobody reaches what they should not');
finish();

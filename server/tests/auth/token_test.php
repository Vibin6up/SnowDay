<?php
/* Google's token and keys, and the names made from it. Needs the local copy for the key cache. */
declare(strict_types=1);
require __DIR__ . '/helpers.php';

use SnowDay\Auth\{FixedKeys, GoogleKeys, Identity, IdToken, Names, Nonce};
use SnowDay\Core\{Db, PrivateConfig};

putenv('SNOWDAY_CONFIG=' . test_config_path());
$config = PrivateConfig::load(dirname(__DIR__, 2), '');
$db = new Db($config);
$google = new PretendGoogle('k1', 'k2');
$stranger = new PretendGoogle('k1');
$fixed = new FixedKeys($google->keySet());
$now = time();
$check = fn (string $token, ?callable $spend = null, ?int $at = null): string => refusal(
    fn () => IdToken::check($token, CLIENT_ID, $fixed, $spend ?? fn ($n) => $n === 'n', $at ?? time()));

echo "- tokens\n";
same('', $check($google->token('n')), 'a good token passes');
same('', $check($google->token('n', [], [], 'k2')), 'also with the other key');
same('', $check($google->token('n', ['iss' => 'accounts.google.com'])), 'also with the short issuer');
$good = $google->token('n');
[$h, $c, $s] = explode('.', $good);
$swap = PretendGoogle::b64(json_encode(['sub' => 'somebody-else'] + json_decode(IdToken::decode($c), true)));
$pem = $fixed->pem('k1');
$hs = PretendGoogle::b64('{"alg":"HS256","kid":"k1"}');
$bytes = IdToken::decode($s);
$bytes[9] = chr(ord($bytes[9]) ^ 1);
foreach ([
    'signed by somebody else with the same key id' => $stranger->token('n'),
    'changed after signing' => "$h.$swap.$s",
    'one bit of the signature changed' => "$h.$c." . PretendGoogle::b64($bytes),
    'no signature' => "$h.$c.",
    'alg none' => PretendGoogle::b64('{"alg":"none","kid":"k1"}') . ".$c.",
    'alg HS256 with the public key as the secret' => "$hs.$c." . PretendGoogle::b64(hash_hmac('sha256', "$hs.$c", $pem, true)),
    'an unknown key id' => $google->token('n', [], ['kid' => 'k9']),
    'no key id' => $google->token('n', [], ['kid' => null]),
    'a "crit" header' => $google->token('n', [], ['crit' => ['x']]),
    'another audience' => $google->token('n', ['aud' => 'other.apps.googleusercontent.com']),
    'a list of audiences' => $google->token('n', ['aud' => [CLIENT_ID]]),
    'no audience' => $google->token('n', ['aud' => null]),
    'another issuer' => $google->token('n', ['iss' => 'https://accounts.google.com.evil.test']),
    'no end' => $google->token('n', ['exp' => null]),
    'an end that is text' => $google->token('n', ['exp' => '9999999999']),
    'made in the future' => $google->token('n', ['iat' => $now + 120]),
    'no sub' => $google->token('n', ['sub' => null]),
    'a sub with odd letters' => $google->token('n', ['sub' => "1\n2"]),
    'not a token' => 'hello', 'two parts' => "$h.$c", 'four parts' => "$good.x", 'nothing' => '..', 'odd letters' => 'ä.ö.ü',
] as $what => $token) {
    same('bad_token', $check($token), "$what: bad_token");
}
same('token_expired', $check($google->token('n', ['exp' => $now - 1])), 'an old token: token_expired');
same('token_expired', $check($good, null, $now + 3601), 'the same token an hour later');
same('', $check($google->token('n', ['iat' => time() + 30])), 'a clock half a minute ahead is fine');
same('nonce_mismatch', $check($google->token('other')), 'another nonce');
same('nonce_mismatch', $check($google->token('n', ['nonce' => null])), 'no nonce');
foreach ([false, null, 'true', 1] as $v) {
    same('email_unverified', $check($google->token('n', ['email_verified' => $v])), 'email_verified ' . json_encode($v) . ' is refused');
}
$asked = false;
$check($stranger->token('n'), function () use (&$asked): bool {
    return $asked = true;
});
$check($google->token('n', ['exp' => $now - 1]), function () use (&$asked): bool {
    return $asked = true;
});
ok(!$asked, 'a forged or old token does not use up the nonce');

echo "- the one-time number\n";
$nonces = new Nonce($config, $db);
[$n, $cookie] = $nonces->make($now);
[$n2, $cookie2] = $nonces->make($now);
ok(!str_contains($cookie, $n), 'the cookie does not show the number');
same(false, $nonces->spend($n, $cookie2, $now), "another browser's cookie");
same(false, $nonces->spend($n, '', $now), 'no cookie');
same(false, $nonces->spend($n, ($now + 9999) . substr($cookie, 10), $now), 'a cookie with a later end written in');
same(false, $nonces->spend($n, $cookie, $now + 300), 'after five minutes');
same([true, false], [$nonces->spend($n, $cookie, $now), $nonces->spend($n, $cookie, $now)], 'works once');
$db->run("UPDATE app_kv SET updated_at = '2020-01-01 00:00:00' WHERE k LIKE 'nonce.%'");
$nonces->spend($n2, $cookie2, $now);
same(1, (int) $db->one("SELECT COUNT(*) AS n FROM app_kv WHERE k LIKE 'nonce.%'")['n'], 'old used numbers are cleared away');
$db->run("DELETE FROM app_kv WHERE k LIKE 'nonce.%'");

echo "- Google's keys\n";
$kept = $db->one("SELECT v, updated_at FROM app_kv WHERE k = 'google.certs'");
$db->run("DELETE FROM app_kv WHERE k = 'google.certs'");
$calls = 0;
$page = json_encode((new PretendGoogle('old'))->keySet());
$away = false;
$fetch = function (string $url) use (&$calls, &$page, &$away): array {
    $calls++;
    return $away ? throw new RuntimeException('away') : [$page, 7200];
};
$ask = fn (string $kid, int $at) => (new GoogleKeys($db, $fetch, $at))->pem($kid);
ok($ask('old', $now) !== null && $calls === 1, 'fetched the first time');
ok($ask('old', $now + 7000) !== null && $calls === 1, 'then kept as long as Google allows');
ok($ask('old', $now + 7201) !== null && $calls === 2, 'then fetched again');
same([null, 2], [$ask('made-up', $now + 7210), $calls], 'an unknown id right after a fetch does not ask Google');
$page = json_encode((new PretendGoogle('old', 'new'))->keySet());
ok($ask('new', $now + 7300) !== null && $calls === 3, 'a new key is found by its unknown id');
$away = true;
ini_set('error_log', '/dev/null');
ok($ask('old', $now + 7300 + 8000) !== null, 'while Google is away, known keys go on for a day');
same('maintenance', refusal(fn () => $ask('old', $now + 7300 + 7200 + 86401)), 'and not longer');
$away = false;
$page = '{"keys": []}';
same('maintenance', refusal(fn () => $ask('old', $now + 200000)), 'an empty list is not believed');
ini_restore('error_log');
$weak = openssl_pkey_get_details(openssl_pkey_new(['private_key_bits' => 1024, 'private_key_type' => OPENSSL_KEYTYPE_RSA]))['rsa'];
same([], FixedKeys::pems(['keys' => [['kid' => 'w', 'kty' => 'RSA', 'n' => PretendGoogle::b64($weak['n']), 'e' => 'AQAB'], ['kid' => 'x', 'kty' => 'EC'], 'junk']]),
    'weak and foreign keys are left out');
$db->run("DELETE FROM app_kv WHERE k = 'google.certs'");
if ($kept) {
    $db->run("INSERT INTO app_kv (k, v, updated_at) VALUES ('google.certs', ?, ?)", array_values($kept));
}

echo "- which domain counts\n";
// Gmail addresses have six letters or more, so these belong to nobody.
$who = fn (array $c) => Identity::fromClaims($c + ['sub' => 's', 'given_name' => 'Maya'], $config);
same('student.school.example', $who(['email' => '123@Student.School.example', 'hd' => 'school.example'])->domain, 'a school address in a Workspace');
same('gmail.com', $who(['email' => 'a@gmail.com'])->domain, 'Gmail');
same(null, $who(['email' => 'a@student.school.example'])->domain, 'a school address without a Workspace proves nothing');
ok($who(['email' => ' A@Gmail.com'])->fingerprint === Identity::fingerprintOf('a@gmail.com', $config), 'the fingerprint ignores capitals');
ok(!str_contains(json_encode($who(['email' => 'a.b@gmail.com'])->toArray()), '@') && !str_contains(json_encode($who(['email' => 'a.b@gmail.com'])->toArray()), 'a.b'),
    'what is kept during the role question has no part of the address');
same('bad_token', refusal(fn () => $who(['email' => 'nothing'])), 'an address without @');

echo "- names\n";
foreach ([['Maya', 'Rivera', 'Maya R.'], ['MAYA', 'RIVERA', 'Maya R.'], ['maya', 'de la cruz', 'Maya D.'], ['Mary Jane', 'Watson', 'Mary Jane W.'],
    ['Maya 2031', '', 'Maya'], ['Maya J', 'Rivera', 'Maya R.'], ['Maya (Grade 3)', 'Rivera', 'Maya R.'], ['Maya', '1234567', 'Maya'], ['José', 'Ñandú', 'José Ñ.'],
    ['D’Andre', "O'Neil", "D'Andre O."], ['Anne-Marie', 'Smith', 'Anne-Marie S.'], ['Christopherson-Bartholomew', 'X', 'Christopherson X.'],
    ['Harshit', 'Patel', 'Harshit P.'], ['Dick', 'Grayson', 'Dick G.'], ['Nazia', 'Khan', 'Nazia K.'], ['', '', 'Sam B.', 'Sam Lee Brown']] as $case) {
    same([$case[2], 'google'], Names::fromGoogle($case[0], $case[1], $case[3] ?? null), "\"$case[0]\" \"$case[1]\" is \"$case[2]\"");
}
foreach (['123456', '', '   ', 'Fuck', 'F-u-c-k', 'Fuuuck', 'Shít', '<b>Maya</b>', "Z\u{0351}\u{0351}\u{0351}\u{0351}a", '😀', '../..', 'maya@school.example', null, ['x']] as $given) {
    [$name, $source] = Names::fromGoogle($given, 'Rivera', null);
    ok($source === 'auto' && preg_match('/^[A-Z][a-z]+ [A-Z][a-z]+$/D', $name) === 1 && Names::clean($name) === $name, json_encode($given) . " becomes a snow name ($name)");
}
same([null, null, 'Big Mike', 'Maya'], [Names::clean(str_repeat('a', 25)), Names::clean('Maya!'), Names::clean(' Big  Mike '), Names::clean('maya')], "the filter for a teacher's typing");

finish();

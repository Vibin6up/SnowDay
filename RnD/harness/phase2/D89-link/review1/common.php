<?php
/* Security review 1 of D89/D94 (picture login for every child, Google tied to a picture login).
   Shared start for the attack scripts. They use the branch's own test helpers, so run them from a clone of the branch:

     SNOWDAY_DEV_NAME=<your-instance> SD_REPO=/path/to/clone php a_takeover.php

   The instance must be up and seeded (python3 server/dev.py up; seed). Made-up names and *.example domains only.
   Each script prints what it saw; lines that start with "FINDING" are the ones the report is built on. */
declare(strict_types=1);

$repo = getenv('SD_REPO') ?: exit("set SD_REPO to a clone of the branch\n");
require "$repo/server/tests/auth/helpers.php";

$google = new PretendGoogle('k1');
$dir = sys_get_temp_dir() . '/snowday-rev-' . bin2hex(random_bytes(6));
mkdir($dir, 0700);
register_shutdown_function(fn () => exec('rm -rf ' . escapeshellarg($dir)));
file_put_contents("$dir/config.php", '<?php return ' . var_export(['google_client_id' => CLIENT_ID, 'google_keys' => $google->keySet(), 'owner_email' => 'boss@example.test'] + require test_config_path(), true) . ';');
putenv("SNOWDAY_CONFIG=$dir/config.php");
require "$repo/server/tests/roster/helpers.php";

use SnowDay\Auth\Identity;

$s = roster_school(4);
$wipe = function () use ($s): void {
    $s->admin->exec("DELETE FROM users WHERE google_sub LIKE 'rev-%'");
    $s->admin->exec("DELETE FROM app_kv WHERE k LIKE 'nonce.%'");
    $s->admin->exec("DELETE FROM rate_limits WHERE bucket LIKE 'auth_google%'");
    $s->admin->exec("DELETE FROM domain_rules WHERE note = 'rev-test'");
};
$wipe();
register_shutdown_function($wipe);
$clean = function () use ($s): void {
    steady();
    no_limits($s);
    $s->run("DELETE FROM rate_limits WHERE bucket LIKE 'join:%' OR bucket LIKE 'auth_google%'");
};
$clean();
$at_ = fn (string $public) => $s->row('SELECT * FROM users WHERE public_id = ?', [$public]);
$link = fn (string $public) => $s->row('SELECT l.* FROM google_links l JOIN users u ON u.id = l.user_id WHERE u.public_id = ?', [$public]);
/** A Google account. Gmail unless said otherwise. */
$person = fn (string $n, string $given = 'Maya', string $family = 'Rivera', ?string $hd = null, ?string $email = null) =>
    ['sub' => "rev-$n", 'email' => $email ?? "private-$n@" . ($hd ?? 'gmail.com'), 'hd' => $hd, 'given_name' => $given, 'family_name' => $family];
$token = fn (Browser|Pad $b, array $who) => $google->token($b->call('POST', '/auth/nonce', [])['json']['nonce'], $who);
$ask = fn (Browser|Pad $b, array $who) => $b->call('POST', '/me/google-link', ['credential' => $token($b, $who)]);
$enter = function (array $who) use ($token): array {
    $p = new Pad();
    $r = $p->call('POST', '/auth/google', ['credential' => $token($p, $who)]);
    return [$r['status'], $r['json']['me']['user']['id'] ?? $r['json']['error']['code'] ?? $r['json']['state'] ?? null, $p, $r];
};
$rows = fn (Browser|Pad $who, string $at) => array_column($who->call('GET', "$at/google-links")['json']['students'], null, 'id');
$rule = fn (string $domain, string $outcome, ?string $pattern = null, int $priority = 0) =>
    $s->run("INSERT INTO domain_rules (domain, local_pattern, outcome, priority, note, created_at) VALUES (?, ?, ?, ?, 'rev-test', UTC_TIMESTAMP())", [$domain, $pattern, $outcome, $priority]);
$fp = fn (string $email) => Identity::fingerprintOf($email, roster_app()->config);

function note(string $what, mixed $got = null): void
{
    echo '      ' . $what . ($got === null ? '' : '   ' . json_encode($got, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)) . "\n";
}

function finding(bool $isOne, string $what, mixed $got = null): void
{
    echo ($isOne ? 'FINDING ' : 'held    ') . $what . ($got === null ? '' : '   ' . json_encode($got, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)) . "\n";
}

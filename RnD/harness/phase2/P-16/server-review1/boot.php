<?php
/* Shared start for the P-16 server review attack scripts.
   Run:  SNOWDAY_DEV_NAME=<your-instance> P16_SERVER=/path/to/clone/server php <script>.php
   Uses the branch's own test helpers (a pretend Google, a browser with cookies, the admin connection).
   Only *.example / *.test names. Everything it makes is removed when the script ends (Office does that). */
declare(strict_types=1);
$server = getenv('P16_SERVER') ?: exit("set P16_SERVER to the clone's server/ folder\n");
require "$server/tests/owner/helpers.php";

const YES = ['adult' => true, 'consent_version' => 1];

/** Print one observation: what was tried, and what came back. */
function note(string $what, mixed $got): void
{
    echo str_pad($what, 78) . ' => ' . json_encode($got, JSON_UNESCAPED_SLASHES) . "\n";
}

/** A new person through the pretend Google. Returns the browser. $claims replaces token claims. */
function arrive(Office $o, string $name, string $email, ?string $hd, array $claims = []): Browser
{
    $b = $o->browser();
    $b->google($o->google, $claims + ['sub' => "seed-ow-$name", 'email' => $email, 'hd' => $hd]);
    return $b;
}

/** Sign in, answer the role question, and say what the account became. */
function says(Office $o, string $name, string $answer, string $email, ?string $hd, array $claims = []): array
{
    $b = arrive($o, $name, $email, $hd, $claims);
    if (brief($b->last) !== [200, 'needs_role']) {
        $u = $o->user($name);
        return $u ? ['existing/auto', $u['role'], $u['approval']] : brief($b->last);
    }
    $offered = $b->last['json']['answers'];
    $b->call('POST', '/auth/role', ['answer' => $answer] + ($answer === 'no' ? [] : YES));
    $u = $o->user($name);
    return $u ? [$u['role'], $u['approval'], 'offered' => $offered] : [...brief($b->last), 'offered' => $offered];
}

function plant(Office $o, string $domain, string $outcome, ?string $pattern = null, bool $approves = false, int $priority = 0): int
{
    $o->run('INSERT INTO domain_rules (domain, local_pattern, outcome, priority, created_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP())', [$domain, $pattern, $outcome, $priority]);
    $id = (int) $o->admin->lastInsertId();
    $approves && $o->run('INSERT INTO domain_rule_approves VALUES (?, UTC_TIMESTAMP())', [$id]);
    return $id;
}

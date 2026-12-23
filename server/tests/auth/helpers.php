<?php
/* For the sign-in tests: a pretend Google that signs tokens with a key made on the spot. */
declare(strict_types=1);
require_once __DIR__ . '/../lib.php';

const CLIENT_ID = 'test-client.apps.googleusercontent.com';

final class PretendGoogle
{
    /** @var array<string,OpenSSLAsymmetricKey> */
    private array $keys = [];

    public function __construct(string ...$kids)
    {
        foreach ($kids as $kid) {
            $this->keys[$kid] = openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
        }
    }

    public static function b64(string $raw): string
    {
        return rtrim(strtr(base64_encode($raw), '+/', '-_'), '=');
    }

    /** What Google would publish. */
    public function keySet(): array
    {
        $out = [];
        foreach ($this->keys as $kid => $key) {
            $rsa = openssl_pkey_get_details($key)['rsa'];
            $out[] = ['kid' => $kid, 'kty' => 'RSA', 'alg' => 'RS256', 'use' => 'sig', 'n' => self::b64($rsa['n']), 'e' => self::b64($rsa['e'])];
        }
        return ['keys' => $out];
    }

    /** A token. $change replaces claims (null takes one out), $head the header. */
    public function token(string $nonce, array $change = [], array $head = [], string $kid = 'k1'): string
    {
        $claims = array_filter($change + ['iss' => 'https://accounts.google.com', 'aud' => CLIENT_ID, 'sub' => 'test-1', 'email' => 'maya@school.example', 'hd' => 'school.example',
            'email_verified' => true, 'given_name' => 'Maya', 'family_name' => 'Rivera', 'nonce' => $nonce, 'iat' => time(), 'exp' => time() + 3600],
            fn ($v) => $v !== null);
        $text = self::b64(json_encode($head + ['alg' => 'RS256', 'kid' => $kid, 'typ' => 'JWT'])) . '.' . self::b64(json_encode($claims));
        openssl_sign($text, $signature, $this->keys[$kid], OPENSSL_ALGO_SHA256);
        return "$text." . self::b64($signature);
    }
}

/** A browser with a cookie jar, for one site. */
final class Browser
{
    /** @var array<string,string> */
    public array $cookies = [];
    public string $csrf = '';
    /** @var array<string,mixed> the last reply */
    public array $last = [];

    public function __construct(private readonly string $api, private readonly array $headers = [])
    {
    }

    public function call(string $method, string $path, ?array $body = null, ?array $headers = null): array
    {
        $headers ??= $this->csrf === '' ? [] : ["X-SD-CSRF: $this->csrf"];
        if ($this->cookies) {
            $headers[] = 'Cookie: ' . implode('; ', array_map(fn ($k, $v) => "$k=$v", array_keys($this->cookies), $this->cookies));
        }
        $r = http($method, $this->api . $path, $body, [...$this->headers, ...$headers]);
        foreach (explode("\n", $r['headers']['set-cookie'] ?? '') as $line) {
            if (!preg_match('/^([^=]+)=([^;]*)(.*)$/', $line, $m)) {
                continue;
            }
            if ($m[2] === '' || str_contains($m[3], 'Max-Age=0')) {
                unset($this->cookies[$m[1]]);
            } else {
                $this->cookies[$m[1]] = $m[2];
            }
        }
        $this->csrf = $r['json']['csrf'] ?? $r['json']['me']['csrf'] ?? $this->csrf;
        return $this->last = $r;
    }

    public function nonce(): string
    {
        return $this->call('POST', '/auth/nonce', [])['json']['nonce'] ?? '';
    }

    /** The whole way: a number, Google's reply for this person, our answer. */
    public function google(PretendGoogle $google, array $person, array $more = []): array
    {
        return $this->call('POST', '/auth/google', ['credential' => $google->token($this->nonce(), $person)] + $more);
    }
}

/** The Set-Cookie line for one cookie, or "". */
function cookie_line(array $r, string $name): string
{
    foreach (explode("\n", $r['headers']['set-cookie'] ?? '') as $line) {
        if (str_starts_with($line, "$name=")) {
            return $line;
        }
    }
    return '';
}

function brief(array $r): array
{
    return [$r['status'], $r['json']['error']['code'] ?? $r['json']['state'] ?? null];
}

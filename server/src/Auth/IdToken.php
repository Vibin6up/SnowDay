<?php
declare(strict_types=1);

namespace SnowDay\Auth;

/** Checks the signed note ("ID token") that Google gives the browser. Every check of PLAT-21, in its order; the first failure ends it. */
final class IdToken
{
    private const ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];
    private const CLOCK_S = 60;              // how far Google's clock may be ahead of ours

    /**
     * @param callable(string): bool $spendNonce is this the number we gave this browser, and is it used for the first time?
     * @return array<string,mixed> what Google says about the person
     */
    public static function check(string $token, string $clientId, KeySource $keys, callable $spendNonce, int $now): array
    {
        $parts = explode('.', $token);
        if (count($parts) !== 3) {
            throw AuthError::of('bad_token');
        }
        $head = self::json($parts[0]);
        $signature = self::decode($parts[2]);
        // The algorithm is fixed here. Believing the token's own word for it is the classic hole ("none", or HS256 with a public key).
        if ($signature === null || ($head['alg'] ?? null) !== 'RS256' || !is_string($head['kid'] ?? null) || isset($head['crit'])) {
            throw AuthError::of('bad_token');
        }
        $pem = $keys->pem($head['kid']);
        if ($pem === null || openssl_verify("$parts[0].$parts[1]", $signature, $pem, OPENSSL_ALGO_SHA256) !== 1) {
            throw AuthError::of('bad_token');
        }
        $claims = self::json($parts[1]);
        if (($claims['aud'] ?? null) !== $clientId || !in_array($claims['iss'] ?? null, self::ISSUERS, true)
            || (isset($claims['azp']) && $claims['azp'] !== $clientId)      // made for another app of the same family
            || !is_int($claims['exp'] ?? null) || !is_int($claims['iat'] ?? null)) {
            throw AuthError::of('bad_token');
        }
        if ($claims['exp'] <= $now) {
            throw AuthError::of('token_expired');
        }
        if ($claims['iat'] > $now + self::CLOCK_S || (isset($claims['nbf']) && (!is_int($claims['nbf']) || $claims['nbf'] > $now + self::CLOCK_S))) {
            throw AuthError::of('bad_token');
        }
        if (!is_string($claims['nonce'] ?? null) || !$spendNonce($claims['nonce'])) {
            throw AuthError::of('nonce_mismatch');
        }
        if (($claims['email_verified'] ?? null) !== true) {
            throw AuthError::of('email_unverified');
        }
        if (!is_string($claims['sub'] ?? null) || !preg_match('/^[\x21-\x7E]{1,255}$/D', $claims['sub'])) {
            throw AuthError::of('bad_token');
        }
        return $claims;
    }

    /** base64url to bytes; null when it is not that. */
    public static function decode(string $text): ?string
    {
        $raw = preg_match('/^[A-Za-z0-9_-]+$/D', $text) ? base64_decode(strtr($text, '-_', '+/'), true) : false;
        return $raw === false ? null : $raw;
    }

    private static function json(string $part): array
    {
        $data = json_decode((string) self::decode($part), true, 8);
        return is_array($data) ? $data : throw AuthError::of('bad_token');
    }
}

<?php
declare(strict_types=1);

namespace SnowDay\Auth;

use SnowDay\Core\PrivateConfig;

/**
 * An adult's address has to survive the role question, but a child's may not be written down anywhere, and until the answer
 * nobody knows which it is. So the browser carries it, encrypted, in an HttpOnly cookie for 15 minutes. It opens only with
 * this server's key and only for the person it was sealed for.
 */
final class SealedAddress
{
    public const COOKIE = 'sd_mail';
    public const PATH = '/api/v1/auth';
    public const LIFE_S = 900;
    private const CIPHER = 'aes-256-gcm';

    public static function seal(Identity $who, PrivateConfig $config, int $now): string
    {
        $end = $now + self::LIFE_S;
        $iv = random_bytes(12);
        $text = openssl_encrypt($who->email, self::CIPHER, self::key($config), OPENSSL_RAW_DATA, $iv, $tag, "$end|$who->fingerprint");
        return "$end." . rtrim(strtr(base64_encode($iv . $tag . $text), '+/', '-_'), '=');
    }

    /** The address, or null: too old, changed, or somebody else's. */
    public static function open(string $cookie, Identity $who, PrivateConfig $config, int $now): ?string
    {
        if (!preg_match('/^(\d{10})\.([A-Za-z0-9_-]{38,600})$/D', $cookie, $m) || (int) $m[1] <= $now) {
            return null;
        }
        $raw = (string) IdToken::decode($m[2]);
        $email = strlen($raw) < 29 ? false : openssl_decrypt(substr($raw, 28), self::CIPHER, self::key($config), OPENSSL_RAW_DATA,
            substr($raw, 0, 12), substr($raw, 12, 16), "$m[1]|$who->fingerprint");
        return $email === false ? null : $email;
    }

    private static function key(PrivateConfig $config): string
    {
        return hash_hkdf('sha256', $config->get('csrf_key'), 32, 'snowday sealed address');
    }
}

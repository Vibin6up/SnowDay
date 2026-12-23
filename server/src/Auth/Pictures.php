<?php
declare(strict_types=1);

namespace SnowDay\Auth;

use SnowDay\Core\PrivateConfig;

/**
 * Picture passwords (PLAT-25): three of these twelve pictures, in order, the same one allowed twice: 12 x 12 x 12 = 1,728.
 * The teacher may read them back (D50), so they are encrypted in the database, not hashed. Never put them in a log, an audit
 * line or an error.
 */
final class Pictures
{
    /** id => the word that is spoken and printed. What is stored depends on the order and the number of them: never change either. */
    public const LIST = ['snowman' => 'snowman', 'sled' => 'sled', 'mitten' => 'mitten', 'star' => 'star', 'penguin' => 'penguin', 'fox' => 'fox',
        'owl' => 'owl', 'fish' => 'fish', 'cookie' => 'cookie', 'cocoa' => 'cup of cocoa', 'gift' => 'present', 'tree' => 'tree'];
    public const COUNT = 3;
    private const CIPHER = 'aes-256-gcm';

    /** @return list<string> three new ones, from the system's secure random numbers */
    public static function pick(): array
    {
        $ids = array_keys(self::LIST);
        return array_map(fn (): string => $ids[random_int(0, count($ids) - 1)], range(1, self::COUNT));
    }

    /** Is this three known ids, as sent by a browser? */
    public static function areValid(mixed $sent): bool
    {
        return is_array($sent) && array_is_list($sent) && count($sent) === self::COUNT
            && !array_filter($sent, fn ($id): bool => !is_string($id) || !isset(self::LIST[$id]));
    }

    /** @param list<string> $a @param list<string> $b Takes the same time wherever they differ. */
    public static function same(array $a, array $b): bool
    {
        return hash_equals(self::pack($a), self::pack($b));
    }

    /**
     * For roster_credentials.pin_pictures, which holds 12 signs: 3 random bytes, the 2 encrypted ones and GCM's 4-byte seal.
     * The child's number is in the IV, so a value copied to another child's row does not open. The short seal is enough here:
     * it finds damage, and whoever can write to this table has no need to forge one.
     * @param list<string> $pictures
     */
    public static function seal(array $pictures, int $userId, PrivateConfig $config): string
    {
        $salt = random_bytes(3);
        $text = openssl_encrypt(self::pack($pictures), self::CIPHER, self::key($config), OPENSSL_RAW_DATA, self::iv($salt, $userId), $tag, 'pictures', 4);
        return strtr(base64_encode($salt . $tag . $text), '+/', '-_');
    }

    /** @return list<string>|null null: damaged, or sealed with another csrf_key. The teacher resets it then. */
    public static function open(?string $sealed, int $userId, PrivateConfig $config): ?array
    {
        $raw = base64_decode(strtr((string) $sealed, '-_', '+/'), true);
        if ($raw === false || strlen($raw) !== 9) {
            return null;
        }
        $text = openssl_decrypt(substr($raw, 7), self::CIPHER, self::key($config), OPENSSL_RAW_DATA, self::iv(substr($raw, 0, 3), $userId), substr($raw, 3, 4), 'pictures');
        if ($text === false) {
            return null;
        }
        $n = unpack('n', $text)[1];
        $ids = array_keys(self::LIST);
        $of = count($ids);
        $places = [intdiv($n, $of * $of), intdiv($n, $of) % $of, $n % $of];
        return $places[0] < $of ? array_map(fn (int $i): string => $ids[$i], $places) : null;
    }

    /** @param list<string> $pictures known ids @return string 2 bytes */
    private static function pack(array $pictures): string
    {
        $n = 0;
        foreach ($pictures as $id) {
            $n = $n * count(self::LIST) + (int) array_search($id, array_keys(self::LIST), true);
        }
        return pack('n', $n);
    }

    private static function iv(string $salt, int $userId): string
    {
        return "\0\0\0\0\0" . pack('N', $userId) . $salt;
    }

    private static function key(PrivateConfig $config): string
    {
        return hash_hkdf('sha256', $config->get('csrf_key'), 32, 'snowday picture password');
    }
}

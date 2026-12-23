<?php
declare(strict_types=1);

namespace SnowDay\Auth;

use SnowDay\Core\PrivateConfig;

/**
 * Picture passwords (PLAT-25): three or four of these twelve pictures, in order, the same one allowed twice: 1,728 or 20,736 of them.
 * The teacher picks the length for the class (class_pictures); each child's set knows its own.
 * The teacher may read them back (D50), so they are encrypted in the database, not hashed. Never put them in a log, an audit
 * line or an error.
 */
final class Pictures
{
    /** id => the word that is spoken and printed. What is stored depends on the order and the number of them: never change either. */
    public const LIST = ['snowman' => 'snowman', 'sled' => 'sled', 'mitten' => 'mitten', 'star' => 'star', 'penguin' => 'penguin', 'fox' => 'fox',
        'owl' => 'owl', 'fish' => 'fish', 'cookie' => 'cookie', 'cocoa' => 'cup of cocoa', 'gift' => 'present', 'tree' => 'tree'];
    /** Of a class whose teacher did not choose. */
    public const LENGTH = 3;
    private const CIPHER = 'aes-256-gcm';

    /** @return list<string> new ones, from the system's secure random numbers */
    public static function pick(int $length): array
    {
        $ids = array_keys(self::LIST);
        return array_map(fn (): string => $ids[random_int(0, count($ids) - 1)], range(1, $length));
    }

    /** Are these three or four known ids, as sent by a browser? */
    public static function areValid(mixed $sent): bool
    {
        return is_array($sent) && array_is_list($sent) && in_array(count($sent), [3, 4], true)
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
        $many = $n < $of ** 3 ? 3 : 4;
        $n -= $many === 4 ? $of ** 3 : 0;
        if ($n >= $of ** $many) {
            return null;
        }
        $out = [];
        for ($i = 0; $i < $many; $i++, $n = intdiv($n, $of)) {
            array_unshift($out, $ids[$n % $of]);
        }
        return $out;
    }

    /** @param list<string> $pictures 3 or 4 known ids @return string 2 bytes: the sets of three are the numbers below 1,728, those of four follow */
    private static function pack(array $pictures): string
    {
        $of = count(self::LIST);
        $n = 0;
        foreach ($pictures as $id) {
            $n = $n * $of + (int) array_search($id, array_keys(self::LIST), true);
        }
        return pack('n', $n + (count($pictures) === 4 ? $of ** 3 : 0));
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

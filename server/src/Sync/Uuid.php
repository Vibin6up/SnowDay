<?php
declare(strict_types=1);

namespace SnowDay\Sync;

/** Event ids. They are UUIDs of version 7, which begin with the time they were made: that is what lets old rows go. */
final class Uuid
{
    private const SHAPE = '/^[0-9a-f]{8}-[0-9a-f]{4}-([0-9a-f])[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/Di';

    /** The 16 bytes of a version 7 id, or null. Capital letters give the same bytes, so they are the same event. */
    public static function v7(mixed $id): ?string
    {
        return is_string($id) && preg_match(self::SHAPE, $id, $m) && $m[1] === '7' ? hex2bin(str_replace('-', '', $id)) : null;
    }

    /** Any UUID (the id of one play of a game needs no time in it). */
    public static function any(mixed $id): ?string
    {
        return is_string($id) && preg_match(self::SHAPE, $id) ? hex2bin(str_replace('-', '', $id)) : null;
    }

    /** When a version 7 id was made, in unix milliseconds: its first 48 bits. */
    public static function ms(string $bytes): int
    {
        return (int) hexdec(bin2hex(substr($bytes, 0, 6)));
    }

    public static function text(string $bytes): string
    {
        $h = bin2hex($bytes);
        return substr($h, 0, 8) . '-' . substr($h, 8, 4) . '-' . substr($h, 12, 4) . '-' . substr($h, 16, 4) . '-' . substr($h, 20);
    }
}

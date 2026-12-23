<?php
declare(strict_types=1);

namespace SnowDay\Sync;

/**
 * Event ids: UUIDs. Version 7 is asked for because its ids of one device come in order, which keeps the index small;
 * but nothing is read out of an id. The time inside it is the device's clock, and a school Chromebook's clock can be
 * days or years off: the server knows an event by its 16 bytes and by nothing else.
 */
final class Uuid
{
    private const SHAPE = '/^[0-9a-f]{8}-[0-9a-f]{4}-([0-9a-f])[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/Di';

    /** The 16 bytes of a UUID of any version, or null. Capital letters give the same bytes, so they are the same event. */
    public static function any(mixed $id): ?string
    {
        return is_string($id) && preg_match(self::SHAPE, $id) ? hex2bin(str_replace('-', '', $id)) : null;
    }

    public static function text(string $bytes): string
    {
        $h = bin2hex($bytes);
        return substr($h, 0, 8) . '-' . substr($h, 8, 4) . '-' . substr($h, 12, 4) . '-' . substr($h, 16, 4) . '-' . substr($h, 20);
    }
}

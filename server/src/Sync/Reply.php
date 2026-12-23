<?php
declare(strict_types=1);

namespace SnowDay\Sync;

use SnowDay\Core\{ApiError, Response};

/**
 * The way out of every call of this package: no reply leaves that is bigger than its route may be (PLAT-16). The
 * numbers are the ones server/INTERFACE.md states under "Limits". A call makes its reply fit first (the sync leaves
 * parts out and says "partial", the live view cuts its list); what is still too big here is a fault of the server's,
 * is written to the log with its size, and is not sent.
 */
final class Reply
{
    public const SYNC = 98304;          // 96 KB
    public const SAVE = 49152;          // 48 KB
    public const LIVE = 65536;          // 64 KB

    /** The bytes this would be on the wire. */
    public static function size(array|object $data): int
    {
        return strlen(Response::json($data)->body);
    }

    public static function json(array|object $data, int $max, string $route): Response
    {
        $reply = Response::json($data);
        if (strlen($reply->body) > $max) {
            error_log("Snow Day sync: a reply of $route was " . strlen($reply->body) . " bytes, over its $max, and was not sent");
            throw ApiError::of('server_error');
        }
        return $reply;
    }
}

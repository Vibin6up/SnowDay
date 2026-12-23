<?php
declare(strict_types=1);

namespace SnowDay\Sync;

use SnowDay\Core\ApiError;

/** The refusals of a whole batch that only the sync gives. A child may read every message. */
final class SyncError
{
    private const LIST = [
        'wrong_account' => [409, 'These saved steps belong to another player. They will be sent when that player signs in.'],
        'too_many_events' => [413, 'That is too much to send at once.'],
        'too_many_sections' => [413, 'That is too much to send at once.'],
    ];

    /** @param array<string,string> $fields */
    public static function of(string $code, array $fields = []): ApiError
    {
        [$status, $message] = self::LIST[$code];
        return new ApiError($status, $code, $message, null, $fields);
    }
}

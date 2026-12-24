<?php
declare(strict_types=1);

namespace SnowDay\Auth;

use SnowDay\Core\ApiError;

/** The refusals only picture login gives. A child may read the first three. */
final class RosterError
{
    private const LIST = [
        'wrong_pictures' => [401, 'Not quite. Look at your card and try again.'],
        'locked' => [423, 'Ask your teacher. They can help you get back in.'],
        'names_again' => [409, 'Please tap your name again.'],
        'picture_login_off' => [409, 'Picture login is not switched on for this class.'],
        'school_not_open' => [403, 'Ask the owner of Snow Day to put you in your school.'],
        'roster_changed' => [409, 'The class has changed since you looked. Check the list once more.'],
        'not_picture_child' => [409, 'This student has no pictures yet. Make a card for them first.'],
    ];

    /** The same refusal with a sentence that fits this very teacher. */
    public static function says(string $code, string $message): ApiError
    {
        return new ApiError(self::LIST[$code][0], $code, $message);
    }

    /** @param array<string,string> $fields */
    public static function of(string $code, array $fields = []): ApiError
    {
        [$status, $message] = self::LIST[$code];
        return new ApiError($status, $code, $message, null, $fields);
    }
}

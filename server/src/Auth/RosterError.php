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
        'school_not_open' => [403, 'Snow Day is not set up for your school yet, so no students can be added. Ask the owner of Snow Day to add your school.'],
        'roster_changed' => [409, 'The class has changed since you looked. Check the list once more.'],
        'not_picture_child' => [409, 'This student has no pictures yet. Make a card for them first.'],
    ];

    /** @param array<string,string> $fields */
    public static function of(string $code, array $fields = []): ApiError
    {
        [$status, $message] = self::LIST[$code];
        return new ApiError($status, $code, $message, null, $fields);
    }
}

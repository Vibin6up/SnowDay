<?php
declare(strict_types=1);

namespace SnowDay\Owner;

use SnowDay\Core\ApiError;

/** The refusals only teacher codes and the owner's calls give. */
final class OwnerError
{
    private const LIST = [
        // One reply for every code that does not work, whatever the reason (PLAT-34): codes cannot be tried out.
        'code_invalid' => [404, 'That code did not work. Check it, or wait for approval.'],
        'already_approved' => [409, 'You can already create classes. No code is needed.'],
        'parents_closed' => [409, 'Parent accounts cannot be approved yet.'],
        'not_waiting' => [409, 'This account is not waiting for approval any more.'],
        'account_paused' => [409, 'This account is paused. Lift the pause first, then approve it.'],
        'is_owner' => [403, 'The owner\'s account cannot be changed here.'],
        'has_classes' => [409, 'This account still has classes. Hand them over or delete them first.'],
        'in_class' => [409, 'This player is in a class, or has asked to join one. The teacher must take them out first.'],
        'picture_account' => [409, 'This is a picture-password account. It can only be a student.'],
        'account_exists' => [409, 'Somebody has already signed in with this address. Find the account and change it there.'],
        // With the numbers of DomainRules::people() in "fields". The same call with "confirm": true goes through.
        'ending_in_use' => [409, 'Grown-ups use this ending too. New people there would all become students.'],
        'students_use_ending' => [409, 'Students use this ending too. A new student there could say "teacher" and be let in as one.'],
        'rule_exists' => [409, 'There is a rule for this already. Remove it first.'],
    ];

    /** @param array<string,string|int> $fields */
    public static function of(string $code, array $fields = []): ApiError
    {
        [$status, $message] = self::LIST[$code];
        return new ApiError($status, $code, $message, null, $fields);
    }
}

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
        'role_needs_no_classes' => [409, 'This account still has a class. A class stays a school class or a family class for good, because of the children in it. They must delete their classes first, archived ones too. Then you can change the role.'],
        'in_class' => [409, 'This player is in a class, or has asked to join one. The teacher must take them out first.'],
        'picture_account' => [409, 'This is a picture-password account. It can only be a student.'],
        'account_exists' => [409, 'Somebody has already signed in with this address. Find the account and change it there.'],
        // These three carry DomainRules::questions() in "fields". The same call with "confirm": true goes through.
        'ending_in_use' => [409, 'Grown-ups use this ending too. New people there would all become students.'],
        'confirm_staff_ending' => [409, 'Everybody who signs in with this ending and says "teacher" will be let in at once. Check that no student has it.'],
        'rules_overlap' => [409, 'This entry and another one reach the same people. The nearer one counts.'],
        // Never, confirmed or not.
        'ending_is_both' => [409, 'One ending cannot be for students and also let teachers in at once. Let its staff ask, and approve them by hand.'],
        'not_staff_ending' => [409, 'This entry does not let teachers in at once any more. Load the list again.'],
        'school_in_use' => [409, 'This school still has endings, teachers or children. Move or remove those first.'],
        'not_merged' => [409, 'There is nothing to take apart here any more.'],
        'rule_exists' => [409, 'There is a rule for this already. Remove it first.'],
    ];

    /** @param array<string,mixed> $fields */
    public static function of(string $code, array $fields = []): ApiError
    {
        [$status, $message] = self::LIST[$code];
        return new ApiError($status, $code, $message, null, $fields);
    }
}

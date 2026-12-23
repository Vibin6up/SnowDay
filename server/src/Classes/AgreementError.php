<?php
declare(strict_types=1);

namespace SnowDay\Classes;

use SnowDay\Core\ApiError;

/** The refusals of a class at home (PLAT-80). A child may read every message. */
final class AgreementError
{
    private const LIST = [
        'agreement_needed' => [409, "This child's parent has to read the privacy policy and agree first. Nothing was changed."],
        'grown_up_first' => [403, 'Ask your grown-up. They still have to say yes before you can play here with your account.'],
        'only_the_parent' => [403, 'Only the parent who runs this class can agree for a child or add one.'],
        'home_closed' => [409, 'Classes at home take no new children at the moment. Children who are in already can keep playing.'],
        'policy_changed' => [409, 'The privacy policy has changed since you opened it. Please read it again.'],
        'no_agreement' => [409, 'There is no agreement for this child that could be taken back.'],
        'not_a_home_class' => [409, 'This is a school class, so no parent has to agree here.'],
    ];

    /** @param array<string,string> $fields */
    public static function of(string $code, array $fields = []): ApiError
    {
        [$status, $message] = self::LIST[$code];
        return new ApiError($status, $code, $message, null, $fields);
    }
}

<?php
declare(strict_types=1);

namespace SnowDay\Auth;

use SnowDay\Core\ApiError;

/** The refusals only "add Google sign-in" gives. A child may read every message. */
final class GoogleLinkError
{
    private const LIST = [
        'has_google' => [409, 'This player signs in with Google already.'],
        'link_waiting' => [409, 'You have asked already. Your teacher still has to say yes.'],
        // The Google account was used on the front page first, and became a player of its own. A child reads the first one.
        'google_has_player' => [409, 'This Google account already has its own Snow Day player, and something is saved there. Keep using your pictures here, and ask your teacher.'],
        'google_has_empty_player' => [409, 'This Google account has an empty Snow Day player of its own. Remove that empty player and add the account to this student?'],
        'player_not_empty' => [409, 'This player is not empty, or is not a Google player, so it cannot be removed here. Nothing was changed.'],
        'google_taken' => [409, 'This Google account belongs to somebody in Snow Day already. Nothing was changed.'],
        'google_not_for_players' => [403, 'This Google account cannot be used by a player. Pick your own school account, or ask your teacher.'],
        'family_class' => [403, 'Google cannot be added in a family class. Sign in with the pictures.'],
        'no_class' => [409, 'Enter your class code first. Your teacher has to say yes to this.'],
        'link_gone' => [409, 'This request is not waiting any more. Look at the list again.'],
        'same_needs_both' => [409, 'One of the two must sign in with a picture card and the other with Google. Nothing was changed.'],
        'not_linked' => [409, 'No Google account was added to this student.'],
        'google_waiting' => [403, 'Your teacher still has to say yes to this Google account. Use your pictures until then.'],
    ];

    /** @param array<string,string> $fields */
    public static function of(string $code, array $fields = []): ApiError
    {
        [$status, $message] = self::LIST[$code];
        return new ApiError($status, $code, $message, null, $fields);
    }
}

<?php
declare(strict_types=1);

namespace SnowDay\Auth;

use SnowDay\Core\ApiError;

/** The refusals only sign-in gives. A child may read every message, and none says which check failed in detail. */
final class AuthError
{
    private const LIST = [
        'bad_token' => [400, 'Signing in with Google did not work. Please try again.'],
        'token_expired' => [401, 'That took too long. Please sign in again.'],
        'nonce_mismatch' => [409, 'Please press the sign-in button again.'],
        'email_unverified' => [403, 'Google has not checked the email of this account yet. Ask a grown-up for help.'],
        'account_suspended' => [403, 'This account is paused. Please ask your teacher.'],
        'account_closed' => [403, 'This account was closed. Please ask your teacher.'],
        'domain_blocked' => [403, 'Snow Day is not set up for this school yet. You can still play on this computer.'],
    ];

    public static function of(string $code): ApiError
    {
        [$status, $message] = self::LIST[$code];
        return new ApiError($status, $code, $message);
    }
}

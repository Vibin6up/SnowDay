<?php
declare(strict_types=1);

namespace SnowDay\Core;

/** Throw this anywhere in a call to answer with the one error shape (server/INTERFACE.md). A child may read $message. */
final class ApiError extends \RuntimeException
{
    private const COMMON = [
        'bad_request' => [400, 'That did not work. Reload the page and try again.'],
        'not_signed_in' => [401, 'Please sign in first.'],
        'forbidden' => [403, 'You cannot do that here.'],
        'sign_in_again' => [403, 'Please sign in again to do that.'],
        'not_found' => [404, 'That is not here.'],
        'too_large' => [413, 'That is too big to send.'],
        'invalid' => [422, 'Some of that needs fixing.'],
        'slow_down' => [429, 'That was a lot of tries. Wait a little, then try again.'],
        'server_error' => [500, 'Something went wrong. Try again in a moment.'],
        'maintenance' => [503, 'Snow Day is taking a short break. You can keep playing.'],
        'wrong_site' => [503, 'This site is not set up rightly. Its owner can read why in the log on the host. You can keep playing as a guest.'],
        'accounts_off' => [503, 'Accounts are not switched on yet. You can keep playing.'],
    ];

    /** @var array<string,string|list<string>> sent with the refusal, such as a cookie that must go */
    public array $headers = [];

    /** @param array<string,string> $fields */
    public function __construct(
        public readonly int $status,
        public readonly string $errorCode,
        string $message,
        public readonly ?int $retryAfter = null,
        public readonly array $fields = [],
    ) {
        parent::__construct($message);
    }

    /** One of the codes every call may use. A code of one call only, such as class_full, uses the constructor. */
    public static function of(string $code, ?int $retryAfter = null, array $fields = []): self
    {
        [$status, $message] = self::COMMON[$code];
        return new self($status, $code, $message, $retryAfter, $fields);
    }

    public function response(): Response
    {
        $error = ['code' => $this->errorCode, 'message' => $this->getMessage()];
        $headers = $this->headers;
        if ($this->retryAfter !== null) {
            $error['retry_after'] = $this->retryAfter;
            $headers['Retry-After'] = (string) $this->retryAfter;
        }
        if ($this->fields) {
            $error['fields'] = $this->fields;
        }
        return Response::json(['error' => $error], $this->status, $headers);
    }
}

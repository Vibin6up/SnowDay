<?php
declare(strict_types=1);

namespace SnowDay\Core;

final class Request
{
    /** @var array<string,string> names in lower case */
    public readonly array $headers;
    private ?string $read = null;

    /**
     * @param string $path the part after /api/v1, such as "/health"; "" when the address is not ours
     * @param array<string,string> $headers
     * @param array<string,mixed> $query
     * @param string|resource $input the body, or a stream to read it from
     */
    public function __construct(
        public readonly string $method,
        public readonly string $path,
        array $headers = [],
        public readonly array $query = [],
        private readonly mixed $input = '',
        public readonly string $ip = '',
    ) {
        $this->headers = array_change_key_case($headers);
    }

    public static function fromGlobals(): self
    {
        $headers = [];
        foreach ($_SERVER as $name => $value) {
            if (str_starts_with($name, 'HTTP_')) {
                $headers[str_replace('_', '-', substr($name, 5))] = (string) $value;
            }
        }
        $headers['content-type'] = (string) ($_SERVER['CONTENT_TYPE'] ?? '');
        $headers['content-length'] = (string) ($_SERVER['CONTENT_LENGTH'] ?? '');
        $method = $_SERVER['REQUEST_METHOD'];
        return new self(
            $method === 'HEAD' ? 'GET' : $method,       // uptime checkers often send HEAD
            self::apiPath((string) $_SERVER['REQUEST_URI']),
            $headers,
            $_GET,
            fopen('php://input', 'rb'),
            // Never X-Forwarded-For: anyone can send that header and dodge the limits.
            (string) ($_SERVER['REMOTE_ADDR'] ?? ''),
        );
    }

    /** Works at the top of a site and one folder down (/snowday/api/v1/...). */
    public static function apiPath(string $uri): string
    {
        $path = explode('?', $uri, 2)[0];
        return preg_match('~^(?:/[\w-]+)?/api/v1(/.*)$~sD', $path, $m) ? $m[1] : '';
    }

    public function header(string $name): string
    {
        return $this->headers[strtolower($name)] ?? '';
    }

    /**
     * Did this come from a page of this very site? Browsers send Origin with every POST, PUT, PATCH and DELETE, and a page
     * cannot fake it. No Origin at all is accepted only when the browser vouches in the other header.
     * @param list<string>|null $origins the site's addresses. null (local only): this computer, on the port that was asked
     */
    public function isSameOrigin(?array $origins): bool
    {
        $site = $this->header('Sec-Fetch-Site');
        if ($site !== '' && $site !== 'same-origin') {
            return false;
        }
        $host = $this->header('Host');
        $origin = $this->header('Origin');
        if ($origin === '') {
            if ($site !== 'same-origin') {
                return false;
            }
            $scheme = ($origins === null || (isset($origins[0]) && str_starts_with($origins[0], 'http://'))) ? 'http://' : 'https://';
            $origin = $scheme . $host;
        }
        if ($origins !== null) {
            return in_array(strtolower($origin), $origins, true);      // the Host header is the sender's word, so it is no proof
        }
        return preg_match('/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/Di', $host) === 1 && strcasecmp($origin, "http://$host") === 0;
    }

    /** The raw body, read only up to the limit however long the sender says it is. */
    public function rawBody(int $max): string
    {
        if ((int) $this->header('Content-Length') > $max) {
            throw ApiError::of('too_large');
        }
        // Kept, because the stream can be read once only and the sync reads its body a second time (objects stay objects).
        $raw = $this->read ??= is_string($this->input) ? $this->input : (string) stream_get_contents($this->input, $max + 1);
        if (strlen($raw) > $max) {
            throw ApiError::of('too_large');
        }
        return $raw;
    }

    /**
     * The JSON object in the body. Only application/json, so a plain web form on another site cannot send one.
     * With $mend a broken character does not lose the message: it arrives as U+FFFD, and the receiver decides about that one text.
     */
    public function json(int $max, bool $mend = false): array
    {
        $raw = $this->rawBody($max);
        $type = strtolower(trim(explode(';', $this->header('Content-Type'))[0]));
        if ($type !== 'application/json' || !str_starts_with(ltrim($raw, " \t\r\n"), '{')) {
            throw ApiError::of('bad_request');
        }
        try {
            return json_decode($raw, true, 32, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            try {
                return $mend ? json_decode(self::mended($raw), true, 32, JSON_THROW_ON_ERROR | JSON_INVALID_UTF8_SUBSTITUTE) : throw ApiError::of('bad_request');
            } catch (\JsonException) {
                throw ApiError::of('bad_request');
            }
        }
    }

    /**
     * JSON text in which half an emoji (a "\ud83d" with no partner, which is what a browser writes when a text was cut
     * in the middle of one) is written as U+FFFD instead. Escapes are read left to right, so "\\ud83d" stays what it is.
     */
    public static function mended(string $raw): string
    {
        return (string) preg_replace_callback('/\\\\(?:u[dD][89abAB][0-9a-fA-F]{2}\\\\u[dD][c-fC-F][0-9a-fA-F]{2}|u([dD][89a-fA-F][0-9a-fA-F]{2})|.)/s',
            fn (array $m): string => isset($m[1]) && $m[1] !== '' ? '\\ufffd' : $m[0], $raw);
    }
}

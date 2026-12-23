<?php
declare(strict_types=1);

namespace SnowDay\Core;

final class Response
{
    /** @param array<string,string|list<string>> $headers a list sends the header once for each: only Set-Cookie needs that */
    public function __construct(
        public readonly int $status,
        public readonly string $body = '',
        public readonly array $headers = [],
    ) {
    }

    /** An empty PHP array becomes []. Where the interface promises an object, pass (object) []. */
    public static function json(array|object $data, int $status = 200, array $headers = []): self
    {
        $flags = JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE;
        return new self($status, json_encode($data, $flags), ['Content-Type' => 'application/json; charset=utf-8'] + $headers);
    }

    /** Done, nothing to say. */
    public static function none(): self
    {
        return new self(204);
    }

    /** @param array<string,string> $common headers every reply carries */
    public function send(array $common, bool $withBody = true): void
    {
        http_response_code($this->status);
        foreach ($this->headers + $common as $name => $value) {
            foreach ((array) $value as $i => $one) {
                header("$name: $one", $i === 0);
            }
        }
        if ($this->status === 204) {
            header_remove('Content-Type');
        } elseif ($withBody) {
            echo $this->body;
        }
    }
}

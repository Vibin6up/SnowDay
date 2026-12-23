<?php
declare(strict_types=1);

namespace SnowDay\Core;

final class Response
{
    /** @param array<string,string|list<string>> $headers a list sends the header once for each: only Set-Cookie needs that
     *  @param resource|null $file an open file that is sent in place of $body: for a reply too long to stand in memory */
    public function __construct(
        public readonly int $status,
        public readonly string $body = '',
        public readonly array $headers = [],
        public readonly mixed $file = null,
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
            if ($this->file === null) {
                echo $this->body;
                return;
            }
            header('Content-Length: ' . fstat($this->file)['size']);
            while (ob_get_level() > 0) {
                ob_end_clean();                  // a buffer of the host would collect the whole file after all
            }
            rewind($this->file);
            fpassthru($this->file);
        }
    }
}

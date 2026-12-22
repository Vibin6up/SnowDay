<?php
declare(strict_types=1);

namespace SnowDay\Core;

/**
 * Reads named fields from a JSON body. Problems are collected, and done() answers 422 with all of them at once:
 *   $f = $call->fields(); $name = $f->text('name', 40); $grade = $f->number('grade', 1, 5); $f->done();
 */
final class Fields
{
    /** @var array<string,string> */
    private array $problems = [];

    public function __construct(private readonly array $body)
    {
    }

    /** Trimmed text of 1 to $max letters. With $cut, longer text is shortened instead of refused. */
    public function text(string $name, int $max, bool $required = true, bool $cut = false): string
    {
        $v = $this->value($name, $required);
        if ($v === null) {
            return '';
        }
        $v = is_string($v) ? trim($v) : '';
        if ($v === '') {
            return $this->problem($name, 'This needs some text.', '');
        }
        if (mb_strlen($v) > $max) {
            return $cut ? mb_substr($v, 0, $max) : $this->problem($name, "This can be $max letters at most.", '');
        }
        return $v;
    }

    public function number(string $name, int $min, int $max, bool $required = true): ?int
    {
        $v = $this->value($name, $required);
        if ($v === null) {
            return null;
        }
        return is_int($v) && $v >= $min && $v <= $max ? $v : $this->problem($name, "This must be a whole number from $min to $max.", null);
    }

    /** @param list<string> $choices */
    public function choice(string $name, array $choices, bool $required = true): ?string
    {
        $v = $this->value($name, $required);
        if ($v === null) {
            return null;
        }
        return in_array($v, $choices, true) ? $v : $this->problem($name, 'Pick one of the choices.', null);
    }

    /** Note a problem found by the caller's own check. */
    public function problem(string $name, string $message, mixed $instead = null): mixed
    {
        $this->problems[$name] ??= $message;
        return $instead;
    }

    public function done(): void
    {
        if ($this->problems) {
            throw ApiError::of('invalid', null, $this->problems);
        }
    }

    private function value(string $name, bool $required): mixed
    {
        $v = $this->body[$name] ?? null;
        if ($v === null && $required) {
            $this->problem($name, 'This is missing.');
        }
        return $v;
    }
}

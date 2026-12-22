<?php
declare(strict_types=1);

namespace SnowDay\Core;

/** What a handler gets. By now App has checked who may call, the origin, the size and the JSON. */
final class Call
{
    /**
     * @param array<string,string> $ids from the address, by name
     * @param array<string,mixed> $body the JSON object sent; [] for GET. Check it with fields()
     * @param array<string,mixed>|null $class the {cid} class, with my_role
     * @param array<string,mixed>|null $student the {sid} student, with enrollment
     */
    public function __construct(
        public readonly App $app,
        public readonly Request $request,
        public readonly array $ids,
        public readonly array $body,
        public readonly ?Caller $caller,
        public readonly ?array $class,
        public readonly ?array $student,
    ) {
    }

    public function fields(): Fields
    {
        return new Fields($this->body);
    }
}

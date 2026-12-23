<?php
declare(strict_types=1);

namespace SnowDay\Core;

/** Who is calling, as the session says. Never built from anything in the request body or address. */
final class Caller
{
    public function __construct(
        public readonly string $kind,            // sessions.kind: pre | student | staff | owner
        public readonly int $sessionId,
        public readonly ?int $userId,            // null only for "pre": Google said who, but the role question is open
        public readonly string $role = '',       // student | teacher | parent | owner
        public readonly string $approval = 'none',
        public readonly bool $elevated = false,  // owner who signed in within the last 10 minutes
    ) {
    }

    public function isStaff(): bool
    {
        return in_array($this->role, ['teacher', 'parent', 'owner'], true);
    }

    public function isApproved(): bool
    {
        return $this->role === 'owner' || ($this->isStaff() && $this->approval === 'approved');
    }
}

<?php
declare(strict_types=1);

namespace SnowDay\Core;

/** One call of the interface. Mistakes in the table stop the server at once, in tests, not later in front of a class. */
final class Route
{
    /** Who may call (PLAT-60). class = staff of {cid}; class:edit = not a viewer; class:owner = the class owner only. */
    private const ACCESS = ['none', 'pre', 'any', 'student', 'staff', 'staff+', 'class', 'class:edit', 'class:owner', 'owner', 'owner!'];

    public const MAX_BODY = 262144;      // 256 KB: one full batch of a sync

    public readonly string $regex;

    /**
     * @param string $pattern such as /teacher/classes/{cid}
     * @param array{class-string, string}|\Closure $handler [Class::class, 'method'], so only the class in use is loaded;
     *        a static method that takes a Call and returns a Response
     * @param bool $always answer even while accounts_mode is off. Maintenance still stops it
     * @param bool $duringMaintenance answer during maintenance as well
     */
    public function __construct(
        public readonly string $method,
        public readonly string $pattern,
        public readonly string $access,
        public readonly array|\Closure $handler,
        public readonly bool $always = false,
        public readonly bool $duringMaintenance = false,
        public readonly int $maxBody = self::MAX_BODY,
    ) {
        $hasClass = str_contains($pattern, '{cid}');
        $needsClass = str_starts_with($access, 'class');
        if (!in_array($access, self::ACCESS, true)
            || !in_array($method, ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], true)
            || ($needsClass && !$hasClass)
            || (str_starts_with($pattern, '/teacher/') && $hasClass && !$needsClass)
            || (str_contains($pattern, '{sid}') && !$needsClass)) {
            throw new \LogicException("Route $method $pattern with access \"$access\" is not allowed.");
        }
        $this->regex = '~^' . preg_replace('/\\\\\{(\w+)\\\\\}/', '(?<$1>[A-Za-z0-9_-]{1,64})', preg_quote($pattern, '~')) . '$~D';
    }

    public function changesThings(): bool
    {
        return $this->method !== 'GET';
    }
}

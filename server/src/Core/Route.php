<?php
declare(strict_types=1);

namespace SnowDay\Core;

/** One call of the interface. Mistakes in the table stop the server at once, in tests, not later in front of a class. */
final class Route
{
    /** Who may call (PLAT-60). class = staff of {cid}; class:edit = not a viewer; class:owner = the class owner only. */
    private const ACCESS = ['none', 'pre', 'any', 'student', 'staff', 'staff+', 'class', 'class:edit', 'class:owner', 'owner', 'owner!'];

    /**
     * The only names an address may use, so that a class or a student cannot hide behind another word. Add a new kind here.
     * cid class, sid student, uid any account, nid neighborhood; the rest are rows with an id of their own.
     */
    private const IDS = ['cid', 'sid', 'uid', 'nid', 'alert', 'suggestion', 'code', 'rule', 'request'];

    /** What follows these words is always that kind of id. */
    private const AFTER = ['classes' => 'cid', 'students' => 'sid', 'neighborhoods' => 'nid'];

    public const MAX_BODY = 262144;      // 256 KB: one full batch of a sync

    public readonly string $regex;

    /**
     * @param string $pattern such as /teacher/classes/{cid}
     * @param array{class-string, string}|\Closure $handler [Class::class, 'method'], so only the class in use is loaded;
     *        a static method that takes a Call and returns a Response
     * @param string $ownCheck for an address with an id that neither the class check nor the owner role covers: say in words
     *        how the handler makes sure the id is the caller's to use. Never possible for {cid} and {sid}
     * @param bool $always answer even while accounts_mode is off. Maintenance still stops it
     * @param bool $duringMaintenance answer during maintenance as well
     */
    public function __construct(
        public readonly string $method,
        public readonly string $pattern,
        public readonly string $access,
        public readonly array|\Closure $handler,
        public readonly string $ownCheck = '',
        public readonly bool $always = false,
        public readonly bool $duringMaintenance = false,
        public readonly int $maxBody = self::MAX_BODY,
    ) {
        $wrong = self::mistake($method, $pattern, $access, $ownCheck);
        if ($wrong !== '') {
            throw new \LogicException("Route $method $pattern with access \"$access\": $wrong.");
        }
        $this->regex = '~^' . preg_replace('/\\\\\{(\w+)\\\\\}/', '(?<$1>[A-Za-z0-9_-]{1,64})', preg_quote($pattern, '~')) . '$~D';
    }

    /** Why this route may not exist, or "". */
    private static function mistake(string $method, string $pattern, string $access, string $ownCheck): string
    {
        if (!in_array($access, self::ACCESS, true) || !in_array($method, ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], true)) {
            return 'unknown method or access';
        }
        if (!str_starts_with($pattern, '/')) {
            return 'an address starts with /';
        }
        $ids = [];
        $before = '';
        foreach (explode('/', substr($pattern, 1)) as $part) {
            if (preg_match('/^\{(\w+)\}$/D', $part, $m)) {
                if (!in_array($m[1], self::IDS, true)) {
                    return "{{$m[1]}} is not in Route::IDS";
                }
                if ((self::AFTER[$before] ?? $m[1]) !== $m[1]) {
                    return "the id after /$before/ must be {" . self::AFTER[$before] . '}';
                }
                $ids[] = $m[1];
            } elseif (!preg_match('/^[a-z][a-z0-9.-]*$/D', $part)) {
                return "\"$part\" is not a small-letter word or an {id}";
            }
            $before = $part;
        }
        if ($ids !== array_unique($ids)) {
            return 'an id is there twice';
        }
        $class = str_starts_with($access, 'class');
        $owner = str_starts_with($access, 'owner');
        return match (true) {
            $class && !in_array('cid', $ids, true) => 'a class check needs {cid}',
            in_array('sid', $ids, true) && !$class => '{sid} needs class access',
            in_array('cid', $ids, true) && !$class && !$owner => '{cid} needs class access',
            $ids && !$class && !$owner && trim($ownCheck) === '' => 'an id needs class access, or $ownCheck',
            default => '',
        };
    }

    public function changesThings(): bool
    {
        return $this->method !== 'GET';
    }
}

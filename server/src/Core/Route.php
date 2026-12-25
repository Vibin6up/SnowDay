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
     * cid class, sid student, uid any account, nid neighborhood, house neighborhood house; the rest are rows with an id of their own.
     */
    private const IDS = ['cid', 'sid', 'uid', 'nid', 'house', 'alert', 'suggestion', 'code', 'rule', 'request', 'preset', 'school'];

    /** What follows these words is always that kind of id. */
    private const AFTER = ['classes' => 'cid', 'students' => 'sid', 'neighborhoods' => 'nid', 'houses' => 'house'];

    public const MAX_BODY = 262144;      // 256 KB: one full batch of a sync

    public readonly string $regex;

    /**
     * @param string $pattern such as /teacher/classes/{cid}
     * @param array{class-string, string}|\Closure $handler [Class::class, 'method'], so only the class in use is loaded;
     *        a static method that takes a Call and returns a Response
     * @param string $ownCheck needed for every id but {cid} and {sid}, also beside a class check: a sentence that says how
     *        the handler makes sure the id is the caller's to use, such as "the alert is looked up by id and class together".
     *        It cannot replace the class check. Not typed as string, or PHP would quietly turn true into "1"
     * @param bool $always answer even while accounts_mode is off. Maintenance still stops it
     * @param bool $duringMaintenance answer during maintenance as well
     * @param bool $beforeAgreement for {sid}: also about a child in a family class whose parent has not agreed (PLAT-80). Only agreeing, letting in and
     *        taking out are; every other call about such a child is refused by App, a new one too
     * @param bool $mendText take a body with a broken character in it (Request::json): the sync, where one bad text must not lose a whole queue
     */
    public function __construct(
        public readonly string $method,
        public readonly string $pattern,
        public readonly string $access,
        public readonly array|\Closure $handler,
        public readonly mixed $ownCheck = '',
        public readonly bool $always = false,
        public readonly bool $duringMaintenance = false,
        public readonly int $maxBody = self::MAX_BODY,
        public readonly bool $mendText = false,
        public readonly bool $beforeAgreement = false,
    ) {
        $wrong = self::mistake($method, $pattern, $access, $ownCheck);
        if ($wrong !== '') {
            throw new \LogicException("Route $method $pattern with access \"$access\": $wrong.");
        }
        $this->regex = '~^' . preg_replace('/\\\\\{(\w+)\\\\\}/', '(?<$1>[A-Za-z0-9_-]{1,64})', preg_quote($pattern, '~')) . '$~D';
    }

    /** Why this route may not exist, or "". */
    private static function mistake(string $method, string $pattern, string $access, mixed $ownCheck): string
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
            array_diff($ids, ['cid', 'sid']) && !self::isSentence($ownCheck) => 'an id other than {cid} and {sid} needs $ownCheck, a sentence of 20 letters or more',
            default => '',
        };
    }

    private static function isSentence(mixed $text): bool
    {
        return is_string($text) && mb_strlen(trim($text)) >= 20 && str_contains(trim($text), ' ');
    }

    public function changesThings(): bool
    {
        return $this->method !== 'GET';
    }
}

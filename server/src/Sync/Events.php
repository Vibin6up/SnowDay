<?php
declare(strict_types=1);

namespace SnowDay\Sync;

/**
 * Reads the events of one batch: shape, sizes, ranges and the lists of Catalog, no database. Each event is good or
 * refused by itself. The format, field by field, is in server/INTERFACE.md ("Sync"): change both together.
 *
 * What comes out holds ONLY the fields named here, each of its type and cut to its length. A field the format does
 * not know is dropped at this point and reaches no table, no log and no reply. Nothing is read out of the id, and no
 * event is refused for its time: a device's clock may be wrong by years (Apply dates each event).
 *
 * No word a child typed or made up leaves this class (D60, D73). Every text is one of a list of the server's (a game,
 * a place, an item, a find, a kind of mistake), a number, or becomes "other"; a fly-by that is not named the game's way
 * is kept as a digest. The one text that passes is the question as the game made it (its words, its choices, the right
 * answer): the raw answer record of D34, read by the child's teacher, gone after 90 days. What the child picked passes
 * only when it is one of those choices or a number.
 */
final class Events
{
    public const TYPES = ['answer', 'game_end', 'coins', 'purchase', 'gift_received', 'collect', 'santa', 'session'];
    public const MAX_EVENTS = 200;
    /** The codes an event is refused with at reading. It leaves no row; the device drops it; sync_days.dropped counts it. */
    public const DROPPED = ['bad_event', 'bad_id', 'bad_amount', 'bad_text', 'unknown_type', 'event_too_big', 'unknown_item', 'unknown_key', 'unknown_game'];
    /** The most bytes the "d" of one event may be, as JSON: an answer carries a question's words, the others a few ids. */
    public const MAX_BYTES = ['answer' => 2048] + self::SMALL;
    private const SMALL = ['game_end' => 512, 'coins' => 512, 'purchase' => 512, 'gift_received' => 512, 'collect' => 512, 'santa' => 512, 'session' => 512];
    public const MAX_COINS = 500;               // one event: three times the biggest payment there is (the weekly bonus)
    public const MAX_PRICE = 100000;

    private const GAME = '/^[a-z][a-z0-9_]{0,15}$/D';
    private const ITEM = '/^[a-z][A-Za-z0-9_:.-]{0,47}$/D';       // some older ids of yard things have a capital (porch:yardProp:...)
    private const KEY = '/^[a-z0-9][a-z0-9_.:-]{0,39}$/D';
    private const FLYBY = '/^[a-z0-9][a-z0-9_-]{0,23}$/D';        // no colon: "<fly-by>:q" is the key of its bonus question
    private const CTX = ['card' => 'break', 'inworld' => 'inworld', 'santa' => 'santa', 'refresher' => 'lesson',
        'placement' => 'placement', 'review' => 'review', 'mp' => 'mp', 'event' => 'event'];
    private const HOW = ['choice', 'typed', 'order', 'build', 'numline', 'tiles', 'inworld', 'voice'];
    /** An answer that is a number, a time, a price, a fraction or a sum: what a number pad can make. */
    private const NUMBER = '/^[-+$]?[0-9][0-9 .,:\/%$+*=<>-]{0,38}$/D';
    /** A question's number in its bank, or the seed it was made from: digits, in up to three groups. */
    private const QUESTION = '/^[0-9]{1,12}(?:[.:-][0-9]{1,12}){0,2}$/D';
    /** The game's version: numbers with dots, and one of a few words with a number after a dash. At most the 16 letters of student_live.build. */
    public const BUILD = '/^(?=.{1,16}$)[0-9]{1,4}(?:\.[0-9]{1,4}){0,3}(?:-(?:a|b|rc|dev|pilot|test)[0-9]{0,3})?$/D';
    /** What sync_flags.payload may hold of each kind of event: numbers, switches and words of the server's lists. Never a text. */
    private const KEPT = [
        'answer' => ['game', 'ctx', 'how', 'ok', 'final', 'tries', 'ms', 'wms', 'hints', 'ra', 'wb', 'rushed', 'no_answer', 'timed_out'],
        'game_end' => ['game', 'secs', 'score', 'right', 'total', 'coins', 'quit'],
        'coins' => ['amount', 'reason', 'place'],
        'purchase' => ['item', 'price'],
        'gift_received' => [],
        'collect' => ['key', 'scope', 'coins', 'item'],
        'santa' => ['flyby', 'present', 'part', 'coins'],
        'session' => ['kind', 'place', 'game', 'secs', 'tier', 'fps'],
    ];

    /**
     * @param list<mixed> $list as sent
     * @return array{0: list<array<string,mixed>>, 1: array<int,array<string,mixed>>} the good events in the order to apply
     *         them (the device's own order: time, then its counter), and the refusals by place in the list
     */
    public static function read(array $list): array
    {
        $good = $bad = [];
        foreach ($list as $i => $e) {
            $bytes = is_array($e) ? Uuid::any($e['id'] ?? null) : null;
            try {
                $good[] = ['i' => $i, 'id' => $bytes === null ? null : Uuid::text($bytes)] + self::one($e, $bytes);
            } catch (BadEvent $x) {
                // Only a well-formed id is said back: nothing else of a broken event is repeated.
                $bad[$i] = ['id' => $bytes === null ? null : Uuid::text($bytes), 'r' => 'refused', 'code' => $x->getMessage()];
            }
        }
        usort($good, fn ($a, $b) => [$a['t'], $a['seq'], $a['i']] <=> [$b['t'], $b['seq'], $b['i']]);
        return [$good, $bad];
    }

    /** @return array{bin:string, type:string, t:int, seq:int, bytes:int, d:array<string,mixed>} */
    private static function one(mixed $e, ?string $bytes): array
    {
        if (!is_array($e)) {
            throw new BadEvent('bad_event');
        }
        if ($bytes === null) {
            throw new BadEvent('bad_id');
        }
        $type = $e['type'] ?? null;
        if (!is_string($type)) {
            throw new BadEvent('bad_event');
        }
        if (!in_array($type, self::TYPES, true)) {
            throw new BadEvent('unknown_type');
        }
        $d = $e['d'] ?? [];
        if (!is_array($d) || ($d !== [] && array_is_list($d))) {
            throw new BadEvent('bad_event');
        }
        // As sent, unknown fields and all: this is what the day's byte budget counts, so padding is not free.
        $size = strlen((string) json_encode($d, JSON_INVALID_UTF8_SUBSTITUTE | JSON_UNESCAPED_UNICODE | JSON_PARTIAL_OUTPUT_ON_ERROR));
        if ($size > self::MAX_BYTES[$type]) {
            throw new BadEvent('event_too_big');
        }
        return [
            'bin' => $bytes,
            'type' => $type,
            't' => self::int($e, 't', 1, 9_000_000_000_000_000),
            'seq' => self::int($e, 'seq', 0, 9_000_000_000_000_000, 0),
            'bytes' => $size,
            'd' => match ($type) {
                'answer' => self::answer($d),
                'game_end' => self::gameEnd($d),
                'coins' => [
                    'amount' => self::coins($d, 'amount', 1),
                    'reason' => self::pick($d, 'reason', ['answer', 'play', 'finish', 'found', 'bonus']),
                    // A place the server does not know is "other" from here on: Apply reports it as unknown_place.
                    'place' => Catalog::place(self::word($d, 'place', self::GAME)),
                ],
                'purchase' => [
                    'item' => self::known(self::word($d, 'item', self::ITEM), Catalog::items(), 'unknown_item'),
                    'price' => self::coins($d, 'price', 0, self::MAX_PRICE),
                ],
                'gift_received' => ['gift' => self::word($d, 'gift', '/^g[0-9a-f]{16}$/D')],
                'collect' => [
                    // Whether it is once a day or once for good, what it pays and what prize comes with it: the server's list says, not the device.
                    'key' => $key = self::known(self::word($d, 'key', self::KEY), Catalog::once(), 'unknown_key'),
                    'scope' => Catalog::once()[$key]['scope'],
                    'coins' => self::coins($d, 'coins', 0, self::MAX_COINS, 0),
                    // The school day the game had then: believed only close to midnight (Apply::dayOf).
                    'day' => is_string($d['day'] ?? null) && preg_match('/^20\d\d-\d\d-\d\d$/D', $d['day']) ? $d['day'] : null,
                    // The prize the device names decides nothing: only whether it is the list's own is looked at (not_a_prize).
                    'item' => ($item = self::word($d, 'item', self::ITEM, false)) === null ? null : (Catalog::items()[$item]['id'] ?? Catalog::OTHER),
                ],
                'santa' => [
                    'flyby' => Catalog::flyby(self::word($d, 'flyby', self::FLYBY)),
                    'present' => self::int($d, 'present', 0, 2, 0),
                    'part' => self::pick($d, 'part', ['catch', 'bonus'], 'catch'),
                    'coins' => self::coins($d, 'coins', 0),
                ],
                // Where a child is can stand on a projector: a place or a game the server does not know is left out, never shown.
                'session' => [
                    'kind' => self::pick($d, 'kind', ['start', 'beat', 'end']),
                    'place' => self::oneOf($d['place'] ?? null, array_fill_keys(Catalog::PLACES, true)),
                    'game' => self::oneOf($d['game'] ?? null, Catalog::games()),
                    'secs' => self::int($d, 'secs', 0, 600, 0, true),
                    'tier' => self::oneOf($d['tier'] ?? null, array_fill_keys(Catalog::TIERS, true)),
                    'fps' => self::int($d, 'fps', 0, 255, -1, true),
                ],
            },
        ];
    }

    /**
     * The event as the owner's report keeps it (sync_flags.payload), as JSON: the fields of KEPT, which are numbers,
     * switches and words of the server's own lists. No question, no answer, no id a device made up.
     * @param array<string,mixed> $e one event from read()
     */
    public static function kept(array $e): string
    {
        $d = [];
        foreach (self::KEPT[$e['type']] as $name) {
            $v = $e['d'][$name] ?? null;
            if (is_int($v) || $v === true || (is_string($v) && $v !== '')) {
                $d[$name] = $v;
            }
        }
        return (string) json_encode($d, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    }

    private static function answer(array $d): array
    {
        $choices = $d['choices'] ?? null;
        if ($choices !== null && (!is_array($choices) || !array_is_list($choices) || count($choices) > 12)) {
            throw new BadEvent('bad_event');
        }
        $ctx = self::pick($d, 'ctx', array_keys(self::CTX), 'card');
        $choices = $choices === null ? null : array_map(fn ($c) => self::cut($c, 40), $choices);
        // What the child answered is kept when it is one of the choices or a number. Words a child typed are not: "other".
        $picked = fn (?string $v): ?string => $v === null || in_array($v, $choices ?? [], true) || preg_match(self::NUMBER, $v) ? $v : Catalog::OTHER;
        return [
            'token' => self::word($d, 'skill', '/^[0-9a-f]{8}$/D'),
            'q' => self::said($d, 'q', 200) ?? '',
            'choices' => $choices,
            'picked' => $picked(self::said($d, 'picked', 40)),
            'picked2' => $picked(self::said($d, 'picked2', 40)),
            'right' => self::said($d, 'right', 40),
            'ok' => self::flag($d, 'ok'),
            'final' => isset($d['final_ok']) ? self::flag($d, 'final_ok') : null,
            'tries' => self::int($d, 'tries', 1, 50, 1, true),
            'ms' => isset($d['ms']) ? self::int($d, 'ms', 0, 600000, null, true) : null,
            'wms' => isset($d['wms']) ? self::int($d, 'wms', 0, 600000, null, true) : null,
            'game' => Catalog::where(self::word($d, 'game', self::GAME)),       // a game this server does not know: the answer is kept, under "other"
            'ctx' => self::CTX[$ctx],
            'how' => self::pick($d, 'rt', self::HOW, $ctx === 'inworld' ? 'inworld' : 'choice'),
            'ra' => self::flag($d, 'ra', false),
            'wb' => self::flag($d, 'wb', false),
            'rushed' => self::flag($d, 'rushed', false),
            'no_answer' => self::flag($d, 'no_answer', false),
            'timed_out' => self::flag($d, 'timed_out', false),
            'hints' => self::int($d, 'hints', 0, 50, 0, true),
            'sid' => isset($d['sid']) ? (Uuid::any($d['sid']) ?? throw new BadEvent('bad_event')) : null,
            'item' => self::listed($d, 'item', fn (string $v): bool => preg_match(self::QUESTION, $v) === 1),
            'err' => self::listed($d, 'err', fn (string $v): bool => in_array($v, Catalog::MISTAKES, true)),
            'err2' => self::listed($d, 'err2', fn (string $v): bool => in_array($v, Catalog::MISTAKES, true)),
        ];
    }

    private static function gameEnd(array $d): array
    {
        return [
            'sid' => Uuid::any($d['sid'] ?? null) ?? throw new BadEvent('bad_event'),
            'game' => self::known(self::word($d, 'game', self::GAME), Catalog::games(), 'unknown_game'),
            'secs' => self::int($d, 'secs', 0, 14400, null, true),
            'score' => isset($d['score']) ? self::int($d, 'score', -2_000_000_000, 2_000_000_000, null, true) : null,
            'right' => self::int($d, 'right', 0, 999, 0, true),
            'total' => self::int($d, 'total', 0, 999, 0, true),
            'coins' => self::int($d, 'coins', 0, 65535, 0, true),
            'quit' => self::flag($d, 'quit', false),
        ];
    }

    /** A whole number. Missing: $default, or refused when there is none. Out of range: the nearest end with $clamp, else refused. */
    private static function int(array $d, string $key, int $min, int $max, ?int $default = null, bool $clamp = false): int
    {
        $v = $d[$key] ?? null;
        if ($v === null && $default !== null) {
            return $default;
        }
        if (is_float($v) && floor($v) === $v && abs($v) < 9e15) {
            $v = (int) $v;                       // 12.0 is how some senders write 12
        }
        if (!is_int($v)) {
            throw new BadEvent('bad_event');
        }
        if ($v < $min || $v > $max) {
            return $clamp ? max($min, min($max, $v)) : throw new BadEvent('bad_event');
        }
        return $v;
    }

    /** Coins: never negative, never beyond the most one event may carry. Its own code, so a wrong amount is easy to tell. */
    private static function coins(array $d, string $key, int $min, int $max = self::MAX_COINS, ?int $default = null): int
    {
        $v = $d[$key] ?? $default;
        if (!is_int($v) || $v < $min || $v > $max) {
            throw new BadEvent('bad_amount');
        }
        return $v;
    }

    private static function flag(array $d, string $key, ?bool $default = null): bool
    {
        $v = $d[$key] ?? $default;
        return match (true) {
            is_bool($v) => $v,
            $v === 0, $v === 1 => (bool) $v,
            default => throw new BadEvent('bad_event'),
        };
    }

    /** @param list<string> $from */
    private static function pick(array $d, string $key, array $from, ?string $default = null): string
    {
        $v = $d[$key] ?? $default;
        return is_string($v) && in_array($v, $from, true) ? $v : throw new BadEvent('bad_event');
    }

    /** @param array<string,mixed> $list @return string $id when the list has it, else the event is refused with $code */
    private static function known(string $id, array $list, string $code): string
    {
        return isset($list[$id]) ? $id : throw new BadEvent($code);
    }

    /** @param array<string,mixed> $list @return ?string the value when it is one of the list, else nothing at all */
    private static function oneOf(mixed $v, array $list): ?string
    {
        return is_string($v) && isset($list[$v]) ? $v : null;
    }

    /** An optional word or number that is kept only when $known says so: else "other". Never a reason to refuse the event. */
    private static function listed(array $d, string $key, \Closure $known): ?string
    {
        $v = $d[$key] ?? null;
        if (is_int($v) && $v >= 0) {
            $v = (string) $v;
        }
        return $v === null ? null : (is_string($v) && $known($v) ? $v : Catalog::OTHER);
    }

    /** Machine text: an id of the game's. Plain ASCII by its pattern, so it is safe to look up in an ascii column. */
    private static function word(array $d, string $key, string $pattern, bool $required = true): ?string
    {
        $v = $d[$key] ?? null;
        if ($v === null && !$required) {
            return null;
        }
        return is_string($v) && preg_match($pattern, $v) ? $v : throw new BadEvent('bad_event');
    }

    /** Text a person reads (a question, a choice), cut to fit. A number is taken as its text. Null when it is not there. */
    private static function said(array $d, string $key, int $max): ?string
    {
        $v = $d[$key] ?? null;
        return $v === null ? null : self::cut($v, $max);
    }

    /**
     * Half an emoji or a broken byte (U+FFFD after the server mended the message, Core\Request::mended) is "bad_text":
     * this one event is dropped by the device, the rest of its batch counts.
     */
    private static function cut(mixed $v, int $max): string
    {
        if (is_int($v) || is_float($v)) {
            $v = (string) $v;
        }
        if (!is_string($v)) {
            throw new BadEvent('bad_event');
        }
        if (!mb_check_encoding($v, 'UTF-8') || str_contains($v, "\u{FFFD}")) {
            throw new BadEvent('bad_text');
        }
        // No control characters: this text is later shown on a teacher's screen.
        return mb_substr(trim((string) preg_replace('/[\x00-\x1f\x7f]+/u', ' ', $v)), 0, $max);
    }
}

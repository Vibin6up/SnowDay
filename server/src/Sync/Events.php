<?php
declare(strict_types=1);

namespace SnowDay\Sync;

/**
 * Reads the events of one batch: shape, sizes and ranges only, no database. Each event is good or refused by itself.
 * The format, field by field, is in server/INTERFACE.md ("Sync"): change both together.
 */
final class Events
{
    public const TYPES = ['answer', 'game_end', 'coins', 'purchase', 'gift_received', 'collect', 'santa', 'session'];
    public const MAX_EVENTS = 200;
    public const MAX_EVENT_BYTES = 4096;        // the "d" of one event, as JSON
    public const MAX_COINS = 10000;             // one event; far above any payment, far below what a number column holds
    public const MAX_PRICE = 1000000;
    public const TOO_OLD_MS = 60 * 86400 * 1000;        // by the time inside the id: older is refused, always
    public const ID_AHEAD_MS = 48 * 3600 * 1000;

    private const GAME = '/^[a-z][a-z0-9_]{0,15}$/D';
    private const ITEM = '/^[a-z][A-Za-z0-9_:.-]{0,47}$/D';       // some older ids of yard things have a capital (porch:yardProp:...)
    private const KEY = '/^[a-z0-9][a-z0-9_.:-]{0,39}$/D';
    private const CTX = ['card' => 'break', 'inworld' => 'inworld', 'santa' => 'santa', 'refresher' => 'lesson',
        'placement' => 'placement', 'review' => 'review', 'mp' => 'mp', 'event' => 'event'];
    private const HOW = ['choice', 'typed', 'order', 'build', 'numline', 'tiles', 'inworld', 'voice'];

    /**
     * @param list<mixed> $list as sent
     * @return array{0: list<array<string,mixed>>, 1: array<int,array<string,mixed>>} the good events in the order to apply
     *         them (the device's own order: time, then its counter), and the refusals by place in the list
     */
    public static function read(array $list, int $nowMs): array
    {
        $good = $bad = [];
        foreach ($list as $i => $e) {
            $bytes = is_array($e) ? Uuid::v7($e['id'] ?? null) : null;
            try {
                $good[] = ['i' => $i, 'id' => $bytes === null ? null : Uuid::text($bytes)] + self::one($e, $bytes, $nowMs);
            } catch (BadEvent $x) {
                // Only a well-formed id is said back: nothing else of a broken event is repeated.
                $bad[$i] = ['id' => $bytes === null ? null : Uuid::text($bytes), 'r' => 'refused', 'code' => $x->getMessage()];
            }
        }
        usort($good, fn ($a, $b) => [$a['t'], $a['seq'], $a['i']] <=> [$b['t'], $b['seq'], $b['i']]);
        return [$good, $bad];
    }

    /** @return array{bin:string, type:string, t:int, seq:int, d:array<string,mixed>, raw:array<string,mixed>} */
    private static function one(mixed $e, ?string $bytes, int $nowMs): array
    {
        if (!is_array($e)) {
            throw new BadEvent('bad_event');
        }
        if ($bytes === null) {
            throw new BadEvent('bad_id');
        }
        $made = Uuid::ms($bytes);
        if ($made > $nowMs + self::ID_AHEAD_MS) {
            throw new BadEvent('id_in_future');
        }
        if ($made < $nowMs - self::TOO_OLD_MS) {
            throw new BadEvent('too_old');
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
        if (strlen((string) json_encode($d, JSON_INVALID_UTF8_SUBSTITUTE | JSON_UNESCAPED_UNICODE | JSON_PARTIAL_OUTPUT_ON_ERROR)) > self::MAX_EVENT_BYTES) {
            throw new BadEvent('event_too_big');
        }
        return [
            'bin' => $bytes,
            'type' => $type,
            't' => self::int($e, 't', 1, 9_000_000_000_000_000),
            'seq' => self::int($e, 'seq', 0, 9_000_000_000_000_000, 0),
            'd' => match ($type) {
                'answer' => self::answer($d),
                'game_end' => self::gameEnd($d),
                'coins' => [
                    'amount' => self::coins($d, 'amount', 1),
                    'reason' => self::pick($d, 'reason', ['answer', 'play', 'finish', 'found', 'bonus']),
                    'place' => self::word($d, 'place', self::GAME),
                ],
                'purchase' => ['item' => self::word($d, 'item', self::ITEM), 'price' => self::coins($d, 'price', 0, self::MAX_PRICE)],
                'gift_received' => ['gift' => self::word($d, 'gift', '/^g[0-9a-f]{16}$/D')],
                'collect' => [
                    'key' => self::word($d, 'key', self::KEY),
                    'scope' => self::pick($d, 'scope', ['day', 'ever'], 'day'),
                    'coins' => self::coins($d, 'coins', 0, self::MAX_COINS, 0),
                    'item' => self::word($d, 'item', self::ITEM, false),
                ],
                'santa' => [
                    'flyby' => self::word($d, 'flyby', self::KEY),
                    'present' => self::int($d, 'present', 0, 2, 0),
                    'part' => self::pick($d, 'part', ['catch', 'bonus'], 'catch'),
                    'coins' => self::coins($d, 'coins', 0),
                ],
                'session' => [
                    'kind' => self::pick($d, 'kind', ['start', 'beat', 'end']),
                    'place' => self::word($d, 'place', self::GAME, false),
                    'game' => self::word($d, 'game', self::GAME, false),
                    'secs' => self::int($d, 'secs', 0, 600, 0, true),
                    'tier' => self::word($d, 'tier', '/^[a-z0-9]{1,8}$/D', false),
                    'fps' => self::int($d, 'fps', 0, 255, -1, true),
                ],
            },
            'raw' => $d,
        ];
    }

    private static function answer(array $d): array
    {
        $choices = $d['choices'] ?? null;
        if ($choices !== null && (!is_array($choices) || !array_is_list($choices) || count($choices) > 12)) {
            throw new BadEvent('bad_event');
        }
        $ctx = self::pick($d, 'ctx', array_keys(self::CTX), 'card');
        return [
            'token' => self::word($d, 'skill', '/^[0-9a-f]{8}$/D'),
            'q' => self::said($d, 'q', 200) ?? '',
            'choices' => $choices === null ? null : array_map(fn ($c) => self::cut($c, 40) ?? throw new BadEvent('bad_event'), $choices),
            'picked' => self::said($d, 'picked', 40),
            'picked2' => self::said($d, 'picked2', 40),
            'right' => self::said($d, 'right', 40),
            'ok' => self::flag($d, 'ok'),
            'final' => isset($d['final_ok']) ? self::flag($d, 'final_ok') : null,
            'tries' => self::int($d, 'tries', 1, 50, 1, true),
            'ms' => isset($d['ms']) ? self::int($d, 'ms', 0, 600000, null, true) : null,
            'wms' => isset($d['wms']) ? self::int($d, 'wms', 0, 600000, null, true) : null,
            'game' => self::word($d, 'game', self::GAME),
            'ctx' => self::CTX[$ctx],
            'how' => self::pick($d, 'rt', self::HOW, $ctx === 'inworld' ? 'inworld' : 'choice'),
            'ra' => self::flag($d, 'ra', false),
            'wb' => self::flag($d, 'wb', false),
            'rushed' => self::flag($d, 'rushed', false),
            'no_answer' => self::flag($d, 'no_answer', false),
            'timed_out' => self::flag($d, 'timed_out', false),
            'hints' => self::int($d, 'hints', 0, 50, 0, true),
            'sid' => isset($d['sid']) ? (Uuid::any($d['sid']) ?? throw new BadEvent('bad_event')) : null,
            'item' => self::word($d, 'item', '/^[\x21-\x7e]{1,40}$/D', false),
            'err' => self::word($d, 'err', '/^[a-z0-9_]{1,24}$/D', false),
            'err2' => self::word($d, 'err2', '/^[a-z0-9_]{1,24}$/D', false),
        ];
    }

    private static function gameEnd(array $d): array
    {
        return [
            'sid' => Uuid::any($d['sid'] ?? null) ?? throw new BadEvent('bad_event'),
            'game' => self::word($d, 'game', self::GAME),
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
        return $v === null ? null : (self::cut($v, $max) ?? throw new BadEvent('bad_event'));
    }

    private static function cut(mixed $v, int $max): ?string
    {
        if (is_int($v) || is_float($v)) {
            $v = (string) $v;
        }
        if (!is_string($v) || !mb_check_encoding($v, 'UTF-8')) {
            return null;
        }
        // No control characters: this text is later shown on a teacher's screen.
        return mb_substr(trim((string) preg_replace('/[\x00-\x1f\x7f]+/u', ' ', $v)), 0, $max);
    }
}

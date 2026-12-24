<?php
declare(strict_types=1);

namespace SnowDay\Sync;

use SnowDay\Classes\Work;
use SnowDay\Core\Db;
use SnowDay\Settings\SkillList;

/**
 * Things chosen: look, equipped items, porch and house, the child's own preferences, progress marks. Each is a small JSON
 * document with a revision. The last accepted write wins, per section; a device that saw an older revision is told to take
 * the server's copy and changes nothing. Coins and items are never here, so no device can write over a balance.
 *
 * A section holds the game's own ids, numbers and switches, and nothing a child typed (D60, D73): a text or a field
 * name is kept only when Catalog::known() has it. Any other text is stored as "other" and any other field is left out;
 * the answer says how many ("cleaned"). So a pet's name, or a sentence hidden in a made-up field, is in no save.
 */
final class Sections
{
    /** name => most bytes as JSON (PLAT-54). The column is <name>_json, its revision <name>_rev. */
    public const LIMITS = ['look' => 2048, 'equip' => 4096, 'porch' => 8192, 'prefs' => 2048, 'progress' => 16384];
    /** The most each number of a practice spot can be: right, wrong, still needed, due at which answer. */
    private const PRACTICE = [9999, 9999, 9, 1000000000];
    /** And of a skill in "history": right, answers, right and answers of the last two weeks, the last four tries (a number of js/core/remediation.js; 63 at most today). */
    private const HISTORY = [99999, 99999, 99999, 99999, 99999];
    /** The most names one request may carry: the five there are, and room for a newer game's. More is refused whole, before anything is stored. */
    public const MAX_NAMES = 8;
    /** Every name this server does not know is answered once, under this name: a made-up name is never said back. */
    public const UNKNOWN = 'other';

    /**
     * @param object|null $sent {name: {rev, value?}}: with a value it is a write, without one "this is what I have"
     * @return array{0: array<string,array<string,mixed>>, 1: ?array<string,mixed>} the answer for each name, and the row as it is now (null: not read)
     */
    public static function apply(Db $db, int $userId, ?object $sent, string $now): array
    {
        $out = $writes = $reads = $cleaned = [];
        foreach ((array) $sent as $name => $entry) {
            $name = (string) $name;
            $rev = is_object($entry) ? ($entry->rev ?? null) : null;
            if (!isset(self::LIMITS[$name])) {
                $out[self::UNKNOWN] = ['r' => 'refused', 'code' => 'unknown_section', 'n' => ($out[self::UNKNOWN]['n'] ?? 0) + 1];
            } elseif (!is_int($rev) || $rev < 0) {
                $out[$name] = ['r' => 'refused', 'code' => 'bad_section'];
            } elseif (!property_exists($entry, 'value')) {
                $reads[$name] = $rev;
            } else {
                $why = self::problem($entry->value, self::LIMITS[$name]);
                if ($why === null) {
                    $n = 0;
                    $writes[$name] = [$rev, self::clean($entry->value, $n)];
                    $cleaned[$name] = $n;
                } else {
                    $out[$name] = ['r' => 'refused', 'code' => $why];
                }
            }
        }
        if (!$writes && !$reads) {
            return [$out, null];
        }
        if (!$writes) {
            $row = $db->one('SELECT * FROM player_profiles WHERE user_id = ?', [$userId]);
            return [$out + self::newer($row, $reads), $row];
        }
        return Work::run($db, function () use ($db, $userId, $now, $out, $writes, $reads, $cleaned): array {
            // The row is the lock: two devices that save at the same moment take turns, and the second sees the first.
            $row = $db->one('SELECT * FROM player_profiles WHERE user_id = ? FOR UPDATE', [$userId]);
            if ($row === null) {
                $db->run("INSERT INTO player_profiles (user_id, look_json, equip_json, porch_json, prefs_json, progress_json, created_at, updated_at)
                    VALUES (?, '{}', '{}', '{}', '{}', '{}', ?, ?) ON DUPLICATE KEY UPDATE user_id = user_id", [$userId, $now, $now]);
                $row = $db->one('SELECT * FROM player_profiles WHERE user_id = ? FOR UPDATE', [$userId]);
            }
            $set = [];
            foreach ($writes as $name => [$rev, $value]) {
                $have = (int) $row["{$name}_rev"];
                $same = self::canonical($value) === self::canonical(json_decode($row["{$name}_json"]));
                if ($rev === $have && !$same) {
                    $row["{$name}_json"] = $set["{$name}_json"] = json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
                    $row["{$name}_rev"] = $set["{$name}_rev"] = $have + 1;
                    $out[$name] = ['r' => 'ok', 'rev' => $have + 1] + ($cleaned[$name] ? ['cleaned' => $cleaned[$name]] : []);
                } elseif ($same) {
                    // Sent again after a lost reply, or nothing new: already so.
                    $out[$name] = ['r' => 'ok', 'rev' => $have] + ($cleaned[$name] ? ['cleaned' => $cleaned[$name]] : []);
                } else {
                    $out[$name] = ['r' => 'conflict', 'rev' => $have, 'value' => json_decode($row["{$name}_json"])];
                }
            }
            if ($set) {
                $row['rev'] = $set['rev'] = (int) $row['rev'] + intdiv(count($set), 2);
                $row['updated_at'] = $set['updated_at'] = $now;
                $db->run('UPDATE player_profiles SET ' . implode(', ', array_map(fn ($c) => "$c = ?", array_keys($set))) . ' WHERE user_id = ?', [...array_values($set), $userId]);
            }
            return [$out + self::newer($row, $reads), $row];
        });
    }

    /** Every section as GET /me/save gives it: {rev, value}. @return array<string,array{rev:int, value:object}> */
    public static function all(?array $row): array
    {
        $out = [];
        foreach (self::LIMITS as $name => $_) {
            $value = json_decode($row["{$name}_json"] ?? '{}');
            $out[$name] = ['rev' => (int) ($row["{$name}_rev"] ?? 0), 'value' => is_object($value) ? $value : new \stdClass()];
        }
        return $out;
    }

    /** The sections where the server has another revision than the device says it has. */
    private static function newer(?array $row, array $reads): array
    {
        $out = [];
        foreach ($reads as $name => $rev) {
            $have = self::all($row)[$name];
            if ($have['rev'] !== $rev) {
                $out[$name] = ['r' => 'take'] + $have;
            }
        }
        return $out;
    }

    /**
     * How the child does in each skill, so that a new device goes on where the last one stopped: {at: {code: five numbers}, next: code}.
     * A code in "at" is SkillList::code() of a skill of this server, "next" the token of a skill and a grade (the refresher lesson that
     * waits). Never a skill id, a grade or a level (D73). One entry for each skill at most: about 4,000 bytes. Null: nothing to keep.
     */
    private static function history(mixed $v, int &$n): ?object
    {
        static $codes = null;
        $codes ??= array_fill_keys(array_map(SkillList::code(...), array_keys(SkillList::all())), true);
        if (!is_object($v)) {
            $n++;
            return null;
        }
        $at = [];
        foreach (is_object($v->at ?? null) ? (array) $v->at : [] as $code => $five) {
            if (isset($codes[$code]) && is_array($five) && array_is_list($five) && count($five) === 5) {
                $at[$code] = array_map(fn (mixed $x, int $most): int => is_int($x) || is_float($x) ? (int) max(0, min($most, $x)) : 0, $five, self::HISTORY);
                $n += (int) ($at[$code] !== $five);
            } else {
                $n++;
            }
        }
        $next = $v->next ?? null;
        $good = is_string($next) && preg_match('/^[0-9a-f]{8}$/D', $next) && SkillList::fromToken($next) !== null;
        $n += (int) ($next !== null && !$good) + count(array_diff_key((array) $v, ['at' => 1, 'next' => 1]));
        return (object) (['at' => (object) $at] + ($good ? ['next' => $next] : []));
    }

    /** How many names the request carries, known or not. */
    public static function count(?object $sent): int
    {
        return count((array) $sent);
    }

    /**
     * The document as it is stored: every text that is not a word of the game is "other", every field with another name
     * is left out. $n counts both.
     */
    public static function clean(mixed $v, int &$n): mixed
    {
        if (is_object($v)) {
            $out = [];
            foreach ((array) $v as $key => $inner) {
                if ($key === 'practice') {
                    $inner = self::practice($inner, $n);
                    $inner === null || $out[$key] = $inner;
                } elseif ($key === 'history') {
                    $inner = self::history($inner, $n);
                    $inner === null || $out[$key] = $inner;
                } elseif (Catalog::known((string) $key)) {
                    $out[(string) $key] = self::clean($inner, $n);
                } else {
                    $n++;
                }
            }
            return (object) $out;
        }
        if (is_array($v)) {
            return array_map(function ($inner) use (&$n) {
                return self::clean($inner, $n);
            }, $v);
        }
        if (is_string($v) && !Catalog::known($v)) {
            $n++;
            return Catalog::OTHER;
        }
        return $v;
    }

    /**
     * What a child still has to practise at the picture questions (D106): numbers only, {n, at: {spot: [right, wrong, need, due]}},
     * with 52 spots at most. The same limits as normPractice() in js/core/save.js; anything else in it is left out.
     * About 1,500 bytes at the very most. Null: nothing left to keep.
     */
    private static function practice(mixed $v, int &$n): ?object
    {
        $whole = fn (mixed $x, int $most): int => is_int($x) || is_float($x) ? (int) max(0, min($most, $x)) : 0;
        $at = [];
        foreach (is_object($v) && is_object($v->at ?? null) ? (array) $v->at : [] as $spot => $four) {
            if (preg_match('/^(?:[0-9]|[1-4][0-9]|5[01])$/D', (string) $spot) && is_array($four) && array_is_list($four) && count($four) === 4) {
                $at[$spot] = array_map($whole, $four, self::PRACTICE);
                $n += (int) ($at[$spot] !== $four);
            } else {
                $n++;
            }
        }
        if (!$at) {
            $n++;
            return null;
        }
        $n += count(array_diff_key((array) $v, ['n' => 1, 'at' => 1]));
        return (object) ['n' => $whole($v->n ?? 0, 1000000000), 'at' => (object) $at];
    }

    /**
     * Why this document may not be stored at all, or null. Its shape and size, and no skill id, standard code or question
     * grade (D73: those never sit in a save). What its texts may be is clean()'s business.
     */
    public static function problem(mixed $value, int $limit): ?string
    {
        if (!is_object($value)) {
            return 'bad_section';
        }
        $text = json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PARTIAL_OUTPUT_ON_ERROR);
        if (!is_string($text) || strlen($text) > $limit) {
            return 'section_too_big';
        }
        return self::fine($value, 0) ? null : 'bad_section';
    }

    private static function fine(mixed $v, int $depth): bool
    {
        if (is_object($v) || is_array($v)) {
            if ($depth >= 8) {
                return false;
            }
            foreach ((array) $v as $key => $inner) {
                if (is_object($v) && (self::tells((string) $key) || preg_match('/^(q_?grade|question_?grade|grade$)/i', (string) $key))) {
                    return false;
                }
                if (!self::fine($inner, $depth + 1)) {
                    return false;
                }
            }
            return true;
        }
        if (is_string($v)) {
            return !self::tells($v);
        }
        return $v === null || is_bool($v) || is_int($v) || (is_float($v) && is_finite($v));
    }

    /** Does this text name a skill of the game, or a standard? */
    private static function tells(string $text): bool
    {
        static $ids = null, $codes = null;
        if ($ids === null) {
            $ids = $codes = [];
            foreach (SkillList::all() as $id => $skill) {
                $ids[$id] = true;
                $codes += array_fill_keys(array_filter($skill['codes']), true);
            }
        }
        foreach (preg_split('/[^A-Za-z0-9_]+/', $text) ?: [] as $word) {
            if (isset($ids[$word])) {
                return true;
            }
        }
        foreach (preg_split('/[^A-Za-z0-9.]+/', $text) ?: [] as $word) {
            if (isset($codes[$word])) {
                return true;
            }
        }
        return false;
    }

    /** The same document always gives the same text, whatever order its keys came in (MySQL re-orders a stored object). */
    private static function canonical(mixed $v): string
    {
        $sort = function (mixed $v) use (&$sort): mixed {
            if (is_object($v)) {
                $a = array_map($sort, (array) $v);
                ksort($a, SORT_STRING);
                return (object) $a;
            }
            return is_array($v) ? array_map($sort, $v) : $v;
        };
        return (string) json_encode($sort($v), JSON_PARTIAL_OUTPUT_ON_ERROR);
    }
}

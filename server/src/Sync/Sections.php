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
 */
final class Sections
{
    /** name => most bytes as JSON (PLAT-54). The column is <name>_json, its revision <name>_rev. */
    public const LIMITS = ['look' => 2048, 'equip' => 4096, 'porch' => 8192, 'prefs' => 2048, 'progress' => 16384];

    /**
     * @param object|null $sent {name: {rev, value?}}: with a value it is a write, without one "this is what I have"
     * @return array{0: array<string,array<string,mixed>>, 1: ?array<string,mixed>} the answer for each name, and the row as it is now (null: not read)
     */
    public static function apply(Db $db, int $userId, ?object $sent, string $now): array
    {
        $out = $writes = $reads = [];
        foreach ((array) $sent as $name => $entry) {
            $name = (string) $name;
            $rev = is_object($entry) ? ($entry->rev ?? null) : null;
            if (!isset(self::LIMITS[$name])) {
                $out[$name] = ['r' => 'refused', 'code' => 'unknown_section'];
            } elseif (!is_int($rev) || $rev < 0) {
                $out[$name] = ['r' => 'refused', 'code' => 'bad_section'];
            } elseif (!property_exists($entry, 'value')) {
                $reads[$name] = $rev;
            } else {
                $why = self::problem($entry->value, self::LIMITS[$name]);
                if ($why === null) {
                    $writes[$name] = [$rev, $entry->value];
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
        return Work::run($db, function () use ($db, $userId, $now, $out, $writes, $reads): array {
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
                    $out[$name] = ['r' => 'ok', 'rev' => $have + 1];
                } elseif ($same) {
                    $out[$name] = ['r' => 'ok', 'rev' => $have];        // sent again after a lost reply, or nothing new: already so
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
     * Why this document may not be stored, or null. Machine values only: ids, numbers, colours, switches. No sentence a child
     * typed (others will see porches), and no skill id, standard code or question grade (D73: those never sit in a save).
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
                if (is_object($v) && (!preg_match('/^[A-Za-z0-9_.:-]{1,48}$/D', (string) $key) || self::tells((string) $key)
                    || preg_match('/^(q_?grade|question_?grade|grade$)/i', (string) $key))) {
                    return false;
                }
                if (!self::fine($inner, $depth + 1)) {
                    return false;
                }
            }
            return true;
        }
        if (is_string($v)) {
            return preg_match('/^[A-Za-z0-9_.:#,+\/-]{0,64}$/D', $v) === 1 && !self::tells($v);       // no space: a word, never a sentence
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

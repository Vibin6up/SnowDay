<?php
declare(strict_types=1);

namespace SnowDay\System;

use SnowDay\Core\Db;

/** Names of people in crash reports. The game sends none on purpose, but the text of an error can quote what it was working on. */
final class CrashReports
{
    /** The text without anybody's name: of any account of this site, and whatever looks like a name as the game writes one ("Maya R."). */
    public static function withoutNames(Db $db, string $text): string
    {
        if ($text === '') {
            return '';
        }
        $text = (string) preg_replace('/(?<![\p{L}\p{N}])\p{Lu}[\p{L}\'-]{1,20} \p{Lu}[\p{L}]{0,2}\.(?![\p{L}\p{N}])/u', '[name]', $text);
        // Also the first word of a name alone. "Map" or "Set" may be somebody's name: then a report says [name] there, which does no harm.
        preg_match_all('/[\p{L}][\p{L}\'-]{2,23}/u', $text, $m);
        $words = array_slice(array_values(array_unique(array_map(mb_strtolower(...), $m[0]))), 0, 400);
        if (!$words) {
            return $text;
        }
        $found = $db->all("SELECT DISTINCT display_name FROM users WHERE SUBSTRING_INDEX(display_name, ' ', 1) IN (" . implode(', ', array_fill(0, count($words), '?')) . ')', $words);
        foreach ($found as ['display_name' => $name]) {
            foreach (self::forms($name) as $form) {
                $text = (string) preg_replace(self::pattern($form), '[name]', $text);
            }
        }
        return $text;
    }

    /** Removes reports with one of these names or ids in them. For a deleted child or class. @param list<string> $names of people: the first word counts too @param list<string> $whole */
    public static function sweep(Db $db, array $names, array $whole = []): int
    {
        $forms = array_values(array_unique(array_merge(array_filter($whole), ...array_map(self::forms(...), $names))));
        if (!$forms) {
            return 0;
        }
        $gone = 0;
        foreach ($db->all('SELECT id, message, stack FROM client_errors') as $row) {
            foreach ($forms as $form) {
                if (preg_match(self::pattern($form), $row['message'] . "\n" . $row['stack'])) {
                    $gone += $db->run('DELETE FROM client_errors WHERE id = ?', [$row['id']]);
                    break;
                }
            }
        }
        return $gone;
    }

    /** "Maya R." is found whole and as "Maya". @return list<string> */
    private static function forms(string $name): array
    {
        $first = explode(' ', trim($name))[0];
        return array_values(array_filter(array_unique([trim($name), mb_strlen($first) >= 3 ? $first : '']), fn (string $f): bool => $f !== ''));
    }

    private static function pattern(string $form): string
    {
        return '/(?<![\p{L}\p{N}])' . preg_quote($form, '/') . '(?![\p{L}\p{N}])/iu';
    }
}

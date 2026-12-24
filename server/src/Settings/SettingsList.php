<?php
declare(strict_types=1);

namespace SnowDay\Settings;

use SnowDay\Core\Flags;

/** Reads server/config/settings.php, and says whether a value may be saved. */
final class SettingsList
{
    /** @return array<string,array<string,mixed>> */
    public static function all(): array
    {
        static $list = null;
        return $list ??= require __DIR__ . '/../../config/settings.php';
    }

    /** The settings that can have a value of their own in this place: "class" or "child". @return array<string,array<string,mixed>> */
    public static function of(string $scope): array
    {
        return array_filter(self::all(), fn ($one) => !isset($one['home']) && in_array($scope, $one['scope'], true));
    }

    /** The values for the whole site, which are the owner's: what they are now. @return list<array<string,mixed>> */
    public static function site(Flags $flags): array
    {
        $out = [];
        foreach (array_filter(self::all(), fn ($one) => isset($one['flag'])) as $key => $one) {
            $out[] = ['key' => $key, 'flag' => $one['flag'], 'value' => $flags->get($one['flag'])] + array_intersect_key($one, array_flip(['label', 'group', 'type', 'scope', 'who']));
        }
        return $out;
    }

    /** Not on any teacher page yet, and why: setting => reason. Their values are kept and answered as always. @return array<string,string> */
    public static function hidden(): array
    {
        return array_map(fn ($one) => $one['hidden'], array_filter(self::all(), fn ($one) => isset($one['hidden'])));
    }

    /** What the dashboard needs to draw its controls: not the hidden ones. @return list<array<string,mixed>> */
    public static function describe(): array
    {
        $out = [];
        foreach (array_diff_key(self::of('class') + self::of('child'), self::hidden()) as $key => $one) {
            $out[] = ['key' => $key, 'support' => $one['support'] ?? false] + array_intersect_key($one, array_flip(['label', 'group', 'type', 'allowed', 'default', 'scope', 'who']));
        }
        return $out;
    }

    /** Why this may not be saved, naming the key, or null. A null value means "no value of its own". */
    public static function problem(string $key, mixed $value, string $scope, string $role): ?string
    {
        $one = self::all()[$key] ?? null;
        $name = '"' . mb_substr($key, 0, 40) . '"';
        $settable = $one !== null && isset(self::of($scope)[$key]);
        return match (true) {
            $one === null => "$name is not a setting.",
            isset($one['removed']) => "$name is gone. {$one['removed']}",
            isset($one['home']) => "$name is changed in another place: {$one['home']}.",
            $one['scope'] === ['device'] => "$name stays on the device and is not saved here.",
            $one['who'] === 'nobody' => "$name cannot be changed.",
            $one['who'] === 'owner' && $role !== 'owner' => "Only the owner can change $name.",
            !$settable => "$name can be set for " . ($scope === 'child' ? 'a whole class' : 'one student') . ' only.',
            $value === null && $scope === 'class' && self::isColumn($key) => "$name needs a value for the class.",
            $value !== null && !self::fits($one, $value) => "$name must be " . self::words($one['allowed'], $one['names'] ?? []) . '.',
            default => null,
        };
    }

    /** Exact, so that 1 is not true and "5" is not 5. */
    public static function fits(array $one, mixed $value): bool
    {
        return in_array($value, $one['allowed'], true);
    }

    /** Kept in a column of its own, not in game_json. */
    public static function isColumn(string $key): bool
    {
        return str_contains($key, '_');
    }

    private static function words(array $allowed, array $names): string
    {
        $words = array_map(fn ($v) => is_string($v) ? $v : $names[$v] ?? json_encode($v), $allowed);
        $last = array_pop($words);
        return $words ? implode(', ', $words) . " or $last" : $last;
    }
}

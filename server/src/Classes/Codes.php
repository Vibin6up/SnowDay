<?php
declare(strict_types=1);

namespace SnowDay\Classes;

/** Class codes (PLAT-40): six of 20 signs that cannot be mixed up, stored as KTM4R7 and shown as KTM-4R7. */
final class Codes
{
    public const SIGNS = 'CDFHJKMNPRTVWX234679';
    /** Without vowels no word can form; these come close enough to one. */
    private const UGLY = '/KKK|FCK|FKN|FKK|FKC|DMN|CNT|PRN|DCK|CCK|WTF|666/';

    public static function make(): string
    {
        do {
            $code = '';
            while (strlen($code) < 6) {
                $code .= self::SIGNS[random_int(0, strlen(self::SIGNS) - 1)];
            }
        } while (self::isUgly($code));
        return $code;
    }

    public static function isUgly(string $code): bool
    {
        return preg_match(self::UGLY, $code) === 1;
    }

    /** What a child typed, as it is stored; null when it cannot be a code. Never ask the database with anything else (error 1267). */
    public static function tidy(string $typed): ?string
    {
        $code = strtoupper((string) preg_replace('/[\s\-\x{2010}-\x{2015}]+/u', '', $typed));
        return preg_match('/^[' . self::SIGNS . ']{6}$/D', $code) ? $code : null;
    }

    public static function show(?string $code): ?string
    {
        return $code === null ? null : substr($code, 0, 3) . '-' . substr($code, 3);
    }
}

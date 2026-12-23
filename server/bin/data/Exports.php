<?php
declare(strict_types=1);

namespace SnowDay\Bin;

/** Files with children's data beside the private config: exports/ and before-restore/. A deleted child must not live on in them. */
final class Exports
{
    public const KEEP_DAYS = 30;              // an export nobody took away
    public const SAFETY_DAYS = 7;             // before-restore/: the copy restore.sh makes of what it replaces

    /** Removes every export about this child or class, also a class's file with the child in it. @return list<string> the files that went */
    public static function forget(string $publicId): array
    {
        $gone = [];
        foreach (glob(Deletions::folder() . '/exports/*') ?: [] as $file) {
            if (is_file($file) && (str_contains(basename($file), $publicId) || self::has($file, $publicId))) {
                if (!@unlink($file)) {
                    throw new NoteError("Cannot remove $file, which holds the deleted data. Remove it by hand.");
                }
                $gone[] = $file;
            }
        }
        return $gone;
    }

    private static function has(string $file, string $word): bool
    {
        $h = fopen($file, 'rb');
        $tail = '';
        while (!feof($h)) {
            $tail .= (string) fread($h, 1 << 20);
            if (str_contains($tail, $word)) {
                return true;
            }
            $tail = substr($tail, -strlen($word));
        }
        return false;
    }

    /** Nightly. @return array{exports:int, safety_copies:int} */
    public static function prune(int $now, bool $dry): array
    {
        $done = ['exports' => 0, 'safety_copies' => 0];
        foreach (['exports' => ['exports/*', self::KEEP_DAYS], 'safety_copies' => ['before-restore/*', self::SAFETY_DAYS]] as $kind => [$where, $days]) {
            foreach (glob(Deletions::folder() . "/$where") ?: [] as $file) {
                if (is_file($file) && filemtime($file) < $now - $days * 86400) {
                    $dry || unlink($file) || throw new \RuntimeException("Cannot remove $file");
                    $done[$kind]++;
                }
            }
        }
        return $done;
    }
}

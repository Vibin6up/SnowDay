<?php
declare(strict_types=1);

namespace SnowDay\Bin;

/**
 * deletions.log beside the private config: what was deleted, outside the database. A backup from before still has the child, and
 * the policy (legal/retention.html) promises to delete again after a restore. One line each: the number, when the account was made
 * and a hash of its public id. Never a name. The nightly job drops lines older than the oldest backup.
 */
final class Deletions
{
    public const KEEP_DAYS = 100;             // the longest life of a backup is about 60 days

    public static ?string $folder = null;     // set by the scripts: the folder of the private config

    public static function file(): string
    {
        return (self::$folder ?? throw new \LogicException('Deletions::$folder is not set')) . '/deletions.log';
    }

    public static function note(string $kind, int $id, string $publicId, string $made, int $now): void
    {
        $line = json_encode(['at' => gmdate('Y-m-d H:i:s', $now), 'kind' => $kind, 'id' => $id, 'made' => $made, 'mark' => hash('sha256', $publicId)]);
        $new = !is_file(self::file());
        if (@file_put_contents(self::file(), "$line\n", FILE_APPEND | LOCK_EX) === false) {
            throw new \RuntimeException('Cannot write ' . self::file() . ', so nothing was deleted.');
        }
        $new && chmod(self::file(), 0600);
    }

    /** @return list<array{at:string, kind:string, id:int, made:string, mark:string}> */
    public static function all(): array
    {
        $lines = is_file(self::file()) ? file(self::file(), FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) : [];
        return array_values(array_filter(array_map(fn ($l) => json_decode($l, true), $lines), is_array(...)));
    }

    /** How many lines are too old, and drops them. */
    public static function trim(int $now, bool $dry): int
    {
        $keep = array_filter(self::all(), fn ($l) => $l['at'] >= gmdate('Y-m-d H:i:s', $now - self::KEEP_DAYS * 86400));
        $old = count(self::all()) - count($keep);
        if ($old && !$dry) {
            $tmp = self::file() . '.new';
            touch($tmp);
            chmod($tmp, 0600);
            file_put_contents($tmp, implode('', array_map(fn ($l) => json_encode($l) . "\n", $keep)));
            rename($tmp, self::file());
        }
        return $old;
    }
}

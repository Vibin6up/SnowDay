<?php
declare(strict_types=1);

namespace SnowDay\Bin;

/** The files beside the private config could not be written or removed. Not a database error, although that is a RuntimeException too. */
final class NoteError extends \RuntimeException
{
}

/**
 * deletions.log beside the private config: what was deleted, outside the database. A backup from before still has the child, and
 * the policy (legal/retention.html) promises to delete again after a restore. One line each: the number, when the account was made
 * and a hash of its public id. Never a name. Nothing ever shortens this file: a wrong clock must not make us forget.
 */
final class Deletions
{
    public static ?string $folder = null;     // the folder of the private config; whoever deletes sets it

    public static function folder(): string
    {
        return self::$folder ?? throw new \LogicException('Deletions::$folder is not set');
    }

    public static function file(): string
    {
        return self::folder() . '/deletions.log';
    }

    /** @param array<string,int> $more for the kind "agreement": the parent's number (TakenBack) */
    public static function note(string $kind, int $id, string $publicId, string $made, int $now, array $more = []): void
    {
        $line = json_encode(['at' => gmdate('Y-m-d H:i:s', $now), 'kind' => $kind, 'id' => $id, 'made' => $made, 'mark' => hash('sha256', $publicId)] + $more);
        $new = !is_file(self::file());
        if (@file_put_contents(self::file(), "$line\n", FILE_APPEND | LOCK_EX) === false) {
            throw new NoteError('Cannot write ' . self::file() . ', so nothing was deleted.');
        }
        $new && chmod(self::file(), 0600);
    }

    /** @param list<string> $files other lists to read as well, such as the one of the site a backup came from
     *  @return list<array{at:string, kind:string, id:int, made:string, mark:string}> */
    public static function all(array $files = []): array
    {
        $lines = [];
        foreach (array_unique([self::file(), ...$files]) as $file) {
            array_push($lines, ...(is_file($file) ? file($file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) : []));
        }
        $all = [];
        foreach ($lines as $n => $line) {
            $one = json_decode($line, true);
            if (!is_array($one) || !isset($one['kind'], $one['id'], $one['mark'])) {
                // Skipping it in silence would leave a child in the database who should be gone.
                throw new NoteError('Line ' . ($n + 1) . ' of the deletion list cannot be read. Ask the developer; nothing was done.');
            }
            $all[] = $one;
        }
        return $all;
    }
}

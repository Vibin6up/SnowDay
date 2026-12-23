<?php
declare(strict_types=1);

namespace SnowDay\Bin;

use SnowDay\Core\Db;

/** The files beside the private config could not be written or removed. Not a database error, although that is a RuntimeException too. */
final class NoteError extends \RuntimeException
{
}

/**
 * deletions.log beside the private config: what was deleted, outside the database. A backup from before still has the child, and
 * the policy (legal/retention.html) promises to delete again after a restore. One line each: the number, when the account was made
 * and a hash of its public id. Never a name. Nothing ever shortens this file: a wrong clock must not make us forget. A note whose
 * deletion was undone by the database gets a line "kept" after it, and all() leaves both out.
 */
final class Deletions
{
    public static ?string $folder = null;     // the folder of the private config; whoever deletes sets it

    /** @var list<array{string, int, string, string}> noted since settled() began */
    private static array $fresh = [];

    public static function folder(): string
    {
        return self::$folder ?? throw new \LogicException('Deletions::$folder is not set');
    }

    public static function file(): string
    {
        return self::folder() . '/deletions.log';
    }

    public static function note(string $kind, int $id, string $publicId, string $made, int $now): void
    {
        self::write($kind, $id, $publicId, $made, $now);
        self::$fresh[] = [$kind, $id, $publicId, $made];
    }

    /**
     * Around a transaction that notes a deletion as its last step. The note is in a file, so the database cannot take it back when the
     * transaction fails after it, or runs again and then ends otherwise. So: whoever was noted and is still there was not deleted.
     */
    public static function settled(Db $db, callable $work): mixed
    {
        self::$fresh = [];
        try {
            return $work();
        } finally {
            foreach (self::$fresh as [$kind, $id, $publicId, $made]) {
                try {
                    // With the row held, so that a deletion that does succeed can only be noted after this line.
                    $db->transaction(function (Db $db) use ($kind, $id, $publicId, $made): void {
                        if ($db->one('SELECT id FROM ' . ($kind === 'class' ? 'classes' : 'users') . ' WHERE id = ? AND public_id = ? FOR UPDATE', [$id, $publicId]) !== null) {
                            self::write('kept', $id, $publicId, $made, time());
                        }
                    });
                } catch (\Throwable $e) {
                    error_log("Snow Day: could not see whether number $id is deleted, although deletions.log says so. " . $e::class);
                }
            }
            self::$fresh = [];
        }
    }

    /** Kind "agreement": nobody was deleted, a parent took an agreement for this child back (TakenBack). */
    public static function takenBack(int $child, string $publicId, string $made, int $parent, int $at): void
    {
        self::write('agreement', $child, $publicId, $made, $at, ['parent' => $parent]);
    }

    /** @param array<string,int> $more */
    private static function write(string $kind, int $id, string $publicId, string $made, int $now, array $more = []): void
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
        return array_merge(...array_map(self::read(...), array_values(array_unique([self::file(), ...$files]))));
    }

    /** One list. A "kept" speaks only of the lines before it in the same file. */
    private static function read(string $file): array
    {
        $all = [];
        foreach (is_file($file) ? file($file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) : [] as $n => $line) {
            $one = json_decode($line, true);
            if (!is_array($one) || !isset($one['kind'], $one['id'], $one['mark'])) {
                // Skipping it in silence would leave a child in the database who should be gone.
                throw new NoteError('Line ' . ($n + 1) . ' of the deletion list cannot be read. Ask the developer; nothing was done.');
            }
            if ($one['kind'] === 'kept') {
                $all = array_filter($all, fn (array $was): bool => $was['kind'] === 'agreement' || [$was['id'], $was['mark']] !== [$one['id'], $one['mark']]);
                continue;
            }
            $all[] = $one;
        }
        return array_values($all);
    }
}

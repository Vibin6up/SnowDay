<?php
declare(strict_types=1);

namespace SnowDay\Owner;

use SnowDay\Auth\{Accounts, SchoolDomain};
use SnowDay\Core\{ApiError, Call, Db, Fields};

/**
 * What every change here shares. Locks are taken in this order: the account, then the teacher code. READ COMMITTED, so that
 * whatever is read after a lock is what the one before us left behind.
 */
final class Work
{
    public static function run(Db $db, callable $work): mixed
    {
        for ($try = 1; ; $try++) {
            $db->pdo()->exec('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
            try {
                return $db->transaction($work);
            } catch (\PDOException $e) {
                // 1213: the database broke a tie between two transactions and undid ours. Doing it again is the cure.
                if (($e->errorInfo[1] ?? 0) !== 1213 || $try === 4) {
                    throw $e;
                }
                usleep(random_int(5_000, 40_000) * $try);
            }
        }
    }

    /** Numbers and words from our own lists, and the domain of a rule: never a name, an address or a code. */
    public static function audit(Call $call, string $action, string $type, ?int $targetId, array $details = []): void
    {
        $call->app->db->run('INSERT INTO audit_log (actor_id, actor_role, action, target_type, target_id, details, ip_hmac, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [$call->caller->userId, $call->caller->role, $action, $type, $targetId,
            $details ? json_encode($details, JSON_THROW_ON_ERROR) : null, Accounts::network($call->app, $call->request->ip), self::now()]);
    }

    /** The number of a row in an address. */
    public static function rowId(Call $call, string $name): int
    {
        return preg_match('/^[1-9]\d{0,8}$/D', $call->ids[$name]) ? (int) $call->ids[$name] : throw ApiError::of('not_found');
    }

    /** A field nobody knows is refused, not ignored: "role": "owner" beside a good field must not look as if it worked. */
    public static function only(Call $call, Fields $f, string ...$names): void
    {
        foreach (array_diff(array_keys($call->body), $names) as $other) {
            $f->problem((string) $other, 'This cannot be set here.');
        }
    }

    /** A note for the owner's own eyes. Without addresses: a preset or a code tied to one does not keep it either. */
    public static function note(Fields $f, string $name, int $max): ?string
    {
        $text = $f->text($name, $max, false);
        if (self::hasHiddenSigns($text)) {
            return $f->problem($name, 'Only one line of ordinary text.');
        }
        if (str_contains($text, '@')) {
            return $f->problem($name, 'Leave email addresses out of notes.');
        }
        return $text === '' ? null : $text;
    }

    /** Line breaks, control signs, and the signs that turn the reading direction around: text could look like something else. Joiners and marks that languages need are fine. */
    public static function hasHiddenSigns(string $text): bool
    {
        return preg_match('/[\p{Cc}\x{2028}\x{2029}\x{202A}-\x{202E}\x{2066}-\x{2069}\x{FFF9}-\x{FFFB}]/u', $text) !== 0;
    }

    /** A school's domain as Google writes it (small letters, no @ or dot at the ends), or null with the problem noted. */
    public static function domain(Fields $f, string $name): ?string
    {
        return SchoolDomain::tidy($f->text($name, 192)) ?? $f->problem($name, 'Write it like school.example, in plain letters.');
    }

    /** An address the owner typed, in small letters. The caller turns it into a fingerprint and forgets it. */
    public static function address(Fields $f, string $name): ?string
    {
        $email = mb_strtolower($f->text($name, 254));
        return preg_match('/^[^\s@]+@(?=.{4,190}$)[a-z0-9-]+(\.[a-z0-9-]+)+$/Du', $email) ? $email : $f->problem($name, 'Write one whole email address.');
    }

    public static function now(int $later = 0): string
    {
        return gmdate('Y-m-d H:i:s', time() + $later);
    }

    /** A stored UTC time as the interface sends it. */
    public static function ms(?string $sql): ?int
    {
        return $sql === null ? null : strtotime("$sql UTC") * 1000;
    }
}

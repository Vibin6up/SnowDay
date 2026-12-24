<?php
declare(strict_types=1);

namespace SnowDay\Core;

use PDO;

/** One database connection per request, opened by the first query. Values always travel apart from the SQL. */
final class Db
{
    private ?PDO $pdo = null;

    public function __construct(private readonly PrivateConfig $config)
    {
    }

    public function pdo(): PDO
    {
        if ($this->pdo === null) {
            $pdo = new PDO($this->config->get('db', 'dsn'), $this->config->get('db', 'user'), $this->config->get('db', 'password'), [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
                PDO::ATTR_TIMEOUT => 3,          // the game waits 4 seconds for /bootstrap
            ]);
            // Said out loud because a shared host may set them otherwise: too-long text is an error, never cut short.
            $pdo->exec("SET time_zone = '+00:00',
                sql_mode = 'STRICT_TRANS_TABLES,ONLY_FULL_GROUP_BY,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION'");
            $this->pdo = $pdo;
        }
        return $this->pdo;
    }

    /** Run one statement and give back how many rows it touched. */
    public function run(string $sql, array $values = []): int
    {
        return $this->prepare($sql, $values)->rowCount();
    }

    /** @return list<array<string,mixed>> */
    public function all(string $sql, array $values = []): array
    {
        return $this->prepare($sql, $values)->fetchAll();
    }

    /** The first row, or null. */
    public function one(string $sql, array $values = []): ?array
    {
        $st = $this->prepare($sql, $values);
        $row = $st->fetch();
        $st->closeCursor();
        return $row === false ? null : $row;
    }

    /** Everything in $work is kept, or nothing is. */
    public function transaction(callable $work): mixed
    {
        $pdo = $this->pdo();
        $pdo->beginTransaction();
        try {
            $result = $work($this);
            $pdo->commit();
            return $result;
        } catch (\Throwable $e) {
            try {
                $pdo->rollBack();
            } catch (\Throwable) {
                // the connection is gone, and the changes with it; the first error is the one to report
            }
            throw $e;
        }
    }

    /**
     * Has a newer release changed this database? After "back" the older code does not know every table, so it must not promise that somebody
     * is deleted: it closes the account or the class, and the night job of the newer release does the rest. One query, asked only then.
     */
    public function isNewerThanCode(): bool
    {
        $newest = $this->one('SELECT name FROM schema_migrations ORDER BY version DESC LIMIT 1')['name'] ?? null;
        return $newest !== null && !is_file(dirname(__DIR__, 2) . "/migrations/$newest");
    }

    /** Is this error "that table or column does not exist"? True between a deploy and its migration. */
    public static function isMissingTable(\PDOException $e): bool
    {
        return in_array($e->getCode(), ['42S02', '42S22'], true);
    }

    /** Is this error "the database is away or too busy", as opposed to a mistake in our code? */
    public static function isUnavailable(\PDOException $e): bool
    {
        // Connecting fails with the number in getCode(); a query has it in errorInfo[1].
        $n = (int) ($e->errorInfo[1] ?? $e->getCode());
        return in_array($n, [1040, 1044, 1045, 1049, 1053, 1203, 1205, 1213, 1226, 2002, 2003, 2005, 2006, 2013, 2055], true);
    }

    private function prepare(string $sql, array $values): \PDOStatement
    {
        $st = $this->pdo()->prepare($sql);
        $st->execute($values);
        return $st;
    }
}

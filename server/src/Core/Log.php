<?php
declare(strict_types=1);

namespace SnowDay\Core;

/**
 * One JSON line per request in <private folder>/logs/api-YYYY-MM-DD.log, kept 14 days. Never a name, an email, a token, a
 * code, a body, a full address or an IP address (PLAT-74). An error's message can quote such things, so it stays out too.
 */
final class Log
{
    private const KEEP_DAYS = 14;

    public function __construct(private readonly string $dir)
    {
    }

    /** @param array<string,int|string|bool|null> $line */
    public function write(array $line): void
    {
        $file = $this->dir . '/api-' . gmdate('Y-m-d') . '.log';
        if (!is_dir($this->dir)) {
            @mkdir($this->dir, 0700, true);
        }
        $new = !is_file($file);
        $text = json_encode(['t' => gmdate('H:i:s')] + $line, JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE) . "\n";
        if (@file_put_contents($file, $text, FILE_APPEND | LOCK_EX) === false) {
            error_log('Snow Day API: cannot write to the log folder.');
        } elseif ($new) {
            foreach (glob($this->dir . '/api-*.log') ?: [] as $old) {
                if (basename($old) < 'api-' . gmdate('Y-m-d', time() - self::KEEP_DAYS * 86400)) {
                    @unlink($old);
                }
            }
        }
    }

    /** Where and what kind, without the message. @return array<string,int|string> */
    public static function describe(\Throwable $e): array
    {
        $file = basename(dirname($e->getFile())) . '/' . basename($e->getFile());
        return ['error' => $e::class, 'at' => $file . ':' . $e->getLine()]
            + ($e instanceof \PDOException ? ['sql_state' => (string) $e->getCode(), 'sql_error' => (int) ($e->errorInfo[1] ?? 0)] : []);
    }
}

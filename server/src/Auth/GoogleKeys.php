<?php
declare(strict_types=1);

namespace SnowDay\Auth;

use SnowDay\Core\{ApiError, Db};

/**
 * Google's own keys, kept in app_kv ("google.certs") for as long as Google's Cache-Control allows. Google changes them every
 * few weeks: a key id we do not know means one look for newer ones, at most once a minute, so made-up ids cannot make this
 * server call Google over and over. Nor does it while Google is away: after a failed try the next one waits a minute too.
 */
final class GoogleKeys implements KeySource
{
    public const URL = 'https://www.googleapis.com/oauth2/v3/certs';
    private const ROW = 'google.certs';
    private const FAILED = 'google.certs.failed';   // unix seconds of the last failed try
    private const LOOK_AGAIN_S = 60;
    private const STALE_S = 86400;           // while Google does not answer, yesterday's keys still do

    /** @var \Closure(string): array{string, int} the page and how many seconds it may be kept; throws RuntimeException */
    private readonly \Closure $fetch;

    /** @param \Closure|null $fetch tests bring their own */
    public function __construct(private readonly Db $db, ?\Closure $fetch = null, private readonly ?int $now = null)
    {
        $this->fetch = $fetch ?? self::download(...);
    }

    public function pem(string $kid): ?string
    {
        $now = $this->now ?? time();
        $saved = json_decode($this->db->one('SELECT v FROM app_kv WHERE k = ?', [self::ROW])['v'] ?? '', true);
        $key = $saved['keys'][$kid] ?? null;
        if ($saved && $saved['expires'] > $now && ($key !== null || $saved['fetched'] > $now - self::LOOK_AGAIN_S)) {
            return $key;
        }
        $stale = $key !== null && $saved['expires'] > $now - self::STALE_S ? $key : null;
        $failed = (int) ($this->db->one('SELECT v FROM app_kv WHERE k = ?', [self::FAILED])['v'] ?? 0);
        if ($failed > $now - self::LOOK_AGAIN_S) {
            return $stale ?? throw ApiError::of('maintenance', 30);
        }
        try {
            [$page, $keep] = ($this->fetch)(self::URL);
            $keys = FixedKeys::pems((array) json_decode($page, true));
            if (!$keys) {
                throw new \RuntimeException('no keys in the reply');
            }
        } catch (\RuntimeException $e) {
            error_log('Snow Day sign-in: Google\'s keys could not be fetched: ' . $e->getMessage());
            $this->save(self::FAILED, (string) $now, $now);
            return $stale ?? throw ApiError::of('maintenance', 30);
        }
        $this->save(self::ROW, json_encode(['fetched' => $now, 'expires' => $now + max(300, min($keep, 86400)), 'keys' => $keys],
            JSON_THROW_ON_ERROR), $now);
        return $keys[$kid] ?? null;
    }

    private function save(string $k, string $v, int $now): void
    {
        $at = gmdate('Y-m-d H:i:s', $now);
        $this->db->run('INSERT INTO app_kv (k, v, updated_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE v = ?, updated_at = ?', [$k, $v, $at, $v, $at]);
    }

    /** @return array{string, int} */
    private static function download(string $url): array
    {
        $keep = 0;
        $c = curl_init($url);
        curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_TIMEOUT => 5,
            CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
            CURLOPT_HEADERFUNCTION => static function ($c, string $line) use (&$keep): int {
                if (preg_match('/^cache-control:.*\bmax-age=(\d{1,9})/i', $line, $m)) {
                    $keep = (int) $m[1];
                }
                return strlen($line);
            }]);
        $page = curl_exec($c);
        $status = curl_getinfo($c, CURLINFO_RESPONSE_CODE);
        if (!is_string($page) || $status !== 200) {
            throw new \RuntimeException('curl ' . curl_errno($c) . ", status $status");
        }
        return [$page, $keep];
    }
}

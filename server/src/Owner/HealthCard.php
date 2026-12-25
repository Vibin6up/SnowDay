<?php
declare(strict_types=1);

namespace SnowDay\Owner;

use SnowDay\Core\{Call, Db, Response};
use SnowDay\System\Health;

/** "Is Snow Day well?", the owner's first look in the morning (finding B6). Facts only; the page says in plain words what to do about each. */
final class HealthCard
{
    private const MOST = 5;
    private const UNLIKELY = 20;
    private const DAYS = 7;
    /** So much of the end of a day's log is read, so that a busy day cannot make the page slow. */
    private const LOG_BYTES = 1_000_000;

    public static function get(Call $call): Response
    {
        $db = $call->app->db;
        $since = Work::now(-self::DAYS * 86400);
        $runs = json_decode((string) ($db->one("SELECT v FROM app_kv WHERE k = 'nightly.runs'")['v'] ?? ''), true);
        $last = is_array($runs) ? ($runs[0] ?? []) : [];
        $jobs = Health::jobs($call->app);
        // The names of our own steps, never the text of an error.
        $failed = array_keys(array_filter((array) ($last['steps'] ?? []), fn ($s): bool => is_array($s) && ($s['ok'] ?? true) !== true));
        $crashes = $db->all('SELECT build, message, ua_family, seen, first_at, last_at FROM client_errors WHERE last_at > ? ORDER BY last_at DESC, id DESC LIMIT ' . self::MOST + 1, [$since]);
        $unlikely = $db->all('SELECT f.kind, f.reasons, f.enforced, f.amount, f.received_at, u.public_id, u.display_name, c.name AS class_name FROM sync_flags f JOIN users u ON u.id = f.user_id
            LEFT JOIN enrollments e ON e.live_user = u.id LEFT JOIN classes c ON c.id = e.class_id WHERE f.received_at > ? ORDER BY f.received_at DESC, f.id DESC LIMIT ' . self::UNLIKELY + 1, [$since]);
        return Response::json([
            'as_of' => Work::ms(Work::now()),
            'local' => $call->app->config->env === 'local',         // a developer's computer has no nightly jobs
            'accounts_mode' => $call->app->flags->get('accounts_mode'),
            'jobs' => array_map(fn (string $name, array $j): array => ['job' => $name, 'state' => $j['state'], 'at' => $j['at'] === null ? null : $j['at'] * 1000]
                + ($name === 'nightly' ? ['failed' => $failed] : []), array_keys($jobs), $jobs),
            'server_errors' => self::serverErrors($call->app->config->dir . '/logs'),
            'crashes' => array_map(fn (array $c): array => ['build' => $c['build'], 'message' => $c['message'], 'browser' => $c['ua_family'], 'seen' => (int) $c['seen'],
                'first_at' => Work::ms($c['first_at']), 'last_at' => Work::ms($c['last_at'])], array_slice($crashes, 0, self::MOST)),
            'more_crashes' => count($crashes) > self::MOST,
            'unlikely' => array_map(fn (array $x): array => ['at' => Work::ms($x['received_at']), 'kind' => $x['kind'], 'reasons' => explode(',', $x['reasons']), 'counted' => !$x['enforced'],
                'amount' => $x['amount'], 'student' => ['id' => $x['public_id'], 'display_name' => $x['display_name'], 'class' => $x['class_name']]], array_slice($unlikely, 0, self::UNLIKELY)),
            'more_unlikely' => count($unlikely) > self::UNLIKELY,
            'days' => self::DAYS,
        ]);
    }

    /**
     * Requests that failed on our side, today and yesterday (UTC), from the server's own log: the same fault in the same place is one line.
     * The log holds no message, name or address (Core\Log).
     * @return list<array{route: string, error: string, at: string, seen: int, last_at: int}>
     */
    private static function serverErrors(string $folder): array
    {
        $found = [];
        foreach ([gmdate('Y-m-d', time() - 86400), gmdate('Y-m-d')] as $day) {
            $file = @fopen("$folder/api-$day.log", 'r');
            if ($file === false) {
                continue;
            }
            $size = (int) (fstat($file)['size'] ?? 0);
            if ($size > self::LOG_BYTES) {
                fseek($file, $size - self::LOG_BYTES);
                fgets($file);                          // the rest of a line cut in two
            }
            while (($line = fgets($file)) !== false) {
                if (!str_contains($line, '"error"')) {
                    continue;
                }
                $l = json_decode($line, true);
                if (is_array($l) && ($l['status'] ?? 0) >= 500 && is_string($l['error'] ?? null)) {
                    $key = ($l['route'] ?? '') . "|$l[error]|" . ($l['at'] ?? '');
                    $found[$key] = ['route' => (string) ($l['route'] ?? ''), 'error' => $l['error'], 'at' => (string) ($l['at'] ?? ''), 'seen' => ($found[$key]['seen'] ?? 0) + 1,
                        'last_at' => (int) strtotime("$day " . ($l['t'] ?? '00:00:00') . ' UTC') * 1000];
                }
            }
            fclose($file);
        }
        usort($found, fn (array $a, array $b): int => $b['last_at'] <=> $a['last_at']);
        return array_slice($found, 0, self::MOST);
    }
}

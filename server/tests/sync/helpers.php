<?php
/* For the sync tests: the fake people of the class tests, an App in this very process (so a test can move the clock and
   send two thousand batches in seconds), and the game's side of the format, written here from server/INTERFACE.md and
   not with the server's own code. */
declare(strict_types=1);
require_once __DIR__ . '/../classes/helpers.php';

use SnowDay\Core\{App, NoSessions, PrivateConfig, Router};
use SnowDay\Sync\{Clock, SyncCall};

/** The server, in this process. Made again after a flag changes: an App reads the flags once. */
function sync_app(School $s): App
{
    putenv("SNOWDAY_CONFIG=$s->config");
    return new App(PrivateConfig::load(dirname(__DIR__, 2), ''), new Router([]), new NoSessions());
}

/** An event id as the game makes one: a UUID of version 7, which begins with the time in milliseconds. */
function uuid7(?int $ms = null): string
{
    $h = str_pad(dechex($ms ?? Clock::ms()), 12, '0', STR_PAD_LEFT) . bin2hex(random_bytes(10));
    $h[12] = '7';
    $h[16] = '89ab'[random_int(0, 3)];
    return substr($h, 0, 8) . '-' . substr($h, 8, 4) . '-' . substr($h, 12, 4) . '-' . substr($h, 16, 4) . '-' . substr($h, 20);
}

/** The game's own table: "skill id:grade" => token, FNV-1a as INTERFACE.md gives it. */
function skill_token(string $id, int|string $grade): string
{
    $h = 0x811c9dc5;
    foreach (str_split("$id:$grade") as $letter) {
        $h = (($h ^ ord($letter)) * 0x01000193) & 0xffffffff;
    }
    return sprintf('%08x', $h);
}

/** One browser of one child: its own counter, and the events it has made. */
final class Device
{
    public int $seq = 0;
    /** @var array<string,mixed> the last reply */
    public array $last = [];

    public function __construct(public App $app, public readonly int $userId, public readonly string $account)
    {
    }

    public function ev(string $type, array $d = [], ?int $t = null): array
    {
        $t ??= Clock::ms();
        return ['id' => uuid7($t), 'seq' => $this->seq++, 't' => $t, 'type' => $type, 'd' => $d];
    }

    public function answer(array $more = [], ?int $t = null): array
    {
        return $this->ev('answer', $more + ['skill' => skill_token('m3_mult', 3), 'q' => '7 x 8 = ?', 'choices' => ['54', '56', '63'], 'picked' => '56', 'right' => '56',
            'ok' => true, 'tries' => 1, 'ms' => 4200, 'game' => 'sled', 'ctx' => 'inworld'], $t);
    }

    /** Sends a batch as the handler gets it, without the web server and its limits. $more: other keys of the body. */
    public function send(array $events, array $more = []): array
    {
        $body = $more + ['account' => $this->account, 'client_time' => Clock::ms(), 'events' => $events];
        $sections = isset($body['sections']) ? json_decode((string) json_encode($body['sections'])) : null;
        // What the web server does before the handler: the body as PHP arrays.
        $body = json_decode((string) json_encode($body), true);
        return SyncCall::sync($this->app, $this->userId, $body, $sections);
    }

    /** The result of each event of the last reply, as "ok", "dup", "refused:code", "held:code" (+flags). */
    public static function said(array $reply): array
    {
        return array_map(fn ($r) => $r['r'] . (isset($r['code']) ? ":{$r['code']}" : '') . (isset($r['flags']) ? '+' . implode(',', $r['flags']) : ''), $reply['results']);
    }
}

/** Everything the sync keeps for one child, counted from the tables themselves. */
function sync_totals(School $s, int $userId): array
{
    $n = fn (string $sql) => $s->row($sql, [$userId]);
    return [
        'balance' => (int) $n('SELECT balance AS x FROM wallets WHERE user_id = ?')['x'],
        'ledger' => (int) $n('SELECT COALESCE(SUM(amount), 0) AS x FROM wallet_ledger WHERE user_id = ?')['x'],
        'ledger_rows' => (int) $n('SELECT COUNT(*) AS x FROM wallet_ledger WHERE user_id = ?')['x'],
        'events' => (int) $n('SELECT COUNT(*) AS x FROM sync_events WHERE user_id = ?')['x'],
        'answers' => (int) $n('SELECT COUNT(*) AS x FROM answer_events WHERE user_id = ?')['x'],
        'details' => (int) $n('SELECT COUNT(*) AS x FROM answer_details d JOIN answer_events a ON a.id = d.answer_id WHERE a.user_id = ?')['x'],
        'items' => (int) $n('SELECT COUNT(*) AS x FROM inventory WHERE user_id = ?')['x'],
        'games' => (int) $n('SELECT COUNT(*) AS x FROM game_sessions WHERE user_id = ?')['x'],
        'plays' => (int) $n('SELECT COALESCE(SUM(plays), 0) AS x FROM game_stats WHERE user_id = ?')['x'],
        'claims' => (int) $n('SELECT COUNT(*) AS x FROM once_claims WHERE user_id = ?')['x'],
        'day_answers' => (int) $n('SELECT COALESCE(SUM(answers), 0) AS x FROM daily_student_stats WHERE user_id = ?')['x'],
        'day_coins' => (int) $n('SELECT COALESCE(SUM(coins_earned), 0) AS x FROM daily_student_stats WHERE user_id = ?')['x'],
        'day_secs' => (int) $n('SELECT COALESCE(SUM(active_secs + play_secs), 0) AS x FROM daily_student_stats WHERE user_id = ?')['x'],
        'skill_total' => (int) $n('SELECT COALESCE(SUM(total + rapid_count), 0) AS x FROM daily_skill_stats WHERE user_id = ?')['x'],
        'mastery' => (int) $n('SELECT COALESCE(SUM(counted_total), 0) AS x FROM skill_state WHERE user_id = ?')['x'],
    ];
}

/** Removes what the sync counted in Core's table of tries, so a test is not slowed by the limits it is not about. */
function sync_forget_limits(School $s): void
{
    $s->run("DELETE FROM rate_limits WHERE bucket LIKE 'sync%' OR bucket LIKE 'save%' OR bucket LIKE 'live%'");
}

/** Forgets what arrived from the test's children today: the day's budget of events, bytes and coins starts again. */
function sync_new_day(School $s): void
{
    $s->run("DELETE d FROM sync_days d JOIN users u ON u.id = d.user_id WHERE u.google_sub LIKE 'seed-tc-%'");
}

<?php
declare(strict_types=1);

namespace SnowDay\Sync;

use SnowDay\Classes\Work;
use SnowDay\Core\App;

/**
 * What the server holds for one child, as the game gets it: in every sync reply, and whole from GET /me/save on a new
 * device. Nothing here says a question level: no skill, no grade, no progress in a skill (D60, D73).
 */
final class State
{
    private const GIFT_DAYS = 70;
    // The most of each list in one reply. The sync itself can only add items of the catalogue (145 today), keys of
    // server/once.json and twelve fly-bys a day, so these are never reached by play: they are the promise that a save
    // has a largest size whatever else writes these tables (INTERFACE.md, "Limits").
    public const MAX_ITEMS = 400;
    public const MAX_ONCE = 100;
    public const MAX_GIFTS = 20;

    /**
     * @param array<string,mixed> $who from Who::of()
     * @param array<string,mixed>|null $profile the player_profiles row when the caller has just read it
     * @return array{wallet:array, inventory:list<string>, once:array, gifts:list<array>, profile:?array}
     */
    public static function of(App $app, array $who, int $nowMs, ?array $profile = null, bool $withProfile = false): array
    {
        $db = $app->db;
        $u = $who['id'];
        $wallet = $db->one('SELECT balance, rev FROM wallets WHERE user_id = ?', [$u]);
        $today = Clock::day($nowMs, $who['tz']);
        $once = ['day' => $today, 'today' => [], 'ever' => []];
        $shown = [];
        foreach ($db->all("SELECT claim_key, local_day, forever FROM once_claims WHERE user_id = ? AND (local_day = ? OR forever = 1 OR claim_key LIKE 'g:%')
            ORDER BY claim_key LIMIT 2000", [$u, $today]) as $row) {
            [$kind, $rest] = explode(':', $row['claim_key'], 2);
            match (true) {
                $kind === 'g' => $shown[(int) $rest] = true,
                $kind === 's' => $row['local_day'] === $today && $once['today'][] = "santa:$rest",
                (bool) $row['forever'] => $once['ever'][] = 'collect:' . substr($rest, 2),
                default => $once['today'][] = 'collect:' . substr($rest, 11),
            };
        }
        $gifts = [];
        foreach (self::gifts($app, $u, $nowMs) as $g) {
            if (!isset($shown[$g['id']]) && count($gifts) < self::MAX_GIFTS) {         // oldest first; the others come once these were seen
                $gifts[] = ['id' => $g['token'], 'coins' => $g['coins'], 'reason' => $g['reason'], 'at' => $g['at']];
            }
        }
        $once['today'] = array_slice($once['today'], 0, self::MAX_ONCE);
        $once['ever'] = array_slice($once['ever'], 0, self::MAX_ONCE);
        if ($withProfile) {
            $profile ??= $db->one('SELECT * FROM player_profiles WHERE user_id = ?', [$u]);
        }
        return [
            'wallet' => ['balance' => (int) ($wallet['balance'] ?? 0), 'rev' => (int) ($wallet['rev'] ?? 0)],
            'inventory' => array_column($db->all('SELECT item_id FROM inventory WHERE user_id = ? ORDER BY item_id LIMIT ' . self::MAX_ITEMS, [$u]), 'item_id'),
            'once' => $once,
            'gifts' => $gifts,
            'profile' => $profile,
        ];
    }

    /**
     * The coin gifts of the last ten weeks that were not taken back, shown or not. The number of a gift never leaves the
     * server (SCHEMA.md): the child's browser gets a token that only works for this child.
     * @return list<array{id:int, token:string, coins:int, reason:string, at:int}>
     */
    public static function gifts(App $app, int $userId, int $nowMs): array
    {
        $out = [];
        foreach ($app->db->all('SELECT g.id, g.reason_code, g.created_at, r.amount, r.taken_back FROM gift_recipients r JOIN gifts g ON g.id = r.gift_id
            WHERE r.user_id = ? AND r.week_start >= ? AND g.undone_at IS NULL ORDER BY g.id', [$userId, gmdate('Y-m-d', intdiv($nowMs, 1000) - self::GIFT_DAYS * 86400)]) as $row) {
            if ($row['amount'] > $row['taken_back']) {
                $out[] = ['id' => (int) $row['id'], 'token' => 'g' . substr(hash_hmac('sha256', "gift|{$row['id']}|$userId", $app->config->get('csrf_key')), 0, 16),
                    'coins' => $row['amount'] - $row['taken_back'], 'reason' => $row['reason_code'], 'at' => Work::ms($row['created_at'])];
            }
        }
        return $out;
    }
}

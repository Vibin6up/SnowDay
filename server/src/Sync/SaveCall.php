<?php
declare(strict_types=1);

namespace SnowDay\Sync;

use SnowDay\Core\{Call, Response, SchoolDay};

/**
 * GET /me/save: everything the game needs to start as this child on a device that has never seen them (C1). The caller's
 * own, always: there is no id to send. Settings and what may be asked come from GET /me/config, not from here.
 */
final class SaveCall
{
    public static function get(Call $call): Response
    {
        $app = $call->app;
        $app->limits->hit('save', $app->limits->user($call->caller->userId));
        $who = Who::of($app, $call->caller->userId);
        $nowMs = Clock::ms();
        $state = State::of($app, $who, $nowMs, null, true);
        $games = [];
        foreach ($app->db->all('SELECT game_id, plays, best_score FROM game_stats WHERE user_id = ? ORDER BY game_id LIMIT 100', [$who['id']]) as $row) {
            if (isset(Catalog::games()[$row['game_id']])) {
                $games[$row['game_id']] = ['plays' => (int) $row['plays'], 'best' => (int) $row['best_score']];
            }
        }
        return Reply::json([
            'server_time' => $nowMs,
            'day' => SchoolDay::told($nowMs, $who['tz']),
            'account' => $who['public_id'],
            'wallet' => $state['wallet'],
            'inventory' => $state['inventory'],
            'sections' => Sections::all($state['profile']),
            'once' => $state['once'],
            'gifts' => $state['gifts'],
            'games' => (object) $games,
        ], Reply::SAVE, 'GET /me/save');
    }
}

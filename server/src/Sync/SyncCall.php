<?php
declare(strict_types=1);

namespace SnowDay\Sync;

use SnowDay\Core\{ApiError, App, Call, Db, Log, Response, Route};
use SnowDay\Settings\Resolver;

/**
 * POST /sync: one request carries what happened on a device since the last one (events) and what the child chose
 * (sections), and brings back all the game needs to go on: the verdict on each event, coins, items, newer sections, the
 * version of the settings, gifts, the time. The format is in server/INTERFACE.md, "Sync".
 */
final class SyncCall
{
    public const NEXT_SYNC_S = 30;              // PLAT-16: the pace of every game, set here

    public static function post(Call $call): Response
    {
        $app = $call->app;
        $app->limits->hit('sync', $app->limits->user($call->caller->userId));
        $app->limits->hit('sync_ip', $app->limits->network($call->request->ip));
        // The body once more, with objects kept as objects: {} must come back as {} and not as [].
        $sections = isset($call->body['sections']) ? (json_decode($call->request->rawBody(Route::MAX_BODY), false, 32)->sections ?? null) : null;
        return Response::json(self::sync($app, $call->caller->userId, $call->body, $sections));
    }

    /**
     * @param array<string,mixed> $body the batch
     * @param mixed $sections its "sections" with objects as objects
     * @return array<string,mixed> the reply
     */
    public static function sync(App $app, int $userId, array $body, mixed $sections = null): array
    {
        $nowMs = Clock::ms();
        $who = Who::of($app, $userId);

        // A queue is only ever taken from the account that made it. Checked before anything else is even looked at.
        $account = $body['account'] ?? null;
        if (is_string($account) && !hash_equals($who['public_id'], $account)) {
            throw SyncError::of('wrong_account');
        }
        $bad = [];
        is_string($account) || $bad['account'] = 'This is missing.';
        $sent = $body['client_time'] ?? null;
        is_int($sent) && $sent > 0 || $bad['client_time'] = 'This must be the time of the device, in milliseconds.';
        $events = $body['events'] ?? [];
        is_array($events) && array_is_list($events) || $bad['events'] = 'This must be a list.';
        $sections === null || is_object($sections) || $bad['sections'] = 'This must be an object.';
        $build = $body['build'] ?? null;
        $build === null || (is_string($build) && preg_match('/^\d{1,4}(\.\d{1,4}){0,3}(-[a-z0-9]{1,6})?$/D', $build)) || $bad['build'] = 'This is not a version.';
        $had = $body['config_version'] ?? null;
        $had === null || is_string($had) || $bad['config_version'] = 'This must be text.';
        if ($bad) {
            throw ApiError::of('invalid', null, $bad);
        }
        if (count($events) > Events::MAX_EVENTS) {
            throw SyncError::of('too_many_events', ['max_events' => (string) Events::MAX_EVENTS]);
        }

        // A stuck database must not hold a classroom: after five seconds the call ends with 503 and the game keeps its queue.
        $app->db->pdo()->exec('SET SESSION innodb_lock_wait_timeout = 5');
        [$good, $results] = Events::read($events);
        $apply = new Apply($app, $who, $nowMs, $nowMs - $sent);
        self::applyAll($apply, $good, $results);
        ksort($results);
        $now = Clock::sql($nowMs);
        [$sectionReply] = Sections::apply($app->db, $userId, $sections, $now);
        self::seen($app->db, $who, $apply->live, $build, $nowMs);

        $state = State::of($app, $who, $nowMs);
        $config = Resolver::forStudent($app, $userId);
        return [
            'server_time' => $nowMs,
            'next_sync_s' => self::NEXT_SYNC_S,
            'account' => $who['public_id'],
            'results' => array_values($results),
            'wallet' => $state['wallet'],
            'inventory' => $state['inventory'],
            'sections' => (object) $sectionReply,
            // The whole config only when the device has another one: that is how a teacher's change arrives.
            'config' => $had === $config['version'] ? ['version' => $config['version']] : $config,
            'once' => $state['once'],
            'gifts' => $state['gifts'],
        ];
    }

    /**
     * All in one transaction when all is well. When the database refuses the batch for a reason that is not "busy", the
     * batch is cut in two and each half tried again, down to the one event that cannot be stored: that one waits on the
     * device, the others count. So one bad event never blocks the rest, and never loops the whole queue.
     * @param list<array<string,mixed>> $events @param array<int,array<string,mixed>> $results
     */
    private static function applyAll(Apply $apply, array $events, array &$results): void
    {
        try {
            $results += $apply->events($events);
            return;
        } catch (\PDOException $e) {
            if (Db::isUnavailable($e)) {
                throw $e;                    // away or too busy: 503 with Retry-After (Core), the device keeps everything
            }
            $twice = ($e->errorInfo[1] ?? 0) === 1062;
        } catch (ApiError $e) {
            throw $e;
        } catch (\Throwable $e) {
            $twice = false;
        }
        if (count($events) > 1) {
            $half = intdiv(count($events), 2);
            self::applyAll($apply, array_slice($events, 0, $half), $results);
            self::applyAll($apply, array_slice($events, $half), $results);
            return;
        }
        // 1062: a key that must be there once only is there already (a ledger row older than the list of seen events).
        $results[$events[0]['i']] = ['id' => $events[0]['id']] + ($twice ? ['r' => 'dup', 'was' => 'ok'] : ['r' => 'held', 'code' => 'try_later', 'retry_after' => Apply::HELD_S]);
        error_log('Snow Day sync: one "' . $events[0]['type'] . '" event could not be stored: ' . json_encode(Log::describe($e)));
    }

    /** "Here now" for the teacher: one row per child, written over at every sync. Not live tracking. */
    private static function seen(Db $db, array $who, ?array $live, ?string $build, int $nowMs): void
    {
        $now = Clock::sql($nowMs);
        if ($live === null) {
            $db->run('INSERT INTO student_live (user_id, seen_at, build) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE seen_at = VALUES(seen_at), build = COALESCE(VALUES(build), build)',
                [$who['id'], $now, $build]);
        } else {
            // A session event says where the child is; "end" clears it.
            $db->run('INSERT INTO student_live (user_id, seen_at, place, game_id, device_tier, fps_band, build) VALUES (?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE
                seen_at = VALUES(seen_at), place = VALUES(place), game_id = VALUES(game_id), device_tier = COALESCE(VALUES(device_tier), device_tier),
                fps_band = COALESCE(VALUES(fps_band), fps_band), build = COALESCE(VALUES(build), build)',
                [$who['id'], $now, $live['here'] ? $live['place'] : null, $live['here'] ? $live['game'] : null, $live['tier'], $live['fps'] < 0 ? null : $live['fps'], $build]);
        }
        $today = Clock::day($nowMs, $who['tz']);
        if ($who['last_active_day'] !== $today) {
            $db->run('UPDATE users SET last_active_day = ? WHERE id = ? AND (last_active_day IS NULL OR last_active_day < ?)', [$today, $who['id'], $today]);
        }
    }
}
